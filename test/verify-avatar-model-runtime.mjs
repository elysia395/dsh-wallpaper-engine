/**
 * verify-avatar-model-runtime.mjs — 模型头像的宿主目录与当前模型观测的行为回归。
 *
 * 已检查 verify-avatar-model 与 verify-inventory-index：前者检查设置和头像回收，后者检查
 * 壁纸扫描缓存，都没有覆盖异步模型目录和菜单/侧栏标签竞争。本文件跑真实目录函数、真实
 * 清单构建器与模型键模块；候选菜单、右侧会话和失败供应商都是负对照。
 *
 * 夹具只在本测试创建的 .test-cache/avatar-model-runtime-* 目录内落盘，不读取宿主配置或会话。
 * 运行：node test/verify-avatar-model-runtime.mjs
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createInventoryBuilder } from '../lib/inventory.js';
import { registerInventoryRoutes } from '../packages/media-bridge/lib/routes/inventory.js';
import { createCheck } from './tools/assert-harness.mjs';
import { functionBodyOf } from './tools/js-text.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { check, stats } = createCheck();

// 真实目录函数留在会话工厂中；仅提取该函数，用可控服务替代整个宿主启动。
const sessionSource = readFileSync(join(root, 'lib/kernel/host-session.js'), 'utf8');
const catalogBody = functionBodyOf(sessionSource, 'function readModelCatalogNow()');
check('目录函数可定位，不能以空判据代替运行', catalogBody !== null);
if (!catalogBody) throw new Error('无法定位 readModelCatalogNow');
const readCatalog = new Function('ctx', 'return (async () => ' + catalogBody + ')();');
const modelA = { id: 'chat-a', name: '模型甲' };
const modelB = { id: 'vendor/chat-b', name: '模型乙' };
const ctx = {
  get: () => ({
    listProviders: () => [{ id: 'first' }, { id: 'failed' }, { id: 'second' }],
    listModels: (provider) => provider === 'first'
      ? Promise.resolve([modelA, modelA, null])
      : provider === 'failed' ? Promise.reject(new Error('供应商不可用')) : [modelB],
  }),
};
const catalog = await readCatalog(ctx);
check('异步模型目录等待 Promise，并保留供应商和完整模型 ID',
  catalog.length === 2 && catalog[0].provider === 'first' && catalog[0].id === 'chat-a'
  && catalog[1].provider === 'second' && catalog[1].id === 'vendor/chat-b');
check('负对照：一个供应商拒绝不清空其它供应商，重复和坏条目被丢弃',
  !catalog.some((m) => m.provider === 'failed') && catalog.filter((m) => m.id === 'chat-a').length === 1);
check('负对照：服务缺席时安全返回空目录', (await readCatalog({ get: () => undefined })).length === 0);

const configuredCatalog = await readCatalog({
  get(name) {
    if (name === 'settings') {
      return {
        describe: () => [{
          ns: 'llm-pi-ai',
          value: { providers: {
            magpie: { models: [{ id: 'configured-only', name: '配置模型' }, { id: 'chat-a', name: '配置重名' }] },
            google: { models: [{ id: 'gemini-configured', name: 'Gemini 配置模型' }] },
          } },
        }],
      };
    }
    if (name === 'llm') {
      return {
        listProviders: () => [{ id: 'magpie' }],
        listModels: () => Promise.reject(new Error('缺少凭据')),
      };
    }
    return undefined;
  },
});
check('凭据不可用时仍从 llm-pi-ai 设置列出全部已配置模型，并与运行目录去重',
  configuredCatalog.length === 3
  && configuredCatalog.some((m) => m.provider === 'magpie' && m.id === 'configured-only' && m.name === '配置模型')
  && configuredCatalog.some((m) => m.provider === 'magpie' && m.id === 'chat-a')
  && configuredCatalog.some((m) => m.provider === 'google' && m.id === 'gemini-configured'));

const clientSource = readFileSync(join(root, 'src', 'client.js'), 'utf8');
check('客户端目录优先接入 DSH 0.4 的 remote.models.catalog，并保留旧 session.modelCatalog 回退',
  clientSource.includes('models.catalog()') && clientSource.includes('session.modelCatalog')
  && clientSource.includes('flattenModelCatalog')
  && clientSource.includes('mergeModelCatalogRows(data.models, officialModels)'));
const configureBody = functionBodyOf(clientSource, 'function configureModelCatalogReader(ctx)');
const makeCatalogReader = new Function('ctx',
  'let modelCatalogReader = null; let modelCatalogCache = null; let modelCatalogInFlight = null;'
  + ' let modelCatalogReaderGeneration = 0;\nfunction configureModelCatalogReader(ctx) ' + configureBody
  + '\nconfigureModelCatalogReader(ctx); return modelCatalogReader;');
const modernCalls = [];
const modernReader = makeCatalogReader({ remote: {
  models: { catalog: () => { modernCalls.push('models'); return Promise.resolve({ ok: true, value: { groups: [] } }); } },
  session: { modelCatalog: () => { modernCalls.push('session'); return Promise.resolve({ ok: true, value: { groups: [] } }); } },
} });
const modernValue = modernReader && await modernReader();
check('DSH 0.4 的 remote.models.catalog 被选中，且不会调用旧的 session.modelCatalog',
  modernCalls.join('|') === 'models' && Boolean(modernValue) && Array.isArray(modernValue.groups),
  modernCalls.join(','));
const legacyCalls = [];
const legacyReader = makeCatalogReader({ remote: { session: {
  modelCatalog: () => { legacyCalls.push('session'); return Promise.resolve({ ok: true, value: { groups: [] } }); },
} } });
await legacyReader();
check('旧宿主仅有 session.modelCatalog 时回退可用；两者都没有时不建读取器',
  legacyCalls.join('|') === 'session' && makeCatalogReader({ remote: {} }) === null);
const loadBody = functionBodyOf(clientSource, 'function loadInventory(opts)');
check('加载壁纸不等待远程模型服务', Boolean(loadBody) && !loadBody.includes('readClientModelCatalog('));
const pickerSource = readFileSync(join(root, 'src', 'client', 'picker-component.js'), 'utf8');
const gate = functionBodyOf(pickerSource, 'function shouldLoadAvatarModels(activeTab, sel, components)');
check('模型目录由头像设置区按需加载', Boolean(gate));
if (gate) {
  const visible = new Function('activeTab', 'sel', 'components', 'weComponentVisible', gate);
  const on = { avatarEnabled: true, avatarModelEnabled: true };
  const active = (components, name) => name === 'mascot-avatar' && components[name] === 'started';
  const started = { 'mascot-avatar': 'started' };
  check('只有扩展页、两个头像开关和头像组件都启用才需要目录',
    visible('extensions', on, started, active) && !visible('wallpaper', on, started, active)
    && !visible('extensions', { ...on, avatarEnabled: false }, started, active)
    && !visible('extensions', { ...on, avatarModelEnabled: false }, started, active)
    && !visible('extensions', on, {}, active));
}
const watchBody = functionBodyOf(clientSource, 'function watchAvatarModelOptions(publish)');
check('配置页有独立的模型目录读取逻辑', Boolean(watchBody));
if (watchBody) {
  const mergeBody = functionBodyOf(clientSource, 'function mergeModelCatalogRows(...lists)');
  const watch = new Function('publish', 'apiJson', 'readClientModelCatalog', 'INVENTORY_URL',
    'function mergeModelCatalogRows(...lists) ' + mergeBody + '\n' + watchBody);
  const slow = Promise.withResolvers();
  const received = [];
  let requested, signal;
  const stop = watch((rows) => received.push(rows), (path, opts) => {
    requested = path;
    signal = opts.signal;
    return slow.promise;
  }, async () => [catalog[0]], '/wallpaper-engine/inventory');
  await nextTurn();
  check('宿主目录未就绪时先显示官方目录，不重新下载壁纸清单',
    requested === '/wallpaper-engine/inventory?only=models' && received.at(-1)?.[0]?.key === 'first/chat-a');
  slow.resolve({ ok: true, data: { models: catalog } });
  await nextTurn();
  check('宿主目录到达后按模型去重并保留模型标识内的斜杠',
    received.at(-1)?.map((item) => item.key).join() === 'first/chat-a,second/vendor/chat-b');
  stop();
  const later = Promise.withResolvers();
  const closed = [];
  const dispose = watch((rows) => closed.push(rows), () => later.promise, async () => catalog, '/inventory');
  dispose();
  later.resolve({ ok: true, data: { models: catalog } });
  await nextTurn();
  check('离开配置页取消请求，迟到的两路结果均不更新已卸载页面', signal?.aborted && !closed.length);
}

const workRoot = resolve(root, '.test-cache');
mkdirSync(workRoot, { recursive: true });
const isolated = mkdtempSync(join(workRoot, 'avatar-model-runtime-'));
if (!resolve(isolated).startsWith(workRoot + sep)) throw new Error('夹具目标越界');
function builder(readModelCatalog, onLocate = () => {}) {
  return createInventoryBuilder({
    log: { info() {}, warn() {}, error() {} }, BASE: '/wallpaper-engine',
    tokenFor: () => '', mediaOriginApi: { ensureSceneMediaOrigin: async () => '' },
    warmFaststart: async () => {}, locateWallpaperEngineP: async () => { onLocate(); return null; },
    owningLibrariesP: async () => [], enumerateWallpapersAsync: async () => [],
    scanSignatureP: async () => null, wallpaperMachineRootsP: async () => [],
    pathKey: String, listCustomFrameIds: () => new Set(),
    ensureUploadDir: () => isolated, readUploadMeta: () => ({}), enumerateUploadsP: async () => [],
    readPlaylistsP: async () => [], readFoldersP: async () => [], foldersWithIds: () => [],
    weAssetsAvailable: () => false, getUploadDir: () => isolated, getWeAssetsDir: () => '',
    getWeAssetsSource: () => null, adoptWeAssetsDir() {}, cacheBaseDir: () => isolated,
    readModelCatalog,
  });
}
try {
  let reads = 0, scans = 0, route;
  const build = builder(async () => { reads++; return catalog; }, () => { scans++; });
  registerInventoryRoutes({ register: (entry) => { route = entry; } }, {
    base: '/wallpaper-engine', disposers: [], mediaOriginApi: { observeAdapter() {} }, buildInventory: build,
  });
  async function request(query) {
    let body;
    await route.handler({ method: 'GET', url: route.path + query, headers: {} }, {
      setHeader() {}, end(value) { body = value; },
    });
    return JSON.parse(String(body));
  }
  const payload = await request('?only=models');
  check('真实清单载荷等待目录完成，JSON 中是模型数组而非 Promise 空对象',
    Array.isArray(payload.models) && JSON.parse(JSON.stringify(payload)).models[1].id === 'vendor/chat-b');
  check('只查模型目录时不定位壁纸库，响应只含模型',
    reads === 1 && scans === 0 && Object.keys(payload).join() === 'models');
  const ordinary = await request('');
  const wallScans = scans;
  const again = await request('?only=models');
  check('模型目录与壁纸缓存相互独立，普通清单不调用模型服务',
    reads === 2 && wallScans > 0 && scans === wallScans && Array.isArray(ordinary.wallpapers) && !ordinary.models?.length
    && again.models?.length === catalog.length, '模型读取=' + reads + ' 壁纸定位=' + scans);
  let coldReads = 0;
  const cold = builder(async () => { coldReads++; throw new Error('目录失败'); });
  const wallpapers = await cold();
  check('冷启动加载壁纸不读取模型', coldReads === 0 && Array.isArray(wallpapers.wallpapers));
  const rejected = await cold({ only: 'models' });
  check('负对照：目录异常不破坏壁纸清单',
    coldReads === 1 && Array.isArray(rejected.models) && rejected.models.length === 0 && await cold() === wallpapers);
  const absent = await builder(undefined)({ only: 'models' });
  check('负对照：旧宿主未提供目录仍能返回清单', Array.isArray(absent.models) && absent.models.length === 0);
} finally {
  rmSync(isolated, { recursive: true, force: true });
}

// 假 DOM 只替代宿主给出的树位置，键选择和观察者过滤均运行真实模块。
function label(provider, model, { main = false, composer = false, menu = false, sidebar = false, hidden = false } = {}) {
  let currentProvider = provider;
  let currentModel = model;
  return {
    nodeType: 1,
    getAttribute: (name) => name === 'data-provider-id' ? currentProvider : name === 'data-model-id' ? currentModel : null,
    matches: (selector) => selector.includes('data-provider-id') && Boolean(currentProvider && currentModel),
    querySelector: () => null,
    clearIdentity: () => { currentProvider = ''; currentModel = ''; },
    closest: (selector) => {
      if (selector.includes('[hidden]')) return hidden || menu || sidebar ? {} : null;
      if (selector === 'button[aria-haspopup="menu"]') return menu ? null : {};
      if (selector === '[data-slot="main.conversation"]') return main ? {} : null;
      if (selector === '[data-composer-seat]') return composer ? {} : null;
      return null;
    },
  };
}
const saved = { document: globalThis.document, MutationObserver: globalThis.MutationObserver };
let nodes = [];
let queries = 0;
let observer;
globalThis.document = { body: {}, querySelectorAll: () => { queries++; return nodes; } };
globalThis.MutationObserver = class {
  constructor(callback) { this.callback = callback; this.disconnected = false; observer = this; }
  observe() {}
  disconnect() { this.disconnected = true; }
};
try {
  const keyMod = await import('../src/core/model-key.js?avatar-model-runtime');
  const current = label('first', 'chat-a', { main: true, composer: true });
  const candidate = label('menu', 'candidate', { menu: true });
  const right = label('sidebar', 'other', { composer: true, sidebar: true });
  const invisible = label('hidden', 'other', { composer: true, hidden: true });
  nodes = [candidate, right, invisible, current];
  check('当前主模型取触发器，候选菜单、右侧会话和隐藏副本均不抢占', keyMod.resolveModelKey() === 'first/chat-a');
  nodes = [candidate, right];
  check('负对照：设置面板卸载主输入区后不把侧栏或菜单当成新模型', keyMod.resolveModelKey() === 'first/chat-a');
  nodes = [label('second', 'vendor/chat-b', { main: true, composer: true })];
  check('切模型后返回新键，模型自身的斜杠原样保留', keyMod.resolveModelKey() === 'second/vendor/chat-b');
  nodes.push(label('conflict', 'other', { main: true, composer: true }));
  check('负对照：两个主区标签矛盾时不按 DOM 顺序猜测', keyMod.resolveModelKey() === 'second/vendor/chat-b');
  nodes = [label('legacy', 'chat', { composer: true })];
  check('缺少主槽属性的旧宿主仍可读取输入区触发器', keyMod.resolveModelKey() === 'legacy/chat');

  const notifications = [];
  const unsubscribe = keyMod.subscribeModelKey((key) => notifications.push(key));
  const beforeText = queries;
  observer.callback([{ type: 'childList', addedNodes: [{ nodeType: 3 }], removedNodes: [] }]);
  check('负对照：流式正文文本变化不重新查询模型', queries === beforeText && notifications.length === 0);
  const nextLabel = label('changed', 'chat', { main: true, composer: true });
  nodes = [nextLabel];
  observer.callback([{ type: 'attributes', target: nextLabel }]);
  observer.callback([{ type: 'attributes', target: nextLabel }]);
  check('模型变化通知一次，相同键重复 DOM 变动不重复刷新头像', notifications.length === 1 && notifications[0] === 'changed/chat');
  const clearedLabel = label('changed', 'chat', { main: true, composer: true });
  nodes = [clearedLabel];
  keyMod.resolveModelKey();
  clearedLabel.clearIdentity();
  observer.callback([{ type: 'attributes', target: clearedLabel, attributeName: 'data-model-id' }]);
  check('输入区仍在但模型标识被清空时丢弃旧键，头像回到全局默认',
    notifications.length === 2 && notifications[1] === '' && keyMod.resolveModelKey() === '');
  unsubscribe();
  check('卸载订阅后断开模型观察者', observer.disconnected === true);
} finally {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
}

if (stats.failed) throw new Error('模型头像运行时回归失败：' + stats.failed);
console.log('\nALL AVATAR MODEL RUNTIME CHECKS PASSED (' + stats.passed + ')');
