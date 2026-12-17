#!/usr/bin/env node
/**
 * release-check.mjs — 发布前/发布后的 npm registry 预检（只读，不发布）。
 *
 * 为什么不在 pack:release 里自动联网：打包必须在离线/CI 环境可重复运行。发布是
 * 维护者单独动作，而这个动作最容易踩的坑是「版本号没抬，拿旧 1.5.x 的发布集去发」：
 * npm 不允许覆盖同版本，若中途失败还可能留下部分包已发的混合状态。本脚本直接查
 * registry 的 packument：
 *   · --expect available：发布前要求目标版本对每个包都未被占用；
 *   · --expect published：发布后要求每个包的目标版本都可在 registry 查到。
 * 包清单来自 release-set.json，不在本脚本或文档里再维护一份包名常量。
 *
 * 用法：
 *   node scripts/release-check.mjs --set <release-set目录> --expect available
 *   node scripts/release-check.mjs --set <release-set目录> --expect published
 * 可选 --registry <url>（默认 https://registry.npmjs.org）。
 *
 * 退出码：0 = 所有包均满足预期；1 = 有占用/缺失/查询失败；2 = 用法或 release-set 非法。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REGISTRY = 'https://registry.npmjs.org';
const EXPECTS = new Set(['available', 'published']);

function str(err) {
  return String(err && err.message ? err.message : err);
}

/** 读取并做最小结构校验的 release-set.json（不联网、不碰 npm 缓存）。 */
export function loadReleaseSet(setDir) {
  if (!setDir) throw new Error('missing --set <release-set directory>');
  const dir = resolve(setDir);
  let index;
  try { index = JSON.parse(readFileSync(join(dir, 'release-set.json'), 'utf8')); }
  catch (error) { throw new Error('cannot read ' + join(dir, 'release-set.json') + ': ' + str(error), { cause: error }); }
  if (!index || !Array.isArray(index.packages) || index.packages.length < 2) {
    throw new Error('release-set.json has no package list');
  }
  const seen = new Set();
  for (const pkg of index.packages) {
    if (!pkg || typeof pkg.name !== 'string' || !pkg.name
      || typeof pkg.version !== 'string' || !pkg.version
      || typeof pkg.file !== 'string' || !pkg.file) {
      throw new Error('malformed package entry in release-set.json: ' + JSON.stringify(pkg));
    }
    if (pkg.file !== pkg.file.replace(/[\\/]/g, '')) throw new Error('release-set file must be a bare filename: ' + pkg.file);
    if (!existsSync(join(dir, pkg.file))) throw new Error('missing tarball listed by release-set.json: ' + pkg.file);
    if (seen.has(pkg.name)) throw new Error('duplicate package in release-set.json: ' + pkg.name);
    seen.add(pkg.name);
  }
  if (Array.isArray(index.publishOrder)
    && index.publishOrder.join('\n') !== index.packages.map((p) => p.file).join('\n')) {
    throw new Error('publishOrder disagrees with packages order in release-set.json');
  }
  return index;
}

/** 包名 → registry packument URL；scoped 包的 / 必须编码成 %2f。 */
export function packumentUrl(registry, name) {
  const base = String(registry || DEFAULT_REGISTRY).replace(/\/+$/, '');
  let tail;
  if (name.startsWith('@')) {
    const rest = name.slice(1);
    const slash = rest.indexOf('/');
    if (slash <= 0 || slash === rest.length - 1) throw new Error('malformed scoped package name: ' + name);
    tail = '@' + encodeURIComponent(rest.slice(0, slash)) + '%2f' + encodeURIComponent(rest.slice(slash + 1));
  } else {
    tail = encodeURIComponent(name);
  }
  return base + '/' + tail;
}

/** 查一个包的目标版本在 registry 的状态：available / published / unknown。 */
export async function registryStatus(pkg, opts = {}) {
  const registry = opts.registry || DEFAULT_REGISTRY;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') return { state: 'unknown', reason: 'fetch unavailable' };
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 20000;
  let response;
  try {
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs) : undefined;
    response = await fetchImpl(packumentUrl(registry, pkg.name), {
      headers: { accept: 'application/vnd.npm.install-v1+json' },
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    return { state: 'unknown', reason: str(error) };
  }
  if (response && response.status === 404) return { state: 'available' };
  if (!response || !response.ok) return { state: 'unknown', reason: 'HTTP ' + (response ? response.status : 'no response') };
  let doc;
  try { doc = await response.json(); }
  catch (error) { return { state: 'unknown', reason: 'invalid registry JSON: ' + str(error) }; }
  if (!doc || typeof doc !== 'object' || !doc.versions || typeof doc.versions !== 'object') {
    return { state: 'unknown', reason: 'registry response has no versions object' };
  }
  return { state: Object.prototype.hasOwnProperty.call(doc.versions, pkg.version) ? 'published' : 'available' };
}

/**
 * 对所有包查 registry 并判定是否满足 expect。
 * 返回结果保留每包状态，CLI 与负对照/回归守卫共用同一个判据，不另写一套。
 */
export async function checkRegistry(packages, opts = {}) {
  const expect = opts.expect || 'available';
  if (!EXPECTS.has(expect)) throw new Error('expect must be available or published');
  const results = await Promise.all(packages.map(async (pkg) => {
    const got = await registryStatus(pkg, opts);
    return { name: pkg.name, version: pkg.version, state: got.state, reason: got.reason || '' };
  }));
  const counts = { available: 0, published: 0, unknown: 0 };
  for (const r of results) counts[r.state] += 1;
  return { ok: results.every((r) => r.state === expect), expect, counts, results };
}

export function parseArgs(argv) {
  const out = { set: '', expect: '', registry: DEFAULT_REGISTRY };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (!['--set', '--expect', '--registry'].includes(flag) || !argv[i + 1]) {
      throw new Error('usage: node scripts/release-check.mjs --set <release-set directory> --expect available|published [--registry <url>]');
    }
    const value = argv[++i];
    if (flag === '--set') out.set = value;
    else if (flag === '--expect') out.expect = value;
    else out.registry = value;
  }
  if (!out.set || !out.expect || !EXPECTS.has(out.expect)) {
    throw new Error('usage: node scripts/release-check.mjs --set <release-set directory> --expect available|published [--registry <url>]');
  }
  return out;
}

function report(result, io = console) {
  for (const r of result.results) {
    const detail = r.reason ? ' — ' + r.reason : '';
    io.log((r.state === result.expect ? 'PASS' : 'FAIL') + ' | ' + r.state.padEnd(9) + ' | ' + r.name + '@' + r.version + detail);
  }
  const { available, published, unknown } = result.counts;
  if (result.ok) {
    io.log('\nrelease-check passed: ' + result.results.length + ' package(s) ' + (result.expect === 'available'
      ? 'target versions are free on the registry.'
      : 'are published on the registry.'));
    return;
  }
  if (result.expect === 'available' && published > 0 && available + published > 0) {
    io.error('\nrelease-check failed: ' + published + ' package(s) already have this version; '
      + 'reusing it would fail with EPUBLISHCONFLICT. Bump and repack, or if a release was interrupted, '
      + 'inspect which children are already published before doing anything.');
  } else if (result.expect === 'published' && available > 0) {
    io.error('\nrelease-check failed: ' + available + ' package(s) are missing from the registry. '
      + 'Publish the missing children first; never retry the main package before every child exists.');
  } else {
    io.error('\nrelease-check failed: registry status is unknown for ' + unknown + ' package(s); do not proceed until they resolve.');
  }
}

async function main(argv = process.argv.slice(2), io = console) {
  try {
    const args = parseArgs(argv);
    const index = loadReleaseSet(args.set);
    const result = await checkRegistry(index.packages, {
      expect: args.expect, registry: args.registry,
    });
    report(result, io);
    return result.ok ? 0 : 1;
  } catch (error) {
    io.error('release-check: ' + str(error));
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; });
}
