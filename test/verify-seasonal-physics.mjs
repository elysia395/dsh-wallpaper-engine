import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = [
  'packages/seasonal/src/seasonal/i18n.js',
  'packages/seasonal/src/seasonal/utils.js',
  'packages/seasonal/src/seasonal/catalog-data.js',
  'packages/seasonal/src/seasonal/quotes-types.js',
  'packages/seasonal/src/seasonal/quotes-festival.js',
  'packages/seasonal/src/seasonal/quotes-term-a.js',
  'packages/seasonal/src/seasonal/quotes-term-b.js',
  'packages/seasonal/src/seasonal/quotes-resolver.js',
  'packages/seasonal/src/seasonal/calendar-engine.js',
  'packages/seasonal/src/seasonal/scene-bridge.js',
  'packages/seasonal/src/seasonal/physics-engine.js',
  'packages/seasonal/src/seasonal/prop-artworks.js',
];
const code = files.map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
let hiddenFlag = false;
const api = new Function(
  'React', 'document', 'window', 'weLocaleId', 'apiFetch', 'apiUrl',
  code + ';return { SEASONS_CATALOG, FESTIVALS_CATALOG, computeSculptedWinterProfile, computeSculptedBotanicalProfile, computeFestivalRoofProfile, computeRoundedShoulderDropY, resolveRoofVisualThemeId, doesRoofLandingMatchTarget, emitRoofParticleLanding, subscribeRoofParticleLanding, computeSeasonalBuildupLevel, publishActiveContextPercent, getSeasonalBridgeState, seasonalIsLowPowerOrOccluded, PROP_REACTION_SPECS, SeasonalPropArtwork };'
)(
  { createElement: (...a) => a, Fragment: 'F' },
  {
    get hidden() { return hiddenFlag; },
    documentElement: { getAttribute: () => null, classList: { contains: () => true } },
    body: { getAttribute: () => 'dark' },
  },
  {},
  () => 'zh',
  null,
  null
);

// 1. 积雪/植物/节日高度廓线随上下文占比单调递增，肩部贴合平滑下降
const snow0 = api.computeSculptedWinterProfile(0.3, 0);
const snowMid = api.computeSculptedWinterProfile(0.3, 0.5);
const snowFull = api.computeSculptedWinterProfile(0.3, 1.0);
assert.ok(snowMid > snow0 && snowFull > snowMid, `冬季屋檐堆积随比例递增失败: ${snow0}, ${snowMid}, ${snowFull}`);

const botMid = api.computeSculptedBotanicalProfile(0.4, 0.5);
const botFull = api.computeSculptedBotanicalProfile(0.4, 1.0);
assert.ok(botFull > botMid && botMid > 0, `植物系堆积高度随比例递增失败: ${botMid}, ${botFull}`);

const cnyPeak = api.computeFestivalRoofProfile('spring-festival', 0.5, 0.8);
assert.ok(cnyPeak > 0, '节日屋檐堆积高度必须 > 0');
assert.ok(api.computeRoundedShoulderDropY(0, 640, 16) > api.computeRoundedShoulderDropY(320, 640, 16), '圆角肩部边缘贴合沉降');

// 2. 上下文压缩抖落 pulse 与 buildupLevel 计算
assert.ok(api.computeSeasonalBuildupLevel(0) >= 0.14);
assert.equal(api.computeSeasonalBuildupLevel(1), 1);
const s0 = api.getSeasonalBridgeState().contextBuildup.compactionSeq;
api.publishActiveContextPercent(65);
api.publishActiveContextPercent(20);
const s1 = api.getSeasonalBridgeState().contextBuildup.compactionSeq;
assert.equal(s1, s0 + 1, '上下文从 65% 跌至 20% 必须触发压缩抖落 compactionSeq + 1');

// 3. 粒子落地事件订阅与主题匹配过滤
assert.equal(api.resolveRoofVisualThemeId('autumn', null), 'autumn');
assert.equal(api.resolveRoofVisualThemeId('winter', 'christmas'), 'christmas');
assert.equal(api.doesRoofLandingMatchTarget({ kind: 'autumn', festivalId: null }, 'autumn', null), true);
assert.equal(api.doesRoofLandingMatchTarget({ kind: 'winter', festivalId: 'christmas' }, 'autumn', null), false);
const landed = [];
const off = api.subscribeRoofParticleLanding((e) => landed.push(e));
api.emitRoofParticleLanding({ kind: 'winter', festivalId: null, xNorm: 0.5, mass: 1 });
off();
assert.equal(landed.length, 1);

// 4. 低功耗/隐藏期零帧门控
hiddenFlag = false;
assert.equal(api.seasonalIsLowPowerOrOccluded(), false);
hiddenFlag = true;
assert.equal(api.seasonalIsLowPowerOrOccluded(), true);
hiddenFlag = false;

// 5. 16 种屋檐互动道具 Spec 完备（与目录 propKind 一一对应）
const allPropKinds = new Set([
  ...Object.values(api.SEASONS_CATALOG).map((s) => s.propKind),
  ...Object.values(api.FESTIVALS_CATALOG).map((f) => f.propKind),
]);
assert.equal(allPropKinds.size, 16, '4 季 + 12 节日必须对应 16 种独立 propKind');
for (const kind of allPropKinds) {
  assert.ok(api.PROP_REACTION_SPECS[kind], '缺少道具动态 Spec: ' + kind);
}
assert.equal(typeof api.SeasonalPropArtwork, 'function');

console.log('PASS seasonal 屋檐物理廓线 / 上下文压缩脉冲 / 粒子落地总线 / 低功耗门控 / 16 道具全量通过');
