/**
 * download-manager.js — 创意工坊壁纸下载任务队列 + Steam 登录交互（宿主半边，Node 重写）。
 *
 * 参考 WallpaperEM `src-tauri/src/download/{mod,backend,depotdl}.rs`，但范围收窄到本项目需要：
 *   · **只有 DepotDownloader 一个后端**（用户口径），无 steamcmd、无依赖链、无 DB。
 *   · 下载产物 = 一个 WE 工程目录（含 `project.json`）。下载完成后把工作目录内容（跳过 DD 元数据
 *     `.DepotDownloader`）拷进壁纸库 `uploads/<itemId>/`，由既有的 `enumerateUploadsP` 自动登记成
 *     `up-dir-<itemId>` 条目（无需改 inventory，见 lib/inventory.js）。
 *
 * 不变量：
 *   · 任务状态机：queued → authenticating → downloading → installing → done | failed。
 *     状态迁移只在 `#run()` 里发生；进度来自 DD stdout 的 ` 99.66% /path` 行。
 *   · **登录隔离**：给子进程设 HOME/XDG/CFFIXED_USER_HOME 指向 `<pluginDataDir>/depotdl-home`，
 *     并把 cwd 也设到那里（DD 的 `account.config` 按相对 CWD 读写）。mac 必须用
 *     `CFFIXED_USER_HOME`（`HOME` 对 CoreFoundation 的路径解析无效）。
 *   · **Steam Guard**：DD 把验证码提示写在 stderr（无换行）；把「需要输入」暴露成任务的
 *     `guard` 字段，前端弹框回填，宿主把码写回子进程 stdin。
 *   · **凭据**存独立受限文件 `<pluginDataDir>/workshop-credentials.json`（0600），不进 config.json，
 *     避开 settings sanitize / 导出 / 诊断泄露。密码从不明文回传给前端（只回用户名）。
 *   · 卸载时 `dispose()` kill 全部在跑的子进程并清临时目录。
 *
 * 依赖可注入（spawnImpl / fs / fetch），便于离线单测。
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, lstatSync, realpathSync, writeFileSync, chmodSync, copyFileSync, renameSync, appendFileSync, statSync, openSync, closeSync, readSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, isAbsolute, resolve } from 'node:path';
import { pluginDataDir } from './kernel/data-dir.js';
import { homeDir } from './depotdl.js';

const APP_ID = '431960';
/** DD 成功行：`Total downloaded: 1234 bytes (5678 bytes uncompressed) from 1 depots`。 */
const SUCCESS_RE = /(?:^|\n)\s*Total downloaded:\s*\d+ bytes/im;
/** 逐文件进度行：` 99.66% /path/to/file`（宽度 6 的百分比 + 路径）。 */
const PROGRESS_RE = /^\s*(\d+(?:\.\d+)?)%\s+\S/m;
/** 验证码提示（四条都是「请用户输入码」句式，不带换行）。 */
const CODE_RE = /enter (your |the )?(2.?factor( auth)?|authentication|auth)\s*code/i;
/** 邮箱码提示。 */
const EMAIL_RE = /enter the auth code sent to the email at/i;
/** 手机确认：`STEAM GUARD! Use the Steam Mobile App to confirm your sign in...`。 */
const MOBILE_RE = /(use the steam mobile app to confirm|confirm the login in the steam mobile app)/i;
/** 密码提示（登录态失效且没带密码时才出现）。 */
const PASSWORD_RE = /enter account password for/i;
/** 验证码输错。 */
const BAD_CODE_RE = /previous .{0,30}code .{0,20}is incorrect/i;
/** 看门狗：多久没有输出算卡死（ms）。DD 输出频繁，真正静默只会是 CDN 卡死。 */
const IDLE_TIMEOUT_MS = 120 * 1000;
/** 等用户填 Steam Guard 的上限：这段等待不该按「CDN 卡死」判死（ms）。 */
const GUARD_WAIT_MS = 5 * 60 * 1000;

function credentialsPath() { return join(pluginDataDir(), 'workshop-credentials.json'); }
function workRoot() { return join(pluginDataDir(), 'workshop-work'); }

// ── 凭据存储（独立受限文件）──────────────────────────────────────────────────

function readCredentials() {
  try {
    const raw = readFileSync(credentialsPath(), 'utf8');
    const o = JSON.parse(raw);
    // 旧 bug 写入的占位名（"steam-user"，finishQrSuccess 旧兜底，2026-12-01 起不再写）：
    // 只有在 DD 隔离存储里**真有 token 文件**时才当「token-only 凭据」迁移（username 清空，
    // 下载免密靠 account.config，不需要名字）——否则 DD 会拿占位名反复登录，像「登录态失效」。
    if (o && o.username === 'steam-user') {
      let tokenBacked = false;
      try { tokenBacked = tokenStorePresent(homeDir()); } catch { /* ignore */ }
      if (!tokenBacked) return null;
    }
    if (o && typeof o.username === 'string') {
      const legacy = typeof o.password === 'string' ? o.password : '';
      const dec = o.passwordEnc ? unprotectSecret(o.passwordEnc, o.username) : '';
      const policy = passwordPolicy();
      const memPw = policy !== 'auto' && _sessionPassword.username === o.username ? _sessionPassword.password : '';
      const cred = {
        // 占位名清空：token-only 凭据的 username 留空（buildArgs 见空名就不传 -username，
        // DD 直接用 account.config 免密；前端显示「已扫码登录」而非一个不存在的账号）。
        username: o.username === 'steam-user' ? '' : o.username,
        password: dec || legacy || memPw,
        // 密文/明文任一存在 ⇒ 本机确实存了密码（供 UI 提示用）。
        passwordSaved: Boolean(o.passwordEnc || legacy),
        // token 标记：新字段 `token`；兼容旧的 `hasToken`。
        token: Boolean(o.token || o.hasToken),
        verifiedAt: typeof o.verifiedAt === 'number' ? o.verifiedAt : 0,
        lastAuthError: typeof o.lastAuthError === 'string' ? o.lastAuthError : '',
      };
      // 旧文件是明文：读到后立刻原地加密重写（迁移），不留明文副本。
      if (legacy && !o.passwordEnc) {
        try { persistCredentials({ ...cred }); } catch { /* 迁移失败不影响本次使用 */ }
      }
      return cred;
    }
  } catch { /* none */ }
  return null;
}

/**
 * 当前进程用户的 **SID 字符串**（`whoami /user`，进程令牌谁跑宿主就是谁）。
 * icacls 的授权主体必须用它，不能用用户名字符串：本机实测（2026-12-01）icacls 把
 * 用户名解析成了「机器域前缀无 RID 尾段」的坏 SID（icacls 显示 `CHENSY\:` 空账号），
 * 写出的 ACE 谁都匹配不上，宿主反而对自家凭据文件失去访问权 → 下次保存必崩。
 * SID 从进程令牌直取，解析歧义从根上消掉。失败返回 null（调用方跳过收紧并 warn）。
 */
let _sidCache = null;
function currentSid() {
  if (_sidCache !== null) return _sidCache;
  if (process.platform !== 'win32') return null;
  try {
    // 绝对路径：PATH 上可能有同名 Unix 工具（Git Bash 的 msys whoami 不认 /user）。
    // 用 Node 的 spawn（不经过 shell/msys 参数转换），参数安全。
    const exe = process.env.SystemRoot
      ? join(process.env.SystemRoot, 'System32', 'whoami.exe')
      : 'whoami';
    const out = execFileSync(exe, ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, encoding: 'utf8' });
    const m = /S-1-\d+(?:-\d+)+/.exec(out);
    if (m) _sidCache = m[0];
  } catch { /* whoami 不可用则不收紧 */ }
  return _sidCache;
}

/**
 * 目标是不是**重定向对象**（符号链接 / 目录联接）：icacls 与 chmod 默认作用于**链接目标**，
 * 不拦就会把收紧打到用户自己搬过去的那个目录上（共享盘 / OneDrive / 另一个程序的数据目录）——
 * 症状与 #437 同型，只是被收紧的目录换成了用户指定的。lstat 不跟随链接。
 */
function isReparseTarget(p) {
  try {
    if (lstatSync(p).isSymbolicLink()) return true;
    // Windows 的 junction 在部分 Node/文件系统组合下 lstat **不**报 symlink（实测 Node 22.23 + 本机
    // 卷：isSymbolicLink()=false、isDirectory()=true）⇒ 只看 lstat 会让 #437 的「链接不做收紧」
    // 静默失效。补一条与链接等价的判据：真实路径 ≠ 解析路径（链接 / junction / 链接祖先都命中）。
    if (process.platform !== 'win32') return false;
    return realpathSync.native(p) !== resolve(p);
  } catch { return false; } // 不存在 ⇒ 交给调用方建立
}

/** 是不是**普通文件**（且不是链接）。文件级 icacls 只允许落在这上面。 */
function isRegularFile(p) {
  try { const st = lstatSync(p); return st.isFile() && !st.isSymbolicLink(); } catch { return false; }
}

/**
 * Windows 上 0600 无效（POSIX 模式位不映射到 ACL）：用 icacls 去掉继承、只授权当前用户。
 * 授权主体用 `*<SID>`（显式 SID，见 currentSid）；写完**自检**宿主自己还能不能读写，
 * 失败即 /reset 回退到继承 ACL —— 收紧失败是小事，宿主失去访问权是大事。
 */
function hardenCredentialFile(file, logFn) {
  if (process.platform !== 'win32') return;
  // #437 加固③：文件级收紧只对**普通文件**做。若路径实际是目录（配置误写 / 未来重构），
  // 不带 (OI)(CI) 的 `/inheritance:r` 就是那次事故的配方 —— 当场拒绝，绝不「照做」。
  if (!isRegularFile(file)) {
    if (typeof logFn === 'function') logFn('跳过凭据文件收紧（不是普通文件）：' + file, 'warn');
    return;
  }
  const sid = currentSid();
  if (!sid) { if (typeof logFn === 'function') logFn('跳过凭据文件收紧（拿不到当前用户 SID）', 'warn'); return; }
  try {
    execFileSync('icacls', [file, '/inheritance:r', '/grant:r', '*' + sid + ':F'], { stdio: 'ignore', windowsHide: true });
  } catch (e) {
    if (typeof logFn === 'function') logFn('icacls credentials failed: ' + (e && e.message), 'warn');
  }
  try {
    const fd = openSync(file, 'r+');
    closeSync(fd);
  } catch (e) {
    // 自检失败 = ACL 没写对（宿主自己都进不去）：回退继承 ACL 并留痕，别把文件锁死。
    try {
      execFileSync('icacls', [file, '/reset'], { stdio: 'ignore', windowsHide: true });
      if (typeof logFn === 'function') logFn('凭据文件收紧后自检失败，已回退继承 ACL：' + (e && e.message), 'warn');
    } catch (e2) {
      if (typeof logFn === 'function') logFn('凭据文件自检失败且回退失败：' + (e2 && e2.message), 'warn');
    }
  }
}

/**
 * 密码不能明文落盘：Windows 用 DPAPI（当前用户作用域）加密后再写文件。
 * 加密不可用（非 Windows / 无 PowerShell）时**直接丢弃密码**（fail-closed），
 * 只保留用户名与 token 标记，绝不退回明文。
 */
const DPAPI_PS = {
  protect: "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:DSH_SECRET); $p=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)",
  unprotect: "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:DSH_SECRET); $p=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)",
};

const KEYCHAIN_SERVICE = 'dsh-wallpaper-engine/steam';

/**
 * 密码保存策略（跨平台统一，三态）：
 *   auto        —— 默认：能用系统能力（DPAPI / Keychain / Secret Service）就保存密文；
 *   never       —— 永不保存，每次下载都要求输入；
 *   memory-only —— 不落盘，但本次进程内记住，直到宿主重启。
 * 环境变量 DSH_WE_PASSWORD_POLICY 可覆盖（排障/企业策略用）。
 */
const PASSWORD_POLICY = String(process.env.DSH_WE_PASSWORD_POLICY || 'auto').trim().toLowerCase();
function passwordPolicy() {
  return PASSWORD_POLICY === 'never' || PASSWORD_POLICY === 'memory-only' ? PASSWORD_POLICY : 'auto';
}
/** memory-only 策略下的会话内密码缓存（进程重启即丢）。 */
let _sessionPassword = { username: '', password: '' };

/** `security` 的子命令名（单独一处：守卫按字面量钉住「macOS 接的是 Keychain」）。 */
const KEYCHAIN_ADD_CMD = 'add-generic-password';

/** Keychain 批处理语法的参数转义（`security -i` 按 shell 式引号解析）。 */
function keychainQuote(s) {
  return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/**
 * macOS：系统 Keychain（security CLI）。返回 true 表示写入成功。
 *
 * 密码经 **stdin** 交给 `security -i`（批处理模式）。此前的写法把明文放在 `-w` 参数里，
 * 命令执行的那一瞬间本机任何进程都能在 `ps` / 活动监视器里读到（同文件 Linux 的
 * secret-tool 早就用 stdin 传密，两平台口径此前不一致）。
 */
function keychainSave(username, plain) {
  if (!username) return false;
  try {
    const script = KEYCHAIN_ADD_CMD + ' -U -a ' + keychainQuote(username)
      + ' -s ' + keychainQuote(KEYCHAIN_SERVICE)
      + ' -w ' + keychainQuote(plain) + '\n';
    execFileSync('security', ['-i'], { input: script, stdio: ['pipe', 'ignore', 'ignore'], timeout: 15000 });
    return true;
  } catch { return false; }
}

function keychainLoad(username) {
  if (!username) return '';
  try {
    const out = execFileSync('security', ['find-generic-password', '-a', username, '-s', KEYCHAIN_SERVICE, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return String(out || '').replace(/\r?\n$/, '');
  } catch { return ''; }
}

function keychainDelete(username) {
  if (!username) return;
  try { execFileSync('security', ['delete-generic-password', '-a', username, '-s', KEYCHAIN_SERVICE], { stdio: 'ignore' }); } catch { /* 不存在就忽略 */ }
}

/** Linux：Secret Service（secret-tool，libsecret）。密码从 stdin 进，不进 argv。 */
function keyringSave(username, plain) {
  if (!username) return false;
  try {
    execFileSync('secret-tool', ['store', '--label', KEYCHAIN_SERVICE, 'service', KEYCHAIN_SERVICE, 'account', username], { input: plain, stdio: ['pipe', 'ignore', 'ignore'] });
    return true;
  } catch { return false; }
}

function keyringLoad(username) {
  if (!username) return '';
  try {
    const out = execFileSync('secret-tool', ['lookup', 'service', KEYCHAIN_SERVICE, 'account', username], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return String(out || '').replace(/\r?\n$/, '');
  } catch { return ''; }
}

function keyringDelete(username) {
  if (!username) return;
  try { execFileSync('secret-tool', ['clear', 'service', KEYCHAIN_SERVICE, 'account', username], { stdio: 'ignore' }); } catch { /* 忽略 */ }
}

function dpapiSecret(mode, b64) {
  if (process.platform !== 'win32') return null;
  try {
    const script = Buffer.from(DPAPI_PS[mode], 'utf16le').toString('base64');
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', script], {
      env: { ...process.env, DSH_SECRET: b64 }, windowsHide: true, timeout: 15000, encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'], // PowerShell 的进度 CLIXML 走 stderr，丢掉
    }).trim();
    return out || null;
  } catch { return null; }
}

/** 明文密码 → 加密记录；三平台各自用系统能力，都不可用则 null（fail-closed）。 */
function protectSecret(plain, username) {
  if (!plain) return null;
  if (process.platform === 'win32') {
    const data = dpapiSecret('protect', Buffer.from(String(plain), 'utf8').toString('base64'));
    return data ? { enc: 'dpapi', data } : null;
  }
  if (process.platform === 'darwin') {
    return keychainSave(username, plain) ? { enc: 'keychain', account: username } : null;
  }
  if (process.platform === 'linux') {
    return keyringSave(username, plain) ? { enc: 'keyring', account: username } : null;
  }
  return null;
}

/** 加密记录 → 明文；解不开返回 ''。 */
function unprotectSecret(rec, username) {
  if (!rec) return '';
  if (rec.enc === 'dpapi') {
    if (process.platform !== 'win32' || !rec.data) return '';
    const b64 = dpapiSecret('unprotect', String(rec.data));
    if (!b64) return '';
    try { return Buffer.from(b64, 'base64').toString('utf8'); } catch { return ''; }
  }
  if (rec.enc === 'keychain') return keychainLoad(rec.account || username);
  if (rec.enc === 'keyring') return keyringLoad(rec.account || username);
  return '';
}

/** 清除本机保存的密码（凭据文件删除时同步清 keychain/keyring 条目）。 */
function forgetSecret(passwordEnc, username) {
  const enc = passwordEnc && passwordEnc.enc;
  if (enc === 'keychain') keychainDelete(passwordEnc.account || username);
  else if (enc === 'keyring') keyringDelete(passwordEnc.account || username);
}

/** 专用私有目录的权限收紧：非 Windows 用 0700；Windows 用 icacls 去掉继承、只授当前用户
 *  （授权带 `(OI)(CI)`，子项可继承）。
 *  为什么重要：Linux/macOS 上 DD 的 token（account.config）就落在 depotdl-home 里，
 *  只保护凭据文件而放着目录 0755，等于没保护。
 *  ⚠️ 只用于**专用私有目录**。对共享根（插件数据目录）用它会清掉子目录的继承权限。 */
function lockDownDir(dir, logFn) {
  // #437 加固①：链接 / junction 一律不收紧 —— icacls 与 chmod 都默认作用于目标。
  if (isReparseTarget(dir)) {
    if (typeof logFn === 'function') logFn('跳过数据目录收紧（是链接 / junction）：' + dir, 'warn');
    return;
  }
  try { mkdirSync(dir, { recursive: true }); } catch { /* 已存在 */ }
  // #437 加固②：建完必须是**目录**。同名文件 / 指向文件的路径会让下面的 icacls 落到错对象上。
  try {
    if (!statSync(dir).isDirectory()) {
      if (typeof logFn === 'function') logFn('跳过数据目录收紧（不是目录）：' + dir, 'warn');
      return;
    }
  } catch (e) {
    if (typeof logFn === 'function') logFn('跳过数据目录收紧（无法读取路径）：' + dir + ' — ' + (e && e.message), 'warn');
    return;
  }
  if (process.platform !== 'win32') {
    try { chmodSync(dir, 0o700); } catch (e) {
      if (typeof logFn === 'function') logFn('chmod data dir failed: ' + (e && e.message), 'warn');
    }
    return;
  }
  const sid = currentSid();
  if (!sid) { if (typeof logFn === 'function') logFn('跳过数据目录收紧（拿不到当前用户 SID）', 'warn'); return; }
  try {
    // `(OI)(CI)` 必须带上：否则只有目录本身被授权，**之后**在它里面新建的文件/子目录
    // 没有可继承的 ACE，会变成「谁都读不了」。本函数只用于**专用私有目录**
    // （如 depotdl-home），绝不用于插件数据目录这种共享根。
    // 授权主体用 `*<SID>`（显式 SID，见 currentSid）——用户名字符串在本机 icacls 里有解析歧义。
    execFileSync('icacls', [dir, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'], { stdio: 'ignore', windowsHide: true });
  } catch (e) {
    if (typeof logFn === 'function') logFn('icacls data dir failed: ' + (e && e.message), 'warn');
  }
  // 自检：真实的数据访问（建/删一个探针文件），失败即 /reset 回退——DD 的 cwd 进不去时
  // 扫码会话连子进程都起不来（2026-12-01 实锤）。
  try {
    const probe = join(dir, '.perm-probe-' + process.pid + '-' + Date.now());
    try { writeFileSync(probe, 'x'); } finally { try { rmSync(probe, { force: true }); } catch { /* ignore */ } }
  } catch (e) {
    try {
      execFileSync('icacls', [dir, '/reset'], { stdio: 'ignore', windowsHide: true });
      if (typeof logFn === 'function') logFn('数据目录收紧后自检失败，已回退继承 ACL：' + (e && e.message), 'warn');
    } catch (e2) {
      if (typeof logFn === 'function') logFn('数据目录自检失败且回退失败：' + (e2 && e2.message), 'warn');
    }
  }
}

// 判据专用出口：ACL 收紧的两个入口不对外（lib/index.js 不转出），但 verify-workshop 要在
// 真机上验「链接目标不被改 / 非普通文件被拒绝」，只能从这里进 —— 没有真机行为用例的加固
// 等于只改了注释。
const __aclTestSeam = Object.freeze({ lockDownDir, hardenCredentialFile });

function persistCredentials(obj, logFn) {
  // ⚠️ 这里**绝不能**调 `lockDownDir(pluginDataDir())`：它会对整个插件数据目录执行
  // `icacls <dir> /inheritance:r /grant:r <user>:F`，把根目录改成「只有当前用户」，
  // 并让 uploads / depotdownloader / cache … 这些子目录**丢掉全部继承来的权限**
  // → 宿主随后自己都读不了它们（壁纸库存清空、下载工具显示未安装、上传写不进去）。
  // 凭据文件单独保护：落盘后由 `hardenCredentialFile()` 对**文件**做继承:r + 仅当前用户。
  // 目录可能还不存在（全新安装、第一次就保存凭据）——只确保它存在，不做任何权限收紧。
  try { mkdirSync(pluginDataDir(), { recursive: true }); } catch { /* 写文件时再报 */ }
  // 落盘前把密码换成 DPAPI 密文；加密不了就丢掉密码（绝不写明文）。
  const rec = { ...obj };
  const plain = typeof rec.password === 'string' ? rec.password : '';
  if (plain) _sessionPassword = { username: String(rec.username || ''), password: plain };
  if (passwordPolicy() !== 'auto') {
    // 策略明确不落盘：只留在内存（memory-only）或干脆不留（never）。
    rec.password = '';
    delete rec.passwordEnc;
    if (passwordPolicy() === 'never') _sessionPassword = { username: '', password: '' };
  } else if (plain) {
    const enc = protectSecret(rec.password, rec.username);
    if (enc) {
      rec.passwordEnc = enc;
      rec.password = '';
      delete rec.passwordDropped;
    } else {
      rec.password = '';
      rec.passwordDropped = true;
      if (typeof logFn === 'function') logFn('密码无法用 DPAPI 加密，已丢弃（下次需重新输入）', 'warn');
    }
  }
  const body = JSON.stringify(rec);
  // 原子写：先写 0600 临时文件再 rename 覆盖 —— 避免「已存在文件沿用旧 mode」的窗口
  // （Node 的 writeFileSync mode 只在新建时生效）。
  const tmp = credentialsPath() + '.' + process.pid + '.tmp';
  try {
    writeFileSync(tmp, body, { mode: 0o600 });
    try { chmodSync(tmp, 0o600); } catch (e) { if (typeof logFn === 'function') logFn('chmod credential tmp failed: ' + (e && e.message), 'warn'); }
    try {
      renameSync(tmp, credentialsPath());
    } catch (e) {
      // 自愈（2026-12-01 实锤）：目标文件的 ACL 被 icacls 写坏（坏 ACE 谁都匹配不上）时，
      // 覆盖它必 EPERM。给目标追加当前用户 F 再重试一次；仍是 EPERM（如被杀毒短暂占用）
      // 才往外抛。追加用 *SID，不碰继承——其他用户依旧进不来。
      // 自愈路径同样只认普通文件：对目录 / 链接执行 /grant:r 会把 ACL 落到错对象上。
      if (e && e.code === 'EPERM' && isRegularFile(credentialsPath()) && currentSid()) {
        try {
          execFileSync('icacls', [credentialsPath(), '/grant:r', '*' + currentSid() + ':F'], { stdio: 'ignore', windowsHide: true });
          renameSync(tmp, credentialsPath());
          hardenCredentialFile(credentialsPath(), logFn);
          return;
        } catch (e2) {
          try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
          throw e2;
        }
      }
      throw e;
    }
    hardenCredentialFile(credentialsPath(), logFn);
  } catch (e) {
    try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
    throw e;
  }
}

/** 保存账号（用户名 + 密码）。保存 ≠ 登录成功：verifiedAt 清零，等真实登录/下载结果回填。
 *  第 4 参保留旧调用签名（hasToken=true 时视为扫码凭据写 token=true）。 */
function writeCredentials(username, password, logFn, hasToken) {
  persistCredentials({
    username: String(username || ''),
    password: String(password || ''),
    token: Boolean(hasToken),
    verifiedAt: 0,
    lastAuthError: '',
  }, logFn);
}

/** 扫码登录成功后保存「只带 token」的凭据（DD 会把 refresh token 存在自己的隔离存储里）。
 *  token 已经过真实扫码验证 ⇒ verifiedAt 直接置为现在。 */
function writeTokenCredentials(username, logFn) {
  persistCredentials({
    username: String(username || ''),
    password: '',
    token: true,
    verifiedAt: Date.now(),
    lastAuthError: '',
  }, logFn);
}

/**
 * 记录真实登录结果（DD 输出 / 下载成功）：只改展示用的「已验证」标记，不影响任务状态机。
 * ok=false 时保留上一次成功时间，同时把错误留给 UI 显示。
 */
function markAuthResult(ok, message) {
  const c = readCredentials();
  if (!c) return;
  try {
    persistCredentials({
      username: c.username,
      password: c.password,
      token: c.token === true,
      verifiedAt: ok ? Date.now() : (c.verifiedAt || 0),
      lastAuthError: ok ? '' : String(message || ''),
    });
  } catch { /* 展示用状态，写不进不影响下载 */ }
}

function clearCredentials() {
  _sessionPassword = { username: '', password: '' };
  // 文件里若引用了 keychain/keyring 条目，一并清掉，别留孤儿凭据。
  try {
    const raw = JSON.parse(readFileSync(credentialsPath(), 'utf8'));
    if (raw) forgetSecret(raw.passwordEnc, raw.username);
  } catch { /* 没有文件/坏 JSON 就跳过 */ }
  try { rmSync(credentialsPath(), { force: true }); } catch { /* ignore */ }
}

/**
 * `home` 下是否真有 DD 写下的登录令牌（SteamKit2 的 `account.config` 叶子文件）。
 * DD 的令牌落在 .NET IsolatedStorage，mac 真实层级可达 7 层：
 *   `home/Library/Application Support/IsolatedStorage/<混淆>/<混淆>/Url.<hash>/AssemFiles/account.config`
 * 上限给 12 层（覆盖各平台布局差异 + 递归兜底）。用来「体检」我们在凭据里记的
 * hasToken 乐观标记：令牌其实不在（用户清过目录 / 从没在这个位置登录）就回退带密码。
 */
// tokenStorePresent 结果按 home 短缓存：/credentials 每次轮询都会调它，而 DD 一旦登录
// 会在 home 下摊开成千上万个 .NET IsolatedStorage 文件。每次同步全树 readdir 会卡住
// 整个宿主事件循环（GUI 卡顿）。这里加「访问条目上限」+「按 home 缓存 3s」，把代价压到
// 可忽略：真登录/登出会在这几秒内反映出来，轮询也不会重复走全树。
let _tokenPresenceCache = null; // { home, at, value }
const TOKEN_PRESENCE_TTL_MS = 3000;
const TOKEN_WALK_MAX_ENTRIES = 20000;

/**
 * 令牌真实落点：我们传给 DD 的 HOME 只是「尽量隔离」，.NET IsolatedStorage 在
 * Windows 上仍写到 %LOCALAPPDATA%\IsolatedStorage（不受 HOME 影响）。只看 home
 * 会永远判「没有 token」——扫码/密码登录都成功了我们也不知道。
 */
function tokenRoots(home) {
  const roots = [home];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const iso = join(process.env.LOCALAPPDATA, 'IsolatedStorage');
    try { if (existsSync(iso)) roots.push(iso); } catch { /* ignore */ }
  }
  return roots;
}

function tokenStorePresent(home) {
  const now = Date.now();
  if (_tokenPresenceCache && _tokenPresenceCache.home === home
      && now - _tokenPresenceCache.at < TOKEN_PRESENCE_TTL_MS) {
    return _tokenPresenceCache.value;
  }
  const value = tokenRoots(home).some((root) => _tokenWalk(root));
  _tokenPresenceCache = { home, at: now, value };
  return value;
}
function _tokenWalk(home) {
  const stack = [{ dir: home, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const { dir, depth } = stack.pop();
    if (depth > 12) continue;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (++visited > TOKEN_WALK_MAX_ENTRIES) return false;
      const full = join(dir, e.name);
      if (e.isDirectory()) stack.push({ dir: full, depth: depth + 1 });
      else if (e.name === 'account.config') return true;
    }
  }
  return false;
}

/** 在 `home` 下找到 `account.config` 的完整路径（找不到返回 null）。 */
function findAccountConfig(home) {
  // 多个候选目录时取**最新修改**的 account.config（刚登录的那份）。
  let best = null, bestAt = -1;
  for (const root of tokenRoots(home)) {
    const hit = _findAccountConfigIn(root);
    if (!hit) continue;
    let at = 0;
    try { at = statSync(hit).mtimeMs; } catch { /* ignore */ }
    if (at > bestAt) { best = hit; bestAt = at; }
  }
  return best;
}

function _findAccountConfigIn(home) {
  const stack = [{ dir: home, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const { dir, depth } = stack.pop();
    if (depth > 12) continue;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (++visited > TOKEN_WALK_MAX_ENTRIES) return null;
      const full = join(dir, e.name);
      if (e.isDirectory()) stack.push({ dir: full, depth: depth + 1 });
      else if (e.name === 'account.config') return full;
    }
  }
  return null;
}

/**
 * 从 DD 扫码会话的输出里抓真实账号名：DD 登录成功会打
 * `Success! … -username <name>`（console 兜底路径实测过这个文案）。
 * SteamKit 新版把 account.config 加密了（2026-12-01 实锤整文件密文），
 * 配置文件解析不出名字 ⇒ 这里是扫码路径**唯一**的名字来源。
 * 输入是累积输出（_qr.buf），成功行与 -username 可能跨行/跨 chunk，全文宽松匹配。
 */
function usernameFromQrBuffer(buf) {
  const s = String(buf || '');
  const lines = s.split(/\r?\n/);
  // ① 成功行内直接带 -username（DD 常规文案：`Success! … -username <name>`）
  for (const ln of lines) {
    if (!/Success/i.test(ln)) continue;
    const m = /-username\s+([^\s"]+)/i.exec(ln);
    if (m) return m[1];
  }
  // ② 成功行之后紧跟的一两行以 -username 开头（个别版本的分行输出）
  for (let i = 0; i < lines.length; i++) {
    if (!/Success/i.test(lines[i])) continue;
    for (let j = i + 1; j <= i + 2 && j < lines.length; j++) {
      const m = /^\s*-username\s+([^\s"]+)/i.exec(lines[j]);
      if (m) return m[1];
    }
  }
  return '';
}

/**
 * 从 SteamKit2 的 `account.config`（Configuration 序列化：int32 count + 若干
 * 「7-bit 长度前缀 UTF8 字符串」键值对）里读账号名（键 `AccountName`）。
 * 绿色兜底：解析失败/结构不认识时，退回在字节里找 `AccountName` 后紧随的可打印串。
 * 纯读、失败返回 ''，绝不抛。
 */
function readAccountNameFromConfig(buf) {
  try {
    // BinaryWriter 的 string = 7-bit encoded int 长度 + UTF8 字节。
    const readStr = (off) => {
      let len = 0, shift = 0, p = off;
      for (let i = 0; i < 5; i++) {
        const b = buf[p++];
        if (b === undefined) return null;
        len |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) break;
        shift += 7;
      }
      if (len < 0 || p + len > buf.length) return null;
      const str = buf.toString('utf8', p, p + len);
      return { str, next: p + len };
    };
    let p = 0;
    // 先读 int32 count（小端）。
    if (buf.length < 4) return '';
    const count = buf.readInt32LE(0);
    p = 4;
    if (count > 0 && count < 10000) {
      for (let i = 0; i < count; i++) {
        const k = readStr(p); if (!k) break; p = k.next;
        const v = readStr(p); if (!v) break; p = v.next;
        if (k.str === 'AccountName') return v.str;
      }
    }
  } catch { /* fall through to scan */ }
  // 兜底：结构化解析失败时，**只**接受「AccountName 后面紧跟 7-bit 长度前缀字符串」的严格形态，
  // 不做无锚点字节扫描 —— 那种扫描会把相邻序列化字段的碎片（如 "ccount"）当账号名返回，
  // 进而被 H1 写成错误账号。严格匹配不到就返回 ''（上层据此不写 hasToken）。
  try {
    const idx = buf.indexOf('AccountName');
    if (idx >= 0) {
      // AccountName 后一字节就是值的 7-bit 长度前缀。长度需落在 1..64 的合理范围内。
      let p = idx + 'AccountName'.length;
      let len = 0, shift = 0, ok = false;
      for (let i = 0; i < 5; i++) {
        const b = buf[p++];
        if (b === undefined) return '';
        len |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) { ok = true; break; }
        shift += 7;
      }
      if (ok && len >= 1 && len <= 64 && p + len <= buf.length) {
        const str = buf.toString('utf8', p, p + len);
        if (/^[A-Za-z0-9_.:\/-]+$/.test(str)) return str;
      }
    }
  } catch { /* ignore */ }
  return '';
}

/** 给前端的凭据状态：configured（有凭据）+ username + hasToken（真实体检）；**永不回传密码**。 */
function credentialsStatus() {
  const c = readCredentials();
  // 真实以 token 文件为准（体检隔离存储里有没有 account.config）。
  let tokenFilePresent = false;
  try { tokenFilePresent = tokenStorePresent(homeDir()); } catch { /* ignore */ }
  // verified：只有真实登录成功/下载成功才置位（verifiedAt）；或用 token 文件实锤。
  const verified = Boolean(c && (c.verifiedAt || tokenFilePresent));
  return {
    configured: Boolean(c),
    username: c ? c.username : '',
    // verified ≠ configured：保存账号后暂时显示「未验证」，真实登录后翻「已验证」。
    verified,
    // 保留 hasToken 兼容旧前端：等同于「有可复用 token」。
    hasToken: Boolean(c && c.token) || tokenFilePresent,
    token: Boolean(c && c.token) || tokenFilePresent,
    // DD 隔离存储里**真有**可复用的 token 文件（account.config）—— 与上一行的“声明”区分：
    // 这个才是「下载会不会再要密码」的事实依据（扫码登录不存密码，但 token 在 ⇒ 免密）。
    tokenFile: tokenFilePresent,
    verifiedAt: c && c.verifiedAt ? Number(c.verifiedAt) : 0,
    lastError: c && c.lastAuthError ? String(c.lastAuthError) : '',
    // 本机是否真的存了密码（DPAPI 密文或旧明文）；false ⇒ 下载时会再次要求输入。
    passwordSaved: Boolean(c && c.passwordSaved),
    passwordPolicy: passwordPolicy(),
  };
}

// ── 递归拷贝（保留目录结构）──────────────────────────────────────────────────

function copyRecursive(src, dest) {
  // lstatSync 不跟随符号链接：下载产物来自工坊（作者可控其目录结构），符号链接可能指向
  // 宿主任意可读路径 ⇒ 一律跳过，避免把宿主文件拷进 uploads。
  const st = lstatSync(src);
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    mkdirSync(dest, { recursive: true });
    for (const name of readdirSync(src)) {
      copyRecursive(join(src, name), join(dest, name));
    }
  } else if (st.isFile()) {
    mkdirSync(join(dest, '..'), { recursive: true });
    copyFileSync(src, dest);
  }
}

/** DD 根级元数据目录（不是壁纸内容）。 */
function isDdMetadata(name) {
  return name === '.DepotDownloader' || name === 'steamapps' || name === 'depotdownloader' || name === 'DepotDownloader.log';
}

/**
 * 工坊包内**禁止出现**的原生可执行 / 系统脚本扩展名。
 *
 * 2026-12-02 的伪装 Scene 壁纸事件（WE 2.8.49）里，攻击者不再声明 `"type": "application"`，
 * 而是声明 `"type": "scene"` 再在包里塞 `app_wallpaper.exe` / `payload_seed.bin`。
 * 我们的渲染路径从不执行包内文件，但把 `.exe` 原样拷进用户壁纸库、还能通过
 * `/scene-files/<token>/<name>` 下载，等于替攻击者完成「投递」。
 * `.js` 不在此列：网页壁纸合法携带前端脚本（类型相关性在 inspect 里单独判）。
 */
const BLOCKED_PAYLOAD_EXTS = new Set([
  'exe', 'dll', 'scr', 'msi', 'msp', 'com', 'pif', 'bat', 'cmd',
  'ps1', 'psm1', 'psm2', 'vbs', 'vbe', 'wsf', 'wsh', 'hta', 'lnk', 'reg',
  'cpl', 'msc', 'jar', 'app', 'dmg', 'command', 'sh', 'bash', 'zsh',
  'so', 'dylib', 'sys', 'drv', 'ocx', 'gadget', 'jse', 'vb',
]);

/** 是否是 Windows PE 可执行体（`MZ` 头 + `PE\0\0` 签名）。用来拦「改后缀伪装成 .bin」。 */
function isPortableExecutable(full, size) {
  if (!(size >= 64)) return false;
  let fd;
  try {
    fd = openSync(full, 'r');
    const hdr = Buffer.alloc(64);
    if (readSync(fd, hdr, 0, 64, 0) < 64) return false;
    if (hdr[0] !== 0x4d || hdr[1] !== 0x5a) return false;
    const peOff = hdr.readUInt32LE(0x3c);
    if (peOff < 0x40 || peOff + 4 > size) return false;
    const sig = Buffer.alloc(4);
    if (readSync(fd, sig, 0, 4, peOff) !== 4) return false;
    return sig[0] === 0x50 && sig[1] === 0x45 && sig[2] === 0x00 && sig[3] === 0x00;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* ignore */ } }
  }
}

/**
 * 落盘前的**整包安检**（Pre-install Quarantine）。
 *
 * 在把 workdir 拷进 `uploads/<itemId>/` **之前**跑：发现任一原生可执行 / 系统脚本 /
 * 伪装 PE，或 `project.json` 声明了不受支持的类型 ⇒ 整包拒绝（调用点据此 fail 任务，
 * 临时目录随后被清掉），用户磁盘上不留任何残留。
 *
 * 为什么不是「只拦 .exe」：威胁模型里最省事的一步是改名（`.bin` / `.dat`），所以
 * 扩展名黑名单之外必须补一次 PE 头嗅探；反过来，白名单又挡不住「合法扩展名 + 恶意脚本」，
 * 两层一起用才闭合。
 *
 * @param {string} workdir DepotDownloader 的下载产物目录
 * @throws {Error} 命中任一拦截条件（消息直接给前端看）
 */
export function inspectWorkdirBeforeInstall(workdir) {
  const pjPath = join(workdir, 'project.json');
  if (!existsSync(pjPath)) throw new Error('下载内容不是 Wallpaper Engine 工程（缺少 project.json）');
  let pj;
  try { pj = JSON.parse(readFileSync(pjPath, 'utf8')); } catch { throw new Error('下载内容中的 project.json 损坏或格式非法'); }
  const kind = String((pj && pj.type) || '').trim().toLowerCase();
  if (kind === 'application') {
    throw new Error('安全拦截：已拒绝 Application 类型壁纸（该类型可拉起本地程序，WE 2.8.49 已下架）');
  }
  if (kind && !['scene', 'web', 'video', 'image', 'preset'].includes(kind)) {
    throw new Error(`安全拦截：不支持的壁纸类型 "${kind}"`);
  }
  const walk = (dir, depth) => {
    if (depth > 16) throw new Error('安全拦截：工程目录嵌套层级异常');
    let entries;
    try { entries = readdirSync(dir); } catch { return; }
    for (const entry of entries) {
      if (isDdMetadata(entry)) continue;
      const full = join(dir, entry);
      let lst;
      try { lst = lstatSync(full); } catch { continue; }
      // 符号链接一律拒绝：它能绕过「条目是否在工程目录内」的一切后续判断。
      if (lst.isSymbolicLink()) throw new Error(`安全拦截：工程内不允许符号链接 "${entry}"，已整包丢弃`);
      if (lst.isDirectory()) { walk(full, depth + 1); continue; }
      if (!lst.isFile()) continue;
      const dot = entry.lastIndexOf('.');
      const ext = dot > 0 ? entry.slice(dot + 1).toLowerCase() : '';
      if (BLOCKED_PAYLOAD_EXTS.has(ext)) {
        throw new Error(`安全拦截：检测到危险可执行/脚本文件 "${entry}"，已整包丢弃`);
      }
      // 网页壁纸合法带前端脚本；场景 / 视频 / 图片包里的 .js 没有任何合法用途。
      if ((ext === 'js' || ext === 'mjs') && kind !== 'web') {
        throw new Error(`安全拦截：${kind || '未知'}类型壁纸内出现脚本文件 "${entry}"，已整包丢弃`);
      }
      if (isPortableExecutable(full, lst.size)) {
        throw new Error(`安全拦截：文件 "${entry}" 含伪装的 Windows PE 可执行头，已整包丢弃`);
      }
    }
  };
  walk(workdir, 0);
}

// ── 工厂：任务管理器 ─────────────────────────────────────────────────────────

/**
 * createDownloadManager({ detectBin, getUploadDir, log, spawnImpl, fs })
 *   · detectBin()        → 当前 DepotDownloader 可执行文件路径（未装返回 null）
 *   · getUploadDir()     → 壁纸库目录（uploads）
 * 返回 { enqueue, list, cancel, retry, submitGuard, remove, clearFinished, dispose }。
 */
/**
 * 从 DD 输出里截「最后一张」二维码：标记之后连续的方块行 + 空白行（quiet zone）。
 * 必须按最后一张取：Steam 约 30s 换一次码，只比较行数会把新码当旧码丢掉。
 */
/**
 * DD 的二维码方块是按**控制台代码页**输出的：中文 Windows 下是 GBK（`█` = A1 F6），
 * UTF-8 环境才是 E2 96 88。宿主从 Electron 起进程时没有控制台，DD 往往走 GBK；
 * 直接 `chunk.toString()` 会得到 U+FFFD，二维码就永远截不到（界面一直「正在生成二维码」）。
 * 这里按字节还原：两种方块序列 → '█'，ASCII 原样，其它高位字节丢弃（DD 其余输出是 ASCII）。
 */
function normalizeQrText(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf || ''), 'utf8');
  // DD 的编码取决于它有没有控制台：UTF-8、本机 GBK（中文 Windows 的方块是 A8 80）、
  // 或 OEM 单字节（CP437/850，方块是 0xDB）。哪种能解出方块就用哪种。
  const cands = [];
  try { cands.push(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { /* not UTF-8 */ }
  try { cands.push(new TextDecoder('gbk').decode(bytes)); } catch { /* no GBK decoder */ }
  let oem = '';
  for (const b of bytes) {
    if (b === 0xDB) oem += '█';
    else if (b === 0xB2) oem += '▓';
    else if (b === 0xB1) oem += '▒';
    else if (b === 0xB0) oem += '░';
    else if (b < 0x80) oem += String.fromCharCode(b);
  }
  cands.push(oem);
  return cands.find((s) => /[█▓▒░]/.test(s)) || cands.find((s) => !s.includes('\uFFFD')) || cands[0] || '';
}

/** 从 DD 的控制台日志里取账号名（登录成功那一行）。日志是原始字节，可能是 GBK。 */
function readConsoleUsername(buf) {
  const text = normalizeQrText(buf);
  const m = /-username (\S+) -remember-password/.exec(text);
  return m ? m[1] : '';
}

function extractQrBlock(buf) {
  const lines = String(buf || '').split(/\r?\n/);
  const isQr = (ln) => /[█▓▒]/.test(ln);
  const isPad = (ln) => ln.length > 0 && /^ +$/.test(ln);
  // 从 from 起收集「方块行 + 空白行」段（空白行 = quiet zone，必须保留，否则手机扫不出来）。
  // 段内至少 10 行方块才算一张二维码。
  const takeRun = (from) => {
    const block = [];
    let qrRows = 0;
    for (let i = from; i < lines.length; i++) {
      const ln = lines[i];
      if (isQr(ln)) { qrRows += 1; block.push(ln); continue; }
      if (isPad(ln)) { block.push(ln); continue; }
      if (ln === '') { if (block.length) break; continue; }
      break;
    }
    return qrRows >= 10 ? block : null;
  };
  // ① 有提示语（DD 正常输出）：只取最后一处提示语之后的那张，避免拿到旧码。
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/Use the Steam Mobile App to sign in with this QR code:|The QR code has changed:/i.test(lines[i])) {
      return takeRun(i + 1);
    }
  }
  // ② 兜底：提示语被截断/缺失时，取最后一段连续方块（段之间靠非方块文本分隔）。
  let best = null;
  let i = 0;
  while (i < lines.length) {
    if (!isQr(lines[i]) && !isPad(lines[i])) { i += 1; continue; }
    const block = takeRun(i);
    if (block) best = block;
    while (i < lines.length && (isQr(lines[i]) || isPad(lines[i]))) i += 1;
  }
  return best;
}

function createDownloadManager(opts) {
  const o = opts || {};
  const detectBin = typeof o.detectBin === 'function' ? o.detectBin : () => null;
  const getUploadDir = typeof o.getUploadDir === 'function' ? o.getUploadDir : () => join(pluginDataDir(), 'uploads');
  const log = typeof o.log === 'function' ? o.log : () => {};
  const spawnImpl = typeof o.spawnImpl === 'function' ? o.spawnImpl : spawn;

  /** id → task。 */
  const tasks = new Map();
  let nextId = 1;

  function pub(t) {
    // 对外快照（去掉内部闭包引用 / 子进程句柄）。
    return {
      id: t.id,
      itemId: t.itemId,
      title: t.title,
      status: t.status,
      progress: Math.round(t.progress),
      errorCode: t.errorCode,
      errorMsg: t.errorMsg,
      guard: t.guard, // null | { kind:'code'|'email'|'mobile'|'password', message }
      createdAt: t.createdAt,
      startedAt: t.startedAt,
      finishedAt: t.finishedAt,
    };
  }

  function list() { return Array.from(tasks.values()).sort((a, b) => a.id - b.id).map(pub); }

  function enqueue(itemId, title) {
    // 硬校验：WE 创意工坊 id 是纯数字。拒绝其它形态（`../` 路径穿越、`-flag` 参数注入）。
    if (!/^\d{1,20}$/.test(String(itemId))) {
      throw new Error('无效的 itemId');
    }
    const task = {
      id: nextId++,
      itemId: String(itemId),
      title: title || String(itemId),
      status: 'queued',
      progress: 0,
      errorCode: null,
      errorMsg: null,
      guard: null,
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      _child: null,
      _buffer: '',
      _idleTimer: null,
      _fail: null,
    };
    tasks.set(task.id, task);
    // 微任务启动，避免同 tick 阻塞入队应答。
    setTimeout(() => { run(task).catch(() => {}); }, 0);
    return task.id;
  }

  function getTask(id) { return tasks.get(Number(id)) || null; }

  function cancel(id) {
    const t = getTask(id);
    if (!t) return false;
    if (t.status === 'done' || t.status === 'failed') return false;
    t.status = 'failed';
    t.errorCode = 'cancelled';
    t.errorMsg = '已取消';
    t.finishedAt = Date.now();
    killChild(t);
    return true;
  }

  function retry(id) {
    const t = getTask(id);
    if (!t || (t.status !== 'failed')) return false;
    t.status = 'queued';
    t.progress = 0;
    t.errorCode = null;
    t.errorMsg = null;
    t.guard = null;
    t.finishedAt = null;
    setTimeout(() => { run(t).catch(() => {}); }, 0);
    return true;
  }

  function remove(id) {
    const t = getTask(id);
    if (!t) return false;
    if (t.status !== 'done' && t.status !== 'failed') return false;
    tasks.delete(t.id);
    return true;
  }

  function clearFinished() {
    let n = 0;
    for (const [id, t] of tasks) {
      if (t.status === 'done' || t.status === 'failed') { tasks.delete(id); n += 1; }
    }
    return n;
  }

  function submitGuard(id, code) {
    const t = getTask(id);
    if (!t || !t._child || !t.guard) return false;
    const stdin = t._child.stdin;
    // stdin 已关闭（进程已退 / 管道断）时 .write 不抛而是异步 error ⇒ 先看 writable，
    // 否则会给前端一个假的「已提交」。
    if (!stdin || stdin.destroyed || stdin.writable === false) return false;
    try {
      stdin.write(String(code) + '\n');
      t.guard = null;
      t._guardSince = 0;
      resetIdle(t);
      return true;
    } catch { return false; }
  }

  function killChild(t) {
    if (t._idleTimer) { clearTimeout(t._idleTimer); t._idleTimer = null; }
    t._cred = null;
    const child = t._child;
    if (child && child.pid !== undefined) {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      // SIGKILL 兜底：DD 若忽略/延迟 SIGTERM，5s 后强杀，避免孤儿子进程残留。
      const k = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 5000);
      if (typeof k.unref === 'function') k.unref();
    }
    t._child = null;
  }

  function resetIdle(t) {
    if (t._idleTimer) clearTimeout(t._idleTimer);
    t._idleTimer = setTimeout(() => {
      if (t.status !== 'downloading' && t.status !== 'authenticating') return;
      // 等用户填 Steam Guard 时不算卡死：给 GUARD_WAIT_MS 窗口，超了才算。
      if (t.guard) {
        if (!t._guardSince) t._guardSince = Date.now();
        if (Date.now() - t._guardSince < GUARD_WAIT_MS) { resetIdle(t); return; }
        fail(t, 'guard-timeout', '等待 Steam Guard 输入超时，请重新登录');
        return;
      }
      fail(t, 'idle-timeout', '下载长时间无响应（可能是 CDN 卡死），已中止');
    }, IDLE_TIMEOUT_MS);
  }

  /** 把 DD 输出尾部留一份（账号/邮箱只落在本机插件数据目录），便于事后定位失败原因。 */
  function recordDdDebug(t, reason) {
    try {
      const p = join(pluginDataDir(), 'workshop-dd-debug.log');
      try { if (statSync(p).size > 200 * 1024) rmSync(p, { force: true }); } catch { /* none */ }
      const tail = String((t && t._buffer) || '').slice(-1500);
      appendFileSync(p, `\n===== ${new Date().toISOString()} item=${t && t.itemId} reason=${reason} =====\n${tail}\n`);
    } catch { /* 诊断用，失败不影响下载 */ }
  }

  function fail(t, code, msg) {
    if (t.status === 'failed') return;
    t.status = 'failed';
    t.errorCode = code;
    t.errorMsg = msg;
    t.finishedAt = Date.now();
    recordDdDebug(t, code + ' ' + msg);
    killChild(t);
    log(`workshop download ${t.itemId} failed: ${code} ${msg}`, 'warn');
  }

  /**
   * 拼认证段 + 下载段。`-remember-password` 与 `-username` 同用时 DD 会记住刷新令牌，
   * 下次只给账号即可免密（对应 steamcmd 的缓存登录态）；`hasToken` 为真时**不再传 -password**，
   * 直接走缓存令牌 —— 否则每次下载都会重新登录（Steam Guard 弹一次就是这里没做好）。
   * `-loginid` 按任务区分，避免同账号并行实例互相顶掉会话（DD 上游 README 明写）。
   */
  function buildArgs(itemId, workdir, cred, loginId) {
    const args = [];
    if (cred && cred.username) {
      // 密码**不进 argv**：同用户的其它进程（活动监视器/ps/审计）都能读到命令行。
      // 不带 -password 时 DD 会在 stdin 上问一次，processOutput 收到密码提示后把密码写进管道。
      args.push('-username', cred.username);
      // 让 DD 在首次成功登录后保存 refresh token：后续下载免密、少触发登录限流。
      args.push('-remember-password');
      args.push('-loginid', String(loginId || 0));
    }
    args.push('-app', APP_ID);
    args.push('-pubfile', itemId);
    args.push('-dir', workdir);
    return args;
  }

  function isolatedEnv() {
    const home = homeDir();
    // token 会写进这里：先按 0700 / 仅当前用户收紧，再启动 DD。
    lockDownDir(home, log);
    // 只继承**必要**的环境变量（PATH / 语言 / 代理），不把宿主全部 env（可能含令牌、密钥）
    // 泄漏给第三方二进制 DD。
    const keep = ['PATH', 'Path', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ',
      'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
      'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'];
    const env = {};
    for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];
    env.HOME = home;
    env.XDG_DATA_HOME = join(home, '.local', 'share');
    if (process.platform === 'darwin') env.CFFIXED_USER_HOME = home;
    return { env, cwd: home };
  }

  /** 安装：把 workdir 里下载的工程内容拷进 uploads/<itemId>。 */
  function install(t, workdir) {
    const uploadDir = getUploadDir();
    mkdirSync(uploadDir, { recursive: true });
    // 纵深防御：itemId 已在入队/路由层做纯数字白名单校验，这里再核对 dest 确实落在
    // uploadDir 之内（双保险，防未来某条调用点绕过校验）。路径穿越会让 rmSync 递归删除
    // 任意目录 —— 必须挡在删除之前。
    const dest = join(uploadDir, String(t.itemId));
    const rel = relative(uploadDir, dest);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.split(/[\\/]/).indexOf('..') !== -1) {
      throw new Error('无效的下载目标路径');
    }
    // [security] 先安检、后删旧目录：拦截时上一次的完好副本仍在（不会「删了才发现不合法」）。
    inspectWorkdirBeforeInstall(workdir);
    try { rmSync(dest, { recursive: true, force: true }); } catch { /* ignore */ }
    mkdirSync(dest, { recursive: true });
    let entries;
    try { entries = readdirSync(workdir); } catch { throw new Error('未找到下载产物'); }
    let fileCount = 0;
    for (const name of entries) {
      if (isDdMetadata(name)) continue;
      copyRecursive(join(workdir, name), join(dest, name));
      fileCount += 1;
    }
    if (fileCount === 0) {
      try { rmSync(dest, { recursive: true, force: true }); } catch { /* ignore */ }
      throw new Error('下载产物为空（可能不是有效的壁纸工程）');
    }
    // 必须含 project.json 才算 WE 工程；缺了不登记（避免幽灵条目）。
    if (!existsSync(join(dest, 'project.json'))) {
      try { rmSync(dest, { recursive: true, force: true }); } catch { /* ignore */ }
      throw new Error('下载内容不是 Wallpaper Engine 工程（缺少 project.json）');
    }
  }

  async function run(t) {
    if (t.status !== 'queued') return;
    const bin = detectBin();
    if (!bin) {
      fail(t, 'tool-missing', '未找到 DepotDownloader，请先在创意工坊页引导下载');
      return;
    }
    let cred = readCredentials();
    // ⚠️ 这版 DepotDownloader 不给 -username 会**退化为匿名登录**（匿名账号没有 WE 授权，
    // 2026-12-01 实锤 "App 431960 is not available from this account"）——账号名必须在场。
    if (!cred || !cred.username) {
      let tokenBacked = false;
      try { tokenBacked = tokenStorePresent(homeDir()); } catch { /* ignore */ }
      fail(t, 'auth-required', tokenBacked
        ? '登录令牌在但未记录到账号名（旧版扫码遗留），请重新扫码登录一次，账号名会被自动记住'
        : '需要先登录 Steam（可扫码登录）');
      return;
    }
    // 以真实令牌文件为准体检登录态：令牌在 → 免密（token），否则回退带密码重登一次。
    try { if (tokenStorePresent(homeDir())) cred = { ...cred, token: true }; } catch { /* ignore */ }
    // 密码只在内存里活到子进程结束：不进 argv、不回前端、killChild 时清掉。
    t._cred = cred;
    t._pwSent = false;
    // 独立工作目录，并行任务互不干扰。
    const workdir = join(workRoot(), 'task-' + t.id);
    try { rmSync(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
    mkdirSync(workdir, { recursive: true });

    t.status = 'authenticating';
    t.startedAt = Date.now();
    if (!t._child) {
      let child;
      try {
        const { env, cwd } = isolatedEnv();
        child = spawnImpl(bin, buildArgs(t.itemId, workdir, cred, t.id), { env, cwd });
      } catch (e) {
        fail(t, 'spawn', `启动 DepotDownloader 失败：${e.message}`);
        return;
      }
      t._child = child;
      t._buffer = '';
      resetIdle(t);

      const onChunk = (chunk) => {
        const text = chunk.toString();
        t._buffer += text;
        // 只保留尾部，防无限增长。
        if (t._buffer.length > 20000) t._buffer = t._buffer.slice(-10000);
        processOutput(t, text);
      };
      if (child.stdout) child.stdout.on('data', onChunk);
      if (child.stderr) child.stderr.on('data', onChunk);

      await new Promise((resolve) => {
        child.on('error', (e) => {
          fail(t, 'spawn', `DepotDownloader 进程错误：${e.message || e}`);
          resolve(undefined);
        });
        child.on('close', async (code) => {
          if (t.status === 'failed') { resolve(undefined); return; }
          // DD 失败时也可能先打出 "Total downloaded:" 再抛异常（网络/CDN 中断常见）。
          // 只认退出码 0，并排除崩溃栈；否则会把半截下载当成功，进度从个位数直接跳 100。
          const crashed = /Unhandled exception|Stack trace from the previous location/i.test(t._buffer);
          if (code === 0 && !crashed) {
            t.status = 'installing';
            t.progress = 96;
            try {
              install(t, workdir);
              t.status = 'done';
              t.progress = 100;
              t.finishedAt = Date.now();
              markAuthResult(true); // 下载成功 ⇒ 登录也确实成功过
            } catch (e) {
              fail(t, 'install', e.message || String(e));
            }
          } else {
            const msg = crashed
              ? 'DepotDownloader 在下载中崩溃（常见原因：网络/CDN 中断），已中止并清理半截文件'
              : (guessFailure(t, t._buffer) || `DepotDownloader 退出码 ${code}`);
            fail(t, 'download-failed', msg);
          }
          killChild(t);
          try { rmSync(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
          resolve(undefined);
        });
      });
    }
  }

  function processOutput(t, text) {
    resetIdle(t);
    // 进度
    const pm = PROGRESS_RE.exec(text);
    if (pm) {
      // DD 的百分比是**单个文件**的进度（实测：大文件先到 100%，其它文件还是 0%），
      // 直接拿来当总体进度会早早跳满。这里压到 10–90 的区间，真正的完成由退出码决定。
      t.progress = Math.max(t.progress, Math.min(90, 10 + parseFloat(pm[1]) * 0.8));
      if (t.status === 'authenticating') t.status = 'downloading';
    }
    // 登录成功（DD 会打 "Got N licenses for account!"）⇒ 令牌已写盘，落 hasToken 标记：
    // 之后的下载只给账号 + -remember-password 即可免密，不再每次重新登录。
    if (/Got \d+ licenses for account!/i.test(text)) {
      if (t.status === 'authenticating') t.status = 'downloading';
      if (!t._tokenMarked) {
        t._tokenMarked = true;
        try {
          const c = readCredentials();
          if (c && c.username && !c.token) {
            // 登录成功 ⇒ DD 已把 refresh token 落盘，记 token 标记（后续免密）+ 已验证。
            writeCredentials(c.username, c.password || '', log, true);
            markAuthResult(true);
            log('workshop: 登录成功，已记住登录态（后续下载免密）', 'info');
          }
        } catch { /* ignore */ }
      }
    }
    // 成功行 ⇒ 进入安装阶段（后续 close 会处理）
    if (SUCCESS_RE.test(text) && t.status !== 'installing' && t.status !== 'failed') {
      t.status = 'downloading';
      t.progress = 95;
    }
    // Steam Guard 交互
    if (EMAIL_RE.test(text)) {
      t.guard = { kind: 'email', message: 'Steam 已向你的邮箱发送验证码，请填入' };
    } else if (CODE_RE.test(text)) {
      t.guard = { kind: 'code', message: '请输入 Steam Guard 验证码' };
    } else if (MOBILE_RE.test(text)) {
      t.guard = { kind: 'mobile', message: '请在 Steam 手机 App 上确认登录' };
    } else if (PASSWORD_RE.test(text)) {
      // DD 回头要密码（缓存 token 过期 / 换了账号）。若存了密码，直接从 stdin 喂一次
      //（不进 argv、不弹框）；没密码（纯 token 凭据）就判失败提示重新登录，而不是挂个
      // 前端填不了的 guard 等到空闲超时。
      const pw = t._cred && t._cred.password;
      if (pw && !t._pwSent && t._child && t._child.stdin && t._child.stdin.writable) {
        try {
          t._child.stdin.write(pw + '\n');
          t._pwSent = true;
          t.guard = null;
        } catch {
          t.guard = { kind: 'password', message: '需要 Steam 账号密码（登录态已失效）' };
        }
      } else {
        // 没有可喂的密码：token 彻底失效。把 token 标记置回 false，让下次走密码路径。
        try {
          const c = readCredentials();
          if (c && c.token) writeCredentials(c.username, c.password || '', log, false);
        } catch { /* ignore */ }
        fail(t, 'auth-required', 'Steam 登录态已失效，请到「登录 Steam 账号」重新扫码或输入密码后再下载');
        return;
      }
    }
    if (BAD_CODE_RE.test(text)) {
      t.guard = { kind: 'code', message: '验证码不正确，请重新输入' };
    }
    t._guardSince = t.guard ? (t._guardSince || Date.now()) : 0;

    // 真实登录结果：区分「密码错」与「登录后保存登录态失败」（后者以前被误报成密码错）。
    const authFail = /Failed to authenticate with Steam: ([^\r\n]+)/i.exec(text);
    if (authFail) {
      const detail = authFail[1].trim();
      if (/InvalidPassword|Invalid Password/i.test(detail)) {
        t._authError = 'Steam 账号或密码不正确';
      } else if (/Failed to poll status with result FileNotFound/i.test(detail)) {
        t._authError = '二维码已过期（FileNotFound），请重新生成再扫一次';
      } else if (/RateLimitExceeded|AccountLoginDeniedThrottle/i.test(detail)) {
        t._authError = 'Steam 暂时拒绝了登录（限流 AccountLoginDeniedThrottle）：短时间尝试过多，或加速器共享 IP 被限——等 30–60 分钟，或改用扫码登录';
      } else if (/IsolatedStorage|isolated storage|隔离|存储区|初始化|store dir|Access|拒绝|denied/i.test(detail)) {
        t._authError = '登录后无法保存登录态（.NET IsolatedStorage 初始化失败）：' + detail;
      } else {
        t._authError = 'Steam 登录失败：' + detail;
      }
      markAuthResult(false, t._authError);
    } else if (/Logged On|Successfully logged|Logged on as/i.test(text)) {
      markAuthResult(true);
    }
  }

  function guessFailure(t, buffer) {
    // 已识别的错误优先（认证失败 / 保存登录态失败），避免再按关键词猜一次。
    if (t && t._authError) return t._authError;
    if (/Failed to authenticate/i.test(buffer)) return 'Steam 登录失败（详情见插件数据目录的 workshop-dd-debug.log）';
    if (/No subscription to app/i.test(buffer)) return '该账号未拥有 Wallpaper Engine（下载需要拥有权限）';
    if (/Steam Guard|two.?factor|auth code/i.test(buffer)) return 'Steam Guard 验证未完成';
    if (/timeout|timed out/i.test(buffer)) return '下载超时';
    return '';
  }

  function dispose() {
    try { qrLoginCancel(); } catch { /* ignore */ }
    for (const t of tasks.values()) killChild(t);
    tasks.clear();
    try { rmSync(workRoot(), { recursive: true, force: true }); } catch { /* ignore */ }
  }

  // ── 扫码登录（DD 原生 -qr）────────────────────────────────────────────────
  // 复用 DD 的 `-qr` 能力：跑一个「只取清单」的登录验证任务（-manifest-only，不下载内容），
  // 把 DD 打印到 stdout 的 **Unicode 方块二维码**原样截出来交给前端渲染；轮询登录是否成功
  //（`Got N licenses for account!`），成功后从 account.config 读账号名 + 落 hasToken，
  // 之后下载即免密（配合 -remember-password）。会话只允许一个。
  // 类型放宽：会话有 qr / console 两种形态，字段集合不同，TS 由这里统一放宽。
  let _qr = /** @type {any} */ (null);

  // 自动重试上限：Steam3 首次连接偶发失败（尤其国内/代理不稳）时，DD 自己重试 10 次
  // 仍失败的话，我们整体重开一次会话，把「有时候能成功」变成「基本都能成功」。
  const QR_AUTO_RETRIES = 2;
  // 单次二维码会话的有效期。DSH_WE_QR_TTL_MS 供自检/排障缩短等待。
  const QR_TTL_MS = Number(process.env.DSH_WE_QR_TTL_MS) || 75 * 1000;

  function qrLoginStart() {
    // 只有「还新鲜」的 pending 才复用；过期/卡住的 pending 必须重开，
    // 否则刷新会一直返回旧快照（用户看到的就是「点了刷新没反应」）。
    if (_qr && _qr.status === 'pending' && Date.now() - (_qr.startedAt || 0) < QR_TTL_MS) {
      return qrLoginSnapshot();
    }
    qrLoginCancel();
    const bin = detectBin();
    if (!bin) { return { status: 'error', error: '未找到 DepotDownloader，请先下载安装工具' }; }
    return _qrSpawn(bin, 0);
  }

  // 统一杀 QR 子进程：SIGTERM 后 5s 补 SIGKILL，避免忽略 SIGTERM 的 DD 变孤儿（与 killChild 同款）。
  function _killQrChild(child) {
    if (!child || child.pid === undefined) return;
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    const k = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 5000);
    if (typeof k.unref === 'function') k.unref();
  }

  /** 重设「这张码还能等多久」。每次 DD 换码都调用，计时从最新一张算起。 */
  /** 扫码会话诊断：把 DD 输出尾部与截码统计落盘，便于远程定位（只落本机插件数据目录）。 */
  function recordQrDebug(reason, extra) {
    try {
      const p = join(pluginDataDir(), 'workshop-qr-debug.log');
      try { if (statSync(p).size > 400 * 1024) rmSync(p, { force: true }); } catch { /* none */ }
      const s = _qr || {};
      const buf = String(s.buf || '');
      const marker = /Use the Steam Mobile App to sign in with this QR code:|The QR code has changed:/i.test(buf);
      // 记一段非 ASCII 字节的 hex，便于确认方块到底用的是哪种编码。
      let hiHex = '';
      const raw = s.bufBytes || Buffer.alloc(0);
      for (let i = 0; i < raw.length && hiHex.length < 160; i++) {
        if (raw[i] >= 0x80) hiHex += raw[i].toString(16).padStart(2, '0') + ' ';
      }
      const head = { at: new Date().toISOString(), reason, status: s.status, statusText: s.statusText, marker, buflen: buf.length, lines: (s.qrLines || []).length, width: s.qrLines && s.qrLines[0] ? s.qrLines[0].length : 0, hiHex: hiHex.trim(), text: extra || '' };
      appendFileSync(p, `\n===== ${JSON.stringify(head)} =====\n` + JSON.stringify(buf.slice(-3000)) + '\n');
    } catch { /* 诊断用，忽略 */ }
  }

  function _qrArmExpiry(child) {
    if (!_qr || _qr.child !== child) return;
    if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } }
    _qr._timer = setTimeout(() => {
      if (_qr && _qr.child === child && _qr.status === 'pending' && !_qr._retrying) {
        _qr.status = 'expired';
        _qr.error = '二维码已过期或连接超时，请重新获取';
        recordQrDebug('timer-expired');
        _killQrChild(_qr.child);
      }
    }, QR_TTL_MS);
    if (_qr._timer && typeof _qr._timer.unref === 'function') _qr._timer.unref();
  }

  function _qrSpawn(bin, attempt) {
    // 重开前先清掉**旧会话**的计时器（旧 _qr 即将被替换，其 _timer 不在这之后清就永远泄漏）。
    if (_qr && _qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } }
    const workdir = join(workRoot(), 'qr-login');
    try { rmSync(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
    mkdirSync(workdir, { recursive: true });
    let env, cwd;
    try { ({ env, cwd } = isolatedEnv()); } catch (e) { return { status: 'error', error: '环境准备失败：' + e.message, statusText: '', qr: null, username: '' }; }
    mkdirSync(cwd, { recursive: true });
    const args = ['-qr', '-remember-password', '-app', APP_ID, '-manifest-only', '-dir', workdir];
    let child;
    try {
      child = spawnImpl(bin, args, { env, cwd });
    } catch (e) {
      return { status: 'error', error: '启动 DepotDownloader 失败：' + e.message, statusText: '', qr: null, username: '' };
    }
    _qr = { child, buf: '', bufBytes: null, qrLines: null, qrText: '', status: 'pending', username: '', error: '', statusText: 'connecting', startedAt: Date.now(), _timer: null, _attempt: attempt, _retrying: false };
    const onChunk = (chunk) => {
      if (!_qr || _qr.child !== child) return;
      const text = chunk.toString();
      // 二维码必须按**字节**还原（GBK/UTF-8 都可能），不能直接用 chunk.toString() 的结果。
      _qr.bufBytes = _qr.bufBytes ? Buffer.concat([_qr.bufBytes, chunk]) : Buffer.from(chunk);
      if (_qr.bufBytes.length > 60000) _qr.bufBytes = _qr.bufBytes.subarray(_qr.bufBytes.length - 30000);
      _qr.buf = normalizeQrText(_qr.bufBytes);
      if (_qr.buf.length > 40000) _qr.buf = _qr.buf.slice(-20000);
      // 取「最后一张」二维码（Steam 约 30s 换码），并保留四周 quiet zone；
      // 没有 quiet zone 手机通常扫不出去。
      {
        const block = extractQrBlock(_qr.buf);
        if (block) {
          const joined = block.join('\n');
          if (joined !== _qr.qrText) {
            // DD 换了新码 ⇒ 重新计时：用户看到的永远是「新鲜」的那张，不该被上一张的
            // 75s 预算提前判过期。
            _qr.qrText = joined;
            _qr.qrLines = block;
            _qr.startedAt = Date.now();
            _qrArmExpiry(child);
          }
        }
      }
      // 实时状态行：给前端「正在连接 Steam…（第 N 次重试）」这类反馈，别让用户干等
      // 「正在生成二维码」却不知道后台卡在联网。
      {
        const mRetry = /Connection to Steam failed\. Trying again \(#(\d+)\)/i.exec(text);
        if (mRetry) {
          _qr.statusText = 'con' + mRetry[1]; // 前端按前缀 con{次数} 展示「正在连接 Steam…（第 N 次重试）」
        } else if (/Connecting to Steam3/i.test(text)) {
          if (!_qr.statusText) _qr.statusText = 'connecting';
        } else if (/Logging in with QR code/i.test(text)) {
          _qr.statusText = 'qr';
        }
      }
      // 登录成功：令牌写盘 ⇒ 读账号名、落凭据、收尾。
      if (/Got \d+ licenses for account!/i.test(text) && _qr.status === 'pending') {
        finishQrSuccess();
      }
      // 连不上 Steam（DD 重试 10 次后放弃，约 55s）⇒ 立刻给可读错误，不用等到 90s 超时。
      if (/Could not connect to Steam after \d+ tries|InitializeSteam failed|Unable to get steam3 credentials/i.test(text)
          && _qr.status === 'pending') {
        const att = _qr._attempt || 0;
        _killQrChild(_qr.child);
        if (att < QR_AUTO_RETRIES) {
          // 自动重开一次（保留 attempt 计数 + 复用同一个 _qr 对象，状态继续 pending）。
          const nextAtt = att + 1;
          const bin2 = detectBin();
          if (!bin2) { _qr.status = 'error'; _qr.error = '未找到 DepotDownloader'; return; }
          // 稍等再重开，避免瞬间连环重试；先置 _retrying 让旧进程的 close 不误判失败。
          const sess = _qr;
          sess._retrying = true;
          setTimeout(() => {
            // 只有会话没被取消/替换时才重开。
            if (_qr === sess && _qr.status === 'pending') { _qrSpawn(bin2, nextAtt); }
          }, 800);
          _qr.statusText = 'retry' + nextAtt; // 前端可显示「正在重连…」
        } else {
          _qr.status = 'error';
          _qr.error = '连接 Steam 失败（网络/代理问题），已自动重试多次。请检查网络或代理后点「重新获取二维码」。';
        }
      }
      // DD 那边二维码本身失效（超时/被更换）⇒ 直接判过期，别拖到 75s。
      if (/Failed to poll status with result FileNotFound/i.test(text) && _qr.status === 'pending') {
        _qr.status = 'expired';
        _qr.error = '二维码已过期或连接超时，请重新获取';
        if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } _qr._timer = null; }
        _killQrChild(_qr.child);
      }
      // Steam 明确限流：别自动重连（越连越久），给可执行文案。
      if (/RateLimitExceeded|AccountLoginDeniedThrottle/i.test(text) && _qr.status === 'pending') {
        _qr.status = 'error';
        _qr.error = 'Steam 限流（RateLimitExceeded），请等 30–60 分钟再扫码';
        if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } _qr._timer = null; }
        _killQrChild(_qr.child);
      }
      // 明确失败（极少）
      if (/(Invalid Password|Access token was rejected|No subscription to app)/i.test(text) && _qr.status === 'pending') {
        _qr.status = 'error';
        _qr.error = guessFailure(text) || '登录失败';
      }
    };
    if (child.stdout) child.stdout.on('data', onChunk);
    if (child.stderr) child.stderr.on('data', onChunk);
    if (child.on) {
      child.on('close', () => {
        // 进程意外退出且还没成功 ⇒ 标记失败（用户关窗/网络断）。
        // 但如果这是「自动重连」主动杀掉的旧进程，就不要误判成失败（_retrying 置位时跳过）。
        if (_qr && _qr.child === child && _qr.status === 'pending' && !_qr._retrying) {
          _qr.status = 'error';
          _qr.error = _qr.error || '登录会话已结束（未完成扫码？）';
          recordQrDebug('child-close');
        }
      });
    }
    // 本次尝试的超时兜底（每次 _qrSpawn 重置）：留足 DDR 连接 + 用户扫码的时间。
    // 连接失败会自动重开下一次（各自重新计时），所以这里是「单次尝试」的预算，不是全局。
    _qrArmExpiry(child);
    return qrLoginSnapshot();
  }

  function finishQrSuccess() {
    const sess = _qr;
    // 「Got N licenses」只是 DD 认为登录成功；真相以**令牌文件确实落盘**为准。
    // 找不到 account.config（缓存目录布局变了 / 其实没落盘）时不能把假账号名 + hasToken 写进
    // 凭据——那会让之后每次下载都拿一个不存在的账号免密登录，永久失败且无从修复。
    let cfgPath = null;
    try { cfgPath = findAccountConfig(homeDir()); } catch { /* ignore */ }
    if (!cfgPath) {
      if (sess && sess.status === 'pending') {
        sess.status = 'error';
        sess.error = '登录未能保存令牌（未能定位 Steam 登录缓存），请稍后重试或改用账号密码登录';
        if (sess._timer) { clearTimeout(sess._timer); sess._timer = null; }
        _killQrChild(sess.child);
      }
      return;
    }
    let username = '';
    try { username = readAccountNameFromConfig(readFileSync(cfgPath)); } catch { /* ignore */ }
    // SteamKit 新版把 account.config 加密了（2026-12-01 实锤整文件密文，解析恒空），
    // 真实账号名优先从 DD 成功输出抓（usernameFromQrBuffer）。
    if (!username) username = usernameFromQrBuffer(sess && sess.buf);
    // 都读不出时**不写占位名 'steam-user'**：占位名会被 readCredentials 判为无效凭据
    // → 前端显示「未登录」，且覆盖掉之前真实账号的记录。空名 token-only 凭据仍可记录，
    // 但这版 DepotDownloader 下载必须有 -username（无 -username 会退化为匿名登录），
    // 所以下载前若凭据没名字会提示重新扫码一次（届时名字会被自动记住）。
    const uname = username || '';
    // 扫码成功 ⇒ 写「只带 token」的凭据（password 空，token=true，verifiedAt=现在）。
    try { writeTokenCredentials(uname, log); } catch { /* ignore */ }
    if (sess) {
      sess.status = 'success';
      sess.username = uname;
      if (sess._timer) { clearTimeout(sess._timer); sess._timer = null; }
      // 令牌已缓存，登录验证子进程可以收掉了（它会因为 -manifest-only 自己很快结束，双保险杀掉）。
      try { if (sess.child && sess.child.pid !== undefined) sess.child.kill('SIGTERM'); } catch { /* ignore */ }
    }
  }

  /**
   * 兜底：在**真实控制台窗口**里跑 DD 的 -qr。
   * DD 自己按控制台代码页画码（用户手动跑一次就成功），插件不解析任何字符，
   * 只轮询 account.config（token）是否落盘来判断登录成功。
   */
  function qrConsoleStart() {
    qrLoginCancel();
    const bin = detectBin();
    if (!bin) return { status: 'error', qr: null, username: '', error: '未找到 DepotDownloader，请先下载安装工具', statusText: '' };
    let env, cwd;
    try { ({ env, cwd } = isolatedEnv()); } catch (e) {
      return { status: 'error', qr: null, username: '', error: '环境准备失败：' + e.message, statusText: '' };
    }
    mkdirSync(cwd, { recursive: true });
    const workdir = join(workRoot(), 'qr-console');
    try { rmSync(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
    mkdirSync(workdir, { recursive: true });
    const args = ['-qr', '-remember-password', '-app', APP_ID, '-manifest-only', '-dir', workdir];
    const logPath = join(workdir, 'qr-window.log');
    const exitPath = join(workdir, 'exit-code.txt');
    let child;
    try {
      // 用自带引导器持有控制台：二维码按原始字节显示，同时把输出写进日志，
      // 这样既能扫，也能从日志里读到 `Success! ... -username X` 拿到真实账号名。
      // 注意：Node 的 detached 在 Windows 上**不会**新开可见控制台窗口，必须借
      // cmd 的 `start "" /wait` 才能真正弹窗（并等它结束拿到退出码）。
      const runnerPath = fileURLToPath(new URL('./qr-console-runner.cjs', import.meta.url));
      const launcherPath = join(workdir, 'run-qr.cmd');
      // cmd 的 `start` 退出码不可靠，让脚本自己把 DD 的退出码写进文件。
      const launcher = ['@echo off', 'setlocal', 'chcp 65001 >nul', 'set "ELECTRON_RUN_AS_NODE=1"',
        '"' + process.execPath + '" "' + runnerPath + '" "' + bin + '" "' + logPath + '" ' + args.map((a) => '"' + a + '"').join(' '),
        '> "' + exitPath + '" echo %ERRORLEVEL%',
        // 用 exit（而不是 exit /b）：即使脚本是被交互式 cmd 拉起的，也能把窗口关掉。
        'exit', ''].join('\r\n');
      writeFileSync(launcherPath, launcher, 'utf8');
      if (process.platform === 'win32') {
        child = spawnImpl('cmd.exe', ['/c', 'start', '', '/wait', launcherPath], {
          env, cwd, detached: true, stdio: 'ignore', windowsHide: false,
        });
      } else {
        child = spawnImpl(process.execPath, [runnerPath, bin, logPath, ...args], {
          env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, cwd, detached: true, stdio: 'ignore',
        });
      }
    } catch (e) {
      return { status: 'error', qr: null, username: '', error: '启动终端扫码失败：' + e.message, statusText: '' };
    }
    _qr = {
      child, buf: '', bufBytes: null, qrLines: null, qrText: '', status: 'pending', mode: 'console',
      username: '', error: '', statusText: 'console', startedAt: Date.now(),
      _timer: null, _attempt: 0, _retrying: false, _poller: null, _exit: null,
    };
    const state = _qr;
    // cmd /wait 会在 DD 退出后结束：退出码 0 = 登录成功；非 0 = 失败/被用户关闭。
    const onExit = () => {
      let code = 1;
      try {
        const raw = readFileSync(exitPath, 'utf8').trim();
        const n = Number(raw);
        if (Number.isFinite(n)) code = n;
      } catch { /* 文件没写出来 ⇒ 按失败处理 */ }
      state._exit = code;
    };
    child.on('exit', onExit);
    child.on('error', () => onExit());
    if (child && typeof child.unref === 'function') child.unref();
    const deadline = Date.now() + 5 * 60 * 1000;
    _qr._poller = setInterval(() => {
      if (_qr !== state || state.status !== 'pending') return;
      if (state._exit == null) {
        // DD 一打印成功行就收工：不必等用户手动关窗口。
        let hit = '';
        try { hit = readConsoleUsername(readFileSync(logPath)); } catch { /* ignore */ }
        if (hit) {
          if (state._poller) { clearInterval(state._poller); state._poller = null; }
          try { writeTokenCredentials(hit, log); } catch { /* ignore */ }
          _tokenPresenceCache = null;
          state.status = 'success';
          state.username = hit;
          _killQrChild(state.child);
          return;
        }
        if (Date.now() > deadline) {
          if (state._poller) { clearInterval(state._poller); state._poller = null; }
          state.status = 'expired';
          state.error = '终端扫码等待超时，请重新打开终端窗口';
        }
        return;
      }
      if (state._poller) { clearInterval(state._poller); state._poller = null; }
      if (state._exit !== 0) {
        state.status = 'error';
        state.error = '终端扫码没有完成（DepotDownloader 退出码 ' + state._exit + '）。若是 Steam 限流，过一会儿再试。';
        return;
      }
      let username = '';
      try { username = readConsoleUsername(readFileSync(logPath)); } catch { /* ignore */ }
      if (!username) {
        try {
          const cfgPath = findAccountConfig(homeDir());
          if (cfgPath) username = readAccountNameFromConfig(readFileSync(cfgPath)) || '';
        } catch { /* ignore */ }
      }
      const uname = username || '';
      if (uname) { try { writeTokenCredentials(uname, log); } catch { /* ignore */ } }
      _tokenPresenceCache = null;
      state.status = 'success';
      state.username = uname;
    }, 1500);
    if (_qr._poller && typeof _qr._poller.unref === 'function') _qr._poller.unref();
    return qrLoginSnapshot();
  }

  function qrLoginSnapshot() {
    if (!_qr) return { status: 'idle' };
    // 自愈：过期计时器可能被重开/异常清掉，轮询到这里时按时间兜底一次，
    // 避免会话永远停在 pending（界面既不显示二维码也不报过期）。
    if (_qr.status === 'pending' && _qr.mode !== 'console' && Date.now() - (_qr.startedAt || 0) > QR_TTL_MS) {
      _qr.status = 'expired';
      _qr.error = '二维码已过期或连接超时，请重新获取';
      recordQrDebug('snapshot-expired');
      if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } _qr._timer = null; }
      if (_qr._poller) { try { clearInterval(_qr._poller); } catch { /* ignore */ } _qr._poller = null; }
      _killQrChild(_qr.child);
    }
    return {
      status: _qr.status,
      qr: _qr.qrLines || null,
      username: _qr.username || '',
      error: _qr.error || '',
      statusText: _qr.statusText || '',
    };
  }

  function qrLoginStatus() { return qrLoginSnapshot(); }

  function qrLoginCancel() {
    if (_qr) {
      if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } _qr._timer = null; }
      if (_qr._poller) { try { clearInterval(_qr._poller); } catch { /* ignore */ } _qr._poller = null; }
      _killQrChild(_qr.child);
      _qr = null;
    }
  }

  return { enqueue, list, cancel, retry, submitGuard, remove, clearFinished, dispose,
    qrLoginStart, qrLoginStatus, qrLoginCancel, qrConsoleStart };
}

export {
  APP_ID,
  extractQrBlock,
  normalizeQrText,
  credentialsPath,
  readCredentials,
  writeCredentials,
  writeTokenCredentials,
  clearCredentials,
  markAuthResult,
  credentialsStatus,
  createDownloadManager,
  copyRecursive,
  __aclTestSeam,
};
