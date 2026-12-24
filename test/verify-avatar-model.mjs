#!/usr/bin/env node
/**
 * verify-avatar-model.mjs —— 「全局默认头像 + 按模型覆盖」的聚焦判据。
 *
 * 容易「看起来对、实际不对」的行为，均通过真实现与失败场景对照：
 *   ① **键的形状与消毒**：`<provider>/<model>` 才收，文件名必须是 `model-<stamp>.<ext>`；
 *      坏项**逐条丢弃**而不是整表作废（一条坏键不该清掉用户其它模型）；表项上限生效。
 *   ② **前缀隔离**：`model-*` 与全局的 `(user|ai)-*` 互不相交 —— 这是「不动既有读法」的物理前提。
 *   ⑤ **回收按落盘引用集合**：从真实 config kit 的 settings 段读取模型引用；共用图片不误删，
 *      刚上传尚未保存引用的文件在保护期内保留，配置缺失或读失败时整轮跳过。
 *   ⑥ **设置面登记齐**：两个新键在 KINDS / DEFAULTS / mascot 命名空间 / 重置划分 /
 *      预设排除段各就各位（漏一处 = 用户改了不生效或套预设被抹掉）。
 *
 * 需要的环境：无（纯 node，不联网、不起宿主进程）。
 * Usage: node test/verify-avatar-model.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, utimesSync, existsSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCheck } from './tools/assert-harness.mjs';
import { createMediaDirsKit } from '../lib/media/media-dirs.js';
import { createConfigKit } from '../lib/kernel/config.js';
import { bodyReader } from '../lib/http-body.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const { check, stats } = createCheck();

const schemaMod = await import(pathToFileURL(join(ROOT, 'lib', 'settings-schema.js')).href);
const {
  DEFAULTS, KINDS, MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE, MODEL_AVATAR_GC_MIN_AGE_MS, AVATAR_MODEL_MAX,
  sanitizeFromSchema, SETTINGS_NAMESPACES, RESET_TABS, PRESET_EXCLUDED_KEYS,
} = schemaMod;

// ── ① 键的形状与消毒 ─────────────────────────────────────────────────────────
{
  const good = {
    'deepseek/deepseek-chat': 'model-abc12.png', 'llama.cpp/qwen.7b': 'model-zz9x.webp',
    'openrouter/anthropic/claude-fable-5': 'model-abc12.png',
    'openrouter/vendor/model:free': 'model-zz9x.webp',
  };
  const got = sanitizeFromSchema({ avatarModelImages: good }, 'host').avatarModelImages;
  check('① 合法键值原样保留（provider/model + model-<stamp>.<ext>）',
    Object.entries(good).every(([key, value]) => got[key] === value),
    JSON.stringify(got));
  // 负对照：每一条坏法都必须被丢掉，而旁边的合法项必须留下
  const mixed = {
    'deepseek/ok': 'model-abc12.png',
    'no-slash': 'model-abc12.png',                 // 键少一段
    'a//b': 'model-abc12.png',                    // 模型 ID 含空段
    'x/../../etc/passwd': 'model-abc12.png',       // 键里带穿越
    'x/y': '../secret.png',                        // 文件名穿越
    'x/z': 'model-abc12.exe',                      // 扩展名不在白名单
    'x/w': 'user-abc12.png',                       // 用了全局那张的前缀
    'x/v': 42,                                    // 值不是字符串
  };
  const san = sanitizeFromSchema({ avatarModelImages: mixed }, 'host').avatarModelImages;
  check('① 负对照：坏键 / 坏值逐条丢弃，合法项不受牵连',
    Object.keys(san).length === 1 && san['deepseek/ok'] === 'model-abc12.png',
    JSON.stringify(san));
  // 上限：超出的截断，且不会因为超限而整表作废
  const many = {};
  for (let i = 0; i < AVATAR_MODEL_MAX + 5; i++) many['p/m' + i] = 'model-abc12.png';
  const capped = sanitizeFromSchema({ avatarModelImages: many }, 'host').avatarModelImages;
  check('① 表项上限生效（超出截断）', Object.keys(capped).length === AVATAR_MODEL_MAX,
    Object.keys(capped).length + ' / max ' + AVATAR_MODEL_MAX);
  // 非对象输入 ⇒ 空表（不是抛、也不是把数组当表）
  check('① 负对照：非对象输入折成空表',
    Object.keys(sanitizeFromSchema({ avatarModelImages: [1, 2] }, 'host').avatarModelImages).length === 0
    && Object.keys(sanitizeFromSchema({ avatarModelImages: 'x' }, 'host').avatarModelImages).length === 0);
}

// ── ② 前缀隔离 ──────────────────────────────────────────────────────────────
{
  const model = 'model-abc12.png';
  const globals = ['user-abc12.png', 'ai-abc12.png'];
  check('② model-* 与全局 (user|ai)-* 互不相交（既有 avatarPath 读法零改动的前提）',
    MODEL_AVATAR_FILE_RE.test(model) && globals.every((g) => !MODEL_AVATAR_FILE_RE.test(g)));
  // 负对照：把前缀改掉就不再是合法模型图
  check('② 负对照：user-/ai- 前缀不被当成模型图',
    !MODEL_AVATAR_FILE_RE.test('user-abc12.png') && !MODEL_AVATAR_FILE_RE.test('ai-abc12.png'));
  const badKeys = ['/x', 'x/', 'a//b', './model', '../model', 'p/.', 'p/..', 'p/a/../b',
    'p/a/./b', 'p/a\\b', 'p/model name', 'p/model\n', 'p/model\r\n', 'p/\u0000x', 'p/' + 'x'.repeat(255)];
  check('② 负对照：拒绝空段、点段、反斜杠、空白、控制字符与超长模型键',
    badKeys.every((key) => !MODEL_AVATAR_KEY_RE.test(key)));
  check('② 真实模型 ID：保留组织前缀、免费变体与合法键长边界',
    MODEL_AVATAR_KEY_RE.test('a/b/c') && MODEL_AVATAR_KEY_RE.test('openrouter/anthropic/claude-fable-5')
    && MODEL_AVATAR_KEY_RE.test('openrouter/vendor/model:free') && MODEL_AVATAR_KEY_RE.test('p/' + 'x'.repeat(254)));
}

// ── ⑤ 回收按引用集合（跑真路由 + 真实配置落盘，禁止平铺假 settings 掩盖读错段）────
{
  const iso = mkdtempSync(join(tmpdir(), 'we-avatar-model-'));
  const avatarsDir = join(iso, 'avatars');
  mkdirSync(avatarsDir, { recursive: true });
  try {
    const cfgPath = join(iso, 'config.json');
    const kit = createConfigKit({ configPath: cfgPath, pluginDataDir: iso });
    const shared = 'model-shared.png';
    const solo = 'model-solo.png';
    const orphan = 'model-orphan.png';
    const oldTime = new Date(Date.now() - MODEL_AVATAR_GC_MIN_AGE_MS - 60_000);
    const writeOld = (name) => {
      const path = join(avatarsDir, name);
      writeFileSync(path, 'x');
      utimesSync(path, oldTime, oldTime);
    };
    for (const name of [shared, solo, orphan, 'user-keep.png']) writeOld(name);
    // 合法文件名的目录也不是可删除的图片；stat 类型不明时必须保留。
    mkdirSync(join(avatarsDir, 'model-directory.png'));
    const { registerAvatarModelRoutes } = await import(
      pathToFileURL(join(ROOT, 'packages', 'mascot-avatar', 'lib', 'routes', 'avatar-model.js')).href);
    const routes = [];
    const webServer = { register: (r) => { routes.push(r); return () => {}; } };
    let readConfig = kit.readConfig;
    const media = createMediaDirsKit({
      pluginDataDir: () => iso, ensureDirOnce: (p) => p, readSettings: () => readConfig().settings,
      MODEL_AVATAR_FILE_RE, MODEL_AVATAR_GC_MIN_AGE_MS,
    });
    let sweeps = 0;
    registerAvatarModelRoutes(webServer, {
      disposers: [], base: '/wallpaper-engine', serveFile: () => {},
      avatarDir: media.avatarDir, modelAvatarPath: media.modelAvatarPath,
      sweepModelAvatars: () => { sweeps++; return media.sweepModelAvatars(); },
      MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE,
      AVATAR_EXT: { 'image/png': 'png' }, AVATAR_MAX_BYTES: 1024,
      atomicWriteFileP: kit.atomicWriteFileP,
      armBodyIdleTimeout: () => {}, lingerClose: () => {},
      http: { sendJson: (res, code, payload) => res.reply({ code, payload }), bodyReader },
    });
    const request = (path, body) => new Promise((resolve) => {
      const req = Object.assign(new EventEmitter(), {
        method: 'POST', url: '/wallpaper-engine/avatar-model' + path,
        headers: { 'content-type': 'image/png' },
      });
      routes[0].handler(req, { reply: resolve, setHeader() {}, end() {} });
      if (body) { req.emit('data', body); req.emit('end'); }
    });
    const settings = { avatarModelImages: { 'a/m1': shared, 'b/m2': shared, 'c/m3': solo } };
    await kit.writeSettings(settings);
    const result = await request('/gc');
    check('⑤ 主动清扫与启动清扫共用媒体目录的回收方法', sweeps === 1 && result.code === 200);
    check('⑤ 读取头像只接受已存在的模型图片', media.modelAvatarPath(shared) === join(avatarsDir, shared)
      && !media.modelAvatarPath('user-keep.png') && !media.modelAvatarPath('../' + shared)
      && !media.modelAvatarPath('model-directory.png'));
    const again = media.sweepModelAvatars();
    check('⑤ 重复清扫无副作用，引用集合按不同文件计数', !again.removed.length && again.kept === 2);
    const left = readdirSync(avatarsDir).sort();
    check('⑤ 真实 settings 段：只删旧孤儿，已引用图片、全局图片与目录都保留',
      result.code === 200 && !left.includes(orphan) && left.includes(shared) && left.includes(solo)
      && left.includes('user-keep.png') && left.includes('model-directory.png'), left.join(','));

    // 两个模型共用图片：解绑其中一个仍有引用，最后一个解绑且落盘后才允许清理。
    delete settings.avatarModelImages['a/m1'];
    await kit.writeSettings(settings);
    await request('/gc');
    check('⑤ 解绑共用图片的一方：另一模型的引用仍受保护', existsSync(join(avatarsDir, shared)));
    delete settings.avatarModelImages['b/m2'];
    await kit.writeSettings(settings);
    await request('/gc');
    check('⑤ 最后一处引用解绑并落盘后：旧图片可回收，其他模型不受影响',
      !existsSync(join(avatarsDir, shared)) && existsSync(join(avatarsDir, solo)));

    // 真 POST 落盘后马上 GC，此时设置尚未保存该文件：新文件保护期必须兜住这段窗口。
    const uploaded = await request('?' + new URLSearchParams({ key: 'fixture/upload-model' }), Buffer.from('image-fixture'));
    await request('/gc');
    check('⑤ 上传成功但设置尚未保存：新文件不会被回收',
      uploaded.code === 200 && MODEL_AVATAR_FILE_RE.test(uploaded.payload.name)
      && existsSync(join(avatarsDir, uploaded.payload.name)));
    const uploadedPath = join(avatarsDir, uploaded.payload.name);
    utimesSync(uploadedPath, oldTime, oldTime);
    await request('/gc');
    check('⑤ 负对照：保护期已过且仍无引用，上传孤儿可回收', !existsSync(uploadedPath));

    // readConfig 在读盘失败时会返回 {}；这与一个真实有效的空 model map 不能混为一谈。
    writeOld(orphan);
    const invalidConfigs = [{}, { settings: null }, { settings: {} }, { settings: { avatarModelImages: [] } }];
    for (const cfg of invalidConfigs) {
      kit.writeConfig(cfg);
      const skipped = await request('/gc');
      check('⑤ 负对照：缺失或无效配置不触发清理 ' + JSON.stringify(cfg),
        skipped.code === 500 && existsSync(join(avatarsDir, orphan)));
    }
    writeFileSync(cfgPath, '{invalid-json');
    const broken = await request('/gc');
    check('⑤ 负对照：配置文件损坏时不把读失败当作空引用集合',
      broken.code === 500 && existsSync(join(avatarsDir, orphan)));
    readConfig = () => { throw new Error('boom'); };
    const unavailable = await request('/gc');
    check('⑤ 负对照：配置读取抛错时整轮保留',
      unavailable.code === 500 && existsSync(join(avatarsDir, orphan)));
  } finally {
    rmSync(iso, { recursive: true, force: true });
  }
}

// ── ⑥ 设置面登记齐 ──────────────────────────────────────────────────────────
{
  const inDefaults = Object.prototype.hasOwnProperty.call(DEFAULTS, 'avatarModelEnabled')
    && DEFAULTS.avatarModelEnabled === false
    && Object.prototype.hasOwnProperty.call(DEFAULTS, 'avatarModelImages');
  const inKinds = KINDS.avatarModelEnabled && KINDS.avatarModelEnabled.kind === 'boolFalse'
    && KINDS.avatarModelImages && KINDS.avatarModelImages.kind === 'modelAvatarMap';
  const inNs = (SETTINGS_NAMESPACES.mascot || []).includes('avatarModelEnabled')
    && (SETTINGS_NAMESPACES.mascot || []).includes('avatarModelImages');
  const inReset = RESET_TABS.extensions.includes('avatarModelEnabled')
    && RESET_TABS.extensions.includes('avatarModelImages');
  const inPresetExcluded = PRESET_EXCLUDED_KEYS.includes('avatarModelEnabled')
    && PRESET_EXCLUDED_KEYS.includes('avatarModelImages');
  check('⑥ 两个新键：DEFAULTS / KINDS / mascot 命名空间 / 重置划分 / 预设排除段五处齐',
    inDefaults && inKinds && inNs && inReset && inPresetExcluded,
    'def=' + inDefaults + ' kinds=' + inKinds + ' ns=' + inNs + ' reset=' + inReset + ' excl=' + inPresetExcluded);
  // 负对照：预设的 settings 段里不许出现它们（否则套用预设会抹掉用户配的表）
  const presetSan = schemaMod.sanitizePresetValues({ avatarModelImages: { 'a/b': 'model-abc12.png' } });
  check('⑥ 负对照：预设正文不携带这两个键', !('avatarModelImages' in presetSan) && !('avatarModelEnabled' in presetSan));
}

if (stats.failed) { console.log('\nAVATAR MODEL FAIL — ' + stats.failed + ' check(s) failed'); process.exit(1); }
console.log('\nALL AVATAR MODEL CHECKS PASSED (' + stats.passed + ')');
