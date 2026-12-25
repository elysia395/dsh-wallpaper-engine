/**
 * 皮肤中心互操作（dsh-skins）契约：只读信号、单腿观察、整族让路、复位滞回与主题维度。
 *
 * 从 test/verify-client.mjs 原样搬出（仅调整相对路径深度）；含一条动态 import，入口为 async。
 * 由 verify-client 在原位置 await 调用。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripComments } from './js-text.mjs';
import { clientText } from './src-scope.mjs';

export async function runSkinCenterInteropChecks() {
  const check = (ok, message) => assert.ok(ok, message);
// ── 皮肤中心互操作：皮肤在台上 ⇒ 我方整族退场（壁纸 + 玻璃门控）────────────────
// 判据四件：① 单腿信号（DOM 观察；轮询腿与对方路由依赖随 dsh-skins#49 契约落定整体删除）；
// ② 只读对方（绝不写它的标记）；③ 退场在玻璃三层门控点都生效、复位带滞回、手动重选立刻退；
// ④ 复位按记忆且不抢用户新选择。
{
  // 取文口径：客户端正文族 —— 皮肤互操作的 ctx.effect 挂载点在 apply() 里，自 2026-11-28
  // 起住 src/client/plugin-apply.js。
  const clientSrc = clientText();
  const glassSrc = readFileSync(new URL('../../packages/glass/src/glass.js', import.meta.url), 'utf8');
  // ADR-0016 第三刀：effects 的玻璃段随玻璃层出户 ⇒ 门控判据读 glass-layer 源码。
  const glassLayerSrc = readFileSync(new URL('../../packages/glass/src/glass-layer.js', import.meta.url), 'utf8');
  const mediaSrc = readFileSync(new URL('../../src/media-prep.js', import.meta.url), 'utf8');
  // ① 单腿：只观察对方的公开标记。轮询（GET /api/skin-center/v2/active）在对方的显式动作
  //    契约（dsh-skins#49：试穿/应用/重复应用都写 html[data-dsh-skin]）落地后不该再回来。
  //    ⚠️ 判据只看**代码**（剥注释）：文件头注释里会写这条路由的历史，字面量匹配会误伤。
  const clientCode = stripComments(clientSrc);
  check(/attributeFilter: \["data-dsh-skin"\]/.test(clientSrc),
    '互操作：DOM 那条腿必须只观察对方的 data-dsh-skin');
  check(!clientCode.includes('skin-center/v2/active') && !clientCode.includes('SKIN_ACTIVE_URL'),
    '互操作：轮询腿与对方路由的依赖必须已删除（信号契约落地后不再需要）');
  check(clientSrc.includes('ctx.effect(() => installSkinInterop()'),
    '互操作：观察器必须随 fiber 挂载（卸载即摘）');
  // 装入瞬间只认领现状、不当作动作：启动期 enter→清壁纸→设置合并复活→exit 的抖动会把用户的
  // 壁纸选择抹掉（实测刷新闪烁的放大器）。判据钉死"认领"分支且 install 里不再有 enter；
  // 认领的记忆从**盘上落的那份**拿（enter 写的两枚键），没落过盘才退回空记忆。
  check(/skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/.test(clientSrc)
    && /rotationEnabled: rid \? selection\.skinYieldRestoreRotation === true : selection\.rotationEnabled === true/.test(clientSrc)
    && /reportClientDiag\("skin-yield", "adopt · install\/dom"\)/.test(clientSrc),
    '互操作：install 腿必须只"认领"（id 为空且皮肤在台上；记忆从盘上落的那份拿），不新建退场');
  const installBody = clientSrc.slice(clientSrc.indexOf('function installSkinInterop()'), clientSrc.indexOf('function installSkinInterop()') + 2200);
  check(!/enterSkinYield\(/.test(installBody) && /adopt · install\/dom/.test(installBody),
    '互操作：install 路径不许再调 enterSkinYield（启动不是用户动作）');
  // ①a 启动竞态判据：壁纸腿要"过一拍仍在台上 + 标记在场"（对方的运行时会在我们的标记之前
  //     先按持久化选择上妆；把它当动作 ⇒ 有壁纸时刷新掉壁纸），设置在途（!loaded）一律不算。
  //     无壁纸腿也要进 —— 玻璃与壁纸正交（data-we-glass-page 恒挂），无壁纸用户中途试穿 /
  //     应用皮肤也得摘玻璃（安装期的 adopt 只管启动那一拍，这条腿管中途上台）。
  check(/function scheduleSkinYieldEnter\(/.test(clientSrc)
    && /if \(!document\.documentElement\.hasAttribute\("data-dsh-skin"\)\) return;/.test(clientSrc)
    && /const wallMarkerOn = !!\(document\.body && document\.body\.hasAttribute\("data-we-wallpaper"\)\);/.test(clientSrc)
    && /if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(clientSrc)
    && /enterSkinYield\(reason \+ "\/dom"\)/.test(clientSrc)
    && /SKIN_YIELD_ENTER_GRACE_MS = \d+/.test(clientSrc),
    '互操作：退场要"过一拍仍在 + 我方在台上（壁纸在台，或无壁纸且设置已就位）"才执行（竞态不许清壁纸；无壁纸也要摘玻璃）');
  // ①b 跨插件读契约（dsh-skins 的首屏预判，issue #51）：对方在出文档之前同步读
  //     `<DSH_WE_DATA_DIR || ~/.dsh-wallpaper-engine>/config.json` 的 `settings.id`
  //     （非空 ⇒ 首帧不画皮肤）。路径 / 环境变量名 / 键名是**双边契约**，单方面改动会把
  //     首帧预判打回"皮肤先闪一下"。
  // 数据目录内核已纯搬移到 lib/kernel/data-dir.js（P0 库化）⇒ 读取面 = 门面 + 该模块。
  const hostSrc = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8')
    + '\n' + readFileSync(new URL('../../lib/kernel/data-dir.js', import.meta.url), 'utf8');
  check(hostSrc.includes('process.env.DSH_WE_DATA_DIR')
    && hostSrc.includes("join(pluginDataDir(), 'config.json')"),
    '首屏预判契约：数据目录环境变量名与 config.json 路径不能被单方面改名');
  const schemaMod = await import(new URL('../../lib/settings-schema.js', import.meta.url).href);
  check(schemaMod.serializeSettings({ id: 'x' }).id === 'x',
    '首屏预判契约：settings.id 必须始终被序列化进持久化文件');
  check(schemaMod.serializeSettings({}).id === '',
    '首屏预判契约：没有选择时 settings.id 必须是空串（对方按"非空"判定壁纸在台）');
  // ② 只读纪律：绝不写对方的任何标记（一旦写了就会与对方的切换引擎打架）。
  check(!/setAttribute\(\s*["']data-dsh-skin["']/.test(clientSrc)
    && !/delete\s+document\.body\.dataset\.dshSkinCenter/.test(clientSrc),
    '互操作只读：不许写对方的 data-dsh-skin / data-dsh-skin-center');
  // ③ 退场在三处门控点都生效：glass 的整族摘除、玻璃层的两处（思考玻璃 / 侧栏跟随）。
  check(glassSrc.includes('data-we-sidebar-fullclear') && glassSrc.includes('skinYieldActive()'),
    '退场：glass 整族门控要有摘除路径');
  const yieldIdx = glassSrc.indexOf('skinYieldActive()');
  const pageGateIdx = glassSrc.indexOf('setAttribute("data-we-glass-page"');
  check(yieldIdx >= 0 && pageGateIdx > yieldIdx, '退场必须先于本函数挂任何玻璃面');
  check(/selection\.thinkingGlass && !selection\.thinkingNative && !skinYield/.test(glassLayerSrc),
    '退场：思考玻璃门控点要带让路守卫');
  check(/selection\.thinkingNative && !skinYield/.test(glassLayerSrc),
    '退场：原生挡门控点要带让路守卫（三挡的第二半，2026-10-06）');
  check(/selection\.sidebarGlass === true && selection\.sidebarFollowGlobal === true && !skinYield/.test(glassLayerSrc),
    '退场：侧栏跟随门控点要带让路守卫');
  // ③b 复位滞回：对方 refresh 会先摘标记再补回，瞬时摘不许直接复位（现场踩过 0.7s 抢回壁纸）。
  check(/function scheduleSkinYieldExit\(/.test(clientSrc)
    && /cancelSkinYieldExit\(\)/.test(clientSrc)
    && /SKIN_YIELD_EXIT_GRACE_MS = \d+/.test(clientSrc)
    && /if \(skinYielded\) scheduleSkinYieldExit\(reason\)/.test(clientSrc),
    '复位要有滞回（schedule/cancel + 宽限常量），瞬时摘标记不许直接复位');
  // ③c 手动重选壁纸 = 最新显式动作 ⇒ 立刻退让路，且不拿记忆里的旧 id 覆盖用户的新选择。
  check(/opts\.fromManual\s*&&\s*typeof skinYieldActive === "function" && skinYieldActive\(\)/.test(mediaSrc)
    && /exitSkinYield\("manual-pick", \{ skipRestore: true \}\)/.test(mediaSrc),
    '让路态里的手动重选要立刻退出让路（只认 fromManual）');
  check(/function exitSkinYield\(reason, opts\)/.test(clientSrc)
    && /if \(!skipRestore && !selection\.id && mem\.id\) \{/.test(clientSrc)
    && /applySelection\(mem\.id, \{ fromSkinRestore: true \}\)/.test(clientSrc),
    '手动重选退出时不许用记忆里的旧 id 覆盖用户的新选择（放回那次带 fromSkinRestore）');
  // ④ 复位：按记忆放回（在 exitSkinYield 里）；轮播必须一起按停；诊断行留痕。
  check(/if \(!skinYielded\) return;/.test(clientSrc)
    && clientSrc.includes('if (selection.rotationEnabled) setSetting("rotationEnabled", false)'),
    '退场：必须先按停轮播，否则空 id 会被 rotation 自动补位');
  check(clientSrc.includes('reportClientDiag("skin-yield"'),
    '退场 / 复位要留诊断行（skin-yield），否则现场无法回放是谁触发的');
  // ⑤ 让路记忆**落盘**（跨重启）：enter 落（skinYieldRestoreId / skinYieldRestoreRotation）、
  //    exit 消费即清、认领从盘上拿、启动复位按盘上放回（boot-restore 借 exit 的消费路径）。
  check(/setSetting\("skinYieldRestoreId", skinYieldMemory\.id\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreRotation", skinYieldMemory\.rotationEnabled\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreId", ""\);/.test(clientSrc)
    && /setSetting\("skinYieldRestoreRotation", false\);/.test(clientSrc)
    && /exitSkinYield\("boot-restore"\)/.test(clientSrc),
    '让路记忆要落盘（enter 落 / exit 清 / 认领与启动复位读盘），否则重启一次就丢');
  const noClear = clientSrc.replace('setSetting("skinYieldRestoreId", "");', '/* 漏清 */');
  check(!/setSetting\("skinYieldRestoreId", ""\);/.test(noClear),
    'negative control: 复位漏清落盘记忆即判红');
  // 负对照（喂**同一个**判据）：三处退化都必须判出；轮询腿被加回来也必须判出。
  const stripped = glassLayerSrc.replace(/&& !skinYield/g, '');
  check(!/selection\.thinkingGlass && !skinYield/.test(stripped)
    && !/selection\.sidebarGlass && selection\.sidebarFollowGlobal && !skinYield/.test(stripped),
    'negative control: 摘掉让路守卫即判红');
  const noHyst = clientSrc.replace('if (skinYielded) scheduleSkinYieldExit(reason);', 'if (skinYielded) exitSkinYield(reason + "/cleared");');
  check(!/if \(skinYielded\) scheduleSkinYieldExit\(reason\)/.test(noHyst),
    'negative control: 复位退回"立即 exit"即判红');
  const med = mediaSrc.replace('opts.fromManual', 'true');
  check(!/opts\.fromManual\s*&&\s*typeof skinYieldActive/.test(med),
    'negative control: 手动重选钩子改吃所有调用即判红');
  const noAdopt = clientSrc.replace(
    /skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/,
    'enterSkinYield("install/dom"); /*');
  check(!/skinYielded = true;\s*\n\s*skinYieldMemory = \{\s*\n\s*id: rid,/.test(noAdopt),
    'negative control: 认领分支退回 enter 即判红');
  const noStageGate = clientSrc.replace('if (!wallMarkerOn && (selection.id || !selection.loaded)) return;',
    '/* 去掉在台前提 */');
  check(!/if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(noStageGate),
    'negative control: 去掉"我方在台上"这个前提即判红');
  // 回退负对照：单腿旧条件（只认壁纸标记 ⇒ 无壁纸用户永远进不了让路）也必须判出。
  const oneLegRegress = clientSrc.replace(
    'if (!wallMarkerOn && (selection.id || !selection.loaded)) return;',
    'if (!(document.body && document.body.hasAttribute("data-we-wallpaper"))) return;');
  check(!/if \(!wallMarkerOn && \(selection\.id \|\| !selection\.loaded\)\) return;/.test(oneLegRegress),
    'negative control: 退回"只认壁纸标记"的单腿旧条件即判红');
  const noEnterHyst = clientSrc.replace('if (!document.documentElement.hasAttribute("data-dsh-skin")) return; // 瞬时翻转：已自纠',
    '/* 去掉瞬时翻转前提 */');
  check(!/if \(!document\.documentElement\.hasAttribute\("data-dsh-skin"\)\) return;/.test(noEnterHyst),
    'negative control: 去掉"过一拍仍在台上"这个前提即判红');
  const wrongPath = hostSrc.replace("join(pluginDataDir(), 'config.json')", "join(pluginDataDir(), 'config2.json')");
  check(!wrongPath.includes("join(pluginDataDir(), 'config.json')"),
    'negative control: 配置文件路径被改名即判红');
  check(schemaMod.serializeSettings({ id: '' }).id === '',
    'negative control: 空 id 不会被伪造成非空（对方据此判"壁纸在台"）');
  const revived = clientCode.replace('const SKIN_YIELD_EXIT_GRACE_MS',
    'const SKIN_ACTIVE_URL = "/api/skin-center/v2/active";\nconst SKIN_YIELD_EXIT_GRACE_MS');
  check(revived.includes('skin-center/v2/active'),
    'negative control: 判据能发现轮询腿被加回来（喂同一份剥注释源码）');
  // ⑥ 主题维度（用户口径：WE 在台时主题归 WE；退场把**改过的那份**放回；任何外部主题切换
  //    不硬覆盖回去）：清空路径放回、让路态整族不写、复位那次带 fromSkinRestore（让位标记
  //    不复位 —— 皮肤窗口里改过的主题不被放回打回）。行为面在 test/verify-theme-follow.mjs ⑧。
  const themeSrc = readFileSync(new URL('../../src/theme-follow.js', import.meta.url), 'utf8');
  check(mediaSrc.includes('themeFollowRelease();')
    && /themeFollowOnWallpaper\(selection, \{ fromSkinRestore: !!\(opts && opts\.fromSkinRestore\) \}\);/.test(mediaSrc),
    '主题维度：清空路径要放回、评估要透传"皮肤放回"标志（src/media-prep.js）');
  check(clientSrc.includes('applySelection(mem.id, { fromSkinRestore: true });'),
    '主题维度：皮肤退场放回壁纸时带 fromSkinRestore（src/client.js）');
  check((themeSrc.match(/\|\| themeFollowSkinYielded\(\)\)|if \(themeFollowSkinYielded\(\)\)/g) || []).length === 5,
    '主题维度：评估 / 写 / 图源 / 两条帧腿共 5 处写入口都要带皮肤让路门');
  check(/function themeFollowRelease\(\)/.test(themeSrc)
    && /if \(themeFollowYield\) return;/.test(themeSrc)
    && /if \(current && current !== themeFollowWritten\) return;/.test(themeSrc),
    '主题维度：放回要带"别人接管过就不碰"的两层判据（让位标记 + 现值比对）');
  const noRelease = mediaSrc.replace('themeFollowRelease();', '/* 漏放回 */');
  check(!/themeFollowRelease\(\);/.test(noRelease), 'negative control: 清空路径漏放回即判红');
  const gateRe = /\|\| themeFollowSkinYielded\(\)\)|if \(themeFollowSkinYielded\(\)\)/g;
  const noThemeGate = themeSrc.replace(gateRe, '');
  check((noThemeGate.match(gateRe) || []).length !== 5,
    'negative control: 摘掉主题的皮肤让路门即判红');
  const stompBack = themeSrc.replace('if (current && current !== themeFollowWritten) return;', '/* 无脑放回 */');
  check(!/if \(current && current !== themeFollowWritten\) return;/.test(stompBack),
    'negative control: 放回变成无脑覆盖（不看现值）即判红');
}
}
