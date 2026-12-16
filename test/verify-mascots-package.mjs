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
assert.ok(!cssSrc.includes('.we-pmx-mascot-menu'), 'mascots css 不得再保留已移除的右键快捷菜单样式');
const harnessSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/harness.js', import.meta.url), 'utf8');
assert.ok(harnessSrc.includes('function MascotBrandLogo('), 'harness.js 必须包含 12 家官方品牌矢量 SVG 组件');
const settingsCardSrc = readFileSync(new URL('../packages/composer-mascots/src/mascots/settings-card.js', import.meta.url), 'utf8');
assert.ok(settingsCardSrc.includes('MascotBrandLogo') && settingsCardSrc.includes('data-composer-mascot-picker-grid'), 'settings-card 必须渲染品牌图标胶囊网格');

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
let panelRender;
registration.factory(() => ({
  React: { createElement: () => ({}), Fragment: 'F', useState: (v) => [typeof v === 'function' ? v() : v, noop], useEffect: noop, useRef: (v) => ({ current: v }), useCallback: (fn) => fn },
  ReactDOM: { render: noop, unmountComponentAtNode: noop },
  ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
  apiUrl: (p) => p,
  apiFetch: async () => ({ ok: true, data: {} }),
  weLocaleId: () => 'zh',
  weOnLocaleChange: () => noop,
  switchRow: () => null,
  registerPanelSection: (_tab, _id, sec) => { panelRender = sec.render; },
  registerExtensionModule: noop,
  registerLayerHooks: (id, h) => hooks.push({ id, h }),
  wallSidebarToggle: noop,
  ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
}));
assert.equal(hooks.length, 1);
assert.equal(hooks[0].id, 'composer-mascots');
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
    ABOUT_REPO_URL: 'https://github.com/elysia395/dsh-wallpaper-engine',
  }));
  // 等待异步 manifest/config 拉取落入 store，再连续两次渲染 MascotsSettingsCard + 全部 12 品牌 MascotBrandLogo
  await new Promise((r) => { setTimeout(r, 20); });
  renderTree(cardRender());
  renderTree(cardRender());
  assert.ok(mounted.size >= 13, `应当挂载 MascotsSettingsCard 与全部 12 个 MascotBrandLogo，实测 ${mounted.size}`);
  hooks2[0].h.dispose();
}

hooks[0].h.dispose();

console.log('PASS composer-mascots 24 PNG 资产 / 宿主默认开启路由 / 构建产物注册及零残留通过');
