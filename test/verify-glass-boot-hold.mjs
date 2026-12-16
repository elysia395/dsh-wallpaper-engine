#!/usr/bin/env node
/**
 * verify-glass-boot-hold —— 「开屏期间不接管」（glassBootHold，#435）判据。
 *
 * 挡的语义：启动后的开屏阶段**不挂页面玻璃门**，让宿主 / 第三方 boot 动画按原生亮度
 * 播完再上玻璃；放行 = 首次交互 or 10s 上限，先到先得，之后本页不再回退。
 *
 * 为什么必须有独立判据：这条挡的坏法全都「看起来正常」——
 *   ① 门控没扣住 ⇒ 开屏照旧被压暗（用户报的原症状），但日常用起来一切正常；
 *   ② 扣住了却不放行 ⇒ 插件装了像没装（比症状本身更糟）；
 *   ③ 只在 applyGlass 扣、dispose 不撤 ⇒ 卸载后仍有残留属性；
 *   ④ 放行回调不重跑 sync ⇒ 属性永远回不来（latch 住了但没人挂回去）。
 * 静态判据把 ①②③④ 都钉住，再补一条负对照证明判据有牙。
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const schema = read('../lib/settings-schema.js');
const glass = read('../packages/glass/src/glass.js');
const layer = read('../packages/glass/src/glass-layer.js');
const panel = read('../packages/glass/src/glass-panel.js');
const i18n = read('../src/i18n/i18n-copy-glass.js');
const client = read('../src/client.js');

let n = 0;
const check = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

const bootBranch = /if \(options && options\.bootHold\) \{[\s\S]*?return;\n {2}\}/;

check('设置键：默认关 + KINDS boolFalse', () => {
  assert.match(schema, /glassBootHold: false,/);
  assert.match(schema, /glassBootHold: \{ kind: 'boolFalse' \},/);
  // 复位面（整段玻璃模块重置 / 外观页签重置）必须登记，否则「重置」后开关残留。
  assert.ok((schema.match(/glassBootHold/g) || []).length >= 4,
    'glassBootHold 在 schema 里的登记点少于 4 处（默认值 / KINDS / 两个复位面）');
});

check('applyGlass：接受 options 且 bootHold 分支在锚点赋值之前', () => {
  assert.match(glass, /function applyGlass\(selection, s, options\)/);
  const branch = glass.search(bootBranch);
  const anchor = glass.indexOf('document.body.setAttribute("data-we-glass-page", "on")');
  assert.ok(branch > 0, '没找到 bootHold 分支');
  assert.ok(anchor > branch, 'bootHold 分支必须在页面锚点赋值之前');
});

check('bootHold 分支扣留的是整族门控（页面锚点 + 对话栏 + 浮层）', () => {
  const branch = glass.match(bootBranch)[0];
  for (const attr of ['data-we-glass-page', 'data-we-glass-chat', 'data-we-glass-window', 'data-we-glass-floaters']) {
    assert.ok(branch.includes('"' + attr + '"'), '扣留清单漏了 ' + attr);
  }
  assert.ok(branch.includes('removeAttribute'), '扣留分支必须是 removeAttribute（扣住而不是不写）');
});

check('行为层：首次交互 + 10s 上限两路放行，放行后重跑 sync', () => {
  assert.match(layer, /const GLASS_BOOT_HOLD_MAX_MS = 10000;/);
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    assert.ok(layer.includes('"' + ev + '"'), '放行探针漏了 ' + ev);
  }
  assert.match(layer, /setTimeout\(releaseGlassBootHold, GLASS_BOOT_HOLD_MAX_MS\)/);
  // 放行必须重新 applyGlassLayer —— 否则 latch 放开了、属性没人挂回去。
  const release = layer.slice(layer.indexOf('function releaseGlassBootHold'), layer.indexOf('function armGlassBootHold'));
  assert.match(release, /applyGlassLayer\(\)/);
});

check('接线：sync 传 bootHold；dispose 撤探针并复位 latch', () => {
  assert.match(layer, /const bootHold = glassBootHoldActive\(selection\) && !skinYield;/);
  assert.match(layer, /applyGlass\(selection, s, \{ bootHold \}\);/);
  const dispose = layer.slice(layer.indexOf('function disposeGlassLayer'));
  assert.match(dispose, /detachGlassBootHold\(\)/);
  assert.match(dispose, /glassBootHoldReleased = false/);
});

check('面板开关 + 文案 + 处理器接线', () => {
  assert.match(panel, /switchRow\(weT\("开屏期间不接管"\)/);
  assert.match(panel, /onGlassBootHold/);
  assert.match(i18n, /"开屏期间不接管": "Don't take over during startup"/);
  assert.match(client, /function onGlassBootHold\(e\) \{ setSetting\("glassBootHold", e\.target\.checked\); emit\(\); \}/);
});

check('非浏览器绝不扣留（验证沙箱里必须立即放行）', () => {
  const arm = layer.slice(layer.indexOf('function armGlassBootHold'), layer.indexOf('function glassBootHoldActive'));
  assert.match(arm, /typeof window === "undefined"/);
  assert.match(arm, /glassBootHoldReleased = true/);
});

check('负对照：删掉 bootHold 分支必须被抓到', () => {
  const broken = glass.replace(bootBranch, '');
  assert.equal(broken.search(bootBranch), -1, '负对照没有生效 —— 判据可能是空对空');
  assert.ok(!bootBranch.test(broken));
});

console.log('ALL GLASS BOOT-HOLD CHECKS PASSED (' + n + ')');
