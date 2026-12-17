/**
 * packages/composer-mascots/lib/index.js —— 「屋檐像素灵宠」子包宿主半边入口（ADR-0014）。
 *
 * 零跨包说明符、零相对路径逃出本包；能力全部经 `ctx.wallpaperEngineHost` 冻结键视图注入。
 */

import { fileURLToPath } from 'node:url';
import { registerMascotsStateRoutes } from './routes/mascots-state.js';
import { registerMascotsAssetsRoutes } from './routes/mascots-assets.js';

export const name = 'dsh-plugin-wallpaper-engine-composer-mascots';
export const inject = ['webServer', 'wallpaperEngineHost'];

const ASSETS_DIR = fileURLToPath(new URL('../assets', import.meta.url));

export function apply(ctx, config) {
  const host = ctx.wallpaperEngineHost;
  if (!host) {
    throw new Error('[wallpaper-engine] composer-mascots 没拿到 wallpaperEngineHost 服务（inject 声明与宿主装载顺序不匹配）');
  }
  const keys = host.keys('composer-mascots', ctx);
  if (keys === null || typeof keys !== 'object' || Array.isArray(keys)) {
    throw new Error('[wallpaper-engine-composer-mascots] host.keys("composer-mascots") 没有返回键集对象');
  }
  const deps = Object.freeze({ ...keys, http: host.http });
  return keys.handOffTeardown(ctx, keys.runComponent('composer-mascots', ctx, config || {}, deps, applyImpl));
}

export function applyImpl(ctx, config = {}, c) {
  const {
    base,
    http,
    pluginDataDir,
    ensureDirOnce,
    atomicWriteFileP,
    tolerantWebServer,
  } = c;
  const webServer = typeof tolerantWebServer === 'function'
    ? tolerantWebServer(ctx.webServer)
    : ctx.webServer;
  const disposers = [];
  let active = true;
  const dispose = () => {
    if (!active) return;
    active = false;
    for (const off of disposers.splice(0).reverse()) {
      try { off(); } catch { /* 继续清理其余路由 */ }
    }
  };
  try {
    registerMascotsStateRoutes(webServer, { disposers, base, http, pluginDataDir, ensureDirOnce, atomicWriteFileP });
    registerMascotsAssetsRoutes(webServer, { disposers, base, http, assetsDir: ASSETS_DIR });
  } catch (err) {
    dispose();
    throw err;
  }
  return dispose;
}

export default { name, inject, apply };
