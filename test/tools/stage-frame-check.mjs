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
}
}
