#!/usr/bin/env node
/**
 * verify-theme-follow.mjs — 「主题随壁纸」自动切换已下线后，只守仍被画布底色使用的取色辅助。
 *
 * 不再测试已删除的 theme 写入、订阅、让位、开关与皮肤退场联动；这些路径已随设置键一起删除。
 * 判据：
 *   ① 颜色解析与 WCAG 亮度 / 判决（作者配色与画面取色仍依赖）；
 *   ② 画面占比最大色（纯函数）；
 *   ③ 作者配色 / 面板覆盖值取色；
 *   ④ 删除边界：模块不再暴露自动切主题入口，清空 / 抓帧 / 皮肤退场路径不再调用旧写入腿。
 *
 * Usage: node test/verify-theme-follow.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as m from '../src/theme-follow.js';
import { stripComments } from './tools/js-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (err) { failed++; console.log('  ✗ ' + name + ' — ' + (err && err.message)); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const px = (list) => {
  const b = Buffer.alloc(list.length * 4);
  list.forEach(([r, g, b2, a], i) => {
    b[i * 4] = r; b[i * 4 + 1] = g; b[i * 4 + 2] = b2; b[i * 4 + 3] = a === undefined ? 255 : a;
  });
  return b;
};
let propOverrides = {};
globalThis.propTokenOf = (sel) => String(sel && sel.propsUrl || '').split('/').filter(Boolean).pop() || '';
globalThis.storedUserPropsOf = (token) => (propOverrides && propOverrides[token]) || null;

console.log('\n① 颜色解析与 WCAG 亮度判决');
check('宿主 rgb() / CSS hex / WE 浮点三元组可解析',
  () => assert.ok(eq(m.themeFollowParseColor('rgb(29, 56, 84)'), [29, 56, 84])
    && eq(m.themeFollowParseColor('#1d3854'), [29, 56, 84])
    && eq(m.themeFollowParseColor('#fff'), [255, 255, 255])
    && eq(m.themeFollowParseColor('0.114 0.220 0.329'), [29, 56, 84])));
check('越界值被夹住，混合域按 0–255 解释',
  () => assert.ok(eq(m.themeFollowParseColor('300 -5 128'), [255, 0, 128])
    && eq(m.themeFollowParseColor('-0.2 0.5 0.9'), [0, 128, 230])
    && eq(m.themeFollowParseColor('1.5 0.5 0.5'), [2, 1, 1])));
check('认不得的形状 / 空输入 ⇒ null（负对照同判据）',
  () => assert.ok(m.themeFollowParseColor('not-a-color') === null
    && m.themeFollowParseColor('') === null
    && m.themeFollowParseColor(null) === null
    && m.themeFollowParseColor('1 2') === null
    && m.themeFollowParseColor('rgb(29, 56)') === null
    && m.themeFollowParseColor('#1d385') === null));
check('亮度极值：黑 = 0、白 = 1；阈值保持明显偏亮档',
  () => assert.ok(m.themeFollowLuminance([0, 0, 0]) === 0
    && Math.abs(m.themeFollowLuminance([255, 255, 255]) - 1) < 1e-9
    && m.THEME_FOLLOW_LIGHT_ABOVE === 0.4
    && m.themeFollowLuminance([128, 128, 128]) < m.THEME_FOLLOW_LIGHT_ABOVE));
check('纯黑仍判深色；纯黑只由「作者是否没填」的另一条判据处理',
  () => assert.ok(m.themeFollowVerdict(m.themeFollowParseColor('0 0 0')) === 'dark'
    && m.themeFollowIsUnfilledSchemeColor([0, 0, 0]) === true
    && m.themeFollowIsUnfilledSchemeColor([0, 0, 1]) === false
    && m.themeFollowIsUnfilledSchemeColor([255, 255, 255]) === false
    && m.themeFollowIsUnfilledSchemeColor(null) === false));
check('阈值两侧 / 投诉样本 / 缺色判决',
  () => assert.ok(m.themeFollowVerdict([169, 169, 169]) === 'dark'
    && m.themeFollowVerdict([170, 170, 170]) === 'light'
    && m.themeFollowVerdict([0, 145, 138]) === 'dark'
    && m.themeFollowVerdict([88, 168, 88]) === 'dark'
    && m.themeFollowVerdict(null) === ''
    && m.themeFollowVerdict([1, 2]) === ''));

console.log('\n② 画面占比最大色（纯函数）');
{
  const mostlyRed = px([[255, 0, 0], [255, 0, 0], [255, 0, 0], [0, 0, 255]]);
  check('多数派胜出；透明像素不参与；半透明算在场',
    () => assert.ok(eq(m.themeFollowModeColorOf(mostlyRed, 2, 2), [248, 8, 8])
      && m.themeFollowModeColorOf(px([[255, 0, 0, 0], [255, 0, 0, 0]]), 2, 1) === null
      && eq(m.themeFollowModeColorOf(px([[255, 0, 0, 128]]), 1, 1), [248, 8, 8])));
  check('空输入 ⇒ null；全透明 ⇒ null',
    () => assert.ok(m.themeFollowModeColorOf(null, 0, 0) === null
      && m.themeFollowModeColorOf(Buffer.alloc(0), 1, 1) === null
      && m.themeFollowModeColorOf(px([[255, 0, 0, 0], [0, 0, 255, 0]]), 2, 1) === null));
  check('确定性：重复调用结果一致',
    () => assert.equal(JSON.stringify(m.themeFollowModeColorOf(mostlyRed, 2, 2)),
      JSON.stringify(m.themeFollowModeColorOf(mostlyRed, 2, 2))));
}

console.log('\n③ 作者配色 / 面板覆盖值');
check('作者纯黑 ⇒ 视为没填，返回 null；其他颜色照用',
  () => assert.ok(m.themeFollowSchemeColorOf({ schemeColor: 'rgb(0, 0, 0)' }) === null
    && eq(m.themeFollowSchemeColorOf({ schemeColor: 'rgb(0, 0, 1)' }), [0, 0, 1])
    && eq(m.themeFollowSchemeColorOf({ schemeColor: 'rgb(255, 255, 255)' }), [255, 255, 255])));
check('面板覆盖值优先，显式纯黑也照用',
  () => {
    propOverrides = { tok: { schemecolor: '0 0 0' } };
    try {
      assert.ok(eq(m.themeFollowSchemeColorOf(
        { schemeColor: 'rgb(0, 0, 1)', propsUrl: '/wallpaper-engine/props/tok' }), [0, 0, 0]));
      propOverrides = { tok: { schemecolor: '0.9 0.9 0.9' } };
      assert.ok(eq(m.themeFollowSchemeColorOf(
        { schemeColor: 'rgb(0, 0, 1)', propsUrl: '/wallpaper-engine/props/tok' }), [230, 230, 230]));
    } finally { propOverrides = {}; }
  });

console.log('\n④ 删除边界：自动切主题入口与写入腿不得回来');
check('模块只导出取色辅助，不再有自动写主题 / 订阅服务入口',
  () => assert.ok(['themeFollowAttach', 'themeFollowOnWallpaper', 'themeFollowRelease',
    'themeFollowOnFrameCanvas', 'themeFollowOnFrameImage', 'themeFollowAcceptImageVerdict',
    'themeFollowApply', 'themeFollowEnabled'].every((name) => !(name in m))));
check('theme-follow 模块不再读已下线的 selection.themeFollow 或订阅 theme 服务',
  () => {
    const src = stripComments(readFileSync(join(ROOT, 'src/theme-follow.js'), 'utf8'));
    assert.ok(!/themeFollowEnabled|themeFollowSkinYielded|themeFollowService|selection\.themeFollow|theme\/change/.test(src));
  });
check('清空 / 抓帧 / 皮肤退场路径不再调用旧写入腿',
  () => {
    for (const rel of ['src/media-prep.js', 'src/live-layer/pointer.js', 'src/live-layer/watch.js', 'src/client/skin-interop.js']) {
      const src = readFileSync(join(ROOT, rel), 'utf8');
      assert.ok(!/themeFollow(OnWallpaper|Release|OnFrameCanvas|OnFrameImage|AcceptImageVerdict|Attach)\(/.test(src), rel);
      assert.ok(!/fromSkinRestore/.test(src), rel);
    }
  });
check('仍被画布兜底底色消费的两个取色函数保留在 underlay 中',
  () => {
    const src = readFileSync(join(ROOT, 'src/live-layer/underlay.js'), 'utf8');
    assert.ok(src.includes('themeFollowSchemeColorOf(selection)') && src.includes('themeFollowModeColorOf('));
  });

if (failed) {
  console.log(`\nTHEME COLOR HELPER CHECKS FAILED — ${failed} failed`);
  process.exitCode = 1;
} else {
  console.log('\nALL THEME COLOR HELPER CHECKS PASSED');
}
