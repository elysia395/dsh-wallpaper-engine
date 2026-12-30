/**
 * #431 用例模块：宿主重建主题时的「空窗期」。
 *
 * 宿主 ThemePresenter 先摘掉 body[data-ds-dark-theme]、再写回；这段窗口里官方浅色分支
 * 把正文灰阶刷成暗色，而壁纸把左栏填充清成透明 ⇒ 深色壁纸 + 深色字 = 左栏文字隐形。
 *
 * 本用例只做三件事（全部读**计算值**，不读源码形态）：
 *   ① 空窗态（html 已解析 dark、body 标记缺席）⇒ 左栏文字的 label 令牌必须是浅色；
 *   ② 浅色档（html=light、body 无深色标记）⇒ 仍是原来的压纯黑提亮，不能被兜底改没；
 *   ③ 负对照：把玻璃页门摘掉（只留壁纸门）⇒ 兜底不得生效（它挂在双门上）。
 *
 * 由 verify-glass-runtime-browser.mjs import 并执行，复用其 CDP 会话与构建产物；
 * 自己不 spawn、不读盘上文件。
 */
export async function verifyDarkWindowBrowser({ send, evaluate, until, check, css }) {
  /** 计算值可能是 #rgb / #rrggbb，也可能是 rgb()/rgba()；两种都要认。 */
  const channels = (value) => {
    const v = String(value || '').trim().toLowerCase();
    const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (hex) {
      const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
    const m = v.match(/(\d+(?:\.\d+)?)/g);
    return m ? m.slice(0, 3).map(Number) : null;
  };
  const luminanceish = (value) => {
    const c = channels(value);
    return c ? (c[0] + c[1] + c[2]) / 3 : NaN;
  };

  async function mount({ theme, bodyDark, glassPage = true }) {
    await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 700, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'about:blank' });
    await until('document.readyState === "complete"');
    await evaluate(`(() => {
      document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)});
      document.body.setAttribute('data-we-wallpaper', 'on');
      ${glassPage ? "document.body.setAttribute('data-we-glass-page', 'on');" : ''}
      ${bodyDark ? "document.body.setAttribute('data-ds-dark-theme', '');" : ''}
      document.body.innerHTML = '<div id="root"><div data-slot="root"><div><div id="seat"><div data-slot="sidebar"><span id="label">会话标题</span></div></div></div></div></div>'
;
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(css)};
      document.head.append(style);
    })()`);
  }

  const labelOf = () => evaluate("getComputedStyle(document.querySelector('#label')).getPropertyValue('--dsw-alias-label-primary').trim()");

  // ① 空窗态：宿主说 dark、body 还来不及写 → 必须浅色（否则黑字压深壁纸）
  await mount({ theme: 'dark', bodyDark: false });
  const race = await labelOf();
  check('#431 空窗态左栏 label 令牌是浅色（不是宿主浅色分支的暗色，也不是我们压的纯黑）',
    luminanceish(race) >= 200, race);

  // ② 浅色档：提亮必须原样保留（这条是「别把功能改没」的正向对照）
  await mount({ theme: 'light', bodyDark: false });
  const light = await labelOf();
  check('#431 浅色档仍压纯黑（提亮功能没被兜底顺手改掉）', light === 'rgb(0, 0, 0)', light);

  // ③ 负对照：只留壁纸门（没有玻璃页门）⇒ 兜底不生效，既不压黑也不提亮
  await mount({ theme: 'dark', bodyDark: false, glassPage: false });
  const gated = await labelOf();
  const gatedChannels = channels(gated);
  check('#431 负对照：兜底挂在壁纸+玻璃页双门上，摘掉玻璃页门就不生效',
    !gatedChannels || gatedChannels.join(',') !== '249,250,251', gated);

  // ④ 右键菜单：实测宿主菜单底板来自 --dsw-menu-surface-fill（_material_ 子节点），
  // 不读 --dsw-alias-bg-base ⇒ 空窗期不需要兜底，这里也就没有菜单断言（结论见样式表注释）。

  return { race, light, gated };
}
