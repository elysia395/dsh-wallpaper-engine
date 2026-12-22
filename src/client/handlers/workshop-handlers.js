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
 *   `.wsLoginOpen`   登录面板是否展开（扫码为主 / 密码备用）
 *   `.wsQr`          扫码会话 {status, qr:[行], username, error}
 *   `.wsPwLogin`     账密登录会话 {status, guard, statusText, username, error}
 *   `.wsCredError`   凭据保存错误
 *   `.wsSearchSeq`   搜索请求序号（丢弃过期响应）
 */

const WORKSHOP_SEARCH_URL = "/workshop/search";
const WORKSHOP_TOOL_URL = "/workshop/download-tool";
const WORKSHOP_TOOL_INSTALL_URL = "/workshop/download-tool/install";
const WORKSHOP_TOOL_PROGRESS_URL = "/workshop/download-tool/progress";
const WORKSHOP_CRED_URL = "/workshop/credentials";
const WORKSHOP_QR_START_URL = "/workshop/login/qr/start";
const WORKSHOP_QR_STATUS_URL = "/workshop/login/qr/status";
const WORKSHOP_QR_CANCEL_URL = "/workshop/login/qr/cancel";
const WORKSHOP_QR_CONSOLE_URL = "/workshop/login/qr/console";
const WORKSHOP_PW_START_URL = "/workshop/login/password/start";
const WORKSHOP_PW_STATUS_URL = "/workshop/login/password/status";
const WORKSHOP_PW_GUARD_URL = "/workshop/login/password/guard";
const WORKSHOP_PW_CANCEL_URL = "/workshop/login/password/cancel";
const WORKSHOP_DOWNLOAD_URL = "/workshop/download";
const WORKSHOP_DOWNLOADS_URL = "/workshop/downloads";

let _wsPollTimer = null;
let _wsPollIntervalMs = 0;
let _wsPollSeq = 0;
let _wsPollInFlight = false;
let _wsLastTasksSig = "";
let _wsDoneInitialized = false;
const _wsDoneIds = new Set();
const _wsEnqueueInFlight = new Set();
const _wsTaskActionInFlight = new Set();
const WORKSHOP_POLL_TIMEOUT_MS = 8000;
// 同一条任务轮询可以被两个视图同时认领（设置页工坊 + 侧栏工坊）。用集合而不是单个
// owner 字符串：后开的那一方不会因为前一方离开而被误停；只有集合空了才真正停表。
const _wsPollOwners = new Set();
// 进入/离开的代次：进工坊的初始化链有 await（工具 / 凭据 / 首屏搜索），期间用户可能
// 已经切走。离开时只 +1 自己 owner 的代次，别把另一个视图的进入流程一起作废。
const _wsEnterSeq = new Map();
let _wsSearchTimer = null;

function wsOwnerId(owner) {
  return owner || "settings";
}

function bumpWsEnterSeq(owner) {
  const id = wsOwnerId(owner);
  const next = (_wsEnterSeq.get(id) || 0) + 1;
  _wsEnterSeq.set(id, next);
  return next;
}

/** 进入创意工坊视图时调用一次：读工具状态 + 凭据状态 + 拉一次搜索 + 起轮询。
 *  `owner` 让侧栏档与设置页档各自认领同一条轮询（缺省 = 设置页）：某一方收起时
 *  只撤销自己的认领，不把另一方正在看的下载进度停掉。 */
async function onEnterWorkshopView(owner) {
  const ownerId = wsOwnerId(owner);
  const seq = bumpWsEnterSeq(ownerId);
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
  if (seq !== _wsEnterSeq.get(ownerId)) return; // 初始化期间已离开：不要再用迟到的结果改状态
  if (!Array.isArray(selection.wsResults)) setTransient("wsResults", []);
  if (!Array.isArray(selection.wsTasks)) setTransient("wsTasks", []);
  // 有结果就沿用，否则拉第一页
  if (selection.wsResults.length === 0) await wsSearch(true);
  if (seq !== _wsEnterSeq.get(ownerId)) return; // 搜索期间已离开：迟到的那次启动会把轮询又漏在后台
  wsStartPolling(ownerId);
  emit();
}

/** 离开创意工坊视图（回到本地列表）时停轮询（任务轮询 + 扫码轮询都停，避免后台空转）。
 *  带 owner = 只撤销自己那一路；不带 owner = 强制全停（仅卸载使用）。 */
function onLeaveWorkshopView(owner) {
  if (owner) {
    bumpWsEnterSeq(owner);
    wsStopPolling(owner);
    // 扫码轮询是单例：还有另一个工坊视图开着时不要替它停掉。
    if (_wsPollOwners.size === 0) {
      _wsStopQrPoll();
      _wsStopPwPoll();
      try { apiPostJson(WORKSHOP_PW_CANCEL_URL, {}).catch(() => {}); } catch { /* ignore */ }
    }
    return;
  }
  _wsEnterSeq.clear();
  wsStopPolling();
  _wsStopQrPoll();
  _wsStopPwPoll();
  try { apiPostJson(WORKSHOP_PW_CANCEL_URL, {}).catch(() => {}); } catch { /* ignore */ }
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
/**
 * 安装 / 修复 DepotDownloader。
 *   mode: 'direct' 直连 / 'auto' 国内加速（直连不通自动替换可用的加速前缀）/ 默认 auto
 *   opts.force: true = 修复（已装也强制重下重装）
 */
async function onWorkshopInstallTool(mode, opts) {
  const o = opts || {};
  setTransient("wsInstall", { running: true, phase: "download", progress: 0, message: weT("正在下载…") });
  emit();
  // 安装是**长任务**（下载 ~75MB + 解压）。成败**以进度轮询为准**，不依赖那条长 POST 的响应
  // —— 某些部署下宿主/反代可能掐断长响应，导致 POST 返回失败但服务端其实装好了（假失败）。
  // 所以：POST 只负责「启动」，结果由 poll 的 phase（done / failed）裁决。
  let settled = false;
  const finish = async (ok, message) => {
    if (settled) return;
    settled = true;
    if (ok) setTransient("wsInstall", { running: false, phase: "done", progress: 100, message: weT("安装完成") });
    else setTransient("wsInstall", { running: false, phase: "failed", progress: 0, message: message || weT("安装失败") });
    await wsRefreshTool();
    emit();
  };
  const poll = setInterval(async () => {
    if (settled) { clearInterval(poll); return; }
    const pr = await apiJson(WORKSHOP_TOOL_PROGRESS_URL, { parse: "always" });
    if (!(pr.ok && pr.data)) return;
    setTransient("wsInstall", pr.data);
    emit();
    if (!pr.data.running) {
      clearInterval(poll);
      if (pr.data.phase === "done") await finish(true);
      else if (pr.data.phase === "failed") await finish(false, pr.data.message);
      // phase 仍为 idle/download 但 running=false（刚启动瞬时）⇒ 继续等下一拍
    }
  }, 500);
  // 启动安装（不 await 其结果：结果交给 poll）。失败响应只在「确实没启动起来」时补充错误。
  apiPostJson(WORKSHOP_TOOL_INSTALL_URL, { mode: mode || "auto", force: Boolean(o.force) })
    .then(async (r) => {
      if (!r.ok && !settled) {
        // 启动被拒（如 409 已在安装中）：给 poll 一点时间确认服务端真实状态，避免误报。
        setTimeout(async () => {
          if (settled) return;
          const pr = await apiJson(WORKSHOP_TOOL_PROGRESS_URL, { parse: "always" });
          if (pr.ok && pr.data && !pr.data.running && pr.data.phase === "failed") {
            clearInterval(poll);
            await finish(false, (r.data && r.data.error) || pr.data.message || weT("安装失败"));
          }
        }, 1200);
      }
    })
    .catch(() => { /* 网络层失败留给 poll 裁决 */ });
  // 看门狗：若 4s 内轮询从未看到 running（POST 根本没到服务端 / 服务端未启动），判失败提示重试。
  setTimeout(async () => {
    if (settled) return;
    const pr = await apiJson(WORKSHOP_TOOL_PROGRESS_URL, { parse: "always" });
    if (pr.ok && pr.data && pr.data.running) return; // 已启动，正常等 poll 收尾
    if (!settled) { clearInterval(poll); await finish(false, (pr.ok && pr.data && pr.data.message) || weT("安装未能启动，请重试")); }
  }, 4000);
}

/** 修复工具：强制重下重装。默认沿用上次用的下载通道（直连/国内加速），没有则 auto。 */
function onWorkshopRepairTool() {
  const tool = selection.wsTool || {};
  const mode = tool.lastMode === "direct" ? "direct" : "auto";
  return onWorkshopInstallTool(mode, { force: true });
}

/** 打开登录面板：默认直接发起扫码登录（密码作为备用入口）。 */
function onWorkshopOpenCredentials() {
  setTransient("wsLoginOpen", true);
  setTransient("wsCredError", "");
  emit();
  onWorkshopQrStart();
}
/** 关闭登录面板（顺带取消进行中的扫码会话，避免 DD 子进程常驻）。 */
function onWorkshopCloseCredentials() {
  setTransient("wsLoginOpen", false);
  setTransient("wsCredError", "");
  onWorkshopQrCancel();
  onWorkshopPasswordCancel();
  emit();
}

// ── 扫码登录（DD 原生 -qr）：start 启动 / 轮询 status / cancel 取消 ────────────
let _wsQrTimer = null;

function _wsStopQrPoll() {
  if (_wsQrTimer) { clearTimeout(_wsQrTimer); _wsQrTimer = null; }
}

/** 启动扫码会话：拿到二维码方块图交渲染器，并起轮询查登录结果。 */
async function onWorkshopQrStart() {
  _wsStopQrPoll();
  _wsStopPwPoll();
  try { await apiPostJson(WORKSHOP_PW_CANCEL_URL, {}); } catch { /* ignore */ }
  setTransient("wsPwLogin", null);
  setTransient("wsCredError", "");
  // 先清空旧二维码，避免误扫上一个。
  setTransient("wsQr", { status: "pending", qr: null, username: "", error: "" });
  emit();
  const r = await apiPostJson(WORKSHOP_QR_START_URL, {});
  if (!r.ok) {
    setTransient("wsQr", { status: "error", qr: null, error: weT((r.data && r.data.error) || r.error || weT("启动扫码登录失败")) });
    emit();
    return;
  }
  setTransient("wsQr", r.data || { status: "pending", qr: null, error: "" });
  emit();
  _wsQrPoll();
}

function _wsQrPoll() {
  _wsStopQrPoll();
  _wsQrTimer = setTimeout(async () => {
    const cur = selection.wsQr || {};
    // 已到终态就别再轮询。
    if (cur.status === "success" || cur.status === "error" || cur.status === "expired") return;
    const r = await apiJson(WORKSHOP_QR_STATUS_URL, { parse: "always" });
    if (r.ok && r.data) {
      setTransient("wsQr", r.data);
      emit();
      if (r.data.status === "success") {
        // 登录成功：刷新凭据/工具状态，收起面板。
        await wsRefreshCredentials();
        setTransient("wsLoginOpen", false);
        emit();
        return;
      }
      if (r.data.status === "error" || r.data.status === "expired") return;
    }
    _wsQrPoll();
  }, 1500);
}

/** 取消进行中的扫码会话。 */
async function onWorkshopQrCancel() {
  _wsStopQrPoll();
  try { await apiPostJson(WORKSHOP_QR_CANCEL_URL, {}); } catch { /* ignore */ }
  // 取消要**收起登录面板**并把 wsQr 清空。过去只清 wsQr 却留着 wsLoginOpen=true，
  // 面板会退回默认的 {status:"pending", qr:null} ⇒ 永远显示「正在生成二维码」，
  // 再点取消还是清成 null，看起来「点了没反应」。
  setTransient("wsQr", null);
  setTransient("wsLoginOpen", false);
  emit();
}

/** 刷新二维码：先取消后台旧会话再重新发起，确保拿到一张**新**码（旧会话还在 pending
 *  时，qrLoginStart 会直接回旧快照，刷新就形同虚设）。 */
async function onWorkshopQrRefresh() {
  _wsStopQrPoll();
  try { await apiPostJson(WORKSHOP_QR_CANCEL_URL, {}); } catch { /* ignore */ }
  return onWorkshopQrStart();
}

/** 兜底：让 DD 在真实控制台窗口里画码（不解析字符），插件轮询 token 是否落盘。 */
async function onWorkshopQrConsole() {
  _wsStopQrPoll();
  setTransient("wsCredError", "");
  setTransient("wsQr", { status: "pending", qr: null, username: "", error: "", statusText: "console" });
  emit();
  const r = await apiPostJson(WORKSHOP_QR_CONSOLE_URL, {});
  if (!r.ok) {
    setTransient("wsQr", { status: "error", qr: null, username: "", error: weT((r.data && r.data.error) || r.error || weT("启动终端扫码失败")), statusText: "console" });
    emit();
    return;
  }
  setTransient("wsQr", r.data || { status: "pending", qr: null, username: "", error: "", statusText: "console" });
  emit();
  _wsQrPoll();
}

/** 保存凭据（用户名 + 密码）。 */
async function onWorkshopSaveCredentials(username, password) {
  const r = await apiPostJson(WORKSHOP_CRED_URL, { username, password });
  if (!r.ok) {
    setTransient("wsCredError", weT((r.data && r.data.error) || r.error || weT("保存失败")));
    emit();
    return;
  }
  setTransient("wsLoginOpen", false);
  setTransient("wsCredError", "");
  await wsRefreshCredentials();
}

/** 清除凭据。 */
async function onWorkshopClearCredentials() {
  await apiDelete(WORKSHOP_CRED_URL);
  await wsRefreshCredentials();
}

// ── 账密登录（含 Steam Guard 2FA）：start 启动 / 轮询 status / guard 回填 / cancel ──
let _wsPwTimer = null;
let _wsPwPollSeq = 0;
let _wsPwStartInFlight = false;

function _wsStopPwPoll() {
  if (_wsPwTimer) { clearTimeout(_wsPwTimer); _wsPwTimer = null; }
  _wsPwPollSeq += 1;
}

function _wsPwPoll() {
  _wsStopPwPoll();
  const seq = _wsPwPollSeq;
  _wsPwTimer = setTimeout(async () => {
    if (seq !== _wsPwPollSeq) return;
    const r = await apiJson(WORKSHOP_PW_STATUS_URL, { parse: "always" });
    if (seq !== _wsPwPollSeq) return;
    if (r.ok && r.data) {
      setTransient("wsPwLogin", r.data);
      emit();
      if (r.data.status === "success") {
        await wsRefreshCredentials();
        setTransient("wsLoginOpen", false);
        setTransient("wsPwLogin", null);
        emit();
        return;
      }
      if (r.data.status === "error" || r.data.status === "expired" || r.data.status === "idle") return;
    }
    _wsPwPoll();
  }, 1200);
}

/** 启动账密登录会话（内部会话负责 DD 的密码提示与可能的 2FA Guard 回填）。 */
async function onWorkshopPasswordStart(username, password) {
  if (_wsPwStartInFlight) return;
  _wsPwStartInFlight = true;
  _wsStopQrPoll();
  _wsStopPwPoll();
  setTransient("wsCredError", "");
  try {
    try { await apiPostJson(WORKSHOP_QR_CANCEL_URL, {}); } catch { /* ignore */ }
    setTransient("wsQr", null);
    const r = await apiPostJson(WORKSHOP_PW_START_URL, { username, password }, { parse: "always" });
    if (!r.ok) {
      setTransient("wsCredError", weT((r.data && r.data.error) || r.error || weT("登录失败")));
      emit();
      return;
    }
    const data = r.data || { status: "error", error: weT("登录失败"), guard: null, statusText: "", username: "" };
    setTransient("wsPwLogin", data);
    if (data.error) setTransient("wsCredError", weT(data.error));
    emit();
    if (data.status === "pending") _wsPwPoll();
  } finally {
    _wsPwStartInFlight = false;
  }
}

async function onWorkshopPasswordSubmitGuard(code) {
  const cur = selection.wsPwLogin || {};
  if (!cur.guard || cur.status !== "pending") return;
  const r = await apiPostJson(WORKSHOP_PW_GUARD_URL, { code }, { parse: "always" });
  if (!r.ok) {
    setTransient("wsCredError", weT((r.data && r.data.error) || r.error || weT("验证码提交失败")));
    emit();
    return;
  }
  setTransient("wsCredError", "");
  setTransient("wsPwLogin", Object.assign({}, cur, { guard: null, statusText: "verifying" }));
  emit();
  _wsPwPoll();
}

async function onWorkshopPasswordCancel() {
  _wsStopPwPoll();
  try { await apiPostJson(WORKSHOP_PW_CANCEL_URL, {}); } catch { /* ignore */ }
  setTransient("wsPwLogin", null);
  setTransient("wsCredError", "");
  emit();
}

/** 登录面板内切页签：二维码与账密会话互斥，切走的一方取消掉后台 DD 进程。 */
async function onWorkshopSwitchLoginTab(tab) {
  if (tab === "password") {
    _wsStopQrPoll();
    try { await apiPostJson(WORKSHOP_QR_CANCEL_URL, {}); } catch { /* ignore */ }
    setTransient("wsQr", null);
    setTransient("wsCredError", "");
    emit();
  } else if (tab === "qr") {
    _wsStopPwPoll();
    try { await apiPostJson(WORKSHOP_PW_CANCEL_URL, {}); } catch { /* ignore */ }
    setTransient("wsPwLogin", null);
    emit();
    return onWorkshopQrStart();
  }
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
    setTransient("wsError", weT("请先登录 Steam（可扫码登录）"));
    setTransient("wsLoginOpen", true);
    emit();
    onWorkshopQrStart();
    return;
  }
  const itemId = String(item && item.id);
  if (_wsEnqueueInFlight.has(itemId)) return;
  _wsEnqueueInFlight.add(itemId);
  let r;
  try {
    r = await apiPostJson(WORKSHOP_DOWNLOAD_URL, {
      itemId, title: item && item.title,
    }, { parse: "always" });
  } finally {
    _wsEnqueueInFlight.delete(itemId);
  }
  if (!r.ok) {
    setTransient("wsError", weT("入队失败：{error}", { error: weT((r.data && r.data.error) || r.error || "") }));
    emit();
    return;
  }
  setTransient("wsError", "");
  emit();
  const hadTimer = Boolean(_wsPollTimer);
  wsStartPolling();
  // 已有定时器时 wsStartPolling 不会补首拍：主动拉一次，消除最多 2s 的按钮无反馈空窗。
  if (hadTimer) wsPollTasks(true).catch(() => {});
}

/** 任务控制：cancel / retry / remove。 */
async function onWorkshopTaskAction(action, id) {
  const key = action + ":" + String(id);
  if (_wsTaskActionInFlight.has(key)) return;
  _wsTaskActionInFlight.add(key);
  try {
    const r = await apiPostJson(WORKSHOP_DOWNLOADS_URL + "/" + action, { id }, { parse: "always" });
    if (!r.ok) {
      setTransient("wsError", weT("操作失败：{error}", { error: weT((r.data && r.data.error) || r.error || "任务状态已变化，请重试") }));
      emit();
    }
    await wsPollTasks(true);
  } finally {
    _wsTaskActionInFlight.delete(key);
  }
}

/** 清空已结束（已完成 / 失败）的任务记录，不影响进行中/排队中任务，也不删本地壁纸。 */
async function onWorkshopClearFinished() {
  const r = await apiPostJson(WORKSHOP_DOWNLOADS_URL + "/clear", {}, { parse: "always" });
  if (!r.ok) {
    setTransient("wsError", weT("操作失败：{error}", { error: weT((r.data && r.data.error) || r.error || "") }));
    emit();
  }
  await wsPollTasks(true);
}

/** 提交 Steam Guard 验证码。 */
async function onWorkshopSubmitGuard(id, code) {
  const key = "guard:" + String(id);
  if (_wsTaskActionInFlight.has(key)) return;
  _wsTaskActionInFlight.add(key);
  try {
    const r = await apiPostJson(WORKSHOP_DOWNLOADS_URL + "/guard", { id, code }, { parse: "always" });
    if (!r.ok) {
      setTransient("wsError", weT("操作失败：{error}", { error: weT((r.data && r.data.error) || r.error || "任务状态已变化，请重试") }));
      emit();
    }
    await wsPollTasks(true);
  } finally {
    _wsTaskActionInFlight.delete(key);
  }
}

function wsTasksSignature(tasks, meta) {
  const m = meta && Number.isFinite(meta.maxConcurrent)
    ? (meta.running || 0) + "/" + meta.maxConcurrent
    : "";
  return m + "##" + tasks.map((t) => {
    const active = t && t.status !== "done" && t.status !== "failed";
    return [
      t && t.id, t && t.itemId, t && t.status, t && t.progress,
      t && t.errorCode, t && t.errorMsg,
      t && t.guard ? t.guard.kind + ":" + (t.guard.message || "") : "",
      active ? (t && t.queuePos) || "" : "",
      active ? (t && t.stage) || "" : "",
      active && t && t.stalled ? "1" : "",
      active ? Math.floor((Number(t && t.elapsedMs) || 0) / 1000) : "",
      active ? Math.round((Number(t && t.speedBytesPerSec) || 0) / 10240) : "",
      active ? Math.round((Number(t && t.downloadedBytes) || 0) / 102400) : "",
      active ? (t && t.retryCount) || 0 : "",
    ].join(":");
  }).join("|");
}

/** 更新创意工坊下载高级设置（仅白名单键）。 */
function onWorkshopSettingChange(key, value) {
  if (key === "workshopMaxConcurrent") {
    const n = Number(value);
    setSetting(key, [1, 2, 3, 4].includes(n) ? n : 2);
  } else if (key === "workshopMaxDownloads") {
    const n = Number(value);
    setSetting(key, [0, 4, 8, 12, 16].includes(n) ? n : 0);
  } else if (key === "workshopCellId") {
    setSetting(key, typeof workshopNormalizeCellId === "function" ? workshopNormalizeCellId(value) : String(value || "").replace(/\D+/g, "").slice(0, 5));
  } else if (key === "workshopShowTasks") {
    setSetting(key, value === true);
  } else {
    return;
  }
  emit();
}

/** 拉一次任务列表；有新完成任务则刷新库存。带序号防乱序、超时与失败提示。 */
async function wsPollTasks(force) {
  if (!force && _wsPollInFlight) return;
  const seq = ++_wsPollSeq;
  _wsPollInFlight = true;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch { /* ignore */ } }, WORKSHOP_POLL_TIMEOUT_MS) : null;
  let r;
  try {
    r = await apiJson(WORKSHOP_DOWNLOADS_URL, {
      parse: "always",
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (seq === _wsPollSeq) _wsPollInFlight = false;
  }
  if (seq !== _wsPollSeq) return;
  if (!r || !r.ok || !r.data) {
    const msg = weT("任务状态同步失败，正在重试…");
    if (selection.wsPollError !== msg) {
      setTransient("wsPollError", msg);
      emit();
    }
    return;
  }
  const tasks = Array.isArray(r.data.tasks) ? r.data.tasks : [];
  const nextMeta = (typeof r.data.running === "number" && typeof r.data.maxConcurrent === "number")
    ? { running: r.data.running, maxConcurrent: r.data.maxConcurrent }
    : null;
  let hasNewDone = false;
  const nextDoneIds = new Set();
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t && t.status === "done") {
      const tid = String(t.id);
      nextDoneIds.add(tid);
      if (_wsDoneInitialized && !_wsDoneIds.has(tid)) hasNewDone = true;
    }
  }
  _wsDoneInitialized = true;
  _wsDoneIds.clear();
  for (const tid of nextDoneIds) _wsDoneIds.add(tid);

  const sig = wsTasksSignature(tasks, nextMeta);
  const pollErrChanged = Boolean(selection.wsPollError);
  if (pollErrChanged) setTransient("wsPollError", "");
  if (sig !== _wsLastTasksSig || pollErrChanged || !Array.isArray(selection.wsTasks)) {
    _wsLastTasksSig = sig;
    if (nextMeta) setTransient("wsMeta", nextMeta);
    setTransient("wsTasks", tasks);
    emit();
  }
  wsRetunePolling();
  // 按完成任务 id 集合比对（而不是数量增减）：历史淘汰/移除与新完成同拍发生也能触发刷新。
  if (hasNewDone && typeof loadInventory === "function") {
    try { await loadInventory(); } catch { /* ignore */ }
  }
}

function wsStartPolling(owner) {
  // 从已有视图（如快捷面板）发起的动作没有显式 owner 时，沿用已登记的那一位；
  // 不要凭空再登记 "settings"，否则那个视图离开后轮询永远不会停。
  const id = (!owner && _wsPollOwners.size > 0) ? _wsPollOwners.values().next().value : wsOwnerId(owner);
  _wsPollOwners.add(id);
  // 已有轮询时只登记认领，不重启、不补首拍：进工坊的 useEffect 与 onEnter 完成
  // 都会走到这里，重启会让刚进工坊那一刻多打一次 /downloads。
  if (_wsPollTimer) return;
  _wsPollIntervalMs = 2000;
  _wsPollTimer = setInterval(() => { wsPollTasks(false).catch(() => {}); }, 2000);
  wsPollTasks(true).catch(() => {});
}
/**
 * 幂等恢复轮询：面板重新可见、或从别的页签切回工坊档时用。
 * 与 `wsStartPolling` 的区别是**已在轮询就不重启** —— 可见性判定会连续触发几拍，
 * 每拍重启都会立刻打一次 `/downloads`，恢复动作不该变成一串请求。
 */
function wsEnsurePolling(owner) {
  if (_wsPollTimer) {
    _wsPollOwners.add(wsOwnerId(owner));
    return;
  }
  wsStartPolling(owner);
}
/** 依据当前是否有进行中的任务，自适应轮询节奏：下载中 700ms（让卡片中央进度条实时），空闲 2000ms。 */
function wsRetunePolling() {
  if (!_wsPollTimer) return; // 未在轮询（面板/选择器未打开）不主动起
  const busy = (selection.wsTasks || []).some((t) => t && t.status !== "done" && t.status !== "failed");
  const want = busy ? 700 : 2000;
  if (_wsPollIntervalMs === want) return;
  _wsPollIntervalMs = want;
  clearInterval(_wsPollTimer);
  _wsPollTimer = setInterval(() => { wsPollTasks(false).catch(() => {}); }, want);
}
function wsStopPolling(owner) {
  if (!owner) {
    _wsPollOwners.clear();
  } else {
    _wsPollOwners.delete(owner);
    // 另一个视图还在看：保留定时器，不要替它停。
    if (_wsPollOwners.size > 0) return;
  }
  if (_wsPollTimer) { clearInterval(_wsPollTimer); _wsPollTimer = null; }
  _wsPollIntervalMs = 0;
  _wsPollSeq += 1;
  _wsPollInFlight = false;
}
