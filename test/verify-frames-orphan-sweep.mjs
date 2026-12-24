#!/usr/bin/env node
/**
 * verify-frames-orphan-sweep.mjs —— 帧缓存**孤儿回收**的行为判据。
 *
 * 回答的边界问题：`cache/frames/` 里的产物（`lf2_…_gpu.png` / `sv1_….mp4` / `sa1_….…`）
 * 键里带 `sha256(abs)` 前 16 hex + mtime ⇒ **不可逆**，只能靠「枚举全部源、现算键」判断
 * 某份产物还能不能被命中。为什么不能按体积/mtime-LRU 删：一份「一年前抓帧、之后再没重抓」
 * 的壁纸，最旧的那份恰恰是**在用**的那份；GPU 帧被删 = `/scene-frame` 404，只有实时渲染
 * 重新抓帧才自愈（关掉实时渲染的用户就是可见降级）。
 *
 * ⚠️ 判据全部用**真实临时目录 + 真实 `cacheKeyFor`** 造键（不 mock 键函数）：mock 掉键函数
 * 就等于没测「现算的键与盘上文件名是否真的对得上」—— 那正是这个模块唯一会出错的地方。
 *
 * 判据分五组：
 *   ① 源集合完整时：死键被回收、在用产物**一格不动**（三种命名空间各一）。
 *   ② **源枚举失败 ⇒ 整轮不清**（安全底线：源集合缺一个就会把在用产物当孤儿删掉）。
 *   ②b **严格枚举器**：VDF 确认的库根 / 上传库根读不到（ENOENT 与其它 I/O 错误）⇒ 整轮不清；
 *      期望源数对不上 ⇒ 整轮不清。这几条是 B2 的漏源路径，必须真跑严格枚举器而不是注入桩。
 *   ③ 只碰 `frames/`：不碰 `live-frames/`、不碰同级的其它目录、不碰在途临时名。
 *   ④ 边界：目录不存在 / 为空不抛；`maxBytes` 是**单轮删除量上限**（按 mtime 旧→新删到
 *      上限用完即停），不是在用产物的保留量。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync, rmSync, utimesSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFramesOrphanSweepKit, createStrictSourceEnumerator } from '../lib/media/frames-orphan-sweep.js';
import { cacheKeyFor } from '../lib/cache-keys.js';

let failed = 0;
let passed = 0;
const checkAsync = async (name, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + (e && e.message)); }
};

const tmpRoots = [];
const mkRoot = () => { const d = mkdtempSync(join(tmpdir(), 'we-orphan-')); tmpRoots.push(d); return d; };
process.on('exit', () => { for (const d of tmpRoots) { try { rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ } } });

/** 铺一个 `frames/` 目录并返回它的路径。 */
function mkFramesDir(root) {
  const dir = join(root, 'frames');
  mkdirSync(dir, { recursive: true });
  return dir;
}
/** 造一个**真实存在**的源文件（回收器要 stat 它取 mtime）。 */
function mkSource(root, name) {
  const p = join(root, 'sources', name);
  mkdirSync(join(root, 'sources'), { recursive: true });
  writeFileSync(p, 'src:' + name, 'utf8');
  return p;
}
/**
 * 按真实键规则造一个产物文件。
 * `mtimeMs` 省略 ⇒ 现取源的真实 mtime（键对得上 = 在用）；
 * 显式给值 ⇒ 键与源当前 mtime 对不上（源 mtime 变了 = 死键）。
 * `abs` 可以是**不存在**的路径（源已删 = 死键），此时必须显式给 `mtimeMs`。
 */
function mkProduct(framesDir, ns, abs, ext, mtimeMs) {
  const m = mtimeMs === undefined ? statSync(abs).mtimeMs : mtimeMs;
  const key = cacheKeyFor(ns, abs, m);
  const file = join(framesDir, key + ext);
  writeFileSync(file, 'product:' + key, 'utf8');
  return file;
}

/** 一个「scene 源」= { type: 'scene', fileAbs }（两个枚举器的产出形状）。 */
const scene = (abs) => ({ type: 'scene', fileAbs: abs });

/** Wallpaper Engine 的工坊 appid（与 `lib/kernel/host-kernel.js` 的 `WE_APPID` 同值）。 */
const WE_APPID = '431960';

/**
 * 铺一个假的 Steam 根：`<root>/steamapps/libraryfolders.vdf` 里登记一个库路径。
 * 严格枚举器只从 env 的 `DSH_WE_STEAM_ROOT` 取 Steam 根，所以这里不需要真的 Steam。
 * `libPath` 可以是故意不存在的路径（= 离线盘）或含 NUL 的非法路径（= 非 ENOENT 的 stat 失败）。
 */
function mkFakeSteamRoot(root, libPath) {
  const steamRoot = join(root, 'steamroot');
  mkdirSync(join(steamRoot, 'steamapps'), { recursive: true });
  // VDF 里 Windows 路径的反斜杠要转义；POSIX 路径没有反斜杠，原样即可。
  const escaped = String(libPath).replace(/\\/g, '\\\\');
  writeFileSync(join(steamRoot, 'steamapps', 'libraryfolders.vdf'),
    '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"' + escaped + '"\n'
    + '\t\t"apps"\n\t\t{\n\t\t\t"' + WE_APPID + '"\t\t"1"\n\t\t}\n\t}\n}\n', 'utf8');
  return steamRoot;
}

/**
 * 在「假 Steam 根」下跑一段：同时把 `SystemRoot` 指到不存在的目录，让 Windows 的
 * `reg.exe` 探测直接失败 —— 否则会读到**本机真实 Steam**，测试夹具就不可控了。跑完还原 env。
 */
async function withFakeSteam(steamRoot, fn) {
  const savedSteam = process.env.DSH_WE_STEAM_ROOT;
  const savedSystemRoot = process.env.SystemRoot;
  process.env.DSH_WE_STEAM_ROOT = steamRoot;
  if (savedSystemRoot !== undefined) process.env.SystemRoot = join(steamRoot, 'no-such-windows');
  try { return await fn(); }
  finally {
    if (savedSteam === undefined) delete process.env.DSH_WE_STEAM_ROOT;
    // eslint-disable-next-line require-atomic-updates -- 判据串行执行；env 无并发读写
    else process.env.DSH_WE_STEAM_ROOT = savedSteam;
    if (savedSystemRoot === undefined) delete process.env.SystemRoot;
    // eslint-disable-next-line require-atomic-updates -- 判据串行执行；env 无并发读写
    else process.env.SystemRoot = savedSystemRoot;
  }
}

/**
 * 铺一个**真实存在**的 WE 工坊库（VDF 会让严格枚举器认得它）并返回库根路径。
 * 用于「上传库根读不到」那条判据：上传库被静默当成空时，这里仍应有一个真源让回收跑起来，
 * 判据才能区分「严格根探测拦住了」与「碰巧没有源所以跳过」。
 */
function mkFakeWeLibrary(root, id) {
  const lib = join(root, 'fake-lib');
  const proj = join(lib, 'steamapps', 'workshop', 'content', WE_APPID, id);
  mkdirSync(proj, { recursive: true });
  writeFileSync(join(proj, 'project.json'),
    JSON.stringify({ type: 'scene', file: 'scene.pkg', title: 'fake-fixture' }), 'utf8');
  writeFileSync(join(proj, 'scene.pkg'), 'pkg-fixture', 'utf8');
  return lib;
}

// ── ① 源集合完整：死键回收、在用产物一格不动 ────────────────────────────────
console.log('\n① 源集合完整时：死键回收 / 在用产物一格不动');
{
  const root = mkRoot();
  const frames = mkFramesDir(root);
  const liveSrc = mkSource(root, 'live.pkg');
  const deadSrc = mkSource(root, 'dead.pkg');   // 源已删（盘上没了）
  const liveGpu = mkProduct(frames, 'lf2', liveSrc, '_gpu.png');
  const liveVideo = mkProduct(frames, 'sv1', liveSrc, '.mp4');
  const liveAudio = mkProduct(frames, 'sa1', liveSrc, '.mp3');
  const deadGpu = mkProduct(frames, 'lf2', deadSrc, '_gpu.png');
  const deadVideo = mkProduct(frames, 'sv1', deadSrc, '.mp4');
  const deadAudio = mkProduct(frames, 'sa1', deadSrc, '.ogg');
  // 源没了 ⇒ 它的键永远不会再被命中
  rmSync(deadSrc);

  await checkAsync('三种命名空间：在用产物一格不动，死键全部回收', async () => {
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(liveSrc)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, false, '不该整轮放弃：' + JSON.stringify(r));
    assert.equal(r.removed, 3, '死键应回收 3 个，实际 ' + r.removed + ' / ' + JSON.stringify(r));
    for (const f of [liveGpu, liveVideo, liveAudio]) {
      assert.ok(existsSync(f), '在用产物被误删：' + f);
    }
    for (const f of [deadGpu, deadVideo, deadAudio]) {
      assert.ok(!existsSync(f), '死键没被回收：' + f);
    }
  });

  await checkAsync('源 mtime 变了 ⇒ 旧键成孤儿被回收，新键保留', async () => {
    const root2 = mkRoot();
    const frames2 = mkFramesDir(root2);
    const src = mkSource(root2, 'mut.pkg');
    const oldProduct = mkProduct(frames2, 'lf2', src, '_gpu.png', 1000);
    const newProduct = mkProduct(frames2, 'lf2', src, '_gpu.png'); // 现取真实 mtime
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames2,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.removed, 1, '旧键应回收 1 个，实际 ' + r.removed);
    assert.ok(!existsSync(oldProduct), '旧键（源 mtime 已变）没被回收');
    assert.ok(existsSync(newProduct), '新键（对应当前 mtime）被误删');
  });

  await checkAsync('非 scene 源（图片/视频）不产出任何键 ⇒ 不会让在用产物变孤儿', async () => {
    const root3 = mkRoot();
    const frames3 = mkFramesDir(root3);
    const sceneSrc = mkSource(root3, 's.pkg');
    const imageSrc = mkSource(root3, 'i.jpg');
    const gpu = mkProduct(frames3, 'lf2', sceneSrc, '_gpu.png');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames3,
      enumerateSourcesP: async () => [
        scene(sceneSrc),
        { type: 'image', fileAbs: imageSrc },
        { type: 'video', fileAbs: imageSrc },
      ],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.removed, 0, '不该删任何东西，实际 ' + r.removed);
    assert.ok(existsSync(gpu), 'scene 的在用帧被误删');
  });
}

// ── ② 源枚举失败 ⇒ 整轮不清（安全底线）────────────────────────────────────
console.log('\n② 源枚举失败 ⇒ 整轮不清（安全底线）');
{
  await checkAsync('枚举抛错 ⇒ 整轮放弃，一个文件都不删', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 'keep.pkg');
    const gpu = mkProduct(frames, 'lf2', src, '_gpu.png');
    const orphan = mkProduct(frames, 'lf2', join(root, 'gone.pkg'), '_gpu.png', 1000);
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => { throw new Error('EACCES: 库目录读不到'); },
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, true, '枚举失败必须整轮放弃，实际 ' + JSON.stringify(r));
    assert.equal(r.removed, 0, '整轮放弃时绝不能删任何文件，实际删了 ' + r.removed);
    assert.ok(existsSync(gpu), '枚举失败时在用产物被删了');
    assert.ok(existsSync(orphan), '枚举失败时连孤儿都不该动（无法证明它是孤儿）');
  });

  await checkAsync('枚举少报一个源（部分成功）⇒ 同样整轮放弃', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const a = mkSource(root, 'a.pkg');
    const b = mkSource(root, 'b.pkg');
    const gpuA = mkProduct(frames, 'lf2', a, '_gpu.png');
    const gpuB = mkProduct(frames, 'lf2', b, '_gpu.png');
    // 模拟「静默少列」：源集合不完整却没抛错 —— 这正是严格模式要防的形态
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(a)],
      expectedSourceCount: 2,
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, true, '源集合不完整必须整轮放弃，实际 ' + JSON.stringify(r));
    assert.ok(existsSync(gpuA) && existsSync(gpuB), '源集合不完整时删掉了在用产物');
  });

  await checkAsync('源 stat 失败（源在集合里但读不到 mtime）⇒ 整轮放弃', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 'vanish.pkg');
    const gpu = mkProduct(frames, 'lf2', src, '_gpu.png');
    rmSync(src); // 集合里有它，但盘上已没了 ⇒ stat 失败
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, true, '源 stat 失败必须整轮放弃（不能当成「没有这个源」）');
    assert.ok(existsSync(gpu), '源 stat 失败时产物被删了');
  });
}

// ── ②b 严格枚举器：根读不到 / 源数对不上 ⇒ 整轮不清（B2 的漏源路径）──────────
console.log('\n②b 严格枚举器：根读不到 / 源数对不上 ⇒ 整轮不清');
{
  await checkAsync('VDF 已确认的库根 stat 失败（ENOENT）⇒ 整轮不清', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    // 上传库里放一个**真源**：若库根被静默丢弃，源集合仍非空 ⇒ 回收会照常跑并删掉下面那帧。
    // 这样这条判据才能区分「严格根探测拦住了」与「碰巧没有源所以跳过」。
    const uploads = join(root, 'uploads');
    mkdirSync(uploads, { recursive: true });
    writeFileSync(join(uploads, 'up-live.mp4'), 'video-fixture', 'utf8');
    // 属于那个离线库的一帧（盘回来它就会重新可命中）
    const libScene = join(root, 'offline-lib', 'steamapps', 'workshop', 'content', WE_APPID, '123', 'scene.pkg');
    const product = mkProduct(frames, 'lf2', libScene, '_gpu.png', 1000);
    // VDF 登记一个**不存在**的库路径 = 离线盘 / 库被删（两者不可区分）
    const steamRoot = mkFakeSteamRoot(root, join(root, 'offline-lib'));
    await withFakeSteam(steamRoot, async () => {
      const kit = createFramesOrphanSweepKit({
        frameCacheDir: () => frames,
        enumerateSourcesP: createStrictSourceEnumerator({ WE_APPID, uploadDir: () => uploads }),
        cacheKeyFor,
      });
      const r = await kit.sweepP();
      assert.equal(r.skipped, true, 'VDF 确认的库根 ENOENT 必须整轮放弃，实际 ' + JSON.stringify(r));
      assert.equal(r.removed, 0);
      assert.ok(existsSync(product), '库根读不到时该库的帧被删了（= 漏源 ⇒ 删在用产物）');
    });
  });

  await checkAsync('根 stat 失败（非 ENOENT）⇒ 整轮不清', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    // 同上的区分设计：即使库根被静默丢弃，上传库这个真源仍会让回收跑起来。
    const uploads = join(root, 'uploads');
    mkdirSync(uploads, { recursive: true });
    writeFileSync(join(uploads, 'up-live.mp4'), 'video-fixture', 'utf8');
    const libScene = join(root, 'weird-lib', 'steamapps', 'workshop', 'content', WE_APPID, '123', 'scene.pkg');
    const product = mkProduct(frames, 'lf2', libScene, '_gpu.png', 1000);
    // 路径里带 NUL：fs.stat 以 ERR_INVALID_ARG_VALUE 失败（不是 ENOENT）—— 跨平台确定性地
    // 模拟「盘还在、但读根时报了别的错」，验证严格根探测不只认 ENOENT。
    const steamRoot = mkFakeSteamRoot(root, join(root, 'weird-lib') + '\u0000tail');
    await withFakeSteam(steamRoot, async () => {
      const kit = createFramesOrphanSweepKit({
        frameCacheDir: () => frames,
        enumerateSourcesP: createStrictSourceEnumerator({ WE_APPID, uploadDir: () => uploads }),
        cacheKeyFor,
      });
      const r = await kit.sweepP();
      assert.equal(r.skipped, true, '非 ENOENT 的根 stat 失败也必须整轮放弃，实际 ' + JSON.stringify(r));
      assert.equal(r.removed, 0);
      assert.ok(existsSync(product), '根读不到时该库的帧被删了');
    });
  });

  await checkAsync('上传库根 stat 失败（ENOENT，且不传 expectedSourceCount）⇒ 整轮不清', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    // 一个**真实存在**的 WE 库源：若上传库被静默当成空，源集合仍非空 ⇒ 回收会跑并删上传帧。
    const lib = mkFakeWeLibrary(root, '1000001');
    const steamRoot = mkFakeSteamRoot(root, lib);
    // 属于上传库的一帧（上传目录现在读不到）
    const upSrc = join(root, 'missing-uploads', 'up-dir-x', 'scene.pkg');
    const product = mkProduct(frames, 'lf2', upSrc, '_gpu.png', 1000);
    await withFakeSteam(steamRoot, async () => {
      const kit = createFramesOrphanSweepKit({
        frameCacheDir: () => frames,
        enumerateSourcesP: createStrictSourceEnumerator({ WE_APPID, uploadDir: () => join(root, 'missing-uploads') }),
        // 不传 expectedSourceCount：这正是「静默少报一个源」能删在用帧的形态 ——
        // 上传库根的严格探测必须自己兜住，不能靠期望值。
        cacheKeyFor,
      });
      const r = await kit.sweepP();
      assert.equal(r.skipped, true, '上传库根 ENOENT 必须整轮放弃，实际 ' + JSON.stringify(r));
      assert.equal(r.removed, 0);
      assert.ok(existsSync(product), '上传库根读不到时上传源的帧被删了');
    });
  });

  await checkAsync('expectedSourceCount 访问器与本次 WE scene 源数不符 ⇒ 整轮不清', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const a = mkSource(root, 'a.pkg');
    const b = mkSource(root, 'b.pkg');
    const gpuA = mkProduct(frames, 'lf2', a, '_gpu.png');
    const gpuB = mkProduct(frames, 'lf2', b, '_gpu.png');
    let reads = 0;
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(a)],   // 静默少报 b
      expectedSourceCount: async () => { reads++; return 2; },
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, true, '源数不符必须整轮放弃，实际 ' + JSON.stringify(r));
    assert.equal(r.removed, 0);
    assert.equal(reads, 1, '期望值访问器每轮应恰好读一次，实际 ' + reads);
    assert.ok(existsSync(gpuA) && existsSync(gpuB), '源数不符时删掉了在用产物');
  });

  await checkAsync('负对照：期望值拿不到（null）⇒ 不设期望、照常清理（判据不是恒跳）', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 'live.pkg');
    const gpu = mkProduct(frames, 'lf2', src, '_gpu.png');
    const dead = mkProduct(frames, 'lf2', join(root, 'gone.pkg'), '_gpu.png', 1000);
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      expectedSourceCount: async () => null,
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, false, '没有可比基线时不该整轮放弃：' + JSON.stringify(r));
    assert.equal(r.removed, 1, '可证死键应照常回收，实际 ' + r.removed);
    assert.ok(existsSync(gpu), '在用产物被删了');
    assert.ok(!existsSync(dead), '死键没被回收');
  });
}

// ── ③ 只碰 frames/ ─────────────────────────────────────────────────────────
console.log('\n③ 只碰 frames/：不碰 live-frames/、不碰在途临时名、不碰未知形态');
{
  await checkAsync('live-frames/ 与同级其它目录一格不动', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const liveFrames = join(root, 'live-frames');
    mkdirSync(liveFrames, { recursive: true });
    const liveFile = join(liveFrames, 'abcdef0123456789.jpg');
    writeFileSync(liveFile, 'live', 'utf8');
    const other = join(root, 'video-previews');
    mkdirSync(other, { recursive: true });
    const otherFile = join(other, 'vp_123.jpg');
    writeFileSync(otherFile, 'vp', 'utf8');
    const src = mkSource(root, 's.pkg');
    const orphan = mkProduct(frames, 'lf2', join(root, 'gone.pkg'), '_gpu.png', 1000);
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    await kit.sweepP();
    assert.ok(!existsSync(orphan), 'frames/ 里的孤儿没回收');
    assert.ok(existsSync(liveFile), 'live-frames/ 被碰了（它的键不含 mtime，按 LRU 删恰恰删掉在用的）');
    assert.ok(existsSync(otherFile), '同级其它目录被碰了');
  });

  await checkAsync('本进程在途临时名（.tmp<pid><序号>）永不删', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    const inflight = join(frames, 'lf2_deadbeefdeadbeef_1_gpu.png.tmp' + process.pid + '000042');
    writeFileSync(inflight, 'inflight', 'utf8');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.ok(existsSync(inflight), '在途临时名被删了（那会打断正在写的抓帧）');
    assert.equal(r.removed, 0, '在途临时名不该计入回收数');
  });

  await checkAsync('未知形态的文件不动（保守：只删能证明是死键的）', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    const unknown = join(frames, 'user-put-this-here.txt');
    writeFileSync(unknown, 'user', 'utf8');
    const futureForm = join(frames, 'lf3_0123456789abcdef_1_gpu.png'); // 未来版本前缀
    writeFileSync(futureForm, 'future', 'utf8');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    await kit.sweepP();
    assert.ok(existsSync(unknown), '用户自己放的文件被删了');
    assert.ok(existsSync(futureForm), '未来版本前缀的产物被删了（升级后会变成在用）');
  });

  await checkAsync('已知旧形态（lf1_ 前缀 / base64 键体）可回收', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    const lf1 = join(frames, 'lf1_' + Buffer.from('C:\\old\\path.pkg', 'utf8').toString('base64').replace(/[/+=]/g, '_') + '_1_gpu.png');
    writeFileSync(lf1, 'old', 'utf8');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.ok(!existsSync(lf1), '已知旧形态没回收');
    assert.equal(r.removed, 1);
  });

  // ⚠️ 这条来自**本机真实 frames/** 的实测：v1.3.4 升版后留下的旧键里，有 3 份前缀是
  // **当前**的 `sa1_`、只有键体是旧的 base64 路径。只认 `lf1_` 前缀会漏掉它们（21.5 MB
  // 垃圾永远留着）。判据必须可证：键体要能 base64 解码成绝对路径且往返一致。
  await checkAsync('前缀是当前版本、键体是 base64 路径的旧键也能回收', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    const legacyPath = 'D:\\Steam\\steamapps\\workshop\\content\\431960\\2838708921\\scene.pkg';
    const legacyBody = Buffer.from(legacyPath, 'utf8').toString('base64').replace(/=+$/, '');
    const legacyAudio = join(frames, 'sa1_' + legacyBody + '_1788453214186.mp3');
    writeFileSync(legacyAudio, 'legacy-audio', 'utf8');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.ok(!existsSync(legacyAudio), 'base64 键体的旧键没回收（本机实测会漏 21.5 MB）');
    assert.equal(r.removed, 1);
  });

  await checkAsync('负对照：键体不是可解码绝对路径的同形文件**不动**（不得误删）', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    // 形态像（sa1_ + 非 hex 键体 + _数字 + 后缀），但键体解码不出绝对路径 ⇒ 不是已知旧形态
    const notAPath = Buffer.from('this is not a path at all', 'utf8').toString('base64').replace(/=+$/, '');
    const fake = join(frames, 'sa1_' + notAPath + '_123.mp3');
    writeFileSync(fake, 'fake', 'utf8');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.ok(existsSync(fake), '非绝对路径的键体被当成旧形态删了（判据退化成"看着像"）');
    assert.equal(r.removed, 0);
  });
}

// ── ④ 边界 ────────────────────────────────────────────────────────────────
console.log('\n④ 边界：目录不存在 / 为空 / 上限可配');
{
  await checkAsync('frames/ 目录不存在 ⇒ 不抛、removed=0', async () => {
    const root = mkRoot();
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => join(root, 'no-such-frames'),
      enumerateSourcesP: async () => [],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.removed, 0);
    assert.equal(r.skipped, false);
  });

  await checkAsync('frames/ 为空 ⇒ 不枚举来源，随后有文件仍执行完整性检查', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    let scans = 0;
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => { scans++; throw new Error('来源离线'); },
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(scans, 0, '空目录不应触发全库扫描');
    assert.deepEqual(r, { skipped: false, removed: 0, bytes: 0, scanned: 0 });
    assert.deepEqual(readdirSync(frames), []);
    const product = mkProduct(frames, 'lf2', join(root, 'offline.pkg'), '_gpu.png', 1000);
    const next = await kit.sweepP();
    assert.equal(scans, 1);
    assert.equal(next.skipped, true);
    assert.equal(next.removed, 0);
    assert.ok(existsSync(product));
  });

  await checkAsync('源集合为空 ⇒ 一个都不删（没有任何源 ⇒ 无法证明谁是孤儿）', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 's.pkg');
    const gpu = mkProduct(frames, 'lf2', src, '_gpu.png');
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.skipped, true, '源集合为空必须整轮放弃（宁可留着垃圾）');
    assert.ok(existsSync(gpu), '源集合为空时删掉了产物');
  });

  await checkAsync('上限大于孤儿总量 ⇒ **全部删**（上限是删除量，不是保留量）', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 'live.pkg');
    const live = mkProduct(frames, 'lf2', src, '_gpu.png');
    const orphans = [];
    for (const [i, ageH] of [[1, 0], [2, 2], [3, 1]]) {
      const p = mkProduct(frames, 'lf2', join(root, 'gone' + i + '.pkg'), '_gpu.png', 1000 + i);
      const t = new Date(Date.now() - ageH * 3600 * 1000);
      utimesSync(p, t, t);
      orphans.push(p);
    }
    const total = orphans.reduce((sum, p) => sum + statSync(p).size, 0);
    // 旧实现把上限当「保留量」（孤儿总量 ≤ 上限就一个都不删）⇒ 给大上限时 removed=0；
    // 正确语义是「单轮删除量上限」，上限比孤儿总量大 ⇒ 3 个孤儿全删。
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
      maxBytes: total + 1024,
    });
    const r = await kit.sweepP();
    assert.ok(existsSync(live), '在用产物被上限裁剪删掉了（上限只该在孤儿之间排）');
    assert.equal(r.removed, 3, '上限大于孤儿总量时应全部回收，实际 ' + r.removed);
    for (const p of orphans) assert.ok(!existsSync(p), '孤儿没被回收：' + p);
  });

  await checkAsync('上限小于孤儿总量 ⇒ 按 mtime 旧→新删到上限用完即停', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const src = mkSource(root, 'live.pkg');
    const live = mkProduct(frames, 'lf2', src, '_gpu.png');
    // 造 3 个孤儿，mtime 分别是 现在 / -2h / -1h（顺序故意打乱，验证真的按 mtime 排）
    const orphans = [];
    for (const [i, ageH] of [[1, 0], [2, 2], [3, 1]]) {
      const p = mkProduct(frames, 'lf2', join(root, 'gone' + i + '.pkg'), '_gpu.png', 1000 + i);
      const t = new Date(Date.now() - ageH * 3600 * 1000);
      utimesSync(p, t, t);
      orphans.push(p);
    }
    const oldestSize = statSync(orphans[1]).size;   // orphans[1] 是最旧的（-2h）
    // 上限只够删 1 个（等于最旧那份的体积）⇒ 删 1 停，剩下 2 个下一轮继续。
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
      maxBytes: oldestSize,
    });
    const r = await kit.sweepP();
    assert.ok(existsSync(live), '在用产物被上限裁剪删掉了（上限只该在孤儿之间排）');
    assert.equal(r.removed, 1, '上限只够删 1 个时应删到上限用完即停，实际 ' + r.removed);
    assert.ok(r.bytes <= oldestSize, '本轮删除量越过了上限：' + r.bytes + ' > ' + oldestSize);
    // 最旧的（-2h）必须先被删；次旧（-1h）与最新的（现在）留下（下一轮再收）
    assert.ok(!existsSync(orphans[1]), '最旧的孤儿没先被删');
    assert.ok(existsSync(orphans[2]), '次旧的孤儿被删了（本轮只该删到上限）');
    assert.ok(existsSync(orphans[0]), '最新的孤儿被删了（应按 mtime 旧→新排）');
  });
}

console.log(failed ? `\nFRAMES ORPHAN SWEEP CHECKS FAILED — ${failed} failed, ${passed} passed` : `\nALL FRAMES ORPHAN SWEEP CHECKS PASSED (${passed})`);
process.exit(failed ? 1 : 0);
