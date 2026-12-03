/**
 * assistant-bubble-layer.js — 「扩展」页签「助手回复气泡」模块的装饰层（#456）。
 *
 * 做什么：壁纸在台时，给助手回复的 markdown 根垫一层半透明气泡（宽度随内容收缩），
 * 让亮色壁纸上的正文有可读底。开关与参数来自 lib/settings-schema.js 的 assistantBubble* 键；
 * 本文件只读 selection、只写 body 属性 / 一组 CSS 变量 / 一个 <style> 节点，**零 ctx**。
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
 * 参数（只在开关打开时写；关闭时逐个 remove）：
 *   --we-assistant-bubble-base            自定义背景色（未自定义时不写 ⇒ 回退玻璃 / 宿主表面色）
 *   --we-assistant-bubble-opacity         背景不透明度（%）
 *   --we-assistant-bubble-radius          四角圆角（px；左下角单独用 tail）
 *   --we-assistant-bubble-tail-radius     左下角圆角（px）
 *   --we-assistant-bubble-pad-x / -pad-y  内边距
 *   --we-assistant-bubble-max-width       最大宽度（0 = 不写 ⇒ CSS 回退到内容列）
 *   --we-assistant-bubble-border          边框（关 = none）
 *   --we-assistant-bubble-shadow          阴影（关 = none）
 *   --we-assistant-bubble-filter          背景雾化（0 = 不写 ⇒ none，不建合成层）
 */

/** 本层注入的 <style> 的归属标记（与玻璃 / 主样式同一约定）。 */
const ASSISTANT_BUBBLE_TAG = 'dsh-wallpaper-engine/assistant-bubble';
/** 门控属性：没有它时整条规则不匹配（关闭 = 逐字节还原）。 */
const ASSISTANT_BUBBLE_ATTR = 'data-we-assistant-bubble';
/** 本层写在 body 上的全部变量（关闭 / 卸载时逐个清掉）。 */
const ASSISTANT_BUBBLE_VARS = [
  '--we-assistant-bubble-base', '--we-assistant-bubble-opacity',
  '--we-assistant-bubble-radius', '--we-assistant-bubble-tail-radius',
  '--we-assistant-bubble-pad-x', '--we-assistant-bubble-pad-y',
  '--we-assistant-bubble-max-width', '--we-assistant-bubble-border',
  '--we-assistant-bubble-shadow', '--we-assistant-bubble-filter',
];

/** 气泡规则。为什么把「有壁纸」也写进门控：没有壁纸时宿主本来就是实底，再加一层底只会改变观感。 */
const ASSISTANT_BUBBLE_CSS = [
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [data-chat-flow-kind=assistant-step] > * > * > * > div[class*=markdown] {',
  '  box-sizing: border-box;',
  '  width: fit-content;',
  '  max-width: var(--we-assistant-bubble-max-width, min(100%, calc(var(--dsh-chat-content-width, 680px) - 32px)));',
  '  align-self: flex-start;',
  '  padding: var(--we-assistant-bubble-pad-y, 14px) var(--we-assistant-bubble-pad-x, 18px);',
  '  border-radius: var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-tail-radius, 7px);',
  '  background: color-mix(in srgb, var(--we-assistant-bubble-base, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) var(--we-assistant-bubble-opacity, 58%), transparent);',
  '  border: var(--we-assistant-bubble-border, 1px solid color-mix(in srgb, var(--we-assistant-bubble-base, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) 45%, rgba(255, 255, 255, .28)));',
  '  box-shadow: var(--we-assistant-bubble-shadow, 0 6px 20px rgba(0, 0, 0, .22), inset 0 1px 0 rgba(255, 255, 255, .06));',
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

/** 读一个设置值（TDZ / 异常一律当没设）。 */
function assistantBubbleRead(key) {
  try { return typeof selection !== 'undefined' && selection ? selection[key] : undefined; } catch { return undefined; }
}

/** 钳一个数字（坏值用默认）。 */
function assistantBubbleNum(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** 清掉本层写在 body 上的全部变量。 */
function clearAssistantBubbleVars(body) {
  try { for (const name of ASSISTANT_BUBBLE_VARS) body.style.removeProperty(name); } catch { /* ignore */ }
}

/** 幂等同步：开关 / 任一参数变了一次，这里把属性、变量与 <style> 一起对齐。 */
function syncAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  const doc = document;
  const body = doc.body;
  const enabled = assistantBubbleRead('assistantBubbleEnabled') === true;
  if (!enabled) {
    try { body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
    clearAssistantBubbleVars(body);
    const node = assistantBubbleStyleNode(doc);
    if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
    return;
  }
  ensureAssistantBubbleStyle(doc);
  try { body.setAttribute(ASSISTANT_BUBBLE_ATTR, 'on'); } catch { /* ignore */ }
  const style = body.style;
  const opacity = Math.round(assistantBubbleNum(assistantBubbleRead('assistantBubbleOpacity'), 58, 0, 100));
  const radius = assistantBubbleNum(assistantBubbleRead('assistantBubbleRadius'), 18, 0, 40);
  const tail = assistantBubbleNum(assistantBubbleRead('assistantBubbleTailRadius'), 7, 0, 40);
  const padY = assistantBubbleNum(assistantBubbleRead('assistantBubblePadY'), 14, 0, 40);
  const padX = assistantBubbleNum(assistantBubbleRead('assistantBubblePadX'), 18, 0, 60);
  const maxW = assistantBubbleNum(assistantBubbleRead('assistantBubbleMaxWidth'), 0, 0, 1200);
  const blur = assistantBubbleNum(assistantBubbleRead('assistantBubbleBlur'), 0, 0, 60);
  try {
    style.setProperty('--we-assistant-bubble-opacity', opacity + '%');
    style.setProperty('--we-assistant-bubble-radius', radius + 'px');
    style.setProperty('--we-assistant-bubble-tail-radius', tail + 'px');
    style.setProperty('--we-assistant-bubble-pad-y', padY + 'px');
    style.setProperty('--we-assistant-bubble-pad-x', padX + 'px');
    if (maxW > 0) style.setProperty('--we-assistant-bubble-max-width', maxW + 'px');
    else style.removeProperty('--we-assistant-bubble-max-width');
    if (assistantBubbleRead('assistantBubbleCustomColor') === true) {
      const color = String(assistantBubbleRead('assistantBubbleColor') || '');
      if (/^#[0-9a-f]{6}$/i.test(color)) style.setProperty('--we-assistant-bubble-base', color);
      else style.removeProperty('--we-assistant-bubble-base');
    } else style.removeProperty('--we-assistant-bubble-base');
    if (assistantBubbleRead('assistantBubbleBorder') === false) style.setProperty('--we-assistant-bubble-border', 'none');
    else style.removeProperty('--we-assistant-bubble-border');
    if (assistantBubbleRead('assistantBubbleShadow') === false) style.setProperty('--we-assistant-bubble-shadow', 'none');
    else style.removeProperty('--we-assistant-bubble-shadow');
    if (blur > 0) style.setProperty('--we-assistant-bubble-filter', 'blur(' + Math.round(blur) + 'px) saturate(1.5)');
    else style.removeProperty('--we-assistant-bubble-filter');
  } catch { /* ignore */ }
}

/** 卸载：与关闭同一条清理路径。 */
function disposeAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  const doc = document;
  try { doc.body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
  clearAssistantBubbleVars(doc.body);
  const node = assistantBubbleStyleNode(doc);
  if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
}

export { syncAssistantBubbleLayer, disposeAssistantBubbleLayer };
