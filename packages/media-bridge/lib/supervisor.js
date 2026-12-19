/**
 * supervisor.js — media-bridge 子进程的守护与协议客户端（宿主侧）。
 *
 * 传输用 **stdio NDJSON**（`media-bridge serve`），不用它的 HTTP 服务：端口分配、
 * 防火墙、孤儿进程都不用管，stdin 一关子进程就干净退出；中间件的 HTTP 面默认
 * CORS `*` 且没有插件路由那道能力头栅栏，对「本机任意进程/页面都能读你在放什么、
 * 还能反向控制」这件事没有必要，不启用。
 *
 * 职责边界（对上层只暴露 legacy 那套同名 API，见同目录 `backend.js`）：
 *   - spawn / 握手（校验 `hello.protocol`）/ 订阅事件 / 退避重启 / 空闲停进程
 *   - 把事件流维护成**快照缓存**，`nowPlaying()` / `spectrum()` 只读缓存
 *     —— 消费端不轮询中间件（它自己的 1s 基线轮询 + 控制后突发窗口才是权威）
 *   - 位置外推：快照里的 `positionMs` 是「上报时刻」的值，读的时候按
 *     `positionMs + (now - refMs) * rate` 外推（暂停/停止不外推）
 *
 * 协议约定（media-bridge 上游包的 docs/PROTOCOL.md）：**有 `ok` 是响应、有 `event` 是事件**，
 * 事件会插在任意两条响应之间 —— 所以绝不能用「下一行就是我的响应」这种读法。
 */
import { spawn as spawnDefault } from 'node:child_process';
import {
  PROTOCOL_VERSION, BANDS, SPECTRUM_INTERVAL_MS, CALL_TIMEOUT_MS,
  SPAWN_TIMEOUT_MS, bootCallTimeoutMs, POSTURES, postureOrder, KILL_GRACE_MS, MAX_RESTARTS,
  RESTART_WINDOW_MS, STATUS_REFRESH_MS, IDLE_STOP_MS, stateCode, MEDIA_CONTROL_ACTIONS,
  CONTROL_TIMEOUT_MS, bootAttemptBudgets, bridgeServeArgs,
} from './supervisor-protocol.js';

/**
 * 建一个中间件监督者：起子进程、走 hello/subscribe/now 协议、崩溃重启与空闲停进程。
 *
 * @param {object} o
 * @param {string} o.binPath 中间件可执行文件（`provision.js` 解析出的产物路径）
 * @param {string} o.cacheDir 中间件的 `--cache-dir`（缓存根由 backend.js **每次现问**后传入）
 * @param {(text: any, level?: string) => void} [o.log] 日志被调用面（`log(msg, level?)`）；缺省空实现
 * @param {(name: string, data?: unknown) => void} [o.diag] 诊断上报（宿主注入 `appendDiagLine` 包装）
 * @param {((why: string) => void)|null} [o.onFatal] 判定"跑不起来"时的回调（上层据此回落 legacy）
 * @param {any} [o.spawnImpl] 仅单测：替换 `child_process.spawn`。
 */
export function createBridgeSupervisor({ binPath, cacheDir, log = () => {}, diag = () => {}, onFatal = null, spawnImpl = null }) {
  // 可注入的 spawn 仅供单测替换进程创建；默认仍走 node:child_process 的原生 spawn。
  const spawn = spawnImpl || spawnDefault;
  let child = null;
  let buf = '';
  let seq = 0;
  const pending = new Map();
  const optsRef = { audio: true, mock: false };

  let started = false;
  let stopping = false;
  let booted = false;        // hello/subscribe/now 已走通
  let asleep = false;        // 空闲停过，下次取数自动唤醒
  let fatal = '';            // 非空 = 不再重启（上层据此回落 legacy）
  let info = null;           // hello 的结果
  let snap = null;           // { hasMedia, track, playback, capabilities }
  let art = { path: '', mime: '' };
  let spectrum = new Uint8Array(BANDS);
  let sources = [];
  let lastError = '';
  let lastStderr = '';
  // 子进程 stdout 上**非协议**输出的第一行（横幅 / 用法 / 报错文本都可能走 stdout）。
  // 为什么值得留：引导失败的典型形态是「进程活着、stderr 为空、hello 不回」——那种现场里
  // stdout 是唯一还可能说话的一条流 —— 不留住它，引导失败时就只剩一句「hello 超时」无从下手。
  let lastStdout = '';
  // 实际用上的 spawn 姿势（windows 上先试 detached 再试 plain）：失败行里必须能看出用的是哪种，
  // 否则「同一份产物在本机就绪、在别的环境不吭声」永远分不清是姿势差异还是产物差异。
  let spawnVia = '';
  let lastUsedAt = Date.now();
  let lastStatusAt = 0;
  let statusRefreshing = false;
  const restartAt = [];
  let restartTimer = null;
  let idleTimer = null;
  let booting = null;

  // ── 协议收发 ───────────────────────────────────────────────────────────────
  function onLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.event) { onEvent(msg); return; }
    if (msg.id !== undefined && msg.id !== null && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error((msg.error && (msg.error.code + ': ' + msg.error.message)) || '协议错误'));
    }
  }

  function onEvent(ev) {
    const ts = Number(ev.tsMs) || Date.now();
    switch (ev.event) {
      // 事件顺序有保证：track → playback → artwork。
      case 'track':
      case 'playback':
        if (ev.now) applySnapshot(ev.now, ts);
        break;
      case 'artwork':
        if (ev.artwork) {
          art = { path: String(ev.artwork.path || ''), mime: String(ev.artwork.mime || '') };
          if (snap && snap.track) snap.track.artwork = ev.artwork;
          diag('media-artwork', { mime: art.mime, bytes: Number(ev.artwork.bytes) || 0 });
        }
        break;
      case 'status':
        if (ev.status && Array.isArray(ev.status.sources)) sources = ev.status.sources;
        break;
      case 'spectrum':
        if (ev.frame && Array.isArray(ev.frame.bands)) frameToSpectrum(ev.frame.bands);
        break;
      case 'error':
        lastError = String(ev.message || ev.code || '未知错误');
        log('中间件报错：' + lastError, 'warn');
        diag('media-error', { source: ev.source || '', code: ev.code || '', message: lastError.slice(0, 200) });
        break;
      default:
        break;
    }
  }

  function frameToSpectrum(bands) {
    const out = new Uint8Array(BANDS);
    const n = Math.min(BANDS, bands.length);
    for (let i = 0; i < n; i++) {
      const v = Number(bands[i]);
      out[i] = Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v))) : 0;
    }
    spectrum = out;
  }

  /**
   * 归一化快照。事件载荷里的位置是**已经外推到事件时刻**的值
   * （`snapshot_at_now()`，positionSource=interpolated），而 updatedAtMs 仍是轮询
   * 时刻 —— 直接拿它再外推会重复计时。这里把参考时刻改写成事件时刻，之后所有读取
   * 都走同一条外推公式。
   */
  function applySnapshot(now, refMs) {
    snap = now;
    const pb = snap && snap.playback;
    if (pb && pb.positionSource === 'interpolated' && refMs) pb.updatedAtMs = refMs;
    const a = snap && snap.track && snap.track.artwork;
    if (a && a.path) art = { path: String(a.path), mime: String(a.mime || '') };
  }

  function call(method, params = {}, timeoutMs = CALL_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!child || !child.stdin || child.stdin.destroyed) { reject(new Error('中间件未运行')); return; }
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(method + ' 超时'));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }

  function drainPending(err) {
    for (const [, p] of pending) { clearTimeout(p.timer); try { p.reject(err); } catch { /* ignore */ } }
    pending.clear();
  }

  // ── 进程生命周期 ───────────────────────────────────────────────────────────
  /** 命令行：把宿主设置翻译成中间件开关（真源是导出的 `bridgeServeArgs`）。 */
  function childArgs() {
    return bridgeServeArgs({
      cacheDir,
      audio: optsRef.audio,
      mock: optsRef.mock,
      verbose: process.env.DSH_WE_MEDIA_DEBUG === '1',
    });
  }

  /**
   * 杀掉一个可能**还没真正 spawn 出来**的子进程。
   *
   * 实测：macOS 首次执行刚下载的二进制时，安全检查会让 'spawn' 事件晚到好几秒；
   * 这时 `awaitSpawn` 超时后立刻 `kill()` 是打在空气上（pid 还没落地），进程随后才
   * 起来并且没人回收 —— 留下一只孤儿（跑完自检后 `pgrep media-bridge` 能看到它）。
   * 所以补一手：无论何时真的 spawn 出来，立刻杀。
   */
  function killWhenSpawned(p) {
    if (!p) return;
    if (p.pid !== undefined) { try { p.kill('SIGKILL'); } catch { /* 还没起来，走下面那一手 */ } }
    p.once('spawn', () => { try { p.kill('SIGKILL'); } catch { /* ignore */ } });
  }

  /** 等到子进程真的 spawn 出来（或报错）。dsh web 的受限上下文里管道 spawn
   *  失败是以 'error' 事件到达的，不是同步抛异常。
   *  @returns {Promise<void>} 'spawn' ⇒ resolve(void)；'error' / 超时 ⇒ reject */
  function awaitSpawn(p) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        reject(new Error('spawn 超时'));
      }, SPAWN_TIMEOUT_MS);
      p.once('spawn', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      });
      p.once('error', (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  /** 用**指定的一种** spawn 姿势起进程（换姿势重试由 `startBoot()` 编排）。 */
  async function spawnChild(posture) {
    // dsh web 的受限 spawn 上下文里出现过「带管道直接 spawn 失败」（ffmpeg 那条
    // 链路踩过），所以两种姿势都试；失败原因写进 diag，别让它看起来像协议问题。
    // ⚠️ 这里只管**起进程**这一层：起得来但握手不吭声的抖动由 `startBoot()` 换姿势重试。
    // ⚠️ 保持 `spawn(binPath, …, ...a.opts)` 这个**字面形态**：`test/verify-scene-live.mjs`
    //    的"平台 spawn 点都带 windowsHide"按这条正则认它（姿势表怎么存都行，展开点别改名）。
    const a = { name: posture, opts: POSTURES[posture] };
    let p = null;
    try {
      p = spawn(binPath, childArgs(), { stdio: ['pipe', 'pipe', 'pipe'], ...a.opts });
      await awaitSpawn(p);
      spawnVia = a.name;
      return p;
    } catch (err) {
      const msg = `${posture}: ${String(err && err.message ? err.message : err)}`;
      killWhenSpawned(p);
      throw new Error('无法启动中间件（' + msg + '）', { cause: err });
    }
  }

  function attach(p) {
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (line.trim()) {
          // 协议行一律以 `{` 开头；第一行不这样的就是子进程自己在说话（诊断用，且只留第一行：
          // 横幅通常只有一行，而后续的协议行没有信息量）。
          if (!lastStdout && line.charCodeAt(0) !== 0x7b) lastStdout = line.slice(0, 200);
          onLine(line);
        }
      }
      if (buf.length > 1 << 20) buf = '';   // 防御：半行堆积不该无限增长
    });
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (chunk) => {
      const text = String(chunk).trim();
      if (!text) return;
      lastStderr = text.slice(0, 400);
      if (process.env.DSH_WE_MEDIA_DEBUG === '1') log('中间件: ' + lastStderr, 'info');
    });
    p.on('exit', (code, signal) => {
      if (child !== p) return;
      child = null;
      booted = false;
      drainPending(new Error('中间件已退出'));
      if (stopping || asleep) return;
      onUnexpectedExit(code, signal);
    });
  }

  function onUnexpectedExit(code, signal) {
    const now = Date.now();
    restartAt.push(now);
    while (restartAt.length && now - restartAt[0] > RESTART_WINDOW_MS) restartAt.shift();
    const reason = `中间件退出（code ${code}${signal ? ', ' + signal : ''}）${lastStderr ? '：' + lastStderr : ''}`;
    lastError = reason;
    diag('media-exit', { code, signal, restarts: restartAt.length });
    if (restartAt.length > MAX_RESTARTS) {
      fatal = `${reason} —— 连续失败 ${restartAt.length} 次，本次会话改用内置实现`;
      log(fatal, 'warn');
      diag('media-fatal', { reason: fatal.slice(0, 200) });
      if (typeof onFatal === 'function') { try { onFatal(fatal); } catch { /* ignore */ } }
      return;
    }
    const delay = 500 * Math.pow(2, Math.max(0, restartAt.length - 1));
    log(`中间件退出，${delay}ms 后重启（第 ${restartAt.length} 次）`, 'warn');
    restartTimer = setTimeout(() => {
      restartTimer = null;
      startBoot();
    }, delay);
    if (restartTimer.unref) restartTimer.unref();
  }

  /** 拉起并握手（幂等：并发调用共用同一个 promise）。 */
  function startBoot() {
    if (booting) return booting;
    if (stopping || fatal) return Promise.resolve(false);
    booting = (async () => {
      const bootMs = bootCallTimeoutMs();   // 逐次读取：调用方可在 import 之后设 env
      const budgets = bootAttemptBudgets(bootMs);
      const order = postureOrder();
      /** 每次尝试的现场（顺序即尝试顺序；失败行/D 诊断都按它逐条列出）。 */
      const attempts = [];
      let hello = null;
      try {
        for (let i = 0; i < order.length; i++) {
          const posture = order[i];
          // ⚠️ **每轮开始前重读取消状态**：`stop()`（关该行 / HMR / 卸载）可能落在上一轮的
          // hello 窗口里。那时 `child = null` 已被 `hardStop()` 置空、`child` 上的 SIGTERM/SIGKILL
          // 也已发过 —— 若这里不再查一次，循环会**再起一个子进程**；而第 2 轮一旦握手成功就会走
          // 下面的 `return true`，绕过末尾那条兜底 `hardStop()` ⇒ 一个没人管的中件子进程
          // （连同系统音频采集）活到宿主退出。判据见 test/verify-media-bridge.mjs 的取消一节。
          if (stopping || fatal) {
            attempts.push({ posture, skipped: '已停止（stop()/fatal），不再重试' });
            break;
          }
          // 第二次只在**还剩够用的预算**时发生：预算不在"两次之间分配" ⇒ 绝不翻倍。
          const attemptMs = i === 0 ? budgets.first : budgets.second;
          if (attemptMs <= 0) { attempts.push({ posture, skipped: '剩余预算不足，未尝试' }); break; }
          const t0 = Date.now();
          // 每次尝试的现场**各自重置**：上一轮子进程说过的话不能算到这一轮头上。
          buf = '';
          lastStdout = '';
          lastStderr = '';
          try {
            const p = await spawnChild(posture);
            // stop() 可能落在等待 'spawn' 的窗口里：那时 hardStop 看不到 child，杀不到
            // 尚未赋值的进程；返回后必须立刻复查并自行收掉，不能把这个子进程接活。
            if (stopping || fatal) {
              try { if (p.pid !== undefined) p.kill('SIGKILL'); } catch { /* ignore */ }
              attempts.push({ posture, skipped: '等待 spawn 期间已停止' });
              break;
            }
            child = p;
            asleep = false;
            attach(p);

            const h = await call('hello', {}, attemptMs);
            if (!h || Number(h.protocol) !== PROTOCOL_VERSION) {
              throw new Error(`协议版本不匹配（中间件 protocol=${h && h.protocol}，本插件支持 ${PROTOCOL_VERSION}）`);
            }

            const events = ['track', 'playback', 'artwork', 'status'];
            if (optsRef.audio) events.push('spectrum');
            await call('subscribe', optsRef.audio
              ? { events, intervalMs: SPECTRUM_INTERVAL_MS }
              : { events }, attemptMs);

            // 初始快照用 interpolate:false：拿原始轮询值 + updatedAtMs，外推自己做
            //（服务端外推一次、这里再外推一次 = 进度条跑得比歌快）。
            const now = await call('now', { interpolate: false }, attemptMs);
            if (now) applySnapshot(now, Date.now());
            try {
              const st = await call('status', {}, attemptMs);
              if (st && Array.isArray(st.sources)) sources = st.sources;
            } catch { /* 状态拿不到不影响取数 */ }

            info = h;
            hello = h;
            attempts.push({ posture, ms: Date.now() - t0, ok: true });
            break;
          } catch (err) {
            // ⚠️ `alive` 必须在 `hardStop()` **之前**取：后者第一件事就是把 `child` 置 null，
            // 之后 `Boolean(child)` 恒 false ⇒ 失败行里的"存活="永远为 false，而这一列正是
            // 区分「起不来」与「起来了但不吭声/报错」的唯一线索（CI run 38357286484 的形态）。
            const alive = Boolean(child);
            const spoke = lastStderr ? 'stderr：' + lastStderr
              : (lastStdout ? 'stdout：' + lastStdout : '两路输出都为空');
            attempts.push({
              posture, ms: Date.now() - t0, ok: false, alive, spoke,
              reason: String(err && err.message ? err.message : err),
            });
            lastError = String(err && err.message ? err.message : err);
            hardStop();
            // 握手失败（尤其"存活=true、两路输出皆空、hello 超时"）⇒ 换**另一种** spawn 姿势重来，
            // 这正是 CI run 38357286484 那次抖动的形态；两次都失败才判负。
            // ⚠️ 循环开头还有一次 `stopping || fatal` 复查（stop() 可能就落在这一轮里）；
            //    这里不再起进程，只记一条日志。
            const next = order[i + 1];
            if (next && budgets.second > 0 && !stopping && !fatal) {
              log(`中间件握手失败（姿势=${posture}，${Date.now() - t0}ms，存活=${alive}，${spoke}）`
                + ` ⇒ 换 spawn 姿势重试：${posture} → ${next}（总预算 ${bootMs}ms 不翻倍）`, 'warn');
              diag('media-boot-retry', {
                from: posture, to: next, firstMs: Date.now() - t0, alive,
                reason: lastError.slice(0, 120),
              });
            }
          }
        }

        if (hello) {
          booted = true;
          lastError = '';
          restartAt.length = 0;
          log(`系统媒体中间件就绪：${hello.provider || ''} ${hello.version || ''}（${hello.platform || ''}/${hello.arch || ''}）`
            + (optsRef.audio ? '，含系统音频' : '，仅元数据'), 'info');
          diag('media-ready', {
            version: hello.version, provider: hello.provider, platform: hello.platform,
            arch: hello.arch, audio: optsRef.audio, via: spawnVia,
          });
          return true;
        }

        // 两次都失败 ⇒ 一条失败行，逐次点名"用了哪种姿势、各花了多久、当时子进程什么样"。
        // 子进程**自己说的话**必须出现在失败行里：`hello 超时`（起来了但不吭声）与
        // 「起来了、报了错」是两种完全不同的故障 —— 只报一句「hello 超时」时无从下手。
        // 失败行的既有 token（`中间件启动失败：` / `预算 Nms` / `存活=` / `姿势=`）逐字保留。
        const last = attempts[attempts.length - 1] || {};
        const detail = attempts.map((a, i) => `尝试 ${i + 1}/${attempts.length}：${a.posture} `
          + (a.skipped ? a.skipped
            : `${a.ms}ms 存活=${a.alive} ${a.spoke}${a.ok ? '' : '，原因=' + String(a.reason).slice(0, 120)}`))
          .join('；');
        log('中间件启动失败：' + lastError + '（预算 ' + bootMs + 'ms，存活=' + Boolean(last.alive)
          + '，姿势=' + (spawnVia || last.posture || '?') + '，' + detail + '）', 'warn');
        diag('media-boot-failed', {
          reason: lastError.slice(0, 200), bin: binPath, budgetMs: bootMs, alive: Boolean(last.alive),
          via: spawnVia || last.posture || '', stderr: lastStderr.slice(0, 200), stdout: lastStdout.slice(0, 200),
          attempts: attempts.map((a) => ({ posture: a.posture, ms: a.ms || 0, ok: Boolean(a.ok), alive: a.alive })),
        });
        // 首次启动、崩溃后的定时重启、空闲后的 touch() 唤醒都会走这里。此前失败只返回 false：
        // backend 在空闲失败后仍把 bridge 当 selected（useBridge=true/fatal 仍为空），而 asleep
        // 已被 touch 清零，后续请求永远不再尝试启动，只会一直读旧快照。失败的启动必须终结
        // 本次会话的 bridge 选择并通知上层回落 legacy，不能留下一个没有唤醒路径的死后端。
        // booting 是单飞 Promise；失败只可能是首次启动/重启/唤醒的终态，fatal 只从空置一次。
        // eslint-disable-next-line require-atomic-updates
        fatal = `中间件启动失败（${lastError || '未知错误'}），本次会话改用内置实现`;
        diag('media-fatal', { reason: fatal.slice(0, 200) });
        if (typeof onFatal === 'function') { try { onFatal(fatal); } catch { /* ignore */ } }
        hardStop();
        return false;
      } finally {
        booting = null;
      }
    })();
    return booting;
  }

  /** 兜底刷新 status（节流；见 STATUS_REFRESH_MS 的说明）。 */
  function refreshStatusSoon() {
    const now = Date.now();
    if (statusRefreshing || now - lastStatusAt < STATUS_REFRESH_MS) return;
    lastStatusAt = now;
    statusRefreshing = true;
    call('status')
      .then((st) => { if (st && Array.isArray(st.sources)) sources = st.sources; })
      .catch(() => { /* 拿不到就保持旧值 */ })
      .finally(() => { statusRefreshing = false; });
  }

  function touch() {
    lastUsedAt = Date.now();
    if (asleep && !fatal && !stopping) {
      asleep = false;
      startBoot();     // 空闲退出后自动唤醒；本次读到的还是旧快照/空谱，几百毫秒后恢复
    }
  }

  function ensureIdleTimer() {
    if (idleTimer || !IDLE_STOP_MS) return;
    idleTimer = setInterval(() => {
      if (stopping || !child) return;
      if (Date.now() - lastUsedAt < IDLE_STOP_MS) return;
      log('媒体中间件空闲超时，退出（下次被访问时自动拉起）', 'info');
      diag('media-idle-stop', { idleMs: Date.now() - lastUsedAt });
      asleep = true;
      hardStop();
    }, Math.min(60 * 1000, Math.max(5000, Math.floor(IDLE_STOP_MS / 4))));
    if (idleTimer.unref) idleTimer.unref();
  }

  /** 关掉子进程；child 置空后 exit 处理器不会再当成崩溃。 */
  function hardStop() {
    const p = child;
    child = null;
    booted = false;
    drainPending(new Error('中间件已停止'));
    if (!p) return;
    try { p.stdin.end(); } catch { /* ignore */ }
    // SIGTERM **立即**发（实测：host 退出仅 ~0.2s ⇒ 任何延迟发的 unref 定时器都
    // 没机会触发，media-bridge 子进程会变孤儿一直活着，每次用过媒体就漏一个）。
    // 判 pid 再 kill：`stop()` 可能在 spawn 还没落地（或已经失败）时到达，那种情况下
    // `kill()` 会同步挂死事件循环；pid 不在就没有进程可杀，兜底交给 killWhenSpawned。
    if (p.pid !== undefined) { try { p.kill('SIGTERM'); } catch { /* 还没起来，交给下面的 SIGKILL 兜底 */ } }
    const t2 = setTimeout(() => killWhenSpawned(p), KILL_GRACE_MS);
    if (t2.unref) t2.unref();
  }

  function statusOf(name) {
    return sources.find((s) => s && s.name === name) || null;
  }

  /** 中间件数据源状态 → legacy 后端的 status 形状（设置界面按 status 决定提示）。 */
  function mapSource(name, fallbackStatus) {
    const s = statusOf(name);
    if (!s) return { status: fallbackStatus, hint: '' };
    const st = s.state === 'error' ? 'unavailable' : String(s.state || fallbackStatus);
    return { status: st, hint: String(s.hint || '') };
  }

  return {
    /** 启动并握手。resolve(false) = 起不来（含 spawn 失败/协议不符/超时）。 */
    async start(opts = {}) {
      if (started) return booted;
      if (stopping) return false;
      started = true;
      Object.assign(optsRef, {
        audio: opts.audio !== false,
        mock: opts.mock === true || process.env.DSH_WE_MEDIA_PROVIDER === 'mock',
      });
      ensureIdleTimer();
      lastUsedAt = Date.now();
      return startBoot();
    },
    /**
     * 运行时切换系统音频采集：子进程的 --no-audio / subscribe 是启动参数，必须真正重启
     * 子进程才能停掉或恢复采集。仅更新 optsRef 的假切换不算数。
     * @param {boolean} enabled
     * @returns {Promise<boolean>} 新子进程是否握手成功（fatal / 停止 / 未启动时 false）
     */
    async setAudio(enabled) {
      const want = enabled !== false;
      if (optsRef.audio === want) return booted;
      optsRef.audio = want;
      if (!want) spectrum = new Uint8Array(BANDS);
      if (!started || stopping || fatal || asleep) return false;
      if (booting) { try { await booting; } catch { /* ignore */ } }
      if (stopping || fatal || optsRef.audio !== want || !child) return false;
      // 换掉子进程 = 真正停止旧的音频采集进程，再按新参数重新握手/订阅。
      hardStop();
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
      return startBoot();
    },
    stop() {
      stopping = true;
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
      if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
      hardStop();
    },
    /** 子进程活着且握手通过（上层据此决定「当前用谁取数」）。 */
    ready: () => Boolean(child && booted && !fatal),
    fatalReason: () => fatal,
    lastError: () => lastError,
    info: () => (info ? { ...info } : null),

    // ── 与 legacy 同名的取数 API ──────────────────────────────────────────────
    spectrum: () => { touch(); return spectrum; },
    nowPlaying() {
      touch();
      if (!snap || !snap.hasMedia || !snap.track) return null;
      const t = snap.track;
      const pb = snap.playback || {};
      const durMs = Number(pb.durationMs) || Number(t.durationMs) || 0;
      const playing = pb.state === 'playing';
      let posMs = Number(pb.positionMs) || 0;
      if (playing && pb.positionSource !== 'unavailable') {
        const ref = Number(pb.updatedAtMs) || 0;
        const rate = Number.isFinite(Number(pb.rate)) && Number(pb.rate) > 0 ? Number(pb.rate) : 1;
        if (ref) posMs += Math.max(0, Date.now() - ref) * rate;
        if (durMs > 0) posMs = Math.min(posMs, durMs);
      }
      const hasArt = Boolean(art.path);
      return {
        hasMedia: true,
        title: String(t.title || ''),
        artist: String(t.artist || ''),
        album: String(t.album || ''),
        albumArtist: String(t.albumArtist || ''),
        playing,
        state: stateCode(pb.state),
        position: Math.max(0, posMs) / 1000,
        duration: durMs / 1000,
        thumbnail: hasArt ? '/wallpaper-engine/now-playing/artwork' : undefined,
        loopMode: String(pb.loopMode || ''),
        shuffle: pb.shuffle === true,
        appName: String((t.source && t.source.appName) || ''),
      };
    },
    artworkFile: () => (art.path || null),
    artworkMime: () => (art.mime || ''),
    /**
     * 反向控制：动作名 → 中间件的 `control` RPC（白名单见 MEDIA_CONTROL_ACTIONS）。
     *
     * 两条不可省的收尾：① `touch()` —— 空闲停掉的子进程要先被唤醒，否则「点播放」
     * 在停着的后端上永远超时；② 响应里带回的 `now` 快照**立刻**写进缓存 ——
     * 中间件发完命令会开突发窗口重轮询，但事件到达前宿主的 Now Playing 与壁纸的
     * 播放/暂停图标会慢一拍（用户点完按钮看不到反馈）。
     *
     * 返回 `{ ok }` 而不是抛：这是"用户点一下"的交互，失败要能显示成不可用，
     * 不该把调用方的响应链打断（调用方是路由）。
     */
    async control(action) {
      const mapped = MEDIA_CONTROL_ACTIONS[action];
      if (!mapped) return { ok: false, error: 'unknown-action' };
      touch();
      if (booting) {
        try { await booting; } catch { /* fall through to explicit not-ready */ }
      }
      if (!(child && booted && !fatal)) return { ok: false, error: lastError || '中间件未运行' };
      try {
        const report = await call('control', { action: mapped }, CONTROL_TIMEOUT_MS);
        if (report && report.now) applySnapshot(report.now, Date.now());
        return { ok: true, action, outcome: (report && report.outcome) || null };
      } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        diag('media-control', { action: mapped, error: msg.slice(0, 120) });
        return { ok: false, error: msg };
      }
    },
    status() {
      touch();
      refreshStatusSoon();
      // 用户主动关掉音频时给一个明确的「关了」，而不是中间件那边的环境缺失提示。
      const audio = optsRef.audio
        ? mapSource('audio', 'idle')
        : { status: 'off', hint: '已在设置中关闭「系统音频反应」' };
      const np = mapSource('metadata', 'idle');
      return {
        backend: 'bridge',
        bridge: info ? {
          version: info.version, platform: info.platform, arch: info.arch,
          provider: info.provider, protocol: info.protocol, pid: info.pid,
          features: Array.isArray(info.features) ? info.features : [],
        } : null,
        audio: { status: audio.status, hint: audio.hint },
        nowPlaying: { status: np.status, hint: np.hint },
        sources: sources.slice(),
      };
    },
  };
}
