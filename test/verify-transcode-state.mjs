// Verify the frame-skip transcode (抽帧转码) state machine against the emitted
// client bundle, focusing on the fps-cap switching bug:
//
//   switching 30→60 DIRECTLY while the 30fps transcode is still in flight used
//   to be treated as "already working on it" — the stale 30fps request then
//   completed, swapped the video to a 30fps re-encode and marked the state
//   "ready" while the picker advertised the NEW cap ("已切换至 60fps 抽帧版").
//   Only a round-trip through 无限制 (cap 0) cleared the latch, which is why
//   that workaround "fixed" it.
//
// This drives the REAL bundle through apply() + the picker's onClick handlers
// with a controllable fetch mock and asserts:
//   1. clicking 60fps while the 30fps request is in flight ABORTS the 30fps
//      request and starts a fresh 60fps one (no stale swap ever happens);
//   2. the completed 60fps request swaps the video in and reports ready with
//      the CORRECT cap;
//   3. switching back to 30fps after the swap starts + completes a 30fps
//      request and the state/UI stay truthful.
//
// Usage: node test/verify-transcode-state.mjs
import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createTranscodeKit } from '../lib/media/transcode.js';
import { stripComments } from './tools/js-text.mjs';
import { clientText as clientFamily } from './tools/src-scope.mjs';

const results = [];
/** 转码编码器兜底（issue：只有 NVENC ⇒ 无 NVENC 的 ffmpeg 必然全失败）。 */
{
  // 抽帧转码实现住 lib/media/transcode.js（P0 库化；判据原先直读上游同名副本 lib/transcode.js，
  // task-10 A 已把该副本的修复搬进真源、把本判据重指过来，并在本批末次提交删掉了该副本）
  // ⇒ 文本判据合并两处；判据/期望值一字未改。
  const idx = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
    + readFileSync(new URL('../lib/media/transcode.js', import.meta.url), 'utf8');
  const oldBaseForm = idx.includes("'-map', '0:v:0', '-an', '-preset', 'p1',");
  const p1OnlyInEncTune = idx.includes("av1_nvenc: ['-preset', 'p1'")
    && idx.includes("h264_nvenc: ['-preset', 'p1'");
  const encTune = idx.includes('const ENC_TUNE = {');
  // 判据提成命名函数，让**阳性（真源码）与阴性（诱饵）走同一条判据**：拿测试自己刚写下的
  // 两个字面量互 `contains`（A3）对任何实现都真，零鉴别力。
  const swFallbackIn = (text) => text.includes("libx264: ['-preset', 'veryfast', '-crf', '20']")
    && text.includes("for (const enc of ['av1_nvenc', 'h264_nvenc', 'libx264'])");
  check('转码：NVENC 专属 preset 已从公共参数移出（旧 base 形态不存在且 p1 只在 ENC_TUNE）',
    !oldBaseForm && p1OnlyInEncTune);
  check('转码：质量参数按编码器拆分（ENC_TUNE）', encTune);
  check('转码：libx264 软件兜底在列（无 NVENC 的 ffmpeg 也能出片）', swFallbackIn(idx));
  const decoy = "const base = ['-i', abs, '-preset', 'p1'];\nfor (const enc of ['av1_nvenc', 'h264_nvenc']) {}";
  check('negative control: 旧的 NVENC-only 写法被**同一条判据**判出（libx264 兜底缺失）',
    swFallbackIn(decoy) === false);
}
/** 派生媒体族（`/media-info` · `/transcode-progress` · `/transcoded` · `/video-preview`）
 *  已搬到 lib/routes/media-derived.js（逐条理由见该文件头）。这里钉两件事：
 *  ① 门面里零残留、四条注册都在族文件里；② **调用点早于 `/media` 字节族** —— 后者的
 *  `prefix` 匹配器会把 `…/media-info/…` 一并吞掉（搬迁前那条注释就是为此而写）。
 *  ⚠️ `/media` 循环本身也已搬到 `lib/routes/media-bytes.js`，所以这条对比现在是"两个
 *  **门面里的调用点**先后"（两族都不在门面里注册路由字面量）。 */
{
  const host = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8');
  const derived = readFileSync(new URL('../packages/media-bridge/lib/routes/media-derived.js', import.meta.url), 'utf8');
  const stale = /path: `\$\{BASE\}\/(media-info|transcode-progress|transcoded|video-preview)`/;
  const PATHS = ['media-info', 'transcode-progress', 'transcoded', 'video-preview'];
  check('派生媒体族：四条路由已搬进 lib/routes/media-derived.js（门面里零残留）',
    !stale.test(host) && PATHS.every((p) => derived.includes('path: `${BASE}/' + p + '`')));
  // S5c 刀2：两族都出户后，调用点先后搬到了包入口（`packages/media-bridge/lib/index.js`）——
  // prefix 吞噬的防线跟着调用点走，所以这条对比读包入口而不是门面。
  const entry = readFileSync(new URL('../packages/media-bridge/lib/index.js', import.meta.url), 'utf8');
  const callAt = entry.indexOf('registerMediaDerivedRoutes(webServer, {');
  const bytesAt = entry.indexOf('registerMediaBytesRoutes(webServer, {');
  check('派生媒体族：调用点在包入口里，且早于 /media 字节族（晚注册会被 prefix 吞掉）',
    callAt > 0 && bytesAt > 0 && callAt < bytesAt);
  check('negative control: 门面里重新出现被搬走的路由字面量会被这条判据拒掉',
    stale.test(host + '\n  path: `${BASE}/media-info`,'));
}

/** 「有缓存转码就直接播转码」（m01627 的第二半）：宿主**只读**回答"这个上限的抽帧版在不在
 *  盘上"，客户端据此在**建层之前**就把抽帧版当 src，而不是先取原片再等探针回来换源。
 *  这里钉三件事：① 键只有一份（转码落盘与只读判定共用 `transcodeCacheKey`）；② `/media-info`
 *  的回答必须来自只读的 `transcodeCached`，**顺手起转码**要被拒；③ 客户端确实带着当前上限去问，
 *  并把这个回答记成 `selection.transcodeReady`。 */
{
  // 三处被钉的文本里，`transcodeCacheKey`/`transcodeCachePathFor` 的实现住 lib/media/transcode.js
  // （P0 库化；task-10 A 起本判据重指真源）；`transcodeCached` 仍在门面 ⇒ 合并两处文本，判据/期望值一字未改。
  const host = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
    + readFileSync(new URL('../lib/media/transcode.js', import.meta.url), 'utf8');
  const derived = readFileSync(new URL('../packages/media-bridge/lib/routes/media-derived.js', import.meta.url), 'utf8');
  const layer = readFileSync(new URL('../src/wallpaper/video-layer.js', import.meta.url), 'utf8');
  check('抽帧缓存键只有一份：落盘与"有没有缓存"共用 transcodeCacheKey(abs, mtimeMs, fps)',
    /function transcodeCacheKey\(abs, mtimeMs, fps\)/.test(host)
      && /const key = transcodeCacheKey\(abs, st\.mtimeMs, fps\);/.test(host)
      && /join\(transcodeCacheDir\(\), 'tc_' \+ transcodeCacheKey\(abs, st\.mtimeMs, fps\) \+ '\.mp4'\)/.test(host));
  check('门面把只读判定 transcodeCached 接给派生媒体族（且它就是 existsSync + 同一个路径函数）',
    /transcodeCached: \(abs, fps\) => \{/.test(host)
      && /transcodeCachePathFor\(abs, fps\)/.test(host)
      && /return Boolean\(p && existsSync\(p\)\);/.test(host));
  // `/media-info` 处理器体：从它的注册字面量到下一个 disposers.push
  const at = derived.indexOf('path: `${BASE}/media-info`');
  const body = at < 0 ? '' : derived.slice(at, derived.indexOf('disposers.push', at + 1));
  // 共享判据：阳性（真实处理器体）与阴性对照（同一处理器体的变异）都喂进它 —— 对照断的是
  // 它自己的字面量，而是"同一判据对变异文本返回 false"。
  const readOnlyAnswer = (body) => /transcode = \{ fps, cached: transcodeCached\(abs, fps\) === true \}/.test(body)
    && !body.includes('transcodeToFps(') && !body.includes('await ');
  check('/media-info 只读回答（transcode 来自 transcodeCached，处理器体里没有转码调用）',
    readOnlyAnswer(body));
  check('negative control: 把这条只读回答换成"顺手转一次"会被同一条判据拒掉',
    (() => {
      const bad = derived.replace('transcode = { fps, cached: transcodeCached(abs, fps) === true }',
        'transcode = await transcodeToFps(abs, fps)');
      const at2 = bad.indexOf('path: `${BASE}/media-info`');
      const b = at2 < 0 ? '' : bad.slice(at2, bad.indexOf('disposers.push', at2 + 1));
      return readOnlyAnswer(b) === false;
    })());
  check('客户端带着**当前上限**问 /media-info，并把"已缓存"记成 transcodeReady（唯一 URL 构造点）',
    /\?fps=" \+ encodeURIComponent\(String\(videoTranscodeAllowed\(selection\) \? \(selection\.fpsCap \|\| 0\) : 0\)\)/.test(layer)
      && /data\.transcode\.cached === true/.test(layer)
      && /selection\.transcodeReady = \{ token, fps: selection\.fpsCap, url: transcodedUrlFor\(token, selection\.fpsCap\) \};/.test(layer)
      && /function transcodedUrlFor\(token, fps\)/.test(layer));
  check('negative control: 客户端各处自己拼 transcoded URL 的形态已被唯一构造点取代',
    !layer.includes('"/wallpaper-engine/transcoded/" + encodeURIComponent(token) + "?fps=" + cap')
      && !layer.includes('"/media-info/" + encodeURIComponent(token), '));
}

/** SLICE 11（转码等待者账本）：**在途命中时加入者也必须进账本**。
 *
 *  回归面：`transcodeToFps` 命中在途条目时曾直接 `return entry.promise` ⇒ 第二个客户端的
 *  `onEntry` 从不回调 ⇒ 路由在它里面写的 `registerTranscodeWaiter(e, res)` 不执行 ⇒ 该 res
 *  从不进账本 ⇒ 第一个客户端断开就把 `waiters` 打到 0、`cancel()` 杀掉 ffmpeg 并删掉半成品，
 *  仍在等的第二个客户端收到 502。账本本身（`registerTranscodeWaiter`：「**所有**等待者断开
 *  才 cancel」）就是为多等待者写的，所以"发起者断开即整体取消"不是既定口径。
 *
 *  本段**不需要真 ffmpeg**（CI 上没有，也不该依赖）：账本条目是调用期同步建好的（任务体在
 *  第一个 `await` 处分片），所以同一次 tick 里的第二次调用必定走"加入"分支 —— 观测与判定
 *  都是确定性的、不依赖计时器。供给链被指向一个不存在的路径 ⇒ 任务体随后以 ENOENT 失败
 *  （不触发真实下载），那条路径与本段判据无关。
 *
 *  ⚠️ 本段**故意不取消**真实 kit 的在途任务：`spawnFfmpeg` 在"子进程 spawn 失败（`proc.pid`
 *  为 undefined）"之后调用 `proc.kill()` 会**同步挂死整个进程**（macOS 实测；`kill()` 不返回、
 *  事件循环被阻塞、连 watchdog 都不再触发）—— 用这种方式制造"取消"会把守卫变成挂死而不是报红。
 *  所以：加入者登记只用**同步观测**（不需要取消），账本语义用**手造条目**跑（不需要真任务）。
 */
{
  // ⚠️ 沙盒路径**动态拼**（不用 `new URL('../.test-cache/…')` 这种静态相对说明符）：
  // `test/verify-module-layout.mjs` 的口径是"源码里的静态相对路径必须指向存在的文件"，
  // 而 `.test-cache/**` 是运行时产物目录（本段跑完就 rmSync）⇒ 静态写法会随"目录当前是否在盘上"翻面。
  const root = join(fileURLToPath(new URL('..', import.meta.url)), '.test-cache', 'transcode-waiter-ledger');
  mkdirSync(root, { recursive: true });
  const src = join(root, 'fake.mp4');
  writeFileSync(src, 'not-really-an-mp4');
  process.env.DSH_WE_FFMPEG = join(root, 'no-such-ffmpeg');
  const kit = createTranscodeKit({
    // 真源 deps 契约（`lib/media/transcode.js` 文件头）：目录一律由访问器注入，
    // 本段只关心"在途命中是否登记加入者"，所以 getMediaInfo 给 null、其余指向沙盒。
    cacheBaseDir: () => join(root, 'cache'),
    configPath: () => join(root, 'config.json'),
    videoPreviewCacheDir: () => join(root, 'video-previews'),
    getMediaInfo: () => null,
    atomicTmpPath: (f) => f + '.tmp' + process.pid + '1',
    pluginRoot: root,
  });
  /** 路由侧最小的 res 替身：账本只用到 `once('close', …)`。 */
  function fakeRes() {
    const handlers = {};
    return {
      statusCode: 200,
      once: (type, fn) => { handlers[type] = fn; },
      close: () => { if (handlers.close) handlers.close(); },
    };
  }
  const cb1 = [];
  const cb2 = [];
  const p1 = kit.transcodeToFps(src, 60, (e) => cb1.push(e));
  const p2 = kit.transcodeToFps(src, 60, (e) => cb2.push(e)); // 同 tick ⇒ 命中在途分支
  p1.then(() => {}, () => {}); // 随后的 ENOENT 拒绝不属于本段判据，别变成 unhandled rejection
  const joinObservation = {
    samePromise: p1 === p2,
    creator: cb1.length,
    joiner: cb2.length,
    sameEntry: cb1.length === 1 && cb2.length === 1 && cb1[0] === cb2[0],
  };
  // 共享判据：阳性（真实观测）与阴性对照（同一判据吃"加入者未登记"的观测）都走它。
  const joinerRegisters = (o) => o.samePromise === true && o.creator === 1 && o.joiner === 1
    && o.sameEntry === true;
  check('在途命中：加入者也进账本（否则退化成"发起者断开即整体取消"）',
    joinerRegisters(joinObservation), JSON.stringify(joinObservation));
  check('negative control: 同一判据吃"加入者未登记"的观测必须为 false',
    joinerRegisters({ ...joinObservation, joiner: 0, sameEntry: false }) === false);

  // 账本语义（手造条目）：先关一个不取消，全关才 cancel。与上一条互补 —— 上一条证明"加入者
  // 登记了"，这一条证明"账本确实按**全部**等待者计数"，两条合起来才是完整语义。
  let cancelled = 0;
  const fakeEntry = { waiters: 0, cancel: () => { cancelled++; } };
  const resA = fakeRes();
  const resB = fakeRes();
  kit.registerTranscodeWaiter(fakeEntry, resA);
  kit.registerTranscodeWaiter(fakeEntry, resB);
  resA.close();
  const afterOne = { waiters: fakeEntry.waiters, cancelled };
  resB.close();
  const afterAll = { waiters: fakeEntry.waiters, cancelled };
  const ledger = (o) => o.afterOne.waiters === 1 && o.afterOne.cancelled === 0
    && o.afterAll.waiters === 0 && o.afterAll.cancelled === 1;
  check('等待者账本：先关一个不取消，全关才 cancel', ledger({ afterOne, afterAll }),
    `one=${afterOne.waiters}/${afterOne.cancelled} all=${afterAll.waiters}/${afterAll.cancelled}`);
  check('negative control: 同一判据吃"发起者一关就 cancel"的观测必须为 false',
    ledger({ afterOne: { waiters: 0, cancelled: 1 }, afterAll: { waiters: 0, cancelled: 1 } }) === false);

  // 源码形态：在途命中分支**在返回同一个 promise 之前**先回调 onEntry。负对照按字面要求做
  // "把那一行删掉"——阳性与变异跑的是同一条判据函数。
  const tcText = readFileSync(new URL('../lib/media/transcode.js', import.meta.url), 'utf8');
  const joinsThroughOnEntry = (text) => {
    const at = text.indexOf('TRANSCODE_INFLIGHT.get(cachePath)');
    if (at < 0) return false;
    const end = text.indexOf('return entry.promise;', at);
    if (end < 0) return false;
    return /onEntry\(entry\)/.test(text.slice(at, end));
  };
  const withoutOnEntry = (() => {
    const at = tcText.indexOf('TRANSCODE_INFLIGHT.get(cachePath)');
    const end = tcText.indexOf('return entry.promise;', at);
    if (at < 0 || end < 0) return tcText;
    const cleaned = tcText.slice(at, end)
      // `\r?\n`：这条判据吃的是**源码文本**，而文本的换行取决于 checkout 的 EOL。
      // 仓库已用 `.gitattributes` 把检出钉成 LF，这里再容一次 CR，避免这条负对照
      // 变成「只有 LF 检出才跑得通」的平台依赖。
      .replace(/if \(typeof onEntry === 'function'\) onEntry\(entry\);\r?\n/, '');
    return tcText.slice(0, at) + cleaned + tcText.slice(end);
  })();
  check('在途命中分支在返回同一个 promise 前先回调 onEntry（源码形态）',
    joinsThroughOnEntry(tcText));
  check('negative control: 把那一行 onEntry(entry) 删掉后同一条判据必须为 false',
    joinsThroughOnEntry(withoutOnEntry) === false);

  rmSync(root, { recursive: true, force: true });
}
/** 目录记忆化：成功才记住；运行期目录被删/首次失败后，下次调用必须重新尝试 mkdir。 */
{
  const root = join(fileURLToPath(new URL('..', import.meta.url)), '.test-cache', 'transcode-ensure-dir');
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const kit = createTranscodeKit({
    cacheBaseDir: () => join(root, 'cache'),
    configPath: () => join(root, 'config.json'),
    videoPreviewCacheDir: () => join(root, 'video-previews'),
    getMediaInfo: () => null,
    atomicTmpPath: (f) => f + '.tmp',
    pluginRoot: root,
  });
  const dir = join(root, 'runtime-deleted', 'deep');
  kit.ensureDirOnce(dir);
  const firstMade = existsSync(dir);
  rmSync(join(root, 'runtime-deleted'), { recursive: true, force: true });
  kit.ensureDirOnce(dir);
  check('转码目录：运行期被删后下一次 ensureDirOnce 会重建（不会永久记住“已建”）',
    firstMade && existsSync(dir), `first=${firstMade} recreated=${existsSync(dir)}`);
  const blocker = join(root, 'not-a-dir');
  writeFileSync(blocker, 'regular file blocks mkdir');
  const dirAfterFailure = join(blocker, 'sub');
  kit.ensureDirOnce(dirAfterFailure);
  const failedAsExpected = !existsSync(dirAfterFailure);
  rmSync(blocker, { force: true });
  kit.ensureDirOnce(dirAfterFailure);
  check('转码目录：首次 mkdir 失败不记成已完成；障碍移除后下一次调用能成功建目录',
    failedAsExpected && existsSync(dirAfterFailure), `first=${dirAfterFailure} exists=${existsSync(dirAfterFailure)}`);
  kit.dispose();
  rmSync(root, { recursive: true, force: true });
}
/** SLICE 12（kill 前必须判 pid）：`spawn` 失败（可执行文件不存在）时 ChildProcess 的
 *  `pid === undefined`，此时 `kill()` **既不抛也不返回** —— 事件循环被同步阻塞（macOS
 *  实测：连 watchdog 定时器都不再触发）。`try/catch` 因此完全无效（它挂住而不是抛），
 *  唯一的正解是调用前判 pid。本段把这条判据钉在转码族的 kill 调用点上；扫整个 `lib/**`
 *  的同类判据在 test/verify-child-kill.mjs。
 *
 *  判据作用在**剥注释后**的源码上（注释里提到 `proc.kill()` 不算调用点）—— 用共享的
 *  test/tools/js-text.mjs，而不是朴素块注释正则。阳性（真源码）与阴性（变异体）走同一条
 *  `pidUnguarded`。⚠️ 这也是本段只能钉源码形态的原因：行为判据在修复前会**挂死**而不是
 *  报红（守卫自身卡住，CI 只能超时）。
 */
{
  const tcText = readFileSync(new URL('../lib/media/transcode.js', import.meta.url), 'utf8');
  /** 判据：返回没有「子进程已建立」守卫包裹的 kill 调用点（行号）。 */
  const pidUnguarded = (text) => {
    const lines = stripComments(text).split('\n');
    const bad = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/([A-Za-z_$][\w$]*)\.kill\s*\(/);
      if (!m) continue;
      const recv = m[1];
      const win = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
      const guarded = new RegExp('\\b' + recv + '\\s*&&\\s*' + recv + '\\.pid\\b'
        + '|\\b' + recv + '\\.pid\\s*(?:!==?|===?)\\s*undefined').test(win);
      if (!guarded) bad.push(i + 1);
    }
    return bad;
  };
  const realBad = pidUnguarded(tcText);
  check('转码族每个 kill 调用点都判了「子进程已建立」（pid 落地）',
    realBad.length === 0, '未守卫行=' + JSON.stringify(realBad));
  const mutant = tcText
    .split('if (proc.pid !== undefined) { try { proc.kill(); } catch { /* ignore */ } }')
    .join('if (true) { try { proc.kill(); } catch { /* ignore */ } }')
    .split('if (curProc && curProc.pid !== undefined) { try { curProc.kill(); } catch { /* ignore */ } }')
    .join('if (curProc) { try { curProc.kill(); } catch { /* ignore */ } }');
  check('negative control: 同一条判据吃「删掉 pid 守卫」的变异体必须报出调用点',
    pidUnguarded(mutant).length > 0, '未守卫行=' + JSON.stringify(pidUnguarded(mutant)));
}
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : ''));
}
function assert(cond, name, detail) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + name + (detail ? ' — ' + detail : ''));
}

// ── React mock (same contract as verify-client.mjs) ─────────────────────────
const React = {
  Fragment: 'Fragment',
  // Function initializers are invoked (lazy useState), matching real React.
  useState: (init) => [typeof init === "function" ? init() : init, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
  createElement: (type, props, ...children) =>
    typeof type === 'function' ? type(props || {}) : ({ type, props: props || null, children }),
};

// ── DOM mock with a real-enough <video> ─────────────────────────────────────
const byId = {};
const rotationTimers = [];
function makeEl(tag) {
  const handlers = {};
  const el = {
    tagName: String(tag).toUpperCase(),
    children: [],
    dataset: {},
    attributes: {},
    style: { _props: {}, setProperty(k, v) { this._props[k] = v; }, removeProperty(k) { delete this._props[k]; } },
    className: "",
    _parent: null,
    appendChild(c) { c._parent = this; this.children.push(c); if (c.id) byId[c.id] = c; return c; },
    remove() { if (this._parent) { const i = this._parent.children.indexOf(this); if (i >= 0) this._parent.children.splice(i, 1); } if (this.id) delete byId[this.id]; },
    setAttribute(k, v) { this.attributes[k] = v; },
    removeAttribute(k) { delete this.attributes[k]; },
    querySelector(sel) {
      if (sel === 'video') return this.children.find((c) => c.tagName === 'VIDEO') || null;
      if (sel.includes('canvas')) return null;
      return null;
    },
  };
  if (String(tag).toLowerCase() === 'video') {
    Object.assign(el, {
      isConnected: true,
      src: '',
      currentTime: 0,
      duration: 60,
      playbackRate: 1,
      paused: false,
      load() { el._loadCount = (el._loadCount || 0) + 1; },
      play() { el.paused = false; return Promise.resolve(); },
      pause() { el.paused = true; },
      addEventListener(type, fn) { handlers[type] = fn; },
      removeEventListener(type) { delete handlers[type]; },
      _handlers: handlers,
    });
  }
  return el;
}

const bodyEl = makeEl('body');
const document = {
  createElement: (t) => makeEl(t),
  getElementById: (id) => byId[id] || null,
  querySelector: () => null,
  head: { appendChild: () => {} },
  body: bodyEl,
};
const localStorage = {
  _store: {},
  getItem(k) { return this._store[k] ?? null; },
  setItem(k, v) { this._store[k] = v; },
};

// ── Controllable fetch mock ─────────────────────────────────────────────────
// transcode requests are deferred so the test decides WHEN each completes;
// abort wiring lets us assert the stale request actually got cancelled.
const transcodePending = []; // { fps, url, controller, resolve, reject }
const transcodeResolved = []; // snapshots of completed requests (fps, aborted)
const transcodeAttempts = []; // every /transcoded request (including a host-gate 409)
const mediaInfoRequests = []; // fps query seen by /media-info
const DEFAULT_UPLOAD_LIMIT_BYTES = 512 * 1024 * 1024;
// 模拟真实宿主：路由读的是已落盘 setting；PUT 可由用例挂起，验证客户端不会抢跑。
const settingsGate = { persistedUploadMaxBytes: DEFAULT_UPLOAD_LIMIT_BYTES, hold: false, held: [] };
const setSettingsHold = (hold) => { settingsGate.hold = hold; };
// 夹具**故意用原生可解的容器/编码**（mp4 里的 avc1 = H.264，浏览器直接能播）：这正是
// 帧率上限必须仍然生效的那一类源。
// 口径：上限的判据是"源帧率是否高于上限"，与容器能不能原生播无关（见 src/wallpaper/video-layer.js
// 的 capNeedsTranscode）。所以夹具必须站在"原生可解 + 高帧率"这一侧。
const mediaInfo = { width: 3840, height: 2160, codec: 'avc1', fps: 120 };

function wireAbort(signal, resolve, reject) {
  if (!signal) return () => {};
  const onAbort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  if (signal.aborted) { onAbort(); return () => {}; }
  signal.addEventListener('abort', onAbort);
  return () => signal.removeEventListener('abort', onAbort);
}

const fetchMock = (url, opts) => {
  opts = opts || {};
  if (typeof url === 'string' && url.includes('/wallpaper-engine/transcoded/')) {
    const fps = Number(new URL(url, 'http://x').searchParams.get('fps'));
    transcodeAttempts.push({ fps, persistedUploadMaxBytes: settingsGate.persistedUploadMaxBytes });
    if (settingsGate.persistedUploadMaxBytes !== DEFAULT_UPLOAD_LIMIT_BYTES) {
      return Promise.resolve({ ok: false, status: 409, json: () => Promise.resolve({ error: 'transcode-disabled-by-upload-limit' }) });
    }
    return new Promise((resolve, reject) => {
      const detach = wireAbort(opts.signal, resolve, reject);
      transcodePending.push({ fps, url, signal: opts.signal || null, resolve, reject, detach });
    });
  }
  // ⚠️ 每个替身响应都必须带 `status`：真实 Response 的 `ok` **由 status 推出**，
  //    而 api-client 正是据此判成败 —— 少了 status 会被读成 0（= 失败），
  //    症状是"清单加载失败 → picker 按钮不渲染"这类看似与网络层无关的断言红。
  if (typeof url === 'string' && url.includes('/wallpaper-engine/transcode-progress/')) {
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ phase: 'transcode', percent: 50, source: 'ffmpeg', finalizing: false, eta: 10 }) });
  }
  if (typeof url === 'string' && url.includes('/wallpaper-engine/media-info/')) {
    mediaInfoRequests.push(Number(new URL(url, 'http://x').searchParams.get('fps')) || 0);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, info: mediaInfo }) });
  }
  if (typeof url === 'string' && url.includes('/wallpaper-engine/inventory')) {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        installDir: 'D:/we', total: 1, portableCount: 1, playlists: [],
        wallpapers: [
          { id: 'w1', title: 'Video W1', type: 'video', playable: true, media: '/wallpaper-engine/media/w1', mediaExt: 'mp4', preview: null, contentrating: 'Everyone' },
        ],
      }),
    });
  }
  if (typeof url === 'string' && url.includes('/wallpaper-engine/settings')) {
    const method = String(opts.method || 'GET').toUpperCase();
    if (method === 'PUT') {
      let body = null;
      try { body = JSON.parse(opts.body || '{}'); } catch { body = null; }
      const respond = () => {
        if (body && Object.prototype.hasOwnProperty.call(body, 'uploadMaxBytes')) {
          settingsGate.persistedUploadMaxBytes = body.uploadMaxBytes;
        }
        return { ok: true, status: 200, json: () => Promise.resolve({ ok: true }) };
      };
      if (settingsGate.hold) return new Promise((resolve) => { settingsGate.held.push(() => resolve(respond())); });
      return Promise.resolve(respond());
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
  }
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
};

function activePending() {
  return transcodePending.filter((p) => !p.signal || !p.signal.aborted);
}
function completeTranscode(req, ok) {
  assert(req, 'a transcode request must be pending');
  const i = transcodePending.indexOf(req);
  if (i >= 0) transcodePending.splice(i, 1);
  transcodeResolved.push({ fps: req.fps, aborted: req.signal ? req.signal.aborted : false });
  req.detach();
  if (ok) {
    req.resolve({ ok: true, status: 206, arrayBuffer: () => Promise.resolve(new Uint8Array(1)) });
  } else {
    req.reject(Object.assign(new Error('transcode failed'), { name: 'Error' }));
  }
  return req;
}

// ── Module load + apply ─────────────────────────────────────────────────────
const code = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
const cap = { handoff: null };
const sandbox = {
  window: {
    __ModuleLoader__: { load: (h) => { cap.handoff = h; } },
    setTimeout: (fn, ms) => { const t = { fn, ms, cleared: false }; rotationTimers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.cleared = true; },
    setInterval: () => ({ _interval: true }),
    clearInterval: () => {},
  },
  navigator: { userAgent: 'Mozilla/5.0 Chrome/120.0' }, // non-Edge: native <video>
  AbortController, // Node's real one: abort() must reject in-flight fetches
  setInterval: () => ({ _interval: true }), // bare setInterval in the client
  clearInterval: () => {},
  document, localStorage, fetch: fetchMock, React,
};
vm.createContext(sandbox);
new vm.Script(code, { filename: 'client.js' }).runInContext(sandbox);
const { factory } = cap.handoff;
const requireMock = (spec) => {
  if (spec === 'react') return React;
  if (spec === 'react-dom') return { createPortal: (node) => node };
  throw new Error('unexpected require: ' + spec);
};
const exportsObj = factory(requireMock);

// P-D S3c：「壁纸库」页签四节（含「当前壁纸」）已全部搬进 packages/media-bridge 的浏览器
// 半边 ⇒ 抽屉里的「选择壁纸」按钮只在该产物登记 library 节之后才出现。与真实 loader 同形，
// 在 apply() **之前**求值该产物（它的 factory 用主 bundle 的显式键集把四节登记进注册表）。
// 不装这份产物 ⇒ 下面「picker open button found」必然红 —— 那是判据在正确报警，不是回归。
{
  const wallpaperArtifact = readFileSync(
    new URL('../packages/media-bridge/lib/client.media-bridge.js', import.meta.url), 'utf8');
  const subHandoffs = [];
  sandbox.window.__ModuleLoader__ = { load: (h) => { subHandoffs.push(h); } };
  new vm.Script(wallpaperArtifact, { filename: 'client.media-bridge.js' }).runInContext(sandbox);
  sandbox.window.__ModuleLoader__ = { load: (h) => { cap.handoff = h; } };
  if (subHandoffs.length !== 1) {
    throw new Error('wallpaper 浏览器半边必须恰好注册一份 bundle（实际 ' + subHandoffs.length + ' 份）');
  }
  const wallpaperExports = subHandoffs[0].factory((spec) => (
    spec === 'dsh-plugin-wallpaper-engine' ? exportsObj : requireMock(spec)
  ));
  if (typeof wallpaperExports.apply !== 'function') throw new Error('wallpaper 浏览器半边必须导出 apply');
}

const registrations = [];
const pickerRenders = [];
const slots = {
  inject: (key, cb) => cb(),
  register: (opts, render) => { registrations.push({ key: opts.name, id: opts.id, label: opts.label, order: opts.order }); pickerRenders.push(render); },
};
const effects = [];
const ctx = { slots, effect(fn) { effects.push(fn); fn(); return fn; } };
exportsObj.apply(ctx);

// ── Tree helpers ────────────────────────────────────────────────────────────
function walk(root, visit) {
  if (Array.isArray(root)) { root.forEach((n) => walk(n, visit)); return; }
  if (!root || typeof root !== 'object') return;
  visit(root);
  if (Array.isArray(root.children)) root.children.forEach((n) => walk(n, visit));
}
function findButton(tree, cls, text) {
  let hit = null;
  walk(tree, (n) => {
    if (hit) return;
    const c = typeof n.props?.className === 'string' ? n.props.className : '';
    if (c.includes(cls) && Array.isArray(n.children) && n.children.length === 1 && n.children[0] === text) hit = n;
  });
  return hit;
}
// Wallpaper cards carry the EXACT class 'we-picker__card' (+ '--selected');
// the close card shares that class, so ALSO require the wallpaper's title.
function findWallpaperCard(tree, title) {
  let hit = null;
  walk(tree, (n) => {
    if (hit) return;
    const c = typeof n.props?.className === 'string' ? n.props.className : '';
    if ((c === 'we-picker__card' || c === 'we-picker__card we-picker__card--selected') && n.props.title === title) hit = n;
  });
  return hit;
}
function renderTree() { return pickerRenders[0](); }

// 同一套受控用例分别执行真实源码与构建产物，不在内存中打修复补丁。
function stateMachineParts(video, prep, bundled = false) {
  const between = (text, start, end) => {
    const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
    assert(a >= 0 && b > a, '状态机源码边界存在：' + start);
    return text.slice(a, b);
  };
  return between(video, 'let mediaInfoToken = "";', bundled ? '// ── 内联模块：src/media-prep.js' : 'export {')
    + between(video, 'function buildVideoMedia(sel, fitClass)', '// ═')
    + between(prep, 'function applySelection(id, opts)', 'function buildMedia(sel)');
}
function stateMachineHarness(parts) {
  const requests = [], timers = new Set();
  let prepared = null, warmed = null, metadataFailure = false, metadataHandler = null;
  const info = { codec: 'avc1', fps: 72, width: 3840, height: 2160 };
  const wallpaper = { id: 'fixture', type: 'video', media: '/wallpaper-engine/media/fixture-token', mediaExt: 'mp4' };
  const selection = { id: '', type: null, url: null, fpsCap: 30, mediaInfo: null,
    inventory: { wallpapers: [wallpaper] }, frameVariants: {}, playbackRate: 1, transcodeState: 'idle' };
  const makeVideo = () => {
    const el = makeEl('video');
    let src = '';
    el.srcWrites = 0;
    Object.defineProperty(el, 'src', { get: () => src, set(value) { src = value; el.srcWrites++; } });
    return el;
  };
  const context = vm.createContext({
    selection, AbortController, LAYER_ID: 'fixture-layer', IS_EDGE: false,
    // #409：transcodedUrlFor 现在经 apiUrl 拼（挂载前缀）。本台只测状态机，前缀恒为空。
    apiUrl: (path) => String(path),
    // #363：buildVideoMedia 里挂的右键菜单抑制器（本台只测选择状态机，给它一个空实现）
    suppressVideoContextMenu() {},
    document: { getElementById: () => null, createElement: makeVideo },
    apiJson: async (url, opts) => {
      requests.push({ url, signal: opts?.signal });
      if (url.startsWith('/transcode-progress/')) return { ok: true, data: { phase: 'idle' } };
      if (metadataHandler) return metadataHandler(url, opts);
      return metadataFailure ? { ok: false, data: null, status: 503 }
        : { ok: true, data: { info, transcode: { cached: false, fps: 30 } } };
    },
    apiFetch: async (url) => {
      requests.push({ url });
      return { ok: true, response: { arrayBuffer: async () => new ArrayBuffer(1) } };
    },
    emit() {}, persistSelection() {}, reportClientDiag() {}, cancelRotationPrepare() {},
    disposePreparedMedia() {}, cancelLiveFrameBackfill() {}, cancelLiveMount() {}, cancelLiveTransferRetryTimer() {},
    releaseRotationAudioGate() {}, syncRotationTimer() {},
    keepPlayingWallpaper: () => true, clearLiveFailure() {}, syncSceneAudio() {},
    consumePreparedMedia: () => { const el = prepared; prepared = null; return el; },
    consumeWarmVideo: () => { const el = warmed; warmed = null; return el; },
    liveLog() {}, isEffectivelyPlaying: () => true, layerStillPending: () => false, weDrawFrame() {},
    setInterval(fn) { const timer = { fn }; timers.add(timer); return timer; },
    clearInterval(timer) { timers.delete(timer); },
  });
  vm.runInContext(parts, context, { timeout: 1000 });
  return {
    selection, requests, timers, makeVideo,
    run: (text) => vm.runInContext(text, context, { timeout: 1000 }),
    failMetadata: (value) => { metadataFailure = value; },
    handleMetadata: (fn) => { metadataHandler = fn; },
    adopt: (kind, el) => { if (kind === 'prepared') prepared = el; else warmed = el; },
    dispose: () => vm.runInContext('abortTranscodeUpgrade(); abortMediaInfoProbe();', context),
  };
}
// 只排空上述 async API 的有限 Promise 链，不依赖网络或墙钟等待。
async function settleStateMachine() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
async function verifySelectionStateMachines() {
  const video = readFileSync(new URL('../src/wallpaper/video-layer.js', import.meta.url), 'utf8');
  const prep = readFileSync(new URL('../src/media-prep.js', import.meta.url), 'utf8');
  for (const [label, parts] of [
    ['source', stateMachineParts(video, prep)], ['bundle', stateMachineParts(code, code, true)],
  ]) {
    const checkState = (name, ok) => check(label + '：' + name, ok);
    {
      const h = stateMachineHarness(parts);
      try {
        h.run('applySelection("fixture")'); await settleStateMachine();
        checkState('首次探测取得真实 72fps 元数据', h.selection.mediaInfo?.fps === 72);
        h.run('applySelection("fixture")'); await settleStateMachine();
        checkState('同 token 重应用重新探测且保留元数据',
          h.requests.filter((r) => r.url.startsWith('/media-info/')).length === 2 && h.selection.mediaInfo?.fps === 72);
        h.run('maybeUpgradeToTranscoded(document.createElement("video"), "fixture-token")'); await settleStateMachine();
        checkState('重应用后仍为高帧率原生可播视频兑现抽帧决策',
          h.selection.transcodeState === 'cached' && h.requests.some((r) => r.url.includes('/transcoded/fixture-token?fps=30')));
      } finally { h.dispose(); }
      checkState('卸载清除升级轮询', h.timers.size === 0);
    }
    {
      const h = stateMachineHarness(parts);
      try {
        h.failMetadata(true); h.run('applySelection("fixture")'); await settleStateMachine();
        checkState('失败对照：元数据保持未知', h.selection.mediaInfo === null);
        h.failMetadata(false); h.run('applySelection("fixture")'); await settleStateMachine();
        checkState('首次失败后重选可重试并恢复元数据',
          h.requests.filter((r) => r.url.startsWith('/media-info/')).length === 2 && h.selection.mediaInfo?.fps === 72);
        const count = h.requests.length;
        await h.run('refreshMediaInfo()');
        checkState('普通非强制调用仍按 token 去重', h.requests.length === count);
      } finally { h.dispose(); }
    }
    for (const oldFirst of [false, true]) {
      const h = stateMachineHarness(parts), pending = [];
      try {
        Object.assign(h.selection, { type: 'video', url: '/wallpaper-engine/media/fixture-token' });
        h.handleMetadata((url, opts) => new Promise((resolve) => { pending.push({ resolve, signal: opts.signal }); }));
        const first = h.run('refreshMediaInfo(true)'), second = h.run('refreshMediaInfo(true)');
        checkState('同 token 新探测取消旧请求', pending.length === 2 && pending[0].signal.aborted && !pending[1].signal.aborted);
        if (oldFirst) {
          pending[0].resolve({ ok: false, data: null, aborted: true }); await first;
          checkState('旧响应先到不释放新请求在途标记', h.run('mediaInfoInFlight') === 'fixture-token');
        }
        pending[1].resolve({ ok: true, data: { info: { fps: 72, codec: 'avc1' } } }); await second;
        if (!oldFirst) {
          pending[0].resolve({ ok: false, data: null, aborted: true }); await first;
        }
        checkState('旧失败对象' + (oldFirst ? '先到' : '后到') + '不覆盖新元数据', h.selection.mediaInfo?.fps === 72);
        checkState('完成后释放元数据探测句柄', h.run('mediaInfoInFlight === "" && mediaInfoAbort === null'));
      } finally { h.dispose(); }
    }
    for (const kind of ['fresh', 'warmed', 'prepared']) {
      for (const cache of ['matching', 'wrong-token', 'wrong-fps', 'missing']) {
        const h = stateMachineHarness(parts);
        try {
          Object.assign(h.selection, { type: 'video', url: '/wallpaper-engine/media/fixture-token', previewUrl: '/wallpaper-engine/video-preview/fixture-token' });
          const cachedUrl = '/wallpaper-engine/transcoded/fixture-token?fps=30';
          h.selection.transcodeReady = cache === 'missing' ? null : { token: cache === 'wrong-token' ? 'other-token' : 'fixture-token', fps: cache === 'wrong-fps' ? 60 : 30, url: cachedUrl };
          const adopted = kind === 'fresh' ? null : h.makeVideo();
          if (adopted) { adopted.src = h.selection.url; h.adopt(kind, adopted); }
          const media = h.run('buildVideoMedia(selection, " we-media--fit")');
          checkState(kind + '/' + cache + '：缓存选择与元素身份正确',
            media.src === (cache === 'matching' ? cachedUrl : h.selection.url)
            && (kind === 'fresh' || media === adopted));
          checkState(kind + '/' + cache + '：不误标帧率且保留播放/布局契约',
            (cache === 'matching' ? media.dataset.weTranscoded === '30' && h.selection.transcodeState === 'ready' : !media.dataset.weTranscoded)
            && media.autoplay && media.loop && media.preload === 'auto' && media.playbackRate === 1 && media.className === 'we-media we-media--fit');
          if (kind === 'fresh' || cache === 'matching') checkState(kind + '/' + cache + '：静态 poster 保留', media.poster === h.selection.previewUrl);
          if (adopted && cache !== 'matching') checkState(kind + '/' + cache + '：不重赋已领养原片 src', media.srcWrites === 1);
        } finally { h.dispose(); }
      }
    }
    for (const kind of ['warmed', 'prepared']) {
      const h = stateMachineHarness(parts);
      try {
        const url = '/wallpaper-engine/transcoded/fixture-token?fps=30', media = h.makeVideo();
        Object.assign(h.selection, { type: 'video', url: '/wallpaper-engine/media/fixture-token', transcodeReady: { token: 'fixture-token', fps: 30, url } });
        media.src = url; media.dataset.weTranscoded = '30'; h.adopt(kind, media);
        checkState(kind + '：已匹配转码元素不重赋 src 或重载',
          h.run('buildVideoMedia(selection, "")') === media && media.srcWrites === 1 && !media._loadCount);
      } finally { h.dispose(); }
    }
  }
}

// ── Scenario ────────────────────────────────────────────────────────────────
async function main() {
  await verifySelectionStateMachines();
  // Let the initial apply() settle (inventory fetch etc.).
  await new Promise((r) => { setTimeout(r, 20); });

  // Open the picker modal and select the single video wallpaper.
  let tree = renderTree();
  const openBtn = findButton(tree, 'we-picker__btn', '选择壁纸');
  assert(openBtn && typeof openBtn.props.onClick === 'function', 'picker open button found');
  openBtn.props.onClick();
  tree = renderTree();
  const card = findWallpaperCard(tree, 'Video W1');
  assert(card && typeof card.props.onClick === 'function', 'wallpaper card found');
  card.props.onClick(); // applySelection('w1')
  await new Promise((r) => { setTimeout(r, 20); }); // media-info probe resolves
  // 页内下钻后库视图与页签内容互斥：选完经「返回」退出，帧率上限控件才渲染（真实路径）。
  findButton(renderTree(), 'we-picker__btn', '返回').props.onClick();

  const layer = document.getElementById('dsh-wallpaper-engine-layer');
  assert(layer, 'wallpaper layer mounted');
  const video = layer.querySelector('video');
  assert(video, 'video element mounted');
  check('wallpaper layer + video mounted', !!video);
  check('video starts on the ORIGINAL (no transcode)', video.src === '/wallpaper-engine/media/w1' && !video.dataset.weTranscoded);

  // The 帧率上限 controls live on the 效果 tab in the tabbed picker.
  localStorage.setItem('dsh-wallpaper-engine:picker-tab', 'effects');
  // ---- 30fps: request starts, pending ----
  tree = renderTree();
  const b30 = findButton(tree, 'we-picker__rate', '30fps');
  assert(b30 && typeof b30.props.onClick === 'function', '30fps button found');
  b30.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  check('click 30fps starts a transcode request', transcodePending.length === 1 && transcodePending[0].fps === 30);
  // 回归判据（行为层，不只是文本层）：源是**原生可解的 mp4/avc1** 且帧率 120 > 上限 30 ⇒
  // 必须真的起抽帧 —— 旧口径（原生可解即免转）在这里会停在 "native"、一个请求都不发。
  // 本判据只认"请求里带的是 30"这一件事（落点/计数与上一条共用同一份观测）；把它对**变异
  // 状态**（同样的比较式、操作数换成改动版字面量 60）跑一遍必须为 false —— 否则它就是恒真
  // 的复述（这条比较式若对变异也不为假，说明它根本没在断 fps）。
  const b30RightFps = (pendingAfterClick) => pendingAfterClick.length === 1 && pendingAfterClick[0].fps === 30;
  check('原生可解（mp4/avc1）+ 源 120fps + 上限 30 ⇒ 仍然抽帧（上限的意义是压解码占用）',
    b30RightFps(transcodePending));
  check('negative control: 同一比较式吃变异状态（fps 60）必须为 false',
    b30RightFps([{ fps: 60 }]) === false);
  const statusWorking = JSON.stringify(renderTree()).includes('抽帧准备中');
  check('UI shows 抽帧准备中 while 30fps transcode runs', statusWorking);

  // ---- 24 → 48 DIRECT while the 30fps request is in flight ----
  tree = renderTree();
  const b60 = findButton(tree, 'we-picker__rate', '60fps');
  assert(b60 && typeof b60.props.onClick === 'function', '60fps button found');
  b60.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  // The stale 30fps request must have been ABORTED, and a fresh 60fps one started.
  const stale30 = transcodePending.find((p) => p.fps === 30);
  check('30→60 direct: stale 30fps request is aborted (not left to swap in)',
    transcodeResolved.length === 0 && stale30 && stale30.signal && stale30.signal.aborted === true);
  const activeAfter60 = activePending();
  check('30→60 direct: a fresh 60fps request starts',
    activeAfter60.length === 1 && activeAfter60[0].fps === 60 && !activeAfter60[0].signal.aborted);
  check('30→60 direct: video still on the ORIGINAL mid-flight', video.src === '/wallpaper-engine/media/w1' && !video.dataset.weTranscoded);

  // ---- Complete the 60fps request → swap + ready with the CORRECT cap ----
  const req60 = activeAfter60[0];
  completeTranscode(req60, true);
  await new Promise((r) => { setTimeout(r, 20); });
  // loadedmetadata fires only after src swap; the mock fires it manually:
  assert(video._handlers.loadedmetadata, 'loadedmetadata handler registered after swap');
  video._handlers.loadedmetadata();
  await new Promise((r) => { setTimeout(r, 10); });
  check('60fps completes → video swapped to the 60fps re-encode',
    video.dataset.weTranscoded === '60' && video.src.includes('fps=60'));
  check('60fps completes → UI reports ready at 60fps',
    JSON.stringify(renderTree()).includes('已切换至 60fps 抽帧版'));

  // ---- Back to 30fps after the swap: fresh request + truthful swap ----
  // (Regression: with the video already on a transcode, the progress poller's
  // emit used to abort + re-start the request forever — a page freeze. The
  // request must stay in flight across the poll emit.)
  tree = renderTree();
  const b30b = findButton(tree, 'we-picker__rate', '30fps');
  b30b.props.onClick();
  await new Promise((r) => { setTimeout(r, 30); }); // let several poll-emit cycles run
  const active30b = activePending();
  check('60→30 after swap starts a fresh 30fps request',
    active30b.length === 1 && active30b[0].fps === 30 && !active30b[0].signal.aborted);
  completeTranscode(active30b[0], true);
  await new Promise((r) => { setTimeout(r, 20); });
  assert(video._handlers.loadedmetadata, 'loadedmetadata handler registered (24)');
  video._handlers.loadedmetadata();
  await new Promise((r) => { setTimeout(r, 10); });
  check('30fps completes → video swapped to the 30fps re-encode',
    video.dataset.weTranscoded === '30' && video.src.includes('fps=30'));
  check('30fps completes → UI reports ready at 30fps',
    JSON.stringify(renderTree()).includes('已切换至 30fps 抽帧版'));

  // ---- 无限制 clears everything (the historical workaround, still works) ----
  tree = renderTree();
  const b0 = findButton(tree, 'we-picker__rate', '无限制');
  assert(b0 && typeof b0.props.onClick === 'function', '无限制 button found');
  b0.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  check('无限制 reverts to the original + idle', !video.dataset.weTranscoded && video.src === '/wallpaper-engine/media/w1');

  // ---- Failure of a NEW cap reverts to the original (truthful 已回退原片) ----
  b30b.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  completeTranscode(activePending()[0], false); // 502/network failure
  await new Promise((r) => { setTimeout(r, 20); });
  check('failed transcode → video back on the original',
    !video.dataset.weTranscoded && video.src === '/wallpaper-engine/media/w1');
  check('failed transcode → UI reports fallback',
    JSON.stringify(renderTree()).includes('转码不可用，已回退原片'));

  // ---- 长视频档：非 512MB 档停用整片抽帧转码，fpsCap 保留，切回默认后恢复 ----
  // 直接调用面板同一个处理器（真 bundle）并验证 UI/请求/video.src 的结果。
  const ONE_GB = 1024 * 1024 * 1024;
  const FOUR_GB = 4 * ONE_GB;
  const DEFAULT_LIMIT = 512 * 1024 * 1024;
  // 通过真实渲染出来的「播放 → 实时渲染 → 渲染高级参数」select 驱动处理链（不依赖 closure 里的 selection）。
  const selectUploadLimit = (bytes) => {
    const playbackTab = findButton(renderTree(), 'we-tabs__tab', '播放');
    assert(playbackTab && typeof playbackTab.props.onClick === 'function', 'playback tab button found');
    playbackTab.props.onClick();
    const playbackTree = renderTree();
    let select = null;
    walk(playbackTree, (n) => {
      if (!select && n.type === 'select' && Array.isArray(n.children)
          && n.children.flat(Infinity).some((o) => o && o.props && o.props.value === String(ONE_GB))) select = n;
    });
    assert(select && typeof select.props.onChange === 'function', 'upload limit select found');
    select.props.onChange({ target: { value: String(bytes) } });
  };
  selectUploadLimit(ONE_GB);
  await new Promise((r) => { setTimeout(r, 15); });
  tree = renderTree();
  const b30Disabled = findButton(tree, 'we-picker__rate', '30fps');
  check('切到 1GB 档：帧率上限显示停用原因、按钮禁用，原 30fps 选择仍在且无在途转码',
    JSON.stringify(tree).includes('大文件档已停用抽帧转码；切回 512MB 档后恢复原设置')
      && b30Disabled && b30Disabled.props.disabled === true
      && String(b30Disabled.props.className).includes('we-picker__rate--active')
      && activePending().length === 0);
  b30Disabled.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  check('大文件档：即使触发旧按钮的 onClick 也不发起转码、不改原选择',
    activePending().length === 0
      && String(findButton(renderTree(), 'we-picker__rate', '30fps').props.className).includes('we-picker__rate--active'));

  // 真实宿主的写是异步 PUT，且路由每次读的是盘上已落盘的值：挂起这次 PUT，
  // 切回 512MB 后不得提前发 /media-info 或 /transcoded（旧实现会抢跑撞 409 并锁存 fallback）。
  setSettingsHold(true);
  const attemptsBeforeRestore = transcodeAttempts.length;
  const mediaInfoBeforeRestore = mediaInfoRequests.length;
  selectUploadLimit(DEFAULT_LIMIT);
  await new Promise((r) => { setTimeout(r, 20); });
  check('切回 512MB 但设置 PUT 尚未落盘：不抢跑 /media-info、/transcoded，无转码请求',
    settingsGate.held.length === 1 && activePending().length === 0
      && transcodeAttempts.length === attemptsBeforeRestore
      && mediaInfoRequests.length === mediaInfoBeforeRestore);
  setSettingsHold(false);
  for (const release of settingsGate.held.splice(0)) release();
  await new Promise((r) => { setTimeout(r, 20); });
  check('512MB 的 PUT 落盘完成：原 fpsCap=30 自动恢复，随后才发起 30fps 转码',
    settingsGate.persistedUploadMaxBytes === DEFAULT_LIMIT
      && activePending().length === 1 && activePending()[0].fps === 30
      && mediaInfoRequests.length > mediaInfoBeforeRestore
      && transcodeAttempts.length > attemptsBeforeRestore);
  completeTranscode(activePending()[0], true);
  await new Promise((r) => { setTimeout(r, 20); });
  assert(video._handlers.loadedmetadata, 'loadedmetadata handler registered after restore swap');
  video._handlers.loadedmetadata();
  await new Promise((r) => { setTimeout(r, 10); });
  check('切回默认后转码完成：视频重新切到 30fps 版且状态 ready',
    video.dataset.weTranscoded === '30' && video.src.includes('fps=30')
      && JSON.stringify(renderTree()).includes('已切换至 30fps 抽帧版'));

  selectUploadLimit(FOUR_GB);
  await new Promise((r) => { setTimeout(r, 15); });
  check('播放中转码版时切到 4GB：撤回转码源回原片、状态 disabled、fpsCap 仍保留',
    !video.dataset.weTranscoded && video.src === '/wallpaper-engine/media/w1'
      && activePending().length === 0
      && String(findButton(renderTree(), 'we-picker__rate', '30fps').props.className).includes('we-picker__rate--active')
      && JSON.stringify(renderTree()).includes('大文件档已停用抽帧转码'));
  // 再起一个转码，确认大文件档不仅不新起，还会中止已经在途的旧请求。
  selectUploadLimit(DEFAULT_LIMIT);
  await new Promise((r) => { setTimeout(r, 20); });
  const restoredPending = activePending()[0];
  assert(restoredPending && restoredPending.fps === 30, 'restored transcode request for teardown check');
  selectUploadLimit(FOUR_GB);
  await new Promise((r) => { setTimeout(r, 15); });
  check('切到大文件档会中止在途 ffmpeg 请求，不留后台转码',
    restoredPending.signal && restoredPending.signal.aborted === true && activePending().length === 0);
  // 整页重置不是走 onUploadMaxBytes：控件归属播放页，重置本页会连 fpsCap 一起回默认。
  // 设置同样先落盘再重走门控；恢复默认后的 fpsCap=0 不应再发起转码。
  const playbackResetTab = findButton(renderTree(), 'we-tabs__tab', '播放');
  assert(playbackResetTab, 'playback tab found for reset');
  playbackResetTab.props.onClick();
  const resetButton = findButton(renderTree(), 'we-picker__btn', '重置本页');
  assert(resetButton && typeof resetButton.props.onClick === 'function', 'playback reset button found');
  resetButton.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  const confirmReset = findButton(renderTree(), 'we-picker__btn', '确认');
  assert(confirmReset && typeof confirmReset.props.onClick === 'function', 'playback reset confirm found');
  const resetMediaInfoBefore = mediaInfoRequests.length;
  setSettingsHold(true);
  confirmReset.props.onClick();
  await new Promise((r) => { setTimeout(r, 20); });
  const resetWaitedForDisk = settingsGate.held.length >= 1 && mediaInfoRequests.length === resetMediaInfoBefore;
  setSettingsHold(false);
  for (const release of settingsGate.held.splice(0)) release();
  await new Promise((r) => { setTimeout(r, 30); });
  const afterResetTree = renderTree();
  check('播放页「重置本页」同时回默认：uploadMaxBytes=512MB、fpsCap=0，不再发起转码',
    settingsGate.persistedUploadMaxBytes === DEFAULT_LIMIT && activePending().length === 0
      && String(findButton(afterResetTree, 'we-picker__rate', '无限制').props.className).includes('we-picker__rate--active'));
  check('播放页重置同样先等设置 PUT 落盘再重走媒体探测（不抢跑 /media-info）',
    resetWaitedForDisk && mediaInfoRequests.length > resetMediaInfoBefore);
  // 反向对齐：库页签的重置不再暗地修改播放页的高级上传档位。
  selectUploadLimit(ONE_GB);
  await new Promise((r) => { setTimeout(r, 20); });
  const libraryResetTab = findButton(renderTree(), 'we-tabs__tab', '壁纸库');
  assert(libraryResetTab, 'library tab found for reset');
  libraryResetTab.props.onClick();
  const libraryResetButton = findButton(renderTree(), 'we-picker__btn', '重置本页');
  assert(libraryResetButton && typeof libraryResetButton.props.onClick === 'function', 'library reset button found');
  libraryResetButton.props.onClick();
  await new Promise((r) => { setTimeout(r, 10); });
  const confirmLibraryReset = findButton(renderTree(), 'we-picker__btn', '确认');
  assert(confirmLibraryReset && typeof confirmLibraryReset.props.onClick === 'function', 'library reset confirm found');
  confirmLibraryReset.props.onClick();
  await new Promise((r) => { setTimeout(r, 25); });
  const playbackAfterLibraryReset = findButton(renderTree(), 'we-tabs__tab', '播放');
  assert(playbackAfterLibraryReset, 'playback tab found after library reset');
  playbackAfterLibraryReset.props.onClick();
  let uploadSelectAfterLibraryReset = null;
  walk(renderTree(), (n) => {
    if (!uploadSelectAfterLibraryReset && n.type === 'select' && Array.isArray(n.children)
        && n.children.flat(Infinity).some((o) => o && o.props && o.props.value === String(ONE_GB))) uploadSelectAfterLibraryReset = n;
  });
  check('库页签「重置本页」不修改播放页的单文件上限（仍为 1GB）',
    uploadSelectAfterLibraryReset && uploadSelectAfterLibraryReset.props.value === String(ONE_GB)
      && settingsGate.persistedUploadMaxBytes === ONE_GB);

  // ---- 结构契约：转码字段的写入权（抽模块后钉住）----
  // 契约的可核对形式：
  //   · 三个字段的**状态机**写入必须全在 视频通道 src/wallpaper/video-layer.js；
  //   · src/client.js 只允许"换壁纸/切走时复位"（= null / = "idle"）；
  //   · 两个新入口必须真的被 client.js 调用（搬移后接线不能断）；
  //   · transcode.js 必须登记进 INLINE_MODULES 且**真的进了产物**（防孤儿：文件在却不进 bundle）。
  {
    // 取文口径：客户端正文族 —— 转码状态门面与 apply 里的接线自 2026-11-28 起分开住。
const clientSrc = clientFamily();
    const prepSrc = readFileSync(new URL('../src/media-prep.js', import.meta.url), 'utf8');
    const tcSrc = readFileSync(new URL('../src/wallpaper/video-layer.js', import.meta.url), 'utf8');
    const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
    const build = readFileSync(new URL('../scripts/build-client.mjs', import.meta.url), 'utf8');
    const FIELDS = ['mediaInfo', 'transcodeState', 'transcodeProgress'];
    const writes = (src, f) => [...src.matchAll(new RegExp('selection\\.' + f + '\\s*=\\s*([^;\\n]+)', 'g'))]
      .map((m) => m[1].trim());
    const isReset = (v) => v === 'null' || v === '"idle"';
    const badInClient = [];
    for (const f of FIELDS) for (const v of writes(clientSrc, f)) if (!isReset(v)) badInClient.push(f + ' = ' + v);
    check('client.js 对三个转码字段只做复位（状态机写入在 视频通道 src/wallpaper/video-layer.js）', badInClient.length === 0,
      badInClient.join('; ')
      || '复位写入 ' + FIELDS.map((f) => f + '×' + writes(clientSrc, f).length).join(' '));
    // 防空转：transcode.js 里若没有状态机写入，上面那条判据就是空对空。
    const machine = FIELDS.reduce((a, f) => a + writes(tcSrc, f).filter((v) => !isReset(v)).length, 0);
    check('negative control: transcode.js 里确有状态机写入（防判据空转）', machine >= 8, machine + ' 处');
    check('negative control: 非复位的写法会被判出',
      writes('selection.mediaInfo = await probe();', 'mediaInfo').some((v) => !isReset(v)));
    // 调用点按文件分别计数（跨文件接线：换壁纸的两处在 applySelection（media-prep.js），
    // 卸载路径的一处在 client.js 的 apply 清理里）—— 不拼接字符串，免得"在哪个文件"这条
    // 信息被抹掉，将来搬动时也不会再出现"计数对了但位置错了"。
    const countIn = (src, name) => (src.match(new RegExp(name + '\\(\\)', 'g')) || []).length;
    const wired = (name) => countIn(clientSrc, name) + countIn(prepSrc, name);
    check('新入口已接线（invalidateMediaInfoProbe ×2 + abortMediaInfoProbe ×1）',
      wired('invalidateMediaInfoProbe') === 2 && wired('abortMediaInfoProbe') === 1,
      `client.js=${countIn(clientSrc, 'invalidateMediaInfoProbe')}/${countIn(clientSrc, 'abortMediaInfoProbe')}`
      + ` media-prep.js=${countIn(prepSrc, 'invalidateMediaInfoProbe')}/${countIn(prepSrc, 'abortMediaInfoProbe')}`);
    check('client.js 不再直写探测状态（探测的 token/AbortController 只属于 transcode.js）',
      !/\bmediaInfoToken\s*=/.test(clientSrc) && !/\bmediaInfoAbort\s*=/.test(clientSrc)
      && !/\bmediaInfoToken\s*=/.test(prepSrc) && !/\bmediaInfoAbort\s*=/.test(prepSrc));
    // ④ 之后：抽帧换源链路**并入视频通道**（原 `视频通道 src/wallpaper/video-layer.js` 已删除）⇒ 这条判据的
    // 语义跟着搬家：从「transcode.js 已登记进 INLINE_MODULES」改成「并入视频通道、且不再是
    // 独立项」。原判据的真实意图**原样保留**：防孤儿（登记了却进不了 bundle）+ 只有一份。
    check('抽帧换源链路已并入视频通道（video-layer.js 已登记、transcode.js 不再是独立项）',
      /file:\s*'src\/wallpaper\/video-layer\.js'/.test(build)
      && !/file:\s*'src\/transcode\.js'/.test(build)
      && (bundle.match(/async function refreshMediaInfo\(/g) || []).length === 1);
  }

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (failed.length === 0 ? 'ALL TRANSCODE STATE CHECKS PASSED' : failed.length + ' CHECK(S) FAILED'));
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('TEST ERROR:', err && err.stack ? err.stack : err);
  process.exit(1);
});
