/**
 * fs-paths.js —— 用户目录归一 + 跨卷安全移动（两个**叶子级**工具）。
 *
 * 为什么单独成模块（而不是留在门面或 upload-store 里）：
 *   · 它们是**纯函数 + node 内置**，没有门面状态依赖，任何一层都可以直接用；
 *   · 上游把它们留在 `lib/index.js` 的**模块私有**位置（只被门面内的上传目录迁移用），
 *     而本分支的内核层（`lib/kernel/host-kernel.js`）与路由族也要用同一份语义 ——
 *     若从门面 import 就会形成 `内核 → 门面` 的环（本仓明令禁止）。
 *   · 因此这里保留**与上游逐字相同的实现**，作为唯一真源；门面与内核都从这里取。
 *
 * `moveFileP` 的跨卷回落不是可选优化：Windows 上把上传目录从 C: 挪到 D: 时
 * `rename` 必然 EXDEV —— 这就是用户实际会踩的那条路径。
 */
import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { access, copyFile, rename, stat, unlink } from 'node:fs/promises';

// ⚠️ **不要**对 `node:fs/promises` 的函数再 `promisify`：那是回调式 API 的包装器，它会调
// `rename(src, dst, cb)`，而 promises 版**忽略第三个参数**、返回自己的 promise ⇒ 回调永不触发
// ⇒ 包装出的 promise **永不 settle** ⇒ 迁移整条链挂死（实测：改缓存/上传目录时插件不回包）。
// 这正是本轮 `verify-cache-dir` 抓到的用户可见 bug；这里直接用 promises 版即可。
const renameP = rename;
const copyFileP = copyFile;
const unlinkP = unlink;

/**
 * `realpathSync` 的 native 版优先、缺失时回退 JS 版。
 *
 * OpenHarmony 的 Node 22 只提供 JS 实现（没有 `realpathSync.native`），直接调用会抛 TypeError，
 * 让真实路径围栏把合法壁纸目录全部误判为越界。Windows 的 junction 仍走 native 原语义；
 * 有 native 的平台行为不变。
 * @param {string} p
 * @returns {string}
 */
export function nativeRealpath(p) {
  return (typeof realpathSync.native === 'function' ? realpathSync.native : realpathSync)(p);
}

/**
 * 路径存在性探测：优先 `access`（保持既有口径），`access` 失败时用 `stat` 兜底。
 * OpenHarmony 的 hostfs 会对部分用户路径拒绝 `access()`；其他平台的正常成功路径不变。
 * 两个 fs 函数参数仅用于单测注入回退分支。
 * @param {string} p
 * @param {(p: string) => Promise<unknown>} [accessFn]
 * @param {(p: string) => Promise<unknown>} [statFn]
 * @returns {Promise<boolean>}
 */
export async function pathExistsWithFallback(p, accessFn = access, statFn = stat) {
  try { await accessFn(p); return true; } catch {
    try { await statFn(p); return true; } catch { return false; }
  }
}

/**
 * 路径的扩展名（小写、不含点）。门面与内核共用同一份 —— 上游把它做成扫描族工厂的闭包导出
 * （`createWallpaperScanKit` 的返回键），本分支抽到叶子模块，避免 `内核 → 门面` 的环。
 * @param {string} p
 * @returns {string}
 */
export function extOf(p) {
  const s = String(p || '');
  const dot = s.lastIndexOf('.');
  const sepAt = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  return dot > sepAt + 1 ? s.slice(dot + 1).toLowerCase() : '';
}

/**
 * 校验并归一用户给出的上传目录字符串：接受绝对路径（Windows 盘符 / UNC / POSIX）、
 * 可用 `~` 表示主目录；剥掉首尾引号；非法返回 `null`。
 * @param {unknown} raw
 * @returns {string|null}
 */
export function normalizeUserDir(raw) {
  if (typeof raw !== 'string') return null;
  let dir = raw.trim().replace(/^["']|["']$/g, '');
  if (!dir) return null;
  if (dir === '~' || dir.startsWith('~\\') || dir.startsWith('~/')) {
    dir = join(homedir(), dir.slice(1));
  }
  if (/[\u0000-\u001f]/.test(dir)) return null;   // 控制字符 / NUL
  const isAbsolute = /^[a-zA-Z]:[\\/]/.test(dir) || /^\\\\/.test(dir) || /^\//.test(dir);
  if (!isAbsolute) return null;
  return normalize(dir);
}

/**
 * 移动文件；跨卷时回落到「复制 + 删除」（Windows 上 C: → D: 就是用户实际会踩的那条）。
 * @param {string} src
 * @param {string} dst
 * @returns {Promise<boolean>} 成功 true / 失败 false（不抛）
 */
export async function moveFileP(src, dst) {
  try { await renameP(src, dst); return true; } catch { /* 跨卷 */ }
  try {
    await copyFileP(src, dst);
    await unlinkP(src);
    return true;
  } catch { return false; }
}

// ── 目录包含围栏（词法 + 真实路径）────────────────────────────────────────────
//
// 为什么住在叶子模块：`project.json` 的 `file` / `preview` / `slides` / `preset.customdirectory`
// 都是**外部可控输入**（创意工坊上传者随便写）。Steam 库扫描与 uploads 枚举是两条独立的
// 读盘链路，围栏必须**同一个口径**，否则修好一条、另一条照样把 `/etc/passwd` 登记成媒体。
// 放在这里还因为它是纯 node 内置 + 无门面状态 ⇒ 两条链路都能直接 import，不产生
// `内核 → 门面` 的环。

/**
 * 纯词法包含判定：拒绝空路径（= 目录自身）、`..` 越界与跨盘符绝对路径。
 * 不碰磁盘 ⇒ 可以用在"声明值还不存在"的探路之前。
 * @param {string} baseDir
 * @param {string} targetAbs
 * @returns {boolean}
 */
export function isContainedLexical(baseDir, targetAbs) {
  if (typeof baseDir !== 'string' || typeof targetAbs !== 'string') return false;
  if (!baseDir || !targetAbs) return false;
  const rel = relative(resolve(baseDir), resolve(targetAbs));
  if (!rel) return false;                       // 目录自身
  if (isAbsolute(rel)) return false;            // 跨盘符（Windows）
  return rel !== '..' && !rel.startsWith('..' + sep);
}

/**
 * 词法 + 真实路径双层包含判定（挡符号链接与 Windows Junction）。
 * 异常一律 fail-closed：解析不出来就不放行 —— 与 `lib/serve.js` 的静态围栏同纪律。
 * 目标不存在时返回 false（调用点负责先判存在性）。
 * @param {string} baseDir
 * @param {string} targetAbs
 * @returns {boolean}
 */
export function isContainedRealSync(baseDir, targetAbs) {
  if (!isContainedLexical(baseDir, targetAbs)) return false;
  try {
    const root = resolve(baseDir);
    const target = resolve(targetAbs);
    if (lstatSync(target).isSymbolicLink()) return false;
    // native 存在时必须用 native：JS 版 realpathSync 在 Windows 上不解析 junction（与 serve.js 同一条实测）；
    // 没有 native 绑定的 OpenHarmony 退回 JS 版，避免整条扫描被误判越界。
    const rel = relative(nativeRealpath(root), nativeRealpath(target));
    if (!rel) return false;
    if (isAbsolute(rel)) return false;
    return rel !== '..' && !rel.startsWith('..' + sep);
  } catch { return false; }
}

/**
 * 这个 fs 错误是不是「目标确实不存在」。
 *
 * 为什么需要它：`isContainedRealSync` 对异常一律 fail-closed 回 false，但对**删除型**的调用方
 * （如帧缓存孤儿回收）来说，「读不到」与「不存在」是两件完全不同的事 —— 把前者当成后者，就会
 * 把一个**在用**的产物判成孤儿删掉。只有 `ENOENT` / `ENOTDIR` 才算「不存在」。
 * @param {unknown} e
 * @returns {boolean}
 */
export function isAbsentFsError(e) {
  const code = e && typeof e === 'object' ? /** @type {{code?:string}} */ (e).code : '';
  return code === 'ENOENT' || code === 'ENOTDIR';
}

/**
 * 与 `isContainedRealSync` 同一套包含语义，但**严格**：非「不存在」类的异常一律抛出，
 * 而不是静默 fail-closed。
 *
 * 为什么要有这一份：扫描链的默认口径是「解析不出来就不放行」（fail-closed，对**放行**方向安全）。
 * 但孤儿回收要的是反方向的保证 —— 它把「不放行」当作「这个源不存在」，于是漏掉一个源就会把
 * 在用产物判成孤儿。**删除型调用方必须用这一份**，读不到就整轮放弃。
 * @param {string} baseDir
 * @param {string} targetAbs
 * @returns {boolean}
 */
export function isContainedRealStrict(baseDir, targetAbs) {
  if (!isContainedLexical(baseDir, targetAbs)) return false;
  const root = resolve(baseDir);
  const target = resolve(targetAbs);
  if (lstatSync(target).isSymbolicLink()) return false;   // 抛错 ⇒ 整轮放弃（严格）
  const rel = relative(nativeRealpath(root), nativeRealpath(target));
  if (!rel) return false;
  if (isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith('..' + sep);
}
