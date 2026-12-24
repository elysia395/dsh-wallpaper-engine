/**
 * verify-avatar-model-runtime.mjs — 模型头像的宿主目录的行为回归。
 *
 * 已检查 verify-avatar-model 与 verify-inventory-index：前者检查设置和头像回收，后者检查
 * 壁纸扫描缓存，都没有覆盖异步模型目录。本文件跑真实目录函数、真实
 * 清单构建器与路由，覆盖失败供应商和清单缓存。
 *
 * 夹具只在本测试创建的 .test-cache/avatar-model-runtime-* 目录内落盘，不读取宿主配置或会话。
 * 运行：node test/verify-avatar-model-runtime.mjs
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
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

if (stats.failed) throw new Error('模型头像运行时回归失败：' + stats.failed);
console.log('\nALL AVATAR MODEL RUNTIME CHECKS PASSED (' + stats.passed + ')');
