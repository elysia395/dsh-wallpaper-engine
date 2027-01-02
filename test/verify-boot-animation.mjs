/**
 * 鲸跃开机动画的行为契约。用真实设置消毒器和子包构建产物，
 * 让设置页与侧边栏共用同一份宿主状态，模拟异步启动与停用。
 */
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { setImmediate as flush } from 'node:timers/promises';
import { applyImpl } from '../packages/boot-animation/lib/index.js';
import { DEPS } from '../packages/boot-animation/lib/routes/boot-animation.js';
import {
  DEFAULTS, KINDS, PROFILE_PRESET_KEYS, RESET_MODULES, RESET_TABS, sanitizeFromSchema, serializeSettings, settingsNamespaceOf,
} from '../lib/settings-schema.js';

const styles = ['ink', 'terminal', 'sunset', 'orbit'];
const { Event, EventTarget, CustomEvent } = globalThis;
assert.equal(DEFAULTS.bootAnimationEnabled, false, '默认关闭：开机动画必须显式 opt-in');
assert.equal(DEFAULTS.bootAnimationStyle, styles[0]);
assert.deepEqual(KINDS.bootAnimationStyle.values, styles);
for (const key of ['bootAnimationEnabled', 'bootAnimationStyle']) {
  assert.equal(settingsNamespaceOf(key), 'appearance');
  assert.ok(RESET_TABS.extensions.includes(key), '拓展页签重置必须覆盖 ' + key);
  assert.ok(RESET_MODULES.bootAnimation.includes(key), '开机动画模块重置必须覆盖 ' + key);
  assert.ok(!PROFILE_PRESET_KEYS.includes(key), '导入外观预设不能改写启动偏好');
}
for (const side of ['host', 'client']) {
  const invalid = sanitizeFromSchema({ bootAnimationEnabled: 'false', bootAnimationStyle: '../other' }, side);
  assert.equal(invalid.bootAnimationEnabled, false, '非法布尔回落默认关闭');
  assert.equal(sanitizeFromSchema({}, side).bootAnimationEnabled, false, '旧存档缺少新键时默认关闭');
  assert.equal(sanitizeFromSchema(serializeSettings({ bootAnimationEnabled: false }), side).bootAnimationEnabled, false);
  assert.equal(invalid.bootAnimationStyle, styles[0]);
  for (const style of styles) {
    const saved = serializeSettings({ bootAnimationEnabled: true, bootAnimationStyle: style });
    const loaded = sanitizeFromSchema(saved, side);
    assert.equal(loaded.bootAnimationEnabled, true);
    assert.equal(loaded.bootAnimationStyle, style);
  }
}

// 打包与停行契约。浏览器端不在主入口里拉资源，停用时整组路由一起撤销。
const routes = new Map();
const webServer = {
  register(route) {
    assert.equal(routes.has(route.path), false);
    routes.set(route.path, route);
    return () => routes.delete(route.path);
  },
};
const deps = { base: '/we', http: { sendJson(res, status, body) { res.statusCode = status; res.end(body); } } };
assert.deepEqual(DEPS, ['disposers', ...Object.keys(deps)]);
const dispose = applyImpl({ webServer }, {}, deps);
async function request(path, method = 'GET') {
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(data) { this.data = data; } };
  await routes.get('/we/' + path).handler({ method }, res);
  return res;
}
assert.equal((await request('boot-animation-row-state')).data.enabled, true);
assert.equal((await request('boot-animation-row-state', 'POST')).statusCode, 405);
for (const file of ['previews.webp', 'breach-atlas.webp']) {
  const path = 'boot-animation/' + file;
  const { statusCode, headers, data } = await request(path);
  assert.equal(statusCode, 200);
  assert.equal(headers['Content-Type'], 'image/webp');
  assert.equal(headers['Content-Length'], data.length);
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  assert.ok(data.length <= (file === 'previews.webp' ? 24 : 200) * 1024, '四张预览合计不超过 24 KiB，图集不超过 200 KiB');
  const head = await request(path, 'HEAD');
  assert.equal(head.statusCode, 200);
  assert.deepEqual(head.headers, headers);
  assert.equal(head.data, undefined);
  assert.equal((await request(path, 'POST')).statusCode, 405);
}
dispose();
dispose();
assert.equal(routes.size, 0);
let registrations = 0;
assert.throws(() => applyImpl({ webServer: {
  register(route) {
    if (++registrations === 2) throw new Error('模拟路由冲突');
    return webServer.register(route);
  },
} }, {}, deps), /模拟路由冲突/);
assert.equal(routes.size, 0);

// 在真实产物上验证启动时序、双入口写入和资源清理，不依赖 GPU 或网络。
const bundle = readFileSync(new URL('../packages/boot-animation/lib/client.boot-animation.js', import.meta.url), 'utf8');
function fixture({ enabled = true, reduced = false, source = bundle } = {}) {
  let descriptor, hooks, factory, poll, requests = 0, paints = 0;
  const selection = { bootAnimationEnabled: enabled, bootAnimationStyle: 'ink', hostLoaded: false };
  const pending = [];
  const effects = [];
  const surface = [];
  const frames = new Set();
  const timers = new Set();
  const window = new EventTarget();
  const document = new EventTarget();
  window.top = window;
  window.matchMedia = () => ({ matches: reduced });
  window.innerWidth = 1280;
  window.innerHeight = 720;
  document.body = { appendChild(node) { surface.push(node); } };
  document.activeElement = null;
  document.createElement = (tag) => {
    assert.equal(tag, 'canvas');
    const canvas = Object.assign(new EventTarget(), {
      style: {}, dataset: {}, setAttribute() {},
      remove() { surface.splice(surface.indexOf(this), 1); },
      focus() { document.activeElement = this; },
    });
    const ctx = new Proxy({
      canvas, measureText: () => ({ width: 90 }),
      // 每帧只向主画布铺一次整张背景，粒子和倒影绘制不计入帧数。
      drawImage(src, x, y) {
        if (surface.includes(canvas) && src.width === canvas.width && src.height === canvas.height
          && x === 0 && y === 0) paints++;
      },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
      getImageData: (x, y, w, h) => ctx.createImageData(w, h),
      createLinearGradient: () => ctx, createRadialGradient: () => ctx,
    }, { get: (obj, key) => obj[key] ?? (() => {}) });
    canvas.getContext = () => ctx;
    return canvas;
  };
  class Image {
    naturalWidth = 2304;
    naturalHeight = 1296;
    decode() {
      requests++;
      return new Promise((resolve, reject) => { pending.push({ url: this.src, resolve, reject }); });
    }
    removeAttribute() {}
  }
  const host = {
    selection, weT: (key) => key, apiUrl: (path) => '/mount' + path,
    switchRow: (label, checked, onChange, options) => ({ type: 'switch', props: { label, checked, onChange, hint: options && options.hint } }),
    React: {
      createElement: (type, props, ...children) => typeof type === 'function'
        ? type(props) : { type, props: props || {}, children: children.flat() },
      useEffect: (mount) => effects.push(mount()),
    },
    registerExtensionModule(id, d, owner) {
      assert.equal(id, 'boot-animation');
      assert.equal(owner, 'dsh-plugin-wallpaper-engine-boot-animation', '登记必须带来源 owner：DSH 重开行会再次求值同一份 bundle');
      descriptor = d;
    },
    registerLayerHooks(id, h, owner) {
      assert.equal(id, 'boot-animation');
      assert.equal(owner, 'dsh-plugin-wallpaper-engine-boot-animation', '层钩子登记同样要带来源 owner');
      hooks = h;
    },
    startRowPolling(path, fn) {
      assert.equal(path, '/boot-animation-row-state');
      assert.equal(poll, undefined, '两个入口与播放层共用一个行探测器');
      poll = fn;
      return () => { poll = undefined; };
    },
  };
  window.__ModuleLoader__ = { load(module) { factory = module.factory; } };
  vm.runInNewContext(source, {
    window, document, Image, Path2D: class {}, CustomEvent, performance,
    requestAnimationFrame: (fn) => { frames.add(fn); return fn; },
    cancelAnimationFrame: (fn) => frames.delete(fn),
    setTimeout: (fn) => { timers.add(fn); return fn; },
    clearTimeout: (fn) => timers.delete(fn),
  });
  factory(Object.assign(() => host, { asset: (ref) => '/native/' + ref }));
  assert.equal(descriptor.order, 1.5, '扩展模块顺序须在头像(1)之后、点击拖尾(2)之前');
  assert.equal(descriptor.resetGroup, 'bootAnimation', '扩展模块重置分组');
  assert.equal(requests, 0);
  assert.equal(poll, undefined, '包求值阶段不得启动常驻行探测；首次挂载卡片或播放时才探测');
  const render = (where) => {
    const elements = [];
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      elements.push(node);
      for (const child of node.children || []) visit(child);
    }
    visit(descriptor.render({
      sel: selection, surface: where, setSetting: (key, value) => { selection[key] = value; },
    }));
    return (type) => elements.filter((node) => node.type === type);
  };
  function checkClean(expectPolling = false) {
    for (const off of effects.splice(0)) off?.();
    assert.equal(frames.size + timers.size + surface.length, 0, '帧、兜底计时和遮罩必须随停用撤销');
    for (const event of ['keydown', 'pointerdown', 'pagehide', 'resize']) {
      assert.equal(getEventListeners(window, event).length, 0, '退出后仍监听 ' + event);
    }
    assert.equal(getEventListeners(document, 'visibilitychange').length, 0);
    if (expectPolling) assert.equal(typeof poll, 'function', '存在观察者时应保留行探测');
    else assert.equal(poll, undefined, '没有观察者时行探测器必须停止');
  }
  return { selection, hooks, descriptor, surface, pending, window, document, timers, frames, render, checkClean,
    row: (enabled) => { assert.equal(typeof poll, 'function', '必须先挂载卡片或开始播放才会探测行状态'); poll(enabled); },
    polling: () => typeof poll === 'function', requests: () => requests, paints: () => paints };
}

for (const options of [{ enabled: false }, { reduced: true }, { hidden: true }, { active: true }, { embedded: true }]) {
  const f = fixture(options);
  f.window.navigator = { userActivation: { hasBeenActive: !!options.active } };
  f.document.hidden = !!options.hidden;
  if (options.embedded) f.window.top = {};
  f.selection.hostLoaded = true;
  f.hooks.sync();
  f.window.navigator.userActivation.hasBeenActive = false;
  f.window.top = f.window;
  f.document.hidden = false;
  f.selection.bootAnimationEnabled = true;
  f.hooks.sync();
  assert.equal(f.requests(), 0, '跳过启动后不加载图集，回到前台或打开开关也不补播');
  assert.equal(f.polling(), false, '未进入播放且卡片未挂载时不应探测行状态');
  f.checkClean();
}
{
  const f = fixture();
  f.selection.hostLoaded = true;
  f.hooks.sync();
  assert.equal(f.polling(), true, '播放开始后应按需启动行探测');
  f.window.dispatchEvent(new Event('pointerdown'));
  assert.equal(f.polling(), false, '播放被指针操作终止后应停止行探测');
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface.length, 0, '解码期间用户已开始操作，不再遮挡页面');
  f.checkClean();
}
{
  const f = fixture();
  f.render('settings')('button')[0].props.onClick();
  const [timeout] = f.timers;
  timeout();
  f.pending.shift().resolve();
  await flush();
  assert.ok(f.render('sidebar')('div').some((el) => el.props.role === 'status'), '预览超时需提示并可重试');
  f.render('sidebar')('button')[0].props.onClick();
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface.length, 1);
  assert.ok(!f.render('settings')('div').some((el) => el.props.role === 'status'));
  f.document.hidden = true;
  f.document.dispatchEvent(new Event('visibilitychange'));
  f.checkClean();
}
{
  const f = fixture();
  f.hooks.sync();
  assert.equal(f.requests(), 0, '须等待用户设置就绪');
  f.selection.hostLoaded = true;
  f.hooks.sync();
  f.hooks.sync();
  assert.equal(f.requests(), 1);
  assert.equal(f.polling(), true, '自动播放期间应观察行状态');
  assert.match(f.pending[0].url, /dsh-client-ui-brand-official.*breach-atlas/);
  f.pending.shift().reject(new Error('旧版宿主没有图集'));
  await flush();
  assert.equal(f.pending[0].url, '/mount/boot-animation/breach-atlas.webp');
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface.length, 1);
  for (let now = 0; now < 100; now += 5) {
    const [tick] = f.frames;
    f.frames.delete(tick);
    tick(now);
  }
  assert.ok(f.paints() > 0 && f.paints() <= 6, '高刷屏每 100 毫秒最多绘制 6 次');
  f.window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(f.polling(), false, '播放结束后应停止行探测');
  f.hooks.sync();
  assert.equal(f.requests(), 2, '跳过后，普通设置更新不应触发再次播放');
  f.checkClean();
}
{
  // 遮罩显示时把焦点接到画布；空格跳过必须阻止默认行为，不能继续激活下方的预览按钮。
  const f = fixture();
  const trigger = { isConnected: true, focus() { f.document.activeElement = trigger; } };
  f.document.activeElement = trigger;
  f.selection.hostLoaded = true;
  f.hooks.sync();
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface.length, 1);
  assert.equal(f.document.activeElement, f.surface[0], '遮罩显示后必须接住键盘焦点');
  const space = Object.assign(new Event('keydown', { cancelable: true }), { key: ' ' });
  f.window.dispatchEvent(space);
  assert.equal(space.defaultPrevented, true, '空格跳过必须阻止默认行为，不能激活下方仍聚焦的按钮');
  assert.equal(f.surface.length, 0, '空格应能跳过动画');
  assert.equal(f.document.activeElement, trigger, '跳过动画后应恢复原焦点');
  f.checkClean();
}
{
  const f = fixture();
  const panel = f.render('settings');
  assert.equal(f.polling(), true, '卡片挂载后应按需启动行探测');
  assert.equal(panel('switch')[0].props.checked, true);
  assert.deepEqual(panel('option').map((e) => e.props.value), styles);
  assert.equal(panel('select')[0].props['aria-label'], '动画样式');
  panel('select')[0].props.onChange({ target: { value: 'orbit' } });
  const sidebar = f.render('sidebar');
  assert.equal(sidebar('select')[0].props.value, 'orbit');
  assert.equal(sidebar('img')[0].props.alt, '星轨归航');
  assert.equal(sidebar('img')[0].props.src, '/mount/boot-animation/previews.webp');
  assert.notEqual(sidebar('img')[0].props.style.objectPosition, panel('img')[0].props.style.objectPosition);
  assert.equal(f.requests(), 0, '切换缩略图不得加载图集');
  sidebar('switch')[0].props.onChange(false);
  assert.equal(f.render('settings')('switch')[0].props.checked, false);
  assert.equal(f.descriptor.isActive(), false);
  const offSettings = f.render('settings');
  assert.equal(offSettings('switch').length, 1, '关闭后仍保留开机动画开关');
  assert.equal(offSettings('select').length + offSettings('button').length, 0, '关闭后隐藏样式选择与预览按钮');
  const reopened = f.render('sidebar');
  reopened('switch')[0].props.onChange(true);
  const onSidebar = f.render('sidebar');
  assert.equal(onSidebar('select').length, 1, '重新打开后样式选择回来');
  onSidebar('button')[0].props.onClick();
  assert.equal(f.requests(), 1, '重新打开后手动预览仍可用');
  f.row(false);
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface.length, 0, '停行后异步解码不得复活遮罩');
  assert.equal(f.render('sidebar')('select').length, 0);
  f.row(true);
  assert.equal(f.render('sidebar')('select')[0].props.value, 'orbit');
  f.hooks.dispose();
  assert.equal(f.polling(), false, 'dispose 后行探测必须停止');
  f.checkClean(false);
}
{
  // 关闭「启动时播放」时只保留开关；样式选择 / 缩略图 / 预览按钮 / 跳过提示都隐藏，开启后展开。
  const f = fixture({ enabled: false });
  const off = f.render('settings');
  assert.equal(off('switch').length, 1, '关闭时仍保留「启动时播放」开关');
  assert.equal(off('switch')[0].props.checked, false);
  assert.equal(off('select').length + off('img').length + off('button').length, 0, '关闭时隐藏样式、缩略图与预览按钮');
  assert.equal(off('switch')[0].props.hint, undefined, '关闭时隐藏跳过提示');
  f.selection.bootAnimationEnabled = true;
  const on = f.render('sidebar');
  assert.equal(on('select').length, 1, '开启后显示样式选择');
  assert.equal(on('img').length, 1, '开启后显示缩略图');
  assert.equal(on('button').length, 1, '开启后显示预览按钮');
  assert.equal(on('switch')[0].props.hint, '点击画面或按 Esc 跳过。', '开启后显示跳过提示');
  f.checkClean();
}
{
  // 运行中停用行：卡片挂载后探测到停用，卡片与预览都不再出现；无观察者后停止探测。
  const f = fixture();
  f.render('settings');
  assert.equal(f.polling(), true, '卡片挂载后才会启动行探测');
  f.row(false);
  assert.equal(f.descriptor.isActive(), false);
  assert.equal(f.descriptor.render({ sel: f.selection, setSetting: () => {} }), null,
    '行停用时扩展模块 render 必须直接返回 null（整张模块头与 ↺ 恢复默认按钮一起消失）');
  assert.equal(f.render('settings')('switch').length, 0, '行停用时设置卡片不渲染');
  assert.equal(f.render('sidebar')('select').length, 0, '行停用时侧栏卡片不渲染');
  f.selection.hostLoaded = true;
  f.hooks.sync();
  assert.equal(f.requests(), 0, '行停用时不得自动播放');
  f.checkClean();
  f.hooks.dispose();
  f.checkClean(false);
}
{
  // 没有卡片挂载 / 播放时 sync 不启动探测；一旦播放开始，dispose 必须停止探测。
  const f = fixture();
  f.hooks.sync();
  assert.equal(f.polling(), false, 'sync 在未播放时不应启动行探测');
  f.checkClean();
  f.hooks.dispose();
  f.checkClean(false);

  const g = fixture();
  g.selection.hostLoaded = true;
  g.hooks.sync();
  assert.equal(g.polling(), true, '播放开始后应按需启动行探测');
  g.hooks.dispose();
  assert.equal(g.polling(), false, 'dispose 必须停止仍在运行的行探测');
  g.checkClean(false);
}
console.log('鲸跃开机动画的设置、路由、双入口、启动与清理检查通过。');

// 直接运行各场景源码，在同一条时间线上抽查起跃、落水、标志汇聚和退场。
// 与上面的产物测试互补，首帧之后的绘制异常也必须能被发现。
const modules = [
  '../packages/boot-animation/src/artwork.js',
  '../packages/boot-animation/src/canvas.js',
  '../packages/boot-animation/src/whale.js',
  '../packages/boot-animation/src/scenes/paper.js',
  '../packages/boot-animation/src/scenes/terminal.js',
  '../packages/boot-animation/src/scenes/sunset.js',
  '../packages/boot-animation/src/scenes/stars.js',
  '../packages/boot-animation/src/renderer.js',
  '../packages/boot-animation/src/playback.js',
  '../packages/boot-animation/src/panel.js',
  '../packages/boot-animation/src/client.js',
].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n');
const sceneSource = 'window.__ModuleLoader__.load({factory(require) {const host = require("dsh-plugin-wallpaper-engine");\n'
  + modules + '\n}});';
for (const [index, id] of styles.entries()) {
  const f = fixture({ source: sceneSource });
  Object.assign(f.selection, { hostLoaded: true, bootAnimationStyle: id });
  f.hooks.sync();
  f.pending.shift().resolve();
  await flush();
  assert.equal(f.surface[0]?.dataset.weBootAnimation, id);
  const ms = [4800, 3800, 5700, 5200][index];
  for (const fraction of [0, 0.35, 0.56, 0.8, 0.94, 1]) {
    const [tick] = f.frames;
    assert.equal(typeof tick, 'function', id + ' 不应提前结束');
    f.frames.delete(tick);
    tick(fraction * ms);
    if (fraction === 0.94) assert.ok(Number(f.surface[0].style.opacity) < 1);
  }
  f.checkClean();
}
console.log('四款开机动画从鲸跃到淡出均正常。');
