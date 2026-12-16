/**
 * seasonal-assets 路由族：
 *   · GET / HEAD <base>/seasonal/assets/<subdir>/<file>
 *     白名单直出包内随附的 134 个 WebP 质感贴图（frames / props / welcome-toppers）。
 */

import { servePackageAsset, resolveInsideDir } from '../static-serve.js';

const WEBP_NAME_RE = /^[a-z0-9-]+\.webp$/;
const FESTIVAL_DIRS = new Set([
  'spring-festival', 'lantern-festival', 'qingming', 'dragon-boat',
  'qixi', 'mid-autumn', 'double-ninth', 'new-year',
  'valentines', 'easter', 'halloween', 'christmas',
]);

function resolveSeasonalAssetPath(restPath, assetsDir) {
  const parts = String(restPath || '').split('/').filter(Boolean);
  if (parts.length === 2) {
    const [group, file] = parts;
    if ((group === 'frames' || group === 'props') && WEBP_NAME_RE.test(file)) {
      return resolveInsideDir(assetsDir, group, file);
    }
    return null;
  }
  if (parts.length === 3) {
    const [group, festival, file] = parts;
    if (group === 'welcome-toppers' && FESTIVAL_DIRS.has(festival) && WEBP_NAME_RE.test(file)) {
      return resolveInsideDir(assetsDir, 'welcome-toppers', festival, file);
    }
    return null;
  }
  return null;
}

export const DEPS = ['disposers', 'base', 'assetsDir'];

export function registerSeasonalAssetsRoutes(webServer, c) {
  const { disposers, base: BASE, assetsDir } = c;
  const prefixLen = `${BASE}/seasonal/assets`.length;

  disposers.push(webServer.register({
    kind: 'prefix',
    path: `${BASE}/seasonal/assets`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        res.statusCode = 405;
        res.end();
        return;
      }
      let url;
      try {
        url = new URL(req.url || '/', 'http://x');
      } catch {
        res.statusCode = 400;
        res.end('bad url');
        return;
      }
      const rest = url.pathname.slice(prefixLen).replace(/^\/+/, '');
      const absPath = resolveSeasonalAssetPath(rest, assetsDir);
      if (!absPath) {
        res.statusCode = 404;
        res.end('not-found');
        return;
      }
      servePackageAsset({
        req,
        res,
        absPath,
        contentType: 'image/webp',
        headOnly: method === 'HEAD',
      });
    },
  }));
}
