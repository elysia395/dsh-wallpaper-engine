/**
 * 页签指示胶囊与二级菜单选中态的视觉断言（含负对照）。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度与顶层函数包装），
 * 由 verify-client 在原位置调用，保持检查顺序不变。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripComments } from './js-text.mjs';

export function runTabPillShapeChecks() {
  // ── 页签指示胶囊：移动中拉伸、到位收拢（模式 g：拖动与吸附）────────────────────
  // 改造前：胶囊只做平移（translateX），形状全程不变 —— 像一块滑块被推过去。
  // 改造后：平移仍由父元素管（合成器属性），形变由子元素 .we-tabs__pill-fill 承担，
  // 换页签时 React key 变化 ⇒ 子节点重建 ⇒ 形变动画重播。
  //
  // ⚠️ 为什么形变原点居中、不按移动方向分左右：指示器往哪边走都是"整体鼓一下再收拢"
  //    （液态指示器的标准形态）。按方向分左右需要在渲染函数里引入组件级 ref 记上一帧
  //    索引 —— 而 QuickPanel 的子渲染器必须是纯派生 + 装配（见上面那条结构性判据），
  //    verify-scene-live 还会用真渲染器在隔离环境里跑，那里的组件级 ref 不存在。
  {
    const pickerSrc = readFileSync(new URL('../../src/client/picker-component.js', import.meta.url), 'utf8');
    const qpSrc = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
    const setCss = readFileSync(new URL('../../src/styles/settings.js', import.meta.url), 'utf8');
    const pmxCss = readFileSync(new URL('../../src/styles/prismux.js', import.meta.url), 'utf8');
    const pickerCode = stripComments(pickerSrc);
    const qpCode = stripComments(qpSrc);
    const setCode = stripComments(setCss);
    const pmxCode = stripComments(pmxCss);

    // ① 三处渲染点都要带子元素，且 key 跟着索引变（否则动画不重播）。
    for (const [label, code] of [['picker-component', pickerCode], ['quick-panel', qpCode]]) {
      assert.ok(/className: "we-tabs__pill-fill"/.test(code),
        label + '：指示胶囊没有形变子元素');
      assert.ok(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(code),
        label + '：形变子元素没有用 key 绑定索引（换页签时动画不会重播）');
    }
    // 视图切换那一处用的是 0/1 布尔索引，单独核。
    assert.ok(/key: view === "cards" \? 1 : 0,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(qpCode),
      'quick-panel：视图切换的胶囊没有用 key 绑定索引');
    // 三处渲染点一个都不能漏（picker 1 处 + quick-panel 2 处）。
    const fillCount = (pickerCode.match(/className: "we-tabs__pill-fill"/g) || []).length
      + (qpCode.match(/className: "we-tabs__pill-fill"/g) || []).length;
    assert.equal(fillCount, 3, '形变子元素应恰有 3 处（picker 1 + quick-panel 2），实际 ' + fillCount);

    // ② 父元素只管平移：底色 / 描边 / 阴影必须搬到子元素上（否则形变拉不动底色）。
    const pillRule = (setCode.match(/\.we-tabs__pill \{[\s\S]*?\n {2}\}/) || [''])[0];
    assert.ok(pillRule && !/background:/.test(pillRule) && !/box-shadow:/.test(pillRule),
      '父元素上仍有底色 / 阴影 —— 形变拉不动它们（应搬到 .we-tabs__pill-fill）');
    assert.ok(/transition: transform 280ms/.test(pillRule),
      '父元素平移不是 280ms（与形变时长不一致 ⇒ 两段动画不同步）');
    const fillRule = (setCode.match(/\.we-tabs__pill-fill \{[\s\S]*?\n {2}\}/) || [''])[0];
    assert.ok(/background:/.test(fillRule) && /box-shadow:/.test(fillRule),
      '形变子元素没有承接底色 / 阴影');
    assert.ok(/animation: we-pill-morph 280ms/.test(fillRule),
      '形变子元素没有挂 we-pill-morph 动画');

    // ③ 关键帧首末帧必须重合（静止时胶囊形状不变，否则切换前后会有跳变）。
    const kf = (setCode.match(/@keyframes we-pill-morph \{[\s\S]*?\n {2}\}/) || [''])[0];
    assert.ok(kf, '缺 we-pill-morph 关键帧');
    const firstFrame = (kf.match(/0%\s*\{([^}]*)\}/) || ['', ''])[1];
    const lastFrame = (kf.match(/100%\s*\{([^}]*)\}/) || ['', ''])[1];
    assert.ok(/scale\(1, 1\)/.test(firstFrame) && /scale\(1, 1\)/.test(lastFrame),
      '关键帧首末帧不是 scale(1,1) —— 切换前后静止时形状会跳变');
    assert.ok(/scale\(1\.14, 0\.86\)/.test(kf), '中段没有"横向拉长、纵向压扁"的形变');

    // ④ 主题覆盖那条也要跟着搬（否则玻璃主题下底色还挂在父元素上、形变拉不动）。
    assert.ok(/\.we-qp \.we-tabs__pill-fill,[\s\S]{0,40}?\.we-picker \.we-tabs__pill-fill \{/.test(pmxCode),
      'prismux 的主题覆盖没有跟着搬到 .we-tabs__pill-fill');

    // ⑤ 减弱动态效果：指示器直接到位，去掉平移与形变。
    const reducedAt = setCode.indexOf('@media (prefers-reduced-motion: reduce)');
    assert.ok(reducedAt > 0, 'settings.js 缺 prefers-reduced-motion 分支');
    const reduced = setCode.slice(reducedAt, reducedAt + 400);
    assert.ok(/\.we-tabs__pill \{ transition: none; \}/.test(reduced)
      && /\.we-tabs__pill-fill \{ animation: none; \}/.test(reduced),
      'reduced-motion 下没有同时关掉平移与形变');

    // ⑥ 负对照：去掉 key（动画不重播）⇒ 判据必须判红。
    const noKey = pickerCode.replace(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/,
      'className: "we-tabs__pill-fill"');
    assert.notEqual(noKey, pickerCode, '装置自检：负对照①的变异必须真的落在源码上');
    assert.equal(/key: tabIdx,[\s\S]{0,80}?className: "we-tabs__pill-fill"/.test(noKey), false,
      'negative control①：去掉 key 后判据必须判红');
    // 负对照②：把底色搬回父元素（形变拉不动）⇒ 判据必须判红。
    const bgOnParent = pillRule.replace('will-change: transform;', 'will-change: transform;\n    background: red;');
    assert.notEqual(bgOnParent, pillRule, '装置自检：负对照②的变异必须真的落在源码上');
    assert.ok(/background:/.test(bgOnParent),
      'negative control②：底色搬回父元素时判据必须判红');
    // 负对照③：关键帧首末帧不重合 ⇒ 判据必须判红。
    const badKf = kf.replace('100% { transform: scale(1, 1); }', '100% { transform: scale(1.2, 1); }');
    assert.notEqual(badKf, kf, '装置自检：负对照③的变异必须真的落在源码上');
    assert.equal(/scale\(1, 1\)/.test((badKf.match(/100%\s*\{([^}]*)\}/) || ['', ''])[1]), false,
      'negative control③：末帧不回到 scale(1,1) 时判据必须判红');

    console.log('页签指示胶囊：移动中拉伸 / 到位收拢（3 处渲染点 / 关键帧首末帧重合 / reduced-motion）: ok');
  }
}

export function runSubMenuUnderlineChecks() {
  // ── 二级菜单选中态 = 底部下划线（2026-12-19 用户口径）─────────────────────────
  // 右侧边栏「外观与玻璃 / 壁纸」的二级分段（wePmxSubBar：主题配色 / 字体排版 / 玻璃圆角 /
  // Beta；壁纸库 / 创意工坊 / 壁纸属性）选中态从「胶囊高亮」改为「底部下划线」，与一级页签
  // （宿主 we-tabs__pill 胶囊滑块，见上面那段 3 处渲染点判据）区分。
  // 判据钉住：.we-pmx-subtab.is-active 必须带下划线（box-shadow inset 底部 2px 强调色）、
  // 不得再读 pill 背景/边框（胶囊形态残留）。
  {
    const pmxCss = readFileSync(new URL('../../src/styles/prismux.js', import.meta.url), 'utf8');
    const pmxCode = stripComments(pmxCss);
    const activeRule = (pmxCode.match(/\.we-pmx-subtab\.is-active \{[\s\S]*?\n {2}\}/) || [''])[0];
    assert.ok(activeRule, '缺 .we-pmx-subtab.is-active 选中态规则');
    // ① 选中态 = 底部 2px 下划线（inset box-shadow，不动盒子模型）。
    assert.ok(/box-shadow: inset 0 -2px 0 var\(--we-accent/.test(activeRule),
      '二级菜单选中态不是底部下划线（inset 0 -2px accent）');
    // ② 不再读 pill 背景/边框/阴影（胶囊残留）。
    assert.ok(!/var\(--we-pmx-pill-bg\)/.test(activeRule),
      '二级菜单选中态仍读 pill 背景（胶囊残留）');
    assert.ok(!/var\(--we-pmx-pill-border\)/.test(activeRule),
      '二级菜单选中态仍读 pill 边框（胶囊残留）');
    // ③ 负对照：改成读 pill-bg 的胶囊态 ⇒ 判据必须判红。
    const regressed = activeRule.replace('box-shadow: inset 0 -2px 0 var(--we-accent, #4f8cff);',
      'background: var(--we-pmx-pill-bg); box-shadow: var(--we-pmx-pill-shadow);');
    assert.notEqual(regressed, activeRule, '装置自检：负对照变异必须真的落在规则上');
    assert.ok(/var\(--we-pmx-pill-bg\)/.test(regressed),
      'negative control：改回 pill 背景时判据必须判红');
    console.log('二级菜单选中态 = 底部下划线（.we-pmx-subtab.is-active，远离胶囊 pill）: ok');
  }
}
