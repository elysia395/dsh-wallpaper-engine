import { createReadStream, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

/**
 * 安全的只读包内静态资源响应器（脱离主包 `apply:serveFile` 运行，确保单行独立启停时也可出图）。
 */
export function servePackageAsset({ req, res, absPath, contentType, headOnly, cacheControl = undefined }) {
  let st;
  try {
    st = statSync(absPath);
    if (!st.isFile()) { res.statusCode = 404; res.end('not-found'); return; }
  } catch {
    res.statusCode = 404;
    res.end('not-found');
    return;
  }
  const etag = '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
  if (req.headers && req.headers['if-none-match'] === etag) {
    res.statusCode = 304;
    res.setHeader('ETag', etag);
    res.end();
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(st.size));
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl || 'private, max-age=31536000, immutable');
  if (headOnly) { res.end(); return; }
  const stream = createReadStream(absPath);
  stream.on('error', () => {
    if (!res.headersSent) { res.statusCode = 500; }
    res.end();
  });
  res.on('close', () => {
    try { stream.destroy(); } catch { /* ignore */ }
  });
  stream.pipe(res);
}

/** 验证 resolved 路径严格位于 baseDir 子树下，彻底防路径穿越。 */
export function resolveInsideDir(baseDir, ...segments) {
  const root = resolve(baseDir);
  const abs = resolve(root, ...segments);
  const rel = relative(root, abs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  if (dirname(abs) === abs) return null;
  return abs;
}
