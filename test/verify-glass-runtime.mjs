import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cssBodyOf } from './tools/src-scope.mjs';
// 剥 CSS 注释走共享实现（此前这里是一行朴素正则 —— 模块布局守卫规则 ⑦ 的针眼）。
import { stripCssComments } from './tools/css-text.mjs';
import { braceBody } from './tools/assert-harness.mjs';

const root = resolve('.');
const bundle = readFileSync(resolve(root, 'lib/client.js'), 'utf8');
const glassBundle = readFileSync(new URL('../packages/glass/lib/client.glass.js', import.meta.url), 'utf8');
const css = stripCssComments(cssBodyOf(bundle + glassBundle));
const left = css.match(/body\[data-we-glass-page\]\[data-we-left-sidebar\] div:has\(> \[data-slot="sidebar"\]\)[^{]*\{([^}]+)\}/)?.[1] || '';
assert.ok(left, '必须读取真实构建的左栏绘制规则');
assert.ok(!/(?:^|[;\s])z-index:\s*0\b/.test(left), '左栏不得为负层载体新增 z-index:0 围栏');
assert.ok(!/(?:^|[;\s])position:\s*relative\b/.test(left), '不得改变宿主 absolute 包含块');
assert.ok(!/(?:^|[;\s])backdrop-filter:\s*(?!none)[^;]+/.test(left), '共享内容祖先不得承载模糊');
const path = resolve(root, 'packages/glass/src/glass-surfaces.js');
assert.ok(existsSync(path), '统一表面解析器必须存在，不能仅删除旧围栏');
const { weResolveSurface } = await import(new URL('../packages/glass/src/glass-surfaces.js', import.meta.url));
const { weRightSidebarBlurYields } = await import(new URL('../packages/glass/src/glass-layer.js', import.meta.url));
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
assert.match(schemaSrc, /\bliveGlassBlurYield: \{ kind: 'boolFalse' \},/, '#532 S2-1：新开关必须走 boolFalse 消毒档');
assert.match(toggleSrc, /function onLiveGlassBlurYield\(e\) \{ setSetting\("liveGlassBlurYield", e\.target\.checked === true\); emit\(\); \}/,
  '#532 S2-1：播放与节能的开关必须把勾选写进 liveGlassBlurYield 并触发 emit');

// 精确浮点残差与四边边界由真实几何函数验证，浏览器腿另验布局量化及分数 DPR。
const surfacesSrc = readFileSync(path, 'utf8');
const geometryBody = braceBody(surfacesSrc, 'weSurfaceGeometry');
assert.ok(geometryBody, '必须读取真实几何函数');
const geometry = (body) => new Function('target', 'id', 'owned', body);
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

const probeBody = braceBody(glassSource, 'probeGlassRowState');
assert.ok(probeBody, '必须读取真实探测函数');
function probeHarness(responses) {
  const applied = [];
  const doc = { visibilityState: 'visible', querySelector: () => null };
  const fetchImpl = async () => {
    const spec = responses.shift();
    if (spec === 'throw') throw new Error('network');
    return { status: spec, json: async () => ({ enabled: true }) };
  };
  const factory = new Function('document', 'fetch', 'AbortSignal', 'apiUrl', 'applyGlassRowState',
    'pruneGlassSurfaces', 'syncGlassSurfaces', 'nudgePendingRightPanel', 'selection',
    'let glassRowProbeBusy = false, glassRowDisabled = false, glassRowMisses = 0;'
    + 'async function probeGlassRowState(){' + probeBody + '}'
    + 'return { probe: probeGlassRowState, misses: () => glassRowMisses };');
  const h = factory(doc, fetchImpl, { timeout: () => ({}) }, (p) => p,
    (d) => { if (d) applied.push(d); }, () => {}, () => {}, () => {}, {});
  return { h, applied };
}
{
  const { h, applied } = probeHarness([404, 500, 404, 404]);
  await h.probe(); assert.equal(h.misses(), 1);
  await h.probe(); assert.equal(h.misses(), 0, '#312②：5xx 必须打断连续 404');
  await h.probe(); assert.equal(h.misses(), 1);
  assert.deepEqual(applied, [], '#312②：404→5xx→404 不得判停用');
  await h.probe(); assert.equal(h.misses(), 2);
  assert.deepEqual(applied, [true], '连续两轮 404 才判停用');
}
{
  const { h, applied } = probeHarness([404, 'throw', 404]);
  await h.probe(); await h.probe(); await h.probe();
  assert.equal(h.misses(), 1); assert.deepEqual(applied, [], '网络错误同样打断连续 404');
}
{
  const { h, applied } = probeHarness([404, 200, 404]);
  await h.probe(); await h.probe(); await h.probe();
  assert.equal(h.misses(), 1); assert.deepEqual(applied, [], '200 重置连续计数');
}

console.log('PASS | 真实构建无侧栏祖先围栏，解析器遵守策略、保留、可见性与安全回退；行状态机让路态与连续 404 语义成立');
