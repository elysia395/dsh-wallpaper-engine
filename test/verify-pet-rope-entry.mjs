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

await test('默认隐藏拉绳时仍维持抽屉注册与保底开关可用', () => {
  assert.ok(source.includes('const hidden = !sel.ropeShown || !componentOn;'), 'hidden 判定保留 ropeShown 与组件行开关');
  assert.ok(source.includes('ropeDrawerControl = {'), 'ropeDrawerControl 保底暴露');
  assert.ok(!source.includes('if (hidden) return null;'), '隐藏旧拉绳时不得阻断非官方态 .we-repo-panel 抽屉挂载');
});

if (fail) process.exitCode = 1;
