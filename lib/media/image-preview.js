/**
 * image-preview.js — 自定义上传**图片**的缩略图族（按需 ffmpeg 缩放 + 磁盘缓存 + 并发闸，
 *）。
 *
 * ══ 为什么需要它 ══════════════════════════════════════════════════════════════
 * 上传图片**不能直接把自己当 preview**（`/preview/<token>` = 原图）。壁纸库卡片只有
 * 92px 高、列宽 ~120–160px，却让浏览器下载并解码一张 8064×5376（43 MP、17 MB）的原图；
 * 一页 24 张就是 ~400 MB 传输 + 24 × 43 MP 解码（解码后 ~165 MB RGBA/张）⇒ 同一个渲染
 * 进程里的整个 GUI（点击 / 滚动 / 重渲染）全部排队，表现为"翻到含大图那几页就卡死"。
 *
 * 缩略图把每张压到 ~10 KB 量级（320px 宽 JPEG），卡片只解 0.1 MP ⇒ 卡顿消失；
 * 原图与 `/media` 一个字节都不动，点开播放仍是原画质。
 *
 * ══ 契约 ══════════════════════════════════════════════════════════════════════
 * deps：
 *   · pluginDataDir()      → 插件数据目录（缩略图落 `<它>/thumbs/`）
 *   · ensureDirOnce(dir)   → memo 化的 mkdirSync（转码套件里那份共享实现）
 *   · transcodeKit         → 只借 `resolveFfmpeg` / `spawnFfmpeg`（不自带供给链，避免成环）
 *
 * 返回面：`imageThumbDir()` · `imageThumbPath(abs)` · `ensureImagePreview(abs, opts)` ·
 *         `warmImagePreviews(absList, logFn)` · `pruneImagePreviewCache()` · `IMAGE_PREVIEW_WIDTH`
 * 另有模块级纯函数 `previewThumbSources(wallpapers, mediaMap)`：清单 → 可预热源图列表
 *   （只认 `/preview/<token>[?v=]`、排除 `/video-preview/`、图片扩展名白名单、绝对路径去重）。
 * 清单保护记录（`<thumbs>/inventory.json`，内部文件，不对外暴露）：`warmImagePreviews` 每次
 *   收到清单源图列表时，把「清单内源图对应的缩略图文件名」落盘（`{ v: 1, thumbs: [...] }`），
 *   `pruneImagePreviewCache` 靠它识别清单内条目。
 *
 * 不变量：
 *   · **缓存键含 size + mtime**：替换源图 ⇒ 键变 ⇒ 重新生成，不会把旧缩略图端出去。
 *   · **同一个键的并发请求共享一次生成**（in-flight 表）：一页 24 张卡片会同时问同一个
 *     源（兜底路径 / 重试），不合并就是 24 次 ffmpeg。
 *   · **失败一律返回 null，绝不抛给路由**：调用方据此回落原图（换机器 / 没装 ffmpeg /
 *     源文件是畸形图片都要能退化成"慢一点但可用"）。
 *   · **产出判定是 spawn 正常返回且内容非空/JPEG 魔数正确**，不是"文件存在"——失败那次
 *     可能在盘上留 0 字节残片，拿它 rename 发布会留下永久坏图。失败记短 TTL 负缓存，
 *     临时名每次唯一；正式缓存命中也要过同一有效性校验（陈旧残片会重新生成）。
 *   · **缩略图不放 `<cacheDir>/`**：那里会被 cache-prune 按体积/年龄扫，把缩略图当垃圾
 *     清掉。它们是**派生但稳定**的资产（源图在就在），放插件数据目录。
 *   · **缓存上限与库存对齐（#532 S1-4）**：`pruneImagePreviewCache` 的上限 =
 *     `max(IMAGE_PREVIEW_CACHE_MAX, 当前清单的缩略图名数)`，清单内的缩略图**永不淘汰**，超出的
 *     名额只从清单外旧条目按 mtime-LRU 扣。清单记录缺失/损坏（升级后首次启动、尚未 rescan）
 *     ⇒ 本轮不清——绝不拿旧 512 上限误删清单内已有预览；写下记录后的下一轮恢复有界收敛。
 *   · **预热默认覆盖全库**：`DSH_WE_PREVIEW_WARM_MAX` 未显式设置视为 0（不设限），否则大库
 *     后半段永远要现场 spawn、滚动仍会卡；显式 N>0 仍截断（按需路径兜底），显式 0 兼容旧语义。
 *   · 本模块只 import `node:*` 与相对路径，**绝不** import `lib/index.js`（会成环）。
 */

import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { readFile as fspReadFile, stat as fspStat, writeFile as fspWriteFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

/**
 * 缩略图宽度上限（px）。卡片最宽约 160 CSS px，按 2× 屏给到 320 —— 再大只是浪费带宽，
 * 再小在高 DPI 上会糊。写进缓存键 ⇒ 以后调这个值会让旧缩略图自然失效（不会端糊图）。
 */
const IMAGE_PREVIEW_WIDTH = 320;
/** 并发生成闸：一页 24 张同时打开时，别一次 spawn 24 个 ffmpeg 把机器压住。
 *   环境变量可配（`DSH_WE_PREVIEW_CONCURRENCY`，clamp 1–8）；默认 **1**：
 *   双并发才是 90% CPU 尖峰的来源，单并发 + 间歇 ~20-25%；验收线是「冷缓存滚动时
 *   CPU 峰值 < 50%」—— 默认 2 与那条线自相矛盾。代价只是冷缓存首批略慢
 *   （GIF 抽首帧实测 ~150ms/张），想更快清完仍可把闸放大。 */
const IMAGE_PREVIEW_MAX_CONCURRENT = (() => {
  const n = parseInt(process.env.DSH_WE_PREVIEW_CONCURRENCY || '', 10);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(8, n));
})();
/** 磁盘缓存基础上限（文件个数）。一张 ~10 KB ⇒ 512 个约 5 MB。库存图片更多时由
 *  `pruneImagePreviewCache` 按「当前清单张数」动态放大（#532 S1-4），不再固定截在 512。 */
const IMAGE_PREVIEW_CACHE_MAX = 512;
/** 后台预热的张间呼吸间隔（毫秒）：串行 + 每张**真生成**后歇 100ms，把 ffmpeg 的持续占用
 *  压到"桌面共存"水平（实测双并发才是 90% CPU 尖峰的来源；单并发 + 间歇 ~20-25%）。
 *  `DSH_WE_PREVIEW_WARM_GAP_MS` 可调。 */
const IMAGE_PREVIEW_WARM_GAP_MS = (() => {
  const n = parseInt(process.env.DSH_WE_PREVIEW_WARM_GAP_MS || '', 10);
  return Number.isFinite(n) && n >= 0 && n <= 5000 ? n : 100;
})();
/** 预热冷却期：一轮跑完后这个时间内不再重跑（重扫触发也跳过）——预热幂等，
 *  但几百张 statSync 白跑也没意义。 */
const IMAGE_PREVIEW_WARM_COOLDOWN_MS = 10 * 60 * 1000;
/** 单轮预热条目上限。**默认 0 = 不设限**（#532 S1-4）：缓存上限对齐库存后，若仍按 512 截断，
 *  大库滚到后半段还得现场 spawn ffmpeg，仍会卡。`DSH_WE_PREVIEW_WARM_MAX=N`（N>0）仍截断，
 *  超出部分留给按需路径；显式 0 与未设置同义。 */
const IMAGE_PREVIEW_WARM_MAX = (() => {
  const n = parseInt(process.env.DSH_WE_PREVIEW_WARM_MAX || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
})();
/** 单张缩略图任务的预算：默认单并发下不能一张坏图把整轮用户请求拖满一分钟。 */
const IMAGE_PREVIEW_JOB_TIMEOUT_MS = (() => {
  const n = parseInt(process.env.DSH_WE_PREVIEW_JOB_TIMEOUT_MS || '', 10);
  return Number.isFinite(n) && n >= 100 && n <= 60000 ? n : 20 * 1000;
})();
/** 同一源图的失败短 TTL：挡住坏图被反复重试，又不会长期屏蔽短暂的瞬态失败。 */
const IMAGE_PREVIEW_FAILURE_TTL_MS = (() => {
  const n = parseInt(process.env.DSH_WE_PREVIEW_FAILURE_TTL_MS || '', 10);
  return Number.isFinite(n) && n >= 0 && n <= 300000 ? n : 30 * 1000;
})();
const IMAGE_PREVIEW_FAILURE_MAX = 512;
/** 清单保护记录计算缩略图名时，异步 stat 的有界并发（与扫描链 SCAN_CHUNK 同一纪律）。 */
const RECORD_STAT_CHUNK = 32;

/**
 * 缩略图文件名（同 `imageThumbPath` 的 key）：绝对路径 + size + round(mtime) + 宽度。
 * 同步路径与异步的清单保护记录共用这一份哈希，避免两套 key 口径漂移。
 */
function imageThumbFileName(abs, size, mtime) {
  const key = createHash('sha256')
    .update(String(abs) + '|' + size + '|' + mtime + '|ip1|' + IMAGE_PREVIEW_WIDTH)
    .digest('hex').slice(0, 24);
  return 'ip_' + key + '.jpg';
}

/**
 * 一个可发布的缩略图必须是非空、以 JPEG SOI（FF D8 FF）开头的普通文件。
 * 只判 existsSync 会把 0 字节/截断残片当作有效缓存，之后永久命中坏图。
 */
function isUsableThumbFile(p) {
  try {
    const st = statSync(p);
    if (!st.isFile() || st.size < 4) return false;
    const fd = openSync(p, 'r');
    try {
      const head = Buffer.alloc(3);
      const n = readSync(fd, head, 0, 3, 0);
      return n === 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    } finally { closeSync(fd); }
  } catch { return false; }
}

/**
 * 清单 → 可预热的源图绝对路径。**只认卡片缩略图路由** `/preview/<token>`：
 *   · `/video-preview/<token>` 走视频预览管线（token 指向**视频文件本身**），按图片预热只会
 *     白抽一帧、落一个永远不会被服务的 thumbs 条目；
 *   · URL 源（Bing / 直链）的 preview 带 `?v=<lastFetchedAt>` 版本号（lib/inventory.js 的
 *     mediaVersion）⇒ 先剥 `?` / `#` 再查表，否则整类条目会被静默跳过、首开照旧现场生成；
 *   · 扩展名白名单与 `/preview` 路由（packages/media-bridge/lib/routes/media-bytes.js）同口径：
 *     非图片源路由本来就不做缩略图，这里也不该为它 spawn ffmpeg。
 * 缺映射（已裁剪 / 失效）与非图片条目静默跳过；返回**绝对路径去重**后的列表。
 * @param {{preview?: string|null}[]} wallpapers 清单条目（lib/inventory.js 的载荷）
 * @param {Map<string, string>} mediaMap token → 绝对路径
 * @returns {string[]}
 */
export function previewThumbSources(wallpapers, mediaMap) {
  const out = [];
  const seen = new Set();
  for (const w of (Array.isArray(wallpapers) ? wallpapers : [])) {
    if (!w || !w.preview) continue;
    // 只认 `/preview/<token>`：`/video-preview/<token>` 里 "preview" 前面是 "-"，不匹配。
    const m = /\/preview\/([A-Za-z0-9_-]+)(?:[?#]|$)/.exec(String(w.preview));
    if (!m) continue;
    const abs = mediaMap.get(m[1]);
    if (!abs || seen.has(abs)) continue;
    if (!/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(abs)) continue;
    seen.add(abs);
    out.push(abs);
  }
  return out;
}

export function createImagePreviewKit(deps) {
  const { pluginDataDir, ensureDirOnce, transcodeKit } = deps;
  const { resolveFfmpeg, spawnFfmpeg } = transcodeKit;

  function imageThumbDir() { return ensureDirOnce(join(pluginDataDir(), 'thumbs')); }

  /** 缓存路径：键 = 绝对路径 + size + mtime + 目标宽度（换源 / 换宽度都自然失效）。 */
  function imageThumbPath(abs) {
    let size = 0, mtime = 0;
    try { const st = statSync(abs); size = st.size; mtime = Math.round(st.mtimeMs); } catch { /* ignore */ }
    return join(imageThumbDir(), imageThumbFileName(abs, size, mtime));
  }

  let active = 0;
  // 两列等待：**用户请求永远优先**（waiters），预热排在另一列（warmWaiters）。
  // 闲时预热如果不让路，一次重扫会把几百个 warm 生成塞进同一列 FIFO，
  // 用户此刻打开面板的真实缩略图请求就得排到队尾 —— "预热把首开变得更慢"。
  // release 先派用户列，空了才轮到预热列；预热自身串行（见 warmImagePreviews），
  // 于是预热稳态并发 = 1，且随时被用户请求插队。
  const waiters = [];
  const warmWaiters = [];
  function acquire(warm) {
    if (active < IMAGE_PREVIEW_MAX_CONCURRENT) { active += 1; return Promise.resolve(); }
    return new Promise((resolve) => { (warm ? warmWaiters : waiters).push(resolve); });
  }
  function release() {
    const next = waiters.shift() || warmWaiters.shift();
    if (next) next(); else active -= 1;
  }

  const INFLIGHT = new Map();
  const FAILED = new Map();
  let tmpSeq = 0;
  function markThumbFailure(out) {
    FAILED.set(out, Date.now());
    if (FAILED.size > IMAGE_PREVIEW_FAILURE_MAX) {
      const first = FAILED.keys().next().value;
      if (first !== undefined) FAILED.delete(first);
    }
  }
  function failureIsFresh(out) {
    const at = FAILED.get(out);
    if (at === undefined) return false;
    if (Date.now() - at < IMAGE_PREVIEW_FAILURE_TTL_MS) return true;
    FAILED.delete(out);
    return false;
  }
  /**
   * 确保某个源图有缩略图，返回缩略图绝对路径；失败返回 null（调用方回落原图）。
   * @param {string} abs 源图绝对路径
   * @param {{warm?: boolean}} [opts] warm=true 走预热让路队列（用户请求优先）
   */
  async function ensureImagePreview(abs, opts) {
    if (!abs) return null;
    const warm = Boolean(opts && opts.warm);
    let out;
    try { out = imageThumbPath(abs); } catch { return null; }
    if (existsSync(out) && isUsableThumbFile(out)) return out;
    const pending = INFLIGHT.get(out);
    if (pending) return pending;
    if (failureIsFresh(out)) return null;
    const job = (async () => {
      await acquire(warm);
      let tmp = null;
      let ff;
      try {
        // 排队期间同键的兄弟可能已经产出；已存在但不是有效 JPEG 的残片不能命中。
        if (existsSync(out) && isUsableThumbFile(out)) return out;
        try { ff = await resolveFfmpeg(null); } catch { return null; /* 全局供给失败不是源图的错，不写负缓存 */ }
        // 临时名必须唯一：旧实现的 out + '.tmp' + pid 在崩溃/并发后可能被旧残片顶替。
        tmpSeq += 1;
        tmp = out + '.tmp' + process.pid + '-' + tmpSeq + '-' + randomBytes(4).toString('hex');
        // 短边等比缩到 320 以内，保持偶数高度（JPEG 友好；`-2` 让 ffmpeg 自己取整）。
        // `-update 1` + image2：单帧输出；`-q:v 5` 约 10 KB/张（320px）。
        await spawnFfmpeg(ff, [
          '-y', '-hide_banner', '-nostdin',
          '-i', abs,
          '-frames:v', '1', '-an',
          '-vf', `scale='min(${IMAGE_PREVIEW_WIDTH},iw)':-2`,
          '-q:v', '5',
          '-update', '1', '-f', 'image2', tmp,
        ], IMAGE_PREVIEW_JOB_TIMEOUT_MS, {});
        // 成功返回后仍要校验产出：0 字节 / 截断 / 非 JPEG 内容一律不发布。
        if (!isUsableThumbFile(tmp)) throw new Error('image preview produced no usable JPEG');
        renameSync(tmp, out);
        FAILED.delete(out);
        return out;
      } catch {
        if (ff !== undefined) markThumbFailure(out);
        if (tmp) { try { unlinkSync(tmp); } catch { /* ignore */ } }
        return null;
      } finally {
        release();
      }
    })();
    INFLIGHT.set(out, job);
    const cleanup = () => { if (INFLIGHT.get(out) === job) INFLIGHT.delete(out); };
    job.then(cleanup, cleanup);
    return job;
  }

  /** 清单保护记录文件名（放 thumbs 目录内；不匹配 `ip_*.jpg`，prune 与任何清扫都不碰它）。 */
  const INVENTORY_RECORD_FILE = 'inventory.json';

  /**
   * 按当前清单源图异步算缩略图文件名（与 imageThumbPath 同 key）。有界并发
   * `fs.promises.stat`，避免 rescan 收尾时为全库做 N 次同步 stat 阻塞事件循环。
   * stat 失败沿用 imageThumbPath 的 size=0/mtime=0 口径（名字不会命中有效缩略图）。
   * @returns {Promise<{ names: string[] }>}
   */
  async function thumbPathsForInventory(absList) {
    const names = [];
    const seen = new Set();
    for (let i = 0; i < absList.length; i += RECORD_STAT_CHUNK) {
      const chunk = absList.slice(i, i + RECORD_STAT_CHUNK);
      const got = await Promise.all(chunk.map(async (abs) => {
        let size = 0;
        let mtime = 0;
        try {
          const st = await fspStat(abs);
          size = st.size;
          mtime = Math.round(st.mtimeMs);
        } catch { /* 源图读不到：与同步 imageThumbPath 同口径（0/0） */ }
        return { abs, name: imageThumbFileName(abs, size, mtime) };
      }));
      for (const { abs, name } of got) {
        if (typeof abs !== 'string') continue;
        if (seen.has(name)) continue;
        seen.add(name);
        names.push(name);
      }
    }
    names.sort();
    return { names };
  }

  /**
   * 清单保护集合（#532 S1-4）：`warmImagePreviews` 收到清单源图列表时写入，记录当前清单每张
   * 图**对应的缩略图文件名**（不管缩略图是否已生成）。`pruneImagePreviewCache` 读它。
   * 缺失/损坏 ⇒ 返回 null（调用方据此保守跳过本轮 prune）。
   */
  function readProtectedThumbs() {
    try {
      const raw = JSON.parse(readFileSync(join(imageThumbDir(), INVENTORY_RECORD_FILE), 'utf8'));
      if (!raw || raw.v !== 1 || !Array.isArray(raw.thumbs)) return null;
      return new Set(raw.thumbs.filter((n) => typeof n === 'string' && /^ip_[0-9a-f]+\.jpg$/.test(n)));
    } catch { return null; }
  }

  // 记录写入串行化：两次 rescan 的清单可能重叠，后发起的那份必须最后落盘（旧清单不得覆盖新清单）。
  let recordChain = Promise.resolve();

  /**
   * 把当前清单（源图绝对路径列表）映射成受保护缩略图文件名并落盘；内容没变不写。
   * 异步 stat（有界并发）+ 异步读写，不阻塞事件循环。
   */
  function recordProtectedInventory(absList) {
    if (!Array.isArray(absList)) return Promise.resolve(null);
    const run = recordChain.then(async () => {
      try {
        const { names } = await thumbPathsForInventory(absList);
        const text = JSON.stringify({ v: 1, thumbs: names });
        try {
          const file = join(imageThumbDir(), INVENTORY_RECORD_FILE);
          let prev = null;
          try { prev = await fspReadFile(file, 'utf8'); } catch { /* 缺失/不可读：往下尝试写 */ }
          if (prev !== text) await fspWriteFile(file, text);
        } catch { /* 记录写不了不影响预热与按需路径；prune 遇缺失记录保守跳过 */ }
        return true;
      } catch { return null; }
    });
    recordChain = run.then(() => undefined, () => undefined);
    return run;
  }

  /**
   * 清单感知裁剪（#532 S1-4）：上限 = `max(IMAGE_PREVIEW_CACHE_MAX, 当前清单缩略图名数)`；
   * 清单内的缩略图**永不淘汰**（否则大库来回滚会「生成→淘汰→再生成」）；超限时从**清单外**
   * 最旧条目起按 mtime-LRU 淘汰；若仍超（防御：清单记录落后于盘上文件）再按 LRU 收敛，保证有界。
   * 清单记录缺失/损坏 ⇒ 本轮不清（升级后首次启动、尚未 rescan）：不能拿旧的 512 上限误删清单内
   * 已有预览；写下记录后的下一次启动清扫恢复有界。
   */
  function pruneImagePreviewCache() {
    let names;
    try { names = readdirSync(imageThumbDir()); } catch { return; }
    const protectedThumbs = readProtectedThumbs();
    if (protectedThumbs === null) return;
    const files = names.filter((n) => n.startsWith('ip_') && n.endsWith('.jpg'));
    const limit = Math.max(IMAGE_PREVIEW_CACHE_MAX, protectedThumbs.size);
    if (files.length <= limit) return;
    const ranked = files.map((n) => {
      const p = join(imageThumbDir(), n);
      let mtime = 0; try { mtime = statSync(p).mtimeMs; } catch { /* keep 0 */ }
      return { p, mtime, keep: protectedThumbs.has(n) };
    }).sort((a, b) => b.mtime - a.mtime);
    let remain = ranked.length;
    for (let i = ranked.length - 1; i >= 0 && remain > limit; i -= 1) {
      if (ranked[i].keep) continue;
      try { unlinkSync(ranked[i].p); remain -= 1; } catch { /* ignore */ }
    }
    // 只做一轮「非保护项」的尽力删除：删除失败（被占用/权限）就留在盘上，下一轮再收；
    // 绝不为了凑上限去删 keep=true 的清单内缩略图（旧实现的兜底第二轮会误删）。
  }

  let lastWarmAt = 0;
  // 单飞：同一时刻只允许一轮。今天唯一的调用方（清单 rescan，见 lib/inventory.js）已被
  // rescanOnce 单飞，这里再兜一层 —— 将来多一个调用方也不会把"稳态并发 = 1"变成 2。
  let warmRound = null;
  /**
   * 后台串行预热：把清单里这批源图的缩略图提前生成好，面板第一次打开就是热态。
   * 串行、走**让路队列**（用户请求永远优先）、**真生成**一张才歇 GAP 毫秒；
   * `DSH_WE_PREVIEW_WARM=0` 可整体关闭。单张失败静默 —— 预热是优化，坏一张不该打断整轮。
   * @param {string[]} absList 源图绝对路径（调用方已去重；本函数只对缺缩略图的条目 spawn）
   * @param {(msg: string) => void} [logFn]
   * @returns {Promise<number>} 本轮**真生成**的张数（已热条目不计，也不占呼吸间隔）
   */
  async function warmImagePreviews(absList, logFn) {
    // #532 S1-4：清单本身先落成保护记录 —— 即使预热被关闭/冷却/单飞挡住，prune 也要知道哪些
    // 缩略图属于当前清单（空清单也记录，= 清单图片 0 张）。保护与预热是两件事。
    // 记录用异步 stat（有界并发）算名字并 await：不阻塞事件循环，且必须在关闭/冷却判断之前。
    await recordProtectedInventory(absList);
    if (process.env.DSH_WE_PREVIEW_WARM === '0') return 0;
    if (!Array.isArray(absList) || absList.length === 0) return 0;
    if (warmRound) return 0;
    // 冷却期内（上一轮刚跑完）直接跳过：预热是幂等的，但没必要这么密。
    if (Date.now() - lastWarmAt < IMAGE_PREVIEW_WARM_COOLDOWN_MS) return 0;
    const capped = IMAGE_PREVIEW_WARM_MAX > 0 ? absList.slice(0, IMAGE_PREVIEW_WARM_MAX) : absList;
    const total = capped.length;
    const round = (async () => {
      let generated = 0;
      let i = 0;
      try {
        for (const abs of capped) {
          i += 1;
          // 先判是否已热：已热条目**不计生成数、也不呼吸**。否则一次全热的（上一轮刚跑完、
          // 只是过了冷却期的）重扫要白等 N×100ms —— 512 张 ≈ 51s，日志还会谎报满值。
          let hot = false;
          try { hot = isUsableThumbFile(imageThumbPath(abs)); } catch { /* 判不了就当冷的 */ }
          const out = await ensureImagePreview(abs, { warm: true }).catch(() => null);
          if (!hot && out) generated += 1;
          if (!hot && out && i < total && IMAGE_PREVIEW_WARM_GAP_MS > 0) {
            await new Promise((resolve) => { setTimeout(resolve, IMAGE_PREVIEW_WARM_GAP_MS); });
          }
        }
      } finally {
        lastWarmAt = Date.now();
      }
      if (typeof logFn === 'function' && generated > 0) {
        try { logFn(`[image-preview] warmed ${generated}/${total} thumbnails`); } catch { /* ignore */ }
      }
      return generated;
    })();
    warmRound = round;
    try { return await round; } finally { if (warmRound === round) warmRound = null; }
  }

  return {
    imageThumbDir, imageThumbPath, ensureImagePreview, warmImagePreviews, pruneImagePreviewCache,
    IMAGE_PREVIEW_WIDTH, IMAGE_PREVIEW_CACHE_MAX,
    IMAGE_PREVIEW_JOB_TIMEOUT_MS, IMAGE_PREVIEW_FAILURE_TTL_MS,
  };
}
