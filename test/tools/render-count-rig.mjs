#!/usr/bin/env node
/**
 * render-count-rig.mjs —— **渲染量计数台**（手动工具，不进 `npm run verify` 链）。
 *
 * 回答的问题：**一次 emit 引发的「库视图」重渲染，在 VDOM 层有多大？**
 * 单元守卫只能证明"某个字段没被重复计算"，证明不了"重渲染的元素量"；这个装置把
 * 元素数 / i18n 调用数 / createElement 循环耗时打成数字，用于：
 *   · 渲染扇出改动的 A/B 对照（比如"classic CD 档 vs 固定档""派生 memo 前后"）；
 *   · 给"是否值得引入 React.memo / 虚拟化"提供量级依据。
 *
 * 加载什么：**真的 `src/picker/picker-modal.js`**（它就是要被内联进产物的那一份），
 * 单独 import，配一个**计数版 `React.createElement`** 与**计数版 `weT`**；缺的全局
 * 按名字自动补替身（只为跑通本装置，不代表真实语义）。
 *
 * ⚠️ 装置的局限（结论必须连这句一起读）：
 *   · 这是 **Node 里的 VDOM 计数**，**不**做 DOM diff / 布局 / 绘制 —— 量的是宿主无关的那部分；
 *   · 函数组件（如 `VinylRecord`）只按 1 个元素计，不展开其内部；
 *   · 「耗时(µs)」只是 createElement 循环的 Node 时间，不能当浏览器 ms 读；
 *     **元素数 / weT 次数**才是可直接做棘轮的确定量。
 *
 * 用法：
 *   node test/tools/render-count-rig.mjs
 *   node test/tools/render-count-rig.mjs --inventory 2600 --hidden 40
 *   node test/tools/render-count-rig.mjs --json
 *
 * 退出码：0 = 拿到结果；1 = 装置失败（渲染器抛错）；2 = 用法错误（**不给假绿**）。
 */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法: node test/tools/render-count-rig.mjs [--inventory N] [--hidden N] [--json]');
  process.exit(0);
}
const INVENTORY = Number(argOf('--inventory', '2600'));
const HIDDEN = Number(argOf('--hidden', '40'));
const AS_JSON = argv.includes('--json');
if (!Number.isInteger(INVENTORY) || INVENTORY <= 0 || !Number.isInteger(HIDDEN) || HIDDEN < 0) {
  console.error('用法错误：--inventory 必须是正整数、--hidden 必须是非负整数');
  process.exit(2);
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MODULE = pathToFileURL(resolve(ROOT, 'src/picker/picker-modal.js')).href;

// ── 计数版 React / weT ───────────────────────────────────────────────────────
let elements = 0;
let weTCalls = 0;
let componentElements = 0;

/** React #31 校验（与 test/ 下各冒烟的替身同一口径）：对象子节点必须是元素（带 type）。 */
function badChild(c) {
  if (c === null || c === undefined || typeof c === 'boolean' || typeof c === 'string' || typeof c === 'number') return null;
  if (Array.isArray(c)) { for (const x of c) { const b = badChild(x); if (b) return b; } return null; }
  if (typeof c === 'object' && c.type) return null;
  return c;
}
function assertChildren(children) {
  for (const c of children) {
    const bad = badChild(c);
    if (bad) throw new Error('React #31：无效子节点（对象不能作为子节点）: ' + JSON.stringify(Object.keys(bad)).slice(0, 80));
  }
}

function countedCreateElement(type, props, ...children) {
  assertChildren(children);
  elements++;
  if (typeof type === 'function') componentElements++;
  return { type, props: props || null, children };
}
globalThis.React = {
  Fragment: 'Fragment',
  createElement: countedCreateElement,
  useState() { throw new Error('renderer must not call hooks'); },
  useEffect() { throw new Error('renderer must not call hooks'); },
  useRef() { throw new Error('renderer must not call hooks'); },
};
globalThis.Fragment = 'Fragment';

function identityWeT(key, params) {
  weTCalls++;
  const text = String(key);
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
}
globalThis.weT = identityWeT;

// ── 依赖自动发现：缺什么补什么（只求跑通，不求语义）────────────────────────
const noop = () => null;
const supplied = new Set();
function supply(name) {
  if (supplied.has(name)) return;
  supplied.add(name);
  if (/^(?:PICKER|QP|WE|ROPE|THEME|FONT)_/.test(name) || /_LABELS$|_VALUES$|_TIERS$/.test(name)) {
    globalThis[name] = new Proxy({}, { get: () => undefined });
    return;
  }
  // 名字像组件（大写开头）就按组件给；其余一律按"可调用 + 可属性读取"的万能函数给。
  if (/^[A-Z]/.test(name)) {
    globalThis[name] = (props, ...children) => countedCreateElement(name, props || {}, ...children);
    return;
  }
  const fn = function stub() { return undefined; };
  globalThis[name] = new Proxy(fn, {
    get(target, prop) {
      if (prop === 'then') return undefined;
      return () => undefined;
    },
  });
}

// ── 合成库存 ─────────────────────────────────────────────────────────────────
const TYPES = ['video', 'web', 'image', 'scene'];
function makeWallpaper(i) {
  return {
    id: 'w' + i,
    title: 'Wallpaper ' + i + ' 名称',
    type: TYPES[i % 4],
    preview: 'http://host/thumb/w' + i + '.jpg',
    media: 'http://host/file/w' + i + '.mp4',
    sceneLive: i % 3 === 0,
    webLive: i % 5 === 0,
    hasCustomFrame: i % 7 === 0,
    own: i % 11 === 0,
    portable: false,
    installDir: null,
    sceneVideo: null,
    rating: 'everyone',
  };
}
const inventory = Array.from({ length: INVENTORY }, (_, i) => makeWallpaper(i));
const hiddenList = Array.from({ length: HIDDEN }, (_, i) => makeWallpaper(100000 + i));

function makeCtx(over) {
  const base = {
    sel: Object.assign({
      id: 'w7',
      playing: true,
      pickerOpen: true,
      pickerDraft: false,
      modalView: 'normal',
      pickerLayout: 'fixed',
      batchMode: false,
      batchSelected: [],
      armedConfirm: '',
      deleteError: '',
      search: '',
      editing: null,
      url: 'http://host/file/w7.mp4',
      type: 'video',
      videoPlaying: true,
    }, (over && over.sel) || {}),
    playableList: inventory,
    hiddenList,
    cdMode: false,
    vwin: { start: 0, end: 0, cols: 0, cards: true, tag: 'normal' },
    gridRef: { current: null },
    onClear: noop, onTogglePlay: noop, closePicker: noop, onToggleBatchMode: noop,
    onArmConfirm: noop, onDisarmConfirm: noop, onBatchHide: noop, onBatchCancel: noop,
    onSearchInput: noop, onPickCard: noop,
    onShowNormalView: noop, onShowHiddenView: noop, onShowWorkshopView: noop,
    onRatingToggle: noop, onTypeToggle: noop, onOrientationChange: noop,
    onFolderFilterChange: noop,
  };
  if (over) {
    for (const k of Object.keys(over)) {
      if (k === 'sel') continue;
      base[k] = over[k];
    }
  }
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol') return undefined;
      return noop;
    },
  });
}

function resetCounters() { elements = 0; weTCalls = 0; componentElements = 0; }

const cases = [
  { name: '固定档 · 首帧（未量到窗口，PICKER_VP_FIRST）', ctx: makeCtx({}) },
  {
    name: '固定档 · 量到窗口（5 列，窗口 20..80）',
    ctx: makeCtx({ vwin: { start: 20, end: 80, cols: 5, cards: true, tag: 'normal' } }),
  },
  {
    name: 'classic CD 档（cdMode：不虚拟化，全量渲染）',
    ctx: makeCtx({ sel: { pickerLayout: 'classic' }, cdMode: true }),
  },
  {
    name: '隐藏页 · 量到窗口（5 列，窗口 0..40）',
    ctx: makeCtx({
      sel: { modalView: 'hidden' },
      vwin: { start: 0, end: 40, cols: 5, cards: true, tag: 'hidden' },
    }),
  },
];

let mod = null;
try {
  for (let attempt = 0; attempt < 400; attempt++) {
    try {
      mod = await import(MODULE);
      break;
    } catch (err) {
      const m = /^(\w+) is not defined$/.exec(String(err && err.message));
      if (!m || supplied.has(m[1])) throw err;
      supply(m[1]);
    }
  }
  if (!mod) throw new Error('渲染器加载失败（依赖自动补全 400 次仍未就绪）');

  const rows = [];
  for (const c of cases) {
    let ok = false;
    for (let attempt = 0; attempt < 400 && !ok; attempt++) {
      try {
        resetCounters();
        const t0 = process.hrtime.bigint();
        mod.renderPickerModal(c.ctx);
        const t1 = process.hrtime.bigint();
        rows.push({
          name: c.name,
          elements,
          components: componentElements,
          weT: weTCalls,
          us: Number(t1 - t0) / 1000,
        });
        ok = true;
      } catch (err) {
        const m = /^(\w+) is not defined$/.exec(String(err && err.message));
        if (!m || supplied.has(m[1])) throw err;
        supply(m[1]);
      }
    }
    if (!ok) throw new Error('该形态依赖自动补全 400 次仍未就绪：' + c.name);
  }

  const summary = { inventory: INVENTORY, hidden: HIDDEN, rows };
  const fixedMeasured = rows[1];
  const classic = rows[2];
  if (classic && fixedMeasured) {
    summary.classicVsFixed = {
      elements: Number((classic.elements / Math.max(1, fixedMeasured.elements)).toFixed(1)),
      weT: Number((classic.weT / Math.max(1, fixedMeasured.weT)).toFixed(1)),
    };
  }

  if (AS_JSON) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('库视图（renderPickerModal）单次渲染计数 —— 库存 ' + INVENTORY + ' 张、隐藏 ' + HIDDEN + ' 张');
    console.log(
      '形态'.padEnd(44)
      + 'React 元素'.padStart(12)
      + 'weT 调用'.padStart(12)
      + '耗时(µs)'.padStart(12),
    );
    for (const r of rows) {
      console.log(
        r.name.padEnd(44)
        + String(r.elements).padStart(12)
        + String(r.weT).padStart(12)
        + r.us.toFixed(0).padStart(12),
      );
    }
    if (summary.classicVsFixed) {
      console.log('');
      console.log('放大倍数（classic / 固定档量到窗口）：'
        + summary.classicVsFixed.elements + '× 元素，'
        + summary.classicVsFixed.weT + '× weT');
    }
    console.log('');
    console.log('注：Node VDOM 计数，不含 DOM diff / 布局 / 绘制；函数组件按 1 元素计、不展开。');
    console.log('    库视图打开期间，每次 emit 都会重跑上述整棵树。');
  }
} catch (err) {
  console.error('装置失败：' + (err && err.stack ? err.stack : String(err)));
  process.exit(1);
}
