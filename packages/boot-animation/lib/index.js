/**
 * 鲸跃子包的宿主入口。行状态和只读素材路由同生共灭，设置沿用主包的外观命名空间。
 * 桌面端切换插件行不会刷新当前页面，浏览器半边通过行状态收回预览和播放层。
 */
import { registerBootAnimationRoutes } from './routes/boot-animation.js';

export const name = 'dsh-plugin-wallpaper-engine-boot-animation';
export const inject = ['webServer', 'wallpaperEngineHost'];

export function apply(ctx, config) {
  const host = ctx.wallpaperEngineHost;
  if (!host) throw new Error('[wallpaper-engine] 开机动画缺少 wallpaperEngineHost 服务');
  const keys = host.keys('boot-animation', ctx);
  if (keys === null || typeof keys !== 'object' || Array.isArray(keys)) {
    throw new Error('[wallpaper-engine-boot-animation] 宿主没有返回键集对象');
  }
  const deps = Object.freeze({ ...keys, http: host.http });
  return keys.handOffTeardown(ctx, keys.runComponent('boot-animation', ctx, config || {}, deps, applyImpl));
}

export function applyImpl(ctx, config, c) {
  const { webServer } = ctx;
  const { base, http } = c;
  const disposers = [];
  const dispose = () => {
    for (const off of disposers.splice(0).reverse()) {
      try { off(); } catch { /* 继续撤销其余路由。 */ }
    }
  };
  try {
    registerBootAnimationRoutes(webServer, { disposers, base, http });
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}

export default { name, inject, apply };
