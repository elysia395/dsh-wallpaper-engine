/**
 * 设置页源码契约检查：外观/播放节的派生 + 装配结构，以及滑块取值域与 schema 同源。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度与顶层函数包装）；
 * 由 verify-client 在原位置调用，断言与负对照保持不变。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelText, clientText } from './src-scope.mjs';

export function runSettingsSectionStructureChecks() {
  // ── B4-c：设置页「外观 / 播放」两节也已拆成"派生 + 装配"，标记移进了子渲染器 ──────────
  // `renderAppearanceFontSection` / `renderMascotTab` / `renderEffectsPlaybackSection` 不再内联
  // 那几棵子树（字体角色 / 组件表、吉祥物卡片一排、转码进度条）的标记。判据盯**代码**：
  // 装配函数体内不得再出现那批标记，且必须调子渲染器；负对照证明同一条判据能判出
  // "标记确实在子渲染器里"（否则是个恒真判据）。
  {
    // P-C 第一刀：字体节（连同它的 `renderFont*` 子渲染器）已随子包出产物 ⇒ 这一族的"运行时真实
    // 作用域"从"主包页签族"变成"主包页签族 ∪ 字体包的节源码"。判据强度不变（还是同一批标记与
    // 声明序），只是取文来源跟着实现走 —— 不并上它，HELPERS 那五条会以"找不到"的形式假红。
    const fontsSectionSrc = readFileSync(
      new URL('../../packages/fonts/src/appearance-font-section.js', import.meta.url), 'utf8');
    // P-D S3d：播放配置两节（倍速/帧率上限、适配/翻转）也随子包出产物 ⇒ 同一条并集口径再补上壁纸包
    // 的播放节源码（renderTranscodeProgress 与 renderEffectsPlaybackSection 仍同工厂作用域，判据强度不变；
    // 不并 = HELPERS 与「派生+装配」判据会以「找不到」的形式假红）。
    const playbackSectionSrc = readFileSync(
      new URL('../../packages/media-bridge/src/playback-rate-section.js', import.meta.url), 'utf8');
    const src = panelText() + '\n;\n' + fontsSectionSrc + '\n;\n' + playbackSectionSrc;   // 刀4：页签族并集（helper 声明顺序判据按构建序）。
    const bodyOf = (name) => {
      const i = src.indexOf('function ' + name + '(');
      assert.ok(i >= 0, '找不到 ' + name + '（判据不得空转）');
      const j = src.indexOf('\n  function ', i + 1);
      return src.slice(i, j === -1 ? src.length : j);
    };
    const HELPERS = ['renderFontGlobalFamily', 'renderFontColorRoles', 'renderFontTypeRoles',
      'renderFontComponents', 'renderFontSet', 'renderMascotFormCards', 'renderTranscodeProgress'];
    for (const n of HELPERS) {
      assert.ok(src.includes('function ' + n + '('),
        '设置页子渲染器 ' + n + ' 必须存在（工厂作用域声明）');
    }
    const GROUPS = [
      { consumer: 'renderAppearanceFontSection', calls: ['renderFontGlobalFamily(sel, onGlobalFamily',
        'renderFontColorRoles(sel, officialColorOf', 'renderFontTypeRoles(sel, typeRoles',
        'renderFontComponents(sel, onFontAdvanced', 'renderFontSet(fontSet)'] },
      { consumer: 'renderMascotTab', calls: ['renderMascotFormCards(sel, previewArt, previewW, previewH'] },
      { consumer: 'renderEffectsPlaybackSection', calls: ['renderTranscodeProgress(sel)'] },
    ];
    for (const g of GROUPS) {
      const ci = src.indexOf('function ' + g.consumer + '(');
      assert.ok(ci > 0, '找不到 ' + g.consumer + '（判据不得空转）');
      for (const c of g.calls) {
        const h = c.slice(0, c.indexOf('('));
        assert.ok(src.indexOf('function ' + h + '(') < ci,
          h + ' 必须在 ' + g.consumer + ' 之前声明（工厂作用域）');
        assert.ok(bodyOf(g.consumer).includes(c),
          g.consumer + ' 必须是"派生 + 装配"：直接调 ' + h);
      }
    }
    assert.ok(!bodyOf('renderMascotTab').includes('we-picker__mascot-carousel')
      && !bodyOf('renderEffectsPlaybackSection').includes('we-picker__prog-track')
      && !bodyOf('renderAppearanceFontSection').includes('we-picker__font-table'),
      '装配函数体内不得再内联那批子树标记（已移入子渲染器）');
    // 负对照：同一条判据对子渲染器本身必须判得出（标记确实在子渲染器里）——证明判据有牙。
    assert.ok(bodyOf('renderMascotFormCards').includes('we-picker__mascot-carousel')
      && bodyOf('renderTranscodeProgress').includes('we-picker__prog-track')
      && bodyOf('renderFontTypeRoles').includes('we-picker__font-table'),
      '负对照：mascot-carousel / prog-track / font-table 标记必须落在对应的子渲染器体内');
  }
}

export function runSliderRangeSourceChecks() {
  // ── 滑块的取值域必须**同源于 schema**（为一个真实事故补的判据）────────────────────
  // 事故（用户实测）：R4 把刻度改成 0–100 时改了 `KINDS` 与面板量程，**漏了处理器里手写的四处**；
  // 而 `clampNum` 是"**越界即回落到默认值**"（不是截断）⇒ 拖过旧上限的瞬间滑块**跳回默认值**
  // —— 用户看到的就是"「玻璃透明度」最多只能拉到 20%"（20 正是 `DEFAULTS.glassAlpha`）。
  // 判据口径：凡 `clampNum(…, DEFAULTS.<键>)` 的调用，取值域必须写成 `...schemaRange("<键>")`
  // （两处都要、且键名必须与被钳的那个键一致）⇒ 以后改 `KINDS` 不会再有第二处要改。
  {
    // 取文口径：客户端正文族 —— 处理器搬进 src/client/*.js 后，单文件读会漏掉它们的取值域。
    const src = clientText();
    // ⚠️ 正则要同时认得**两种形态**：修好的 `clampNum(v, ...schemaRange("k"), DEFAULTS.k)` 源码里只有
    //    三个实参（spread 在运行期展开成两个），而写手的旧形态是四个（`v, 0, 60, DEFAULTS.k`）。
    //    所以按"最后一个实参是 DEFAULTS.<键>"来切，把它前面的部分整体当"取值域"。
    const grab = (text) => [...text.matchAll(/clampNum\(\s*([^;]*?),\s*DEFAULTS\.([A-Za-z0-9_]+)\s*\)/g)]
      .map((m) => {
        const parts = m[1].split(',').map((s) => s.trim());
        return { key: m[2], value: parts[0], range: parts.slice(1).join(', ') };
      });
    const calls = grab(src);
    // 违规口径：取值域里出现**数字字面量**（那才会与 KINDS 漂移）。
    // ⚠️ 具名常量（`ROPE_SCALE_MIN` / `ROPE_SCALE_MAX`）**不算违规**：schema 的 KINDS 引用的就是
    //    这两个名字（`min: 'ROPE_SCALE_MIN'`）⇒ 改常量时两边一起改，本来就是同源。
    const bad = calls.filter((c) => /\d/.test(c.range) && c.range !== '...schemaRange("' + c.key + '")');
    assert.ok(calls.length >= 6, '覆盖面：至少 6 处处理器钳制带 DEFAULTS 回退（防判据空转），实测 ' + calls.length);
    assert.equal(bad.length, 0, '取值域不许出现数字字面量（必须走 schemaRange 或具名常量，否则改 KINDS 会漏改）—— 违规：'
      + bad.map((c) => c.key + '(' + c.range + ')').join(', '));
    // 负对照（喂**同一个** grab）：`0, 60` 这种数字字面量必须判出；`...schemaRange(...)` 与具名常量不判出。
    const synth = grab('clampNum(pct, 0, 60, DEFAULTS.glassAlpha)')[0];
    const good = grab('clampNum(pct, ...schemaRange("glassAlpha"), DEFAULTS.glassAlpha)')[0];
    const named = grab('clampNum(scale, ROPE_SCALE_MIN, ROPE_SCALE_MAX, DEFAULTS.ropeScale)')[0];
    assert.ok(synth && /\d/.test(synth.range) && good && !/\d/.test(good.range)
      && named && !/\d/.test(named.range),
      'negative control: `0, 60` 判出；`...schemaRange(...)` 与具名常量不判出');
  }
}
