#!/usr/bin/env node
/**
 * verify-workshop.mjs — 创意工坊族（宿主半边）的离线判据。
 *
 * 覆盖三块**纯函数/工厂**，都不触网、不 spawn：
 *   ① lib/workshop.js：browse URL 拼装（端口自 browse.rs 的测试）、SSR HTML 解析、
 *      标签组笛卡尔积与截断、类型推断、排序、命中判定、参数归一；
 *   ② lib/depotdl.js：六平台 asset 名、下载 URL、可执行名、PATH 探测（注入 runCmd 夹具）、
 *      detect 的探测顺序（注入 pathExists 夹具）；
 *   ③ lib/download-manager.js：凭据状态（临时数据目录）、任务入队后缺工具直接失败。
 *
 * 为什么要有它：这些逻辑是"写错就静默零结果 / 静默不下载"的类别，且都在宿主侧、无法靠浏览器
 * 手动测；离线判据把协议与参数格式钉住（与参考项目 Rust 侧单测同一批用例）。
 *
 * Usage: node test/verify-workshop.mjs
 */
import { strict as assert } from 'node:assert';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, symlinkSync, chmodSync, statSync, promises as fsp } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { getCACertificates } from 'node:tls';

import {
  APP_ID, PAGE_SIZE, MAX_COMBOS, MAX_UNION_PAGE, TYPE_TAG,
  normalizeParams, resolveGroups, combosOf, buildBrowseUrl, parseBrowseHtml,
  inferTypeFromTags, sortItems, itemMatches, createWorkshopService, describeFetchError, ensureSystemCA,
} from '../lib/workshop.js';
import {
  DEPOTDL_VERSION, EXPECTED_DOWNLOAD_BYTES, LICENSE, SOURCE,
  platformAsset, downloadUrl, resolveDownloadUrl, withPrefix, GH_PROXY_PREFIXES, binFileName, installDir, managedBinPath, homeDir,
  ASSET_SHA256, sha256Hex, assertAssetDigest,
  whichOnPath, whichOnPathAsync, probeVersion, detectDepotDownloader, unzipEntries,
  installDepotDownloader, detectCached, detectCachedAsync, invalidateDetectCache, toolStatus, __detectTestSeam,
} from '../lib/depotdl.js';
import {
  APP_ID as DM_APP_ID, credentialsPath, readCredentials, writeCredentials,
  clearCredentials, credentialsStatus, markAuthResult, writeTokenCredentials, createDownloadManager, copyRecursive, extractQrBlock, normalizeQrText,
  __aclTestSeam, __tokenWalkTestSeam, __credTestSeam,
} from '../lib/download-manager.js';
import { createQrLogin } from '../lib/download-manager-qr.js';
import { WORKSHOP_MAX_BYTES, isPreviewPrivateHost, proxyImage, registerWorkshopRoutes } from '../lib/routes/workshop.js';
import { stripComments } from './tools/js-text.mjs';

// 文本判据的取文面：扫码登录族已搬到 download-manager-qr.js ⇒ 两个文件拼起来读，
// 否则「函数在哪个文件」一搬，判据就只剩一半源码（会静默变绿）。
const NL_TXT = String.fromCharCode(10);
const DM_FILES = ['../lib/download-manager.js', '../lib/download-manager-qr.js'];
const dmAllSrc = () => DM_FILES.map((p) => readFileSync(new URL(p, import.meta.url), 'utf8')).join(NL_TXT);

let failed = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { console.log('  ✗ ' + name + ' — ' + (e && e.message)); failed += 1; }
};
/**
 * 异步版判据（凭据状态接口改成 Promise 之后用）。
 *
 * ⚠️ **串行**执行，不并发：这些判据共用进程级 env（`DSH_WE_DATA_DIR` / `LOCALAPPDATA` /
 * `DSH_WE_PASSWORD_POLICY`），一 yield 就可能被下一个块改掉 —— 原来的同步 `check` 不还控制权
 * 所以没有这个问题，改成 async 之后必须排队跑。
 * 调用点写 `await checkAsync(...)` 即是排队；**不要**改成 Promise.all 并发。
 */
let _asyncChain = Promise.resolve();
const checkAsync = (name, fn) => {
  _asyncChain = _asyncChain.then(async () => {
    try { await fn(); console.log('  ✓ ' + name); }
    catch (e) { console.log('  ✗ ' + name + ' — ' + (e && e.message)); failed += 1; }
  });
  return _asyncChain;
};

// 造一个最小 zip（Store/Deflate 两种都够用；读取侧不校验 CRC，这里也不填）。
function buildZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const comp = deflateRawSync(e.data);
    const uncomp = e.declaredSize || e.data.length;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(0, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(uncomp, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0, 14); ch.writeUInt32LE(0, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(uncomp, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, eocd]);
}


console.log('① workshop.js：协议与参数');
check('默认 URL 复刻 WE（appid/section/browsesort/p，不含标签）', () => {
  const u = buildBrowseUrl({ sort: 'trend', page: 1 });
  assert.ok(u.includes('appid=431960'));
  assert.ok(u.includes('section=readytouseitems'));
  assert.ok(u.includes('browsesort=trend'));
  assert.ok(u.includes('p=1'));
  assert.ok(!u.includes('requiredtags'));
  assert.ok(!u.includes('actualsort'));
});
check('多标签是重复参数，不是逗号拼接', () => {
  const u = buildBrowseUrl({ requiredTags: ['Scene', 'Anime'] });
  assert.ok(u.includes('requiredtags[]=Scene') && u.includes('requiredtags[]=Anime'));
  assert.ok(!u.includes('Scene%2CAnime'));
});
check('带空格标签被编码', () => {
  const u = buildBrowseUrl({ requiredTags: ['1920 x 1080', 'Pixel art'] });
  assert.ok(u.includes('requiredtags[]=1920%20x%201080'));
  assert.ok(u.includes('requiredtags[]=Pixel%20art'));
});
check('排除标签发出；days 只对 trend 生效', () => {
  assert.ok(buildBrowseUrl({ excludedTags: ['Mature'] }).includes('excludedtags[]=Mature'));
  assert.ok(buildBrowseUrl({ sort: 'trend', days: 7 }).includes('days=7'));
  assert.ok(!buildBrowseUrl({ sort: 'mostrecent', days: 7 }).includes('days='));
});
check('参数归一：page clamp、缺省 sort=trend', () => {
  const p = normalizeParams({ page: 0 });
  assert.equal(p.page, 1);
  assert.equal(p.sort, 'trend');
});
check('resolveGroups：type 入口自成一组、旧平面 tags 各自成组', () => {
  const { groups } = resolveGroups(normalizeParams({ type: 'scene', tags: ['Anime'] }));
  assert.ok(groups.some((g) => g.length === 1 && g[0] === 'Scene'));
  assert.ok(groups.some((g) => g.length === 1 && g[0] === 'Anime'));
});
check('combosOf：组间笛卡尔积 + 超上限截断标志', () => {
  const { combos } = combosOf([['A', 'B'], ['C', 'D']]);
  assert.equal(combos.length, 4);
  const many = combosOf([Array.from({ length: 5 }, (_, i) => 't' + i), Array.from({ length: 5 }, (_, i) => 'u' + i)]);
  assert.ok(many.truncated);
  assert.equal(many.combos.length, MAX_COMBOS);
});
check('parseBrowseHtml：id/图/标题 + total_count（多层转义）', () => {
  const html = '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123"><img src="https://x/p.jpg"></a>'
    + '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123"><img src="https://images.steamusercontent.com/ugc/9/x.jpg?ima=fit&amp;imw=322"></a>'
    + '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123">Hello &amp; World</a> total_count\\":33952';
  const r = parseBrowseHtml(html);
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].id, '123');
  assert.equal(r.items[0].title, 'Hello & World');
  // 图像 src 也必须过实体解码：否则字面 `&amp;` 会剥落 Steam 的 im* 裁切参数，
  // 使 /workshop/preview 回退到 256px 原始图（模糊封面）。
  assert.equal(r.items[0].previewUrl, 'https://images.steamusercontent.com/ugc/9/x.jpg?ima=fit&imw=322');
  assert.ok(!r.items[0].previewUrl.includes('&amp;'), 'previewUrl 仍带 HTML 实体 &amp;');
  assert.equal(r.total, 33952);
});
check('inferTypeFromTags 大小写不敏感', () => {
  assert.equal(inferTypeFromTags(['GIF', 'Anime']), 'gif');
  assert.equal(inferTypeFromTags(['Scene']), 'scene');
  assert.equal(inferTypeFromTags(['X']), 'unknown');
});
check('sortItems 按订阅 / 收藏 / 时间降序', () => {
  const items = [{ id: 'a', subscriptions: 1, favorited: 9, timeCreated: 2 },
    { id: 'b', subscriptions: 5, favorited: 1, timeCreated: 1 }];
  assert.equal(sortItems(items, 'totaluniquesubscribers')[0].id, 'b');
  assert.equal(sortItems(items, 'totalfavorited')[0].id, 'a');
  assert.equal(sortItems(items, 'timecreated')[0].id, 'a');
});
check('itemMatches：组内并集、排除命中任一、type 直接比', () => {
  const it = { type: 'scene', tags: ['Scene', 'Anime'] };
  assert.ok(itemMatches(it, { combos: [['Anime']], excluded: [], type: 'scene' }));
  assert.ok(!itemMatches(it, { combos: [['Anime']], excluded: ['Anime'], type: '' }));
  assert.ok(!itemMatches(it, { combos: [['Video']], excluded: [], type: '' }));
  // 空组合恒匹配
  assert.ok(itemMatches(it, { combos: [[]], excluded: [], type: '' }));
});
check('createWorkshopService 暴露 search / detail（纯工厂）', () => {
  const svc = createWorkshopService({ fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.equal(typeof svc.search, 'function');
  assert.equal(typeof svc.detail, 'function');
});
check('常量：APP_ID / PAGE_SIZE / 类型映射', () => {
  assert.equal(APP_ID, '431960');
  assert.equal(PAGE_SIZE, 30);
  assert.equal(TYPE_TAG.scene, 'Scene');
  assert.ok(MAX_UNION_PAGE >= 1);
});

console.log('② depotdl.js：平台发现与安装辅助');
check('平台/架构 → asset 名覆盖上游全部 7 个平台构建、其余返回 null', () => {
  // 与 SteamRE/DepotDownloader 3.4.0 Release 的资产清单逐条对齐（framework 版不算平台）：
  //   linux-arm / linux-arm64 / linux-x64 · macos-arm64 / macos-x64 · windows-arm64 / windows-x64
  assert.equal(platformAsset('linux', 'arm'), 'linux-arm');
  assert.equal(platformAsset('linux', 'arm64'), 'linux-arm64');
  assert.equal(platformAsset('linux', 'x64'), 'linux-x64');
  assert.equal(platformAsset('darwin', 'arm64'), 'macos-arm64');
  assert.equal(platformAsset('darwin', 'x64'), 'macos-x64');
  assert.equal(platformAsset('win32', 'arm64'), 'windows-arm64');
  assert.equal(platformAsset('win32', 'x64'), 'windows-x64');
  // 上游没有的构建 / 未知平台一律 null（前端据此隐藏安装入口）
  assert.equal(platformAsset('darwin', 'arm'), null);       // macOS 无 32 位 arm
  assert.equal(platformAsset('win32', 'arm'), null);        // Windows 无 windows-arm
  assert.equal(platformAsset('linux', 'ia32'), null);       // 无 32 位 x86
  assert.equal(platformAsset('win32', 'ia32'), null);
  assert.equal(platformAsset('freebsd', 'x64'), null);
  assert.equal(platformAsset('aix', 'ppc64'), null);
});
await checkAsync('下载源：direct 直连 / auto 自动替换可用加速前缀', async () => {
  // direct：严格直连
  const d = await resolveDownloadUrl('linux-x64', 'direct', async () => ({ status: 200 }));
  assert.equal(d.source, 'direct');
  assert.ok(d.url.startsWith('https://github.com/SteamRE/DepotDownloader/releases/download/'));
  // auto：直连 500 → 探到某个加速前缀 206 即采用
  const seen = [];
  const fake = async (url) => {
    seen.push(url);
    if (url.startsWith('https://github.com/')) return { status: 500 };
    if (url.includes('ghfast.top')) return { status: 206 };
    return { status: 500 };
  };
  const a = await resolveDownloadUrl('linux-x64', 'auto', fake);
  assert.equal(a.source, 'https://ghfast.top/');
  assert.ok(a.url.includes('ghfast.top'));
  // withPrefix 拼接
  assert.equal(withPrefix('https://ghfast.top/', 'https://github.com/a/b.zip'), 'https://ghfast.top/github.com/a/b.zip');
  assert.ok(GH_PROXY_PREFIXES.length >= 3);
});
check('下载 URL / 可执行名 / 目录', () => {
  assert.ok(downloadUrl('macos-arm64').includes(`DepotDownloader_${DEPOTDL_VERSION}/DepotDownloader-macos-arm64.zip`));
  assert.equal(binFileName('win32'), 'DepotDownloader.exe');
  assert.equal(binFileName('linux'), 'DepotDownloader');
  assert.ok(installDir().includes('depotdownloader'));
  assert.ok(managedBinPath('linux').endsWith('DepotDownloader'));
  assert.ok(homeDir().includes('depotdl-home'));
});
check('whichOnPath 命中 / 未命中', () => {
  assert.equal(whichOnPath('DepotDownloader', 'linux', () => ({ status: 0, stdout: '/usr/bin/DepotDownloader\n' })), '/usr/bin/DepotDownloader');
  assert.equal(whichOnPath('DepotDownloader', 'linux', () => ({ status: 1, stdout: '' })), null);
});
check('detectDepotDownloader 探测顺序（managed 先于 PATH）', () => {
  const managed = detectDepotDownloader({ platform: 'linux', pathExists: (p) => p.includes('depotdownloader'), runCmd: () => ({ status: 1, stdout: '' }) });
  assert.ok(managed.installed && managed.source === 'managed');
  const viaPath = detectDepotDownloader({ platform: 'linux', pathExists: () => false, runCmd: () => ({ status: 0, stdout: '/x\n' }) });
  assert.ok(viaPath.installed && viaPath.source === 'path');
  const none = detectDepotDownloader({ platform: 'linux', pathExists: () => false, runCmd: () => ({ status: 1, stdout: '' }) });
  assert.ok(!none.installed);
});
check('unzipEntries 对坏包抛错', () => {
  assert.throws(() => unzipEntries(Buffer.from('not a zip')));
});
check('unzipEntries 能解压超过 64 MiB 的条目（真实 DepotDownloader.exe 约 75 MB）', () => {
  const payload = Buffer.alloc(70 * 1024 * 1024, 0x41);
  const entries = unzipEntries(buildZip([{ name: 'DepotDownloader.exe', data: payload }]));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'DepotDownloader.exe');
  assert.equal(entries[0].data.length, payload.length);
});
check('unzipEntries 拒绝声明尺寸超过绝对上限的条目（信息里带条目名）', () => {
  const zip = buildZip([{ name: 'huge.bin', data: Buffer.alloc(1024), declaredSize: 300 * 1024 * 1024 }]);
  assert.throws(() => unzipEntries(zip), /huge\.bin/);
});
check('TLS 中间人 ⇒ 文案点名 NODE_EXTRA_CA_CERTS（不再只回 fetch failed）', () => {
  const e = new TypeError('fetch failed');
  e.cause = { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' };
  const msg = describeFetchError(e);
  assert.ok(/TLS/.test(msg) && /NODE_EXTRA_CA_CERTS/.test(msg), msg);
});
check('无 cause 的失败回落原 message（不吞普通错误）', () => {
  assert.ok(describeFetchError(new Error('boom')).includes('boom'));
});
check('超时（AbortError）文案点名加速器/代理，而不是只回一句英文', () => {
  const e = new Error('The operation was aborted due to timeout');
  e.name = 'AbortError';
  assert.ok(/超时/.test(describeFetchError(e)), describeFetchError(e));
});
check('系统 CA 适配器幂等，且把系统根证书并入默认 CA（Watt Toolkit 类加速器）', () => {
  const before = getCACertificates('default');
  const first = ensureSystemCA();
  assert.equal(typeof first, 'boolean');
  assert.equal(ensureSystemCA(), first);
  assert.ok(getCACertificates('default').length >= before.length);
});
check('常量与状态：许可 GPL-2.0 / 来源 / 体积', () => {
  assert.equal(LICENSE, 'GPL-2.0');
  assert.ok(SOURCE.includes('SteamRE/DepotDownloader'));
  assert.ok(EXPECTED_DOWNLOAD_BYTES > 0);
  assert.equal(typeof detectCached, 'function');
  assert.equal(typeof invalidateDetectCache, 'function');
  assert.equal(typeof toolStatus, 'function');
  assert.equal(typeof probeVersion, 'function');
  assert.equal(typeof installDepotDownloader, 'function');
});

console.log('③ download-manager.js：凭据与任务');
await checkAsync('凭据存取/清除（临时数据目录，0600）', async () => {
  process.env.DSH_WE_DATA_DIR = mkdtempSync(join(tmpdir(), 'we-ws-'));
  clearCredentials();
  assert.equal((await credentialsStatus()).configured, false);
  writeCredentials('user', 'pass');
  const st = await credentialsStatus();
  assert.ok(st.configured);
  assert.equal(st.username, 'user');
  assert.equal(st.password, undefined); // 永不回传密码
  const round = readCredentials();
  assert.ok(round && round.username === 'user');
  // 密码不明文落盘：DPAPI 可用 ⇒ 能解回；不可用（受限环境）⇒ 已 fail-closed 丢弃为空。
  assert.ok(round.password === 'pass' || round.password === '', '密码状态异常');
  const raw = JSON.parse(readFileSync(credentialsPath(), 'utf8'));
  assert.notEqual(raw.password, 'pass', '凭据文件里出现了明文密码');
  if (raw.passwordEnc) assert.equal(round.password, 'pass', '密文解不回明文');
  assert.ok(credentialsPath().includes('workshop-credentials.json'));
  clearCredentials();
  assert.equal((await credentialsStatus()).configured, false);
});
check('缺工具时入队任务直接失败（tool-missing）', async () => {
  process.env.DSH_WE_DATA_DIR = mkdtempSync(join(tmpdir(), 'we-ws-'));
  const dm = createDownloadManager({ detectBin: () => null });
  const id = dm.enqueue('123', 'Test');
  await new Promise((r) => { setTimeout(r, 30); });
  const t = dm.list().find((x) => x.id === id);
  assert.equal(t.status, 'failed');
  assert.equal(t.errorCode, 'tool-missing');
  dm.dispose();
});
check('安全：enqueue 拒绝非纯数字 itemId（路径穿越 / 参数注入）', () => {
  process.env.DSH_WE_DATA_DIR = mkdtempSync(join(tmpdir(), 'we-ws-'));
  const dm = createDownloadManager({ detectBin: () => null });
  for (const bad of ['../../etc/cron.d/x', '..', '12a', '-dir', '123/../../x', '', '1; rm -rf /']) {
    assert.throws(() => dm.enqueue(bad, 'x'), /无效的 itemId/, 'should reject ' + JSON.stringify(bad));
  }
  // 合法纯数字 id 可入队（不抛）
  assert.doesNotThrow(() => dm.enqueue('1234567890', 'ok'));
  dm.dispose();
});
check('常量与辅助：APP_ID / copyRecursive 存在 / WORKSHOP_MAX_BYTES', () => {
  assert.equal(DM_APP_ID, '431960');
  assert.equal(typeof copyRecursive, 'function');
  assert.ok(WORKSHOP_MAX_BYTES > 0);
});

console.log('④ 供应链与凭据：sha256 钉死、密码不进 argv、Windows ACL');
check('ASSET_SHA256 覆盖全部七种平台资产，且是 64 位小写 hex', () => {
  const combos = [['win32', 'x64'], ['win32', 'arm64'], ['linux', 'x64'], ['linux', 'arm'], ['linux', 'arm64'], ['darwin', 'x64'], ['darwin', 'arm64']];
  const assets = combos.map((c) => platformAsset(c[0], c[1]));
  assert.equal(assets.filter(Boolean).length, 7);
  for (const asset of assets) {
    assert.ok(ASSET_SHA256[asset], '缺 ' + asset);
    assert.ok(/^[0-9a-f]{64}$/.test(ASSET_SHA256[asset]), asset + ' 哈希形态不对');
  }
});
check('sha256Hex 与标准测试向量一致（abc）', () => {
  assert.equal(sha256Hex(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
check('assertAssetDigest：哈希不符拒装、未登记也拒装', () => {
  assert.throws(() => assertAssetDigest('windows-x64', Buffer.from('not-a-zip')), /校验失败/);
  assert.throws(() => assertAssetDigest('no-such-asset', Buffer.from('x')), /没有登记/);
});
check('密码不进 argv，Windows 凭据文件用 icacls 收紧，且只喂一次密码', () => {
const dm = dmAllSrc();
  assert.ok(!dm.includes("'-password'"), '仍把密码放进了命令行');
  assert.ok(dm.includes('icacls'), 'Windows 凭据文件没有收紧 ACL');
  assert.ok(dm.includes('_pwSent'), '没有「只喂一次密码」的保护');
});
// 回归：PR #437 曾在 persistCredentials 里对**整个插件数据目录**调 lockDownDir()
// （icacls /inheritance:r /grant:r <user>:F，且没带 (OI)(CI)）。它会清掉 uploads /
// depotdownloader / cache … 的继承权限，宿主随后自己都读不了 → 库存清空、工具「未安装」。
// 判据要能抓住"对整个数据目录收紧"这个具体错误，而不只是"函数还在"。
check('保存凭据不收紧整个数据目录的 ACL（子目录仍可读）', () => {
  if (process.platform !== 'win32') { console.log('  (跳过：仅 Windows 走 icacls)'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cred-acl-'));
  const prev = process.env.DSH_WE_DATA_DIR;
  process.env.DSH_WE_DATA_DIR = dir;
  try {
    const child = join(dir, 'uploads');
    mkdirSync(child, { recursive: true });
    writeFileSync(join(child, 'probe.txt'), 'x');
    writeCredentials('alice', 'secret', () => {});
    assert.doesNotThrow(() => readdirSync(child),
      '保存凭据后 uploads 子目录不可读（ACL 被收紧到了父目录）');
    assert.ok(existsSync(join(child, 'probe.txt')), '保存凭据把 uploads 子目录内容弄丢了');
  } finally {
    if (prev === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});
check('lockDownDir 只用于专用私有目录，授权带 (OI)(CI)', () => {
  const dm = dmAllSrc();
  const from = dm.indexOf('function persistCredentials(');
  const to = dm.indexOf('function writeCredentials(');
  assert.ok(from > 0 && to > from, '找不到 persistCredentials（判据不得空转）');
  // 只认**调用形态**（行首 `lockDownDir(`）：注释里出现这四个字母不算违规。
  const callsLockDown = (body) => /\n\s*lockDownDir\(/.test(body);
  assert.ok(!callsLockDown(dm.slice(from, to)),
    'persistCredentials 仍在收紧整个数据目录的 ACL');
  // 负对照：同一个判据对 PR #437 的坏形态必须判红（否则这条判据是恒真的）。
  assert.ok(callsLockDown('function persistCredentials(obj, logFn) {\n  lockDownDir(pluginDataDir(), logFn);\n}'),
    '负对照：判据抓不住「对数据目录调 lockDownDir」的坏形态');
  assert.ok(dm.includes('(OI)(CI)F'), 'lockDownDir 的授权没有继承到子项（子目录会失去权限）');
});

// ── #437 加固：三个「收紧落错对象」的入口都必须有硬拦截 ──────────────────────
// 事故配方是「目录级 /inheritance:r + 不带 (OI)(CI) + 落在共享根」。前面三条判据只钉住了
// 「persistCredentials 别对数据目录收紧」；下面把另外三种落错对象的方式也钉死：
//   ① 链接 / junction 目标（icacls / chmod 默认跟随链接）；
//   ② 文件级收紧落到目录上（就是 #437 的配方）；
//   ③ 将来新增的 lockDownDir 调用点（白名单：只允许 homeDir()）。
check('lockDownDir 调用点白名单：只允许 homeDir()（负对照：数据目录判红）', () => {
  const dm = dmAllSrc();
  const callsOf = (src) => [...src.matchAll(/\n\s*lockDownDir\(\s*([^,]+),/g)].map((m) => m[1].trim());
  // 允许 homeDir() 字面量与它的局部别名（const home = homeDir()）——别名本身也要有据可查。
  const aliasesOf = (src) => new Set([...src.matchAll(/const\s+(\w+)\s*=\s*homeDir\(\);/g)].map((m) => m[1]));
  const offenders = (src) => {
    const aliases = aliasesOf(src);
    return callsOf(src).filter((a) => !/^homeDir\(\)$/.test(a) && !aliases.has(a));
  };
  const calls = callsOf(dm);
  assert.ok(calls.length >= 1, '判据空转：源码里没找到 lockDownDir 调用');
  assert.ok(aliasesOf(dm).size >= 1, '找不到 homeDir() 的局部绑定（判据不得空转）');
  assert.deepEqual(offenders(dm), [], '存在非 homeDir() 的 lockDownDir 调用：' + JSON.stringify(calls));
  // 负对照：PR #437 的坏形态（直接传数据目录）必须被同一条判据判红。
  assert.deepEqual(offenders('function f() {\n  lockDownDir(pluginDataDir(), log);\n}'), ['pluginDataDir()'],
    '负对照没有生效');
  // 负对照 2：把局部别名指向数据目录也必须判红（别名不能成为后门）。
  assert.deepEqual(offenders('function f() { const home = pluginDataDir();\n  lockDownDir(home, log);\n}'), ['home'],
    '负对照没有生效：别名被换成数据目录也判不出来');
  // 负对照：PR #437 的坏形态必须被同一条判据判红。
  const bad = callsOf('function f() {\n  lockDownDir(pluginDataDir(), log);\n}');
  assert.deepEqual(bad, ['pluginDataDir()'], '负对照没有生效');
  assert.deepEqual(bad.filter((a) => !/^homeDir\(\)$/.test(a)), ['pluginDataDir()'], '负对照没有生效');
});

check('文件级收紧拒绝非普通文件；自愈 /grant 同样只认普通文件（含负对照）', () => {
  const dm = dmAllSrc();
  const from = dm.indexOf('function hardenCredentialFile(');
  const to = dm.indexOf('function lockDownDir(');
  assert.ok(from > 0 && to > from, '找不到 hardenCredentialFile（判据不得空转）');
  const body = dm.slice(from, to);
  assert.ok(/isRegularFile\(file\)/.test(body), 'hardenCredentialFile 没有「必须是普通文件」的前置判据');
  assert.ok(/isRegularFile\(credentialsPath\(\)\)/.test(dm), '自愈 /grant:r 路径没有普通文件判据');
  assert.ok(/isReparseTarget\(dir\)/.test(dm), 'lockDownDir 没有链接 / junction 拦截');
  // 负对照：把判据删掉的形态必须判红（正则本身不恒真）。
  assert.ok(!/isRegularFile\(file\)/.test('function hardenCredentialFile(file, logFn) { const sid = currentSid(); }'),
    '负对照没有生效：判据在删掉守护的形态上仍然是绿的');
});

check('链接 / junction 目标不被收紧（真机行为：ACL 与权限位逐字不变）', () => {
  assert.equal(typeof __aclTestSeam?.lockDownDir, 'function', '没有拿到 ACL 测试出口');
  const base = mkdtempSync(join(tmpdir(), 'dsh-acl-link-'));
  const target = join(base, 'target');
  const link = join(base, 'depotdl-home');
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'keep.txt'), 'x');
  try {
    try { symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir'); }
    catch { console.log('  (跳过：本机无法创建 junction / 符号链接)'); return; }
    if (process.platform !== 'win32') chmodSync(target, 0o755);
    // ACL 快照：POSIX 读权限位；Windows 读 icacls。拿不到（受限环境 spawn 被拒）按环境跳过，
    // 但「拒绝日志 + 目标内容还在」始终断言 —— 它们才是拦截本身。
    const snapshot = () => {
      if (process.platform !== 'win32') return statSync(target).mode & 0o777;
      try { return execFileSync('icacls', [target], { encoding: 'utf8' }); } catch { return null; }
    };
    const before = snapshot();
    const logs = [];
    __aclTestSeam.lockDownDir(link, (m) => logs.push(String(m)));
    assert.ok(logs.some((m) => /链接|junction/.test(m)), '没有拒绝链接目标（日志里也没有说明）');
    const after = snapshot();
    if (before !== null && after !== null) assert.deepEqual(after, before, '链接目标被改动了（ACL / 权限位变了）');
    else console.log('  (本机拿不到 ACL 快照，跳过逐字比对：拦截日志已断言)');
    assert.ok(existsSync(join(target, 'keep.txt')), '目标目录内容被动了');
  } finally { rmSync(base, { recursive: true, force: true }); }
});

check('文件级收紧拒绝目录（真机行为：目录 ACL 不变）', () => {
  assert.equal(typeof __aclTestSeam?.hardenCredentialFile, 'function', '没有拿到 ACL 测试出口');
  const base = mkdtempSync(join(tmpdir(), 'dsh-acl-dir-'));
  const dir = join(base, 'as-credential');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'keep.txt'), 'x');
  try {
    const snapshot = () => {
      if (process.platform !== 'win32') return null;
      try { return execFileSync('icacls', [dir], { encoding: 'utf8' }); } catch { return null; }
    };
    const before = snapshot();
    const logs = [];
    __aclTestSeam.hardenCredentialFile(dir, (m) => logs.push(String(m)));
    if (process.platform === 'win32') {
      assert.ok(logs.some((m) => /不是普通文件/.test(m)), '没有拒绝目录');
      const after = snapshot();
      if (before !== null && after !== null) assert.deepEqual(after, before, '目录 ACL 被改了（这就是 #437 的形态）');
      else console.log('  (本机拿不到 ACL 快照，跳过逐字比对：拒绝日志已断言)');
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

await checkAsync('登录态如实区分「已保存」与「已验证」：保存后未验证、失败带错误、密码不外传', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cred-'));
  const prev = process.env.DSH_WE_DATA_DIR;
  const prevLocal = process.env.LOCALAPPDATA;
  process.env.DSH_WE_DATA_DIR = dir;
  // token 检测会顺带查真实 %LOCALAPPDATA%\IsolatedStorage；测试要隔离，否则本机
  // 已有的 Steam 登录会让「刚保存」被判成已验证。
  process.env.LOCALAPPDATA = join(dir, 'LocalAppData');
  try {
    writeCredentials('alice', 'secret', () => {});
    let s = await credentialsStatus();
    assert.equal(s.configured, true);
    assert.equal(s.verified, false, '刚保存不该显示已登录');
    assert.ok(!('password' in s));
    markAuthResult(true);
    s = await credentialsStatus();
    assert.equal(s.verified, true);
    markAuthResult(false, 'Steam 账号或密码不正确');
    s = await credentialsStatus();
    assert.equal(s.verified, true, '一次失败不清掉上次成功时间');
    assert.equal(s.lastError, 'Steam 账号或密码不正确');
    const raw = JSON.parse(readFileSync(join(dir, 'workshop-credentials.json'), 'utf8'));
    // 密码不落明文：Windows 上存 DPAPI 密文；加密不可用时直接丢弃（fail-closed）。
    assert.notEqual(raw.password, 'secret', '密码被明文写进了凭据文件');
    if (raw.passwordEnc) {
      // 加密后端是平台相关的（win32→dpapi / darwin→keychain / linux→keyring）：
      // 不能硬编码 dpapi，否则在 macOS/Linux 上权限允许真实 Keychain 写入时会误红。
      const expectedEnc = process.platform === 'win32' ? 'dpapi'
        : process.platform === 'darwin' ? 'keychain' : 'keyring';
      assert.equal(raw.passwordEnc.enc, expectedEnc, '加密后端不是当前平台的预期值');
      assert.equal(readCredentials().password, 'secret', '密文解不回明文');
    }
    assert.ok(raw.verifiedAt > 0);
    writeTokenCredentials('alice', () => {});
    s = await credentialsStatus();
    assert.equal(s.token, true, '扫码凭据应标 token');
    assert.equal(s.password, undefined);
  } finally {
    // 清理真实 Keychain 条目（macOS 上 writeCredentials 会真的写进系统 Keychain，
    // 不清会让测试凭据残留在用户钥匙串里）。
    try { clearCredentials(); } catch { /* ignore */ }
    if (prev === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prev;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
    if (prevLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevLocal;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
  }
});
// 扫码登录只存 token、不存密码：不能再提示「下载时会再次要求输入」——那是「密码登录 + DPAPI
// 不可用 + token 没留下」的场景。判据用**真实状态**（临时数据目录 + 伪造 LOCALAPPDATA 里的
// account.config），不靠 mock 字段；模型层是纯函数，用 new Function 取出直测。
await checkAsync('扫码登录（只存 token）不提示「下载会再次要求输入」', async () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-cred-token-'));
  const prevData = process.env.DSH_WE_DATA_DIR;
  const prevLocal = process.env.LOCALAPPDATA;
  const modelSrc = readFileSync(new URL('../src/picker/workshop-model.js', import.meta.url), 'utf8');
  const { needsPasswordHint } = new Function('weT', modelSrc + '\nreturn { needsPasswordHint };')((s) => s);
  try {
    // tokenRoots 在两个平台上都包含 home（\<数据目录\>/depotdl-home）；Windows 额外扫
  // %LOCALAPPDATA%\IsolatedStorage。夹具因此把 account.config 放进 home（两平台都成立），
  // 并在 Windows 上把 LOCALAPPDATA 指到空目录，避免读到本机真实的 Steam token。
  if (process.platform === 'win32') process.env.LOCALAPPDATA = join(base, 'local-empty');
  // ① 有 token 文件：passwordSaved=false 是正常的，下载免密 ⇒ 不提示
  const dataA = join(base, 'data-a');
  const homeA = join(dataA, 'depotdl-home');
  mkdirSync(homeA, { recursive: true });
  writeFileSync(join(homeA, 'account.config'), '{}');
  process.env.DSH_WE_DATA_DIR = dataA;
  writeTokenCredentials('alice', () => {});
  const a = await credentialsStatus();
  assert.equal(a.passwordSaved, false, '扫码凭据本来就不存密码');
  assert.equal(a.tokenFile, true, '宿主没把 home 里真实存在的 account.config 报出来');
  assert.equal(needsPasswordHint(a), false, '有 token 仍会提示「下载时会再次要求输入」');

  // ② 没有 token 文件（换一个数据目录绕开 3s 的 token 存在性缓存）：才该提示
  process.env.DSH_WE_DATA_DIR = join(base, 'data-b');   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
  writeTokenCredentials('alice', () => {});
  const b = await credentialsStatus();
  assert.equal(b.tokenFile, false, '没有 token 文件却报 true');
  assert.equal(needsPasswordHint(b), true, '既没密码也没 token，却不提示');
    // 旧宿主（无 tokenFile 字段）的兼容：按 hasToken 回落，避免刷新后仍显示矛盾提示。
    assert.equal(needsPasswordHint({ configured: true, passwordSaved: false, hasToken: true }), false,
      '旧宿主 hasToken=true 仍提示');
    assert.equal(needsPasswordHint({ configured: true, passwordSaved: false, hasToken: false }), true,
      '旧宿主 hasToken=false 却不提示');
  } finally {
    if (prevData === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevData;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
    if (prevLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevLocal;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
    rmSync(base, { recursive: true, force: true });
  }
});

check('DD 认证失败/成功都会回写登录态，UI 有「未验证」文案', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('Failed to authenticate'), '没有识别认证失败');
  assert.ok(dm.includes('markAuthResult(true)'), '成功时没有回写已验证');
  const view = readFileSync(new URL('../src/picker/workshop-view.js', import.meta.url), 'utf8');
  assert.ok(view.includes('账号已保存·未验证'));
  assert.ok(view.includes('上次登录失败'));
});
check('等 Steam Guard 时不再按「CDN 卡死」超时', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('GUARD_WAIT_MS'));
  assert.ok(dm.includes("fail(t, 'guard-timeout'"));
  assert.ok(dm.includes('t._guardSince'), '没有记录 guard 起始时间');
});
check('登录失败分型：密码错 vs 保存登录态失败（不再一律说成密码错）', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('Failed to authenticate with Steam: '), '没抓 DD 的原始认证错误文本');
  assert.ok(dm.includes('IsolatedStorage'), '没有区分「保存登录态失败」');
  assert.ok(dm.includes('workshop-dd-debug.log'), '没有留 DD 输出诊断日志');
  assert.ok(dm.includes('_authError'), '没有把识别结果带进失败文案');
  assert.ok(dm.includes('AccountLoginDeniedThrottle'), '没有区分 Steam 登录限流');
  assert.ok(dm.includes('RateLimitExceeded'), '没有区分 RateLimitExceeded');
  assert.ok(dm.includes('FileNotFound'), '没有区分二维码过期');
  assert.ok(dm.includes("'-remember-password'"), '登录成功后不会保存 token');
  assert.ok(dm.includes('code === 0 && !crashed'), '下载失败时也会被当成成功（进度跳到 100）');
  assert.ok(dm.includes("o.username === 'steam-user'"), '没有忽略旧版写入的占位账号名');
  assert.ok(dm.includes('function lockDownDir'), '没有收紧数据目录权限');
  assert.ok(dm.includes('0o700'), '非 Windows 目录没有设 0700');
  assert.ok(dm.includes('passwordSaved'), '没有暴露「本机是否保存密码」');
  assert.ok(dm.includes("'secret-tool'"), 'Linux 没有接 Secret Service');
  assert.ok(dm.includes("'add-generic-password'"), 'macOS 没有接 Keychain');
  assert.ok(dm.includes('function forgetSecret'), '清除凭据时没有清理 keychain/keyring 条目');
  assert.ok(dm.includes('DSH_WE_PASSWORD_POLICY'), '没有可配置的密码保存策略');
  assert.ok(dm.includes("'memory-only'"), '缺少 memory-only 策略');
  assert.ok(dm.includes('_sessionPassword'), 'memory-only 没有会话内缓存');
});

check('扫码会话：过期会自愈，刷新不会复用陈旧的 pending 会话', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('DSH_WE_QR_TTL_MS'), '有效期不可调（自检/排障需要）');
  assert.ok(dm.includes('QR_TTL_MS'), '没有按时间兜底过期');
  assert.ok(dm.includes('Failed to poll status with result FileNotFound'), '没把 DD 的二维码失效当作过期');
  assert.ok(dm.includes('RateLimitExceeded'), '扫码限流没有单独文案');
  const freshGuardRe = /startedAt\s*\|\|\s*0\)\s*<\s*QR_TTL_MS/;
  assert.ok(freshGuardRe.test(dm), 'qrLoginStart 仍会复用陈旧 pending');
  assert.ok(!freshGuardRe.test(dm.replace(
    'Date.now() - (_qr.startedAt || 0) < QR_TTL_MS', 'false')), '负对照：删掉陈旧会话判断后同一判据应判红');
});

check('扫码二维码：取最后一张、保留 quiet zone（否则手机扫不出来）', () => {
  const quiet = '  '.repeat(30);
  const rows = (seed) => [quiet, ...Array.from({ length: 12 }, (_, i) => '██' + ((seed + i) % 2 ? '██' : '  ').repeat(19) + '  '), quiet];
  const q1 = rows(0).join('\n');
  const q2 = rows(1).join('\n');
  const buf = 'Use the Steam Mobile App to sign in with this QR code:\n' + q1
    + '\nThe QR code has changed:\nUse the Steam Mobile App to sign in with this QR code:\n' + q2 + '\n';
  const got = extractQrBlock(buf);
  assert.ok(got, '没截到二维码');
  assert.equal(got.join('\n'), q2, '换码后仍返回旧码');
  assert.ok(/^ +$/.test(got[0]), '丢了顶部 quiet zone');
  assert.ok(/^ +$/.test(got[got.length - 1]), '丢了底部 quiet zone');
});
check('扫码会话：DD 换码后重新计时，不会按上一张的预算判过期', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('_qrArmExpiry'), '换码后没有重新计时');
});

check('扫码二维码：GBK 控制台（█ = A1F6）也能还原成方块，不再全是 U+FFFD', () => {
  const quiet = Buffer.from(' '.repeat(60));
  const row = Buffer.concat([Buffer.from('  '), Buffer.from('██'.repeat(20)), Buffer.from('  ')]);
  const gbkRow = Buffer.concat([Buffer.from([0xA8, 0x80, 0xA8, 0x80]), row]); // GBK 的 █
  const parts = [Buffer.from('Use the Steam Mobile App to sign in with this QR code:\n'), quiet, Buffer.from('\n')];
  for (let i = 0; i < 12; i++) parts.push(gbkRow, Buffer.from('\n'));
  parts.push(quiet, Buffer.from('\n'));
  const raw = Buffer.concat(parts);
  const decoded = normalizeQrText(raw);
  assert.ok(decoded.indexOf('█') !== -1, 'GBK 方块没有还原');
  assert.ok(decoded.indexOf('\uFFFD') === -1, '仍有替换字符');
  const got = extractQrBlock(decoded);
  assert.ok(got && got.length >= 12, 'GBK 输出的二维码没截到');
});

check('扫码二维码：OEM 代码页（CP437，█ = 0xDB）也能还原', () => {
  const dark = Buffer.alloc(40, 0xDB); // 20 个模块 × 2 字节
  const row = Buffer.concat([Buffer.from('  '), dark, Buffer.from('  '), Buffer.from('\n')]);
  const raw = Buffer.concat([
    Buffer.from('Use the Steam Mobile App to sign in with this QR code:\n'),
    Buffer.from(' '.repeat(40) + '\n'),
    ...Array.from({ length: 12 }, () => row),
    Buffer.from(' '.repeat(40) + '\n'),
  ]);
  const text = normalizeQrText(raw);
  assert.ok(text.indexOf('█') !== -1, 'CP437 方块没有还原');
  const got = extractQrBlock(text);
  assert.ok(got && got.length >= 12, 'CP437 输出的二维码没截到');
});

check('扫码兜底：终端窗口扫码链路存在（宿主动作 + 路由 + 面板按钮）', () => {
  const dm = dmAllSrc();
  assert.ok(dm.includes('function qrConsoleStart()'), '缺少 qrConsoleStart');
  assert.ok(dm.includes("'-manifest-only'"), '终端扫码没有 -manifest-only');
  assert.ok(dm.includes('qr-console-runner.cjs'), '终端扫码没有走带日志的引导器');
  assert.ok(dm.includes('run-qr.cmd'), '没有生成控制台启动脚本（窗口不会弹出）');
  assert.ok(dm.includes("'/wait'"), '启动脚本没有等 DD 结束（拿不到退出码）');
  assert.ok(dm.includes('exit-code.txt'), '没有把 DD 退出码写进文件（start 的退出码不可靠）');
  assert.ok(dm.includes("'exit', ''].join"), '控制台窗口不会自动关闭');
  assert.ok(dm.includes('readConsoleUsername(readFileSync(logPath))'), '成功后没有提前收工（要等手动关窗）');
  assert.ok(dm.includes('ELECTRON_RUN_AS_NODE'), '引导器没有以 Node 方式启动');
  assert.ok(dm.includes('readConsoleUsername'), '没有从 DD 输出里解析账号名');
  const runner = readFileSync(new URL('../lib/qr-console-runner.cjs', import.meta.url), 'utf8');
  assert.ok(runner.includes('process.stdout.write'), '引导器没有把字节转发到控制台');
  assert.ok(runner.includes('fs.writeSync(log'), '引导器没有写日志');
  assert.ok(dm.includes('state._exit !== 0'), '退出码非 0 没有报错');
  assert.ok(dm.includes('function tokenRoots(home)'), '没有把真实 IsolatedStorage 计入 token 检测');
  assert.ok(dm.includes('qrLoginStart, qrLoginStatus, qrLoginCancel, qrConsoleStart'), 'qrConsoleStart 未导出');
  const routes = readFileSync(new URL('../lib/routes/workshop.js', import.meta.url), 'utf8');
  assert.ok(routes.includes("/login/qr/console"), '缺少 /login/qr/console 路由');
  const view = readFileSync(new URL('../src/picker/workshop-view.js', import.meta.url), 'utf8');
  assert.ok(view.includes('onQrConsole'), '面板没有接 onQrConsole');
  const h = readFileSync(new URL('../src/client/handlers/workshop-handlers.js', import.meta.url), 'utf8');
  assert.ok(h.includes('function onWorkshopQrConsole'), '缺少 onWorkshopQrConsole 处理器');
});

await checkAsync('扫码登录：凭据写盘失败不得报 success；失败会转 error 并带可读原因', async () => {
  const base = mkdtempSync(join(tmpdir(), 'we-qr-cred-'));
  const prevData = process.env.DSH_WE_DATA_DIR;
  process.env.DSH_WE_DATA_DIR = base;
  let qr = null;
  try {
    writeFileSync(join(base, 'account.config'), '{}');
    let child = null;
    const spawnImpl = () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.pid = 424242;
      child.kill = () => true;
      return child;
    };
    const deps = {
      detectBin: () => join(base, 'fake-DepotDownloader'),
      guessFailure: () => '', isolatedEnv: () => ({ env: {}, cwd: base }), log: () => {},
      spawnImpl, clearTokenPresence: () => {}, APP_ID: '431960',
      extractQrBlock: () => null, normalizeQrText: (x) => String(x),
      findAccountConfig: () => join(base, 'account.config'), homeDir: () => base,
      pluginDataDir: () => base, readAccountNameFromConfig: () => 'alice',
      readConsoleUsername: () => '', usernameFromQrBuffer: () => '',
      workRoot: () => base, writeTokenCredentials: () => { throw new Error('disk full'); },
    };
    qr = createQrLogin(deps);
    assert.equal(qr.qrLoginStart().status, 'pending');
    child.stdout.emit('data', Buffer.from('Got 1 licenses for account!\n', 'utf8'));
    const after = qr.qrLoginStatus();
    assert.equal(after.status, 'error', '凭据写盘失败后仍报 success');
    assert.ok(/保存.*凭据失败/.test(after.error) && /disk full/.test(after.error), '错误文案没有说明保存凭据失败：' + after.error);
    assert.equal(after.username, '');
  } finally {
    if (qr) { try { qr.qrLoginCancel(); } catch { /* ignore */ } }
    if (prevData === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevData;
    rmSync(base, { recursive: true, force: true });
  }
});
check('扫码登录源码：三处成功路径都先写凭据且失败走 error（含控制台空用户名也写 token-only）', () => {
  const qrSrc = readFileSync(new URL('../lib/download-manager-qr.js', import.meta.url), 'utf8');
  assert.ok(!/writeTokenCredentials\([^)]*\);\s*\}\s*catch\s*\{\s*\/\*\s*ignore\s*\*\/\s*\}/.test(qrSrc),
    '仍有吞掉 writeTokenCredentials 异常后继续的路径');
  assert.equal((qrSrc.match(/failCredentialSave\(/g) || []).length >= 4, true, '凭据失败没有统一转 error');
  assert.ok(!/if \(uname\) \{ try \{ writeTokenCredentials\(/.test(qrSrc), '控制台空用户名路径仍跳过写凭据');
});

// ── ⑤ /workshop/preview 封面代理的三条边界 ────────────────────────────────
// 这个端点此前零守卫覆盖。旧实现有三处可被利用的面：
//   ① 无超时 ⇒ 上游挂住时永久占 socket；
//   ② 8 MiB 上限在 `await resp.arrayBuffer()` **之后**才判 ⇒ chunked 响应先把堆撑爆；
//   ③ 主机白名单只看后缀 `steamusercontent.com`，DNS 可把该域名解析到 127.0.0.1
//      （DNS rebinding）⇒ 宿主回吐本机响应字节。
//
// ⚠️ 为什么用**行为**判据而不是只读源码字符串：变异实测证明，字符串判据咬不住
//    「字面量还在、但执行路径被改掉」的变异 —— 把 `resp.body` 换成 null（逼主路径
//    回落 arrayBuffer）或把 signal 从 init 里删掉，源码里 `body.getReader()` 与
//    `AbortSignal.timeout(` 两个字面量都还在，字符串判据照样绿。
{
  const routesSrc = readFileSync(new URL('../lib/routes/workshop.js', import.meta.url), 'utf8');
  const code = stripComments(routesSrc);

  check('/preview 代理：调用的拒绝被接住（不产生 unhandled rejection）', () => {
    assert.ok(/proxyImage\(target, res\)\.catch\(/.test(code), '调用点没有 catch');
  });
  check('isPreviewPrivateHost 行为：私网/环回全判真，公网与普通域名判假', () => {
    for (const bad of ['127.0.0.1', '10.1.2.3', '0.0.0.0', '192.168.1.1', '169.254.169.254',
      '172.16.0.1', '172.31.255.255', '100.64.0.1', '::1', '::', 'fd00::1', 'fe80::1',
      '::ffff:127.0.0.1', '::127.0.0.1']) {
      assert.equal(isPreviewPrivateHost(bad), true, '应为私网：' + bad);
    }
    for (const ok of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '100.63.255.255',
      '2001:4860:4860::8888', 'images.steamusercontent.com', 'steamusercontent.com']) {
      assert.equal(isPreviewPrivateHost(ok), false, '不应判私网：' + ok);
    }
    assert.equal(isPreviewPrivateHost(''), true, '空主机名应判真（拒绝）');
  });
}

// 异步那一项单独收尾（check 是同步的，async fn 会返回 Promise ⇒ 手动跑一遍）
(async () => {
  // ── /preview 代理的三条边界（**行为**判据，注入 fetch / lookup）──────────────
  // 最小应答夹具：记状态码、头与 body。
  const mkPreviewRes = () => {
    const out = { statusCode: 200, headers: {}, body: '', ended: false };
    out.setHeader = (k, v) => { out.headers[k.toLowerCase()] = v; };
    out.end = (text) => { out.body = text == null ? '' : String(text); out.ended = true; };
    return out;
  };
  const publicLookup = async () => [{ address: '104.18.0.1', family: 4 }];
  const TARGET = new URL('https://images.steamusercontent.com/ugc/1/2.jpg');
  // 非官方图片主机：仅官方图片主机豁免私网校验，同域其它后缀照旧全量守卫。
  const UNTRUSTED_TARGET = new URL('https://cdn-not-trusted.steamusercontent.com/ugc/1/2.jpg');
  /** 造一个带流式 body 的假 Response（chunked：不给 content-length）。 */
  const streamingResp = (chunks, { status = 200, headers = {} } = {}) => {
    const out = {
      cancels: 0,
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k) => (k.toLowerCase() in headers ? headers[k.toLowerCase()] : null) },
      body: null,
      // 旧实现走的那条路：只要它被调用就说明主路径回落了（判据据此判红）。
      async arrayBuffer() { throw new Error('arrayBuffer 被调用了 —— 主路径没有走流式计闸'); },
    };
    out.body = {
      getReader() {
        let i = 0;
        let cancelled = false;
        return {
          async read() {
            if (cancelled || i >= chunks.length) return { done: true, value: undefined };
            const value = chunks[i]; i += 1;
            return { done: false, value };
          },
          async cancel() { cancelled = true; out.cancels += 1; },
        };
      },
    };
    return out;
  };

  try {
    // ① 超时：注入的 fetch 必须收到一个 signal。
    let seenInit = null;
    const res1 = mkPreviewRes();
    await proxyImage(TARGET, res1, {
      lookupImpl: publicLookup,
      fetchImpl: async (_u, init) => { seenInit = init; return streamingResp([new Uint8Array([1, 2, 3])]); },
    });
    assert.ok(seenInit && seenInit.signal, 'fetch 没有收到 signal（无整体超时）');
    assert.equal(seenInit.redirect, 'manual', '丢了 redirect: manual');
    assert.equal(res1.body, '', '正常小响应没有原样回吐');
    console.log('  ✓ /preview：fetch 收到超时 signal，且不跟随重定向');
  } catch (e) { console.log('  ✗ /preview 超时判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ② 流式计闸：超限必须**边读边拒**，且不许回落 arrayBuffer。
    const big = 9 * 1024 * 1024;   // > 8 MiB
    const chunk = new Uint8Array(1024 * 1024);
    const chunks = Array.from({ length: Math.ceil(big / chunk.length) }, () => chunk);
    let reads = 0;
    const resp = streamingResp(chunks);
    const origGetReader = resp.body.getReader.bind(resp.body);
    resp.body.getReader = () => {
      const r = origGetReader();
      const origRead = r.read.bind(r);
      r.read = async () => { reads += 1; return origRead(); };
      return r;
    };
    const res2 = mkPreviewRes();
    await proxyImage(TARGET, res2, { lookupImpl: publicLookup, fetchImpl: async () => resp });
    assert.equal(res2.statusCode, 502, '超限没有回 502');
    assert.equal(res2.body, 'too large');
    // 读满 8 MiB 就该停：9 次 1MiB 分片里，第 9 次读到即超限 ⇒ 远小于"读完整包"。
    assert.ok(reads <= 9, `没有边读边拒（读了 ${reads} 个分片）`);
    // 超限后必须 cancel 读取器：不 cancel 的话上游还在往这条连接灌字节，
    // 宿主侧的 socket 与缓冲继续被占（"已拒"与"已停"是两件事）。
    assert.equal(resp.cancels, 1, `超限后没有 cancel 读取器（cancels=${resp.cancels}）`);
    console.log('  ✓ /preview：超限在流式读取中途就拒（' + reads + ' 个分片）并 cancel，未回落 arrayBuffer');
  } catch (e) { console.log('  ✗ /preview 流式计闸判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ③ 私网校验（非官方主机）：DNS 解析到环回 ⇒ 拒绝，且**不发起** fetch。
    let fetched = false;
    const res3 = mkPreviewRes();
    await proxyImage(UNTRUSTED_TARGET, res3, {
      lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
      fetchImpl: async () => { fetched = true; return streamingResp([]); },
    });
    assert.equal(res3.statusCode, 502, '私网地址没有回 502');
    assert.equal(fetched, false, '私网地址仍然发起了 fetch（DNS rebinding 可用）');
    console.log('  ✓ /preview（非官方主机）：DNS 解析到环回即拒，且不发起 fetch');
  } catch (e) { console.log('  ✗ /preview 私网校验判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ③b 多个答案里只要有一个是私网就拒（rebinding 常用"混合答案"绕过单点校验）。
    let fetched = false;
    const res4 = mkPreviewRes();
    await proxyImage(UNTRUSTED_TARGET, res4, {
      lookupImpl: async () => [{ address: '104.18.0.1', family: 4 }, { address: '169.254.169.254', family: 4 }],
      fetchImpl: async () => { fetched = true; return streamingResp([]); },
    });
    assert.equal(res4.statusCode, 502, '混合答案里的私网项没有被拒');
    assert.equal(fetched, false, '混合答案仍然发起了 fetch');
    console.log('  ✓ /preview：混合 DNS 答案里任一私网即拒');
  } catch (e) { console.log('  ✗ /preview 混合答案判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ③c 官方图片主机豁免：加速器把 images.steamusercontent.com 劫持到本地代理网段
    // （172.16.0.0/12）是合法必需场景 ⇒ 官方主机解析到私网也必须照常发起 fetch 并回吐字节。
    let fetched = false;
    const res5 = mkPreviewRes();
    await proxyImage(TARGET, res5, {
      lookupImpl: async () => [{ address: '172.19.0.151', family: 4 }],
      fetchImpl: async () => { fetched = true; return streamingResp([new Uint8Array([1, 2, 3])]); },
    });
    assert.equal(fetched, true, '官方主机解析到私网没有发起 fetch（封面仍被私网校验误杀）');
    assert.equal(res5.statusCode, 200, '官方主机被私网校验拒绝');
    assert.equal(res5.body, '', '官方主机没有原样回吐字节');
    console.log('  ✓ /preview（官方图片主机）：解析到私网（加速器网段）照常抓取回吐');
  } catch (e) { console.log('  ✗ /preview 官方主机豁免判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ③d 官方主机豁免不等于跳过 DNS 校验：link-local / 云元数据地址仍必须拒绝。
    let looked = 0;
    let fetched = false;
    const res6 = mkPreviewRes();
    await proxyImage(TARGET, res6, {
      lookupImpl: async () => { looked += 1; return [{ address: '169.254.169.254', family: 4 }]; },
      fetchImpl: async () => { fetched = true; return streamingResp([new Uint8Array([1])]); },
    });
    assert.equal(looked, 1, '官方主机跳过了 DNS 解析（应仍解析以拦住元数据/link-local）');
    assert.equal(res6.statusCode, 502, '官方主机的元数据地址没有回 502');
    assert.equal(fetched, false, '官方主机的元数据地址仍发起了 fetch');
    console.log('  ✓ /preview（官方图片主机）：仍解析 DNS，169.254 元数据地址被拒');
  } catch (e) { console.log('  ✗ /preview 官方主机元数据地址判据 — ' + (e && e.message)); failed += 1; }

  try {
    // ③e 官方主机指向环回本地代理（127.0.0.1）仍合法，不能把本地代理整类误杀。
    let fetched = false;
    const res7 = mkPreviewRes();
    await proxyImage(TARGET, res7, {
      lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
      fetchImpl: async () => { fetched = true; return streamingResp([new Uint8Array([1, 2])]); },
    });
    assert.equal(fetched, true, '官方主机解析到环回本地代理被误杀');
    assert.equal(res7.statusCode, 200, '环回本地代理没有正常回吐');
    console.log('  ✓ /preview（官方图片主机）：环回本地代理仍可回吐');
  } catch (e) { console.log('  ✗ /preview 官方主机环回代理判据 — ' + (e && e.message)); failed += 1; }

  try {
    process.env.DSH_WE_DATA_DIR = mkdtempSync(join(tmpdir(), 'we-ws-'));
    const dm = createDownloadManager({ detectBin: () => null });
    const id = dm.enqueue('999', 'Async');
    await new Promise((r) => { setTimeout(r, 40); });
    const t = dm.list().find((x) => x.id === id);
    assert.equal(t.status, 'failed');
    dm.dispose();
    console.log('  ✓ 异步：缺工具入队任务失败（tool-missing）');
  } catch (e) {
    console.log('  ✗ 异步任务失败判据 — ' + (e && e.message)); failed += 1;
  }
  try {
    // 详情接口失败（例如经加速器时超时）⇒ 搜索降级返回浏览页条目，而不是整次失败。
    const html = '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123"><img src="https://x/p.jpg"></a>'
      + '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123">Hello &amp; World</a> total_count\\":33952';
    let calls = 0;
    const svc = createWorkshopService({
      ttlMs: 1,
      fetchImpl: async (url) => {
        calls += 1;
        if (String(url).includes('GetPublishedFileDetails')) {
          const err = new Error('The operation was aborted due to timeout');
          err.name = 'AbortError';
          throw err;
        }
        return { ok: true, status: 200, text: async () => html };
      },
    });
    const out = await svc.search({ sort: 'trend', page: 1 });
    assert.equal(out.items.length, 1);
    assert.equal(out.items[0].id, '123');
    assert.equal(out.degraded, true);
    assert.ok(calls >= 3, '浏览 1 次 + 详情重试 2 次，实际 ' + calls);
    console.log('  ✓ 异步：详情接口失败时降级返回浏览页条目（degraded=true，不整次失败）');
  } catch (e) {
    console.log('  ✗ 详情降级判据 — ' + (e && e.message)); failed += 1;
  }

  try {
    // 降级结果**不许**吃满 5 分钟长缓存：一次网络抖动会让整页条目退化成
    // tags=[] / type='unknown' 并卡满 5 分钟，期间按类型/标签筛选全部漏空。
    // 判据（行为面）：降级结果在 degradedTtlMs 之后必须重新取数；正常结果仍走长 TTL。
    const html = '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123"><img src="https://x/p.jpg"></a>'
      + '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123">Hello &amp; World</a> total_count\\":33952';
    let browseCalls = 0;
    const svc = createWorkshopService({
      ttlMs: 5000,            // 正常结果的长 TTL
      degradedTtlMs: 40,      // 降级结果的短 TTL
      fetchImpl: async (url) => {
        if (String(url).includes('GetPublishedFileDetails')) {
          const err = new Error('boom'); err.name = 'AbortError'; throw err;
        }
        browseCalls += 1;
        return { ok: true, status: 200, text: async () => html };
      },
    });
    const a = await svc.search({ sort: 'trend', page: 1 });
    assert.equal(a.degraded, true, '夹具应产生降级结果');
    const afterFirst = browseCalls;
    // 短 TTL 内：命中缓存（防同一瞬间的重复请求打爆上游）。
    await svc.search({ sort: 'trend', page: 1 });
    assert.equal(browseCalls, afterFirst, '短 TTL 内应当命中缓存');
    // 短 TTL 过：必须重新取数（这正是修复点 —— 旧实现会卡满 ttlMs）。
    await new Promise((r) => { setTimeout(r, 70); });
    await svc.search({ sort: 'trend', page: 1 });
    assert.ok(browseCalls > afterFirst, '降级结果过了短 TTL 仍命中长缓存（卡在 5 分钟档）');
    console.log('  ✓ 异步：降级结果只吃短 TTL（' + browseCalls + ' 次取数），不会卡满长缓存');
  } catch (e) {
    console.log('  ✗ 降级缓存 TTL 判据 — ' + (e && e.message)); failed += 1;
  }

  try {
    // 反向对照：正常（非降级）结果仍然走长 TTL —— 短 TTL 只作用于降级那一档。
    const html = '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123"><img src="https://x/p.jpg"></a>'
      + '<a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123">Hello &amp; World</a> total_count\\":33952';
    let browseCalls = 0;
    const svc = createWorkshopService({
      ttlMs: 5000,
      degradedTtlMs: 40,
      fetchImpl: async (url) => {
        if (String(url).includes('GetPublishedFileDetails')) {
          // 详情夹具：必须带 result: 1（fetchDetails 靠它判成功）且用 .json()（不是 .text()）。
          return { ok: true, status: 200, json: async () => ({ response: { publishedfiledetails: [
            { result: 1, publishedfileid: '123', title: 'Hello', tags: [{ tag: 'Anime' }], preview_url: 'https://x/p.jpg' },
          ] } }) };
        }
        browseCalls += 1;
        return { ok: true, status: 200, text: async () => html };
      },
    });
    const a = await svc.search({ sort: 'trend', page: 1 });
    assert.equal(a.degraded, false, '夹具应产生正常结果');
    const afterFirst = browseCalls;
    await new Promise((r) => { setTimeout(r, 70); });
    await svc.search({ sort: 'trend', page: 1 });
    assert.equal(browseCalls, afterFirst, '正常结果过了短 TTL 就被淘汰（短 TTL 误伤了正常档）');
    console.log('  ✓ 异步：正常结果仍走长 TTL（短 TTL 只作用于降级档）');
  } catch (e) {
    console.log('  ✗ 正常结果 TTL 判据 — ' + (e && e.message)); failed += 1;
  }

  // ── A9：工坊下载并发闸（**行为**判据）───────────────────────────────────────
  // 为什么必须是行为判据：闸管的是「同时在跑几个子进程」，而源码里 `maxConcurrent` 字面量还在
  // ≠ 调度路径没被改坏 —— 去掉 while 条件、把闸值写死成大数、取消后仍被调度，字面量都留着。
  // 这里注入假 detectBin / 假子进程，真跑 run() 的全流程（读凭据 → 建工作目录 → spawn →
  // close），只拿「spawn 了几个 / 谁在跑 / 定时器还在不在」这些外部可见的事实下判。
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const sleep = (ms) => new Promise((r) => { realSetTimeout(r, ms); });
  /**
   * A9 段只判并发闸的调度行为，不验证加密后端。
   * 用假后端代替 DPAPI / PowerShell：Windows 上每次写/读凭据要同步起一次 PowerShell
   *（本机约 2.8s），3 个任务串行起完需 ~10s，超过 `until` 的 5s 窗口，会让「maxConcurrent=3
   * 该起 3 个」误判成没起到 3 个。结束时恢复真实后端。
   */
  const a9FakeBackend = {
    protect: (plain, username) => (plain ? { enc: 'fake', data: 'ENC:' + plain, account: username } : null),
    unprotect: (rec) => (rec && typeof rec.data === 'string' ? rec.data.replace(/^ENC:/, '') : ''),
    forget: () => {},
  };
  __credTestSeam.setSecretBackend(a9FakeBackend);
  /** 轮询到条件成立（最多 ms 毫秒）；不成立返回 false，由调用方断言。 */
  const until = async (pred, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (pred()) return true;
      await sleep(5);
    }
    return pred();
  };
  /** 异步判据：与同步 check 同一套输出口径。 */
  const checkAsync = async (name, fn) => {
    try { await fn(); console.log('  ✓ ' + name); }
    catch (e) { console.log('  ✗ ' + name + ' — ' + (e && e.message)); failed += 1; }
  };
  /**
   * 假子进程：spawn 时登记一条记录，close 之前一直占着「在跑」名额。
   * `started()` 按 spawn 顺序给出 itemId —— 调度顺序与并发峰值都从这里读，不看源码。
   */
  const mkFakeSpawn = () => {
    const spawned = [];
    let live = 0;
    let peak = 0;
    const spawnImpl = (bin, args) => {
      const child = new EventEmitter();
      child.pid = 4242 + spawned.length;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = { writable: true, destroyed: false, write() { return true; } };
      child.kills = [];
      child.kill = (sig) => { child.kills.push(sig); return true; };
      const rec = { bin, args, child, itemId: args[args.indexOf('-pubfile') + 1], closed: false };
      live += 1;
      peak = Math.max(peak, live);
      spawned.push(rec);
      child.on('close', () => { live -= 1; rec.closed = true; });
      return child;
    };
    return {
      spawnImpl,
      spawned,
      live: () => live,
      peak: () => peak,
      started: () => spawned.map((r) => r.itemId),
      // 退出码给 1：走 fail() 那条路，不碰 install（判据只关心调度，不管落盘）。
      finish: (rec, code = 1) => { rec.child.emit('close', code); },
    };
  };
  /** 每个用例一套干净的凭据 + 数据目录；LOCALAPPDATA 指到空目录，别让本机 Steam 登录态掺进来。 */
  const a9Env = () => {
    const dir = mkdtempSync(join(tmpdir(), 'we-ws-a9-'));
    process.env.DSH_WE_DATA_DIR = dir;
    process.env.LOCALAPPDATA = join(dir, 'local-empty');
    writeCredentials('a9-user', 'pw', () => {});
    return dir;
  };
  const mkDm = (fx, extra) => createDownloadManager({
    detectBin: () => 'C:\\fake\\DepotDownloader.exe',
    spawnImpl: fx.spawnImpl,
    log: () => {},
    getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
    ...(extra || {}),
  });
  const teardown = (dm, fx) => {
    try { dm.dispose(); } catch { /* ignore */ }
    for (const r of fx.spawned) { if (!r.closed) { try { fx.finish(r); } catch { /* ignore */ } } }
  };
  /**
   * 只在判据窗口内接管 setTimeout / clearTimeout：用来数「管理器留下的悬空定时器」。
   * 只算**保活**事件循环的那些（`hasRef()`）：killChild 的 SIGKILL 兜底本来就是 unref 的，
   * 它不算悬空；排队的启动定时器是 ref 的，正是要抓的对象。
   */
  const withTimerProbe = async (fn) => {
    const pending = new Set();
    globalThis.setTimeout = function trackedSetTimeout(cb, ms, ...rest) {
      const h = realSetTimeout(function () { pending.delete(h); return cb(...rest); }, ms);
      pending.add(h);
      return h;
    };
    globalThis.clearTimeout = function trackedClearTimeout(h) { pending.delete(h); return realClearTimeout(h); };
    const refed = () => [...pending].filter((h) => typeof h.hasRef === 'function' && h.hasRef());
    try { return await fn(refed); } finally {
      globalThis.setTimeout = realSetTimeout;
      globalThis.clearTimeout = realClearTimeout;
    }
  };

  /**
   * M1 判据专用环境：`depotdl-home` 里铺一棵 ~1.5k 目录的树，让 `run()` 的登录态体检
   * （`tokenStorePresentP`）真的跨很多个事件循环 tick（实测数百毫秒）—— 只有体检还在
   * await 中，cancel / dispose 才测得到本次异步化新开出的那个窗口。
   * 树只造一棵，两个判据共用（每次进入前清掉 3s 的 token 存在性缓存）。
   */
  let tokenTreeDir = null;
  const tokenTreeEnv = () => {
    if (!tokenTreeDir) {
      tokenTreeDir = a9Env();
      const home = join(tokenTreeDir, 'depotdl-home');
      for (let i = 0; i < 1500; i++) {
        const d = join(home, 'iso' + Math.floor(i / 100), 'sub' + (i % 100));
        mkdirSync(d, { recursive: true });
        writeFileSync(join(d, 'f.dat'), 'x');
      }
    }
    process.env.DSH_WE_DATA_DIR = tokenTreeDir;
    process.env.LOCALAPPDATA = join(tokenTreeDir, 'local-empty');
    __tokenWalkTestSeam.resetTokenPresenceCache();
    return tokenTreeDir;
  };
  /**
   * 等「这一轮体检」真的走完：再扫一遍同一棵树（第二次扫描起点晚于 run 里那次），
   * 它回来时 run 的 await 必然已经落地；再多让一个 tick 给 continuation。
   */
  const drainTokenScan = async () => {
    try { await __tokenWalkTestSeam.tokenStorePresentP(join(process.env.DSH_WE_DATA_DIR, 'depotdl-home')); } catch { /* ignore */ }
    await sleep(80);
  };

  const prevA9Data = process.env.DSH_WE_DATA_DIR;
  const prevA9Local = process.env.LOCALAPPDATA;
  try {
    await checkAsync('并发闸：默认同时最多 2 个在跑，其余停在 queued（list() 字段与排序不变）', async () => {
      a9Env();
      const fx = mkFakeSpawn();
      const dm = mkDm(fx);
      const ids = ['1001', '1002', '1003'].map((it) => dm.enqueue(it, 'T' + it));
      assert.equal(ids.length, 3);
      assert.ok(await until(() => fx.spawned.length >= 2), '迟迟没有任务启动');
      await sleep(80); // 给「本不该启动的」留足时间窗
      assert.equal(fx.spawned.length, 2, '超出并发上限的任务被启动了：' + fx.started().join(','));
      assert.equal(fx.live(), 2);
      const snap = dm.list();
      assert.deepEqual(snap.map((t) => t.id), ids, 'list() 排序变了');
      assert.deepEqual(snap.map((t) => t.status), ['authenticating', 'authenticating', 'queued']);
      assert.equal(snap[2].startedAt, null, '排队任务不该有 startedAt');
      assert.deepEqual(Object.keys(snap[0]).sort(), ['createdAt', 'downloadedBytes', 'elapsedMs', 'errorCode',
        'errorMsg', 'finishedAt', 'guard', 'id', 'itemId', 'progress', 'queuePos', 'retryCount',
        'speedBytesPerSec', 'stage', 'stageStartedAt', 'stalled', 'startedAt', 'status', 'title'], 'list() 字段变了');
      teardown(dm, fx);
    });

    await checkAsync('并发闸：排队任务在前一个结束后才启动（按入队顺序补位，全程不超上限）', async () => {
      a9Env();
      const fx = mkFakeSpawn();
      const dm = mkDm(fx, { maxConcurrent: 2 });
      for (const it of ['2001', '2002', '2003', '2004', '2005']) dm.enqueue(it, 'T');
      assert.ok(await until(() => fx.spawned.length === 2), '前两个任务没有启动');
      assert.deepEqual(fx.started(), ['2001', '2002']);
      // 结束 1 个 → 只补 1 个，且补的是队首
      fx.finish(fx.spawned[0]);
      assert.ok(await until(() => fx.spawned.length === 3), '前一个结束后没有补位');
      await sleep(80);
      assert.equal(fx.spawned.length, 3, '腾出 1 个名额却补了不止 1 个');
      assert.deepEqual(fx.started(), ['2001', '2002', '2003']);
      fx.finish(fx.spawned[1]);
      assert.ok(await until(() => fx.spawned.length === 4), '第二次补位没发生');
      fx.finish(fx.spawned[2]);
      assert.ok(await until(() => fx.spawned.length === 5), '第三次补位没发生');
      assert.deepEqual(fx.started(), ['2001', '2002', '2003', '2004', '2005']);
      assert.ok(fx.peak() <= 2, '同时在跑的子进程超过上限：' + fx.peak());
      teardown(dm, fx);
    });

    await checkAsync('并发闸：排队中的任务被 cancel 后不会被启动，队列照常往下走', async () => {
      a9Env();
      const fx = mkFakeSpawn();
      const dm = mkDm(fx, { maxConcurrent: 1 });
      const ids = ['3001', '3002', '3003'].map((it) => dm.enqueue(it, 'T'));
      assert.ok(await until(() => fx.spawned.length === 1), '第一个任务没有启动');
      assert.equal(dm.cancel(ids[1]), true, '排队任务取消失败');
      const cancelled = dm.list().find((t) => t.id === ids[1]);
      assert.equal(cancelled.status, 'failed');
      assert.equal(cancelled.errorCode, 'cancelled');
      // 腾出名额：第 3 个必须补位，被取消的第 2 个绝不能启动
      fx.finish(fx.spawned[0]);
      assert.ok(await until(() => fx.spawned.length === 2), '排队任务没有补位');
      await sleep(120);
      assert.deepEqual(fx.started(), ['3001', '3003'], '被取消的排队任务被启动了');
      assert.equal(dm.list().find((t) => t.id === ids[1]).status, 'failed', '已取消的任务状态被改写');
      assert.equal(dm.cancel(ids[1]), false, '已失败的任务还能再取消一次');
      teardown(dm, fx);
    });

    await checkAsync('并发闸：dispose 后排队任务不再启动，且不留悬空定时器', async () => {
      a9Env();
      // ① 闸满时 dispose：在跑的子进程随 close 收尾时不得再把排队的拉起来
      const fx = mkFakeSpawn();
      const dm = mkDm(fx, { maxConcurrent: 1 });
      for (const it of ['4001', '4002', '4003']) dm.enqueue(it, 'T');
      assert.ok(await until(() => fx.spawned.length === 1), '第一个任务没有启动');
      await withTimerProbe(async (refed) => {
        dm.dispose();
        assert.equal(refed().length, 0, 'dispose 之后还留着保活事件循环的定时器');
        fx.finish(fx.spawned[0]);
        await sleep(150);
        assert.equal(refed().length, 0, 'dispose 之后又排了新的定时器');
      });
      assert.deepEqual(fx.started(), ['4001'], 'dispose 之后排队任务被启动了');
      assert.deepEqual(dm.list(), [], 'dispose 之后任务表没清空');
      // ② 入队后立刻 dispose（启动定时器还没触发）：定时器必须被清掉
      const fx2 = mkFakeSpawn();
      const dm2 = mkDm(fx2, { maxConcurrent: 2 });
      await withTimerProbe(async (refed) => {
        dm2.enqueue('4011', 'T');
        dm2.enqueue('4012', 'T');
        assert.ok(refed().length >= 1, '判据空转：入队没有排启动定时器');
        dm2.dispose();
        assert.equal(refed().length, 0, 'dispose 没有清掉已排的启动定时器');
        await sleep(120);
        assert.equal(fx2.spawned.length, 0, 'dispose 之后还起了子进程');
      });
    });

    await checkAsync('体检 await 期间 cancel ⇒ 之后不再 spawn，状态保持 cancelled（不出现 done + errorCode:cancelled）', async () => {
      tokenTreeEnv();
      const fx = mkFakeSpawn();
      let runStarted = false;
      const dm = createDownloadManager({
        detectBin: () => { runStarted = true; return 'C:\\fake\\DepotDownloader.exe'; },
        spawnImpl: fx.spawnImpl,
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
      });
      try {
        const id = dm.enqueue('8001', 'T8001');
        assert.ok(await until(() => runStarted, 5000), '任务没有进入 run');
        // 大树让体检跨 tick：这里醒来时 run 还停在 `await tokenStorePresentP` 上。
        // 先钉住这个窗口事实，否则判据会在「体检已经结束」时变成空转。
        assert.equal(fx.spawned.length, 0, '判据空转：体检在 cancel 之前就结束并 spawn 了');
        assert.equal(dm.list().find((t) => t.id === id).status, 'queued', '体检期间任务状态不该已被改写');
        assert.equal(dm.cancel(id), true, '取消体检中的任务失败');
        await drainTokenScan();
        assert.equal(fx.spawned.length, 0, 'cancel 之后体检回来仍 spawn 了子进程');
        const t = dm.list().find((x) => x.id === id);
        assert.equal(t.status, 'failed', 'cancel 之后状态被改写成 ' + t.status);
        assert.equal(t.errorCode, 'cancelled');
        // 自相矛盾快照会直接进 /downloads 轮询响应：done 与 cancelled 不能同时成立。
        assert.ok(!(t.status === 'done' && t.errorCode === 'cancelled'), '出现 done + errorCode:cancelled 的自相矛盾快照');
        assert.equal(t.progress, 0, '取消后进度被后续步骤改成了 ' + t.progress);
      } finally {
        teardown(dm, fx);
      }
    });

    await checkAsync('体检 await 期间 dispose ⇒ 之后不再 spawn、无 ref 定时器残留', async () => {
      tokenTreeEnv();
      const fx = mkFakeSpawn();
      await withTimerProbe(async (refed) => {
        let runStarted = false;
        const dm = createDownloadManager({
          detectBin: () => { runStarted = true; return 'C:\\fake\\DepotDownloader.exe'; },
          spawnImpl: fx.spawnImpl,
          log: () => {},
          getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        });
        try {
          dm.enqueue('8002', 'T8002');
          assert.ok(await until(() => runStarted, 5000), '任务没有进入 run');
          assert.equal(fx.spawned.length, 0, '判据空转：体检在 dispose 之前就结束并 spawn 了');
          dm.dispose();
          assert.equal(refed().length, 0, 'dispose 之后还留着保活事件循环的定时器');
          await drainTokenScan();
          assert.equal(fx.spawned.length, 0, 'dispose 之后体检回来仍 spawn 了子进程');
          assert.equal(refed().length, 0, 'dispose 之后又排了新的保活定时器');
          assert.deepEqual(dm.list(), [], 'dispose 之后任务表没清空');
        } finally {
          teardown(dm, fx);
        }
      });
    });

    await checkAsync('并发闸：run 抛异常（detectBin / spawn 同步抛）不卡死队列', async () => {
      a9Env();
      const fx = mkFakeSpawn();
      let detectCalls = 0;
      const dm = createDownloadManager({
        // 第 1 个任务在 detectBin 就炸：run 直接 reject，调度器必须还名额
        detectBin: () => { detectCalls += 1; if (detectCalls === 1) throw new Error('detectBin 炸了'); return 'C:\\fake\\DepotDownloader.exe'; },
        // 第 2 个任务在 spawn 同步抛：run 内部 fail()，名额同样要还
        spawnImpl: (bin, args) => {
          if (args[args.indexOf('-pubfile') + 1] === '5002') throw new Error('spawn 炸了');
          return fx.spawnImpl(bin, args);
        },
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        maxConcurrent: 1,
      });
      const ids = ['5001', '5002', '5003'].map((it) => dm.enqueue(it, 'T'));
      assert.ok(await until(() => fx.spawned.length === 1), '异常之后队列没有继续往下走');
      await sleep(120);
      assert.deepEqual(fx.started(), ['5003'], '异常路径把队列顺序 / 补位弄乱了');
      assert.equal(fx.peak(), 1, '异常路径让并发越界了：' + fx.peak());
      const t2 = dm.list().find((t) => t.id === ids[1]);
      assert.equal(t2.status, 'failed');
      assert.equal(t2.errorCode, 'spawn');
      teardown(dm, fx);
    });

    await checkAsync('并发闸：retry 重新排队也过闸（不会顶穿上限）', async () => {
      a9Env();
      const fx = mkFakeSpawn();
      const dm = mkDm(fx, { maxConcurrent: 1 });
      const ids = ['6001', '6002'].map((it) => dm.enqueue(it, 'T'));
      assert.ok(await until(() => fx.spawned.length === 1), '第一个任务没有启动');
      assert.equal(dm.cancel(ids[0]), true);
      fx.finish(fx.spawned[0]);
      assert.ok(await until(() => fx.spawned.length === 2), '取消后排队任务没有补位');
      assert.equal(dm.retry(ids[1]), false, '在跑的任务不该能重试');
      assert.equal(dm.retry(ids[0]), true, '失败的任务重试失败');
      await sleep(120);
      assert.equal(fx.spawned.length, 2, 'retry 绕过了并发闸');
      assert.equal(fx.peak(), 1, 'retry 顶穿了并发上限：' + fx.peak());
      fx.finish(fx.spawned[1]);
      assert.ok(await until(() => fx.spawned.length === 3), '重试的任务没有在腾出名额后启动');
      assert.deepEqual(fx.started(), ['6001', '6002', '6001']);
      teardown(dm, fx);
    });

    await checkAsync('并发闸：maxConcurrent 可注入，非法值回落默认 2', async () => {
      a9Env();
      for (const [max, expect] of [[1, 1], [3, 3], [0, 2], [-1, 2], [NaN, 2]]) {
        const fx = mkFakeSpawn();
        const dm = mkDm(fx, { maxConcurrent: max });
        for (const it of ['7001', '7002', '7003', '7004']) dm.enqueue(it, 'T');
        assert.ok(await until(() => fx.spawned.length === expect),
          'maxConcurrent=' + String(max) + ' 时没有起到 ' + expect + ' 个');
        await sleep(60);
        assert.equal(fx.spawned.length, expect, 'maxConcurrent=' + String(max) + ' 时并发不对：' + fx.started().join(','));
        teardown(dm, fx);
      }
    });
  } finally {
    __credTestSeam.setSecretBackend(null); // 恢复真实后端，避免影响后续 A10 / T1 / T2 判据
    if (prevA9Data === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevA9Data;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
    if (prevA9Local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevA9Local;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
    // 体检大树（1.5k 目录）不留给 tmp 目录：A9 的其它小目录维持原有行为，这棵单独清掉。
    if (tokenTreeDir) { try { rmSync(tokenTreeDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  }

  // ── A10：下载工具状态接口的异步探测链（**行为**判据）─────────────────────────
  // 为什么必须是行为判据：这一轮改的是「探测怎么跑」——把异步换回同步、去掉 in-flight 去重、
  // 去掉 TTL、给两条链各开一份缓存，源码里的字面量（execFile / DETECT_TTL_MS / _detectCache）
  // 全都还在。所以下面只认外部可见的事实：探测被调了几次、是哪条链调的、探测挂起时事件循环
  // 有没有转、应答长什么样。
  const realNow = Date.now;
  /** 手动闸门：夹具把探测挂在这上面，直到 release()。 */
  const mkGate = () => {
    let release;
    const p = new Promise((r) => { release = r; });
    return { p, release: () => release() };
  };
  /**
   * 装一对探测夹具并返回计数器（sync / async 各计各的）。
   * 同步夹具形状同 defaultRunCmd（{ status, stdout }），异步夹具形状同 defaultRunCmdAsync
   * （resolve { stdout } / reject）；缺省 = 未命中。
   */
  const a10Probe = (syncImpl, asyncImpl) => {
    const calls = { sync: 0, async: 0 };
    __detectTestSeam.setRunCmd((cmd, args, opts) => {
      calls.sync += 1;
      return syncImpl ? syncImpl(cmd, args, opts) : { status: 1, stdout: '' };
    });
    __detectTestSeam.setRunCmdAsync((cmd, args, opts) => {
      calls.async += 1;
      return asyncImpl ? asyncImpl(cmd, args, opts) : Promise.resolve({ stdout: '' });
    });
    return calls;
  };
  /** 探测环境隔离：数据目录 / LOCALAPPDATA 指到空目录，摘掉 DSH_DEPOTDL_PATH（否则本机状态掺进来）。 */
  const a10Env = () => {
    const dir = mkdtempSync(join(tmpdir(), 'we-ws-a10-'));
    process.env.DSH_WE_DATA_DIR = dir;
    process.env.LOCALAPPDATA = join(dir, 'local-empty');
    delete process.env.DSH_DEPOTDL_PATH;
    return dir;
  };
  /** 假 webServer：把 registerWorkshopRoutes 注册的 prefix handler 抓出来直接调用。 */
  const a10Handler = (statusImpl) => {
    let handler = null;
    registerWorkshopRoutes({ register: (def) => { handler = def.handler; return () => {}; } }, {
      disposers: [], base: '/api', log: () => {}, armBodyIdleTimeout: () => {}, appendDiagLine: () => {},
      workshop: {}, downloads: {}, credentials: {},
      // 与 lib/index.js 的接线逐字一致：status 就是 toolStatus() 的返回值。
      tools: { status: statusImpl || (() => toolStatus()), install: () => Promise.resolve({}), rememberMode: () => {} },
    });
    return handler;
  };
  const a10Res = () => {
    const out = { statusCode: 0, headers: {}, body: '', ended: false };
    out.setHeader = (k, v) => { out.headers[String(k).toLowerCase()] = v; };
    out.end = (b) => { out.body = b == null ? '' : String(b); out.ended = true; };
    return out;
  };
  const a10Req = () => ({ url: '/api/workshop/download-tool', method: 'GET', headers: {}, on() {} });
  /**
   * 判据窗口内接住未处理的拒绝：路由漏接 reject 时，那条 Promise 会变成 unhandledRejection，
   * 而 Node 的默认行为是**整个宿主进程**崩掉（本仓有过 uncaughtException 带走 DSH NEXT 的实锤）。
   * 挂上监听把「崩进程」降级成「记一笔、判据判红」，最后在 finally 里摘掉。
   */
  const unhandled = [];
  const onUnhandled = (e) => { unhandled.push(String((e && e.message) || e)); };
  process.on('unhandledRejection', onUnhandled);

  const prevA10Data = process.env.DSH_WE_DATA_DIR;
  const prevA10Local = process.env.LOCALAPPDATA;
  const prevA10Depot = process.env.DSH_DEPOTDL_PATH;
  try {
    await checkAsync('状态接口：探测挂起时不阻塞事件循环（走异步链、同步链一次都没碰）', async () => {
      a10Env();
      invalidateDetectCache();
      const g = mkGate();
      const calls = a10Probe(
        // 同步夹具：真 spawnSync 就是这样把事件循环钉死的 —— 实现若退回同步链，这里如实复现。
        () => { const t0 = realNow(); while (realNow() - t0 < 60) { /* 忙等 = 阻塞 */ } return { status: 1, stdout: '' }; },
        () => g.p.then(() => ({ stdout: '' })),
      );
      const handler = a10Handler();
      const res = a10Res();
      const order = [];
      handler(a10Req(), res);
      order.push('handler-returned');
      // 探测还挂着：事件循环必须照常转（这个 sleep 能回来就是证据），且应答还没发出。
      await sleep(40);
      order.push('loop-turned');
      assert.equal(res.ended, false, '探测还挂起时应答已经发出 —— 探测没被等待（或压根没探）');
      setImmediate(() => { order.push('immediate'); g.release(); });
      assert.ok(await until(() => res.ended, 3000), '探测放行后一直没有应答');
      order.push('responded');
      assert.deepEqual(order, ['handler-returned', 'loop-turned', 'immediate', 'responded'],
        '事件循环在探测期间没有推进：' + order.join(' → '));
      assert.equal(res.statusCode, 200);
      assert.equal(calls.async, 1, '状态接口没有走异步探测链');
      assert.equal(calls.sync, 0, '状态接口碰了同步探测链（它会把事件循环钉死）');
    });

    await checkAsync('状态接口：并发请求只探测一次（in-flight 去重），且拿到同一份答案', async () => {
      a10Env();
      invalidateDetectCache();
      const g = mkGate();
      const calls = a10Probe(null, () => g.p.then(() => ({ stdout: '/fake/DepotDownloader\n' })));
      const handler = a10Handler();
      const all = [a10Res(), a10Res(), a10Res()];
      for (const res of all) handler(a10Req(), res);
      await sleep(30);
      assert.equal(calls.async, 1, '并发请求各探了一次：' + calls.async);
      assert.equal(calls.sync, 0);
      assert.ok(all.every((r) => !r.ended), '探测挂起期间不应答');
      g.release();
      assert.ok(await until(() => all.every((r) => r.ended), 3000), '并发请求没有全部应答');
      const bodies = all.map((r) => r.body);
      assert.equal(new Set(bodies).size, 1, '并发请求拿到了不同答案');
      assert.equal(JSON.parse(bodies[0]).detectSource, 'path');
      // 去重只针对「在飞」那一次：探测落地后缓存接管，再来一个请求不该再探。
      const again = a10Res();
      handler(a10Req(), again);
      assert.ok(await until(() => again.ended, 3000));
      assert.equal(calls.async, 1, '探测落地后仍重复探测');
    });

    await checkAsync('探测缓存：TTL 内不重复探测，过期后重新探测（两条链同一个 TTL）', async () => {
      a10Env();
      invalidateDetectCache();
      const calls = a10Probe();
      const first = await detectCachedAsync();
      assert.equal(calls.async, 1, '首次请求没有探测');
      await detectCachedAsync();
      assert.equal(calls.async, 1, 'TTL 内重复探测了');
      // 同步链直接读异步链刚写下的缓存：既不重复探测，答案也必须同形。
      assert.deepEqual(detectCached(), first);
      assert.equal(calls.sync, 0, '同步链没有复用异步链写的缓存');
      // 拨快时钟越过 60s TTL：必须重新探测（in-flight 槽位也必须已经释放，否则会并进旧 Promise）。
      const t0 = realNow();
      Date.now = () => t0 + 61 * 1000;
      let afterExpiry;
      try { afterExpiry = await detectCachedAsync(); } finally { Date.now = realNow; }
      assert.equal(calls.async, 2, 'TTL 过期后没有重新探测');
      assert.deepEqual(afterExpiry, first);
      assert.deepEqual(detectCached(), first);
      assert.equal(calls.sync, 0, '同步链在 TTL 内又探了一次');
      // 同步链自己的 TTL 语义不变：过期后重探。
      invalidateDetectCache();
      detectCached();
      assert.equal(calls.sync, 1);
      detectCached();
      assert.equal(calls.sync, 1, '同步链 TTL 内重复探测了');
      const t1 = realNow();
      Date.now = () => t1 + 61 * 1000;
      try { detectCached(); } finally { Date.now = realNow; }
      assert.equal(calls.sync, 2, '同步链 TTL 过期后没有重新探测');
    });

    await checkAsync('两条链共用一份缓存：谁先探到谁写，另一条不重复探（两个方向）', async () => {
      a10Env();
      // 方向 A：同步链先探 → 异步链直接读
      invalidateDetectCache();
      let calls = a10Probe(() => ({ status: 0, stdout: '/sync/DepotDownloader\n' }), null);
      const s = detectCached();
      const a = await detectCachedAsync();
      assert.deepEqual(a, s, '异步链给出的答案与同步链不同');
      assert.equal(calls.sync, 1);
      assert.equal(calls.async, 0, '异步链没有复用同步链写的缓存（各探了一次）');
      // 方向 B：异步链先探 → 同步链直接读
      invalidateDetectCache();
      calls = a10Probe(null, () => Promise.resolve({ stdout: '/async/DepotDownloader\n' }));
      const a2 = await detectCachedAsync();
      const s2 = detectCached();
      assert.deepEqual(s2, a2, '同步链给出的答案与异步链不同');
      assert.equal(calls.async, 1);
      assert.equal(calls.sync, 0, '同步链没有复用异步链写的缓存（各探了一次）');
      // 两条链的返回形状必须完全一致（字段名 / 顺序 / 类型）
      assert.deepEqual(Object.keys(a2), Object.keys(a));
      assert.equal(a.source, 'path');
      assert.equal(a2.source, 'path');
      assert.equal(a.path, '/sync/DepotDownloader');
      assert.equal(a2.path, '/async/DepotDownloader');
    });

    await checkAsync('探测失败 / 超时的回退与同步链逐字同口径（命中 / 非零退出 / 抛异常 / 超时 / 空输出）', async () => {
      a10Env();
      const HIT = '/usr/bin/DepotDownloader';
      const cases = [
        ['命中', () => ({ status: 0, stdout: HIT + '\n' }), () => Promise.resolve({ stdout: HIT + '\n' }), HIT],
        ['非零退出', () => ({ status: 1, stdout: HIT + '\n' }),
          () => Promise.reject(Object.assign(new Error('Command failed'), { code: 1 })), null],
        ['抛异常 / 拒绝', () => { throw new Error('boom'); }, () => Promise.reject(new Error('boom')), null],
        ['5s 超时被杀', () => ({ status: null, signal: 'SIGTERM', error: new Error('spawnSync ETIMEDOUT') }),
          () => Promise.reject(Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM', code: null })), null],
        ['空输出', () => ({ status: 0, stdout: '' }), () => Promise.resolve({ stdout: '' }), null],
        ['同形状夹具给了非零 status', () => ({ status: 1, stdout: HIT + '\n' }),
          () => Promise.resolve({ status: 1, stdout: HIT + '\n' }), null],
      ];
      for (const [label, syncImpl, asyncImpl, expect] of cases) {
        const sv = whichOnPath('DepotDownloader', 'linux', syncImpl);
        const av = await whichOnPathAsync('DepotDownloader', 'linux', asyncImpl);
        assert.equal(sv, expect, label + '（同步链）');
        assert.equal(av, expect, label + '（异步链）');
        assert.equal(av, sv, label + '：两条链口径不一致');
      }
      // detect 层：探测失败时两条链都不许把 PATH 当命中，且整体答案必须一致。
      invalidateDetectCache();
      const calls = a10Probe(() => { throw new Error('探测炸了'); }, () => Promise.reject(new Error('探测炸了')));
      const ds = detectCached();
      invalidateDetectCache();
      const da = await detectCachedAsync();
      assert.deepEqual(da, ds, '探测失败时两条链的 detect 结果不一致');
      assert.notEqual(ds.source, 'path', '探测失败却被当成 PATH 命中');
      assert.equal(calls.sync, 1);
      assert.equal(calls.async, 1);
      // 真跑一遍两条默认执行器（spawnSync vs execFile）：本机环境的答案必须一致。
      __detectTestSeam.reset();
      const name = binFileName(process.platform);
      assert.equal(await whichOnPathAsync(name, process.platform), whichOnPath(name, process.platform),
        '真执行器两条链给出不同答案');
    });

    await checkAsync('对外 JSON 契约逐字不变（成功 200 的字段 / 顺序 / 头；失败 500 { error }）', async () => {
      a10Env();
      invalidateDetectCache();
      a10Probe(null, () => Promise.resolve({ stdout: '/fake/DepotDownloader\n' }));
      const handler = a10Handler();
      const res = a10Res();
      handler(a10Req(), res);
      assert.ok(await until(() => res.ended, 3000), '状态接口没有应答');
      assert.equal(res.statusCode, 200);
      assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
      assert.equal(res.headers['cache-control'], 'no-store');
      // 逐字比对：键集合、键顺序、默认值一个都不能变（path 未装时整个键消失，见下一个用例）。
      assert.equal(res.body, JSON.stringify({
        supported: platformAsset() !== null,
        installed: true,
        path: '/fake/DepotDownloader',
        version: null,
        detectSource: 'path',
        license: 'GPL-2.0',
        source: 'https://github.com/SteamRE/DepotDownloader',
        upstreamVersion: DEPOTDL_VERSION,
        expectedDownloadBytes: EXPECTED_DOWNLOAD_BYTES,
        lastMode: null,
      }), '成功应答的 JSON 逐字变了');

      // 未安装：`path` 键必须整个消失（undefined 被 JSON.stringify 丢掉），detectSource 回落 null。
      invalidateDetectCache();
      a10Probe(null, () => Promise.resolve({ stdout: '' }));
      const miss = a10Res();
      handler(a10Req(), miss);
      assert.ok(await until(() => miss.ended, 3000));
      assert.equal(miss.statusCode, 200);
      const parsed = JSON.parse(miss.body);
      assert.deepEqual(Object.keys(parsed), parsed.installed
        ? ['supported', 'installed', 'path', 'version', 'detectSource', 'license', 'source', 'upstreamVersion', 'expectedDownloadBytes', 'lastMode']
        : ['supported', 'installed', 'version', 'detectSource', 'license', 'source', 'upstreamVersion', 'expectedDownloadBytes', 'lastMode']);
      assert.equal(parsed.installed, parsed.detectSource !== null);
      assert.equal(parsed.version, null);
      assert.equal(parsed.lastMode, null);

      // 失败语义：拒绝与同步抛都是 500 + { error: <message> }（与旧同步版本同口径）。
      const unhandledBefore = unhandled.length;
      const rejected = a10Res();
      a10Handler(() => Promise.reject(new Error('探测炸了')))(a10Req(), rejected);
      assert.ok(await until(() => rejected.ended, 3000), '拒绝时没有应答');
      assert.equal(rejected.statusCode, 500);
      assert.deepEqual(JSON.parse(rejected.body), { error: '探测炸了' });

      const thrown = a10Res();
      a10Handler(() => { throw new Error('同步炸了'); })(a10Req(), thrown);
      assert.ok(await until(() => thrown.ended, 3000), '同步抛时没有应答');
      assert.equal(thrown.statusCode, 500);
      assert.deepEqual(JSON.parse(thrown.body), { error: '同步炸了' });

      // 失败路径必须**应答**，不能把拒绝晾在事件循环上（那会带走整个宿主进程）。
      await sleep(30);
      assert.equal(unhandled.length, unhandledBefore, '出现了没人接的 Promise 拒绝：' + unhandled.join(' | '));
    });
  } finally {
    process.off('unhandledRejection', onUnhandled);
    __detectTestSeam.reset();
    Date.now = realNow;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；Date.now 无并发读写
    if (prevA10Data === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevA10Data;
    if (prevA10Local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevA10Local;
    if (prevA10Depot === undefined) delete process.env.DSH_DEPOTDL_PATH; else process.env.DSH_DEPOTDL_PATH = prevA10Depot;
  }

  await checkAsync('安装跳过：托管二进制必须通过版本探针；坏/截断副本不被 skipped，自动重走下载', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'we-depotdl-managed-'));
    const prevData = process.env.DSH_WE_DATA_DIR;
    const prevLocal = process.env.LOCALAPPDATA;
    const prevDepot = process.env.DSH_DEPOTDL_PATH;
    process.env.DSH_WE_DATA_DIR = dir;
    process.env.LOCALAPPDATA = join(dir, 'local-empty');
    delete process.env.DSH_DEPOTDL_PATH;
    __detectTestSeam.reset();
    try {
      assert.ok(platformAsset(process.platform, process.arch), '当前平台无受测 asset');
      const bin = managedBinPath(process.platform);
      mkdirSync(join(dir, 'depotdownloader'), { recursive: true });
      writeFileSync(bin, 'not-a-real-executable-but-nonempty');
      const probes = [];
      __detectTestSeam.setRunCmdAsync(async (cmd, args) => {
        probes.push({ cmd, args });
        return { stdout: 'DepotDownloader 3.4.0\n' };
      });
      invalidateDetectCache();
      const good = await installDepotDownloader({ platform: process.platform, arch: process.arch });
      assert.equal(good.skipped, true, '校验通过的托管副本应仍可跳过');
      assert.equal(good.path, bin);
      assert.ok(probes.some((p) => p.cmd === bin && p.args.includes('--version')), '跳过前没有对托管副本跑版本探针');

      // 同一个 managed 文件已是坏副本：probeVersionAsync 两个 flag 都失败 ⇒ 必须继续下载（不返回 skipped）。
      writeFileSync(bin, 'broken');
      probes.length = 0;
      __detectTestSeam.setRunCmdAsync(async (cmd, args) => {
        probes.push({ cmd, args });
        if (cmd === bin) throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
        return { stdout: '' };
      });
      let fetchCalls = 0;
      let err = null;
      try {
        await installDepotDownloader({
          platform: process.platform, arch: process.arch, mode: 'direct',
          fetchImpl: async () => { fetchCalls += 1; throw new Error('offline test'); },
        });
      } catch (e) { err = e; }
      assert.ok(err, '坏托管二进制被当成已安装跳过（应进入下载并在此失败）');
      assert.ok(/下载 DepotDownloader 失败/.test(err.message), '未进入重下路径：' + err.message);
      assert.equal(fetchCalls, 1, '校验失败后没有发起重新下载，fetch 调用数=' + fetchCalls);
      assert.ok(probes.length >= 1 && probes.some((p) => p.cmd === bin), '没有对坏托管副本执行校验');
    } finally {
      __detectTestSeam.reset();
      invalidateDetectCache();
      if (prevData === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevData;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
      if (prevLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevLocal;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
      if (prevDepot === undefined) delete process.env.DSH_DEPOTDL_PATH; else process.env.DSH_DEPOTDL_PATH = prevDepot;   // eslint-disable-line require-atomic-updates -- 串行排队的判据；env 无并发读写
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // ── 任务 1：DSH_WE_PASSWORD_POLICY 的**读取**语义（行为判据）─────────────────
  // 为什么必须是行为判据：这一轮改的是「策略管不管读」—— 把 readCredentials 里的策略判断
  // 删掉、把 `never` 的清除摘掉、把日志摘掉，源码里的字面量（DSH_WE_PASSWORD_POLICY /
  // _sessionPassword / passwordEnc / passwordSaved）全都还在。所以下面只认外部可见的事实：
  // 读出来的 password 是什么、有没有真的去解密、盘上的文件变成了什么样、有没有留痕。
  //
  // ⚠️ 为什么必须注入假加密后端：沙箱里 spawn 全是 EPERM（PowerShell / security /
  //    secret-tool 一个都起不来），真后端下 unprotectSecret 一律返回 ''，`auto` 与
  //    `memory-only` 从外面**看不出区别** —— 那种判据是恒真的，咬不住任何变异。
  let t1Seq = 0;
  /**
   * 按策略加载一份**全新**的 download-manager 实例（策略在模块求值期读环境变量，
   * 同一份实例换 env 没用；query 串让 Node 走另一个模块实例，天然隔离）。
   */
  const loadDmForPolicy = async (policy) => {
    const prev = process.env.DSH_WE_PASSWORD_POLICY;
    process.env.DSH_WE_PASSWORD_POLICY = policy;
    t1Seq += 1;
    try { return await import('../lib/download-manager.js?policy=' + policy + '&seq=' + t1Seq); }
    finally { if (prev === undefined) delete process.env.DSH_WE_PASSWORD_POLICY; else process.env.DSH_WE_PASSWORD_POLICY = prev; }   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
  };
  /** 可观测的假加密后端：把「有没有读盘 / 有没有清系统密钥库」变成可数的事实。 */
  const t1Backend = () => {
    const calls = { protect: 0, unprotect: 0, forget: 0, unprotects: [], forgets: [] };
    return {
      calls,
      impl: {
        protect: (plain, username) => { calls.protect += 1; return plain ? { enc: 'fake', data: 'ENC:' + plain, account: username } : null; },
        unprotect: (rec) => { calls.unprotect += 1; calls.unprotects.push(rec); return rec && typeof rec.data === 'string' ? rec.data.replace(/^ENC:/, '') : ''; },
        forget: (rec) => { calls.forget += 1; calls.forgets.push(rec); },
      },
    };
  };
  const t1Env = () => {
    const dir = mkdtempSync(join(tmpdir(), 'we-ws-t1-'));
    process.env.DSH_WE_DATA_DIR = dir;
    process.env.LOCALAPPDATA = join(dir, 'local-empty');
    return dir;
  };
  /** 直接把凭据文件写成我们要的形状（不经 writeCredentials，才能摆出「盘上已有旧密码」）。 */
  const t1WriteRaw = (m, obj) => writeFileSync(m.credentialsPath(), JSON.stringify(obj), 'utf8');
  const t1ReadRaw = (m) => JSON.parse(readFileSync(m.credentialsPath(), 'utf8'));

  const prevT1Data = process.env.DSH_WE_DATA_DIR;
  const prevT1Local = process.env.LOCALAPPDATA;
  const prevT1Policy = process.env.DSH_WE_PASSWORD_POLICY;
  try {
    await checkAsync('策略 auto：盘上密文 / 明文照常可用（真的发起了解密），passwordSaved 如实', async () => {
      const m = await loadDmForPolicy('auto');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      // ① 密文形态
      t1WriteRaw(m, { username: 'alice', passwordEnc: { enc: 'fake', data: 'ENC:cipher-pw' }, token: false, verifiedAt: 0, lastAuthError: '' });
      let c = m.readCredentials();
      assert.equal(c.password, 'cipher-pw', 'auto 下盘上密文没有被解出来用');
      assert.equal(be.calls.unprotect, 1, 'auto 下没有发起解密');
      assert.equal(c.passwordSaved, true, 'auto 下盘上有密码，passwordSaved 必须是 true');
      assert.equal((await m.credentialsStatus()).passwordSaved, true);
      assert.equal((await m.credentialsStatus()).password, undefined, '状态接口回传了密码');
      // ② 明文形态（旧格式）
      t1WriteRaw(m, { username: 'alice', password: 'plain-pw', token: false, verifiedAt: 0, lastAuthError: '' });
      c = m.readCredentials();
      assert.equal(c.password, 'plain-pw', 'auto 下盘上明文没有被用上');
      assert.equal(be.calls.protect, 1, '明文没有走「读到后原地加密重写」的迁移');
      const raw = t1ReadRaw(m);
      assert.ok(raw.passwordEnc, '迁移后盘上应当是密文');
      assert.ok(!raw.password, '迁移后盘上还留着明文');
      assert.equal(c.passwordSaved, true, '迁移后盘上仍有密码，passwordSaved 必须是 true');
    });

    await checkAsync('策略 memory-only：盘上密文 / 明文一律不用（连解密都不发起），会话内存里的密码照常用', async () => {
      const m = await loadDmForPolicy('memory-only');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      // ① 盘上密文
      t1WriteRaw(m, { username: 'alice', passwordEnc: { enc: 'fake', data: 'ENC:cipher-pw' }, token: false, verifiedAt: 0, lastAuthError: '' });
      let c = m.readCredentials();
      assert.equal(c.password, '', 'memory-only 仍把盘上密文解出来用了');
      assert.equal(be.calls.unprotect, 0, 'memory-only 仍去解密盘上密文');
      assert.equal(c.passwordSaved, true, 'memory-only 不该动盘上密码，passwordSaved 必须如实为 true');
      assert.ok(t1ReadRaw(m).passwordEnc, 'memory-only 把盘上密文删了（清除是 never 的职责）');
      // ② 盘上明文
      t1WriteRaw(m, { username: 'alice', password: 'plain-pw', token: false, verifiedAt: 0, lastAuthError: '' });
      c = m.readCredentials();
      assert.equal(c.password, '', 'memory-only 仍用了盘上明文');
      assert.equal(be.calls.unprotect, 0);
      // ③ 正对照：会话内存里的密码照常用 —— 否则上面两条只是「永远为空」的恒真判据。
      m.writeCredentials('alice', 'mem-pw', () => {});
      c = m.readCredentials();
      assert.equal(c.password, 'mem-pw', 'memory-only 没用上会话内存里的密码');
      assert.equal(be.calls.unprotect, 0, 'memory-only 去解密了（此刻盘上不该有密文）');
      const raw = t1ReadRaw(m);
      assert.ok(!raw.password && !raw.passwordEnc, 'memory-only 把密码写盘了');
      assert.equal(c.passwordSaved, false);
      assert.equal((await m.credentialsStatus()).passwordPolicy, 'memory-only');
    });

    await checkAsync('策略 never：不用盘上密码 + 主动清除盘上密文（含系统密钥库条目）+ 留痕 + passwordSaved 诚实 + 幂等', async () => {
      const m = await loadDmForPolicy('never');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      const logs = [];
      // 日志出口按**生产接线**注入（createDownloadManager({ log })），不走判据专用 setter。
      m.createDownloadManager({ detectBin: () => null, log: (msg, lv) => logs.push(String(lv) + '|' + String(msg)) }).dispose();
      // ① 密文形态
      t1WriteRaw(m, { username: 'alice', passwordEnc: { enc: 'fake', data: 'ENC:cipher-pw', account: 'alice' }, token: true, verifiedAt: 7, lastAuthError: 'x' });
      let c = m.readCredentials();
      assert.equal(c.password, '', 'never 仍把盘上密文解出来用了');
      assert.equal(be.calls.unprotect, 0, 'never 仍去解密盘上密文');
      const raw = t1ReadRaw(m);
      assert.equal(raw.passwordEnc, undefined, 'never 没有清掉盘上密文');
      assert.ok(!raw.password, 'never 没有清掉盘上明文');
      assert.equal(be.calls.forget, 1, 'never 没有同步清掉系统密钥库条目（会留孤儿凭据）');
      assert.equal(be.calls.forgets[0] && be.calls.forgets[0].enc, 'fake');
      assert.ok(logs.some((l) => /never/.test(l) && /清除/.test(l)), '清除盘上密码没有留痕：' + JSON.stringify(logs));
      assert.equal(c.passwordSaved, false, 'passwordSaved 不诚实（盘上已经没有了）');
      // 其余字段一个都不能动
      assert.equal(raw.username, 'alice');
      assert.equal(raw.token, true);
      assert.equal(raw.verifiedAt, 7);
      assert.equal(raw.lastAuthError, 'x');
      // 面板路径（credentialsStatus）看到的必须是同一份事实
      const st = await m.credentialsStatus();
      assert.equal(st.passwordSaved, false);
      assert.equal(st.password, undefined);
      assert.equal(st.passwordPolicy, 'never');
      // 幂等：再读不重复写、不重复记日志、不重复清密钥库
      const logsBefore = logs.length;
      m.readCredentials();
      assert.equal(logs.length, logsBefore, '幂等性被破坏：重复清除 / 重复记日志');
      assert.equal(be.calls.forget, 1, '幂等性被破坏：重复清系统密钥库');
      // ② 明文形态同样要清
      t1WriteRaw(m, { username: 'alice', password: 'plain-pw', token: false, verifiedAt: 0, lastAuthError: '' });
      c = m.readCredentials();
      assert.equal(c.password, '', 'never 仍用了盘上明文');
      const raw2 = t1ReadRaw(m);
      assert.ok(!raw2.password && !raw2.passwordEnc, 'never 没有清掉盘上明文');
      assert.equal(c.passwordSaved, false);
      // ③ never 下新写的密码也不许留在会话内存里
      m.writeCredentials('alice', 'never-pw', () => {});
      assert.equal(m.readCredentials().password, '', 'never 把密码留在了会话内存里');
    });

    await checkAsync('覆盖写凭据时清掉不再引用的系统密钥库条目（token 覆盖密码不留孤儿）', async () => {
      const m = await loadDmForPolicy('auto');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      // ① 先写密码凭据（引用系统密钥库条目）
      m.writeCredentials('alice', 'pass-1', () => {});
      const first = t1ReadRaw(m);
      assert.ok(first.passwordEnc, '密码凭据没有引用密钥库条目');
      assert.equal(be.calls.forget, 0, '首次写不该触发 forget');
      // ② 用「只带 token」的扫码凭据覆盖它 —— 密码被摘掉，旧密钥库条目必须被清，
      //    否则在系统 Keychain / Secret Service 里留孤儿（clearCredentials 也看不到它）。
      m.writeTokenCredentials('alice', () => {});
      const second = t1ReadRaw(m);
      assert.equal(second.username, 'alice');
      assert.equal(second.passwordEnc, undefined, 'token 凭据仍引用旧密钥库条目');
      assert.equal(second.token, true);
      assert.equal(be.calls.forget, 1, '覆盖写没有清掉旧密钥库条目（留孤儿）');
      assert.equal(be.calls.forgets[0] && be.calls.forgets[0].enc, 'fake', '清掉的不是旧条目');
      assert.equal(be.calls.forgets[0] && be.calls.forgets[0].account, 'alice');
      // ③ 同账号密码更新：`security -U` 原地覆盖，不算孤儿，不得多 forget。
      m.writeCredentials('alice', 'pass-2', () => {});
      assert.equal(be.calls.forget, 1, '同账号更新误清了密钥库条目');
      // ④ 幂等：重复读不再清。
      m.readCredentials();
      assert.equal(be.calls.forget, 1, '重复读又清了密钥库');
    });

    await checkAsync('覆盖写凭据落盘失败时不得先删旧密钥库条目', async () => {
      const m = await loadDmForPolicy('auto');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      m.writeCredentials('alice', 'pass-1', () => {});
      assert.ok(t1ReadRaw(m).passwordEnc, '前置：旧密码凭据应引用密钥库条目');
      const tmp = m.credentialsPath() + '.' + process.pid + '.tmp';
      mkdirSync(tmp, { recursive: true }); // 占住原子写临时路径 ⇒ writeFileSync 必失败
      let failed = false;
      try { m.writeTokenCredentials('alice', () => {}); } catch { failed = true; }
      assert.equal(failed, true, '装置自检：占住临时路径后覆盖写必须失败');
      assert.equal(be.calls.forget, 0, '新凭据落盘失败却先删了旧密钥库条目');
      assert.ok(t1ReadRaw(m).passwordEnc, '落盘失败后旧凭据文件应保持原样');
      rmSync(tmp, { recursive: true, force: true });
      m.writeTokenCredentials('alice', () => {});
      assert.equal(be.calls.forget, 1, '落盘成功重试后旧条目才应被清掉');
    });

    await checkAsync('策略 never：清除失败时 passwordSaved 保持诚实（仍报 true）并留下失败日志', async () => {
      const m = await loadDmForPolicy('never');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      const logs = [];
      m.createDownloadManager({ detectBin: () => null, log: (msg, lv) => logs.push(String(lv) + '|' + String(msg)) }).dispose();
      t1WriteRaw(m, { username: 'alice', passwordEnc: { enc: 'fake', data: 'ENC:cipher-pw' }, token: false, verifiedAt: 0, lastAuthError: '' });
      // 把原子写的临时文件路径占成**目录** ⇒ writeFileSync 必失败 ⇒ 清除写不进去。
      mkdirSync(m.credentialsPath() + '.' + process.pid + '.tmp', { recursive: true });
      const c = m.readCredentials();
      assert.equal(c.password, '', 'never 在清除失败时仍用了盘上密码');
      assert.equal(c.passwordSaved, true, '清除失败却报「盘上没有密码」—— passwordSaved 不诚实');
      assert.ok(logs.some((l) => /失败/.test(l)), '清除失败没有留痕：' + JSON.stringify(logs));
      assert.ok(t1ReadRaw(m).passwordEnc, '盘上密文被动了（清除明明失败了）');
    });

    await checkAsync('策略非法值按 auto 处理（不会静默变成「不读盘」）', async () => {
      const m = await loadDmForPolicy('bogus');
      const be = t1Backend();
      m.__credTestSeam.setSecretBackend(be.impl);
      t1Env();
      t1WriteRaw(m, { username: 'alice', passwordEnc: { enc: 'fake', data: 'ENC:cipher-pw' }, token: false, verifiedAt: 0, lastAuthError: '' });
      const c = m.readCredentials();
      assert.equal(c.password, 'cipher-pw', '非法策略值被当成了「不读盘」');
      assert.equal(be.calls.unprotect, 1);
      assert.equal((await m.credentialsStatus()).passwordPolicy, 'auto');
    });
  } finally {
    if (prevT1Data === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevT1Data;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
    if (prevT1Local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevT1Local;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
    if (prevT1Policy === undefined) delete process.env.DSH_WE_PASSWORD_POLICY; else process.env.DSH_WE_PASSWORD_POLICY = prevT1Policy;   // eslint-disable-line require-atomic-updates -- 顺序 await 的判据；env 无并发读写
  }

  // ── 任务 2：安装收尾（删除 + 拷贝）不再阻塞事件循环（行为判据）──────────────
  // 为什么必须是行为判据：把 install / copyRecursive 换回同步、把 `await` 摘掉、把「先安检
  // 后删旧目录」的顺序调换、把取消窗口的守护摘掉 —— 源码里的字面量（fs.promises / rm /
  // copyFile / inspectWorkdirBeforeInstall）全都还在。所以下面只认外部可见的事实：
  // close 回调返回那一刻任务是什么状态、拷贝期间事件循环转了几圈、有没有观察到「拷了一半」、
  // 失败时旧安装还在不在、临时目录清没清。
  const t2Env = () => {
    const dir = mkdtempSync(join(tmpdir(), 'we-ws-t2-'));
    process.env.DSH_WE_DATA_DIR = dir;
    process.env.LOCALAPPDATA = join(dir, 'local-empty');
    writeCredentials('t2-user', 'pw', () => {});
    return dir;
  };
  const t2MkDm = (fx, getUploadDir, extra) => createDownloadManager({
    detectBin: () => 'C:\\fake\\DepotDownloader.exe',
    spawnImpl: fx.spawnImpl,
    log: () => {},
    getUploadDir: getUploadDir || (() => join(process.env.DSH_WE_DATA_DIR, 'uploads')),
    ...(extra || {}),
  });
  const t2Workdir = (id) => join(process.env.DSH_WE_DATA_DIR, 'workshop-work', 'task-' + id);
  /** 铺一个能过安检的 WE 工程（`files` 个小文件）+ 两个必须被跳过的 DD 元数据条目。 */
  const t2Fill = (workdir, files) => {
    writeFileSync(join(workdir, 'project.json'), JSON.stringify({ type: 'scene', title: 't2' }), 'utf8');
    mkdirSync(join(workdir, 'assets'), { recursive: true });
    for (let i = 0; i < files; i++) {
      writeFileSync(join(workdir, 'assets', 'f' + String(i).padStart(4, '0') + '.bin'), 'x'.repeat(48));
    }
    mkdirSync(join(workdir, '.DepotDownloader'), { recursive: true });
    writeFileSync(join(workdir, '.DepotDownloader', 'state'), 'x');
    writeFileSync(join(workdir, 'DepotDownloader.log'), 'log');
  };
  const T2_FILES = 400;

  /**
   * 判据窗口内接住未处理的拒绝：安装收尾被改成「不 await」时，那条 Promise 会变成
   * unhandledRejection，而 Node 的默认行为是**整个宿主进程**崩掉（本仓有过 uncaughtException
   * 带走 DSH NEXT 的实锤）。挂上监听把「崩进程」降级成「记一笔、判据判红」，最后在 finally 里摘掉。
   */
  const t2Unhandled = [];
  const onT2Unhandled = (e) => { t2Unhandled.push(String((e && e.message) || e)); };
  process.on('unhandledRejection', onT2Unhandled);

  const prevT2Data = process.env.DSH_WE_DATA_DIR;
  const prevT2Local = process.env.LOCALAPPDATA;
  try {
    await checkAsync('安装收尾是异步的且原子切换：事件循环照常转、目标目录绝不暴露半截状态、跨卷拷贝仍异步让出', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const id = dm.enqueue('9001', 'T9001');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const workdir = t2Workdir(id);
      t2Fill(workdir, T2_FILES);
      const destAssets = join(process.env.DSH_WE_DATA_DIR, 'uploads', '9001', 'assets');
      const probe = { ticks: 0, installing: 0, partial: 0 };
      const iv = setInterval(() => {
        probe.ticks += 1;
        const t = dm.list().find((x) => x.id === id);
        if (t && t.status === 'installing') probe.installing += 1;
        let n;
        try { n = readdirSync(destAssets).length; } catch { n = -1; }
        if (n > 0 && n < T2_FILES) probe.partial += 1;
      }, 1);
      // 用运行时 spy 钉住「收尾清理走异步 fsp.rm(workdir)」：比源码正则耐重构，
      // 也不依赖 1ms 采样窗口在 tmpfs 上还能不能看到文件数变化。
      const realRm = fsp.rm;
      const setRm = (fn) => { fsp.rm = fn; };
      let workdirRmCalls = 0;
      setRm(async function (p, opts) {
        if (String(p) === workdir && opts && opts.recursive) workdirRmCalls += 1;
        return realRm.call(this, p, opts);
      });
      try {
        fx.finish(fx.spawned[0], 0);
        // 同步版：close 回调一口气跑完安装，此刻任务已经是 done。
        // ⚠️ 这条必须**当场**断言：后面一旦 await，「不 await install」的变异会先把进程带崩。
        const rightAfter = dm.list().find((x) => x.id === id).status;
        assert.equal(rightAfter, 'installing', 'close 回调没有让出事件循环（安装是同步一口气跑完的）');
        assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'done', 30000), '任务没有走到 done');
        assert.ok(await until(() => !existsSync(workdir), 30000), '临时工作目录没有清掉');
      } finally {
        setRm(realRm);
        clearInterval(iv);
      }

      assert.ok(probe.ticks > 0, '安装期间事件循环一次都没转（其它任务无法推进）');
      assert.ok(probe.installing > 0, '安装期间从没观察到 installing 窗口');
      assert.equal(probe.partial, 0, '原子 rename 切换期间目标目录不应暴露半截文件');
      assert.ok(workdirRmCalls > 0, '收尾清理临时工作目录必须走异步 fsp.rm(workdir)');

      // 跨卷 EXDEV 回退使用的 copyRecursive 仍需异步让出事件循环。
      const cpDst = join(process.env.DSH_WE_DATA_DIR, 'uploads', '9001-cp-check');
      let cpPartial = 0;
      let cpDone = false;
      const cpProbe = () => {
        if (cpDone) return;
        let n;
        try { n = readdirSync(join(cpDst, 'assets')).length; } catch { n = -1; }
        if (n > 0 && n < T2_FILES) cpPartial += 1;
        setImmediate(cpProbe);
      };
      setImmediate(cpProbe);
      await copyRecursive(join(process.env.DSH_WE_DATA_DIR, 'uploads', '9001'), cpDst);
      cpDone = true;
      await new Promise((resolve) => { setImmediate(resolve); });
      assert.ok(cpPartial > 0, 'copyRecursive 退化成了同步拷贝（未观察到异步分片）');
      assert.equal(readdirSync(join(cpDst, 'assets')).length, T2_FILES);

      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.status, 'done');
      assert.equal(t.progress, 100);
      assert.equal(t.errorCode, null);
      assert.ok(t.finishedAt > 0);
      const uploads = join(process.env.DSH_WE_DATA_DIR, 'uploads', '9001');
      assert.ok(existsSync(join(uploads, 'project.json')), 'project.json 没拷进去');
      assert.equal(readdirSync(destAssets).length, T2_FILES, '文件数不对');
      assert.ok(!existsSync(join(uploads, '.DepotDownloader')), 'DD 元数据被拷进了壁纸库');
      assert.ok(!existsSync(join(uploads, 'DepotDownloader.log')), 'DD 日志被拷进了壁纸库');
      teardown(dm, fx);
    });

    await checkAsync('安装失败回退与同步版一致：安检拦截 ⇒ 先安检后删旧目录（上一次完好副本仍在）+ errorCode install', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const old = join(process.env.DSH_WE_DATA_DIR, 'uploads', '9002');
      mkdirSync(old, { recursive: true });
      writeFileSync(join(old, 'project.json'), '{}');
      writeFileSync(join(old, 'keep.txt'), 'keep');
      const id = dm.enqueue('9002', 'T9002');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const workdir = t2Workdir(id);
      writeFileSync(join(workdir, 'project.json'), JSON.stringify({ type: 'scene' }), 'utf8');
      writeFileSync(join(workdir, 'payload.exe'), 'MZ', 'utf8');
      fx.finish(fx.spawned[0], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 30000), '拦截后任务没有失败');
      assert.ok(await until(() => !existsSync(workdir), 30000), '失败后临时目录没有清掉');
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.errorCode, 'install');
      assert.ok(/安全拦截/.test(t.errorMsg), '错误文案不是安检那一条：' + t.errorMsg);
      assert.ok(existsSync(join(old, 'keep.txt')), '旧安装被删了 —— 安检与删除的顺序反了');
      assert.ok(!existsSync(join(old, 'payload.exe')), '被拦截的载荷落进了壁纸库');
      teardown(dm, fx);
    });

    await checkAsync('安装失败回退与同步版一致：目标根建不出来 ⇒ errorCode install + 原始 fs 错误透传 + 清临时目录', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const blocked = join(process.env.DSH_WE_DATA_DIR, 'uploads-as-file');
      writeFileSync(blocked, 'x');
      const dm = t2MkDm(fx, () => blocked);
      const id = dm.enqueue('9003', 'T9003');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const workdir = t2Workdir(id);
      t2Fill(workdir, 4);
      fx.finish(fx.spawned[0], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 30000), '任务没有失败');
      assert.ok(await until(() => !existsSync(workdir), 30000), '失败后临时目录没有清掉');
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.errorCode, 'install');
      assert.ok(/EEXIST|exist|ENOTDIR/i.test(t.errorMsg), '原始 fs 错误没有透传：' + t.errorMsg);
      teardown(dm, fx);
    });

    await checkAsync('下载失败不进安装：非零退出码与崩溃栈都是 download-failed，产物一个都不落、临时目录照清', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const uploads = join(process.env.DSH_WE_DATA_DIR, 'uploads');
      const idA = dm.enqueue('9004', 'A');
      assert.ok(await until(() => fx.spawned.length === 1), '任务 A 没有启动');
      const wdA = t2Workdir(idA);
      t2Fill(wdA, 4);
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === idA).status === 'failed', 30000), '任务 A 没有失败');
      assert.ok(await until(() => !existsSync(wdA), 30000), '任务 A 失败后临时目录没有清掉');
      let t = dm.list().find((x) => x.id === idA);
      assert.equal(t.errorCode, 'download-failed');
      assert.ok(!existsSync(join(uploads, '9004')), '下载失败却把产物装进了壁纸库');

      // 崩溃栈：退出码 0 也不能当成功（否则半截下载会从个位数直接跳 100）。
      const idB = dm.enqueue('9005', 'B');
      assert.ok(await until(() => fx.spawned.length === 2), '任务 B 没有启动');
      const wdB = t2Workdir(idB);
      t2Fill(wdB, 4);
      fx.spawned[1].child.stdout.emit('data', Buffer.from('Unhandled exception: boom\n'));
      fx.finish(fx.spawned[1], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === idB).status === 'failed', 30000), '任务 B 没有失败');
      assert.ok(await until(() => !existsSync(wdB), 30000), '任务 B 失败后临时目录没有清掉');
      t = dm.list().find((x) => x.id === idB);
      assert.equal(t.errorCode, 'download-failed');
      assert.ok(/崩溃/.test(t.errorMsg), '崩溃栈没有给出崩溃文案：' + t.errorMsg);
      assert.ok(!existsSync(join(uploads, '9005')), '崩溃的下载却把产物装进了壁纸库');
      teardown(dm, fx);
    });

    await checkAsync('异步化新增的窗口：安装期间 cancel ⇒ 保持 cancelled（不会被安装结果改写成 done）', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const id = dm.enqueue('9006', 'T9006');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const workdir = t2Workdir(id);
      t2Fill(workdir, T2_FILES);
      fx.finish(fx.spawned[0], 0);
      assert.equal(dm.list().find((x) => x.id === id).status, 'installing', '判据空转：close 之后没有 installing 窗口');
      assert.equal(dm.cancel(id), true);
      assert.ok(await until(() => !existsSync(workdir), 30000), '收尾没有结束');
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.status, 'failed', '取消被安装结果改写成了 ' + t.status);
      assert.equal(t.errorCode, 'cancelled');
      assert.equal(t.progress, 96, '取消后进度被安装结果改成了 ' + t.progress);
      teardown(dm, fx);
    });

    await checkAsync('run 代次：安装期间 cancel 后 retry，旧 run 的收尾不删新 run 的工作目录、不杀新子进程', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const id = dm.enqueue('9007', 'T9007');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const wd1 = t2Workdir(id);
      t2Fill(wd1, T2_FILES);
      fx.finish(fx.spawned[0], 0);
      assert.equal(dm.list().find((x) => x.id === id).status, 'installing', '判据空转：close 之后没有 installing 窗口');
      // 安装跨 await：此时 cancel 让任务可 retry；旧 run 的安装 I/O 还在跑。
      assert.equal(dm.cancel(id), true);
      assert.equal(dm.retry(id), true, '取消后重试失败');
      assert.ok(await until(() => fx.spawned.length === 2, 30000), '重试后的新 run 没有启动');
      const wd2 = fx.spawned[1].args[fx.spawned[1].args.indexOf('-dir') + 1];
      assert.notEqual(wd2, wd1, '重试复用了旧 run 的工作目录 —— 旧 run 收尾会把它删掉');
      // 等**旧 run** 收尾（它自己那一代目录被清掉）；之后才是「它有没有碰新 run」的检验点。
      assert.ok(await until(() => !existsSync(wd1), 30000), '旧 run 的收尾没有结束');
      assert.ok(existsSync(wd2), '旧 run 的收尾删掉了新 run 正在下载的工作目录');
      assert.deepEqual(fx.spawned[1].child.kills, [], '旧 run 的收尾杀了新 run 的子进程');
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.status, 'authenticating', '旧 run 的收尾改写了新 run 的状态：' + t.status);
      assert.equal(t.errorCode, null, '旧 run 的收尾给新 run 留下了 cancelled 快照');
      // 让新 run 以失败结束，别把子进程 / 定时器留给后面的判据。
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 30000), '新 run 没有结束');
      teardown(dm, fx);
    });

    await checkAsync('run 代次：旧 run 的子进程 close 迟到 ⇒ 不杀新 run 的子进程、不覆盖新 run 状态', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const id = dm.enqueue('9008', 'T9008');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      // 下载中 cancel（旧子进程被 SIGTERM），马上 retry 起新 run / 新子进程。
      assert.equal(dm.cancel(id), true);
      assert.equal(dm.retry(id), true, '取消后重试失败');
      assert.ok(await until(() => fx.spawned.length === 2, 30000), '重试后的新 run 没有启动');
      // 旧子进程的 close 现在才到 —— 真实 DD 被 SIGTERM 后异步退出，完全可能晚于新 run spawn。
      fx.finish(fx.spawned[0], 1);
      await sleep(120);
      assert.deepEqual(fx.spawned[1].child.kills, [], '旧 run 的收尾杀了新 run 的子进程');
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.status, 'authenticating', '旧 run 的迟到 close 覆盖了新 run 的状态：' + t.status);
      assert.equal(t.errorCode, null, '旧 run 的迟到 close 给新 run 写入了失败码：' + t.errorCode);
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 30000), '新 run 没有结束');
      teardown(dm, fx);
    });

    await checkAsync('P0 防泄漏：cancel 后子进程不发 close，closeGraceMs 到期仍归还并发槽启动下一任务', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = createDownloadManager({
        detectBin: () => 'C:\\fake\\DepotDownloader.exe',
        spawnImpl: fx.spawnImpl,
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        maxConcurrent: 1,
        closeGraceMs: 80,
      });
      const id1 = dm.enqueue('9101', 'T9101');
      const id2 = dm.enqueue('9102', 'T9102');
      assert.ok(await until(() => fx.spawned.length === 1), '任务 1 没有启动');
      assert.equal(dm.cancel(id1), true);
      // 故意不调 fx.finish(fx.spawned[0])，模拟 Windows 句柄残留永不发 close。
      assert.ok(await until(() => fx.spawned.length === 2, 5000), '宽限期后未归还槽位，任务 2 永久卡在排队中');
      assert.equal(dm.list().find((x) => x.id === id2).status, 'authenticating');
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === id2).status === 'failed', 5000));
      teardown(dm, fx);
    });

    await checkAsync('P0 总超时：持续输出不断重置空闲计时时，totalTimeoutMs 仍中止任务并释放槽位', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = createDownloadManager({
        detectBin: () => 'C:\\fake\\DepotDownloader.exe',
        spawnImpl: fx.spawnImpl,
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        maxConcurrent: 1,
        idleTimeoutMs: 5000,
        totalTimeoutMs: 120,
        closeGraceMs: 60,
      });
      const id = dm.enqueue('9103', 'T9103');
      assert.ok(await until(() => fx.spawned.length === 1), '任务没有启动');
      const spam = setInterval(() => {
        try { fx.spawned[0].child.stdout.emit('data', Buffer.from('Connection to Steam failed. Trying again (#1)...\n')); } catch {}
      }, 25);
      try {
        assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 5000), '持续输出时总超时未生效');
      } finally {
        clearInterval(spam);
      }
      const t = dm.list().find((x) => x.id === id);
      assert.equal(t.errorCode, 'total-timeout');
      teardown(dm, fx);
    });

    await checkAsync('P0 行缓冲与瞬态重试：跨 chunk 进度与 A task was canceled. 完整识别并自动重试成功', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = createDownloadManager({
        detectBin: () => 'C:\\fake\\DepotDownloader.exe',
        spawnImpl: fx.spawnImpl,
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        maxAutoRetries: 1,
        retryDelayMs: 10,
      });
      const id = dm.enqueue('9104', 'T9104');
      assert.ok(await until(() => fx.spawned.length === 1), '首次尝试未启动');
      // 故意跨 chunk 切开进度行与瞬态错误行。
      fx.spawned[0].child.stdout.emit('data', Buffer.from(' 50.00'));
      fx.spawned[0].child.stdout.emit('data', Buffer.from('% C:\\tmp\\scene.pkg\nA task was '));
      fx.spawned[0].child.stdout.emit('data', Buffer.from('canceled.\n'));
      await until(() => dm.list().find((x) => x.id === id).progress >= 50, 5000);
      assert.ok(dm.list().find((x) => x.id === id).progress >= 50, '跨 chunk 进度行未被行缓冲识别');
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => fx.spawned.length === 2, 5000), 'A task was canceled. 未触发自动重试');
      const wd2 = fx.spawned[1].args[fx.spawned[1].args.indexOf('-dir') + 1];
      t2Fill(wd2, 3);
      fx.finish(fx.spawned[1], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'done', 10000), '重试成功后任务未完成');
      teardown(dm, fx);
    });

    await checkAsync('P0 错误分型：限流不自动重试，A task was canceled. 重试耗尽给出可读提示', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = createDownloadManager({
        detectBin: () => 'C:\\fake\\DepotDownloader.exe',
        spawnImpl: fx.spawnImpl,
        log: () => {},
        getUploadDir: () => join(process.env.DSH_WE_DATA_DIR, 'uploads'),
        maxAutoRetries: 1,
        retryDelayMs: 10,
      });
      const idRate = dm.enqueue('9105', 'Rate');
      assert.ok(await until(() => fx.spawned.length === 1));
      fx.spawned[0].child.stdout.emit('data', Buffer.from('RateLimitExceeded\n'));
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === idRate).status === 'failed', 5000));
      await sleep(60);
      assert.equal(fx.spawned.length, 1, '限流错误不应自动重试');
      assert.ok(/限流/.test(dm.list().find((x) => x.id === idRate).errorMsg));

      const idCancel = dm.enqueue('9106', 'Canceled');
      assert.ok(await until(() => fx.spawned.length === 2));
      fx.spawned[1].child.stdout.emit('data', Buffer.from('A task was canceled.\n'));
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => fx.spawned.length === 3, 5000));
      fx.spawned[2].child.stdout.emit('data', Buffer.from('A task was canceled.\n'));
      fx.finish(fx.spawned[2], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === idCancel).status === 'failed', 5000));
      assert.ok(/取消|超时/.test(dm.list().find((x) => x.id === idCancel).errorMsg));
      teardown(dm, fx);
    });

    await checkAsync('P0 去重与原子安装：同 itemId 活跃去重、旧目录替换后无点前缀残留且旧失败不可并发重试', async () => {
      t2Env();
      const uploads = join(process.env.DSH_WE_DATA_DIR, 'uploads');
      const existingDir = join(uploads, '9107');
      mkdirSync(existingDir, { recursive: true });
      writeFileSync(join(existingDir, 'project.json'), JSON.stringify({ type: 'scene', title: 'old' }), 'utf8');
      writeFileSync(join(existingDir, 'old.txt'), 'keep', 'utf8');

      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const idA = dm.enqueue('9107', 'First');
      const idDup = dm.enqueue('9107', 'Dup');
      assert.equal(idDup, idA, '同 itemId 活跃任务必须去重返回原 id');
      assert.ok(await until(() => fx.spawned.length === 1));
      assert.equal(dm.cancel(idA), true);
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === idA).status === 'failed', 5000));

      const idB = dm.enqueue('9107', 'Second');
      assert.notEqual(idB, idA);
      assert.equal(dm.retry(idA), false, '已有新活跃任务时不得重试旧失败任务');
      assert.ok(await until(() => fx.spawned.length === 2, 5000));
      const wd = fx.spawned[1].args[fx.spawned[1].args.indexOf('-dir') + 1];
      writeFileSync(join(wd, 'project.json'), JSON.stringify({ type: 'scene', title: 'new' }), 'utf8');
      writeFileSync(join(wd, 'new.txt'), 'fresh', 'utf8');
      fx.finish(fx.spawned[1], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === idB).status === 'done', 10000));
      const installedPj = JSON.parse(readFileSync(join(existingDir, 'project.json'), 'utf8'));
      assert.equal(installedPj.title, 'new');
      assert.ok(!existsSync(join(existingDir, 'old.txt')), '旧文件未随原子目录替换清除');
      assert.deepEqual(readdirSync(uploads).filter((n) => n.startsWith('.we-')), [], '原子暂存/备份目录未清理');
      teardown(dm, fx);
    });

    await checkAsync('P0 回归：Guard 提示残留在缓冲区时，瞬态失败仍自动重试且不被误报为 Guard 未完成', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx, undefined, {
        maxAutoRetries: 1, retryDelayMs: 10, idleTimeoutMs: 5000, totalTimeoutMs: 10000, closeGraceMs: 30,
      });
      const prompt = 'STEAM GUARD! Please enter your 2-factor auth code from your authenticator app: ';
      const id = dm.enqueue('9110', 'Guard history');
      assert.ok(await until(() => fx.spawned.length === 1, 5000), '首次尝试未启动');
      const c1 = fx.spawned[0].child;
      c1.stderr.emit('data', Buffer.from(prompt));
      assert.ok(await until(() => {
        const t = dm.list().find((x) => x.id === id);
        return Boolean(t && t.guard && t.guard.kind === 'code');
      }, 5000), '首次 Guard 提示未出现');
      assert.equal(dm.submitGuard(id, '123456'), true, '首次 Guard 提交失败');
      c1.stdout.emit('data', Buffer.from('Got 50 licenses for account!\n'));
      c1.stdout.emit('data', Buffer.from('A task was canceled.\n'));
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => fx.spawned.length === 2, 5000),
        'Guard 提示残留导致瞬态失败没有自动重试');

      const c2 = fx.spawned[1].child;
      c2.stderr.emit('data', Buffer.from(prompt));
      assert.ok(await until(() => {
        const t = dm.list().find((x) => x.id === id);
        return Boolean(t && t.guard && t.status === 'authenticating');
      }, 5000), '第二次 Guard 提示未出现');
      assert.equal(dm.submitGuard(id, '654321'), true, '第二次 Guard 提交失败');
      c2.stdout.emit('data', Buffer.from('Got 50 licenses for account!\n'));
      c2.stdout.emit('data', Buffer.from('A task was canceled.\n'));
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 5000), '重试耗尽后未失败');
      const t = dm.list().find((x) => x.id === id);
      assert.ok(/取消|超时/.test(t.errorMsg), '瞬态错误被误报：' + t.errorMsg);
      assert.ok(!/Guard/i.test(t.errorMsg), '登录成功后仍误报 Guard：' + t.errorMsg);
      teardown(dm, fx);
    });

    await checkAsync('P0 回归：手动 retry 重置 Guard 等待起点，第二次提示不再被旧 _guardSince 提前判超时', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx, undefined, {
        idleTimeoutMs: 20, guardWaitMs: 180, totalTimeoutMs: 10000, closeGraceMs: 30, maxAutoRetries: 0,
      });
      const prompt = 'STEAM GUARD! Please enter your 2-factor auth code from your authenticator app: ';
      const id = dm.enqueue('9111', 'Guard retry');
      assert.ok(await until(() => fx.spawned.length === 1, 5000), '首次尝试未启动');
      fx.spawned[0].child.stderr.emit('data', Buffer.from(prompt));
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 5000), '首次 Guard 等待未超时');
      assert.equal(dm.list().find((x) => x.id === id).errorCode, 'guard-timeout');
      assert.equal(dm.retry(id), true, '重试失败');
      assert.ok(await until(() => fx.spawned.length === 2, 5000), '重试未启动');
      fx.spawned[1].child.stderr.emit('data', Buffer.from(prompt));
      assert.ok(await until(() => {
        const t = dm.list().find((x) => x.id === id);
        return Boolean(t && t.guard);
      }, 5000), '第二次 Guard 提示未出现');
      // > 3 个 idleTimeoutMs(20)，但远小于 guardWaitMs(180)：旧实现会在第一个 idle tick 就判超时。
      await sleep(80);
      const mid = dm.list().find((x) => x.id === id);
      assert.notEqual(mid.status, 'failed', '重试后 Guard 窗口仍被旧时间戳缩短');
      assert.ok(mid.guard, 'Guard 提示应仍在等待输入');
      assert.equal(dm.submitGuard(id, '654321'), true, '重试后的 Guard 无法提交');
      fx.finish(fx.spawned[1], 1);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'failed', 5000));
      teardown(dm, fx);
    });

    await checkAsync('P0 回归：总超时预算跨自动重试共享，不会在第二次尝试重新计满', async () => {
      t2Env();
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx, undefined, {
        idleTimeoutMs: 5000, totalTimeoutMs: 600, closeGraceMs: 20, maxAutoRetries: 1, retryDelayMs: 10,
      });
      const id = dm.enqueue('9112', 'Total budget');
      assert.ok(await until(() => fx.spawned.length === 1, 5000), '首次尝试未启动');
      const tSpawn1 = Date.now();
      await sleep(480);
      fx.spawned[0].child.stdout.emit('data', Buffer.from('A task was canceled.\n'));
      fx.finish(fx.spawned[0], 1);
      assert.ok(await until(() => fx.spawned.length === 2, 5000), '瞬态失败未触发重试');
      const spam = setInterval(() => {
        try { fx.spawned[1].child.stdout.emit('data', Buffer.from('Connecting to Steam3...\n')); } catch { /* ignore */ }
      }, 20);
      let failedNow;
      try {
        failedNow = await until(() => dm.list().find((x) => x.id === id).status === 'failed', 5000);
      } finally {
        clearInterval(spam);
      }
      assert.ok(failedNow, '总超时未生效');
      const t = dm.list().find((x) => x.id === id);
      const elapsed = Date.now() - tSpawn1;
      assert.equal(t.errorCode, 'total-timeout', '总耗时超限的错误码不对：' + t.errorCode + ' ' + t.errorMsg);
      assert.ok(elapsed < 850, `总超时按重试重新计时了：${elapsed}ms（预算 600ms，旧实现约 1090ms）`);
      teardown(dm, fx);
    });

    await checkAsync('P0 回归：同 itemId 的崩溃残留会清理/恢复，备份清理失败会留日志且不误报成功状态', async () => {
      t2Env();
      const uploads = join(process.env.DSH_WE_DATA_DIR, 'uploads');
      const dest = join(uploads, '9200');
      mkdirSync(dest, { recursive: true });
      writeFileSync(join(dest, 'project.json'), JSON.stringify({ type: 'scene', title: 'old' }), 'utf8');
      writeFileSync(join(dest, 'old.txt'), 'old', 'utf8');
      const staleStage = join(uploads, '.we-stage-9200-9-1');
      const staleBackup = join(uploads, '.we-backup-9200-9-1');
      mkdirSync(staleStage, { recursive: true });
      writeFileSync(join(staleStage, 'half.txt'), 'half', 'utf8');
      mkdirSync(staleBackup, { recursive: true });
      writeFileSync(join(staleBackup, 'project.json'), JSON.stringify({ type: 'scene', title: 'old-backup' }), 'utf8');

      // 1) dest 存在：同 itemId 的旧 stage/backup 都应在安装前清掉，正常替换成新版本。
      const fx = mkFakeSpawn();
      const dm = t2MkDm(fx);
      const id = dm.enqueue('9200', 'Residue');
      assert.ok(await until(() => fx.spawned.length === 1, 5000));
      const wd = fx.spawned[0].args[fx.spawned[0].args.indexOf('-dir') + 1];
      writeFileSync(join(wd, 'project.json'), JSON.stringify({ type: 'scene', title: 'new' }), 'utf8');
      writeFileSync(join(wd, 'new.txt'), 'new', 'utf8');
      fx.finish(fx.spawned[0], 0);
      assert.ok(await until(() => dm.list().find((x) => x.id === id).status === 'done', 10000), '残留清理后安装未完成');
      assert.equal(JSON.parse(readFileSync(join(dest, 'project.json'), 'utf8')).title, 'new');
      assert.ok(!existsSync(staleStage) && !existsSync(staleBackup), '同 itemId 的旧 stage/backup 残留未清理');
      assert.deepEqual(readdirSync(uploads).filter((n) => n.startsWith('.we-')).filter((n) => n.includes('-9200-')), []);
      teardown(dm, fx);

      // 2) dest 缺失 + 只有旧 backup：安检失败也要先把旧备份恢复回 dest，不能把唯一旧副本丢掉。
      const backup2 = join(uploads, '.we-backup-9201-8-1');
      mkdirSync(backup2, { recursive: true });
      writeFileSync(join(backup2, 'project.json'), JSON.stringify({ type: 'scene', title: 'old-9201' }), 'utf8');
      writeFileSync(join(backup2, 'keep.txt'), 'keep', 'utf8');
      const fx2 = mkFakeSpawn();
      const dm2 = t2MkDm(fx2);
      const id2 = dm2.enqueue('9201', 'Restore');
      assert.ok(await until(() => fx2.spawned.length === 1, 5000));
      const wd2 = fx2.spawned[0].args[fx2.spawned[0].args.indexOf('-dir') + 1];
      writeFileSync(join(wd2, 'project.json'), JSON.stringify({ type: 'scene' }), 'utf8');
      writeFileSync(join(wd2, 'payload.exe'), 'MZ', 'utf8');
      fx2.finish(fx2.spawned[0], 0);
      assert.ok(await until(() => dm2.list().find((x) => x.id === id2).status === 'failed', 10000), '安检失败任务未结束');
      const dest2 = join(uploads, '9201');
      assert.ok(existsSync(join(dest2, 'keep.txt')), '旧备份没有恢复回 dest');
      assert.equal(JSON.parse(readFileSync(join(dest2, 'project.json'), 'utf8')).title, 'old-9201');
      assert.ok(!existsSync(backup2), '恢复后旧 backup 仍占着隐藏目录');
      teardown(dm2, fx2);

      // 3) 备份清理持续失败：不能静默；日志要有记录，且任务仍按真实结果 done。
      const logs = [];
      const dest3 = join(uploads, '9202');
      mkdirSync(dest3, { recursive: true });
      writeFileSync(join(dest3, 'project.json'), JSON.stringify({ type: 'scene', title: 'old-9202' }), 'utf8');
      const realRm = fsp.rm;
      const setRm = (fn) => { fsp.rm = fn; };
      setRm(async function (p, opts) {
        if (String(p).includes(join(uploads, '.we-backup-9202-'))) {
          const e = new Error('resource busy or locked'); e.code = 'EBUSY'; throw e;
        }
        return realRm.call(this, p, opts);
      });
      try {
        const fx3 = mkFakeSpawn();
        const dm3 = t2MkDm(fx3, undefined, { log: (m) => logs.push(String(m)), installRetryDelaysMs: [] });
        const id3 = dm3.enqueue('9202', 'Busy backup');
        assert.ok(await until(() => fx3.spawned.length === 1, 5000));
        const wd3 = fx3.spawned[0].args[fx3.spawned[0].args.indexOf('-dir') + 1];
        writeFileSync(join(wd3, 'project.json'), JSON.stringify({ type: 'scene', title: 'new-9202' }), 'utf8');
        fx3.finish(fx3.spawned[0], 0);
        assert.ok(await until(() => dm3.list().find((x) => x.id === id3).status === 'done', 10000), '备份清理失败不应影响任务 done');
        assert.equal(JSON.parse(readFileSync(join(dest3, 'project.json'), 'utf8')).title, 'new-9202');
        assert.ok(logs.some((m) => /backup cleanup failed/.test(m)), '备份清理失败必须留日志：' + logs.join(' | '));
        const leftover = readdirSync(uploads).filter((n) => n.startsWith('.we-backup-9202-'));
        assert.equal(leftover.length, 1, '清理失败的备份应留在原处待下次恢复/清理');
        teardown(dm3, fx3);
      } finally {
        setRm(realRm);
      }
    });

    await checkAsync('P1/P2 宿主下载管理：Windows 系统变量、动态参数覆写、queuePos/meta、阶段诊断与 DD 进度折算/停滞', async () => {
      a9Env();
      const savedEnv = {
        SystemRoot: process.env.SystemRoot,
        WINDIR: process.env.WINDIR,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        DSH_TEST_SECRET: process.env.DSH_TEST_SECRET,
      };
      process.env.SystemRoot = 'C:\\Windows';
      process.env.WINDIR = 'C:\\Windows';
      process.env.TEMP = 'C:\\Temp';
      process.env.TMP = 'C:\\Temp';
      process.env.DSH_TEST_SECRET = 'should-not-leak';

      const fx = mkFakeSpawn();
      const spawnOpts = [];
      const diagEvents = [];
      let dynOpts = { maxConcurrent: 1, maxDownloads: 8, cellId: '148' };
      const dm = mkDm(fx, {
        spawnImpl: (bin, args, opts) => { spawnOpts.push(opts); return fx.spawnImpl(bin, args); },
        getOptions: () => dynOpts,
        onDiag: (ev) => diagEvents.push(ev),
        stallWarnMs: 60,
        speedStaleMs: 120,
      });
      try {
        const id1 = dm.enqueue('990001', 'A');
        const id2 = dm.enqueue('990002', 'B');
        assert.ok(await until(() => fx.spawned.length === 1 && dm.list().find((t) => t.id === id1).status === 'authenticating', 5000));
        await sleep(40);
        assert.equal(fx.spawned.length, 1, '动态 maxConcurrent=1 必须阻止第二个任务启动');
        const snap1 = dm.list();
        assert.equal(snap1.find((t) => t.id === id2).queuePos, 1, '排队任务必须暴露 queuePos');
        assert.deepEqual(dm.meta(), { running: 1, maxConcurrent: 1, queued: 1 });

        // 验证 isolatedEnv() 补齐 Windows 必需系统变量且不泄露无关密钥
        const childEnv = spawnOpts[0].env;
        assert.equal(childEnv.SystemRoot, 'C:\\Windows');
        assert.equal(childEnv.WINDIR, 'C:\\Windows');
        assert.equal(childEnv.TEMP, 'C:\\Temp');
        assert.equal(childEnv.TMP, 'C:\\Temp');
        assert.equal(childEnv.DSH_TEST_SECRET, undefined);

        // 验证 -max-downloads 与 -cellid 透传
        const args1 = fx.spawned[0].args;
        assert.equal(args1[args1.indexOf('-max-downloads') + 1], '8');
        assert.equal(args1[args1.indexOf('-cellid') + 1], '148');

        // 细粒度阶段：connecting → manifest → preallocating
        const c1 = fx.spawned[0].child;
        const wd1 = args1[args1.indexOf('-dir') + 1];
        c1.stdout.emit('data', Buffer.from('Connecting to Steam3... Done!\n'));
        assert.equal(dm.list().find((t) => t.id === id1).stage, 'connecting');
        c1.stdout.emit('data', Buffer.from('Got 10 licenses for account!\nDownloading depot 431960 manifest\n'));
        assert.equal(dm.list().find((t) => t.id === id1).stage, 'manifest');
        c1.stdout.emit('data', Buffer.from('Pre-allocating scene.pkg\n'));
        assert.equal(dm.list().find((t) => t.id === id1).stage, 'preallocating');

        // DD 先 SetLength 预分配、之后原地写入：workdir 体积从一开始就是全量（实测坑）。
        // 预分配本身绝不能变成「已下字节」或「瞬时速率」。
        writeFileSync(join(wd1, 'scene.pkg'), Buffer.alloc(1024 * 1024));
        // DD 自己的 `.DepotDownloader` 元数据目录不计入总大小（否则百分比折算的分母会偏大）。
        mkdirSync(join(wd1, '.DepotDownloader'), { recursive: true });
        writeFileSync(join(wd1, '.DepotDownloader', 'meta.bin'), Buffer.alloc(3 * 1024 * 1024));
        await sleep(80);
        let snapNow = dm.list().find((t) => t.id === id1);
        assert.equal(snapNow.downloadedBytes, 0, '预分配完成但尚无 DD 进度行：已下字节必须为 0（不能拿预分配体积充当）');
        assert.equal(snapNow.speedBytesPerSec, 0, '预分配后没有 DD 进度报告时速率必须为 0');

        // 第一个 DD 进度行只立基线：25% × 1MiB（不含 .DepotDownloader 的 3MiB）= 262144 字节，不产生速率
        c1.stdout.emit('data', Buffer.from(' 25.00% ' + join(wd1, 'scene.pkg') + '\n'));
        assert.ok(await until(() => dm.list().find((t) => t.id === id1).downloadedBytes === 262144, 2000),
          'DD 进度行应按 workdir 文件总大小折算已下字节（且跳过 .DepotDownloader）');
        assert.equal(dm.list().find((t) => t.id === id1).speedBytesPerSec, 0, '首个进度报告只立基线，不应产生虚高瞬时速率');

        // 间隔 ≥ SPEED_MIN_DT_MS 的下一个报告（75%）⇒ Δbytes/Δt 算出正速率
        await sleep(520);
        c1.stdout.emit('data', Buffer.from(' 75.00% ' + join(wd1, 'scene.pkg') + '\n'));
        snapNow = dm.list().find((t) => t.id === id1);
        assert.equal(snapNow.downloadedBytes, 786432, '已下字节应按 DD 累计百分比单调推进');
        assert.ok(snapNow.speedBytesPerSec > 0, '相邻 DD 进度报告之间应算出估算速率');

        // 超过 speedStaleMs 没有新报告 ⇒ 速率归零（不把旧速率一直挂在面板上）
        await sleep(150);
        assert.equal(dm.list().find((t) => t.id === id1).speedBytesPerSec, 0, '长时间没有新进度报告速率应归零');
        // 同一静默窗也超过 stallWarnMs ⇒ stalled；等待 Guard 期间不误报
        assert.equal(dm.list().find((t) => t.id === id1).stalled, true, '无活动超过 stallWarnMs 应标记 stalled');
        c1.stderr.emit('data', Buffer.from('Enter your 2-factor auth code:'));
        assert.equal(dm.list().find((t) => t.id === id1).stalled, false, '等待 Steam Guard 期间不应误报 stalled');

        // depot 收尾行取未压缩精确值
        c1.stdout.emit('data', Buffer.from('Depot 431960 - Downloaded 2048000 bytes (4096000 bytes uncompressed)\n'));
        assert.equal(dm.list().find((t) => t.id === id1).downloadedBytes, 4096000, 'depot 收尾行应取未压缩字节数');
        dynOpts = { maxConcurrent: 2, maxDownloads: 0, cellId: 'abc' };
        fx.finish(fx.spawned[0], 1);
        assert.ok(await until(() => fx.spawned.length === 2, 5000));
        const args2 = fx.spawned[1].args;
        assert.equal(args2.includes('-max-downloads'), false, 'maxDownloads=0 不应传参');
        assert.equal(args2.includes('-cellid'), false, '非法 cellId 不应传参');
        assert.ok(diagEvents.some((e) => e.event === 'state' && e.to === 'authenticating'));
        assert.ok(diagEvents.some((e) => e.event === 'stage' && e.to === 'preallocating'));
        assert.ok(!JSON.stringify(diagEvents).includes('pw-not-real') && !JSON.stringify(diagEvents).includes('"pw"'), '诊断事件不得包含密码');
        fx.finish(fx.spawned[1], 1);
        assert.ok(await until(() => dm.list().find((t) => t.id === id2).status === 'failed', 5000));
      } finally {
        teardown(dm, fx);
        for (const [k, v] of Object.entries(savedEnv)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    });

    await checkAsync('P1 字节折算：workdir 扫描超限时放弃折算（不拿残缺总量造假速率），收尾行仍取精确字节', async () => {
      const fx = mkFakeSpawn();
      const dm = mkDm(fx, {
        maxAutoRetries: 0,
        maxByteScanEntries: 1,
      });
      try {
        const id = dm.enqueue('61001', 'ManyFiles');
        assert.ok(await until(() => fx.spawned.length === 1, 5000));
        const wd = fx.spawned[0].args[fx.spawned[0].args.indexOf('-dir') + 1];
        writeFileSync(join(wd, 'a.bin'), Buffer.alloc(1024));
        writeFileSync(join(wd, 'b.bin'), Buffer.alloc(2048));
        const c = fx.spawned[0].child;
        c.stdout.emit('data', Buffer.from(' 50.00% ' + join(wd, 'a.bin') + '\n'));
        await sleep(50);
        c.stdout.emit('data', Buffer.from(' 75.00% ' + join(wd, 'b.bin') + '\n'));
        await sleep(50);
        assert.equal(dm.list().find((t) => t.id === id).downloadedBytes, 0, '超限截断后不得用残缺体积折算字节');
        assert.equal(dm.list().find((t) => t.id === id).speedBytesPerSec, 0, '超限截断后不得造假速率');
        c.stdout.emit('data', Buffer.from('Depot 431960 - Downloaded 1200 bytes (3072 bytes uncompressed)\n'));
        assert.equal(dm.list().find((t) => t.id === id).downloadedBytes, 3072, '超限截断后收尾精确字节仍应生效');
        fx.finish(fx.spawned[0], 1);
        assert.ok(await until(() => dm.list().find((t) => t.id === id).status === 'failed', 5000));
      } finally {
        teardown(dm, fx);
      }
    });

    await checkAsync('安装收尾不留下没人接的 Promise 拒绝（那会带走整个宿主进程）', async () => {
      assert.deepEqual(t2Unhandled, [], '出现了未处理的拒绝：' + t2Unhandled.join(' | '));
    });
  } finally {
    process.off('unhandledRejection', onT2Unhandled);
    // 清理真实 Keychain 条目（t2Env 里的 writeCredentials 会真的写进 macOS 系统 Keychain）。
    try { clearCredentials(); } catch { /* ignore */ }
    if (prevT2Data === undefined) delete process.env.DSH_WE_DATA_DIR; else process.env.DSH_WE_DATA_DIR = prevT2Data;
    if (prevT2Local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = prevT2Local;
  }

  // 异步判据已串行排队（checkAsync 返回的 promise 链），等链尾落地再算退出码 ——
  // 否则它们的失败会被漏记成「通过」。
  await _asyncChain;
  console.log(failed ? `\nWORKSHOP CHECKS FAILED — ${failed} failed` : '\nALL WORKSHOP CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})();

// ── ④ 浏览器半边源码面（src/picker/workshop-*.js）：静态结构自检 ──────────────
// 这三个文件只在构建期内联进 lib/client.js（无 import/export，无法直接 import），
// 因此这里读源码断言关键结构，既补齐 guard-map 覆盖，也防止渲染器/模型被悄悄掏空。
import { readFileSync as _rf } from 'node:fs';
import { fileURLToPath as _f2p } from 'node:url';
import { dirname as _dn, join as _jn } from 'node:path';
const _root = _jn(_dn(_f2p(import.meta.url)), '..');
const _read = (rel) => _rf(_jn(_root, rel), 'utf8');

check('src/picker/workshop-model.js：纯模型函数齐全、无 import', () => {
  const s = _read('src/picker/workshop-model.js');
  for (const fn of ['workshopParseTags', 'workshopGroupsFromSelection', 'workshopSerializeTags',
    'workshopBuildQuery', 'workshopTypeLabel', 'workshopDedupeMerge', 'workshopSubscribeCount']) {
    assert.ok(s.includes('function ' + fn), 'missing ' + fn);
  }
  assert.ok(!/^\s*import\s/m.test(s), '模型层不得 import');
});
check('workshopSubscribeCount：订阅数纯数字千分位（缺失/非正不渲染）', () => {
  const s = _read('src/picker/workshop-model.js');
  // 用 new Function 取出纯函数实测行为（模型层是浏览器安全纯函数，无 import）。
  const model = new Function('weT', s + '\nreturn { workshopSubscribeCount };')((k) => k);
  const f = model.workshopSubscribeCount;
  assert.equal(f(123), '123');
  assert.equal(f(1234), '1,234');
  assert.equal(f(9999), '9,999');
  assert.equal(f(12345678), '12,345,678');
  assert.equal(f(1250000000), '1,250,000,000');
  assert.equal(f(123456.7), '123,457');
  assert.equal(f(0), '');
  assert.equal(f(null), '');
  assert.equal(f(undefined), '');
  assert.equal(f(NaN), '');
  assert.equal(f(-5), '');
});
check('src/picker/workshop-tags.js：标签目录 / 排序 / 展示名函数齐全', () => {
  const s = _read('src/picker/workshop-tags.js');
  assert.ok(s.includes('const WORKSHOP_TAG_GROUPS = ['));
  assert.ok(s.includes('function workshopTagLabel(name, isZh)'));
  assert.ok(s.includes('function workshopGroupLabel(key, isZh)'));
  assert.ok(s.includes('const WORKSHOP_SORTS = ['));
  assert.ok(s.includes('const WORKSHOP_TREND_DAYS = ['));
  assert.ok(!/^\s*import\s/m.test(s), '标签目录不得 import');
});
check('src/picker/workshop-view.js：渲染器只读 ctx、无 import、无裸 selection 写', () => {
  const s = _read('src/picker/workshop-view.js');
  assert.ok(s.includes('function renderPickerWorkshopBody(ctx)'));
  assert.ok(s.includes('function renderWorkshopAccountBar(ctx)'));
  assert.ok(s.includes('function renderWorkshopResults(ctx, zh)'));
  assert.ok(!/^\s*import\s/m.test(s), '渲染器不得 import');
  // 接缝：渲染器不写 selection（不能出现 `selection.xxx =`）
  assert.ok(!/\bselection\.[A-Za-z0-9_]+\s*=/.test(s), '渲染器不得直写 selection');
  assert.ok(!/\bemit\s*\(/.test(s), '渲染器不得调用 emit');
  // 工坊结果卡：订阅数副行（图标 + workshopSubscribeCount，缺数据不渲染；title/aria 用订阅数而非下载量）。
  assert.ok(s.includes('we-picker__card-sub'), 'picker 工坊卡缺少下载量副行 class');
  assert.ok(s.includes('workshopSubscribeCount(it.subscriptions)'), 'picker 工坊卡没有接下载量数据');
  assert.ok(s.includes('⬇'), 'picker 工坊卡下载量没有图标');
  assert.ok(s.includes('title: label, "aria-label": label'), 'picker 工坊卡订阅数没有准确的悬停/无障碍标签');
  assert.ok(!s.includes('≈ 下载量'), 'picker 工坊卡仍把订阅数称为下载量');
});
check('quick-panel 工坊卡：订阅数副行与设置页共用格式化', () => {
  const s = _read('src/ui/quick-panel.js');
  assert.ok(s.includes('we-qp__card-sub'), '侧栏工坊卡缺少下载量副行 class');
  assert.ok(s.includes('workshopSubscribeCount(it.subscriptions)'), '侧栏工坊卡没有接下载量数据');
  assert.ok(s.includes('⬇'), '侧栏工坊卡下载量没有图标');
  assert.ok(s.includes('title: label, "aria-label": label'), '侧栏工坊卡订阅数没有准确的悬停/无障碍标签');
});
check('P0 前端工坊：task 查找优先活跃最新任务、侧栏挂载任务面板、轮询带序号防乱序与 parse:always', () => {
  const ms = _read('src/picker/workshop-model.js');
  const model = new Function('weT', ms + '\nreturn { workshopFindCardTask, workshopCardProgress };')((k) => k);
  const sampleTasks = [
    { id: 1, itemId: '123', status: 'failed', progress: 0 },
    { id: 2, itemId: '123', status: 'queued', progress: 0 },
    { id: 3, itemId: '123', status: 'done', progress: 100 },
  ];
  assert.equal(model.workshopFindCardTask('123', sampleTasks).id, 2, '旧终态不应遮蔽活跃任务');
  assert.equal(model.workshopCardProgress('123', sampleTasks).status, 'queued', '进度条必须选中活跃任务');
  const terminalOnly = [
    { id: 1, itemId: '123', status: 'failed', progress: 0 },
    { id: 2, itemId: '123', status: 'done', progress: 100 },
  ];
  assert.equal(model.workshopFindCardTask('123', terminalOnly).id, 2, '全终态时应取最新一条');
  assert.equal(model.workshopCardProgress('123', terminalOnly).active, false);

  const qp = _read('src/ui/quick-panel.js');
  assert.ok(qp.includes('renderWorkshopDownloads(') && qp.includes('onClearFinished: onWorkshopClearFinished'), '侧栏工坊页必须渲染任务面板并接通清空已结束');
  assert.ok(qp.includes('onLeaveWorkshopView("quick")'), '侧栏停轮询应走 onLeaveWorkshopView("quick")');

  const hs = _read('src/client/handlers/workshop-handlers.js');
  assert.ok(/apiPostJson\(WORKSHOP_DOWNLOAD_URL[\s\S]{0,120}parse:\s*"always"/.test(hs), '入队 POST 必须解析非 2xx 错误体');
  assert.ok(hs.includes('_wsEnqueueInFlight') && hs.includes('_wsPollSeq') && hs.includes('wsPollError') && hs.includes('onWorkshopClearFinished'), '必须具备入队防连点、轮询序号、失败提示与清空已结束处理器');
  assert.ok(hs.includes('_wsTaskActionInFlight') && hs.includes('任务状态已变化，请重试'), '任务操作必须防连点并带非空错误兜底');

  const vs = _read('src/picker/workshop-view.js');
  assert.ok(vs.includes('!isTerminal') && vs.includes('onTaskAction("cancel", t.id)'), 'installing 与未知非终态任务也必须保留取消出口');
  assert.ok(vs.includes('we-workshop__tasks-list') && vs.includes('we-workshop__task-remove') && vs.includes('"×"') && vs.includes('仅清除本次任务记录，不删除本地壁纸') && vs.includes('清空已结束'), '任务列表必须支持滚动、× 清除按钮、准确悬停文案与清空已结束按钮');

  const rs = _read('lib/routes/workshop.js');
  assert.ok(rs.includes("sub === '/downloads/clear'") && rs.includes('downloads.clearFinished()'), '路由必须接通 POST /downloads/clear');
  assert.ok(rs.includes('任务不存在或已结束，无法取消') && rs.includes('仅失败的任务可以重试'), '任务操作失败必须返回可读原因');

  const ss = _read('src/styles/settings.js');
  assert.ok(/\.we-workshop__tasks-list\s*\{[^}]*max-height:\s*220px[^}]*overflow-y:\s*auto/.test(ss), '任务列表样式必须具备有界高度与纵向滚动');
  assert.ok(/\.we-workshop__task-title\s*\{[^}]*flex:\s*1 1 0/.test(ss), '任务标题应弹性占满使右侧状态与 × 按钮对齐');
  const qss = _read('src/styles/quick.js');
  assert.ok(/\.we-qp__workshop \.we-workshop__tasks-list\s*\{[^}]*max-height:\s*150px/.test(qss), '侧栏任务列表应设置紧凑滚动高度');
});

await checkAsync('P1 路由诊断与并发元数据：/downloads 返回 running/maxConcurrent，/workshop/* 落盘脱敏且节流', async () => {
  const diagLines = [];
  let handler = null;
  registerWorkshopRoutes({ register: (def) => { handler = def.handler; return () => {}; } }, {
    disposers: [], base: '/api', log: () => {}, armBodyIdleTimeout: () => {},
    appendDiagLine: (kind, obj) => diagLines.push({ kind, obj }),
    workshop: {}, tools: {}, credentials: {},
    downloads: {
      list: () => [{ id: 1, itemId: '10', status: 'queued', queuePos: 1 }],
      meta: () => ({ running: 2, maxConcurrent: 2, queued: 1 }),
      enqueue: () => 2,
    },
  });
  const callRoute = (method, url) => new Promise((resolve) => {
    const req = { method, url, headers: {}, listeners: {}, on(ev, fn) { this.listeners[ev] = fn; } };
    const finishCbs = [];
    const res = {
      statusCode: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      on(ev, fn) { if (ev === 'finish') finishCbs.push(fn); },
      end(b) { this.body = b == null ? '' : String(b); for (const fn of finishCbs) fn(); resolve(this); },
    };
    handler(req, res);
    if (method === 'POST' && req.listeners.end) req.listeners.end();
  });
  const r1 = await callRoute('GET', '/api/workshop/downloads');
  const d1 = JSON.parse(r1.body);
  assert.equal(r1.statusCode, 200);
  assert.equal(d1.running, 2);
  assert.equal(d1.maxConcurrent, 2);
  assert.equal(d1.tasks.length, 1);
  // 连续第二次 /downloads 正常轮询应被 10s 节流
  await callRoute('GET', '/api/workshop/downloads');
  assert.equal(diagLines.filter((x) => x.obj.path === '/downloads').length, 1);
  assert.equal(diagLines[0].kind, 'workshop-http');
  assert.equal(typeof diagLines[0].obj.durationMs, 'number');
});

check('P1/P2 前端模型与界面：格式化助手、高级设置、WinINET 提示、运行槽位与停滞警示', () => {
  const ms = _read('src/picker/workshop-model.js');
  const model = new Function('weT', ms + '\nreturn { workshopFormatBytes, workshopFormatSpeed, workshopFormatDuration, workshopNormalizeCellId };')((k) => k);
  assert.equal(model.workshopFormatBytes(0), '');
  assert.equal(model.workshopFormatBytes(2048), '2 KB');
  assert.equal(model.workshopFormatBytes(3 * 1024 * 1024), '3.0 MB');
  assert.equal(model.workshopFormatSpeed(1536 * 1024), '1.5 MB/s');
  assert.equal(model.workshopFormatDuration(68000), '1m08s');
  assert.equal(model.workshopNormalizeCellId('ab148-999'), '14899');

  const vs = _read('src/picker/workshop-view.js');
  assert.ok(vs.includes('WorkshopAdvancedSettings') && vs.includes('-max-downloads') && vs.includes('-cellid') && vs.includes('WinINET'), '高级设置与 WinINET 代理提示必须在场');
  assert.ok(vs.includes('运行 {r}/{m}') && vs.includes('长时间无新进度') && vs.includes('t.queuePos'), '任务面板必须展示运行槽位、队列位次与停滞警示');

  const hs = _read('src/client/handlers/workshop-handlers.js');
  assert.ok(hs.includes('onWorkshopSettingChange') && hs.includes('wsMeta'), '处理器必须接通 wsMeta 与下载高级设置写入');
});

await checkAsync('账密登录 + Steam Guard 2FA：密码只走 stdin 不进 argv，Guard 验证码在登录会话内回填后成功保存凭据', async () => {
  const base = mkdtempSync(join(tmpdir(), 'we-pw-login-'));
  let qr = null;
  try {
    const spawned = [];
    const stdinWrites = [];
    const saved = [];
    let cleared = 0;
    const spawnImpl = (bin, args, opts) => {
      const child = new EventEmitter();
      child.pid = 515151;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = { writable: true, destroyed: false, write(s) { stdinWrites.push(String(s)); return true; } };
      child.kill = () => true;
      spawned.push({ bin, args, opts, child });
      return child;
    };
    qr = createQrLogin({
      detectBin: () => join(base, 'fake-DepotDownloader'), guessFailure: () => '',
      isolatedEnv: () => ({ env: {}, cwd: base }), log: () => {}, spawnImpl,
      clearTokenPresence: () => { cleared += 1; }, APP_ID: '431960',
      extractQrBlock: () => null, normalizeQrText: (x) => String(x),
      findAccountConfig: () => join(base, 'account.config'), homeDir: () => base,
      pluginDataDir: () => base, readAccountNameFromConfig: () => '',
      readConsoleUsername: () => '', usernameFromQrBuffer: () => '',
      workRoot: () => join(base, 'work'), writeTokenCredentials: () => {},
      writePasswordCredentials: (u, p) => { saved.push({ u, p }); },
    });
    const st = qr.pwLoginStart('alice', 'secret-pass');
    assert.equal(st.status, 'pending');
    assert.equal(spawned.length, 1, '没有启动账密登录子进程');
    const args = spawned[0].args;
    assert.ok(args.includes('-username') && args.includes('alice') && args.includes('-manifest-only'), '登录参数不对：' + args.join(' '));
    assert.ok(!args.join(' ').includes('secret-pass'), '密码不能进 argv');
    const pwLoginIdAt = args.indexOf('-loginid');
    assert.ok(pwLoginIdAt >= 0 && /^\d+$/.test(args[pwLoginIdAt + 1])
      && Number(args[pwLoginIdAt + 1]) >= 1 && Number(args[pwLoginIdAt + 1]) <= 0xFFFFFFFF,
    '账密登录必须带合法的 32 位唯一 -loginid：' + args.join(' '));
    // 密码提示（无换行）→ 从 stdin 喂一次，不暴露给前端。
    spawned[0].child.stderr.emit('data', Buffer.from('Enter account password for alice: '));
    assert.equal(stdinWrites[0], 'secret-pass\n');
    // Steam Guard 2FA 提示 → guard 暴露给登录面板 → 回填验证码走 stdin。
    spawned[0].child.stderr.emit('data', Buffer.from('STEAM GUARD! Please enter your 2-factor auth code from your authenticator app: '));
    let cur = qr.pwLoginStatus();
    assert.equal(cur.status, 'pending');
    assert.ok(cur.guard && cur.guard.kind === 'code', '没有给出 2FA guard');
    assert.equal(qr.pwLoginSubmitGuard('123456'), true);
    assert.equal(stdinWrites[1], '123456\n');
    assert.equal(qr.pwLoginStatus().guard, null);
    // 登录成功 → token 落盘确认后写 password+token+verified 凭据。
    spawned[0].child.stdout.emit('data', Buffer.from('Got 44 licenses for account!\n'));
    cur = qr.pwLoginStatus();
    assert.equal(cur.status, 'success');
    assert.equal(cur.username, 'alice');
    assert.deepEqual(saved, [{ u: 'alice', p: 'secret-pass' }]);
    assert.ok(cleared >= 1, '登录成功后没有清 token 存在缓存');
    // 扫码会话同样带唯一 -loginid，避免与并行下载/账密登录互踢。
    assert.equal(qr.qrLoginStart().status, 'pending');
    assert.equal(spawned.length, 2, '扫码登录未启动第二个子进程');
    const qrArgs = spawned[1].args;
    const qrLoginIdAt = qrArgs.indexOf('-loginid');
    assert.ok(qrArgs.includes('-qr') && qrLoginIdAt >= 0 && /^\d+$/.test(qrArgs[qrLoginIdAt + 1]), '扫码登录必须带数字 -loginid：' + qrArgs.join(' '));
  } finally {
    if (qr) { try { qr.pwLoginCancel(); qr.qrLoginCancel(); } catch { /* ignore */ } }
    rmSync(base, { recursive: true, force: true });
  }
});

await checkAsync('账密登录错误分型：密码错/限流给可读错误，手机确认型 Guard 不接受验证码输入，取消会杀进程', async () => {
  const base = mkdtempSync(join(tmpdir(), 'we-pw-login-err-'));
  let qr = null;
  try {
    const spawned = [];
    const spawnImpl = () => {
      const child = new EventEmitter();
      child.pid = 515152;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = { writable: true, destroyed: false, write() { return true; } };
      child.kills = [];
      child.kill = (sig) => { child.kills.push(sig); return true; };
      spawned.push(child);
      return child;
    };
    qr = createQrLogin({
      detectBin: () => 'fake', guessFailure: () => '', isolatedEnv: () => ({ env: {}, cwd: base }), log: () => {},
      spawnImpl, clearTokenPresence: () => {}, APP_ID: '431960', extractQrBlock: () => null, normalizeQrText: (x) => String(x),
      findAccountConfig: () => null, homeDir: () => base, pluginDataDir: () => base, readAccountNameFromConfig: () => '',
      readConsoleUsername: () => '', usernameFromQrBuffer: () => '', workRoot: () => join(base, 'work'),
      writeTokenCredentials: () => {}, writePasswordCredentials: () => {},
    });
    qr.pwLoginStart('bob', 'wrong');
    spawned[0].stdout.emit('data', Buffer.from('Failed to authenticate with Steam: InvalidPassword\n'));
    let cur = qr.pwLoginStatus();
    assert.equal(cur.status, 'error');
    assert.ok(/账号或密码不正确/.test(cur.error), '密码错误文案不对：' + cur.error);
    assert.ok(spawned[0].kills.length >= 1, '失败后没有收掉子进程');
    // 手机确认型 Guard：只提示等待，不接受验证码输入。
    qr.pwLoginStart('bob', 'pw');
    spawned[1].stderr.emit('data', Buffer.from('STEAM GUARD! Use the Steam Mobile App to confirm your sign in...'));
    cur = qr.pwLoginStatus();
    assert.equal(cur.status, 'pending');
    assert.equal(cur.guard.kind, 'mobile');
    assert.equal(qr.pwLoginSubmitGuard('123456'), false);
    qr.pwLoginCancel();
    assert.equal(qr.pwLoginStatus().status, 'idle');
    assert.ok(spawned[1].kills.length >= 1, '取消没有杀登录子进程');
  } finally {
    if (qr) { try { qr.pwLoginCancel(); } catch { /* ignore */ } }
    rmSync(base, { recursive: true, force: true });
  }
});

await checkAsync('下载任务面板开关：开启时渲染完整列表；关闭后只隐藏任务列表，验证码输入区与手机确认提示照常显示', async () => {
  const src = _read('src/picker/workshop-view.js');
  const ReactStub = {
    createElement(type, props, ...children) { return { type, props: props || {}, children }; },
    useState(init) { return [init, () => {}]; },
    useEffect() {},
  };
  const fmt = (n) => (Number(n) > 0 ? String(n) : '');
  const mod = new Function('React', 'weT', 'workshopFormatDuration', 'workshopFormatBytes', 'workshopFormatSpeed',
    src + '\nreturn { renderWorkshopDownloads, WorkshopAdvancedSettings };')(
    ReactStub, (k) => k, (ms) => String(ms) + 'ms', fmt, fmt);
  const task = { id: 1, itemId: '1', title: 'T', status: 'downloading', stage: 'downloading', progress: 20, downloadedBytes: 1024, speedBytesPerSec: 2048, elapsedMs: 5000, stalled: false, queuePos: null, guard: null };
  const mk = (selOver) => ({
    sel: Object.assign({ wsTasks: [task], wsMeta: { running: 1, maxConcurrent: 2 } }, selOver || {}),
    onTaskAction() {}, onSubmitGuard() {}, onClearFinished() {},
  });
  const visible = mod.renderWorkshopDownloads(mk({ workshopShowTasks: true }), true);
  assert.ok(visible && visible.props && visible.props.className === 'we-workshop__tasks', '开启时没有渲染下载任务面板');
  const hidden = mod.renderWorkshopDownloads(mk({ workshopShowTasks: false }), true);
  assert.equal(hidden, null, '关闭下载任务面板后仍渲染了任务列表');
  assert.equal(mod.renderWorkshopDownloads(mk({ workshopShowTasks: false, wsTasks: [] }), true), null);
  const guardTask = Object.assign({}, task, { status: 'authenticating', guard: { kind: 'code', message: 'need code' } });
  const fallback = mod.renderWorkshopDownloads(mk({ workshopShowTasks: false, wsTasks: [guardTask] }), true);
  assert.ok(fallback && fallback.props && /guard-only/.test(fallback.props.className), '关闭后遇到 Guard 没有保留验证码输入区');
  const flatKids = (node) => (Array.isArray(node && node.children) ? node.children.flat(Infinity) : []);
  assert.equal(flatKids(fallback)[0].props.task, guardTask, 'Guard 输入区没有指向等待中的任务');
  const guardTask2 = Object.assign({}, guardTask, { id: 2, itemId: '2', guard: { kind: 'email', message: 'need email code' } });
  const fallback2 = mod.renderWorkshopDownloads(mk({ workshopShowTasks: false, wsTasks: [guardTask, guardTask2] }), true);
  assert.equal(flatKids(fallback2).length, 2, '多个等待 Guard 的任务应各自保留输入框');
  assert.deepEqual(flatKids(fallback2).map((c) => c.props.task), [guardTask, guardTask2]);
  const mobile = Object.assign({}, guardTask, { guard: { kind: 'mobile', message: 'mobile confirm' } });
  const mobileFallback = mod.renderWorkshopDownloads(mk({ workshopShowTasks: false, wsTasks: [mobile] }), true);
  assert.ok(mobileFallback && mobileFallback.props && /guard-only/.test(mobileFallback.props.className),
    '关闭任务面板后手机确认型 Guard 被整个隐藏，用户看不到卡在哪一步');
  const mobileEl = flatKids(mobileFallback)[0];
  assert.equal(mobileEl.props.task, mobile);
  const mobileNode = mobileEl.type({ task: mobile, onSubmitGuard() {} });
  assert.equal(mobileNode.type, 'div');
  assert.ok(/we-workshop__guard--mobile/.test(mobileNode.props.className), '手机确认提示缺少专用样式钩子');
  const mobileTree = JSON.stringify(mobileNode);
  assert.ok(mobileTree.includes('mobile confirm') && mobileTree.includes('T'), '手机确认提示没有显示任务与等待文案');
  assert.ok(!mobileTree.includes('"type":"input"') && !mobileTree.includes('"输入验证码"'), '手机确认型 Guard 仍渲染了无效的验证码输入框');
  const settingsStyles = _read('src/styles/settings.js');
  assert.ok(/\.we-workshop__tasks--guard-only\s*\{[^}]*border-top:\s*0[^}]*padding-top:\s*0/.test(settingsStyles),
    'guard-only 容器没有去掉任务列表专属分隔线/留白');
  assert.ok(/\.we-workshop__guard--mobile\s*\{[^}]*opacity:/.test(settingsStyles), '手机确认提示缺少样式');
  const hs = _read('src/client/handlers/workshop-handlers.js');
  assert.ok(hs.includes('workshopShowTasks') && hs.includes('setSetting(key, value === true)'), '处理器未接通 workshopShowTasks 开关');
  const adv = _read('src/picker/workshop-view.js');
  assert.ok(adv.includes('显示下载任务面板') && adv.includes('onSet("workshopShowTasks", e.target.checked === true)'), '高级设置缺少下载任务面板开关');
  // 高级设置里的开关：回显当前值；切换会写回 workshopShowTasks。
  const calls = [];
  const advNode = mod.WorkshopAdvancedSettings({ sel: { workshopShowTasks: false, workshopCellId: '' }, onSet: (k, v) => calls.push([k, v]) });
  const findCheckbox = (n, acc = []) => {
    if (Array.isArray(n)) { n.forEach((x) => findCheckbox(x, acc)); return acc; }
    if (!n || typeof n !== 'object') return acc;
    if (n.type === 'input' && n.props && n.props.type === 'checkbox') acc.push(n);
    if (Array.isArray(n.children)) n.children.forEach((x) => findCheckbox(x, acc));
    return acc;
  };
  const box = findCheckbox(advNode)[0];
  assert.ok(box && box.props.checked === false, '高级设置缺少显示下载任务面板复选框或未回显当前值');
  box.props.onChange({ target: { checked: true } });
  assert.deepEqual(calls, [['workshopShowTasks', true]], '复选框变更未写回 workshopShowTasks');
});
