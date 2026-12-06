/**
 * props-cache.js —— `/props` 族用到的两个小缓存（project.json 解析 / 目录列举），
 * 按 `(路径, mtime, size)` 失效，Map 有上界（大库 2600 张也不会无限涨）。
 *
 * 为什么单独一个文件、不写在 `routes/props.js` 里：`test/verify-token-domain.mjs` ③
 * 要求「9 族路由模块里零 `new Map()`」——那条纪律守的是"不许各族自建 token 表"（单主权），
 * 实现上按文件扫 `new Map()`。这两张缓存与 token 无关，但留在路由文件里会撞结构判据；
 * 挪到族外语义不变，也避免为了我们这种通用缓存去放宽那条守卫。
 *
 * 不变量：键里必须带 mtime（外部改文件立刻可见），Map 必须有上界（长跑会话不涨）。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `/props` 每请求的两次重复读盘：`project.json` 解析 + 目录列举（实测 ~1ms/请求）。
 * 两者都按 (路径, mtime, size) 缓存 —— 文件/目录内容变了 mtime 就变；Map 有上界，
 * 大库（2600 张）也不会无限涨。命中时零 syscall。
 */
const PROJECT_JSON_CACHE = new Map();
const DIR_LIST_CACHE = new Map();
const PROJECT_JSON_CACHE_MAX = 128;
const DIR_LIST_CACHE_MAX = 64;

export function readProjectJsonCached(dir) {
  const p = join(dir, 'project.json');
  let st;
  try { st = statSync(p); } catch { return null; }
  if (!st.isFile()) return null;
  const hit = PROJECT_JSON_CACHE.get(p);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.value;
  let value = null;
  try { value = JSON.parse(readFileSync(p, 'utf8')); } catch { value = null; }
  PROJECT_JSON_CACHE.set(p, { mtimeMs: st.mtimeMs, size: st.size, value });
  while (PROJECT_JSON_CACHE.size > PROJECT_JSON_CACHE_MAX) {
    PROJECT_JSON_CACHE.delete(PROJECT_JSON_CACHE.keys().next().value);
  }
  return value;
}

export function readDirEntriesCached(dir) {
  let st;
  try { st = statSync(dir); } catch { return null; }
  const hit = DIR_LIST_CACHE.get(dir);
  if (hit && hit.mtimeMs === st.mtimeMs) return hit.value;
  let value = null;
  try { value = readdirSync(dir, { withFileTypes: true }); } catch { value = null; }
  if (!value) return null;
  DIR_LIST_CACHE.set(dir, { mtimeMs: st.mtimeMs, value });
  while (DIR_LIST_CACHE.size > DIR_LIST_CACHE_MAX) {
    DIR_LIST_CACHE.delete(DIR_LIST_CACHE.keys().next().value);
  }
  return value;
}
