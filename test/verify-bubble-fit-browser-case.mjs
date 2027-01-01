/**
 * DSH 0.4.1-alpha.2 用户气泡 fit 用例。
 *
 * 新宿主把可见气泡表面从外层 [data-message-bubble] 移到内层 .lines：外层保留整列布局宽度，
 * 内层以 translateX(gap) 对齐最宽行，外层 overflow: clip 裁掉溢出的右半。插件的玻璃底色、
 * 釉、霜与内描边必须落到内层；若外层仍被刷成玻璃，就会得到“整宽玻璃底 + 右移文字”的错位。
 *
 * 本用例只读计算值与几何，读的是构建产物的 CSS；旧宿主（无 _fitted）仍走外层的老配方。
 * 由 verify-glass-runtime-browser.mjs import 并执行，复用其 CDP 会话与构建产物。
 */
export async function verifyBubbleFitBrowser({ send, evaluate, until, check, css }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 620, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' });
  await until('document.readyState === "complete"');
  await evaluate(`(() => {
    document.body.setAttribute('data-we-glass-page', 'on');
    document.body.setAttribute('data-we-glass-chat', 'on');
    document.body.setAttribute('data-we-thinking-glass', 'on');
    document.body.setAttribute('data-we-theme-mode', 'glass');
    document.body.innerHTML = \`
      <div id="stage" style="width:700px;padding:24px;background:#102632">
        <div class="userStack">
          <div id="fitOuter" class="_0b_jRq_bubble _0b_jRq_fitted" data-message-bubble="" data-text-interaction-source="">
            <div id="fitInner" class="_0b_jRq_lines" style="transform:translateX(48px)">gh可用，watt toolkits开着，确定项目现状，帮我检索一下当前这个项目的近况，issue/Pr、分支、贡献者社区组成、近期更新方向等信息</div>
          </div>
          <div id="plainBubble" class="_0b_jRq_bubble" data-message-bubble="">普通气泡</div>
        </div>
      </div>\`;
    const host = document.createElement('style');
    host.textContent = \`
      :root { --dsw-radius-panel: 24px; --dsh-chat-bubble-max-width: 500px; }
      *,*::before,*::after{box-sizing:border-box}
      html,body{margin:0;width:100%;height:100%;background:#102632}
      #stage{box-sizing:border-box}
      .userStack{display:flex;flex-direction:column;align-items:flex-end;gap:8px;min-width:0;max-width:min(var(--dsh-chat-bubble-max-width,calc(748px * 0.702)),82%)}
      ._0b_jRq_bubble{max-width:100%;background:var(--dsw-specific-bubble);border-radius:calc(var(--dsw-radius-panel) - 1px * var(--dsw-corner-radius-scale,1));padding:10px 16px;font-size:14px;line-height:22px;color:#fff;white-space:pre-wrap;word-break:break-word}
      ._0b_jRq_fitted{padding:0;background:none;overflow:clip}
      ._0b_jRq_lines{white-space:pre-line;padding:10px 16px;border-radius:inherit;corner-shape:inherit;background:var(--dsw-specific-bubble);transform:translateX(0)}
    \`;
    document.head.append(host);
    const plugin = document.createElement('style'); plugin.textContent = ${JSON.stringify(css)}; document.head.append(plugin);
  })()`);
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const m = await evaluate(`(() => {
    const outer = document.getElementById('fitOuter'), inner = document.getElementById('fitInner'), plain = document.getElementById('plainBubble');
    const cs = (el) => getComputedStyle(el);
    const rect = outer.getBoundingClientRect(), innerRect = inner.getBoundingClientRect();
    return {
      outerBg: cs(outer).backgroundColor, outerFilter: cs(outer).backdropFilter, outerShadow: cs(outer).boxShadow,
      innerBg: cs(inner).backgroundColor, innerFilter: cs(inner).backdropFilter, innerImage: cs(inner).backgroundImage,
      innerShadow: cs(inner).boxShadow, innerRadius: cs(inner).borderTopLeftRadius, outerRadius: cs(outer).borderTopLeftRadius,
      outerWidth: rect.width, innerWidth: innerRect.width, innerShift: new DOMMatrixReadOnly(cs(inner).transform).m41,
      plainFilter: cs(plain).backdropFilter, plainImage: cs(plain).backgroundImage, plainShadow: cs(plain).boxShadow, plainBg: cs(plain).backgroundColor,
    };
  })()`);
  const clear = (v) => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(String(v).trim());
  check('alpha.2 fit 气泡外层不再被插件刷底色/霜/阴影（整列宽度不染色）',
    clear(m.outerBg) && m.outerFilter === 'none' && m.outerShadow === 'none', m);
  check('alpha.2 fit 气泡的釉、霜与内描边挂在内层 .lines',
    !clear(m.innerBg) && m.innerFilter.includes('blur(') && m.innerImage.includes('linear-gradient') && m.innerShadow.includes('inset'), m);
  check('alpha.2 fit 气泡内层继承宿主圆角，保持自己的布局宽度并带 translateX 位移',
    m.innerRadius === m.outerRadius && Math.abs(m.outerWidth - 500) < 2 && Math.abs(m.innerWidth - m.outerWidth) < 2 && Math.abs(m.innerShift - 48) < 0.5, m);
  check('旧宿主/非 fit 气泡仍在外层获得完整玻璃配方（回归对照）',
    !clear(m.plainBg) && m.plainFilter.includes('blur(') && m.plainImage.includes('linear-gradient') && m.plainShadow !== 'none', m);
  return m;
}
