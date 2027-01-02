/**
 * verify-inventory-index.mjs — 「清单扫描索引」（#158）的自检。
 *
 * 为什么独立成一个文件：#158 的冷 TTFB（大库 1.9 s）不该靠"再快一点的扫描"解决，而该靠
 * **不扫**。`lib/inventory.js` 因此多了一条磁盘索引（签名 → 扫描原料 + 逐条目探测记忆），
 * 但这条链有三处会**静默退化**成"看起来还在、其实每次都全扫"，只有端到端数 I/O 次数才判得动：
 *   ① 签名命中却仍在探测（记忆表没被复用）；
 *   ② 库里新增一张壁纸却把整个库重探一遍（探测记忆没跨扫描延续）；
 *   ③ 索引把**载荷**存下来回放（token 是进程内的 `mediaMap` 产物 ⇒ 重启后每个 URL 都 404）。
 *
 * 判据用**计数桩**驱动真 `createInventoryBuilder`（不真扫盘：`enumerateWallpapersAsync` 与
 * `scanSignatureP` 都是可控桩），于是"探测了几次"是可数的整数，而不是凭感觉的"应该挺快"。
 * 每个 case 都**新建一个 builder**（等价于宿主重启）：`INVENTORY_TTL_MS` 的内存缓存在工厂
 * 闭包里，新工厂就是新缓存 —— 不必 sleep 3 秒。
 *
 * ⚠️ 一条与设计文档的偏离：审计里"② 请求在**强制重扫完成前**就能应答"这一条**不成立**，
 * 且是有意为之 —— 签名对不上等于**库本身变了**（换 Steam 根 / 增删项目目录），那时回旧
 * 载荷就是把上一个库的清单端给用户。实测踩过：`test/verify-we-install-probe.mjs` 的四个
 * 夹具共用一个 cacheDir，B6/B8 立刻红。所以"不等待"只发生在**签名命中**时（一格 fs 都不发），
 * 签名对不上与冷启动都等这一次重扫。
 *
 * 隔离：索引只写本文件自己的 `.test-cache/inventory-index/cache`。
 *
 * Usage:  node test/verify-inventory-index.mjs
 */

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createInventoryBuilder, readIndexSceneSourceCount } from '../lib/inventory.js';
import { mediaSizeOf } from '../lib/media/media-size.js';
import { registerInventoryRoutes } from '../packages/media-bridge/lib/routes/inventory.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ISO = join(root, '.test-cache', 'inventory-index');
const CACHE = join(ISO, 'cache');
const WE = join(ISO, 'we');
const UPLOADS = join(ISO, 'uploads');

rmSync(ISO, { recursive: true, force: true });
mkdirSync(CACHE, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? ' — ' + detail : ''));
}
function section(title) { console.log('\n' + title); }

// ── 计数桩：探测次数是可数整数 ─────────────────────────────────────────────
const INDEX_FILE = join(CACHE, 'inventory-index.json');
const readIndex = () => {
  try { return JSON.parse(readFileSync(INDEX_FILE, 'utf8')); } catch { return null; }
};
let probes = { exists: 0, stat: 0, statPaths: [], media: 0, mediaPaths: [], enumerate: 0, signature: 0, locate: 0, owning: 0, signatureArgs: [] };
const resetIoCalls = () => { probes = { exists: 0, stat: 0, statPaths: [], media: 0, mediaPaths: [], enumerate: 0, signature: 0, locate: 0, owning: 0, signatureArgs: [] }; };
/** 下一次 mediaSizeOf 若命中该路径就返回 null（模拟瞬态探测失败）；用完即清。 */
let mediaFailOnceAbs = null;

const installDir = join(WE, 'wallpaper_engine');
/** 最小可解析 MP4：ftyp + moov > trak > tkhd（宽高 16.16 定点，零矩阵）。空文件会让
 *  mediaSizeOf 一直返回 null，按 v5「失败不落盘、下次重扫重试」的语义每次重扫都会重探，
 *  旧用例「只有变了的条目才重算」就测不到 probe 复用 —— 所以给视频夹具一个真实可解析的头。 */
function tinyMp4(width, height) {
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(84, 0);
  tkhd.write('tkhd', 4, 'latin1');
  tkhd.writeUInt32BE((width << 16) >>> 0, 84 - 8);
  tkhd.writeUInt32BE((height << 16) >>> 0, 84 - 4);
  const trak = Buffer.alloc(8 + 84);
  trak.writeUInt32BE(8 + 84, 0);
  trak.write('trak', 4, 'latin1');
  tkhd.copy(trak, 8);
  const moov = Buffer.alloc(8 + trak.length);
  moov.writeUInt32BE(8 + trak.length, 0);
  moov.write('moov', 4, 'latin1');
  trak.copy(moov, 8);
  const ftyp = Buffer.alloc(16);
  ftyp.writeUInt32BE(16, 0);
  ftyp.write('ftyp', 4, 'latin1');
  ftyp.write('isom', 8, 'latin1');
  return Buffer.concat([ftyp, moov]);
}
/** 一个 video 项目：主文件 + 预览图（video 类型没有 scene 分支，I/O 次数最好数）。 */
function makeProject(id) {
  const dir = join(installDir, 'projects', 'defaultprojects', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'project.json'), '{}');
  writeFileSync(join(dir, 'a.mp4'), tinyMp4(640, 360));
  writeFileSync(join(dir, 'preview.jpg'), '');
  return {
    id, title: id, type: 'video', contentrating: 'Everyone', schemeColor: null,
    fileAbs: join(dir, 'a.mp4'), previewAbs: join(dir, 'preview.jpg'), dirAbs: dir,
  };
}
let entries = [];
let sig = 'sig-1';
/** scene.pkg 的桩体积：scenePkgBytes 由它给出（一次 stat 同时拿 mtime + size）。 */
const SCENE_PKG_BYTES = 123456789;
/** 一个 scene 项目：主文件是 scene.pkg（走 scene 分支，会发 stat）。 */
function makeSceneProject(id) {
  const dir = join(installDir, 'projects', 'defaultprojects', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'project.json'), '{}');
  writeFileSync(join(dir, 'scene.pkg'), '');
  writeFileSync(join(dir, 'preview.jpg'), '');
  return {
    id, title: id, type: 'scene', contentrating: 'Everyone', schemeColor: null,
    fileAbs: join(dir, 'scene.pkg'), previewAbs: join(dir, 'preview.jpg'), dirAbs: dir,
  };
}
/** 桩里的目录 mtime 表：**只有这里改过**的条目才该被重探。 */
const dirMtime = new Map();

function makeBuilder(overrides = {}) {
  return createInventoryBuilder({
    log: { info() {}, warn() {}, error() {} },
    BASE: '/wallpaper-engine',
    tokenFor: (abs) => 'tok-' + String(abs).split('/').pop(),
    mediaOriginApi: { mediaOriginBase: async () => 'https://media.example', ensureSceneMediaOrigin: async () => '' },
    warmFaststart: async () => {},
    locateWallpaperEngineP: async () => { probes.locate += 1; return installDir; },
    owningLibrariesP: async () => { probes.owning += 1; return []; },
    enumerateWallpapersAsync: async () => { probes.enumerate += 1; return entries; },
    scanSignatureP: async (id, libs) => { probes.signature += 1; probes.signatureArgs.push([id, Array.isArray(libs) ? [...libs] : libs]); return sig; },
    wallpaperMachineRootsP: async () => [],
    pathKey: (p) => String(p).toLowerCase(),
    listCustomFrameIds: () => new Set(),
    pathExistsP: async (p) => { probes.exists += 1; return existsSync(p); },
    mtimeOrNullP: async (p) => {
      probes.stat += 1;
      probes.statPaths.push(String(p));
      if (dirMtime.has(p)) return dirMtime.get(p);
      return existsSync(p) ? 1 : null;
    },
    // scene 探测走这一条（一次 stat 同时给 mtime + size）；与 mtimeOrNullP 一样记进
    // probes.stat，这样「每张 scene 只发一次 stat」就能被数出来。
    statOrNullP: async (p) => {
      probes.stat += 1;
      probes.statPaths.push(String(p));
      if (!existsSync(p)) return null;
      // scene.pkg 仍用桩体积（scenePkgBytes 判据需要固定值）；媒体文件用真实 stat——
      // 尺寸/mtime 变化失效的判据靠它（否则覆盖文件后指纹永远不变，回归测不出来）。
      if (String(p).endsWith('scene.pkg')) {
        return { mtimeMs: dirMtime.has(p) ? dirMtime.get(p) : 1, size: SCENE_PKG_BYTES };
      }
      return statSync(p);
    },
    // 默认实现包一层计数：媒体尺寸探测是 #532 S3-3 要消除的逐项 I/O。
    mediaSizeOf: async (abs, type, preStat) => {
      probes.media += 1;
      probes.mediaPaths.push(String(abs));
      if (mediaFailOnceAbs && String(abs) === mediaFailOnceAbs) {
        mediaFailOnceAbs = null;
        return null;
      }
      return mediaSizeOf(abs, type, preStat);
    },
    extOf: (p) => String(p).split('.').pop().toLowerCase(),
    ensureUploadDir: () => UPLOADS,
    readUploadMeta: () => ({}),
    enumerateUploadsP: async () => [],
    metaEntry: () => null,
    readPlaylistsP: async () => [],
    playlistItemId: () => null,
    readFoldersP: async () => [],
    foldersWithIds: () => [],
    weAssetsAvailable: () => false,
    sceneVideoProbeKey: (abs, m) => abs + '@' + m,
    sceneVideoProbeGet: () => undefined,
    scheduleSceneVideoProbe: () => {},
    customIdFromAbs: () => '',
    getUploadDir: () => UPLOADS,
    getWeAssetsDir: () => join(ISO, 'we-assets'),
    adoptWeAssetsDir: () => {},
    getWeAssetsSource: () => null,
    cacheBaseDir: () => CACHE,
    ...overrides,
  });
}
const buildFresh = () => makeBuilder()();

// ── ① 冷启动 ───────────────────────────────────────────────────────────────
section('① 冷启动：真扫一次，索引落盘');
const alpha = makeProject('alpha');
const beta = makeProject('beta');
entries = [alpha, beta];
resetIoCalls();
const p1 = await buildFresh();
check('冷启动返回两张壁纸', p1.wallpapers.length === 2,
  'ids=' + p1.wallpapers.map((w) => w.id).join(','));
check('冷启动每条约 1 次存在性探测（preview）+ 主文件 1 次 stat（同时取 size+mtime）',
  probes.exists === 2 && probes.stat === 4 && probes.media === 2,
  'exists=' + probes.exists + ' stat=' + probes.stat + ' media=' + probes.media);
const idx1 = readIndex();
check('磁盘索引已落盘（重启后不必再扫）', !!idx1, INDEX_FILE);
check('索引存的是扫描原料（fileAbs + dirAbs 都在）',
  !!idx1 && !!idx1.we?.[0]?.fileAbs && !!idx1.we?.[0]?.dirAbs);
check('索引里没有载荷字段（media / preview URL 不进索引）',
  !!idx1 && !('media' in (idx1.we?.[0] || {})) && !('wallpapers' in idx1));
check('索引里不含任何铸造过的 token（token 只活在进程内）',
  !!idx1 && !JSON.stringify(idx1).includes('/media/tok-'));
check('索引带签名与写入时刻（签名命中靠它）',
  !!idx1 && idx1.sig === 'sig-1' && typeof idx1.builtAt === 'number');

// ── ② 重启、库没动 ─────────────────────────────────────────────────────────
section('② 重启后签名没变：一格 fs 都不发');
resetIoCalls();
const p2 = await buildFresh();
check('签名命中 ⇒ 一次存在性探测都没有', probes.exists === 0, 'exists=' + probes.exists);
check('签名命中 ⇒ 一次 stat 都没有（探测记忆直接复用）', probes.stat === 0, 'stat=' + probes.stat);
check('S3-3：签名命中 ⇒ 不再逐项调用 mediaSizeOf（宽高来自 probe 缓存）', probes.media === 0, 'media=' + probes.media);
check('载荷与冷启动逐字一致', JSON.stringify(p2) === JSON.stringify(p1));

// ── ③ 库里新增一张 ─────────────────────────────────────────────────────────
section('③ 库里新增一张：只有新条目被探测');
entries = [...entries, makeProject('gamma')];
sig = 'sig-2';
resetIoCalls();
const p3 = await buildFresh();
check('新增条目进了载荷', p3.wallpapers.some((w) => w.id === 'gamma'));
check('只探测新增的那一条（其余命中探测记忆：仅新增的 preview 走 exists）', probes.exists === 1, 'exists=' + probes.exists);
check('重扫时逐条核对项目目录 mtime（每存活条目一次）+ 已探测条目核对媒体指纹',
  probes.stat === 6, 'stat=' + probes.stat);
check('S3-3：只有新增条目重算尺寸（其余复用 probe 的 media）', probes.media === 1
  && probes.mediaPaths.every((p) => p.includes('gamma')), 'media=' + probes.media + ' paths=' + probes.mediaPaths.join(','));

// ── ④ 只有一个项目目录变了（负对照） ───────────────────────────────────────
section('④ 只有一个项目目录变了：只有那一条重探');
dirMtime.set(beta.dirAbs, 99);           // 模拟"项目目录里动过文件"（根目录 mtime 不变 ⇒ 签名看不见）
entries = [...entries, makeProject('delta')];
sig = 'sig-3';
resetIoCalls();
await buildFresh();
check('目录变了的 beta 与新增的 delta 被重探（各 1 次 preview exists）', probes.exists === 2, 'exists=' + probes.exists);
check('重扫 stat = 目录 mtime × 4 + 媒体指纹（alpha/beta/gamma/delta 各 1）',
  probes.stat === 8, 'stat=' + probes.stat);
check('alpha / gamma 没有被重探（负对照：记忆按条目失效，不是整表作废）',
  probes.mediaPaths.every((p) => p.includes('beta') || p.includes('delta'))
    && probes.media === 2,
  'media=' + probes.media + ' paths=' + probes.mediaPaths.join(','));

// ── ④b scene 条目：一次 stat 同时给 mtime 与 scenePkgBytes ──────────────────
// 旧实现在 sceneFieldsFor 里另外发一次**同步** statSync 取体积，而同一个文件在上游
// 刚被异步 stat 取过 mtime —— 每次 /inventory 对每张 scene 多一次阻塞 syscall。
// 判据（行为面）：scene 条目只发一次 stat，且体积真的进了载荷。
// ⚠️ 本段独占一份 entries / sig，跑完**必须还原** —— 后面 ⑤ 段依赖"4 条 video"的状态。
section('④b scene 条目：一次 stat 拿 mtime + scenePkgBytes');
{
  const savedEntries = entries;
  const savedSig = sig;
  entries = [makeSceneProject('sc1')];
  sig = 'sig-scene-1';
  rmSync(INDEX_FILE, { force: true });        // 冷启动：记忆表为空 ⇒ 一定会真的 stat
  resetIoCalls();
  const ps = await buildFresh();
  const sc = ps.wallpapers.find((w) => w.id === 'sc1');
  check('scene 条目出现在载荷里', !!sc);
  check('scenePkgBytes 由同一次 stat 给出（不是 0）',
    sc && sc.scenePkgBytes === SCENE_PKG_BYTES, 'bytes=' + (sc && sc.scenePkgBytes));
  // 该 scene.pkg 只被 stat 一次（存在性探测走 pathExistsP，不算 stat）。
  const pkgStats = probes.statPaths.filter((p) => p.endsWith('scene.pkg')).length;
  check('scene.pkg 只发一次 stat（mtime 与 size 同源）', pkgStats === 1, 'stat=' + pkgStats);

  // ── B3 回归：模拟重启（只留磁盘索引 ⇒ 签名命中快路径）────────────────────────
  // 旧实现命中记忆表时 `scenePkgBytes` 恒为 0（记忆表 v[2] 是数字 mtime，拿不到 size）⇒
  // “宿主重启 + 磁盘索引命中”的常规请求里大包首帧预算退回基准，v1.2 修过的
  // “100–336MB 大包首帧误判”会在重启后复发。现在 size 与 mtime 一起进记忆表（v3 的 v[3]）：
  // 快路径必须仍给真实值，且**零 stat**（否则又回到“每次 /inventory 多一次 I/O”）。
  resetIoCalls();
  const ps2 = await buildFresh();
  const sc2 = ps2.wallpapers.find((w) => w.id === 'sc1');
  check('B3 回归：重启后签名命中快路径，scenePkgBytes 仍为真实值（不是 0）',
    !!sc2 && sc2.scenePkgBytes === SCENE_PKG_BYTES, 'bytes=' + (sc2 && sc2.scenePkgBytes));
  check('B3 回归：快路径零 stat（体积直接来自记忆表 v[3]，不补一次 stat）',
    probes.stat === 0, 'stat=' + probes.stat);
  check('S3-3：scene 条目快路径也不调用 mediaSizeOf', probes.media === 0, 'media=' + probes.media);
  const idxScene = readIndex();
  check('B3：索引记忆表带 scenePkgBytes 列（v5：5 列，[hasMedia,hasPreview,sceneMtime,scenePkgBytes,media]）',
    !!idxScene && Object.values(idxScene.probes || {}).every((p) => Array.isArray(p.v) && p.v.length === 5),
    'v=' + JSON.stringify(Object.values(idxScene?.probes || {})[0]?.v ?? null));

  // ── B2 接线：readIndexSceneSourceCount 从同一份索引取“上次扫描的 scene 源数”────
  const expectedCount = await readIndexSceneSourceCount(() => CACHE);
  check('B2 接线：readIndexSceneSourceCount 读到 1 个 WE scene 源', expectedCount === 1,
    'count=' + expectedCount);
  const savedIndexText = readFileSync(INDEX_FILE, 'utf8');
  rmSync(INDEX_FILE, { force: true });
  check('B2 接线：没有索引 ⇒ null（首次运行不设期望，而不是期望 0 个源）',
    (await readIndexSceneSourceCount(() => CACHE)) === null);
  writeFileSync(INDEX_FILE, savedIndexText);

  entries = savedEntries;
  sig = savedSig;
}

// ── ⑤ 索引容错 ─────────────────────────────────────────────────────────────
section('⑤ 索引坏了 / 版本不符 ⇒ 当成没有索引，不抛');
writeFileSync(INDEX_FILE, '{ 这不是 JSON');
resetIoCalls();
const p5a = await buildFresh();
check('坏索引不抛、照常返回全部 4 条', p5a.wallpapers.length === 4, 'ids=' + p5a.wallpapers.length);
check('坏索引 ⇒ 退回冷启动（全部重探：preview exists=4、mediaSizeOf=4）',
  probes.exists === 4 && probes.media === 4 && probes.stat === 8,
  'exists=' + probes.exists + ' media=' + probes.media + ' stat=' + probes.stat);
writeFileSync(INDEX_FILE, JSON.stringify({ v: 1, sig, builtAt: Date.now(), we: entries, probes: {} }));
resetIoCalls();
const p5b = await buildFresh();
check('老版本索引被忽略（形状变了不能当命中的）',
  probes.exists === 4 && probes.media === 4 && p5b.wallpapers.length === 4,
  'exists=' + probes.exists + ' media=' + probes.media);
// ── ⑤b §11 A3-F3：形状合法但**元素是垃圾**（`we: [null]`）───────────────────
//    顶层形状检查（v / sig / Array.isArray(we) / probes）全过，旧实现于是把它当命中索引用，
//    一路走到 `assembleInventory` 里的 `w.fileAbs` 并抛 TypeError；调用方 catch 成 500，
//    而索引一旦锁存就不再重读 ⇒ **跨重启永久 500**（只能手动删索引文件）。现在按"没有索引"
//    处理：照旧全扫，重扫后 `saveIndex` 重写一份干净的（自愈）。
//    写法上从**当前**索引里抠出 `v`（版本号没导出：手写常量会在版本一动后变成"其实没走到
//    元素检查"，判据看着绿其实在测别的事）。
const goodNow = JSON.parse(readFileSync(INDEX_FILE, 'utf8'));
writeFileSync(INDEX_FILE, JSON.stringify(Object.assign({}, goodNow, { we: [null] })));
resetIoCalls();
const p5c = await buildFresh();
check('A3-F3：we:[null] 的索引当"没有索引"（不抛、照常全扫）',
  p5c.wallpapers.length === 4 && probes.exists === 4 && probes.media === 4,
  'wallpapers=' + p5c.wallpapers.length + ' exists=' + probes.exists + ' media=' + probes.media);
const idx5c = readIndex();
check('A3-F3：重扫后索引自愈（逐元素形状合法、不再含 null）',
  !!idx5c && Array.isArray(idx5c.we) && idx5c.we.length === 4
    && idx5c.we.every((w) => w && typeof w === 'object'),
  'we=' + JSON.stringify((idx5c && idx5c.we) || null));
// ── ⑤c §11 A3-F3 的另一半：扫描原料本身混进非对象元素 ──────────────────────
//    `assembleInventory` 是**另一个入口**（冷启动 / 重扫直接把原料喂进去，不经过索引）⇒ 它也
//    逐元素兜一道，否则 `w.fileAbs` 同样抛 TypeError 变 500。签名换掉以便真的走 enumerate 那一支。
sig = 'sig-5';
const savedEntries = entries;
entries = [null, ...savedEntries];
resetIoCalls();
const p5d = await buildFresh();
check('A3-F3：扫描原料含 null 元素 ⇒ 跳过它、其余照常返回（不抛）',
  p5d.wallpapers.length === 4, 'wallpapers=' + p5d.wallpapers.length);
entries = savedEntries;

// ── ⑥ 索引不随删除无限长 ───────────────────────────────────────────────────
section('⑥ 已删除的项目从索引里消失');
entries = entries.filter((w) => w.id !== 'alpha');
sig = 'sig-4';
resetIoCalls();
await buildFresh();
const idx6 = readIndex();
check('探测记忆里没有已删除条目的键',
  !!idx6 && !Object.keys(idx6.probes).some((k) => k.includes('alpha')),
  'keys=' + Object.keys(idx6?.probes || {}).length);
check('扫描原料也只剩存活的条目',
  !!idx6 && idx6.we.length === 3 && !idx6.we.some((w) => w.id === 'alpha'),
  'we=' + (idx6?.we || []).map((w) => w.id).join(','));

// ── ⑦ /inventory 的协商式 gzip（#158 回归）─────────────────────────────────
section('⑦ 大库 /inventory 按 Accept-Encoding 协商压缩');
// 拆包回归：1.4.0 时这条路由还在主包、走 sendJson（`0949e625` 补的就是协商压缩），
// P0.2-D 把处理器逐字搬进 media-bridge 后序列化退化成裸 `JSON.stringify` ⇒ 冷扫 MB 级载荷
// 恒 identity（实测 1.86 MB）。判据直接挂**真路由**（假 webServer / req / res）：
// 压缩与否是响应头 + 字节的可见事实，不靠读源码猜。
const BIG_INVENTORY = { wallpapers: Array.from({ length: 200 }, (_, i) => ({ id: 'w' + i, title: '壁纸 ' + i })) };

function mountInventoryRoute(overrides = {}) {
  const routes = [];
  const webServer = { register(route) { routes.push(route); return { dispose() {} }; } };
  /** @type {any} */
  const c = {
    disposers: [],
    base: '/wallpaper-engine',
    mediaOriginApi: { observeAdapter() {} },
    buildInventory: async () => BIG_INVENTORY,
    componentsProbe: () => null,
    ...overrides,
  };
  registerInventoryRoutes(webServer, c);
  return { routes, c };
}

function callInventory(route, { method = 'GET', headers = {}, url = '/wallpaper-engine/inventory' } = {}) {
  const res = {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(key, value) { this.headers[String(key).toLowerCase()] = value; },
    end(chunk) {
      this.body = chunk === undefined ? Buffer.alloc(0) : Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    },
  };
  return Promise.resolve(route.handler({ method, url, headers }, res))
    .then(() => res);
}

const { routes: inventoryRoutes } = mountInventoryRoute();
check('G1：路由形状不变（exact · /wallpaper-engine/inventory）',
  inventoryRoutes.length === 1 && inventoryRoutes[0].kind === 'exact' && inventoryRoutes[0].path === '/wallpaper-engine/inventory',
  inventoryRoutes.map((r) => r.kind + ' ' + r.path).join(' | '));

const plain = await callInventory(inventoryRoutes[0], { headers: { 'accept-encoding': 'identity' } });
check('G2：未声明 gzip ⇒ 恒 identity，头逐字保留（charset + no-store）',
  !plain.headers['content-encoding']
    && plain.headers['content-type'] === 'application/json; charset=utf-8'
    && plain.headers['cache-control'] === 'no-store'
    && plain.body.length > 1024,
  'enc=' + plain.headers['content-encoding'] + ' type=' + plain.headers['content-type'] + ' bytes=' + plain.body.length);

const zipped = await callInventory(inventoryRoutes[0], { headers: { 'accept-encoding': 'gzip, deflate, br' } });
check('G3：声明 gzip ⇒ Content-Encoding: gzip + Vary: Accept-Encoding',
  zipped.headers['content-encoding'] === 'gzip' && zipped.headers['vary'] === 'Accept-Encoding',
  'enc=' + zipped.headers['content-encoding'] + ' vary=' + zipped.headers['vary']);
check('G4：解压后与 identity 载荷逐字节相等',
  !!zipped.headers['content-encoding'] && gunzipSync(zipped.body).equals(plain.body),
  'gunzip=' + (zipped.headers['content-encoding'] === 'gzip' ? gunzipSync(zipped.body).length : 'n/a'));

const refused = await callInventory(inventoryRoutes[0], { headers: { 'accept-encoding': 'gzip;q=0' } });
check('G5：gzip;q=0（明确拒绝）⇒ 不压',
  !refused.headers['content-encoding'], 'enc=' + refused.headers['content-encoding']);

const headResp = await callInventory(inventoryRoutes[0], { method: 'HEAD', headers: { 'accept-encoding': 'gzip' } });
check('G6：HEAD ⇒ 不压（头可以协商，实体不压）',
  !headResp.headers['content-encoding'], 'enc=' + headResp.headers['content-encoding']);

const { routes: failingRoutes } = mountInventoryRoute({ buildInventory: async () => { throw new Error('boom'); } });
const failed500 = await callInventory(failingRoutes[0], { headers: { 'accept-encoding': 'gzip' } });
check('G7：500 分支仍是 application/json（不带 charset）',
  failed500.statusCode === 500 && failed500.headers['content-type'] === 'application/json',
  'status=' + failed500.statusCode + ' type=' + failed500.headers['content-type']);

// 负对照（判据有牙）：把协商分支改成永不成立，从源码文本载入一份**变异体**再走同一请求 ——
// 若这时 gzip 请求仍被压缩，说明判据测的不是这段代码。
const ROUTE_SRC = readFileSync(join(root, 'packages/media-bridge/lib/routes/inventory.js'), 'utf8');
const MUTANT_SRC = ROUTE_SRC.replace("if (body.length >= GZIP_MIN_BYTES && req.method !== 'HEAD') {", 'if (false) {');
check('G8：负对照准备工作（源码里存在可替换的协商分支）', MUTANT_SRC !== ROUTE_SRC);
const mutantMod = MUTANT_SRC === ROUTE_SRC
  ? { registerInventoryRoutes }
  : await import('data:text/javascript;base64,' + Buffer.from(MUTANT_SRC, 'utf8').toString('base64'));
const mutantRoutes = [];
mutantMod.registerInventoryRoutes({ register(route) { mutantRoutes.push(route); return { dispose() {} }; } }, {
  disposers: [], base: '/wallpaper-engine', mediaOriginApi: { observeAdapter() {} },
  buildInventory: async () => BIG_INVENTORY, componentsProbe: () => null,
});
const mutantResp = await callInventory(mutantRoutes[0], { headers: { 'accept-encoding': 'gzip' } });
check('G9：负对照 —— 去掉协商分支后 gzip 请求不再被压缩（判据有牙）',
  !mutantResp.headers['content-encoding'], 'enc=' + mutantResp.headers['content-encoding']);

/** 最小 PNG 头：parseImageSize 只看签名 + IHDR 的宽高；pad 用来自如改变文件 size。 */
function pngWithDims(width, height, pad = 0) {
  const buf = Buffer.alloc(33 + pad);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}
function makeImageProject(id, width, height, pad = 0) {
  const dir = join(installDir, 'projects', 'defaultprojects', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'project.json'), '{}');
  writeFileSync(join(dir, 'a.png'), pngWithDims(width, height, pad));
  writeFileSync(join(dir, 'preview.jpg'), '');
  return {
    id, title: id, type: 'image', contentrating: 'Everyone', schemeColor: null,
    fileAbs: join(dir, 'a.png'), previewAbs: join(dir, 'preview.jpg'), dirAbs: dir,
  };
}

// ── ⑧ S3-3：媒体尺寸进 probe 缓存（快路径不逐项 mediaSizeOf；mtime/size 变化失效）──
section('⑧ S3-3：媒体宽高缓存复用与失效');
{
  entries = [makeImageProject('img-a', 320, 180), makeImageProject('img-b', 640, 480)];
  sig = 'sig-media-1';
  rmSync(INDEX_FILE, { force: true });
  resetIoCalls();
  const builder = makeBuilder();
  const first = await builder();
  const a1 = first.wallpapers.find((w) => w.id === 'img-a');
  const b1 = first.wallpapers.find((w) => w.id === 'img-b');
  check('冷启动：图片宽高由 mediaSizeOf 读头得出', a1?.width === 320 && a1?.height === 180
    && b1?.width === 640 && b1?.height === 480,
  'a=' + (a1?.width + 'x' + a1?.height) + ' b=' + (b1?.width + 'x' + b1?.height));
  check('冷启动：图片主文件走 stat 取指纹（exists 只数 preview），目录 mtime + 媒体各 1 次 stat',
    probes.exists === 2 && probes.stat === 4 && probes.media === 2,
    'exists=' + probes.exists + ' stat=' + probes.stat + ' media=' + probes.media);

  resetIoCalls();
  const second = await builder();
  check('同一 builder 重复 buildInventory：TTL 命中，零探测、零 mediaSizeOf',
    probes.exists === 0 && probes.stat === 0 && probes.media === 0
      && JSON.stringify(second) === JSON.stringify(first),
    'exists=' + probes.exists + ' stat=' + probes.stat + ' media=' + probes.media);

  resetIoCalls();
  const restarted = await buildFresh();
  const a2 = restarted.wallpapers.find((w) => w.id === 'img-a');
  const b2 = restarted.wallpapers.find((w) => w.id === 'img-b');
  check('重启签名命中：宽高直接来自 probe 缓存，零 mediaSizeOf / 零 stat / 零 exists',
    a2?.width === 320 && a2?.height === 180 && b2?.width === 640 && b2?.height === 480
      && probes.media === 0 && probes.stat === 0 && probes.exists === 0,
    'media=' + probes.media + ' stat=' + probes.stat + ' exists=' + probes.exists);

  entries = [...entries, makeImageProject('img-c', 800, 600)];
  sig = 'sig-media-2';
  resetIoCalls();
  const added = await buildFresh();
  const c3 = added.wallpapers.find((w) => w.id === 'img-c');
  check('新增图片：宽高正确', c3?.width === 800 && c3?.height === 600, 'c=' + c3?.width + 'x' + c3?.height);
  check('新增只对新增条目调用 mediaSizeOf（已缓存的 img-a/img-b 不重读文件头）',
    probes.media === 1 && probes.mediaPaths.every((p) => p.includes('img-c')),
    'media=' + probes.media + ' paths=' + probes.mediaPaths.join(','));

  // 原地覆盖 img-a：尺寸/内容变了，但测试桩里项目目录 mtime 不变（真实 FS 的覆盖也不更新目录 mtime）。
  writeFileSync(join(installDir, 'projects', 'defaultprojects', 'img-a', 'a.png'), pngWithDims(1080, 1920, 64));
  const idxBefore = readIndex();
  const staleBuiltAt = Date.now() - 60_000;
  writeFileSync(INDEX_FILE, JSON.stringify(Object.assign({}, idxBefore, { builtAt: staleBuiltAt })));
  resetIoCalls();
  const staleBuilder = makeBuilder();
  const stale = await staleBuilder();
  const aStale = stale.wallpapers.find((w) => w.id === 'img-a');
  check('S3-3：签名相同 + 索引过期 ⇒ 本次先回旧的宽高（stale-while-revalidate）',
    aStale?.width === 320 && aStale?.height === 180, 'stale=' + aStale?.width + 'x' + aStale?.height);

  let indexUpdated = false;
  for (let i = 0; i < 200; i++) {
    await sleep(20);
    const idxNow = readIndex();
    if (idxNow && idxNow.builtAt !== staleBuiltAt) { indexUpdated = true; break; }
  }
  check('S3-3：过期索引在后台重扫后落盘（builtAt 更新）', indexUpdated);
  check('S3-3：后台重扫只对尺寸变化的 img-a 重算宽高（img-b/img-c 复用缓存）',
    probes.mediaPaths.filter((p) => p.includes('img-a')).length === 1
      && !probes.mediaPaths.some((p) => p.includes('img-b') || p.includes('img-c')),
    'media=' + probes.media + ' paths=' + probes.mediaPaths.join(','));

  resetIoCalls();
  const refreshed = await buildFresh();
  const aNew = refreshed.wallpapers.find((w) => w.id === 'img-a');
  check('S3-3：重扫后 img-a 的宽高更新为 1080x1920，且快路径零 mediaSizeOf',
    aNew?.width === 1080 && aNew?.height === 1920 && probes.media === 0 && probes.stat === 0,
    'new=' + aNew?.width + 'x' + aNew?.height + ' media=' + probes.media + ' stat=' + probes.stat);

  // 同尺寸、只改 mtime：指纹的 mtime 半边也要能让缓存失效。
  const imgBPath = join(installDir, 'projects', 'defaultprojects', 'img-b', 'a.png');
  const imgBMtime = statSync(imgBPath).mtimeMs;
  writeFileSync(imgBPath, pngWithDims(500, 700));
  utimesSync(imgBPath, new Date(imgBMtime + 5000), new Date(imgBMtime + 5000));
  sig = 'sig-media-3';
  resetIoCalls();
  const mtimeChanged = await buildFresh();
  const b4 = mtimeChanged.wallpapers.find((w) => w.id === 'img-b');
  check('S3-3：同尺寸文件仅 mtime 变化也失效并重算宽高（其余复用）',
    b4?.width === 500 && b4?.height === 700
      && probes.media === 1 && probes.mediaPaths.every((p) => p.includes('img-b')),
    'b=' + (b4?.width + 'x' + b4?.height) + ' media=' + probes.media + ' paths=' + probes.mediaPaths.join(','));

  entries = entries.filter((w) => w.id !== 'img-b');
  sig = 'sig-media-4';
  resetIoCalls();
  const deleted = await buildFresh();
  const idxDeleted = readIndex();
  check('S3-3：删除后条目消失、存活图片无尺寸重算、旧 probe 被清掉',
    !deleted.wallpapers.some((w) => w.id === 'img-b')
      && probes.media === 0
      && !!idxDeleted && !Object.keys(idxDeleted.probes || {}).some((k) => k.toLowerCase().includes('img-b')),
    'media=' + probes.media + ' probes=' + Object.keys(idxDeleted?.probes || {}).length);
}

// ── ⑨ 探测失败不落盘：media=null，下次重扫同 stamp 也会重试并回填 ────────────
section('⑨ S3-3：探测失败不缓存（null 尺寸可重试成功）');
{
  const failProj = makeImageProject('img-fail', 300, 200);
  entries = [...entries, failProj];
  sig = 'sig-media-fail-1';
  mediaFailOnceAbs = failProj.fileAbs;
  resetIoCalls();

  const findProbe = (idx, id) => (Object.entries(idx?.probes || {})
    .find(([k]) => k.toLowerCase().includes(id)) || [])[1];

  const failed = await buildFresh();
  const failedW = failed.wallpapers.find((w) => w.id === 'img-fail');
  const failedProbe = findProbe(readIndex(), 'img-fail');
  check('探测失败：本次宽高为 null，索引 probe 的 media 列存 null（不持久化带 stamp 的 null 宽高）',
    failedW?.width === null && failedW?.height === null
      && Array.isArray(failedProbe?.v) && failedProbe.v.length === 5 && failedProbe.v[4] === null
      && probes.mediaPaths.filter((p) => p.includes('img-fail')).length === 1,
    'w=' + (failedW?.width + 'x' + failedW?.height) + ' media=' + JSON.stringify(failedProbe?.v?.[4])
      + ' calls=' + probes.mediaPaths.filter((p) => p.includes('img-fail')).length);

  const staleBuiltAtFail = Date.now() - 60_000;
  writeFileSync(INDEX_FILE, JSON.stringify(Object.assign({}, readIndex(), { builtAt: staleBuiltAtFail })));
  resetIoCalls();
  const staleFailBuilder = makeBuilder();
  const staleFail = await staleFailBuilder();
  check('探测失败：签名命中先回 null 宽高（不阻塞），后台重扫走同 stamp 的复用分支',
    staleFail.wallpapers.find((w) => w.id === 'img-fail')?.width === null, 'first response null');

  let retriedOk = false;
  for (let i = 0; i < 200; i++) {
    await sleep(20);
    const idxNow = readIndex();
    const p = findProbe(idxNow, 'img-fail');
    if (idxNow && idxNow.builtAt !== staleBuiltAtFail && p?.v?.[4]?.width === 300) { retriedOk = true; break; }
  }
  check('探测失败：同 stamp 的下一次重扫重试 mediaSizeOf 成功，回填 300x200 + kind=image + stamp',
    retriedOk && probes.mediaPaths.filter((p) => p.includes('img-fail')).length === 1,
    'media=' + probes.mediaPaths.filter((p) => p.includes('img-fail')).length + ' probe=' + JSON.stringify(findProbe(readIndex(), 'img-fail')?.v?.[4]));

  resetIoCalls();
  const afterRetry = await buildFresh();
  check('探测失败重试成功后：快路径零 mediaSizeOf / 零 stat 即给出 300x200',
    afterRetry.wallpapers.find((w) => w.id === 'img-fail')?.width === 300
      && afterRetry.wallpapers.find((w) => w.id === 'img-fail')?.height === 200
      && probes.media === 0 && probes.stat === 0,
    'width=' + afterRetry.wallpapers.find((w) => w.id === 'img-fail')?.width + ' media=' + probes.media + ' stat=' + probes.stat);
}

// ── ⑩ 媒体类型纳入缓存键：project.json 原地改 type 且签名触发重扫时必须重读 ───
section('⑩ S3-3：媒体类型纳入 probe 缓存键（image↔video 改 type 会重读）');
{
  const typeProj = makeImageProject('img-type', 111, 222);
  entries = [...entries, typeProj];
  sig = 'sig-media-type-1';
  resetIoCalls();
  const findTypeProbe = () => (Object.entries(readIndex()?.probes || {})
    .find(([k]) => k.toLowerCase().includes('img-type')) || [])[1];
  const asImage = await buildFresh();
  const ti1 = asImage.wallpapers.find((w) => w.id === 'img-type');
  check('type=image：宽高 111x222，probe 的 media 带 kind=image + stamp',
    ti1?.width === 111 && ti1?.height === 222 && findTypeProbe()?.v?.[4]?.kind === 'image'
      && typeof findTypeProbe()?.v?.[4]?.stamp === 'string',
    'w=' + (ti1?.width + 'x' + ti1?.height) + ' media=' + JSON.stringify(findTypeProbe()?.v?.[4]));

  typeProj.type = 'video';
  sig = 'sig-media-type-2';
  resetIoCalls();
  const asVideo = await buildFresh();
  const ti2 = asVideo.wallpapers.find((w) => w.id === 'img-type');
  check('原地把 type 改成 video（目录 mtime / 文件 stamp 都不变）：不复用 image 的旧宽高，重新探测（PNG 按 video 解析 → null）',
    ti2 && ti2.width === null && ti2.height === null
      && probes.mediaPaths.filter((p) => p.includes('img-type')).length === 1
      && findTypeProbe()?.v?.[4] === null,
    'w=' + (ti2?.width + 'x' + ti2?.height) + ' mediaCalls=' + probes.mediaPaths.filter((p) => p.includes('img-type')).length
      + ' probe=' + JSON.stringify(findTypeProbe()?.v?.[4]));

  typeProj.type = 'image';
  sig = 'sig-media-type-3';
  resetIoCalls();
  const back = await buildFresh();
  const ti3 = back.wallpapers.find((w) => w.id === 'img-type');
  check('改回 image：media=null 允许复用 probe，但重扫按 stamp 重新探测并恢复 111x222',
    ti3?.width === 111 && ti3?.height === 222 && findTypeProbe()?.v?.[4]?.kind === 'image'
      && probes.mediaPaths.filter((p) => p.includes('img-type')).length === 1,
    'w=' + (ti3?.width + 'x' + ti3?.height) + ' mediaCalls=' + probes.mediaPaths.filter((p) => p.includes('img-type')).length
      + ' probe=' + JSON.stringify(findTypeProbe()?.v?.[4]));
}

section('上传库按批组装，同一条目的媒体和预览共享存在性检查');
{
  const uploads = Array.from({ length: 100 }, (_, i) => {
    // 网页工程没有尺寸探测的磁盘等待，最容易暴露一次性扇出。
    if (i >= 3) return { id: 'up-dir-' + i, type: 'web', fileAbs: join(UPLOADS, i + '.html'), previewAbs: null };
    const fileAbs = join(UPLOADS, 'up-' + i + '.png');
    return { id: 'up-' + i, type: 'image', fileAbs, previewAbs: fileAbs };
  });
  const distinct = join(UPLOADS, 'cover.png');
  uploads[1].previewAbs = distinct;
  uploads[2].id = 'up-dir-2';
  const calls = new Map();
  let active = 0;
  let peak = 0;
  const build = makeBuilder({
    cacheBaseDir: () => '', enumerateWallpapersAsync: async () => [],
    enumerateUploadsP: async () => uploads,
    mediaSizeOf: async () => null,
    metaEntry: () => ({ source: { lastFetchedAt: 'rev 1' } }),
    pathExistsP: async (p) => {
      calls.set(p, (calls.get(p) || 0) + 1);
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return p !== distinct && p !== uploads[2].fileAbs;
    },
  });
  const rows = (await build()).wallpapers;
  check('上传媒体与同路径预览只查一次，独立预览单独查',
    calls.size === uploads.length + 1 && [...calls.values()].every((n) => n === 1));
  check('组装不能串行也不能对整库同时发起检查',
    peak > 1 && peak < uploads.length / 2 && active === 0, '峰值=' + peak);
  check('保留条目顺序、版本号、独立预览缺失与目录媒体缺失语义',
    rows.map((r) => r.id).join() === uploads.map((r) => r.id).join()
    && rows[0].media.endsWith('?v=rev%201') && rows[0].preview.endsWith('?v=rev%201')
    && rows[1].playable && rows[1].preview === null && !rows[2].playable && rows[2].preview === null);
}

// ── ⑧ 自动同步探针：/inventory?probe=signature 只回根签名与内容版本 ─────────────
section('⑧ /inventory?probe=signature 轻量探针（客户端 30s 自动同步用）');
// 用真 createInventoryBuilder（扫描/枚举皆为计数桩）挂到真路由上：探针只 stat 扫描根，
// 不枚举、不探媒体、不组装清单；全量载荷带同一签名与内容版本，任一方变化后重拉能带出新内容。
{
  const PROBE_URL = '/wallpaper-engine/inventory?probe=signature';
  const entriesBefore = entries;
  const entriesAll = [...entries, makeProject('probe-new')];
  entries = entriesBefore;
  sig = 'sig-probe-1';
  // 隔离磁盘索引：本段第一拍按「首次无索引」口径应发现一次库根。
  rmSync(INDEX_FILE, { force: true });
  resetIoCalls();
  const syncBuilder = makeBuilder();
  // 组件行状态面也要随轻量探针回传（否则子包行停用后浏览器 gate / 自动关闭看不到变化）。
  let probeStarted = ['about-notice'];
  const probeBuiltin = ['about-notice', 'mascot-avatar'];
  const { routes: syncRoutes } = mountInventoryRoute({
    buildInventory: syncBuilder,
    componentsProbe: () => ({ builtin: probeBuiltin, declared: probeBuiltin, started: probeStarted, failed: {}, loaded: probeStarted, missing: [] }),
  });
  const syncRoute = syncRoutes[0];
  resetIoCalls();
  const probe = await callInventory(syncRoute, { url: PROBE_URL });
  const probeBody = JSON.parse(probe.body.toString('utf8'));
  check('P1：探针只调一次 scanSignatureP、零枚举、零媒体存在性探测',
    probes.signature === 1 && probes.locate === 1 && probes.owning === 1
      && probes.enumerate === 0 && probes.exists === 0 && probes.stat === 0,
    'signature=' + probes.signature + ' locate=' + probes.locate + ' owning=' + probes.owning
      + ' enumerate=' + probes.enumerate + ' exists=' + probes.exists + ' stat=' + probes.stat);
  check('P2：探针回 { signature, revision, components } 而不是整库清单（无 wallpapers/scanSignature 字段）',
    probe.statusCode === 200 && probeBody.signature === 'sig-probe-1' && probeBody.revision === ''
      && !('wallpapers' in probeBody) && !('scanSignature' in probeBody)
      && probeBody.components && probeBody.components['about-notice'] === 'started'
      && probeBody.components['mascot-avatar'] === 'missing',
    'body=' + JSON.stringify(probeBody));
  check('P3：探针保留 JSON + no-store 头（可被 apiJson 直接消费）',
    probe.headers['content-type'] === 'application/json; charset=utf-8' && probe.headers['cache-control'] === 'no-store',
    'type=' + probe.headers['content-type'] + ' cache=' + probe.headers['cache-control']);

  resetIoCalls();
  const full = await callInventory(syncRoute);
  const fullBody = JSON.parse(full.body.toString('utf8'));
  check('P4：全量载荷带与探针逐字一致的 scanSignature',
    fullBody.scanSignature === probeBody.signature,
    'full=' + JSON.stringify(fullBody.scanSignature) + ' probe=' + JSON.stringify(probeBody.signature));
  const probeAfterFull = await callInventory(syncRoute, { url: PROBE_URL });
  const probeAfterFullBody = JSON.parse(probeAfterFull.body.toString('utf8'));
  check('P4b：完整组装后的 inventoryRevision 非空且与探针 revision 一致',
    /^[0-9a-f]{40}$/.test(fullBody.inventoryRevision || '')
      && probeAfterFullBody.revision === fullBody.inventoryRevision,
    'full=' + JSON.stringify(fullBody.inventoryRevision) + ' probe=' + JSON.stringify(probeAfterFullBody.revision));
  // 组件行停用/启用不改扫描签名 / 内容版本，也必须从探针读得到（不触发整库重扫）。
  probeStarted = [];
  const probeAfterComponentOff = await callInventory(syncRoute, { url: PROBE_URL });
  const probeAfterComponentOffBody = JSON.parse(probeAfterComponentOff.body.toString('utf8'));
  check('P4c：组件行状态单独变化也能从探针读到（与壁纸签名 / revision 独立）',
    probeAfterComponentOffBody.signature === probeBody.signature
      && probeAfterComponentOffBody.revision === probeAfterFullBody.revision
      && probeAfterComponentOffBody.components['about-notice'] === 'missing'
      && probeAfterComponentOffBody.components['mascot-avatar'] === 'missing',
    'body=' + JSON.stringify(probeAfterComponentOffBody));
  probeStarted = ['about-notice'];
  check('P5：全量仍走库发现 + 枚举 + 清单（探针只 stat 的对照）',
    probes.enumerate === 1 && probes.locate >= 1 && probes.owning >= 1 && probes.locate === probes.owning
      && Array.isArray(fullBody.wallpapers),
    'enumerate=' + probes.enumerate + ' locate=' + probes.locate + ' owning=' + probes.owning
      + ' wallpapers=' + fullBody.wallpapers?.length);

  // 工坊/本地新增壁纸 ⇒ 根目录 mtime 变 ⇒ scanSignatureP 变（真实文件系统口径见 verify-wallpaper-scan）。
  entries = entriesAll;
  sig = 'sig-probe-2';
  resetIoCalls();
  const probe2 = await callInventory(syncRoute, { url: PROBE_URL });
  const probe2Body = JSON.parse(probe2.body.toString('utf8'));
  check('P6：新增条目后探针签名变化，仍不枚举/不组装',
    probe2Body.signature === 'sig-probe-2' && probeBody.signature !== probe2Body.signature
      && probes.enumerate === 0 && probes.exists === 0 && probes.locate === 0 && probes.owning === 0,
    'before=' + probeBody.signature + ' after=' + probe2Body.signature + ' enumerate=' + probes.enumerate
      + ' locate=' + probes.locate + ' owning=' + probes.owning);
  const full2 = await callInventory(syncRoute);
  const full2Body = JSON.parse(full2.body.toString('utf8'));
  const probeNew = full2Body.wallpapers?.find((w) => w.id === 'probe-new');
  check('P7：签名变化后重拉全量带出新壁纸且签名更新',
    !!probeNew && full2Body.scanSignature === 'sig-probe-2' && full2Body.wallpapers.length === fullBody.wallpapers.length + 1,
    'ids=' + full2Body.wallpapers?.map((w) => w.id).join(',') + ' signature=' + full2Body.scanSignature);
  const probeAfterFull2 = await callInventory(syncRoute, { url: PROBE_URL });
  const probeAfterFull2Body = JSON.parse(probeAfterFull2.body.toString('utf8'));
  check('P7a：根签名变化后全量重算内容版本，探针跟随新 revision',
    full2Body.inventoryRevision !== fullBody.inventoryRevision
      && probeAfterFull2Body.signature === 'sig-probe-2'
      && probeAfterFull2Body.revision === full2Body.inventoryRevision,
    'revision=' + full2Body.inventoryRevision + ' probe=' + probeAfterFull2Body.revision);
  check('P7b：手动/全量重拉会重新发现库根（不长期锁死在旧根上）',
    probes.locate >= 1 && probes.owning >= 1 && probes.locate === probes.owning,
    'locate=' + probes.locate + ' owning=' + probes.owning);

  // 旧宿主回落：buildInventory 没有 .signatureP ⇒ 忽略 probe 参数，仍回整库（客户端据缺 scanSignature 判旧宿主）。
  const legacyProbe = await callInventory(inventoryRoutes[0], { url: PROBE_URL });
  const legacyProbeBody = JSON.parse(legacyProbe.body.toString('utf8'));
  check('P8：旧宿主（无 signatureP）对探针 URL 仍回整库旧行为',
    !('signature' in legacyProbeBody) && !('scanSignature' in legacyProbeBody) && Array.isArray(legacyProbeBody.wallpapers),
    'keys=' + Object.keys(legacyProbeBody).join(','));
  // 未知 probe 值不得绕过整库路由。
  const unknownProbe = await callInventory(syncRoute, { url: '/wallpaper-engine/inventory?probe=other' });
  const unknownBody = JSON.parse(unknownProbe.body.toString('utf8'));
  check('P9：其他 probe 值仍回整库清单', Array.isArray(unknownBody.wallpapers) && unknownBody.scanSignature === 'sig-probe-2',
    'keys=' + Object.keys(unknownBody).slice(0, 5).join(','));

  // P10/P11：签名探针的扫描根缓存（维护者评审要求：常态 30s 探针不得反复触发
  // locate/owningLibraries 的 Steam 库发现，只在首次/手动刷新/低频兜底时发现）。
  // 用全量扫描刚落盘的索引新建 builder 模拟「宿主重启后第一拍」：应直接复用索引根。
  const reuseBuilder = makeBuilder();
  resetIoCalls();
  const reuseProbe = await callInventory(mountInventoryRoute({ buildInventory: reuseBuilder }).routes[0], { url: PROBE_URL });
  const reuseBody = JSON.parse(reuseProbe.body.toString('utf8'));
  check('P10：新 builder 探针复用磁盘索引的 installDir/libraryDirs（零 locate/owning）',
    reuseBody.signature === 'sig-probe-2' && probes.locate === 0 && probes.owning === 0
      && probes.signature === 1 && probes.signatureArgs.length === 1
      && probes.signatureArgs[0][0] === installDir && Array.isArray(probes.signatureArgs[0][1]),
    'signature=' + reuseBody.signature + ' locate=' + probes.locate + ' owning=' + probes.owning
      + ' args=' + JSON.stringify(probes.signatureArgs));
  resetIoCalls();
  await callInventory(mountInventoryRoute({ buildInventory: reuseBuilder }).routes[0], { url: PROBE_URL });
  check('P11：同一 builder 连续探针仍零库发现（TTL 内只 stat 已缓存根）',
    probes.locate === 0 && probes.owning === 0 && probes.signature === 1,
    'locate=' + probes.locate + ' owning=' + probes.owning + ' signature=' + probes.signature);

  // P12：扫描根发现时刻超过低频窗口（这里改编成 24h 前）→ 新 builder 探针做一次兜底库发现。
  // builtAt 保持新鲜，避免同时落入 30s 后台复核分支干扰这里的计数。
  const staleIndex = readIndex();
  writeFileSync(INDEX_FILE, JSON.stringify({ ...staleIndex, rootsAt: Date.now() - 24 * 60 * 60 * 1000 }), 'utf8');
  const fallbackBuilder = makeBuilder();
  resetIoCalls();
  const fallbackProbe = await callInventory(mountInventoryRoute({ buildInventory: fallbackBuilder }).routes[0], { url: PROBE_URL });
  const fallbackBody = JSON.parse(fallbackProbe.body.toString('utf8'));
  check('P12：扫描根发现时刻过期（>10min）时探针才做低频库发现，再算签名',
    fallbackBody.signature === 'sig-probe-2' && probes.locate === 1 && probes.owning === 1
      && probes.signature === 1 && probes.signatureArgs[0][0] === installDir,
    'signature=' + fallbackBody.signature + ' locate=' + probes.locate + ' owning=' + probes.owning
      + ' args=' + JSON.stringify(probes.signatureArgs));
  resetIoCalls();
  await callInventory(mountInventoryRoute({ buildInventory: fallbackBuilder }).routes[0], { url: PROBE_URL });
  check('P13：低频发现后下一拍重新进入 TTL 复用（不再发现）',
    probes.locate === 0 && probes.owning === 0 && probes.signature === 1,
    'locate=' + probes.locate + ' owning=' + probes.owning + ' signature=' + probes.signature);

  // P14/P15：已有项目内部改动（project.json 标题变、根签名不变）不能永远漏掉。
  // 把索引的 builtAt 拨到 60s 前触发 SWR；新 builder 的首拍先回旧 revision，后台重扫完成后的
  // 下一拍必须回新 revision，随后全量载荷带出新标题。
  const beforeMetaIdx = readIndex();
  const oldRev = beforeMetaIdx.rev;
  entries = entries.map((w) => (w.id === 'img-a' ? { ...w, title: 'img-a-internal-edit' } : w));
  writeFileSync(INDEX_FILE, JSON.stringify({
    ...beforeMetaIdx,
    rootsAt: beforeMetaIdx.builtAt,
    builtAt: Date.now() - 60_000,
  }), 'utf8');
  const metaBuilder = makeBuilder();
  const metaRoutes = mountInventoryRoute({ buildInventory: metaBuilder }).routes;
  const metaProbe1 = await callInventory(metaRoutes[0], { url: PROBE_URL });
  const metaProbe1Body = JSON.parse(metaProbe1.body.toString('utf8'));
  check('P14：根签名不变但索引已过复核窗口 → 首拍先回旧 revision 并启动后台重扫',
    metaProbe1Body.signature === 'sig-probe-2' && metaProbe1Body.revision === oldRev,
    'signature=' + metaProbe1Body.signature + ' revision=' + metaProbe1Body.revision + ' old=' + oldRev);
  let metaIdx = readIndex();
  const metaDeadline = Date.now() + 2000;
  while (metaIdx.rev === oldRev && Date.now() < metaDeadline) {
    await new Promise((r) => { setTimeout(r, 10); });
    metaIdx = readIndex();
  }
  const metaProbe2 = await callInventory(metaRoutes[0], { url: PROBE_URL });
  const metaProbe2Body = JSON.parse(metaProbe2.body.toString('utf8'));
  const metaFull = await callInventory(metaRoutes[0]);
  const metaFullBody = JSON.parse(metaFull.body.toString('utf8'));
  const metaA = metaFullBody.wallpapers.find((w) => w.id === 'img-a');
  check('P15：后台复核改 revision → 下一拍探测可见，全量带出已有项目内部的新标题',
    metaProbe2Body.revision === metaIdx.rev && metaIdx.rev !== oldRev
      && metaFullBody.inventoryRevision === metaProbe2Body.revision
      && metaA && metaA.title === 'img-a-internal-edit',
    'old=' + oldRev + ' new=' + metaIdx.rev + ' probe=' + metaProbe2Body.revision
      + ' title=' + (metaA && metaA.title));
}

// ── ⑨ 慢扫描的 builtAt 语义：不能用扫描开始时刻冒充索引完成时刻 ─────────────────
section('⑨ builtAt = 扫描完成时刻，rootsAt = 扫描根发现时刻');
{
  const realNow = Date.now;
  let fakeNow = realNow();
  Date.now = () => fakeNow;
  try {
    rmSync(INDEX_FILE, { force: true });
    let scanCount = 0;
    const slowBuild = makeBuilder({
      enumerateWallpapersAsync: async () => {
        scanCount += 1;
        // 模拟一次超过 30s 复核窗口的冷扫描。
        fakeNow += 31_000;
        return entries;
      },
    });
    await slowBuild();
    const idx1 = readIndex();
    check('P16：builtAt 是扫描完成时刻（晚于 rootsAt 一个扫描耗时）',
      Number.isFinite(idx1?.builtAt) && Number.isFinite(idx1?.rootsAt)
        && idx1.builtAt - idx1.rootsAt >= 31_000,
      'rootsAt=' + idx1?.rootsAt + ' builtAt=' + idx1?.builtAt + ' delta=' + (idx1?.builtAt - idx1?.rootsAt));

    // 让 3s 内存缓存过期，但在完成后仅过 4s 再发一次完整请求：不应立刻触发后台重扫。
    fakeNow += 4_000;
    resetIoCalls();
    const scansBefore = scanCount;
    await slowBuild();
    await new Promise((r) => { setImmediate(r); });
    await new Promise((r) => { setTimeout(r, 20); });
    check('P17：慢扫描完成后 4s 的下一请求不会因 builtAt 过早而重复后台重扫',
      scanCount === scansBefore,
      'scansBefore=' + scansBefore + ' scansAfter=' + scanCount);
  } finally {
    Date.now = realNow;
  }
}

// ── 收尾 ────────────────────────────────────────────────────────────────────
rmSync(ISO, { recursive: true, force: true });
console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
