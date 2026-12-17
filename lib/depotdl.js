/**
 * depotdl.js — DepotDownloader 运行时发现 / 安装 / 调用辅助（宿主半边，Node 重写）。
 *
 * 参考 WallpaperEM `src-tauri/src/download/depotdl_install.rs` 与 `download/depotdl.rs`，
 * 但本项目**不打包二进制**（上游单文件 .NET 每平台 ~30MB，只为「可选用下载工具」不值当）。
 * 策略与参考一致：要用时从上游官方 Release 拉一次，装进插件数据目录。
 *
 * 许可：DepotDownloader 是第三方开源项目（GPL-2.0，github.com/SteamRE/DepotDownloader）。
 * 本模块只从上游官方 Release 下载并在本机调用它，**不随本插件分发其二进制**；解压后保留
 * 上游 LICENSE，设置页/引导文案如实标注来源与许可。
 *
 * 不变量：
 *   · **只支持 DepotDownloader 一个后端**：没有 steamcmd 分支。
 *   · 发现（detect）是**纯探测**、可离线单测（注入 `pathExists` / `which` 夹具）；它在
 *     首次 `/workshop/download-tool` 请求时才惰性执行并 60s 缓存，插件启动不付出探测代价。
 *   · 探测有两条链，**共用同一份 60s 缓存**（谁先探到谁写，另一条直接读）：
 *       — 异步链（`detectCachedAsync` → `whichOnPathAsync`）：专供状态接口。PATH 探测要起
 *         子进程、最坏等满 5s 超时，同步跑会把整个宿主事件循环钉死，而状态接口只是诊断性的。
 *       — 同步链（`detectCached`）：**如实记录的残留**，仍在下载 / 扫码启动路径上 ——
 *         `lib/index.js` 的 `detectBin()` 是同步 API，扇出到 `download-manager.js`（约 1183）
 *         与 `download-manager-qr.js`（47 / 159 / 257）共 4 个同步调用点，其中两个是同步函数、
 *         路由直接拿返回值应答。要收干净得先把那三条链路整体改成 async，牵动三个额外文件并
 *         改掉扫码 / 控制台登录的应答时序 —— 为一个诊断性接口动登录链路不划算，故本轮不动。
 *   · 同族的**同步遍历残留**（如实记录，本轮只清掉被轮询踩中的那条）：`download-manager.js`
 *     的 `findAccountConfig()` 仍用同步全树遍历找 `account.config`（扫码链路要的是路径，不是
 *     「有没有」）；而「有没有 token」的体检（`tokenStorePresentP`）与凭据读取路径
 *     （`readCredentials()` / `credentialsStatus()` / `run()`）已全部走异步链，不再同步扫树。
 *   · 平台/架构不支持的组合返回 null，前端据此隐藏安装入口（而不是等到点了才报错）。
 *   · 所有网络下载走 Node 全局 fetch；解压用内置 `zlib.inflateRawSync`（不引入新依赖）。
 *   · 一切失败抛带人话的 Error；调用点（路由）转 HTTP。
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { stat as statFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
// 出网失败的人话文案与 workshop.js 共用一份（两侧都是同一种 undici 失败）。
import { describeFetchError, ensureSystemCA } from './workshop.js';
import { pluginDataDir } from './kernel/data-dir.js';

/** 上游 Release 版本（tag 形如 `DepotDownloader_3.4.0`）。集中一处，随上游手动 bump。 */
const DEPOTDL_VERSION = '3.4.0';
/** 下载体积量级（设置页文案用；各平台 30–33 MB）。 */
const EXPECTED_DOWNLOAD_BYTES = 33 * 1024 * 1024;
/** 包完整性下限（真实包 ~30 MB，明显偏小说明是错误页/半截包）。 */
const MIN_ZIP_BYTES = 20 * 1024 * 1024;
/** 下载上限：远高于真实包，但阻止异常代理/无限 chunked 响应把宿主内存撑爆。 */
const MAX_DOWNLOAD_BYTES = 2 * EXPECTED_DOWNLOAD_BYTES;
/** 下载总预算与单次 read 的空闲预算：任一耗尽都中止 fetch。 */
const DOWNLOAD_TOTAL_TIMEOUT_MS = 5 * 60 * 1000;
const DOWNLOAD_IDLE_TIMEOUT_MS = 30 * 1000;
/** 自检超时：单文件 .NET 首次启动要解压/布局运行时，给足秒数。 */
const SELFCHECK_TIMEOUT_MS = 60 * 1000;
/** 探测结果缓存 TTL（毫秒）。 */
const DETECT_TTL_MS = 60 * 1000;

const LICENSE = 'GPL-2.0';
const SOURCE = 'https://github.com/SteamRE/DepotDownloader';

// ── 平台 → 上游 asset 名 ────────────────────────────────────────────────────
/**
 * 当前平台的官方构建 asset 名（不含扩展名）。不支持的平台/架构返回 null。
 * 照搬参考 `asset_name()` 的六平台矩阵。
 */
function platformAsset(platform, arch) {
  const p = platform || process.platform;
  const a = arch || process.arch;
  if (p === 'darwin') {
    if (a === 'arm64') return 'macos-arm64';
    if (a === 'x64') return 'macos-x64';
    return null;
  }
  if (p === 'linux') {
    if (a === 'arm64') return 'linux-arm64';
    if (a === 'arm') return 'linux-arm'; // 32 位 ARM（如树莓派 armhf）；Node 的 process.arch 为 'arm'
    if (a === 'x64') return 'linux-x64';
    return null;
  }
  if (p === 'win32') {
    if (a === 'arm64') return 'windows-arm64';
    if (a === 'x64') return 'windows-x64';
    return null;
  }
  return null;
}

function downloadUrl(asset) {
  return `https://github.com/SteamRE/DepotDownloader/releases/download/DepotDownloader_${DEPOTDL_VERSION}/DepotDownloader-${asset}.zip`;
}
/**
 * 3.4.0 官方资产的 sha256（2026-11-29 对 7 个 zip 逐个本地算得）。
 *
 * 为什么要钉：解压后我们**执行**包里的二进制。上游若重传同版本资产、或下载链路被替换，
 * 只钉版本号挡不住。这里 fail-closed —— 没登记 / 对不上都拒装，提示先更新这张表。
 */
const ASSET_SHA256 = {
  'windows-x64': '41c9e9f0df54b3ad02e67a11726756e5c73283bd7c2e1b04acfa5ae4c2ed3767',
  'windows-arm64': '1449ba47775e9974036e615bedf00d72bef747cc5b93a78048ed4e0b2c63b2b3',
  'linux-x64': 'a999dec66b4850fc961bd50366696d23c2d0fad7b18790e6a5647b2f19097a53',
  'linux-arm': '6cd66cd4f4f1e99ca2b30ca5ce097545d93bdad1fa754d9a74d8738e9e4e1022',
  'linux-arm64': 'd9fb612ccebc1db8eeea3b4045d2221ec70431381393ce908fb72f01d4f9c812',
  'macos-x64': '3214b689564d73e9342a8a4aef693de6ad3d293801b0f300a4466f60ec75befb',
  'macos-arm64': '60e80c7c496f3f9a079cd3c62036b35d088c27bc0149baf38f009eb57a52f6a5',
};

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** 校验下载到的 zip；不匹配或未登记都抛（调用点转成人话错误）。 */
function assertAssetDigest(asset, buf) {
  const expected = ASSET_SHA256[asset];
  if (!expected) throw new Error(`没有登记 ${asset} 的 sha256，拒绝安装（请更新 lib/depotdl.js 的 ASSET_SHA256）`);
  const got = sha256Hex(buf);
  if (got !== expected) {
    throw new Error(`安装包校验失败（${asset} 的 sha256 不匹配）：期望 ${expected.slice(0, 12)}…，实际 ${got.slice(0, 12)}…。上游资产可能被替换，已中止`);
  }
}


/**
 * 国内 GitHub 加速前缀（把原始 GitHub URL 直接拼在前缀后面即走代理）。
 * 直连不通时按顺序试，第一个可用（HTTP 200/206）的就用。这些是公开的社区加速站，
 * 可用性会变 —— 所以是「运行时逐个探测」，而不是写死一个。
 */
const GH_PROXY_PREFIXES = [
  'https://ghfast.top/',
  'https://gh-proxy.com/',
  'https://mirror.ghproxy.com/',
  'https://ghproxy.net/',
  'https://gh.api.99988866.xyz/',
];

/** 用给定前缀把原始 GitHub URL 改写成代理 URL。空前缀 = 直连。
 *  纵深防御：`prefix` 必须是已知加速前缀之一（或空）——否则调用方误传任意串会把 fetch
 *  目标指向内部地址（SSRF）。路由层已白名单 mode，这里再兜一层。 */
function withPrefix(prefix, url) {
  if (!prefix) return url;
  const norm = prefix.replace(/\/+$/, '') + '/';
  if (!GH_PROXY_PREFIXES.some((p) => p.replace(/\/+$/, '') + '/' === norm)) {
    throw new Error('未知的下载加速源');
  }
  return norm + url.replace(/^https?:\/\//, '');
}

/**
 * 探测某个候选 URL 是否可下载（GET 只读 1 字节或 HEAD，短超时）。返回 true/false。
 * 用 Range 取首字节，避免把整个包拉下来做探测。
 */
async function probeUrl(url, fetchImpl, timeoutMs) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  if (typeof doFetch !== 'function') return false;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch { /* ignore */ } }, timeoutMs || 6000) : null;
  try {
    const resp = await doFetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'DSH-WallpaperEngine', Range: 'bytes=0-0' },
      signal: ctrl ? ctrl.signal : undefined,
    });
    // 200（有 body）/ 206（部分内容）都算可用。探测只取首字节，要及时丢弃 body
    // 释放连接（否则 undici 会把流攥到 GC）。
    const ok = Boolean(resp && (resp.status === 200 || resp.status === 206));
    try { if (resp && resp.body && typeof resp.body.cancel === 'function') await resp.body.cancel(); } catch { /* ignore */ }
    return ok;
  } catch {
    return false;
  } finally {
    if (t) clearTimeout(t);
  }
}

/**
 * 按模式挑下载源，返回 { url, source }：
 *   - 'direct'：只直连；
 *   - 'auto'（默认）：直连优先，不通再逐个试加速前缀，返回第一个可用的；
 *   - 具体前缀字符串（如 'https://ghfast.top/'）：只用该前缀。
 * 探测都失败时退回直连 URL（让下载阶段给出真实错误）。
 */
async function resolveDownloadUrl(asset, mode, fetchImpl, onProgress) {
  const direct = downloadUrl(asset);
  if (mode === 'direct') return { url: direct, source: 'direct' };
  if (mode && mode !== 'auto') return { url: withPrefix(mode, direct), source: mode };
  // auto：先直连，再逐个加速前缀
  if (typeof onProgress === 'function') onProgress({ phase: 'probe', progress: 0, message: '正在探测可用下载源…' });
  if (await probeUrl(direct, fetchImpl)) return { url: direct, source: 'direct' };
  for (const prefix of GH_PROXY_PREFIXES) {
    const u = withPrefix(prefix, direct);
    if (typeof onProgress === 'function') onProgress({ phase: 'probe', progress: 0, message: '尝试加速源 ' + prefix });
    if (await probeUrl(u, fetchImpl)) return { url: u, source: prefix };
  }
  return { url: direct, source: 'direct' };
}

/** 可执行文件名（上游包内文件名，解压后按名查找而不是写死层级）。 */
function binFileName(platform) {
  return (platform || process.platform) === 'win32' ? 'DepotDownloader.exe' : 'DepotDownloader';
}

/** 托管安装目录 `<pluginDataDir>/depotdownloader/`。 */
function installDir() { return join(pluginDataDir(), 'depotdownloader'); }
/** 托管的可执行文件路径。 */
function managedBinPath(platform) { return join(installDir(), binFileName(platform)); }
/** 登录态隔离目录 `<pluginDataDir>/depotdl-home`（登出时整目录删除）。 */
function homeDir() { return join(pluginDataDir(), 'depotdl-home'); }

// ── 可执行文件探测 ─────────────────────────────────────────────────────────

/**
 * 探测执行器的测试接缝（生产路径不碰它，默认就是真 spawnSync / execFile）。
 *
 * 为什么要有：这一轮要保证的三件事 ——「状态接口不阻塞事件循环」「并发只探一次」
 * 「两条链共用一份缓存」—— 从源码字符串里读不出来：把异步换回同步、去掉 in-flight 去重、
 * 给两条链各开一份缓存，字面量全都还在。只有注入「挂起 / 计数」的夹具真跑一遍才咬得住。
 */
let _syncRunCmd = null;
let _asyncRunCmd = null;
const __detectTestSeam = Object.freeze({
  /** 同步链夹具：形状同 defaultRunCmd（返回 { status, stdout }）。传 null 复位。 */
  setRunCmd(fn) { _syncRunCmd = typeof fn === 'function' ? fn : null; },
  /** 异步链夹具：形状同 defaultRunCmdAsync（resolve { stdout } / reject）。传 null 复位。 */
  setRunCmdAsync(fn) { _asyncRunCmd = typeof fn === 'function' ? fn : null; },
  reset() { _syncRunCmd = null; _asyncRunCmd = null; },
});

/**
 * 系统 PATH 上找可执行文件：win 走 `where`，其余走 `which`。
 * 返回首个命中的绝对路径或 null。可用 `runCmd` 注入夹具。
 */
function whichOnPath(name, platform, runCmd) {
  const p = platform || process.platform;
  const exec = typeof runCmd === 'function' ? runCmd : (_syncRunCmd || defaultRunCmd);
  const cmd = p === 'win32' ? 'where' : 'which';
  try {
    const r = exec(cmd, [name]);
    if (r && r.status === 0 && r.stdout) {
      const first = String(r.stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      return first || null;
    }
  } catch { /* not found */ }
  return null;
}

/**
 * whichOnPath 的异步孪生：同一套「取首个非空行 / 找不到给 null」口径，只是把子进程换成
 * execFile 的 promise 形式 —— 探测挂起时事件循环照常转。
 *
 * 口径为什么逐字对齐同步链：同步链把「退出码非 0 / 命令不存在 / 抛异常 / 5s 超时」统统
 * 收敛成 null（探测失败**不抛**）；execFile 的 promise 形式恰好把这几种情况都变成 reject，
 * 所以这里 catch 掉同样返回 null。两条链因此对同一个环境给出同一个答案。
 */
async function whichOnPathAsync(name, platform, runCmd) {
  const p = platform || process.platform;
  const exec = typeof runCmd === 'function' ? runCmd : (_asyncRunCmd || defaultRunCmdAsync);
  const cmd = p === 'win32' ? 'where' : 'which';
  try {
    const r = await exec(cmd, [name]);
    // 真 execFile 只在退出码 0 时 resolve ⇒「resolve」就是「成功」。夹具若显式给了
    // status（与同步链同形状），以它为准 —— 否则同一个夹具两条链会给出不同答案。
    if (r && (typeof r.status === 'number' ? r.status === 0 : true) && r.stdout) {
      const first = String(r.stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      return first || null;
    }
  } catch { /* not found —— 与同步链同口径：探测失败一律当作没找到 */ }
  return null;
}

function defaultRunCmd(cmd, args, opts) {
  return spawnSync(cmd, args, { encoding: 'utf8', timeout: 5000, windowsHide: true, ...(opts || {}) });
}

const execFileAsync = promisify(execFile);
/**
 * defaultRunCmd 的异步孪生。参数面必须逐字相同（超时 / 编码 / 隐藏窗口）：少一个
 * `timeout` 就是「同步链 5s 兜底、异步链永久挂住」，两条链的失败口径立刻分叉。
 */
function defaultRunCmdAsync(cmd, args, opts) {
  return execFileAsync(cmd, args, { encoding: 'utf8', timeout: 5000, windowsHide: true, ...(opts || {}) });
}

/** 跑 `DepotDownloader -version`（或 `--version`）取版本号；跑不起来返回 null。 */
function probeVersion(binPath) {
  for (const flag of ['--version', '-version']) {
    try {
      const r = defaultRunCmd(binPath, [flag], { timeout: SELFCHECK_TIMEOUT_MS });
      if (r && r.status === 0) {
        const text = String(r.stdout || '') + String(r.stderr || '');
        const m = /(\d+\.\d+\.\d+)/.exec(text);
        return m ? m[1] : 'unknown';
      }
    } catch { /* try next */ }
  }
  return null;
}

/**
 * probeVersion 的异步孪生：安装是长任务，下载/解压后不能再同步等一个可能卡住的
 * 子进程。flag 顺序与超时口径同同步版，只把执行器换成 execFileAsync。
 */
async function probeVersionAsync(binPath, runCmd) {
  const exec = typeof runCmd === 'function' ? runCmd : (_asyncRunCmd || defaultRunCmdAsync);
  for (const flag of ['--version', '-version']) {
    try {
      const r = await exec(binPath, [flag], { timeout: SELFCHECK_TIMEOUT_MS });
      if (r && (typeof r.status === 'number' ? r.status === 0 : true)) {
        const text = String(r.stdout || '') + String(r.stderr || '');
        const m = /(\d+\.\d+\.\d+)/.exec(text);
        return m ? m[1] : 'unknown';
      }
    } catch { /* try next */ }
  }
  return null;
}

/**
 * 托管副本是否能直接复用：先确认非空普通文件，再异步跑版本探针。
 * 只看 exists 会把被杀软隔离/中断安装留下的半截文件当成已安装，普通安装便一直 skipped。
 */
async function managedBinaryUsable(binPath, runCmd) {
  try {
    const st = await statFile(binPath);
    if (!st.isFile() || st.size <= 0) return false;
  } catch { return false; }
  return (await probeVersionAsync(binPath, runCmd)) !== null;
}

/**
 * 探测顺序的**单一实现**（①env ②托管副本 ③PATH ④常见安装目录），按「PATH 那一步」切成前后两段。
 *
 * 为什么不让两条链各写一份：同步链与异步链只差「PATH 怎么探」，其余顺序与返回形状必须是
 * 同一份代码 —— 否则一次「顺手调顺序」就会让状态接口与下载启动读到不同答案，而这种漂移
 * 在源码里看不出来（两段代码看着都像对的）。
 */
function detectBeforePath(o) {
  const platform = o.platform || process.platform;
  const pathExists = typeof o.pathExists === 'function' ? o.pathExists : (p) => { try { return existsSync(p); } catch { return false; } };
  const bin = binFileName(platform);

  // ① env
  const envPath = process.env.DSH_DEPOTDL_PATH && process.env.DSH_DEPOTDL_PATH.trim();
  if (envPath && pathExists(envPath)) {
    return { hit: { installed: true, path: envPath, version: null, source: 'env' } };
  }
  // ② managed
  const managed = managedBinPath(platform);
  if (pathExists(managed)) {
    return { hit: { installed: true, path: managed, version: null, source: 'managed' } };
  }
  return { platform, bin, pathExists };
}

function detectAfterPath(ctx, onPath) {
  // ③ PATH
  if (onPath) {
    return { installed: true, path: onPath, version: null, source: 'path' };
  }
  // ④ known dirs
  const known = [];
  if (ctx.platform === 'win32') {
    known.push('C:\\DepotDownloader\\' + ctx.bin, join(process.env.LOCALAPPDATA || '', 'DepotDownloader', ctx.bin));
  } else {
    known.push('/usr/local/bin/' + ctx.bin, '/opt/DepotDownloader/' + ctx.bin, join(process.env.HOME || '', 'DepotDownloader', ctx.bin));
  }
  for (const p of known) {
    if (p && ctx.pathExists(p)) return { installed: true, path: p, version: null, source: 'known' };
  }
  return { installed: false, path: null, version: null, source: null };
}

/**
 * 探测本机 DepotDownloader。顺序（先到先得）：
 *   ① 环境变量 `DSH_DEPOTDL_PATH`（开发者/测试直指）
 *   ② 插件数据目录托管副本
 *   ③ 系统 PATH
 *   ④ 常见安装目录（少数手动安装场景）
 * 返回 { installed, path, version, source }；source ∈ 'env'|'managed'|'path'|'known'|null。
 *
 * 依赖可注入（pathExists / runCmd / platform / arch），便于离线单测。
 */
function detectDepotDownloader(opts) {
  const o = opts || {};
  const ctx = detectBeforePath(o);
  if (ctx.hit) return ctx.hit;
  return detectAfterPath(ctx, whichOnPath(ctx.bin, ctx.platform, o.runCmd));
}

/**
 * detectDepotDownloader 的异步孪生：只有「③ PATH」那一步换成 whichOnPathAsync。
 * 依赖注入多一个 `runCmdAsync`（缺省时沿用 `runCmd`，同步夹具也能直接喂进来）。
 */
async function detectDepotDownloaderAsync(opts) {
  const o = opts || {};
  const ctx = detectBeforePath(o);
  if (ctx.hit) return ctx.hit;
  return detectAfterPath(ctx, await whichOnPathAsync(ctx.bin, ctx.platform, o.runCmdAsync || o.runCmd));
}

// ── 最小 ZIP 解压（内置 zlib，不引依赖）────────────────────────────────────────
/**
 * 从 zip 字节里取出所有条目：{ name, data }。
 * 只处理 Store(0) 与 Deflate(8) 两种压缩法（DepotDownloader 的包就是这两种），
 * 用中央目录 + 本地头两种方式都能定位；这里走中央目录（最可靠）。
 */
// 单条目解压的**绝对**上界（防 zip bomb / 坏头）。真实资产里 `DepotDownloader.exe` 解压后约
// 75 MB，所以逐条目上限必须按中央目录声明的解压后大小算，不能拍一个常数：写死 64 MiB 会让
// 安装永远失败（`ERR_BUFFER_TOO_LARGE: Cannot create a Buffer larger than 67108864 bytes`）。
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;

function unzipEntries(buf) {
  // 找中央目录结束记录（EOCD）：签名 0x06054b50，从尾部往前扫。
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 66000; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 zip 包（找不到中央目录）');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('zip 中央目录损坏');
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen);
    // zip-slip 防御：拒绝绝对路径 / 含 `..` 段 / 反斜杠跨越的条目名。当下只取 basename 落地，
    // 但提取器对未来调用方必须默认安全 —— 绝不返回可能逃逸输出目录的名字。
    const normName = name.replace(/\\/g, '/');
    if (normName.startsWith('/') || /^[A-Za-z]:/.test(normName) || normName.split('/').includes('..')) {
      throw new Error(`zip 条目名不安全（疑似路径穿越）：${name}`);
    }
    // 定位本地头取数据起点。
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error('zip 本地头损坏');
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = comp;
    else if (method === 8) {
      // 上限按中央目录**声明的解压后大小**算（zip 头里就有）；另有绝对上界兜底，声明值荒谬就拒绝。
      const declared = buf.readUInt32LE(off + 24);
      if (declared > MAX_ENTRY_BYTES) {
        throw new Error(`zip 条目 ${name} 声明解压后 ${(declared / 1048576).toFixed(1)} MB，超过上限 ${MAX_ENTRY_BYTES / 1048576} MB`);
      }
      const cap = Math.min(MAX_ENTRY_BYTES, Math.max(1 << 20, declared + 1024));
      try {
        data = inflateRawSync(comp, { maxOutputLength: cap });
      } catch (e) {
        throw new Error(`解压 zip 条目 ${name} 失败（声明 ${(declared / 1048576).toFixed(1)} MB）：${e.message}`, { cause: e });
      }
    }
    else throw new Error(`不支持的 zip 压缩法 ${method}`);
    out.push({ name, data });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// ── 安装 ───────────────────────────────────────────────────────────────────

function emit(onProgress, phase, progress, message) {
  if (typeof onProgress === 'function') {
    try { onProgress({ phase, progress, message }); } catch { /* ignore */ }
  }
}

async function downloadTo(url, dest, onProgress, fetchImpl) {
  ensureSystemCA();
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  if (typeof doFetch !== 'function') throw new Error('当前 Node 运行时没有全局 fetch');
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let abortReason = '';
  let totalTimer = null;
  let idleTimer = null;
  let reader = null;
  const abort = (why) => {
    abortReason = why;
    try { if (ctrl) ctrl.abort(); } catch { /* ignore */ }
  };
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => abort('下载 DepotDownloader 超时：长时间没有收到数据，请检查网络或代理后重试'), DOWNLOAD_IDLE_TIMEOUT_MS);
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  };
  try {
    armIdle();
    totalTimer = setTimeout(() => abort('下载 DepotDownloader 超时：超过 5 分钟仍未完成，请检查网络或代理后重试'), DOWNLOAD_TOTAL_TIMEOUT_MS);
    if (typeof totalTimer.unref === 'function') totalTimer.unref();
    const resp = await doFetch(url, { headers: { 'User-Agent': 'DSH-WallpaperEngine' }, signal: ctrl ? ctrl.signal : undefined });
    if (!resp || !resp.ok) throw new Error(`下载失败（HTTP ${resp && resp.status}）`);
    const total = Number(resp.headers.get('content-length')) || 0;
    if (total > MAX_DOWNLOAD_BYTES) throw new Error(`下载包过大（${total} 字节），已中止`);
    const chunks = [];
    let got = 0;
    if (resp.body && typeof resp.body.getReader === 'function') {
      reader = resp.body.getReader();
      for (;;) {
        armIdle();
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !value.length) continue;
        got += value.length;
        if (got > MAX_DOWNLOAD_BYTES) {
          try { await reader.cancel(); } catch { /* ignore */ }
          throw new Error(`下载包过大（超过 ${MAX_DOWNLOAD_BYTES} 字节），已中止`);
        }
        chunks.push(Buffer.from(value));
        if (total > 0) emit(onProgress, 'download', Math.min(100, (got / total) * 100), '正在下载 DepotDownloader…');
      }
    } else {
      const ab = await resp.arrayBuffer();
      if (ab.byteLength > MAX_DOWNLOAD_BYTES) throw new Error(`下载包过大（超过 ${MAX_DOWNLOAD_BYTES} 字节），已中止`);
      chunks.push(Buffer.from(ab));
    }
    const buf = Buffer.concat(chunks);
    if (buf.length < MIN_ZIP_BYTES) {
      throw new Error('下载的包异常偏小（可能是错误页或半截包），请检查网络/代理后重试');
    }
    writeFileSync(dest, buf);
    emit(onProgress, 'download', 100, '下载完成');
    return buf.length;
  } catch (error) {
    if (abortReason) throw new Error(abortReason, { cause: error });
    throw error;
  } finally {
    if (totalTimer) clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);
    if (reader) { try { reader.releaseLock?.(); } catch { /* ignore */ } }
  }
}

/**
 * 完整安装流程（幂等：已装且能跑起来时直接返回）。返回 { installed, skipped?, path, version }。
 * 进度经 onProgress({phase,progress,message})：phase ∈ 'download'|'extract'|'check'。
 */
async function installDepotDownloader(opts) {
  const o = opts || {};
  const onProgress = o.onProgress;
  const platform = o.platform || process.platform;
  const asset = platformAsset(platform, o.arch || process.arch);
  if (!asset) {
    throw new Error(`当前平台（${platform}-${process.arch}）没有 DepotDownloader 官方构建`);
  }
  const dir = installDir();
  const bin = managedBinPath(platform);
  if (!o.force) {
    // 走异步链：安装是长任务，但「已装就跳过」这一步同样要探 PATH —— 同步探会把宿主
    // 事件循环钉住最坏 5s，而此时前端正轮询着安装进度。
    const existing = await detectDepotDownloaderAsync({ platform });
    if (existing.installed) {
      // 托管副本不能只凭“文件存在”就跳过：损坏/截断的二进制会永远被当成已安装。
      // 外部（env / PATH / known）路径不做代执行校验；只校验我们自己安装的副本。
      const usable = existing.source === 'managed'
        ? await managedBinaryUsable(existing.path || bin, o.runCmdAsync)
        : true;
      if (usable) return { installed: true, skipped: true, path: existing.path, version: existing.version };
    }
  }
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, 'tmp');
  try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  mkdirSync(tmp, { recursive: true });

  emit(onProgress, 'download', 0, '正在下载 DepotDownloader…');
  const zipPath = join(tmp, 'DepotDownloader.zip');
  // 选源（直连 / 国内加速自动探测），返回实际使用的 URL 与来源。
  const resolved = await resolveDownloadUrl(asset, o.mode, o.fetchImpl, onProgress);
  let zipBuf;
  try {
    await downloadTo(resolved.url, zipPath, onProgress, o.fetchImpl);
    zipBuf = readFileSync(zipPath);
  } catch (e) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
    throw new Error(`下载 DepotDownloader 失败：${describeFetchError(e)}`, { cause: e });
  }

  // 供应链：只认登记的 sha256（对不上就拒装，绝不解压执行）。
  try {
    assertAssetDigest(asset, zipBuf);
  } catch (e) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
    throw e;
  }

  emit(onProgress, 'extract', 0, '正在解压…');
  let entries;
  try {
    entries = unzipEntries(zipBuf);
  } catch (e) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
    throw new Error(`解压 DepotDownloader 失败：${e.message}`, { cause: e });
  }
  const wanted = binFileName(platform);
  // 取 level 最浅的同名条目（优先根级 `DepotDownloader`，避免多级同名文件顶替被执行的二进制）。
  const depthOf = (n) => n.split(/[\\/]/).length;
  const found = entries
    .filter((en) => en.name.split(/[\\/]/).pop() === wanted)
    .sort((a, b) => depthOf(a.name) - depthOf(b.name))[0];
  if (!found) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
    throw new Error('安装包里没找到 DepotDownloader 可执行文件（上游包结构可能变了）');
  }
  try { rmSync(bin, { force: true }); } catch { /* ignore */ }
  writeFileSync(bin, found.data);
  const lic = entries.find((en) => en.name.split(/[\\/]/).pop().toUpperCase() === 'LICENSE');
  if (lic) { try { writeFileSync(join(dir, 'LICENSE'), lic.data); } catch { /* ignore */ } }
  if (platform !== 'win32') {
    try { chmodSync(bin, 0o755); } catch { /* ignore */ }
  }
  if (platform === 'darwin') {
    // 去掉下载隔离属性，否则 Gatekeeper 会静默拦下执行（失败不致命）。
    try { defaultRunCmd('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', dir]); } catch { /* ignore */ }
  }
  try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  emit(onProgress, 'extract', 100, '解压完成');

  emit(onProgress, 'check', 0, '正在校验…');
  const version = await probeVersionAsync(bin, o.runCmdAsync);
  if (version === null) {
    try { rmSync(bin, { force: true }); } catch { /* ignore */ }
    throw new Error('DepotDownloader 已下载但无法执行（包不完整或被安全软件拦截）');
  }
  emit(onProgress, 'check', 100, '校验通过');
  return { installed: true, skipped: false, path: bin, version, source: resolved.source };
}

// ── 缓存探测（供路由复用，60s TTL）──────────────────────────────────────────
// 同步链与异步链**共用**这一份缓存：谁先探到谁写，另一条直接读。不共用的话，同一个进程里
// 会各起一个 where/which 子进程，更糟的是状态接口与下载启动可能读到不同答案。
let _detectCache = null; // { at, value }
/** 异步链探测中的 Promise（in-flight 去重）；null = 没有在飞的探测。 */
let _detectInFlight = null;
/** 缓存代次：invalidate 时 +1，用来作废「作废之前就开始、之后才落地」的在飞探测。 */
let _detectGen = 0;

function detectCached() {
  if (_detectCache && Date.now() - _detectCache.at < DETECT_TTL_MS) return _detectCache.value;
  const value = detectDepotDownloader();
  _detectCache = { at: Date.now(), value };
  return value;
}

/**
 * detectCached 的异步孪生：同一份缓存、同一个 TTL 语义，额外做 in-flight 去重。
 *
 * 为什么要去重：状态接口是前端反复轮询的诊断接口，多标签页 / 重试会同时撞上「缓存过期」
 * 那一刻；不去重就是 N 个 where/which 子进程同时起，而它们的答案必然相同。
 *
 * 失败不写缓存、不留毒：探测抛错时 Promise reject（与同步链「抛出去」同口径），
 * in-flight 槽位在 finally 里清掉 —— 否则一次失败会把后续所有请求永久钉在同一个
 * rejected Promise 上。
 */
function detectCachedAsync() {
  if (_detectCache && Date.now() - _detectCache.at < DETECT_TTL_MS) return Promise.resolve(_detectCache.value);
  if (_detectInFlight) return _detectInFlight;
  const gen = _detectGen;
  // `p` 必须**先声明后赋值**（finally 里要拿它比对 in-flight 槽位，而赋值要跑完 IIFE 才有）。
  // 写成 `const p = (async () => { … p … })()` 会在 IIFE 执行期碰到 TDZ（`p` 尚未初始化）。
  // eslint 的 prefer-const 不认这种自引用用途，这里用赋值语句表达「必须是 let」而不是加豁免。
  let p;
  // eslint-disable-next-line prefer-const -- 见上：p 必须在 IIFE 外先声明（finally 里自引用）
  p = (async () => {
    try {
      const value = await detectDepotDownloaderAsync();
      // 探测期间缓存被 invalidate（装完工具）⇒ 这次结果可能已经过期，别写回去。
      if (gen === _detectGen) _detectCache = { at: Date.now(), value };
      return value;
    } finally {
      if (_detectInFlight === p) _detectInFlight = null;
    }
  })();
  _detectInFlight = p;
  // 只为「没人接的 in-flight」兜底：调用方拿到的仍是会 reject 的 p，但进程不会因为
  // 一次没人 await 的探测而吃到 unhandledRejection。
  p.catch(() => {});
  return p;
}

/**
 * 作废缓存。装完工具要立刻反映到状态接口，所以在飞的探测也一并丢弃 ——
 * 否则新请求会并进一个「安装之前就开始」的探测，拿到已经过期的「未安装」。
 */
function invalidateDetectCache() { _detectCache = null; _detectInFlight = null; _detectGen += 1; }

/**
 * 组装给前端的完整状态：{ supported, installed, path, version, license, source, expectedDownloadBytes }。
 *
 * 返回 Promise：探测走异步链，调用点（路由）必须接住 resolve / reject 两侧 ——
 * 载荷形状与旧同步版本逐字相同（`path` 未装时是 undefined ⇒ 序列化后整个键消失）。
 */
/** 上次安装工具用的下载通道（'direct' / 'auto'），持久化到插件数据目录，供「修复工具」沿用。 */
function lastModePath() { return join(pluginDataDir(), 'workshop-tool-mode.json'); }
function readLastMode() {
  try {
    const o = JSON.parse(readFileSync(lastModePath(), 'utf8'));
    const m = o && o.mode;
    return (m === 'direct' || m === 'auto') ? m : null;
  } catch { return null; }
}
function writeLastMode(mode) {
  if (mode !== 'direct' && mode !== 'auto') return;
  try {
    const dir = pluginDataDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(lastModePath(), JSON.stringify({ mode, at: Date.now() }), { mode: 0o600 });
  } catch { /* 记住偏好是尽力而为，失败不影响安装 */ }
}

async function toolStatus() {
  const supported = platformAsset() !== null;
  const d = await detectCachedAsync();
  return {
    supported,
    installed: Boolean(d.installed),
    path: d.path || undefined,
    version: d.version || null,
    detectSource: d.source || null,
    license: LICENSE,
    source: SOURCE,
    upstreamVersion: DEPOTDL_VERSION,
    expectedDownloadBytes: EXPECTED_DOWNLOAD_BYTES,
    // 上次用的下载通道：供「修复工具」默认沿用（直连/国内加速）。
    lastMode: readLastMode(),
  };
}

export {
  DEPOTDL_VERSION,
  EXPECTED_DOWNLOAD_BYTES,
  LICENSE,
  SOURCE,
  platformAsset,
  downloadUrl,
  GH_PROXY_PREFIXES,
  withPrefix,
  probeUrl,
  resolveDownloadUrl,
  binFileName,
  installDir,
  managedBinPath,
  homeDir,
  whichOnPath,
  whichOnPathAsync,
  probeVersion,
  detectDepotDownloader,
  // ⚠️ `detectDepotDownloaderAsync` **故意不导出**：它的两个调用点都在本文件内
  // （installDepotDownloader 与 detectCachedAsync 那一支），导出后没有任何外部消费者 ——
  // `test/verify-settings-schema-exports.mjs` 的「内部模块的每个具名导出都有消费者」会判红。
  // 异步探测对外的入口是 `detectCachedAsync` / `toolStatus`，不是这个底层函数。
  unzipEntries,
  ASSET_SHA256,
  sha256Hex,
  assertAssetDigest,
  installDepotDownloader,
  detectCached,
  detectCachedAsync,
  invalidateDetectCache,
  toolStatus,
  writeLastMode,
  __detectTestSeam,
};
