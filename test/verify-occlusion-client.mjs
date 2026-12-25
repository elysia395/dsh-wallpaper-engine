#!/usr/bin/env node
/**
 * verify-occlusion-client.mjs — 桌面窗口和页面内遮挡投递器（src/wallpaper/occlusion.js）的行为
 * 与接线守卫。src/ 是浏览器安全的无模块脚本（build 内联纪律），所以在 node:vm 沙箱
 * 里装请求、矩形与遮挡模块，用可手动驱动的假定时器与假 iframe 跑真源码。
 *
 * ── 为什么判这些 ─────────────────────────────────────────────────────────────
 * 投递器是渲染器契约的最后一跳，错一处表现为"功能无声失效"（渲染器自清遮挡）：
 *   · 缩放系数错 ⇒ 遮挡矩形整体偏移（画面看着对，档位不对）；
 *   · 投递饥饿（同内容抑制/网络失败后不复原）⇒ 渲染器 >3s 陈旧线把遮挡清了；
 *   · 退避不复原 ⇒ 永远 5s 一拍，恰好卡在陈旧线上抖动。
 * 所以行为判据按「坏掉会怎样」反推，负对照（坏输入/坏环境）与正对照各半。
 *
 * Usage:  node test/verify-occlusion-client.mjs
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
// 实时管线已按域拆成兄弟模块 + 组装点 ⇒ 一律取**整族**文本（判据里那些正则可能落在任一域模块，
// 单读组装点会让"代码搬了个家"表现成判据恒假）。族口径与成员顺序的真源见该工具。
import { liveText } from './tools/src-scope.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`PASS | ${name}`);
  } catch (err) {
    console.error(`FAIL | ${name}: ${err && err.message}`);
    process.exitCode = 1;
  }
};
const checkAsync = async (name, fn) => {
  try {
    await fn();
    passed++;
    console.log(`PASS | ${name}`);
  } catch (err) {
    console.error(`FAIL | ${name}: ${err && err.message}`);
    process.exitCode = 1;
  }
};

const API_CLIENT_SRC = readFileSync(join(ROOT, 'src/core/api-client.js'), 'utf8');
const RECTS_SRC = readFileSync(join(ROOT, 'lib/occlusion/rects.js'), 'utf8');
const OCCLUSION_SRC = readFileSync(join(ROOT, 'src/wallpaper/occlusion.js'), 'utf8');
const LIVE_SRC = liveText();
const BUILT = readFileSync(join(ROOT, 'lib/client.js'), 'utf8');

/** 沙箱工厂：假定时器（手动 fire）+ 假 document + 可编程 fetch。 */
function makeSandbox({ occlusionResponse, fetchFailures = 0, innerWidth = 1280, fetchOverride } = {}) {
  const intervals = [];
  const visListeners = [];
  let failuresLeft = fetchFailures;
  const fetchCalls = [];
  const defaultFetch = (url) => {
    fetchCalls.push(String(url));
    if (failuresLeft > 0) {
      failuresLeft--;
      return Promise.reject(new Error('boom'));
    }
    if (!occlusionResponse) return Promise.resolve({ ok: false, status: 500 });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(occlusionResponse) });
  };
  const fetchImpl = fetchOverride || defaultFetch;
  const document = {
    hidden: false,
    addEventListener: (type, fn) => { if (type === 'visibilitychange') visListeners.push(fn); },
    removeEventListener: (type, fn) => {
      const i = visListeners.indexOf(fn);
      if (i !== -1) visListeners.splice(i, 1);
    },
  };
  const sandbox = {
    document,
    fetch: fetchImpl,
    fetchCalls,
    URL,
    innerWidth,
    innerHeight: 800,
    setInterval: (fn, ms) => { const t = { fn, ms }; intervals.push(t); return t; },
    clearInterval: (t) => { const i = intervals.indexOf(t); if (i !== -1) intervals.splice(i, 1); },
    visListeners,
    intervals,
    // api-client 的兜底分支会摸 window/location（本用例不触达，但装上免炸）
    window: {},
    location: { origin: 'http://localhost' },
  };
  // 与 build 同款剥 export（src 是无模块脚本，export 只是 IDE/棘轮注记，见
  // scripts/build-client.mjs 内联路径的 EXPORT_BLOCK 处理）。
  const stripExport = (t) => t.replace(/^\s*export\s+/gm, '');
  vm.createContext(sandbox);
  new vm.Script([API_CLIENT_SRC, RECTS_SRC, OCCLUSION_SRC].map(stripExport).join('\n'),
    { filename: 'occlusion-under-test.js' }).runInContext(sandbox);
  return sandbox;
}

function fakeFrame(src) {
  const frame = {
    isConnected: true,
    src,
    contentWindow: {
      posted: [],
      postMessage(msg, origin) { this.posted.push([msg, origin]); },
    },
  };
  return frame;
}

const X11_SNAP = {
  ok: 1, backend: 'x11', epoch: 'x11::display=:1', gen: 7,
  own: { w: 800, h: 600 },
  rects: [[100, 50, 400, 300]],
  ts: Date.now(),
};

// ── 行为判据 ─────────────────────────────────────────────────────────────────
await checkAsync('B1 立即首拍：缩放 + postMessage 形状 + targetOrigin', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  const frame = fakeFrame('http://127.0.0.1:1234/wallpaper-engine/scene-live/index.html?type=scene');
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); }); // apiJson 微任务链
  assert.equal(sb.fetchCalls[0], '/wallpaper-engine/occlusion', '必须走 apiJson 统一前缀');
  assert.equal(frame.contentWindow.posted.length, 1);
  const [msg, origin] = frame.contentWindow.posted[0];
  assert.equal(msg.__weLive, 1);
  assert.equal(msg.op, 'setOcclusion');
  // scale = 1280/800 = 1.6（vm 域的数组与宿主原型不同 ⇒ 用 JSON 串比较）
  assert.equal(JSON.stringify(msg.payload.occluders), JSON.stringify([[160, 80, 640, 480]]));
  assert.equal(msg.payload.epoch, 'x11::display=:1');
  assert.equal(msg.payload.gen, 7);
  assert.equal(origin, 'http://127.0.0.1:1234');
  sb.stopOcclusionPolling();
});
await checkAsync('B2 每拍必投：同内容连发两拍不抑制（渲染器陈旧线契约）', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  const frame = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); });
  const n1 = frame.contentWindow.posted.length;
  assert.equal(n1, 1);
  sb.intervals[0].fn(); // 手动驱动第二拍（同内容同 gen）
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frame.contentWindow.posted.length, 2, '同内容抑制会饿死渲染器 3s 新鲜度');
  sb.stopOcclusionPolling();
});
await checkAsync('B3 降级快照 ⇒ clearOcclusion（payload null）', async () => {
  const sb = makeSandbox({ occlusionResponse: { ok: 1, backend: 'none', epoch: '', gen: 9, own: null, rects: null, ts: Date.now() } });
  const frame = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); });
  const [msg] = frame.contentWindow.posted[0];
  assert.equal(msg.op, 'clearOcclusion');
  assert.equal(msg.payload, null);
  sb.stopOcclusionPolling();
});
await checkAsync('B4 网络失败退避：3 败后换 5s 周期，成功复原 1s（负对照+复原）', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP, fetchFailures: 3 });
  const frame = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frame);
  // 第 1 败（start 的立即拍）
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sb.intervals[0].ms, 1000, '首败未到退避线，仍是 1s');
  sb.intervals[0].fn(); // 第 2 败
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sb.intervals[0].ms, 1000, '两败仍未退避');
  sb.intervals[0].fn(); // 第 3 败 ⇒ 触发退避
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sb.intervals[0].ms, 5000, '三连败必须进入 5s 退避');
  // 成功一拍 ⇒ 复原 1s 且照常投递
  sb.intervals[0].fn();
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sb.intervals[0].ms, 1000, '成功必须复原 1s 常频');
  assert.equal(frame.contentWindow.posted.length, 1);
  sb.stopOcclusionPolling();
});
await checkAsync('B5 document.hidden ⇒ 整拍跳过（不 fetch 不投递）', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  sb.document.hidden = true;
  const frame = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sb.fetchCalls.length, 0);
  assert.equal(frame.contentWindow.posted.length, 0);
  // 恢复可见 ⇒ visibilitychange 补拍
  sb.document.hidden = false;
  sb.visListeners[0]();
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frame.contentWindow.posted.length, 1, '恢复可见必须补拍');
  sb.stopOcclusionPolling();
});
await checkAsync('B6 about:blank / 视口为 0 ⇒ 不投半成品（负对照×2）', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  const frame = fakeFrame('about:blank');
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frame.contentWindow.posted.length, 0, '延迟加载期没有渲染页可投');
  sb.stopOcclusionPolling();

  const sb2 = makeSandbox({ occlusionResponse: X11_SNAP, innerWidth: 0 });
  const frame2 = fakeFrame('http://127.0.0.1:1/x');
  sb2.startOcclusionPolling(frame2);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frame2.contentWindow.posted.length, 0, 'innerWidth=0 时缩放无意义，跳过');
  sb2.stopOcclusionPolling();
});
await checkAsync('B7 stop 幂等 + 解绑监听 + 清定时器', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  const frame = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frame);
  assert.equal(sb.visListeners.length, 1);
  assert.equal(sb.intervals.length, 1);
  sb.stopOcclusionPolling();
  sb.stopOcclusionPolling(); // 幂等
  assert.equal(sb.intervals.length, 0, '定时器必须被清');
  assert.equal(sb.visListeners.length, 0, 'visibilitychange 必须解绑');
  // iframe 已断连时 tick 安全无投递（首段已投 1 条，这里断言**增量**为 0）
  sb.startOcclusionPolling(frame);
  await new Promise((r) => { setTimeout(r, 5); });
  const postedBefore = frame.contentWindow.posted.length;
  frame.isConnected = false;
  sb.intervals[0].fn();
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frame.contentWindow.posted.length, postedBefore, '断连 iframe 不得投递');
  sb.stopOcclusionPolling();
});

await checkAsync('B7b stop→换帧后旧 tick 不得投递（评审 C4：帧身份校验）', async () => {
  const resolvers = [];
  const sb = makeSandbox({
    fetchOverride: () => new Promise((r) => { resolvers.push(r); }),
  });
  const frameA = fakeFrame('http://127.0.0.1:1234/x');
  const frameB = fakeFrame('http://127.0.0.1:1234/x');
  sb.startOcclusionPolling(frameA);
  await new Promise((r) => { setTimeout(r, 5); }); // A 的 fetch 在途（挂起）
  assert.equal(resolvers.length, 1);
  sb.stopOcclusionPolling();          // 会话结束
  sb.startOcclusionPolling(frameB);   // 新会话（新帧，start 自带首拍 ⇒ 又一个在途 fetch）
  assert.equal(resolvers.length, 2);
  // 旧 tick 此刻才回来：必须被帧身份校验拦下，既不投旧帧也不错投新帧。
  resolvers[0]({ ok: true, status: 200, json: () => Promise.resolve(X11_SNAP) });
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frameA.contentWindow.posted.length, 0, '旧快照不得投给旧帧');
  assert.equal(frameB.contentWindow.posted.length, 0, '也不是新帧的拍，不得错投');
  sb.occlusionTick();
  assert.equal(resolvers.length, 2, '旧请求结算不能提前释放新帧仍在等待的请求');
  // 新 tick 正常 resolve ⇒ 新帧正常收到（对照组）
  resolvers[1]({ ok: true, status: 200, json: () => Promise.resolve(X11_SNAP) });
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(frameB.contentWindow.posted.length, 1, '新帧自己的拍照常投递');
  sb.stopOcclusionPolling();
});

await checkAsync('B8 遮挡暂停镜像：全覆盖⇒true / 部分⇒false / clear⇒false（看护契约）', async () => {
  // 看护契约：`occlusionRendererPaused()` 是渲染器 pause 档的客户端镜像，
  // isEffectivelyPlaying() 必须据此在遮挡期豁免首帧预算与 stall 计数 ——
  // 否则全遮挡下轮播换页会把故意暂停误判成传输停滞并自动回退（实测事故）。
  const fullSnap = { ok: 1, backend: 'x11', epoch: 'e', gen: 1, own: { w: 800, h: 600 },
    rects: [[0, 0, 800, 600]], ts: Date.now() };
  const sbFull = makeSandbox({ occlusionResponse: fullSnap });
  const f1 = fakeFrame('http://127.0.0.1:1234/x');
  sbFull.startOcclusionPolling(f1);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sbFull.occlusionRendererPaused(), true, '可见率 0（全覆盖）必须置 true');
  sbFull.stopOcclusionPolling();

  // 部分遮挡：X11_SNAP 遮 400×300=12万 / 48万 ⇒ 可见 75% ⇒ false
  const sbPart = makeSandbox({ occlusionResponse: X11_SNAP });
  const f2 = fakeFrame('http://127.0.0.1:1234/x');
  sbPart.startOcclusionPolling(f2);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sbPart.occlusionRendererPaused(), false, '可见 75% 不是暂停档');
  // 阈值两翼：可见 4% ⇒ true；可见 6% ⇒ false。（恰 0.05 处是浮点刀刃
  // ——1-0.95=0.05000000000000004——镜像只服务看护豁免，测试取稳定两翼即可；
  // 真实分档由渲染器自己裁。）4%：遮 460800/480000；6%：遮 451200/480000。
  const edgeIn = { ok: 1, backend: 'x11', epoch: 'e', gen: 2, own: { w: 800, h: 600 },
    rects: [[0, 0, 800, 576]], ts: Date.now() };
  const sbEdge = makeSandbox({ occlusionResponse: edgeIn });
  const f3 = fakeFrame('http://127.0.0.1:1234/x');
  sbEdge.startOcclusionPolling(f3);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sbEdge.occlusionRendererPaused(), true, '可见率 4% 属暂停档');
  sbEdge.stopOcclusionPolling();
  const edgeOut = { ok: 1, backend: 'x11', epoch: 'e', gen: 2, own: { w: 800, h: 600 },
    rects: [[0, 0, 800, 564]], ts: Date.now() };
  const sbOut = makeSandbox({ occlusionResponse: edgeOut });
  const f5 = fakeFrame('http://127.0.0.1:1234/x');
  sbOut.startOcclusionPolling(f5);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sbOut.occlusionRendererPaused(), false, '可见率 6% 不是暂停档');
  // 清除路径：降级/无数据 ⇒ false（渲染器自会全速，看护不得留在豁免态）
  const noneSnap = { ok: 1, backend: 'none', epoch: '', gen: 3, own: null, rects: null, ts: Date.now() };
  const sbNone = makeSandbox({ occlusionResponse: noneSnap });
  const f4 = fakeFrame('http://127.0.0.1:1234/x');
  sbNone.startOcclusionPolling(f4);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.equal(sbNone.occlusionRendererPaused(), false, 'clear 必须复位 false');
  sbNone.stopOcclusionPolling();
});

check('B9 遮挡面积取并集，交叠与整块包含只计一次，L 形缺口仍可见', () => {
  const { rectsUnionArea } = makeSandbox();
  const rects = [[0, 0, 5, 10], [0, 5, 10, 5], [1, 1, 2, 2], [0, 0, 5, 10]];
  assert.equal(rectsUnionArea(rects), 75);
  assert.equal(rectsUnionArea(rects.toReversed()), 75);
  assert.equal(rectsUnionArea([[0.5, 0, 1, 1.5], [1, 1, 1, 1]]), 2.25);
  assert.equal(rectsUnionArea([]), 0);
});

const NO_WINDOW = { ok: 1, backend: 'none', own: null, rects: null, gen: 8, epoch: '' };
function panelSandbox(options = {}) {
  const sb = makeSandbox({ innerWidth: 1000, occlusionResponse: NO_WINDOW, ...options });
  // 页面内面板遮挡现在是独立、默认关闭的性能增强；这些用例专门覆盖开启后的行为。
  sb.selection = { pageOcclusionEnabled: true, pauseOnCovered: true, autoPauseEnabled: true };
  const frame = fakeFrame('http://localhost/scene-live');
  const panels = [];
  const watchers = new Set();
  let scans = 0;
  sb.document.querySelectorAll = () => { scans++; return panels; };
  sb.getComputedStyle = (el) => el.css;
  sb.MutationObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() { watchers.add(this); }
    disconnect() { watchers.delete(this); }
  };
  const panel = (left, top, width, height, css = {}) => ({
    isConnected: true,
    getAttribute: () => null,
    hasAttribute: () => false,
    css: { backgroundColor: 'rgb(20, 30, 40)', backgroundClip: 'border-box', display: 'block',
      visibility: 'visible', opacity: '1', transform: 'none', filter: 'none', mixBlendMode: 'normal',
      overflowX: 'visible', overflowY: 'visible', ...css },
    getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }),
  });
  Object.assign(frame, panel(0, 0, 1000, 800), { classList: { contains: (k) => k === 'we-live-on' } });
  const send = (snap = NO_WINDOW) => {
    sb.deliverOcclusionSnapshot(frame, snap, 'http://localhost');
    return frame.contentWindow.posted.at(-1)[0];
  };
  return { sb, panel, panels, frame, send, watchers, scans: () => scans };
}

check('B10 无桌面后端也能投递页面遮挡，限于可见内框，关闭后恢复全速', () => {
  const { sb, panels, panel, send } = panelSandbox();
  panels.push(panel(-20, 0, 680, 810, { borderTopLeftRadius: '10px' }));
  const msg = send();
  assert.equal(msg.op, 'setOcclusion');
  assert.equal(JSON.stringify(msg.payload.occluders), '[[0,10,650,790]]');
  assert.equal(msg.payload.gen, 8);
  assert.equal(sb.occlusionRendererPaused(), false);
  panels[0] = panel(0, 0, 1000, 800);
  send();
  assert.equal(sb.occlusionRendererPaused(), true);
  panels.length = 0;
  assert.equal(send().op, 'clearOcclusion');
  assert.equal(sb.occlusionRendererPaused(), false);
});

check('B11 桌面缩放只应用一次，面板使用 CSS 像素，交叠部分不触发假暂停', () => {
  const { sb, panels, panel, send } = panelSandbox();
  const host = { ...X11_SNAP, own: { w: 2000, h: 1600 }, rects: [[0, 0, 1000, 1600]] };
  panels.push(panel(0, 400, 1000, 400));
  const msg = send(host);
  assert.equal(JSON.stringify(msg.payload.occluders), '[[0,0,500,800],[0,400,1000,400]]');
  assert.equal(msg.payload.epoch, host.epoch);
  assert.equal(sb.occlusionRendererPaused(), false, '仍可见四分之一');
  panels.push(panel(500, 0, 500, 400));
  send(host);
  assert.equal(sb.occlusionRendererPaused(), true);
  // 视口刚缩矮、宿主快照还没更新。超出画布的部分不能计入暂停镜像。
  panels.length = 1;
  send({ ...host, own: { w: 2000, h: 3200 }, rects: [[0, 0, 1000, 3200]] });
  assert.equal(sb.occlusionRendererPaused(), false);
});

check('B12 玻璃、滤镜、隐藏、动画、遮罩和父级透明度都不能误遮壁纸', () => {
  const { sb, panels, panel, send, frame } = panelSandbox();
  for (const css of [{ backgroundColor: 'rgba(1, 2, 3, 0.98)' }, { backgroundColor: 'color(srgb 0 0 0 / 0.5)' },
    { visibility: 'hidden' }, { display: 'none' }, { opacity: '0.8' }, { backdropFilter: 'blur(8px)' },
    { filter: 'opacity(0.5)' }, { clipPath: 'circle(50%)' }, { maskImage: 'linear-gradient(black, transparent)' },
    { transform: 'matrix(0, 1, -1, 0, 0, 0)' }, { mixBlendMode: 'screen' }, { backgroundClip: 'text' },
    { clip: 'rect(0px, 0px, 0px, 0px)' }, { borderTopRightRadius: '50%' }]) {
    panels[0] = panel(0, 0, 1000, 800, css);
    assert.equal(send().op, 'clearOcclusion', JSON.stringify(css));
  }
  const el = panels[0] = panel(0, 0, 1000, 800);
  el.parentElement = panel(0, 0, 500, 800, { opacity: '0.9' });
  assert.equal(send().op, 'clearOcclusion');
  el.parentElement.css = { ...el.css, overflowX: 'hidden', overflowY: 'hidden' };
  assert.equal(JSON.stringify(send().payload.occluders), '[[0,0,500,800]]', '祖先的实际裁剪');
  el.getAnimations = () => [{ playState: 'running' }];
  assert.equal(send().op, 'clearOcclusion');
  el.getAnimations = () => [];
  frame.css.transform = 'matrix(-1, 0, 0, 1, 0, 0)';
  assert.equal(send().op, 'clearOcclusion', '镜像画布不能直接用页面坐标剔除');
  frame.css.transform = 'none';
  sb.getComputedStyle = () => { throw new Error('面板正在换页'); };
  assert.equal(send(X11_SNAP).payload.occluders.length, 1, '页面测量失败不能吞掉仍有效的宿主数据');
});

check('B13 关闭自动暂停、关闭遮挡或首帧未亮时零面板扫描', () => {
  const { sb, panels, panel, send, frame, scans } = panelSandbox();
  panels.push(panel(0, 0, 1000, 800));
  sb.autoPauseEnabled = () => false;
  assert.equal(send().op, 'clearOcclusion');
  sb.autoPauseEnabled = () => true;
  sb.selection = { pauseOnCovered: false };
  assert.equal(send(X11_SNAP).op, 'clearOcclusion');
  sb.selection.pauseOnCovered = true;
  sb.selection.playing = false;
  assert.equal(send().op, 'clearOcclusion');
  sb.selection.playing = true;
  sb.occlusionActive = () => true;
  assert.equal(send().op, 'clearOcclusion', '设置窗等其他条件已经让壁纸暂停时不测面板');
  sb.occlusionActive = () => false;
  frame.classList.contains = () => false;
  assert.equal(send().op, 'clearOcclusion');
  assert.equal(scans(), 0);
});

await checkAsync('B14 页面面板变动立即撤回旧矩形，换帧后旧观察器不再投递', async () => {
  const { sb, panels, panel, frame, watchers } = panelSandbox();
  panels.push(panel(0, 0, 1000, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  assert.equal(sb.occlusionRendererPaused(), true);
  assert.equal(watchers.size, 1);
  const watch = [...watchers][0];
  sb.occlusionTick();
  await nextTurn();
  assert.equal(frame.contentWindow.posted.length, 2, '没有变化也应向引擎续发心跳');
  assert.ok(watchers.has(watch) && watchers.size === 1, '面板不变时不能反复拆装观察器');
  panels[0].isConnected = false;
  watch.cb([{ type: 'childList' }]);
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'clearOcclusion');
  assert.equal(sb.occlusionRendererPaused(), false);
  panels[0].isConnected = true;
  sb.occlusionTick();
  await nextTurn();
  assert.equal(sb.occlusionRendererPaused(), true);
  const posted = frame.contentWindow.posted.length;
  sb.stopOcclusionPolling();
  watch.cb([{ type: 'attributes' }]);
  assert.equal(frame.contentWindow.posted.length, posted);
  assert.equal(watchers.size, 0);
});

await checkAsync('B15 页面覆盖解除后保留最新桌面快照，隐藏文档时释放观察器', async () => {
  const snap = { ...X11_SNAP, own: { w: 1000, h: 800 }, rects: [[0, 0, 500, 800]] };
  const { sb, panel, panels, frame, watchers } = panelSandbox();
  panels.push(panel(500, 0, 500, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  const watch = [...watchers][0];
  sb.deliverOcclusionSnapshot(frame, snap, 'http://localhost');
  assert.equal(sb.occlusionRendererPaused(), true);
  watch.cb([{ type: 'attributes' }]);
  assert.equal(sb.occlusionRendererPaused(), false);
  const { payload } = frame.contentWindow.posted.at(-1)[0];
  assert.equal(JSON.stringify(payload.occluders), JSON.stringify(snap.rects));
  assert.equal(payload.epoch, snap.epoch);
  sb.deliverOcclusionSnapshot(frame, snap, 'http://localhost');
  sb.document.hidden = true;
  sb.visListeners[0]();
  assert.equal(watchers.size, 0);
  sb.stopOcclusionPolling();
});

await checkAsync('B16 遮挡开关关闭时只清一次，停发请求，重新开启后下拍恢复', async () => {
  const sb = makeSandbox({ occlusionResponse: X11_SNAP });
  const frame = fakeFrame('http://localhost/scene-live');
  sb.selection = { pauseOnCovered: false };
  sb.startOcclusionPolling(frame);
  await nextTurn();
  sb.occlusionTick();
  assert.equal(sb.fetchCalls.length, 0);
  assert.deepEqual(frame.contentWindow.posted.map(([msg]) => msg.op), ['clearOcclusion']);
  sb.selection.pauseOnCovered = true;
  sb.occlusionTick();
  await nextTurn();
  assert.equal(sb.fetchCalls.length, 1);
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'setOcclusion');
  sb.autoPauseEnabled = () => false;
  sb.occlusionTick();
  sb.occlusionTick();
  assert.equal(sb.fetchCalls.length, 1);
  assert.deepEqual(frame.contentWindow.posted.map(([msg]) => msg.op), ['clearOcclusion', 'setOcclusion', 'clearOcclusion']);
  sb.stopOcclusionPolling();
});

await checkAsync('B16a 页面遮挡默认关闭：面板零扫描、零观察器，桌面快照照常投递', async () => {
  for (const sel of [{ pauseOnCovered: true }, { pauseOnCovered: true, pageOcclusionEnabled: false }]) {
    const { sb, panel, panels, frame, send, watchers, scans } = panelSandbox();
    sb.selection = sel;
    panels.push(panel(0, 0, 1000, 800));
    const desktop = { ...X11_SNAP, own: { w: 1000, h: 800 }, rects: [[0, 0, 1000, 420]] };
    sb.startOcclusionPolling(frame);
    await nextTurn();
    assert.equal(scans(), 0, '默认关闭时不能查询页面面板');
    assert.equal(watchers.size, 0, '默认关闭时不能安装面板观察器');
    const msg = send(desktop);
    assert.equal(msg.op, 'setOcclusion');
    assert.equal(JSON.stringify(msg.payload.occluders), JSON.stringify(desktop.rects),
      '关闭页面增强不能改变原有桌面遮挡投递');
    assert.equal(sb.occlusionRendererPaused(), false, '桌面快照仍按自己的面积分档');
    assert.equal(scans(), 0);
    assert.equal(watchers.size, 0);
    sb.stopOcclusionPolling();
  }
});

await checkAsync('B16b 页面遮挡独立于 pauseOnCovered：停用桌面路径仍生效，关闭后清观察器', async () => {
  const { sb, panel, panels, frame, watchers, scans } = panelSandbox();
  sb.selection = { pauseOnCovered: false, pageOcclusionEnabled: true };
  panels.push(panel(0, 0, 1000, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  const msg = frame.contentWindow.posted.at(-1)[0];
  assert.equal(msg.op, 'setOcclusion');
  assert.equal(JSON.stringify(msg.payload.occluders), '[[0,0,1000,800]]');
  assert.equal(sb.occlusionRendererPaused(), true);
  assert.ok(scans() > 0 && watchers.size === 1, '开启后必须扫描并观察面板');
  assert.equal(sb.fetchCalls.length, 0, '仅开页面遮挡时不能请求桌面快照接口');

  sb.selection.pageOcclusionEnabled = false;
  sb.occlusionTick();
  assert.equal(watchers.size, 0, '关闭页面增强后要释放已装的观察器');
  assert.equal(sb.occlusionRendererPaused(), false);
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'clearOcclusion');
  assert.equal(sb.fetchCalls.length, 0, '两个遮挡路径都关闭时不请求宿主');
  sb.stopOcclusionPolling();
});

await checkAsync('B16c autoPauseEnabled 总开关关闭时页面遮挡零扫描零请求，恢复后下一拍生效', async () => {
  const { sb, panel, panels, frame, watchers, scans } = panelSandbox();
  sb.selection = { pauseOnCovered: false, pageOcclusionEnabled: true };
  sb.autoPauseEnabled = () => false;
  panels.push(panel(0, 0, 1000, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  assert.equal(sb.fetchCalls.length, 0);
  assert.equal(scans(), 0);
  assert.equal(watchers.size, 0);
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'clearOcclusion');

  sb.autoPauseEnabled = () => true;
  sb.occlusionTick();
  await nextTurn();
  assert.equal(sb.fetchCalls.length, 0, '仅开页面遮挡时恢复总开关也不请求宿主');
  assert.ok(scans() > 0 && watchers.size === 1);
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'setOcclusion');
  assert.equal(sb.occlusionRendererPaused(), true);

  sb.autoPauseEnabled = () => false;
  sb.occlusionTick();
  assert.equal(sb.fetchCalls.length, 0, '总开关再次关闭后不得继续请求');
  assert.equal(watchers.size, 0);
  assert.equal(sb.occlusionRendererPaused(), false);
  sb.stopOcclusionPolling();
});

check('B16d 两条遮挡路径独立合并：关闭桌面路径不混入宿主矩形，打开后合并计算', () => {
  const { sb, panel, panels, send } = panelSandbox();
  const desktop = { ...X11_SNAP, own: { w: 1000, h: 800 }, rects: [[0, 0, 1000, 420]] };
  panels.push(panel(0, 400, 1000, 400));
  sb.selection = { pauseOnCovered: false, pageOcclusionEnabled: true };
  let msg = send(desktop);
  assert.equal(msg.op, 'setOcclusion');
  assert.equal(JSON.stringify(msg.payload.occluders), '[[0,400,1000,400]]', '页面开关开启不能顺带启用桌面遮挡');
  assert.equal(sb.occlusionRendererPaused(), false, '仅页面半覆盖不应暂停');

  sb.selection.pauseOnCovered = true;
  msg = send(desktop);
  assert.equal(msg.payload.occluders.length, 2);
  assert.equal(sb.occlusionRendererPaused(), true, '桌面与页面合并覆盖后达到暂停档');

  sb.selection.pageOcclusionEnabled = false;
  msg = send(desktop);
  assert.equal(JSON.stringify(msg.payload.occluders), JSON.stringify(desktop.rects));
  assert.equal(sb.occlusionRendererPaused(), false, '关闭页面开关后只按桌面矩形分档');
});

await checkAsync('B16e 仅开页面遮挡：宿主接口 503 时全遮挡仍暂停，4 拍零请求且保持 1Hz', async () => {
  let failingCalls = 0;
  const failingFetch = () => {
    failingCalls++;
    return Promise.resolve({ ok: false, status: 503 });
  };
  const { sb, panel, panels, frame, watchers, scans } = panelSandbox({ fetchOverride: failingFetch });
  sb.selection = { pauseOnCovered: false, pageOcclusionEnabled: true };
  panels.push(panel(0, 0, 1000, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  for (let i = 0; i < 3; i++) {
    sb.occlusionTick();
    await nextTurn();
  }
  assert.equal(failingCalls, 0, '仅开页面遮挡时不得触碰会返回 503 的宿主快照接口');
  assert.equal(scans(), 4, '立即拍 + 3 次心跳都应扫描页面面板');
  assert.equal(sb.intervals.length, 1);
  assert.equal(sb.intervals[0].ms, 1000, '宿主接口不可用不能把页面路径退避成 5s');
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'setOcclusion');
  assert.equal(sb.occlusionRendererPaused(), true, '全屏不透明面板必须进入暂停档');
  assert.equal(watchers.size, 1);

  panels.length = 0;
  sb.occlusionTick();
  await nextTurn();
  assert.equal(frame.contentWindow.posted.at(-1)[0].op, 'clearOcclusion');
  assert.equal(sb.occlusionRendererPaused(), false);
  assert.equal(watchers.size, 0, '移除面板后要释放观察器');
  assert.equal(scans(), 5);
  sb.stopOcclusionPolling();
});

await checkAsync('B16f 桌面快照退避后切到仅页面模式：恢复 1Hz 并立即投递本地面板', async () => {
  let failingCalls = 0;
  const failingFetch = () => {
    failingCalls++;
    return Promise.resolve({ ok: false, status: 503 });
  };
  const { sb, panel, panels, frame, watchers } = panelSandbox({ fetchOverride: failingFetch });
  sb.selection = { pauseOnCovered: true, pageOcclusionEnabled: true };
  panels.push(panel(0, 0, 1000, 800));

  // 两条路径都开、宿主连续失败 3 次：进入 5s 退避，本地面板此时也收不到投递。
  sb.startOcclusionPolling(frame);
  await nextTurn();
  sb.intervals[0].fn(); await nextTurn();
  sb.intervals[0].fn(); await nextTurn();
  assert.equal(sb.intervals[0].ms, 5000);
  assert.equal(frame.contentWindow.posted.length, 0);
  assert.equal(failingCalls, 3);

  // 关掉桌面路径但保留页面增强：下一次（原 5s）心跳必须回到 1s 并把本地面板投出去。
  sb.selection.pauseOnCovered = false;
  sb.intervals[0].fn();
  await nextTurn();
  assert.equal(sb.intervals[0].ms, 1000, '纯本地路径不能继承桌面请求的退避周期');
  assert.equal(failingCalls, 3, '切到仅页面模式后不得再请求宿主');
  assert.equal(watchers.size, 1);
  assert.equal(frame.contentWindow.posted.length, 1);
  assert.equal(frame.contentWindow.posted[0][0].op, 'setOcclusion');
  assert.equal(JSON.stringify(frame.contentWindow.posted[0][0].payload.occluders), '[[0,0,1000,800]]');
  assert.equal(sb.occlusionRendererPaused(), true);
  sb.stopOcclusionPolling();
});

check('B17 左栏实色可以画在同宽的外壳列，不能向上误取整个应用背景', () => {
  const { panel, panels, send } = panelSandbox();
  const left = panel(0, 40, 260, 760, { backgroundColor: 'rgba(0, 0, 0, 0)' });
  left.getAttribute = (key) => key === 'data-slot' ? 'sidebar' : null;
  panels.push(left);
  left.parentElement = panel(0, 0, 260, 800);
  assert.equal(JSON.stringify(send().payload.occluders), '[[0,0,260,800]]');
  left.parentElement = panel(0, 0, 1000, 800);
  assert.equal(send().op, 'clearOcclusion');
  left.parentElement = panel(0, 0, 260, 800, { opacity: '0.9' });
  assert.equal(send().op, 'clearOcclusion');
});

await checkAsync('B18 面板开始移动时撤回旧遮挡，子元素动画不打断降帧，卸载后解绑', async () => {
  const { sb, frame, panels, panel } = panelSandbox();
  const listeners = new Map();
  sb.document.addEventListener = (key, fn) => listeners.set(key, fn);
  sb.document.removeEventListener = (key, fn) => { if (listeners.get(key) === fn) listeners.delete(key); };
  panels.push(panel(0, 0, 1000, 800));
  sb.startOcclusionPolling(frame);
  await nextTurn();
  listeners.get('transitionrun')({ target: {} });
  assert.equal(sb.occlusionRendererPaused(), true);
  listeners.get('transitionrun')({ target: panels[0] });
  assert.equal(sb.occlusionRendererPaused(), false);
  sb.stopOcclusionPolling();
  assert.equal(listeners.size, 0);
});

// ── 接线与纪律（静态） ───────────────────────────────────────────────────────
check('S1 live-layer 钩子：scene-only 启动 + stopLiveWatch 必停', () => {
  assert.match(LIVE_SRC, /if \(selection\.type === "scene"\) startOcclusionPolling\(frame\);/);
  assert.match(LIVE_SRC, /stopOcclusionPolling\(\);/);
});
check('S2 build 内联：INLINE_MODULES 登记 + 产物含模块', () => {
  const build = readFileSync(join(ROOT, 'scripts/build-client.mjs'), 'utf8');
  assert.match(build, /file: 'src\/wallpaper\/occlusion\.js'/);
  assert.ok(BUILT.includes('function startOcclusionPolling('), '产物必须含投递器');
  assert.ok(BUILT.includes('function stopOcclusionPolling('));
});
check('S3 零裸 fetch 棘轮（网络只走 apiJson）', () => {
  assert.doesNotMatch(OCCLUSION_SRC, /[^a-zA-Z.]fetch\(/);
});
check('S4 浏览器安全纪律：无 import/require/Node API', () => {
  assert.doesNotMatch(OCCLUSION_SRC, /(^|\n)\s*(import |require\(|process\.|Buffer\.)/);
});
check('F1 覆盖面地板：本文件至少 12 项判据', () => {
  assert.ok(passed >= 12, `实际 ${passed} 项`);
});

if (process.exitCode) {
  console.error(`${process.exitCode} OCCLUSION CLIENT CHECK(S) FAILED`);
} else {
  console.log(`ALL OCCLUSION CLIENT CHECKS PASSED (${passed})`);
}
