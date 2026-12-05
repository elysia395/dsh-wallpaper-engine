/**
 * frames-orphan-sweep.js —— `cache/frames/` 的**孤儿回收**（帧缓存族的清扫器）。
 *
 * ## 为什么不能按体积 / mtime-LRU 裁剪
 *
 * `frames/` 里三类产物的键都是 `cacheKeyFor(ns, abs, mtime)` = `<ns>_<sha256(abs) 前 16 hex>_<mtime>`
 * （`lib/cache-keys.js`）。键**不可逆**（该模块不变量 2：清理一律按子目录整删、读侧一律现算），
 * 所以「这份产物还能不能被命中」只能靠**枚举全部源、现算键**得出。
 *
 * 按体积 LRU 删会误删在用产物：一份「一年前抓帧、之后再没重抓」的壁纸，最旧的那份恰恰是
 * **在用**的那份。GPU 帧被删 = `/scene-frame` 404 → 回落作者预览图 / 空态，**只有实时渲染重新
 * 抓帧才自愈**（关掉实时渲染的用户就是可见降级）。
 *
 * ## 做法
 *
 * 清扫时枚举全部 scene 源（WE 库 + 上传库，两者都会发 scene-frame / scene-video / scene-audio
 * token），现算三族键得到「仍可命中集合」，**只删集合外的产物**。体积上限退化为「孤儿之间的
 * 排序规则」（按 mtime 旧→新）。
 *
 * ## 安全底线（任何一条不满足都宁可留着垃圾）
 *
 *   1. **枚举 / stat 失败 ⇒ 整轮不清**。源集合缺一个就会把在用产物当孤儿删掉，所以「读不到」
 *      一律不等于「没有」—— 这与 `lib/fs-paths.js` 的 `isContainedRealStrict` 同一条纪律。
 *   2. **源集合为空 ⇒ 整轮不清**（同上：无法证明任何产物是孤儿）。
 *   3. **源集合不完整 ⇒ 整轮不清**（`expectedSourceCount` 对不上时）。
 *   4. **永不碰 `live-frames/`**：它的键 `<customIdFromAbs(abs)>.jpg` **不含 mtime**，写盘是原地
 *      覆盖（`lib/media/live-frame.js`），源变化不产生新文件 —— 按 LRU 淘汰它，删掉的恰恰是
 *      最久没重抓、因而最可能仍在用的启动垫底图。
 *   5. **永不删本进程在途临时名**（`.tmp<pid><6 位序号>`，`lib/kernel/config.js` 的 `atomicTmpPath`）——
 *      删掉会打断正在写的抓帧 / 提取。
 *   6. **保守**：只删「能证明是死键」的名字（现键形态但不在在用集合里）+「现键构造器永远产不出」
 *      的已知旧形态（`lf1_` 前缀 / base64 键体）。**不删「一切不在白名单里的」**，以免误删用户
 *      自己放进来的东西或未来版本前缀的产物。
 *
 * ## 依赖纪律
 *
 * 本模块只 import `node:*` 与相对路径；**绝不** import `lib/index.js`（依赖全部由调用方显式注入）。
 */
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createSteamDiscoveryKit } from '../steam-discovery.js';
import { createWallpaperScanKit } from '../wallpaper-scan.js';
import { createUploadDirKit } from '../upload-dir.js';
import { isContainedRealStrict, isAbsentFsError, extOf } from '../fs-paths.js';

/** 现键形态：`^(lf2|sv1|sa1)_[0-9a-f]{16}_\d+(后缀)$`。不在在用集合里的**才**是可删死键。 */
const LIVE_KEY_RE = /^(lf2|sv1|sa1)_[0-9a-f]{16}_\d+(?:_gpu\.png|\.mp4|\.(?:mp3|ogg|oga|wav|m4a|flac|aac))$/;
/**
 * 已知旧形态（现键构造器**永远产不出**）—— v1.3.4 之前键体是 base64(绝对路径)，前缀是 `lf1_`。
 *
 * 实测（本机真实 `cache/frames/`）：升版后留下 4 份旧键共 21.5 MB，其中 3 份是
 * `sa1_RDpcU3RlYW1c…` 形态 —— 前缀是**当前**的 `sa1_`，只有键体是旧的。只认 `lf1_` 前缀会
 * 漏掉它们，于是这批垃圾永远留着。
 *
 * 判据要**可证**而不是"看着像"：键体必须能 base64 解码成一条**绝对路径**且往返一致。
 * 现键体是 16 位 hex，解码出来是乱码、往返也对不上 ⇒ 两者不会混淆。
 * @param {string} name
 * @returns {boolean}
 */
function isLegacyKeyName(name) {
  if (/^lf1_/.test(name)) return true;
  const m = /^(?:lf1|lf2|sv1|sa1)_(.+?)_(\d+)(?:_gpu\.png|\.mp4|\.(?:mp3|ogg|oga|wav|m4a|flac|aac))$/.exec(name);
  if (!m) return false;
  const body = m[1];
  if (/^[0-9a-f]{16}$/.test(body)) return false;   // 现键体：不是旧形态
  let decoded;
  try { decoded = Buffer.from(body, 'base64').toString('utf8'); } catch { return false; }
  if (!decoded) return false;
  // 必须往返一致（排除"恰好能解码的乱码"）且看起来是绝对路径（盘符 / UNC / POSIX）。
  const roundTrip = Buffer.from(decoded, 'utf8').toString('base64').replace(/=+$/, '');
  if (roundTrip !== body.replace(/=+$/, '')) return false;
  return /^[a-zA-Z]:[\\/]/.test(decoded) || /^\\\\/.test(decoded) || /^\//.test(decoded);
}
/** 本进程在途临时名后缀：`.tmp<pid><6 位序号>`。 */
const ownTmpRe = () => new RegExp('\\.tmp' + process.pid + '\\d*$');

/** 三族命名空间与它们各自可能的后缀（与三个键构造点一致）。 */
const NS_SUFFIXES = /** @type {Array<[string, string[]]>} */ ([
  ['lf2', ['_gpu.png']],
  ['sv1', ['.mp4']],
  ['sa1', ['.mp3', '.ogg', '.oga', '.wav', '.m4a', '.flac', '.aac']],
]);

/**
 * 建一套**严格模式**的源枚举器：任何 I/O 失败都抛（⇒ 回收整轮放弃），而不是像生产扫描那样
 * 静默跳过。
 *
 * 为什么必须自己建一套、而不是复用内核那两套：生产扫描的口径是「读不到就当没有」—— 对**放行**
 * 方向安全（少列一张壁纸只是列表里少一条）。但回收是**删除**方向：把「读不到」当成「这个源不
 * 存在」，就会把它名下的在用产物判成孤儿删掉。所以这条链路要的是相反的保证。
 *
 * ⚠️ 这也意味着**枚举比生产扫描贵**（任何一次失败都要整轮重来）。回收每 3 秒后的启动清扫只跑
 * 一次，且整轮放弃的代价只是「垃圾留着」，因此这个取舍是对的。
 *
 * @param {object} deps
 * @param {string} deps.WE_APPID 工坊 appid（`steamapps/workshop/content/<appid>`）
 * @param {() => string} deps.uploadDir 上传库目录（访问器：运行期可被 /upload-dir 改写）
 * @returns {() => Promise<Array<{type?:string, fileAbs?:string}>>} 抛错即整轮放弃
 */
export function createStrictSourceEnumerator(deps) {
  const { WE_APPID, uploadDir } = deps;
  /** 严格钩子：一律抛 ⇒ 任何**枚举**失败都让整轮失败。 */
  const onIoError = (e) => { throw e; };
  const containedReal = isContainedRealStrict;

  /**
   * 存在性探测用**宽口径**（读不到一律当「不存在」），与严格枚举分工：
   *
   *   · **探测**（`pathExistsP`）问的是「这个候选路径在不在」—— 候选清单里本来就有一堆
   *     猜想出来的路径（`E:\SteamLibrary`、WSL 的 `/mnt/x`、各盘符下的 Steam 根）。把
   *     「读不到」当成「不在」在这里是**对的**：一个不存在的盘符本来就该被跳过。
   *     实测：沙箱里 `stat('E:\\SteamLibrary')` 回的是 `UNKNOWN` 而不是 `ENOENT`
   *     （整个卷不存在），若按严格口径抛，回收会**永远跑不起来**。
   *   · **枚举**（`readdir` / `readProjectP` / `stat` 真实源）问的是「已确认存在的目录里
   *     有哪些壁纸」—— 那里读不到就必须整轮放弃，否则漏掉一个源就会把在用产物判成孤儿。
   *     这条由 `onIoError` 与 `containedReal` 承担，不是这里。
   */
  const pathExistsP = async (p) => { try { await stat(p); return true; } catch { return false; } };
  const isFileP = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };
  const isDirectoryP = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };

  const discovery = createSteamDiscoveryKit({ WE_APPID, pathExistsP, onIoError });
  const scan = createWallpaperScanKit({
    WE_APPID, pathExistsP, isFileP, isDirectoryP, extOf,
    schemeToCss: (v) => String(v == null ? '' : v),
    onIoError, containedReal,
  });
  const uploads = createUploadDirKit({
    defaultUploadDir: uploadDir, resolveUploadDir: uploadDir,
    ensureDir: () => {}, pathExistsP,
    moveFileP: async () => true, enqueueConfigWrite: async (fn) => fn(),
    readConfig: () => ({}), writeConfig: () => {},
    readProjectP: scan.readProjectP, resolveSceneMainFileP: scan.resolveSceneMainFileP,
    SCAN_CHUNK: scan.SCAN_CHUNK,
    onIoError, containedReal,
  });

  return async function enumerateSourcesP() {
    const out = [];
    // ⚠️ `enumerateWallpapersAsync(installDir, libraryDirs)` 要**显式给这两个参数**（内核的
    // 调用点是从内核自己的发现族取的）；这里自建一套严格实例，所以自己推导一次。
    const installDir = await discovery.locateWallpaperEngineP();
    const libraryDirs = await discovery.owningLibrariesP();
    const fromLibrary = await scan.enumerateWallpapersAsync(installDir, libraryDirs);
    for (const w of fromLibrary) out.push({ type: w.type, fileAbs: w.fileAbs });
    const fromUploads = await uploads.enumerateUploadsP(uploadDir());
    for (const w of fromUploads) out.push({ type: w.type, fileAbs: w.fileAbs });
    return out;
  };
}

/**
 * 建一次孤儿回收套件。
 *
 * @param {object} deps
 * @param {() => string} deps.frameCacheDir 帧缓存目录（`cacheBaseDir()/frames`）
 * @param {() => Promise<Array<{type?:string, fileAbs?:string}>>} deps.enumerateSourcesP
 *   枚举全部**源**（WE 库 + 上传库）；只取 `type === 'scene'` 且有 `fileAbs` 的。
 *   **抛错 ⇒ 整轮不清**（用 `createStrictSourceEnumerator` 建，或守卫注入）。
 * @param {(ns:string, abs:string, mtime:number) => string} deps.cacheKeyFor 键派生（唯一真源）
 * @param {number} [deps.expectedSourceCount] 期望的源条数；给定时对不上就整轮放弃
 * @param {number} [deps.maxBytes] 单轮删除量上限；超限只在**孤儿之间**按 mtime 旧→新删
 * @param {number} [deps.minAgeMs] 刚写出的产物不删（可能是在途任务的产物）
 */
export function createFramesOrphanSweepKit(deps) {
  const {
    frameCacheDir, enumerateSourcesP, cacheKeyFor,
    expectedSourceCount, maxBytes = Infinity, minAgeMs = 0,
  } = deps;

  /**
   * 现算「仍可命中集合」：每个 scene 源 × 三族命名空间 × 各自的后缀。
   *
   * 源 stat 失败的两种情况要分开：
   *   · **真的不存在**（`ENOENT` / `ENOTDIR`）：枚举与本次 stat 之间源被删了（并发删壁纸 /
   *     工坊更新）。它的产物确实再也不会被命中，但本轮**不删** —— 少一个源就少一批「在用」
   *     键，在用集合不完整时删孤儿不安全。整轮放弃，等下一轮源集合稳定了再收。
   *   · **其它 I/O 错误**（EACCES / EBUSY / UNKNOWN）：同样整轮放弃（读不到 ≠ 没有）。
   * 两条都走「整轮放弃」，所以这里统一抛，由 `sweepP` 记成 `skipped`。
   */
  async function liveKeySet(sources) {
    const live = new Set();
    for (const w of sources) {
      if (!w || w.type !== 'scene' || typeof w.fileAbs !== 'string' || !w.fileAbs) continue;
      let st;
      try { st = await stat(w.fileAbs); }
      catch (e) {
        // 「不存在」与「读不到」在这里同属整轮放弃；区分只为了让日志说清原因。
        // `cause` 带原错误：排查时能看到真正的 errno，而不是只看到这句包装文案。
        throw new Error((isAbsentFsError(e) ? '源在枚举后被删除：' : '源读取失败：') + w.fileAbs + ' — ' + String((e && e.message) || e), { cause: e });
      }
      const mtime = st.mtimeMs;
      for (const [ns, suffixes] of NS_SUFFIXES) {
        const key = cacheKeyFor(ns, w.fileAbs, mtime);
        for (const sfx of suffixes) live.add(key + sfx);
      }
    }
    return live;
  }

  /**
   * 跑一轮孤儿回收。
   * @returns {Promise<{skipped:boolean, reason?:string, removed:number, bytes:number, scanned:number}>}
   */
  async function sweepP() {
    const dir = frameCacheDir();
    /** @type {string[]} */
    let names;
    try { names = await readdir(dir); } catch { return { skipped: false, removed: 0, bytes: 0, scanned: 0 }; }

    // ── 源集合：任何不完整都整轮放弃 ────────────────────────────────────────
    /** @type {Array<{type?:string, fileAbs?:string}>} */
    let sources;
    try { sources = await enumerateSourcesP(); }
    catch (e) { return { skipped: true, reason: 'enumerate-failed: ' + String((e && e.message) || e), removed: 0, bytes: 0, scanned: names.length }; }

    if (!Array.isArray(sources)) {
      return { skipped: true, reason: 'enumerate-returned-non-array', removed: 0, bytes: 0, scanned: names.length };
    }
    if (sources.length === 0) {
      return { skipped: true, reason: 'no-sources', removed: 0, bytes: 0, scanned: names.length };
    }
    if (typeof expectedSourceCount === 'number' && sources.length !== expectedSourceCount) {
      return { skipped: true, reason: 'source-count-mismatch: ' + sources.length + ' ≠ ' + expectedSourceCount, removed: 0, bytes: 0, scanned: names.length };
    }

    /** @type {Set<string>} */
    let live;
    try { live = await liveKeySet(sources); }
    catch (e) { return { skipped: true, reason: 'source-stat-failed: ' + String((e && e.message) || e), removed: 0, bytes: 0, scanned: names.length }; }

    // ── 分拣：死键 / 旧形态 / 不动 ──────────────────────────────────────────
    const ownTmp = ownTmpRe();
    const now = Date.now();
    /** @type {Array<{name:string, size:number, mtime:number}>} */
    const orphans = [];
    let scanned = 0;
    for (const name of names) {
      scanned++;
      if (ownTmp.test(name)) continue;            // 底线 5：在途临时名永不删
      if (live.has(name)) continue;                // 在用产物：一格不动
      const isLiveForm = LIVE_KEY_RE.test(name);
      const isLegacy = isLegacyKeyName(name);
      if (!isLiveForm && !isLegacy) continue;      // 底线 6：未知形态不动（用户文件 / 未来前缀）
      let st;
      try { st = await stat(join(dir, name)); } catch { continue; }
      if (!st.isFile()) continue;
      if (minAgeMs > 0 && now - st.mtimeMs < minAgeMs) continue;  // 刚写出的可能是在途产物
      orphans.push({ name, size: st.size, mtime: st.mtimeMs });
    }

    // ── 删除：孤儿**全部**回收；给了上限时，超限才按 mtime 旧→新多删到上限以内 ──
    // （上限只作用在**孤儿之间**；在用产物从不参与排序，也永不因上限被删）
    //
    // 为什么这里**没有** pruneCacheDirBySize 那条「永不删最新的一份」：那条纪律保护的是
    // 「猜不准谁在用」的体积裁剪（最新那份可能刚写、正在被读）。这里的孤儿是**证明过的死键**
    // —— 它的源已不存在，或源的 mtime 已变（现算的键对不上）⇒ 再没有任何读侧能命中它。
    // 上限在这里只用来**限制单轮删除量**（超大目录里避免一次删掉上万个文件卡住启动）。
    orphans.sort((a, b) => a.mtime - b.mtime);
    let total = orphans.reduce((s, o) => s + o.size, 0);
    let removed = 0;
    let bytes = 0;
    for (const o of orphans) {
      // 给了上限且孤儿总量已降回上限以内 ⇒ 停（剩下的都是较新的）。
      // `maxBytes` 缺省 = 不设上限 ⇒ 孤儿全部回收。
      if (maxBytes !== Infinity && total <= maxBytes) break;
      try { await unlink(join(dir, o.name)); } catch { continue; }
      total -= o.size;
      removed++;
      bytes += o.size;
    }
    return { skipped: false, removed, bytes, scanned };
  }

  return { sweepP };
}
