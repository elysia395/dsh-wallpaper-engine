/**
 * 只暴露两个固定的 WebP 文件，不将请求参数拼入文件路径。
 * 一张缩略图包含四个样式，浏览器只有在宿主未提供原生鲸跃图集时才请求备用图集。
 */
import { readFile } from 'node:fs/promises';

export const DEPS = ['disposers', 'base', 'http'];

function webp(file) {
  const url = new URL('../../assets/' + file, import.meta.url);
  return async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') { res.statusCode = 405; res.end(); return; }
    try {
      const bytes = await readFile(url);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Content-Length', bytes.length);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.end(method === 'HEAD' ? undefined : bytes);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  };
}

export function registerBootAnimationRoutes(webServer, c) {
  const { disposers, base: BASE, http } = c;
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/boot-animation-row-state`,
    handler: (req, res) => {
      if ((req.method || 'GET').toUpperCase() !== 'GET') { res.statusCode = 405; res.end(); return; }
      http.sendJson(res, 200, { row: 'boot-animation', enabled: true });
    },
  }));
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/boot-animation/previews.webp`,
    handler: webp('previews.webp'),
  }));
  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/boot-animation/breach-atlas.webp`,
    handler: webp('breach-atlas.webp'),
  }));
}
