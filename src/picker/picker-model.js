/**
 * picker-model.js — 壁纸选择器的**模型层**：过滤判定 + 派生数据 + 分页切片。
 *
 * 为什么单独一个文件：过滤谓词、派生数据与分页切片是**同一套语义**（什么算可播放 /
 * 什么被过滤掉 / 每页几张），并且被网格、两个下拉的计数、隐藏页、轮换编辑器与选择校验共用。
 * 把它们留在组件里，改一处过滤就要同时摸五处，天然会长出第二个真源。
 * 因此组件体只做「取 state → 调模型 → 画」，模型可以脱离 DOM 与 React 单测。
 *
 * 契约（构建期由 scripts/build-client.mjs 内联进 bundle 的工厂作用域，"外部作用域"=
 * 同一 prelude / src/client.js 的顶层）：
 *   · **纯函数 + 显式入参**：不读 `selection`、不读任何模块级可变状态 —— 隐藏集合与两个
 *     过滤档都从入参进。同一份输入永远得到同一份输出，"什么被过滤掉"不再隐含在全局里。
 *   · **零 DOM / 零 emit / 零 setSetting / 零定时器 / 零 fetch**：本层的产物是数据，
 *     不是副作用。写设置、落盘与重渲染都是调用点（client.js / media-prep.js）的职责。
 *   · **浏览器安全**：无 import / require / Node API。
 *   · **不得有顶层可执行语句**：本文件被内联到 bundle 顶部，顶层读 client.js 的 `const`
 *     会撞 TDZ；顶层只放函数声明与纯常量（两条正则 + 每页张数）。
 *
 * API：
 *   `pickerModel(input)` —— input：
 *     · `wallpapers`    库存数组（`selection.inventory.wallpapers`）
 *     · `hiddenIds`     隐藏集合（`selection.hiddenIds`）；缺省视作空集合
 *     · `search`        搜索原文（缺省 / 空串 = 不过滤；内部 trim + 小写）
 *     · `ratingFilter`  内容分级档（`"all" | "everyone" | "pg13" | "mature" | "unrated"`）
 *     · `typeFilter`    类型勾选集合（数组；字符串 `"all"` / 具体档仅旧档读兜底）
 *     · `page` / `hiddenPage` / `editorPage`  各列表的页号（可越界，内部 clamp）
 *   返回：
 *     · `query`          归一化后的查询串（`""` = 不过滤）—— 视图的"没有匹配「…」"空态
 *                        也按同一份归一化结果判分支，所以它随模型一起出去，不再让调用点
 *                        抄一遍 trim + toLowerCase
 *     · `playableList`   网格列表：可轮换 ∧ 未隐藏 ∧ 标题命中搜索
 *     · `basePlayable`   两个下拉计数的底数：可播放类型 ∧ 未隐藏（**不含**搜索与两级过滤）
 *     · `ratingCounts`   `{ everyone, pg13, mature, unrated }`，`basePlayable` 的单遍聚合
 *     · `typeCounts`     `{ video, web, image, scene }`，同上
 *     · `editorList`     轮换编辑器候选：可轮换 ∧ 未隐藏（不受搜索影响）
 *     · `hiddenList`     已隐藏列表（保持库存顺序）
 *     · `normalPage` / `hiddenPageView` / `editorPageView`
 *                        依次为 `playableList` / `hiddenList` / `editorList` 的当页切片
 *   每个 page view = `{ items, page, pages }`：`pages >= 1`，`page` 已 clamp 到 `[0, pages-1]`
 *   （列表缩短时页号自动回落，调用点不必自己纠偏）。
 *
 *   `pageSlice(list, page)`、`playableWallpapers(...)`、`hiddenWallpapers(...)` 与六个判定
 *   谓词各自也是本模块的公开入口（调用点按需直取，不必绕 `pickerModel`）。
 *
 * **哪些东西不属于本层**：
 *   · 「✕ 关闭」卡由**视图**渲染（它是网格里的一张卡，但不是任何列表的元素）；
 *   · 分页器的「上一页 / 下一页」那一行（`pagerRow`）是视图；
 *   · 隐藏 / 恢复 / 落盘 / 页号改写是处理器的事，本层只读入参里的页号、不回写。
 */

// ── 内容分级：复刻 Wallpaper Engine 自己的分类（project.json `contentrating`）────
// "Everyone" (G) / "PG13" / "Mature" (R)；没有该字段的项目算「未分级」。匹配大小写
// 不敏感并接受常见拼写，好让别的本地副本行为一致。
//
// 过滤档是**勾选集合**（像 WE 本身的多档勾选）：勾上的档才允许
// 出现在列表、轮播与播放里，组合完全自由（含"只勾成人"这种纯 R18 用法）。
//   · 空集合 / 非数组 / 认不得的值一律 fail-closed（判不匹配）—— 免得脏档把成人内容放出来；
//   · 旧的单档枚举只作为**读兜底**（旧预设、手改 config 不走迁移那一层），映射成等价集合：
//     'all' ⇒ 四档全勾，'everyone'/'pg13'/'mature' ⇒ 它及其更低的档，'unrated' ⇒ 仅未分级。
const ADULT_RATING_PATTERN = /^(mature|adult|adultonly|18\+|r18)$/i;
const PG13_RATING_PATTERN = /^(pg13|pg-13|pg ?13|questionable)$/i;

// 合法分级档（规范顺序；与 lib/settings-schema.js 的 RATING_TIER_VALUES 同一张表，
// 守卫 test/verify-picker-model.mjs 对账两处）。
const RATING_TIERS = ['everyone', 'pg13', 'mature', 'unrated'];
// 类型档的规范顺序（v8 起 typeFilter 也是勾选集合；顺序即消毒后的存档顺序）。
const TYPE_TIERS = ['video', 'web', 'image', 'scene'];

function isUploadedWallpaper(w) {
  return Boolean(w && w.id && w.id.indexOf("up-") === 0);
}

// 存储位置里的 WE 项目目录（project.json + scene.pkg/…，id 前缀 up-dir-）。与单文件
// 上传同属「用户自己的内容」（ratingOf 的宽松分级、隐藏/轮转都适用），但不是「上传」、
// 也没有可移除的文件（/remove 只解析 up-*.ext）——上传管理列表与计数须把它们排除，
// 否则会出现点「移除」却删不掉的幽灵条目。
function isDirWallpaper(w) {
  return Boolean(w && w.id && w.id.indexOf("up-dir-") === 0);
}

// 壁纸来源：只回答「这个条目是谁的文件」，不参与删除决策（删除看 inventory 的 own）。
//   up-dir-* = 插件下载的工坊副本；up-* = 本地导入；纯数字 = Steam 工坊订阅；其余 = WE 本地。
// 两处界面共用这一份（设置页卡片角标 / 侧边栏快捷面板的行与卡片）。
function wallpaperSourceOf(w) {
  if (w && w.own === true) return String(w.id).indexOf("up-dir-") === 0 ? "download" : "import";
  return /^\d+$/.test(String(w && w.id)) ? "steam" : "we";
}

// 文案按「两轴」写：工坊条目额外说明**谁的副本**（本插件下载的 / Steam 托管的），
// 本地与内置各自只有一个归属。视觉上再按「可不可删」分级（实心 vs 描边），
// 与删除键的存在性一致 —— 同一张工坊壁纸可能在库里出现两条（订阅一份 + 插件又下一份），
// 这枚徽章就是用来区分它们的。
function wallpaperSourceLabel(w) {
  switch (wallpaperSourceOf(w)) {
    case "download": return weT("工坊 · 本插件");
    case "import": return weT("本地文件");
    case "steam": return weT("工坊 · Steam");
    default: return weT("WE 内置");
  }
}

function ratingOf(w) {
  const rating = typeof w.contentrating === "string" ? w.contentrating.trim() : "";
  // 自上传壁纸没有标注分级时按 Everyone 处理。用户自己的文件不该被默认的
  // 「Everyone」过滤挡在门外 —— uploads/.meta.json 从不写 contentrating，把这种条目
  // 算成「未分级」会让默认过滤下所有自上传壁纸既不出现在网格里，也无法被选中：
  // 上传接口自动应用新 id 时 applySelection 直接拒绝，壁纸层空白、播放按钮因
  // !sel.url 变灰 —— 表现就是「视频壁纸不能播放，也没有继续按钮」。显式写了
  // G / PG13 / R 的照读，成人内容依然会被过滤。
  if (!rating) return isUploadedWallpaper(w) ? "everyone" : "unrated";
  if (/^(everyone|general|g)$/i.test(rating)) return "everyone";
  if (PG13_RATING_PATTERN.test(rating)) return "pg13";
  if (ADULT_RATING_PATTERN.test(rating)) return "mature";
  return "unrated";
}

// 勾选集合 → 允许档的集合。非数组 / 空 / 全垃圾 ⇒ null（调用方 fail-closed）。
// 字符串只在这里做**旧档读兜底**：写入路径永远是数组（设置 v7 + 迁移）。
function ratingAllowSet(allow) {
  if (typeof allow === "string") {
    if (allow === "all") return new Set(RATING_TIERS);
    const legacy = { everyone: ["everyone"], pg13: ["everyone", "pg13"], mature: ["everyone", "pg13", "mature"], unrated: ["unrated"] };
    const mapped = legacy[allow];
    return mapped ? new Set(mapped) : null;
  }
  if (!Array.isArray(allow)) return null;
  const set = new Set(allow.filter((tier) => RATING_TIERS.indexOf(tier) !== -1));
  return set.size ? set : null;
}

function matchesRatingFilter(w, allow) {
  const set = ratingAllowSet(allow);
  if (!set) return false; // 空集合 / 非法 ⇒ fail-closed
  return set.has(ratingOf(w));
}

// 类型档的集合视图：字符串只作旧档读兜底（'all' = 四档全勾、具体档 = 仅那一档），
// 数组按白名单过滤；空集 / 非法 ⇒ null（fail-closed）。
function typeAllowSet(allow) {
  if (typeof allow === "string") {
    if (allow === "all") return new Set(TYPE_TIERS);
    return TYPE_TIERS.indexOf(allow) !== -1 ? new Set([allow]) : null;
  }
  if (!Array.isArray(allow)) return null;
  const set = new Set(allow.filter((tier) => TYPE_TIERS.indexOf(tier) !== -1));
  return set.size ? set : null;
}

function matchesTypeFilter(w, allow) {
  const set = typeAllowSet(allow);
  if (!set) return false; // 空集合 / 非法 ⇒ fail-closed
  return set.has(w.type);
}

/**
 * 壁纸方向：'landscape' / 'portrait' / ''（正方形或尺寸未知）。
 * 尺寸由宿主从图片文件头 / MP4 tkhd 读出；scene/web 没有"原生方向" ⇒ 空串。
 */
function orientationOf(w) {
  const width = Number(w && w.width);
  const height = Number(w && w.height);
  if (!(width > 0) || !(height > 0) || width === height) return "";
  return width > height ? "landscape" : "portrait";
}

/** 'all'（或非法值）放行所有条目；横/竖档只放行**能确定且匹配**的方向。 */
function matchesOrientationFilter(w, filter) {
  if (filter !== "landscape" && filter !== "portrait") return true;
  return orientationOf(w) === filter;
}

/**
 * 「文件夹」筛选：`folderFilter` 是 Wallpaper Engine 某个「已安装」文件夹的 id，
 * `"all"`（或缺省）= 不筛。成员集合由**调用点**从宿主清单的 `folders` 树里取
 * （`folderWallpaperIds`）—— 本层只收一份 id 数组，不读清单、不读 `selection`。
 *
 * 效力与 rating/type **不同**：它只收窄选择器网格（用户在看什么），不写进轮播候选
 * 与播放闸门 —— 换一个文件夹看一眼，不应该把正在播的壁纸或自动轮播改掉。
 */
function matchesFolderFilter(w, folderFilter, folderWallpaperIds) {
  if (!folderFilter || folderFilter === "all") return true;
  if (!Array.isArray(folderWallpaperIds)) return false;
  return folderWallpaperIds.indexOf(w.id) >= 0;
}

function isPlayableType(w) {
  // "image" = user-uploaded still image (custom uploads, id prefix "up-").
  // "scene" = WE scene wallpaper — usable as a still image when the host served
  // a frameUrl (a GPU frame the live render page backfilled, or the user-imported
  // custom frame; there is no texture extraction).
  if (!w) return false;
  if (w.playable && (w.type === "video" || w.type === "web" || w.type === "image")) return true;
  return w.type === "scene" && Boolean(w.frameUrl);
}

/**
 * 现有视频是否超过当前「单文件上限」：只拦视频（上传路由的限额针对单文件，场景包不参与）。
 * 旧库存没有 sizeBytes ⇒ 视为未知并放行；宿主新清单会给视频带真实字节数。
 */
function uploadOverLimit(w, maxUploadBytes) {
  if (!w || w.type !== "video") return false;
  if (w.sizeBytes === null || w.sizeBytes === undefined) return false;
  const bytes = Number(w.sizeBytes);
  const max = Number(maxUploadBytes);
  return Number.isFinite(bytes) && Number.isFinite(max) && bytes > max;
}

function isRotatableWallpaper(w, ratingFilter, typeFilter, maxUploadBytes) {
  return isPlayableType(w) && !uploadOverLimit(w, maxUploadBytes)
    && matchesRatingFilter(w, ratingFilter) && matchesTypeFilter(w, typeFilter);
}

// 「正在应用的壁纸可以继续播」判据：可播放 ∧ 分级闸门，**不过滤类型**。过滤档分两种
// 效力 —— 分级是内容闸门（拦播放），类型档只筛列表与轮播候选（快捷面板与设置页**共用
// 同一个 `typeFilter`**）；把类型档写进播放闸门就会出现「一切过滤档，正在播的壁纸被干掉」。
function keepPlayingWallpaper(w, ratingFilter, maxUploadBytes) {
  return Boolean(w) && isPlayableType(w) && !uploadOverLimit(w, maxUploadBytes)
    && matchesRatingFilter(w, ratingFilter);
}

// 轮播成员 / 「下一张」的入选判据：只认「内容安全 ∧ 可播放」，
// **不认列表的类型档** —— 类型档只筛选择器网格的显示（切类型档不得改变
// 轮播成员，也不得改变「下一张」的池）。与 keepPlayingWallpaper 共用同一份判定，
// 免得轮播候选与播放闸门各长一个真源。
function isRotationEligible(w, ratingFilter, maxUploadBytes) {
  return keepPlayingWallpaper(w, ratingFilter, maxUploadBytes);
}

function isHiddenWallpaper(id, hiddenIds) {
  return Boolean(id) && hiddenIds.includes(id);
}

// 每页张数：大库存不能一次渲染全部卡片（每次 emit 几百张缩略图会让选择器卡住）。
const PICKER_PAGE_SIZE = 24;

function pageSlice(list, page) {
  const pages = Math.max(1, Math.ceil(list.length / PICKER_PAGE_SIZE));
  const p = Math.min(Math.max(0, page | 0), pages - 1);
  return { items: list.slice(p * PICKER_PAGE_SIZE, (p + 1) * PICKER_PAGE_SIZE), page: p, pages };
}

/** 可轮换列表：可播放类型 ∧ 命中两级过滤 ∧ 未隐藏（网格与轮换编辑器共用的那份）。 */
/**
 * 可轮换列表。
 * `ratingSet` / `typeSet` 是可选预计算集合：`pickerModelCompute` 一次算好传进来，
 * 避免每张壁纸都 `ratingAllowSet()` 一次（大库一次搜索 = 数千个 Set 分配）。
 * 不传时按原语义现场换算（公开调用点逐字不变）。
 */
function playableWallpapers(wallpapers, ratingFilter, typeFilter, hiddenIds, ratingSet, typeSet, maxUploadBytes) {
  const rSet = ratingSet !== undefined ? ratingSet : ratingAllowSet(ratingFilter);
  const tSet = typeSet !== undefined ? typeSet : typeAllowSet(typeFilter);
  return wallpapers.filter(
    (w) => isPlayableType(w) && !uploadOverLimit(w, maxUploadBytes)
      && rSet && rSet.has(ratingOf(w)) && tSet && tSet.has(w.type)
      && !isHiddenWallpaper(w.id, hiddenIds),
  );
}

/** 已隐藏列表（保持库存顺序）。 */
function hiddenWallpapers(wallpapers, hiddenIds) {
  return wallpapers.filter((w) => isHiddenWallpaper(w.id, hiddenIds));
}

function pickerModelCompute(input) {
  const list = input.wallpapers || [];
  const hiddenIds = input.hiddenIds || [];
  const ratingFilter = input.ratingFilter;
  const typeFilter = input.typeFilter;
  const orientationFilter = input.orientationFilter;
  // 两个过滤档的允许集合只算一次：下面每张壁纸都要查它们（2600 张库 × 每次搜索）。
  const ratingSet = ratingAllowSet(ratingFilter);
  const typeSet = typeAllowSet(typeFilter);
  const maxUploadBytes = input.uploadMaxBytes;
  const isRotatable = (w) => isPlayableType(w) && !uploadOverLimit(w, maxUploadBytes)
    && ratingSet && ratingSet.has(ratingOf(w))
    && typeSet && typeSet.has(w.type);
  // 标题搜索（选择器模态框）：在两级过滤之上再收窄可播放网格。大小写不敏感的**子串**匹配。
  const query = (input.search || "").trim().toLowerCase();
  // 只有可播放的 Video/Web/Image 才进网格 —— Scene/Application 不能嵌进 web UI，
  // 隐掉它们网格才有用。已隐藏（软删除）的壁纸离开这里去「已隐藏」区；两级过滤再收窄。
  const playableList = list.filter((w) =>
    isRotatable(w) && !isHiddenWallpaper(w.id, hiddenIds)
    && matchesFolderFilter(w, input.folderFilter, input.folderWallpaperIds)
    && matchesOrientationFilter(w, orientationFilter)
    && (!query || String(w.title || "").toLowerCase().indexOf(query) !== -1));
  // 两个过滤下拉的分档计数（可播放、未隐藏）：反映实际可用量，与当前生效的过滤无关。
  const basePlayable = list.filter((w) => isPlayableType(w) && !uploadOverLimit(w, maxUploadBytes)
    && !isHiddenWallpaper(w.id, hiddenIds));
  // 单遍聚合 —— 分档计数各刷一遍 basePlayable 是 10 次 O(n)（5 个分级档 + 5 个类型档）。
  const ratingCounts = { everyone: 0, pg13: 0, mature: 0, unrated: 0 };
  const typeCounts = { video: 0, web: 0, image: 0, scene: 0 };
  const orientationCounts = { landscape: 0, portrait: 0, unknown: 0 };
  for (const w of basePlayable) {
    const r = ratingOf(w);
    ratingCounts[r] = (ratingCounts[r] || 0) + 1;
    typeCounts[w.type] = (typeCounts[w.type] || 0) + 1;
    orientationCounts[orientationOf(w) || "unknown"] += 1;
  }
  const editorList = playableWallpapers(list, ratingFilter, typeFilter, hiddenIds, ratingSet, typeSet, maxUploadBytes);
  const hiddenList = hiddenWallpapers(list, hiddenIds);
  return {
    query,
    playableList,
    basePlayable,
    ratingCounts,
    typeCounts,
    orientationCounts,
    editorList,
    hiddenList,
    normalPage: pageSlice(playableList, input.page),
    hiddenPageView: pageSlice(hiddenList, input.hiddenPage),
    editorPageView: pageSlice(editorList, input.editorPage),
  };
}

/**
 * `pickerModel` 的单槽记忆化。
 *
 * 为什么：`pickerModel` 跑在设置页组件体里，每次 emit（改设置 / 搜索每键 / 切壁纸 /
 * 2s 工坊轮询 / applySelection 风暴）都会重算 4 遍 O(库存 2600) filter + 1 遍分档循环，
 * **且与当前页签无关**。它本身是纯函数（只读 input），所以按"输入引用 + 数组长度"缓存
 * 一次就够；`inventory.wallpapers` / 过滤数组在 `loadInventory` / `setSetting` 时是**整体
 * 替换**（不是原地改），`hiddenIds` 则有原地 push 的写路径 ⇒ 长度也纳入键。
 *
 * ⚠️ 单槽：两个调用方交替传不同 input 时退化为不缓存（正确性不受影响）。
 * ⚠️ 新增 input 字段时必须同步加进键；漏一个的失效形态是"面板读到旧值"。
 */
let pickerModelCache = null;

function pickerModel(input) {
  const hiddenIds = input.hiddenIds;
  const folderIds = input.folderWallpaperIds;
  const c = pickerModelCache;
  if (c
    && c.wallpapers === input.wallpapers
    && c.hiddenIds === hiddenIds
    && c.hiddenLen === (hiddenIds ? hiddenIds.length : 0)
    && c.search === input.search
    && c.ratingFilter === input.ratingFilter
    && c.typeFilter === input.typeFilter
    && c.uploadMaxBytes === input.uploadMaxBytes
    && c.folderFilter === input.folderFilter
    && c.folderIds === folderIds
    && c.folderLen === (folderIds ? folderIds.length : 0)
    && c.orientationFilter === input.orientationFilter
    && c.page === input.page
    && c.hiddenPage === input.hiddenPage
    && c.editorPage === input.editorPage) {
    return c.value;
  }
  const value = pickerModelCompute(input);
  pickerModelCache = {
    wallpapers: input.wallpapers, hiddenIds, hiddenLen: hiddenIds ? hiddenIds.length : 0,
    search: input.search, ratingFilter: input.ratingFilter, typeFilter: input.typeFilter,
    uploadMaxBytes: input.uploadMaxBytes,
    folderFilter: input.folderFilter, folderIds, folderLen: folderIds ? folderIds.length : 0,
    orientationFilter: input.orientationFilter,
    page: input.page, hiddenPage: input.hiddenPage, editorPage: input.editorPage,
    value,
  };
  return value;
}

export {
  isUploadedWallpaper,
  isDirWallpaper,
  ratingOf,
  matchesRatingFilter,
  matchesTypeFilter,
  matchesOrientationFilter,
  isPlayableType,
  isRotatableWallpaper,
  keepPlayingWallpaper,
  isRotationEligible,
  isHiddenWallpaper,
  PICKER_PAGE_SIZE,
  pageSlice,
  playableWallpapers,
  pickerModel,
};
