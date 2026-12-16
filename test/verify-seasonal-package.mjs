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
    festivalScope: 'chinese',
    hemisphere: 'south',
    previewOverride: 'festival:mid-autumn',
  }));
  assert.equal(cfgPut.status, 200);
  assert.equal(existsSync(join(dataDir, 'seasonal-config.json')), true);

  const cfgGet = await callRoute('GET', '/wallpaper-engine/seasonal/config');
  assert.equal(cfgGet.status, 200);
  assert.equal(JSON.parse(cfgGet.body.toString('utf8')).config.previewOverride, 'festival:mid-autumn');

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

// 4. 验证构建产物注册到 __ModuleLoader__ 且无残留 petLink 引用
const built = readFileSync(new URL('../packages/seasonal/lib/client.seasonal.js', import.meta.url), 'utf8');
assert.ok(!built.includes('petLink'), 'seasonal 产物不得引用已移除的 petLink');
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
registration.factory(() => ({
  React: { createElement: () => ({}), Fragment: 'F', useState: (v) => [typeof v === 'function' ? v() : v, noop], useEffect: noop, useRef: (v) => ({ current: v }), useCallback: (fn) => fn },
  ReactDOM: { render: noop, unmountComponentAtNode: noop },
  ReactDOMClient: { createRoot: () => ({ render: noop, unmount: noop }) },
  apiUrl: (p) => p,
  apiFetch: async () => ({ ok: true, data: {} }),
  weLocaleId: () => 'zh',
  weOnLocaleChange: () => noop,
  switchRow: () => null,
  registerPanelSection: noop,
  registerExtensionModule: noop,
  registerLayerHooks: (id, h) => hooks.push({ id, h }),
}));
assert.equal(hooks.length, 1);
assert.equal(hooks[0].id, 'seasonal');
hooks[0].h.dispose();

console.log('PASS seasonal 子包 134 WebP 资产 / 宿主路由与持久化 / 构建产物注册及零残留通过');
