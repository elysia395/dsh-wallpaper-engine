/**
 * rotation-crud.js — 轮播组 CRUD（草稿式编辑器），从 `src/client.js` 按族搬出，函数体逐字未改。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / setSetting / setTransient / emit / weT 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：正文与拆前 src/client.js 的 1401–1482 行逐字节相同。
 *   3) 顶层状态只有字面量（若有）：不读正文的 const、不挂监听 ⇒ 无 TDZ 风险。
 */
// ── Rotation group CRUD (draft-based editor) ────────────────────────────────
/**
 * 只保留「库存里仍然存在」的壁纸 id，并去重。
 *
 * 为什么只查存在性、不查 isRotationEligible / isHiddenWallpaper：那两个是**浏览筛选**，
 * 不是删除 —— 用它们清洗会把被筛选/隐藏的合法成员一起丢掉（用户改回筛选后会发现成员少了）。
 * 库存拿不到时 fail-open（保留原 ids），宁可数字虚高，也不静默删成员。
 */
function existingWallpaperIds(ids) {
  if (!Array.isArray(ids)) return [];
  // 库存尚未加载、首次加载失败或库存对象缺失时不能把 ids 清空：那不是“壁纸被删了”。
  const inv = selection.inventory;
  const ready = selection.loaded === true && inv && !inv.error && Array.isArray(inv.wallpapers);
  const byId = ready ? (() => { try { return wallpaperById(); } catch { return null; } })() : null;
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    if (byId && !byId.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * 壁纸被删除后，把它从所有轮播组与当前草稿里摘掉（脏 id 的源头）。
 * 返回是否真的改过；调用方负责 persistSelection / 重排轮换。
 */
function dropWallpaperFromRotationGroups(id) {
  if (!id) return false;
  let changed = false;
  const groups = Array.isArray(selection.rotationGroups) ? selection.rotationGroups : [];
  for (const group of groups) {
    if (!group || !Array.isArray(group.wallpaperIds)) continue;
    const next = group.wallpaperIds.filter((x) => x !== id);
    if (next.length !== group.wallpaperIds.length) { group.wallpaperIds = next; changed = true; }
  }
  if (selection.editing && Array.isArray(selection.editing.wallpaperIds)) {
    const next = selection.editing.wallpaperIds.filter((x) => x !== id);
    if (next.length !== selection.editing.wallpaperIds.length) { selection.editing.wallpaperIds = next; changed = true; }
  }
  return changed;
}

function startEditGroup(id) {
  const group = selection.rotationGroups.find((g) => g.id === id);
  if (!group) return;
  const draft = JSON.parse(JSON.stringify(group));
  // 进入编辑器先对一次账：删掉的壁纸没有卡片可点，脏 id 否则会一直算进「已选」。
  draft.wallpaperIds = existingWallpaperIds(draft.wallpaperIds);
  setTransient("editing", draft);
  emit();
}

function startCreateGroup() {
  setTransient("editing", {
    id: nextGroupId(),
    name: weT("轮播列表 {index}", { index: selection.rotationGroups.length + 1 }),
    interval: DEFAULTS.rotationInterval,
    order: "sequence",
    trigger: "interval",
    wallpaperIds: [],
  });
  emit();
}

function saveEditingGroup() {
  const draft = selection.editing;
  if (!draft) return;
  const idx = selection.rotationGroups.findIndex((g) => g.id === draft.id);
  const cleaned = {
    id: draft.id,
    name: typeof draft.name === "string" && draft.name.trim() ? draft.name.trim() : weT("轮播列表"),
    interval: clampNum(draft.interval, ROTATION_INTERVAL_MIN, ROTATION_INTERVAL_MAX, DEFAULTS.rotationInterval),
    trigger: draft.trigger === "videoEnd" ? "videoEnd" : "interval",
    order: draft.order === "random" ? "random" : "sequence",
    // 落盘前再对一次账：覆盖「编辑期间壁纸被删」与「从播放列表导入带脏 id」两条路。
    wallpaperIds: existingWallpaperIds(draft.wallpaperIds),
  };
  if (idx >= 0) selection.rotationGroups[idx] = cleaned;
  else selection.rotationGroups.push(cleaned);
  selection.rotationGroupId = cleaned.id;
  setTransient("editing", null);
  // 列表成员可能已变：进行中的轮换准备候选作废，下轮按新成员重评。
  cancelRotationPrepare();
  if (selection.rotationEnabled && !rotationCandidates().some((w) => w.id === selection.id)) {
    const first = rotationCandidates()[0];
    applySelection(first ? first.id : "");
    return;
  }
  persistSelection();
  syncRotationTimer();
  emit();
}

function cancelEditGroup() {
  setTransient("editing", null);
  emit();
}

function deleteGroup(id) {
  const idx = selection.rotationGroups.findIndex((g) => g.id === id);
  if (idx < 0) return;
  selection.rotationGroups.splice(idx, 1);
  // 列表结构变化：进行中的轮换准备候选可能已不在活动列表 → 取消，下轮重评。
  cancelRotationPrepare();
  if (selection.rotationGroupId === id) {
    selection.rotationGroupId = "";
    if (selection.rotationEnabled) {
      const fallback = firstUsableGroup();
      if (fallback) selection.rotationGroupId = fallback.id;
      else selection.rotationEnabled = false;
    }
  }
  if (selection.editing && selection.editing.id === id) setSetting("editing", null);
  // 删除是**结构变更**，必须落盘：原来只 `splice` 内存、不调 persistSelection ⇒ 删掉的列表
  // 重启后「复活」。与 saveEditingGroup 同一条纪律：改完列表就 persist。
  persistSelection();
  syncRotationTimer();
  emit();
}

function importPlaylistIntoDraft(playlist) {
  if (!selection.editing || !playlist || !Array.isArray(playlist.wallpaperIds)) return;
  // 播放列表也可能引用已不存在的壁纸：导入草稿时同样对账。
  selection.editing.wallpaperIds = existingWallpaperIds(playlist.wallpaperIds);
  emit();
}
