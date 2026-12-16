import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// 1. 静态零 import 检查：两个子包源码与宿主之间严禁互引或出现对方包名
function listFiles(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFiles(p));
    else if (/\.(?:js|mjs)$/.test(ent.name)) out.push(p);
  }
  return out;
}
for (const f of listFiles('packages/seasonal/src').concat(listFiles('packages/seasonal/lib'))) {
  if (/lib[\\/]client\.seasonal\.js$/.test(f)) continue;
  const txt = readFileSync(f, 'utf8');
  assert.ok(!/dsh-plugin-wallpaper-engine-composer-mascots|\bfrom\s+['"]/.test(txt) || !txt.includes('composer-mascots'), `${f} 不得依赖 composer-mascots`);
}
for (const f of listFiles('packages/composer-mascots/src').concat(listFiles('packages/composer-mascots/lib'))) {
  if (/lib[\\/]client\.composer-mascots\.js$/.test(f)) continue;
  const txt = readFileSync(f, 'utf8');
  assert.ok(!txt.includes('dsh-plugin-wallpaper-engine-seasonal') && !/from\s+['"][^'"]*seasonal/.test(txt), `${f} 不得静态 import seasonal`);
}

// 2. 运行时跨包交换实测（window.__prismuxSeasonalSceneBridge + CustomEvent）
const listeners = new Map();
const fakeWindow = {
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  dispatchEvent(evt) {
    for (const fn of listeners.get(evt.type) || []) fn(evt);
    return true;
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};

const seasonalCode = [
  'packages/seasonal/src/seasonal/i18n.js',
  'packages/seasonal/src/seasonal/catalog-data.js',
  'packages/seasonal/src/seasonal/quotes-types.js',
  'packages/seasonal/src/seasonal/quotes-festival.js',
  'packages/seasonal/src/seasonal/quotes-term-a.js',
  'packages/seasonal/src/seasonal/quotes-term-b.js',
  'packages/seasonal/src/seasonal/quotes-resolver.js',
  'packages/seasonal/src/seasonal/calendar-engine.js',
  'packages/seasonal/src/seasonal/scene-bridge.js',
].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');

const mascotCode = [
  'packages/composer-mascots/src/mascots/i18n.js',
  'packages/composer-mascots/src/mascots/fsm.js',
  'packages/composer-mascots/src/mascots/harness.js',
  'packages/composer-mascots/src/mascots/store.js',
].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');

const seasonalApi = new Function(
  'window', 'CustomEvent', 'weLocaleId', 'apiFetch', 'apiUrl',
  seasonalCode + ';return { installGlobalSeasonalBridge, uninstallGlobalSeasonalBridge, getSeasonalBridgeState, registerSeasonalRoofProp, updateSeasonalAtmosphereConfig };'
)(fakeWindow, class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } }, () => 'zh', null, null);

const mascotApi = new Function(
  'window', 'weLocaleId', 'apiFetch', 'apiUrl', 'ABOUT_REPO_URL',
  mascotCode + ';return { getSeasonalExchangeState, subscribeSeasonalExchange, registerActiveMascotViaExchange, interactSeasonalPropViaExchange };'
)(fakeWindow, () => 'zh', null, null, 'https://github.com/elysia395/dsh-wallpaper-engine');

// 阶段 A：仅装 mascots，未装 seasonal —— 零报错安全降级
assert.equal(mascotApi.getSeasonalExchangeState().available, false);
assert.equal(mascotApi.interactSeasonalPropViaExchange({ propId: 'x', actor: 'pet' }), null);

// 阶段 B：挂载 seasonal 全局交换桥 —— 事件热唤醒 mascots 端
const events = [];
const unsub = mascotApi.subscribeSeasonalExchange((st) => events.push(st));
seasonalApi.updateSeasonalAtmosphereConfig({ enabled: true, previewOverride: 'festival:spring-festival' }, undefined, { skipPersist: true });
seasonalApi.registerSeasonalRoofProp({ propId: 'roof:hongbao', propKind: 'hongbao', anchorXRatio: 0.3, propWidthPx: 60, stageWidthPx: 640 });
seasonalApi.installGlobalSeasonalBridge();

assert.equal(mascotApi.getSeasonalExchangeState().available, true, '安装 seasonal 桥后 mascots 必须感知上线');
assert.equal(mascotApi.getSeasonalExchangeState().registeredProp?.propKind, 'hongbao');

// 阶段 C：伴宠注册与双向互动台词交换
mascotApi.registerActiveMascotViaExchange(true, 'instance-1', 'deepseek');
assert.equal(seasonalApi.getSeasonalBridgeState().hasActivePet, true);
assert.equal(seasonalApi.getSeasonalBridgeState().activePetHarnessId, 'deepseek');

const interactRes = mascotApi.interactSeasonalPropViaExchange({ propId: 'roof:hongbao', actor: 'pet', petHarnessId: 'deepseek', action: 'play' });
assert.equal(interactRes?.resolvedPetId, 'deepseek');
assert.ok(interactRes?.messageZh && interactRes?.actionLabelZh, '跨包互动必须同步生成伴宠双语台词与动作徽标');
assert.equal(mascotApi.getSeasonalExchangeState().lastInteraction?.seq, interactRes.seq);

// 阶段 D：卸载 seasonal —— mascots 自动恢复单包模式且不留幽灵状态
seasonalApi.uninstallGlobalSeasonalBridge();
assert.equal(mascotApi.getSeasonalExchangeState().available, false, '卸载 seasonal 桥后 mascots 必须感知并回落 standalone');
assert.ok(events.length >= 3);
unsub();

console.log('PASS seasonal ⇄ composer-mascots 零 import 纯运行时交换闭环验证通过');
