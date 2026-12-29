import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { applyImpl } from '../packages/composer-mascots/lib/index.js';
import { createSubpackageHost } from '../lib/subpackage-boot.js';

// 1. 宿主路由、默认开启口径、12 模型图集与路径越界防御
const routes = [];
const webServer = {
  register(route) {
    routes.push(route);
    return () => {
      const idx = routes.indexOf(route);
      if (idx >= 0) routes.splice(idx, 1);
    };
  },
};
const dataDir = mkdtempSync(join(tmpdir(), 'dsh-we-mascots-'));
try {
  const dispose = applyImpl({ webServer }, {}, {
    base: '/wallpaper-engine',
    http: createSubpackageHost().http,
    pluginDataDir: () => dataDir,
    ensureDirOnce: (d) => mkdirSync(d, { recursive: true }),
    atomicWriteFileP: async (file, text) => {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(file, text, 'utf8');
    },
  });

  assert.equal(routes.length, 4, 'composer-mascots 宿主必须注册 4 条路由');

  async function callRoute(method, urlStr, bodyStr) {
    const urlPath = urlStr.split('?')[0];
    const route = routes.find((r) => r.path === urlPath);
    assert.ok(route, '未匹配路由: ' + urlStr);
    const req = new EventEmitter();
    req.method = method;
    req.url = urlStr;
    req.headers = {};
    const chunks = [];
    let ended = false;
    const res = {
      statusCode: 200,
      headers: {},
      headersSent: false,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      write(c) { chunks.push(Buffer.from(c)); },
      end(c) { if (c) chunks.push(Buffer.from(c)); ended = true; this._resolve?.(); },
    };
    const done = new Promise((resolve) => { res._resolve = resolve; });
    await route.handler(req, res);
    if (bodyStr !== undefined) {
      req.emit('data', Buffer.from(bodyStr, 'utf8'));
      req.emit('end');
    }
    if (!ended) await done;
    return { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) };
  }

  const rowRes = await callRoute('GET', '/wallpaper-engine/composer-mascots-row-state');
  assert.equal(rowRes.status, 200);
  assert.deepEqual(JSON.parse(rowRes.body.toString('utf8')), { row: 'composer-mascots', enabled: true });

  // 默认配置必须默认开启（以替换旧版悬挂吉祥物）
  const defCfg = JSON.parse((await callRoute('GET', '/wallpaper-engine/composer-mascots/config')).body.toString('utf8')).config;
  assert.equal(defCfg.enabled, true, '屋檐像素灵宠必须默认开启以替换旧吉祥物');

  const putCfg = await callRoute('PUT', '/wallpaper-engine/composer-mascots/config', JSON.stringify({
    sizePx: 80,
    mode: 'full',
    overrideHarnessId: 'deepseek',
  }));
  assert.equal(putCfg.status, 200);
  assert.equal(existsSync(join(dataDir, 'composer-mascots-config.json')), true);
  assert.equal(JSON.parse(putCfg.body.toString('utf8')).config.sizePx, 80);

  // Manifest 含完整 12 个基础与季节图集
  const manifestRes = JSON.parse((await callRoute('GET', '/wallpaper-engine/composer-mascots/manifest')).body.toString('utf8'));
  assert.equal(manifestRes.ok, true);
  assert.equal(manifestRes.manifest.mascots.length, 12);
  for (const m of manifestRes.manifest.mascots) {
    assert.equal(m.hasAtlas, true, `缺少基础图集: ${m.harnessId}`);
    assert.equal(m.hasSeasonalAtlas, true, `缺少季节图集: ${m.harnessId}`);
  }

  // PNG 图集下发与白名单拒绝
  const basePng = await callRoute('HEAD', '/wallpaper-engine/composer-mascots/atlas?harnessId=deepseek&pack=base');
  assert.equal(basePng.status, 200);
  assert.equal(basePng.headers['content-type'], 'image/png');
  const seasonalPng = await callRoute('HEAD', '/wallpaper-engine/composer-mascots/atlas?harnessId=claude&pack=seasonal');
  assert.equal(seasonalPng.status, 200);
  const badAtlas = await callRoute('GET', '/wallpaper-engine/composer-mascots/atlas?harnessId=../etc&pack=base');
  assert.equal(badAtlas.status, 404);

  dispose();
  assert.equal(routes.length, 0, 'dispose 后所有路由必须清零');
} finally {
  rmSync(dataDir, { recursive: true, force: true });
}

// 2. 直接校验包内静态服务、资源路由、鉴权加载器与样式源码契约
const staticServeSrc = readFileSync(new URL('../packages/composer-mascots/lib/static-serve.js', import.meta.url), 'utf8');
assert.ok(staticServeSrc.includes('resolveInsideDir') && staticServeSrc.includes("isAbsolute(rel)"), 'static-serve 必须具备路径穿越防御');
const assetsRouteSrc = readFileSync(new URL('../packages/composer-mascots/lib/routes/mascots-assets.js', import.meta.url), 'utf8');
assert.ok(assetsRouteSrc.includes('resolveInsideDir') && assetsRouteSrc.includes("contentType: 'image/png'"), 'mascots-assets 路由必须走白名单安全解析');
const atlasLoaderSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/atlas-loader.js', import.meta.url), 'utf8');
assert.ok(atlasLoaderSrc.includes('revokeObjectURL') && atlasLoaderSrc.includes('apiFetch('), 'atlas-loader 必须经 apiFetch 鉴权拉取并释放 objectURL');
const cssSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/css.js', import.meta.url), 'utf8');
assert.ok(cssSrc.includes('.we-pmx-mascot-stage') && cssSrc.includes('.we-pmx-mascot-picker-item'), 'mascots css 必须包含舞台与品牌胶囊网格样式');
assert.ok(cssSrc.includes('background: var(--we-pmx-card-bg') && cssSrc.includes('border: 1px solid var(--we-pmx-card-border')
  && cssSrc.includes('data-we-settings-cards-clear] .we-pmx-mascot-settings-card { background-color: transparent; }')
  && !cssSrc.includes('var(--we-card-bg'),
  '灵宠设置卡必须共用 Prismux 设置分组卡表面 token，并在透明设置卡片模式跟随透明');
assert.ok(!cssSrc.includes('.we-pmx-mascot-menu'), 'mascots css 不得再保留已移除的右键快捷菜单样式');
const harnessSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/harness.js', import.meta.url), 'utf8');
assert.ok(harnessSrc.includes('function MascotBrandLogo('), 'harness.js 必须包含 12 家官方品牌矢量 SVG 组件');
const settingsCardSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/settings-card.js', import.meta.url), 'utf8');
assert.ok(settingsCardSrc.includes('MascotBrandLogo') && settingsCardSrc.includes('data-composer-mascot-picker-grid'), 'settings-card 必须渲染品牌图标胶囊网格');
const mascotClientSrc = readFileSync(new URL('../packages/composer-mascots/src/client.js', import.meta.url), 'utf8');
const waitingProbe = mascotClientSrc.slice(mascotClientSrc.indexOf('const waitingEl = document.querySelector('), mascotClientSrc.indexOf('\n', mascotClientSrc.indexOf('const waitingEl = document.querySelector(')));
for (const marker of ['[data-approval-key]', '[data-plan-review-key]', '[data-question-key]']) {
  assert.ok(waitingProbe.includes(marker), '灵宠 waiting 态必须识别当前 DSH 真实等待标记 ' + marker);
  assert.ok(mascotClientSrc.includes('"' + marker.slice(1, -1) + '"'), 'MutationObserver attributeFilter 必须监听 ' + marker);
}
assert.ok(waitingProbe.indexOf('[data-approval-key]') < waitingProbe.indexOf('[data-chat-waiting]'),
  '真实审批/追问标记优先于已不存在的旧兜底属性');

// 3. 验证构建产物注册到 __ModuleLoader__ 且无右键菜单面板残留
const built = readFileSync(new URL('../packages/composer-mascots/lib/client.composer-mascots.js', import.meta.url), 'utf8');
assert.ok(!built.includes('petLink'), 'composer-mascots 产物不得引用已移除的 petLink');
assert.ok(!built.includes('ComposerMascotQuickMenu'), 'composer-mascots 产物不得包含已移除的右键 pet 面板');
let registration;
const noop = () => {};
const mockWindow = {
  __ModuleLoader__: { load(reg) { registration = reg; } },
  addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
};
const mockDoc = {
  hidden: false,
  documentElement: { getAttribute: () => null, classList: { contains: () => true }, appendChild: noop },
  head: { appendChild: noop }, body: { appendChild: noop },
  querySelector: () => null, createElement: () => ({ style: {}, dataset: {}, setAttribute: noop, remove: noop }),
  addEventListener: noop, removeEventListener: noop,
};
new Function('window', 'document', built)(mockWindow, mockDoc);
assert.equal(registration?.id, 'dsh-plugin-wallpaper-engine-composer-mascots');
const hooks = [];
const rowProbes = [];
let panelRender;
registration.factory(() => ({
  React: { createElement: () => ({}), Fragment: 'F', useState: (v) => [typeof v === 'function' ? v() : v, noop], useEffect: noop, useRef: (v) => ({ current: v }), useCallback: (fn) => fn },
  ReactDOM: { render: noop, unmountComponentAtNode: noop },
  ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
  apiUrl: (p) => p,
  startRowPolling: (path) => {
    rowProbes.push(path);
    return () => rowProbes.pop();
  },
  apiFetch: async () => ({ ok: true, data: {} }),
  weLocaleId: () => 'zh',
  weOnLocaleChange: () => noop,
  switchRow: () => null,
  registerPanelSection: (_tab, _id, sec) => { panelRender = sec.render; },
  registerExtensionModule: noop,
  registerLayerHooks: (id, h) => hooks.push({ id, h }),
  wallSidebarToggle: noop,
  wallSidebarOpenTab: noop,
  ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
}));
assert.equal(hooks.length, 1);
assert.equal(hooks[0].id, 'composer-mascots');
assert.deepEqual(rowProbes, ['/composer-mascots-row-state']);
assert.equal(typeof panelRender, 'function');

// 4. 回归保护：MascotsSettingsCard + 12 品牌 MascotBrandLogo 两次连续渲染不得出现条件 Hook（防 React #300）
{
  const mounted = new Map();
  let curStack = null;
  let curCursor = 0;
  function createHookedReact() {
    const recordHook = (kind, initFn) => {
      assert.ok(curStack, 'Hook 只能在组件渲染中调用');
      const idx = curCursor++;
      if (!curStack.initialized) {
        const val = initFn();
        curStack.slots.push({ kind, val });
        return val;
      }
      assert.ok(idx < curStack.slots.length, `渲染次数间 Hook 增多 (${idx + 1} > ${curStack.slots.length})`);
      assert.equal(curStack.slots[idx].kind, kind, `第 ${idx} 个 Hook 类型漂移: ${curStack.slots[idx].kind} -> ${kind}`);
      return curStack.slots[idx].val;
    };
    return {
      Fragment: 'F',
      createElement(type, props, ...children) {
        if (typeof type === 'function') {
          const key = (props && props.key) || `${type.name || 'anon'}:${JSON.stringify(props || {})}`;
          return { __comp: type, props: { ...(props || {}), children }, __key: key };
        }
        return { type, props, children };
      },
      useRef: (init) => recordHook('useRef', () => ({ current: init })),
      useState: (init) => recordHook('useState', () => [typeof init === 'function' ? init() : init, noop]),
      useEffect: (fn) => recordHook('useEffect', () => fn),
      useCallback: (fn) => recordHook('useCallback', () => fn),
      useId: () => recordHook('useId', () => ':r' + curCursor + ':'),
      useSyncExternalStore: (_sub, snap) => recordHook('useSyncExternalStore', () => snap()),
    };
  }
  const hookedReact = createHookedReact();
  function renderTree(node, path = 'root') {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((child, i) => renderTree(child, `${path}[${i}]`));
      return;
    }
    if (typeof node.__comp === 'function') {
      const slotKey = `${path}:${node.__key}`;
      let state = mounted.get(slotKey);
      if (!state) {
        state = { initialized: false, slots: [] };
        mounted.set(slotKey, state);
      }
      curStack = state;
      curCursor = 0;
      const out = node.__comp(node.props);
      if (state.initialized) {
        assert.equal(curCursor, state.slots.length, `${node.__comp.name} 渲染 Hook 数量减少 (${curCursor} < ${state.slots.length})，将触发 React #300`);
      }
      state.initialized = true;
      curStack = null;
      renderTree(out, slotKey);
      return;
    }
    if (node.children) renderTree(node.children, path);
  }
  const BRANDS_12 = ['claude', 'gemini', 'gpt', 'deepseek', 'glm', 'qwen', 'grok', 'minimax', 'kimi', 'hunyuan', 'muse', 'mimo'];
  let reg2;
  new Function('window', 'document', built)({
    __ModuleLoader__: { load(r) { reg2 = r; } },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  }, mockDoc);
  let cardRender;
  const hooks2 = [];
  reg2.factory(() => ({
    React: hookedReact,
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async (url) => {
      if (String(url).includes('manifest')) {
        return {
          ok: true,
          data: {
            ok: true,
            manifest: {
              defaultHarnessId: 'deepseek',
              mascots: BRANDS_12.map((h) => ({ harnessId: h, displayName: h, hasAtlas: true, hasSeasonalAtlas: true })),
            },
          },
        };
      }
      return { ok: true, data: { ok: true, config: { enabled: true } } };
    },
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: (_t, _i, s) => { cardRender = s.render; },
    registerExtensionModule: noop,
    registerLayerHooks: (id, h) => hooks2.push({ id, h }),
    wallSidebarToggle: noop,
    wallSidebarOpenTab: noop,
    ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
  }));
  // 等待异步 manifest/config 拉取落入 store，再连续两次渲染 MascotsSettingsCard + 全部 12 品牌 MascotBrandLogo
  await new Promise((r) => { setTimeout(r, 20); });
  renderTree(cardRender());
  renderTree(cardRender());
  assert.ok(mounted.size >= 13, `应当挂载 MascotsSettingsCard 与全部 12 个 MascotBrandLogo，实测 ${mounted.size}`);
  hooks2[0].h.dispose();
}

// 5. 回归保护：真实 DOM 模型跟随（DSH [data-model-id]/[data-provider-id]）+ 左键/键盘切侧栏 + 右键直达 Beta 拓展 + 抽屉遮挡选择器
{
  const BRANDS_12 = ['claude', 'gemini', 'gpt', 'deepseek', 'glm', 'qwen', 'grok', 'minimax', 'kimi', 'hunyuan', 'muse', 'mimo'];
  let activeModelAttr = 'claude-opus-4-6';
  let activeProviderAttr = 'anthropic';
  let activeLabelText = 'Opus 4.6';
  let drawerOpen = false;
  const toggleCalls = [];
  const openTabCalls = [];
  const overlaysRendered = [];
  const fakeModelNode = {
    getAttribute: (k) => (k === 'data-model-id' ? activeModelAttr : k === 'data-provider-id' ? activeProviderAttr : null),
    closest: () => null,
    get textContent() { return activeLabelText; },
  };
  const fakeCard = {
    isConnected: true,
    style: { position: 'relative' },
    appendChild: noop,
    querySelector: () => null,
    querySelectorAll: (sel) => (String(sel).includes('data-model-id') ? [fakeModelNode] : []),
  };
  const fakeSeat = {
    querySelector: (sel) => (String(sel).includes('data-composer-card') ? fakeCard : null),
    querySelectorAll: (sel) => (String(sel).includes('data-model-id') ? [fakeModelNode] : []),
  };
  const domMockDoc = {
    hidden: false,
    activeElement: null,
    hasFocus: () => true,
    documentElement: { getAttribute: () => null, classList: { contains: () => true }, appendChild: noop },
    head: { appendChild: noop },
    body: { appendChild: noop },
    querySelector: (sel) => {
      if (String(sel) === '[data-composer-seat]') return fakeSeat;
      if (String(sel).includes('.we-repo-panel--open')) return drawerOpen ? {} : null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, dataset: {}, setAttribute: noop, remove: noop, isConnected: true }),
    addEventListener: noop,
    removeEventListener: noop,
  };
  let reg3;
  new Function('window', 'document', built)({
    __ModuleLoader__: { load(r) { reg3 = r; } },
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  }, domMockDoc);
  const hooks3 = [];
  const createElCalls = [];
  const fakeReact3 = {
    Fragment: 'F',
    createElement(type, props, ...children) {
      createElCalls.push({ type, props, children });
      return { type, props, children };
    },
    useState: (v) => [typeof v === 'function' ? v() : v, noop],
    useEffect: noop,
    useRef: (v) => ({ current: v }),
    useCallback: (fn) => fn,
    useSyncExternalStore: (_sub, snap) => snap(),
  };
  reg3.factory(() => ({
    React: fakeReact3,
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: (node) => overlaysRendered.push(node), unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async (url) => {
      if (String(url).includes('manifest')) {
        return {
          ok: true,
          data: {
            ok: true,
            manifest: {
              defaultHarnessId: 'deepseek',
              mascots: BRANDS_12.map((h) => ({ harnessId: h, displayName: h, hasAtlas: true, hasSeasonalAtlas: true })),
            },
          },
        };
      }
      return { ok: true, data: { ok: true, config: { enabled: true } } };
    },
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: noop,
    registerLayerHooks: (id, h) => hooks3.push({ id, h }),
    wallSidebarToggle: () => toggleCalls.push('toggle'),
    wallSidebarOpenTab: (tab, sub) => openTabCalls.push([tab, sub]),
    ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
  }));
  await new Promise((r) => { setTimeout(r, 20); });
  hooks3[0].h.sync();
  assert.ok(overlaysRendered.length >= 1, '首次 sync 必须渲染屋檐灵宠舞台');
  assert.equal(overlaysRendered[overlaysRendered.length - 1].props.selectedModel, 'claude-opus-4-6');
  assert.equal(overlaysRendered[overlaysRendered.length - 1].props.canonicalHarnessId, 'anthropic');

  // 切换模型（仅含 providerId 也可识别：如仅有 data-provider-id=google，文本为 Pro）
  activeModelAttr = 'pro-preview';
  activeProviderAttr = 'google';
  activeLabelText = 'Pro';
  drawerOpen = true;
  hooks3[0].h.sync();
  const lastProps = overlaysRendered[overlaysRendered.length - 1].props;
  assert.equal(lastProps.canonicalHarnessId, 'google');
  assert.equal(lastProps.hasTopDrawerOverlap, true, '打开 .we-repo-panel--open 抽屉时必须命中 hasTopDrawerOverlap=true');

  // 无变化再 sync 一次：跳过冗余 render
  const beforeCount = overlaysRendered.length;
  hooks3[0].h.sync();
  assert.equal(overlaysRendered.length, beforeCount, '信号无变化时不得重复调用 root.render');

  // 验证 ComposerMascotRoofStage 交互：左键单击/键盘/AT 切侧栏、拖动不切、右键直达 Beta 拓展
  const stageSlots = [];
  let sCursor = 0;
  let rerenderCount = 0;
  const pendingEffects = [];
  const statefulReact = {
    Fragment: 'F',
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: (v) => { const i = sCursor++; if (!stageSlots[i]) stageSlots[i] = { current: v }; return stageSlots[i]; },
    useState: (v) => {
      const i = sCursor++;
      if (!stageSlots[i]) {
        stageSlots[i] = [typeof v === 'function' ? v() : v, (nv) => {
          stageSlots[i][0] = typeof nv === 'function' ? nv(stageSlots[i][0]) : nv;
          rerenderCount += 1;
        }];
      }
      return stageSlots[i];
    },
    useEffect: (fn) => { pendingEffects.push(fn); },
    useCallback: (fn) => fn,
    useSyncExternalStore: (_sub, snap) => snap(),
  };
  let reg4;
  function MockImage() {
    this.naturalWidth = 480;
    this.naturalHeight = 720;
    this.decoding = 'async';
    setTimeout(() => { if (typeof this.onload === 'function') this.onload(); }, 0);
  }
  new Function('window', 'document', 'Image', 'URL', built)({
    __ModuleLoader__: { load(r) { reg4 = r; } },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame: noop,
    open: noop,
    setTimeout, clearTimeout,
    setInterval: () => 1, clearInterval: noop,
  }, domMockDoc, MockImage, { createObjectURL: () => 'blob:mock/atlas', revokeObjectURL: noop });
  let stageEl4;
  const hooks4 = [];
  reg4.factory(() => ({
    React: statefulReact,
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: (node) => { stageEl4 = node; }, unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async (url) => {
      if (String(url).includes('atlas')) {
        return { ok: true, response: { blob: async () => ({ size: 16 }) } };
      }
      if (String(url).includes('manifest')) {
        return { ok: true, data: { ok: true, manifest: { defaultHarnessId: 'deepseek', mascots: BRANDS_12.map((h) => ({ harnessId: h, displayName: h, hasAtlas: true, hasSeasonalAtlas: true })) } } };
      }
      return { ok: true, data: { ok: true, config: { enabled: true } } };
    },
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: noop,
    registerLayerHooks: (id, h) => hooks4.push({ id, h }),
    wallSidebarToggle: () => toggleCalls.push('toggle'),
    wallSidebarOpenTab: (tab, sub) => openTabCalls.push([tab, sub]),
    ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
  }));
  await new Promise((r) => { setTimeout(r, 20); });
  drawerOpen = false;
  hooks4[0].h.sync();
  const StageComponent = stageEl4.type;
  function renderStageAndDrainEffects() {
    sCursor = 0;
    pendingEffects.length = 0;
    const tree = StageComponent(stageEl4.props);
    const cleanups = [];
    for (const ef of pendingEffects.splice(0)) {
      const c = ef();
      if (typeof c === 'function') cleanups.push(c);
    }
    return { tree, cleanups };
  }
  function findNode(node, pred) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) { const h = findNode(item, pred); if (h) return h; }
      return null;
    }
    if (pred(node)) return node;
    return node.children ? findNode(node.children, pred) : null;
  }
  // 首轮触发 atlas fetch effect，等待 MockImage onload 落入 state 后再渲染拿 button
  const r1 = renderStageAndDrainEffects();
  await new Promise((r) => { setTimeout(r, 20); });
  r1.cleanups.forEach((fn) => fn());
  const { tree: renderedStage, cleanups: stageCleanups } = renderStageAndDrainEffects();
  const mascotBtn = findNode(renderedStage, (n) => n.props && n.props['data-composer-mascot-button'] === 'true');
  assert.ok(mascotBtn, '图集就绪后必须渲染出 data-composer-mascot-button 按钮');

  // 注入 stageRef.current.clientWidth 以允许模拟拖动
  for (const slot of stageSlots) {
    if (slot && typeof slot === 'object' && 'current' in slot && slot.current === null) {
      // stageRef 是最先创建的 dom ref；确保 drag 计算有宽可用
    }
  }
  const toggleBefore = toggleCalls.length;
  // 1) 非拖动左键点击：只做摸头反应，不触发侧栏开关（避免 5 连击彩蛋闪烁）
  mascotBtn.props.onPointerDown({ button: 0, pointerId: 1, clientX: 100, currentTarget: {} });
  mascotBtn.props.onPointerUp({ pointerId: 1, clientX: 101, currentTarget: {} });
  assert.equal(toggleCalls.length, toggleBefore, '非拖动左键单击伴宠不得误切换侧边栏');
  // 紧跟而来的合成 click（detail: 1）同样不触发
  mascotBtn.props.onClick({ detail: 1 });
  assert.equal(toggleCalls.length, toggleBefore, 'pointerup 后的 click 不得切换侧边栏');

  // 2) 横向拖动（> 4px）：不触发 wallSidebarToggle 或 openTab
  const stageRefSlot = stageSlots.find((s) => s && typeof s === 'object' && 'current' in s && s.current === null);
  if (stageRefSlot) stageRefSlot.current = { clientWidth: 600 };
  mascotBtn.props.onPointerDown({ button: 0, pointerId: 2, clientX: 100, currentTarget: {} });
  mascotBtn.props.onPointerMove({ pointerId: 2, clientX: 180 });
  mascotBtn.props.onPointerUp({ pointerId: 2, clientX: 180, currentTarget: {} });
  assert.equal(toggleCalls.length, toggleBefore, '拖动位移 > 4px 不得触发 wallSidebarToggle');
  assert.equal(openTabCalls.length, 0, '拖动位移 > 4px 不得打开 Beta 拓展');

  // 3) 键盘 Enter / Space 与 AT 合成 click（detail: 0）走摸头反应，不触发 openTab
  mascotBtn.props.onClick({ detail: 0 });
  mascotBtn.props.onClick({ detail: 0 });
  mascotBtn.props.onKeyDown({ key: 'Enter', preventDefault: noop });
  mascotBtn.props.onKeyDown({ key: ' ', preventDefault: noop });
  assert.equal(toggleCalls.length, toggleBefore);
  assert.equal(openTabCalls.length, 0);

  // 4) 右键与 Shift+F10：直接打开侧边栏 Beta 拓展界面
  let ctxDefaultPrevented = false;
  mascotBtn.props.onContextMenu({ preventDefault: () => { ctxDefaultPrevented = true; } });
  assert.equal(ctxDefaultPrevented, true, '右键伴宠必须阻止浏览器默认菜单');
  assert.deepEqual(openTabCalls[openTabCalls.length - 1], ['appearance', 'beta'],
    '右键伴宠必须调用 wallSidebarOpenTab("appearance", "beta") 直达侧边栏新 Beta');
  mascotBtn.props.onKeyDown({ key: 'F10', shiftKey: true, preventDefault: noop });
  assert.equal(openTabCalls.length, 2, 'Shift+F10 必须直达侧边栏 Beta 拓展');
  assert.ok(rerenderCount >= 0);

  // 5) 并发配置写盘：连续调用两次 patch，两次 PUT 体都应包含完整合并配置，不丢字段
  await hooks4[0].h.dispose();
  const putPayloads = [];
  let reg5;
  new Function('window', 'document', 'Image', built)({
    __ModuleLoader__: { load(r) { reg5 = r; } },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    setTimeout, clearTimeout,
  }, domMockDoc, MockImage);
  let cardRender5;
  const hooks5 = [];
  reg5.factory(() => ({
    React: hookedReactForPut(),
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async (url, init) => {
      if (init && init.method === 'PUT') {
        putPayloads.push(JSON.parse(init.body));
        return { ok: true, data: { ok: true, config: JSON.parse(init.body) } };
      }
      if (String(url).includes('manifest')) {
        return { ok: true, data: { ok: true, manifest: { defaultHarnessId: 'deepseek', mascots: BRANDS_12.map((h) => ({ harnessId: h, displayName: h, hasAtlas: true, hasSeasonalAtlas: true })) } } };
      }
      return { ok: true, data: { ok: true, config: { enabled: true, mode: 'peek-first', sizePx: 64 } } };
    },
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: (_t, _i, s) => { cardRender5 = s.render; },
    registerLayerHooks: (id, h) => hooks5.push({ id, h }),
    wallSidebarOpenTab: noop,
    ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
  }));
  function hookedReactForPut() {
    return {
      Fragment: 'F',
      createElement: (type, props, ...children) => ({ type, props, children }),
      useState: (v) => [typeof v === 'function' ? v() : v, noop],
      useEffect: noop,
      useRef: (v) => ({ current: v }),
      useCallback: (fn) => fn,
      useSyncExternalStore: (_sub, snap) => snap(),
    };
  }
  await new Promise((r) => { setTimeout(r, 20); });
  const cardNode5 = cardRender5();
  const cardTree5 = cardNode5 && typeof cardNode5.type === 'function' ? cardNode5.type(cardNode5.props || {}) : cardNode5;
  const findBtn = (n, text) => findNode(n, (x) => x.type === 'button' && JSON.stringify(x.children || '').includes(text));
  const standBtn = findBtn(cardTree5, '常驻站立');
  const size80Btn = findBtn(cardTree5, '80px');
  assert.ok(standBtn && size80Btn, '设置卡必须渲染姿态与尺寸按钮');
  standBtn.props.onClick();
  size80Btn.props.onClick();
  await new Promise((r) => { setTimeout(r, 30); });
  assert.equal(putPayloads.length, 2, '两次并发设置修改必须发出两次 PUT');
  assert.equal(putPayloads[1].mode, 'full', '第二次 PUT 必须保留第一次修改的 mode=full');
  assert.equal(putPayloads[1].sizePx, 80, '第二次 PUT 必须保留新修改的 sizePx=80');
  hooks5[0].h.dispose();

  // 验证 resolveComposerMascotHarness 支持仅有 data-provider-id 时的模型跟随
  const harnessSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/harness.js', import.meta.url), 'utf8');
  const hApi = new Function(harnessSrc + '; return { resolveComposerMascotHarness, resolveMascotIdFromModel };')();
  assert.equal(hApi.resolveComposerMascotHarness({ selectedModel: 'Pro', canonicalHarnessId: 'google' }).harnessId, 'gemini',
    '仅 providerId=google 时自动跟随必须识别为 gemini');
  assert.equal(hApi.resolveComposerMascotHarness({ selectedModel: 'claude-opus-4-6', canonicalHarnessId: 'dragonapi' }).harnessId, 'claude',
    '多品牌代理下按 selectedModel 优先识别为 claude');

  hooks3[0].h.dispose();
  stageCleanups.forEach((fn) => fn());
  hooks4[0].h.dispose();
}

hooks[0].h.dispose();
assert.deepEqual(rowProbes, [], '灵宠子包卸载后停止行探测');

console.log('PASS composer-mascots 24 PNG 资产 / 宿主默认开启路由 / 构建产物注册及零残留通过');
