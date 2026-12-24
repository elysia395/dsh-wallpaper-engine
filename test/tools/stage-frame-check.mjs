/**
 * #478 回归：新会话空态（无对话流）下 Beta 内圆角玻璃挖孔仍须命中主画窗。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度），自带 DOM 几何夹具；
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别为判据助手。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';

export function runStageFrameChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── #478 回归：新会话空态（无对话流）下 Beta 内圆角玻璃挖孔仍须命中主画窗 ──────
{
  const cutoutSrc = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const makeNode = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const node = {
      nodeType: 1,
      parentElement: null,
      children: [],
      _display: opts.display || 'flex',
      _rect: opts.rect || { left: 260, top: 40, width: 960, height: 760 },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { return this._rect; },
      appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      querySelector(selector) {
        const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
        const queue = [...this.children];
        while (queue.length) {
          const cur = queue.shift();
          if (parts.some((p) => cur.matchesSingle(p))) return cur;
          queue.push(...cur.children);
        }
        return null;
      },
    };
    return node;
  };

  const loadCutout = (getComputedStyleFn) => {
    const scope = new Proxy({
      getComputedStyle: getComputedStyleFn,
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    return new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc) + '\nreturn { findWeStageFrameElement, computeWeShellCutoutGeometry, isWeRightSidebarFullscreen }; }')(scope);
  };

  const { findWeStageFrameElement } = loadCutout((el) => ({ display: el._display, visibility: 'visible' }));

  const buildShell = (buildStage) => {
    const body = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const frameRoot = makeNode({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const appRow = makeNode({ rect: { left: 0, top: 40, width: 1280, height: 760 } });
    const sidebar = makeNode({ attrs: { 'data-slot': 'sidebar' }, rect: { left: 0, top: 40, width: 260, height: 760 } });
    const stageCol = makeNode({ rect: { left: 260, top: 40, width: 1020, height: 760 } });
    buildStage(stageCol);
    appRow.appendChild(sidebar);
    appRow.appendChild(stageCol);
    frameRoot.appendChild(appRow);
    body.appendChild(frameRoot);
    return {
      body,
      documentElement: body,
      stageCol,
      querySelector: (sel) => body.querySelector(sel),
    };
  };

  // 场景 1：新会话空态，[data-slot="main.conversation"] 为 display: contents，内部仅有 [data-composer-seat]
  const emptyDoc = buildShell((stageCol) => {
    const mainConv = makeNode({
      attrs: { 'data-slot': 'main.conversation' },
      display: 'contents',
      rect: { left: 0, top: 0, width: 0, height: 0 },
    });
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    mainConv.appendChild(composer);
    stageCol.appendChild(mainConv);
  });
  check(findWeStageFrameElement(emptyDoc) === emptyDoc.stageCol,
    '#478：新会话空态（main.conversation 为 display: contents 且无对话流）仍须精准回溯到主画窗列');

  // 场景 2：仅有 [data-composer-seat]（无 main.conversation 包裹）也能回溯到主画窗列
  const composerOnlyDoc = buildShell((stageCol) => {
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    stageCol.appendChild(composer);
  });
  check(findWeStageFrameElement(composerOnlyDoc) === composerOnlyDoc.stageCol,
    '#478：仅存在 [data-composer-seat] 时仍须命中主画窗列且不吞并左侧栏');

  // 场景 3：活跃对话态（[data-chat-flow]）保持原有命中结果
  const activeDoc = buildShell((stageCol) => {
    const chatFlow = makeNode({
      attrs: { 'data-chat-flow': '1' },
      rect: { left: 260, top: 40, width: 1020, height: 640 },
    });
    stageCol.appendChild(chatFlow);
  });
  check(findWeStageFrameElement(activeDoc) === activeDoc.stageCol,
    '#478：活跃对话态（[data-chat-flow]）回溯行为零回归');

  // 场景 4：非对话页面（插件 / 插件市场 / 自动化任务 / 代码评审 / 更多 等）——无任何对话锚点。
  // 真实 DOM 里 frame 的直接子列是 sidebarCol / centerCol / rightbarCol / bottomRow /
  // overlayLayer / handle（hash 类名，不写死）。必须靠 fallback 选中 centerCol 那列，
  // 且绝不能选中浮层（overlayLayer 面积更大、absolute、pointer-events:none）/ 手柄。
  {
    const body = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const frameRoot = makeNode({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const sidebarCol = makeNode({ attrs: { 'data-slot': 'sidebar' }, rect: { left: 0, top: 0, width: 260, height: 800 } });
    const centerCol = makeNode({ rect: { left: 260, top: 0, width: 1020, height: 800 } });
    const rightbarCol = makeNode({ rect: { left: 1260, top: 0, width: 0, height: 800 } });
    const bottomRow = makeNode({ rect: { left: 0, top: 800, width: 1280, height: 0 } });
    const overlayLayer = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    overlayLayer._pos = 'absolute';
    overlayLayer._pe = 'none';
    const handle = makeNode({ rect: { left: 1272, top: 0, width: 8, height: 800 } });
    handle._pos = 'absolute';
    // order matches real frame children order (sidebarCol, centerCol, rightbarCol, bottomRow, overlayLayer, handle)
    for (const [c] of [[sidebarCol], [centerCol], [rightbarCol], [bottomRow], [overlayLayer], [handle]]) frameRoot.appendChild(c);
    body.appendChild(frameRoot);
    const plainPageDoc = { body, documentElement: body, querySelector: (s) => body.querySelector(s) };

    const styledCutout = loadCutout((el) => ({
      display: el._display || 'block', visibility: 'visible',
      position: el._pos || 'static', pointerEvents: el._pe || 'auto',
    }));
    check(styledCutout.findWeStageFrameElement(plainPageDoc) === centerCol,
      '非对话页面（无对话锚点）：fallback 必须命中 centerCol 主内容列');
    check(styledCutout.findWeStageFrameElement(plainPageDoc) !== overlayLayer,
      '非对话页面 fallback 绝不能选中 overlayLayer（absolute + pointer-events:none 的大矩形）');
    // 插件页收窄时，侧栏本身可能就是 frame 的直接子列，比剩余的主列还宽。
    centerCol._rect.width = 240;
    check(styledCutout.findWeStageFrameElement(plainPageDoc) === centerCol,
      '插件页主列小于左栏时，不能把画窗挖到左栏上');
    rightbarCol.setAttribute('data-sidebar-right-panel', '');
    rightbarCol._rect.width = 780;
    check(styledCutout.findWeStageFrameElement(plainPageDoc) === centerCol,
      '插件页右栏比主列宽时，不能把右栏当作主画窗');
    centerCol._display = 'none';
    check(styledCutout.findWeStageFrameElement(plainPageDoc) === null,
      '路由切换时只剩侧栏，应保留完整底板且不挖孔');
    centerCol._display = 'flex';
    // 负对照：旧实现（仅 anchor 路径，无 fallback）在这些页面会返回 null —— 证明上面判据不是恒真。
    // 用一个只有 frame 子列（没有对话锚点）的文档 + 不带 fallback 的版本（loadCutout 加载的
    // findWeStageFrameElement 是当前实现，带 fallback；此处用「空壳页」——frame 子列无候选）。
    const emptyShell = buildShell(() => {});
    check(styledCutout.findWeStageFrameElement(emptyShell) === null,
      '负对照：空壳页（frame 子列里没有候选列）仍返回 null（判据不恒真）');
    // 有牙的负对照：把 fallback 剥掉（等价于回退修复），同一条判据必须判红。
    const cutoutSrc2 = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
    const stripped = cutoutSrc2.replace(/return findWeStageFrameColumnFallback\(doc, frameRoot\);/, 'return null;');
    check(stripped !== cutoutSrc2, '负对照前件：要能剥掉 fallback 那一行（锚点没漂移）');
    const noFallbackLoader = (getComputedStyleFn) => {
      const scope = new Proxy({ getComputedStyle: getComputedStyleFn }, {
        has: (t, k) => (k in t) || !(k in globalThis),
        get: (t, k) => (k in t ? t[k] : () => undefined),
        set: () => true,
      });
      return new Function('__scope', 'with (__scope) { ' + stripExportBlocks(stripped) + '\nreturn { findWeStageFrameElement }; }')(scope);
    };
    const noFallback = noFallbackLoader((el) => ({
      display: el._display || 'block', visibility: 'visible',
      position: el._pos || 'static', pointerEvents: el._pe || 'auto',
    }));
    check(noFallback.findWeStageFrameElement(plainPageDoc) === null,
      '负对照：没有 fallback（修复前）这些页面返回 null ⇒ 内圆失效（判据有牙）');
  }
}

// ── 内圆 + 右侧栏全屏 / 非工作区页面：没有主画窗洞时仍保持整页外壳玻璃 ──────────
{
  const cutoutSrc = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const scope = new Proxy({}, {
    has: (t, k) => (k in t) || !(k in globalThis),
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: () => true,
  });
  const helpers = new Function('__scope',
    'with (__scope) { ' + stripExportBlocks(cutoutSrc) +
    '\nreturn { computeWeShellCutoutGeometry, isWeRightSidebarFullscreen }; }')(scope);
  const stageRect = { x: 260, y: 40, width: 960, height: 760 };
  const viewport = { viewportWidth: 1280, viewportHeight: 800, stageRects: [stageRect] };
  const normal = helpers.computeWeShellCutoutGeometry({ ...viewport, rightSidebarFullscreen: false });
  check(normal.active === true && normal.stageHoles.length === 1 && normal.stageHoles[0].width === 959,
    '正常内圆：主画窗仍挖一个 0.5px 内缩的圆角洞');
  const fullscreen = helpers.computeWeShellCutoutGeometry({ ...viewport, rightSidebarFullscreen: true });
  check(fullscreen.active === true && fullscreen.stageHoles.length === 0 && fullscreen.rightSidebarHoles.length === 0,
    '内圆 + 右栏全屏：仍保持单层外框 active，但主画窗/右栏都不挖洞（整页同一块玻璃）');
  check(fullscreen.signature.startsWith('fullscreen:') && fullscreen.signature !== normal.signature,
    '全屏态必须使用独立签名，进入/退出全屏会重算 mask');
  const fullscreenWithSeparate = helpers.computeWeShellCutoutGeometry({
    ...viewport, rightSidebarFullscreen: true, rightSidebarSeparate: true,
    rightSidebarRects: [{ x: 900, y: 0, width: 380, height: 800 }],
  });
  check(fullscreenWithSeparate.stageHoles.length === 0 && fullscreenWithSeparate.rightSidebarHoles.length === 0,
    '全屏态即使传入旧独立右栏矩形，也不得挖出任何洞（外框玻璃统一承接）');
  const noStage = helpers.computeWeShellCutoutGeometry({ ...viewport, stageRects: [], rightSidebarFullscreen: false });
  check(noStage.active === true && noStage.stageHoles.length === 0 && noStage.rightSidebarHoles.length === 0,
    '非工作区页面（无可见主画窗）：仍须 active=true 且零个洞，保留左侧栏/Windows 顶栏的外壳玻璃');
  check(noStage.signature !== normal.signature,
    '无主画窗兜底必须有独立签名，页面切回有主画窗时重新挖洞');
  const zeroViewport = helpers.computeWeShellCutoutGeometry({ ...viewport, viewportWidth: 0, viewportHeight: 0 });
  check(zeroViewport.active === false,
    '负对照：零视口仍须 active=false（外壳保留判据不是恒真）');

  const makeNode = (attrs = {}, children = []) => ({
    nodeType: 1, children,
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    matchesSingle(sel) {
      const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (!m) return false;
      return m[2] === undefined ? Object.prototype.hasOwnProperty.call(attrs, m[1]) : attrs[m[1]] === m[2];
    },
    querySelector(sel) {
      const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const queue = [...children];
      while (queue.length) {
        const cur = queue.shift();
        if (parts.some((p) => cur.matchesSingle(p))) return cur;
        queue.push(...cur.children);
      }
      return null;
    },
  });
  const stalePanelDoc = {
    querySelector(sel) {
      const stale = makeNode({ 'data-sidebar-right-panel': 'fullscreen', 'data-sidebar-right-open': 'on' });
      if (sel.includes('data-rightbar-fullscreen')) return null;
      if (sel.includes('data-sidebar-right-panel') || sel.includes('data-sidebar-right-open')) return stale;
      return null;
    },
  };
  check(helpers.isWeRightSidebarFullscreen(stalePanelDoc) === false,
    '全屏判据不能认非当前会话残留的 per-session fullscreen/open 面板');
  const liveFrameDoc = {
    querySelector: (sel) => (sel.includes('data-rightbar-fullscreen') ? makeNode({ 'data-rightbar-fullscreen': '' }) : null),
  };
  check(helpers.isWeRightSidebarFullscreen(liveFrameDoc) === true,
    '全屏判据必须认宿主 AppFrame 的 data-rightbar-fullscreen 呈现态');
  check(/rightSidebarFullscreen:\s*isWeRightSidebarFullscreen\(targetDoc\)/.test(cutoutSrc)
    && /attributeFilter:\s*\[[^\]]*"data-rightbar-fullscreen"/.test(cutoutSrc),
    '运行时必须把全屏呈现态传入几何求解器，并监听该属性变化');

  // 执行型：无任何主画窗锚点的非工作区页面跑一次真实 install/syncNow，
  // body 的整族内圆门控必须保留，mask 只剩白色底矩形（零个黑洞）。
  const makeStyle = () => ({
    setProperty() {}, removeProperty() {}, getPropertyValue() { return ''; },
  });
  const makeEl = () => {
    const attrs = new Map();
    const el = {
      nodeType: 1, children: [], parentElement: null, style: makeStyle(),
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(child) { child.parentElement = el; el.children.push(child); return child; },
      remove() {
        if (!el.parentElement) return;
        const at = el.parentElement.children.indexOf(el);
        if (at >= 0) el.parentElement.children.splice(at, 1);
        el.parentElement = null;
      },
    };
    return el;
  };
  const body = makeEl();
  body.querySelector = () => null;
  body.querySelectorAll = () => [];
  const fakeWin = { innerWidth: 1280, innerHeight: 800, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} };
  const fakeDoc = {
    body, documentElement: body, defaultView: fakeWin,
    createElement: () => makeEl(),
    createElementNS: () => makeEl(),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const runtime = new Function('__scope',
    'with (__scope) { ' + stripExportBlocks(cutoutSrc) +
    '\nreturn { installWeShellCutout }; }')({
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    ResizeObserver: undefined, MutationObserver: undefined,
    requestAnimationFrame: undefined, cancelAnimationFrame: undefined,
  });
  const handle = runtime.installWeShellCutout(fakeDoc);
  check(body.getAttribute('data-we-shell-cutout') === '1',
    '执行型：无主画窗的非工作区页面仍须保留 body[data-we-shell-cutout="1"]');
  const backdrop = body.children.find((c) => c.getAttribute('data-we-shell-backdrop') === '1');
  const svg = body.children.find((c) => c.getAttribute('data-we-shell-cutout-svg') === '1');
  const mask = svg && svg.children[0] && svg.children[0].children[0];
  check(Boolean(backdrop) && backdrop.getAttribute('data-we-cutout-active') === '1',
    '执行型：外壳底板必须保持 active=1（不是 inactive 退场）');
  check(Boolean(mask) && mask.children.length === 1,
    '执行型：无主画窗时 mask 只保留白色底矩形，没有黑色挖洞');
  body.removeAttribute('data-we-shell-cutout');
  backdrop.removeAttribute('data-we-cutout-active');
  handle.syncNow();
  check(body.getAttribute('data-we-shell-cutout') === '1' && backdrop.getAttribute('data-we-cutout-active') === '1',
    '换页时即使几何没有改变，下次同步也要恢复丢失的底板标记');
  handle.dispose();
  check(body.getAttribute('data-we-shell-cutout') === null && body.children.indexOf(backdrop) === -1,
    '执行型：dispose 后整族门控仍能正常退场');
}

// ── 内圆 + dsh-better-sidebar 底部工作台 [data-dsh-bottom-panel]：按面板顶沿收窄挖孔 ──────
// 真实实测几何（DSH 0.3 桌面端 1707x1019 逻辑像素）：主画窗列是 better-sidebar 中栏的外层，
// 面板打开时它的矩形不变（40..1019）；中栏被推到 40..799，底部面板占 799..1019。
{
  const cutoutSrc = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const makeRich = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const props = new Map();
    const node = {
      nodeType: 1,
      parentElement: null,
      children: [],
      _rect: opts.rect || { left: 0, top: 0, width: 0, height: 0 },
      style: {
        setProperty(k, v) { props.set(k, String(v)); },
        removeProperty(k) { props.delete(k); },
        getPropertyValue(k) { return props.get(k) || ''; },
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() {
        const r = node._rect;
        return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height };
      },
      appendChild(child) { child.parentElement = node; node.children.push(child); return child; },
      remove() {
        const p = node.parentElement;
        if (!p) return;
        const at = p.children.indexOf(node);
        if (at >= 0) p.children.splice(at, 1);
        node.parentElement = null;
      },
      contains(target) { if (target === node) return true; return node.children.some((c) => c.contains(target)); },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      closest(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        for (let cur = node; cur; cur = cur.parentElement) if (parts.some((p) => cur.matchesSingle && cur.matchesSingle(p))) return cur;
        return null;
      },
      querySelectorAll(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        const out = [];
        const walk = (root) => {
          for (const c of root.children) {
            if (parts.some((p) => c.matchesSingle && c.matchesSingle(p))) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
      querySelector(sel) { const all = node.querySelectorAll(sel); return all.length ? all[0] : null; },
    };
    return node;
  };

  const STAGE_RECT = { left: 278, top: 40, width: 1421, height: 979 };
  const PANEL_RECT = { left: 278, top: 799, width: 1421, height: 220 };
  const build = (opts = {}) => {
    const body = makeRich({ rect: { left: 0, top: 0, width: 1707, height: 1019 } });
    if (opts.statusDock) body.setAttribute('data-we-beta-status-dock', 'on');
    const titleAnchor = makeRich({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1707, height: 1019 } });
    body.appendChild(titleAnchor);
    const stage = makeRich({ rect: STAGE_RECT });
    const flow = makeRich({ attrs: { 'data-chat-flow': '' }, rect: { left: 300, top: 100, width: 1300, height: 500 } });
    stage.appendChild(flow);
    const seat = makeRich({ attrs: { 'data-composer-seat': '' }, rect: { left: 278, top: 800, width: 1421, height: 219 } });
    stage.appendChild(seat);
    const card = makeRich({ attrs: { 'data-composer-card': '' }, rect: { left: 420, top: 820, width: 800, height: 120 } });
    seat.appendChild(card);
    let dock = null;
    if (opts.dock) {
      dock = makeRich({ attrs: { 'data-composer-dock': '' }, rect: { left: 420, top: 981, width: 800, height: 24 } });
      seat.appendChild(dock);
    }
    if (opts.panel !== false) {
      const panel = makeRich({ attrs: { 'data-dsh-bottom-panel': '', 'data-dsh-pane': '' }, rect: opts.panelRect || PANEL_RECT });
      body.appendChild(panel);
    }
    if (opts.centerCol) {
      const center = makeRich({ attrs: { 'data-dsh-center-col': '' }, rect: { left: 278, top: 40, width: 1421, height: 759 } });
      body.appendChild(center);
    }
    body.appendChild(stage);
    return { body, stage, seat, card, dock };
  };

  const install = (d, opts = {}) => {
    const fakeWin = { innerWidth: 1707, innerHeight: 1019, addEventListener() {}, removeEventListener() {} };
    const events = {};
    const frames = new Map();
    let frameId = 0;
    fakeWin.requestAnimationFrame = (fn) => { frames.set(++frameId, fn); return frameId; };
    fakeWin.cancelAnimationFrame = (id) => frames.delete(id);
    const fakeDoc = {
      addEventListener: (name, fn) => { events[name] = fn; },
      removeEventListener: (name) => { delete events[name]; },
      body: d.body, documentElement: d.body, defaultView: fakeWin,
      createElement: () => makeRich(),
      createElementNS: () => makeRich(),
      querySelector: (s) => d.body.querySelector(s),
      querySelectorAll: (s) => d.body.querySelectorAll(s),
    };
    const runtime = new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc) +
      '\nreturn { sync() { syncWeShellCutoutRuntime(true); return weShellCutoutHandle; } }; }')({
      document: fakeDoc,
      getComputedStyle: (el) => ({
        display: 'flex',
        visibility: (opts.hiddenPanel && el && typeof el.getAttribute === 'function' && el.getAttribute('data-dsh-bottom-panel') !== null) ? 'hidden' : 'visible',
        position: 'static', pointerEvents: 'auto', getPropertyValue: () => '',
      }),
      ResizeObserver: undefined, MutationObserver: undefined,
      requestAnimationFrame: undefined, cancelAnimationFrame: undefined,
      setTimeout: () => 0, clearTimeout: () => {},
    });
    const handle = runtime.sync();
    const svg = d.body.children.find((c) => c.getAttribute('data-we-shell-cutout-svg') === '1');
    const mask = svg && svg.children[0] && svg.children[0].children[0];
    const hole = mask && mask.children[1];
    const advance = () => {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const fn of callbacks) fn();
    };
    return { handle, hole, trim: d.stage.style.getPropertyValue('--we-stage-bottom-dock'),
      refresh: runtime.sync, frames, events, advance };
  };

  // 同帧的设置广播、过渡和布局通知只测一次。首挂同步，静止时零重复写，退出不留回调。
  {
    const d = build();
    const r = install(d);
    r.advance();
    const writes = [];
    const title = d.body.querySelector('[data-we-titlebar-anchor]');
    for (const [obj, method] of [[title, 'setAttribute'], [d.stage.style, 'setProperty'], [r.hole, 'setAttribute']]) {
      const write = obj[method];
      obj[method] = (...args) => { writes.push(args[0]); return write.apply(obj, args); };
    }
    r.handle.syncNow();
    check(writes.length === 0, '静止帧重复写入了 ' + writes.join(', '));
    let reads = 0;
    const measure = d.stage.getBoundingClientRect;
    d.stage.getBoundingClientRect = () => { reads++; return measure(); };
    const ev = { propertyName: 'width', target: d.stage };
    r.events.transitionrun(ev);
    for (let i = 0; i < 20; i++) r.refresh();
    check(reads === 0 && r.frames.size === 1, '同帧刷新必须和过渡共用一个待执行帧，不能同步反复测量');
    d.stage._rect = { ...STAGE_RECT, width: 1321 };
    r.advance();
    check(reads > 0 && r.hole.getAttribute('width') === '1320' && writes.join() === 'width',
      '主列只改变宽度时挖孔也只能写宽度，且过渡中必须跟随');
    check(r.frames.size === 1, '过渡未结束时应继续逐帧跟随');
    d.stage._rect = STAGE_RECT;
    r.events.transitioncancel(ev);
    r.advance();
    check(r.hole.getAttribute('width') === '1420' && r.frames.size === 0, '过渡取消要测量最终布局并停止跟随');
    r.refresh();
    r.handle.dispose();
    check(r.frames.size === 0, '卸载必须撤销待执行的布局更新');
  }

  // 1) 面板打开（rect 799..1019）+ 状态条归并关闭（默认配置）⇒ trim=220、挖孔扣掉 220
  {
    const d = build({ centerCol: true });
    const r = install(d);
    check(r.trim === '220px', '底部工作台打开时必须按面板顶沿收窄挖孔（--we-stage-bottom-dock=220px）');
    check(Boolean(r.hole) && r.hole.getAttribute('height') === '758',
      '执行型：挖孔高度必须扣掉工作台高度（979-220=759 再上下各内缩 0.5 ⇒ 758）');
    check(d.stage.getAttribute('data-we-has-bottom-dock') === null,
      '仅工作台打开（状态条归并关）时不得写 data-we-has-bottom-dock（那是状态行紧凑排版的标记）');
    r.handle.dispose();
    check(d.stage.style.getPropertyValue('--we-stage-bottom-dock') === '',
      'dispose 后 --we-stage-bottom-dock 必须清理');
  }
  // 2) 面板收起（translateY(102%)：rect 1024..1244，在 stage 底沿之外）⇒ 不收窄（旧行为）
  {
    const d = build({ panelRect: { left: 278, top: 1024, width: 1421, height: 220 } });
    const r = install(d);
    check(r.trim === '' && r.hole && r.hole.getAttribute('height') === '978',
      '面板收起（矩形滑到 stage 底沿之外）时必须保持原挖孔（trim 不写、洞高 978）');
    r.handle.dispose();
  }
  // 2b) 滑入/滑出动画中途：面板底沿仍在视口之下（rect.bottom > stage.bottom），但顶沿已进入画窗
  //     ⇒ 必须立刻跟随顶沿收窄（只认顶沿；底沿在动画期超出视口是正常形态，不能拿来否决，
  //     否则整段动画都不收窄、结束时一次性跳到位 = 玻璃滞后闪现）。
  {
    const d = build({ panelRect: { left: 278, top: 900, width: 1421, height: 252 } });
    const r = install(d);
    check(r.trim === '119px' && r.hole && r.hole.getAttribute('height') === '859',
      '滑入动画中途（顶沿 900、底沿超出视口 1152）必须立刻按顶沿收窄（trim = 1019-900 = 119px / 洞高 859）');
    r.handle.dispose();
  }
  // 3) 面板 visibility:hidden（右栏全屏时 better-sidebar 的收起形态）⇒ 不收窄
  {
    const d = build({});
    const r = install(d, { hiddenPanel: true });
    check(r.trim === '' && r.hole && r.hole.getAttribute('height') === '978',
      '面板 visibility:hidden 时必须保持原挖孔（不收窄）');
    r.handle.dispose();
  }
  // 4) 旧版 DSH / 没装 better-sidebar：没有 [data-dsh-bottom-panel] ⇒ 状态条归并关闭时保持原挖孔；
  //    开启时走旧的状态行 trim（981-1=980 → 1019-980=39；979-39=940 → 洞高 939）
  {
    const dOff = build({ panel: false });
    const rOff = install(dOff);
    check(rOff.trim === '' && rOff.hole && rOff.hole.getAttribute('height') === '978',
      '旧版无底部工作台元素时必须正常回退（状态条归并关 ⇒ 保持原挖孔）');
    rOff.handle.dispose();
    const dOn = build({ panel: false, dock: true, statusDock: true });
    const rOn = install(dOn);
    check(rOn.trim === '39px' && rOn.hole && rOn.hole.getAttribute('height') === '939'
      && dOn.dock.getAttribute('data-we-beta-status-dock-bar') === '1'
      && dOn.stage.getAttribute('data-we-has-bottom-dock') === '1',
      '旧版无底部工作台元素 + 状态条归并开 ⇒ 必须沿用旧的状态行 trim（39px / 洞高 939）');
    rOn.handle.dispose();
    // 5) 两者同时在场（状态条归并开 + 面板开）⇒ 取较大值（面板顶沿在状态行上方）
    const dBoth = build({ dock: true, statusDock: true });
    const rBoth = install(dBoth);
    check(rBoth.trim === '220px' && rBoth.hole && rBoth.hole.getAttribute('height') === '758'
      && dBoth.stage.getAttribute('data-we-has-bottom-dock') === '1'
      && dBoth.dock.getAttribute('data-we-beta-status-dock-bar') === '1',
      '面板 + 状态行同时在场时必须取整条底部栈的顶沿（max(220, 39)=220 / 洞高 758）');
    rBoth.handle.dispose();
  }
  // 6) 工作台拖到很高 ⇒ 仍可收窄（剩余画窗 460px），但剩余画窗不足 180px 时拒绝
  {
    const dTall = build({ panelRect: { left: 278, top: 500, width: 1421, height: 519 } });
    const rTall = install(dTall);
    check(rTall.trim === '519px' && rTall.hole && rTall.hole.getAttribute('height') === '459',
      '工作台拖高（剩余画窗 460px）时仍须按面板顶沿收窄（trim 519px / 洞高 459）');
    rTall.handle.dispose();
    const dTooHigh = build({ panelRect: { left: 278, top: 210, width: 1421, height: 809 } });
    const rTooHigh = install(dTooHigh);
    check(rTooHigh.trim === '' && rTooHigh.hole && rTooHigh.hole.getAttribute('height') === '978',
      '面板顶沿过高（剩余画窗 < 180px）时必须拒绝收窄（保持原挖孔）');
    rTooHigh.handle.dispose();
  }
}
}
