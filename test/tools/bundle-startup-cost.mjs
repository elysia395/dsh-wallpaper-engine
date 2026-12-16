#!/usr/bin/env node
/**
 * bundle-startup-cost.mjs —— **客户端启动/解析成本计量**（手动工具，不进 `npm run verify` 链）。
 *
 * 回答的问题：**插件每次页面加载/重载，光"把 JS 读进来并编译"要多久、样式有多大？**
 * 关注的是"启动固定成本"与后续瘦身空间：各 bundle 体积、V8 编译时间、主包里最大的内联模块、
 * 注入 CSS 的规则数 / `backdrop-filter` / `:has()` / `var()` 规模。
 *
 * 边界：
 *   · 编译时间是 **Node / V8** 量级，浏览器同数量级但不等价（还有执行、React 挂载、样式重算）；
 *   · 默认量的是"惰性编译"（只预解析顶层）；`--no-lazy` 传进 node 时量**全量编译**：
 *       node --no-lazy test/tools/bundle-startup-cost.mjs
 *     两个数一起看才完整：全量编译 ≈ 首次真正执行这个大工厂函数的代价。
 *   · CSS 数字来自**产物里的样式文本**（主包 + 玻璃包），不含运行时动态写入的变量。
 *
 * 用法：
 *   node test/tools/bundle-startup-cost.mjs
 *   node test/tools/bundle-startup-cost.mjs --json
 *   node --no-lazy test/tools/bundle-startup-cost.mjs --top 20
 *
 * 退出码：0 = 拿到结果；2 = 产物缺失（先 `npm run build`）。
 */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { stripCssComments } from './css-text.mjs';

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('用法: node [--no-lazy] test/tools/bundle-startup-cost.mjs [--top N] [--json]');
  process.exit(0);
}
const TOP = Math.max(1, Number(argOf('--top', '15')) || 15);
const AS_JSON = argv.includes('--json');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const fullCompile = process.execArgv.includes('--no-lazy');

const BUNDLES = [
  'lib/client.js',
  'packages/glass/lib/client.glass.js',
  'packages/composer-mascots/lib/client.composer-mascots.js',
  'packages/seasonal/lib/client.seasonal.js',
  'packages/parallax/lib/client.parallax.js',
  'packages/fonts/lib/client.fonts.js',
  'packages/media-bridge/lib/client.media-bridge.js',
  'packages/fx/lib/client.fx.js',
];

const report = { fullCompile, bundles: [], inlineTop: [], css: null };
let totalBytes = 0;
for (const rel of BUNDLES) {
  let src;
  try {
    src = readFileSync(resolve(ROOT, rel), 'utf8');
  } catch {
    console.error('产物缺失：' + rel + '（先 npm run build）');
    process.exit(2);
  }
  const bytes = statSync(resolve(ROOT, rel)).size;
  totalBytes += bytes;
  const t0 = process.hrtime.bigint();
  new vm.Script(src, { filename: rel });
  const compileMs = Number(process.hrtime.bigint() - t0) / 1e6;
  report.bundles.push({ file: rel, bytes, compileMs: Number(compileMs.toFixed(1)) });
}

// 主包按「内联模块」marker 切分，列出体积最大的几个（懒加载/拆分候选）
const main = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8');
const marks = [...main.matchAll(/── 内联模块：([^ ]+) ——/g)].map((m) => ({ name: m[1], idx: m.index }));
if (marks.length) {
  marks.push({ name: '（src/client.js 正文）', idx: main.length });
  const rows = [];
  for (let i = 0; i < marks.length - 1; i++) rows.push({ name: marks[i].name, chars: marks[i + 1].idx - marks[i].idx });
  rows.sort((a, b) => b.chars - a.chars);
  report.inlineTop = rows.slice(0, TOP).map((r) => ({ name: r.name, kb: Number((r.chars / 1024).toFixed(1)) }));
}

// 注入 CSS 规模与特征（主包 + 玻璃包），注释先剥掉再计数，避免把说明文字算进来。
try {
  const { cssBodyOf } = await import(pathToFileURL(resolve(ROOT, 'test/tools/src-scope.mjs')).href);
  const glass = readFileSync(resolve(ROOT, 'packages/glass/lib/client.glass.js'), 'utf8');
  const css = stripCssComments(cssBodyOf(main + glass));
  const count = (re) => (css.match(re) || []).length;
  const bfRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /backdrop-filter\s*:/.test(m[2]));
  report.css = {
    chars: css.length,
    rules: (css.match(/\}/g) || []).length,
    backdropFilter: count(/backdrop-filter\s*:/g),
    backdropFilterRules: bfRules.length,
    backdropFilterLargeAreaRules: bfRules.filter((m) => /inset\s*:\s*0|100vw|100vh|position\s*:\s*fixed/.test(m[2])).length,
    filter: count(/(?:^|[;{}]\s*)filter\s*:/g),
    willChange: count(/will-change\s*:/g),
    positionFixed: count(/position\s*:\s*fixed/g),
    has: count(/:has\(/g),
    important: count(/!important/g),
    varUses: count(/var\(--/g),
  };
} catch (err) {
  report.css = { error: String((err && err.message) || err) };
}

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log('模式：' + (fullCompile ? '--no-lazy（全量编译：工厂函数体也被编译）' : '惰性编译（只预解析顶层；要全量请用 node --no-lazy）'));
console.log('');
console.log('bundle'.padEnd(46) + 'bytes'.padStart(12) + 'compile'.padStart(12));
for (const b of report.bundles) {
  console.log(b.file.padEnd(46) + String(b.bytes).padStart(12) + (b.compileMs + 'ms').padStart(12));
}
console.log('合计'.padEnd(44) + String(totalBytes).padStart(12) + '≈ ' + (totalBytes / 1048576).toFixed(2) + 'MB');
console.log('');
console.log('主包内联模块 Top ' + TOP + '（按字符数；懒加载/拆分候选）：');
for (const r of report.inlineTop) console.log('  ' + String(r.kb).padStart(7) + 'KB  ' + r.name);
console.log('');
if (report.css && !report.css.error) {
  const c = report.css;
  console.log('注入 CSS（主包 + 玻璃包，已剥注释）：');
  console.log('  ' + (c.chars / 1024).toFixed(1) + 'KB / ~' + c.rules + ' 条规则');
  console.log('  backdrop-filter 声明 ' + c.backdropFilter + '（其中 ' + c.backdropFilterRules + ' 条规则，含大面积规则 '
    + c.backdropFilterLargeAreaRules + ' 条）· filter ' + c.filter + ' · will-change ' + c.willChange
    + ' · position:fixed ' + c.positionFixed);
  console.log('  :has() ' + c.has + ' 处 · !important ' + c.important + ' 处 · var(--) ' + c.varUses + ' 次');
} else if (report.css) {
  console.log('CSS 统计失败：' + report.css.error);
}
console.log('');
console.log('注：编译时间是 Node/V8 量级；浏览器还要叠加执行、React 挂载、样式计算与首帧合成。');
