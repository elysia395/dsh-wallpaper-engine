import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cssBodyOf } from './tools/src-scope.mjs';
// 剥 CSS 注释走共享实现（此前这里是一行朴素正则 —— 模块布局守卫规则 ⑦ 的针眼）。
import { stripCssComments } from './tools/css-text.mjs';
import { stripExportBlocks } from './tools/js-text.mjs';
import { braceBody } from './tools/assert-harness.mjs';

const root = resolve('.');
const bundle = readFileSync(resolve(root, 'lib/client.js'), 'utf8');
const glassBundle = readFileSync(new URL('../packages/glass/lib/client.glass.js', import.meta.url), 'utf8');
const css = stripCssComments(cssBodyOf(bundle + glassBundle));
const left = css.match(/body\[data-we-glass-page\]\[data-we-left-sidebar\] div:where\([^)]*\):has\(> \[data-slot="sidebar"\]\)[^{]*\{([^}]+)\}/)?.[1] || '';
assert.ok(left, '必须读取真实构建的左栏绘制规则');
assert.ok(!/(?:^|[;\s])z-index:\s*0\b/.test(left), '左栏不得为负层载体新增 z-index:0 围栏');
assert.ok(!/(?:^|[;\s])position:\s*relative\b/.test(left), '不得改变宿主 absolute 包含块');
assert.ok(!/(?:^|[;\s])backdrop-filter:\s*(?!none)[^;]+/.test(left), '共享内容祖先不得承载模糊');
const path = resolve(root, 'packages/glass/src/glass-surfaces.js');
assert.ok(existsSync(path), '统一表面解析器必须存在，不能仅删除旧围栏');
const { weResolveSurface } = await import(new URL('../packages/glass/src/glass-surfaces.js', import.meta.url));
const { weRightSidebarBlurYields } = await import(new URL('../packages/glass/src/glass-layer.js', import.meta.url));
const { weShellBlurYields } = await import(new URL('../packages/glass/src/glass-layer.js', import.meta.url));
const safe = { enabled: true, visible: true, safeRoot: true };
assert.equal(weResolveSurface('left-sidebar', {}, safe).mode, 'root');
assert.equal(weResolveSurface('left-sidebar', { glassSurfacePolicy: { 'left-sidebar': 'native' } }, safe).reason, 'policy-native');
assert.equal(weResolveSurface('left-sidebar', {}, { ...safe, preserve: true }).reason, 'preserve');
assert.equal(weResolveSurface('left-sidebar', {}, { ...safe, visible: false }).reason, 'hidden');
assert.equal(weResolveSurface('left-sidebar', {}, { ...safe, enabled: false }).reason, 'disabled');
assert.equal(weResolveSurface('left-sidebar', {}, { ...safe, safeRoot: false }).mode, 'native');
assert.equal(weResolveSurface('right-sidebar', {}, { ...safe, nativeBlur: true }).reason, 'native-blur');
assert.equal(weResolveSurface('extra', {}, { ...safe, safeLocal: false }).mode, 'native');
assert.equal(weResolveSurface('extra', {}, { ...safe, safeLocal: true }).mode, 'local');
assert.equal(weResolveSurface('extra', {}, { ...safe, safeLocal: true, occupied: true }).reason, 'carrier-busy');
assert.equal(weResolveSurface('left-sidebar', {}, { ...safe, software: true }).mode, 'plate');

// #532 S2-1：右栏降霜只在「开关显式开启 + 用户要播 + 当前画面确实在动」时成立。纯函数逐态判，
// 不靠文本匹配：暂停 / 真实播放失败 / 静态场景 / 图片都不能误摘磨砂。
{
  const url = 'blob:we-test-wallpaper';
  const yields = weRightSidebarBlurYields;
  const on = { liveGlassBlurYield: true };
  const video = { ...on, playing: true, url, type: 'video', videoPlaying: true };
  assert.equal(yields(video), true, '开关开启且视频真实在播时应让右栏霜');
  assert.equal(yields({ ...video, liveGlassBlurYield: false }), false, '开关关闭时在播视频也必须保留磨砂');
  assert.equal(yields({ playing: true, url, type: 'video', videoPlaying: true }), false, '缺省（旧存档 / 默认）必须按关闭处理');
  assert.equal(yields({ ...video, videoPlaying: false }), false, '视频真实暂停 / 自动播放被拒时不得误摘');
  assert.equal(yields({ ...video, playing: false }), false, '用户暂停意图必须让霜回来');
  assert.equal(yields({ ...video, themeMode: 'light' }), true, '纯函数只判开关与播放态，主题门在调用方');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneLiveActive: true, videoPlaying: false }), true, '场景实时渲染出帧后应让路');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneLiveActive: false }), false, '静态帧 / 实时首帧前保持磨砂');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneVideo: '/s.mp4', videoPlaying: true }), true, '场景内嵌 MP4 真实在播同样应让路');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneVideo: '/s.mp4', videoPlaying: false }), false, '场景内嵌 MP4 实际暂停不摘');
  assert.equal(yields({ ...on, playing: true, url, type: 'web', sceneLiveActive: true }), true, '网页实时壁纸出帧后同档');
  assert.equal(yields({ ...on, playing: true, url, type: 'web', sceneLiveActive: false }), false, '网页兼容静态不摘');
  assert.equal(yields({ ...on, playing: true, url, type: 'image', videoPlaying: true }), false, '图片即使带着视频残留瞬态也不摘');
  assert.equal(yields({ ...on, playing: true, url: '', type: 'video', videoPlaying: true }), false, '没有当前画面 URL 时不摘');
  assert.equal(yields(null), false, '空 selection 不抛错且不摘');
}

// 方案 A：内圆壳底板降霜与右栏降霜同源同态 —— 纯函数逐态判，判据与 #532 上表同构。
{
  const url = 'blob:we-test-wallpaper';
  const yields = weShellBlurYields;
  const on = { liveShellBlurYield: true };
  const video = { ...on, playing: true, url, type: 'video', videoPlaying: true };
  assert.equal(yields(video), true, '开关开启且视频真实在播时应让内圆底板霜');
  assert.equal(yields({ ...video, liveShellBlurYield: false }), false, '显式关闭时在播视频也必须保留内圆磨砂');
  assert.equal(yields({ playing: true, url, type: 'video', videoPlaying: true }), false,
    '缺省时只有显式开启才让路（DEFAULTS=false）：视频真实在播也保留内圆磨砂');
  assert.equal(yields({ ...video, videoPlaying: false }), false, '视频真实暂停 / 自动播放被拒时不得误摘');
  assert.equal(yields({ ...video, playing: false }), false, '用户暂停意图必须让霜回来');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneLiveActive: true, videoPlaying: false }), true, '场景实时渲染出帧后应让路');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneLiveActive: false }), false, '静态帧 / 实时首帧前保持磨砂');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneVideo: '/s.mp4', videoPlaying: true }), true, '场景内嵌 MP4 真实在播同样应让路');
  assert.equal(yields({ ...on, playing: true, url, type: 'scene', sceneVideo: '/s.mp4', videoPlaying: false }), false, '场景内嵌 MP4 实际暂停不摘');
  assert.equal(yields({ ...on, playing: true, url, type: 'web', sceneLiveActive: true }), true, '网页实时壁纸出帧后同档');
  assert.equal(yields({ ...on, playing: true, url, type: 'web', sceneLiveActive: false }), false, '网页兼容静态不摘');
  assert.equal(yields({ ...on, playing: true, url, type: 'image', videoPlaying: true }), false, '图片即使带着视频残留瞬态也不摘');
  assert.equal(yields({ ...on, playing: true, url: '', type: 'video', videoPlaying: true }), false, '没有当前画面 URL 时不摘');
  assert.equal(yields(null), false, '空 selection 不抛错且不摘');
  // 开关交叉：liveGlassBlurYield 打开但 liveShellBlurYield 显式关，不得顺带摘底板（两键独立）。
  assert.equal(yields({ ...video, liveShellBlurYield: false, liveGlassBlurYield: true }), false,
    '显式关掉的 liveShellBlurYield 不受 liveGlassBlurYield 影响（两键独立）');
}
const rightBaseRule = css.match(/body\[data-we-glass-page\]\[data-we-sidebar-glass\] \[data-we-surface-plate="right-sidebar"\]\s*\{([^}]+)\}/)?.[1] || '';
assert.match(rightBaseRule, /backdrop-filter:\s*blur\(/, '右栏底色装饰叶的原磨砂规则必须仍在');
const rightYieldSelector = /body\[data-we-glass-page\]\[data-we-sidebar-glass\]\[data-we-right-blur-yield="on"\] \[data-we-surface-plate="right-sidebar"\]\s*\{([^}]+)\}/;
const rightYieldRule = css.match(rightYieldSelector)?.[1] || '';
assert.match(rightYieldRule, /-webkit-backdrop-filter:\s*none/, '右栏降霜门必须同时摘 WebKit 滤镜');
assert.match(rightYieldRule, /(?:^|[;\s])backdrop-filter:\s*none/, '右栏降霜门必须同时摘标准滤镜');
const syntheticRightYield = 'body[data-we-glass-page][data-we-sidebar-glass][data-we-right-blur-yield="on"] [data-we-surface-plate="right-sidebar"] { backdrop-filter: none; }';
assert.match(syntheticRightYield, rightYieldSelector, '正对照：带门的右栏规则命中同一条判据');
assert.doesNotMatch(syntheticRightYield.replace('[data-we-right-blur-yield="on"]', ''), rightYieldSelector,
  '负对照：没有降霜门的右栏规则不得命中（不能把常态磨砂当降霜）');
const glassLayerSrc = readFileSync(resolve(root, 'packages/glass/src/glass-layer.js'), 'utf8');
assert.ok(glassLayerSrc.includes('weRightSidebarBlurYields(selection)'), '运行时必须按真实播放态计算降霜门');
assert.ok(glassLayerSrc.includes('setAttribute("data-we-right-blur-yield", "on")'), '运行时必须写出右栏降霜门');
assert.ok(glassLayerSrc.includes('removeAttribute("data-we-right-blur-yield")'), '运行时必须在暂停 / 卸载时摘掉右栏降霜门');
const schemaSrc = readFileSync(resolve(root, 'lib/settings-schema.js'), 'utf8');
const toggleSrc = readFileSync(resolve(root, 'src/client/handlers/settings-toggle-handlers.js'), 'utf8');
assert.match(schemaSrc, /\bliveGlassBlurYield: false,/, '#532 S2-1：新开关必须默认关，保留原磨砂观感');
assert.match(schemaSrc, /\bliveGlassBlurYield: \{ kind: 'bool' \},/, '#532 S2-1：新开关走 bool，缺键值由 DEFAULTS=false 提供');
assert.match(toggleSrc, /function onLiveGlassBlurYield\(next\) \{ setSetting\("liveGlassBlurYield", next === true\); emit\(\); \}/,
  '#532 S2-1：播放与节能的开关必须直接接收 boolean，写进 liveGlassBlurYield 并触发 emit');

// 方案 A：内圆壳底板降霜 —— CSS 规则 + 负对照 + 运行时接线 + 开关与 UI 接线。
// 规则必须挂在 `data-we-shell-blur-yield="on"` 门控上、只摘全视口底板 `[data-we-shell-backdrop="1"]`
// 的滤镜；负对照：没有这个门的选择器不得命中（不能把常态内圆磨砂当降霜）。
const shellYieldSelector = /body\[data-we-glass-page\]\[data-we-shell-blur-yield="on"\] \[data-we-shell-backdrop="1"\]\s*\{([^}]+)\}/;
const shellYieldRule = css.match(shellYieldSelector)?.[1] || '';
assert.match(shellYieldRule, /-webkit-backdrop-filter:\s*none/, '内圆底板降霜门必须同时摘 WebKit 滤镜');
assert.match(shellYieldRule, /(?:^|[;\s])backdrop-filter:\s*none/, '内圆底板降霜门必须同时摘标准滤镜');
const syntheticShellYield = 'body[data-we-glass-page][data-we-shell-blur-yield="on"] [data-we-shell-backdrop="1"] { backdrop-filter: none; }';
assert.match(syntheticShellYield, shellYieldSelector, '正对照：带门的内圆底板规则命中同一条判据');
assert.doesNotMatch(syntheticShellYield.replace('[data-we-shell-blur-yield="on"]', ''), shellYieldSelector,
  '负对照：没有降霜门的内圆底板规则不得命中（不能把常态内圆磨砂当降霜）');
const shellBaseRule = css.match(/body\[data-we-glass-page\] \[data-we-shell-backdrop="1"\]\s*\{([^}]+)\}/)?.[1] || '';
assert.match(shellBaseRule, /backdrop-filter:\s*blur\(/, '内圆底板原磨砂规则必须仍在（降霜只加门不能删原规则）');
assert.ok(glassLayerSrc.includes('weShellBlurYields(selection)'), '运行时必须按真实播放态计算内圆底板降霜门');
assert.ok(glassLayerSrc.includes('setAttribute("data-we-shell-blur-yield", "on")'), '运行时必须写出内圆底板降霜门');
assert.ok(glassLayerSrc.includes('removeAttribute("data-we-shell-blur-yield")'), '运行时必须在暂停 / 卸载时摘掉内圆底板降霜门');
assert.match(schemaSrc, /\bliveShellBlurYield: false,/, '#625：内圆底板降霜开关的 DEFAULTS / 作者预设都为关（设置窗雾化不再被默认摘掉）');
assert.match(schemaSrc, /\bliveShellBlurYield: \{ kind: 'bool' \},/, '默认关由 DEFAULTS=false + bool 提供（缺省 undefined → false）');
assert.match(toggleSrc, /function onLiveShellBlurYield\(next\) \{ setSetting\("liveShellBlurYield", next === true\); emit\(\); \}/,
  '方案 A：播放与节能的开关必须直接接收 boolean，写进 liveShellBlurYield 并触发 emit');
const panelSrc = readFileSync(resolve(root, 'src/panel-tabs.js'), 'utf8');
assert.ok(panelSrc.includes('onLiveShellBlurYield') && panelSrc.includes('sel.liveShellBlurYield === true'),
  '方案 A：播放与节能页必须渲染内圆底板降霜开关（显式 true 读法：sel.liveShellBlurYield === true）');
assert.match(panelSrc,
  /typeof onLiveShellBlurYield === "function"\s*&& sel\.themeMode === "glass"\s*&& switchRow\(/,
  '方案 A：降霜开关对全部玻璃模式展示（外圆打开设置窗也受性能模式影响，必须能关闭它）');

// 设置页（DSH 设置 dialog）也要覆盖性能优化与内圆效果（2026-12-19 用户实测）。
{
  // ① settings-yield 下也要挂 shell 降霜门：壁纸被让路暂停后 sceneLiveActive 没了 ⇒
  //    weShellBlurYields 为 false ⇒ 门摘 ⇒ 底板 backdrop-filter 回来 ⇒ GPU 又 100%（实测）。
  //    所以 applyGlassLayer 的 shellBlurYields 条件必须把 data-we-settings-yield 也算进去；
  //    ⚠️ 这一支**不分内外圆**（外圆也有全屏遮罩/设置窗玻璃 blur，2026-12-19 用户回归：外圆+设置窗 100%）；
  //    只有显式开启 liveShellBlurYield 才降霜（默认为关，不再借设置窗绕过用户的保留磨砂选择）。
  assert.match(glassLayerSrc, /const innerCornersOn = liveThemeMode === "glass" && selection\.glassInnerCornersBeta === true;/,
    'innerCornersOn 变量必须在场（实时在播的 weShellBlurYields 仍只对内圆）');
  assert.match(glassLayerSrc,
    /const settingsYieldBlur = liveThemeMode === "glass" && selection\.liveShellBlurYield === true\s*&& glassBodyAttrIs\("data-we-settings-yield", "1"\);/,
    '设置窗让路的降霜不分内外圆（liveThemeMode glass 即可），但默认关 / 未显式开启 liveShellBlurYield 时不得挂门');
  assert.match(glassLayerSrc,
    /const shellBlurYields = !nonGlassMode && !skinYield && !bootHold\s*&& \(\(innerCornersOn && weShellBlurYields\(selection\)\) \|\| settingsYieldBlur\);/,
    'shellBlurYields = 内圆在播 weShellBlurYields(selection) || 设置窗让路降霜（含外圆）');
  // 外圆 + 设置窗 的 CSS 降霜门不得再挂 [data-we-inner-corners-beta="on"]（否则外圆回归 100%）
  assert.ok(css.includes('body[data-we-glass-page][data-we-settings-yield][data-we-shell-blur-yield="on"]:not([data-we-settings-mask-blur="on"]) {'),
    '设置窗让路遮罩降霜门 = glass-page + settings-yield + shell-blur-yield（不分内外圆），且显式 settingsMaskBlur=on 时让出遮罩模糊');
  assert.ok(!css.includes('[data-we-settings-yield][data-we-inner-corners-beta="on"][data-we-shell-blur-yield="on"]'),
    '不得再给设置窗降霜门挂内圆门（外圆回归 100%）');
  // ② 内圆主题覆盖设置对话框：dialog 圆角 14px + ::after 1px 内框环。
  //    （选择器还带 [data-we-glass-window] 锚点 —— W5 要求 settings-window 面的规则全部带锚点。）
  const settingDialogPattern = /body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\][^{]*\[role="dialog"\]:has\(\[data-slot="settings\.section"\]\):where\(\[data-we-surface-runtime="settings-window"\]\)\s*\{([^}]+)\}/;
  const settingDialogRule = css.match(settingDialogPattern)?.[1] || '';
  assert.match(settingDialogRule, /border-radius:\s*var\(--we-inner-stage-radius/, '内圆下设置 dialog 本体必须用内圆画窗半径');
  const settingDialogRing = css.match(/body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\][^{]*\[role="dialog"\]:has\(\[data-slot="settings\.section"\]\):where\(\[data-we-surface-runtime="settings-window"\]\)::after\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(settingDialogRing, /box-shadow:\s*inset 0 0 0 1px var\(--we-stage-frame-ring\)/, '内圆下设置 dialog 必须有 1px 内框环');
  for (const rule of [settingDialogRule, settingDialogRing]) {
    assert.match(rule, /corner-shape:\s*round\b/, '设置窗与内框环必须使用相同的正圆，防止宿主超椭圆裁断描边');
  }
  // 该规则还要带 settings-window 面的 W5 锚点（data-we-glass-window）——否则 verify-glass-surfaces W5 判红
  assert.ok(css.includes('[data-we-shell-cutout="1"][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])'),
    '设置 dialog 内圆规则必须带 data-we-glass-window 锚点（W5）');
  // 负对照：逐面策略「保留原生」会摘掉 runtime 标记，缺少该标记的合成选择器不得命中（判据有牙）。
  const syntheticNativeDialog = 'body[data-we-glass-page][data-we-inner-corners-beta="on"][data-we-shell-cutout="1"][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]) { border-radius: var(--we-inner-stage-radius, 14px) !important; }';
  assert.doesNotMatch(syntheticNativeDialog, settingDialogPattern,
    '负对照：设置窗选择器缺少 data-we-surface-runtime="settings-window" 时不得命中（保留原生不被强制改圆角）');
}

// 方案 A：ctx 传递链必须全通 —— 上面只证明「panel 里有 switchRow 字样」，抓不到
// 「handler 有、但没从 ctx 解构 / 没传进 renderEffectsTab 的实参对象」这类断链
// （2026-12-19 实测：开关 UI 因此根本不渲染 ⇒ 用户开了也不生效，GPU 仍拉满）。
{
  // ① panel-tabs 的 renderEffectsTab 必须把 onLiveShellBlurYield 从 ctx 解构出来
  const effectsTabBody = panelSrc.slice(panelSrc.indexOf('function renderEffectsTab(ctx)'), panelSrc.indexOf('function renderEffectsTab(ctx)') + 4000);
  assert.match(effectsTabBody.slice(0, 600), /const \{[^}]*\bonLiveShellBlurYield\b[^}]*\} = ctx/,
    '方案 A：renderEffectsTab 必须从 ctx 解构 onLiveShellBlurYield（否则 typeof 判 false 开关不渲染）');
  // ② picker-component 的 renderEffectsTab({...}) 实参对象必须带 onLiveShellBlurYield
  const pickerSrc = readFileSync(resolve(root, 'src/client/picker-component.js'), 'utf8');
  const effectsCall = pickerSrc.slice(pickerSrc.indexOf('renderEffectsTab({'), pickerSrc.indexOf('renderEffectsTab({') + 2000);
  assert.match(effectsCall, /\bonLiveShellBlurYield\b/, '方案 A：picker-component 的 renderEffectsTab 实参必须传入 onLiveShellBlurYield');
  // ③ quick-panel 的 qpRenderPlaybackPane 实参必须传 onLiveShellBlurYield
  const quickSrc = readFileSync(resolve(root, 'src/ui/quick-panel.js'), 'utf8');
  const quickCall = quickSrc.slice(quickSrc.indexOf('qpRenderPlaybackPane'), quickSrc.indexOf('qpRenderPlaybackPane') + 4000);
  assert.match(quickCall, /\bonLiveShellBlurYield\s*:/, '方案 A：quick-panel 的播放页 ctx 必须传入 onLiveShellBlurYield');
  // 负对照：把解构里的名字抹掉，同一条判据必须判红（有牙）
  const stripped = effectsTabBody.replace(/\bonLiveShellBlurYield\b/g, 'onShellMissing');
  assert.doesNotMatch(stripped.slice(0, 600), /const \{[^}]*\bonLiveShellBlurYield\b[^}]*\} = ctx/,
    '负对照：ctx 解构缺名必须被同一条判据判出');
}

// 精确浮点残差与四边边界由真实几何函数验证，浏览器腿另验布局量化及分数 DPR。
const surfacesSrc = readFileSync(path, 'utf8');
const geometryBody = braceBody(surfacesSrc, 'weSurfaceGeometry');
assert.ok(geometryBody, '必须读取真实几何函数');
const geometry = (body) => new Function('target', 'id', 'owned', 'samples = new Map()', body);
const style = {
  display: 'block', visibility: 'visible', opacity: '1',
  backdropFilter: 'none', webkitBackdropFilter: 'none',
  transform: 'none', perspective: 'none', filter: 'none', isolation: 'auto',
  mixBlendMode: 'normal', contain: 'none', willChange: 'auto',
  translate: 'none', rotate: 'none', scale: 'none',
  overflow: 'visible', overflowX: 'visible', overflowY: 'visible',
  position: 'fixed', zIndex: 'auto', borderRadius: '0px',
};
function clippedGeometry(fn, edge, delta) {
  const rect = { left: 20, top: 20, right: 120, bottom: 120, width: 100, height: 100 };
  const clip = { ...rect, [edge]: rect[edge] + (['left', 'top'].includes(edge) ? delta : -delta) };
  const doc = { defaultView: { innerWidth: 800, innerHeight: 600, getComputedStyle: el => el.css } };
  const parent = {
    css: { ...style, overflow: 'hidden' }, getAnimations: () => [],
    getBoundingClientRect: () => clip, closest: () => null, parentElement: null,
  };
  doc.documentElement = parent;
  const target = {
    ownerDocument: doc, css: style, isConnected: true,
    getBoundingClientRect: () => rect, getAttribute: () => 'push',
    getAnimations: () => [], closest: () => null, parentElement: parent,
  };
  return fn(target, 'right-sidebar', false).safeRoot;
}
function clipContract(fn) {
  return ['left', 'right', 'top', 'bottom'].every(edge =>
    [0, 0.00006103515625, 0.015625, 0.125, 0.49, 0.51, 2]
      .every(delta => clippedGeometry(fn, edge, delta) === (delta <= 0.5)));
}
assert.ok(clipContract(geometry(geometryBody)), '四边浮点残差保持接管，真实裁剪仍回退');
assert.ok(geometryBody.includes('const CLIP_EPSILON = 0.5;'), '负对照必须命中真实容差声明');
const noTolerance = geometryBody.replace('const CLIP_EPSILON = 0.5;', 'const CLIP_EPSILON = 0;');
assert.equal(clipContract(geometry(noTolerance)), false, '负对照：零容差必须被同一判据拒绝');
const unusedTolerance = geometryBody.replace(/\s*[-+]\s*CLIP_EPSILON/g, '');
assert.notEqual(unusedTolerance, geometryBody, '负对照必须命中真实裁剪比较');
assert.equal(clipContract(geometry(unusedTolerance)), false, '负对照：只声明不使用容差必须被拒绝');
const excessiveTolerance = geometryBody.replace('const CLIP_EPSILON = 0.5;', 'const CLIP_EPSILON = 3;');
assert.equal(clipContract(geometry(excessiveTolerance)), false, '负对照：真实裁剪被放行必须被拒绝');

// DSH 宿主（macOS）在全局样式里给 body 加了 isolation:isolate
// （index-*.css: html[data-platform="darwin"] body { isolation: isolate; }）。
// 这层在整页根上，不缩小 backdrop-filter 的取样范围（主对话框玻璃工作在同一 body 下）；
// 表面几何必须放行根级 isolation，否则左右侧栏全部被判 unsafe-root-geometry：
// 左栏落到 92% 近不透明兜底、右栏退回实色，外圆+跟随的玻璃配方永远不生效。
{
  const rootGeom = (fn, { bodyIso = 'normal', midIso = 'normal' } = {}) => {
    const rect = { left: 20, top: 20, right: 120, bottom: 120, width: 100, height: 100 };
    const mkStyle = (iso) => ({ ...style, position: 'relative', isolation: iso });
    const root = { css: mkStyle('normal'), getAnimations: () => [], getBoundingClientRect: () => rect, closest: () => null, parentElement: null };
    const body = { css: mkStyle(bodyIso), getAnimations: () => [], getBoundingClientRect: () => rect, closest: () => null, parentElement: root };
    const mid = { css: mkStyle(midIso), getAnimations: () => [], getBoundingClientRect: () => rect, closest: () => null, parentElement: body };
    const doc = { defaultView: { innerWidth: 800, innerHeight: 600, getComputedStyle: el => el.css }, documentElement: root, body };
    const target = { ownerDocument: doc, css: style, isConnected: true, getBoundingClientRect: () => rect, getAttribute: () => 'push', getAnimations: () => [], closest: () => null, parentElement: mid };
    return fn(target, 'right-sidebar', false);
  };
  const realGeom = geometry(geometryBody);
  assert.equal(rootGeom(realGeom, { bodyIso: 'isolate' }).safeRoot, true,
    '宿主给 body 的 isolation:isolate 不得再把右侧栏判成 unsafe-root-geometry');
  assert.equal(rootGeom(realGeom, { bodyIso: 'normal' }).safeRoot, true, '正对照：无 isolation 时仍然安全');
  assert.equal(rootGeom(realGeom, { bodyIso: 'isolate', midIso: 'isolate' }).safeRoot, false,
    '负对照：中间祖先上的 isolation 必须仍被拒绝（隔离取样背景）');
  const strictRoot = geometryBody.replace('(cs.isolation === "isolate" && el !== root && el !== target.ownerDocument.body)', 'cs.isolation === "isolate"');
  assert.notEqual(strictRoot, geometryBody, '负对照必须命中真实豁免表达式');
  assert.equal(rootGeom(geometry(strictRoot), { bodyIso: 'isolate' }).safeRoot, false,
    '负对照：没有根级豁免时 body isolation 会被拒绝（判据有牙）');
}

// ── 行状态机（#312 评审①②）：让路态不误判、非 404 不累计 ─────────────────────
// 行为级验证：从真实源码抽出哨兵 / 探测两段，喂 fake document / fetch / timers。
// 只钉语义，不复制实现 —— 函数改名或搬文件时这里应当一起红，逼人回来重读契约。
const glassSource = readFileSync(resolve(root, 'packages/glass/src/client.js'), 'utf8');
const sentinelBody = braceBody(glassSource, 'glassRowSceneIntact');
assert.ok(sentinelBody, '必须读取真实哨兵函数');
const makeSentinel = new Function('document', 'skinYieldActive',
  'return function(){' + sentinelBody + '}');
const glassAttrs = ['data-we-glass-page', 'data-we-glass-chat', 'data-we-glass-window', 'data-we-glass-floaters'];
function fakeDoc(attrs, sheet) {
  return {
    body: { hasAttribute: (a) => attrs.includes(a) },
    querySelector: (sel) => (sheet && sel.includes('dsh-wallpaper-engine/glass') ? {} : null),
  };
}
assert.equal(makeSentinel(fakeDoc(glassAttrs, true), () => false)(), true, '健康现场判完好');
assert.equal(makeSentinel(fakeDoc(['data-we-glass-page'], true), () => false)(), false, '缺门控必须判残缺');
assert.equal(makeSentinel(fakeDoc([], false), () => false)(), false, '缺样式表必须判残缺');
assert.equal(makeSentinel(fakeDoc([], false), () => true)(), true,
  '#312①：让路态是主动摘门控，不得判残缺（否则 3s 调和与皮肤互相拆台）');

// #312 / #654：真实 API 入口 + 玻璃回调，虚拟时钟不等待退避窗口。
const rowApi = stripExportBlocks(readFileSync(resolve(root, 'src/core/api-client.js'), 'utf8'));
const reconcile = braceBody(glassSource, 'reconcileGlassRow');
const installPolling = braceBody(glassSource, 'startGlassRowPolling');
assert.ok(reconcile, '必须读取真实玻璃行处理函数');
function probeHarness(responses) {
  const events = new globalThis.EventTarget();
  const doc = Object.assign(events, { hidden: false, querySelector: () => null });
  let timer = null;
  let now = Date.UTC(2026, 0, 1);
  const calls = [];
  const applied = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const spec = responses.shift();
    if (spec === 'throw') throw new Error('network');
    if (typeof spec === 'object') return spec;
    return { status: spec, json: async () => ({ enabled: true }) };
  };
  const factory = new Function('document', 'window', 'fetch', 'setTimeout', 'clearTimeout', 'Date', 'record',
    rowApi + '\nlet glassRowDisabled = false; const isNonGlassThemeMode = () => true;'
    + 'function applyGlassRowState(disabled) { glassRowDisabled = disabled; record(disabled); }'
    + 'function reconcileGlassRow(enabled){' + reconcile + '}'
    + 'let stop; function install(globalThis, startRowPolling) {' + installPolling + '}'
    + 'install({}, (path, apply, options) => { stop = startRowPolling(path, apply, { ...options, immediate: false }); });'
    + 'return stop;');
  const stop = factory(doc, events, fetchImpl, (fn, ms) => {
    assert.equal(timer, null, '同时最多有一拍排队');
    timer = { fn, ms };
    return timer;
  }, (id) => { if (id === timer) timer = null; }, { now: () => now, parse: Date.parse },
  (disabled) => applied.push(disabled));
  return {
    calls, applied, stop,
    delay: () => timer?.ms,
    visibility(hidden) { doc.hidden = hidden; doc.dispatchEvent(new globalThis.Event('visibilitychange')); },
    focus() { events.dispatchEvent(new globalThis.Event('focus')); },
    async tick() {
      assert.ok(timer, '应有待执行的探测');
      const { ms, fn } = timer;
      timer = null;
      now += ms;
      await fn();
    },
  };
}
for (const interrupted of [500, 'throw', 200]) {
  const h = probeHarness([404, interrupted, 404, 404, 200]);
  await h.tick(); await h.tick(); await h.tick();
  assert.ok(!h.applied.includes(true), '#312：非连续 404 不得停用');
  await h.tick();
  assert.equal(h.applied.at(-1), true, '连续两轮 404 才判停用');
  assert.equal(h.delay(), 30000);
  await h.tick();
  assert.equal(h.applied.at(-1), false);
  assert.equal(h.delay(), 3000);
  h.stop();
}
for (const auth of [401, 403, 302, { status: 0, type: 'opaqueredirect' }, { status: 429, url: 'https://example.org/login?next=app' },
  { status: 429, redirected: true }, new globalThis.Response('<html>login</html>', { headers: { 'Content-Type': 'text/html' } })]) {
  const h = probeHarness([auth, 401, 200]);
  await h.tick();
  assert.equal(h.calls[0].url, '/wallpaper-engine/glass-row-state');
  assert.equal(h.calls[0].init.redirect, 'manual');
  assert.equal(h.delay(), undefined, '失去授权后不得自动重试');
  h.focus(); await h.tick();
  assert.equal(h.delay(), undefined, '仍未登录，单次复查后继续暂停');
  assert.deepEqual(h.applied, [], '登录页不能被当作行状态');
  h.visibility(true); h.visibility(false); h.focus(); await h.tick();
  assert.deepEqual(h.applied, [false]);
  assert.equal(h.delay(), 3000);
  h.stop(); h.visibility(false); h.focus();
  assert.equal(h.delay(), undefined, '卸载后不可复活');
}
for (const retry of ['90', 'Thu, 01 Jan 2026 00:01:33 GMT']) {
  const h = probeHarness([{ status: 429, headers: new globalThis.Headers({ 'Retry-After': retry }) }, 200]);
  await h.tick();
  assert.equal(h.delay(), 90000);
  h.visibility(true); assert.equal(h.delay(), undefined);
  h.visibility(false); assert.equal(h.delay(), 90000, '回前台不能绕过 Retry-After');
  await h.tick(); assert.equal(h.delay(), 3000); h.stop();
}
{
  const h = probeHarness([503, 500, 'throw', 429, 503, 503, 200, 503]);
  for (const base of [3000, 6000, 12000, 24000, 48000, 60000, 3000, 3000]) {
    await h.tick();
    assert.ok(h.delay() >= base && h.delay() <= Math.min(base * 1.2, 60000), '暂时错误指数退避，成功后重置');
  }
  h.stop();
}
{
  let resolve;
  const h = probeHarness([new Promise((r) => { resolve = r; })]);
  const pending = h.tick();
  h.visibility(true); h.visibility(false);
  assert.equal(h.delay(), undefined, '在途不并发');
  h.stop();
  resolve({ status: 200, json: async () => ({ enabled: true }) });
  await pending;
  assert.deepEqual(h.applied, [], '卸载后忽略迟到应答');
  assert.equal(h.delay(), undefined);
}

// 内圆主画窗**不得**挂圆角裁剪（overflow:hidden + border-radius 会给整棵大子树做 rounded clip，
// 实测 GPU Device Utilization 约 +25~30 点：外圆 52–55% → 内圆 80–85%）。圆角的形由
// 全视口底板 SVG mask 洞 + ::after 内框环提供（都不需要裁剪）。回归判据：逐条读构建后的 CSS。
{
  const stageRule = css.match(
    /body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\] \[data-we-stage-frame="1"\]\s*\{([^}]+)\}/
  )?.[1] || '';
  assert.ok(stageRule, '必须读取构建后的内圆 stage-frame 规则（结构变了？）');
  assert.ok(!/(?:^|[;\s])overflow(?:-x|-y)?\s*:\s*hidden\b/.test(stageRule),
    '内圆 stage-frame 不得带 overflow:hidden（圆角裁剪 → GPU 抬 25~30 点）');
  assert.ok(!/(?:^|[;\s])border-radius\s*:/.test(stageRule),
    '内圆 stage-frame 不得带 border-radius（与 overflow:hidden 合成圆角裁剪）');
  // 宿主自己给 centerCol（本元素的 hash 类名）设了 overflow:hidden —— 必须用我们的规则
  // 显式还它 overflow: visible !important（否则只删 border-radius 只降 ~10 点，回不到外圆水平）。
  assert.match(stageRule, /overflow:\s*visible\s*!important/,
    '内圆 stage-frame 必须显式 overflow: visible !important 覆盖宿主的 centerCol overflow:hidden');
  assert.match(stageRule, /margin:\s*0 8px 8px 0\s*!important/, '内圆 stage-frame 的构图边距必须保留');
  // ::after 的 1px 内框环（自带 border-radius）必须仍在 —— 它是圆角「形」的提供方之一。
  const ringRule = css.match(
    /body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\] \[data-we-stage-frame="1"\]::after\s*\{([^}]+)\}/
  )?.[1] || '';
  assert.ok(ringRule && /border-radius:\s*var\(--we-inner-stage-radius/.test(ringRule),
    '内圆 stage-frame::after 的圆角内框环必须仍在（它给圆角的形）');
  assert.match(ringRule, /corner-shape:\s*round\b/, '主画窗内框环要与 SVG 正圆开孔同形');
  // 有牙的负对照：把旧写法（overflow hidden + border-radius）种回去，同一条判据必须判红。
  const mutated = stageRule + '\n    overflow: hidden !important;\n    border-radius: var(--we-inner-stage-radius, 14px) !important;';
  assert.ok(/(?:^|[;\s])overflow(?:-x|-y)?\s*:\s*hidden\b/.test(mutated)
    && /(?:^|[;\s])border-radius\s*:/.test(mutated),
    '负对照：旧裁剪写法必须被同一条判据判出（判据有牙）');
  // 源码级：prismux.js 的内圆 stage-frame 块里不得再出现这两条声明
  const pxSrc = readFileSync(resolve(root, 'src/styles/prismux.js'), 'utf8');
  const pxRule = pxSrc.match(
    /body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\] \[data-we-stage-frame="1"\]\s*\{([^}]+)\}/
  )?.[1] || '';
  assert.ok(!/overflow\s*:\s*hidden/.test(pxRule) && !/border-radius\s*:/.test(pxRule),
    'prismux.js 源码的内圆 stage-frame 规则不得带 overflow:hidden / border-radius（源码也别带回来）');

  // 内圆 + 右侧栏全屏：shell-cutout 全屏时不再挖主画窗洞，画窗内框环也必须一并退场，
  // 否则整页同一块玻璃里会透出被右栏盖住的旧圆角框。门控必须认宿主 frame 呈现态。
  const fsRingRe = /body\[data-we-glass-page\][^{]*\[data-we-inner-corners-beta="on"\][^{]*\[data-we-shell-cutout="1"\] \[data-rightbar-fullscreen\] \[data-we-stage-frame="1"\]::after\s*\{([^}]+)\}/;
  const fsRingRule = css.match(fsRingRe)?.[1] || '';
  assert.match(fsRingRule, /content:\s*none\s*!important/,
    '内圆 + 右栏全屏时必须隐藏主画窗内框环（整页单一玻璃，不再有旧圆角线）');
  assert.ok(!/content:\s*""/.test(fsRingRule), '全屏覆盖规则不得再把 ::after 画回来');
  assert.doesNotMatch(css.replace(/\[data-rightbar-fullscreen\]/g, ''),
    fsRingRe, '负对照：摘掉宿主全屏呈现态门控后，同一判据不得命中');
}

// dsh-better-sidebar 底部工作台（[data-dsh-bottom-panel]）并入内圆单层底部玻璃：
// ① 挖孔收窄由 shell-cutout 的 measureWeStageBottomDock 按面板顶沿计算（见 verify-client 的
//    行为判据）—— 主画窗列是 better-sidebar 中栏的外层，宿主推挤不会改变它的矩形；
// ② 工作台外框 / pane / 标签条摘掉自身底色与分隔线（不再有第二块玻璃）；
// ③ 负对照：缺内圆/单层外壳门控的选择器不得命中；旧版无这些属性 ⇒ 规则不匹配 = 正常回退。
{
  const panelRe = /body\[data-we-glass-page\]:not\(\[data-we-theme-mode="light"\]\):not\(\[data-we-theme-mode="dark"\]\)\[data-we-inner-corners-beta="on"\]\[data-we-shell-cutout="1"\] \[data-dsh-bottom-panel\]\s*\{([^}]+)\}/;
  const panelRule = css.match(panelRe)?.[1] || '';
  assert.ok(panelRule, '必须存在底部工作台外框的材质摘除规则（结构变了？）');
  assert.match(panelRule, /(?:^|[;\s])background:\s*transparent\s*!important/, '底部工作台外框底色必须透明');
  assert.match(panelRule, /border-top:\s*0\s*!important/, '底部工作台外框顶边线必须摘除');
  assert.ok(!/--dsw-alias-/.test(panelRule) && !/backdrop-filter/.test(panelRule),
    '只摘工作台自身材质（不重写宿主令牌、不新增滤镜）');
  assert.doesNotMatch('body[data-we-glass-page] [data-dsh-bottom-panel] { background: transparent !important; border-top: 0 !important; }',
    panelRe, '负对照：缺内圆/单层外壳门控的底部工作台规则不得命中');
  const paneRule = css.match(/\[data-dsh-bottom-panel\] \[data-dsh-pane\][^{]*\{([^}]+)\}/)?.[1] || '';
  assert.match(paneRule, /(?:^|[;\s])background:\s*transparent\s*!important/, '工作台 pane 底色必须透明');
  const tabBarBodies = [...css.matchAll(/\[data-dsh-bottom-panel\] \[data-dsh-pane\] > div:has\(> \[role="tablist"\]\)\s*\{([^}]+)\}/g)].map((m) => m[1]);
  assert.ok(tabBarBodies.some((b) => /border-bottom:\s*0\s*!important/.test(b)),
    '工作台标签条底线必须摘除（不再切出一条独立玻璃带）');
  // 主画窗列的构图边距（含 !important 的 margin 简写）不得指向 better-sidebar 推挤用的中栏列：
  // 带 !important 的 margin 会压掉宿主 `#root [data-dsh-center-col]` 的 margin-bottom 推挤。
  assert.ok(!/\[data-dsh-center-col\][^{]*\{[^}]*margin-bottom\s*:/s.test(css)
    && !/\[data-we-stage-frame="1"\][^{]*\[data-dsh-center-col\][^{]*\{/.test(css),
    'CSS 不得用 !important 改写 [data-dsh-center-col] 的 margin-bottom（宿主推挤必须保持原样）');
  const cutoutSrc = readFileSync(resolve(root, 'src/ui/shell-cutout.js'), 'utf8');
  assert.ok(cutoutSrc.includes('querySelector("[data-dsh-bottom-panel]")')
    && cutoutSrc.includes('panelTrimPx') && cutoutSrc.includes('stageRect.bottom - pr.top'),
    'shell-cutout 必须按 [data-dsh-bottom-panel] 面板顶沿计算挖孔收窄（否则透明后面板露出的仍是无玻璃壁纸）');
  assert.ok(cutoutSrc.includes('transitionTargetHasAttr(target, "data-dsh-bottom-panel")')
    && cutoutSrc.includes('transitionTargetHasAttr(target, "data-dsh-center-col")')
    && cutoutSrc.includes('prop === "margin-bottom"'),
    '过渡逐帧跟踪必须覆盖底部工作台的 transform 与中栏 margin-bottom（否则开合动画中玻璃滞后闪现）');
}

// 内圆 + 主题基底（data-we-theme-base）：设置对话框也要有和左侧栏一致的基底纹路
// （左栏的纹路来自 [data-we-shell-backdrop="1"]::before 的 var(--we-base-overlay-bg)）。
// 判据：设置 dialog 的 glass ::before 的 background-image 必须把 overlay-bg 叠在釉光之上（含暗档）。
{
  const themeDialog = css.match(
    /body\[data-we-theme-base\]\[data-we-glass-window\] \[role="dialog"\]:has\(\[data-slot="settings\.section"\]\):where\(\[data-we-surface-runtime="settings-window"\]\)::before\s*\{([^}]+)\}/
  )?.[1] || '';
  assert.ok(themeDialog, '主题基底不得覆盖设置 dialog ::before（内圆 + 主题基底）');
  assert.match(themeDialog, /background-image:\s*var\(--we-base-overlay-bg,\s*none\),\s*linear-gradient\(/,
    '设置 dialog ::before 的 background-image 必须把 --we-base-overlay-bg 叠在釉光上（缺 overlay 会没纹路）');
  assert.match(themeDialog, /background-size:\s*var\(--we-base-overlay-size/, 'overlay 的 background-size 要跟 var');
  assert.match(themeDialog, /background-repeat:\s*var\(--we-base-overlay-repeat/, 'overlay 的 background-repeat 要跟 var');
  const darkThemeDialog = css.match(
    /body\[data-ds-dark-theme\]\[data-we-theme-base\]\[data-we-glass-window\] \[role="dialog"\]:has\(\[data-slot="settings\.section"\]\):where\(\[data-we-surface-runtime="settings-window"\]\)::before\s*\{([^}]+)\}/
  )?.[1] || '';
  assert.match(darkThemeDialog, /background-image:\s*var\(--we-base-overlay-bg,\s*none\),\s*linear-gradient\(/,
    '暗档也要把 overlay-bg 叠上');
  // 负对照：没有 theme-base 门（只有 dialog）时不得被这条规则命中。
  const nakedDialog = 'body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])::before { background-image: linear-gradient(180deg, red, blue); }';
  assert.doesNotMatch(nakedDialog, /var\(--we-base-overlay-bg/,
    '负对照：未启用主题基底（没有 data-we-theme-base）时不该有 overlay 纹路');
}

console.log('PASS | 真实构建无侧栏祖先围栏，解析器遵守策略、保留、可见性与安全回退；行状态机让路态与连续 404 语义成立');
