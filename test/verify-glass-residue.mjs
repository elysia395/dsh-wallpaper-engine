#!/usr/bin/env node
/**
 * verify-glass-residue.mjs — 「玻璃行停用后的残留回收表」必须覆盖玻璃层自己撤的每一个名字。
 *
 * ── 为什么需要它（这条判据的来历）──────────────────────────────────────────────
 * 同一批名字被写在两处，而且两处**不在同一个 bundle 里**：
 *   · **真源** `packages/glass/src/glass-layer.js` 的 `disposeGlassLayer()` —— 玻璃层活着时，
 *     它在拆卸路径上撤哪些 `data-we-*` 属性与 `--we-*` 变量；
 *   · **副本** `src/client.js` 的 `GLASS_RESIDUE_ATTRS` / `GLASS_RESIDUE_SCOPED_ATTRS` /
 *     `GLASS_RESIDUE_VARS` —— 玻璃**行被停用**时那个 bundle 根本不求值，清理者与残留恰好
 *     在同一侧、谁也够不着谁，只能由永远加载的主包当回收站。
 * 副本没有判据就会漂。实测（2026-12-03 审计）：teardown 里已有的 6 个名字当时不在残留表里
 * （`data-we-composer-native` / `data-we-titlebar-anchor` / `--we-mask-strength` /
 * `--we-left-sidebar-fidelity` / `--we-hovercard-blur` / `--we-hovercard-alpha`），
 * 症状仍是那条老的：**关掉玻璃行后只有刷新页面才好**。
 *
 * ── 判据（双向，沿 teardown 注释里的「清理对称性」）────────────────────────────
 *   A) teardown ⊆ 残留表：teardown 撤的每个名字，残留表必须也有（漏 = 停用行后残留）；
 *   B) 残留表 ⊆ teardown：残留表不许留**已经没人写**的过期条目（过期 = 假覆盖，
 *      让人误以为清了其实那条规则永远不命中）。
 *
 * ── 扫描面边界 ────────────────────────────────────────────────────────────────
 * 只认 `disposeGlassLayer` 的函数体（`braceBody` 配平取整段，先剥注释 —— 这个函数体里
 * 到处是点名属性的说明文字，不剥就会把散文当成代码）：
 *   · `removeAttribute("…")` 的字面量实参 → 属性名；
 *   · 函数体里所有 `"--we-…"` 字面量 → 变量名（`removeProperty` 与 for-of 数组两种写法都覆盖）。
 * **不覆盖** `disposeGlassOptics()`：它按 seat 元素撤 `data-we-optics*`，残留表按 `document.body`
 * 回收，两者口径不同（不是一个回收面上的东西），那块归玻璃包自己的生命周期管。
 *
 * 跑法：node test/verify-glass-residue.mjs（在 `npm run verify` 链里，硬档）
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCheck, braceBody } from './tools/assert-harness.mjs';
import { stripComments } from './tools/js-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GLASS_LAYER = join(ROOT, 'packages', 'glass', 'src', 'glass-layer.js');
const CLIENT = join(ROOT, 'src', 'client.js');

const { check, stats } = createCheck();
const uniq = (xs) => [...new Set(xs)].sort();

/** 取 `const NAME = [ … ];` 的字面量表（先剥注释：表里每一行都带解释文字）。 */
function arrayOf(src, name) {
  const head = 'const ' + name + ' = [';
  const i = src.indexOf(head);
  if (i < 0) return null;
  const j = src.indexOf('];', i);
  if (j < 0) return null;
  return stripComments(src.slice(i + head.length, j));
}
/** 从一段源码里抠出匹配正则的字符串字面量内容（去引号、去重、有序）。 */
const literals = (text, re) => uniq((text.match(re) || []).map((m) => m.slice(1, -1)));
const ATTR_LIT = /"data-we-[a-zA-Z0-9-]+"/g;
const VAR_LIT = /"--we-[a-z0-9-]+"/g;

// ── 真源面 ────────────────────────────────────────────────────────────────────
const glassSrc = readFileSync(GLASS_LAYER, 'utf8');
const teardownSrc = braceBody(glassSrc, 'disposeGlassLayer');
check('真源可见：`disposeGlassLayer` 的函数体取到了（取不到 ⇒ 本判据会静默变空）',
  teardownSrc.length > 0, teardownSrc.length + ' chars');
const teardown = stripComments(teardownSrc);
const tAttrs = uniq((teardown.match(/removeAttribute\(\s*["'][a-zA-Z0-9-]+["']\s*\)/g) || [])
  .map((m) => m.replace(/^removeAttribute\(\s*["']/, '').replace(/["']\s*\)$/, '')));
const tVars = literals(teardown, VAR_LIT);

// 面不得静默变空。两条都是**地板**（"解析退化了就红"），不是精确条数 —— ADR-0017 D2：
// 会随代码漂的数值不进判据。地板取当前实测值再往下一档。
check('teardown 面扫到 ≥8 个属性（地板）', tAttrs.length >= 8, tAttrs.length + ' 个');
check('teardown 面扫到 ≥20 个变量（地板）', tVars.length >= 20, tVars.length + ' 个');

// ── 副本面 ────────────────────────────────────────────────────────────────────
const clientSrc = readFileSync(CLIENT, 'utf8');
const bodyAttrSrc = arrayOf(clientSrc, 'GLASS_RESIDUE_ATTRS');
const scopedAttrSrc = arrayOf(clientSrc, 'GLASS_RESIDUE_SCOPED_ATTRS');
const varSrc = arrayOf(clientSrc, 'GLASS_RESIDUE_VARS');
check('残留表三张都解析到了（body 属性 / 宿主元素属性 / body 变量）',
  Boolean(bodyAttrSrc && scopedAttrSrc && varSrc));
const rAttrs = uniq([...literals(bodyAttrSrc || '', ATTR_LIT), ...literals(scopedAttrSrc || '', ATTR_LIT)]);
const rVars = literals(varSrc || '', VAR_LIT);

// ── A) teardown ⊆ 残留表 ──────────────────────────────────────────────────────
const missingAttrs = tAttrs.filter((a) => !rAttrs.includes(a));
const missingVars = tVars.filter((v) => !rVars.includes(v));
check('A) teardown 撤的属性都在残留表里（漏一个 ⇒ 行停用后它留在页面上）',
  missingAttrs.length === 0, missingAttrs.join(' '));
check('A) teardown 撤的变量都在残留表里（漏一个 ⇒ 那条规则停用后照旧命中）',
  missingVars.length === 0, missingVars.join(' '));

// ── B) 残留表 ⊆ teardown ──────────────────────────────────────────────────────
const staleAttrs = rAttrs.filter((a) => !tAttrs.includes(a));
const staleVars = rVars.filter((v) => !tVars.includes(v));
check('B) 残留表没有已无人写的过期条目（过期 = 假覆盖）',
  staleAttrs.length === 0 && staleVars.length === 0, [...staleAttrs, ...staleVars].join(' '));

// ── 负对照：判据必须有牙 ───────────────────────────────────────────────────────
check('negative control: 真 teardown 面多编一个名字 ⇒ 判据变红',
  uniq(tAttrs.concat('data-we-not-in-teardown')).filter((a) => !rAttrs.includes(a)).length === 1);
check('negative control: 残留表少一个真名字 ⇒ 判据变红',
  tAttrs.filter((a) => !rAttrs.slice(1).includes(a)).length === 1);

console.log('');
if (stats.failed) {
  console.log('GLASS-RESIDUE CHECKS FAILED — ' + stats.failed + ' 条不合格');
  console.log('修法：以 packages/glass/src/glass-layer.js 的 disposeGlassLayer 为准，补齐 src/client.js 的'
    + ' GLASS_RESIDUE_ATTRS / GLASS_RESIDUE_SCOPED_ATTRS / GLASS_RESIDUE_VARS（body 属性进 body 表，'
    + '挂在宿主元素上的进 scoped 表）；已经没人写的名字删掉。');
  process.exit(1);
}
console.log('GLASS-RESIDUE CHECKS PASSED');
