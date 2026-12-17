/**
 * mascots-state 路由族：
 *   · GET  <base>/composer-mascots-row-state → 行存活自观测信号（停用被 prune 后自然 404）
 *   · GET  <base>/composer-mascots/config    → 读取持久化屋檐伴宠配置（<pluginDataDir>/composer-mascots-config.json）
 *   · PUT  <base>/composer-mascots/config    → 白名单校验后原子落盘伴宠配置
 *
 * 纪律（ADR-0014 S5.1/S5.2）：零主包说明符，读写体统一经 `ctx.wallpaperEngineHost` 注入视图。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MASCOTS_DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  mode: 'peek-first',
  sizePx: 64,
  positionXRatio: 0.72,
  overrideHarnessId: null,
  seasonalInteractionEnabled: true,
});

const VALID_MODES = new Set(['peek-first', 'full']);
const VALID_SIZES = new Set([48, 64, 80]);
const HARNESS_ID_RE = /^[a-z0-9-]{2,32}$/;
// 与浏览器端 fsm.js 的 MASCOT_MIN/MAX_POSITION_RATIO 保持一致：0.04–0.84。
const MASCOTS_MIN_POSITION_RATIO = 0.04;
const MASCOTS_MAX_POSITION_RATIO = 0.84;

function sanitizeMascotsConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  /** @type {{ enabled: boolean, mode: string, sizePx: number, positionXRatio: number, overrideHarnessId: string | null, seasonalInteractionEnabled: boolean }} */
  const out = { ...MASCOTS_DEFAULT_CONFIG };
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (typeof raw.mode === 'string' && VALID_MODES.has(raw.mode)) out.mode = raw.mode;
  if (typeof raw.sizePx === 'number' && VALID_SIZES.has(raw.sizePx)) out.sizePx = raw.sizePx;
  if (typeof raw.positionXRatio === 'number' && Number.isFinite(raw.positionXRatio)) {
    out.positionXRatio = Math.max(
      MASCOTS_MIN_POSITION_RATIO,
      Math.min(MASCOTS_MAX_POSITION_RATIO, Math.round(raw.positionXRatio * 1000) / 1000)
    );
  }
  if (raw.overrideHarnessId === null || raw.overrideHarnessId === '') {
    out.overrideHarnessId = null;
  } else if (typeof raw.overrideHarnessId === 'string' && HARNESS_ID_RE.test(raw.overrideHarnessId)) {
    out.overrideHarnessId = raw.overrideHarnessId;
  }
  if (typeof raw.seasonalInteractionEnabled === 'boolean') {
    out.seasonalInteractionEnabled = raw.seasonalInteractionEnabled;
  }
  return out;
}

function readMascotsConfigFile(file) {
  if (!existsSync(file)) return { ...MASCOTS_DEFAULT_CONFIG };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return sanitizeMascotsConfig(parsed) || { ...MASCOTS_DEFAULT_CONFIG };
  } catch {
    return { ...MASCOTS_DEFAULT_CONFIG };
  }
}

export const DEPS = ['disposers', 'base', 'http', 'pluginDataDir', 'ensureDirOnce', 'atomicWriteFileP'];

export function registerMascotsStateRoutes(webServer, c) {
  const { disposers, base: BASE, http, pluginDataDir, ensureDirOnce, atomicWriteFileP } = c;
  const configFile = () => join(pluginDataDir(), 'composer-mascots-config.json');

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/composer-mascots-row-state`,
    handler: async (req, res) => {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        res.statusCode = 405;
        res.end();
        return;
      }
      http.sendJson(res, 200, { row: 'composer-mascots', enabled: true });
    },
  }));

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/composer-mascots/config`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET') {
        http.sendJson(res, 200, { ok: true, config: readMascotsConfigFile(configFile()) });
        return;
      }
      if (method !== 'PUT') {
        res.statusCode = 405;
        res.end();
        return;
      }
      let finished = false;
      const doneError = (code, msg) => {
        if (finished) return;
        finished = true;
        http.sendJson(res, code, { ok: false, error: msg });
      };
      const timer = setTimeout(() => doneError(408, 'request timeout'), 60_000);
      timer.unref?.();
      const reader = http.bodyReader(req, {
        maxBytes: http.CONTROL_JSON_MAX_BYTES,
        shouldStop: () => finished,
        onOverflow: () => {
          clearTimeout(timer);
          doneError(413, 'composer mascots config payload too large');
        },
      });
      req.on('data', reader.onData);
      req.on('end', () => {
        clearTimeout(timer);
        if (finished) return;
        finished = true;
        let parsed;
        try {
          parsed = JSON.parse(reader.text() || '{}');
        } catch {
          http.sendJson(res, 400, { ok: false, error: 'invalid JSON body' });
          return;
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          http.sendJson(res, 400, { ok: false, error: 'config body must be a JSON object' });
          return;
        }
        const merged = sanitizeMascotsConfig({ ...readMascotsConfigFile(configFile()), ...parsed });
        if (!merged) {
          http.sendJson(res, 400, { ok: false, error: 'config body must be a JSON object' });
          return;
        }
        Promise.resolve()
          .then(() => {
            ensureDirOnce(pluginDataDir());
            return atomicWriteFileP(configFile(), JSON.stringify(merged, null, 2) + '\n');
          })
          .then(() => http.sendJson(res, 200, { ok: true, config: merged }))
          .catch((err) => http.sendJson(res, 500, { ok: false, error: String((err && err.message) || err) }));
      });
      req.on('error', () => {
        clearTimeout(timer);
        doneError(400, 'request error');
      });
    },
  }));
}
