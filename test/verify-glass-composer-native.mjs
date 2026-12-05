#!/usr/bin/env node
/**
 * verify-glass-composer-native —— 「输入框原生挡」（composerNative，#435）判据。
 *
 * 挡的语义：**只把输入卡（composer）退回宿主原生**，气泡 / 侧栏 / 设置窗的玻璃不变。
 * 实现与「正文原生挡」同形：不关规则，而是在 composer 子树里把 `--dsw-specific-input-major`
 * 重声明回宿主静态值，并用 `:not([data-we-composer-native])` 把 composer 的玻璃规则挡在外面。
 *
 * 为什么必须有独立判据：这条挡只改一枚令牌 + 一组选择器，改错了的后果是「半玻璃」——
 * 没有霜、底色仍半透明，页面上看起来像可用，实际是半成品。静态判据能当场抓住：
 *   ① 键存在且默认关（不让它以默认值偷跑）；
 *   ② 门控属性成对写入/摘除（漏摘 = 关掉开关仍生效）；
 *   ③ 浅/深两套宿主静态值都在（缺一套 = 某个主题下半玻璃）；
 *   ④ 每条 composer 玻璃规则都带门控（漏一条 = 该条仍画玻璃）；
 *   ⑤ 负对照：把门控抹掉必须被抓到（证明判据有牙，不是空对空）。
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../packages/glass/src/glass-css.js');
const layer = read('../packages/glass/src/glass-layer.js');
const schema = read('../lib/settings-schema.js');
const panel = read('../packages/glass/src/glass-panel.js');
const i18n = read('../src/i18n/i18n-copy-glass.js');

const GATE = ':not([data-we-composer-native])';
const gateCount = (s) => (s.match(/:not\(\[data-we-composer-native\]\)/g) || []).length;

let n = 0;
const check = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

check('设置键：默认关 + KINDS boolFalse', () => {
  assert.match(schema, /composerNative: false,/);
  assert.match(schema, /composerNative: \{ kind: 'boolFalse' \},/);
});

check('门控属性：写入与两处摘除成对', () => {
  assert.match(layer, /setAttribute\("data-we-composer-native", "on"\)/);
  assert.ok((layer.match(/removeAttribute\("data-we-composer-native"\)/g) || []).length >= 2,
    'setAttribute 有、removeAttribute 不足两处（正常路径 + dispose 各一）');
});

check('CSS 回退块：浅色与深色各一套宿主静态值', () => {
  assert.match(css, /body\[data-we-composer-native\]\[data-we-glass-page\] \[data-composer-card\] \{/);
  assert.match(css, /--dsw-specific-input-major: var\(--dsw-static-neutral-bluish-00, #ffffff\);/);
  assert.match(css, /body\[data-ds-dark-theme\]\[data-we-composer-native\]\[data-we-glass-page\] \[data-composer-card\]/);
  assert.match(css, /--dsw-specific-input-major: var\(--dsw-static-neutral-bluish-850, #2c2c2e\);/);
});

check('composer 玻璃规则全部带门控（含软件渲染回退）', () => {
  assert.ok(gateCount(css) >= 5, '门控数量 ' + gateCount(css) + ' < 5');
  // 每条以 composer 卡片为目标、且会画玻璃的规则都必须带门控。
  const lines = css.split('\n').filter((l) => /\[data-composer-card\]|\[data-composer-seat\]/.test(l)
    && /body\[data-we-glass/.test(l) && !/::?not/.test(l));
  assert.deepEqual(lines.filter((l) => !l.includes(GATE)), [],
    '存在未带门控的 composer 玻璃规则：\n' + lines.filter((l) => !l.includes(GATE)).join('\n'));
});

check('移动布局让路（#480）：composer 自动退回原生，且不改写用户设置', () => {
  // dsh-mobile 只给中心列打标记、不重组 composer DOM ⇒ 卡片不再建立层叠上下文，
  // ::before 霜层沉到面板背后。判据钉住：探测标记真读、让路条件与用户开关共用同一条
  // 写入通道（不是另起一套属性），且设置值不被改写。
  assert.ok(layer.includes("[data-dsh-mobile-center]"), '移动布局探测必须认 dsh-mobile 的公开标记');
  assert.ok(layer.includes("selection.composerNative === true || mobileLayoutActive()"),
    '让路条件 = 用户开关 或 移动布局');
  assert.ok(layer.includes("syncComposerNativeGate(selection);"),
    'applyGlassLayer 必须经唯一写入口落下门控');
});

check('面板开关与文案接线', () => {
  assert.match(panel, /switchRow\(weT\("输入框保留原生"\)/);
  assert.match(panel, /onComposerNative/);
  assert.match(i18n, /"输入框保留原生": "Keep the composer native"/);
});

check('负对照：抹掉门控必须被抓到', () => {
  const broken = css.split(GATE).join('');
  assert.ok(gateCount(broken) < 5, '负对照没有生效 —— 判据可能是空对空');
});

console.log('ALL COMPOSER-NATIVE CHECKS PASSED (' + n + ')');
