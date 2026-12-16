/** 新宿主同构网格 + 真玻璃模块（已去除旧版 officialPull / petLink，直驱原生 CSS 过渡验证玻璃裁剪同步）。 */
export async function verifyPetSidebarGlassBrowser({ send, evaluate, until, check, screenshot, css, runtime, bundle }) {
  check('构建产物不再包含已移除的 officialPull / petLink 控制面',
    !/\bofficialPull\b|\bpetLink\b/.test(bundle));
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' });
  await until('document.readyState === "complete"');
  await evaluate(`(() => {
    document.body.innerHTML='<div id="wall"></div><main id="frame" data-rightbar-collapsed><nav>Left sidebar</nav><section id="center">Center</section><div data-rightbar-col><aside id="panel" data-sidebar-right-panel="push"><div data-dockkit-host="dock" aria-hidden="true"><section class="we-qp--official">Wallpaper</section></div></aside></div><footer>Bottom row</footer></main>';
    const style=document.createElement('style'); style.textContent=${JSON.stringify(css)};document.head.append(style);
    const fixture=document.createElement('style');fixture.textContent=
      'html,body{margin:0;width:100%;height:100%;background:transparent}body{--ds-transition-duration-slow:450ms;--ds-ease-in-out:ease-in-out;--we-readability-floor:.45;--we-sidebar-blur:14px;--we-sidebar-saturate:1.3;--we-sidebar-color:#ffffff;--we-sidebar-tint:20%;--we-sidebar-sheen:1;--we-sidebar-sheen-a:.1;--we-sidebar-sheen-b:.03;--we-sidebar-sheen-c:.05}'+
      '#wall{position:fixed;inset:0;z-index:-2;background:repeating-linear-gradient(90deg,#244f46 0 4px,#e6b929 4px 8px)}'+
      '#frame{display:grid;position:relative;width:100%;height:100%;overflow:hidden;grid-template-rows:minmax(0,1fr) 40px;grid-template-columns:240px minmax(400px,1fr) minmax(0px,320px)}#frame[data-rightbar-collapsed]{grid-template-columns:240px minmax(0px,1fr) minmax(0px,0px)}#frame[data-animating]{transition:grid-template-columns var(--ds-transition-duration-slow) var(--ds-ease-in-out)}#center{min-width:0}[data-rightbar-col]{min-width:0;position:relative;overflow:visible}footer{grid-column:1/-1}'+
      '#panel{position:absolute;top:0;bottom:0;right:0;width:320px;overflow:clip}#panel [data-dockkit-host]{position:absolute;inset:0;transform:translateX(100%);transition:transform var(--ds-transition-duration-slow) var(--ds-ease-in-out)}#panel[data-sidebar-right-open] [data-dockkit-host]{transform:translateX(0)}';
    document.head.append(fixture);
    document.body.setAttribute('data-we-glass-page','on');document.body.setAttribute('data-we-sidebar-glass','on');
    ${runtime}
    window.__glass={sync:()=>syncGlassSurfaces({sidebarGlass:true}),dispose:disposeGlassSurfaces};
    const frame=document.getElementById('frame'),panel=document.getElementById('panel'),dock=panel.querySelector('[data-dockkit-host]');
    const startTransition=()=>{
      frame.removeAttribute('data-rightbar-collapsed');
      panel.setAttribute('data-sidebar-right-open','');
      dock.setAttribute('aria-hidden','false');
      const fa=frame.animate(
        [
          { gridTemplateColumns:'240px minmax(0px,1fr) minmax(0px,0px)' },
          { gridTemplateColumns:'240px minmax(400px,1fr) minmax(0px,320px)' },
        ],
        { duration:6000, easing:'linear', fill:'both' }
      );
      const da=dock.animate(
        [
          { transform:'translateX(100%)' },
          { transform:'translateX(0px)' },
        ],
        { duration:6000, easing:'linear', fill:'both' }
      );
      fa.pause(); fa.currentTime=3000;
      da.pause(); da.currentTime=3000;
      window.__pullAnims=[fa,da];
    };
    window.__pull={
      seek(p){
        for(const a of (window.__pullAnims||[])){
          a.pause();
          a.currentTime=6000*p;
        }
      },
      finish(){
        for(const a of (window.__pullAnims||[])){
          try { a.finish(); a.cancel(); } catch {}
        }
        frame.removeAttribute('data-animating');
        frame.style.removeProperty('--ds-transition-duration-slow');
      },
    };
    startTransition();
    __glass.sync();
    return true;
  })()`);
  await until('document.querySelector("[data-we-surface-plate=right-sidebar]")');
  const mid = await evaluate(`(()=>{const frame=document.getElementById('frame'),col=document.querySelector('[data-rightbar-col]'),plate=document.querySelector('[data-we-surface-plate=right-sidebar]');return {width:col.getBoundingClientRect().width,blur:plate&&getComputedStyle(plate).backdropFilter,paused:frame.getAnimations().map(a=>a.playState)};})()`);
  check('右栏网格展开一半时宽约 160px 且玻璃已存在', Math.abs(mid.width - 160) < 4 && mid.blur?.includes('blur(14px)'), mid);
  await evaluate(`window.__shake=document.documentElement.animate([{translate:'8px -5px'},{translate:'8px -5px'}],{duration:1000,fill:'both',composite:'add'});__shake.pause();__shake.currentTime=500;document.documentElement.style.overflow='clip';__glass.sync()`);
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const moved = await evaluate(`(()=>{const p=document.getElementById('panel').getBoundingClientRect(),plate=document.querySelector('[data-we-surface-plate=right-sidebar]'),r=plate?.getBoundingClientRect();return {panel:p.toJSON(),plate:r?.toJSON()};})()`);
  check('根平移时玻璃底板与 panel 保持同位，没有二次位移', moved.plate && Math.abs(moved.plate.x - moved.panel.x) < 1 && Math.abs(moved.plate.y - moved.panel.y) < 1, moved);
  await screenshot('sidebar-mid-shake');
  for (const progress of [0.2, 0.8]) {
    await evaluate(`__pull.seek(${progress});__glass.sync()`);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const sample = await evaluate(`(()=>{const plate=document.querySelector('[data-we-surface-plate=right-sidebar]');return {column:document.querySelector('[data-rightbar-col]').getBoundingClientRect().width,blur:plate&&getComputedStyle(plate).backdropFilter};})()`);
    check('进度' + progress + ' 整列宽度与玻璃保持同步', Math.abs(sample.column - 320 * progress) < 4 && sample.blur?.includes('blur(14px)'), sample);
  }
  await evaluate('__shake.cancel();document.documentElement.style.removeProperty("overflow");__pull.finish();__glass.sync()');
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const end = await evaluate(`({width:document.querySelector('[data-rightbar-col]').getBoundingClientRect().width,duration:document.getElementById('frame').style.getPropertyValue('--ds-transition-duration-slow')})`);
  check('完成展开恢复原生状态且整列到位 320px', Math.abs(end.width - 320) < 2 && !end.duration, end);
  await evaluate('__glass.dispose()');
  check('卸载清理归还全部玻璃表面节点', await evaluate('!document.querySelector("[data-we-surface-root]")'));
}
