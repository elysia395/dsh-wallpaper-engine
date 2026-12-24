/**
 * #500 设置页滚动条与底部下滚提示的契约检查。
 *
 * 从 `test/verify-client.mjs` 原样搬出。仅依赖调用方传入的 React 最小桩与本文件的
 * source 读取；入口仍由 verify-client 在原位置调用，保持判据顺序与输出不变。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function runSettingsScrollChecks(React) {
  const check = (ok, message) => assert.ok(ok, message);
  const settingsCss = readFileSync(new URL("../../src/styles/settings.js", import.meta.url), "utf8");
  check(settingsCss.includes("[data-we-settings-scroller=\"1\"]")
    && settingsCss.includes("[data-we-settings-scroller=\"1\"]::-webkit-scrollbar-thumb"),
    "#500：设置页滚动容器必须声明可见滚动条样式");
  check(settingsCss.includes(".we-picker__scroll-cue") && settingsCss.includes(".we-picker__scroll-cue-btn"),
    "#500：必须包含粘性底部下滚提示条样式");

  const pickerCompSrc = readFileSync(new URL("../../src/client/picker-component.js", import.meta.url), "utf8");
  check(pickerCompSrc.includes("data-we-settings-scroller")
    && pickerCompSrc.includes("we-picker__scroll-cue-btn")
    && pickerCompSrc.includes("onScrollDownCue"),
    "#500：WallpaperPicker 必须绑定滚动容器探测与底部下滚提示按钮");

  // 行为级测试：模拟一个溢出的设置弹窗滚动容器，验证标记、提示显隐与点击下滚
  const scrollerListeners = {};
  const scrollerAttrs = {};
  const scroller = {
    scrollTop: 0,
    clientHeight: 400,
    scrollHeight: 960,
    scrollBy({ top }) { this.scrollTop += top; },
    setAttribute(k, v) { scrollerAttrs[k] = v; },
    removeAttribute(k) { delete scrollerAttrs[k]; },
    getAttribute(k) { return scrollerAttrs[k] || null; },
    addEventListener(ev, fn) { scrollerListeners[ev] = fn; },
    removeEventListener(ev) { delete scrollerListeners[ev]; },
    parentElement: null,
  };
  // 设置卡片可能短暂溢出，却不能滚动。若选中它，提示按钮和滚动条都会绑错节点。
  const card = { parentElement: scroller, clientHeight: 360, scrollHeight: 940, overflowY: "visible" };
  const rootEl = { parentElement: card };
  let resize;
  let scrollCueState = false;
  let cueUpdates = 0;
  let cleanupEffect = null;
  const withWinDoc = (cb) => {
    const savedWin = globalThis.window;
    const savedDoc = globalThis.document;
    globalThis.window = {
      getComputedStyle: (n) => ({ overflowY: n === scroller ? "auto" : n.overflowY }),
      addEventListener: (ev, cb) => { if (ev === "resize") resize = cb; },
      removeEventListener: () => {},
    };
    globalThis.document = { body: {}, documentElement: {} };
    try { return cb(); } finally {
      if (savedWin === undefined) delete globalThis.window; else globalThis.window = savedWin;
      if (savedDoc === undefined) delete globalThis.document; else globalThis.document = savedDoc;
    }
  };
  withWinDoc(() => {
    const m = /const \[canScrollDown, setCanScrollDown\] = React\.useState\(false\);\s*[\s\S]*?(React\.useEffect\(\(\) => \{[\s\S]*?\}, \[[\s\S]*?\]\);)\s*const onScrollDownCue = \(\) => \{([\s\S]*?)\};/.exec(pickerCompSrc);
    check(m, "#500：找不到滚动探测 effect 与 onScrollDownCue");
    const fn = new Function("React", "pickerRootRef", "settingsScrollerRef", "setCanScrollDown",
      "sel", "activeTab", "pickerAppearanceSubTab", "pickerFontOpen", "pickerUiColorOpen", "pickerDetailOpen", "pickerGlassUiOpen", "pickerGlassZonesOpen", "pickerCornersOpen", "pickerPresetsOpen",
      "let effectCleanup; const r = Object.assign({}, React, { useEffect: (cb) => { effectCleanup = cb(); } }); "
      + m[1].replace(/React\.useEffect/g, "r.useEffect")
      + "\nreturn { effectCleanup, onScrollDownCue: () => {" + m[2] + "} };");
    const out = fn(React, { current: rootEl }, { current: null }, (updater) => {
      cueUpdates++;
      scrollCueState = typeof updater === "function" ? updater(scrollCueState) : updater;
    }, { loaded: true, inventory: {}, pickerOpen: false }, "system", "theme", true, true, false, true, true, false, true);
    cleanupEffect = out.effectCleanup;
    assert.equal(scrollerAttrs["data-we-settings-scroller"], "1", "可见溢出的卡片不能截走外层滚动提示");
    card.overflowY = "clip";
    resize();
    assert.equal(scrollerAttrs["data-we-settings-scroller"], "1", "裁切溢出的卡片不能截走外层滚动提示");
    rootEl.parentElement = scroller;
    resize();
    assert.equal(cueUpdates, 1, "尺寸反馈没有改变提示状态时，不应继续调度 React 更新");
    assert.equal(scrollerAttrs["data-we-settings-scroller"], "1", '#500：溢出时必须在滚动容器上标记 data-we-settings-scroller="1"');
    assert.equal(scrollCueState, true, "#500：内容超出可视高度时必须显示下滚提示");
    out.onScrollDownCue();
    check(scroller.scrollTop > 0, "#500：点击下滚提示按钮必须推动滚动容器向下滚动");
    scroller.scrollTop = 560;
    scrollerListeners.scroll();
    assert.equal(scrollCueState, false, "#500：滚动到底部后下滚提示必须自动隐藏");
    assert.equal(cueUpdates, 2, "滚动到底部只提交一次隐藏");
    if (typeof cleanupEffect === "function") cleanupEffect();
    assert.equal(scrollerAttrs["data-we-settings-scroller"], undefined, "#500：卸载清理时必须移除滚动标记");
  });
  console.log("#500 设置页可见滚动条与底部下滚提示: ok");
}
