import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// RopeDock 纯净入口与隐藏期抽屉回退回归（已全量移除旧版 petLink / officialPull）。
const source = readFileSync(new URL('../src/client/rope-dock.js', import.meta.url), 'utf8');
assert.ok(!source.includes('petLink') && !source.includes('officialPull'), 'RopeDock 不得残留旧版 petLink 或 officialPull 引用');

const start = source.indexOf('  const onRopePointerDown =');
const end = source.indexOf('  // Keep the rope inside', start);
assert.ok(start > 0 && end > start, 'RopeDock 指针手势切片锚点必须存在');

function load(mode = 'official') {
  const calls = [];
  const capture = new Set();
  const classes = new Set();
  let pos = { x: 100, y: 10 };
  const el = {
    style: {},
    classList: { add: (x) => classes.add(x), remove: (x) => classes.delete(x) },
    setPointerCapture: (id) => capture.add(id),
    releasePointerCapture: (id) => capture.delete(id),
  };
  const dragRef = { current: null };
  const env = {
    ropeRef: { current: el },
    dragRef,
    pos,
    ROPE_PREVIEW_START: 10,
    ROPE_OPEN_THRESHOLD: 40,
    ROPE_EDGE_INSET: 10,
    ROPE_POS_KEY: 'rope',
    clampX: (x) => x,
    clampY: (y) => y,
    open: false,
    sidebarRightMode: () => mode,
    sidebarUiEnabled: () => true,
    drawerUi: mode !== 'official',
    clearPreview() {},
    applyPreview() {},
    wallSidebarToggle: () => calls.push('toggle'),
    wallSidebarOpen: () => calls.push('open'),
    wallSidebarClose: () => calls.push('close'),
    setPos: (next) => { pos = next; },
    localStorage: { setItem() {} },
    React: { useEffect() {} },
  };
  const api = new Function('env', 'with(env){' + source.slice(start, end) + 'return {down:onRopePointerDown,move:onRopePointerMove,key:onRopeKeyDown,finish:finishDrag};}')(env);
  const event = (x = 110, y = 20) => ({ pointerType: 'mouse', button: 0, pointerId: 7, clientX: x, clientY: y, preventDefault() {} });
  return { api, event, calls, capture, classes, dragRef, el, get pos() { return pos; } };
}

let fail = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('PASS ' + name);
  } catch (e) {
    fail += 1;
    console.error('FAIL ' + name + ': ' + e.message);
  }
}

await test('Enter 与 Space 触发单一 wallSidebarToggle，Escape 忽略', () => {
  const h = load();
  for (const key of ['Enter', ' ']) h.api.key({ key, preventDefault() {} });
  assert.deepEqual(h.calls, ['toggle', 'toggle']);
  h.api.key({ key: 'Escape' });
  assert.equal(h.calls.length, 2);
});

await test('拖动越过阈值只提交一次 open，cancel 不补触发', () => {
  const h = load();
  h.api.down(h.event());
  h.api.move(h.event(110, 100));
  assert.equal(h.calls.length, 0, '拖动途中不提前触发开关');
  h.api.finish(110, 100, false);
  assert.deepEqual(h.calls, ['open']);

  const c = load();
  c.api.down(c.event());
  c.api.move(c.event(110, 100));
  c.api.finish(110, 100, true);
  assert.deepEqual(c.calls, [], 'cancel 不补触发开关');
});

await test('默认隐藏拉绳且 mascot-avatar 停用时仍维持抽屉注册与保底开关可用', () => {
  assert.ok(source.includes('const hidden = !sel.ropeShown || !componentOn;'), 'hidden 判定保留 ropeShown 与组件行开关');
  assert.ok(source.includes('ropeDrawerControl = {'), 'ropeDrawerControl 保底暴露');
  assert.ok(!source.includes('if (!componentOn)'), 'mascot-avatar 停用时不得提前 return 阻断抽屉注册与 .we-repo-panel 挂载');
  assert.ok(!source.includes('if (hidden) return null;'), '隐藏旧拉绳时不得阻断非官方态 .we-repo-panel 抽屉挂载');

  // 运行真实 RopeDock 组件体：验证 mascot-avatar 关闭 + ropeShown=false + 抽屉模式下 toggle/open 可正常打开 .we-repo-panel--open
  let openState = false;
  let ctrl = null;
  let panelMountedCount = 0;
  let sidebarUiOn = true;
  const rEnv = {
    useWeLocale: () => {},
    useStore: () => ({ ropeShown: false, ropeScale: 1, inventory: { components: { 'mascot-avatar': false } } }),
    weComponentVisible: (comps, name) => !(comps && comps[name] === false),
    ropeArtOf: () => ({ img: '/mascot', w: 52, h: 57, custom: false }),
    clampNum: (v, min, max, d) => (typeof v === 'number' ? Math.min(max, Math.max(min, v)) : d),
    ROPE_SCALE_MIN: 0.5,
    ROPE_SCALE_MAX: 2,
    ROPE_PREVIEW_START: 10,
    ROPE_OPEN_THRESHOLD: 40,
    ROPE_EDGE_INSET: 10,
    ROPE_POS_KEY: 'rope',
    readRopePos: () => ({ x: 100, y: 10 }),
    ropeClamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    selection: { pickerOpen: false },
    sidebarRightMode: () => 'drawer',
    sidebarUiEnabled: () => sidebarUiOn,
    wallSidebarToggle: () => { if (ctrl) ctrl.toggle(); },
    wallSidebarOpen: () => { if (ctrl) ctrl.open(); },
    wallSidebarClose: () => { if (ctrl) ctrl.close(); },
    weT: (s) => s,
    localStorage: { setItem() {}, getItem() { return null; } },
    UpdateNotice: () => null,
    QuickPanel: (p) => { panelMountedCount += 1; return { __qp: true, props: p }; },
    get ropeDrawerControl() { return ctrl; },
    set ropeDrawerControl(v) { ctrl = v; },
    React: {
      Fragment: 'F',
      createElement: (type, props, ...children) => {
        if (typeof type === 'function') return type(props || {});
        return { type, props, children };
      },
      useState: (init) => {
        const val = typeof init === 'function' ? init() : init;
        if (typeof val === 'boolean') return [openState, (nv) => { openState = typeof nv === 'function' ? nv(openState) : nv; }];
        return [val, () => {}];
      },
      useRef: (v) => ({ current: v }),
      useEffect: (fn) => { fn(); },
    },
  };
  const RopeDockFn = new Function('env', 'with(env){' + source + '; return RopeDock;}')(rEnv);
  const treeClosed = JSON.stringify(RopeDockFn());
  assert.ok(!treeClosed.includes('we-rope__art'), 'mascot-avatar 停用 + ropeShown=false 时不得渲染旧拉绳立绘');
  assert.ok(ctrl && typeof ctrl.toggle === 'function', 'mascot-avatar 停用时仍必须注册 ropeDrawerControl');
  ctrl.toggle();
  assert.equal(openState, true, '抽屉模式下 toggle 必须打开抽屉');
  const treeOpen = JSON.stringify(RopeDockFn());
  assert.ok(treeOpen.includes('we-repo-panel--open'), '打开抽屉后必须渲染 .we-repo-panel--open');
  assert.ok(panelMountedCount >= 1, '打开抽屉后必须懒挂载 QuickPanel');
  // 关闭侧边栏 UI：旧抽屉整块不挂载，拉绳也保留；开关行/挂载条件都是 live 表达式。
  sidebarUiOn = false;
  const treeDisabled = JSON.stringify(RopeDockFn());
  assert.ok(!treeDisabled.includes('we-repo-panel'), '旧宿主关闭侧边栏 UI 后不得挂载 .we-repo-panel');
  assert.ok(/const drawerUi = sidebarUiEnabled\(\) && sidebarRightMode\(\) !== "official";/.test(source)
    && source.includes('if (!drawerUi) { setOpen(false); return undefined; }')
    && source.includes('drawerUi && React.createElement("aside"'), '旧抽屉的注册/挂载必须受 drawerUi 与 drawerUi 门控');
});

// ── 侧边栏 UI 总开关：只换 guide 入口，不注销 tab 类型 / 正文 / 控制器 ──────────────
const sidebarSrc = readFileSync(new URL('../src/ui/sidebar-right.js', import.meta.url), 'utf8');
const sidebarBody = sidebarSrc.slice(0, sidebarSrc.lastIndexOf('\nexport {'));
function sidebarHarness({ enabled = true, withShortcuts = true, official = true } = {}) {
  const listeners = new Set();
  const state = { sidebarUiEnabled: enabled };
  const calls = { openTab: [], toggleExpanded: [], tabRegs: [], bodies: [], shortcutRegs: [], unsub: 0 };
  const storage = new Map();
  let expanded = false;
  let active = null;
  let tabRecord = null;
  let shortcutRecord = null;
  const ctrl = {
    openTab(kind) { calls.openTab.push(kind); expanded = true; active = { kind }; },
    isExpanded: () => expanded,
    active: () => active,
    toggleExpanded() { calls.toggleExpanded.push(expanded ? 'close' : 'open'); expanded = !expanded; active = null; },
  };
  const tabs = {
    register(def) {
      if (tabRecord) throw new Error('duplicate tab id');
      tabRecord = { def, disposed: false };
      calls.tabRegs.push(def);
      return () => { if (!tabRecord || tabRecord.disposed) return; tabRecord.disposed = true; tabRecord = null; };
    },
  };
  const shortcuts = {
    register(def) {
      if (shortcutRecord && !shortcutRecord.disposed) throw new Error('duplicate shortcut id');
      shortcutRecord = { def, disposed: false };
      calls.shortcutRegs.push(def);
      return () => { if (shortcutRecord) shortcutRecord.disposed = true; };
    },
  };
  const slots = {
    inject(key, cb) { calls.inject = key; return cb(); },
    register(opts, render) {
      const rec = { opts, render, disposed: false };
      calls.bodies.push(rec);
      return () => { rec.disposed = true; };
    },
  };
  let timerSeq = 0;
  const env = {
    selection: state,
    emit() { for (const fn of [...listeners]) fn(); },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); calls.unsub += 1; }; },
    weT: (s) => s,
    React: { createElement: (...args) => args },
    QuickPanel: () => null,
    renderWeIcon: () => null,
    setTransient(k, v) { state[k] = v; },
    reportClientDiag() {},
    window: {
      setTimeout: () => ++timerSeq,
      clearTimeout() {},
      dispatchEvent() {},
    },
    CustomEvent: function CustomEvent(type, opts) { this.type = type; this.detail = opts && opts.detail; },
    document: {
      body: {
        querySelectorAll: () => [],
        querySelector: () => null,
      },
      querySelectorAll: () => [],
      querySelector: () => null,
      dispatchEvent() {},
    },
    KeyboardEvent: function KeyboardEvent(type, init) { this.type = type; this.init = init; },
    location: { search: '' },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    ctx: {
      slots,
      get(name) {
        if (name === 'sidebarRightTabs') return official ? tabs : null;
        if (name === 'sidebarRight') return official ? ctrl : null;
        if (name === 'shortcuts' && withShortcuts) return shortcuts;
        return null;
      },
    },
  };
  const api = new Function('env', 'with(env){' + sidebarBody
    + '\nreturn { installSidebarRight, installWallSidebarShortcut, sidebarRightMode, sidebarUiEnabled, wallSidebarOpenTab, wallSidebarToggle, wallSidebarAvailable };}')(env);
  return {
    state, calls, ctrl, tabs, env, api, storage,
    get tab() { return tabRecord; }, get shortcut() { return shortcutRecord; }, get expanded() { return expanded; },
  };
}

await test('侧栏 UI 默认开：开始页 guide 与快捷键都在，交互仍打开官方侧栏', () => {
  const h = sidebarHarness();
  const stopSidebar = h.api.installSidebarRight(h.env.ctx);
  const stopShortcut = h.api.installWallSidebarShortcut(h.env.ctx);
  assert.equal(h.api.sidebarRightMode(), 'official');
  assert.equal(h.calls.bodies.length, 1);
  assert.equal(h.tab.def.guide.length, 1);
  assert.equal(h.tab.def.guide[0].title(), '壁纸引擎');
  assert.equal(h.shortcut.def.id, 'wallpaper.sidebar.toggle');
  assert.equal(h.api.wallSidebarAvailable(), true);
  h.api.wallSidebarToggle();
  assert.deepEqual(h.calls.openTab, ['wallpaper-library']);
  assert.equal(h.expanded, true);
  h.api.wallSidebarToggle();
  assert.deepEqual(h.calls.toggleExpanded, ['close']);
  stopShortcut(); stopSidebar();
  assert.equal(h.api.sidebarRightMode(), 'drawer');
  assert.equal(h.tab, null, '卸载时 tab 注册应释放');
  assert.equal(h.shortcut && h.shortcut.disposed, true, '卸载时快捷键 disposer 应执行');
});

await test('关闭只撤 guide 与快捷键，不关闭已开侧栏也不注销正文；拉绳仍可呼出', () => {
  const h = sidebarHarness();
  const stopSidebar = h.api.installSidebarRight(h.env.ctx);
  const stopShortcut = h.api.installWallSidebarShortcut(h.env.ctx);
  h.api.wallSidebarToggle();
  assert.equal(h.expanded, true);
  h.state.sidebarUiEnabled = false;
  h.env.emit();
  assert.equal(h.calls.tabRegs.length, 2, 'guide 变更通过重新注册 tab 类型完成一次');
  assert.equal(h.tab.def.id, 'dsh-plugin-wallpaper-engine/library');
  assert.equal(h.tab.def.kind, 'wallpaper-library');
  assert.ok(!h.tab.def.guide || h.tab.def.guide.length === 0, '关闭后 guide 不贡献任何入口卡');
  assert.equal(h.calls.bodies.length, 1, '正文注册不能重建或丢失');
  assert.equal(h.calls.bodies[0].disposed, false);
  assert.equal(h.expanded, true, '关闭 UI 不收起用户当前打开的壁纸侧栏');
  assert.deepEqual(h.calls.toggleExpanded, [], '只换类型，不调用 toggleExpanded');
  assert.equal(h.api.sidebarRightMode(), 'official', '官方模式保持，拉绳不落回旧抽屉');
  assert.equal(h.shortcut.disposed, true, '快捷键随关闭注销');
  assert.equal(h.api.wallSidebarAvailable(), false, '快捷键 resolve 不再可用');
  h.api.wallSidebarToggle();
  assert.deepEqual(h.calls.toggleExpanded, ['close'], '关闭入口后拉绳点击仍能收起正在显示的官方侧栏');
  h.api.wallSidebarToggle();
  assert.equal(h.expanded, true, '再次点击可重新呼出官方侧栏 UI');
  h.state.sidebarUiEnabled = true;
  h.env.emit();
  assert.equal(h.calls.tabRegs.length, 3);
  assert.equal(h.tab.def.guide.length, 1, '重新开启恢复开始页入口');
  assert.equal(h.calls.bodies.length, 1);
  assert.equal(h.calls.shortcutRegs.length, 2, '快捷键随重新开启恢复注册');
  assert.equal(h.shortcut.disposed, false);
  stopShortcut(); stopSidebar();
});

await test('启动即关闭：tab/正文照常注册但不带 guide；快捷键不注册；屋檐宠物深链仍打开侧栏', () => {
  const h = sidebarHarness({ enabled: false });
  const stopSidebar = h.api.installSidebarRight(h.env.ctx);
  const stopShortcut = h.api.installWallSidebarShortcut(h.env.ctx);
  assert.equal(h.calls.bodies.length, 1);
  assert.ok(h.tab && h.tab.def.guide === undefined, '关闭状态注册的 tab 类型不带 guide 字段');
  assert.equal(h.api.wallSidebarAvailable(), false);
  assert.equal(h.calls.shortcutRegs.length, 0);
  h.api.wallSidebarOpenTab('appearance', 'beta');
  assert.deepEqual(h.calls.openTab, ['wallpaper-library']);
  assert.equal(h.expanded, true);
  assert.equal(h.storage.get('dsh-wallpaper-engine:qp-tab'), 'appearance');
  assert.equal(h.storage.get('dsh-wallpaper-engine:qp-appearance-subtab'), 'beta');
  stopShortcut(); stopSidebar();
});

await test('旧宿主关闭侧栏 UI：拉绳点击/季节摆件回退设置页时仍深链壁纸库', () => {
  const h = sidebarHarness({ enabled: false, official: false, withShortcuts: false });
  const stopSidebar = h.api.installSidebarRight(h.env.ctx);
  assert.equal(h.api.sidebarRightMode(), 'drawer');
  h.api.wallSidebarToggle();
  assert.equal(h.state.settingsTabRequest, 'library',
    '旧宿主关闭 UI 后 toggle 回退必须把完整设置页定位到壁纸库，而不是记忆里的随机上一页');
  assert.equal(h.calls.openTab.length, 0, '没有官方侧栏时不得调用官方 openTab');
  stopSidebar();
});

{
  assert.ok(!/if \(!poll\) poll = scheduleWeTimeout\(\(\) => \{ poll = 0; syncGuide\(\); \}, 0\)/.test(sidebarSrc),
    'guide 重试不得复用启动服务轮询的 poll（旧 id 会让 !poll 永假）');
  assert.ok(sidebarSrc.includes('if (!guideRetry) guideRetry = scheduleWeTimeout(() => { guideRetry = 0; syncGuide(); }, 0);')
    && sidebarSrc.includes('if (guideRetry) { try { clearWeTimeout(guideRetry); } catch { /* ignore */ } guideRetry = 0; }'),
    'guide 重试必须使用独立定时器 id，并在 cleanup 里清理');
  assert.ok(sidebarSrc.includes('if (clickOurNavRow()) { release(); emit(); return; }'),
    '设置窗已打开在壁纸引擎分区时，点击已激活 nav 后必须显式 emit 让 picker 消费深链请求');
}

if (fail) process.exitCode = 1;
