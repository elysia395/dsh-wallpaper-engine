/**
 * DSH 0.4.1-alpha.2 用户气泡 fit 用例。
 *
 * 新宿主把可见气泡表面从外层 [data-message-bubble] 移到内层 .lines：外层保留整列布局宽度，
 * 内层以 translateX(gap) 对齐最宽行，外层 overflow: clip 裁掉溢出的右半。插件的玻璃底色、
 * 釉、霜与内描边必须落到内层；若外层仍被刷成玻璃，就会得到“整宽玻璃底 + 右移文字”的错位。
 *
 * 本用例只读计算值与几何，读的是构建产物的 CSS；旧宿主（无 _fitted）仍走外层的老配方。
 * 四档（关 / thinking-glass / native / fallback）都要求 fit 内层与普通气泡的底色、釉、霜一致、
 * 外层恒不被插件染色；旧哈希 `_bubble_` 锚点的气泡也须保持原配方。
 * 由 verify-glass-runtime-browser.mjs import 并执行，复用其 CDP 会话与构建产物。
 */
export async function verifyBubbleFitBrowser({ send, evaluate, until, check, css }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 620, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' });
  await until('document.readyState === "complete"');
  await evaluate(`(() => {
    document.body.setAttribute('data-we-glass-page', 'on');
    document.body.setAttribute('data-we-glass-chat', 'on');
    document.body.setAttribute('data-we-theme-mode', 'glass');
    document.body.innerHTML = \`
      <div id="stage" style="width:700px;padding:24px;background:#102632">
        <div data-chat-flow>
          <div class="userStack">
            <div id="fitOuter" class="_0b_jRq_bubble _0b_jRq_fitted" data-message-bubble="" data-text-interaction-source="">
              <div id="fitInner" class="_0b_jRq_lines" style="transform:translateX(48px)">gh可用，watt toolkits开着，确定项目现状，帮我检索一下当前这个项目的近况，issue/Pr、分支、贡献者社区组成、近期更新方向等信息</div>
            </div>
            <div id="plainBubble" class="_0b_jRq_bubble" data-message-bubble="">普通气泡</div>
            <div id="legacyBubble" class="_bubble_1sgyj_1">旧宿主气泡</div>
          </div>
        </div>
      </div>\`;
    const host = document.createElement('style');
    host.textContent = \`
      :root { --dsw-radius-panel: 24px; --dsh-chat-bubble-max-width: 500px; }
      *,*::before,*::after{box-sizing:border-box}
      html,body{margin:0;width:100%;height:100%;background:#102632}
      #stage{box-sizing:border-box}
      .userStack{display:flex;flex-direction:column;align-items:flex-end;gap:8px;min-width:0;max-width:min(var(--dsh-chat-bubble-max-width,calc(748px * 0.702)),82%)}
      ._0b_jRq_bubble,._bubble_1sgyj_1{max-width:100%;background:var(--dsw-specific-bubble);border-radius:calc(var(--dsw-radius-panel) - 1px * var(--dsw-corner-radius-scale,1));padding:10px 16px;font-size:14px;line-height:22px;color:#fff;white-space:pre-wrap;word-break:break-word}
      ._0b_jRq_fitted{padding:0;background:none;overflow:clip}
      ._0b_jRq_lines{white-space:pre-line;padding:10px 16px;border-radius:inherit;corner-shape:inherit;background:var(--dsw-specific-bubble);transform:translateX(0)}
    \`;
    document.head.append(host);
    const plugin = document.createElement('style'); plugin.textContent = ${JSON.stringify(css)}; document.head.append(plugin);
  })()`);
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const result = await evaluate(`(() => {
    const states = {
      off: [],
      glass: [['data-we-thinking-glass', 'on']],
      native: [['data-we-thinking-native', 'on']],
      fallback: [['data-we-thinking-glass', 'on'], ['data-we-glass-fallback', '1']],
    };
    const read = () => {
      const out = {};
      for (const id of ['fitOuter', 'fitInner', 'plainBubble', 'legacyBubble']) {
        const el = document.getElementById(id);
        const s = getComputedStyle(el);
        out[id] = {
          bg: s.backgroundColor, image: s.backgroundImage,
          filter: s.backdropFilter || s.webkitBackdropFilter || 'none', shadow: s.boxShadow,
        };
      }
      return out;
    };
    const all = {};
    for (const [name, attrs] of Object.entries(states)) {
      for (const attr of ['data-we-thinking-glass', 'data-we-thinking-native', 'data-we-glass-fallback']) document.body.removeAttribute(attr);
      for (const [attr, value] of attrs) document.body.setAttribute(attr, value);
      all[name] = read();
    }
    const outer = document.getElementById('fitOuter'), inner = document.getElementById('fitInner');
    const o = getComputedStyle(outer), i = getComputedStyle(inner);
    const outerRect = outer.getBoundingClientRect(), innerRect = inner.getBoundingClientRect();
    return {
      states: all,
      geometry: {
        innerRadius: i.borderTopLeftRadius, outerRadius: o.borderTopLeftRadius,
        outerWidth: outerRect.width, innerWidth: innerRect.width,
        innerShift: new DOMMatrixReadOnly(i.transform).m41,
      },
    };
  })()`);
  const clear = (v) => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(String(v).trim());
  const names = ['off', 'glass', 'native', 'fallback'];
  const s = result.states;
  check('alpha.2 fit 气泡外层在关/玻璃/原生/fallback 四档都不被插件刷底色/霜/阴影（整列宽度不染色）',
    names.every((name) => clear(s[name].fitOuter.bg) && s[name].fitOuter.filter === 'none' && s[name].fitOuter.shadow === 'none'),
    Object.fromEntries(names.map((name) => [name, s[name].fitOuter])));
  check('alpha.2 fit 内层 .lines 在四档与普通气泡表面配方一致（底色/釉/霜/内描边），旧哈希锚点气泡亦然',
    names.every((name) => {
      const f = s[name].fitInner, p = s[name].plainBubble, l = s[name].legacyBubble;
      // 普通气泡是外层，带插件的大外投影；fit 内层被外层 overflow:clip 裁切，按设计只保留内描边，
      // 故内层不做整串 box-shadow 相等，只比是否同为 inset 配方。
      return ['bg', 'image', 'filter'].every((key) => f[key] === p[key])
        && ['bg', 'image', 'filter', 'shadow'].every((key) => l[key] === p[key])
        && f.shadow.includes('inset') === p.shadow.includes('inset');
    }),
    Object.fromEntries(names.map((name) => [name, { fitInner: s[name].fitInner, plainBubble: s[name].plainBubble, legacyBubble: s[name].legacyBubble }])));
  check('关档（默认）fit 内层仍拿宿主 token 底色与釉/霜，且非透明',
    !clear(s.off.fitInner.bg) && s.off.fitInner.filter.includes('blur(') && s.off.fitInner.image.includes('linear-gradient') && s.off.fitInner.shadow.includes('inset'), s.off);
  check('thinking-glass 档 fit 内层拿 --we-chat-glass-fill（非透明）、釉、霜与内描边',
    !clear(s.glass.fitInner.bg) && s.glass.fitInner.filter.includes('blur(') && s.glass.fitInner.image.includes('linear-gradient') && s.glass.fitInner.shadow.includes('inset'), s.glass);
  check('原生档 fit 内层退出插件釉/霜（无渐变/滤镜/阴影），底色与普通气泡一致',
    s.native.fitInner.filter === 'none' && s.native.fitInner.image === 'none' && s.native.fitInner.shadow === 'none'
      && s.native.fitInner.bg === s.native.plainBubble.bg && !clear(s.native.plainBubble.bg), s.native);
  check('fallback 档（thinking-glass 开）三层气泡都摘掉 backdrop-filter，填充与釉仍保留',
    ['fitInner', 'plainBubble', 'legacyBubble'].every((id) => s.fallback[id].filter === 'none'
      && !clear(s.fallback[id].bg) && s.fallback[id].image.includes('linear-gradient') && s.fallback[id].shadow.includes('inset')), s.fallback);
  check('旧宿主无 _fitted 气泡（_bubble_ 哈希锚点）仍在外层获得完整玻璃配方（回归对照）',
    !clear(s.glass.legacyBubble.bg) && s.glass.legacyBubble.filter.includes('blur(')
      && s.glass.legacyBubble.image.includes('linear-gradient') && s.glass.legacyBubble.shadow.includes('inset'), s.glass.legacyBubble);
  check('alpha.2 fit 气泡内层继承宿主圆角，保持自己的布局宽度并带 translateX 位移',
    result.geometry.innerRadius === result.geometry.outerRadius
      && Math.abs(result.geometry.outerWidth - 500) < 2
      && Math.abs(result.geometry.innerWidth - result.geometry.outerWidth) < 2
      && Math.abs(result.geometry.innerShift - 48) < 0.5, result.geometry);
  return result;
}
