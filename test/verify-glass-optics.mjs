import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DEFAULTS, KINDS, sanitizeFromSchema, RESET_MODULES, RESET_TABS, PROFILE_PRESET_KEYS } from '../lib/settings-schema.js';
import { glassOpticsSelector, glassOpticsTargets, glassGlareGeometry } from '../packages/glass/src/glass-optics.js';
import { renderGlassOpticsControls } from '../packages/glass/src/glass-panel.js';

assert.equal(DEFAULTS.glassOptics, false);
for (const value of [undefined, false, 'true', 1, null]) {
  assert.equal(sanitizeFromSchema({ glassOptics: value }).glassOptics, false);
}
assert.equal(sanitizeFromSchema({ glassOptics: true }).glassOptics, true);
assert.ok(RESET_MODULES.beta.includes('glassOptics'));
assert.ok(PROFILE_PRESET_KEYS.includes('glassOptics'));
const surfaceIds = Object.keys(glassOpticsTargets);
const allDisabled = Object.fromEntries(surfaceIds.map(id => [id, false]));
assert.deepEqual(surfaceIds, KINDS.glassOpticsSurfaces.ids);
assert.deepEqual(DEFAULTS.glassOpticsSurfaces, {});
assert.equal(glassOpticsSelector(allDisabled), '');
for (const side of ['host', 'client']) {
  assert.deepEqual(sanitizeFromSchema({ glassOptics: true }, side).glassOpticsSurfaces, {});
  assert.deepEqual(sanitizeFromSchema({ glassOpticsSurfaces: {
    composer: false, inlineCode: true, table: 'false', unknown: false,
  } }, side).glassOpticsSurfaces, { composer: false });
}
assert.ok(RESET_MODULES.beta.includes('glassOpticsSurfaces'));
assert.ok(PROFILE_PRESET_KEYS.includes('glassOpticsSurfaces'));

// #479②：追光形状 / 大小 / 亮度。默认值必须等于"接线前"的横向椭圆 @100% 亮度。
assert.equal(DEFAULTS.glassGlareShape, 'wide');
assert.equal(DEFAULTS.glassGlareScale, 100);
assert.equal(DEFAULTS.glassGlareBrightness, 100);
assert.deepEqual(KINDS.glassGlareShape.values, ['wide', 'circle', 'tall']);
assert.deepEqual([KINDS.glassGlareScale.min, KINDS.glassGlareScale.max], [40, 200]);
assert.deepEqual([KINDS.glassGlareBrightness.min, KINDS.glassGlareBrightness.max], [0, 100]);
for (const key of ['glassGlareShape', 'glassGlareScale', 'glassGlareBrightness']) {
  assert.ok(RESET_MODULES.beta.includes(key), key + ' 必须进新 Beta 模块重置');
  assert.ok(RESET_TABS.appearance.includes(key), key + ' 必须进外观页签重置');
  assert.ok(PROFILE_PRESET_KEYS.includes(key), key + ' 必须进整机预设');
}
assert.equal(sanitizeFromSchema({ glassGlareShape: 'circle' }).glassGlareShape, 'circle');
assert.equal(sanitizeFromSchema({ glassGlareShape: 'diagonal' }).glassGlareShape, 'wide');
// 越界值按本仓既有口径**回落默认**（clampNum 不是夹取），滑块本身受 min/max 约束。
assert.equal(sanitizeFromSchema({ glassGlareScale: 150 }).glassGlareScale, 150);
assert.equal(sanitizeFromSchema({ glassGlareScale: 999 }).glassGlareScale, 100);
assert.equal(sanitizeFromSchema({ glassGlareBrightness: 0 }).glassGlareBrightness, 0);
assert.equal(sanitizeFromSchema({ glassGlareBrightness: -5 }).glassGlareBrightness, 100);

// 几何：wide 必须逐像素等于接线前的基准；circle / tall 只换基准半径。
const wide = glassGlareGeometry('wide', 100, 100);
assert.deepEqual(wide.panel, [280, 150]);
assert.deepEqual(wide.compact, [180, 65]);
assert.equal(wide.alpha, '0.160');
assert.equal(wide.compactAlpha, '0.230');
assert.equal(wide.enabled, true);
assert.deepEqual(glassGlareGeometry('circle', 100, 100).panel, [190, 190]);
assert.deepEqual(glassGlareGeometry('tall', 100, 100).panel, [140, 240]);
assert.deepEqual(glassGlareGeometry('wide', 50, 100).panel, [140, 75]);
assert.equal(glassGlareGeometry('wide', 100, 0).enabled, false);
assert.equal(glassGlareGeometry('wide', 100, 0).alpha, '0.000');
assert.deepEqual(glassGlareGeometry('bogus', 999, 999).panel, [560, 300], '未知形状回退 wide、刻度夹取');

// 三个新控件由玻璃注册包装器注入 GPU 档位后，在新 Beta 的玻璃分支里渲染。
const appearance = readFileSync(new URL('../packages/glass/src/glass-panel.js', import.meta.url), 'utf8');
for (const key of ['beta-glare-shape', 'beta-glare-scale', 'beta-glare-brightness']) {
  assert.ok(appearance.includes(key), '设置页缺控件：' + key);
}
for (const handler of ['onGlassGlareShape', 'onGlassGlareScale', 'onGlassGlareBrightness']) {
  assert.ok(appearance.includes(handler), '设置页缺处理器接线：' + handler);
}

// The actual menu keeps explicit labels and reports the chosen area on click.
Object.assign(globalThis, {
  React: { createElement: (tag, props, ...children) => ({ tag, props, children }) },
  glassOpticsTargets,
  weT: value => value,
  switchRow: (label, checked, change, { key }) => ({ label, checked, change, key }),
});
let pickedArea;
const menu = renderGlassOpticsControls({
  sel: { glassOpticsSurfaces: { composer: false } },
  onGlassOpticsSurface: (id, checked) => { pickedArea = [id, checked]; },
});
assert.equal(menu.tag, 'details');
assert.equal(menu.props.open, undefined);
assert.equal(menu.children[0].tag, 'summary');
const switches = menu.children.slice(2);
assert.deepEqual(switches.map(row => row.key), surfaceIds.map(id => 'glass-optics-' + id));
assert.ok(switches.every(row => row.label?.endsWith('折射')));
const composer = switches.find(row => row.key === 'glass-optics-composer');
assert.equal(composer.label, '输入框折射');
assert.equal(composer.checked, false);
assert.equal(switches.find(row => row.key === 'glass-optics-inlineCode').checked, true);
composer.change(true);
assert.deepEqual(pickedArea, ['composer', true]);

// Exercise actual lifecycle code: disabled settings must allocate no timers,
// and disabling/skin yielding before a pending mount must cancel that mount.
const source = readFileSync(new URL('../packages/glass/src/glass-optics.js', import.meta.url), 'utf8');
const tail = source.slice(source.indexOf('let glassOpticsTimer')).replace(/export \{[^}]+\};/, '');
const tasks = new Map(), attrs = new Set(['data-we-glass-page']);
const local = new Map();
let serial = 0, installs = 0, releases = 0, yielding = false;
let mountedSelector, mountedLight;
let gpu = { renderer: '', software: false };
const ctx = vm.createContext({
  selection: { glassOptics: false }, glassRowDisabled: false,
  skinYieldActive: () => yielding,
  probeGlassRenderer: () => gpu,
  detectSoftwareRender: () => false,
  document: { body: { hasAttribute: key => attrs.has(key) } },
  window: {
    setTimeout: fn => { tasks.set(++serial, fn); return serial; },
    clearTimeout: id => tasks.delete(id),
    localStorage: { getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) },
  },
  glassOpticsSelector, glassGlareGeometry,
  installGlassOptics: (selector, light) => {
    installs++; mountedSelector = selector; mountedLight = light;
    return {
      dispose: () => releases++,
      updateSelector: next => { mountedSelector = next; },
      updateLight: next => { mountedLight = next; },
    };
  },
  reportGlassOptics: () => { throw new Error('Unexpected mount error'); },
});
vm.runInContext(tail, ctx);
const sync = () => vm.runInContext('syncGlassOptics()', ctx);
const flush = () => { for (const [id, fn] of [...tasks]) { tasks.delete(id); fn(); } };
const gpuMode = () => vm.runInContext('glassOpticsGpuMode()', ctx);
for (const renderer of [
  'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11)',
  'Mesa Intel(R) HD Graphics 4000 (IVB GT2)', 'Intel(R) UHD Graphics 770', 'Intel(R) Iris(R) Xe Graphics',
  'Intel(R) Arc(TM) A380 Graphics', 'Apple M1',
  'ANGLE (NVIDIA, GeForce GTX 960M Direct3D11)',
  'NVIDIA GeForce GTX 1050 Ti/PCIe/SSE2', 'ANGLE (NVIDIA, GeForce GTX 1060 6GB Direct3D11)',
  'GeForce GTX 1630', 'GeForce MX450',
  'AMD Radeon (TM) RX 580 Series (radeonsi, polaris10)', 'AMD Radeon RX 6400', 'AMD Radeon 680M',
]) {
  gpu = { renderer, software: false };
  assert.equal(gpuMode(), 'limited', renderer);
  ctx.selection.glassOptics = true;
  sync(); assert.equal(tasks.size, 0, renderer);
}
vm.runInContext('setGlassOpticsLocalOptIn(true)', ctx);
sync(); assert.equal(tasks.size, 1, 'Manual opt-in allows an identified lower-tier GPU');
vm.runInContext('disposeGlassOptics(); glassOpticsLocalOptIn = undefined', ctx);
sync(); assert.equal(tasks.size, 1, 'The device opt-in is read back from local storage');
vm.runInContext('setGlassOpticsLocalOptIn(false)', ctx);
sync(); assert.equal(tasks.size, 0, 'Manual opt-out cancels a pending mount');
for (const renderer of [
  'ANGLE (Intel, Intel(R) Arc(TM) B580 Graphics Direct3D11)',
  'Intel(R) Arc(TM) 140V GPU', 'AMD Radeon 780M Graphics', 'Apple M2 Pro',
  'GeForce GTX 1650', 'GeForce GTX 1660 Ti', 'GeForce RTX 4060', 'Radeon RX 6600', 'ANGLE', '',
]) {
  gpu = { renderer, software: false };
  assert.equal(gpuMode(), 'standard', renderer);
}
gpu = { renderer: 'SwiftShader', software: true };
assert.equal(gpuMode(), 'software');
sync(); assert.equal(tasks.size, 0);
gpu = { renderer: 'Intel(R) Arc(TM) B580 Graphics', software: false };
ctx.selection.glassOptics = false;
sync(); assert.equal(tasks.size, 0);
ctx.selection.glassOptics = true;
sync(); sync(); assert.equal(tasks.size, 1);
yielding = true; flush(); assert.equal(installs, 0);
yielding = false; sync(); flush(); assert.equal(installs, 1);
assert.deepEqual(mountedLight.panel, [280, 150], '默认追光几何必须传进运行时');
ctx.selection.glassGlareShape = 'circle';
ctx.selection.glassGlareScale = 50;
sync(); assert.deepEqual(mountedLight.panel, [95, 95], '改形状 / 大小后运行时立即拿到新几何');
ctx.selection.glassGlareBrightness = 0;
sync(); assert.equal(mountedLight.enabled, false, '亮度 0 必须关闭追光');
delete ctx.selection.glassGlareShape; delete ctx.selection.glassGlareScale; delete ctx.selection.glassGlareBrightness;
sync(); flush(); assert.equal(installs, 1);
attrs.add('data-we-glass-fallback'); sync(); assert.equal(releases, 1);
attrs.delete('data-we-glass-fallback'); sync();
ctx.selection.glassOptics = false; sync(); flush(); assert.equal(installs, 1);
ctx.selection.glassOptics = true; sync(); flush();
ctx.glassRowDisabled = true; sync(); assert.equal(releases, 2);
ctx.glassRowDisabled = false;
ctx.selection.glassOpticsSurfaces = allDisabled;
sync(); assert.equal(tasks.size, 0, 'All areas off avoids starting the runtime');
ctx.selection.glassOpticsSurfaces = { composer: false };
sync(); flush();
assert.ok(!mountedSelector.includes(glassOpticsTargets.composer));
assert.ok(mountedSelector.includes(glassOpticsTargets.inlineCode));
ctx.selection.glassOpticsSurfaces = {};
sync(); flush();
assert.equal(installs, 3, 'Changing a surface keeps the running runtime');
assert.ok(mountedSelector.includes(glassOpticsTargets.composer));
ctx.selection.glassOpticsSurfaces = allDisabled;
sync(); assert.equal(releases, 3, 'Turning off the final area shuts down the runtime');
// #479①：设置窗只保留固定边缘高光，不跟指针画动态光圈。
// 判据钉的是"哪块面被排除"与"排除发生在写坐标那一步"——只断言常量存在抓不到回归。
assert.ok(source.includes('[data-we-surface-runtime="settings-window"]'), '设置窗锚点必须在光学目标表里');
assert.match(source, /seat\.noLight = el\.matches\(opticsStaticHighlightTargets\) \|\| Boolean\(el\.closest\?\.\(opticsStaticHighlightTargets\)\)/,
  '设置窗自身与其内部的 picker 都必须进入静态高光档');
assert.match(source, /if \(lightEnabled && point && !seat\.noLight && /, '写追光坐标的循环必须跳过静态高光面，并受亮度开关约束');
assert.match(source, /if \(!lightEnabled\) return;/, '亮度 0 时 pointermove 必须早退（停止坐标更新）');
assert.ok(!/if \(point && \(lightsDirty/.test(source), '负对照：去掉 !seat.noLight 后同一判据必须能抓到');

// #589 后续：设置 dialog 的主题基底是多层背景；光学层重写 background-image（前面再插一层追光）时，
// 必须同时保存并重放 background-size / background-repeat，否则追光会吃掉第一层的 size/repeat，
// 让后续纹路整体错位。追加的每层也必须有对应的前置 auto / no-repeat；compact 档多垫一层渐变。
assert.match(source, /backgroundSize:\s*decoration\.backgroundSize \|\| 'auto'/, '采样必须保存原 background-size');
assert.match(source, /backgroundRepeat:\s*decoration\.backgroundRepeat \|\| 'repeat'/, '采样必须保存原 background-repeat');
assert.match(source, /seat\.vars\.setProperty\('--we-optics-bg-size', material\.backgroundSize\)/,
  '采样到的 background-size 必须写入光学规则变量');
assert.match(source, /seat\.vars\.setProperty\('--we-optics-bg-repeat', material\.backgroundRepeat\)/,
  '采样到的 background-repeat 必须写入光学规则变量');
assert.match(source, /background-size:auto,var\(--we-optics-bg-size,auto\)!important;/,
  '常规/局部伪元素档：追光前置 1 个 auto，随后逐层跟随原尺寸');
assert.match(source, /background-repeat:no-repeat,var\(--we-optics-bg-repeat,repeat\)!important;/,
  '常规/局部伪元素档：追光前置 1 个 no-repeat，随后逐层跟随原重复');
assert.match(source, /background-size:auto,auto,var\(--we-optics-bg-size,auto\)!important;/,
  'compact 档多垫一层渐变，必须前置 2 个 auto 后再跟原尺寸');
assert.match(source, /background-repeat:no-repeat,no-repeat,var\(--we-optics-bg-repeat,repeat\)!important;/,
  'compact 档多垫一层渐变，必须前置 2 个 no-repeat 后再跟原重复');

// #641：bubble 光学目标必须同时带稳定属性锚点 [data-message-bubble]（新宿主 <hash>_bubble 类名）与旧哈希锚点，
// 且每个分支都保留 role="tooltip" 豁免（Tooltip 类名为 GmDIwq_bubble，也是 bubble 模块键）。
{
  const b = glassOpticsTargets.bubble;
  assert.ok(b.includes('[data-message-bubble]:not([role="tooltip"])'), 'bubble 光学目标缺 [data-message-bubble] 带豁免分支');
  assert.ok(b.includes('[class*="_bubble_"]:not([role="tooltip"])'), 'bubble 光学目标缺旧哈希锚点兼容分支');
  assert.ok(!b.includes('[class*="_bubble"]'), 'bubble 光学目标不得用裸 _bubble 锚点（会误中 _bubbleWidth wrapper）');
  assert.ok(!glassOpticsTargets.bubble.includes('[data-message-bubble],') && b.includes('body[data-we-glass-chat]'),
    'bubble 目标双分支都必须带完整门控前缀（防出现裸 [data-message-bubble] 脱离对话流/门控）');
  // DSH 0.4.1-alpha.2：fit 气泡外层仍是整列宽度，光学滤镜必须挂到被右移并裁切的内层 .lines；
  // 外层的两个兼容分支都要排除 _fitted，否则整列会再次被画成玻璃。
  assert.ok(b.includes('[data-message-bubble][class*="_fitted"] > [class*="_lines"]'),
    'bubble 光学目标缺 fit 气泡内层 .lines 分支（0.4.1-alpha.2 的位移表面会没被滤镜覆盖）');
  assert.ok(b.includes('[data-message-bubble]:not([role="tooltip"]):not([class*="_fitted"])'),
    'bubble 光学目标的新锚点分支必须排除 _fitted（否则外层整列宽度仍被折射）');
  assert.ok(b.includes('[class*="_bubble_"]:not([role="tooltip"]):not([class*="_fitted"])'),
    'bubble 光学目标的旧哈希分支也必须排除 _fitted');
  assert.equal(glassOpticsSelector({ ...allDisabled, bubble: true }), b, '只开 bubble 时光学选择器应等于 bubble 目标');
}

console.log('PASS | glass optics: opt-in schema, per-area selectors, GPU gate, reset/preset ownership, mount cancellation, disposal and multi-background layer alignment');
