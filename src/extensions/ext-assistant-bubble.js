/**
 * ext-assistant-bubble.js — 「扩展」页签「助手回复气泡」模块（#456 的完整配置版）。
 *
 * 契约与 ext-avatar / ext-perf 同形：描述符 { id, title, desc, order, resetGroup, render }，
 * 控件与文案住在本文件，动作一律经 ctx 里的具名 on* 处理器（本文件不写设置、不存状态）。
 * 装饰本体在 src/extensions/assistant-bubble-layer.js（CSS 注入 + 一组 body 变量）。
 *
 * 参数表（#456 的「期望的功能」）：
 *   开关 → 自定义背景色（色板）→ 不透明度 → 背景雾化 → 圆角 / 左下角圆角
 *        → 内边距（上下 / 左右）→ 最大宽度 → 边框 → 阴影。
 * 默认值全部来自 lib/settings-schema.js（唯一真源），这里只画控件。
 */

/**
 * 扩展岛：总开关 → 参数（开关关着时只画开关，与其余模块同口径）。
 * @param {{sel:object}} ctx 见 src/client.js 的 extensionCtx()
 */
function renderAssistantBubbleIsland(ctx) {
  const { sel, onAssistantBubbleEnabled, onAssistantBubbleSetting, onAssistantBubbleSwitch } = ctx;
  const on = !!(sel && sel.assistantBubbleEnabled === true);
  /** 数字 / 颜色档：统一走一个具名处理器，live 时直接同步一次层（不重画整树）。 */
  const setValue = (field) => (value, live) => onAssistantBubbleSetting(field, value, live);
  /** 布尔档：边框 / 阴影 / 自定义颜色。 */
  const setSwitch = (field) => (event) => onAssistantBubbleSwitch(field, event && event.target && event.target.checked);
  const sliderRow = typeof SliderRow === "function" ? SliderRow : null;
  return React.createElement(React.Fragment, null,
    switchRow(weT("助手回复气泡"), on, onAssistantBubbleEnabled, {
      key: "assistant-bubble-on",
      tooltip: weT("壁纸垫底时，DSH 的助手回复是纯正文、没有卡片底，亮色壁纸下读起来吃力。打开后助手回复会收成一条随内容变宽的气泡（带边框与阴影），只在有壁纸时生效；关闭即逐字节恢复原样。默认关。"),
    }),
    on && React.createElement("span", { className: "we-picker__hint", key: "assistant-bubble-note" },
      weT("气泡宽度随内容收缩，不会撑满整列；关闭开关即恢复原样。")),
    on && switchRow(weT("自定义背景色"), sel.assistantBubbleCustomColor === true, setSwitch("assistantBubbleCustomColor"), {
      key: "assistant-bubble-custom-color",
    }),
    on && sel.assistantBubbleCustomColor === true && typeof swatchRow === "function" && swatchRow(
      weT("气泡背景色"), (typeof GLASS_COLOR_PRESETS !== "undefined" ? GLASS_COLOR_PRESETS : []),
      sel.assistantBubbleColor, setValue("assistantBubbleColor"),
      { key: "assistant-bubble-color", resetValue: "#ffffff", tooltip: weT("气泡背景的底色（与不透明度叠加）；默认白。") },
    ),
    on && sliderRow(weT("气泡不透明度"), 0, 100, 1, sel.assistantBubbleOpacity, setValue("assistantBubbleOpacity"), "%", "assistant-bubble-opacity",
      { tooltip: weT("气泡底色的不透明度：越大越遮壁纸、正文越清楚；默认 58%。") }),
    on && sliderRow(weT("背景雾化"), 0, 60, 1, sel.assistantBubbleBlur, setValue("assistantBubbleBlur"), "px", "assistant-bubble-blur",
      { tooltip: weT("气泡背后的背景模糊强度。0 = 只垫底色、不模糊（默认，合成开销最低）；长会话滚动卡顿时保持 0。") }),
    on && sliderRow(weT("气泡圆角"), 0, 40, 1, sel.assistantBubbleRadius, setValue("assistantBubbleRadius"), "px", "assistant-bubble-radius",
      { tooltip: weT("四角统一圆角；左下角由下一项单独控制（默认 18px，像一条聊天气泡）。") }),
    on && sliderRow(weT("左下角圆角"), 0, 40, 1, sel.assistantBubbleTailRadius, setValue("assistantBubbleTailRadius"), "px", "assistant-bubble-tail-radius",
      { tooltip: weT("气泡左下角的圆角（聊天尾巴）。设成与「圆角」相同 = 四角全圆；默认 7px。") }),
    on && sliderRow(weT("内边距（上下）"), 0, 40, 1, sel.assistantBubblePadY, setValue("assistantBubblePadY"), "px", "assistant-bubble-pad-y",
      { tooltip: weT("气泡内文字与上下边的距离；默认 14px。") }),
    on && sliderRow(weT("内边距（左右）"), 0, 60, 1, sel.assistantBubblePadX, setValue("assistantBubblePadX"), "px", "assistant-bubble-pad-x",
      { tooltip: weT("气泡内文字与左右边的距离；默认 18px。") }),
    on && sliderRow(weT("气泡最大宽度"), 0, 1200, 10, sel.assistantBubbleMaxWidth, setValue("assistantBubbleMaxWidth"), "px", "assistant-bubble-max-width",
      { tooltip: weT("0 = 跟随内容列（默认，约 680px − 32px）；大于 0 时固定为这个宽度，窄于内容列时仍取 min(100%, 该值)。") }),
    on && switchRow(weT("气泡边框"), sel.assistantBubbleBorder !== false, setSwitch("assistantBubbleBorder"), {
      key: "assistant-bubble-border",
    }),
    on && switchRow(weT("气泡阴影"), sel.assistantBubbleShadow !== false, setSwitch("assistantBubbleShadow"), {
      key: "assistant-bubble-shadow",
    }),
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
