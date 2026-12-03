/**
 * assistant-bubble-handlers.js — 「扩展」页签「助手回复气泡」模块的处理器（#456）。
 *
 * 只翻存储键；装饰本体（<style> 注入 + body 变量）在
 * src/extensions/assistant-bubble-layer.js。拖动期走 live 档：写值 + 直接同步一次，
 * 不重画整棵面板（与 avatarSize 同一条口径）。
 */
function onAssistantBubbleEnabled(e) {
  setSetting("assistantBubbleEnabled", e.target.checked === true);
  emit();
}

function onAssistantBubbleSetting(field, value, live) {
  commitLiveSetting(field, value, live);
  if (live && typeof syncAssistantBubbleLayer === "function") syncAssistantBubbleLayer();
}

function onAssistantBubbleSwitch(field, checked) {
  setSetting(field, checked === true);
  emit();
}

export { onAssistantBubbleEnabled, onAssistantBubbleSetting, onAssistantBubbleSwitch };
