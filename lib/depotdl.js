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
 *   · **只支持 DepotDownloader 一个后端**（用户口径）：没有 steamcmd 分支。
 *   · 发现（detect）是**纯探测**、可离线单测（注入 `pathExists` / `which` 夹具）；它在
 *     首次 `/workshop/download-tool` 请求时才惰性执行并 60s 缓存，插件启动不付出探测代价。
 *   · 平台/架构不支持的组合返回 null，前端据此隐藏安装入口（而不是等到点了才报错）。
 *   · 所有网络下载走 Node 全局 fetch；解压用内置 `zlib.inflateRawSync`（不引入新依赖）。
 *   · 一切失败抛带人话的 Error；调用点（路由）转 HTTP。
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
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
 * 3.4.0 官方资产的 sha256（对 7 个 zip 逐个本地算得，2026-11-29）。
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
 * 系统 PATH 上找可执行文件：win 走 `where`，其余走 `which`。
 * 返回首个命中的绝对路径或 null。可用 `runCmd` 注入夹具。
 */
function whichOnPath(name, platform, runCmd) {
  const p = platform || process.platform;
  const exec = typeof runCmd === 'function' ? runCmd : defaultRunCmd;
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

function defaultRunCmd(cmd, args, opts) {
  return spawnSync(cmd, args, { encoding: 'utf8', timeout: 5000, windowsHide: true, ...(opts || {}) });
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
  const platform = o.platform || process.platform;
  const pathExists = typeof o.pathExists === 'function' ? o.pathExists : (p) => { try { return existsSync(p); } catch { return false; } };
  const bin = binFileName(platform);

  // ① env
  const envPath = process.env.DSH_DEPOTDL_PATH && process.env.DSH_DEPOTDL_PATH.trim();
  if (envPath && pathExists(envPath)) {
    return { installed: true, path: envPath, version: null, source: 'env' };
  }
  // ② managed
  const managed = managedBinPath(platform);
  if (pathExists(managed)) {
    return { installed: true, path: managed, version: null, source: 'managed' };
  }
  // ③ PATH
  const onPath = whichOnPath(bin, platform, o.runCmd);
  if (onPath) {
    return { installed: true, path: onPath, version: null, source: 'path' };
  }
  // ④ known dirs
  const known = [];
  if (platform === 'win32') {
    known.push('C:\\DepotDownloader\\' + bin, join(process.env.LOCALAPPDATA || '', 'DepotDownloader', bin));
  } else {
    known.push('/usr/local/bin/' + bin, '/opt/DepotDownloader/' + bin, join(process.env.HOME || '', 'DepotDownloader', bin));
  }
  for (const p of known) {
    if (p && pathExists(p)) return { installed: true, path: p, version: null, source: 'known' };
  }
  return { installed: false, path: null, version: null, source: null };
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
  const resp = await doFetch(url, { headers: { 'User-Agent': 'DSH-WallpaperEngine' } });
  if (!resp || !resp.ok) throw new Error(`下载失败（HTTP ${resp && resp.status}）`);
  const total = Number(resp.headers.get('content-length')) || 0;
  const chunks = [];
  let got = 0;
  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
      if (total > 0) emit(onProgress, 'download', Math.min(100, (got / total) * 100), '正在下载 DepotDownloader…');
    }
  } else {
    const ab = await resp.arrayBuffer();
    chunks.push(Buffer.from(ab));
  }
  const buf = Buffer.concat(chunks);
  if (buf.length < MIN_ZIP_BYTES) {
    throw new Error('下载的包异常偏小（可能是错误页或半截包），请检查网络/代理后重试');
  }
  writeFileSync(dest, buf);
  emit(onProgress, 'download', 100, '下载完成');
  return buf.length;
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
    const existing = detectDepotDownloader({ platform });
    if (existing.installed) {
      return { installed: true, skipped: true, path: existing.path, version: existing.version };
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
  const version = probeVersion(bin);
  if (version === null) {
    try { rmSync(bin, { force: true }); } catch { /* ignore */ }
    throw new Error('DepotDownloader 已下载但无法执行（包不完整或被安全软件拦截）');
  }
  emit(onProgress, 'check', 100, '校验通过');
  return { installed: true, skipped: false, path: bin, version, source: resolved.source };
}

// ── 缓存探测（供路由复用，60s TTL）──────────────────────────────────────────
let _detectCache = null; // { at, value }
function detectCached() {
  if (_detectCache && Date.now() - _detectCache.at < DETECT_TTL_MS) return _detectCache.value;
  const value = detectDepotDownloader();
  _detectCache = { at: Date.now(), value };
  return value;
}
function invalidateDetectCache() { _detectCache = null; }

/**
 * 组装给前端的完整状态：{ supported, installed, path, version, license, source, expectedDownloadBytes }。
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

function toolStatus() {
  const supported = platformAsset() !== null;
  const d = detectCached();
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
  probeVersion,
  detectDepotDownloader,
  unzipEntries,
  ASSET_SHA256,
  sha256Hex,
  assertAssetDigest,
  installDepotDownloader,
  detectCached,
  invalidateDetectCache,
  toolStatus,
  writeLastMode,
};
