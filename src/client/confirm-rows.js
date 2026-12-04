/**
 * confirm-rows.js — 破坏性动作的「面板内确认」机制（唯一实现，多个动作共用）。
 *
 * 契约（与 update-notice.js 同口径）：
 *   1) 不 import —— 构建期内联进主 bundle 的扁平作用域；自由名（React / weT / setTransient /
 *      emit / selection / confirmDeleteWallpaper / cancelDeleteWallpaper）调用期解引用。
 *   2) 搬移只改「声明住哪」：armConfirm / disarmConfirm / armedIdOf / renderConfirmRow /
 *      renderDeleteRow 与拆前逐字节相同。
 *   3) 顶层只有 const 箭头函数（字面量闭包，不读正文 const）⇒ 无 TDZ。
 */
// ── 破坏性动作的「面板内确认」（**唯一机制**，五个动作共用）─────────────────────
// 为什么禁用原生模态（`window.confirm` / `alert`）：本插件跑在**同一个渲染页**里，原生
// 对话框会把焦点交给它自己的窗口，后果三重的 ——
//   ① `blur` 立刻命中「窗口失焦时暂停」（`pauseOnBlur`，用户可开）⇒ 壁纸停住；
//   ② 模态在时渲染线程**被同步阻塞** ⇒ 输入框收不到键，壁纸即便焦点回来也恢复不了；
//   ③ 关闭时回来那个 `focus` 事件**不保证送达** ⇒ 遮挡判定卡在"窗口失焦"，只剩重载能救。
// 客户端另有 3s 低频复核（`OCCLUSION_RECHECK_MS`）把③自愈，但那是**兜底**：≤3s 的停摆
// 仍会发生，且②在原生模态下无解 ⇒ 本族一个 `window.confirm` 都不许有（守卫按 0 钉住）。
//
// 三条不变量：
//   1. **唯一令牌**：同一时刻最多一个动作待确认（`selection.armedConfirm` 是单值）⇒ 结构上
//      不可能同时挂着两个问句，也不可能"确认"到用户没看见的那个对象上。
//   2. **破坏性动作只由「确认」发起**：第一下点击只置令牌；真正的写操作是问句行里那枚
//      「确认」的回调 —— 不是"按钮里套一个 if"。置令牌与落地因此可以被分别断言。
//   3. **瞬态 + 上下文切换必清**：令牌不落盘；关模态框 / 换模态视图 / 退批量 / 换轮播列表 /
//      切页签都必须 `disarmConfirm()` —— 留着它会让问句跨上下文残留（用户在新上下文里看到
//      一个针对旧对象的问句）。
const armConfirm = (token) => { setTransient("armedConfirm", token); emit(); };
// **总是通知**（没有令牌也 emit）：这两个函数经常被拿来**顶替一句 `emit()`**（"换上下文 ⇒ 顺手清令牌"），
// 一旦这里在"本来就没有令牌"时静默返回，那条路径就**丢了重渲染** —— 视图停在上一个状态，直到用户
// 碰了别的控件才一起兑现（实测：收起「字体集预设」子分支时开关不动、再点别的按钮才连带收起）。
// 多一次幂等重渲比丢一次重渲便宜得多，所以这里不做"没变就不发"的优化。
const disarmConfirm = () => { setTransient("armedConfirm", ""); emit(); };
/** 该族当前待确认项的 id（没有 = `""`）。令牌形态 `<族>:<id>`；整块动作不带 id。 */
const armedIdOf = (family) => {
  const t = typeof selection.armedConfirm === "string" ? selection.armedConfirm : "";
  return t.indexOf(family + ":") === 0 ? t.slice(family.length + 1) : "";
};
/**
 * 「待确认」那一行：问句在左、两枚按钮（`确认` / `取消`）在右。不匹配令牌 ⇒ 返回 `null`。
 *
 * `armed` 是**读值**，`onConfirm` / `onDisarm` 是**回调** —— 由组件经 ctx 交给渲染器，
 * 渲染器自己不写 `selection`（两个渲染器的文件头契约）。问句文本由**调用点**现算（"选中的
 * N 张"这类计数跟着当前状态走），所以渲染器不许把它当常量缓存。
 * 使用点跨 `src/panel-tabs.js`、`src/picker/picker-modal.js`、`src/panel-tabs/mascot.js`
 * 与 `src/ui/quick-panel.js`（`renderConfirmRow` / `renderDeleteRow` 共用这一份标记）：抄多份会让
 * "两字的按钮等宽""置灰不塌位"这类形态约束各走各的。
 *
 * ⚠️ `!token` 这一支是**必须的**，不是防御性编程：令牌由当前对象现算，对象没了就退化成 `""`
 * —— 那与"没有动作待确认"的 `""` **相等**，于是刚删掉的那个列表会留下一个指向空对象的问句行
 *（实测：删光列表后问句行不收起）。空令牌的语义是"这一处没有可确认的对象"，永不渲染。
 */
function renderConfirmRow(armed, token, question, onConfirm, onDisarm) {
  if (!token || armed !== token) return null;
  return React.createElement("div", { className: "we-picker__row we-picker__confirm-row" },
    React.createElement("span", { className: "we-picker__hint we-picker__confirm-ask" }, question),
    React.createElement("button", {
      className: "we-picker__btn", type: "button", onClick: onConfirm,
      title: weT("就这么办（不可撤销）"),
    }, weT("确认")),
    React.createElement("button", {
      className: "we-picker__btn", type: "button", onClick: onDisarm,
      title: weT("算了"),
    }, weT("取消")),
  );
}
/**
 * 删除确认/说明行（**列表/网格外**，与批量隐藏的问句行同构）。
 *   ① 自己的条目（own: true）→ 两次确认中的第二次，确认后宿主递归删目录/文件；
 *   ② WE 库里的条目 → 只有一句「请到 Wallpaper Engine 删除」+「知道了」。
 *      一个请求都不发：插件对 WE 目录只读，这条文案就是它的全部行为。
 *
 * 两处使用点共用这一份标记：设置页壁纸库（picker/picker-modal.js）与侧边栏快捷面板
 * （ui/quick-panel.js）—— 抄两份会让按钮形态与文案各走各的。
 */
function renderDeleteRow(sel) {
  const target = sel.deleteTarget;
  if (!target) return null;
  if (target.own === true) {
    return React.createElement("div", { className: "we-picker__row we-picker__confirm-row" },
      React.createElement("span", { className: "we-picker__hint we-picker__confirm-ask" },
        weT("删除本地壁纸「{name}」？会从磁盘真正删除，不可恢复。", { name: target.title })),
      React.createElement("button", {
        className: "we-picker__btn", type: "button",
        disabled: sel.deleting === true,
        onClick: () => { confirmDeleteWallpaper(); },
      }, sel.deleting === true ? weT("删除中…") : weT("确认删除")),
      React.createElement("button", {
        className: "we-picker__btn", type: "button",
        disabled: sel.deleting === true,
        onClick: () => { cancelDeleteWallpaper(); },
      }, weT("取消")),
    );
  }
  return React.createElement("div", { className: "we-picker__row we-picker__confirm-row" },
    React.createElement("span", { className: "we-picker__hint we-picker__confirm-ask" },
      weT("「{name}」在 Wallpaper Engine 的库里，插件不会删除它。请到 Wallpaper Engine 里取消订阅或删除。", { name: target.title })),
    React.createElement("button", {
      className: "we-picker__btn", type: "button",
      onClick: () => { cancelDeleteWallpaper(); },
    }, weT("知道了")),
  );
}


