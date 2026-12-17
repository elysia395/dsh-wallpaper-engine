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
  code + ';return { SOLAR_TERMS, FESTIVALS_CATALOG, SEASONAL_PREVIEW_PRESETS, CANONICAL_PET_MASCOT_IDS, PET_FESTIVAL_QUOTES, PET_SOLAR_TERM_QUOTES, normalizeSeasonalAtmosphereConfig, seasonalPreviewPresetsForScope, resolveSeasonalSnapshot, resolveSeasonalInteractionCopy };'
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

// 关键日期算法断言：2026 春节 2-17 / 2026 清明（兼复活节）4-5 / 2026 圣诞 12-25（固定 Asia/Shanghai 口径，不受运行环境 TZ 影响）
const cny = api.resolveSeasonalSnapshot({
  now: new Date('2026-02-17T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'all', hemisphere: 'north', previewOverride: null },
});
assert.equal(cny.festival?.id, 'spring-festival', '2026-02-17 必须命中春节');

const qm = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-05T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(qm.solarTerm.id, 'qingming');
assert.equal(qm.isSolarTermDay, true);
assert.equal(qm.festival?.id, 'qingming', '仅中国节日口径下 2026-04-05（Asia/Shanghai）必须命中清明');
assert.equal(qm.festival?.tone, 'solemn');

const east = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-05T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'western', hemisphere: 'north', previewOverride: null },
});
assert.equal(east.festival?.id, 'easter', '仅西方节日口径下 2026-04-05 必须命中复活节');

// 清明节与当地 solarTerm/isSolarTermDay 严格同源：2026 年清明交节时刻为 2026-04-04 18:40Z
const utcApr4 = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-04T20:00:00Z'),
  timeZone: 'UTC',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(utcApr4.isSolarTermDay, true);
assert.equal(utcApr4.festival?.id, 'qingming', 'UTC 2026-04-04 当天跨过 15° 交节，清明节与 isSolarTermDay 同源触发');

const utcApr5 = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-05T12:00:00Z'),
  timeZone: 'UTC',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(utcApr5.isSolarTermDay, false);
assert.equal(utcApr5.festival, null, 'UTC 2026-04-05 已过当地交节日，不得错位触发清明节');

const laApr4 = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-04T19:00:00Z'),
  timeZone: 'America/Los_Angeles',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(laApr4.isSolarTermDay, true);
assert.equal(laApr4.festival?.id, 'qingming', 'America/Los_Angeles 2026-04-04 中午命中当地清明交节日');

const laApr5 = api.resolveSeasonalSnapshot({
  now: new Date('2026-04-05T19:00:00Z'),
  timeZone: 'America/Los_Angeles',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(laApr5.isSolarTermDay, false);
assert.equal(laApr5.festival, null);

// 非整点时区（Asia/Kolkata +05:30）与 DST 23/25h 切换日边界
const kolkataHanlu = api.resolveSeasonalSnapshot({
  now: new Date('2028-10-07T06:30:00Z'),
  timeZone: 'Asia/Kolkata',
  config: { enabled: true, festivalScope: 'off', hemisphere: 'north', previewOverride: null },
});
assert.equal(kolkataHanlu.solarTerm.id, 'hanlu', 'Asia/Kolkata 2028-10-07 必须命中寒露');
assert.equal(kolkataHanlu.isSolarTermDay, true, 'Asia/Kolkata 半小时时区 2028-10-07 当夜交节必须判定为 isSolarTermDay=true');

const nyDstFallBack = api.resolveSeasonalSnapshot({
  now: new Date('2026-11-01T16:00:00Z'),
  timeZone: 'America/New_York',
  config: { enabled: true, festivalScope: 'all', hemisphere: 'north', previewOverride: null },
});
assert.equal(nyDstFallBack.festival?.id, 'halloween', 'DST 25h 切换日 2026-11-01 必须正常识别万圣节');

// 农历闰月、闰月后节日与除夕回归（覆盖 2025 闰六月、2024/2026 除夕，及独立 ICU 逐日对账）
const leap6 = api.resolveSeasonalSnapshot({
  now: new Date('2025-07-25T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(leap6.lunarDate?.isLeapMonth, true, '2025-07-25 必须为闰六月初一');
assert.equal(leap6.lunarDate?.month, 6);
assert.equal(leap6.lunarDate?.day, 1);
assert.equal(leap6.festival, null, '闰六月不得触发非闰月节日');

const midAutumn2025 = api.resolveSeasonalSnapshot({
  now: new Date('2025-10-06T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(midAutumn2025.lunarDate?.month, 8);
assert.equal(midAutumn2025.lunarDate?.day, 15);
assert.equal(midAutumn2025.festival?.id, 'mid-autumn', '闰六月后的 2025-10-06 必须命中中秋节');

const doubleNinth2025 = api.resolveSeasonalSnapshot({
  now: new Date('2025-10-29T04:00:00Z'),
  timeZone: 'Asia/Shanghai',
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
});
assert.equal(doubleNinth2025.lunarDate?.month, 9);
assert.equal(doubleNinth2025.lunarDate?.day, 9);
assert.equal(doubleNinth2025.festival?.id, 'double-ninth', '闰六月后的 2025-10-29 必须命中重阳节');

for (const eveIso of ['2024-02-09T04:00:00Z', '2026-02-16T04:00:00Z']) {
  const eveSnap = api.resolveSeasonalSnapshot({
    now: new Date(eveIso),
    timeZone: 'Asia/Shanghai',
    config: { enabled: true, festivalScope: 'chinese', hemisphere: 'north', previewOverride: null },
  });
  assert.equal(eveSnap.lunarDate?.isLunarNewYearEve, true, `${eveIso} 必须判定为除夕`);
  assert.equal(eveSnap.festival?.id, 'spring-festival', `${eveIso} 除夕必须命中春节氛围`);
}

// 南半球自动识别与四季反转（覆盖南美/亚洲赤道以南/非洲/太平洋常见时区）
for (const southTz of [
  'Australia/Sydney',
  'America/Bahia',
  'America/Punta_Arenas',
  'Asia/Jayapura',
  'Asia/Dili',
  'Africa/Nairobi',
  'Pacific/Easter',
]) {
  const southAuto = api.resolveSeasonalSnapshot({
    now: new Date('2026-07-15T12:00:00Z'),
    timeZone: southTz,
    config: { enabled: true, festivalScope: 'off', hemisphere: 'auto', previewOverride: null },
  });
  assert.equal(southAuto.hemisphere, 'south', `${southTz} 自动模式下必须识别为南半球`);
  assert.equal(southAuto.season.id, 'winter', `${southTz} 7 月必须判定为冬季`);
}

// 南半球四季反转与节日屏蔽作用域
const southWinter = api.resolveSeasonalSnapshot({
  now: new Date(2026, 6, 15, 12, 0, 0),
  config: { enabled: true, festivalScope: 'off', hemisphere: 'south', previewOverride: null },
});
assert.equal(southWinter.season.id, 'winter', '南半球 7 月必须反转判定为冬季');
assert.equal(southWinter.festival, null, 'off 不触发节日');

// 新年快乐独立于中西范围；festivalScope=off 时连元旦也不触发，只保留普通季节氛围
for (const scope of ['all', 'chinese', 'western']) {
  const jan1 = api.resolveSeasonalSnapshot({
    now: new Date(2026, 0, 1, 12, 0, 0),
    config: { enabled: true, festivalScope: scope, hemisphere: 'north', previewOverride: null },
  });
  assert.equal(jan1.festival?.id, 'new-year', `新年快乐必须在 festivalScope=${scope} 下默认触发`);
}
for (const iso of ['2026-01-01T04:00:00Z', '2026-02-17T04:00:00Z', '2026-04-05T04:00:00Z', '2026-10-31T04:00:00Z', '2026-12-25T04:00:00Z']) {
  const now = new Date(iso);
  const offSnap = api.resolveSeasonalSnapshot({
    now,
    timeZone: 'Asia/Shanghai',
    config: { enabled: true, festivalScope: 'off', hemisphere: 'north', previewOverride: null },
  });
  const reference = api.resolveSeasonalSnapshot({
    now,
    timeZone: 'Asia/Shanghai',
    config: { enabled: true, festivalScope: 'all', hemisphere: 'north', previewOverride: null },
  });
  assert.equal(offSnap.festival, null, `festivalScope=off 在 ${iso.slice(0, 10)} 必须完全不触发节日`);
  assert.equal(offSnap.season.id, reference.season.id, `festivalScope=off 仍保留普通四季氛围（${iso.slice(0, 10)}）`);
  assert.equal(offSnap.solarTerm.id, reference.solarTerm.id, 'festivalScope=off 不改变节气基准');
  assert.equal(offSnap.accumulationKind, reference.accumulationKind, 'festivalScope=off 仍保留四季堆积');
  assert.equal(offSnap.active, true, 'festivalScope=off 不关闭季节氛围本体');
}

// 兼容旧配置：旧值 solar-only 规范化为 off（关闭全部自动节日）
const legacyScope = api.normalizeSeasonalAtmosphereConfig({ enabled: true, festivalScope: 'solar-only' });
assert.equal(legacyScope.festivalScope, 'off', '旧 solar-only 必须迁移为 off');

// 实时场景预览按 festivalScope 过滤；四个常态季节始终可选
const previewIdsFor = (scope) => api.seasonalPreviewPresetsForScope(scope).map((item) => item.id);
const expectedPreviewIds = (allowedGroups) => api.SEASONAL_PREVIEW_PRESETS
  .filter((item) => allowedGroups.includes(item.group)).map((item) => item.id);
assert.deepEqual(new Set(previewIdsFor('all')), new Set(expectedPreviewIds(['season', 'chinese', 'western', 'universal'])),
  'all 必须展示全部常态季节、中西节日与独立跨文化节日');
assert.deepEqual(new Set(previewIdsFor('chinese')), new Set(expectedPreviewIds(['season', 'chinese', 'universal'])),
  'chinese 只展示四季、中国传统节日与仍会自动触发的跨文化节日');
assert.deepEqual(new Set(previewIdsFor('western')), new Set(expectedPreviewIds(['season', 'western', 'universal'])),
  'western 只展示四季、西方节日与仍会自动触发的跨文化节日');
assert.deepEqual(new Set(previewIdsFor('off')), new Set(expectedPreviewIds(['season'])),
  'off 仅展示四个常态季节，不展示任何节日预览');
// 防未来扩展回归：中西方节日数量本来就不等；无论未来往哪一组新增，只要登记 group 就会自动进入对应范围的预览。
assert.notEqual(api.SEASONAL_PREVIEW_PRESETS.filter((item) => item.group === 'chinese').length, api.SEASONAL_PREVIEW_PRESETS.filter((item) => item.group === 'western').length,
  '当前中西节日数量并不相等，预览与布局不得依赖等量或对半假设');
const addedChinesePreset = { id: 'festival:test-future-chinese', group: 'chinese' };
const addedWesternPreset = { id: 'festival:test-future-western', group: 'western' };
api.SEASONAL_PREVIEW_PRESETS.push(addedChinesePreset, addedWesternPreset);
try {
  assert.ok(previewIdsFor('all').includes(addedChinesePreset.id) && previewIdsFor('all').includes(addedWesternPreset.id), '未来新增节日应自动进入 all 预览');
  assert.ok(previewIdsFor('chinese').includes(addedChinesePreset.id) && !previewIdsFor('chinese').includes(addedWesternPreset.id), '未来新增中式节日应自动进入 chinese 预览');
  assert.ok(previewIdsFor('western').includes(addedWesternPreset.id) && !previewIdsFor('western').includes(addedChinesePreset.id), '未来新增西式节日应自动进入 western 预览');
  assert.ok(!previewIdsFor('off').some((id) => id === addedChinesePreset.id || id === addedWesternPreset.id), 'off 不得暴露未来新增的节日预览');
} finally {
  api.SEASONAL_PREVIEW_PRESETS.splice(-2, 2);
}

// 手动预览覆盖必须与当前 festivalScope 相容，切换范围后越界预览自动退回真实日期
const previewSnap = api.resolveSeasonalSnapshot({
  now: new Date(2026, 5, 1, 12, 0, 0),
  config: { enabled: true, festivalScope: 'western', hemisphere: 'auto', previewOverride: 'festival:christmas' },
});
assert.equal(previewSnap.festival?.id, 'christmas', 'western 范围允许手动预览圣诞节');
const copy = api.resolveSeasonalInteractionCopy({ snapshot: previewSnap, actor: 'pet', petHarnessId: 'deepseek', cursor: 0 });
assert.equal(copy.resolvedPetId, 'deepseek');
assert.ok(copy.messageZh.length > 0 && copy.messageEn.length > 0 && copy.actionLabelZh && copy.actionLabelEn);
const blockedFestivalPreview = api.resolveSeasonalSnapshot({
  now: new Date(2026, 5, 1, 12, 0, 0),
  config: { enabled: true, festivalScope: 'chinese', hemisphere: 'auto', previewOverride: 'festival:christmas' },
});
assert.equal(blockedFestivalPreview.festival, null, '范围切到 chinese 后越界的圣诞节预览必须失效');
assert.equal(blockedFestivalPreview.isPreview, false, '越界节日预览清除后应回到真实日期自动模式');
const blockedByOff = api.normalizeSeasonalAtmosphereConfig({ enabled: true, festivalScope: 'off', previewOverride: 'festival:new-year' });
assert.equal(blockedByOff.previewOverride, null, 'off 不得保留任何节日预览，包括新年快乐');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'chinese', previewOverride: 'festival:christmas' }).previewOverride, null, 'chinese 必须清除西方节日预览');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'western', previewOverride: 'festival:mid-autumn' }).previewOverride, null, 'western 必须清除中式节日预览');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'chinese', previewOverride: 'festival:mid-autumn' }).previewOverride, 'festival:mid-autumn', '范围允许的节日预览必须保留');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'western', previewOverride: 'festival:new-year' }).previewOverride, 'festival:new-year', '非 off 范围允许跨文化新年预览');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'off', previewOverride: 'solar-term:dahan' }).previewOverride, 'solar-term:dahan', 'off 仍允许节气手动预览');
assert.equal(api.normalizeSeasonalAtmosphereConfig({ festivalScope: 'off', previewOverride: 'season:winter' }).previewOverride, 'season:winter', 'off 仍允许季节手动预览');

// 配置规范化负数防御；已移除的呈现强度字段不再进入规范化结果
const sanitized = api.normalizeSeasonalAtmosphereConfig({ enabled: 'nope', festivalScope: 'invalid', intensity: 'invalid', previewOverride: 'bad/val' });
assert.equal(sanitized.enabled, true);
assert.equal(sanitized.previewOverride, null);
assert.equal(sanitized.festivalScope, 'all', '非法 festivalScope 必须回落到默认 all');
assert.equal(Object.prototype.hasOwnProperty.call(sanitized, 'intensity'), false, '已移除的 intensity 字段必须被丢弃');
const legacyIntensity = api.normalizeSeasonalAtmosphereConfig({ enabled: true, intensity: 'props-only' });
assert.equal(Object.prototype.hasOwnProperty.call(legacyIntensity, 'intensity'), false, '旧 props-only 配置也不得保留强度字段');

console.log('PASS seasonal 日历 / 24 节气 / 12 节日 / 432 组双语伴宠语录与南半球/范围规则全量通过');
