#!/usr/bin/env node
/**
 * verify-scene-probe.mjs —— `lib/media/scene-probe.js` 的聚焦判据。
 *
 * 被测对象：`createSceneProbeKit({ atomicWriteFileP, ensureFrameCacheDir })` 返回的两本账 ——
 * 「scene 主文件是否内嵌 MP4」的有界 LRU 探测账 与 「独立音轨抽取」账。
 *
 * 为什么值得一条独立守卫：这两本账是 `/inventory` 的 `sceneVideo` 字段与 `/scene-audio` 路由的
 * **唯一来源**。字段说谎（把"没探测过"当成 `false`）会让客户端直接不发 `/scene-video/<token>`；
 * 音轨账挑错文件则会让场景静音。两者都是"用户会撞上"的行为 ⇒ 硬档。
 *
 * 判据设计（DEV-GUIDE §4.7）：
 *   · 每个正向判据都配**同一段判据代码**喂进去的变异体（负对照）—— 变异体必须被判红，
 *     否则这条判据是恒真的。变异体由 `lib/media/scene-probe.js` 源码文本现场改写而成，
 *     落在 `.test-cache/` 下（不动 `lib/`）。
 *   · 不依赖仓库 fixture：全部在 `.test-cache/scene-probe/` 里现造。
 *   · 覆盖面地板写在 `if` 之外（G 段），跳过项会被点名。
 */
import { mkdirSync, writeFileSync, statSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSceneProbeKit } from '../lib/media/scene-probe.js';
import { freshDir } from './tools/fresh-dir.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ISO = join(ROOT, '.test-cache', 'scene-probe-guard');
const SRC = join(ROOT, 'lib', 'media', 'scene-probe.js');

let passed = 0; let failed = 0;
function check (name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? ' — ' + detail : ''));
}
function section (title) { console.log('\n' + title); }

// ── 沙盒与注入点 ────────────────────────────────────────────────────────────
freshDir(ISO);

/** 注入点 1：音轨产物落到哪（本守卫自己决定，正是注入点的意义）。 */
function frameDir (name) {
  const d = join(ISO, name);
  mkdirSync(d, { recursive: true });
  return d;
}

/** 造一个 kit + 记录落盘次数（注入点 2：原子写由调用方给）。 */
function makeKit (name = 'kit') {
  const writes = [];
  const kit = createSceneProbeKit({
    atomicWriteFileP: async (file, data) => { writes.push({ file, bytes: Buffer.from(data).length }); writeFileSync(file, data); },
    ensureFrameCacheDir: () => frameDir(name),
  });
  return { kit, writes };
}

/** 最小合法 PKG（raw 条目），用于制造「先失败、修好后重探成功」的同一缓存键。 */
function buildPkg (entries) {
  const parts = [];
  const index = [];
  let offset = 0;
  for (const { path, bytes } of entries) {
    index.push({ path, offset, length: bytes.length });
    parts.push(bytes);
    offset += bytes.length;
  }
  const headerSize = 12 + 8 + index.reduce((n, e) => n + 4 + Buffer.byteLength(e.path, 'utf8') + 8, 0);
  const header = Buffer.alloc(headerSize);
  let p = 0;
  header.writeInt32LE(8, p); p += 4;
  header.write('PKGV0001', p, 'ascii'); p += 8;
  header.writeInt32LE(index.length, p); p += 4;
  for (const e of index) {
    header.writeInt32LE(Buffer.byteLength(e.path, 'utf8'), p); p += 4;
    header.write(e.path, p, 'utf8'); p += Buffer.byteLength(e.path, 'utf8');
    header.writeUInt32LE(e.offset, p); p += 4;
    header.writeUInt32LE(e.length, p); p += 4;
  }
  return Buffer.concat([header.subarray(0, p), ...parts]);
}

/** 把 `lib/media/scene-probe.js` 的源码改写成一个变异体，落到 `.test-cache/` 后 import 回来。
 *  相对 import 改写成绝对 file: URL —— 否则 tmp 目录里解析不到 `./scene-manifest.js`。 */
let mutantSeq = 0;
async function loadMutant (label, transform) {
  const src = readFileSync(SRC, 'utf8');
  const out = transform(src);
  if (out === src) throw new Error('变异体没改到源码（判据会失真）: ' + label);
  const patched = out
    // ⚠️ 用**正则**替 specifier（不是写死 `'./scene-manifest.js'`）：真源在 lib/media/ 下，
// 相对路径是 `../scene-manifest.js` —— 写死 `./` 会让改写落空，临时目录里就解析不到该模块。
    .replace(/['"][^'"]*scene-manifest\.js['"]/, JSON.stringify(pathToFileURL(join(ROOT, 'lib', 'scene-manifest.js')).href))
    // 同上：specifier 形式容忍（真源可能用 `../pkg-read.js`）。
    .replace(/['"][^'"]*pkg-read\.js['"]/, JSON.stringify(pathToFileURL(join(ROOT, 'lib', 'pkg-read.js')).href))
    // #208 起 scene-probe 也 import 缓存键派生点（`../cache-keys.js`）—— 变异体落在 tmp 目录，
    // 不把这条 specifier 改成绝对 file: URL 就会 ERR_MODULE_NOT_FOUND（本守卫曾因此整片短路）。
    .replace(/['"][^'"]*cache-keys\.js['"]/, JSON.stringify(pathToFileURL(join(ROOT, 'lib', 'cache-keys.js')).href));
  const dir = join(ISO, 'mutants');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, (mutantSeq++) + '-' + label + '.mjs');
  writeFileSync(file, patched);
  const mod = await import(pathToFileURL(file).href);
  const writes = [];
  const kit = mod.createSceneProbeKit({
    atomicWriteFileP: async (f, d) => { writes.push({ file: f, bytes: Buffer.from(d).length }); writeFileSync(f, d); },
    ensureFrameCacheDir: () => frameDir('mutant-' + label),
  });
  return { kit, writes };
}

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** 轮询后台泵直到账本有答案（有超时 ⇒ 卡死会判红而不是挂住）。 */
async function waitFor (get, key, ms = 3000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const v = get(key);
    if (v !== undefined) return v;
    await sleep(10);
  }
  return undefined;
}

// ── 判据本体（正/负对照共用）─────────────────────────────────────────────────
/** ① 未知必须是"未知"：`undefined`，不是 `false`（`/inventory` 的诚实性根据）。 */
const unknownIsHonest = (get, key) => get(key) === undefined;

/** ③ 有界 LRU：先证明"512 条都留得住"，再证明"第 513 条挤掉最旧的" ⇒ 上限恰好 512。 */
function lruBoundHolds (set, get) {
  for (let i = 0; i < 512; i++) set('k' + i, true);
  const keepAll = get('k0') === true && get('k255') === true && get('k511') === true;
  get('k0'); // 读一次 ⇒ 提升到队尾
  set('k512', true); // 超限 ⇒ 淘汰队头（此时是 k1，不是 k0）
  return keepAll && get('k1') === undefined && get('k0') === true && get('k2') === true;
}

/** ⑥ 音轨抽取：唯一一次落盘、挑最大音频、可缓存 —— 全部走这一条。 */
async function audioPickHolds (kit, writes, dirAbs, wantExt, wantBytes) {
  const target = await kit.ensureSceneAudio(join(dirAbs, 'scene.json'));
  const ok1 = typeof target === 'string' && target.endsWith('.' + wantExt)
    && statSync(target).size === wantBytes && writes.length === 1;
  const again = await kit.ensureSceneAudio(join(dirAbs, 'scene.json'));
  return ok1 && again === target && writes.length === 1;
}

// ═══ A. 未知 ≠ 否 ═══════════════════════════════════════════════════════════
await (async () => {
  section('A. 未知 ≠ 否（`/inventory` 的 sceneVideo 字段不说谎的根据）');
  const { kit } = makeKit('a');
  const key = kit.sceneVideoProbeKey(join(ISO, 'no-such.pkg'), 1);
  check('A1 从没探测过的键 ⇒ undefined（未知），不是 false',
    unknownIsHonest(kit.sceneVideoProbeGet, key), '得到 ' + String(kit.sceneVideoProbeGet(key)));

  // 负对照：把"未知"改成"否"的变异体，必须被**同一段**判据判红。
  const evil = await loadMutant('unknown-as-false', (s) => s.replace(
    'if (!_sceneVideoProbeCache.has(key)) return undefined;',
    'if (!_sceneVideoProbeCache.has(key)) return false;'));
  const evilKey = evil.kit.sceneVideoProbeKey(join(ISO, 'no-such.pkg'), 1);
  check('A2 负对照：变异体把未知冒充成 false ⇒ 同一条判据判红',
    unknownIsHonest(evil.kit.sceneVideoProbeGet, evilKey) === false,
    '变异体返回 ' + String(evil.kit.sceneVideoProbeGet(evilKey)));
})();

// ═══ B. 往返与覆盖 ═══════════════════════════════════════════════════════════
await (async () => {
  section('B. set/get 往返，且结果可被修正（true → false）');
  const { kit } = makeKit('b');
  const k1 = kit.sceneVideoProbeKey(join(ISO, 'a.pkg'), 100);
  const k2 = kit.sceneVideoProbeKey(join(ISO, 'b.pkg'), 100);
  kit.sceneVideoProbeSet(k1, true);
  kit.sceneVideoProbeSet(k2, false);
  check('B1 写入什么读出什么（true / false 都如实留着，不做真值合并）',
    kit.sceneVideoProbeGet(k1) === true && kit.sceneVideoProbeGet(k2) === false);
  kit.sceneVideoProbeSet(k1, false);
  check('B2 同键覆盖：true → false 能修正（包改坏了之后不许留旧答案）',
    kit.sceneVideoProbeGet(k1) === false);
  kit.sceneVideoProbeSet(k2, 1);
  check('B3 非布尔输入被归一到布尔（账本里的值只有 true/false 两种形态）',
    kit.sceneVideoProbeGet(k2) === true);
})();

// ═══ C. 有界 LRU ════════════════════════════════════════════════════════════
await (async () => {
  section('C. 有界 LRU（上限恰好 512：少一条会被"512 条全在"抓住，多一条会被"第 513 条淘汰"抓住）');
  const { kit } = makeKit('c');
  check('C1 512 条全留得住 + 读过的会被提升 + 第 513 条淘汰最旧的',
    lruBoundHolds(kit.sceneVideoProbeSet, kit.sceneVideoProbeGet));

  const big = await loadMutant('cap-1024', (s) => s.replace(
    'const SCENE_VIDEO_PROBE_MAX = 512;', 'const SCENE_VIDEO_PROBE_MAX = 1024;'));
  check('C2 负对照：把上限改成 1024 的变异体 ⇒ 同一条判据判红（证明 C1 钉住了 512 这个数）',
    lruBoundHolds(big.kit.sceneVideoProbeSet, big.kit.sceneVideoProbeGet) === false);

  const small = await loadMutant('cap-256', (s) => s.replace(
    'const SCENE_VIDEO_PROBE_MAX = 512;', 'const SCENE_VIDEO_PROBE_MAX = 256;'));
  check('C3 负对照：把上限改成 256 的变异体 ⇒ 判红（有界不等于"越小越好"，512 是行为契约）',
    lruBoundHolds(small.kit.sceneVideoProbeSet, small.kit.sceneVideoProbeGet) === false);
})();

// ═══ D. 键含 mtime ══════════════════════════════════════════════════════════
await (async () => {
  section('D. 缓存键 = 路径 + mtime（换包/改包必须自动重探）');
  const { kit } = makeKit('d');
  const p = join(ISO, 'd.pkg');
  writeFileSync(p, 'x');
  const m = statSync(p).mtimeMs;
  check('D1 同一路径不同 mtime ⇒ 不同键（否则改了包还读旧答案）',
    kit.sceneVideoProbeKey(p, 1) !== kit.sceneVideoProbeKey(p, 2));
  check('D2 不传 mtime ⇒ 现取 stat（与显式传同一个值等价）',
    kit.sceneVideoProbeKey(p) === kit.sceneVideoProbeKey(p, m));
  const gone = join(ISO, 'never-existed.pkg');
  const g1 = kit.sceneVideoProbeKey(gone);
  const g2 = kit.sceneVideoProbeKey(gone); // 两次独立调用：稳定性必须来自"退化为 0"而不是别的东西
  const g0 = kit.sceneVideoProbeKey(gone, 0);
  check('D3 文件不存在 ⇒ mtime 退化为 0 且**稳定**（不许 NaN 混进键里，两次必须同键）',
    g1 === g2 && g1 === g0 && !/NaN/.test(g1), g1);
  writeFileSync(p, 'y');
  utimesSync(p, new Date(m + 5000), new Date(m + 5000));
  check('D4 改动 mtime 后键确实变了（D1 是真实语义，不是字符串拼接的巧合）',
    kit.sceneVideoProbeKey(p) !== kit.sceneVideoProbeKey(p, m));
})();

// ═══ E. 后台探测泵 ══════════════════════════════════════════════════════════
await (async () => {
  section('E. 后台探测泵：只对确认无视频记 false；异常保持未知并可重试');
  const { kit } = makeKit('e');

  // 松散 scene 目录（`.json` 主文件）里没有内嵌 MP4 ⇒ 探到 false。
  const bare = join(ISO, 'bare-scene');
  mkdirSync(bare, { recursive: true });
  writeFileSync(join(bare, 'scene.json'), JSON.stringify({ type: 'scene' }));
  const kLoose = kit.sceneVideoProbeKey(join(bare, 'scene.json'), 1);
  kit.scheduleSceneVideoProbe(join(bare, 'scene.json'), kLoose);
  const loose = await waitFor(kit.sceneVideoProbeGet, kLoose);
  check('E1 无内嵌 MP4 的松散 scene 目录 ⇒ 后台探到 false（不是"永远未知"）', loose === false, String(loose));

  // 坏 pkg：解析抛异常 ⇒ 不写否定缓存（保持未知），异常不许冒到调用方。
  const badPkg = join(ISO, 'broken.pkg');
  writeFileSync(badPkg, Buffer.from('NOT-A-PKG'.repeat(64)));
  const kBad = kit.sceneVideoProbeKey(badPkg, 1);
  kit.scheduleSceneVideoProbe(badPkg, kBad);
  await sleep(150);
  check('E2 坏 pkg 探测抛异常 ⇒ 账本仍是 undefined（不凭异常写 false），异常不冒到调用方',
    kit.sceneVideoProbeGet(kBad) === undefined, String(kit.sceneVideoProbeGet(kBad)));

  // 同一 key（把文件修好）再 schedule：因为失败没入缓存，必须能重探成功并记 true。
  const tex = Buffer.alloc(600, 0xab);
  tex.writeUInt32LE(600, 0); tex.write('ftyp', 4, 'ascii');
  writeFileSync(badPkg, buildPkg([{ path: 'scene.json', bytes: Buffer.from('{}') }, { path: 'main.tex', bytes: tex }]));
  kit.scheduleSceneVideoProbe(badPkg, kBad);
  const retried = await waitFor(kit.sceneVideoProbeGet, kBad);
  check('E2b 失败未写否定缓存：修正同一 pkg（同 key）后重新 schedule 能探到 true',
    retried === true, String(retried));

  // 单条 .tex 读取/解压失败不能被“其它 .tex 能读且不是视频”掩盖成确定 false。
  const { probeSceneVideoFromPkgFile } = await import('../lib/scene-manifest.js');
  const goodTex = Buffer.alloc(600, 0xab);
  const badTex = Buffer.alloc(24);
  badTex.writeUInt32LE(1000, 0); // originalSize，骗过 parsePkgHead 的长度预检
  badTex.writeInt32LE(1000, 8);
  badTex.writeInt32LE(8, 12);
  badTex.fill(0xff, 16, 24);     // 真正解压时抛错
  const mixedPkg = join(ISO, 'mixed-corrupt.pkg');
  writeFileSync(mixedPkg, buildPkg([
    { path: 'a/good.tex', bytes: goodTex },
    { path: 'a/bad.tex', bytes: badTex },
  ]));
  let mixedThrew = false;
  try { await probeSceneVideoFromPkgFile(mixedPkg); } catch { mixedThrew = true; }
  check('E2c 可读非视频 .tex + 损坏 .tex ⇒ 探测抛“不完整”，不再返回确定 false', mixedThrew);
  const kMixed = kit.sceneVideoProbeKey(mixedPkg, 1);
  kit.scheduleSceneVideoProbe(mixedPkg, kMixed);
  await sleep(150);
  check('E2d 该混合包的后台探测也不写否定缓存（保持未知，允许以后重试）',
    kit.sceneVideoProbeGet(kMixed) === undefined, String(kit.sceneVideoProbeGet(kMixed)));

  // 已有结果时不再排队/重探（幂等）。
  kit.sceneVideoProbeSet(kBad, true);
  kit.scheduleSceneVideoProbe(badPkg, kBad);
  await sleep(30);
  check('E3 已有结果 ⇒ schedule 不再覆盖它（真实路由回填的结果优先）',
    kit.sceneVideoProbeGet(kBad) === true);

  // 负对照：把「异常保持未知」改回「异常记 false」⇒ E2 同一条判据必须判红。
  const evil = await loadMutant('pump-exception-false', (s) => s.replace(
    '        } catch { has = undefined; }', '        } catch { has = false; }'));
  const brokenEvil = join(ISO, 'broken-evil.pkg');
  writeFileSync(brokenEvil, Buffer.from('NOT-A-PKG'.repeat(64)));
  const kT = evil.kit.sceneVideoProbeKey(brokenEvil, 1);
  evil.kit.scheduleSceneVideoProbe(brokenEvil, kT);
  const evilValue = await waitFor(evil.kit.sceneVideoProbeGet, kT, 1500);
  check('E4 负对照：变异体把异常记成 false ⇒ 与 E2 同一条「保持未知」判据判红',
    evil.kit.sceneVideoProbeGet(kT) === false && evilValue === false, '变异体得到 ' + String(evilValue));
})();

// ═══ F. 音轨抽取 ════════════════════════════════════════════════════════════
await (async () => {
  section('F. 音轨抽取：取最大音频（非 .txt）、只落一次盘、可缓存');
  const dir = join(ISO, 'loose-audio');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'scene.json'), JSON.stringify({ type: 'scene' }));
  writeFileSync(join(dir, 'a.mp3'), Buffer.alloc(1024, 0x11));
  const ogg = Buffer.alloc(4096); for (let i = 0; i < ogg.length; i++) ogg[i] = i % 251;
  writeFileSync(join(dir, 'b.ogg'), ogg);
  writeFileSync(join(dir, 'notes.txt'), Buffer.alloc(9216, 0x22)); // 比音频大，但后缀不是音频

  const { kit, writes } = makeKit('f');
  check('F1 取最大的**音频**（4096B 的 .ogg），不是最大的文件（9216B 的 .txt），且恰好落盘一次',
    await audioPickHolds(kit, writes, dir, 'ogg', 4096),
    'writes=' + JSON.stringify(writes.map((w) => w.bytes)));
  const got = await kit.ensureSceneAudio(join(dir, 'scene.json'));
  check('F2 落盘内容就是 b.ogg 的字节（不是空文件 / 不是 txt）',
    readFileSync(got).equals(ogg));

  const silent = join(ISO, 'silent-scene');
  mkdirSync(silent, { recursive: true });
  writeFileSync(join(silent, 'scene.json'), '{}');
  check('F3 目录里没有音频 ⇒ null（不是抛错、不是编一个路径出来）',
    await kit.ensureSceneAudio(join(silent, 'scene.json')) === null);
  check('F4 主文件不存在 ⇒ null（不抛）',
    await kit.ensureSceneAudio(join(ISO, 'nope', 'scene.json')) === null);
  check('F5 不是 pkg 也不是目录主文件（坏 pkg）⇒ null',
    await kit.ensureSceneAudio(join(ISO, 'broken.pkg')) === null);

  // 负对照：让"取最大"退化成"取第一个"⇒ 同一条判据必须判红（否则"取最大"根本没人验）。
  const firstWins = await loadMutant('audio-first-wins', (s) => s.replace(
    'if (!best || st.size > best.size) best = { path: p,', 'if (!best) best = { path: p,'));
  check('F6 负对照：变异体把"取最大音频"退化成"取第一个" ⇒ 判据判红（会挑到 1024B 的 .mp3）',
    await audioPickHolds(firstWins.kit, firstWins.writes, dir, 'ogg', 4096) === false);
})();

// ═══ H. /scene-video 路由：异常不写永久否定缓存 ═════════════════════════════
await (async () => {
  section('H. /scene-video 路由：异常不写永久否定缓存（只对"确实没有内嵌 MP4"记 false）');
  const { registerSceneMediaRoutes } = await import('../packages/media-bridge/lib/routes/scene-media.js');
  const { fakeRes, fakeReq } = await import('./tools/fake-http.mjs');

  /** 走一次真实的 /scene-video handler（注入桩 deps），返回响应与 probeSet 调用记录。 */
  async function hitSceneVideo ({ extract, atomicWrite } = {}) {
    const probeSets = [];
    const routes = [];
    registerSceneMediaRoutes({ register(route) { routes.push(route); return () => {}; } }, {
      disposers: [], base: '/wallpaper-engine',
      mediaMap: new Map([['tok', join(ISO, 'fake', 'scene.pkg')]]),
      serveFile: () => {},
      ensureFrameCacheDir: () => join(ISO, 'scene-media-route'),
      sceneVideoProbeKey: (abs, mtime) => 'probe:' + abs + '|' + mtime,
      sceneVideoProbeSet: (key, has) => probeSets.push([key, has]),
      atomicWriteFileP: atomicWrite || (async () => {}),
      ensureSceneAudio: async () => null,
      SCENE_VIDEO_INFLIGHT: new Map(),
      extractSceneVideoFromDir: () => { throw new Error('dir extractor should not be used'); },
      extractSceneVideoFromPkgFile: extract || (async () => { throw new Error('transient extract failure'); }),
      cacheKeyFor: (...parts) => 'k-' + parts.join('-'),
    });
    const route = routes.find((r) => r.path === '/wallpaper-engine/scene-video');
    const res = fakeRes();
    route.handler(fakeReq('/wallpaper-engine/scene-video/tok'), res);
    if (!res.__state.ended) {
      await new Promise((resolveFn) => {
        const t = setTimeout(resolveFn, 3000);
        res.on('finish', () => { clearTimeout(t); resolveFn(); });
      });
    }
    return { res, probeSets };
  }

  const thrown = await hitSceneVideo({ extract: async () => { throw new Error('EBUSY (transient)'); } });
  check('H1 提取抛异常 ⇒ 500，且不写 probe=false（瞬时失败不会把视频永久藏起来）',
    thrown.res.__state.status === 500 && thrown.probeSets.length === 0,
    'status=' + thrown.res.__state.status + ' sets=' + JSON.stringify(thrown.probeSets));

  const empty = await hitSceneVideo({ extract: async () => Buffer.alloc(0) });
  check('H2 确实没有内嵌 MP4（提取返回空）⇒ 404 且仍记 probe=false（否定缓存的正当路径没被删）',
    empty.res.__state.status === 404 && empty.probeSets.some(([, has]) => has === false),
    'status=' + empty.res.__state.status + ' sets=' + JSON.stringify(empty.probeSets));

  const writeFailed = await hitSceneVideo({
    extract: async () => Buffer.from('fake-mp4-bytes'),
    atomicWrite: async () => { throw new Error('ENOSPC (transient)'); },
  });
  check('H3 已提取到字节但落盘失败 ⇒ 500，且不写 probe=false（下一次仍可重试）',
    writeFailed.res.__state.status === 500 && writeFailed.probeSets.length === 0,
    'status=' + writeFailed.res.__state.status + ' sets=' + JSON.stringify(writeFailed.probeSets));

  // 负对照（源级别名）：把 catch 里的「记否」加回去，同一形态必须被识别为会写否定缓存。
  const routeSrcNow = readFileSync(join(ROOT, 'packages', 'media-bridge', 'lib', 'routes', 'scene-media.js'), 'utf8');
  const negativeInCatch = /catch \(e\) \{\s*sceneVideoProbeSet\(probeKey, false\)/.test(routeSrcNow);
  check('H4 源码形态：catch 分支不再调用 sceneVideoProbeSet(probeKey, false)', negativeInCatch === false);
})();

// ═══ G. 覆盖面地板 ══════════════════════════════════════════════════════════
section('G. 覆盖面地板（防"判据在空域上恒真"）');
check('G1 正向判据数 ≥ 15（本文件真跑出结论的用例数，不许靠跳过凑绿）', passed >= 15, 'passed=' + passed);
check('G2 负对照（变异体）数 ≥ 5（每条判据都有牙齿）', mutantSeq >= 5, 'mutants=' + mutantSeq);
check('G3 本文件确实 import 了被测模块（不是隔着别的东西判）',
  typeof createSceneProbeKit === 'function' && readFileSync(SRC, 'utf8').includes('export function createSceneProbeKit'));

console.log('');
if (failed) {
  console.log(`SCENE-PROBE CHECKS FAILED — ${failed} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`ALL SCENE-PROBE CHECKS PASSED (${passed})`);
