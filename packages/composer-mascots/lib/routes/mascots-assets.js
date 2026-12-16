/**
 * mascots-assets 路由族：
 *   · GET        <base>/composer-mascots/manifest  → 读取 catalog.json 并核验基础/季节图集存在性
 *   · GET / HEAD <base>/composer-mascots/atlas     → 按白名单 harnessId + pack(base|seasonal) 直出 PNG 图集
 */

import { readFileSync, statSync } from 'node:fs';
import { resolveInsideDir, servePackageAsset } from '../static-serve.js';

function loadCatalogManifest(assetsDir) {
  const catalogPath = resolveInsideDir(assetsDir, 'catalog.json');
  if (!catalogPath) return null;
  try {
    const raw = JSON.parse(readFileSync(catalogPath, 'utf8'));
    const list = Array.isArray(raw && raw.mascots) ? raw.mascots : [];
    const mascots = list.map((entry) => {
      const baseAbs = entry && entry.atlasFile ? resolveInsideDir(assetsDir, 'atlases', entry.atlasFile) : null;
      const seasonalAbs = entry && entry.seasonalAtlasFile ? resolveInsideDir(assetsDir, 'atlases', entry.seasonalAtlasFile) : null;
      let hasAtlas = false;
      let hasSeasonalAtlas = false;
      try { hasAtlas = Boolean(baseAbs && statSync(baseAbs).isFile()); } catch { /* ignore */ }
      try { hasSeasonalAtlas = Boolean(seasonalAbs && statSync(seasonalAbs).isFile()); } catch { /* ignore */ }
      return { ...entry, hasAtlas, hasSeasonalAtlas };
    });
    return { ...raw, mascots };
  } catch {
    return null;
  }
}

export const DEPS = ['disposers', 'base', 'http', 'assetsDir'];

export function registerMascotsAssetsRoutes(webServer, c) {
  const { disposers, base: BASE, http, assetsDir } = c;

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/composer-mascots/manifest`,
    handler: (req, res) => {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        res.statusCode = 405;
        res.end();
        return;
      }
      const manifest = loadCatalogManifest(assetsDir);
      if (!manifest) {
        http.sendJson(res, 500, { ok: false, error: 'composer mascots catalog unavailable' });
        return;
      }
      http.sendJson(res, 200, { ok: true, manifest });
    },
  }));

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/composer-mascots/atlas`,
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
      const harnessId = String(url.searchParams.get('harnessId') || '').trim().toLowerCase();
      const pack = String(url.searchParams.get('pack') || 'base').trim().toLowerCase();
      const manifest = loadCatalogManifest(assetsDir);
      const entry = manifest && Array.isArray(manifest.mascots)
        ? manifest.mascots.find((m) => m.harnessId === harnessId)
        : null;
      if (!entry || (pack !== 'base' && pack !== 'seasonal')) {
        res.statusCode = 404;
        res.end('not-found');
        return;
      }
      const relFile = pack === 'seasonal' ? entry.seasonalAtlasFile : entry.atlasFile;
      const absPath = relFile ? resolveInsideDir(assetsDir, 'atlases', relFile) : null;
      if (!absPath) {
        res.statusCode = 404;
        res.end('not-found');
        return;
      }
      servePackageAsset({
        req,
        res,
        absPath,
        contentType: 'image/png',
        headOnly: method === 'HEAD',
      });
    },
  }));
}
