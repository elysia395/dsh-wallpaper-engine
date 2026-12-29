import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

import { applyImpl } from '../packages/seasonal/lib/index.js';
import { createSubpackageHost } from '../lib/subpackage-boot.js';

// 1. 验证 134 份 WebP 资产目录完整
const assetsRoot = new URL('../packages/seasonal/assets', import.meta.url);
function countWebp(dir) {
  let n = 0;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) n += countWebp(p);
    else if (ent.isFile() && ent.name.endsWith('.webp')) n += 1;
  }
  return n;
}
const webpTotal = countWebp(fileURLToPath(assetsRoot));
assert.equal(webpTotal, 134, `packages/seasonal/assets 必须包含 134 个 WebP 文件，实测 ${webpTotal}`);

// 2. 宿主路由注册、配置持久化、资源直出与卸载清零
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
const dataDir = mkdtempSync(join(tmpdir(), 'dsh-we-seasonal-'));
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

  assert.equal(routes.length, 3, 'seasonal 宿主必须注册 3 条路由记录');

  async function callRoute(method, urlStr, bodyStr) {
    const urlPath = urlStr.split('?')[0];
    const route = routes.find((r) => (r.kind === 'exact' ? r.path === urlPath : urlPath.startsWith(r.path)));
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

  const rowRes = await callRoute('GET', '/wallpaper-engine/seasonal-row-state');
  assert.equal(rowRes.status, 200);
  assert.deepEqual(JSON.parse(rowRes.body.toString('utf8')), { row: 'seasonal', enabled: true });

  const cfgPut = await callRoute('PUT', '/wallpaper-engine/seasonal/config', JSON.stringify({
    enabled: false,
    intensity: 'props-only',
    festivalScope: 'solar-only',
    hemisphere: 'south',
    previewOverride: 'festival:mid-autumn',
  }));
  assert.equal(cfgPut.status, 200);
  assert.equal(existsSync(join(dataDir, 'seasonal-config.json')), true);
  assert.equal(Object.prototype.hasOwnProperty.call(JSON.parse(cfgPut.body.toString('utf8')).config, 'intensity'), false,
    '已移除的 intensity 字段不得出现在配置回包中');
  assert.equal(Object.prototype.hasOwnProperty.call(JSON.parse(readFileSync(join(dataDir, 'seasonal-config.json'), 'utf8')), 'intensity'), false,
    '旧客户端提交的 intensity 字段不得落盘');

  const cfgGet = await callRoute('GET', '/wallpaper-engine/seasonal/config');
  assert.equal(cfgGet.status, 200);
  const cfgGetJson = JSON.parse(cfgGet.body.toString('utf8')).config;
  assert.equal(cfgGetJson.previewOverride, null, '旧 solar-only→off 后越界的中秋预览必须清除');
  assert.equal(cfgGetJson.festivalScope, 'off', '旧 solar-only 配置必须在宿主读取时迁移为 off');
  assert.equal(JSON.parse(readFileSync(join(dataDir, 'seasonal-config.json'), 'utf8')).festivalScope, 'off',
    '迁移后的 festivalScope=off 必须落盘且不再保留 solar-only');

  const cfgPutChinese = await callRoute('PUT', '/wallpaper-engine/seasonal/config', JSON.stringify({
    festivalScope: 'chinese',
    previewOverride: 'festival:mid-autumn',
  }));
  assert.equal(cfgPutChinese.status, 200);
  const cfgChinese = JSON.parse(cfgPutChinese.body.toString('utf8')).config;
  assert.equal(cfgChinese.festivalScope, 'chinese');
  assert.equal(cfgChinese.previewOverride, 'festival:mid-autumn', 'chinese 范围必须保留范围允许的中秋预览');
  const cfgPutOutOfScope = await callRoute('PUT', '/wallpaper-engine/seasonal/config', JSON.stringify({ previewOverride: 'festival:christmas' }));
  assert.equal(cfgPutOutOfScope.status, 200);
  assert.equal(JSON.parse(cfgPutOutOfScope.body.toString('utf8')).config.previewOverride, null,
    'chinese 范围不得接受越界的圣诞节预览');

  // 白名单资产命中 + 路径穿越拒绝
  const assetOk = await callRoute('HEAD', '/wallpaper-engine/seasonal/assets/frames/winter-frost-tr.webp');
  assert.equal(assetOk.status, 200);
  assert.equal(assetOk.headers['content-type'], 'image/webp');
  const assetTrav = await callRoute('GET', '/wallpaper-engine/seasonal/assets/frames/../../package.json');
  assert.equal(assetTrav.status, 404);

  dispose();
  assert.equal(routes.length, 0, 'dispose 后所有路由必须清零');
} finally {
  rmSync(dataDir, { recursive: true, force: true });
}

// 3. 直接校验包内静态服务、资源路由、鉴权加载器与样式源码契约
const staticServeSrc = readFileSync(new URL('../packages/seasonal/lib/static-serve.js', import.meta.url), 'utf8');
assert.ok(staticServeSrc.includes('resolveInsideDir') && staticServeSrc.includes("isAbsolute(rel)"), 'static-serve 必须具备路径穿越防御');
const assetsRouteSrc = readFileSync(new URL('../packages/seasonal/lib/routes/seasonal-assets.js', import.meta.url), 'utf8');
assert.ok(assetsRouteSrc.includes('resolveInsideDir') && assetsRouteSrc.includes("contentType: 'image/webp'"), 'seasonal-assets 路由必须走白名单安全解析');
const manifestLoaderSrc = readFileSync(new URL('../packages/seasonal/src/seasonal/assets-manifest.js', import.meta.url), 'utf8');
assert.ok(manifestLoaderSrc.includes('revokeObjectURL') && manifestLoaderSrc.includes('apiFetch('), 'assets-manifest 必须经 apiFetch 鉴权拉取并释放 objectURL');
const cssSrc = readFileSync(new URL('../packages/seasonal/src/seasonal/css.js', import.meta.url), 'utf8');
assert.ok(cssSrc.includes('.we-pmx-seasonal-roof') && !cssSrc.slice(cssSrc.indexOf('const CSS_SEASONAL')).includes('``'), 'seasonal css 不得含空模板或失效');
assert.ok(cssSrc.includes('background: var(--we-pmx-card-bg') && cssSrc.includes('border: 1px solid var(--we-pmx-card-border')
  && cssSrc.includes('data-we-settings-cards-clear] .we-pmx-seasonal-card { background-color: transparent; }')
  && !cssSrc.includes('var(--we-card-bg'),
  '季节氛围设置卡必须共用 Prismux 设置分组卡表面 token，并在透明设置卡片模式跟随透明');
const seasonalClientSrc = readFileSync(new URL('../packages/seasonal/src/client.js', import.meta.url), 'utf8');
const seasonalBridgeSrc = readFileSync(new URL('../packages/seasonal/src/seasonal/scene-bridge.js', import.meta.url), 'utf8');
const seasonalBuildConfig = JSON.parse(readFileSync(new URL('../packages/seasonal/client.build.json', import.meta.url), 'utf8'));
assert.ok(!existsSync(join(fileURLToPath(new URL('../packages/seasonal/src/seasonal', import.meta.url)), 'control-panel.js'))
  && !seasonalBuildConfig.inline.some((entry) => entry.file.includes('control-panel'))
  && !seasonalClientSrc.includes('SeasonalControlPanelDialog') && !seasonalClientSrc.includes('we-pmx-seasonal-dialog-root')
  && !seasonalBridgeSrc.includes('requestToggleSeasonalControlPanel') && !seasonalBridgeSrc.includes('subscribeSeasonalControlPanelToggle')
  && !cssSrc.includes('.we-pmx-seasonal-dialog') && !cssSrc.includes('.we-pmx-seasonal-kbd'),
  '快捷键浮窗及其挂载、桥接与专用样式必须清理干净，设置卡内的实时预览与上下文试看保留');
const seasonalSettingsSrc = readFileSync(new URL('../packages/seasonal/src/seasonal/settings-panels.js', import.meta.url), 'utf8');
const seasonalSettingsClasses = [...new Set([...seasonalSettingsSrc.matchAll(/(?<![\w-])we-pmx-seasonal-[a-z0-9-]+/g)].map((m) => m[0]))];
assert.ok(seasonalSettingsClasses.length >= 40 && seasonalSettingsClasses.every((name) => cssSrc.includes('.' + name)),
  '清理快捷键浮窗专用 CSS 时不得误删仍被设置卡使用的共享样式（含节日彩蛋范围分段控件）');
assert.ok(seasonalSettingsSrc.includes('if (typeof ensureSeasonalCss === "function") ensureSeasonalCss();')
  && seasonalSettingsSrc.indexOf('ensureSeasonalCss') < seasonalSettingsSrc.indexOf('return React.createElement("section"'),
  '季节设置卡渲染前必须自保 CSS：关闭功能停运行时移除样式后，“已关闭”态设置卡仍应保有分组底色');
// 真实上下文占用来自宿主 ContextMeter 的纯百分比按钮，不是 composer.dock 的 activity / usage 统计药丸。
{
  const parserStart = seasonalClientSrc.indexOf('function parseSeasonalContextPercentText');
  const parserEnd = seasonalClientSrc.indexOf('\nlet seasonalMounted', parserStart);
  assert.ok(parserStart >= 0 && parserEnd > parserStart, '必须能定位上下文占用解析器源码');
  const fakeDocument = { querySelector: () => null, querySelectorAll: () => [] };
  const parser = new Function('document', seasonalClientSrc.slice(parserStart, parserEnd)
    + '\nreturn { parseSeasonalContextPercentText, parseComposerContextPercent };')(fakeDocument);
  assert.equal(parser.parseSeasonalContextPercentText(' 57% '), 57);
  assert.equal(parser.parseSeasonalContextPercentText('57.5%'), 57.5);
  assert.equal(parser.parseSeasonalContextPercentText('340M tok · 缓存命中 99%'), null, '不得从缓存命中文字中抓取 99%');
  const statsOnly = {
    querySelectorAll: () => [
      { textContent: '37 轮 584 步 · 12.3 tok/s', closest: (sel) => sel === '[data-composer-stat]' ? {} : null },
      { textContent: '340M tok · 缓存命中 99%', closest: (sel) => sel === '[data-composer-stat]' ? {} : null },
    ],
  };
  assert.equal(parser.parseComposerContextPercent(statsOnly), null, '只有 activity/usage 时必须返回 null，而不是 0 或 99');
  const withMeter = {
    querySelectorAll: () => [
      { textContent: '37 轮 584 步', closest: (sel) => sel === '[data-composer-stat]' ? {} : null },
      { textContent: '340M tok · 缓存命中 99%', closest: (sel) => sel === '[data-composer-stat]' ? {} : null },
      { textContent: '57%', closest: () => null },
    ],
  };
  const fakeDocWithSeat = { querySelector: (sel) => sel === '[data-composer-seat]' ? withMeter : null, querySelectorAll: () => [] };
  const liveParser = new Function('document', seasonalClientSrc.slice(parserStart, parserEnd)
    + '\nreturn { parseComposerContextPercent };')(fakeDocWithSeat);
  assert.equal(liveParser.parseComposerContextPercent(null), 57, '必须读到真实 ContextMeter 的 57%，跳过缓存命中 99%');
}

// 4. 验证构建产物注册到 __ModuleLoader__ 且无残留 petLink / 已移除节气微标挂载
const built = readFileSync(new URL('../packages/seasonal/lib/client.seasonal.js', import.meta.url), 'utf8');
assert.ok(!built.includes('petLink'), 'seasonal 产物不得引用已移除的 petLink');
assert.ok(!built.includes('SeasonalStatusBarBadge') && !built.includes('data-pmx-seasonal-badge="1"'), 'seasonal 产物不得再渲染已移除的节气微标');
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
assert.equal(registration?.id, 'dsh-plugin-wallpaper-engine-seasonal');
const hooks = [];
const rowProbes = [];
let seasonalPanelRender;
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
  registerPanelSection: (_tab, _id, sec) => { seasonalPanelRender = sec.render; },
  registerExtensionModule: noop,
  registerLayerHooks: (id, h) => hooks.push({ id, h }),
  wallSidebarToggle: noop,
}));
assert.equal(hooks.length, 1);
assert.equal(hooks[0].id, 'seasonal');
assert.deepEqual(rowProbes, ['/seasonal-row-state']);
assert.equal(typeof seasonalPanelRender, 'function');

// 5. 验证 SeasonalSettingsCard 含实时场景预览、上下文堆料试看与双轮渲染 Hook 稳定性
{
  const mounted = new Map();
  let curStack = null;
  let curCursor = 0;
  const hookedReact = {
    Fragment: 'F',
    createElement(type, props, ...children) {
      if (typeof type === 'function') {
        const key = (props && props.key) || `${type.name || 'anon'}:${JSON.stringify(props || {})}`;
        return { __comp: type, props: { ...(props || {}), children }, __key: key };
      }
      return { type, props, children };
    },
    useRef: (init) => {
      const idx = curCursor++;
      if (!curStack.initialized) curStack.slots.push({ kind: 'useRef', val: { current: init } });
      else assert.equal(curStack.slots[idx].kind, 'useRef');
      return curStack.slots[idx].val;
    },
    useState: (init) => {
      const idx = curCursor++;
      if (!curStack.initialized) curStack.slots.push({ kind: 'useState', val: [typeof init === 'function' ? init() : init, noop] });
      else assert.equal(curStack.slots[idx].kind, 'useState');
      return curStack.slots[idx].val;
    },
    useEffect: (fn) => {
      const idx = curCursor++;
      if (!curStack.initialized) curStack.slots.push({ kind: 'useEffect', val: fn });
      else assert.equal(curStack.slots[idx].kind, 'useEffect');
    },
    useCallback: (fn) => {
      const idx = curCursor++;
      if (!curStack.initialized) curStack.slots.push({ kind: 'useCallback', val: fn });
      else assert.equal(curStack.slots[idx].kind, 'useCallback');
      return curStack.slots[idx].val;
    },
    useSyncExternalStore: (_sub, snap) => {
      const idx = curCursor++;
      if (!curStack.initialized) curStack.slots.push({ kind: 'useSyncExternalStore', val: snap() });
      else assert.equal(curStack.slots[idx].kind, 'useSyncExternalStore');
      return curStack.slots[idx].val;
    },
  };
  const renderedTexts = [];
  function renderTree(node, path = 'root') {
    if (typeof node === 'string' || typeof node === 'number') { renderedTexts.push(String(node)); return; }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach((c, i) => renderTree(c, `${path}[${i}]`)); return; }
    if (typeof node.__comp === 'function') {
      const slotKey = `${path}:${node.__key}`;
      let state = mounted.get(slotKey);
      if (!state) { state = { initialized: false, slots: [] }; mounted.set(slotKey, state); }
      curStack = state;
      curCursor = 0;
      const out = node.__comp(node.props);
      if (state.initialized) assert.equal(curCursor, state.slots.length, `${node.__comp.name} Hook 数量变化`);
      state.initialized = true;
      curStack = null;
      renderTree(out, slotKey);
      return;
    }
    if (node.children) renderTree(node.children, path);
  }
  let reg2;
  new Function('window', 'document', built)({
    __ModuleLoader__: { load(r) { reg2 = r; } },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  }, mockDoc);
  let cardFn;
  const hooks2 = [];
  reg2.factory(() => ({
    React: hookedReact,
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async () => ({ ok: true, data: {} }),
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: (_t, _i, s) => { cardFn = s.render; },
    registerExtensionModule: noop,
    registerLayerHooks: (id, h) => hooks2.push({ id, h }),
    wallSidebarToggle: noop,
  }));
  renderTree(cardFn({ surface: 'settings' }));
  renderTree(cardFn({ surface: 'settings' }));
  renderTree(cardFn({ surface: 'sidebar' }));
  renderTree(cardFn({ surface: 'sidebar' }));
  const joined = renderedTexts.join('|');
  assert.ok(joined.includes('季节与节日氛围') && joined.includes('上下文堆料试看') && joined.includes('模拟压缩抖落') && joined.includes('触发屋檐互动') && joined.includes('Happy') && joined.includes('New') && joined.includes('Year') && !joined.includes('元旦') && !joined.includes('刷新语录'),
    'SeasonalSettingsCard 必须渲染图一+图二重构区块与竖排正立新年快乐胶囊且不含元旦/刷新语录');
  assert.ok(!joined.includes('时区节气、自然堆积与中西节日彩蛋')
    && !joined.includes('自定义自动触发的中国传统与西方节日')
    && !joined.includes('随时在输入框顶檐体验四季与中西节日')
    && !joined.includes('Ctrl+Alt+S'),
    'SeasonalSettingsCard 使用新标题，不再显示已清理的分组/预览副标题与旧快捷键提示');
  hooks2[0].h.dispose();
}

// 5. 回归保护：强度开关已整体移除，旧 intensity 配置不再生效，始终渲染完整氛围与堆积
{
  const mounted5 = new Map();
  let curStack5 = null;
  let curCursor5 = 0;
  const hookedReact5 = {
    Fragment: 'F',
    createElement(type, props, ...children) {
      if (typeof type === 'function') {
        const key = (props && props.key) || `${type.name || 'anon'}:${JSON.stringify(props || {})}`;
        return { __comp: type, props: { ...(props || {}), children }, __key: key };
      }
      return { type, props, children };
    },
    useRef: (v) => { const idx = curCursor5++; if (!curStack5.initialized) curStack5.slots.push({ kind: 'useRef', val: { current: v } }); return curStack5.slots[idx].val; },
    useState: (v) => { const idx = curCursor5++; if (!curStack5.initialized) curStack5.slots.push({ kind: 'useState', val: [typeof v === 'function' ? v() : v, noop] }); return curStack5.slots[idx].val; },
    useEffect: noop,
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useSyncExternalStore: (_sub, snap) => { const idx = curCursor5++; if (!curStack5.initialized) curStack5.slots.push({ kind: 'useSyncExternalStore', val: snap() }); else curStack5.slots[idx].val = snap(); return curStack5.slots[idx].val; },
  };
  function render5(node, path = 'r5') {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, i) => render5(c, `${path}[${i}]`));
    if (typeof node.__comp === 'function') {
      const slotKey = `${path}:${node.__key}`;
      let st = mounted5.get(slotKey);
      if (!st) { st = { initialized: false, slots: [] }; mounted5.set(slotKey, st); }
      curStack5 = st;
      curCursor5 = 0;
      const out = node.__comp(node.props);
      st.initialized = true;
      curStack5 = null;
      return render5(out, slotKey);
    }
    if (node.children) return { ...node, children: render5(node.children, path) };
    return node;
  }
  const doc5 = {
    hidden: false,
    documentElement: { getAttribute: () => null, classList: { contains: () => true }, appendChild: noop },
    head: { appendChild: noop },
    body: { appendChild: noop },
    querySelector: (sel) => (String(sel) === '[data-composer-seat]' ? {
      querySelector: (s) => (String(s) === '[data-composer-card]' ? {
        isConnected: true, style: { position: 'relative' }, firstChild: null,
        insertBefore: noop, appendChild: noop, querySelector: () => null,
      } : null),
    } : null),
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, dataset: {}, setAttribute: noop, remove: noop, isConnected: true }),
    addEventListener: noop, removeEventListener: noop,
  };
  const sceneFiles = [
    'packages/seasonal/src/seasonal/i18n.js',
    'packages/seasonal/src/seasonal/utils.js',
    'packages/seasonal/src/seasonal/catalog-data.js',
    'packages/seasonal/src/seasonal/quotes-types.js',
    'packages/seasonal/src/seasonal/quotes-festival.js',
    'packages/seasonal/src/seasonal/quotes-term-a.js',
    'packages/seasonal/src/seasonal/quotes-term-b.js',
    'packages/seasonal/src/seasonal/quotes-resolver.js',
    'packages/seasonal/src/seasonal/calendar-engine.js',
    'packages/seasonal/src/seasonal/scene-bridge.js',
  ];
  const sceneSrc = sceneFiles.map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  const sceneApi = new Function('window', 'apiUrl', 'apiFetch',
    sceneSrc + '; return { refreshSeasonalClock, updateSeasonalAtmosphereConfig, getSeasonalBridgeState };'
  )({ addEventListener: noop, removeEventListener: noop, dispatchEvent: noop }, null, null);
  const day1 = sceneApi.refreshSeasonalClock(new Date('2026-12-16T04:00:00Z'));
  const day2 = sceneApi.refreshSeasonalClock(new Date('2026-12-17T04:00:00Z'));
  assert.equal(day1.snapshot.localDate.day, 16);
  assert.equal(day2.snapshot.localDate.day, 17, '跨午夜后 snapshot.localDate.day 必须实时推进');
  assert.notEqual(day2.snapshot.lunarDate.labelZh, day1.snapshot.lunarDate.labelZh, '跨午夜后 snapshot.lunarDate.labelZh 必须更新');

  // 设置卡与构建产物不得残留强度切换 UI；默认直接渲染完整氛围、堆积边框、环境粒子与屋檐道具
  let settingsRender5;
  let seasonalToggleCalls = 0;
  const win6 = {
    __ModuleLoader__: { load(r) { win6.__reg = r; } },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  };
  const renderedOverlays6 = [];
  new Function('window', 'document', built)(win6, doc5);
  const hooks6 = [];
  win6.__reg.factory(() => ({
    React: hookedReact5,
    ReactDOM: { render: noop, unmountComponentAtNode: noop },
    ReactDOMClient: { createRoot: () => ({ render: (node) => renderedOverlays6.push(node), unmount: noop }) },
    apiUrl: (p) => p,
    startRowPolling: () => noop,
    apiFetch: async (_url, opts) => (opts && opts.method === 'PUT')
      ? ({ ok: true, data: {} })
      : ({ ok: true, data: { config: { enabled: true, festivalScope: 'all', hemisphere: 'auto', previewOverride: null } } }),
    weLocaleId: () => 'zh',
    weOnLocaleChange: () => noop,
    switchRow: () => null,
    registerPanelSection: (_t, _i, sec) => { settingsRender5 = sec.render; },
    registerExtensionModule: noop,
    registerLayerHooks: (id, h) => hooks6.push({ id, h }),
    wallSidebarToggle: () => { seasonalToggleCalls += 1; },
  }));
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  const cardTree5 = render5(settingsRender5({ surface: 'settings' }));
  const cardJson5 = JSON.stringify(cardTree5);
  assert.ok(!/呈现强度|完整氛围与堆积|仅屋檐彩蛋/.test(cardJson5), '设置卡不得再提供已移除的呈现强度选项');
  assert.ok(!/呈现强度|效果强度|完整氛围与堆积|仅屋檐彩蛋/.test(built), '构建产物不得残留已移除的强度切换 UI 或文案');
  assert.ok(cardJson5.includes('festival:christmas') && cardJson5.includes('festival:mid-autumn') && cardJson5.includes('festival:new-year'),
    'festivalScope=all 的实时场景预览必须同时展示中西节日与竖排新年快乐');
  const findBtn5 = (node, label) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) { for (const child of node) { const hit = findBtn5(child, label); if (hit) return hit; } return null; }
    if (node.type === 'button' && JSON.stringify(node.children || []).includes(label)) return node;
    return node.children ? findBtn5(node.children, label) : null;
  };
  const pickScope5 = (tree, label) => {
    const btn = findBtn5(tree, label);
    assert.ok(btn, `设置卡必须存在节日范围选项：${label}`);
    btn.props.onClick();
    return render5(settingsRender5({ surface: 'settings' }));
  };
  const westernTree5 = pickScope5(cardTree5, '仅西方节日');
  const westernJson5 = JSON.stringify(westernTree5);
  assert.ok(westernJson5.includes('is-single-group') && westernJson5.includes('we-pmx-seasonal-universal-inner')
    && westernJson5.includes('festival:christmas') && westernJson5.includes('festival:new-year')
    && !westernJson5.includes('festival:mid-autumn') && !westernJson5.includes('中国传统节日'),
    '切到 western 后实时预览只保留四季、西方节日与新年快乐，并保留可自适应高度的竖排胶囊内容层');
  const chineseTree5 = pickScope5(westernTree5, '仅中国传统');
  const chineseJson5 = JSON.stringify(chineseTree5);
  assert.ok(chineseJson5.includes('is-single-group') && chineseJson5.includes('festival:mid-autumn') && chineseJson5.includes('festival:new-year')
    && !chineseJson5.includes('festival:christmas') && !chineseJson5.includes('西方经典节日'),
    '切到 chinese 后实时预览只保留四季、中国传统节日与新年快乐');
  const offTree5 = pickScope5(chineseTree5, '关闭');
  const offJson5 = JSON.stringify(offTree5);
  assert.ok(!offJson5.includes('we-pmx-seasonal-festivals-row') && !offJson5.includes('we-pmx-seasonal-universal-capsule')
    && !offJson5.includes('"data-pmx-seasonal-preview":"festival:') && offJson5.includes('season:winter'),
    '切到 off 后实时预览完全不展示节日，只保留四季常态');
  const restoredTree5 = pickScope5(offTree5, '中西双开');
  assert.ok(JSON.stringify(restoredTree5).includes('festival:christmas') && JSON.stringify(restoredTree5).includes('festival:mid-autumn'),
    '范围切回 all 后中西节日预览全部恢复');
  hooks6[0].h.sync();
  const overlayNodes = renderedOverlays6.map((n) => render5(n));
  const overlayTrees = overlayNodes.map((n) => JSON.stringify(n));
  const combinedOverlay = overlayTrees.join('');
  assert.ok(combinedOverlay.includes('data-pmx-composer-seasonal-roof') && combinedOverlay.includes('data-pmx-composer-rim-glass'),
    '完整氛围与堆积必须默认渲染屋檐堆积与 rim-glass 边框层');
  assert.ok(combinedOverlay.includes('data-pmx-seasonal-prop-button'),
    '完整氛围下仍必须渲染屋檐互动道具按钮');
  assert.ok(combinedOverlay.includes('data-pmx-ambient-canvas'), '完整氛围下必须渲染环境粒子画布');
  {
    // 屋檐摆件：左键双击（或键盘 Enter/Space、辅助技术合成 click）才呼出侧栏；
    // 指针单击不激活，非左键双击忽略。
    const propButtons = [];
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (node.type === 'button' && node.props && node.props['data-pmx-seasonal-prop-button']) propButtons.push(node);
      if (Array.isArray(node.children)) node.children.forEach(walk);
    })(overlayNodes);
    assert.ok(propButtons.length > 0, '屋檐摆件按钮必须能从真实 overlay 渲染树定位');
    const btn = propButtons[0];
    assert.equal(typeof btn.props.onClick, 'function', '屋檐摆件必须保留辅助技术可用的 click 通路');
    btn.props.onClick({ detail: 1 });
    btn.props.onClick({ detail: 2 });
    assert.equal(seasonalToggleCalls, 0, '指针单击（包括双击自带的两次 click）不得触发');
    btn.props.onClick({ detail: 0 });
    assert.equal(seasonalToggleCalls, 1, '辅助技术/程序化的 detail=0 click 必须能呼出一次侧栏');
    assert.equal(typeof btn.props.onDoubleClick, 'function', '屋檐摆件必须使用 onDoubleClick');
    btn.props.onDoubleClick({ button: 2 });
    assert.equal(seasonalToggleCalls, 1, '非左键双击不得呼出侧栏');
    btn.props.onDoubleClick({ button: 0 });
    assert.equal(seasonalToggleCalls, 2, '左键双击必须呼出一次侧栏');
    assert.ok(JSON.stringify(btn.props.title || '').includes('双击切换壁纸侧边栏'), 'tooltip 应说明改为双击');
    btn.props.onKeyDown({ key: 'Enter', preventDefault() {} });
    assert.equal(seasonalToggleCalls, 3, '键盘 Enter 保留可访问入口');
    btn.props.onKeyDown({ key: ' ', preventDefault() {} });
    assert.equal(seasonalToggleCalls, 4, '键盘 Space 保留可访问入口');
  }
  const cleanedLegacy = sceneApi.updateSeasonalAtmosphereConfig({ enabled: true, intensity: 'props-only', festivalScope: 'all', hemisphere: 'north', previewOverride: null });
  assert.equal(Object.prototype.hasOwnProperty.call(cleanedLegacy.config, 'intensity'), false,
    '旧 intensity 字段不得保留在规范化后的季节配置中');
  hooks6[0].h.dispose();

  // 回归保护：seasonal CSS 不得覆盖 [data-composer-card] 内 position:absolute 子节点（如 [data-composer-overlay]）的定位，防止撑出额外 flex gap 顶高输入框
  const seasonalCss = readFileSync(new URL('../packages/seasonal/src/seasonal/css.js', import.meta.url), 'utf8');
  const cardChildRule = seasonalCss.match(/\[data-composer-card\]:has\([^)]*data-pmx-seasonal-frame-host="1"\]\)\s*>\s*:not[^}]*\}/);
  assert.ok(cardChildRule, '必须保留 [data-composer-card] 子节点层叠规则');
  assert.ok(!/position\s*:\s*relative/.test(cardChildRule[0]) && cardChildRule[0].includes(':not([data-composer-overlay])'),
    'seasonal 规则不得强制设置 position: relative 或命中 [data-composer-overlay]，避免将 height:0 绝对定位锚点拉入 flex 流撑高对话框');
  const festivalRowRule = (seasonalCss.match(/\.we-pmx-seasonal-festivals-row\s*\{[^}]*\}/) || [''])[0];
  const universalRule = (seasonalCss.match(/\.we-pmx-seasonal-universal-capsule\s*\{[^}]*\}/) || [''])[0];
  assert.ok(festivalRowRule.includes('position: relative') && festivalRowRule.includes('align-items: stretch') && festivalRowRule.includes('padding-right: calc(var(--pmx-universal-width)'),
    '节日行必须只由左侧节日集合决定高度，并为绝对定位的新年胶囊预留右侧轨道');
  assert.ok(universalRule.includes('position: absolute') && universalRule.includes('top: 0') && universalRule.includes('bottom: 0') && universalRule.includes('container-type: size'),
    '新年胶囊必须通过绝对定位 inset 纵向跟随左侧节日集合高度，不能凭自身内容或等分高度撑大行');
  assert.ok(seasonalCss.includes('.we-pmx-seasonal-universal-inner') && seasonalCss.includes('@container (max-height: 128px)') && seasonalCss.includes('@container (max-height: 82px)'),
    '胶囊内容必须按可用高度自适应压缩，兼容数量更少的分组与后续新增节日');
}

hooks[0].h.dispose();
assert.deepEqual(rowProbes, [], '季节子包卸载后停止行探测');

console.log('PASS seasonal 子包 134 WebP 资产 / 宿主路由与持久化 / 构建产物注册及零残留通过');
