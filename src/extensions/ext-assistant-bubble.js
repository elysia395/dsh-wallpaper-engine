/**
 * ext-assistant-bubble.js — 「扩展」页签「助手回复气泡」模块（#456）。
 *
 * 契约与 ext-avatar / ext-perf 同形：描述符 { id, title, desc, order, resetGroup, render }，
 * 控件与文案住在本文件，动作一律经 ctx 里的具名 on* 处理器（本文件不写设置、不存状态）。
 * 装饰本体在 src/extensions/assistant-bubble-layer.js（CSS 注入 + 两个 body 变量）。
 *
 * 为什么放在「扩展」页签而不是「外观 → 玻璃」：
 *   · 它只依赖壁纸，不依赖玻璃——浅色 / 深色模式下也必须能用；
 *   · 玻璃页签在非玻璃态是锁的（#435 的教训），放进玻璃节等于把开关藏起来。
 */

/**
 * 扩展岛：总开关 → 背景雾化（开关关着时只画开关，参数收起来 —— 与其余模块同口径）。
 * @param {{sel:object}} ctx 见 src/client.js 的 extensionCtx()
 */
function renderAssistantBubbleIsland(ctx) {
  const { sel, onAssistantBubbleEnabled, onAssistantBubbleBlur } = ctx;
  const on = !!(sel && sel.assistantBubbleEnabled === true);
  return React.createElement(React.Fragment, null,
    switchRow(weT("助手回复气泡"), on, onAssistantBubbleEnabled, {
      key: "assistant-bubble-on",
      hint: weT("给助手回复垫一层半透明气泡，亮色壁纸下正文更好读"),
      tooltip: weT("壁纸垫底时，DSH 的助手回复是纯正文、没有卡片底，亮色壁纸下读起来吃力。打开后助手回复会收成一条随内容变宽的气泡（带边框与阴影），只在有壁纸时生效；关闭即逐字节恢复原样。默认关。"),
    }),
    on && React.createElement("span", { className: "we-picker__hint", key: "assistant-bubble-note" },
      weT("气泡宽度随内容收缩，不会撑满整列；颜色跟随玻璃配色，浅色 / 深色模式下回退宿主表面色。")),
    on && typeof SliderRow === "function" && SliderRow(
      weT("背景雾化"), 0, 60, 1, sel.assistantBubbleBlur, onAssistantBubbleBlur, "px", "assistant-bubble-blur",
      { tooltip: weT("气泡背后的背景模糊强度。0 = 只垫底色、不模糊（默认，合成开销最低）；长会话滚动卡顿时保持 0。") },
    ),
  );
}

/** 「扩展」页签模块描述符（顺序 4 = 排在头像 1 / 点击效果 2 / 3D 视差 3 之后）。 */
const ASSISTANT_BUBBLE_EXTENSION_MODULE = {
  id: 'assistant-bubble',
  order: 4,
  resetGroup: 'assistantBubble',
  get title() { return weT("助手回复气泡"); },
  get desc() { return weT("给助手回复垫一层可调气泡，壁纸上的正文更好读（默认关）"); },
  render: renderAssistantBubbleIsland,
};

export { ASSISTANT_BUBBLE_EXTENSION_MODULE };
