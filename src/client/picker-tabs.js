/**
 * picker-tabs.js — 可见页签表与页签记忆，从 `src/client.js` 按族搬出，函数体逐字未改。
 *
 * 契约：
 *   1) 本文件不 import —— 构建期由 scripts/build-client.mjs 内联在正文之前，与正文同处一个扁平作用域；
 *      函数体引用的 selection / setSetting / setTransient / emit / weT / React 等自由名由正文与其它内联模块提供。
 *   2) 搬移只改了"声明住哪"：正文与拆前 src/client.js 的 1810–1849 行逐字节相同。
 *   3) 顶层状态只有字面量（若有）：不读正文的 const、不挂监听 ⇒ 无 TDZ 风险。
 */
// ── 可见页签表（ADR-0013 D3① 的"页签安全" + P-D S5e 的 D-6(b) 收口）──────────
// 口径：**整页**都归某个子包（浏览器半边或宿主组件行）的页签，只有在那一半真的在台上时才进导航。为什么必须
// gate：页签内容全部来自面板节注册表（`wePanelSectionsOf`）；子包浏览器半边缺席时注册表里
// 没有那个 panelId 的节，页签会渲染成一块**空白面板** —— 没有报错、也没有空态提示，用户只
// 看到"点进去什么都没有"。所以"可见"不能是静态表，必须是**注册表现存性**的现算。
//
// 为什么用注册表现存性当"dsh.client 存在性"的可观测代理：浏览器侧拿不到构建期的 dsh.client
// 元数据（那是宿主/打包器的信息），但它能看见**注册表里有没有这个 panelId 的节** —— 节是
// 子包浏览器半边在求值时登记的，缺席 ⇒ 零节。这个代理不需要第二套"谁在场"的探测通道，也不
// 会像 DOM/全局探测那样被加载时序骗过去。
//
// ⚠️ **不要**在这里接一张"组件名 → 页签"的表：那是浏览器侧的第二份可见面映射，D3② 明文禁止
// （判据见 test/verify-component-visibility.mjs 的双向对账）。`TAB_SECTION_OWNER` 只写
// "页签 id → 面板节注册表 id"（同一套 id 空间），不写组件名。将来某页整页归新子包时**只改
// TAB_SECTION_OWNER 一行**，其余页签没有 owner ⇒ 恒可见。
// ⚠️ 上一条不等于"绝不能在页签过滤里 gate 组件"：「关于」整页归 about-notice 组件行，
// 它的 gate 直接写在过滤函数里（组件名仍只出现在 gate 调用的第二实参，不另立映射表）。
const TAB_SECTION_OWNER = { library: "library" };
// 每次渲染现算、**不缓存**注册表快照：注册表是子包浏览器半边求值时写入的，可能晚于首次渲染
// （求值 → 注册 → 监听器触发重画），缓存会把"晚到"永久判成"缺席"。
function visiblePickerTabs() {
  const components = selection && selection.inventory && selection.inventory.components;
  return PICKER_TABS.filter((t) => {
    // 「关于与更新公告」组件行停用 ⇒ 整个「关于」子页退出导航（内容渲染器同源 gate），
    // activeTab 由 picker-component 的回落 effect 改到第一个可见页签。
    if (t.id === "about") return weComponentVisible(components, "about-notice");
    const owner = TAB_SECTION_OWNER[t.id];
    if (!owner) return true;
    return wePanelSectionsOf(owner).length > 0;
  });
}
// 生效页签 = 存着的那个（旧 id 迁移 + `PICKER_TABS` 校验照旧）若不在可见表里 ⇒ 回落第一个可见。
// 空表（一个可见页签都没有）理论上不可达；真出现也不把 activeTab 设成空值，退回存着的 id。
function resolvePickerTab(id) {
  const tabs = visiblePickerTabs();
  if (tabs.some((t) => t.id === id)) return id;
  return tabs.length ? tabs[0].id : id;
}
function readSavedPickerTab() {
  try {
    let v = localStorage.getItem(PICKER_TAB_KEY);
    if (v && PICKER_TAB_LEGACY[v]) v = PICKER_TAB_LEGACY[v];
    if (v && PICKER_TABS.some((t) => t.id === v)) return v;
  } catch { /* ignore */ }
  return "library";
}

// ── 挂载看门狗──────────────────────────────────────────────
// 要解决的问题不是"某一页为什么卡"，而是"卡过一次之后就再也进不去设置"：
//   页签记忆把「外观」页在卡死**之前**写进了 localStorage，下次启动又自动恢复到那一页，
//   于是每一轮启动都撞同一面墙（无限卡死就是这么形成的）。
// 这层只保证**进得去**，不保证那一页不卡 —— 根因由第二刀单独查。
//
// 四条口径（改之前先读）：
//   ① 标记写 **localStorage**，不是 sessionStorage：桌面端重启会换一个渲染会话，
//      sessionStorage 随之清空 ⇒ 看门狗永远等不到标记。这条是最容易写错的地方。
//   ② 按**页签**记账（`{ 页签 id: 写入时刻 }`），不是一条单值：设置页与侧栏抽屉是两个实例、
//      共用同一个 localStorage，单值会被后挂载的一方覆盖，真正卡死的那一页就没人认领。
//   ③ 只把**本页加载之前**写的标记当崩溃证据（`at < PICKER_PAGE_STARTED_AT`）。同一轮页面里
//      另一份实例刚写下的标记意思是"正在挂载"，不是"上次没画完"—— 误判会把用户无端踹回壁纸库。
//   ④ 结算只做一件小事：把「上次没画完」的那页换成第一个可见页签（通常是壁纸库）并改写记忆。
//      可疑页不被封禁 —— 用户手动点它仍然进得去（点了就是知情同意）。
//
// 已知取舍（不打算在这一刀里解决）：窗口最小化时浏览器可能不跑 rAF，切页签后立刻最小化再退出
// 会留下标记 ⇒ 下次启动多回落一次。代价只是默认页签回到壁纸库（数据一点不动），
// 换来的是一条不会误封页签、也不会因为存储异常卡住面板的窄判据。
const PICKER_MOUNT_KEY = "dsh-wallpaper-engine:picker-mount";

/** 本页加载时刻：页面求值时取一次（内联进 bundle 时即求值），用来区分「上一轮」与「这一轮」。 */
const PICKER_PAGE_STARTED_AT = Date.now();

/** 「画出来了但很慢」的取证门槛（毫秒）：超过它就记一条 diag，与"卡死"分开统计。 */
const PICKER_MOUNT_SLOW_MS = 1500;

/**
 * 读一个 JSON 形态的 UI 状态；坏值 / 读不到一律当"没有"，绝不因为存储异常卡住面板。
 * ⚠️ 数组**不算**记账表：`typeof [] === "object"` 会让 `book[tab] = …` 挂成非索引属性，
 *    而 `JSON.stringify` 只序列化索引属性 ⇒ 标记会静默消失（同 `upload-store` 记过的坑）。
 */
function readPickerJson(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** 写回记账表；写失败不阻塞（面板比看门狗重要）。 */
function writePickerJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

/** 全部清空（表空了就删键，别在 localStorage 里留一个 `{}` 冒充"有现场"）。 */
function dropPickerJson(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

/** 挂载开始：先落「我要画这一页」，再让 React 去画。 */
function beginPickerTabMount(tab) {
  if (!tab) return;
  const book = readPickerJson(PICKER_MOUNT_KEY) || {};
  book[tab] = Date.now();
  writePickerJson(PICKER_MOUNT_KEY, book);
}

/**
 * 首帧画完：把这一页从记账表里摘掉。
 * ⚠️ 只摘**自己这一页**：另一份实例（设置页 / 侧栏抽屉）还在挂载别的页时不能替它擦记录。
 * 顺带记一条「画出来了但很慢」的取证行 —— 它和「卡死」（标记留着）是**两种失败形态**，
 * 分开记账才能回答"是慢还是死"，也才不会被慢一帧的样本误判成崩溃。
 */
function endPickerTabMount(tab) {
  const book = readPickerJson(PICKER_MOUNT_KEY);
  if (!book || !Object.prototype.hasOwnProperty.call(book, tab)) return;
  const at = Number(book[tab]);
  delete book[tab];
  if (Object.keys(book).length) writePickerJson(PICKER_MOUNT_KEY, book);
  else dropPickerJson(PICKER_MOUNT_KEY);
  if (Number.isFinite(at) && typeof reportClientDiag === "function") {
    const ms = Date.now() - at;
    if (ms >= PICKER_MOUNT_SLOW_MS) {
      reportClientDiag("picker-mount-slow", "tab=" + tab + " ms=" + ms);
    }
  }
}

/**
 * 启动时结算：把「本页加载之前写下、却一直没被摘掉」的页签取出来（= 上次没画完：卡死 / 崩溃 / 被强杀），
 * 并从表里删掉 —— 不删的话每次启动都会再判一次，用户永远回不到自己的页签。
 * 返回数组（可能多页同时残留：一份实例卡死、另一份实例正常退出没跑完 effect）。
 */
function consumeCrashedPickerTabMounts() {
  const book = readPickerJson(PICKER_MOUNT_KEY);
  if (!book) return [];
  const crashed = [];
  for (const tab of Object.keys(book)) {
    const at = Number(book[tab]);
    // 本页加载之后写下的 = 同一轮里另一份实例正在挂载，不是崩溃证据（口径 ③）。
    if (!Number.isFinite(at) || at >= PICKER_PAGE_STARTED_AT) continue;
    crashed.push(tab);
    delete book[tab];
  }
  if (!crashed.length) return crashed;
  if (Object.keys(book).length) writePickerJson(PICKER_MOUNT_KEY, book);
  else dropPickerJson(PICKER_MOUNT_KEY);
  return crashed;
}

/**
 * 面板首帧该进哪一页 —— 唯一的初始页签入口（判据钉在 test/verify-client.mjs D-6(b) ⑥）。
 * 顺序是硬性的：**先结算上次挂载 → 再 resolve（可见性 gate）→ 再落记忆 → 最后写本次标记**。
 *   ① 结算早于 resolve：否则"上次没画完的页"会先被选中、再被 gate 改掉，标记就说不清是谁的；
 *   ② 标记必须写在返回之前：它代表"这一次挂载开始了"，放到 effect 里就等于等页面先卡死再说；
 *   ③ 回落值写回 localStorage：只回落不落盘的话，下次启动还会自动进那一页 —— 用户被锁死的成因。
 */
function pickerInitialTab() {
  const saved = readSavedPickerTab();
  const crashed = consumeCrashedPickerTabMounts();
  const fellBack = crashed.indexOf(saved) >= 0;
  const tab = resolvePickerTab(fellBack ? "library" : saved);
  if (crashed.length) {
    if (typeof reportClientDiag === "function") {
      reportClientDiag("picker-mount-guard",
        "unfinished=" + crashed.join("/") + " saved=" + saved + " → restored=" + tab);
    }
    if (fellBack) {
      try { localStorage.setItem(PICKER_TAB_KEY, tab); } catch { /* ignore */ }
    }
  }
  beginPickerTabMount(tab);
  return tab;
}
