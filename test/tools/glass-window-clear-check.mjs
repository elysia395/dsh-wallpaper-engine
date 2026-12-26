/**
 * #508 设置窗透明底色的契约检查。
 *
 * 从 `test/verify-client.mjs` 原样搬出：该文件是 8k 行的验证单体，这条检查只读
 * 设置 schema、源码与玻璃 CSS，不依赖 verify-client 的内存 DSH 夹具，适合独立成段。
 * 入口仍由 `verify-client.mjs` 调用；目录放 `test/tools/` 是让 guard-targets 按
 * 「经判据助手读」归属它读取的模块（见 docs/GUARD-MAP.md）。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function runGlassWindowClearChecks() {
  const check = (ok, message) => assert.ok(ok, message);
  const schemaSrc = readFileSync(new URL("../../lib/settings-schema.js", import.meta.url), "utf8");
  check(/glassSettingsWindowClear:\s*false,/.test(schemaSrc), "#508：glassSettingsWindowClear 默认必须为 false");
  check(/glassSettingsWindowClear:\s*\{\s*kind:\s*'bool'\s*\}/.test(schemaSrc), "#508：kind 必须为 bool，缺键值由 DEFAULTS=false 提供");

  const pickerCompSrc = readFileSync(new URL("../../src/client/picker-component.js", import.meta.url), "utf8");
  check(pickerCompSrc.includes("onGlassSettingsWindowClear")
    && pickerCompSrc.includes("onGlassSettingsCardsClear")
    && !pickerCompSrc.includes("data-we-settings-window-clear"),
    "#508：WallpaperPicker 传递两个透明回调；透明设置窗不再绑在 .we-picker 属性上（否则切页失效）");

  const qpSrc = readFileSync(new URL("../../src/ui/quick-panel.js", import.meta.url), "utf8");
  check(qpSrc.includes('"onGlassSettingsWindowClear"') && qpSrc.includes('"onGlassSettingsCardsClear"'),
    "#508：两个透明开关仍是设置页专属，侧栏档 ctx 占位表必须包含它们的回调");

  const appSrc = readFileSync(new URL("../../src/panel-tabs/appearance.js", import.meta.url), "utf8");
  check(!appSrc.includes('weT("透明设置卡片")') && !appSrc.includes('weT("透明设置窗底色")'),
    "#508：两个透明开关不得继续留在主题配色页顶部");

  const gpSrc = readFileSync(new URL("../../packages/glass/src/glass-panel.js", import.meta.url), "utf8");
  const compactAt = gpSrc.indexOf("const renderCompactAdvRows =");
  const legacyAt = gpSrc.indexOf("// ── 底部默认收起的高级与兼容抽屉");
  const compactAdvSrc = compactAt >= 0 ? gpSrc.slice(compactAt, legacyAt) : "";
  const legacyAdvSrc = legacyAt >= 0 ? gpSrc.slice(legacyAt) : "";
  const countOf = (src, literal) => src.split(literal).length - 1;
  check(compactAt >= 0 && legacyAt > compactAt
    && countOf(compactAdvSrc, 'weT("透明设置卡片")') === 1
    && countOf(compactAdvSrc, 'weT("透明设置窗底色")') === 1
    && countOf(legacyAdvSrc, 'weT("透明设置卡片")') === 1
    && countOf(legacyAdvSrc, 'weT("透明设置窗底色")') === 1,
    "#508：两个透明开关必须同时进入分段与兼容两条「高级与兼容」渲染路径");
  check(compactAdvSrc.indexOf('weT("透明设置卡片")') >= 0
    && compactAdvSrc.indexOf('weT("透明设置卡片")') < compactAdvSrc.indexOf('weT("透明设置窗底色")')
    && compactAdvSrc.indexOf('weT("透明设置窗底色")') < compactAdvSrc.indexOf('weT("设置窗遮罩模糊")'),
    "#508：高级与兼容中先「透明设置卡片」、再「透明设置窗底色」、再接遮罩控制");
  check(/const clearSwitchesOn\s*=\s*!sidebarSurface[\s\S]{0,120}ctx\.themeMode === "glass"[\s\S]{0,80}ctx\.skinThemePaused !== true/
    && /const canClearCards\s*=\s*clearSwitchesOn[\s\S]{0,80}typeof onGlassSettingsCardsClear === "function"/
    && /const canClearWindow\s*=\s*clearSwitchesOn[\s\S]{0,80}typeof onGlassSettingsWindowClear === "function" && !settingsWindowNative/
    && /const settingsWindowNative\s*=\s*\(\(sel\.glassSurfacePolicy \|\| \{\}\)\["settings-window"\] \|\| "auto"\) === "native"/.test(gpSrc),
    "#508：两个开关只在玻璃模式设置页显示；设置窗口策略为「保留原生」时不得画「透明设置窗底色」");
  check(gpSrc.includes('hint: clearCardsHint') && gpSrc.includes('clearWindowHint')
    && gpSrc.includes("不改宿主遮罩") && gpSrc.includes("遮罩深浅与模糊由下方两项独立控制"),
    "#508：两个透明开关的提示必须沿用同一份文案，并明确设置窗底色不控制遮罩");

  const glassCss = readFileSync(new URL("../../packages/glass/src/glass-css.js", import.meta.url), "utf8");
  const bodyHeader = 'body[data-we-glass-page][data-we-glass-window]:not([data-we-glass-fallback])[data-we-settings-window-bg-clear]';
  const dlgHeader = bodyHeader + ' [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  check(!glassCss.includes("data-we-settings-window-mask-clear"),
    "#508：设置窗底色规则不得再使用历史 mask-clear 镜像名（它已经不控制遮罩）");

  // 解耦的核心：遮罩只由 --we-mask-strength 控制，透明设置窗底色的规则绝不能碰 --dsw-alias-bg-mask-1。
  const maskDecls = [...glassCss.matchAll(/--dsw-alias-bg-mask-1\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  check(maskDecls.length === 2 && maskDecls.every((v) => v.includes("--we-mask-strength")),
    "#508：--dsw-alias-bg-mask-1 只允许由遮罩浓度驱动，透明设置窗底色不得写 transparent 覆盖遮罩");
  check(!glassCss.includes(bodyHeader + " {"),
    "#508：透明设置窗底色不得再有 body 级遮罩规则");

  check(glassCss.includes(dlgHeader + " {")
    && glassCss.includes("--dsw-alias-bg-layer-1: transparent;")
    && glassCss.includes("--dsw-alias-bg-layer-2: transparent;")
    && glassCss.includes("--dsw-alias-bg-layer-3: transparent;")
    && glassCss.includes("--we-optics-bg: none;")
    && glassCss.includes(dlgHeader + "::before {")
    && glassCss.includes("background-color: transparent;")
    && glassCss.includes("background-image: none;"),
    "#508：设置窗清除规则必须清零自身的底色层、optics 遮纱与 ::before 渐变");
  check(!glassCss.includes(".we-picker[data-we-settings-window-clear]"),
    "#508：设置窗透明规则不得依赖 .we-picker（切到其它设置页 .we-picker 会卸载）");

  // 判据要有牙：真正让功能成立的是新规则（0,7,1）顺序无关地压过基础浅/深两条
  //（0,3,1）/（0,4,1）。基础规则哪天加一个 :has()/:not()，功能会静默失效，
  // 上面的字符串判据仍会全绿 —— 所以这里直接算特异性，并配一条负对照。
  const baseLightHeader = 'body[data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  const baseDarkHeader = 'body[data-ds-dark-theme][data-we-glass-window] [role="dialog"]:has([data-slot="settings.section"]):where([data-we-surface-runtime="settings-window"])';
  check(glassCss.includes(baseLightHeader + " {") && glassCss.includes(baseDarkHeader + " {"),
    "#508：基础浅/深设置窗规则必须仍在（特异性对照的锚点）");

  const specCmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const specificityOf = (selector) => {
    let s = String(selector).replace(/:where\([^()]*\)/g, "");
    let ids = 0, classes = 0, elements = 0;
    // :has / :not / :is 取参数里最高的一条（与 CSS 规范一致）。
    s = s.replace(/:(has|not|is)\(([^()]*)\)/gi, (m, kind, arg) => {
      const best = arg.split(",").map(specificityOf).sort(specCmp).pop() || [0, 0, 0];
      ids += best[0]; classes += best[1]; elements += best[2];
      return "";
    });
    ids += (s.match(/#[\w-]+/g) || []).length;
    classes += (s.match(/\[[^\]]*\]/g) || []).length;
    s = s.replace(/\[[^\]]*\]/g, "");
    classes += (s.match(/\.[\w-]+/g) || []).length;
    classes += (s.match(/:(?!:)[a-z-]+/gi) || []).length;
    elements += (s.match(/(?:^|[\s>+~])([a-z][\w-]*)/gi) || []).length;
    return [ids, classes, elements];
  };
  const newSpec = specificityOf(dlgHeader);
  const lightSpec = specificityOf(baseLightHeader);
  const darkSpec = specificityOf(baseDarkHeader);
  check(specCmp(newSpec, lightSpec) > 0 && specCmp(newSpec, darkSpec) > 0,
    "#508：新规则特异性必须严格大于基础浅/深两条（否则底色清不掉，且无任何报错）");

  const weakenedHeader = dlgHeader
    .replace("[data-we-settings-window-bg-clear]", "")
    .replace(":not([data-we-glass-fallback])", "");
  check(!(specCmp(specificityOf(weakenedHeader), darkSpec) > 0),
    "#508 负对照：把选择器削弱后（去掉开关的 body 标记与回退排除）特异性判据必须判红");

  const hotSrc = readFileSync(new URL("../../packages/glass/src/glass-hot-dom.js", import.meta.url), "utf8");
  check(hotSrc.includes('"data-we-settings-window-bg-clear"')
    && !hotSrc.includes("data-we-settings-window-mask-clear")
    && !hotSrc.includes("weHotSettingsMaskOn"),
    "#508：玻璃热路径镜像必须使用底色语义的 bg-clear 名称");
  console.log("#508 液态玻璃设置窗透明底色（只清自身底色）契约: ok");
}
