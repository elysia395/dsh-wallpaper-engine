#!/usr/bin/env node
/**
 * verify-settings-yield.mjs — #476「设置窗打开 ⇒ 壁纸让路」的行为与接线守卫。
 *
 * src/wallpaper/settings-yield.js 是浏览器安全的无模块脚本（build 内联纪律），所以在 node:vm
 * 沙箱里装真源码 + 假 document 跑行为断言；另一半判据看**接线**（主包里谁读这个标记、
 * 玻璃 CSS 有没有降霜规则）—— 只测其中一半都能"功能无声失效"：
 *   · 只有模块没有接线 ⇒ 标记打上了，但没人据此暂停播放（用户看到的效果为零）；
 *   · 只有 CSS 没有模块 ⇒ `--dsw-mask-blur` 的让路档永不匹配（死条件）。
 *
 * 判据按「坏掉会怎样」反推，每条都配负对照：
 *   1. 没有设置对话框 ⇒ 不让路（否则用户在别的浮层里看壁纸也会被暂停）；
 *   2. 玻璃没开（无 `data-we-glass-page`）⇒ 不让路（没有那层全屏霜，暂停纯属打扰）；
 *   3. 设置窗出现 ⇒ 打标记 + emit 一次（emit 是"暂停/恢复"的唯一通路）；
 *   4. 设置窗消失 ⇒ 摘标记 + emit；
 *   5. 状态没变 ⇒ 不重复 emit（否则每次 applyEffects 都白跑一轮播放同步）；
 *   6. dispose 摘干净标记（否则卸载后壁纸永远暂停）；
 *   7. 负对照：把判据换成玻璃恒挂门控 `data-we-glass-window`（玻璃模式开着就恒真）时，
 *      "没有设置窗不让路"必须判红 —— 证明第 1 条有牙（这个坑真的踩过）。
 *
 * Usage:  node test/verify-settings-yield.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { clientText } from './tools/src-scope.mjs';
import { DEFAULTS, KINDS, sanitizeFromSchema, SETTINGS_NAMESPACES } from '../lib/settings-schema.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`PASS | ${name}`);
  } catch (err) {
    console.error(`FAIL | ${name}: ${err && err.message}`);
    process.exitCode = 1;
  }
};

const YIELD_SRC = readFileSync(join(ROOT, 'src', 'wallpaper', 'settings-yield.js'), 'utf8');
const EFFECTS = readFileSync(join(ROOT, 'src', 'effects.js'), 'utf8');
const CLIENT = clientText();
const I18N = readFileSync(join(ROOT, 'src', 'i18n', 'i18n-copy-core.js'), 'utf8');
const GLASS_CSS = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-css.js'), 'utf8');
const PRISMUX_CSS = readFileSync(join(ROOT, 'src', 'styles', 'prismux.js'), 'utf8');
const GLASS_LAYER = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-layer.js'), 'utf8');
const GLASS_PANEL = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-panel.js'), 'utf8');
const COLOR_HANDLERS = readFileSync(join(ROOT, 'src', 'client', 'handlers', 'color-handlers.js'), 'utf8');
const PICKER = readFileSync(join(ROOT, 'src', 'client', 'picker-component.js'), 'utf8');
const QUICK_PANEL = readFileSync(join(ROOT, 'src', 'ui', 'quick-panel.js'), 'utf8');

/** 沙箱：假 body（属性表）+ 可切换的"设置对话框在场"+ 记录 emit 次数。 */
function makeSandbox({ glassPage = true, dialog = false, src = YIELD_SRC } = {}) {
  const attrs = new Map();
  if (glassPage) attrs.set('data-we-glass-page', '');
  const emitted = [];
  const body = {
    hasAttribute: (k) => attrs.has(k),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => { attrs.set(k, String(v)); },
    removeAttribute: (k) => { attrs.delete(k); },
  };
  const state = { dialog };
  const document = {
    body,
    querySelector: (sel) => (state.dialog && sel === '[role="dialog"]:has([data-slot="settings.section"])' ? {} : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const sandbox = {
    document,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; }
      observe() { /* 桩：不自动触发，行为由测试手动 refresh */ }
      disconnect() { /* ignore */ }
    },
    emit: () => { emitted.push(Date.now()); },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'settings-yield.js' });
  return { sandbox, attrs, state, emitted, body };
}

// ── 1/2：不该让路的两种现场 ────────────────────────────────────────────────
check('1. 没有设置对话框 ⇒ 不让路（也不 emit）', () => {
  const s = makeSandbox({ dialog: false });
  assert.equal(s.sandbox.syncSettingsYield(), false);
  assert.equal(s.attrs.has('data-we-settings-yield'), false);
  assert.equal(s.emitted.length, 0);
});

check('2. 玻璃没开（无 data-we-glass-page）⇒ 不让路', () => {
  const s = makeSandbox({ glassPage: false, dialog: true });
  assert.equal(s.sandbox.syncSettingsYield(), false);
  assert.equal(s.sandbox.settingsYieldActive(), false);
  assert.equal(s.emitted.length, 0);
});

// ── 3/4/5：让路与恢复 ─────────────────────────────────────────────────────
check('3. 设置窗出现 ⇒ 打标记 + emit 一次', () => {
  const s = makeSandbox({ dialog: true });
  s.sandbox.refreshSettingsYield();
  assert.equal(s.attrs.get('data-we-settings-yield'), '1');
  assert.equal(s.sandbox.settingsYieldActive(), true);
  assert.equal(s.emitted.length, 1);
});

check('4. 设置窗消失 ⇒ 摘标记 + 再 emit 一次（壁纸恢复播放）', () => {
  const s = makeSandbox({ dialog: true });
  s.sandbox.refreshSettingsYield();
  s.state.dialog = false;
  s.sandbox.refreshSettingsYield();
  assert.equal(s.attrs.has('data-we-settings-yield'), false);
  assert.equal(s.sandbox.settingsYieldActive(), false);
  assert.equal(s.emitted.length, 2);
});

check('5. 状态没变 ⇒ 不重复 emit（applyEffects 每次都调它）', () => {
  const s = makeSandbox({ dialog: true });
  s.sandbox.refreshSettingsYield();
  s.sandbox.refreshSettingsYield();
  s.sandbox.refreshSettingsYield();
  assert.equal(s.emitted.length, 1);
});

// ── 6：卸载 ────────────────────────────────────────────────────────────────
check('6. dispose 摘标记（否则卸载/停用后壁纸永远暂停）', () => {
  const s = makeSandbox({ dialog: true });
  s.sandbox.refreshSettingsYield();
  assert.equal(s.attrs.has('data-we-settings-yield'), true);
  s.sandbox.disposeSettingsYield();
  assert.equal(s.attrs.has('data-we-settings-yield'), false);
});

check('6b. clearEffects 真的调用 disposeSettingsYield（否则停用/HMR 后 observer 与 focusin 监听不注销）', () => {
  const clear = /function clearEffects\(\)[\s\S]*?\n\}/.exec(EFFECTS);
  assert.ok(clear, 'clearEffects 没匹配到');
  assert.match(clear[0], /if \(typeof disposeSettingsYield === "function"\) disposeSettingsYield\(\);/);
});

// ── 接线：标记被谁读、CSS 是否真有降霜规则 ──────────────────────────────────
check('7. 播放侧接线：occlusionReason 读 settingsYieldActive()（暂停/恢复的唯一通路）', () => {
  assert.match(CLIENT, /if \(selection\.pauseOnSettings === true && settingsYieldActive\(\)\) return weT\("设置窗口打开\(壁纸让路\)"\);/);
  assert.match(I18N, /"设置窗口打开\(壁纸让路\)": "Settings window open \(wallpaper yielded\)"/);
});

check('8. 玻璃 CSS 有受开关门控的让路档降霜规则（不分内外圆）', () => {
  const yieldGate = 'body\\[data-we-glass-page\\]\\[data-we-settings-yield\\]\\[data-we-shell-blur-yield="on"\\]';
  const maskPreferenceOn = ':not\\(\\[data-we-settings-mask-blur="on"\\]\\)';
  const rule = new RegExp(yieldGate + maskPreferenceOn + '\\s*\\{([\\s\\S]*?)\\}').exec(GLASS_CSS);
  assert.ok(rule, '让路档规则不存在，或未显式豁免 settingsMaskBlur 偏好门（后者必须优先）');
  // 2026-12-19 实测：壁纸已暂停时，1512x889 遮罩的 blur(2px) 仍把 GPU 从 ~52% 抬到 100%。
  // 门 = glass-page + settings-yield + shell 降霜门（liveShellBlurYield === true 时由
  // applyGlassLayer 写出；#625 后新用户默认关）。⚠️ 不分内外圆：外圆+设置窗同样 100%（用户回归）。
  assert.match(rule[1], /--dsw-mask-blur:\s*none/);
  // 旧性能开关仍负责摘底板与设置窗 ::before；只有“遮罩是否跟随全局雾化”交给更具体的
  // settingsMaskBlur 偏好门决定（两者同时打开时新开关优先，不能仍被这里强制 none）。
  assert.match(GLASS_CSS,
    new RegExp(yieldGate + '\\s*\\[role="dialog"\\]:has\\(\\[data-slot="settings\\.section"\\]\\):where\\(\\[data-we-surface-runtime="settings-window"\\]\\)::before\\s*\\{[^}]*-webkit-backdrop-filter:\\s*none[^}]*backdrop-filter:\\s*none'));
  assert.doesNotMatch(GLASS_CSS, /body\[data-we-glass-page\]\[data-we-settings-yield\]\s*\{/,
    '不得存在只按全局玻璃门就删除遮罩模糊的规则（还是要 shell 降霜门：显式关闭开关要保留磨砂）');
  // 不得给设置窗降霜门挂内圆门（外圆回归 100%）
  assert.doesNotMatch(GLASS_CSS, /\[data-we-settings-yield\]\[data-we-inner-corners-beta="on"\]/,
    '设置窗降霜门不得挂内圆门（外圆+设置窗 同样 100%）');
  // 默认档必须还在（否则所有玻璃页面的遮罩都被降档）
  assert.match(GLASS_CSS, /body\[data-we-glass-page\]\s*\{[\s\S]*?--dsw-mask-blur:\s*blur\(var\(--we-blur/);
});

check('9. 让路判据不读玻璃恒挂门控 data-we-glass-window', () => {
  const fn = /function syncSettingsYield\(\)[\s\S]*?\n\}/.exec(YIELD_SRC);
  assert.ok(fn, 'syncSettingsYield 没匹配到');
  assert.match(fn[0], /data-we-glass-page/);
  assert.doesNotMatch(fn[0], /data-we-glass-window/);
});

check('10. applyEffects 装 observer、且拖动期不再每次全文档查 :has()', () => {
  assert.match(EFFECTS, /installSettingsYieldWatch\(\);/);
  assert.match(EFFECTS, /if \(!live\) refreshSettingsYield\(\{ throttle: true \}\);/);
});

check('11. applyEffects 的兜底复核带 500ms 节流（observer 仍即时）', () => {
  assert.match(YIELD_SRC, /if \(opts && opts\.throttle && now - settingsYieldProbeAt < 500\) return;/);
});

check('negative control: 判据写成数据恒挂的 data-we-glass-window 时，"玻璃关着也让路"会判红', () => {
  const patched = YIELD_SRC.replace('body.hasAttribute("data-we-glass-page")', 'body.hasAttribute("data-we-glass-window")');
  assert.notEqual(patched, YIELD_SRC);
  // 玻璃**关**（没有 data-we-glass-page）但玻璃模式那枚恒挂门控还在 ⇒ 旧判据会误让路。
  const s = makeSandbox({ glassPage: false, dialog: true, src: patched });
  s.attrs.set('data-we-glass-window', 'on');
  assert.equal(s.sandbox.syncSettingsYield(), true);
  assert.equal(s.attrs.get('data-we-settings-yield'), '1');
});

// ── #629 设置窗遮罩模糊：schema / CSS / 运行时 / 面板接线 ───────────────────
check('12. #629 schema：settingsMaskBlur 默认 false，只认显式布尔，进外观命名空间', () => {
  assert.equal(DEFAULTS.settingsMaskBlur, false);
  assert.deepEqual(KINDS.settingsMaskBlur, { kind: 'bool' });
  assert.equal(sanitizeFromSchema({}, 'host').settingsMaskBlur, false);
  assert.equal(sanitizeFromSchema({ settingsMaskBlur: true }, 'host').settingsMaskBlur, true);
  assert.equal(sanitizeFromSchema({ settingsMaskBlur: 'true' }, 'client').settingsMaskBlur, false);
  assert.ok(SETTINGS_NAMESPACES.appearance.includes('settingsMaskBlur'));
});

check('13. #629 CSS：设置窗让路态默认摘 --dsw-mask-blur，只有显式开启的偏好门才保留全局模糊', () => {
  const rule = /body\[data-we-glass-page\]\[data-we-settings-yield\]:not\(\[data-we-settings-mask-blur="on"\]\)\s*\{([^}]*)\}/.exec(GLASS_CSS);
  assert.ok(rule, '设置窗遮罩模糊的独立规则不存在');
  assert.match(rule[1], /--dsw-mask-blur:\s*none\s*;/);
  // 只摘遮罩模糊：全局雾化、设置窗自身独立雾化与遮罩浓度都不动。
  assert.doesNotMatch(rule[1], /--we-blur|--we-settings-window-blur|--we-mask-strength|backdrop-filter/);
  // 负对照：没有 :not 偏好门的旧反逻辑规则不得存在（显式开启时撞上它就会反被摘掉模糊）。
  assert.equal(/body\[data-we-glass-page\]\[data-we-settings-yield\]\[data-we-settings-mask-blur="on"\]\s*\{[^}]*--dsw-mask-blur:\s*none/.test(GLASS_CSS), false);
  // #632 审阅：旧的 liveShellBlurYield 遮罩降霜规则必须同样让出显式偏好门；否则两个开关同时开时
  // 仍是 none。底板 / 设置窗 ::before 的旧降霜规则不受此豁免（继续省性能）。
  assert.equal(/body\[data-we-glass-page\]\[data-we-settings-yield\]\[data-we-shell-blur-yield="on"\]\s*\{[^}]*--dsw-mask-blur:\s*none/.test(GLASS_CSS), false,
    'liveShellBlurYield 的遮罩规则必须排除 settingsMaskBlur=on');
  assert.match(GLASS_CSS, /body\[data-we-glass-page\]\[data-we-settings-yield\]\[data-we-shell-blur-yield="on"\]:not\(\[data-we-settings-mask-blur="on"\]\)\s*\{[^}]*--dsw-mask-blur:\s*none/,
    '两个开关同时开启时，旧性能规则的 --dsw-mask-blur 必须让给显式偏好门');
});

check('14. #629 运行时：偏好门按显式 true 写/摘（true = 允许模糊），浅深非玻璃态与 dispose 都清理', () => {
  assert.match(GLASS_LAYER,
    /const settingsMaskBlur = selection\.settingsMaskBlur === true\s*&& liveThemeMode === "glass" && !skinYield && !bootHold;/);
  assert.match(GLASS_LAYER, /document\.body\.setAttribute\("data-we-settings-mask-blur", "on"\)/);
  assert.ok((GLASS_LAYER.match(/removeAttribute\("data-we-settings-mask-blur"\)/g) || []).length >= 2,
    '实时摘门与 dispose 清理两处都要有');
});

check('15. 设置窗遮罩模糊只在设置窗 zone 共享控件；弹窗遮罩浓度留在高级两路并用新名 + 副标题；处理器贯穿设置页与快捷面板', () => {
  assert.equal((GLASS_PANEL.match(/weT\("设置窗遮罩模糊"\)/g) || []).length, 2,
    '设置窗遮罩模糊经设置窗 sharedControls + 无分段兼容回退两处渲染，真实分段高级区无副本');
  assert.equal((GLASS_PANEL.match(/SliderRow\(weT\("弹窗遮罩浓度"\)/g) || []).length, 2,
    '分段精简高级行 + 兼容全量高级行都要用「弹窗遮罩浓度」新名');
  assert.equal((GLASS_PANEL.match(/hint: maskStrengthHint/g) || []).length, 2,
    '两路渲染的弹窗遮罩浓度都必须带同一份副标题');
  assert.ok(!GLASS_PANEL.includes('weT("遮罩浓度")') && !GLASS_PANEL.includes('weT("设置窗遮罩浓度")'),
    '旧的「遮罩浓度 / 设置窗遮罩浓度」标签不得残留');
  const sharedAt = GLASS_PANEL.indexOf('const settingsWindowSharedControls =');
  const zoneLoopAt = GLASS_PANEL.indexOf('for (const s of GLASS_SURFACES)', sharedAt);
  const sharedSrc = sharedAt >= 0 && zoneLoopAt > sharedAt ? GLASS_PANEL.slice(sharedAt, zoneLoopAt) : '';
  assert.ok(sharedSrc.includes('weT("设置窗遮罩模糊")'), '设置窗遮罩模糊必须进入设置窗 zone 的共享控件');
  assert.ok(!sharedSrc.includes('SliderRow(weT("弹窗遮罩浓度")'), '弹窗遮罩浓度不得随其它三项进入设置窗 zone');
  const flatSliderRule = /\.we-pmx-flat-row\s*>\s*\.we-picker__slider-row\s*\{([^}]*)\}/.exec(PRISMUX_CSS);
  assert.ok(flatSliderRule, '分段精简高级行里的 SliderRow 必须由同套宽度规则撑满整行');
  assert.match(flatSliderRule[1], /width:\s*100%\s*;/, '扁平高级行必须把直接挂载的滑杆铺满容器宽度');
  assert.match(flatSliderRule[1], /min-width:\s*0\s*;/, '滑杆容器必须允许窄布局收缩，不能撑破高级行');
  assert.equal((GLASS_PANEL.match(/SliderRow\(weT\("弹窗遮罩浓度"\)[^;]*?tooltip:/g) || []).length, 2,
    '分段版与完整版的弹窗遮罩浓度滑杆都必须提供同一个范围提示');
  assert.match(COLOR_HANDLERS, /const onSettingsMaskBlur = \(next\) => \{\s*setSetting\("settingsMaskBlur", next === true\);\s*emit\(\);/);
  assert.match(PICKER, /\bonSettingsMaskBlur\b/);
  assert.match(QUICK_PANEL, /\bonSettingsMaskBlur\b/);
});

check('16. 内圆工作台整块隐藏（标题/全部跟随全局/窗口外框/右侧栏），只保留其他区域玻璃；外框双侧门生效', () => {
  assert.ok(!GLASS_PANEL.includes('promotedZonesCard'), '内圆不再复用含工作台分区元素的旧 promotedZonesCard');
  assert.match(GLASS_PANEL,
    /innerRoundOtherZonesNode:\s*betaOn && tabbed \? betaMoreNode : null/,
    '内圆只在「其他区域玻璃」节点存在时才保留该分组');
  assert.match(GLASS_PANEL,
    /innerRoundOtherZonesNode = beta\.innerRoundOtherZonesNode;/,
    '主函数必须把 betaZones 块返回的其他区域节点接到最终渲染里');
  assert.match(GLASS_PANEL,
    /innerRoundOn && tabbed && innerRoundOtherZonesNode && React\.createElement\("div", \{\s*className: "we-pmx-subgroup we-pmx-zones-wrap",\s*key: "gz-inner-round-other-zones",\s*\},\s*innerRoundOtherZonesNode,\s*\)/);
  assert.match(GLASS_PANEL,
    /const betaMoreNode = betaMore\.length > 0 && React\.createElement\(React\.Fragment, null,\s*React\.createElement\("div", \{ className: "we-pmx-zones-more-head" \}/,
    '其他区域玻璃标题必须是内圆分组节点的第一个子项，:first-child 规则才会命中');
  assert.match(GLASS_PANEL,
    /const frameOff = betaOn\s*\? !\(lsZone && lsZone\.mode !== "off" && tbZone && tbZone\.mode !== "off"\)/);
  const glassSrc = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass.js'), 'utf8');
  assert.match(glassSrc, /const innerWindowFrameGate = selection\.glassInnerCornersBeta !== true\s*\|\| \(selection\.leftSidebarGlass === true && selection\.titlebarGlass === true\);/);
  const firstMoreHeadRule = /\.we-pmx-subgroup > \.we-pmx-zones-more-head:first-child \{\s*padding-top: 0;\s*border-top: 0;\s*\}/;
  assert.match(PRISMUX_CSS, firstMoreHeadRule);
  assert.match(PRISMUX_CSS, /\.we-pmx-zones-more-head \{\s*padding-top: 8px;\s*border-top: 1px solid var\(--we-pmx-border\);\s*\}/,
    '普通工作台分区下的其他区域玻璃标题仍要保留自己的分隔线');
  // 负对照：变异成无 :first-child 的宽泛选择器（会连带抹掉外圆工作台卡下方的正常分隔线）必须判红。
  const broadened = PRISMUX_CSS.replace('> .we-pmx-zones-more-head:first-child', '> .we-pmx-zones-more-head');
  assert.notEqual(broadened, PRISMUX_CSS);
  assert.equal(firstMoreHeadRule.test(broadened), false);
});

console.log(`\n${passed} checks passed`);
