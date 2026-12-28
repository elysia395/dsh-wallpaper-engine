#!/usr/bin/env node
/**
 * verify-token-walk-async.mjs —— 令牌目录扫描**不阻塞宿主事件循环**的行为判据。
 *
 * 回答的边界问题：`tokenStorePresent()` 要在 `depotdl-home` 与 `%LOCALAPPDATA%\\IsolatedStorage`
 * 两棵树里找 `account.config`。DD 一旦登录过，.NET IsolatedStorage 会在 home 下摊开**成千上万**
 * 个文件 —— 同步 `readdirSync` 全树遍历会**卡住整个宿主事件循环**（GUI 卡顿）。
 *
 * ⚠️ 判据**不读源码字符串**（「用了 `readdir` 还是 `readdirSync`」这种字面量在变异下照样在），
 * 而是量**外部可观察的事实**：一次真实扫描期间，事件循环还能不能转。
 *
 * 判据分四组：
 *   ① 异步链真的不阻塞：扫一棵大树期间，定时器 / setImmediate 仍在跑（附同步负对照）。
 *   ② 结果语义不变：找得到 / 找不到 / 深度上限 / 条目上限，与同步版同口径。
 *   ③ 调用点已改成异步等待（`credentialsStatus` / `run` 都不再同步阻塞）。
 *   ④ 旧版占位名凭据：`readCredentials()` 不再同步扫树，token 事实由异步调用点补。
 *
 * ⚠️ **测试隔离**：`credentialsStatus()` 会读凭据文件、体检 token 树；不隔离就会读写（在
 * `DSH_WE_PASSWORD_POLICY=never` 下甚至删除）开发者**真实**的 steam 密码与系统密钥库条目，
 * 还会扫真实的 `depotdl-home` / `%LOCALAPPDATA%\\IsolatedStorage`。所以整份守卫在 mkdtemp
 * 里跑（`DSH_WE_DATA_DIR`，Windows 另设 `LOCALAPPDATA`），退出时恢复并清理。
 *
 * 大树只造一棵（①/负对照/条目上限/③/④ 复用）：三棵 ~2 万文件的树纯属浪费 CI 时间。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

let failed = 0, passed = 0;
const checkAsync = async (name, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + (e && e.message)); }
};

// ── 测试隔离：绝不能让守卫碰开发者真实的凭据 / token 树 ──────────────────────
const base = mkdtempSync(join(tmpdir(), 'we-tokenwalk-'));
const prevData = process.env.DSH_WE_DATA_DIR;
const prevLocal = process.env.LOCALAPPDATA;
const dataDir = join(base, 'data');
process.env.DSH_WE_DATA_DIR = dataDir;
mkdirSync(dataDir, { recursive: true });
// Windows 上 tokenRoots 还会扫 %LOCALAPPDATA%\IsolatedStorage —— 指到一个**不存在**的目录，
// 既不会扫本机真实的 Steam 登录态，也保持「只看 home」这个判据口径。
if (process.platform === 'win32') process.env.LOCALAPPDATA = join(base, 'local-empty');
const home = join(dataDir, 'depotdl-home');
mkdirSync(home, { recursive: true });

const roots = [];
const mkRoot = () => { const d = mkdtempSync(join(tmpdir(), 'we-tokenwalk-')); roots.push(d); return d; };
process.on('exit', () => {
  if (prevData === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevData;
  if (prevLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevLocal;
  for (const d of [...roots, base]) { try { rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ } }
});

/** 造一棵 .NET IsolatedStorage 形态的树；`withConfig` = 在最深处放一份 account.config。 */
function mkTree(root, fileCount, withConfig) {
  let made = 0;
  outer:
  for (let a = 0; a < 60; a++) {
    for (let b = 0; b < 60; b++) {
      const d = join(root, 'iso' + a, 'sub' + b, 'Url.' + (a * 60 + b), 'AssemFiles');
      mkdirSync(d, { recursive: true });
      for (let f = 0; f < 12; f++) {
        writeFileSync(join(d, 'f' + f + '.dat'), 'x', 'utf8');
        made++;
        if (made >= fileCount) break outer;
      }
    }
  }
  if (withConfig) {
    const deep = join(root, 'iso0', 'sub0', 'Url.0', 'AssemFiles');
    writeFileSync(join(deep, 'account.config'), 'TOKEN', 'utf8');
  }
  return made;
}

/** 大树专用异步构造：保持同样条目数（exceed TOKEN_WALK_MAX_ENTRIES），减少目录层级并并发落盘以降低 NTFS 元数据开销。 */
async function mkTreeBigAsync(root, fileCount) {
  const perDir = 1000;
  const dirCount = Math.ceil(fileCount / perDir);
  const dirs = [];
  for (let a = 0; a < dirCount; a++) {
    const d = join(root, 'iso' + a);
    dirs.push(d);
    await mkdir(d, { recursive: true });
  }
  const tasks = [];
  let made = 0;
  for (const d of dirs) {
    for (let f = 0; f < perDir && made < fileCount; f++, made++) {
      tasks.push(join(d, 'f' + f + '.dat'));
    }
  }
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(64, tasks.length) }, async () => {
    while (idx < tasks.length) {
      const p = tasks[idx++];
      await writeFile(p, '');
    }
  }));
  return made;
}

const mod = await import('../lib/download-manager.js');
const { __tokenWalkTestSeam } = mod;

// 唯一的大树：就放在隔离数据目录的 depotdl-home 里（③/④ 通过 homeDir() 复用同一棵）。
const BIG_ENTRIES = 20000;
const bigMade = await mkTreeBigAsync(home, BIG_ENTRIES);

// ── ① 异步链真的不阻塞 ────────────────────────────────────────────────────
console.log('\n① 异步扫描不阻塞宿主事件循环');
{
  await checkAsync('扫 ' + bigMade + ' 条目的大树期间，事件循环仍在转（定时器触发 > 0 次）', async () => {
    __tokenWalkTestSeam.resetTokenPresenceCache();
    let ticks = 0;
    const iv = setInterval(() => { ticks++; }, 1);
    // 扫描期间必须让出事件循环：若实现是同步 readdirSync 全遍历，这里 ticks 会是 0。
    const t0 = Date.now();
    const p = __tokenWalkTestSeam.tokenStorePresentP(home);
    // 扫描是异步的 ⇒ 这里能立刻走到下一行；等它完成后再看期间跑了多少定时器。
    const before = ticks;
    const value = await p;
    clearInterval(iv);
    assert.equal(value, false, '这棵树里没有 account.config ⇒ 应回 false');
    assert.ok(ticks > before,
      '扫描期间事件循环被卡住了（定时器只触发 ' + (ticks - before) + ' 次）—— 说明仍是同步 readdirSync 全遍历');
    assert.ok(Date.now() - t0 > 0, '扫描墙钟时间为 0 —— 判据空转（闭包 / 缓存把扫描短路了）');
  });

  await checkAsync('同一棵树：同步口径下事件循环确实会被卡住（负对照，证明上面那条不是恒真）', async () => {
    const { readdirSync } = await import('node:fs');
    const walkSync = (dir, depth = 0) => {
      if (depth > 12) return 0;
      let n = 0, entries;
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
      for (const e of entries) { n++; if (e.isDirectory()) n += walkSync(join(dir, e.name), depth + 1); }
      return n;
    };
    let ticks = 0;
    const iv = setInterval(() => { ticks++; }, 1);
    // 同步遍历：整个过程不还控制权 ⇒ 定时器一次都跑不了。
    walkSync(home);
    clearInterval(iv);
    assert.equal(ticks, 0, '同步全遍历期间定时器居然触发了 ' + ticks + ' 次 —— 负对照失效');
  });
}

// ── ② 结果语义不变 ────────────────────────────────────────────────────────
console.log('\n② 结果语义与同步版同口径');
{
  await checkAsync('找得到 account.config ⇒ true', async () => {
    const root = mkRoot();
    mkTree(root, 300, true);
    assert.equal(await __tokenWalkTestSeam.tokenStorePresentP(root), true);
  });

  await checkAsync('找不到 ⇒ false', async () => {
    const root = mkRoot();
    mkTree(root, 300, false);
    assert.equal(await __tokenWalkTestSeam.tokenStorePresentP(root), false);
  });

  await checkAsync('空目录 / 不存在的目录 ⇒ false 且不抛', async () => {
    const root = mkRoot();
    assert.equal(await __tokenWalkTestSeam.tokenStorePresentP(root), false);
    assert.equal(await __tokenWalkTestSeam.tokenStorePresentP(join(root, 'nope')), false);
  });

  // 复用 ① 的大树（之前三条各造一棵 2 万文件的树，纯浪费）。
  await checkAsync('超过条目上限（TOKEN_WALK_MAX_ENTRIES）⇒ false，不无限扫', async () => {
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const t0 = Date.now();
    const v = await __tokenWalkTestSeam.tokenStorePresentP(home);
    assert.equal(v, false, '超上限应回 false（与同步版同口径）');
    assert.ok(Date.now() - t0 < 15000, '超上限后还在继续扫（耗时 ' + (Date.now() - t0) + 'ms）');
  });

  await checkAsync('异步结果与同步口径一致（同一棵树两种实现同答）', async () => {
    const root = mkRoot();
    mkTree(root, 500, true);
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const asyncValue = await __tokenWalkTestSeam.tokenStorePresentP(root);
    const afterAsync = __tokenWalkTestSeam.scanCount;
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const syncValue = __tokenWalkTestSeam.tokenStorePresentSync(root);
    const afterSync = __tokenWalkTestSeam.scanCount;
    assert.equal(asyncValue, syncValue, '异步与同步口径不一致：' + asyncValue + ' vs ' + syncValue);
    assert.equal(afterAsync, 1, '异步版应真实扫一轮树（实际 scanCount=' + afterAsync + '）');
    assert.equal(afterSync, 1, '同步版应真实扫一轮树，不能命中异步轮的缓存（实际 scanCount=' + afterSync + '）');
  });

  await checkAsync('3 秒 TTL 缓存：连续两次调用只扫一次树（第二次命中缓存）', async () => {
    const root = mkRoot();
    mkTree(root, 2000, true);
    __tokenWalkTestSeam.resetTokenPresenceCache();
    await __tokenWalkTestSeam.tokenStorePresentP(root);
    const afterFirst = __tokenWalkTestSeam.scanCount;
    await __tokenWalkTestSeam.tokenStorePresentP(root);
    const afterSecond = __tokenWalkTestSeam.scanCount;
    assert.equal(afterFirst, 1, '第一次调用应扫一次树，实际 ' + afterFirst);
    assert.equal(afterSecond, 1, '3s TTL 内第二次调用不该重扫（实际累计扫了 ' + afterSecond + ' 次）');
  });
}

// ── ③ 调用点已异步 ────────────────────────────────────────────────────────
console.log('\n③ 调用点不再同步阻塞');
{
  await checkAsync('守卫自身已隔离：凭据与 token 树都落在临时数据目录里', async () => {
    assert.ok(mod.credentialsPath().startsWith(dataDir),
      '凭据路径没隔离到临时目录：' + mod.credentialsPath());
    assert.ok(mod.credentialsPath().includes('workshop-credentials.json'));
    // 绝不能落在真实用户目录的默认插件数据目录里（那正是 M4 要防止的读写真实凭据）。
    assert.ok(!mod.credentialsPath().startsWith(join(homedir(), '.dsh-wallpaper-engine')),
      '凭据路径仍落在真实用户目录下：' + mod.credentialsPath());
  });

  await checkAsync('credentialsStatus 是异步的（返回 Promise，且内部 await 扫描）', async () => {
    __tokenWalkTestSeam.resetTokenPresenceCache();
    assert.equal(typeof mod.credentialsStatus, 'function');
    const r = mod.credentialsStatus();
    assert.ok(r && typeof r.then === 'function', 'credentialsStatus 应返回 Promise（当前是同步返回）');
    const status = await r;
    assert.equal(typeof status, 'object');
    assert.ok('tokenFile' in status, '状态里应仍带 tokenFile 字段');
    assert.ok('passwordSaved' in status, '状态里应仍带 passwordSaved 字段');
  });

  await checkAsync('凭据状态接口的应答形状不变（前端契约不破）', async () => {
    const status = await mod.credentialsStatus();
    for (const k of ['configured', 'username', 'verified', 'hasToken', 'token', 'tokenFile', 'verifiedAt', 'lastError', 'passwordSaved', 'passwordPolicy']) {
      assert.ok(k in status, '缺字段 ' + k);
    }
    assert.equal(typeof status.configured, 'boolean');
    assert.equal(typeof status.verified, 'boolean');
    assert.equal(typeof status.passwordSaved, 'boolean');
    // 永不回传密码
    assert.ok(!('password' in status), '状态里出现了密码字段');
  });
}

// ── ④ 旧版占位名凭据：readCredentials 不再同步扫树 ──────────────────────────
// 为什么必须是行为判据：M3 修的是「读凭据的同步段里还藏着一次全树遍历」。把
// `tokenStorePresentP` 换回同步版、把占位名分支原样搬回来，源码里的字面量（readdir /
// tokenStorePresent / steam-user）全都还在。所以这里只认外部事实：readCredentials 的
// 耗时相对同一棵树的同步遍历是什么量级、返回的凭据形状、以及异步调用点补出的状态/文案。
console.log('\n④ 占位名凭据：readCredentials 不再同步遍历');
{
  const credPath = mod.credentialsPath();
  /** 写一份旧版 bug 留下的「占位名」凭据。 */
  const writePlaceholder = () => writeFileSync(credPath,
    JSON.stringify({ username: 'steam-user', token: false, verifiedAt: 0, lastAuthError: '' }), 'utf8');
  const tokenFile = join(home, 'account.config');
  const rmTokenFile = () => { try { rmSync(tokenFile, { force: true }); } catch { /* ignore */ } };
  /** 轮询任务终态（run 的异步体检要等大树扫完）。 */
  const waitFinished = async (dm, id, ms = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const t = dm.list().find((x) => x.id === id);
      if (t && (t.status === 'failed' || t.status === 'done')) return t;
      await new Promise((r) => { setTimeout(r, 10); });
    }
    return dm.list().find((x) => x.id === id);
  };

  await checkAsync('占位名 + 无 token 文件：readCredentials 同步段不再扫树，状态仍按旧口径「没有凭据」', async () => {
    rmTokenFile();
    writePlaceholder();
    // 负对照：先量同一棵树的**同步**遍历耗时（2 万条目量级）。
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const s0 = Date.now();
    __tokenWalkTestSeam.tokenStorePresentSync(home);
    const syncMs = Date.now() - s0;
    assert.ok(syncMs >= 20, '判据空转：这棵树的同步遍历只有 ' + syncMs + 'ms，量不出差别');
    // 修复后 readCredentials 只读一个小 JSON ⇒ 必须比同步遍历快一个量级以上。
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const t0 = Date.now();
    const c = mod.readCredentials();
    const readMs = Date.now() - t0;
    assert.ok(c, '占位名凭据应返回「token 待定」的对象（username 空）');
    assert.equal(c.username, '');
    assert.ok(readMs * 5 < syncMs,
      'readCredentials 仍在同步遍历令牌树：' + readMs + 'ms（同树同步口径 ' + syncMs + 'ms）');
    // 内部「token 待定」标记不得漏进 JSON / 状态响应。
    assert.ok(!('_tokenPending' in JSON.parse(JSON.stringify(c))), '内部标记漏进了序列化结果');
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const st = await mod.credentialsStatus();
    assert.equal(st.configured, false, '没有真实 token 文件时占位名凭据不该算「已配置」（与旧口径不一致）');
    assert.equal(st.username, '');
    assert.equal(st.tokenFile, false);
  });

  await checkAsync('占位名 + 真实 token 文件：异步体检补上 token 事实（configured=true，username 空）', async () => {
    writeFileSync(tokenFile, '{}', 'utf8');
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const st = await mod.credentialsStatus();
    assert.equal(st.configured, true, 'token 文件在时占位名凭据应算「已配置」（与旧口径不一致）');
    assert.equal(st.username, '', '占位名不该回给前端');
    assert.equal(st.tokenFile, true);
  });

  await checkAsync('run：占位名凭据的两种错误文案仍能区分（token 待定由异步体检补，不读源码）', async () => {
    const mkDm = () => mod.createDownloadManager({
      detectBin: () => 'C:\\fake\\DepotDownloader.exe',
      spawnImpl: () => { throw new Error('占位名凭据不该 spawn 子进程'); },
      log: () => {},
    });
    // ① 没有 token 文件 ⇒ 「需要先登录 Steam」。
    rmTokenFile();
    writePlaceholder();
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const dm1 = mkDm();
    const id1 = dm1.enqueue('4242', 'T');
    const t1 = await waitFinished(dm1, id1);
    assert.equal(t1.status, 'failed');
    assert.equal(t1.errorCode, 'auth-required');
    assert.ok(/需要先登录 Steam/.test(t1.errorMsg), '没有 token 时的文案不对：' + t1.errorMsg);
    dm1.dispose();

    // ② token 文件在 ⇒ 「登录令牌在但未记录到账号名（旧版扫码遗留）」。
    writeFileSync(tokenFile, '{}', 'utf8');
    __tokenWalkTestSeam.resetTokenPresenceCache();
    const dm2 = mkDm();
    const id2 = dm2.enqueue('4243', 'T');
    const t2 = await waitFinished(dm2, id2);
    assert.equal(t2.status, 'failed');
    assert.equal(t2.errorCode, 'auth-required');
    assert.ok(/登录令牌在但未记录到账号名/.test(t2.errorMsg), '有 token 时的文案不对：' + t2.errorMsg);
    dm2.dispose();
  });
}

console.log(failed ? `\nTOKEN WALK ASYNC CHECKS FAILED — ${failed} failed, ${passed} passed` : `\nALL TOKEN WALK ASYNC CHECKS PASSED (${passed})`);
process.exit(failed ? 1 : 0);
