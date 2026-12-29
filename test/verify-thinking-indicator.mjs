#!/usr/bin/env node
/**
 * verify-thinking-indicator.mjs — 大肥鱼思考态（`src/ui/thinking-indicator.js`）
 * 新年限定词库与 `window.__prismuxSeasonalSceneBridge` 零耦合联动守卫。
 *
 * 守卫范围：
 *   ① 常态兜底：无季节桥 / 季节关闭 / 非新年季节与节日下，原样返回常规 15 条大肥鱼语录；
 *   ② 节庆切换：真实 `packages/seasonal` 桥切至 `festival:new-year` / `festival:spring-festival` 时
 *      自动切入对应新年大肥鱼贺岁语录，退回常态或卸载桥后自动还原；
 *   ③ DOM 热替换与完整还原：`[data-chat-running]` 可见文本与 `[data-shimmer-text]` 保留「，用时 X 秒…」
 *      后缀，跨常规 ↔ 春节 ↔ 元旦 ↔ 原生停用均不残留、不丢监听器；
 *   ④ 双语与防污染：中英文全部语录命中 `WE_I18N_EN_GLASS`，译文无中文，且不含宿主源前缀
 *      （`深度求索中` / `Deep diving` / `Thinking`）；
 *   ⑤ 负对照与容错：桥抛错或返回畸形快照时优雅回落常规语录，取消订阅后不再收到通知。
 *
 * Usage:  node test/verify-thinking-indicator.mjs
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCheck } from './tools/assert-harness.mjs';
import { stripExportBlocks } from './tools/js-text.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const { check, stats } = createCheck();

const thinkingSrc = stripExportBlocks(readFileSync(join(ROOT, 'src', 'ui', 'thinking-indicator.js'), 'utf8'));
const i18nGlassSrc = stripExportBlocks(readFileSync(join(ROOT, 'src', 'i18n', 'i18n-copy-glass.js'), 'utf8'));
const seasonalCode = [
  'packages/seasonal/src/seasonal/i18n.js',
  'packages/seasonal/src/seasonal/catalog-data.js',
  'packages/seasonal/src/seasonal/quotes-types.js',
  'packages/seasonal/src/seasonal/quotes-festival.js',
  'packages/seasonal/src/seasonal/quotes-term-a.js',
  'packages/seasonal/src/seasonal/quotes-term-b.js',
  'packages/seasonal/src/seasonal/quotes-resolver.js',
  'packages/seasonal/src/seasonal/calendar-engine.js',
  'packages/seasonal/src/seasonal/scene-bridge.js',
].map((rel) => readFileSync(join(ROOT, rel), 'utf8')).join('\n');

const WE_I18N_EN_GLASS = new Function(i18nGlassSrc + '; return WE_I18N_EN_GLASS;')();

function createFakeDom(initialLabel) {
  const attrs = new Map([['data-shimmer-text', initialLabel]]);
  const textNode = { nodeType: 3, nodeValue: initialLabel };
  const shimmerEl = {
    nodeType: 1,
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    setAttribute(k, v) { attrs.set(k, String(v)); },
  };
  const iconStyleProps = new Map();
  const iconAttrs = new Map();
  let insertedImg = null;
  const origIconBox = {
    nodeType: 1,
    style: {
      setProperty(k, v) { iconStyleProps.set(k, v); },
      removeProperty(k) { iconStyleProps.delete(k); },
    },
    setAttribute(k, v) { iconAttrs.set(k, String(v)); },
    removeAttribute(k) { iconAttrs.delete(k); },
    getAttribute(k) { return iconAttrs.has(k) ? iconAttrs.get(k) : null; },
    before(node) { insertedImg = node; },
  };
  const svgEl = { nodeType: 1, parentElement: origIconBox };
  const row = {
    nodeType: 1,
    closest() { return null; },
    querySelector(sel) {
      if (sel === 'svg') return svgEl;
      if (sel === 'img[data-we-thinking-icon]') return insertedImg;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-shimmer-text]') return [shimmerEl];
      return [];
    },
  };
  const doc = {
    hidden: false,
    documentElement: { nodeType: 1 },
    createElement(tag) {
      const elAttrs = new Map();
      const style = { setProperty() {} };
      return {
        tagName: tag.toUpperCase(),
        style,
        className: '',
        setAttribute(k, v) { elAttrs.set(k, String(v)); },
        getAttribute(k) { return elAttrs.has(k) ? elAttrs.get(k) : null; },
        addEventListener() {},
        remove() { if (insertedImg === this) insertedImg = null; },
      };
    },
    createTreeWalker() {
      let walked = false;
      return {
        nextNode() {
          if (walked) return null;
          walked = true;
          return textNode;
        },
      };
    },
    querySelectorAll(sel) {
      if (sel === '[data-chat-running]') return [row];
      if (sel.includes('data-we-thinking-icon')) return insertedImg ? [insertedImg] : [];
      if (sel === '[data-we-thinking-orig-icon]') return iconAttrs.has('data-we-thinking-orig-icon') ? [origIconBox] : [];
      return [];
    },
  };
  return {
    doc,
    getText: () => textNode.nodeValue,
    getShimmer: () => shimmerEl.getAttribute('data-shimmer-text'),
    hasImg: () => insertedImg !== null,
  };
}

function createHarness(initialLabel = '深度求索中，用时 12 秒…') {
  const listeners = new Map();
  let lang = 'zh';
  const fakeWindow = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(evt) {
      for (const fn of [...(listeners.get(evt.type) || [])]) fn(evt);
      return true;
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  };
  const dom = createFakeDom(initialLabel);
  const weT = (key) => (lang === 'en' ? (WE_I18N_EN_GLASS[key] || key) : key);
  const selection = {
    thinkingIndicatorEnabled: true,
    thinkingIndicatorMode: 'default',
    thinkingIndicatorSize: 36,
    thinkingIndicatorPixelCrisp: false,
  };

  class FakeCustomEvent {
    constructor(type, opts) {
      this.type = type;
      this.detail = opts?.detail;
    }
  }

  const seasonalApi = new Function(
    'window', 'CustomEvent', 'weLocaleId', 'apiFetch', 'apiUrl',
    seasonalCode + '; return { installGlobalSeasonalBridge, uninstallGlobalSeasonalBridge, updateSeasonalAtmosphereConfig, getSeasonalBridgeState };'
  )(fakeWindow, FakeCustomEvent, () => lang, null, null);

  const rafQueue = [];
  const thinkingApi = new Function(
    'window', 'document', 'NodeFilter', 'selection', 'weT', 'apiUrl',
    'requestAnimationFrame', 'cancelAnimationFrame', 'setInterval', 'clearInterval', 'MutationObserver',
    thinkingSrc + `; return {
      THINKING_SOURCE_LABELS,
      getThinkingWhaleQuotes,
      readThinkingSeasonalFestival: typeof readThinkingSeasonalFestival === 'function' ? readThinkingSeasonalFestival : null,
      subscribeThinkingSeasonalFestival: typeof subscribeThinkingSeasonalFestival === 'function' ? subscribeThinkingSeasonalFestival : null,
      adornRunningStatuses,
      restoreRunningStatuses,
      syncThinkingIndicatorRuntime,
      disposeThinkingIndicatorRuntime,
    };`
  )(
    fakeWindow,
    dom.doc,
    { SHOW_TEXT: 4 },
    selection,
    weT,
    (p) => p,
    (fn) => { rafQueue.push(fn); return rafQueue.length; },
    (id) => { if (id > 0 && id <= rafQueue.length) rafQueue[id - 1] = null; },
    () => 1,
    () => {},
    class FakeMutationObserver { observe() {} disconnect() {} }
  );

  const flushRaf = () => {
    while (rafQueue.length > 0) {
      const fn = rafQueue.shift();
      if (typeof fn === 'function') fn();
    }
  };
  const listenerCount = (type) => (listeners.get(type)?.size || 0);
  const setLang = (next) => { lang = next; };

  return { fakeWindow, dom, seasonalApi, thinkingApi, flushRaf, listenerCount, setLang };
}

// ── ① 常态兜底：无桥 / 关闭 / 非新年场景保持原有 15 条语录 ─────────────────────
console.log('① 常态兜底与桥接安全判定');
{
  const h = createHarness();
  const baseline = h.thinkingApi.getThinkingWhaleQuotes();
  check('无季节桥时返回原有 15 条常规大肥鱼语录',
    baseline.length === 15 && baseline[0] === 'deep... deep... 正在深潜求索中',
    'count=' + baseline.length);
  check('暴露只读节庆解析函数 readThinkingSeasonalFestival',
    typeof h.thinkingApi.readThinkingSeasonalFestival === 'function');

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'season:winter' },
    undefined,
    { skipPersist: true }
  );
  h.seasonalApi.installGlobalSeasonalBridge();
  const winterQuotes = h.thinkingApi.getThinkingWhaleQuotes();
  check('冬季常态下仍返回常规大肥鱼语录',
    winterQuotes.length === 15 && winterQuotes[0] === baseline[0]);

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:christmas' },
    undefined,
    { skipPersist: true }
  );
  const christmasQuotes = h.thinkingApi.getThinkingWhaleQuotes();
  check('圣诞节等非新年节日下仍返回常规大肥鱼语录',
    christmasQuotes.length === 15 && christmasQuotes[0] === baseline[0]);

  h.seasonalApi.uninstallGlobalSeasonalBridge();
}

// ── ② 元旦 / 春节实时切入新年大肥鱼限定词库 ─────────────────────────────────
console.log('② 元旦 / 春节桥接切入新年大肥鱼贺岁语录');
{
  const h = createHarness();
  const baseline = h.thinkingApi.getThinkingWhaleQuotes();
  h.seasonalApi.installGlobalSeasonalBridge();

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:spring-festival' },
    undefined,
    { skipPersist: true }
  );
  const cnyQuotes = h.thinkingApi.getThinkingWhaleQuotes();
  check('春节（spring-festival）自动切入新年贺岁词库且含全部 4 条核心大肥鱼贺岁梗',
    cnyQuotes.includes('大肥鱼啃着年夜饭狂算 Token 中…')
    && cnyQuotes.includes('正在给梁总拜年顺便借点新年显存…')
    && cnyQuotes.includes('岁末扫雷中，把 Bug 统统拦在旧年外…')
    && cnyQuotes.includes('新年第一锅饺子下锅，最优解马上端上来！')
    && !cnyQuotes.includes(baseline[0]),
    'count=' + cnyQuotes.length);

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:new-year' },
    undefined,
    { skipPersist: true }
  );
  const newYearQuotes = h.thinkingApi.getThinkingWhaleQuotes();
  check('元旦（new-year）自动切入元旦大肥鱼贺岁词库',
    newYearQuotes.includes('正在给梁总拜年顺便借点新年显存…')
    && newYearQuotes.includes('岁末扫雷中，把 Bug 统统拦在旧年外…')
    && newYearQuotes.includes('新年第一锅饺子下锅，最优解马上端上来！')
    && !newYearQuotes.includes(baseline[0])
    && newYearQuotes.some((q) => !cnyQuotes.includes(q)),
    'count=' + newYearQuotes.length);

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: false, previewOverride: 'festival:spring-festival' },
    undefined,
    { skipPersist: true }
  );
  check('季节氛围关闭（snapshot.active=false）时立即回落常规语录',
    h.thinkingApi.getThinkingWhaleQuotes()[0] === baseline[0]);

  h.seasonalApi.uninstallGlobalSeasonalBridge();
  check('卸载季节桥后回落常规语录且不报错',
    h.thinkingApi.getThinkingWhaleQuotes()[0] === baseline[0]);
}

// ── ③ 运行行实时切换、跨词库替换与完整卸载还原 ───────────────────────────────
console.log('③ 运行行实时切换、跨词库替换与清理零泄漏');
{
  const h = createHarness('深度求索中，用时 12 秒…');
  h.thinkingApi.syncThinkingIndicatorRuntime();
  check('启动时先用常规大肥鱼语录替换运行行并保留计时后缀',
    h.dom.getText().endsWith('，用时 12 秒…')
    && !h.dom.getText().includes('深度求索中')
    && h.dom.getShimmer() === h.dom.getText(),
    h.dom.getText());

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:spring-festival' },
    undefined,
    { skipPersist: true }
  );
  h.seasonalApi.installGlobalSeasonalBridge();
  h.flushRaf();
  check('挂载春节季节桥后运行行自动热切换为春节大肥鱼贺岁语录',
    h.dom.getText() === '大肥鱼啃着年夜饭狂算 Token 中…，用时 12 秒…'
    && h.dom.getShimmer() === h.dom.getText(),
    h.dom.getText());

  h.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:new-year' },
    undefined,
    { skipPersist: true }
  );
  h.flushRaf();
  const nySet = new Set(h.thinkingApi.getThinkingWhaleQuotes());
  const nyPrefix = h.dom.getText().replace(/，用时 12 秒…$/, '');
  check('切到元旦预览后运行行即时热切换为元旦贺岁语录',
    nySet.has(nyPrefix)
    && nyPrefix !== 'deep... deep... 正在深潜求索中'
    && nyPrefix !== '大肥鱼啃着年夜饭狂算 Token 中…'
    && h.dom.getShimmer() === h.dom.getText(),
    h.dom.getText());

  // 关键回归场景：DOM 仍停留在元旦语录时，先拆桥再停用思考态 ⇒ restore 必须照样认得出旧贺岁语录并还原成「深度求索中」
  const textBeforeDispose = h.dom.getText();
  h.seasonalApi.uninstallGlobalSeasonalBridge();
  h.thinkingApi.disposeThinkingIndicatorRuntime();
  check('卸载季节桥后再停用思考态，仍能把贺岁语录完整还原为原生「深度求索中」',
    textBeforeDispose !== 'deep... deep... 正在深潜求索中，用时 12 秒…'
    && h.dom.getText() === '深度求索中，用时 12 秒…'
    && h.dom.getShimmer() === '深度求索中，用时 12 秒…'
    && !h.dom.hasImg(),
    `${textBeforeDispose} -> ${h.dom.getText()}`);

  check('dispose 后释放全部 window 季节桥事件监听（零泄漏）',
    h.listenerCount('prismux:seasonal-bridge-ready') === 0
    && h.listenerCount('prismux:seasonal-bridge-disposed') === 0,
    `ready=${h.listenerCount('prismux:seasonal-bridge-ready')} disposed=${h.listenerCount('prismux:seasonal-bridge-disposed')}`);
}

// ── ④ 英文词表覆盖与源前缀防污染 ──────────────────────────────────────────────
console.log('④ 双语词表完整性与源标签防碰撞');
{
  const h = createHarness();
  h.seasonalApi.installGlobalSeasonalBridge();
  const banks = [];
  banks.push(['default', null]);
  banks.push(['new-year', 'festival:new-year']);
  banks.push(['spring-festival', 'festival:spring-festival']);

  const zhAll = [];
  const enAll = [];
  for (const [, preset] of banks) {
    h.seasonalApi.updateSeasonalAtmosphereConfig(
      { enabled: true, previewOverride: preset || 'season:winter' },
      undefined,
      { skipPersist: true }
    );
    h.setLang('zh');
    zhAll.push(...h.thinkingApi.getThinkingWhaleQuotes());
    h.setLang('en');
    enAll.push(...h.thinkingApi.getThinkingWhaleQuotes());
  }
  const hasCjk = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  const badEn = enAll.filter((s) => !s || hasCjk.test(s));
  const uniqueZhCount = new Set(zhAll).size;
  check('全部常规 + 元旦 + 春节语录在英文模式下均有有效无中文译文',
    uniqueZhCount >= 25 && enAll.length === zhAll.length && badEn.length === 0,
    badEn.length ? badEn.slice(0, 3).join(' | ') : `去重 ${uniqueZhCount} 条 · 共 ${enAll.length} 条全覆盖`);

  const srcLabels = h.thinkingApi.THINKING_SOURCE_LABELS;
  const badCollision = [...zhAll, ...enAll].filter((q) => srcLabels.some((lbl) => q.includes(lbl)));
  check('中英文全部语录均不含宿主源标签子串（防替换/还原污染）',
    badCollision.length === 0,
    badCollision.join(' | ') || '零碰撞');

  h.seasonalApi.uninstallGlobalSeasonalBridge();
}

// ── ⑤ 容错与负对照 ────────────────────────────────────────────────────────────
console.log('⑤ 异常桥容错与订阅退订负对照');
{
  const h = createHarness();
  h.fakeWindow.__prismuxSeasonalSceneBridge = {
    getState() { throw new Error('broken bridge'); },
    subscribe() { throw new Error('broken subscribe'); },
  };
  let threw = false;
  let fallback = [];
  try { fallback = h.thinkingApi.getThinkingWhaleQuotes(); } catch { threw = true; }
  check('异常季节桥抛错时优雅回落常规语录（绝不炸思考态）',
    !threw && fallback.length === 15 && fallback[0] === 'deep... deep... 正在深潜求索中');

  // 订阅通知与退订负对照
  const subHarness = createHarness();
  const seen = [];
  const unsub = typeof subHarness.thinkingApi.subscribeThinkingSeasonalFestival === 'function'
    ? subHarness.thinkingApi.subscribeThinkingSeasonalFestival((f) => seen.push(f))
    : null;
  subHarness.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:new-year' },
    undefined,
    { skipPersist: true }
  );
  subHarness.seasonalApi.installGlobalSeasonalBridge();
  const countBeforeUnsub = seen.length;
  if (typeof unsub === 'function') unsub();
  subHarness.seasonalApi.updateSeasonalAtmosphereConfig(
    { enabled: true, previewOverride: 'festival:spring-festival' },
    undefined,
    { skipPersist: true }
  );
  check('subscribeThinkingSeasonalFestival 节庆变更触发通知，退订后不再触发且事件清零',
    typeof unsub === 'function'
    && countBeforeUnsub === 1
    && seen[0] === 'new-year'
    && seen.length === 1
    && subHarness.listenerCount('prismux:seasonal-bridge-ready') === 0,
    `seen=${JSON.stringify(seen)}`);
}

console.log(`\n${stats.failed ? '✗' : '✓'} verify-thinking-indicator: ${stats.passed} passed, ${stats.failed} failed`);
process.exit(stats.failed ? 1 : 0);
