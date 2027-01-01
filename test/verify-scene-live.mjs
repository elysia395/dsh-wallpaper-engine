#!/usr/bin/env node
/**
 * verify-scene-live.mjs — WebWallGL live render pipeline self-test.
 *
 * Levels:
 *   A. Renderer page + engine: lib/webwallgl/ carries our adapter page, which
 *      loads the self-contained global engine build from the `webwallgl` npm
 *      dependency (./engine/webwallgl.global.min.js, classic script), and
 *      defines every __wp method the client calls; the engine bundle still
 *      carries the web shim the host extracts.
 *   B. /scene-live route (mock webServer): index.html, the page module and the
 *      engine serve with the right mime/cache headers, the directory fences
 *      reject escapes (encoded ../), and non-GET is 405.
 *   C. /scene-files route: a synthetic Steam library fixture (DSH_WE_STEAM_ROOT
 *      → temp dir with steamapps/common/wallpaper_engine + workshop content)
 *      drives the real inventory so a token gets minted; asserts scene pkg /
 *      project.json byte-for-byte serving, the fence, unknown-token 404,
 *      missing-subpath 404 and Range/206.
 *   D. Client source contract: src/client.js exposes the live pieces
 *      (priority chain, heartbeat, audio mux, key extension) — cheap static
 *      assertions that fail loudly when a refactor drops the wiring.
 *
 * Runs anywhere (no Steam needed — the fixture is synthetic).
 *
 * Usage:  node test/verify-scene-live.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, symlinkSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { runInNewContext } from 'node:vm';
// 剥注释：共享的字符串感知实现（`verify-module-layout` 的『剥注释必须字符串感知』一节钉住"不许再用朴素正则"）。
import { stripComments, stripExportBlocks } from './tools/js-text.mjs';
// 子包登记面的**发现层**：T2 起子包构建数据是逐包配方 JSON，本守卫不写死 packages/fx / packages/parallax。
import { discoverPackages } from './tools/packages.mjs';
// 刀3：样式族取文（8 个域模块 + 组装点，构建序拼接）。刀6：客户端正文族（正文 + 助手模块）。
import { styleText, panelSources, panelText, liveText, clientText } from './tools/src-scope.mjs';
// 单独 import `src/**` 时补上 bundle 作用域的取词层（面板渲染器直接用 weT；见该 shim 的文件头）。
import { installWeTShim } from './tools/weT-shim.mjs';
// 判据工具（计数打点 / 函数体取法）与 `test/verify-client.mjs` 共用同一份实现：
// 两处各留一份就是两处会各自漂的判据面。契约见该文件头（`fnNameBody` 的朴素截断是契约）。
import { createCheck, normCrlf, braceBody, fnNameBody as fnBody } from './tools/assert-harness.mjs';
import { runPanelHarness } from './tools/panel-harness.mjs';
import { fakeRes, fakeReq, fakeReqBody } from './tools/fake-http.mjs';
import { createShimSeedKit } from '../lib/shim-seed.js';
installWeTShim();

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ── A3 之后 fx / parallax 两族的浏览器半边住在**自己的子包**里 ─────────────────────
// 源码在 packages/<pkg>/src/**，产物在 packages/<pkg>/lib/client.<短名>.js（宿主按
// cordis.patch.yml 的行名加载子包行，行再提供自己的浏览器半边）。本守卫里对这四个文件
// 的读盘 / import 全都走下面这两枚定位器 —— 落点散在十处，写死字符串必再漂一次。
const subFxFile = (f) => join(root, 'packages', 'fx', 'src', f);
const subParallaxFile = (f) => join(root, 'packages', 'parallax', 'src', f);
const SUB_FX_PRODUCT = join(root, 'packages', 'fx', 'lib', 'client.fx.js');
const SUB_PARALLAX_PRODUCT = join(root, 'packages', 'parallax', 'lib', 'client.parallax.js');

/** 子包构建配方（`packages/<pkg>/client.build.json`）的取文 —— 本守卫唯一的子包登记面。
 *
 *  T2 起 `scripts/build-client.mjs` 里**不再有** `SUBPACKAGE_BUILDS` 字面量表：前端构建数据逐包一份
 *  配方 JSON（`artifact` / `inline[].file` 都**相对包目录**）。所以「哪两份源文件住在子包产物里」
 *  只能从配方读 —— 继续从构建器源码文本里切片找那张表，在 T2 之后是**读空**（正面证据恒不成立）。
 *
 *  发现面走 `discoverPackages()`（不写死 packages/fx / packages/parallax）。子包目录里**没有**
 *  配方文件是正常的（host-only 子包不编浏览器半边），因此只收在盘的配方；**在盘但读不出来**
 *  逐包登记到 `broken`，调用方必须判红并点名（静默跳过 = 登记面判据恒真）。
 */
const subpackageRecipes = () => {
  const dirs = [];
  const broken = [];
  const files = [];
  const chunks = [];
  for (const p of discoverPackages(root).packages) {
    const rel = p.dir + '/client.build.json';
    if (!existsSync(join(root, rel))) continue;
    try {
      const src = readFileSync(join(root, rel), 'utf8');
      const recipe = JSON.parse(src);
      dirs.push(p.dir);
      chunks.push(src);
      for (const inline of recipe.inline || []) if (inline && typeof inline.file === 'string') files.push(inline.file);
    } catch {
      broken.push(p.dir);
    }
  }
  return { dirs, broken, files, text: chunks.join('\n') };
};

/** 配方里登记了某份源文件 —— **引号不敏感**：JSON `"file": "…"` 与旧 JS 字面量 `file: '…'` 同判。 */
const registersFile = (text, rel) =>
  new RegExp('["\']?file["\']?\\s*:\\s*["\']' + rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '["\']').test(text);

/** 装配共享注册表（src/extensions/extension-registry.js）并登记「扩展」页签的三项。
 *
 *  为什么挂载台需要它：三份 bundle（主包 / packages/fx / packages/parallax）的**求值顺序不保证**，
 *  panel-tabs 的 extensionModules() 只问注册表。挂载台是**按文件** import 的，于是必须自己把表
 *  装起来 —— 否则 weExtensionModules 是裸标识符（ReferenceError，且只在渲染「扩展」页签时才炸）。
 *
 *  ⚠️ 这里用字面量路径 join(root, 'src', 'extensions', 'extension-registry.js') 来 import：本守卫因此是
 *  src/extensions/extension-registry.js 的真实覆盖（test/verify-guard-map.mjs 的「零覆盖」那条判据认它）。
 *  幂等：两块挂载台共用同一个模块实例，重复登记会撞注册表的「id 重复注册」抛错。
 */
let weExtensionRegistryPromise = null;
function installExtensionRegistry() {
  // 幂等靠 promise memo：模块级变量只在**同步**段写一次（async 函数里 await 之后回写会被
  // require-atomic-updates 判成竞态）；两块挂载台 await 同一个 promise ⇒ 同一个模块实例。
  if (!weExtensionRegistryPromise) weExtensionRegistryPromise = loadExtensionRegistry();
  return weExtensionRegistryPromise;
}
async function loadExtensionRegistry() {
  const reg = await import(pathToFileURL(join(root, 'src', 'extensions', 'extension-registry.js')).href);
  Object.assign(globalThis, reg);
  const avatarMod = await import(pathToFileURL(join(root, 'src', 'extensions', 'ext-avatar.js')).href);
  const fxMod = await import(pathToFileURL(subFxFile('ext-fx.js')).href);
  const parallaxMod = await import(pathToFileURL(subParallaxFile('ext-parallax.js')).href);
  // 故意**乱序**登记：屏上顺序必须由描述符的 order 决定（注册序 / 数组序不是契约）。
  reg.weRegisterExtensionModule('fx', fxMod.FX_EXTENSION_MODULE);
  reg.weRegisterExtensionModule('parallax', parallaxMod.PARALLAX_EXTENSION_MODULE);
  reg.weRegisterExtensionModule('avatar', avatarMod.AVATAR_EXTENSION_MODULE);
  check('扩展注册表：三项齐 · 顺序 = order（乱序登记下头像仍第一）· 不靠注册序',
    reg.weExtensionModules().map((m) => m.id).join(',') === 'avatar,fx,parallax'
    // 第二半是**牙**：注册序确实是 fxp/parallax/avatar，不等于输出序 ⇒ 排序真的在按 order 工作
    //（把注册表的 (order, seq) 排序去掉，这条会立刻红）。
    && ['fx', 'parallax', 'avatar'].join(',') !== reg.weExtensionModules().map((m) => m.id).join(','),
    '注册序=fx,parallax,avatar · 输出序=' + reg.weExtensionModules().map((m) => m.id + '(' + m.order + ')').join(' '));
  check('扩展注册表：id 唯一（重复注册当场抛 —— 注册链不许静默吞掉抢 id 的那一份）',
    (() => {
      try { reg.weRegisterExtensionModule('avatar', avatarMod.AVATAR_EXTENSION_MODULE); return false; }
      catch { return true; }
    })());
  // P-C：外观页签的第六节「全局字体」已随字体包搬走 ⇒ 夹具按**真入口同形**登记它。
  // 挂载台与 ext-fx / ext-parallax 一样是"按文件 import 包内源文件"，取的也是同一份渲染器；
  // 描述符形状与 packages/fonts/src/client.js 逐字同形（title 是 accessor ⇒ 注册期不读译文）。
  const fontSectionMod = await import(pathToFileURL(join(root, 'packages', 'fonts', 'src', 'appearance-font-section.js')).href);
  reg.weRegisterPanelSection('appearance', 'fonts', {
    id: 'fonts',
    get title() { return globalThis.weT('全局字体'); },
    render: fontSectionMod.renderAppearanceFontSection,
  });
  // ADR-0016 第二刀：「主题预设」+「玻璃 UI」节随玻璃包搬走 ⇒ 同款按**真入口同形**登记。
  // panel-tabs 的玻璃节是按 id 取渲染器的注册表占位桩，不登记它 ⇒ 占位桩查不到 ⇒ 整节消失
  // （下面所有玻璃节判据以"缺节"的形式假红）。
  const glassPanelMod = await import(pathToFileURL(join(root, 'packages', 'glass', 'src', 'glass-panel.js')).href);
  // S3：预设块折出到 glass-presets-panel.js（inline 模块，打包期同作用域）；按文件 import 时
  // 把它的导出映成全局 —— 否则外观节渲染到 `renderGlassPresetsBlock(...)` 会 ReferenceError。
  const glassPresetsPanelMod = await import(pathToFileURL(join(root, 'packages', 'glass', 'src', 'glass-presets-panel.js')).href);
  globalThis.renderGlassPresetsBlock = glassPresetsPanelMod.renderGlassPresetsBlock; // eslint-disable-line require-atomic-updates -- 全局注册：模块加载完成后的一次性写入，无并发读写
  reg.weRegisterPanelSection('appearance', 'glass', {
    id: 'glass',
    get title() { return globalThis.weT('玻璃 UI'); },
    render: glassPanelMod.renderAppearanceGlassSection,
  });
  // P-D S3a/S3b：「壁纸库」页签第二/三/四节（切换过场 / 自动轮播 / 自定义壁纸）都随壁纸子包
  // 搬出 ⇒ 按标准包内源文件 import 真渲染器，描述符与 packages/media-bridge/src/client.js 逐字同形
  // （title 是 accessor + order 20/30/40）。**故意乱序登记**：注册表按 (order, seq) 排序，下面
  // 的顺序快照就在验证这一点（否则"登记顺序恰好等于期望顺序"会让这条判据空转）。
  const wallpaperCurrentSectionMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-current-section.js')).href);
  const wallpaperRotationSectionMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-rotation-section.js')).href);
  const wallpaperUploadsSectionMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-uploads-section.js')).href);
  const wallpaperTransitionSectionMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-transition-section.js')).href);
  // P-D S3c：第四节「当前壁纸」搬走后，四节全部由注册表提供；order = 10/20/30/40。
  reg.weRegisterPanelSection('library', 'wallpaper-current', {
    id: 'wallpaper-current',
    get title() { return globalThis.weT('当前壁纸'); },
    order: 10,
    render: wallpaperCurrentSectionMod.renderWallpaperCurrentSection,
  });
  reg.weRegisterPanelSection('library', 'wallpaper-rotation', {
    id: 'wallpaper-rotation',
    get title() { return globalThis.weT('自动轮播'); },
    order: 30,
    render: wallpaperRotationSectionMod.renderWallpaperRotationSection,
  });
  reg.weRegisterPanelSection('library', 'wallpaper-uploads', {
    id: 'wallpaper-uploads',
    get title() { return globalThis.weT('自定义壁纸'); },
    order: 40,
    render: wallpaperUploadsSectionMod.renderWallpaperUploadsSection,
  });
  reg.weRegisterPanelSection('library', 'wallpaper-transition', {
    id: 'wallpaper-transition',
    get title() { return globalThis.weT('切换过场'); },
    order: 20,
    render: wallpaperTransitionSectionMod.renderWallpaperTransitionSection,
  });
  // 顺序快照（判据①）：四节齐全 + 乱序登记下仍按 order 10/20/30/40 排序（登记顺序故意打乱：
  // 先 rotation(30)，再 uploads(40)，再 current(10)，最后 transition(20)）。
  const libSections = reg.wePanelSectionsOf('library');
  check('P-D S3c：壁纸库注册表四节齐全 · 乱序登记 ⇒ 按 order 10/20/30/40 排序（顺序快照）',
    libSections.map((s) => s.id).join(',') === 'wallpaper-current,wallpaper-transition,wallpaper-rotation,wallpaper-uploads'
    && libSections.map((s) => s.order).join(',') === '10,20,30,40',
    'got=' + libSections.map((s) => s.id + ':' + s.order).join(', '));
  // P-D S3d：「播放」页签的倍速/帧率上限与适配/翻转两节同样随包搬出 ⇒ 按标准包内源文件 import
  // 真渲染器，描述符与 packages/media-bridge/src/client.js 逐字同形（title 是 accessor + order 60/70）。
  // **故意乱序登记**（先 fit(70) 后 rate(60)）⇒ 下面的顺序快照验证「屏上顺序由 order 决定」。
  const wallpaperPlaybackRateMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'playback-rate-section.js')).href);
  const wallpaperFitSectionMod = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-fit-section.js')).href);
  reg.weRegisterPanelSection('playback', 'wallpaper-fit', {
    id: 'wallpaper-fit',
    get title() { return globalThis.weT('适配'); },
    order: 70,
    render: wallpaperFitSectionMod.renderEffectsFitSection,
  });
  reg.weRegisterPanelSection('playback', 'wallpaper-playback-rate', {
    id: 'wallpaper-playback-rate',
    get title() { return globalThis.weT('倍速'); },
    order: 60,
    render: wallpaperPlaybackRateMod.renderEffectsPlaybackSection,
  });
  const playbackSections = reg.wePanelSectionsOf('playback');
  check('P-D S3d：播放页注册表两节齐全 · 乱序登记 ⇒ 按 order 60/70 排序（顺序快照）',
    playbackSections.map((s) => s.id).join(',') === 'wallpaper-playback-rate,wallpaper-fit'
    && playbackSections.map((s) => s.order).join(',') === '60,70',
    'got=' + playbackSections.map((s) => s.id + ':' + s.order).join(', '));
  return reg;
}
// Keep every cache/config write inside the workspace (same stance as
// verify-scene.mjs) — apply() may sweep/purge caches on startup.
const TEST_CACHE_DIR = join(root, '.test-cache', 'scene-live');
process.env.DSH_WE_CACHE_DIR = TEST_CACHE_DIR;
// Custom-storage fixture, created BEFORE lib/index.js is imported: UPLOAD_DIR
// is resolved at module load, and the inventory scan must see the fixture from
// its very first call (the scan result is TTL-cached for 3 s).
const TEST_UPLOAD_DIR = join(TEST_CACHE_DIR, 'uploads-fixture');
process.env.DSH_WE_UPLOAD_DIR = TEST_UPLOAD_DIR;
// 设置文件（config.json）也挪进来：本脚本会 PUT 设置来验证「覆盖值 → HTML 种子」
// 这条链路，绝不能碰用户真实的那份（pluginDataDir 认这个变量，不设时行为不变）。
const TEST_DATA_DIR = join(TEST_CACHE_DIR, 'data');
process.env.DSH_WE_DATA_DIR = TEST_DATA_DIR;
// POSIX 读 $HOME、Windows 读 %USERPROFILE%，两个都覆盖。
const TEST_HOME = join(TEST_CACHE_DIR, 'home');
mkdirSync(TEST_HOME, { recursive: true });
process.env.HOME = TEST_HOME;
process.env.USERPROFILE = TEST_HOME;

/** Minimal PKGV writer (raw entries) — mirrors the synthetic builder in
 *  verify-scene.mjs so the static-frame extractor has something real to chew on. */
function buildPkg(entries) {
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
function buildTexRgba(width, height, rgbaBytes) {
  const mip = Buffer.alloc(20 + rgbaBytes.length);
  mip.writeInt32LE(width, 0);
  mip.writeInt32LE(height, 4);
  mip.writeInt32LE(0, 8);
  mip.writeInt32LE(0, 12);
  mip.writeInt32LE(rgbaBytes.length, 16);
  rgbaBytes.copy(mip, 20);
  const header = Buffer.alloc(9 + 9 + 4 * 8 + 9 + 4 * 2);
  let p = 0;
  header.write('TEXV0005\0', p, 'ascii'); p += 9;
  header.write('TEXI0001\0', p, 'ascii'); p += 9;
  header.writeInt32LE(0, p); p += 4;  // RGBA8888
  header.writeInt32LE(0, p); p += 4;
  header.writeInt32LE(width, p); p += 4;
  header.writeInt32LE(height, p); p += 4;
  header.writeInt32LE(width, p); p += 4;
  header.writeInt32LE(height, p); p += 4;
  header.writeInt32LE(0, p); p += 4;
  header.write('TEXB0002\0', p, 'ascii'); p += 9;
  header.writeInt32LE(1, p); p += 4;
  header.writeInt32LE(1, p); p += 4;
  return Buffer.concat([header.subarray(0, p), mip]);
}
/** 32×32 noise RGBA (noise survives the extractor's flatness/color gates). */
function noiseRgba(w) {
  const rgba = Buffer.alloc(w * w * 4);
  let seed = 0x12345678;
  for (let i = 0; i < w * w; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    rgba[i * 4] = seed & 0xff;
    rgba[i * 4 + 1] = (seed >> 8) & 0xff;
    rgba[i * 4 + 2] = (seed >> 16) & 0xff;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}
function writeUploadsFixture() {
  rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
  // A WE project directory, exactly the shape a WallpaperEM downloads folder
  // has: project.json declaring scene.json while only scene.pkg ships.
  const projDir = join(TEST_UPLOAD_DIR, 'my-scene-1');
  mkdirSync(projDir, { recursive: true });
  const pkg = buildPkg([
    { path: 'scene.json', bytes: Buffer.from(JSON.stringify({ objects: [{ image: 'main.tex' }] })) },
    { path: 'main.tex', bytes: buildTexRgba(32, 32, noiseRgba(32)) },
  ]);
  writeFileSync(join(projDir, 'scene.pkg'), pkg);
  writeFileSync(join(projDir, 'project.json'), JSON.stringify({
    title: 'Custom Dir Scene', type: 'scene', file: 'scene.json', preview: 'preview.jpg',
    contentrating: 'Everyone',
    // 作者配色：这条属性是垫底图的底色兜底，也是画布兜底色的作者配色来源。
    general: { properties: { schemecolor: { order: 0, text: 'ui_browse_properties_scheme_color', type: 'color', value: '0.114 0.220 0.329' } } },
  }));
  writeFileSync(join(projDir, 'preview.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  // A legacy single-file upload must keep working alongside directories.
  writeFileSync(join(TEST_UPLOAD_DIR, 'up-fixture-image.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
}
writeUploadsFixture();

// 计数与打点由共享工具提供（迁移前是这两行 `let` + 下面那个函数；输出与语义逐字节一致，
// 唯一区别是计数改成读 `stats.passed` / `stats.failed`）。
const { check, stats } = createCheck();
// 未执行的判据**必须**显式记名（DEV-GUIDE §4.7 约定 10：跳过不得与通过同形）。
// 平台造不出链接时那两条围栏判据整条不存在 —— 只打印一句"平台跳过"就放过，
// 汇总行仍是 `ALL … PASSED (N)`，调用方分不清"N 条判据都在"和"N 条里少两条"。
// 所以：逐条点名 + 计数进汇总行。**这不是通过**，也不替代判据本身（CI 的
// windows-latest 腿用 junction、POSIX 腿用 dir 链接，两处都有真覆盖）。
const skipNotes = [];
function skip(name, why) {
  skipNotes.push(name);
  console.log('  ○ SKIP ' + name + ' —— ' + why + '（不是通过）');
}

// ── Level A: renderer page + npm engine ─────────────────────────────────────
console.log('Level A — WebWallGL renderer page (lib/webwallgl/) + npm engine (webwallgl)');
const pageDir = join(root, 'lib', 'webwallgl');
const pageHtmlPath = join(pageDir, 'index.html');
check('lib/webwallgl/index.html exists', existsSync(pageHtmlPath));
const pageHtml = existsSync(pageHtmlPath) ? readFileSync(pageHtmlPath, 'utf8') : '';
const assetRefs = [...pageHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
const engineRefs = assetRefs.filter((r) => r.startsWith('./engine/'));
check('renderer html loads the engine then its module relative to /scene-live/ (./engine/… → ./renderer.js)',
  assetRefs.length === 2 && engineRefs.length === 1 && assetRefs[1] === './renderer.js'
    && existsSync(join(pageDir, 'renderer.js')),
  assetRefs.join(', ') || '无引用');
// 引擎必须是**经典脚本**（全局版自包含）：ESM 版对 mediabunny 是裸导入，浏览器解析不了。
check('engine is loaded as a classic script (not type="module")',
  engineRefs.length === 1
    && new RegExp('<script\\s+src="' + engineRefs[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*>').test(pageHtml),
  engineRefs[0] || '无 ./engine/ 引用');
const pageJs = existsSync(join(pageDir, 'renderer.js')) ? readFileSync(join(pageDir, 'renderer.js'), 'utf8') : '';
const engineImport = engineRefs[0] || '';
check('renderer page takes the engine API from window.WebWallGL',
  /=\s*globalThis\.WebWallGL;/.test(pageJs));
const pkgJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const enginePkgDir = join(root, 'node_modules', 'webwallgl');
const enginePkg = existsSync(join(enginePkgDir, 'package.json'))
  ? JSON.parse(readFileSync(join(enginePkgDir, 'package.json'), 'utf8')) : null;
check('webwallgl is a runtime dependency and installed (CI: npm install before verify)',
  Boolean(pkgJson.dependencies && pkgJson.dependencies.webwallgl) && Boolean(enginePkg),
  'declared=' + ((pkgJson.dependencies || {}).webwallgl || '-') + ' installed=' + (enginePkg ? enginePkg.version : '-'));
check('renderer page loads the engine from ./engine/ and that file ships in the package',
  Boolean(engineImport) && existsSync(join(enginePkgDir, engineImport.slice('./engine/'.length))),
  engineImport || '无 ./engine/ 引用');
// 控制面契约：客户端按名调用渲染页的 `__wp` 方法（缺一个只表现为壁纸不响应，没有报错）——
// 客户端源码里出现的每个 `wp.<方法>(` 都必须在渲染页上有定义。
const clientSrc = liveText() + '\n' + clientText();
const calledWp = [...new Set([...clientSrc.matchAll(/\bwp\.(\w+)\(/g)].map((m) => m[1]))].sort();
const missingWp = calledWp.filter((name) => !new RegExp('^  ' + name + '\\(', 'm').test(pageJs));
check('renderer page defines every __wp method the client calls',
  calledWp.length >= 10 && missingWp.length === 0,
  'called=[' + calledWp.join(', ') + '] missing=[' + missingWp.join(', ') + ']');
// 网页壁纸的 URL 一律带 webSandbox=strict：控制面任何方法都不得按 URL 参数被摘掉 ——
// 摘掉 setAudioBridge 时音频可视化壁纸静默不跳（客户端 typeof 判空后直接跳过，不报错）。
check('renderer page never strips __wp methods (strict web sandbox keeps the full host surface)',
  !/delete\s+window\.__wp\b/.test(pageJs) && !/delete\s+window\.__wp\[/.test(pageJs));
check('renderer page exposes __wpStats.frame()', /window\.__wpStats\s*=\s*\{\s*frame:/.test(pageJs));
// 兜底页（issue #129 证据 4）：渲染页在场景解析失败时把 iframe 指到
// `<BASE>/default-wallpaper/index.html` —— 缺了它，「静默超时」没有可见落点。
check('fallback page present: default-wallpaper/index.html exists',
  existsSync(join(pageDir, 'default-wallpaper', 'index.html')));
check('renderer page mounts the fallback page on error',
  pageJs.includes('./default-wallpaper/index.html') && /inst\.on\("error"/.test(pageJs));
check('renderer page exposes the host poster before the canvas mounts',
  /html,\s*body\s*\{[^}]*background:\s*transparent\s*;/.test(pageHtml));
check('host can reveal a ready fallback without a live heartbeat',
  /\.we-live-iframe\.we-live-fallback-ready\s*\{\s*--we-live-fade:\s*1/.test(styleText()));

{
  const loads = [];
  const frames = new Set();
  const frameClasses = new Set();
  // 计时器一律由本用例托管：装配看门狗是「load() 挂死」的唯一落点，真实等 30s 没法测，
  // 把回调抓在手里就能确定性地模拟「到点了，装配还是没落定」。
  const timers = [];
  const setTimeoutStub = (fn, ms) => { timers.push({ fn, ms, canceled: false }); return timers.length - 1; };
  const clearTimeoutStub = (id) => { if (timers[id]) timers[id].canceled = true; };
  const latestWatchdog = () => timers.filter((t) => t.ms === 30000).pop();
  let onError;
  let releases = 0;
  const inst = {
    load: () => new Promise((resolve, reject) => { loads.push({ resolve, reject }); }),
    on: (_event, handler) => { onError = handler; },
    release: () => { releases++; },
    restore() {},
    setVolume() {},
  };
  const window = {
    addEventListener() {},
    frameElement: { classList: { add: (name) => frameClasses.add(name), remove: (name) => frameClasses.delete(name) } },
  };
  const host = { appendChild: (frame) => frames.add(frame) };
  runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)), {
    WebWallGL: { createScene: () => inst, httpSource: (url) => url },
    location: { search: '?src=first&mediaBase=http://fixture', href: 'http://fixture/' },
    document: {
      getElementById: () => host,
      addEventListener() {},
      createElement: () => ({
        setAttribute() {},
        addEventListener(_name, listener) { this.onLoad = listener; },
        remove() { frames.delete(this); },
      }),
    },
    MutationObserver: class { observe() {} },
    URL, URLSearchParams, window, setTimeout: setTimeoutStub, clearTimeout: clearTimeoutStub,
  });
  const settle = () => new Promise((resolve) => { setImmediate(resolve); });
  window.__wp.setWallpaper({ src: 'second' });
  onError(new Error('old canvas emitted while replacing its source'));
  loads[0].reject(new Error('obsolete load'));
  await settle();
  check('obsolete renderer errors leave the current scene in place', frames.size === 0 && releases === 0);
  check('当前装配的 loadError 在失败前为空（旧壁纸的拒绝不污染新装配）',
    window.__wp.getState().loadError === null, String(window.__wp.getState().loadError));
  loads[1].reject(new Error('first frame timed out'));
  await settle();
  const firstFallback = [...frames][0];
  check('promise-only first-frame failure mounts one fallback',
    frames.size === 1 && releases === 1 && firstFallback?.src.endsWith('/default-wallpaper/index.html'));
  check('装配失败通过 getState().loadError 暴露给父看护（不再只写诊断）',
    window.__wp.getState().loadError === 'first frame timed out',
    String(window.__wp.getState().loadError));
  check('loading fallback leaves the host poster visible', frameClasses.size === 0);
  firstFallback?.onLoad();
  check('loaded fallback is revealed on the outer frame', frameClasses.has('we-live-fallback-ready'));
  window.__wp.setWallpaper({ src: 'third' });
  firstFallback?.onLoad();
  check('a new scene clears the old fallback class and ignores its late load event',
    frameClasses.size === 0 && frames.size === 0);
  loads[2].resolve();
  await settle();
  check('a settled load disarms the hang watchdog (no bogus fallback later)',
    latestWatchdog()?.canceled === true);
  check('重建成功会清掉上一轮的 loadError（否则旧失败会误降级新场景）',
    window.__wp.getState().loadError === null, String(window.__wp.getState().loadError));
  onError(new Error('engine emitted an error after mount'));
  check('runtime engine error still mounts a fallback', frames.size === 1 && releases === 2);
  check('运行期 error 也进入 getState().loadError',
    window.__wp.getState().loadError === 'engine emitted an error after mount',
    String(window.__wp.getState().loadError));
  window.__wp.setWallpaper({ src: 'fourth' });
  const releasedWatchdog = latestWatchdog();
  window.__wp.release();
  check('a released renderer disarms its pending hang watchdog', releasedWatchdog?.canceled === true);
  loads[3].reject(new Error('released load'));
  await settle();
  check('released renderer load cannot mount a fallback', frames.size === 0 && releases === 3);
  window.__wp.restore();
  onError(new Error('restore failed'));
  const restoredFallback = [...frames][0];
  check('restored renderer still reports runtime failures', frames.size === 1 && releases === 4);
  window.__wp.release();
  restoredFallback?.onLoad();
  check('fallback loaded after release stays hidden', frameClasses.size === 0);
  // 引擎挂死（load() 既不 resolve 也不 reject）：装配失败没有落点 —— loadSettled 一直
  // false、error 全被吞，用户只剩宿主的占位图。看门狗必须把它落成一次可见的兜底。
  window.__wp.setWallpaper({ src: 'fifth' });
  const hangWatchdog = latestWatchdog();
  const releasesBeforeHang = releases;
  hangWatchdog?.fn();
  await settle();
  check('a hung load() still mounts the fallback when the watchdog fires',
    frames.size === 1 && releases === releasesBeforeHang + 1,
    'frames=' + frames.size + ' releases=' + releases);
}

// ── #550：抗锯齿档必须真的传到 createScene（行为级，不是"文件里有 aa 字样"）────────
// 渲染页是**独立求值**的经典脚本：它读不到 settings-schema，白名单只能自己再写一次。
// 所以这里把**真的 pageJs** 逐档喂进 vm，抓 createScene 收到的第二个实参：只有这样才能
// 证明"四种模式分别传到 createScene"，以及"不认识 / 缺省时回落 off"（旧引擎的升级行为）。
{
  /** 用给定的 search 跑一遍渲染页，返回 createScene 收到的 options。 */
  const sceneContext = (search, seen, diags = []) => {
    const quality = { antiAliasing: 'off', particles: 'high', postProcessing: 'high' };
    const inst = {
      load: () => new Promise(() => {}), on() {}, release() {}, restore() {}, setVolume() {},
      getQuality: () => ({ ...quality }),
      setQuality(patch) { Object.assign(quality, patch || {}); },
    };
    const host = { appendChild() {}, querySelector: () => null };
    const ctx = {
      WebWallGL: {
        createScene: (_el, opts) => {
          seen.push(opts);
          quality.antiAliasing = (opts.quality && opts.quality.antiAliasing) || 'off';
          return inst;
        },
        httpSource: (url) => url,
      },
      location: { search, href: 'http://fixture/' },
      Image: class { set src(v) { diags.push(String(v)); } },
      document: {
        getElementById: () => host,
        addEventListener() {},
        // 兜底页路径会 createElement + appendChild：给形状正确的空实现，判据只关心建场参数。
        createElement: () => ({ className: '', dataset: {}, setAttribute() {}, addEventListener() {}, remove() {} }),
        visibilityState: 'visible',
      },
      MutationObserver: class { observe() {} },
      URL, URLSearchParams,
      window: { addEventListener() {}, frameElement: null },
      setTimeout: () => 0, clearTimeout() {},
    };
    ctx.inst = inst;
    return ctx;
  };
  const sceneOptionsFor = (search) => {
    const seen = [];
    runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
      sceneContext(search, seen));
    return seen[0] || null;
  };
  // 缺省与非法值都必须是"没有 quality 段"（= 引擎缺省 off，升级后建场参数逐字节不变）。
  const offOpts = sceneOptionsFor('?type=scene&src=tok&mediaBase=http://fixture');
  check('#550 缺省（URL 无 aa）不传 quality 段 —— 引擎默认 off，升级后建场参数不变',
    Boolean(offOpts) && !('quality' in offOpts));
  const explicitOff = sceneOptionsFor('?type=scene&src=tok&aa=off');
  check('#550 aa=off 同样不传 quality 段（显式关与缺省逐字节同形）',
    Boolean(explicitOff) && !('quality' in explicitOff));
  const unknownOpts = sceneOptionsFor('?type=scene&src=tok&aa=msaa8');
  check('#550 未知档（旧引擎 / 脏 URL）回落 off —— 不把引擎不认的串塞进 quality',
    Boolean(unknownOpts) && !('quality' in unknownOpts));
  // 四种模式各自到位，且**单选**：quality 段里只有 antiAliasing 一个键（不叠加粒子 / 后处理）。
  const modes = ['fxaa', 'msaa2', 'msaa4'];
  const gotModes = modes.map((m) => {
    const o = sceneOptionsFor('?type=scene&src=tok&aa=' + m);
    return o && o.quality && o.quality.antiAliasing === m && Object.keys(o.quality).length === 1 ? m : '';
  });
  check('#550 fxaa / msaa2 / msaa4 分别传到 createScene（且 quality 段只有 antiAliasing，单选不叠加）',
    gotModes.every(Boolean), modes.join('/') + ' → ' + gotModes.map((m) => m || '✗').join('/'));
  // 引擎实测：HDR 场景走 hdrSceneFbo 时不会建 MSAA 目标，驱动也可能拒绝采样数。
  // 插件不改引擎，但必须实际启用 FXAA 回退，而不是只显示 msaa 档却没有抗锯齿。
  const bootRenderer = (search, extra = {}) => {
    const seen = [], diags = [];
    const ctx = Object.assign(sceneContext(search, seen, diags), extra);
    runInNewContext(pageJs.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)), ctx);
    return { seen, diags, ctx, wp: ctx.window.__wp };
  };
  // 只覆盖内置相机对鼠标的响应。作者属性可在关闭期间继续修改，Web 和指针通道不受影响。
  {
    let paint;
    const h = bootRenderer('?type=scene&src=tok&mouseParallax=0', { requestAnimationFrame: (cb) => { paint = cb; } });
    const camera = { user: 'autocam', value: true };
    const influence = { user: 'depth', value: 0.8 };
    const general = { cameraparallax: camera, cameraparallaxmouseinfluence: influence };
    h.ctx.window.__scene = { general };
    paint(10);
    check('场景视差：冷启动关闭，只置零鼠标影响，作者相机开关保持原样',
      general.cameraparallaxmouseinfluence === 0 && general.cameraparallax === camera && camera.value);
    const samples = [];
    h.ctx.inst.pushPointer = (...args) => samples.push(args);
    h.wp.pushPointer(0.3, 0.7, 1);
    h.wp.pushPointer(0.3, 0.7, 0);
    check('场景视差：关闭时仍透传坐标和左键', samples.length === 2 && samples[0][0] === 0.3
      && samples[0][1] === 0.7 && samples[0][2] === 1 && samples[1][2] === 0);
    h.ctx.inst.setProperties = (props) => {
      if (general.cameraparallaxmouseinfluence === influence) influence.value = props.depth;
      camera.value = props.autocam;
    };
    h.wp.updateWebProps({ depth: { value: 0.4 }, autocam: { value: false } });
    check('场景视差：关闭期间作者属性继续更新，设置仍限制相机跟随',
      influence.value === 0.4 && general.cameraparallaxmouseinfluence === 0);
    h.wp.setSceneMouseParallax?.(true);
    check('场景视差：重新允许时恢复最新的属性绑定，绝不强开作者已关的相机',
      general.cameraparallaxmouseinfluence === influence && influence.value === 0.4 && !camera.value);
    h.wp.setSceneMouseParallax?.(false);
    const next = { cameraparallax: true };
    h.ctx.window.__scene = { general: next };
    paint(30);
    check('场景视差：同文档重挂场景继承限制，不沿用旧场景绑定',
      next.cameraparallaxmouseinfluence === 0 && general.cameraparallaxmouseinfluence === influence);
    h.wp.setSceneMouseParallax?.(true);
    check('场景视差：原本没有影响系数的场景恢复引擎默认值',
      !('cameraparallaxmouseinfluence' in next));
    const web = bootRenderer('?type=web&src=tok&mouseParallax=0', { requestAnimationFrame: (cb) => { paint = cb; } });
    web.ctx.window.__scene = { general: next };
    web.wp.setSceneMouseParallax?.(false);
    paint(50);
    check('场景视差：网页不受参数或误调影响', !('cameraparallaxmouseinfluence' in next));
  }
  {
    const h = bootRenderer('?type=scene&src=tok&aa=msaa4');
    h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
    await Promise.resolve();
    const st = h.wp.getAntiAliasingStatus();
    check('#550 HDR 场景选 MSAA 时热回退到 FXAA（不改用户 requested，并拒绝继续挂着无抗锯齿的 msaa4）',
      st.requested === 'msaa4' && st.effective === 'fxaa' && st.fallback === 'hdr'
        && h.ctx.inst.getQuality().antiAliasing === 'fxaa'
        && h.diags.some((s) => s.includes('antiAliasing') && s.includes('fxaa')),
      JSON.stringify({ status: st, diag: h.diags.filter((s) => s.includes('antiAliasing')) }));
  }
  {
    const h = bootRenderer('?type=scene&src=tok&aa=msaa2');
    h.seen[0].onDiagnostic('msaa: 驱动不支持 2x 多重采样，回退 off', 'warn');
    await Promise.resolve();
    const st = h.wp.getAntiAliasingStatus();
    check('#550 驱动 / FBO 拒绝 MSAA 时回退 FXAA，并回报 fallback=driver',
      st.requested === 'msaa2' && st.effective === 'fxaa' && st.fallback === 'driver'
        && h.ctx.inst.getQuality().antiAliasing === 'fxaa',
      JSON.stringify(st));
  }
  {
    const h = bootRenderer('?type=scene&src=tok&aa=off');
    h.wp.setAntiAliasing('fxaa');
    check('#550 运行时可热切 AA，不重载 iframe 也写入引擎 effective quality',
      h.wp.getAntiAliasingStatus().effective === 'fxaa' && h.ctx.inst.getQuality().antiAliasing === 'fxaa');
    h.ctx.inst.setQuality({ postProcessing: 'low' });
    h.wp.setAntiAliasing('msaa2');
    check('#550 热切保留自动画质已经降下来的后处理档，不把 postProcessing 顶回 high',
      h.ctx.inst.getQuality().postProcessing === 'low' && h.ctx.inst.getQuality().antiAliasing === 'msaa2');
    h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
    await Promise.resolve();
    check('#550 HDR 诊断之后热选 MSAA 也必须立即落到 FXAA 回退',
      h.wp.getAntiAliasingStatus().effective === 'fxaa' && h.ctx.inst.getQuality().antiAliasing === 'fxaa');
    h.wp.setAntiAliasing('off');
    check('#550 用户关回关闭档后撤销回退并真正关闭 AA',
      h.wp.getAntiAliasingStatus().effective === 'off' && !h.wp.getAntiAliasingStatus().fallback
        && h.ctx.inst.getQuality().antiAliasing === 'off');
  }
  {
    const h = bootRenderer('?type=scene&src=tok&aa=fxaa');
    h.seen[0].onDiagnostic('hdr scene target: RGBA16F 1920x1080', 'info');
    await Promise.resolve();
    check('#550 HDR 场景显式选 FXAA 不触发回退（FXAA 在 tonemap 后仍有效）',
      h.wp.getAntiAliasingStatus().effective === 'fxaa' && !h.wp.getAntiAliasingStatus().fallback);
  }
  // 负对照：把白名单改成"透传任意串"（= 回到"旧引擎可能收到不认识的档"），同一条判据必须判红。
  const permissive = pageJs.replace('const antiAliasingOf = (v) => (ANTI_ALIASING_MODES.has(v) ? v : "off");',
    'const antiAliasingOf = (v) => v || "off";');
  const permissiveOk = (() => {
    if (permissive === pageJs) return false; // 锚点漂了就不算"判据有牙"
    const seen = [];
    runInNewContext(permissive.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
      sceneContext('?type=scene&src=tok&aa=msaa8', seen));
    return Boolean(seen[0] && !('quality' in seen[0]));
  })();
  check('#550 negative control: 白名单改成透传任意串 ⇒ 未知档回落判据变红（判据不是恒真）',
    permissiveOk === false);
  // 渲染页的白名单必须与引擎类型声明的值域**同集**（真源现算，不手抄一份名单）：
  // 引擎将来加/删一档，这里会红，逼人回来看渲染页与设置 schema。
  const engineTypes = readFileSync(join(enginePkgDir, 'types.d.ts'), 'utf8');
  const aaTypeLine = engineTypes.match(/export type AntiAliasingMode = ([^;]+);/);
  const engineModes = aaTypeLine ? [...aaTypeLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
  const pageModes = (pageJs.match(/const ANTI_ALIASING_MODES = new Set\(\[([^\]]*)\]\)/) || [])[1];
  const pageModeList = pageModes ? [...pageModes.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
  // 正判据与负对照**共用同一个比较口径**（少一档 / 多一档都必须判坏）。
  const sameModeSet = (want, got) => want.length >= 4 && got.length === want.length
    && want.every((m) => got.includes(m));
  check('#550 渲染页白名单 == 引擎 AntiAliasingMode 值域（顺序无关，逐项相等）',
    sameModeSet(engineModes, pageModeList),
    'engine=[' + engineModes.join(',') + '] page=[' + pageModeList.join(',') + ']');
  check('#550 negative control: 同一条比较口径对「少一档 / 多一档」都判坏（不是恒真）',
    !sameModeSet(engineModes, pageModeList.slice(1))
    && !sameModeSet(engineModes, [...pageModeList, 'msaa8'])
    && !sameModeSet([], pageModeList));

  // ── #615：SceneScript 信任档必须真的传到 createScene（兼容优先默认 trusted） ──────────
  // 3.5.0 的公共入口把脚本默认关掉：不传 scriptTrust 就会静默跳过脚本（主阻塞项）。
  // 本插件兼容优先：缺省 trusted / 可覆盖 isolated 或 off，未知值回落 trusted；白名单与引擎类型同集。
  {
    const wwglPkg = JSON.parse(readFileSync(join(root, 'node_modules', 'webwallgl', 'package.json'), 'utf8'));
    const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    check('#633 修复：webwallgl 固定 3.5.1（含 MDL 阴影惰性编译 / 报错保真 / 上下文降级修复），不是浮动范围',
      rootPkg.dependencies && rootPkg.dependencies.webwallgl === '3.5.1' && wwglPkg.version === '3.5.1',
      'declared=' + (rootPkg.dependencies && rootPkg.dependencies.webwallgl) + ' installed=' + wwglPkg.version);
    const effectsPanelSrc = readFileSync(join(root, 'src', 'panel-tabs', 'effects.js'), 'utf8');
    check('#633 恢复：3.5.1 带回 scriptTrust，面板三档重新可用且不再禁用 / 强制回落 trusted',
      !/SCRIPT_TRUST_ENGINE_SUPPORTED/.test(effectsPanelSrc)
        && /className: "we-picker__select",\s*value: curScriptTrust,/.test(effectsPanelSrc)
        && !/disabled: !SCRIPT_TRUST_ENGINE_SUPPORTED/.test(effectsPanelSrc));

    const trustDefault = sceneOptionsFor('?type=scene&src=tok&mediaBase=http://fixture');
    check('#615 SceneScript 缺省（URL 无 scriptTrust）显式传 trusted（兼容优先，与旧版一致）',
      Boolean(trustDefault) && trustDefault.scriptTrust === 'trusted');
    const trustIsolated = sceneOptionsFor('?type=scene&src=tok&scriptTrust=isolated');
    check('#615 scriptTrust=isolated 原样传到 createScene',
      Boolean(trustIsolated) && trustIsolated.scriptTrust === 'isolated');
    const trustTrusted = sceneOptionsFor('?type=scene&src=tok&scriptTrust=trusted');
    check('#615 scriptTrust=trusted 原样传到 createScene',
      Boolean(trustTrusted) && trustTrusted.scriptTrust === 'trusted');
    const trustOff = sceneOptionsFor('?type=scene&src=tok&scriptTrust=off');
    check('#615 scriptTrust=off 原样传到 createScene',
      Boolean(trustOff) && trustOff.scriptTrust === 'off');
    const trustUnknown = sceneOptionsFor('?type=scene&src=tok&scriptTrust=trusted-evil');
    check('#615 scriptTrust 未知值回落 trusted（不把脏 URL 透传给引擎）',
      Boolean(trustUnknown) && trustUnknown.scriptTrust === 'trusted');

    const engineTrustLine = engineTypes.match(/export type ScriptTrustMode = ([^;]+);/);
    const engineTrustModes = engineTrustLine ? [...engineTrustLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
    const pageTrustLine = pageJs.match(/const SCRIPT_TRUST_MODES = new Set\(\[([^\]]*)\]\)/);
    const pageTrustModes = pageTrustLine ? [...pageTrustLine[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
    const sameTrustSet = (want, got) => want.length >= 1 && got.length === want.length && want.every((m) => got.includes(m));
    check('#615 渲染页信任档白名单 == 引擎 ScriptTrustMode 值域（现算，不手抄）',
      sameTrustSet(engineTrustModes, pageTrustModes) && engineTrustModes.includes('trusted'),
      'engine=[' + engineTrustModes.join(',') + '] page=[' + pageTrustModes.join(',') + ']');
    check('#615 negative control: 少一档 / 多一档 / 空集都被同一条判据判坏',
      !sameTrustSet(engineTrustModes, pageTrustModes.slice(1))
        && !sameTrustSet(engineTrustModes, [...pageTrustModes, 'evil'])
        && !sameTrustSet([], pageTrustModes));

    // 负对照：若渲染页白名单改成「透传任意串」，上面的未知档回落判据必须判红。
    const rawTrustPermissive = pageJs.replace(
      'const pageScriptTrust = SCRIPT_TRUST_MODES.has(params.get("scriptTrust")) ? params.get("scriptTrust") : "trusted";',
      'const pageScriptTrust = params.get("scriptTrust") || "trusted";');
    const negativeSeen = [];
    if (rawTrustPermissive !== pageJs) {
      runInNewContext(rawTrustPermissive.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(join(pageDir, 'renderer.js')).href)),
        sceneContext('?type=scene&src=tok&scriptTrust=trusted-evil', negativeSeen));
    }
    check('#615 negative control: 白名单改成透传任意串 ⇒ 未知档回落判据变红',
      Boolean(negativeSeen[0]) && negativeSeen[0].scriptTrust !== 'trusted');

    // 提示用户（#615 评审「隔离失败保留静态内容并提示用户」）：把脚本诊断读回 __wpStats.script()。
    const hScript = bootRenderer('?type=scene&src=tok');
    hScript.seen[0].onDiagnostic('script trust: off', 'info');
    hScript.seen[0].onDiagnostic('scripts disabled: skipped 2', 'warn');
    const scriptState1 = hScript.ctx.window.__wpStats.script();
    check('#615 渲染页记录脚本跳过诊断（trust / skipped / warning）供父页面提示',
      scriptState1 && scriptState1.trust === 'off' && scriptState1.skipped === 2
        && String(scriptState1.warning).includes('scripts disabled: skipped 2'));
    hScript.seen[0].onDiagnostic('[isolated-script] worker error: boom', 'warn');
    check('#615 隔离脚本失败也会被记录为 warning（面板提示「已保留静态画面」）',
      String(hScript.ctx.window.__wpStats.script().warning).includes('[isolated-script]'));
    const watchSrc = readFileSync(join(root, 'src', 'live-layer', 'watch.js'), 'utf8');
    const probeSrc = readFileSync(join(root, 'src', 'live-layer', 'probe.js'), 'utf8');
    const effectsSrc = readFileSync(join(root, 'src', 'panel-tabs', 'effects.js'), 'utf8');
    check('#615 心跳读取脚本状态、变化才 emit，实时渲染区渲染 scriptNotice',
      watchSrc.includes('noteLiveScriptState(cur, watch.wid)')
        && probeSrc.includes('liveScriptNotices.set(key, notice)')
        && probeSrc.includes('if (notice !== prev) { try { emit(); }')
        && effectsSrc.includes('liveScriptNoticeOf(sel)')
        && effectsSrc.includes('scene-script-notice'));

    // 现场：trust=trusted 时引擎仍可能把解析失败 / 无可用入口的脚本计入 skipped。
    // 提示必须按实际 trust 区分，不能看到 skipped 就断言“已关闭未执行，请改完全信任”。
    const hTrusted = bootRenderer('?type=scene&src=tok&scriptTrust=trusted');
    hTrusted.seen[0].onDiagnostic('script trust: trusted', 'info');
    hTrusted.seen[0].onDiagnostic("object script 'myLayer.visible' 失败: scene is not defined @line 2", 'warn');
    hTrusted.seen[0].onDiagnostic('scripts disabled: skipped 1', 'warn');
    const trustedScriptState = hTrusted.ctx.window.__wpStats.script();
    const noticeBody = fnBody(probeSrc, 'liveScriptNoticeText') + '\n}';
    const renderScriptNotice = (info) => runInNewContext(
      noticeBody + '\n;liveScriptNoticeText(__info);',
      { __info: info, weT: (text, vars) => text.replace(/\{(\w+)\}/g, (_, key) => String(vars && vars[key])) },
    );
    const trustedScriptNotice = renderScriptNotice(trustedScriptState);
    check('#615 / #633 修复：完全信任下脚本解析失败被计入 skipped，不再误称“已关闭未执行、请改完全信任”',
      trustedScriptState.trust === 'trusted' && trustedScriptState.skipped === 1
        && trustedScriptNotice.includes('当前已设为「完全信任」')
        && trustedScriptNotice.includes('脚本解析失败或引擎暂不支持')
        && !trustedScriptNotice.includes('已关闭未执行')
        && !trustedScriptNotice.includes('改为「完全信任」或「隔离运行」'),
      trustedScriptNotice);
    const offScriptNotice = renderScriptNotice({ trust: 'off', skipped: 2 });
    const isolatedScriptNotice = renderScriptNotice({ trust: 'isolated', skipped: 2 });
    const unknownScriptNotice = renderScriptNotice({ trust: 'unexpected', skipped: 2 });
    check('#615 / #633 提示按实际信任档分支：off 仍指路、isolated 不再叫用户“改为隔离运行”、未知档不误判',
      offScriptNotice.includes('已关闭未执行')
        && isolatedScriptNotice.includes('在「隔离运行」下未执行')
        && !isolatedScriptNotice.includes('改为「完全信任」或「隔离运行」')
        && unknownScriptNotice.includes('确认「SceneScript 脚本」的当前信任档')
        && !unknownScriptNotice.includes('已关闭未执行')
        && renderScriptNotice({ trust: 'trusted', skipped: 0 }) === '');
  }
}

{
  const gate = readFileSync(join(root, 'src', 'live-layer', 'gate.js'), 'utf8');
  const ready = runInNewContext(`${gate}\nlayerContentReady;`);
  const poster = { style: {}, dataset: { weContent: 'pending' } };
  const frame = { className: 'we-live-iframe' };
  const layer = { querySelector: (selector) => selector === 'div.we-live-poster' ? poster : frame };
  check('content gate waits while the poster and renderer have no pixels', !ready(layer));
  frame.className += ' we-live-fallback-ready';
  check('loaded fallback releases the content gate even while the poster is pending', ready(layer));
}

check('scene-serve serves default-wallpaper without long cache',
  /rest === 'default-wallpaper\/index.html'/.test(readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'scene-serve.js'), 'utf8')));

// 网页壁纸 shim：npm 包不单独发 web-shim.js，宿主从 ESM bundle 的 `shimSource` 模板字面量提取。
// webwallgl 3.5+ 的门面把实现拆进 chunks/，所以这里直接读宿主的真实取源，钉住两边契约。
const engineBundle = existsSync(join(enginePkgDir, 'webwallgl.mjs'))
  ? readFileSync(join(enginePkgDir, 'webwallgl.mjs'), 'utf8') : '';
const engineChunksText = existsSync(join(enginePkgDir, 'chunks'))
  ? readdirSync(join(enginePkgDir, 'chunks')).filter((f) => f.endsWith('.mjs'))
    .map((f) => readFileSync(join(enginePkgDir, 'chunks', f), 'utf8')).join('\n') : '';
const shimLiteral = enginePkgDir
  ? createShimSeedKit({ webwallglPkgDir: () => enginePkgDir, readSettings: () => ({}) }).readWebShim() : '';
check('engine bundle still carries the web shim as `const shimSource = \x60…\x60` (root or chunks)',
  shimLiteral.length > 1000, shimLiteral.length + ' chars');
check('engine shim installs only once (idempotent guard)',
  /__weShimInstalled/.test(shimLiteral),
  '双 shim 会让 rAF 节流叠加：15fps 上限实测变成 7.5fps');
// 站点根夹住（官方 WE 语义：壁纸目录是站点根）：插件形态是 <BASE>/scene-files/<token>/…，
// 靠宿主声明 __weSiteRoot；少了它，作者按官方语义写的 `../assets/x` 会 404（spine 类整页黑屏）。
check('engine shim honours the host-declared __weSiteRoot', /__weSiteRoot/.test(shimLiteral));
check('engine rewrite recognises any data-we-shim value (host-injected shim)',
  (engineBundle + '\n' + engineChunksText).includes('data-we-shim(?:-src)?'),
  '宿主注入的是 data-we-shim="host"，按值匹配会重复注入');

// ── shared mock webServer + req/res shims ───────────────────────────────────
const routes = [];
const mockCtx = {
  webServer: {
    register(route) { routes.push(route); return () => { const i = routes.indexOf(route); if (i >= 0) routes.splice(i, 1); }; },
    tapIndex() { return () => {}; },
  },
};
const hostMod = await import(pathToFileURL(resolve(root, 'lib', 'index.js')).href);
const host = hostMod.default || hostMod;
const apply = host.apply || (host.inject && host.apply);
const dispose = apply(mockCtx);

// ── 组件行也要 boot（本分支的路由族归属：媒体状态族归 `media-bridge` 组件行；P-D 阶段1 起承载壁纸域）──
// ⚠️ 这不是"放宽判据"，而是夹具的 boot 段要跟上本分支结构：`/media-status`、`/audio-spectrum`、
// `/now-playing`、`/now-playing/artwork`、`/media-control` 五条路由的实现住在
// `packages/media-bridge/lib/`（P2-2 入包、P-F 批 1c 出户，ADR-0013 D14「实现入包、主包不留注册点」，
// 由 `verify-route-ownership` 的 M10 钉住）。上游那条判据按"门面 apply 后即可用"写（单包单行假设）。
// 处置与第 4 轮 `/avatar` 一致：**连组件一起 boot**，判据判什么一个字没改。
// S5d 刀3：`wallpaper` 组件行现在**拥有省电（occlusion）hub 的生命周期**（hub 随族入包，由本组件
// 会话的 disposers 收尾）。hub 在非 X11 环境会挂 30s 重试定时器 ⇒ 夹具必须把组件行的 teardown
// 一起收掉，否则本脚本跑完进程不退出（真宿主里由行卸载/进程退出收尾，判据一个字没改）。
const componentDisposers = [];
if (typeof hostMod.applyComponent === 'function') {
  for (const comp of ['media-bridge', 'mascot-avatar', 'about-notice']) {
    try { componentDisposers.push(hostMod.applyComponent(mockCtx, {}, comp)); } catch (err) {
      console.log('  · 组件行 boot 失败（' + comp + '）：' + String(err && err.message));
    }
  }
}

// 本脚本全程模拟**带能力头栅栏的桌面端**：社区壳（DSH Desktop.app）会给每条插件
// 路由注入 x-dsh-desktop-renderer，观测到它宿主才把网页壁纸载荷放进独立媒体源 ——
// 下面那条「webLiveSrc 是媒体源绝对 URL」的闸门正是这个形态的回归门。裸请求
//（原生浏览器，载荷走应用源相对路径）那一档由 test/verify-adapter.mjs 另行断言。
const FENCE_HEADERS = { 'x-dsh-desktop-renderer': '1', 'user-agent': 'Electron/33.2.0' };

/** 带请求体的 fake 请求（settings PUT）：handler 里是 req.on('data'/'end')，用 Readable 即可。 */
/** 等响应 end/finish（PUT 的应答在写盘之后才发，等它就是等持久化完成）。 */
function waitRes(res) {
  return new Promise((resolveFn) => {
    if (res.__state.ended) { resolveFn(); return; }
    const t = setTimeout(resolveFn, 5000);
    res.on('finish', () => { clearTimeout(t); resolveFn(); });
  });
}
async function runHandler(route, url, headers) {
  const res = fakeRes();
  const done = route.handler(fakeReq(url, headers), res);
  if (done && typeof done.then === 'function') await done;
  if (!res.__state.ended) {
    await new Promise((resolveFn) => {
      const t = setTimeout(resolveFn, 8000);
      res.on('finish', () => { clearTimeout(t); resolveFn(); });
    });
  }
  return res;
}
const h = (res, k) => res.__state.headers[k] || res.__state.headers[k.toLowerCase()] || '';

// ── Level B: /scene-live static route ────────────────────────────────────────
console.log('Level B — /scene-live route (mock webServer)');
const liveRoute = routes.find((r) => r.path === '/wallpaper-engine/scene-live');
check('scene-live route registered', Boolean(liveRoute), liveRoute ? 'kind=' + liveRoute.kind : 'missing');
if (liveRoute) {
  const idxRes = await runHandler(liveRoute, '/wallpaper-engine/scene-live/index.html');
  check('index.html 200 + text/html', idxRes.__state.status === 200 && /text\/html/.test(h(idxRes, 'Content-Type')),
    'status=' + idxRes.__state.status + ' ' + h(idxRes, 'Content-Type'));
  check('index.html no-store', /no-store/.test(h(idxRes, 'Cache-Control')), h(idxRes, 'Cache-Control'));

  // The page module and the engine: no hash in their names ⇒ revalidating cache, never immutable.
  for (const rel of ['renderer.js', engineImport.replace(/^\.\//, '')]) {
    const r = rel ? await runHandler(liveRoute, '/wallpaper-engine/scene-live/' + rel) : null;
    check(rel + ' 200 + js mime + revalidate (not immutable)',
      r && r.__state.status === 200 && /javascript/.test(h(r, 'Content-Type'))
        && /must-revalidate/.test(h(r, 'Cache-Control')) && !/immutable/.test(h(r, 'Cache-Control')),
      r ? h(r, 'Content-Type') + ' ' + h(r, 'Cache-Control') : 'no engine import found');
  }
  const engEsc = await runHandler(liveRoute, '/wallpaper-engine/scene-live/engine/%2e%2e%2fpackage.json');
  check('engine/ encoded ../ escape fenced (403)', engEsc.__state.status === 403, 'status=' + engEsc.__state.status);

  // Bare prefix serves index.html (the client loads /scene-live/index.html, but
  // the directory form must not 404).
  const dirRes = await runHandler(liveRoute, '/wallpaper-engine/scene-live/');
  check('directory form serves index.html', dirRes.__state.status === 200 && /text\/html/.test(h(dirRes, 'Content-Type')),
    'status=' + dirRes.__state.status);

  // Encoded ../ escape must be fenced. NOTE: literal ../ (or %2e%2e) segments
  // are normalised away by `new URL()` itself and never reach the handler;
  // the %2e%2e%2f form (encoded slash) survives normalisation, decodes to a
  // real parent hop inside the handler and MUST be stopped by the fence.
  const escRes = await runHandler(liveRoute, '/wallpaper-engine/scene-live/%2e%2e%2findex.js');
  check('encoded ../ escape fenced (403)', escRes.__state.status === 403, 'status=' + escRes.__state.status);

  const postRes = fakeRes();
  liveRoute.handler({ url: '/wallpaper-engine/scene-live/index.html', headers: {}, method: 'POST' }, postRes);
  check('POST rejected (405)', postRes.__state.status === 405, 'status=' + postRes.__state.status);
}

// ── Level C: /scene-files via synthetic Steam fixture ────────────────────────
console.log('Level C — /scene-files route (synthetic Steam library)');
const fixtureRoot = join(root, '.test-cache', 'scene-live', 'steamlive-fixture');
const workshopDir = join(fixtureRoot, 'steamapps', 'workshop', 'content', '431960', '990001');
rmSync(fixtureRoot, { recursive: true, force: true });
mkdirSync(workshopDir, { recursive: true });
// A library root is only counted when steamapps/common/wallpaper_engine exists
// (see owningLibrariesP) — create it so enumerate picks the workshop content up.
mkdirSync(join(fixtureRoot, 'steamapps', 'common', 'wallpaper_engine'), { recursive: true });
const pkgBytes = Buffer.concat([
  Buffer.from('PKGV0023', 'latin1'),
  Buffer.alloc(4096, 0x5a),
]);
writeFileSync(join(workshopDir, 'scene.pkg'), pkgBytes);
writeFileSync(join(workshopDir, 'project.json'), JSON.stringify({
  title: 'Live Fixture Scene',
  type: 'scene',
  file: 'scene.pkg',
  preview: 'preview.jpg',
  contentrating: 'Everyone',
}));
// preview only needs to exist for the inventory probe; content is irrelevant.
writeFileSync(join(workshopDir, 'preview.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
// A file OUTSIDE the wallpaper dir, targeted by the fence test.
const secretPath = join(fixtureRoot, 'secret.txt');
writeFileSync(secretPath, 'top-secret');
// A web-wallpaper fixture directory (project.json + HTML entry + subresources):
// drives the /scene-files HTML shim injection, subresource MIME and CORS asserts.
const webDir = join(fixtureRoot, 'steamapps', 'workshop', 'content', '431960', '990003');
mkdirSync(webDir, { recursive: true });
writeFileSync(join(webDir, 'project.json'), JSON.stringify({
  title: 'Fixture Web Wallpaper', type: 'web', file: 'index.html', preview: 'preview.jpg',
  contentrating: 'Everyone',
  // 用户属性：host 必须把它转成 seed 脚本注入 HTML（严格沙箱下渲染页无法运行时补推）
  general: {
    properties: {
      color0: { order: 0, type: 'color', value: '1 0 0' },
      fpslock: { order: 1, type: 'bool', value: true },
      // order 用浮点（真实壁纸拿它做细分排序）
      size: { order: 2.5, type: 'slider', value: 0.5, min: 0, max: 2, step: 0.05, precision: 2, text: 'Size' },
      // combo 选项值类型混用：必须原样保留（字符串化会让壁纸里的 === 失配）
      mode: { order: 3, type: 'combo', value: 1, options: [{ label: 'One', value: 1 }, { label: 'Two', value: '2' }] },
      tip: { order: 4, type: 'text', text: 'Section' },
      // 条件只影响面板显隐，值照常下发
      extra: { order: 5, type: 'bool', value: true, condition: 'fpslock.value == true' },
      // 作者标记「用户不可编辑」：面板隐藏，值照常下发
      internal: { order: 6, type: 'slider', value: 1, editable: false },
    },
    localization: { 'zh-chs': { tip: '分节标题', size: '尺寸' } },
  },
}));
writeFileSync(join(webDir, 'index.html'), [
  '<!doctype html><html><head><meta charset="utf-8"><title>fixture</title>',
  '<link rel="stylesheet" href="style.css"></head>',
  // 入口里的静态分层图（**解析器创建**、相对路径）：宿主必须补 `crossorigin`，
  // 否则不透明源下按 no-cors 取图 ⇒ 画布 taint ⇒ 壁纸的 texImage2D 抛 SecurityError。
  '<body><div id="app"></div><img id="cors-entry" src="layer.png"><script src="app.js"></script></body></html>',
].join('\n'));
// 媒体标签 CORS 武装的用例矩阵：同一张壁纸目录里的第二个 HTML —— 走的是同一个
// `/scene-files` HTML 分支，但只让矩阵这一份文档承载边界用例，入口页保持可读。
// 每个标签都有唯一 id，判据按 id 取回那枚开标签再判（不靠"输出里出现过某串"）。
writeFileSync(join(webDir, 'crossorigin.html'), [
  '<!doctype html><html><head><meta charset="utf-8"><title>cors matrix</title></head><body>',
  '<img id="cors-rel" src="layer.png">',
  '<img id="cors-srcset" srcset="layer.png 1x, layer2.png 2x">',
  '<img id="cors-abs" src="https://cdn.example/a.png">',
  '<img id="cors-proto" src="//cdn.example/a.png">',
  // 根相对：落在**源的根**上，而媒体源只服务 /scene-files/* ⇒ 本来就不是它提供的资源，
  // 补了也救不回来（还会把"能显示但画布脏"换成"显示不出来"）⇒ 一律不动。
  '<img id="cors-root" src="/layer.png">',
  // URL 解析把开头的反斜杠也归一成 `/` ⇒ 同样是根相对。
  '<img id="cors-backslash" src="\\layer.png">',
  '<img id="cors-data" src="data:image/png;base64,AAAA">',
  '<img id="cors-keep" src="layer.png" crossorigin="use-credentials">',
  '<img id="cors-srcset-mixed" src="layer.png" srcset="layer.png 1x, https://cdn.example/b.png 2x">',
  '<video id="cors-video" src="loop.mp4" poster="poster.jpg"></video>',
  '<video id="cors-video-poster" src="loop.mp4" poster="https://cdn.example/p.jpg"></video>',
  '<video id="cors-video-source" autoplay><source src="loop.mp4"></video>',
  '<video id="cors-video-source-abs" autoplay><source src="https://cdn.example/v.mp4"></video>',
  // 下面两处的标签是**文本**，不是元素：脚本字符串字面量与注释里的 `<img>` 一律不动
  '<script>window.__corsLiteral = \'<img id="cors-literal" src="layer.png">\';</script>',
  '<!-- <img id="cors-comment" src="layer.png"> -->',
  '</body></html>',
].join('\n'));
// 整份文档级的边界：`<base href>` 指向别处时相对路径已不落在媒体源上 ⇒ 一个标签都不补；
// 相对 base 是安全的（渲染页会把它换成入口目录）⇒ 照常补。
writeFileSync(join(webDir, 'base-foreign.html'), '<!doctype html><html><head><base href="https://cdn.example/"></head>'
  + '<body><img id="cors-base" src="layer.png"></body></html>');
writeFileSync(join(webDir, 'base-local.html'), '<!doctype html><html><head><base href="./"></head>'
  + '<body><img id="cors-base" src="layer.png"></body></html>');
writeFileSync(join(webDir, 'layer.png'), Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
));
writeFileSync(join(webDir, 'style.css'), '#app{color:#fff}');
writeFileSync(join(webDir, 'app.js'), 'window.__fixtureWeb=true;');
writeFileSync(join(webDir, 'preview.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
// issue #341：WE 安装根 `config.json` 里这张壁纸的**用户当前值**（只读导入的夹具）。
// 键故意写成大写 + 反斜杠形态（Windows 上 toUpperCase 保留 `\`）：宿主侧必须归一化才认得。
// env `DSH_WE_STEAM_ROOT` 已在下面设为 fixtureRoot，所以候选第一条就是它。
writeFileSync(join(fixtureRoot, 'config.json'), JSON.stringify({
  'fixture-profile': {
    general: {
      wproperties: {
        [webDir.toUpperCase()]: { Monitor0: { color0: '0 0 1', fpslock: 'false', size: 1.75 } },
      },
      // issue #402：同一份 config.json 里的命名预设。键是**壁纸主文件**（index.html），
      // 不是壁纸目录；路由用 mediaMap 的绝对文件路径去匹配。
      wpresets: {
        [join(webDir, 'index.html').toUpperCase()]: {
          presets: [{ name: '夜读', properties: { color0: '0 0 1', fpslock: 'false', size: 1.75 } }],
        },
      },
    },
  },
}), 'utf8');
// A TRUE loose-directory scene fixture (WebWallGL 2.1.0 松散目录形态)：project.json
// 声明 .json 入口，入口 json 与同级素材**散放在盘上** —— 整个目录没有任何 scene.pkg。
// 渲染器 auto 档按 project.json.file 后缀判 loose、拉入口与同级素材；宿主必须给它
// 发 live token（旧「live render is pkg-only」门把这些壁纸整体关死 = 用户报障形态）。
const looseDir = join(fixtureRoot, 'steamapps', 'workshop', 'content', '431960', '990005');
mkdirSync(looseDir, { recursive: true });
const looseSceneJson = Buffer.from(JSON.stringify({ objects: [{ image: 'main.tex' }] }));
const looseTexBytes = buildTexRgba(24, 24, noiseRgba(24));
writeFileSync(join(looseDir, 'scene.json'), looseSceneJson);
writeFileSync(join(looseDir, 'main.tex'), looseTexBytes);
writeFileSync(join(looseDir, 'project.json'), JSON.stringify({
  title: 'Loose Fixture Scene', type: 'scene', file: 'scene.json', preview: 'preview.jpg',
  contentrating: 'Everyone',
}));
writeFileSync(join(looseDir, 'preview.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
process.env.DSH_WE_STEAM_ROOT = fixtureRoot;

const invRoute = routes.find((r) => r.path === '/wallpaper-engine/inventory');
const filesRoute = routes.find((r) => r.path === '/wallpaper-engine/scene-files');
check('scene-files route registered', Boolean(filesRoute), filesRoute ? 'kind=' + filesRoute.kind : 'missing');
let fixture = null;
let looseFixture = null;
if (invRoute) {
  const res = await runHandler(invRoute, '/wallpaper-engine/inventory', FENCE_HEADERS);
  const body = JSON.parse(res.__state.body.toString('utf8'));
  fixture = (body.wallpapers || []).find((w) => w.type === 'scene' && w.title === 'Live Fixture Scene') || null;
  check('fixture scene listed in inventory', Boolean(fixture), fixture ? fixture.id : 'not found');
  check('inventory marks fixture sceneLive=true with sceneLiveSrc',
    Boolean(fixture && fixture.sceneLive === true && typeof fixture.sceneLiveSrc === 'string' && fixture.sceneLiveSrc),
    fixture ? 'src len=' + String(fixture.sceneLiveSrc || '').length : '-');
  // 场景载荷的源由**宿主**给出（桌面形态下 = 自建媒体源的 origin）。这一条钉住"客户端
  // 不再自己拼 location.origin"的前提：宿主必须先把它端出来，空串才是"回落应用源"的合法值。
  check('inventory 给场景载荷端出宿主自己的源（sceneMediaBase）',
    typeof body.sceneMediaBase === 'string' && /^http:\/\/127\.0\.0\.1:\d+$/.test(body.sceneMediaBase || ''),
    'sceneMediaBase=' + (body.sceneMediaBase || '(空)'));
  // 松散目录场景（file=scene.json，盘上没有 scene.pkg）：WebWallGL 2.1.0 起渲染器
  // 自判形态，宿主必须照发 live token —— 这三条就是「松散场景壁纸无法实时渲染」
  // 的回归闸门（修复前 sceneLive=false / sceneLiveSrc=null，直接判红）。
  looseFixture = (body.wallpapers || []).find((w) => w.type === 'scene' && w.title === 'Loose Fixture Scene') || null;
  check('松散目录场景列在 inventory', Boolean(looseFixture), looseFixture ? looseFixture.id : 'not found');
  check('松散目录场景也标 sceneLive=true + sceneLiveSrc（pkg-only 旧门会把这两项关死）',
    Boolean(looseFixture && looseFixture.sceneLive === true && typeof looseFixture.sceneLiveSrc === 'string' && looseFixture.sceneLiveSrc),
    looseFixture ? 'sceneLive=' + looseFixture.sceneLive : '-');
  // #533：token 不再与路径同构（旧实现是 base64url(入口绝对路径)，外面算得出站点根）。
  // 这里判的是**新契约**：token 由宿主铸造、只作为不透明段拼进 `${sceneLiveSrc}/…`，路径解析
  // 在宿主侧（`mediaMap`）—— 下面的 scene.pkg / project.json 两条判据负责证明它仍能取到文件。
  check('松散场景的 live token 不与路径同构（#533：外面算不出站点根）',
    Boolean(looseFixture && looseFixture.sceneLiveSrc)
      && !Buffer.from(looseFixture.sceneLiveSrc, 'base64url').toString('utf8').endsWith(sep + 'scene.json'),
    looseFixture && looseFixture.sceneLiveSrc
      ? 'token 长度=' + looseFixture.sceneLiveSrc.length : '-');
}
if (filesRoute && fixture && fixture.sceneLiveSrc) {
  const token = fixture.sceneLiveSrc;
  const pkgRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/scene.pkg`);
  check('scene.pkg 200 + octet-stream + byte-identical',
    pkgRes.__state.status === 200 && h(pkgRes, 'Content-Type') === 'application/octet-stream'
      && pkgRes.__state.body.equals(pkgBytes),
    'status=' + pkgRes.__state.status + ' ' + pkgRes.__state.body.length + 'B');

  const pjRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/project.json`);
  let pjOk = false;
  try { pjOk = pjRes.__state.status === 200 && JSON.parse(pjRes.__state.body.toString('utf8')).file === 'scene.pkg'; } catch { /* leave false */ }
  check('project.json 200 + parses', pjOk, 'status=' + pjRes.__state.status);

  const rangeRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/scene.pkg`, { range: 'bytes=0-99' });
  check('Range request → 206 + Content-Range + 100B',
    rangeRes.__state.status === 206 && /^bytes 0-99\//.test(h(rangeRes, 'Content-Range'))
      && rangeRes.__state.body.length === 100,
    'status=' + rangeRes.__state.status + ' ' + h(rangeRes, 'Content-Range'));

  // ── 大包的传输代价：可重验证缓存 + 载荷账本 ────────────────────────────────
  // 实测 `scene.pkg` 到 336MB，而每次重建 live 层都会重新拉一整遍；内容由 size+mtime
  // 唯一确定 ⇒ 给 ETag/Last-Modified（304 无体 = 复用手上的字节）。判据必须**两半都钉**：
  // ① 头在（缓存可用）；② 命中条件时真的 304 且零体（不是"带了头但仍然全量重传"）。
  const pkgEtag = h(pkgRes, 'ETag');
  const pkgCc = h(pkgRes, 'Cache-Control');
  check('scene.pkg 可重验证缓存（ETag + Last-Modified + must-revalidate，且**不是** no-store）',
    Boolean(pkgEtag) && Boolean(h(pkgRes, 'Last-Modified')) && /must-revalidate/.test(pkgCc) && !/no-store/.test(pkgCc),
    'etag=' + pkgEtag + ' cc=' + pkgCc);
  const notMod = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/scene.pkg`, { 'if-none-match': pkgEtag });
  check('条件 GET 命中 ⇒ 304 + 零体（真的省掉一次几百 MB 的读盘与传输）',
    notMod.__state.status === 304 && notMod.__state.body.length === 0,
    'status=' + notMod.__state.status + ' ' + notMod.__state.body.length + 'B');
  // 负对照：换一个 ETag ⇒ 必须回 200 全量（否则"凡带 if-none-match 就 304"也能过）
  const staleEtag = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/scene.pkg`, { 'if-none-match': 'W/"0-0"' });
  check('负对照：ETag 不匹配 ⇒ 200 全量（缓存判据有牙）',
    staleEtag.__state.status === 200 && staleEtag.__state.body.equals(pkgBytes),
    'status=' + staleEtag.__state.status + ' ' + staleEtag.__state.body.length + 'B');
  // 只带 If-Modified-Since（没有 ETag 的客户端）同样要能 304
  const imsRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/scene.pkg`, { 'if-modified-since': h(pkgRes, 'Last-Modified') });
  check('只带 If-Modified-Since ⇒ 同样 304 零体',
    imsRes.__state.status === 304 && imsRes.__state.body.length === 0,
    'status=' + imsRes.__state.status);
  // 目录围栏/404 这些**错误**响应仍必须 no-store（见下面 unknown token → 404 旁的判据）

  // ── 载荷传输账本（客户端首帧看护的"到底还在不在下载"）──────────────────────
  const progressRoute = routes.find((r) => r.path === '/wallpaper-engine/scene-payload-progress');
  check('载荷进度路由已注册', Boolean(progressRoute), progressRoute ? 'kind=' + progressRoute.kind : 'missing');
  if (progressRoute) {
    const progRes = await runHandler(progressRoute, `/wallpaper-engine/scene-payload-progress?token=${encodeURIComponent(token)}`);
    let prog;
    try { prog = JSON.parse(progRes.__state.body.toString('utf8')); } catch { prog = null; }
    // 上面已经真的拉过整包（200 全量 + Range）⇒ 账本必须记下"传过多少字节、走完几次"。
    check('账本记下这次传输（served ≥ 整包字节、completed ≥ 1、active 归零）',
      Boolean(prog) && prog.ok === true && prog.served >= pkgBytes.length && prog.completed >= 1 && prog.active === 0,
      prog ? JSON.stringify(prog) : 'bad json');
    check('账本带上整包体积（客户端据此把预算按包大小放大）',
      Boolean(prog) && prog.size >= pkgBytes.length, prog ? 'size=' + prog.size : '-');
    const unknownProg = await runHandler(progressRoute, '/wallpaper-engine/scene-payload-progress?token=bm90LWEtdG9rZW4');
    let unknownBody;
    try { unknownBody = JSON.parse(unknownProg.__state.body.toString('utf8')); } catch { unknownBody = null; }
    check('未知 token ⇒ ok:false（"没记账" ≠ "没在动"，客户端据此回落墙钟）',
      Boolean(unknownBody) && unknownBody.ok === false, unknownBody ? JSON.stringify(unknownBody) : 'bad json');
    // 老宿主没有这条路由时客户端必须静默退回墙钟：这里只钉"路由缺失不是崩溃源"的判据形态
    check('负对照：账本对"零传输"的 token 不给假进展（served=0）',
      Boolean(unknownBody) && unknownBody.served === 0 && unknownBody.completed === 0,
      unknownBody ? 'served=' + unknownBody.served : '-');
  }

  // Fence: encoded parent hops aiming at a file OUTSIDE the wallpaper dir
  // (5 hops up from …/431960/990001 to the fixture root; literal ../ would be
  // normalised away by `new URL()` before the handler ever sees it).
  const fenceUrl = `/wallpaper-engine/scene-files/${token}/%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fsecret.txt`;
  const fenceRes = await runHandler(filesRoute, fenceUrl);
  check('encoded ../../ escape fenced (403)', fenceRes.__state.status === 403, 'status=' + fenceRes.__state.status);

  const unknownRes = await runHandler(filesRoute, '/wallpaper-engine/scene-files/bm90LWF0b2tlbg/scene.pkg');
  check('unknown token → 404', unknownRes.__state.status === 404, 'status=' + unknownRes.__state.status);
  // 负对照：可重验证缓存**不得**把错误响应也放行（否则 Electron 会缓存住 404 错误页，
  // 之后即使文件到位也一直显示旧错误文本 —— 那是这条缓存策略唯一的已知风险）。
  check('负对照：404 仍 no-store',
    /no-store/.test(h(unknownRes, 'Cache-Control') || ''), h(unknownRes, 'Cache-Control'));

  // ── 目录围栏的第二层：**字面围栏不认识链接** ────────────────────────────────
  // `resolve()` + `startsWith` 只挡 `..`，而 `serveFile` 会跟随链接 ⇒ 只有第一层时
  // 目标并没有被真正钉在壁纸目录里。上面那条 encoded-escape 测的是**第一层**（字面路径），
  // 这里测**第二层**（`lstatSync` 拒链接 + `realpathSync.native` 包含性），两层各一条。
  // 真实建链接：Windows 用 junction（**不需要**开发者模式 / 管理员，故这一层在 CI 的
  // windows-latest 上真有覆盖），POSIX 用 dir 链接；file 链接两边都要权限，建不出来就
  // **显式记为平台跳过** —— 绝不静默当成通过。
  const dirLinkType = process.platform === 'win32' ? 'junction' : 'dir';
  // (a) 最终组件是链接：普通文件名，字面路径完全在界内，只有链接它才越界。
  const fileLinkName = 'escape-link.pkg';
  let fileLinkMade = false;
  try { symlinkSync(secretPath, join(workshopDir, fileLinkName), 'file'); fileLinkMade = true; } catch { /* 平台不允许 */ }
  if (fileLinkMade) {
    const linkRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/${fileLinkName}`);
    const linkBody = linkRes.__state.body.toString('utf8');
    check('指向界外的**文件链接** ⇒ 403（且没有读出 secret.txt）',
      linkRes.__state.status === 403 && linkBody.indexOf('top-secret') === -1,
      'status=' + linkRes.__state.status);
  } else {
    skip('指向界外的**文件链接** ⇒ 403（且没有读出 secret.txt）',
      '本机不允许创建文件符号链接（该层在此平台零覆盖）');
  }
  // (b) **中间目录**是链接：字面路径全在界内（没有 `..`），只有 realpath 能判出越界 ——
  // 这一条才是第二层的真牙齿：删掉 realpath 比对，它必然变红。
  const dirLinkName = 'escape-dir';
  let dirLinkMade = false;
  try { symlinkSync(fixtureRoot, join(workshopDir, dirLinkName), dirLinkType); dirLinkMade = true; } catch { /* 平台不允许 */ }
  if (dirLinkMade) {
    const viaDir = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/${dirLinkName}/secret.txt`);
    const viaBody = viaDir.__state.body.toString('utf8');
    check('中间目录是**指向界外的链接** ⇒ 403（字面路径全在界内，只有 realpath 判得出）',
      viaDir.__state.status === 403 && viaBody.indexOf('top-secret') === -1,
      'status=' + viaDir.__state.status);
    // 负对照（防空转）：同一目录里的**普通文件**照旧 200 ⇒ 上面两条 403 不是"一律拒绝"，
    // 新增的这一层没有把整个 /scene-files 变成 403。
    const plainRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/project.json`);
    check('负对照：同目录的普通文件不受新围栏影响（200）',
      plainRes.__state.status === 200, 'status=' + plainRes.__state.status);
  } else {
    // 两条判据（403 本体 + 「同目录普通文件仍 200」的防空转负对照）在这里**都**没执行 ⇒
    // 逐条记名，否则"未执行"的条数会比真实缺口少。
    skip('中间目录是**指向界外的链接** ⇒ 403（字面路径全在界内，只有 realpath 判得出）',
      '本机不允许创建目录链接 / junction（realpath 那层在此平台零覆盖）');
    skip('负对照：同目录的普通文件不受新围栏影响（200）',
      '同上：目录链接建不出来 ⇒ 这条对照与它要护的主判据一起不存在');
  }

  const nosubRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${token}/`);
  check('missing subpath → 404', nosubRes.__state.status === 404, 'status=' + nosubRes.__state.status);
}

// ── 松散目录场景的 /scene-files 供文件链（WebWallGL 2.1.0 loose 形态）────────────
// 渲染器 auto 档先试 sceneDir：拉 <root>/project.json → file 以 .json 结尾 ⇒ loose，
// 再拉 <root>/<file>（入口 json）与同级素材。这里逐件钉 200 + 字节一致，并钉「目录里
// 没有 scene.pkg ⇒ 404」的负对照 —— 若 token→根 的映射坏了，auto 回退链就可能拿到
// 假 200，渲染器会按错误口径解析而不是失败。
if (filesRoute && looseFixture && looseFixture.sceneLiveSrc) {
  const lt = looseFixture.sceneLiveSrc;
  const loosePj = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${lt}/project.json`);
  let loosePjOk = false;
  try { loosePjOk = loosePj.__state.status === 200 && JSON.parse(loosePj.__state.body.toString('utf8')).file === 'scene.json'; } catch { /* leave false */ }
  check('松散：project.json 200 + file=scene.json（渲染器的形态判据就在这个字段上）',
    loosePjOk, 'status=' + loosePj.__state.status);
  const looseEntry = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${lt}/scene.json`);
  check('松散：入口 scene.json 200 + 字节一致',
    looseEntry.__state.status === 200 && looseEntry.__state.body.equals(looseSceneJson),
    'status=' + looseEntry.__state.status);
  const looseAsset = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${lt}/main.tex`);
  check('松散：同级素材 main.tex 200 + 字节一致（sceneDir 的 read 就走这条）',
    looseAsset.__state.status === 200 && looseAsset.__state.body.equals(looseTexBytes),
    'status=' + looseAsset.__state.status);
  const loosePkg404 = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${lt}/scene.pkg`);
  check('松散负对照：目录里没有 scene.pkg ⇒ 404（不是 200 的假容器）',
    loosePkg404.__state.status === 404, 'status=' + loosePkg404.__state.status);
}

// ── Level C3: web wallpapers over /scene-files ──────────────────────────────
// The strict-sandbox web path needs three host duties: inject the engine's WE
// shim into the HTML entry, serve subresources with correct MIME types (a CSS
// file as application/octet-stream is rejected by the browser), and allow
// opaque-origin fetches via CORS.
{
  // 回归闸门：道具入口必须在**场景**壁纸上也在。踩过的坑：inventory 条目先展开
  // sceneFieldsFor 再展开 webFieldsFor，两者都返回 propsUrl，后者的 null 把场景
  // 的值盖掉 —— 表现就是「场景壁纸没有壁纸属性按钮」。
  const inv = JSON.parse((await runHandler(invRoute, '/wallpaper-engine/inventory', FENCE_HEADERS)).__state.body.toString('utf8'));
  const sc = (inv.wallpapers || []).find((w) => w.id === '990001') || null;
  check('场景壁纸也带 propsUrl（属性入口不被 web 分支覆盖）',
    Boolean(sc && sc.propsUrl && sc.propsUrl.indexOf('/props/') > 0),
    sc ? String(sc.propsUrl || '(空)').slice(0, 52) : 'scene not found');
}

console.log('Level C3 — web wallpaper files (shim injection / MIME / CORS)');
let mediaEntry;   // C4 复用：C3 里从 inventory 拿到的那条入口 URL
{
  const res = await runHandler(invRoute, '/wallpaper-engine/inventory', FENCE_HEADERS);
  const body = JSON.parse(res.__state.body.toString('utf8'));
  const web = (body.wallpapers || []).find((w) => w.id === '990003') || null;
  check('web wallpaper listed with webLive + webLiveSrc',
    Boolean(web && web.webLive === true && web.webLiveSrc),
    web ? 'type=' + web.type + ' src=' + String(web.webLiveSrc || '').length + 'ch' : 'not found');
  // 入口 URL 必须是**媒体源绝对 URL**（host 自建的第二个 loopback 监听），
  // 而不是插件路由：Desktop 的能力头（x-dsh-desktop-renderer）栅栏拒绝不透明源
  //（严格沙箱 iframe）对插件路由的请求，网页壁纸载荷因此整体挪到我们自己的源；
  // 这条断言就是「网页壁纸全黑」形态的回归闸门。
  mediaEntry = String((web && web.webLiveSrc) || '');
  check('webLiveSrc 是媒体源绝对 URL（不再落回插件路由）',
    /^http:\/\/127\.0\.0\.1:\d+\/wallpaper-engine\/scene-files\//.test(mediaEntry),
    mediaEntry.slice(0, 76) || '(空)');
  if (web && web.webLiveSrc) {
    // 应用源挂载仍然存在（场景 pkg / 媒体源不可用时的回落）：去掉源后用同一条
    // 路径把同样的断言跑一遍，保证两处挂载行为一致。
    const entryUrl = mediaEntry.replace(/^http:\/\/127\.0\.0\.1:\d+/, '');
    const baseUrl = entryUrl.replace(/\/[^/]*$/, '');
    const htmlRes = await runHandler(filesRoute, entryUrl);
    const html = htmlRes.__state.body.toString('utf8');
    check('HTML entry served with shim injected',
      htmlRes.__state.status === 200 && /text\/html/.test(h(htmlRes, 'Content-Type'))
        && html.indexOf('data-we-shim="host"') !== -1,
      'status=' + htmlRes.__state.status + ' shim=' + (html.indexOf('data-we-shim') !== -1));
    // 标签在、体是空的也会过上一条：shim 正文来自 npm 包 webwallgl 的 bundle 提取，
    // 包缺失或 bundle 形态变化时提取静默得空串 —— 这里钉住正文真的到了页面。
    check('injected shim carries the engine shim body (extracted from the webwallgl package)',
      html.indexOf('__weShimInstalled') !== -1 && html.indexOf('__weSetPaused') !== -1,
      'body=' + (html.indexOf('__weShimInstalled') !== -1));
    // 帧级夺焦围栏：与 shim 同门控（就注在这一处），但**必须早于 seed** —— 晚于作者脚本就等于没装。
    // 这里打的是真响应体：证明 `weFocusGuardInstall.toString()` 取到的源码经 esc() 后原样到达页面。
    check('HTML entry carries the frame-focus guard (before the seed)',
      html.indexOf('data-we-focus-guard="host"') !== -1 && html.indexOf('__weFocusGuard') !== -1
        && html.indexOf('data-we-focus-guard') < html.indexOf('data-we-seed'),
      'guard=' + (html.indexOf('data-we-focus-guard') !== -1)
        + ' 顺序=' + html.indexOf('data-we-focus-guard') + '<' + html.indexOf('data-we-seed'));
    // 属性 seed：严格沙箱下渲染页读不到 iframe（无法运行时补推 __weApplyProps），
    // 属性只能由宿主随 HTML 注入 —— 漏掉它依赖属性的壁纸会画成默认（实测黑屏）。
    check('HTML entry carries the property seed from project.json',
      html.indexOf('data-we-seed="host"') !== -1 && html.indexOf('__weSeedProps') !== -1
        && html.indexOf('color0') !== -1,
      'seed=' + (html.indexOf('data-we-seed') !== -1));
    // 站点根声明：必须**早于 shim**（shim 首次解析 URL 前就要读到），值是 token 目录。
    // 不给它，spine 类壁纸（作者按官方语义写 `../assets/…`）会逃出条目目录 404 黑屏。
    check('HTML entry 声明站点根（token 目录、早于 shim）',
      html.indexOf('data-we-site-root="host"') !== -1
        && html.indexOf(`window.__weSiteRoot=${JSON.stringify(baseUrl + '/')}`) !== -1
        && html.indexOf('data-we-site-root') < html.indexOf('data-we-shim'),
      'root=' + (html.indexOf('__weSiteRoot') !== -1) + ' 顺序=' + html.indexOf('data-we-site-root') + '<' + html.indexOf('data-we-shim'));
    check('HTML entry advertises CORS for opaque origins',
      h(htmlRes, 'Access-Control-Allow-Origin') === '*', h(htmlRes, 'Access-Control-Allow-Origin'));
    // [security] 同一个入口 HTML 与宿主**同源**：在浏览器里直接打开它（顶层导航）时，
    // 投毒壁纸的脚本会拿到 DSH 的完整同源权限。顶层导航必须降级成 opaque-origin 沙箱文档。
    const docRes = await runHandler(filesRoute, entryUrl, { ...FENCE_HEADERS, 'sec-fetch-dest': 'document' });
    check('top-level navigation gets CSP sandbox (wallpaper HTML loses host same-origin power)',
      /sandbox\s+allow-scripts/.test(h(docRes, 'Content-Security-Policy') || ''),
      h(docRes, 'Content-Security-Policy') || '(无)');
    // 反向：iframe 装载不得带 sandbox 指令 —— 那条渲染路径已经过浏览器用例验证，不在这里改。
    check('iframe load does not get the CSP sandbox directive',
      !/sandbox/i.test(h(htmlRes, 'Content-Security-Policy') || ''),
      h(htmlRes, 'Content-Security-Policy') || '(无)');
    // 注入幂等标记必须是**随机属性**：字面量 `data-we-shim` 能被壁纸自己的 HTML 注释伪造，
    // 一旦命中就跳过 shim / 夺焦围栏 / 属性种子注入。
    check('injection idempotence marker is a per-process random host attribute',
      /data-we-host-[0-9a-f]{16}="1"/.test(html),
      'marker=' + (/data-we-host-[0-9a-f]{16}/.test(html)));
    // ── 解析器创建的媒体标签：`crossorigin` 武装 ──────────────────────────────
    // 壁纸文档是不透明源：HTML 里由**解析器**创建的 `<img>` / `<video>` 不带 `crossorigin`
    // 就是 no-cors 取图 ⇒ 响应 opaque ⇒ 画布 taint ⇒ 壁纸把它当 WebGL 纹理上传时
    // `texImage2D` 抛 SecurityError ⇒ 分层立绘 / 视差 / 视频纹理整张退回静态帧（只有不吃
    // 外部纹理的那一层还在动）。shim 只武装 JS 创建的 `new Image()` 与
    // `setAttribute('src', …)`（都经过 DOM API），解析器创建的标签这两条路都不经过 ⇒
    // 宿主要在**出站 HTML** 上补 `crossorigin="anonymous"`（见 lib/serve.js 的
    // `withMediaCrossOrigin`）。
    // 判据按唯一 id 取回那枚开标签再判 —— 不靠"输出里出现过某串"（那种断言会被别处的
    // 同名文本顶成恒真）。边界用例在 `crossorigin.html` 里，入口页只钉一条主路径。
    /** 取含 `id="<id>"` 的那枚开标签（自闭合与属性顺序都不影响；属性值内不含 `>`）。 */
    const startTagOf = (text, id) => (new RegExp(`<[a-zA-Z][^>]*\\bid="${id}"[^>]*>`).exec(text) || [])[0] || '';
    /** 该标签是否带 `crossorigin` 属性（任意大小写、空值都算带上）。 */
    const carriesCors = (tag) => /\bcrossorigin(?=[\s=/>])/i.test(tag);
    check('入口 HTML 里解析器创建的静态 <img> 补上 crossorigin',
      carriesCors(startTagOf(html, 'cors-entry')), startTagOf(html, 'cors-entry'));
    const corsHtml = (await runHandler(filesRoute, `${baseUrl}/crossorigin.html`)).__state.body.toString('utf8');
    check('相对路径的 <img> 补上 crossorigin；srcset 全同源同样补',
      carriesCors(startTagOf(corsHtml, 'cors-rel')) && carriesCors(startTagOf(corsHtml, 'cors-srcset')),
      startTagOf(corsHtml, 'cors-rel') + ' / ' + startTagOf(corsHtml, 'cors-srcset'));
    check('绝对 / 协议相对 / data: 引用的 <img> 一个都不补（补上去会让那一层加载失败）',
      !carriesCors(startTagOf(corsHtml, 'cors-abs'))
        && !carriesCors(startTagOf(corsHtml, 'cors-proto'))
        && !carriesCors(startTagOf(corsHtml, 'cors-data')),
      [startTagOf(corsHtml, 'cors-abs'), startTagOf(corsHtml, 'cors-proto'), startTagOf(corsHtml, 'cors-data')].join(' / '));
    // 根相对不算"同源可得"：媒体源只服务 /scene-files/*，补上 crossorigin 只会把
    // "能显示但画布脏"换成"直接显示不出来"。开头的反斜杠被 URL 解析归一成 `/`，同罪。
    check('根相对（/x 与 \\x）引用不补（媒体源不提供源的根）',
      !carriesCors(startTagOf(corsHtml, 'cors-root')) && !carriesCors(startTagOf(corsHtml, 'cors-backslash')),
      startTagOf(corsHtml, 'cors-root') + ' / ' + startTagOf(corsHtml, 'cors-backslash'));
    check('作者写过的 crossorigin 原样保留（不被改写成 anonymous）',
      /crossorigin\s*=\s*"use-credentials"/i.test(startTagOf(corsHtml, 'cors-keep')), startTagOf(corsHtml, 'cors-keep'));
    check('混合来源的 srcset 整枚标签不动（补上去会让绝对 URL 那几个走 CORS）',
      !carriesCors(startTagOf(corsHtml, 'cors-srcset-mixed')), startTagOf(corsHtml, 'cors-srcset-mixed'));
    check('<video> 的 src 与 poster 都同源才补',
      carriesCors(startTagOf(corsHtml, 'cors-video')) && !carriesCors(startTagOf(corsHtml, 'cors-video-poster')),
      startTagOf(corsHtml, 'cors-video') + ' / ' + startTagOf(corsHtml, 'cors-video-poster'));
    check('<video> 靠子元素 <source> 选源时按候选判：全同源才补',
      carriesCors(startTagOf(corsHtml, 'cors-video-source'))
        && !carriesCors(startTagOf(corsHtml, 'cors-video-source-abs')),
      startTagOf(corsHtml, 'cors-video-source') + ' / ' + startTagOf(corsHtml, 'cors-video-source-abs'));
    check('脚本字符串字面量与注释里的标签不被改写（它们不是元素）',
      corsHtml.indexOf('<img id="cors-literal" src="layer.png">') !== -1
        && corsHtml.indexOf('<img id="cors-comment" src="layer.png">') !== -1,
      'literal=' + (corsHtml.indexOf('<img id="cors-literal" src="layer.png">') !== -1)
        + ' comment=' + (corsHtml.indexOf('<img id="cors-comment" src="layer.png">') !== -1));
    // 整份文档级的边界：`<base href>` 指向别处时相对路径已不落在媒体源上 ⇒ 一个都不补；
    // 相对 base 是安全的（渲染页会把它换成入口目录）⇒ 照常补。
    const foreignBaseHtml = (await runHandler(filesRoute, `${baseUrl}/base-foreign.html`)).__state.body.toString('utf8');
    const localBaseHtml = (await runHandler(filesRoute, `${baseUrl}/base-local.html`)).__state.body.toString('utf8');
    check('别处 <base href> ⇒ 整份文档一个标签都不补',
      !carriesCors(startTagOf(foreignBaseHtml, 'cors-base')), startTagOf(foreignBaseHtml, 'cors-base'));
    check('相对 <base href> 照常补',
      carriesCors(startTagOf(localBaseHtml, 'cors-base')), startTagOf(localBaseHtml, 'cors-base'));
    // 判据自检：**同一具名判据**喂变异输入（不另写一份正则）。把补上的抹掉必须判「没补」，
    // 把不该补的补上必须判「补了」—— 否则上面那组只是"输出里出现过某串"。
    {
      const stripped = corsHtml.replace(/\scrossorigin="anonymous"/gi, '');
      const forged = corsHtml.replace('<img id="cors-abs"', '<img crossorigin="anonymous" id="cors-abs"');
      check('对照：同一判据对「被抹掉」与「被补错」都翻转',
        !carriesCors(startTagOf(stripped, 'cors-rel')) && carriesCors(startTagOf(forged, 'cors-abs')),
        '抹掉后 rel=' + carriesCors(startTagOf(stripped, 'cors-rel'))
          + '，补错后 abs=' + carriesCors(startTagOf(forged, 'cors-abs'))
          + '（期望 false / true；真输出里 abs=' + carriesCors(startTagOf(corsHtml, 'cors-abs')) + '）');
    }
    // 幂等：改写排在 shim 早退之前 ⇒ 同一次响应里可能被走两遍（shim 不可用时也不跳过）。
    // 已带 crossorigin 的标签不再动，所以输出里同一枚标签绝不能出现两个该属性。
    check('同一枚标签不会出现重复的 crossorigin（改写幂等）',
      !/crossorigin="anonymous"[^>]*crossorigin="anonymous"/.test(corsHtml),
      'dup=' + /crossorigin="anonymous"[^>]*crossorigin="anonymous"/.test(corsHtml));
    // 围栏 403 的响应体带着用户可控 subpath：必须显式 text/plain + nosniff。
    const fenceRes = await runHandler(filesRoute, `${baseUrl}/..%2F..%2Fsecret.txt`);
    check('fenced 403 is text/plain + nosniff (no MIME sniffing of the reflected path)',
      fenceRes.__state.status === 403
        && /text\/plain/.test(h(fenceRes, 'Content-Type') || '')
        && h(fenceRes, 'X-Content-Type-Options') === 'nosniff',
      'status=' + fenceRes.__state.status + ' ct=' + (h(fenceRes, 'Content-Type') || '-'));
    const cssRes = await runHandler(filesRoute, `${baseUrl}/style.css`);
    check('stylesheet served as text/css (not octet-stream)',
      cssRes.__state.status === 200 && /text\/css/.test(h(cssRes, 'Content-Type')),
      h(cssRes, 'Content-Type'));
    const jsRes = await runHandler(filesRoute, `${baseUrl}/app.js`);
    check('script served as javascript',
      jsRes.__state.status === 200 && /javascript/.test(h(jsRes, 'Content-Type')),
      h(jsRes, 'Content-Type'));
  }
}

// ── Level C3b: 网页壁纸自身 Web Storage 的受控持久化（issue #528） ─────────────
// 严格沙箱下 iframe 是不透明源，localStorage 不可用；宿主在 HTML 注入「快照种子 + 持久化
// localStorage 桥」，写入经 `POST /scene-files/<token>/__we-storage` 落盘（按 token 分文件）。
// 这里把「注入 → 读种子 → POST 写 → 再注入读到值」整条链在应用源挂载上走一遍，并钉上限。
console.log('Level C3b — web wallpaper state persistence (host-controlled)');
{
  const storeMod = await import(pathToFileURL(join(root, 'lib', 'web-storage-store.js')).href);
  const shimMod = await import(pathToFileURL(join(root, 'lib', 'web-storage-shim.js')).href);

  // 纯函数层：上限裁决（键数 / 值长 / 类型 / 合法）。
  check('store: 正常快照（字符串键值）通过',
    storeMod.sanitizeWebStorage({ alpha: 'one', beta: 'two' }).ok === true);
  check('store: 非字符串值被拒',
    storeMod.sanitizeWebStorage({ alpha: 1 }).ok === false);
  check('store: 超出键数上限被拒',
    (() => {
      const many = {};
      for (let i = 0; i <= storeMod.WEB_STORAGE_MAX_KEYS; i++) many['k' + i] = 'v';
      return storeMod.sanitizeWebStorage(many).ok === false;
    })());
  check('store: 超出值长上限被拒',
    storeMod.sanitizeWebStorage({ big: 'x'.repeat(storeMod.WEB_STORAGE_MAX_VALUE_LEN + 1) }).ok === false);
  check('store: 非法 token 不能生成落盘路径',
    storeMod.webStoragePath('../escape') === '' && storeMod.webStoragePath('good-token_1') !== '');

  // 注入体：种子 + 持久化 localStorage 桥；`</script` 必须被注入点的转义覆盖。
  const evilSrc = shimMod.webStorageBootstrapSource({ evil: '</script><script>alert(1)</script>' });
  const escLikeServe = (x) => x.replace(/<\/script/gi, '<\\/script');
  check('shim: 注入体带种子与 localStorage 覆盖、且不自带未转义的 </script',
    shimMod.webStorageBootstrapSource({ a: '1' }).indexOf('__weStorageSeed') !== -1
      && /localStorage/.test(evilSrc) && /__we-storage/.test(evilSrc)
      && !/<\/script/i.test(escLikeServe(evilSrc)),
    'escapedClose=' + /<\/script/i.test(escLikeServe(evilSrc)));

  // 集成层：从 inventory 入口 URL 取 token，走应用源挂载。
  const entryPath = mediaEntry.replace(/^http:\/\/127\.0\.0\.1:\d+/, '');
  const dirPath = entryPath.replace(/\/[^/]*$/, '');
  const token = mediaEntry.split('/scene-files/')[1].split('/')[0];
  const storageUrl = `${dirPath}/__we-storage`;
  const postStorage = async (url, obj) => {
    const res = fakeRes();
    const req = fakeReqBody(url, 'POST', obj);
    const ret = filesRoute.handler(req, res);
    if (ret && typeof ret.then === 'function') await ret;
    await waitRes(res);
    return res;
  };

  // 注入段存在且排在 shim 之后（shim 先装内存版，随后被持久化版覆盖）。
  const preHtml = (await runHandler(filesRoute, entryPath)).__state.body.toString('utf8');
  check('HTML 注入持久化存储桥（种子 + 覆盖 localStorage，排在 shim 之后）',
    preHtml.indexOf('data-we-storage="host"') !== -1
      && preHtml.indexOf('__weStorageSeed') !== -1
      && preHtml.indexOf('data-we-storage') > preHtml.indexOf('data-we-shim'),
    'storage=' + (preHtml.indexOf('data-we-storage') !== -1));

  // 写入 → 再取 HTML，种子应带上刚才的键值（跨「重开 / 层重建」的等价物 = 重新请求 HTML）。
  const w1 = await postStorage(storageUrl, { storage: { layout: 'grid', favorites: 'a,b' } });
  check('POST __we-storage 落盘（200 + ok）',
    w1.__state.status === 200 && /"ok":true/.test(w1.__state.body.toString('utf8')),
    'status=' + w1.__state.status + ' body=' + w1.__state.body.toString('utf8').slice(0, 60));
  check('落盘内容可经 store 读回（按 token 分文件）',
    storeMod.readWebStorage(token).layout === 'grid'
      && storeMod.readWebStorage(token).favorites === 'a,b');
  const seeded = (await runHandler(filesRoute, entryPath)).__state.body.toString('utf8');
  check('重新请求入口 HTML：种子带上持久化的 localStorage 值',
    seeded.indexOf('__weStorageSeed') !== -1
      && seeded.indexOf('"layout":"grid"') !== -1
      && seeded.indexOf('"favorites":"a,b"') !== -1);

  // 覆盖写（同一键更新）应生效，不做追加式膨胀。
  await postStorage(storageUrl, { storage: { layout: 'list' } });
  check('再次写入为整份替换（旧键不再残留）',
    storeMod.readWebStorage(token).layout === 'list'
      && !Object.prototype.hasOwnProperty.call(storeMod.readWebStorage(token), 'favorites'));

  // 拒绝面：非对象 / 值非字符串 / 未知 token / GET。
  const badShape = await postStorage(storageUrl, { storage: 'nope' });
  check('POST 非对象 storage ⇒ 400', badShape.__state.status === 400, 'status=' + badShape.__state.status);
  const badValue = await postStorage(storageUrl, { storage: { k: 123 } });
  check('POST 值非字符串 ⇒ 400', badValue.__state.status === 400, 'status=' + badValue.__state.status);
  const unknown = await postStorage('/wallpaper-engine/scene-files/bm90LWEtdG9rZW4/__we-storage', { storage: { k: 'v' } });
  check('POST 未知 token ⇒ 404（不发到任意路径）', unknown.__state.status === 404, 'status=' + unknown.__state.status);
  const getStorage = await runHandler(filesRoute, storageUrl);
  check('GET 保留子路径按普通文件处理（无同名文件 ⇒ 404，不误当写通道）',
    getStorage.__state.status === 404, 'status=' + getStorage.__state.status);

  // `__proto__` 键：普通 `{}` 上它是原型 setter，赋值会被静默吞掉 —— 两侧都必须是 null 原型。
  const protoPost = await postStorage(storageUrl, JSON.parse('{"storage":{"__proto__":"p","alpha":"a"}}'));
  check('POST 的 "__proto__" 键不被吞（落盘后读得到）',
    protoPost.__state.status === 200
      && storeMod.readWebStorage(token).alpha === 'a'
      && storeMod.readWebStorage(token)['__proto__'] === 'p',
    'status=' + protoPost.__state.status);

  // 读侧与写侧同一套上限：手改大的旧文件只丢尾部，既不整份清空，也不把大种子注进 HTML。
  const manyKeys = {};
  for (let i = 0; i < 200; i++) manyKeys['key' + i] = 'v';
  storeMod.writeWebStorage(token, manyKeys);
  const trimmed = storeMod.readWebStorage(token);
  check('读侧按同一上限裁剪（≤ 64 键，其余丢弃而不是整份清空）',
    Object.keys(trimmed).length === storeMod.WEB_STORAGE_MAX_KEYS && trimmed.key0 === 'v',
    'keys=' + Object.keys(trimmed).length);
  await postStorage(storageUrl, { storage: {} });   // 复原，C4 还要读这张表

  // 写通道每 token 每秒上限：正常路径 200ms 合并 ≈5 次/秒，20 次/秒是止损线。
  // 注意：限流检查发生在请求入口（同步），落盘是同步文件写入。若像旧版那样**逐个 await** 落盘，
  // 在磁盘较慢的 runner（实测 ubuntu-latest 某次每笔 ~30ms）上 30 笔可能摊到接近/超过 1 秒，
  // 每秒笔数落回 20 以下 ⇒ 不触发 429，这条断言就会假红（PR #597 首次 CI）。改为同一轮发出
  // 30 笔（不等待前一笔落盘）以制造真正的「同一 token 高频写入」突发；21 笔起即超过每秒 20 次上限。
  const writeBurst = [];
  for (let i = 0; i < 30; i += 1) {
    writeBurst.push(postStorage(storageUrl, { storage: { ['k' + i]: 'v' } }));
  }
  const writeBurstResults = await Promise.all(writeBurst);
  let throttled = 0;
  for (const r of writeBurstResults) if (r.__state.status === 429) throttled += 1;
  check('同一 token 高频写入被节流（429）', throttled >= 10, '429=' + throttled);
  await new Promise((resolve) => { setTimeout(resolve, 1100); });   // 让限速窗口过去，别把后面的写入判成 429

  // 数据目录声明：备份/导出按 package.json 的 children 收，漏了 web-storage 就等于丢状态。
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const dataDirChildren = (pkg.dsh && Array.isArray(pkg.dsh.dataDirs) && pkg.dsh.dataDirs[0]
    && Array.isArray(pkg.dsh.dataDirs[0].children)) ? pkg.dsh.dataDirs[0].children : [];
  check('package.json dsh.dataDirs 声明 web-storage（备份/导出带得走壁纸状态）',
    dataDirChildren.some((c) => c && c.path === 'web-storage'));
}

// ── Level C4: wallpaper media origin (real loopback listener) ───────────────
// C3 打的是 mock 出来的「应用源挂载」；这一层对**真实 socket** 打一轮：不透明源
//（Origin: null）能否取到入口、子资源 MIME、OPTIONS 预检、目录围栏、非本路由
// 404。Desktop 上网页壁纸能不能显示，完全取决于这个源。
console.log('Level C4 — 壁纸媒体源（真实 loopback 监听）');
{
  const moRoute = routes.find((r) => r.path === '/wallpaper-engine/media-origin');
  check('media-origin 诊断路由已注册', Boolean(moRoute));
  if (moRoute) {
    const moRes = await runHandler(moRoute, '/wallpaper-engine/media-origin');
    const mo = JSON.parse(moRes.__state.body.toString('utf8') || '{}');
    const base = String(mo.base || '');
    check('media-origin 上报可用源（127.0.0.1 + 随机端口）',
      /^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'base=' + (base || '(空)'));
    if (base && mediaEntry) {
      const entryPath = mediaEntry.replace(/^http:\/\/127\.0\.0\.1:\d+/, '');
      const dirPath = entryPath.replace(/\/[^/]*$/, '');
      // 不透明源（严格沙箱 iframe）真实发出的请求就长这样：Origin: null。
      const opaque = await fetch(base + entryPath, { headers: { Origin: 'null' }, cache: 'no-store' });
      const opaqueHtml = await opaque.text();
      check('Origin: null 下入口 HTML 200 + shim/seed/焦点围栏注入 + CORS *',
        opaque.status === 200 && opaque.headers.get('access-control-allow-origin') === '*'
          && opaqueHtml.indexOf('data-we-shim="host"') !== -1
          && opaqueHtml.indexOf('data-we-focus-guard="host"') !== -1
          && opaqueHtml.indexOf('__weFocusGuard') !== -1
          && opaqueHtml.indexOf('data-we-seed="host"') !== -1,
        'status=' + opaque.status + ' acao=' + opaque.headers.get('access-control-allow-origin'));
      // 载荷改成可重验证缓存之后，入口 HTML 必须**仍然** no-store：它带注入的
      // shim + 用户属性种子，缓存住 = 把旧种子喂给壁纸。
      const htmlCc = opaque.headers.get('cache-control') || '';
      check('入口 HTML 仍 no-store（可重验证缓存只放行载荷本身）', /no-store/.test(htmlCc), htmlCc);
      const css = await fetch(base + dirPath + '/style.css', { cache: 'no-store' });
      check('子资源经媒体源可达（text/css）',
        css.status === 200 && /text\/css/.test(css.headers.get('content-type') || ''),
        'status=' + css.status + ' ' + css.headers.get('content-type'));
      const pre = await fetch(base + entryPath, { method: 'OPTIONS', cache: 'no-store' });
      check('OPTIONS 预检放行（204 + ACAO *）',
        pre.status === 204 && pre.headers.get('access-control-allow-origin') === '*',
        'status=' + pre.status + ' acao=' + pre.headers.get('access-control-allow-origin'));
      // 网页壁纸状态写通道：不透明源经真实 socket POST（text/plain 简单请求，无预检），
      // 落盘后下一次取入口 HTML 应带上刚写入的种子 —— 这条覆盖 Desktop 真正走的媒体源路径。
      const storeUrl = base + dirPath + '/__we-storage';
      const wres = await fetch(storeUrl, {
        method: 'POST',
        headers: { 'content-type': 'text/plain;charset=UTF-8', Origin: 'null' },
        body: JSON.stringify({ storage: { fromMedia: 'yes' } }),
        cache: 'no-store',
      });
      let wjson = {};
      try { wjson = await wres.json(); } catch { /* 判据按状态与种子各自判 */ }
      check('媒体源：不透明源 POST __we-storage 落盘（200 + ACAO *）',
        wres.status === 200 && wres.headers.get('access-control-allow-origin') === '*' && wjson.ok === true,
        'status=' + wres.status + ' acao=' + wres.headers.get('access-control-allow-origin'));
      const afterHtml = await (await fetch(base + entryPath, { cache: 'no-store' })).text();
      check('媒体源：重新取入口 HTML 带上刚写入的状态种子',
        afterHtml.indexOf('"fromMedia":"yes"') !== -1,
        'seeded=' + (afterHtml.indexOf('"fromMedia":"yes"') !== -1));
      const fenced = await fetch(base + dirPath + '/%2e%2e%2f%2e%2e%2fsecret.txt', { cache: 'no-store' });
      const fencedBody = await fenced.text();
      check('媒体源同样受目录围栏保护（403 + 自解释体）',
        fenced.status === 403 && fencedBody.indexOf('forbidden-scene-files[') === 0,
        'status=' + fenced.status + ' body=' + fencedBody.slice(0, 32));
      const off = await fetch(base + '/wallpaper-engine/media-status', { cache: 'no-store' });
      check('媒体源只服务 /scene-files（其它路径 404）', off.status === 404, 'status=' + off.status);
      // ── 兼容通道：**媒体源根路径 `/diag`** ──────────────────────────────────
      // 新渲染页已经改打 `${BASE}/diag`（应用源，issue #507）；但升级瞬间还挂着的
      // 旧渲染页仍按 `{mediaBase origin}/diag`（根路径）上报，场景壁纸的 mediaBase 又
      // 曾指向本媒体源 —— 这个根路径若不在媒体源上也有落点，"大场景 pkg 首帧超时"时
      // 旧页面的告警会以 404 **静默丢掉**。所以这里对**真实 socket** 打一发信标，并要求
      // 它出现在 `/diag-log` 的**同一份**环形缓冲里（不是另起一份）。
      const beaconMsg = 'verify-scene-live: media-origin diag sink';
      const beacon = await fetch(base + '/diag?msg=' + encodeURIComponent(beaconMsg) + '&lvl=warn', { cache: 'no-store' });
      check('媒体源根路径 /diag 可达并收下信标（204）', beacon.status === 204, 'status=' + beacon.status);
      const logRoute = routes.find((r) => r.path === '/wallpaper-engine/diag-log');
      if (logRoute) {
        const logRes = await runHandler(logRoute, '/wallpaper-engine/diag-log', FENCE_HEADERS);
        let entries = [];
        try { entries = JSON.parse(logRes.__state.body.toString('utf8')).entries || []; } catch { /* 留空 = 判据变假 */ }
        check('媒体源上的告警落进**同一份**诊断缓冲（/diag-log 可回读）',
          entries.some((e) => String(e.msg || '').indexOf(beaconMsg) !== -1),
          'entries=' + entries.length);
        // 负对照（防空转）：没打过的信标不许被读到 ⇒ 上面那条不是"任何串都算命中"。
        check('负对照：未上报的信标读不到（判据不是恒真）',
          !entries.some((e) => String(e.msg || '').indexOf('never-reported-beacon') !== -1));
      } else {
        check('diag-log 路由已注册（否则上一条无从读取）', false, 'missing');
      }
    }
  }
}

// ── Level C5: 壁纸属性（project.json general.properties → 面板 / 种子）───────
// 「壁纸属性」面板读这条路由；写入走 settings（userProps），再由 buildSeedScript
// 并进 HTML 种子 —— 这里把整条链路验证到底。
console.log('Level C5 — 壁纸属性解析 / 覆盖值 → HTML 种子');
{
  const propsRoute = routes.find((r) => r.path === '/wallpaper-engine/props');
  const settingsRoute = routes.find((r) => r.path === '/wallpaper-engine/settings');
  check('props 路由已注册', Boolean(propsRoute));
  let token;
  {
    const inv = JSON.parse((await runHandler(invRoute, '/wallpaper-engine/inventory', FENCE_HEADERS)).__state.body.toString('utf8'));
    const web = (inv.wallpapers || []).find((w) => w.id === '990003') || null;
    token = String((web && web.propsUrl) || '').split('/').pop();
    check('inventory 给场景/网页壁纸带 propsUrl', Boolean(web && web.propsUrl), web ? String(web.propsUrl).slice(0, 48) : 'not found');
  }
  const pres = await runHandler(propsRoute, `/wallpaper-engine/props/${encodeURIComponent(token)}`);
  const pdata = JSON.parse(pres.__state.body.toString('utf8') || '{}');
  const byName = Object.fromEntries((pdata.props || []).map((p) => [p.name, p]));
  check('属性面板数据可取（含全部类型）',
    pres.__state.status === 200 && pdata.ok === true && (pdata.props || []).length === 7,
    'count=' + ((pdata.props || []).length) + ' status=' + pres.__state.status);
  // issue #341 顺带修：`editable:false` 不再整条丢弃 —— 留在回包里标 `hidden`（面板隐藏、
  // 值照常下发，与 WE 语义一致；seed 断言见下面「覆盖值并进 HTML 种子」之后那条）。
  check('editable:false 从面板隐藏：留在回包里带 `hidden:true`（值照常下发）',
    Boolean(byName.internal) && byName.internal.hidden === true && byName.internal.value === 1,
    byName.internal ? JSON.stringify({ hidden: byName.internal.hidden, value: byName.internal.value }) : 'missing');
  check('order 按浮点排序（2.5 落在 2 与 3 之间；隐藏项按自己的 order 排在最后）',
    (pdata.props || []).map((p) => p.name).join(',') === 'color0,fpslock,size,mode,tip,extra,internal',
    (pdata.props || []).map((p) => p.name).join(','));
  // issue #341：WE 安装根 `config.json` 的当前值只读带出（不参与默认值/覆盖值合并）。
  check('`we`：只读带出 WE 里这张壁纸的用户当前值（键做过大小写/反斜杠归一）',
    Boolean(pdata.we) && pdata.we.ok === true && pdata.we.monitor === 'Monitor0'
    && pdata.we.values.color0 === '0 0 1' && pdata.we.values.fpslock === 'false' && pdata.we.values.size === 1.75,
    pdata.we ? JSON.stringify(pdata.we.values) : 'missing');
  check('`we` 不参与默认值/覆盖值合并（覆盖表仍然为空，面板值仍是 project.json 默认值）',
    Object.keys(pdata.overrides || {}).length === 0 && byName.color0.value === '1 0 0',
    'overrides=' + JSON.stringify(pdata.overrides || {}));
  // issue #402：命名预设同样只读带出；键是主文件（index.html），按路径归一匹配。
  check('`wePresets`：只读带出 WE 里这张壁纸保存的命名预设（键=主文件、按路径归一匹配）',
    Boolean(pdata.wePresets) && pdata.wePresets.ok === true
    && Array.isArray(pdata.wePresets.presets) && pdata.wePresets.presets.length === 1
    && pdata.wePresets.presets[0].name === '夜读'
    && pdata.wePresets.presets[0].properties.color0 === '0 0 1',
    pdata.wePresets ? JSON.stringify(pdata.wePresets) : 'missing');
  check('slider 带 min/max/step/precision',
    byName.size && byName.size.min === 0 && byName.size.max === 2 && byName.size.step === 0.05 && byName.size.precision === 2);
  check('combo 选项保留声明类型（数字 / 字符串混用）',
    byName.mode && byName.mode.options[0].value === 1 && byName.mode.options[1].value === '2',
    byName.mode ? JSON.stringify(byName.mode.options.map((o) => o.value)) : 'missing');
  check('文案逐键本地化回退 zh-chs',
    byName.size && byName.size.text === '尺寸' && byName.tip && byName.tip.text === '分节标题',
    byName.size ? byName.size.text : 'missing');
  check('text 类型是静态说明（无值）', byName.tip && byName.tip.value === null);
  check('condition 只随定义带出（面板按当前值求值）', byName.extra && byName.extra.condition === 'fpslock.value == true');

  // 覆盖值 → 种子：PUT 设置后，同一份 HTML 应当带上被改过的值
  const entryPath = '/wallpaper-engine/scene-files/' + token + '/index.html';
  const putRes = fakeRes();
  await settingsRoute.handler(fakeReqBody('/wallpaper-engine/settings', 'PUT', {
    userProps: { [token]: { color0: '0 1 0', size: 1.25 } },
  }), putRes);
  await waitRes(putRes);   // 「响应即已持久化」：等应答再读种子
  check('设置接受 userProps 覆盖值（白名单）', putRes.__state.status === 200, 'status=' + putRes.__state.status);
  const html2 = (await runHandler(filesRoute, entryPath)).__state.body.toString('utf8');
  check('覆盖值并进 HTML 种子（host 侧合并，网页壁纸不闪默认值）',
    html2.includes('__weSeedProps') && html2.includes('0 1 0') && html2.includes('1.25'),
    'seed=' + html2.includes('__weSeedProps'));
  // issue #341：`editable:false` 改 hidden 后，值必须照常下发（WE 语义=面板隐藏但仍生效）。
  check('hidden 项的值也进种子（面板隐藏 ≠ 不下发）',
    html2.includes('"internal":{"value":1}'),
    'seed has internal=' + html2.includes('"internal"'));
  const pdata2 = JSON.parse((await runHandler(propsRoute, `/wallpaper-engine/props/${encodeURIComponent(token)}`)).__state.body.toString('utf8'));
  const byName2 = Object.fromEntries((pdata2.props || []).map((p) => [p.name, p]));
  check('覆盖值在面板数据里标记为 overridden',
    byName2.color0 && byName2.color0.overridden === true && byName2.color0.value === '0 1 0');
  // 还原（同一份临时 config 后续断言还用它）
  const putBack = fakeRes();
  await settingsRoute.handler(fakeReqBody('/wallpaper-engine/settings', 'PUT', { userProps: {} }), putBack);
  await waitRes(putBack);
  const html3 = (await runHandler(filesRoute, entryPath)).__state.body.toString('utf8');
  check('清空覆盖值后种子回到默认（1 0 0）',
    html3.includes('1 0 0') && !html3.includes('0 1 0'));
}

// ── Level C2: custom storage (uploads) — WE project directories ─────────────
// The reported bug: pointing 存储位置 at a WallpaperEM-style downloads folder
// found none of its scene wallpapers (the old scanner only matched `up-*.ext`
// single files). The fixture (created before import) holds one WE project dir
// plus one legacy single-file upload.
console.log('Level C2 — custom storage scan (WE project dirs under uploads)');
{
  const sceneFrameRoute = routes.find((r) => r.path === '/wallpaper-engine/scene-frame');
  const res = await runHandler(invRoute, '/wallpaper-engine/inventory', FENCE_HEADERS);
  const body = JSON.parse(res.__state.body.toString('utf8'));
  const dirScene = (body.wallpapers || []).find((w) => w.id === 'up-dir-my-scene-1') || null;
  check('uploads WE project dir listed as scene', Boolean(dirScene), dirScene ? dirScene.type : 'not found');
  check('custom-storage scene takes its project.json title',
    Boolean(dirScene && dirScene.title === 'Custom Dir Scene'), dirScene ? dirScene.title : '-');
  check('custom-storage scene marked sceneLive + sceneLiveSrc',
    Boolean(dirScene && dirScene.sceneLive === true && dirScene.sceneLiveSrc),
    dirScene ? 'src len=' + String(dirScene.sceneLiveSrc || '').length : '-');
  // 回归：目录形态的上传必须把作者配色带进 inventory（见夹具里 schemecolor 的注释）。
  // 值走的是与 Steam 扫描同一条 schemeToCss（0–1 浮点三元组 → rgb()）。
  check('custom-storage scene carries the author scheme color (regression)',
    Boolean(dirScene && dirScene.schemeColor === 'rgb(29, 56, 84)'),
    dirScene ? String(dirScene.schemeColor) : '-');
  check('custom-storage scene has frameUrl + preview',
    Boolean(dirScene && dirScene.frameUrl && dirScene.preview),
    dirScene ? 'frameUrl=' + Boolean(dirScene.frameUrl) + ' preview=' + Boolean(dirScene.preview) : '-');
  const fileUp = (body.wallpapers || []).find((w) => w.id === 'up-fixture-image') || null;
  check('single-file upload still scanned alongside',
    Boolean(fileUp && fileUp.type === 'image' && fileUp.playable === true),
    fileUp ? fileUp.type + ' playable=' + fileUp.playable : 'not found');

  if (dirScene && dirScene.sceneLiveSrc) {
    const pkgRes = await runHandler(filesRoute, `/wallpaper-engine/scene-files/${dirScene.sceneLiveSrc}/scene.pkg`);
    check('custom-storage scene.pkg served via /scene-files',
      pkgRes.__state.status === 200 && pkgRes.__state.body.length > 1000,
      'status=' + pkgRes.__state.status + ' ' + pkgRes.__state.body.length + 'B');
  }
  if (dirScene && dirScene.frameUrl && sceneFrameRoute) {
    const frameRes = await runHandler(sceneFrameRoute, dirScene.frameUrl);
    // P2-12 之后 `/scene-frame` 只剩「实时抓帧 → 自定义画面 → 空」三级：这个 fixture 既没被
    // 抓过帧、也没导入自定义画面 ⇒ 必须是**诚实的空态**（404），而不是"替作者猜一张图"
    //（旧语义会在这里 CPU 解包一张静态帧并回 200）。
    check('custom-storage scene frame：无抓帧且无自定义画面 ⇒ 404 空态（不猜图）',
      frameRes.__state.status === 404,
      'status=' + frameRes.__state.status + ' ' + frameRes.__state.body.length + 'B');
  }
}

// ── Level D: client source contract ─────────────────────────────────────────
console.log('Level D — client source wiring (src/client.js + 抽出的模块)');
// 客户端源码分三块：主包逻辑（src/client.js）、7 个主包样式域模块（组装点 src/styles.js；玻璃 CSS 在
// packages/glass/src/glass-css.js）、实时渲染管线（src/live-layer.js）。Level D 的判据里既有 JS 结构断言、也有样式规则断言、
// 还有"跨文件的接线"断言（如"面板调用 + 被调函数里的门禁"）—— 所以三个来源都读出来，
// **各自用在对应的判据上**（不图省事拼成一个字符串：那样一个文件的文本就能满足另一个文件的
// 结构断言，判据会失去牙）。
const src = clientText();
// 快捷播放面板源码（类型筛选等面板本地行为的断言读它）。
// ⚠️ 这里**在定义点**统一剥掉文件末尾的 `export { … }`：本文件有两处把它喂给 `new Function`
// （模块级自由变量形态复现台），而 `new Function` 不是模块环境 ⇒ 不剥就是语法错误。
// 同一手法见 `test/verify-client.mjs` 的 effects 段；构建期内联时也是这么剥的。
const qpSrc = stripExportBlocks(readFileSync(join(root, 'src', 'ui', 'quick-panel.js'), 'utf8'));
check('前置：qpSrc 已剥掉 `export { … }`（两处 new Function 依赖这条）',
  !/^\s*export\b/m.test(qpSrc), '残留 export ⇒ new Function 会当场语法错误');
// 同上，但**剥掉注释**：面板那条下钻的判据要找"最后一个 renderUserPropsPanel() 调用点"，
// 而文件头的散文里也写着这个名字（首个匹配落在注释里 ⇒ 判据恒真）。剥注释的共享实现见
// `test/tools/js-text.mjs`（本仓纪律：字符串感知的剥注释，不用朴素块注释正则）。
const qpCode = stripComments(qpSrc);
// 刀3：样式族已拆成 8 个域模块 + 组装点 ⇒ 取整族源码文本（构建序拼接）；判据不变。
const stylesSrc = styleText();
const liveSrc = liveText();
// 媒体预备族（S5 起根 + 3 个同族模块；按 INLINE_MODULES 构建序拼接）
const prepSrc = ['src/media-prep/prepare.js', 'src/media-prep/probe.js', 'src/media-prep/budget.js', 'src/media-prep.js']
  .map((rel) => readFileSync(join(root, rel), 'utf8')).join('\n');
// 刀4：panel-tabs 已按域拆成 5 个兄弟模块 + 组装点 ⇒ 判"页签族的渲染/接缝"一律扫**并集**。
const tabsSrc = panelText();
// P-C：外观页签第六节「全局字体」的渲染器随字体包搬出页签族（packages/fonts/src/appearance-font-section.js）
// ⇒ 判"该节画什么 / 有没有 surface 门 / 有没有 ↺ / 解构了哪些 ctx 字段"的判据必须读
//    **页签族 + 包内那一节**的并集 —— 它们判的是行为口径，不是文件住处。
const fontSectionSrc = readFileSync(join(root, 'packages', 'fonts', 'src', 'appearance-font-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const tabsSrcWithFontSection = tabsSrc + '\n;\n' + fontSectionSrc;
// P-D S3a/S3b/S3c：「壁纸库」页签四节（当前壁纸 / 切换过场 / 自动轮播 / 自定义壁纸）的渲染器
// 全部随壁纸子包搬出（packages/media-bridge/src/wallpaper-*-section.js）⇒ 同一条口径：判"该节
// 画什么 / 解构了哪些 ctx 字段"的判据读 **页签族 + 包内四节** 的并集（运行时本来就在同一
// 作用域；文件住处变了，判据的取文来源跟着变，强度不变）。
const wallpaperCurrentSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-current-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const wallpaperTransitionSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-transition-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const wallpaperRotationSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-rotation-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const wallpaperUploadsSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-uploads-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const wallpaperSectionsSrc = wallpaperCurrentSrc + '\n;\n' + wallpaperTransitionSrc + '\n;\n' + wallpaperRotationSrc + '\n;\n' + wallpaperUploadsSrc;
// 判「壁纸库页签里的节」的内容判据一律读这个并集（页签族 + 包内四节）：移动文件不该让
// 判据看不到被搬走的节（S3a 起同一条纪律）。
const tabsSrcAll = tabsSrc + '\n;\n' + wallpaperSectionsSrc;
// P-D S3d：「播放」页签的倍速/帧率上限与适配/翻转两节也随壁纸子包搬出（playback-rate-section.js /
// wallpaper-fit-section.js）⇒ 表面门 / 文本锚的取文来源同样扩成「页签族 + 包内两节」（强度不变）。
const playbackRateSectionSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'playback-rate-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const wallpaperFitSectionSrc = readFileSync(join(root, 'packages', 'media-bridge', 'src', 'wallpaper-fit-section.js'), 'utf8')
  .replace(/\r\n/g, '\n');
const playbackSectionsSrc = playbackRateSectionSrc + '\n;\n' + wallpaperFitSectionSrc;
const effectsSrcAll = tabsSrc + '\n;\n' + playbackSectionsSrc;
// 组装点自身：只喂给"8 个 render*Tab 声明在 src/panel-tabs.js"那条不变量（族并集会让它变弱）。
const tabsHubSrc = readFileSync(join(root, 'src', 'panel-tabs.js'), 'utf8');
// `fnBody` 的实现在 `test/tools/assert-harness.mjs`（`fnNameBody`，取首个 `\n}`；
// 与 `verify-client.mjs` 共用一份 —— 朴素截断是有意的契约，见该文件头）。
// resolveWallpaperFadeBg 自 P1-7 后半起住在 src/effects.js —— 断言改读该模块
// （函数体判据本身不变；同时钉住它**不在** src/client.js，防两边各留一份）。
const effectsSrc = readFileSync(join(root, 'src', 'effects.js'), 'utf8');
const fadeBgBody = fnBody(effectsSrc, 'resolveWallpaperFadeBg');
check('效果应用层已抽成独立模块并被内联',
  // 签名带可选 opts（拖动档 live，见 applyEffects 的文件头说明）⇒ 这里只认前缀。
  effectsSrc.includes('function applyEffects(') && effectsSrc.includes('function clearEffects()')
    && readFileSync(join(root, 'lib', 'client.js'), 'utf8').includes('function applyEffects(')
    && !src.includes('function applyEffects('));
// live 激活态（`selection.sceneLiveActive`）的判据共用一份"判据实现 + 归一化函数体"：
// 断言与它下面的负对照必须**跑同一个函数**，否则负对照证明不了断言有牙（本仓纪律）。
// ⚠️ 两处与既有 `fnBody` 不同的取舍，都是有具体原因踩出来的：
//   1) 归一化：源码是 CRLF，跨行字面量若写 `\n` 就会与 `\r\n` 错开 ⇒ 判据恒假。
//   2) `fnBody` 只切到**首个** `\n}` —— 对本文件常见的"函数头先来一行早退"
//      （`startLiveWatch` 开头就是 `if (!frame.isConnected) { … return; }`）会被截在
//      早退块上，函数主体根本不在切片里，判据恒假。所以这里用配平大括号取整段函数体，
//      并显式跳过字符串/模板串/行注释/块注释里的花括号（`'${…}'`、`"{"` 否则会算错深度）。
const liveFlagChecks = (() => {
  // 下面两个取法现在都由共享工具提供（`test/tools/assert-harness.mjs`）：CRLF 归一 +
  // 配平大括号取整段函数体（跳过字符串/模板串/注释里的花括号）。原来内联在这里的那份实现
  // 与本文件外（`verify-client.mjs`）的同类扫描是两份会各自漂的判据面，已合并成一份。
  const norm = normCrlf;
  const balancedBody = braceBody;
  // "模块顶层代码"提取器：把字符串/模板串/注释整段挖空，再把**函数体内部**（`function`
  // 关键字与块体箭头 `=> { }` 两种形态，本文件没有 class/方法简写）一并挖空 —— 留下的就是
  // "模块求值时就会跑"的那几行。判据用它回答「这条副作用是不是挂在模块作用域」。
  // ⚠️ 只挖**函数体**，不挖普通块：模块级的 `try { … } catch {}` / `if (…) { … }` 里的
  // 代码照样在模块求值时执行（历史上那三段模块级副作用正是包在顶层 `try{}catch{}` 里的，
  // 只按花括号配平深度会**漏判**，负对照就是钉这一点的）。
  const topLevelText = (source) => {
    const s = norm(source);
    let out = '', code = '', fnDepth = 0, mode = null;
    const stack = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i], n = s[i + 1];
      if (mode === 'line') { if (c === '\n') { mode = null; if (fnDepth === 0) out += '\n'; } continue; }
      if (mode === 'block') { if (c === '*' && n === '/') { mode = null; i++; } continue; }
      if (mode === 'single' || mode === 'double' || mode === 'tpl') {
        const close = mode === 'single' ? "'" : (mode === 'double' ? '"' : '`');
        if (c === '\\') { i++; continue; }
        if (c === close) mode = null;
        continue;
      }
      if (c === '/' && n === '/') { mode = 'line'; i++; continue; }
      if (c === '/' && n === '*') { mode = 'block'; i++; continue; }
      if (c === "'") { mode = 'single'; code = (code + ' ').slice(-300); continue; }
      if (c === '"') { mode = 'double'; code = (code + ' ').slice(-300); continue; }
      if (c === '`') { mode = 'tpl'; code = (code + ' ').slice(-300); continue; }
      if (c === '{') {
        const isFn = /(?:function\b[^{};]*|=>)\s*$/.test(code);
        stack.push(isFn);
        if (isFn) fnDepth++;
        code = (code + '{').slice(-300);
        continue;
      }
      if (c === '}') {
        if (stack.pop() === true) fnDepth--;
        code = (code + '}').slice(-300);
        continue;
      }
      code = (code + c).slice(-300);
      if (fnDepth === 0) out += c;
    }
    return out;
  };
  const prepBody = () => balancedBody(prepSrc, 'applySelection');
  const tickBody = () => balancedBody(liveSrc, 'startLiveWatch');
  const syncBody = () => balancedBody(liveSrc, 'syncLayers');
  // 模块顶层的"副作用调用"计数（只数这三个：它们是**加载即生效**的那一类；`createElement`
  // 之类留在顶层也无害，且判据的正则放宽会踩到 `topLevelText` 对解构参数/表达式体箭头的
  // 已知盲区，见文件内注释）。
  const trioCalls = (text) => (topLevelText(text).match(/\b(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length;
  // 全 `src/**/*.js` 普查：本轮把同类第二处（`src/client.js` 的轮换恢复监听）也搬进 fiber 后，
  // 判据覆盖整棵树 —— 任何模块顶层的定时器/监听器都判红，而不是只钉 live-layer 一个文件。
  // 返回违规清单（空数组 = 干净），失败时能直接点名文件。
  const srcTreeOffenders = () => {
    const out = [];
    const walk = (dir) => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, ent.name);
        if (ent.isDirectory()) { walk(full); continue; }
        if (!ent.name.endsWith('.js')) continue;
        const n = trioCalls(readFileSync(full, 'utf8'));
        if (n > 0) out.push(full.slice(root.length + 1).replace(/\\/g, '/') + '×' + n);
      }
    };
    walk(join(root, 'src'));
    return out;
  };
  return {
    prepBody,
    tickBody,
    syncBody,
    // ① 同 id 重申不得清标志。判据只看**正常路径**（两道早退守卫之后的那一段）：
    // 两个 early-return 分支（id 为空 / 被过滤或条目消失）里的 `sceneLiveActive = false`
    // 是**正确**的清理 —— 那种情况下后面不会再同步任何层，清是对的；issue 归因的
    // `:10009` 就是正常路径那一行。所以：
    //   · 正常路径的 live 清零必须写成 `if (idChanged) …`；
    //   · 比较中间量 `idChanged` 必须在 `selection.id` 赋值**之前**声明；
    //   · 正常路径里**不得**再出现裸清零（旧写法正是此处一句裸赋值）。
    clearsOnlyOnIdChange: (body) => {
      const decl = body.indexOf('const idChanged = selection.id !== (id || "")');
      const assign = body.indexOf('selection.id = id || ""');
      const normal = body.slice(body.indexOf('if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes))'));
      const props = normal.indexOf('selection.propsUrl =');
      const live = normal.indexOf('selection.sceneLiveActive = false;');
      const indented = /(^|\n)[ \t]+selection\.sceneLiveActive = false;/.test(normal);
      return decl >= 0 && assign > decl && props >= 0 && live > props
        && indented && /if \(idChanged\) selection\.sceneLiveActive = false;/.test(normal);
    },
    prepDiagnostic: () => {
      const body = prepBody();
      const normal = body.slice(body.indexOf('if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes))'));
      return 'decl@' + body.indexOf('const idChanged = selection.id !== (id || "")')
        + ' assign@' + body.indexOf('selection.id = id || ""')
        + ' normalBody=' + normal.length
        + ' bareIndentedClear=' + /(^|\n)[ \t]+selection\.sceneLiveActive = false;/.test(normal)
        + ' guardedClear=' + /if \(idChanged\) selection\.sceneLiveActive = false;/.test(normal);
    },
    // ② 领养路径补挂：一整条**连续语句**必须同时含新 watch 校验、去延迟校验、
    // 「真的在播」与同源就绪判据，然后才置真 —— 允许换行/缩进，但必须是同一段。
    // 只断言"文件里出现过这些名字"是没有牙的（它们各自在别处也出现）。
    adoptRearms: (body) => /if \(!selection\.sceneLiveActive && watchHere && watchHere\.frame === liveFrame\s*\n\s*&& liveFrame\.isConnected && !liveFrameDeferred\(liveFrame\)[\s\S]{0,200}?&& liveHeartbeatReady\(liveFrame, liveStats\(liveFrame\), liveStateOf\(liveFrame\), selection\.type === "web"\)\) \{\s*\n\s*selection\.sceneLiveActive = true;/.test(body),
    // ③ 自愈必须挂在 `responsive` 上（真的在出帧才自愈），不能挂原来那个分支条件
    //（含 `|| !isEffectivelyPlaying()`，暂停期也走它，而暂停中的场景页 fps=0 ⇒
    // `alive` 恒为假 ⇒ 自愈失能），也不能写成"无条件置真"（暂停期会把**故意暂停**
    // 的渲染页标成 active，指针注入与媒体桥白热）。置真条件本身还必须带
    // `isEffectivelyPlaying()`：**网页**壁纸的 `alive` 只问 iframe 加载与否
    //（`iframeLoaded`），暂停期照样为真 —— 暂停语义只能由这一条补上（场景暂停期
    // `alive` 本就为假，此条对场景零影响）。置真之后只报一次诊断。
    // P3-5：这一条与领养补挂（②）共用**同一个类型判据**（`liveHeartbeatReady`），
    // 于是顺手钉住"唯一来源"——函数体只能有一份、两个调用点都必须过它。
    tickHeals: (body) => body.includes('if (responsive) {')
      && !/if \(responsive \|\|/.test(body)
      && /if \(alive && isEffectivelyPlaying\(\) && liveHeartbeatReady\((?:frame|cur), stats, wstate\) && !selection\.sceneLiveActive\) \{\s*\n\s*selection\.sceneLiveActive = true;/.test(body)
      && /if \(!watch\.rearmed\) \{\s*\n\s*watch\.rearmed = true;/.test(body)
      && body.includes('liveLog("live-rearm"'),
    // ④ P3-5 唯一来源：类型判据只有一份函数体（`function liveHeartbeatAlive(...)`），
    // 别名 `liveHeartbeatReady` 指向它，两个看护点（心跳自愈 / 领养补挂）都必须过它。
    // 若谁日后把条件内联回去（两只眼睛各写各的），这里立刻判红 —— 那正是这条缝的复发形态。
    // 计数取 2 调用点（心跳自愈 + 领养补挂）；本判据要喂**全文件**源码（`liveSrc`），
    // 只喂 `tickBody()` 会把领养那处漏在窗口外、等于半个判据。
    heartbeatSingle: (body) => (body.match(/function liveHeartbeatAlive\s*\(/g) || []).length === 1
      && /const liveHeartbeatReady = liveHeartbeatAlive;/.test(body)
      && (body.match(/liveHeartbeatReady\(/g) || []).length === 2
      && !/function\s+liveHeartbeatReady/.test(body),
    // `src/live-layer.js` 的 `export { … }` 块里**只许出现本文件真的声明过的名字**。
    // 背景（本轮顺手发现的既存缺陷）：`retireFadingLayer` / `nudgeWallpaperRepaint` 两个名字
    // 其实住在 `src/wallpaper/layer-core.js`，却被抄进了这张导出表 —— 内联构建把整块 `export` 剥掉、
    // 又把两个文件并进同一个作用域，所以调用点照样解析、`lib/client.js` 一切正常；
    // 但"导出自己没声明的名字"在任何**真** ESM 语境下都是链接期错误
    // （`node --check src/live-layer.js` 报 `Export 'nudgeWallpaperRepaint' is not defined in module`）。
    exportListHonest: (body) => {
      const block = body.match(/export\s*\{([\s\S]*?)\};/);
      if (!block) return false;
      // 注释先剥掉再按逗号切 —— 否则块内一行 `// …` 注释会把后面的名字连成一块，
      // 拼进 `new RegExp` 就是一条非法正则（写这条判据时踩过）。
      return block[1].replace(/\/\/[^\n]*/g, ' ').split(',').map((s) => s.trim()).filter(Boolean)
        .map((s) => s.split(/\s+as\s+/)[0].trim())
        .filter((n) => /^[A-Za-z_$][\w$]*$/.test(n))
        .filter((n) => !(new RegExp('(^|\\s)(?:function|async\\s+function|const|let|var|class)\\s+' + n + '\\b')).test(body))
        .length === 0;
    },
    // 模块作用域静默（本轮修的契约违规；现场与原文见 `src/live-layer.js` 的
    // `installLiveDiagnostics` 与 `src/client.js` 的 `installRotationResumeListeners` 注释）：
    // `addEventListener` / `setInterval` / `setTimeout` **不许出现在模块顶层** —— 宿主每次
    // revision 变化都会 `tearDownEntryFiber` 后用新模块体重跑一遍，模块级副作用不挂 fiber ⇒
    // 旧实例的定时器/监听器永不释放（实测同一 document 214 个页 id、一次真实的 window blur
    // 被 117 份实例各记一条）。它们必须住在随 `ctx.effect` 注册/注销的安装器里。这条判据
    // 既对单个源文件用（`moduleScopeQuiet`），也由 `srcTreeOffenders` 铺满 `src/**/*.js`：
    // 现场是**两处同型泄漏**（live-layer 的诊断 + client.js 的轮换恢复监听），只钉一个文件
    // 就会漏掉另一处。历史形态与"已搬进函数"的形态在负对照里各喂一遍（两处各喂）。
    moduleScopeQuiet: (body) => trioCalls(body) === 0,
    // 全树普查的结果（`src/**/*.js`），供主判据用。
    srcTreeOffenders,
    // 安装器必须真的接进 `apply` 的 `ctx.effect`。否则"搬进函数"只是换个地方永不注销：
    // 没人调用它 ⇒ 连一条留痕都没有、`bootRestore` 也不再被交互翻假，那比模块级更糟。
    // 只认这一种接线形态（一条 `ctx.effect` 一个安装器）；三个安装器缺一不可 ——
    // 漏掉 `installRotationResumeListeners` 会让"隐藏期轮换推迟到可见时补做"永远不触发
    // （隐藏过再回来就不轮换了），漏掉前两个会让诊断留痕与「重启恢复」整段失效。
    installersWired: (clientSrc) => /ctx\.effect\(\(\) => installLiveDiagnostics\(\) \|\| undefined\)/.test(clientSrc)
      && /ctx\.effect\(\(\) => installLiveBootRestore\(\) \|\| undefined\)/.test(clientSrc)
      && /ctx\.effect\(\(\) => installRotationResumeListeners\(\) \|\| undefined\)/.test(clientSrc),
    topLevelText,
    installerBody: () => balancedBody(liveSrc, 'installLiveDiagnostics'),
  };
})();
const clientChecks = [
  // live 优先与 sceneVideo 让位都发生在 **buildMedia** 里（已抽到 media-prep.js）。
  ['live is the top priority for scenes and web', /const isLive = \(sel\.type === "scene" \|\| sel\.type === "web"\) && liveRenderEnabled\(sel\)/.test(prepSrc)],
  ['sceneVideo yields to live', /Boolean\(sel\.sceneVideo\) && !isLive/.test(prepSrc)],
  ['web wallpapers force the strict sandbox', /webSandbox=strict/.test(liveSrc)],
  ['heartbeat watchdog exists', /function startLiveWatch/.test(liveSrc) && /LIVE_FIRST_FRAME_MS/.test(liveSrc)],
  // P4-15：这条接线从 panel-tabs.js 挪进了 client.js 的 `onToggleSceneLive`（渲染器只调处理器）。
  // 两端都钉：处理器真的清了失败记忆，且面板确实引用那个处理器。
  ['failure memory persists', /function onToggleSceneLive\(next\)[\s\S]*?setSetting\("sceneLiveFailures", \{\}\)/.test(src)
    && /function liveFail/.test(liveSrc) && /onToggleSceneLive/.test(tabsSrc)],
  ['audio mux honours live', /!selLike\.sceneLiveActive/.test(src)],
  ['syncLayers key carries live state', /"live\\u0000" \+ \(selection\.sceneLiveSrc \|\| selection\.webLiveSrc\)/.test(liveSrc)],
  // sceneVideo 只在**非 live** 形态下进 key：live 生效时 buildMedia 已把 isSceneVideo
  // 短路，把 sceneVideo 算进 key 会让「sceneVideo 诚实化的时序补拉」
  //（scheduleSceneVideoResync 落地时 sceneVideo 由 null 变 URL）在 live 播放中
  // 冷启动一次渲染页 —— 无意义重建，用户会看到画面重新加载。
  ['sceneVideo stays out of the layer key while live renders',
    /\(layerLive \? "" : \(selection\.sceneVideo \|\| ""\)\)/.test(liveSrc)],
  // 同 id 的 revalidate 不得拆掉待挂载的预热页。`loadInventory() → revalidateSelection() →
  // applySelection(selection.id)` 传进来的就是当前选中项，而那份 pending 正是**本次要用的**
  // 那一个；无条件 `cancelLiveMount("selection")` 会把它清成 `about:blank` 并且此后没有任何人
  // 恢复（`liveMountPending` 已空、看护器只在挂载成功路径上武装）⇒ 图层永久停在垫底图。
  // 判据钉**机制**：那记取消必须被"新旧 id 不等"包住，且比较必须发生在 `selection.id` 赋值
  // **之前**（赋值之后两边永远相等，守卫会失效）。
  // ⚠️ 这是一次**时序竞态**（`SCENE_VIDEO_RESYNC_MS` 与 `liveBootDelay` 撞在同一时刻、主线程被
  // pkg 解码占住时预热页先输），源码与合成 DOM 判据看不见它 —— 这条只钉住结构不退回，
  // 运行期的复现证据是诊断里的 `boot-mount-cancel reason=selection` + `beat · liveOn=0 watch=-`。
  ['a same-id revalidate does not tear down the pending live mount',
    (() => {
      const body = fnBody(prepSrc, 'applySelection');
      // 判据钉「新旧 id 不等」这个**中间量**，而不是它的内联写法：同一个 `idChanged`
      // 还守卫着下面的 `sceneLiveActive` 清理（见下一条），两处必须共用一次比较
      // —— 各写各的迟早会漂移。声明必须在 `selection.id` 赋值**之前**（赋值之后
      // 两边永远相等，守卫会失效）。
      const guard = body.indexOf('const idChanged = selection.id !== (id || "")');
      const use = body.indexOf('if (idChanged) cancelLiveMount("selection")');
      const assign = body.indexOf('selection.id = id || ""');
      const bare = body.includes('\n    cancelLiveMount("selection")');
      return guard >= 0 && use > guard && assign > guard && !bare;
    })(),
    (() => {
      const body = fnBody(prepSrc, 'applySelection');
      return 'guard=' + body.indexOf('const idChanged = selection.id !== (id || "")')
        + ' use=' + body.indexOf('if (idChanged) cancelLiveMount("selection")')
        + ' assign=' + body.indexOf('selection.id = id || ""')
        + ' bareCall=' + body.includes('\n    cancelLiveMount("selection")');
    })()],
  // **实测**症状：切换会话（或设置里对**同一张**壁纸重新 apply 一次）之后壁纸照播，
  // 但不再响应鼠标 —— Scene 的指针视差 / 点击交互、Web 页里的指针效果全部静默失效，
  // 只有整页重载才恢复；因为画面照动，用户只会觉得「壁纸有时候坏了」。
  // 机制：`revalidateSelection()` / 设置页重选都会以**同一个 id** 再次进 `applySelection`，
  // 而这条清零点原来是无条件的。同 id 时层键（`wantKey`，不含版本/时间戳）一字不差
  // ⇒ `syncLayers` 走 `adopt-live` 领养分支：渲染页不重载、首帧门也不会重走，于是
  // 标志永久停在 false，而消费点**全是提前 return**（`livePointerFlush` /
  // `livePointerSample` 挡住指针注入、`startMediaSync` 的 1s 拍挡住音频频谱与
  // Now Playing），`we-live-on` 类与垫底图早就是终态所以画面看不出异常。
  // 清零点只保留「真的换图」；同 id 的**真**重建（live 开关 / fps 档 / 媒体源变化
  // ⇒ 键变化）由 `syncLayers` 的 `layer-rebuild` 分支 `stopLiveWatch()` 负责清。
  ['the live-active flag is only cleared when the selection id really changes',
    liveFlagChecks.clearsOnlyOnIdChange(liveFlagChecks.prepBody()),
    liveFlagChecks.prepDiagnostic()],
  // 领养那一跳立刻补挂（不等心跳）：同 id 重新 apply 时 `syncLayers` 不重建层，
  // 但标志可能已被清 —— 这里按**与心跳自愈逐字同源**的就绪判据（`liveHeartbeatReady`，
  // 类型分型住在 `liveHeartbeatAlive`）把语义补回来，否则指针注入与媒体桥要等到下一拍
  //（≤1s）才恢复，且若 `responsive` 恰好为假就永远不恢复。
  // P3-5 修正：原先这里用 `liveFrameReady`，它对**网页**要求 `getState` 可读 ⇒ 可达到底
  // 但还没 load 完的窗口恒 false，而心跳那边早在认这帧 —— 两只眼睛答案不同，缝就出在
  // 那里。合成一处后两边对同一帧答案逐字相同。
  // 时序：本块在 `adopt-live` 分支的 `startLiveWatch` **之后** —— 新 watch 的
  // `firstFrame` 要等一秒后的首拍，所以这里以「这一拍就有帧」直接判定，不等那一拍。
  ['adopting the same live layer re-arms the active flag',
    liveFlagChecks.adoptRearms(liveFlagChecks.syncBody()),
    (() => {
      const body = liveFlagChecks.syncBody();
      return 'syncBody=' + body.length
        + ' guardChain=' + /if \(!selection\.sceneLiveActive && watchHere && watchHere\.frame === liveFrame/.test(body)
        + ' rearm@' + body.indexOf('selection.sceneLiveActive = true;');
    })()],
  // （推荐，兜底）心跳自愈：这个标志的语义就是「渲染页活着且应在播」，而它全文件的
  // **唯一**置真点是首帧门 —— 那扇门一辈子只走一次。把语义的**唯一权威**放回心跳这
  // 一层，任何现在或将来漏掉的清零点都会被下一拍纠回来。分支进 `responsive`、**不**挂
  // 原来的分支条件：分支条件含 `|| !isEffectivelyPlaying()`，暂停期也走它，而暂停中的
  // 场景页 fps=0 ⇒ `alive` 恒为假（挂分支条件则自愈失能）；但**置真本身**必须再带
  // `isEffectivelyPlaying()` —— 网页壁纸的 `alive` 只问 iframe 加载与否，暂停期也为真，
  // 不补这条就会在暂停期把**故意暂停**的网页渲染页标成 active（指针注入 / 媒体桥白热）。
  // 详见该处注释；负对照在下方合成源码上验证这条判据真的会红。
  ['the heartbeat self-heals the active flag while the frame is really alive',
    liveFlagChecks.tickHeals(liveFlagChecks.tickBody()),
    (() => {
      const body = liveFlagChecks.tickBody();
      return 'tickBody=' + body.length
        + ' heal@' + body.indexOf('if (alive && isEffectivelyPlaying() && liveHeartbeatReady(')
        + ' rearmed@' + body.indexOf('if (!watch.rearmed)')
        + ' responsiveBranch=' + body.includes('if (responsive) {');
    })()],
  // P3-5 唯一来源：类型判据只能有一份函数体，两个看护点（心跳自愈 / 领养补挂）都必须
  // 过别名 `liveHeartbeatReady`。若谁日后把条件内联回去（两只眼睛各写各的），这里立刻
  // 判红 —— 那正是这条缝的复发形态。
  ['both live guards share one aliveness predicate',
    liveFlagChecks.heartbeatSingle(liveSrc),
    (() => {
      return 'aliveBodies=' + (liveSrc.match(/function liveHeartbeatAlive\s*\(/g) || []).length
        + ' alias=' + liveSrc.includes('const liveHeartbeatReady = liveHeartbeatAlive;')
        + ' callSites=' + (liveSrc.match(/liveHeartbeatReady\(/g) || []).length;
    })()],
  // 导出表只列自己声明过的名字（见 `exportListHonest` 的注释）。历史形态
  // （把 `layer-core.js` 的 `retireFadingLayer` 抄进来）也在负对照里钉一遍。
  ['live-layer exports only names it declares',
    liveFlagChecks.exportListHonest(liveSrc),
    (() => {
      const block = liveSrc.match(/export\s*\{([\s\S]*?)\};/);
      const names = block ? block[1].split(',').map((s) => s.trim()).filter(Boolean).length : -1;
      return 'exportedNames=' + names;
    })()],
  // 诊断留痕的安装面（本轮修复）：`src/live-layer.js` 的**模块顶层**不许有定时器/监听器
  // 副作用，且安装器必须经 `apply` 的 `ctx.effect` 接线 —— 两条缺一不可（只有前者 ⇒ 留痕
  // 永不启动；只有后者 ⇒ 旧实例的定时器照旧留在页面里）。判据与负对照见 `moduleScopeQuiet`。
  ['live diagnostics install with the fiber, not at module scope',
    liveFlagChecks.moduleScopeQuiet(liveSrc),
    (() => {
      const top = liveFlagChecks.topLevelText(liveSrc);
      const hits = (top.match(/(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length;
      const body = liveFlagChecks.installerBody();
      return 'moduleScopeCalls=' + hits + ' installerBody=' + body.length
        + ' unregisters=' + (body.match(/removeEventListener\(/g) || []).length
        + ' clears=' + (body.match(/clear(?:Timeout|Interval)\(/g) || []).length;
    })()],
  ['the live-layer installers are wired into apply through ctx.effect',
    liveFlagChecks.installersWired(src),
    (() => 'installers@client=' + (src.match(/installLiveDiagnostics|installLiveBootRestore|installRotationResumeListeners/g) || []).length)()],
  // 同类第二处（`src/client.js` 的轮换恢复监听）搬进 fiber 之后的**全树**判据：`src/**/*.js`
  // 任何模块顶层的定时器/监听器都判红。这条把"只修一个文件"挡住 —— 现场正是两处同型泄漏。
  ['no src module registers timers or listeners at module scope',
    liveFlagChecks.srcTreeOffenders().length === 0,
    (() => { const off = liveFlagChecks.srcTreeOffenders(); return 'offenders=' + (off.length ? off.join(' ') : 'none'); })()],
  // 垫底静态帧是 iframe 的**下层**：只要 iframe 半透明（壁纸透明度一高），它就会以
  // a(1−a) 的强度透出来（实测「壁纸透明度高时显现静态帧」）。首帧点亮后必须整块退场，
  // 且必须**串行**——延迟到 iframe 淡入（1.8s）完成后再快收。若退回与 iframe 同步
  // 双淡出，两个半透明层互换会让黑底在中点漏出 ~25%（层底是原生纯黑/纯白），实测
  // 症状「切换完成后整屏呼吸式变暗后恢复」会复发。
  ['the static-frame underlay retires once the live frame is on',
    /:has\(\.we-live-iframe\.we-live-on\) \.we-live-poster\s*\{[^}]*opacity:\s*0/.test(stylesSrc)
    && /:has\(\.we-live-iframe\.we-live-on\) \.we-live-poster\s*\{[^}]*transition:\s*opacity\s+0\.3s\s+ease\s+1\.8s/.test(stylesSrc)],
  // 淡出底色必须是**原生外观**（纯黑/纯白），不能是主题面板色 —— 否则拉高「壁纸
  // 透明度」会露出一块与原生外观不符的主题色（用户实测反馈）。
  ['the wallpaper fade base is the native black/white, not the panel token',
    fadeBgBody.includes('--dsw-alias-bg-base')
    && /"#000000" : "#ffffff"/.test(fadeBgBody)
    && !fadeBgBody.includes('--dsw-alias-bg-layer-1')],
  // 画面来源选项的三条门禁：
  // - 「壁纸画面刷新」换的是 **CPU 静态帧**，实时画面在跑时它没有任何作用 → 只在
  //   live 未生效时渲染；
  // - 「实时帧」（GPU 抓帧：重新截 / 清除 / 微缩预览）与「自定义画面」**live 开着时
  //   同样显示** —— 那张静帧正是切换途中与 live 首帧前给用户看的画面，构图不对时
  //   必须能立刻重抓，而不是先关掉实时渲染；导入截图与 live 也互不干扰。
  ['CPU frame-variant row shows only while live is not effective',
    /\(isScene && sel\.sceneFrameUrl && !liveRenderEnabled\(sel\)\) \|\| \(isWeb && customExists\)/.test(tabsSrc)],
  ['live-frame (GPU capture) row is NOT gated on the live switch',
    /sceneWithFrame && \(gpuPinnedHere \|\| liveRenderEnabled\(sel\)\)/.test(tabsSrc)],
  ['custom-frame row is NOT gated on the live switch',
    /\(isScene \|\| isWeb\) && React\.createElement\("div", \{ className: "we-picker__ctl" \}/.test(tabsSrc)],
  // 「重新截」= force 重抓：必须走「先抓帧 + 内容门禁 → 成功后才清旧帧」的安全顺序，
  // 抓不到时不许把原来那张删掉（面板上给失败原因）。
  ['manual re-capture forces a fresh capture through the safe path',
    // 跨文件接线：面板（client.js）发起 force 重抓；"先抓帧 + 内容门禁 → 成功后才清旧帧"
    // 的安全顺序在被调的 scheduleLiveFrameBackfill 里（live-layer.js）。
    /scheduleLiveFrameBackfill\(live, \{ force: true \}\)/.test(src)
    && /const stale = force \|\| \(hasGpu && areaRef > 0/.test(liveSrc)],
  // 微缩预览必须指向层里正在用的那个 URL（同档位）+ 缓存破坏参数。
  ['frame preview points at the live layer URL',
    /function framePreviewSrc\(selLike\)[\s\S]{0,500}?frameUrlWithVariant\(selLike && selLike\.sceneFrameUrl, v\)[\s\S]{0,200}?we-prev=/.test(src)],
  ['pointer injection wired', /__wp\.pushPointer|wp\.pushPointer/.test(liveSrc) && /pointerLeave/.test(liveSrc)],
  ['fit mapping table present', /SCENE_LIVE_FIT = \{ cover: "cover"/.test(liveSrc)],
  // **实测**：渲染页 resume() 会 resetFrameMeter，心跳若每秒无条件调 resume 会永远读到
  // fps=0 → 15s 误降级。控制必须去重下发，且 tick 内先读统计再应用控制。
  ['controls are deduped before dispatch', /liveApplied\.playing !== playing/.test(liveSrc)],
  ['heartbeat reads stats before applying controls', /const stats = liveStats\((?:frame|cur)\);\s*\n\s*applyLiveControls\((?:frame|cur)\);/.test(liveSrc)],
  ['upload management list excludes project dirs', /isUploadedWallpaper\(w\) && !isDirWallpaper\(w\)/.test(src)],
  // 帧率取证（「限了 30 还卡」时唯一能分清「壁纸自身掉帧」与「整页掉帧」的手段）
  ['live fps probe reports ui / web / rnd to the diag channel',
    liveSrc.includes('function reportLiveFps') && liveSrc.includes('"live-fps"')
      && liveSrc.includes('function sampleUiFps') && liveSrc.includes('wstate.webFps')],
  // UI fps 探针**按需开窗**、不许常驻：诊断每 5 秒才一条，常驻 rAF 链会让 live
  // 期间主线程永不进入长 idle（旧实现每帧只做 `frames += 1`，且 takeUiFps 每拍清零、
  // 中间 4 拍的计数攒了又清）。判据针对**代码**：先剥注释。
  ['ui fps probe is windowed (no常驻 rAF) and stopped with the watch',
    !/function startUiFpsProbe/.test(stripComments(liveSrc))
      && !/function takeUiFps/.test(stripComments(liveSrc))
      && /function sampleUiFps/.test(stripComments(liveSrc))
      && /setTimeout\(uiFpsFinish,\s*UI_FPS_WINDOW_MS\)/.test(stripComments(liveSrc))
      && /stopUiFpsProbe\(\)/.test(liveSrc)
      // 采样窗收口后不许再重挂 rAF（否则等于换了个地方常驻）
      && /if \(uiFpsResolve\) uiFpsRaf = requestAnimationFrame\(tick\)/.test(stripComments(liveSrc))],
  // 网页壁纸的入口仍从 host 给的 webLiveSrc 出发（**绝对 URL 是本机主路径**，见 #419 块：
  // 远程页面才剥成相对路径）。
  ['web live src is derived from the host-provided webLiveSrc', liveSrc.includes('const webEntry = String(selLike.webLiveSrc || "")')
    && liveSrc.includes('/^https?:\\/\\//i.test(webEntry)')],
  // **实测**症状：「场景类壁纸正常几秒就失效」「网页也是」「失效以后是静态的」
  // 「只有扩展模式」「网页类是预览图」。成因是 extended 的「首帧后延迟 8000ms 换元」自救：
  // 换元后的新元素为防白闪被摘掉 `we-live-on`，层回落垫底图（场景=静态帧、网页=预览图），
  // 而渲染页照旧出声；日志上 first-frame-ok 后**正好 +8s** 出现 live-frame-rebuilt。
  // 该 workaround 的前提（启动期 iframe 永不上屏）已不成立 ⇒ 改成 **opt-in**。
  ['extended frame swap is opt-in (default off) — it is the "几秒后失效" 病因',
    /function useExtendedFrameSwap\(\)/.test(liveSrc)
    && /extendedFrameSwap = String\(rawFlag\)\.toLowerCase\(\) === "1";/.test(liveSrc)
    && /if \(desktopWindowMode\(\) === "extended" && !liveFrameRebuildTimer && useExtendedFrameSwap\(\)\) \{/.test(liveSrc)],
];
for (const [name, ok] of clientChecks) check(name, ok);

// ── #409 / #419：挂载前缀与远程端 web 入口 ──────────────────────────────────────
{
  // #419 主修：网页壁纸的 iframe src 必须经 webLiveSrcFor —— 宿主给的是**媒体源 loopback
  // 绝对 URL**，非本机客户端打它就是打自己（症状：先闪作者预览图、随后整块黑）。
  const webEntryOk = (s) => s.includes('const src = isWeb ? webLiveSrcFor(webEntry) : selLike.sceneLiveSrc')
    && s.includes('function webLiveSrcFor(')
    && s.includes('function remoteLoopbackPath(')
    && s.includes('if (remoteRel) return apiUrl(remoteRel);');
  check('#419 远程 web 入口：loopback 绝对 URL 剥成相对路径（经代理回主端口）', webEntryOk(liveSrc));
  check('#419 负对照：直接把绝对 webLiveSrc 当 iframe src（黑屏病因）会被判红',
    webEntryOk(liveSrc)
    && !webEntryOk(liveSrc.replace('const src = isWeb ? webLiveSrcFor(webEntry) : selLike.sceneLiveSrc',
      'const src = isWeb ? webEntry : selLike.sceneLiveSrc')));
  // #409：渲染页 iframe 自身也是站点根下的插件路由 ⇒ 必须带挂载前缀。
  check('#409 渲染页 iframe URL 经 apiUrl（带挂载前缀）',
    liveSrc.includes('return apiUrl("/wallpaper-engine/scene-live/index.html?type="'));
  // #250：原始画质档必须把引擎已支持的 resources / renderDpr 覆盖带进 URL，并进 wantKey
  //（不进 key ⇒ 切档不重建渲染页 ⇒ 开关看起来完全没反应，与 autoq 同一个坑）。
  const qualityOk = (s) => s.includes('&resources=native&renderDpr=')
    && s.includes('sceneRenderQuality === "native"')
    && s.includes('"rqN" + (selection.sceneRenderDpr')
    && s.includes('Math.min(device, cap)')
    && s.includes('[0.75, 1, 1.5].includes(capRaw)');
  check('#250 原始画质档：URL 带 resources=native + renderDpr，且进 wantKey',
    qualityOk(liveSrc));
  check('#250 负对照：把 URL 覆盖摘掉会被判红',
    qualityOk(liveSrc) && !qualityOk(liveSrc.replace('&resources=native&renderDpr=', '')));
  // #550：抗锯齿档（`sceneAntiAliasing`）→ 渲染页 URL 的 `aa=` → `createScene({quality})`。
  // 判据盯这几处**必须同时成立**的东西，少一处开关就会以某种方式静默失效：
  //   ① URL 只在**场景**、且只在非 off 时追加 `aa=`（off 是引擎默认 ⇒ 旧 URL 逐字节不变）；
  //   ② 切换档位走 __wp.setAntiAliasing 热更，**不能**进 wantKey 重载整包；新帧只读
  //      渲染页回报的 requested 初始化账本，避免把自动画质的初始状态钉成显式值；
  //   ③ 预热 / 探测用的 selection 副本也要带上它 —— 那些 iframe 会被**整节点领养**、
  //      不重载，漏拷就会「预热的按 off 跑、冷建的按用户档跑」。
  const aaUrlOk = (s) => s.includes('!isWeb && liveAntiAliasing(selLike) !== "off"')
    && s.includes('"&aa=" + liveAntiAliasing(selLike)')
    && s.includes('SCENE_ANTIALIASING_VALUES.includes(raw) ? raw : "off"');
  check('#550 抗锯齿：初始 URL 只对场景追加 aa=，未知值回落 off',
    aaUrlOk(liveSrc));
  check('#550 negative control: 把「非 off 才追加」的开关摘掉（无条件追加 aa=off）会被判红',
    !aaUrlOk(liveSrc.replace('!isWeb && liveAntiAliasing(selLike) !== "off"', '!isWeb')));
  const aaHotOk = (s) => s.includes('liveApplied.antiAliasing !== wantAntiAliasing')
    && s.includes('wp.setAntiAliasing(wantAntiAliasing)')
    && s.includes('const wantAntiAliasing = selection.type === "scene" ? liveAntiAliasing(selection) : "off"')
    && s.includes('typeof wp.getAntiAliasingStatus === "function"');
  check('#550 抗锯齿热更：走 __wp.setAntiAliasing，并读渲染页 requested 初始化去重账本',
    aaHotOk(liveSrc));
  check('#550 negative control: 把热更调用摘掉会被判红', !aaHotOk(liveSrc.replace('wp.setAntiAliasing(wantAntiAliasing);', '')));
  const wantKeyBody = liveSrc.slice(liveSrc.indexOf('function layerWantKey('), liveSrc.indexOf('function obtainLayerNode('));
  check('#550 抗锯齿档不进入 layerWantKey（否则热更前会先重载整包）',
    !/"aa:"\s*\+\s*liveAntiAliasing\(selection\)/.test(liveSrc)
      && wantKeyBody.length > 0 && !wantKeyBody.includes('liveAntiAliasing(selection)'));
  {
    const prepMain = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
    const prepStage = readFileSync(join(root, 'src', 'media-prep', 'prepare.js'), 'utf8');
    // 探测副本（media-prep 的 probeSel / prepare 的 liveSel）必须带同一格。
    const copiesOk = (text) => (text.match(/sceneAntiAliasing: selection\.sceneAntiAliasing/g) || []).length >= 1;
    check('#550 预热 / 探测的 selection 副本也带 sceneAntiAliasing（领养不重载，漏拷会按 off 跑）',
      copiesOk(prepMain) && copiesOk(prepStage));
    check('#550 negative control: 从副本里删掉这一格会被同一条判据判出',
      !copiesOk(prepMain.replace('sceneAntiAliasing: selection.sceneAntiAliasing,', '')));
  }
  // ── #615 评审：每壁纸 SceneScript 信任授权 → URL / wantKey / 预热副本 ───────────────────
  {
    const trustUrlOk = (s) => s.includes('!isWeb ? "&scriptTrust=" + liveScriptTrustOf(selLike) : ""');
    check('#615 SceneScript 信任档 → 初始 URL：对场景总是追加 scriptTrust（默认 trusted，可覆盖 off / isolated）',
      trustUrlOk(liveSrc));
    check('#615 negative control: 把「只对场景」的门摘掉（web 也追加）⇒ 判据判红',
      !trustUrlOk(liveSrc.replace('!isWeb ? "&scriptTrust="', 'true ? "&scriptTrust="')));
    check('#615 SceneScript 授权进 layerWantKey（切档重建渲染页；createScene 只建场读一次）',
      wantKeyBody.includes('liveScriptTrustOf(selection)') && wantKeyBody.includes('st:"'));
    const prepTrustMain = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
    const prepTrustStage = readFileSync(join(root, 'src', 'media-prep', 'prepare.js'), 'utf8');
    check('#615 预热 / 探测的 selection 副本也带 sceneScriptTrust（领养不重载，漏拷会落到引擎默认 off）',
      prepTrustMain.includes('sceneScriptTrust: selection.sceneScriptTrust')
        && prepTrustStage.includes('sceneScriptTrust: selection.sceneScriptTrust'));
    // 行为级：抠出 liveScriptTrustOf 纯函数喂不同 selLike / map（缺键 = trusted 是兼容优先默认）。
    const trustSrc = (liveSrc.match(/function liveScriptTrustOf\(selLike\) \{[\s\S]*?\n\}/) || [''])[0];
    const trustOf = trustSrc
      ? runInNewContext(trustSrc + '\n({ liveScriptTrustOf }).liveScriptTrustOf')
      : null;
    check('#615 每壁纸信任查找：缺键 / 别的 id / 未知值 / 非对象回落 trusted；本壁纸可显式 off / isolated',
      Boolean(trustOf)
        && trustOf({ id: 'w1' }) === 'trusted'
        && trustOf({ id: 'w1', sceneScriptTrust: { w2: 'off' } }) === 'trusted'
        && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'trusted' } }) === 'trusted'
        && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'isolated' } }) === 'isolated'
        && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'off' } }) === 'off'
        && trustOf({ id: 'w1', sceneScriptTrust: { w1: 'trusted-evil' } }) === 'trusted'
        && trustOf({ id: 'w1', sceneScriptTrust: 'trusted' }) === 'trusted'
        && trustOf(null) === 'trusted');
    // 处理器行为：选回 trusted 删键（回默认）；off / isolated 落映射（显式 off 不能被删成默认 trusted）。
    {
      const handlerSrc = readFileSync(join(root, 'src', 'client', 'handlers', 'settings-toggle-handlers.js'), 'utf8');
      const handlerFnSrc = (handlerSrc.match(/function onSceneScriptTrust\(v\) \{[\s\S]*?\n\}/) || [''])[0];
      const runHandler = (v) => {
        const selection = { id: 'w1', sceneScriptTrust: { w1: 'trusted', w2: 'isolated' } };
        const ctx = { selection, setSetting: (k, val) => { ctx.setting = [k, val]; }, syncLayers: () => {}, emit: () => {} };
        if (handlerFnSrc) runInNewContext(handlerFnSrc + '\nonSceneScriptTrust(' + JSON.stringify(v) + ');', ctx);
        return ctx;
      };
      const offRun = runHandler('off');
      const isoRun = runHandler('isolated');
      const trustRun = runHandler('trusted');
      const evilRun = runHandler('evil');
      check('#615 onSceneScriptTrust：off / isolated 存映射，“trusted” 删键回默认，其它壁纸保留，未知值忽略',
        Boolean(handlerFnSrc)
          && offRun.setting && offRun.setting[0] === 'sceneScriptTrust' && offRun.setting[1].w1 === 'off' && offRun.setting[1].w2 === 'isolated'
          && isoRun.setting && isoRun.setting[1].w1 === 'isolated'
          && trustRun.setting && !('w1' in trustRun.setting[1]) && trustRun.setting[1].w2 === 'isolated'
          && evilRun.setting === undefined);
    }
  }
  // #409：场景载荷基址的两支必须分开 —— 宿主媒体源的路由就在 BASE 下（**不带**挂载前缀），
  // 应用源回落是相对路径（**必须**带挂载前缀）。
  const sceneBase = (liveSrc.match(/function resolveSceneMediaBase\(\) \{[\s\S]{0,900}?\n\}/) || [''])[0];
  const sceneBaseOk = (s) => s.includes('hostSceneBase + SCENE_FILES_PATH')
    && s.includes('return apiUrl(SCENE_FILES_PATH);');
  check('#409 场景载荷基址：宿主源直拼路由、应用源回落走 apiUrl',
    sceneBaseOk(sceneBase), sceneBase.replace(/\s+/g, ' ').slice(0, 110));
  check('#409 负对照：应用源回落直拼 origin+路由（不带挂载前缀）会被判红',
    sceneBaseOk(sceneBase)
    && !sceneBaseOk(sceneBase.replace('return apiUrl(SCENE_FILES_PATH);',
      'return (typeof location !== "undefined" && location.origin ? location.origin : "") + SCENE_FILES_PATH;')));
  // #419 附带的两处降级（media-prep）：web 垫底图取原图、live 不可用时走静态图。
  const prep = readFileSync(new URL('../src/media-prep.js', import.meta.url), 'utf8');
  check('#419 降级：web 的 previewUrl 走 scenePreviewUrl（full=1 原图）',
    prep.includes('selection.previewUrl = (w.type === "scene" || w.type === "web")'));
  // #429 后续：web 且 live 不可用时不再落 isStill（那里的 <img src=sel.url> 会把入口 HTML
  // 当图片），改为走 buildLivePoster —— 档 4 自定义画面 / 档 0 实时帧→作者预览图。
  check('#419 降级：web 且 live 不可用时走 buildLivePoster（不再是裸 iframe / 入口 HTML 的 <img>）',
    prep.includes('if (sel.type === "web") return buildLivePoster(sel);')
      && !prep.includes('|| (sel.type === "web" && !isLive)'));
  const webStaysOnPoster = (src) => src.includes('if (sel.type === "web") return buildLivePoster(sel);')
    && !src.includes('sel.type === "web" && !isLive');
  check('#419 负对照：把 web 加回 isStill（哪怕 poster 行还在）⇒ 同一条判据为假',
    !webStaysOnPoster(prep.replace('const isStill =', 'const isStill = (sel.type === "web" && !isLive) ||')));

  // 行为级（结构判据看不出"远程才剥、本机不剥"）：把两个纯函数抠进 vm，各喂一遍环境。
  // 抽取面 = originIsRemoteHttp … webLiveSrcFor（到 liveRenderUrl 之前），不含 selection 读取。
  {
    const from = liveSrc.indexOf('function originIsRemoteHttp(origin) {');
    const to = liveSrc.indexOf('function liveRenderUrl(');
    const fns = from >= 0 && to > from ? liveSrc.slice(from, to) : '';
    const load = (pageOrigin, text) => runInNewContext(
      text + '\n({ webLiveSrcFor, remoteLoopbackPath });',
      { location: { origin: pageOrigin }, URL, apiUrl: (p) => '/MOUNT' + p });
    const LOOPBACK = 'http://127.0.0.1:52341/wallpaper-engine/scene-files/tok/index.html';
    const REMOTE_PAGE = 'http://10.0.0.5:8080';
    const ok = (() => {
      if (!fns) return false;
      const remote = load(REMOTE_PAGE, fns);
      const local = load('http://127.0.0.1:65415', fns);
      return remote.webLiveSrcFor(LOOPBACK) === '/MOUNT/wallpaper-engine/scene-files/tok/index.html'
        && local.webLiveSrcFor(LOOPBACK) === LOOPBACK
        && remote.webLiveSrcFor('https://cdn.example.com/a/index.html') === 'https://cdn.example.com/a/index.html'
        && remote.webLiveSrcFor('/wallpaper-engine/scene-files/t/i.html') === '/MOUNT/wallpaper-engine/scene-files/t/i.html'
        && remote.remoteLoopbackPath('http://localhost:9/x') === '/x'
        && remote.remoteLoopbackPath('https://10.0.0.5:9/x') === '';
    })();
    check('#419 行为：远程页面剥 loopback（补挂载前缀）、本机与公网绝对 URL 原样', ok, fns ? '' : '抠不到函数');
    // 负对照：把剥离分支短路掉（= 回到 #419 的病因），同一组断言必须为假。
    const broken = load(REMOTE_PAGE, fns.replace('if (remoteRel) return apiUrl(remoteRel);', 'if (false && remoteRel) return apiUrl(remoteRel);'));
    check('#419 负对照：短路剥离分支后（原病因）行为判据变假',
      broken.webLiveSrcFor(LOOPBACK) === LOOPBACK
      && broken.webLiveSrcFor(LOOPBACK) !== '/MOUNT/wallpaper-engine/scene-files/tok/index.html');
  }
}

// ── #248：UI 受压时给实时渲染页降帧 ─────────────────────────────────────────────
// 现场是「Scene 60fps + 液态玻璃 + 大页面」时整窗卡 10s、流式输出期间 1.2s+ 主线程停顿；
// scene 渲染页与 DSH UI 同源同渲染主线程，玻璃的 backdrop-filter 每帧重采样壁纸。
// 修法是「检测到心跳迟到 / longtask → setSceneFps(15) 压 30s，安静后回到用户档位」。
// 这里钉两层：① start/stop 真的接上了线；② 决策函数的状态机在边界上不抖。
{
  const guardBody = braceBody(liveSrc, 'startLiveWatch');
  const stopBody = braceBody(liveSrc, 'stopLiveWatch');
  const applyBody = braceBody(liveSrc, 'applyLiveGuardFps');
  check('#248 guard: 心跳迟到与 longtask 两条信号都接进看护循环',
    /armLiveGuardLongTasks\(\);/.test(guardBody)
    && /if \(tickGap >= LIVE_GUARD_TICK_MS\) noteLiveStall\(tickGap, (?:frame|cur), \{ via: "heartbeat"/.test(guardBody)
    && /liveGuardTick\((?:frame|cur)\);/.test(guardBody)
    && /new PerformanceObserver/.test(liveSrc)
    && /entryTypes: \["longtask"\]/.test(liveSrc));
  check('#248 guard: 看护停时摘掉观察者并清状态（不留孤儿）',
    /disarmLiveGuard\(\);/.test(stopBody)
    && /for \(const observer of \[liveGuardObserver, liveGuardLoafObserver\]\)/.test(liveSrc)
    && /observer\.disconnect\(\)/.test(liveSrc)
    && /liveGuardUntil = 0;/.test(liveSrc));
  check('#248 guard: 标签页切回时不把节流误判成卡死',
    /visibilitychange/.test(guardBody)
    && /watch\.lastTick = Date\.now\(\)/.test(guardBody)
    && /removeEventListener\("visibilitychange"/.test(stopBody));
  check('#248 guard: 降帧走 __wp 热切（不重建 iframe），且只在玻璃在算值时压',
    /wp\.setSceneFps\(want\)/.test(applyBody)
    && /hasAttribute\("data-we-glass-page"\)/.test(liveSrc));
  check('#248 guard: 有 URL 逃生舱 ?we-live-guard=0',
    /we-live-guard/.test(liveSrc) && /liveGuardIsDisabled\(\)/.test(liveSrc));
  // 决策状态机的行为级判据（不是源码字样）：新停顿开始 → 30s 内续期 → 到期停 → 再次停顿续期。
  const hold = Number((/const LIVE_GUARD_HOLD_MS = (\d+);/.exec(liveSrc) || [])[1]);
  const step = new Function('LIVE_GUARD_HOLD_MS', 'prevUntil', 'now', 'stalled',
    braceBody(liveSrc, 'liveGuardStep'));
  const s1 = step(hold, 0, 1000, true);
  const s2 = step(hold, s1.until, 2000, false);
  const s3 = step(hold, s1.until, s1.until + 1, false);
  const s4 = step(hold, s1.until, 5000, true);
  check('#248 guard: 停顿开窗 → 续期 → 到期恢复 → 再停顿续期（hold=' + hold + 'ms）',
    hold >= 10000 && s1.start && s1.until === 1000 + hold
    && !s2.start && !s2.stop && s2.until === s1.until
    && s3.stop && s3.until === 0
    && !s4.start && s4.until === 5000 + hold,
    JSON.stringify({ s1, s2, s3, s4 }));
  // #270：玻璃**关**时的对照实验不得假阴性 —— 原实现 glass=on 才记，关掉玻璃一行都不留。
  const stallBody = braceBody(liveSrc, 'noteLiveStall');
  check('#270 guard: 玻璃关时也留 stall 证据（glass=off + 节流计数）',
    /glass=on/.test(stallBody) && /glass=off/.test(stallBody)
    && /LIVE_GUARD_OFF_LOG_MS/.test(liveSrc)
    && /liveGuardOffSuppressed/.test(stallBody));
  check('#270 guard: 玻璃关分支在开窗之前 return（对照组不降帧、不写 liveGuardUntil）',
    stallBody.indexOf('glass=off') > 0
    && stallBody.indexOf('glass=off') < stallBody.indexOf('liveGuardStep(liveGuardUntil')
    && /glass=off" \+ merged \+ livePerfSuffix\(\) \+ liveStallMetaSuffix\(meta\)\);\n\s*return;/.test(stallBody));
  // #270：45 天卡在「主线程被占，但不知道被谁占」。归因必须是**数据**，不是推断：
  //   via= 心跳迟到 / longtask / loaf，attr= iframe / window。
  check('#270 归因：stall 行带 via=（heartbeat|longtask|loaf）与 attr=（iframe|window）',
    /via=/.test(liveSrc) && /attr=/.test(liveSrc)
    && /via: "heartbeat"/.test(liveSrc) && /via: "longtask"/.test(liveSrc)
    && /containerType/.test(liveSrc));
  // 报告人 12-01 指出：旧实现把「页面隐藏 / 壁纸未播放」直接 return，仪表在最该记的
  // 那一刻缺席。现在这两条改为 record-only（只留证据、不降帧、不碰 liveGuardUntil）。
  check('#270 门控：隐藏 / 未播放时 record-only 留证据，且分支在降帧之前',
    /record-only hidden=/.test(stallBody)
    && /liveGuardMutedLoggedAt/.test(stallBody)
    && /liveGuardMutedSuppressed/.test(stallBody)
    && stallBody.indexOf('record-only') > 0
    && stallBody.indexOf('record-only') < stallBody.indexOf('liveGuardStep(liveGuardUntil'));
  // LoAF 比 trace 省事：脚本级函数名 + style/layout 时长，不用开调试端口。
  check('#270 归因：LoAF 观察器（long-animation-frame）给出脚本级归因',
    /long-animation-frame/.test(liveSrc) && /blockingDuration/.test(liveSrc)
    && /liveLoafDetail/.test(liveSrc) && /sourceFunctionName/.test(liveSrc));
  // #270：stall 行必须带"最后一段够得上成本的相位"，否则又一次只能停在"有停顿、不知道是谁"。
  check('#270 归因：stall 行带最后相位（无记录写 last=none）',
    /livePerfSuffix\(\)/.test(stallBody)
    && /globalThis\.__wePerf/.test(liveSrc)
    && /last=none/.test(liveSrc));
  const mainClientSrc = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8');
  check('#270 归因：主包给 emit 打点、并暴露 __wePerfMark（只记 ≥4ms 的相位）',
    /function wePerfMark\(name, ms\)/.test(mainClientSrc)
    && /globalThis\.__wePerfMark = wePerfMark/.test(mainClientSrc)
    && /wePerfMark\("emit"/.test(mainClientSrc)
    && /ms >= 4/.test(mainClientSrc));
  const glassSurfaceSrc = readFileSync(new URL('../packages/glass/src/glass-surfaces.js', import.meta.url), 'utf8');
  check('#270 归因：表面同步经 __wePerfMark 记 glass-surfaces',
    /function syncGlassSurfacesCore\(/.test(glassSurfaceSrc)
    && /mark\("glass-surfaces"/.test(glassSurfaceSrc));
  const rendererSrc = readFileSync(new URL('../lib/webwallgl/renderer.js', import.meta.url), 'utf8');
  check('#270 归因：渲染页上报 rAF 间隔（framegap，页面隐藏不记）',
    /framegap=/.test(rendererSrc) && /watchFrameGap/.test(rendererSrc)
    && /visibilityState === "hidden"/.test(rendererSrc));
  {
    const fnMatch = /function watchWebFrame\(frame\) \{[\s\S]*?\n\}/.exec(rendererSrc);
    const setNoScrollCalls = fnMatch ? (fnMatch[0].match(/setAttribute\("scrolling",\s*"no"\)/g) || []).length : 0;
    check('#598 渲染页：观察到的网页 iframe 被显式设 scrolling=no（load 后再补一次）',
      Boolean(fnMatch) && setNoScrollCalls >= 2);
    const webState = { loaded: false, error: null };
    const watch = fnMatch ? new Function('webState', 'return (' + fnMatch[0] + ');')(webState) : null;
    const attrs = {}; const handlers = {};
    const frame = {
      dataset: {},
      setAttribute(k, v) { attrs[k] = v; },
      addEventListener(t, fn) { handlers[t] = fn; },
    };
    if (watch) watch(frame);
    const attrAfterWatch = attrs.scrolling;
    if (handlers.load) handlers.load();
    check('#598 行为：iframe 被设置 scrolling=no，load 后仍保持且 webState.loaded 正常置真',
      attrAfterWatch === 'no' && frame.dataset.weWatched === '1' && attrs.scrolling === 'no' && webState.loaded === true);
  }
  const target = new Function('LIVE_GUARD_FPS', 'selection',
    braceBody(liveSrc, 'liveGuardTargetFps'));
  check('#248 guard: 目标帧率取用户档位与 15 的较小值（用户选 15 时不反向拉高）',
    target(15, { sceneLiveFps: 60 }) === 15 && target(15, { sceneLiveFps: 30 }) === 15
    && target(15, { sceneLiveFps: 15 }) === 15 && target(15, {}) === 15);
}
// 负对照：**没有开关的**换元调用点（旧写法）喂给同一判据必须被判不合格 —— 否则这条断言
// 只要文件里出现 `we-ext-swap` 字样就会通过，等于没有牙。
{
  const swapIsOptIn = (s) => /if \(desktopWindowMode\(\) === "extended" && !liveFrameRebuildTimer && useExtendedFrameSwap\(\)\) \{/.test(s);
  const ungated = 'if (desktopWindowMode() === "extended" && !liveFrameRebuildTimer) {';
  check('negative control: the ungated extended swap call site is rejected', swapIsOptIn(ungated) === false);
  check('positive control: the current client gates the extended swap', swapIsOptIn(liveSrc) === true);
}
// 负对照：live 激活态的三条判据都必须有牙 —— 把**修复前**的写法喂给同一判据
// （`liveFlagChecks`，与上面三条断言跑的是同一个函数），必须被判不合格；
// 否则这些断言只是"文件里出现过某个变量名"就通过。
{
  // ① 修复前的正常路径：`selection.propsUrl = …` 之后一句**裸**清零（没有 id 守卫）。
  // 早退分支里的裸清零是**正确**的，不得被这条判据连带判红 —— 所以判据只看正常路径。
  const oldNormalPath = 'function applySelection(id, opts) {\n'
    + '  const idChanged = selection.id !== (id || "");\n'
    + '  if (idChanged) cancelLiveMount("selection");\n'
    + '  selection.id = id || "";\n'
    + '  if (!selection.id) { selection.sceneLiveActive = false; return; }\n'
    + '  const w = selection.inventory.wallpapers.find((x) => x.id === selection.id);\n'
    + '  if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes)) {\n'
    + '    selection.propsUrl = null;\n'
    + '    selection.sceneLiveActive = false;\n'
    + '    return;\n'
    + '  }\n'
    + '  selection.propsUrl = w.propsUrl;\n'
    + '  selection.sceneLiveActive = false;\n'
    + '}';
  check('negative control: the unguarded normal-path live-flag clear is rejected',
    liveFlagChecks.clearsOnlyOnIdChange(oldNormalPath) === false
    && liveFlagChecks.clearsOnlyOnIdChange(liveFlagChecks.prepBody()) === true);
  // ② 领养补挂：把同源就绪判据（`liveHeartbeatReady`）/ `!liveFrameDeferred` /
  // `isEffectivelyPlaying` 拿掉任何一项，或整块挪到 `ensureLivePointer` 之前的旧形态，
  // 都必须被拒。这里拿掉的是"这一拍真的就绪"那一项。
  const oldAdopt = liveFlagChecks.syncBody()
    .replace(/\n\s*&& liveHeartbeatReady\(liveFrame, liveStats\(liveFrame\), liveStateOf\(liveFrame\), selection\.type === "web"\)/, '');
  check('negative control: a readiness-blind re-arm is rejected',
    liveFlagChecks.adoptRearms(oldAdopt) === false
    && liveFlagChecks.adoptRearms(liveFlagChecks.syncBody()) === true);
  // ③ 自愈判据的两种退化形态：退回**分支条件**（含 `|| !isEffectivelyPlaying()`，
  // 暂停期也走 ⇒ 场景 fps=0 时自愈失能）、以及"无条件置真"（暂停期把故意暂停的
  // 渲染页标成 active）。两者都必须被拒。
  const tickHead = '  const responsive = isWeb ? Boolean(wstate || stats) : alive;\n';
  const oldBranch = tickHead
    + '  if (responsive || !isEffectivelyPlaying()) {\n'
    + '    if (alive && !selection.sceneLiveActive) { selection.sceneLiveActive = true; }\n'
    + '  }';
  const unconditional = tickHead
    + '  if (responsive) {\n'
    + '    selection.sceneLiveActive = true;\n'
    + '  }';
  check('negative control: the paused-branch / unconditional self-heal shapes are rejected',
    liveFlagChecks.tickHeals(oldBranch) === false && liveFlagChecks.tickHeals(unconditional) === false
    && liveFlagChecks.tickHeals(liveFlagChecks.tickBody()) === true);
  // ④ P3-5 唯一来源：把两处看护判据**各自内联回各自的写法**（心跳那拍不看 fps 是否
  // 真的在出帧、领养那跳退回 `liveFrameReady` 的可达性口径），正是这条缝的复发形态 ——
  // 必须被 `heartbeatSingle` 拒。
  const splitEyes = liveSrc
    .replace(/const liveHeartbeatReady = liveHeartbeatAlive;/, 'const liveHeartbeatReady = () => true;');
  check('negative control: two guards with their own aliveness predicate are rejected',
    liveFlagChecks.heartbeatSingle(splitEyes) === false
    && liveFlagChecks.heartbeatSingle(liveSrc) === true);
  // ⑤ 导出表诚实性的负对照：造两份"抄了别人名字"的合成源码，`exportListHonest` 必须拒；
  // 喂真源码必须收（否则这条判据只会恒真）。
  const ghostExport = 'function realOne() {}\nexport {\n  realOne, notDeclaredAnywhere,\n};\n';
  const ghostExportHistorical = 'function realOne() {}\nexport {\n  realOne, retireFadingLayer, nudgeWallpaperRepaint,\n};\n';
  check('negative control: an export list naming undeclared symbols is rejected',
    liveFlagChecks.exportListHonest(ghostExport) === false
    && liveFlagChecks.exportListHonest(ghostExportHistorical) === false
    && liveFlagChecks.exportListHonest('function realOne() {}\nexport {\n  realOne,\n};\n') === true
    && liveFlagChecks.exportListHonest(liveSrc) === true);
  // ⑥ 模块级副作用（本轮修复）的负对照：把历史上那三段**模块级**副作用造回来（boot 记时的
  // `setTimeout` / `window` 的 focus·blur 监听 / 60s `setInterval`），`moduleScopeQuiet` 必须拒；
  // 同时喂"同样三个调用但住在函数里"的形态必须收 —— 否则判据只是"文件里没有这三个词"。
  const moduleScopeOld = 'function liveLog(tag) { /* 留痕 */ }\n'
    + 'try {\n'
    + '  setTimeout(function () { liveLog("client-boot"); }, 0);\n'
    + '} catch { /* ignore */ }\n'
    + 'try {\n'
    + '  window.addEventListener("focus", function () { liveLog("window-focus"); });\n'
    + '  window.addEventListener("blur", function () { liveLog("window-blur"); });\n'
    + '  document.addEventListener("visibilitychange", function () { liveLog("tab-hidden"); });\n'
    + '  window.setInterval(function () { liveLog("beat"); }, 60000);\n'
    + '} catch { /* ignore */ }\n';
  const moduleScopeInstalled = 'function installLiveDiagnostics() {\n'
    + '  const bootTimer = setTimeout(function () {}, 0);\n'
    + '  const beatTimer = setInterval(function () {}, 60000);\n'
    + '  window.addEventListener("blur", function () {});\n'
    + '  return function () { clearTimeout(bootTimer); clearInterval(beatTimer); };\n'
    + '}\n';
  check('negative control: module-scope timers/listeners are rejected while the installed shape passes',
    liveFlagChecks.moduleScopeQuiet(moduleScopeOld) === false
    && liveFlagChecks.moduleScopeQuiet(moduleScopeInstalled) === true
    && liveFlagChecks.moduleScopeQuiet(liveSrc) === true,
    'old=' + liveFlagChecks.moduleScopeQuiet(moduleScopeOld)
    + ' installed=' + liveFlagChecks.moduleScopeQuiet(moduleScopeInstalled)
    + ' live=' + liveFlagChecks.moduleScopeQuiet(liveSrc)
    + ' moduleScopeCalls=' + ((liveFlagChecks.topLevelText(liveSrc)
      .match(/(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length));
  // 接线判据的负对照：模块级直调安装器（没进 ctx.effect）必须被拒 —— 那正是"搬进函数却
  // 永不注销"的形态；只接一个、漏掉 `bootRestore` 那个也必须被拒。喂真源码必须收。
  const bareInstall = 'if (typeof document !== "undefined") { installLiveDiagnostics(); installLiveBootRestore(); }';
  const halfWired = 'ctx.effect(() => installLiveDiagnostics() || undefined);';
  check('negative control: calling the installers outside ctx.effect is rejected',
    liveFlagChecks.installersWired(bareInstall) === false
    && liveFlagChecks.installersWired(halfWired) === false
    && liveFlagChecks.installersWired(src) === true,
    'bare=' + liveFlagChecks.installersWired(bareInstall)
    + ' half=' + liveFlagChecks.installersWired(halfWired)
    + ' src=' + liveFlagChecks.installersWired(src));
  // ⑦ 同类第二处的负对照：`src/client.js` 历史上那对**模块顶层**的轮换恢复监听（顶层
  // `try { document.addEventListener("visibilitychange"…); window.addEventListener("focus"…) }`）
  // 必须被判据拒；同一对监听搬进返回 disposer 的安装器后必须收。只把三个安装器接了两个
  // （漏 `installRotationResumeListeners`）也必须被接线判据拒。
  const clientModuleScopeOld = 'let rotationPendingHidden = false;\n'
    + 'function resumePendingRotation() { rotationPendingHidden = false; }\n'
    + 'try {\n'
    + '  document.addEventListener("visibilitychange", resumePendingRotation);\n'
    + '  window.addEventListener("focus", resumePendingRotation);\n'
    + '} catch { /* ignore */ }\n'
    + 'function installRotationResumeListeners() {\n'
    + '  document.addEventListener("visibilitychange", resumePendingRotation);\n'
    + '  return function () { document.removeEventListener("visibilitychange", resumePendingRotation); };\n'
    + '}\n';
  check('negative control: the rotation-resume listeners are rejected at module scope too',
    liveFlagChecks.moduleScopeQuiet(clientModuleScopeOld) === false
    && liveFlagChecks.moduleScopeQuiet(src) === true
    && liveFlagChecks.srcTreeOffenders().length === 0,
    'clientOld=' + liveFlagChecks.moduleScopeQuiet(clientModuleScopeOld)
    + ' clientNow=' + liveFlagChecks.moduleScopeQuiet(src)
    + ' treeOffenders=' + liveFlagChecks.srcTreeOffenders().length
    + ' topLevelCalls=' + ((liveFlagChecks.topLevelText(clientModuleScopeOld)
      .match(/(?:addEventListener|setInterval|setTimeout)\s*\(/g) || []).length));
  const rotationUnwired = 'ctx.effect(() => installLiveDiagnostics() || undefined);\n'
    + 'ctx.effect(() => installLiveBootRestore() || undefined);\n';
  check('negative control: wiring two of the three installers is rejected',
    liveFlagChecks.installersWired(rotationUnwired) === false
    && liveFlagChecks.installersWired(src) === true,
    'two=' + liveFlagChecks.installersWired(rotationUnwired)
    + ' src=' + liveFlagChecks.installersWired(src)
    + ' rotationWires=' + (src.match(/ctx\.effect\(\(\) => installRotationResumeListeners\(\) \|\| undefined\)/g) || []).length);
}
// ── Level D3: 首帧看护的"按进展判超时" + 载荷延迟/暂停 + 失败分因 ──
// 现场：320MB/94MB 的 `scene.pkg` 在**三个客户端实例**同时挂载时
// 传输被饿死，可见那个实例 15s 后 `stats={"fps":0,"running":false}`（一帧都没出）→ 被判
// 「首帧超时」并写进**共享**失败记忆（所有窗口一起降级），而渲染器单独跑同一份包只要 1–2s。
// 四条修正各配一条判据 + 负对照；判据只看真实代码行（注释由共享 stripComments 剥掉）。
{
  const code = stripComments(liveSrc);
  // ① 预算由包大小放大 + 有硬上限（不是固定 15s 墙钟）
  check('首帧预算按 scenePkgBytes 放大，且封顶 LIVE_FIRST_FRAME_MAX_MS',
    /function liveFirstFrameBudget\(/.test(code) && /scenePkgBytes/.test(code)
      && /Math\.min\(LIVE_FIRST_FRAME_MAX_MS, scaled\)/.test(code)
      && /const LIVE_FIRST_FRAME_MAX_MS = \d+/.test(code));
  // ② 传输有进展 ⇒ 每拍重置计时（与"暂停期不计时"同一条纪律）
  check('载荷有进展就不计超时（loadingTicks + startedAt 重置）',
    /if \(livePayloadFlowing\(watch\)\) \{\s*\n\s*watch\.loadingTicks \+= 1;\s*\n\s*watch\.startedAt = Date\.now\(\);/.test(code)
      && /function livePayloadFlowing\(watch\)/.test(code)
      && /LIVE_PAYLOAD_STALL_MS/.test(code));
  // ③ 账本读数三态分离（issue #129）：HTTP 200 + ok:false = 账本**明确**没见过这个 token
  //    （本实例的取包根本没到宿主）→ 标 payloadUnseen，归因时按传输侧；请求失败（旧宿主
  //    404 / 断网）⇒ payload=null 且不标 unseen → 归因退回墙钟原语义。
  check('账本读数三态：ok:false 标 payloadUnseen；请求失败仍是未知（退回墙钟）',
    /if \(!d \|\| d\.ok !== true\) \{/.test(code)
    && /if \(d && d\.ok === false\) watch\.payloadUnseen = true;/.test(code)
    && /\.catch\(\(\) => \{ watch\.payloadPolling = false; \}\)/.test(code)
    && /SCENE_PAYLOAD_PROGRESS_PATH/.test(code));
  // ④ 隐藏/不播时不拉载荷：建层延迟 + 中途摘 src + 可见时补回（三条都在）
  check('隐藏/不播的实例不拉载荷（建层延迟 + 中途暂停 + 可见时补回）',
    /if \(liveFrameShouldDefer\(\)\) \{\s*\n\s*frame\.dataset\.weLiveSrc = url;/.test(code)
      && /function suspendLivePayload\(frame, watch\)/.test(code)
      && /frame\.src = "about:blank";/.test(code)
      && /function armDeferredLiveFrame\(frame\)/.test(code)
      && /armDeferredLiveFrame\(liveFrame\);/.test(code));
  // ⑤ 延迟载荷的帧不得被"空白文档的 load"武装心跳（那会白烧一个预算窗口 → 误判超时）
  check('空白文档（载荷暂停）不武装心跳：load 与三处直接武装都过 liveFrameDeferred',
    /if \(frame\.isConnected && !liveFrameDeferred\(frame\)\) startLiveWatch\(frame, sel\.id\);/.test(code)
      && /if \(!liveFrameDeferred\(frame\)\) \{ try \{ startLiveWatch\(frame, sel\.id\); \} catch/.test(code)
      && (code.match(/!liveFrameDeferred\(/g) || []).length >= 4);
  // ⑥ 失败分因（issue #129 收紧后）：归"渲染侧"（落盘）必须先有**本看护窗口内**的整包
  //    完成证据 —— 账本跨实例累积，completed>0 可能只是别的窗口很久以前传完的；
  //    没有窗口内证据、且窗口第一次采样时也**没有**已完成的整包（`payloadStart.completed === 0`）
  //    ⇒ 传输侧软失败。stall 同级：失焦/被遮挡/隐藏窗口的"无帧"不是"渲染不出来"的证据。
  //    ⚠️ `payloadStart.completed > 0` 而窗口内无增长 ⇒ **维持渲染侧**（见 liveFailCauseOf 注释
  //    最后一条）：本机媒体源上整包 0.6s 就到齐，多半落在第一次采样之前；把它判成传输侧会让
  //    真正坏掉的渲染永远得不到持久降级。这条与源码注释必须同向，别再让两处各自表述。
  check('失败分因：落盘要有窗口内整包证据；unseen/stall 都走会话内软失败',
    /function liveFailCauseOf\(watch\)/.test(code)
      && /if \(!p\) return watch && watch\.payloadUnseen \? "transfer" : "";/.test(code)
      && /if \(p\.active > 0\) return "transfer";/.test(code)
      // 窗口内增长的两个判据（completed 涨过 / served 涨够一个整包）都必须显式算出来。
      && /p\.completed - s\.completed > 0/.test(code)
      && /p\.served - s\.served >= size/.test(code)
      // 窗口前已传完 ⇒ 渲染侧（`payloadStart.completed > 0` 时不再返回 transfer）。
      && /if \(s\.completed > 0\) return "";/.test(code)
      && /watch\.payloadStart = \{ served, completed: watch\.payload\.completed \};/.test(code)
      && /cause === "transfer" \|\| reason === "stall" \|\| reason === "load"/.test(code)
      && /liveSessionFailures\.set\(wid, softReason\)/.test(code)
      && /function scheduleLiveTransferRetry\(wid, attempts\)/.test(code)
      && /LIVE_TRANSFER_RETRY_LIMIT/.test(code)
      && /LIVE_TRANSFER_RETRY_DELAY_MS/.test(code));
  // ⑥a 真实日志 18:06:21 已经报「scene.pkg 加载失败（Failed to fetch）」，父看护却等预算
  //     耗尽写成 timeout 并落盘。渲染页现在把装配错误放 getState().loadError（成功换源即清），
  //     场景看护每拍也读它；显式加载失败属于会话内软失败，45s 后自动重试，不跨重启拉黑。
  check('场景显式加载错误下一拍降级：getState().loadError 双向可见、load 只走软失败',
    /loadError: loadError \|\| null/.test(pageJs)
      && /loadError = message\.slice\(0, 500\)/.test(pageJs)
      && /loadError = "";/.test(pageJs)
      && /const wstate = liveStateOf\(cur\);/.test(code)
      && /const loadError = !watch\.firstFrame && wstate && typeof wstate\.loadError === "string"/.test(code)
      && /if \(loadError\) \{\s*liveFail\("load", loadError\);/.test(code)
      && /reason === "load" \? "load"/.test(code));
  // ⑥b 隐藏窗口不得被判成"这张壁纸渲染不出来"：Chromium 冻结隐藏页 rAF ⇒ 首帧预算会
  //     判 timeout ⇒ 归渲染侧落盘 ⇒ 此后每次启动都直接降级（实测事故 2026-10-27）。
  //     新契约：`isEffectivelyPlaying()` 不再用 document.hidden 直接短路（否则 pauseOnHidden
  //     开关与 1200ms 防抖被绕过、用户关掉开关仍被强制暂停）；改由 live-layer/watch.js 的
  //     `liveWatchdogHeld()` 显式把 document.hidden 与 !isEffectivelyPlaying() 并起来，
  //     首帧预算分支、stall 分支、载荷延迟共用。定义与两个调用点都在 liveText 实时族（`code`），
  //     而"不再硬短路"的负判据取 `src`（client.js）。
  check('隐藏窗口不算"应播"：liveWatchdogHeld 计入 document.hidden，isEffectivelyPlaying 不再硬短路（首帧预算与 stall 同时受保护）',
    /function isEffectivelyPlaying\(\)/.test(src)
      && !/if \(typeof document !== "undefined" && document\.hidden\) return false;/.test(src)
      && /function liveWatchdogHeld\(\) \{[\s\S]{0,220}?document\.hidden === true[\s\S]{0,120}?!isEffectivelyPlaying\(\)/.test(code)
      // 首帧预算的"暂停/隐藏"分支与 stall 分支都以它为判据（两处都要在）。
      && /} else if \(liveWatchdogHeld\(\)\) \{/.test(code)
      && /if \(liveWatchdogHeld\(\)\) \{ watch\.stall = 0; watch\.resumed = false; return; \}/.test(code));
  check('软失败自动重试只认当前选中、仍有软失败且世代未过期的壁纸；切走后新失败接管单槽计时器',
    /const stillCurrent = \(\) => generation === liveTransferRetryGeneration\s+&& String\(selection\.id \|\| ""\) === key && liveSessionFailures\.has\(key\);/.test(code)
      && /if \(liveTransferRetryTimer && liveTransferRetryTimerWid === key\) return;/.test(code)
      && /cancelLiveTransferRetryTimer\(\);\s+const generation = liveTransferRetryGeneration;/.test(code));
  check('库存等待带 generation：显式清理/新一轮调度作废旧库存超时与迟到响应',
    /let liveTransferRetryGeneration = 0;/.test(code)
      && /liveTransferRetryGeneration \+= 1;/.test(code)
      && /let settled = false;/.test(code)
      && (code.match(/if \(settled \|\| generation !== liveTransferRetryGeneration\) return;/g) || []).length >= 2
      && /liveTransferRetryWaitTimer = waitTimer;/.test(code)
      && /if \(liveTransferRetryWaitTimer\) \{ try \{ clearTimeout\(liveTransferRetryWaitTimer\); \}/.test(code));
  check('出首帧即清软失败与重试计数（否则一次抖动会永久压着这张壁纸）',
    /liveSessionFailures\.delete\(watch\.wid\);/.test(code) && /liveTransferAttempts\.delete\(watch\.wid\);/.test(code));
  // ⑦ 层键带 mediaBase：宿主把媒体源端出来之后必须重建（否则旧渲染页一直用陈旧的源）
  check('层键含 sceneMediaBase（源变化 ⇒ 重建到媒体源）',
    /selection\.inventory\.sceneMediaBase\) \|\| ""\)/.test(code));
  // ⑧ 软失败重试前刷库存：不仅空串，宿主重启换媒体源端口时旧端口同样会 fetch 失败，
  //    所以每次重试都等 inventory 回来（silent 签名含 sceneMediaBase，否则新址被早退吞掉）。
  check('软失败重试先刷新库存并有界等待；超时/报错/被抢占不算刷新成功',
    /loadInventory\(\{ silent: true, canCommit: stillCurrent \}\)/.test(code)
      && /LIVE_RETRY_INVENTORY_TIMEOUT_MS = 10000/.test(code)
      && /finish\(null, "inventory-timeout"\)/.test(code)
      && /refreshed\.then\(\(res\) => done\(res\)/.test(code)
      && /\(refreshed && refreshed\.ok === false\)/.test(code)
      && /if \(seq !== inventorySeq\) return \{ ok: false, superseded: true \};/.test(src)
      && /if \(canCommit && !canCommit\(\)\) return \{ ok: false, superseded: true \};\s*if \(!next\.error\) reclaimGlassResidue\(next\.components\);\s*setTransient\("inventory", next\)/.test(src)
      && /let sig = String\(\(inv && inv\.sceneMediaBase\) \|\| ""\) \+ "\\u0002" \+ String\(\(inv && inv\.inventoryRevision\) \|\| ""\) \+ "\\u0002";/.test(src));
  const prepBailSrc = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
  const prepBailAt = prepBailSrc.indexOf('const bailLoad =');
  check('轮换准备链识别显式 loadError：立即回退、刷新库存，不记准备超时',
    /const pstate = liveStateOf\(f\);/.test(prepBailSrc)
      && /if \(loadError\) \{ bailLoad\(loadError\); return; \}/.test(prepBailSrc)
      && prepBailAt >= 0
      && /loadInventory\(\{ silent: true, canCommit: \(\) =>\s*!prep\.cancelled && generation === liveTransferRetryGeneration/.test(prepBailSrc.slice(prepBailAt, prepBailAt + 700))
      && !/notePrepareLiveTimeout\(w\.id\)/.test(prepBailSrc.slice(prepBailAt, prepBailAt + 700)));
  // ⑨ client-boot 必须延迟一拍（顶层读 selection 会撞 TDZ，实测 0 行落盘）
  check('client-boot 延迟一拍上报（顶层读 selection 会被 TDZ 静默吞掉）',
    /setTimeout\(function \(\) \{\s*\n\s*try \{\s*\n\s*liveLog\("client-boot"/.test(code));
  // ⑩ 显式重试（面板重开开关）必须把会话内软失败一起清掉 —— 否则「重开开关可重试」
  //    这条逃生门对传输类失败不成立（它不在设置里，页面上看不见却拦着 live）。
  check('显式重试同时清会话内软失败（跨文件接线：面板 → 处理器 → clearLiveSessionFailures）',
    /function clearLiveSessionFailures\(\)/.test(code)
      && /liveSessionFailures\.clear\(\)/.test(code)
      // P4-15：调用点从 panel-tabs.js 挪进 client.js 的 `onToggleSceneLive`。**两端都要在**
      //（面板引用处理器 + 处理器真的清）：只钉一端就漏掉了"把另一端删掉"这种回归。
      && /function onToggleSceneLive\(next\)[\s\S]*?clearLiveSessionFailures\(\);/.test(src)
      && /onToggleSceneLive/.test(tabsSrc));
  // ⑪ 失败记忆的**管线身份**：旧管线的 timeout 断言不许跨管线复用 —— 它是面板那行
  //    「实时渲染失败（…）」的唯一来源，实测会让"宿主半没重载 + 客户端已更新"看起来毫无作用。
  check('失败记忆带管线身份，换管线作废一次（bundle 变 / 媒体源从无到有）',
    /function migrateStaleLiveFailures\(\)/.test(code)
      && /migrateStaleLiveFailures\(\);/.test(code)
      && /function livePipelineChanged\(\)/.test(code)
      && /String\(prev\.build \|\| ""\) !== now\.build\) return "build"/.test(code)
      && /Number\(prev\.media\) === 0 && now\.media === 1\) return "media"/.test(code)
      && /rememberLivePipeline\(\)/.test(code)
      && /LIVE_DIAG_BUILD = "d9"/.test(code));
  // 记录失败时必须**记住管线身份**，否则下次启动会把这条管线自己挣来的记忆当陌生管线清掉。
  check('记录失败时写下管线身份（否则自己的记忆会被下一次启动清掉）',
    /map\[wid\] = reason === "stall" \? "stall" : "timeout";[\s\S]{0,400}?rememberLivePipeline\(\);/.test(code));
  // 负对照：把"单向"改成双向（媒体源消失也清）⇒ 同一条判据变假。
  const oneWayPredicate = (s) => /Number\(prev\.media\) === 0 && now\.media === 1\) return "media"/.test(s)
    && !/Number\(prev\.media\) === 1 && now\.media === 0/.test(s);
  const twoWay = code.replace('Number(prev.media) === 0 && now.media === 1',
    'Number(prev.media) === 1 && now.media === 0');
  check('负对照：把单向判据改成双向（源一抖动就抹掉真实失败记忆）会被判红',
    twoWay !== code && oneWayPredicate(twoWay) === false && oneWayPredicate(code) === true);
  // 负对照：把"按进展重置"那两行换成旧的固定墙钟写法 ⇒ 同一条判据变假
  const flowingOk = (s) => /if \(livePayloadFlowing\(watch\)\) \{\s*\n\s*watch\.loadingTicks \+= 1;/.test(s);
  const degraded = code.replace(/if \(livePayloadFlowing\(watch\)\) \{\s*\n\s*watch\.loadingTicks \+= 1;\s*\n\s*watch\.startedAt = Date\.now\(\);\s*\n\s*\}/,
    '/* 旧写法：照常计时 */');
  check('负对照：退回固定墙钟（不看进展）会被同一条判据判红',
    degraded !== code && flowingOk(degraded) === false && flowingOk(code) === true);
}
// ── Level D2: 实时管线抽模块的结构契约（抽出来之后钉住）─────────────────────
// 契约的可核对形式：
//   · 管线**只在 live-layer.js 里**（client.js 不得再留一份同名实现）；
//   · 它对 client.js 的跨模块**写**为零 —— 唯一一处曾被外部翻转的状态（liveDiagOn）
//     必须走 toggleLiveDiag() 入口；
//   · 必须登记进 INLINE_MODULES **且真的进了产物**（防孤儿：文件在却不进 bundle）。
{
  const build = readFileSync(join(root, 'scripts', 'build-client.mjs'), 'utf8');
  const bundle = readFileSync(join(root, 'lib', 'client.js'), 'utf8');
  const MOVED = ['function startLiveWatch(', 'function syncLayers()', 'function scheduleLiveFrameBackfill(',
    'function liveLog(', 'function createLiveFrame('];
  const stillInClient = MOVED.filter((m) => src.includes(m));
  check('实时管线只在 src/live-layer.js（client.js 不留第二份）', stillInClient.length === 0,
    stillInClient.join(' ') || '搬走了 ' + MOVED.length + ' 个入口');
  check('client.js 对管线状态零跨模块写（liveDiagOn 必须走入口）',
    !/^\s*liveDiagOn\s*=/m.test(src) && !/^\s*liveDiagOn\s*=/m.test(tabsSrc)
    // P4-15：入口调用点从 panel-tabs.js 挪进 client.js 的 `onToggleLiveDiag`（渲染器只调处理器）。
    && /function onToggleLiveDiag\(\) \{ toggleLiveDiag\(\); emit\(\); \}/.test(src)
    && /onToggleLiveDiag/.test(tabsSrc));
  // ── 视频壁纸走**独立通道**（`src/wallpaper/video-layer.js`），不走实时那条路 ──────────────────
  // 现场（实测）：视频档此前过实时管线的切层内容闸门 ⇒ 整次切换（含过场）被推迟到首个
  // 可解码帧（源越大 / 帧率上限越高越久，十几秒）。正解不是调阈值，而是给视频一条自己的
  // 通道：就绪判据 = 海报**已加载** / 首帧 / 预算，且没画面时旧壁纸留屏（绝不露层底色 ——
  // 改成"poster 属性存在即放行"时出现过"十几秒纯色"，那正是这条注释要防的）。
  {
    const CH = readFileSync(new URL('../src/wallpaper/video-layer.js', import.meta.url), 'utf8');
    const LIVE = liveText();
    check('视频通道有独立的就绪判据 videoContentReady（海报已加载 / 首帧）',
      CH.includes('function videoContentReady(video)')
      && CH.includes('__wePosterReady === true')
      && CH.includes('Number(video.readyState) >= 2'));
    check('视频通道必须探海报**加载**，不是只看属性存在',
      CH.includes('function probeVideoPoster(') && CH.includes('img.onload'));
    check('视频通道有兜底预算（拿不到海报也要能换下去 —— ⑥ 后它与执行器一起在通道里）',
      CH.includes('VIDEO_POSTER_BUDGET_MS') && CH.includes('setTimeout(stallGuard, VIDEO_POSTER_BUDGET_MS)'));
    // 真机取证：旧行为"预算到期就放行"会在 `<video>` rs=0 时把层放上屏，
    // 屏上只剩这一层底色（用户看到"纯色帧"，实测 1–2 秒起）。判据：预算这一路**只许在
    // 屏上真有画面时放行**，停滞到上限就停手留旧壁纸，绝不放行空层。
    // 审计收口（合并 PR #128 后）：自续期链的取消句柄必须是读最新 id 的
    // cancelStall 闭包 —— 快照 id 清不掉在途下一跳，连切时遗留 tick 会把下一层的空层推上屏；
    // 且链上放行只许经 recheck（video 有画面 ≠ 层有画面，Edge canvas 还要等第一笔）。
    check('兜底预算不得放行空层（停滞只留旧壁纸，不铺底色）',
      CH.includes('const stallGuard = () => {')
      && /videoContentReady\(video\) \|\| video\.__weReady === true/.test(CH)
      && CH.includes('VIDEO_STALL_GIVE_UP_MS')
      && /waited >= VIDEO_STALL_GIVE_UP_MS[\s\S]{0,400}?video-stall/.test(CH)
      && CH.includes('cancelStall')
      && LIVE.includes('p.cancelStall')
      && !CH.includes('budget: posterGiveUp')
      && !LIVE.includes('clearTimeout(p.posterGiveUp)'));
    // 真机取证：**只有设了「帧率上限」时才会再看到纯色帧** —— 抽帧就绪
    // 那一刻在在屏元素上 `src=transcoded; load()` 会清掉当前帧。判据：自动升级不许在"已上屏"
    // 的层上换源（推到下一次建层直接用抽帧版），只有"层还被闸门押着"或"用户刚主动改过上限"
    // 才当场换。
    check('抽帧升级不在已上屏的层上换源（换源＝清掉当前帧＝纯色）',
      CH.includes('function layerStillPending(')
      && /if \(!layerStillPending\(\) && !upgradeByUser\)[\s\S]{0,400}?selection\.transcodeReady = \{ token, fps: cap, url: transcodedUrl \}/.test(CH)
      && /useCached \? rc\.url : sel\.url/.test(CH)
      && /upgradeByUser = Date\.now\(\) - capChangedAt < 5000/.test(CH));
    // ── ① 提交前预热：把"取数"挪出切换的关键路径 ───────────────────────────────
    // 实测：宿主+磁盘 ~4ms、loadedmetadata→presented ~110ms，其余是"还没开始取数"；
    // 视频档此前刻意不跑准备链（怕第二个 4K 解码器）⇒ 整段启动成本压在关键路径上。
    // 折中＝只预到 HAVE_METADATA：**绝不 play()、绝不开 autoplay**。
    const guardsAdoptedVideoSource = (text) => /if \(\(!prepared && !warmed\)\s*\|\| \(useCached && media\.dataset\.weTranscoded !== String\(rc\.fps\)\)\) \{/.test(text);
    check('① 提交前预热只到元数据（不引进第二个解码器）',
      CH.includes('const VIDEO_WARM_TTL_MS')
      && CH.includes('el.preload = "metadata"')
      && CH.includes('el.autoplay = false')
      && !/el\.play\(/.test(CH)
      && CH.includes('function consumeWarmVideo(')
      && CH.includes('function warmVideoForPointer(')
      // 赋 src 已经启动资源选择，**不得**再补一次 load()（同值重启 = 白跑一次取数）。
      && !/el\.src = u;\s*\n\s*el\.load\(\);/.test(CH)
      && CH.includes('const warmed = prepared ? null : consumeWarmVideo(sel.url);')
      // 领养原片仅在匹配的抽帧缓存已就绪时换源；已匹配元素不得同值重赋。
      && guardsAdoptedVideoSource(CH));
    check('① negative control: 去掉已匹配转码元素的 src 保护会被判出',
      !guardsAdoptedVideoSource(CH.replace('media.dataset.weTranscoded !== String(rc.fps)', 'true')));
    check('① 预热的触发点是卡片身份标记（按下即预热、停在卡上也预热）',
      src.includes('warmVideoForPointer')
      && src.includes('addEventListener("pointerdown", onWarmPointerDown, { capture: true, passive: true });')
      && src.includes('addEventListener("pointerover", onWarmPointerOver, { capture: true, passive: true });')
      && CH.includes('VIDEO_WARM_HOVER_MS')
      && src.includes('disposeWarmVideo();')
      && readFileSync(join(root, 'src', 'picker', 'picker-modal.js'), 'utf8').includes('"data-we-id": String(w.id)')
      && readFileSync(join(root, 'src', 'ui', 'quick-panel.js'), 'utf8').includes('"data-we-id": String(w.id)'));
    // faststart：从"落盘变体"改成"服务期虚拟布局"（磁盘 0），以及"字节布局不得中途改换"。
    //   · 真机取证（当时加的临时插桩，已随该次提交删除）：播放器对 `Range: bytes=0-` 会
    //     **顺流整读**，moov 在尾部的源于是要读到文件末尾才报元数据，耗时 ∝ 文件大小
    //     （764MB/1761ms … 97MB/324ms）—— 把 moov 挪到头部即解。
    //   · 旧做法 = 用 ffmpeg `-c copy -movflags +faststart` 落一份**与源等大**的副本
    //     （本机实测 5 张 = 1570MB；卡在 8GB 上限之下永不淘汰）。新做法 = 只把 moov 搬到
    //     mdat 之前、并给每条 `stco`/`co64` 整体 `+len(moov)`，字节**在服务期按段表合成**
    //     （lib/mp4-vfs.js）：总长不变、内容逐字节等价（真机 framemd5 视频+音频与源全等），
    //     磁盘 0，且这条路上不再需要 ffmpeg。
    //   · 原片与虚拟布局的**字节偏移不同**，同一次播放里绝不能前半段读原片、后半段读虚拟
    //     布局（解复用器会按旧偏移读新布局 ⇒ 花屏/解码失败）。所以 /media 的选片必须经
    //     `pinnedFaststartVariant`（第一次请求定音）——它现在钉的是"这一份播放用不用虚拟布局"。
    //     ⚠️ 这条判据跨四个文件：**定音机制**在 `lib/faststart.js`（模块级 `MEDIA_CHOICE_PIN`
    //     ＋ `pin.at = now` 续期），**布局数学**在 `lib/mp4-vfs.js`，**服务期合成**在
    //     `lib/serve.js`，**消费点**在 `lib/routes/media-bytes.js`。
    const faststartLib = readFileSync(join(root, 'lib', 'faststart.js'), 'utf8');
    const vfsLib = readFileSync(join(root, 'lib', 'mp4-vfs.js'), 'utf8');
    const mediaBytesFam = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'media-bytes.js'), 'utf8');
    // 服务面与接线面的源文本就地读：本文件别处的同名常量声明在更后面（TDZ）。
    const serveLib = readFileSync(join(root, 'lib', 'serve.js'), 'utf8');
    // ⚠️ 合成宿主面：门面 + 内核段 + P0 拆出的模块。**不要**只读 lib/index.js ——
// 判据自己的纪律是"每新增一个从 apply() 拆出的模块必须加进来"，否则该模块里的接线会被误报丢失。
// 例：`createMp4VfsKit({ appendDiagLine })` 随 P0 库化搬进 lib/kernel/host-session.js。
const hostLibComposed = ['lib/index.js',
  ...readdirSync(join(root, 'lib', 'kernel')).filter((f) => f.endsWith('.js')).map((f) => 'lib/kernel/' + f),
  'lib/mp4-vfs.js', 'lib/faststart.js', 'lib/diag-trace.js']
  .map((f) => { try { return readFileSync(join(root, f), 'utf8'); } catch { return ''; } }).join('\n');
const hostLib = hostLibComposed;
    check('① 视频字节布局：同一 token 钉住同一份布局，且"搬家"改为服务期合成（磁盘 0、不跑 ffmpeg）',
      faststartLib.includes('function pinnedFaststartVariant(')
      && faststartLib.includes('const MEDIA_CHOICE_PIN = new Map();')
      // 钉子命中必须**续期**（审计）：循环壁纸一次播放远超 TTL，固定窗口会在
      // 会话中途（seek/重缓冲触发新 Range 请求时）换字节布局。
      && faststartLib.includes('pin.at = now;')
      && /pinnedFaststartVariant\(abs, token, log\)/.test(mediaBytesFam)
      && /serveLayout\(pick\.layout, pick\.abs, req, res, method === 'HEAD'\)/.test(mediaBytesFam)
      // 布局数学：moov 搬 mdat 前 + 两条 chunk 偏移表整体平移（缺一条就不是"等价搬家"）。
      && vfsLib.includes('export function analyzeMp4Layout(')
      // moov 上限：钉"值本身 + 强制执行点"，而不是 export 关键字（该常量本轮起不再对外导出：零消费者）。
      && /const MP4_VFS_MAX_MOOV_BYTES = 8 \* 1024 \* 1024;/.test(vfsLib)
      && /moov\.size > MP4_VFS_MAX_MOOV_BYTES\) return \{ kind: 'none', reason: 'moov-too-big' \};/.test(vfsLib)
      && vfsLib.includes("'stco'") && vfsLib.includes("'co64'")
      && vfsLib.includes('mdat.start')
      // 服务期合成：段表 → Range 切片（单段文件/内存段/跨段三条路都要在）。
      && serveLib.includes('function serveLayout(')
      && serveLib.includes('function layoutRangeStream(')
      // 接线：分析器先建、喂给 faststart；启动时一次性回收旧版落盘副本。
      && hostLib.includes('createMp4VfsKit({ appendDiagLine })')
      && hostLib.includes('sweepLegacyFaststartVariants()')
      // 负对照（防止旧实现留着让上面判据蒙过去）：落盘副本那条路整条消失。
      && !/'-c', 'copy', '-movflags', '\+faststart'/.test(faststartLib)
      && !faststartLib.includes('FASTSTART_CACHE_MAX_BYTES')
      && !faststartLib.includes('touchFaststart(')
      && !/serveFile\(fast \|\| abs/.test(mediaBytesFam)
      // 虚拟布局这条路**只读不写**：不落盘、不起进程（磁盘 0 与"CI 无 ffmpeg 也能跑"都靠这条）。
      && !/\bffmpeg\b/i.test(stripComments(vfsLib))
      && !/writeFileSync|createWriteStream|spawn\(/.test(stripComments(vfsLib)));
    check('实时管线的视频分支委托给通道，而不是自己下判据',
      LIVE.includes('return videoContentReady(video);'));
    // ── 视频通道的**符号围栏**（目标 ①：先造判据再搬家）──────────────────────────
    // 通道的价值就是"实时专属的东西一件都不过去"。搬家期间它是安全网：每搬一块进来，
    // 立刻检查这块有没有把实时符号带过来。两个方向都要防：
    //   · 围栏 —— 通道文件里不得出现清单里的任何符号；
    //   · **反空转地板** —— 清单里的符号必须仍真实存在于实时模块（否则有人改名之后，
    //     围栏就成了"查一堆不存在的名字"，永远绿）。
    const CHANNEL_FILES = ['../src/wallpaper/video-layer.js', '../src/wallpaper/layer-core.js'];
    const LIVE_ONLY = [
      'liveRenderEnabled', 'liveRenderUrl', 'applyLiveControls', 'startLiveWatch', 'stopLiveWatch',
      'liveFail', 'liveFrameEl', 'buildLivePoster', 'scheduleLiveMount', 'createLiveFrame',
      'cancelLiveMount', 'retainFrameBytes', 'releaseFrameBytes', 'paintFrame',
      'probeWallpaperOnScreen', 'layerContentReady', 'armLayerContentReveal', 'livePipelineNow',
      'migrateStaleLiveFailures', 'scheduleLiveFrameBackfill',
    ];
    const srcOf = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
    // ⚠️ **先剥注释再扫**（本仓 ADR-0006 规矩 ⑦）：⑥ 之后视频通道里会出现
    // 「实时管线只留一次委托」这类注释，注释里提到符号名不算引用。
    // 剥注释走**共享的字符串感知实现**（文件顶部的 `stripComments` 就是它）——
    // 这里不要再写第二份朴素正则：块注释正则会把字符串里的 `/*` 也吃掉
    //（docs 档的 verify-module-layout 专门判这一条，实测曾因这份本地副本判红）。
    const hits = (text) => LIVE_ONLY.filter((s) => new RegExp('\\b' + s + '\\b').test(stripComments(text)));
    const offenderList = [];
    for (const rel of CHANNEL_FILES) {
      for (const s of hits(srcOf(rel))) offenderList.push(rel + String.fromCharCode(58) + s);
    }
    check('围栏：视频通道不引用任何实时专属符号（' + CHANNEL_FILES.length + ' 文件 × ' + LIVE_ONLY.length + ' 符号）',
      offenderList.length === 0, offenderList.join(', ') || '干净');
    check('反空转：清单里的符号仍真实存在于实时模块（改名后围栏不许退化成查空名单）',
      hits(liveText()).length === LIVE_ONLY.length,
      '实时模块命中 ' + hits(liveText()).length + '/' + LIVE_ONLY.length);
    check('negative control: 通道里塞进任一实时符号都会被同一函数判出',
      hits('const u = liveRenderUrl(sel); const f = () => armLayerContentReveal();').length === 2
      && hits('const u = myOwnRenderUrl(sel);').length === 0);
    // ⑦ 名单**显式钉住**：恰好是视频通道的两个文件（通道本体 + 共用核心），且不含 ④ 已
    // 并入的 transcode.js —— 免得以后"扩容"成一份过期名单（那种名单会静静地不再看守）。
    check('⑦ 围栏名单恰好覆盖视频通道（通道 + 共用核心，不含已并入的 transcode.js）',
      CHANNEL_FILES.length === 2
      && CHANNEL_FILES.includes('../src/wallpaper/video-layer.js')
      && CHANNEL_FILES.includes('../src/wallpaper/layer-core.js')
      && !CHANNEL_FILES.some((f) => f.includes('transcode')));
  }
    // 搬移要**真的发生**：符号在核心里有定义，且原处不再有副本（否则只是复制一份、
    // 两条通道各留一个 —— 改一边另一边不动，那比不搬更坏）。
    const coreSrc = readFileSync(new URL('../src/wallpaper/layer-core.js', import.meta.url), 'utf8');
    const liveSrc = liveText();
    const movedBlocks = ['nudgeWallpaperRepaint', 'onScreenBrief', 'retireFadingLayer', 'startLayerTransition', 'layerKeyDiff', 'switchTransitionOf', 'releaseLayerMedia', 'openRotationAudioGate', 'mediaFramesOf',
      'scheduleFadingLayerRemoval', 'applyInlineStyle'];
    const defsInFile = (text, n) => (text.match(new RegExp('^(?:function\\s+' + n + '\\s*\\(|(?:const|let|var)\\s+' + n + '\\s*=)', 'gm')) || []).length;
    check('共用核心真的持有搬过来的块，且实时管线里不再有副本（' + movedBlocks.length + ' 个符号）',
      movedBlocks.every((n) => defsInFile(coreSrc, n) === 1 && defsInFile(liveSrc, n) === 0),
      movedBlocks.map((n) => n + ':' + defsInFile(coreSrc, n) + '/' + defsInFile(liveSrc, n)).join(' '));
    // ③ 的搬移同理：视频档的媒体构建必须在**视频通道**里，media-prep 只留委托。
    const prepSrc = readFileSync(new URL('../src/media-prep.js', import.meta.url), 'utf8');
    const videoSrc = readFileSync(new URL('../src/wallpaper/video-layer.js', import.meta.url), 'utf8');
    check('③ 视频档的媒体构建在视频通道里，media-prep 里不再有副本（只剩委托）',
      defsInFile(videoSrc, 'buildVideoMedia') === 1
      && defsInFile(prepSrc, 'buildVideoMedia') === 0
      && prepSrc.includes('buildVideoMedia(sel, fitClass)'),
      'video=' + defsInFile(videoSrc, 'buildVideoMedia') + ' prep=' + defsInFile(prepSrc, 'buildVideoMedia'));
    // ⚠️ 实测回归：提取 buildVideoMedia 时切分器的**末端排他**把分支最后一行切掉了，
    // 而那行正是 `.we-media` / `.we-media--fit` 类名的来源 ⇒ 视频只显示左上角、占不满屏。
    // 这条把"两条腿都要挂类名"钉住（Edge 腿挂的是镜像 canvas，非 Edge 腿挂 <video>）。
    const videoFn = (videoSrc.match(/function buildVideoMedia\s*\([\s\S]*?\n\}/) || [])[0] || '';
    check('③ 视频档两条腿都挂了类名（we-media--canvas + fitClass / we-media + fitClass）',
      videoFn.includes('canvas.className = \"we-media we-media--canvas\" + fitClass;')
      && videoFn.includes('media.className = \"we-media\" + fitClass;'));
    // #363：Firefox 会把 <video> 的浏览器原生菜单（画中画 / 另存为 / 投屏）弹在壁纸上。
    // 判据两半同时在场：抑制函数自己真的挂 contextmenu → preventDefault，且 buildVideoMedia
    // 在**建层时**对两条腿共用的那个 media 调用一次（Edge 的屏外解码腿也是同一个元素）。
    const videoCtxGuard = (text) => /function suppressVideoContextMenu\(media\)[\s\S]*?addEventListener\("contextmenu"/.test(text)
      && /suppressVideoContextMenu\(media\);/.test(text);
    check('③ 视频壁纸抑制浏览器原生右键菜单（#363），且建层时挂上',
      videoCtxGuard(videoSrc) && videoFn.includes("suppressVideoContextMenu(media);"));
    check('③ 负对照：监听事件名被改掉（等于没抑制）时同一条判据必须判红',
      videoCtxGuard(videoSrc.replace('addEventListener("contextmenu"', 'addEventListener("we-noop"')) === false);
    // ⚠️ 实测回归（Edge 里「视频壁纸切换无反应」）：切层闸门的镜像画布分支被写成
    // "有画布 ⇒ 判否"，本意是"等 weDrawFrame 画上第一笔" —— 但画笔的留痕（canvas.dataset.weDrawn）
    // 从来没被读，首笔落下时回调的 recheck 又撞回同一条判据 ⇒ Edge 腿的放行条件**永远不成立**，
    // 15s 停滞上限一到旧壁纸永久留屏。两半必须同时在场且指向同一留痕。
    const liveSrcForGate = liveText();
    const clientSrcForGate = clientText();
    const canvasGateOk = (src) => /mirror\.dataset && mirror\.dataset\.weDrawn === "1"/.test(src)
      && !/if \(node\.querySelector\("canvas\.we-media--canvas"\)\) return false;/.test(src);
    check('③ 镜像画布的放行读画笔留痕（weDrawn）：闸门读它、weDrawFrame 写它，两半同时在场',
      canvasGateOk(liveSrcForGate) && /canvas\.dataset\.weDrawn = "1";/.test(clientSrcForGate),
      'gate=' + canvasGateOk(liveSrcForGate) + ' draw=' + /canvas\.dataset\.weDrawn = "1";/.test(clientSrcForGate));
    check('③ 负对照：退回"有画布就判否"的旧形态（首笔也放不出去），同一条判据必须判红',
      canvasGateOk(liveSrcForGate.replace('return !!(mirror.dataset && mirror.dataset.weDrawn === "1");', 'return false;')) === false);
    // ── ② 帧率上限的判据是「上限能不能真的降帧」─────────────────────────────────
    // 设计口径：上限存在的唯一目的是压 GPU 解码占用（Video Decode 随帧率上升）。
    // 所以只有"源帧率高于上限"才值得整片重编码；源帧率 ≤ 上限时转码纯属白烧。
    // ⚠️ 曾经把"原生可解"当免转条件（修）：4K120 的 H.264 既原生可解、
    // 又远高于上限 ⇒ 帧率上限在实际在用的 mp4 上一律失效、只剩一句面板文案。
    // 判据（三态都钉住）：帧率已知且高于上限 ⇒ 转；已知且不高于 ⇒ skip；**未知**才轮到
    // "原生可解就别盲转"这条成本护栏。
    check('② 抽帧决策看「上限能否真降帧」：高于上限才转、不高于则 skip、未知才用原生可解护栏',
      videoSrc.includes('function capNeedsTranscode(')
      && videoSrc.includes('const FPS_CAP_TOLERANCE = 1;')
      && videoSrc.includes('return src > cap + FPS_CAP_TOLERANCE;')
      && videoSrc.includes('if (need === false) {')
      && videoSrc.includes('if (need === null && isNativelyPlayableSource(mi, selection.url, selection.mediaExt)) {')
      && videoSrc.includes('selection.transcodeState = "skipped";')
      && videoSrc.includes('selection.transcodeState = "native";')
      // 不许出现"原生可解 ⇒ 直接不转"的裸条件块（它就是帧率上限失效的原因）；由下面那条 `②`
      // 的 `OLD_NATIVE_EXEMPT_RE` **正反两向**钉住（真源码必须不命中 + 该形态样本必须命中）。
      // 这里不照抄逐字散文串：换个缩进/换行就匹配不上，而且从不检验判据本身有没有牙。
      );
    check('② 正对照：判定只认原生容器/编码（mkv 之类的非原生容器不在白名单里）',
      videoSrc.includes('NATIVE_SRC_EXT') && videoSrc.includes('NATIVE_CODEC_RE')
      && /mp4\|m4v\|webm/.test(videoSrc)
      && !/NATIVE_SRC_EXT = \/[^/]*mkv/.test(videoSrc));
    // 「原生可解 ⇒ 免转」的**缺陷形态** = 一段**没有 `need === null` 前置**的裸条件块，块内先 revert、
    // 再把状态写成 "native"。这条判据**正反两向都用同一个正则**：照抄逐字散文串既容易被缩进/换行
    // 骗过，也**从不检验判据自己有没有牙**。
    //   阳性 = 真源码（该形态不得存在 ⇒ 必须不命中）；阴性 = 该形态样本（正则没坏 ⇒ 必须命中）。
    const OLD_NATIVE_EXEMPT_SAMPLE = 'if (isNativelyPlayableSource(mi, selection.url, selection.mediaExt)) {\n'
      + '    if (video.dataset.weTranscoded) revertTranscodedVideo(video);\n'
      + '    selection.transcodeReady = null;\n'
      + '    selection.transcodeState = "native";';
    const OLD_NATIVE_EXEMPT_RE = /if \(isNativelyPlayableSource\(mi, selection\.url, selection\.mediaExt\)\) \{[\s\S]*?revertTranscodedVideo\(video\);[\s\S]*?transcodeState = "native";/;
    check('② 负对照：把"原生可解"重新写成免转条件会被同一条判据判出（同一条正则扫真源码必须不命中）',
      videoSrc.includes('function capNeedsTranscode(')
      && OLD_NATIVE_EXEMPT_RE.test(OLD_NATIVE_EXEMPT_SAMPLE)
      && !OLD_NATIVE_EXEMPT_RE.test(videoSrc));
    // 容器**必须**能拿到真实后缀：媒体 URL 是 `/media/<base64url>`，路径里没有扩展名 ——
    // 只靠 URL 判会**恒为假**（实测回归：设了帧率上限时每次切换仍跑整片重编码）。
    // 两端各钉一条：宿主把 mediaExt 发出来、客户端把它接进 selection 再传进判据。
    // ⚠️ `mediaExt:` 的**产出点**已随清单构建族搬进 `lib/inventory.js`（§★ W-B B1）；
    //    `extOf` 的**真源**在本分支是叶子 `lib/fs-paths.js`（F 接线后扫描族改为**注入**它，
    //    见 `lib/wallpaper-scan.js` 文件头）—— 这一行是**落点更正**：它原先按"上游把 extOf 定义在
    //    扫描族内部"的形状指 `lib/wallpaper-scan.js`，判的仍是同一条不变量（`extOf` 的声明存在），
    //    不是放宽。
    check('② 真实容器由宿主给、客户端接（mediaExt 全链路在场）',
      readFileSync(join(root, 'lib', 'inventory.js'), 'utf8').includes('mediaExt: w.fileAbs ? extOf(w.fileAbs) : null,')
      && readFileSync(join(root, 'lib', 'fs-paths.js'), 'utf8').includes('function extOf(p)')
      && videoSrc.includes('const e = String(ext || "").toLowerCase();')
      && videoSrc.includes('NATIVE_EXT_SET')
      && readFileSync(join(root, 'src', 'media-prep.js'), 'utf8').includes('selection.mediaExt = w.mediaExt || null;'));
    // ── ⑤ 派发化：视频的转码触发归视频通道（syncLayers 不再直呼它）──────────────
    // 原来这 3 行是视频档在实时管线里**唯一的类型专属逻辑**，现在它只委托。
    check('⑤ 转码触发归视频通道（live-layer 只委托，不再直呼 maybeUpgradeToTranscoded）',
      videoSrc.includes('function videoChannelAfterLayerBuild(')
      && /videoChannelAfterLayerBuild\(video, selection\);/.test(liveSrc)
      && !/maybeUpgradeToTranscoded\(video, selection\.url/.test(liveSrc));
    // ── ⑥ 反向探针：视频档的放行**不经过实时管线的闸门机器** ──────────────────
    const liveSrcNow = liveText();
    check('⑥ 视频档的放行机器归视频通道（实时管线只留一次委托）',
      videoSrc.includes('function armVideoChannelReveal(')
      && /armVideoChannelReveal\(video, recheck, giveUp\);/.test(liveSrcNow)
      && !/probeVideoPoster\(video, recheck, giveUp\)/.test(liveSrcNow)
      && !/VIDEO_POSTER_BUDGET_MS/.test(liveSrcNow));

  check('live-layer.js 已登记进 INLINE_MODULES 且在产物里只有一份',
    /file:\s*'src\/live-layer\.js'/.test(build)
    && (bundle.match(/function syncLayers\(\)/g) || []).length === 1);
  // 阴性侧把变异喂进**上一条用的同一个正则**：把登记行里的模块名换成没登记过的 `src/nope.js`，
  // 同一条判据必须命中（而不是只在常量自比里恒真）。
  const moduleRegistered = (text) => /file:\s*'src\/live-layer\.js'/.test(text);
  check('negative control: 未登记的模块名会被判出',
    moduleRegistered(build) && /file:\s*'src\/nope\.js'/.test(build.replace("'src/live-layer.js'", "'src/nope.js'")));
  // ── 点击效果与拖尾效果（「扩展」二号模块）：A3 起**整族搬进子包 packages/fx** ──────
  // 口径翻了：不再是"登记进主 bundle 的 INLINE_MODULES"，而是"**不在主产物里、只住在自己的
  // 子包产物里**"。子包行由宿主按 cordis.patch.yml 的行名加载，它的浏览器半边由
  // packages/fx/lib/client.fx.js 提供（__ModuleLoader__.load({ id: <子包真名> })）。
  // 主产物零残留是这条的重点：两份同样实现 = 两个 rAF 各画各的、指针各记一份轨迹。
  const fxProduct = readFileSync(SUB_FX_PRODUCT, 'utf8');
  const countOnce = (text, needle) => text.split(needle).length - 1;
  // ⚠️ 判「不在 INLINE_MODULES 里」必须**切片**：build 文本里还有别的 `file:` 登记（构建器的
  //   INLINE_MODULES 之外，子包配方是同名文件住在子目录）—— 拿整份文本判会恒红。
  const inlineText = build.slice(build.indexOf('const INLINE_MODULES = ['), build.indexOf('\n];', build.indexOf('const INLINE_MODULES = [')));
  const subRecipes = subpackageRecipes();
  // 登记面判据：子包配方必须真的读到（读空 = T2 前的旧写法在 T2 之后的事故模式）。
  check('子包构建配方在盘且读得出来（登记面判据不许静默跳过 · 逐包 client.build.json）',
    subRecipes.broken.length === 0 && subRecipes.dirs.length >= 2,
    subRecipes.broken.length
      ? '读不出：' + subRecipes.broken.join(' ')
      : '读到 ' + subRecipes.dirs.length + ' 份：' + subRecipes.dirs.join(' '));
  check('negative control: 配方登记面判据引号不敏感且有牙（JSON 双引号 / 旧 JS 单引号同判；没登记的模块名判红）',
    registersFile('{ "file": "src/fx-layer.js" }', 'src/fx-layer.js')
    && registersFile("{ file: 'src/fx-layer.js' }", 'src/fx-layer.js')
    && !registersFile('{ "file": "src/fx-layer.js" }', 'src/nope.js'));
  check('fx-layer.js / ext-fx.js 已搬出主 bundle（零残留 · 只住在 packages/fx/lib/client.fx.js）',
    !/file:\s*'src\/fx-layer\.js'/.test(inlineText) && !/file:\s*'src\/ext-fx\.js'/.test(inlineText)
    // 正面证据：两处必须**登记在子包配方**里（否则子包产物从哪来）。配方是 JSON ⇒ 引号不敏感同判。
    && registersFile(subRecipes.text, 'src/fx-layer.js') && registersFile(subRecipes.text, 'src/ext-fx.js')
    && !bundle.includes('function syncFxLayer()') && !bundle.includes('function renderFxIsland(')
    && countOnce(fxProduct, 'function syncFxLayer()') === 1
    && countOnce(fxProduct, 'function disposeFxLayer()') === 1
    // 帧循环只有一条：混回两份就是两个 rAF 各画各的。
    && countOnce(fxProduct, 'function fxFrame()') === 1
    && countOnce(fxProduct, 'function renderFxIsland(ctx)') === 1
    && fxProduct.includes('fxColorMode')
    // 产物自己是**按子包真名**注册的（与 patch 行名逐字相等）—— 名不对 ⇒ 客户端 require 不到。
    // 两段分开判：产物头是跨行的（load({ \n \t id: "<包名>"）—— 合成一行会认不中。
    && fxProduct.includes('__ModuleLoader__.load({')
    && fxProduct.includes('id: "dsh-plugin-wallpaper-engine-fx"'));
  // ── 3D 效果（「扩展」三号模块）：同上，整族搬进 packages/parallax ──────────────────
  // 与前两族不同的设计要点：行为层**不建 DOM**（只写 CSS 变量）——"顺手 appendChild 一版"
  // 是最容易走偏的写法，所以在**产物**层面断言它没有建 DOM 的痕迹（变量型行为层是它的要点）。
  const parallaxProduct = readFileSync(SUB_PARALLAX_PRODUCT, 'utf8');
  check('parallax-layer.js / ext-parallax.js 已搬出主 bundle（零残留 · 只住在 packages/parallax/lib/client.parallax.js）',
    !/file:\s*'src\/parallax-layer\.js'/.test(inlineText) && !/file:\s*'src\/ext-parallax\.js'/.test(inlineText)
    // 正面证据同上：登记在子包配方里（引号不敏感）。
    && registersFile(subRecipes.text, 'src/parallax-layer.js') && registersFile(subRecipes.text, 'src/ext-parallax.js')
    && !bundle.includes('function syncParallaxLayer()') && !bundle.includes('function renderParallaxIsland(')
    && countOnce(parallaxProduct, 'function syncParallaxLayer()') === 1
    && countOnce(parallaxProduct, 'function disposeParallaxLayer()') === 1
    // 位移只有一条帧循环：混回两份就是两个 rAF 各追各的目标，CSS 变量来回打架。
    && countOnce(parallaxProduct, 'function parallaxFrame(') === 1
    && countOnce(parallaxProduct, 'function renderParallaxIsland(ctx)') === 1
    && parallaxProduct.includes('parallaxSmooth')
    && !parallaxProduct.includes('parallaxHost')
    && parallaxProduct.includes('id: "dsh-plugin-wallpaper-engine-parallax"'));
  // 负对照：两侧都要有牙 —— ① 登记被加回 INLINE_MODULES；② 子包产物里少一份实现。
  check('negative control: 登记被加回 INLINE_MODULES ⇒ 同一条判据判红',
    !/file:\s*'src\/fx-layer\.js'/.test(inlineText)
    && /file:\s*'src\/fx-layer\.js'/.test(inlineText.replace('const INLINE_MODULES = [', "const INLINE_MODULES = [\n  { file: 'src/fx-layer.js' },")));
  check('negative control: 子包产物少一份实现 ⇒ 同一条判据判红（抽掉一处函数声明）',
    countOnce(fxProduct, 'function disposeFxLayer()') === 1
    && countOnce(fxProduct.split('function disposeFxLayer()').join('function goneDispose()'), 'function disposeFxLayer()') === 0);
  // ── 自定义会话头像（「扩展」页签**第一个**模块）：装饰层 + 扩展岛同样是两条登记 ──
  //    它跟另三个模块的关键差别是**它动宿主的会话 DOM**（给消息行补头像节点）——
  //    所以"产物里只有一份"在这里更要紧：两份注入逻辑就是同一行补两个头像。
  check('avatar-layer.js 已登记进 INLINE_MODULES 且在产物里只有一份',
    /file:\s*'src\/extensions\/avatar-layer\.js'/.test(build)
    && (bundle.match(/function syncAvatarLayer\(\)/g) || []).length === 1
    && (bundle.match(/function disposeAvatarLayer\(\)/g) || []).length === 1
    // 补头像只有一条路径（行标记 + 节点填充都在它里），混回两份 = 一行补两个头。
    && (bundle.match(/function avatarDecorateRow\(/g) || []).length === 1
    && (bundle.match(/function avatarFillNode\(/g) || []).length === 1);
  check('ext-perf.js 已登记进 INLINE_MODULES 且在产物里只有一份',
    /file:\s*'src\/extensions\/ext-perf\.js'/.test(build)
    && (bundle.match(/function renderPerfIsland\(ctx\)/g) || []).length === 1
    && bundle.includes('PERF_EXTENSION_MODULE')
    && bundle.includes('weRegisterExtensionModule("perf", PERF_EXTENSION_MODULE)'));
  check('ext-avatar.js 已登记进 INLINE_MODULES 且在产物里只有一份',
    /file:\s*'src\/extensions\/ext-avatar\.js'/.test(build)
    && (bundle.match(/function renderAvatarIsland\(ctx\)/g) || []).length === 1
    && bundle.includes('avatarRadius') && bundle.includes('avatarUserImage')
    // A3 起**不再**断言"三项写在同一张静态数组里"：avatar 仍住主包，fx / parallax 各住自己的
    // 子包产物，屏上顺序由共享注册表按描述符 order 排（见下面那批注册表判据）。
    && bundle.includes('weRegisterExtensionModule("avatar", AVATAR_EXTENSION_MODULE)'));
  // ── 扩展页签的**注册表**契约（A3 起跨三份 bundle）──────────────────────────────
  // 三份产物（主 + packages/fx + packages/parallax）的并集恰好注册这三项；屏上顺序**只**由
  // 描述符的 order 决定（三份 bundle 的求值顺序不保证，静态数组序不是契约 —— §6.2 显式键集）。
  const regIds = Array.from((bundle + '\n' + fxProduct + '\n' + parallaxProduct)
    // 两种拼写都要认：宿主注入的显式键是 registerExtensionModule（小写 r），
    // 包内的冻结表函数是 weRegisterExtensionModule（大写 R）—— 只认一种就会漏掉某一侧。
    .matchAll(/[Rr]egisterExtensionModule\(\s*['"]([\w-]+)['"]/g)).map((m) => m[1]);
  const unionIds = (ids) => Array.from(new Set(ids)).sort().join(',') === 'assistant-bubble,avatar,chat-mascot,fx,parallax,perf';
  check('扩展模块 id 三份产物并集恰好六项（avatar · perf · assistant-bubble · chat-mascot 主包 / fx · parallax 各自子包）',
    unionIds(regIds), regIds.join(',') || '一处注册调用都没找到');
  check('negative control: 并集少一项 / 多一项都判红（同一份判据函数）',
    !unionIds(['fx', 'parallax']) && !unionIds(regIds.concat(['zzz'])));
  check('panel-tabs 的 extensionModules() 只问注册表（不留静态清单 —— 跨包顺序不是契约）',
    /function extensionModules\(\) \{\s*\n?\s*return weExtensionModules\(\);/.test(tabsHubSrc));
  // 顺序的真源 = **描述符声明的 order**（avatar=1 / fx=2 / parallax=3），不是任何数组序。
  // 行为侧的排序在挂载台里由 installExtensionRegistry() 再判一次（乱序登记）。
  const orderOfModule = (text, name) => {
    const i = text.indexOf('const ' + name + ' = {');
    if (i < 0) return null;
    const m = /order:\s*(\d+)/.exec(text.slice(i, i + 4000));
    return m ? Number(m[1]) : null;
  };
  const avatarExtSrc = readFileSync(join(root, 'src', 'extensions', 'ext-avatar.js'), 'utf8');
  const fxExtSrc = readFileSync(subFxFile('ext-fx.js'), 'utf8');
  const parExtSrc = readFileSync(subParallaxFile('ext-parallax.js'), 'utf8');
  const perfExtSrc = readFileSync(join(root, 'src', 'extensions', 'ext-perf.js'), 'utf8');
  check('屏上顺序 = 描述符的 order（chat-mascot 0 排最上方 / avatar 1 / fx 2 / parallax 3 / perf 4）· 不靠数组序',
    orderOfModule(tabsHubSrc, 'CHAT_MASCOT_EXTENSION_MODULE') === 0
    && orderOfModule(avatarExtSrc, 'AVATAR_EXTENSION_MODULE') === 1
    && orderOfModule(fxExtSrc, 'FX_EXTENSION_MODULE') === 2
    && orderOfModule(parExtSrc, 'PARALLAX_EXTENSION_MODULE') === 3
    && orderOfModule(perfExtSrc, 'PERF_EXTENSION_MODULE') === 4
    && bundle.includes('weRegisterExtensionModule("chat-mascot", CHAT_MASCOT_EXTENSION_MODULE)'),
    [orderOfModule(tabsHubSrc, 'CHAT_MASCOT_EXTENSION_MODULE'),
      orderOfModule(avatarExtSrc, 'AVATAR_EXTENSION_MODULE'),
      orderOfModule(fxExtSrc, 'FX_EXTENSION_MODULE'),
      orderOfModule(parExtSrc, 'PARALLAX_EXTENSION_MODULE'),
      orderOfModule(perfExtSrc, 'PERF_EXTENSION_MODULE')].join('/'));
  // ── 面板页签（C）：渲染器只在 panel-tabs.js，且**只从一个参数取外界** ──
  const TAB_FNS = ['renderWallpaperTab', 'renderAppearanceTab', 'renderAudioTab',
    'renderEffectsTab', 'renderAdvancedTab', 'renderExtensionsTab',
    'renderAboutTab'];
  check('页签渲染器只在 src/panel-tabs.js（client.js 不留第二份）',
    TAB_FNS.every((n) => !new RegExp('function ' + n + '\\s*\\(').test(src))
    && TAB_FNS.every((n) => tabsHubSrc.includes('function ' + n + '(ctx) {')));
  // 每个渲染器的**首行**必须是 `const { … } = ctx;` —— "要什么"写在签名处，
  // 而不是靠闭包默默捕获（这正是这一刀的意义；也防止后来人图省事把捕获加回去）。
  const tabBodies = tabsHubSrc.split(/^ {2}function (render\w+Tab)\(ctx\) \{$/m).slice(1);
  const noCtxLine = [];
  for (let i = 0; i < tabBodies.length; i += 2) {
    const fn = tabBodies[i], body = tabBodies[i + 1] || '';
    if (!/^\s*\n\s*const \{[^}]*\} = ctx;/.test(body)) noCtxLine.push(fn);
  }
  check('每个页签首行都从 ctx 解构（不许再靠闭包捕获）', noCtxLine.length === 0,
    noCtxLine.join(' ') || TAB_FNS.length + ' 个页签都显式取外界');
  // ── 外观页五节的**默认开合**（二次修订的用户口径，**必须源码级判**）──────────
  //    用户口径：侧边栏「**后面三个默认隐藏**」、设置页「**全部开启**但也支持隐藏」。
  //    ⚠️ 为什么不能靠渲染用例：那些用例是**直接调渲染器**（隔离测试），默认值住在**面板组件**
  //    里（`readQpOpen` / `readSavedPickerOpen` 的default 参数）—— 隔离测试**看不见默认值**。
  //    这正是上一轮"拉宽没生效"那类错误的同一形状（隔离绿、真实链路断），所以这里读源码钉住。
  //    顺序与设置页同序：细节 / 主题预设 / 玻璃 UI / 侧边栏圆角 / 全局 UI 配色 / 全局字体
  //    （「主题预设」只在设置页画 ⇒ 只有设置页这半边判据，没有侧栏的 QP 键）。
  {
    // 某一档里某个键的**实际默认值**：看它的读调用写的是 `true` 还是 `false`。
    // ⚠️ 不要去猜调用形态（第一版用"调用点后 200 字符内找 return true"—— 而设置页的
    //    `React.useState(readSavedPickerFontOpen)` **根本没有括号**，于是全都判成"收起"，
    //    7 条假红）。改成两件事分开验：**读函数的语义**（下面单独验）+ **传进去的默认值**。
    const qpDefault = (key) => (new RegExp('readQpOpen\\(\\s*' + key + '\\s*,\\s*true\\s*\\)').test(qpSrc)
      ? true
      : (new RegExp('readQpOpen\\(\\s*' + key + '\\s*,\\s*false\\s*\\)').test(qpSrc) ? false : null));
    const sidebarDefaults = [
      ['玻璃材质', 'QP_GLASS_UI_OPEN_KEY', true],
      ['区域玻璃', 'QP_GLASS_ZONES_OPEN_KEY', true],
      ['细节', 'QP_DETAIL_OPEN_KEY', false],
      ['侧边栏圆角', 'QP_CORNERS_OPEN_KEY', false],
      ['全局 UI 配色', 'QP_UI_COLOR_OPEN_KEY', false],
      ['全局字体', 'QP_FONT_OPEN_KEY', false],
    ];
    for (const [name, key, want] of sidebarDefaults) {
      const got = qpDefault(key);
      check('侧边栏「' + name + '」默认' + (want ? '展开' : '隐藏') + '（精简首屏：仅玻璃核心默认展开）',
        got === want, '实测 ' + (got === null ? '（读不到默认值）' : got ? '展开' : '隐藏'));
    }
    check('侧边栏：玻璃材质与区域玻璃默认展开，低频四节默认隐藏',
      sidebarDefaults.every(([, key, want]) => qpDefault(key) === want),
      sidebarDefaults.map(([n, key]) => n + '=' + (qpDefault(key) ? '展开' : '隐藏')).join(' '));
    // 「详细玻璃调节」是**子门**（管玻璃节内部的高级行），与整节门不是一回事 ⇒ 默认仍收起。
    check('侧边栏「详细玻璃调节」子门默认收起（它与整节门不是一回事）',
      qpDefault('QP_GLASS_DETAIL_KEY') === false, '默认 ' + (qpDefault('QP_GLASS_DETAIL_KEY') ? '展开' : '收起'));
    // 设置页：高频三节（主题预设 / 玻璃材质 / 区域玻璃）默认展开，低频四节默认收起以保持首屏精简。
    const pickerReads = [
      ['主题预设', 'readSavedPickerOpen', 'PICKER_PRESETS_OPEN_KEY', true],
      ['玻璃材质', 'readSavedPickerOpen', 'PICKER_GLASS_UI_OPEN_KEY', true],
      ['区域玻璃', 'readSavedPickerOpen', 'PICKER_GLASS_ZONES_OPEN_KEY', true],
      ['细节', 'readSavedPickerOpen', 'PICKER_DETAIL_OPEN_KEY', false],
      ['侧边栏圆角', 'readSavedPickerOpen', 'PICKER_CORNERS_OPEN_KEY', false],
      ['全局 UI 配色', 'readSavedPickerUiColorOpen', null, false],
      ['全局字体', 'readSavedPickerFontOpen', null, false],
    ];
    for (const [name, reader, key, want] of pickerReads) {
      const body = fnBody(src, reader);
      const wired = key
        ? (new RegExp('usePickerSectionOpen\\(\\s*' + key + '\\s*,\\s*' + String(want) + '\\s*\\)').test(src)
          && /readSavedPickerOpen\(key,\s*defaultOpen\)/.test(src))
        : true;
      const def = key
        ? (/if\s*\(\s*v\s*===\s*null\s*\)\s*return\s+fallback\s*;/.test(body) ? want : null)
        : (() => {
            const m = body.match(/if\s*\(\s*v\s*===\s*null\s*\)\s*return\s+(true|false)\s*;/);
            return m ? m[1] === 'true' : null;
          })();
      check('设置页「' + name + '」默认' + (want ? '展开' : '收起') + '（精简首屏分层）',
        wired && def === want,
        '接线=' + wired + ' 默认=' + (def === null ? '（读不到 null 分支）' : def ? '展开' : '收起'));
    }
    // ⚠️ 存储语义：**读到 "0" 必须当收起**（用户显式收起过，默认值不许覆盖他的选择）。
    //    两个读函数都必须先判 `=== null`（从没表过态）才吃默认值 —— 这是"改默认值不砸老用户"的
    //    唯一防线：若写成 `!== "0"` 或 `return v === "1" || defaultOpen`，用户以前的收起选择会被
    //    静默抹掉（那正是"改了默认值，用户发现自己的布局被重置"的成因）。
    const qpReadBody = fnBody(qpSrc, 'readQpOpen');
    check('侧边栏读默认：先判 `=== null` 才吃默认值，读到 "0" 一律当收起',
      /===\s*null/.test(qpReadBody) && /===\s*"1"/.test(qpReadBody)
      && !/\|\|\s*defaultOpen/.test(qpReadBody),
      qpReadBody ? '语义正确' : '（解析不出 readQpOpen 函数体）');
    for (const reader of ['readSavedPickerOpen', 'readSavedPickerFontOpen', 'readSavedPickerUiColorOpen']) {
      const body = fnBody(src, reader);
      check('设置页 ' + reader + ' 的存储语义正确（先判 `=== null`）',
        /===\s*null/.test(body) && /===\s*"1"/.test(body), body ? '语义正确' : '（解析不出函数体）');
    }
    // 负对照：把侧边栏「细节」的默认写成 false ⇒ 同一个取默认值的函数必须给出 false（判据有牙）。
    check('negative control: 同一个取默认值的函数对 false 形态给 false',
      qpDefault('QP_CORNERS_OPEN_KEY') === false, '侧边栏圆角 = ' + qpDefault('QP_CORNERS_OPEN_KEY'));
  }
  check('panel-tabs.js 已登记进 INLINE_MODULES 且在产物里只有一份',
    /file:\s*'src\/panel-tabs\.js'/.test(build)
    && (bundle.match(/function renderEffectsTab\(ctx\)/g) || []).length === 1);
}

// host 的 sanitizeSettings 是白名单：漏加 sceneLiveFailures 会让 PUT 上来的
// 失败记忆被丢弃、刷新后记忆消失。
// ── Level E: 三条宿主路由必须各有行为断言 ───────────────────────────────────
// 这三条在 `docs/ROUTE-INDEX.md` 的"零提及"清单里不许出现 ⇒ 拆分 `apply(ctx)` 之前必须
// 补上真实行为断言，否则动它们等于没有安全网。三条都只断言**无副作用的失败路径**：
// 不写宿主持久化配置、不落盘、不依赖本机是否真有封面（否则 CI 会随环境飘）。
{
  const byPath = (p) => routes.find((r) => r.path === '/wallpaper-engine' + p);
  const clientDiag = byPath('/client-diag');
  const uploadDir = byPath('/upload-dir');
  const artwork = byPath('/now-playing/artwork');
  const mediaControl = byPath('/media-control');
  check('/client-diag 已注册（kind=exact）', Boolean(clientDiag) && clientDiag.kind === 'exact');
  check('/upload-dir 已注册（kind=exact）', Boolean(uploadDir) && uploadDir.kind === 'exact');
  check('/now-playing/artwork 已注册（kind=exact）', Boolean(artwork) && artwork.kind === 'exact');
  check('/media-control 已注册（kind=exact）', Boolean(mediaControl) && mediaControl.kind === 'exact');
  if (mediaControl) {
    const MC_HOST = '127.0.0.1:41234';
    const callMediaControl = async (headers, body = '{"action":"play"}') => {
      const req = Readable.from([Buffer.from(body)]);
      req.url = '/wallpaper-engine/media-control';
      req.method = 'POST';
      req.headers = headers;
      const res = fakeRes();
      await mediaControl.handler(req, res);
      if (!res.__state.ended) {
        await new Promise((resolveFn) => {
          const t = setTimeout(resolveFn, 3000);
          res.on('finish', () => { clearTimeout(t); resolveFn(); });
        });
      }
      return res;
    };
    const ctReject = await callMediaControl({ 'content-type': 'text/plain', host: MC_HOST });
    check('/media-control 非 JSON Content-Type ⇒ 415（text/plain 简单请求不能驱动播放器）',
      ctReject.__state.status === 415, 'status=' + ctReject.__state.status);
    const noCt = await callMediaControl({ host: MC_HOST });
    check('/media-control 缺 Content-Type ⇒ 415', noCt.__state.status === 415, 'status=' + noCt.__state.status);
    const crossOrigin = await callMediaControl({ 'content-type': 'application/json', origin: 'https://evil.example', host: MC_HOST });
    check('/media-control 跨源 Origin（JSON 但不同源）⇒ 403', crossOrigin.__state.status === 403,
      'status=' + crossOrigin.__state.status);
    const nullOrigin = await callMediaControl({ 'content-type': 'application/json', origin: 'null', host: MC_HOST });
    check('/media-control Origin: null（不透明源）⇒ 403', nullOrigin.__state.status === 403,
      'status=' + nullOrigin.__state.status);
    const crossSite = await callMediaControl({ 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', host: MC_HOST });
    check('/media-control 无 Origin 但 Sec-Fetch-Site: cross-site ⇒ 403', crossSite.__state.status === 403,
      'status=' + crossSite.__state.status);
    const sameOrigin = await callMediaControl({ 'content-type': 'application/json', origin: 'http://' + MC_HOST, host: MC_HOST });
    let sameOk = false;
    try { sameOk = typeof JSON.parse(sameOrigin.__state.body.toString('utf8')).ok === 'boolean'; } catch { /* leave false */ }
    check('/media-control 同源 Origin（Host 匹配）+ application/json ⇒ 放行到 mediaBackend.control（200）',
      sameOrigin.__state.status === 200 && sameOk, 'status=' + sameOrigin.__state.status);
    const withCharset = await callMediaControl({ 'content-type': 'application/json; charset=utf-8', host: MC_HOST });
    check('/media-control application/json; charset=utf-8 且无 Origin（本地非浏览器调用）⇒ 200',
      withCharset.__state.status === 200, 'status=' + withCharset.__state.status);
  }
  if (clientDiag) {
    const wrongMethod = await runHandler(clientDiag, '/wallpaper-engine/client-diag', {});
    check('/client-diag 非 POST ⇒ 405（早退，不落盘）', wrongMethod.__state.status === 405,
      'status=' + wrongMethod.__state.status);
    // 超限体 ⇒ 413：与客户端半的 64KB 上限对齐，同时钉住"不会把大体读进内存"。
    const big = Readable.from([Buffer.alloc(70 * 1024, 0x41)]);
    big.url = '/wallpaper-engine/client-diag';
    big.method = 'POST';
    big.headers = { 'content-type': 'application/json' };
    const resBig = fakeRes();
    clientDiag.handler(big, resBig);
    await waitRes(resBig);
    check('/client-diag 超 64KB ⇒ 413', resBig.__state.status === 413, 'status=' + resBig.__state.status);
  }
  if (uploadDir) {
    const wrongMethod = await runHandler(uploadDir, '/wallpaper-engine/upload-dir', {});
    check('/upload-dir 非 POST ⇒ 405（不改宿主持久化配置）', wrongMethod.__state.status === 405,
      'status=' + wrongMethod.__state.status);
  }
  if (artwork) {
    const r = await runHandler(artwork, '/wallpaper-engine/now-playing/artwork', {});
    const st = r.__state.status;
    check('/now-playing/artwork 无封面 ⇒ 404 no-artwork；有封面 ⇒ 2xx（绝不 5xx）',
      (st === 404 && r.__state.body.toString('utf8') === 'no-artwork') || (st >= 200 && st < 300),
      'status=' + st);
  }
}

// ⚠️ 门面面 = lib/index.js + **组件行真源**。本分支把媒体桥实现搬进了
// lib/components/media-bridge/**（P2 拆包）→ **P-F 批 1c 出户到 `packages/media-bridge/lib/**`**，
// "中间件优先 / legacy 回落 / 音频已关透传"这些形态住在那儿 ⇒ 只扫门面会误报丢失
// （判据纪律同 hostHalfSrc："拆出的模块必须加进来"）。
const componentMediaSources = ['packages/media-bridge/lib/index.js', 'packages/media-bridge/lib/legacy.js',
  'packages/media-bridge/lib/routes/now-playing.js', 'packages/media-bridge/lib/provision.js',
  'packages/media-bridge/lib/supervisor.js', 'packages/media-bridge/lib/supervisor-protocol.js']
  .map((f) => { try { return readFileSync(join(root, f), 'utf8'); } catch { return ''; } }).join('\n');
// 再补 **P0 拆出的 lib 模块**：这些模块的实现形态（如 upload-dir 的 `up-dir-${name}` 前缀与
// `resolveSceneMainFileP` 解析）本就是"原门面里那段代码"，判据按门面面扫时必须能看到它们。
const p0LibSources = ['lib/upload-dir.js', 'lib/upload-store.js', 'lib/inventory.js', 'lib/cache-dir.js',
  'lib/fs-paths.js', 'lib/we-assets.js', 'lib/media-origin.js', 'lib/startup-sweep.js',
  'lib/shim-seed.js', 'lib/we-props.js']
  .map((f) => { try { return readFileSync(join(root, f), 'utf8'); } catch { return ''; } }).join('\n');
const hostSrc = readFileSync(join(root, 'lib', 'index.js'), 'utf8') + '\n' + componentMediaSources + '\n' + p0LibSources;
/** 壁纸媒体源 + 适配器形态观测：已从 `apply()` 拆出（见 lib/media-origin.js 文件头）。 */
const mediaOriginSrc = readFileSync(join(root, 'lib', 'media-origin.js'), 'utf8');
/** 清单构建族：已从 `apply()` 拆出（见 lib/inventory.js 文件头，工厂 `createInventoryBuilder`）。 */
const inventorySrc = readFileSync(join(root, 'lib', 'inventory.js'), 'utf8');
/** 字节出站套件（载荷账本 / 静态发送 / `/scene-files` 注入）：已从 `apply()` 拆出（见 lib/serve.js 文件头，工厂 `createServeKit`）。 */
const serveSrc = readFileSync(join(root, 'lib', 'serve.js'), 'utf8');
/** faststart 变体子系统（moov 搬家 / 字节布局钉子 / 预热）：已从 `apply()` 拆出（见 lib/faststart.js 文件头，工厂 `createFaststartKit`）。 */
const faststartSrc = readFileSync(join(root, 'lib', 'faststart.js'), 'utf8');
/**
 * 宿主半的**全部实现面** = `lib/index.js` + `lib/routes/*.js` + 从 `apply()` 拆出的独立模块
 *（`lib/media-origin.js` ＋ `lib/inventory.js` ＋ `lib/serve.js` ＋ `lib/faststart.js`）。
 * 路由族 / 逻辑块拆出 `apply(ctx)` 是 P2-11 与 §★ 重构的正常动作 ⇒ 凡断言"宿主仍实现某契约"的
 * 判据必须覆盖这些落点，否则"已搬走"会被误报成"契约丢了"。⚠️ 反过来，断言"某路由**已不在正文**"
 *（如 /diag）的判据必须继续只用 `hostSrc` —— 拿扩面集合去检查"不在"，会把搬走的代码判成还在。
 * ⚠️ 每新增一个"从 apply() 拆出的独立模块"，此处**必须**同步加进来，否则该模块里的契约会被误报丢失。
 */
// ⚠️ 扫描面 = 门面 + P0 拆出的独立模块 + 路由族。**每新增一个从 apply() 拆出的模块必须加进来**
//（本判据自己的纪律，见上方注释）—— 漏加会让该模块里的契约被**误报为丢失**。
// 例：`traceMediaRequests` 随 P0 库化搬进 lib/diag-trace.js，而本数组原先只读门面与路由族，
// 于是"双挂载"那条判据的第四个条件恒 false（形态在、扫描面不在 ⇒ 假红）。
const extraHostHalfSources = [
  'lib/diag-trace.js', 'lib/cache-dir.js', 'lib/http-lifecycle.js', 'lib/shim-seed.js',
  'lib/startup-sweep.js', 'lib/we-assets.js', 'lib/media-origin.js',
  // S5b 刀1：`we-assets` 路由族已出户到壁纸子包 —— 它不再被下面 `lib/routes/` 的目录枚举覆盖，
  // 必须显式进面（否则 `/api/local-assets` 的路径围栏与指纹判据一起假红，见文件头纪律）。
  'packages/media-bridge/lib/routes/we-assets.js',
  ...readdirSync(join(root, 'lib', 'kernel')).filter((f) => f.endsWith('.js')).map((f) => 'lib/kernel/' + f),
  ...readdirSync(join(root, 'lib', 'media')).filter((f) => f.endsWith('.js')).map((f) => 'lib/media/' + f),
].map((f) => { try { return readFileSync(join(root, f), 'utf8'); } catch { return ''; } });
const hostHalfSrc = [hostSrc, mediaOriginSrc, inventorySrc, serveSrc, faststartSrc,
  ...extraHostHalfSources,
  ...readdirSync(join(root, 'lib', 'routes')).filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(root, 'lib', 'routes', f), 'utf8')),
  // S5c 刀2：九族路由族随包出户 ⇒ 包内路由目录也要进"宿主半实现面"，否则这些族里的契约
  //（路径围栏 / 指纹 / 不变量）会随搬移被误报为丢失（同 S5b 的纪律）。
  ...readdirSync(join(root, 'packages', 'media-bridge', 'lib', 'routes')).filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', f), 'utf8'))].join('\n');
// 宿主设置白名单已改为**派生**（唯一真源 lib/settings-schema.js，P1-5）。因此这几条不再
// 抠实现里的字面量，而是把值喂给宿主的规范化函数看它收不收 —— 断言的是**行为**。
const schemaMod = await import(pathToFileURL(join(root, 'lib', 'settings-schema.js')).href);
const sanitizeHost = (raw0) => schemaMod.sanitizeFromSchema(raw0, 'host');
const hostKeeps = (k, v) => JSON.stringify(sanitizeHost({ [k]: v })[k]) === JSON.stringify(v);
check('host settings whitelist keeps sceneLiveFailures', hostKeeps('sceneLiveFailures', { w1: 'timeout' }));
check('host injects the engine shim into web HTML', /data-we-shim="host"/.test(serveSrc) && /readWebShim\(\)/.test(serveSrc));
// ── 网页壁纸的**帧级夺焦围栏**（lib/we-focus-guard.js）────────────────────────────
// 现象：播某些网页类壁纸时，DSH 的输入框 / 下拉选择框 / 左下角账号菜单每点一次就丢焦点 ——
// 与点击位置无关、与组件类型有关（只有"必须持有键盘焦点才正常"的控件看得出来）。
// 机制：宿主 window 捕获相把每次真实 mousedown 注入渲染页（src/live-layer/pointer.js 的 `ensureLivePointer()`，且只在
// `selection.sceneLiveActive` 时发 ⇒ 暂停即停）→ 严格沙箱下经 web-shim 的 op 通道 → shim 用
// elementFromPoint + dispatchEvent 在壁纸文档里合成 pointer/mouse（isTrusted === false）→ 作者在
// 捕获相 mousedown 里调 window.focus() 争键盘 ⇒ DSH 的焦点被搬进壁纸帧。
// 围栏吞掉**帧级** window.focus() 并留计数；**元素级** focus（#148 第二步）只在"最近一次
// 真实交互"的 1000 ms 窗口内放行 —— 窗口外吞掉（`setInterval(()=>input.focus(),2000)` 这类
// 无手势的周期性夺焦由此被拦，而用户真点壁纸时作者页的编辑框照常拿焦点）。
// 这里钉四件机器可判的事：① 注入体真的能拦（在假 realm 里跑**真源码**）；② 元素级围栏的两侧
// （窗口内放行 / 窗口外吞掉）都成立且逃生门同时放开两条；③ 宿主真的把它注进
// web HTML，且顺序在 shim 与 seed 之间；④ 注入体不含会被 `</script` 截断或被当模块执行的形态。
const guardPath = join(root, 'lib', 'we-focus-guard.js');
const guardSrc = readFileSync(guardPath, 'utf8');
const guardMod = await import(pathToFileURL(guardPath).href);
const guardSource = guardMod.weFocusGuardSource();
/** 在只有 `window` 的假 realm 里执行注入体的真源码，返回那个假 window（注入体必须自足）。 */
const runGuard = (stub) => { new Function('window', guardSource)(stub); return stub; };
{
  // ① 赋值腿装上 ⇒ 帧级 focus 被吞、原函数不被调用、计数如实累加。
  const rawHits = [];
  const win1 = { focus () { rawHits.push('raw'); } };
  const returned = runGuard(win1);
  const g1 = win1.__weFocusGuard;
  const patched1 = win1.focus;
  win1.focus();
  check('focus guard blocks frame-level window.focus()',
    returned === win1 && g1 !== undefined && g1.installed === true
      && g1.calls === 1 && g1.blocked === 1 && g1.allowed === 0 && rawHits.length === 0
      && typeof patched1 === 'function',
    'calls=' + (g1 && g1.calls) + ' blocked=' + (g1 && g1.blocked) + ' raw=' + rawHits.length);
  // ② 幂等：重复注入不换 guard 对象、不重复计数（同一文档只装一次）。
  runGuard(win1);
  win1.focus();
  check('focus guard install is idempotent',
    win1.__weFocusGuard === g1 && g1.calls === 2 && g1.blocked === 2, 'calls=' + g1.calls);
  // ③ 逃生门：allow = true 时转交原函数（给对比测试用，不是用户开关）。
  g1.allow = true;
  win1.focus();
  check('focus guard honours the allow escape hatch',
    rawHits.length === 1 && g1.allowed === 1 && g1.calls === 3, 'allowed=' + g1.allowed);
  // ④ 兜底腿：focus 只长在原型上且不可写 ⇒ 赋值静默失败 ⇒ defineProperty 建自有属性顶上。
  const protoRaw = [];
  const proto2 = {};
  Object.defineProperty(proto2, 'focus', { configurable: true, writable: false, value () { protoRaw.push('x'); } });
  const win2 = Object.create(proto2);
  runGuard(win2);
  win2.focus();
  check('focus guard falls back to defineProperty when assignment is ignored',
    Object.prototype.hasOwnProperty.call(win2, 'focus') === true
      && win2.__weFocusGuard.installed === true && win2.__weFocusGuard.blocked === 1 && protoRaw.length === 0,
    'installed=' + win2.__weFocusGuard.installed);
  // ⑤ 不可补丁：自有且不可写不可配置 ⇒ installed 如实为 false，且**绝不抛**（注入体住在壁纸文档里，
  //    抛异常会毁掉作者脚本，而那正是要防的事）。
  const win3 = {};
  Object.defineProperty(win3, 'focus', { configurable: false, writable: false, value () {} });
  let guardThrew = false;
  try { runGuard(win3); } catch { guardThrew = true; }
  check('focus guard reports installed=false when focus is unpatchable (never throws)',
    guardThrew === false && win3.__weFocusGuard.installed === false && win3.__weFocusGuard.blocked === 0);
  // ⑥ 负对照：把"吞掉"改回"转交" ⇒ ① 的核心断言（原函数一次都没被调用）必须变假。
  const mutantHits = [];
  const winM = { focus () { mutantHits.push('raw'); } };
  new Function('window', guardSource.replace('return undefined;', 'return raw.apply(w, arguments);'))(winM);
  winM.focus();
  check('负对照：注入体改成转交 ⇒ 核心断言（原函数不被调用）变假',
    mutantHits.length === 1 && winM.__weFocusGuard.installed === true);
  // ⚠️ 上面那条负对照 `String.replace` **只换第一处** `return undefined;` ⇒ 那句字面量必须唯一，
  //    否则它可能被换到别的分支上（负对照会变成"看着绿、其实没测到"）。
  check('负对照的前提：注入体里 `return undefined;` 只有一处（帧级那一处）',
    guardSource.split('return undefined;').length === 2,
    '出现 ' + (guardSource.split('return undefined;').length - 1) + ' 次');
}
{
  // ⑦ 元素级围栏（#148 第二步）：无手势吞掉、手势窗口内放行、窗口过期重新拦住、逃生门放开两条。
  const elRaw = [];
  const FakeHTMLElement = function () {};
  FakeHTMLElement.prototype.focus = function () { elRaw.push('el'); };
  const gestureHandlers = [];
  const win4 = {
    focus () {},
    document: {},
    HTMLElement: FakeHTMLElement,
    addEventListener (t, fn) { gestureHandlers.push({ t, fn }); },
  };
  runGuard(win4);
  const g4 = win4.__weFocusGuard;
  const input4 = new FakeHTMLElement();
  input4.focus();
  check('元素级围栏：没有用户手势时 element.focus() 被吞（计数 + 不转交原函数 + 两个原型腿都装了）',
    g4.elInstalled === true && g4.elCalls === 1 && g4.elBlocked === 1 && g4.elAllowed === 0
      && elRaw.length === 0 && gestureHandlers.length === 4
      && gestureHandlers.every((h) => ['pointerdown', 'mousedown', 'touchstart', 'keydown'].includes(h.t)),
    'elCalls=' + g4.elCalls + ' elBlocked=' + g4.elBlocked + ' raw=' + elRaw.length
      + ' 手势源=' + gestureHandlers.map((h) => h.t).join('/'));
  check('元素级围栏：最近一次被拦的调用点留下时间戳与栈头（壁纸帧控制台可自证）',
    g4.elLastBlockedAt > 0 && typeof g4.elLastBlockedStack === 'string' && g4.elLastBlockedStack.length > 0,
    'at=' + g4.elLastBlockedAt + ' stack=' + String(g4.elLastBlockedStack).slice(0, 40));
  // 手势窗口内：**可信来源**才放行（#169 §3：isTrusted === true，或 shim 的 __wePushPointer 注入期）。
  gestureHandlers.forEach((h) => h.fn({ type: h.t, isTrusted: true }));
  input4.focus();
  check('元素级围栏：真实交互后的窗口内放行（用户点壁纸自己的编辑框照常拿焦点）',
    g4.gestureAt > 0 && g4.elCalls === 2 && g4.elAllowed === 1 && g4.elBlocked === 1 && elRaw.length === 1,
    'elAllowed=' + g4.elAllowed + ' raw=' + elRaw.length);
  // 窗口过期：定时器式夺焦（报告里的 0.9–3.6 s 周期）走这条。
  g4.gestureAt = Date.now() - 5000;
  input4.focus();
  check('元素级围栏：窗口过期后重新拦住（无手势的周期性 element.focus() 在这里被吞）',
    g4.elCalls === 3 && g4.elBlocked === 2 && g4.elAllowed === 1 && elRaw.length === 1,
    'elBlocked=' + g4.elBlocked + ' raw=' + elRaw.length);
  // 逃生门：与帧级同一个开关。
  g4.allow = true;
  input4.focus();
  check('元素级围栏：allow 逃生门同时放开元素级那一半', g4.elAllowed === 2 && elRaw.length === 2);
  // ⑦' #169 §3：`SVGElement.prototype.focus` 是**独立的一处**（HTMLOrSVGElement mixin 分别挂在
  //    两套原型上），只包 HTMLElement 会漏掉 SVG 元素 —— 负对照：把 SVGElement 从 realm 里拿掉，
  //    `svgInstalled` 必须如实为 false，而不是靠"看着有围栏"恒真。
  const svgRaw = [];
  const FakeSVGElement = function () {};
  FakeSVGElement.prototype.focus = function () { svgRaw.push('svg'); };
  const svgGestures = [];
  const win4s = { focus () {}, document: {}, HTMLElement: FakeHTMLElement, SVGElement: FakeSVGElement,
    addEventListener (t, fn) { svgGestures.push({ t, fn }); } };
  runGuard(win4s);
  const g4s = win4s.__weFocusGuard;
  const svg4 = new FakeSVGElement();
  svg4.focus();
  check('元素级围栏：SVGElement.prototype.focus 同样被围栏（无手势吞掉 + 计数 + svgInstalled）',
    g4s.svgInstalled === true && g4s.elCalls === 1 && g4s.elBlocked === 1 && svgRaw.length === 0,
    'svgInstalled=' + g4s.svgInstalled + ' elCalls=' + g4s.elCalls + ' raw=' + svgRaw.length);
  svgGestures.forEach((h) => h.fn({ type: h.t, isTrusted: true }));
  svg4.focus();
  check('元素级围栏：手势窗口内 SVG 元素的 focus 照常放行',
    g4s.elAllowed === 1 && g4s.elBlocked === 1 && svgRaw.length === 1,
    'elAllowed=' + g4s.elAllowed + ' raw=' + svgRaw.length);
  const winNoSvg = { focus () {}, document: {}, HTMLElement: FakeHTMLElement, addEventListener () {} };
  runGuard(winNoSvg);
  check('负对照：realm 没有 SVGElement 时 svgInstalled=false（不谎报已装）',
    winNoSvg.__weFocusGuard.svgInstalled === false && winNoSvg.__weFocusGuard.elInstalled === true,
    'svgInstalled=' + winNoSvg.__weFocusGuard.svgInstalled + ' elInstalled=' + winNoSvg.__weFocusGuard.elInstalled);
  // ⑧ 负对照：把"窗口判定"改成恒真 ⇒ "窗口过期后重新拦住"必须变假（判据真的在判手势）。
  const elRawM = [];
  const ElM = function () {};
  ElM.prototype.focus = function () { elRawM.push('el'); };
  const winM2 = { focus () {}, document: {}, HTMLElement: ElM,
    addEventListener () {} };
  new Function('window', guardSource.replace('guard.allow || fresh', 'true'))(winM2);
  const gM = winM2.__weFocusGuard;
  new ElM().focus();
  check('负对照：窗口判定恒真 ⇒ 元素级围栏失效（无手势不再被吞）',
    gM.elBlocked === 0 && gM.elAllowed === 1 && elRawM.length === 1,
    'elBlocked=' + gM.elBlocked + ' raw=' + elRawM.length);
  // ⑧' #169 §3：**自派手势不再能打开放行窗口**。壁纸文档里 `dispatchEvent(new PointerEvent(...))`
  //    造出来的事件 isTrusted === false 且不经过 shim ⇒ 只记 gestureIgnored，窗口不动 ⇒ 随后的
  //    夺焦仍被吞。负对照：把判定改回"只看事件类型"⇒ 同一条判据必须变红。
  const forgedRaw = [];
  const ForgedEl = function () {};
  ForgedEl.prototype.focus = function () { forgedRaw.push('el'); };
  const forgedHandlers = [];
  const winF = { focus () {}, document: {}, HTMLElement: ForgedEl,
    addEventListener (t, fn) { forgedHandlers.push({ t, fn }); } };
  runGuard(winF);
  const gF = winF.__weFocusGuard;
  forgedHandlers.forEach((h) => h.fn({ type: h.t, isTrusted: false })); // 作者页自派
  new ForgedEl().focus();
  check('自派手势不开放行窗口：无手势的 element.focus() 仍被吞，且单独记 gestureIgnored',
    gF.gestureAt === 0 && gF.gestureIgnored === 4 && gF.elBlocked === 1 && gF.elAllowed === 0
      && forgedRaw.length === 0,
    'gestureAt=' + gF.gestureAt + ' gestureIgnored=' + gF.gestureIgnored
      + ' elBlocked=' + gF.elBlocked + ' raw=' + forgedRaw.length);
  // 负对照：判定退回"只看事件类型 + capture"（不看 isTrusted / 注入期）⇒ 自派手势就能开窗口，
  // 上面那条判据（gestureAt === 0）必须变假。
  const forgedRawM = [];
  const ForgedElM = function () {};
  ForgedElM.prototype.focus = function () { forgedRawM.push('el'); };
  const forgedHandlersM = [];
  const winFM = { focus () {}, document: {}, HTMLElement: ForgedElM,
    addEventListener (t, fn) { forgedHandlersM.push({ t, fn }); } };
  new Function('window', guardSource.replace(
    'if (guard.injectDepth > 0 || (ev && ev.isTrusted === true)) { guard.gestureAt = Date.now(); return; }',
    'guard.gestureAt = Date.now(); return;'))(winFM);
  const gFM = winFM.__weFocusGuard;
  forgedHandlersM.forEach((h) => h.fn({ type: h.t, isTrusted: false }));
  new ForgedElM().focus();
  check('负对照：判定退回只看事件类型 ⇒ 自派手势即可开窗口、夺焦被放行（判据有牙）',
    gFM.gestureAt > 0 && gFM.elAllowed === 1 && gFM.elBlocked === 0 && forgedRawM.length === 1,
    'gestureAt=' + gFM.gestureAt + ' elAllowed=' + gFM.elAllowed + ' raw=' + forgedRawM.length);
  // ⑧'' 可信来源②：shim 的 __wePushPointer 注入期间合成的 isTrusted === false 事件**必须放行**
  //    （那才是用户真手经 op 通道送进来的那一次）。围栏晚于 shim 注入，所以能包到它。
  const pushRaw = [];
  const PushEl = function () {};
  PushEl.prototype.focus = function () { pushRaw.push('el'); };
  const pushHandlers = [];
  let pushCalls = 0;
  const winP = { focus () {}, document: {}, HTMLElement: PushEl,
    addEventListener (t, fn) { pushHandlers.push({ t, fn }); },
    __wePushPointer () { pushCalls += 1; pushHandlers.forEach((h) => h.fn({ type: h.t, isTrusted: false })); } };
  runGuard(winP);
  const gP = winP.__weFocusGuard;
  winP.__wePushPointer(10, 20, 1);
  new PushEl().focus();
  check('shim 注入的合成点击算可信手势：窗口内放行（作者页编辑框照常拿焦点）',
    pushCalls === 1 && gP.injectDepth === 0 && gP.gestureAt > 0 && gP.gestureIgnored === 0
      && gP.elAllowed === 1 && pushRaw.length === 1,
    'injectDepth=' + gP.injectDepth + ' gestureAt=' + gP.gestureAt
      + ' elAllowed=' + gP.elAllowed + ' raw=' + pushRaw.length);
  check('shim 注入包装是幂等的：重复注入围栏不套第二层（__wePushPointer 只被包一次）',
    winP.__wePushPointer.__weFocusGuardWrapped === true && (runGuard(winP), winP.__weFocusGuard === gP)
      && winP.__wePushPointer.__weFocusGuardWrapped === true,
    'wrapped=' + winP.__wePushPointer.__weFocusGuardWrapped);

  // ⑨ 元素级补丁装不上时如实记账，且绝不抛（注入体住在壁纸文档里）。
  const ElFrozen = function () {};
  Object.defineProperty(ElFrozen.prototype, 'focus', { configurable: false, writable: false, value () {} });
  const win5 = { focus () {}, document: {}, HTMLElement: ElFrozen, addEventListener () {} };
  let elGuardThrew = false;
  try { runGuard(win5); } catch { elGuardThrew = true; }
  check('元素级围栏：补丁装不上时 elInstalled=false 且绝不抛（帧级那一半仍有效）',
    elGuardThrew === false && win5.__weFocusGuard.elInstalled === false
      && win5.__weFocusGuard.installed === true && win5.__weFocusGuard.elBlocked === 0);
}
{
  // ⑩ 帧级围栏不只看 window 自有属性：Window.prototype.focus.call(window) 与
  //    Object.getPrototypeOf(window).focus.call(window) 也必须进同一个 blocked 计数、原函数不被调用。
  const protoRaw = [];
  function FakeWindow() {}
  FakeWindow.prototype.focus = function () { protoRaw.push('proto'); };
  const winProto = new FakeWindow();
  winProto.Window = FakeWindow;
  runGuard(winProto);
  const gProto = winProto.__weFocusGuard;
  FakeWindow.prototype.focus.call(winProto);
  Object.getPrototypeOf(winProto).focus.call(winProto);
  winProto.focus();
  check('focus guard：Window.prototype.focus.call(window) / getPrototypeOf().focus 都被围栏吞掉，不调用原生',
    gProto.installed === true && gProto.prototypeInstalled === true
      && gProto.calls === 3 && gProto.blocked === 3 && gProto.allowed === 0 && protoRaw.length === 0
      && typeof FakeWindow.prototype.focus === 'function'
      && FakeWindow.prototype.focus.toString().includes('protoRaw.push'),
    'calls=' + gProto.calls + ' blocked=' + gProto.blocked + ' raw=' + protoRaw.length
      + ' protoInstalled=' + gProto.prototypeInstalled);
  gProto.allow = true;
  FakeWindow.prototype.focus.call(winProto);
  check('focus guard：allow 逃生门对原型调用同样放行（转交原生并以当前 this 调用）',
    gProto.allowed === 1 && protoRaw.length === 1 && protoRaw[0] === 'proto',
    'allowed=' + gProto.allowed + ' raw=' + protoRaw.length);

  // ⑪ 自有 focus 与 Window.prototype.focus 是两枚不同的原函数：两条路都包（不只包构造函数上的那份）。
  const ownRaw = [];
  const winProtoRaw = [];
  function FakeWindow2() {}
  FakeWindow2.prototype.focus = function () { winProtoRaw.push('wp'); };
  const winSplit = { Window: FakeWindow2, focus () { ownRaw.push('own'); } };
  runGuard(winSplit);
  const gSplit = winSplit.__weFocusGuard;
  winSplit.focus();
  FakeWindow2.prototype.focus.call(winSplit);
  check('focus guard：自有 focus 与 Window.prototype.focus 为不同原函数时两者都拦截',
    gSplit.installed === true && gSplit.prototypeInstalled === true
      && gSplit.calls === 2 && gSplit.blocked === 2 && ownRaw.length === 0 && winProtoRaw.length === 0,
    'calls=' + gSplit.calls + ' blocked=' + gSplit.blocked + ' ownRaw=' + ownRaw.length + ' protoRaw=' + winProtoRaw.length);
}
check('focus guard source is classic-script and markup safe',
  guardSource.length > 200 && !/<\/script/i.test(guardSource) && !/^\s*(?:import|export)\b/m.test(guardSource)
    && guardSrc.includes('weFocusGuardInstall.toString()'),
  'len=' + guardSource.length + ' via toString=' + guardSrc.includes('weFocusGuardInstall.toString()'));
// 接线腿：注入点只有一处（/scene-files 的 HTML 分支），顺序必须是 site-root → shim → focus-guard → seed
//（四段都早于作者脚本 —— 围栏晚于作者脚本就等于没装）。剥注释后判定：自己注释里的标签名会让判据误真。
const hostCode = stripComments(serveSrc);
const guardWired = (s) => /data-we-focus-guard="host"/.test(s)
  && /weFocusGuardSource\(\)/.test(s)
  && s.indexOf('data-we-focus-guard') > s.indexOf('data-we-site-root')
  && s.indexOf('data-we-focus-guard') > s.indexOf('data-we-shim')
  && s.indexOf('data-we-focus-guard') < s.indexOf('data-we-seed');
check('host injects the focus guard into web HTML (between shim and seed)', guardWired(hostCode));
check('负对照：拿掉注入腿 ⇒ 同一条判据变假',
  !guardWired(hostCode.replace('data-we-focus-guard="host"', 'data-we-x')));
check('focus guard module lives outside the renderer page dir (it is a host module, not page code)',
  existsSync(guardPath) && !existsSync(join(root, 'lib', 'webwallgl', 'we-focus-guard.js')));
check('host sends CORS for opaque-origin fetches', /Access-Control-Allow-Origin', '\*'/.test(serveSrc));
// 接线腿：CORS 改写必须排在 `if (!shim || html.indexOf(INJECT_MARK) !== -1) return html;` **之前**。
// 理由：它修的是"解析器创建的标签在页面里没机会被武装"，与 shim 在不在无关；排在早退之后就等于
// 在"shim 不可用"的部署形态下把 #475 留着（壁纸照样渲染、照样把静态图当纹理上传）。
// 判据读**剥注释后**的宿主源码：函数上方那段注释里也写着 `withMediaCrossOrigin(html)`，
// 不剥注释时从 injectEntryHtml 起点往后找仍会命中注释里的字面量（判据自己会假绿）。
const corsWiredFirst = (s) => {
  const fn = s.indexOf('function injectEntryHtml(');
  if (fn < 0) return false;
  const call = s.indexOf('withMediaCrossOrigin(html)', fn);
  const gate = s.indexOf('html.indexOf(INJECT_MARK)', fn);
  return call > fn && gate > fn && call < gate;
};
{
  const corsCallLine = /^\s*try \{ html = withMediaCrossOrigin\(html\); \} catch \{[^\n]*$/m;
  const line = (corsCallLine.exec(hostCode) || [])[0] || '';
  const gateLine = /(\n[ \t]*if \(!shim \|\| html\.indexOf\(INJECT_MARK\) !== -1\) return html;)/;
  const moved = line && gateLine.test(hostCode)
    ? hostCode.replace(line, '').replace(gateLine, '$1' + line)
    : null;
  check('CORS 改写排在 shim / 注入标记的早退之前（shim 不可用时 #475 同样被修）',
    corsWiredFirst(hostCode),
    'callAt=' + hostCode.indexOf('withMediaCrossOrigin(html)', hostCode.indexOf('function injectEntryHtml('))
      + ' gateAt=' + hostCode.indexOf('html.indexOf(INJECT_MARK)', hostCode.indexOf('function injectEntryHtml(')));
  check('负对照：删掉改写腿 / 把改写挪到早退之后 ⇒ 同一条判据变假',
    line !== '' && moved !== null && !corsWiredFirst(hostCode.replace(line, '')) && !corsWiredFirst(moved),
    'line=' + (line !== '') + ' moved=' + (moved !== null)
      + ' afterDelete=' + corsWiredFirst(hostCode.replace(line, ''))
      + ' afterMove=' + (moved !== null && corsWiredFirst(moved)));
}
// ⚠️ 下面这条读**宿主半**：`buildInventory` 已搬进 `lib/inventory.js`（§★ W-B B1）。
check('inventory derives webLive via webFieldsFor', /webFieldsFor\(w, hasMedia, webMediaBase, customIds\)/.test(hostHalfSrc));
// 黑屏的**成因**：Desktop 的能力头栅栏（**外部宿主** `@deepseek-ai/dsh-host-webserver`
// 的 decideDesktopBrowserAccess —— 本仓没有该文件）只放行同源 frame，不透明源的沙箱 iframe 永远拿不到
// x-dsh-desktop-renderer → 插件路由一律 403。网页壁纸载荷因此必须走 host 自建的
// 独立 loopback 源，两处挂载共用同一段处理函数。
check('host 自建壁纸媒体源（独立 loopback 监听）',
  /let mediaOrigin = null/.test(mediaOriginSrc) && /function ensureMediaOrigin\(\)/.test(mediaOriginSrc)
    && /server\.listen\(0, '127\.0\.0\.1'/.test(mediaOriginSrc) && /function mediaOriginBase\(\)/.test(mediaOriginSrc));
check('scene-files 处理函数被双挂载（应用源 + 媒体源）',
  /function handleSceneFiles\(req, res, mount\)/.test(hostHalfSrc)
    && hostHalfSrc.includes("handleSceneFiles(req, res, 'media')")
    && hostHalfSrc.includes("handleSceneFiles(req, res, 'app')")
    && hostHalfSrc.includes('function traceMediaRequests('));
check('媒体源只服务 /scene-files 前缀', mediaOriginSrc.includes("pathname.startsWith(`${base}/scene-files/`)"));
// ── 场景载荷改走自建源：三处必须同时成立（少一处就退化成"静默回落"，或更糟：告警丢失）──
// 背景：`scene.pkg` 实测到 336MB，走应用源那条路挤不过首帧预算（那里还要买纹理解码与
// shader 编译），故场景载荷改走自建 loopback 源。三条判据把这次改动的**每个接缝**都钉住：
//   ① 宿主端出这个源，且门控按"库里真有可实时渲染的场景"（不是无条件起监听）；
//   ② 客户端消费宿主给的值，**不再自己拼 location.origin**（否则改动无声失效）；
//   ③ 媒体源接住 `/diag`，且用的是诊断族**同一个** handleDiag（否则渲染页告警 404 静默丢失）。
//
// ⚠️ 2026-09 修正：① 的**形态门控**被拿掉了 —— `mediaOriginBase()` 在原生浏览器形态下
// 恒返空串（它门控的是"网页壁纸的能力头栅栏"），而场景载荷要独立源的理由是**带宽**，
// 与宿主形态无关。旧断言（`await mediaOriginBase()`）因此钉住的是一个**已知会饿死**的写法，
// 现在改成钉 `ensureSceneMediaOrigin()`，并加负对照：退回旧写法必须被判红。
// ⚠️ 下面这组读**宿主半**：`sceneMediaBase` 的**产出点**已随清单构建族搬进 `lib/inventory.js`
//    （§★ W-B B1）。`mediaOriginApi` 的调用形态仍在 `lib/index.js`（被多族共用）⇒ 两处分开读。
check('宿主端出场景载荷的源，且按 sceneLive 门控（没有场景不多起监听）',
  /const sceneMediaBase = wallpapers\.some\(\(w\) => w\.sceneLive\) \? await mediaOriginApi\.ensureSceneMediaOrigin\(\) : ''/.test(hostHalfSrc)
    && /^\s*sceneMediaBase,$/m.test(hostHalfSrc));
{
  // 同一判据喂"改回旧写法"的源码：必须变假（旧写法在浏览器形态下恒空串 ⇒ 大包回落应用源）。
  const scenePinned = (s) => /const sceneMediaBase = wallpapers\.some\(\(w\) => w\.sceneLive\) \? await mediaOriginApi\.ensureSceneMediaOrigin\(\) : ''/.test(s)
    && !/sceneMediaBase = wallpapers\.some\(\(w\) => w\.sceneLive\) \? await mediaOriginApi\.mediaOriginBase\(\) : ''/.test(s);
  const mutated = hostHalfSrc.replace('? await mediaOriginApi.ensureSceneMediaOrigin()', '? await mediaOriginApi.mediaOriginBase()');
  check('负对照：把调用点改回 mediaOriginBase() ⇒ 同一条判据变假',
    mutated !== hostHalfSrc && scenePinned(mutated) === false && scenePinned(hostHalfSrc) === true,
    'mutated=' + (mutated !== hostHalfSrc));
}
{
  // `ensureSceneMediaOrigin` 里不得出现 mediaOriginNeeded / adapterOverride：
  // 那就是把形态门控偷偷加回来（判据只取该函数体，取不到就显式报缺）。
  const fn = (mediaOriginSrc.match(/function ensureSceneMediaOrigin\(\) \{[\s\S]{0,240}?\n {2}\}/) || [''])[0];
  check('ensureSceneMediaOrigin 只做懒启动（不读 mediaOriginNeeded / adapterOverride）',
    fn.includes('ensureMediaOrigin()') && !fn.includes('mediaOriginNeeded') && !fn.includes('adapterOverride'),
    fn ? 'body=' + fn.replace(/\s+/g, ' ').slice(0, 80) : 'function 未找到');
}
// 判据必须钉在**赋值表达式**上，而不是"文件里出现过 sceneMediaBase"：后者在"读进变量却
// 不用它"的写法下照样为真（实测：把 mediaBase 改成无条件 location.origin 时它不变红 ⇒
// 那是恒真式判据，属于 P3-16 点名的形态）。所以抠出 mediaBase 的赋值再断言它消费宿主值
// —— 场景路径消费 resolveSceneMediaBase()（issue #129：那里同时决定远程页面回落自身
// origin；宿主源是 127.0.0.1 loopback，远程客户端打它等于打自己）。
const mbAssign = (liveSrc.match(/const mediaBase = [\s\S]{0,400}?;/) || [''])[0];
check('客户端场景 mediaBase 的**赋值表达式**消费宿主给的源（经 resolveSceneMediaBase）',
  /isWeb\s*\?/.test(mbAssign) && /resolveSceneMediaBase\(\)/.test(mbAssign)
    && !/const mediaBase = location\.origin/.test(mbAssign),
  mbAssign.replace(/\s+/g, ' ').slice(0, 90));
check('该源来自宿主载荷 inventory.sceneMediaBase',
  /const hostSceneBase = selection\.inventory && selection\.inventory\.sceneMediaBase/.test(liveSrc));
check('远程 http(s) 页面回落自身 origin；本机/自定义 scheme 维持宿主媒体源（issue #129）',
  /function originIsRemoteHttp\(origin\)/.test(liveSrc)
    && /u\.protocol !== "http:" && u\.protocol !== "https:"/.test(liveSrc)
    && /!\(h === "127\.0\.0\.1" \|\| h === "localhost"/.test(liveSrc)
    && /!originIsRemoteHttp\(typeof location !== "undefined" \? location\.origin : ""\)/.test(liveSrc));
check('negative control: 老的硬编码写法会被上一条判出',
  !liveSrc.includes('location.origin + "/wallpaper-engine/scene-files"'));
check('媒体源的 /diag 走诊断族同一个 handleDiag（同一份缓冲，且先于 scene-files 分派）',
  (() => {
    const diagAt = mediaOriginSrc.indexOf("pathname === '/diag'");
    const callAt = mediaOriginSrc.indexOf('mediaDiagHandler(req, res)');
    const sceneAt = mediaOriginSrc.indexOf("pathname.startsWith(`${base}/scene-files/`)");
    return diagAt > 0 && callAt > diagAt && sceneAt > diagAt
      && hostSrc.includes('onHandleDiag: mediaOriginApi.setDiagHandler')
      && /if \(onHandleDiag\) onHandleDiag\(handleDiag\)/.test(hostHalfSrc)
      && /let mediaDiagHandler = null/.test(mediaOriginSrc);
  })());
check('negative control: 调用点保持语句形态（加赋值前缀会被路由索引判成孤儿族模块）',
  /^\s*registerDiagRoutes\(webServer, \{$/m.test(hostSrc)
    && !/^\s*\w+\s*=\s*registerDiagRoutes\(/m.test(hostSrc));

// 封面（Now Playing artwork）：实测用户反馈「不显示歌曲封面」的根因是只问 Spotify。
// 现在通用路径是 media-control 自带的 artworkData（系统 MediaRemote，任何播放器都有），
// 且缓存后缀按 MIME 决定（PNG 存成 .jpg 会按错误类型解码）。
// 这套现为**回落实现**（lib/media/legacy.js），首选是 media-bridge 子进程（lib/media/*）
// —— 断言因此两边都盯：回落能力不能退化，新链路的接缝要在。
// ⚠️ 实现归属随 P2 拆包搬进**组件行**（lib/components/media-bridge/legacy.js），P-F 批 1c 出户到
// `packages/media-bridge/lib/legacy.js`：判据按**真源**读，候选表兼容三种排布，缺锚即判红。
const legacyBridgePath = ['packages/media-bridge/lib/legacy.js', 'lib/components/media-bridge/legacy.js',
  'lib/media/legacy.js']
  .find((rel) => existsSync(join(root, rel)));
const legacyBridgeSrc = legacyBridgePath ? readFileSync(join(root, legacyBridgePath), 'utf8') : '';
check('回落实现住在 wallpaper 组件行 legacy.js（回落路径还在）',
  Boolean(legacyBridgePath) && !existsSync(join(root, 'lib', 'media-bridge.js')),
  legacyBridgePath || '未找到 legacy 实现（组件行与 lib/media 都没有）');
check('封面走 media-control 的 artworkData（通用，不限 Spotify）',
  legacyBridgeSrc.includes('artworkData') && legacyBridgeSrc.includes('artworkMimeType')
    && legacyBridgeSrc.includes('function takeArtworkMac('));
check('例行轮询 --no-artwork（封面 base64 每秒几百 KB），换曲才取',
  legacyBridgeSrc.includes("'get', '--no-artwork'") && legacyBridgeSrc.includes('npNoArtwork'));
check('封面缓存按 MIME 定后缀并清旧文件',
  legacyBridgeSrc.includes('ARTWORK_EXT') && legacyBridgeSrc.includes('function writeArtwork(')
    && legacyBridgeSrc.includes("'artwork'"));
check('Spotify AppleScript 降为兜底', legacyBridgeSrc.includes('function fetchSpotifyArtwork('));
check('回落实现暴露 artworkMime 与 backend 标记',
  legacyBridgeSrc.includes('artworkMime: () => artworkMime') && legacyBridgeSrc.includes("backend: 'legacy'"));
check('回落实现尊重「音频已关」（不会偷偷开采集/申请权限）',
  legacyBridgeSrc.includes('if (audioEnabled) startAudio();'));
check('host 按扩展名回封面 Content-Type', serveSrc.includes("bmp: 'image/bmp'"));

// ── media-bridge 中间件的接缝（首选路径）────────────────────────────────────
// ── media 域真源映射（P2 拆包把实现搬进组件行）────────────────────────────────
// 上游把媒体域放在 `lib/media/<f>`；本分支随 P2 把整套实现搬进了**组件行**、P-F 批 1c 再出户到
// `packages/media-bridge/lib/**`。判据按真源读：出户包优先、组件行兼容、`lib/media` 兜底；
// 三处都没有时返回首选路径（后续 readFileSync 会响亮地 ENOENT）—— 绝不回落到"再调一次自己"。
const mediaSrcCandidates = (f) => ['packages/media-bridge/lib/' + f, 'packages/media-bridge/lib/routes/' + f,
  'lib/components/media-bridge/' + f, 'lib/media/' + f].map((rel) => join(root, rel));
const mediaSrcPath = (f) => mediaSrcCandidates(f).find((abs) => existsSync(abs)) || mediaSrcCandidates(f)[0];
const provSrc = readFileSync(mediaSrcPath('provision.js'), 'utf8');
const supSrc = readFileSync(mediaSrcPath('supervisor.js'), 'utf8')
  + '\n' + readFileSync(mediaSrcPath('supervisor-protocol.js'), 'utf8');
// ⚠️ 门面面 = 媒体桥子包的**整面**（不是只有 index.js）：'中间件优先/回落/音频已关透传'这些形态
// 分布在 index.js 与 legacy.js/supervisor.js 里 ⇒ 只读一个文件会误报丢失（判据纪律：拆出的模块必须加进来）。
const mediaPkgDir = ['packages/media-bridge/lib', 'lib/components/media-bridge']
  .map((rel) => join(root, rel)).find((abs) => existsSync(abs));
const facadeSrc = (mediaPkgDir ? readdirSync(mediaPkgDir) : [])
  .filter((f) => f.endsWith('.js'))
  .map((f) => { try { return readFileSync(join(mediaPkgDir, f), 'utf8'); } catch { return ''; } }).join('\n');
check('产物表：darwin 通用包 / linux x64 musl / win32 双架构',
  provSrc.includes("'media-bridge-darwin-universal'")
    && provSrc.includes("'media-bridge-linux-x64-musl'") && provSrc.includes("'media-bridge-win32-x64.exe'"));
check('产物 sha256 全部固定（宁可回落也不执行未校验的二进制）',
  // ≥5：win32-arm64 是可选产物，Release 里没有时它能没有哈希（靠 x64 回落链）
  (provSrc.match(/[0-9a-f]{64}/g) || []).length >= 5 && provSrc.includes('MEDIA_BRIDGE_SHA256'));
check('魔数识别包含 macOS universal 的 fat 头', provSrc.includes('0xca') && provSrc.includes('0xfe'));
// win32-arm64 在 CI 里是可选产物（windows-11-arm runner 会卡）：没有它时 Windows ARM64
// 必须能回落到 x64（系统自带模拟），否则那台机器会直接掉到 legacy 实现。
check('Windows ARM64 有 x64 产物回落链',
  /MEDIA_BRIDGE_FALLBACKS/.test(provSrc)
    && /'media-bridge-win32-arm64\.exe': \['media-bridge-win32-x64\.exe'\]/.test(provSrc));
check('产物解析链：环境变量 → 插件 bin/ → 下载缓存 → Release 下载',
  provSrc.includes('DSH_WE_MEDIA_BRIDGE') && provSrc.includes("join(PLUGIN_ROOT, 'bin', asset)")
    && provSrc.includes('cacheDirFor(dataDir, tag)') && provSrc.includes('releases/download/'));
check('协议握手校验 hello.protocol（版本不符不硬来）',
  supSrc.includes('hello.protocol') && supSrc.includes('PROTOCOL_VERSION'));
check('事件与响应按字段分流（不能假设下一行是响应）',
  supSrc.includes('if (msg.event)') && supSrc.includes('pending.has(msg.id)'));
check('频谱走订阅推送（50ms），不是每帧去问', supSrc.includes('SPECTRUM_INTERVAL_MS') && supSrc.includes("events.push('spectrum')"));
check('音频关时用 --no-audio（连音频授权都不会弹）', supSrc.includes("'--no-audio'"));
check('位置外推用 updatedAtMs + rate（暂停不外推）',
  supSrc.includes('playing && pb.positionSource !== ') && supSrc.includes('Date.now() - ref'));
check('事件里已外推的位置不重复外推（参考时刻改写成事件时刻）',
  supSrc.includes("pb.positionSource === 'interpolated'") && supSrc.includes('pb.updatedAtMs = refMs'));
check('不再订阅歌词事件、命令行恒带 --no-online（歌词透传已整条移除）',
  !supSrc.includes("'lyrics'") && supSrc.includes("'--no-online'") && !supSrc.includes('lyricsToTuples'));
// 状态缓存兜底：中间件的 status 事件只在元数据源报错时发时，音频源
// idle→preparing→running 的变化不通知 —— 消费端只在启动时读一次 status，会永远停在
// preparing（频谱有数据、客户端却拿不到）。所以插件这层自己也兜底刷新，两层互不依赖。
check('supervisor 兜底刷新 status（不依赖中间件的事件是否齐全）',
  /const STATUS_REFRESH_MS = /.test(supSrc) && /function refreshStatusSoon\(/.test(supSrc)
    && /refreshStatusSoon\(\);/.test(supSrc));
check('崩溃退避重启 + 超预算回落（onFatal）',
  supSrc.includes('MAX_RESTARTS') && supSrc.includes('onUnexpectedExit') && supSrc.includes('onFatal'));
check('空闲停进程 + 下次访问自动唤醒', supSrc.includes('IDLE_STOP_MS') && supSrc.includes('asleep'));
// Windows 黑框回归：GUI 宿主（DSH Desktop / Electron）spawn 控制台子进程时必须带
// windowsHide（= Win32 CREATE_NO_WINDOW），否则会弹出/闪一个黑框。中间件与 ffmpeg
// 的每一处 spawn 都要带上；macOS/Linux 专属的调用（media-control/playerctl/xattr 等）
// 不在 Windows 上跑，但一并带上也无害。
const winHideSites = [
  { file: 'lib/media/supervisor.js', spawn: /spawn\(binPath[\s\S]{0,80}\.\.\.a\.opts/, minFlags: 2,
    // S2 拆分（纯搬移）：POSTURES/a.opts 的 windowsHide 标志随协议层搬进 supervisor-protocol.js，
    // 而 spawn 字面形态留在 supervisor.js —— 按「supervisor + protocol」拼接面判。
    extra: ['supervisor-protocol.js'] },
  { file: 'lib/transcode.js', spawn: /spawn\(a\.file[\s\S]{0,80}\.\.\.a\.opts/, minFlags: 2 },
  { file: 'lib/media/legacy.js', spawn: /execFileAsync\('ffmpeg'[\s\S]{0,220}windowsHide: true/, minFlags: 1 },
];
const winHideBad = [];
for (const site of winHideSites) {
  // ⚠️ 真源解析：表内保留**上游坐标**（lib/transcode.js、lib/media/legacy.js），读取时按候选表
  // 定位本分支的真源 —— P2 拆包把媒体域实现搬进了组件行（P-F 批 1c 再出户到 `packages/media-bridge/lib/`），
  // 而 lib/transcode.js 在本分支是 lib/media/transcode.js。找不到就落回原路径（下面的判据会以"读了空/缺失"响亮地判红）。
  const siteBase = site.file.split('/').pop();
  const siteAbs = [join(root, site.file), join(root, 'lib', 'media', siteBase),
    join(root, 'packages', 'media-bridge', 'lib', siteBase),
    join(root, 'lib', 'components', 'media-bridge', siteBase)]
    .find((abs) => existsSync(abs)) || join(root, site.file);
  const body = readFileSync(siteAbs, 'utf8') + (site.extra || [])
    .map((f) => '\n' + readFileSync(join(root, 'packages', 'media-bridge', 'lib', f), 'utf8')).join('');
  const flags = (body.match(/windowsHide: true/g) || []).length;
  if (!site.spawn.test(body) || flags < site.minFlags) winHideBad.push(site.file);
}
check('平台 spawn 点都带 windowsHide（GUI 宿主在 Windows 上不出黑框）',
  winHideBad.length === 0, winHideBad.join(', ') || '已覆盖中间件 / ffmpeg 转码 / 回落路径');
check('门面：中间件优先，失败回落 legacy 并留下原因',
  facadeSrc.includes('fallBackTo(') && facadeSrc.includes("backend: live ? 'bridge'"));
check('门面支持 DSH_WE_MEDIA_LEGACY=1 强制走 legacy 回落', facadeSrc.includes('DSH_WE_MEDIA_LEGACY'));
check('门面把「音频已关」传给回落实现（不让回落偷偷开采集）',
  facadeSrc.includes('createLegacy({ dataDir, cacheBaseDir: cacheRoot, log, audio: optsRef.audio })'));
// 媒体状态族已搬到 lib/routes/now-playing.js（P2-11）。判据按 diag 族的同一形态翻成三条：
// ① URL 形状由**真实注册表**（mock webServer 跑一遍 apply 的结果）断言 —— 与代码住在哪个文件无关；
// ② 该路由的实现契约在**它现在所在的文件**里断言；③ 正文侧钉住"已搬走"（零路径字面量 + 一次调用）。
const nowPlayingSrc = readFileSync(mediaSrcPath('now-playing.js'), 'utf8');
const nowPlayingPaths = ['/media-status', '/audio-spectrum', '/now-playing', '/now-playing/artwork', '/media-control'];
const missingNowPlaying = nowPlayingPaths.filter((p) => !routes.some((r) => r.path === '/wallpaper-engine' + p));
check('host 路由形状不变（客户端/渲染页无需感知后端切换）',
  missingNowPlaying.length === 0, missingNowPlaying.join(', ') || '五条都在');
check('negative control: 同一条判据能点出没注册的路径',
  ['/media-status', '/not-registered'].filter((p) => !routes.some((r) => r.path === '/wallpaper-engine' + p)).join() === '/not-registered');
check('spectrum 路由回报 running（客户端据此决定装不装音频桥）',
  nowPlayingSrc.includes('running: st.audio.status ===') && nowPlayingSrc.includes('mediaBackend.status()'));
// ⚠️ 拆成两个面看（这是**口径修正**，不是放宽）：
//   · "门面**正文**零路径字面量" ⇒ 只看 lib/index.js（族文件的字面量本来就该在族文件里，
//     把加宽后的 hostSrc 拿来判这一半会把正确结构判成假红）；
//   · "一次调用" ⇒ 门面或**组件行入口**任一处有即可（本分支该族整体出户，调用点在组件入口）。
check('媒体状态族已搬出 lib/index.js（正文零路径字面量 + 一次调用）',
  !/path: `\$\{BASE\}\/(media-status|audio-spectrum|now-playing)/.test(readFileSync(join(root, 'lib', 'index.js'), 'utf8'))
    && /registerNowPlayingRoutes\(webServer, \{/.test(hostSrc));
check('settings 白名单不再保留 mediaLyricsOnline（在线歌词键已移除）', !hostKeeps('mediaLyricsOnline', true));

// 客户端：封面必须转成**自包含 data URL** —— 宿主给的是插件路由，
// 沙箱壁纸在 Desktop 上取不到（能力头栅栏只放行同源 frame）。
check('client 把封面降采样成 data URL 再推给壁纸',
  src.includes('async function fetchArtworkDataUrl(') && src.includes('createImageBitmap(')
    && src.includes('toDataURL("image/jpeg"') && src.includes('thumbnail: mediaArtData || undefined'));
check('client 按曲目缓存封面并重试（宿主下载封面是异步的）',
  src.includes('function scheduleArtworkFetch(') && src.includes('MEDIA_ART_MAX_TRIES'));
check('client 不再向渲染页透传歌词（lyrics 字段与 push key 里的歌词版本都已移除）',
  !src.includes('m.lyrics') && !src.includes('lyrRev') && src.includes('albumArtist: m.albumArtist || ""'));
// #416：running 判定先落到 mediaHostRunning（同一个原子值同时供 1Hz 降频与装桥用），
// 判据跟着钉这条链，而不是钉某一次调用的字面量。
check('音频桥按宿主 running 装卸（装了桥 = 渲染页放弃自带音频源）',
  src.includes('function syncAudioBridge(frame, running)')
  && src.includes('mediaHostRunning = d.running === true;')
  && src.includes('syncAudioBridge(frame, mediaHostRunning)'));
// 无真实频谱时收起「靠频谱才有内容」的合成层（#167）：没有音频输入时，音频可视化层
// 退化成一整块**空矩形**，而作者叠在其上的 scroll 照跑 ⇒ 屏幕上是一条匀速横爬的带子，
// 用户只会当成渲染故障。四条缺一不可：随桥态 / 场景身份**收敛**（#416 起不再每拍重跑，但翻转与换场景必须补）、两条收层判据
// 各自在场（合成层 / 频谱特效）、以及**可逆**（恢复采集要逐层还原，不能永久改场景）。
{
  const fnBody = (text, name) => {
    const i = text.indexOf('function ' + name + '(');
    if (i < 0) return '';
    const j = text.indexOf('\n}', i);
    return j < 0 ? text.slice(i) : text.slice(i, j);
  };
  const COMPOSELAYER = /layer\.image\.indexOf\("composelayer"\)/;
  const SPECTRUM = /fx\.file\.indexOf\("Simple_Audio_Bars"\)/;
  const reactiveWiring = (text) => {
    const body = fnBody(text, 'syncAudioReactiveLayers');
    return COMPOSELAYER.test(body) && SPECTRUM.test(body)
      && /const wantHide = !running;/.test(body)
      && /layer\.visible = true;/.test(body);
  };
  check('音频桥收敛音频反应层（合成层 + 频谱特效两条判据都在）',
    /syncAudioReactiveLayers\(frame, running\)/.test(fnBody(src, 'syncAudioBridge')) && reactiveWiring(src),
    '#167：没频谱 → 那层只是一块空矩形 + 作者的 scroll 平移');
  // #416：收敛从「与桥同拍（20Hz）」改成「桥态翻转 / 场景换新」时才跑。判据不能只钉
  // 「有调用」—— 那样把门去掉也能过；要连门、场景身份刷新、调用三件一起钉住。
  const bridgeGate = (text) => {
    const body = fnBody(text, 'syncAudioBridge');
    return /const scene = frame\.contentWindow && frame\.contentWindow\.__scene;/.test(body)
      && /mediaSceneRef !== scene \|\| mediaBridgeRunning !== running/.test(body)
      && /mediaSceneRef = scene;/.test(body)
      && /syncAudioReactiveLayers\(frame, running\);/.test(body);
  };
  check('音频层收敛只在「桥态翻转 / 场景换新」时发生（#416：不再 20Hz 遍历整层）',
    bridgeGate(src), '40 层场景 × 20Hz = 每秒 800 次字符串匹配，纯浪费');
  check('negative control: 去掉收敛门 ⇒ 判红',
    !bridgeGate(src.replace('mediaSceneRef !== scene || mediaBridgeRunning !== running', 'true')));
  check('negative control: 去掉场景身份刷新（换场景不再重收）⇒ 判红',
    !bridgeGate(src.replace('mediaSceneRef = scene;', '')));
  check('negative control: 放宽成「所有合成层」或去掉可逆分支都会被判出',
    !reactiveWiring(src.replace(/layer\.image\.indexOf\("composelayer"\) < 0/g, 'false'))
      && !reactiveWiring(src.replace('layer.visible = true;', '')));
}

// ── #416：频谱轮询的消费者判据 / 降频 / 超时看门狗 ────────────────────────────
// 原实现只有「帧还在不在」一个判据：暂停、隐藏、包内没音频层时照打 20Hz，每拍
// touch() 给 media-bridge 续命，15 分钟的 idle-stop 永远到不了期（实测暂停后仍 19.6 次/秒）。
{
  const fnBody = (text, name) => {
    const i = text.indexOf('function ' + name + '(');
    if (i < 0) return '';
    const j = text.indexOf('\n}', i);
    return j < 0 ? text.slice(i) : text.slice(i, j);
  };
  const pollGates = (text) => {
    const body = fnBody(text, 'startMediaSync');
    return /if \(document\.hidden \|\| !isEffectivelyPlaying\(\)\) return;/.test(body)
      && /const spectrumEvery = mediaHostRunning === false \? 20 : 1;/.test(body)
      && /AbortSignal\.timeout\(2000\)/.test(body);
  };
  check('频谱轮询在隐藏 / 暂停 / 遮挡时早退（#416：不再给 media-bridge 续命）', pollGates(src));
  check('negative control: 去掉 hidden/播放态早退 ⇒ 判红',
    !pollGates(src.replace('if (document.hidden || !isEffectivelyPlaying()) return;', '')));
  check('negative control: 去掉 running=false 的 1Hz 降频 ⇒ 判红',
    !pollGates(src.replace('mediaHostRunning === false ? 20 : 1', '1')));
  check('negative control: 去掉 2s 超时看门狗 ⇒ 判红',
    !pollGates(src.replaceAll('AbortSignal.timeout(2000)', 'undefined')));
}

// ── #416 行为面：真跑一遍定时回调，数每秒请求数（静态判据证明不了「到底发了几次」）──
// 口径：一个 tick = 50ms。播放中 100 tick = 5s ⇒ 频谱 100 次（20Hz）、Now Playing 5 次（1Hz）；
// 隐藏 / 暂停 ⇒ 0 次；宿主 running=false ⇒ 首拍之后按 1Hz 降频（5s 内个位数）。
{
  const mediaFrameSrc = readFileSync(join(root, 'src', 'client', 'media-frame.js'), 'utf8');
  const bootMedia = (opts = {}) => {
    const state = { playing: true, hostRunning: true, ...opts };
    const calls = [];
    const bridgeCalls = [];
    const spectrumWaiters = [];
    let tick = null;
    const frame = {
      isConnected: true,
      contentWindow: {
        __wp: {
          setAudioBridge(fn) { bridgeCalls.push(fn); },
          setMedia() {},
          setMediaControl() {},
        },
        __scene: { layers: opts.layers || [] },
      },
    };
    const selection = {
      audioSource: 'auto',
      mediaIntegration: opts.mediaIntegration !== false,
      playbackMode: opts.playbackMode || 'interactive',
      sceneLiveActive: true,
    };
    const sandbox = {
      document: { hidden: false, body: {} },
      window: { devicePixelRatio: 1 },
      performance: { now: () => 0 },
      AbortSignal,
      setInterval: (fn) => { tick = fn; return 1; },
      clearInterval: () => {},
      // 媒体同步已改成自调度 setTimeout（暂停 1s / 播放 50ms / 背景 Now Playing 1s）：把这两个周期的回调记为 tick。
      setTimeout: (fn, ms) => { if (ms === 50 || ms === 1000) tick = fn; return 1; },
      clearTimeout: () => {},
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      selection,
      isEffectivelyPlaying: () => state.playing,
      apiJson: (path, o) => {
        calls.push({ path, opts: o });
        if (opts.deferSpectrum && path === '/audio-spectrum') {
          return new Promise((resolve) => {
            spectrumWaiters.push(() => resolve({
              ok: true, status: 200, data: { ok: true, running: state.hostRunning, bands: [1, 2, 3] },
            }));
          });
        }
        return Promise.resolve({ ok: true, status: 200, data: { ok: true, running: state.hostRunning, bands: [1, 2, 3] } });
      },
      apiFetch: async () => ({ ok: true }),
      apiPostJson: async () => ({ ok: true }),
      syncMediaControl: () => {},
      reportClientDiag: () => {},
      liveWatch: opts.deferSpectrum ? { frame } : null,
    };
    const api = runInNewContext(mediaFrameSrc + '\n;({ startMediaSync, restartMediaSyncForLiveFrame });', sandbox, { filename: 'media-frame.js' });
    if (opts.start !== false) api.startMediaSync(frame);
    return {
      calls,
      bridgeCalls,
      hasTimer: () => typeof tick === 'function',
      setHidden(v) { sandbox.document.hidden = v; },
      setPlaying(v) { state.playing = v; },
      setHostRunning(v) { state.hostRunning = v; },
      setPlaybackMode(v) { selection.playbackMode = v; },
      restart() { api.restartMediaSyncForLiveFrame(); },
      pendingSpectrum() { return spectrumWaiters.length; },
      resolveSpectrum() { const resolve = spectrumWaiters.shift(); if (resolve) resolve(); return Boolean(resolve); },
      async ticks(n) {
        for (let i = 0; i < n; i += 1) { tick(); await new Promise((r) => { setImmediate(r); }); }
      },
    };
  };
  const count = (h, path) => h.calls.filter((c) => c.path === path).length;
  const baseline = bootMedia();
  await baseline.ticks(100);
  check('播放中频谱 ≈20 次/秒、Now Playing 1 次/秒（#416 基线）',
    count(baseline, '/audio-spectrum') === 100 && count(baseline, '/now-playing') === 5,
    'spectrum=' + count(baseline, '/audio-spectrum') + ' nowPlaying=' + count(baseline, '/now-playing'));
  check('频谱请求带 2s 超时看门狗（signal 在 init 里）',
    Boolean(baseline.calls[0] && baseline.calls[0].opts && baseline.calls[0].opts.signal));
  const hiddenCase = bootMedia();
  hiddenCase.setHidden(true);
  await hiddenCase.ticks(100);
  const pausedCase = bootMedia({ playing: false });
  await pausedCase.ticks(100);
  check('页面隐藏 / 壁纸暂停时频谱请求为 0（#416 主判据：不再给 media-bridge 续命）',
    count(hiddenCase, '/audio-spectrum') === 0 && count(pausedCase, '/audio-spectrum') === 0,
    'hidden=' + count(hiddenCase, '/audio-spectrum') + ' paused=' + count(pausedCase, '/audio-spectrum'));
  const degraded = bootMedia({ hostRunning: false });
  await degraded.ticks(100);
  const degradedCount = count(degraded, '/audio-spectrum');
  check('宿主 running=false 时频谱退到 1Hz（5s 内个位数，不是 100 次）',
    degradedCount >= 4 && degradedCount <= 7, 'spectrum=' + degradedCount);
  check('宿主 running=false 时不装音频桥（保持原负向语义：桥调用全为 null）',
    degraded.bridgeCalls.length > 0 && degraded.bridgeCalls.every((fn) => fn === null),
    'bridge=' + degraded.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));

  // #578 背景模式：不拉 /audio-spectrum、不装音频桥，只保留 1Hz Now Playing。
  const bgCase = bootMedia({ playbackMode: 'background' });
  await bgCase.ticks(100);
  check('#578 背景模式：0 次 /audio-spectrum、音频桥保持 null、Now Playing 元数据照常轮询',
    count(bgCase, '/audio-spectrum') === 0
      && count(bgCase, '/now-playing') === 100
      && bgCase.bridgeCalls.length > 0 && bgCase.bridgeCalls.every((fn) => fn === null),
    'spectrum=' + count(bgCase, '/audio-spectrum') + ' nowPlaying=' + count(bgCase, '/now-playing')
      + ' bridge=' + bgCase.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));
  const quietCase = bootMedia({ playbackMode: 'background', mediaIntegration: false });
  check('#578 背景模式且媒体集成关闭：不创建定时器/不轮询',
    !quietCase.hasTimer() && quietCase.calls.length === 0,
    'timer=' + quietCase.hasTimer() + ' calls=' + quietCase.calls.length);
  const audioLayer = {
    image: 'composelayer_0', visible: true, visibleSelf: true,
    effects: [{ file: 'Simple_Audio_Bars_01' }],
  };
  const layerCase = bootMedia({ playbackMode: 'interactive', hostRunning: false, layers: [audioLayer] });
  await layerCase.ticks(2);
  const hiddenWhileInteractive = audioLayer.visible === false;
  layerCase.setPlaybackMode('background');
  await layerCase.ticks(1);
  check('#578 背景模式恢复此前因宿主 running=false 被收起的音频反应层（模拟频谱照常可见）',
    hiddenWhileInteractive && audioLayer.visible === true && audioLayer.visibleSelf === true,
    'hidden=' + hiddenWhileInteractive + ' visible=' + audioLayer.visible + '/' + audioLayer.visibleSelf);

  // #578 运行时切换：interactive→background 立即停频谱并卸桥；切回 interactive 重新启动。
  const dynamic = bootMedia({ playbackMode: 'interactive' });
  await dynamic.ticks(10);
  const beforeSpectrum = count(dynamic, '/audio-spectrum');
  const bridgedBefore = dynamic.bridgeCalls.some((fn) => typeof fn === 'function');
  dynamic.setPlaybackMode('background');
  await dynamic.ticks(1);
  const afterBackground = count(dynamic, '/audio-spectrum');
  check('#578 interactive→background：立即不再发 /audio-spectrum，音频桥置 null',
    bridgedBefore && afterBackground === beforeSpectrum
      && dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1] === null,
    'spectrum=' + beforeSpectrum + '→' + afterBackground + ' lastBridge=' + dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1]);
  dynamic.setPlaybackMode('interactive');
  await dynamic.ticks(3);
  const afterInteractive = count(dynamic, '/audio-spectrum');
  check('#578 background→interactive：频谱轮询恢复，音频桥重新安装',
    afterInteractive > afterBackground
      && typeof dynamic.bridgeCalls[dynamic.bridgeCalls.length - 1] === 'function',
    'spectrum=' + afterBackground + '→' + afterInteractive);

  // 审查回归（PR #583）：旧代次的 /audio-spectrum 响应在切到 background 后才返回，
  // 不得再写状态/重装桥；旧 finally 也不得清掉新代次正在进行的请求的 busy。
  const stale = bootMedia({ deferSpectrum: true, playbackMode: 'interactive' });
  await stale.ticks(1);
  const staleFirstPending = stale.pendingSpectrum();
  stale.setPlaybackMode('background');
  stale.restart();
  await stale.ticks(1);
  const spectrumBeforeStaleResolve = count(stale, '/audio-spectrum');
  stale.resolveSpectrum();
  await new Promise((r) => { setImmediate(r); });
  await new Promise((r) => { setImmediate(r); });
  check('#583 review：background 重启后到达的旧频谱响应不得重新安装音频桥',
    staleFirstPending === 1 && spectrumBeforeStaleResolve === 1
      && stale.bridgeCalls.length > 0 && stale.bridgeCalls.every((fn) => fn === null),
    'pending=' + staleFirstPending + ' spectrum=' + spectrumBeforeStaleResolve
      + ' bridge=' + stale.bridgeCalls.map((fn) => (fn === null ? 'null' : 'fn')).join(','));
  // 旧 finally 的 busy 守卫：background→interactive 新请求 B 在途时，resolve 旧的 A；
  // 如果 A 的 finally 把模块级 busy 清成 false，下一 tick 会错误地再发 C。
  stale.setPlaybackMode('interactive');
  stale.restart();
  await stale.ticks(1);
  const afterNewRequest = count(stale, '/audio-spectrum');
  await stale.ticks(1);
  check('#583 review：旧频谱请求的 finally 不会清掉新代次的 mediaFetchBusy',
    afterNewRequest === 2 && count(stale, '/audio-spectrum') === 2 && stale.pendingSpectrum() === 1,
    'newReq=' + afterNewRequest + ' afterTick=' + count(stale, '/audio-spectrum')
      + ' pending=' + stale.pendingSpectrum());
  stale.resolveSpectrum();
  await new Promise((r) => { setImmediate(r); });
  await new Promise((r) => { setImmediate(r); });
  check('#583 review：新代次的频谱响应仍能正常安装音频桥',
    typeof stale.bridgeCalls[stale.bridgeCalls.length - 1] === 'function');
}
// 媒体控制面（控制反转）：场景壁纸里 Now Playing 组件的按钮由渲染页推断成动作，
// 打到宿主注入的控制面 → POST /media-control → 中间件真控播放器。判据按**源码形态**
// 写成谓词（于是负对照能喂合成输入），三条缺一不可：控制面装载（五个动作齐）、
// 与显示面分离（按 window 记忆 + 卸载时才清）、动作名与宿主路由契约一致。
{
  const CONTROL_ACTIONS = ['play', 'pause', 'playPause', 'skipNext', 'skipPrevious'];
  const controlWiring = (text) =>
    text.includes('function syncMediaControl(frame)')
    && text.includes('wp.setMediaControl(controls)')
    && text.includes('mediaControlWin === win')
    && text.includes('wp.setMediaControl(null)')
    && CONTROL_ACTIONS.every((a) => text.includes('"' + a + '"'))
    && text.includes('apiPostJson("/media-control", { action })');
  check('client 装媒体控制面（五个动作 → 宿主 /media-control；装一次按 window 记忆、卸载时清）',
    controlWiring(src), '控制反转的宿主半：壁纸按钮 → 真实播放器');
  check('negative control: 卸载不清 / 不按 window 记忆 / 缺动作的三种坏形态都被判出',
    !controlWiring('function syncMediaControl(frame) { wp.setMediaControl(controls); }')
      && !controlWiring(src.replace('mediaControlWin === win', 'false'))
      && !controlWiring(src.replace('apiPostJson("/media-control", { action })', 'apiJson("/now-playing")')));
}
check('host 侧 /media-control 只收 POST + 动作走 mediaBackend.control（不在路由里触发懒启动）',
  nowPlayingSrc.includes('path: `${BASE}/media-control`')
    && nowPlayingSrc.includes('mediaBackend.control(action)')
    && !/media-control[\s\S]{0,700}ensureMedia\(\)/.test(nowPlayingSrc));
// 「系统音频反应 / 媒体信息」两键已**退役为常开**（用户口径：默认接入，
// 设置页与侧边栏都不再提供页面定义）。三件事一起钉：① schema 侧 kind 'const'（读取
// 时老配置里的关闭值被默认值取代）+ 默认 on；② UI 侧两个来源（设置页签渲染器 /
// 快捷播放面板）按**代码**（剥注释）都不得再出现这两个开关。
// （原第三个键「在线歌词」已整条删除 —— 连设置键一起，见上面的白名单判据。）
{
  // 退役键的残留判据按**代码键**判（`switchRow` 同行出现 `mediaIntegration` / `audioSource`），
  // 不按文案判：文案是 i18n 键，键本身由 schema 决定（ADR-0007 第 1、4 问）。
  const bindsRetired = (text) => text.split('\n')
    .filter((line) => line.includes('switchRow(')
      && (line.includes('mediaIntegration') || line.includes('audioSource')));
  const tabsCode = stripComments(tabsSrc);
  const qpCode = stripComments(readFileSync(join(root, 'src', 'ui', 'quick-panel.js'), 'utf8'));
  check('两键退役为常开（schema kind const + 默认接入）',
    schemaMod.DEFAULTS.audioSource === 'auto' && schemaMod.KINDS.audioSource.kind === 'const'
      && schemaMod.DEFAULTS.mediaIntegration === true && schemaMod.KINDS.mediaIntegration.kind === 'const'
      && !('mediaLyricsOnline' in schemaMod.DEFAULTS) && !('mediaLyricsOnline' in schemaMod.KINDS),
    'kinds=' + schemaMod.KINDS.audioSource.kind + '/' + schemaMod.KINDS.mediaIntegration.kind
      + ' · defaults=' + schemaMod.DEFAULTS.audioSource + '/' + schemaMod.DEFAULTS.mediaIntegration
      + ' · lyrics 键=' + ('mediaLyricsOnline' in schemaMod.DEFAULTS));
  check('两个退役键没有在设置页与快捷面板留下 switchRow 绑定（按代码判，注释里提到不算）',
    bindsRetired(tabsCode).length === 0 && bindsRetired(qpCode).length === 0,
    '残留行数：' + (bindsRetired(tabsCode).length + bindsRetired(qpCode).length));
  // 负对照：同一条判据喂合成文本 —— 真出现开关文案必须被判出（判据不是恒真）。
  check('negative control: 合成代码里再绑这两个键会被同一条判据点出',
    bindsRetired('switchRow(weT("x"), sel.mediaIntegration === true,').length === 1
      && bindsRetired('switchRow(weT("y"), sel.audioSource !== "off",').length === 1);
  // 「在线歌词」不是"退役成常开"，而是**整条删除**（含设置键）：文案里出现它属于残留。
  check('在线歌词不再是常开键（整条删除，schema 里没有这个 key）',
    !('mediaLyricsOnline' in schemaMod.KINDS) && !('mediaLyricsOnline' in schemaMod.DEFAULTS));

// 用户口径（更新）：侧栏壁纸列表的类型档（全部 / 场景 / 网页 / 视频 / 图片）
// **与设置页是同一个键 `typeFilter`** —— 类型变动两处同步、不做单独的档（原「面板本地
// 瞬态 qpType + 两层交集空态兜底」整套退役：不再 setTransient("qpType")、不再有默认档
// 行、空态不再有"没有交集/完整操作链"提示）。「图片」是后补的一档（上传的单文件图片
// 壁纸）：判据按**同一份档位表**逐档核对，再加一条负对照 —— 少一档必须被判红。
  // 判据只钉**档位 id 与绑定形态**（`{ id: "<id>", label: weT(…) }`）：文案即 i18n 键，
  // 键与英文词表的双向对账由 `test/verify-i18n.mjs` 守（ADR-0007 第 4 问）。
  const QP_TYPE_IDS = ['scene', 'web', 'video', 'image'];
  const sideTypeFilterOk = (text) => text.includes('function qpTypes()')
    && QP_TYPE_IDS.every((id) => text.includes('{ id: "' + id + '", label: weT('))
    && text.includes('typeAllow.indexOf(w.type) === -1');
  check('侧栏列表类型筛选：四档齐全（含「图片」）+ 与设置页同键同步（setSetting typeFilter，勾选集合）',
  // i18n（中文原文即键）之后：容器从文件顶层常量改成 `qpTypes()`（每次渲染现建，
  // 否则文案会冻在加载期），每档 label 各自走 `weT("…")` —— 判据只认"档位 id 仍绑着
  // 一个 weT 键"，不认具体文案、也不认包装形态（认形态的判据会在下一次改写法时静默失效）。
    sideTypeFilterOk(qpSrc)
    && qpSrc.includes('setSetting("typeFilter", next)')
    && !qpSrc.includes('setTransient("qpType"')
    && !qpSrc.includes('sel.qpType')
    && !src.includes('qpType: "all"'));
  // 旧空态的「没有交集 / 完整操作链」两句提示随 qpType 瞬态整条退役 ⇒ 不再钉文案
  //（文案不进判据，ADR-0007 第 4 问；退役本身由上面三条按键的断言负责）。
  // 负对照：同一条判据喂"少一档"的合成文本，必须被判红（判据不是恒真）。
  check('negative control: 少一档（缺「图片」）会被同一条判据点出',
    !sideTypeFilterOk(qpSrc.replace('{ id: "image", label: weT(', '{ id: "image-x", label: weT('))
      && sideTypeFilterOk(qpSrc));
  // ↑ 本段与"三键退役"共用同一个 `{ … }` 块（原先那条 check 的收尾 `}` 就在这里）——
  //   不要再包一层 `{}`：块会多开一层，整个文件在 EOF 报 "Unexpected end of input"。
}
// 用户口径（2026-10-30 / issue #294）：设置页切「类型」不得把**正在应用**的壁纸干掉，
// 也不得改变轮播成员与「下一张」⇒ 类型档只筛选择器网格的显示：
//   · 播放闸门 keepPlayingWallpaper 只收分级档（类型档没有入参）；
//   · 轮播候选 / 「下一张」走 isRotationEligible（可播放 ∧ 分级上限，同样不读类型档），
//     所以 revalidateSelection 里不再需要「仅被类型档排除」的换台豁免（typeOnlyExcluded
//     已退役）。分级闸门照旧干掉并解释 —— 那一半钉在 verify-playback-controls E 段。
{
  const gateKeepsPlaying = (clientText, prepText) =>
    clientText.includes('const keepCurrent = keepPlayingWallpaper(cur, selection.contentRatingFilter, selection.uploadMaxBytes)')
      && !clientText.includes('typeOnlyExcluded')
      && clientText.includes('isRotationEligible(w, selection.contentRatingFilter, selection.uploadMaxBytes)')
      && prepText.includes('if (!w || !keepPlayingWallpaper(w, selection.contentRatingFilter, selection.uploadMaxBytes))');
  check('类型档只筛显示：播放闸门与轮播候选都不读类型档（typeOnlyExcluded 已退役）',
    gateKeepsPlaying(src, prepSrc));
  // 负对照：把轮播候选换回「读类型档」的旧形态（变异输入），同一条判据必须判否。
  check('negative control: 轮播候选改回读类型档的形态会被同一条判据点出',
    !gateKeepsPlaying(src.split('isRotationEligible(w, selection.contentRatingFilter, selection.uploadMaxBytes)')
      .join('isRotatableWallpaper(w, selection.contentRatingFilter, selection.typeFilter, selection.uploadMaxBytes)'), prepSrc)
      && gateKeepsPlaying(src, prepSrc));
}
// 场景/网页实时渲染**默认开** —— 这是用户可见的默认值，三处一起钉：DEFAULTS 的值、
// KINDS 的普通 bool 类型（缺键值取 DEFAULTS）、以及面板/活层的判据形态（显式 `=== true`）。
// 规范化层负责把缺键补成 DEFAULTS；消费端不再自行按"缺键 = 开"兜底。
{
  const countOf = (s, needle) => s.split(needle).length - 1;
  check('「场景实时渲染」默认开（DEFAULTS=true + KINDS bool + 缺键两侧读作开）',
    schemaMod.DEFAULTS.sceneLive === true && schemaMod.KINDS.sceneLive.kind === 'bool'
      && schemaMod.sanitizeFromSchema({}, 'client').sceneLive === true
      && sanitizeHost({}).sceneLive === true,
    'DEFAULTS.sceneLive=' + String(schemaMod.DEFAULTS.sceneLive));
  check('面板/活层判据是显式 `=== true` 形态（面板 ≥4 处 + live 层 ≥1 处）',
    countOf(tabsSrc, 'sel.sceneLive === true') >= 4
      && countOf(liveSrc, 'selLike.sceneLive === true') >= 1,
    'panel=' + countOf(tabsSrc, 'sel.sceneLive === true') + ' live=' + countOf(liveSrc, 'selLike.sceneLive === true'));
  // 负对照：默认翻成关，同一条判据必须变假 —— 证明上面两条不是恒真。
  const savedSceneLiveDefault = schemaMod.DEFAULTS.sceneLive;
  schemaMod.DEFAULTS.sceneLive = false;
  const flipped = schemaMod.DEFAULTS.sceneLive === true
    && schemaMod.sanitizeFromSchema({}, 'client').sceneLive === true;
  schemaMod.DEFAULTS.sceneLive = savedSceneLiveDefault;
  check('负对照：默认改成关 ⇒ 同一条判据变假', flipped === false && schemaMod.DEFAULTS.sceneLive === true);
}
check('host builds the property seed from project.json + 覆盖值',
  /function buildSeedScript\(entryAbs, token\)/.test(hostSrc) && /parseUserPropDefs\(pj, overrides/.test(hostSrc)
    && /userPropsFor\(token\)/.test(hostSrc));
check('host 侧属性解析模块（order 浮点 / combo 保类型 / 逐键本地化 / condition）',
  existsSync(join(root, 'lib', 'we-props.js'))
    && /parseUserPropDefs/.test(readFileSync(join(root, 'lib', 'we-props.js'), 'utf8')));
check('settings 白名单保留 userProps（按 token 存标量）',
  JSON.stringify(sanitizeHost({ userProps: { tok: { c: 'x', n: 1, obj: { bad: 1 } } } }).userProps)
    === '{"tok":{"c":"x","n":1}}');
// i18n 之后按钮文案走 `weT("…")`（中文原文即键）—— 判据改认带包装的形态，
// 顺序判据仍锚在"属性入口在播放/暂停按钮之前"这个**位置关系**上。
const propsEntryOk = (text) =>
  text.includes('(current.type === "scene" || current.type === "web") && sel.propsUrl')
  && !text.includes('we-picker__btn--props')
  && text.indexOf('weT("壁纸属性")') !== -1
  && text.indexOf('weT("壁纸属性")') < text.indexOf('weT("暂停")');
check('「壁纸属性」按钮：仅场景/网页壁纸 + 常规按钮样式（并入播放控制行、排在「暂停」之前）',
  propsEntryOk(tabsSrcAll), '取文 = 页签族 + 包内四节并集（S3c 起当前壁纸节住在包里）');
// 负对照：只给页签族（不并包内节）⇒ 同一条判据必须判红（否则"搬到包里"会让这条判据静默失效）。
check('negative control: 取文漏掉包内「当前壁纸」节 ⇒ 「壁纸属性」判据判红', !propsEntryOk(tabsSrc));
// 「侧栏播放控制行」这一节钉两件事：全局主按钮款式不被二次覆盖、窄容器下控制行不溢出。
// 两件都只看**当前形态**，不涉及某枚具体按钮。
{
  // 全局 primary 款式仍是"实心底 + 墨随 accent"（src/styles/ext.js 那条未限定作用域的覆盖
  // 是历史上真实发生过的隐形 bug —— 这里正面钉住 panel 段那条主规则还在、且 ext 域
  // 中不再有第二份 .we-picker__btn--primary 覆盖把它压掉）。
  const extStyleSrc = readFileSync(join(root, 'src', 'styles', 'ext.js'), 'utf8');
  check('全局主按钮款式不被 styles 的 ext 域二次覆盖（隐形 bug 防复发）',
    stylesSrc.includes('color: var(--we-accent-ink, #fff);')
      && !/^\s*\.we-picker__btn--primary\s*\{/m.test(extStyleSrc),
    'ext 覆盖规则数=' + (extStyleSrc.match(/^\s*\.we-picker__btn--primary\s*\{/m) || []).length
      + ' extStyleSrc.length=' + extStyleSrc.length);
  // 窄容器不溢出：播放控制行多枚按钮（暂停/刷新/清除，外加场景壁纸的「壁纸属性」），
  // 官方右栏最窄 276px 时可能放不下 ⇒ 控制行必须允许整组折行、按钮组带
  // margin-left: auto（折行时靠右）。判据钉两个声明在**同一条规则**上。
  const curRowRule = stylesSrc.match(/\.we-qp__current\s*\{[^}]*\}/);
  const actsRule = stylesSrc.match(/\.we-qp__current-actions\s*\{[^}]*\}/);
  check('窄容器防溢出：控制行 flex-wrap + 按钮组 margin-left: auto（折行右对齐）',
    Boolean(curRowRule) && /flex-wrap:\s*wrap/.test(curRowRule[0])
      && Boolean(actsRule) && /margin-left:\s*auto/.test(actsRule[0]),
    'row=' + (curRowRule ? curRowRule[0].replace(/\s+/g, ' ').trim() : 'MISSING')
      + ' | acts=' + (actsRule ? actsRule[0].replace(/\s+/g, ' ').trim() : 'MISSING'));
}
check('属性面板热更新走 __wp.updateWebProps',
  src.includes('function applyUserProps(') && src.includes('wp.updateWebProps(wire)'));
check('属性面板值以渲染页实时表为准（getProperties）',
  src.includes('wp.getProperties()') && src.includes('function loadUserPropDefs('));
// 求值器自 P1-7 起是**独立模块** src/core/we-cond.js（构建期内联回客户端作用域）。
// 断言改为三件事：模块在位、产物里确实有它、client.js 不再自带实现 —— 免得抽出去之后
// 两边各留一份（那正是要防的漂移）。
const weCondSrc = readFileSync(join(root, 'src', 'core', 'we-cond.js'), 'utf8');
const bundleSrc = readFileSync(join(root, 'lib', 'client.js'), 'utf8');
check('条件求值器已抽成独立模块并被内联（fail open）',
  /\(function weEvalCondition|function weEvalCondition\(/.test(weCondSrc)
    && weCondSrc.includes('function weCondParse(')
    && bundleSrc.includes('function weEvalCondition(')
    && !src.includes('function weEvalCondition('));
check('场景就绪后回放覆盖值（无 HTML 种子通道）',
  // 声明留在 client.js（用户属性域），调用点在实时管线的挂载路径里（live-layer.js）。
  src.includes('function applyStoredUserProps(') && liveSrc.includes('applyStoredUserProps(selection)'));
// 用户口径：库视图只保留**顶部**返回按钮（底部那个是重复的）。
// 计数口径：UI 重构后选择壁纸是**页内下钻视图**（不再有遮罩/弹框）⇒ closePicker
// 只剩顶部「返回」按钮这 1 处绑定。
// P3-11 阶段 2：库视图标记已搬到 src/picker/picker-modal.js ⇒ 这三条文本断言跟着**所属文件**走
// （同下面诊断族那批"按所属文件分家"的口径）。计数口径仍覆盖**整个客户端半**
// （client.js + picker-modal.js），所以在别处再加一个返回/关闭绑定照样会被判出。
const modalSrc = readFileSync(join(root, 'src', 'picker', 'picker-modal.js'), 'utf8');
const clientHalf = src + '\n' + modalSrc;
// 官方侧栏接入（src/ui/sidebar-right.js）：能力门 / 两段注册 / 模式真源的断言读它。
const sidebarSrc = readFileSync(join(root, 'src', 'ui', 'sidebar-right.js'), 'utf8');
check('库视图只留顶部返回按钮（页内下钻，无遮罩绑定）',
  (clientHalf.match(/onClick: closePicker/g) || []).length === 1
    && modalSrc.includes('we-picker__modal-foot" },'),
  // ⚠️ 此前这里是 `&& modalSrc.includes('ESC 返回')` —— 断言**提示文案**，改一句话或换语言
  //    就判红（ADR-0007），已撤除。ESC 本身**不改动**：它由 verify-client.mjs 的
  //    「0b：ESC 关闭 picker」做**行为断言**（真派发 Escape + 非 Escape 负对照），
  //    比在这里读一句静态文案强得多 —— 别再加静态复制品。
  'closePicker 绑定数=' + ((clientHalf.match(/onClick: closePicker/g) || []).length));
// ── 抽屉形态：右侧左滑、装快捷播放面板 ──
// 钉三件事：滑动方向与宽度（`translateX`，不得出现 `translateY`）、内容与官方侧栏同源
// （QuickPanel，不另建 WallpaperPicker 副本）、弹框所有权只走一套机制
// （`repoPanelOwnsModal` 必须不存在）。
check('抽屉右侧左滑（360px、translateX；不再是顶部下落的 25vw/translateY）',
  stylesSrc.includes('width: 360px; max-width: 92vw;')
    && /we-repo-panel\s*\{[^}]*transform: translateX\(102%\)/.test(stylesSrc)
    && !/we-repo-panel\s*\{[^}]*translateY/.test(stylesSrc));
// 断言的是**机制**（同一个组件、壳只差 dock），不冻结 props 的字面形状 —— 面板渲染器
// 后来以 prop 形式加进来，写死 `{ dock: "drawer" }` 会让这条正确的改动判红（ADR-0007）。
check('抽屉与官方侧栏共用同一份 QuickPanel（不再是 WallpaperPicker 副本）',
  /React\.createElement\(QuickPanel, \{ dock: "drawer"/.test(src)
    && !src.includes('repoPanel: true')
    && !src.includes('repoPanelOwnsModal'));
check('官方侧栏接入用能力门 + 可选服务（不写进 inject，低版本宿主不会 park）',
  src.includes('installSidebarRight(ctx)')
    && sidebarSrc.includes('ctx.slots.inject("sidebar.right.pane.tab"')
    && sidebarSrc.includes('ctx.get("sidebarRightTabs")')
    && sidebarSrc.includes('ctx.get("sidebarRight")'));
// ── 侧栏三档页签（壁纸 / 外观 / 播放）──────────────────────────────────────
// 用户口径：设置页的「外观」「播放」两页也要能在侧栏快捷调（调参数时实时看壁纸效果）。
// 三件事各一条判据：① 页签栏的位置（在「轮播」之下 —— 当前壁纸与轮播三档都显示）；
// ② 两页与设置页**共用同一批渲染器**（surface 档少画设置页专属分组），不许在侧栏
// 自写一份控件；③ 页签记忆是 UI 状态（localStorage，不进 config.json）。
{
  const QP_TAB_ROWS = [['wallpaper', '壁纸'], ['playback', '播放'], ['appearance', '外观与玻璃']];
  // 页签栏夹在「轮播」与「底栏」之间（三个锚点都是只在对应节出现的类名）。
  const tabBarBetween = (text) => {
    const t = text.indexOf('we-tabs we-qp__tabs');
    return t >= 0 && text.indexOf('we-qp__group') < t && t < text.indexOf('we-qp__foot');
  };
  const qpTabsOk = (text) => text.includes('const QP_TABS = [') && tabBarBetween(text)
    && QP_TAB_ROWS.every(([id, label]) => text.includes('id: "' + id + '"')
      && text.includes('label() { return weT("' + label + '")'));
  check('侧栏三档页签齐全（壁纸 / 外观 / 播放）且页签栏在「轮播」之下、底栏之上', qpTabsOk(qpSrc));
  check('negative control: 页签栏挪到「轮播」之上会被同一条判据判出',
    !tabBarBetween('we-tabs we-qp__tabs … we-qp__group … we-qp__foot')
      && tabBarBetween('we-qp__group … we-tabs we-qp__tabs … we-qp__foot'));
  check('侧栏页签记忆只进 localStorage（同 qp-view / picker-tab 口径，不进 config.json）',
    qpSrc.includes('localStorage.getItem(QP_TAB_KEY)')
      && qpSrc.includes('localStorage.setItem(QP_TAB_KEY, id)')
      && !qpSrc.includes('setSetting("qpTab"') && !qpSrc.includes('"qpTab"'));
  // 两页 = 设置页同名页签的同一批渲染器；声音组统一收拢至「播放」页（壁纸页不再重复渲染）。
  const sharedRenderers = (text) => text.includes('renderAppearanceTab(sidebarRenderCtx(')
    && text.includes('renderEffectsTab(sidebarRenderCtx(')
    && (text.match(/renderAudioTab\(sidebarRenderCtx\(/g) || []).length === 1
    && !/switchRow\(weT\("壁纸音轨"/.test(text)
    && !/SliderRow\(weT\("音量"/.test(text);
  check('侧栏「外观」「播放」两页与设置页共用同一批渲染器（声音统一在播放页）',
    sharedRenderers(qpSrc));
  check('negative control: 在侧栏自写一份音量行会被同一条判据判出',
    !sharedRenderers(qpSrc + '\nswitchRow(weT("壁纸音轨"), true, () => {});\n'));
  // 渲染器的 surface 档：侧栏档与设置页共用渲染器，差异一律走 `surface` 门 ——
  // 行为级 golden 在 verify-client.mjs。
  const gated = (text, label) => new RegExp('!sidebarSurface &&[\\s\\S]{0,240}?weT\\("' + label + '"\\)').test(text);
  // ⚠️ 分档（ADR-0008 D4 **三次修订**，用户口径）：**「全局字体」两档都画**。
  //    二次修订曾把它单向迁进侧栏（门 `!sidebarSurface` 反转为 `sidebarSurface &&`），随后
  //    用户在设置页找不到该节、报"字体自定义被干掉了" —— 用户口径是"两边都有"。现在**两个
  //    方向都不带 surface 门**，折叠门（`fontOpen`，默认收起）保留；「输入光标」照旧两档都画。
  //    行层面的差异（玻璃高级行收在侧栏折叠块 / 预设方案只在设置页）仍由下面 MORE_CASES 钉。
  // ⚠️ 负向后顾 `(?<!!)`：不加它的话 `!sidebarSurface &&` 也含 `sidebarSurface &&`
  //    子串 ⇒ "门方向反了"的文本照样判绿（负对照会失效）。窗口 800 覆盖折叠头到节标签
  //    的 656 字符。
  const gatedSidebar = (text, label) => new RegExp('(?<!!)sidebarSurface &&[\\s\\S]{0,800}?weT\\("' + label + '"\\)').test(text);
  check('「全局字体」节两档都画（两个方向的 surface 门都已摘掉；折叠门保留；输入光标照旧无门）',
    !gated(tabsSrcWithFontSection, '全局字体') && !gatedSidebar(tabsSrcWithFontSection, '全局字体')
      && tabsSrcWithFontSection.includes('open && switchRow(weT("字体自定义"')
      && !gated(tabsSrcWithFontSection, '输入光标'));
  check('播放页的准备与诊断行（出图来源 / 实时帧 / 自定义画面 / 帧率上限 / 源信息 / 转码进度）只在设置页档渲染',
    // #429 后续：出图与抓帧整节由 section 开头的 `sidebarSurface` 早退挡掉（原先逐行 `!sidebarSurface &&`）。
    /if \(sidebarSurface \|\| \(!isScene && !isWeb\)\) return null;/.test(effectsSrcAll)
      && ['出图来源', '实时帧', '自定义画面', '帧率上限'].every((label) => effectsSrcAll.includes('weT("' + label + '"'))
      && effectsSrcAll.includes('!sidebarSurface && sel.type === "video" && sel.mediaInfo')
      && effectsSrcAll.includes('!sidebarSurface && sel.type === "video" && sel.transcodeState === "working"'));
  // 负对照只测**判据本身的牙**（喂合成文本），不断产品状态 —— 产品的"两档都画"由上面那条
  // 正面判据负责；把两者混在一条里，会让负对照因产品的红而红，掩盖"判据是否恒真"这个问题。
  check('negative control: 任一方向的 surface 门加回「全局字体」都会被判出（判据不是恒真）',
    gated('!sidebarSurface && React.createElement("div", { className: "we-picker__section" },\n'
      + '  React.createElement("span", { className: "we-picker__section-label" }, weT("全局字体")),', '全局字体') === true
    && gatedSidebar('sidebarSurface && React.createElement("div", { className: "we-picker__section" },\n'
      + '  React.createElement("span", { className: "we-picker__section-label" }, weT("全局字体")),', '全局字体') === true);
  check('侧栏档空态 CTA 切回壁纸页（不是设置页的库下钻）',
    tabsSrc.includes('sidebarSurface ? onPickWallpaper : onOpenPicker')
      && /}, sidebarSurface \? weT\("[^"]+"\) : weT\("[^"]+"\)\),/.test(tabsSrc)
      && qpSrc.includes('onPickWallpaper: () => switchQpTab("wallpaper")'));
  // ── 侧栏壁纸档的二级档（#503）：壁纸库 / 创意工坊 / 壁纸属性 ─────────────────
  // 交互口径 = **分段导航**（把「外观与玻璃」那套 bar 推广过来）：三档常驻在页签栏下方，
  // 点哪档画哪档 —— 「创意工坊」不再是一枚把内容区换掉的按钮，属性面板也不再靠"再点一次
  // 收起"退出。面板本体与设置页**共用同一个开关与同一个渲染器**（`propsPanelOpen` /
  // `renderUserPropsPanel`），不许在侧栏另存一份 —— 这条不变量不变。
  {
    // ① 源码级：档表、共用构件、旧的按钮式入口**真的搬走了**。
    {
      /** 壁纸页三档（id + 文案都在源码里；不许只留 id 让渲染期去猜）。 */
      const hasWallpaperSubs = (code) => code.includes('QP_WALLPAPER_SUBS')
        && code.includes('id: "library"') && code.includes('id: "workshop"') && code.includes('id: "props"')
        && code.includes('weT("壁纸库")') && code.includes('weT("创意工坊")') && code.includes('weT("壁纸属性")');
      check('壁纸页有二级档表：壁纸库 / 创意工坊 / 壁纸属性（id 与文案都在源码里）',
        hasWallpaperSubs(qpCode));
      check('negative control: 少一档 / 少一条文案都会被同一条判据判出',
        !hasWallpaperSubs(qpCode.replace('id: "props"', 'id: "x"'))
          && !hasWallpaperSubs(qpCode.replace('weT("创意工坊")', 'weT("x")')));
      // 复用「外观与玻璃」那件 bar（wePmxSubBar）—— 壁纸页**不许**另写一份 tablist：
      // 两份会各自漂移（类名 / aria / 紧凑形态各改一处就分叉）。
      const usesSharedBar = (code) => code.includes('wePmxSubBar({')
        && !code.includes('we-pmx-subtabs') && !code.includes('we-pmx-subtab"');
      check('二级 bar 复用外观页那件构件（wePmxSubBar），壁纸页不另写一份 tablist',
        usesSharedBar(qpCode));
      check('negative control: 自己画一份 tablist（写死 we-pmx-subtabs）会被同一条判据判出',
        !usesSharedBar(qpCode + ' className: "we-pmx-subtabs"'));
      // 旧的按钮式入口**真的搬走了**：类名在源码与样式里都必须销声匿迹。留一半最糟
      //（样式在、按钮没了 / 按钮在、样式没了），下一次改的人会以为还有第二套入口。
      const legacyGone = (code, styles) => !code.includes('we-qp__propsbtn')
        && !code.includes('we-qp__workshopbtn') && !code.includes('we-qp__entryrow')
        && !/\.we-qp__propsbtn|\.we-qp__workshopbtn|\.we-qp__entryrow/.test(styles);
      check('旧的「壁纸属性 / 创意工坊」按钮式入口已整体搬走（源码与样式里都不再出现）',
        legacyGone(qpCode, stylesSrc));
      check('negative control: 任一处残留（源码或样式）都会被同一条判据判出',
        !legacyGone(qpCode + '\n  className: "we-picker__btn we-qp__propsbtn",', stylesSrc)
          && !legacyGone(qpCode, stylesSrc + '\n  .we-qp__workshopbtn { color: red; }'));
      check('档位记忆键独立、且只记 UI 状态（qp-wallpaper-subtab，不进 config.json）',
        qpCode.includes('dsh-wallpaper-engine:qp-wallpaper-subtab')
          && !/setSetting\([^)]*qp-wallpaper-subtab/.test(qpCode));
      check('切换档位走模块级处理器（切档即落 localStorage + emit，不就地偷改 state）',
        /const switchQpWallpaperSub = \(id\) =>/.test(qpCode)
          && /localStorage\.setItem\(QP_WALLPAPER_SUB_KEY, id\)/.test(qpCode)
          && /switchQpWallpaperSub/.test(qpCode));
      // 属性档 ↔ 面板开关的同步必须**双向**：只在"有属性"时开、不在"没属性"时收，
      // 会让侧栏说「这张壁纸没有可调属性」而设置页那边开关仍开着 —— 两个壳读到两个事实。
      // （自动轮播切到视频壁纸时就会走到这条，不需要用户主动操作。）
      check('属性档在「这张壁纸没有可调属性」时把面板开关一起收掉（两个壳不打架）',
        qpCode.includes('else if (!propsAvailable && userPropsPanelOpen()) closeUserPropsPanel();'));
    }
    // ⚠️ 血泪判据：**面板渲染器必须是模块级声明**，不能是 `apply()` 里的闭包。
    //    `src/ui/sidebar-right.js` 是 prelude（在 `apply()` **之前**求值），它注册的渲染回调
    //    引用不到 apply 的作用域 ⇒ 真机上 `ReferenceError: renderUserPropsPanel is not defined`
    //    ⇒ React 卸载整棵树 ⇒ **整个页面空白**（实测复现；不是"这里不画"那种局部问题）。
    //    设置页那条路察觉不到：它经 ctx 显式收这个函数，所以只有侧栏会炸。
    {
      // 模块级 = 顶格声明（源码里 `function` 前没有缩进）。缩进只认 `[ \t]`：
      // `\s` 会跨行吞掉换行，CRLF 检出下 `^` 落在 `\r` 后、`\s+` 吃掉 `\n`，
      // 顶格声明前面是注释行就会被误判成"缩进形态"（LF 检出测不出来）。
      const isModuleLevel = (t) => /^function renderUserPropsPanel\(/m.test(t) && !/^[ \t]+function renderUserPropsPanel\(/m.test(t);
      check('面板渲染器是**模块级**声明（放回 apply() 闭包会让侧栏一点就整页白屏）',
        isModuleLevel(src));
      check('quick-panel 当自由变量用它（不许改成只认 prop —— 那会再掉回同一个坑）',
        qpCode.includes('renderUserPropsPanel()') && !qpCode.includes('props.renderUserPropsPanel'));
      check('两个挂载点都不再传它（它已不在闭包里，传了也没用）',
        !src.includes('QuickPanel, { dock: "drawer", renderUserPropsPanel }')
          && !sidebarSrc.includes('QuickPanel, { dock: "official", renderUserPropsPanel }'));
      check('negative control: 缩进写进 apply()（闭包形态）会被同一条判据判红',
        isModuleLevel('  function renderUserPropsPanel() {') === false);
    }
    // 共用同一个开关：两个壳（设置页 / 侧栏）不许各存一份 `propsPanelOpen`。
    // ⚠️ 同上：按**剥注释**的那份判，否则解释原理的散文里那句 `` `propsPanelOpen` `` 会被当成直读。
    check('「壁纸属性」开关只有一份（侧栏走 accessor，不另存一份状态）',
      (src.match(/let propsPanelOpen = /g) || []).length === 1
        && src.includes('function userPropsPanelOpen(')
        && qpCode.includes('userPropsPanelOpen()')
        && !qpCode.includes('propsPanelOpen'));
  }
  // ── 侧栏缩略图圆盘：圆度靠整圆裁切，不靠 mask ────────────────────────────────
  // 现场反馈"当前壁纸图片不够圆"。成因：外缘走 border-radius + overflow（把方盒子裁圆），
  // 同时又叠了 radial-gradient mask 去挖中心孔 —— mask 会提升一层光栅、把外缘抗锯齿弄糊。
  // 现在：外缘 = `clip-path: circle(50%)`，中心孔 = ::after 那枚描边圆环，整体不再用 mask。
  {
    const thumbRule = () => (/\.we-qp__thumb \{[^}]*\}/.exec(stylesSrc) || [''])[0];
    check('缩略图圆盘：整圆裁切（clip-path: circle）+ 方形外接盒；不再用 mask',
      /clip-path: circle\(50%\)/.test(thumbRule())
        && /aspect-ratio: 1 \/ 1/.test(thumbRule())
        && !/mask:/.test(thumbRule()));
    check('negative control: 退回「只靠 border-radius 裁圆 + mask 挖孔」会被同一条判据判出',
      !(() => {
        const r = thumbRule();
        return /clip-path: circle\(50%\)/.test(r.replace('clip-path: circle(50%);', ''))
          && !/mask:/.test(r + 'mask: radial-gradient(circle, transparent 0 3px, #000 4px);');
      })());
    check('中心孔仍由 ::after 的描边圆环画（不是叠色块；玻璃要能透出底色）',
      /\.we-qp__thumb::after \{[^}]*border: 1px solid/.test(stylesSrc)
        && /\.we-qp__thumb::after \{[^}]*border-radius: 50%/.test(stylesSrc));
  }
  // ── 侧栏列表的滚动链（真机回归：列表滚不动）────────────────────────────────
  // 布局靠"同级权重 + 源码顺序"决胜：`.we-qp--official .we-qp__section { flex: 0 0 auto }`
  // 与 `.we-qp--official .we-qp__library { flex: 1 1 auto }` 同为两个类，后者在源码里更晚
  // ⇒ 列表那节拿到弹性高度、它里面的 `overflow-y:auto` 才触发。**任何多一个类的写法**
  //（如 `.we-qp__tabbody--library > .we-qp__section`）会不看顺序地压过它 —— 列表随即被压成
  // 内容高、滚不动（用户实测到的那一版）。判据按**权重**判：给 `.we-qp__section` 设 flex
  // 的选择器不得比同族那条更重；再加一条顺序判据。
  {
    // 规则来自 styles.js 的 CSS：注释里也会出现这些类名（上面那条警告就写着坏写法）⇒ 先按
    // **CSS 词法**跳过注释与字符串再解析规则。不用"朴素块注释正则"（本仓 ⑦ 号规则：那类写法
    // 会从注释 / 字符串里开一个块注释，把中间的真实内容**静默删掉**）；CSS 也不套 JS 词法
    //（它没有行注释，`url(//host/x)` 会被误删）。
    const skipCssComments = (text) => {
      let out = '';
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '/' && text[i + 1] === '*') {
          const end = text.indexOf('*/', i + 2);
          i = end === -1 ? text.length : end + 1;
          out += ' ';
          continue;
        }
        if (text[i] === '"' || text[i] === "'") {
          const quote = text[i];
          out += quote;
          for (i++; i < text.length && text[i] !== quote; i++) out += text[i] === '\\' ? text[i++] + (text[i] || '') : text[i];
          out += quote;
          continue;
        }
        out += text[i];
      }
      return out;
    };
    const css = skipCssComments(stylesSrc);
    /** 规则清单（含 @media/@keyframes 的嵌套：按花括号深度切）。 */
    const rules = [];
    for (let i = 0; i < css.length; i++) {
      if (css[i] !== '{') continue;
      const sel = css.slice(css.lastIndexOf('}', i) + 1, i);
      let depth = 0; let k = i;
      for (; k < css.length; k++) {
        if (css[k] === '{') depth++;
        else if (css[k] === '}' && --depth === 0) break;
      }
      rules.push({ at: i, sel, body: css.slice(i + 1, k) });
      i = k;
    }
    const weightOf = (sel) => (sel.match(/\.[\w-]+/g) || []).length + (sel.match(/\[[^\]]+\]/g) || []).length;
    const baseSel = '.we-qp--official .we-qp__section';
    const sectionFlexRules = [];
    for (const r of rules) {
      if (!/(^|[;\s])flex\s*:/.test(r.body)) continue;
      for (const part of r.sel.split(',')) {
        const s = part.trim();
        if (/\.we-qp__section\b/.test(s)) sectionFlexRules.push({ at: r.at, sel: s, w: weightOf(s) });
      }
    }
    const libraryRule = rules.find((r) => r.sel.split(',').some((s) => s.trim() === '.we-qp--official .we-qp__library')
      && /(^|[;\s])flex\s*:\s*1 1 auto/.test(r.body));
    const tooHeavy = sectionFlexRules.filter((r) => r.w > weightOf(baseSel));
    check('侧栏列表的滚动链：给 .we-qp__section 设 flex 的选择器不得比 `' + baseSel + '` 更重',
      sectionFlexRules.length >= 1 && tooHeavy.length === 0,
      tooHeavy.map((r) => r.sel + '(' + r.w + ')').join(' | ')
        || sectionFlexRules.length + ' 条同权重规则（靠源码顺序决胜）');
    check('列表那节的 `flex: 1 1 auto` 必须晚于同权重那条 `flex: 0 0 auto`（顺序即胜负）',
      Boolean(libraryRule) && sectionFlexRules.every((r) => libraryRule.at > r.at));
    check('negative control: `.we-qp__tabbody--library > .we-qp__section` 那条坏写法会被同一条判据判出',
      weightOf('.we-qp--official .we-qp__tabbody--library > .we-qp__section') > weightOf(baseSel));

    // ── 属性下钻的滚动（真机回归：属性多的壁纸，面板显示不全且滚不动）──────────────
    // 土壤与「列表滚不动」同一条：宿主页签内容区是固定高 + overflow:hidden（见 styles.js 里
    // .we-qp--official 那段），壁纸档又挂 --library 特意不自己滚 —— 滚动交给列表。属性下钻
    // 那一屏**没有列表** ⇒ 面板自己必须是滚动容器，否则内容被裁掉，且从它到 body 之间
    // **没有任何"用户滚得动"的祖先**（overflow:hidden 的容器程序上也能 scrollTop，但用户
    // 滚不动 —— 那正是这条 bug 的形态；真浏览器判定台见
    // test/tools/sidebar-props-scroll-rig.mjs）。判据 = 面板自带滚动 + 前提（内容区裁切）
    // + 有界高，另配负对照。
    const ruleOfSel = (sel) => rules.find((r) => r.sel.split(',').some((s) => s.trim() === sel));
    const userScroll = (body) => /(^|[;\s])overflow(-y)?\s*:\s*(auto|scroll)/.test(body);
    const drillRule = ruleOfSel('.we-qp--official .we-qp__propsview--drill');
    check('属性下钻：官方档的面板自带纵向滚动（宿主页签内容区不替它滚）',
      Boolean(drillRule) && userScroll(drillRule.body),
      drillRule ? drillRule.body.trim().replace(/\s+/g, ' ') : '找不到 .we-qp--official .we-qp__propsview--drill 规则');
    check('negative control: 把 overflow-y 去掉后同一条判据判红',
      Boolean(drillRule) && !userScroll(drillRule.body.replace(/overflow-y\s*:\s*(auto|scroll)\s*;?/, '')));
    check('属性下钻：面板在 flex 列里有界高（flex: 1 1 auto + min-height: 0，否则滚动条永远不出现）',
      Boolean(drillRule) && /(^|[;\s])flex\s*:\s*1 1 auto/.test(ruleOfSel('.we-qp__propsview--drill').body)
        && /(^|[;\s])min-height\s*:\s*0/.test(ruleOfSel('.we-qp__propsview--drill').body));
    const libTabbody = ruleOfSel('.we-qp--official .we-qp__tabbody--library');
    check('前提（这条判据的土壤）：壁纸档的页签内容区是裁切而不是滚动',
      Boolean(libTabbody) && /(^|[;\s])overflow(-y)?\s*:\s*hidden/.test(libTabbody.body));
  }
  // ── 需求④（两边数据一致）：侧栏不持有第二份状态 ──
  // ① 外观 / 画面处理器**提升到模块级**（在 WallpaperPicker 之前声明）—— 两处调的是
  //    同一份实现，不是两份手抄；
  // ② 渲染器解构的每个 ctx 字段，侧栏这一侧都要有交代（提供，或进 setting-only 名单
  //    由"取用即抛错"的占位器兜住）—— 将来渲染器加字段，这里会红；
  // ③ 侧栏两页零裸写（`selection.X =` 计数为 0）。
  const PROMOTED = ['onScrim', 'onWallpaperOpacity', 'onBorder', 'onBlur', 'onWallpaperBlur',
    'onBackgroundBrightness', 'onBackgroundContrast', 'onBackgroundSaturate', 'onAccent',
    'onGlassColor', 'onGlassAlpha', 'onGlassFidelity', 'onGlassOptics', 'onGlassSheenStrength', 'onChatGlassFidelity', 'onExtraGlassSelectors', 'onToggleThemeFollow'];
  {
    // 界线判据提成命名函数：阳性侧喂真实源码（块底那个字面量就是同一份，只改了换行写法 ⇒ 不构成对照），
    // 阴性侧喂一份**改动过的源码副本** —— 删掉 `function WallpaperPicker() {` 这个界标，`compStart` 变 -1，
    // 同一条判据必须判红（`-1` 若被当成"都合格"，所有 `at > compStart` 反而恒真、判据静默放行）。
    const strayProcessors = (text) => {
      const boundary = text.indexOf('function WallpaperPicker() {');
      if (boundary === -1) return PROMOTED.slice();
      return PROMOTED.filter((n) => {
        const at = text.indexOf('const ' + n + ' = ');
        return at === -1 || at > boundary;
      });
    };
    // 2026-11-28 起这批处理器按族搬进 src/client/handlers/color-handlers.js：构建期内联在**正文之前**，
    // 所以"在族拼文本里的位置"不再是判据。仍留在正文里的那些必须在组件之前；只在模块里声明的
    // 天生就在组件之外 —— 只要求族里声明得到。
    const promotedBody = readFileSync(join(root, 'src', 'client.js'), 'utf8');
    const inBody = (n) => promotedBody.includes('const ' + n + ' = ') || promotedBody.includes('function ' + n + '(');
    const notPromoted = strayProcessors(src).filter((n) => inBody(n));
    check('外观 / 画面处理器已提升到模块级（设置页与侧栏共用同一份实现）',
      notPromoted.length === 0, notPromoted.join(', ') || PROMOTED.length + ' 个都在组件之前');
    check('negative control: 仍住在组件里的处理器会被同一条判据判出',
      strayProcessors(src.replace('function WallpaperPicker() {', '')).length === PROMOTED.length);
  }
  // 另：字体 / 主题处理器与三个 ctx 构造器**同样**必须在模块级（从 WallpaperPicker
  //    体内提到模块级）：它们只读模块级单例 `selection`、只调模块级函数（setFontValues /
  //    applyEffects / emit / ensureSystemFonts / fontset-store 与 preset-store 一族），
  //    不需要组件作用域；住在组件里等于每次渲染重建一份（函数 / 对象身份全变）。
  const PROMOTED_FONT = ['nextFontSetName', 'fontSetCtx', 'glassPresetCtx', 'onThemeFamily',
    'onGlobalFamily', 'onRefreshSystemFonts', 'onThemeSize', 'onThemeWeight', 'onComponentFont',
    'onThemeColor', 'onThemeColorClear', 'onThemeTypeOnly', 'onThemeDarkSeparate', 'toHexColor',
    'officialColorOf',
    // 第二刀（同日）：同族 4 个纯处理器，同样只读 selection / 只调模块级函数。
    'onToggleFontCustom', 'onFontAdvanced', 'onComponentFamily', 'onFontResetAll'];
  {
    const compStart = src.indexOf('function WallpaperPicker() {');
    // 两种声明形态都认（函数声明 `function foo(` 与 `const foo = `），取更靠前的那个。
    const posOf = (n) => {
      const a = src.indexOf('function ' + n + '(');
      const b = src.indexOf('const ' + n + ' = ');
      if (a === -1) return b;
      return b === -1 ? a : Math.min(a, b);
    };
    const flagged = (boundary) => PROMOTED_FONT.filter((n) => {
      const i = posOf(n);
      return i === -1 || i > boundary;
    });
    // 2026-11-28 起玻璃预设 ctx 搬进 src/client/handlers/glass-preset-handlers.js：构建期把它内联在**正文
    // 之前**，所以"在族拼文本里的位置"不再是判据。仍留在正文里的名字必须在组件之前；只在模块里
    // 声明的（含 glassPresetCtx）天生就在组件之外 —— 只要求族里声明得到。
    const fontBodyText = readFileSync(join(root, 'src', 'client.js'), 'utf8');
    const posInBody = (n) => {
      const a = fontBodyText.indexOf('function ' + n + '(');
      const b = fontBodyText.indexOf('const ' + n + ' = ');
      if (a === -1) return b;
      return b === -1 ? a : Math.min(a, b);
    };
    const stray = flagged(compStart).filter((n) => posOf(n) === -1 || posInBody(n) !== -1);
    check('字体 / 主题处理器与 ctx 构造器也在模块级（组件之前声明，不再每次渲染重建）',
      stray.length === 0, stray.join(', ') || PROMOTED_FONT.length + ' 个都在组件之前');
    // 独立地板：名单空了的话上面那条 `stray.length === 0` 是**恒真**的 —— 空域上的"全部合格"
    // 等于零覆盖。这条把"名单被掏空"当场变红。
    check('覆盖面：PROMOTED_FONT 非空', PROMOTED_FONT.length > 0);
    check('negative control: 把界线画到文件开头（等价于"全算组件内"）同一条判据会判出全部',
      PROMOTED_FONT.every((n) => posOf(n) > 0) && flagged(0).length === PROMOTED_FONT.length);
  }
  // 另（第三刀）：壁纸库 / 库视图的纯处理器与纯常量同样提到模块级 —— 判据同前
  //    （只读模块级单例 `selection` / 只调模块级函数 ⇒ 不需要组件作用域；住在组件里等于每次
  //    渲染重建一份，函数 / 对象身份全变）。
  // ⚠️ 例外（**必须留组件内**，故意不进名单）：`group` / `candidates` 是读**可变** store 算出的
  //    派生值 —— 提到模块级会退化成"只在模块初始化时算一次"的冻结快照。下面那条负对照钉住它。
  const PROMOTED_HANDLERS = ['onRefresh', 'onRatingFilterToggle', 'onTypeFilterToggle',
    'onLayoutChange', 'onEdgeCompatChange', 'onRotationLiveInterval', 'onArmDeleteGroup', 'onDeleteGroup',
    'onSwitchTransition', 'onSwitchTransitionDir', 'onSwitchTransitionSpeed',
    'onRopeVisibilityChange', 'onRopeFormChange', 'onRopeScaleChange',
    'currentLiveFrame', 'setCustomFrameLocal', 'closePicker',
    'INTERVALS', 'pagerRow',
    'onShowNormalView', 'onShowHiddenView', 'onToggleBatchMode', 'onArmBatchHide',
    'onBatchHide', 'onBatchCancel', 'onSearchInput', 'onPickCard'];
  {
    const compStart = src.indexOf('function WallpaperPicker() {');
    // 位置解析必须吃**传进来的那份文本**：阴性对照会把它喂给改动过的源码副本，
    // 若这里仍写死 `src`，`flagged(text, …)` 就会对副本永远判出"全员是孤儿"（判据恒红）。
    const posOf = (text, n) => {
      const a = text.indexOf('function ' + n + '(');
      const b = text.indexOf('const ' + n + ' = ');
      if (a === -1) return b;
      return b === -1 ? a : Math.min(a, b);
    };
    const flagged = (text, boundary, names = PROMOTED_HANDLERS) => names.filter((n) => {
      const i = posOf(text, n);
      return i === -1 || i > boundary;
    });
    // 2026-11-28 起这批处理器按族搬进 src/client/handlers/library-handlers.js：构建期把它们内联在
    // **正文之前**，于是"在正文里的位置"不再是判据（族拼文本会把模块排在正文之后）。
    // 现在判两件：①族里声明得到（漏搬/删掉 ⇒ 判红）；②仍留在正文里的那些必须在组件之前。
    const bodyText = readFileSync(join(root, 'src', 'client.js'), 'utf8');
    const stray = flagged(src, compStart).filter((n) => posOf(src, n) === -1 || posOf(bodyText, n) !== -1);
    check('壁纸库 / 库视图处理器与纯常量也在模块级（组件之前声明）',
      stray.length === 0, stray.join(', ') || PROMOTED_HANDLERS.length + ' 个都在组件之前');
    // 负对照：把**真实组件内成员**喂进同一条界线，必须判得出；再把它的声明提到组件之前，
    // 同一条界线必须闭嘴 —— 这才证明界线不是恒真/恒假（拿 `flagged(compStart)` 与上面那条
    // `stray.length === 0` 互证是按构造恒真，不算对照）。
    // ⚠️ 样本只取 `candidates`：`posOf` 取**首现**，而 `group` 在文件更早处另有一份模块级
    //    `const group = `（本文件靠 `lastIndexOf` 才看得到组件里那一份）⇒ 它在 posOf 语义下
    //    按构造就不会被这条界线判出，不能当阴性样本；它只作为"组件体内确实有第二份声明"的证据。
    const inComponent = ['candidates'];
    const hoisted = (n) => 'const ' + n + ' = null;' + String.fromCharCode(10) + src;
    check('negative control: 组件体内的派生值候选会被同一条界线判出，提到组件之前则闭嘴',
      src.lastIndexOf('const group = ') > compStart
      && src.lastIndexOf('const candidates = ') > compStart
      && flagged(src, compStart, inComponent).length === inComponent.length
      && flagged(hoisted('candidates'), compStart, inComponent).length === 0
      && !flagged(hoisted('candidates'), compStart, inComponent).includes('candidates'));
  }
  // 另（B3-a）：syncLayers 的 6 个分段助手也已提到模块级 —— 判据=只读模块级单例
  //    `selection` / 只调模块级函数（`selection` 与 `IS_EDGE` 在本模块内是自由变量）⇒
  //    syncLayers 只留编排（键计算 / 取层 / 旧层处置 / Scrim / 抓帧探测 / 槽位收尾各一行调用）。
  const SYNC_LAYER_HELPERS = ['layerWantKey', 'obtainLayerNode', 'disposeOutgoingLayer',
    'syncScrimElement', 'syncSceneFrameProbe', 'reclaimLayerAdoptionSlot'];
  {
    const syncStart = liveSrc.indexOf('function syncLayers() {');
    const flaggedAt = (n) => { const i = liveSrc.indexOf('function ' + n + '('); return i === -1 || i > syncStart; };
    const stray = SYNC_LAYER_HELPERS.filter(flaggedAt);
    check('syncLayers 的 6 个分段助手都在模块级（syncLayers 之前声明）',
      syncStart > 0 && stray.length === 0, stray.join(', ') || SYNC_LAYER_HELPERS.length + ' 个都在 syncLayers 之前');
    // 负对照：同一条界线对 syncLayers **之后**声明的函数必须判得出（判据不是恒真）。
    check('negative control: 同一条界线对 syncLayers 之后声明的函数（resetLayerSwitchStyles）判得出',
      flaggedAt('resetLayerSwitchStyles') === true && stray.length === 0);
  }
  {
    // 渲染器解构行 → ctx 字段表。
    // ⚠️ **必须容忍 CRLF**（`\\r?\\n`，不能写裸 `\\n`）：CI 跑在 windows-latest，检出是 CRLF
    //    形态（本仓没有 .gitattributes，Git for Windows 默认 autocrlf），而本文件的其它判据
    //    大多用 `\\s` 吃掉了那个 `\\r` —— 只有这条把换行写成了字面量 `\\n`，于是**候选恒为 0**：
    //    症状是 `候选 0 个` + 279 passed / 1 failed，本机（LF 检出）却全绿。
    //    实测复现：`git clone -c core.autocrlf=true` 的检出上 `node test/verify-scene-live.mjs`
    //    得到与 CI 逐字相同的失败（PR #125 首次推送）。
    const CTX_DESTRUCTURE = (fnName) =>
      new RegExp('function ' + fnName + '\\(ctx\\) \\{\\r?\\n\\s*const \\{([^}]*)\\} = ctx;');
    const ctxFieldsOf = (fnName, text = tabsSrc) => {
      const m = text.match(CTX_DESTRUCTURE(fnName));
      return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : null;
    };
    // 正/负对照成对：同一判据在两种换行形态下都要认出字段（LF 是本机形态、CRLF 是 CI 形态），
    // 且对"换个函数名"要落空 —— 否则上面那条 ≥20 的判据可能是空转的。
    const lfSample = 'function renderAppearanceTab(ctx) {\n  const { a, b } = ctx;';
    check('ctx 解构判据在 LF / CRLF 两种检出形态下都认得出字段（CI 是 CRLF）',
      JSON.stringify(ctxFieldsOf('renderAppearanceTab', lfSample)) === JSON.stringify(['a', 'b'])
      && JSON.stringify(ctxFieldsOf('renderAppearanceTab', lfSample.replace(/\n/g, '\r\n'))) === JSON.stringify(['a', 'b'])
      && ctxFieldsOf('renderNope', lfSample) === null,
      'lf=' + JSON.stringify(ctxFieldsOf('renderAppearanceTab', lfSample))
        + ' crlf=' + JSON.stringify(ctxFieldsOf('renderAppearanceTab', lfSample.replace(/\n/g, '\r\n'))));
    const mentions = (text, f) => new RegExp('(^|[\\s,{])' + f + '\\s*[,:}]', 'm').test(text)
      || text.includes('"' + f + '"');
    // ⚠️ P4-19 之后要连**节函数**一起收：拆分把字段从 `render*Tab` 搬到了 `render*Section` 里，
    // 只读 Tab 那一层会得到空集（判据的 `>= 20` 会当场红 —— 它红得对，是口径没跟上代码）。
    const allFieldsOf = (fn) => {
      const domain = fn.replace(/^render/, '').replace(/Tab$/, '');
      const secNames = [...tabsSrc.matchAll(new RegExp('function (render' + domain + '\\w*Section)\\(ctx\\)', 'g'))]
        .map((m) => m[1]);
      return [fn, ...secNames].flatMap((n) => ctxFieldsOf(n) || []);
    };
    const wanted = ['renderAppearanceTab', 'renderEffectsTab', 'renderAudioTab']
      .flatMap((fn) => allFieldsOf(fn));
    const missing = wanted.filter((f) => !mentions(qpSrc, f));
    check('侧栏 ctx 覆盖渲染器要的全部字段（提供的字段 + setting-only 占位器），候选 ' + wanted.length + ' 个',
      wanted.length >= 20 && missing.length === 0, '缺：' + (missing.join(', ') || '无'));
    check('negative control: 漏掉一个 ctx 字段会被同一条判据判出',
      !mentions('const x = 1;', 'onGlassAlpha'));
    const bareWrites = (stripComments(qpSrc).match(/(?<![\w.$])selection\.[\w$]+\s*=(?!=)/g) || []).length;
    check('侧栏（quick-panel.js）对 store 零裸写 —— 写一律走处理器 / setSetting / setTransient',
      bareWrites === 0, bareWrites + ' 处裸写');
  }
  // 底栏深链：外观 / 播放各带自己的 tabId，落地走同一个 switchTab（一次性请求）。
  const deepLinkOk = (clientText, sideText, qpText) => sideText.includes('function openSettingsSection(tabId, appearanceSubTab)')
    && sideText.includes('setTransient("settingsTabRequest", String(tabId))')
    && sideText.includes('setTransient("settingsTabRequest", "")')
    && sideText.includes('setTransient("settingsAppearanceSubTabRequest", sub)')
    && clientText.includes('settingsTabRequest: ""')
    && clientText.includes('settingsAppearanceSubTabRequest: ""')
    && clientText.includes('const req = selection.settingsTabRequest')
    && clientText.includes('const subReq = selection.settingsAppearanceSubTabRequest')
    && qpText.includes('openSettingsSection(foot.target)')
    && qpText.includes('label: weT("更多外观设置 ›")')
    && qpText.includes('label: weT("更多播放设置 ›")');
  check('底栏深链：外观 / 播放页各带自己的 tabId（瞬态请求 + 超时清理）',
    deepLinkOk(src, sidebarSrc, qpSrc));
  check('negative control: 不带 tabId 的旧形态会被同一条判据判出',
    !deepLinkOk(src, 'function openSettingsSection() {', qpSrc));

  // 侧栏 ctx 的 setting-only 占位器要有**牙**：调用它、或读它的属性都抛错 —— 将来某次
  // 编辑把一行挪进侧栏档（比如把「帧率上限」放进播放页），会当场炸而不是静默变成
  // "点了没反应"。判据拿**真源码**求值后再戳（不是照着实现抄一遍 —— 那样只会测到抄写）。
  {
    const factory = new Function('weT', 'React', 'localStorage',
      qpSrc + '\nreturn { sidebarRenderCtx, QP_CTX_SETTINGS_ONLY, QP_TABS };');
    const bag = factory((k) => k, { createElement: () => null }, { getItem: () => null, setItem() {} });
    const ctx = bag.sidebarRenderCtx({ sel: {}, onAccent: () => 'ok' });
    // 牙改钉**仍在名单里**的字段（迁移后字体与玻璃高级行已移出占位器、
    // 改传真值 ⇒ 拿它们戳会得到 "not a function" 而不是 [we-sidebar]，那是**预期**）：
    // 播放页专属的 onFpsCap（调用）与预设 glassPresets（取属性，单独那条也判）。
    const called = (() => { try { ctx.onFpsCap(); return 'no-throw'; } catch (e) { return String(e.message); } })();
    const read = (() => { try { return String(ctx.glassPresets.presets); } catch (e) { return String(e.message); } })();
    check('侧栏 ctx 的 setting-only 占位器：调用 / 取属性都抛错（响亮且可定位）',
      ctx.surface === 'sidebar' && ctx.onAccent() === 'ok' && bag.QP_TABS.length === 3
        && called.includes('[we-sidebar]') && called.includes('onFpsCap')
        && read.includes('[we-sidebar]') && read.includes('glassPresets')
        // 迁移的另一半：字体与玻璃高级行**必须已移出**名单（否则它们在侧栏是替身 ⇒ 死旋钮）。
        && !bag.QP_CTX_SETTINGS_ONLY.includes('onFontAdvanced')
        && !bag.QP_CTX_SETTINGS_ONLY.includes('fontSet')
        && !bag.QP_CTX_SETTINGS_ONLY.includes('onGlassChildParam')
        && !bag.QP_CTX_SETTINGS_ONLY.includes('onGlassSettingsCardsClear')
        && !bag.QP_CTX_SETTINGS_ONLY.includes('onGlassSettingsWindowClear'),
      called.slice(0, 48));
    // 预设块那道门也有牙：`glassPresets` 是高级配置的 ctx 字段（ADR-0008 D4），侧栏档指向替身 ⇒
    // 谁把 packages/glass/src/glass-panel.js 里那道 `!sidebarSurface` 门拆掉，渲染器**解构它的第一下就炸**
    // （不是静默把预设块画进侧栏 —— 那是"整快照覆盖且不可撤销"的动作，不该随手可达）。
    const presetTeeth = (() => { try { return String(ctx.glassPresets.presets); } catch (e) { return String(e.message); } })();
    check('侧栏 ctx 的 `glassPresets` 也是占位器（拆掉预设块的门 ⇒ 解构即抛错）',
      presetTeeth.includes('[we-sidebar]') && presetTeeth.includes('glassPresets'), presetTeeth.slice(0, 48));
    check('负对照：名单外的字段仍是 undefined（判据不是恒真 —— 占位器只覆盖点过名的）',
      ctx.someFieldNeverListed === undefined && bag.QP_CTX_SETTINGS_ONLY.length >= 5
        // 迁移后名单=预设 + 播放 6 项；字段被清空成 [] 的形态同样判红。
        && bag.QP_CTX_SETTINGS_ONLY.includes('glassPresets') && bag.QP_CTX_SETTINGS_ONLY.includes('onFpsCap'));
  }
}

// ── 字体节的自由变量预置（本机字体 / 思考块玻璃落位后，面板引用的消毒层与清单）──
// panel-tabs 是 bundle-inline 形态：这些符号在真产物里由 settings-schema / system-fonts
// 的内联段供给；真模块导入形态下必须当 global 预置，缺一个就是渲染期 ReferenceError。
{
  const sysMod = await import(pathToFileURL(join(root, 'src', 'settings', 'system-fonts.js')).href);
  const schemaEarly = await import(pathToFileURL(join(root, 'lib', 'settings-schema.js')).href);
  Object.assign(globalThis, {
    sanitizeFamilyKey: schemaEarly.sanitizeFamilyKey,
    systemFontKeyOf: schemaEarly.systemFontKeyOf,
    systemFontNameOf: schemaEarly.systemFontNameOf,
    filterUsableSystemFonts: sysMod.filterUsableSystemFonts,
    // fontFamilyKeyOf 是 client.js 的反查（依赖 FONT_FAMILY_STACKS / BY_STACK，不导出）。
    // 渲染台只需要"返回字符串"这一契约面；反查正确性归 verify-system-fonts / smoke 管。
    fontFamilyKeyOf: (v) => (typeof v === 'string' ? v.trim() : ''),
    FONT_FAMILY_LABELS: [
      { v: 'inherit', label: '默认' }, { v: 'Microsoft YaHei', label: '雅黑' }, { v: 'KaiTi', label: '楷体' },
      { v: 'SimSun', label: '宋体' }, { v: 'SimHei', label: '黑体' }, { v: 'STXingkai', label: '行楷' },
      { v: 'monospace', label: '等宽' },
    ],
  });
}

// ── 渲染回归：三档页签都渲染得出，且各画各的 ────────────────────────────────
// 源码级判据看不出的那一类（漏声明的名字、ctx 装错对象、占位器在解构时就炸）只有真渲染
// 一次才知道。React / store 用最小替身，**渲染器用真的**（import src/panel-tabs.js）。
{
  const panelMod = await import(pathToFileURL(join(root, 'src', 'panel-tabs.js')).href);
  // 刀4：节的渲染器拆到 5 个兄弟模块里了 —— 挂载台是**按文件 import** 的，而运行时是同作用域，
  // 所以把它们逐个挂到 globalThis（与 glass-panel / section-head / 字体表同一做法）。
  for (const rel of panelSources().slice(0, -1)) {
    const mod = await import(pathToFileURL(join(root, rel)).href);
    for (const [k, v] of Object.entries(mod)) globalThis[k] = v;
  }
  // A3：装共享注册表 —— 三项来自三份不同 bundle（求值顺序不保证）⇒ 挂载台必须自己登记。
  await installExtensionRegistry();
  const schema = await import(pathToFileURL(join(root, 'lib', 'settings-schema.js')).href);
  // ── #615：sceneScriptTrust 的逐条消毒；默认空表表示兼容优先（缺键 = trusted） ──
  {
    const trustInput = { w1: 'trusted', w2: 'isolated', w3: 'off', w4: 'evil', '': 'trusted' };
    trustInput['x'.repeat(300)] = 'trusted';
    const cleanTrust = schema.sanitizeFromSchema({ sceneScriptTrust: trustInput }, 'host').sceneScriptTrust;
    check('#615 sceneScriptTrust 逐条消毒：只留 off|isolated|trusted，未知 / 空键 / 超长键被丢',
      cleanTrust && Object.keys(cleanTrust).length === 3
        && cleanTrust.w1 === 'trusted' && cleanTrust.w2 === 'isolated' && cleanTrust.w3 === 'off');
    check('#615 sceneScriptTrust 默认空表（= 缺键按 trusted 兼容优先，也不进整机预设白名单）',
      Object.keys(schema.DEFAULTS.sceneScriptTrust || {}).length === 0
        && Object.keys(schema.sanitizeFromSchema({}, 'host').sceneScriptTrust || {}).length === 0
        && !schema.PROFILE_PRESET_KEYS.includes('sceneScriptTrust'));
    const wrongTrustType = schema.sanitizeFromSchema({ sceneScriptTrust: 'trusted' }, 'client').sceneScriptTrust;
    check('#615 sceneScriptTrust 非对象输入（如一个全局 trusted 串）不合格，回落空表',
      wrongTrustType && typeof wrongTrustType === 'object' && Object.keys(wrongTrustType).length === 0);
  }
  const noop = () => null;
  // useState 的值由队列喂（QuickPanel 的调用序：[view, qpTab]）。
  const STATE = [];
  const ReactStub = {
    Fragment: 'Fragment',
    useState: (init) => [STATE.length ? STATE.shift() : (typeof init === 'function' ? init() : init), () => {}],
    useEffect: () => {}, useRef: (v) => ({ current: v }), createRef: () => ({ current: null }),
    createElement: (t, p, ...c) => (typeof t === 'function' ? t(p || {}, ...c) : { type: t, props: p || null, children: c }),
  };
  const shapeOf = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => shapeOf(x, acc)); return acc; }
    if (!n || typeof n !== 'object') return acc;
    if (n.props && n.props.className) acc.push(String(n.props.className));
    if (Array.isArray(n.children)) n.children.forEach((x) => shapeOf(x, acc));
    return acc;
  };
  const textOf = (n) => (Array.isArray(n) ? n.map(textOf).join(' ') : (!n || typeof n !== 'object' ? ''
    : ((Array.isArray(n.children) ? n.children.filter((c) => typeof c === 'string').join(' ') : '') + ' '
      + (Array.isArray(n.children) ? n.children.map(textOf).join(' ') : ''))));
  // 面板渲染器（panel-tabs.js 是真模块）要的**全局**预置：求值参数时会碰到的那几个。
  globalThis.React = ReactStub;
  globalThis.SliderRow = noop; globalThis.switchRow = noop;
  globalThis.ctlText = noop; globalThis.swatchRow = noop; globalThis.renderFontSetEditor = noop;
  globalThis.ACCENT_PRESETS = []; globalThis.GLASS_COLOR_PRESETS = []; globalThis.CARET_COLOR_PRESETS = [];
  // 模块级重置的处理器（issue #192）：quick-panel 的装配点会按名引用它 ⇒ 这里必须预置
  //（与 onAccent 那批模块级处理器同一条口径：本守卫只验"渲染得出"，动作不真的跑）。
  globalThis.onResetModule = noop;
  // 子 UI 玻璃登记表 + 键名生成器：panel-tabs 的「玻璃 UI」节按它逐项渲染。
  // ⚠️ 给**真值**（schema 的同一份），不手抄 —— 手抄一份就多一个会漂的副本，
  //    而且夹具渲染的项数一旦与真实面板不同就是假绿。
  globalThis.GLASS_CHILDREN = schema.GLASS_CHILDREN || [];
  globalThis.childGlassKey = schema.childGlassKey || ((id, p) => id + p.charAt(0).toUpperCase() + p.slice(1));
  // panelGlassPair 的家从 glass-panel 本地副本归位 settings-schema（#159② 显示口径：缺省回空串
  // 不猜色，与 readGlassColors 互补）—— 玻璃节渲染要用，同上面两个给**真源**。
  globalThis.panelGlassPair = schema.panelGlassPair;
  // ⚠️ 「玻璃 UI」节的渲染器住 packages/glass/src/glass-panel.js（ADR-0016 第二刀出户）：**打包后**它与
  //    `panel-tabs.js` 同作用域，所以后者能按名字直接调；但这里是**按文件 import** 的替身，
  //    两个模块各有自己的作用域 ⇒ 必须自己把它挂成全局（与上面那批模块级助手同一条口径）。
  globalThis.renderAppearanceGlassSection =
    (await import(pathToFileURL(join(root, 'packages', 'glass', 'src', 'glass-panel.js')).href)).renderAppearanceGlassSection;
  // 节头构件（三节在侧边栏默认收敛）—— 同上一条口径，给**真实现**：
  // 折叠逻辑（`collapsible` 短路 + aria-expanded + caret）正是本节新判据要验的东西，
  // 挂个替身等于"判据测替身"（比红更糟）。
  globalThis.sectionHead =
    (await import(pathToFileURL(join(root, 'src', 'ui', 'section-head.js')).href)).sectionHead;
  // 模块级重置按钮（issue #192）：同样是 panel-tabs 与 glass-panel 共用的构件，同样给**真实现**
  // —— 判据要验"每处节头都挂上了 ↺"，挂替身就等于判据测替身。
  globalThis.moduleResetButtonNode =
    (await import(pathToFileURL(join(root, 'src', 'ui', 'module-reset.js')).href)).moduleResetButtonNode;
  // ⚠️ 域模块（-appearance / -effects / -mascot）的节头调的是**薄包装** `moduleResetButton(...)`：
  //    它是 panel-tabs.js 的工厂作用域自由名字（打包后同作用域）；按文件 import 时是裸标识符
  //    ⇒ 这里同样挂**真实现**（不是替身：判据要验"每处节头都挂上了 ↺"）。
  globalThis.moduleResetButton = panelMod.moduleResetButton;
  // `renderMascotTab` 会调 `ropeArtOf(sel)`（主页面那只吉祥物当前用哪张立绘）—— 它住在
  // `src/client.js` 顶层，按文件 import 的替身里没有 ⇒ 挂一个形状正确的替身（本文件对它的
  // 判据在 verify-client 那边打真产物；这里只需要"有个合法的立绘盒"让环画得出来）。
  globalThis.ropeArtOf = () => ({ img: "data:image/png;base64,", w: 64, h: 96, custom: false });
  // `renderMascotTab` 还把 `onRopeFormChange` / `onMascotPick` / `onMascotClear` 当**自由变量**用
  // （它们是 client.js 顶层的处理器，不在 ctx 里）⇒ 同样要挂；不然按文件 import 时是 ReferenceError。
  // （第一版只挂了 onRopeFormChange，于是报下一个 —— 逐个补到齐。）
  globalThis.onRopeFormChange = noop;
  globalThis.onMascotPick = noop;
  globalThis.onMascotClear = noop;
  // `ROPE_FORM_VALUES`（枚举，真源在 schema）与 `ROPE_FORMS`（形态表：立绘 + 显示盒）也是自由变量。
  // ⚠️ `ROPE_FORMS` 必须与**真表逐项一致**（项数 + 每项的 w/h）—— 下面的几何判据按真表的项数
  //    复算半径，桩表项数不同就会算出不一样的期望值（判据自己骗自己）。所以从 client.js 源码
  //    文本**解析**出同一张表，而不是随手写几条。
  globalThis.ROPE_FORM_VALUES = schema.ROPE_FORM_VALUES || [];
  // 吉祥物大小滑块的量程（renderMascotTab 的自由变量，真源同样在 schema）。
  globalThis.ROPE_SCALE_MIN = schema.ROPE_SCALE_MIN;
  globalThis.ROPE_SCALE_MAX = schema.ROPE_SCALE_MAX;
  globalThis.ROPE_SCALE_STEP = schema.ROPE_SCALE_STEP || 0.1;
  {
    const clientForForms = readFileSync(join(root, 'src', 'client.js'), 'utf8');
    const forms = {};
    for (const m of clientForForms.matchAll(/^\s{2}(\w+):\s+\{ get label\(\) \{ return weT\("([^"]+)"\); \}, img: ROPE_IMG\w*,\s+w: (\d+), h: (\d+) \}/gm)) {
      forms[m[1]] = { label: m[2], img: "data:image/png;base64,", w: Number(m[3]), h: Number(m[4]) };
    }
    globalThis.ROPE_FORMS = forms;
  }
  globalThis.FRAME_VARIANTS = []; globalThis.FPS_CAP_VALUES = (schema.FPS_CAP_VALUES || [0, 24, 30, 60]);
  globalThis.uploadLimitIsDefault = schema.uploadLimitIsDefault;
  // 侧边栏四角圆角的值域（panel-tabs 的「侧边栏圆角」节按自由变量读它）：给真值，别手抄。
  globalThis.SIDEBAR_CORNER_RADIUS_VALUES = schema.SIDEBAR_CORNER_RADIUS_VALUES;
  // 角色表要**真的**：`renderAppearanceTab` 一进门就 `THEME_TYPE_ROLES.filter(...)`（与画不画
  // 字体那节无关）—— 给空数组也活得下去，但真表更接近运行期（而且这几张表是纯数据）。
  globalThis.THEME_TYPE_ROLES = (await import(pathToFileURL(join(root, 'src', 'font', 'typography.js')).href)).THEME_TYPE_ROLES || [];
  globalThis.THEME_COLOR_ROLES = (await import(pathToFileURL(join(root, 'src', 'font', 'color-roles.js')).href)).THEME_COLOR_ROLES || [];
  globalThis.gpuFrameUi = { wid: '', pinned: false, w: 0, h: 0, busy: false, recapturing: false, error: '' };
  // QuickPanel 的自由变量：一律当**形参**传（真实现或替身），漏一个就是 ReferenceError。
  const FREE = ['weT', 'React', 'localStorage',
    'useWeLocale', 'useStore', 'liveRenderEnabled', 'CARD_TYPE_LABELS', 'applySelection', 'cardKeyDown',
    'playbackIsVideoLike', 'playableInventory', 'groupWallpapers', 'rotationCandidates',
    'emit', 'setTransient', 'setSetting', 'onTogglePlay', 'onClear', 'onGroupChange', 'onNextWallpaper',
    'onToggleRotation', 'onToggleAudio', 'onVideoVolume', 'loadInventory', 'openSettingsSection',
    'renderAppearanceTab', 'renderEffectsTab', 'renderAudioTab',
    'onAccent', 'onBlur', 'onBorder', 'onGlassAlpha', 'onGlassMaskStrength', 'onSettingsMaskBlur', 'onGlassSettingsCardsClear', 'onGlassSettingsWindowClear', 'onSkinThemeCoexist', 'onGlassColor', 'onGlassFidelity', 'onGlassOptics', 'onGlassSheenStrength', 'onTextShadow', 'onChatGlassFidelity', 'onExtraGlassSelectors', 'onToggleThemeFollow',
    'onScrim', 'onWallpaperBlur', 'onWallpaperOpacity', 'onChatVeil', 'onChatBottomClip',
    'onBackgroundBrightness', 'onBackgroundContrast', 'onBackgroundSaturate',
    // 壁纸层取景（位置 / 缩放）：侧栏「播放」档同样画这三行 ⇒ 它们也是 quick-panel.js 的
    // 自由变量（与上面同一纪律：漏一个就是渲染期 ReferenceError）。
    'onLayerPositionX', 'onLayerPositionY', 'onLayerScale', 'onLayerReset',
    // P4-15 从 panel-tabs.js 抽出的具名处理器：侧栏档也画到它们，于是它们成了 quick-panel.js
    // 的**自由变量** ⇒ 必须在这里当形参给（漏一个就是 ReferenceError，这正是本判据的设计）。
    // 与 QP_CTX_SETTINGS_ONLY 的分工：**侧栏档真的会画到的**由这里给真值（替身），
    // 设置页专属的（如 onFpsCap —— 帧率上限那行带 `!sidebarSurface` 门）才进占位器名单。
    'onLeftSidebarGlass', 'onTitlebarGlass', 'onComposerNative', 'onGlassBootHold', 'onGlassScheme', 'onSidebarGlass',
    // 代码块吸顶条两挡（codeBannerNative / codeBannerUnstick）：侧栏「外观 → 对话区」也画这两行 ⇒
    // 它们是 quick-panel.js 的自由变量，必须在这里当形参给（漏一个 = vm 求值 ReferenceError）。
    'onCodeBannerNative', 'onCodeBannerUnstick',
    'onSidebarCornerRadius', 'onSidebarCornerSquare', 'onSidebarFullClear',
    // #277：第三方表面实底底板（默认开）。侧栏「外观」档也画到这一行 ⇒ 它是 quick-panel
    // 的自由变量 ⇒ 必须在这里当形参给（漏一个就是 vm 求值 ReferenceError —— 这条判据
    // 在 #277 第一次交付时就抓到了这次遗漏）。
    'onFloaterSolidBase',
    // 插件市场吸顶条裁切（默认开）：开关 + 渐隐宽度两行在侧栏「外观」档也画 ⇒ 同理。
    'onMarketStickyClip', 'onMarketStickyFade',
    // （ADR-0008 D4 二次修订）：字体节与玻璃高级行**迁入侧栏**（折叠块）⇒ 它们
    // 从 QP_CTX_SETTINGS_ONLY 占位器名单移出、由 quick-panel 真值接线 ⇒ 这些名字现在是
    // **quick-panel 源码里的裸标识符** ⇒ 必须在这里当形参给（漏一个就是 vm 求值 ReferenceError）。
    'onCaretColor', 'onSidebarAlpha', 'onSidebarBlur', 'onSidebarColor',
    'onSidebarContentAlpha', 'onSidebarContentColor', 'onSidebarFollowGlobal', 'onThinkingMode', 'onTableReadability',
    'onCapsuleBlur', 'onCapsuleColor',
    // 「玻璃 UI」节的**子项「独立配置」**及其参数处理器（glass-panel.js 里 `= ctx` 解构出的
    // 绑定不是自由变量，真正需要这里给的是 panel 模块作用域里的那些名字）；
    // 两级子 UI 开关那两个名字（`onToggleGlassChild` / `onToggleGlassIndependent`）随
    // 「要不要玻璃」整层退役，已清掉（src 里零出现 = 死数据）。
    'onToggleChildIndependent',
    'onGlassChildParam', 'childIndependentOn',
    // 「其他区域玻璃」的原子三态 / 全部跟随（P2 新增；同样是 quick-panel 的裸标识符）
    'onGlassZoneMode', 'onGlassZonesFollowAll',
    // ── 全局字体节（迁入侧栏）：渲染器与 ctx 构造器都是 quick-panel 的
    //    自由变量 —— 与上面同一条纪律。`ensureSystemFonts` 是清单触发点随迁带来的
    //    （effect 在 QuickPanel 里调它）。
    'fontSetCtx', 'officialColorOf', 'ensureSystemFonts', 'acquireFontProbeLease',
    'onComponentFamily', 'onComponentFont', 'onFontAdvanced', 'onFontResetAll',
    'onGlobalFamily', 'onRefreshSystemFonts', 'onToggleFontCustom',
    'onThemeColor', 'onThemeColorClear', 'onThemeDarkSeparate', 'onThemeFamily',
    'onThemeSize', 'onThemeTypeOnly', 'onThemeWeight',
    // ── 全局 UI 配色节：同一纪律 —— 渲染器与 ctx 构造器都在 quick-panel 的
    //    作用域里引用这两个名字，漏一个就是 vm 求值 ReferenceError（本判据已经抓到过一次）。
    'onToggleUiColorCustom', 'onUiColorElement',
    // 子 UI 登记表：renderAppearanceGlassSection 按它逐项渲染。替身必须给**与 schema 同源**
    // 的那份（不能手抄），否则夹具渲染的项数与真实面板不同，等于假绿。
    'GLASS_CHILDREN', 'childGlassKey',
    'onToggleSceneLive', 'onLiveBootDelay', 'onPlaybackMode', 'onSceneLiveFps', 'onSceneMouseParallax', 'onSceneAntiAliasing', 'onSceneScriptTrust', 'onSceneAutoQuality', 'onSceneSoftRenderPause', 'onSceneRenderQuality', 'onSceneRenderDpr',
    'onPlaybackRate', 'onObjectFit', 'onFlip', 'onOpenPicker', 'setPickerOpener',
    // 侧栏壁纸档的「壁纸属性」：开关读数 / 开关动作 / 面板渲染器**都是模块级的**
    //（client.js 里的函数声明），本台把它们当自由变量带传进来 —— 与内联后的真实形态一致。
    'userPropsPanelOpen', 'openUserPropsPanel', 'closeUserPropsPanel', 'renderUserPropsPanel',
    // 壁纸页的二级档（#503）：bar 构件来自 panel-tabs 那件真实现；进工坊档会拉第一页。
    'wePmxSubBar', 'onEnterWorkshopView', 'onLeaveWorkshopView', 'wsEnsurePolling', 'wsStopPolling',
    // ── 侧栏「创意工坊」档（#503 起这一档常驻，会被真渲染到）─────────────────
    // 它的渲染器住在 src/picker/workshop-view.js / workshop-model.js 与 handlers/workshop-handlers.js
    // （同样是 INLINE_MODULES ⇒ 打包后同作用域）。本台按文件 import 时它们是裸标识符 ⇒
    // 必须当自由变量给。判据只用到"工坊那一块的容器在不在"，所以这里给**形状正确的替身**
    // （不是真渲染：真渲染要拖进搜索/下载/凭据整条链，那属于 e2e 与 verify-workshop 的事）。
    'weIsZhWorkshop', 'workshopLocalId', 'workshopSortLabel', 'workshopTagLabel', 'workshopTypeLabel',
    'WORKSHOP_SORTS', 'WORKSHOP_TAG_GROUPS', 'WorkshopSearchBox',
    'renderWorkshopAccountBar', 'renderWorkshopFilterDrawer', 'renderWorkshopDownloads',
    'workshopIsDownloaded', 'workshopDownloadedSet', 'workshopCardProgress', 'workshopFindCardTask',
    'onWorkshopSearchCommit', 'onWorkshopSortChange', 'onWorkshopTypeChange', 'onWorkshopToggleFilter',
    'onWorkshopLoadMore', 'onWorkshopResetFilters', 'onWorkshopTagToggle', 'onWorkshopDaysChange',
    'onWorkshopInstallTool', 'onWorkshopRepairTool', 'onWorkshopOpenCredentials', 'onWorkshopSaveCredentials',
    'onWorkshopCloseCredentials', 'onWorkshopClearCredentials',
    'onWorkshopQrStart', 'onWorkshopQrRefresh', 'onWorkshopQrCancel', 'onWorkshopQrConsole', 'onWorkshopDownload',
    'onWorkshopPasswordStart', 'onWorkshopPasswordSubmitGuard', 'onWorkshopSwitchLoginTab',
    'onWorkshopTaskAction', 'onWorkshopSubmitGuard', 'onWorkshopClearFinished', 'onWorkshopSettingChange',
    // 删除壁纸（真删，只删自己的）：确认/说明行与两枚动作同样是 client.js 的模块级函数
    // ⇒ 侧栏档的 QuickPanel 直接调它们 ⇒ 必须当自由变量带传（漏一个就是 ReferenceError）。
    'renderDeleteRow', 'clearDeleteTarget', 'requestDeleteWallpaper',
    // Prismux 对标：三态主题 / 六大基底 / Beta 内圆角 / 思考态动图 / 侧栏导入壁纸
    'onThemeMode', 'onThemeFollowSystem', 'onGlassThemeBase', 'onGlassInnerCornersBeta', 'onGlassBetaStatusDock', 'onGlassDarkSeparate',
    'onGlassGlareShape', 'onGlassGlareScale', 'onGlassGlareBrightness',
    'onToggleThinkingIndicator', 'onThinkingIndicatorMode', 'onThinkingIndicatorSize', 'onThinkingIndicatorPixelCrisp',
    'onUploadThinkingGif', 'onResetThinkingGif', 'uploadWallpaperFile'];
  const selBase = Object.assign({}, schema.DEFAULTS, {
    loaded: true, loading: false, id: 'w1', url: '/x', playing: true, videoPlaying: true,
    videoVolume: 0.5, videoAudioEnabled: false, videoError: '', type: 'video',
    contentRatingFilter: ['everyone', 'pg13', 'mature', 'unrated'], hiddenIds: [], rotationGroups: [{ id: 'g1', name: 'G', interval: 10, order: 'sequence', wallpaperIds: ['w1', 'w2'] }], rotationGroupId: 'g1',
    rotationEnabled: false, qpSearch: '', qpType: 'all', url2: '',
    inventory: { wallpapers: [], error: null, installDir: '/we', uploadDir: '/up', weAssetsDir: null, sceneMediaBase: '', total: 0, portableCount: 0, playlists: [] },
    accent: '#4f8cff', glassColor: '#ffffff', glassAlpha: 0, blur: 0, border: 0,
  });
  // 下钻动作的记账（判据：点开真的走了处理器的打开路径，不是就地偷改状态）。
  const OPEN_CALLS = [];
  // 二级档两件事的记账（#503）：切档落 localStorage、进工坊档拉第一页。
  // 判据"点档真的走了处理器"就靠这两本账 —— 否则只能看到树里有个按钮。
  const STORAGE = [];
  const ENTER_WS = [];
  // 「壁纸属性」面板渲染器替身：**模块级自由变量形态**（真产物里它就是模块级的函数声明，
  // 见 client.js；写成 `apply()` 里的闭包时真机会抛 ReferenceError，见 repro-sidebar-props.mjs）。
  let SEL = null;
  const propsPanelStub = () => (SEL && SEL.userPropsPanelOpen
    ? { type: 'div', props: { className: 'we-picker__props' }, children: [] }
    : null);
  SEL = selBase;
  // 自由变量替身表：主台（useEffect 空跑，只判渲染）与下面的「effect 台」共用这一份。
  const qpStubs = {
      weT: globalThis.weT, React: ReactStub,
      localStorage: { getItem: () => null, setItem(k, v) { STORAGE.push([k, v]); } },
      // 进工坊档时要拉第一页（工具 / 凭据状态一并刷新）—— 记账即可，本台不真的发请求。
      onEnterWorkshopView: () => { ENTER_WS.push(1); },
      // 离开工坊档只停轮询（本台没有定时器），不记账 —— 否则「只翻档」那条会看到长度 1。
      onLeaveWorkshopView: () => {},
      wsEnsurePolling: () => {},
      wsStopPolling: () => {},
      // 二级 bar 的构件是 panel-tabs 里那件**真实现**（壁纸档与外观档共用同一个）。
      wePmxSubBar: panelMod.wePmxSubBar,
      // 工坊档装什么由 verify-workshop / e2e 判；本台只判"这一档有那一块" ⇒ 形状正确的替身。
      weIsZhWorkshop: () => true,
      workshopLocalId: (it) => 'ws:' + String((it && it.id) || ''),
      workshopSortLabel: (v) => String(v || ''),
      workshopTagLabel: (n) => String(n || ''),
      workshopTypeLabel: (v) => String(v || ''),
      WORKSHOP_SORTS: [{ value: 'trend' }],
      WORKSHOP_TAG_GROUPS: [{ tags: [{ name: 'Any' }] }],
      WorkshopSearchBox: () => ({ type: 'div', props: { className: 'we-workshop__searchbox' }, children: [] }),
      renderWorkshopAccountBar: () => ({ type: 'div', props: { className: 'we-workshop__account' }, children: [] }),
      renderWorkshopFilterDrawer: () => null,
      renderWorkshopDownloads: () => null,
      workshopIsDownloaded: () => false,
      workshopDownloadedSet: () => new Set(),
      workshopCardProgress: () => 0,
      workshopFindCardTask: () => null,
      onWorkshopTaskAction: noop,
      onWorkshopSubmitGuard: noop,
      onWorkshopClearFinished: noop,
      onWorkshopSettingChange: noop,
      onWorkshopSearchCommit: noop, onWorkshopSortChange: noop, onWorkshopTypeChange: noop,
      onWorkshopToggleFilter: noop, onWorkshopLoadMore: noop, onWorkshopResetFilters: noop,
      onWorkshopTagToggle: noop, onWorkshopDaysChange: noop,
      onWorkshopInstallTool: noop, onWorkshopRepairTool: noop, onWorkshopOpenCredentials: noop,
      onWorkshopSaveCredentials: noop, onWorkshopCloseCredentials: noop, onWorkshopClearCredentials: noop,
      onWorkshopQrStart: noop, onWorkshopQrRefresh: noop, onWorkshopQrCancel: noop, onWorkshopQrConsole: noop,
      onWorkshopPasswordStart: noop, onWorkshopPasswordSubmitGuard: noop, onWorkshopSwitchLoginTab: noop,
      onWorkshopDownload: noop,
      useWeLocale: noop, useStore: () => SEL,
      liveRenderEnabled: () => false, CARD_TYPE_LABELS: { video: '视频', web: '网页', image: '图片', scene: '场景' },
      applySelection: noop, cardKeyDown: noop, playbackIsVideoLike: () => true,
      renderDeleteRow: noop, clearDeleteTarget: noop, requestDeleteWallpaper: noop,
      playableInventory: () => [], groupWallpapers: () => [], rotationCandidates: () => [],
      emit: noop, setTransient: noop, setSetting: noop,
      onTogglePlay: noop, onClear: noop, onGroupChange: noop, onNextWallpaper: noop,
      onToggleRotation: noop, onToggleAudio: noop, onVideoVolume: noop,
      loadInventory: noop, openSettingsSection: noop,
      renderAppearanceTab: panelMod.renderAppearanceTab, renderEffectsTab: panelMod.renderEffectsTab,
      renderAudioTab: panelMod.renderAudioTab,
      onAccent: noop, onBlur: noop, onBorder: noop, onGlassAlpha: noop, onGlassMaskStrength: noop, onSettingsMaskBlur: noop, onSkinThemeCoexist: noop, onGlassColor: noop, onGlassFidelity: noop, onGlassOptics: noop, onGlassSheenStrength: noop, onTextShadow: noop, onChatGlassFidelity: noop,
      onExtraGlassSelectors: noop,
      onToggleThemeFollow: noop, onScrim: noop, onWallpaperBlur: noop, onWallpaperOpacity: noop, onChatVeil: noop, onChatBottomClip: noop,
      onBackgroundBrightness: noop, onBackgroundContrast: noop, onBackgroundSaturate: noop,
      onLayerPositionX: noop, onLayerPositionY: noop, onLayerScale: noop, onLayerReset: noop,
      onLeftSidebarGlass: noop, onTitlebarGlass: noop, onComposerNative: noop, onGlassBootHold: noop, onGlassScheme: noop, onSidebarGlass: noop,
      // 子项「独立配置」及其参数处理器；登记表与键名生成器给**真值**
      //（与 schema 同源，来自被内联的 panel 模块作用域）—— 手抄一份就会漂。
      onToggleChildIndependent: noop,
      onGlassChildParam: noop, childIndependentOn: () => false,
      onGlassZoneMode: noop, onGlassZonesFollowAll: noop,
      // 字体节（迁入侧栏）：ctx 构造器给真形状的替身 —— `fontSetCtx` 会被
      // qpRenderAppearancePane 无条件调用（noop 返回 undefined 也不炸，但给真形状更接近
      // 运行期：`fontSet.open` 若被读到就是布尔而不是 undefined 属性错）。
      fontSetCtx: () => ({ open: false, fontSets: [], activeId: '', loading: false, error: '' }),
      acquireFontProbeLease: () => noop,
      officialColorOf: () => '#ffffff',
      onToggleSceneLive: noop, onLiveBootDelay: noop, onPlaybackMode: noop, onSceneLiveFps: noop, onSceneMouseParallax: noop, onSceneAntiAliasing: noop, onSceneScriptTrust: noop, onSceneAutoQuality: noop, onSceneSoftRenderPause: noop, onSceneRenderQuality: noop, onSceneRenderDpr: noop,
      onPlaybackRate: noop, onObjectFit: noop, onFlip: noop, onOpenPicker: noop, setPickerOpener: noop,
      userPropsPanelOpen: () => SEL.userPropsPanelOpen === true,
      openUserPropsPanel: () => { OPEN_CALLS.push(1); SEL.userPropsPanelOpen = true; },
      closeUserPropsPanel: () => { SEL.userPropsPanelOpen = false; },
      renderUserPropsPanel: propsPanelStub,
  };
  const bag = new Function(...FREE,
    qpSrc + '\nreturn { QuickPanel };')(
    ...FREE.map((n) => qpStubs[n] || noop));
  const renderTab = (tab, sel, ...extraState) => {
    SEL = sel || selBase;
    // useState 取值顺序 = view / qpTab / fontOpen / glassDetailOpen（QuickPanel 内的声明序）
    // ⇒ extraState 顺位追加：['cards', tab, fontOpen, glassDetailOpen]。
    STATE.length = 0; STATE.push('cards', tab, ...extraState);
    // 面板渲染器替身由 FREE 注入（模块级自由变量形态，见上面 FREE 表）—— 与真产物的
    // 作用域形态一致：`apply()` 里的闭包在真机上会抛 ReferenceError（见 repro-*.mjs）。
    const tree = bag.QuickPanel({ dock: 'official' });
    return { tree, shape: shapeOf(tree).join('|'), text: textOf(tree) };
  };
  const threw = (tab, sel) => {
    try { renderTab(tab, sel); return ''; } catch (e) { return String((e && e.message) || e); }
  };
  const bad = ['wallpaper', 'appearance', 'playback'].map((t) => t + ':' + threw(t)).filter((s) => !s.endsWith(':'));
  check('三档页签都渲染得出（真源码 + 真渲染器）', bad.length === 0, bad.join(' | ') || '三档 ok');
  const wp = renderTab('wallpaper'); const ap = renderTab('appearance'); const pb = renderTab('playback');
  const tabsOf = (t) => t.shape.split('|')
    .filter((c) => c === 'we-tabs__tab' || c === 'we-tabs__tab we-tabs__tab--active');
  check('三档页签栏都在（每档三个页签，且只有当前档带 --active）',
    [wp, ap, pb].every((t) => tabsOf(t).length === 3 && tabsOf(t).filter((c) => c.includes('--active')).length === 1));
  check('壁纸档画列表、外观 / 播放档不画（列表只属于壁纸页）',
    wp.shape.includes('we-qp__library') && wp.shape.includes('we-qp__list')
      && wp.shape.includes('we-qp__viewtabs') // 列表/卡片视图切换也只在壁纸档（标签式，非页签栏成员）
      && !ap.shape.includes('we-qp__library') && !pb.shape.includes('we-qp__library'));
  // ── 外观档的字体节（迁入侧栏，默认收起）────────────────────────────
  //    ⚠️ 本台的 switchRow / ctlText 是 noop ⇒ 标签文字不进 text，行级判据用**类名锚**
  //    （字体表 `we-picker__font-table` 是直接 createElement，收起/展开两态都看得见）。
  //    收起态：节头「全局字体」在、字体表不在；展开态（extraState 第三位 = true）+ 总开关开
  //    ⇒ 字体表回来。两头都钉 ⇒ "收起"不是"整节没了"，判据也不是恒真。
  check('外观档采用 4 分段导航（主题配色 / 字体排版 / 玻璃圆角 / Beta）且顺序准确',
    ap.text.includes('主题配色') && ap.text.includes('字体排版')
      && ap.text.includes('玻璃圆角') && ap.text.includes('Beta')
      && ap.text.indexOf('主题配色') < ap.text.indexOf('字体排版')
      && ap.text.indexOf('字体排版') < ap.text.indexOf('玻璃圆角')
      && ap.text.indexOf('玻璃圆角') < ap.text.indexOf('Beta')
      && ap.shape.includes('we-pmx-subtabs'));
  check('默认主题配色子页签：字体表不渲染（分段隔离）',
    !ap.shape.includes('we-picker__font-table'));
  const apOpen = renderTab('appearance', Object.assign({}, selBase, { fontCustom: true }),
    true, false, false, false, true, true, '', false, false, 'typography');
  check('切到字体排版子页签 + 字体自定义开 ⇒ DSHWE 5 级文字色与排版角色表都在',
    apOpen.shape.includes('we-picker__font-table') && apOpen.text.includes('文字颜色'));
  check('播放档 = 画面 + 声音两组；准备与诊断（帧率上限档位）不画，倍速 / 适配照旧在',
    pb.text.includes('画面') && pb.text.includes('声音')
      && !pb.text.includes('无限制') && pb.text.includes('2x') && pb.text.includes('覆盖'));
  check('底栏入口随页签换文案（壁纸 / 外观 / 播放三档各一）',
    wp.text.includes('壁纸引擎设置 ›') && ap.text.includes('更多外观设置 ›')
      && pb.text.includes('更多播放设置 ›'));
  check('播放档的空态 CTA =「去挑一张 ›」（拿走当前壁纸再渲染一次）',
    renderTab('playback', Object.assign({}, selBase, { id: '', url: '' })).text.includes('去挑一张 ›'));
  // ── 壁纸档的二级档（真源码渲染，+#503）：壁纸库 / 创意工坊 / 壁纸属性 ──────────
  // 判的是**行为**：三档都画得出、点档真的切（落 localStorage + 进工坊拉第一页）、
  // 任一档/开关组合下内容区都不空、旧的两枚按钮彻底不在。
  {
    // 二级档在 useState 队列里的位置：view / qpTab 之后第 13 个（见 QuickPanel 的声明序：
    // fontOpen / glassDetailOpen / uiColorOpen / detailOpen / glassUiOpen / glassZonesOpen /
    // activeGlassZone / glassZonesExpandAll / cornersOpen / qpAppearanceSubTab / qpTypoPolarity /
    // qpCodeWrap / **qpWallpaperSub**）。
    const SUB_EXTRAS = (sub) => [false, false, false, false, true, true, '', false, false, 'theme', 'dark', true, sub];
    const renderWallpaper = (sel, sub) => renderTab('wallpaper', sel, ...SUB_EXTRAS(sub));
    /** 二级 bar 上的某一档按钮（按类名 + 文案找；与外观页同一个构件）。 */
    const findBarBtn = (root, label) => {
      let hit = null;
      (function walk(n) {
        if (hit) return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (!n || typeof n !== 'object') return;
        const cls = String((n.props && n.props.className) || '').split(/\s+/);
        if (n.type === 'button' && cls.includes('we-pmx-subtab') && textOf(n).trim() === label) { hit = n; return; }
        if (Array.isArray(n.children)) n.children.forEach(walk);
      })(root);
      return hit;
    };
    const hasBar = (t) => t.shape.includes('we-pmx-subtabs');
    const hasLibView = (t) => t.shape.includes('we-qp__viewtabs');          // 库档的搜索/视图切换
    const hasWorkshop = (t) => t.shape.includes('we-qp__workshop');
    const hasPropsPanel = (t) => t.shape.includes('we-picker__props');
    const hasPropsNote = (t) => t.text.includes('当前壁纸属性') || t.text.includes('正在读取这张壁纸的属性');
    const contentOf = (t) => hasLibView(t) || hasWorkshop(t) || hasPropsPanel(t) || hasPropsNote(t);
    // ⚠️ `current` 是**从库清单里按 id 找回来**的那一条（见 quick-panel.js）—— 夹具必须给条目，
    //    否则 `current` 恒为 null，再对的实现也只会是一条空转的红。
    //    `userPropsPanelOpen` 是本台的开关读数（真源码读 `userPropsPanelOpen()`）。
    const withCurrent = (type, id, propsUrl, propsOpen, itemPropsUrl) => Object.assign({}, selBase, {
      type, id, url: '/x', propsUrl, userPropsPanelOpen: propsOpen === true,
      inventory: Object.assign({}, selBase.inventory, {
        wallpapers: [{ id, type, title: id, propsUrl: itemPropsUrl === undefined ? propsUrl : itemPropsUrl, preview: null }],
      }),
    });
    const sceneSel = () => withCurrent('scene', 's1', 'http://x/props/tokS');
    const imgSel = () => withCurrent('image', 'i1', null);

    // ① 三档都画得出，且库档就是"列表 + 视图切换"
    const lib = renderWallpaper(sceneSel(), 'library');
    check('壁纸档画出三档二级 bar（壁纸库 / 创意工坊 / 壁纸属性）',
      hasBar(lib) && ['壁纸库', '创意工坊', '壁纸属性'].every((x) => lib.text.includes(x)));
    check('库档 = 列表 + 搜索/视图切换（工坊与属性面板都不在）',
      lib.shape.includes('we-qp__library') && hasLibView(lib) && !hasWorkshop(lib) && !hasPropsPanel(lib),
      'workshop=' + hasWorkshop(lib) + ' panel=' + hasPropsPanel(lib));
    // ② 工坊档：Steam 与创意工坊那一块（账号/工具状态条 + 搜索 + 结果）在位，库的视图切换让位
    const ws = renderWallpaper(sceneSel(), 'workshop');
    check('工坊档 = 创意工坊（Steam 与创意工坊设置 + 搜索结果），库的搜索/视图切换让位',
      hasWorkshop(ws) && !hasLibView(ws) && hasBar(ws));
    // ③ 属性档：面板本体（与设置页共用渲染器）；面板没开 / 没有可调属性时都给一句说明，
    //    **不留空白内容区**（空档会被当成"这个功能没了"）。
    const propOpen = renderWallpaper(withCurrent('scene', 's1', 'http://x/props/tokS', true), 'props');
    check('属性档（面板已开）= 面板本体，库与工坊让位',
      hasPropsPanel(propOpen) && !hasLibView(propOpen) && !hasWorkshop(propOpen) && hasBar(propOpen));
    const propLoading = renderWallpaper(sceneSel(), 'props');
    check('属性档（面板还没开）⇒「正在读取这张壁纸的属性…」，不留空白',
      propLoading.text.includes('正在读取这张壁纸的属性'));
    const propNone = renderWallpaper(imgSel(), 'props');
    check('属性档（图片壁纸没有作者属性）⇒ 说明为什么空（不是空档）',
      propNone.text.includes('当前壁纸属性') && propNone.text.includes('只有场景 / 网页壁纸带作者属性')
        && !hasPropsPanel(propNone));
    // ④ 点档真的切（走模块级处理器）：落 localStorage + 进工坊顺带拉第一页
    {
      STORAGE.length = 0; ENTER_WS.length = 0;
      const btn = findBarBtn(lib.tree, '创意工坊');
      const clicked = Boolean(btn) && (btn.props.onClick(), true);
      check('点「创意工坊」档 ⇒ 走 switchQpWallpaperSub：落 qp-wallpaper-subtab=workshop 并拉第一页',
        clicked && STORAGE.some(([k, v]) => k === 'dsh-wallpaper-engine:qp-wallpaper-subtab' && v === 'workshop')
          && ENTER_WS.length === 1,
        'writes=' + JSON.stringify(STORAGE));
      STORAGE.length = 0; ENTER_WS.length = 0;
      const libBtn = findBarBtn(renderWallpaper(sceneSel(), 'workshop').tree, '壁纸库');
      check('点「壁纸库」档 ⇒ 只翻档（不重复拉工坊、不写属性面板）',
        Boolean(libBtn) && (libBtn.props.onClick(), STORAGE.some(([k, v]) => k === 'dsh-wallpaper-engine:qp-wallpaper-subtab' && v === 'library')
          && ENTER_WS.length === 0));
      STORAGE.length = 0; OPEN_CALLS.length = 0;
      const propBtn = findBarBtn(lib.tree, '壁纸属性');
      check('点「壁纸属性」档 ⇒ 只翻档（面板开关由档位 effect 同步，不在点击里偷改）',
        Boolean(propBtn) && (propBtn.props.onClick(),
          STORAGE.some(([k, v]) => k === 'dsh-wallpaper-engine:qp-wallpaper-subtab' && v === 'props')
          && OPEN_CALLS.length === 0));
    }
    // ⑤ 结构性判据（这一族缺陷的共同形态就是"某一档里内容区什么都没有"）
    for (const [name, sel, sub] of [
      ['库档', sceneSel(), 'library'],
      ['工坊档', sceneSel(), 'workshop'],
      ['属性档 + 面板开', withCurrent('scene', 's1', 'http://x/props/tokS', true), 'props'],
      ['属性档 + 面板关', sceneSel(), 'props'],
      ['属性档 + 本来就没属性', imgSel(), 'props'],
      ['属性档 + propsUrl 被清掉', withCurrent('scene', 's1', '', true, null), 'props'],
    ]) {
      const t = renderWallpaper(sel, sub);
      check('壁纸档内容区非空（' + name + '）—— 库 / 工坊 / 面板 / 说明必居其一', contentOf(t),
        'lib=' + hasLibView(t) + ' ws=' + hasWorkshop(t) + ' panel=' + hasPropsPanel(t) + ' note=' + hasPropsNote(t));
    }
    // ⑥ 二级 bar 只属于壁纸档（外观 / 播放档专注调参不占位）
    check('二级 bar 与属性面板均属壁纸档（外观 / 播放档不画壁纸二级 bar）',
      hasBar(lib) && !renderTab('appearance', sceneSel(), ...SUB_EXTRAS('props')).shape.includes('we-qp__subbar')
        && !renderTab('playback', sceneSel(), ...SUB_EXTRAS('props')).shape.includes('we-qp__subbar')
        && !hasPropsPanel(renderTab('appearance', sceneSel(), ...SUB_EXTRAS('props')))
        && !hasPropsPanel(renderTab('playback', sceneSel(), ...SUB_EXTRAS('props'))));
    // ⑦ 侧栏持久化停在工坊档后重新打开（不经过 switchQpWallpaperSub 点击路径）也必须完整水合：
    //    档位 effect 在「面板真的在屏上 + 壁纸页 + 工坊档」为真时要走 onEnterWorkshopView
    //    （工具 / 凭据状态 + 首屏搜索 + 轮询）—— 只 wsEnsurePolling 会永远停在「正在检查下载工具…」。
    //    主台 ReactStub 的 useEffect 是空跑（只判渲染）；这里另起一台让 effect 真跑（useEffect
    //    立即执行、useState 仍由 STATE 队列喂值，hook 序与主台一致）。
    {
      const ReactEffectStub = Object.assign({}, ReactStub, {
        useEffect: (fn) => { try { fn(); } catch { /* 环境缺失（窗口/定时器）不算失败 */ } },
      });
      const qpStubsFx = Object.assign({}, qpStubs, { React: ReactEffectStub });
      const bagFx = new Function(...FREE, qpSrc + '\nreturn { QuickPanel };')(
        ...FREE.map((n) => qpStubsFx[n] || noop));
      const runWithEffect = (sub, onScreen) => {
        ENTER_WS.length = 0;
        SEL = sceneSel();
        // 前 15 个 useState：view / qpTab / 13 个外观开关与二级档（末位 = qpWallpaperSub），
        // 接着 paneW、qpOnScreen（档位 effect 的 active 条件就靠它）。
        STATE.length = 0;
        STATE.push('cards', 'wallpaper', ...SUB_EXTRAS(sub), 0, onScreen);
        try { bagFx.QuickPanel({ dock: 'official' }); } catch { /* 渲染外异常不计入本条判据 */ }
        return ENTER_WS.length;
      };
      const enteredOnScreen = runWithEffect('workshop', true);
      check('工坊档在屏上（持久化子档重开 / 切回壁纸页）⇒ 档位 effect 走 onEnterWorkshopView 完整水合',
        enteredOnScreen === 1, 'enter=' + enteredOnScreen);
      check('negative control: 停在工坊档但面板不在屏上 ⇒ 不进入（隐藏侧栏不空转）',
        runWithEffect('workshop', false) === 0);
      check('negative control: 面板在屏上但停在壁纸库档 ⇒ 不进入工坊',
        runWithEffect('library', true) === 0);
    }
  }
  // 接线判据：侧栏三档的树里**不许出现设置页专属的占位器**（把它戳一下会抛 [we-sidebar]）。
  // 抓的是"ctx 装错对象 / 少接一个处理器"那一类 —— 源码级判据只认名字在不在文件里，认不出
  // 它被塞进了哪一个 ctx 对象。其余抛错（例如替身里缺 weDrawCtx）不算，本判据只认那串前缀。
  const stubHits = (tree) => {
    const hits = [];
    (function walk(n) {
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (!n || typeof n !== 'object') return;
      for (const k of Object.keys(n.props || {})) {
        const fn = n.props[k];
        if (typeof fn !== 'function') continue;
        hits.push('#'); // 覆盖率计数（见下）：判据不能因为"树里根本没有处理器"而恒真
        try { fn({ target: { value: '1', checked: true } }); }
        catch (e) { if (String(e && e.message).includes('[we-sidebar]')) hits.push(k); }
      }
      if (Array.isArray(n.children)) n.children.forEach(walk);
    })(tree);
    return hits;
  };
  const wired = [wp, ap, pb].map((t) => stubHits(t.tree));
  const handlerCount = wired.reduce((sum, h) => sum + h.filter((x) => x === '#').length, 0);
  check('侧栏三档的控件都接在真人身上（树里没有设置页专属的占位器）—— 覆盖面 ' + handlerCount + ' 个处理器',
    handlerCount >= 10 && wired.every((h) => h.filter((x) => x !== '#').length === 0),
    wired.flat().filter((x) => x !== '#').join(', ') || '没有占位器上线');
  check('负对照：把设置页专属处理器塞进树里会被同一判据抓出',
    stubHits({ props: { onClick: () => { throw new Error('[we-sidebar] ctx.fontSet 属于设置页'); } }, children: [] })
      .filter((x) => x !== '#').length === 1);
}

// ── 设置页页签的渲染挂载台 + **节顺序**判据（P4-19 的前置）──────────────────────
// 为什么需要它：`renderWallpaperTab`（最大，458 行）与 `renderAdvancedTab` 此前**一条行为判据
// 都没有** —— 只有源码锚点（"函数在这儿""首行从 ctx 解构"）。而纯搬动最容易出的事
// （**漏掉一节 / 改掉顺序 / 复制一节**）源码锚点一个都看不见。
// 这里的挂载台用**真渲染器**（同一个 `panelMod`）+ 最小替身渲染这两个页签，并抽出树里
// `we-picker__section-label` 的**有序**序列 —— 于是"节顺序"成了**行为**判据：它对任何重构
// 都不变（代码搬去哪都行，只要渲染出来还是这个顺序），正是拆分这种纯搬动需要的那类判据。
//
// 整段挂载台已搬到 test/tools/panel-harness.mjs（约 3.7k 行，原占本文件 45%）：判据文本、
// 检查点、输出与块内缩进逐字未改，外层绑定在调用点作为 `c` 显式传入（依赖面写在这里，
// 而不是靠「同一文件同一作用域」）；装配侧副作用（globalThis 挂回）仍在原位发生。
await runPanelHarness({
  check,
  fontSectionSrc,
  installExtensionRegistry,
  playbackSectionsSrc,
  root,
  subFxFile,
  subParallaxFile,
  tabsSrc,
  wallpaperSectionsSrc,
});

// 用户口径：吉祥物**点一下要能开也能关**侧栏 —— 点击必须进统一开关；
// 恒走 openPanel/openTab 就会变成只能开不能关。
// 判据按真实源码形态：点击分支走统一开关（不残留只开的 openPanel）、官方态 toggle 的
// 收起条件（展开 + 正显示本 kind）、手势的上推=关。
{
  const ropeActivate = (text) => /!d\.moved\) wallSidebarToggle\(\)/.test(text)
    && /wallSidebarOpen\(\)/.test(text)
    && /wallSidebarClose\(\)/.test(text)
    && !/openPanel\(/.test(text);
  check('吉祥物点击 = 开/关切换（官方态能关；下拉=开、上推=关走同一组开关）',
    ropeActivate(src) && src.includes('wallSidebarToggle()'));
  check('negative control: 「只开不关」的旧形态会被同一条判据判出',
    !ropeActivate('if (!canceled && !d.moved) openPanel();'));
  check('官方态 toggle 语义：展开且正显示「壁纸」才收起（别人的 tab 不替用户关）',
    sidebarSrc.includes('function sidebarRightOursActive(')
      && sidebarSrc.includes('a.kind === WE_SIDEBAR_KIND')
      && sidebarSrc.includes('weSidebarCtrl.isExpanded()')
      && sidebarSrc.includes('weSidebarCtrl.toggleExpanded()'));
  check('抽屉桥：RopeDock 注册三动作、隐藏/卸载时撤销（快捷键与点击共用同一入口）',
    src.includes('ropeDrawerControl = {') && src.includes('toggle: () => setOpen((o) => !o)')
      && src.includes('ropeDrawerControl = null;'));
}
// 快捷键（官方桌面默认 Cmd/Ctrl+Alt+W）：注册进宿主 shortcuts 服务，命令可改键；
// 无面板可开时 resolve=pass（不吞按键）；不写进 inject（缺服务的旧宿主不该 park）。
check('壁纸侧栏快捷键：走宿主 shortcuts 服务 + 桌面三档默认 primary+alt+W + pass 兜底',
  src.includes('installWallSidebarShortcut(ctx)')
    && sidebarSrc.includes('function installWallSidebarShortcut(')
    && sidebarSrc.includes('ctx.get("shortcuts")')
    && sidebarSrc.includes('shortcutDef = {')
    && sidebarSrc.includes('shortcutsSvc.register(shortcutDef)')
    && sidebarSrc.includes('syncShortcut()')
    && sidebarSrc.includes('sidebarUiEnabled()')
    && sidebarSrc.includes('"wallpaper.sidebar.toggle"')
    && sidebarSrc.includes('"desktop:macos": { code: "KeyW", modifiers: ["primary", "alt"] }')
    && sidebarSrc.includes('"desktop:windows": { code: "KeyW", modifiers: ["primary", "alt"] }')
    && sidebarSrc.includes('"desktop:linux": { code: "KeyW", modifiers: ["primary", "alt"] }')
    && sidebarSrc.includes('{ status: "pass" }'));

// 设置入口的触发钮选取：官方应用里带 aria-haspopup="dialog" 的按钮
// 有十几个（TurnUsagePanel / StatsPills / ContextMeter / 插件管理器 / 任务管理器日期时间
// 选择器…），且都在左栏「设置」之前 —— 文档序取第一个必然点错，症状就是应用里
// 「壁纸引擎设置」无反应。判据：**按可读名字挑 + 必须没有裸首个匹配回退**。
//
// ⚠️ 本判据此前还断言了 `sidebarSrc.includes('/设置|Settings/i.test')` ——
//    那是**把措辞钉进判据**（见 docs/adr/0007）：锚点后来改成 locale 感知的候选集
//    （`isSettingsText` / `settingsLabelCandidates`），旧断言就开始拦正确的修复。
//    现在只断言**机制**（有按名字过滤、有排除自家入口、有无名字兜底、有重入锁），
//    不断言锚点怎么写 —— 怎么写属于实现，措辞与候选集由约定承担。
check('设置入口按可读名字选触发钮（不再取文档序第一个 dialog 按钮）',
  sidebarSrc.includes('function findSettingsTrigger(')
    && sidebarSrc.includes('function isSettingsText(')
    && sidebarSrc.includes('const named = dialogTriggers.filter(isSettingsLabel)')
    && !/querySelector\('button\[aria-haspopup="dialog"\]'\)/.test(sidebarSrc)
    && sidebarSrc.includes('findAccountMenuTrigger') && sidebarSrc.includes('findSettingsMenuItem')
    && sidebarSrc.includes('button[aria-haspopup="menu"][data-collapsed]') // 账号菜单触发钮（AccountMenu 的确定性锚）
    && sidebarSrc.includes('cand=[')
    && sidebarSrc.includes('data-we-qp-entry') // 必须排除自己的「壁纸引擎设置 ›」入口（实测曾自误中递归）
    && sidebarSrc.includes('openSettingsBusy')); // 重入锁

// 名字匹配必须**容忍宿主给标签加的修饰**：宿主左栏那颗入口实测文本是 `全局设置`（不是裸
// `设置`），桌面壳里还有 `Global settings`。相等匹配在宿主换措辞时**静默**失效 —— 症状就是
// 面板底栏那颗「壁纸引擎设置」点了没反应（诊断里落 `trigger=none` + 6s 后
// `settings-entry-timeout dialog=false`）。判据钉**机制**：`isSettingsText` 走包含匹配，
// 且候选集里带着那两条带修饰的宿主原文（照字面在册，见 verify-i18n 的 VALUE_ALLOW）。
check('设置入口的名字匹配容忍宿主标签的修饰（包含匹配 + 长候选优先）',
  /settingsLabelCandidates\(\)\s*\n?\s*\.slice\(\)\s*\n?\s*\.sort\(\(a, b\) => b\.length - a\.length\)/.test(sidebarSrc)
    && /\.some\(\(c\) => t\.includes\(c\)\)/.test(sidebarSrc)
    && !/settingsLabelCandidates\(\)\.includes\(t\)/.test(sidebarSrc)
    && /push\("全局设置"\)/.test(sidebarSrc)
    && /push\("Global settings"\)/.test(sidebarSrc));

// 应用侧诊断：入口找没找到/点的是谁/有没有落到本节（写宿主 diag 文件，跨实例可回读）。
check('设置入口带落盘诊断（settings-entry / settings-entry-timeout）',
  sidebarSrc.includes('reportClientDiag("settings-entry",')
    && sidebarSrc.includes('"settings-entry-timeout"'));
// 封面重试窗：桥出封面可能滞后换曲（抽帧/下载），4 次×0.7s 的旧窗口会让整首歌没封面。
check('封面重试窗拉长到 12 次 + 退避（封顶 4s，覆盖 ~40s）',
  src.includes('MEDIA_ART_MAX_TRIES = 12') && src.includes('Math.min(700 * mediaArtTries, 4000)'));
// 失败记忆（sceneLiveFailures，持久降级）只在**用户手动选中**时清除：手动点开 =
// 想看它 live，重试一次（真失败会自动回退并重新记账）。启动恢复 / revalidate /
// 轮换提交都不清 —— 凡路过就清等于没记忆（smoke L2 钉住该不变量）。
check('live 失败记忆只在用户手动选中时清除（fromManual 显式传入）',
  src.includes('function clearLiveFailure(') && prepSrc.includes('opts && opts.fromManual')
    && src.includes("applySelection(w.id, { fromManual: true })")
    && src.includes('applySelection(next.id, { fromManual: true })'));
// 封面链路的落盘诊断（media-art*）：只在应用侧复现的失败要能被回读定位。
check('封面链路带落盘诊断（media-art*，每曲最多一条）+ 慢拍不放弃',
  src.includes('"media-art-slow"') && src.includes('"media-art-try-fail"')
    && src.includes('let mediaArtDiag') && src.includes('MEDIA_ART_SLOW_MS')
    && src.includes('slow ? MEDIA_ART_SLOW_MS'));
// ── 诊断族（P2-11 第一族）：注册已搬到 lib/routes/diag.js ⇒ 文本断言按**所属文件**分家 ──
// 行为断言（上面的 Level E 405/413）走 mock webServer，搬去哪个文件都照样有效；这里钉的是
// "这一族只在那个文件里注册"—— 两边各留一份会让同一路径被重复挂载，而卸载只放掉一份。
const diagSrc = readFileSync(join(root, 'lib', 'routes', 'diag.js'), 'utf8');
check('renderer diagnostics sink registered at ${BASE}/diag', diagSrc.includes('path: `${BASE}/diag`') && /diag-log/.test(diagSrc));
// 根路径 `/diag` 太通用：别的插件先注册时会被注册面容错当成「1.3.3 残留」吞掉，
// 诊断就悄悄落到对方处理器里（issue #507）。应用源不再注册它，两个发送端都走前缀。
check('root /diag is no longer registered on the app origin (issue #507)', !/path: '\/diag'/.test(diagSrc));
check('诊断族只在 lib/routes/diag.js 注册（lib/index.js 只留一次调用）',
  !/path: '\/diag'/.test(hostSrc) && !/path: `\$\{BASE\}\/diag/.test(hostSrc)
  && !/const diagLog = \[\]/.test(hostSrc) && !/const handleDiag = /.test(hostSrc)
  && /registerDiagRoutes\(webServer, \{/.test(hostSrc));
// 负对照：把注册塞回主文件那种写法必须被判出（否则上面这条只是"主文件恰好没这几个字"
const diagBackInMain = "disposers.push(webServer.register({ kind: 'exact', path: '/diag', handler: handleDiag }));";
check('negative control: diag 注册回流 lib/index.js 会被判出', /path: '\/diag'/.test(diagBackInMain));
// 自定义存储位置的目录型条目：up-dir- 前缀（用户自己的内容 / 不参与 /remove）
check('uploads scan tags project dirs with up-dir- prefix', /id: `up-dir-\$\{name\}`/.test(hostSrc));
check('uploads scan resolves scene.pkg for declared scene.json',
  /resolveSceneMainFileP\(abs,\s*[^)]*proj\.file/.test(hostSrc));

// ── Level E: WE 官方素材（local-assets）端点 + 目录设置 ─────────────────────
// 契约对齐上游 renderer/src/local-assets.ts 的四种请求形；素材 fixture 是
// 合成字节（端点不解析 .tex，只透传字节）。
console.log('Level E — WE local-assets endpoint + assets-dir setting');
const weAssetsFixture = join(TEST_CACHE_DIR, 'we-assets');
rmSync(weAssetsFixture, { recursive: true, force: true });
mkdirSync(join(weAssetsFixture, 'materials', 'util'), { recursive: true });
mkdirSync(join(weAssetsFixture, 'materials', 'particle'), { recursive: true });
mkdirSync(join(weAssetsFixture, 'materials', 'gradient'), { recursive: true });
mkdirSync(join(weAssetsFixture, 'fonts'), { recursive: true });
const NOISE_BYTES = Buffer.from('synthetic-util-noise-tex-bytes');
writeFileSync(join(weAssetsFixture, 'materials', 'util', 'noise.tex'), NOISE_BYTES);
writeFileSync(join(weAssetsFixture, 'materials', 'particle', 'halo.tex'), Buffer.from('synthetic-halo'));
writeFileSync(join(weAssetsFixture, 'materials', 'gradient', 'gradient_0.tex'), Buffer.from('synthetic-gradient'));
const FONT_BYTES = Buffer.from('synthetic-font-bytes');
writeFileSync(join(weAssetsFixture, 'fonts', 'NotoSans.ttf'), FONT_BYTES);

const laRoute = routes.find((r) => r.path === '/api/local-assets');
const weDirRoute = routes.find((r) => r.path === '/wallpaper-engine/we-assets-dir');
check('/api/local-assets route registered as prefix', Boolean(laRoute) && laRoute.kind === 'prefix',
  laRoute ? 'kind=' + laRoute.kind : 'missing');
check('we-assets-dir route registered', Boolean(weDirRoute) && weDirRoute.kind === 'exact');

function fakePostReq(url, body) {
  const listeners = {};
  const req = {
    url, method: 'POST', headers: {},
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return req; },
  };
  queueMicrotask(() => {
    for (const fn of listeners.data || []) fn(Buffer.from(body));
    for (const fn of listeners.end || []) fn();
  });
  return req;
}
async function postJson(route, url, obj) {
  const res = fakeRes();
  const done = route.handler(fakePostReq(url, JSON.stringify(obj)), res);
  if (done && typeof done.then === 'function') await done;
  if (!res.__state.ended) {
    await new Promise((resolveFn) => {
      const t = setTimeout(resolveFn, 8000);
      res.on('finish', () => { clearTimeout(t); resolveFn(); });
    });
  }
  return res;
}

if (laRoute && weDirRoute) {
  // 未配置素材时的探测：200 + 「ok 与 roots 自洽」的清单形（渲染页静默回落，不是错误）。
  // ⚠️ 这里**不能**再断言 ok:false —— #386 起扫描链会把探测到的 WE 安装目录当素材目录
  //    自动带出（`adoptWeAssetsDir`，只认「真含 materials/」的树、不落盘），所以装了 WE 的
  //    开发机在「用户没配过」时也合法地 ok:true。改成与环境无关的契约判据：
  //    200 / ok 是布尔 / ok ⇔ roots 非空 / 声称可用就必须真的含 materials/。
  //    「未配置 ⇒ ok:false」由本段末尾的 clear → probe2 覆盖（显式清除后不再自动带出）。
  const probe0 = await runHandler(laRoute, '/api/local-assets');
  const probe0Body = JSON.parse(probe0.__state.body.toString('utf8'));
  const probe0Root = Array.isArray(probe0Body.roots) ? probe0Body.roots[0] : null;
  const probe0LiveTree = Boolean(probe0Root) && (() => {
    try { return statSync(join(probe0Root.dir, 'materials')).isDirectory(); } catch { return false; }
  })();
  check('probe before configure → 200 且 ok/roots 自洽（可用时必须真的含 materials/）',
    probe0.__state.status === 200
      && typeof probe0Body.ok === 'boolean'
      && Array.isArray(probe0Body.roots)
      && probe0Body.ok === (probe0Body.roots.length > 0)
      && (!probe0Body.ok || (probe0Root.id === 'local' && probe0LiveTree)),
    'status=' + probe0.__state.status + ' ok=' + probe0Body.ok
      + ' roots=' + (Array.isArray(probe0Body.roots) ? probe0Body.roots.length : 'n/a'));

  // POST 校验：不存在的目录 / 缺 materials/ 都 400。
  const badPost = await postJson(weDirRoute, '/wallpaper-engine/we-assets-dir', { dir: join(TEST_CACHE_DIR, 'no-such-dir') });
  check('POST with missing materials/ rejected', badPost.__state.status === 400,
    'status=' + badPost.__state.status);
  const relPost = await postJson(weDirRoute, '/wallpaper-engine/we-assets-dir', { dir: 'relative/path' });
  check('POST with relative path rejected', relPost.__state.status === 400,
    'status=' + relPost.__state.status);

  // 配置合法素材目录 → available + 贴图计数。
  const okPost = await postJson(weDirRoute, '/wallpaper-engine/we-assets-dir', { dir: weAssetsFixture });
  const okBody = JSON.parse(okPost.__state.body.toString('utf8'));
  check('POST valid assets dir accepted (with texture count)',
    okPost.__state.status === 200 && okBody.available === true && okBody.textures === 3,
    'status=' + okPost.__state.status + ' textures=' + okBody.textures);

  const probe1 = await runHandler(laRoute, '/api/local-assets');
  const probe1Body = JSON.parse(probe1.__state.body.toString('utf8'));
  check('probe after configure → ok + roots[0].id=local',
    probe1Body.ok === true && probe1Body.roots && probe1Body.roots[0] && probe1Body.roots[0].id === 'local');

  const idxRes = await runHandler(laRoute, '/api/local-assets/local/materials/index.json');
  const idxBody = JSON.parse(idxRes.__state.body.toString('utf8'));
  check('materials index lists engine names (posix, ext stripped)',
    Array.isArray(idxBody.names)
      && idxBody.names.includes('util/noise')
      && idxBody.names.includes('particle/halo')
      && idxBody.names.includes('gradient/gradient_0'),
    (idxBody.names || []).join(','));

  const texRes = await runHandler(laRoute, '/api/local-assets/local/materials/util/noise.tex');
  check('tex bytes served verbatim', texRes.__state.status === 200
    && texRes.__state.body.equals(NOISE_BYTES), 'status=' + texRes.__state.status);

  const fontRes = await runHandler(laRoute, '/api/local-assets/local/fonts/NotoSans.ttf');
  check('arbitrary file served (fonts fallback path)', fontRes.__state.status === 200
    && fontRes.__state.body.equals(FONT_BYTES), 'status=' + fontRes.__state.status);

  // 安全与错误面：越界 → 403；未知素材源 → 404；缺失文件 → 404。
  // 注意：%2e%2e 会被 WHATWG URL 解析器在 pathname 阶段直接归并掉（到不了
  // 路由），真正能触达路径限定的是编码斜杠（..%2f 在 pathname 里保持编码，
  // 经 decodeURIComponent 后才变成 '/'）—— 用后者测围栏。
  const travRes = await runHandler(laRoute, '/api/local-assets/local/..%2f..%2fetc%2fpasswd');
  check('encoded-slash traversal fenced (403)', travRes.__state.status === 403,
    'status=' + travRes.__state.status);
  const badIdRes = await runHandler(laRoute, '/api/local-assets/nope/materials/index.json');
  check('unknown source id → 404', badIdRes.__state.status === 404, 'status=' + badIdRes.__state.status);
  const missRes = await runHandler(laRoute, '/api/local-assets/local/materials/util/missing.tex');
  check('missing file → 404', missRes.__state.status === 404, 'status=' + missRes.__state.status);

  // 路径围栏第二层：resolve 不认识链接，lstat 拒最终组件 + realpathSync.native 复核包含性。
  // 真实建链接：Windows 用 junction（无需开发者模式），POSIX 用 dir 链接；file 链接两边都要权限，
  // 建不出来就显式 skip，不静默当通过。
  const assetOutsideFile = join(TEST_CACHE_DIR, 'we-assets-outside-secret.txt');
  writeFileSync(assetOutsideFile, 'asset-outside-secret');
  const assetOutsideDir = join(TEST_CACHE_DIR, 'we-assets-outside-dir');
  rmSync(assetOutsideDir, { recursive: true, force: true });
  mkdirSync(assetOutsideDir, { recursive: true });
  writeFileSync(join(assetOutsideDir, 'leak.tex'), Buffer.from('asset-link-outside'));
  let assetFileLinkMade = false;
  try { symlinkSync(assetOutsideFile, join(weAssetsFixture, 'materials', 'util', 'escape-link.tex'), 'file'); assetFileLinkMade = true; } catch { /* 平台不允许 */ }
  if (assetFileLinkMade) {
    const linkRes = await runHandler(laRoute, '/api/local-assets/local/materials/util/escape-link.tex');
    const linkBody = linkRes.__state.body.toString('utf8');
    check('local-assets：指向根外的文件链接 ⇒ 403 且不返回 secret 内容',
      linkRes.__state.status === 403 && linkBody.indexOf('asset-outside-secret') === -1,
      'status=' + linkRes.__state.status);
  } else {
    skip('local-assets：指向根外的文件链接 ⇒ 403', '本机不允许创建文件符号链接（该层在此平台零覆盖）');
  }
  const assetDirLinkType = process.platform === 'win32' ? 'junction' : 'dir';
  let assetDirLinkMade = false;
  try { symlinkSync(assetOutsideDir, join(weAssetsFixture, 'materials', 'escape-dir'), assetDirLinkType); assetDirLinkMade = true; } catch { /* 平台不允许 */ }
  if (assetDirLinkMade) {
    const viaDir = await runHandler(laRoute, '/api/local-assets/local/materials/escape-dir/leak.tex');
    const viaBody = viaDir.__state.body.toString('utf8');
    check('local-assets：中间目录是指向根外的链接/junction ⇒ 403（字面路径在界内，只有 realpath 判得出）',
      viaDir.__state.status === 403 && viaBody.indexOf('asset-link-outside') === -1,
      'status=' + viaDir.__state.status);
    const plainAfter = await runHandler(laRoute, '/api/local-assets/local/materials/util/noise.tex');
    check('local-assets negative control：普通文件不受新围栏影响（200）',
      plainAfter.__state.status === 200, 'status=' + plainAfter.__state.status);
  } else {
    skip('local-assets：中间目录是指向根外的链接/junction ⇒ 403',
      '本机不允许创建目录链接 / junction（realpath 那层在此平台零覆盖）');
    skip('local-assets negative control：普通文件不受新围栏影响（200）', '同上：目录链接建不出来');
  }

  // 清除（空串）→ 探测回落 ok:false。
  const clearPost = await postJson(weDirRoute, '/wallpaper-engine/we-assets-dir', { dir: '' });
  const clearBody = JSON.parse(clearPost.__state.body.toString('utf8'));
  check('POST empty dir clears the setting', clearPost.__state.status === 200 && clearBody.available === false);
  const probe2 = await runHandler(laRoute, '/api/local-assets');
  check('probe after clear → ok:false', JSON.parse(probe2.__state.body.toString('utf8')).ok === false);
}

// Level D 增补：local-assets 接线的静态契约（防重构丢线）。
check('client gates localAssets=1 on inventory availability',
  /weAssetsAvailable \? "&localAssets=1"/.test(liveSrc));
check('syncLayers key carries local-assets availability',
  /weAssetsAvailable \? "la1"/.test(liveSrc));
check('client posts assets dir to host route',
  /we-assets-dir/.test(src) && /function changeWeAssetsDir/.test(src));
// ⚠️ 读**宿主半**：`weAssetsAvailable()` 的产出点已随清单构建族搬进 `lib/inventory.js`（§★ W-B B1）。
check('host inventory reports weAssets availability',
  /weAssetsAvailable: weAssetsAvailable\(\)/.test(hostHalfSrc));
// ⚠️ 下面这组读**宿主半**：`/api/local-assets` 与 `/we-assets-dir` 已出户到
//    `packages/media-bridge/lib/routes/we-assets.js`（S5b 刀1；§★ 重构 W-B B1 时先搬进
//    `lib/routes/`）。本文件头 `hostHalfSrc` 的约定 ——
//    断言"宿主仍实现某契约"必须覆盖族目录，否则"已搬走"会被误报成"契约丢了"。
const weAssetsFamSrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'we-assets.js'), 'utf8');
/** 被搬走的路由体的指纹（只在这两处路由的响应里出现过）。 */
const movedOut = (t) => /未知素材源/.test(t);
check('host fences local-assets file paths',
  movedOut(hostHalfSrc) && /target\.startsWith\(root \+ sep\)/.test(hostHalfSrc));
check('we-assets 族已搬进 packages/media-bridge/lib/routes/we-assets.js（门面里零残留）',
  !movedOut(hostSrc) && movedOut(weAssetsFamSrc)
    && /path: '\/api\/local-assets'/.test(weAssetsFamSrc)
    && /path: `\$\{BASE\}\/we-assets-dir`/.test(weAssetsFamSrc));
check('negative control: 门面里重新出现被搬走的路由体会被同一条判据拒掉',
  movedOut(hostSrc + '\n  jsonOut(404, { error: `未知素材源：${id}` });'));

// ── Level F: 头像路由：先写新再清旧 + 同 side 串行 + 自有 MIME 键 ─────────────
{
  console.log('Level F — avatar route: write-new-then-clean-old + per-side serialization');
  const { registerAvatarRoutes } = await import(pathToFileURL(join(root, 'packages', 'mascot-avatar', 'lib', 'routes', 'avatar.js')).href);
  const avRoot = join(TEST_CACHE_DIR, 'avatar-route');
  const waitFinish = (res) => new Promise((resolveFn) => {
    if (res.__state.ended) { resolveFn(); return; }
    const t = setTimeout(resolveFn, 3000);
    res.on('finish', () => { clearTimeout(t); resolveFn(); });
  });
  const makeAvatarRoute = (dir, atomicWriteImpl) => {
    let route = null;
    registerAvatarRoutes({ register(r) { route = r; return () => {}; } }, {
      disposers: [], base: '/wallpaper-engine', serveFile: () => {},
      avatarDir: () => dir, avatarPath: () => null,
      AVATAR_SIDES: ['user', 'ai'], AVATAR_EXT: { 'image/png': 'png' }, AVATAR_MAX_BYTES: 1024 * 1024,
      atomicWriteFileP: atomicWriteImpl || (async (file, data) => { writeFileSync(file, data); }),
      armBodyIdleTimeout: () => {}, lingerClose: () => {},
      http: {
        sendJson: (res, code, payload) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(payload)); },
        bodyReader: (req, opts) => {
          const chunks = []; let size = 0; let overflowed = false;
          return {
            onData: (chunk) => {
              if (overflowed || (opts.shouldStop && opts.shouldStop())) return;
              size += chunk.length;
              if (size > opts.maxBytes) { overflowed = true; if (opts.onOverflow) opts.onOverflow(); return; }
              chunks.push(chunk);
            },
            buf: () => Buffer.concat(chunks),
          };
        },
      },
    });
    return route;
  };
  const postAvatar = async (route, side, text, headers) => {
    const req = Readable.from([Buffer.from(text)]);
    req.url = '/wallpaper-engine/avatar/' + side;
    req.method = 'POST';
    req.headers = Object.assign({ 'content-type': 'image/png' }, headers || {});
    const res = fakeRes();
    route.handler(req, res);
    await waitFinish(res);
    return res;
  };
  const bytesOf = (res) => { try { return JSON.parse(res.__state.body.toString('utf8')); } catch { return null; } };

  // F1: 先写新、成功后才清旧；另一 side 不受影响。
  rmSync(avRoot, { recursive: true, force: true }); mkdirSync(avRoot, { recursive: true });
  writeFileSync(join(avRoot, 'user-old0001.png'), 'OLD-USER');
  writeFileSync(join(avRoot, 'ai-old0002.png'), 'OLD-AI');
  const avRoute = makeAvatarRoute(avRoot);
  const okRes = await postAvatar(avRoute, 'user', 'NEW-USER');
  const okBody = bytesOf(okRes);
  const leftUser = readdirSync(avRoot).filter((n) => n.startsWith('user-'));
  const leftAi = readdirSync(avRoot).filter((n) => n.startsWith('ai-'));
  check('avatar 路由 F1：POST 成功后旧 user 头像被清、只剩响应的新 name；另一 side 不动',
    okRes.__state.status === 200 && okBody && okBody.ok === true && leftUser.length === 1
      && leftUser[0] === okBody.name && readFileSync(join(avRoot, okBody.name), 'utf8') === 'NEW-USER'
      && leftAi.length === 1 && leftAi[0] === 'ai-old0002.png',
    'status=' + okRes.__state.status + ' user=' + leftUser.join(',') + ' ai=' + leftAi.join(','));

  // F2: 写失败 ⇒ 旧头像原样保留（旧实现先删旧 ⇒ 必红）。
  rmSync(avRoot, { recursive: true, force: true }); mkdirSync(avRoot, { recursive: true });
  writeFileSync(join(avRoot, 'user-keepme.png'), 'OLD-KEEP');
  const avFailRoute = makeAvatarRoute(avRoot, async () => { throw new Error('disk full'); });
  const failRes = await postAvatar(avFailRoute, 'user', 'NEW-FAIL');
  const leftFail = readdirSync(avRoot);
  check('avatar 路由 F2：新文件写失败 ⇒ 500，旧头像仍在且内容未变（不是新的没写成旧的先没了）',
    failRes.__state.status === 500 && leftFail.length === 1 && leftFail[0] === 'user-keepme.png'
      && readFileSync(join(avRoot, 'user-keepme.png'), 'utf8') === 'OLD-KEEP',
    'status=' + failRes.__state.status + ' files=' + leftFail.join(','));

  // F3: 两个并发 POST 同 side ⇒ 按 side 串行，最后只留一份（无串行时两个新文件都会留下）。
  rmSync(avRoot, { recursive: true, force: true }); mkdirSync(avRoot, { recursive: true });
  const avSlowRoute = makeAvatarRoute(avRoot, async (file, data) => {
  await new Promise((resolveFn) => { setTimeout(resolveFn, 40); });
    writeFileSync(file, data);
  });
  const [c1, c2] = await Promise.all([postAvatar(avSlowRoute, 'user', 'CONCURRENT-1'), postAvatar(avSlowRoute, 'user', 'CONCURRENT-2')]);
  const cb1 = bytesOf(c1); const cb2 = bytesOf(c2);
  const cFiles = readdirSync(avRoot).filter((n) => n.startsWith('user-'));
  const cWinner = cFiles.length === 1 ? [cb1, cb2].find((b) => b && b.name === cFiles[0]) : null;
  check('avatar 路由 F3：同一 side 并发 POST 串行化 ⇒ 两个都 200，最后只剩一份且是其中一个响应',
    c1.__state.status === 200 && c2.__state.status === 200 && cFiles.length === 1 && Boolean(cWinner),
    'statuses=' + c1.__state.status + '/' + c2.__state.status + ' files=' + cFiles.join(','));

  // F4: 原型链上的名字不是 MIME：constructor 不能被当成扩展名（旧实现会得到 Object 构造函数并继续写盘）。
  const avProtoRoute = makeAvatarRoute(avRoot);
  const protoRes = await postAvatar(avProtoRoute, 'user', 'NOPE', { 'content-type': 'constructor' });
  check('avatar 路由 F4：Content-Type=constructor（继承属性）⇒ 415，不被当成 MIME 类型', protoRes.__state.status === 415,
    'status=' + protoRes.__state.status);
}

// ── #429：网页壁纸首帧缓存（iframe 内 shim 抓帧；webwallgl 3.2.0 起是异步的）──────────
{
  const pointerSrc = readFileSync(join(root, 'src', 'live-layer', 'pointer.js'), 'utf8');
  const rendererSrc = readFileSync(join(root, 'lib', 'webwallgl', 'renderer.js'), 'utf8');
  const usesAsyncCapture = (s) => /typeof inst\.captureAsync === "function"/.test(s)
    && /return Promise\.resolve\(inst\.captureAsync\(limit\)\)/.test(s);
  check('#429 renderer：capture 优先走 captureAsync（网页壁纸经 shim 取像），旧引擎仍回落画布路径',
    usesAsyncCapture(rendererSrc) && /src\.toDataURL\("image\/jpeg"/.test(rendererSrc));
  check('#429 renderer：两条路径都兑现 Promise（调用方按异步落地处理）',
    !/^\s*return (src|off)\.toDataURL/m.test(rendererSrc.replace(/\r/g, ''))
      && (rendererSrc.match(/return Promise\.resolve\(/g) || []).length >= 4);
  const pausedSkip = (s) => /if \(selection\.playing === false\) return Promise\.resolve\("paused"\);/.test(s);
  check('#429 pointer：暂停时不抓帧（引擎按「作者画完那一拍」取像，抓到的是黑帧）', pausedSkip(pointerSrc));
  check('#429 pointer：异步落地先判空 —— 没有位图可取时保持作者预览图，且不算故障',
    /Promise\.resolve\(pending\)\.then\(\(dataUrl\) => \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*if \(!dataUrl \|\| dataUrl\.indexOf\("data:image\/"\) !== 0\) return "no-frame";/.test(pointerSrc));
  check('#429 pointer：await 之后再判一次身份（切走后不回填到新壁纸）',
    /if \(!frame\.isConnected \|\| selection\.id !== sel\.id\) return "aborted";/.test(pointerSrc));
  const pickerSrc = readFileSync(join(root, 'src', 'client', 'picker-component.js'), 'utf8');
  check('#429 pointer：清除实时帧会作废在途抓帧，并取消已排的 3s 自动回填',
    /if \(id\) bumpLiveFrameEpoch\(id\);/.test(pointerSrc)
      && /clearTimeout\(pending\)/.test(pointerSrc));
  check('#429 pointer：取像落地前比对 epoch；POST 途中被清除则补删一次',
    /if \(epoch !== liveFrameEpochOf\(sel\.id\)\) return "aborted";/.test(pointerSrc)
      && /apiDelete\(sel\.liveFrame, \{ parse: true \}\)\.then\(\(\) => "aborted", \(\) => "aborted"\)/.test(pointerSrc));
  check('#429 pointer：抓帧成功后不再调用已删除的主题随壁纸写入腿',
    !/themeFollowOnFrameImage\(dataUrl\)/.test(pointerSrc));
  check('#429 出图来源：web 不再被 liveFrame 挡住（只要求 id 与自定义画面档数）',
    !/sel\.type === "web" && !sel\.liveFrame/.test(pickerSrc) && /if \(!sel\.id\) return;/.test(pickerSrc));
  const layerSrc = readFileSync(join(root, 'src', 'live-layer.js'), 'utf8');
  const effectsSrc = readFileSync(join(root, 'src', 'panel-tabs', 'effects.js'), 'utf8');
  const routeSrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'live-frame.js'), 'utf8');
  const prepSrc = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
  check('#429 后续：自定义画面地址经 apiUrl（裸路径在 BASE/挂载前缀下必 404）',
    /function customFrameSrc\(wid\) \{[\s\S]{0,240}?apiUrl\(path\)/.test(pointerSrc)
      && (pointerSrc.match(/customFrameSrc\(wid\)/g) || []).length >= 2);
  check('#429 后续：网页档位与自定义画面进 layerWantKey（否则切档不重建层）',
    /selection\.type === "web"[\s\S]{0,160}?"wf" \+/.test(layerSrc));
  check('#429 后续：web 非 live 走 buildLivePoster（不把入口 HTML 塞进 <img src>）',
    /if \(sel\.type === "web"\) return buildLivePoster\(sel\);/.test(prepSrc)
      && !/\|\| \(sel\.type === "web" && !isLive\)/.test(prepSrc));
  check('#429 后续：预览图 key 跟地址走（否则 onError 的 display:none 会粘住）',
    /key: webPreview/.test(effectsSrc) && /onLoad:/.test(effectsSrc));
  check('#429 后续：两跳都判 r.ok（apiFetch 对 4xx/断网只会 resolve ok:false）',
    /if \(!r \|\| !r\.ok \|\| !r\.response/.test(pointerSrc)
      && /if \(!res \|\| !res\.ok\)/.test(pointerSrc));
  check('#429 后续：DELETE 只对 ENOENT 幂等，其它失败回 500（不把没删掉报成成功）',
    /e\.code === 'ENOENT'/.test(routeSrc) && /statusCode = 500/.test(routeSrc));
  check('#429 后续 negative control：去掉 apiUrl 归一化 / 去掉 web 的 poster 早退都会被判出',
    !/apiUrl\(path\)/.test(pointerSrc.replace('apiUrl(path)', 'path'))
      && !(prepSrc.replace('if (sel.type === "web") return buildLivePoster(sel);', ';')
        .includes('if (sel.type === "web") return buildLivePoster(sel);')));
  check('#429 negative control：摘掉暂停门禁 / 删除异步落地判空都会被判出',
    !pausedSkip(pointerSrc.replace('if (selection.playing === false) return Promise.resolve("paused");', ''))
      && !/Promise\.resolve\(pending\)\.then\(\(dataUrl\) => \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*if \(!dataUrl/.test(
        pointerSrc.replace('if (!dataUrl || dataUrl.indexOf("data:image/") !== 0) return "no-frame";', '')));
}

// ── #578 播放模式：背景模式（默认）关闭指针注入与系统音频反应 ─────────────────
{
  const { createBridgeSupervisor } = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'lib', 'supervisor.js')).href);
  const { resolveMediaPolicy } = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'now-playing.js')).href);
  const { EventEmitter } = await import('node:events');
  const { PassThrough } = await import('node:stream');

  // ── 宿主媒体策略（纯函数）────────────────────────────────────────────────
  const modeHostDefault = schemaMod.sanitizeFromSchema({}, 'host').playbackMode;
  const modeClientDefault = schemaMod.sanitizeFromSchema({}, 'client').playbackMode;
  const modeInvalid = schemaMod.sanitizeFromSchema({ playbackMode: 'bogus' }, 'host').playbackMode;
  const modeHostOn = schemaMod.sanitizeFromSchema({ playbackMode: 'interactive' }, 'host').playbackMode;
  const modeClientOn = schemaMod.sanitizeFromSchema({ playbackMode: 'interactive' }, 'client').playbackMode;
  check('#578 设置 schema：缺键 / 非法值落 background，interactive 写读保留，宿/客同一真源',
    schemaMod.DEFAULTS.playbackMode === 'background'
      && schemaMod.KINDS.playbackMode.kind === 'enum'
      && JSON.stringify(schemaMod.KINDS.playbackMode.values) === JSON.stringify(['background', 'interactive'])
      && modeHostDefault === 'background' && modeClientDefault === 'background' && modeInvalid === 'background'
      && modeHostOn === 'interactive' && modeClientOn === 'interactive'
      && schemaMod.RESET_TABS.playback.includes('playbackMode')
      && schemaMod.SETTINGS_NAMESPACES.core.includes('playbackMode')
      && schemaMod.PRESET_EXCLUDED_KEYS.includes('playbackMode')
      && !schemaMod.PROFILE_PRESET_KEYS.includes('playbackMode'),
    'default=' + modeHostDefault + '/' + modeClientDefault + ' invalid=' + modeInvalid
      + ' interactive=' + modeHostOn + '/' + modeClientOn);
  check('场景鼠标视差：旧配置与非法值遵从作者，显式关闭可持久化，外观预设不覆盖设备偏好',
    ['host', 'client'].every((side) =>
      schemaMod.sanitizeFromSchema({}, side).sceneMouseParallax === true
      && schemaMod.sanitizeFromSchema({ sceneMouseParallax: 'false' }, side).sceneMouseParallax === true
      && schemaMod.sanitizeFromSchema({ sceneMouseParallax: false }, side).sceneMouseParallax === false)
      && schemaMod.RESET_TABS.playback.includes('sceneMouseParallax')
      && schemaMod.SETTINGS_NAMESPACES.core.includes('sceneMouseParallax')
      && schemaMod.PRESET_EXCLUDED_KEYS.includes('sceneMouseParallax')
      && !schemaMod.PROFILE_PRESET_KEYS.includes('sceneMouseParallax'));
  {
    // 预热探测页会被整节点领养、不重载：快照漏拷 sceneMouseParallax 会让预热 URL
    // 停在默认（开），与冷建的 `mouseParallax=0` 不一致。当前靠领养后的热同步兜着，
    // 但预热快照本身必须与冷建同源（记一次回归，避免以后调同步时机的缝）。
    const prepMain = readFileSync(join(root, 'src', 'media-prep.js'), 'utf8');
    const prepScene = readFileSync(join(root, 'src', 'media-prep', 'prepare.js'), 'utf8');
    const carriesParallax = (src, name) => {
      const at = src.indexOf('const ' + name + ' = {');
      const end = at >= 0 ? src.indexOf('};', at) : -1;
      return at >= 0 && end > at && src.slice(at, end).includes('sceneMouseParallax: selection.sceneMouseParallax');
    };
    check('场景鼠标视差：预热探测快照携带当前值（领养不重载 ⇒ URL 与冷建一致）',
      carriesParallax(prepMain, 'probeSel') && carriesParallax(prepScene, 'liveSel'),
      'probeSel=' + carriesParallax(prepMain, 'probeSel') + ' liveSel=' + carriesParallax(prepScene, 'liveSel'));
  }
  const bgDefault = resolveMediaPolicy({}, {});
  check('#578 媒体策略：缺省 / 旧设置 ⇒ background：不采音频、Now Playing 仍开',
    bgDefault.playbackMode === 'background' && bgDefault.wantAudio === false && bgDefault.wantNp === true,
    JSON.stringify(bgDefault));
  const bgExplicit = resolveMediaPolicy({ playbackMode: 'background', audioSource: 'auto', mediaIntegration: true }, {});
  const bgInvalid = resolveMediaPolicy({ playbackMode: 'interactive-ish' }, {});
  const audioOff = resolveMediaPolicy({ playbackMode: 'interactive', audioSource: 'off' }, {});
  check('#578 媒体策略：background / 非法值 / audioSource=off 都不采音频',
    bgExplicit.wantAudio === false && bgInvalid.wantAudio === false && audioOff.wantAudio === false
      && bgInvalid.playbackMode === 'background',
    JSON.stringify({ bgExplicit, bgInvalid, audioOff }));
  const interactive = resolveMediaPolicy({ playbackMode: 'interactive', audioSource: 'auto', mediaIntegration: true }, {});
  check('#578 媒体策略：interactive 且 audioSource≠off ⇒ 采集音频', interactive.wantAudio === true && interactive.wantNp === true,
    JSON.stringify(interactive));
  const noAudioEnv = resolveMediaPolicy({ playbackMode: 'interactive' }, { DSH_WE_MEDIA_NO_AUDIO: '1' });
  check('#578 媒体策略：DSH_WE_MEDIA_NO_AUDIO=1 仍强制不采音频', noAudioEnv.wantAudio === false, JSON.stringify(noAudioEnv));
  const noNp = resolveMediaPolicy({ playbackMode: 'background', mediaIntegration: false }, {});
  check('#578 媒体策略：background + mediaIntegration=false ⇒ 元数据也关', noNp.wantNp === false && noNp.wantAudio === false,
    JSON.stringify(noNp));
  check('#578 negative control：把 background 误当 interactive 会采音频（判据不是恒真）',
    resolveMediaPolicy({ playbackMode: 'interactive' }, {}).wantAudio !== bgDefault.wantAudio);

  const nowPlayingSrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'routes', 'now-playing.js'), 'utf8');
  const backendSrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'backend.js'), 'utf8');
  const legacySrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'legacy.js'), 'utf8');
  const supervisorSrc = readFileSync(join(root, 'packages', 'media-bridge', 'lib', 'supervisor.js'), 'utf8');
  check('#578 路由按策略启动并运行时切换音频',
    /mediaBackend\.start\(\{ audio: wantAudio \}\)/.test(nowPlayingSrc)
      && /mediaBackend\.setAudio\(wantAudio\)/.test(nowPlayingSrc)
      && /resolveMediaPolicy\(st, process\.env\)/.test(nowPlayingSrc));
  check('#578 门面 setAudio 透传 supervisor / legacy，启动前只记 optsRef',
    /setAudio\(enabled\) \{/.test(backendSrc)
      && /const want = enabled !== false;/.test(backendSrc)
      && /sup\.setAudio\(want\)/.test(backendSrc)
      && /legacy\.setAudio\(want\)/.test(backendSrc));
  check('#578 legacy 保留「音频已关不偷开采集」并能运行时停/启采集',
    /if \(audioEnabled\) startAudio\(\);/.test(legacySrc)
      && /function stopAudio\(\)/.test(legacySrc)
      && /setAudio\(enabled\) \{[\s\S]{0,120}?audioEnabled = want;/.test(legacySrc));
  check('#578 supervisor setAudio 重启子进程（真正停/启采集，不是假切换）',
    /async setAudio\(enabled\)/.test(supervisorSrc)
      && /if \(optsRef\.audio === want\) return booted;/.test(supervisorSrc)
      && /hardStop\(\);[\s\S]{0,200}return startBoot\(\);/.test(supervisorSrc));

  // ── supervisor 行为：真实走 hello/subscribe/now/status 协议，仅替换进程创建 ──
  let fakePid = 90000;
  const makeFakeChild = () => {
    const c = new EventEmitter();
    c.pid = ++fakePid;
    c.killed = false;
    c.killSignals = [];
    c.subscribe = null;
    c.stdin = new PassThrough();
    c.stdout = new PassThrough();
    c.stderr = new PassThrough();
    let buf = '';
    c.stdin.setEncoding('utf8');
    c.stdin.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        let req;
        try { req = JSON.parse(line); } catch { continue; }
        let result = {};
        if (req.method === 'hello') result = { protocol: 1, provider: 'fake', version: '0', platform: process.platform, arch: process.arch };
        else if (req.method === 'subscribe') c.subscribe = req.params || {};
        else if (req.method === 'status') result = { sources: [] };
        else if (req.method === 'control') result = { ok: true, outcome: 'fake' };
        queueMicrotask(() => { if (!c.killed) c.stdout.write(JSON.stringify({ id: req.id, ok: true, result }) + '\n'); });
      }
    });
    c.kill = (sig) => {
      c.killSignals.push(sig);
      c.killed = true;
      c.pid = undefined;
      c.emit('exit', 0, sig);
    };
    c.emitEvent = (ev) => { if (!c.killed) c.stdout.write(JSON.stringify(ev) + '\n'); };
    setImmediate(() => { if (!c.killed) c.emit('spawn'); });
    return c;
  };
  const fakeChildren = [];
  const sup = createBridgeSupervisor({
    binPath: 'fake-bridge',
    cacheDir: join(root, '.test-cache', '578-fake-bridge'),
    log: () => {},
    spawnImpl: (bin, args, opts) => {
      const c = makeFakeChild();
      c.spawnArgs = args;
      c.spawnOpts = opts;
      fakeChildren.push(c);
      return c;
    },
  });
  const supStarted = await sup.start({ audio: true });
  check('#578 监督者 interactive 启动：不带 --no-audio 且订阅 spectrum',
    supStarted === true && sup.ready() === true
      && fakeChildren.length === 1
      && !fakeChildren[0].spawnArgs.includes('--no-audio')
      && Array.isArray(fakeChildren[0].subscribe && fakeChildren[0].subscribe.events)
      && fakeChildren[0].subscribe.events.includes('spectrum'),
    'children=' + fakeChildren.length + ' args=' + fakeChildren[0].spawnArgs.join(' '));
  fakeChildren[0].emitEvent({ event: 'spectrum', frame: { bands: Array(64).fill(200) } });
  await new Promise((r) => { setTimeout(r, 20); });
  const spectrumBefore = sup.spectrum()[0];
  const offOk = await sup.setAudio(false);
  const firstChild = fakeChildren[0];
  const secondChild = fakeChildren[1];
  check('#578 监督者 setAudio(false)：旧子进程被杀 + 新子进程 --no-audio / 不订阅 spectrum + 频谱清零',
    offOk === true && secondChild
      && firstChild.killSignals.some((sig) => sig === 'SIGTERM' || sig === 'SIGKILL')
      && secondChild.spawnArgs.includes('--no-audio')
      && Array.isArray(secondChild.subscribe && secondChild.subscribe.events)
      && !secondChild.subscribe.events.includes('spectrum')
      && spectrumBefore > 0 && Array.from(sup.spectrum()).every((v) => v === 0)
      && sup.ready() === true,
    'children=' + fakeChildren.length + ' before=' + spectrumBefore
      + ' args=' + (secondChild ? secondChild.spawnArgs.join(' ') : 'none'));
  const onOk = await sup.setAudio(true);
  const thirdChild = fakeChildren[2];
  check('#578 监督者 setAudio(true)：切回 interactive 重新带音频参数并订阅 spectrum',
    onOk === true && thirdChild
      && !thirdChild.spawnArgs.includes('--no-audio')
      && Array.isArray(thirdChild.subscribe && thirdChild.subscribe.events)
      && thirdChild.subscribe.events.includes('spectrum')
      && sup.ready() === true,
    'children=' + fakeChildren.length + ' args=' + (thirdChild ? thirdChild.spawnArgs.join(' ') : 'none'));
  sup.stop();
  check('#578 监督者 stop() 后当前子进程被回收', Boolean(thirdChild && thirdChild.killed));

  // ── legacy 行为：audio:false 不启动采集；交互↔背景热切换真正 kill/spawn 采集进程 ──
  {
    const { createMediaBridge: createLegacy } = await import(pathToFileURL(join(root, 'packages', 'media-bridge', 'lib', 'legacy.js')).href);
    const makeProc = () => {
      const proc = new EventEmitter();
      proc.pid = ++fakePid;
      proc.killed = false;
      proc.killSignals = [];
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.kill = (sig) => {
        if (proc.killed) return;
        proc.killSignals.push(sig || 'SIGTERM');
        proc.killed = true;
        proc.pid = undefined;
        proc.emit('exit', 0, sig || 'SIGTERM');
      };
      return proc;
    };
    const dataDir = join(root, '.test-cache', '578-legacy-bridge');
    const silentProcs = [];
    let silentDetect = 0;
    const silent = createLegacy({
      dataDir, log: () => {}, audio: false, platform: 'win32',
      spawnImpl: () => { const p = makeProc(); silentProcs.push(p); return p; },
      detectSourceImpl: async () => { silentDetect += 1; return { args: ['-f', 'fake'], hint: 'fake' }; },
    });
    silent.start();
    await new Promise((r) => { setTimeout(r, 20); });
    check('#578 legacy audio=false 启动：不探测采集源、不 spawn 采集进程、状态 off',
      silentProcs.length === 0 && silentDetect === 0 && silent.status().audio.status === 'off',
      'procs=' + silentProcs.length + ' detect=' + silentDetect + ' audio=' + silent.status().audio.status);
    silent.stop();

    const liveProcs = [];
    let liveDetect = 0;
    const live = createLegacy({
      dataDir, log: () => {}, audio: true, platform: 'win32',
      spawnImpl: (cmd, args, opts) => {
        const p = makeProc();
        p.cmd = cmd;
        p.args = args;
        p.opts = opts;
        liveProcs.push(p);
        return p;
      },
      detectSourceImpl: async () => { liveDetect += 1; return { args: ['-hide_banner', '-f', 'fake'], hint: 'fake-device' }; },
    });
    live.start();
    await new Promise((r) => { setTimeout(r, 20); });
    const spawned = liveProcs[0];
    check('#578 legacy audio=true 启动：探测到源后 spawn ffmpeg 采集进程（windowsHide）并置 running',
      liveDetect === 1 && liveProcs.length === 1 && Boolean(spawned)
        && spawned.cmd === 'ffmpeg' && spawned.opts && spawned.opts.windowsHide === true
        && live.status().audio.status === 'running',
      'detect=' + liveDetect + ' procs=' + liveProcs.length + ' audio=' + live.status().audio.status);
    if (spawned) {
      const pcm = Buffer.alloc(2048);
      for (let i = 0; i < 1024; i += 1) pcm.writeInt16LE(Math.round(20000 * Math.sin((2 * Math.PI * 8 * i) / 1024)), i * 2);
      spawned.stdout.write(pcm);
    }
    await new Promise((r) => { setTimeout(r, 15); });
    const bandsBefore = Array.from(live.spectrum());
    live.setAudio(false);
    const afterOff = Array.from(live.spectrum());
    check('#578 legacy setAudio(false)：kill 采集进程、频谱清零、状态 off',
      Boolean(spawned) && spawned.killed && bandsBefore.some((v) => v > 0)
        && afterOff.every((v) => v === 0) && live.status().audio.status === 'off',
      'killed=' + (spawned && spawned.killed) + ' peak=' + Math.max(...bandsBefore) + ' after=' + Math.max(...afterOff)
        + ' audio=' + live.status().audio.status);
    live.setAudio(true);
    await new Promise((r) => { setTimeout(r, 20); });
    check('#578 legacy setAudio(true)：重新探测并 spawn 新采集进程、状态回到 running',
      liveProcs.length === 2 && liveProcs[1] && !liveProcs[1].killed && live.status().audio.status === 'running'
        && liveDetect === 2,
      'procs=' + liveProcs.length + ' detect=' + liveDetect + ' audio=' + live.status().audio.status);
    live.stop();
    check('#578 legacy stop() 回收当前采集进程', Boolean(liveProcs[1] && liveProcs[1].killed));

    // #583 review：macOS 冷编译期间 background↔interactive 快速切换必须共用同一次编译；
    // 禁用后编译失败也不得把 off 状态覆盖成 unavailable。
    {
      const tapDir = join(root, '.test-cache', '578-legacy-tap-single-flight');
      rmSync(tapDir, { recursive: true, force: true });
      const tapProcs = [];
      const tapCalls = [];
      let finishTap = null;
      const mac = createLegacy({
        dataDir: tapDir, log: () => {}, audio: false, platform: 'darwin',
        compileTapImpl: (src, out) => {
          tapCalls.push({ src, out });
          return new Promise((resolve) => { finishTap = resolve; });
        },
        spawnImpl: (cmd, args) => {
          const p = makeProc(); p.cmd = cmd; p.args = args; tapProcs.push(p); return p;
        },
      });
      mac.start();
      mac.setAudio(true);
      const firstCompileCalls = tapCalls.length;
      mac.setAudio(false);
      const offAfterDisable = mac.status().audio.status;
      mac.setAudio(true);
      check('#583 review：macOS tap 冷编译 single-flight（两次 startAudio 只编译一次）',
        firstCompileCalls === 1 && tapCalls.length === 1 && offAfterDisable === 'off'
          && mac.status().audio.status === 'compiling',
        'calls=' + tapCalls.length + ' off=' + offAfterDisable + ' now=' + mac.status().audio.status);
      finishTap({ err: null, status: 0 });
      await new Promise((r) => { setTimeout(r, 20); });
      const tapProc = tapProcs[0];
      if (tapProc) tapProc.stderr.write('ready\n');
      await new Promise((r) => { setTimeout(r, 10); });
      check('#583 review：共享编译完成后只启动一个 tap 进程并进入 running',
        tapProcs.length === 1 && Boolean(tapProc) && !tapProc.killed
          && mac.status().audio.status === 'running',
        'procs=' + tapProcs.length + ' status=' + mac.status().audio.status);
      mac.stop();
      check('#583 review：single-flight 测试收尾回收 tap 进程', Boolean(tapProc && tapProc.killed));

      const failDir = join(root, '.test-cache', '578-legacy-tap-fail-off');
      rmSync(failDir, { recursive: true, force: true });
      let failCompile = null;
      let failSpawned = 0;
      const macFail = createLegacy({
        dataDir: failDir, log: () => {}, audio: false, platform: 'darwin',
        compileTapImpl: () => new Promise((resolve) => { failCompile = resolve; }),
        spawnImpl: () => { failSpawned += 1; return makeProc(); },
      });
      macFail.start();
      macFail.setAudio(true);
      macFail.setAudio(false);
      failCompile({ err: new Error('no swiftc'), status: 1 });
      await new Promise((r) => { setTimeout(r, 20); });
      check('#583 review：禁用后延迟返回的编译失败不把 off 覆盖成 unavailable、也不启动 tap',
        failSpawned === 0 && macFail.status().audio.status === 'off',
        'spawned=' + failSpawned + ' status=' + macFail.status().audio.status);
      macFail.stop();
    }
  }

  // ── 指针注入 gating（VM 跑真实 src/live-layer/pointer.js）──────────────────
  const pointerSrc = readFileSync(join(root, 'src', 'live-layer', 'pointer.js'), 'utf8');
  const pointerCode = pointerSrc.replace(/^export\s*\{[^}]*\};?\s*$/m, '');
  const listeners = new Map();
  const addL = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); };
  const removeL = (name, fn) => { if (listeners.has(name)) listeners.get(name).delete(fn); };
  let rafCb = null;
  let rafSeq = 0;
  let rafCanceled = 0;
  const pSelection = { playbackMode: 'background', sceneLiveActive: true, playing: true, type: 'scene' };
  const pushed = [];
  const lefts = [];
  const pFrame = {
    isConnected: true,
    contentWindow: { __wp: { pushPointer: (u, v, b) => pushed.push({ u, v, b }), pointerLeave: () => lefts.push(1) } },
  };
  const pWin = {
    innerWidth: 100,
    innerHeight: 80,
    addEventListener: addL,
    removeEventListener: removeL,
  };
  // 渲染页 __wpStats.frame() 的替身：pointer.js 用实测 fps 排场景按键边沿（引擎无帧计数 API）
  const setFrameStats = (frame, fps, running = true) => {
    frame.contentWindow.__wpStats = { frame: () => ({ fps, running }) };
  };
  setFrameStats(pFrame, 60);
  const releaseTimers = new Set();
  const pSandbox = {
    window: pWin,
    document: { hidden: false, getElementById: () => null, createElement: () => null },
    selection: pSelection,
    isEffectivelyPlaying: () => pSelection.playing === true,
    liveStats: (frame) => {
      try {
        const st = frame && frame.contentWindow && frame.contentWindow.__wpStats;
        return st && typeof st.frame === 'function' ? st.frame() : null;
      } catch { return null; }
    },
    requestAnimationFrame: (cb) => { rafCb = cb; return ++rafSeq; },
    cancelAnimationFrame: (id) => { rafCanceled += 1; if (id) rafCb = null; },
    Date,
    setTimeout: (cb) => { releaseTimers.add(cb); return cb; },
    clearTimeout: (cb) => releaseTimers.delete(cb),
    URL: { revokeObjectURL() {}, createObjectURL() { return 'blob:fake'; } },
    Blob: function FakeBlob() {},
  };
  const pApi = runInNewContext(pointerCode + '\n;({ ensureLivePointer, detachLivePointerListeners, disposeLivePointer, livePointerAllowed, livePointerSample });',
    pSandbox, { filename: 'pointer.js' });
  const activeListeners = () => Array.from(listeners.values()).reduce((n, set) => n + set.size, 0);
  pApi.ensureLivePointer(pFrame);
  const bgListeners = activeListeners();
  pApi.livePointerSample({ clientX: 50, clientY: 40 }, 1);
  const bgPushed = pushed.length + (rafCb ? 1 : 0);
  check('#578 指针注入：background 模式不挂 window 监听、不采样、不调度 rAF',
    pApi.livePointerAllowed() === false && bgListeners === 0 && rafCb === null && bgPushed === 0,
    'allowed=' + pApi.livePointerAllowed() + ' listeners=' + bgListeners + ' raf=' + Boolean(rafCb) + ' pushed=' + pushed.length);
  pSelection.playbackMode = 'interactive';
  pApi.ensureLivePointer(pFrame);
  const interListeners = activeListeners();
  const moveHandler = listeners.get('mousemove') ? Array.from(listeners.get('mousemove'))[0] : null;
  if (moveHandler) moveHandler({ clientX: 50, clientY: 40, buttons: 1 });
  if (rafCb) { const cb = rafCb; rafCb = null; cb(); }
  check('#578 指针注入：interactive 模式挂 4 个监听并把坐标归一化注入 __wp.pushPointer',
    interListeners === 4 && Boolean(moveHandler) && pushed.length === 1
      && Math.abs(pushed[0].u - 0.5) < 1e-9 && Math.abs(pushed[0].v - 0.5) < 1e-9 && pushed[0].b === 1,
    'listeners=' + interListeners + ' pushed=' + JSON.stringify(pushed));
  pSelection.playing = false;
  const pushedBeforePaused = pushed.length;
  pApi.ensureLivePointer(pFrame);
  const pausedListeners = activeListeners();
  if (moveHandler) moveHandler({ clientX: 10, clientY: 10, buttons: 1 });
  if (rafCb) { const cb = rafCb; rafCb = null; cb(); }
  check('#578 指针注入：暂停时摘掉全部监听且不采样 / 不注入',
    pausedListeners === 0 && pushed.length === pushedBeforePaused && rafCb === null,
    'listeners=' + pausedListeners + ' pushed=' + pushed.length);
  pSelection.playing = true;
  pApi.ensureLivePointer(pFrame);
  const moveAfterResume = listeners.get('mousemove') ? Array.from(listeners.get('mousemove'))[0] : null;
  pSelection.playbackMode = 'background';
  pApi.ensureLivePointer(pFrame);
  const offListeners = activeListeners();
  if (moveAfterResume) moveAfterResume({ clientX: 20, clientY: 20, buttons: 1 });
  check('#578 指针注入：运行中切回 background 立即摘监听并清待发样本 / rAF；切回 interactive 可恢复',
    activeListeners() === 0 && offListeners === 0 && rafCb === null && pushed.length === pushedBeforePaused
      && (listeners.get('mousemove') ? listeners.get('mousemove').size === 0 : true),
    'listeners=' + offListeners + ' raf=' + Boolean(rafCb));
  pSelection.playbackMode = 'interactive';
  pApi.ensureLivePointer(pFrame);
  const resumedMove = listeners.get('mousemove') ? Array.from(listeners.get('mousemove'))[0] : null;
  if (resumedMove) resumedMove({ clientX: 25, clientY: 20, buttons: 0 });
  if (rafCb) { const cb = rafCb; rafCb = null; cb(); }
  check('#578 指针注入：background→interactive 重新挂监听并恢复注入',
    activeListeners() === 4 && pushed.length === pushedBeforePaused + 1 && pushed[pushed.length - 1].b === 0,
    'listeners=' + activeListeners() + ' pushed=' + pushed.length);
  // 换帧（rebuildLiveFrame）：挂到新 frame 不重复叠监听，注入导向新帧；旧帧收不到。
  const pushedB = [];
  const pFrameB = {
    isConnected: true,
    contentWindow: { __wp: { pushPointer: (u, v, b) => pushedB.push({ u, v, b }), pointerLeave: () => {} } },
  };
  setFrameStats(pFrameB, 60);
  pApi.ensureLivePointer(pFrameB);
  const moveB = listeners.get('mousemove') ? Array.from(listeners.get('mousemove'))[0] : null;
  const pushedBeforeB = pushed.length;
  if (moveB) moveB({ clientX: 50, clientY: 40, buttons: 1 });
  if (rafCb) { const cb = rafCb; rafCb = null; cb(); }
  check('#578 指针注入：换帧后监听不叠加、注入改道新 frame（旧帧不再收到）',
    activeListeners() === 4 && pushedB.length === 1 && pushed.length === pushedBeforeB,
    'listeners=' + activeListeners() + ' newFrame=' + pushedB.length + ' oldFrameDelta=' + (pushed.length - pushedBeforeB));
  // 真实控制面只接收归一化坐标和左键状态。移动可以合并，按下/抬起的边沿不能合并。
  const mouse = (type, x, buttons = 0, button = 0) => {
    for (const fn of listeners.get(type) || []) fn({ clientX: x, clientY: 24, buttons, button });
  };
  const paint = (time) => {
    const cb = rafCb;
    rafCb = null;
    if (cb) cb(time);
  };
  pApi.detachLivePointerListeners();
  pSelection.type = 'web';
  pApi.ensureLivePointer(pFrameB);
  mouse('mousedown', 25, 2, 2);
  paint(10);
  mouse('mouseup', 25, 0, 2);
  paint(20);
  check('Web：右键不能触发壁纸左键', pushed.length === pushedBeforeB && pushedB.length === 1);
  pushedB.length = 0;
  mouse('mousedown', 30, 1);
  mouse('mouseup', 30);
  mouse('mousemove', 35);
  mouse('mousemove', 40);
  paint(40);
  check('Web：同一帧快点后移动，保留原点击位置和最后一次移动',
    JSON.stringify(pushedB.map(({ u, b }) => [u, b])) === '[[0.3,1],[0.3,0],[0.4,0]]' && !rafCb,
    JSON.stringify(pushedB));
  pushedB.length = 0;
  for (let x = 10; x <= 40; x += 10) {
    mouse('mousedown', x, 1);
    mouse('mouseup', x);
  }
  for (let x = 1; x <= 100; x++) mouse('mousemove', x);
  paint(45);
  check('Web：一帧四次点击后移动不挤掉按键，百次移动只转发最后一次',
    pushedB.map(p => p.b).join('') === '101010100' && pushedB[0].u === 0.1 && pushedB.at(-1).u === 1);
  const docEvents = [];
  mouse('mousedown', 45, 1);
  pFrameB.contentWindow.__wp = { pushPointer: (u, v, b) => docEvents.push({ u, v, b }) };
  paint(50);
  mouse('mousemove', 49);
  paint(54);
  check('同一 iframe 重载：丢弃旧文档排队的按下，新文档可继续接收移动',
    docEvents.length === 1 && docEvents[0].u === 0.49 && docEvents[0].b === 0);
  const beforeSwap = pushed.length;
  mouse('mousedown', 55, 1);
  pApi.ensureLivePointer(pFrame);
  paint(60);
  check('换壁纸：未发送的按下不能抵达新 iframe', pushed.length === beforeSwap && !rafCb);
  const beforeBlur = pushed.length;
  mouse('mousedown', 60, 1);
  for (const fn of listeners.get('blur')) fn({ target: pWin });
  paint(80);
  check('失焦：未发送的按下不能在 leave 之后重新抵达', pushed.length === beforeBlur && !rafCb);
  mouse('mousedown', 65, 1);
  for (const fn of listeners.get('blur')) fn({ target: {} });
  paint(100);
  const beforePause = lefts.length;
  pSelection.playing = false;
  pApi.ensureLivePointer(pFrame);
  check('暂停：控件失焦不吞点击，真正暂停须清除壁纸的按下态',
    pushed.at(-1)?.u === 0.65 && pushed.at(-1)?.b === 1 && lefts.length === beforePause + 1);
  pSelection.playing = true;
  pSelection.type = 'scene';
  pSelection.sceneLiveFps = 15;
  setFrameStats(pFrame, 15);
  pApi.ensureLivePointer(pFrame);
  pushed.length = 0;
  mouse('mousedown', 75, 1);
  mouse('mouseup', 75);
  mouse('mousemove', 85);
  paint(120);
  paint(143);
  paint(175);
  paint(205);
  const held = pushed.length === 1 && pushed[0].b === 1;
  // 实测/目标 15fps：ceil(1000/15*1.5)+4 = 104ms 才放下一个边沿（旧算法只等 67ms）。
  paint(230);
  paint(340);
  check('Scene：15fps 快点至少跨过一个渲染周期，抬起后移动坐标不倒退',
    held && JSON.stringify(pushed.map(({ u, b }) => [u, b])) === '[[0.75,1],[0.75,0],[0.85,0]]' && !rafCb,
    JSON.stringify(pushed));
  mouse('mousedown', 55, 1);
  paint(390);
  mouse('mouseup', 55);
  const oldCount = docEvents.length;
  pApi.ensureLivePointer(pFrameB);
  for (const release of releaseTimers) release();
  paint(460);
  check('换帧：旧场景的延迟释放不得发给新壁纸', docEvents.length === oldCount && !rafCb);
  pSelection.sceneLiveFps = 60;
  pSandbox.liveGuardApplied = 15;
  setFrameStats(pFrameB, 60);
  mouse('mousedown', 63, 1);
  mouse('mouseup', 63);
  paint(500);
  paint(535);
  paint(580);
  const stillPressed = docEvents.at(-1).b === 1;
  paint(610);
  check('Scene：省电或保护模式把 60fps 限到 15fps 时以实际下发值为准',
    stillPressed && docEvents.at(-1).b === 0 && !rafCb);
  delete pSandbox.liveGuardApplied;
  // 实际 20fps < 目标 60fps：若按目标排（17ms），down/up 会落进同一个真实渲染帧
  // （引擎每 50ms 才采样一次）而被合并丢失。按实测排期后必须跨过 50ms 真实帧周期。
  setFrameStats(pFrameB, 20);
  docEvents.length = 0;
  mouse('mousedown', 70, 1);
  mouse('mouseup', 70);
  // 起点必须在上一拍 up 的节拍（paint 610 + 104ms）之后；否则 down 本身先被上一拍节拍推迟。
  paint(950);
  paint(983);
  paint(1017);
  const slowHeld = docEvents.length === 1 && docEvents[0].b === 1;
  paint(1030);
  check('Scene：实测 20fps 低于目标 60fps 时，按下到抬起跨过真实帧周期而非目标 17ms',
    slowHeld && docEvents.length === 2 && docEvents[1].b === 0 && !rafCb,
    JSON.stringify(docEvents));

  // 防误清 liveFrameBytes：模式切换只摘监听，帧字节缓存留到 dispose。
  if (pWin.__weFrameBytes && typeof pWin.__weFrameBytes.set === 'function') {
    pWin.__weFrameBytes.set('frame-keep', { objectUrl: '', img: null });
  }
  pSelection.playbackMode = 'background';
  pApi.ensureLivePointer(pFrameB);
  const bytesKept = Boolean(pWin.__weFrameBytes && pWin.__weFrameBytes.has('frame-keep'));
  check('#578 指针注入：background 切换清 pending / rAF / 帧引用，但不误清 liveFrameBytes',
    activeListeners() === 0 && rafCb === null && bytesKept,
    'listeners=' + activeListeners() + ' raf=' + Boolean(rafCb) + ' bytesKept=' + bytesKept);
  pApi.disposeLivePointer();
  check('#578 指针注入：disposeLivePointer 卸载监听并释放 liveFrameBytes（卸载后零残留）',
    activeListeners() === 0 && rafCb === null
      && !(pWin.__weFrameBytes && pWin.__weFrameBytes.size > 0),
    'liveFrameBytes=' + (pWin.__weFrameBytes ? pWin.__weFrameBytes.size : 'n/a'));

  // 通过真实 live 心跳和播放账本运行「首帧后首次探测到软件渲染」。
  // Web 即使暂停，getState 也仍然可达，不能指望失联看护替用户恢复。
  function softwarePlayback(autoPauseEnabled) {
    const selection = { type: 'web', playbackMode: 'interactive', playing: true,
      sceneLiveActive: true, sceneSoftRenderPause: true, autoPauseEnabled };
    const calls = [];
    const frame = { isConnected: true, contentWindow: { __wp: {
      getState: () => ({ iframeLoaded: true }),
      resume: () => calls.push('resume'), pause: () => calls.push('pause'),
    } } };
    let tick;
    const api = runInNewContext(stripExportBlocks(liveSrc) + `
      startLiveWatch(frame, "probe");
      liveWatch.firstFrame = true;
      ensureLivePointer(frame);
      ({ applyLiveControls, ensureLivePointer, livePointerAllowed, disposeLivePointer });
    `, {
      ...pSandbox, frame, selection, URLSearchParams, location: { search: '?we-softrender=1' },
      isEffectivelyPlaying: () => selection.playing,
      setInterval: (cb) => { tick = cb; return 1; },
      rotationAudioHoldActive: () => false, weAudioVolume: () => 0,
      reportClientDiag() {}, livePauseReason: () => '', weT: (s) => s,
    });
    tick();
    const during = [api.livePointerAllowed(), activeListeners()];
    selection.sceneSoftRenderPause = false;
    api.applyLiveControls(frame);
    api.ensureLivePointer(frame);
    tick();
    const result = { calls, during, after: [api.livePointerAllowed(), activeListeners()] };
    api.disposeLivePointer();
    return result;
  }
  const noAuto = softwarePlayback(false);
  check('Web：关闭自动暂停，首次探测到软件渲染也不许越过播放账本暂停',
    noAuto.calls.join() === 'resume' && noAuto.during.join() === 'true,4', JSON.stringify(noAuto));
  const soft = softwarePlayback(true);
  check('Web：软件暂停期间摘监听，在下一拍前关闭兜底也会恢复播放与输入',
    soft.calls.join() === 'resume,pause,resume' && soft.during.join() === 'false,0'
      && soft.after.join() === 'true,4', JSON.stringify(soft));

  // 预热帧可能带着旧设置。关着时挂入、暂停时修改、同一 iframe 换文档后都要按当前值同步。
  {
    const scene = { type: 'scene', playing: false, sceneMouseParallax: false };
    const history = [];
    const controller = () => ({
      setSceneMouseParallax: (v) => history.push(v),
      pause: () => history.push('pause'), resume: () => history.push('resume'),
    });
    const frame = { contentWindow: { __wp: controller() } };
    const apply = runInNewContext(stripExportBlocks(liveSrc) + '\napplyLiveControls', {
      ...pSandbox, selection: scene, isEffectivelyPlaying: () => scene.playing,
      rotationAudioHoldActive: () => false, weAudioVolume: () => 0,
    });
    apply(frame);
    apply(frame);
    scene.sceneMouseParallax = true;
    apply(frame);
    frame.contentWindow.__wp = controller();
    apply(frame);
    check('场景视差：只同步变更，暂停时不擅自播放，新文档重新对齐偏好',
      history.join() === 'false,pause,true,true,pause', JSON.stringify(history));
    scene.type = 'web';
    scene.sceneMouseParallax = false;
    frame.contentWindow.__wp = controller();
    apply(frame);
    check('场景视差：Web 控制面不接收场景设置', history.join() === 'false,pause,true,true,pause,pause');
  }

  // extended 模式换元（?we-ext-swap=1）：新 iframe 的 URL 来自旧属性，必须立即重放
  // 当前控制面并清掉旧激活态，直到新帧自己的首帧确认。
  {
    const applyBody = braceBody(liveSrc, 'applyLiveControls');
    const rebuildBody = braceBody(liveSrc, 'rebuildLiveFrame');
    const scene = { type: 'scene', playbackMode: 'interactive', playing: true, sceneLiveActive: true,
      sceneMouseParallax: false, sceneLiveFps: 30, objectFit: 'cover' };
    const liveApplied = { frame: null, wp: null, playing: null, volume: null, fit: null, antiAliasing: null, mouseParallax: null };
    const realApply = new Function('frame', 'selection', 'liveApplied', 'liveGuardUntil',
      'resetLiveFpsLedger', 'applyLiveGuardFps', 'isEffectivelyPlaying', 'liveSoftRenderPauseOn',
      'rotationAudioHoldActive', 'weAudioVolume', 'SCENE_LIVE_FIT', 'liveAntiAliasing', applyBody);
    const applyLiveControls = (frame) => realApply(frame, scene, liveApplied, 0,
      () => {}, () => {}, () => true, () => false, () => false, () => 0, { cover: 'cover' }, () => 'off');
    const loadHandlers = [];
    const fresh = {
      dataset: {},
      classList: { remove() {} },
      setAttribute() {},
      addEventListener(type, fn) { if (type === 'load') loadHandlers.push(fn); },
      isConnected: true,
      contentWindow: null,
    };
    const oldFrame = {
      dataset: {}, attributes: [], isConnected: true,
      parentNode: { replaceChild(next) { if (next !== fresh) throw new Error('unexpected frame'); } },
    };
    const doc = { createElement() { return fresh; } };
    const watch = { frame: oldFrame, firstFrame: true, stall: 2, startedAt: 1 };
    const rebuild = new Function('frame', 'watch', 'document', 'selection', 'desktopWindowMode',
      'ensureLivePointer', 'startMediaSync', 'startOcclusionPolling', 'liveLog', 'applyLiveControls', rebuildBody);
    const ok = rebuild(oldFrame, watch, doc, scene, () => 'extended',
      () => {}, () => {}, () => {}, () => {}, applyLiveControls);
    check('extended 换元：新帧首帧确认前清掉旧激活态，加载完成即有控制面重放入口',
      ok === true && watch.frame === fresh && watch.firstFrame === false && scene.sceneLiveActive === false
        && loadHandlers.length === 1,
      'ok=' + ok + ' active=' + scene.sceneLiveActive + ' load=' + loadHandlers.length);
    const ctl = [];
    fresh.contentWindow = { __wp: {
      setSceneMouseParallax: (v) => ctl.push('parallax:' + v),
      pause: () => ctl.push('pause'), resume: () => ctl.push('resume'),
    } };
    for (const run of loadHandlers) run();
    check('extended 换元：新文档加载即重放 sceneMouseParallax=false（不等下一拍 1s 心跳）',
      ctl.includes('parallax:false'), JSON.stringify(ctl));
  }

  const layerSrc = readFileSync(join(root, 'src', 'live-layer.js'), 'utf8');
  check('#578 live 层生命周期：非 live / 清除壁纸时卸载指针监听，live 帧存在时按门控重挂',
    /ensureLivePointer\(liveFrame\)/.test(layerSrc)
      && (layerSrc.match(/detachLivePointerListeners\(\)/g) || []).length >= 3);

  const toggleSrc = readFileSync(join(root, 'src', 'client', 'handlers', 'settings-toggle-handlers.js'), 'utf8');
  const handlerBody = fnBody(toggleSrc, 'onPlaybackMode');
  check('#578 onPlaybackMode：归一化值、立即 syncLayers、重启媒体同步并 emit',
    /const mode = v === "interactive" \? "interactive" : "background";/.test(handlerBody)
      && /setSetting\("playbackMode", mode\);/.test(handlerBody)
      && /syncLayers\(\);/.test(handlerBody)
      && /restartMediaSyncForLiveFrame\(\)/.test(handlerBody)
      && /emit\(\);/.test(handlerBody),
    handlerBody ? 'wired' : '（解析不出 onPlaybackMode 函数体）');
  check('#578 background 经落盘重试 helper 通知宿主 /media-status（暂停/隐藏时也能停采集）',
    /notifyPlaybackModeAfterPersist\(1\)/.test(handlerBody)
      && /function notifyPlaybackModeAfterPersist\(retriesLeft\)/.test(toggleSrc)
      && /flushPersist\(\)/.test(toggleSrc)
      && /ok === false && retriesLeft > 0/.test(toggleSrc)
      && /apiJson\("\/media-status"\)/.test(toggleSrc));
  {
    // 行为判据：flushPersist resolve false 时不能无声当成功——应通知宿主并安排重试；
    // 重试成功即停止，仍失败则落诊断（不只读源码里的 Promise 形状）。
    const retry = { attempts: 0, statuses: [], timers: [], diags: [] };
    const queue = [false, true];
    const hCtx = runInNewContext(toggleSrc + '\n;({ notifyPlaybackModeAfterPersist });', {
      flushPersist: () => { retry.attempts += 1; return Promise.resolve(queue.length ? queue.shift() : true); },
      apiJson: (path) => { retry.statuses.push(path); return Promise.resolve({ ok: true }); },
      reportClientDiag: (event, detail) => { retry.diags.push([event, detail]); },
      setTimeout: (fn) => { retry.timers.push(fn); return 1; },
    }, { filename: 'settings-toggle-handlers.js' });
    await hCtx.notifyPlaybackModeAfterPersist(1);
    const firstTry = retry.attempts === 1 && retry.statuses.length === 1 && retry.timers.length === 1;
    retry.timers.shift()();
    await new Promise((r) => { setImmediate(r); });
    await new Promise((r) => { setImmediate(r); });
    check('#583 review：background 落盘 resolve false 时通知宿主并重试，成功即停',
      firstTry && retry.attempts === 2 && retry.statuses.length === 2 && retry.timers.length === 0 && retry.diags.length === 0,
      JSON.stringify({ attempts: retry.attempts, statuses: retry.statuses.length, timers: retry.timers.length, diags: retry.diags.length }));
    const failed = { attempts: 0, timers: [], diags: [], statuses: 0 };
    const fCtx = runInNewContext(toggleSrc + '\n;({ notifyPlaybackModeAfterPersist });', {
      flushPersist: () => { failed.attempts += 1; return Promise.resolve(false); },
      apiJson: () => { failed.statuses += 1; return Promise.resolve({ ok: true }); },
      reportClientDiag: (event) => { failed.diags.push(event); },
      setTimeout: (fn) => { failed.timers.push(fn); return 1; },
    }, { filename: 'settings-toggle-handlers.js' });
    await fCtx.notifyPlaybackModeAfterPersist(0);
    check('#583 review：落盘重试耗尽后明确上报诊断，不静默假装成功',
      failed.attempts === 1 && failed.statuses === 1 && failed.timers.length === 0
        && failed.diags.includes('playback-mode-persist-fail'),
      JSON.stringify(failed));
  }
  const pickerSrc = readFileSync(join(root, 'src', 'client', 'picker-component.js'), 'utf8');
  const quickSrc = readFileSync(join(root, 'src', 'ui', 'quick-panel.js'), 'utf8');
  check('#578 主面板与侧栏快捷面板的 renderEffectsTab ctx 都接入 onPlaybackMode',
    /onPlaybackMode/.test(pickerSrc) && /onPlaybackMode/.test(quickSrc));
}

// ── teardown ────────────────────────────────────────────────────────────────
for (const d of componentDisposers) { try { if (typeof d === 'function') d(); } catch { /* 收尾失败不影响判定 */ } }
try { if (dispose) dispose(); } catch { /* ignore */ }
delete process.env.DSH_WE_STEAM_ROOT;
delete process.env.DSH_WE_UPLOAD_DIR;
rmSync(fixtureRoot, { recursive: true, force: true });
rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
rmSync(weAssetsFixture, { recursive: true, force: true });

console.log('');
if (skipNotes.length) {
  console.log(`⚠️  ${skipNotes.length} 条未执行（不是通过，见上面的 ○ 行）：${skipNotes.join('；')}`);
}
if (stats.failed > 0) {
  console.log(`SCENE-LIVE CHECKS FAILED — ${stats.failed} failed, ${stats.passed} passed${skipNotes.length ? `, ${skipNotes.length} skipped` : ''}`);
  process.exit(1);
}
console.log(`ALL SCENE-LIVE CHECKS PASSED (${stats.passed})${skipNotes.length ? ` —— ⚠️ ${skipNotes.length} 条未执行（不是通过，见上面的 ○ 行）` : ''}`);
