#!/usr/bin/env node
/**
 * verify-logging.mjs —— 日志分级的**结构判据**：收口、预算、成功路径与热路径。
 *
 * 这一族规则回答的不是"文案对不对"，而是四个**结构性**问题 —— 它们全都能用文本判据钉住，
 * 所以不该只靠人读代码：
 *   N1 **单一收口**：`lib/**` 里除 `lib/log.js` 与 `lib/notice.js` 外零 `console.*`。
 *      没有这条，"默认终端只出问题"就退化成几十处各自为政的打印。
 *   N2 **提示预算**：`notice(` 的调用点必须落在编译期白名单里，且总量不超过预算。
 *      没有这条，成功提示会退化成第二份日志（"极其少量"就只是一句愿望）。
 *   N3 **源码级不重复**：每个 `kind` 在调用点里恰好出现一次（会话内幂等另由运行时 Set 保证）。
 *   N4 **成功不发日志**：`lib/notice.js` 的日志出口只有失败路径那一条 `warn`。
 *   N5 **热路径零提示**：逐请求 / 逐帧的代码段里不许出现 `notice(` —— 提示只许在里程碑位置。
 *   N6 **两侧档位名同集合**：宿主与客户端各自声明三个档位名，集合必须一致（两侧不共享内核，
 *      所以"一致"这件事本身需要判据）。
 *   N7 **渲染页自带级别声明**：`/diag` 分档的主路径是发送端自带的 `&lvl=`，由上游 WebWallGL
 *      自己声明（issue #13）—— 产物里真有 `lvl=` 上报与三档字面量，且产物**不许**再有本地补丁
 *      （本地把级别打进产物会在下次 vendor 时被覆盖，也让产物与上游不一致）。只删补丁不建上游，
 *      渲染页就退回"宿主靠文案猜"。
 *      ③ 同一份同步 rig 还要与宿主**路由前缀**对齐：产物里的绝对引用、rig 的 base、宿主注册的
 *      `${BASE}/…` 三者一致 —— 否则改前缀/改路由名时产物与路由静默分叉（渲染页 404 而判据全绿）。
 *
 * N1–N6 是**静态**判据（代码长什么样）；R1–R4 是**运行期**判据（真的跑一遍两个宿主模块）——
 * 闸门三态、幂等与"投递失败才 warn"这三件事在源码上看不出来，只能跑：
 *   R1 `DSH_WE_LOG_LEVEL` 三值真的决定终端镜像哪些档位（默认 `warn`；非法值按默认）。
 *   R2 一个 kind 每会话**至多一条**提示（同一实例内重复调用不再投递）。
 *   R3 `DSH_WE_NOTICE` 三态：`0` 静默不报、`1` 强制输出、未设且非 TTY 静默不报。
 *   R4 投递失败**恰好一条** `warn`（同步抛错与回调 err 两条失败路径）。
 *   R5 宿主侧分流：`/diag` 按失败模式表分档、`&lvl=` 三档优先、`/client-diag` 的
 *      `live-ready`+`scene` 进提示通道，且三条早退与落盘契约不变。
 *
 * 出口形态与其余守卫一致：每条判据都配**可失败对照**（合成输入上必须判红），否则一条
 * 恒真断言看起来和一条真判据没有区别。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// 剥注释：共享的字符串感知实现（test/tools/js-text.mjs）。
import { stripComments } from './tools/js-text.mjs';
import { liveText } from './tools/src-scope.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const results = [];
function check(name, ok, detail) {
  results.push(Boolean(ok));
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? ' — ' + detail : ''));
}

const read = (rel) => readFileSync(ROOT + rel, 'utf8');
/** 判据只针对**代码**：剥注释走共享实现（test/tools/js-text.mjs），
 *  否则散文里举例的 `console.log` 会把守卫自己判红。 */

/** 两个允许直接写终端的宿主模块（`lib/log.js` 的终端镜像 + `lib/notice.js` 的提示行）。 */
const SINKS = ['lib/log.js', 'lib/notice.js'];
/** 不在这条判据扫描面里的东西及其理由（口径写在判据旁，不靠"约定"）。 */
const NOT_OURS = [
  [/^lib\/client\.js$/, '构建产物（源在 src/**，由 build-client 内联生成）'],
  [/^lib\/webwallgl\//, '浏览器端渲染页（诊断经 `/diag` 像素上报，不经宿主日志）'],
];

function walkLib(dir, out = []) {
  for (const e of readdirSync(ROOT + dir, { withFileTypes: true })) {
    const rel = dir + '/' + e.name;
    if (e.isDirectory()) walkLib(rel, out);
    else if (/\.(js|mjs)$/.test(e.name)) out.push(rel);
  }
  return out;
}
const LIB_FILES = walkLib('lib').sort();
/** N1 的扫描面：全量 `lib/**.{js,mjs}` 减去两个 sink 与三类非自研文件。 */
const N1_FILES = LIB_FILES.filter((f) => !SINKS.includes(f) && !NOT_OURS.some(([rx]) => rx.test(f)));

// ── 判据（纯函数，主扫描与可失败对照共用同一份）──────────────────────────────
/** `console.xxx(` 与 `console[...]` 两种写法都算（括号写法是最省事的绕开方式）。 */
const CONSOLE_CALL = /(?<![\w$.])console\s*(?:\.\s*[A-Za-z_$][\w$]*|\[)/g;
const consoleCalls = (src) => (stripComments(src).match(CONSOLE_CALL) || []).length;

/** `notice(<字面量>, …)` 的调用点：返回字面量 kind 列表。 */
const NOTICE_CALL = /\bnotice\(\s*(['"])([^'"]+)\1/g;
const noticeLiteralKinds = (src) => [...stripComments(src).matchAll(NOTICE_CALL)].map((m) => m[2]);
const noticeCallCount = (src) => (stripComments(src).match(/\bnotice\s*\(/g) || []).length;

/** 提示预算：**常量的家在这里**（判据就是"提示极其少量"这句话本身）。 */
const NOTICE_BUDGET = 2;
/** 预算判据：白名单不超预算、调用点不超预算、每个调用点都在白名单里、且没有非字面量调用。 */
const noticeBudgetOk = (kinds, calls, nonLiteral = 0) =>
  Array.isArray(kinds) && kinds.length > 0 && kinds.length <= NOTICE_BUDGET
  && calls.length <= NOTICE_BUDGET && nonLiteral === 0
  && calls.every((k) => kinds.includes(k));

/** 提示白名单从 `lib/notice.js` 的 `KINDS` **读出来**，守卫不抄第二份。 */
function noticeKinds(src) {
  const block = (stripComments(src).match(/const KINDS = \[([^\]]*)\]/) || [])[1];
  return block === undefined ? null : [...block.matchAll(/(['"])([^'"]+)\1/g)].map((m) => m[2]);
}

/** 按大括号配对取一个函数体（把"热路径"钉成一段真的代码，而不是一句形容）。 */
function functionBody(src, header) {
  const at = src.indexOf(header);
  if (at < 0) return null;
  const open = src.indexOf('{', at + header.length);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  return null;
}

/** 按大括号配对取一个 `if (...) {` 语句块（header 以 `{` 收尾；用来把 hidden 闸的**整块**钉住）。 */
function ifBlockAfter(src, headerWithBrace) {
  const at = src.indexOf(headerWithBrace);
  if (at < 0) return null;
  const open = at + headerWithBrace.lastIndexOf('{');
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  return null;
}

/** 三档名在源码里出现的集合（字面量口径；两侧各写一份，N6 只判集合相等）。 */
const LEVEL_NAMES = ['error', 'warn', 'info'];
const levelNamesIn = (src) => LEVEL_NAMES.filter((l) => src.includes("'" + l + "'") || src.includes('"' + l + '"'));

// ── N1 单一收口 ─────────────────────────────────────────────────────────────
{
  const offenders = [];
  for (const f of N1_FILES) {
    const n = consoleCalls(read(f));
    if (n) offenders.push(f + '=' + n);
  }
  check('N1 `lib/**` 里除 log.js / notice.js 外零 console.*（终端只有一个收口）',
    N1_FILES.length >= 12 && offenders.length === 0,
    offenders.length ? '命中：' + offenders.join(' ')
      : N1_FILES.length + ' 个模块干净（扫描面 = lib/**.{js,mjs} 减去 ' + SINKS.length
        + ' 个 sink 与 ' + NOT_OURS.length + ' 类非自研文件）');
  check('N1 negative control: 合成源码里的 console 调用会被判出，注释里的不会',
    consoleCalls("console.log('x')") === 1 && consoleCalls("console['warn']('x')") === 1
    && consoleCalls("x.console.log('x')") === 0
    && consoleCalls('// console.log("x")') === 0 && consoleCalls('/* console.log("x") */') === 0);
}

// ── N2 提示预算（调用点 ⊆ 白名单，且总量不超预算）────────────────────────────
const KINDS = noticeKinds(read('lib/notice.js'));
/** N2/N3 的调用点扫描面 = 我们自己的宿主模块（vendored / 生成的产物不可能调用宿主 `notice`）。 */
const CALLERS = N1_FILES.filter((f) => f !== 'lib/notice.js');
{
  const calls = [];
  let nonLiteral = 0;
  for (const f of CALLERS) {
    const src = read(f);
    nonLiteral += noticeCallCount(src) - noticeLiteralKinds(src).length;
    calls.push(...noticeLiteralKinds(src));
  }
  check('N2 `notice(` 调用点都在编译期白名单里，且总量不超预算（防退化成第二份日志）',
    noticeBudgetOk(KINDS, calls, nonLiteral),
    '白名单=' + JSON.stringify(KINDS) + ' 调用点=' + calls.length + ' 非字面量=' + nonLiteral
      + ' 预算=' + NOTICE_BUDGET);
  check('N2 negative control: 超预算的白名单 / 未登记的 kind / 非字面量调用都会被判出',
    noticeBudgetOk(['a', 'b', 'c'], ['a', 'b', 'c']) === false
    && noticeBudgetOk(['a', 'b'], ['a', 'b', 'z']) === false
    && noticeBudgetOk(['a', 'b'], ['a', 'b'], 1) === false
    && noticeBudgetOk(['a', 'b'], ['a', 'b']) === true);
}

// ── N3 源码级不重复（每个 kind 的调用点恰好一处）──────────────────────────────
{
  const sources = CALLERS.map((f) => [f, read(f)]);
  const { counts, bad } = kindCounts(KINDS, sources);
  check('N3 每个 kind 在调用点里恰好出现一次（会话内幂等由运行时 Set 负责）',
    counts.size > 0 && bad.length === 0,
    bad.length ? '次数不为 1：' + bad.map(([k, n]) => k + '=' + n).join(' ')
      : [...counts].map(([k, n]) => k + '=' + n).join(' '));

  // 负对照：变异**真扫描面读到的**源码，再喂回同一个 `kindCounts`（不是回测抽取器）——
  //   ① 复制一份真调用点 ⇒ 该 kind 出现两次；② 抹掉一份真调用点 ⇒ 该 kind 出现零次。
  // 地板：要求扫描面里真有调用点、且它在真树上的计数就是 1（正是这条契约要求的好形态），
  //       否则"没有东西可变异"会让对照恒真。计数与"被判出"两件事都断言。
  const sites = sources.flatMap(([f, src]) => noticeLiteralKinds(src).map((k) => ({ f, k })));
  const first = sites[0] || null;
  const healthy = first !== null && counts.get(first.k) === 1;
  const dupSources = first === null ? [] : sources.map(([f, src]) =>
    [f, f === first.f ? src + "\n  notice('" + first.k + "', 'mutant');" : src]);
  const dropSources = first === null ? [] : sources.map(([f, src]) =>
    [f, f === first.f ? withoutNoticeCall(src, first.k) : src]);
  const dup = first === null ? null : kindCounts(KINDS, dupSources);
  const drop = first === null ? null : kindCounts(KINDS, dropSources);
  check('N3 negative control: 复制一份真调用点 / 抹掉一份真调用点，都会被同一个计数判据判出',
    healthy
    && dup.counts.get(first.k) === 2 && dup.bad.some(([k]) => k === first.k)
    && drop.counts.get(first.k) === 0 && drop.bad.some(([k]) => k === first.k)
    && dup.bad.length + drop.bad.length > 0,
    first === null ? '扫描面里没有调用点可变异'
      : '变异对象=' + first.f + ' 的 ' + first.k + '；复制后=' + dup.counts.get(first.k)
        + ' 抹掉后=' + drop.counts.get(first.k));
}

/** N3 的判据本体（纯函数）：喂 [文件名, 源码] 列表 + 白名单，返回每个 kind 的计数与"次数不为 1"的清单。
 *  正判据喂真源码，负对照喂真源码的变异副本 —— 两边走**同一个函数**，
 *  否则负对照测的只是抽取器，而不是"恰好一次"这条契约。 */
function kindCounts(kinds, sources) {
  const counts = new Map((kinds || []).map((k) => [k, 0]));
  for (const [, src] of sources) {
    for (const k of noticeLiteralKinds(src)) counts.set(k, (counts.get(k) || 0) + 1);
  }
  return { counts, bad: [...counts.entries()].filter(([, n]) => n !== 1) };
}

/** 抹掉某个 kind 的调用点：把两种引号形态的 `notice('<kind>'` 前缀换成括号。
 *  只在守卫的合成输入上做文本变异，不执行；抽取器只认 `notice(` 后紧跟字面量这一种形态。 */
function withoutNoticeCall(src, kind) {
  return src.split("notice('" + kind + "'").join('(/*removed*/')
    .split('notice("' + kind + '"').join('(/*removed*/');
}

// ── N4 成功不发日志（lib/notice.js 的日志出口只有失败路径的那一个处理器）──────
const LOG_CALL = /log\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/g;
/**
 * 成功路径不碰日志：文件里**所有** `log.<方法>(` 都必须落在失败处理器
 * （`function reportFailure(kind, err)`）的函数体之内，且只许用 `warn`。
 * 位置在文件里怎么排都不影响判据 —— 判的是"在不在成功路径上"。
 */
function noticeSuccessSilent(src) {
  const s = stripComments(src);
  const body = functionBody(s, 'function reportFailure(kind, err)');
  if (body === null) return false;
  const all = [...s.matchAll(LOG_CALL)];
  return all.length > 0 && all.every((m) => m[1] === 'warn')
    && [...body.matchAll(LOG_CALL)].length === all.length;
}
{
  check('N4 `lib/notice.js` 成功路径不调用日志；唯一的日志出口是失败处理器的 warn',
    noticeSuccessSilent(read('lib/notice.js')),
    '日志调用=' + JSON.stringify([...stripComments(read('lib/notice.js')).matchAll(LOG_CALL)]
      .map((m) => m[1])) + ' 失败处理器=' + (functionBody(stripComments(read('lib/notice.js')), 'function reportFailure(kind, err)') !== null));
  check('N4 negative control: 成功路径上的 warn / info，以及别处的 warn 都会被判出',
    noticeSuccessSilent("process.stdout.write('x'); log.info('ok');\nfunction reportFailure(kind, err) { log.warn('bad'); }") === false
    && noticeSuccessSilent("process.stdout.write('x'); log.warn('ok');\nfunction reportFailure(kind, err) { log.warn('bad'); }") === false
    && noticeSuccessSilent("process.stdout.write('x');\nfunction reportFailure(kind, err) { log.warn('bad'); }") === true);
}

// ── N5 热路径零提示 ─────────────────────────────────────────────────────────
{
  // 逐请求 / 逐帧的代码段（"热路径"在这里是可定位的代码，不是一句形容）：
  //   ① `packages/media-bridge/lib/routes/scene-serve.js` 整个文件（每条语句都在请求路径上；S5c 刀2 出户）；
  //   ② `src/live-layer.js` 整个文件（客户端半边：成功提示只能经 /client-diag 上行）；
  //   ③ `lib/serve.js` 的 handleSceneFiles 函数体（每个壁纸子资源请求都过它）。
  const hot = [
    ['packages/media-bridge/lib/routes/scene-serve.js', read('packages/media-bridge/lib/routes/scene-serve.js')],
    ['src/live-layer.js', liveText()],
    ['lib/serve.js:handleSceneFiles', functionBody(read('lib/serve.js'), 'function handleSceneFiles(req, res, mount)')],
  ];
  const missing = hot.filter(([, body]) => body === null).map(([n]) => n);
  const hits = hot.filter(([, body]) => body !== null && noticeCallCount(body) > 0).map(([n]) => n);
  check('N5 热路径（请求段 / 客户端半边 / 壁纸文件处理器）里零 notice(',
    missing.length === 0 && hits.length === 0,
    missing.length ? '定位不到代码段：' + missing.join(' ') : (hits.length ? '命中：' + hits.join(' ') : '三段都干净'));
  check('N5 negative control: 同一个计数与同一段提取器在合成热路径上都会命中',
    noticeCallCount("function h(){ notice('scene-ready', 'x'); }") === 1
    && functionBody("function h(){ notice('scene-ready', 'x'); }", 'function h(') !== null
    && functionBody("function h(){ return 1; }", 'function h(') !== null);
}

// ── N6 两侧档位名同集合 ─────────────────────────────────────────────────────
{
  const host = levelNamesIn(read('lib/log.js'));
  const client = levelNamesIn(liveText());
  check('N6 宿主与客户端声明的三个档位名集合相同（两侧不共享内核，靠判据防漂）',
    host.length === LEVEL_NAMES.length && client.length === LEVEL_NAMES.length
    && LEVEL_NAMES.every((l) => host.includes(l) && client.includes(l)),
    'host=[' + host.join(',') + '] client=[' + client.join(',') + ']');
  check('N6 negative control: 少一个档位名的合成文本会被判出',
    levelNamesIn("const X = { 'error': 1, 'warn': 1 };").length !== LEVEL_NAMES.length
    && levelNamesIn("const X = { 'error': 1, 'warn': 1, 'info': 1 };").length === LEVEL_NAMES.length);
}

// ── N7 渲染页的 `/diag` 上报自带级别 ─────────────────────────────────────────
// `/diag` 分档的主路径是发送端自带的 `&lvl=`：引擎（npm `webwallgl` 的 diag-level）给每条诊断
// 声明级别，渲染页 lib/webwallgl/renderer.js 原样带进上报 URL；宿主 `lib/routes/diag.js` 只读不猜
// —— 三档优先、未知 / 缺失才回落模式表（那条回落由 R5 用真请求钉住）。渲染页丢了 `lvl=`，
// 宿主就退回"靠文案猜"。
/** 上报自带级别：`/diag` 上报模板带 `lvl=`，且三档字面量齐（宿主按这三个值认档）。 */
function rendererDeclaresLevel(src) {
  return src.includes('?msg=') && /&lvl=\$\{[A-Za-z_$][\w$]*\}/.test(src)
    && LEVEL_NAMES.every((l) => src.includes('"' + l + '"'));
}
{
  const page = 'lib/webwallgl/renderer.js';
  check('N7 渲染页的 `/diag` 上报带 `lvl=`，且 error/warn/info 三档字面量齐',
    rendererDeclaresLevel(stripComments(read(page))), page);
  // 合成输入用的三档字面量 + 两种上报 URL（带 / 不带 `lvl=`）—— 同一个判据函数。
  const THREE = ' "error" "warn" "info"';
  const HAS_LVL = 'return `${t}/diag?msg=${x}&lvl=${lv}`}';
  check('N7 negative control: 缺 `lvl=` / 缺档位字面量 两种坏形态都会被判出',
    rendererDeclaresLevel('/diag?msg=x' + THREE) === false
    && rendererDeclaresLevel(HAS_LVL + THREE.slice(0, THREE.lastIndexOf(' "info"'))) === false
    && rendererDeclaresLevel(HAS_LVL + THREE) === true);
}

// ── N8 诊断发送端走插件自己的前缀，不再打根 `/diag`（issue #507）────────────
// 根 `/diag` 太通用：别的插件先注册时，本插件的注册面容错会把撞名当成「1.3.3 残留」
// 吞掉，诊断就悄悄落到对方处理器里。现在渲染页从自己的模块 URL 退一级取 `${BASE}/diag`，
// 客户端 liveLog 走 `apiUrl('/diag')` —— 两条都落在本插件命名空间内。
/** 渲染页上报目标：`../diag` + `import.meta.url`（跟着挂载前缀走），且不再用 mediaBase 的 origin。 */
function rendererTargetsPrefix(src) {
  return /new URL\(\s*"\.\.\/diag"\s*,\s*import\.meta\.url\s*\)/.test(src)
    && !src.includes('${origin}/diag?msg=');
}
/** 客户端上报目标：`apiUrl("/diag")`，不再写死根路径。 */
function clientTargetsPrefix(src) {
  return /img\.src\s*=\s*apiUrl\("\/diag"\)/.test(src)
    && !/img\.src\s*=\s*"\/diag\?msg="/.test(src);
}
{
  const renderer = stripComments(read('lib/webwallgl/renderer.js'));
  const client = stripComments(read('src/live-layer/diag.js'));
  check('N8 渲染页从自己的模块 URL 退一级取 `${BASE}/diag`，不再跟 mediaBase 打根路径',
    rendererTargetsPrefix(renderer), 'lib/webwallgl/renderer.js');
  check('N8 客户端 liveLog 走 `apiUrl("/diag")`（= `${BASE}/diag`），不再写死根路径',
    clientTargetsPrefix(client), 'src/live-layer/diag.js');
  check('N8 negative control: 旧的「mediaBase origin + 根 /diag」「写死 "/diag?msg="」两种形态都会被判出',
    rendererTargetsPrefix('new Image().src = `${origin}/diag?msg=${x}${lvl}`') === false
      && clientTargetsPrefix('img.src = "/diag?msg=" + x') === false);
}

// ── N7③ 客户端请求的渲染页 URL / 宿主注册前缀 / 渲染页的资源引用，三者必须对齐 ──────
// 事故形态：客户端（src/live-layer.js 的 liveRenderUrl）按字面量请求 `/wallpaper-engine/scene-live/index.html`，
// 只有宿主真把 `${BASE}/scene-live` 注册成路由时才解析得到；渲染页自己（index.html → renderer.js →
// engine/）一律用**相对**引用，才会跟着这个前缀走。三处各写一份、谁都不核谁 ⇒ 改前缀（或改路由名）时
// **静默分叉**，症状是渲染页 404 / 白屏，而所有判据仍然全绿。
// 纯函数：喂四份源码文本，返回问题清单（正判据与负对照都调它）。
const HOST_BASE_RE = /\bconst\s+BASE\s*=\s*'([^']*)'/;
const ROUTE_TEMPLATE_RE = /path:\s*`\$\{BASE\}(\/[^`]*)`/g;
const CLIENT_PAGE_RE = /"(\/[^"]*)\/index\.html\?type="/;
const ABS_REF_RE = /(?:src|href)="(\/[^"]*)"|from\s+"(\/[^"]*)"/g;

function prefixAlignment(hostSrc, routeSrc, clientSrc, pageSrc) {
  const problems = [];
  const base = (stripComments(hostSrc).match(HOST_BASE_RE) || [])[1] ?? null;
  const clientPrefix = (stripComments(clientSrc).match(CLIENT_PAGE_RE) || [])[1] ?? null;
  if (base === null) problems.push("抠不到 lib/index.js 的 `const BASE = '…'`");
  if (clientPrefix === null) problems.push('抠不到 src/live-layer.js 请求的渲染页 URL（`…/index.html?type=`）');
  if (base === null || clientPrefix === null) return problems;
  const routes = new Set([...stripComments(routeSrc).matchAll(ROUTE_TEMPLATE_RE)].map((m) => base + m[1]));
  if (routes.size === 0) problems.push('宿主路由里找不到 `${BASE}/…` 模板（判据无从对齐）');
  if (!routes.has(clientPrefix)) problems.push('客户端请求的渲染页前缀 ' + clientPrefix + ' 宿主没有注册');
  const abs = [...stripComments(pageSrc).matchAll(ABS_REF_RE)].map((m) => m[1] || m[2]);
  if (abs.length) problems.push('渲染页用了绝对引用（不随路由前缀走）：' + abs.join(', '));
  return problems;
}
{
  const src = {
    // ⚠️ 宿主面 = 门面 + **内核**：本分支 P0 库化后 `BASE` 由 `lib/kernel/host-boot.js` 定义并
  // 被门面 import（门面正文里因此没有 `const BASE = '…'` 字面量）⇒ 只读门面会让
  // 'N7③ 三者对齐'判据报"抠不到 BASE"。**判据的不变量不变**（仍是三者前缀必须一致），
  // 只是把"BASE 从哪读"指向真源。
  host: read('lib/index.js') + read('lib/host-boot.js') + read('lib/kernel/host-kernel.js'),
    route: read('packages/media-bridge/lib/routes/scene-serve.js'),
    client: liveText(),
    page: read('lib/webwallgl/index.html') + '\n' + read('lib/webwallgl/renderer.js'),
  };
  const problems = prefixAlignment(src.host, src.route, src.client, src.page);
  check('N7③ 客户端渲染页 URL / 宿主注册前缀 / 渲染页相对引用三者对齐（分叉 ⇒ 渲染页 404 而判据全绿）',
    problems.length === 0,
    problems.length ? problems.join(' | ')
      : 'BASE=' + ((stripComments(src.host).match(HOST_BASE_RE) || [])[1] || '?')
        + ' · client=' + ((stripComments(src.client).match(CLIENT_PAGE_RE) || [])[1] || '?'));
  // 负对照：变异喂进**同一条判据**（改客户端前缀 / 渲染页改用绝对引用 / 改宿主 BASE / 字面量抠不到）
  const clientBroken = prefixAlignment(src.host, src.route,
    src.client.replace('"/wallpaper-engine/scene-live/index.html?type="', '"/wallpaper-engine/oops/index.html?type="'), src.page);
  const pageBroken = prefixAlignment(src.host, src.route, src.client,
    src.page.replace('src="./renderer.js"', 'src="/wallpaper-engine/scene-live/renderer.js"'));
  const hostBroken = prefixAlignment(
    src.host.replace("const BASE = '/wallpaper-engine'", "const BASE = '/wp'"), src.route, src.client, src.page);
  const hostGone = prefixAlignment(
    src.host.replace("const BASE = '/wallpaper-engine'", 'const BASE = process.env.WE_BASE'),
    src.route, src.client, src.page);
  check('N7③ negative control: 改客户端前缀 / 渲染页绝对引用 / 改宿主 BASE / 字面量抠不到 —— 四种坏形态都被判出',
    clientBroken.length > 0 && pageBroken.length > 0 && hostBroken.length > 0 && hostGone.length > 0,
    [clientBroken, pageBroken, hostBroken, hostGone].map((p) => p.length).join('/') + ' 处问题');
}

// ── N8 模块级代码不得引用 apply 作用域的 log（真机事故：宿主被杀、DSH 反复重启）──
// 事故形态（晚·官方壳，崩溃日志原文）：
//   `dsh: fatal load failure: ReferenceError: log is not defined at lib/index.js`
// 一个**模块级**助手在失败分支里写了 `log.warn(...)`，而 `log` 只在 `apply()` 体内存在：
// ReferenceError 抛在 catch 里 ⇒ 那个 async 任务以 reject 收场且无人接管 ⇒ Node 24 按
// "未处理拒绝"杀掉宿主进程 ⇒ 壁纸整段时间出不来（用户看到的是"开屏纯色帧 + 切几张后崩溃重启"）。
// 判据：把 `apply` 的函数体**整段抠掉**，剩下的模块级源码里不许再出现 `log.<档位>(`。
const APPLY_HEADERS = ['export function apply(', 'export async function apply(',
  'async function apply(', 'function apply('];
/** apply 的函数体（大括号配对）；定位不到返回 null（判据必须因此变红，而不是假装通过）。 */
function applyBody(src) {
  for (const h of APPLY_HEADERS) {
    const body = functionBody(src, h);
    if (body !== null) return body;
  }
  return null;
}
/** 模块级（apply 体之外）的 `log.<档位>(` 自由引用；null = 定位不到 apply 体。 */
function moduleScopeLogRefs(src) {
  const s = stripComments(src);
  const body = applyBody(s);
  if (body === null) return null;
  return [...s.replace(body, '').matchAll(LOG_CALL)].map((m) => m[0]);
}
{
  const refs = moduleScopeLogRefs(read('lib/index.js'));
  check('N8 模块级代码零 `log.<档位>(` 引用（apply 里的 log 在模块级不存在 ⇒ 未处理拒绝会杀掉宿主）',
    refs !== null && refs.length === 0,
    refs === null ? '定位不到 apply 体（判据失效，必须修）'
      : (refs.length ? '命中：' + refs.join(' ') : 'apply 体之外零引用'));
  check('N8 negative control: 模块级的一条 log.warn 会被判出，apply 体之内的一条不会',
    (moduleScopeLogRefs("function f(){ log.warn('x'); }\nexport function apply(ctx){ log.info('y'); }") || []).length === 1
    && (moduleScopeLogRefs("export function apply(ctx){ log.info('y'); }") || []).length === 0
    && moduleScopeLogRefs('// 没有 apply 的文件') === null);
}

// ── 接线在位：两个宿主模块必须真的被入口 import（否则上面六条可以在死代码上全绿）──
// ⚠️ 两个面**分开取**：
//   · `importsSrc` —— "真的 import 并用上了这两个模块"：本分支 P0 库化后 import 点在内核段
//     ⇒ 面 = 门面 + `lib/host-boot.js`。
//   · `consoleSrc` —— "**门面自己**零 console.*"：这一半必须**只看门面正文**，扩面会把它稀释掉
//     （本判据 N1 的口径是"终端只有一个收口"，而不是"没人写过 console"）。
const wiredUp = (importsSrc, consoleSrc = importsSrc) =>
  // specifier 用**任意相对形式**（真源在 lib/kernel/ 下 ⇒ 是 `../log.js` 而不是 `./log.js`）：
  // 写死 `./` 会让"是否真的 import 了"的判据在实现搬家后假红（与 specifier 落空同一课）。
  /from\s*'[^']*\/log\.js'/.test(importsSrc) && /from\s*'[^']*\/notice\.js'/.test(importsSrc)
  && /createNotice\(/.test(importsSrc) && consoleCalls(consoleSrc) === 0;
{
  check('接线在位：lib/index.js 真的 import 并用上了 log.js / notice.js，且自己零 console.*',
    wiredUp(read('lib/index.js') + '\n' + read('lib/kernel/host-session.js'), read('lib/index.js')));
  check('接线在位 negative control: 少一个 import 或自己打一行 console 都会被判出',
    wiredUp("import { createLog } from './log.js';\ncreateNotice(") === false
    && wiredUp("import { createLog } from './log.js';\nimport { createNotice } from './notice.js';\ncreateNotice(1);\nconsole.log('x');") === false);
}

// ── R1–R4 运行期行为（直接跑 lib/log.js 与 lib/notice.js 这两个宿主模块）──────
{
  const { createLog } = await import('../lib/log.js');
  const { createNotice } = await import('../lib/notice.js');

  /**
   * 捕获终端输出：`console.warn` / `console.error` 走 stderr，`console.info` 走 stdout ——
   * 两条都要接住，否则"只有 warn 可见"这类判据会假绿。捕获期间**不得**调用 console（会被吞掉），
   * 所以所有测量先攒进结果，恢复流之后再 check。
   */
  function capture(failWith) {
    const out = [];
    const so = process.stdout.write;
    const se = process.stderr.write;
    const patch = (stream, tag) => {
      stream.write = (chunk, ...rest) => {
        out.push(tag + ':' + String(chunk));
        const cb = rest.find((x) => typeof x === 'function');
        if (typeof cb === 'function') cb(failWith || null);
        return true;
      };
    };
    patch(process.stdout, 'out');
    patch(process.stderr, 'err');
    return {
      out,
      restore() { process.stdout.write = so; process.stderr.write = se; },
    };
  }
  function withTTY(value, fn) {
    const had = Object.prototype.hasOwnProperty.call(process.stdout, 'isTTY');
    const before = process.stdout.isTTY;
    Object.defineProperty(process.stdout, 'isTTY', { value, configurable: true, writable: true });
    try { return fn(); } finally {
      if (had) Object.defineProperty(process.stdout, 'isTTY', { value: before, configurable: true, writable: true });
      else delete process.stdout.isTTY;
    }
  }
  function withEnv(name, value, fn) {
    const before = process.env[name];
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
    try { return fn(); } finally {
      if (before === undefined) delete process.env[name]; else process.env[name] = before;
    }
  }
  /** 一次镜像测量：返回 [终端行, 平台收到的档位]。 */
  function mirrorLines(level) {
    const platform = [];
    const logger = { error: (m) => platform.push('error:' + m), warn: (m) => platform.push('warn:' + m), info: (m) => platform.push('info:' + m) };
    const log = createLog(logger, 'probe');
    const cap = capture();
    try {
      log.error('E'); log.warn('W'); log.info('I');
    } finally { cap.restore(); }
    return { terminal: cap.out, platform, level };
  }

  const defaultGate = withEnv('DSH_WE_LOG_LEVEL', undefined, () => withTTY(false, () => mirrorLines('default')));
  const infoGate = withEnv('DSH_WE_LOG_LEVEL', 'info', () => mirrorLines('info'));
  const errorGate = withEnv('DSH_WE_LOG_LEVEL', 'error', () => mirrorLines('error'));
  const bogusGate = withEnv('DSH_WE_LOG_LEVEL', 'chatty', () => mirrorLines('chatty'));
  const seen = (r) => r.terminal
    .map((l) => l.replace(/^[a-z]+:\[probe\] /, '').trim())
    .sort().join(',');
  check('R1 `DSH_WE_LOG_LEVEL` 三值真的决定终端镜像哪些档位（默认 warn、非法值按默认）',
    seen(defaultGate) === 'E,W' && seen(infoGate) === 'E,I,W' && seen(errorGate) === 'E'
    && seen(bogusGate) === 'E,W'
    && defaultGate.platform.length === 3,
    'default=' + seen(defaultGate) + ' info=' + seen(infoGate) + ' error=' + seen(errorGate)
      + ' 非法=' + seen(bogusGate) + '（平台通道始终三档全收）');
  check('R1 negative control: 同一个判据能区分三档（判据不是恒真）',
    seen(infoGate) !== seen(defaultGate) && seen(errorGate) !== seen(defaultGate) && seen(infoGate) !== seen(errorGate));

  const noticeRun = (gateValue, tty, failWith, calls = 1) => {
    const logs = [];
    const log = { warn: (m) => logs.push(m), error: (m) => logs.push('ERR' + m), info: (m) => logs.push('INF' + m) };
    const notice = createNotice(log, 'wallpaper-engine');
    const cap = capture(failWith);
    try {
      withTTY(tty, () => withEnv('DSH_WE_NOTICE', gateValue, () => {
        for (let i = 0; i < calls; i++) notice('media-origin', () => 'ok' + i);
      }));
    } finally { cap.restore(); }
    return { terminal: cap.out, logs };
  };
  const forced = noticeRun('1', false, null);
  const silentOff = noticeRun('0', true, null);
  const silentPipe = noticeRun(undefined, false, null);
  const ttyOn = noticeRun(undefined, true, null);
  const twice = noticeRun('1', false, null, 3);
  const failedSync = (() => {
    const logs = [];
    const log = { warn: (m) => logs.push(m) };
    const notice = createNotice(log, 'wallpaper-engine');
    const so = process.stdout.write;
    process.stdout.write = () => { throw new Error('EPIPE'); };
    try { withEnv('DSH_WE_NOTICE', '1', () => notice('scene-ready', 'x')); } finally { process.stdout.write = so; }
    return logs;
  })();
  const failedCallback = (() => {
    const logs = [];
    const log = { warn: (m) => logs.push(m) };
    const notice = createNotice(log, 'wallpaper-engine');
    const cap = capture(new Error('EPIPE'));
    try { withEnv('DSH_WE_NOTICE', '1', () => notice('scene-ready', 'x')); } finally { cap.restore(); }
    return logs;
  })();
  const isNotice = (r) => r.terminal.filter((l) => /^\S*\[wallpaper-engine\] .* ✔\n$/.test(l)).length;
  check('R2 一个 kind 每会话至多一条提示（同一实例内重复调用不再投递）',
    isNotice(forced) === 1 && isNotice(twice) === 1 && twice.terminal.length === forced.terminal.length,
    '一次=' + isNotice(forced) + ' 三次=' + isNotice(twice));
  check('R2 negative control: 换个 kind 会照常投递（幂等键是 kind 而不是"发过了"）',
    isNotice((() => {
      const notice = createNotice({ warn: () => {} }, 'wallpaper-engine');
      const cap = capture();
      try { withEnv('DSH_WE_NOTICE', '1', () => { notice('media-origin', 'a'); notice('scene-ready', 'b'); }); } finally { cap.restore(); }
      return { terminal: cap.out };
    })()) === 2);
  check('R3 `DSH_WE_NOTICE` 三态：`0` 与未设+非 TTY 都静默**且不报**，`1` 强制输出',
    isNotice(forced) === 1 && forced.logs.length === 0
    && forced.terminal.some((l) => l.endsWith('ok0 ✔\n'))
    && isNotice(silentOff) === 0 && silentOff.logs.length === 0 && silentOff.terminal.length === 0
    && isNotice(silentPipe) === 0 && silentPipe.logs.length === 0 && silentPipe.terminal.length === 0
    && isNotice(ttyOn) === 1,
    '强制=' + isNotice(forced) + ' 关=' + isNotice(silentOff) + ' 非TTY=' + isNotice(silentPipe) + ' TTY=' + isNotice(ttyOn));
  check('R3 提示行与日志行同形：`[<name>] <文案> ✔`（前缀同名、`✔` 在后）',
    forced.terminal.length === 1 && forced.terminal[0] === 'out:[wallpaper-engine] ok0 ✔\n',
    JSON.stringify(forced.terminal));
  check('R3 negative control: 旧的 `✔ <文案>` 形状不再被认作提示行',
    isNotice({ terminal: ['out:✔ ok0\n'] }) === 0 && isNotice({ terminal: ['out:[wallpaper-engine] ok0 ✔\n'] }) === 1);
  // 判据只数投递失败次数，不断文案（`/投递失败/` 抄自 `lib/notice.js`，改名会假红）。
  check('R4 投递失败（同步抛错 / 回调 err）恰好一条 warn，成功路径零日志',
    failedSync.length === 1 && failedCallback.length === 1
    && forced.logs.length === 0 && ttyOn.logs.length === 0,
    '同步=' + failedSync.length + ' 回调=' + failedCallback.length + ' 成功路径=' + forced.logs.length);
  check('R4 negative control: 投递成功的三条路径都没有日志（判据不是"只要有日志就算"）',
    forced.logs.length === 0 && silentOff.logs.length === 0 && silentPipe.logs.length === 0
    && failedSync.length > 0);

  // ── R5 宿主侧分流（真的跑一遍 registerDiagRoutes）──────────────────────────
  // §2.2 的失败模式表与 §3.4 的 `/client-diag` 分流都只在**路由处理器内部**，静态看不出来。
  {
    const { registerDiagRoutes } = await import('../lib/routes/diag.js');
    const { EventEmitter } = await import('node:events');
    const routes = [];
    const diagLines = [];
    const platformLevels = [];
    const notices = [];
    const logger = {
      error: (m) => platformLevels.push('error:' + m),
      warn: (m) => platformLevels.push('warn:' + m),
      info: (m) => platformLevels.push('info:' + m),
    };
    const log = createLog(logger, 'wallpaper-engine');
    registerDiagRoutes(
      { register: (entry) => { routes.push(entry); return () => {}; } },
      {
        disposers: [],
        appendDiagLine: (kind, obj) => diagLines.push(kind + ':' + JSON.stringify(obj)),
        base: '/wallpaper-engine',
        log,
        notice: (kind) => notices.push(kind),
      },
    );
    const mkRes = () => {
      const res = new EventEmitter();
      res.setHeader = () => {};
      res.end = () => {};
      res.statusCode = 200;
      return res;
    };
    const getDiag = (query) => {
      const route = routes.find((r) => r.path === '/wallpaper-engine/diag');
      getDiagRes = mkRes();
      route.handler({ method: 'GET', url: '/wallpaper-engine/diag?' + query, headers: {} }, getDiagRes);
    };
    let getDiagRes = null;
    const postClientDiag = (body, size = 0) => {
      const route = routes.find((r) => r.path === '/wallpaper-engine/client-diag');
      const req = new EventEmitter();
      req.method = 'POST';
      req.url = '/wallpaper-engine/client-diag';
      req.headers = {};
      const res = mkRes();
      route.handler(req, res);
      if (size > 64 * 1024) req.emit('data', Buffer.alloc(size));
      else req.emit('data', Buffer.from(JSON.stringify(body)));
      req.emit('end');
      return res;
    };
    const shortLvl = () => platformLevels.map((l) => l.slice(0, l.indexOf(':')));

    // 整段测量都在捕获里跑：这条链路的终端镜像会真的写 stderr，不该污染守卫自己的输出。
    const cap = capture();
    let rendererLevels;
    let rendererLines;
    let okStatus;
    let noNoticeForWeb;
    let otherEventStatus;
    let badMethod;
    let tooBig;
    let clientLines;
    try {
      withTTY(false, () => withEnv('DSH_WE_LOG_LEVEL', 'warn', () => withEnv('DSH_WE_NOTICE', undefined, () => {
        getDiag('msg=' + encodeURIComponent('reload 失败'));
        getDiag('msg=' + encodeURIComponent('tex 12'));
        getDiag('msg=' + encodeURIComponent('tex 13') + '&lvl=warn');
        getDiag('msg=' + encodeURIComponent('tex 14') + '&lvl=bogus');
        getDiag('msg=' + encodeURIComponent('tex 15') + '&lvl=info');
        // 零失败的完成行与"词内 ERR"都不算问题（否则纯统计行会把终端刷出噪音）。
        getDiag('msg=' + encodeURIComponent('bake: 后台补烘完成 0 张（失败 0，产物 0.0MB，耗时 0ms）'));
        getDiag('msg=' + encodeURIComponent('tex TERRAIN 512'));
        getDiag('msg=' + encodeURIComponent('bake: 后台补烘完成 2 张（失败 1，产物 1.2MB）'));
      })));
      rendererLevels = shortLvl();
      rendererLines = diagLines.slice();
      platformLevels.length = 0;
      diagLines.length = 0;
      okStatus = postClientDiag({ event: 'live-ready', type: 'scene', id: 'w1', detail: 'firstFrame ok' }).statusCode;
      noNoticeForWeb = postClientDiag({ event: 'live-ready', type: 'web', id: 'w2' }).statusCode;
      otherEventStatus = postClientDiag({ event: 'live-build', type: 'scene', id: 'w3' }).statusCode;
      badMethod = (() => {
        const route = routes.find((r) => r.path === '/wallpaper-engine/client-diag');
        const req = new EventEmitter();
        req.method = 'GET';
        req.url = '/wallpaper-engine/client-diag';
        req.headers = {};
        const res = mkRes();
        route.handler(req, res);
        return res.statusCode;
      })();
      tooBig = postClientDiag({ event: 'x' }, 65 * 1024).statusCode;
      clientLines = diagLines.slice();
    } finally { cap.restore(); }

    check('R5 `/diag` 按失败模式表分档：失败类 ⇒ warn，其余 ⇒ info；`&lvl=` 三档优先、未知回落模式表',
      rendererLevels.join(',') === 'warn,info,warn,info,info,info,info,warn'
      && rendererLines.length === 8 && rendererLines.every((l) => l.startsWith('renderer:')),
      '档位=' + rendererLevels.join(',') + ' 落盘=' + rendererLines.length + ' 条（落盘与分级互不影响）');
    check('R5 `/client-diag` 的 `live-ready`+`scene` 走提示通道，且只此一条',
      notices.length === 1 && notices[0] === 'scene-ready' && okStatus === 204
      && noNoticeForWeb === 204 && otherEventStatus === 204
      && clientLines.length === 3 && clientLines.every((l) => l.startsWith('client:')),
      '提示=' + JSON.stringify(notices) + '；落盘 ' + clientLines.length + ' 条（网页类型 / 其它事件都不触发提示）');
    check('R5 三条早退不变：非 POST ⇒ 405、超 64KB ⇒ 413（且都不落盘、不提示）',
      badMethod === 405 && tooBig === 413 && notices.length === 1,
      '405=' + badMethod + ' 413=' + tooBig + ' 提示仍为 ' + notices.length);
  }

  // ── R6c #270：路由级验证 —— 走**真实发送路径**（liveLog 的 GET /diag 文本行）──────
  // `beat` / `play-state` 并不走 `/client-diag` 的 JSON 体；只驱动那个假 POST 会让判据
  // 绿而线上空转（评审指出这一条）。这里用 liveLog 的原样报文驱动真 handleDiag。
  {
    const { registerDiagRoutes, parseLiveLogLine } = await import('../lib/routes/diag.js');
    const { EventEmitter } = await import('node:events');
    const mkHarness = () => {
      const routes = [];
      const diagLines = [];
      const log = createLog({ error: () => {}, warn: () => {}, info: () => {} }, 'wallpaper-engine');
      registerDiagRoutes(
        { register: (entry) => { routes.push(entry); return () => {}; } },
        {
          disposers: [],
          appendDiagLine: (kind, obj) => diagLines.push(kind + ':' + JSON.stringify(obj)),
          base: '/wallpaper-engine',
          log,
          notice: () => {},
        },
      );
      const route = routes.find((r) => r.path === '/wallpaper-engine/diag');
      const postMsg = (line) => {
        const req = new EventEmitter();
        req.method = 'GET';
        req.url = '/wallpaper-engine/diag?msg=' + encodeURIComponent(line) + '&lvl=info';
        req.headers = {};
        const res = new EventEmitter();
        res.setHeader = () => {};
        res.end = () => {};
        res.statusCode = 200;
        route.handler(req, res);
      };
      return { diagLines, postMsg };
    };
    const beatLine = (page) => '[we-live d8\u00b7p' + page + '] beat \u00b7 playing=true hidden=0 liveOn=0 watch=- fails=1';
    const hiddenLine = (page) => '[we-live d8\u00b7p' + page + '] play-state \u00b7 playing=false hold=标签页隐藏 hidden=1 focus=0 tab-hidden';

    check('R6c #270 parseLiveLogLine 认 liveLog 报文（page / event / detail），不认渲染页告警',
      JSON.stringify(parseLiveLogLine(beatLine('A1')))
        === JSON.stringify({ page: 'A1', event: 'beat', detail: 'playing=true hidden=0 liveOn=0 watch=- fails=1' })
      && parseLiveLogLine('shim 注入失败 / fallback') === null);

    {
      const { diagLines, postMsg } = mkHarness();
      const realNow = Date.now;
      let clock = 1000;
      Date.now = () => clock;
      try {
        postMsg(beatLine('A1'));
        clock += 60000;
        postMsg(beatLine('A1'));
        clock += 90000; // 视频壁纸整窗冻结 90s 后恢复
        postMsg(beatLine('A1'));
      } finally { Date.now = realNow; }
      const silent = diagLines.filter((line) => line.startsWith('client-silent:'));
      check('R6c #270 路由级：liveLog 的 beat 行走 /diag，冻结 90s 后落 client-silent{gap,via=beat,page}',
        silent.length === 1 && /"gap":90000/.test(silent[0])
          && /"via":"beat"/.test(silent[0]) && /"page":"A1"/.test(silent[0]),
        'silent=' + JSON.stringify(silent));
    }

    {
      const { diagLines, postMsg } = mkHarness();
      const realNow = Date.now;
      let clock = 1000;
      Date.now = () => clock;
      try {
        postMsg(beatLine('A'));
        postMsg(beatLine('B'));
        clock += 60000;
        postMsg(beatLine('A'));
        postMsg(beatLine('B'));
        clock += 1;
        postMsg(hiddenLine('B'));   // B 切后台：只清 B 的账
        clock += 89999;
        postMsg(beatLine('A'));     // A 沉默 90s ⇒ 记 A
        clock += 1;
        postMsg(beatLine('B'));     // B 已被清账 ⇒ 不记
      } finally { Date.now = realNow; }
      const silent = diagLines.filter((line) => line.startsWith('client-silent:'));
      check('R6c #270 多页面隔离：B 切后台不清 A 的账，A 的冻结也只记在 A 上',
        silent.length === 1 && /"page":"A"/.test(silent[0]),
        'silent=' + JSON.stringify(silent));
    }
  }

  // ── R6 #270：客户端心跳的沉默判定（整页冻结在档案里的形状是「什么都没写」）──────
  {
    const {
      clientSilenceGap, clientSilenceEligible, clientSilenceStep,
      CLIENT_SILENT_MIN_MS, CLIENT_SILENT_MAX_MS,
      CLIENT_SILENT_BEAT_MIN_MS, CLIENT_SILENT_BEAT_MAX_MS,
    } = await import('../lib/routes/diag.js');
    check('R6 #270 live-fps 沉默窗口 [15s, 5min]：14 999ms 不记、15 000ms 记、5min 记、5min+1 不记',
      clientSilenceGap(1000, 1, 1000 + CLIENT_SILENT_MIN_MS - 1) === 0
      && clientSilenceGap(1000, 1, 1000 + CLIENT_SILENT_MIN_MS) === CLIENT_SILENT_MIN_MS
      && clientSilenceGap(1000, 1, 1000 + CLIENT_SILENT_MAX_MS) === CLIENT_SILENT_MAX_MS
      && clientSilenceGap(1000, 1, 1000 + CLIENT_SILENT_MAX_MS + 1) === 0,
      'min=' + CLIENT_SILENT_MIN_MS + ' max=' + CLIENT_SILENT_MAX_MS);
    check('R6 negative control: 上拍未在播放 / 没有上拍 ⇒ 一律不记（关页、换壁纸、暂停都不是卡顿）',
      clientSilenceGap(1000, 0, 1000 + 20000) === 0
      && clientSilenceGap(0, 1, 1000 + 20000) === 0
      && clientSilenceGap(0, 0, 1000 + 20000) === 0);

    // #270 评审后续：视频 / 静态壁纸没有 live-fps，只能靠 60s 的 beat —— 独立窗口。
    const gapBeat = (prevAt, now) => clientSilenceGap(prevAt, 1, now, CLIENT_SILENT_BEAT_MIN_MS, CLIENT_SILENT_BEAT_MAX_MS);
    check('R6 #270 beat 通道 [90s, 10min]：89 999ms 不记、90 000ms 记、10min 记、10min+1 不记',
      gapBeat(1000, 1000 + CLIENT_SILENT_BEAT_MIN_MS - 1) === 0
      && gapBeat(1000, 1000 + CLIENT_SILENT_BEAT_MIN_MS) === CLIENT_SILENT_BEAT_MIN_MS
      && gapBeat(1000, 1000 + CLIENT_SILENT_BEAT_MAX_MS) === CLIENT_SILENT_BEAT_MAX_MS
      && gapBeat(1000, 1000 + CLIENT_SILENT_BEAT_MAX_MS + 1) === 0,
      'min=' + CLIENT_SILENT_BEAT_MIN_MS + ' max=' + CLIENT_SILENT_BEAT_MAX_MS);

    check('R6 #270 上拍资格按通道各自的字段判：beat 看 hidden=0、live-fps 看 playing=1',
      clientSilenceEligible('beat', 'playing=true hidden=0 liveOn=0') === true
      && clientSilenceEligible('beat', 'playing=false hold=标签页隐藏 hidden=1') === false
      && clientSilenceEligible('live-fps', 'ui=60 rnd=60 cap=60 playing=1') === true
      && clientSilenceEligible('live-fps', 'ui=-1 playing=0') === false
      && clientSilenceEligible('beat', '') === false);

    // 视频壁纸现场：只有 beat，冻结 90s 恢复后必须补一行 via=beat（旧实现是 0 行）。
    {
      const state = { 'live-fps': { at: 0, ok: 0 }, beat: { at: 0, ok: 0 } };
      const first = clientSilenceStep(state, 'beat', 'playing=true hidden=0 liveOn=0', 1000);
      const quiet = clientSilenceStep(state, 'beat', 'playing=true hidden=0 liveOn=0', 61000);
      const frozen = clientSilenceStep(state, 'beat', 'playing=true hidden=0 liveOn=0', 151000);
      check('R6 #270 视频壁纸冻结 90s：恢复后的第一拍补一行 client-silent via=beat',
        first.gap === 0 && quiet.gap === 0 && frozen.gap === 90000 && frozen.via === 'beat',
        'first=' + first.gap + ' quiet=' + quiet.gap + ' frozen=' + frozen.gap + ' via=' + JSON.stringify(frozen.via));
    }

    // 隐藏 4 分钟再回来：预期沉默，不许算成冻结。
    {
      const state = { 'live-fps': { at: 0, ok: 0 }, beat: { at: 0, ok: 0 } };
      clientSilenceStep(state, 'beat', 'playing=true hidden=0', 0);
      clientSilenceStep(state, 'play-state', 'tab-hidden', 30000);
      const back = clientSilenceStep(state, 'beat', 'playing=true hidden=0', 270000);
      check('R6 #270 negative control: tab-hidden 之后的长时间静默不算冻结（切走 4 分钟）',
        back.gap === 0, 'gap=' + back.gap);
    }

    // 同一段沉默只记一次：live-fps 记过之后，紧接着的 beat 不许再记一遍。
    {
      const state = { 'live-fps': { at: 0, ok: 0 }, beat: { at: 0, ok: 0 } };
      clientSilenceStep(state, 'live-fps', 'playing=1', 1000);
      const fps = clientSilenceStep(state, 'live-fps', 'playing=1', 21000);
      const beat = clientSilenceStep(state, 'beat', 'hidden=0', 61000);
      check('R6 #270（函数性质）同一份 state 内两条通道不重复记账 —— 生产上各通道各一份 state，见 R6c',
        fps.gap === 20000 && fps.via === 'live-fps' && beat.gap === 0,
        'fps=' + fps.gap + ' via=' + JSON.stringify(fps.via) + ' beat=' + beat.gap);
    }

    // 取证工具必须随 npm 包走：报告人没有 clone 仓库，只靠 raw URL 会在"下个版本才有"
    // 这一点上反复踩坑（#270 评论 27 记录的正是这种来回）。
    {
      const pkg = JSON.parse(read('package.json'));
      const files = Array.isArray(pkg.files) ? pkg.files : [];
      const tool = 'tools/trace-freeze.mjs';
      const src = read(tool);
      check('R6b #270 trace-freeze.mjs 在 package.json 的 files 白名单里，且是可直接运行的脚本',
        files.includes(tool) && src.startsWith('#!/usr/bin/env node'),
        'tools/ 命中=' + files.filter((f) => /^tools\//.test(f)).join(',') + ' bytes=' + src.length);
      check('R6b #270 trace-freeze.mjs 零依赖：只 import node: 内置模块、不用 require',
        /^import \{[^}]*\} from "node:fs";/m.test(src)
        && !/\brequire\s*\(/.test(src)
        && !/from\s+"(?!node:)/.test(src));
    }
  }
}

// R7 #532 S3-2：三条高频上报路径必须在页面隐藏时闭嘴（每条都配一个能失败的负对照）
{
  const beat = stripComments(read('src/live-layer/diag.js'));
  const tick = stripComments(read('src/live-layer/watch.js'));
  const occ = stripComments(read('src/client/plugin-apply.js'));
  check('R7 beat：心跳在 doc.hidden 时直接 return',
    /if \(doc\.hidden\) return;/.test(beat));
  const tickGate = 'if (typeof document === "undefined" || !document.hidden) {';
  const tickBlock = ifBlockAfter(tick, tickGate);
  check('R7 tick：`liveLog("tick")` 只在 `!document.hidden` 分支内（#532 S3-2 的 5s 聚合判定也在该分支内）',
    tickBlock !== null && /liveLog\("tick"/.test(tickBlock));
  check('R7 occlusion：3s 复核在 document.hidden 时直接 return',
    /document\.hidden === true\) return;/.test(occ));
  check('R7 negative control：摘掉心跳闸 ⇒ 判据判红',
    !/if \(doc\.hidden\) return;/.test(beat.replace('if (doc.hidden) return;', '')));
  check('R7 negative control：把 tick 闸去掉（留下裸 liveLog）⇒ 判据判红',
    ifBlockAfter(tick.replace(tickGate, 'if (true) {'), tickGate) === null);
}

// R8 #525「人离开」：宿主 /idle → occlusionReason → 媒体真的停（缺一环就只是多发一次请求）
{
  const client = stripComments(read('src/client.js'));
  const apply = stripComments(read('src/client/plugin-apply.js'));
  const audio = stripComments(read('src/client/audio-playback.js'));
  const reasonIdle = /if \(selection\.pauseOnIdle !== false && idleAwayActive\) return weT\("人离开\(空闲\)"\)/.test(client);
  const polls = /apiFetch\("\/idle"\)/.test(apply) && /IDLE_POLL_MS/.test(apply)
    && /document\.hidden === true\) return;/.test(apply) && /idleSupported === false\) return;/.test(apply);
  const cleans = /clearInterval\(idleWatch\)/.test(apply) && /idleAwayActive = false;/.test(apply);
  const wakes = /visibilitychange", onIdleWake\)/.test(apply) && /onIdleWake/.test(apply);
  const pausesBgm = /if \(!isEffectivelyPlaying\(\)\) \{\s*try \{ sceneAudioEl\.pause\(\); \}/.test(audio);
  check('R8 occlusionReason 有「人离开」档（走既有遮挡链，不新增状态机）', reasonIdle);
  check('R8 /idle 轮询：15s 一拍、隐藏不拍、宿主说不支持就停', polls);
  check('R8 轮询定时器随 fiber 注销清掉，且模块级 idleAwayActive 复位', cleans);
  check('R8 人回来时立刻复查一拍（可见性/焦点/输入，不必干等 15s）', wakes);
  check('R8 人离开时场景 BGM 真的 pause（只停 rAF 释放不了 power blocker）', pausesBgm);
  check('R8 negative control：摘掉 occlusionReason 的空闲档 ⇒ 判据判红',
    !/if \(selection\.pauseOnIdle !== false && idleAwayActive\) return weT\("人离开\(空闲\)"\)/.test(client.replace('if (selection.pauseOnIdle !== false && idleAwayActive) return weT("人离开(空闲)");', '')));
  check('R8 negative control：摘掉 BGM 的 pause 分支 ⇒ 判据判红',
    !/if \(!isEffectivelyPlaying\(\)\) \{\s*try \{ sceneAudioEl\.pause\(\); \}/.test(audio.replace('if (!isEffectivelyPlaying()) {', 'if (false) {')));
}

// R9 #532 S3-2：watch tick 日志「严格 >5s 最小间隔聚合 + 变更摘要」——
// 任意两条最小间隔严格 >5s（gap > LIVE_TICK_LOG_PERIOD_MS；1h tick ≤600 条）。
// 仅 verbose 开启时计算/发送；窗口内不同状态 key（playing/hold/hidden/focus/
// alive/first/held/softRender）存入 state.seen，下一发在主行最新值之外附
// changed=1 / transient=[...]（\u0001 已换成空格），并带 (+N) 合并拍数。
// 变化不绕过最小间隔；隐藏期照旧不发；聚合不引入新 timer（复用既有 tick 拍）。
{
  const tick = stripComments(read('src/live-layer/watch.js'));
  const gate = 'if (typeof document === "undefined" || !document.hidden) {';
  // 行为测试要直接跑"带闸的整段"（if 头 + 块体）：ifBlockAfter 只返回花括号块体，
  // 闸在块外，直接 new Function(..., tickBlock) 会把 hidden 判断丢掉（探针 DIAG15/DIAG21 证实）。
  const gateAt = tick.indexOf(gate);
  const gateOpen = gateAt + gate.lastIndexOf('{');
  let gateDepth = 0;
  let gateEnd = -1;
  for (let i = gateOpen; i < tick.length; i++) {
    if (tick[i] === '{') gateDepth++;
    else if (tick[i] === '}' && --gateDepth === 0) { gateEnd = i; break; }
  }
  const tickGateBlock = gateAt < 0 || gateEnd < 0 ? null : tick.slice(gateAt, gateEnd + 1);
  const tickBlock = ifBlockAfter(tick, gate);
  const stepBody = functionBody(tick, 'function liveTickLogStep');
  const keyBody = functionBody(tick, 'function liveTickLogKey');
  const periodM = /const LIVE_TICK_LOG_PERIOD_MS\s*=\s*(\d+)\s*;/.exec(tick);
  const step = stepBody ? new Function('state', 'now', 'key',
    'const LIVE_TICK_LOG_PERIOD_MS = ' + (periodM ? periodM[1] : '5000') + ';' + stepBody.slice(1, -1)) : null;
  const key = keyBody ? new Function('brief', 'alive', 'first', 'held', 'soft', keyBody.slice(1, -1)) : null;
  check('R9 常量：tick 日志最小间隔下限 5s（LIVE_TICK_LOG_PERIOD_MS = 5000，严格 >5s 才发）', !!periodM);
  check('R9 纯函数：聚合判定不碰 DOM / 定时器 / liveLog（可单测）',
    stepBody !== null && !/setTimeout|setInterval|liveLog|document|window/.test(stepBody)
    && keyBody !== null && !/setTimeout|setInterval|liveLog|document|window/.test(keyBody));
  const verboseGate = 'if (liveDiagVerbose()) {';
  const verboseBlock = tickBlock ? ifBlockAfter(tickBlock, verboseGate) : null;
  check('R9 verbose 闸：整块聚合（liveStateBrief/tickKey/tickLog/liveLog）都在 liveDiagVerbose() 内且不新起 timer',
    tickBlock !== null && verboseBlock !== null
    && /liveStateBrief\(\)/.test(verboseBlock) && /liveTickLogKey\(/.test(verboseBlock)
    && /liveTickLogStep\(watch\.tickLog/.test(verboseBlock) && /liveLog\("tick"/.test(verboseBlock)
    && !/setTimeout\s*\(|setInterval\s*\(/.test(tickBlock));
  check('R9 清理：聚合态挂在 watch 上（watch.tickLog），stopLiveWatch 仍置空 liveWatch',
    /tickLog:\s*\{\s*at:\s*0/.test(tick)
    && /liveWatch\s*=\s*null/.test(functionBody(tick, 'function stopLiveWatch') || ''));
  if (step && key) {
    const kA = key('playing=1 hidden=0', true, false, 0, false);
    const kB = key('playing=0 hold=1', true, false, 0, false);
    const kC = key('playing=1 hidden=1', false, false, 0, false);
    let s = undefined;
    const r0 = step(s, 1000, kA); s = r0.state;
    check('R9 首拍立即记一条（emit，无 (+N)）', r0.emit === true && r0.changed === false && r0.suppressed === 0);
    const r1 = step(s, 2000, kA); s = r1.state;
    const r2 = step(s, 5000, kA); s = r2.state;
    const r2b = step(s, 6000, kA); s = r2b.state;
    check('R9 窗口内抑制（不满或恰 5s 不发：gap=5000 仍抑制，suppressed 累计）',
      r1.emit === false && r2.emit === false && r2b.emit === false && s.suppressed === 3 && s.pendingChange === false);
    const r2c = step(s, 7000, kA); s = r2c.state;
    check('R9 严格 >5s 才聚合一条并带 (+N)（1s 拍下每 6s 一条）',
      r2c.emit === true && r2c.changed === false && r2c.suppressed === 3, JSON.stringify(r2c));
    // 边界：恰好 5000ms 不记，5001ms 记（1s 拍不产生 5001，但语义必须如此）
    const edge0 = { at: 1000, key: kA, suppressed: 0, pendingChange: false };
    const edgeAt5000 = step(edge0, 6000, kA);
    const edgeAt5001 = step(edge0, 6001, kA);
    check('R9 间隔边界：gap=5000 不记、gap=5001 记（严格大于 5s）',
      edgeAt5000.emit === false && edgeAt5001.emit === true && edgeAt5001.suppressed === 0,
      'gap5000.emit=' + edgeAt5000.emit + ' gap5001.emit=' + edgeAt5001.emit);
    const r3 = step(s, 8000, kB); s = r3.state;
    const r4 = step(s, 8500, kB); s = r4.state;
    check('R9 窗口内有意义状态变化 → 不提前发，延迟到窗口满并收进 seen 去重',
      r3.emit === false && r4.emit === false && s.pendingChange === true && s.suppressed === 2
      && Array.isArray(s.seen) && s.seen.length === 1 && s.seen[0] === kB);
    const r5 = step(s, 12000, kB); s = r5.state;
    check('R9 窗口内变化不绕过间隔：gap=5000 仍抑制，变化延迟到下一发拍',
      r5.emit === false && s.suppressed === 3 && s.pendingChange === true, JSON.stringify(r5));
    const r5b = step(s, 13000, kB); s = r5b.state;
    check('R9 变化窗口满即记（changed=true、transient 带中间 key、带上被合并的拍数）',
      r5b.emit === true && r5b.changed === true && r5b.suppressed === 3
      && Array.isArray(r5b.transient) && r5b.transient.includes(kB), JSON.stringify(r5b));
    const r6 = step(s, 19000, kC);
    check('R9 距上条 >5s 时状态变化立即记（changed=true，本拍不合并）',
      r6.emit === true && r6.changed === true && r6.suppressed === 0, JSON.stringify(r6));
    const back = step({ at: 10000, key: kA, suppressed: 0, pendingChange: false }, 9000, kA);
    check('R9 时钟回拨（gap<0）不卡死：照样发并重置窗口', back.emit === true, JSON.stringify(back));
    // 旧 state 形状没有 seen：按空历史兼容（窗口可正常推进/发出，不因缺字段抛错）。
    const legacyS = { at: 10000, key: kA, suppressed: 2, pendingChange: true };
    const legacySuppress = step(legacyS, 12000, kA);
    const legacyEmit = step(legacySuppress.state, 17000, kA);
    check('R9 旧状态缺 seen 兼容：旧 pendingChange=true 仍记 changed，transient 为空不抛错',
      legacySuppress.emit === false && legacySuppress.state.suppressed === 3
      && legacyEmit.emit === true && legacyEmit.changed === true
      && Array.isArray(legacyEmit.transient) && legacyEmit.transient.length === 0,
      JSON.stringify(legacyEmit));
    const simulate = (keyAt) => {
      let st = undefined;
      let emits = 0;
      for (let i = 1; i <= 3600; i++) { // 1h、每秒一拍（虚拟时钟从 1s 起，真实 Date.now() 恒 > 0）
        const r = step(st, i * 1000, keyAt(i));
        st = r.state;
        if (r.emit) emits++;
      }
      return emits;
    };
    const r9RateOk = (emits) => emits < 720;
    const stableEmits = simulate(() => kA);
    const thrashEmits = simulate((i) => (i % 2 ? kB : kA));
    check('R9 1h 稳定态 tick = 600 条且严格 <720（5s 下限 + 1s 拍 ⇒ 每 6s 一条；旧行为 3600/h）',
      stableEmits === 600 && r9RateOk(stableEmits), 'emits=' + stableEmits);
    check('R9 1h 高频变化（每拍改 key）同样 = 600 条且严格 <720（变化不绕过间隔）',
      thrashEmits === 600 && r9RateOk(thrashEmits), 'emits=' + thrashEmits);
    check('R9 negative control：旧行为每拍一条（3600 条/小时）⇒ 速率判据判红；恰好 720/h 也不通过',
      !r9RateOk(3600) && !r9RateOk(720));
    // 接线行为：直接跑带闸的整段（if 头 + 块体；stub document/Date/liveLog/liveStateBrief + 真实聚合函数）
    if (tickBlock && tickGateBlock) {
      const calls = [];
      const clock = { now: 1000 };
      const doc = { hidden: false };
      let brief = 'playing=1 hidden=0';
      let verboseEnabled = true;
      let briefCalls = 0;
      let keyCalls = 0;
      let stepCalls = 0;
      const watch = { tickLog: { at: 0, key: '', suppressed: 0, pendingChange: false },
        firstFrame: true, stall: 0, heldPaused: 0, loadingTicks: 0, softRender: false, payload: { served: 3 } };
      const runTick = new Function('document', 'Date', 'watch', 'stats', 'alive', 'liveLog', 'liveStateBrief',
        'liveTickLogKey', 'liveTickLogStep', 'liveDiagVerbose', tickGateBlock);
      const countedKey = (...args) => { keyCalls += 1; return key(...args); };
      const countedStep = (...args) => { stepCalls += 1; return step(...args); };
      const beatTick = (now, hidden, opts) => {
        clock.now = now; doc.hidden = hidden;
        const aliveNow = opts && typeof opts.alive === 'boolean' ? opts.alive : true;
        runTick(doc, { now: () => clock.now }, watch, { fps: 6, running: true }, aliveNow,
          (tag, detail, lvl, vo) => calls.push({ tag, detail: typeof detail === 'function' ? detail() : detail, lvl, vo }),
          () => { briefCalls += 1; return brief; }, countedKey, countedStep, () => verboseEnabled);
      };
      for (let t = 1000; t <= 6000; t += 1000) beatTick(t, false);
      check('R9 行为：6 拍（1s 间隔）只记 1 条 tick（首拍；6000 那拍 gap=5000 仍抑制）',
        calls.length === 1 && calls[0].tag === 'tick', 'calls=' + calls.length);
      beatTick(7000, false);
      check('R9 行为：第 7 拍（距首条 6s）聚合发一条并带 (+5) 合并拍数（含 6000 那拍）',
        calls.length === 2 && / \(\+5\)$/.test(calls[1].detail),
        'calls=' + calls.length + ' last=' + (calls[1] ? calls[1].detail : '-'));
      brief = 'playing=0 hold=1';
      for (let t = 8000; t <= 12000; t += 1000) beatTick(t, false);
      check('R9 行为：状态变化后仍不绕过间隔（8000..12000 五拍均抑制，仍 2 条）',
        calls.length === 2, 'calls=' + calls.length);
      beatTick(13000, false);
      check('R9 行为：满足间隔后变化立即带最新状态值发出（带 (+5)）',
        calls.length === 3 && calls[2].detail.includes('playing=0 hold=1') && / \(\+5\)$/.test(calls[2].detail),
        calls[2] ? calls[2].detail : '-');
      beatTick(19000, true); beatTick(20000, true); beatTick(21000, true);
      check('R9 行为：document.hidden 期间零条 tick（hidden 闸不被聚合绕过；若未隐藏 19000 该发）', calls.length === 3,
        'calls=' + calls.length + ' last=' + (calls[calls.length - 1] ? calls[calls.length - 1].detail : '-'));
      beatTick(22000, false);
      check('R9 行为：恢复可见后（距上条 >5s）立即恢复记录', calls.length === 4);
      // 瞬态回归：alive=false 两拍后恢复 true；下一次 emit 主行仍为最新 alive=true，
      // 但必须带 changed=1 + transient=[...alive=0...]，且没有原始 \u0001。
      beatTick(23000, false);
      beatTick(24000, false, { alive: false });
      beatTick(25000, false, { alive: false });
      beatTick(26000, false);
      beatTick(27000, false);
      beatTick(28000, false);
      const transientCall = calls[4];
      check('R9 行为：alive 两拍 false 后恢复，emit 主行最新 alive=true 且保留 transient 历史',
        calls.length === 5 && transientCall && transientCall.tag === 'tick'
        && transientCall.detail.includes('alive=true')
        && /(?:^| )changed=1(?: |$)/.test(transientCall.detail)
        && /transient=\[[^\]]*alive=0/.test(transientCall.detail)
        && / \(\+5\)$/.test(transientCall.detail)
        && !transientCall.detail.includes('\u0001'),
        transientCall ? transientCall.detail : '-');

      // verbose 关闭：每拍不得调用 liveStateBrief/liveTickLogKey/liveTickLogStep，状态不动；
      // 首次开启时 watch.tickLog.at 仍为 0 ⇒ 当拍立即记录，之后继续严格 >5s 节流。
      verboseEnabled = false;
      calls.length = 0; briefCalls = 0; keyCalls = 0; stepCalls = 0;
      watch.tickLog = { at: 0, key: '', suppressed: 0, pendingChange: false };
      brief = 'playing=1 hidden=0';
      for (let t = 29000; t <= 33000; t += 1000) beatTick(t, false);
      check('R9 行为：verbose 关闭时零日志、零 liveStateBrief/tickKey/step 调用，state.at 不动',
        calls.length === 0 && briefCalls === 0 && keyCalls === 0 && stepCalls === 0
        && watch.tickLog.at === 0,
        'calls=' + calls.length + ' brief=' + briefCalls + ' key=' + keyCalls
        + ' step=' + stepCalls + ' at=' + watch.tickLog.at);
      verboseEnabled = true;
      beatTick(34000, false);
      check('R9 行为：verbose 首次开启（state.at=0）当拍立即记一条',
        calls.length === 1 && briefCalls === 1 && keyCalls === 1 && stepCalls === 1
        && calls[0].tag === 'tick' && calls[0].detail.includes('alive=true')
        && !calls[0].detail.includes('(+'),
        calls[0] ? calls[0].detail : '-');
      for (let t = 35000; t <= 40000; t += 1000) beatTick(t, false);
      check('R9 行为：首次开启后仍严格 >5s，40000 那拍聚合 (+5)',
        calls.length === 2 && / \(\+5\)$/.test(calls[1].detail),
        calls[1] ? calls[1].detail : '-');
    }
  }
}

// ⚠️ 计数必须放在**所有** check 之后：R7/R8 曾写在它下面，导致这 11 条无论红绿都返回 0
// （审计意见 #535 抓到的假绿）。新增判据一律加在这行**上面**。
const failed = results.filter((r) => !r).length;

console.log('\n' + (failed ? 'LOGGING FAIL — ' + failed + ' check(s) failed' : 'ALL LOGGING CHECKS PASSED'));
process.exit(failed ? 1 : 0);
