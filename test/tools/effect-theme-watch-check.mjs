/**
 * #159① / #194②：宿主切换深浅色时 effects.js 的主题观察者必须当场重算并写回衬底。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度），自带 MutationObserver /
 * with 挂载台；由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';

export function runEffectThemeWatchChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── #159①：宿主切深浅主题后，淡出底色缓存必须被清掉（行为级）────────────────────
// 事故：`--we-wallpaper-fade-bg` 是 .we-layer 那块 z-index −2 衬底的底色（透明底色会让
// backdrop-filter 失效，所以必须垫一个实色），而它的解析结果缓存在 effects.js 的
// `lastFadeBg` 里、**只在 applyEffects 被调用时**重算。宿主切主题（翻转 body 的
// data-ds-dark-theme）不会调用我们，本仓唯一的主题订阅（theme-follow）由开关门控、
// 默认关 ⇒ 缓存停在旧主题的底色上，而它给**每一面玻璃**当衬底 ⇒ 整页被染成过期色。
// 判据走真 src/effects.js（与上面那条拖动档判据同一个 with 挂载台），四件：
//   ① 观察者真的挂在 body 上、只认 data-ds-dark-theme、且幂等（只挂一个）；
//   ② 负对照：翻转属性但**不派发** ⇒ 拖动档仍旧值（证明缓存确实是黏的，判据不是空转）；
//   ③ 派发之后拖动档必须拿到新主题的底色；
//   ④ clearEffects 必须断开（否则卸载后观察者留在宿主 DOM 上）。
{
  const fxSrc = readFileSync(new URL('../../src/effects.js', import.meta.url), 'utf8');
  const fxProps = [];
  const fxBody = {
    style: { setProperty: (k, v) => fxProps.push(k + '=' + v), removeProperty: (k) => fxProps.push('-' + k) },
    _attrs: new Set(),
    setAttribute(k) { this._attrs.add(k); },
    removeAttribute(k) { this._attrs.delete(k); },
    hasAttribute(k) { return this._attrs.has(k); },
    offsetHeight: 1,
  };
  const fxObservers = [];
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; this.disconnected = false; fxObservers.push(this); }
    observe(target, opts) { this.target = target; this.opts = opts; }
    disconnect() { this.disconnected = true; }
  }
  const fxTarget = {
    selection: {
      scrim: 0, wallpaperOpacity: 40, accent: '#4f8cff', glassColor: '#ffffff', glassAlpha: 0,
      blur: 0, border: 0, fontCustom: false, caretColor: '', sidebarBlur: 0, sidebarAlpha: 0,
      sidebarColor: '#ffffff', sidebarContentAlpha: 0, sidebarContentColor: '', sidebarGlass: true,
      glassWindow: false, wallpaperBlur: 0, backgroundBrightness: 100, backgroundContrast: 100,
      backgroundSaturate: 100, objectFit: 'cover', flip: false,
    },
    document: {
      body: fxBody,
      getElementById: () => null,
      createElement: () => ({ style: {}, dataset: {} }),
      head: { appendChild: () => {} },
    },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    MutationObserver: FakeMutationObserver,
    GLASS_SATURATE: 1.3, SCRIM_ID: 'we-scrim', LAYER_ID: 'we-layer',
    adapterCaps: () => ({ target: 'plain-browser' }),
    detectMicaSupport: () => true, detectSoftwareRender: () => false,
    useLegacySaturateCoupling: () => false,
    weClampSurfaceColor: (hex) => hex,
    snapshotHostFontDefaults: () => {}, applyComponentFonts: () => {}, removeFontStyles: () => {},
    removeComponentFonts: () => {}, applyCaretStyles: () => {}, removeCaretStyles: () => {},
    syncSceneAudio: () => {},
  };
  const fxScope = new Proxy(fxTarget, {
    has: (t, k) => (k in t) || !(k in globalThis),
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: () => true,
  });
  const fxMod = new Function('__scope',
    'with (__scope) { ' + stripExportBlocks(fxSrc) + '\nreturn { applyEffects, clearEffects }; }')(fxScope);
  // 只走**拖动档**：那是唯一读缓存的路径（抬手档无论如何都会重算）。
  const liveFadeBg = () => {
    fxProps.length = 0;
    fxMod.applyEffects({ live: true });
    return fxProps.filter((p) => p.startsWith('--we-wallpaper-fade-bg=')).pop();
  };
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#ffffff', '冷启动（无暗色属性）的衬底 = 纯白');
  const watch = fxObservers[0];
  check(fxObservers.length === 1 && watch && watch.target === fxBody
    && JSON.stringify(watch.opts) === JSON.stringify({ attributes: true, attributeFilter: ['data-ds-dark-theme'] }),
    '#159①：切主题的失效观察者必须挂在 body 上且只认 data-ds-dark-theme —— 实测 '
    + fxObservers.length + ' 个 / ' + JSON.stringify(watch && watch.opts));
  fxBody.setAttribute('data-ds-dark-theme');
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#ffffff',
    '负对照：属性翻转但观察者没回调时，拖动档必须仍拿旧值（否则这条判据测的就不是缓存失效）');
  assert.equal(fxObservers.length, 1, '观察者只许挂一次（幂等）：实测 ' + fxObservers.length);
  watch.cb([{ type: 'attributes' }]);
  assert.equal(liveFadeBg(), '--we-wallpaper-fade-bg=#000000',
    '#159①：切到深色后拖动档必须重算到 #000000（缓存被失效）');
  // ── #194②：宿主切深浅色时**必须当场重算并写回**，只"失效"是不够的 ────────────────
  // 用户口径（issue #194 第二条）：切深浅色后只有插件自己的浮层跟上（它们的取色走 CSS 的
  // `body[data-ds-dark-theme]` 孪生、浏览器自己换），**主页面**要"点进设置随便切一个项目"
  // 才跟着变 —— 因为主页面那层玻璃等的是这条衬底变量，而"只失效"的语义就是"等下一次
  // applyEffects"，而那次永远由用户改设置触发。
  // 判据（唯一真源）：把"主题翻转"喂给一个观察者，看它有没有把新值写到 body 上。
  const backdropWrittenOnFlip = (w) => {
    fxProps.length = 0;
    w.cb([{ type: 'attributes' }]);
    return fxProps.filter((p) => p.startsWith('--we-wallpaper-fade-bg=')).pop();
  };
  assert.equal(backdropWrittenOnFlip(watch), '--we-wallpaper-fade-bg=#000000',
    '#194②：切深浅色 ⇒ 观察者必须**当场**重算并写回衬底（只清缓存 = 症状本身）');
  // 负对照：同一个判据喂给"只失效、不重算"的旧观察者 ⇒ 一个字节都不许写。
  const legacyWatch = new FakeMutationObserver(() => { /* #159① 旧行为：只清缓存 */ });
  assert.equal(backdropWrittenOnFlip(legacyWatch), undefined,
    'negative control: 只失效不重算的旧观察者必须被这条判据判出（它确实一个字节都没写）');
  fxMod.clearEffects();
  check(watch.disconnected, '#159①：clearEffects 必须断开主题观察者（否则卸载后它还挂在宿主 DOM 上）');
  // 装置自检（**不是**产品判据）：上一条断言的是桩的标志位，只有先证明"没调过 disconnect 的
  // 观察者不会被判成已断开"，上一条才可能是假的（DEV-GUIDE §4.7 约定 8：判据被中和时必须变红）。
  const neverDisconnected = new FakeMutationObserver(() => {});
  neverDisconnected.observe(fxBody, {});
  check(neverDisconnected.disconnected === false,
    'negative control: 没调 disconnect 的观察者不许判成已断开');
}
}
