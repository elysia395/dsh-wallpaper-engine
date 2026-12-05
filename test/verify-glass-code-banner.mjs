#!/usr/bin/env node
/**
 * verify-glass-code-banner —— 「代码块吸顶条」两挡（codeBannerNative / codeBannerUnstick）判据。
 *
 * 语义（用户口径：开 = 该功能生效，两挡默认关、可同时开）：
 *   ① codeBannerNative  = 代码块滚动贴顶的标题条退回宿主原生不透明底、摘霜、停掉滚动裁切动画；
 *   ② codeBannerUnstick = 把宿主写死的 position: sticky 按回 static，标题条随内容滚走
 *      （只吃玻璃页门 `data-we-glass-page`，默认配置「思考玻璃 = 关」下也必须生效）。
 *
 * 为什么必须有判据：这两挡只改「门控属性 + 一条后写规则」，改错了的表现不是崩溃，而是
 * 「开关画出来但点了没反应」—— 2026-12-04 就踩过：设置页 ctx 有处理器、**侧栏 ctx 漏传**
 * ⇒ Toggle 的 onChange 是 undefined ⇒ <input checked> 只读、点不动且无任何报错。
 * 因此本判据把「两个 ctx 都必须提供处理器」列成硬项（除 CSS / 门控 / 回收 / i18n 外）。
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../packages/glass/src/glass-css.js');
const layer = read('../packages/glass/src/glass-layer.js');
const schema = read('../lib/settings-schema.js');
const panel = read('../packages/glass/src/glass-panel.js');
const picker = read('../src/client/picker-component.js');
const quick = read('../src/ui/quick-panel.js');
const client = read('../src/client.js');
const i18n = read('../src/i18n/i18n-copy-glass.js');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

check('设置键：默认关 + KINDS boolFalse + appearance 簇归属', () => {
  assert.match(schema, /codeBannerNative: false,/);
  assert.match(schema, /codeBannerUnstick: false,/);
  assert.match(schema, /codeBannerNative: \{ kind: 'boolFalse' \},/);
  assert.match(schema, /codeBannerUnstick: \{ kind: 'boolFalse' \},/);
  assert.match(schema, /'composerNative', 'codeBannerNative', 'codeBannerUnstick', 'glassBootHold'/);
});

check('门控属性：写入与两处摘除成对（正常路径 + dispose）', () => {
  for (const attr of ['data-we-code-banner-native', 'data-we-code-banner-unstick']) {
    assert.ok(layer.includes('setAttribute("' + attr + '", "on")'), attr + ' 缺 setAttribute');
    const removes = (layer.match(new RegExp('removeAttribute\\("' + attr + '"\\)', 'g')) || []).length;
    assert.ok(removes >= 2, attr + ' removeAttribute 只有 ' + removes + ' 处（需 >= 2）');
  }
});

check('行停用残留回收：两个门控都登记进主包回收表', () => {
  for (const attr of ['data-we-code-banner-native', 'data-we-code-banner-unstick']) {
    assert.ok(client.includes('"' + attr + '"'), attr + ' 没进 GLASS_RESIDUE_ATTRS');
  }
});

check('CSS 原生挡：浅 / 深两套宿主静态值 + 摘霜', () => {
  assert.match(css, /body\[data-we-code-banner-native\]\[data-we-glass-page\][^{]*:has\(> \[data-code-block-banner\]\) \{/);
  assert.match(css, /--dsw-static-neutral-bluish-50, #f9fafb\) !important;/);
  assert.match(css, /body\[data-ds-dark-theme\]\[data-we-code-banner-native\]/);
  assert.match(css, /--dsw-static-neutral-bluish-850, #2c2c2e\) !important;/);
});

check('CSS 取消吸顶：position: static !important 且不依赖思考玻璃门（默认配置也生效）', () => {
  assert.match(css, /body\[data-we-code-banner-unstick\]\[data-we-glass-page\] [^{]*\{[\s\S]*?position: static !important;/);
  // 回归钉：这条规则曾经挂在 [data-we-thinking-glass] 下 ⇒ 默认配置（思考玻璃 = 关）里开关点了没反应。
  assert.doesNotMatch(css, /body\[data-we-code-banner-unstick\][^{\n]*\[data-we-thinking-glass\]/);
});

check('滚动裁切动画：两挡都挂 :not()', () => {
  assert.match(css, /:not\(\[data-we-thinking-native\]\):not\(\[data-we-code-banner-native\]\):not\(\[data-we-code-banner-unstick\]\)/);
});

/** `callee({...})` 的实参文本（括号配对 + 跳过引号；同名函数定义在别处，不能按 `callee(` 取第一个）。 */
function callArgs(src, callee) {
  const at = src.indexOf(callee + '({');
  if (at < 0) return '';
  let i = at + callee.length + 1;
  let depth = 1;
  let quote = null;
  const start = i;
  for (; i < src.length && depth > 0; i++) {
    const ch = src[i];
    if (quote) { if (ch === '\\') { i++; continue; } if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
  }
  return src.slice(start, i - 1);
}

check('面板两处渲染 + 两个 ctx 的实参都带处理器（点得动）', () => {
  const rows = (panel.match(/weT\("代码块标题条原生实底"\)/g) || []).length;
  assert.ok(rows >= 2, '面板只有 ' + rows + ' 处渲染（精简版 + 兼容版各一）');
  assert.ok(panel.includes('onCodeBannerUnstick'), '面板缺 unstick 处理器引用');
  for (const [name, src, callee] of [['设置页', picker, 'renderAppearanceTab'], ['侧栏', quick, 'sidebarRenderCtx']]) {
    const args = callArgs(src, callee);
    assert.ok(args.length > 0, name + ' 找不到 ' + callee + '(...) 调用');
    for (const h of ['onCodeBannerNative', 'onCodeBannerUnstick']) {
      assert.match(args, new RegExp('(^|[\\s,{])' + h + '\\s*[,}]'),
        name + ' 的 ' + callee + ' 实参缺 ' + h + '（开关会画成只读，点了没反应）');
    }
  }
});

check('i18n：六条文案都有英文词条（标签 / 提示 / 两条 tooltip）', () => {
  for (const s of ['"代码块标题条原生实底":', '"标题条回到宿主不透明底，摘霜并停掉滚动裁切":',
    '"代码块标题条不吸顶":', '"标题条随代码块一起滚走，不再贴顶":',
    '"只影响代码块滚动贴顶的那条标题条（语言 / 自动换行 / 复制那一行）：把插件为它重铺的玻璃底板与滚动裁切动画退回宿主原生，代码块正文与其余玻璃面不变。":',
    '"宿主默认让代码块标题条 sticky 贴顶。打开后把它按回 static：滚动长代码块时标题条跟着内容一起滚走，不再固定在最上面。与「代码块标题条原生实底」可同时开。":']) {
    assert.ok(i18n.includes(s), '缺词条 ' + s);
  }
});

console.log('ALL CODE-BANNER CHECKS PASSED (' + n + ')');
