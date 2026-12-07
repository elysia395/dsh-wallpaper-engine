/**
 * lib/diag-trace.js —— 诊断日志与请求追踪（P0.2-C 纯搬移）
 *
 * 从 `lib/index.js` 整段搬出：`appendDiagLine`（按大小 rotation 的 JSONL 诊断日志）、
 * `traceRequests` / `traceMediaRequests`（请求日志采样去重 + 媒体请求追踪）。
 * **逐字保真**：只做 +2 缩进与工厂包裹。
 *
 * `configPath()` 由内核从 `lib/kernel/data-dir.js` 注入；`diagBytes` / `reqLogSeen` 收在本工厂闭包里。
 */

import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function createDiagTraceKit(deps) {
  const { configPath } = deps;

  /**
   * 诊断落盘：把「非 200 的 HTTP 响应 / 路径围栏」按行追加到
   * `~/.dsh-wallpaper-engine/diag/http.jsonl`。
   *
   * 为什么用文件而不是 console.log：DSH Desktop 的运行日志只收录各插件 logger 的
   * 输出，host 的 stdout 拿不到 —— 排查「桌面端黑屏但浏览器正常」这类只在某个宿主
   * 环境出现的问题时，需要一个与宿主无关、事后可读的通道。
   *
   * 大小轮转：这条通道是**常开的**（渲染页上报 + 心跳 + 请求记录），没有上限时它会一路长到
   * 几十 MB（实测一段时间的会话即到 69.8 MB），而后人排查只需要最近的那一段。上限取
   * `DIAG_MAX_BYTES`，到顶就把 `http.jsonl` → `.1`、`.1` → `.2`（**保留 `DIAG_GENERATIONS`
   * 代**，更老的被覆盖），于是目录占用有硬上界 `DIAG_GENERATIONS × 上限`。
   *
   * 为什么不是只留一代（2026-12 改）：整页冻结 / 主线程长停顿的现场，往往在**下一次轮转**
   * 就被新的 `live-fps` 采样冲掉 —— 报告人实测 8 MB 一代几小时就翻，冻结前后那几分钟
   * 直接消失（issue #270）。除多留一代外，进入一次 stall 还会把环形缓冲另存成
   * `diag/stall-<ts>.jsonl`（见 `writeStallSlice`），现场不再靠运气。
   * 字节数在内存里累加，不做逐次 `statSync`。
   *
   * 不变量：无论轮转与否，`/diag-log`（内存环形缓冲的最近一段 —— **环形上限与返回窗口
   * 都由 `lib/routes/diag.js` 的 `diagLog` / `/diag-log` 处理器现算**）与每行的 JSON 形状都不变；
   * 轮转只发生在**写入之前**，绝不丢当次这一行。
   */
  const DIAG_MAX_BYTES = 8 * 1024 * 1024;
  // #270：保留代数。`http.jsonl` + `.1` + `.2` ⇒ 目录硬上界 24 MB。
  // 改这个值时，`test/verify-host-diag.mjs` 的 `MAX_BYTES` / `GENERATIONS` 必须同时改 ——
  // 那两个常量是**故意复写**的，逼人来核对"新上限下的轮转行为"（DEV-GUIDE §4.7 ⑨）。
  const DIAG_GENERATIONS = 3;
  // 环形缓冲：最近 N 行诊断（请求记录 + 客户端/渲染页上报），供"进入 stall 时另存现场
  // 切片"。每行约 200 B ⇒ 400 行 ≈ 80 KB，换来冻结前后那段上下文不再被轮转冲掉。
  const DIAG_RING_MAX = 400;
  const DIAG_SLICE_MAX = 10;            // diag/stall-*.jsonl 的保留份数（硬上界）
  const DIAG_SLICE_MIN_GAP_MS = 10000;  // 两次切片的最小间隔：一次主线程风暴只留第一份现场
  const diagRing = [];
  let lastSliceAt = 0;
  let diagBytes = -1;   // -1 = 尚未探测盘上现有大小

  /** 诊断目录（顺带递归建）：落盘、轮转、切片三处共用，避免"建目录"这件事分叉。 */
  function diagDir() {
    const dir = join(dirname(configPath()), 'diag');
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  /**
   * 轮转：从**最老的一代**开始腾位置（丢弃 `.N-1` → `.1`→`.2` → base→`.1`）。
   *
   * 每一步单独 try/catch：文件可能已被清理工具删除、或被并行实例抢先轮转（诊断文件多实例
   * 共用）。这里若抛出去，appendDiagLine 的外层 catch 会把**本次这一行**一起吞掉 ——
   * 诊断通道对本次进程静默死亡，而功能面完全正常（2026-12 之前的真实事故形态）。
   */
  function rotateDiag(file) {
    for (let gen = DIAG_GENERATIONS - 1; gen >= 1; gen -= 1) {
      const to = file + '.' + gen;
      const from = gen === 1 ? file : file + '.' + (gen - 1);
      if (!existsSync(from)) continue;
      try {
        if (existsSync(to)) rmSync(to, { force: true });
        renameSync(from, to);
      } catch {
        /* 被并行实例抢先 ⇒ 这一代跳过，现有文件继续追加 */
      }
    }
  }

  /** 切片目录里只保留最近 `DIAG_SLICE_MAX` 份，按文件名（时间戳）淘汰最旧的。 */
  function pruneSlices(dir) {
    try {
      // 文件名形态：`stall-<ms>.jsonl`，同一毫秒撞名时追加 `-<n>`（见 writeStallSlice）。
      const names = readdirSync(dir).filter((n) => /^stall-\d+(?:-\d+)?\.jsonl$/.test(n)).sort();
      while (names.length > DIAG_SLICE_MAX) {
        try { rmSync(join(dir, names.shift()), { force: true }); } catch { /* ignore */ }
      }
    } catch { /* 清理失败不影响写入 */ }
  }

  /**
   * 现场切片（#270）：把环形缓冲落成 `diag/stall-<ts>.jsonl`。
   *
   * 为什么需要它：整页冻结那一刻主线程写不出任何东西，客户端与渲染页**同线程**，所以
   * 所有客户端仪表在最该记的瞬间必然缺席。我们能保住的是它倒下之前的最后 400 行 ——
   * 配合多代轮转，冻结前后那段不会再被下一批采样冲掉。
   *
   * 文件名必须**不可能撞**：两次切片落在同一毫秒时（Linux 上很容易，实测 CI 直接撞），
   * `writeFileSync` 会静默覆盖前一份现场 —— 那正是节流判据失效、变异体测不出来的成因。
   * 撞名就追加 `-<n>`，绝不覆盖。
   */
  function writeStallSlice(reason) {
    try {
      const now = Date.now();
      if (now - lastSliceAt < DIAG_SLICE_MIN_GAP_MS) return;
      lastSliceAt = now;
      const dir = diagDir();
      let file = join(dir, 'stall-' + now + '.jsonl');
      for (let bump = 1; existsSync(file); bump += 1) {
        file = join(dir, 'stall-' + now + '-' + bump + '.jsonl');
      }
      const head = JSON.stringify({ t: now, kind: 'slice', reason: String(reason || ''), lines: diagRing.length });
      const body = diagRing.map((o) => JSON.stringify(o)).join('\n');
      writeFileSync(file, head + '\n' + (body ? body + '\n' : ''));
      pruneSlices(dir);
    } catch { /* 切片失败不影响主路径 */ }
  }

  function appendDiagLine(kind, obj) {
    try {
      const dir = diagDir();
      const file = join(dir, 'http.jsonl');
      if (diagBytes < 0) diagBytes = existsSync(file) ? statSync(file).size : 0;
      if (diagBytes >= DIAG_MAX_BYTES) {
        rotateDiag(file);
        diagBytes = 0;
      }
      const record = { t: Date.now(), kind, ...obj };
      const line = JSON.stringify(record) + '\n';
      appendFileSync(file, line);
      diagBytes += Buffer.byteLength(line);
      diagRing.push(record);
      if (diagRing.length > DIAG_RING_MAX) diagRing.shift();
      // 只在新进入一次 stall 时切片（客户端那边续期不刷行，这里再加 10s 间隔兜底）：
      // 判据是 live-guard 的 stall 行，不包含 `fps=` 的降档/恢复行。
      if (kind === 'client' && obj && obj.event === 'live-guard'
        && typeof obj.detail === 'string' && obj.detail.indexOf('stall=') === 0) {
        writeStallSlice('live-guard');
      }
    } catch { /* 诊断失败不影响服务 */ }
  }

  /**
   * 请求记录（含成功的 200）：同 route+path 十秒内只记一条，避免刷屏。
   *
   * 为什么连 200 也要记：排查「画面黑但服务端无任何 4xx」时，唯一的判据是
   * **某个请求到底有没有发生**（例如壁纸入口是否真被 iframe 请求过）——
   * 只看错误码会把「没请求」与「请求成功」混为一谈。
   *
   * ⚠️ 这张表**必须有上界**：键里带**请求可控**的路径段（`/scene-files` 子路径、
   * `/live-frame` 的 token、`/scene-live` 的 pathname …），而请求方是任意页面。
   * 只 get/set 而不回收时，会话期内互不相同的请求会让堆**单向增长**（实测 20 万个不同的
   * `/live-frame/<随机>` 把 heapUsed 从 32.2MB 抬到 72.4MB 且不释放）。
   * 下面的 TTL 只抑制**写入**，不清理条目 ⇒ 上界由 `REQ_LOG_SEEN_MAX` 单独保证。
   */
  const REQ_LOG_DEDUP_MS = 10000;
  /** 去重表的硬上界（条）。超界按插入序淘汰最旧的 ⇒ 内存有界。 */
  const REQ_LOG_SEEN_MAX = 2000;
  const reqLogSeen = new Map();
  /**
   * 去重判定 + 记账。返回 true 表示"这一条该落盘"。
   *
   * 上界与去重是**两个**要求，冲突时上界优先：条目被淘汰后同一键可能再落一条重复行 ——
   * 这是可接受的（诊断去重本就是尽力而为），而内存有界是硬要求。
   */
  function reqLogSeenTouch(key, now, ttlMs) {
    const last = reqLogSeen.get(key);
    if (last !== undefined && now - last < ttlMs) return false;
    reqLogSeen.set(key, now);
    // Map 保持插入序 ⇒ 队首就是最旧的键。
    while (reqLogSeen.size > REQ_LOG_SEEN_MAX) {
      const oldest = reqLogSeen.keys().next();
      if (oldest.done) break;
      reqLogSeen.delete(oldest.value);
    }
    return true;
  }
  /**
   * 诊断里的路径折叠：场景/网页壁纸的路径首段是 base64 的绝对路径（很长），
   * 原样落盘等于什么都没记（只剩一串 base64）。折叠成 `<token>/…`，留下真正
   * 有信息量的文件名 / 子路径。
   */
  function foldTokenPath(p) {
    const raw = String(p || '');
    const slash = raw.indexOf('/');
    return (slash > 40 ? '<token>/' + raw.slice(slash + 1) : raw).slice(0, 150);
  }
  function traceRequests(res, route, pathKey) {
    try {
      const key = route + '\u0000' + String(pathKey);
      const now = Date.now();
      if (!reqLogSeenTouch(key, now, REQ_LOG_DEDUP_MS)) return;
      res.on('finish', () => {
        appendDiagLine('req', {
          route,
          path: foldTokenPath(pathKey),
          status: res.statusCode || 0,
          dest: String(res.req && res.req.headers ? res.req.headers['sec-fetch-dest'] || '' : ''),
        });
      });
    } catch { /* ignore */ }
  }
  /**
   * 媒体源（独立 loopback 源）的请求记录：只记**文档型请求**与**错误响应**。
   * 网页壁纸的子资源动辄上百个，全量落盘会把诊断环冲掉；而排查黑屏真正需要的判据
   * 只有两条：壁纸入口到底有没有被请求到、有没有被拒绝。
   */
  function traceMediaRequests(req, res, pathKey) {
    try {
      const key = foldTokenPath(pathKey);
      const tail = key.split('/').pop() || '';
      const isDoc = tail === '' || /\.html?$/i.test(tail) || !/\.[a-z0-9]{1,8}$/i.test(tail);
      res.on('finish', () => {
        const status = res.statusCode || 0;
        if (!isDoc && status < 400) return;
        appendDiagLine('req', {
          route: 'scene-files@media',
          path: key,
          status,
          dest: String(req.headers['sec-fetch-dest'] || ''),
        });
      });
    } catch { /* 诊断失败不影响服务 */ }
  }

  // ── 对外面：只有**被消费的**那几个 ───────────────────────────────────────────
  // `appendDiagLine` / `traceRequests` / `traceMediaRequests` 由内核解构后注入各族
  // （`lib/kernel/host-kernel.js` 的解构处）；`foldTokenPath` 是上游门面的同名导出（token 折叠的唯一实现，
  // 判据 D 段直接对它下断言）。其余内部常量与状态（`DIAG_MAX_BYTES` / `diagBytes` /
  // `REQ_LOG_*` / `reqLogSeen` / `reqLogSeenTouch`）**不外泄** —— 判据 H1 用"键集逐字相等"
  // 钉住这条面，外泄一个名字就判红。
  return {
    appendDiagLine,
    foldTokenPath,
    traceRequests,
    traceMediaRequests,
  };
}
