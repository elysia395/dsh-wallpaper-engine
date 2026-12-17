import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = [
  'packages/composer-mascots/src/mascots/i18n.js',
  'packages/composer-mascots/src/mascots/fsm.js',
  'packages/composer-mascots/src/mascots/harness.js',
];
const code = files.map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
const api = new Function(
  'React', 'ABOUT_REPO_URL', 'weLocaleId',
  code + ';return { deriveMascotFsmState, getMascotRenderSpec, resolveSeasonalAtlasActivityRow, computeMascotPropVisitRatio, shouldSuspendMascotAnimation, resolveComposerMascotHarness, resolveEffectiveMascotSelection, recordMascotEasterTap, resolveMascotEasterEggUrl, MASCOT_ATLAS_ROWS, MASCOT_SEASONAL_ATLAS_ROWS };'
)({}, 'https://github.com/elysia395/dsh-wallpaper-engine', () => 'zh');

// 1. 十态优先级仲裁
assert.equal(api.deriveMascotFsmState({ petActive: true, errorActive: true, isWaiting: true, isWorking: true }), 'pet');
assert.equal(api.deriveMascotFsmState({ errorActive: true, isWaiting: true, isWorking: true }), 'error');
assert.equal(api.deriveMascotFsmState({ isWaiting: true, isWorking: true }), 'waiting');
assert.equal(api.deriveMascotFsmState({ isWorking: true, celebrateActive: true }), 'working');
assert.equal(api.deriveMascotFsmState({ celebrateActive: true, walkingActive: true }), 'celebrate');
assert.equal(api.deriveMascotFsmState({ walkingActive: true, seasonalPlayActive: true }), 'walking');
assert.equal(api.deriveMascotFsmState({ seasonalPlayActive: true, isTyping: true }), 'seasonal_play');
assert.equal(api.deriveMascotFsmState({ isTyping: true, isSleeping: true }), 'typing');
assert.equal(api.deriveMascotFsmState({ isSleeping: true }), 'sleep');
assert.equal(api.deriveMascotFsmState({}), 'idle');

// 2. 渲染规格 + 0 FPS 休眠与弱动效纪律 + 无季节图集自动退回基础 celebrate
assert.equal(api.getMascotRenderSpec('idle', 'peek-first', false).row, api.MASCOT_ATLAS_ROWS.peek);
assert.equal(api.getMascotRenderSpec('idle', 'full', false).row, api.MASCOT_ATLAS_ROWS.idleStand);
assert.equal(api.getMascotRenderSpec('sleep', 'peek-first', false).fps, 0);
assert.equal(api.getMascotRenderSpec('working', 'full', true).fps, 0);
assert.equal(api.getMascotRenderSpec('walking', 'full', false, { hasSeasonalAtlas: true }).atlasPack, 'seasonal');
assert.equal(api.getMascotRenderSpec('walking', 'full', false, { hasSeasonalAtlas: false }).row, api.MASCOT_ATLAS_ROWS.celebrate);
assert.equal(
  api.resolveSeasonalAtlasActivityRow({ active: true, season: { id: 'winter' }, festival: { id: 'christmas' } }),
  api.MASCOT_SEASONAL_ATLAS_ROWS['festival:christmas'],
  '节日行优先级必须高于季节行'
);

// 3. 道具访问贴边公式（常规左贴边 / 左边不足转右贴边）
const leftVisit = api.computeMascotPropVisitRatio({ stageWidthPx: 640, propWidthPx: 60, mascotSizePx: 64, propAnchorXRatio: 0.7 });
assert.ok(leftVisit < 0.7 && leftVisit >= 0.04, '常规应在道具左侧贴边: ' + leftVisit);
const rightFallback = api.computeMascotPropVisitRatio({ stageWidthPx: 640, propWidthPx: 60, mascotSizePx: 64, propAnchorXRatio: 0.08 });
assert.ok(rightFallback > 0.08, '道具靠近左缘空间不足时应自动让位到道具右侧: ' + rightFallback);

// 4. 动画挂起条件
assert.equal(api.shouldSuspendMascotAnimation({ documentHidden: true, windowFocused: true, reducedMotion: false, hasTopDrawerOverlap: false, fps: 5 }), true);
assert.equal(api.shouldSuspendMascotAnimation({ documentHidden: false, windowFocused: true, reducedMotion: false, hasTopDrawerOverlap: true, fps: 5 }), true);
assert.equal(api.shouldSuspendMascotAnimation({ documentHidden: false, windowFocused: true, reducedMotion: false, hasTopDrawerOverlap: false, fps: 5 }), false);

// 5. 模型伴宠识别 + 5 连击 GitHub 求 Star 彩蛋
assert.equal(api.resolveComposerMascotHarness({ selectedModel: 'anthropic/claude-opus-4' }).harnessId, 'claude');
assert.equal(api.resolveComposerMascotHarness({ selectedModel: 'deepseek-reasoner' }).harnessId, 'deepseek');
assert.equal(api.resolveComposerMascotHarness({ selectedModel: 'unknown-local' }).harnessId, 'deepseek');
assert.equal(api.resolveMascotEasterEggUrl(), 'https://github.com/elysia395/dsh-wallpaper-engine');

let ts = [];
for (let i = 0; i < 4; i++) {
  const res = api.recordMascotEasterTap(ts, 10_000 + i * 200);
  assert.equal(res.triggered, false);
  ts = res.timestamps;
}
const fifth = api.recordMascotEasterTap(ts, 10_900);
assert.equal(fifth.triggered, true, '2.2s 内第 5 次连击必须触发 GitHub Star 彩蛋');
assert.deepEqual(fifth.timestamps, []);

console.log('PASS composer-mascots 10 态 FSM / 图集映射 / 贴边定位 / 模型识别 / 五连击 GitHub 求 Star 全量通过');
