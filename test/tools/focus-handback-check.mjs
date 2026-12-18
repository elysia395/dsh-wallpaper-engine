/**
 * #148 宿主半焦点交还（wallpaper/focus-handback.js）的时序与负对照。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度）；自带虚拟时钟与 with/Proxy 挂载台，
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别为判据助手。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';

export function runFocusHandbackChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── #148 宿主半：焦点被**无手势地**搬进壁纸帧时必须交还给用户本来在用的元素 ──────────
// 事故：壁纸（WE 场景 / 网页）每 0.9–3.6 s 调一次 `element.focus()`，把键盘从 DSH 手里拿走 ——
// 用户在输入框打字、输入法候选到一半就断。壁纸帧那一半在 `lib/we-focus-guard.js`（手势窗口），
// 这里钉**宿主文档**那一半：帧内改不到的路径（跨源 `top.focus()`、`autofocus`、`showModal()`、
// `label` 转发）把焦点搬走后，由宿主把它搬回来。判据四件：
//   ① 装上的监听器清单 + 自证对象（真机可核）；
//   ② 三条判据**同时**成立才交还，每条都配一条负对照（焦点落在宿主元素上 / 有真实手势 /
//      focusout 来自别的元素）；
//   ③ 两道保险（记住项过期 / 交还频率）各自负对照；
//   ④ 拆除函数摘干净、可重装，且重复安装不叠加。
// 全部走**真 src/wallpaper/focus-handback.js**（`with` + Proxy 的同一套挂载台；未知自由名直接抛，
// 漏抄依赖清单会响亮地红）。
{
  const fhSrc = readFileSync(new URL('../../src/wallpaper/focus-handback.js', import.meta.url), 'utf8');
  const buildFh = (source) => {
    const listeners = [];
    const focused = [];
    // ── 虚拟时钟（issue #210）──────────────────────────────────────────────────────
    // 本段判的全是**时序语义**：focusout 之后那一拍（模块里的 `setTimeout(handBack, 0)`）、
    // 1000ms 手势窗口、300ms 交还间隔、120000ms 记住项过期、拆除时清在途定时器。它们只由模块
    // 自己的 `Date.now()` / `setTimeout` / `clearTimeout` 决定。真等墙钟会让同一条判据随 CI 负载
    // 漂移 —— Windows runner 上实测过 `A3-F2 ... {"handbacks":1,"skipped":4}`（期望 skipped===3，
    // 同一 sha 的另一次 run 又绿，issue #210）。
    // 这里把这三个自由名注入 `with` scope（Proxy 的 `has` 对 target 里已有的键直接放行），模块每次
    // 读时钟 / 挂定时器都走这口队列 ⇒ 同一段序列永远同一结果。这不是"造假时钟骗过判据"：模块的行为
    // 一条没变、断言口径也一条没缩，只是把边界钉在精确的毫秒上（999ms 一定未到点、+101ms 一定到点），
    // 而墙钟版本连"刚好 1000ms"都只能碰运气。
    let vnow = 1e6;             // 起点离 0 远一点：`lastHandBackAt = 0` 的初始化不能被当成"刚交还过"
    let vseq = 0;
    let vqueue = [];
    class VDate extends Date {
      constructor(...args) { super(...(args.length ? args : [vnow])); }
      static now() { return vnow; }
    }
    const vSetTimeout = (fn, ms) => {
      const id = ++vseq;
      vqueue.push({ at: vnow + Math.max(Number(ms) || 0, 0), id, fn });
      return id;
    };
    const vClearTimeout = (id) => { vqueue = vqueue.filter((t) => t.id !== id); };
    // advance(ms)：把时钟推到 +ms，途中按"到点时刻 → 登记顺序"依次跑完所有到点的任务；任务里新挂的
    // 定时器只要也在目标时刻内就继续跑（所以 `0ms` 的任务会在 advance(0) 里跑完）。
    const advance = (ms) => {
      const target = vnow + Math.max(Number(ms) || 0, 0);
      for (let guard = 0; ; guard += 1) {
        if (guard > 10000) throw new Error('虚拟时钟：同一段 advance 里跑了超过 10000 个任务（疑似 0ms 自旋）');
        vqueue.sort((a, b) => (a.at - b.at) || (a.id - b.id));
        const next = vqueue[0];
        if (!next || next.at > target) break;
        vqueue.shift();
        vnow = next.at;         // 时钟只前进到该任务到点的那一刻
        next.fn();
      }
      vnow = target;
      return vnow;
    };
    const drop = (l) => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
    const win = {
      addEventListener: (t, fn) => { listeners.push({ on: 'window', t, fn }); },
      removeEventListener: (t, fn) => { drop(listeners.find((l) => l.on === 'window' && l.t === t && l.fn === fn)); },
    };
    const doc = {
      body: { tagName: 'BODY' }, documentElement: { tagName: 'HTML' }, activeElement: null,
      addEventListener: (t, fn) => { listeners.push({ on: 'document', t, fn }); },
      removeEventListener: (t, fn) => { drop(listeners.find((l) => l.on === 'document' && l.t === t && l.fn === fn)); },
    };
    const scope = new Proxy({ document: doc, window: win, Date: VDate, setTimeout: vSetTimeout, clearTimeout: vClearTimeout }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      // 未知自由名直接抛：漏抄依赖清单要响亮地红，而不是悄悄拿到一个返回 undefined 的替身。
      get: (t, k) => (k in t ? t[k] : () => { throw new Error('focus-handback 引用了未预期的自由名 ' + String(k)); }),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const mod = new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(source) + '\nreturn { installFocusHandback }; }')(scope);
    const hostInput = { tagName: 'INPUT', isConnected: true, focus: () => { focused.push('input'); } };
    const hostButton = { tagName: 'BUTTON', isConnected: true, focus: () => { focused.push('button'); } };
    const frame = { tagName: 'IFRAME', className: 'we-media we-iframe', isConnected: true };
    // 事件派发：同类型全部监听器都跑一遍（真实 DOM 里也是这样，我们只挂一份）。
    const fire = (type, target) => { for (const l of listeners.slice()) if (l.t === type) l.fn({ type, target }); };
    return { mod, listeners, focused, win, doc, hostInput, hostButton, frame, fire,
      advance, now: () => vnow, pendingTimers: () => vqueue.length };
  };
  const A = buildFh(fhSrc);
  const disposeA = A.mod.installFocusHandback();
  check(typeof disposeA === 'function', '#148 宿主半：installFocusHandback 必须返回拆除函数（挂 ctx.effect）');
  check(A.listeners.filter((l) => l.on === 'document').length === 5
    && A.listeners.filter((l) => l.on === 'window').length === 4,
    '#148 宿主半：监听器清单 = document 上 focusin/focusout/keydown/beforeinput/input（后三个只为刷新「最近使用」）+ window 上 pointerdown/mousedown/touchstart/keydown，实测 '
    + JSON.stringify(A.listeners.map((l) => l.on + ':' + l.t)));
  check(A.win.__weFocusHandback && A.win.__weFocusHandback.active === true,
    '#148 宿主半：状态必须挂到 window.__weFocusHandback 上（真机控制台自证"交还了几次"）');
  assert.equal(A.mod.installFocusHandback(), disposeA, '#148 宿主半：重复安装必须幂等（返回同一个拆除函数）');
  assert.equal(A.listeners.length, 9, '#148 宿主半：重复安装不许叠加第二套监听器，实测 ' + A.listeners.length);

  // ② 正常交还：用户在输入框里 → 焦点被搬进壁纸帧 → 搬回来。
  A.fire('focusin', A.hostInput);
  assert.equal(A.win.__weFocusHandback.lastEl, A.hostInput,
    '#148 宿主半：focusin 必须记住用户最后在用的那个元素');
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.deepEqual(A.focused, ['input'],
    '#148 宿主半：焦点被搬进壁纸帧 ⇒ 必须交还给用户本来在用的元素（实测 ' + JSON.stringify(A.focused) + '）');
  assert.equal(A.win.__weFocusHandback.handbacks, 1, '#148 宿主半：交还次数必须如实记账');
  // 壁纸帧自己拿到 focusin 时不许覆盖"记住的元素"（覆盖了 = 下一轮就没得交还，整条机制空转）。
  A.fire('focusin', A.frame);
  assert.equal(A.win.__weFocusHandback.lastEl, A.hostInput,
    '#148 宿主半：壁纸帧自己拿到 focusin 时不许覆盖记住的宿主元素');

  // §11 A3-F1：`lastHandBackAt` 现在挂在 state 上（不再是闭包局部）⇒ 每条负对照前**清零**。
  // 否则"刚刚交还过（< MIN_GAP_MS）"会抢在②③⑤任何一条判定之前 return，把负对照全变成假绿
  // —— 实测删掉 ②/③/⑤ 里任意一条判据，verify-client 仍然是 EXIT 0。
  const resetGap = () => { A.win.__weFocusHandback.lastHandBackAt = 0; };

  // ②负对照之一：焦点落进**宿主元素**（不是壁纸帧）⇒ 不交还（否则会和用户正常切焦点拉锯）。
  resetGap();
  A.doc.activeElement = A.hostButton;
  A.fire('focusin', A.hostInput);
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 1,
    '负对照①：焦点落到宿主元素上时不许交还（否则用户每次点别处都被拽回来）');

  // ②负对照之二：`activeElement` 是壁纸帧但**已断开** ⇒ 不交还（聚焦一个不在文档里的元素毫无意义）。
  resetGap();
  A.doc.activeElement = { tagName: 'IFRAME', className: 'we-iframe', isConnected: false };
  A.fire('focusout', A.hostInput);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 1,
    '负对照②：壁纸帧已断开时不许交还');

  // ②负对照之三：focusout 来自**别的**元素 ⇒ 连判断都不进（否则每次 blur 都要走一轮）。
  resetGap();
  A.doc.activeElement = A.frame;
  A.fire('focusin', A.hostButton);
  const skipBefore = A.win.__weFocusHandback.skipped;
  A.fire('focusout', A.hostInput);
  A.advance(0);
  check(A.win.__weFocusHandback.handbacks === 1 && A.win.__weFocusHandback.skipped === skipBefore,
    '负对照③：focusout 的 target 不是记住的那个元素时不交还、也不记 skipped（只认"刚从它离开"）');

  // ③ 保险一：记住项过期（半天前点过的输入框不许被翻出来抢焦点）。
  //    ⚠️ 先把虚拟时钟推过 MIN_GAP、并**清零 lastHandBackAt** 再测：否则"没交还"可能是频率下限拦的，
  //    判据就不精确了（首版正是这样"看着绿、其实测的不是这条"—— 它掩盖了阳性对照的失败）。
  A.advance(320);
  resetGap();
  A.win.__weFocusHandback.lastAt = A.now() - 200000; // 虚拟时钟：把"半天前"钉在 200s 之前
  A.doc.activeElement = A.frame;
  const skippedBefore = A.win.__weFocusHandback.skipped;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  check(A.win.__weFocusHandback.handbacks === 1 && A.win.__weFocusHandback.skipped === skippedBefore + 1,
    '#148 宿主半：记住项超过 STALE_MS 就不交还（且要记一次 skipped，真机据此区分"没触发"与"没装上"）');

  // ③ 阳性对照：间隔够、记住项新鲜 ⇒ 交还成立（同时也是下一条负对照的前提）。
  resetGap();
  A.win.__weFocusHandback.lastAt = A.now();
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 2,
    '#148 宿主半：正常条件下交还成立（为下一条负对照提供前提）');

  // ③ 保险二：交还频率下限（壁纸高频夺焦时不至于把主线程拖成焦点乒乓）。
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 2,
    '#148 宿主半：两次交还之间必须隔 MIN_GAP_MS（紧随其后的第二次不许再交还）');
  A.advance(320);
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 3,
    '负对照：间隔够了（320ms > MIN_GAP_MS）就必须恢复交还 ⇒ 上一条判的不是别的东西');

  // ④ 拆除：摘干净、标记 inactive、拆完不再交还。
  disposeA();
  assert.equal(A.listeners.length, 0, '#148 宿主半：拆除函数必须摘掉全部监听器，残留 ' + A.listeners.length);
  assert.equal(A.win.__weFocusHandback.active, false, '#148 宿主半：拆除后状态必须标记 inactive');
  A.doc.activeElement = A.frame;
  A.fire('focusout', A.hostButton);
  A.advance(0);
  assert.equal(A.win.__weFocusHandback.handbacks, 3, '负对照：拆除后不许再交还');
  check(typeof A.mod.installFocusHandback() === 'function', '#148 宿主半：拆除后必须能重新装上');

  // ④'' §11 A3-F2：手势窗口里跳过的交还**不永久丢失** —— 窗口关闭时自动补交一次。
  //    没有这一步：焦点进壁纸帧之后宿主收不到 keydown（`gestureAt` 就此冻结），唯一的触发
  //    路径（focusout 的那个 setTimeout）也不会再来 ⇒ 打字期间被夺走的焦点永久掉地。
  //    用**独立实例**，免得补交定时器插入上面那串计量序列。
  const R = buildFh(fhSrc);
  const disposeR = R.mod.installFocusHandback();
  R.fire('focusin', R.hostInput);
  R.fire('pointerdown', null); // 用户自己去点了壁纸 ⇒ 这一轮先跳过
  check(R.win.__weFocusHandback.gestureAt > 0,
    '#148 宿主半：window 上的四类手势必须刷新"最近真实交互"时间戳');
  R.doc.activeElement = R.frame;
  R.fire('focusout', R.hostInput);
  R.advance(0);
  check(R.win.__weFocusHandback.handbacks === 0 && R.win.__weFocusHandback.skipped === 1
    && R.focused.length === 0,
    'A3-F2 前提：手势窗口内先跳过（不许立刻交还，且要记一次 skipped），实测 '
    + JSON.stringify({ handbacks: R.win.__weFocusHandback.handbacks, skipped: R.win.__weFocusHandback.skipped, focused: R.focused }));
  R.advance(1150); // 窗口 1000ms 关闭 ⇒ 无需新的 focusout，补交自己发生
  assert.deepEqual(R.focused, ['input'],
    'A3-F2：手势窗口里跳过的交还必须在窗口关闭后补一次（实测 ' + JSON.stringify(R.focused) + '）');
  assert.equal(R.win.__weFocusHandback.handbacks, 1, 'A3-F2：补交也要如实记账');
  // 补交只有**一个在途定时器**：窗口里再来几次 focusout 不叠加、也不立刻交还。
  R.fire('pointerdown', null);
  R.doc.activeElement = R.frame;
  R.fire('focusout', R.hostInput);
  R.fire('focusout', R.hostInput);
  R.advance(0);
  check(R.win.__weFocusHandback.handbacks === 1 && R.win.__weFocusHandback.skipped === 3,
    'A3-F2：窗口内重复 focusout 不立刻补交、每次跳过都记账，实测 '
    + JSON.stringify({ handbacks: R.win.__weFocusHandback.handbacks, skipped: R.win.__weFocusHandback.skipped }));
  // 拆除必须清掉在途的补交定时器（否则拆完还有异步动静，真机上则是永远醒着的空定时器）。
  // 观测点 = `state.retrying`（自证面里就带着"有没有一个在途的补交定时器"）：只看 handbacks
  // 是抓不到的 —— 定时器即使活着也会被 handBack 首行的 `!active` 挡住，交还计数不变。
  assert.equal(R.win.__weFocusHandback.retrying, true,
    'A3-F2 前提：窗口内跳过一次之后必须真的挂着一个在途补交定时器（否则下一条判据没在判它）');
  disposeR();
  assert.equal(R.win.__weFocusHandback.retrying, false,
    'A3-F2/F5：拆除必须清掉在途的补交定时器（`retrying` 仍为 true = 定时器泄漏，实测被清掉后才是 false）');
  assert.equal(R.pendingTimers(), 0,
    'A3-F2/F5：拆除必须在队列里**真的清掉**在途补交定时器（只把 `retrying` 置 false 不够 —— 定时器还活着）');
  R.advance(1150);
  assert.equal(R.win.__weFocusHandback.handbacks, 1,
    'A3-F2：拆除后补交不许再发生（实测补交又在拆除后发生了）');

  // ④'''' #169 §3：focusout 排的 0ms 交还任务也要存句柄 —— 拆除只清 retryTimer 不够。
  //    观测点 = 虚拟定时器队列：`handBack` 首行的 `!active` 会挡住交还，只看 handbacks 抓不到
  //    "拆完还剩一个醒着的空定时器"；句柄没存时，dispose 清不掉它，队列里会留下 1 个。
  const H = buildFh(fhSrc);
  const disposeH = H.mod.installFocusHandback();
  H.fire('focusin', H.hostInput);
  H.doc.activeElement = H.frame;
  H.fire('focusout', H.hostInput);
  assert.equal(H.pendingTimers(), 1, '#169 §3 前提：focusout 必须真的排了一个在途的 0ms 交还任务');
  H.fire('focusout', H.hostInput);
  assert.equal(H.pendingTimers(), 2,
    '#169 §3：每次 focusout 都排一个 0ms 任务（既有语义：每次跳过都记账）⇒ 两个句柄都要入账');
  disposeH();
  assert.equal(H.pendingTimers(), 0,
    '#169 §3：拆除必须清掉 focusout 排的全部 0ms 交还任务（只清 retryTimer = 拆完它们仍会醒来）');
  H.advance(0);
  assert.equal(H.win.__weFocusHandback.handbacks, 0,
    '负对照：拆除后这些任务不许再交还（handbacks 必须保持 0）');

  // ④''' §11 A3-F2（issue #210）：手势窗口**未到点**时一次都不许补交。补交定时器若不等窗口就动手
  //    （或跳过时当场补交），用户在窗口里刚点的壁纸会被抢回焦点 —— 与"照他点的来"直接矛盾。虚拟时钟
  //    让这条判据钉在精确的边界上：999ms 一定未到点，再走 101ms 一定到点（墙钟版本只能碰运气）。
  const W = buildFh(fhSrc);
  W.mod.installFocusHandback();
  W.fire('focusin', W.hostInput);
  W.fire('pointerdown', null);
  W.doc.activeElement = W.frame;
  W.fire('focusout', W.hostInput);
  W.advance(0);
  check(W.win.__weFocusHandback.handbacks === 0 && W.win.__weFocusHandback.skipped === 1
    && W.win.__weFocusHandback.retrying === true,
    'A3-F2 前提：窗口内 skip 一次并挂上在途补交定时器，实测 '
    + JSON.stringify({ handbacks: W.win.__weFocusHandback.handbacks, skipped: W.win.__weFocusHandback.skipped, retrying: W.win.__weFocusHandback.retrying }));
  W.advance(999);
  assert.deepEqual(W.focused, [],
    'A3-F2：手势窗口未到点（999ms < 1000ms）时一次都不许补交，实测 ' + JSON.stringify(W.focused));
  W.advance(101);
  assert.deepEqual(W.focused, ['input'],
    'A3-F2：窗口到点（999 + 101 > 1000ms）后必须补交一次，实测 ' + JSON.stringify(W.focused));
  assert.equal(W.win.__weFocusHandback.handbacks, 1, 'A3-F2：到点补交也要如实记账');
  W.mod.installFocusHandback()();
  assert.equal(W.pendingTimers(), 0, 'A3-F2：拆除后虚拟队列里不许还留着补交定时器（否则它还会醒来）');
  W.advance(1150);
  assert.deepEqual(W.focused, ['input'],
    'negative control：拆除后到点不许补交（交还次数不变，实测 ' + JSON.stringify(W.focused) + '）');

  // ④' 环境能力：本仓的 verify 挂载台用 stub `document`（只有 body / style，没有 addEventListener）
  //     ⇒ 必须安静退场（返回 null、不抛、不留半个监听器）。实测 verify-transcode-state 的挂载台
  //     就是这种 document，`ctx.effect` 里抛会中断整条 apply（首版正是这样红的）。
  const bare = buildFh(fhSrc);
  bare.doc.addEventListener = undefined;
  let bareThrew = false;
  let bareRet = 'unset';
  try { bareRet = bare.mod.installFocusHandback(); } catch { bareThrew = true; }
  check(bareThrew === false && bareRet === null,
    '#148 宿主半：宿主 DOM 能力不全时必须安静退场（返回 null 且不抛），实测 ret=' + String(bareRet));
  assert.equal(bare.listeners.length, 0, '#148 宿主半：退场时不许留下半个监听器');

  // 变异负对照（判据真的在判"手势"与"落点"）：喂同一份源码的两个改写版，各拆掉一条判据。
  // ⚠️ 锚点必须与源码**逐字**相同（含行尾注释）：上游在判断头后面补过 `// ③ 是用户自己点的`，
  // 少一个字符 `replace` 就落空 ⇒ 变异体与原版逐字相同 ⇒ 那抹绿是假的（下面那条 assert 就是防这个）。
  const mutGestureSrc = fhSrc.replace(
    'if (now - state.gestureAt <= GESTURE_WINDOW_MS) { // ③ 是用户自己点的',
    'if (false) { /* 去掉手势判定 */');
  check(mutGestureSrc !== fhSrc,
    'negative control 的改写必须真的命中源码（否则变异体 = 原版，绿是假的）');
  const mutGesture = buildFh(mutGestureSrc);
  mutGesture.mod.installFocusHandback();
  mutGesture.fire('pointerdown', null);
  mutGesture.fire('focusin', mutGesture.hostInput);
  mutGesture.doc.activeElement = mutGesture.frame;
  mutGesture.fire('focusout', mutGesture.hostInput);
  mutGesture.advance(0);
  assert.deepEqual(mutGesture.focused, ['input'],
    'negative control: 摘掉"最近真实交互"判定 ⇒ 有手势也会交还 ⇒ 上面那条负对照不是空转');
  const mutTargetSrc = fhSrc.replace('if (!weIsWallpaperFrame(active) || !active.isConnected) { // ② 焦点得真的在壁纸帧里',
    'if (false) { /* 不看落点 */');
  check(mutTargetSrc !== fhSrc, 'negative control 的改写必须真的命中源码');
  const mutTarget = buildFh(mutTargetSrc);
  mutTarget.mod.installFocusHandback();
  mutTarget.fire('focusin', mutTarget.hostInput);
  mutTarget.doc.activeElement = mutTarget.hostButton;
  mutTarget.fire('focusout', mutTarget.hostInput);
  mutTarget.advance(0);
  assert.deepEqual(mutTarget.focused, ['input'],
    'negative control: 摘掉"焦点得在壁纸帧里"判定 ⇒ 落到宿主元素也交还 ⇒ 上面那条负对照不是空转');

  // 变异负对照（issue #210：A3-F2 的时序判据必须"有牙"）：把 A3-F2 的关键序列喂给三份改写源码 ——
  // 同一台虚拟时钟、同一串动作，观测量只要偏离原版，就说明对应的判据确实在判它（而不是靠墙钟碰巧绿）。
  // 序列 = 窗口内 skip 一次 ⇒ 窗口未到点不许补交 ⇒ 到点必须补交 ⇒ 窗口里两次 focusout 不立刻补交
  // 且每次都记账 ⇒ 拆除把在途定时器从队列里清掉。
  const replayA3F2 = (src) => {
    const M = buildFh(src);
    M.mod.installFocusHandback();
    M.fire('focusin', M.hostInput);
    M.fire('pointerdown', null);            // 手势窗口内
    M.doc.activeElement = M.frame;
    M.fire('focusout', M.hostInput);
    M.advance(0);                           // focusout 之后那一拍
    M.advance(999);                         // 窗口未到点（GESTURE_WINDOW_MS = 1000）
    const atWindowEdge = M.focused.length;
    M.advance(101);                         // 窗口到点
    const afterWindow = M.focused.length;
    M.fire('pointerdown', null);            // 窗口里再来两次 focusout
    M.doc.activeElement = M.frame;
    M.fire('focusout', M.hostInput);
    M.fire('focusout', M.hostInput);
    M.advance(0);
    const skipped = M.win.__weFocusHandback.skipped;
    const handbacks = M.win.__weFocusHandback.handbacks;
    const pendingBeforeDispose = M.pendingTimers();
    M.mod.installFocusHandback()();         // 幂等返回同一个拆除函数
    M.advance(1150);
    return { atWindowEdge, afterWindow, skipped, handbacks, pendingBeforeDispose,
      pendingAfterDispose: M.pendingTimers(), focusedAfterDispose: M.focused.length };
  };
  // 装置自检（不是产品判据）：原版源码在这条序列上的观测量 —— 三条变异都对着它比。
  const a3f2Base = replayA3F2(fhSrc);
  assert.deepEqual(a3f2Base,
    { atWindowEdge: 0, afterWindow: 1, skipped: 3, handbacks: 1, pendingBeforeDispose: 1,
      pendingAfterDispose: 0, focusedAfterDispose: 1 },
    '装置自检：原版 A3-F2 序列的观测量（未到点 0 次补交 / 到点 1 次 / skipped=3 / 拆除后队列空），实测 '
    + JSON.stringify(a3f2Base));
  // 变异①：干脆不挂补交定时器 ⇒ "窗口关闭后补一次"整条判据的对象消失。
  const mutNoRetrySrc = fhSrc.replace('if (retryTimer === null) {', 'if (false) { /* 变异①：不挂补交定时器 */');
  check(mutNoRetrySrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异①去掉补交分支）');
  const mutNoRetry = replayA3F2(mutNoRetrySrc);
  check(mutNoRetry.afterWindow === 0 && mutNoRetry.handbacks === 0 && mutNoRetry.pendingBeforeDispose === 0,
    'negative control（变异①去掉补交分支）：`窗口关闭后必须补一次`要判红 —— 实测 ' + JSON.stringify(mutNoRetry));
  // 变异②：窗口里跳过了却不记账 ⇒ `skipped` 自证面骗人（真机分不清"没触发"与"没装上"）。
  // ⚠️ 锚点**不跨行**：跨行（`;\n      //`）会踩 CRLF 检出（本仓全仓 LF 契约，但工作区可能是 CRLF）⇒
  // `replace` 落空 ⇒ 变异体 = 原版 ⇒ 下面那条 assert 判红。只改顶格那一行即可达到同样效果。
  const mutNoSkipSrc = fhSrc.replace('state.skipped += 1;', '/* 变异②：不记账 */');
  check(mutNoSkipSrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异②skipped 不自增）');
  const mutNoSkip = replayA3F2(mutNoSkipSrc);
  check(mutNoSkip.skipped === 0,
    'negative control（变异②skipped 不自增）：`每次跳过都记账`要判红 —— 实测 skipped=' + mutNoSkip.skipped);
  // 变异③：补交**不等窗口**（"挂上定时器就把手势窗口当过去"）⇒ 用户在窗口里刚点的壁纸被抢回焦点。
  // ⚠️ 这个变异与 `GESTURE_WINDOW_MS` 的边界是**互相咬合**的：把延迟表达式换成 `0` 会让
  // "跳过 ⇒ 补交 ⇒ 仍判定在窗口内 ⇒ 再跳过" 变成 **0ms 自旋** —— 夹具的虚拟时钟会在 10000 个任务处
  // 抛 `同一段 advance 里跑了超过 10000 个任务（疑似 0ms 自旋）`。那是**夹具的自保在响**，不是判据在响；
  // 但它同样构成"这个改写是有害的"证据。因此：把自旋**当作被拦住**记账（并断言它确实是自旋，不是别的错）。
  // 生产侧正是靠 `+ 1` 避开这个自洽边界的 —— 这条注释与下面的兜底一起把该事实钉住。
  const mutEarlySrc = fhSrc.replace(
    'Math.max(state.gestureAt + GESTURE_WINDOW_MS - now, 0) + 1);', '0);');
  check(mutEarlySrc !== fhSrc, 'negative control 的改写必须真的命中源码（变异③提前补交）');
  let mutEarly = null;
  let spun = null;
  try { mutEarly = replayA3F2(mutEarlySrc); } catch (err) { spun = String(err && err.message); }
  check(mutEarly !== null || /0ms 自旋/.test(spun || ''),
    'negative control（变异③提前补交）：要么判红（窗口未到点就补交），要么被虚拟时钟的 0ms 自旋护栏拦下；'
    + '实测抛的是别的错：' + spun);
  if (mutEarly !== null) {
    check(mutEarly.atWindowEdge === 1,
      'negative control（变异③提前补交）：`窗口未到点不许补交`要判红 —— 实测 999ms 时已经补交 ' + mutEarly.atWindowEdge + ' 次');
  }

  // ⑤ §11 #169 §2：新鲜度按「最近一次使用」算，不是「最近一次聚焦」。
  //    同一个输入框连续打字 > STALE_MS（期间只有 keydown/input，没有 focusin）⇒ 焦点被夺走后
  //    必须仍能交还；旧语义会把它判成「过期」，恰好在交还机制要服务的场景（打字中）里失效。
  const U = buildFh(fhSrc);
  U.mod.installFocusHandback();
  U.fire('focusin', U.hostInput);
  U.advance(150000);                        // 打了 150s 字：只可能是 keydown/input
  U.fire('keydown', U.hostInput);
  U.fire('input', U.hostInput);
  U.advance(60000);                         // 距最后一次使用 60s、距聚焦 210s（> STALE_MS=120s）
  U.doc.activeElement = U.frame;
  U.fire('focusout', U.hostInput);
  U.advance(0);
  assert.deepEqual(U.focused, ['input'],
    '#169 §2：长时打字后（> STALE_MS）交还必须仍然成立 —— 新鲜度按「最近使用」算，实测 '
    + JSON.stringify(U.focused));
  assert.equal(U.win.__weFocusHandback.handbacks, 1, '#169 §2：这次交还要如实记账');
  // 负对照：把「使用刷新」摘掉 ⇒ 同一序列必须判红（证明上面那条判的是这条语义）。
  const noUseSrc = fhSrc.replace(
    'state.lastAt = Date.now(); // #169：最近一次使用',
    '/* 变异：#169 不刷新「最近一次使用」 */');
  check(noUseSrc !== fhSrc, 'negative control 的改写必须真的命中源码（#169 使用刷新）');
  const M2 = buildFh(noUseSrc);
  M2.mod.installFocusHandback();
  M2.fire('focusin', M2.hostInput);
  M2.advance(150000);
  M2.fire('keydown', M2.hostInput);
  M2.fire('input', M2.hostInput);
  M2.advance(60000);
  M2.doc.activeElement = M2.frame;
  M2.fire('focusout', M2.hostInput);
  M2.advance(0);
  check(M2.focused.length === 0 && M2.win.__weFocusHandback.handbacks === 0
    && M2.win.__weFocusHandback.skipped >= 1,
    'negative control（摘掉「使用刷新」）：长时打字后交还要判红（skipped 记一次）—— 实测 '
    + JSON.stringify({ focused: M2.focused, handbacks: M2.win.__weFocusHandback.handbacks, skipped: M2.win.__weFocusHandback.skipped }));

  // ⑥ §11 #169 §1：宿主侧把焦点腾到 `body` 的那一族只**记账**、不交还（补偿分支等真机样本）。
  //    旧实现里这个分支是静默 return：`handbacks`/`skipped` 都不动，真机分不清两族成因。
  const B = buildFh(fhSrc);
  const disposeB = B.mod.installFocusHandback();
  B.fire('focusin', B.hostInput);
  B.doc.activeElement = B.doc.body;          // 宿主重排/重合成把焦点腾到 body
  B.fire('focusout', B.hostInput);
  B.advance(0);
  assert.equal(B.win.__weFocusHandback.handbacks, 0,
    '#169 §1：落点是 body 时不许交还（没有可交还的帧，抢回来就是另一种焦点抢占）');
  assert.equal(B.win.__weFocusHandback.bodyLandings, 1,
    '#169 §1：body 落点必须单独记账（旧实现静默 return，真机看不到这一族）');
  check(B.win.__weFocusHandback.lastBodyAt > 0, '#169 §1：body 落点要带时间戳（自证面可读）');
  // 第二条观测入口：`focusin` 直接落在 body（旧实现同样静默 return）。
  B.fire('focusin', B.doc.body);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2,
    '#169 §1：focusin 落到 body 也要记账（两条入口同一个计数器）');
  // 负对照：落点是**宿主元素** ⇒ 不许记进 bodyLandings（否则读数分不清两族）。
  B.doc.activeElement = B.hostButton;
  B.fire('focusout', B.hostInput);
  B.advance(0);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2,
    '负对照：焦点落在宿主元素上不是 body 落点，bodyLandings 不许涨');
  disposeB();
  B.fire('focusin', B.doc.body);
  assert.equal(B.win.__weFocusHandback.bodyLandings, 2, '拆除后不许再记账（监听器已摘干净）');
}
}
