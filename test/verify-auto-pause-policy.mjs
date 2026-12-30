#!/usr/bin/env node
/**
 * verify-auto-pause-policy.mjs — 「自动暂停」从静默行为改成显式性能开关后的策略守卫。
 *
 * 覆盖：
 *   A. 行为（vm 沙箱跑真实 verdict 函数）：总开关关闭 ⇒ 所有自动触发源失效且有效播放为真；
 *      各子开关关闭只关自己那一路；全部触发源单独命中时 reason / isEffectivelyPlaying /
 *      playbackStatusText 符合预期；用户暂停仍是「用户暂停」。
 *   B. 接线（源码契约）：软渲染探测、Linux 遮挡投递、外置场景 BGM、看护隐藏保护、
 *      UI 开关与处理器/ctx/文案、schema 默认值。
 * 运行：node test/verify-auto-pause-policy.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import * as schema from '../lib/settings-schema.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log('✓ ' + name); }
  catch (err) { failed++; console.log('✗ ' + name + ' — ' + (err && err.message)); }
};

const CLIENT = read('src/client.js');
const start = CLIENT.indexOf('function autoPauseEnabled() {');
const end = CLIENT.indexOf('\n\n// ── 真实播放态回写', start);
assert.ok(start > 0 && end > start, 'client.js 找不到 autoPauseEnabled..isEffectivelyPlaying 代码块');
const verdictSrc = CLIENT.slice(start, end);

const prelude = [
  'let selection = { playing: true, autoPauseEnabled: true, pauseOnHidden: true, pauseOnIdle: true, pauseOnSettings: true, pauseOnCovered: true };',
  'let hiddenHoldActive = false;',
  'let idleAwayActive = false;',
  'let weBattery = null;',
  'let __caps = { blurPause: false };',
  'let __focus = true;',
  'let __rendererPaused = false;',
  'let __softPause = false;',
  'let __yield = false;',
  'const document = { get hidden() { return false; }, hasFocus: function () { return __focus; } };',
  'function __reset(o) {',
  '  o = o || {};',
  '  selection = Object.assign({ playing: true, autoPauseEnabled: true, pauseOnHidden: true, pauseOnIdle: true, pauseOnSettings: true, pauseOnCovered: true }, o.selection || {});',
  '  hiddenHoldActive = Boolean(o.hiddenHold);',
  '  idleAwayActive = Boolean(o.idleAway);',
  '  weBattery = o.battery === undefined ? null : o.battery;',
  '  __caps = { blurPause: o.blurPause === true };',
  '  __focus = o.blur !== true;',
  '  __rendererPaused = o.covered === true;',
  '  __softPause = o.soft === true;',
  '  __yield = o.yield === true;',
  '}',
  'function adapterCaps() { return __caps; }',
  'function settingsYieldActive() { return __yield; }',
  'function occlusionRendererPaused() { return __rendererPaused; }',
  'function liveSoftRenderPauseOn() { return __softPause; }',
  'function weT(key, params) {',
  '  if (!params) return key;',
  '  return String(key).replace(/\\{(\\w+)\\}/g, function (m, n) { return Object.prototype.hasOwnProperty.call(params, n) ? String(params[n]) : m; });',
  '}',
].join('\n');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(prelude + '\n' + verdictSrc, sandbox, { filename: 'auto-pause-policy-under-test.js' });

const R_HIDDEN = '标签页隐藏(pauseOnHidden)';
const R_IDLE = '人离开(空闲)';
const R_SETTINGS = '设置窗口打开(壁纸让路)';
const R_BLUR = '窗口失焦(pauseOnBlur)';
const R_BATTERY = '电池供电(pauseOnBattery)';
const R_COVERED = '场景几乎完全被遮挡';
const R_SOFT = '软件渲染(自动暂停实时渲染)';
const R_USER = '用户暂停';
const st = (reason) => ' · 自动暂停（' + reason + '）';

// ── A. 行为 ───────────────────────────────────────────────────────────────
check('A1 默认无触发：有效播放为真、无自动暂停原因、状态后缀为播放中', () => {
  sandbox.__reset({});
  assert.equal(sandbox.isEffectivelyPlaying(), true);
  assert.equal(sandbox.autoPauseReason(), '');
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), ' · 播放中');
});

check('A2 各触发源单独命中 → 原因正确且有效播放为假', () => {
  const cases = [
    [{ hiddenHold: true }, R_HIDDEN],
    [{ idleAway: true }, R_IDLE],
    [{ yield: true }, R_SETTINGS],
    [{ selection: { playing: true, pauseOnBlur: true }, blurPause: true, blur: true }, R_BLUR],
    [{ selection: { playing: true, pauseOnBattery: true }, battery: { charging: false } }, R_BATTERY],
    [{ covered: true }, R_COVERED],
  ];
  for (const [state, reason] of cases) {
    sandbox.__reset(state);
    assert.equal(sandbox.autoPauseReason(), reason, 'reason for ' + reason);
    assert.equal(sandbox.occlusionActive(), reason === R_COVERED ? false : true, 'occlusionActive for ' + reason);
    assert.equal(sandbox.isEffectivelyPlaying(), false, 'isEffectivelyPlaying for ' + reason);
  }
});

check('A3 总开关关闭 ⇒ 所有自动触发源失效，有效播放为真', () => {
  sandbox.__reset({
    selection: { playing: true, autoPauseEnabled: false, pauseOnHidden: true, pauseOnIdle: true, pauseOnSettings: true, pauseOnCovered: true, pauseOnBlur: true, pauseOnBattery: true },
    hiddenHold: true, idleAway: true, yield: true, blurPause: true, blur: true,
    battery: { charging: false }, covered: true, soft: true,
  });
  assert.equal(sandbox.autoPauseReason(), '');
  assert.equal(sandbox.occlusionReason(), '');
  assert.equal(sandbox.isEffectivelyPlaying(), true);
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), ' · 播放中');
});

check('A4 子开关各自关闭只关自己那一路（总开关仍开）', () => {
  const cases = [
    [{ hiddenHold: true, selection: { playing: true, pauseOnHidden: false } }, 'pauseOnHidden'],
    [{ idleAway: true, selection: { playing: true, pauseOnIdle: false } }, 'pauseOnIdle'],
    [{ yield: true, selection: { playing: true, pauseOnSettings: false } }, 'pauseOnSettings'],
    [{ covered: true, selection: { playing: true, pauseOnCovered: false } }, 'pauseOnCovered'],
    [{ covered: true, selection: { playing: true, autoPauseEnabled: false } }, 'autoPauseEnabled'],
    [{ hiddenHold: true, selection: { playing: true, autoPauseEnabled: false } }, 'autoPauseEnabled(hidden)'],
  ];
  for (const [state, label] of cases) {
    sandbox.__reset(state);
    assert.equal(sandbox.autoPauseReason(), '', label + ' must not pause');
    assert.equal(sandbox.isEffectivelyPlaying(), true, label + ' must stay playing');
  }
  // 页面遮挡是独立增强：只要它开启，渲染器的遮挡暂停镜像就仍然属于自动暂停，
  // 不能因旧的 Linux 桌面开关为 false 而被误判为「手动暂停/正在播放」。
  sandbox.__reset({ covered: true, selection: { playing: true, pauseOnCovered: false, pageOcclusionEnabled: true } });
  assert.equal(sandbox.autoPauseReason(), R_COVERED);
  assert.equal(sandbox.isEffectivelyPlaying(), false);
  sandbox.__reset({ covered: true, selection: { playing: true, pauseOnCovered: false, pageOcclusionEnabled: false } });
  assert.equal(sandbox.autoPauseReason(), '');
  assert.equal(sandbox.isEffectivelyPlaying(), true);
});

check('A5 软渲染暂停命中：autoPauseReason 给原因（isEffectivelyPlaying 本身不含它），状态后缀替换播放中', () => {
  sandbox.__reset({ soft: true, selection: { playing: true, type: 'scene' } });
  assert.equal(sandbox.autoPauseReason(), R_SOFT);
  assert.equal(sandbox.isEffectivelyPlaying(), true);
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), st(R_SOFT));
  // 软渲染探测值是全局缓存：非 live 形态（视频/图片）不得被误报为软渲染自动暂停。
  sandbox.__reset({ soft: true, selection: { playing: true, type: 'video' } });
  assert.equal(sandbox.autoPauseReason(), '');
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), ' · 播放中');
  sandbox.__reset({ soft: true, selection: { playing: true, type: 'scene', autoPauseEnabled: false } });
  assert.equal(sandbox.autoPauseReason(), '');
});

check('A6 用户暂停仍归「用户暂停」，状态后缀为已暂停（不被自动原因覆盖）', () => {
  sandbox.__reset({ selection: { playing: false }, idleAway: true });
  assert.equal(sandbox.isEffectivelyPlaying(), false);
  assert.equal(sandbox.livePauseReason(), R_USER);
  assert.equal(sandbox.playbackStatusText(sandbox.selection, false), ' · 已暂停');
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), ' · 已暂停');
});

check('A7 自动暂停时视频/直播状态后缀都显示「· 自动暂停（原因）」', () => {
  sandbox.__reset({ yield: true });
  assert.equal(sandbox.playbackStatusText(sandbox.selection, false), st(R_SETTINGS));
  assert.equal(sandbox.playbackStatusText(sandbox.selection, true), st(R_SETTINGS));
});

check('A8 电池策略三态边界：pause 触发暂停（受总开关管辖）、saver/off 绝不触发暂停', () => {
  sandbox.__reset({ selection: { playing: true, pauseOnBattery: 'pause' }, battery: { charging: false } });
  assert.equal(sandbox.autoPauseReason(), R_BATTERY, "pause + 电池供电 => pause reason");
  assert.equal(sandbox.isEffectivelyPlaying(), false);

  sandbox.__reset({ selection: { playing: true, pauseOnBattery: 'pause' }, battery: { charging: true } });
  assert.equal(sandbox.autoPauseReason(), '', 'pause + 接通电源 => 不暂停');
  assert.equal(sandbox.isEffectivelyPlaying(), true);

  sandbox.__reset({ selection: { playing: true, autoPauseEnabled: false, pauseOnBattery: 'pause' }, battery: { charging: false } });
  assert.equal(sandbox.autoPauseReason(), '', 'pause 仍受 autoPauseEnabled 总开关管辖');
  assert.equal(sandbox.isEffectivelyPlaying(), true);

  for (const autoOn of [true, false]) {
    sandbox.__reset({ selection: { playing: true, autoPauseEnabled: autoOn, pauseOnBattery: 'saver' }, battery: { charging: false } });
    assert.equal(sandbox.autoPauseReason(), '', 'saver 只限帧不暂停，autoPauseEnabled=' + autoOn);
    assert.equal(sandbox.isEffectivelyPlaying(), true, 'saver 下有效播放态保持真');
  }

  sandbox.__reset({ selection: { playing: true, pauseOnBattery: 'off' }, battery: { charging: false } });
  assert.equal(sandbox.autoPauseReason(), '', 'off 在电池供电下不处理');
  assert.equal(sandbox.isEffectivelyPlaying(), true);
});

// ── B. 接线与 schema 契约 ──────────────────────────────────────────────────
check('B1 schema：4 个新键默认 true / bool，并归 playback 重置与 core 命名空间', () => {
  for (const k of ['autoPauseEnabled', 'pauseOnIdle', 'pauseOnSettings', 'pauseOnCovered']) {
    assert.equal(schema.DEFAULTS[k], true, k + ' default');
    assert.equal(schema.KINDS[k].kind, 'bool', k + ' kind');
    assert.ok(schema.RESET_TABS.playback.includes(k), k + ' in RESET_TABS.playback');
    assert.equal(schema.settingsNamespaceOf(k), 'core', k + ' namespace');
    assert.equal(schema.sanitizeFromSchema({ [k]: false }, 'host')[k], false, k + ' explicit false kept');
    assert.equal(schema.sanitizeFromSchema({}, 'client')[k], true, k + ' missing -> true');
  }
});

check('B1b schema：pageOcclusionEnabled 是独立默认关闭的性能键，归 playback 重置与 core，不随外观预设', () => {
  const k = 'pageOcclusionEnabled';
  assert.equal(schema.DEFAULTS[k], false, k + ' default');
  assert.equal(schema.KINDS[k].kind, 'bool', k + ' kind');
  assert.ok(schema.RESET_TABS.playback.includes(k), k + ' in RESET_TABS.playback');
  assert.equal(schema.settingsNamespaceOf(k), 'core', k + ' namespace');
  assert.equal(schema.sanitizeFromSchema({ [k]: true }, 'host')[k], true, k + ' explicit true kept');
  assert.equal(schema.sanitizeFromSchema({}, 'client')[k], false, k + ' missing -> false');
  assert.ok(!schema.PROFILE_PRESET_KEYS.includes(k), k + ' must not be in profile presets');
  assert.ok(schema.PRESET_EXCLUDED_KEYS.includes(k), k + ' must be explicitly excluded');
});

check('B1c schema：idleProbeEnabled 显式默认 false（kind bool），归 playback 重置与 core，预设排除、重置即回关', () => {
  const k = 'idleProbeEnabled';
  assert.equal(schema.DEFAULTS[k], false, k + ' default false');
  assert.equal(schema.KINDS[k].kind, 'bool', k + ' kind bool');
  assert.ok(schema.RESET_TABS.playback.includes(k), k + ' in RESET_TABS.playback');
  assert.equal(schema.settingsNamespaceOf(k), 'core', k + ' namespace core');
  assert.ok(schema.PRESET_EXCLUDED_KEYS.includes(k) && !schema.PROFILE_PRESET_KEYS.includes(k), k + ' excluded from presets');
  assert.equal(schema.DEFAULTS.settingsVersion, 11, '不抬 SETTINGS_VERSION（缺键直接落 DEFAULT false，不靠迁移）');
  for (const side of ['host', 'client']) {
    for (const raw of [{}, { idleProbeEnabled: undefined }, { idleProbeEnabled: null }, { idleProbeEnabled: 'true' }, { idleProbeEnabled: 1 }, { pauseOnIdle: true, autoPauseEnabled: true }]) {
      assert.equal(schema.sanitizeFromSchema(raw, side)[k], false, side + ' 缺键/畸形/旧 pauseOnIdle=true 均落 false: ' + JSON.stringify(raw));
    }
    assert.equal(schema.sanitizeFromSchema({ idleProbeEnabled: true }, side)[k], true, side + ' 显式 true 保留');
    const rt = schema.sanitizeFromSchema(schema.serializeSettings(schema.sanitizeFromSchema({ idleProbeEnabled: true }, side)), side);
    assert.equal(rt[k], true, side + ' serializeSettings 往返保留显式 true');
  }
  // 重置判据直接证明「重置后回 DEFAULT（false = 关）」，绝不因重置变开。
  const resetSrc = read('src/client/handlers/reset-and-accent-handlers.js');
  assert.match(resetSrc, /DEFAULTS/, '重置以 schema DEFAULTS 为真源');
});

check('B2 软渲染判定：liveSoftRenderPauseOn 读 autoPauseEnabled 总开关', () => {
  const probe = read('src/live-layer/probe.js');
  assert.match(probe, /function liveSoftRenderPauseOn\(\) \{[\s\S]{0,260}?selection\.autoPauseEnabled === true[\s\S]{0,80}?selection\.sceneSoftRenderPause === true/);
});

check('B3 遮挡投递：总开关/子开关关闭时不投 setOcclusion，改为 clear 并复位镜像', () => {
  const occ = read('src/wallpaper/occlusion.js');
  assert.match(occ, /function occlusionPolicyEnabled\(\) [\s\S]{0,180}?autoPauseEnabled[\s\S]{0,200}?selection\.pauseOnCovered === true/);
  assert.match(occ, /function pageOcclusionOn\(\) [\s\S]{0,180}?autoPauseEnabled[\s\S]{0,180}?selection\.pageOcclusionEnabled === true/);
  assert.match(occ, /const hostOcclusionOn = occlusionPolicyEnabled\(\);\s*if \(!hostOcclusionOn && !pageOcclusionOn\(\)\) \{/);
  assert.match(occ, /if \(!hostOcclusionOn\) \{\s*resetOcclusionBackoff\(\);\s*deliverOcclusionSnapshot\(frame, LOCAL_PAGE_OCCLUSION_SNAPSHOT, targetOrigin\);\s*return;\s*\}\s*const request = tryOcclusionFetch\(\);/);
  assert.match(occ, /if \(!snap \|\| \(!occlusionPolicyEnabled\(\) && !pageOcclusionOn\(\)\)\) \{\s*stopOcclusionPanelWatch\(\);\s*occlusionRendererPause = false;\s*deliverOcclusionOp\(frame, 'clearOcclusion'/);
  assert.match(occ, /function collectOcclusionPanels\([\s\S]{0,140}?if \(!pageOcclusionOn\(\)/);
  assert.match(occ, /const hasHost = occlusionPolicyEnabled\(\)\s*&& snap\.own/);
});

check('B4 看护隐藏保护：liveWatchdogHeld 显式并上 document.hidden（isEffectivelyPlaying 不再硬短路）', () => {
  const watch = read('src/live-layer/watch.js');
  assert.match(watch, /function liveWatchdogHeld\(\) \{[\s\S]{0,220}?document\.hidden === true[\s\S]{0,120}?!isEffectivelyPlaying\(\)/);
  assert.match(watch, /\} else if \(liveWatchdogHeld\(\)\) \{/);
  assert.match(watch, /if \(liveWatchdogHeld\(\)\) \{ watch\.stall = 0; watch\.resumed = false; return; \}/);
  assert.match(watch, /function liveFrameShouldDefer\(\) \{\s*return liveWatchdogHeld\(\);/);
  assert.match(watch, /function armDeferredLiveFrame\(frame\) \{[\s\S]{0,180}?if \(liveWatchdogHeld\(\)\) return false;/);
  assert.doesNotMatch(CLIENT, /if \(typeof document !== "undefined" && document\.hidden\) return false;[\s\S]{0,120}?return selection\.playing && !occlusionActive\(\)/);
});

check('B5 外置场景 BGM 跟随统一有效播放态', () => {
  const audio = read('src/client/audio-playback.js');
  assert.match(audio, /if \(!isEffectivelyPlaying\(\)\) \{\s*try \{ sceneAudioEl\.pause\(\); \}/);
});

check('B6 处理器与调用点：4 个新开关写入设置 + picker/quick-panel ctx 带处理器', () => {
  const handlers = read('src/client/handlers/settings-toggle-handlers.js');
  for (const fn of ['onAutoPauseEnabled', 'onPauseOnIdle', 'onIdleProbeEnabled', 'onPauseOnSettings', 'onPauseOnCovered', 'onPageOcclusionEnabled']) {
    assert.match(handlers, new RegExp('function ' + fn + '\\(next\\) \\{ setSetting\\("[A-Za-z]+", next === true\\); emit\\(\\); \\}'));
  }
  const picker = read('src/client/picker-component.js');
  const quick = read('src/ui/quick-panel.js');
  for (const fn of ['onAutoPauseEnabled', 'onPauseOnIdle', 'onIdleProbeEnabled', 'onPauseOnSettings', 'onPauseOnCovered', 'onPageOcclusionEnabled']) {
    assert.ok(picker.includes(fn), 'picker ctx missing ' + fn);
    assert.ok(quick.includes('typeof ' + fn + ' === "function"'), 'quick ctx missing ' + fn);
  }
  assert.match(quick, /typeof playbackStatusText === "function"[\s\S]{0,160}?playbackStatusText\(sel, playbackLive\)/);
});

check('B7 UI：播放与节能有总开关/人离开/设置窗/遮挡行与英文词条；软渲染开关受总开关门控', () => {
  const tabs = read('src/panel-tabs.js');
  const effects = read('src/panel-tabs/effects.js');
  const glass = read('src/i18n/i18n-copy-glass.js');
  const core = read('src/i18n/i18n-copy-core.js');
  for (const s of ['自动暂停', '人离开时暂停（Windows）', '打开设置窗口时暂停', '被其他窗口大幅遮挡时暂停场景（Linux X11）', '按页面遮挡自动降低场景帧率']) {
    assert.ok(tabs.includes('weT("' + s + '")'), 'panel-tabs missing ' + s);
    assert.ok(glass.includes('"' + s + '"'), 'dictionary missing ' + s);
  }
  assert.ok(!tabs.includes('场景被遮挡时降帧或暂停') && !glass.includes('场景被遮挡时降帧或暂停'),
    '页面增强已拆成独立开关，不能再用泛化的遮挡标签覆盖桌面开关');
  assert.match(tabs, /sel\.pageOcclusionEnabled === true, ctx\.onPageOcclusionEnabled/);
  assert.match(tabs, /typeof ctx\.onAutoPauseEnabled === "function" && switchRow\(weT\("自动暂停"\)/);
  // 各明确暂停子开关（含软渲染暂停）收进可收纳「暂停条件」折叠；总开关常驻在折叠外。
  // 页面遮挡降帧不是暂停条件：从折叠内提取到「播放与节能」父卡，放在分割线之后、
  // 与右栏/底板降模糊等其它性能开关同级（运行时仍受自动暂停总开关管辖）。
  assert.match(tabs, /React\.createElement\("details", \{ className: "we-picker__adv-fold we-picker__adv-fold--no-topline", key: "fx-auto-pause-conditions" \}/);
  assert.match(tabs, /React\.createElement\("summary", null, weT\("暂停条件"\)\)/);
  // 分割线不得夹在总开关与「暂停条件」之间：暂停折叠摘掉自身顶边，由折叠之后的 subdivider 分隔其它条件。
  assert.match(tabs, /key: "fx-pause-divider"/);
  const foldAt = tabs.indexOf('key: "fx-auto-pause-conditions"');
  const dividerAt = tabs.indexOf('key: "fx-pause-divider"');
  assert.ok(foldAt > 0 && dividerAt > foldAt && dividerAt < tabs.indexOf('typeof onLiveGlassBlurYield === "function"', dividerAt),
    '分割线必须位于暂停条件折叠之后、其它条件（降模糊）之前');
  const pageOcclusionAt = tabs.indexOf('key: "fx-page-occlusion"');
  assert.ok(pageOcclusionAt > dividerAt && pageOcclusionAt < tabs.indexOf('typeof onLiveGlassBlurYield === "function"', dividerAt),
    '按页面遮挡自动降低场景帧率必须在暂停条件折叠之外（分割线之后、其它性能开关之前）');
  assert.ok(!tabs.slice(foldAt, dividerAt).includes('fx-page-occlusion'),
    '暂停条件折叠体内不得再包含页面遮挡自动降帧');
  const prismux = read('src/styles/prismux.js');
  assert.match(prismux, /\.we-picker__adv-fold\.we-picker__adv-fold--no-topline \{[\s\S]{0,160}?border-top: 0 !important;/);
  assert.match(tabs, /sel\.sceneLive === true && Boolean\(sel\.sceneLiveSrc \|\| sel\.webLiveSrc\) && typeof ctx\.onSceneSoftRenderPause === "function" && switchRow\(weT\("软件渲染时暂停实时渲染"\)/);
  assert.ok(!effects.includes('scene-soft-render-pause'), '软渲染暂停行应已从「实时渲染」卡挪入暂停条件折叠');
  assert.ok(glass.includes('"暂停条件"'));
  assert.ok(tabs.includes('不透明的侧栏') && tabs.includes('Linux X11') && core.includes('"' + R_COVERED + '"'),
    '说明应区分页面面板与 Linux X11 的桌面窗口遮挡，并翻译暂停原因');
  // 面板保持简洁：已删除的子项提示不得在源码或词表里复活（软渲染那条住 i18n-copy-panel）。
  const panelDict = read('src/i18n/i18n-copy-panel.js');
  for (const h of ['窗口被隐藏或最小化持续约', 'Windows：无输入达到熄屏阈值', '设置对话框打开时壁纸让路暂停', '仅 Linux X11：实时场景壁纸', '无 GPU 加速时留住最后一帧', '默认关，保留磨砂；开启后用观感换显卡', '默认开（性能优先）']) {
    assert.ok(!tabs.includes(h) && !glass.includes(h) && !panelDict.includes(h), '已删除的提示仍在: ' + h);
  }
  // 新提示文案在场。
  // #650：opt-in 行文案与英文词条、未授权禁用与提示；平台判断行在 Windows UA/platform 下为真，Mac/Linux 为假。
  for (const s of ['启用 Windows 空闲探测（使用 PowerShell）', '需先开启上方 Windows 空闲探测授权', '默认关闭：不启动 PowerShell 探测系统空闲']) {
    assert.ok(tabs.includes('weT("' + s + '")'), 'panel-tabs missing ' + s);
    assert.ok(glass.includes('"' + s + '"'), 'dictionary missing ' + s);
  }
  const navLine = tabs.split(/\r?\n/).find((l) => l.includes('const isWinIdleTarget = Boolean(navForIdle'));
  assert.ok(navLine, '找不到 isWinIdleTarget 平台判定行');
  const evalWin = new Function('navigator', 'const navForIdle = navigator;\n' + navLine.trim() + '\nreturn isWinIdleTarget;');
  assert.equal(evalWin({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }), true);
  assert.equal(evalWin({ userAgent: 'Node.js/24', platform: 'Win32' }), true, 'Node 沙箱 UA 无 Windows 但 platform Win32 也应识别');
  assert.equal(evalWin({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel' }), false);
  assert.equal(evalWin({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64' }), false);
  // #655 回归：opt-in 只在 Windows 上约束「人离开时暂停」；非 Windows 不展示上方授权开关，不得把该行置灰并提示开启它。
  const blockedLine = tabs.split(/\r?\n/).find((l) => l.includes('const idlePauseBlockedByOptIn ='));
  assert.ok(blockedLine, '找不到 idlePauseBlockedByOptIn 判定行');
  assert.ok(tabs.includes('disabled: idlePauseBlockedByOptIn'), '未开 idleProbeEnabled（仅 Windows）时人离开时暂停必须禁用');
  assert.match(tabs, /hint: idlePauseBlockedByOptIn \? weT\("需先开启上方 Windows 空闲探测授权"\) : undefined,/,
    '非 Windows 不得提示去开启上方不存在的授权开关');
  assert.match(tabs, /tooltip: idlePauseBlockedByOptIn \? weT\("空闲探测默认关闭以避免自动启动 PowerShell；请先在上方开启「启用 Windows 空闲探测（使用 PowerShell）」后再使用本项。"\) : undefined,/,
    '非 Windows 不得显示依赖隐藏授权开关的 tooltip');
  const evalBlocked = new Function('isWinIdleTarget', 'sel', blockedLine.trim() + '\nreturn idlePauseBlockedByOptIn;');
  assert.equal(evalBlocked(true, { idleProbeEnabled: false }), true, 'Windows 未授权：应禁用并提示');
  assert.equal(evalBlocked(true, { idleProbeEnabled: true }), false, 'Windows 已授权：应恢复可用');
  assert.equal(evalBlocked(false, { idleProbeEnabled: false }), false, '非 Windows：不得禁用或提示上方授权');
  assert.equal(evalBlocked(false, { idleProbeEnabled: true }), false, '非 Windows：授权状态不应影响该行');
  assert.ok(tabs.includes('weT("总开关：按条件自动暂停省电；关闭后壁纸持续播放（更耗电、更占显卡）")'));
  assert.ok(tabs.includes('weT("开启后关闭磨砂用观感换显卡，暂停或静态时磨砂自动恢复")'));
  assert.ok(tabs.includes('weT("打开设置窗时摘掉遮罩与设置窗磨砂，内圆实时播放还会摘掉底板模糊")'));
  // 右栏降模糊只在外圆模式（glass 且非内圆）显示：浅/深/内圆模式隐藏该配置。
  assert.match(tabs, /const outerCircleMode = curThemeMode === "glass" && sel\.glassInnerCornersBeta !== true;/);
  assert.match(tabs, /typeof onLiveGlassBlurYield === "function" && outerCircleMode && switchRow\(/);
  assert.ok(core.includes('"软件渲染(自动暂停实时渲染)"'));
  assert.ok(core.includes('" · 自动暂停（{reason}）"'));
});

check('B8 预设：8 套出厂预设都带 4 个新键（完整快照契约）', () => {
  for (const f of ['factory-author-new', 'factory-author', 'factory-default', 'factory-frosted', 'factory-light-wallpaper', 'factory-night', 'factory-vivid', 'purple-mood']) {
    const j = JSON.parse(read('lib/glass-presets/' + f + '.json'));
    for (const k of ['autoPauseEnabled', 'pauseOnIdle', 'pauseOnSettings', 'pauseOnCovered']) {
      assert.equal(j.values[k], true, f + ' missing ' + k);
    }
  }
});

check('B8b 预设隔离：idleProbeEnabled 不进出厂/用户外观预设、应用预设不改动当前授权状态（正负对照）', () => {
  for (const f of ['factory-author-new', 'factory-author', 'factory-default', 'factory-frosted', 'factory-light-wallpaper', 'factory-night', 'factory-vivid', 'purple-mood']) {
    const j = JSON.parse(read('lib/glass-presets/' + f + '.json'));
    assert.ok(!('idleProbeEnabled' in j.values), f + ' 不得携带 idleProbeEnabled');
  }
  assert.ok(!('idleProbeEnabled' in schema.sanitizePresetValues({ idleProbeEnabled: true })), '导入预设不得写入 idleProbeEnabled');
  for (const current of [true, false]) {
    const sim = { idleProbeEnabled: current };
    const presetVals = schema.sanitizePresetValues({ idleProbeEnabled: !current });
    for (const key of schema.PROFILE_PRESET_KEYS) sim[key] = presetVals[key];
    assert.equal(sim.idleProbeEnabled, current, '应用预设后当前 idleProbeEnabled 授权状态必须不变');
  }
});

check('C1 #599 空闲唤醒：输入事件同步清掉 idle-away、作废在途 /idle 旧响应并立即 emit', () => {
  const apply = read('src/client/plugin-apply.js');
  assert.match(CLIENT, /let idleAwaySeq = 0;[\s\S]{0,600}?function clearIdleAwayNow\(\) \{[\s\S]{0,160}?idleAwayActive = false;[\s\S]{0,160}?idleAwaySeq \+= 1;/);
  assert.match(CLIENT, /function markIdleWakeGesture\(\)[\s\S]{0,260}?function takeIdleWakeGesture\(\)/);
  assert.match(apply, /const seq = idleAwaySeq;\s*const r = await apiFetch\("\/idle"\);\s*if \(disposed \|\| seq !== idleAwaySeq \|\|/);
  assert.match(apply, /const onIdleWake = \(\) => \{[\s\S]{0,320}?clearIdleAwayNow\(\)[\s\S]{0,160}?markIdleWakeGesture\(\)[\s\S]{0,260}?emit\(\);[\s\S]{0,160}?const now = Date\.now\(\);/);
});

check('C2 #599 onTogglePlay：空闲自动暂停中第一下点击撤销 idle-away 并恢复，不把播放意图翻成 false', () => {
  const src = read('src/client/handlers/playback-handlers.js');
  const start = src.indexOf('function playbackIsVideoLike');
  const end = src.indexOf('// 音乐开关');
  assert.ok(start >= 0 && end > start, 'playback-handlers 播放控制块未找到');
  const box = { console };
  vm.createContext(box);
  const prelude = [
    'let selection = { playing: true, type: "video", videoPlaying: false };',
    'let idleAway = true;',
    'let wakeGestureNext = false;',
    'let emits = 0; let transient = []; let logs = [];',
    'let video = { dataset: { wePlayRefused: "1" } };',
    'const LAYER_ID = "layer";',
    'const document = { getElementById: () => ({ querySelector: () => video }) };',
    'function liveRenderEnabled() { return false; }',
    'function clearIdleAwayNow() { if (!idleAway) return false; idleAway = false; return true; }',
    'function takeIdleWakeGesture() { const v = wakeGestureNext; wakeGestureNext = false; return v; }',
    'function liveLog(...a) { logs.push(a); }',
    'function liveStateBrief() { return "state"; }',
    'function setTransient(k, v) { transient.push([k, v]); if (k === "playing") selection.playing = v; }',
    'function emit() { emits += 1; }',
  ].join('\n');
  const api = vm.runInContext(prelude + '\n' + src.slice(start, end) + '\n;({' +
    'get sel() { return selection; }, get idleAway() { return idleAway; }, get emits() { return emits; },' +
    'set wakeNext(v) { wakeGestureNext = v; },' +
    'get transient() { return transient; }, get video() { return video; }, get logs() { return logs; }, onTogglePlay });', box);
  api.onTogglePlay();
  assert.equal(api.idleAway, false, '空闲标记必须同步清掉');
  assert.equal(api.sel.playing, true, '第一下点击不能把播放意图翻成 false');
  assert.ok(api.emits >= 1, '清掉 idle-away 后必须 emit 让播放恢复');
  assert.ok(!api.transient.some((x) => x[0] === 'playing'), '不应写入 playing=false');
  assert.equal(api.video.dataset.wePlayRefused, undefined, '应清掉视频 play 拒绝标记');
  assert.ok(api.logs.some((x) => x[0] === 'play-state' && x[1] === 'state'), '应留 idle-back 诊断');
  // 正常播放中点击仍走原来的用户暂停语义。
  api.sel.videoPlaying = true;
  api.onTogglePlay();
  assert.equal(api.sel.playing, false, '正常播放中点击应进入用户暂停');
  // pointerdown 已先清掉 idle-away（唤醒手势），随后 click 进入 onTogglePlay：
  // 第一下必须当作「恢复」而不是又把刚恢复的播放翻回暂停；消费掉手势后的下一次才正常暂停。
  api.sel.playing = true;
  api.wakeNext = true;
  api.onTogglePlay();
  assert.equal(api.sel.playing, true, '唤醒手势后的第一下点击不应翻成暂停');
  api.onTogglePlay();
  assert.equal(api.sel.playing, false, '手势消费后正常点击应进入用户暂停');
});

check('C3 #646 关闭 pauseOnIdle / autoPauseEnabled 后不再请求 /idle，重开立即补探', () => {
  const apply = read('src/client/plugin-apply.js');
  const start = apply.indexOf('const idlePollingEnabled = () => {');
  const end = apply.indexOf('      if (typeof setInterval === "function") {', start);
  assert.ok(start >= 0 && end > start, '找不到 /idle 门控代码块');
  const box = { console };
  vm.createContext(box);
  const prelude = [
    'let selection = { autoPauseEnabled: true, pauseOnIdle: true, idleProbeEnabled: true, hostLoaded: true };',
    'let idleAwayActive = true;',
    'let idleAwaySeq = 0;',
    'let disposed = false;',
    'const document = { get hidden() { return false; } };',
    'let fetches = 0; let emits = 0; let logs = []; let gateCallback = null;',
    'function autoPauseEnabled() { return selection.autoPauseEnabled === true; }',
    'function subscribe(fn) { gateCallback = fn; return () => { if (gateCallback === fn) gateCallback = null; }; }',
    'function clearIdleAwayNow() { if (!idleAwayActive) return false; idleAwayActive = false; idleAwaySeq += 1; return true; }',
    'function liveLog(...a) { logs.push(a); }',
    'function liveStateBrief(s) { return s; }',
    'function emit() { emits += 1; if (gateCallback) gateCallback(); }',
    'function apiFetch() { fetches += 1; return Promise.resolve({ ok: false }); }',
  ].join('\n');
  const api = vm.runInContext(prelude + '\n' + apply.slice(start, end) + '\n;({' +
    'pollIdle, get state() { return { fetches, emits, idleAwayActive, logs }; },' +
    'setGate(a, p) { selection.autoPauseEnabled = a; selection.pauseOnIdle = p; },' +
    'fire() { emit(); } });', box);
  api.pollIdle();
  assert.equal(api.state.fetches, 1, '两个开关都开时应探测一次');
  api.setGate(true, false);
  api.fire();
  assert.equal(api.state.idleAwayActive, false, '关闭 pauseOnIdle 时必须清掉旧 idle-away');
  const afterClose = api.state.fetches;
  api.pollIdle();
  assert.equal(api.state.fetches, afterClose, '关闭 pauseOnIdle 后 pollIdle 不得请求 /idle');
  assert.ok(api.state.logs.some((x) => x[0] === 'play-state' && x[1] === 'idle-back'), '关闭时应留 idle-back 诊断');
  api.setGate(true, true);
  api.fire();
  assert.equal(api.state.fetches, afterClose + 1, '重新打开 pauseOnIdle 应立即补探一次');
  api.setGate(false, true);
  api.fire();
  const afterAutoOff = api.state.fetches;
  api.pollIdle();
  assert.equal(api.state.fetches, afterAutoOff, '关闭 autoPauseEnabled 后 pollIdle 不得请求 /idle');
});

// #646：首拍必须等宿主设置落地。DSH Desktop 换随机端口后 localStorage 可能是空的，
// 此时默认值仍是 true；若不在门控里等 hostLoaded，已关闭 pauseOnIdle 的用户也会被先探一次。
check('C4 hostLoaded 前不探测，设置落地后立即补探', () => {
  const apply = read('src/client/plugin-apply.js');
  const start = apply.indexOf('const idlePollingEnabled = () => {');
  const end = apply.indexOf('      if (typeof setInterval === "function") {', start);
  const box = { console };
  vm.createContext(box);
  const prelude = [
    'let selection = { autoPauseEnabled: true, pauseOnIdle: true, idleProbeEnabled: true, hostLoaded: false };',
    'let idleAwayActive = false;',
    'let idleAwaySeq = 0;',
    'let disposed = false;',
    'const document = { get hidden() { return false; } };',
    'let fetches = 0; let gateCallback = null;',
    'function autoPauseEnabled() { return selection.autoPauseEnabled === true; }',
    'function subscribe(fn) { gateCallback = fn; return () => { if (gateCallback === fn) gateCallback = null; }; }',
    'function clearIdleAwayNow() { if (!idleAwayActive) return false; idleAwayActive = false; idleAwaySeq += 1; return true; }',
    'function liveLog() {}',
    'function liveStateBrief(s) { return s; }',
    'function emit() { if (gateCallback) gateCallback(); }',
    'function apiFetch() { fetches += 1; return Promise.resolve({ ok: false }); }',
  ].join('\n');
  const api = vm.runInContext(prelude + '\n' + apply.slice(start, end) + '\n;({' +
    'pollIdle, setHostLoaded(v) { selection.hostLoaded = v; }, fire() { emit(); },' +
    'get fetches() { return fetches; } });', box);
  api.pollIdle();
  assert.equal(api.fetches, 0, 'hostLoaded=false 时首拍不得请求 /idle');
  api.setHostLoaded(true);
  api.fire();
  assert.equal(api.fetches, 1, 'hostLoaded 置位并 emit 后必须立即补探一次');
});

// #646：关闭门控必须无条件作废在途代次。快速关→开时，否则旧请求的迟到响应会把新请求
// 刚设好的 idle-away 翻回 false。
try {
  const apply = read('src/client/plugin-apply.js');
  const start = apply.indexOf('const idlePollingEnabled = () => {');
  const end = apply.indexOf('      if (typeof setInterval === "function") {', start);
  const box = { console };
  vm.createContext(box);
  const prelude = [
    'let selection = { autoPauseEnabled: true, pauseOnIdle: true, idleProbeEnabled: true, hostLoaded: true };',
    'let idleAwayActive = false;',
    'let idleAwaySeq = 0;',
    'let disposed = false;',
    'const document = { get hidden() { return false; } };',
    'let pending = []; let gateCallback = null;',
    'function autoPauseEnabled() { return selection.autoPauseEnabled === true; }',
    'function subscribe(fn) { gateCallback = fn; return () => { if (gateCallback === fn) gateCallback = null; }; }',
    'function clearIdleAwayNow() { if (!idleAwayActive) return false; idleAwayActive = false; idleAwaySeq += 1; return true; }',
    'function liveLog() {}',
    'function liveStateBrief(s) { return s; }',
    'function emit() { if (gateCallback) gateCallback(); }',
    'function apiFetch() { return new Promise((resolve) => { pending.push(resolve); }); }',
  ].join('\n');
  const api = vm.runInContext(prelude + '\n' + apply.slice(start, end) + '\n;({' +
    'pollIdle, setGate(a, p) { selection.autoPauseEnabled = a; selection.pauseOnIdle = p; },' +
    'fire() { emit(); }, resolve(i, data) { pending[i]({ ok: true, data }); },' +
    'get state() { return { idleAwayActive, pending: pending.length }; } });', box);
  api.pollIdle();
  api.setGate(true, false);
  api.fire();
  api.setGate(true, true);
  api.fire();
  assert.equal(api.state.pending, 2, '快速重开必须发起第二个 /idle 请求');
  api.resolve(1, { supported: true, idleSec: 120, offSec: 60, locked: false });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.state.idleAwayActive, true, '新请求的回包应生效');
  api.resolve(0, { supported: true, idleSec: 0, offSec: 60, locked: false });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.state.idleAwayActive, true, '关闭门控时作废的旧回包不得覆盖新状态');
  passed++;
  console.log('✓ C5 关闭门控无条件作废旧代次：快速关→开后旧响应不覆盖新状态');
} catch (err) {
  failed++;
  console.log('✗ C5 关闭门控无条件作废旧代次：' + (err && err.message));
}

try {
  // C6 #650：三键真值表 + 未授权缺键零请求（含 hostLoaded emit）+ 关闭 opt-in 立即清 idle-away 并作废在途。
  const apply = read('src/client/plugin-apply.js');
  const start = apply.indexOf('const idlePollingEnabled = () => {');
  const end = apply.indexOf('      if (typeof setInterval === "function") {', start);
  const box = { console };
  vm.createContext(box);
  const prelude = [
    'let selection = { autoPauseEnabled: true, pauseOnIdle: true, hostLoaded: true };',
    'let idleAwayActive = false;',
    'let idleAwaySeq = 0;',
    'let disposed = false;',
    'const document = { get hidden() { return false; } };',
    'let fetches = 0; let gateCallback = null; let pending = []; let away = false;',
    'function autoPauseEnabled() { return selection.autoPauseEnabled === true; }',
    'function subscribe(fn) { gateCallback = fn; return () => {}; }',
    'function clearIdleAwayNow() { if (!idleAwayActive) return false; idleAwayActive = false; return true; }',
    'function liveLog() {}',
    'function liveStateBrief(s) { return s; }',
    'function emit() { if (gateCallback) gateCallback(); }',
    'function apiFetch() { fetches += 1; return new Promise((resolve) => { pending.push(resolve); }); }',
  ].join('\n');
  const api = vm.runInContext(prelude + '\n' + apply.slice(start, end) + '\n;({' +
    'pollIdle, fire() { emit(); }, setOpt(v) { selection.idleProbeEnabled = v; },' +
    'setAwayFlag(v) { idleAwayActive = v; }, setGate(a, p) { selection.autoPauseEnabled = a; selection.pauseOnIdle = p; },' +
    'resolve(i, data) { pending[i]({ ok: true, data }); },' +
    'get state() { return { fetches, pending: pending.length, idleAwayActive }; } });', box);

  // 1) 缺省 idleProbeEnabled（升级旧档常见形态）：即使其余两键开且 hostLoaded 触发补探，也零请求。
  api.pollIdle();
  api.fire();
  assert.equal(api.state.fetches, 0, '缺省 idleProbeEnabled 时绝不请求 /idle（含 hostLoaded 触发）');
  // 2) 显式 false 同样零请求；切 true 才立即补探一次。
  api.setOpt(false);
  api.pollIdle();
  assert.equal(api.state.fetches, 0, 'idleProbeEnabled=false 时零请求');
  api.setOpt(true);
  api.fire();
  assert.equal(api.state.fetches, 1, '显式开启 idleProbeEnabled 后立即补探一次');
  // 3) 在途期间关掉 idleProbeEnabled：立即作废代次；再开回 true 发新请求；旧响应迟到不得污染状态。
  api.setAwayFlag(true);
  api.setOpt(false);
  api.fire();
  assert.equal(api.state.idleAwayActive, false, '关闭 idleProbeEnabled 后必须立即清掉 idle-away');
  api.setOpt(true);
  api.fire();
  assert.equal(api.state.pending, 2, '重开授权后发出新请求');
  api.resolve(1, { supported: true, idleSec: 120, offSec: 60, locked: false });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.state.idleAwayActive, true, '开启后新响应生效');
  api.setOpt(false);
  api.fire();
  assert.equal(api.state.idleAwayActive, false, '再次关闭 opt-in 清掉 idle-away');
  api.resolve(0, { supported: true, idleSec: 120, offSec: 60, locked: false });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.state.idleAwayActive, false, '关闭 opt-in 后旧在途回包不得把 idle-away 翻回 true');
  // 4) 三键任意一个非真均停探：opt-in=true 时关 autoPauseEnabled 或 pauseOnIdle 也零新增请求。
  api.setOpt(true);
  api.setGate(false, true);
  api.fire();
  const n1 = api.state.fetches;
  api.pollIdle();
  assert.equal(api.state.fetches, n1, 'opt-in=true 但 autoPauseEnabled=false 不请求');
  api.setGate(true, false);
  api.fire();
  api.pollIdle();
  assert.equal(api.state.fetches, n1, 'opt-in=true 但 pauseOnIdle=false 不请求');
  passed++;
  console.log('✓ C6 #650 客户端三键齐真门控：缺省/关闭 opt-in 零请求、关闭清态、在途代次作废与三键矩阵');
} catch (err) {
  failed++;
  console.log('✗ C6 #650 客户端 opt-in 门控：' + (err && err.message));
}

check('B8 电池策略 schema 契约：默认 off、旧布尔双向迁移、持久化回环保值、不进外观预设', () => {
  assert.equal(schema.DEFAULTS.pauseOnBattery, 'off');
  assert.equal(schema.KINDS.pauseOnBattery.kind, 'batteryPolicy');
  assert.ok(schema.RESET_TABS.playback.includes('pauseOnBattery'), '仍在 RESET_TABS.playback（模块重置可恢复默认 off）');
  assert.equal(schema.settingsNamespaceOf('pauseOnBattery'), 'core');
  assert.ok(!schema.PROFILE_PRESET_KEYS.includes('pauseOnBattery') && schema.PRESET_EXCLUDED_KEYS.includes('pauseOnBattery'));
  for (const side of ['host', 'client']) {
    assert.equal(schema.sanitizeFromSchema({}, side).pauseOnBattery, 'off', side + ' 缺键默认 off');
    assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: true }, side).pauseOnBattery, 'pause', side + ' 旧 true 迁到 pause');
    assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: false }, side).pauseOnBattery, 'off', side + ' 旧 false 迁到 off');
    for (const v of ['off', 'pause', 'saver']) {
      assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: v }, side).pauseOnBattery, v, side + ' 保留 ' + v);
      const roundTrip = schema.sanitizeFromSchema(schema.serializeSettings(schema.sanitizeFromSchema({ pauseOnBattery: v }, side)), side);
      assert.equal(roundTrip.pauseOnBattery, v, side + ' 经 serializeSettings 往返不丢 ' + v);
    }
    for (const bad of ['turbo', 1, 0, null, {}, []]) {
      assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: bad }, side).pauseOnBattery, 'off', side + ' 非法值回落 off: ' + JSON.stringify(bad));
    }
  }
});

if (failed) {
  console.error('AUTO PAUSE POLICY CHECKS FAILED — ' + failed + ' failed, ' + passed + ' passed');
  process.exitCode = 1;
} else {
  console.log('ALL AUTO PAUSE POLICY CHECKS PASSED (' + passed + ')');
}
