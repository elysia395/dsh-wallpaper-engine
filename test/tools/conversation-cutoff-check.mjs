/**
 * #560 对话区底部截断：输入卡顶沿渐进隐藏的契约与生命周期。
 *
 * 从 test/verify-client.mjs 原样搬出（只调整相对路径深度）；使用自带的 DOM / rAF 夹具，
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别为判据助手。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';
import { DEFAULTS as SCHEMA_DEFAULTS, KINDS as SCHEMA_KINDS } from '../../lib/settings-schema.js';

export function runConversationCutoffChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── 对话区底部截断：优先贴齐输入卡（[data-composer-card]）顶沿并做元素级渐进隐藏（#560）──
{
  const cutoutSrc = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const underlaySrc = readFileSync(new URL('../../src/live-layer/underlay.js', import.meta.url), 'utf8');
  const effectsSrc = readFileSync(new URL('../../src/effects.js', import.meta.url), 'utf8');
  const clientSrc = readFileSync(new URL('../../src/client.js', import.meta.url), 'utf8');
  const appearanceSrc = readFileSync(new URL('../../src/panel-tabs/appearance.js', import.meta.url), 'utf8');
  const pickerSrc = readFileSync(new URL('../../src/client/picker-component.js', import.meta.url), 'utf8');
  const quickPanelSrc = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
  const pluginApplySrc = readFileSync(new URL('../../src/client/plugin-apply.js', import.meta.url), 'utf8');
  check(underlaySrc.includes('syncWeConversationCutoffRuntime((Boolean(active) || glassPage) && selection.chatBottomClip === true)')
    && underlaySrc.includes('hasAttribute("data-we-glass-page")'),
    'setWallpaperActive 必须按 chatBottomClip（默认开）在壁纸或页面玻璃透底时同步启停对话区底部截断运行时');
  check(pluginApplySrc.includes('armWeConversationCutoffSurfaceWatch()'),
    '#604：主包挂载时必须装上页面玻璃门的观察者，让无壁纸的玻璃主题也能启停裁切');
  check(effectsSrc.includes('disposeWeConversationCutoffRuntime()'),
    'clearEffects 必须卸载对话区底部截断运行时');
  check(effectsSrc.includes('disarmWeConversationCutoffSurfaceWatch()'),
    '#604：clearEffects 必须停掉页面玻璃门观察者，卸载后不得残留监听');
  assert.equal(SCHEMA_DEFAULTS.chatBottomClip, true, 'chatBottomClip 默认必须为 true（保持 #541 的现有行为）');
  assert.equal(SCHEMA_KINDS.chatBottomClip && SCHEMA_KINDS.chatBottomClip.kind, 'bool',
    'chatBottomClip 必须是普通 bool；缺键值由 DEFAULTS=true 提供（旧配置与旧预设缺键不改行为）');
  check(clientSrc.includes('function onChatBottomClip(next)')
    && clientSrc.includes('setSetting("chatBottomClip", next === true)'),
    'onChatBottomClip 必须直接接收下一态 boolean，并走唯一的 setSetting 入口写回新键');
  check(appearanceSrc.includes('onChatBottomClip')
    && appearanceSrc.includes('sel.chatBottomClip === true'),
    '外观主题页必须渲染 chatBottomClip 开关并按显式 true 读取（缺键由规范化层补成 DEFAULTS）');
  check(pickerSrc.includes('onChatBottomClip') && quickPanelSrc.includes('onChatBottomClip'),
    '设置页与侧栏快捷面板的 ctx 都必须把 onChatBottomClip 接到同一份处理器');

  const makeCutoffNode = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const props = new Map();
    const prio = new Map();
    const normalizeMask = (val) => String(val)
      .replace(/\bto bottom,\s*/g, '')
      .replace(/rgba\(0,\s*0,\s*0,\s*1\)/g, 'rgb(0, 0, 0)');
    const node = {
      nodeType: 1,
      tagName: opts.tagName || 'DIV',
      className: opts.className || '',
      parentElement: null,
      children: [],
      childNodes: [],
      isConnected: true,
      _display: opts.display || 'flex',
      _computed: opts.computed || null,
      _rect: opts.rect || { left: 0, top: 0, width: 800, height: 600, bottom: 600 },
      style: {
        getPropertyValue(k) { return props.get(k) || ''; },
        getPropertyPriority(k) { return prio.get(k) || ''; },
        setProperty(k, v, p = '') {
          const val = (k === 'mask-image' || k === '-webkit-mask-image') && opts.normalizeMask
            ? normalizeMask(v)
            : String(v);
          props.set(k, val);
          prio.set(k, p || '');
        },
        removeProperty(k) { props.delete(k); prio.delete(k); },
      },
      hasAttribute(k) { return attrs.has(k); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() {
        const r = this._rect;
        return {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          bottom: r.bottom !== undefined ? r.bottom : (r.top + r.height),
        };
      },
      appendChild(child) {
        if (child.nodeType === 1) {
          child.parentElement = this;
          this.children.push(child);
        }
        this.childNodes.push(child);
        return child;
      },
      contains(target) {
        if (target === this) return true;
        return this.children.some((c) => c.contains(target));
      },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      closest(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        for (let cur = this; cur; cur = cur.parentElement) {
          if (parts.some((p) => cur.matchesSingle(p))) return cur;
        }
        return null;
      },
      querySelector(sel) {
        const all = this.querySelectorAll(sel);
        return all.length ? all[0] : null;
      },
      querySelectorAll(sel) {
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        const out = [];
        const walk = (root) => {
          for (const c of root.children) {
            if (parts.some((p) => c.matchesSingle(p))) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
    };
    return node;
  };

  const listeners = new Map();
  let rafSeq = 0;
  const rafQueue = [];
  const fakeWin = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    requestAnimationFrame(cb) {
      const id = ++rafSeq;
      rafQueue.push({ id, cb });
      return id;
    },
    cancelAnimationFrame(id) {
      const at = rafQueue.findIndex((item) => item.id === id);
      if (at >= 0) rafQueue.splice(at, 1);
    },
  };
  const flushRaf = () => {
    let guard = 0;
    while (rafQueue.length > 0 && guard++ < 20) {
      const item = rafQueue.shift();
      item.cb(0);
    }
  };

  let rectReads = 0;
  let styleReads = 0;
  let resizeCbs = [];
  let mutationCbs = [];
  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; resizeCbs.push(cb); }
    observe() {}
    unobserve() {}
    disconnect() { resizeCbs = resizeCbs.filter((fn) => fn !== this.cb); }
  }
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; mutationCbs.push(cb); }
    observe() {}
    disconnect() { mutationCbs = mutationCbs.filter((fn) => fn !== this.cb); }
  }

  const loadCutoff = (docRef) => {
    const scope = new Proxy({
      document: docRef,
      getComputedStyle: (el) => {
        styleReads += 1;
        return { display: el._display, visibility: 'visible', ...(el._computed || {}) };
      },
      settingsYieldActive: () => docRef.body.getAttribute('data-we-settings-yield') === '1',
      selection: { chatBottomClip: true },
      window: fakeWin,
      ResizeObserver: FakeResizeObserver,
      MutationObserver: FakeMutationObserver,
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    return new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc)
      + '\nreturn { computeWeConversationCutoffBand, computeWeConversationBottomCutPx, findWeConversationCutoffTargets, installWeConversationCutoff, syncWeConversationCutoffRuntime, disposeWeConversationCutoffRuntime, weConversationCutoffSurfaceActive, syncWeConversationCutoffForSurface, armWeConversationCutoffSurfaceWatch, disarmWeConversationCutoffSurfaceWatch, weIsCutoffAtomicSurface }; }')(scope);
  };

  const body = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
  const content = makeCutoffNode({ attrs: { 'data-conversation-content': '', 'data-content-phase': 'active' }, rect: { left: 260, top: 76, width: 1020, height: 724 } });
  const scroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 260, top: 76, width: 1020, height: 724 } });
  const overscroll = makeCutoffNode({ attrs: { 'data-conversation-overscroll': 'none' }, rect: { left: 260, top: -400, width: 1020, height: 1400, bottom: 1000 } });
  const flow = makeCutoffNode({ attrs: { 'data-chat-flow': '' }, rect: { left: 320, top: -400, width: 880, height: 1400, bottom: 1000 } });
  // 模拟真实消息行结构：上方代码块 + 助手回复（含 display:contents 包装与多个段落）+ 卡下段落
  const upperBubble = makeCutoffNode({
    className: 'md-code-block',
    normalizeMask: true,
    rect: { left: 320, top: 200, width: 840, height: 180, bottom: 380 },
  });
  const assistantRow = makeCutoffNode({
    attrs: { 'data-chat-flow-kind': 'assistant-step' },
    rect: { left: 320, top: 400, width: 840, height: 420, bottom: 820 },
  });
  const contentsWrap = makeCutoffNode({
    display: 'contents',
    rect: { left: 0, top: 0, width: 0, height: 0, bottom: 0 },
  });
  const markdownRoot = makeCutoffNode({
    className: 'abc_markdown',
    rect: { left: 320, top: 400, width: 840, height: 420, bottom: 820 },
  });
  const pAbove = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 400, width: 840, height: 220, bottom: 620 },
  });
  const pStraddle = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 680, width: 840, height: 60, bottom: 740 },
  });
  const pBelow = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 750, width: 840, height: 40, bottom: 790 },
  });
  markdownRoot.appendChild(pAbove);
  markdownRoot.appendChild(pStraddle);
  markdownRoot.appendChild(pBelow);
  contentsWrap.appendChild(markdownRoot);
  assistantRow.appendChild(contentsWrap);
  flow.appendChild(upperBubble);
  flow.appendChild(assistantRow);

  // 真实 DSH 结构：[data-composer-seat] 顶沿 670，内部留 24px 透明缓冲后才是 [data-composer-card]（top: 694）
  const seat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 260, top: 670, width: 1020, height: 130, bottom: 800 } });
  const card = makeCutoffNode({ attrs: { 'data-composer-card': '' }, rect: { left: 320, top: 694, width: 880, height: 80, bottom: 774 } });
  seat.appendChild(card);
  overscroll.appendChild(flow);
  scroller.appendChild(overscroll);
  scroller.appendChild(seat);
  content.appendChild(scroller);
  body.appendChild(content);

  const countRect = (node) => {
    const orig = node.getBoundingClientRect.bind(node);
    node.getBoundingClientRect = () => { rectReads += 1; return orig(); };
  };
  [scroller, overscroll, flow, seat, card].forEach(countRect);

  const fakeDoc = {
    body,
    documentElement: body,
    defaultView: fakeWin,
    querySelectorAll: (s) => body.querySelectorAll(s),
    querySelector: (s) => body.querySelector(s),
  };

  const {
    computeWeConversationCutoffBand,
    computeWeConversationBottomCutPx,
    findWeConversationCutoffTargets,
    installWeConversationCutoff,
    syncWeConversationCutoffRuntime,
    disposeWeConversationCutoffRuntime,
    weConversationCutoffSurfaceActive,
    armWeConversationCutoffSurfaceWatch,
    disarmWeConversationCutoffSurfaceWatch,
    weIsCutoffAtomicSurface,
  } = loadCutoff(fakeDoc);

  // #641：新宿主用户气泡类名为 <hash>_bubble（如 _0b_jRq_bubble / ve6bba_bubble，无 _bubble_ 子串），
  // 必须凭稳定属性 data-message-bubble 认作 atomic surface（底部裁切停在气泡容器上，不把它从中间切开）。
  for (const cls of ['_0b_jRq_bubble', 've6bba_bubble']) {
    assert.equal(weIsCutoffAtomicSurface(makeCutoffNode({ className: cls, attrs: { 'data-message-bubble': '' } })), true,
      cls + ' + data-message-bubble 必须判为 atomic surface');
    assert.equal(weIsCutoffAtomicSurface(makeCutoffNode({ className: cls })), false,
      '负对照：' + cls + ' 不带 data-message-bubble 时不得被旧 _bubble_ 类子串兜底');
  }
  assert.equal(weIsCutoffAtomicSurface(makeCutoffNode({ className: '_bubble_1sgyj_1' })), true,
    '旧宿主 _bubble_<hash>_ 类名仍保留兼容');
  assert.equal(weIsCutoffAtomicSurface(makeCutoffNode({ className: 'BfLV8a_bubbleWidth' })), false,
    '无圆角 _bubbleWidth wrapper 不得被误判为气泡原子面');

  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 670, height: 594 },
    { top: 670, height: 130 },
  ), 0, '无 card 且未超出输入座位顶沿时裁切量必须为 0');
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 920, height: 1600 },
    { top: 670.4, height: 130 },
  ), 250, '无 card 回退到座位顶沿时必须按 Math.floor(seatTop) 向上取整计算');
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 920, height: 1600 },
    { top: 90, height: 130 },
  ), 0, '过窄视口或未就位座位（anchorTop <= scrollerTop + 40）不得误裁');
  // #560 核心：存在 [data-composer-card] 时，裁切点位必须贴齐 cardTop（694）而非 seatTop（670）
  assert.equal(computeWeConversationBottomCutPx(
    { top: 76, height: 724 },
    { bottom: 690, height: 614 },
    { top: 670, height: 130, bottom: 800 },
    { top: 694, height: 80, bottom: 774 },
  ), 0, '#560：消息在座位透明顶距区（670..694）内未触及 [data-composer-card] 时不得裁切');
  const bandSample = computeWeConversationCutoffBand(
    { top: 76, height: 724 },
    { bottom: 760, height: 684 },
    { top: 670, height: 130, bottom: 800 },
    { top: 694, height: 80, bottom: 774 },
  );
  assert.deepEqual(bandSample, { cutPx: 66, fadeStartY: 694, fadeEndY: 726, fadePx: 32 },
    '#560：渐进带必须以 cardTop=694 为起点、向输入卡内延展 32px');

  assert.equal(findWeConversationCutoffTargets(fakeDoc).length, 1, 'active 态必须定位到消息流裁切目标');
  content.setAttribute('data-content-phase', 'hero');
  assert.equal(findWeConversationCutoffTargets(fakeDoc).length, 0, 'hero 空态不得参与底部截断');
  content.setAttribute('data-content-phase', 'active');

  // 对话内容容器在 scroller 内侧且处于 hero 态时也必须跳过
  const nestedDocBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const nestedScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' } });
  const nestedContent = makeCutoffNode({ attrs: { 'data-conversation-content': '', 'data-content-phase': 'hero' } });
  const nestedFlow = makeCutoffNode({ attrs: { 'data-chat-flow': '' } });
  const nestedSeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' } });
  nestedContent.appendChild(nestedFlow);
  nestedScroller.appendChild(nestedContent);
  nestedScroller.appendChild(nestedSeat);
  nestedDocBody.appendChild(nestedScroller);
  assert.equal(findWeConversationCutoffTargets({
    body: nestedDocBody,
    documentElement: nestedDocBody,
    querySelectorAll: (s) => nestedDocBody.querySelectorAll(s),
    querySelector: (s) => nestedDocBody.querySelector(s),
  }).length, 0, '[data-conversation-content] 作为 scroller 子孙处于 hero 态时也必须跳过');

  // 0.2.2 宿主无 [data-conversation-overscroll] 时回退到 flow.parentElement，且禁止目标包含座位
  const legacyBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const legacyScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 0, top: 76, width: 1020, height: 724 } });
  const legacyScrollWrap = makeCutoffNode({ rect: { left: 0, top: -200, width: 1020, height: 1100, bottom: 900 } });
  const legacyFlow = makeCutoffNode({ attrs: { 'data-chat-flow': '' }, rect: { left: 0, top: -200, width: 880, height: 1100, bottom: 900 } });
  const legacySeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 0, top: 670, width: 1020, height: 130 } });
  legacyScrollWrap.appendChild(legacyFlow);
  legacyScroller.appendChild(legacyScrollWrap);
  legacyScroller.appendChild(legacySeat);
  legacyBody.appendChild(legacyScroller);
  const legacyTargets = findWeConversationCutoffTargets({
    body: legacyBody,
    documentElement: legacyBody,
    querySelectorAll: (s) => legacyBody.querySelectorAll(s),
    querySelector: (s) => legacyBody.querySelector(s),
  });
  assert.equal(legacyTargets.length, 1);
  assert.equal(legacyTargets[0].targetEl, legacyScrollWrap, '0.2.2 无 data-conversation-overscroll 时必须回退到 flow.parentElement');

  // 双向包含守卫：若 seat 意外落在 flow 内部，绝不允许把包含座位的元素当裁切目标
  legacyFlow.appendChild(legacySeat);
  assert.equal(findWeConversationCutoffTargets({
    body: legacyBody,
    documentElement: legacyBody,
    querySelectorAll: (s) => legacyBody.querySelectorAll(s),
    querySelector: (s) => legacyBody.querySelector(s),
  }).length, 0, '目标与座位存在包含关系时必须跳过，防止把输入框一起裁掉');

  const handle = installWeConversationCutoff(fakeDoc);
  // 1) 外层容器与上方代码块/段落绝不挂 clip-path 或 mask-image，保住 backdrop-filter
  assert.equal(overscroll.style.getPropertyValue('clip-path'), '',
    '外层 overscroll 容器不得再挂 clip-path');
  assert.equal(overscroll.style.getPropertyValue('mask-image'), '',
    '外层 overscroll 容器不得挂 mask-image（防止生成全局 Backdrop Root）');
  assert.equal(flow.style.getPropertyValue('mask-image'), '',
    '[data-chat-flow] 不得挂 mask-image');
  assert.equal(upperBubble.style.getPropertyValue('mask-image'), '',
    '输入卡上方的代码块必须保持零 mask-image，完整保留 backdrop-filter');
  assert.equal(pAbove.style.getPropertyValue('mask-image'), '',
    '输入卡上方的段落必须保持完全可见（零 mask-image）');
  // 2) 跨越 [694, 726] 的段落获得渐进线性渐隐，落入 726 以下的段落完全隐去
  assert.equal(pStraddle.style.getPropertyValue('mask-image'),
    'linear-gradient(rgb(0, 0, 0) 14px, rgba(0, 0, 0, 0) 46px)',
    '跨越 cardTop(694)..726 的段落必须按相对局部坐标渐进淡出');
  assert.equal(pBelow.style.getPropertyValue('mask-image'),
    'linear-gradient(rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 100%)',
    '完全落入 fadeEndY(726) 之下的段落必须完全隐去');

  // 滚动进入透明缓冲带（670 < bottom <= 694）：在到达 [data-composer-card] 前不得提前裁切，且 Chrome 规范化读回值可干净还原
  overscroll._rect = { left: 260, top: -710, width: 1020, height: 1400, bottom: 690 };
  pStraddle._rect = { left: 320, top: 620, width: 840, height: 60, bottom: 680 };
  pBelow._rect = { left: 320, top: 682, width: 840, height: 8, bottom: 690 };
  const readsBeforeScroll = rectReads;
  for (const fn of listeners.get('scroll') || []) fn({ target: overscroll });
  assert.equal(rectReads, readsBeforeScroll, '滚动事件只能排下一帧 rAF，不得在事件处理器里同步读布局');
  flushRaf();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '滚动至未触及 [data-composer-card] 顶沿（694）时，Chrome 规范化读回值也必须无痕还原 mask-image');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '还原时必须同步移除 -webkit-mask-image');
  assert.equal(pBelow.style.getPropertyValue('mask-image'), '');

  // 向上回滚触发 ResizeObserver 重新渐隐；摘掉 data-we-wallpaper 后自动恢复
  overscroll._rect = { left: 260, top: -400, width: 1020, height: 1400, bottom: 1000 };
  pStraddle._rect = { left: 320, top: 680, width: 840, height: 60, bottom: 740 };
  pBelow._rect = { left: 320, top: 750, width: 840, height: 40, bottom: 790 };
  for (const fn of resizeCbs) fn([]);
  flushRaf();
  check(pStraddle.style.getPropertyValue('mask-image').includes('rgba(0, 0, 0, 0) 46px'),
    'ResizeObserver 回调必须重新计算渐进淡出');

  // 助手气泡（有自身背景）跨越渐隐带时停在气泡容器本身，保证气泡底框与正文同步淡出
  markdownRoot._computed = { backgroundColor: 'rgba(255, 255, 255, 0.58)' };
  handle.syncNow();
  check(markdownRoot.style.getPropertyValue('mask-image').includes('rgb(0, 0, 0) 294px, rgba(0, 0, 0, 0) 326px'),
    '带自身背景的助手气泡跨越渐隐带时必须在气泡容器自身渐隐，防止底框残留');
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '改由气泡容器接管渐隐后，子段落原有 mask 必须立即归还');
  markdownRoot._computed = null;
  handle.syncNow();

  // 叶级 mask 依赖消息内部结构/样式，不能继续把 [data-chat-flow] 内部变化一律忽略。
  // 用 rAF 合并：回调本身不读布局；下一帧才恢复正确 mask。
  const readsBeforeFlowAttrMut = rectReads;
  markdownRoot._computed = { backgroundColor: 'rgba(255, 255, 255, 0.58)' };
  for (const fn of mutationCbs) fn([{ type: 'attributes', attributeName: 'style', target: markdownRoot }]);
  assert.equal(rectReads, readsBeforeFlowAttrMut, '消息内部样式变化只能排 rAF，不能在 MutationObserver 回调里同步读布局');
  flushRaf();
  check(markdownRoot.style.getPropertyValue('mask-image').includes('rgb(0, 0, 0) 294px'),
    '消息内部样式变化后，下一帧必须重算并改由带底色的气泡容器渐隐');
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '改由气泡容器接管后，子段落原 mask 必须在异步重算中归还');
  markdownRoot._computed = null;
  handle.syncNow();

  const lateParagraph = makeCutoffNode({
    tagName: 'P',
    normalizeMask: true,
    rect: { left: 320, top: 690, width: 840, height: 30, bottom: 720 },
  });
  markdownRoot.appendChild(lateParagraph);
  const readsBeforeFlowChildMut = rectReads;
  for (const fn of mutationCbs) fn([{ type: 'childList', target: markdownRoot, addedNodes: [lateParagraph], removedNodes: [] }]);
  assert.equal(rectReads, readsBeforeFlowChildMut, '消息内部子节点新增也只能排 rAF，不能在 observer 回调里同步读布局');
  flushRaf();
  check(lateParagraph.style.getPropertyValue('mask-image').includes('linear-gradient'),
    '消息内部新增的渐隐带内段落必须在下一帧获得 mask');

  body.removeAttribute('data-we-wallpaper');
  handle.syncNow();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '壁纸门摘除后必须自动清除 mask-image');

  // 负对照：若外部改写了 mask-image，dispose 不得覆盖外部值
  body.setAttribute('data-we-wallpaper', 'on');
  handle.syncNow();
  pStraddle.style.setProperty('mask-image', 'linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))');
  handle.dispose();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), 'linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))',
    '负对照：外部改写 mask-image 时 dispose 不得误删外部样式');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '外部只改 mask-image 时，仍必须回收本插件写的 -webkit-mask-image');

  // 连续 emit 防重排：已挂载时重复调用 syncWeConversationCutoffRuntime(true) 必须 0 次布局读取
  pStraddle.style.removeProperty('mask-image');
  pStraddle.style.removeProperty('-webkit-mask-image');
  syncWeConversationCutoffRuntime(true);
  const readsAfterInstall = rectReads;
  const stylesAfterInstall = styleReads;
  for (let i = 0; i < 30; i++) syncWeConversationCutoffRuntime(true);
  assert.equal(rectReads, readsAfterInstall, 'P1：连续 30 次 syncWeConversationCutoffRuntime(true) 不得触发同步 getBoundingClientRect');
  assert.equal(styleReads, stylesAfterInstall, 'P1：连续 30 次 syncWeConversationCutoffRuntime(true) 不得触发同步 getComputedStyle');
  flushRaf();
  check(pStraddle.style.getPropertyValue('mask-image').includes('linear-gradient'),
    'emit 链路排的异步重算必须在下一帧保留/恢复正确 mask');
  const maskBeforeClipOff = pStraddle.style.getPropertyValue('mask-image');
  check(maskBeforeClipOff.includes('linear-gradient'),
    '前置：chatBottomClip 开启时跨渐隐带的段落必须先有元素级 mask');
  const readsBeforeOff = rectReads;
  syncWeConversationCutoffRuntime(false);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    'chatBottomClip 关闭（runtime false）必须卸载并清掉元素级 mask，回到无裁切行为');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    'chatBottomClip 关闭时必须同步清掉 -webkit-mask-image，不留残留');
  assert.equal(rectReads, readsBeforeOff, '关闭裁切不得触发同步布局读取');
  syncWeConversationCutoffRuntime(true);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), maskBeforeClipOff,
    '重新打开 chatBottomClip 必须恢复同一段元素级渐隐 mask');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), maskBeforeClipOff,
    '重新打开 chatBottomClip 必须同时恢复 -webkit-mask-image');
  // #585：设置窗打开时壁纸让路暂停，裁切运行时也必须完整卸载——不能继续挂观察者 / 排 rAF
  // 修改宿主消息子树，否则模态窗的布局和动画会叠加在这套 DOM 写入之上。
  body.setAttribute('data-we-settings-yield', '1');
  syncWeConversationCutoffRuntime(true);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '设置窗让路时必须卸载裁切并清掉 mask-image，避免在模态窗背后继续改宿主 DOM');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '设置窗让路时必须同步清掉 -webkit-mask-image');
  assert.equal(resizeCbs.length, 0, '设置窗让路时必须断开裁切运行时的 ResizeObserver');
  assert.equal(mutationCbs.length, 0, '设置窗让路时必须断开裁切运行时的 MutationObserver');
  const readsWhileYielded = rectReads;
  for (let i = 0; i < 30; i++) syncWeConversationCutoffRuntime(true);
  assert.equal(rectReads, readsWhileYielded, '设置窗让路期间重复 emit 不得重新挂载或读取布局');
  body.removeAttribute('data-we-settings-yield');
  syncWeConversationCutoffRuntime(true);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), maskBeforeClipOff,
    '设置窗关闭后必须重建裁切并恢复同一段渐隐 mask');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), maskBeforeClipOff,
    '设置窗关闭后重建裁切必须同时恢复 -webkit-mask-image');
  disposeWeConversationCutoffRuntime();
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '', 'runtime 卸载必须清掉渐进裁切样式');

  // #604：没有实际壁纸、只有页面玻璃总锚点时，也属于「透明化生效」。
  // 页面玻璃总锚点由独立子包动态挂摘 ⇒ 主包观察者必须能在无壁纸时装上 / 卸下裁切。
  body.removeAttribute('data-we-wallpaper');
  body.setAttribute('data-we-glass-page', 'on');
  assert.equal(weConversationCutoffSurfaceActive(fakeDoc), true,
    '#604：data-we-wallpaper 不在场、只有 data-we-glass-page 时透明化门也必须为 true');
  armWeConversationCutoffSurfaceWatch();
  check(typeof mutationCbs[mutationCbs.length - 1] === 'function', '页面玻璃观察者必须通过 MutationObserver 安装');
  const glassWatchCb = mutationCbs[mutationCbs.length - 1];
  glassWatchCb([{ type: 'attributes', attributeName: 'data-we-glass-page', target: body }]);
  check(pStraddle.style.getPropertyValue('mask-image').includes('linear-gradient'),
    '#604：无壁纸但页面玻璃生效时，跨越输入卡顶沿渐隐带的段落必须获得元素级 mask');
  check(pBelow.style.getPropertyValue('mask-image').includes('rgba(0, 0, 0, 0)'),
    '#604：无壁纸但页面玻璃生效时，落入输入卡下方的段落必须被完全隐去');
  body.removeAttribute('data-we-glass-page');
  assert.equal(weConversationCutoffSurfaceActive(fakeDoc), false,
    '#604：壁纸门与页面玻璃门都不在场时透明化门必须为 false');
  glassWatchCb([{ type: 'attributes', attributeName: 'data-we-glass-page', target: body }]);
  assert.equal(pStraddle.style.getPropertyValue('mask-image'), '',
    '#604：退出玻璃主题（页面玻璃门摘除）后必须完整还原 mask-image');
  assert.equal(pStraddle.style.getPropertyValue('-webkit-mask-image'), '',
    '#604：退出玻璃主题后必须同时还原 -webkit-mask-image');
  assert.equal(resizeCbs.length, 0, '#604：退出玻璃主题后必须断开裁切运行时的 ResizeObserver');
  disarmWeConversationCutoffSurfaceWatch();
  assert.equal(mutationCbs.length, 0, '#604：卸载时必须停掉页面玻璃观察者，不残留 MutationObserver');

  // overlay 视图分支（Trajectory 等，无子节点时直接对视图容器做渐进裁切）
  const overlayBody = makeCutoffNode({ attrs: { 'data-we-wallpaper': 'on' } });
  const overlayScroller = makeCutoffNode({ attrs: { 'data-conversation-scroll': '' }, rect: { left: 0, top: 76, width: 1020, height: 724 } });
  const overlayView = makeCutoffNode({
    attrs: { 'data-conversation-composer-overlay': '' },
    normalizeMask: true,
    rect: { left: 0, top: 76, width: 1020, height: 724, bottom: 800 },
  });
  const overlaySeat = makeCutoffNode({ attrs: { 'data-composer-seat': '' }, rect: { left: 0, top: 670, width: 1020, height: 130, bottom: 800 } });
  const overlayCard = makeCutoffNode({ attrs: { 'data-composer-card': '' }, rect: { left: 40, top: 694, width: 940, height: 80, bottom: 774 } });
  overlaySeat.appendChild(overlayCard);
  overlayScroller.appendChild(overlayView);
  overlayScroller.appendChild(overlaySeat);
  overlayBody.appendChild(overlayScroller);
  const overlayHandle = installWeConversationCutoff({
    body: overlayBody,
    documentElement: overlayBody,
    defaultView: fakeWin,
    querySelectorAll: (s) => overlayBody.querySelectorAll(s),
    querySelector: (s) => overlayBody.querySelector(s),
  });
  assert.equal(overlayView.style.getPropertyValue('mask-image'),
    'linear-gradient(rgb(0, 0, 0) 618px, rgba(0, 0, 0, 0) 650px)',
    'overlay 视图同样必须在 [data-composer-card] 顶沿渐进淡出');
  overlayHandle.dispose();
  console.log('对话区底部截断（输入卡顶沿渐进隐藏）契约与生命周期: ok');
}
}
