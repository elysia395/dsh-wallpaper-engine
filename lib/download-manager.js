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
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, lstatSync, writeFileSync, chmodSync, copyFileSync, renameSync, appendFileSync, statSync } from 'node:fs';
import { join, relative, isAbsolute } from 'node:path';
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
    if (o && typeof o.username === 'string' && typeof o.password === 'string') return o;
  } catch { /* none */ }
  return null;
}

/**
 * Windows 上 0600 无效（POSIX 模式位不映射到 ACL）：用 icacls 去掉继承、只授权当前用户。
 * 失败不致命（记日志继续）—— 至少文件不再对 Users 组可读。
 */
function hardenCredentialFile(file, logFn) {
  if (process.platform !== 'win32') return;
  const user = process.env.USERNAME || '';
  if (!user) return;
  try {
    execFileSync('icacls', [file, '/inheritance:r', '/grant:r', user + ':F'], { stdio: 'ignore', windowsHide: true });
  } catch (e) {
    if (typeof logFn === 'function') logFn('icacls credentials failed: ' + (e && e.message), 'warn');
  }
}

function persistCredentials(obj, logFn) {
  const dir = pluginDataDir();
  mkdirSync(dir, { recursive: true });
  const body = JSON.stringify(obj);
  // 原子写：先写 0600 临时文件再 rename 覆盖 —— 避免「已存在文件沿用旧 mode」的窗口
  // （Node 的 writeFileSync mode 只在新建时生效）。
  const tmp = credentialsPath() + '.' + process.pid + '.tmp';
  try {
    writeFileSync(tmp, body, { mode: 0o600 });
    try { chmodSync(tmp, 0o600); } catch (e) { if (typeof logFn === 'function') logFn('chmod credential tmp failed: ' + (e && e.message), 'warn'); }
    renameSync(tmp, credentialsPath());
    hardenCredentialFile(credentialsPath(), logFn);
  } catch (e) {
    try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
    throw e;
  }
}

function writeCredentials(username, password, logFn) {
  // 保存新账号 ≠ 登录成功：verifiedAt 清零，等下一次真实登录/下载结果回填。
  persistCredentials({ username: String(username || ''), password: String(password || ''), token: false, verifiedAt: 0, lastAuthError: '' }, logFn);
}

/** 扫码登录成功后保存「只带 token」的凭据（DD 会把 refresh token 存在自己的隔离存储里）。 */
function writeTokenCredentials(username, logFn) {
  persistCredentials({ username: String(username || ''), password: '', token: true, verifiedAt: Date.now(), lastAuthError: '' }, logFn);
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
  try { rmSync(credentialsPath(), { force: true }); } catch { /* ignore */ }
}

/** 给前端的凭据状态；**永不回传密码**。「有文件」≠「登录成功」，两者分开报。 */
function credentialsStatus() {
  const c = readCredentials();
  return {
    configured: Boolean(c),
    username: c ? c.username : '',
    // verified 只在真实登录成功 / 下载成功后置位。
    verified: Boolean(c && c.verifiedAt),
    token: Boolean(c && c.token),
    verifiedAt: c && c.verifiedAt ? Number(c.verifiedAt) : 0,
    lastError: c && c.lastAuthError ? String(c.lastAuthError) : '',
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

// ── 工厂：任务管理器 ─────────────────────────────────────────────────────────

/**
 * createDownloadManager({ detectBin, getUploadDir, log, spawnImpl, fs })
 *   · detectBin()        → 当前 DepotDownloader 可执行文件路径（未装返回 null）
 *   · getUploadDir()     → 壁纸库目录（uploads）
 * 返回 { enqueue, list, cancel, retry, submitGuard, remove, clearFinished, dispose }。
 */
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
    try {
      t._child.stdin.write(String(code) + '\n');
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

  function buildArgs(itemId, workdir, cred) {
    const args = [];
    if (cred && cred.username) {
      // 密码**不进 argv**：同用户的其它进程（任务管理器、ETW、审计）都能读到命令行。
      // 不带 -password 时 DD 会在 stdin 上问一次，processOutput 收到提示后把密码写进管道。
      args.push('-username', cred.username);
      // 让 DD 在首次成功登录后保存 refresh token：后续下载免密、少触发登录限流。
      // token 失效时 DD 会重新提示密码，走下面 processOutput 的 stdin 喂密码路径。
      args.push('-remember-password');
    }
    args.push('-app', APP_ID);
    args.push('-pubfile', itemId);
    args.push('-dir', workdir);
    return args;
  }

  function isolatedEnv() {
    const home = homeDir();
    mkdirSync(home, { recursive: true });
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
    const cred = readCredentials();
    if (!cred || !cred.username) {
      fail(t, 'auth-required', '需要先填写 Steam 账号（用户名 + 密码）');
      return;
    }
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
        child = spawnImpl(bin, buildArgs(t.itemId, workdir, cred), { env, cwd });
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
          const success = SUCCESS_RE.test(t._buffer);
          if (code === 0 || success) {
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
            const msg = guessFailure(t, t._buffer) || `DepotDownloader 退出码 ${code}`;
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
      t.progress = Math.max(t.progress, Math.min(95, parseFloat(pm[1])));
      if (t.status === 'authenticating') t.status = 'downloading';
    }
    // 登录成功（DD 会打 "Got N licenses for account!"）
    if (/Got \d+ licenses for account!/i.test(text) && t.status === 'authenticating') {
      t.status = 'downloading';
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
      // 已存密码 ⇒ 直接写 stdin（不进 argv、也不弹框）；写失败或没密码才把输入交给用户。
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
        t.guard = { kind: 'password', message: '需要 Steam 账号密码（登录态已失效）' };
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
    for (const t of tasks.values()) killChild(t);
    tasks.clear();
    try { rmSync(workRoot(), { recursive: true, force: true }); } catch { /* ignore */ }
  }

  return { enqueue, list, cancel, retry, submitGuard, remove, clearFinished, dispose };
}

export {
  APP_ID,
  credentialsPath,
  readCredentials,
  writeCredentials,
  writeTokenCredentials,
  clearCredentials,
  markAuthResult,
  credentialsStatus,
  createDownloadManager,
  copyRecursive,
};
