/**
 * lib/routes/thinking-gif.js — 自定义思考态动图（Thinking Indicator）宿主路由：
 *   GET/HEAD /wallpaper-engine/thinking-gif  → 返回当前导入的思考态动图（无则返回 404）
 *   POST     /wallpaper-engine/thinking-gif  → 接收 GIF/PNG/WebP（上限 15MB），清旧图并原子落盘
 *   DELETE   /wallpaper-engine/thinking-gif  → 删除已导入的思考态动图，恢复默认
 *
 * 与 mascot 路由同构：单张覆盖、文件名带时间戳作为缓存键、bodyReader 上限守卫、原子写盘。
 */

import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendJson } from '../json-response.js';
import { bodyReader } from '../http-body.js';

const DEFAULT_THINKING_GIF_PATH = fileURLToPath(new URL('../../assets/thinking/default-whale.gif', import.meta.url));
const DEFAULT_THINKING_PNG_PATH = fileURLToPath(new URL('../../assets/thinking/default-whale.png', import.meta.url));

function resolveDefaultThinkingAssetPath() {
  if (existsSync(DEFAULT_THINKING_GIF_PATH)) return DEFAULT_THINKING_GIF_PATH;
  if (existsSync(DEFAULT_THINKING_PNG_PATH)) return DEFAULT_THINKING_PNG_PATH;
  return '';
}

function thinkingStamp() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** 注入契约（供 verify-inject-contracts.mjs 双向对账）。 */
export const DEPS = [
  'disposers', 'base', 'serveFile', 'thinkingDir', 'thinkingPath',
  'THINKING_EXT', 'THINKING_MAX_BYTES', 'atomicWriteFileP', 'armBodyIdleTimeout', 'lingerClose',
];

export function registerThinkingGifRoutes(webServer, c) {
  const {
    disposers, base: BASE, serveFile,
    thinkingDir, thinkingPath, THINKING_EXT, THINKING_MAX_BYTES,
    atomicWriteFileP, armBodyIdleTimeout, lingerClose,
  } = c;

  disposers.push(webServer.register({
    kind: 'prefix',
    path: `${BASE}/thinking-gif`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      const json = (code, payload) => sendJson(res, code, payload);

      if (method === 'GET' || method === 'HEAD') {
        let pathname = '';
        try { pathname = new URL(req.url || '/', 'http://x').pathname; } catch { /* ignore */ }
        if (pathname === `${BASE}/thinking-gif/default`) {
          const defPath = resolveDefaultThinkingAssetPath();
          if (!defPath) { json(404, { error: 'not-found' }); return; }
          serveFile(defPath, req, res, method === 'HEAD', { revalidate: true });
          return;
        }
        const p = thinkingPath();
        if (!p) { json(404, { error: 'not-set' }); return; }
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        serveFile(p, req, res, method === 'HEAD');
        return;
      }

      if (method === 'DELETE') {
        const p = thinkingPath();
        let removed = false;
        if (p) {
          try { unlinkSync(p); removed = true; } catch { /* ignore */ }
        }
        json(200, { ok: true, removed });
        return;
      }

      if (method !== 'POST') { json(405, { error: 'method not allowed' }); return; }

      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const ext = THINKING_EXT[ctype];
      if (!ext) {
        json(415, { error: '不支持的格式：' + ctype + '（仅支持 GIF / PNG / WebP）' });
        return;
      }
      const dir = thinkingDir();
      let timedOut = false;
      let tooLarge = false;
      armBodyIdleTimeout(req, () => {
        timedOut = true;
        json(408, { error: 'request timeout' });
      });
      const reader = bodyReader(req, {
        maxBytes: THINKING_MAX_BYTES,
        shouldStop: () => timedOut || tooLarge,
        onOverflow: () => {
          tooLarge = true;
          json(413, { error: '动图过大（上限 15MB）' });
        },
      });
      req.on('data', reader.onData);
      req.on('end', () => {
        if (timedOut || tooLarge) return;
        const body = reader.buf();
        if (!body.length) { json(400, { error: 'empty body' }); return; }
        try {
          for (const name of readdirSync(dir)) {
            if (name.slice(0, 'thinking-'.length) !== 'thinking-') continue;
            try { unlinkSync(join(dir, name)); } catch { /* ignore */ }
          }
        } catch { /* empty dir */ }
        const name = 'thinking-' + thinkingStamp() + '.' + ext;
        atomicWriteFileP(join(dir, name), body).then(
          () => json(200, { ok: true, name, bytes: body.length }),
          () => { json(500, { error: 'write failed' }); lingerClose(req, res); },
        );
      });
      req.on('error', () => { if (!timedOut && !tooLarge) json(400, { error: 'request error' }); });
    },
  }));
}
