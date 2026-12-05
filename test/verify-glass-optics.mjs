import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DEFAULTS, KINDS, sanitizeFromSchema, RESET_MODULES, PROFILE_PRESET_KEYS } from '../lib/settings-schema.js';
import { glassOpticsSelector, glassOpticsTargets } from '../packages/glass/src/glass-optics.js';
import { renderGlassOpticsControls } from '../packages/glass/src/glass-panel.js';

assert.equal(DEFAULTS.glassOptics, false);
for (const value of [undefined, false, 'true', 1, null]) {
  assert.equal(sanitizeFromSchema({ glassOptics: value }).glassOptics, false);
}
assert.equal(sanitizeFromSchema({ glassOptics: true }).glassOptics, true);
assert.ok(RESET_MODULES.glass.includes('glassOptics'));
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
assert.ok(RESET_MODULES.glass.includes('glassOpticsSurfaces'));
assert.ok(PROFILE_PRESET_KEYS.includes('glassOpticsSurfaces'));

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
composer.change({ target: { checked: true } });
assert.deepEqual(pickedArea, ['composer', true]);

// Exercise actual lifecycle code: disabled settings must allocate no timers,
// and disabling/skin yielding before a pending mount must cancel that mount.
const source = readFileSync(new URL('../packages/glass/src/glass-optics.js', import.meta.url), 'utf8');
const tail = source.slice(source.indexOf('let glassOpticsTimer')).replace(/export \{[^}]+\};/, '');
const tasks = new Map(), attrs = new Set(['data-we-glass-page']);
const local = new Map();
let serial = 0, installs = 0, releases = 0, yielding = false;
let mountedSelector;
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
  glassOpticsSelector,
  installGlassOptics: selector => {
    installs++; mountedSelector = selector;
    return { dispose: () => releases++, updateSelector: next => { mountedSelector = next; } };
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
assert.match(source, /if \(point && !seat\.noLight && /, '写追光坐标的循环必须跳过静态高光面');
assert.ok(!/if \(point && \(lightsDirty/.test(source), '负对照：去掉 !seat.noLight 后同一判据必须能抓到');

console.log('PASS | glass optics: opt-in schema, per-area selectors, GPU gate, reset/preset ownership, mount cancellation and disposal');
