#!/usr/bin/env node
/**
 * verify-rotation-group-ids —— 轮播组脏 id 判据（#462）。
 *
 * 语义：轮播组存壁纸 id；壁纸被删除后 id 不能继续算进「已选」、也不能被保存回配置。
 * 判据直接跑 rotation-crud.js 的真函数（不是读源码子串）：
 *   · startEditGroup / importPlaylistIntoDraft 进入草稿时对账（只查库存存在性 + 去重）；
 *   · saveEditingGroup 落盘前再对账一次；
 *   · dropWallpaperFromRotationGroups 把被删 id 从所有组与当前草稿里摘掉。
 * 负对照：把 startEditGroup 里的对账改成原样拷贝 ⇒ 脏 id 必须被同一条判据判出。
 * 另有一条静态口径：两个删除入口（移除自定义 / 真删）都必须调用回收函数。
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SRC = read('../src/client/handlers/rotation-crud.js');
const UPLOAD = read('../src/client/handlers/upload-handlers.js');
const stripExport = (src) => src.replace(/^export\s*\{[^}]*\};?\s*$/gm, '');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

/** 搭一个最小作用域：只给被调用路径真正读到的自由变量。 */
function harness(source = SRC) {
  const selection = {
    rotationGroups: [{ id: 'g1', name: 'G', interval: 10, order: 'sequence', trigger: 'interval', wallpaperIds: ['a', 'b', 'b'] }],
    editing: null,
    rotationGroupId: 'g1',
    rotationEnabled: false,
    id: '',
    loaded: true,
    inventory: { wallpapers: [{ id: 'a' }] },
  };
  const scope = {
    selection,
    setTransient: (field, value) => { selection[field] = value; },
    persistSelection: () => {},
    syncRotationTimer: () => {},
    cancelRotationPrepare: () => {},
    rotationCandidates: () => [],
    applySelection: () => {},
    emit: () => {},
    clampNum: (v, min, max, def) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : def),
    nextGroupId: () => 'g2',
    weT: (s) => s,
    DEFAULTS: { rotationInterval: 10 },
    ROTATION_INTERVAL_MIN: 1,
    ROTATION_INTERVAL_MAX: 600,
    wallpaperById: () => new Map(selection.inventory.wallpapers.map((w) => [w.id, w])),
  };
  const factory = new Function('__scope', 'with (__scope) { ' + stripExport(source)
    + '\n;return { existingWallpaperIds, dropWallpaperFromRotationGroups, startEditGroup, saveEditingGroup, importPlaylistIntoDraft }; }');
  return { selection, api: factory(scope) };
}

check('startEditGroup：进入草稿时清掉已不存在的 id 并去重', () => {
  const { selection, api } = harness();
  api.startEditGroup('g1');
  assert.deepEqual(selection.editing.wallpaperIds, ['a']);
});

check('saveEditingGroup：落盘前再对账（覆盖编辑期间被删 / 导入脏 id）', () => {
  const { selection, api } = harness();
  selection.editing = { id: 'g1', name: 'G', interval: 10, order: 'sequence', trigger: 'interval', wallpaperIds: ['a', 'b'] };
  api.saveEditingGroup();
  assert.deepEqual(selection.rotationGroups[0].wallpaperIds, ['a']);
});

check('importPlaylistIntoDraft：播放列表里的脏 id 同样被清掉', () => {
  const { selection, api } = harness();
  selection.editing = { id: 'g1', wallpaperIds: [] };
  api.importPlaylistIntoDraft({ wallpaperIds: ['a', 'b', 'a'] });
  assert.deepEqual(selection.editing.wallpaperIds, ['a']);
});

check('dropWallpaperFromRotationGroups：组与草稿同时回收，幂等', () => {
  const { selection, api } = harness();
  selection.rotationGroups[0].wallpaperIds = ['a'];
  selection.editing = { id: 'g1', wallpaperIds: ['a'] };
  assert.equal(api.dropWallpaperFromRotationGroups('a'), true);
  assert.deepEqual(selection.rotationGroups[0].wallpaperIds, []);
  assert.deepEqual(selection.editing.wallpaperIds, []);
  assert.equal(api.dropWallpaperFromRotationGroups('a'), false);
});

check('删除入口：移除自定义 / 真删两条路都调用回收函数', () => {
  const calls = (UPLOAD.match(/dropWallpaperFromRotationGroups\(/g) || []).length;
  assert.ok(calls >= 2, '两个删除入口都应调用 dropWallpaperFromRotationGroups，实际 ' + calls + ' 处');
});

check('负对照：把 startEditGroup 的对账换成原样拷贝 ⇒ 脏 id 留在草稿里', () => {
  const broken = SRC.replace('draft.wallpaperIds = existingWallpaperIds(draft.wallpaperIds);', 'draft.wallpaperIds = draft.wallpaperIds;');
  const { selection, api } = harness(broken);
  api.startEditGroup('g1');
  assert.deepEqual(selection.editing.wallpaperIds, ['a', 'b', 'b'],
    '负对照没有生效 —— 判据可能是空对空');
});

console.log('ALL ROTATION GROUP-ID CHECKS PASSED (' + n + ')');
