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
 * 判据分四组：
 *   ① 源集合完整时：死键被回收、在用产物**一格不动**（三种命名空间各一）。
 *   ② **源枚举失败 ⇒ 整轮不清**（安全底线：源集合缺一个就会把在用产物当孤儿删掉）。
 *   ③ 只碰 `frames/`：不碰 `live-frames/`、不碰同级的其它目录、不碰在途临时名。
 *   ④ 边界：目录不存在 / 为空不抛；上限可配置（超限只按 mtime 旧→新在**孤儿之间**排）。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync, rmSync, utimesSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFramesOrphanSweepKit } from '../lib/media/frames-orphan-sweep.js';
import { cacheKeyFor } from '../lib/cache-keys.js';

let failed = 0;
let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + (e && e.message)); }
};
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

  await checkAsync('frames/ 为空 ⇒ 不抛、removed=0', async () => {
    const root = mkRoot();
    const frames = mkFramesDir(root);
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [],
      cacheKeyFor,
    });
    const r = await kit.sweepP();
    assert.equal(r.removed, 0);
    assert.deepEqual(readdirSync(frames), []);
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

  await checkAsync('上限可配：超限时按 mtime 旧→新删，且**在用产物永不参与**', async () => {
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
    // 三个孤儿各 33 字节（文件名长度）；上限给 50 ⇒ 删到总量降回上限以内即停：删 2 留 1。
    const kit = createFramesOrphanSweepKit({
      frameCacheDir: () => frames,
      enumerateSourcesP: async () => [scene(src)],
      cacheKeyFor,
      maxBytes: 50,
    });
    const r = await kit.sweepP();
    assert.ok(existsSync(live), '在用产物被上限裁剪删掉了（上限只该在孤儿之间排）');
    assert.equal(r.removed, 2, '超限应删到总量降回上限以内（删 2 个），实际 ' + r.removed);
    // 最旧的（-2h）与次旧（-1h）必须先被删；最新的（现在）留下
    assert.ok(!existsSync(orphans[1]), '最旧的孤儿没先被删');
    assert.ok(!existsSync(orphans[2]), '次旧的孤儿没被删');
    assert.ok(existsSync(orphans[0]), '最新的孤儿被删了（应按 mtime 旧→新排）');
  });
}

console.log(failed ? `\nFRAMES ORPHAN SWEEP CHECKS FAILED — ${failed} failed, ${passed} passed` : `\nALL FRAMES ORPHAN SWEEP CHECKS PASSED (${passed})`);
process.exit(failed ? 1 : 0);
