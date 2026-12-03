/**
 * assistant-bubble-layer.js — 「扩展」页签「助手回复气泡」模块的装饰层（#456）。
 *
 * 做什么：壁纸在台时，给助手回复的 markdown 根垫一层半透明气泡（宽度随内容收缩），
 * 让亮色壁纸上的正文有可读底。开关与雾化强度来自 lib/settings-schema.js 的两个
 * assistantBubble* 键；本文件只读 selection、只写 body 属性 / 一个 <style> 节点，**零 ctx**。
 *
 * 为什么是 CSS 注入而不是 DOM 补丁（与 avatar-layer 的取舍相反）：
 *   · 宿主 assistant-step 的 markdown 根没有盒子层级可挂（中间三层 display: contents），
 *     补节点会改变排布；纯 CSS 只改绘制，关掉即逐字节还原；
 *   · 失败方向必须是「没有底」，不是「错位」—— 选择器不命中时页面与现在完全一致。
 *
 * 选择器取自 #456 的实测（报告者在本机验证过）：
 *   · 中间必须写 > * > * > * > 绕三层 display: contents，否则够不到 markdown 根；
 *   · 属性值不加引号（与 extraGlassSelectors 白名单同口径，也便于守卫钉形状）；
 *   · 用 div[class*=markdown] 抗构建哈希；几何靠 fit-content + align-self: flex-start。
 *
 * 不变量：
 *   · 关闭 / 没有壁纸 / 选择器不命中 ⇒ 不挂属性、不留 <style>、不留变量；
 *   · 雾化 0 时写 none，绝不写 blur(0px)（那也会建一层合成层）；
 *   · 颜色跟随玻璃（--we-panel-color），非玻璃态回退宿主表面令牌，不硬编码深浅；
 *   · 只从一个入口 sync，dispose 与关闭走同一条清理路径。
 */

/** 本层注入的 <style> 的归属标记（与玻璃 / 主样式同一约定）。 */
const ASSISTANT_BUBBLE_TAG = 'dsh-wallpaper-engine/assistant-bubble';
/** 门控属性：没有它时整条规则不匹配（关闭 = 逐字节还原）。 */
const ASSISTANT_BUBBLE_ATTR = 'data-we-assistant-bubble';

/**
 * 气泡规则。为什么把「有壁纸」也写进门控：
 * 没有壁纸时宿主本来就是实底，再加一层底只会改变观感 —— 这条功能的前提就是「壁纸垫底」。
 */
const ASSISTANT_BUBBLE_CSS = [
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [data-chat-flow-kind=assistant-step] > * > * > * > div[class*=markdown] {',
  '  box-sizing: border-box;',
  '  width: fit-content;',
  '  max-width: min(100%, calc(var(--dsh-chat-content-width, 680px) - 32px));',
  '  align-self: flex-start;',
  '  padding: 14px 18px;',
  '  border-radius: 18px 18px 18px 7px;',
  '  background: color-mix(in srgb, var(--we-assistant-bubble-color, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) 58%, transparent);',
  '  border: 1px solid color-mix(in srgb, var(--we-assistant-bubble-color, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) 45%, rgba(255, 255, 255, .28));',
  '  box-shadow: 0 6px 20px rgba(0, 0, 0, .22), inset 0 1px 0 rgba(255, 255, 255, .06);',
  '  backdrop-filter: var(--we-assistant-bubble-filter, none);',
  '  -webkit-backdrop-filter: var(--we-assistant-bubble-filter, none);',
  '}',
].join('\n');

/** 当前文档里本层那个 <style>（没有就 null）。 */
function assistantBubbleStyleNode(doc) {
  try { return doc.querySelector('style[data-plugin-css="' + ASSISTANT_BUBBLE_TAG + '"]'); } catch { return null; }
}

/** 确保 <style> 在（幂等）。 */
function ensureAssistantBubbleStyle(doc) {
  let node = assistantBubbleStyleNode(doc);
  if (node) return node;
  try {
    node = doc.createElement('style');
    node.setAttribute('data-plugin-css', ASSISTANT_BUBBLE_TAG);
    node.textContent = ASSISTANT_BUBBLE_CSS;
    (doc.head || doc.documentElement).appendChild(node);
    return node;
  } catch { return null; }
}

/** 幂等同步：开关 / 雾化变了一次，这里把属性、变量与 <style> 一起对齐。 */
function syncAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  const doc = document;
  const body = doc.body;
  const enabled = (() => {
    try { return typeof selection !== 'undefined' && !!selection && selection.assistantBubbleEnabled === true; }
    catch { return false; }
  })();
  if (!enabled) {
    try { body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
    const node = assistantBubbleStyleNode(doc);
    if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
    try { body.style.removeProperty('--we-assistant-bubble-filter'); } catch { /* ignore */ }
    return;
  }
  ensureAssistantBubbleStyle(doc);
  try { body.setAttribute(ASSISTANT_BUBBLE_ATTR, 'on'); } catch { /* ignore */ }
  const rawBlur = (() => {
    try { return Number(selection.assistantBubbleBlur); }
    catch { return 0; }
  })();
  const blur = (!Number.isFinite(rawBlur) || rawBlur <= 0) ? 0 : Math.min(60, rawBlur);
  try {
    if (blur > 0) body.style.setProperty('--we-assistant-bubble-filter', 'blur(' + Math.round(blur) + 'px) saturate(1.5)');
    else body.style.removeProperty('--we-assistant-bubble-filter');
  } catch { /* ignore */ }
}

/** 卸载：与关闭同一条清理路径。 */
function disposeAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  const doc = document;
  try { doc.body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
  const node = assistantBubbleStyleNode(doc);
  if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
  try { doc.body.style.removeProperty('--we-assistant-bubble-filter'); } catch { /* ignore */ }
}

export { syncAssistantBubbleLayer, disposeAssistantBubbleLayer };
