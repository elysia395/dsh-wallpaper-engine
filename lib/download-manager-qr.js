/**
 * download-manager-qr.js — DepotDownloader 的**扫码 / 控制台登录族**（从 download-manager.js 搬出）。
 *
 * 为什么单独一个文件：这一族（会话状态 _qr、二维码截取、自动重试、TTL 自愈、控制台登录）是
 * download-manager 里最长的一段连续状态机，与「任务队列 / 凭据落盘 / 解压校验」三类关注点互不重叠。
 * 留在工厂闭包里时，一个 700+ 行的闭包同时装着两套生命周期，改一处要读全篇。
 *
 * 契约（搬移只改「代码住哪」）：
 *   · 块内文本逐字未改（含缩进与注释），行为、时序、日志文案一字不动；
 *   · 输入一律经 c 显式传入 —— 本模块**不 import 主文件**（否则是循环依赖）：
 *     detectBin / log / spawnImpl 是工厂的可注入依赖，guessFailure / isolatedEnv / retry / run
 *     是任务机的既有能力，其余是 download-manager.js 的模块级常量与工具；
 *   · 返回四枚入口，装配点在 createDownloadManager，语义与原来挂在同一个返回对象上一致；
 *   · 会话只允许一个、过期自愈、重试上限这些不变量仍住在本文件里（见下面每段注释）。
 */
import { appendFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {Record<string, any>} c 见文件头「契约」 */
export function createQrLogin(c) {
  const { detectBin, guessFailure, isolatedEnv, log, spawnImpl, clearTokenPresence,
    APP_ID, extractQrBlock, findAccountConfig, homeDir, normalizeQrText,
    pluginDataDir, readAccountNameFromConfig, readConsoleUsername, usernameFromQrBuffer,
    workRoot, writeTokenCredentials } = c;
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
    // ChildProcess 的 spawn 失败（ENOENT/EACCES/EMFILE 等）以异步 'error' 事件送达；
    // 没有监听器时按 Node 默认语义会成为未捕获异常，直接带崩宿主。只在仍是本会话的
    // 当前子进程时收口；error 之后 Node 还会补发 close，状态已非 pending 不会重复处理。
    if (child.on) {
      child.on('error', (err) => {
        if (!_qr || _qr.child !== child) return;
        if (_qr._retrying) return;
        if (_qr._timer) { try { clearTimeout(_qr._timer); } catch { /* ignore */ } _qr._timer = null; }
        if (_qr.status === 'pending') _qr.status = 'error';
        _qr.error = 'DepotDownloader 进程出错：' + String(err && err.message ? err.message : err);
        recordQrDebug('child-error', _qr.error);
      });
    }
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
    // SteamKit 新版把 account.config 加密了（曾经整文件密文，解析恒空），
    // 真实账号名优先从 DD 成功输出抓（usernameFromQrBuffer）。
    if (!username) username = usernameFromQrBuffer(sess && sess.buf);
    // 都读不出时**不写占位名 'steam-user'**：占位名会被 readCredentials 判为无效凭据
    // → 前端显示「未登录」，且覆盖掉之前真实账号的记录。空名 token-only 凭据仍可记录，
    // 但这版 DepotDownloader 下载必须有 -username（无 -username 会退化为匿名登录），
    // 所以下载前若凭据没名字会提示重新扫码一次（届时名字会被自动记住）。
    const uname = username || '';
    // 扫码成功 ⇒ 写「只带 token」的凭据（password 空，token=true，verifiedAt=现在）。
    // 写入失败绝不能继续报 success：用户会以为已登录，实际盘上没有凭据。
    try { writeTokenCredentials(uname, log); } catch (e) {
      failCredentialSave(sess, e, 'credential-write-failed');
      return;
    }
    if (sess) {
      sess.status = 'success';
      sess.username = uname;
      if (sess._timer) { clearTimeout(sess._timer); sess._timer = null; }
      // 令牌已缓存，登录验证子进程可以收掉了（它会因为 -manifest-only 自己很快结束，双保险杀掉）。
      try { if (sess.child && sess.child.pid !== undefined) sess.child.kill('SIGTERM'); } catch { /* ignore */ }
    }
  }

  /** 凭据落盘失败：把会话置 error（含可读原因），停掉定时器/子进程并留诊断。 */
  function failCredentialSave(sess, err, debugReason) {
    const detail = String(err && err.message ? err.message : err);
    const message = '登录成功但保存登录凭据失败：' + detail + '（请检查数据目录权限与磁盘空间后重试）';
    if (sess) {
      sess.status = 'error';
      sess.error = message;
      sess.username = '';
      if (sess._timer) { try { clearTimeout(sess._timer); } catch { /* ignore */ } sess._timer = null; }
      if (sess._poller) { try { clearInterval(sess._poller); } catch { /* ignore */ } sess._poller = null; }
      try { if (sess.child) _killQrChild(sess.child); } catch { /* ignore */ }
    }
    recordQrDebug(debugReason, message);
    return message;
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
          try { writeTokenCredentials(hit, log); } catch (e) {
            clearTokenPresence();
            failCredentialSave(state, e, 'console-credential-write-failed');
            return;
          }
          clearTokenPresence();   // 缓存住主文件里（模块级 let）⇒ 只能回调那边清，不能在这里赋值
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
      // 控制台路径即使没解析出账号名也要写 token-only 凭据（与扫码路径一致）；
      // 写失败必须报 error，不能吞掉后报 success。
      try { writeTokenCredentials(uname, log); } catch (e) {
        clearTokenPresence();
        failCredentialSave(state, e, 'console-credential-write-failed');
        return;
      }
      clearTokenPresence();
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

  return { qrLoginStart, qrLoginStatus, qrLoginCancel, qrConsoleStart };
}
