#!/usr/bin/env node
/**
 * 聚焦守卫：`lib/media/image-preview.js` 的 **#469 预热族**（后台预热 + 让路队列 + env 逃生口），
 * 以及它在 host 侧的接线（`host-kernel.js` → `host-session.js` → `inventory.js`）。
 *
 * 背景（issue #469）：打开右侧壁纸面板时，冷缓存缩略图风暴（一页 24 张卡片并发 spawn ffmpeg）
 * 会把机器压住。修复分三层：
 *   ① **双队列让路**：`acquire(warm)` 把预热请求排在独立一列（`warmWaiters`），`release()`
 *      先派用户列 —— 用户此刻打开面板的真实缩略图请求永远插队，"预热把首开变慢"不可能发生。
 *   ② **预热自身串行 + 呼吸**：`warmImagePreviews` 逐张 `await`，**真生成**才歇 `GAP` 毫秒
 *      （已热条目既不计数也不呼吸）；单轮跑完进 10 分钟冷却期，同刻只允许一轮（单飞）；
 *      `DSH_WE_PREVIEW_WARM=0` 整体关、`DSH_WE_PREVIEW_WARM_MAX` 防异常大库。
 *   ③ **接线**：kernel 返回面暴露 `warmImagePreviews`，会话段用 token 反查 mediaMap 适配出
 *      `warmPreviewThumbs`，清单 rescan 收尾在 faststart 预热之后调用（typeof 守卫保无桩 builder）。
 *   ④ **预热源解析**：`previewThumbSources()` 只认 `/preview/<token>[?v=]`（URL 源带版本号）、
 *      排除 `/video-preview/`（token 指向视频文件本身）、非图片源不预热 —— 每条都有条目夹具，
 *      并用变异体负对照钉住（naive split / 去掉扩展名白名单）。
 *   ⑤ **#532 S1-4 缓存上限与库存对齐**：`pruneImagePreviewCache` 的上限 =
 *      `max(512, 当前清单缩略图名数)`，清单内缩略图永不淘汰、只按 mtime-LRU 淘汰清单外旧条目；
 *      清单记录（`thumbs` 目录里的 inventory.json，由 `warmImagePreviews` 落盘）缺失/损坏（升级后首启）
 *      ⇒ 本轮保守不清，绝不按旧 512 误删清单内预览；`DSH_WE_PREVIEW_WARM_MAX` 未设置 = 0
 *      （不设限，大库滚完 spawn=0），显式 N>0 仍截断、显式 0 同义。每条判据配变异体负对照。
 *
 * 口径（docs/DEV-GUIDE.md §4.7，与 `verify-video-preview.mjs` 同一套）：
 *   · 期望值从源码自行重推；正向与负对照喂**同一个判据函数**（变异体只改被测源码文本）。
 *   · 并发峰值用替身计数；时序断言给宽松区间（呼吸下限 ≥ 60ms 防 CI 抖动，"全热不呼吸"上限
 *     180ms 钉住不许白等）。
 *   · `IMAGE_PREVIEW_*` 常量是模块加载期 IIFE 定格 —— 运行时可改的只有
 *     `warmImagePreviews` 体内**运行时求值**的 `process.env.DSH_WE_PREVIEW_WARM === '0'`；
 *     其余 env 钳制与默认值用机械文本判据钉住。
 *   · 判据里不出现"恒真"形态：每条正向判据都有对应的变异体负对照（跨文件判据喂变异文本）。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createImagePreviewKit, previewThumbSources } from '../lib/media/image-preview.js';
import { createCheck } from './tools/assert-harness.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ISO = join(ROOT, '.test-cache', 'image-preview-warm-guard');
const SRC = join(ROOT, 'lib', 'media', 'image-preview.js');
const KERNEL = join(ROOT, 'lib', 'kernel', 'host-kernel.js');
const SESSION = join(ROOT, 'lib', 'kernel', 'host-session.js');
const INVENTORY = join(ROOT, 'lib', 'inventory.js');

// 与 verify-video-preview.mjs 同理由：归一成 LF，锚点按 `\n` 写（不依赖 checkout 的 EOL）。
function readSrc(p) { return readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); }
const SOURCE = readSrc(SRC);
mkdirSync(ISO, { recursive: true });

const { check, stats } = createCheck();
let mutants = 0;
let seq = 0;

function section(title) { console.log('\n' + title); }

/** thumbs 目录本身（`imageThumbDir()` = join(pluginDataDir(), 'thumbs')）。 */
function freshDir(label) {
  seq += 1;
  const base = join(ISO, `${label}-${seq}`);
  rmSync(base, { recursive: true, force: true });
  const dir = join(base, 'thumbs');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function freshFile(label, body = 'IMAGE') {
  seq += 1;
  const p = join(ISO, `${label}-${seq}.png`);
  writeFileSync(p, body);
  return p;
}

function sleep(ms) { return new Promise((resolve) => { setTimeout(resolve, ms); }); }

/** 发布校验只认有内容、以 JPEG SOI 开头的文件；替身产出也必须是「像样的 JPEG」。 */
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);

/** ffmpeg 替身：记录 spawn 时刻、源图路径与输出路径，可配置延迟/抛出。
 *  ⚠️ spawn 时 args 末位是 **tmp 输出路径**（成功后才 rename 成 imageThumbPath），
 *  所以"谁先派发"要从 `-i` 后面的源图路径认，不能拿 imageThumbPath 去比对。 */
function makeSpawn({ delayMs = 0, behavior = 'ok' } = {}) {
  const calls = [];
  const spawnFfmpeg = async (ff, args) => {
    calls.push({ src: args[args.indexOf('-i') + 1], out: args[args.length - 1], at: Date.now() });
    if (behavior === 'throw-always') throw new Error('ffmpeg boom');
    if (behavior === 'throw-first' && calls.length === 1) throw new Error('ffmpeg boom');
    if (delayMs) await sleep(delayMs);
    writeFileSync(args[args.length - 1], JPEG_BYTES);
  };
  return { spawnFfmpeg, calls };
}

/** 记录并发峰值与时刻的替身（串行/呼吸判据用）。 */
function makePeakSpawn(delayMs) {
  const calls = [];
  let active = 0;
  let peak = 0;
  const spawnFfmpeg = async (ff, args) => {
    active += 1;
    peak = Math.max(peak, active);
    calls.push({ out: args[args.length - 1], at: Date.now() });
    await sleep(delayMs);
    writeFileSync(args[args.length - 1], JPEG_BYTES);
    active -= 1;
  };
  return { spawnFfmpeg, calls, peak: () => peak };
}

/** 真源 deps 契约（image-preview.js 文件头）：`{pluginDataDir, ensureDirOnce, transcodeKit}`。 */
function kitFor(dir, spawn, factory) {
  return (factory || createImagePreviewKit)({
    pluginDataDir: () => dirname(dir),
    ensureDirOnce: (p) => { mkdirSync(p, { recursive: true }); return p; },
    transcodeKit: { resolveFfmpeg: async () => '/fake/ffmpeg', spawnFfmpeg: spawn },
  });
}

function loadMutant(label, transforms) {
  let text = SOURCE;
  for (const [find, replace] of transforms) {
    if (!text.includes(find)) {
      throw new Error(`变异体 ${label} 的锚点没命中：${JSON.stringify(find.slice(0, 70))} —— 源码变了就同步改锚点`);
    }
    text = text.replace(find, () => replace);
  }
  mutants += 1;
  const file = join(ISO, 'mutants', `${mutants}-${label}.mjs`);
  mkdirSync(join(ISO, 'mutants'), { recursive: true });
  writeFileSync(file, text);
  return import(pathToFileURL(file).href);
}

/** 同一个判据函数喂正向与负对照（负对照只换被测源码）。 */
async function pair(name, judge, label, transforms) {
  const pos = await judge({});
  check(name, pos.ok === true, '正向读数：' + pos.detail);
  const mod = await loadMutant(label, transforms);
  const mut = await judge({ factory: mod.createImagePreviewKit });
  check(`${name} —— 负对照（${label}）必须判红`, mut.ok === false, '变异体读数：' + mut.detail);
}

/** 跨文件机械判据的负对照：直接喂变异文本（被测对象不是本模块，不走 loadMutant）。 */
function pairText(name, judge, label, srcPath, transforms) {
  const pos = judge({ text: readSrc(srcPath) });
  check(name, pos.ok === true, '正向读数：' + pos.detail);
  let text = readSrc(srcPath);
  for (const [find, replace] of transforms) {
    if (!text.includes(find)) {
      throw new Error(`变异体 ${label} 的锚点没命中：${JSON.stringify(find.slice(0, 70))} —— 源码变了就同步改锚点`);
    }
    text = text.replace(find, () => replace);
  }
  const mut = judge({ text });
  check(`${name} —— 负对照（${label}）必须判红`, mut.ok === false, '变异体读数：' + mut.detail);
}

// ───────────────────────── A. 双队列让路：用户请求永远插队 ─────────────────────────
async function judgeUserFirst({ factory } = {}) {
  const dir = freshDir('a-user-first');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 120 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const [s1, s2, s3, s4] = [1, 2, 3, 4].map((n) => freshFile(`a-src${n}`));
  // 闸默认 2：两个用户请求把闸占满；随后同时进来一个预热 + 一个用户请求。
  const u1 = kit.ensureImagePreview(s1);
  const u2 = kit.ensureImagePreview(s2);
  const done = {};
  const stamp = (k) => (v) => { done[k] = Date.now(); return v; };
  const w1 = kit.ensureImagePreview(s3, { warm: true }).then(stamp('warm'));
  const u3 = kit.ensureImagePreview(s4).then(stamp('user'));
  const outs = await Promise.all([u1, u2, w1, u3]);
  // 用户第三请求必须先于预热被派发：spawn 顺序里 s4（用户）在 s3（预热）前面；
  // 完成时刻 user ≤ warm（release 逐位放行时两者几乎同刻完成，顺序以 spawn 顺序为准）。
  const spawnOrder = calls.map((c) => c.src);
  const userFirst = done.user <= done.warm
    && spawnOrder.indexOf(s4) >= 0 && spawnOrder.indexOf(s3) >= 0
    && spawnOrder.indexOf(s4) < spawnOrder.indexOf(s3)
    && calls.length === 4 && outs.every(Boolean);
  return { ok: userFirst, detail: `user@${done.user} warm@${done.warm} spawn 源图顺序=${spawnOrder.map((p) => p.split('\\').pop()).join(',')} 全部产出=${outs.every(Boolean)}` };
}

// ───────────────────────── B. 预热串行 + 呼吸间隔 ─────────────────────────
async function judgeWarmSerial({ factory } = {}) {
  const dir = freshDir('b-serial');
  const { spawnFfmpeg, calls, peak } = makePeakSpawn(30);
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2, 3, 4, 5, 6].map((n) => freshFile(`b-src${n}`));
  const made = await kit.warmImagePreviews(srcs, () => {});
  const gaps = [];
  for (let i = 1; i < calls.length; i += 1) gaps.push(calls[i].at - calls[i - 1].at);
  const minGap = Math.min(...gaps);
  // 串行峰值 = 1（预热自己逐张 await，闸只是保险）；张间呼吸 ≥ 60ms（GAP 默认 100，给抖动余量）。
  return { ok: made === srcs.length && peak() === 1 && minGap >= 60, detail: `made=${made}/${srcs.length} 峰值=${peak()} 最小张间隔=${minGap}ms` };
}

// ───────────────────────── C. 冷却期：第二轮直接跳过 ─────────────────────────
async function judgeWarmCooldown({ factory } = {}) {
  const dir = freshDir('c-cooldown');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const firstSrcs = [1, 2].map((n) => freshFile(`c-src${n}`));
  const first = await kit.warmImagePreviews(firstSrcs, () => {});
  const spawnsAfterFirst = calls.length;
  // ⚠️ 第二轮必须换**新的冷源**：同一批源图在第一轮后已经全热，靠"已热短路"也会返回 0，
  //    那样冷却期判据就变成恒真（删掉冷却期也照样绿）。换冷源才能把冷却期单独钉出来。
  const secondSrcs = [3, 4].map((n) => freshFile(`c-src${n}`));
  const second = await kit.warmImagePreviews(secondSrcs, () => {});
  return { ok: first === 2 && second === 0 && calls.length === spawnsAfterFirst, detail: `第一轮=${first} 第二轮=${second} spawn=${calls.length}（冷却期内第二轮必须 0 且 spawn 不增长）` };
}

// ───────────────────────── D. DSH_WE_PREVIEW_WARM=0 整体关闭（运行时求值） ─────────────────────────
async function judgeWarmDisabled({ factory } = {}) {
  const dir = freshDir('d-disabled');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2].map((n) => freshFile(`d-src${n}`));
  const prev = process.env.DSH_WE_PREVIEW_WARM;
  // 还原动作收进 helper（process.env 的属性写在 await 之后会触发 require-atomic-updates）。
  const restoreWarmEnv = (v) => { if (v === undefined) delete process.env.DSH_WE_PREVIEW_WARM; else process.env.DSH_WE_PREVIEW_WARM = v; };
  process.env.DSH_WE_PREVIEW_WARM = '0';
  let made;
  try { made = await kit.warmImagePreviews(srcs, () => {}); }
  finally { restoreWarmEnv(prev); }
  return { ok: made === 0 && calls.length === 0, detail: `made=${made} spawn=${calls.length}（关闭时两者都必须为 0）` };
}

// ───────────────────────── E. 失败静默：坏一张不打断整轮 ─────────────────────────
async function judgeWarmToleratesFailure({ factory } = {}) {
  const dir = freshDir('e-fail');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5, behavior: 'throw-first' });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2, 3].map((n) => freshFile(`e-src${n}`));
  let made = 0;
  let threw = null;
  try { made = await kit.warmImagePreviews(srcs, () => {}); } catch (e) { threw = e; }
  return { ok: threw === null && made === 2 && calls.length === 3, detail: `made=${made} 抛出=${threw ? 'yes' : 'no'} spawn=${calls.length}（三张都尝试，失败那张不计 made）` };
}

// ───────────────────────── F. 已热条目短路：不 spawn ─────────────────────────
async function judgeWarmSkipsHot({ factory } = {}) {
  const dir = freshDir('f-hot');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const hot = freshFile('f-hot-src');
  const cold = freshFile('f-cold-src');
  writeFileSync(kit.imageThumbPath(hot), JPEG_BYTES); // 手工造一张已热缩略图
  const made = await kit.warmImagePreviews([hot, cold], () => {});
  // 返回值是**真生成**张数：已热那张 existsSync 短路（不 spawn、不计数），只有冷的那张进 ffmpeg。
  return { ok: made === 1 && calls.length === 1, detail: `generated=${made} spawn=${calls.length}（已热命中不占 ffmpeg、不计生成）` };
}

// ───────────────────────── F2. 全热：0 生成、不呼吸 ─────────────────────────
async function judgeWarmHotDoesNotSleep({ factory } = {}) {
  const dir = freshDir('f2-hot-gap');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2, 3, 4].map((n) => freshFile(`f2-src${n}`));
  for (const src of srcs) writeFileSync(kit.imageThumbPath(src), JPEG_BYTES); // 全部已热
  const t0 = Date.now();
  const made = await kit.warmImagePreviews(srcs, () => {});
  const ms = Date.now() - t0;
  // 全热一轮必须 0 生成、0 spawn、几乎不等（呼吸只给真生成）；变异体睡 3×100ms ⇒ 红。
  return { ok: made === 0 && calls.length === 0 && ms < 180, detail: `generated=${made} spawn=${calls.length} 用时=${ms}ms（全热：0 生成、不呼吸）` };
}

// ───────────────────────── K. 单飞：同刻只允许一轮 ─────────────────────────
async function judgeWarmSingleFlight({ factory } = {}) {
  const dir = freshDir('k-single-flight');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 60 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2, 3, 4].map((n) => freshFile(`k-src${n}`));
  const first = kit.warmImagePreviews(srcs, () => {});
  await sleep(20);
  const second = await kit.warmImagePreviews(srcs, () => {});
  const madeFirst = await first;
  // 第二轮必须直接返回 0（单飞）；否则两轮叠跑会把"预热稳态并发 = 1"打破。
  return { ok: second === 0 && madeFirst === 4 && calls.length === 4, detail: `第一轮=${madeFirst} 第二轮=${second} spawn=${calls.length}（并行第二轮会返回非 0）` };
}

// ───────────────────────── G. logFn 文案 ─────────────────────────
async function judgeWarmLog({ factory } = {}) {
  const dir = freshDir('g-log');
  const { spawnFfmpeg } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [1, 2].map((n) => freshFile(`g-src${n}`));
  const logs = [];
  await kit.warmImagePreviews(srcs, (m) => logs.push(m));
  return { ok: logs.length === 1 && logs[0] === '[image-preview] warmed 2/2 thumbnails', detail: `log=${JSON.stringify(logs)}` };
}

// ───────────────────────── H. 同键合流不受 warm 标记影响 ─────────────────────────
async function judgeWarmInflightMerge({ factory } = {}) {
  const dir = freshDir('h-inflight');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 40 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const src = freshFile('h-src');
  // 预热先占住生成，用户请求稍后到达同键 —— 只允许一次 spawn，用户拿到同一个产物。
  const warmJob = kit.ensureImagePreview(src, { warm: true });
  await sleep(10);
  const userOut = await kit.ensureImagePreview(src);
  const warmOut = await warmJob;
  return { ok: calls.length === 1 && userOut === warmOut && existsSync(userOut), detail: `spawn=${calls.length} 同产物=${userOut === warmOut} 落盘=${existsSync(userOut)}` };
}

// ───────────────────────── I. 接线：kernel → session → inventory ─────────────────────────
function judgeKernelFace({ text } = {}) {
  // 工厂解构行（多行形态）带 warmImagePreviews。
  const hasDestructure = /const \{[^}]*imageThumbDir, imageThumbPath, ensureImagePreview, warmImagePreviews, pruneImagePreviewCache,[\s\S]{0,40}\} = imagePreviewKit;/.test(text);
  // 返回面键与**台账注释**成对出现（防止"顺手加键不留账"）：注释点名预热，紧跟的
  // 返回面代码行含该键。
  const hasLedger = /图片缩略图族（后台预热）\n\s*imageThumbDir, imageThumbPath, ensureImagePreview, warmImagePreviews, pruneImagePreviewCache,/.test(text);
  return { ok: hasDestructure && hasLedger, detail: `解构=${hasDestructure} 返回面+台账=${hasLedger}` };
}

function judgeSessionAdapter({ text } = {}) {
  // 适配器只做"把清单交给 previewThumbSources(墙纸, mediaMap)"，解析规则单测在 I2 段。
  // 这里同时禁掉手写 split('/').pop() —— 那个形状正是 I2 要防的两类 bug 的来源。
  const body = text.split('const warmPreviewThumbs = (wallpapers, logFn) =>')[1] || '';
  const hasImport = /import \{[^}]*previewThumbSources[^}]*\} from '[^']*image-preview\.js';/.test(text);
  const hasAdapter = body.length > 0
    && /warmImagePreviews\(previewThumbSources\(wallpapers, mediaMap\), logFn\)/.test(body)
    && !/split\('\/'\)\.pop\(\)/.test(body);
  // 会话段从 kernel 解构了它；builder 注入也带了适配器。
  const hasDestructure = /pruneImagePreviewCache, warmImagePreviews,/.test(text);
  const hasInject = /warmPreviewThumbs,/.test(text.split('createInventoryBuilder({')[1] || '');
  return { ok: hasImport && hasAdapter && hasDestructure && hasInject, detail: `import=${hasImport} 适配器=${hasAdapter} 解构=${hasDestructure} builder 注入=${hasInject}` };
}

// ───────────────────── I2. 预热源解析：preview URL → 源图 ─────────────────────
// 两类真实条目形状（lib/inventory.js）：URL 源图片的 preview 带 `?v=<lastFetchedAt>`；
// 单文件视频上传的 preview 是 `/video-preview/<token>`（token 指向视频文件本身）。
// 旧实现 `split('/').pop()` 一个会漏（token 带 ?v=）、一个会错（把视频当图片抽帧）。
const THUMB_CASES = [
  ['直链 preview', [{ preview: '/wep/preview/TOKA' }], ['/lib/a.jpg']],
  ['URL 源带 ?v=', [{ preview: '/wep/preview/TOKA?v=1699999999' }], ['/lib/a.jpg']],
  ['带 # 片段', [{ preview: '/wep/preview/TOKA#x' }], ['/lib/a.jpg']],
  ['视频上传走 /video-preview', [{ preview: '/wep/video-preview/TOKB' }], []],
  ['视频文件即使走 /preview 也不预热', [{ preview: '/wep/preview/TOKB' }], []],
  ['缺映射静默跳过', [{ preview: '/wep/preview/NOPE' }], []],
  ['同一源图去重', [{ preview: '/wep/preview/TOKA' }, { preview: '/wep/preview/TOKA?v=2' }], ['/lib/a.jpg']],
  ['空 / 缺 preview', [{}, null, { preview: null }], []],
];
function judgeThumbSources({ helper } = {}) {
  const fn = helper || previewThumbSources;
  const map = new Map([['TOKA', '/lib/a.jpg'], ['TOKB', '/lib/b.mp4']]);
  const bad = [];
  for (const [label, input, expect] of THUMB_CASES) {
    let got;
    try { got = fn(input, map); } catch (e) { got = ['THREW:' + (e && e.message)]; }
    const same = Array.isArray(got) && got.length === expect.length && expect.every((x, i) => got[i] === x);
    if (!same) bad.push(label + ' → ' + JSON.stringify(got));
  }
  return { ok: bad.length === 0, detail: bad.length ? '不达预期：' + bad.join('；') : THUMB_CASES.length + ' 条条目形状全部符合' };
}
async function pairThumbSources(name, label, transforms) {
  const pos = judgeThumbSources({});
  check(name, pos.ok === true, '正向读数：' + pos.detail);
  const mod = await loadMutant(label, transforms);
  const mut = judgeThumbSources({ helper: mod.previewThumbSources });
  check(name + ' —— 负对照（' + label + '）必须判红', mut.ok === false, '变异体读数：' + mut.detail);
}

function judgeInventoryCall({ text } = {}) {
  const tail = text.split('warmFaststart(payload.wallpapers, log).catch')[1] || '';
  // typeof 守卫（无桩 builder 安全）+ 紧跟 faststart 之后 + .catch 兜底 + 守卫成对闭合。
  const hasGuard = /if \(typeof warmPreviewThumbs === 'function'\) \{\n\s*warmPreviewThumbs\(payload\.wallpapers, log\)\.catch\(\(\) => \{ \/\* 预热是优化 \*\/ \}\);\n\s*\}/.test(tail);
  const afterFaststart = tail.indexOf('warmPreviewThumbs(payload.wallpapers') > -1;
  return { ok: hasGuard && afterFaststart, detail: `typeof 守卫+调用+catch 成块=${hasGuard} 挂在 faststart 之后=${afterFaststart}` };
}

// ───────────────────────── J. env 常量的钳制与默认（机械文本判据） ─────────────────────────
function judgeEnvClamps({ text } = {}) {
  const conc = /DSH_WE_PREVIEW_CONCURRENCY/.test(text) && /Math\.max\(1, Math\.min\(8, n\)\)/.test(text);
  const gap = /DSH_WE_PREVIEW_WARM_GAP_MS/.test(text) && /n >= 0 && n <= 5000 \? n : 100/.test(text);
  // #532 S1-4：默认从 512 改为 0（不设限）—— 上限与库存对齐后，固定截断会让大库后半段仍现场 spawn。
  const warmMax = /DSH_WE_PREVIEW_WARM_MAX/.test(text) && /Number\.isFinite\(n\) && n >= 0 \? n : 0/.test(text);
  const off = /process\.env\.DSH_WE_PREVIEW_WARM === '0'/.test(text);
  return { ok: conc && gap && warmMax && off, detail: `并发钳制=${conc} 呼吸钳制=${gap} 上限钳制=${warmMax} 总开关=${off}` };
}

function judgeWarmMaxDefault({ text } = {}) {
  const hasEnv = /DSH_WE_PREVIEW_WARM_MAX/.test(text);
  const defaultZero = /return Number\.isFinite\(n\) && n >= 0 \? n : 0;/.test(text);
  return { ok: hasEnv && defaultZero, detail: `env 名=${hasEnv} 默认 0（不设限）=${defaultZero}` };
}

// ────────────── L. 缓存上限与库存对齐 + 清单保护（#532 S1-4） ──────────────
const BIG_INVENTORY = 520; // 刚过旧上限 512，足以暴露"静态上限会淘汰清单内条目"
const STALE_MTIME = new Date('2000-01-01T00:00:00Z');
const STALE_BASE_MS = Date.parse('2010-01-01T00:00:00Z');

function staleThumbName(i) { return 'ip_' + (0xdead0000 + i).toString(16).padStart(24, '0') + '.jpg'; }

function thumbFiles(kit) {
  return readdirSync(kit.imageThumbDir()).filter((n) => n.startsWith('ip_') && n.endsWith('.jpg'));
}

let _sharedBigSrcs = null;
function sharedBigSrcs() {
  if (!_sharedBigSrcs) {
    _sharedBigSrcs = Array.from({ length: BIG_INVENTORY }, (_, i) => freshFile(`shared-src${i}`));
  }
  return _sharedBigSrcs;
}

/** 大库存夹具：BIG_INVENTORY 张源图 + 对应缩略图全部预先落盘（全热 ⇒ 预热 0 spawn，测试才快）。 */
function makeHotInventory(kit) {
  const srcs = sharedBigSrcs();
  for (const src of srcs) writeFileSync(kit.imageThumbPath(src), JPEG_BYTES);
  return srcs;
}

function addStaleThumbs(kit, count, mtime) {
  const names = [];
  for (let i = 0; i < count; i += 1) {
    const name = staleThumbName(i);
    const p = join(kit.imageThumbDir(), name);
    writeFileSync(p, 'STALE');
    utimesSync(p, mtime, mtime);
    names.push(name);
  }
  return names;
}

/** 上限对齐：库存 520 > 512 时，全热滚完全库 0 spawn，prune 保留全部清单内缩略图、清掉清单外旧条目。 */
async function judgeAlignedCap({ factory } = {}) {
  const dir = freshDir('l-aligned');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = makeHotInventory(kit, 'l-aligned');
  const made = await kit.warmImagePreviews(srcs, () => {});
  for (const src of srcs) await kit.ensureImagePreview(src);
  const spawns = calls.length;
  const stale = addStaleThumbs(kit, 100, STALE_MTIME);
  kit.pruneImagePreviewCache();
  const left = thumbFiles(kit);
  const protectedKept = srcs.every((s) => existsSync(kit.imageThumbPath(s)));
  const staleGone = stale.every((n) => !existsSync(join(kit.imageThumbDir(), n)));
  return {
    ok: made === 0 && spawns === 0 && protectedKept && staleGone && left.length === BIG_INVENTORY,
    detail: `made=${made} spawn=${spawns} 清单内保留=${protectedKept} 清单外清掉=${staleGone} 落盘=${left.length}/${BIG_INVENTORY}`,
  };
}

/** 升级保护：无清单记录（升级首启、尚未 rescan）时 prune 保守不清；记录写下后下次清扫恢复有界。 */
async function judgeUpgradeNoManifest({ factory } = {}) {
  const dir = freshDir('l-upgrade');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = makeHotInventory(kit, 'l-upgrade');
  const stale = addStaleThumbs(kit, 100, STALE_MTIME);
  kit.pruneImagePreviewCache();
  const afterFirst = thumbFiles(kit).length;
  const keptOnUpgrade = afterFirst === BIG_INVENTORY + 100
    && srcs.every((s) => existsSync(kit.imageThumbPath(s)))
    && stale.every((n) => existsSync(join(kit.imageThumbDir(), n)));
  const made = await kit.warmImagePreviews(srcs, () => {});
  const spawns = calls.length;
  kit.pruneImagePreviewCache();
  const afterSecond = thumbFiles(kit).length;
  const bounded = afterSecond === BIG_INVENTORY
    && srcs.every((s) => existsSync(kit.imageThumbPath(s)))
    && stale.every((n) => !existsSync(join(kit.imageThumbDir(), n)));
  return {
    ok: keptOnUpgrade && bounded && made === 0 && spawns === 0,
    detail: `首启不清=${keptOnUpgrade}（${afterFirst} 张） 记录后收敛=${bounded}（${afterSecond} 张） made=${made} spawn=${spawns}`,
  };
}

/** 清单内永不淘汰：清单内最旧条目必须保留，被淘汰的必须是清单外最旧的 3 个（基础上限 512 下）。 */
async function judgeProtectedBeatsLru({ factory } = {}) {
  const dir = freshDir('l-protect');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = [freshFile('l-protect-a'), freshFile('l-protect-b')];
  for (const s of srcs) writeFileSync(kit.imageThumbPath(s), JPEG_BYTES);
  const protectedName = basename(kit.imageThumbPath(srcs[0]));
  utimesSync(kit.imageThumbPath(srcs[0]), STALE_MTIME, STALE_MTIME); // 清单内最旧
  await kit.warmImagePreviews(srcs, () => {}); // 全热：只记录保护集合，0 spawn
  const stale = [];
  for (let i = 0; i < 513; i += 1) {
    const name = staleThumbName(i);
    const p = join(kit.imageThumbDir(), name);
    writeFileSync(p, 'STALE');
    const t = new Date(STALE_BASE_MS + i * 1000);
    utimesSync(p, t, t);
    stale.push(name);
  }
  kit.pruneImagePreviewCache();
  const left = thumbFiles(kit);
  const oldestProtectedKept = existsSync(join(kit.imageThumbDir(), protectedName));
  const evictedOldestStale = !existsSync(join(kit.imageThumbDir(), stale[0]))
    && !existsSync(join(kit.imageThumbDir(), stale[1]))
    && !existsSync(join(kit.imageThumbDir(), stale[2]));
  const newerStaleKept = existsSync(join(kit.imageThumbDir(), stale[512]));
  return {
    ok: calls.length === 0 && oldestProtectedKept && evictedOldestStale && newerStaleKept && left.length === 512,
    detail: `spawn=${calls.length} 最旧受保护条目保留=${oldestProtectedKept} 最旧清单外被删=${evictedOldestStale} 落盘=${left.length}/512`,
  };
}

/** 清单缩小：上限回到基础 512；即使第二轮预热在冷却期，保护集合也必须已更新为当前清单。 */
async function judgeInventoryShrink({ factory } = {}) {
  const dir = freshDir('l-shrink');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = makeHotInventory(kit, 'l-shrink');
  await kit.warmImagePreviews(srcs, () => {});
  const small = srcs.slice(0, 10);
  await kit.warmImagePreviews(small, () => {});
  kit.pruneImagePreviewCache();
  const left = thumbFiles(kit);
  const protectedKept = small.every((s) => existsSync(kit.imageThumbPath(s)));
  return {
    ok: calls.length === 0 && protectedKept && left.length === 512,
    detail: `spawn=${calls.length} 新清单 10 张保留=${protectedKept} 落盘=${left.length}/512（上限回落到基础 512）`,
  };
}

/** 空清单：基础 512 上限的 mtime-LRU 仍成立（最旧 1 个被删，其余保留）。 */
async function judgeEmptyInventoryLru({ factory } = {}) {
  const dir = freshDir('l-empty');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  await kit.warmImagePreviews([], () => {}); // 空清单：记录 {thumbs: []}
  const names = [];
  for (let i = 0; i < 513; i += 1) {
    const name = staleThumbName(i);
    const p = join(kit.imageThumbDir(), name);
    writeFileSync(p, 'STALE');
    const t = new Date(STALE_BASE_MS + i * 1000);
    utimesSync(p, t, t);
    names.push(name);
  }
  kit.pruneImagePreviewCache();
  const oldestGone = !existsSync(join(kit.imageThumbDir(), names[0]));
  const newestKept = existsSync(join(kit.imageThumbDir(), names[512]));
  return {
    ok: calls.length === 0 && thumbFiles(kit).length === 512 && oldestGone && newestKept,
    detail: `spawn=${calls.length} 最旧被删=${oldestGone} 落盘=${thumbFiles(kit).length}/512`,
  };
}

/**
 * 删除失败不让步：用一个「目录」伪造成不可 unlink 的 ip_*.jpg（Windows EPERM / POSIX EISDIR），
 * 让它成为最旧的淘汰候选、同时让文件数超上限 1。旧实现的兜底第二轮会为了凑数删掉受保护的
 * 清单内缩略图；修复后只做非保护项的尽力删除，受保护项必须全保留。
 */
async function judgeProtectedSurvivesFailedUnlink({ factory } = {}) {
  const dir = freshDir('l-keep-on-fail');
  const { spawnFfmpeg, calls } = makeSpawn({ delayMs: 5 });
  const kit = kitFor(dir, spawnFfmpeg, factory);
  const srcs = makeHotInventory(kit, 'l-keep-on-fail');
  await kit.warmImagePreviews(srcs, () => {});
  const stuckName = staleThumbName(99999);
  const stuckPath = join(kit.imageThumbDir(), stuckName);
  mkdirSync(stuckPath, { recursive: true });
  utimesSync(stuckPath, STALE_MTIME, STALE_MTIME);
  const countIps = () => readdirSync(kit.imageThumbDir()).filter((n) => n.startsWith('ip_') && n.endsWith('.jpg')).length;
  const before = countIps();
  kit.pruneImagePreviewCache();
  const after = countIps();
  const allProtectedKept = srcs.every((s) => existsSync(kit.imageThumbPath(s)));
  return {
    ok: calls.length === 0 && allProtectedKept && existsSync(stuckPath) && before === BIG_INVENTORY + 1 && after === before,
    detail: `spawn=${calls.length} 受保护全保留=${allProtectedKept} 删除失败项保留=${existsSync(stuckPath)} 落盘=${before}→${after}`,
  };
}

const setWarmMaxEnv = (v) => {
  if (v === undefined) delete process.env.DSH_WE_PREVIEW_WARM_MAX;
  else process.env.DSH_WE_PREVIEW_WARM_MAX = v;
};
const setGapEnv = (v) => {
  if (v === undefined) delete process.env.DSH_WE_PREVIEW_WARM_GAP_MS;
  else process.env.DSH_WE_PREVIEW_WARM_GAP_MS = v;
};

/** 以指定 DSH_WE_PREVIEW_WARM_MAX 加载一份新模块实例（常量是模块加载期 IIFE 定格）。 */
async function importKitWithWarmMax(value, tag, spawnFfmpeg, dir) {
  const prev = process.env.DSH_WE_PREVIEW_WARM_MAX;
  setWarmMaxEnv(value);
  try {
    const mod = await import(pathToFileURL(SRC).href + '?warmmax=' + tag + '-' + (++seq));
    return kitFor(dir, spawnFfmpeg, mod.createImagePreviewKit);
  } finally { setWarmMaxEnv(prev); }
}

/** 默认不设限 + 重复暖预览 0 spawn：GAP=0 实例下 520 张冷库一轮全生成；新 kit 再暖同库存 0 spawn；滚全库 0 spawn。 */
async function judgeFullLibraryWarm(srcs) {
  const dir = freshDir('l-full');
  const spawn = makeSpawn({ delayMs: 0 });
  const gapPrev = process.env.DSH_WE_PREVIEW_WARM_GAP_MS;
  const maxPrev = process.env.DSH_WE_PREVIEW_WARM_MAX;
  setGapEnv('0');
  setWarmMaxEnv(undefined);
  let mod;
  try { mod = await import(pathToFileURL(SRC).href + '?fullwarm=' + (++seq)); }
  finally { setGapEnv(gapPrev); setWarmMaxEnv(maxPrev); }
  const kitA = kitFor(dir, spawn.spawnFfmpeg, mod.createImagePreviewKit);
  const madeA = await kitA.warmImagePreviews(srcs, () => {});
  const spawnA = spawn.calls.length;
  const kitB = kitFor(dir, spawn.spawnFfmpeg, mod.createImagePreviewKit); // 模拟重启后/再次 buildInventory
  const madeB = await kitB.warmImagePreviews(srcs, () => {});
  const spawnB = spawn.calls.length;
  await Promise.all(srcs.map((s) => kitB.ensureImagePreview(s)));
  const spawnScroll = spawn.calls.length;
  kitB.pruneImagePreviewCache();
  const kept = thumbFiles(kitB).length;
  return {
    ok: madeA === BIG_INVENTORY && spawnA === BIG_INVENTORY
      && madeB === 0 && spawnB === spawnA && spawnScroll === spawnA && kept === BIG_INVENTORY,
    detail: `首轮生成=${madeA}/${BIG_INVENTORY} spawn=${spawnA}；第二轮生成=${madeB} 新增 spawn=${spawnB - spawnA}；滚全库新增 spawn=${spawnScroll - spawnB}；prune 后=${kept}`,
  };
}

// ═══════════════════════════════ 执行 ═══════════════════════════════

section('A. 双队列让路（用户请求永远插队，#469 核心）');
await pair('A 用户请求先于预热被放行（闸满时的完成顺序与 spawn 顺序）', judgeUserFirst, 'warm-first',
  [['const next = waiters.shift() || warmWaiters.shift();', 'const next = warmWaiters.shift() || waiters.shift();']]);

section('B. 预热串行 + 张间呼吸');
// 串行由循环体**两个 await** 共同保证（await ensureImagePreview + await GAP sleep），
// 只拆一个另一个仍会把节奏错开（峰值仍 1）——变异体必须同时拆掉两个才是真"连发"。
await pair('B 单轮预热并发峰值 = 1 且张间隔 ≥ 60ms', judgeWarmSerial, 'parallel-warm', [
  // #532：默认并发 2 → 1 之后，"去掉呼吸"不再能让预热并发起来 ⇒ 变异体必须同时把闸放大，
  // 否则负对照会假绿（判据测的是"串行 + 呼吸"两个条件，缺一个都不算变异）。
  ['if (!Number.isFinite(n)) return 1;', 'if (!Number.isFinite(n)) return 8;'],
  ['const out = await ensureImagePreview(abs, { warm: true }).catch(() => null);', 'const out = ensureImagePreview(abs, { warm: true }).catch(() => null);'],
  [`if (!hot && out && i < total && IMAGE_PREVIEW_WARM_GAP_MS > 0) {\n            await new Promise((resolve) => { setTimeout(resolve, IMAGE_PREVIEW_WARM_GAP_MS); });\n          }`, ''],
]);
await pair('B 张间呼吸间隔存在（GAP 默认 100ms）', judgeWarmSerial, 'no-gap',
  [['n >= 0 && n <= 5000 ? n : 100', 'n >= 0 && n <= 5000 ? n : 0']]);

section('C. 冷却期');
await pair('C 上一轮刚跑完，第二轮直接跳过（spawn 不增长）', judgeWarmCooldown, 'no-cooldown',
  [['if (Date.now() - lastWarmAt < IMAGE_PREVIEW_WARM_COOLDOWN_MS) return 0;', '']]);

section('D. DSH_WE_PREVIEW_WARM=0 整体关闭');
await pair('D 关闭开关生效（不 spawn、返回 0）', judgeWarmDisabled, 'no-off-switch',
  [["process.env.DSH_WE_PREVIEW_WARM === '0'", "process.env.DSH_WE_PREVIEW_WARM === '__never__'"]]);

section('E. 失败静默');
// 两条变异缺一不可：只删 warm 的 .catch 时 ensureImagePreview 自己的 catch 仍兜底（返回 null 不抛）；
// 只让内层 rethrow 时 warm 的 .catch 仍接住。两层都拆掉，"单张失败上抛打断整轮"才真正发生。
await pair('E 单张失败不抛、不打断整轮', judgeWarmToleratesFailure, 'warm-throws', [
  ['const out = await ensureImagePreview(abs, { warm: true }).catch(() => null);', 'const out = await ensureImagePreview(abs, { warm: true });'],
  ['      } catch {\n        if (ff !== undefined) markThumbFailure(out);\n        if (tmp) { try { unlinkSync(tmp); } catch { /* ignore */ } }\n        return null;\n      } finally {',
    '      } catch (e) {\n        throw e;\n      } finally {'],
]);

section('F. 已热条目短路');
await pair('F 已热缩略图不 spawn、不计生成（existsSync 短路）', judgeWarmSkipsHot, 'no-hot-skip',
  [['if (existsSync(out) && isUsableThumbFile(out)) return out;\n', ''],
   ['if (existsSync(out) && isUsableThumbFile(out)) return out;\n', '']]);

section('F2. 全热一轮：0 生成、不呼吸（#473 评审修复）');
await pair('F2 全热一轮不计数、不睡呼吸间隔', judgeWarmHotDoesNotSleep, 'hot-gap',
  [['if (!hot && out && i < total && IMAGE_PREVIEW_WARM_GAP_MS > 0) {', 'if (out && i < total && IMAGE_PREVIEW_WARM_GAP_MS > 0) {']]);

section('G. logFn 文案');
await pair('G 预热完成日志（warmed N/M thumbnails）', judgeWarmLog, 'log-drift',
  [['[image-preview] warmed ${generated}/${total} thumbnails', '[image-preview] done']]);

section('H. 同键合流');
await pair('H 预热与用户请求同键只 spawn 一次', judgeWarmInflightMerge, 'no-merge', [
  // 同上：默认串行后，去掉 in-flight 合并也不会真的 spawn 两次 ⇒ 必须把闸放大才判得出来。
  ['if (!Number.isFinite(n)) return 1;', 'if (!Number.isFinite(n)) return 8;'],
  ['const pending = INFLIGHT.get(out);\n    if (pending) return pending;\n', ''],
]);

section('K. 单飞');
await pair('K 上一轮在跑时第二轮直接返回 0（不叠跑）', judgeWarmSingleFlight, 'no-single-flight',
  [['if (warmRound) return 0;', '']]);

section('I. 接线：kernel → session → inventory');
pairText('I kernel 解构并暴露 warmImagePreviews + 返回面台账点名', judgeKernelFace, 'kernel-drop',
  KERNEL, [[', warmImagePreviews, pruneImagePreviewCache,', ', pruneImagePreviewCache,']]);
pairText('I session 适配器（token 反查 mediaMap）与 builder 注入', judgeSessionAdapter, 'session-drop',
  SESSION, [['pruneImagePreviewCache, warmImagePreviews,', 'pruneImagePreviewCache,']]);
pairText('I inventory rescan 收尾调用（typeof 守卫 + catch 兜底）', judgeInventoryCall, 'inventory-drop',
  INVENTORY, [[`if (typeof warmPreviewThumbs === 'function') {\n      warmPreviewThumbs(payload.wallpapers, log).catch(() => { /* 预热是优化 */ });\n    }`, '']]);

section('I2. 预热源解析：preview URL → 源图（URL 源 ?v= / 视频上传 / 图片白名单 / 去重）');
await pairThumbSources('I2 preview URL 解析（/preview + 剥 ?# + 排除 /video-preview/ + 去重）', 'thumb-source-naive',
  [['const m = /\\/preview\\/([A-Za-z0-9_-]+)(?:[?#]|$)/.exec(String(w.preview));',
    "const m = [null, String(w.preview).split('/').pop()];"]]);
await pairThumbSources('I2 非图片源不预热（与 /preview 路由同一白名单）', 'thumb-source-no-ext',
  [['    if (!/\\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(abs)) continue;\n', '']]);

section('J. env 常量钳制与默认（机械文本判据）');
pairText('J DSH_WE_PREVIEW_CONCURRENCY / GAP / WARM_MAX 钳制与总开关', judgeEnvClamps, 'clamp-drop',
  SRC, [['Math.max(1, Math.min(8, n))', 'n']]);
pairText('J2 DSH_WE_PREVIEW_WARM_MAX 默认 0（不设限，#532 S1-4）', judgeWarmMaxDefault, 'warmmax-default-512',
  SRC, [['return Number.isFinite(n) && n >= 0 ? n : 0;', 'return Number.isFinite(n) && n >= 0 ? n : 512;']]);

section('L. 缓存上限与库存对齐 + 清单保护（#532 S1-4）');
await pair('L 库存 520 > 512：全热滚完全库 0 spawn，prune 保留清单内 520 张、清掉 100 张清单外旧条目', judgeAlignedCap, 'cap-static-512',
  [['const limit = Math.max(IMAGE_PREVIEW_CACHE_MAX, protectedThumbs.size);', 'const limit = IMAGE_PREVIEW_CACHE_MAX;'],
   ['      if (ranked[i].keep) continue;\n', '']]);
await pair('L 升级首启无清单记录：prune 保守不清；记录写下后下次清扫收敛到库存张数', judgeUpgradeNoManifest, 'no-manifest-guard',
  [['    const protectedThumbs = readProtectedThumbs();\n    if (protectedThumbs === null) return;\n',
    '    const protectedThumbs = readProtectedThumbs() || new Set();\n']]);
await pair('L 清单内最旧条目保留、清单外最旧 3 个按 LRU 淘汰', judgeProtectedBeatsLru, 'no-keep-skip',
  [['      if (ranked[i].keep) continue;\n', '']]);
await pair('L 清单缩小（520 → 10）：上限回落 512，保护集合在冷却期也更新', judgeInventoryShrink, 'no-record',
  [['    await recordProtectedInventory(absList);\n', '']]);
await pair('L 空清单：基础 512 上限的 mtime-LRU 仍成立', judgeEmptyInventoryLru, 'base-cap-1024',
  [['const IMAGE_PREVIEW_CACHE_MAX = 512;', 'const IMAGE_PREVIEW_CACHE_MAX = 1024;']]);
{
  const keepOnFail = await judgeProtectedSurvivesFailedUnlink();
  check('L 删除失败的非保护项不会导致受保护缩略图被兜底轮误删（修复后仍保留全部清单内缩略图）',
    keepOnFail.ok, keepOnFail.detail);
}

section('L2. 默认不设限 + 重复暖预览 0 spawn（#532 S1-4）');
{
  const fullSrcs = Array.from({ length: BIG_INVENTORY }, (_, i) => freshFile(`l-full-src${i}`));
  const full = await judgeFullLibraryWarm(fullSrcs);
  check('L2 520 张冷库默认一轮全生成；再次暖预览/滚全库 0 spawn；prune 后仍 520', full.ok, full.detail);
  // 负对照：变异体把默认改回 512 ⇒ 只生成 512 张（判据判红）。
  const mutSpawn = makeSpawn({ delayMs: 0 });
  const mutDir = freshDir('l-full-mut');
  const gapPrev = process.env.DSH_WE_PREVIEW_WARM_GAP_MS;
  const maxPrev = process.env.DSH_WE_PREVIEW_WARM_MAX;
  setGapEnv('0');
  setWarmMaxEnv(undefined);
  let mutMod;
  try {
    mutMod = await loadMutant('warmmax-default-512', [['Number.isFinite(n) && n >= 0 ? n : 0', 'Number.isFinite(n) && n >= 0 ? n : 512']]);
  } finally { setGapEnv(gapPrev); setWarmMaxEnv(maxPrev); }
  const mutKit = kitFor(mutDir, mutSpawn.spawnFfmpeg, mutMod.createImagePreviewKit);
  const mutMade = await mutKit.warmImagePreviews(fullSrcs, () => {});
  check('L2 默认不设限的负对照（变异体默认 512）必须判红：只生成 512 ≠ 520',
    mutMade !== BIG_INVENTORY, `made=${mutMade}/${BIG_INVENTORY}`);
}

section('L-env. 显式 DSH_WE_PREVIEW_WARM_MAX 覆盖语义（N 截断 / 0 不设限 / 未设置不设限）');
{
  const dirCap = freshDir('l-env-cap');
  const capSpawn = makeSpawn({ delayMs: 5 });
  const capKit = await importKitWithWarmMax('1', 'cap', capSpawn.spawnFfmpeg, dirCap);
  const capSrcs = [1, 2, 3].map((n) => freshFile(`l-envcap-src${n}`));
  const capMade = await capKit.warmImagePreviews(capSrcs, () => {});
  const capHot = capSrcs.map((s) => existsSync(capKit.imageThumbPath(s)));
  check('L-env 显式 DSH_WE_PREVIEW_WARM_MAX=1：只预热 1 张（截断生效）',
    capMade === 1 && capSpawn.calls.length === 1 && capHot[0] && !capHot[1] && !capHot[2],
    `made=${capMade} spawn=${capSpawn.calls.length} hot=${capHot.join(',')}`);

  // 负对照：变异体忽略上限（capped 直接取 absList）⇒ 3 张全生成，判据判红。
  const dirMut = freshDir('l-env-cap-mut');
  const mutSpawn = makeSpawn({ delayMs: 5 });
  const mutSrcs = [4, 5, 6].map((n) => freshFile(`l-envcap-mut-src${n}`));
  const prevMutEnv = process.env.DSH_WE_PREVIEW_WARM_MAX;
  setWarmMaxEnv('1');
  let mutMod;
  try {
    mutMod = await loadMutant('warmmax-ignored',
      [['const capped = IMAGE_PREVIEW_WARM_MAX > 0 ? absList.slice(0, IMAGE_PREVIEW_WARM_MAX) : absList;', 'const capped = absList;']]);
  } finally { setWarmMaxEnv(prevMutEnv); }
  const mutKit = kitFor(dirMut, mutSpawn.spawnFfmpeg, mutMod.createImagePreviewKit);
  const mutMade = await mutKit.warmImagePreviews(mutSrcs, () => {});
  check('L-env 显式上限截断的负对照（变异体忽略 WARM_MAX）必须判红',
    !(mutMade === 1 && mutSpawn.calls.length === 1), `made=${mutMade} spawn=${mutSpawn.calls.length}`);

  const dirZero = freshDir('l-env-zero');
  const zeroSpawn = makeSpawn({ delayMs: 5 });
  const zeroKit = await importKitWithWarmMax('0', 'zero', zeroSpawn.spawnFfmpeg, dirZero);
  const zeroSrcs = [1, 2, 3].map((n) => freshFile(`l-envzero-src${n}`));
  const zeroMade = await zeroKit.warmImagePreviews(zeroSrcs, () => {});
  check('L-env 显式 DSH_WE_PREVIEW_WARM_MAX=0：不设限，3 张全预热',
    zeroMade === 3 && zeroSpawn.calls.length === 3, `made=${zeroMade} spawn=${zeroSpawn.calls.length}`);

  const dirUnset = freshDir('l-env-unset');
  const unsetSpawn = makeSpawn({ delayMs: 5 });
  const unsetKit = await importKitWithWarmMax(undefined, 'unset', unsetSpawn.spawnFfmpeg, dirUnset);
  const unsetSrcs = [1, 2, 3].map((n) => freshFile(`l-envunset-src${n}`));
  const unsetMade = await unsetKit.warmImagePreviews(unsetSrcs, () => {});
  check('L-env 未设置 DSH_WE_PREVIEW_WARM_MAX：默认不设限（与库存对齐），3 张全预热',
    unsetMade === 3 && unsetSpawn.calls.length === 3, `made=${unsetMade} spawn=${unsetSpawn.calls.length}`);
}

section('L. 发布前校验 / 唯一临时名 / 失败短 TTL 负缓存');
{
  const dir = freshDir('l-validation');
  const calls = [];
  let good = false;
  const kit = kitFor(dir, async (ff, args) => {
    const tmp = args[args.length - 1];
    calls.push(tmp);
    if (!good) writeFileSync(tmp, Buffer.alloc(0)); // ffmpeg 退出 0 但产出 0 字节
    else writeFileSync(tmp, JPEG_BYTES);
  });
  const src = freshFile('l-src');
  const out = kit.imageThumbPath(src);
  const first = await kit.ensureImagePreview(src);
  const second = await kit.ensureImagePreview(src);
  const failedTmp = calls[0];
  const noBadPublish = first === null && second === null && calls.length === 1
    && !existsSync(out) && typeof failedTmp === 'string'
    && failedTmp !== out + '.tmp' + process.pid
    && readdirSync(dir).every((n) => !n.includes('.tmp'));
  check('L1 无效/0 字节产出不发布；失败进短 TTL 负缓存（TTL 内不再 spawn），临时名非旧 pid 固定名',
    noBadPublish, `first=${first} second=${second} calls=${calls.length} outExists=${existsSync(out)} tmp=${failedTmp}`);
  const realNow = Date.now;
  good = true;
  let third;
  try {
    Date.now = () => realNow() + kit.IMAGE_PREVIEW_FAILURE_TTL_MS + 1;
    third = await kit.ensureImagePreview(src);
  } finally { Date.now = realNow; }
  const fourth = await kit.ensureImagePreview(src);
  check('L2 TTL 过期后重试成功并发布；随后命中缓存，两次临时名不同',
    third === out && fourth === out && calls.length === 2 && existsSync(out)
      && calls[0] !== calls[1] && isJpegPrefix(out),
    `third=${third} fourth=${fourth} calls=${calls.length}`);
  // 既有正式缓存若是 0 字节残片，同样不能走 existsSync 快路径永久命中；应重新生成并覆盖。
  const src2 = freshFile('l-src2');
  const out2 = kit.imageThumbPath(src2);
  writeFileSync(out2, Buffer.alloc(0));
  const repaired = await kit.ensureImagePreview(src2);
  check('L3 已存在的 0 字节正式残片不被当热缓存；重新生成后内容有效',
    repaired === out2 && calls.length === 3 && isJpegPrefix(out2), `repaired=${repaired} calls=${calls.length}`);
  check('L4 单张任务预算已从 60s 缩短（默认 < 60s），失败 TTL 为非零短窗口',
    kit.IMAGE_PREVIEW_JOB_TIMEOUT_MS > 0 && kit.IMAGE_PREVIEW_JOB_TIMEOUT_MS < 60000
      && kit.IMAGE_PREVIEW_FAILURE_TTL_MS > 0 && kit.IMAGE_PREVIEW_FAILURE_TTL_MS <= 60000,
    `timeout=${kit.IMAGE_PREVIEW_JOB_TIMEOUT_MS} ttl=${kit.IMAGE_PREVIEW_FAILURE_TTL_MS}`);
}

function isJpegPrefix(p) {
  try {
    const b = readFileSync(p);
    return b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  } catch { return false; }
}

console.log(`\nIMAGE PREVIEW WARM CHECKS ${stats.failed === 0 ? 'PASSED' : 'FAILED'} — ${stats.passed} passed, ${stats.failed} failed (变异体 ${mutants})`);
if (stats.failed > 0) process.exit(1);
