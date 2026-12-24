#!/usr/bin/env node
/**
 * verify-battery-policy.mjs — 电池供电策略三态（#517 P0 电源自动切档）守卫。
 *
 * 守的不变量：
 *   ① schema / 预设：`pauseOnBattery` 三态 `'off' | 'pause' | 'saver'`（默认 `'off'`），旧布尔在
 *      所有 sanitize 入口（含绕过版本迁移的 `sanitizePresetValues`）兼容；不随外观预设导出/导入/覆盖；
 *      出厂预设 `values` 键数与 `PROFILE_PRESET_KEYS` 对齐（不夹带已隔离键）。
 *   ② 行为分流：`pause` 走 `occlusionReason()` 暂停（受 `autoPauseEnabled` 总开关管辖）；
 *      `saver` 绝不触发暂停、也不受 `autoPauseEnabled` 管辖，只限实时渲染帧率 ≤30 fps。
 *   ③ 单点热下发：live 族里 `.setSceneFps(` 调用点**恰好 1 处**（`applyLiveGuardFps`），
 *      由 `applyLiveControls`（每次 emit/syncLayers 与心跳）与 liveGuard 开窗/到期共同调用；
 *      电池省电与 UI 停顿降帧同时命中取 min，任一路先恢复都不会顶掉另一路仍在生效的限帧；
 *      全程不改 `selection.sceneLiveFps` 持久化值、不进 `layerWantKey`、不调 `setRenderDpr`（引擎会 remount）。
 *      实际下发值按 `__wp` 文档记账：stop/disarm 清全局镜像后重新领养保活 iframe，接回电源仍会真正恢复。
 *   ④ 处理器与 UI 接线：`onPauseOnBattery` 把 select 的 `e.target.value` 写成 schema 合法三态并触发
 *      `syncLayers` + `emit`（旧 switch 的 `checked` 事件不会误写成布尔）；下拉常驻在总开关分支之外。
 *
 * 运行：node test/verify-battery-policy.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import * as schema from '../lib/settings-schema.js';
import { createCheck, braceBody, normCrlf } from './tools/assert-harness.mjs';
import { stripComments } from './tools/js-text.mjs';
import { liveText, panelText } from './tools/src-scope.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => normCrlf(readFileSync(join(ROOT, rel), 'utf8'));
const { check, stats } = createCheck();

function fullFn(source, name) {
  const src = normCrlf(source);
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, '找不到函数 ' + name);
  const open = src.indexOf('{', start);
  const body = braceBody(src, name);
  assert.ok(open > start && body.trim().length > 0, '函数体切片失败 ' + name);
  return src.slice(start, open + 1) + body + '\n}';
}

// ═══ ① schema / 预设 / 出厂文件 ═══════════════════════════════════════════════
check('schema：pauseOnBattery 默认 off、batteryPolicy 类型、值域三态、core 命名空间与 playback 重置组', () => {
  assert.equal(schema.DEFAULTS.pauseOnBattery, 'off');
  assert.equal(schema.KINDS.pauseOnBattery.kind, 'batteryPolicy');
  assert.equal(schema.settingsNamespaceOf('pauseOnBattery'), 'core');
  assert.ok(schema.RESET_TABS.playback.includes('pauseOnBattery'));
  assert.ok(!schema.PROFILE_PRESET_KEYS.includes('pauseOnBattery') && schema.PRESET_EXCLUDED_KEYS.includes('pauseOnBattery'));
});

check('sanitize：旧布尔 true→pause / false→off 在 host、client、预设消毒三入口一致，序列化往返保值', () => {
  for (const side of ['host', 'client']) {
    assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: true }, side).pauseOnBattery, 'pause');
    assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: false }, side).pauseOnBattery, 'off');
    for (const v of ['off', 'pause', 'saver']) {
      const clean = schema.sanitizeFromSchema({ pauseOnBattery: v }, side);
      assert.equal(clean.pauseOnBattery, v);
      const rt = schema.sanitizeFromSchema(schema.serializeSettings(clean), side);
      assert.equal(rt.pauseOnBattery, v, side + ' serialize→sanitize 往返丢值');
    }
    for (const bad of ['saver2', 'true', 1, -1, null, {}, []]) {
      assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: bad }, side).pauseOnBattery, 'off', '非法值未回落 off: ' + JSON.stringify(bad));
    }
  }
  // 预设消毒盖当前版本号绕过 migrateSettings：布尔兼容必须在 readOne 层仍生效且不输出该键。
  for (const legacy of [true, false, 'pause', 'saver', 'off']) {
    assert.ok(!('pauseOnBattery' in schema.sanitizePresetValues({ pauseOnBattery: legacy })));
  }
});

check('出厂预设：8 套 JSON 的 values 均不携带 pauseOnBattery，且键数等于 PROFILE_PRESET_KEYS.length', () => {
  const dir = join(ROOT, 'lib', 'glass-presets');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 8, '出厂预设应为 8 套，实见 ' + files.length);
  for (const f of files) {
    const doc = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    assert.ok(doc.values && typeof doc.values === 'object', f + ' 缺 values 段');
    assert.ok(!('pauseOnBattery' in doc.values), f + ' values 仍带 pauseOnBattery');
    assert.equal(Object.keys(doc.values).length, schema.PROFILE_PRESET_KEYS.length, f + ' values 键数漂移');
  }
});

// ═══ ②③ 行为级 vm：跑真实 watch.js / live-layer.js 函数 ═══════════════════════
const watchSrc = read('src/live-layer/watch.js');
const liveSrc = read('src/live-layer.js');
const BATTERY_SAVER_MAX_FPS = Number((/const BATTERY_SAVER_MAX_FPS = (\d+);/.exec(watchSrc) || [])[1]);
const LIVE_GUARD_FPS = Number((/const LIVE_GUARD_FPS = (\d+);/.exec(watchSrc) || [])[1]);
check('常量真源：电池省电上限为 30（不是病态的 15），liveGuard 常量可解析', () => {
  assert.equal(BATTERY_SAVER_MAX_FPS, 30);
  assert.equal(LIVE_GUARD_FPS, 15);
});

function makeLiveSandbox() {
  const code = [
    'const BATTERY_SAVER_MAX_FPS = ' + BATTERY_SAVER_MAX_FPS + ';',
    'const LIVE_GUARD_FPS = ' + LIVE_GUARD_FPS + ';',
    'let selection = { type: "scene", sceneLiveFps: 60, pauseOnBattery: "off", objectFit: "cover" };',
    'let weBattery = { charging: true };',
    'let liveGuardUntil = 0;',
    'let liveGuardApplied = 0;',
    'let liveFpsLimiterKind = "";',
    'const liveFpsAppliedByWp = new WeakMap();',
    'const liveApplied = { frame: null, wp: null, playing: null, volume: null, fit: null, antiAliasing: null };',
    'const SCENE_LIVE_FIT = { cover: "cover", contain: "contain" };',
    'let __glassOn = false;',
    'let __playing = true;',
    'const diags = [];',
    'const document = { body: { hasAttribute: (k) => __glassOn && k === "data-we-glass-page" } };',
    'function isEffectivelyPlaying() { return __playing; }',
    'function liveSoftRenderPauseOn() { return false; }',
    'function rotationAudioHoldActive() { return false; }',
    'function weAudioVolume() { return 0; }',
    'function liveAntiAliasing() { return "off"; }',
    'function reportClientDiag(event, detail) { diags.push({ event: String(event), detail: String(detail) }); }',
    fullFn(watchSrc, 'liveGuardGlassOn'),
    fullFn(watchSrc, 'liveGuardTargetFps'),
    fullFn(watchSrc, 'batterySaverActive'),
    fullFn(watchSrc, 'resetLiveFpsLedger'),
    fullFn(watchSrc, 'resolveLiveSceneFps'),
    fullFn(watchSrc, 'applyLiveGuardFps'),
    fullFn(liveSrc, 'applyLiveControls'),
    ';globalThis.__api = {',
    '  resolveLiveSceneFps, batterySaverActive, resetLiveFpsLedger, applyLiveGuardFps, applyLiveControls,',
    '  setSelection(patch) { Object.assign(selection, patch); },',
    '  setCharging(v) { weBattery = v === null ? null : { charging: Boolean(v) }; },',
    '  setGlass(v) { __glassOn = Boolean(v); },',
    '  setPlaying(v) { __playing = Boolean(v); },',
    '  setGuardUntil(v) { liveGuardUntil = v; },',
    '  getGuardApplied() { return liveGuardApplied; },',
    '  getLimiterKind() { return liveFpsLimiterKind; },',
    '  getSelection() { return selection; },',
    '  diags,',
    '};',
  ].join('\n');
  const ctx = vm.createContext({ Date, Math, Number, Object, Array, Boolean, JSON, String, WeakMap });
  vm.runInContext(code, ctx, { filename: 'battery-policy-under-test.js' });
  return ctx.__api;
}

check('纯决策 resolveLiveSceneFps：取 min、绝不抬升用户低档、非法基准回落 30', () => {
  const fn = new Function('baseFps', 'saverCap', 'guardFps', braceBody(watchSrc, 'resolveLiveSceneFps'));
  assert.equal(fn(60, 0, 0), 60);
  assert.equal(fn(60, 30, 0), 30);
  assert.equal(fn(15, 30, 0), 15, '用户已选 15 时电池降档不得反向拉高到 30');
  assert.equal(fn(60, 30, 15), 15, '电池 30 与停顿 15 同时命中取 15');
  assert.equal(fn(60, 0, 15), 15);
  assert.equal(fn(30, 30, 15), 15);
  assert.equal(fn(undefined, 0, 0), 30);
  assert.equal(fn(60, -5, NaN), 60);
});

check('batterySaverActive：仅 saver + 电池放电时为真；接电源 / null 电池 / pause / off / 旧 true 均为假', () => {
  const api = makeLiveSandbox();
  api.setSelection({ pauseOnBattery: 'saver' });
  api.setCharging(false);
  assert.equal(api.batterySaverActive(), true);
  api.setSelection({ autoPauseEnabled: false });
  assert.equal(api.batterySaverActive(), true, 'saver 不受 autoPauseEnabled 总开关影响');
  api.setCharging(true);
  assert.equal(api.batterySaverActive(), false, '接交流电不生效');
  api.setCharging(null);
  assert.equal(api.batterySaverActive(), false, '无 BatteryManager 不生效');
  for (const v of ['pause', 'off', true, false, undefined]) {
    api.setSelection({ pauseOnBattery: v });
    api.setCharging(false);
    assert.equal(api.batterySaverActive(), false, 'pauseOnBattery=' + JSON.stringify(v) + ' 不得算 saver');
  }
});

function makeMockFrame(label) {
  const calls = [];
  const state = { paused: 0, resumed: 0 };
  const wp = {
    setSceneFps: (n) => { calls.push(n); },
    pause: () => { state.paused++; },
    resume: () => { state.resumed++; },
    setVolume: () => {},
    setFit: () => {},
  };
  const frame = { label: label || 'f1', contentWindow: { __wp: wp } };
  return { frame, wp, calls, state };
}

check('热更时序：新页不白写 → 电池限 30 → 停顿叠加到 15 → 停顿到期只回到电池 30（不回用户 60）→ 接电源回 60', () => {
  const api = makeLiveSandbox();
  api.setCharging(false); // 一开机就在用电池
  api.setSelection({ sceneLiveFps: 60, pauseOnBattery: 'off' });
  const m = makeMockFrame('battery-seq');
  const frame = m.frame;
  const beforeSel = JSON.stringify(api.getSelection());

  // 新文档、无限帧：URL 已带基准 60，不应多调一次 setSceneFps。
  api.applyLiveGuardFps(frame, 0, 1000);
  assert.deepEqual(m.calls, [], '新页无限帧不得白调 setSceneFps');
  assert.equal(api.getGuardApplied(), 60);
  api.applyLiveGuardFps(frame, 0, 2000);
  assert.deepEqual(m.calls, [], '稳态重复 tick 不得重复下发');

  // 切到电池省电 saver → 热下发 30（只一次）。
  api.setSelection({ pauseOnBattery: 'saver' });
  api.applyLiveGuardFps(frame, 0, 3000);
  assert.deepEqual(m.calls, [30], '进入 saver 应立即下发 30');
  api.applyLiveGuardFps(frame, 0, 4000);
  assert.deepEqual(m.calls, [30], 'saver 稳态不重复下发');

  // 电池省电期间 UI 停顿（玻璃开 + 播放中）→ 叠加压到 15。
  api.setGlass(true);
  api.setPlaying(true);
  api.applyLiveGuardFps(frame, 3000 + 30000, 5000);
  assert.deepEqual(m.calls, [30, 15], 'UI 停顿降帧应压到 15');

  // 停顿窗口到期，但仍未接电源 → 必须回到电池上限 30，绝不能回用户档 60！
  api.applyLiveGuardFps(frame, 0, 40000);
  assert.deepEqual(m.calls, [30, 15, 30], '停顿到期只恢复到电池上限 30');

  // 接回电源 → 回到用户档 60。
  api.setCharging(true);
  api.applyLiveGuardFps(frame, 0, 41000);
  assert.deepEqual(m.calls, [30, 15, 30, 60], '接回电源应恢复用户原档 60');

  // 再拔电 → 再次降到 30；用户基准改为 15 → 保持 15（不拉高）。
  api.setCharging(false);
  api.applyLiveGuardFps(frame, 0, 42000);
  assert.equal(m.calls.at(-1), 30);
  api.setSelection({ sceneLiveFps: 15 });
  api.applyLiveGuardFps(frame, 0, 43000);
  assert.equal(m.calls.at(-1), 15, '用户档 15 在 saver 下保持 15');

  assert.equal(JSON.stringify(api.getSelection()), JSON.stringify({ ...JSON.parse(beforeSel), pauseOnBattery: 'saver', sceneLiveFps: 15 }),
    '热降帧过程不得改写 selection 的帧率档或其它设置键（除测试显式改的键）');

  // 诊断通道隔离：live-guard 只出现 guard 行，不出现电池行；battery-saver 行独立记录。
  const guardDiags = api.diags.filter((d) => d.event === 'live-guard');
  const batteryDiags = api.diags.filter((d) => d.event === 'battery-saver');
  assert.ok(guardDiags.length >= 1 && guardDiags.every((d) => d.detail.includes('reason=ui-stall')),
    'live-guard 事件流不得混入电池省电/恢复行：' + JSON.stringify(guardDiags));
  assert.ok(batteryDiags.some((d) => d.detail.includes('reason=battery-power')) && batteryDiags.some((d) => d.detail.includes('restore')),
    '电池省电与恢复诊断应走 battery-saver 事件：' + JSON.stringify(batteryDiags));
});

check('新文档重置：applyLiveControls 换新 __wp 时重置账本，并按当前电池+停顿合成目标立即补齐到新页', () => {
  const api = makeLiveSandbox();
  api.setCharging(false);
  api.setGlass(true);
  api.setPlaying(true);
  api.setSelection({ sceneLiveFps: 60, pauseOnBattery: 'saver', objectFit: 'cover' });
  api.setGuardUntil(Date.now() + 30000);
  const m1 = makeMockFrame('doc1');
  api.applyLiveControls(m1.frame);
  assert.deepEqual(m1.calls, [15], '新文档第 1 拍即下发合成目标 min(30,15)=15');
  assert.equal(m1.state.resumed, 1, '播放态仍由 applyLiveControls 正常下发 resume');
  api.applyLiveControls(m1.frame);
  assert.deepEqual(m1.calls, [15], '同文档第二拍 applyLiveControls 去重不重复 setSceneFps');

  // 同一 iframe 换了新文档（新 __wp 对象）：新文档初始只有 URL 的 60，必须被立即压回合成目标 15。
  const m2 = makeMockFrame('doc2');
  m1.frame.contentWindow.__wp = m2.wp;
  api.applyLiveControls(m1.frame);
  assert.deepEqual(m2.calls, [15], '新文档必须在第一次 applyLiveControls 就拿到合成限帧');
});

check('保活 iframe：stop→disarm 清账本后接回电源，重新领养同一 __wp 仍必须真正恢复用户档', () => {
  const api = makeLiveSandbox();
  api.setCharging(false);
  api.setSelection({ sceneLiveFps: 60, pauseOnBattery: 'saver' });
  const m = makeMockFrame('kept-alive');

  api.applyLiveGuardFps(m.frame, 0, 1000);
  assert.deepEqual(m.calls, [30], '省电生效先把新文档压到 30');
  // stopLiveWatch(): 先退出 guard（此时 saver 目标仍是 30，无实际写入），再 disarm 清全局镜像。
  api.applyLiveGuardFps(m.frame, 0, 1500);
  api.resetLiveFpsLedger();
  assert.equal(api.getGuardApplied(), 0, 'disarm 后全局账本为 0，但 iframe/__wp 仍保活');
  assert.deepEqual(m.calls, [30], '电池仍供电时旧帧继续保持省电上限');

  // 后台保活期间接回电源。旧层被重新领养时不会重载文档，因此必须用真实的已下发值比较。
  api.setCharging(true);
  api.applyLiveGuardFps(m.frame, 0, 2000);
  assert.deepEqual(m.calls, [30, 60], '同一 __wp 的实际值是 30，接电源必须真的写回 60');
  assert.equal(api.getGuardApplied(), 60, '恢复后账本才可记为 60');
  api.applyLiveGuardFps(m.frame, 0, 3000);
  assert.deepEqual(m.calls, [30, 60], '恢复后的稳态仍去重，不重复下发');
});

check('限帧来源切换但目标相同：更新 kind 且不白调 setSceneFps（用户基准 30 时 saver 可无操作进出）', () => {
  const api = makeLiveSandbox();
  api.setCharging(false);
  api.setSelection({ sceneLiveFps: 30, pauseOnBattery: 'saver' });
  const m = makeMockFrame('same-target');

  api.applyLiveGuardFps(m.frame, 0, 1000);
  assert.deepEqual(m.calls, [], 'URL 已是用户基准 30，saver 无需重复下发');
  assert.equal(api.getGuardApplied(), 30);
  assert.equal(api.getLimiterKind(), 'saver', 'saver 生效时 kind 应为 saver');

  api.setCharging(true);
  api.applyLiveGuardFps(m.frame, 0, 2000);
  assert.deepEqual(m.calls, [], '接回电源后目标仍是用户档 30，无需写入');
  assert.equal(api.getLimiterKind(), '', '即使目标值没变也必须退出 saver 标记');
});

check('applyLiveGuardFps 在 __wp 未就绪时不记账（留待下拍补发），null frame 传入不抛错', () => {
  const api = makeLiveSandbox();
  api.setCharging(false);
  api.setSelection({ sceneLiveFps: 60, pauseOnBattery: 'saver' });
  const bareFrame = { contentWindow: {} }; // __wp 尚未挂上
  api.applyLiveGuardFps(bareFrame, 0, 1000);
  assert.equal(api.getGuardApplied(), 0, '__wp 未就绪时不得把账本标成已下发');
  api.applyLiveGuardFps(null, 0, 1000); // 不抛
});

// ═══ 结构判据（带负对照）════════════════════════════════════════════════════
const singleWriterOk = (code) => {
  const stripped = stripComments(code);
  const count = (stripped.match(/\.setSceneFps\s*\(/g) || []).length;
  return count === 1 && /function applyLiveGuardFps\([\s\S]*?\.setSceneFps\(want\)/.test(stripped);
};

check('单写入点：整个 live 族 .setSceneFps( 调用点恰好 1 处且在 applyLiveGuardFps 内（负对照：2 处判红）', () => {
  assert.equal(singleWriterOk(liveText()), true, 'live 族出现了第二处 setSceneFps 调用点（两路写必互相覆盖）');
  assert.equal(singleWriterOk(liveText() + '\nwp.setSceneFps(30);'), false, '负对照：多一处 setSceneFps 必须判红');
});

const noRemountOk = (body) => !/setRenderDpr|setQuality|setWallpaper|remountCurrent|layerWantKey|\.sceneLiveFps\s*=/.test(stripComments(body));

check('热路径零重挂：applyLiveGuardFps 不碰 setRenderDpr / setQuality / 层键，也不改 selection.sceneLiveFps（负对照有牙）', () => {
  const body = braceBody(watchSrc, 'applyLiveGuardFps');
  assert.equal(noRemountOk(body), true, '限帧热路径出现了重挂或改写持久化帧率的调用');
  assert.equal(noRemountOk(body + '\nwp.setRenderDpr(0.75);'), false, '负对照：塞入 setRenderDpr 必须判红');
  assert.equal(noRemountOk(body + '\nselection.sceneLiveFps = 30;'), false, '负对照：改写 selection.sceneLiveFps 必须判红');
  assert.equal(noRemountOk('selection.pauseOnBattery = "saver";'), false, '负对照：改写策略键必须判红（此判据只适用于限帧下发函数）');
});

check('layerWantKey 不含电池策略 / 电池状态：切电源或切电池策略不改变层键（不重建 iframe）', () => {
  const body = braceBody(liveSrc, 'layerWantKey');
  assert.ok(body.length > 50, 'layerWantKey 切片非空');
  assert.ok(!/pauseOnBattery|batterySaver|weBattery|batteryPolicy/.test(body), '电池策略进入 layerWantKey 会导致拔插电源重建 iframe');
});

check('接线：applyLiveControls 每次执行末尾委托 applyLiveGuardFps 且在新 __wp 时 resetLiveFpsLedger（负对照可判缺线）', () => {
  const wiringOk = (s) => /resetLiveFpsLedger\(\)/.test(s) && /applyLiveGuardFps\(frame,/.test(s);
  const body = braceBody(liveSrc, 'applyLiveControls');
  assert.equal(wiringOk(body), true);
  assert.equal(wiringOk(''), false, '负对照：空函数体必须判不合格');
});

check('处理器 onPauseOnBattery：select value → 合法三态落设置 + syncLayers + emit；旧 checked 事件与脏值一律回落 off', () => {
  const handlerSrc = fullFn(read('src/client/handlers/settings-toggle-handlers.js'), 'onPauseOnBattery');
  const written = [];
  const calls = { sync: 0, emit: 0 };
  const box = vm.createContext({
    setSetting: (k, v) => { written.push([k, v]); },
    syncLayers: () => { calls.sync++; },
    emit: () => { calls.emit++; },
  });
  vm.runInContext(handlerSrc + '\n;globalThis.__on = onPauseOnBattery;', box);
  const run = (ev) => box.__on(ev);
  run({ target: { value: 'saver' } });
  run({ target: { value: 'pause' } });
  run({ target: { value: 'off' } });
  run({ target: { value: 'nonsense' } });
  run({ target: { checked: true } }); // 旧布尔开关的 synthetic event 形态
  assert.deepEqual(written.map((w) => w[1]), ['saver', 'pause', 'off', 'off', 'off']);
  for (const [k, v] of written) {
    assert.equal(k, 'pauseOnBattery');
    assert.equal(schema.sanitizeFromSchema({ pauseOnBattery: v }, 'host').pauseOnBattery, v, '处理器写出值必须直接过 schema 白名单');
  }
  assert.equal(calls.sync, 5, '每次改策略都要立即 syncLayers 热下发，不等心跳');
  assert.equal(calls.emit, 5, '每次改策略都要 emit 让面板与订阅者刷新');
});

check('UI 结构：电池策略下拉渲染在「暂停条件」折叠与总开关分支之外（常驻可见），三个 option 全走 weT', () => {
  const tabsSrc = read('src/panel-tabs.js');
  const fnBody = braceBody(tabsSrc, 'renderEffectsTab');
  assert.ok(fnBody.includes('const batteryPolicyRow ='), 'renderEffectsTab 内应有 batteryPolicyRow 定义');
  const rowPos = fnBody.indexOf('batteryPolicyRow,');
  const offBranchPos = fnBody.indexOf('sel.autoPauseEnabled === false');
  const foldPos = fnBody.indexOf('fx-auto-pause-conditions');
  assert.ok(rowPos > 0 && offBranchPos > rowPos && foldPos > rowPos,
    'batteryPolicyRow 必须排在 sel.autoPauseEnabled === false 分支与暂停条件折叠之前（不受总开关隐藏）');
  assert.ok(!tabsSrc.includes('weT("使用电池时暂停")'), '旧的二态「使用电池时暂停」开关行应已被三态下拉取代');
  for (const s of [
    'weT("电池供电策略")', 'value: "off"', 'value: "pause"', 'value: "saver"',
    'weT("不处理（保持播放）")', 'weT("电池时暂停")', 'weT("电池省电降档（≤30 fps，不暂停）")',
  ]) {
    assert.ok(panelText().includes(s), 'panel-tabs 缺 ' + s);
  }
});

if (stats.failed) {
  console.error('BATTERY POLICY CHECKS FAILED — ' + stats.failed + ' failed, ' + stats.passed + ' passed');
  process.exitCode = 1;
} else {
  console.log('ALL BATTERY POLICY CHECKS PASSED (' + stats.passed + ')');
}
