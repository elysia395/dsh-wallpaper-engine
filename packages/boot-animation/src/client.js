/**
 * 鲸跃开机动画的浏览器入口。主包只提供设置与注册能力，停行后不再创建播放层。
 */
const BOOT_HOST_REQUIRED = [];
for (const key of BOOT_HOST_REQUIRED) {
  if (!(key in host)) throw new Error('[wallpaper-engine-boot-animation] 主包缺少宿主键 "' + key + '"');
}
const {
  React, weT, switchRow, selection, apiUrl, startRowPolling,
  registerPanelSection, registerLayerHooks,
} = host;

registerPanelSection("appearance", "boot-animation", {
  id: "boot-animation",
  subTab: "beta",
  order: 100,
  get title() { return weT("鲸跃开机动画"); },
  isActive() { return bootRowEnabled && selection.bootAnimationEnabled === true; },
  render(ctx) {
    return React.createElement(BootAnimationCard, { sel: ctx.sel, setSetting: ctx.setSetting });
  },
});

registerLayerHooks("boot-animation", { sync: syncBootAnimation, dispose: disposeBootAnimation });
// 在包求值时就常驻观察行状态（ADR-0016 行开关即时生效）；清理交给 disposeBootAnimation。
ensureBootRowWatch();
