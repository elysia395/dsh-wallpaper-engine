/**
 * verify-glass-surfaces.mjs —— 「玻璃面登记表」守卫。
 *
 * 回答的边界问题：**插件到底接管了哪些玻璃面，以及每个面的参数档位是谁。**
 * 目的：先把**现状**钉成机器事实 —— 接管了哪些面、每个面的参数档位是谁。
 * 没有这份基线，任何重构都无从判定"改坏了没有"。
 *
 * 为什么需要它（既有五个玻璃守卫都不回答这件事）：
 *   · `verify-readability` 管**可读性下限**（每个文字面必须带面纱）；
 *   · `verify-glass-compositing` 管**画像与载体**（哪些规则能画 backdrop-filter）；
 *   · `verify-host-paint-scope` 管**绘制范围与拖拽**；
 *   · `verify-softrender` 管软件光栅器回退；
 *   · `verify-theme-layer` 管主题令牌层。
 *   它们都**不**回答"有几个玻璃面、每个面吃哪一套参数"。于是新增一个玻璃面时，
 *   没有任何判据知道它该归哪一档 —— 它会**静默**继承全局（或静默读私有值），
 *   而重构期间这正是最容易漂的东西。
 *
 * 口径（三条判据，都读产物 `lib/client.js`，与其余守卫同源）：
 *
 *   ① **登记面必须真实存在** —— 每条登记的锚点都得在样式表里找得到（或显式标为
 *      `pending`，即"还没实现、登记在先"）。防"改名 / 删段之后登记表还在"。
 *
 *   ② **没有未登记的玻璃面** —— 从产物里**枚举**所有真正画玻璃的载体，取它们依赖的
 *      宿主锚点，再看每个锚点有没有被某条登记认领。防"新增一个宿主锚点面，谁都不知道"。
 *      枚举时排除**状态标记**（`data-sidebar-right-open` 这类"开/关态"属性）与
 *      **模式标记**（`data-ds-dark-theme`）—— 它们标记的是状态，不是"一个面"。
 *
 *   ③ **档位声明与私有变量组一致** —— 每个声明了私有变量组的面，其组内每个变量都
 *      必须真的被样式表消费（防"声明了却没接线"）；声明 `global` 的面不得出现在私有
 *      变量组里（防"声称继承、实际读私有值"）；私有变量组不得跨面重复声明。
 *
 *      ⚠️ 本判据**不**按"CSS 规则 → 面"归属变量：像对话栏那一组（`--we-chat-*`）是在
 *      `body[data-we-glass-page]` 块里**按令牌**覆盖的，不按面分组 —— 靠规则头归属它
 *      会得出错误的"没接线"。它的**作用域**由 `verify-readability` 的 F2c 负责
 *      （chat 对恰好 4 处消费），本守卫不重复那条判据。
 *
 * 每条判据都配**负对照**（合成输入喂给**同一个**判据函数），并断言**覆盖面地板**
 * （枚举非空），否则解析器一旦静默返回空表，正断言会变成空对空。
 *
 * Usage: node test/verify-glass-surfaces.mjs [path-to-client-bundle]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// 共享实现（`new Function` 装入源码文本前必须先剥掉 `export { … }`）——别在这里再抄一份正则。
import { stripExportBlocks } from './tools/js-text.mjs';
// 刀3：样式族取文（8 个域模板 + 组装点）——源码侧用 styleText()，产物侧用 cssBodyOf()。
import { styleText, cssBodyOf, cssPartsOf, panelText, liveText, parseInlineModules, clientText } from './tools/src-scope.mjs';
// 可读性下限常量（ADR-0016 第四刀起随玻璃 CSS 出户）的唯一读法：match 失败即 throw，不返回 NaN。
import { readabilityFloors } from './tools/readability-floors.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = (process.argv[2] && !process.argv[2].startsWith('--'))
  ? process.argv[2]
  : join(ROOT, 'lib', 'client.js');

let failed = 0;
import { checkWithFail } from './tools/assert-harness.mjs';
const check = checkWithFail(() => { failed++; });

// ── 登记表 ───────────────────────────────────────────────────────────────────
// 每个玻璃面一行。`anchors` 是它依赖的宿主锚点；`tier` 是它的参数档位。
//
// ⚠️ 这张表是**唯一需要人改的清单** —— 新增一个玻璃面时在这里加一条，守卫会告诉你
//    该面的锚点是否真实、是否与档位声明自洽。档位语义：
//      · 'global'  —— 该面**继承全局**釉层参数（重构的目标形态）
//      · 'private' —— 该面**有独立控制**，读自己的私有变量（组见 PRIVATE_VARS）
//    `pending: true` = 登记在先、实现在后（锚点还不该存在）。
//    `why` 在档位不是 `global` 或标了 `pending` 时必填。
const SURFACES = [
  { id: 'conversation-composer', label: '输入卡片', anchors: ['[data-composer-card]'], tier: 'global' },
  // ── 「玻璃 UI」的子项面（用户口径：`settingsWindow` / `conversation` / `floaters`）──
  // 这些面名与「玻璃 UI」的子项**同名**，所以必须登记在册：
  // 第 ④ 组拿注册表的 `params` 与 `glassValue(面, 参数, …)` 的调用点逐参数对账，面名对不上就会被判出。
  // ⚠️ 这三个是**同名于 UI 子项**的面：`conversation` 已有自己的 `--we-chat-*` 变量族
  //    （所以 tier=private，见上面 conversation-bubbles 的说明）；`settingsWindow` 与
  //    `floaters` 目前仍读全局那套（tier=global），**接线尚未完成** —— 见各自的 why。
  {
    id: 'glass-child-conversation', label: '对话框玻璃（子项）', anchors: ['[data-composer-card]'], tier: 'private',
    why: '子项面名与「消息气泡」这个渲染面**共用同一族 --we-chat-* 变量**：上游为对话栏框架'
      + '单独拆了一把尺，子项只是把它接到"独立配置"这个开关上。所以它是 private。',
  },
  {
    id: 'glass-child-settings-window', label: '设置窗口玻璃（子项）', anchors: ['[data-slot="settings.section"]'], tier: 'private',
    why: 'W2 起**已接线**：`glass.js` 写 `--we-settings-window-blur` / `-alpha`，样式表读'
      + '`var(--we-settings-window-<x>, <全局>)`（产物里各 2 处 var() 消费）。'
      + '⚠️ 这里原先写的是"接线未完成"且档位 `global` —— 那条 why 在 W2 之后**已过期**，本次按事实改判 private。',
  },
  {
    id: 'glass-child-floaters', label: '浮层玻璃（子项）', anchors: ['.we-update-notice', '.we-repo-panel--open', '[data-install-registry]'], tier: 'private',
    why: '同 `settingsWindow`：W4 起**已接线**（`--we-floaters-blur` / `-alpha`，产物里 4 处 var() 消费）'
      + '⇒ 原 why 的"接线未完成"过期，改判 private。'
      + ' 2026-10 追加入 `[data-install-registry]`：宿主 plugin-manager 的「插件源」注册表浮层'
      + '（issue #156②，宿主自己 portal 到 body、本身不带 backdrop-filter）也归这一子项，读同一条'
      + ' `--we-floaters-blur` ⇒ 与上面两个自有浮层同档，故并进本行而不是新开一条。',
  },
  {
    id: 'hover-card', label: '悬停卡玻璃（子项）',
    anchors: ['[role="dialog"]:not([class*="_dialog"])'], tier: 'private',
    why: 'v1.4.x 新增面：宿主自己 portal 出来的 HoverCard（git 提交行悬停详情等）画在'
      + ' `div[role="dialog"] > div` 上，底色读 `--dsw-alias-bg-overlay`、本身不带霜 ⇒ 之前只看到'
      + '"随玻璃保真度变色的纯色板"。`glass.js` 写 `--we-hovercard-alpha` / `-blur`，样式表那条'
      + '规则读同两个变量 ⇒ 与其余子项同档 private。',
  },
  {
    id: 'conversation-bubbles', label: '消息气泡', anchors: ['[class*="_bubble_"]', '[data-message-bubble]'], tier: 'private',
    why: '上游为「对话栏框架」单独拆了一把保真度尺（--we-chat-*），作用点是**令牌**（气泡 / 输入卡的'
      + '--dsw-specific-* 声明）而不是元素规则，因此它的消费点按令牌归属，见 PRIVATE_VARS 的注释。'
      + '这是既有事实，重构时按 P2 迁移。',
  },
  {
    id: 'conversation-tool-popups', label: '工具弹卡（提问 / 计划评审 / 权限审批）',
    anchors: ['[data-question-key]', '[data-plan-review-key]', '[data-approval-key]'], tier: 'global',
  },
  {
    id: 'goal-bar', label: '顶部任务横幅（GoalBar）',
    anchors: ['[data-goal-bar]'], tier: 'global',
    why: '宿主 GoalBar 的 .bar::before 自带菜单材质（--dsw-specific-menu + --dsw-menu-backdrop-filter）'
      + '—— 本仓只接管它的**底色令牌**为玻璃配方（读全局可读性变量 --we-readability-*），'
      + '不碰它的霜（㉒b 同口径）。玻璃档（外圆 / 内圆）起效，浅色 / 深色 / fallback 不生效。'
      + 'tier=global 因为读的是全局那对可读性地板（不是 --we-chat-* 对话栏专对）。',
  },
  {
    id: 'conversation-thinking-trigger', label: '轮次触发回执',
    anchors: ['[data-turn-trigger]'], tier: 'private',
    why: '宿主把它画成不透明代码块底色（锚点已核实：DSH 的 TurnTriggerNodeView 渲染 `section[data-turn-trigger]`，'
      + '且给它**专属底色令牌** `--dsw-alias-turn-trigger-bg` / `-hover`）。本仓的接法 = **接管那两个令牌**'
      + '（含 hover 档）+ 在锚点元素上加模糊载体，见 styles.js「轮次触发回执」那一节。'
      + '⚠️ 它现在是**可独立配置的面**：「触发回执玻璃·独立配置」（注册表 id `thinkingTrigger`，'
      + '参数 transparency / blur）⇒ `glass.js` 写 `--we-thinking-trigger-blur` / `-alpha` 两个私有变量 ⇒ 档位 private。'
      + '⚠️ v1.3.0 追版收敛（本面**兑现了上游登记的 pending 面**）：上游 #134 给同一锚点的口径是'
      + '「与推理面一起清底 + 无霜」，门是 `data-we-thinking-glass`（默认关）。本次两条线合并为'
      + '**共用同一道门、本面从"清底"那一组里摘出来**（它吃玻璃而不是变透明）⇒ 关着开关时本面的'
      + '令牌接管与模糊都不生效（= 逐字节现状），开着时才吃玻璃。面板行也随之只在开关打开时渲染。',
  },
  {
    id: 'conversation-capsule-bars', label: '胶囊按钮与微条',
    anchors: ['[data-conversation-scroll]'], tier: 'private',
    why: '胶囊玻璃作用在滚动条拇指、新会话按钮、加载更早、回到底部。当前宿主的「加载更早」不再有'
      + ' `data-vlln-load-older`，实际锚点是 `[data-conversation-scroll] [class*="_older"] button`；'
      + '「回到底部」也以 `[data-conversation-scroll]` 为稳定祖先（`[data-slot="conversation.view"]` 仅作兼容）。'
      + '新会话按钮在侧栏 `[data-slot="sidebar"]` 的 `_newSessionRow` 内。',
  },
  {
    id: 'left-sidebar-override', label: '左侧栏液态玻璃',
    anchors: ['[data-slot="sidebar"]'], tier: 'private',
    // W3 起它接了自己的按面变量（`--we-left-sidebar-blur` / `-alpha`，CSS 读
    // `var(--we-left-sidebar-<x>, <全局>)`）⇒ 档位 private 并登记进 PRIVATE_VARS
    // （⚠️ 原先标 `global` 是过期的：那两个前缀在产物 CSS 里各有 2 处 var() 消费）。
    // ⚠️ 标签在 v1.3.0 追版时随上游改名（「左侧栏覆盖」→「左侧栏液态玻璃」）——
    //    它管的是**宿主原生左栏**，与 dsh-better-sidebar 那套「侧栏液态玻璃」分工不同
    //    （见 schema 里 leftSidebarGlass 的注释）。
    // ⚠️ 它的门控是**两个**：`leftSidebarGlass`（「左侧栏液态玻璃」本身）**且**
    //    `glassMode.leftSidebar === 'custom'`（耦合在它下面的那个独立配置开关；
    //    布尔表 `glassIndependent` 已在 v3 迁移里改名改形为 `glassMode`）。
    why: '乙类（背景还原）：它的"关"是恢复**背景**而不是恢复纯色，与其余"启用玻璃"方向相反，'
      + '因此不进「启用玻璃」系列 UI —— 见归档的 wip 文档 §2。W3 起模糊 / 透明度可逐面独立。',
  },
  {
    id: 'titlebar-override', label: '标题栏液态玻璃',
    // ⚠️ 锚点登记的是**宿主壳层自己的属性**，不是本插件的 body 门：
    //   data-windows-titlebar 只由壳层在 Windows Electron 形态写进 <html>
    //   （app.asar：AppFrame 的顶栏伪元素规则就是 [data-windows-titlebar] <frame>:before）。
    //   本插件的 body[data-we-titlebar-glass] 是开关门，不是面锚点。
    anchors: ['[data-windows-titlebar]'], tier: 'private',
    // 与左侧栏同构：接了自己的按面变量（--we-titlebar-blur / -alpha）。
    why: '乙类（背景还原）：关掉时恢复壳层自己的实心底色（--dsw-specific-sidebar-fill），'
      + '与左侧栏同一族；同样不进「启用玻璃」系列 UI。',
  },
  {
    id: 'settings-window', label: '设置窗口',
    anchors: ['[data-slot="settings.section"]'], tier: 'global',
    // ⚠️ P3 曾试过给它建"按面变量间接层"（那次尝试已撤回，原因见文件末尾 ⑤ 段）——
    //    所以它**没有**私有变量组；tier 仍标 private 只因它自带 `data-we-sidebar-glass` 门控。
    //    于是 ④ 组会要求"有接线才有声明"这条对得上（它现在既不声明也不接线）。
    //    将来若换一条路让它可独立，先在这里登记面名，④ 组会立刻要求接线。
  },
  {
    id: 'better-sidebar', label: 'dsh-better-sidebar 侧栏面板',
    // ⚠️ 只有 [data-dsh-better-sidebar]：表面所有权重构后 better-sidebar 的内部布局
    //    **刻意保留原生**（见 src/styles-sidebar.js 的「未知 better-sidebar 内部布局保留原生」），
    //    样式表里不再有 [data-dsh-panel] 规则头 ⇒ 把它登记成锚点就是"登记了没实现"。
    anchors: ['[data-dsh-better-sidebar]'], tier: 'private',
    // 两个配置面名：chrome 面板本身，以及它内部的"内容面"（编辑器 / 终端）。
    // 后者是同一个 CSS 面里的**子面** —— 它今天另有自己的透明度与底色键，
    // 所以在玻璃配置里也是一个可独立控制的条目。
    why: '既有事实：它有自己的一组旋钮（--we-sidebar-*），今天就是一套半独立配置 ——'
      + '见 wip 文档 §1.2 的三处同名不同实。按 P2 迁移为“默认开启独立控制”。',
  },
  {
    id: 'official-right-panel', label: '原生右栏面板',
    // [data-document-preview] = 宿主的「阅读文件页」（dsh-client-ui-sidebar-documentpreview 的
    // TextPreview 根节点，实测自 asar）。它长在原生右栏里、吃的是同一张内容面底板
    // （--we-content-surface-*）⇒ 归本面认领。
    // ⚠️ 之前它没有任何规则引用它 ⇒ 不在登记表里；本轮把「内容面透明度 / 内容面底色」
    //   接上去（用户口径："阅读文件页面的背景底色设置被删除了"）后，认领判据当场要求登记。
    anchors: ['[data-sidebar-right-panel]', '[data-document-preview]'], tier: 'private',
    why: '与 better-sidebar 共用同一组私有旋钮（--we-sidebar-*），故同档。'
      + '枚举时看到的 data-sidebar-right-open 是**开态标记**，不是独立的面。',
  },
  {
    id: 'plugin-floaters', label: '插件自身浮层（更新提示 / 壁纸仓库抽屉）',
    anchors: ['.we-update-notice', '.we-repo-panel--open'], tier: 'global',
  },
  {
    id: 'thinking-glass', label: '思考块液态玻璃（VCP 推理面）',
    // ⚠️ 合并 #134（扩展思考玻璃）：新增一批只在 `[data-we-thinking-glass]` 下生效的宿主锚点
    //（思考区/文件卡/工具结果/代码块/导航按钮…）—— 全部归本面认领；锚点清单取自
    // 合并后物化 CSS 的枚举输出（认领判据会双向核对）。
    anchors: ['[data-vcp-reasoning]', '[data-vcp-reasoning-body]', '[data-changed-files]', '[data-presented-file]', '[data-plan-card]', '[data-changes-hover-preview]', '[data-changes-preview-path]', '[data-chat-flow]', '[data-chat-flow-kind="context"]', '[data-vcp-rawhtml]', '[data-code-block-banner]', '[data-context-injection-body]', '[data-diff]', '[data-dsh-navbar]', '[data-vlln-load-older]', '[data-vlln-preview]', '[data-read]', '[data-terminal]', '[data-we-tool-bash]', '[data-search="matches"]', '[data-search="paths"]', '[data-slot="conversation.view"]', '[data-slot="tool.call.toolview"]', '[data-tool="glob"]', '[data-tool="grep"]', '[data-tool="read"]', '[data-tool="write"]', '[data-variant="others"]'], tier: 'global',
    // #531：`[data-sample="bash"]` 不再直接出现在 CSS 选择器里（`:has([data-sample="bash"])` 会
    // 让消息热路径整页子树失效）；它由 glass-hot-dom.js 镜像成 `[data-we-tool-bash]` 后匹配。
    // 这里登记镜像属性作为该面的规则锚点，宿主锚点仍在 glass-hot-dom.js 的扫描清单里。
    // PR #130 的面：门是 `data-we-thinking-glass`（默认关）。⚠️ v1.3.0 追版收敛后它**不再**
    // 认领 `[data-turn-trigger]`（那一条改由上面的 conversation-thinking-trigger 认领 ——
    // 触发条吃玻璃，本面只管推理区/文件卡/工具结果等的清底与玻璃）。
    // 它没有按面私有变量 —— 直接吃全局釉层变量 ⇒ tier global，不进 ④ 组接线对账。
    why: '轮次触发回执 / 推理面的玻璃化（默认关，保持黑底可读性）；合并 #132 时随登记表'
      + ' 补入，因为它的两个 vcp 锚点在 CSS 里已被玻璃声明引用而无人认领。',
  },
  {
    id: 'session-panel', label: '会话面板（右上角环境卡）', anchors: ['[data-session-panel]'], tier: 'global',
    why: '宿主内置会话面板根 <aside data-session-panel="docked|overlay"> 读 --dsw-alias-bg-layer-1（玻璃页已改写为配方）但自身无霜；按维护者口径只给这一面板补霜（#651），读全局 --we-blur/--we-saturate/--we-glass-brightness（tier global），不写专属私有变量也不新增子项开关。',
  },
];

/** 按面私有变量前缀（档位判据用）。**按面声明**，不从命名规律推断 —— 对话栏那一组
 *  叫 `--we-chat-*` 而不叫 `--we-conversation-*`，规律推不出来。
 *  键必须是 SURFACES 里 tier==='private' 的 id。
 *
 *  ⚠️ 只收**真的被 CSS 读到**的变量（本判据就是钉这件事的）。实测两次修正：
 *    · `--we-sidebar-alpha` **不在**下表：它在整份样式表里精确出现 1 次、且那次在注释里
 *      ——它只被 JS 用来算出 `--we-sidebar-sheen`，没有任何 CSS 消费者。真正的透明度接线
 *      点是 `--we-sidebar-tint`（由 alpha 派生）+ `--we-sidebar-sheen`。
 *    · 前缀按"完整 token 前缀"匹配，因为 `--we-sidebar-alpha-src` 这类更长的名字存在过
 *      （见 --we-accent 那套），写成裸前缀会同时命中两者。 */
const PRIVATE_VARS = {
  'conversation-bubbles': ['--we-chat-glass-fidelity', '--we-chat-surface-tint', '--we-chat-readability'],
  // 「对话框玻璃（子项）」与上面的「消息气泡」**共用同一族变量**（子项只是把它接到
  // "独立配置"这个开关上）⇒ 组内容一致。第 ③ 组允许一个前缀被两个面共用（上限两个）。
  'glass-child-conversation': ['--we-chat-glass-fidelity', '--we-chat-surface-tint', '--we-chat-readability'],
  'better-sidebar': ['--we-sidebar-blur', '--we-sidebar-color', '--we-sidebar-sheen',
    '--we-sidebar-saturate', '--we-sidebar-tint'],
  'official-right-panel': ['--we-sidebar-blur', '--we-sidebar-color', '--we-sidebar-sheen',
    '--we-sidebar-saturate', '--we-sidebar-tint'],
  // ── W2/W3/W4/§10.27 起逐面独立的三个"玻璃 UI 子项"与新增的轮次触发回执 ──────────
  // ⚠️ 这四组**曾经漏登记**：它们早就有了私有变量（`glass.js` 写、样式表读），
  //    但档位一直写着 `global`/`why` 写着"接线未完成" ⇒ 第 ③ 组当时**看不见**这种
  //    不一致（旧判据只查"标了 private 的面必须有组"，没有反向的"标了 global 的面
  //    不得有私有前缀"）。本次一并纠正，并把反向那条补成判据（③ 组内的 (d)）。
  'glass-child-settings-window': ['--we-settings-window-blur', '--we-settings-window-alpha'],
  'glass-child-floaters': ['--we-floaters-blur', '--we-floaters-alpha'],
  // 宿主悬停卡：W4 借过 floaters 的模糊，v1.4.x 单开一面（见 SURFACES 那行 why）。
  'hover-card': ['--we-hovercard-blur', '--we-hovercard-alpha'],
  'left-sidebar-override': ['--we-left-sidebar-blur', '--we-left-sidebar-alpha'],
  // 标题栏：与左栏完全同构的一组按面变量（glass.js 写、CSS 读）。
  'titlebar-override': ['--we-titlebar-blur', '--we-titlebar-alpha'],
  'conversation-thinking-trigger': ['--we-thinking-trigger-blur', '--we-thinking-trigger-alpha'],
  // 胶囊：底色（行内代码 / 滚动条）与雾化（三个按钮）两组私有变量。
  'conversation-capsule-bars': ['--we-capsule-tint-rgb', '--we-inline-code-blur'],
};

/** 枚举时排除的标记：它们标记**状态**（开/关态、主题、平台），不是"一个面"。 */
const MODE_MARKERS = new Set(['data-ds-dark-theme', 'data-sidebar-right-open', 'data-dsh-desktop-mode', 'data-platform']);

/**
 * 历史：这里曾登记三张**参数值语义化豁免表**（`SCALE_FREE_PARAMS` / `SAME_SCALE_PARAMS` /
 * `NORM_FREE_KEYS`），供第 ⑦ 组判据查"哪些槽位不必 `norm()`"。
 *
 * 它们在 ⑦ 改成**语法判定**后失去输入：⑦① 现在要求"调用点的每个取值槽位都是裸键"
 * （不许出现 `norm()` / `denorm()` / 除法），这比逐表登记更强 —— 登记表只覆盖登记过的键，
 * 语法判定覆盖全部槽位。表留着就会变成"第二份真源"（改了不生效、删了没人知道），
 * 所以整表删除，只保留这段来历。豁免纪律（"已知且有意"必须留痕）现由 ⑦① 的失败输出
 * 与 `SURFACES[].pending` 承担。
 */

// ── 从产物取样式表 ───────────────────────────────────────────────────────────
// 与 `verify-glass-compositing` 同一口径：先把模板**求值**（带上源码声明的常量），
// 得到的才是插件真正注入的那份 CSS；再剥注释。
// 这份 SRC 是**样式取文本体**（cssBodyOf(SRC + 玻璃产物)）—— 与客户端正文族无关，必须保持单文件。
const SRC = readFileSync(CLIENT, 'utf8');

// 可读性下限常量随玻璃 CSS 出户（ADR-0016 第四刀）⇒ 从玻璃包源读（test/tools/readability-floors.mjs，
// match 失败即 throw）。旧写法从主产物 `SRC` 取 ⇒ undefined ⇒ NaN 被插进求值后的样式表。
const FLOOR = readabilityFloors();
// 刀3：样式表从单个 CSS 模板拆成 8 个域模板 + 组装点 ⇒ 取文改走 cssBodyOf
// （按声明顺序把族内每个域模板拼回一份 CSS 体，与旧单模板取文逐字节相同：276,804 B）。
// 取不到任何模板会**抛错**（旧写法是静默拿到 undefined）——这里把失败显式转成退出码 1。
let CSS_BODY = '';
try {
  CSS_BODY = cssBodyOf(SRC + readFileSync(join(ROOT, 'packages', 'glass', 'lib', 'client.glass.js'), 'utf8'));
} catch (err) {
  console.error('✗ 取不到样式表（产物结构变了？）—— ' + CLIENT + '：' + (err && err.message));
  process.exit(1);
}
let CSS = '';
try {
  CSS = new Function('READABILITY_FLOOR', 'READABILITY_FLOOR_DARK',
    'return `' + CSS_BODY + '`;')(FLOOR.light, FLOOR.dark);
} catch (err) {
  console.error('✗ 样式表模板求值失败：' + (err && err.message));
  process.exit(1);
}
// ⚠️ 朴素块注释剥离：本文件与 verify-glass-compositing / verify-readability /
//    verify-softrender 同类 —— 剥的是 **CSS 文本**（CSS 没有行注释，套 JS 词法会误删
//    `url(//host/x)` 这类内容）。这条豁免按 `verify-module-layout` 的「朴素块注释正则」
//    判据登记在 `NAIVE_ALLOWED` 里，即"CSS 专用"那一类。
CSS = CSS.replace(/\/\*[\s\S]*?\*\//g, ' ');

/** 按顶层规则切分样式表。返回 [{ header, body }]，header 已压平空白（注释已在上面剥掉）。 */
function parseRules(cssText) {
  const out = [];
  let i = 0;
  while (i < cssText.length) {
    const open = cssText.indexOf('{', i);
    if (open < 0) break;
    let depth = 0;
    let close = -1;
    for (let j = open; j < cssText.length; j++) {
      if (cssText[j] === '{') depth++;
      else if (cssText[j] === '}') { depth--; if (depth === 0) { close = j; break; } }
    }
    if (close < 0) break;
    out.push({
      header: cssText.slice(i, open).trim().replace(/\s+/g, ' '),
      body: cssText.slice(open + 1, close),
    });
    i = close + 1;
  }
  return out;
}

/** 一条规则是否"画玻璃"：画 backdrop-filter，或读釉层 / 下限 / 宿主玻璃令牌。 */
const isGlassCarrier = (body) => /backdrop-filter\s*:/.test(body)
  || /var\(--we-(?:chat-)?(?:surface-tint|readability|glass-alpha|sidebar-)/.test(body)
  || /var\(--dsw-alias-(?:bg-layer|markdown|button|interactive|turn-trigger)/.test(body);

/**
 * 去掉选择器里的 :not(...) 段。**排除项不是依赖**：一条规则写
 * `[role="dialog"]:not([data-shortcut-modal]) > div` 不等于它依赖 data-shortcut-modal 这个面，
 * 若把它当锚点收进来，② 组会把它报成"新增的未登记玻璃面"（实测：给宿主抽屉加排除后误报）。
 * 正/负对照见 ② 组：正向出现的锚点仍必须被收进来。
 */
function withoutNegations(header) {
  let out = '';
  let i = 0;
  while (i < header.length) {
    const at = header.indexOf(':not(', i);
    if (at < 0) { out += header.slice(i); break; }
    out += header.slice(i, at);
    let depth = 0;
    let j = at + 4;
    for (; j < header.length; j++) {
      if (header[j] === '(') depth++;
      else if (header[j] === ')') { depth--; if (depth === 0) { j++; break; } }
    }
    out += ' ';
    i = j;
  }
  return out;
}

/**
 * 一条规则依赖的**宿主锚点**。值限定的锚点（`[data-slot="sidebar"]`）返回完整形态
 * `data-slot="sidebar"`；裸锚点返回 `data-slot`。这样"只靠裸锚点认领不了"的面
 * （左栏与设置窗口都靠 data-slot，但值不同）能在枚举里被分开认领。
 */
function anchorsOf(header) {
  const out = new Set();
  for (const m of withoutNegations(header).matchAll(/\[(data-[a-z0-9-]+)(?:([~^$*|]?=)"([^"]*)")?/g)) {
    if (m[1].startsWith('data-we-') || MODE_MARKERS.has(m[1])) continue;
    out.add(m[3] !== undefined ? m[1] + '="' + m[3] + '"' : m[1]);
  }
  return out;
}

/** 判据：枚举所有玻璃载体，返回"宿主锚点 → 载体规则数"。纯函数，负对照喂它。 */
function enumerateGlassAnchors(cssText) {
  const map = new Map();
  for (const r of parseRules(cssText)) {
    if (!r.header || r.header.startsWith('@')) continue;
    if (!isGlassCarrier(r.body)) continue;
    for (const a of anchorsOf(r.header)) map.set(a, (map.get(a) || 0) + 1);
  }
  return map;
}

/** 判据：某个登记锚点的字面形态是否在给定文本里找得到。纯函数。 */
const anchorPresent = (text, anchor) => text.includes(anchor);
/** 规则头（选择器）清单：先剥注释，只收 `… {` 之前那段。
 *  用来把 ① 组的"锚点在场"从**任意位置的字符串**升级成"真的出现在某条规则的选择器里"——
 *  注释里、声明值里的提及都不算。§11 A1-2：`text.includes` 曾被 fallback 孪生里的同名锚点满足，
 *  于是删掉效果规则仍然全绿。 */
const ruleHeadersOf = (cssText) => {
  const headers = [];
  let buf = '';
  for (const ch of stripCssComments(cssText)) {
    if (ch === '{') { headers.push(buf.replace(/\s+/g, ' ').trim()); buf = ''; }
    else if (ch === '}') buf = '';
    else buf += ch;
  }
  return headers;
};
/** 规则清单：剥注释后收 `{header, body}`。⑰/⑱ 用它做"同一条规则里同时成立"的判据。 */
const rulesOf = (cssText) => {
  const rules = [];
  const stack = [];
  let buf = '';
  for (const ch of stripCssComments(cssText)) {
    if (ch === '{') { stack.push({ header: buf.replace(/\s+/g, ' ').trim(), body: '' }); buf = ''; }
    else if (ch === '}') { const r = stack.pop(); if (r) rules.push(r); buf = ''; }
    else { buf += ch; if (stack.length) stack[stack.length - 1].body += ch; }
  }
  return rules;
};
/** 存在一条规则：头含 anchor、头匹配 gateRe、且 body 同时匹配 bodyReqs 里每一条。 */
const ruleWith = (cssText, anchor, gateRe, bodyReqs) => rulesOf(cssText).some((r) =>
  r.header.includes(anchor) && gateRe.test(r.header) && bodyReqs.every((re) => re.test(r.body)));

/** 剥 CSS 注释（与本文件顶部对整份样式表用的是同一口径；抽出来给负对照用，
 *  避免出现第二份"剥注释"实现）。CSS 没有行注释，所以朴素块注释正则是安全的。 */
const stripCssComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ');

/**
 * 判据：样式表里出现的**全部** `--we-*` 变量名（完整 token）。
 * 接线判据按"完整 token 是否以前缀开头"比 —— 因为一个前缀可能只以更长的名字出现
 * （实测：`--we-sidebar-alpha-src` 存在，而 `--we-sidebar-alpha` 本身不被任何规则读）。
 */
function allWeVars(cssText) {
  return new Set([...cssText.matchAll(/--we-[\w-]+/g)].map((m) => m[0]));
}

/** 判据（唯一实现）：该前缀是否真的接线了。正/负对照都喂它。 */
const isWired = (vars, prefix) => [...vars].some((v) => v.startsWith(prefix));

/** 把登记的锚点规范化成"枚举里会出现的形态"。 */
function claimKeysOf(surface) {
  return surface.anchors.map((a) => {
    const m = /^\[(data-[a-z0-9-]+)(?:="([^"]*)")?\]$/.exec(a);
    if (!m) return null;                       // 类名锚点（.we-*）：不参与锚点枚举
    return m[2] !== undefined ? m[1] + '="' + m[2] + '"' : m[1];
  }).filter(Boolean);
}

// ── 接线实况：从 src/effects.js **按代码**提取「哪些面 × 参数**真的**接了取值解析器」 ──
// 这不是手抄清单：判据的两侧各自独立 —— 一侧是 schema 的默认值（运行时数据），
// 另一侧是解析器调用点（源码文本）。两者不一致就是漂移。
// ⚠️ 玻璃那一段住在 `packages/glass/src/glass.js`。
// 构建期把两个文件**内联进同一个工厂作用域** ⇒ 判据要看的"玻璃代码"= 两者拼接
// （顺序同构建表：glass.js 在前）。下面的谓词因此继续成立，而**不会**盯着一份
// 已经没有玻璃代码的 `effects.js` 变成恒真。
const GLASS_SRC = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass.js'), 'utf8');
const EFFECTS_SRC = readFileSync(join(ROOT, 'src', 'effects.js'), 'utf8');
// ADR-0016 第三刀：effects 的玻璃段随玻璃层出户 ⇒ 执行面 = glass.js + effects.js + glass-layer.js
// （glass-extra 仍由 Proxy 替身承担 —— 基线里 syncExtraGlassCss 本就是替身，行为不变）。
const GLASS_LAYER_SRC = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-layer.js'), 'utf8');
const EFFECTS = GLASS_SRC + '\n' + EFFECTS_SRC + '\n' + GLASS_LAYER_SRC;
// 第 ⑫ 组要读样式表：它需要从 CSS 的**内层兜底**反推"没被 JS 写出的变量实际取到哪个值"
// （单层链 `var(--we-<面>-x, var(--we-global, lit))`）⇒ 判据与"管道形状"解耦。
// 刀3：样式族已按域拆成 8 个模块 + 组装点 ⇒ 这里取**整族源码文本**（构建序拼接），判据文本不变。
const STYLES_TEXT = styleText() + readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-css.js'), 'utf8');
// 「玻璃 UI」开关的读数/翻转处理器都住在 client.js（不在 effects.js）—— 第 ⑧ 组要看它。
const CLIENT_SRC = clientText();
// 「独立配置」开关的**两个落点**：登记表子项由 glass-panel 自动渲染，既有面（左侧栏 / 侧栏 /
// 内容面）的开关手写在 panel-tabs。第 ⑧ 组的"mode 可达性"判据要同时看这两处。
const GLASS_PANEL_SRC = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-panel.js'), 'utf8')
  + '\n' + readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-presets-panel.js'), 'utf8');
const PANEL_SRC = panelText();
// schema 模块（模块级：多个判据组都要读它的 DEFAULTS / GLASS_CHILDREN）。
const SCHEMA = await import(new URL('../lib/settings-schema.js', import.meta.url).href);
const uncommented = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

/** 从 `glassValue("面", "参数", …)` 调用点提取 { 面: Set(参数) }。 */
function wiredOverrides(srcText) {
  const out = new Map();
  for (const m of uncommented(srcText).matchAll(/glassValue\(\s*"([\w-]+)"\s*,\s*"([\w-]+)"/g)) {
    if (!out.has(m[1])) out.set(m[1], new Set());
    out.get(m[1]).add(m[2]);
  }
  return out;
}

/**
 * 面的**锚点门控覆盖率**（第 ⑨ 组用）。纯函数。
 *
 * 为什么需要它：W5 的"关 ⇒ 回到原生"能成立的前提是**该面的规则整组挂在一个 body 属性锚点上** ——
 * 属性摘掉、规则组不生效、原生样式自然生效（CSS 层叠，不需要"撤销"）。
 * 若某条规则**不带锚点**，那么"关"时它仍然生效 ⇒ **回退不干净**；
 * 这类缺陷在浏览器里表现为"关掉后还剩一点玻璃味"，**没有任何现有判据会红**。
 *
 * 返回 { total, gated, ungated: [选择器…] }。
 */
function anchorGateCoverage(cssText, memberRe, anchorRe) {
  const rules = [];
  const stack = [];
  let buf = '';
  for (const ch of cssText) {
    if (ch === '{') { stack.push({ header: buf.replace(/\s+/g, ' ').trim() }); buf = ''; }
    else if (ch === '}') { const r = stack.pop(); if (r) rules.push(r); buf = ''; }
    else buf += ch;
  }
  const members = rules.filter((r) => memberRe.test(r.header));
  const ungated = members.filter((r) => !anchorRe.test(r.header)).map((r) => r.header.slice(0, 80));
  return { total: members.length, gated: members.length - ungated.length, ungated };
}

/**
 * **只统计消费釉层变量的**同类规则（第 ⑨ 组的精确口径）。纯函数。
 *
 * 为什么要这一层：一个"面"包含很多规则，其中大部分是**子元素排版**（标题字号、正文行高…）
 * 它们**不读任何 `--we-*` 釉层变量** ⇒ 属性在不在都一个样，**与"回退干净"无关**。
 * 把那些也计成"无锚点"会让覆盖率的数字失真，也会逼着人给排版规则挂无意义的锚点。
 *
 * 判定：body 里含 `var(--we-` 才算"吃釉层"。
 */
function anchorGateCoverageGlaze(cssText, memberRe, anchorRe) {
  const rules = [];
  const stack = [];
  let buf = '';
  for (const ch of cssText) {
    if (ch === '{') { stack.push({ header: buf.replace(/\s+/g, ' ').trim(), body: '' }); buf = ''; }
    else if (ch === '}') { const r = stack.pop(); if (r) rules.push(r); buf = ''; }
    else {
      buf += ch;
      if (stack.length) stack[stack.length - 1].body += ch;
    }
  }
  const members = rules.filter((r) => memberRe.test(r.header) && /var\(--we-/.test(r.body));
  const ungated = members.filter((r) => !anchorRe.test(r.header)).map((r) => r.header.slice(0, 80));
  // raw 留全量成员（header + body）——上层的基础层豁免要按 body 复算（ADR-0016 第四刀）。
  return { total: members.length, gated: members.length - ungated.length, ungated, raw: members };
}

/**
 * 「玻璃 UI」子项的**模式语义**静态检查（第 ⑧ 组；R3b-ii 起是两态）。
 *
 * 背景：`glassIndependent`（布尔开关）与 `glassOverrides`（手抄的能力表）曾经是两个键，
 * 于是"开关显示"与"实际行为"会不一致（默认值异常的根因）。R3b-ii 压成**一个键**
 * `glassMode`（`'inherit' | 'custom'`）之后，三条语义必须一直成立：
 *   · 读数 `childIndependentOn` **只看** `glassMode === 'custom'`（不许去读"要不要玻璃"）
 *   · 翻开关 `onToggleChildIndependent` **只写** `glassMode`（写 `'custom'` / 删键 = 回到 inherit）
 *   · 取值 `glassValue` **只看模式**（能力不再靠手抄表 —— 由"注册表 ↔ 接线点"与
 *     "写了必须被 CSS 读到"两组双向对账保证）
 * 这三条都是"抄了一遍就会漂"的形态，所以写成判据而不是靠注释。
 */
function switchSemantics(srcText) {
  // ⚠️ 先把 CRLF 归一成 LF：源码树在 Windows 上是 `\r\n`，而下面用来切"语句边界"的
  //    正则会写 `;\s*\n` —— 不归一的话（`;\r\n`）它就**匹配不到**，判据会以
  //    "找不到 glassValue"这种**误导性**理由判红（实测踩到）。
  const src = uncommented(srcText).replace(/\r\n?/g, '\n');
  const problems = [];
  // ① 读数：只看模式，且必须判 'custom'
  const body = /function\s+childIndependentOn\s*\([\s\S]*?\n\}/.exec(src);
  if (!body) problems.push('找不到 childIndependentOn');
  else {
    if (!/glassMode/.test(body[0])) problems.push('childIndependentOn 没读 glassMode');
    if (!/custom/.test(body[0])) problems.push("childIndependentOn 没判 'custom'");
    if (/glassChildren/.test(body[0])) problems.push('childIndependentOn 读到了 glassChildren（"要不要玻璃"与"读谁"混了）');
  }
  // ② 翻开关：只写模式，且写的是 'custom'
  const tb = /function\s+onToggleChildIndependent\s*\([\s\S]*?\n\}/.exec(src);
  if (!tb) problems.push('找不到 onToggleChildIndependent');
  else {
    if (!/glassMode/.test(tb[0])) problems.push('onToggleChildIndependent 没写 glassMode');
    if (!/custom/.test(tb[0])) problems.push("onToggleChildIndependent 没写 'custom'");
    if (/glassChildren/.test(tb[0])) problems.push('onToggleChildIndependent 写到了 glassChildren（会覆盖"要不要玻璃"）');
  }
  // ③ 取值：只看模式（v10 起是三态：custom 读自己 / off 取最实无霜 / 其余读全局）。
  //    取 `const glassValue = …;` 到该语句结束（箭头体可能跨行）。
  const gv = /const\s+glassValue\s*=[\s\S]*?;\s*\n/.exec(src);
  if (!gv) problems.push('找不到 glassValue');
  else if (!/glassMode(?:On|Of)\(/.test(gv[0])) problems.push('glassValue 没看模式');
  else if (/glassChildren/.test(gv[0])) problems.push('glassValue 又去看了"要不要玻璃"（那是门控的事，不是取值的事）');
  return problems;
}


/**
 * 判据：给定样式表与效果层源码，找出「按面变量间接层」的缺口。
 *
 * ⚠️ **当前没有使用方** —— P3 的按面变量间接层已撤回（原因见文件末尾 ⑤ 段）。
 * 保留这个纯函数的理由：它是那次尝试留下的**唯一可复用判据**，若将来换一条路
 * 重新引入按面变量（例如只在插件自己的浮层上做，不碰可读性契约钉住的那几条规则），
 * 直接用它即可。撤除时若确认不会再用，连它一起删。
 *
 * 模型：某个玻璃面若要能"读自己那一套"，它的 CSS 必须读
 * `var(--we-<面>-<x>, <全局兜底>)`，而 JS 必须在 applyEffects 里**写出**这些
 * `--we-<面>-<x>`。两侧缺一就是静默失效：
 *   · CSS 读了、JS 没写 ⇒ 永远走兜底 ⇒ **开关是死的**（最隐蔽的形态）；
 *   · JS 写了、CSS 没读 ⇒ 永远不生效 ⇒ 白写（同样是死开关）。
 * 返回 { cssReads, jsWrites, missingInJs, unusedInJs, noFallback }。
 *
 * P3 回退时这里保留过它，但 `verify-dead-declarations`（软档）当场判红
 * ——「独立脚本面零引用顶层声明」。那条判据是对的：没有使用方的声明就是死码，
 * 留着只会让下一个人以为它在守着什么。所以**删掉**。
 * 若将来真要重做这条判据，照上面这段模型重写一遍即可（约 30 行，已有完整注释）。
 */

// ═══ ① 登记面必须真实存在 ═════════════════════════════════════════════════════
console.log('\n① 登记面必须真实存在（防僵尸登记；pending 面豁免"必须已存在"）');
{
  const missing = [];
  // ⚠️ 判据是"锚点出现在**规则头**里"（不是 CSS 文本任意位置）：效果规则被删掉后，fallback
  // 孪生里的同名锚点以前会让这条判据继续绿（§11 A1-2）。注释/声明值里的提及同样不算。
  const RULE_HEADERS = ruleHeadersOf(CSS);
  for (const s of SURFACES) {
    for (const a of s.anchors) {
      if (RULE_HEADERS.some((h) => h.includes(a))) continue;
      if (s.pending) continue;                 // 登记在先、实现在后
      missing.push(s.id + ' → ' + a);
    }
  }
  check('覆盖面：登记面 ≥ 5 且样式表非空（防解析器返回空表而恒真）',
    SURFACES.length >= 5 && CSS.length > 1000,
    SURFACES.length + ' 个登记面 · stylesheet ' + CSS.length + ' chars');
  check('每条已实现登记（非 pending）的锚点都出现在**规则头**里', missing.length === 0,
    missing.length ? '找不到：' + missing.join(', ')
      : (SURFACES.length - SURFACES.filter((s) => s.pending).length) + ' 个已实现面的锚点全部在位');
  check('negative control: 一个不存在的锚点会被同一条判据判出',
    anchorPresent(CSS, '[data-zzz-synthetic-anchor]') === false
      && RULE_HEADERS.every((h) => !h.includes('[data-zzz-synthetic-anchor]')));
  check('positive control: 一个真实锚点不会被误报',
    anchorPresent(CSS, '[data-composer-card]') === true
      && RULE_HEADERS.some((h) => h.includes('[data-composer-card]')));
  // 新增判据的负/正对照：只在注释里、只在声明值里出现的锚点都**不算**"面存在"。
  check('negative control: 只在注释 / 声明值里出现的锚点不算面存在',
    ruleHeadersOf('/* [data-zzz-comment-only] */ body{color:red}').some((h) => h.includes('[data-zzz-comment-only]')) === false
      && ruleHeadersOf('body[data-we-glass-page]{--x:"[data-zzz-value-only]"}').some((h) => h.includes('[data-zzz-value-only]')) === false
      && ruleHeadersOf('body[data-we-glass-page]{--x:"[data-zzz-value-only]"}\n[data-zzz-real]{color:red}').some((h) => h.includes('[data-zzz-real]')) === true);
  const noWhy = SURFACES.filter((s) => (s.tier !== 'global' || s.pending) && (!s.why || s.why.trim().length < 10));
  check('非 global 档 / pending 的每条登记都有非空理由',
    noWhy.length === 0, noWhy.map((s) => s.id).join(', ') || '全部已注明');
  // ⚠️ 这条**曾经是空转的**：条件写成 `filter(pending).length >= 0`（恒真），名字里还写着
  //    "当前恰有一个" —— 而 `conversation-thinking-trigger` 在 v1.3.0 追版时已兑现（摘掉 pending）、
  //    登记表里**一个 pending 都没有**了。恒真 + 过期描述 = 一条永远不会提醒任何人的判据。
  //    现在钉住事实：pending 清单应为空；将来真要新增 pending 面，这条会红并要求你同步这里。
  const pendingNow = SURFACES.filter((s) => s.pending).map((s) => s.id);
  check('pending 清单（登记在先、实现在后）——当前应为空',
    pendingNow.length === 0, pendingNow.length ? '有 pending：' + pendingNow.join(', ') : '(无)');
}

// ═══ ② 没有未登记的玻璃面 ═════════════════════════════════════════════════════
console.log('\n② 没有未登记的玻璃面（防"新增锚点面无人知"）');
{
  const found = enumerateGlassAnchors(CSS);
  const claimed = new Set(SURFACES.flatMap(claimKeysOf));
  const unregistered = [...found.keys()].filter((a) => !claimed.has(a)).sort();
  check('覆盖面：枚举到 ≥ 5 个玻璃锚点（防枚举器静默返回空表）', found.size >= 5,
    found.size + ' 个：' + [...found.keys()].sort().join(' '));
  check('每个玻璃锚点都被某个登记面认领', unregistered.length === 0,
    unregistered.length ? '未登记：' + unregistered.join(', ') : found.size + ' 个锚点全部已登记');
  // 负对照：合成"新锚点 + 玻璃声明"，同一个判据必须算成未登记。
  const synth = 'body[data-we-wallpaper] [data-synthetic-new-panel] { background: red; backdrop-filter: blur(4px); }';
  const synthUnregistered = [...enumerateGlassAnchors(synth).keys()].filter((a) => !claimed.has(a));
  check('negative control: 合成的"新锚点 + 玻璃声明"会被同一条判据判为未登记',
    synthUnregistered.length === 1 && synthUnregistered[0] === 'data-synthetic-new-panel',
    '报出=[' + synthUnregistered.join(', ') + ']');
  check('positive control: 不带玻璃声明的锚点不算玻璃面',
    enumerateGlassAnchors('body[data-we-wallpaper] [data-synthetic-plain] { color: red; }').size === 0);
  // 排除项不得被算成"面"：给一个面写 :not([宿主标记]) 只是在缩小射程，不是依赖那个面。
  // 负对照（:not 里的标记不被收集）+ 正对照（正向出现的锚点照样收集）都钉在同一条判据上。
  check('positive control: :not(...) 里的排除项不算玻璃锚点，正向锚点照收',
    !enumerateGlassAnchors('body[data-we-wallpaper] [role="dialog"]:not([data-synthetic-excluded]) > div { backdrop-filter: blur(4px); }').has('data-synthetic-excluded')
      && enumerateGlassAnchors('body[data-we-wallpaper] [data-synthetic-included][role="dialog"] { backdrop-filter: blur(4px); }').has('data-synthetic-included'));
  // 状态标记不得被算成"面"（否则每次新增开关态都会假红）。
  check('positive control: 状态标记（data-sidebar-right-open）不被算成独立的面',
    !enumerateGlassAnchors(CSS).has('data-sidebar-right-open')
      && enumerateGlassAnchors('body[x][data-sidebar-right-open] { backdrop-filter: blur(1px); }').size === 0);
}

// ═══ ③ 档位声明与私有变量组一致 ═══════════════════════════════════════════════
console.log('\n③ 档位声明与私有变量组一致（private 必须真接线；global 不得有私有组）');
{
  const profileIds = Object.keys(PRIVATE_VARS);
  const surfaceById = new Map(SURFACES.map((s) => [s.id, s]));

  // (a) 每个私有变量组的面必须在册且档位为 private。
  const badTier = profileIds.filter((id) => !surfaceById.has(id) || surfaceById.get(id).tier !== 'private');
  // (b) 每个声明 private 的面必须有私有变量组（否则"独立控制"没有可控制的量）。
  //     判据（唯一实现）：哪些"声明 private 却查不到私有变量组"的面 —— 正判据与负对照都喂它。
  const missingGroupOf = (surfaces) =>
    surfaces.filter((s) => s.tier === 'private' && !(s.id in PRIVATE_VARS)).map((s) => s.id);
  const missingGroup = missingGroupOf(SURFACES);
  // (c) 组内每个前缀都必须真的在样式表里接线（防"声明了却没接线"）。
  //     按**完整 token 前缀**比：一个前缀可能只以更长的名字出现（实测 `--we-sidebar-alpha-src`）。
  const wiredVars = allWeVars(CSS);
  const unwired = [];
  for (const [id, prefixes] of Object.entries(PRIVATE_VARS)) {
    for (const p of prefixes) {
      if (!isWired(wiredVars, p)) unwired.push(id + ' → ' + p);
    }
  }
  // (d) 同一个前缀不得跨面重复声明两次以上（--we-sidebar-* 由两侧栏面共用是**已知**的，
  //     所以这里只报"多于两个面"，把共用当显式事实而不是疏漏）。
  const prefixOwners = new Map();
  for (const [id, prefixes] of Object.entries(PRIVATE_VARS)) {
    for (const p of prefixes) prefixOwners.set(p, [...(prefixOwners.get(p) || []), id]);
  }
  const overShared = [...prefixOwners.entries()].filter(([, ids]) => ids.length > 2).map(([p, ids]) => p + ' ← ' + ids.join('/'));

  check('覆盖面：私有变量组非空、且至少一组真的被消费（防"两个集合都空"而恒真）',
    profileIds.length >= 2 && Object.values(PRIVATE_VARS).flat().length >= 5
      && unwired.length < Object.values(PRIVATE_VARS).flat().length,
    profileIds.length + ' 个 private 面 · ' + Object.values(PRIVATE_VARS).flat().length + ' 个私有前缀');
  check('每个私有变量组的面都在册且档位为 private', badTier.length === 0,
    badTier.join(', ') || profileIds.length + ' 组全部与登记表一致');
  check('每个声明 private 的面都有私有变量组', missingGroup.length === 0,
    missingGroup.join(', ') || '全部有组');
  check('组内每个私有变量前缀都真的被样式表消费（防"声明了却没接线"）', unwired.length === 0,
    unwired.length ? '没接线：' + unwired.join(', ') : Object.values(PRIVATE_VARS).flat().length + ' 个前缀全部接线');
  check('同一个私有前缀不会被三个以上面共用（已知共用：--we-sidebar-* 由两个侧栏面共用）',
    overShared.length === 0, overShared.join('; ') || '无过度共用');

  // (d) **反向那条**：声明 `global` 的面不得藏着私有变量族。
  //     ⚠️ 这是本次补上的空转口子：旧判据只查"标了 private 的面**必须**有组"（(b)），
  //     没有反过来的"标了 global 的面**不得**有私有前缀" ⇒ 于是 W2/W3/W4 三个面
  //     **早就接了私有变量、`why` 还写着"接线未完成"、档位仍是 `global`**，
  //     而第 ③ 组当时完全看不见（实测就是这么漂的 —— 与 §10.26 那个 F2c 同一类：
  //     "声明与实现不一致"，不是判据的前提过期）。
  //     口径：按面名派生前缀（`glass-child-foo` ⇒ `--we-foo-`），若它被 var() 消费、
  //     且**没有任何 private 面认领**（PRIVATE_VARS 的前缀 ∪），就判为"global 藏着私有变量"。
  //     ⚠️ 已知边界：只认**按名字派生**的前缀 —— 某个 global 面若用了别的名字就看不见它
  //     （例如 `conversation` 用 `--we-chat-*`）；那一侧靠 (a)/(b) 的登记纪律兜，不重复造机制。
  const hiddenPrivateOf = (surfaces, privateVars, vars) => {
    const owned = Object.values(privateVars).flat();
    const list = Array.isArray(vars) ? vars : [...vars];
    const out = [];
    for (const s of surfaces) {
      if (s.tier !== 'global') continue;
      const prefix = '--we-' + s.id.replace(/^glass-child-/, '') + '-';
      const hit = list.find((v) => v.startsWith(prefix) && !owned.some((p) => v === p || v.startsWith(p)));
      if (hit) out.push(s.id + ' → ' + hit);
    }
    return out;
  };
  const hiddenPrivate = hiddenPrivateOf(SURFACES, PRIVATE_VARS, wiredVars);
  check('声明 global 的面不得藏着私有变量族（防"接线了却仍标 global"）',
    hiddenPrivate.length === 0, hiddenPrivate.join(', ') || '无（四个曾经漏登记的面已改判 private）');
  // 负对照：**同一个谓词**喂"一个 global 面 + 它自己的已接线派生前缀" ⇒ 必须判出；
  // 正对照：同一个 global 面，但那个前缀**已被某个 private 面认领**（同名兄弟面的真实形态：
  //   `settings-window` 与 `glass-child-settings-window` 共用 `--we-settings-window-*`）⇒ 不判出。
  check('negative control: global 面藏私有变量会被同一条判据判出；同名兄弟面（前缀已被认领）不误报',
    hiddenPrivateOf([{ id: 'glass-child-fake', tier: 'global' }], PRIVATE_VARS, ['--we-fake-blur']).length === 1
      && hiddenPrivateOf([{ id: 'glass-child-settings-window', tier: 'global' }], PRIVATE_VARS, wiredVars).length === 0
      && hiddenPrivateOf([{ id: 'glass-child-fake', tier: 'private' }], PRIVATE_VARS, ['--we-fake-blur']).length === 0);

  // (e) 已清理的死变量**不许回来**。P4 删掉了 `--we-sidebar-alpha`（整份样式表零消费者），
  //     删掉一个死变量之后必须有东西拦着它被"顺手"加回来 —— 否则这次清理就是一次性的。
  //     同一条棘轮也接住了 `--we-composer-seat-fill`：#156③ 的输入座位底板按用户口径整条
  //     撤回（见第 ⑯ 组）时令牌一并清掉，留着它会变成一条谁都不读的死声明 —— 而"不再
  //     写它"这件事本身要有机器证据，否则下一次"顺手"就会把它连着底板一起加回来。
  //     判据：这些名字不得在样式表里被**消费**（`var(--x` 形式）。写在注释里是允许的
  //     （说明"这里为什么不再写它"正是我们想要的文档）。
  const REAPED_VARS = ['--we-sidebar-alpha', '--we-composer-seat-fill'];
  const resurrectionHits = (cssText) => REAPED_VARS
    .filter((v) => new RegExp('var\\(\\s*' + v.replace(/[-]/g, '\\-') + '\\s*[,)]').test(cssText));
  const resurrected = resurrectionHits(CSS);
  check('已清理的死变量没有被"复活"（在样式表里重新被消费）',
    resurrected.length === 0,
    resurrected.length ? '复活：' + resurrected.join(', ') : REAPED_VARS.length + ' 个已清理变量仍是零消费者');
  // 负对照喂**同一个** resurrectionHits：
  //   · 合成一段"真的重新消费它"的 CSS ⇒ 必须判出；
  //   · 合成一段"只在注释里提到它"的 CSS ⇒ 必须**不**判出（这正是本文件的做法：
  //     样式表里留着"这里为什么不再写它"的说明，而说明不该被判成复活）。
  // ⚠️ 判定前先剥注释 —— 正则本身不认注释，直接喂原文本会把说明误判成复活（实测踩到）。
  check('negative control: "重新被消费"判出、"只在注释里提到"不误报',
    resurrectionHits('a { color: var(--we-sidebar-alpha, 1); }').length === 1
      && resurrectionHits(stripCssComments('/* 见 var(--we-sidebar-alpha) 的说明 */')).length === 0);

  // 负对照（喂**同一个** isWired + allWeVars）：
  //   · 一个真实存在的前缀判为接线；
  //   · 一个不存在的前缀判为没接线；
  //   · 一个"只以更长名字出现"的前缀（--we-sidebar-alpha ← --we-sidebar-alpha-src）
  //     必须判为**接线**（这正是本次实测踩到的形态，写成正对照防回归）。
  {
    const synthVars = allWeVars('a { color: var(--we-sidebar-alpha-src); }');
    check('negative control: 接线判据有牙 —— 不存在的私有前缀判为没接线',
      isWired(synthVars, '--we-sidebar-alpha') === true
        && isWired(synthVars, '--we-nonexistent-knob') === false,
      '--we-sidebar-alpha=' + isWired(synthVars, '--we-sidebar-alpha')
        + ' · --we-nonexistent-knob=' + isWired(synthVars, '--we-nonexistent-knob'));
    // 负对照（喂**同一条** missingGroupOf，不再断言"自造的名字不在自造的常量里"）：
    // 合成一个"声明 private 却没有组"的面 ⇒ 必须被判出；喂一个**真实有组的 private 面** ⇒ 必须不判出。
    check('negative control: 合成一个"声明 private 却没有组"的面会被同一条判据判出（真的有组的不判出）',
      missingGroupOf([{ id: 'synthetic-private', tier: 'private' }]).join() === 'synthetic-private'
        && missingGroupOf([{ id: profileIds[0], tier: 'private' }]).length === 0);
  }
}

// ═══ ⑤ 保真度「同源不变量」：一对保真度内部同源、两对之间不串线 ════════════════
// 不变量（同源）：
// "某个面用它自己的保真度 f_s 时，它的釉色混合系数与它的下限覆盖度必须用同一个 f_s"。
// 否则会出现"釉色按低保真回退了、地板却按满档压着"这种自相矛盾的合成
//（观感上就是"颜色对了但底下还是白的/黑的"）。
//
// 这条不变量在本次重构里**一直被引用，却从未落地成判据**。它的机制是两处：
//   · `${effects}.js`：`weClampSurfaceColor(色, 主题, <fidelity>)` —— 决定釉色向原色回退多少
//   · `${styles}.js`：`--we-<对>-readability-floor: calc(base * var(--we-<对>-glass-fidelity, 1))`
//     —— 决定地板覆盖度
// 判据因此是：**每个 fidelity 对上，这两处必须引用同一个 fidelity 变量**，且两对之间不交叉。
console.log('\n⑤ 保真度同源不变量（tint 的钳制与 floor 的覆盖度必须同一个 fidelity）');
{
  // 保真度「对」：一份标量、一套 tint、一条 floor。键是"对名"。
  const FIDELITY_PAIRS = [
    {
      id: 'global',
      fidelityVar: '--we-glass-fidelity',
      tintPrefix: '--we-surface-tint',
      floorVar: '--we-readability-floor',
    },
    {
      id: 'chatFrame',
      fidelityVar: '--we-chat-glass-fidelity',
      tintPrefix: '--we-chat-surface-tint',
      floorVar: '--we-chat-readability-floor',
    },
  ];

  /** 判据：从 effects 源码里取出"该 tint 前缀的钳制调用所用的 fidelity 表达式"。 */
  const clampFidelityOf = (effectsText, tintPrefix) => {
    const out = [];
    for (const m of uncommented(effectsText)
      .matchAll(new RegExp('setProperty\\("' + tintPrefix.replace(/[-]/g, '\\-') + '[\\w-]*",\\s*weClampSurfaceColor\\([^)]*?\\)', 'g'))) {
      const call = m[0];
      // 第三个实参 = fidelity；正则取 `weClampSurfaceColor(a, b, X)`
      const inner = /weClampSurfaceColor\(([\s\S]*)\)$/.exec(call.trim());
      if (!inner) continue;
      const args = inner[1].split(',').map((s) => s.trim());
      out.push(args[2] || '(缺)');
    }
    return out;
  };

  /**
   * 判据：取出该 floor 变量**声明值里引用到的全部 CSS 变量**。
   * ⚠️ 不要用"非贪婪匹配第二个 var()"：`calc(var(--base) * var(--fid))` 里第一个
   * `var()` 是 base —— 本判据第一版就是这么写错的（把 base 当成了 fidelity）。
   * 正确做法是把整条声明值切出来再枚举其中的 var()。
   */
  const floorVarsOf = (cssText, floorVar) => {
    const decl = new RegExp(floorVar.replace(/[-]/g, '\\-') + ':\\s*([^;]+);', 'g');
    const out = [];
    for (const m of cssText.matchAll(decl)) {
      for (const v of m[1].matchAll(/var\(\s*(--[\w-]+)/g)) out.push(v[1]);
    }
    return out;
  };

  const problems = [];
  const detail = [];
  const floorVarsByPair = new Map();
  for (const pair of FIDELITY_PAIRS) {
    const clampFids = [...new Set(clampFidelityOf(EFFECTS, pair.tintPrefix))];
    const floorVars = [...new Set(floorVarsOf(CSS, pair.floorVar))];
    floorVarsByPair.set(pair.id, floorVars);
    if (!clampFids.length) problems.push(pair.id + ' 找不到 tint 钳制调用');
    if (!floorVars.length) problems.push(pair.id + ' 找不到 floor 组合式');
    // ⚠️ 判据不能写成"并集里含目标 fidelity" —— 浅 / 深两个主题块各有一条声明，
    //    只漂移其中一块时，另一块会把并集"补"成合格（本次扰动实测踩到）。
    //    所以逐条声明检查：第 1 个 var 是 floor-base，其余**必须**是本对的 fidelity。
    const foreign = [...new Set(floorVarsOf(CSS, pair.floorVar))]
      .filter((v) => v !== '--we-readability-floor-base' && v !== pair.fidelityVar);
    if (foreign.length) problems.push(pair.id + ' 的 floor 引用了外来变量 [' + foreign.join(', ') + ']');
    if (!floorVars.includes(pair.fidelityVar)) {
      problems.push(pair.id + ' 的 floor 完全没引用 ' + pair.fidelityVar);
    }
    detail.push(pair.id + ': clamp=' + clampFids.join('/') + ' · floor refs=' + floorVars.join('/'));
  }
  // 跨对串线：某一对的 floor 不得引用**另一对**的 fidelity 变量。
  const crossWired = [];
  for (const pair of FIDELITY_PAIRS) {
    for (const other of FIDELITY_PAIRS) {
      if (other === pair) continue;
      if ((floorVarsByPair.get(pair.id) || []).includes(other.fidelityVar)) {
        crossWired.push(pair.floorVar + ' ← ' + other.fidelityVar);
      }
    }
  }

  check('覆盖面：两对保真度的钳制侧与地板侧都取到了（防判据空转）',
    FIDELITY_PAIRS.every((p) => clampFidelityOf(EFFECTS, p.tintPrefix).length > 0
      && floorVarsOf(CSS, p.floorVar).length > 0),
    detail.join(' | '));
  check('每对保真度：地板覆盖度只引用自己的 fidelity（逐条声明检查，不靠并集）',
    problems.length === 0, problems.join(' ; ') || FIDELITY_PAIRS.length + ' 对全部同源');
  check('两对保真度之间不串线（某对的地板不得引用另一对的 fidelity）',
    crossWired.length === 0, crossWired.join(', ') || '两条轴互不交叉');

  // 负对照（喂**同一个** floorVarsOf + 同一条"串线"判据）：
  //   · 把 floor 乘上别人的 fidelity ⇒ 必须被"串线"判据判出；
  //   · 原样 ⇒ 不判出。
  const synthBad = 'body { --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-chat-glass-fidelity, 1)); }';
  const synthOk = 'body { --we-readability-floor: calc(var(--we-readability-floor-base) * var(--we-glass-fidelity, 1)); }';
  check('negative control: 把某一对的地板接到另一对的 fidelity 上会被判出',
    floorVarsOf(synthBad, '--we-readability-floor').includes('--we-chat-glass-fidelity')
      && floorVarsOf(synthOk, '--we-readability-floor').includes('--we-glass-fidelity')
      && !floorVarsOf(synthOk, '--we-readability-floor').includes('--we-chat-glass-fidelity'));
}

// ═══ ⑥ settings golden 夹具的**键集快照**（防静默过期）════════════════════════
// 为什么需要它：`test/fixtures/settings-sanitize-golden.json` 的**值**由
// `verify-client` 的 `canon(sanitizeFromSchema(input, side))` 对 `canon(want)` 逐用例比对 ——
// **host 与 client 两侧都比**（client 侧是本轮补上的：此前那半数据没有任何判据，
// 全改坏也双绿）—— 那是**回放**：每个用例只验证"记录下来的输入仍产出记录下来的输出"。
// 于是它**不覆盖键的存在性**：夹具里某个对象少一个键时，值比对照样全过，守卫**照样绿**。
// 而夹具的同步一直靠 note 里的人工约定（"新键按引入时行为补入"、"安全阀＝其余键零漂移"）。
//
// 这不是理论风险：本目标实施期间**已真实发生两次** —— 加 `glassOverrides`、加设置窗口那批键时，
// 都是"改完 schema 忘了同步夹具 → `verify` 红 → 再写一次性脚本补"。
// "没被守的会漂"是本仓的既有实测结论，所以把这条约定落成判据。
//
// ⚠️ 口径**不是**"两侧都等于 `sanitizeFromSchema({}, side)` 的键集" —— 实测否掉了那个前提：
//    · `glassFidelity` / `chatGlassFidelity` **只在 host 侧**出现（client 侧没有）；
//    · `rotationInterval` / `sceneFrameUrl` 只在"非对象输入"那三个用例的 client 侧出现
//      （`DEFAULTS_ONLY` 的回落路径）。
//    所以本判据改为：**以夹具自身每个用例的键集为快照**，断言"逐用例完全一致"。
//    新增 schema 键时，夹具必须**每个用例都补**（这正是历史上漏掉的动作）；
//    只补一部分用例会在这里现形。
console.log('\n⑥ settings golden 夹具的键集快照（新增键必须逐用例补入夹具）');
{
  const fixturePath = join(ROOT, 'test', 'fixtures', 'settings-sanitize-golden.json');

  let fixture = null, readErr = null;
  try { fixture = JSON.parse(readFileSync(fixturePath, 'utf8')); } catch (e) { readErr = String(e && e.message || e); }
  const cases = fixture && Array.isArray(fixture.cases) ? fixture.cases : [];

  /** 取某一侧在全部用例里出现过的**最大**键集 —— 它就是该侧的"应有快照"。 */
  const snapshotOf = (side) => {
    let best = new Set();
    for (const c of cases) {
      const o = c && c[side];
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
      const keys = new Set(Object.keys(o));
      if (keys.size > best.size) best = keys;
    }
    return best;
  };

  // ⚠️ **逐用例本来就可变**的键：它们在部分用例里出现、部分不出现，夹具是对的。
  //    排除它们的理由：这两个键**不属于**持久化 blob 的常驻集合 ——
  //    `sanitizeFromSchema({}, side)` 也会给出它们（说明它们不是"新增键漏补"的对象），
  //    而它们在夹具里的有无取决于该用例的输入类型（非对象输入走默认值回落路径）。
  //    **排除是安全的**：本判据要抓的漂移是"schema 新增键没补进夹具"，
  //    而新增键一定**不在**这个已知可变集里；这两个键自身的**值**另有 `verify-client`
  //    的逐用例值比对管着。
  //    同理（合并 #132 时实测补入）：`componentFonts` / `fontAdvanced` / `fontSetOpen` /
  //    `themeColors` / `themeDarkSeparate` / `themeFamily` / `themeSize` / `themeTypeOnly` /
  //    `themeWeight` 这 9 个键只在**非对象输入**那三个用例的 client 侧出现 —— 运行时
  //    `sanitizeFromSchema(null,'client')` 返回未过白名单的 DEFAULTS_ONLY 全集（81 键），
  //    而对象输入走白名单过滤（70 键）⇒ 逐用例可变是**运行时事实**，不是漏补。
  const CASE_VARIANT_KEYS = new Set([
    'rotationInterval', 'sceneFrameUrl',
    'componentFonts', 'fontAdvanced', 'fontSetOpen',
    'themeColors', 'themeDarkSeparate', 'themeFamily', 'themeSize', 'themeTypeOnly', 'themeWeight',
    // WIP 的 `globalFamily`（familyKey）同属 FONTSET_KEYS ⇒ 只在 DEFAULTS_ONLY 回落里现身。
    'globalFamily',
  ]);

  /** 判据：给定一个期望对象与快照，报出缺键 / 多键（忽略逐用例可变键）。纯函数。 */
  const keyGaps = (obj, want) => {
    const got = new Set(Object.keys(obj).filter((k) => !CASE_VARIANT_KEYS.has(k)));
    const expect = new Set([...want].filter((k) => !CASE_VARIANT_KEYS.has(k)));
    return {
      missing: [...expect].filter((k) => !got.has(k)).sort(),
      extra: [...got].filter((k) => !expect.has(k)).sort(),
    };
  };

  const snapClient = snapshotOf('client');
  const snapHost = snapshotOf('host');

  const problems = [];
  let nClient = 0, nHost = 0;
  for (const c of cases) {
    const name = c && c.name ? c.name : '(未命名)';
    for (const [side, snap] of [['client', snapClient], ['host', snapHost]]) {
      const o = c && c[side];
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue;   // '__null__' 哨兵
      if (side === 'client') nClient++; else nHost++;
      const g = keyGaps(o, snap);
      if (g.missing.length) problems.push(name + '/' + side + ' 缺键 [' + g.missing.join(', ') + ']');
      if (g.extra.length) problems.push(name + '/' + side + ' 多键 [' + g.extra.join(', ') + ']');
    }
  }

  check('覆盖面：夹具读到了、且两侧快照都非空（防判据空转）',
    !readErr && cases.length > 0 && snapClient.size > 0 && snapHost.size > 0,
    readErr ? ('读夹具失败：' + readErr)
      : (cases.length + ' 个用例 · client 快照 ' + snapClient.size + ' 键 / ' + nClient + ' 个对象'
        + ' · host 快照 ' + snapHost.size + ' 键 / ' + nHost + ' 个对象'));
  check('每个期望对象的键集与快照逐用例一致（新增键必须**每个用例**都补）',
    problems.length === 0,
    problems.length ? problems.slice(0, 6).join(' ; ') + (problems.length > 6 ? ' … +' + (problems.length - 6) : '')
      : '两侧全部对象与快照一致');

  // 负对照（喂**同一个** keyGaps）：缺一个键、多一个键都必须判出；相等则不报。
  const synthWant = new Set(['a', 'b', 'c']);
  const missOne = keyGaps({ a: 1, b: 2 }, synthWant);
  const extraOne = keyGaps({ a: 1, b: 2, c: 3, d: 4 }, synthWant);
  const exact = keyGaps({ a: 1, b: 2, c: 3 }, synthWant);
  check('negative control: 少一个键 / 多一个键都被同一条判据判出，键集相等则不报',
    JSON.stringify(missOne.missing) === JSON.stringify(['c']) && missOne.extra.length === 0
      && JSON.stringify(extraOne.extra) === JSON.stringify(['d']) && extraOne.missing.length === 0
      && exact.missing.length === 0 && exact.extra.length === 0);
}

// ═══ ⑦ 量纲统一：**一把刻度** + 调用点传裸值═══════════════════
// 背景（§4.10）：各面的键曾经**量纲不同**（透明度 0–60 / 0–200 / 0–80、模糊 0–60 / 0–200）。
// 把一边的值喂给另一边的曲线 = "把 60 分制当 200 分制用" —— 实测后果就是"跟随"档下
// 全局雾化 47 被放大成 `--we-sidebar-blur: 156.67px`（等价性探针留着这条证据）。
//
// R4 的解法从"每个调用点各自归一化"改成**根本统一刻度**：
//   · 模糊 **0–60 px** · 透明度 **0–100 %** · 保真度 **0–100** —— 每个面都在这把刻度上；
//   · 于是 `glassValue(面, 参数, 自己的键, 全局的键)` **直接传值**，"继承"就是"同一个数字"；
//   · `norm` / `denorm` 那一对因此被删除（它们已退化成恒等变换）—— 本组**拒绝**它们回归。
//
// 四条不变量：
//   ① 调用点**不许**出现归一化/量程换算（传裸键即可 —— 换算该住在曲线里，不在调用点）；
//   ② **规范刻度表**（KINDS 上界）与规范值一致；
//   ③ 曲线里的**量程分母/阈值**必须等于规范上界（"同一个数字 = 同一个位置"的唯一保证），
//      且旧刻度（80 / 200）作为除数**绝迹**；
//   ④ `norm` / `denorm` 不得再出现（留着就还有"第二把刻度"的余地）。
console.log('\n⑦ 量纲统一（一把刻度：模糊 0–60 · 透明度 0–100）');
{
  const effectsSrc = uncommented(EFFECTS);
  /** 规范刻度：参数族 → 上界。**唯一真源**，下面几条都对照它。 */
  const CANON = { blur: 60, transparency: 100, fidelity: 100 };
  const BLUR_KEYS = ['blur', 'sidebarBlur', 'settingsWindowBlur', 'leftSidebarBlur', 'floatersBlur', 'hoverCardBlur'];
  const ALPHA_KEYS = ['glassAlpha', 'sidebarAlpha', 'sidebarContentAlpha',
    'settingsWindowTransparency', 'leftSidebarTransparency', 'floatersTransparency', 'hoverCardTransparency'];
  const FID_KEYS = ['glassFidelity', 'chatGlassFidelity'];

  /** 取 glassValue( 的实参（支持嵌套括号与字符串字面量）。纯函数，负对照喂它。 */
  const callArgs = (text) => {
    const out = [];
    const re = /glassValue\(/g;
    let m;
    while ((m = re.exec(text))) {
      let i = m.index + m[0].length, depth = 1, arg = '', inStr = null;
      const args = [];
      for (; i < text.length && depth > 0; i++) {
        const ch = text[i];
        if (inStr) { if (ch === inStr) inStr = null; arg += ch; continue; }
        if (ch === '"' || ch === "'") { inStr = ch; arg += ch; continue; }
        if (ch === '(') depth++;
        if (ch === ')') { depth--; if (!depth) break; }
        if (ch === ',' && depth === 1) { args.push(arg.trim()); arg = ''; continue; }
        arg += ch;
      }
      args.push(arg.trim());
      out.push(args);
    }
    return out;
  };
  /** 一条槽位是否"裸"（没有归一化、没有量程换算）。纯函数，负对照喂它。 */
  const isBare = (expr) => !/norm\(|denorm\(/.test(expr) && !/\//.test(expr);

  // ── ① 调用点传裸值 ────────────────────────────────────────────────────────────
  const offenders = [];
  let valueSlots = 0;
  for (const args of callArgs(effectsSrc)) {
    const [surface, paramRaw, profileSlot, globalSlot] = args;
    if (profileSlot === undefined || globalSlot === undefined) continue;   // 形参定义行
    if (!/^["']/.test(surface)) continue;                                   // 定义/非调用
    const surfaceName = String(surface).replace(/["']/g, '');
    const param = String(paramRaw).replace(/["']/g, '');
    for (const [slot, expr] of [['profile', profileSlot], ['global', globalSlot]]) {
      valueSlots++;
      if (!isBare(expr)) offenders.push(surfaceName + '.' + param + '/' + slot + ' 含换算：' + expr);
    }
  }
  check('覆盖面：统计到至少 8 个取值槽位（防判据空转）', valueSlots >= 8, valueSlots + ' 个槽位');
  check('① 调用点一律传裸值（刻度统一后不许再在调用点各写量程）',
    offenders.length === 0,
    offenders.length ? offenders.join(' ; ') : valueSlots + ' 个槽位全部是裸键');

  // ── ② 规范刻度表 ─────────────────────────────────────────────────────────────
  const badMax = [];
  for (const k of BLUR_KEYS) if ((SCHEMA.KINDS[k] || {}).max !== CANON.blur) badMax.push(k + '.max=' + (SCHEMA.KINDS[k] || {}).max);
  for (const k of ALPHA_KEYS) if ((SCHEMA.KINDS[k] || {}).max !== CANON.transparency) badMax.push(k + '.max=' + (SCHEMA.KINDS[k] || {}).max);
  for (const k of FID_KEYS) if ((SCHEMA.KINDS[k] || {}).max !== CANON.fidelity) badMax.push(k + '.max=' + (SCHEMA.KINDS[k] || {}).max);
  const keyCount = BLUR_KEYS.length + ALPHA_KEYS.length + FID_KEYS.length;
  check('② 规范刻度表：模糊类上界 60 · 透明度类 100 · 保真度 100（' + keyCount + ' 个键）',
    badMax.length === 0 && keyCount >= 10,
    badMax.length ? '刻度不符：' + badMax.join(', ') : keyCount + ' 个键全部对齐规范刻度');

  // ── ③ 曲线分母/阈值 = 规范上界；旧刻度绝迹 ────────────────────────────────────
  // 钉的是四条曲线的**形状**（不是"数够不够"）：分母/阈值写死为规范上界，
  // 将来改刻度就必须同时改这里 —— 这正是"同一个数字 = 同一个位置"的唯一保证。
  const curves = [
    [/\/ 100\)? \* 0\.15/g, 4, '透明度曲线 ×4（全局/左侧栏/浮层/设置窗口：x / 100 * 0.15）'],
    [/sidebarAlphaPct \/ 100\) \* 0\.305/g, 1, '侧栏透明度曲线（sidebarAlphaPct / 100 * 0.305）'],
    [/\(100 - Math\.min\(Math\.max\(sidebarAlphaPct, 0\), 100\)\) \/ 100 \* 28/g, 1, '侧栏染色权重（(100 − clamp(pct,0,100)) / 100 * 28）'],
    [/100 - contentAlphaPct \* 0\.8/g, 1, '内容面映射（100 − pct × 0.8 ⇒ 0–100 映到 100%–20%）'],
  ];
  const missingCurve = curves.filter(([re, n]) => (effectsSrc.match(re) || []).length < n).map(([, , label]) => label);
  const legacyDiv = [80, 200].filter((n) => new RegExp('/ ' + n + '\\b').test(effectsSrc));
  check('③ 曲线分母/阈值 = 规范上界，且旧刻度（80 / 200）作为除数已绝迹',
    missingCurve.length === 0 && legacyDiv.length === 0,
    missingCurve.length || legacyDiv.length
      ? '缺曲线：' + JSON.stringify(missingCurve) + ' · 旧刻度残留：' + JSON.stringify(legacyDiv)
      : curves.length + ' 条曲线全部对上规范上界 · 旧刻度 0 处');

  // ── ④ norm / denorm 不得回归 ─────────────────────────────────────────────────
  const normHits = (effectsSrc.match(/\bnorm\s*\(|\bdenorm\s*\(/g) || []).length;
  check('④ `norm` / `denorm` 已从产品里删除（刻度统一后它们是恒等变换，留着=还有第二把刻度）',
    normHits === 0, normHits ? normHits + ' 处残留' : '0 处');

  // ── 负对照（喂**同一个** callArgs + isBare）──────────────────────────────────
  const synth = 'const a = glassValue("s", "blur", selection.x, selection.y);'
    + 'const b = glassValue("s", "blur", norm(selection.x, 60), selection.y);'
    + 'const c = glassValue("s", "transparency", selection.q / 2, selection.z);'
    + 'const d = glassValue("s", "color", "", selection.glassColor);';
  const synthSlots = callArgs(synth).filter((a) => a.length >= 4).flatMap((a) => [a[2], a[3]]);
  const synthBad = synthSlots.filter((e) => !isBare(e));
  check('negative control: 槽位里出现 norm() 或除法都被同一条判据判出（裸键与空串哨兵不算）',
    callArgs(synth).filter((a) => a.length >= 4).length === 4 && synthBad.length === 2
      && isBare('selection.x') && isBare('""') && !isBare('norm(selection.x, 60)') && !isBare('selection.q / 2'),
    synthSlots.length + ' 个合成槽位 · 判出 ' + synthBad.length + ' 项（应 2：b 的 profile、c 的 profile）');
}

// ═══ ④ 接线 ↔ 注册表 ↔ 面名：三方对账（R3b-ii 起**没有能力表**了）════════════════
// 历史：P2 曾用一张**手抄**的 `glassOverrides` 声明"哪些面的哪些参数有能力读自己的值"，并与
// 接线点双向对账。R3b-ii 把那张表**删除**了（它是第二份真源，§4.25 表恒空 / §10.12 五个死旋钮
// 都是它的代价）。它想保证的事现在由三件事共同保证，而且不需要手抄：
//   · **注册表 `params` ↔ 接线点**（本组第一条）：注册表说这一面有哪些参数（面板就渲染哪几行），
//     代码就必须真的为每个参数调过 `glassValue(面, 参数, …)`
//   · **面名封闭**：接线里出现的面名只能是注册表子项，或登记为"既有面"的那两个
//   · **删掉的键真的消失**：`glassOverrides` 不得再出现在 KINDS / DEFAULTS 里
console.log('\n④ 接线 ↔ 注册表 ↔ 面名 三方对账');
{
  const wired = wiredOverrides(EFFECTS);

  // 扰动注入（只为自证判据有牙；正常跑不设这个环境变量）：
  //   WE_GLASS_MUTATE=drop-wire  从接线侧删掉一个面 ⇒ 应判"注册表声明了却没接线"
  const MUTATE = process.env.WE_GLASS_MUTATE || '';
  if (MUTATE === 'drop-wire' && wired.size) wired.delete([...wired.keys()][0]);

  // ── 注册表 `params` ↔ 代码接线：**逐参数**相等────────────────
  // 为什么需要它：注册表可以声明一个**代码从不读取**的参数 —— 面板会照样渲染出一行，
  // 用户拖它毫无反应。实测（R3a 前）有 **5 个**：`settingsWindowColor` /
  // `conversationTransparency` / `conversationBlur` / `floatersColor` / `leftSidebarColor`
  //（左侧栏那节还多一行 `leftSidebarFidelity`，连 schema 键都不存在）。
  // 这正是"能力表是手抄的"留下的坑 —— 所以 R3b-ii 干脆把那张表删了，留这条做真源。
  // 口径：**注册表说有哪些参数，代码就必须真的为每个参数调过 `glassValue(面, 参数, …)`**；
  // 反过来，接线里出现的参数也必须在注册表里（否则面板没有入口去配它）。
  const registryDrift = (children, wiredMap) => {
    const out = [];
    for (const c of children) {
      const declared = new Set(Object.keys(c.params));
      const got = wiredMap.get(c.id) || new Set();
      for (const p of declared) if (!got.has(p)) out.push(c.id + '.' + p + '（注册表声明了、代码没接线）');
      for (const p of got) if (!declared.has(p)) out.push(c.id + '.' + p + '（接线了、注册表没声明）');
    }
    return out;
  };
  const regDrift = registryDrift(SCHEMA.GLASS_CHILDREN, wired);
  check('注册表 params ↔ 接线点**逐参数**相等（防"面板渲染了一个死旋钮"）',
    regDrift.length === 0,
    regDrift.length ? regDrift.join(', ')
      : SCHEMA.GLASS_CHILDREN.length + ' 个子项 · '
        + SCHEMA.GLASS_CHILDREN.reduce((n, c) => n + Object.keys(c.params).length, 0) + ' 个参数全部有接线');

  // ⚠️ **"自己的键"也必须对上**（上面那条只对**参数名**，不看第三个实参）。
  //    漏这一条的后果很隐蔽：面处于 `custom` 却读到一个**不存在**的键 ⇒ `Number(undefined) || 0`
  //    ⇒ 曲线算出个看似正常的值，用户看到的是"开了独立配置但滑杆没用"（死旋钮的第二种形态）。
  //    键名有**单一生成点**（`lib/settings-schema.js` 的 `childGlassKey()`：`id + Param` 首字母大写，
  //    并尊重 `keyOverrides`）—— 这里按同一规则**复算**（判据侧必须有独立实现，否则抄同一份代码就恒真）。
  const registryIds0 = new Set(SCHEMA.GLASS_CHILDREN.map((c) => c.id));
  const ownKeyOf = (id, param) => {
    const child = (SCHEMA.GLASS_CHILDREN || []).find((c) => c.id === id) || {};
    const ov = child.keyOverrides && child.keyOverrides[param];
    return 'selection.' + (ov || (id + param.charAt(0).toUpperCase() + param.slice(1)));
  };
  const badOwnKey = [];
  // 取值接线住在 `packages/glass/src/glass.js`（"玻璃后端的唯一落点"）—— 直接读源文件（同 STYLES_TEXT 的做法）。
  const glassSrc = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass.js'), 'utf8');
  // ⚠️ 这里自带一个实参提取器（不复用上面那个 `callArgs`：它定义在另一个判据组的块作用域里）
  //    —— 判据自己成块、自己能跑，是这份文件的一贯形态。
  const argsOf = (text) => {
    const out = [];
    const re = /glassValue\(/g;
    let m;
    while ((m = re.exec(text))) {
      let i = m.index + m[0].length, depth = 1, arg = '', inStr = null;
      const args = [];
      for (; i < text.length && depth > 0; i++) {
        const ch = text[i];
        if (inStr) { if (ch === inStr) inStr = null; arg += ch; continue; }
        if (ch === '"' || ch === "'") { inStr = ch; arg += ch; continue; }
        if (ch === '(') depth++;
        if (ch === ')') { depth--; if (!depth) break; }
        if (ch === ',' && depth === 1) { args.push(arg.trim()); arg = ''; continue; }
        arg += ch;
      }
      args.push(arg.trim());
      out.push(args);
    }
    return out;
  };
  for (const args of argsOf(glassSrc)) {
    const [surface, paramRaw, profileSlot] = args;
    if (profileSlot === undefined || !/^["']/.test(surface)) continue;
    const id = String(surface).replace(/["']/g, '');
    if (!registryIds0.has(id)) continue;                   // 只看注册表子项（既有面另有界面）
    const param = String(paramRaw).replace(/["']/g, '');
    const want = ownKeyOf(id, param);
    if (profileSlot.replace(/\s+/g, '') !== want) badOwnKey.push(id + '.' + param + ' 期望 ' + want + '、实为 ' + profileSlot);
  }
  check('每个子项的"自己的键"与 `childGlassKey()` 的派生规则一致（防写错键 ⇒ 开了独立配置却读到 undefined）',
    badOwnKey.length === 0 && registryIds0.size >= 5,
    badOwnKey.length ? badOwnKey.join(' ; ') : registryIds0.size + ' 个子项的 own 键名全部对得上');
  // 负对照：同一个谓词喂一个**故意写错**的 own 键，必须判出；写成 `keyOverrides` 的正确形态则不判出。
  // ⚠️ 对照里比的必须是**输入代码里真会出现的形态**：`selection.conversationFidelity` 正是
  //    "派生规则忽略 keyOverrides"时写出来的那个键（它看起来完全正确）。**不许**拿自造的
  //    `selection.thinkingTriggerBlurX` 当对照（永不可能出现在任何输入里）⇒ 那条合取项对任何谓词恒真。
  check('negative control: 写错的 own 键会被判出；keyOverrides 的复用键（chatGlassFidelity）不误报',
    ownKeyOf('conversation', 'fidelity') !== 'selection.conversationFidelity'
      && ownKeyOf('conversation', 'fidelity') === 'selection.chatGlassFidelity'
      && ownKeyOf('thinkingTrigger', 'blur') === 'selection.thinkingTriggerBlur');

  // 接线里出现的**面名**必须要么是注册表子项，要么是登记为"既有面"的那两个
  // （`sidebar` / `sidebarContent` —— 它们的界面是既有的专属滑块，不进「子 UI 玻璃」那一层）。
  const LEGACY_FACES = new Set(['sidebar', 'sidebarContent']);
  const registryIds = new Set([...SCHEMA.GLASS_CHILDREN.map((c) => c.id), ...SCHEMA.GLASS_SURFACES.map((s) => s.id)]);
  const orphanFaces = [...wired.keys()].filter((k) => !registryIds.has(k) && !LEGACY_FACES.has(k));
  check('接线面名封闭：只能是注册表子项或既有的两个面（防"新面接了线却没人给它界面"）',
    orphanFaces.length === 0 && wired.size >= 6,
    orphanFaces.length ? '未归类：' + orphanFaces.join(', ')
      : '接线 ' + wired.size + ' 个面 = 注册表 ' + registryIds.size + ' + 既有 ' + LEGACY_FACES.size);

  // 负对照：喂**同一个** registryDrift —— 合成"注册表多一个参数"/"接线多一个参数"都必须判出
  const synthReg = registryDrift([{ id: 'a', params: { x: 0, y: 0 } }], new Map([['a', new Set(['x', 'z'])]]));
  check('negative control: 注册表多一个参数、接线多一个参数都被同一条判据判出（应 2 项）',
    synthReg.length === 2);
  // 负对照：喂**同一个** wiredOverrides —— "接了线"与"只是声明"必须分得开。
  // ⚠️ 第二个输入里查的键必须是**那份输入里真会出现的名字**：`sidebar` 是真实面名，
  //    `selection.sidebarBlur` 只是**读**档（没有 `glassValue(...)` 调用点）⇒ 不得算接线。
  //    **不许**在这里查 `onlyDeclared`（那份输入里永不可能出现的名字）⇒ 该合取项对任何谓词恒真。
  check('negative control: 接线判据有牙 —— 只声明不调用不算接线（真实面名也不误判）',
    wiredOverrides('const x = glassValue("onlyDeclared", "blur", a, b);').has('onlyDeclared') === true
      && wired.has('sidebar') === true
      && !wiredOverrides('const x = selection.sidebarBlur;').has('sidebar'));

  // ── 已删除的键必须**真的消失**────────────────────────────
  // 为什么单列一条：删代码容易、删**键**容易漏 —— 而漏掉的那个键会继续被消毒、被序列化、
  // 被写进用户存档，于是"删掉的能力表"以另一种形式活着。三条一起判：KINDS / DEFAULTS / 接线点。
  const shouldBeGone = ['glassOverrides'];
  const stillThere = shouldBeGone.filter((k) => k in SCHEMA.KINDS || k in SCHEMA.DEFAULTS);
  const stillRead = shouldBeGone.filter((k) => new RegExp('\\.' + k + '\\b').test(EFFECTS + '\n' + CLIENT_SRC));
  check('已删除的键必须真的消失：既不在 KINDS/DEFAULTS 里，也没有任何代码再读它',
    stillThere.length === 0 && stillRead.length === 0,
    stillThere.length || stillRead.length
      ? '残留：' + [...stillThere, ...stillRead].join(', ') : '三项都对：KINDS / DEFAULTS / 代码引用均为 0');
}

// ═══ ⑤（已撤除）按面变量间接层 ════════════════════════════════════════════════
// P3 曾在这里守"某个玻璃面用 CSS 变量间接层读自己那一套"（CSS 读 `var(--we-<面>-x, 兜底)`
// 且 JS 写出它）。**该结构已撤回**，因为两条既有判据把可读性契约钉在**固定文本形状**上：
//   · `verify-readability` F2a —— 面纱值必须以 `var(--we-readability-base)` /
//     `var(--we-chat-readability-base)` **开头**（正则 `^` + `\s+` 锚定）；
//   · `verify-softrender` E2 —— `@supports` 回退配方与 `data-we-glass-fallback` 配方
//     **逐字共享**（共享规则里插一层变量名就会让两边文本不同）。
// 这两条正是防"判据退化成恒真"的手段，不该为了给新结构让路而放宽。
//
// ⇒ **结论**：按面独立只能靠
//   **改全局变量的取值来源**（侧栏那条路：自己的变量 + 解析器），
//   不能在共享规则里插入一层变量名。
//
// 判据一并撤除以避免死码：没有间接层可守时，留着的检查只会空转。

// ═══ ⑧ 「玻璃 UI」子项的**模式语义**（三处只看一个键：`glassMode`）═══════════════
// R3b-ii 起这里从"开关状态 ≠ 能力声明"（两个键）压成**一个键两态**。三条语义必须一直成立，
// 它们都是"抄一遍就会漂"的形态，所以写成判据（`switchSemantics` 在文件上方）。
console.log('\n⑧ 「玻璃 UI」子项的模式语义（两态 · 一个键）');
{
  // 三条语义分住两处：`glassValue` 在 glass.js、读数与翻转在 client.js
  // ⇒ 拼接后一起喂给**同一个** switchSemantics（负对照也喂它）。
  const problems = switchSemantics(EFFECTS + '\n' + CLIENT_SRC);
  check('模式语义：读数只看 glassMode=custom、翻开关只写它、取值只看模式',
    problems.length === 0, problems.join(' ; ') || '三条语义全部成立');

  // 负对照（喂**同一个** switchSemantics）：三种退化形态各合成一份。
  // ⚠️ 合成串必须**自含全部三处**（取值 / 读数 / 翻转），且函数体写成**多行** ——
  //    判据用 `…[\s\S]*?\n\}` 切函数体，少一处或写单行都会以"找不到 X"判红（假阳性）。
  const BASE = 'const glassModeOn = (s) => !!(selection.glassMode && selection.glassMode[s] === "custom");\n'
    + 'const glassValue = (s, p, a, b) => (glassModeOn(s) ? a : b);\n'
    + 'function childIndependentOn(id) {\n  return !!(selection.glassMode && selection.glassMode[id] === "custom");\n}\n'
    + 'function onToggleChildIndependent(id, on) {\n  const n = Object.assign({}, selection.glassMode);\n'
    + '  if (on) n[id] = "custom"; else delete n[id];\n  setSetting("glassMode", n);\n}\n';
  const BAD1 = BASE.replace('selection.glassMode && selection.glassMode[id] === "custom"',
    'selection.glassChildren && selection.glassChildren[id]');
  const BAD2 = BASE.replace('Object.assign({}, selection.glassMode);\n  if (on) n[id] = "custom"; else delete n[id];\n  setSetting("glassMode", n)',
    'Object.assign({}, selection.glassChildren);\n  n[id] = on;\n  setSetting("glassChildren", n)');
  const BAD3 = BASE.replace('(glassModeOn(s) ? a : b)', 'b');
  check('negative control: 读数回退到 glassChildren / 翻开关写回 glassChildren / 取值不看模式，三种退化都被判出',
    switchSemantics(BASE).length === 0
      && switchSemantics(BAD1).length > 0 && switchSemantics(BAD2).length > 0 && switchSemantics(BAD3).length > 0,
    'base=' + switchSemantics(BASE).length + ' bad1=' + switchSemantics(BAD1).length
      + ' bad2=' + switchSemantics(BAD2).length + ' bad3=' + switchSemantics(BAD3).length);

  // ⚠️ **默认必须是"跟随全局"**：
  //    这条判据曾经要求"`sidebar` / `sidebarContent` 默认**独立**"，理由是它们从 P2 起就读自己的键。
  //    那个口径已被**推翻** —— 用户要的是"全局的玻璃使用同一套配置语义"，而"既有独立"从未真正
  //    生效过（§4.25 修好默认值机制之前能力表恒空）⇒ 独立必须是**显式选择**。判据口径不变：
  //    与 schema 的权威表逐面比对（防"改了 DEFAULTS 忘了改权威表"这类两处漂移）。
  const authDefaults = SCHEMA.GLASS_MODE_DEFAULTS || {};
  const modeDefaults = SCHEMA.DEFAULTS.glassMode || {};
  const drift = Object.entries(authDefaults).filter(([f, v]) => modeDefaults[f] !== v);
  const missingFace = Object.keys(authDefaults).filter((f) => !(f in modeDefaults));
  check('模式默认值与权威表逐面一致（**每个面**都默认「跟随全局」）',
    drift.length === 0 && missingFace.length === 0 && Object.values(authDefaults).every((v) => v === 'inherit'),
    drift.length || missingFace.length
      ? '漂移：' + JSON.stringify(drift) + ' 缺：' + JSON.stringify(missingFace)
      : Object.keys(authDefaults).length + ' 个面全部 inherit：' + JSON.stringify(modeDefaults));
  // 负对照（喂**同一条**过滤逻辑）：把某个面误设成 custom、或漏一个面，都必须判出。
  const synthAuth = { sidebar: 'inherit', sidebarContent: 'inherit', conversation: 'inherit' };
  const f1 = Object.entries(synthAuth).filter(([f, v]) => ({ sidebar: 'custom', sidebarContent: 'inherit', conversation: 'inherit' })[f] !== v);
  const f2 = Object.keys(synthAuth).filter((f) => !(f in { sidebar: 'inherit', sidebarContent: 'inherit' }));
  check('negative control: 某个面被误设成 custom、或漏掉一个面，都会被同一条判据判出',
    f1.length === 1 && f2.length === 1
      && Object.entries(synthAuth).filter(([f, v]) => ({ sidebar: 'inherit', sidebarContent: 'inherit', conversation: 'inherit' })[f] !== v).length === 0);

  // 覆盖面：登记的每个子项都必须**有接线**（否则开关开了也读不到自己的值）。
  // ⚠️ 这里原先查的是"有没有能力行"（手抄表）；表删掉之后，同一件事改由**接线**直接回答 ——
  //    这也顺带钉住"删了表 ≠ 丢了覆盖面"。
  const wiredCap = wiredOverrides(EFFECTS);
  const childIds = (SCHEMA.GLASS_CHILDREN || []).map((c) => c.id);
  const childWithNoWire = childIds.filter((id) => !wiredCap.has(id));
  check('覆盖面：登记的每个子项都必须有接线（开关开了才读得到自己的值）',
    childIds.length >= 4 && childWithNoWire.length === 0,
    '子项 ' + childIds.length + ' 个 · 缺接线的 ' + JSON.stringify(childWithNoWire));

  // ── mode 的**可达性**：每个被读的面都必须有"能把它设成 custom"的 UI 入口 ────────────
  // 为什么单列：`glassMode` 的唯一写入方是 `onToggleChildIndependent`，
  // 而它原先只被 `GLASS_CHILDREN` 那四项 + 左侧栏调用；`sidebar` / `sidebarContent` **不在**登记表里
  // ⇒ 它们的 mode 永远停在 `'inherit'` ⇒ 那 5 个既有滑块（侧栏模糊/透明度/颜色、内容面透明度/底色）
  // **全是死的**（拖了没有任何变化）。当时**没有任何判据看得见**这一类"旋钮无入口"。
  // 口径：凡 `glassValue("面", …)` 读到的面，必须要么在 `GLASS_CHILDREN` 里（面板按登记表自动
  // 渲染开关），要么有至少一处 `onToggleChildIndependent("面"` 的调用点。
  const readFaces = [...wiredOverrides(EFFECTS).keys()];
  const autoFaces = new Set((SCHEMA.GLASS_SURFACES || []).map((c) => c.id));
  const toggleSites = new Set([...GLASS_PANEL_SRC.concat(PANEL_SRC)
    .matchAll(/onToggleChildIndependent\(\s*"([A-Za-z]+)"/g)].map((m) => m[1]));
  // 判据（唯一实现）：哪些被读的面**没有 UI 入口** —— 正判据与负对照都喂它（不再各写一份过滤逻辑）。
  const facesWithNoEntry = (faces, auto, sites) => faces.filter((f) => !auto.has(f) && !sites.has(f));
  const noEntry = facesWithNoEntry(readFaces, autoFaces, toggleSites);
  check('mode 可达性：每个被读的面都必须有开关（登记表自动渲染，或一处 onToggleChildIndependent 调用）',
    readFaces.length >= 6 && noEntry.length === 0,
    noEntry.length ? '没有入口的面：' + noEntry.join(', ')
      : readFaces.length + ' 个面：登记表自动 ' + autoFaces.size + ' 个 + 手写开关 ' + toggleSites.size + ' 处');
  // 负对照（喂**同一条**谓词 + **真实 faces 的变异副本**）：挑一个真实存在、且**只靠手写开关**有入口的
  // 面（登记表里没有它）；把它的那个入口摘掉 ⇒ 必须判出；原样的入口集合 ⇒ 必须不判出。
  // ⚠️ 这里不再合成 'a' / 'b' 这类自造面名 —— 变异副本取自真实 `readFaces`，所以"谓词失效"或
  //    "入口集合整体空转"两种腐烂都会被这一条照出来。
  const legacyEntry = readFaces[0];
  check('negative control: 把真实面的入口摘掉会被同一条判据判出（有入口的真实面不判出）',
    legacyEntry !== undefined
      && facesWithNoEntry([legacyEntry], autoFaces, new Set()).length === 0
      && facesWithNoEntry([legacyEntry], new Set(), new Set()).join() === legacyEntry,
    '对照面 ' + legacyEntry + '：登记表里有它 → 不判出；把登记表与开关都摘掉 → 判出');
}

// ═══ ⑨ W5：各面的"关 ⇒ 回原生"是否**回退干净**（锚点门控覆盖率）═════════════════
// 背景：W5 的实现方式不是"写撤销样式"，而是**依赖该面的规则整组挂在一个 body 属性锚点上** ——
// 属性在则生效、摘掉则整组不生效、原生样式自然生效。所以 W5 能否成立，等价于
// **该面的规则是否全部带锚点**。这条把那个前提写成判据（否则将来有人在锚点外新增一条
// 同面规则，"关"就会回退不干净，而没有任何判据会红）。
console.log('\n⑨ W5：各面的锚点门控覆盖率（防"关掉后还剩一点玻璃味"）');
{
  // 面 → { 成员选择器, 认定的锚点, 是否已完成 W5 }
  // ✅ **四个面全部 done: true**。`done` 字段保留是因为它让
  //    "哪些面回退干净、哪些还没有"在判据里**可见** —— 将来新增一个面时，
  //    若它的规则没有门控，把 done 设成 false 会立刻暴露出"已知未做"，而不是静默半成品。
  //    登记它们是为了让"哪些面回退干净、哪些没有"这件事**在判据里可见**，而不是靠记忆。
  const GATE = [
    { id: 'settings-window', member: /\[data-slot="settings\.section"\]/, anchor: /data-we-glass-window/, done: true },
    // ⚠️ member 的前瞻 (?!\)) 是**必需**的：顶栏那一族的选择器里也含同一个
    //    `[data-slot="sidebar"]` 座位锚（它是 div:has(> div:has(> [data-slot="sidebar"]))），
    //    不加前瞻会被算进左栏的覆盖统计里，而它们带的是 data-we-titlebar-glass 门 ⇒ 假红。
    //    判据：左栏那条以 `)` 收尾（选择器到此为止），顶栏那条后面还跟着外层的 `)`。
    { id: 'left-sidebar-override', member: /:has\(> \[data-slot="sidebar"\]\)(?!\))/, anchor: /data-we-left-sidebar/, done: true },
    // 标题栏：与左栏同族的"乙类"面，门是 body[data-we-titlebar-glass]
    // （开关），另加 html[data-windows-titlebar]（壳层形态锚，只出现在 Windows Electron）。
    // ⚠️ member 必须是**这一面自己的选择器形态**（[data-we-titlebar-anchor] 是插件运行时
    //    探针打的属性标记，见 src/effects.js 的 syncTitlebarAnchor），**不能**写成门控属性本身 ——
    //    两者写成同一条正则时，"这条规则丢了门控"会让它同时不再是 member ⇒ ungated 恒空、
    //    该面的 W5 判据**不可能红**（正是这条要防的失效模式：锚点外新增一条同面规则）。
    //    #235 起不再认宿主 CSS-module 构建哈希（pI_x6G_frame 之类，跨构建会漂）。
    { id: 'titlebar-override', member: /data-we-titlebar-anchor/, anchor: /data-we-titlebar-glass/, done: true },
    // W5 推广（本轮）：对话栏三条主规则已加 `[data-we-glass-chat]` 锚点。
    // ⚠️ 合并 #134：思考玻璃一族在对话面新增了「+」白釉 / 气泡清底等规则，它们的门是
    //    `data-we-thinking-glass`（默认关）—— 与 chat 门同样满足"关 ⇒ 整组不生效"，
    //    并入本面的合法锚点集合（回退干净的性质不变）。
    { id: 'glass-child-conversation', member: /data-(composer-card|question-key|plan-review-key|approval-key|plan-card)|_bubble|data-code-block-banner/, anchor: /data-we-glass-fallback|data-we-glass-chat|data-we-thinking-glass/, done: true },
    // ⚠️ 新登记面必须同步进 member：`[data-install-registry]`（#156② 注册表浮层的霜）当年
    //    只进了 SURFACES 的锚点清单、没进这里，于是"删掉效果规则"在这条棘轮上无感
    //    （§11 A1-2）。member 与 SURFACES[].anchors 是**两套**登记，新增面时两处都要动。
    // ADR-0016 第四刀：plugin-floaters 面**拆两层**——玻璃皮（门内，anchor 照旧）+ 基础层
    // （无门、只读 --we-panel-color 的实底几何，玻璃行停用时兜住公告/抽屉）。allowBaseLayer
    // = 基础层豁免判据：无门但 body 只读面板色/宿主令牌（**不读任何玻璃按面变量**）的规则
    // 不算违规——它不是漏门的玻璃规则，是行停用时的原生回退（ADR-0016 D2）。
    { id: 'plugin-floaters', member: /\.we-(update-notice|repo-panel)|\[data-install-registry\]/, anchor: /data-we-glass-floaters|data-we-glass-fallback/, allowBaseLayer: (r) => !/var\(--we-(floaters|blur|saturate|glass|surface-tint|readability|sidebar|content-surface|settings-window|chat)-/.test(r.body) && /--we-panel-color/.test(r.body), done: true },
    // #277：第三方浮层的实底底板（新面）。门 = data-we-floater-solid（设置键
    // floaterSolidBase，默认开）。成员 = 带这道门的 ARIA 浮层规则：
    // role="dialog" / role="alertdialog" 两条。它们**不**按面私有变量、只读全局
    // 的 --we-readability-base ⇒ tier global，不进 ④ 组接线对账。
    // ⚠️ 这一面的规则选择器里**不得出现 data-slot 等未登记锚点**（② 组会判红）——
    //    排除项一律用 :has() 以外的写法（见 glass-css.js 里那段的取舍说明）。
    { id: 'third-party-floater-solid', member: /data-we-floater-solid/, anchor: /data-we-floater-solid/, done: true },
    // #651：宿主内置会话面板补霜（member 是面板锚点而非门属性，摘掉 data-we-glass-page 时仍被 member 命中判为 ungated）。
    { id: 'session-panel', member: /\[data-session-panel\]/, anchor: /data-we-glass-page/, done: true },
  ];

  const results = GATE.map((g) => {
    const cov = anchorGateCoverageGlaze(CSS, g.member, g.anchor);
    if (g.allowBaseLayer) cov.ungated = cov.ungated.filter((h) => {
      const rule = cov.raw.find((r) => r.header.slice(0, 80) === h);
      return !(rule && g.allowBaseLayer(rule));
    });
    return { ...g, cov };
  });
  const doneBad = results.filter((g) => g.done && g.cov.ungated.length > 0);
  check('已完成 W5 的面：规则**全部**带锚点（关 ⇒ 回退干净）',
    doneBad.length === 0,
    doneBad.length
      ? doneBad.map((g) => g.id + ' 有 ' + g.cov.ungated.length + ' 条无锚点：' + JSON.stringify(g.cov.ungated.slice(0, 2))).join(' ; ')
      : results.filter((g) => g.done).map((g) => g.id + ' ' + g.cov.gated + '/' + g.cov.total).join(' · '));
  // 域非空地板：`results` 若被清空，上面那条 `every` 会**恒真**（空数组 every = true）——
  // "覆盖面"必须先有"域非空"这个前提，所以把它单列一条放在同一作用域里。
  // ⚠️ "未全部 done"那半条在**本仓当前状态恒假**（5 个 GATE 行按设计全是 `done: true`；
  //    `done` 只是"该面已推广 W5"的登记，不是覆盖面本身）⇒ 只落地"非空"地板，并把下面那条的
  //    或项（`未完成数 === 0 || …`）拆成"非空 且 每个未完成面都取到了规则"，不再靠左项短路。
  check('GATE 表非空（表被清空 ⇒ 覆盖面判据恒真）',
    results.length > 0,
    'GATE 登记 ' + results.length + ' 个面（已完成 ' + results.filter((g) => g.done).length + ' 个）');
  check('覆盖面：登记的面都真的取到了规则（防判据空转）',
    results.length > 0 && results.every((g) => g.cov.total > 0),
    results.map((g) => g.id + '=' + g.cov.total).join(' · '));
  check('未完成 W5 的面是**已知且登记**的（防"以为做了其实没做"）',
    results.length > 0 && results.filter((g) => !g.done).every((g) => g.cov.total > 0),
    results.filter((g) => !g.done).length
      ? '待推广：' + results.filter((g) => !g.done).map((g) => g.id + '(' + g.cov.ungated.length + ' 条无锚点)').join(' · ')
      : '全部 ' + results.length + ' 个面都已完成 W5');

  // 负对照（喂**同一个** anchorGateCoverage）：一条"同面无锚点"的合成规则必须被判出。
  const synthBad = 'body[data-we-glass-window] .x { color: red } .we-update-notice { backdrop-filter: blur(4px) }';
  const synthOk = 'body[data-we-glass-window] .x { color: red }';
  check('negative control: 同面但无锚点的规则会被判出',
    anchorGateCoverage(synthBad, /\.(x|we-update-notice)/, /data-we-glass-window/).ungated.length === 1
      && anchorGateCoverage(synthOk, /\.(x|we-update-notice)/, /data-we-glass-window/).ungated.length === 0);

  // ⚠️ **清理对称性**（这条是为一个真实缺陷补的）：`applyEffects` 写的每一个
  //    **门控属性**与**按面釉层变量**，`clearEffects` 都必须撤掉。
  //    实测踩到：W5 新增的 `data-we-glass-chat` / `data-we-glass-floaters` 与 W2–W4 的
  //    6 个按面变量**没进 clearEffects** ⇒ 插件被禁用 / HMR 卸载后，宿主 DOM 上仍留着
  //    属性、挂在它上面的规则组**照旧生效**（表现为"插件卸载了玻璃还在"）。
  //    这类残留只有卸载路径才暴露，日常切换看不出来 —— 所以必须写成判据。
  {
    const clearStart = EFFECTS.indexOf('function clearEffects');
    // ADR-0016 第三刀：玻璃摘除清单随 disposeGlassLayer 出户（在 face 的 glass-layer 段）——
    // clearBody 取"clearEffects 起到文件尾"即天然包含它（glass-layer 排在 effects 之后）。
    const clearBody = clearStart >= 0 ? uncommented(EFFECTS.slice(clearStart)) : '';
    // 从 applyEffects 里提取"会写出的门控属性"与"会写出的按面变量"
    const applyBody = clearStart >= 0 ? uncommented(EFFECTS.slice(0, clearStart)) : uncommented(EFFECTS);
    const wroteAttrs = [...new Set([...applyBody.matchAll(/setAttribute\("(data-we-[a-z-]+)"/g)].map((m) => m[1]))];
    const wroteVars = [...new Set([...applyBody.matchAll(/setProperty\("(--we-[a-z-]+)"/g)].map((m) => m[1]))]
      // 只查"按面"那一类（全局变量由 clearEffects 的既有清单负责，不在本判据范围）
      .filter((v) => /^--we-(settings-window|left-sidebar|floaters|chat)-/.test(v));
    // 判据（唯一实现）：某份 clearEffects 正文里，缺哪几个 applyEffects 写出的门控属性。
    // ⚠️ 正判据与负对照**必须**走同一个 `attrMiss`：负对照若把同样的过滤逻辑重写一遍
    //    （`wroteAttrs.some(...)`），"判据有牙"这件事在两条代码路径之间就无从保证。
    const attrMiss = (body) => wroteAttrs.filter((a) => !body.includes('removeAttribute("' + a + '")'));
    const attrMissed = attrMiss(clearBody);
    const varMiss = wroteVars.filter((v) => !clearBody.includes('"' + v + '"'));
    check('清理对称性：applyEffects 写的门控属性与按面变量，clearEffects 都撤得掉',
      attrMissed.length === 0 && varMiss.length === 0,
      (attrMissed.length || varMiss.length)
        ? '未撤：属性 ' + JSON.stringify(attrMissed) + ' 变量 ' + JSON.stringify(varMiss)
        : '属性 ' + wroteAttrs.length + ' 个 · 按面变量 ' + wroteVars.length + ' 个，全部成对');
    check('negative control: 从 clearEffects 里删掉一项会被同一条判据判出',
      (() => {
        const broken = clearBody.replace('removeAttribute("data-we-glass-chat")', '');
        return attrMiss(broken).length > 0;      // 同一个 attrMiss：缺项必须被它数出来
      })());
  }
}

// ═══ ⑩ 默认值可达性：这两态必须**真的取到值** ══════════════════════════════════
// 为什么单列一组：
// 前面几组多是**形态判据** —— 它们能证明"接线写对了"，却证明不了"接线在真实会话里可达"。
// 实测：`readOne` 把 `def` 丢掉 ⇒ `DEFAULTS` 里那几张表成了**死代码**，真实会话里恒为 `{}`，
// 于是"每个「独立配置」旋钮天生不动"、面板总开关显示为关 —— 用户看到的正是
// "控件在、开关滑杆动了没有任何视觉变化"。本组因此判**可达性**：全新会话（输入 `{}`）与
// 脏存档（键都是 `{}`）下都必须取出**等于各自默认值**的结果，且显式值必须存得住。
console.log('\n⑩ 默认值可达性（两态都必须真的取到值）');
{
  const canon = (o) => JSON.stringify(o && typeof o === 'object' && !Array.isArray(o)
    ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o);
  // 产品入口（唯一实现）：把"档里的原始内容"喂进 schema 消毒路径 —— 正判据与负对照都走它。
  const legacyIntoSchema = (raw) => SCHEMA.sanitizeFromSchema(raw, 'client') || {};
  // 判据（唯一实现）：一张玻璃模式表是否**就是**权威默认值 —— 正判据与负对照都喂它。
  const isDefaultModes = (table) => canon(table) === canon(SCHEMA.DEFAULTS.glassMode);
  const fresh = legacyIntoSchema({});
  const dirty = legacyIntoSchema({ glassMode: {}, glassChildren: {} });

  check('全新会话：两张表都等于各自的 DEFAULTS（既不是空对象，也不是 `{}`）',
    isDefaultModes(fresh.glassMode)
      && canon(fresh.glassChildren) === canon(SCHEMA.DEFAULTS.glassChildren),
    'mode = ' + JSON.stringify(fresh.glassMode) + ' · children = ' + JSON.stringify(fresh.glassChildren));

  check('脏存档自愈：键都是 `{}` 的存档也必须取出与全新会话**逐键相同**的两张表（缺陷输出不得永久生效）',
    isDefaultModes(dirty.glassMode) && canon(dirty.glassMode) === canon(fresh.glassMode)
      && canon(dirty.glassChildren) === canon(fresh.glassChildren),
    'mode = ' + JSON.stringify(dirty.glassMode) + ' · children = ' + JSON.stringify(dirty.glassChildren));

  const custom = legacyIntoSchema({ glassMode: { settingsWindow: 'custom' } });
  check('显式值存得住：「独立配置」的 `custom` 必须能持久化（"关 ⇒ 回原生"那一层已退役）',
    custom.glassMode && custom.glassMode.settingsWindow === 'custom',
    'mode.settingsWindow = ' + (custom.glassMode || {}).settingsWindow);

  // 退役的键必须**真的消失**（与 ④ 组"已删除的键必须真的消失"同一条纪律）。
  const retired = ['glassWindow', 'glassChildren'].filter((k) => k in SCHEMA.KINDS || k in SCHEMA.DEFAULTS);
  check('已退役的键必须真的消失：`glassWindow`（设置窗口液态玻璃）/ `glassChildren`（要不要玻璃）',
    retired.length === 0,
    retired.length ? '残留：' + retired.join(', ') : '两个键均已不存在（KINDS / DEFAULTS 均无）');

  const illegal = legacyIntoSchema({ glassMode: { sidebar: true, sidebarContent: 'yes' } });
  check('非法取值被挡：模式只认 `inherit` / `custom`（旧布尔 `true` 这类脏值不得原样进档）',
    illegal.glassMode && illegal.glassMode.sidebar === 'inherit' && illegal.glassMode.sidebarContent === 'inherit',
    'sidebar = ' + (illegal.glassMode || {}).sidebar + ' · sidebarContent = ' + (illegal.glassMode || {}).sidebarContent);

  // 负对照：把缺陷实现（丢掉 def + 只收 true）**读出来的表**喂进上面那条共用判据
  // `isDefaultModes` —— 必须红；再把它喂进**产品入口** `legacyIntoSchema` —— 产品必须把它补回默认值。
  // 这才是"灵敏度证明"：判据对**缺陷输出**有牙，而产品入口正是它被治愈的地方（所以上面几条正判据
  // 都必须走产品入口，否则同一段逻辑在两种输入下没有分辨力）。
  // ⚠️ 不许在这里断言**桩自身**的性质（`legacyBoolMap(...) === undefined`）——与产品无关。
  const legacyBoolMap = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) if (v === true) out[k] = true;
    return out;
  };
  // ⚠️ 这条负对照**自己也腐烂过一次**：它原先拿 `SCHEMA.DEFAULTS.glassChildren` 对照，而那个键在
  //    "要不要玻璃"退役时被删掉了 —— `canon(undefined)` 与任何对象都不等，于是这条判据**恒真**
  //    （从"有牙"退化成"摆设"）。教训：负对照里的**每个引用**都必须随被删的键一起改。
  //    （同类：`String(canon(...)).length > 2` 是"默认表确实非空"的守门，防它退化成 `{}` 之后仍然恒真。）
  const legacyOut = legacyBoolMap(undefined);                            // 丢 def ⇒ 空表（真实会话里就是 {}）
  const legacyOutCustom = legacyBoolMap({ settingsWindow: 'custom' });    // 只收 true ⇒ 显式 custom 也被吃掉
  check('negative control: 缺陷输出（丢 def / 只收 true）喂进同一条判据必须红；喂进产品入口必须被补回默认值',
    !isDefaultModes(legacyOut)
      && isDefaultModes(legacyIntoSchema({ glassMode: legacyOut }).glassMode)
      && legacyIntoSchema({ glassMode: legacyOutCustom }).glassMode.settingsWindow !== 'custom'
      && String(canon(SCHEMA.DEFAULTS.glassMode)).length > 2);
}

// ── 执行型沙箱（第 ⑪ / ⑫ 组共用，只此一份）──────────────────────────────────
// 真 `src/effects.js` 装进 `new Function`，配一个**可反复调用、可观测**的 DOM 替身。
// ⚠️ `effectsBody` / `BASE` / `mode` / `run` / `eff` 这几个短名字只服务本文件最后两组
//    （不是通用工具）；共用一份是为了**不复制机制**：第 ⑫ 组开头有它们各自的说明。
const effectsBody = stripExportBlocks(EFFECTS);
/** 沙箱里捕获到的执行期异常（TDZ / TypeError 这一类；§4.24 的教训）。 */
const runtimeErrors = [];
// ⚠️ "同一沙箱里连着调多次"是判「状态迁移无残留」的前提：§4.26 那类缺陷只在序列里现形
//    （上一档写下的值，下一档没撤）—— 单次调用的判据永远看不见它。
const makeSandbox = (body) => {
  const wrote = new Map();
  const attrs = new Map();
  const selection = {};
  const style = {
    setProperty: (k, v) => { wrote.set(k, String(v)); },
    removeProperty: (k) => { wrote.delete(k); },
  };
  const bodyEl = {
    style,
    setAttribute: (k, v) => { attrs.set(k, String(v)); },
    removeAttribute: (k) => { attrs.delete(k); },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    hasAttribute: (k) => attrs.has(k),
    offsetHeight: 1,
  };
  const stub = {
    selection,
    document: { body: bodyEl, getElementById: () => null, documentElement: { style } },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    GLASS_SATURATE: 1.3, SCRIM_ID: 'we-scrim', LAYER_ID: 'we-layer',
    adapterCaps: () => ({ target: 'plain-browser' }),
    detectMicaSupport: () => true, detectSoftwareRender: () => false,
    useLegacySaturateCoupling: () => false,
    weClampSurfaceColor: (hex) => hex,
    sanitizeExtraGlassSelectors: SCHEMA.sanitizeExtraGlassSelectors,
    snapshotHostFontDefaults: () => {}, applyComponentFonts: () => {},
    removeFontStyles: () => {}, removeComponentFonts: () => {},
    applyCaretStyles: () => {}, removeCaretStyles: () => {}, syncSceneAudio: () => {},
    resolveWallpaperFadeBg: () => '#000000',
    // 真实 Bundle 里 src/ui/glass-theme.js 与本文件同作用域；跟随系统关闭（默认）时等价于旧三态归一。
    glassThemeEffectiveMode: (mode) => (mode === 'light' || mode === 'dark') ? mode : 'glass',
  };
  const scope = new Proxy(stub, {
    has: (t, k) => (k in t) || !(k in globalThis),
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set: () => true,
  });
  const mod = new Function('__scope', 'with (__scope) { ' + body
    + '\nreturn { applyEffects, applyGlassLayer }; }')(scope);
  return {
    wrote, attrs,
    /** 按覆盖调一次；覆盖**累加**（模拟用户连续改设置）。 */
    call: (patch) => {
      Object.assign(selection, patch);
      try { mod.applyEffects(); mod.applyGlassLayer(); } catch (e) { runtimeErrors.push(String((e && e.message) || e)); }
    },
  };
};
const BASE = {
  scrim: 0.25, wallpaperOpacity: 0, accent: '#4f8cff', glassColor: '#ffffff', glassAlpha: 60,
  blur: 0, border: 0.35, fontCustom: false, caretColor: '', sidebarGlass: true, glassWindow: true,
  glassFidelity: 100, chatGlassFidelity: 100, conversationColor: '#ffffff',
  sidebarBlur: 0, sidebarAlpha: 0, sidebarColor: '#ffffff',
  sidebarContentAlpha: 0, sidebarContentColor: '',
  settingsWindowBlur: 60, settingsWindowTransparency: 60,
  leftSidebarGlass: true, leftSidebarBlur: 60, leftSidebarTransparency: 60,
  floatersBlur: 60, floatersTransparency: 60,
  glassChildren: { settingsWindow: true, conversation: true, floaters: true },
  glassMode: {},
  wallpaperBlur: 0, backgroundBrightness: 100, backgroundContrast: 100, backgroundSaturate: 100,
  objectFit: 'cover', flip: false,
  // 消费端不再按"缺键 = 默认开"猜值；这些是规范化 selection 必须显式带的布尔项。
  tableReadability: true, chatBottomClip: true, floaterSolidBase: true,
  marketStickyClip: true, glassBetaStatusDock: true,
};
// 一个"两态"开关：true = 每个面都 `'custom'`（读自己的值），false = 每个面都 `'inherit'`。
const mode = (on) => ({
  glassMode: {
    settingsWindow: on ? 'custom' : 'inherit', conversation: on ? 'custom' : 'inherit',
    floaters: on ? 'custom' : 'inherit', leftSidebar: on ? 'custom' : 'inherit',
    sidebar: on ? 'custom' : 'inherit', sidebarContent: on ? 'custom' : 'inherit',
  },
});
const run = (body, patch) => { const b = makeSandbox(body); b.call(Object.assign({}, BASE, patch)); return b; };
/** 同 `run`，但换一份基准 selection（用于「深浅玻璃色不同」这类必须另起基准的判据）。 */
const runOn = (body, patch, base) => { const b = makeSandbox(body); b.call(Object.assign({}, base || BASE, patch)); return b; };
// CSS 内层兜底的**单层链**解析：`var(--we-<面>-x, var(--we-global, lit))` ⇒ 没被 JS 写出的
// 变量实际取到哪个值。这是第 ⑫ 组"与管道形状解耦"的关键：R2 把这些兜底删掉之后该组不用改。
const FALLBACK = new Map();
for (const m of STYLES_TEXT.matchAll(/var\((--we-[a-z0-9-]+),\s*(var\(--we-[a-z0-9-]+,\s*[^)]+\)|[^)]+)\)/g)) {
  if (!FALLBACK.has(m[1])) FALLBACK.set(m[1], m[2].trim());
}
const eff = (box, name) => {
  if (box.wrote.has(name)) return box.wrote.get(name);
  const fb = FALLBACK.get(name);
  if (fb === undefined) return '(无人定义)';
  const inner = /^var\((--we-[a-z0-9-]+),\s*([^)]+)\)$/.exec(fb);
  if (inner) return box.wrote.has(inner[1]) ? box.wrote.get(inner[1]) : inner[2].trim();
  return fb;
};

// #532 S2-1：右栏降霜是执行型门控，不只判纯函数。真 applyGlassLayer 在四种播放态
// 之间切换时，body 属性必须成对写出/摘除，且不改右栏设置或可读性变量。
console.log('\n#532 S2-1 右栏降霜门（执行型）');
{
  const live = { playing: true, url: 'blob:we-test-wallpaper', type: 'video', videoPlaying: true, liveGlassBlurYield: true };
  const box = makeSandbox(effectsBody);
  box.call({ ...BASE, ...live });
  check('#532 S2-1 开关开启且视频真实在播时会写出右栏降霜门（常量 + 玻璃在配）',
    box.attrs.get('data-we-right-blur-yield') === 'on' && box.attrs.get('data-we-sidebar-glass') === 'on',
    'data-we-right-blur-yield=' + box.attrs.get('data-we-right-blur-yield'));
  box.call({ playing: false });
  check('#532 S2-1 用户暂停后同一运行时立即摘门，原磨砂规则恢复',
    !box.attrs.has('data-we-right-blur-yield'),
    'data-we-right-blur-yield=' + box.attrs.get('data-we-right-blur-yield'));
  box.call({ playing: true, type: 'scene', sceneLiveActive: true, videoPlaying: false });
  check('#532 S2-1 切到实时场景后门重新写出',
    box.attrs.get('data-we-right-blur-yield') === 'on');
  box.call({ type: 'image' });
  check('#532 S2-1 切到静态图片后门立即摘掉，不留上一张壁纸的状态',
    !box.attrs.has('data-we-right-blur-yield'));

  const offBox = makeSandbox(effectsBody);
  offBox.call({ ...BASE, ...live, liveGlassBlurYield: false });
  check('#532 S2-1 开关关闭时，即使视频真实在播也不得摘磨砂',
    !offBox.attrs.has('data-we-right-blur-yield'));
  const defaultBox = makeSandbox(effectsBody);
  defaultBox.call({ ...BASE, ...live, liveGlassBlurYield: undefined });
  check('#532 S2-1 老用户 / 未带新键时默认保留原磨砂（不是默认开启）',
    !defaultBox.attrs.has('data-we-right-blur-yield'));

  const controls = run(effectsBody, live);
  check('#532 S2-1 降霜只摘右栏滤镜：右栏玻璃总开关和模糊/颜色变量仍照常写出',
    controls.attrs.get('data-we-sidebar-glass') === 'on' && controls.wrote.has('--we-sidebar-blur')
      && controls.wrote.has('--we-sidebar-color') && controls.attrs.get('data-we-right-blur-yield') === 'on',
    'sidebar-glass=' + controls.attrs.get('data-we-sidebar-glass')
      + ' blur=' + controls.wrote.get('--we-sidebar-blur') + ' color=' + controls.wrote.get('--we-sidebar-color'));
}

// 方案 A：内圆壳底板降霜是执行型门控（与 #532 S2-1 同构）。真 applyGlassLayer 在四种播放态
// 之间切换时，body 属性 `data-we-shell-blur-yield` 必须成对写出/摘除。
console.log('\n方案 A：内圆底板降霜门（执行型）');
{
  const live = { playing: true, url: 'blob:we-test-wallpaper', type: 'video', videoPlaying: true,
    liveShellBlurYield: true, themeMode: 'glass', glassInnerCornersBeta: true };
  const box = makeSandbox(effectsBody);
  box.call({ ...BASE, ...live });
  check('方案 A 开关开启且视频真实在播时会写出内圆底板降霜门',
    box.attrs.get('data-we-shell-blur-yield') === 'on',
    'data-we-shell-blur-yield=' + box.attrs.get('data-we-shell-blur-yield'));
  box.call({ playing: false });
  check('方案 A 用户暂停后同一运行时立即摘门，原内圆磨砂规则恢复',
    !box.attrs.has('data-we-shell-blur-yield'),
    'data-we-shell-blur-yield=' + box.attrs.get('data-we-shell-blur-yield'));
  box.call({ playing: true, type: 'scene', sceneLiveActive: true, videoPlaying: false });
  check('方案 A 切到实时场景后门重新写出',
    box.attrs.get('data-we-shell-blur-yield') === 'on');
  box.call({ type: 'image' });
  check('方案 A 切到静态图片后门立即摘掉，不留上一张壁纸的状态',
    !box.attrs.has('data-we-shell-blur-yield'));

  const offBox = makeSandbox(effectsBody);
  offBox.call({ ...BASE, ...live, liveShellBlurYield: false });
  check('方案 A 开关显式关闭时，即使视频真实在播也不得摘内圆磨砂',
    !offBox.attrs.has('data-we-shell-blur-yield'));
  const offSettingsBox = makeSandbox(effectsBody);
  offSettingsBox.attrs.set('data-we-settings-yield', '1');
  offSettingsBox.call({ ...BASE, ...live, liveShellBlurYield: false });
  check('方案 A 开关显式关闭时，设置窗打开也不得绕过用户选择去摘内圆磨砂',
    !offSettingsBox.attrs.has('data-we-shell-blur-yield'),
    'data-we-shell-blur-yield=' + offSettingsBox.attrs.get('data-we-shell-blur-yield'));
  offSettingsBox.call({ liveShellBlurYield: true });
  check('方案 A 设置窗保持打开时重新开启开关，立即写出降霜门',
    offSettingsBox.attrs.get('data-we-shell-blur-yield') === 'on');
  offSettingsBox.call({ liveShellBlurYield: false });
  check('方案 A 设置窗保持打开时重新关闭开关，立即摘门恢复内圆磨砂',
    !offSettingsBox.attrs.has('data-we-shell-blur-yield'));
  const defaultBox = makeSandbox(effectsBody);
  defaultBox.call({ ...BASE, ...live, liveShellBlurYield: undefined });
  check('方案 A 未带新键 / 缺省时按 DEFAULTS=false = 在播也保留磨砂',
    !defaultBox.attrs.has('data-we-shell-blur-yield'));
  // 交叉：显式关掉内圆降霜、只开右栏降霜时，两块门互不影响（两键独立）。
  const crossBox = makeSandbox(effectsBody);
  crossBox.call({ ...BASE, ...live, liveShellBlurYield: false, liveGlassBlurYield: true });
  check('方案 A 只开右栏降霜开关不得连带摘底板霜（两键独立）',
    crossBox.attrs.get('data-we-right-blur-yield') === 'on' && !crossBox.attrs.has('data-we-shell-blur-yield'));
  // 浅/深色非玻璃模式：内圆门也不得写出（与右栏门同一主题门）。
  const lightBox = makeSandbox(effectsBody);
  lightBox.call({ ...BASE, ...live, themeMode: 'light' });
  check('方案 A 浅色非玻璃模式下不得写出内圆底板降霜门',
    !lightBox.attrs.has('data-we-shell-blur-yield'));
  // 外圆 / 普通玻璃：实时播放时 shell backdrop 不参与 ⇒ 不得写门（weShellBlurYields 只对内圆）。
  const outerBox = makeSandbox(effectsBody);
  outerBox.call({ ...BASE, ...live, glassInnerCornersBeta: false });
  check('方案 A 外圆模式实时播放时不得写出内圆底板降霜门',
    !outerBox.attrs.has('data-we-shell-blur-yield'));
  // ⚠️ 但 外圆 + 设置窗打开 必须写门：外圆也有全屏遮罩/设置窗玻璃的 backdrop-filter，
  // 实测外圆+设置窗 同样 100%（2026-12-19 用户回归）。设置窗让路降霜不分内外圆。
  const outerSettingsBox = makeSandbox(effectsBody);
  outerSettingsBox.attrs.set('data-we-settings-yield', '1');
  outerSettingsBox.call({ ...BASE, ...live, glassInnerCornersBeta: false });
  check('方案 A 外圆模式设置窗打开时必须写出降霜门（外圆也有遮罩/设置窗玻璃 blur，同样 100%）',
    outerSettingsBox.attrs.get('data-we-shell-blur-yield') === 'on');
  // 外圆 + 显式关闭 liveShellBlurYield：仍不得挂门（不绕过用户选择）。
  const outerOffSettingsBox = makeSandbox(effectsBody);
  outerOffSettingsBox.attrs.set('data-we-settings-yield', '1');
  outerOffSettingsBox.call({ ...BASE, ...live, glassInnerCornersBeta: false, liveShellBlurYield: false });
  check('方案 A 外圆模式显式关闭开关时，设置窗打开也不得挂降霜门',
    !outerOffSettingsBox.attrs.has('data-we-shell-blur-yield'));
}

// #629 设置窗遮罩模糊（默认关）：显式 true 才挂「允许模糊」偏好门；无门时 CSS 在设置窗打开时
// 摘遮罩模糊。它不改全局 --we-blur、遮罩浓度或设置窗自己的 --we-settings-window-blur（后者独立配置）。
console.log('\n#629 设置窗遮罩模糊门（执行型）');
{
  const box = makeSandbox(effectsBody);
  box.attrs.set('data-we-settings-yield', '1');
  box.call({ ...BASE, themeMode: 'glass', blur: 16, glassMode: { settingsWindow: 'custom' },
    settingsWindowBlur: 9, settingsMaskStrength: 100, settingsMaskBlur: true });
  check('#629 显式开启且玻璃模式写出允许模糊的偏好门；设置窗自身 9px 雾化与全局 16px 雾化各自保留',
    box.attrs.get('data-we-glass-page') === 'on'
      && box.attrs.get('data-we-settings-mask-blur') === 'on'
      && box.wrote.get('--we-blur') === '16px'
      && box.wrote.get('--we-settings-window-blur') === '9px'
      && box.wrote.get('--we-mask-strength') === '1',
    'maskBlur=' + box.attrs.get('data-we-settings-mask-blur')
      + ' global=' + box.wrote.get('--we-blur')
      + ' own=' + box.wrote.get('--we-settings-window-blur')
      + ' mask=' + box.wrote.get('--we-mask-strength'));
  box.call({ settingsMaskBlur: false });
  check('#629 同一运行时关闭开关立即摘门（默认档遮罩不模糊），全局与设置窗自身雾化仍不变',
    !box.attrs.has('data-we-settings-mask-blur')
      && box.wrote.get('--we-blur') === '16px'
      && box.wrote.get('--we-settings-window-blur') === '9px');
  box.call({ settingsMaskBlur: true });
  check('#629 设置窗保持打开时重新开启立即写回门',
    box.attrs.get('data-we-settings-mask-blur') === 'on');
  box.call({ themeMode: 'light' });
  check('#629 浅色非玻璃态不挂偏好门（与 data-we-glass-page 同批失效）',
    !box.attrs.has('data-we-settings-mask-blur') && !box.attrs.has('data-we-glass-page'));
  box.call({ themeMode: 'glass' });
  check('#629 切回玻璃态且开关仍为 true 时门重新写出',
    box.attrs.get('data-we-settings-mask-blur') === 'on');

  const offBox = makeSandbox(effectsBody);
  offBox.attrs.set('data-we-settings-yield', '1');
  offBox.call({ ...BASE, themeMode: 'glass', settingsMaskBlur: false });
  check('#629 默认 / 显式关闭时设置窗打开也不挂门（CSS 默认档摘掉遮罩模糊）',
    !offBox.attrs.has('data-we-settings-mask-blur'));
  const defaultBox = makeSandbox(effectsBody);
  defaultBox.attrs.set('data-we-settings-yield', '1');
  defaultBox.call({ ...BASE, themeMode: 'glass', settingsMaskBlur: undefined });
  check('#629 缺键旧存档按 false 回退，默认不模糊设置窗遮罩',
    !defaultBox.attrs.has('data-we-settings-mask-blur'));
}

// 内圆模式的「窗口外框」是统一开关：外圆配置常见的“仅左侧栏开、标题栏关”混合态
// 切到内圆后默认关闭外框玻璃（两侧门一起摘），两侧都开才生效；外圆原行为不变。
console.log('\n内圆模式「窗口外框」默认关闭（执行型）');
{
  const mixed = makeSandbox(effectsBody);
  mixed.call({ ...BASE, themeMode: 'glass', glassInnerCornersBeta: true,
    leftSidebarGlass: true, titlebarGlass: false });
  check('内圆 + 继承外圆的仅左侧栏开混合态 ⇒ 两侧玻璃门都摘（窗口外框默认关闭）',
    !mixed.attrs.has('data-we-left-sidebar') && !mixed.attrs.has('data-we-titlebar-glass')
      && !mixed.attrs.has('data-we-left-sidebar-follow'),
    'left=' + mixed.attrs.get('data-we-left-sidebar') + ' title=' + mixed.attrs.get('data-we-titlebar-glass'));
  mixed.call({ titlebarGlass: true });
  check('内圆下左右两侧都开 ⇒ 窗口外框两侧门都挂（跟随外框可开启）',
    mixed.attrs.get('data-we-left-sidebar') === 'on'
      && mixed.attrs.get('data-we-titlebar-glass') === 'on'
      && mixed.attrs.get('data-we-left-sidebar-follow') === 'on');
  mixed.call({ leftSidebarGlass: false });
  check('内圆下只留下标题栏开 ⇒ 同样按外框关闭摘两侧门',
    !mixed.attrs.has('data-we-left-sidebar') && !mixed.attrs.has('data-we-titlebar-glass'));
  mixed.call({ glassInnerCornersBeta: false, leftSidebarGlass: true, titlebarGlass: false });
  check('切回外圆仍尊重原左侧栏液态玻璃偏好（内圆默认关闭不改写外圆配置）',
    mixed.attrs.get('data-we-left-sidebar') === 'on'
      && !mixed.attrs.has('data-we-titlebar-glass'));
}

// ═══ ⑪ 按面变量必须**无条件写出**（"不写 ≠ 撤销"的正面形式；R1 起）════════════
// 历史：这些变量原先走"**写 / 撤**两态" —— 独立档写、跟随档撤。
// 而 CSS 的 `var(--we-x, 兜底)` **只在 `--we-x` 未定义时**才取兜底；变量一旦被写到
// `document.body.style` 上，它就一直是"已定义"的 ⇒ 只是"跳过写入"会把上一档的旧值留在
// body 上，表现为"关掉独立配置后没接受全局配置，而是保留自己的配置"（用户实测原话）。
//
// R1 把这一整类**从结构上取消**：每档都算出正确的值并写出，于是不存在"该撤没撤"。
// 本组随之判它的**正面形式**，而且是**执行证据**（不是看源码文本）：
//   · 每个按面变量在 **独立 / 跟随 / 门控关** 三档下都必须**被写出**（CSS 永远取不到兜底）
//   · `applyEffects` 里**不得再有**这些变量的 `removeProperty`（写/撤两态必须绝迹）
console.log('\n⑪ 按面变量必须无条件写出（不写 ≠ 撤销 ⇒ 一律写）');
{
  const PARAM_VARS = [
    '--we-settings-window-blur', '--we-settings-window-alpha',
    '--we-left-sidebar-blur', '--we-left-sidebar-alpha',
    '--we-floaters-blur', '--we-floaters-alpha',
  ];
  const MODES = [
    ['独立档', mode(true)],
    ['跟随档', mode(false)],
    ['门控关', Object.assign({}, mode(false), {
      glassChildren: { settingsWindow: false, conversation: false, floaters: false },
      leftSidebarGlass: false, sidebarGlass: false,
    })],
  ];
  const unwritten = [];
  for (const [label, patch] of MODES) {
    const box = run(effectsBody, patch);
    for (const v of PARAM_VARS) if (!box.wrote.has(v)) unwritten.push(label + '：' + v);
  }
  check('无条件写出：' + PARAM_VARS.length + ' 个按面变量在 独立 / 跟随 / 门控关 三档下都必须被写出',
    PARAM_VARS.length >= 6 && unwritten.length === 0,
    unwritten.length
      ? '没写出（CSS 会去取内层兜底 ⇒ 等于又回到"看谁最后写过"）：' + JSON.stringify(unwritten)
      : PARAM_VARS.length + ' 个 × ' + MODES.length + ' 档 = ' + (PARAM_VARS.length * MODES.length) + ' 次全部写出');

  const clearStart = EFFECTS.indexOf('function clearEffects');
  const applyRaw = clearStart >= 0 ? EFFECTS.slice(0, clearStart) : EFFECTS;
  const leftRemoves = PARAM_VARS.filter((v) => applyRaw.includes('removeProperty("' + v + '")'));
  check('「写 / 撤两态」必须绝迹：applyEffects 里不得再撤这些变量（撤只在 clearEffects 的卸载路径）',
    leftRemoves.length === 0,
    leftRemoves.length ? '仍有撤除分支：' + JSON.stringify(leftRemoves) : '零撤除分支');

  // 负对照：把某一处写出改成永不执行的 `if (false)`（复刻"有条件才写"）⇒ 第一条必须判出
  const MUT = 's.setProperty("--we-floaters-blur",';
  if (!effectsBody.includes(MUT)) throw new Error('⑪ 负对照没找到目标写出（判据会变成假绿）');
  const disabled = effectsBody.split(MUT).join('if (false) s.setProperty("--we-floaters-blur",');
  check('negative control: 把一处写出改成 `if (false)`（复刻"有条件才写"）后必须被判出',
    !run(disabled, mode(false)).wrote.has('--we-floaters-blur'));
}

// ═══ ⑫ 语义表（执行型 · 扰动自证）═══════════════════════════════════════════
// 为什么要有这一组（§10.6 的 R0）：前面 ①–⑪ **全部**是对源码文本的判据 —— 它们能证明
// "接线写对了"，但**证明不了用户会看到什么**。本目标连着踩了三层缺陷（§4.24 部署态 /
// §4.25 可达性 / §4.26 状态迁移），三次都缺同一条基线。
//
// 本组给语义下定义的方式刻意**不抄任何公式**（抄公式＝把机制复制一份，机制一改判据就假红/假绿），
// 而是用**扰动自证**：
//   · 「跟随全局」= 有效取值**只随全局键**动（改本面键不动）
//   · 「独立」    = 有效取值**只随本面键**动（改全局键不动）
//   · 「关」      = 该面的门控属性**不存在**
// 这三条正是用户口径的直译：他报的"关闭时没有接受全局配置，而是保留自己的配置"，
// 就是"跟随全局"那一条不成立 —— 而旧的九组守卫**没有一条**判得出它（§4.26 就是这么漏的）。
//
// "有效取值"必须**与机制无关**：JS 写了就用写的值；没写就跟 CSS 的**内层兜底**走
// （单层链 `var(--we-<面>-x, var(--we-global, lit))`）。于是 R1（条件写 → 无条件写）与
// R2（去掉内层兜底）都**不需要改本组** —— 它测的是语义，不是管道形状。
console.log('\n⑫ 语义表（执行型 · 扰动自证：跟随全局 / 独立 / 关 / 状态迁移无残留）');
{
  // 沙箱 / BASE / mode / run / FALLBACK / eff 由**模块级共享**（见第 ⑪ 组之前的那一段）：
  // 第 ⑪、⑫ 两组用同一份，不复制机制。

  // ── 语义表：面 × 参数（own = 本面自己的键，glob = 全局键；[键, 基准值, 扰动值]）──
  // ⚠️ **扰动值必须能穿过可读性钳制**（第一版本判据在这里假红过一次，值得记下）：
  //    `--we-chat-surface-tint-*` 的值经 `weClampSurfaceColor(色, 主题, 保真度)`，它把亮度
  //    钳进可读带（浅色主题**有下限**）。所以用两个"都低于下限"的灰（`#101010` vs `#e0e0e0`）
  //    去扰动，会被下限抬成同一个 `#e9e9e9` ⇒ 判据报"推不动"，而**产品是对的**。
  //    颜色类的扰动因此一律取**跨色相**的值：色相差异不会被亮度钳制吸收。
  const TABLE = [
    { surf: 'settingsWindow', label: '设置窗口·模糊', gate: 'data-we-glass-window', v: '--we-settings-window-blur', own: ['settingsWindowBlur', 5, 42], glob: ['blur', 0, 33] },
    { surf: 'settingsWindow', label: '设置窗口·透明度', gate: 'data-we-glass-window', v: '--we-settings-window-alpha', own: ['settingsWindowTransparency', 5, 50], glob: ['glassAlpha', 60, 5] },
    { surf: 'leftSidebar', label: '左侧栏·模糊', gate: 'data-we-left-sidebar', v: '--we-left-sidebar-blur', own: ['leftSidebarBlur', 5, 42], glob: ['blur', 0, 33] },
    { surf: 'leftSidebar', label: '左侧栏·透明度', gate: 'data-we-left-sidebar', v: '--we-left-sidebar-alpha', own: ['leftSidebarTransparency', 5, 50], glob: ['glassAlpha', 60, 5] },
    { surf: 'floaters', label: '插件浮层·模糊', gate: 'data-we-glass-floaters', v: '--we-floaters-blur', own: ['floatersBlur', 5, 42], glob: ['blur', 0, 33] },
    { surf: 'floaters', label: '插件浮层·透明度', gate: 'data-we-glass-floaters', v: '--we-floaters-alpha', own: ['floatersTransparency', 5, 50], glob: ['glassAlpha', 60, 5] },
    { surf: 'conversation', label: '对话栏·保真度', gate: 'data-we-glass-chat', v: '--we-chat-glass-fidelity', own: ['chatGlassFidelity', 20, 90], glob: ['glassFidelity', 100, 40] },
    { surf: 'conversation', label: '对话栏·颜色', gate: 'data-we-glass-chat', v: '--we-chat-surface-tint-rgb-light', own: ['conversationColor', '#ff0000', '#00ff00'], glob: ['glassColor', '#0000ff', '#ffff00'] },
    { surf: 'sidebar', label: '右侧栏·模糊', gate: 'data-we-sidebar-glass', v: '--we-sidebar-blur', own: ['sidebarBlur', 0, 120], glob: ['blur', 0, 33] },
    { surf: 'sidebar', label: '右侧栏·颜色', gate: 'data-we-sidebar-glass', v: '--we-sidebar-color', own: ['sidebarColor', '#ff0000', '#00ff00'], glob: ['glassColor', '#0000ff', '#ffff00'] },
    { surf: 'sidebarContent', label: '内容面·透明度', gate: null, v: '--we-content-surface-alpha', own: ['sidebarContentAlpha', 0, 40], glob: ['glassAlpha', 60, 5] },
  ];

  const rows = TABLE.map((row) => {
    const withOwn = (val, gval, on) => run(effectsBody, Object.assign({}, mode(on), { [row.own[0]]: val, [row.glob[0]]: gval }));
    const cBase = withOwn(row.own[1], row.glob[1], true);
    const iBase = withOwn(row.own[1], row.glob[1], false);
    const dflt = SCHEMA.sanitizeFromSchema({}, 'client').glassMode;
    const dBase = run(effectsBody, { glassMode: dflt, [row.glob[0]]: row.glob[1] });
    return {
      row,
      customOwn: eff(withOwn(row.own[2], row.glob[1], true), row.v) !== eff(cBase, row.v),
      customGlob: eff(withOwn(row.own[1], row.glob[2], true), row.v) !== eff(cBase, row.v),
      inheritOwn: eff(withOwn(row.own[2], row.glob[1], false), row.v) !== eff(iBase, row.v),
      inheritGlob: eff(withOwn(row.own[1], row.glob[2], false), row.v) !== eff(iBase, row.v),
      defaultGlob: eff(run(effectsBody, { glassMode: dflt, [row.glob[0]]: row.glob[2] }), row.v) !== eff(dBase, row.v),
      base: eff(iBase, row.v),
    };
  });

  check('执行期零异常（TDZ / TypeError 这一类必须由判据挡下，而不是靠用户实测 —— §4.24 的教训）',
    runtimeErrors.length === 0,
    runtimeErrors.length ? [...new Set(runtimeErrors)].slice(0, 3).join(' · ') : '真 effects.js 在本组全部调用里零抛错');

  check('覆盖面地板：语义表覆盖 ' + TABLE.length + ' 个"面×参数"，且每个的有效取值都可解析',
    TABLE.length >= 10 && rows.every((r) => r.base !== '(无人定义)'),
    '行数 ' + TABLE.length + ' · 无内层兜底也无写入者的情况：'
      + (rows.filter((r) => r.base === '(无人定义)').map((r) => r.row.label).join(', ') || '无'));

  const customBad = rows.filter((r) => !(r.customOwn && !r.customGlob));
  check('独立档：改**本面键**必须推动有效取值、改**全局键**必须不动',
    customBad.length === 0,
    customBad.length ? customBad.map((r) => r.row.label).join(', ') : rows.length + ' 行全部成立');

  const inheritBad = rows.filter((r) => !(r.inheritGlob && !r.inheritOwn));
  check('跟随档：改**全局键**必须推动有效取值、改**本面键**必须不动（用户口径的直译）',
    inheritBad.length === 0,
    inheritBad.length ? inheritBad.map((r) => r.row.label).join(', ') : rows.length + ' 行全部成立');

  // 独立档 + **本面键没设过值**（#324）：`conversationColor` 这类键在 schema 里没有默认值，
  // 用户只翻「独立配置」开关、没点色板时它是 undefined。旧管道直接把它交给
  // weClampSurfaceColor，颜色一缺就掉到主题常量（深色 #0d1524 / 浅色 #ffffff）——
  // 面板看着"跟随全局"、画面却是另一块板（用户实测：关掉独立配置立刻恢复）。
  // 判据：own 取 undefined、custom 档下扰动全局键，有效取值必须**跟着动**。
  // 负对照：旧写法（`glassModeOn ? profileValue : globalValue`）下它是主题常量 ⇒ 判红。
  const emptyBad = rows.filter((r) => {
    const emptyBase = run(effectsBody, Object.assign({}, mode(true), { [r.row.own[0]]: undefined, [r.row.glob[0]]: r.row.glob[1] }));
    const emptyPert = run(effectsBody, Object.assign({}, mode(true), { [r.row.own[0]]: undefined, [r.row.glob[0]]: r.row.glob[2] }));
    return eff(emptyBase, r.row.v) === eff(emptyPert, r.row.v);
  });
  check('独立档但本面键未设值：必须回落全局（改全局键要推动有效取值，不能掉到主题常量）',
    emptyBad.length === 0,
    emptyBad.length ? emptyBad.map((r) => r.row.label).join(', ') : rows.length + ' 行全部回落全局');

  // 默认档：全新会话（glassMode 用 schema 消毒出来的**真默认值**）下应当全部跟随全局。
  // ⚠️ 已知偏差走**登记表**（不空转：登记了却不再偏差的必须删掉那条）—— 这样"现状偏差"
  //    既不会把树判红，也不会被遗忘；R3 把默认改成 inherit 时，这条登记会自动要求删除。
  // ⚠️ R3b（§10.16）起这里**必须是空的**：语义迁移把每个面的默认都改成"跟随全局"，
  //    上面那条"默认档：每个面都应当跟随全局"因此对**所有**面成立。
  //    这张表当初就是为"承认现状偏差、但不让它被遗忘"而设的 —— 偏差没有了，留着任何一条
  //    都会被下面那条"登记表不空转"判红（这正是它的设计意图：改动被迫显式）。
  const KNOWN_DEFAULT_DEVIATIONS = {};
  const deviated = [...new Set(rows.filter((r) => !r.defaultGlob).map((r) => r.row.surf))];
  const unregistered = deviated.filter((s) => !KNOWN_DEFAULT_DEVIATIONS[s]);
  check('默认档：全新会话下每个面都应当跟随全局（改全局键必须推动有效取值）',
    unregistered.length === 0,
    unregistered.length ? '未登记的默认偏差：' + unregistered.join(', ')
      : (deviated.length ? '已登记偏差：' + deviated.join(', ') + '（R3 消除）' : '全部跟随全局'));
  const staleReg = Object.keys(KNOWN_DEFAULT_DEVIATIONS).filter((s) => !deviated.includes(s));
  check('已知偏差登记表不空转：登记了却已不偏差的，必须删掉那条登记',
    staleReg.length === 0,
    staleReg.length ? '已失效的登记：' + staleReg.join(', ') : '登记 ' + deviated.length + ' 个，全部仍在偏差');

  // 门控属性：
  //   · **恒挂**（"要不要玻璃"那一层已退役）：设置窗口 / 对话栏 / 插件浮层 —— 任何输入下都必须在，
  //     而且源码里**不许**再有摘除分支（那条路正是被删掉的）。
  //   · **仍可切**：左侧栏液态玻璃 / 侧栏液态玻璃 —— 它们各有自己的总开关，开 ⇒ 挂、关 ⇒ 摘。
  const CONST_GATES = ['data-we-glass-window', 'data-we-glass-chat', 'data-we-glass-floaters'];
  const SWITCH_GATES = [
    { gate: 'data-we-left-sidebar', on: { leftSidebarGlass: true }, off: { leftSidebarGlass: false }, label: '左侧栏液态玻璃' },
    { gate: 'data-we-sidebar-glass', on: { sidebarGlass: true }, off: { sidebarGlass: false }, label: '侧栏液态玻璃' },
  ];
  const gateBad = [];
  // ⚠️ "不许有摘除分支"只针对**写入侧**（applyGlass）；`clearEffects` 里的 removeAttribute 是
  //    插件停用时的清理路径，**必须**保留 —— 判据的扫描面切在 clearEffects 之前（同 ⑪ 组手法）。
  const clearAt = effectsBody.indexOf('function clearEffects');
  const applyPart = clearAt > 0 ? effectsBody.slice(0, clearAt) : effectsBody;
  for (const gate of CONST_GATES) {
    const any = run(effectsBody, Object.assign({}, mode(false), { leftSidebarGlass: false, sidebarGlass: false }));
    if (!any.attrs.has(gate)) gateBad.push(gate + '：未挂（这一层已退役 ⇒ 必须恒挂）');
    if (new RegExp('removeAttribute\\("' + gate + '"').test(applyPart)) gateBad.push(gate + '：写入侧仍有摘除分支');
  }
  for (const g of SWITCH_GATES) {
    const on = run(effectsBody, Object.assign({}, mode(false), g.on));
    const off = run(effectsBody, Object.assign({}, mode(false), g.off));
    if (!on.attrs.has(g.gate)) gateBad.push(g.label + '：开时未挂 ' + g.gate);
    if (off.attrs.has(g.gate)) gateBad.push(g.label + '：关时未摘 ' + g.gate);
  }
  check('门控属性：' + CONST_GATES.length + ' 个已退役的**恒挂**（且无摘除分支）· '
    + SWITCH_GATES.length + ' 个可切的成对',
    gateBad.length === 0,
    gateBad.length ? gateBad.join(' · ')
      : CONST_GATES.length + ' 个恒挂 + ' + SWITCH_GATES.length + ' 个成对');

  // ── 状态迁移无残留：**绕道**与**直达**的整张有效值表必须逐字节相同 ──────────
  // 定义同一终态的两条路：直达 = 一次调用到达；绕道 = 先全部独立 → 再全部关掉 → 再到终态。
  // 任何一处"该撤没撤"（§4.26 那一类）都会把上一档的残留带进终态 ⇒ 两张表不等。
  const FINAL = Object.assign({}, mode(false), { glassAlpha: 44, blur: 21, glassColor: '#123456' });
  const DETOUR = [
    Object.assign({}, mode(true), { glassAlpha: 5, blur: 3, glassColor: '#abcdef',
      settingsWindowBlur: 55, settingsWindowTransparency: 5,
      leftSidebarBlur: 55, leftSidebarTransparency: 5,
      floatersBlur: 55, floatersTransparency: 5, sidebarBlur: 150, sidebarColor: '#ff0000' }),
    Object.assign({}, BASE, { glassChildren: { settingsWindow: false, conversation: false, floaters: false } }),
    FINAL,
  ];
  const diffOf = (A, B, kind) => {
    const d = [];
    for (const k of new Set([...A.keys(), ...B.keys()])) if (A.get(k) !== B.get(k)) d.push(kind + ' ' + k);
    return d;
  };
  const compareDirectVsDetour = (body) => {
    const direct = run(body, FINAL);
    const detour = makeSandbox(body);
    for (const p of DETOUR) detour.call(Object.assign({}, BASE, p));
    return [...diffOf(direct.wrote, detour.wrote, '变量'), ...diffOf(direct.attrs, detour.attrs, '属性')];
  };
  const residual = compareDirectVsDetour(effectsBody);
  check('状态迁移无残留：绕道（独立 → 关 → 跟随）与直达的有效值表逐字节相同',
    residual.length === 0,
    residual.length ? residual.slice(0, 4).join(' · ') + (residual.length > 4 ? ' …共 ' + residual.length + ' 处' : '')
      : '两张表完全一致');

  // 负对照 ①：把一处写出**改成"只在独立档写"** —— 这正是 §4.26 的形状（条件写且不撤）。
  // R1 之后源码里已经没有 `else removeProperty` 可删了，所以负对照也跟着换成同一类缺陷的
  // **新形态**：绕道序列的阶段一（独立档）写过它，终态（跟随档）既不写也不撤 ⇒ 残留必须判出。
  const COND = 's.setProperty("--we-floaters-blur",';
  if (!effectsBody.includes(COND)) throw new Error('负对照①没找到目标写出（判据会变成假绿）');
  const conditionalWrite = effectsBody.split(COND).join(
    'if (selection.glassMode && selection.glassMode.floaters === "custom") s.setProperty("--we-floaters-blur",');
  check('negative control: 把一处写出改成"只在独立档写"（复刻 §4.26 的条件写且不撤）后，状态迁移判据必须判出',
    compareDirectVsDetour(conditionalWrite).length > 0);

  // 负对照 ②：把某个面"读谁"的两个实参对调（复刻"读错键"）⇒「独立档」判据必须判出
  const SWAP_FROM = 'glassValue("floaters", "blur", selection.floatersBlur, selection.blur)';
  if (!effectsBody.includes(SWAP_FROM)) throw new Error('负对照②没找到目标调用点');
  const swapped = effectsBody.split(SWAP_FROM)
    .join('glassValue("floaters", "blur", selection.blur, selection.floatersBlur)');
  const sBase = run(swapped, Object.assign({}, mode(true), { floatersBlur: 5, blur: 30 }));
  const sOwn = run(swapped, Object.assign({}, mode(true), { floatersBlur: 42, blur: 30 }));
  check('negative control: 把"读谁"的两个实参对调后，「独立档：本面键必须推动」必须判出',
    eff(sOwn, '--we-floaters-blur') === eff(sBase, '--we-floaters-blur'));
}

// ═══ ⑫b 玻璃色分主题（#159②）════════════════════════════════════════════════
// #159② 的交付物是"**同一份设置**在两套配色下取到**两个**釉色"。上面 ⑫ 组证不了它：
// 那里 `glassColor` 是**标量**（`#0000ff` / `#ffff00`），两侧必然同值 ⇒ 把 dark 那一侧
// 误读成 light，⑫ 组全绿，而用户在深色下看到的还是浅色釉（正是本项要修的那件事）。
// 所以这里喂一对**跨色相**的颜色，判四个变量两两分开；再判 `--we-glass-color` 仍是
// 浅色那一侧的**标量**（它是 `test/compat-harness-pages.mjs` 的页面观察量，不能变形）。
console.log('\n⑫b 玻璃色分主题（#159②：一对颜色 ⇒ 两套配色两个釉色）');
{
  const PAIR = { light: '#0000ff', dark: '#ffff00' };  // 跨色相（亮度钳制不吃色相，见 ⑫ 组开头的教训）
  const fx = { glassColor: PAIR, glassFidelity: 100, chatGlassFidelity: 100 };
  // 判据形态：**因果**而不是"两个值不相等"。把 dark 那一侧误读成 light 时，两个变量会经过
  // 不同的两道亮度钳制，输出**仍然不相等** ⇒ "不相等"型判据对这种走样是假绿。所以判
  // "浅色输出只由 light 那一半决定、深色输出只由 dark 那一半决定"：拿**两侧同色**的两份
  // 设置当基准，再要求交叉的那一份各自等于对应的基准。
  const judgesBothHalves = (body, seed) => {
    const both = run(body, seed);
    const soloL = run(body, Object.assign({}, seed, { glassColor: { light: PAIR.light, dark: PAIR.light } }));
    const soloD = run(body, Object.assign({}, seed, { glassColor: { light: PAIR.dark, dark: PAIR.dark } }));
    const l = (n) => eff(both, n);
    const wl = eff(soloL, '--we-surface-tint-light');
    const wd = eff(soloD, '--we-surface-tint-dark');
    return l('--we-surface-tint-light') === wl && l('--we-surface-tint-dark') === wd && wl !== wd;
  };
  const judgesBothHalvesChat = (body, seed) => {
    const both = run(body, seed);
    const soloL = run(body, Object.assign({}, seed, { glassColor: { light: PAIR.light, dark: PAIR.light } }));
    const soloD = run(body, Object.assign({}, seed, { glassColor: { light: PAIR.dark, dark: PAIR.dark } }));
    const l = (n) => eff(both, n);
    const wl = eff(soloL, '--we-chat-surface-tint-light');
    const wd = eff(soloD, '--we-chat-surface-tint-dark');
    return l('--we-chat-surface-tint-light') === wl && l('--we-chat-surface-tint-dark') === wd && wl !== wd;
  };
  const box = run(effectsBody, Object.assign({}, mode(true), fx));
  const chat = run(effectsBody, Object.assign({}, mode(false), fx));
  // ❶ 全局釉色（`src/effects.js`）：两侧各自只随自己那一半变
  check('分主题：--we-surface-tint-{light,dark} 各自只随自己那一半变（浅色输出不受 dark 影响，反之亦然）',
    judgesBothHalves(effectsBody, Object.assign({}, mode(true), fx)),
    'light=' + eff(box, '--we-surface-tint-light') + ' · dark=' + eff(box, '--we-surface-tint-dark'));
  // ❷ 同上，RGB 三元组那一对（消息气泡 / 输入框的 rgba() 槽位走它）
  check('分主题：--we-surface-tint-rgb-{light,dark} 也分开（两个变量都得写，不能只写一个）',
    box.wrote.has('--we-surface-tint-rgb-light') && box.wrote.has('--we-surface-tint-rgb-dark')
      && eff(box, '--we-surface-tint-rgb-light') !== eff(box, '--we-surface-tint-rgb-dark'),
    'rgb-light=' + eff(box, '--we-surface-tint-rgb-light') + ' · rgb-dark=' + eff(box, '--we-surface-tint-rgb-dark'));
  // ❸ 对话栏那一面（`packages/glass/src/glass.js` 的 applyGlass）同样要分开 —— 只在**跟随全局**那一档
  //    （custom 档读自己的 conversationColor，与玻璃色无关）
  check('分主题：对话栏的 --we-chat-surface-tint-{light,dark} 在跟随全局时也各自只随自己那一半变',
    judgesBothHalvesChat(effectsBody, Object.assign({}, mode(false), fx)),
    'light=' + eff(chat, '--we-chat-surface-tint-light') + ' · dark=' + eff(chat, '--we-chat-surface-tint-dark'));
  check('分主题：对话栏的 rgb 三元组同理分开',
    eff(chat, '--we-chat-surface-tint-rgb-light') !== eff(chat, '--we-chat-surface-tint-rgb-dark'));
  // ❹ `--we-glass-color` = 页面观察量：仍是**浅色那一侧**的标量（形状不许变）
  check('--we-glass-color 仍取浅色那一侧的标量（观察量只要求非空，形状不变）',
    eff(box, '--we-glass-color') === PAIR.light,
    '实际 ' + eff(box, '--we-glass-color'));
  // ❺ 侧栏那面**有意不分主题**（`--we-sidebar-color` 是 body 行内样式，压不过样式表；
  //    且它的消费者没有 `data-ds-dark-theme` 孪生）⇒ 取浅色那一侧。把它钉住，
  //    免得以后"顺手也分一下"（那会让深色下的侧栏在浅色主题里不可读）。
  check('侧栏玻璃色有意只跟浅色那一侧（分主题的例外，写在这里免得被当成漏做）',
    eff(chat, '--we-sidebar-color') === PAIR.light,
    '实际 ' + eff(chat, '--we-sidebar-color'));
  // ❻ 负对照：把 dark 那一侧误读成 light（#159② 最可能出现的实现走样）⇒ ❶❸ 必须判出
  const DARK_READ = /glassColorOf\(selection, "dark"\)/g;
  const darkReads = (effectsBody.match(DARK_READ) || []).length;
  if (darkReads === 0) throw new Error('负对照没找到 dark 取色点（判据会变成假绿）');
  const mutated = effectsBody.split(DARK_READ).join('glassColorOf(selection, "light")');
  check('negative control: 把 dark 那一侧误读成 light（共 ' + darkReads + ' 处）后，❶❸ 必须判出',
    !judgesBothHalves(mutated, Object.assign({}, mode(true), fx))
      && !judgesBothHalvesChat(mutated, Object.assign({}, mode(false), fx)));
}


// ═══ ⑬ CSS 契约：按面变量**零兜底** + 门控许可证 + 双向对账（R2 起）═══════════
// R2 去掉了样式表里 62 处按面变量的**内层兜底**（`var(--we-<面>-x, <兜底>)` → `var(--we-<面>-x)`）。
// 为什么可以去掉（**许可证**，本组要把它判住）：那些规则（至少）挂在
// **JS 写出的门控属性**之下 —— 整页那一族是 `data-we-glass-page`（`packages/glass/src/glass.js` 的
// applyGlass 恒挂：插件在跑就挂，与有没有壁纸无关），壁纸让开那一族是 `data-we-wallpaper`
// （`src/live-layer.js` 的 ACTIVE_ATTR）⇒ 规则匹配时 `applyEffects` 已经跑过、这些变量
// 已经写出来了。R1 又保证"每档都写"⇒ **兜底在原理上不可达**。
// ⚠️ 刻意**不动**的：`--we-readability-*` / `--we-chat-readability-*`（CSS 自己声明、F1c/F2a 锁定）
//    与全局 `--we-glass-alpha`（E2 配方字面量）—— 见  的"明确保留"。
console.log('\n⑬ CSS 契约（按面变量零兜底 / 门控许可证 / 双向对账）');
{
  const FACE_RE = /^--we-(?:settings-window|left-sidebar|floaters|sidebar-|chat-(?:glass-fidelity|surface-tint))/;
  // 只留负对照要用的那一个（另一个"读名字"的助手在改成"消费族/定义族"口径后已无用武之地，
  // 就地删掉 —— 本仓不留死代码）。
  const faceNamesWithFallback = (text) => [...text.matchAll(/var\((--we-[a-z0-9-]+),\s/g)]
    .map((m) => m[1]).filter((n) => FACE_RE.test(n));

  // ① 零兜底：**消费族**不得再带内层兜底；**定义族**必须保留 —— 两者角色不同，刻意分开。
  //   · 消费族（`settings-window-` / `left-sidebar-` / `floaters-` / `sidebar-`，54 处）：
  //     读出来的值**直接拿去画像素**，而规则都带 JS 门控 ⇒ 匹配时值必已写出 ⇒ 兜底不可达。
  //   · 定义族（`chat-glass-fidelity` / `chat-surface-tint-*`，8 处）：全在**只声明自定义属性**的
  //     规则里（`body{}` / `body[data-ds-dark-theme]{}` / `body[data-we-wallpaper]{}`），
  //     是"派生变量 / 宿主令牌"的定义点 —— 那个 `, 1` / `, #ffffff` **就是缺省形态本身**
  //     （verify-readability 的 F1e/F1f 查的正是这个形态），而且该守卫**独立求值整份样式表**
  //     （不跑插件 JS）⇒ 去掉它会让 dark 侧整片算式变成 NaN。
  //     ⚠️ 这条是 R2 第一版**多删了 8 处**换来的教训：口径必须按"角色"分，
  //        不能按"名字前缀看起来像不像面变量"分。
  const REMOVE_RE = /^--we-(?:settings-window-|left-sidebar-|floaters-|sidebar-)/;
  const KEEP_RE = /^--we-(?:chat-glass-fidelity$|chat-surface-tint-)/;
  const fbNames = (re) => [...STYLES_TEXT.matchAll(/var\((--we-[a-z0-9-]+),\s/g)]
    .map((m) => m[1]).filter((n) => re.test(n));
  const stillFb = fbNames(REMOVE_RE);
  const keptFb = fbNames(KEEP_RE);
  const consumeReads = [...STYLES_TEXT.matchAll(/var\((--we-[a-z0-9-]+)\)/g)]
    .map((m) => m[1]).filter((n) => REMOVE_RE.test(n));
  check('零兜底（消费族）：' + consumeReads.length + ' 处按面读取都不得再带内层兜底',
    stillFb.length === 0 && consumeReads.length >= 40,
    stillFb.length ? '仍带兜底：' + [...new Set(stillFb)].join(', ')
      : consumeReads.length + ' 处无兜底读取（覆盖面地板 40）');
  check('刻意保留（定义族）：chat-* 的 `, 1` / `, #ffffff` 兜底必须仍在（缺省形态即契约，且可读性守卫独立求值靠它）',
    keptFb.length >= 8,
    '保留 ' + keptFb.length + ' 处（' + [...new Set(keptFb)].join(', ') + '）');

  // 门控许可证：凡**画东西**且读按面变量的规则，选择器里必须有一个 **JS 写出的**门控属性。
  // ⚠️ 两条范围限定都是必要的（第一版没加，当场误报了 3 条）：
  //   ① `data-we-wallpaper` 是用**常量**挂的（`src/live-layer.js` 的 `ACTIVE_ATTR`），
  //      所以候选门控既要收 `setAttribute("data-we-…"` 字面量，也要收 `= "data-we-…"` 常量定义。
  //      （`data-we-glass-page` 是 applyGlass 里的字面量，走第一条就够 —— 两条都收是同一段正则。）
  //   ② **只声明自定义属性的规则豁免**（`--we-x: …` / `--dsw-…: …`）：它们自己不画任何像素，
  //      是"派生变量 / 宿主令牌"的定义点；真正画东西的是**消费**它们的那些规则，而消费者带门控
  //      （这正是 ⑨ 组在查的"门控覆盖率"）。把定义点也算成"必须有门控"是把范围放错了地方。
  // ⚠️ 门控属性与按面变量的**写入**现在都在 `packages/glass/src/glass.js`；
  //    `data-we-wallpaper` 仍由 `src/live-layer.js` 的 ACTIVE_ATTR 挂 ⇒ 两个来源都要收。
  const gateSrc = GLASS_SRC.concat(liveText());
  const jsGates = [...new Set([
    ...[...gateSrc.matchAll(/setAttribute\("(data-we-[a-z-]+)"/g)].map((m) => m[1]),
    ...[...gateSrc.matchAll(/=\s*"(data-we-[a-z-]+)"/g)].map((m) => m[1]),
  ])];
  const PAINTS = /^\s*-{0,2}(?:webkit-)?(?:backdrop-filter|background|background-color|background-image|border|border-color|box-shadow|color|filter)\s*:/m;
  // ⚠️ 扫描器必须**下钻进 at-rule**（`@supports` / `@media`）：第一版把 at-rule 块本身当成一条
  //    规则，于是拿 `@supports not (...)` 当选择器去查门控 —— 而真正的门控在它**内部**的选择器上。
  // ADR-0016 第四刀：scanRules 换成 softrender 的 parseCssRules 同款实现（剥 CSS 注释 +
  // 字符串跟踪 + 扁平 rules 带 ancestors）。原朴素括号栈对源全文的 JS 部分与嵌套 at-rule
  // 会走飞（实测 89/180：停在三号扩展模块的转盘规则处），本判据从此喂**双工件模板体**。
  const scanRules = (text) => {
    const t = text.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [];
    const stack = [];
    let start = 0;
    let i = 0;
    while (i < t.length) {
      const ch = t[i];
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++;
        while (i < t.length && t[i] !== quote) {
          if (t[i] === '\\') i++;
          i++;
        }
        i++;
        continue;
      }
      if (ch === '{') {
        stack.push({ header: t.slice(start, i).trim(), bodyStart: i + 1 });
        start = i + 1;
      } else if (ch === '}') {
        const frame = stack.pop();
        if (frame) out.push({ sel: frame.header, body: t.slice(frame.bodyStart, i) });
        start = i + 1;
      }
      i++;
    }
    return out;
  };
  const gateCheck = (text) => {
    const bad = [];
    let checked = 0;
    for (const r of scanRules(text)) {
      // at-rule 容器条目（@supports / @media）让位给它的**内层**规则：内层条目自带完整
      // 选择器（门控判定看它），容器条目的 body 是整个块、sel 是 at-rule 头（永远无门控）
      // —— 不跳过会把每条 @supports 玻璃回退误判成"无门控"（旧扫描器对 @ 容器递归下钻，
      // 容器本身从不进表；这条 continue 就是那个语义）。
      if (r.sel.startsWith('@')) continue;
      const names = [...r.body.matchAll(/var\((--we-[a-z0-9-]+)\)/g)].map((m) => m[1]).filter((n) => FACE_RE.test(n));
      if (!names.length) continue;
      if (!PAINTS.test(r.body)) continue;        // 只声明自定义属性 ⇒ 自己不画东西（见上面的范围限定②）
      checked++;
      if (!jsGates.some((g) => r.sel.includes(g))) bad.push(r.sel.slice(0, 80) + ' ← ' + [...new Set(names)].join(','));
    }
    return { bad, checked };
  };
  // ADR-0016 第四刀：STYLES_TEXT 是**源全文**拼接（含各文件头注释/声明行）——朴素括号栈
  // 会被 JS 部分带飞 ⇒ 本判据喂**模板体**（cssBodyOf 抽出的纯 CSS，跨主包 + 玻璃包两产物口径）。
  const gate = gateCheck(cssBodyOf(STYLES_TEXT));
  // 覆盖面地板 = **防"解析器静默返回空表"**（本文件头注释的纪律），不是紧贴实测值：
  // 实测 9 条（设置窗的令牌声明已从「会画东西的 ::before」挪回对话框本体 ⇒ 那一族
  // 不再是本判据口径下的"画东西"规则），地板取 8 —— 留出正常重构的余量，
  // 同时"一条都没扫到"必红。
  check('门控许可证：凡**画东西**且读按面变量的规则，选择器里都必须有 JS 写出的门控属性（' + jsGates.length + ' 个候选门控）',
    gate.bad.length === 0 && gate.checked >= 8,
    gate.bad.length ? '无门控：' + gate.bad.slice(0, 3).join(' · ')
      : gate.checked + ' 条规则全部带门控（覆盖面地板 8）');

  // 双向对账：effects.js 写出的每个按面变量，都必须被样式表读到（防"写了没人读"的死写入）
  const written = [...new Set([...GLASS_SRC.matchAll(/setProperty\("(--we-[a-z0-9-]+)"/g)]
    .map((m) => m[1]).filter((n) => FACE_RE.test(n)))];
  const readSet = new Set([...STYLES_TEXT.matchAll(/var\((--we-[a-z0-9-]+)/g)].map((m) => m[1]));
  const deadWrites = written.filter((n) => !readSet.has(n));
  check('双向对账：effects.js 写的 ' + written.length + ' 个按面变量都必须被样式表读到',
    written.length >= 15 && deadWrites.length === 0,
    deadWrites.length ? '写了没人读：' + deadWrites.join(', ') : written.length + ' 个全部有消费者');

  // ── ADR-0016 第四刀常驻判据：主包保留样式**不得裸引用玻璃写入变量** ─────────────
  // 玻璃运行时随玻璃包走 ⇒ 停用玻璃行时这些变量无人写出。主包保留样式里凡**读**它们的
  // 规则，选择器必须挂玻璃域门控（data-we-glass-* / data-we-sidebar-* / data-we-left-sidebar /
  // data-we-titlebar-glass / data-we-thinking-*）：门在 ⇒ 变量必在（零兜底契约不变）；
  // 门失效 ⇒ 规则整体不生效 ⇒ 不会出现"读 undefined 变量的坏样式"。唯一豁免 = ADR-0016
  // 第四刀的**基础层**规则（不读玻璃变量、只读 --we-panel-color 的行停用回退层——它们
  // 天然不进本判据的扫描面，因为扫描面就是"读了玻璃写入变量的规则"）。
  {
    const MAIN_CSS_BODY = cssBodyOf(styleText());
    const glassWritten = new Set([...(GLASS_SRC + GLASS_LAYER_SRC)
      .matchAll(/setProperty\(\s*"(--we-[a-z0-9-]+)"/g)].map((m) => m[1]));
    const GLASS_GATE_RE = /data-we-(glass-[a-z-]+|sidebar-glass|sidebar-fullclear|sidebar-follow|left-sidebar|titlebar-glass|thinking-glass|thinking-native)/;
    const bareReads = [];
    for (const r of scanRules(MAIN_CSS_BODY)) {
      // at-rule 容器条目跳过（同门控许可证那条的语义）：内层条目自带完整选择器与门控。
      if (r.sel.startsWith('@')) continue;
      const reads = [...r.body.matchAll(/var\(\s*(--we-[a-z0-9-]+)\s*[,)]/g)]
        .map((m) => m[1]).filter((n) => glassWritten.has(n));
      if (!reads.length) continue;
      if (GLASS_GATE_RE.test(r.sel)) continue;
      bareReads.push(r.sel.slice(0, 60) + ' ← ' + [...new Set(reads)].join(','));
    }
    check('主包样式不得裸引用玻璃写入变量（停玻璃行 ⇒ 变量无人写 ⇒ 读者必须挂玻璃门，ADR-0016 第四刀）',
      glassWritten.size >= 20 && bareReads.length === 0,
      bareReads.length ? '裸引用：' + bareReads.slice(0, 3).join(' · ')
        : '玻璃写入变量 ' + glassWritten.size + ' 个 · 主包读者全部带门');
    // 负对照：把一条门内规则的选择器剥掉门 ⇒ 同一条判据必须判出（判据有牙）。
    const mutatedSel = 'body .we-picker__modal';
    const mutatedBody = 'background: var(--we-settings-window-alpha);';
    const fakeRules = [{ sel: mutatedSel, body: mutatedBody }];
    const fakeBare = fakeRules.filter((r) => !GLASS_GATE_RE.test(r.sel)
      && [...r.body.matchAll(/var\(\s*(--we-[a-z0-9-]+)\s*[,)]/g)]
        .some((m) => glassWritten.has(m[1])));
    check('negative control: 无门的玻璃变量读者会被同一条判据判出',
      fakeBare.length === 1, '判出 ' + fakeBare.length + ' 条');
  }

  // ── #333 常驻判据：设置页顶部标题卡的几何住**主包**，玻璃子包禁用时不得塌 ────────
  // 背景：#333「禁用 wallpaper-engine-glass 后设置页顶部标题排版错」。标题卡由主包
  // client.js 渲染（.we-picker__card-shell/card-head/card-name/card-badge/card-desc），
  // 但几何曾只写在玻璃 CSS 里 ⇒ 停玻璃行后玻璃 CSS 不再注入，标题塌成裸文本。
  // 判据：几何必须在主包样式里；玻璃 CSS 不得重复声明同一批选择器（两份工件会漂移）。
  {
    const MAIN_CSS = cssBodyOf(styleText());
    const GLASS_CSS = cssBodyOf(readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-css.js'), 'utf8'));
    const CARD_CLASSES = ['we-picker__card-shell', 'we-picker__card-head',
      'we-picker__card-name', 'we-picker__card-badge', 'we-picker__card-desc'];
    const missing = CARD_CLASSES.filter((c) => !new RegExp('\\.' + c + '\\s*[,{]').test(MAIN_CSS));
    const duplicated = CARD_CLASSES.filter((c) => new RegExp('\\.' + c + '\\s*[,{]').test(GLASS_CSS));
    check('设置页标题卡几何在主包样式里，不随玻璃子包启停（#333）',
      missing.length === 0 && duplicated.length === 0,
      missing.length ? '主包缺：' + missing.join(', ')
        : (duplicated.length ? '玻璃包重复声明：' + duplicated.join(', ')
          : CARD_CLASSES.length + ' 个选择器全在主包、玻璃包无重复'));
  }

  // ⚠️ **模板字符串的边界**：样式族的每份 CSS 各自住在一个 JS 模板字符串里
  //    （`const CSS[_域] = \`…\`;`）⇒ 注释或规则里出现**裸反引号**会提前终止它，
  //    产物随即是语法错误。构建会拦住，但它报的是 `Unexpected identifier` /
  //    `Invalid left-hand side expression` 这类**指不到原因**的 JS 错误 ——
  //    实测为此浪费了两轮。这条判据把它变成一句能读懂的话（并给出行号）。
  //    刀3：取文从"单文件"换成族内拼接 ⇒ 分隔符行数从"恰好 2"换成"恰好 2 × 族内模板数"，
  //    判据本身（**每个反引号行都必须是模板分隔符**）一字未改，覆盖面反而更全。
  {
    const lines = STYLES_TEXT.split(/\r?\n/);
    const backtickLines = lines.map((t, i) => [i + 1, t]).filter(([, t]) => t.includes('`'));
    // 开引号行 = `const CSS[_域] = \`` 起头（**允许同一行跟着该段的第一个 CSS 注释**：
    // 拼装契约要求"7 个非 base 段的开引号紧跟本段首行"，所以那行本来就带内容）；
    // 收引号行 = 独占一行的 `` `; ``。其余任何带反引号的行都是裸反引号 ⇒ 判红。
    const openers = backtickLines.filter(([, t]) => /^\s*const CSS(?:_[A-Z][A-Z0-9_]*)? = `/.test(t));
    const closers = backtickLines.filter(([, t]) => /^\s*`;\s*$/.test(t));
    const parts = cssPartsOf(STYLES_TEXT).length;
    const backtickChars = lines.reduce((n, t) => n + (t.match(/`/g) || []).length, 0);
    check('样式表里不许出现裸反引号（它会提前终止 CSS 模板字符串）',
      parts >= 1 && backtickChars === 2 * parts && openers.length === parts && closers.length === parts
        && backtickLines.length === parts * 2,
      '含反引号的行=' + backtickLines.map(([n]) => n).join(',') + '（族内 ' + parts + ' 份域模板 ⇒ 应当只有 ' + (2 * parts) + ' 行分隔符）');
    // 负对照：同一谓词喂一段"注释里带反引号"的合成输入，必须判出。
    const synth = 'const CSS = `\n.a { color: red; /* 见 `x` */ }\n`;';
    const synthLines = synth.split('\n');
    const synthBad = synthLines.filter((t) => t.includes('`') && !/^\s*const CSS = `\s*$/.test(t) && !/^\s*`;\s*$/.test(t));
    check('negative control: 注释里的裸反引号会被同一条判据判出（不是恒真）',
      synthBad.length === 1);
  }

  // 负对照：两条谓词各自对**合成输入**必须有牙（同一谓词、同一调用方式）
  const synthFallback = 'body[data-we-wallpaper] { backdrop-filter: blur(var(--we-floaters-blur, 16px)); }';
  const synthUngated = 'body { backdrop-filter: blur(var(--we-floaters-blur)); }';
  check('negative control: 合成的"带兜底读"与"无门控读"都必须被同一条判据判出',
    faceNamesWithFallback(synthFallback).length === 1 && gateCheck(synthUngated).bad.length === 1);
}

// ═══ ⑭ 三方对账：经 setProperty 写出的变量必须有人读（R4）════════════════════════
// R4 的验收口径不能是"我看了一遍"，而是这条**不变量**。
// 口径（单向，故意不判反向）：
//   · **写出** = 客户端模块里 `setProperty("--we-x"` 的**字面量**调用
//     （`"--we-host-" + k` 这种动态拼名不算 —— 它没有确定的变量名）
//   · **消费** = 产品真正会注入的**全部 CSS**：`src/` 下所有模块里的 `var(--we-x`
//     （含 `effects.js` 里那段 `<style id="we-caret-patch">` 注入的补丁样式表）
//   · 反向**不判**：CSS 可以只声明不消费（定义族、纯数据槽位）—— 那是另一回事。
// ⚠️ 为什么消费面不能只扫 styles.js：本组的前身就是这么写的，它把 `--we-caret-color`
//    报成死变量 —— 而消费它的那段 CSS 字符串住在 `effects.js` 里。**判据的读取面必须覆盖
//    产品真正会注入的全部 CSS**，否则给出的是假红（与"读取目标过期会假绿"成对的一条教训）。
// 模块清单直接取**构建表**（`scripts/build-client.mjs` 的 `file:` 项）—— 它是"哪些文件会进产物"
// 的唯一真源，省得这里再抄一份文件列表（抄了必然漂）。
console.log('\n⑭ 三方对账：写出的变量必须有人读（R4 死码清理的判据）');
{
  // ⚠️ A3（每包一产物）之后，scripts/build-client.mjs 里**不止** INLINE_MODULES 一张表：
  // SUBPACKAGE_BUILDS 的 `file:` 是**相对各包目录**的（src/fx-layer.js 等）。
  // 早先这里用全文正则 `/file:\s*'(src\/…)'/` 抓模块，于是把子包文件当主包路径读 ⇒ ENOENT 硬崩。
  // 现在只取 **INLINE_MODULES** 块（读法 = test/tools/src-scope.mjs 的 parseInlineModules，
  // 单一真源；与 test/verify-module-layout.mjs 的 parseInlineModules 同款口径）。
  // 覆盖面无损：迁走的四个浏览器半边文件里没有**字面量** setProperty("--we-…") 写入，
  // 也没有 var(--we-…) 消费（只有一处注释提及）⇒ 本组两个集合与迁移前逐字相同。
  // ADR-0016 第三刀：玻璃运行时随玻璃包出产物 ⇒ 扫描面 = 主包 INLINE_MODULES ∪ 玻璃包
  // 配方的 inline 文件（真源 = 各自的构建配方，不手抄文件列表）。
  const GLASS_RECIPE = JSON.parse(readFileSync(join(ROOT, 'packages', 'glass', 'client.build.json'), 'utf8'));
  const CLIENT_MODULES = parseInlineModules().map((e) => e.file)
    .concat(GLASS_RECIPE.inline.map((e) => 'packages/glass/' + e.file));
  const texts = CLIENT_MODULES.map((f) => readFileSync(join(ROOT, f), 'utf8'));
  const written = new Set();
  for (const t of texts) {
    for (const m of t.matchAll(/setProperty\(\s*"(--we-[a-z0-9-]+)"/g)) {
      // 以连字符结尾 ⇒ 这个名字是**拼出来的**（实测：`setProperty("--we-host-" + k, …)`），
      // 字面量在连字符处截断、没有确定的变量名 ⇒ 不是本组能判的对象（否则是假红）。
      if (m[1].endsWith('-')) continue;
      written.add(m[1]);
    }
  }
  const consumed = new Set();
  for (const t of texts) for (const m of t.matchAll(/var\(\s*(--we-[a-z0-9-]+)/g)) consumed.add(m[1]);
  // ── 显式登记：**没有 CSS 消费者、但有页面观察者**的变量（豁免必须写在这里，不许留暗洞）──
  // 口径：一个变量只有"CSS var() 消费"才算死码清理的对象；被**测试/探针**当页面观察量断言的
  // 变量属于"对外可观测契约"，删它要先改观察者。
  //   · `--we-glass-color` —— `test/compat-harness-pages.mjs` 用 `getComputedStyle(body)` 读它，
  //     并要求非空 + 与 DSH 设置窗口 token 同源。该 harness **不在任何 npm 脚本里**（要浏览器页面）
  //     ⇒ 在此环境无法验证"改完观察者仍旧绿"，所以先保留写入、在这里显式登记。
  //     正确顺序：先改 harness 的观察点为 `--we-surface-tint-light`，再删写入 + 删这条登记。
  // 下面那条"登记表不空转"会**逼**着这条登记在条件变化时被复核。
  const OBSERVED_ONLY = new Set(['--we-glass-color']);
  // 判据（唯一实现）：死写入 = 写了却没有消费者 **且** 不在观察量登记表里 —— 正判据与负对照都喂它。
  // 豁免留在判据**内部**（而不是在调用处去掉），这样"登记表里那一个观察量不算死码"这件事
  // 正/负两侧共用同一条口径；登记表本身的空转另有一条判据盯着（见下）。
  const deadWritesOf = (w, c, exempt) => [...w].filter((k) => !c.has(k) && !exempt.has(k)).sort();
  const deadWrites = deadWritesOf(written, consumed, OBSERVED_ONLY);
  check('写出的每个 `--we-*` 变量都必须有人 var() 它（"写而无人读"归零；登记表里的观察量除外）',
    CLIENT_MODULES.length >= 20 && written.size >= 20 && deadWrites.length === 0,
    deadWrites.length ? '写了没人读：' + deadWrites.join(', ')
      : CLIENT_MODULES.length + ' 个模块 · 写出 ' + written.size + ' 个 · 消费 ' + consumed.size
        + ' 个 · 死写入 0（登记豁免 ' + OBSERVED_ONLY.size + ' 个）');

  // 登记表**不得空转**：登记了却已经没人写、或其实有 CSS 消费者，都必须删掉那条登记
  //（与第 ⑫ 组的"已知偏差登记表不空转"同一条纪律：豁免必须被迫显式复核）。
  const staleObs = [...OBSERVED_ONLY].filter((k) => !written.has(k) || consumed.has(k));
  check('观察量登记表不空转：登记了却没人写、或其实有 CSS 消费者的，必须删掉那条登记',
    staleObs.length === 0,
    staleObs.length ? '该删的登记：' + staleObs.join(', ') : '登记 ' + OBSERVED_ONLY.size + ' 个，全部仍在"无 CSS 消费者"状态');

  // 负对照：喂**同一条** deadWritesOf + **真实 written/consumed 的变异副本**（不再复刻一份过滤逻辑，
  // 也不再拿自造字面量对自造字面量）：从真实消费集合里摘掉某个真实变量的消费者 ⇒ 必须判出；
  // 摘掉前它必须不判出；登记表里的观察量即使没有消费者也必须**不**判出（豁免口径与正判据同源）。
  const victim = [...written].filter((k) => consumed.has(k)).sort()[0];
  const mutantConsumed = new Set(consumed);
  if (victim) mutantConsumed.delete(victim);
  check('negative control: 摘掉真实变量的消费者会被同一条判据判出（写且读的不算；登记豁免的观察量也不算）',
    victim !== undefined
      && deadWritesOf([victim], mutantConsumed, OBSERVED_ONLY).join() === victim
      && deadWritesOf([victim], consumed, OBSERVED_ONLY).length === 0
      && deadWritesOf(OBSERVED_ONLY, new Set(), OBSERVED_ONLY).length === 0,
    '对照变量 ' + victim + '：摘掉消费者 → 判出；原状 → 不判出');
}

// ═══ ⑪ 思考玻璃门**不碰输入框**（用户口径）══════════════════════════
// 口径：思考块液态玻璃开关开着时，输入框（[data-composer-card] 一族，含它内部的
// 「+」按钮 [class*="_add"]）必须与开关关着时**逐位相同** —— 输入框只受基础对话栏
// 玻璃（data-we-glass-chat 恒挂层）与「对话框玻璃·独立配置」管。
// 历史：#134 原稿给输入卡也铺了 fill 接管与「+」白釉（连同 --dsw-specific-selector
// 令牌改写），审计时补了门；用户实测口径 = 整族退出，规则已删。
// 这条判据防的是"哪次改动又把输入框塞回思考玻璃门下"——选择器文本级负向棘轮。
console.log('\n⑪ 思考玻璃门不碰输入框（用户口径 2026-10-04）');
{
  const stylesSrc = STYLES_TEXT; // ADR-0016 第四刀：玻璃门规则在玻璃包源里，读双工件
  // 剥 CSS 块注释后再逐条规则解析：注释里可以提 data-we-thinking-glass / 输入框
  //（记录口径的注释必须能写这些词），判据只看**真规则**。
  const css = stylesSrc.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]*data-we-thinking-glass\][^{}]*)\{([^{}]*)\}/g;
  const bad = [];
  let tokenWrites = 0;
  let rules = 0;
  let m;
  while ((m = ruleRe.exec(css))) {
    rules++;
    if (/data-composer-card|_add\b/.test(m[1])) bad.push(m[1].trim().slice(-90));
    if (/--dsw-specific-selector\s*:/.test(m[2])) tokenWrites++;
  }
  check('挂门规则解析出足够的条数（判据不空转）', rules >= 8, rules + ' 条');
  check('data-we-thinking-glass 门下的规则不出现 data-composer-card / _add',
    bad.length === 0, bad.length ? bad.join(' | ') : '零命中');
  check('思考玻璃门下不再改写 --dsw-specific-selector（「+」令牌回归宿主；'
    + '无模糊回退路径的降级改写不属于本门，不受本判据管）', tokenWrites === 0,
    tokenWrites + ' 处');
  check('negative control: 合成一条挂门的输入卡规则会被同一条判据判出',
    (() => {
      const synth = 'body[data-we-wallpaper][data-we-thinking-glass] [data-composer-card] { color: red }';
      const mm = /([^{}]*data-we-thinking-glass\][^{}]*)\{([^{}]*)\}/.exec(synth);
      return Boolean(mm) && /data-composer-card/.test(mm[1]);
    })());
}

// ═══ ⑮ 滚动条拇指并入插件取色（#157）══════════════════════════════════════════
// 口径：宿主把滚动条拇指色写成四个 `--dsw-alias-scrollbar-*` 令牌，取的是**静态中性色**
// （浅色 neutral-200/300、深色 neutral-700/600/550/500），与插件的玻璃色相无关 ⇒
// 压在玻璃面板上显得突兀（#157）。修法：在两个页面玻璃令牌块里重声明这四个令牌，
// 取值必须掺入用户选的玻璃底色（`--we-surface-tint-light/dark`）。
// 为什么一处就够：宿主各处滚动容器的局部重声明写的都是 `var(--dsw-alias-scrollbar-bg-l2)`
// 这一层**间接**，自定义属性**按元素**解析（不是按声明处），所以在 body 上换掉底层令牌，
// 全部局部重声明都会解析到插件的值 —— 不需要逐个锚点补，也不碰任何类名哈希。
// 本组判据只看「有没有掺玻璃底色」，不判颜色好看与否（观感不可自动判定）。
{
  const SCROLLBAR_TOKENS = ['--dsw-alias-scrollbar-bg-l1', '--dsw-alias-scrollbar-bg-l2',
    '--dsw-alias-scrollbar-hover-l1', '--dsw-alias-scrollbar-hover-l2'];
  const NOT_MIX = '不是 color-mix';
  const NO_TINT = '未掺玻璃底色';
  // 与主判据**共用**的这一条：空 / 非 color-mix / 没掺底色 / **权重被摘成 0** 各自给出理由，合规返回 ''。
  // ⚠️ 最后一条是 §11 A1-5：以前只判 `^color-mix(` + 含 tint 令牌名，于是把权重改成 `0%`
  // （= 这道 #157 的成果被静默抹掉）仍然全绿。权重必须落在 (0, 100]。
  const splitTopCommas = (s) => {
    const out = [];
    let depth = 0;
    let buf = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(buf); buf = ''; }
      else buf += ch;
    }
    out.push(buf);
    return out;
  };
  // 返回：undefined = 没有以该 tint 令牌为色的停靠点；null = 有停靠点但没写权重；否则是权重数字。
  // ⚠️ 必须先剥掉最外层 `color-mix(...)`：不剥的话外层括号让"顶层逗号"永远在 depth 1，
  // 整个值被当成一个停靠点，结尾是 `))` 而不是 `%` ⇒ 每条合规声明都被误判成"没给权重"。
  const colorMixBody = (value) => {
    const i = value.indexOf('(');
    if (i < 0) return value;
    let depth = 0;
    for (let j = i; j < value.length; j++) {
      if (value[j] === '(') depth++;
      else if (value[j] === ')') { depth--; if (depth === 0) return value.slice(i + 1, j); }
    }
    return value.slice(i + 1);
  };
  const tintWeightOf = (value, tintVar) => {
    for (const stop of splitTopCommas(colorMixBody(value))) {
      if (!stop.includes(tintVar)) continue;
      const m = /([\d.]+)\s*%\s*$/.exec(stop.trim());
      return m ? Number(m[1]) : null;
    }
    return undefined;
  };
  const badScrollbarDecl = (value, tintVar) => {
    if (!value) return '缺声明';
    if (!/^color-mix\(/.test(value)) return NOT_MIX;
    const w = tintWeightOf(value, tintVar);
    if (w === undefined) return NO_TINT;
    if (w === null) return '玻璃底色没给权重';
    if (!(w > 0 && w <= 100)) return '玻璃底色权重 ' + w + '% 不在 (0, 100]';
    return '';
  };
  // 块体抽取：同一个 header 可能出现多次（第一个 body[data-we-glass-page] 是主令牌映射），
  // 取**含 marker 的那一块**，否则会读到不相干的块。
  const blockWith = (cssText, header, marker) => {
    for (let from = 0; ;) {
      const i = cssText.indexOf(header, from);
      if (i < 0) return '';
      const open = cssText.indexOf('{', i);
      const close = cssText.indexOf('}', open);
      const body = cssText.slice(open + 1, close);
      if (body.includes(marker)) return body;
      from = i + 1;
    }
  };
  // 块内声明表：先剥注释（注释里也会提到这些令牌名，直接正则找会先抓到注释），再按 ';'
  // 切段解析。⚠️ 不能用「前面必须是 ; 或字符串开头」的正则 —— 块内第一条声明前面是注释的
  // `*/`，那样会漏掉第一条（本组首版就是这么漏了 --dsw-alias-scrollbar-bg-l1）。
  const declsOf = (body) => {
    const out = new Map();
    for (const part of stripCssComments(body).split(';')) {
      const m = /^\s*(--[a-z0-9-]+)\s*:\s*([\s\S]+)$/.exec(part);
      if (m) out.set(m[1], m[2].trim().replace(/\s+/g, ' '));
    }
    return out;
  };
  // ⚠️ MARKER 只用来"认块"：必须**同时**出现在浅/深两个页面玻璃令牌块里、且别处不出现。
  // 曾经用 --we-composer-seat-fill，它随 #156③ 座位底板一起被清理（见第 ⑯ 组与 REAPED_VARS）
  // ⇒ 换成这两个块里真正的正文令牌 --dsw-alias-scrollbar-bg-l1（本组要判的就是它）。
  const MARKER = '--dsw-alias-scrollbar-bg-l1';
  const TARGETS = [
    ['浅色', 'body[data-we-glass-page] {', 'var(--we-surface-tint-light'],
    ['深色', 'body[data-ds-dark-theme][data-we-glass-page] {', 'var(--we-surface-tint-dark'],
  ];
  const problems = [];
  let declared = 0;
  for (const [label, header, tintVar] of TARGETS) {
    const body = blockWith(STYLES_TEXT, header, MARKER);
    if (!body) problems.push(label + ' 找不到页面玻璃令牌块（marker ' + MARKER + '）');
    const decls = body ? declsOf(body) : new Map();
    for (const token of SCROLLBAR_TOKENS) {
      const value = decls.get(token) || '';
      if (value) declared++;
      const bad = badScrollbarDecl(value, tintVar);
      if (bad) problems.push(label + ' ' + token + '：' + bad);
    }
  }
  check('滚动条拇指的四个宿主令牌在两个页面玻璃块里都重声明、且都掺了该主题的玻璃底色（#157）',
    problems.length === 0,
    problems.length ? problems.join(' | ')
      : declared + ' 条声明全部掺了玻璃底色（' + TARGETS.length + ' 个主题块 × '
        + SCROLLBAR_TOKENS.length + ' 个令牌）');
  check('negative control: 静态中性色 / 无 color-mix / 缺声明三种形态都会被同一条判据判出',
    badScrollbarDecl('var(--dsw-static-neutral-300, #d4d4d4)', 'var(--we-surface-tint-light') === NOT_MIX
      && badScrollbarDecl('color-mix(in srgb, #d4d4d4 40%, #a2a4a6)', 'var(--we-surface-tint-light') === NO_TINT
      && badScrollbarDecl('', 'var(--we-surface-tint-light') === '缺声明'
      && badScrollbarDecl('color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 40%, var(--dsw-static-neutral-300, #d4d4d4))',
        'var(--we-surface-tint-light') === '');
  // §11 A1-5：把权重摘掉（0% / 不写权重）必须判出，否则 #157 的成果可以静默归零。
  check('negative control: 玻璃底色权重 0% / 未写权重都会被同一条判据判出（A1-5）',
    badScrollbarDecl('color-mix(in srgb, var(--we-surface-tint-light, #ffffff) 0%, var(--dsw-static-neutral-300, #d4d4d4))',
      'var(--we-surface-tint-light') === '玻璃底色权重 0% 不在 (0, 100]'
      && badScrollbarDecl('color-mix(in srgb, var(--we-surface-tint-light, #ffffff), var(--dsw-static-neutral-300, #d4d4d4))',
        'var(--we-surface-tint-light') === '玻璃底色没给权重'
      && badScrollbarDecl('color-mix(in srgb, var(--dsw-static-neutral-300, #d4d4d4) 60%, var(--we-surface-tint-light, #ffffff) 40%)',
        'var(--we-surface-tint-light') === '');
}

// ═══ ⑯ 输入座位不铺底板（#156③ 整条撤回）═════════════════════════════════════
// 事实：宿主把「输入卡 + dock 行（统计行 / 模型按钮 / ContextMeter）」一起装进
// [data-composer-seat] 这条**整宽**的 sticky 座位（实测 110–130px 高），并给它画一条
// 「透明 → --dsw-alias-bg-base」的渐变当底板。宿主那块为什么看不出来：该令牌就是
// **页面底色**（原生不透明 ⇒ 与整页同色，天然隐形）。插件把页面换成壁纸后，同一块面积
// 不再隐形 ⇒ #156③ 曾让插件接管这条底衬，但**几何照抄宿主**（0px 渐显后铺满整座位）
// ⇒ 壁纸上出现一条整宽、约 120px 的半透明奶白带，用户口径：「主页面底部出现很高的一条
// 灰色遮罩条」。收窄成"只铺贴底 48px 的渐隐 + 按 70% 稀释"之后，用户仍认为那一条多余
// ⇒ **整条撤回**（令牌与规则一起删，`--we-composer-seat-fill` 进了本文件的 REAPED_VARS）。
// 代价（有意接受）：最下面那条 dock 带自己没有底色，直接压在壁纸上 —— 撤回后的用户口径
// 优先于 #156③ 的"统计行需要底板"，这也是宿主在原生模式下的观感（那边恰好与页面同色）。
// 本组把撤回钉成机器事实（反向棘轮）：座位相关规则里不许再出现 background /
// background-image / background-color（底板回归 = 灰条回归，用户已两次否定这个方向），
// 也不许出现 backdrop-filter（#89：座位内含 position:fixed 后代，挂霜会把它们重新锚定，
// 掉约 522px）。判据必须能对**旧形态**判出 —— 见下面的负对照，否则"零命中"没有证据力。
console.log('\n⑯ 输入座位不铺底板（#156③ 已撤回）');
{
  const SEAT_SEL = '[data-composer-seat]';
  // 取"选择器里提到座位锚点"的所有规则体。先剥注释：样式表里的说明文字也会提到这个属性，
  // 直接找会把注释当成规则（首版就是这么踩的 —— 注释里第一个 `}` 还会截断后面的真规则）。
  const seatBodiesOf = (cssText) => {
    const text = stripCssComments(cssText);
    const out = [];
    for (let from = 0; ;) {
      const i = text.indexOf(SEAT_SEL, from);
      if (i < 0) break;
      const open = text.indexOf('{', i);
      const close = open < 0 ? -1 : text.indexOf('}', open);
      if (close < 0) break;
      out.push(text.slice(open + 1, close));
      from = close + 1;
    }
    return out;
  };
  const PLATE_DECLS = ['background', 'background-image', 'background-color', 'backdrop-filter'];
  const seatPlateOffenders = (cssText) => {
    const hits = [];
    for (const body of seatBodiesOf(cssText)) {
      for (const part of body.split(';')) {
        const m = /^\s*([a-z-]+)\s*:/.exec(part);
        if (m && PLATE_DECLS.includes(m[1])) hits.push(m[1]);
      }
    }
    return hits;
  };
  const bodies = seatBodiesOf(STYLES_TEXT);
  const offenders = seatPlateOffenders(STYLES_TEXT);
  check('座位锚点下不再铺底板、也不挂霜（#156③ 整条撤回后的棘轮）',
    offenders.length === 0,
    offenders.length ? '座位规则里仍有：' + offenders.join(', ')
      : '座位相关规则 ' + bodies.length + ' 块，零 background / 零 backdrop-filter');
  // 域非空地板：`bodies.length` 只进 detail 串 ⇒ 扫描域被清空（0 块）时上面那条**恒真**
  //（"扫了个空"与"扫过、真的是零"长得一模一样）。
  // ⚠️ 但"合法状态"只剩**定位类**真规则：Beta 底栏状态条把输入座位底部的 padding/margin
  //    归零（2 块），它们不铺底板、也不挂霜 ⇒ 上面的违规判据仍应零命中。
  //    所以地板**不能**写成 `bodies.length > 0`（撤回后合规态可以是 0），也不能写成别的硬数字。
  //    改写成"证明扫描器是活的"：同一族函数对合成真规则必须数出 1 块、对只有注释的文本必须数出 0 块，
  //    且 块 → 违规 这条链路对真声明确实产 1 个违规。⇒ `bodies.length` 从此是"扫过了、真是这个数"，
  //    而不是"`seatBodiesOf` 坏了、恒返回空数组"。
  check('座位面扫描域非空（零域 ⇒ 恒过）：扫描器必须能数出真规则块、且不把注释算成规则',
    seatBodiesOf('x[data-composer-seat]{z-index: 7}').length === 1
      && seatBodiesOf('/* 座位 [data-composer-seat] 不再写 background-image（#156③ 已撤回） */').length === 0
      && seatPlateOffenders('x[data-composer-seat]{z-index: 7;}').length === 0
      && seatPlateOffenders('x[data-composer-seat]{background-color: rgba(0, 0, 0, 0.5)}').length === 1,
    '样式表命中 ' + bodies.length + ' 块（合法值 = 只含定位/间距声明，零底板：Beta 底栏状态条 2 块 + #156③ 撤回后无其它）'
      + ' · 扫描器对合成真规则给出 1 块 / 合成底板给出 1 个违规');
  // 负对照：喂**同一个**判据函数，三种旧形态（渐变底衬 / 实色底衬 / 挂霜）都必须判出；
  // 正对照：座位规则只剩定位声明（真规则）与"只在注释里提到"两种形态**不许**误报。
  check('negative control: 旧底板（渐变 / 实色 / 挂霜）判出；只剩 z-index 的座位规则与注释提及不误报',
    seatPlateOffenders('x[data-composer-seat]{background-image: linear-gradient(180deg, transparent calc(100% - 48px), color-mix(in srgb, var(--we-x) 70%, transparent) 100%) !important}').length === 1
      && seatPlateOffenders('x[data-composer-seat]{background: var(--we-y) !important}').length === 1
      && seatPlateOffenders('x[data-composer-seat]{background-color: rgba(255, 255, 255, 0.56)}').length === 1
      && seatPlateOffenders('x[data-composer-seat]{z-index: 7; position: sticky; bottom: 0}').length === 0
      && seatPlateOffenders('/* 座位 [data-composer-seat] 不再写 background-image（#156③ 已撤回） */').length === 0);
}

console.log('\n⑰ 新登记面的有效声明（A1-2：锚点在场 ≠ 效果在场）');
{
  // ① 组的"锚点在场"曾是纯 `text.includes(anchor)`：把效果规则整块删掉，**fallback 孪生**
  // 里的同名锚点仍让判据绿（§11 A1-2 实测：删 #156② 的霜、删 #156④ 的重绘都全绿）。
  // 这两条新面的效果不是选择器，而是**声明**：
  //   · #156② 插件源注册表的霜 = `backdrop-filter`（fallback 孪生写的是 `none`，不算效果）；
  //   · #156④ 吸顶条重绘 = `background-color … !important` **且**带主题釉色变量（浅/深各一条）。
  // 判据要求所有这些条件在**同一条规则**里成立，不做跨规则拼凑 —— 否则 fallback 的 `none`
  // 或近不透明板会替真规则顶包。（rulesOf / ruleWith 在文件上方模块级。）
  // ⚠️ 本组（与 ① 组）读的是 `CSS`：由**产物** `lib/client.js` 里 `const CSS = \`…\`` 求值而来
  //   （argv[2] 可换产物路径）。所以**只改 `src/styles.js` 不会红** —— 做变异验证必须改产物，
  //   或先 `npm run build`；否则会拿到"看着绿其实没测到"的假绿（实测踩过）。
  // ⚠️ `(?!none)` 这种写法是假牙：真文件写的是 `backdrop-filter: none !important`，`\s*` 可以
  //   回退成空串，于是 lookahead 落在空格上 ⇒ `none` 被当成"非 none 的霜"。必须把空白/`!`
  //   一起纳入 lookahead（负对照里专门钉了带空格的 `: none !important` 这一形态）。
  const FROST = /backdrop-filter\s*:\s*(?![\s!]*none\b)[^;]+/;   // `none` 是"摘霜"，不是霜
  const REAL_BG = /background-color\s*:[^;]*!important/;  // 清底那条是 `background: transparent`（简写），不算

  check('#156② 注册表浮层的霜真在（[data-install-registry] 的玻璃门内、backdrop-filter 非 none）',
    ruleWith(CSS, '[data-install-registry]', /data-we-glass-floaters/, [FROST]),
    'anchor+门内 ' + rulesOf(CSS).filter((r) => r.header.includes('[data-install-registry]')).length + ' 条规则');
  check('#156④ 吸顶条浅色重绘真在（[data-we-code-banner-wrap] 门内 + 浅色釉 + !important）',
    ruleWith(CSS, '[data-we-code-banner-wrap]', /data-we-thinking-glass/, [REAL_BG, /--we-surface-tint-light/]));
  check('#156④ 吸顶条深色重绘真在（同门 + 深色釉 + !important）',
    ruleWith(CSS, '[data-we-code-banner-wrap]', /data-we-thinking-glass/, [REAL_BG, /--we-surface-tint-dark/]));
  // 负/正对照：喂**同一个** ruleWith —— 只留 fallback 的 `none`、只有清底的简写 transparent、
  // 只有近不透明板（无釉色）都必须判 false；补上真声明才成立。
  check('negative control: 只留 fallback 的 `backdrop-filter: none` 不算霜',
    ruleWith('body[data-we-glass-floaters] [data-install-registry]{-webkit-backdrop-filter:none;backdrop-filter:none}', '[data-install-registry]', /data-we-glass-floaters/, [FROST]) === false
      && ruleWith('body[data-we-glass-floaters] [data-install-registry]{-webkit-backdrop-filter: none !important;backdrop-filter: none !important}', '[data-install-registry]', /data-we-glass-floaters/, [FROST]) === false
      && ruleWith('body[data-we-glass-floaters] [data-install-registry]{backdrop-filter: blur(2px)}', '[data-install-registry]', /data-we-glass-floaters/, [FROST]) === true);
  check('negative control: 清底简写 / 无釉色的近不透明板都不算重绘',
    ruleWith('body[data-we-glass-page][data-we-thinking-glass] [x] > :has(> [data-code-block-banner]){background: transparent !important}', '[data-code-block-banner]', /data-we-thinking-glass/, [REAL_BG, /--we-surface-tint-light/]) === false
      && ruleWith('body[data-we-glass-page][data-we-thinking-glass] [x] > :has(> [data-code-block-banner]){background-color: color-mix(in srgb, var(--we-readability-base) 92%, transparent) !important}', '[data-code-block-banner]', /data-we-thinking-glass/, [REAL_BG, /--we-surface-tint-light/]) === false
      && ruleWith('body[data-we-glass-page][data-we-thinking-glass] [x] > :has(> [data-code-block-banner]){background-color: color-mix(in srgb, var(--we-surface-tint-light, #fff) 20%, transparent) !important}', '[data-code-block-banner]', /data-we-thinking-glass/, [REAL_BG, /--we-surface-tint-light/]) === true);
}

console.log('\n⑱ 宿主模糊令牌覆盖（#156①：值本身必须真的模糊）');
{
  // §11 A1-1：这条修复的**全部效果**就是那条声明的值。`grep -rn -- '--dsw-mask-blur' test/`
  // 曾经是空的 ⇒ 把值改回宿主默认 `none`（语义上= 整条回退）时 token-contract /
  // glass-surfaces / readability **三条全绿**；只有整行删掉才被 TOKEN-CONTRACT 的字节普查
  // 抓到（而它只记条数/行号，重跑 `--write` 就消失）。这里钉住"值"：
  //   · 必须在玻璃门 `body[data-we-glass-page]` 内（否则非玻璃页面也被改写宿主遮罩）；
  //   · 值必须引用插件的 --we-blur（宿主只声明一次、无深色孪生 ⇒ 一处覆盖全主题）。
  const maskBlurDecls = (cssText) => {
    const out = [];
    for (const r of rulesOf(cssText)) {
      for (const m of r.body.matchAll(/--dsw-mask-blur\s*:\s*([^;]+)/g)) out.push({ header: r.header, value: m[1].trim().replace(/\s+/g, ' ') });
    }
    return out;
  };
  const maskBlurOk = (cssText) => maskBlurDecls(cssText).some((d) =>
    /data-we-glass-page/.test(d.header)
      && /--we-blur/.test(d.value)
      && /(^|[^-\w])blur\(\s*var\(\s*--we-blur/.test(d.value)
      && !/^none\b/.test(d.value));
  const real = maskBlurDecls(STYLES_TEXT);
  check('--dsw-mask-blur 在玻璃门内被覆盖成真的 blur()（非 none、引用 --we-blur）',
    maskBlurOk(STYLES_TEXT),
    real.length ? real.map((d) => d.value).join(' | ') : '声明不存在');
  check('negative control: none / 不引用 --we-blur / 门外的声明都不算有效覆盖',
    maskBlurOk('body[data-we-glass-page]{--dsw-mask-blur: none}') === false
      && maskBlurOk('body[data-we-glass-page]{--dsw-mask-blur: none !important}') === false
      && maskBlurOk('body[data-we-glass-page]{--dsw-mask-blur: blur(16px) saturate(1.8)}') === false
      && maskBlurOk('body{--dsw-mask-blur: blur(var(--we-blur, 16px))}') === false
      && maskBlurOk('body[data-we-glass-page]{color:red}') === false
      && maskBlurOk('body[data-we-glass-page]{--dsw-mask-blur: blur(var(--we-blur, 16px)) saturate(var(--we-saturate, 1.8)) brightness(var(--we-glass-brightness, 1.04)) contrast(1.01)}') === true);
}

console.log('\n⑲ 标记值跟走 resolver（t9-001 运行级断言：真跑 weSurfaceRefresh 的 stub DOM）');
{
  // 真 `packages/glass/src/glass-surfaces.js` 装进 `new Function` + with-scope 替身 DOM，把
  // weSurfaceRefresh 真正跑起来 —— 源码子串断言看不见运行期的标记值漂移
  // （t9-001：resolver 返回 extra-fallback 时标记仍停留 "extra"，CSS 规则全不匹配）。
  const SURF_SRC = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-surfaces.js'), 'utf8');
  const runSurfaces = (src, opts = {}) => {
    const elAttrs = new Map();
    const bodyAttrs = new Map([['data-we-glass-page', '']]);
    const mkRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON() { return this; } });
    const elStyle = () => ({
      display: 'block', visibility: 'visible', opacity: '1',
      backdropFilter: 'none', webkitBackdropFilter: 'none',
      transform: 'none', perspective: 'none', filter: 'none',
      isolation: 'normal', mixBlendMode: 'normal', contain: 'none',
      willChange: 'auto', translate: 'none', rotate: 'none', scale: 'none',
      overflow: 'visible', overflowX: 'visible', overflowY: 'visible',
      position: 'relative', zIndex: '5', borderRadius: '0px',
    });
    const listeners = new Map();
    const addListener = (name, cb) => {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(cb);
    };
    // #532 S3-1：可控时钟 + 定时器队列（仅在 opts.clock 时启用，旧断言行为不变）。
    // 可控时钟用来快进时间，断言相关事件/动画结束后没有遗留尾随刷新（不能真等）。
    const roObserved = [], roUnobserved = [];
    let roDisconnected = 0, rafCount = 0, timerSeq = 0;
    let now = 0;
    const timers = new Map();
    const clock = opts.clock ? {
      now: () => now,
      advance: (ms) => {
        const target = now + Math.max(0, Number(ms) || 0);
        for (let guard = 0; guard < 10000; guard += 1) {
          let pick = 0, due = Infinity;
          for (const [id, timer] of timers) if (timer.due <= target && timer.due < due) { due = timer.due; pick = id; }
          if (!pick) break;
          const timer = timers.get(pick);
          timers.delete(pick);
          now = Math.max(now, timer.due);
          timer.cb();
        }
        now = target;
      },
    } : null;
    const win = {
      innerWidth: 1000, innerHeight: 1000,
      CSS: { supports: () => true },
      ResizeObserver: class {
        observe(target) { roObserved.push(target); }
        unobserve(target) { roUnobserved.push(target); }
        disconnect() { roDisconnected += 1; }
      },
      MutationObserver: class { observe() {} disconnect() {} },
      // 桩里的 rAF 同步执行并返回 null：真浏览器的 id 是在回调之后才被赋值的，
      // 同步桩若返回 0/1 会把回调里清掉的 state.frame 又写成"有事在排队"，闸判据会被误挡。
      requestAnimationFrame: (cb) => { rafCount += 1; if (typeof cb === 'function') cb(0); return null; },
      cancelAnimationFrame: () => {},
      // #485 v2：闸内那一轮走 requestIdleCallback → rAF，桩里都同步执行，便于断言"整轮跳过"。
      requestIdleCallback: (cb) => { if (typeof cb === 'function') cb(); return 1; },
      cancelIdleCallback: () => {},
      // 桩里定时器一律不执行：闸的兜底定时器不该在断言里偷偷再跑一轮。
      // opts.clock 时改成排队，由 clock.advance() 按到期时刻执行。
      setTimeout: opts.clock
        ? (cb, ms) => { const id = ++timerSeq; timers.set(id, { cb, due: now + Math.max(0, Number(ms) || 0) }); return id; }
        : () => 0,
      clearTimeout: opts.clock ? (id) => { timers.delete(id); } : () => {},
      addEventListener: addListener, removeEventListener: () => {},
      getComputedStyle: (target, pseudo) => (pseudo ? { content: 'normal' } : (opts.unsafeExtra ? { ...elStyle(), position: 'static' } : elStyle())),
    };
    const el = {
      nodeType: 1, isConnected: true, scrollTop: 0, scrollLeft: 0,
      ownerDocument: null, parentElement: null,
      getAttribute: (k) => (elAttrs.has(k) ? elAttrs.get(k) : null),
      setAttribute: (k, v) => { elAttrs.set(k, String(v)); },
      removeAttribute: (k) => { elAttrs.delete(k); },
      hasAttribute: (k) => elAttrs.has(k),
      closest: () => null, matches: () => false,
      querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: mkRect,
      getAnimations: () => [],
    };
    const body = {
      nodeType: 1, isConnected: true, parentElement: null, style: elStyle(),
      getAttribute: (k) => (bodyAttrs.has(k) ? bodyAttrs.get(k) : null),
      setAttribute: (k, v) => { bodyAttrs.set(k, String(v)); },
      removeAttribute: (k) => { bodyAttrs.delete(k); },
      hasAttribute: (k) => bodyAttrs.has(k),
      closest: () => null, matches: () => false,
      querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() { return this; } }),
    };
    // #277：造一个"宿主设置窗"节点，用来验证运行时**真的**给 ARIA 对话框打
    // data-we-host-dialog（否则浮层底板规则里的那个 :not 是永不匹配的死条件）。
    const dialogAttrs = new Map();
    const dialog = {
      nodeType: 1, isConnected: true, scrollTop: 0, scrollLeft: 0,
      ownerDocument: null, parentElement: null, style: elStyle(),
      getAttribute: (k) => (dialogAttrs.has(k) ? dialogAttrs.get(k) : null),
      setAttribute: (k, v) => { dialogAttrs.set(k, String(v)); },
      removeAttribute: (k) => { dialogAttrs.delete(k); },
      hasAttribute: (k) => dialogAttrs.has(k),
      closest: () => null, matches: () => true,
      querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: mkRect,
      getAnimations: () => [],
    };
    const SETTINGS_SEL = '[role="dialog"]:has([data-slot="settings.section"])';
    const doc = {
      hidden: false, defaultView: win, body,
      documentElement: { nodeType: 1, closest: () => null },
      querySelector: (sel) => (sel === '#plugin-card' ? el : sel === SETTINGS_SEL ? dialog : null),
      querySelectorAll: (sel) => (sel === '#plugin-card' ? [el] : sel === SETTINGS_SEL ? [dialog] : []),
      addEventListener: addListener, removeEventListener: () => {},
    };
    el.ownerDocument = doc;
    dialog.ownerDocument = doc;
    const scopeTarget = {
      document: doc,
      sanitizeExtraGlassSelectors: (v) => (typeof v === 'string' ? v : ''),
    };
    if (opts.clock) scopeTarget.performance = { now: () => now };
    const scope = new Proxy(scopeTarget, {
      has: (t, k) => (k in t) || !(k in globalThis),
      get: (t, k) => (k in t ? t[k] : () => undefined),
      set: () => true,
    });
    const mod = new Function('__scope', 'with (__scope) { ' + stripExportBlocks(src)
      + '\nreturn { syncGlassSurfaces, disposeGlassSurfaces, weGlassSurfaceStatus }; }')(scope);
    const selection = {};
    return {
      el, body, dialog, doc, status: mod.weGlassSurfaceStatus,
      clock, timers: () => timers.size,
      rafCount: () => rafCount,
      roObserved: () => roObserved.slice(), roUnobserved: () => roUnobserved.slice(),
      roDisconnected: () => roDisconnected,
      listenerCount: (name) => (listeners.get(name) || []).length,
      dispatch: (name, target) => {
        const event = { type: name, target: target === undefined ? el : target };
        for (const cb of listeners.get(name) || []) cb(event);
      },
      sync: (patch) => { Object.assign(selection, patch); mod.syncGlassSurfaces(selection); },
      dispose: mod.disposeGlassSurfaces,
    };
  };
  const app = runSurfaces(SURF_SRC);
  app.sync({ extraGlassSelectors: '#plugin-card' });
  check('① 正常档 extra 首打标记为 "extra"',
    app.el.getAttribute('data-we-surface-runtime') === 'extra',
    '实际: ' + String(app.el.getAttribute('data-we-surface-runtime')));
  app.body.setAttribute('data-we-glass-fallback', '');
  app.sync({ extraGlassSelectors: '#plugin-card' });
  check('② 软渲档标记跟走为 "extra-fallback"（t9-001 运行级先红点）',
    app.el.getAttribute('data-we-surface-runtime') === 'extra-fallback',
    '实际: ' + String(app.el.getAttribute('data-we-surface-runtime')));
  // ⚠️ 按 id 找，不能取 [0]：桩里现在多了一个"宿主设置窗"节点（⑳ 用），它的枚举位置
  //    可能排在 extra 之前 ⇒ 写死下标会读错面（实测：这条曾因此假红）。
  const statusOf = (list, id) => (list || []).find((x) => x && x.id === id) || {};
  check('②b status() 观测量同步反映 extra-fallback',
    statusOf(app.status(), 'extra').mode === 'extra-fallback');
  app.body.removeAttribute('data-we-glass-fallback');
  app.sync({ extraGlassSelectors: '#plugin-card' });
  check('③ 软渲解除后标记切回 "extra"',
    app.el.getAttribute('data-we-surface-runtime') === 'extra',
    '实际: ' + String(app.el.getAttribute('data-we-surface-runtime')));
  app.dispose();
  check('④ dispose 摘除跟走后的标记（unmark 判值随写入值走）',
    app.el.getAttribute('data-we-surface-runtime') === null);
  // 负对照：把写入值改回 entry.id（t9-001 的旧形态）必须被②同款场景复现，证明②有牙。
  const legacyMark = 'const markValue = resolved.mode === "extra-fallback" ? "extra-fallback" : entry.id;';
  const patched = SURF_SRC.replace(legacyMark, 'const markValue = entry.id;');
  check('负对照前件：修复行在源里唯一存在（替换锚点没漂移）',
    SURF_SRC.split(legacyMark).length === 2 && patched !== SURF_SRC);
  const legacy = runSurfaces(patched);
  legacy.sync({ extraGlassSelectors: '#plugin-card' });
  legacy.body.setAttribute('data-we-glass-fallback', '');
  legacy.sync({ extraGlassSelectors: '#plugin-card' });
  check('negative control: 旧形态（标记只写 entry.id）在软渲档停留 "extra" 被②判出',
    legacy.el.getAttribute('data-we-surface-runtime') === 'extra');

  // ── ⑳ #277 浮层实底底板：不得命中宿主自己的对话框 ──────────────────────────────
  // 这一条是为**一次真实漏检**补的：第一版给 role=dialog 涂不透明底的规则把宿主设置窗
  // 也盖成了实心（设置窗本身就是 role="dialog"，玻璃画在 ::before 上），而当时所有守卫
  // 全绿、CI 也全绿 —— 说明缺的就是这条判据。
  // 判据分两半，缺一不可：
  //   a/b 两个排除条件都在选择器里（否则「保留原生」档会被命中，因为那一档运行时会把
  //       data-we-surface-runtime 摘掉，只用它挡不住）；
  //   c   运行时确实会打上 data-we-host-dialog（否则排除条件是个永不匹配的死条件，
  //       上面那半条会退化成"字面上有就算过"的空转）。
  console.log('\n⑳ #277 第三方浮层实底底板：两个排除条件 + 运行时真的打上标记');
  // 实底经「层令牌重声明」落地（见下方 ㉒）：按 --dsw-alias-bg-layer-1 的声明筛规则，
  // 而不是按旧的 background-color —— 后者正是误伤宿主菜单材质浮层的写法。
  const floaterRules = rulesOf(CSS).filter((r) => /data-we-floater-solid/.test(r.header)
    && /--dsw-alias-bg-layer-1\s*:/.test(r.body));
  const roleRules = floaterRules.filter((r) => /\[role="(dialog|alertdialog)"\]/.test(r.header));

  check('⑳a 浮层底板规则存在（两条 ARIA 面）', roleRules.length === 2,
    floaterRules.length + ' 条带门规则，其中 ARIA ' + roleRules.length + ' 条');
  check('⑳b 每条都排除运行时标记（玻璃开着时的已认领面）',
    roleRules.length === 2 && roleRules.every((r) => r.header.includes(':not([data-we-surface-runtime])')));
  check('⑳c 每条都排除宿主对话框标记（保留原生档的兜底；只用 b 挡不住）',
    roleRules.length === 2 && roleRules.every((r) => r.header.includes(':not([data-we-host-dialog])')));
  // ⑳e：宿主 primitives 的 Modal（role=dialog + class*="_dialog"）不进实底组。
  // 「添加插件」安装对话框 / 确认框 / 审批卡都走这套 Modal；它们的遮罩自己画
  // var(--dsw-mask-blur)（本包在 body 上换成模糊配方），卡片玻璃是安全且既有的观感。
  check('⑳e 每条都排除宿主 Modal（class*="_dialog"；添加插件界面玻璃丢失的回归）',
    roleRules.length === 2 && roleRules.every((r) => r.header.includes(':not([class*="_dialog"])')));

  // 运行时那一半：同一份 SURF_SRC 造出设置窗节点，确认标记真的打上。
  const markedRun = runSurfaces(SURF_SRC);
  markedRun.body.setAttribute('data-we-glass-window', '');
  markedRun.sync({});
  check('⑳d 运行时给宿主设置窗打上 data-we-host-dialog（排除条件不是死条件）',
    markedRun.dialog.getAttribute('data-we-host-dialog') === 'settings-window',
    '实际=' + String(markedRun.dialog.getAttribute('data-we-host-dialog')));

  // 负对照：把排除条件从选择器里摘掉，b/c 的判据必须判红（证明它们有牙）。
  const strippedRules = roleRules.map((r) => r.header.replace(/:not\(\[data-we-(?:surface-runtime|host-dialog)\]\)/g, '')
    .replace(/:not\(\[class\*="_dialog"\]\)/g, ''));
  check('negative control: 摘掉排除条件后 ⑳b/⑳c/⑳e 会判红（判据不是恒真）',
    strippedRules.length === 2
      && !strippedRules.every((h) => h.includes(':not([data-we-surface-runtime])'))
      && !strippedRules.every((h) => h.includes(':not([data-we-host-dialog])'))
      && !strippedRules.every((h) => h.includes(':not([class*="_dialog"])')));

  // ── ㉑ #315 无 role 浮层的可声明实底：只认声明产生的稳定锚点 ──────────────────────
  // #277 修掉 ARIA 浮层后，没有 role 的框架层/吸顶条/第三方容器仍是「半透明且无霜」。
  // 按类名猜会误伤宿主框架层，所以出路是「用户显式声明 → 运行时打稳定锚点」：
  //   a  CSS 规则必须同时在玻璃门与 floaterSolidBase 门内（一把可回退）；
  //   b  运行时只在 extra 面 resolver 退回原生时打锚点（可玻璃化时不打）；
  //   c  退出声明（从额外选择器里删掉）后锚点还原，不残留实底；
  //   negative control：摘掉运行时打锚点那一行，b 必须判红（判据有牙）。
  console.log('\n㉑ #315 无 role 浮层的可声明实底：规则在门内 + 运行时锚点成对');
  const solidRules = rulesOf(CSS).filter((r) => /\[data-we-solid-base\]/.test(r.header)
    && /background-color\s*:/.test(r.body));
  check('㉑a 实底规则存在且同时带玻璃门与浮层门（floaterSolidBase 一把回退）',
    solidRules.length === 1
      && /body\[data-we-glass-page\]/.test(solidRules[0].header)
      && /data-we-floater-solid/.test(solidRules[0].header)
      && /var\(--we-readability-base/.test(solidRules[0].body),
    solidRules.length ? solidRules[0].header : '规则不存在');
  const solidRun = runSurfaces(SURF_SRC, { unsafeExtra: true });
  solidRun.sync({ extraGlassSelectors: '#plugin-card' });
  check('㉑b extra 只能退回原生时打上数据锚点（声明过才补实底）',
    solidRun.el.getAttribute('data-we-solid-base') === 'extra',
    '实际=' + String(solidRun.el.getAttribute('data-we-solid-base')));
  solidRun.sync({ extraGlassSelectors: '' });
  check('㉑c 退出声明后锚点被还原（删选择器不残留实底）',
    solidRun.el.getAttribute('data-we-solid-base') === null,
    '实际=' + String(solidRun.el.getAttribute('data-we-solid-base')));
  const solidLine = '      if (entry.id === "extra") weSurfaceSolid(record);';
  const noSolidSrc = SURF_SRC.replace(solidLine, '      // (removed for negative control)');
  const noSolidRun = runSurfaces(noSolidSrc, { unsafeExtra: true });
  noSolidRun.sync({ extraGlassSelectors: '#plugin-card' });
  check('negative control: 摘掉运行时打锚点后 ㉑b 会判红（判据不是恒真）',
    SURF_SRC.split(solidLine).length === 2
      && noSolidRun.el.getAttribute('data-we-solid-base') === null);

  // ── #651 内置会话面板补霜：CSS 形态、W5 门控有牙、与手填 extraGlassSelectors 不冲突 ──
  {
    const sessionFrostOk = (r) => {
      if (!r || typeof r.header !== 'string') return false;
      return r.header.includes('body[data-we-glass-page]')
        && r.header.includes('[data-session-panel]')
        && !/\[data-session-panel=/.test(r.header)
        && /-webkit-backdrop-filter\s*:\s*blur\(var\(--we-blur/.test(r.body)
        && /(?:^|;)\s*backdrop-filter\s*:\s*blur\(var\(--we-blur/.test(r.body)
        && /saturate\(var\(--we-saturate/.test(r.body)
        && !/(?:^|;)\s*(?:position|z-index|transform|opacity|box-shadow)\s*:/.test(r.body)
        && !/--dsw-[a-z0-9-]+\s*:/.test(r.body);
    };
    const sessionRules = rulesOf(CSS).filter((r) => r.header.includes('[data-session-panel]') && /backdrop-filter\s*:/.test(r.body));
    check('#651 会话面板补霜规则存在且只补霜（门在 body[data-we-glass-page]、带两个前缀读 --we-blur/--we-saturate、不改 position/z-index/box-shadow/--dsw-*）',
      sessionRules.length === 1 && sessionFrostOk(sessionRules[0]),
      sessionRules.map((r) => r.header).join(' | ') || '无匹配规则');
    check('negative control: 去门 / 缺霜 / 覆盖宿主投影 box-shadow 的会话面板规则都会被同一判据判红',
      sessionRules.length === 1
        && sessionFrostOk({ header: '[data-session-panel]', body: sessionRules[0].body }) === false
        && sessionFrostOk({ header: sessionRules[0].header, body: 'background: red;' }) === false
        && sessionFrostOk({ header: sessionRules[0].header, body: sessionRules[0].body + '; box-shadow: none;' }) === false);
    // W5 判据负对照：摘掉 data-we-glass-page 的 [data-session-panel] 规则仍被 member 命中并判为 ungated。
    const synthUngated = anchorGateCoverageGlaze('body[data-we-glass-page] [data-session-panel] { backdrop-filter: blur(var(--we-blur)); }'
      + ' [data-session-panel] { backdrop-filter: blur(var(--we-blur)); }', /\[data-session-panel\]/, /data-we-glass-page/);
    check('#651 会话面板 W5 门控负对照：同面规则丢掉 data-we-glass-page 会被判 ungated',
      synthUngated.total === 2 && synthUngated.ungated.length === 1);

    // 运行时行为：extraGlassSelectors 里即使残留 [data-session-panel]（用同语义的 '#plugin-card' 桩选择器模拟），
    // 内置面板既不被打 extra 标记也不被打 data-we-solid-base 实底；已存在旧标记会被 weSurfaceUnmark 清掉。
    const skipLine = '      if (target.getAttribute && target.getAttribute("data-session-panel") !== null) continue;';
    const panelFixed = runSurfaces(SURF_SRC, { unsafeExtra: true });
    // 先不带 data-session-panel 跑一次（对照：普通元素会被 extra 打实底锚点），再挂上会话面板属性跑第二次。
    panelFixed.sync({ extraGlassSelectors: '#plugin-card' });
    const beforePanelAttr = panelFixed.el.getAttribute('data-we-solid-base') === 'extra';
    panelFixed.el.setAttribute('data-session-panel', 'docked');
    panelFixed.sync({ extraGlassSelectors: '#plugin-card' });
    check('#651 运行时 extra 跳过内置会话面板：原本残留 extra 实底/标记会被清干净且不再打任何 extra 标记',
      beforePanelAttr
        && panelFixed.el.getAttribute('data-we-solid-base') === null
        && panelFixed.el.getAttribute('data-we-surface-runtime') === null,
      JSON.stringify({
        beforePanelAttr,
        solid: panelFixed.el.getAttribute('data-we-solid-base'),
        runtime: panelFixed.el.getAttribute('data-we-surface-runtime'),
      }));
    // 负对照：把跳过那一行从源码摘掉再跑同一台架 ⇒ 同一属性仍会被 extra 打上 data-we-solid-base（判据有牙）。
    const noSkipSrc = SURF_SRC.replace(skipLine, '');
    const panelNoSkip = runSurfaces(noSkipSrc, { unsafeExtra: true });
    panelNoSkip.el.setAttribute('data-session-panel', 'docked');
    panelNoSkip.sync({ extraGlassSelectors: '#plugin-card' });
    check('negative control: 摘掉 weSurfaceCandidates 的会话面板跳过行后，面板会被 extra 打实底标记（证明上面判据非恒真）',
      SURF_SRC.split(skipLine).length === 2
        && panelNoSkip.el.getAttribute('data-we-solid-base') === 'extra',
      '实际=' + String(panelNoSkip.el.getAttribute('data-we-solid-base')));
  }
  // ── ㉒ 浮层实底不是「涂底 + 杀霜」───────────────────────────────────────────
  // 症状（用户截图：上下文已用 / Token 用量 / 会话统计 三个浮层）：这三类宿主锚定
  // 浮层都是 portal 到 body 的 role="dialog"，且自带菜单材质
  // （background: var(--dsw-specific-menu) + backdrop-filter: var(--dsw-menu-backdrop-filter)），
  // 本来就有 blur(40px) 的玻璃。⑳ 那两条规则对**所有** role=dialog 一刀切涂实底
  // 并摘霜 ⇒ 把它们刷成不透明板 = 用户口径的「玻璃组件丢失」。
  // 判据：实底只经「层令牌重声明」落地（读 --dsw-alias-bg-layer-* 的浮层变实底），
  // 不得直接涂 background-color，也不得摘 backdrop-filter —— 后者是宿主菜单霜的命门。
  console.log('\n㉒ 浮层实底只重声明层令牌：不涂底、不摘霜（宿主菜单材质浮层保玻璃）');
  const floaterFormOf = (r) => ({
    paints: /(^|[;{\s])background-color\s*:/.test(r.body),
    killsFrost: /(?:-webkit-)?backdrop-filter\s*:\s*none/.test(r.body),
    layers: ['--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-layer-3']
      .filter((k) => new RegExp(k + '\\s*:').test(r.body)),
  });
  const floaterForms = roleRules.map(floaterFormOf);
  check('㉒a 不直接涂 background-color（涂底会盖掉菜单材质的 --dsw-specific-menu）',
    roleRules.length === 2 && floaterForms.every((f) => !f.paints));
  check('㉒b 不摘 backdrop-filter（菜单霜是宿主浮层自己的玻璃，摘掉只剩半透明板）',
    roleRules.length === 2 && floaterForms.every((f) => !f.killsFrost));
  check('㉒c 三层层令牌都重声明成 --we-readability-base（读层令牌的浮层仍然变实底）',
    roleRules.length === 2 && floaterForms.every((f) => f.layers.length === 3));
  const syntheticOldFloater = {
    body: 'background-color: var(--we-readability-base) !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important;',
  };
  const oldForm = floaterFormOf(syntheticOldFloater);
  check('negative control: 旧形态（涂底 + 杀霜）会被 ㉑a/㉑b 判红',
    oldForm.paints && oldForm.killsFrost && oldForm.layers.length === 0);

  // ── ㉓ 上下文占用环：轨道不得吃「边框」滑杆 ──────────────────────────────────
  // 用户截图：底栏那个上下文占用的小圈「总像满了」。根因是 #255④ 把
  // --dsw-alias-border-l3 也接进「边框」滑杆（实测用户配置 border=0.9），而
  // ContextMeter 的轨道圆环（circle._track）正是用它画的；进度弧（circle._fill）
  // 用 --dsw-alias-label-tertiary。轨道被拉到 ~#a6a6a6 后比弧还亮 ⇒ 整圈都像已占用，
  // 弧反而看不出来（截图采样：轨道 160~166，弧 #979da6=151~166）。
  // 判据：轨道规则存在、带玻璃页门、且**不读** border 令牌。
  console.log('\n㉓ 上下文占用环的轨道不吃「边框」滑杆（防"整圈像满了"）');
  const trackRules = rulesOf(CSS).filter((r) => /circle\[class\*="_track"\]/.test(r.header));
  check('㉓a 轨道规则存在且带 data-we-glass-page 门', trackRules.length === 1
    && /data-we-glass-page/.test(trackRules[0].header));
  check('㉓b 轨道 stroke 不读 border 令牌（边框滑杆才是"整圈亮"的来源）',
    trackRules.length === 1 && !/--dsw-alias-border-l[0-9]/.test(trackRules[0].body));
  check('㉓c 轨道由文字三档色稀释而来（与进度弧同源、恒比它淡）', trackRules.length === 1
    && /--dsw-alias-label-tertiary/.test(trackRules[0].body) && /color-mix\(/.test(trackRules[0].body));

  // ── ㉔ 顶部任务横幅（[data-goal-bar]）与输入框「+」按钮（[class*="_add"]）：外圆/内圆档跟随玻璃 ──
  // 用户口径（2026-12-19）：主题模式为外圆 / 内圆（玻璃档）时，这两个宿主元素也要玻璃化。
  //  · GoalBar：宿主 .bar::before 自带菜单材质 + 霜 ⇒ 本仓只接管 --dsw-specific-menu 底色
  //    （读全局可读性地板 --we-readability-*），不碰它的 backdrop-filter（㉒b 同口径）。
  //  · 「+」按钮：宿主本体读 --dsw-specific-selector 且无霜 ⇒ 接管底 + 给本体补霜。
  // 判据：规则存在、带玻璃档门控（data-we-glass-page + 非 light/dark + 非 fallback）、且确实是**玻璃配方**
  // （color-mix 读可读性变量），而不是把令牌原样钉回去。两条负对照保证不是恒真。
  console.log('\n㉔ 任务横幅与「+」按钮在外圆/内圆档接管玻璃（2026-12-19 口径）');
  const goalBarRules = rulesOf(CSS).filter((r) => /\[data-goal-bar\]/.test(r.header));
  const addBtnRules = rulesOf(CSS).filter((r) => /\[data-composer-card\] \[class\*="_add"\]/.test(r.header));
  const goalGlass = (r) => /data-we-glass-page/.test(r.header)
    && /:not\(\[data-we-theme-mode="light"\]\):not\(\[data-we-theme-mode="dark"\]\)/.test(r.header)
    && /:not\(\[data-we-glass-fallback\]\)/.test(r.header)
    && /--dsw-specific-menu\s*:\s*color-mix/.test(r.body);
  const addGlass = (r) => /data-we-glass-page/.test(r.header)
    && /:not\(\[data-we-theme-mode="light"\]\):not\(\[data-we-theme-mode="dark"\]\)/.test(r.header)
    && /:not\(\[data-we-glass-fallback\]\)/.test(r.header)
    && /--dsw-specific-selector\s*:\s*color-mix/.test(r.body)
    && /backdrop-filter: blur\(var\(--we-blur/.test(r.body);
  check('㉔a GoalBar 接管规则存在（[data-goal-bar]，玻璃档门）',
    goalBarRules.length >= 2 && goalBarRules.some(goalGlass),
    '实际=' + goalBarRules.length + ' 条规则');
  check('㉔b 「+」按钮接管规则存在（读 --dsw-specific-selector + 补霜，玻璃档门）',
    addBtnRules.length >= 2 && addBtnRules.some(addGlass),
    '实际=' + addBtnRules.length + ' 条规则');
  check('negative control: 缺玻璃档门（只有 data-we-glass-page）的 GoalBar 规则会被判出',
    goalGlass({ header: 'body[data-we-glass-page] [data-goal-bar] {', body: '--dsw-specific-menu: color-mix(in srgb, var(--we-readability-base) 80%, transparent);' }) === false);
  check('negative control: 「+」只改令牌不补霜会被判出',
    addGlass({ header: 'body[data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]):not([data-we-glass-fallback]) [data-composer-card] [class*="_add"] {', body: '--dsw-specific-selector: color-mix(in srgb, var(--we-readability-base) 80%, transparent);' }) === false);
  check('negative control: 缺 fallback 排除的 GoalBar 规则会被判出',
    goalGlass({ header: 'body[data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]) [data-goal-bar] {', body: '--dsw-specific-menu: color-mix(in srgb, var(--we-readability-base) 80%, transparent);' }) === false);
  check('negative control: 缺 fallback 排除的「+」规则会被判出',
    addGlass({ header: 'body[data-we-glass-chat][data-we-glass-page]:not([data-we-theme-mode="light"]):not([data-we-theme-mode="dark"]) [data-composer-card] [class*="_add"] {', body: '--dsw-specific-selector: color-mix(in srgb, var(--we-readability-base) 80%, transparent); backdrop-filter: blur(var(--we-blur, 16px));' }) === false);

  // ── ㉔ 浮层令牌豁免三层齐全（#354）──────────────────────────────────────────
  // 症状：设置 → IM机器人页里第三人插件 tooltip（dsh-im 的 .dim-presetTooltip）几乎全透明，
  // 下面那行正文透上来叠字；把「玻璃透明度」滑杆拉满也不动。
  // 根因：设置窗那组规则把 --dsw-alias-bg-layer-3 也重声明成读 --we-settings-window-alpha
  // 的玻璃配方，而浮层令牌豁免规则只回填了 layer-1/2 —— 拿 layer-3 当底色的第三方 tooltip
  // 命中不了豁免，仍吃对话框继承下来的半透明配方。
  // 判据：豁免规则（[role="tooltip"] 与 [class*="popup" i] 在同一条选择器列表里）三层令牌
  // 都重声明成 --we-panel-color 96% 的实底配方；负对照只留两层必须判红。
  console.log('\n㉔ 浮层令牌豁免三层齐全（#354：拿 layer-3 当底色的 tooltip 也要实底）');
  const floaterTokenRules = rulesOf(CSS).filter((r) => /\[role="tooltip"\]/.test(r.header)
    && /\[class\*="popup" i\]/.test(r.header));
  const SOLID_LAYER = (k) => new RegExp(k + '\\s*:\\s*color-mix\\(in srgb, var\\(--we-panel-color, #1e1f26\\) 96%, transparent\\)');
  const floaterLayersOf = (r) => ['--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-layer-3']
    .filter((k) => SOLID_LAYER(k).test(r.body));
  check('㉔a 浮层令牌豁免规则存在（role=tooltip 与 class*=popup 同一条规则）',
    floaterTokenRules.length === 1, '实际=' + floaterTokenRules.length);
  check('㉔b 三层 bg-layer 令牌都重声明成 --we-panel-color 96%（#354）',
    floaterTokenRules.length === 1 && floaterLayersOf(floaterTokenRules[0]).length === 3,
    '实际=' + (floaterTokenRules.length === 1 ? floaterLayersOf(floaterTokenRules[0]).join(',') : '无规则'));
  check('negative control: 只回填两层时 ㉔b 会判红（判据不是恒真）',
    floaterLayersOf({ body: '--dsw-alias-bg-layer-1: color-mix(in srgb, var(--we-panel-color, #1e1f26) 96%, transparent); --dsw-alias-bg-layer-2: color-mix(in srgb, var(--we-panel-color, #1e1f26) 96%, transparent);' }).length === 2);
  // ── ㉔ 计划卡片（ui-plan 的 PlanCards）与交付卡同一种平铺玻璃 ────────────────
  // 用户对照：同一主题下交付卡（[data-presented-file]）正确、计划卡被洗白。
  // 两者必须逐字同形：只上 --we-chat-glass-fill，不加釉、不加霜。
  console.log('\n㉔ 计划卡片吃平铺对话底（与交付卡同档）');
  const planRules = rulesOf(CSS).filter((r) => /\[data-plan-card\]/.test(r.header));
  const planMain = planRules.filter((r) => /data-we-glass-chat/.test(r.header) && !/data-we-glass-fallback/.test(r.header));
  const flatFormOf = (rule) => ({
    chat: /background-color:\s*var\(--we-chat-glass-fill\)/.test(rule.body),
    flat: /background-image:\s*none/.test(rule.body),
    noFrost: /backdrop-filter:\s*none/.test(rule.body),
  });
  const planForms = planMain.map(flatFormOf);
  check('㉔a 主规则带对话玻璃门并读 chat 平铺底（不加釉不加霜）', planMain.length === 1
    && planForms.every((f) => f.chat && f.flat && f.noFrost));
  check('㉔b 主规则排除原生挡（原生 = 宿主实色）', planMain.length === 1
    && /:not\(\[data-we-thinking-native\]\)/.test(planMain[0].header));
  const syntheticSheen = flatFormOf({ body: 'background-color: var(--we-chat-glass-fill) !important; background-image: linear-gradient(#fff, #fff); backdrop-filter: blur(16px);' });
  check('negative control: 加了釉/霜的合成规则会被 ㉔a 判红', !(syntheticSheen.flat && syntheticSheen.noFrost));

  // ── ㉕ 改动文件卡片 / 变更请求面板：补掉宿主实色底 ───────────────────────────
  // 用户截图：「已编辑 N 个文件」卡片与「无法读取 Git 信息」条都是宿主实色底。
  console.log('\n㉕ 改动文件卡片与变更请求面板不再有实色死底');
  const changedRules = rulesOf(CSS).filter((r) => /\[data-changed-files\]/.test(r.header));
  const changedMain = changedRules.filter((r) => /data-we-glass-chat/.test(r.header) && !/data-we-glass-fallback/.test(r.header));
  const changedForms = changedMain.map(flatFormOf);
  check('㉕a 改动文件卡片带对话玻璃门、清掉 --changes-fill 并读 chat 平铺底', changedMain.length === 1
    && /--changes-fill:\s*transparent/.test(changedMain[0].body)
    && changedForms.every((f) => f.chat && f.flat && f.noFrost));
  const forgeRules = rulesOf(CSS).filter((r) => /\[data-forge-panel\]/.test(r.header));
  check('㉕b 变更请求面板清掉 --forge-fill 实色（背景归右栏玻璃）', forgeRules.length === 1
    && /--forge-fill:\s*transparent/.test(forgeRules[0].body));
  const syntheticSolidHeader = { body: 'background: var(--changes-fill);' };
  check('negative control: 没清 --changes-fill 的合成规则会被 ㉕a 判红',
    !/--changes-fill:\s*transparent/.test(syntheticSolidHeader.body));

  // ── ㉖ 文件预览浮层（编辑文件悬停的改动预览）有实底与上深下浅 ────────────────
  console.log('\n㉖ 文件预览浮层有实底、顶部更深、portal 也垫底');
  const previewRules = rulesOf(CSS).filter((r) => /\[data-changes-hover-preview\]/.test(r.header));
  const previewRoot = previewRules.filter((r) => !/span\[/.test(r.header));
  const previewPortal = previewRules.filter((r) => /span\[/.test(r.header) && /--dsw-alias-bg-layer-1:/.test(r.body));
  check('㉖a 预览根铺固定 rgb 底（不依赖 color-mix，变量没解析也一定有底）', previewRoot.length === 2
    && previewRoot.every((r) => /background-color:\s*rgb\(/.test(r.body) && !/color-mix/.test(r.body)));
  check('㉖b 外层卡片画上深下浅（深色 55% → 透明；浅色 25% → 透明）',
    previewRules.some((r) => /linear-gradient\(180deg, rgba\(0, 0, 0, 0\.55\)/.test(r.body))
    && previewRules.some((r) => /linear-gradient\(180deg, rgba\(0, 0, 0, 0\.25\)/.test(r.body)));
  check('㉖c portal 垫底并把宿主 --dsw-alias-bg-layer-1 换成本层实底（外层卡片自己画的那层也实）',
    previewPortal.length === 2
    && previewPortal.every((r) => /background-color:\s*rgb\(/.test(r.body)
      && /--dsw-alias-bg-layer-1:/.test(r.body)));
  const synthPlain = { body: 'background-color: transparent;' };
  check('negative control: 透明底的合成规则会被 ㉖a 判红', !/background-color:\s*rgb\(/.test(synthPlain.body));

  // ── ㉚ #485 v2：隐藏不拆、回到可见只跑一轮、干净时一轮都不跑 ─────────────────
  // 上一轮的 #487 只砍掉了 `getClientRects` 候选判据，实测每轮仍有 0.6–0.78s 的强制布局，
  // 而且一次切回要跑 3–4 轮（visibilitychange / ResizeObserver / mutation / emit 链各排一轮），
  // 叠出 1.5–3.5s 冻结。这一组钉三件事，缺一条都会回到老症状：
  //   a  隐藏时**不再**摘标记 / 拆装饰根 / 断开 ResizeObserver —— 那些写让布局变脏，
  //      回到前台的第一笔几何读就得为整份 52k 节点文档补一次布局；
  //   b  回到可见后的那一轮是**延后**的（空闲/窗口结束），第一帧不做同步几何测量；
  //   c  隐藏期间没变脏时，那一轮整轮跳过（零几何读、零 DOM 写）。
  console.log('\n㉚ #485 v2 隐藏不拆 / 回到可见单轮 / 干净时零几何读');
  {
    const gateSrc = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-surfaces.js'), 'utf8');
    const hideBranch = (/listen\(document, "visibilitychange", \(\) => \{([\s\S]*?)\n {4}\}\);\n {2}\}/.exec(gateSrc) || ['', ''])[1];
    const hidePart = hideBranch.split('} else {')[0];
    check('㉚a 隐藏分支不再摘标记 / 拆根 / 断观察者（旧写法会让布局变脏）',
      hidePart.length > 0
      && !/weSurfaceUnmark\(record\)/.test(hidePart)
      && !/state\.root\.remove\(\)/.test(hidePart)
      && !/state\.resize\.disconnect\(\)/.test(hidePart)
      && /state\.viewport = \{ w: win\.innerWidth/.test(hidePart),
      hidePart.length ? hidePart.replace(/\s+/g, ' ').slice(0, 120) : '隐藏分支没匹配到（锚点漂移）');
    check('㉚b 回到可见先排"闸内那一轮"（空闲/窗口结束），不在第一帧同步测几何',
      /state\.visibleAt = nowMs\(\);/.test(gateSrc)
      && /state\.scheduleGatedRound\(\);/.test(gateSrc)
      && /requestIdleCallback\(run, \{ timeout: WE_VISIBLE_IDLE_MS \}\)/.test(gateSrc)
      && !/state\.visibleAt = [\s\S]{0,200}?\n\s+state\.schedule\(\);/.test(gateSrc));
    check('㉚c 闸内所有入口共用一轮（gateDone / 尾轮），且干净时整轮跳过',
      /if \(state\.gateDone\) state\.scheduleTrailingRound\(\);/.test(gateSrc)
      && /else state\.scheduleGatedRound\(\);/.test(gateSrc)
      && /if \(opts && opts\.resume && !state\.geomDirty && !state\.resumeForce && state\.lastRefreshAt\) \{/.test(gateSrc)
      && /weSurfaceSameCandidates\(state\)/.test(gateSrc)
      && /state\.geomDirty = true;/.test(gateSrc)
      // 化妆变更（class/style）不得单独把几何判脏 —— 否则每次切回都要付一次全量布局。
      && /if \(!cosmetic\) state\.geomDirty = true;/.test(gateSrc));
    check('㉚f 首次 refresh 前 / 隐藏加载不把"从未装饰"当干净；隐藏前未跑完的结构变更保留为 resumeForce',
      /!state\.geomDirty && !state\.resumeForce && state\.lastRefreshAt/.test(gateSrc)
      && /state\.resumeForce = state\.geomDirty;/.test(hidePart)
      && /state\.resumeForce = false;/.test(gateSrc));
    check('㉚g 闸内那轮跑过后的输入变化 ⇒ 走 schedule() 补尾轮（不再被 gateDone 吞掉）',
      /state\.dirty = true;[\s\S]{0,400}?try \{ state\.schedule\(\); return; \}/.test(gateSrc));

    // 运行级：真的造一个"已装饰好"的状态，然后隐藏 → 回到可见，数几何读次数。
    const gateRun = runSurfaces(SURF_SRC);
    gateRun.sync({ extraGlassSelectors: '#plugin-card' });
    const markedBefore = gateRun.el.getAttribute('data-we-surface-runtime');
    let reads = 0;
    const countRect = (node) => {
      const orig = node.getBoundingClientRect.bind(node);
      node.getBoundingClientRect = () => { reads += 1; return orig(); };
    };
    countRect(gateRun.el); countRect(gateRun.dialog); countRect(gateRun.body);
    gateRun.doc.hidden = true;
    gateRun.dispatch('visibilitychange');
    check('㉚d 隐藏时标记留在原位（不再摘掉，这是"回来不用重建"的前提）',
      markedBefore === 'extra' && gateRun.el.getAttribute('data-we-surface-runtime') === 'extra',
      '实际=' + String(gateRun.el.getAttribute('data-we-surface-runtime')));
    gateRun.doc.hidden = false;
    reads = 0;
    gateRun.dispatch('visibilitychange');
    check('㉚e 回到可见且隐藏期间没变化 ⇒ 闸内那一轮整轮跳过（0 次几何读）',
      reads === 0, '几何读=' + reads);
    // 运行级：首次加载就处于隐藏标签页。旧写法把"从未装饰"当成干净 ⇒ 首次回到可见整轮跳过，
    // 一个玻璃面都不会建；这里必须补建。
    {
      const coldHidden = runSurfaces(SURF_SRC);
      coldHidden.doc.hidden = true;
      coldHidden.sync({ extraGlassSelectors: '#plugin-card' });
      coldHidden.doc.hidden = false;
      coldHidden.dispatch('visibilitychange');
      check('㉚h 首次加载即隐藏 ⇒ 首次回到可见时补建装饰（不是"从未装饰=干净"）',
        coldHidden.el.getAttribute('data-we-surface-runtime') === 'extra',
        'marker=' + String(coldHidden.el.getAttribute('data-we-surface-runtime')));
    }
    // 负对照：把隐藏分支改回旧写法（摘标记 + 拆根），㉚d 必须判红 —— 证明判据有牙。
    const legacyHide = '        for (const record of state.records.values()) weSurfaceUnmark(record);\n'
      + '        state.resize.disconnect(); state.observed.clear();\n'
      + '        if (state.root) { state.root.remove(); state.root = null; }\n';
    const legacyGate = SURF_SRC.replace(
      '        clearGate();\n        state.gateDone = false;',
      '        clearGate();\n        state.gateDone = false;\n' + legacyHide,
    );
    const legacyRun = runSurfaces(legacyGate);
    legacyRun.sync({ extraGlassSelectors: '#plugin-card' });
    legacyRun.doc.hidden = true;
    legacyRun.dispatch('visibilitychange');
    check('negative control: 隐藏分支写回旧的"摘标记 + 拆根"会被㉚d 判红（判据不是恒真）',
      legacyGate !== SURF_SRC
      && legacyRun.el.getAttribute('data-we-surface-runtime') === null);
  }

  // ── ㉛ 玻璃动画/过渡事件：只做相关性过滤，交给 schedule() 的既有帧去重 ─────────
  // 不再保留按事件到达时间的 500ms trailing。旧的 trailing 会在短动画 follow 停止后
  // 再多刷一轮，并把窗口内新起的另一段动画吞到 500ms 后（错过逐帧跟随起手）。
  // 这里钉：
  //   a  四个事件走 scheduleAnimation，且源码中不再有时间窗合并/trailing timer 字段；
  //   b  相关事件直接 state.schedule()，真实 start→end 生命周期结束后快进时间不多刷；
  //   c  上一段事件后 100ms 新起的另一段动画仍立即 leading 并进入 moving follow；
  //   d  相关性只认 enabled + marked + 非 native 的面及其祖先，加上装饰根子树；
  //      无关子树 / disabled / policy-native / 面内普通后代刷新 0 次，面本身与祖先仍触发；
  //   e  moving 逐帧 follow 仍走原 schedule()，followFrames<600 守卫保留；
  //   f  observed 差异增删（main 既有逻辑回归）；隐藏 / dispose 清理；监听只挂一次。
  console.log('\n㉛ 玻璃动画/过渡事件相关性过滤 / 生命周期 / observed 差异增删');
  {
    const animGlassSrc = readFileSync(join(ROOT, 'packages', 'glass', 'src', 'glass-surfaces.js'), 'utf8');
    const ANIM_EVENTS = ['transitionrun', 'transitionend', 'animationstart', 'animationend'];
    check('㉛a 四个事件走 scheduleAnimation，相关事件直连 state.schedule()，不再保留 500ms 合并字段',
      ANIM_EVENTS.every((name) => animGlassSrc.includes(`"${name}"`))
      && /listen\(win, event, state\.scheduleAnimation, \{ capture: true, passive: true \}\);/.test(animGlassSrc)
      && /state\.scheduleAnimation = \(event\) => \{[\s\S]*?state\.schedule\(\);/.test(animGlassSrc)
      && !/WE_ANIMATION_COALESCE_MS|animationTimer|lastAnimationScheduleAt/.test(animGlassSrc));
    check('㉛b moving 逐帧 follow 仍直接走 state.schedule()，且 followFrames<600 守卫保留',
      /if \(moving && state\.followFrames < 600\) \{\s*\n\s*state\.followFrames \+= 1;\s*\n\s*state\.schedule\(\);/.test(animGlassSrc));
    check('㉛v 相关性过滤只认 marked 非 native 的实际输出面及其祖先，另保留 state.root 子树',
      /function weAnimationEventRelevant\(state, target\) \{/.test(animGlassSrc)
      && /if \(record\.marked !== true \|\| record\.mode === "native"\) continue;/.test(animGlassSrc)
      && !/record\.enabled/.test(animGlassSrc.slice(animGlassSrc.indexOf('function weAnimationEventRelevant'), animGlassSrc.indexOf('function weSurfaceCandidates')))
      && /for \(let el = record\.target; el; el = el\.parentElement\) if \(el === target\) return true;/.test(animGlassSrc)
      && /if \(state\.root\) \{/.test(animGlassSrc)
      && !animGlassSrc.includes('state.records.has(el)')
      && /if \(!weAnimationEventRelevant\(state, event && event\.target\)\) return;/.test(animGlassSrc));

    // 运行级 helper：建一个已 sync 好的实例，可控时钟从 0 开始。
    const animApp = () => {
      const app = runSurfaces(SURF_SRC, { clock: true });
      app.sync({ extraGlassSelectors: '#plugin-card' });
      return { app, base: app.rafCount() };
    };

    const runningAnim = () => [{ playState: 'running', effect: { getComputedTiming: () => ({ endTime: 500 }) } }];
    // 动画按帧推进，同一帧中查询几次都应读到同样的状态。
    const animateForFrames = (app, frames, node = app.el) => {
      const base = app.rafCount();
      node.getAnimations = () => app.rafCount() - base <= frames ? runningAnim() : [];
      return base;
    };

    // a. 相关事件一律 leading 直走 schedule；end 不留尾随，快进时间不多刷。
    {
      const { app, base } = animApp();
      app.dispatch('animationstart');
      check('㉛c 相关动画事件立即刷新一轮，不挂合并定时器',
        app.rafCount() - base === 1 && app.timers() === 0,
        '轮次=' + (app.rafCount() - base) + ' timers=' + app.timers());
      app.dispatch('animationend');
      check('㉛d 同一动画的 end 直接走 schedule（rAF 去重），不残留 500ms 尾随定时器',
        app.rafCount() - base === 2 && app.timers() === 0,
        '轮次=' + (app.rafCount() - base) + ' timers=' + app.timers());
      app.clock.advance(2000);
      check('㉛e 事件结束快进 2s 不再产生额外刷新',
        app.rafCount() - base === 2 && app.timers() === 0,
        '轮次=' + (app.rafCount() - base) + ' timers=' + app.timers());
    }

    // b. 真实生命周期：几帧 running follow → end 后收手；旧 500ms 实现在 end 后还会多刷一轮。
    {
      const life = runSurfaces(SURF_SRC, { clock: true });
      life.el.getAnimations = () => [];
      life.sync({ extraGlassSelectors: '#plugin-card' });
      const base = animateForFrames(life, 3);
      life.dispatch('animationstart');
      check('㉛f 有限动画 start 后逐帧 follow，动画结束的那帧收手（同步桩 4 帧）',
        life.rafCount() - base === 4 && life.timers() === 0,
        '轮次=' + (life.rafCount() - base) + ' timers=' + life.timers());
      life.clock.advance(100);
      const beforeEnd = life.rafCount();
      life.dispatch('animationend');
      check('㉛g 动画 end 立即收尾一轮且无 500ms 尾随定时器',
        life.rafCount() - beforeEnd === 1 && life.timers() === 0,
        '轮次=' + (life.rafCount() - beforeEnd) + ' timers=' + life.timers());
      life.clock.advance(2000);
      check('㉛h end 后快进 2s 不再多刷（旧 trailing 实现会在此多一轮）',
        life.rafCount() - beforeEnd === 1 && life.timers() === 0,
        '轮次=' + (life.rafCount() - beforeEnd) + ' timers=' + life.timers());
    }

    // c. 连续动画：上一段事件后 100ms 新起的另一段 start 必须立即 leading，不被旧窗口吞掉。
    {
      const seq = runSurfaces(SURF_SRC, { clock: true });
      seq.el.getAnimations = () => [];
      seq.sync({ extraGlassSelectors: '#plugin-card' });
      const base = animateForFrames(seq, 1);
      seq.dispatch('transitionrun');
      check('㉛i 第一段动画起手后已结束 follow，且无定时器残留',
        seq.rafCount() - base === 2 && seq.timers() === 0,
        '轮次=' + (seq.rafCount() - base) + ' timers=' + seq.timers());
      seq.clock.advance(100);
      const beforeSecond = animateForFrames(seq, 3);
      seq.dispatch('transitionrun');
      check('㉛j 100ms 后另一段动画 start 仍立即 leading 并进入 moving follow（旧 500ms 实现会推迟到窗口后）',
        seq.rafCount() - beforeSecond === 4 && seq.timers() === 0,
        '轮次=' + (seq.rafCount() - beforeSecond) + ' timers=' + seq.timers());
      seq.clock.advance(2000);
      check('㉛k 第二段 follow 收手后无定时器/刷新残留',
        seq.timers() === 0, 'timers=' + seq.timers());
    }

    // d. 相关性：无关子树 / 空态 / 面本身 / 面内普通后代 / 已禁用 / policy-native / 祖先 / root 子树。
    {

      // 无关子树上的四类事件：故意相隔 700ms（>500ms 窗口）⇒ 旧逻辑/无过滤时每事件都会刷新一轮。
      const unrelatedApp = animApp();
      const unrelatedRoot = { nodeType: 1, parentElement: null };
      const unrelatedChild = { nodeType: 1, parentElement: unrelatedRoot };
      for (let i = 0; i < ANIM_EVENTS.length; i += 1) {
        if (i > 0) unrelatedApp.app.clock.advance(700);
        unrelatedApp.app.dispatch(ANIM_EVENTS[i], i % 2 ? unrelatedChild : unrelatedRoot);
      }
      unrelatedApp.app.clock.advance(1000);
      check('㉛w 无关子树上的四类动画事件（孤立且相隔 >500ms）刷新 0 次、无定时器（空闲不再被无关动画拉起）',
        unrelatedApp.app.rafCount() - unrelatedApp.base === 0 && unrelatedApp.app.timers() === 0,
        '轮次=' + (unrelatedApp.app.rafCount() - unrelatedApp.base) + ' timers=' + unrelatedApp.app.timers());

      // 空态：首轮前没有任何面（records 空）且无装饰根 ⇒ 事件直接跳过；但初始化与首次 sync 不能坏。
      const emptyApp = runSurfaces(SURF_SRC, { clock: true });
      const originalQuery = emptyApp.doc.querySelector;
      const originalQueryAll = emptyApp.doc.querySelectorAll;
      emptyApp.doc.querySelector = () => null;
      emptyApp.doc.querySelectorAll = () => [];
      emptyApp.sync({});
      const emptyBase = emptyApp.rafCount();
      emptyApp.dispatch('animationstart', emptyApp.el);
      check('㉛x 面集合为空（records 空且无 root）时动画事件跳过，初始化与 status() 不炸',
        emptyApp.rafCount() - emptyBase === 0 && emptyApp.timers() === 0 && emptyApp.status().length === 0,
        '轮次=' + (emptyApp.rafCount() - emptyBase) + ' status=' + emptyApp.status().length);
      emptyApp.doc.querySelector = originalQuery;
      emptyApp.doc.querySelectorAll = originalQueryAll;
      emptyApp.sync({ extraGlassSelectors: '#plugin-card' });
      const firstSyncBase = emptyApp.rafCount();
      emptyApp.dispatch('animationstart', emptyApp.el);
      check('㉛x2 候选恢复后的首次 sync 正常建立面，相关事件立即一轮刷新',
        emptyApp.status().some((x) => x && x.id === 'extra') && emptyApp.rafCount() - firstSyncBase === 1,
        'status=' + JSON.stringify(emptyApp.status()) + ' 轮次=' + (emptyApp.rafCount() - firstSyncBase));

      // 面本身仍触发；面内普通后代不再触发（不能只凭祖先链命中 records）。
      const selfApp = animApp();
      selfApp.app.dispatch('animationstart', selfApp.app.el);
      check('㉛y 正在输出的面本身的事件仍触发（即时一轮）',
        selfApp.app.rafCount() - selfApp.base === 1, '轮次=' + (selfApp.app.rafCount() - selfApp.base));
      const descApp = animApp();
      const desc = { nodeType: 1, parentElement: descApp.app.el };
      descApp.app.dispatch('transitionrun', desc);
      check('㉛y2 面内普通后代动画不再刷新（旧实现会经 records.has(el) 误触发）',
        descApp.app.rafCount() - descApp.base === 0 && descApp.app.timers() === 0,
        '轮次=' + (descApp.app.rafCount() - descApp.base) + ' timers=' + descApp.app.timers());

      // policy-native 候选：records 里仍有该 target，但已经摘标记 / mode=native ⇒ 忽略。
      const nativeApp = animApp();
      nativeApp.app.sync({ glassSurfacePolicy: { extra: 'native' } });
      const nativeBase = nativeApp.app.rafCount();
      nativeApp.app.dispatch('animationstart', nativeApp.app.el);
      check('㉛y3 已退回 native（policy-native、marked=false）的候选面动画忽略',
        nativeApp.app.status().some((x) => x && x.id === 'extra' && x.mode === 'native')
        && nativeApp.app.rafCount() - nativeBase === 0 && nativeApp.app.timers() === 0,
        'status=' + JSON.stringify(nativeApp.app.status()) + ' 轮次=' + (nativeApp.app.rafCount() - nativeBase));

      // 真正 disabled 的候选（左栏未启用）：records 里存在但 enabled=false ⇒ 动画 0 刷新。
      const disabledSidebarApp = (src) => {
        const app = runSurfaces(src, { clock: true });
        const oq = app.doc.querySelector, oqa = app.doc.querySelectorAll;
        const left = {
          nodeType: 1, isConnected: true, ownerDocument: app.doc, parentElement: null,
          getAttribute: () => null, setAttribute: () => {}, removeAttribute: () => {}, hasAttribute: () => false,
          closest: () => null, matches: () => false, querySelector: () => null, querySelectorAll: () => [],
          getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
          getAnimations: () => [],
        };
        app.doc.querySelector = (sel) => sel === 'div:has(> [data-slot="sidebar"])' ? left : oq(sel);
        app.doc.querySelectorAll = (sel) => sel === 'div:has(> [data-slot="sidebar"])' ? [left] : oqa(sel);
        app.sync({ leftSidebarGlass: false });
        return { app, left };
      };
      const disabledCase = disabledSidebarApp(SURF_SRC);
      const disabledBase = disabledCase.app.rafCount();
      disabledCase.app.dispatch('animationstart', disabledCase.left);
      check('㉛y4 已禁用候选面（enabled=false，records 仍存在）的动画不触发刷新',
        disabledCase.app.status().some((x) => x && x.id === 'left-sidebar' && x.mode === 'native')
        && disabledCase.app.rafCount() - disabledBase === 0 && disabledCase.app.timers() === 0,
        'status=' + JSON.stringify(disabledCase.app.status()) + ' 轮次=' + (disabledCase.app.rafCount() - disabledBase));

      // 面祖先（frame / 侧栏 grid 过渡）：target 是 record target 的祖先 ⇒ 仍立即一轮并进入 moving 跟随。
      const frameApp = animApp();
      frameApp.app.el.parentElement = frameApp.app.body;
      frameApp.app.sync({ extraGlassSelectors: '#plugin-card' });
      const frameBase = animateForFrames(frameApp.app, 3, frameApp.app.body);
      frameApp.app.dispatch('transitionrun', frameApp.app.body);
      check('㉛z 面祖先（frame / 侧栏 grid 过渡）的事件仍立即一轮并进入 moving 逐帧跟随',
        frameApp.app.rafCount() - frameBase === 4 && frameApp.app.timers() === 0,
        '轮次=' + (frameApp.app.rafCount() - frameBase) + ' timers=' + frameApp.app.timers());

      // state.root 及其子树（plate）保留：用真正会生成 root+plate 的左栏 root 模式验证。
      const rootApp = runSurfaces(SURF_SRC, { clock: true });
      const makeNode = (tag) => {
        const attrs = new Map();
        const node = {
          nodeType: 1, tagName: tag, isConnected: true, parentElement: null, children: [], style: {},
          getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
          setAttribute: (k, v) => { attrs.set(k, String(v)); },
          removeAttribute: (k) => { attrs.delete(k); },
          hasAttribute: (k) => attrs.has(k),
          closest: () => null, matches: () => false,
          querySelector: () => null, querySelectorAll: () => [],
          getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON() { return this; } }),
          getAnimations: () => [],
          appendChild(child) { child.parentElement = node; node.children.push(child); return child; },
          remove() {
            if (node.parentElement && Array.isArray(node.parentElement.children)) {
              const i = node.parentElement.children.indexOf(node);
              if (i >= 0) node.parentElement.children.splice(i, 1);
              node.parentElement = null;
            }
          },
          contains(other) { for (let n = other; n; n = n.parentElement) if (n === node) return true; return false; },
        };
        return node;
      };
      rootApp.doc.createElement = (tag) => makeNode(tag);
      rootApp.body.children = [];
      rootApp.body.appendChild = (child) => { child.parentElement = rootApp.body; rootApp.body.children.push(child); return child; };
      const rq = rootApp.doc.querySelector, rqa = rootApp.doc.querySelectorAll;
      rootApp.doc.querySelector = (sel) => sel === 'div:has(> [data-slot="sidebar"])' ? rootApp.el : rq(sel);
      rootApp.doc.querySelectorAll = (sel) => sel === 'div:has(> [data-slot="sidebar"])' ? [rootApp.el] : rqa(sel);
      // 先以 disabled 建出 record（record.enabled=false 只在建时拷贝、之后不随 entry 回写），
      // 再启用同一 target：相关性必须看当前 marked，而不是陈旧的 record.enabled。
      rootApp.sync({ leftSidebarGlass: false });
      const offBase = rootApp.rafCount();
      rootApp.dispatch('animationstart', rootApp.el);
      check('㉛z1 同一 left target 处于 disabled 时动画不刷新',
        rootApp.status().some((x) => x && x.id === 'left-sidebar' && x.mode === 'native')
        && rootApp.rafCount() - offBase === 0 && rootApp.timers() === 0,
        'status=' + JSON.stringify(rootApp.status()) + ' 轮次=' + (rootApp.rafCount() - offBase)
        + ' timers=' + rootApp.timers());
      rootApp.sync({ leftSidebarGlass: true });
      const rootNode = rootApp.body.children.find((n) => n.getAttribute('data-we-surface-root') === 'v1');
      const plate = rootNode && rootNode.children[0];
      const rootBase = rootApp.rafCount();
      if (plate) rootApp.dispatch('animationstart', plate);
      check('㉛z2 disabled→enabled 复用同一 record 后仍按 marked 正确激活，装饰根 subtree（plate）动画触发刷新',
        !!plate && rootApp.status().some((x) => x && x.id === 'left-sidebar' && x.mode === 'root')
        && rootApp.rafCount() - rootBase === 1 && rootApp.timers() === 0,
        'plate=' + !!plate + ' status=' + JSON.stringify(rootApp.status())
        + ' 轮次=' + (rootApp.rafCount() - rootBase) + ' timers=' + rootApp.timers());

      // 负对照：去掉相关性判断后，同一无关子树的四类孤立事件会逐事件刷新 ⇒ ㉛w 有牙。
      const noRelevanceSrc = SURF_SRC.replace('      if (!weAnimationEventRelevant(state, event && event.target)) return;\n', '');
      const unguarded = runSurfaces(noRelevanceSrc, { clock: true });
      unguarded.sync({ extraGlassSelectors: '#plugin-card' });
      const unguardedBase = unguarded.rafCount();
      for (let i = 0; i < ANIM_EVENTS.length; i += 1) {
        if (i > 0) unguarded.clock.advance(700);
        unguarded.dispatch(ANIM_EVENTS[i], i % 2 ? unrelatedChild : unrelatedRoot);
      }
      check('negative control: 去掉相关性过滤后无关子树事件会刷新 ⇒ ㉛w 判据不是恒真',
        noRelevanceSrc !== SURF_SRC && unguarded.rafCount() - unguardedBase > 0,
        '轮次=' + (unguarded.rafCount() - unguardedBase));

      // 负对照 2：换回旧的“祖先链命中 records”相关性（含 disabled、含面内后代），
      //          面内后代与 disabled 两个新判据都必须变红，证明它们能抓住旧缺陷。
      const legacyRelevantFn = [
        'function weAnimationEventRelevant(state, target) {',
        '  if (!target) return false;',
        '  for (let el = target; el; el = el.parentElement) {',
        '    if (state.records.has(el) || el === state.root) return true;',
        '  }',
        '  for (const surface of state.records.keys()) {',
        '    for (let el = surface.parentElement; el; el = el.parentElement) if (el === target) return true;',
        '  }',
        '  return false;',
        '}',
      ].join('\n');
      const legacyRelevanceSrc = animGlassSrc.replace(
        /function weAnimationEventRelevant\(state, target\) \{[\s\S]*?\n\}/,
        legacyRelevantFn,
      );
      const legacyDesc = runSurfaces(legacyRelevanceSrc, { clock: true });
      legacyDesc.sync({ extraGlassSelectors: '#plugin-card' });
      const legacyDescBase = legacyDesc.rafCount();
      legacyDesc.dispatch('transitionrun', { nodeType: 1, parentElement: legacyDesc.el });
      const legacyDisabled = disabledSidebarApp(legacyRelevanceSrc);
      const legacyDisabledBase = legacyDisabled.app.rafCount();
      legacyDisabled.app.dispatch('animationstart', legacyDisabled.left);
      check('negative control: 旧相关性会误触发面内后代与 disabled 候选 ⇒ ㉛y2/y4 判据不是恒真',
        legacyRelevanceSrc !== animGlassSrc
        && legacyDesc.rafCount() - legacyDescBase > 0
        && legacyDisabled.app.rafCount() - legacyDisabledBase > 0,
        '后代轮次=' + (legacyDesc.rafCount() - legacyDescBase)
        + ' disabled轮次=' + (legacyDisabled.app.rafCount() - legacyDisabledBase));
    }

    // e. moving 逐帧 follow 仍走原 schedule()：动画 running 期间每轮 refresh 续下一帧。
    {
      const follow = runSurfaces(SURF_SRC, { clock: true });
      follow.el.getAnimations = () => [];
      follow.sync({ extraGlassSelectors: '#plugin-card' });
      const base = animateForFrames(follow, 3);
      follow.dispatch('animationstart');
      check('㉛k2 moving 动画起手后逐帧 follow 走原 schedule()（同步桩内连跑 4 帧）',
        follow.rafCount() - base === 4 && follow.timers() === 0,
        '轮次=' + (follow.rafCount() - base) + ' timers=' + follow.timers());
      follow.clock.advance(2000);
      check('㉛l2 动画停止后 follow 立即收手，无残留定时器/刷新',
        follow.rafCount() - base === 4 && follow.timers() === 0,
        '轮次=' + (follow.rafCount() - base));
      // 负对照：若 follow 被误接到事件筛入口（不带 event.target 会被过滤）⇒ follow 断供，不是 4 帧。
      const mergedFollow = SURF_SRC.replace(
        '    state.followFrames += 1;\n    state.schedule();',
        '    state.followFrames += 1;\n    state.scheduleAnimation();',
      );
      const badFollow = runSurfaces(mergedFollow, { clock: true });
      badFollow.el.getAnimations = () => [];
      badFollow.sync({ extraGlassSelectors: '#plugin-card' });
      const badBase = animateForFrames(badFollow, 3);
      badFollow.dispatch('animationstart');
      check('negative control: follow 误接事件筛入口会被㉛k2 判红（判据不是恒真）',
        mergedFollow !== SURF_SRC && badFollow.rafCount() - badBase !== 4,
        '轮次=' + (badFollow.rafCount() - badBase));
    }

    // f. observed 只做差异增删：同一集合不重 observe；祖先链变长/变短只补 observe/unobserve 差异项。
    {
      const obs = runSurfaces(SURF_SRC, { clock: true });
      obs.sync({ extraGlassSelectors: '#plugin-card' });
      const firstObserved = obs.roObserved();
      obs.sync({ extraGlassSelectors: '#plugin-card' });
      check('㉛m 候选集合不变时不重新 observe（observed 无差异不碰 ResizeObserver）',
        obs.roObserved().length === firstObserved.length && obs.roUnobserved().length === 0,
        'observed=' + obs.roObserved().length + ' unobserve=' + obs.roUnobserved().length);
      obs.el.parentElement = obs.body;
      obs.sync({ extraGlassSelectors: '#plugin-card' });
      check('㉛n 祖先链新增 body ⇒ 只为新增项补 observe（el 不重 observe）',
        obs.roObserved().includes(obs.body)
        && obs.roObserved().filter((x) => x === obs.el).length === 1
        && obs.roUnobserved().length === 0,
        'observe=' + obs.roObserved().length + ' unobserve=' + obs.roUnobserved().length);
      obs.el.parentElement = null;
      obs.sync({ extraGlassSelectors: '#plugin-card' });
      check('㉛o 祖先链移除 body ⇒ 只为被移除项 unobserve（保留项不重装）',
        obs.roUnobserved().includes(obs.body) && obs.roUnobserved().length === 1,
        'unobserve=' + obs.roUnobserved().length);
    }

    // g. 隐藏 / dispose 清理：相关 run/end 不留尾随 timer；隐藏后、dispose 后事件不再刷新。
    {
      const hideApp = animApp();
      hideApp.app.dispatch('animationstart');
      hideApp.app.dispatch('animationend');
      const before = hideApp.app.rafCount() - hideApp.base;
      check('㉛p 隐藏前 run/end 已直接处理完毕且无尾随定时器', hideApp.app.timers() === 0 && before === 2,
        'timers=' + hideApp.app.timers() + ' 轮次=' + before);
      hideApp.app.doc.hidden = true;
      hideApp.app.dispatch('visibilitychange');
      check('㉛q 隐藏后无定时器且不再安排刷新',
        hideApp.app.timers() === 0 && hideApp.app.rafCount() - hideApp.base === before,
        'timers=' + hideApp.app.timers());
      hideApp.app.dispatch('animationstart', hideApp.app.el);
      hideApp.app.clock.advance(2000);
      check('㉛r 隐藏后收到动画事件 + 快进 2s 都不产生刷新', hideApp.app.rafCount() - hideApp.base === before,
        '轮次=' + (hideApp.app.rafCount() - hideApp.base));

      const disposed = animApp();
      disposed.app.dispatch('animationstart');
      disposed.app.dispatch('animationend');
      const disposedBefore = disposed.app.rafCount() - disposed.base;
      disposed.app.dispose();
      check('㉛s dispose 断开观察者且无待执行定时器',
        disposed.app.timers() === 0 && disposed.app.roDisconnected() >= 1,
        'timers=' + disposed.app.timers() + ' roDisconnected=' + disposed.app.roDisconnected());
      disposed.app.clock.advance(2000);
      disposed.app.dispatch('animationstart', disposed.app.el);
      check('㉛t dispose 后快进 + 再收到动画事件都不再刷新（state 已作废）',
        disposed.app.rafCount() - disposed.base === disposedBefore,
        '轮次=' + (disposed.app.rafCount() - disposed.base));
    }

    // h. 监听只注册一次（state 建立时），不随 sync / 选择器变化重复挂载。
    {
      const once = runSurfaces(SURF_SRC, { clock: true });
      once.sync({ extraGlassSelectors: '#plugin-card' });
      once.sync({ extraGlassSelectors: '#plugin-card' });
      once.sync({ extraGlassSelectors: '#plugin-card' });
      check('㉛u 动画事件监听只注册一次（多次 sync/选择器更新不重复挂载）',
        ANIM_EVENTS.every((name) => once.listenerCount(name) === 1),
        ANIM_EVENTS.map((name) => name + '=' + once.listenerCount(name)).join(' '));
    }

  }

  // ── ㉗ HoverCard 玻璃只认唯一的直接子 div ───────────────────────────────────
  // 回归：> div 会把宿主 TurnUsagePanel（title / titleRule 两个 div）和第三方弹层
  // （标题 / 摘要 / 影响清单等多个 div）的每个直接子 div 都涂上 HoverCard 的底、
  // 渐变与霜，看起来是多条不同色的色带。真实 HoverCard 的外层只有一张卡片 div。
  console.log('\n㉗ 悬停卡玻璃只涂唯一的直接子 div');
  const hovercardRules = rulesOf(CSS).filter((r) => /data-we-glass-floaters/.test(r.header)
    && /\[role="dialog"\]/.test(r.header)
    && (/--we-hovercard-alpha/.test(r.body) || /data-we-glass-fallback/.test(r.header)));
  check('㉗a 正常档与无霜回退档各一条', hovercardRules.length === 2,
    hovercardRules.length + ' 条');
  check('㉗b 两条都只认唯一的直接子 div（> div:only-of-type）',
    hovercardRules.length === 2
    && hovercardRules.every((r) => r.header.endsWith('> div:only-of-type')),
    hovercardRules.map((r) => r.header.slice(-28)).join(' | '));
  const strippedHovercard = hovercardRules.map((r) => r.header.replace(':only-of-type', ''));
  check('negative control: 摘掉 :only-of-type 会被 ㉗b 判红',
    !strippedHovercard.every((h) => h.endsWith('> div:only-of-type')));

}

// ═══ ㉘ #404 镜面高光强度：一个旋钮同时覆盖主块三档与侧栏派生档 ═══════════════
// 验收口径（issue #404）：
//   · 强度 0 ⇒ 主块三档与侧栏派生档的釉光**全部归零**（只保留底与霜）；
//   · 强度 100 ⇒ 与接线前逐值相同（基数 × 1）；
//   · 负对照：只关主块、侧栏 `--we-sidebar-sheen` 仍非零 ⇒ 必须判红。
// 判据分两半：CSS 侧（三个档值的乘数）与 JS 侧（两条写入点），缺一条就算没接全。
console.log('\n㉘ #404 镜面高光强度：主块三档 × 侧栏派生档 = 同一个系数');
{
  const SHEEN_KEYS = ['--we-panel-sheen-a', '--we-panel-sheen-b', '--we-panel-sheen-c'];
  // ⚠️ 本文件的 CSS 是**主包 + 玻璃包**两份样式表拼起来的（见 CSS_BODY 的取文处），
  //    所以按"第一个 body 块"取会拿到主包那份（它没有釉光三档）。这里直接按声明扫全文：
  //    每个键恰好两处定义 —— 第一处浅色、第二处深色（「侧栏全透明」那条是 0，不是 calc）。
  const scaledBases = (cssText, key) => [...cssText.matchAll(new RegExp(
    key + ':\\s*calc\\(\\s*([0-9.]+)\\s*\\*\\s*var\\(--we-sheen-scale, 1\\)\\s*\\)', 'g'))].map((m) => m[1]);
  const panelBases = (cssText) => SHEEN_KEYS.flatMap((k) => scaledBases(cssText, k));
  const lightBase = SHEEN_KEYS.map((k) => (scaledBases(CSS, k)[0] || ''));
  const darkBase = SHEEN_KEYS.map((k) => (scaledBases(CSS, k)[1] || ''));
  check('㉘a 主块三档在浅 / 深两档都乘 --we-sheen-scale，基数与接线前逐字相同',
    lightBase.join(',') === '0.10,0.03,0.05' && darkBase.join(',') === '0.07,0.02,0.03',
    'light=' + lightBase.join(',') + ' dark=' + darkBase.join(','));
  const mutatedPanel = CSS.replace('calc(0.10 * var(--we-sheen-scale, 1))', '0.10');
  check('negative control: 主块漏乘系数（浅 / 深任一处）会被 ㉘a 判红',
    SHEEN_KEYS.some((k) => scaledBases(mutatedPanel, k).length !== 2));

  // JS 侧：0–100 ⇒ 0–1；缺省（旧设置 / 无键）⇒ 1。
  const scaleOf = (patch) => run(effectsBody, patch).wrote.get('--we-sheen-scale');
  check('㉘b 玻璃层把 0 / 55 / 100 折成 0 / 0.55 / 1，缺键回落 1',
    scaleOf({ glassSheenStrength: 0 }) === '0'
    && scaleOf({ glassSheenStrength: 55 }) === '0.55'
    && scaleOf({ glassSheenStrength: 100 }) === '1'
    && scaleOf({}) === '1',
    '0=' + scaleOf({ glassSheenStrength: 0 }) + ' 55=' + scaleOf({ glassSheenStrength: 55 })
    + ' 100=' + scaleOf({ glassSheenStrength: 100 }) + ' 缺键=' + scaleOf({}));
  // 侧栏的两条写入点：自定义（glass.js 由透明度派生）与跟随全局（glass-layer.js 写 1）。
  const SIDEBAR_SCALE = /var\(--we-sheen-scale, 1\)/;
  const sidebarSheen = (patch) => String(run(effectsBody, patch).wrote.get('--we-sidebar-sheen') || '');
  const custom = sidebarSheen({ glassSheenStrength: 50 });
  const follow = sidebarSheen({ glassSheenStrength: 50, sidebarFollowGlobal: true });
  check('㉘c 侧栏派生档在两条写入点都乘同一个系数（自定义 + 跟随全局）',
    SIDEBAR_SCALE.test(custom) && SIDEBAR_SCALE.test(follow),
    'custom=' + custom + ' follow=' + follow);
  check('negative control: 侧栏写入点漏乘系数会被 ㉘c 判红',
    !SIDEBAR_SCALE.test(custom.replace('var(--we-sheen-scale, 1)', '1')));
  // 数值验收：0 ⇒ 全 0；0.5 ⇒ 各减半；1 ⇒ 与接线前逐值相同（CSS 基数与 JS 写入点各自可算）。
  // ⚠️ 别写成 `base * 0 === 0`（恒真）：那只是「基数非空」的另一种写法，乘数链断了也照样绿。
  const evalSheen = (expr, scale) => {
    const m = /^calc\(\s*([0-9.]+)\s*\*\s*var\(--we-sheen-scale, 1\)\s*\)$/.exec(expr);
    return m ? Number(m[1]) * scale : null;
  };
  const panel = panelBases(CSS);
  const panelBase = panel.map((b) => Number(b));
  const panelAt = (scale) => panelBase.map((b) => b * scale);
  const oldAlpha = Number((/calc\(([0-9.]+) \*/.exec(custom) || [])[1]);
  check('㉘d 强度 0 / 50 / 100 ⇒ 主块六档与侧栏派生档按同一系数缩放（0 / 减半 / 原值）',
    panel.length === 6 && panelBase.every((b) => Number.isFinite(b) && b > 0)
    && panelAt(0).every((v) => v === 0)
    && panelAt(0.5).every((v, i) => v === panelBase[i] / 2)
    && panelAt(1).every((v, i) => v === panelBase[i])
    && evalSheen(custom, 0) === 0
    && evalSheen(custom, 0.5) === oldAlpha / 2
    && evalSheen(custom, 1) === oldAlpha,
    'panel@0=' + panelAt(0).join(',') + ' panel@0.5=' + panelAt(0.5).join(',')
    + ' sidebar@0=' + evalSheen(custom, 0) + ' sidebar@0.5=' + evalSheen(custom, 0.5)
    + ' (基数 ' + oldAlpha + ')');
  check('㉘e 设置键默认 100、量程 0–100，且进了模块 / 页签重置',
    SCHEMA.DEFAULTS.glassSheenStrength === 100
    && SCHEMA.KINDS.glassSheenStrength && SCHEMA.KINDS.glassSheenStrength.min === 0
    && SCHEMA.KINDS.glassSheenStrength.max === 100
    && SCHEMA.RESET_MODULES.glass.includes('glassSheenStrength')
    && SCHEMA.RESET_TABS.appearance.includes('glassSheenStrength'));
}

// ── #485：玻璃面同步不得再触发同步全量重排（52k 节点 DOM 单次 0.6–0.9s）──────────
{
  const surfacesSrc = readFileSync(new URL('../packages/glass/src/glass-surfaces.js', import.meta.url), 'utf8');
  const extraSrc = readFileSync(new URL('../packages/glass/src/glass-extra.js', import.meta.url), 'utf8');
  check('#485 面板存活判据不再用 getClientRects',
    !/rightLive[^\n]*getClientRects/.test(surfacesSrc) && !/panel\.getClientRects\(\)/.test(surfacesSrc));
  check('#485 根叶矩形每轮只读一次（读写分相）',
    /let rootOrigin = state\.root \? state\.root\.getBoundingClientRect\(\) : null;/.test(surfacesSrc)
    && /if \(!rootOrigin\) rootOrigin = state\.root\.getBoundingClientRect\(\);/.test(surfacesSrc));
  check('#485 emit 链按帧合并 + 大 DOM 节流 + class/style 去抖',
    /coalesce: true/.test(extraSrc)
    && /lastRefreshAt/.test(surfacesSrc)
    && /> 20000/.test(surfacesSrc)
    && /cosmeticTimer/.test(surfacesSrc)
    && /state\.visibleAt/.test(surfacesSrc));
  check('#485 负对照：把 getClientRects 判据写回去会被同一条判据抓到',
    /panel\.getClientRects\(\)/.test('panel.getClientRects()'));
}

// ── #491：非纯主题基底接管壳层底色（随滑杆变化，且不压过无霜回退）────────────────
{
  const css = styleText();
  const takeover = /body\[data-we-glass-page\]\[data-we-theme-base\]:not\(\[data-we-theme-base="pure"\]\):not\(\[data-we-glass-fallback\]\) \[data-we-shell-backdrop="1"\]\s*\{\n([\s\S]*?)\n {4}\}/.exec(css);
  const body = takeover ? takeover[1] : '';
  check('#491 非纯基底接管：用基底实色按玻璃透明度混色，不再读手动玻璃色',
    Boolean(takeover)
    && /var\(--we-base-shell-solid/.test(body)
    && /calc\(\(var\(--we-glass-alpha, 0\.25\) \+ 0\.30\) \* 100%\)/.test(body)
    && !/--we-surface-tint/.test(body)
    && !/--we-left-sidebar-alpha/.test(body)
    && !/max\(/.test(body),
    'rule=' + (body.replace(/\s+/g, ' ').slice(0, 120) || '(missing)'));
  check('#491 接管规则只在有模糊内核时生效、并放行无霜回退',
    /@supports \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)\s*\{\n {4}body\[data-we-glass-page\]\[data-we-theme-base\]:not\(\[data-we-theme-base="pure"\]\):not\(\[data-we-glass-fallback\]\)/.test(css));
  const mutated = body.replace('calc((var(--we-glass-alpha, 0.25) + 0.30) * 100%)',
    'calc(max(var(--we-left-sidebar-alpha), 0.4) * 100%)');
  check('#491 负对照：把 max(--we-left-sidebar-alpha, 0.4) 写回去会被第一条判据抓到',
    Boolean(takeover) && mutated !== body && /max\(/.test(mutated));
}

/** 玻璃写入的行为快照（P0 与 P3 共用）：只收玻璃变量与 `data-we-*` 属性，键排序后返回。 */
const GLASS_SNAP_VAR_RE = /^--we-(?:glass|blur|saturate|sheen|surface-tint|mask|sidebar|left-sidebar|titlebar|settings-window|floaters|hovercard|file-preview|content-surface|chat-|thinking-trigger|capsule|inline-code)/;
const glassSnapOf = (box) => {
  const style = {};
  [...box.wrote.keys()].filter((k) => GLASS_SNAP_VAR_RE.test(k)).sort()
    .forEach((k) => { style[k] = box.wrote.get(k); });
  const attrs = {};
  [...box.attrs.keys()].filter((k) => k.startsWith('data-we-')).sort()
    .forEach((k) => { attrs[k] = box.attrs.get(k); });
  return { style, attrs };
};

// ═══ P0 行为快照矩阵（重构的等价性证据）══════════════════════════════════════════
// 目的：把 applyGlass / applyGlassLayer 对 body.style 与 body 属性的**玻璃写入**钉成一份
// 可逐字节比对的快照。重构期间每一刀先证明"不改行为"；确需改行为时，在**同一个 commit**
// 里用 `--update-snapshot` 重录，快照 diff 就是变更说明。
//
// 口径：
//   · 只收玻璃相关变量（`--we-glass*` / 各面前缀 / 全局量）与 `data-we-*` 属性；壁纸与
//     字体写入各有自己的守卫，不在这里重复钉。
//   · 每个用例一个新沙箱（`run` 每次 new），避免上一档的残留污染下一档。
//   · 键排序后序列化 ⇒ diff 只反映值的变化，不反映 Map 插入顺序。
//   · 矩阵只覆盖玻璃 JS 的两个写入面；`bootHold` 在沙箱里没有 window、会直接放行，
//     由 verify-glass-boot-hold 单独负责，故不放进矩阵。
//
// Usage: node test/verify-glass-surfaces.mjs --update-snapshot   # 仅限有意改行为时
console.log('\nP0 行为快照矩阵（body.style / body 属性的玻璃写入）');
{
  const SNAP_FILE = join(ROOT, 'test', 'fixtures', 'glass-style-snapshot.json');
  const SNAP_UPDATE = process.argv.includes('--update-snapshot');
  const SNAP_ALL = {
    settingsWindow: 'custom', conversation: 'custom', thinkingTrigger: 'custom', floaters: 'custom',
    filePreview: 'custom', hoverCard: 'custom', leftSidebar: 'custom', titlebar: 'custom',
    sidebar: 'custom', sidebarContent: 'custom',
  };
  const SNAP_CASES = {
    // 两态基线
    'base': {},
    'inherit': { glassMode: {} },
    'custom-all': { glassMode: SNAP_ALL },
    // 逐面独立：自己的值与全局值必须真的不同，否则用例证明不了"读的是谁"
    'custom-settingsWindow': { glassMode: { settingsWindow: 'custom' }, settingsWindowTransparency: 35, settingsWindowBlur: 8 },
    'custom-conversation': { glassMode: { conversation: 'custom' }, conversationColor: '#123456', chatGlassFidelity: 70 },
    'custom-thinkingTrigger': { glassMode: { thinkingTrigger: 'custom' }, thinkingTriggerTransparency: 35, thinkingTriggerBlur: 8 },
    'custom-floaters': { glassMode: { floaters: 'custom' }, floatersTransparency: 35, floatersBlur: 8 },
    'custom-filePreview': { glassMode: { filePreview: 'custom' }, filePreviewTransparency: 35, filePreviewBlur: 8 },
    'custom-hoverCard': { glassMode: { hoverCard: 'custom' }, hoverCardTransparency: 35, hoverCardBlur: 8 },
    'custom-leftSidebar': { glassMode: { leftSidebar: 'custom' }, leftSidebarTransparency: 35, leftSidebarBlur: 8 },
    'custom-titlebar': { glassMode: { titlebar: 'custom' }, titlebarTransparency: 35, titlebarBlur: 8 },
    'custom-sidebar': { glassMode: { sidebar: 'custom' }, sidebarBlur: 8, sidebarAlpha: 35, sidebarColor: '#123456' },
    'custom-sidebarContent': { glassMode: { sidebarContent: 'custom' }, sidebarContentAlpha: 35, sidebarContentColor: '#123456' },
    // 门控与侧栏态
    'gates-off': {
      leftSidebarGlass: false, titlebarGlass: false, sidebarGlass: false, thinkingGlass: false,
      composerNative: true, codeBannerNative: true, codeBannerUnstick: true,
      sidebarFullClear: true, floaterSolidBase: false,
    },
    // 区域真原生门控：off 档必须挂 data-we-off-*（CSS 整组不匹配）
    'off-floaters': { glassMode: { floaters: 'off' } },
    'off-thinking-trigger': { glassMode: { thinkingTrigger: 'off' } },
    'off-capsule': { glassMode: { capsule: 'off' } },
    'sidebar-follow': { sidebarFollowGlobal: true, sidebarGlass: true },
    'sidebar-follow-off': { sidebarFollowGlobal: false, sidebarGlass: true },
    'sidebar-fullclear': { sidebarFullClear: true, sidebarGlass: true },
    // 主题三态（light/dark 走 applyGlass 的整族早退）
    'theme-light': { themeMode: 'light' },
    'theme-dark': { themeMode: 'dark' },
    'theme-glass': { themeMode: 'glass' },
    // 刻度两端 + 胶囊 + Beta 圆角
    'zero-values': {
      glassAlpha: 0, blur: 0, glassFidelity: 0, glassSheenStrength: 0, settingsMaskStrength: 0,
      sidebarBlur: 0, sidebarAlpha: 0, sidebarContentAlpha: 0,
      leftSidebarTransparency: 0, leftSidebarBlur: 0, titlebarTransparency: 0, titlebarBlur: 0,
      hoverCardTransparency: 0, hoverCardBlur: 0, filePreviewTransparency: 0, filePreviewBlur: 0,
      thinkingTriggerTransparency: 0, thinkingTriggerBlur: 0, floatersTransparency: 0, floatersBlur: 0,
      capsuleBlur: 0, capsuleColor: '',
      glassMode: { capsule: 'custom' },
    },
    'max-values': {
      glassAlpha: 100, blur: 60, glassFidelity: 100, glassSheenStrength: 100, settingsMaskStrength: 100,
      sidebarBlur: 60, sidebarAlpha: 100, sidebarContentAlpha: 100,
      leftSidebarTransparency: 100, leftSidebarBlur: 60, titlebarTransparency: 100, titlebarBlur: 60,
      hoverCardTransparency: 100, hoverCardBlur: 60, filePreviewTransparency: 100, filePreviewBlur: 60,
      thinkingTriggerTransparency: 100, thinkingTriggerBlur: 60, floatersTransparency: 100, floatersBlur: 60,
      capsuleBlur: 60, capsuleColor: '#ff00ff',
      glassMode: { capsule: 'custom' },
    },
    'beta-corners': {
      glassInnerCornersBeta: true, leftSidebarCornerRadius: '12', leftSidebarSquareTL: false,
      rightSidebarCornerRadius: '20', rightSidebarSquareBR: false,
    },
  };
  const actual = { cases: {} };
  for (const [name, patch] of Object.entries(SNAP_CASES)) {
    actual.cases[name] = glassSnapOf(run(effectsBody, patch));
  }
  actual._note = '玻璃写入行为快照（P0）。有意改行为时用 --update-snapshot 重录，并让 diff 进 commit。';
  const text = JSON.stringify(actual, null, 2) + '\n';
  if (SNAP_UPDATE) writeFileSync(SNAP_FILE, text);
  let expected = null;
  try { expected = JSON.parse(readFileSync(SNAP_FILE, 'utf8')); } catch { /* 文件缺失/损坏 ⇒ 保持 null（下面按"未建基线"处理） */ }
  const same = expected !== null && JSON.stringify(expected) === JSON.stringify(actual);
  // 首个差异的**可读定位**：用例 → 键 → 旧值/新值。没有它，快照失败只剩"整份 JSON 不同"。
  const firstDiff = (a, b) => {
    if (!a || !b) return '快照文件不存在（先跑一次 --update-snapshot）';
    for (const name of Object.keys(b.cases)) {
      const ac = a.cases && a.cases[name];
      const bc = b.cases[name];
      if (!ac) return '缺少用例 ' + name;
      for (const kind of ['style', 'attrs']) {
        const keys = new Set([...Object.keys(ac[kind] || {}), ...Object.keys(bc[kind] || {})]);
        for (const k of keys) {
          const av = ac[kind] && ac[kind][k];
          const bv = bc[kind] && bc[kind][k];
          if (av !== bv) return name + ' · ' + k + '：' + String(av) + ' → ' + String(bv);
        }
      }
    }
    return '用例集合不同';
  };
  const caseCount = Object.keys(actual.cases).length;
  const maxKeys = Math.max(...Object.values(actual.cases).map((c) => Object.keys(c.style).length));
  check('快照覆盖：至少 18 个用例，每个用例至少 8 个玻璃写入',
    caseCount >= 18 && Object.values(actual.cases).every((c) => Object.keys(c.style).length >= 8),
    caseCount + ' 个用例；最少写入 ' + Math.min(...Object.values(actual.cases).map((c) => Object.keys(c.style).length)));
  check('快照非空：至少一个用例写满 20+ 变量（防沙箱静默返回空表）', maxKeys >= 20, '最多写入 ' + maxKeys + ' 个');
  check('行为快照与入库基准逐字节一致（重构等价性证据）', same,
    same ? '与 ' + SNAP_FILE + ' 一致' : firstDiff(expected, actual)
      + '（确属有意改行为时跑 node test/verify-glass-surfaces.mjs --update-snapshot）');
  // 负对照：改一个真实值必须被同一条比较判出（否则"快照相等"可能只是两边都空/都没比较）。
  const mutated = JSON.parse(JSON.stringify(actual));
  const victimCase = Object.keys(mutated.cases).find((n) => Object.keys(mutated.cases[n].style).length > 0);
  const victimKey = victimCase && Object.keys(mutated.cases[victimCase].style)[0];
  if (victimKey) mutated.cases[victimCase].style[victimKey] = 'mutated';
  check('negative control: 改动快照里一个真实值会被同一条比较判出',
    victimKey !== undefined && JSON.stringify(mutated) !== JSON.stringify(actual));
}

// ── #590 后续：全透明是“有壁纸时才生效”的偏好，不能在没有壁纸时摘掉两侧栏的跟随标记 ──
console.log('\n全透明有效态与侧栏跟随门控（执行型）');
{
  const sel = {
    ...BASE, sidebarFullClear: true, sidebarGlass: true, sidebarFollowGlobal: true,
    leftSidebarGlass: true, glassMode: {},
  };
  const box = makeSandbox(effectsBody);
  box.call(sel);
  check('全透明偏好开启但无壁纸：左侧栏仍保持跟随态',
    box.attrs.get('data-we-left-sidebar-follow') === 'on',
    'data-we-left-sidebar-follow=' + box.attrs.get('data-we-left-sidebar-follow'));
  check('全透明偏好开启但无壁纸：右侧栏仍保持跟随态',
    box.attrs.get('data-we-sidebar-follow') === 'on',
    'data-we-sidebar-follow=' + box.attrs.get('data-we-sidebar-follow'));
  box.attrs.set('data-we-wallpaper', 'on');
  box.call(sel);
  check('壁纸激活时全透明接管：左右跟随标记都撤除',
    !box.attrs.has('data-we-left-sidebar-follow') && !box.attrs.has('data-we-sidebar-follow'),
    'left=' + box.attrs.get('data-we-left-sidebar-follow') + ' right=' + box.attrs.get('data-we-sidebar-follow'));
  box.attrs.delete('data-we-wallpaper');
  box.call(sel);
  check('壁纸退出后全透明失效：左右跟随标记恢复',
    box.attrs.get('data-we-left-sidebar-follow') === 'on' && box.attrs.get('data-we-sidebar-follow') === 'on');
}

// ═══ P1 面身份六向对账（id / 键 / writer / CSS / 面板 / 门控）══════════════════════
// P4 起身份表住在 `lib/settings-schema.js` 的 `GLASS_SURFACES`：本组不再维护第二份清单，
// 而是拿描述符分别对账六个落点（注册表 / 键 / writer / CSS / 面板 / 门控）。
// 描述符自己漏一个落点，这里当场红 —— 这正是"新增一个面 = 加一条描述符"的验收。
console.log('\nP1 面身份六向对账（id / 键 / writer / CSS / 面板 / 门控）');
{
  const CANON = SCHEMA.GLASS_SURFACES;
  const canonKey = (c, p) => c.params[p].key;
  const canonPairs = (canon) => {
    const out = new Set();
    for (const c of canon) for (const p of Object.keys(c.params)) out.add(c.id + '.' + p);
    return out;
  };
  // ── ① 注册表 params ↔ 描述符：登记表子项的声明必须与描述符逐面逐参数相等 ──
  const regById = new Map(SCHEMA.GLASS_CHILDREN.map((c) => [c.id, c]));
  const paramDrift = [];
  for (const c of CANON) {
    const reg = regById.get(c.id);
    if (!reg) continue;
    if (Object.keys(reg.params).sort().join(',') !== Object.keys(c.params).sort().join(',')) {
      paramDrift.push(c.id + '（参数集不同）');
    }
    for (const p of Object.keys(c.params)) {
      if (reg.params[p] !== c.params[p].max) paramDrift.push(c.id + '.' + p + '（量程不同）');
    }
  }
  check('① 注册表 params ↔ 描述符逐面逐参数相等（登记了就一定在描述符里，反之亦然）',
    paramDrift.length === 0 && CANON.length === 11,
    paramDrift.length ? paramDrift.join(', ') : CANON.length + ' 个面的参数集与量程全部一致');
  // ── ② 键：描述符里每个「面 × 参数」都必须有 KINDS + DEFAULTS，且量程同源 ──
  const keyDrift = (canon, kinds, defaults) => {
    const bad = [];
    for (const c of canon) for (const p of Object.keys(c.params)) {
      const k = canonKey(c, p);
      const max = c.params[p].max;
      if (!(k in kinds)) bad.push(k + '（KINDS 缺）');
      if (!(k in defaults)) bad.push(k + '（DEFAULTS 缺）');
      if (max > 0 && kinds[k] && kinds[k].max !== max) {
        bad.push(k + '（KINDS.max=' + kinds[k].max + ' ≠ ' + max + '）');
      }
    }
    return bad;
  };
  const keyBad = keyDrift(CANON, SCHEMA.KINDS, SCHEMA.DEFAULTS);
  check('② 每个「面 × 参数」的设置键在 KINDS / DEFAULTS 都在，且量程与身份表同源',
    keyBad.length === 0, keyBad.length ? keyBad.join(', ') : '键与量程全部对上');
  // ── ③ writer：glassValue 调用点的「面 × 参数」集合必须与身份表**双向相等** ──
  const wired = wiredOverrides(GLASS_SRC);
  const writerDrift = (canon, wiredMap) => {
    const want = canonPairs(canon);
    const got = new Set();
    for (const [id, ps] of wiredMap) for (const p of ps) got.add(id + '.' + p);
    const out = [];
    for (const w of want) if (!got.has(w)) out.push(w + '（声明了、没接线）');
    for (const g of got) if (!want.has(g)) out.push(g + '（接线了、没声明）');
    return out.sort();
  };
  const writerBad = writerDrift(CANON, wired);
  check('③ glassValue 的「面 × 参数」与身份表双向相等（写了一个没人登记的面 = 死配置）',
    writerBad.length === 0,
    writerBad.length ? writerBad.join(', ') : canonPairs(CANON).size + ' 对全部对上');
  // ── ④ CSS：每个面的变量前缀都必须真的被样式表 var() 消费 ──
  const cssBad = CANON.filter((c) => c.prefix && !STYLES_TEXT.includes('var(' + c.prefix)).map((c) => c.id + '（' + c.prefix + '）');
  check('④ 身份表里每个面的变量前缀都在玻璃 CSS 里被 var() 消费（防"写了没人读"）',
    cssBad.length === 0, cssBad.length ? cssBad.join(', ') : CANON.length + ' 个前缀全部有消费者');
  // ── ⑤ 面板：每个面都必须在渲染器里出现；注册表子项必须有 CHILD_CN 文案 ──
  const panelBad = CANON.filter((c) => !new RegExp('\\b' + c.id + '\\b').test(GLASS_PANEL_SRC)).map((c) => c.id);
  const cnBad = SCHEMA.GLASS_CHILDREN
    .filter((c) => !c.panelOff)
    .filter((c) => !new RegExp('\\n\\s{2,6}' + c.id + '\\s*:\\s*\\{').test(GLASS_PANEL_SRC))
    .map((c) => c.id);
  check('⑤ 每个面都在面板渲染器里出现，且每个面板可见子项都有 CHILD_CN 文案（防"登记了却没有入口/文案"）',
    panelBad.length === 0 && cnBad.length === 0,
    panelBad.length || cnBad.length
      ? '缺入口：' + (panelBad.join(', ') || '无') + '；缺文案：' + (cnBad.join(', ') || '无')
      : CANON.length + ' 个面有入口 · '
        + SCHEMA.GLASS_CHILDREN.filter((c) => !c.panelOff).length + ' 个面板可见子项有文案');
  // ── ⑥ 门控：身份表声明的 gate 必须在 writer 里被写出、在 CSS 里被选择器引用 ──
  const writerSrc = uncommented(GLASS_SRC + '\n' + GLASS_LAYER_SRC);
  const cssSrc = uncommented(STYLES_TEXT);
  const gateBad = [];
  for (const c of CANON) {
    if (!c.gate) continue;
    if (!writerSrc.includes('"' + c.gate + '"')) gateBad.push(c.id + '（writer 没写 ' + c.gate + '）');
    if (!cssSrc.includes('[' + c.gate)) gateBad.push(c.id + '（CSS 没引用 ' + c.gate + '）');
  }
  check('⑥ 每个面的门控属性都在 writer 里写出、在 CSS 里被引用（门与规则不脱节）',
    gateBad.length === 0, gateBad.length ? gateBad.join(', ') : CANON.length + ' 个门控成对');
  // ── ⑦ id 命名空间闭环：glassMode 默认表 = 注册表可见子项 + 既有两个面 ──
  const modeIds = Object.keys(SCHEMA.GLASS_MODE_DEFAULTS).sort();
  const expectedMode = SCHEMA.GLASS_CHILDREN.filter((c) => !c.panelOff).map((c) => c.id)
    .concat(['sidebar', 'sidebarContent', 'capsule']).sort();
  // 已知欠账：这两个面有 glassMode 读写，但默认表里没有（靠各自的总开关出现）。P4 收。
  const KNOWN_GAP = ['leftSidebar', 'titlebar'];
  const gap = CANON.map((c) => c.id).filter((id) => !modeIds.includes(id)).sort();
  check('⑦ glassMode 默认表 = 注册表可见子项 + 既有两个面；默认表外的面恰为已知欠账',
    JSON.stringify(modeIds) === JSON.stringify(expectedMode) && JSON.stringify(gap) === JSON.stringify(KNOWN_GAP),
    '默认表 ' + modeIds.length + ' 项；表外面 ' + (gap.join(', ') || '无'));
  // ── ⑧ 映射不悬空：描述符里的 policyId / opticsId 必须真在 KINDS 名单里 ──
  // 名单顺序是既有契约（verify-glass-optics 逐项钉死）⇒ 这里只核对成员，不要求派生顺序。
  const policyIds = new Set(SCHEMA.KINDS.glassSurfacePolicy.ids);
  const opticsIds = new Set(SCHEMA.KINDS.glassOpticsSurfaces.ids);
  const idMapBad = [];
  for (const c of CANON) {
    if (c.policyId && !policyIds.has(c.policyId)) idMapBad.push(c.id + '.policyId=' + c.policyId);
    if (c.opticsId && !opticsIds.has(c.opticsId)) idMapBad.push(c.id + '.opticsId=' + c.opticsId);
  }
  check('⑧ 描述符的 policyId / opticsId 都在 KINDS 名单里（映射不悬空）',
    idMapBad.length === 0, idMapBad.length ? idMapBad.join(', ') : '策略 / 折射映射全部命中');
  // ── 负对照：同一批谓词喂变异输入必须判出（防"六个落点都空也全绿"）──
  const mutKinds = Object.assign({}, SCHEMA.KINDS);
  delete mutKinds[canonKey(CANON[0], 'blur')];
  const ghost = new Map([['ghostSurface', new Set(['blur'])]]);
  check('negative control: 缺一个设置键 / 多一个未登记的面 / 缺一个 CSS 前缀 都会被同一条谓词判出',
    keyDrift(CANON, mutKinds, SCHEMA.DEFAULTS).length > 0
      && writerDrift(CANON, ghost).length > 0
      && CANON.concat([{ id: 'ghost', params: { blur: 60 }, prefix: '--we-ghost-' }])
        .filter((c) => !STYLES_TEXT.includes('var(' + c.prefix)).map((c) => c.id).includes('ghost'));
}

// ═══ P2 面级三态：一次写盘 + 一次 emit（「其他区域玻璃」的原子动作）══════════════════
// 背景：卡片原先为每张卡各拼一遍 mode/参数/策略，点一次「关闭」写 2–3 个键、发 2–3 次
// emit（每次全量 applyEffects + 整棵面板重渲染）。P2 把"从 A 态到 B 态改哪些键"收进
// 主包的具名处理器；本组直接执行那个处理器（真源码 + 桩 setSetting/emit）判三件事：
//   ① 语义：off/follow/custom 各改哪些键（逐字对照旧面板）
//   ② 原子：一次调用只有一趟 emit（写盘次数 = 补丁键数，不是 emit 次数）
//   ③ 封闭：不在表里的面名是空操作（防面板拼错 id 却没反应）
console.log('\nP2 面级三态：一次写盘 + 一次 emit');
{
  const HANDLERS = readFileSync(join(ROOT, 'src', 'client', 'handlers', 'settings-toggle-handlers.js'), 'utf8');
  const mk = (sel) => {
    const writes = [];
    let emits = 0;
    // `panelGlassPair` 按 schema 的口径从 selection 派生（light/dark 可不同）—— 固定返回同色
    // 会把"跟随按主题分取 / 自定义单值"这条差异测没（chat 底色种子的 P0 判据因此漏过）。
    const pairOf = (s) => {
      const raw = s && s.glassColor;
      if (typeof raw === 'string') return { light: raw, dark: raw };
      if (!raw || typeof raw !== 'object') return { light: '', dark: '' };
      const light = typeof raw.light === 'string' ? raw.light : '';
      const dark = typeof raw.dark === 'string' ? raw.dark : '';
      return { light: light || dark, dark: dark || light };
    };
    const mod = new Function('selection', 'setSetting', 'emit', 'childGlassKey', 'GLASS_SURFACES', 'panelGlassPair', 'commitLiveSetting',
      HANDLERS + '\nreturn { onGlassZoneMode, onGlassZonesFollowAll, onGlassChildParam };')(
      sel,
      (k, v) => { writes.push([k, v]); },
      () => { emits++; },
      SCHEMA.childGlassKey,
      SCHEMA.GLASS_SURFACES,
      (s) => pairOf(s || sel),
      (k, v, live) => { writes.push([k, v]); if (live !== true) emits++; });
    return { mod, writes, get emits() { return emits; }, sel };
  };
  const writeOf = (writes, key) => (writes.find(([k]) => k === key) || [])[1];
  // ① 无真门控的面：off = glassMode 第三态，参数**不动**（v10 起）
  {
    const box = mk({ glassMode: {}, hoverCardTransparency: 39, hoverCardBlur: 16, glassAlpha: 60, blur: 0 });
    box.mod.onGlassZoneMode('hoverCard', 'off');
    check('① 无门控面 · 关闭：一次 emit，只写 glassMode=off，参数原样保留',
      box.emits === 1 && box.writes.length === 1
        && writeOf(box.writes, 'glassMode').hoverCard === 'off'
        && box.sel.hoverCardTransparency === 39 && box.sel.hoverCardBlur === 16,
      box.emits + ' 次 emit / ' + box.writes.length + ' 次写');
  }
  // ② 从旧档的归零态切回自定义：按跟随的有效值 seed（悬停卡跟随 α=.61 ⇒ 39%；blur=全局）
  {
    const box = mk({ glassMode: { hoverCard: 'off' }, hoverCardTransparency: 0, hoverCardBlur: 0, glassAlpha: 20, blur: 16 });
    box.mod.onGlassZoneMode('hoverCard', 'custom');
    check('② 归零态 → 自定义：一次 emit，参数按跟随有效值 seed（39% / 16px）',
      box.emits === 1
        && writeOf(box.writes, 'hoverCardTransparency') === 39
        && writeOf(box.writes, 'hoverCardBlur') === 16,
      'a=' + writeOf(box.writes, 'hoverCardTransparency') + ' b=' + writeOf(box.writes, 'hoverCardBlur'));
  }
  // ③ 真原生面（策略）：off = policy native，参数不动（可逆）
  {
    const box = mk({ glassMode: { settingsWindow: 'custom' }, glassSurfacePolicy: {}, settingsWindowTransparency: 60, settingsWindowBlur: 60 });
    box.mod.onGlassZoneMode('settingsWindow', 'off');
    check('③ 策略面 · 关闭：一次 emit，只改 policy 与 mode，不动参数',
      box.emits === 1 && box.writes.length === 2
        && writeOf(box.writes, 'glassSurfacePolicy')['settings-window'] === 'native'
        && writeOf(box.writes, 'glassMode').settingsWindow === undefined
        && !box.writes.some(([k]) => k === 'settingsWindowTransparency'),
      box.emits + ' 次 emit / ' + box.writes.length + ' 次写');
  }
  // ④ 对话框：off = thinkingNative（「正文原生」是它的关法）
  {
    const box = mk({ glassMode: { conversation: 'custom' }, thinkingNative: false });
    box.mod.onGlassZoneMode('conversation', 'off');
    check('④ 对话框 · 关闭：一次 emit，thinkingNative=true 且独立模式收回',
      box.emits === 1 && box.writes.length === 2
        && writeOf(box.writes, 'thinkingNative') === true
        && writeOf(box.writes, 'glassMode').conversation === undefined);
  }
  // ⑤ 全部跟随：一批面收回跟随态，仍然只发一次 emit（含胶囊 —— 它以前被漏掉）
  {
    const box = mk({
      glassMode: { settingsWindow: 'custom', conversation: 'custom', hoverCard: 'custom', capsule: 'custom' },
      glassSurfacePolicy: { 'settings-window': 'native', content: 'native' },
      thinkingNative: true,
    });
    box.mod.onGlassZonesFollowAll(['settingsWindow', 'sidebarContent', 'conversation', 'hoverCard', 'capsule']);
    const mode = writeOf(box.writes, 'glassMode');
    const policy = writeOf(box.writes, 'glassSurfacePolicy');
    check('⑤ 全部跟随：一次 emit，策略回 auto、原生挡回 false、独立模式全收回（含胶囊）',
      box.emits === 1
        && policy['settings-window'] === 'auto' && policy.content === 'auto'
        && writeOf(box.writes, 'thinkingNative') === false
        && Object.keys(mode).length === 0,
      'emit=' + box.emits + ' mode=' + JSON.stringify(mode));
  }
  // ⑥ 封闭：拼错的面名是空操作（不写、不发）
  {
    const box = mk({ glassMode: {} });
    box.mod.onGlassZoneMode('ghostSurface', 'off');
    check('⑥ 不在表里的面名是空操作（写错 id 不会静默改别的设置）',
      box.emits === 0 && box.writes.length === 0);
  }
  // ⑦ seed 等价性：首次「自定义」写进去的值，必须让 writer 输出与「跟随」逐字节相同
  //（否则用户点自定义就会看到画面跳一下 —— 这正是这次审计的 P0 问题）。
  // ⚠️ 基准必须用**深浅不同的玻璃色** + 空的 conversationColor：跟随态按主题分取
  // （light/dark 两支），自定义色是单值 —— 旧实现把 light 侧写进种子，深色档就会跳色；
  // 用标量同色（BASE 原样）这条判据在结构上测不出来。
  {
    const faces = ['settingsWindow', 'conversation', 'thinkingTrigger', 'floaters', 'filePreview', 'hoverCard', 'sidebarContent', 'capsule'];
    const ASYM = Object.assign({}, BASE, {
      glassColor: { light: '#ffffff', dark: '#0d1524' },
      conversationColor: '',
    });
    const diffs = [];
    const follow = glassSnapOf(runOn(effectsBody, {}, ASYM));
    for (const id of faces) {
      const box = mk(JSON.parse(JSON.stringify(ASYM)));
      box.mod.onGlassZoneMode(id, 'custom');
      const patch = {};
      for (const [k, v] of box.writes) patch[k] = v;
      const custom = glassSnapOf(runOn(effectsBody, patch, ASYM));
      if (JSON.stringify(follow) !== JSON.stringify(custom)) diffs.push(id);
    }
    check('⑦ 首次自定义 = 跟随（seed 等价性，含胶囊；含深浅分档的玻璃色）',
      diffs.length === 0, diffs.length ? '跳变：' + diffs.join(', ') : faces.length + ' 个面 seed 后与跟随逐字节相同');
  }
  // ⑧ 侧栏「详细玻璃调节」的胶囊行：旧"值即状态"时代留下的两行没有独立配置开关，
  // 参数只在 custom 档被 writer 读取 ⇒ 调参必须先把该面推进 custom，否则是死旋钮。
  {
    const box = mk({ glassMode: {}, capsuleBlur: 8, capsuleColor: '#ffffff', glassAlpha: 60, blur: 0 });
    box.mod.onGlassChildParam('capsule', 'blur', 12, false);
    const mode = writeOf(box.writes, 'glassMode');
    check('⑧ 侧栏胶囊调参自动进入 custom（否则参数被 inherit 档忽略、控件无效）',
      box.emits === 1 && writeOf(box.writes, 'capsuleBlur') === 12
        && mode && mode.capsule === 'custom',
      'emit=' + box.emits + ' writes=' + JSON.stringify(box.writes));
    // 已经是 custom 时不再重复写 glassMode（一次交互只落两个键：值 + 必要时模式）。
    const box2 = mk({ glassMode: { capsule: 'custom' }, capsuleBlur: 8, capsuleColor: '#ffffff' });
    box2.mod.onGlassChildParam('capsule', 'blur', 20, false);
    check('⑧b 已是 custom 时调参不重复写模式（只写值 + 一次 emit）',
      box2.emits === 1 && box2.writes.length === 1 && writeOf(box2.writes, 'capsuleBlur') === 20,
      'emit=' + box2.emits + ' writes=' + JSON.stringify(box2.writes));
  }
}

// ═══ P3 off 显式化：第三态 / 与旧"值归零"逐字节等价 / 迁移口径 ═════════════════════
// v9 及更早，无门控面的「关」= `glassMode[id]='custom'` + 该面参数全为 0。这条表达
// ① 不可区分（和用户把滑杆拖到底一样）② 不可逆（切回自定义会写死 40/12）。
// v10 起它是 glassMode 的第三态；本组钉两件事：观感不变（等价性）与迁移只认旧形态。
console.log('\nP3 off 显式化：第三态 / 等价性 / 迁移');
{
  const OFF_FACES = [
    ['hoverCard', 'hoverCardTransparency', 'hoverCardBlur'],
    ['filePreview', 'filePreviewTransparency', 'filePreviewBlur'],
    ['thinkingTrigger', 'thinkingTriggerTransparency', 'thinkingTriggerBlur'],
    ['floaters', 'floatersTransparency', 'floatersBlur'],
  ];
  // ① 等价性：off（参数任意）与 v9 的 custom + 参数全 0，对 body.style 必须逐字节相同
  const diffs = [];
  for (const [id, aKey, bKey] of OFF_FACES) {
    const off = glassSnapOf(run(effectsBody, { glassMode: { [id]: 'off' }, [aKey]: 77, [bKey]: 55 }));
    const zero = glassSnapOf(run(effectsBody, { glassMode: { [id]: 'custom' }, [aKey]: 0, [bKey]: 0 }));
    // 只比 style：off 现在还会挂 data-we-off-* 真原生门控（v10），属性差异是预期的。
    if (JSON.stringify(off.style) !== JSON.stringify(zero.style)) diffs.push(id);
  }
  check('① off 与 v9 的「custom + 参数归零」对 body.style 逐字节等价（第三态不改观感）',
    diffs.length === 0, diffs.length ? '不等价：' + diffs.join(', ') : OFF_FACES.length + ' 个面全部等价');
  // ② off 真的忽略参数：同一面 0/0 与 100/60 必须写出同一份值（参数留着只为切回自定义）
  {
    const lo = glassSnapOf(run(effectsBody, { glassMode: { hoverCard: 'off' }, hoverCardTransparency: 0, hoverCardBlur: 0 }));
    const hi = glassSnapOf(run(effectsBody, { glassMode: { hoverCard: 'off' }, hoverCardTransparency: 100, hoverCardBlur: 60 }));
    check('② off 档忽略参数（0/0 与 100/60 同值）—— 参数原样保留，切回自定义即恢复',
      JSON.stringify(lo) === JSON.stringify(hi));
  }
  // ③ 迁移：只把「旧面板写出来的形态」翻成 off；非全零 / 策略面 / 已是 off 的都不动
  const mig = (raw) => SCHEMA.sanitizeFromSchema(Object.assign({ settingsVersion: 9 }, raw), 'client');
  const mOff = mig({ glassMode: { hoverCard: 'custom' }, hoverCardTransparency: 0, hoverCardBlur: 0 });
  const mKeep = mig({ glassMode: { hoverCard: 'custom' }, hoverCardTransparency: 0, hoverCardBlur: 16 });
  const mWin = mig({ glassMode: { settingsWindow: 'custom' }, settingsWindowTransparency: 0, settingsWindowBlur: 0 });
  const mNew = mig({ glassMode: { hoverCard: 'off' } });
  check('③ 迁移：旧档 custom+全零 ⇒ off；非全零 / 策略面（设置窗） / 已是 off 的都不动',
    mOff.glassMode.hoverCard === 'off'
      && mKeep.glassMode.hoverCard === 'custom'
      && mWin.glassMode.settingsWindow === 'custom'
      && mNew.glassMode.hoverCard === 'off',
    'off=' + mOff.glassMode.hoverCard + ' keep=' + mKeep.glassMode.hoverCard
      + ' window=' + mWin.glassMode.settingsWindow + ' new=' + mNew.glassMode.hoverCard);
  // ③b 胶囊迁移（v9→v10）：旧档的"值即状态"翻成显式三态
  const cm = (raw) => SCHEMA.sanitizeFromSchema(Object.assign({ settingsVersion: 9, glassMode: {} }, raw), 'client');
  const cOff = cm({ capsuleBlur: 0, capsuleColor: '#ffffff' });
  const cCus = cm({ capsuleBlur: 12, capsuleColor: '#ffffff' });
  const cFol = cm({ capsuleBlur: 8, capsuleColor: '#ffffff' });
  check('③b 胶囊迁移：blur=0 ⇒ off；12 ⇒ custom；8+白 ⇒ inherit',
    cOff.glassMode.capsule === 'off' && cCus.glassMode.capsule === 'custom' && cFol.glassMode.capsule === 'inherit',
    'off=' + cOff.glassMode.capsule + ' custom=' + cCus.glassMode.capsule + ' inherit=' + cFol.glassMode.capsule);
  // ④ 负对照：把迁移条件写成"任一参数为 0"会误迁非全零档（与真迁移不同 ⇒ ③ 不是恒真）
  const buggyAllZero = (ps) => ps.some((n) => Number(n) === 0);
  check('negative control: 「任一为 0」的实现会把 blur=16 的档误迁，与真迁移结果不同',
    buggyAllZero([0, 16]) === true && mKeep.glassMode.hoverCard === 'custom');
}

// ═══ 区域真原生门控（v10）：off 档必须让该面的整组规则不匹配 ══════════════════════
// 三个值关面（浮层 / 轮次触发回执 / 胶囊）在 off 档挂 `data-we-off-*`；对应规则必须带
// `:not([data-we-off-*])`，否则"关闭"只是把 alpha 调到最小，仍然是半透明玻璃。
console.log('\n区域真原生门控（floaters / thinking-trigger / capsule）');
{
  const rules = rulesOf(STYLES_TEXT);
  const CASES = [
    { zone: 'floaters', anchor: /\.we-(update-notice|repo-panel)|\[data-install-registry\]|\.we-perf-float(?![)])/, main: /data-we-glass-floaters/ },
    { zone: 'thinking-trigger', anchor: /\[data-turn-trigger\]|turn-trigger/, main: /data-we-thinking-glass/ },
    { zone: 'capsule', anchor: /_newSession|_older|\[data-vlln-load-older\]|button\[class\*="_toBottom"\]|data-conversation-scroll.*scrollbar-thumb/, main: /data-we-thinking-glass/ },
  ];
  const missing = (list, c) => list
    .filter((r) => c.anchor.test(r.header) && c.main.test(r.header) && !r.header.includes(':not([data-we-off-' + c.zone + '])'))
    .map((r) => r.header.replace(/\s+/g, ' ').slice(0, 90));
  const bad = CASES.flatMap((c) => missing(rules, c).map((h) => c.zone + ': ' + h));
  check('每个值关面的规则都带 :not([data-we-off-*])：off ⇒ 整组不匹配（真原生）',
    bad.length === 0, bad.length ? bad.join(' | ') : CASES.length + ' 个面全部有排他门');
  const gatedCount = rules.filter((r) => /:not\(\[data-we-off-(floaters|thinking-trigger|capsule)\]\)/.test(r.header)).length;
  check('门控覆盖面地板：至少 12 条规则被排他门覆盖（防判据空转）', gatedCount >= 12, gatedCount + ' 条');
  // 行内代码只借胶囊的底色令牌，没有元素级规则 ⇒ 这条 body 令牌必须单独带排他门，
  // 否则「胶囊关闭」后行内代码仍然带淡色（不是真原生）。
  const inlineToken = rules.find((r) => r.body.includes('--dsw-alias-markdown-inline-code: var(--we-capsule-glass-fill)'));
  check('胶囊 off 时行内代码令牌也回退（body 令牌带 :not([data-we-off-capsule])）',
    Boolean(inlineToken) && inlineToken.header.includes(':not([data-we-off-capsule])'));
  // 负对照：从一条真实规则里摘掉排他门 ⇒ 同一个谓词必须判出
  const victim = rules.filter((r) => /:not\(\[data-we-off-floaters\]\)/.test(r.header) && /\.we-(update-notice|repo-panel)/.test(r.header))[0];
  const mutant = victim ? [{ header: victim.header.replace(':not([data-we-off-floaters])', ''), body: victim.body }] : [];
  check('negative control: 摘掉真实规则上的排他门会被同一条判据判出',
    Boolean(victim) && missing(mutant, CASES[0]).length === 1);
}

console.log('');
if (failed) {
  console.log('GLASS SURFACE CHECKS FAILED — ' + failed + ' failed');
  process.exit(1);
}
console.log('ALL GLASS SURFACE CHECKS PASSED');
process.exit(0);
