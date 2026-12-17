/**
 * token-secret.js —— 壁纸 token 的安装级 secret 与 HMAC 派生。
 *
 * 旧实现是 `base64url(入口绝对路径)`：字符集可逆、输入几乎公开（默认 Steam 路径、数字
 * 工坊 id、常见入口名 `index.html`），于是浏览器里的**任意站点**都能把 token 算出来：
 *   ① 按 200/404 枚举用户装了哪些工坊壁纸；
 *   ② 跨源读 `/scene-files/<token>/…`（响应整体带 `ACAO: *`，HTML 里还注入着 userProps
 *      种子与 Web Storage 快照）；
 *   ③ 经 `POST …/__we-storage` 跨源写壁纸自身的持久状态 —— 持久状态因此变成可写面。
 *
 * 新实现把 token 变成「安装级 secret 的 HMAC」：secret 落在 `<插件数据目录>/secret`，
 * 只在本机、只被宿主进程读到；token 仍是 `[A-Za-z0-9_-]` 的定长串（`v2_` + 32 字符），
 * 路由、缓存键、客户端 URL 拼接全部零回归。前缀让「这条 token 属于哪一代」一眼可判，
 * 迁移因此是幂等的：只有**没有**前缀的键才当成旧 token 反解一次路径，迁移后不再双读。
 *
 * 四条边界（改之前先读）：
 *   1. **secret 丢了 = 关联丢了**（`settings.userProps` 与 `web-storage/<token>.json` 的
 *      键对不上）。所以它随数据目录一起备份；文件损坏时重建并让调用方记一条警告，绝不
 *      因此让插件装不起来。数据目录不可写（只读安装 / 容器）时退化为**进程内** secret：
 *      安全属性不变，代价是重启后属性键换一份 —— 同样只记警告，不抛错。
 *   2. **模块 import 期零副作用**（`test/verify-route-index.mjs` 会在 import 后真跑
 *      `apply()`）：建目录 / 写文件只发生在 `loadOrCreateTokenSecret()` 被调用时。
 *   3. **迁移只搬键，不删解不出的键**：反解失败 / 不像绝对路径的键保留原样（可能是手改或旧键），
 *      宁可留一条死键，也不丢用户数据。
 *   4. **旧 token 不留双读**：迁移完成后，旧形态的键不再被任何路由接受 ——
 *      它们本来也只是 `mediaMap` 查不到的死键；保留它们只是为了不丢数据，不是为了兼容。
 */
import { createHmac, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** secret 文件名（在插件数据目录下）。 */
const SECRET_FILE = 'secret';

/** 新 token 的前缀。带前缀 = 已迁移；没有 = 旧形态（base64url(路径)）。 */
const TOKEN_PREFIX = 'v2_';

/** secret 字节数。 */
const SECRET_BYTES = 32;

/** 摘要截断后的 base64url 字符数（24 字节 ⇒ 32 字符，碰撞概率可忽略）。 */
const TOKEN_HASH_CHARS = 32;

/** 反解旧 token 时接受的最大字节数（超长串一律不当旧 token） */
const LEGACY_TOKEN_MAX_CHARS = 4096;

/**
 * 读或建一个安装级 secret。
 *
 * 读到的值不是 32 字节 ⇒ 视为损坏：重建一份并让调用方记警告（`recovered: true`）。
 * 写到一半崩掉留下的 `.tmp` 不影响读取（只认正式文件）；并发写时以**落盘的那份**为准
 * （写完回读），所以两个进程同时首次启动也只会有一份 secret 生效。
 *
 * @param {string} dataDir 插件数据目录（`pluginDataDir()`，认 `DSH_WE_DATA_DIR`）
 * @returns {{ secret: Buffer, created: boolean, recovered: boolean, ephemeral?: boolean, readError?: string }}
 */
export function loadOrCreateTokenSecret(dataDir) {
  const file = join(dataDir, SECRET_FILE);
  let recovered = false;
  try {
    const secret = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    if (secret.length === SECRET_BYTES) return { secret, created: false, recovered: false };
    // 空文件 / 手改 / 截断：重建，但**不删原文件**（先记警告，调用方决定要不要提示用户）。
    recovered = true;
  } catch (error) {
    if (!error || error.code !== 'ENOENT') {
      // 读不到 ≠ 文件损坏：EACCES/EBUSY/EIO 等若此时写一个随机 secret 覆盖原文件，
      // 会把所有已持久化的 HMAC token 键永久作废。保留磁盘文件，只用进程内临时值。
      return { secret: randomBytes(SECRET_BYTES), created: true, recovered: false, ephemeral: true, readError: error && error.code ? error.code : 'read-failed' };
    }
  }

  const secret = randomBytes(SECRET_BYTES);
  try {
    mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.tmp${process.pid}`;
    writeFileSync(tmp, `${secret.toString('base64')}\n`, { mode: 0o600 });
    try {
      renameSync(tmp, file);
    } catch {
      writeFileSync(file, `${secret.toString('base64')}\n`, { mode: 0o600 });
      try { unlinkSync(tmp); } catch { /* 尽力而为 */ }
    }
    // POSIX 上尽量收紧；Windows 的 chmod 只影响只读位，失败无妨（目录本身是用户私有区）。
    try { chmodSync(file, 0o600); } catch { /* ignore */ }
  } catch {
    // 数据目录不可写（只读安装 / 无家目录的容器 / 守卫跑在真实 home 上）⇒ 退化为**进程内**
    // secret：路由与安全属性照常（token 仍不可猜），只是重启后换一份 ⇒ 属性键暂时对不上。
    // 不抛错的理由与 config 的软降级同源：写不了不该让整个插件装不起来。
    return { secret, created: true, recovered, ephemeral: true };
  }

  // 并发首次启动：以**落盘的那份**为准，避免两个进程各用一份、互相把对方的 token 作废。
  let onDisk = secret;
  try {
    const readBack = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    if (readBack.length === SECRET_BYTES) onDisk = readBack;
  } catch { /* 读不回来就用刚生成的 —— 本轮仍能工作，下次启动会以文件为准 */ }
  return { secret: onDisk, created: true, recovered };
}

/**
 * 由 secret 与绝对路径铸造 token。同一 secret + 同一路径恒等（跨重启稳定，因为 secret 落盘）。
 * @param {Buffer} secret
 * @param {string} absPath
 * @returns {string}
 */
export function mintToken(secret, absPath) {
  const digest = createHmac('sha256', secret).update(String(absPath), 'utf8').digest('base64url');
  return TOKEN_PREFIX + digest.slice(0, TOKEN_HASH_CHARS);
}

/** token 是否已是新形态（带前缀）。 */
function isMintedToken(token) {
  return typeof token === 'string' && token.startsWith(TOKEN_PREFIX);
}

/**
 * 把**旧形态** token 反解回绝对路径；不是旧 token / 解出来不像路径 ⇒ `null`。
 *
 * 「像路径」的判据是三件事（缺一不可）：
 *   · 规范形：`Buffer.from(token,'base64url')` 再编码必须**逐字相等**（排除把新 token、
 *     带 `+`/`/` 的 base64、手写垃圾串当成旧 token）；
 *   · UTF-8 无 NUL、长度有上限；
 *   · 绝对路径：POSIX `/…`、Windows 盘符 `C:\` / `C:/`、UNC `\\host\…`。
 * 路径**是否存在不判** —— 壁纸被删后属性仍该跟着这张壁纸（重装回来还能对上）。
 *
 * @param {string} token
 * @returns {string|null}
 */
export function legacyTokenToPath(token) {
  if (typeof token !== 'string' || !token || token.length > LEGACY_TOKEN_MAX_CHARS) return null;
  if (isMintedToken(token)) return null;
  let buf;
  try { buf = Buffer.from(token, 'base64url'); } catch { return null; }
  if (!buf.length || buf.toString('base64url') !== token) return null;
  let path;
  try { path = buf.toString('utf8'); } catch { return null; }
  if (!path || path.includes('\u0000')) return null;
  const absolute = path.startsWith('/') || path.startsWith('\\\\') || /^[A-Za-z]:[\\/]/.test(path);
  return absolute ? path : null;
}

/**
 * 一次性迁移：把 `settings.userProps` 与 `web-storage/*.json` 的旧 token 键换成语义相同的新 token。
 *
 * 幂等（第二次跑时没有旧形态的键）、只搬不删（反解失败的键原样保留）、失败软降级
 * （读目录 / 写盘出错只记数，不抛给调用方 —— 迁移失败最多是属性暂时对不上，绝不能拖垮加载）。
 *
 * ⚠️ 设置是 read-modify-write：`mergeSettings` 自己会在写队列内重读并规范化，这里传入的
 * `userProps` 是**整张表**（只该覆盖这一个键）。启动期没有并发设置写入者，可以接受。
 *
 * @param {object} deps
 * @param {() => (Record<string, any>|null)} deps.readSettings
 * @param {(patch: object) => Promise<any>} [deps.mergeSettings]
 * @param {(absPath: string) => string} deps.tokenFor
 * @param {() => string} deps.webStorageDir
 * @param {(text: string, level?: string) => void} [deps.log]
 * @returns {Promise<{ settingsKeys: number, storageFiles: number, skipped: number, failed: number }>}
 */
export async function migrateLegacyTokens(deps) {
  const { readSettings, mergeSettings, tokenFor, webStorageDir, log } = deps;
  const stats = { settingsKeys: 0, storageFiles: 0, skipped: 0, failed: 0 };

  // ── 1. web-storage/<token>.json —— **先做、且同步做完** ─────────────────
  // 顺序是判据：设置迁移要 `await mergeSettings(...)`（排队写盘），
  // 若把文件改名排在这个 await 后面，升级后首屏加载网页壁纸可能抢在改名完成前按新 token
  // 读空快照（表现为「升级后壁纸状态丢一次」）。所以文件改名放在任何 await 之前。
  let names;
  try { names = readdirSync(webStorageDir()); } catch { names = []; }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const oldToken = name.slice(0, -'.json'.length);
    const absPath = legacyTokenToPath(oldToken);
    if (!absPath) { stats.skipped += 1; continue; }
    const token = tokenFor(absPath);
    const from = join(webStorageDir(), name);
    const to = join(webStorageDir(), `${token}.json`);
    try {
      if (from === to) continue;
      let exists = false;
      try { readFileSync(to); exists = true; } catch { exists = false; }
      if (!exists) {
        renameSync(from, to);
      } else {
        // 目标已存在（同一张壁纸迁过又写回）：合并，目标优先，然后删旧文件 —— 不留双读。
        const merged = Object.assign({}, JSON.parse(readFileSync(from, 'utf8')), JSON.parse(readFileSync(to, 'utf8')));
        writeFileSync(to, JSON.stringify(merged), 'utf8');
        unlinkSync(from);
      }
      stats.storageFiles += 1;
    } catch {
      stats.failed += 1;
    }
  }

  // ── 2. settings.userProps ────────────────────────────────────────────────
  try {
    const settings = typeof readSettings === 'function' ? readSettings() : null;
    const props = settings && typeof settings === 'object' ? settings.userProps : null;
    if (props && typeof props === 'object' && typeof mergeSettings === 'function') {
      let next = null;
      for (const [key, value] of Object.entries(props)) {
        const absPath = legacyTokenToPath(key);
        if (!absPath) { stats.skipped += 1; continue; }
        const token = tokenFor(absPath);
        if (!next) next = Object.assign({}, props);
        const prev = next[token];
        // 新键已经存在（同一次迁移里两张旧键指向同一路径 / 之前迁过又回写）⇒ 新键优先，只补缺。
        next[token] = prev && typeof prev === 'object' && value && typeof value === 'object'
          ? Object.assign({}, value, prev)
          : (prev === undefined ? value : prev);
        delete next[key];
        stats.settingsKeys += 1;
      }
      if (next) await mergeSettings({ userProps: next });
    }
  } catch {
    stats.failed += 1;
  }

  if ((stats.settingsKeys || stats.storageFiles || stats.failed) && typeof log === 'function') {
    log(
      `token 迁移（#533）：属性键 ${stats.settingsKeys}、存储文件 ${stats.storageFiles}`
      + `、跳过 ${stats.skipped}、失败 ${stats.failed}`,
      stats.failed ? 'warn' : 'info',
    );
  }
  return stats;
}
