import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = [
  'packages/seasonal/src/seasonal/i18n.js',
  'packages/seasonal/src/seasonal/catalog-data.js',
  'packages/seasonal/src/seasonal/quotes-types.js',
  'packages/seasonal/src/seasonal/quotes-festival.js',
  'packages/seasonal/src/seasonal/quotes-term-a.js',
  'packages/seasonal/src/seasonal/quotes-term-b.js',
  'packages/seasonal/src/seasonal/quotes-resolver.js',
  'packages/seasonal/src/seasonal/calendar-engine.js',
];
const code = files.map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
const api = new Function(
  code + ';return { SOLAR_TERMS, FESTIVALS_CATALOG, CANONICAL_PET_MASCOT_IDS, PET_FESTIVAL_QUOTES, PET_SOLAR_TERM_QUOTES, normalizeSeasonalAtmosphereConfig, resolveSeasonalSnapshot, resolveSeasonalInteractionCopy };'
)();

const festivals = Object.values(api.FESTIVALS_CATALOG);
assert.equal(api.SOLAR_TERMS.length, 24, '必须包含完整 24 节气');
assert.equal(festivals.length, 12, '必须包含完整 12 大中西节日');
assert.equal(api.CANONICAL_PET_MASCOT_IDS.length, 12, '必须包含完整 12 位伴宠性格');

// 144 组节日台词 + 288 组节气台词完整性
for (const pet of api.CANONICAL_PET_MASCOT_IDS) {
  for (const fest of festivals) {
    const line = api.PET_FESTIVAL_QUOTES[pet]?.[fest.id];
    assert.ok(
      line && Array.isArray(line.messagesZh) && line.messagesZh.length > 0 && Array.isArray(line.messagesEn) && line.messagesEn.length > 0 && line.actionLabelZh && line.actionLabelEn,
      `缺少节日语录: ${pet}.${fest.id}`
    );
  }
  for (const term of api.SOLAR_TERMS) {
    const line = api.PET_SOLAR_TERM_QUOTES[pet]?.[term.id];
    assert.ok(
      line && Array.isArray(line.messagesZh) && line.messagesZh.length > 0 && Array.isArray(line.messagesEn) && line.messagesEn.length > 0 && line.actionLabelZh && line.actionLabelEn,
      `缺少节气语录: ${pet}.${term.id}`
    );
  }
}

// 关键日期算法断言：2026 春节 2-17 / 2026 清明（兼复活节）4-5 / 2026 圣诞 12-25
const cny = api.resolveSeasonalSnapshot({
  now: new Date(2026, 1, 17, 12, 0, 0),
  config: { enabled: true, intensity: 'full', festivalScope: 'all', hemisphere: 'north', previewOverride: null },
});
assert.equal(cny.festival?.id, 'spring-festival', '2026-02-17 必须命中春节');

const qm = api.resolveSeasonalSnapshot({
  now: new Date(2026, 3, 5, 12, 0, 0),
  config: { enabled: true, intensity: 'full', festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(qm.solarTerm.id, 'qingming');
assert.equal(qm.festival?.id, 'qingming', '仅中国节日口径下 2026-04-05 必须命中清明');
assert.equal(qm.festival?.tone, 'solemn');

const east = api.resolveSeasonalSnapshot({
  now: new Date(2026, 3, 5, 12, 0, 0),
  config: { enabled: true, intensity: 'full', festivalScope: 'western', hemisphere: 'north', previewOverride: null },
});
assert.equal(east.festival?.id, 'easter', '仅西方节日口径下 2026-04-05 必须命中复活节');

// UTC 与 Asia/Shanghai 时区对账：2026-04-05 清明节不因宿主机为 UTC 时区而漏判
for (const tz of ['UTC', 'Asia/Shanghai', 'America/Los_Angeles']) {
  const tzQm = api.resolveSeasonalSnapshot({
    now: new Date('2026-04-05T12:00:00Z'),
    timeZone: tz,
    config: { enabled: true, intensity: 'full', festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
  });
  assert.equal(tzQm.festival?.id, 'qingming', `timeZone=${tz} 下 2026-04-05 必须稳定命中清明`);
}

// 南半球四季反转与节日屏蔽作用域
const southWinter = api.resolveSeasonalSnapshot({
  now: new Date(2026, 6, 15, 12, 0, 0),
  config: { enabled: true, intensity: 'full', festivalScope: 'solar-only', hemisphere: 'south', previewOverride: null },
});
assert.equal(southWinter.season.id, 'winter', '南半球 7 月必须反转判定为冬季');
assert.equal(southWinter.festival, null, 'solar-only 不触发节日');

// 元旦独立于中西范围与 solar-only，1 月 1 日始终默认触发
for (const scope of ['all', 'chinese', 'western', 'solar-only']) {
  const jan1 = api.resolveSeasonalSnapshot({
    now: new Date(2026, 0, 1, 12, 0, 0),
    config: { enabled: true, intensity: 'full', festivalScope: scope, hemisphere: 'north', previewOverride: null },
  });
  assert.equal(jan1.festival?.id, 'new-year', `元旦必须在 festivalScope=${scope} 下默认触发`);
}

// 手动预览覆盖 + 互动语录解析
const previewSnap = api.resolveSeasonalSnapshot({
  now: new Date(2026, 5, 1, 12, 0, 0),
  config: { enabled: true, intensity: 'full', festivalScope: 'all', hemisphere: 'auto', previewOverride: 'festival:christmas' },
});
assert.equal(previewSnap.festival?.id, 'christmas');
const copy = api.resolveSeasonalInteractionCopy({ snapshot: previewSnap, actor: 'pet', petHarnessId: 'deepseek', cursor: 0 });
assert.equal(copy.resolvedPetId, 'deepseek');
assert.ok(copy.messageZh.length > 0 && copy.messageEn.length > 0 && copy.actionLabelZh && copy.actionLabelEn);

// 配置规范化负数防御
const sanitized = api.normalizeSeasonalAtmosphereConfig({ enabled: 'nope', intensity: 'invalid', previewOverride: 'bad/val' });
assert.equal(sanitized.enabled, true);
assert.equal(sanitized.intensity, 'full');
assert.equal(sanitized.previewOverride, null);

console.log('PASS seasonal 日历 / 24 节气 / 12 节日 / 432 组双语伴宠语录与南半球/范围规则全量通过');
