/**
 * quick-panel 结构 / 虚拟滚动行为检查（B4-b / B4-b2 / B4-b2b）。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度与顶层函数包装），
 * 由 verify-client 在原位置调用；检查顺序与断言强度保持不变。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { braceBody } from './assert-harness.mjs';

export function runQuickPanelStructureChecks() {
  // ── B4-b：快捷面板渲染器已拆成"派生 + 装配"，标记移进了 qpRender* 子渲染器 ────────
  // `QuickPanel` 只应"hooks + 派生 + 装配"，不再内联列表行 / 卡片 / 当前壁纸 / 视图栏 /
  // 底栏 / 库区这几棵子树的标记（`.we-qp__*` 按层级与相邻关系绑定样式，见文件头注）。
  // 判据盯**代码**：装配函数体内不得再出现那批标记，且必须调子渲染器；负对照证明同一条
  // 判据能判出"标记确实在子渲染器里"（否则是个恒真判据）。
  {
    const src = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
    const bodyOf = (name) => {
      const i = src.indexOf('function ' + name + '(');
      assert.ok(i >= 0, '找不到 ' + name + '（判据不得空转）');
      const j = src.indexOf('\n  function ', i + 1);
      return src.slice(i, j === -1 ? src.indexOf('\n  export {', i) : j);
    };
    const SUB_RENDERERS = ['qpRenderRow', 'qpRenderCard', 'qpRenderSpacer', 'qpRenderCurrent',
      'qpRenderRotation', 'qpRenderTabs', 'qpRenderWallpaperPane', 'qpRenderAppearancePane',
      'qpRenderPlaybackPane', 'qpRenderViewBar', 'qpRenderList', 'qpRenderFoot',
      'qpRenderLibrarySection'];
    const qpStart = src.indexOf('function QuickPanel(');
    assert.ok(qpStart > 0, '找不到 QuickPanel（判据不得空转）');
    for (const n of SUB_RENDERERS) {
      const at = src.indexOf('function ' + n + '(');
      assert.ok(at >= 0 && at < qpStart,
        '快捷面板子渲染器 ' + n + ' 必须在 QuickPanel 之前声明（工厂作用域）');
    }
    const assy = bodyOf('QuickPanel');
    assert.ok(assy.includes('qpRenderCurrent(sel, current, playbackLive)')
      && bodyOf('qpRenderPlaybackPane').includes('qpRenderRotation(sel, groups, playable)')
      && assy.includes('qpRenderTabs(qpTab, switchQpTab)')
      // 壁纸档的装配挪进 qpRenderWallpaperPane（二级 bar + 三档内容，见 #503）：
      // 装配点调它、它再调库那一节 —— 两级都在工厂作用域里。
      && assy.includes('qpRenderWallpaperPane(') && bodyOf('qpRenderWallpaperPane').includes('qpRenderLibrarySection(')
      && assy.includes('qpRenderFoot(foot)'),
      'QuickPanel 必须是"派生 + 装配"：直接调子渲染器');
    assert.ok(!assy.includes('we-qp__item') && !assy.includes('we-qp__card') && !assy.includes('we-qp__current')
      && !assy.includes('we-qp__viewbar') && !assy.includes('we-qp__foot') && !assy.includes('we-qp__library'),
      'QuickPanel 体内不得再内联那批子树标记（已移入 qpRender* 子渲染器）');
    // 负对照：同一条判据对子渲染器本身必须判得出（标记确实在子渲染器里）——证明判据有牙。
    assert.ok(bodyOf('qpRenderRow').includes('we-qp__item') && bodyOf('qpRenderFoot').includes('we-qp__foot')
      && bodyOf('qpRenderViewBar').includes('we-qp__viewbar'),
      '负对照：item / foot / viewbar 标记必须落在对应的 qpRender* 子渲染器体内');
    // ── 删除入口在侧栏也要在（与设置页壁纸库同一套两段式）────────────────────────
    // 行 / 卡各一枚「删除」按钮（都调模块级的 requestDeleteWallpaper），确认/说明行由装配点
    // 画的**共用** renderDeleteRow 提供（一份标记，两个壳）。判据盯代码，负对照删调用点后
    // 同一条判据必须判红 —— 否则"侧栏没有删除"会静默回归。
    const bodyIn = (source, name) => {
      const i = source.indexOf('function ' + name + '(');
      const j = source.indexOf('\n  function ', i + 1);
      return source.slice(i, j === -1 ? source.indexOf('\n  export {', i) : j);
    };
    const hasDeleteEntry = (source, name) => bodyIn(source, name).includes('requestDeleteWallpaper(');
    assert.ok(hasDeleteEntry(src, 'qpRenderRow') && hasDeleteEntry(src, 'qpRenderCard')
      && assy.includes('renderDeleteRow(sel)'),
      '侧栏删除入口：行 / 卡各一枚删除按钮，且装配点画共用的确认/说明行');
    assert.ok(!hasDeleteEntry(src.replace('requestDeleteWallpaper(w)', 'noop(w)'), 'qpRenderRow'),
      '负对照：删掉渲染器里的调用点 ⇒ 同一条判据判红');
  }

  // ── B4-b2：虚拟面板的窗口必须跟随**祖先**滚动容器的尺寸 / 布局变化重测（issue #340）──
  // 侧栏官方档 sc === el，观察 el 就够了；但设置页库视图的网格随内容生长（max-height:none），
  // sc 是祖先容器 —— 容器变高时 el 的尺寸常常不变，只观察 el 会让 start/end 停在上一次
  // 测量的旧值（旧会话里"只能看到局部卡片"）。这里把 qpVirtWindow 的**原函数**放进最小
  // DOM 替身里跑行为，而不是只 grep 源码：
  //   · 容器变高且**不滚动**（稳定信号；缩小可能只是网格被动重排）⇒ 窗口必须自己扩大；
  //   · 容器只改相对位置（宿主换会话 / 插队头）⇒ MutationObserver 也要触发重测；
  //   · 卸载 ⇒ RO / MO / scroll 监听全部解绑。
  {
    const src = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
    // #532 S1-2：未测量不得全量渲染（1000 张库首帧全挂 DOM）。契约 = 首窗 QP_VP_FIRST 条 +
    // 下占位（按兜底列数折算，撑出滚动条、尾部可达）。判据带负对照自证有牙。
    const unmeasuredContract = (s) =>
      /const vEnd = vMeasured[\s\S]{0,200}?: Math\.min\(QP_VP_FIRST, filtered\.length\)/.test(s)
      && /const vBtmH = rowsAfter > 0\b/.test(s)
      && !/const vBtmH = vMeasured && rowsAfter > 0\b/.test(s)
      && /const vCols = vMeasured\b/.test(s);
    assert.ok(unmeasuredContract(src),
      '未测量（首帧 / 刚切视图）必须只渲染首窗 QP_VP_FIRST 条 + 按兜底列数补下占位，量完下一帧再收窄');
    assert.ok(!unmeasuredContract(src.replace('Math.min(QP_VP_FIRST, filtered.length)', 'filtered.length')),
      'negative control S1-2：未测量回退全量渲染时同一条判据必须判红');
    assert.ok(!unmeasuredContract(src.replace('const vBtmH = rowsAfter > 0', 'const vBtmH = vMeasured && rowsAfter > 0')),
      'negative control S1-2：未测量时丢下占位（尾部不可达）时同一条判据必须判红');
    assert.ok(src.includes('setListNode(node)'), '回调 ref 必须在 el 迟到时触发重测（#340 同族）');
    const constOf = (name) => {
      const m = new RegExp('const ' + name + ' = [^;]+;').exec(src);
      assert.ok(m, '找不到虚拟滚动常量 ' + name + '（判据不得空转）');
      return m[0];
    };
    const codeText = [
      ...[ 'QP_ROW_H', 'QP_ROW_GAP', 'QP_CARD_H', 'QP_CARD_GAP', 'QP_CARD_MIN', 'QP_VP_OVERSCAN', 'QP_VP_FIRST'
      ].map(constOf),
      'function qpFindScroller(el) {' + braceBody(src, 'qpFindScroller') + '}',
      'function qpVirtWindow(ref, count, itemH, gap, cards, tag, node) {' + braceBody(src, 'qpVirtWindow') + '}',
      'globalThis.__qpVirt = { qpFindScroller, qpVirtWindow };',
    ].join('\n');

    const makeNode = (tag) => ({
      tagName: String(tag).toUpperCase(),
      parentElement: null,
      clientWidth: 0, clientHeight: 0, scrollTop: 0, scrollHeight: 0, offsetWidth: 0,
      overflowY: 'visible',
      rect: { top: 0, height: 0 },
      listeners: {},
      querySelector: () => null,
      getBoundingClientRect() { return { top: this.rect.top, height: this.rect.height, width: this.clientWidth }; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= new Set()).add(fn); },
      removeEventListener(ev, fn) { if (this.listeners[ev]) this.listeners[ev].delete(fn); },
    });
    const body = makeNode('body');
    const sc = makeNode('div');            // 祖先滚动容器（设置页内容列）
    const wrap = makeNode('div');
    const el = makeNode('div');            // 虚拟网格（随内容生长，自身尺寸不随容器变）
    el.parentElement = wrap; wrap.parentElement = sc; sc.parentElement = body;
    sc.overflowY = 'auto'; sc.scrollHeight = 2000; sc.clientHeight = 300;
    sc.rect = { top: 0, height: 300 };
    el.clientWidth = 746; el.clientHeight = 300; el.rect = { top: 0, height: 300 };

    const ros = []; const mos = [];
    class FakeRO {
      constructor(cb) { this.cb = cb; this.targets = []; this.disconnected = false; ros.push(this); }
      observe(t) { this.targets.push(t); }
      disconnect() { this.disconnected = true; }
    }
    class FakeMO {
      constructor(cb) { this.cb = cb; this.targets = []; this.options = null; this.disconnected = false; mos.push(this); }
      observe(t, o) { this.targets.push(t); this.options = o; }
      disconnect() { this.disconnected = true; }
    }
    const qpWinState = { box: null };
    const qpCleanups = [];
    const ReactStub = {
      useState(init) {
        const box = { value: typeof init === 'function' ? init() : init };
        qpWinState.box = box;
        return [box.value, (u) => { box.value = typeof u === 'function' ? u(box.value) : u; }];
      },
      useRef: (v) => ({ current: v }),
      useEffect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') qpCleanups.push(cleanup); },
    };
    const rafQueue = [];
    const ctx = {
      React: ReactStub,
      document: { body },
      window: { addEventListener() {}, removeEventListener() {} },
      getComputedStyle: (n) => ({ overflowY: n.overflowY }),
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
      cancelAnimationFrame() {},
      ResizeObserver: FakeRO,
      MutationObserver: FakeMO,
    };
    vm.createContext(ctx);
    new vm.Script(codeText, { filename: 'quick-panel-virt.js' }).runInContext(ctx);
    const { qpVirtWindow } = ctx.__qpVirt;
    const flushRaf = () => { const q = rafQueue.splice(0); q.forEach((fn) => fn()); };
    const fire = (insts) => insts.forEach((i) => i.cb());

    // 初始：容器 300px、网格 5 列 ⇒ 只画 9 行（45 条），200 条里其余都靠 spacer 撑开。
    // coreStart/coreEnd 是**不含 overscan** 的视口内核（300px / 100px 行距 = 3 行 = 15 条），
    // 渲染侧只给内核内的行挂图片 src（S4-2）。
    qpVirtWindow({ current: el }, 200, 92, 8, true, 'normal');
    assert.equal(qpWinState.box.value.end, 45, '初始窗口按祖先容器高度测量（300px / 5 列 = 45 条）');
    assert.equal(qpWinState.box.value.coreStart, 0, '初始内核下界 = 0（未滚动）');
    assert.equal(qpWinState.box.value.coreEnd, 15, '初始内核上界 = 15（视口 300px 只覆盖 3 行，缓冲行不算内核）');
    const scRo = ros.filter((r) => r.targets.includes(sc));
    assert.ok(scRo.length >= 1, 'ResizeObserver 必须观察祖先滚动容器 sc（#340 的根因）');

    // 稳定复现：容器放大到 746px、**不滚动**，只触发 sc 自己的尺寸回调 ⇒ 窗口必须立即扩到 70 条。
    sc.clientHeight = 746; sc.rect.height = 746;
    fire(scRo);
    flushRaf();
    assert.equal(qpWinState.box.value.end, 70, '祖先容器变高且不滚动时窗口必须自动重测（放大是稳定信号）');
    assert.equal(qpWinState.box.value.coreEnd, 40, '容器 746px 增高 ⇒ 内核上界跟着到 40（8 行）');

    // 容器尺寸不变、只改相对位置（网格被宿主整体上移 400px）⇒ MutationObserver 触发重测。
    const scMo = mos.filter((m) => m.targets.includes(sc));
    assert.ok(scMo.length >= 1 && scMo[0].options && scMo[0].options.attributes === true
      && String(scMo[0].options.attributeFilter) === 'class,style',
      'MutationObserver 必须观察 sc 的 class/style（尺寸不变、位置变的布局切换）');
    el.rect.top = -400;
    fire(scMo);
    flushRaf();
    assert.equal(qpWinState.box.value.end, 90, 'sc 布局位置变化必须触发重测（hidden 400px ⇒ 18 行 = 90 条）');
    assert.equal(qpWinState.box.value.coreStart, 20, '滚过 400px ⇒ 内核下界 = 20（第 5 行起，不含 overscan 缓冲）');
    assert.equal(qpWinState.box.value.coreEnd, 60, '滚过 400px、视口 746px ⇒ 内核上界 = 60（4..11 共 8 行 = 40 条）');

    // 卸载：两类观察器与 scroll 监听都要解绑（否则旧会话切走后仍会被宿主布局反复唤醒）。
    qpCleanups.forEach((fn) => fn());
    assert.ok(ros.every((r) => r.disconnected) && mos.every((m) => m.disconnected),
      '卸载时必须断开 ResizeObserver / MutationObserver');
    assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0, '卸载时必须移除 scroll 监听');
  }

  // ── B4-b2b：滚动容器**迟到**时也必须补挂监听（隐藏子树里预挂的会话 tab 身体）──────────
  // 官方档 tab 身体在非活动会话的 hidden 子树里预挂（keepMounted）：加载时 display:none ⇒
  // scrollHeight/clientHeight 都是 0，qpFindScroller 返回 null。会话切过来（hidden 去掉）
  // 容器才出现。老实现只在 effect 挂载时挂一次 scroll 监听，sc 迟到 ⇒ 永远没人挂，RO 触发的
  // 那次 measure 把窗口收成一小段后就再也不重测（"新会话只显示一部分壁纸、滚到底没有更多"）。
  // 判据：显示后窗口必须重测，且**迟到的 sc 也补挂了 scroll 监听**，真滚动能继续翻。
  {
    const src = readFileSync(new URL('../../src/ui/quick-panel.js', import.meta.url), 'utf8');
    // #532 S1-2 同上：未测量只画首窗 + 下占位，不再全量。
    assert.ok(/const vEnd = vMeasured[\s\S]{0,200}?: Math\.min\(QP_VP_FIRST, filtered\.length\)/.test(src)
      && /const vBtmH = rowsAfter > 0\b/.test(src) && !/const vBtmH = vMeasured && rowsAfter > 0\b/.test(src),
      '未测量（首帧 / 刚切视图）只画首窗 QP_VP_FIRST 条 + 下占位，量完下一帧再收窄');
    assert.ok(src.includes('setListNode(node)'), '回调 ref 必须在 el 迟到时触发重测（#340 同族）');
    const constOf = (name) => {
      const m = new RegExp('const ' + name + ' = [^;]+;').exec(src);
      assert.ok(m, '找不到虚拟滚动常量 ' + name + '（判据不得空转）');
      return m[0];
    };
    const codeText = [
      ...[ 'QP_ROW_H', 'QP_ROW_GAP', 'QP_CARD_H', 'QP_CARD_GAP', 'QP_CARD_MIN', 'QP_VP_OVERSCAN', 'QP_VP_FIRST'
      ].map(constOf),
      'function qpFindScroller(el) {' + braceBody(src, 'qpFindScroller') + '}',
      'function qpVirtWindow(ref, count, itemH, gap, cards, tag, node) {' + braceBody(src, 'qpVirtWindow') + '}',
      'globalThis.__qpVirt = { qpFindScroller, qpVirtWindow };',
    ].join('\n');

    const makeNode = (tag) => ({
      tagName: String(tag).toUpperCase(),
      parentElement: null,
      clientWidth: 0, clientHeight: 0, scrollTop: 0, scrollHeight: 0, offsetWidth: 0,
      overflowY: 'visible',
      rect: { top: 0, height: 0 },
      listeners: {},
      querySelector: () => null,
      getBoundingClientRect() { return { top: this.rect.top, height: this.rect.height, width: this.clientWidth }; },
      addEventListener(ev, fn) { (this.listeners[ev] ||= new Set()).add(fn); },
      removeEventListener(ev, fn) { if (this.listeners[ev]) this.listeners[ev].delete(fn); },
    });
    const body = makeNode('body');
    const sc = makeNode('div');            // 会话可见后才出现的滚动容器（挂载时量不到）
    const el = makeNode('div');            // 虚拟网格
    el.parentElement = sc; sc.parentElement = body;

    const ros = []; const mos = [];
    class FakeRO {
      constructor(cb) { this.cb = cb; this.targets = []; this.disconnected = false; ros.push(this); }
      observe(t) { if (!this.targets.includes(t)) this.targets.push(t); }
      unobserve(t) { this.targets = this.targets.filter((x) => x !== t); }
      disconnect() { this.disconnected = true; }
    }
    class FakeMO {
      constructor(cb) { this.cb = cb; this.targets = []; this.options = null; this.disconnected = false; mos.push(this); }
      observe(t, o) { if (!this.targets.includes(t)) this.targets.push(t); this.options = o; this.disconnected = false; }
      // 浏览器的 MutationObserver 只能断开整组观察。
      disconnect() { this.targets = []; this.disconnected = true; }
    }
    const qpWinState = { box: null };
    const qpCleanups = [];
    const ReactStub = {
      useState(init) {
        const box = { value: typeof init === 'function' ? init() : init };
        qpWinState.box = box;
        return [box.value, (u) => { box.value = typeof u === 'function' ? u(box.value) : u; }];
      },
      useRef: (v) => ({ current: v }),
      useEffect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') qpCleanups.push(cleanup); },
    };
    const rafQueue = [];
    const ctx = {
      React: ReactStub,
      document: { body },
      window: { addEventListener() {}, removeEventListener() {} },
      getComputedStyle: (n) => ({ overflowY: n.overflowY }),
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
      cancelAnimationFrame() {},
      ResizeObserver: FakeRO,
      MutationObserver: FakeMO,
    };
    vm.createContext(ctx);
    new vm.Script(codeText, { filename: 'quick-panel-virt-late-sc.js' }).runInContext(ctx);
    const { qpVirtWindow } = ctx.__qpVirt;
    const flushRaf = () => { const q = rafQueue.splice(0); q.forEach((fn) => fn()); };
    const fire = (insts) => insts.forEach((i) => i.cb());

    // 隐藏态挂载：没有任何可滚祖先 ⇒ 量不到 sc
    qpVirtWindow({ current: el }, 200, 92, 8, true, 'normal');
    assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
      '前提自检：隐藏子树里挂载时解析不到 sc，此刻不可能有 scroll 监听');
    assert.equal(qpWinState.box.value.end, 30,
      '量不到尺寸（隐藏子树 / 未布局）⇒ 先按首窗 QP_VP_FIRST 兜底，不把全库挂进 DOM');
    assert.equal(qpWinState.box.value.cols, 0, '未测量首窗的 cols 必须为 0（渲染侧据此按未测量补占位）');
    assert.equal(qpWinState.box.value.coreEnd, 30, '未测量首窗整窗按内核内处理（≤ QP_VP_FIRST 条）');

    // 首窗的卡片还不足以撑出滚动条，必须先用宿主内容列的高度算出窗口和占位。
    // 如果此时把可见高度视作无穷大，React 会短暂挂载整个库，再于下一轮撤掉。
    sc.overflowY = 'auto'; sc.scrollHeight = 300; sc.clientHeight = 300;
    sc.rect = { top: 0, height: 300 };
    el.overflowY = 'auto'; el.clientWidth = 746; el.clientHeight = 100; el.scrollHeight = 100;
    el.rect = { top: 0, height: 100 };
    const elRo = ros.filter((r) => r.targets.includes(el));
    assert.ok(elRo.length >= 1, 'el 的 ResizeObserver 必须一直观察（隐藏态挂载也要挂）');
    fire(elRo);
    flushRaf();
    assert.equal(qpWinState.box.value.end, 45, '首窗尚未溢出，也只渲染宿主视口和缓冲行，不展开全部 200 张');
    assert.equal(qpWinState.box.value.coreEnd, 15, '未溢出的网格不会抢占实际宿主视口');
    sc.scrollHeight = 2000;
    el.clientHeight = 300; el.scrollHeight = 300; el.rect.height = 300;
    fire(elRo);
    flushRaf();
    assert.equal(qpWinState.box.value.end, 45,
      'sc 迟到出现后必须重测窗口（300px / 5 列 = 45 条）');
    assert.equal(qpWinState.box.value.coreEnd, 15, '显示后内核上界 = 15（视口 300px 只覆盖 3 行）');
    assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 1,
      '迟到的 sc 必须补挂 scroll 监听（本次 bug 的根因）');
    assert.ok(mos.some((m) => m.targets.includes(sc)),
      '迟到的 sc 也要挂 MutationObserver（尺寸不变、只改 class/style 的布局切换）');

    // 真滚动必须继续重测（老实现这里没有监听 ⇒ 永远停在 45 条）
    el.rect.top = -400;
    sc.listeners.scroll.forEach((fn) => fn());
    flushRaf();
    assert.equal(qpWinState.box.value.end, 65,
      '补挂的 scroll 监听必须生效（滚出 400px ⇒ 13 行 = 65 条）');
    assert.equal(qpWinState.box.value.coreStart, 20, '滚出 400px ⇒ 内核下界 = 20（第 5 行）');
    assert.equal(qpWinState.box.value.coreEnd, 35, '滚出 400px、视口 300px ⇒ 内核上界 = 35（4..6 共 3 行）');

    // 换容器（同一组件换壳 / 祖先滚动容器被替换）：旧容器必须摘监听并 unobserve，
    // 新容器补挂 —— 只在卸载时 disconnect 会随换壳次数累积被观察目标。
    const sc2 = makeNode('div');
    el.parentElement = sc2; sc2.parentElement = body;
    sc.overflowY = 'visible';
    sc2.overflowY = 'auto'; sc2.scrollHeight = 3000; sc2.clientHeight = 300; sc2.rect = { top: 0, height: 300 };
    el.rect = { top: 0, height: 300 };
    fire(ros.filter((r) => r.targets.includes(el)));
    flushRaf();
    assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
      '换容器后旧容器必须摘掉 scroll 监听');
    assert.equal((sc2.listeners.scroll && sc2.listeners.scroll.size) || 0, 1,
      '换容器后新容器必须挂上 scroll 监听');
    assert.ok(ros.every((r) => !r.targets.includes(sc)) && mos.every((m) => !m.targets.includes(sc)),
      '换容器后旧容器必须从 ResizeObserver / MutationObserver 上解绑');
    assert.ok(ros.some((r) => r.targets.includes(sc2)) && mos.some((m) => m.targets.includes(sc2)),
      '换容器后新容器必须被 RO / MO 观察');

    // 网格自身变成滚动容器，随后又切回宿主滚动。网格的尺寸观察不能被一同摘掉。
    el.scrollHeight = 1000;
    fire(elRo);
    flushRaf();
    assert.equal(el.listeners.scroll?.size, 1, '网格自身确实溢出时优先自身');
    el.scrollHeight = el.clientHeight;
    fire(elRo);
    flushRaf();
    assert.equal(el.listeners.scroll?.size, 0, '切回宿主滚动后摘除网格滚动监听');
    assert.ok(ros.some(r => r.targets.includes(el) && r.targets.includes(sc2)), '网格和宿主都能接收尺寸变化');

    // 卸载：迟挂的监听与观察器都要解绑
    qpCleanups.forEach((fn) => fn());
    assert.equal((sc.listeners.scroll && sc.listeners.scroll.size) || 0, 0,
      '卸载时必须移除补挂的 scroll 监听');
    assert.ok(ros.every((r) => r.disconnected) && mos.every((m) => m.disconnected),
      '卸载时必须断开 ResizeObserver / MutationObserver');
  }
}
