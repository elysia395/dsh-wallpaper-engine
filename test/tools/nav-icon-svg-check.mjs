/**
 * #194①：设置导航图标补丁必须换入真正的 <svg>（且带宿主 class），不是外层 span。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度），自带假 DOM 与变异器；
 * 由 verify-client 在原位置调用。入口使用 check() 供 guard-targets 识别。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripExportBlocks } from './js-text.mjs';

export function runNavIconSvgChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── issue #194①：设置导航图标补丁换上去的必须是 **svg 本身**（不是包一层 span）──────
// 事故：官方设置 nav 的图标是 shell 的 navIcon(id) 直接渲染的 `<svg class="…navIcon">` ——
// 它是 navCell（`display:flex; align-items:center`）的**直接** flex 项，被块化后精确居中；
// 而本插件的 DOM 补丁换成"一个 `<span>` + 里面一个行内 svg"：行内 svg 坐在 span 自己行盒的
// **基线**上，继承来的 `line-height:22px` 在它底下留出降部空隙 ⇒ 图标整体比文字高约 2px，
// 正是用户报障的截图（"图标和文字没上下居中对齐"）。第二半根因是类名：`SVGElement.className`
// 是 **SVGAnimatedString 对象**，`span.className = iconEl.className` 会被字符串化成
// `"[object SVGAnimatedString]"` ⇒ shell 的 `flex:none` 等尺寸/弹性约束一起丢。
// 判据（唯一真源）：补丁交给 replaceChild 的那个元素必须**本身是 svg**、且带上宿主那一格的
// class；两个负对照各打一半（包 span / 用 className 属性取类名），与正判据共用这一条。
{
  // ⚠️ 先归一成 LF（`\r\n?` → `\n`）：CI 的 Windows 检出是 CRLF（`core.autocrlf=true`），而
  //    本组两条负对照的锚点是**跨行**字面量 —— 不归一时一个字都匹配不到、`replace` 原样返回
  //    ⇒ 判据会在 Windows 上红成"锚点漂了"（实测：本判据第一次跑 CI 就是这么红的）。
  //    与 verify-glass-surfaces / verify-scene-live 同一口径、同一处方。
  const navRaw = readFileSync(new URL('../../src/ui/nav-icon.js', import.meta.url), 'utf8');
  const navSrc = navRaw.replace(/\r\n?/g, '\n');
  const navSwapOk = (el) => !!el && el.tagName === 'svg' && el.attrs.class === 'Dws9Sa_navIcon';

  const navEl = (tag) => {
    const attrs = {};
    return {
      tagName: tag, attrs, children: [], nodeType: 1,
      // 真 DOM 的语义差：SVG 元素的 className 是 SVGAnimatedString **对象**（本 issue 第二半
      // 根因），HTML 元素才是字符串 —— 负对照②靠这条差异把"用属性取类名"那条路判红。
      get className() { return tag === 'svg' ? { baseVal: attrs.class || '' } : (attrs.class || ''); },
      set className(v) { attrs.class = String(v); },
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      appendChild(c) { this.children.push(c); return c; },
      // 假 DOM 不解析标记：任何 innerHTML 都产出一个 svg 子节点（判据查的是"补丁换上的是不是
      // svg 元素"，不是"字符串解析对不对"—— 后者由 weIconSvgString 的静态形状承担）。
      set innerHTML(v) { this._html = String(v); this.children = [navEl('svg')]; },
      get firstElementChild() { return this.children[0] || null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get childElementCount() { return this.children.length; },
    };
  };

  // 跑真源码（可换成变异版）：返回补丁交给 btn.replaceChild 的那个元素。
  const runNavPatch = (src) => {
    const btn = navEl('button');
    const hostIcon = navEl('svg');            // 宿主的兜底齿轮：它本身就是那个 svg
    hostIcon.setAttribute('class', 'Dws9Sa_navIcon');
    btn.textContent = '壁纸引擎';
    btn.appendChild(hostIcon);
    btn.appendChild(navEl('span'));
    let swapped = null;
    btn.replaceChild = (node, old) => {
      swapped = node;
      btn.children = btn.children.map((c) => (c === old ? node : c));
      return old;
    };
    const body = navEl('body');
    body.querySelectorAll = (sel) => (sel === 'nav button' ? [btn] : []);
    const scope = new Proxy({
      document: { body, createElement: navEl, querySelector: () => null },
      MutationObserver: class { observe() {} disconnect() {} },
      weT: (s) => s,
      weOnLocaleChange: () => () => {},
    }, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    const mod = new Function('__scope',
      'with (__scope) { ' + stripExportBlocks(src) + '\nreturn { installWeNavIcon }; }')(scope);
    mod.installWeNavIcon();
    return swapped;
  };

  assert.equal(navSwapOk(runNavPatch(navSrc)), true,
    '#194①：补丁必须换上一个**本身是 svg**、且带宿主 class 的图标');
  // 变异器：锚点漂了就自己红（不能静默原样返回 —— 那样负对照会退化成永远为真的空转）。
  // 内部再归一一次换行，好让 CRLF 版源码也能被同一条变异命中（见本块末尾的装置自检③）。
  const navMutate = (from, to) => (src) => {
    const lf = src.replace(/\r\n?/g, '\n');
    check(lf.includes(from), '装置自检：变异锚点必须在源码里（锚点漂了就该红）— '
      + JSON.stringify(from.split('\n')[0]));
    return lf.replace(from, to);
  };
  // 负对照①：包一层 span（改动前的写法，且类名从属性上抄）⇒ 同一条判据必须判红。
  const toLegacySpan = navMutate(
    '        const holder = document.createElement("div");\n'
      + '        holder.innerHTML = weIconSvgString(16);\n'
      + '        const icon = holder.firstElementChild;\n'
      + '        if (!icon) continue;                 // innerHTML 被拒 / 结构异常：这条按钮保齿轮\n'
      + '        const cls = iconEl.getAttribute ? iconEl.getAttribute("class") : "";\n'
      + '        if (cls) icon.setAttribute("class", cls);\n',
    '        const icon = document.createElement("span");\n'
      + '        icon.className = iconEl.className;\n'
      + '        icon.innerHTML = weIconSvgString(16);\n');
  const legacySpan = toLegacySpan(navSrc);
  assert.notEqual(legacySpan, navSrc, '装置自检：负对照①的变异必须真的落在源码上（锚点漂了就该红）');
  assert.equal(navSwapOk(runNavPatch(legacySpan)), false,
    'negative control①：包一层 span（旧写法）即判红');
  // 负对照②：换 svg 这件事做对了，但类名走 `iconEl.className`（SVGAnimatedString 对象）
  // ⇒ 类名串成 "[object …]"、shell 的约束丢光 ⇒ 同一条判据必须判红。
  const toPropClass = navMutate(
    '        const cls = iconEl.getAttribute ? iconEl.getAttribute("class") : "";\n'
      + '        if (cls) icon.setAttribute("class", cls);\n',
    '        icon.className = iconEl.className;\n');
  const propClass = toPropClass(navSrc);
  assert.notEqual(propClass, navSrc, '装置自检：负对照②的变异必须真的落在源码上');
  assert.equal(navSwapOk(runNavPatch(propClass)), false,
    'negative control②：类名改走 SVGElement.className（SVGAnimatedString）即判红');
  // 装置自检③（判据自身的平台鲁棒性）：同一组变异喂给 **CRLF 版**源码也必须落地 —— 这条钉的
  // 是"上面那次 LF 归一不是多余的"（CI 的 windows-latest 检出就是 CRLF；不归一的话本组判据会
  // 红成"锚点漂了"，实测过）。
  const crlfNav = navSrc.replace(/\n/g, '\r\n');
  assert.notEqual(toLegacySpan(crlfNav), crlfNav, '装置自检：CRLF 检出上负对照①的变异也必须落地');
  assert.notEqual(toPropClass(crlfNav), crlfNav, '装置自检：CRLF 检出上负对照②的变异也必须落地');
}
}
