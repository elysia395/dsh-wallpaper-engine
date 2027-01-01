// Verify protected host floors and the explicitly transparent chat surfaces.
//
// Why this suite exists: the wallpaper may be dimmed/blended so it "does not
// dominate", but TEXT MUST STAY READABLE. IDEA's background-image feature has a
// single knob (image opacity) and still "just works" because the image always
// sits BEHIND the editor / tool-window surfaces, which keep a background of
// their own. This plugin lacked that structural property: every text-bearing
// surface was painted as `glass colour @ --we-glass-alpha`, and in dark mode
// that alpha is additionally multiplied by 0.4 — worst case 0.03 × 0.4 = 0.012,
// i.e. no frost at all. The floor is a THEME-BASE LAYER composited OVER the
// glass tint at a fixed weight:
//
//     color-mix(in srgb, <theme base> floor%, <glass tint @ its alpha> (1-floor)%)
//     effective alpha = floor + a·(1−floor) ≥ floor
//
// so neither 玻璃透明度 nor the dark-theme ×0.4/×0.33 factors can undercut it
// (they only scale the tint operand). Clamping the tint alpha itself with max()
// cannot work — in dark mode the tint is a WHITE glaze and can only LIGHTEN the
// surface (measured ceiling 1.79:1 at any alpha), so the theme-base layer is
// the only shape that reaches the WCAG 4.5:1 body-text target. Where a surface
// drives its own same-colour alpha (the editor/terminal content plate) the
// floor IS a literal max() clamp, which leaves the user's value above the floor
// byte-identical.
//
// Chat element overrides intentionally bypass shared-token floors at the user
// glass-alpha setting. F2c–F2g check those overrides and their single plate;
// the remaining floor checks still protect settings, popups, sidebars/editors.
// Assertions (all derived from the BUILT lib/client.js — nothing re-typed):
//   F1  the floor is an explicit named constant + CSS token pair, and the
//       stylesheet copy matches the JS constant (no drift).
//   F2  every text-bearing surface the plugin drives carries the floor in BOTH
//       themes: composer/bubble tokens, settings-window layers 1/2/3, sidebar
//       panels + native right panel, the plugin's own drawer, and
//       the update toast (max() form).
//   F3  the content-surface plate uses a literal max() clamp on its own alpha.
//   F4  the software-render fallback plate still clears the floor (the #95
//       fallback keeps working).
//   F5  DSH Desktop 的外壳画布底必须被清掉，且插件侧**不得**钉模式名
//       （模式名漂移免疫：漏清与"写回单一模式门控"两个方向都要红）
//   C1  full grid 玻璃透明度 {0,15,30,45,60} × theme {light,dark} × 壁纸透明度
//       {0,50,90}: the effective composer-surface alpha is ≥ the floor, with the
//       computed numbers printed.
//   C2  the floor is NOT reduced at 玻璃透明度 = 60 (its most transparent end).
//   C3  the floor is NOT affected by 壁纸透明度: the floor declarations never
//       read --we-wallpaper-opacity, the effective alpha is identical for
//       {0,50,90}, and that token still only drives .we-layer.
//   C4  above the floor the slider is NOT flattened: the alpha still changes
//       monotonically with 玻璃透明度 (the content plate's own max() clamp is
//       pinned structurally by F3).
//   C5  the dark-theme ×0.4 tint factor cannot undercut the floor (the veil
//       weight is independent of it) — proven against the extracted factor.
//   M1  the measurement has discriminating power: the UN-floored tint fails
//       4.5:1 in the worst case (the bug), the floored surface passes.
//   M2  helpers behave (positive + negative controls on the contrast maths).
//   C6  stylesheet integrity + the wallpaper layer can never cover the UI.
//   C0f the glass-fidelity tier (weClampSurfaceColor 3rd param): default is
//       byte-identical to the legacy 2-arg call, 0 passes the raw color
//       through, and the lerp toward the raw color is monotone + sandwiched —
//       the stylesheet composes the floor with --we-glass-fidelity (default 1).
//   F7  侧栏全透明（issue #137，sidebarFullClear）：放弃地板的**显式开关**链路
//       完整且默认关 —— DEFAULTS=false + bool kind、门控属性成对挂/摘、UI 行
//       过 weT、规则组逐条带壁纸门（无壁纸不生效）且把地板/色染/釉光归零。
//       这是地板的**反向判据**：它证明"绕过地板"只能经这一个显式开关发生。
//
// Usage: node test/verify-readability.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { styleSources, cssBodyOf } from './tools/src-scope.mjs';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : ''));
}

const SRC = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
// ADR-0016 第二刀起玻璃设置节的 UI 行（现 packages/glass/src/glass-panel.js）住玻璃子包产物 ⇒ 需要"UI 行
// 在不在 / 文案过不过 weT"这类**面板文本**判据的，读双工件拼接面（主包 + packages/glass）；
// 数值/配方判据仍以主包 SRC 为准（玻璃量写入仍在 src/effects.js，第三刀才随包走）。
const GLASS_BUNDLE_SRC = readFileSync(new URL('../packages/glass/lib/client.glass.js', import.meta.url), 'utf8');
const PANEL_SRC_ALL = SRC + GLASS_BUNDLE_SRC;
const GLASS_CSS_SRC = readFileSync(new URL('../packages/glass/src/glass-css.js', import.meta.url), 'utf8');

// ── source → values ─────────────────────────────────────────────────────────
function num(re, text = SRC) {
  const m = text.match(re);
  return m ? Number(m[1]) : NaN;
}

// 1) the named JS constants (single source of truth for both floor values)
const FLOOR_JS = {
  // ADR-0016 第四刀：常量随玻璃 CSS 走（packages/glass/src/glass-css.js）⇒ 从玻璃包源提取。
  light: num(/const READABILITY_FLOOR = ([\d.]+);/, GLASS_CSS_SRC),
  dark: num(/const READABILITY_FLOOR_DARK = ([\d.]+);/, GLASS_CSS_SRC),
};

// 2) the injected stylesheet: evaluate the CSS template literal with exactly
// those constants (so the string checked here IS the string the plugin injects).
// ⚠️ 锚点锚在行首且容忍缩进（产物把内联模块整段缩进过）：散文里出现同样的声明字面量会把锚点带偏。
// （刀3）：样式表拆成 8 个域模板 + 组装点 ⇒ 取文改走 cssBodyOf（按声明顺序拼回一份
// CSS 体，与旧单模板取文逐字节相同）；取不到任何模板会抛错，不再静默返回空串让判据恒真。
const CSS_BODY = cssBodyOf(SRC + readFileSync(new URL('../packages/glass/lib/client.glass.js', import.meta.url), 'utf8'));
let CSS = '';
let cssError = null;
try {
  CSS = new Function('READABILITY_FLOOR', 'READABILITY_FLOOR_DARK',
    'return `' + CSS_BODY + '`;')(FLOOR_JS.light, FLOOR_JS.dark);
} catch (err) { cssError = err && err.message; }

// 3) the glass-alpha mapping, derived from the source (never re-typed here)
// ADR-0016 第三刀：glassAlpha 曲线随玻璃层出户 ⇒ 从双工件拼接面提取（主包 + 玻璃包产物）。
const GMAP = PANEL_SRC_ALL.match(/const glassAlpha = Math\.max\(([\d.]+), ([\d.]+) - \(selection\.glassAlpha \/ ([\d.]+)\) \* ([\d.]+)\);/);
const glassAlpha = GMAP
  ? (pct) => Math.max(Number(GMAP[1]), Number(GMAP[2]) - (pct / Number(GMAP[3])) * Number(GMAP[4]))
  : null;

// ── flat-rule lookup on the injected stylesheet ─────────────────────────────
/** Every flat rule whose body declares `prop` (brace-depth matched). */
function rulesWithProp(prop) {
  const out = [];
  const needle = prop + ':';
  let from = 0;
  for (;;) {
    const at = CSS.indexOf(needle, from);
    if (at < 0) break;
    from = at + needle.length;
    const open = CSS.lastIndexOf('{', at);
    if (open < 0) continue;
    const prevClose = CSS.lastIndexOf('}', open);
    const header = CSS.slice(prevClose + 1, open).trim();
    let depth = 0, close = -1;
    for (let i = open; i < CSS.length; i++) {
      if (CSS[i] === '{') depth++;
      else if (CSS[i] === '}') { depth--; if (depth === 0) { close = i; break; } }
    }
    if (close < 0) continue;
    out.push({ header, body: CSS.slice(open + 1, close) });
  }
  return out;
}

function declValue(body, prop) {
  const m = body.match(new RegExp('(?:^|[\\s;])' + prop + ':\\s*([^;]+);'));
  return m ? m[1].trim() : null;
}

/** The rule declaring `prop` whose header contains `selector`, if any. */
function ruleFor(prop, selector) {
  return rulesWithProp(prop).find((r) => r.header.includes(selector)) || null;
}

/** Does this declaration open with the floor veil (theme base at floor weight)? */
function hasVeil(value, label) {
  if (value === null) return { ok: false, why: label + ': declaration missing' };
  // 对话栏解耦后，气泡 / 输入卡片 / 对话内 markdown 家族消费 --we-chat-readability-*
  //（独立保真度旋钮 chatGlassFidelity），其余面仍消费全局对 —— 两种形态都算「带下限」。
  const ok = /^color-mix\(in srgb,\s*var\(--we-(?:chat-)?readability-base\)\s+calc\(var\(--we-(?:chat-)?readability-floor\) \* 100%\),/.test(value)
    && /calc\(\(1 - var\(--we-(?:chat-)?readability-floor\)\) \* 100%\)/.test(value);
  return { ok, why: label + ': ' + JSON.stringify(value.slice(0, 120)) };
}

// ── colour maths (WCAG 2.x) ─────────────────────────────────────────────────
const hex2rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const s2l = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]) => 0.2126 * s2l(r) + 0.7152 * s2l(g) + 0.0722 * s2l(b);
const contrast = (a, b) => {
  const la = lum(a), lb = lum(b), hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (fg, fa, bg) => fg.map((c, i) => c * fa + bg[i] * (1 - fa));
/** theme-base veil at `F` composited OVER a tint of colour `frost` at alpha `w`. */
const veil = (frost, w, base, F) => {
  const alpha = F + w * (1 - F);
  const premult = frost.map((c, i) => base[i] * F + c * w * (1 - F));
  return { alpha, color: premult.map((c) => c / alpha) };
};

const GRID_GLASS = [0, 15, 30, 45, 60];
const GRID_WP = [0, 50, 90];
const TEXT = { light: [0, 0, 0], dark: [255, 255, 255] };
// worst-case backdrop: the darkest / brightest plausible wallpaper pixel (the
// wallpaper is fully opaque there, i.e. 壁纸透明度 = 0).
const WORST_PIXEL = { light: [0, 0, 0], dark: [255, 255, 255] };
// page base the wallpaper blends toward (README: light → white, dark → black)
const PAGE_BASE = { light: [255, 255, 255], dark: [0, 0, 0] };

function main() {
  // ── F1: explicit named floor, JS constant ↔ CSS token, no drift ───────────
  check('F1a the floor is an explicit named pair of JS constants',
    FLOOR_JS.light > 0 && FLOOR_JS.light < 1 && FLOOR_JS.dark > 0 && FLOOR_JS.dark < 1,
    'READABILITY_FLOOR=' + FLOOR_JS.light + ' READABILITY_FLOOR_DARK=' + FLOOR_JS.dark);

  check('F1b the injected stylesheet was extracted + evaluated (no interpolation surprise)',
    CSS.length > 50000 && cssError === null,
    'css chars=' + CSS.length + ' · template error=' + JSON.stringify(cssError));

  // 玻璃保真度（glassFidelity）落地后 floor 是组合声明：常量进 --we-readability-floor-base，
  // --we-readability-floor = base × var(--we-glass-fidelity, 1)。缺省回退 1 ⇒ 默认行为
  // 与旧逐位声明完全一致；F1d 仍然锚定**常量**本体（无漂移判据不变）。
  const FLOOR_COMPOSED = '--we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1));';
  const lightVars = CSS.match(/body \{\s*--we-readability-floor-base:\s*([\d.]+);\s*--we-readability-floor:\s*calc\(var\(--we-readability-floor-base\) \* var\(--we-glass-fidelity, 1\)\);\s*--we-readability-base:\s*var\(--we-surface-tint-light, (#[0-9a-fA-F]{6})\);/);
  const darkVars = CSS.match(/body\[data-ds-dark-theme\] \{\s*--we-readability-floor-base:\s*([\d.]+);\s*--we-readability-floor:\s*calc\(var\(--we-readability-floor-base\) \* var\(--we-glass-fidelity, 1\)\);\s*--we-readability-base:\s*var\(--we-surface-tint-dark, (#[0-9a-fA-F]{6})\);/);
  check('F1c --we-readability-floor(-base) / --we-readability-base are declared for both themes (base = 染色地板 tint)',
    lightVars !== null && darkVars !== null,
    'light=' + JSON.stringify(lightVars && [Number(lightVars[1]), lightVars[2]])
      + ' dark=' + JSON.stringify(darkVars && [Number(darkVars[1]), darkVars[2]]));
  check('F1d the stylesheet floor EQUALS the JS constant (no drift)',
    lightVars !== null && darkVars !== null
      && Number(lightVars[1]) === FLOOR_JS.light && Number(darkVars[1]) === FLOOR_JS.dark,
    'css=' + JSON.stringify(lightVars && Number(lightVars[1])) + '/' + JSON.stringify(darkVars && Number(darkVars[1]))
      + ' js=' + FLOOR_JS.light + '/' + FLOOR_JS.dark);
  // #405：左栏「玻璃透明度」80–100% 段要在**本面**放开地板，于是左栏浅 / 深两条规则把
  // --we-glass-fidelity 换成"全局保真度 × 系数"后，照标准形态重算一次地板。
  // 组合式因此有四种**归属**（body 两个主题块 + 左栏两条），归属照样卡死：第五处仍判红。
  const FLOOR_VALUE = FLOOR_COMPOSED.replace('--we-readability-floor: ', '').replace(/;$/, '');
  const composedRules = rulesWithProp('--we-readability-floor')
    .filter((r) => declValue(r.body, '--we-readability-floor') === FLOOR_VALUE);
  const cleanHeader = (h) => h.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const globalComposed = composedRules.filter((r) => /^body(\[data-ds-dark-theme\])?$/.test(cleanHeader(r.header)));
  const surfaceComposed = composedRules.filter((r) => cleanHeader(r.header).includes('data-we-left-sidebar'));
  check('F1e both theme blocks compose the floor with --we-glass-fidelity (default 1 = 逐位现状); #405 adds the two left-sidebar recomputations',
    globalComposed.length === 2 && surfaceComposed.length === 2 && composedRules.length === 4,
    'composed=' + composedRules.length + ' (global=' + globalComposed.length + ' · left-sidebar=' + surfaceComposed.length + ')');
  // F1f: 对话栏专属对（chatGlassFidelity 解耦）——组合形态与全局逐字同构，只换变量名。
  const CHAT_COMPOSED = '--we-chat-readability-floor: calc(var(--we-readability-floor-base) * var(--we-chat-glass-fidelity, 1));';
  check('F1f both theme blocks declare the chat-scoped floor/base pair (composed with --we-chat-glass-fidelity, default 1)',
    CSS.split(CHAT_COMPOSED).length === 3
      && (CSS.match(/--we-chat-readability-base: var\(--we-chat-surface-tint-light, #ffffff\);/g) || []).length === 1
      && (CSS.match(/--we-chat-readability-base: var\(--we-chat-surface-tint-dark, #0d1524\);/g) || []).length === 1,
    'chat floor declarations=' + (CSS.split(CHAT_COMPOSED).length - 1) + ' (expect 2)');
  // F2c: 对话栏对的作用域钉子 —— 只准被气泡 / 输入卡片的 4 条声明消费（浅深 × 2 token）。
  // 正文里的 markdown 内容面（代码块 / 行内代码 / 引用等）跟**全局**对（用户口径：
  // 代码块不和输入框一起，与侧边栏同尺）—— chat 变量每多一处消费都会在这里现形。
  const chatBaseUses = (CSS.match(/var\(--we-chat-readability-base\)/g) || []).length;
  const markdownGlobal = ['markdown-code-block', 'markdown-inline-code', 'markdown-citation'].every((t) => {
    const rule = ruleFor('--dsw-alias-' + t, 'body[data-we-glass-page]');
    const v = rule ? declValue(rule.body, '--dsw-alias-' + t) : '';
    return /var\(--we-readability-base\)/.test(v) && !/var\(--we-chat-/.test(v);
  });
  check('F2c the chat-scoped pair is consumed ONLY by bubble/input tokens (light+dark = 4 uses); the markdown content family stays on the global pair',
    chatBaseUses === 4 && markdownGlobal,
    'chat base uses=' + chatBaseUses + ' (expect 4) · markdown family on global pair=' + markdownGlobal);

  // ── C0: the tint clamp (染色地板) ships as a pure function and holds its grid ──
  // 钳制实现必须随 bundle 交付且可独立复算 —— 抽出来对三个极端输入各跑一遍。
  // 内联产物用 tab 缩进 ⇒ 不能用 `\n}` 找函数尾，用**花括号计数**切出整个函数。
  const clampStart = SRC.indexOf('function weClampSurfaceColor(');
  let clampSrc = null;
  if (clampStart >= 0) {
    let depth = 0;
    for (let i = clampStart; i < SRC.length; i++) {
      const ch = SRC[i];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { clampSrc = SRC.slice(clampStart, i + 1); break; } }
    }
  }
  const weClampSurfaceColor = clampSrc
    ? new Function('return (' + clampSrc + ')')()
    : null;
  const CLAMP_COLORS = ['#000000', '#7f7f7f', '#ffffff'];
  const tintOf = {};
  let clampUsable = weClampSurfaceColor !== null;
  if (weClampSurfaceColor) {
    try {
      for (const theme of ['light', 'dark']) {
        for (const gc of CLAMP_COLORS) {
          const out = weClampSurfaceColor(gc, theme);
          if (!/^#[0-9a-fA-F]{6}$/.test(out)) { clampUsable = false; break; }
          tintOf[theme + ' ' + gc] = hex2rgb(out);
        }
      }
    } catch { clampUsable = false; }
  }
  check('C0 the surface-tint clamp function ships in the bundle and clamps #000/#7f7f7f/#ffffff per theme',
    clampUsable,
    'extracted=' + (clampSrc !== null) + ' · tints=' + JSON.stringify(tintOf));

  // ── C0f: 玻璃保真度分档（weClampSurfaceColor 第三参 fidelity，0–1）────────────
  // 语义 = 两段式：先用满档地板跑完整红线的钳制（现状），再把结果向用户原色线性
  // 回退。判据四条：缺省/1 = 与旧口径逐位一致（C 网格与现有玻璃判据因此不受扰动）；
  // 0 = 原色直出；到原色的通道距离随 f **单调**下降（线性回退 ⇒ 无「中间档反而更
  // 极端」的悬崖）；f=0.5 每通道**夹逼**在原色与完整钳制色之间（不塌端点纯色）。
  let fidelityUsable = weClampSurfaceColor !== null;
  let fidelityDetail = '';
  if (weClampSurfaceColor) {
    try {
      const probe = '#00ccff';
      const raw = hex2rgb(probe);
      const dist = (hexOut) => hex2rgb(hexOut).reduce((s, v, i) => s + Math.abs(v - raw[i]), 0);
      const defaultIsFull = ['light', 'dark'].every((t) => weClampSurfaceColor(probe, t) === weClampSurfaceColor(probe, t, 1));
      const zeroPassesThrough = ['light', 'dark'].every((t) => weClampSurfaceColor(probe, t, 0) === probe);
      const dists = [0, 0.25, 0.5, 0.75, 1].map((f) => dist(weClampSurfaceColor(probe, 'dark', f)));
      const monotone = dists.every((d, i) => i === 0 || d >= dists[i - 1]);
      const fullL = hex2rgb(weClampSurfaceColor(probe, 'light', 1));
      const midL = hex2rgb(weClampSurfaceColor(probe, 'light', 0.5));
      const sandwiched = midL.every((v, i) => v >= Math.min(fullL[i], raw[i]) && v <= Math.max(fullL[i], raw[i]));
      fidelityUsable = defaultIsFull && zeroPassesThrough && monotone && sandwiched;
      fidelityDetail = 'default==f1:' + defaultIsFull + ' · f0原色直出:' + zeroPassesThrough
        + ' · 单调回退:' + monotone + ' (dark dists=' + dists.join('/') + ')'
        + ' · f0.5夹逼:' + sandwiched;
    } catch (e) { fidelityUsable = false; fidelityDetail = String(e && e.message); }
  }
  check('C0f the fidelity tier: default byte-identical, 0 passes the raw color, the lerp toward raw is monotone and sandwiched',
    fidelityUsable, fidelityDetail);

  // ── C0b: accent 墨色（issue #127）——纯函数随 bundle 交付，且逐色过对比度闸 ─────
  // 宿主 primary 控件的契约是「填充 × label-primary-foreground 反色墨」成对翻转；
  // 填充被重映射成任意亮度的用户配色后，墨必须按 accent 亮度重选（否则浅色配色 ×
  // 浅色主题墨 ≈ 1.5:1 = 报告里的「文字与背景同色」）。判据：抽函数 + 三个已知色 +
  // 对比度下限（黄底深墨 ≥ 7:1 / 蓝底白字 ≥ 3:1）。
  const inkStart = SRC.indexOf('function weAccentInk(');
  let inkSrc = null;
  if (inkStart >= 0) {
    let depth = 0;
    for (let i = inkStart; i < SRC.length; i++) {
      const ch = SRC[i];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { inkSrc = SRC.slice(inkStart, i + 1); break; } }
    }
  }
  const weAccentInk = inkSrc ? new Function('return (' + inkSrc + ')')() : null;
  let inkUsable = weAccentInk !== null;
  let inkDetail = '';
  if (weAccentInk) {
    try {
      const yellow = weAccentInk('#FFCF4D');
      const blue = weAccentInk('#4f8cff');
      const white = weAccentInk('#ffffff');
      const black = weAccentInk('#000000');
      const cYellow = contrast(hex2rgb('#FFCF4D'), hex2rgb(yellow));
      const cBlue = contrast(hex2rgb('#4f8cff'), hex2rgb(blue));
      inkUsable = yellow === '#0f1115' && blue === '#ffffff' && white === '#0f1115' && black === '#ffffff'
        && cYellow >= 7 && cBlue >= 3;
      inkDetail = 'yellow→' + yellow + '(' + cYellow.toFixed(1) + ':1) blue→' + blue + '(' + cBlue.toFixed(1) + ':1)';
    } catch (e) { inkUsable = false; inkDetail = String(e && e.message); }
  }
  check('C0b the accent-ink function ships and picks a contrast-safe foreground per accent luminance (#127)',
    inkUsable, 'extracted=' + (inkSrc !== null) + ' ' + inkDetail);

  // ── C0c: #334 深色孪生块的「保留比例」（亮 accent 不再被一律掺白洗淡）────────
  // #239 的现场修法是"深色块一律掺白 45%"；对暗 accent 有效，却把亮 accent（#F1717F，
  // 相对亮度 0.320）洗成 ≈#F7B1B9。#334 要求按相对亮度分流：亮于 0.3 ⇒ 100%（原色直出），
  // 否则 55%（= 掺白 45% 的逐位现状）；shimmer 单独一档（亮 82% / 暗 70%）。
  // 判据直接钉这几个数：默认 accent #4f8cff(0.256) 与 #239 现场 #2050a0/#242424 必须
  // 仍落 55%（可读性保证不回退），#F1717F/#7aaaff 必须 100%（饱和度不回退）。
  const fnSrcOf = (name) => {
    const at = SRC.indexOf('function ' + name + '(');
    if (at < 0) return null;
    let depth = 0;
    for (let i = at; i < SRC.length; i++) {
      const ch = SRC[i];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) return SRC.slice(at, i + 1); }
    }
    return null;
  };
  const keepSrc = fnSrcOf('weUiDarkKeep');
  const shimmerSrc = fnSrcOf('weUiDarkShimmerKeep');
  let keepFx = null;
  let keepDetail = '';
  let keepUsable = false;
  if (keepSrc && shimmerSrc) {
    try {
      keepFx = new Function(keepSrc + '\n' + shimmerSrc + '\nreturn { weUiDarkKeep, weUiDarkShimmerKeep };')();
      const bright = keepFx.weUiDarkKeep('#F1717F');
      const hostDark = keepFx.weUiDarkKeep('#7aaaff');
      const defaultAccent = keepFx.weUiDarkKeep('#4f8cff');
      const darkAccent = keepFx.weUiDarkKeep('#2050a0');
      const blackAccent = keepFx.weUiDarkKeep('#242424');
      const invalid = keepFx.weUiDarkKeep('not-a-color');
      const shimmerBright = keepFx.weUiDarkShimmerKeep('#F1717F');
      const shimmerDark = keepFx.weUiDarkShimmerKeep('#4f8cff');
      keepUsable = bright === '100%' && hostDark === '100%' && defaultAccent === '55%'
        && darkAccent === '55%' && blackAccent === '55%' && invalid === '55%'
        && shimmerBright === '82%' && shimmerDark === '70%';
      keepDetail = 'bright=' + bright + ' hostDark=' + hostDark + ' default=' + defaultAccent
        + ' dark=' + darkAccent + ' black=' + blackAccent
        + ' shimmer=' + shimmerBright + '/' + shimmerDark;
    } catch (e) { keepUsable = false; keepDetail = String(e && e.message); }
  }
  check('C0c the dark-twin keep-ratio function ships: bright accents keep 100%, dark accents keep 55% (#334)',
    keepUsable, 'extracted=' + Boolean(keepFx) + ' ' + keepDetail);

  const FLOOR = {
    light: lightVars ? Number(lightVars[1]) : NaN,
    dark: darkVars ? Number(darkVars[1]) : NaN,
  };

  // ── F2: every text-bearing surface carries the floor, both themes ─────────
  const surfaceSpecs = [
    ['composer card token (light)', '--dsw-specific-input-major', 'body[data-we-glass-page]'],
    ['message bubble token (light)', '--dsw-specific-bubble', 'body[data-we-glass-page]'],
    ['composer card token (dark)', '--dsw-specific-input-major', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['message bubble token (dark)', '--dsw-specific-bubble', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['settings window layer 1 (light)', '--dsw-alias-bg-layer-1', 'body[data-we-glass-window]'],
    ['settings window layer 2 (light)', '--dsw-alias-bg-layer-2', 'body[data-we-glass-window]'],
    ['settings window layer 3 (light)', '--dsw-alias-bg-layer-3', 'body[data-we-glass-window]'],
    ['settings window layer 1 (dark)', '--dsw-alias-bg-layer-1', 'body[data-ds-dark-theme][data-we-glass-window]'],
    ['settings window layer 2 (dark)', '--dsw-alias-bg-layer-2', 'body[data-ds-dark-theme][data-we-glass-window]'],
    ['settings window layer 3 (dark)', '--dsw-alias-bg-layer-3', 'body[data-ds-dark-theme][data-we-glass-window]'],
    // #80：壁纸激活时**整窗**的表面令牌也要过下限。它们原本保持宿主实色（因此谈不上
    // 玻璃、也谈不上"玻璃下的可读性"）；一旦按 #80 在 body[data-we-glass-page] 上映射成
    // 玻璃配方，它们立刻变成文字面（宿主对话框 / 面板 / 抬高按钮都读这些令牌），
    // 于是必须与设置窗口那三档同一条下限 —— 否则这次修复会把文字直接放到壁纸上。
    ['app surface layer 1 (light)', '--dsw-alias-bg-layer-1', 'body[data-we-glass-page]'],
    ['app surface layer 2 (light)', '--dsw-alias-bg-layer-2', 'body[data-we-glass-page]'],
    ['app surface layer 3 (light)', '--dsw-alias-bg-layer-3', 'body[data-we-glass-page]'],
    ['app raised button face (light)', '--dsw-alias-button-elevated-fill', 'body[data-we-glass-page]'],
    ['app surface layer 1 (dark)', '--dsw-alias-bg-layer-1', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['app surface layer 2 (dark)', '--dsw-alias-bg-layer-2', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['app surface layer 3 (dark)', '--dsw-alias-bg-layer-3', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['app raised button face (dark)', '--dsw-alias-button-elevated-fill', 'body[data-ds-dark-theme][data-we-glass-page]'],
    // markdown 代码块 / 行内代码（用户口径："代码块和重点文字背景也要和对话框一样玻璃化"）：
    // 它们以前保持宿主实色、因此不在表内；一旦按玻璃配方映射就成了文字面（shiki 前景色
    // 压在它上面）⇒ 必须与气泡 / 面板同一条下限，明暗两套都要。
    ['code block token (light)', '--dsw-alias-markdown-code-block', 'body[data-we-glass-page]'],
    ['code block banner token (light)', '--dsw-alias-markdown-code-block-banner', 'body[data-we-glass-page]'],
    ['inline code token (light)', '--dsw-alias-markdown-inline-code', 'body[data-we-glass-page]'],
    ['markdown tag token (light)', '--dsw-alias-markdown-tag', 'body[data-we-glass-page]'],
    ['code segment token (light)', '--dsw-alias-markdown-code-segment-unselected', 'body[data-we-glass-page]'],
    ['selected code segment token (light)', '--dsw-alias-markdown-code-segment-selected', 'body[data-we-glass-page]'],
    ['code block token (dark)', '--dsw-alias-markdown-code-block', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['code block banner token (dark)', '--dsw-alias-markdown-code-block-banner', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['inline code token (dark)', '--dsw-alias-markdown-inline-code', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['markdown tag token (dark)', '--dsw-alias-markdown-tag', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['code segment token (dark)', '--dsw-alias-markdown-code-segment-unselected', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['selected code segment token (dark)', '--dsw-alias-markdown-code-segment-selected', 'body[data-ds-dark-theme][data-we-glass-page]'],
    ['declared base', 'background-color', 'body[data-we-glass-page] [data-we-surface-runtime="declared"]::before'],
    ['native right panel (light)', 'background-color', 'body[data-we-sidebar-glass] [data-sidebar-right-panel]'],
    ['native right panel (dark)', 'background-color', 'body[data-ds-dark-theme][data-we-sidebar-glass] [data-sidebar-right-panel]'],
    // 左侧栏液态玻璃（leftSidebarGlass，默认关）：那一列同样是文字面（会话列表 / 工作区），
    // 一旦接管成玻璃就必须过同一条下限 —— 而且它是**唯一**能直接看到壁纸的大块区域，
    // 少了这条声明就是"整列文字直接压在花壁纸上"。
    ['native left column (light)', 'background-color', 'body[data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"])'],
    ['native left column (dark)', 'background-color', 'body[data-ds-dark-theme][data-we-glass-page][data-we-left-sidebar] div:where([data-we-surface-runtime="left-sidebar"]):has(> [data-slot="sidebar"])'],
    ['plugin repo drawer', 'background-color', '.we-repo-panel--open'],
  ];
  const veilMisses = [];
  for (const [label, prop, selector] of surfaceSpecs) {
    const rule = ruleFor(prop, selector);
    const value = rule ? declValue(rule.body, prop) : null;
    const verdict = hasVeil(value, label);
    if (!verdict.ok) veilMisses.push(verdict.why);
  }
  check('F2a every text-bearing surface token carries the readability floor (veil form)',
    veilMisses.length === 0,
    surfaceSpecs.length + ' surface(s) checked · missing/broken=' + veilMisses.length
      + (veilMisses.length ? ' · ' + JSON.stringify(veilMisses) : ''));

  // The user's chat surfaces must transmit wallpaper at the slider alpha.
  // Keep protected host-token floor checks above; test the actual overrides
  // rather than calling an 88% code canvas "transparent glass".
  {
    const clean = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const all = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((m) => ({ header: m[1].trim(), body: m[2] }));
    const normal = all.filter((r) => !r.header.includes('data-we-glass-fallback')
      && !r.header.includes('@supports'));
    const fill = (value) => /rgba\(var\(--we-surface-tint-rgb-(?:light|dark),/.test(value || '')
      && /var\(--we-glass-alpha,/.test(value || '')
      && !/readability-floor|max\(/.test(value || '');
    const fills = normal.filter((r) => r.header === 'body[data-we-glass-page]'
      || r.header === 'body[data-ds-dark-theme][data-we-glass-page]')
      .map((r) => declValue(r.body, '--we-chat-glass-fill')).filter(Boolean);
    check('F2c chat fill uses the slider directly in both themes, no opacity floor',
      fills.length === 2 && fills.every(fill));
    check('negative control: the rejected 88% canvas fails the transparency contract',
      fills.length === 2 && !fill(fills[0].replace(/var\(--we-glass-alpha, [^)]+\)/, '0.88')));
    //  用户口径：输入框退出思考玻璃作用域 ⇒ fill 接管的名单只剩
    // 气泡与两类代码围栏；输入卡在挂门规则里出现一次就算红（双向判据）。
    const roots = ['[class*="_bubble_"]',
      '[data-chat-flow] .md-code-block', '[data-we-vcp-code]'];
    check('F2d bubble and message fences retain their slider fill; composer stays outside the thinking-glass scope',
      roots.every((anchor) => normal.some((r) => r.header.includes(anchor)
        && /background(?:-color)?: var\(--we-chat-glass-fill\)/.test(r.body)))
      && !normal.some((r) => r.header.includes('data-we-thinking-glass')
        && r.header.includes('[data-composer-card]')));
    // #161：宿主 Tooltip（dsh-client-ui-primitives）也编译成 *_bubble —— 但它是独立
    // 浮层：底色读 --dsw-alias-tooltip-bg（浅色 #2c2c2e 实色）、文字固定 bluish-00
    // （近白），位置不由 [data-chat-flow] 约束。气泡的 fill/霜釉盖上去就是白字压浅底。
    // 判据取宿主写在气泡元素上的 role="tooltip"（全 asar 唯一一处），它同时免疫类名
    // 哈希漂移与浮层 DOM 位置 ⇒ 每一条 _bubble 规则要么 chat-flow 作用域、要么带豁免。
    // 数下界 4 = 现有四条（fill / 霜釉 / 气泡内代码块清底 / fallback 摘霜），少一条即红。
    // ⚠️ 第二颗雷（0.2.2-rc.1 的 QuestionReplyView，即「AI 提问框」）：宿主给气泡又包了一层
    //    无 border-radius 的 `Xxx_bubbleWidth` wrapper，裸 `_bubble` 会把它一起刷成方形玻璃，
    //    气泡圆角外露出四个方角。⇒ 族锚点用哈希形态 `_bubble_`（宿主 CSS Module 形如
    //    `_bubble_<hash>_<n>`，camelCase 的 `*_bubbleWidth` 不含它），F2dN2 钉住这条。
    const bubbleRules = all.filter((r) => r.header.includes('[class*="_bubble_"]')
      && !r.header.includes('@supports'));
    // ⚠️ §11 A1-4：这里原先允许"头里有 [data-chat-flow] 就放行"，于是把
    //    `… [data-chat-flow] [class*="_bubble_"]:not([role="tooltip"]) .md-code-block`（当前
    //    `src/styles/shell.js` 里那一条）的 `:not(...)` 摘掉仍全绿。作用域与豁免是**两件事**：
    //    `[data-chat-flow]` 只说"在对话流里"，不说"不是宿主 Tooltip 那个 _bubble"。
    //    今天四条 `_bubble` 规则（三条在 `src/styles/shell.js`、一条在 `src/styles/ext.js`）都同时有两者
    //    ⇒ 收紧成"每条都必须带 role 豁免"：语义不放松，判据才有牙。
    const bubbleExempt = (r) => (r.header || '').includes(':not([role="tooltip"])');
    check('F2dN every [class*="_bubble_"] rule excludes the host Tooltip (role="tooltip")',
      bubbleRules.length >= 4
      && bubbleRules.every(bubbleExempt),
      bubbleRules.filter((r) => !bubbleExempt(r)).map((r) => r.header).join(' | ')
        || bubbleRules.length + ' 条 _bubble 规则全部带 role 豁免');
    check('negative control: chat-flow 作用域不能代替 role="tooltip" 豁免（A1-4）',
      bubbleExempt({ header: 'body[data-we-glass-page] [data-chat-flow] [class*="_bubble_"] .md-code-block' }) === false
        && bubbleExempt({ header: 'body[data-we-glass-page] [class*="_bubble_"]:not([role="tooltip"]) .md-code-block' }) === true);
    // ⚠️ 0.2.2-rc.1：裸 `_bubble` 还会命中无圆角的同族 wrapper（`Xxx_bubbleWidth`）——它把
    //    气泡包了一层、与气泡同盒，被刷上方形的釉/霜/阴影后，圆角外侧就露出四个方角。
    //    族锚点必须是宿主 CSS Module 的哈希形态 `_bubble_<hash>_<n>`。
    const bareBubble = all.filter((r) => r.header.includes('[class*="_bubble"]')
      && !r.header.includes('@supports'));
    check('F2dN2 bubble anchors use the hashed form _bubble_ (bare _bubble also matches unrounded wrappers)',
      bareBubble.length === 0 && bubbleRules.length >= 4,
      bareBubble.map((r) => r.header).join(' | ')
        || bubbleRules.length + ' 条使用 _bubble_ 形态（裸 _bubble 会误伤 bubbleWidth wrapper）');
    check('negative control: a *_bubbleWidth wrapper is only matched by the bare anchor',
      'BfLV8a_bubbleWidth'.includes('_bubble') && !'BfLV8a_bubbleWidth'.includes('_bubble_')
        && '_bubble_1sgyj_1'.includes('_bubble_'));
    // #641：新宿主编译类为 <hash>_bubble（如 ve6bba_bubble / _0b_jRq_bubble，无尾随下划线），
    // 单靠 [class*="_bubble_"] 会整条漏掉；每条气泡规则必须并列带稳定属性锚点 [data-message-bubble]
    // 与旧哈希锚点（前者修新宿主，后者保 0.1/0.2 旧宿主），两条各自带 Tooltip 豁免。
    const dualAnchorOk = (r) => {
      const h = (r && r.header) || '';
      return h.includes('[data-message-bubble]:not([role="tooltip"])')
        && h.includes('[class*="_bubble_"]:not([role="tooltip"])');
    };
    check('F2dN3 每条气泡规则都并列带 [data-message-bubble]（修新宿主）与 [class*="_bubble_"]（兼容旧宿主）锚点及 role 豁免',
      bubbleRules.length >= 4 && bubbleRules.every(dualAnchorOk),
      bubbleRules.filter((r) => !dualAnchorOk(r)).map((r) => r.header).join(' | ')
        || bubbleRules.length + ' 条气泡规则均含双锚点 + role 豁免');
    check('negative control: F2dN3 缺新锚点或缺旧锚点的规则都会被同一判据判红',
      dualAnchorOk({ header: 'body[data-we-glass-page] [data-message-bubble]:not([role="tooltip"])' }) === false
        && dualAnchorOk({ header: 'body[data-we-glass-page] [class*="_bubble_"]:not([role="tooltip"])' }) === false
        && dualAnchorOk({ header: 'body[data-we-glass-page] [data-message-bubble], [class*="_bubble_"]:not([role="tooltip"])' }) === false);
    // DSH 0.4.1-alpha.2：fit 气泡把可见表面移到内层 _lines，外层 [data-message-bubble] 保留
    // 整列布局宽度并用 overflow:clip 裁掉 translateX 位移。若外层继续刷玻璃底色/釉/霜，
    // 整列都会染色而文字已右移，正是宽度错位的来源。
    const fittedSurface = (r) => r.header.includes('[data-message-bubble][class*="_fitted"] > [class*="_lines"]');
    const fittedPaint = normal.filter(fittedSurface);
    const outerExcludesFitted = (r) => r.header.includes('[data-message-bubble]:not([role="tooltip"]):not([class*="_fitted"])');
    const outerPaint = normal.filter((r) => r.header.includes('[data-message-bubble]') && !fittedSurface(r)
      && (/background-color: var\(--we-chat-glass-fill\) !important/.test(r.body)
        || /background-image: linear-gradient\(180deg, rgba\(255, 255, 255, 0\.16\)/.test(r.body)));
    check('F2dB1 alpha.2 fit 气泡的玻璃底色、釉与霜全部挂在内层 _lines',
      fittedPaint.some((r) => /background-color: var\(--we-chat-glass-fill\) !important/.test(r.body))
      && fittedPaint.some((r) => /background-image: linear-gradient/.test(r.body) && /backdrop-filter: blur\(/.test(r.body)),
      fittedPaint.map((r) => r.header.slice(0, 160)).join(' | ') || '未找到 fit 内层规则');
    check('F2dB2 alpha.2 fit 气泡的外层 data 分支全部排除 _fitted，避免整列被画成玻璃',
      outerPaint.length >= 2 && outerPaint.every(outerExcludesFitted),
      outerPaint.filter((r) => !outerExcludesFitted(r)).map((r) => r.header.slice(0, 160)).join(' | ')
        || outerPaint.length + ' 条外层玻璃规则都排除 _fitted');
    check('negative control: 外层 data 分支缺 :not([class*="_fitted"]) 时 F2dB2 判据判红',
      !outerExcludesFitted({ header: 'body[data-we-glass-page] [data-message-bubble]:not([role="tooltip"])' })
      && outerExcludesFitted({ header: 'body[data-we-glass-page] [data-message-bubble]:not([role="tooltip"]):not([class*="_fitted"])' }));
    // 旧哈希 `_bubble_` 分支与 data 分支同办：fit 气泡外层同样要排除，避免宿主类名回到旧哈希形态时
    // 整列再次被刷成玻璃（旧宿主没有 _fitted 结构，该条件恒成立 ⇒ 这一支对旧宿主行为不变）。
    const legacyRootBranches = (r) => String(r.header || '').split(',')
      .map((s) => s.trim())
      .filter((s) => s.includes('[class*="_bubble_"]')
        && /\[class\*="_bubble_"\](?::not\(\[[^\]]*\]\))*\s*$/.test(s));
    const legacyRootRules = all.filter((r) => !r.header.includes('@supports') && legacyRootBranches(r).length > 0);
    const legacyRootExcludesFitted = (r) => legacyRootBranches(r).length > 0
      && legacyRootBranches(r).every((s) => s.includes(':not([class*="_fitted"])'));
    check('F2dB3 alpha.2 fit 气泡的旧哈希 _bubble_ 分支同样排除 _fitted（与新锚点分支一致）',
      legacyRootRules.length >= 3 && legacyRootRules.every(legacyRootExcludesFitted),
      legacyRootRules.filter((r) => !legacyRootExcludesFitted(r)).map((r) => r.header.slice(0, 160)).join(' | ')
        || legacyRootRules.length + ' 条旧哈希气泡根规则都排除 _fitted');
    check('negative control: 旧哈希分支缺 :not([class*="_fitted"]) 时 F2dB3 判据判红',
      !legacyRootExcludesFitted({ header: 'body[data-we-glass-page] [class*="_bubble_"]:not([role="tooltip"])' })
      && legacyRootExcludesFitted({ header: 'body[data-we-glass-page] [class*="_bubble_"]:not([role="tooltip"]):not([class*="_fitted"])' })
      && legacyRootBranches({ header: 'body[data-we-glass-page] [class*="_bubble_"]:not([role="tooltip"]) .md-code-block' }).length === 0);
    const clear = (body) => /background: transparent !important/.test(body)
      && /(?:^|[;\s])backdrop-filter: none !important/.test(body)
      && /-webkit-backdrop-filter: none !important/.test(body)
      && !/(?:^|[;\s])opacity\s*:/.test(body);
    check('F2d2 reasoning and both file-card roots have no tint or backdrop blur',
      ['[data-vcp-reasoning]', '[data-changed-files]', '[data-presented-file]']
        .every((anchor) => normal.some((r) => r.header.includes(anchor) && clear(r.body))));
    // ⚠️ v1.3.0 追版（本仓「轮次触发回执」面与上游 #134 的收敛口径）：`[data-turn-trigger]` **刻意
    //   不在上面那一组** —— 上游原稿把轮次触发回执与推理面一起做成"清底 + 无霜"，本仓把它做成
    //   "吃玻璃、可独立配置"的面（接管宿主专属令牌 `--dsw-alias-turn-trigger-bg` / `-hover`
    //   + 在锚点元素上挂模糊载体），门与那一组**相同**（`data-we-thinking-glass`，默认关）。
    //   两头都钉：① 它不得落进"清底 + 无霜"那组（否则我们的玻璃整组被 !important 压掉）；
    //   ② 它必须真的接了玻璃（令牌 + 模糊），而不是"摘出清底组之后什么都不剩"。
    check('F2d2b 轮次触发回执刻意不在清底组，且真的接了玻璃（令牌 + 模糊载体，门同为 thinking-glass）',
      !normal.some((r) => r.header.includes('[data-turn-trigger]') && clear(r.body))
      && normal.some((r) => r.header.includes('[data-we-thinking-glass]')
        && r.header.includes('[data-turn-trigger]')
        && /var\(--we-thinking-trigger-blur/.test(r.body)
        && /backdrop-filter: blur\(/.test(r.body))
      && normal.some((r) => r.header.includes('[data-we-thinking-glass]')
        && /--dsw-alias-turn-trigger-bg:/.test(r.body)
        && /var\(--we-thinking-trigger-alpha/.test(r.body)));
    check('negative control: a tinted reasoning/file bar is not fully transparent',
      !clear('background: rgba(28, 28, 28, 0.19) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important;'));
    const chip = normal.find((r) => r.header.includes('[data-chat-flow] :not(pre) > code')
      && r.header.includes('[data-vcp-rawhtml] :not(pre) > code'));
    check('F2d3 inline capsules keep the ten-percent mist and carry no backdrop carrier',
      normal.some((r) => /^body(?::not\(\[data-we-off-capsule\]\))?\[data-we-glass-page\]\[data-we-thinking-glass\]$/.test(r.header)
        && declValue(r.body, '--dsw-alias-markdown-inline-code') === 'var(--we-capsule-glass-fill)')
      && normal.some((r) => r.header === 'body[data-we-glass-page]'
        && declValue(r.body, '--we-capsule-glass-fill') === 'rgba(var(--we-capsule-tint-rgb, 255, 255, 255), var(--we-inline-code-alpha, 0.10))')
      && !!chip && /background: var\(--dsw-alias-markdown-inline-code\) !important/.test(chip.body)
      && declValue(chip.body, 'backdrop-filter') === 'none !important'
      && declValue(chip.body, '-webkit-backdrop-filter') === declValue(chip.body, 'backdrop-filter')
      && declValue(chip.body, 'background-image') === 'none !important'
      && (declValue(chip.body, 'border-color') || '').startsWith('var(--dsw-alias-border-l2')
      && declValue(chip.body, 'border-color') === 'var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14)) !important'
      && !/(?:^|[;\s])(?:color|filter|opacity)\s*:/.test(chip.body));
    // 胶囊的霜没了：backdrop-filter 载体会把胶囊背后的壁纸重新采样并重绘（壁纸自己的
    // 细节变成糊条，读起来像文字被模糊了），跨行盒时还会断裂、糊成一条盖住同行普通文字
    // 的横板（#197）。判据因此比 #197 那三条更强也更简单：**思考玻璃门下，任何规则都
    // 不得给行内代码胶囊一个 backdrop-filter 载体**。
    // 选取**不挑写法**：判据看的是选择器的**主语**（最后一个顶层 ">" 之后的复合选择器是不是
    // code），不是某一种字面写法 —— "… [data-chat-flow] code {…}" 这类别写法也必须被收进来；
    // 围栏（"pre > code"）不是行内胶囊，仍然放行。
    const splitSelectors = (s) => {
      const out = [];
      let depth = 0;
      let cur = '';
      for (const ch of s) {
        if (ch === '(') depth += 1;
        else if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
      }
      out.push(cur);
      return out;
    };
    const selectorSubject = (selector) => {
      let depth = 0;
      let cut = -1;
      const s = selector.trim();
      for (let i = 0; i < s.length; i += 1) {
        const ch = s[i];
        if (ch === '(') depth += 1;
        else if (ch === ')') depth -= 1;
        else if (ch === '>' && depth === 0) cut = i;
      }
      return (cut >= 0 ? s.slice(cut + 1) : s).trim();
    };
    const isInlineCodeSubject = (selector) => {
      if (selector.includes('pre >')) return false;
      return /(?:^|[\s>+~])code$/.test(selectorSubject(selector));
    };
    const capsuleRules = normal.filter((r) => r.header.includes('[data-we-thinking-glass]')
      && splitSelectors(r.header).some((s) => isInlineCodeSubject(s)));
    const carrierless = (body) => declValue(body, 'backdrop-filter') === 'none !important'
      && declValue(body, '-webkit-backdrop-filter') === 'none !important';
    check('F2d3b 行内代码胶囊在思考玻璃门下不带 backdrop-filter 载体（无霜 ⇒ 无重采样、无跨行盒并集）',
      capsuleRules.length >= 1 && capsuleRules.every((r) => carrierless(r.body)),
      'capsule rules=' + capsuleRules.length
        + (capsuleRules[0] ? ' · first=' + capsuleRules[0].header : ''));
    check('negative control: 带霜的胶囊规则会被同一判据判红、无霜的放行',
      !carrierless('backdrop-filter: blur(var(--we-inline-code-blur, 8px)) !important;')
      && carrierless('backdrop-filter: none !important; -webkit-backdrop-filter: none !important;'));
    check('negative control: 另一种写法的行内代码选择器也会被收进同一条判据（判据不挑写法）',
      isInlineCodeSubject('body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] code')
      && isInlineCodeSubject('body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] :not(pre) code')
      && isInlineCodeSubject('body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] :not(pre) > code')
      && !isInlineCodeSubject('body[data-we-glass-page][data-we-thinking-glass] [data-chat-flow] .md-code-block pre > code')
      && !isInlineCodeSubject('body[data-we-glass-page][data-we-thinking-glass] [data-vcp-rawhtml] > div > div:has(> pre > code):has(> div > button[title="复制代码"])'));
    const tools = normal.find((r) => declValue(r.body, 'background-color') === 'var(--we-tool-glass-fill) !important');
    const toolScope = (header) => header.split(',').every((selector) =>
      selector.includes('[data-we-glass-page][data-we-thinking-glass]') && selector.includes('[data-chat-flow]')
      && (selector.includes('[data-slot="tool.call.toolview"]') || selector.includes('[data-chat-flow-kind="context"]')));
    check('F2d4 all seven tool result bodies are scoped to their chat slots and gates',
      !!tools && tools.header.split(',').length === 7 && toolScope(tools.header)
      && ['[data-context-injection-body]', '[data-terminal]', '[data-read]', '[data-search="matches"]',
        '[data-variant="others"]', '[data-search="paths"]', '[data-diff]'].every((a) => tools.header.includes(a)));
    check('F2d4b generic IO glass covers the others family in normal and fallback modes',
      all.filter((r) => r.header.includes('[class*="_ioCard"]')).length === 2
      && all.filter((r) => r.header.includes('[class*="_ioCard"]'))
        .every((r) => r.header.includes('[data-variant="others"]') && !r.header.includes('[data-tool="tool_call"]')));
    check('negative control: tool glass without its chat-slot boundary is rejected',
      !!tools && !toolScope(tools.header.replaceAll('[data-slot="tool.call.toolview"]', '')));
    check('F2d5 tool bodies retain theme tint, add six opacity points and clear nested canvases',
      ['light', 'dark'].every((theme) => normal.some((r) =>
        new RegExp('--we-tool-glass-fill: rgba\\(var\\(--we-surface-tint-rgb-' + theme + ',').test(r.body)
        && /calc\(var\(--we-glass-alpha, 0\.15\) \+ 0\.06\)/.test(r.body)))
      && !!tools && declValue(tools.body, '--dsw-alias-markdown-code-block') === 'transparent'
      && declValue(tools.body, '--dsw-alias-markdown-code-block-banner') === 'transparent'
      && declValue(tools.body, '--dsl-code-block-background') === 'transparent'
      && !/(?:^|[;\s])(?:color|filter|opacity)\s*:/.test(tools.body));
    // 代码块吸顶条两挡（codeBannerNative / Unstick，默认关）是**用户显式 opt-in** 的例外：
    // 取消吸顶挡只吃玻璃页门（默认配置「思考玻璃 = 关」下也必须生效），不在这条「fence 规则
    // 一律挂思考玻璃门」的判据里；它的门控由 F2e2 单独钉住（#474 评审）。
    const fences = all.filter((r) => (r.header.includes('.md-code-block') || r.header.includes(':has(> pre > code)')
      || r.header.includes('[data-we-vcp-code]'))
      && !r.header.includes('[data-we-code-banner-'));
    const gated = (h) => h.split(',').every((s) => s.includes('[data-we-glass-page]') && s.includes('[data-we-thinking-glass]'));
    check('F2e fence rules are opt-in and message-scoped',
      fences.length >= 5 && fences.every((r) => gated(r.header))
      && fences.every((r) => r.header.includes('[data-chat-flow]') || r.header.includes('[data-vcp-rawhtml]')));
    check('negative control: unguarded fence rules are rejected',
      !!fences[0] && !gated(fences[0].header.replaceAll('[data-we-thinking-glass]', '')));
    const unstickRule = all.find((r) => r.header.includes('[data-we-code-banner-unstick]')
      && r.body.includes('position: static'));
    check('F2e2 取消吸顶挡只吃玻璃页门（默认配置下也生效，不要求思考玻璃）',
      !!unstickRule && unstickRule.header.includes('[data-we-glass-page]')
      && !unstickRule.header.includes('[data-we-thinking-glass]'));
    const native = normal.filter((r) => r.header.includes('.md-code-block') && !r.header.includes('> pre {'));
    check('F2f native Shiki foregrounds remain untouched; inner canvas is transparent',
      native.every((r) => !/(?:^|[;\s])(?:color|filter|opacity|mix-blend-mode)\s*:/.test(r.body))
      && normal.some((r) => r.header.includes('.md-code-block pre')
        && /background: transparent !important/.test(r.body) && /backdrop-filter: none !important/.test(r.body))
      && normal.some((r) => r.header.includes('[data-vcp-reasoning-body]')
        && /background: transparent !important/.test(r.body) && /backdrop-filter: none !important/.test(r.body)));
    check('F2g VCP plain code follows theme foreground; 92% plate is fallback-only',
      normal.some((r) => r.header.includes('[data-vcp-rawhtml]') && r.header.endsWith('> pre')
        && /color: var\(--dsw-alias-label-primary\) !important/.test(r.body))
      && all.some((r) => r.header.includes('data-we-glass-fallback')
        && /--we-chat-glass-fill: color-mix\(in srgb, var\(--we-readability-base\) 92%, transparent\)/.test(r.body)));

    // ── F2h markdown 表格（思考玻璃门下）────────────────────────────────────
    // 表格这块以前**一条规则都没有**：宿主用 .5px 发丝线画网格、表格自己没
    // 有面、表头没有强调 ⇒ 壁纸上整张表读起来是一堆悬空的字。这三条新规则
    // （底面 / 表头带 / 两级边框）必须被钉住，否则将来删掉任何一条都全绿。
    const tableRules = normal.filter((r) => r.header.includes('[data-we-thinking-glass]')
      && /\btable\b/.test(r.header));
    const tableSelectors = tableRules.flatMap((r) => splitSelectors(r.header).map((selector) => selector.trim()));
    const hasTablePlate = tableRules.filter((r) => /(^|[\s>+~])table$/.test(r.header.trim()));
    const hasHeaderBand = tableRules.filter((r) => /table\s+th$/.test(r.header.trim()));
    const hasCellBorder = tableRules.filter((r) => /table\s+td$/.test(r.header.trim()));
    check('F2h markdown 表格在思考玻璃门下：底面带可读性下限、表头带抬起、两级边框都落在插件的边框族',
      tableRules.length >= 4
      && hasTablePlate.length >= 1
      && hasTablePlate.every((r) => hasVeil(declValue(r.body, 'background'), 'table plate').ok)
      && hasHeaderBand.length >= 1
      && hasHeaderBand.every((r) => /background-color: rgba\(180, 180, 180, calc\(var\(--we-border-alpha/.test(r.body)
        && /border-bottom: 1px solid rgba\(180, 180, 180, min\(0\.8, calc\(var\(--we-border-alpha/.test(r.body)
        && declValue(r.body, 'color') === 'var(--dsw-alias-label-primary) !important')
      && hasCellBorder.length >= 1
      && hasCellBorder.every((r) => /border-bottom: 1px solid rgba\(180, 180, 180, calc\(var\(--we-border-alpha/.test(r.body)),
      'table rules=' + tableRules.length + ' plate=' + hasTablePlate.length
        + ' th=' + hasHeaderBand.length + ' td=' + hasCellBorder.length);
    check('F2h 表格规则的锚点只用语义元素与宿主写死的属性（不挂宿主 CSS 模块哈希类名）',
      tableSelectors.length > 0
      && tableSelectors.every((s) => !/\[class\*=/.test(s) && !/\[class\^=/.test(s))
      && tableSelectors.every((s) => /\[data-chat-flow\]/.test(s) || /\[data-vcp-rawhtml\]/.test(s)),
      tableSelectors.join(' | ').slice(0, 120));
    const tableGate = 'body[data-we-glass-page][data-we-thinking-glass][data-we-table-readability]';
    const tableContexts = ['[data-chat-flow]', '[data-vcp-rawhtml]'];
    // 判据抽成函数，负对照才能把变异后的选择器喂进**同一条判据**（DEV-GUIDE §4.7 约定 5）：
    // 底下第二条负对照分别删掉一个可读底门、丢掉深色底面那一条，两条都必须被判红。
    const tableGateIntact = (selectors) => selectors.length > 0
      && selectors.every((s) => s.includes('[data-we-table-readability]'))
      && tableContexts.every((context) =>
        ['table', 'table th', 'table td'].every((subject) => selectors.includes(`${tableGate} ${context} ${subject}`))
        && selectors.includes(`${tableGate.replace('body', 'body[data-ds-dark-theme]')} ${context} table`));
    check('F2h 对话流与 VCP 的浅深色底面、表头及单元格都受可读底开关控制',
      tableGateIntact(tableSelectors));
    check('negative control: 挂着宿主哈希类名的表格选择器会被同一判据判红',
      /\[class\*=/.test('body[data-we-glass-page] [class*="_tableScroll_rve47_199"] table')
      && tableSelectors.every((s) => !/\[class\*=/.test(s)));
    check('negative control: 少写一个可读底门、或丢掉深色底面那一条，都会被 F2h 判红',
      !tableGateIntact(tableSelectors.map((s, i) => (i === 0 ? s.replace('[data-we-table-readability]', '') : s)))
      && !tableGateIntact(tableSelectors.filter((s) => !s.startsWith('body[data-ds-dark-theme]'))));
  }

  // 负对照（DEV-GUIDE §4.7 约定 5：变异输入必须喂进**同一条判据**）：把一条真实声明改坏
  // （把下限那一项换成玻璃色）后，`hasVeil` 必须判不合格 —— 否则 F2a 可能是空转的
  // （选择器一改名，spec 全落空也没人发现）。
  {
    const rule = ruleFor('--dsw-alias-bg-layer-1', 'body[data-we-glass-page]');
    const real = rule ? declValue(rule.body, '--dsw-alias-bg-layer-1') : null;
    const mutated = String(real).replace('var(--we-readability-base)', 'var(--we-glass-color, #ffffff)');
    check('negative control: 同一条下限判据对"被改坏的声明"有牙',
      real !== null && mutated !== real
      && hasVeil(real, 'real').ok === true && hasVeil(mutated, 'mutated').ok === false,
      'real=' + String(real).slice(0, 64) + ' · mutated=' + mutated.slice(0, 64));
  }

  const darkComposer = ruleFor('--dsw-specific-input-major', 'body[data-ds-dark-theme][data-we-glass-page]');
  // 对话栏解耦（chatGlassFidelity）后，composer/bubble 的深色档消费 --we-chat-* 变量对。
  const DARK_FACTOR = darkComposer
    ? Number((declValue(darkComposer.body, '--dsw-specific-input-major')
      .match(/rgba\(var\(--we-chat-surface-tint-rgb-dark, 255, 255, 255\), calc\(var\(--we-glass-alpha, [\d.]+\) \* ([\d.]+)\)\)/) || [])[1])
    : NaN;
  check('F2b the veil keeps a fixed weight while the tint keeps its own alpha (dark ×factor preserved)',
    /rgba\(var\(--we-chat-surface-tint-rgb-dark, 255, 255, 255\), calc\(var\(--we-glass-alpha, 0\.15\) \* 0\.4\)\)/.test(declValue(darkComposer ? darkComposer.body : '', '--dsw-specific-input-major') || '')
      && /calc\(var\(--we-chat-readability-floor\) \* 100%\)/.test(declValue(darkComposer ? darkComposer.body : '', '--dsw-specific-input-major') || ''),
    'dark tint factor=' + DARK_FACTOR);

  // ── F3: the content plate uses a literal max() clamp on its own alpha ──────
  const contentProp = 'background-color';
  const contentRules = rulesWithProp(contentProp)
    // [data-document-preview] = 阅读文件页（宿主 sidebar-documentpreview 的根），
    // 它同样吃这张内容面底板（issue 现场：那一页的底色设置"被删了"）⇒ F3 也要护它。
    .filter((r) => /data-we-surface-runtime="content"|\.dshDesktopSidebarSurface|\[data-document-preview\]/.test(r.header));
  const CONTENT_TOKEN = 'max(calc(var(--we-readability-floor) * 100%), var(--we-content-surface-alpha, 88%))';
  const protectedContent = r => r.body.includes(CONTENT_TOKEN);
  check('F3 the editor/terminal content plate clamps its own alpha with max()',
    // 门槛 = 实测条数（内容面底板在本分支上实测 4 条：表面策略的 content 规则 +
    // 阅读文件页那条兜底 + 软件回退的两条同族规则）。⚠️ 曾按旧分支写死 >=3 而动过口径；
    // 现在按"每条都必须带钳制"做判据，条数只做"不是空转"的下限（留一条余量）。
    contentRules.length >= 3 && contentRules.every(protectedContent)
      && !protectedContent({ body: contentRules[0].body.replace(CONTENT_TOKEN, '0%') }),
    contentRules.length + ' content rule(s), all carrying ' + CONTENT_TOKEN);

  // ── F4: the software-render fallback plate still clears the floor ─────────
  const fbRule = rulesWithProp(contentProp)
    .find((r) => r.header.includes('[data-we-glass-fallback]') && r.header.includes('[data-composer-card]::before'));
  const fbPlatePct = fbRule
    ? Number((fbRule.body.match(/color-mix\(in srgb, var\(--we-surface-tint-(?:light|dark), (#[0-9a-fA-F]{6})\) (\d+)%, transparent\)/) || [])[2])
    : NaN;
  check('F4 the software-render fallback plate (#95) still clears the floor',
    fbPlatePct / 100 >= Math.max(FLOOR.light, FLOOR.dark),
    'fallback plate=' + (isNaN(fbPlatePct) ? 'missing' : fbPlatePct + '%') + ' · floor=' + Math.max(FLOOR.light, FLOOR.dark));

  // ── F5: DSH Desktop 的外壳画布底必须被清掉 ─────────────────────────────────
  // 壳层样式表里有一条**模式门控**规则（兼容模式没有，所以只有那个模式会把壁纸
  // 整片盖住 → 用户看到的就是「没选壁纸」）：
  //   body[data-dsh-desktop-mode="extended"] .dshDesktopFrame            { background: var(--dsh-desktop-frame-fill) }
  //   body[data-dsh-desktop-mode="extended"] .dshDesktopConversationSurface { background: var(--dsw-alias-bg-base) }
  // Windows 上 material 只能是 off ⇒ --dsh-desktop-frame-fill = --dsw-alias-bg-layer-1（不透明）。
  // 主内容区那条读 --dsw-alias-bg-base，插件已在 body[data-we-wallpaper] 上置 transparent，
  // 所以这里只要守住**画布**那一层被清掉（且用的是 transparent，不是某个不透明色）。
  // ⚠️ 插件侧**不得**跟着写模式门控：模式名与门控集合由壳层自己演进，钉住某一个模式名
  // 一旦漂移就是"整片盖住壁纸"。判据因此要求选择器里**没有** data-dsh-desktop-mode ——
  // 两个方向都有牙：漏清（无规则）红，写回单一模式门控也红。
  // ⚠️ 本仓的 CSS 规则解析器把**前置注释**也算进 header，所以判据必须先剥注释再匹配选择器
  // —— 否则我在这条规则上方写的那段说明注释本身就含 `.dshDesktopFrame`，断言会靠注释过关
  //（"负对照空转"的老坑）。三条负对照：同形但不含 transparent / 只在注释里出现选择器 /
  // 写回单一模式门控的那一版。
  const selOf = (r) => String(r.header).replace(/\/\*[\s\S]*?\*\//g, '');
  const clearsShellFrame = (r) => {
    const h = selOf(r);
    return h.includes('[data-we-wallpaper]') && h.includes('data-we-adapter^="desktop-"')
      && h.includes('.dshDesktopFrame') && /transparent/.test(r.body)
      && !h.includes('data-dsh-desktop-mode');
  };
  const shellFrameRules = rulesWithProp('background').filter(clearsShellFrame);
  const shellDecoy = { header: 'body[data-we-wallpaper] .dshDesktopFrame', body: 'background: var(--dsh-desktop-frame-fill) !important;' };
  const commentDecoy = { header: '/* body[data-we-wallpaper] .dshDesktopFrame */ body', body: 'background: transparent;' };
  const modeGatedDecoy = { header: 'body[data-we-adapter^="desktop-"][data-we-wallpaper][data-dsh-desktop-mode="extended"] .dshDesktopFrame', body: 'background: transparent !important;' };
  check('F5 桌面壳的外壳画布底被清掉（否则整窗盖住壁纸 = 像没选壁纸），且不钉模式名',
    shellFrameRules.length >= 1 && !clearsShellFrame(shellDecoy) && !clearsShellFrame(commentDecoy)
      && !clearsShellFrame(modeGatedDecoy),
    shellFrameRules.length + ' rule(s): ' + shellFrameRules.map((r) => selOf(r).slice(-64)).join(' | ')
      + ' · 负对照[不透明]=' + (clearsShellFrame(shellDecoy) ? 'FAIL' : 'ok')
      + ' · 负对照[仅注释]=' + (clearsShellFrame(commentDecoy) ? 'FAIL' : 'ok')
      + ' · 负对照[钉住单一模式名]=' + (clearsShellFrame(modeGatedDecoy) ? 'FAIL' : 'ok'));

  // ── F6: 画布兜底色必须落在 html 上 ─────────────────────────────────────────
  // 「壁纸的像素没送到屏上」时的最后一道底：根元素的背景色就是**画布背景**（合成器直接
  // 填充的纯色 quad，不依赖栅格），掉层时它还在。落在 body 上等于没写 —— 宿主有一条
  //   html[data-platform=darwin] body { background: transparent }
  // 在层叠上赢过 body 侧的任何声明（选择器多一层 html[data-platform]），而 darwin 正是
  // 桌面壳的主场。判据读的是**规则体**，所以自带负对照：把承载规则原地换成 body 之后必须判不出来。
  const underlayCarrierOf = (css) => {
    const at = css.indexOf('background-color: var(--we-wallpaper-underlay');
    if (at < 0) return null;
    const open = css.lastIndexOf('{', at);
    if (open < 0) return null;
    const prevClose = css.lastIndexOf('}', open);
    const header = String(css.slice(prevClose + 1, open));
    // header 可能**从一段注释中间**开始（规则的注释写在它上方，而这一刀切在上一条规则的 } 之后）
    // ⇒ 先砍掉尾部那段注释，再按"整段注释"兜底。
    const cut = header.includes('*/') ? header.slice(header.lastIndexOf('*/') + 2) : header;
    return cut.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  };
  const carrier = underlayCarrierOf(CSS);
  const swapped = (() => {
    const at = CSS.indexOf('background-color: var(--we-wallpaper-underlay');
    if (at < 0) return '';
    const open = CSS.lastIndexOf('{', at);
    const start = CSS.lastIndexOf('}', open) + 1;
    return CSS.slice(0, start) + ' body ' + CSS.slice(open);
  })();
  check('F6 画布兜底色落在 html 元素上（body 侧会被宿主 darwin 的透明规则盖掉）',
    carrier === 'html' && underlayCarrierOf(swapped) !== 'html',
    'carrier=' + JSON.stringify(carrier) + ' · 负对照[换成 body]=' + (underlayCarrierOf(swapped) === 'html' ? 'FAIL' : 'ok'));

  // ── C1/C2: the grid — 染色地板网格：玻璃色 {黑/中灰/白} × 滑杆五档 × 主题 ──
  // 表面 = 染色地板（base 与 frost 同为钳制后的 tint，见样式表令牌映射），
  // alpha = F + w(1−F)（w = glassAlpha，深色再乘 0.4 层因子）。判据不变：
  // 最坏背衬（深色白壁纸像素 / 浅色黑壁纸像素）上正文 ≥4.5:1 —— 测的是
  // **任意玻璃色**（三档极端输入覆盖钳制的全部路径），不是单一白色 frost 点。
  check('C1a the glass-alpha mapping was derived from the source',
    glassAlpha !== null, 'mapping=' + JSON.stringify(GMAP ? GMAP.slice(1) : null));

  const alphaTable = { light: [], dark: [] };
  const contrastTable = { light: [], dark: [] };
  let alphaOk = true, contrastOk = true;
  const worstAt = { light: [], dark: [] };
  if (clampUsable) {
    for (const theme of ['light', 'dark']) {
      const F = FLOOR[theme];
      for (const gp of GRID_GLASS) {
        const g = glassAlpha(gp);
        const w = theme === 'dark' ? g * DARK_FACTOR : g;
        const alpha = F + w * (1 - F);
        if (!(alpha >= F)) alphaOk = false;
        if (theme === 'light') alphaTable.light.push(Number(alpha.toFixed(4)));
        if (theme === 'dark') alphaTable.dark.push(Number(alpha.toFixed(4)));
        // 壁纸透明度 only changes the BACKDROP (never the surface): worst case is
        // the fully opaque extreme wallpaper pixel.
        for (const gc of CLAMP_COLORS) {
          const tint = tintOf[theme + ' ' + gc];
          let worst = Infinity;
          for (const wp of GRID_WP) {
            const backdrop = over(WORST_PIXEL[theme], 1 - wp / 100, PAGE_BASE[theme]);
            worst = Math.min(worst, contrast(TEXT[theme], over(tint, alpha, backdrop)));
          }
          if (!(worst >= 4.5)) contrastOk = false;
          worstAt[theme].push(theme + ' ' + gc + ' @' + gp + ' → ' + worst.toFixed(2) + ':1');
        }
      }
    }
  }
  check('C1b full grid: effective composer-surface alpha ≥ floor (玻璃透明度 × 壁纸透明度 × theme)',
    alphaOk && clampUsable,
    'light α=' + alphaTable.light.join('/') + ' (floor ' + FLOOR.light + ') · dark α='
      + alphaTable.dark.join('/') + ' (floor ' + FLOOR.dark + ')');
  check('C1c full grid: worst-case WCAG contrast of body text ≥ 4.5:1 (玻璃色 黑/中灰/白 × 滑杆 × 主题 × 壁纸透明度)',
    contrastOk && clampUsable,
    worstAt.light.slice(0, 3).concat(worstAt.dark.slice(0, 3)).join(' · ')
      + ' … 共 ' + worstAt.light.length + '×2 格 (worst backdrop: light #000, dark #fff)');

  check('C2 the floor is NOT reduced at 玻璃透明度 = 60 (most transparent end)',
    alphaTable.light[GRID_GLASS.length - 1] >= FLOOR.light
      && alphaTable.dark[GRID_GLASS.length - 1] >= FLOOR.dark
      && alphaTable.light[GRID_GLASS.length - 1] === Math.min(...alphaTable.light)
      && alphaTable.dark[GRID_GLASS.length - 1] === Math.min(...alphaTable.dark),
    'min alpha light=' + Math.min(...alphaTable.light) + ' dark=' + Math.min(...alphaTable.dark)
      + ' vs floors ' + FLOOR.light + '/' + FLOOR.dark);

  // ── C3: independence from 壁纸透明度 ──────────────────────────────────────
  // One composite step that takes the 壁纸透明度-driven backdrop as an INPUT, so
  // "the alpha does not move" is a property of the code path, not of a constant
  // compared with itself (the contrast half DOES move, proving wp is exercised).
  function surfaceFor(theme, gp, wp) {
    const g = glassAlpha(gp);
    const w = theme === 'dark' ? g * DARK_FACTOR : g;
    const backdrop = over(WORST_PIXEL[theme], 1 - wp / 100, PAGE_BASE[theme]);
    const tint = tintOf[theme + ' #7f7f7f'];
    const alpha = FLOOR[theme] + w * (1 - FLOOR[theme]);
    return {
      alpha,
      contrast: contrast(TEXT[theme], over(tint, alpha, backdrop)),
    };
  }
  const floorDeclRules = surfaceSpecs
    .map(([, prop, selector]) => ruleFor(prop, selector))
    .filter(Boolean);
  const floorText = floorDeclRules.map((r) => r.header + ' { ' + r.body + ' }').join('\n')
    + '\n' + (lightVars ? lightVars[0] : '') + (darkVars ? darkVars[0] : '');
  const wpLeak = /--we-wallpaper-opacity/.test(floorText);
  const alphaPerWp = GRID_WP.map((wp) => Number(surfaceFor('light', 30, wp).alpha.toFixed(6)));
  const contrastPerWp = GRID_WP.map((wp) => Number(surfaceFor('light', 30, wp).contrast.toFixed(2)));
  check('C3a the floor never reads --we-wallpaper-opacity: surface alpha is identical for 壁纸透明度 {0,50,90}',
    !wpLeak && new Set(alphaPerWp).size === 1 && new Set(contrastPerWp).size > 1,
    'floor declarations mention --we-wallpaper-opacity=' + wpLeak
      + ' · α=' + alphaPerWp.join('/') + ' (identical) · backdrop contrast=' + contrastPerWp.join('/') + ' (moves)');
  // ── C3b: the slider stays scoped to the wallpaper layer only ─────────────
  // 上游 v0.7.5 起淡出改在**媒体叶子**上（.we-layer .we-media）：.we-layer 保持
  // 不透明并垫主题实色（--we-wallpaper-fade-bg），因为透明 backdrop 会让
  // backdrop-filter（玻璃模糊）失效。语义不变 —— 仍只作用于壁纸层、不碰文字面。
  const layerRule = rulesWithProp('background-color').find((r) => /\.we-layer\s*$/.test(r.header));
  const mediaFadeRule = rulesWithProp('opacity').find((r) => /\.we-layer\s+\.we-media\s*$/.test(r.header));
  check('C3b 壁纸透明度 stays scoped to the wallpaper layer (opaque padded layer + fade on the media leaf)',
    layerRule !== undefined
      && declValue(layerRule.body, 'opacity') === '1'
      && /^var\(--we-wallpaper-fade-bg/.test(String(declValue(layerRule.body, 'background-color')))
      && mediaFadeRule !== undefined
      && mediaFadeRule.body.includes('opacity: var(--we-wallpaper-opacity, 1)'),
    '.we-layer opacity=' + JSON.stringify(layerRule && declValue(layerRule.body, 'opacity'))
      + ' · bg=' + JSON.stringify(layerRule && declValue(layerRule.body, 'background-color'))
      + ' · .we-layer .we-media opacity=' + JSON.stringify(mediaFadeRule && declValue(mediaFadeRule.body, 'opacity')));

  // ── C4: the slider is not flattened above the floor ──────────────────────
  // 内容面自身的 max() 夹逼（地板以上的用户 α 逐字穿过去）由 F3 结构性钉住：那条判据
  // 钉的是产品 CSS 里真实的夹逼表达式 `max(calc(var(--we-readability-floor) * 100%),
  // var(--we-content-surface-alpha, 88%))`，覆盖同一个内容面集合（.cm-editor / xterm /
  // .dshDesktopSidebarSurface）。这里**不复刻**产品的夹逼算术：把产品夹逼用 Math.max 重实现
  // 一遍再断它自己，测的是测试自己的算盘，不是产品。
  const strictlyDecreasing = (arr) => arr.every((v, i) => i === 0 || v < arr[i - 1]);
  check('C4b 玻璃透明度 still changes the effective alpha monotonically (no flattening)',
    strictlyDecreasing(alphaTable.light) && strictlyDecreasing(alphaTable.dark),
    'light ' + alphaTable.light.join(' > ') + ' · dark ' + alphaTable.dark.join(' > '));

  // ── C5: the dark ×0.4 factor cannot undercut the floor ───────────────────
  const darkNoTint = veil([255, 255, 255], 0, [0, 0, 0], FLOOR.dark);
  check('C5 the dark-theme tint factor cannot lower the veil (floor holds even at tint alpha 0)',
    Math.abs(darkNoTint.alpha - FLOOR.dark) < 1e-12 && FLOOR.dark > DARK_FACTOR,
    'veil alpha at tint 0 = ' + darkNoTint.alpha + ' · floor=' + FLOOR.dark + ' > tint factor=' + DARK_FACTOR);

  // ── M1: discriminating power — the un-floored tint FAILS ─────────────────
  let beforeWorst = Infinity, beforeAt = null;
  let clampCeiling = 0;
  for (const theme of ['light', 'dark']) {
    for (const gp of GRID_GLASS) {
      const g = glassAlpha(gp);
      const w = theme === 'dark' ? g * DARK_FACTOR : g;
      for (const wp of GRID_WP) {
        const backdrop = over(WORST_PIXEL[theme], 1 - wp / 100, PAGE_BASE[theme]);
        const cr = contrast(TEXT[theme], over([255, 255, 255], w, backdrop));
        if (cr < beforeWorst) { beforeWorst = cr; beforeAt = theme + ' @ 玻璃透明度=' + gp + ', 壁纸透明度=' + wp + ', α=' + w.toFixed(4); }
      }
      // What a max() clamp on the TINT alpha could do at best in dark mode: the
      // glaze is white, so over the brightest pixel it is white at every alpha.
      if (theme === 'dark') {
        clampCeiling = Math.max(clampCeiling,
          contrast(TEXT.dark, over([255, 255, 255], Math.max(FLOOR.dark, w), WORST_PIXEL.dark)));
      }
    }
  }
  check('M1 the OLD (un-floored) surface really fails 4.5:1 — this assertion has teeth',
    beforeWorst < 4.5 && clampCeiling < 4.5,
    'worst before=' + beforeWorst.toFixed(2) + ':1 (' + beforeAt + ') · worst after='
      + Math.min(...contrastTable.light, ...contrastTable.dark).toFixed(2) + ':1'
      + ' · best a max() clamp on the dark tint could reach=' + clampCeiling.toFixed(2) + ':1 (why the floor is a layer)');

  // ── M2: maths helpers, positive + negative controls ──────────────────────
  const controls = [
    ['black on white = 21', Math.abs(contrast([0, 0, 0], [255, 255, 255]) - 21) < 0.01],
    ['white on white = 1', Math.abs(contrast([255, 255, 255], [255, 255, 255]) - 1) < 0.01],
    ['veil alpha additive', Math.abs(veil([0, 0, 0], 0.5, [255, 255, 255], 0.5).alpha - 0.75) < 1e-12],
    ['veil colour is the base over the tint', veil([0, 0, 0], 0, [255, 255, 255], 0.5).color.join() === '255,255,255'],
    ['veil at tint 0 = base only', veil([0, 0, 0], 0, [0, 0, 0], 0.59).alpha === 0.59],
    ['negative control: 0.3 veil fails 4.5:1', contrast([0, 0, 0], over([255, 255, 255], 0.3, [0, 0, 0])) < 4.5],
  ];
  const bad = controls.filter(([, ok]) => !ok).map(([name]) => name);
  check('M2 contrast/veil helpers hold their positive + negative controls',
    bad.length === 0, controls.length + ' controls, failed=[' + bad.join(', ') + ']');

  // ── C6: stylesheet integrity + the wallpaper layer can never cover the UI ──
  // 一次未闭合的 `/*` 会把其后的规则**整段静默吞掉**（CSS 注释不嵌套，故必然造成
  // `/*` 多于 `*/`）: 实测这让 .we-layer 丢掉 position:fixed/z-index:-2 —— 壁纸于是
  // 掉进文档流（视频跑到页面底部）或直接盖住文字层。解析器不会为此报任何错。
  // 判据用两条: ①注释配平; ②**剥掉注释后**关键规则仍然在, 且仍是 fixed 负 z-index。
  {
    const opens = (CSS.match(/\/\*/g) || []).length;
    const closes = (CSS.match(/\*\//g) || []).length;
    const stripped = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const layerBody = (stripped.match(/\.we-layer\s*\{([^}]*)\}/) || [])[1] || '';
    const pos = (layerBody.match(/position:\s*([a-z-]+)/) || [])[1] || null;
    const z = (layerBody.match(/z-index:\s*(-?\d+)/) || [])[1] || null;
    check('C6s comment balance + .we-layer survives comment-stripping as position:fixed with a negative z-index',
      opens === closes && pos === 'fixed' && Number(z) < 0,
      'comments ' + opens + '/' + closes + ' · .we-layer position=' + JSON.stringify(pos)
        + ' z-index=' + JSON.stringify(z));
  }

  // ── C6t：CSS 模板里**不许有裸反引号**（加, 因为这条连踩三次）──────────
  // 背景: `src/styles.js` 的整张样式表是一个**模板字符串**, 而它内部的注释很容易顺手
  // 写成 Markdown 那种 `` `token` `` 反引号 —— 那个反引号会**提前终止模板字符串**, 后面的
  // CSS 文本于是被当 JS 解析。症状极具误导性: `node scripts/build-client.mjs` 报
  // "产物语法错误: Unexpected identifier 'verify'" / "Invalid left-hand side expression in
  // postfix operation"（报的是 CSS 里的词, 不是反引号本身）⇒ 会让人去查完全无关的地方。
  // 本条把它变成**指名道姓**的判据。判据读**源码**（不是产物）: 产物构建失败时它根本不会
  // 更新, 拿产物判会测到上一次的旧文本。
  {
    // 刀3：样式表从单个 CSS 模板拆成 8 个域模块（+ 组装点）⇒ 逐**族文件**取模板体
    // 再数裸反引号。逐文件判（不是拼成一份再判）才能指名道姓到具体域文件；判据本身一字未改。
    const parts = [];
    for (const rel of styleSources()) {
      const text = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
      const open = text.search(/^[ \t]*const CSS(?:_[A-Z][A-Z0-9_]*)? = `/m);
      if (open < 0) continue;
      const bodyStart = text.indexOf('`', open) + 1;
      // 结尾锚在行首的 `;`（与上面 C6s 取 CSS 的方式同源, 避免散文里的反引号影响）
      const tail = text.slice(bodyStart).match(/^`;/m);
      if (!tail) continue;
      parts.push({ file: rel, text, bodyStart, body: text.slice(bodyStart, bodyStart + tail.index) });
    }
    const found = parts.length > 0;
    const strays = found ? parts.reduce((n, p) => n + (p.body.match(/`/g) || []).length, 0) : -1;
    const bodyBytes = parts.reduce((n, p) => n + Buffer.byteLength(p.body, 'utf8'), 0);
    // 行号定位（便于直接去改）: 第一个裸反引号所在**文件与行**
    let where = '';
    for (const p of parts) {
      const at = p.body.indexOf('`');
      if (at >= 0) {
        where = p.file + ':' + p.text.slice(0, p.bodyStart + at).split('\n').length;
        break;
      }
    }
    check('C6t styles.js 的 CSS 模板内无裸反引号（会把模板提前终止, 报错却指向别处）',
      found && strays === 0,
      !found ? '取不到模板体（锚点变了?）'
        : strays + ' 个裸反引号 · 首个在 ' + where + ' · 族模板体 ' + bodyBytes + ' B');
    // 负对照: 同一判据必须能判出**合成**的裸反引号（否则它可能恒真）。
    // 用与正面**同一个谓词**（strays === 0）判, 而不是自己数一遍 —— 数一遍等于把判据抄成
    // 期望值, 那样"谓词写错"时正负对照会一起错（本仓的"期望值不许与被测对象同源"）。
    const pick = parts[0] ? parts[0].body : '';
    const synth = pick.slice(0, 200) + '\n/* `demo` */\n' + pick.slice(200);
    check('negative control C6t-1: 合成一个裸反引号会被同一条判据判出',
      (synth.match(/`/g) || []).length !== 0 && found);
  }

  // ── F7: 侧栏全透明（issue #137）—— 放弃地板的显式开关链路（默认关）──────
  // 与上面所有判据互为反向：F1–F5/C* 钉"地板在"，F7 钉"地板只能被这个开关
  //（且仅在壁纸下、仅侧栏子树）拿掉"。全部从**产物**取（schema/glass/effects/
  // panel 都内联在 lib/client.js 里），不重打字。
  {
    const clean = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const allRules = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((m) => ({ header: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
    const fcRules = allRules.filter((r) => r.header.includes('data-we-sidebar-fullclear'));
    check('F7a 全透明规则组在位（≥3 条）且每条都带壁纸门（无壁纸时不生效）',
      fcRules.length >= 3 && fcRules.every((r) => r.header.includes('data-we-wallpaper')),
      fcRules.length + ' 条 · 缺壁纸门 ' + fcRules.filter((r) => !r.header.includes('data-we-wallpaper')).length);
    // 容器覆盖：六变量归零（地板 / 色染 / 釉光三组）—— 面板 color-mix 与渐变靠它透掉。
    const container = fcRules.find((r) => r.header.includes('[data-dsh-better-sidebar]'));
    const ZEROS = ['--we-readability-floor: 0', '--we-sidebar-tint: 0%',
      '--we-sidebar-color: transparent', '--we-sidebar-sheen: 0',
      '--we-sidebar-sheen-a: 0', '--we-sidebar-sheen-b: 0', '--we-sidebar-sheen-c: 0'];
    check('F7b 容器覆盖规则把地板/色染/釉光六个变量归零',
      !!container && ZEROS.every((z) => container.body.includes(z)),
      container ? ZEROS.filter((z) => !container.body.includes(z)).join(' | ') || '六项齐' : '规则缺失');
    // 显式接管：右栏那条必须是**画底色**的规则（容器覆盖那条也含 panel 选择器但只写变量）。
    const rp = fcRules.find((r) => r.header.includes('[data-sidebar-right-panel]')
      && r.body.includes('background-color'));
    check('F7c 右栏显式接管：展开态门 + 透明 !important + 釉光关掉',
      !!rp && rp.header.includes('[data-sidebar-right-open]')
      && rp.body.includes('background-color: transparent !important')
      && rp.body.includes('background-image: none !important'),
      rp ? rp.header.slice(0, 100) : '规则缺失');
    // 左栏：一条规则两个选择器（浅 + 深）—— 按**选择器**数，不按规则条数。
    const leftRule = fcRules.find((r) => r.header.includes('data-we-left-sidebar'));
    const leftSels = leftRule ? leftRule.header.split(',').filter((h) => h.includes('data-we-left-sidebar')) : [];
    check('F7d 左栏显式接管：浅深两个选择器都在（深色带 data-ds-dark-theme 提权压软件渲染兜底）',
      leftSels.length === 2 && leftSels.some((h) => h.includes('data-ds-dark-theme'))
      && leftRule.body.includes('background-color: transparent !important'),
      '选择器 ' + leftSels.length + ' 个');
    // 链路：默认关（安全不变量）+ 成对挂摘 + UI 行过 weT。
    check('F7e 设置键默认关且 kind 为 bool（默认态地板照旧兜底）',
      /sidebarFullClear:\s*false,/.test(SRC) && /sidebarFullClear:\s*\{\s*kind:\s*'bool'\s*\}/.test(SRC));
    // ADR-0016 第三刀：挂/摘都在玻璃包产物里（glass.js 写、disposeGlassLayer 摘）⇒ 双工件面计数。
    const sets = (PANEL_SRC_ALL.match(/setAttribute\("data-we-sidebar-fullclear"/g) || []).length;
    const rems = (PANEL_SRC_ALL.match(/removeAttribute\("data-we-sidebar-fullclear"/g) || []).length;
    const paired = PANEL_SRC_ALL.includes('else document.body.removeAttribute("data-we-sidebar-fullclear")');
    check('F7f 门控属性有挂有摘：applyGlass 成对（if/else）+ clearEffects 卸载再摘一次（rem ≥2）',
      sets >= 1 && paired && rems >= 2, 'set=' + sets + ' rem=' + rems + ' paired=' + paired);
    check('F7g UI 行存在且文案过 weT（新中文必须进 weT + 词表；UI 行在玻璃包产物里，ADR-0016）',
      /weT\("侧栏全透明"\)/.test(PANEL_SRC_ALL) && /"侧栏全透明":\s*"/.test(SRC));
    // #329：装饰叶的模糊也必须随开关撤。装饰叶挂在 body > [data-we-surface-root] 下、
    // 不在面板子树里，归零那七个变量摸不到它（它读 --we-sidebar-blur 等）⇒ 必须有
    // 独立的 none !important 规则，且左右两片同一条、壁纸门与全透明门都在。
    const plateRule = fcRules.find((r) => r.header.includes('[data-we-surface-plate="left-sidebar"]')
      && r.header.includes('[data-we-surface-plate="right-sidebar"]'));
    const plateOk = (r) => !!r && r.header.includes('data-we-wallpaper')
      && r.header.includes('data-we-sidebar-fullclear')
      && r.body.includes('-webkit-backdrop-filter: none !important')
      && r.body.includes('backdrop-filter: none !important');
    check('F7h 装饰叶的模糊随开关撤（左右两片 plate 一条规则，壁纸门 + 全透明门 + none !important）',
      plateOk(plateRule), plateRule ? plateRule.header.slice(0, 120) : '规则缺失');
    // 负对照：把上面几条判据各自喂坏输入，必须判出（判据不是恒真）。
    const gateOk = (r) => r.header.includes('data-we-wallpaper');
    check('negative control F7-1: 缺壁纸门的全透明规则会被同一条判据判出',
      !gateOk({ header: 'body[data-we-sidebar-fullclear] [data-dsh-better-sidebar]' })
      && fcRules.every(gateOk));
    const defaultOk = (src) => /sidebarFullClear:\s*false,/.test(src)
      && /sidebarFullClear:\s*\{\s*kind:\s*'bool'\s*\}/.test(src);
    check('negative control F7-2: 默认 true（地板默认被拿掉）或缺 kind 会被同一条判据判出',
      !defaultOk('sidebarFullClear: true, sidebarFullClear: { kind: \'bool\' }')
      && !defaultOk('sidebarFullClear: false,')
      && defaultOk(SRC));
    const zerosOk = (body) => ZEROS.every((z) => body.includes(z));
    check('negative control F7-3: 六变量缺一项会被同一条判据判出',
      !zerosOk(ZEROS.slice(1).join('; ')) && zerosOk(container ? container.body : ''));
    const unpairOk = (src) => (src.match(/setAttribute\("data-we-sidebar-fullclear"/g) || []).length >= 1
      && src.includes('else document.body.removeAttribute("data-we-sidebar-fullclear")')
      && (src.match(/removeAttribute\("data-we-sidebar-fullclear"/g) || []).length >= 2;
    check('negative control F7-4: 只挂不摘（漏 dispose 那次）会被同一条判据判出（挂/摘面 = 双工件，ADR-0016）',
      !unpairOk('setAttribute("data-we-sidebar-fullclear","on"); else document.body.removeAttribute("data-we-sidebar-fullclear")')
      && unpairOk(PANEL_SRC_ALL));
    check('negative control F7-5: 装饰叶规则缺壁纸门 / 缺全透明门 / 只写 -webkit- 前缀都会被同一条判据判出（#329）',
      !plateOk({
        header: 'body[data-we-sidebar-fullclear][data-we-glass-page][data-we-left-sidebar] [data-we-surface-plate="left-sidebar"] [data-we-surface-plate="right-sidebar"]',
        body: '-webkit-backdrop-filter: none !important; backdrop-filter: none !important',
      })
      && !plateOk({
        header: 'body[data-we-wallpaper][data-we-glass-page][data-we-left-sidebar] [data-we-surface-plate="left-sidebar"] [data-we-surface-plate="right-sidebar"]',
        body: '-webkit-backdrop-filter: none !important; backdrop-filter: none !important',
      })
      && !plateOk({
        header: 'body[data-we-wallpaper][data-we-sidebar-fullclear] [data-we-surface-plate="left-sidebar"] [data-we-surface-plate="right-sidebar"]',
        body: 'backdrop-filter: none',
      })
      && plateOk(plateRule));
  }

  // ── F8 (#164)：原生 select 弹层的选项行必须显式「不透明底 + 对比墨」──────────────────
  // Chromium 的弹层是独立文档：画布只在 select 自身背景不透明时才取它的底色，而我们的
  // select 是透明玻璃底 ⇒ 弹层落到默认浅色画布；选项文字却继承 select 的墨色 ⇒ 深色主题
  // （浅字）与「用户把"正文"角色设成浅色」两档都变成浅字浅底。#164 的修法是把这一对换成
  // 按**有效墨色**派生的 --we-popup-row-bg / --we-popup-row-ink。判据钉三件事：
  //   ① **全局** select option 规则在位且读的就是这一对（防止退回半透明玻璃形态）；
  //   ② 选中行单钉（UA 的 Highlight 蓝不吃这一对）；
  //   ③ 自家 .we-picker 子树那条也在（特异性更高，宿主若有类名压 option 的规则也盖得过）。
  {
    // header 可能带着规则前的整段注释（rulesWithProp 取的是"上一个 } 到 { 之间"的原文）
    // ⇒ 先剥注释再匹配选择器，避免"注释里出现同名选择器"与"注释吃掉行首锚"两种假判。
    const norm = (r) => ({
      header: r.header.replace(/\/\*[^]*?\*\//g, ' ').replace(/\s+/g, ' ').trim(),
      body: r.body,
    });
    const optRules = rulesWithProp('background-color').map(norm);
    const globalRules = optRules.filter((r) => r.header === 'select option');
    const groupRules = optRules.filter((r) => r.header === 'select optgroup');
    const checkedRules = optRules.filter((r) => r.header === 'select option:checked');
    const pickerRules = optRules.filter((r) => /(^|,)\s*(\.we-picker select|\.we-picker__select) option$/.test(r.header));
    const pairOk = (r) => /background-color:\s*var\(--we-popup-row-bg/.test(r.body)
      && /color:\s*var\(--we-popup-row-ink/.test(r.body);
    // 选中行不是行配对（语义不同）⇒ 单独一条断言。填充必读 -src、不读 --we-accent：
    // 设置窗那个作用域块末尾把 --we-accent 掐成 initial（块内既有消费一律走 -src），而
    // #164 的复现入口恰在窗内 —— 读 --we-accent 会恒落兜底色、与跟随用户的墨色错配。
    const accentOk = (r) => /background-color:\s*var\(--we-accent-src,/.test(r.body)
      && /color:\s*var\(--we-popup-row-checked-ink,/.test(r.body);
    const f8Ok = (g, gr, c, p) => g.length >= 1 && g.every(pairOk)
      && gr.length >= 1 && gr.every(pairOk)
      && c.length >= 1 && c.every(accentOk) && p.length >= 1 && p.every(pairOk);
    check('F8 原生下拉弹层选项行：全局 option / optgroup + 自家 picker 三条读 --we-popup-row-bg / -ink，选中行读 accent-src + checked-ink',
      f8Ok(globalRules, groupRules, checkedRules, pickerRules),
      'global=' + globalRules.length + ' · optgroup=' + groupRules.length + ' · checked=' + checkedRules.length
      + ' · picker=' + pickerRules.length
      + ' · 选择器 ' + optRules.filter((r) => /option/.test(r.header)).map((r) => r.header.slice(0, 48)).join(' | '));
    const g0 = globalRules[0];
    const badOpaque = g0 ? {
      header: g0.header,
      body: g0.body.replace(/background-color:\s*var\(--we-popup-row-bg[^;]*;/,
        'background-color: color-mix(in srgb, var(--we-sidebar-color) 20%, transparent);'),
    } : null;
    const badNoInk = g0 ? {
      header: g0.header,
      body: g0.body.replace(/\s*color:\s*var\(--we-popup-row-ink[^;]*;/, ''),
    } : null;
    check('negative control F8-1: 全局那条底色改回半透明玻璃（弹层再次浅底浅字）会被判出',
      badOpaque ? !pairOk(badOpaque) : false);
    check('negative control F8-2: 全局那条丢掉墨色声明会被判出',
      badNoInk ? !pairOk(badNoInk) : false);
    check('negative control F8-3: 只剩自家 picker 那条、全局那条缺失会被判出',
      pickerRules.length >= 1 && !f8Ok([], groupRules, checkedRules, pickerRules));
    const c0 = checkedRules[0];
    const badChecked = c0 ? {
      header: c0.header,
      body: c0.body.replace(/background-color:\s*var\(--we-accent-src,[^;]*;/, 'background-color: transparent;'),
    } : null;
    check('negative control F8-4: 选中行底色改回 transparent（UA 蓝底下自定义墨不可控）会被判出',
      badChecked ? !accentOk(badChecked) : false);
    // 这条负对照钉的正是本 PR 复审时实测到的缺口：填充写 --we-accent（而不是 -src）时，
    // 设置窗那块把 --we-accent 掐成 initial ⇒ 填充恒落兜底色、与用户 accent 脱钩。
    const badSrc = c0 ? {
      header: c0.header,
      body: c0.body.replace(/var\(--we-accent-src,/, 'var(--we-accent,'),
    } : null;
    check('negative control F8-5: 选中行填充改读 --we-accent（设置窗内被掐成 initial ⇒ 恒落兜底、与用户配色脱钩）会被判出',
      badSrc ? !accentOk(badSrc) : false);
    check('negative control F8-6: 分组标签 optgroup 那条缺失会被判出',
      !f8Ok(globalRules, [], checkedRules, pickerRules));
  }

  // ── F9 (#164)：行配对必须随产物交付、是纯函数，且网格内处处达标 ────────────────────
  // 「只随主题翻转」救不了自定义浅墨那一档（浅色主题默认浅底 + 用户 #fff 墨 = 白字白底），
  // 所以判据不能只看"有没有这对令牌"，必须**复算**：抽产物里的 wePopupRowPair 对一网格墨色
  // 各跑一遍，逐对算对比度。中灰是最难的一档（白/黑两臂在相对亮度 0.1791 处只有 4.58:1）。
  {
    const fnStart = SRC.indexOf('function wePopupRowPair(');
    let fnSrc = null;
    if (fnStart >= 0) {
      let depth = 0;
      for (let i = fnStart; i < SRC.length; i++) {
        const ch = SRC[i];
        if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { fnSrc = SRC.slice(fnStart, i + 1); break; } }
      }
    }
    const wePopupRowPair = fnSrc ? new Function('return (' + fnSrc + ')')() : null;
    const usable = typeof wePopupRowPair === 'function';
    check('F9 弹层行配对函数随产物交付且可独立复算', usable);
    if (usable) {
      const INKS = [
        ['宿主深墨（浅主题默认）', '#1f2328'],
        ['宿主浅墨（深主题默认）', '#e6e8eb'],
        ['纯白（#164 场景 B）', '#ffffff'],
        ['纯黑', '#000000'],
        ['中灰（两臂最窄处）', '#7f7f7f'],
        ['彩墨 浅黄', '#f5d76e'],
        ['彩墨 靛蓝', '#3b3f8f'],
      ];
      const pairs = INKS.map(([label, ink]) => {
        const p = wePopupRowPair(ink);
        const hex = p && /^#[0-9a-f]{6}$/.test(p.bg);
        return { label, ink, bg: p && p.bg, ratio: hex ? contrast(hex2rgb(p.bg), hex2rgb(ink)) : 0 };
      });
      const worst = pairs.reduce((a, b) => (a.ratio <= b.ratio ? a : b));
      check('F9a 七档墨色的行底都解析成不透明 #rrggbb 且与墨色对比度 ≥4.5:1', worst.ratio >= 4.5,
        '最差 ' + worst.label + ' → ' + worst.bg + ' vs ' + worst.ink + ' = ' + worst.ratio.toFixed(2) + ':1'
        + ' · 全档 ' + pairs.map((p) => p.ratio.toFixed(2)).join('/'));
      const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
      const dL = wePopupRowPair('#1f2328');
      const dD = wePopupRowPair('#e6e8eb');
      check('F9b 主题默认墨色下逐位还原现状（浅 #ffffff+宿主深墨 / 深 #1e1f26+宿主浅墨）',
        same(dL.bg, '#ffffff') && same(dL.ink, '#1f2328') && same(dD.bg, '#1e1f26') && same(dD.ink, '#e6e8eb'),
        'light=' + dL.bg + '/' + dL.ink + ' · dark=' + dD.bg + '/' + dD.ink);
      check('F9c 输入缺失 / 不可解析 ⇒ 返回 null，交给样式表缺省兜底（不写脏值）',
        wePopupRowPair('') === null && wePopupRowPair(undefined) === null && wePopupRowPair('rgba(0,0,0,.5)') === null);
      // 负对照：短路掉"对比度约束"（一律给浅基色 = 只认墨色、不校验）必须被同一条网格判红。
      const naiveWorst = Math.min(...INKS.map(([, ink]) => contrast(hex2rgb('#ffffff'), hex2rgb(ink))));
      check('negative control F9-1: 不做钳制（一律给 #ffffff 行底）在纯白墨上会被同一条网格判红',
        naiveWorst < 4.5, 'naive worst=' + naiveWorst.toFixed(2) + ':1');
    }
  }

  // ── F10 (#164 / P1)：选中行的墨 = 纯白 / 纯黑两支里**实算对比度更大**的那支 ─────────
  // 旧版（白 vs #0f1115 对比度取大）在九档采样面上全绿，但连续色域最差只有 ≈4.35:1
  // （accent #de3c42、灰阶 #797979）—— 判据的**采样面**有缺口，不是实现侥幸达标。
  // 现在换成**连续 + 自适应**网格：256 灰阶 + 6³ 粗立方 + （每一级取当前最差点）邻域
  // 逐级细化 ±51 → ±17 → ±5 → ±1，门限 4.5。纯白/纯黑两支的等点在 L≈0.1791、比值
  // ≈4.58 ⇒ 「取大」自带 4.58:1 的全局下界，细化网格必须落在与之相符的位置。
  // 判据从**产物**里抽出 weCheckedRowInk 复算；负对照同时复刻两种旧实现（#0f1115 取大、
  // 0.45 阈值），并用同一条网格证明它们判红 —— 先红后绿的那条红就是 F10-1。
  {
    const fnStart = SRC.indexOf('function weCheckedRowInk(');
    let fnSrc = null;
    if (fnStart >= 0) {
      let depth = 0;
      for (let i = fnStart; i < SRC.length; i++) {
        const ch = SRC[i];
        if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { fnSrc = SRC.slice(fnStart, i + 1); break; } }
      }
    }
    const weCheckedRowInk = fnSrc ? new Function('return (' + fnSrc + ')')() : null;
    const usable10 = typeof weCheckedRowInk === 'function';
    check('F10 选中行墨函数随产物交付且可独立复算', usable10);
    if (usable10) {
      const hexOf = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      const clamp255 = (v) => Math.max(0, Math.min(255, v));
      const neighborhood = (hex, step) => {
        const n = parseInt(hex.slice(1), 16);
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        const out = [];
        for (const dr of [-step, 0, step]) for (const dg of [-step, 0, step]) for (const db of [-step, 0, step]) {
          out.push(hexOf(clamp255(r + dr), clamp255(g + dg), clamp255(b + db)));
        }
        return out;
      };
      // ① 连续面：全 256 灰阶（等点 L≈0.1791 落在灰阶上，是最差候选所在的脊）
      // ② 粗立方：**16 级/通道 = 4096 点**（与独立复核方用的同一张网格，结论可直接对号）
      // ③ 自适应细化：每级取当前最差点、按该级步长的 3³ 邻域加深（去重后并进网格）
      const seen = new Set();
      const grid = [];
      const push = (acc) => { if (!seen.has(acc)) { seen.add(acc); grid.push(acc); } };
      for (let i = 0; i < 256; i++) push(hexOf(i, i, i));
      for (let r = 0; r < 16; r++) for (let g = 0; g < 16; g++) for (let b = 0; b < 16; b++) push(hexOf(r * 17, g * 17, b * 17));
      const ratioOf = (acc, ink) => (ink ? contrast(hex2rgb(acc), hex2rgb(ink)) : 0);
      for (const step of [51, 17, 5, 1]) {
        let worstAcc = grid[0], worstRatio = Infinity;
        for (const acc of grid) {
          const r = ratioOf(acc, weCheckedRowInk(acc));
          if (r < worstRatio) { worstRatio = r; worstAcc = acc; }
        }
        for (const acc of neighborhood(worstAcc, step)) push(acc);
      }
      const rows = grid.map((acc) => {
        const ink = weCheckedRowInk(acc);
        return { acc, ink, ratio: ratioOf(acc, ink) };
      });
      const worst = rows.reduce((a, b) => (a.ratio <= b.ratio ? a : b));
      check('F10a 连续/自适应网格上选中行墨都是黑/白且对比度 ≥4.5:1', worst.ratio >= 4.5,
        '网格 ' + grid.length + ' 档 · 最差 ' + worst.acc + ' vs ' + worst.ink + ' = ' + worst.ratio.toFixed(3) + ':1'
        + ' · 低于 4.5 的档数 ' + rows.filter((r) => r.ratio < 4.5).length);
      check('F10a-2 两支只出纯黑 / 纯白（不得再混进有色深墨 #0f1115）',
        rows.every((r) => r.ink === '#ffffff' || r.ink === '#000000'),
        '不同取值 ' + [...new Set(rows.map((r) => r.ink))].join(' / '));
      check('F10b 输入缺失 / 不可解析 ⇒ 返回 null，交给样式表缺省兜底（不写脏值）',
        weCheckedRowInk('') === null && weCheckedRowInk(undefined) === null && weCheckedRowInk('rgba(0,0,0,.5)') === null);
      // F10c：兜底**只在 accent 解析不出、JS 没写值**时可达 —— 那一档填充同时落回缺省
      // #4f8cff。两条硬要求：① 兜底墨必须**等于 JS 对缺省填充的判决**（同一套择优逻辑，
      // 不许写死一个"看起来够深"的墨 —— 曾经的 #0f1115 就是这样漏过了）；② 兜底对过红线。
      const checkedCss = (CSS.match(/select option:checked\s*\{[^}]*\}/) || [''])[0];
      const fbFill = /var\(--we-accent-src,\s*(#[0-9a-fA-F]{6})\)/.exec(checkedCss);
      const fbInk = /var\(--we-popup-row-checked-ink,\s*(#[0-9a-fA-F]{6})\)/.exec(checkedCss);
      const fbInkHex = fbInk ? fbInk[1].toLowerCase() : null;
      const fbFillHex = fbFill ? fbFill[1].toLowerCase() : null;
      check('F10c 缺省兜底墨 = JS 对缺省填充的判决（兜底不得落回固定 #0f1115，也不得与其不一致）',
        !!fbInkHex && !!fbFillHex && fbInkHex === weCheckedRowInk(fbFillHex),
        'CSS 兜底对 ' + fbFillHex + ' × ' + fbInkHex + ' · JS 判决 ' + (fbFillHex ? weCheckedRowInk(fbFillHex) : '-'));
      const fbRatio = (fbFillHex && fbInkHex) ? contrast(hex2rgb(fbFillHex), hex2rgb(fbInkHex)) : 0;
      check('F10c-2 样式表缺省兜底对也 ≥4.5:1', fbRatio >= 4.5, '缺省对 = ' + fbRatio.toFixed(2) + ':1');
      // 负对照 F10-1：**先红后绿的那条红** —— 复刻 PR #203 原实现（白 vs #0f1115 取大）。
      const ratioScalar = (a, b) => (a > b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05));
      const lumOf = (hex) => lum(hex2rgb(hex));
      const armInkOf = (acc, armHex) => {
        const l = lumOf(acc);
        return ratioScalar(1, l) >= ratioScalar(lum(hex2rgb(armHex)), l) ? '#ffffff' : armHex;
      };
      const worstOver = (list, armHex) => Math.min(...list.map((acc) => ratioScalar(lumOf(acc), lumOf(armInkOf(acc, armHex)))));
      const oldWorst = worstOver(grid, '#0f1115');
      check('negative control F10-1: 旧实现（白 vs #0f1115 取大，PR #203 原样）会被同一条网格判红',
        oldWorst < 4.5, 'old worst=' + oldWorst.toFixed(4) + ':1');
      // 负对照 F10-1b：暗臂的**临界值**也得判红。#0a0a0a 是"看着够深"的合理候选，但全局
      // 最差 = 等点比值 = 1.05/(L*+0.05)，要 ≥4.5 必须暗臂 Lin ≤ 0.001852 ⇒ #0a0a0a
      // (Lin≈0.00278) 只有 4.4495，仍差 0.05。这条钉住"暗臂必须真的是纯黑"。
      const nearWorst = worstOver(grid, '#0a0a0a');
      check('negative control F10-1b: 暗臂只放到 #0a0a0a（Lin≈0.0028，看着够深）仍会被同一条网格判红',
        nearWorst < 4.5, '#0a0a0a worst=' + nearWorst.toFixed(4) + ':1');
      // 负对照 F10-2：更早的 0.45 阈值口径（复审补丁前）也在这条网格上判红。
      const inkByThreshold = (acc) => (lumOf(acc) > 0.45 ? '#0f1115' : '#ffffff');
      const naiveWorst10 = Math.min(...grid.map((acc) => ratioScalar(lumOf(acc), lumOf(inkByThreshold(acc)))));
      check('negative control F10-2: 沿用按钮那条 0.45 阈值（中亮度 accent 上给白字）会被同一条网格判红',
        naiveWorst10 < 4.5, 'naive worst=' + naiveWorst10.toFixed(2) + ':1');
      // 负对照 F10-3：网格自身有牙 —— 旧版 F10 的**九档手挑采样面**对旧实现是**漏判**的
      //（那九档最差 4.72:1 ⇒ 全绿）。这条钉住"采样面也是判据的一部分"：谁把网格缩回
      // 采样面，F10-1 的红就没了，而这条会立刻指出缩回去等于漏判。
      const nineDeck = ['#4f8cff', '#3366cc', '#1a237e', '#0b1020', '#000000', '#7f7f7f', '#ffffff', '#ffcf4d', '#f5d76e'];
      const oldWorstNine = worstOver(nineDeck, '#0f1115');
      check('negative control F10-3: 旧的九档采样面对旧实现漏判（该面最差 ≥4.5 ⇒ 全绿）—— 采样面必须连续',
        oldWorstNine >= 4.5, '旧实现九档最差=' + oldWorstNine.toFixed(2) + ':1');
    }
  }

  // ── F11 内置预设的 themeColors（light）必须在浅色面板上达到 AA（#276）─────────
  // 字体集的 themeColors 会被写进宿主 --dsw-alias-label-*（影响所有原生插件的说明文字）。
  // 预设此前 light/dark 写同一组亮色（#fafafa / #75e6f5 / #2de8eb …）⇒ 浅色主题下
  // 原生界面说明文字对比度只有 1.08–1.34:1（实测背景 #ecf1fc）。本条对**每个**内置预设
  // 的 light 值判 ≥4.5:1，防止同类漂移再回来；dark 值不判（深色底另有背景）。
  {
    const PANEL_BG = '#ecf1fc';
    const relLum = (hex) => {
      const rgb = hex2rgb(hex).map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    };
    const contrast = (a, b) => {
      const [hi, lo] = relLum(a) >= relLum(b) ? [relLum(a), relLum(b)] : [relLum(b), relLum(a)];
      return (hi + 0.05) / (lo + 0.05);
    };
    const presetDir = new URL('../lib/glass-presets/', import.meta.url);
    const names = readdirSync(presetDir).filter((f) => f.endsWith('.json'));
    const bad = [];
    let seenPresets = 0;
    for (const name of names) {
      let doc;
      try { doc = JSON.parse(readFileSync(new URL(name, presetDir), 'utf8')); } catch { continue; }
      const colors = doc && doc.assets && doc.assets.font && doc.assets.font.values
        && doc.assets.font.values.themeColors;
      if (!colors || typeof colors !== 'object') continue;
      seenPresets += 1;
      for (const [role, pair] of Object.entries(colors)) {
        if (!pair || typeof pair.light !== 'string' || !/^#[0-9a-f]{6}$/i.test(pair.light)) continue;
        const r = contrast(pair.light, PANEL_BG);
        if (r < 4.5) bad.push(name + ':' + role + '=' + pair.light + ' (' + r.toFixed(2) + ':1)');
      }
    }
    check('F11 内置预设的 themeColors.light 在浅色面板上达到 AA 4.5:1（#276）',
      seenPresets >= 2 && bad.length === 0,
      'presets=' + seenPresets + (bad.length ? ' · ' + bad.join('; ') : ' · 全部达标'));
    // 负对照：同一判据喂"旧作者自用亮色"必须判红（证明判据有牙）。
    const legacy = ['#fafafa', '#75e6f5', '#2de8eb'].map((v) => contrast(v, PANEL_BG));
    check('F11 negative control: 旧的作者自用亮色会被同一条阈值判红',
      legacy.every((r) => r < 4.5), legacy.map((r) => r.toFixed(2) + ':1').join(' / '));
  }

  // ── F11b 内置预设的 themeColors（dark）必须在深色面板上达到 AA（#276 的另一半）──
  // themeColors 是**成对**注册给宿主 `overrideTokens({ light, dark })` 的：宿主按当前
  // colorScheme 取哪一套，`themeDarkSeparate` 只决定面板能否单独编辑深色列。所以
  // 「浅色档预设把 dark 列原样抄成深字」不会被面板挡住，但用户切回深色 / 跟随外观后
  // 正文会压在深底上 —— 实测 primary 在 #14161a 上只有 1.15:1，正是 #520 的反向。
  {
    const PANEL_BG_DARK = '#14161a';
    const dir = new URL('../lib/glass-presets/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    const bad = [];
    let seenPresets = 0;
    for (const name of files) {
      let doc;
      try { doc = JSON.parse(readFileSync(new URL(name, dir), 'utf8')); } catch { continue; }
      const colors = doc && doc.assets && doc.assets.font && doc.assets.font.values
        && doc.assets.font.values.themeColors;
      if (!colors || typeof colors !== 'object') continue;
      seenPresets += 1;
      for (const [role, pair] of Object.entries(colors)) {
        if (!pair || typeof pair.dark !== 'string' || !/^#[0-9a-f]{6}$/i.test(pair.dark)) continue;
        const r = contrast(hex2rgb(pair.dark), hex2rgb(PANEL_BG_DARK));
        if (r < 4.5) bad.push(name + ':' + role + '=' + pair.dark + ' (' + r.toFixed(2) + ':1)');
      }
    }
    check('F11b 内置预设的 themeColors.dark 在深色面板上达到 AA 4.5:1（#276 的另一半）',
      seenPresets >= 2 && bad.length === 0,
      'presets=' + seenPresets + (bad.length ? ' · ' + bad.join('; ') : ' · 全部达标'));
    // 负对照：把浅色档的深字原样填进 dark 列必须判红（证明判据有牙）。
    const legacyDark = ['#2b211c', '#6e5a4e'].map((v) => contrast(hex2rgb(v), hex2rgb(PANEL_BG_DARK)));
    check('F11b negative control: 深字填进 dark 列会被同一条阈值判红',
      legacyDark.every((r) => r < 4.5), legacyDark.map((r) => r.toFixed(2) + ':1').join(' / '));
  }

  // ── I: 对话区薄纱（chatVeil）：常驻可调的整列承载面，0 = 现状 ─────────────
  // 两条失败路线（描边糊 / 按需开关边缘突兀）之后选的第三条：不是"失败时才出现"的
  // 补丁，而是用户自己调的常驻薄纱。0 时权重为 0 ⇒ 与接线前逐字节一致。
  {
    // #531：薄纱拆成两条独立规则（滚动容器 / 会话头各一条）——会话头那条的 subject 是
    // header，不在消息更新的祖先链上；两条声明必须逐字同源。
    const veilDecl = 'background-color:\\s*color-mix\\(in srgb,\\s*var\\(--we-chat-veil-base\\)\\s*calc\\(var\\(--we-chat-veil, 0\\) \\* 100%\\),\\s*transparent\\)';
    const scrollVeil = new RegExp('body\\[data-we-wallpaper\\] \\[data-conversation-scroll\\]\\s*\\{\\s*' + veilDecl).test(CSS);
    const headerVeil = new RegExp('body\\[data-we-wallpaper\\] header:has\\(\\[data-conversation-tabs\\]\\)\\s*\\{\\s*' + veilDecl).test(CSS);
    check('I1 对话区薄纱只挂壁纸门、用可调权重（0 = 完全透明，等于接线前）',
      scrollVeil && headerVeil, 'scroll=' + scrollVeil + ' header=' + headerVeil);
    const writes = /if \(Number\(selection\.chatVeil\) > 0\) s\.setProperty\("--we-chat-veil"/.test(SRC);
    const removes = /else s\.removeProperty\("--we-chat-veil"\)/.test(SRC)
      && /s\.removeProperty\("--we-chat-veil"\);/.test(SRC);
    check('I2 变量由 applyEffects 按值写出、0 时整份撤掉（不留恒 0 的 paint 层）',
      writes && removes, 'write=' + writes + ' remove=' + removes);
    const def = /chatVeil: 0,/.test(SRC);
    const kind = /chatVeil: \{ kind: 'num', min: 0, max: 90 \}/.test(SRC);
    check('I3 默认 0（关闭 = 与接线前一致）、量程 0–90', def && kind,
      'default=' + def + ' kind=' + kind);
    // 负向钉死：不许再有"固定舞台薄纱"用 !important 盖住用户滑杆（prismux 2c 回归）。
    check('I4 浅/深主题不得再用固定薄纱覆盖 chatVeil', !/--we-stage-readability-veil/.test(CSS),
      /--we-stage-readability-veil/.test(CSS) ? '固定薄纱仍在' : '固定薄纱已移除');
    // 基色必须是按明暗主题的中性底：取玻璃染色（--we-readability-base/--we-surface-tint-*）
    // 时，浅色模式会拿到用户的深色玻璃色 ⇒ 薄纱变黑（实测）。
    const lightBase = /body\[data-we-wallpaper\] \{\s*--we-chat-veil-base: #f8fafc;/.test(CSS);
    const darkBase = /body\[data-we-wallpaper\]\[data-ds-dark-theme\] \{\s*--we-chat-veil-base: #0e1118;/.test(CSS);
    const notTint = !/--we-chat-veil-base: var\(--we-readability-base/.test(CSS);
    check('I5 薄纱基色按明暗主题固定，不取玻璃染色', lightBase && darkBase && notTint,
      'light=' + lightBase + ' dark=' + darkBase + ' notTint=' + notTint);
  }

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (failed.length === 0
    ? 'ALL READABILITY FLOOR CHECKS PASSED'
    : failed.length + ' CHECK(S) FAILED'));
  process.exit(failed.length === 0 ? 0 : 1);
}

try {
  main();
} catch (err) {
  console.error('TEST ERROR:', err && err.stack ? err.stack : err);
  process.exit(1);
}
