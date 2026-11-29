/**
 * handlers/workshop-handlers.js — 创意工坊视图的**处理器**（动作体），浏览器半边。
 *
 * 契约（构建期内联进 bundle 工厂作用域）：
 *   · 本文件不 import —— 函数体引用的 selection / setSetting / setTransient / emit / weT /
 *     apiJson / apiPostJson / apiDelete / loadInventory 等自由名由正文与其它内联模块提供。
 *   · 处理器是渲染器 ctx 的**供给方**：视图只读值 + 调这些，视图本身不写 selection / 不发请求。
 *   · 网络一律走 `apiJson / apiPostJson / apiDelete`（src/core/api-client.js 唯一出口）。
 *
 * 状态都放 `selection` 的**瞬态**字段（不落盘，除 `workshopSort/workshopQuery/workshopTags`
 * 三个 UI 记忆走 setSetting）。瞬态字段：
 *   `.wsTool`        工具状态（{supported,installed,version,license,source,…} | null）
 *   `.wsResults`     已加载条目数组
 *   `.wsTotal`       命中总数
 *   `.wsPage`        当前页
 *   `.wsHasMore`     是否还有下一页
 *   `.wsLoading`     搜索请求在途
 *   `.wsError`       最近一次错误文案
 *   `.wsTruncated`   标签组合被截断（结果不完整）
 *   `.wsTagSel`      选中标签集合 { [tagName]: true }
 *   `.wsFilterOpen`  标签筛选面板是否展开
 *   `.wsType`        类型过滤（"" / "scene" / "video" / "web" / "gif"）
 *   `.wsDays`        趋势时间范围（数字 | null）
 *   `.wsInstall`     工具安装进度 {running,phase,progress,message}
 *   `.wsTasks`       下载任务数组
 *   `.wsCred`        凭据状态 {configured, username}
 *   `.wsCredOpen`    凭据输入框是否展开
 *   `.wsCredError`   凭据保存错误
 *   `.wsSearchSeq`   搜索请求序号（丢弃过期响应）
 */

const WORKSHOP_SEARCH_URL = "/workshop/search";
const WORKSHOP_ITEM_URL = "/workshop/item";
const WORKSHOP_TOOL_URL = "/workshop/download-tool";
const WORKSHOP_TOOL_INSTALL_URL = "/workshop/download-tool/install";
const WORKSHOP_TOOL_PROGRESS_URL = "/workshop/download-tool/progress";
const WORKSHOP_CRED_URL = "/workshop/credentials";
const WORKSHOP_DOWNLOAD_URL = "/workshop/download";
const WORKSHOP_DOWNLOADS_URL = "/workshop/downloads";

let _wsPollTimer = null;
let _wsSearchTimer = null;

function wsIsZh() {
  return String(weLocaleId() || "").toLowerCase().startsWith("zh");
}

/** 进入创意工坊视图时调用一次：读工具状态 + 凭据状态 + 拉一次搜索 + 起轮询。 */
async function onEnterWorkshopView() {
  setTransient("modalView", "workshop");
  setTransient("batchMode", false);
  setTransient("batchSelected", []);
  emit();
  // 首次进入才初始化 UI 记忆（从设置读）
  if (!selection.wsTagSel) {
    setTransient("wsTagSel", typeof workshopParseTags === "function"
      ? workshopParseTags(selection.workshopTags) : {});
  }
  await Promise.all([wsRefreshTool(), wsRefreshCredentials()]);
  if (!Array.isArray(selection.wsResults)) setTransient("wsResults", []);
  if (!Array.isArray(selection.wsTasks)) setTransient("wsTasks", []);
  // 有结果就沿用，否则拉第一页
  if (selection.wsResults.length === 0) await wsSearch(true);
  wsStartPolling();
  emit();
}

/** 离开创意工坊视图（回到本地列表）时停轮询。 */
function onLeaveWorkshopView() {
  wsStopPolling();
}

/** 读工具状态。 */
async function wsRefreshTool() {
  const r = await apiJson(WORKSHOP_TOOL_URL, { parse: "always" });
  if (r.ok && r.data) setTransient("wsTool", r.data);
  else setTransient("wsTool", { supported: true, installed: false });
  emit();
}

/** 读凭据状态。 */
async function wsRefreshCredentials() {
  const r = await apiJson(WORKSHOP_CRED_URL, { parse: "always" });
  if (r.ok && r.data) setTransient("wsCred", r.data);
  else setTransient("wsCred", { configured: false, username: "" });
  emit();
}

/**
 * 搜索框**提交**（防抖 1000ms 后由输入框组件回调）。输入框本身用局部 state 即时回显，
 * 只有这里才写 setting + 触发 Steam 请求 —— 避免逐字写 store / 全量重渲染造成的卡顿。
 */
function onWorkshopSearchCommit(q) {
  const value = typeof q === "string" ? q : "";
  if (selection.workshopQuery === value) return; // 无变化不重复请求
  setSetting("workshopQuery", value);
  if (_wsSearchTimer) clearTimeout(_wsSearchTimer);
  _wsSearchTimer = setTimeout(() => { _wsSearchTimer = null; wsSearch(true); }, 1000);
}

/** 换排序。 */
function onWorkshopSortChange(e) {
  const v = (e && e.target && e.target.value) || "trend";
  setSetting("workshopSort", v);
  wsSearch(true);
}

/** 换类型过滤。 */
function onWorkshopTypeChange(value) {
  setTransient("wsType", value || "");
  wsSearch(true);
}

/** 换趋势范围。 */
function onWorkshopDaysChange(value) {
  setTransient("wsDays", value != null && Number(value) > 0 ? Number(value) : null);
  wsSearch(true);
}

/** 展开/收起标签筛选面板。 */
function onWorkshopToggleFilter() {
  setTransient("wsFilterOpen", !selection.wsFilterOpen);
  emit();
}

/** 点某个标签：切换选中态并重新搜索。 */
function onWorkshopTagToggle(tagName) {
  const sel = Object.assign({}, selection.wsTagSel || {});
  if (sel[tagName]) delete sel[tagName];
  else sel[tagName] = true;
  setTransient("wsTagSel", sel);
  setSetting("workshopTags", typeof workshopSerializeTags === "function"
    ? workshopSerializeTags(sel, WORKSHOP_TAG_GROUPS) : JSON.stringify([]));
  wsSearch(true);
}

/** 清空所有标签筛选。 */
function onWorkshopClearTags() {
  setTransient("wsTagSel", {});
  setSetting("workshopTags", "[]");
  wsSearch(true);
}

/** 重置全部筛选（抽屉「重置 N」）：清标签 + 排序回 trend + 时间回全部，然后重搜。 */
function onWorkshopResetFilters() {
  setTransient("wsTagSel", {});
  setSetting("workshopTags", "[]");
  setSetting("workshopSort", "trend");
  setTransient("wsDays", null);
  setTransient("wsType", "");
  wsSearch(true);
}

/** 搜索：reset=true 从第 1 页重来；false = 加载下一页 append。 */
async function wsSearch(reset) {
  const seq = (selection.wsSearchSeq || 0) + 1;
  setTransient("wsSearchSeq", seq);
  setTransient("wsLoading", true);
  setTransient("wsError", "");
  emit();
  const page = reset ? 1 : (selection.wsPage || 1) + 1;
  const tagGroups = typeof workshopGroupsFromSelection === "function"
    ? workshopGroupsFromSelection(selection.wsTagSel || {}, WORKSHOP_TAG_GROUPS) : [];
  const qs = typeof workshopBuildQuery === "function"
    ? workshopBuildQuery({
        query: selection.workshopQuery || "",
        type: selection.wsType || "",
        sort: selection.workshopSort || "trend",
        days: selection.wsDays,
        page,
        tagGroups,
      })
    : "page=" + page;
  const r = await apiJson(WORKSHOP_SEARCH_URL + "?" + qs, { parse: "always" });
  // 过期响应（用户又搜了新的）直接丢弃。
  if (selection.wsSearchSeq !== seq) return;
  setTransient("wsLoading", false);
  if (!r.ok || !r.data) {
    setTransient("wsError", weT("搜索失败：{error}", { error: weT((r.data && r.data.error) || r.error || weT("网络错误")) }));
    emit();
    return;
  }
  const data = r.data;
  const items = Array.isArray(data.items) ? data.items : [];
  if (reset) setTransient("wsResults", items);
  else setTransient("wsResults", typeof workshopDedupeMerge === "function"
    ? workshopDedupeMerge(selection.wsResults, items) : (selection.wsResults || []).concat(items));
  setTransient("wsPage", page);
  setTransient("wsTotal", data.total || 0);
  setTransient("wsHasMore", Boolean(data.hasMore));
  setTransient("wsTruncated", Boolean(data.truncated));
  emit();
}

/** 「加载更多」按钮。 */
function onWorkshopLoadMore() {
  if (selection.wsLoading || !selection.wsHasMore) return;
  wsSearch(false);
}

/** 下载工具引导安装。 */
async function onWorkshopInstallTool() {
  setTransient("wsInstall", { running: true, phase: "download", progress: 0, message: weT("正在下载…") });
  emit();
  // 起轮询读进度
  const poll = setInterval(async () => {
    const pr = await apiJson(WORKSHOP_TOOL_PROGRESS_URL, { parse: "always" });
    if (pr.ok && pr.data) {
      setTransient("wsInstall", pr.data);
      emit();
      if (!pr.data.running) {
        clearInterval(poll);
        await wsRefreshTool();
      }
    }
  }, 500);
  const r = await apiPostJson(WORKSHOP_TOOL_INSTALL_URL, {});
  clearInterval(poll);
  if (!r.ok) {
    setTransient("wsInstall", { running: false, phase: "failed", progress: 0, message: weT((r.data && r.data.error) || r.error || "安装失败") });
  }
  await wsRefreshTool();
  emit();
}

/** 打开凭据输入框。 */
function onWorkshopOpenCredentials() {
  setTransient("wsCredOpen", true);
  setTransient("wsCredError", "");
  emit();
}
function onWorkshopCloseCredentials() {
  setTransient("wsCredOpen", false);
  setTransient("wsCredError", "");
  emit();
}

/** 保存凭据（用户名 + 密码）。 */
async function onWorkshopSaveCredentials(username, password) {
  const r = await apiPostJson(WORKSHOP_CRED_URL, { username, password });
  if (!r.ok) {
    setTransient("wsCredError", weT((r.data && r.data.error) || r.error || weT("保存失败")));
    emit();
    return;
  }
  setTransient("wsCredOpen", false);
  setTransient("wsCredError", "");
  await wsRefreshCredentials();
}

/** 清除凭据。 */
async function onWorkshopClearCredentials() {
  await apiDelete(WORKSHOP_CRED_URL);
  await wsRefreshCredentials();
}

/** 下载某张工坊壁纸：先确认工具已装 + 凭据已备，再入队。 */
async function onWorkshopDownload(item) {
  const tool = selection.wsTool || {};
  if (!tool.installed) {
    setTransient("wsError", weT("请先在上方「下载工具」处安装 DepotDownloader"));
    emit();
    return;
  }
  const cred = selection.wsCred || {};
  if (!cred.configured) {
    setTransient("wsError", weT("请先填写 Steam 账号（用户名 + 密码）"));
    setTransient("wsCredOpen", true);
    emit();
    return;
  }
  const r = await apiPostJson(WORKSHOP_DOWNLOAD_URL, {
    itemId: String(item && item.id), title: item && item.title,
  });
  if (!r.ok) {
    setTransient("wsError", weT("入队失败：{error}", { error: weT((r.data && r.data.error) || r.error || "") }));
    emit();
    return;
  }
  setTransient("wsError", "");
  emit();
  wsStartPolling();
}

/** 任务控制：cancel / retry / remove。 */
async function onWorkshopTaskAction(action, id) {
  await apiPostJson(WORKSHOP_DOWNLOADS_URL + "/" + action, { id });
  await wsPollTasks();
}

/** 提交 Steam Guard 验证码。 */
async function onWorkshopSubmitGuard(id, code) {
  await apiPostJson(WORKSHOP_DOWNLOADS_URL + "/guard", { id, code });
  await wsPollTasks();
}

/** 拉一次任务列表；有完成任务则刷新库存。 */
async function wsPollTasks() {
  const r = await apiJson(WORKSHOP_DOWNLOADS_URL, { parse: "always" });
  if (!r.ok || !r.data) return;
  const tasks = Array.isArray(r.data.tasks) ? r.data.tasks : [];
  const hadDone = (selection.wsTasks || []).some((t) => t.status === "done");
  const nowDone = tasks.filter((t) => t.status === "done");
  setTransient("wsTasks", tasks);
  emit();
  // 新完成的（数量增加）⇒ 刷新本地库存，让下载的壁纸立刻出现在列表。
  if (nowDone.length > (hadDone ? 1 : 0) || (nowDone.length > 0 && !hadDone)) {
    if (typeof loadInventory === "function") { try { await loadInventory(); } catch { /* ignore */ } }
  }
}

function wsStartPolling() {
  wsStopPolling();
  _wsPollTimer = setInterval(() => { wsPollTasks().catch(() => {}); }, 2000);
  wsPollTasks().catch(() => {});
}
function wsStopPolling() {
  if (_wsPollTimer) { clearInterval(_wsPollTimer); _wsPollTimer = null; }
}
