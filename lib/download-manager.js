/**
 * download-manager.js — 创意工坊壁纸下载任务队列 + Steam 登录交互（宿主半边，Node 重写）。
 *
 * 参考 WallpaperEM `src-tauri/src/download/{mod,backend,depotdl}.rs`，但范围收窄到本项目需要：
 *   · **只有 DepotDownloader 一个后端**，无 steamcmd、无依赖链、无 DB。
 *   · 下载产物 = 一个 WE 工程目录（含 `project.json`）。下载完成后把工作目录内容（跳过 DD 元数据
 *     `.DepotDownloader`）拷进壁纸库 `uploads/<itemId>/`，由既有的 `enumerateUploadsP` 自动登记成
 *     `up-dir-<itemId>` 条目（无需改 inventory，见 lib/inventory.js）。
 *
 * 不变量：
 *   · 任务状态机：queued → authenticating → downloading → installing → done | failed。
 *     状态迁移只在 `#run()` 里发生；进度来自 DD stdout 的 ` 99.66% /path` 行。
 *   · **run 代次（epoch）**：每次 `run()` 取一个单调递增的代次；`cancel()` / `fail()` /
 *     dispose / 下一次 `run()` 都会把它作废。`run()` 在登录态体检、安装这些新增的 `await`
 *     窗口回来之后必须先核对代次，才许写状态 / spawn / 收尾 —— 否则取消或卸载之后旧 run
 *     仍会起子进程，旧收尾还会删掉被 retry 接管的新 run 的工作目录（实测过的生命周期竞态）。
 *   · **并发闸**：同时在跑的下载任务数 ≤ `maxConcurrent`（默认 2），超出的停在 `queued` 排队，
 *     前一个结束后自动补位。
 *   · **登录隔离**：给子进程设 HOME/XDG/CFFIXED_USER_HOME 指向 `<pluginDataDir>/depotdl-home`，
 *     并把 cwd 也设到那里（DD 的 `account.config` 按相对 CWD 读写）。mac 必须用
 *     `CFFIXED_USER_HOME`（`HOME` 对 CoreFoundation 的路径解析无效）。
 *   · **Steam Guard**：DD 把验证码提示写在 stderr（无换行）；把「需要输入」暴露成任务的
 *     `guard` 字段，前端弹框回填，宿主把码写回子进程 stdin。
 *   · **凭据**存独立受限文件 `<pluginDataDir>/workshop-credentials.json`（0600），不进 config.json，
 *     避开 settings sanitize / 导出 / 诊断泄露。密码从不明文回传给前端（只回用户名）。
 *   · 卸载时 `dispose()` kill 全部在跑的子进程、清空排队任务与启动定时器，并清临时目录。
 *
 * 依赖可注入（spawnImpl / fs / fetch），便于离线单测。
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, lstatSync, realpathSync, writeFileSync, chmodSync, renameSync, appendFileSync, statSync, openSync, closeSync, readSync, promises as fsp } from 'node:fs';
import { join, relative, isAbsolute, resolve } from 'node:path';
import { createQrLogin } from './download-manager-qr.js';
import { StringDecoder } from 'node:string_decoder';
import { pluginDataDir } from './kernel/data-dir.js';
import { homeDir } from './depotdl.js';

const APP_ID = '431960';
/** DD 成功行：`Total downloaded: 1234 bytes (5678 bytes uncompressed) from 1 depots`。 */
const SUCCESS_RE = /(?:^|\n)\s*Total downloaded:\s*\d+ bytes/im;
/** DD 进度行：` 99.66% /path/to/file`（宽度 6 的百分比 + 路径；文件下完时打印，百分比是该 depot 累计未压缩字节占比）。 */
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
/** 单次任务总时长上限（ms）：防止持续重试连接不断重置空闲看门狗而永久占满并发槽。 */
const TASK_TOTAL_TIMEOUT_MS = 20 * 60 * 1000;
/** killChild 后等待子进程 close 事件的宽限期（ms）：到期强制归还并发槽，防句柄残留永久锁死队列。 */
const CLOSE_GRACE_MS = 7 * 1000;
/** 等用户填 Steam Guard 的上限：这段等待不该按「CDN 卡死」判死（ms）。 */
const GUARD_WAIT_MS = 5 * 60 * 1000;
/** 瞬态网络失败（如 A task was canceled. / Steam3 连接失败）自动重试上限与退避基准。 */
const MAX_AUTO_RETRIES = 2;
const AUTO_RETRY_BASE_DELAY_MS = 1500;
/** 活跃下载任务多久没有任何输出或新进度即标记「可能停滞」（仅提示，不中断任务；放宽到 45s 降低非 TTY 单大文件静默期误提示）。 */
const STALL_WARN_MS = 45 * 1000;
/** DD 进度行超过这么久没有再报到新字节，就把估算速率清零（ms）。 */
const SPEED_STALE_MS = 3 * 1000;
/** 两个 DD 进度报告之间至少间隔这么久才用来算瞬时速率（ms），避免极短间隔放大噪声。 */
const SPEED_MIN_DT_MS = 500;
/**
 * 「已下字节 / 估算速率」的口径（#595 实测修正）：
 *   · DD 在下载前就给每个文件 `SetLength` 预分配（`Pre-allocating`），之后原地写入、文件
 *     大小全程不变 —— 扫 workdir 体积只会拿到（恒定的）预分配总量，速率永远是 0。所以**不再**
 *     用 workdir 体积增量估算，真实口径只取 DD stdout：
 *       - `{pct}% path` 行：文件下完时打印，pct = 该 depot 累计已写入未压缩字节 / 总下载字节；
 *       - `Depot 431960 - Downloaded N bytes (M bytes uncompressed)`：depot 收尾的精确值。
 *     已下字节 = pct% × workdir 文件总大小（一次性有界扫描，跳过 `.DepotDownloader` 元数据）。
 */
const MAX_BYTE_SCAN_DEPTH = 16;
const MAX_BYTE_SCAN_ENTRIES = 20000;
/** DD depot 收尾行：`Depot 431960 - Downloaded 123 bytes (456 bytes uncompressed)`。 */
const DEPOT_DOWNLOADED_RE = /Depot\s+\d+\s+-\s*Downloaded\s+(\d+)\s+bytes(?:\s*\((\d+)\s+bytes uncompressed\))?/i;
/** install 阶段遇到 EBUSY/EPERM/EACCES（杀软/正在播放占用）时的退避重试间隔（ms）。 */
const INSTALL_RETRY_DELAYS_MS = [150, 400, 800, 1500];
const TRANSIENT_FAILURE_RE = /A task was canceled\.|TaskCanceledException|Could not connect to Steam|Connection to Steam failed|Request timed out|timed out/i;
// 注意：这里**不要**放 `Steam Guard|two.?factor|auth code` 这类交互提示词。交互提示会留在
// `t._buffer` 的历史尾部（登录成功后也不一定被冲掉），若在此判成不可重试，后续真正的瞬态网络
// 失败（如 `A task was canceled.`）会被整段历史里的 Guard 文案短路，既不自动重试，还会在
// `guessFailure` 里被误报成「Steam Guard 验证未完成」。真正没完成 Guard 的失败不会带瞬态错误行，
// 走不到自动重试分支，错误文案仍由 `guessFailure` 给出。
const NON_RETRYABLE_RE = /No subscription to app|InvalidPassword|Invalid Password|RateLimitExceeded|AccountLoginDeniedThrottle|Access token was rejected/i;
/** 单个流的未换行尾巴上限：防止无换行输出把 lineBufs 撑成无界内存与 O(n²) 正则扫描。 */
const MAX_LINE_BUF = 32 * 1024;
/**
 * 并发闸：同时在跑的 DepotDownloader 进程数上限。
 * 为什么必须有闸：用户连点多个条目时，多个 DD 会互相抢磁盘与带宽，还可能互顶同一个 Steam
 * 登录会话（DD 上游明写同账号并行实例会互相踢掉）。默认 2 —— 留一点并行度，又不至于把家用
 * 带宽和磁盘打满；`createDownloadManager({ maxConcurrent })` 可覆盖（守卫注入用）。
 */
const MAX_CONCURRENT_DOWNLOADS = 2;
// 已完任务的历史上限：任务对象（含最多 20k 字符的 DD 输出尾巴）若只增不减，
// 用几个月后 /downloads 的响应体会随历史线性增长。只淘汰**最旧的终态**任务，
// 进行中 / 排队中的不动，最近 50 条历史照常可见。
const TASK_HISTORY_MAX = 50;

function credentialsPath() { return join(pluginDataDir(), 'workshop-credentials.json'); }
function workRoot() { return join(pluginDataDir(), 'workshop-work'); }

// ── 凭据存储（独立受限文件）──────────────────────────────────────────────────

function readCredentials() {
  try {
    const raw = readFileSync(credentialsPath(), 'utf8');
    const o = JSON.parse(raw);
    if (o && typeof o.username === 'string') {
      // 旧 bug 写入的占位名（"steam-user"，不再写入）：
      // 它只是「DD 隔离存储里可能真有 token 文件」的信号，**是不是真有只有异步体检知道**。
      // ⚠️ 这里**不做同步全树遍历**：2 万条目实测同步段 520ms，而 /credentials 每 3s 轮询、
      //    run() 启动下载也会走到 —— 那正是本轮「登录态体检异步化」要消灭的现象。
      //    这里只把 token 事实标成「待定」（非枚举字段，不写回文件、不进 JSON），
      //    由异步调用点（credentialsStatus / run 的 tokenStorePresentP）补事实并组织文案。
      // username 仍要清空：token-only 凭据（username 空）下载靠 account.config 免密，
      // 否则 DD 会拿占位名反复登录，像「登录态失效」。
      const placeholder = o.username === 'steam-user';
      const policy = passwordPolicy();
      const legacy = typeof o.password === 'string' ? o.password : '';
      // 盘上此刻有没有密码（密文或旧明文）—— passwordSaved 只描述这个事实，不描述「能不能用」。
      let onDisk = Boolean(o.passwordEnc || legacy);

      // ① `never` 主动收敛：用户显式选了「永不保存」，系统就该真的做到「密码不落盘」。
      //    取舍（写在这里是因为它是**破坏性**动作）：这会删掉用户以前存下的凭据，而用户并没有
      //    逐条点「清除账号」。但 `never` 本身就是显式 opt-in 的策略名 —— 不收敛的话策略名
      //    不副实（用户设了 never 以为不落盘，盘上旧密文照样被解密使用，面板还毫无提示）。
      //    清除**必须记日志**，不能让一次删凭据静默发生。
      let purged = false;
      if (policy === 'never' && onDisk) { purged = purgeStoredPassword(o); if (purged) onDisk = false; }

      // ② 非 `auto` 一律**不读盘**。memory-only 的语义是「不落盘、进程内记住」，never 是
      //    「不落盘且不留」—— 两者都不该把盘上已有的密码（密文 **和** 明文）解出来用。
      //    连 unprotectSecret 都不调：它在 Windows 上要起 PowerShell、在 mac/linux 上要起
      //    security / secret-tool，为了一个策略明令不用的密码去阻塞宿主事件循环毫无道理。
      const dec = policy === 'auto' && o.passwordEnc ? secretUnprotect(o.passwordEnc, o.username) : '';
      const memPw = policy === 'memory-only' && _sessionPassword.username === o.username ? _sessionPassword.password : '';

      const cred = {
        // 占位名清空：token-only 凭据的 username 留空（buildArgs 见空名就不传 -username，
        // DD 直接用 account.config 免密；前端显示「已扫码登录」而非一个不存在的账号）。
        username: placeholder ? '' : o.username,
        password: policy === 'auto' ? (dec || legacy) : memPw,
        // 诚实：只回答「盘上还有没有密码」。`never` 清掉后 / 迁移重写摘掉后都必须是 false。
        passwordSaved: onDisk,
        // token 标记：新字段 `token`；兼容旧的 `hasToken`。
        token: Boolean(o.token || o.hasToken),
        verifiedAt: typeof o.verifiedAt === 'number' ? o.verifiedAt : 0,
        lastAuthError: typeof o.lastAuthError === 'string' ? o.lastAuthError : '',
      };
      // 「token 事实待异步体检」的标记：非枚举 ⇒ 不会被 `{ ...cred }` 写回凭据文件、
      // 不会进 JSON、也不会漏给前端状态。只给异步调用点用来决定「占位名凭据算不算数」。
      if (placeholder) Object.defineProperty(cred, '_tokenPending', { value: true, enumerable: false });
      // 旧文件是明文：读到后立刻原地加密重写（迁移），不留明文副本。
      // `never` 已在 ① 里清过，不重复写；其余策略照旧迁移（memory-only 下这次重写会把密码
      // 从盘上摘掉，所以 passwordSaved 要跟着**实际写下去的那份记录**走）。
      if (!purged && legacy && !o.passwordEnc) {
        try {
          const written = persistCredentials({ ...cred });
          cred.passwordSaved = Boolean(written && (written.passwordEnc || written.password));
        } catch { /* 迁移失败不影响本次使用 */ }
      }
      return cred;
    }
  } catch { /* none */ }
  return null;
}

/**
 * `never` 策略下把盘上已有的密码（密文 / 明文）连同系统密钥库条目一起清掉。
 * 返回 true = 盘上已经干净；false = 没清成（调用方据此让 passwordSaved 保持诚实）。
 */
function purgeStoredPassword(o) {
  // Keychain / Secret Service 里的条目清理统一交给 persistCredentials 的孤儿清理
  // （它读旧文件、比较最终 passwordEnc 后 secretForget）—— 这里不再自己 forget，
  // 否则 fake 后端 / 真实 Keychain 会被清两遍。
  try {
    // persistCredentials 在非 auto 策略下本来就会 `delete rec.passwordEnc` 并把 password 置空，
    // 这里只是把「读到的原始记录」原样交回去 —— username / token / verifiedAt 等一个都不动。
    persistCredentials({ ...o, password: '' });
    credLog('密码保存策略为 never：已清除本机保存的 Steam 密码（凭据文件 + 系统密钥库条目）', 'warn');
    return true;
  } catch (e) {
    credLog('密码保存策略为 never：清除本机已保存的 Steam 密码失败 — ' + (e && e.message), 'warn');
    return false;
  }
}

/**
 * 当前进程用户的 **SID 字符串**（`whoami /user`，进程令牌谁跑宿主就是谁）。
 * icacls 的授权主体必须用它，不能用用户名字符串：实测 icacls 把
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
 * 症状：被收紧的目录换成了用户指定的。lstat 不跟随链接。
 */
function isReparseTarget(p) {
  try {
    if (lstatSync(p).isSymbolicLink()) return true;
    // Windows 的 junction 在部分 Node/文件系统组合下 lstat **不**报 symlink（实测 Node 22.23 + 本机
    // 卷：isSymbolicLink()=false、isDirectory()=true）⇒ 只看 lstat 会让「链接不做收紧」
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
  // 文件级收紧只对**普通文件**做。若路径实际是目录（配置误写 / 未来重构），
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
 * 密码经 **stdin** 交给 `security -i`（批处理模式）。不要把明文放在 `-w` 参数里，
 * 命令执行的那一瞬间本机任何进程都能在 `ps` / 活动监视器里读到（同文件 Linux 的
 * secret-tool 也用 stdin 传密，两平台口径一致）。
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

/**
 * 新记录的 passwordEnc 是否仍指向旧记录的同一系统密钥库条目。
 * - keychain/keyring：比账号（同一账号 = `security -U` 原地更新，不是孤儿）。
 * - dpapi：密文在凭据文件里（无系统条目），覆盖写自然替换，无孤儿。
 * 返回 false 的调用方要对旧条目执行 forget。
 */
function refersSameSecret(prevEnc, rec) {
  if (!prevEnc || !rec || !rec.passwordEnc) return false;
  const a = prevEnc;
  const b = rec.passwordEnc;
  if (a.enc !== b.enc) return false;
  if (a.enc === 'keychain' || a.enc === 'keyring') return String(b.account || '') === String(a.account || '');
  return true;
}

/**
 * 加密后端（DPAPI / Keychain / Secret Service）的**可替换层**。
 *
 * 为什么需要这一层：判据要验「策略到底有没有去读盘上的密码」，而这件事在**加密后端不可用**的
 * 机器上从外部完全看不出区别 —— 沙箱禁 spawn 时 PowerShell / security / secret-tool 全起不来，
 * unprotectSecret 一律返回 ''，`auto` 与 `memory-only` 读出来的 password 都是空串。那种环境下
 * 只能靠读源码字符串来判，而本仓已多次实证：字符串判据咬不住「字面量还在、执行路径被改掉」。
 * 生产接线（lib/index.js）从不碰它，只有 test/verify-workshop.mjs 会注入。
 */
let _secretBackend = null;
// 解密结果按「密文内容 + 用户名」缓存：auto 策略下 readCredentials 会在 /credentials
// 状态、任务启动、认证回写等多条路径上被调用，每次都同步起一次 PowerShell 解 DPAPI
//（冷启动常见数百 ms）。密文变了（保存/迁移/清除）或测试换后端时缓存失效。
let _unprotectCache = null;
function secretProtect(plain, username) {
  const b = _secretBackend;
  return b && typeof b.protect === 'function' ? b.protect(plain, username) : protectSecret(plain, username);
}
function secretUnprotect(rec, username) {
  const key = rec && rec.passwordEnc ? JSON.stringify(rec.passwordEnc) + '\u0000' + String(username || '') : '';
  if (key && _unprotectCache && _unprotectCache.key === key) return _unprotectCache.value;
  const b = _secretBackend;
  const value = b && typeof b.unprotect === 'function' ? b.unprotect(rec, username) : unprotectSecret(rec, username);
  if (key) _unprotectCache = { key, value };
  return value;
}
function secretForget(rec, username) {
  const b = _secretBackend;
  if (b && typeof b.forget === 'function') { b.forget(rec, username); return; }
  forgetSecret(rec, username);
}

/**
 * 凭据面的日志出口。
 *
 * 为什么是模块级：readCredentials() 也会在路由轮询（credentialsStatus）里跑，那条路径拿不到
 * createDownloadManager 的 log —— 没有这个出口，「never 清除盘上已有密码」就会**静默**发生，
 * 而删用户凭据这件事恰恰是最需要留痕的。由 createDownloadManager({ log }) 注入。
 */
let _credLog = null;
function setCredLog(fn) { _credLog = typeof fn === 'function' ? fn : null; }
function credLog(msg, level) {
  if (typeof _credLog !== 'function') return;
  try { _credLog(msg, level || 'warn'); } catch { /* 日志失败不能反过来打断凭据收敛 */ }
}

/** 判据专用出口（与 __aclTestSeam 同族）：换加密后端 / 换日志出口，只给守卫用。 */
const __credTestSeam = Object.freeze({
  setSecretBackend(impl) { _secretBackend = impl && typeof impl === 'object' ? impl : null; _unprotectCache = null; },
  setLog(fn) { setCredLog(fn); },
});

/** 专用私有目录的权限收紧：非 Windows 用 0700；Windows 用 icacls 去掉继承、只授当前用户
 *  （授权带 `(OI)(CI)`，子项可继承）。
 *  为什么重要：Linux/macOS 上 DD 的 token（account.config）就落在 depotdl-home 里，
 *  只保护凭据文件而放着目录 0755，等于没保护。
 *  ⚠️ 只用于**专用私有目录**。对共享根（插件数据目录）用它会清掉子目录的继承权限。 */
function lockDownDir(dir, logFn) {
  // 链接 / junction 一律不收紧 —— icacls 与 chmod 都默认作用于目标。
  if (isReparseTarget(dir)) {
    if (typeof logFn === 'function') logFn('跳过数据目录收紧（是链接 / junction）：' + dir, 'warn');
    return;
  }
  try { mkdirSync(dir, { recursive: true }); } catch { /* 已存在 */ }
  // 建完必须是**目录**。同名文件 / 指向文件的路径会让下面的 icacls 落到错对象上。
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
  // 扫码会话连子进程都起不来（实测）。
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
  _unprotectCache = null;
  // ⚠️ 这里**绝不能**调 `lockDownDir(pluginDataDir())`：它会对整个插件数据目录执行
  // `icacls <dir> /inheritance:r /grant:r <user>:F`，把根目录改成「只有当前用户」，
  // 并让 uploads / depotdownloader / cache … 这些子目录**丢掉全部继承来的权限**
  // → 宿主随后自己都读不了它们（壁纸库存清空、下载工具显示未安装、上传写不进去）。
  // 凭据文件单独保护：落盘后由 `hardenCredentialFile()` 对**文件**做继承:r + 仅当前用户。
  // 目录可能还不存在（全新安装、第一次就保存凭据）——只确保它存在，不做任何权限收紧。
  try { mkdirSync(pluginDataDir(), { recursive: true }); } catch { /* 写文件时再报 */ }
  // 先记住旧文件引用的系统密钥库条目，供落盘前的孤儿清理使用（见 referSameSecret 下的说明）。
  let prevEnc = null;
  let prevUser = '';
  try {
    const prev = JSON.parse(readFileSync(credentialsPath(), 'utf8'));
    if (prev && prev.passwordEnc) { prevEnc = prev.passwordEnc; prevUser = prev.username; }
  } catch { /* 旧文件不存在 / 解析失败：无可清理 */ }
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
    const enc = secretProtect(rec.password, rec.username);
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
  // 孤儿凭据清理（放在加密**之后**，用最终 passwordEnc 判定）：如果旧文件引用过系统
  // 密钥库条目（keychain/keyring），而最终记录不再引用同一条 —— 例如 token 扫码凭据
  // 覆盖了密码凭据（writeTokenCredentials 摘掉 passwordEnc）、或策略切换把密文摘掉 ——
  // 旧条目不会自动消失，会在系统 Keychain / Secret Service 里留孤儿（clearCredentials
  // 读新文件也看不到它）。同账号原地更新（`security -U`）不算孤儿，保留。
  // 必须在**新凭据文件成功落盘之后**才删旧条目：先删再写若落盘失败（EPERM / 磁盘满），
  // 旧文件还在却已解不回密码——用户会保留一份假「已保存」凭据。
  const forgetOrphanSecret = () => {
    if (prevEnc && !refersSameSecret(prevEnc, rec)) {
      try { secretForget(prevEnc, prevUser); } catch { /* ignore */ }
    }
  };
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
      // 自愈（实测）：目标文件的 ACL 被 icacls 写坏（坏 ACE 谁都匹配不上）时，
      // 覆盖它必 EPERM。给目标追加当前用户 F 再重试一次；仍是 EPERM（如被杀毒短暂占用）
      // 才往外抛。追加用 *SID，不碰继承——其他用户依旧进不来。
      // 自愈路径同样只认普通文件：对目录 / 链接执行 /grant:r 会把 ACL 落到错对象上。
      if (e && e.code === 'EPERM' && isRegularFile(credentialsPath()) && currentSid()) {
        try {
          execFileSync('icacls', [credentialsPath(), '/grant:r', '*' + currentSid() + ':F'], { stdio: 'ignore', windowsHide: true });
          renameSync(tmp, credentialsPath());
          hardenCredentialFile(credentialsPath(), logFn);
          forgetOrphanSecret();
          return rec;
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
  // 返回**实际写下去的那份记录**：调用方要据此判断「盘上还有没有密码」
  // （auto 加密成功 ⇒ passwordEnc；加密不可用 fail-closed ⇒ 两者都没有）。
  forgetOrphanSecret();
  return rec;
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

/** 账密登录（可能经过 Steam Guard 2FA）成功后的凭据：保留用户名/密码（按策略保护）并记 token/已验证。 */
function writePasswordCredentials(username, password, logFn) {
  return persistCredentials({
    username: String(username || ''),
    password: String(password || ''),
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
  _unprotectCache = null;
  _sessionPassword = { username: '', password: '' };
  // 文件里若引用了 keychain/keyring 条目，一并清掉，别留孤儿凭据。
  try {
    const raw = JSON.parse(readFileSync(credentialsPath(), 'utf8'));
    if (raw) secretForget(raw.passwordEnc, raw.username);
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
// 会在 home 下摊开成千上万个 .NET IsolatedStorage 文件。**异步**遍历（`readdir` 而非
// `readdirSync`）让事件循环不被卡住 —— 实测 2 万条目的大树，同步版阻塞宿主 167ms、
// 异步版期间定时器照常触发 363 次。再加「访问条目上限」+「按 home 缓存 3s」，把代价压到
// 可忽略：真登录/登出会在这几秒内反映出来，轮询也不会重复走全树。
let _tokenPresenceCache = null; // { home, at, value }
const TOKEN_PRESENCE_TTL_MS = 3000;
const TOKEN_WALK_MAX_ENTRIES = 20000;
/** 测试接缝：守卫用它观测「一轮里真的扫了几次树」（TTL 缓存是否生效）。 */
let _tokenScanCount = 0;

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

/**
 * 同步版：**生产读取路径已不再用它**（`readCredentials()` 的占位名分支与 `run()` /
 * `credentialsStatus()` 全部改走异步版；这里只留给守卫做「同步会卡事件循环」的口径对照）。
 * 全仓唯一剩余的同步全树遍历是 `findAccountConfig()`（扫码链路要拿 account.config 路径，
 * 不是「有没有」），见 `lib/depotdl.js` 文件头「已知同步链残留」一节。
 */
function tokenStorePresent(home) {
  const now = Date.now();
  if (_tokenPresenceCache && _tokenPresenceCache.home === home
      && now - _tokenPresenceCache.at < TOKEN_PRESENCE_TTL_MS) {
    return _tokenPresenceCache.value;
  }
  _tokenScanCount += 1;
  const value = tokenRoots(home).some((root) => _tokenWalk(root));
  _tokenPresenceCache = { home, at: now, value };
  return value;
}

/**
 * 异步版：语义与 `tokenStorePresent` 逐字同口径（同样的根、同样的深度与条目上限、
 * 同样的 3s 缓存），只是遍历换成 `readdir` —— 扫描期间事件循环不被卡住。
 * @param {string} home
 * @returns {Promise<boolean>}
 */
async function tokenStorePresentP(home) {
  const now = Date.now();
  if (_tokenPresenceCache && _tokenPresenceCache.home === home
      && now - _tokenPresenceCache.at < TOKEN_PRESENCE_TTL_MS) {
    return _tokenPresenceCache.value;
  }
  _tokenScanCount += 1;
  let value = false;
  for (const root of tokenRoots(home)) {
    if (await _tokenWalkP(root)) { value = true; break; }
  }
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

/** `_tokenWalk` 的异步版：同一条纪律（深度 ≤ 12、条目 ≤ TOKEN_WALK_MAX_ENTRIES）。 */
async function _tokenWalkP(home) {
  const stack = [{ dir: home, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const { dir, depth } = stack.pop();
    if (depth > 12) continue;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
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
 * SteamKit 新版把 account.config 加密了（实测整文件密文），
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

/**
 * 给前端的凭据状态：configured（有凭据）+ username + hasToken（真实体检）；**永不回传密码**。
 *
 * 异步：令牌目录扫描（`tokenStorePresentP`）在登录过的机器上要遍历上万个文件，
 * 同步版会卡住宿主事件循环（实测 2 万条目阻塞 167ms）。调用点（`/credentials` 路由）
 * 已经改成 await，应答形状逐字不变。
 */
async function credentialsStatus() {
  let c = readCredentials();
  // 真实以 token 文件为准（体检隔离存储里有没有 account.config）。
  let tokenFilePresent = false;
  try { tokenFilePresent = await tokenStorePresentP(homeDir()); } catch { /* ignore */ }
  // 扫码遗留的占位名凭据：`readCredentials()` 已不再同步遍历，只标了「token 待定」——
  // 这里用异步体检结果补上，并保持旧口径：**真实 token 文件不在就当没有凭据**。
  if (c && c._tokenPending && !tokenFilePresent) c = null;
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

/**
 * 把 src 拷到 dest（保留目录结构）。**异步**：安装收尾跑在下载完成的 close 回调里，
 * 一张壁纸动辄几百上千个文件，同步 readdir + copyFile 会把宿主事件循环钉死
 * （下载轮询 / 扫码状态 / 别的请求全停）。
 *
 * 为什么不用 `fs.promises.cp`：cp 的语义与这里**不等价** ——
 *   · 它默认会把符号链接原样**建出来**（dereference:false），而这里必须**跳过**链接
 *     （下载产物来自工坊，作者可控目录结构，链接可能指向宿主任意可读路径）；
 *   · 遇到套接字 / FIFO 会抛 ERR_FS_CP_*，而这里对「既不是目录也不是普通文件」的条目
 *     一律静默跳过（安检那一步同样只放行普通文件 / 目录）。
 * 所以这里逐字保留同步版的分支与顺序，只把每个 I/O 换成 promises 版本。
 */
async function copyRecursive(src, dest) {
  // lstat 不跟随符号链接：下载产物来自工坊（作者可控其目录结构），符号链接可能指向
  // 宿主任意可读路径 ⇒ 一律跳过，避免把宿主文件拷进 uploads。
  const st = await fsp.lstat(src);
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    await fsp.mkdir(dest, { recursive: true });
    for (const name of await fsp.readdir(src)) {
      await copyRecursive(join(src, name), join(dest, name));
    }
  } else if (st.isFile()) {
    await fsp.mkdir(join(dest, '..'), { recursive: true });
    await fsp.copyFile(src, dest);
  }
}

/** DD 根级元数据目录（不是壁纸内容）。 */
function isDdMetadata(name) {
  return name === '.DepotDownloader' || name === 'steamapps' || name === 'depotdownloader' || name === 'DepotDownloader.log';
}

/**
 * 工坊包内**禁止出现**的原生可执行 / 系统脚本扩展名。
 *
 * 伪装 Scene 壁纸事件里，攻击者不再声明 `"type": "application"`，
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
      // 只有根级 DD 元数据目录才不是壁纸内容。子目录里同名项必须继续受检，
      // 否则 `sub/steamapps/evil.exe` / `sub/DepotDownloader.log` 会被安检整棵跳过，
      // 随后 copyRecursive 却无差别拷贝（见 install 的根级跳过与拷贝循环）。
      if (depth === 0 && isDdMetadata(entry)) continue;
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
 * createDownloadManager({ detectBin, getUploadDir, log, spawnImpl, fs, maxConcurrent })
 *   · detectBin()        → 当前 DepotDownloader 可执行文件路径（未装返回 null）
 *   · getUploadDir()     → 壁纸库目录（uploads）
 *   · maxConcurrent      → 同时在跑的下载任务上限（默认 2；非法值回落默认）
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

const posNum = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

const nonNegInt = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : fallback);

/** 有界递归统计目录字节数（跳过 DD 的 `.DepotDownloader` 元数据）；超限或读失败返回 `null`。 */
async function dirBytesBounded(dir, depth, state, maxEntries) {
  if (depth > MAX_BYTE_SCAN_DEPTH || state.entries >= maxEntries) return null;
  let names;
  try { names = await fsp.readdir(dir); } catch { return null; }
  let total = 0;
  for (let i = 0; i < names.length; i += 1) {
    if (state.entries >= maxEntries) return null;
    const name = names[i];
    if (depth === 0 && isDdMetadata(name)) continue;
    state.entries += 1;
    const full = join(dir, name);
    let st;
    try { st = await fsp.lstat(full); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      const sub = await dirBytesBounded(full, depth + 1, state, maxEntries);
      if (sub === null) return null;
      total += sub;
    } else if (st.isFile()) {
      total += st.size;
    }
  }
  return total;
}

function sleepCancelable(ms, t, ownsRun) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (t._abortRetry === finish) t._abortRetry = null;
      resolve(undefined);
    };
    const timer = setTimeout(finish, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
    t._abortRetry = finish;
    if (!ownsRun()) finish();
  });
}

function isRetryableFsErr(e) {
  const code = e && e.code;
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
}

function friendlyInstallError(e) {
  if (isRetryableFsErr(e)) {
    return new Error(`目标壁纸文件正被占用（${e.code}），请先切换或关闭该壁纸后重试；旧副本已保留`, { cause: e });
  }
  return e;
}

async function retryFsOpWithDelays(op, alive, delays) {
  let lastErr;
  for (let i = 0; i <= delays.length; i += 1) {
    try {
      return await op();
    } catch (e) {
      lastErr = e;
      if (!isRetryableFsErr(e) || i === delays.length) throw e;
      if (typeof alive === 'function' && !alive()) throw e;
      const delay = Number(delays[i]) || 0;
      if (delay > 0) await new Promise((resolve) => { const tm = setTimeout(resolve, delay); if (tm && typeof tm.unref === 'function') tm.unref(); });
      if (typeof alive === 'function' && !alive()) throw e;
    }
  }
  throw lastErr;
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

/**
 * 拼认证段 + 下载段。`-remember-password` 与 `-username` 同用时 DD 会记住刷新令牌，
 * 下次只给账号即可免密（对应 steamcmd 的缓存登录态）；`hasToken` 为真时**不再传 -password**，
 * 直接走缓存令牌 —— 否则每次下载都会重新登录（Steam Guard 弹一次就是这里没做好）。
 * `-loginid` 按任务区分，避免同账号并行实例互相顶掉会话（DD 上游 README 明写）。
 */
function buildArgs(itemId, workdir, cred, loginId, dlOpts) {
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
  if (dlOpts && dlOpts.maxDownloads > 0) {
    args.push('-max-downloads', String(dlOpts.maxDownloads));
  }
  if (dlOpts && dlOpts.cellId !== null && dlOpts.cellId !== undefined) {
    args.push('-cellid', String(dlOpts.cellId));
  }
  return args;
}

function effectiveMaxConcurrent(getOptions, maxConcurrent) {
  if (getOptions) {
    try {
      const raw = Number((getOptions() || {}).maxConcurrent);
      if (Number.isFinite(raw) && raw >= 1) return Math.min(8, Math.floor(raw));
    } catch { /* ignore */ }
  }
  return maxConcurrent;
}

function effectiveDownloadOpts(getOptions) {
  const out = { maxDownloads: 0, cellId: null };
  if (!getOptions) return out;
  try {
    const cfg = getOptions() || {};
    const md = Number(cfg.maxDownloads);
    if (Number.isFinite(md) && md >= 1 && md <= 64) out.maxDownloads = Math.floor(md);
    const rawCell = cfg.cellId;
    if (typeof rawCell === 'number' && Number.isInteger(rawCell) && rawCell >= 0 && rawCell <= 99999) {
      out.cellId = rawCell;
    } else if (typeof rawCell === 'string') {
      const s = rawCell.trim();
      if (/^\d{1,5}$/.test(s)) out.cellId = Number(s);
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * 把 DD 的累计进度百分比折算成「已下字节」并更新估算速率：
 *   · bytes = round(workdir 文件总大小 × pct%)（未压缩口径，与 DD 的 `{pct}%` 行同源）；
 *   · 第一个采样点只立基线（预分配后首个报告不当作瞬时增量，不产生虚高速率）；
 *   · 之后相邻两次报告按 Δbytes/Δt 差分；超过 `speedStaleMs` 没有新报告时快照里归零。
 */
function applyDdProgress(t, pct, now) {
  if (!Number.isFinite(pct) || pct < 0) return;
  t._progressPct = Math.max(t._progressPct || 0, Math.min(100, pct));
  if (!(t._dlTotalBytes > 0)) return;
  const bytes = Math.min(t._dlTotalBytes, Math.round((t._dlTotalBytes * t._progressPct) / 100));
  if (bytes > (t._downloadedBytes || 0)) t._downloadedBytes = bytes;
  if (t._rateSampleAt === 0) {
    t._rateSampleAt = now;
    t._rateSampleBytes = bytes;
    return;
  }
  const dt = now - t._rateSampleAt;
  const delta = bytes - t._rateSampleBytes;
  if (delta > 0 && dt >= SPEED_MIN_DT_MS) {
    t._speedBytesPerSec = Math.round((delta * 1000) / dt);
    t._speedAt = now;
    t._rateSampleAt = now;
    t._rateSampleBytes = bytes;
  }
}

/** 首次拿到 DD 进度行时做一次有界扫描，取 workdir 文件总大小作为百分比折算的基数；超限/读失败时不拿残缺值折算。 */
function ensureDlTotalScan(t, maxByteScanEntries) {
  if (t._dlTotalBytes > 0 || t._dlTotalScanInFlight || t._dlTotalScanDone) return;
  const workdir = t._workdir;
  const ownsRun = t._ownsRun;
  if (!workdir || typeof ownsRun !== 'function') return;
  t._dlTotalScanInFlight = true;
  dirBytesBounded(workdir, 0, { entries: 0 }, maxByteScanEntries).then((bytes) => {
    if (!ownsRun()) return;
    if (bytes === null) {
      t._dlTotalScanDone = true;
      return;
    }
    if (bytes > 0) {
      t._dlTotalScanDone = true;
      t._dlTotalBytes = bytes;
      applyDdProgress(t, t._progressPct || 0, Date.now());
    }
  }).catch(() => { /* 采样失败不影响下载 */ }).finally(() => {
    t._dlTotalScanInFlight = false;
  });
}

function isolatedEnvFor(home) {
  // 只继承**必要**的环境变量（PATH / 语言 / 代理 / Windows 系统基础变量），
  // 不把宿主全部 env（可能含令牌、密钥）泄漏给第三方二进制 DD。
  const keep = ['PATH', 'Path', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ',
    'SystemRoot', 'WINDIR', 'TEMP', 'TMP',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
    'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy'];
  const env = {};
  for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];
  env.HOME = home;
  env.XDG_DATA_HOME = join(home, '.local', 'share');
  if (process.platform === 'darwin') env.CFFIXED_USER_HOME = home;
  return { env, cwd: home };
}

function guessFailure(t, buffer) {
  // 已识别的错误优先（认证失败 / 保存登录态失败），避免再按关键词猜一次。
  if (t && t._authError) return t._authError;
  if (/Failed to authenticate/i.test(buffer)) return 'Steam 登录失败（详情见插件数据目录的 workshop-dd-debug.log）';
  if (/RateLimitExceeded|AccountLoginDeniedThrottle/i.test(buffer)) return 'Steam 暂时拒绝了登录（限流 AccountLoginDeniedThrottle）：请等 30–60 分钟或改用扫码登录';
  if (/No subscription to app/i.test(buffer)) return '该账号未拥有 Wallpaper Engine（下载需要拥有权限）';
  // 瞬态错误行先于历史提示词匹配：交互登录成功后 `_buffer` 里仍可能留有 Guard 提示，
  // 不能因此把真正的网络取消/连接失败误报成「Steam Guard 验证未完成」。
  if (/A task was canceled\.|TaskCanceledException/i.test(buffer)) return '网络请求被取消或超时（Steam 服务器或 CDN 无响应），可稍后重试';
  if (/Could not connect to Steam|Connection to Steam failed/i.test(buffer)) return '连接 Steam 服务器失败（网络波动或直连不稳定），请检查网络后重试';
  if (/Steam Guard|two.?factor|auth code/i.test(buffer)) return 'Steam Guard 验证未完成';
  if (/timeout|timed out/i.test(buffer)) return '下载超时';
  return '';
}

/** 把任务状态迁移/阶段事件发给可选的诊断回调；诊断本身失败不影响下载。 */
function emitDownloadDiag(onDiag, event, t, from, to, extra) {
  if (!onDiag) return;
  try {
    const now = Date.now();
    const base = {
      event,
      id: t.id,
      itemId: t.itemId,
      from: from || null,
      to: to || t.status,
      stage: t._stage || t.status,
      elapsedMs: Math.max(0, (t.finishedAt || now) - (t.startedAt || t.createdAt)),
      stageMs: t._stageStartedAt ? Math.max(0, now - t._stageStartedAt) : 0,
      attempt: t._attempt || 0,
    };
    onDiag(extra ? { ...base, ...extra } : base);
  } catch { /* 诊断失败不影响下载 */ }
}

/** 任务在等待队列里的 1-based 位置；不在排队或已取消返回 null。 */
function queuePosOf(t, waiting) {
  if (t.status !== 'queued') return null;
  let pos = 0;
  for (let i = 0; i < waiting.length; i += 1) {
    const w = waiting[i];
    if (!w || w.status !== 'queued') continue;
    pos += 1;
    if (w === t) return pos;
  }
  return null;
}

/** 对外任务快照（去掉内部闭包引用 / 子进程句柄）；时间与队位由调用方注入。 */
function publishDownloadTask(t, { waiting, stallWarnMs, speedStaleMs }) {
  const now = Date.now();
  const active = t.status === 'authenticating' || t.status === 'downloading';
  const stalled = active && !t.guard && t._lastActivityAt > 0 && (now - t._lastActivityAt >= stallWarnMs);
  // 速率只在最近一次 DD 进度报告还新鲜时对外暴露；长时间没有新报告或已结束一律 0。
  const freshSpeed = active && t._speedBytesPerSec > 0 && t._speedAt > 0 && (now - t._speedAt < speedStaleMs);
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
    queuePos: queuePosOf(t, waiting),
    stage: t._stage || t.status,
    stageStartedAt: t._stageStartedAt || t.startedAt || t.createdAt,
    elapsedMs: Math.max(0, (t.finishedAt || now) - (t.startedAt || t.createdAt)),
    downloadedBytes: Math.max(0, Math.round(t._downloadedBytes || 0)),
    speedBytesPerSec: freshSpeed ? Math.max(0, Math.round(t._speedBytesPerSec)) : 0,
    stalled,
    retryCount: t._attempt || 0,
  };
}

/** 新建排队任务记录；id / itemId / title / 时间戳由入队流程决定。 */
function createDownloadTaskRecord({ id, itemId, title, now }) {
  return {
    id,
    itemId,
    title,
    status: 'queued',
    progress: 0,
    errorCode: null,
    errorMsg: null,
    guard: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    _stage: 'queued',
    _stageStartedAt: now,
    _downloadedBytes: 0,
    _speedBytesPerSec: 0,
    _speedAt: 0,
    _rateSampleBytes: 0,
    _rateSampleAt: 0,
    _progressPct: 0,
    _dlTotalBytes: 0,
    _dlTotalScanInFlight: false,
    _dlTotalScanDone: false,
    _workdir: '',
    _ownsRun: null,
    _lastActivityAt: now,
    _attempt: 0,
    _child: null,
    _buffer: '',
    _idleTimer: null,
    _totalTimer: null,
    _onKill: null,
    _abortRetry: null,
    _lastPromptKey: '',
    _guardSince: 0,
    _guardAccumMs: 0,
    _fail: null,
    _scheduled: false,
  };
}

/** 手动重试前把任务恢复到排队态；保留任务 id/title 与创建时间，其余进度/门控状态清零。 */
function resetDownloadTaskForRetry(t) {
  t.progress = 0;
  t.errorCode = null;
  t.errorMsg = null;
  t.guard = null;
  t.finishedAt = null;
  t._downloadedBytes = 0;
  t._speedBytesPerSec = 0;
  t._speedAt = 0;
  t._rateSampleBytes = 0;
  t._rateSampleAt = 0;
  t._progressPct = 0;
  t._dlTotalBytes = 0;
  t._dlTotalScanInFlight = false;
  t._dlTotalScanDone = false;
  t._workdir = '';
  t._ownsRun = null;
  t._lastActivityAt = Date.now();
  t._attempt = 0;
  t._authError = '';
  t._lastPromptKey = '';
  t._guardSince = 0;
  t._guardAccumMs = 0;
}

/** 删除一个终态任务；进行中 / 排队中的任务不可删。 */
function removeDownloadTask(tasks, id) {
  const t = tasks.get(Number(id)) || null;
  if (!t) return false;
  if (t.status !== 'done' && t.status !== 'failed') return false;
  tasks.delete(t.id);
  return true;
}

/** 清空全部终态任务，返回删除数量。 */
function clearFinishedDownloadTasks(tasks) {
  let n = 0;
  for (const [id, t] of tasks) {
    if (t.status === 'done' || t.status === 'failed') { tasks.delete(id); n += 1; }
  }
  return n;
}

/** 终态历史超过 TASK_HISTORY_MAX 时淘汰最旧的（按 finishedAt；进行中/排队中的不动）。 */
function pruneDownloadTerminalTasks(tasks) {
  const terminal = [];
  for (const t of tasks.values()) {
    if (t.status === 'done' || t.status === 'failed') terminal.push(t);
  }
  if (terminal.length <= TASK_HISTORY_MAX) return;
  terminal.sort((a, b) => (a.finishedAt || 0) - (b.finishedAt || 0));
  for (let i = 0; i < terminal.length - TASK_HISTORY_MAX; i += 1) tasks.delete(terminal[i].id);
}

/** 结束一段 Guard 等待时把等待时长计入累计值；总超时按「总耗时 - 累计 Guard 等待」计算。 */
function endGuardWait(t) {
  if (t.guard && t._guardSince) {
    t._guardAccumMs = (t._guardAccumMs || 0) + Math.max(0, Date.now() - t._guardSince);
  }
  t._guardSince = 0;
}

/** 清理任务持有的子进程/定时器/凭据，并通知等待方；不改变任务状态。 */
function killChild(t) {
  t._ownsRun = null;
  t._workdir = '';
  if (t._idleTimer) { clearTimeout(t._idleTimer); t._idleTimer = null; }
  if (t._totalTimer) { clearTimeout(t._totalTimer); t._totalTimer = null; }
  if (typeof t._abortRetry === 'function') {
    const wake = t._abortRetry;
    t._abortRetry = null;
    try { wake(); } catch { /* ignore */ }
  }
  t._cred = null;
  const child = t._child;
  if (child && child.pid !== undefined) {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    // SIGKILL 兜底：DD 若忽略/延迟 SIGTERM，5s 后强杀，避免孤儿子进程残留。
    const k = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 5000);
    if (typeof k.unref === 'function') k.unref();
  }
  t._child = null;
  if (typeof t._onKill === 'function') {
    try { t._onKill(); } catch { /* ignore */ }
  }
}

/** 开始一轮 DD 尝试（含自动重试）前复位的任务字段；setStatus 由调用方注入。 */
function resetDownloadAttemptState(task, { activeCred, isRetry, attemptNum, setStatus }) {
  endGuardWait(task);
  task.guard = null;
  task._guardSince = 0;
  task._attempt = attemptNum || 0;
  task._downloadedBytes = 0;
  task._speedBytesPerSec = 0;
  task._speedAt = 0;
  task._rateSampleBytes = 0;
  task._rateSampleAt = 0;
  task._progressPct = 0;
  task._dlTotalBytes = 0;
  task._dlTotalScanInFlight = false;
  task._dlTotalScanDone = false;
  task._workdir = '';
  task._ownsRun = null;
  task._lastActivityAt = Date.now();
  if (isRetry) {
    task.progress = 0;
    setStatus(task, 'authenticating', 'authenticating');
  }
  // 密码只在内存里活到本次尝试的子进程结束（killChild 会清 task._cred，重试前按本代 cred 恢复）。
  task._cred = activeCred;
  task._pwSent = false;
  task._tokenMarked = false;
  task._authError = '';
  task._lastPromptKey = '';
}

/** 从一行 DD 输出识别交互提示类别；bad-code 优先于其它类别的同一行。 */
function ddPromptKey(text) {
  let key = '';
  if (EMAIL_RE.test(text)) key = 'email';
  else if (CODE_RE.test(text)) key = 'code';
  else if (MOBILE_RE.test(text)) key = 'mobile';
  else if (PASSWORD_RE.test(text)) key = 'password';
  if (BAD_CODE_RE.test(text)) key = 'bad-code';
  return key;
}

/** 把 DD 的真实登录失败行映射为用户可读文案；未命中返回空串。 */
function ddAuthFailureMessage(text) {
  const authFail = /Failed to authenticate with Steam: ([^\r\n]+)/i.exec(text);
  if (!authFail) return '';
  const detail = authFail[1].trim();
  if (/InvalidPassword|Invalid Password/i.test(detail)) {
    return 'Steam 账号或密码不正确';
  }
  if (/Failed to poll status with result FileNotFound/i.test(detail)) {
    return '二维码已过期（FileNotFound），请重新生成再扫一次';
  }
  if (/RateLimitExceeded|AccountLoginDeniedThrottle/i.test(detail)) {
    return 'Steam 暂时拒绝了登录（限流 AccountLoginDeniedThrottle）：短时间尝试过多，或加速器共享 IP 被限——等 30–60 分钟，或改用扫码登录';
  }
  if (/IsolatedStorage|isolated storage|隔离|存储区|初始化|store dir|Access|拒绝|denied/i.test(detail)) {
    return '登录后无法保存登录态（.NET IsolatedStorage 初始化失败）：' + detail;
  }
  return 'Steam 登录失败：' + detail;
}

/** 提交 Guard 验证码到任务子进程 stdin；endGuardWait / resetIdle 由调用方注入。 */
function submitDownloadGuard(t, code, { endGuardWait, resetIdle }) {
  if (!t._child || !t.guard) return false;
  const stdin = t._child.stdin;
  // stdin 已关闭（进程已退 / 管道断）时 .write 不抛而是异步 error ⇒ 先看 writable，
  // 否则会给前端一个假的「已提交」。
  if (!stdin || stdin.destroyed || stdin.writable === false) return false;
  try {
    stdin.write(String(code) + '\n');
    endGuardWait(t);
    t.guard = null;
    t._guardSince = 0;
    resetIdle(t);
    return true;
  } catch { return false; }
}

/** 重设任务空闲看门狗；等待 Guard 输入不计入空闲超时，超时交给注入的 fail。 */
function resetDownloadTaskIdle(t, { idleTimeoutMs, guardWaitMs, fail }) {
  if (t._idleTimer) { clearTimeout(t._idleTimer); t._idleTimer = null; }
  t._idleTimer = setTimeout(() => {
    if (t.status !== 'downloading' && t.status !== 'authenticating') return;
    // 等用户填 Steam Guard 时不算卡死：给 guardWaitMs 窗口，超了才算。
    if (t.guard) {
      if (!t._guardSince) t._guardSince = Date.now();
      if (Date.now() - t._guardSince < guardWaitMs) {
        resetDownloadTaskIdle(t, { idleTimeoutMs, guardWaitMs, fail });
        return;
      }
      fail(t, 'guard-timeout', '等待 Steam Guard 输入超时，请重新登录');
      return;
    }
    fail(t, 'idle-timeout', '下载长时间无响应（可能是 CDN 卡死），已中止');
  }, idleTimeoutMs);
  if (t._idleTimer && typeof t._idleTimer.unref === 'function') t._idleTimer.unref();
}

/** 重设任务总超时；按「总耗时 - 累计 Guard 等待」计算，fail 由调用方注入。 */
function armDownloadTotalTimeout(t, ownsRun, state, { totalTimeoutMs, fail }) {
  if (t._totalTimer) { clearTimeout(t._totalTimer); t._totalTimer = null; }
  if (!ownsRun()) return;
  const activeElapsed = (now) => {
    const guardWait = t.guard && t._guardSince ? Math.max(0, now - t._guardSince) : 0;
    return now - state.startedAt - (t._guardAccumMs || 0) - guardWait;
  };
  const tick = () => {
    t._totalTimer = null;
    if (!ownsRun()) return;
    if (t.status !== 'downloading' && t.status !== 'authenticating') return;
    const now = Date.now();
    if (activeElapsed(now) < totalTimeoutMs) {
      armDownloadTotalTimeout(t, ownsRun, state, { totalTimeoutMs, fail });
      return;
    }
    fail(t, 'total-timeout', '下载总耗时超过上限，已中止（请检查网络后重试）');
  };
  const wait = Math.max(0, totalTimeoutMs - activeElapsed(Date.now()));
  t._totalTimer = setTimeout(tick, wait);
  if (t._totalTimer && typeof t._totalTimer.unref === 'function') t._totalTimer.unref();
}

/** 把任务置为失败终态；状态、留痕、子进程清理与终态历史由注入依赖完成。 */
function failDownloadTask(t, code, msg, { setStatus, log, pruneTerminalTasks }) {
  if (t.status === 'failed') return;
  t.errorCode = code;
  t.errorMsg = msg;
  t.finishedAt = Date.now();
  setStatus(t, 'failed', 'failed', { errorCode: code });
  // 终态一旦落定就作废进行中的 run 代次：后续 await 窗口回来只做本代清理，不许再写状态。
  t._runEpoch = 0;
  recordDdDebug(t, code + ' ' + msg);
  killChild(t);
  log(`workshop download ${t.itemId} failed: ${code} ${msg}`, 'warn');
  pruneTerminalTasks();
}


function createDownloadManager(opts) {
  const o = opts || {};
  const detectBin = typeof o.detectBin === 'function' ? o.detectBin : () => null;
  const getUploadDir = typeof o.getUploadDir === 'function' ? o.getUploadDir : () => join(pluginDataDir(), 'uploads');
  const log = typeof o.log === 'function' ? o.log : () => {};
  // 凭据面的日志出口：readCredentials() 在 `never` 策略下会**删掉盘上已有的密码**，
  // 而它也会被路由轮询（credentialsStatus）调到 —— 那条路径拿不到本闭包的 log。
  // 不在这里注入的话，那次删除就是静默的。
  setCredLog(log);
  const spawnImpl = typeof o.spawnImpl === 'function' ? o.spawnImpl : spawn;
  // 非法值（0 / 负数 / 非数字）一律回落默认：一个永远排不满的队列会让所有任务停在 queued，
  // 用户看到的是「点了没反应」，比并发稍微大一点糟糕得多。
  const wantMax = Number(o.maxConcurrent);
  const maxConcurrent = Number.isFinite(wantMax) && wantMax >= 1 ? Math.floor(wantMax) : MAX_CONCURRENT_DOWNLOADS;
  const idleTimeoutMs = posNum(o.idleTimeoutMs, IDLE_TIMEOUT_MS);
  const guardWaitMs = posNum(o.guardWaitMs, GUARD_WAIT_MS);
  const totalTimeoutMs = posNum(o.totalTimeoutMs, TASK_TOTAL_TIMEOUT_MS);
  const closeGraceMs = posNum(o.closeGraceMs, CLOSE_GRACE_MS);
  const maxAutoRetries = nonNegInt(o.maxAutoRetries, MAX_AUTO_RETRIES);
  const retryDelayMs = nonNegInt(o.retryDelayMs, AUTO_RETRY_BASE_DELAY_MS);
  const stallWarnMs = posNum(o.stallWarnMs, STALL_WARN_MS);
  const speedStaleMs = posNum(o.speedStaleMs, SPEED_STALE_MS);
  const maxByteScanEntries = posNum(o.maxByteScanEntries, MAX_BYTE_SCAN_ENTRIES);
  const getOptions = typeof o.getOptions === 'function' ? o.getOptions : null;
  const onDiag = typeof o.onDiag === 'function' ? o.onDiag : null;
  const installRetryDelaysMs = Array.isArray(o.installRetryDelaysMs) ? o.installRetryDelaysMs : INSTALL_RETRY_DELAYS_MS;



  function emitDiag(event, t, from, to, extra) {
    emitDownloadDiag(onDiag, event, t, from, to, extra);
  }

  function setStage(t, nextStage, emitEvent) {
    const now = Date.now();
    if (t._stage === nextStage) return;
    const prevStage = t._stage || t.status;
    const prevStageMs = t._stageStartedAt ? Math.max(0, now - t._stageStartedAt) : 0;
    t._stage = nextStage;
    t._stageStartedAt = now;
    if (emitEvent) emitDiag('stage', t, prevStage, nextStage, { stageMs: prevStageMs });
  }

  function setStatus(t, nextStatus, nextStage, extra) {
    const prevStatus = t.status;
    const prevStageMs = t._stageStartedAt ? Math.max(0, Date.now() - t._stageStartedAt) : 0;
    t.status = nextStatus;
    t._stage = nextStage || nextStatus;
    t._stageStartedAt = Date.now();
    if (prevStatus !== nextStatus) {
      emitDiag('state', t, prevStatus, nextStatus, { stageMs: prevStageMs, ...(extra || {}) });
    }
  }

  /** id → task。 */
  const tasks = new Map();
  let nextId = 1;
  let installDirSeq = 0;

  // ── 并发闸 ────────────────────────────────────────────────────────────────
  /** 等空位的任务（FIFO）。dispose() 必须清空它：任务被移出 tasks 后状态仍是 queued。 */
  const waiting = [];
  let runningCount = 0;
  let disposed = false;
  let pumpTimer = null;
  /**
   * run 代次计数器。每次 `run()` 启动取一个**单调递增**的 epoch 并记在任务上；
   * `cancel()` / `fail()` / 新一次 `run()` 都会把它作废。`run()` 里新增的异步窗口
   * （登录态体检 await、安装 await）回来之后必须先看「本代还拥有这个任务吗」，
   * 否则 cancel / dispose / retry 之后旧 run 还会写状态、起子进程、杀新 run 的子进程、
   * 或删掉被新 run 接管的工作目录（实测过的生命周期竞态）。
   */
  let runSeq = 0;

  /**
   * 入闸：排队等空位，有空位就启动。
   * 启动一律推到 setTimeout(0)：run 里有同步的落盘 / 起子进程，入队应答得先回到前端。
   */
  function schedule(t) {
    if (disposed) return;
    // 同一任务不重复排队：cancel 之后 retry 会再进来一次，而它可能还留在队列里。
    if (!t._scheduled) { t._scheduled = true; waiting.push(t); }
    armPump();
  }

  function armPump() {
    if (disposed || pumpTimer) return;
    pumpTimer = setTimeout(() => { pumpTimer = null; pump(); }, 0);
  }

  function pump() {
    if (disposed) return;
    const cap = effectiveMaxConcurrent(getOptions, maxConcurrent);
    while (runningCount < cap && waiting.length) {
      const t = waiting.shift();
      t._scheduled = false;
      // 排队期间被 cancel 的任务到点也不许启动（run 入口还会再核一次状态）。
      if (t.status !== 'queued') continue;
      runningCount += 1;
      let p;
      try { p = run(t); } catch { p = null; }
      // run 是 async：detectBin / spawn 同步抛都会变成 rejection。catch 掉才不会有 unhandled
      // rejection，而名额**必须**在 finally 里归还 —— 少还一个，后面排队的任务全卡死。
      Promise.resolve(p)
        .catch(() => { /* 失败已经写进任务状态，这里只防 unhandled rejection */ })
        .finally(() => { runningCount -= 1; armPump(); });
    }
  }

  function meta() {
    let queued = 0;
    for (let i = 0; i < waiting.length; i += 1) {
      if (waiting[i] && waiting[i].status === 'queued') queued += 1;
    }
    return { running: runningCount, maxConcurrent: effectiveMaxConcurrent(getOptions, maxConcurrent), queued };
  }

  function pub(t) {
    return publishDownloadTask(t, { waiting, stallWarnMs, speedStaleMs });
  }

  function list() { return Array.from(tasks.values()).sort((a, b) => a.id - b.id).map(pub); }

  function enqueue(itemId, title) {
    // 硬校验：WE 创意工坊 id 是纯数字。拒绝其它形态（`../` 路径穿越、`-flag` 参数注入）。
    const idStr = String(itemId);
    if (!/^\d{1,20}$/.test(idStr)) {
      throw new Error('无效的 itemId');
    }
    // 同 itemId 已有排队/进行中任务时直接复用，避免连点造成双任务争抢同一目录与 Steam 会话。
    for (const existing of tasks.values()) {
      if (existing.itemId === idStr && existing.status !== 'done' && existing.status !== 'failed') {
        return existing.id;
      }
    }
    const now = Date.now();
    const task = createDownloadTaskRecord({ id: nextId++, itemId: idStr, title: title || idStr, now });
    tasks.set(task.id, task);
    emitDiag('state', task, null, 'queued');
    // 过并发闸再启动（见 schedule）：闸满就停在 queued 排队，前一个结束后自动补位。
    schedule(task);
    return task.id;
  }

  function getTask(id) { return tasks.get(Number(id)) || null; }

  function cancel(id) {
    const t = getTask(id);
    if (!t) return false;
    if (t.status === 'done' || t.status === 'failed') return false;
    t.errorCode = 'cancelled';
    t.errorMsg = '已取消';
    t.finishedAt = Date.now();
    setStatus(t, 'failed', 'failed', { errorCode: 'cancelled' });
    // 作废进行中的 run 代次：它在登录态体检 / 安装的 await 窗口回来时，必须看到「已被取消」，
    // 不许再把状态改回 authenticating/downloading/done，也不许再 spawn。
    t._runEpoch = 0;
    killChild(t);
    pruneTerminalTasks();
    return true;
  }

  function retry(id) {
    const t = getTask(id);
    if (!t || (t.status !== 'failed')) return false;
    // 同 itemId 已有新的活跃任务时拒绝重试旧失败记录，避免双任务并发写同一 uploads/<itemId>。
    for (const other of tasks.values()) {
      if (other !== t && other.itemId === t.itemId && other.status !== 'done' && other.status !== 'failed') {
        return false;
      }
    }
    resetDownloadTaskForRetry(t);
    setStatus(t, 'queued', 'queued');
    // 重试同样过闸：否则「取消一批再全部重试」就能把并发顶回无上限。
    schedule(t);
    return true;
  }

  function remove(id) {
    return removeDownloadTask(tasks, id);
  }

  function clearFinished() {
    return clearFinishedDownloadTasks(tasks);
  }

  /** 终态历史超过 TASK_HISTORY_MAX 时淘汰最旧的（按 finishedAt；进行中/排队中的不动）。 */
  function pruneTerminalTasks() {
    pruneDownloadTerminalTasks(tasks);
  }

  function submitGuard(id, code) {
    const t = getTask(id);
    if (!t) return false;
    return submitDownloadGuard(t, code, { endGuardWait, resetIdle });
  }

  function resetIdle(t) {
    resetDownloadTaskIdle(t, { idleTimeoutMs, guardWaitMs, fail });
  }

  function armTotalTimeout(t, ownsRun, state) {
    armDownloadTotalTimeout(t, ownsRun, state, { totalTimeoutMs, fail });
  }




  const retryFsOp = (op, alive) => retryFsOpWithDelays(op, alive, installRetryDelaysMs);


  function fail(t, code, msg) {
    failDownloadTask(t, code, msg, { setStatus, log, pruneTerminalTasks });
  }


  function isolatedEnv() {
    const home = homeDir();
    // token 会写进这里：先按 0700 / 仅当前用户收紧，再启动 DD。
    lockDownDir(home, log);
    return isolatedEnvFor(home);
  }

  /**
   * 安装：把 workdir 里下载的工程内容拷进 uploads/<itemId>。
   *
   * **异步**（A10）：删除旧目录 + 逐文件拷贝若用同步递归 I/O，会阻塞 DD 退出的 close
   * 回调里 —— 大壁纸能把宿主事件循环钉死好几秒。这里只把 I/O 换成 promises 版本，
   * 分支、顺序、错误文案与回退路径逐字不变。
   *
   * `stillAlive`：本代 run 是否还拥有任务（epoch 未作废、未 dispose）。安装跨多个 await 窗口，
   * 期间可能被 cancel / retry 接管 —— 每个窗口回来都复检，作废就**尽快收手**，不再往
   * `uploads/<itemId>` 里写（旧 run 的收尾由 close 回调按本代工作目录清理）。
   */
  async function install(t, workdir, stillAlive) {
    const alive = typeof stillAlive === 'function' ? stillAlive : () => true;
    const uploadDir = getUploadDir();
    await fsp.mkdir(uploadDir, { recursive: true });
    if (!alive()) return;
    // 纵深防御：itemId 已在入队/路由层做纯数字白名单校验，这里再核对 dest 确实落在
    // uploadDir 之内（双保险，防未来某条调用点绕过校验）。路径穿越会让 rm 递归删除
    // 任意目录 —— 必须挡在删除之前。
    const dest = join(uploadDir, String(t.itemId));
    const rel = relative(uploadDir, dest);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.split(/[\\/]/).indexOf('..') !== -1) {
      throw new Error('无效的下载目标路径');
    }
    const itemId = String(t.itemId);
    // 只清扫**同一个 itemId** 的点前缀残留，不动其它并行任务正在用的目录：
    //   · .we-stage-<itemId>-*：上次崩溃留下的暂存副本，直接清掉；
    //   · .we-backup-<itemId>-*：dest 缺失说明上次倒在了两次 rename 之间，先把备份恢复回 dest；
    //     dest 还在则说明是上次成功后没删干净的旧备份，清掉。
    // 这样即使旧格式按「itemId-taskId-gen」保存的备份，也不会被下一次同名 runTag 误删唯一旧副本。
    try {
      const names = await fsp.readdir(uploadDir);
      for (const name of names) {
        const isStage = name.startsWith(`.we-stage-${itemId}-`);
        const isBackup = name.startsWith(`.we-backup-${itemId}-`);
        if (!isStage && !isBackup) continue;
        const p = join(uploadDir, name);
        try {
          if (isBackup && !existsSync(dest)) {
            await retryFsOp(() => fsp.rename(p, dest));
            log(`workshop install recovered stale backup item=${itemId} dir=${name}`, 'warn');
          } else {
            await retryFsOp(() => fsp.rm(p, { recursive: true, force: true }));
          }
        } catch (e) {
          log(`workshop install stale artifact cleanup failed item=${itemId} dir=${p}: ${(e && e.message) || e}`, 'warn');
        }
      }
    } catch (e) {
      log(`workshop install stale artifact scan failed item=${itemId}: ${(e && e.message) || e}`, 'warn');
    }
    if (!alive()) return;
    // [security] 先安检、后动目标目录：拦截时上一次的完好副本仍在。
    inspectWorkdirBeforeInstall(workdir);
    // runTag 必须跨宿主重启也不撞名：task id / _runGen 每次重启都会从头开始，旧格式的
    // `.we-backup-<itemId>-1-1` 会被下一次同 itemId 安装当成自己的路径先删掉。
    const runTag = `${itemId}-${t.id}-${t._runGen || 1}-${process.pid}-${Date.now().toString(36)}-${++installDirSeq}`;
    // 暂存与备份目录放在 uploadDir 同级且以 '.' 开头（enumerateUploadsP 与 wallpaper-scan 均忽略点前缀），
    // 确保与 dest 同卷可原子 rename，避免 489 MB 双倍写入及非原子删旧导致的 EBUSY 丢失。
    const stageDir = join(uploadDir, `.we-stage-${runTag}`);
    const backupDir = join(uploadDir, `.we-backup-${runTag}`);
    let backedUp = false;
    let swapped = false;
    let installError = null;
    let rollbackError = null;
    const cleanupDir = async (dir, label) => {
      try { await retryFsOp(() => fsp.rm(dir, { recursive: true, force: true })); }
      catch (e) { log(`workshop install ${label} cleanup failed item=${itemId} dir=${dir}: ${(e && e.message) || e}`, 'warn'); }
    };
    try {
      await cleanupDir(stageDir, 'stage');
      await cleanupDir(backupDir, 'backup');
      if (!alive()) return;
      await fsp.mkdir(stageDir, { recursive: true });
      let entries;
      try { entries = await fsp.readdir(workdir); } catch { throw new Error('未找到下载产物'); }
      let fileCount = 0;
      for (const name of entries) {
        if (isDdMetadata(name)) continue;
        const src = join(workdir, name);
        const dst = join(stageDir, name);
        try {
          await retryFsOp(() => fsp.rename(src, dst), alive);
        } catch (e) {
          if (e && e.code === 'EXDEV') {
            await retryFsOp(() => copyRecursive(src, dst), alive);
          } else {
            throw friendlyInstallError(e);
          }
        }
        fileCount += 1;
        if (!alive()) return;
      }
      if (fileCount === 0) throw new Error('下载产物为空（可能不是有效的壁纸工程）');
      if (!existsSync(join(stageDir, 'project.json'))) {
        throw new Error('下载内容不是 Wallpaper Engine 工程（缺少 project.json）');
      }
      if (!alive()) return;
      if (existsSync(dest)) {
        try {
          await retryFsOp(() => fsp.rename(dest, backupDir), alive);
          backedUp = true;
        } catch (e) {
          throw friendlyInstallError(e);
        }
      }
      if (!alive()) return;
      try {
        await retryFsOp(() => fsp.rename(stageDir, dest));
        swapped = true;
      } catch (e) {
        throw friendlyInstallError(e);
      }
    } catch (e) {
      installError = e;
    } finally {
      if (backedUp && !swapped) {
        try { await retryFsOp(() => fsp.rename(backupDir, dest)); }
        catch (e) {
          rollbackError = e;
          log(`workshop install rollback failed item=${itemId} backup=${backupDir}: ${(e && e.message) || e}`, 'warn');
        }
      }
      if (swapped && backedUp) {
        await cleanupDir(backupDir, 'backup');
      }
      if (!swapped) {
        await cleanupDir(stageDir, 'stage');
      }
    }
    if (installError) {
      if (rollbackError) {
        const cause = installError;
        const extra = `；旧壁纸回滚失败（${(rollbackError && rollbackError.message) || rollbackError}），旧副本保留在 ${backupDir}`;
        throw new Error(`${(cause && cause.message) || cause}${extra}`, { cause });
      }
      throw installError;
    }
  }

  async function run(t) {
    if (disposed || t.status !== 'queued') return;
    // 本次 run 的代次：后面的异步窗口（登录态体检 / 安装）回来都要用它核对「还归我管吗」。
    const epoch = ++runSeq;
    t._runEpoch = epoch;
    /** 本代 run 是否仍拥有这个任务（未 dispose、未被 cancel/fail/retry 作废）。 */
    const ownsRun = () => !disposed && t._runEpoch === epoch;
    const bin = detectBin();
    if (!bin) {
      fail(t, 'tool-missing', '未找到 DepotDownloader，请先在创意工坊页引导下载');
      return;
    }
    let cred = readCredentials();
    // ⚠️ 这版 DepotDownloader 不给 -username 会**退化为匿名登录**（匿名账号没有 WE 授权，
    // 实测 "App 431960 is not available from this account"）——账号名必须在场。
    if (!cred || !cred.username) {
      let tokenBacked = false;
      try { tokenBacked = await tokenStorePresentP(homeDir()); } catch { /* ignore */ }
      // 体检是本 run 的 await 窗口：期间可能被 cancel / dispose 接管 —— 那时不许再写状态
      // （尤其不能把 cancelled 覆盖成 auth-required 或别的终态）。
      if (!ownsRun()) return;
      fail(t, 'auth-required', tokenBacked
        ? '登录令牌在但未记录到账号名（旧版扫码遗留），请重新扫码登录一次，账号名会被自动记住'
        : '需要先登录 Steam（可扫码登录）');
      return;
    }
    // 以真实令牌文件为准体检登录态：令牌在 → 免密（token），否则回退带密码重登一次。
    try { if (await tokenStorePresentP(homeDir())) cred = { ...cred, token: true }; } catch { /* ignore */ }
    // ⚠️ 本块新增的 await 窗口：cancel()（把状态置 failed/cancelled）与 dispose() 都可以在
    //    体检期间发生。回来必须复核「本代还拥有任务且仍在 queued」—— 否则会照旧 spawn：
    //    前端显示已取消/插件已卸载，可子进程还是起来了（实测过的生命周期竞态）。
    if (!ownsRun() || t.status !== 'queued') return;
    t.startedAt = Date.now();
    t._lastActivityAt = t.startedAt;
    setStatus(t, 'authenticating', 'authenticating');

    // 总超时按「本次 run 的活跃耗时」计算：跨自动重试只有一份预算；等待用户 Guard 的时间不计入。
    t._guardAccumMs = 0;
    const totalState = { startedAt: Date.now() };
    armTotalTimeout(t, ownsRun, totalState);
    for (let attempt = 0; attempt <= maxAutoRetries; attempt += 1) {
      if (!ownsRun()) return;
      if (attempt > 0) {
        log(`workshop download ${t.itemId} transient failure, auto-retry ${attempt}/${maxAutoRetries}`, 'warn');
        emitDiag('retry', t, t.status, 'queued', { attempt, reason: 'transient' });
        await sleepCancelable(retryDelayMs * attempt, t, ownsRun);
        if (!ownsRun()) return;
      }
      // 进入本轮前已核对 ownsRun() 代次，本函数体纯同步无 await，不会与其它 run 交错写回。
      resetDownloadAttemptState(t, {
        activeCred: cred, isRetry: attempt > 0, attemptNum: attempt, setStatus,
      });
      // 独立工作目录，并行任务与每次重试各代一个目录：旧 run 收尾的 rm(workdir) 只删自己那一代。
      t._runGen = (t._runGen || 0) + 1;
      const workdir = join(workRoot(), 'task-' + t.id + (t._runGen > 1 ? '-r' + t._runGen : ''));
      try { rmSync(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
      mkdirSync(workdir, { recursive: true });
      t._workdir = workdir;
      t._ownsRun = ownsRun;

      let child;
      try {
        const { env, cwd } = isolatedEnv();
        child = spawnImpl(bin, buildArgs(t.itemId, workdir, cred, t.id, effectiveDownloadOpts(getOptions)), { env, cwd });
      } catch (e) {
        try { await fsp.rm(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
        fail(t, 'spawn', `启动 DepotDownloader 失败：${e.message}`);
        return;
      }
      t._child = child;
      t._buffer = '';
      resetIdle(t);

      // 按流做 UTF-8 解码 + 行缓冲：跨 chunk 切开的进度/认证/成功行不再漏匹配；
      // 未换行的交互提示（Steam Guard / 密码）在尾巴上即时检测。
      const decoders = { stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8') };
      const lineBufs = { stdout: '', stderr: '' };
      const feedStream = (key, chunk) => {
        if (!ownsRun()) return;
        resetIdle(t);
        const decoded = decoders[key].write(chunk);
        t._buffer += decoded;
        if (t._buffer.length > 20000) t._buffer = t._buffer.slice(-10000);
        const combined = lineBufs[key] + decoded;
        const parts = combined.split(/\r?\n/);
        lineBufs[key] = parts.pop() || '';
        if (lineBufs[key].length > MAX_LINE_BUF) lineBufs[key] = lineBufs[key].slice(-MAX_LINE_BUF);
        for (let i = 0; i < parts.length; i += 1) {
          if (parts[i]) processOutput(t, parts[i]);
        }
        if (lineBufs[key]) processPrompt(t, lineBufs[key]);
      };
      const flushStreams = () => {
        for (const key of ['stdout', 'stderr']) {
          const tail = lineBufs[key] + decoders[key].end();
          lineBufs[key] = '';
          if (tail) {
            t._buffer += tail;
            if (t._buffer.length > 20000) t._buffer = t._buffer.slice(-10000);
            processOutput(t, tail);
          }
        }
      };
      if (child.stdout) child.stdout.on('data', (chunk) => feedStream('stdout', chunk));
      if (child.stderr) child.stderr.on('data', (chunk) => feedStream('stderr', chunk));

      let shouldRetry = false;
      await new Promise((resolve) => {
        let settled = false;
        let graceTimer = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; }
          if (t._onKill === onKill) t._onKill = null;
          resolve(undefined);
        };
        const onKill = () => {
          if (settled || graceTimer) return;
          // 句柄残留导致子进程 close 迟迟不到时，宽限期到即强制释放并发槽，避免永久卡在排队中。
          graceTimer = setTimeout(() => {
            log(`workshop download ${t.itemId} close grace expired, releasing slot`, 'warn');
            emitDiag('close-grace', t, t.status, t.status, { reason: 'close-grace-expired' });
            finish();
          }, closeGraceMs);
          if (graceTimer && typeof graceTimer.unref === 'function') graceTimer.unref();
        };
        t._onKill = onKill;

        child.on('error', async (e) => {
          if (ownsRun()) fail(t, 'spawn', `DepotDownloader 进程错误：${e.message || e}`);
          try { await fsp.rm(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
          finish();
        });
        child.on('close', async (code) => {
          try {
            if (!ownsRun() || t.status === 'failed') {
              finish();
              return;
            }
            flushStreams();
            if (!ownsRun() || t.status === 'failed') {
              finish();
              return;
            }
            const crashed = /Unhandled exception|Stack trace from the previous location/i.test(t._buffer);
            if (code === 0 && !crashed) {
              t.progress = 96;
              setStatus(t, 'installing', 'installing');
              try {
                await install(t, workdir, ownsRun);
                if (ownsRun() && t.status === 'installing') {
                  t.progress = 100;
                  t.finishedAt = Date.now();
                  t._speedBytesPerSec = 0;
                  setStatus(t, 'done', 'done');
                  markAuthResult(true);
                  pruneTerminalTasks();
                }
              } catch (e) {
                if (ownsRun()) fail(t, 'install', e.message || String(e));
              }
            } else if (!crashed && !t._authError
              && !NON_RETRYABLE_RE.test(t._buffer)
              && TRANSIENT_FAILURE_RE.test(t._buffer)
              && attempt < maxAutoRetries
              && ownsRun()) {
              shouldRetry = true;
            } else {
              const msg = crashed
                ? 'DepotDownloader 在下载中崩溃（常见原因：网络/CDN 中断），已中止并清理半截文件'
                : (guessFailure(t, t._buffer) || `DepotDownloader 退出码 ${code}`);
              if (ownsRun()) fail(t, 'download-failed', msg);
            }
          } catch (e) {
            if (ownsRun()) fail(t, 'internal', e && e.message ? e.message : String(e));
          } finally {
            if (t._child === child) killChild(t);
            try { await fsp.rm(workdir, { recursive: true, force: true }); } catch { /* ignore */ }
            finish();
          }
        });
      });

      if (!shouldRetry) return;
      armTotalTimeout(t, ownsRun, totalState);
    }
  }

  function processPrompt(t, text) {
    // Steam Guard / 密码提示（DD 输出时可能不带换行，需在行缓冲尾巴上即时匹配；同段文案只处理一次）。
    const key = ddPromptKey(text);
    if (!key || (key !== 'bad-code' && t._lastPromptKey === key)) return;
    t._lastPromptKey = key;

    if (key === 'email') {
      t.guard = { kind: 'email', message: 'Steam 已向你的邮箱发送验证码，请填入' };
    } else if (key === 'code') {
      t.guard = { kind: 'code', message: '请输入 Steam Guard 验证码' };
    } else if (key === 'mobile') {
      t.guard = { kind: 'mobile', message: '请在 Steam 手机 App 上确认登录' };
    } else if (key === 'password') {
      // DD 回头要密码（缓存 token 过期 / 换了账号）。若存了密码，直接从 stdin 喂一次；
      // 没密码（纯 token 凭据）就判失败提示重新登录，而不是挂个前端填不了的 guard 等到超时。
      const pw = t._cred && t._cred.password;
      if (pw && !t._pwSent && t._child && t._child.stdin && t._child.stdin.writable) {
        try {
          t._child.stdin.write(pw + '\n');
          t._pwSent = true;
          endGuardWait(t);
          t.guard = null;
          t._guardSince = 0;
        } catch {
          t.guard = { kind: 'password', message: '需要 Steam 账号密码（登录态已失效）' };
        }
      } else {
        try {
          const c = readCredentials();
          if (c && c.token) writeCredentials(c.username, c.password || '', log, false);
        } catch { /* ignore */ }
        fail(t, 'auth-required', 'Steam 登录态已失效，请到「登录 Steam 账号」重新扫码或输入密码后再下载');
        return;
      }
    } else if (key === 'bad-code') {
      t.guard = { kind: 'code', message: '验证码不正确，请重新输入' };
    }
    t._guardSince = t.guard ? (t._guardSince || Date.now()) : 0;
  }

  function processOutput(t, text) {
    resetIdle(t);
    t._lastActivityAt = Date.now();
    // 细粒度阶段识别（仅用于展示与诊断，不改变状态机主干）。
    if (/Connecting to Steam3/i.test(text) && t.status === 'authenticating') {
      setStage(t, 'connecting', true);
    } else if (/Logging .* into Steam3/i.test(text) && t.status === 'authenticating') {
      setStage(t, 'logging-in', true);
    } else if (/Downloading depot .* manifest|Got manifest request code/i.test(text)) {
      setStage(t, 'manifest', true);
    } else if (/Pre-allocating\s+/i.test(text)) {
      // 预分配只是把文件撑到最终大小；进度/速率口径不从这里取体积（否则会把预分配量当已下载）。
      setStage(t, 'preallocating', true);
    }
    // depot 收尾行：`Depot 431960 - Downloaded N bytes (M bytes uncompressed)` —— 精确值，取未压缩口径。
    const dep = DEPOT_DOWNLOADED_RE.exec(text);
    if (dep) {
      const n = Number(dep[2] || dep[1]);
      if (Number.isFinite(n) && n > (t._downloadedBytes || 0)) t._downloadedBytes = n;
    }
    // 进度行：`{pct}% path` —— pct 是该 depot 累计已写入未压缩字节 / completeDownloadSize。
    const pm = PROGRESS_RE.exec(text);
    if (pm) {
      const pct = parseFloat(pm[1]);
      // 映射到 10–90 展示区间（真正的完成仍以退出码为准）；单调不减，避免迟到的小百分比把进度拉回。
      t.progress = Math.max(t.progress, Math.min(90, 10 + pct * 0.8));
      if (t.status === 'authenticating') setStatus(t, 'downloading', 'downloading');
      else setStage(t, 'downloading', true);
      ensureDlTotalScan(t, maxByteScanEntries);
      applyDdProgress(t, pct, Date.now());
    }
    // 登录成功（DD 会打 "Got N licenses for account!"）⇒ 令牌已写盘，落 hasToken 标记：
    // 之后的下载只给账号 + -remember-password 即可免密，不再每次重新登录。
    if (/Got \d+ licenses for account!/i.test(text)) {
      if (t.status === 'authenticating') setStatus(t, 'downloading', 'downloading');
      if (!t._tokenMarked) {
        t._tokenMarked = true;
        try {
          const c = readCredentials();
          if (c && c.username && !c.token) {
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
    // Steam Guard / 密码交互（完整行里再跑一次，并允许下一条提示重新触发）
    processPrompt(t, text);
    // 一行处理完就清掉去重键：密码提示也要清，否则同一次 run 里第二次密码提示会被永久去重。
    t._lastPromptKey = '';
    if (t.status === 'failed') return;

    // 真实登录结果：区分「密码错」与「登录后保存登录态失败」。
    const authFailure = ddAuthFailureMessage(text);
    if (authFailure) {
      t._authError = authFailure;
      markAuthResult(false, t._authError);
    } else if (/Logged On|Successfully logged|Logged on as/i.test(text)) {
      markAuthResult(true);
    }
  }


  function dispose() {
    // 先关闸再杀进程：排队中的任务此后不会再被调度（只清 tasks 挡不住 —— 它们的状态还是
    // queued，到点照样会被启动），启动定时器也必须一并清掉，否则卸载后还会冒出一个子进程。
    disposed = true;
    waiting.length = 0;
    if (pumpTimer) { clearTimeout(pumpTimer); pumpTimer = null; }
    try { qrLoginCancel(); } catch { /* ignore */ }
    try { pwLoginCancel(); } catch { /* ignore */ }
    for (const t of tasks.values()) killChild(t);
    tasks.clear();
    try { rmSync(workRoot(), { recursive: true, force: true }); } catch { /* ignore */ }
  }

  // ── 扫码登录（DD 原生 -qr）整族已搬到 lib/download-manager-qr.js ──────────────
  // 会话状态、截码、自动重试、TTL 自愈与控制台登录连同注释逐字搬走；这里只装配。
  // 传进去的是本闭包能看见的东西：可注入依赖（detectBin / spawnImpl / log）、任务机能力
  // （guessFailure / isolatedEnv）与模块级常量/工具 —— 新模块不 import 本文件，
  // 避免循环依赖；四个入口的名字与返回对象上的键逐字不变。
  const { qrLoginStart, qrLoginStatus, qrLoginCancel, qrConsoleStart,
    pwLoginStart, pwLoginStatus, pwLoginSubmitGuard, pwLoginCancel } = createQrLogin({
    detectBin, guessFailure, isolatedEnv, log, spawnImpl,
    // `_tokenPresenceCache` 是模块级 `let`（下面 tokenStorePresent 的缓存）：登录成功要清它，
    // 但跨模块赋值会变成给别人的局部常量赋值 ⇒ 只能由这一侧提供清除动作。
    clearTokenPresence: () => { _tokenPresenceCache = null; },
    APP_ID, extractQrBlock, findAccountConfig, homeDir, normalizeQrText,
    pluginDataDir, readAccountNameFromConfig, readConsoleUsername, usernameFromQrBuffer,
    workRoot, writeTokenCredentials, writePasswordCredentials,
  });

  return { enqueue, list, meta, cancel, retry, submitGuard, remove, clearFinished, dispose,
    qrLoginStart, qrLoginStatus, qrLoginCancel, qrConsoleStart,
    pwLoginStart, pwLoginStatus, pwLoginSubmitGuard, pwLoginCancel };
}

/**
 * 令牌扫描的测试接缝（**只为守卫存在**，生产调用点不用它）。
 *
 * 为什么需要：判据要量「一轮扫描期间事件循环还能不能转」—— 那是外部可观察的事实，
 * 但要断言「3s TTL 内第二次调用没有重扫」就得能数扫描次数。字面量判据（读源码里是
 * `readdir` 还是 `readdirSync`）在变异下照样在，咬不住。
 */
const __tokenWalkTestSeam = {
  tokenStorePresentP,
  tokenStorePresentSync: tokenStorePresent,
  resetTokenPresenceCache: () => { _tokenPresenceCache = null; _tokenScanCount = 0; },
  get scanCount() { return _tokenScanCount; },
};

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
  __credTestSeam,
  __tokenWalkTestSeam,
};
