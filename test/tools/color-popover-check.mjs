/**
 * 调色板 Dashboard 自触发 pill 展开（模式 f）的静态 + 行为检查。
 *
 * 从 test/verify-client.mjs 原样搬出（只调整相对路径深度）；自带迷你 React、
 * rAF / 定时器 / transition 夹具，由 verify-client 在原位置调用。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripComments, stripExportBlocks } from './js-text.mjs';

export function runColorPopoverChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── 调色板 Dashboard 自触发 pill 展开（模式 f：控件打开面板）────────────────────
// 改造前：`.we-cp-dashboard` 零 transition，`open &&` 条件渲染硬切 —— 面板凭空出现、
// 凭空消失，用户会以为点错了。改造后：面板自 pill 所在的那一角缩放展开，关闭有退场；
// 入场必须**两段式**（插入时只有起点态，下一帧才加 is-open）—— 插入即终态的元素不会对
// 初始样式起 CSS Transition，入场会静默不播（评审 M3）。
//
// 判据分两层：① 代码 / 样式静态判据（剥注释：文件头与实现注释里会写这些类名的来历，
// 字面量匹配会误伤）；② 行为判据：迷你 React 跑**真组件源码**，点按钮 / 走 rAF /
// 造 transitionend，断言「完成」走退场、入场两段式、关闭清理在途定时器。
{
  const popSrc = readFileSync(new URL('../../src/ui/color-popover.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../../src/styles/prismux.js', import.meta.url), 'utf8');
  const popCode = stripComments(popSrc);
  const cssCode = stripComments(cssSrc);

  // ① 展开原点跟着面板相对 pill 的方位翻面（默认右上；被挤到上方/左侧时取反）。
  check(/transformOrigin: origin\.x \+ " " \+ origin\.y/.test(popCode),
    '面板没有按 pill 方位设置 transform-origin（会从离 pill 最远的一角长出来）');
  check(/flippedX \? "left" : "right"/.test(popCode) && /flippedY \? "bottom" : "top"/.test(popCode),
    '展开原点没有随面板翻面（被挤到上方/左侧时仍从原角长出来）');

  // ② 关闭走退场，不是条件渲染硬切：DOM 要留一拍，退场播完才卸载。
  check(/\(open \|\| leaving\) && React\.createElement/.test(popCode),
    '面板仍是条件渲染硬切（open &&）—— 关闭时凭空消失');
  check(/const beginClose = \(\) => \{\s*\n\s*setOpen\(false\);\s*\n\s*setLeaving\(true\);/.test(popCode),
    '关闭没有先播退场再卸载');
  // 「完成」是最高频的关闭方式：必须与点外部 / Esc / 别的面板打开同走 beginClose。
  // 旧写法 `onClick: () => setOpen(false)` 会绕过退场立即卸载（评审 M2）—— 行为面由
  // 下面的迷你 React 判据覆盖，这里先钉住接线，避免被改回去。
  const footOnClick = (popCode.match(/className: "we-cp-foot-btn is-done",\s*onClick: ([^,\n]+),/) || [])[1];
  assert.equal(footOnClick, 'beginClose',
    '「完成」按钮没有走 beginClose（会绕过退场、硬切卸载）');
  // 兜底定时器：reduced-motion 下没有位移过渡，transitionend 可能不来，面板会永远留在 DOM 上。
  check(/setTimeout\(done, WE_CP_EXIT_MS \+ 60\)/.test(popCode),
    '退场没有兜底定时器（reduced-motion 下 transitionend 不来，面板会永远挡住下面的元素）');

  // ③ 样式：只动 transform / opacity（不碰 width / height / top / left，避免布局重排）。
  const dashRule = (cssCode.match(/\.we-cp-dashboard \{[\s\S]*?\n {2}\}/) || [''])[0];
  check(/transform: scale\(0\.92\)/.test(dashRule) && /opacity: 0;/.test(dashRule),
    '起点态不是"缩在原点 + 透明"');
  check(/\.we-cp-dashboard\.is-open \{[\s\S]{0,120}?transform: scale\(1\)/.test(cssCode),
    '终态没有放回 scale(1)');
  check(!/(transition|animation)[^;]*\b(width|height|top|left|margin|padding)\b/.test(dashRule),
    '过渡里出现了触发布局重排的属性（只许 transform / opacity）');
  check(/transition:\s*\n\s*transform 230ms cubic-bezier\(0\.32, 0\.72, 0, 1\)/.test(dashRule),
    '展开曲线 / 时长不是 230ms cubic-bezier(.32,.72,0,1)');

  // ④ 减弱动态效果：去掉位移与缩放，只留约 150ms 的淡入淡出（状态切换本身不能丢）。
  // ⚠️ 样式表里有**多个** prefers-reduced-motion 块（别的组件也有），必须找
  //    `.we-cp-dashboard` 规则**之后**的那一个 —— 用 indexOf 从文件头找会命中无关的那个。
  const dashAt = cssCode.indexOf('.we-cp-dashboard {');
  check(dashAt > 0, '样式里没有 .we-cp-dashboard 规则');
  const reducedAt = cssCode.indexOf('@media (prefers-reduced-motion: reduce)', dashAt);
  check(reducedAt > dashAt, '.we-cp-dashboard 之后没有 prefers-reduced-motion 分支');
  // 取该 media 块**之后**的一段（块尾由嵌套花括号决定，正则贪婪匹配不可靠）。
  const reduced = cssCode.slice(reducedAt, reducedAt + 400);
  check(/\.we-cp-dashboard \{[\s\S]{0,80}?transform: none;/.test(reduced),
    'reduced-motion 下没有去掉位移/缩放（transform 应为 none）');
  check(/transition: opacity 150ms ease;/.test(reduced),
    'reduced-motion 下没有只留 150ms 淡入淡出');
  // 退场类 is-leaving 必须有样式落点（否则注释里「两个类由样式层决定过渡」就是说谎；
  // 评审 2.3 记了这条）。只许写不参与几何的声明：写 transform/opacity 会盖掉
  // reduced-motion 分支的 `transform: none`（specificity 高于顺序）。
  const leavingRule = (cssCode.match(/\.we-cp-dashboard\.is-leaving \{[\s\S]*?\n {2}\}/) || [''])[0];
  check(/pointer-events: none;/.test(leavingRule),
    '退场态 is-leaving 在样式里没有落点（类名只由 JS 加、CSS 无规则）');
  check(!/transform\s*:/.test(leavingRule) && !/opacity\s*:/.test(leavingRule),
    'is-leaving 规则里重复写了 transform / opacity（会盖掉 reduced-motion 分支）');

  // ⑤ 负对照：把 beginClose 换回 setOpen(false)（退回硬切），判据必须判红。
  const hardCut = popCode.replace(/const beginClose = \(\) => \{[\s\S]*?\n[ ]{2}\};/,
    'const beginClose = () => { setOpen(false); };');
  assert.notEqual(hardCut, popCode, '装置自检：负对照的变异必须真的落在源码上');
  assert.equal(/const beginClose = \(\) => \{\s*\n\s*setOpen\(false\);\s*\n\s*setLeaving\(true\);/.test(hardCut), false,
    'negative control：退回硬切后判据必须判红');
  // 负对照②：去掉 transform-origin（面板从中心长出来，不再自 pill 展开）。
  const noOrigin = popCode.replace(/transformOrigin: origin\.x \+ " " \+ origin\.y,/, '');
  assert.notEqual(noOrigin, popCode, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(/transformOrigin: origin\.x \+ " " \+ origin\.y/.test(noOrigin), false,
    'negative control②：去掉 transform-origin 后判据必须判红');
  // 负对照③：过渡里混入 width（触发布局重排），判据必须判红。
  const layoutAnim = dashRule.replace('transform 230ms cubic-bezier(0.32, 0.72, 0, 1),', 'transform 230ms cubic-bezier(0.32, 0.72, 0, 1), width 230ms ease,');
  assert.notEqual(layoutAnim, dashRule, '装置自检：负对照③的变异必须真的落在源码上');
  check(/(transition|animation)[^;]*\b(width|height|top|left|margin|padding)\b/.test(layoutAnim),
    'negative control③：过渡里混入 width 时判据必须判红');

  // ── ② 行为判据：迷你 React 跑**真组件源码** ────────────────────────────────
  // 本文件顶部的 React 桩 `useState: (init) => [init, () => {}]` 不重渲染，只能验首帧；
  // 而 M2/M3 都是**状态机**问题（点「完成」后是否留一拍退场、插入后下一帧才挂终态类）。
  // 所以这里自带一个极简但真会重渲染的 hook 实现：useState / useRef / useEffect（依赖比较 +
  // cleanup）+ 手动 flush，rAF / setTimeout / 事件监听全部可控。它跑的是 readFileSync 读到的
  // **同一份源码**（with 作用域注入 React / DOM / 定时器），不是另抄一遍组件。
  const makePopoverHarness = (srcText, opts = {}) => {
    const hooks = [];
    let hookPos = 0;
    let dirty = false;
    let pendingEffects = [];
    let tree = null;
    const timers = new Map();      // id -> { fn, ms }
    let timerSeq = 0;
    const rafs = new Map();        // id -> fn
    let rafSeq = 0;
    const winListeners = new Map();
    const docListeners = new Map();
    const addL = (bag, type, fn) => { const s = bag.get(type) || new Set(); s.add(fn); bag.set(type, s); };
    const rm = (bag, type, fn) => { const s = bag.get(type); if (s) s.delete(fn); };
    const emit = (bag, type, ev) => { const s = bag.get(type); if (s) [...s].forEach((fn) => fn(ev)); };
    const React = {
      Fragment: 'Fragment',
      createElement(type, props, ...children) {
        if (typeof type === 'function') return type({ ...(props || {}), children });
        return { type, props: props || {}, children };
      },
      useState(init) {
        const i = hookPos++;
        if (!(i in hooks)) hooks[i] = { value: typeof init === 'function' ? init() : init };
        const slot = hooks[i];
        return [slot.value, (updater) => {
          const next = typeof updater === 'function' ? updater(slot.value) : updater;
          if (!Object.is(next, slot.value)) { slot.value = next; dirty = true; }
        }];
      },
      useRef(init) {
        const i = hookPos++;
        if (!(i in hooks)) hooks[i] = { ref: { current: init } };
        return hooks[i].ref;
      },
      useEffect(fn, deps) {
        const i = hookPos++;
        const slot = hooks[i] || (hooks[i] = { deps: undefined, cleanup: undefined });
        const prev = slot.deps;
        const changed = !prev || !deps || deps.length !== prev.length
          || deps.some((d, k) => !Object.is(d, prev[k]));
        if (changed) pendingEffects.push({ i, fn, deps });
      },
    };
    let mod = null;
    const render = () => {
      do {
        dirty = false;
        hookPos = 0;
        pendingEffects = [];
        tree = mod.WeColorPopoverPill({ value: '#4f8cff', label: '颜色', presets: ['#ffffff', '#000000'] });
        // 先清后建（与 React 的 effect 顺序一致）。
        for (const eff of pendingEffects) {
          const slot = hooks[eff.i];
          if (slot && typeof slot.cleanup === 'function') {
            const cleanup = slot.cleanup;
            slot.cleanup = undefined;
            cleanup();
          }
        }
        for (const eff of pendingEffects) {
          const slot = hooks[eff.i] || (hooks[eff.i] = { deps: undefined, cleanup: undefined });
          slot.deps = eff.deps;
          const cleanup = eff.fn();
          slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
        }
      } while (dirty);
      return tree;
    };
    const scope = new Proxy({
      React,
      document: {
        addEventListener: (type, fn) => addL(docListeners, type, fn),
        removeEventListener: (type, fn) => rm(docListeners, type, fn),
        body: {},
      },
      window: {
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener: (type, fn) => addL(winListeners, type, fn),
        removeEventListener: (type, fn) => rm(winListeners, type, fn),
        dispatchEvent: (ev) => emit(winListeners, ev && ev.type, ev),
      },
      CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
      setTimeout: (fn, ms) => { const id = ++timerSeq; timers.set(id, { fn, ms }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
      requestAnimationFrame: opts.noRaf ? undefined : (fn) => { const id = ++rafSeq; rafs.set(id, fn); return id; },
      cancelAnimationFrame: (id) => { rafs.delete(id); },
      weT: (s) => s,
      performance: { now: () => 0 },
      getComputedStyle: () => ({ getPropertyValue: () => '' }),
    }, {
      has: (target, key) => (key in target) || !(key in globalThis),
      get: (target, key) => (key in target ? target[key] : () => undefined),
      set: () => true,
    });
    mod = new Function('__scope',
      'with (__scope) {\n' + stripExportBlocks(srcText) + '\nreturn { WeColorPopoverPill }; }')(scope);
    const walk = (node, out = []) => {
      if (!node || typeof node !== 'object') return out;
      out.push(node);
      const kids = Array.isArray(node.children) ? node.children : [];
      for (const child of kids) walk(child, out);
      return out;
    };
    const leaf = (re) => walk(tree).find((c) => c && c.props && re.test(String(c.props.className || '')));
    const panel = () => leaf(/we-cp-dashboard/);
    const trigger = () => leaf(/we-picker__swatch-custom/);
    const doneBtn = () => leaf(/we-cp-foot-btn is-done/);
    const flush = () => { if (dirty) render(); };
    const mount = () => { render(); };
    const openByTrigger = () => {
      const btn = trigger();
      if (!btn.props.ref.current) {
        // pill 的假元素：只被 computePosition 读一次 rect。
        btn.props.ref.current = {
          getBoundingClientRect: () => ({ left: 100, right: 140, top: 100, bottom: 124, width: 40, height: 24 }),
        };
      }
      btn.props.onClick();
      flush();
    };
    const closeByEscape = () => { emit(docListeners, 'keydown', { key: 'Escape' }); flush(); };
    const clickDone = () => { doneBtn().props.onClick(); flush(); };
    const hasClass = (cls) => {
      const p = panel();
      return !!p && String(p.props.className || '').split(/\s+/).includes(cls);
    };
    const fireTransition = (propertyName) => {
      const p = panel();
      if (!p) throw new Error('面板已不在树上，无法投递 transitionend');
      if (!p.props.ref.current) p.props.ref.current = {};
      p.props.onTransitionEnd({ target: p.props.ref.current, propertyName });
      flush();
    };
    const flushRaf = () => {
      const q = [...rafs.values()];
      rafs.clear();
      q.forEach((fn) => fn());
      flush();
    };
    const flushTimers = (onlyMs) => {
      const q = [...timers.entries()].filter(([, t]) => onlyMs === undefined || t.ms === onlyMs);
      q.forEach(([id, t]) => { timers.delete(id); t.fn(); });
      flush();
    };
    const timerCount = (ms) => [...timers.values()].filter((t) => t.ms === ms).length;
    return {
      mount, flush, flushRaf, flushTimers, timerCount, openByTrigger, closeByEscape, clickDone,
      fireTransition, panel, trigger, doneBtn, hasClass, rafs, timers,
    };
  };

  // 正对照 + M2/M3 行为断言（跑真源码）。
  const popH = makePopoverHarness(popSrc);
  popH.mount();
  assert.equal(popH.panel(), undefined, '前提自检：未打开时面板不挂载');
  // M3：打开那一拍只能有起点态，下一帧才挂终态类。
  popH.openByTrigger();
  const panelAtMount = popH.panel();
  check(panelAtMount, 'M3：打开后面板必须已插入（两段式第一段）');
  check(!/is-open/.test(String(panelAtMount.props.className || '')),
    'M3：面板插入时已带 is-open 终态类 —— 入场动画不会播（CSS Transition 不对初始样式起过渡）');
  assert.equal(popH.rafs.size, 1, 'M3：插入后必须排队一拍 rAF 去挂终态类');
  popH.flushRaf();
  check(popH.hasClass('is-open'), 'M3：下一帧后必须挂上 is-open 终态类');
  // M2：点「完成」必须走退场，而不是硬切卸载。
  popH.clickDone();
  check(popH.panel(), 'M2：点「完成」后面板必须留在 DOM 上播退场（旧写法会立即卸载）');
  check(popH.hasClass('is-leaving'), 'M2：点「完成」后必须置 is-leaving 退场态');
  check(!popH.hasClass('is-open'), 'M2：退场时必须移除 is-open（回到起点态）');
  // 子元素冒泡的 transitionend（target 不是面板）不得收口退场。
  const panelLeaving = popH.panel();
  panelLeaving.props.ref.current = panelLeaving.props.ref.current || {};
  panelLeaving.props.onTransitionEnd({ target: {}, propertyName: 'transform' });
  popH.flush();
  check(popH.panel(), '子元素冒泡的 transitionend 不得提前收口退场');
  // opacity 的 160ms 过渡先到：不得卸载（230ms 的缩放退场会被拦腰截断）。
  popH.fireTransition('opacity');
  check(popH.panel(), 'opacity 的 transitionend 不得提前收口退场（230ms 缩放会被截断）');
  popH.fireTransition('transform');
  assert.equal(popH.panel(), undefined, '退场结束（transform transitionend）后面板必须卸载');
  assert.equal(popH.timers.size, 0, 'transitionend 收口后必须清掉兜底定时器');
  // 关闭打断：在途入场 rAF 必须被取消，不能「关了又冒出来」。
  popH.openByTrigger();
  assert.equal(popH.rafs.size, 1, '前提自检：重开后又排队一拍 rAF');
  popH.closeByEscape();
  assert.equal(popH.rafs.size, 0, '关闭时必须取消在途的入场 rAF（否则 is-open 会后补到退场面板上）');
  popH.flushRaf();
  check(!popH.hasClass('is-open'), '关闭后不得冒出 is-open');
  popH.flushTimers();
  assert.equal(popH.panel(), undefined, '没有 transitionend 时兜底定时器必须卸载面板');
  // 快速关-开打断：不能卡死在半路。
  popH.openByTrigger();
  popH.flushRaf();
  popH.openByTrigger();   // 关闭
  popH.openByTrigger();   // 立即重开
  popH.flushRaf();
  check(popH.panel() && popH.hasClass('is-open'), '快速关-开打断后必须回到展开态（不卡死）');
  // 重复点「完成」：不重复计时、不卡死，仍能正常收口。
  popH.clickDone();
  popH.clickDone();
  check(popH.panel() && popH.hasClass('is-leaving'), '重复点「完成」不得把退场状态卡坏');
  popH.fireTransition('transform');
  assert.equal(popH.panel(), undefined, '重复点「完成」后仍能正常收口卸载');

  // 无 rAF 环境：入场用 setTimeout(…,0) 兜底；关闭时在途定时器必须清掉。
  const noRafH = makePopoverHarness(popSrc, { noRaf: true });
  noRafH.mount();
  noRafH.openByTrigger();
  check(noRafH.panel() && !noRafH.hasClass('is-open'), '无 rAF 环境：插入时同样只有起点态');
  assert.equal(noRafH.timerCount(0), 1, '无 rAF 环境：应排队一拍 setTimeout(…,0) 去挂终态类');
  noRafH.flushTimers(0);
  check(noRafH.hasClass('is-open'), '无 rAF 环境：下一拍后必须挂上 is-open');
  noRafH.openByTrigger();   // 关闭
  noRafH.openByTrigger();   // 重开（入场定时器在途）
  assert.equal(noRafH.timerCount(0), 1, '前提自检：重开后入场定时器已排队');
  noRafH.closeByEscape();
  assert.equal(noRafH.timerCount(0), 0, '关闭必须清掉在途的入场定时器（无 rAF 环境）');

  // ── 负对照：行为判据必须能抓住 M2/M3 的回归 ────────────────────────────────
  const judgeDoneExit = (srcText) => {
    try {
      const hh = makePopoverHarness(srcText);
      hh.mount();
      hh.openByTrigger();
      hh.flushRaf();
      check(hh.hasClass('is-open'), '前提：面板已展开');
      hh.clickDone();
      check(hh.panel(), '点「完成」后面板必须留在 DOM 上播退场');
      check(hh.hasClass('is-leaving'), '点「完成」后必须置 is-leaving');
      hh.fireTransition('opacity');
      check(hh.panel(), 'opacity transitionend 不得提前收口');
      return true;
    } catch { return false; }
  };
  const judgeEntrance = (srcText) => {
    try {
      const hh = makePopoverHarness(srcText);
      hh.mount();
      // 第一段：还没到下一拍就关闭 ⇒ 在途 rAF 必须被取消（否则退场面板会被补上终态类）。
      hh.openByTrigger();
      check(hh.panel(), '前提：面板已插入');
      check(!hh.hasClass('is-open'), '插入时不得带 is-open 终态类');
      assert.equal(hh.rafs.size, 1, '插入后应排队一拍 rAF');
      hh.openByTrigger();   // 立即关闭
      assert.equal(hh.rafs.size, 0, '关闭后不得留下在途 rAF（会「关了又冒出来」）');
      hh.flushRaf();
      hh.flush();
      check(!hh.hasClass('is-open'), '关闭后不得冒出 is-open');
      // 第二段：正常走完两段式。
      hh.openByTrigger();
      assert.equal(hh.rafs.size, 1, '重开后应排队一拍 rAF');
      hh.flushRaf();
      check(hh.hasClass('is-open'), '下一帧后应挂 is-open');
      // 无 rAF 兜底：开场排队 setTimeout(…,0)，关闭时在途定时器必须清掉。
      const nn = makePopoverHarness(srcText, { noRaf: true });
      nn.mount();
      nn.openByTrigger();
      check(!nn.hasClass('is-open'), '无 rAF：插入时不得带 is-open');
      assert.equal(nn.timerCount(0), 1, '无 rAF：应排队 setTimeout(…,0)');
      nn.closeByEscape();
      assert.equal(nn.timerCount(0), 0, '关闭必须清掉在途的入场定时器');
      // 无 rAF：正常走完，确认兜底真的会挂终态类。
      nn.openByTrigger();
      assert.equal(nn.timerCount(0), 1, '无 rAF：重开应重新排队');
      nn.flushTimers(0);
      check(nn.hasClass('is-open'), '无 rAF：下一拍后应挂 is-open');
      return true;
    } catch { return false; }
  };
  check(judgeDoneExit(popSrc), '正对照：真源码必须通过「完成走退场」行为判据');
  check(judgeEntrance(popSrc), '正对照：真源码必须通过入场两段式行为判据');
  const hardCutDone = popSrc.replace('onClick: beginClose,', 'onClick: () => setOpen(false),');
  assert.notEqual(hardCutDone, popSrc, '装置自检：负对照①的变异必须真的落在源码上');
  assert.equal(judgeDoneExit(hardCutDone), false,
    'negative control①：「完成」绕过 beginClose（硬切卸载）时行为判据必须判红');
  const instantOpen = popSrc.replace(
    '(open && !leaving && entered ? " is-open" : "")',
    '(open && !leaving ? " is-open" : "")'
  );
  assert.notEqual(instantOpen, popSrc, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(judgeEntrance(instantOpen), false,
    'negative control②：插入即终态（入场不播）时行为判据必须判红');
  const noCancelRaf = popSrc.replace(
    'if (enterRafRef.current && typeof cancelAnimationFrame === "function") cancelAnimationFrame(enterRafRef.current);',
    ''
  );
  assert.notEqual(noCancelRaf, popSrc, '装置自检：负对照③的变异必须真的落在源码上');
  assert.equal(judgeEntrance(noCancelRaf), false,
    'negative control③：关闭不取消在途 rAF 时行为判据必须判红（「关了又冒出来」）');
  const noPropFilter = popSrc.replace('e.propertyName === "transform" && ', '');
  assert.notEqual(noPropFilter, popSrc, '装置自检：负对照④的变异必须真的落在源码上');
  assert.equal(judgeDoneExit(noPropFilter), false,
    'negative control④：不辨 transition 属性时行为判据必须判红（opacity 先到会截断退场）');

  console.log('调色板 Dashboard 自 pill 展开（原点翻面 / 「完成」走退场 / 入场两段式 / reduced-motion / 关闭清在途定时器）: ok');
}
}
