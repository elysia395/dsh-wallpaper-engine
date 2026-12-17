/**
 * seasonal-state 路由族：
 *   · GET  <base>/seasonal-row-state  → 行存活自观测信号（停用被 prune 后自然 404）
 *   · GET  <base>/seasonal/config     → 读取持久化的季节/节气配置（<pluginDataDir>/seasonal-config.json）
 *   · PUT  <base>/seasonal/config     → 白名单校验后原子落盘季节配置
 *
 * 纪律（ADR-0014 S5.1/S5.2）：零主包说明符，读写体统一经 `ctx.wallpaperEngineHost` 注入视图。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SEASONAL_DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  festivalScope: 'all',
  hemisphere: 'auto',
  previewOverride: null,
});

const VALID_SCOPES = new Set(['all', 'chinese', 'western', 'off']);
const VALID_HEMISPHERES = new Set(['auto', 'north', 'south']);
const PREVIEW_RE = /^(?:season:(?:spring|summer|autumn|winter)|solar-term:[a-z]{4,12}|festival:[a-z-]{3,20})$/;
const CHINESE_FESTIVAL_PREVIEWS = new Set([
  'spring-festival', 'lantern-festival', 'qingming', 'dragon-boat', 'qixi', 'mid-autumn', 'double-ninth',
]);
const WESTERN_FESTIVAL_PREVIEWS = new Set(['valentines', 'easter', 'halloween', 'christmas']);
// PUT 在「读旧配置→合并→原子写」期间必须独占，避免多个窗口/重试并发时后写者用旧快照覆盖先写者。
/** @type {Promise<any>} */
let seasonalConfigWriteQueue = Promise.resolve();

function isPreviewAllowedInScope(previewOverride, festivalScope) {
  if (typeof previewOverride !== 'string' || !previewOverride.startsWith('festival:')) return true;
  if (festivalScope === 'off') return false;
  const id = previewOverride.slice('festival:'.length);
  if (id === 'new-year') return true;
  if (CHINESE_FESTIVAL_PREVIEWS.has(id)) return festivalScope === 'all' || festivalScope === 'chinese';
  if (WESTERN_FESTIVAL_PREVIEWS.has(id)) return festivalScope === 'all' || festivalScope === 'western';
  return false;
}

function sanitizeSeasonalConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  /** @type {{ enabled: boolean, festivalScope: string, hemisphere: string, previewOverride: string | null }} */
  const out = { ...SEASONAL_DEFAULT_CONFIG };
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (raw.festivalScope === 'solar-only') out.festivalScope = 'off';
  else if (typeof raw.festivalScope === 'string' && VALID_SCOPES.has(raw.festivalScope)) out.festivalScope = raw.festivalScope;
  if (typeof raw.hemisphere === 'string' && VALID_HEMISPHERES.has(raw.hemisphere)) out.hemisphere = raw.hemisphere;
  if (raw.previewOverride === null || raw.previewOverride === '') {
    out.previewOverride = null;
  } else if (typeof raw.previewOverride === 'string' && PREVIEW_RE.test(raw.previewOverride)) {
    out.previewOverride = raw.previewOverride;
  }
  if (!isPreviewAllowedInScope(out.previewOverride, out.festivalScope)) out.previewOverride = null;
  return out;
}

function readSeasonalConfigFile(file) {
  if (!existsSync(file)) return { ...SEASONAL_DEFAULT_CONFIG };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return sanitizeSeasonalConfig(parsed) || { ...SEASONAL_DEFAULT_CONFIG };
  } catch {
    return { ...SEASONAL_DEFAULT_CONFIG };
  }
}

export const DEPS = ['disposers', 'base', 'http', 'pluginDataDir', 'ensureDirOnce', 'atomicWriteFileP'];

export function registerSeasonalStateRoutes(webServer, c) {
  const { disposers, base: BASE, http, pluginDataDir, ensureDirOnce, atomicWriteFileP } = c;
  const configFile = () => join(pluginDataDir(), 'seasonal-config.json');

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/seasonal-row-state`,
    handler: async (req, res) => {
      if ((req.method || 'GET').toUpperCase() !== 'GET') {
        res.statusCode = 405;
        res.end();
        return;
      }
      http.sendJson(res, 200, { row: 'seasonal', enabled: true });
    },
  }));

  disposers.push(webServer.register({
    kind: 'exact',
    path: `${BASE}/seasonal/config`,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET') {
        http.sendJson(res, 200, { ok: true, config: readSeasonalConfigFile(configFile()) });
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
          doneError(413, 'seasonal config payload too large');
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
        seasonalConfigWriteQueue = seasonalConfigWriteQueue.catch(() => {}).then(async () => {
            const merged = sanitizeSeasonalConfig({ ...readSeasonalConfigFile(configFile()), ...parsed });
            if (!merged) {
              throw Object.assign(new Error('config body must be a JSON object'), { httpStatus: 400 });
            }
            ensureDirOnce(pluginDataDir());
            await atomicWriteFileP(configFile(), JSON.stringify(merged, null, 2) + '\n');
            return merged;
        });
        seasonalConfigWriteQueue
          .then((merged) => http.sendJson(res, 200, { ok: true, config: merged }))
          .catch((err) => http.sendJson(res, (err && err.httpStatus) || 500, { ok: false, error: String((err && err.message) || err) }));
      });
      req.on('error', () => {
        clearTimeout(timer);
        doneError(400, 'request error');
      });
    },
  }));
}
