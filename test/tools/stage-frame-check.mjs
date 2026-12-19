/**
 * #478 回归：新会话空态（无对话流）下 Beta 内圆角玻璃挖孔仍须命中主画窗。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度），自带 DOM 几何夹具；
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别为判据助手。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';

export function runStageFrameChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── #478 回归：新会话空态（无对话流）下 Beta 内圆角玻璃挖孔仍须命中主画窗 ──────
{
  const cutoutSrc = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
  const makeNode = (opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const node = {
      nodeType: 1,
      parentElement: null,
      children: [],
      _display: opts.display || 'flex',
      _rect: opts.rect || { left: 260, top: 40, width: 960, height: 760 },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { return this._rect; },
      appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
      matchesSingle(sel) {
        const m = sel.trim().match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (!m) return false;
        const val = attrs.get(m[1]);
        return m[2] === undefined ? attrs.has(m[1]) : val === m[2];
      },
      querySelector(selector) {
        const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
        const queue = [...this.children];
        while (queue.length) {
          const cur = queue.shift();
          if (parts.some((p) => cur.matchesSingle(p))) return cur;
          queue.push(...cur.children);
        }
        return null;
      },
    };
    return node;
  };

  const loadCutout = (getComputedStyleFn) => {
    const scope = new Proxy({
      getComputedStyle: getComputedStyleFn,
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    return new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(cutoutSrc) + '\nreturn { findWeStageFrameElement }; }')(scope);
  };

  const { findWeStageFrameElement } = loadCutout((el) => ({ display: el._display, visibility: 'visible' }));

  const buildShell = (buildStage) => {
    const body = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const frameRoot = makeNode({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const appRow = makeNode({ rect: { left: 0, top: 40, width: 1280, height: 760 } });
    const sidebar = makeNode({ attrs: { 'data-slot': 'sidebar' }, rect: { left: 0, top: 40, width: 260, height: 760 } });
    const stageCol = makeNode({ rect: { left: 260, top: 40, width: 1020, height: 760 } });
    buildStage(stageCol);
    appRow.appendChild(sidebar);
    appRow.appendChild(stageCol);
    frameRoot.appendChild(appRow);
    body.appendChild(frameRoot);
    return {
      body,
      documentElement: body,
      stageCol,
      querySelector: (sel) => body.querySelector(sel),
    };
  };

  // 场景 1：新会话空态，[data-slot="main.conversation"] 为 display: contents，内部仅有 [data-composer-seat]
  const emptyDoc = buildShell((stageCol) => {
    const mainConv = makeNode({
      attrs: { 'data-slot': 'main.conversation' },
      display: 'contents',
      rect: { left: 0, top: 0, width: 0, height: 0 },
    });
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    mainConv.appendChild(composer);
    stageCol.appendChild(mainConv);
  });
  check(findWeStageFrameElement(emptyDoc) === emptyDoc.stageCol,
    '#478：新会话空态（main.conversation 为 display: contents 且无对话流）仍须精准回溯到主画窗列');

  // 场景 2：仅有 [data-composer-seat]（无 main.conversation 包裹）也能回溯到主画窗列
  const composerOnlyDoc = buildShell((stageCol) => {
    const composer = makeNode({
      attrs: { 'data-composer-seat': '1' },
      rect: { left: 360, top: 420, width: 720, height: 120 },
    });
    stageCol.appendChild(composer);
  });
  check(findWeStageFrameElement(composerOnlyDoc) === composerOnlyDoc.stageCol,
    '#478：仅存在 [data-composer-seat] 时仍须命中主画窗列且不吞并左侧栏');

  // 场景 3：活跃对话态（[data-chat-flow]）保持原有命中结果
  const activeDoc = buildShell((stageCol) => {
    const chatFlow = makeNode({
      attrs: { 'data-chat-flow': '1' },
      rect: { left: 260, top: 40, width: 1020, height: 640 },
    });
    stageCol.appendChild(chatFlow);
  });
  check(findWeStageFrameElement(activeDoc) === activeDoc.stageCol,
    '#478：活跃对话态（[data-chat-flow]）回溯行为零回归');

  // 场景 4：非对话页面（插件 / 插件市场 / 自动化任务 / 代码评审 / 更多 等）——无任何对话锚点。
  // 真实 DOM 里 frame 的直接子列是 sidebarCol / centerCol / rightbarCol / bottomRow /
  // overlayLayer / handle（hash 类名，不写死）。必须靠 fallback 选中 centerCol 那列，
  // 且绝不能选中浮层（overlayLayer 面积更大、absolute、pointer-events:none）/ 手柄。
  {
    const body = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const frameRoot = makeNode({ attrs: { 'data-we-titlebar-anchor': '1' }, rect: { left: 0, top: 0, width: 1280, height: 800 } });
    const sidebarCol = makeNode({ attrs: { 'data-slot': 'sidebar' }, rect: { left: 0, top: 0, width: 260, height: 800 } });
    const centerCol = makeNode({ rect: { left: 260, top: 0, width: 1020, height: 800 } });
    const rightbarCol = makeNode({ rect: { left: 1260, top: 0, width: 0, height: 800 } });
    const bottomRow = makeNode({ rect: { left: 0, top: 800, width: 1280, height: 0 } });
    const overlayLayer = makeNode({ rect: { left: 0, top: 0, width: 1280, height: 800 } });
    overlayLayer._pos = 'absolute';
    overlayLayer._pe = 'none';
    const handle = makeNode({ rect: { left: 1272, top: 0, width: 8, height: 800 } });
    handle._pos = 'absolute';
    // order matches real frame children order (sidebarCol, centerCol, rightbarCol, bottomRow, overlayLayer, handle)
    for (const [c] of [[sidebarCol], [centerCol], [rightbarCol], [bottomRow], [overlayLayer], [handle]]) frameRoot.appendChild(c);
    body.appendChild(frameRoot);
    const plainPageDoc = { body, documentElement: body, querySelector: (s) => body.querySelector(s) };

    const styledCutout = loadCutout((el) => ({
      display: el._display || 'block', visibility: 'visible',
      position: el._pos || 'static', pointerEvents: el._pe || 'auto',
    }));
    check(styledCutout.findWeStageFrameElement(plainPageDoc) === centerCol,
      '非对话页面（无对话锚点）：fallback 必须命中 centerCol 主内容列');
    check(styledCutout.findWeStageFrameElement(plainPageDoc) !== overlayLayer,
      '非对话页面 fallback 绝不能选中 overlayLayer（absolute + pointer-events:none 的大矩形）');
    // 负对照：旧实现（仅 anchor 路径，无 fallback）在这些页面会返回 null —— 证明上面判据不是恒真。
    // 用一个只有 frame 子列（没有对话锚点）的文档 + 不带 fallback 的版本（loadCutout 加载的
    // findWeStageFrameElement 是当前实现，带 fallback；此处用「空壳页」——frame 子列无候选）。
    const emptyShell = buildShell(() => {});
    check(styledCutout.findWeStageFrameElement(emptyShell) === null,
      '负对照：空壳页（frame 子列里没有候选列）仍返回 null（判据不恒真）');
    // 有牙的负对照：把 fallback 剥掉（等价于回退修复），同一条判据必须判红。
    const cutoutSrc2 = readFileSync(new URL('../../src/ui/shell-cutout.js', import.meta.url), 'utf8');
    const stripped = cutoutSrc2.replace(/return findWeStageFrameColumnFallback\(doc, frameRoot\);/, 'return null;');
    check(stripped !== cutoutSrc2, '负对照前件：要能剥掉 fallback 那一行（锚点没漂移）');
    const noFallbackLoader = (getComputedStyleFn) => {
      const scope = new Proxy({ getComputedStyle: getComputedStyleFn }, {
        has: (t, k) => (k in t) || !(k in globalThis),
        get: (t, k) => (k in t ? t[k] : () => undefined),
        set: () => true,
      });
      return new Function('__scope', 'with (__scope) { ' + stripExportBlocks(stripped) + '\nreturn { findWeStageFrameElement }; }')(scope);
    };
    const noFallback = noFallbackLoader((el) => ({
      display: el._display || 'block', visibility: 'visible',
      position: el._pos || 'static', pointerEvents: el._pe || 'auto',
    }));
    check(noFallback.findWeStageFrameElement(plainPageDoc) === null,
      '负对照：没有 fallback（修复前）这些页面返回 null ⇒ 内圆失效（判据有牙）');
  }
}
}
