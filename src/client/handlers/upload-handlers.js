/**
 * upload-handlers.js — 自定义上传处理器（read-A 存储），从 `src/client.js` 按族搬出，函数体逐字未改。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / setSetting / setTransient / emit / weT 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：正文与拆前 src/client.js 的 1514–1581 行逐字节相同。
 *   3) 顶层状态只有字面量（若有）：不读正文的 const、不挂监听 ⇒ 无 TDZ 风险。
 */
// ── Custom uploads (read-A storage) ─────────────────────────────────────────
// The HOST writes the uploaded bytes to its plugin-managed directory and
// serves them through the same token/media/preview routes as WE media; the
// client only POSTs the file, then refreshes the (already-merged) inventory.
const UPLOAD_URL = "/wallpaper-engine/upload";
const REMOVE_URL = "/wallpaper-engine/remove";
const URL_IMPORT_URL = "/wallpaper-engine/url-import";
const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4"];
const UPLOAD_EXT_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
};

function resolveUploadSpec(file) {
  if (!file || typeof file.name !== "string") return { ok: false, error: weT("仅支持 JPG / PNG / WebP 图片与 MP4 视频") };
  const extMatch = /\.(jpe?g|png|webp|mp4)$/i.exec(file.name);
  const rawType = (file.type || "").toLowerCase().trim();
  const ctype = rawType || (extMatch ? UPLOAD_EXT_MIME[extMatch[1].toLowerCase()] : "");
  if (!UPLOAD_TYPES.includes(ctype)) {
    return { ok: false, error: weT("仅支持 JPG / PNG / WebP 图片与 MP4 视频") };
  }
  if (!extMatch) {
    return { ok: false, error: weT("文件扩展名需为 .jpg / .png / .webp / .mp4") };
  }
  const limit = typeof uploadLimitOf === "function" ? uploadLimitOf(selection && selection.uploadMaxBytes) : 512 * 1024 * 1024;
  if (Number.isFinite(file.size) && file.size > limit) {
    return {
      ok: false,
      error: weT("文件过大（当前上限 {limit}），请改选更小的文件或提高单文件上限", {
        limit: typeof uploadLimitLabel === "function" ? uploadLimitLabel(limit) : "512MB",
      }),
    };
  }
  return { ok: true, ctype, title: file.name.replace(/\.[^.]+$/, "").slice(0, 80) };
}

function normalizeUploadFiles(input) {
  if (!input) return [];
  if (typeof input.length === "number" && typeof input !== "string") {
    const out = [];
    for (let i = 0; i < input.length; i++) {
      if (input[i]) out.push(input[i]);
    }
    return out;
  }
  return [input];
}

async function postSingleWallpaperFile(file, spec) {
  const res = await apiFetch(UPLOAD_URL + "?title=" + encodeURIComponent(spec.title), {
    method: "POST",
    headers: { "Content-Type": spec.ctype },
    body: file,
    parse: "always", // 失败时也要读宿主给的原因（4xx/5xx 的 {error}）
  });
  const data = res.data || {};
  if (!res.ok) throw new Error(hostFailureReason(res));
  return data;
}

// `isUploadedWallpaper(w)` / `isDirWallpaper(w)`（id 前缀判定）住在
// **src/picker/picker-model.js** —— ratingOf 的宽松分级与上传管理列表共用同一对判定。

async function uploadWallpaperFile(file) {
  const files = normalizeUploadFiles(file);
  if (!files.length) return;
  if (files.length === 1) {
    const single = files[0];
    const spec = resolveUploadSpec(single);
    if (!spec.ok) {
      setTransient("uploadError", spec.error);
      emit();
      return;
    }
    setTransient("uploading", true);
    setTransient("uploadError", "");
    setTransient("uploadNote", "");
    emit();
    try {
      const data = await postSingleWallpaperFile(single, spec);
      // Host dedup: uploading the same file again returns the existing entry
      // (data.duplicate) instead of storing a second copy.
      if (data.duplicate) {
        setTransient("uploadNote", weT("已存在相同内容的壁纸，已直接选择原有的那张"));
      }
      await loadInventory();
      applySelection(data.id);
    } catch (err) {
      setTransient("uploadError", weT("上传失败：{error}", { error: weT(err && err.message ? err.message : err) }));
    }
    setTransient("uploading", false);
    emit();
    return;
  }

  // 批量导入：逐个流式上传（避免大视频并发撑爆宿主磁盘写/内存），统一只拉一次库存。
  setTransient("uploading", true);
  setTransient("uploadError", "");
  setTransient("uploadNote", "");
  emit();
  const succeededIds = [];
  let addedCount = 0;
  let dupCount = 0;
  const failures = [];
  let refreshError = "";
  try {
    for (let i = 0; i < files.length; i++) {
      const item = files[i];
      const name = (item && item.name) || ("#" + (i + 1));
      setTransient("uploadNote", weT("正在批量导入（{done}/{total}）：{name}", {
        done: i + 1,
        total: files.length,
        name,
      }));
      emit();
      const spec = resolveUploadSpec(item);
      if (!spec.ok) {
        failures.push({ name, reason: spec.error });
        continue;
      }
      try {
        const data = await postSingleWallpaperFile(item, spec);
        if (data && data.id) succeededIds.push(data.id);
        if (data && data.duplicate) dupCount += 1;
        else addedCount += 1;
      } catch (err) {
        failures.push({ name, reason: weT(err && err.message ? err.message : err) });
      }
    }
    if (succeededIds.length > 0) {
      try {
        await loadInventory();
        applySelection(succeededIds[succeededIds.length - 1]);
      } catch (err) {
        refreshError = weT("刷新失败：{error}", { error: weT(err && err.message ? err.message : err) });
      }
    }
    if (addedCount > 0 && dupCount > 0) {
      setTransient("uploadNote", weT("批量导入完成：新增 {added} 个，复用已有 {dup} 个", { added: addedCount, dup: dupCount }));
    } else if (addedCount > 0) {
      setTransient("uploadNote", weT("已批量导入 {n} 个壁纸", { n: addedCount }));
    } else if (dupCount > 0) {
      setTransient("uploadNote", weT("所选 {n} 个壁纸均已存在，已跳过重复存储", { n: dupCount }));
    } else {
      setTransient("uploadNote", "");
    }
    if (failures.length > 0) {
      const detail = failures.slice(0, 2).map((f) => f.name + ": " + f.reason).join("; ");
      const uploadErrMsg = failures.length === files.length
        ? weT("上传失败：{error}", { error: detail })
        : weT("{n} 个文件导入失败：{detail}", { n: failures.length, detail });
      setTransient("uploadError", refreshError ? uploadErrMsg + "; " + refreshError : uploadErrMsg);
    } else if (refreshError) {
      setTransient("uploadError", refreshError);
    }
  } finally {
    setTransient("uploading", false);
    emit();
  }
}

async function removeUploadWallpaper(id) {
  if (!id) return;
  setTransient("uploading", true);
  setTransient("uploadError", "");
  emit();
  try {
    const res = await apiPostJson(REMOVE_URL, { id }, { parse: "always" });
    if (!res.ok) throw new Error(hostFailureReason(res));
    if (selection.id === id) applySelection("");
    await loadInventory();
    // 删除后把 id 从轮播组 / 草稿里摘掉，否则「已选」会一直比实际多。
    if (typeof dropWallpaperFromRotationGroups === "function" && dropWallpaperFromRotationGroups(id)) {
      persistSelection();
      if (typeof cancelRotationPrepare === "function") cancelRotationPrepare();
      syncRotationTimer();
    }
  } catch (err) {
    setTransient("uploadError", weT("移除失败：{error}", { error: weT(err && err.message ? err.message : err) }));
  }
  setTransient("uploading", false);
  emit();
}

// ── 删除壁纸（真删，但只删插件自己的）─────────────────────────────────────────
// 判据：库存里的 `own: true`（宿主对存储位置目录的条目标记）。WE 库里的壁纸没有这个
// 字段 —— 它们**只读不碰**，删除入口对它们只给一句「请到 Wallpaper Engine 删除」，
// 不发请求、不改任何文件。
//
// 两段式（与「移除自定义壁纸」同一口径）：卡片上的「删除」只置 deleteTarget（问句行由
// picker-modal 渲染），真正的 rm 由问句行的「确认删除」触发。目录形态（工坊下载 /
// 手工拷入的 WE 工程）由宿主 /remove 递归删；校验（直接子项 / 非符号链接 / 含
// project.json）全在宿主，客户端只传 id。
/** 清掉删除的待确认/错误态（关库视图、切视图时必须调 —— 与「待确认」同一条不变量）。 */
function clearDeleteTarget() {
  setTransient("deleteTarget", null);
  setTransient("deleteError", "");
  setTransient("deleting", false);
}

function requestDeleteWallpaper(w) {
  if (!w || !w.id) return;
  clearDeleteTarget();
  setTransient("deleteTarget", { id: w.id, title: w.title || w.id, own: w.own === true });
  emit();
}

function cancelDeleteWallpaper() {
  setTransient("deleteTarget", null);
  setTransient("deleteError", "");
  emit();
}

async function confirmDeleteWallpaper() {
  const target = selection.deleteTarget;
  if (!target || target.own !== true) return;
  setTransient("deleteError", "");
  setTransient("deleting", true);
  emit();
  try {
    const res = await apiPostJson(REMOVE_URL, { id: target.id }, { parse: "always" });
    if (!res.ok) throw new Error(hostFailureReason(res));
    if (selection.id === target.id) applySelection("");
    await loadInventory();
    // 同上，真删路径也要回收轮播组里的 id。
    if (typeof dropWallpaperFromRotationGroups === "function" && dropWallpaperFromRotationGroups(target.id)) {
      persistSelection();
      if (typeof cancelRotationPrepare === "function") cancelRotationPrepare();
      syncRotationTimer();
    }
  } catch (err) {
    setTransient("deleteError", weT("删除失败：{error}", { error: weT(err && err.message ? err.message : err) }));
  }
  setTransient("deleting", false);
  setTransient("deleteTarget", null);
  emit();
}
