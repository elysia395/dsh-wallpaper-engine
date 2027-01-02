/**
 * 鲸跃开机动画的浏览器入口。主包只提供设置与注册能力，停行后不再创建播放层。
 */
const BOOT_HOST_REQUIRED = [];
for (const key of BOOT_HOST_REQUIRED) {
  if (!(key in host)) throw new Error('[wallpaper-engine-boot-animation] 主包缺少宿主键 "' + key + '"');
}
const {
  React, weT, switchRow, selection, apiUrl, startRowPolling,
  registerExtensionModule, registerLayerHooks,
} = host;

// DSH 在行停用/重开或 HMR 时会重新求值本 bundle。owner 让注册表把再次求值识别为同一来源并原地替换；
// 没有 owner 会被当成两个包抢同一个 id（见 src/extensions/extension-registry.js）。
const BOOT_REGISTRATION_OWNER = "dsh-plugin-wallpaper-engine-boot-animation";

// 「拓展」页的扩展模块：排在一号自定义会话头像(order 1)下方、二号点击效果与拖尾效果(order 2)之前。
registerExtensionModule("boot-animation", {
  id: "boot-animation",
  order: 1.5,
  resetGroup: "bootAnimation",
  get title() { return weT("鲸跃开机动画"); },
  isActive() { return bootRowEnabled && selection.bootAnimationEnabled === true; },
  render(ctx) {
    // 行状态 gate 必须在 render(ctx) 这一层返回 null：扩展页的模块壳（标题 + ↺）
    // 只有在 render 返回 null 时才会整张不画（与 renderMascotTab 同一口径）；
    // 若只藏在嵌套 React 组件里，模块头与恢复默认按钮会留在屏上成为空壳。
    if (!bootRowEnabled) return null;
    return React.createElement(BootAnimationCard, { sel: ctx.sel, setSetting: ctx.setSetting });
  },
}, BOOT_REGISTRATION_OWNER);

registerLayerHooks("boot-animation", { sync: syncBootAnimation, dispose: disposeBootAnimation }, BOOT_REGISTRATION_OWNER);
// 在包求值时就常驻观察行状态（ADR-0016 行开关即时生效）；清理交给 disposeBootAnimation。
ensureBootRowWatch();
