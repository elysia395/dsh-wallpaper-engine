/**
 * picker/workshop-model.js — 创意工坊视图的**模型层**（纯函数，浏览器安全，零 DOM / 零 fetch）。
 *
 * 与 `picker-model.js` 同一口径：视图只做「取 state → 调模型 → 画」，本层产出数据不产生副作用。
 * 契约（构建期内联进 bundle 工厂作用域）：
 *   · 零 import / 零 require / 零 Node API / **零顶层可执行语句**（会被内联到 bundle 顶部，
 *     顶层读 client.js 的 const 会撞 TDZ）；顶层只放函数声明与纯常量。
 *   · 入参全部显式，不读 `selection` / 不写设置 / 不发请求。
 *
 * 提供：
 *   · `workshopParseTags(json)`    ← 设置里的 `workshopTags`（JSON 串）→ 选中集合 { [tagName]: true }
 *   · `workshopSerializeTags(sel)` ← 选中集合 → 分组的 JSON（按组归类、组内 OR、组间 AND）
 *   · `workshopGroupsFromSelection(sel)` → `[[tag,...], ...]`（只含有选中项的组）
 *   · `workshopBuildQuery(...)`    → `/workshop/search` 的查询串（tag 按组 `a|b` 拼）
 *   · `workshopTypeLabel(type, isZh)` → 结果卡上的类型徽标文字
 *   · `workshopDedupeMerge(prev, next)` → 无限滚动 append 去重
 */

/** 结果卡类型徽标文字（中文经 weT 取词，英文回 Steam 原标签）。 */
function workshopTypeLabel(type, isZh) {
  if (!isZh) {
    const en = { scene: "Scene", video: "Video", web: "Web", gif: "GIF", application: "App", unknown: "Unknown" };
    return en[type] || "Unknown";
  }
  const zh = {
    scene: weT("场景"), video: weT("视频"), web: weT("网页"),
    gif: weT("GIF"), application: weT("程序"), unknown: weT("未知"),
  };
  return zh[type] || weT("未知");
}

/**
 * 把 Steam 工坊条目的「订阅数」（subscriptions，当前订阅人数，不是历史下载总量）
 * 折成卡片副行纯数字文案；副行只是人气指标，不宣称是下载量。
 * 纯函数、零 DOM：任何卡片（picker / 侧栏）都只调它取文案，格式化规则只此一处。
 *
 * 规则：只做千分位（en-US，跨环境一致），不带任何单位文字 —— 卡片副行 = 图标 + 数字，
 * 用户明确只要「单纯图标和数字」。缺失（undefined / null）/ 非有限数 / 0 / 负数 → 空串
 * （空串 = 不渲染该行，卡片高度 / 渐变条布局不受影响）。
 */
function workshopSubscribeCount(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "";
  return Math.round(v).toLocaleString("en-US");
}

/** 设置里的 `workshopTags`（JSON 串）→ 选中集合。坏数据一律当空集合（fail-open，不崩）。 */
function workshopParseTags(json) {
  const out = {};
  if (typeof json !== "string" || !json) return out;
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr)) return out;
    for (const group of arr) {
      if (!Array.isArray(group)) continue;
      for (const tag of group) {
        if (typeof tag === "string" && tag) out[tag] = true;
      }
    }
  } catch { /* ignore bad json */ }
  return out;
}

/**
 * 选中集合 → 按标签目录分组，只保留有选中项的组（组间 AND）。
 * `groups` 是 `WORKSHOP_TAG_GROUPS`（内联同作用域）。
 */
function workshopGroupsFromSelection(selection, groups) {
  const sel = selection || {};
  const result = [];
  const catalog = Array.isArray(groups) ? groups : [];
  for (const g of catalog) {
    const picked = g.tags.map((t) => t.name).filter((name) => sel[name]);
    if (picked.length) result.push(picked);
  }
  return result;
}

/** 选中集合 → 分组 JSON（落 `workshopTags` 用）。 */
function workshopSerializeTags(selection, groups) {
  return JSON.stringify(workshopGroupsFromSelection(selection, groups));
}

/**
 * 构造 `/workshop/search` 的查询串（不含前导 `?`）。
 * 参数：query / type / sort / days / page / tagGroups（`[[tag,...],...]`）。
 * 组内用 `|` 连接（宿主按 `tag` 参数重复、每个值按 `|` 拆组）。
 */
function workshopBuildQuery(p) {
  const params = [];
  const o = p || {};
  if (o.query) params.push("q=" + encodeURIComponent(o.query));
  if (o.type) params.push("type=" + encodeURIComponent(o.type));
  if (o.sort) params.push("sort=" + encodeURIComponent(o.sort));
  if (o.days != null && Number(o.days) > 0) params.push("days=" + Number(o.days));
  params.push("page=" + (Number(o.page) > 0 ? Number(o.page) : 1));
  const tagGroups = Array.isArray(o.tagGroups) ? o.tagGroups : [];
  for (const g of tagGroups) {
    if (Array.isArray(g) && g.length) params.push("tag=" + encodeURIComponent(g.join("|")));
  }
  const excluded = Array.isArray(o.excludedTags) ? o.excludedTags : [];
  for (const t of excluded) params.push("exclude=" + encodeURIComponent(t));
  return params.join("&");
}

/** 无限滚动 append：按 id 去重，保留先出现的顺序。 */
function workshopDedupeMerge(prev, next) {
  const out = Array.isArray(prev) ? prev.slice() : [];
  const seen = new Set(out.map((x) => String(x && x.id)));
  for (const it of (Array.isArray(next) ? next : [])) {
    const id = String(it && it.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(it);
  }
  return out;
}

/**
 * 已下载的创意工坊 itemId 集合：从库存里取 `up-dir-<itemId>` 形态的条目（下载产物落成
 * uploads/<itemId> ⇒ 枚举成 up-dir-<itemId>）。用于在工坊结果里打「已下载」标、禁用重复下载。
 * 入参是 `sel.inventory.wallpapers`（可空）。纯函数、零 DOM。
 */
function workshopDownloadedSet(wallpapers) {
  const set = new Set();
  for (const w of (Array.isArray(wallpapers) ? wallpapers : [])) {
    const id = String((w && w.id) || "");
    const m = /^up-dir-(\d+)$/.exec(id);
    if (m) set.add(m[1]);
  }
  return set;
}

/** 某工坊条目是否已下载（itemId 纯数字；也接受条目对象）。 */
function workshopIsDownloaded(item, downloadedSet) {
  const id = String(item && typeof item === "object" ? item.id : item);
  return Boolean(downloadedSet && downloadedSet.has(id));
}

/** 已下载工坊条目的本地壁纸 id（下载落成 uploads/<itemId> ⇒ 库存 id = up-dir-<itemId>）。 */
function workshopLocalId(item) {
  const id = String(item && typeof item === "object" ? item.id : item);
  return "up-dir-" + id;
}

/**
 * 选出卡片当前应该展示的下载任务：优先返回最新的**非终态**任务（排队/登录/下载/安装），
 * 否则返回最新的终态任务（done/failed），没有返回 null。
 * 后端 list() 按 id 升序（最旧在前），直接 `.find()` 会让旧终态遮蔽新活跃任务。
 */
function workshopFindCardTask(item, tasks) {
  const id = String(item && typeof item === "object" ? item.id : item);
  const arr = Array.isArray(tasks) ? tasks : [];
  let latestTerminal = null;
  for (let i = arr.length - 1; i >= 0; i--) {
    const x = arr[i];
    if (!x || String(x.itemId) !== id) continue;
    const st = String(x.status || "");
    if (st !== "done" && st !== "failed") return x;
    if (!latestTerminal) latestTerminal = x;
  }
  return latestTerminal;
}

/**
 * 某工坊条目当前的下载态快照（供卡片中央的实时进度条渲染）。纯函数、零 DOM。
 * 入参：条目 it、任务数组 tasks（sel.wsTasks）。
 * 返回：{ active:bool, status, pct:0-100, caption } —— active=true 表示正在下载/排队/安装，
 * 卡片应在其中央叠加圆角进度条；pct 供内层填充宽度。
 */
function workshopCardProgress(item, tasks) {
  const t = workshopFindCardTask(item, tasks);
  if (!t) return { active: false, status: "", pct: 0, caption: "" };
  const st = String(t.status || "");
  if (st === "done" || st === "failed") return { active: false, status: st, pct: 0, caption: "" };
  // 排队 / 登录阶段尚无真实百分比：进度条走不确定态（pct=0，靠 CSS 动画交代"进行中"）。
  let pct = Number(t.progress);
  if (!Number.isFinite(pct)) pct = 0;
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  return { active: true, status: st, pct, caption: st };
}

/**
 * 「本机未保存密码，下载时会再次要求输入」这条提醒该不该出现。
 *
 * 判据是**有没有可复用的登录态**，不是有没有密码：扫码登录本来就不存密码
 * （`passwordSaved=false`），但 DD 的 `account.config` 仍在 ⇒ 下载免密。
 * `tokenFile` 是宿主对“隔离存储里真有 token”的实锤；`token`/`hasToken` 只是配置文件
 * 里的声明，可能过期（token 被删了仍为 true）。只有“既没密码、也没有 token 文件”才真的
 * 会在下载时再要一次密码 —— 那也是密码登录 + DPAPI 不可用且 token 没留下的场景。
 */
function needsPasswordHint(cred) {
  if (!cred || cred.configured === false) return false;
  if (cred.passwordSaved !== false) return false;
  // 旧宿主还没有 tokenFile 字段（客户端先刷新、宿主没重启的短暂混态）：退回 hasToken
  // 这个“声明”，否则刷新后仍会看到自相矛盾的提示，让人以为没修好。
  if (cred.tokenFile === undefined) return cred.hasToken !== true;
  return cred.tokenFile !== true;
}

/** 字节数格式化（空/零返回空串）。 */
function workshopFormatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
  if (n >= 1024) return Math.round(n / 1024) + " KB";
  return Math.round(n) + " B";
}

/** 估算速率格式化（KB/s–MB/s；无速率返回空串）。 */
function workshopFormatSpeed(bps) {
  const s = workshopFormatBytes(bps);
  return s ? s + "/s" : "";
}

/** 耗时格式化（ms → 12s / 1m08s）。 */
function workshopFormatDuration(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v < 1000) return "";
  const sec = Math.floor(v / 1000);
  if (sec < 60) return sec + "s";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + "m" + (s < 10 ? "0" : "") + s + "s";
}

/** CellID 归一化：只保留 0–5 位数字，空串表示自动选择节点。 */
function workshopNormalizeCellId(val) {
  return String(val == null ? "" : val).replace(/\D+/g, "").slice(0, 5);
}
