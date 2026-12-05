#!/usr/bin/env node
/**
 * verify-token-walk-async.mjs —— 令牌目录扫描**不阻塞宿主事件循环**的行为判据。
 *
 * 回答的边界问题：`tokenStorePresent()` 要在 `depotdl-home` 与 `%LOCALAPPDATA%\IsolatedStorage`
 * 两棵树里找 `account.config`。DD 一旦登录过，.NET IsolatedStorage 会在 home 下摊开**成千上万**
 * 个文件 —— 同步 `readdirSync` 全树遍历会**卡住整个宿主事件循环**（GUI 卡顿）。
 *
 * ⚠️ 判据**不读源码字符串**（「用了 `readdir` 还是 `readdirSync`」这种字面量在变异下照样在），
 * 而是量**外部可观察的事实**：一次真实扫描期间，事件循环还能不能转。
 *
 * 判据分三组：
 *   ① 异步链真的不阻塞：扫一棵大树期间，定时器 / setImmediate 仍在跑。
 *   ② 结果语义不变：找得到 / 找不到 / 深度上限 / 条目上限，与同步版同口径。
 *   ③ 调用点已改成异步等待（`credentialsStatus` / `run` 都不再同步阻塞）。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let failed = 0, passed = 0;
const checkAsync = async (name, fn) => {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + ' — ' + (e && e.message)); }
};

const roots = [];
const mkRoot = () => { const d = mkdtempSync(join(tmpdir(), 'we-tokenwalk-')); roots.push(d); return d; };
process.on('exit', () => { for (const d of roots) { try { rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ } } });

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

const mod = await import('../lib/download-manager.js');
const { __tokenWalkTestSeam } = mod;

// ── ① 异步链真的不阻塞 ────────────────────────────────────────────────────
console.log('\n① 异步扫描不阻塞宿主事件循环');
{
  await checkAsync('扫 20000 条目的大树期间，事件循环仍在转（定时器触发 > 0 次）', async () => {
    const root = mkRoot();
    mkTree(root, 20000, false);
    let ticks = 0;
    const iv = setInterval(() => { ticks++; }, 1);
    // 扫描期间必须让出事件循环：若实现是同步 readdirSync 全遍历，这里 ticks 会是 0。
    const p = __tokenWalkTestSeam.tokenStorePresentP(root);
    // 扫描是异步的 ⇒ 这里能立刻走到下一行；等它完成后再看期间跑了多少定时器。
    const before = ticks;
    const value = await p;
    clearInterval(iv);
    assert.equal(value, false, '这棵树里没有 account.config ⇒ 应回 false');
    assert.ok(ticks > before + 5,
      '扫描期间事件循环被卡住了（定时器只触发 ' + (ticks - before) + ' 次）—— 说明仍是同步 readdirSync 全遍历');
  });

  await checkAsync('同一棵树：同步口径下事件循环确实会被卡住（负对照，证明上面那条不是恒真）', async () => {
    const root = mkRoot();
    mkTree(root, 20000, false);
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
    walkSync(root);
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

  await checkAsync('超过条目上限（TOKEN_WALK_MAX_ENTRIES）⇒ false，不无限扫', async () => {
    const root = mkRoot();
    mkTree(root, 20000, false);
    const t0 = Date.now();
    const v = await __tokenWalkTestSeam.tokenStorePresentP(root);
    assert.equal(v, false, '超上限应回 false（与同步版同口径）');
    assert.ok(Date.now() - t0 < 15000, '超上限后还在继续扫（耗时 ' + (Date.now() - t0) + 'ms）');
  });

  await checkAsync('异步结果与同步口径一致（同一棵树两种实现同答）', async () => {
    const root = mkRoot();
    mkTree(root, 500, true);
    const asyncValue = await __tokenWalkTestSeam.tokenStorePresentP(root);
    const syncValue = __tokenWalkTestSeam.tokenStorePresentSync(root);
    assert.equal(asyncValue, syncValue, '异步与同步口径不一致：' + asyncValue + ' vs ' + syncValue);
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
  await checkAsync('credentialsStatus 是异步的（返回 Promise，且内部 await 扫描）', async () => {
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

console.log(failed ? `\nTOKEN WALK ASYNC CHECKS FAILED — ${failed} failed, ${passed} passed` : `\nALL TOKEN WALK ASYNC CHECKS PASSED (${passed})`);
process.exit(failed ? 1 : 0);
