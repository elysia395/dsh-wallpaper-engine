/**
 * settings-schema.js — **设置的唯一真源**（客户端与宿主两侧共用）。
 *
 * 为什么要有这个文件：同一份设置表若在各处各写一遍 —— 客户端 `DEFAULTS`、
 * 客户端 `sanitizeSettings`、客户端 `serializeSelection`、宿主 `sanitizeSettings`
 * （外加宿主侧 8 张手抄枚举表）—— 白名单漏一个键就会让客户端的设置被**静默丢弃**
 * （症状是"改了没生效、重启回默认"）。现在键集只在这里定义一次：
 * 客户端与宿主都从 `KINDS` 派生各自的 sanitize，守卫再断言两侧集合一致。
 *
 * 三份数据的分工（都在本文件里）：
 *   · `DEFAULTS` —— 所有 `KINDS` 键的缺键 / 非法回退、可重置键集的基线（含只做默认值、
 *                   不持久化的 `DEFAULTS_ONLY`）；也是 `PRESET_EXCLUDED_KEYS` 的新装值。
 *                   进入预设 settings 段的键（`PROFILE_PRESET_KEYS`）的新装结果才由作者预设提供。
 *   · `KINDS`    —— 每个键怎么校验（范围 / 枚举 / 颜色 / 容器…）；布尔统一为 `bool`，
 *                   非布尔 / 缺键由 `DEFAULTS` 的 `def` 回退，不再暗存默认方向。
 *   · 枚举表     —— 各白名单的取值（客户端与宿主共用这一份）。
 *
 * 两侧差异只有两处，且都在这里显式声明：
 *   · `CLIENT_ONLY`  —— 只存 localStorage，宿主**不收**（设备本地的抽帧/自定义画面记忆）。
 *   · 非对象输入      —— 宿主返回 `null`（调用方判空），客户端返回 DEFAULTS 基线对象。
 *
 * 客户端怎么拿到本文件：**构建期内联**（`scripts/build-client.mjs` 把本文件剥掉
 * `export` 后注入客户端 bundle 的工厂作用域，缺标记即构建失败）。所以本文件必须
 * **浏览器安全**：不得出现 import / require / Node API / 顶层副作用。
 */

// ── 枚举白名单（唯一真源）───────────────────────────────────────────────────
// 内容分级「勾选集合」的合法档（像 WE 本身那样多档勾选，自由组合）。
// 自设置 v7 起 `contentRatingFilter` 是**数组**；旧的合成档 `'all'` 已退役 —— 「全放行」就是
// 勾满四档，而「只勾成人」这种以前被累积语义堵死的组合现在合法。
const RATING_TIER_VALUES = ['everyone', 'pg13', 'mature', 'unrated'];
// 类型筛选「勾选集合」的合法档（自设置 v8 起；与内容分级同款
// 下拉多选，自由组合）。旧的合成档 `'all'` 已退役 —— 「不限类型」就是勾满四档。
const TYPE_TIER_VALUES = ['video', 'web', 'image', 'scene'];
/** 壁纸方向筛选：单档枚举（'all' = 全部；正方形 / 无法确定方向的条目只在 'all' 里出现）。 */
const ORIENTATION_FILTER_VALUES = ['all', 'landscape', 'portrait'];

// 旧档「单档枚举」→ 等价勾选集合。**迁移与读取共用**这一张表：
// `sanitizePresetValues` 会盖当前版本号绕过 migrateSettings ⇒ 用户层旧预设、手改 config、
// 以及跨版本同步过来的 blob 里仍可能是单档字符串，readOne 必须自己认（先例：readGlassColors
// 认标量 glassColor，见 migrateSettings 的注释）。
const LEGACY_RATING_SETS = {
  all: RATING_TIER_VALUES.slice(),
  everyone: ['everyone'],
  pg13: ['everyone', 'pg13'],
  mature: ['everyone', 'pg13', 'mature'],
  unrated: ['unrated'],
};
const LEGACY_TYPE_FILTERS = Object.assign({ all: TYPE_TIER_VALUES.slice() },
  Object.fromEntries(TYPE_TIER_VALUES.map((t) => [t, [t]])));
const OBJECT_FIT_VALUES = ['cover', 'contain', 'center', 'fill'];
const PICKER_LAYOUT_VALUES = ['classic', 'fixed'];
// 指针追光（光圈）的形状。wide = 横向椭圆；circle = 正圆；tall = 竖向。
const GLARE_SHAPE_VALUES = ['wide', 'circle', 'tall'];
// 侧边栏四角圆角（外观 → 侧边栏圆角）：统一档的取值。'native' = 不写统一值（跟随宿主）。
const SIDEBAR_CORNER_RADIUS_VALUES = ['native', '6', '12', '20'];
// 吉祥物立绘（chat rope mascot）：两只内置（用户自绘）+ 八只「模型娘」（用户提供）。
// ⚠️ 「小女仆」（`maid`）**不在出厂形态里**（上游口径）：那只图搬进「作者自用」
//    出厂预设当**内嵌的自定义立绘**（彩蛋）——"默认不可见，塞在作者自用里"。于是本机存着的
//    `ropeForm: "maid"` 成了值域外的旧值 ⇒ 宿主 sanitize 把它折成默认那只（`deepseek`）。
// ⚠️ 这里是**单点真源**：src/client.js 只 *用* 这个表（`ROPE_FORM_VALUES.includes(...)`），
//    不重复声明一份；构建时整份 schema 被内联进客户端 bundle。
// ⚠️ 改这里**必须重启 DSH**：本文件由宿主在启动时加载一次，客户端刷新拿不到新的校验表
//    （症状：面板里选了新形态、重启前会被宿主 sanitize 回默认那只）。
// 枚举**只增不改**（唯一一次例外是上面那次除名）：已存过 `whale` / `phoebe` / … 的用户不受影响。
// 顺序即转盘顺序（`renderMascotFormCards` 直接迭代这张表，「自定义」排在代码里最后）。
const ROPE_FORM_VALUES = ['whale', 'phoebe', 'claude', 'deepseek', 'gemini', 'gpt', 'glm', 'grok', 'kimi', 'qwen'];

/**
 * 主题偏好的值域（宿主 `theme` 服务认的档位；**不含** auto / system）。
 * 预设的 `assets.theme.preference` 用它做白名单 —— 见 `sanitizePresetAssets` 的主题段。
 */
const PREFERENCE_VALUES = ['dark', 'light'];
const ROPE_SCALE_MIN = 0.5, ROPE_SCALE_MAX = 2.5;
const FONT_FAMILY_VALUES = ['inherit', 'Microsoft YaHei', 'KaiTi', 'SimSun', 'SimHei', 'STXingkai', 'monospace'];
/**
 * **系统字体族键**：`sys:<本机字体族名>`，与上面的内置族键同住一个值域。
 *
 * 为什么是"键"而不是直接把 CSS 栈存进去：栈（引号 + fallback 链）由客户端的
 * `fontFamilyStack` 解析（本文件不猜字体栈长什么样）；而本机字体清单是**宿主枚举**出来的
 * （`packages/fonts/lib/routes/system-fonts.js`），所以这里**没有静态白名单** —— 名字自然不能查表。
 * 校验因此只回答一个问题：**这个值能不能安全进 CSS**。
 *   · 名字在 CSS 里由解析侧**加引号**使用（`"<名字>"`）⇒ 禁用能破坏字符串/规则的字符
 *     （`;{}<>` / 引号 / 反斜杠 / 控制符）与首尾空白，并限长；逗号、空格、连字符都合法。
 *   · 两端（宿主 / 客户端）共用本文件的消毒路径 ⇒ "存进去的"与"读出来的"不会分叉。
 */
const SYSTEM_FONT_KEY_PREFIX = 'sys:';
const SYSTEM_FONT_NAME_MAX = 64;
const SYSTEM_FONT_NAME_RE = new RegExp('^[^;{}<>"\'\\\\\\u0000-\\u001f\\u007f]{1,' + SYSTEM_FONT_NAME_MAX + '}$');
/** 非 `sys:` 的族值 = **历史** CSS 栈（F3 之前组件字体存的就是它）；同样消毒 + 限长。 */
const FAMILY_STACK_MAX = 80;
const FAMILY_UNSAFE_RE = /[;{}<>"'\\\u0000-\u001f\u007f]/g;

/** 族名 → `sys:` 键（不是合法名字时给空串，调用方据此丢弃）；已是键则原样返回。 */
function systemFontKeyOf(name) {
  const s = typeof name === 'string' ? name.trim() : '';
  if (!s) return '';
  if (isSystemFontKey(s)) return s;
  return SYSTEM_FONT_NAME_RE.test(s) ? SYSTEM_FONT_KEY_PREFIX + s : '';
}
function isSystemFontKey(v) {
  return typeof v === 'string'
    && v.startsWith(SYSTEM_FONT_KEY_PREFIX)
    && SYSTEM_FONT_NAME_RE.test(v.slice(SYSTEM_FONT_KEY_PREFIX.length));
}
/** `sys:` 键 → 族名（不是系统字键时给空串）。 */
function systemFontNameOf(key) {
  return isSystemFontKey(key) ? key.slice(SYSTEM_FONT_KEY_PREFIX.length) : '';
}
/**
 * 一个族键（内置 / `sys:`）的消毒。**带前缀但名字不合法一律作废**（空串），
 * 不"修好它" —— 把 `sys:a;b` 修成 `sys:ab` 会变成另一个字体，那是无声改值。
 */
function sanitizeFamilyKey(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!s) return '';
  if (s.startsWith(SYSTEM_FONT_KEY_PREFIX)) return isSystemFontKey(s) ? s : '';
  return FONT_FAMILY_VALUES.includes(s) ? s : '';
}
/**
 * 组件字体的族值（值域更宽：**历史 CSS 栈**也在其中，见上）。
 * 同样地：带 `sys:` 前缀却不合法 ⇒ 作废，不修剪成另一个键。
 */
function sanitizeFamilyValue(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!s) return '';
  if (s.startsWith(SYSTEM_FONT_KEY_PREFIX)) return isSystemFontKey(s) ? s : '';
  return s.replace(FAMILY_UNSAFE_RE, '').trim().slice(0, FAMILY_STACK_MAX);
}
/**
 * 「额外补雾化的选择器」——**用户自填的 CSS 选择器清单**。
 *
 * 存在的理由（上游）：本插件的注入样式表只认得**宿主**与自己接管的六个面，
 * 而第三方插件自己的面板读的是本插件改写过的共享令牌（`--dsw-alias-bg-layer-*` 等）、
 * **自身没有任何 `backdrop-filter`** ⇒ 全局「雾化」滑杆对它们本来无效，它们只剩
 * 「可读性下限」一条路（而那条路能被「玻璃保真度」调到 0）。本键给用户一条点名通道：
 * 把那些面板的选择器写进来，插件给它们**补上毛玻璃载体**。
 *
 * 校验只回答一个问题，与字体族那条**同一口径**（本仓唯一另一处"用户文本进 CSS"）：
 * **这段文本能不能安全地拼进一条 CSS 规则里**。所以：
 *   · **正向白名单**：只放行选择器合法且无害的字符（字母数字 / 空白 / `. # _ - : * > ( )
 *     [ ] = + ~ |`）。逗号是**分隔符**、不在单条内放行。
 *   · **引号只在属性选择器里、成对才收**：`[data-panel="fullscreen"]` 这类锚点
 *     很常见，而引号真正的危险来自"没闭合"—— 一个落单的 `"` 会让后面整条规则（连同
 *     别的选择器）一起非法、整组静默失效。所以逐字符扫：引号只能开在 `[ ]` 内部、必须
 *     同字符闭合、内部不许出现反斜杠（反斜杠能改写引号语义）。不满足 ⇒ 整条作废，绝不
 *     替用户补引号或删引号（那会从"这个面板"悄悄变成"另一个面板"）。
 *   · 一条选择器含白名单外字符、或方括号 / 引号没配对 ⇒ **整条作废**，不做"把危险字符
 *     替换掉"那种修剪 —— 修剪会让 `.a;}` 悄悄变成 `.a` 而**指向另一个元素**（与
 *     `sanitizeFamilyKey` 的"不修好它"是同一条纪律）。
 *   · **限条数 + 限长**：这段文本最终会拼进一条 `::before` 规则，无上限等于让用户
 *     一次改掉整页样式。单条 120 字、最多 8 条 ⇒ **总量上限就是它们的组合极值 974**
 *     （8×120 + 7 个 ", "），由下面两个量纲算出来，不是另写一个魔数。
 *   · **超限整体拒绝，绝不截断**：写死一个上限再 `.slice()` 会把最后一条选择器**切成半截**
 *     （8 条各 120 字时只剩 4 条、第 4 条被切一半）。半截选择器往往仍匹配得上**别的元素**，与上面"整条作废、不修剪成
 *     另一个选择器"的纪律直接冲突 ⇒ 这里只在超限时把**整串作废**。
 */
const EXTRA_GLASS_SELECTOR_MAX = 120;
const EXTRA_GLASS_SELECTOR_COUNT = 8;
const EXTRA_GLASS_SELECTORS_MAX = EXTRA_GLASS_SELECTOR_COUNT * EXTRA_GLASS_SELECTOR_MAX
  + 2 * (EXTRA_GLASS_SELECTOR_COUNT - 1);
const EXTRA_GLASS_SELECTOR_CHAR_RE = /[A-Za-z0-9\s.#_:*>()\[\]=+~|-]/;

/** 一条选择器能不能安全拼进 CSS（口径见上面注释）。 */
function isExtraGlassSelector(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'") {
      if (depth === 0) return false;
      let closed = false;
      for (i++; i < s.length; i++) {
        const c = s[i];
        if (c === '\\') return false;
        if (c === ch) { closed = true; break; }
        const other = ch === '"' ? "'" : '"';
        if (!EXTRA_GLASS_SELECTOR_CHAR_RE.test(c) && c !== other) return false;
      }
      if (!closed) return false;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') { if (depth === 0) return false; depth--; }
    else if (!EXTRA_GLASS_SELECTOR_CHAR_RE.test(ch)) return false;
  }
  return depth === 0;
}

/** 选择器清单的消毒：拆条（逗号 / 换行）→ 逐条白名单校验（不合法整条丢）→ 去重 → 限条数/限长。 */
function sanitizeExtraGlassSelectors(v) {
  if (typeof v !== 'string') return '';
  const parts = [];
  for (const raw of v.split(/[,\n]/)) {
    const s = raw.trim();
    if (!s || s.length > EXTRA_GLASS_SELECTOR_MAX) continue;
    if (!isExtraGlassSelector(s)) continue;
    if (parts.includes(s)) continue;
    parts.push(s);
    if (parts.length >= EXTRA_GLASS_SELECTOR_COUNT) break;
  }
  const joined = parts.join(', ');
  // 逐条已限长、条数已限 ⇒ joined 天然 ≤ EXTRA_GLASS_SELECTORS_MAX，这一句是**防御性**的：
  // 哪天有人放宽单条 / 条数却忘了改总量，也只会丢掉整份清单（用户可以立刻看出"没生效"），
  // 而不会静默产出半截选择器（最难查的那种坏法）。⇒ 判据见 test/verify-extra-glass.mjs §2b。
  return joined.length > EXTRA_GLASS_SELECTORS_MAX ? '' : joined;
}

// 单文件上传上限（字节）的固定档位。DEFAULTS 与作者预设新装均为 512 MiB，保持旧行为；更大的档位只放大
// 上传入口、同时停用整片抽帧转码（避免把一小时素材送去整片重编码）。值写进配置与
// 预设，必须逐字节稳定；不接受任意数值。
const UPLOAD_LIMIT_VALUES = [512 * 1024 * 1024, 1 * 1024 * 1024 * 1024, 4 * 1024 * 1024 * 1024, 16 * 1024 * 1024 * 1024];
/** 把设置值收敛到合法档位；缺失 / 篡改 / 旧值一律回退到基准档 512 MiB。 */
function uploadLimitOf(value) {
  return UPLOAD_LIMIT_VALUES.includes(value) ? value : UPLOAD_LIMIT_VALUES[0];
}
/** 非基准档（更大容量）会停用整片抽帧转码；切回 512 MiB 基准档无需迁移即可恢复用户原 fpsCap。 */
function uploadLimitIsDefault(value) {
  return uploadLimitOf(value) === UPLOAD_LIMIT_VALUES[0];
}
/** 与上传 413 文案、选项标签共用的紧凑档位名（默认不带空格，保持旧文案逐字节不变）。 */
function uploadLimitLabel(value) {
  const bytes = uploadLimitOf(value);
  return bytes < 1024 * 1024 * 1024 ? "512MB" : Math.round(bytes / (1024 * 1024 * 1024)) + "GB";
}
// 帧率上限（抽帧转码）的档位。DEFAULTS 与作者预设新装均取 0（**无限制**）；上限存在的唯一目的是压 GPU 解码
// 占用（Video Decode 随帧率上升，是壁纸里最大的一块）。所以只留真正省得下解码量的档：
//   0  = 无限制（DEFAULTS 基线）；
//   60 = 把 120fps 源砍半（4K120 这类素材）；
//   30 = 把 60/50fps 源砍半（WE 视频壁纸的主流档位）。
// 已退役：48（没有对应素材群体，60→48 只省两成，不值得一次整片重编码）、
// 24（多数壁纸明显发顿，省下的解码量却与 30 相差不大）。存量 48/24 由枚举值域
// **回退到 DEFAULTS 的 0（无限制）** —— 与基线的无限制口径一致，不需要迁移代码。
const FPS_CAP_VALUES = [0, 60, 30];
const SCENE_LIVE_FPS_VALUES = [15, 30, 60];
// 场景实时渲染的画质档。auto = 引擎按软/硬件渲染自适应；native = 原始贴图 + 按设备像素渲染。
const SCENE_RENDER_QUALITY_VALUES = ['auto', 'native'];
// 原始画质档的 DPR 上限（实际 renderDpr = min(设备 DPR, 上限)）。
const SCENE_RENDER_DPR_VALUES = [0.75, 1, 1.5];
// 场景实时渲染的抗锯齿档（与 webwallgl 3.2.0 的 `AntiAliasingMode` 逐字同集）：
// off = 不抗锯齿（引擎默认，升级后行为不变）；fxaa = 帧末后处理，平滑所有边缘（含纹理
// alpha 边）；msaa2 / msaa4 = 多重采样，只平滑几何边缘（与 WE 的 MSAA 语义一致）。
// **单选不叠加** —— 这是引擎的取值域，不是可组合开关。
const SCENE_ANTIALIASING_VALUES = ['off', 'fxaa', 'msaa2', 'msaa4'];
// SceneScript 的每壁纸信任档：与 webwallgl 3.5 的 `ScriptTrustMode` 同集。
// `off` = 不求值脚本（文字停在快照/绑定值）；`isolated` = 受限 Worker 沙箱
// （实验档，兼容性有缺口）；`trusted` = 主线程完整兼容（与 Wallpaper Engine 一致）。
// 落盘的是 `sceneScriptTrust` 映射 `{ [wallpaperId]: 'off' | 'isolated' | 'trusted' }`，
// 逐壁纸缺项 = trusted（**兼容优先的回退**：升级后动态文字/交互与旧版一致；#615 评审后按维护者决定；
// DEFAULTS.sceneScriptTrust 本身的基线是空映射）。
const SCENE_SCRIPT_TRUST_VALUES = ['off', 'isolated', 'trusted'];
// 播放模式（issue #517 / #578 P0）：background = 背景模式（DEFAULTS 为它，也是新装值；不注入指针、不轮询系统音频）；
// interactive = 交互模式（指针注入 + 系统音频反应，即旧行为）。只做门控，不是画质档。
const PLAYBACK_MODE_VALUES = ['background', 'interactive'];
// 电池供电策略（#517 P0 电源自动切档）：off = 不处理（DEFAULTS 为它，也是新装值）；pause = 电池时自动暂停（受 autoPauseEnabled 总开关管辖）；
// saver = 电池时省电降档（实时渲染限帧 ≤30 fps，不暂停、不受 autoPauseEnabled 管辖）。旧布尔档在 readOne 兼容。
const BATTERY_POLICY_VALUES = ['off', 'pause', 'saver'];
// 'random'：换层那一刻才从非硬切池里抽具体值，面板侧返回代表值。
const SWITCH_TRANSITION_VALUES = ['cut', 'fade', 'push', 'wipe', 'iris', 'zoom', 'bars', 'random'];
const SWITCH_DIRS = ['left', 'right', 'up', 'down', 'random'];
const SWITCH_SPEED_VALUES = ['fast', 'normal', 'slow'];
// 适配目标（见 DEFAULTS.adapterTarget 的语义注释）：auto = 自动检测，
// 其余三个是手选覆盖，与宿主按请求观测出来的三档同名同字面量。
const ADAPTER_TARGET_VALUES = ['auto', 'browser', 'desktop-community', 'desktop-official'];
// 点击效果与拖尾效果（「扩展」页签的第二个模块）：
//   点击样式 —— ripple = 从落点扩散的圆环；spark = 向四周飞散的亮点；both = 两者一起。
const FX_CLICK_STYLE_VALUES = ['ripple', 'spark', 'both'];
//   拖尾样式 —— comet = 一条渐隐的光带（逐段收细）；dust = 留在原地的亮点（星尘）。
const FX_TRAIL_STYLE_VALUES = ['comet', 'dust'];
//   配色档 —— accent = 跟随「外观」页签的配色；rainbow = 每次效果的色相都不一样；
//   custom = 用 `fxColor` 那一个颜色。画布层按**每个效果实例**取色（同一次点击/同一条拖尾
//   是一种颜色），所以 rainbow 在时间上也是彩的。
const FX_COLOR_MODE_VALUES = ['accent', 'rainbow', 'custom'];
//   混合模式（=CSS `mix-blend-mode` 的字面量，面板里给中文名）：这一层是**发光**装饰，
//   DEFAULTS 与作者预设新装均为 screen（滤色）—— 它只让画面变亮，暗背景上最像霓虹；normal / overlay / multiply /
//   lighten 是给"想让它更像实体贴纸"的场合留的手选档（这里没有 auto：判明暗要采样壁纸，
//   而本模块的画布层刻意不读壁纸像素 —— 一条常驻的光效层不值得每两秒去 drawImage 一次）。
const FX_BLEND_VALUES = ['screen', 'normal', 'overlay', 'multiply', 'lighten'];

// ── 自定义会话头像（「扩展」页签的**第一个**模块）──────────────────────────────
// 给会话双方各配一张头像，消息像好友聊天一样左右分列（在右 = 你，在左 = 助手）。
// 两个值域与三条不变量：
//   · `AVATAR_SIZE_*` 是头像的边长（px）。下限 24 是"还能认出是谁"的界；上限 72 是
//     "再大就开始抢正文"的界（消息正文 14px、行高 22px ⇒ 72 ≈ 三行高）。
//   · `AVATAR_RADIUS_*` 是**圆角强度**的百分比（100 = 正圆，是 DEFAULTS 与作者预设的新装值；强度可调）：
//     0 = 直角方形，50 = 大圆角方块。**不是 CSS 半径值** ——
//     画的时候按 `50 * pct / 100` 折算成百分比半径（见 src/extensions/avatar-layer.js），
//     于是"50% 就正好是圆"这件事不用用户去猜。
//   · 两张头像图**不存设置**：图片本体由宿主落在 `~/.dsh-wallpaper-engine/avatars/`，
//     设置里只存那个文件名（`avatarUserImage` / `avatarAiImage`）—— 它同时是"有没有设置过"
//     的真源与 `<img>` 的缓存键（换图 ⇒ 文件名变 ⇒ URL 变 ⇒ 不吃旧缓存）。
const AVATAR_SIZE_MIN = 24, AVATAR_SIZE_MAX = 72;
const AVATAR_RADIUS_MIN = 0, AVATAR_RADIUS_MAX = 100;
/**
 * 助手头像的**出现间隔**（第二轮的观感旋钮）：每过多少条**可见**流条目
 * （思考 / 工具调用 / 回复都算）在下一条可见助手行上再露一次脸。
 *
 * 语义边界：
 *   · `1` = 每条助手行都露脸（最密；等于回到"每一步都带头像"）；
 *   · 越大越稀；30 大约相当于"只有回合起始那一张"（长回合里极少再出现）。
 * DEFAULTS 与作者预设新装值均为 6 —— 实测 24 条流条目的长回合里露 3 张、约一屏 2~3 张（见 src/extensions/avatar-layer.js）。
 */
const AVATAR_AI_REPEAT_MIN = 1, AVATAR_AI_REPEAT_MAX = 30;
/** 头像文件名：`<side>-<stamp>.<ext>`（side 是宿主侧的落盘前缀，stamp 由宿主生成）。 */
const AVATAR_FILE_RE = /^(user|ai)-[a-z0-9]{4,16}\.(png|jpg|webp)$/;
/**
 * **按模型**的助手头像文件名：`model-<stamp>.<ext>`。
 *
 * 为什么不复用 `AVATAR_FILE_RE` 的 `(user|ai)-` 前缀：读取侧 `avatarPath(side)` 是按前缀扫目录
 * 取**第一个命中**的。给模型图一个新前缀 ⇒ 它与全局那张在前缀上天然不相交，那条既有读法
 * 一个字都不用改，也不会出现"模型图把全局图顶掉"。前缀相似但不相交是这里的承重性质，
 * 改任何一个前缀都要回头看 media-dirs 的读取侧。
 */
const MODEL_AVATAR_FILE_RE = /^model-[a-z0-9]{4,16}\.(png|jpg|webp)$/;
/** 模型头像新文件的回收保护期：上传落盘与客户端设置保存之间可能仍有在途请求。 */
const MODEL_AVATAR_GC_MIN_AGE_MS = 5 * 60 * 1000;
/**
 * 模型键的形状：`<provider>/<model>`（例如 `deepseek/deepseek-chat`）。
 *
 * 为什么是这两段而不是宿主内部的 `dsh:model:<base64url>` selectionId：
 *   · 可读 —— 配置文件里一眼看懂是哪家哪个型号；
 *   · 现成 —— 模型标签的 DOM 上就挂着 `data-provider-id` 与 `data-model-id` 两段；
 *   · 不含推理强度 —— selectionId 把 effort 也编进去了，同一模型的高 / 低档会变成两个键，
 *     用户就得给同一张脸配两次。
 * 第一个斜杠前是非空 provider，后面完整保留任意非空 model ID：宿主目录里真实存在
 * `@cf/…`（Cloudflare）、`~anthropic/…`（OpenRouter）、带组织斜杠、冒号、加号或空白的 ID。
 * 这个键只进对象映射，**不用于路径拼接**（能落盘的文件名另由 MODEL_AVATAR_FILE_RE 管），
 * 所以不收窄成路径字符集；只要求非空 provider/model、总长 1..256、不含控制字符。
 * 末尾用非字符断言，避免 `$` 接受末尾换行；句点段（`..`）也只是合法名字，不影响文件安全。
 */
const MODEL_AVATAR_KEY_RE = /^(?![\s\S]{257})(?![\s\S]*[\u0000-\u001f\u007f])[^/]+\/[\s\S]+(?![\s\S])/;
/**
 * `avatarModelImages` 的条数上限（LRU 由用户在面板里自己收敛，这里只防无界增长）。
 * 与 MODEL_AVATAR_KEY_RE 的键长上限共同限制设置体积，避免模型目录规模直接撑大设置请求。
 */
const AVATAR_MODEL_MAX = 50;

// ── 自定义吉祥物立绘（「扩展」页签 · 聊天吉祥物）──────────────────────────────
// 用户导入一张图替下内置的两个形态（小女仆 / Deepseek_Pro）。与头像同一套落盘约定
// （宿主数据目录里的文件 + 设置里只存文件名），但**只有一张**：再导入即覆盖
// （路由会清掉同族旧文件，见 packages/mascot-avatar/lib/routes/mascot.js）。
//   · 文件名形状 `<前缀>-<stamp>.<ext>` 多一个前缀位是给未来"多套立绘"留的位吗？
//     不是 —— 只是与头像共用同一种可读形状；`mascot` 前缀明确它属于哪一族。
//   · 尺寸：立绘的**显示盒**由图片自己的宽高比决定（导入时按 96×192 的框等比适配、
//     短边不小于 28px），所以要把结果存下来 —— 拖动 / 贴边 / 视口钳位都读这个盒子
//     （内置形态的盒子写在 ROPE_FORMS 里）。
const MASCOT_FILE_RE = /^mascot-[a-z0-9]{4,16}\.(png|jpg|webp)$/;
/** 显示盒：`<宽>x<高>`（整数像素，导入时按宽高比算好）。 */
const MASCOT_BOX_RE = /^\d{1,3}x\d{1,3}$/;
/** 显示盒的**设计上限**（px）：导入腿按它等比适配（src/client.js 与本文件同作用域引用
 *  这一对常量 ⇒ 两侧永不漂）。`mascotBox` 档用它限量级 —— 手改 config 塞不进超盒的值
 *  （`999x999` 这类只会把吉祥物渲染成一只 999×999 的怪物）。 */
const MASCOT_BOX_MAX_W = 96, MASCOT_BOX_MAX_H = 192;

// ── Prismux 对标：三态主题模式 / 八大主题基底 / 思考态动图 / 内圆角 Beta ────────
const THEME_MODE_VALUES = ['light', 'dark', 'glass'];
// 玻璃主题的明暗档：玻璃主题注册成**两个**宿主 theme id（`wallpaper-glass` /
// `wallpaper-glass-light`），这个键只回答"当前该用哪一个"。
// DEFAULTS 与作者预设新装均为 'dark'；带版本号的旧存档缺键由迁移补 'auto'（跟随宿主浅/深偏好），
// 旧导出预设缺键也补 'auto'，都不回落这张表。
const GLASS_SCHEME_VALUES = ['auto', 'dark', 'light'];
const GLASS_THEME_BASE_VALUES = ['pure', 'starry-violet', 'emerald-stars', 'sakura-drift', 'ocean-caustics', 'gilded-lunar', 'obsidian-violet', 'ice-blue-aurora'];
const THINKING_INDICATOR_MODE_VALUES = ['default', 'custom'];
const THINKING_INDICATOR_SIZE_MIN = 28, THINKING_INDICATOR_SIZE_MAX = 48;
const THINKING_FILE_RE = /^thinking-[a-z0-9]{4,16}\.(gif|png|webp)$/;

// ── DEFAULTS：缺键回退与重置基线（预设 settings 段键的新装值不来自此表）────────────
// 首次安装（宿主与本机都无存档）由 src/settings/persistence.js → firstRunAdopt() →
// applyPreset("factory-author") 写入 PROFILE_PRESET_KEYS 的完整快照；这些键的新装观感以作者预设为准。
// 本表仍承担：所有 KINDS 键的旧档 / 旧预设缺键与非法值回退、各 RESET_* 键集的基线，
// 以及 PRESET_EXCLUDED_KEYS 的新装值（它们不进预设，没有作者预设可改）。
// 改基线或新装观感前先看键在不在 PROFILE_PRESET_KEYS：在就看作者预设（基线才看本表），
// 不在则新装值仍看本表。
/** 玻璃釉色的 DEFAULTS 回退值（白釉）。单一字面量，避免多处手抄；新装值见作者预设的 glassColor。 */
const GLASS_COLOR_DEFAULT = '#ffffff';
// 「玻璃颜色」的内部形态**永远是一对** `{light, dark}`。DEFAULTS 这一对两侧同值 = 白釉
// （作者预设新装是它自己的深色一对）：
// 深色主题下的实际取色由 src/effects.js 的 weClampSurfaceColor 按主题钳制，所以「同值」
// 不等于「同观感」—— DEFAULTS 这一对与旧的单一 `#ffffff` 逐位等价，回退 / 重置档零观感变化。
const GLASS_COLOR_DEFAULTS = { light: GLASS_COLOR_DEFAULT, dark: GLASS_COLOR_DEFAULT };

/**
 * 子 UI 玻璃登记表 —— **「玻璃 UI」节里那些子控件的单一真源**。
 *
 * 用途：面板的「子 UI 独立配置」层按这张表逐项渲染；每个子项的**是否用自己那套釉层参数**
 * 记在 `glassMode[<id>]`（`'inherit' | 'custom'`，与侧栏 / 内容面同一机制）。
 * ⚠️ 本表**没有** `glassChildren`（每项"要不要玻璃"）与 `glassOverrides`（手抄的能力表）两个键：
 * 前者属"关 ⇒ 回原生"那一层，后者由"注册表 `params` ↔ 接线点"的对账取代。
 *
 * ⚠️ 为什么是"登记表 + 生成"而不是"手写四套键"：
 *   每个子项都要有形态相同的一组参数键（颜色 / 透明度 / 模糊 / 保真度）。手抄四份
 *   必然漂（本仓的实测结论）。所以 `params` 只写**参数名与量程**，键名由
 *   `childGlassKey()` 统一生成、量程与 DEFAULTS 也从这里取。
 *
 * ⚠️ `id` 必须与 `test/verify-glass-surfaces.mjs` 的 `SURFACES[].overrideKeys` 对得上 ——
 *   守卫第 ④ 组按 `glassOverrides` 的**面名**做双向对账，写错面名会被判"永远读 undefined"。
 *
 * ⚠️ **不含侧栏**：dsh-better-sidebar 侧栏有它**自己早有的一套键**
 *   （`sidebarBlur` / `sidebarAlpha` / `sidebarColor` / `sidebarContent*`），
 *   按 D2 复用既有键、不新建平行键；它的开关在「窗口与侧栏」节里
 *   （因为它依赖 `sidebarPresent`，与本次重构无关）。
 */
/**
 * 子 UI 玻璃登记表 —— **「玻璃 UI」节里那些子控件的单一真源**。
 *
 * ⚠️ **不含「左侧栏玻璃」**：左侧栏的"独立配置"**耦合在「左侧栏液态玻璃」**上
 *   （见 `src/panel-tabs.js` 的「细节」节）—— 因为左侧栏的"关"是**恢复背景**（那一列回到
 *   壁纸原样），与这里"关 = 回到原生不透明纯色"是**不同语义**，所以它不参与本表。
 *
 * ⚠️ **不含侧栏**：dsh-better-sidebar 侧栏有它**自己早有的一套键**
 *   （`sidebarBlur` / `sidebarAlpha` / `sidebarColor` / `sidebarContent*`），
 *   按 D2 复用既有键、不新建平行键；它的开关仍在「窗口与侧栏」节里。
 */
const GLASS_CHILDREN = [
  {
    id: 'settingsWindow', label: '设置窗口玻璃',
    hint: '整个设置窗口（含全部原生分区）',
    // ⚠️ **不含 `fidelity`**：这一面用的是**共享面纱声明**，而面纱形（F2a）与
    //    `--we-readability-floor` 的声明形（F1c）把地板锁在全局那对变量上 ⇒
    //    逐面保真度在"判据不变"的前提下**不可达**。
    //    给它一个接不通的旋钮，等于造第二个"开关是死的"。
    // ⚠️ **不含 `color`**（R3a）：本面的 CSS 只读 `--we-settings-window-blur/-alpha`
    //    两个变量 ⇒ `settingsWindowColor` **无人读取**。注册表的 `params` 必须等于**真正接线**
    //    的那批，否则面板会渲染一个死旋钮（这正是"能力表是手抄的"留下的坑）。
    params: { transparency: 100, blur: 60 },
  },
  {
    id: 'conversation', label: '对话框玻璃',
    hint: '输入卡片 / 消息气泡 / 工具弹卡',
    // ⚠️ 本子项**可以有 `fidelity`**：对话栏那一族有**自己的** `--we-chat-readability-*`
    //（上游为它单独拆过一把尺），而 F2a 的面纱形**明确接受** `--we-chat-` 前缀。
    // 另外**复用既有键**（D2：不新建平行键）：
    //   · fidelity → `chatGlassFidelity`（原「对话栏玻璃保真度」旋钮的存储键）
    // 「对话框玻璃·独立配置」存在之后，独立的「对话栏玻璃保真度」不再需要 ——
    // 与其并存会变成"两个旋钮控同一件事"。所以它的键**留用**、旋钮**撤掉**。
    // ⚠️ **不含 `transparency` / `blur`**（R3a）：本面接线的只有
    //    `--we-chat-glass-fidelity` 与 `--we-chat-surface-tint-*`（颜色）⇒ 那两个键无人读取。
    params: { color: 0, fidelity: 100 },
    keyOverrides: { fidelity: 'chatGlassFidelity' },
  },
  {
    // 轮次触发回执：非人工发起的轮次（自动继续 / 定时 / 子代理 / Webhook…）上方的回执条
    //（宿主 DOM 锚点 `section[data-turn-trigger]`，TurnTriggerNodeView；普通对话没有）。
    // 它**也吃玻璃**（宿主原样是不透明代码块底色），本项给它自己的独立配置。
    // ⚠️ 它**挂在「思考块液态玻璃」（`thinkingGlass`）门下** —— 与上游收敛后的口径：
    //    门关着时本面的令牌接管与模糊都不生效（=逐字节现状）⇒ 面板那一行也不画（`master` 字段，
    //    见 packages/glass/src/glass-panel.js 的子项循环；画了就是"画出来又不生效的旋钮"，本仓专门防这一类）。
    id: 'thinkingTrigger', label: '轮次触发回执玻璃',
    hint: '自动继续 / 定时任务 / 子代理 / Webhook 等非人工发起的轮次上方的回执条',
    master: 'thinkingGlass',
    // ⚠️ 与 `settingsWindow` / `floaters` 同：**共享面纱** ⇒ 不含 `fidelity`（F2a 的面纱形
    //    与 F1c 的 floor 声明形把地板锁在全局那一对变量上）；本面的 CSS
    //    只消费 `--we-thinking-trigger-blur` / `-alpha` 两个变量 ⇒ 同理**不含 `color`**
    //    （R3a 的教训：注册表 `params` 必须等于**真正接线**的那批，否则面板渲染死旋钮）。
    params: { transparency: 100, blur: 60 },
  },
  {
    id: 'floaters', label: '浮层玻璃',
    hint: '插件自己的更新提示 / 壁纸仓库抽屉',
    // ⚠️ 同 `settingsWindow`：共享面纱 ⇒ **不含 `fidelity`**；
    //    同理**不含 `color`**（R3a：本面只读 `--we-floaters-blur/-alpha`）。
    params: { transparency: 100, blur: 60 },
  },
  {
    // 文件预览玻璃：编辑文件悬停时弹出的改动预览浮层（宿主
    // `[data-changes-hover-preview]`）。它原本吃 `--dsw-alias-bg-base`（插件的透明页底）
    // ⇒ 全透明、文字压在正文上。这里的 DEFAULTS 基线按"可读优先"取（透明度 10 / 雾化 24），
    // 与 params 的规范上界分开记：params 是滑块量程（0–100 / 0–60）；进入独立配置时的
    // 首次落值另由面板从当前跟随的有效值反算（见 GLASS_ZONE_SEED），不直接取这一对。
    id: 'filePreview', label: '文件预览玻璃',
    hint: '编辑文件悬停时的改动预览浮层',
    params: { transparency: 100, blur: 60 },
    defaults: { transparency: 10, blur: 24 },
  },
  {
    // 悬停卡玻璃：宿主自己 portal 出来的 HoverCard 浮卡（git 提交行的悬停详情等）。
    // 真实 DOM 是 `div[role="dialog"] > div` —— 外壳带 role，早先按"无 role 卡片"写的
    // 两条规则因此全部落空（取证与原因见 glass-css.js 里那段长注释）。
    // ⚠️ 与 filePreview 同为共享面纱 ⇒ 不含 `fidelity`；本面 CSS 只读
    //    `--we-hovercard-alpha` / `-blur` ⇒ 也不含 `color`（R3a：params 必须等于真接线）。
    // DEFAULTS 的这一对对应全局玻璃透明度 20 / 模糊 16 时「跟随」的计算结果（约 61% 不透明）；
    // 每次进入独立配置的 seed 由当前跟随的有效值反算，不直接取这一对。
    id: 'hoverCard', label: '悬停卡玻璃',
    hint: '鼠标悬停时宿主弹出的信息卡（提交行详情等）',
    params: { transparency: 100, blur: 60 },
    defaults: { transparency: 39, blur: 16 },
  },
  {
    // ⚠️ **乙类**：左侧栏的"关"是**恢复背景**（那一列回到壁纸原样），与其余子项
    // "关 = 回到原生不透明纯色"是不同语义。
    // 它留在登记表里的理由：需要 schema **生成它那三个键**（`leftSidebarBlur` /
    // `leftSidebarTransparency` / `leftSidebarColor`）并把它们纳入 DEFAULTS/KINDS。
    // 但它**不进「子 UI 玻璃」那一层**（`panelOff`），因为：
    //   · 它已有自己的总开关 `leftSidebarGlass`（「左侧栏液态玻璃」）——两个开关控一件事；
    //   · 它的"独立配置"耦合在「左侧栏液态玻璃」下面（见 panel-tabs.js 的「细节」节）。
    id: 'leftSidebar', label: '左侧栏玻璃',
    hint: '宿主原生左栏（会话列表 / 工作区那一列）',
    panelOff: true,
    // ⚠️ R3a：去掉 `color` —— 本面只读 `--we-left-sidebar-blur/-alpha`；
    //    ⚠️ `params` 必须与接线**逐参数一致**：本面只有两件 —— 没有 `fidelity`
    //    （`leftSidebarFidelity` 这个 schema 键根本不存在，面板画它就是死旋钮）。
    params: { transparency: 100, blur: 60 },
  },
  {
    // 标题栏玻璃：壳层顶栏（AppFrame 那个 grid 容器，锚点是 `div[class*="pI_x6G_frame"]`
    // 这个**构建哈希子串** —— 不要用 `.dshDesktopFrameTitlebar`（在当前 app.asar 命中 0 次）
    // 它是本插件**唯一**被刻意留成不透明的面 —— 见 styles.js 的「外壳画布底」注释：外壳
    // 画布被本表清成 transparent（否则整片盖住壁纸），而标题栏那条不透明底必须保留，
    // 否则标题栏文字直接压在壁纸上。
    // 本项把那一层改成"吃玻璃"：底色换成**与其余面板同一张配方表**（玻璃颜色 @ 玻璃透明度
    // 压在可读性下限之上 + 雾化 + 釉光），且**逐条对齐左侧栏那条**（唯一差别只有锚点；
    // **不画**底分割线 —— 画了会被用户报"有明显的横线"，见 styles.js 与 TB6 判据）。
    // 门控 = 自己的总开关 `titlebarGlass`（「标题栏液态玻璃」，DEFAULTS 与作者预设均为关）—— 与左侧栏同为
    // **乙类**（关 = 恢复宿主那条不透明底），所以同样 `panelOff`，独立配置挂在该开关下面。
    // ⚠️ 与 `leftSidebar` 同为**共享面纱** ⇒ 不含 `fidelity`（F2a/F1c 把地板锁在全局那对
    //    变量上）；本面 CSS 只读 `--we-titlebar-blur/-alpha` ⇒ 同理不含
    //    `color`（R3a 的教训：注册表 `params` 必须等于**真正接线**的那批，否则面板渲染死旋钮）。
    id: 'titlebar', label: '标题栏玻璃',
    hint: '桌面壳顶栏（拖拽区 / 窗口按钮那一行）',
    panelOff: true,
    params: { transparency: 100, blur: 60 },
  },
];

/**
 * 子 UI 的「独立值」键名。**单一生成点**，且尊重 `keyOverrides`（D2 的"复用既有键"）。
 *
 * 为什么要有 keyOverrides：某些子项的参数**早就有自己的键**了（例如对话栏的保真度键
 * `chatGlassFidelity`，来自上游那个已被本次重构撤掉旋钮的同名功能）。按 D2 必须**复用**
 * 它，而不是新建 `conversationFidelity` —— 否则同一件事有两个键，又会漂。
 */
const GLASS_CHILD_BY_ID = Object.fromEntries(GLASS_CHILDREN.map((c) => [c.id, c]));
const childGlassKey = (id, param) => {
  const ov = GLASS_CHILD_BY_ID[id] && GLASS_CHILD_BY_ID[id].keyOverrides;
  if (ov && ov[param]) return ov[param];
  return id + param.charAt(0).toUpperCase() + param.slice(1);
};

/**
 * **玻璃表面描述符**（P4 起）：一个玻璃面的全部身份收在一条数据里。
 *
 * 这是「面板 / 运行时 / 守卫 / 键表」共同的上游：参数（含量程与设置键）、CSS 变量前缀、
 * 门控属性、取值曲线、策略 / 折射的名字映射，以及面板分组与能力标签。
 * 目的：新增一个面 = 加一条描述符（+ CSS 规则），而不是在六个落点各抄一遍。
 *
 * ⚠️ 与 `GLASS_CHILDREN` 的分工：后者只管**生成设置键**（KINDS / DEFAULTS / 面板文案），
 * 本表是**运行时与界面的统一视图**。登记表里的子项在这里用 `glassSurfaceOfChild` 派生，
 * 参数不抄第二份；既有面（右栏 / 内容面）与胶囊在这里显式写——它们的键名早就存在，
 * 且不参与「子 UI 独立配置」那层。
 *
 * 字段：
 *   · `params[p] = { max, key }` —— 量程与设置键（键名唯一真源）
 *   · `gate` —— CSS 门控属性；`null` = 该面没有自己的门（靠上一级）
 *   · `prefix` —— 该面写出的 CSS 变量前缀（P1 会核对"写了必须有人读"）
 *   · `curve` —— 取值曲线：panel / overlay / sidebar / content / chat（P4b 起 writer 按它分派）
 *   · `policyId` / `opticsId` —— 映射到 `glassSurfacePolicy` / `glassOpticsSurfaces` 的面名
 *   · `zone` —— 面板分组 / 能力标签 / 运行时状态查询 id
 *   · `panelOff` —— 不进「子 UI 独立配置」那层（有专属开关或专属区域）
 */
const glassSurfaceOfChild = (id, extra) => {
  const c = GLASS_CHILD_BY_ID[id];
  const params = {};
  for (const [p, max] of Object.entries(c.params)) params[p] = { max, key: childGlassKey(id, p) };
  return Object.assign({ id, params, master: c.master || null, panelOff: c.panelOff === true }, extra);
};
const GLASS_SURFACES = [
  glassSurfaceOfChild('settingsWindow', {
    gate: 'data-we-glass-window', prefix: '--we-settings-window-', curve: 'panel',
    policyId: 'settings-window', opticsId: 'settings',
    zone: { group: 'overlay', capability: 'native', statusId: 'settings-window' },
  }),
  glassSurfaceOfChild('conversation', {
    gate: 'data-we-glass-chat', prefix: '--we-chat-', curve: 'chat',
    opticsId: 'dialog',
    zone: { group: 'chat', capability: 'body-native' },
  }),
  glassSurfaceOfChild('thinkingTrigger', {
    gate: 'data-we-thinking-glass', prefix: '--we-thinking-trigger-', curve: 'panel',
    zone: { group: 'chat', capability: 'native' },
  }),
  glassSurfaceOfChild('floaters', {
    gate: 'data-we-glass-floaters', prefix: '--we-floaters-', curve: 'panel',
    zone: { group: 'overlay', capability: 'native' },
  }),
  glassSurfaceOfChild('filePreview', {
    gate: 'data-we-glass-page', prefix: '--we-file-preview-', curve: 'overlay',
    zone: { group: 'overlay', capability: 'solid' },
  }),
  glassSurfaceOfChild('hoverCard', {
    gate: 'data-we-glass-floaters', prefix: '--we-hovercard-', curve: 'overlay',
    zone: { group: 'overlay', capability: 'solid' },
  }),
  glassSurfaceOfChild('leftSidebar', {
    gate: 'data-we-left-sidebar', prefix: '--we-left-sidebar-', curve: 'panel',
    policyId: 'left-sidebar', opticsId: 'leftSidebar',
    zone: { group: 'workbench', capability: 'native' },
  }),
  glassSurfaceOfChild('titlebar', {
    gate: 'data-we-titlebar-glass', prefix: '--we-titlebar-', curve: 'panel',
    zone: { group: 'workbench', capability: 'native' },
  }),
  {
    id: 'sidebar',
    params: {
      transparency: { max: 100, key: 'sidebarAlpha' },
      blur: { max: 60, key: 'sidebarBlur' },
      color: { max: 0, key: 'sidebarColor' },
    },
    gate: 'data-we-sidebar-glass', prefix: '--we-sidebar-', curve: 'sidebar',
    master: 'sidebarGlass', policyId: 'right-sidebar', opticsId: 'rightSidebar',
    panelOff: true,
    zone: { group: 'workbench', capability: 'native' },
  },
  {
    id: 'sidebarContent',
    params: {
      transparency: { max: 100, key: 'sidebarContentAlpha' },
      color: { max: 0, key: 'sidebarContentColor' },
    },
    gate: 'data-we-sidebar-glass', prefix: '--we-content-surface-', curve: 'content',
    policyId: 'content',
    panelOff: true,
    zone: { group: 'workbench', capability: 'native', statusId: 'content' },
  },
  {
    // 文字胶囊（行内代码 / 新会话 / 导航按钮 / 滚动条拇指）：统一三态模型，不用"值即状态"的旧口径
    // （blur=0 算关闭、8+#fff 算跟随，会把「全部跟随」漏掉、面板分组只能落 fallback）：
    //   inherit ⇒ 用 followValues（8px / 白）；custom ⇒ 用 params；off ⇒ 去雾（门控见 CSS）。
    id: 'capsule',
    params: {
      blur: { max: 60, key: 'capsuleBlur' },
      color: { max: 0, key: 'capsuleColor' },
    },
    gate: 'data-we-thinking-glass', prefix: null, curve: 'capsule',
    master: 'thinkingGlass', panelOff: true,
    followValues: { blur: 8, color: '#ffffff' },
    off: 'gate',
    zone: { group: 'chat', capability: 'native' },
  },
];

/**
 * 首次进入「自定义」时的 seed 策略：从**当前跟随的有效值**反算并写入，
 * 避免「点自定义 = 跳到另一套默认值」（面板 β 曲线默认值=量程上限，实测会跳）。
 * 值由 `onGlassZoneMode` 解释；`follow` 表示直接用 `followValues`（胶囊）。
 */
const GLASS_ZONE_SEED = {
  settingsWindow: 'panel', thinkingTrigger: 'panel', floaters: 'panel',
  leftSidebar: 'panel', titlebar: 'panel',
  sidebarContent: 'content',
  hoverCard: 'overlay-hover', filePreview: 'overlay-file',
  conversation: 'chat',
  capsule: 'follow',
};
for (const s of GLASS_SURFACES) s.seed = GLASS_ZONE_SEED[s.id] || null;

/**
 * **整机配置快照**（`glass-presets/<id>.json`）的**分段键集与消毒**（ADR-0011 D1 / D2）。
 *
 * 为什么从"玻璃子集"改成"整机"：预设的语义是「一键套用我的整套配置」，而只收玻璃子集的
 * 键会让"导入预设之后仍有一半设置没跟着变" —— 那正是用户要消灭的「不像预设」。
 * `glass-presets/` 目录名与 `/glass-presets` 路由沿用旧名（语义已扩大）：改路径要迁移用户层文件与墓碑，
 * 收益不抵风险 ⇒ 只改正文语义，不改名。
 *
 * 正文分四段，**互斥且穷尽**（每个 `KINDS` 键恰好落一段，守卫按这条双向对账）：
 *   · **settings 段**（`PROFILE_PRESET_KEYS`）—— 全部观感与行为键，**总是携带**；
 *   · **字体段 / 吉祥物段 / 头像段**（`PRESET_ASSET_KEYS`）—— 这三族的"本体"不在 settings
 *     里（字体值住 `fontsets/<id>.json`，立绘与头像只有文件名、图在宿主数据目录），
 *     所以它们**不能**进 settings 段（搬走一个指向本机文件的名字，跨机必然失效），
 *     而是各自成段、**按需携带**（用户在保存 / 导出时勾选，见 D4）。
 *
 * ⚠️ 两段的"缺席"语义不同，别混（D4 最容易理解错的那条）：
 *   · settings 段是**完整快照** —— 缺键补默认值 ⇒ 应用一份预设的结果可判定；
 *   · 资产段缺席 = **那一族键保持现值不动**，不是回落默认。
 *     （资产是附加负载，不带它不等于把它清空 —— 否则一份没勾字体的预设会把接收方
 *     调好的字体抹成默认，与"不勾 = 回落接收方当前那份"自相矛盾。）
 *   ⇒ 消毒产物里"缺席"必须能被区分出来：**缺席的段不写键**，绝不用空对象占位。
 */
const PROFILE_PRESET_SCHEMA_TAG = 'dsh-we/profile-preset@1';
// 隐藏出厂预设的墓碑标记（落在用户层 glass-presets/<id>.json，遮住随包层）；
// 恢复 = 删墓碑。见 lib/routes/presets.js 的删除三分语义。
// ⚠️ 值**永不许改**，符号名也刻意沿用 `GLASS_` 前缀：它记的是"这套出厂被删了"，与正文
//    版本无关 —— 改了它会让用户删过的出厂预设复活（D6）。
const GLASS_PRESET_TOMBSTONE_TAG = 'dsh-we/glass-preset-tombstone@1';

/**
 * 三个**资产段**的键（11 键）。共同理由：它们的本体不在 settings 里，预设要带就得连本体
 * 一起带 ⇒ 不能混在 settings 段里当一个普通数值键。逐项理由：
 */
const PRESET_ASSET_KEYS = [
  // ── 字体段（7 键 = `FONTSET_KEYS`）：值住 `fontsets/<id>.json`，settings 白名单里没有它们 ──
  'themeColors',        // 文字颜色角色：字体集正文的一部分，随集走
  'themeDarkSeparate',  // 「深色单独设置」面板开关：与角色色成对，离了集没有意义
  'themeSize',          // 排版角色字号
  'themeWeight',        // 排版角色字重
  'themeFamily',        // 排版角色字族
  'globalFamily',       // 全局字族
  'componentFonts',     // 组件级字体（字号 / 字重 / 字族）
  // ── 吉祥物段（2 键）：settings 里只有**文件名与显示盒**，图本体在宿主数据目录 `mascot/` ──
  'mascotImage',        // 立绘文件名
  'mascotImageBox',     // 立绘显示盒 `<宽>x<高>`
  // ── 头像段（2 键）：同上，图本体在宿主数据目录 `avatars/` ──
  'avatarUserImage',    // 「我」的头像文件名
  'avatarAiImage',      // 「助手」的头像文件名
];

/**
 * 「全局 UI 配色」的**五个元素键**：单源在这里 —— 客户端处理器按它
 * 校验传入的字段名（写错名字不该静默写脏配置），守卫按它给面板那五行的标签与键做对账。
 *
 * 空串语义 = **跟随「全局配色」（accent）**，不是"回宿主原生"。逐项对应的宿主令牌与实证
 * 见 `src/styles.js` 的「全局 UI 配色」段（令牌 → 消费者的证据全在 DSH 产物 CSS 里）。
 * ⚠️ 这**不是**资产键也不是排除键：它们是普通 settings 键（进 settings 段、随预设走）。
 *
 * ⚠️ 本表必须留在 export 表：否则本模块内这条声明立刻变成 `no-unused-vars`（实测 450 条）。
 */
const UI_COLOR_KEYS = [
  'uiColorSend',        // 输入区那个圆形发送键（填充；箭头是宿主写死的白）
  'uiColorLink',        // 链接 / 强调文字
  'uiColorFileIcon',    // 交付物卡片的 `</>` 文件图标（与链接同令牌，靠作用域分开）
  'uiColorTab',         // 会话页签与下划线（同源：焦点环 / 状态点）
  'uiColorDeepDiving',  // 「深度求索中…」状态文字与微光
];

/**
 * **硬排除**：既不进 settings 段也不进任何资产段。逐项理由：
 * ⚠️ 这些键没有作者预设可套：新装值仍由 `DEFAULTS` 提供（见 ADR-0019 D1 / D2）。
 */
const PRESET_EXCLUDED_KEYS = [
  // ── 内容 / 指向本机文件：它们描述"现在用哪张 / 藏了哪些"，不是"这个插件怎么配置" ──
  'id',                        // 当前壁纸
  'hiddenIds',                // 隐藏了哪些壁纸（软删除清单）
  'rotationGroups',           // 轮播列表
  'rotationGroupId',          // 轮播游标（指向上面那张表的一项）
  'rotationSeeded',           // 轮播播种标记
  'userProps',                // 按壁纸 token 索引的属性（token 是本机绝对路径的摘要）
  // 每壁纸的 SceneScript 信任授权：与具体壁纸、这台机器的来源判断绑定，不是全局参数；
  // 更不该随外观预设被导入/导出（否则套一个预设就把别人的脚本许可搬进来）。
  'sceneScriptTrust',
  // 文件夹筛选：值是 WE 文件夹 id = base64url(Steam profile + 名称路径)，**只在本机成立**。
  // 带进预设等于把一个指向"别人家夹子"的 id 搬过去 ⇒ 接收端只能回落「全部」。
  'folderFilter',
  // ── 播放性能门控：背景/交互模式与电池策略是设备性能与电量选择，不该被外观预设导入导出覆盖 ──
  'playbackMode',
  'pauseOnBattery',
  'sceneMouseParallax',
  'pageOcclusionEnabled',
  // 安全授权（#650）：Windows 空闲探测 opt-in 是每台机器的显式同意，绝不随外观预设导入/导出/开启。
  'idleProbeEnabled',
  // 开机动画是本机启动偏好，切换或导入主题不应替用户重新打开它。
  'bootAnimationEnabled', 'bootAnimationStyle',
  // ── 工坊下载网络与并发参数：属于本机网络/磁盘调优，不随外观预设覆盖 ──
  'workshopMaxConcurrent', 'workshopMaxDownloads', 'workshopCellId', 'workshopShowTasks',
  // ── 运行期记忆 / 诊断：它们记的是"发生过什么"，不是用户意图 ⇒ 恢复 = 凭空制造失败记忆 ──
  'sceneLiveFailures',        // 实时渲染失败记忆（恢复了就永远走降级链）
  'noticeSeen',               // 「新功能」提示的已读版本（恢复了就不再提示）
  'presetGuideDismissed',     // #219 首次应用预设的引导「不再提示」（恢复了就又开始拦）
  'skinYieldRestoreId',       // 皮肤让路前的壁纸（让路是临时态，不是配置）
  'skinYieldRestoreRotation', // 皮肤让路前的轮播开关
  'parallaxPluginDepths',     // 运行期**发现**到的插件槽的距离表（槽名不可枚举、随环境变）
  'thinkingIndicatorFile',    // 本机导入的思考态动图文件名（指向本机数据目录，跨机不通用）
  'thinkingIndicatorMeta',    // 本机思考态动图压缩统计文案（随本机文件走）
  // ── 按模型的助手头像：开关 + 「模型键 → 文件名」表 ──
  // 与上面 thinkingIndicator* 同一条理由：值是**本机数据目录里的文件名**，跨机器不通用；
  // 键是 `<provider>/<model>`，也只是在**这台机器、这份模型目录**里才成立的映射。
  // 进排除段（而不是资产段）另有一条代价更低的理由：排除段在套用预设时**永远不被碰**，
  // 资产段则是"勾选才带" —— 要让这两个键在套用预设时保持不动，资产段得额外改
  // sanitizePresetAssets / install-assets / 勾选对话框三处，排除段零改动。
  // ⚠️ 两个键一起排除：一个功能的开关与数据分开走，会出现"表还在、功能被预设关掉"的半态。
  'avatarModelEnabled',
  'avatarModelImages',
  // ── 形状版本：由消毒路径盖当前版本号（见 `sanitizePresetValues`），不由预设携带 ──
  'settingsVersion',
];

// settings 段 `PROFILE_PRESET_KEYS` 与两个消毒入口排在 **`KINDS` 之后**：它从 `KINDS` 派生
// （`const` 的 TDZ 不允许在这里就读），搜索「整机配置快照 · 派生段」可跳到那一段。

/** 预设 id 的白名单与字体集 id **同一条**（单段 `[A-Za-z0-9_-]{1,64}`）—— 路径安全同源。 */
const isGlassPresetId = isFontSetId;



/**
 * `glassMode` 的 **DEFAULTS 基线**：**每个面都是 `'inherit'`（跟随全局）**。
 *
 * ⚠️ DEFAULTS 里**包括** `sidebar` / `sidebarContent` 在内的**每个面**都是 `'inherit'`：
 *   · 全局的玻璃使用同一套配置语义 ⇒ 基线必须**继承全局**；独立是用户
 *     **显式按下**「独立配置」之后的事。否则"全局参数"根本不是全局的。
 *   · 用户实测：「子 UI 玻璃」关闭时全局「玻璃透明度」完全失效、「雾化」对右侧栏无效 ——
 *     根因就是侧栏读自己的 `sidebarBlur` / `sidebarAlpha`。
 * ⇒ DEFAULTS 全部 **`'inherit'`**；`sidebar` / `sidebarContent` 与其余面**一视同仁**。旧存档由 `settingsVersion` 迁移接管。
 * ⚠️ 这张表只服务缺键 / 非法回退与重置；作者预设 factory-author 的新装值把
 *    `sidebarContent` / `conversation` 设为 `'custom'`，其余面为 `'inherit'`（以预设文件为准）。
 */
const GLASS_MODE_DEFAULTS = Object.fromEntries([
  ['sidebar', 'inherit'], ['sidebarContent', 'inherit'],   // 既有面：DEFAULTS 基线同样跟随全局
  ['capsule', 'inherit'],                                   // v10：胶囊并入统一三态
  ...GLASS_CHILDREN.filter((c) => !c.panelOff).map((c) => [c.id, 'inherit']),
]);

/**
 * 设置形状的**当前版本**（R3b 引入）。见 KINDS.settingsVersion 与 migrateSettings。
 * 变动基线语义 / 存储形状时 +1，并在 `migrateSettings` 里加一档。
 */
const SETTINGS_VERSION = 11;

const DEFAULTS = {
  scrim: 0.25,
  border: 0.35,
  blur: 16,
  wallpaperBlur: 0,
  // Background knobs (%, 100 = untouched): brightness / contrast / saturate of
  // the wallpaper media filter. Ranges mirror the readability lab.
  backgroundBrightness: 100,
  backgroundContrast: 100,
  backgroundSaturate: 100,
  // 壁纸透明度（0–90%，0 = 不动）：媒体叶子的 element opacity，越大越透
  // （与本插件其他「透明度」滑块同语义）。淡出时壁纸融向**原生外观**（浅色纯白 /
  // 深色纯黑）—— IDEA 背景图式「看得见但不喧宾夺主」。作用在 .we-layer 的媒体
  // 叶子（视频/图片/网页/画布统一生效），层本身垫这层原生底色以保住玻璃模糊；
  // 暗化（scrim）叠在壁纸之上，建议先降到 0 再调本滑块。
  wallpaperOpacity: 0,
  // 对话区薄纱（0–90%，0 = 不动）：铺在对话列上的主题底薄纱（参考 Prismux 的
  // non-glass veil）。与 wallpaperOpacity 方向相反：那个让壁纸淡出，这个给文字一面承载底。
  chatVeil: 0,
  rotationEnabled: false,
  rotationInterval: 30,
  // 轮播实时覆盖：0 = 跟随列表预设；> 0 = 只改这一次运行的间隔，不写回列表。
  rotationLiveInterval: 0,
  // 图片 / 幻灯片壁纸的**图内**过场秒数（0 = 跟随 WE 预设里的周期）。
  // 与 rotationInterval（壁纸**之间**、单位分钟）是两件事：一个决定"这张图里多久换一张"，
  // 一个决定"多久换一张壁纸"。面板上相邻两行，改一处不影响另一处。
  pictureSlideSeconds: 0,
  // ── 切换过场（手动点选与自动轮播共用）────────────────────────────────
  // DEFAULTS 与作者预设新装均为 **硬切**：先上零成本、零风险的切换，等把「最帅的」讨论定下来再改。
  // 新装观感改作者预设，回退 / 重置基线才改这个值。可选：交叉淡化 / 推移 / 擦除 / 光圈 /
  // 缩放 / 条带。allTransitions 见 SWITCH_TRANSITIONS。
  switchTransition: "cut",
  // 方向（只对方向型转场有意义：推移 / 擦除 / 条带）。left = 画面整体向左移动，
  // 亦即新画面从右侧进入。
  switchTransitionDir: "left",
  // 时长档：每类型自带基准毫秒 × 本乘子（SWITCH_SPEEDS）。DEFAULTS 与作者预设新装均为 normal。
  switchTransitionSpeed: "normal",
  rotationGroupId: "",
  rotationGroups: [],
  rotationSeeded: false,
  // Soft-delete: ids of wallpapers the user hid (localStorage only, no file
  // changes). Hidden wallpapers leave the normal list + rotation candidates
  // but keep playing if already active; they reappear on restore.
  hiddenIds: [],
  // ── 创意工坊（Steam appid 431960）UI 记忆：只存"上次看到哪"，不进任何安全/播放语义 ──
  // 排序档（对齐 Steam browsesort：trend / totaluniquesubscribers / totalfavorited / timecreated）。
  workshopSort: "trend",
  // 搜索关键字（只做 UI 记忆，避免每次切回调空）。
  workshopQuery: "",
  // 标签筛选分组：JSON 字符串（形如 `[["Scene"],["Anime","Girls"]]`，组内 OR、组间 AND）。
  // 用字符串而不是嵌套数组：settings 的 kind 只覆盖扁平类型，JSON 串零成本且可跨端存活。
  workshopTags: "",
  // 创意工坊直连下载高级调优（issue #595 P2）：不进预设；DEFAULTS 就是新装值，也服务缺键 / 非法回退与重置。
  // · workshopMaxConcurrent：同时在跑的 DepotDownloader 进程上限（1–4，DEFAULTS / 新装为 2；设为 1 可避开同账号并发互相挤占）。
  // · workshopMaxDownloads：传给 DD 的 -max-downloads 分片并发数（0 = 不传参，由 DD 自己决定）。
  // · workshopCellId：传给 DD 的 -cellid 节点覆写（空串 = 自动；非空纯数字才透传）。
  // · workshopShowTasks：创意工坊「下载任务」面板是否显示（DEFAULTS / 新装为显示；关闭 = 回到旧版界面，
  //   下载照常进行，卡片进度条与 Steam Guard 输入/手机确认提示不受影响）。
  workshopMaxConcurrent: 2,
  workshopMaxDownloads: 0,
  workshopCellId: "",
  workshopShowTasks: true,

  playbackRate: 1,
  // 单文件上传大小上限。DEFAULTS 与作者预设新装均为 512MB 基准档，保持原行为；1GB / 4GB / 16GB
  // 只放大上传入口并停用整片抽帧转码。超限文件上传被拒、库存条目不可选；只改上限，
  // 不删除已有文件。这里不单独保存 fpsCap 的副本：切到非基准档时 selection.fpsCap
  // 原值保留但转码策略判定为禁用，切回 512MB 基准档自然恢复原值。
  uploadMaxBytes: UPLOAD_LIMIT_VALUES[0],
  // 解码帧率上限（fps；0 = 无限制）：对源帧率高于上限的视频壁纸，host 一次性
  // ffmpeg 重编码为上限帧率的"抽帧版"（4K120→4K60，时间线保持 1.0x 正常速度，
  // 解码占用随帧率线性下降）。与倍速完全解耦 —— 倍速照常叠加在抽帧版上。
  // 无 ffmpeg 或转码失败时自动回退原片（transcodeState: "fallback"）。
  fpsCap: 0,
  // Scene 壁纸的出图 URL（供页面刷新 / 切换出图来源时重挂那一帧）。
  sceneFrameUrl: null,
  // 场景实时渲染（WebWallGL live WebGL）：scene.pkg 壁纸由 vendored WebWallGL
  // 渲染页实时渲染（粒子/脚本/视差/包内音频），DEFAULTS 与作者预设均为开启；加载失败或运行
  // 失联时按壁纸记忆失败并自动降级回 sceneVideo → 出图来源链（见
  // sceneLiveFailures / startLiveWatch）。帧率上限是渲染 fps，与视频壁纸的
  // 抽帧转码（解码 fps）互不相干。
  sceneLive: true,
  sceneLiveFps: 30,
  // 播放模式（#578 性能控制 P0）：DEFAULTS 为 background（也是新装值；排除键），不挂 window 指针注入监听、不轮询
  // /audio-spectrum / 不装 __wp.setAudioBridge，宿主音频采集也不启动；场景内置音频 / 模拟频谱
  // 照常。interactive 恢复旧行为（指针注入 + 系统音频反应）。Now Playing 元数据单独由
  // mediaIntegration 控制，不随它关闭。**不进外观 / 整机预设**（PRESET_EXCLUDED_KEYS）。
  playbackMode: 'background',
  // 允许实时场景按作者设置跟随鼠标。关闭只屏蔽相机的鼠标影响，不改脚本输入和插件 3D 效果。
  sceneMouseParallax: true,
  // 实时渲染的**自动画质**（webwallgl 的 autoQuality，DEFAULTS 与作者预设均为开 = 与升级前一致）：帧率达不到
  // 上限的 85% 时，引擎会逐级降低后处理（发光 / 音频可视化 / 光晕）与粒子、关 AA 来保帧率。
  // 弱 GPU / 高分辨率下它会一路降到 postProcessing=off —— 视觉上就是"动态效果没了"（的
  // 同类诉求：缺画质调节选项）。关掉它 ⇒ 渲染页 URL 带 autoq=0，效果不再被降级，代价是可能掉帧。
  sceneAutoQuality: true,
  // 软件渲染兜底：检测到 WebGL 走 SwiftShader / llvmpipe / 基本渲染等软后端时，
  // 首帧出来后暂停实时渲染，留住最后一帧当静态画面，避免无 GPU 时整页被拖死。
  // DEFAULTS 与作者预设均为开；关掉即恢复一直实时渲染（旧行为）。手动逃生舱：?we-softrender=0/1。
  sceneSoftRenderPause: true,
// 场景实时渲染的画质档（DEFAULTS 与作者预设新装均为 auto = 旧档行为）。
  // auto 时引擎按渲染后端自适应：软件渲染下画布 DPR 封顶 0.5、贴图降到 0.6 档
  //（4K 上表现为"明显模糊"）。native 走引擎已支持的 URL 覆盖
  // `resources=native`（贴图 1:1）+ `renderDpr=<devicePixelRatio>`（跳过 0.5 封顶），
  // 代价是软渲染下帧率腰斩（提报人 4K 实测 ~14fps），所以基线取 auto，native 只做显式选择。
  sceneRenderQuality: 'auto',
  // 原始画质档的 DPR 上限（1 = 按 CSS 像素渲染，即 4K@100% 下的原生分辨率；
  // 0.75 省显存与帧率，1.5 用于 1080p/1440p 等小画布的超采样，4K 上会被引擎
  // 的 4096 长边上限回收）。只在 sceneRenderQuality === 'native' 时进 URL。
  sceneRenderDpr: 1,
  // 场景实时渲染的**抗锯齿档**（DEFAULTS 与作者预设新装均为 off = 引擎默认，升级后逐字节不变）。值域见
  // SCENE_ANTIALIASING_VALUES；取 'off' 时渲染页 URL 不追加 `aa` 参数。引擎的
  // autoQuality 只填**调用方没显式指定**的键 ⇒ 显式选定的档不会被自动降档改掉。
  sceneAntiAliasing: 'off',
  // SceneScript 的按壁纸信任覆盖（#615）：`{ [wallpaperId]: 'off' | 'isolated' | 'trusted' }`。
  // webwallgl 3.5 把公共入口的脚本默认关掉，本插件为兼容优先在缺键时显式传 `trusted`
  // （与旧版行为、Wallpaper Engine 一致）—— 只对「来源可信」的壁纸成立；维护者决定
  // 若再出现安全问题就直接禁用脚本。用户可对单张壁纸显式改为 `isolated`（实验）或 `off`。
  // 用壁纸 id 索引（与 sceneLiveFailures / frameVariants 同一把键），不用 token：
  // token 随安装 secret 轮换，信任选择不该被一次 secret 重建清掉。
  sceneScriptTrust: {},
  // 实时渲染的**启动等待上限**（秒）：只在「重启恢复上次壁纸」时生效（用户手动切换不等待）。
  // 延迟期**照常开始加载**（iframe 一赋 src 就在拉 pkg / 解码纹理 / 编译 shader —— 让首帧先
  // 热起来才是这一档存在的理由），只是先显示占位图；**首帧一就绪就立刻换上**，到上限仍未
  // 出帧也换上。0 = 不等待（立即挂载）。
  liveBootDelay: 3,
  // 系统音频反应（频谱来源）：auto = 宿主有采集能力就用（macOS 走 CoreAudio
  // Process Tap，首次需一次性「音频录制」授权；Linux/Windows 走 ffmpeg +
  // monitor/虚拟设备）。**常开**（kind 'const'：读写一律取 DEFAULTS 值，面板不
  // 提供开关）；整体关闭仍可用宿主环境变量 `DSH_WE_MEDIA_NO_AUDIO=1`（见
  // packages/media-bridge/lib/routes/now-playing.js 的启动决策）。缺失/未授权时自动回落。
  audioSource: "auto",
  // 媒体集成（Now Playing）：把系统正在播放的歌名/歌手/专辑/封面/进度推给壁纸的
  // wallpaperMediaIntegration 监听器。数据由宿主侧的媒体后端提供（首选
  // media-bridge 中间件：macOS MediaRemote / Windows GSMTC / Linux MPRIS，
  // 三平台都内置；取不到时宿主自动回落到内置实现）。
  // **常开**（kind 'const'，读写一律取 DEFAULTS 值；面板不提供开关）。
  mediaIntegration: true,
  // 适配目标：插件跑在哪种宿主形态里。`auto` = 自动检测 —— 宿主按请求观测
  //（能力头 x-dsh-desktop-renderer ⇒ 有栅栏的桌面端；UA 带 Electron/ ⇒ 桌面壳；
  // 两者皆无 ⇒ 原生浏览器），另三个字面量供手选覆盖，**手选优先于观测**。
  // 手选是检测不准时的自救，同时直接改行为：
  //   · 手选任一桌面目标 ⇒ 网页壁纸载荷恒走独立媒体源（有能力头栅栏也照走）；
  //   · 手选浏览器 ⇒ 恒走应用源；在带栅栏的桌面端上这会让网页壁纸 403，
  //     面板会给出这条警示。
  // 影响面四处：媒体源/能力头、外壳 CSS 门控、遮挡暂停的失焦档、面板文案与可用性。
  adapterTarget: 'auto',
  // 用户改过的壁纸属性（「壁纸属性」面板）：{ [token]: { [属性名]: 值 } }。
  // token = base64url(入口文件绝对路径)，与 host 侧 /props 同一套键。
  userProps: {},
  // 遮挡暂停（借鉴 Wallpaper Engine 的「被遮挡时暂停」——桌面端大部分时间
  // GPU≈0 主因就是它）：
  // - pauseOnHidden：页面隐藏（窗口最小化 / 切到其它标签页）时暂停视频。
  //   浏览器对后台页的节流并不保证解码停止，显式 pause 让解码引擎直接归零。
  // - pauseOnBlur：窗口失焦（切到其它应用，壁纸很可能被遮挡）时暂停。
  //   浏览器无法直接探测"被窗口遮挡"，失焦是最接近的代理信号。
  // 恢复可见 / 聚焦后，若用户未手动暂停则自动继续（同步 effective 播放态）。
  // 自动暂停总开关（性能优化）：DEFAULTS 与作者预设新装均为开启 = 按下面各触发条件自动暂停省资源；
  // 显式 false 时关闭全部自动暂停（手动暂停与「启动时暂停」不受影响）。
  autoPauseEnabled: true,
  pauseOnHidden: true,
  // 人离开暂停意图（空闲达到熄屏阈值 / 锁屏）：DEFAULTS 与作者预设均为开；
  // 但实际探测还必须显式打开 idleProbeEnabled（opt-in），否则客户端不轮询、宿主 /idle 也短路。
  pauseOnIdle: true,
  // Windows 系统空闲探测授权（#650 安全边界）：默认 false（新装与升级缺键均为关，不做旧值迁移）；
  // 只有本键 === true 且 autoPauseEnabled / pauseOnIdle 均非 false 才允许启动 PowerShell / powercfg。
  idleProbeEnabled: false,
  // 打开宿主设置窗口时壁纸让路（暂停播放），DEFAULTS 与作者预设均为开。
  pauseOnSettings: true,
  // Linux X11 下被其他窗口大幅遮挡时按面积降低场景帧率或暂停，DEFAULTS 与作者预设均为开。
  pauseOnCovered: true,
  // 可选性能增强：按页面内不透明面板（侧栏 / 底栏 / 对话框）的遮挡面积降低场景帧率，
  // 几乎全屏遮挡时暂停；DEFAULTS 为 false（也是新装值；排除键），显式开启才采集页面面板，不随外观预设导入导出。
  pageOcclusionEnabled: false,
  pauseOnBlur: false,
  // 电池供电策略（navigator.getBattery 的 !charging 判定，不支持的浏览器自动无操作）：
  // DEFAULTS 为 'off'（也是新装值；排除键）不处理；'pause' 电池时暂停（旧布尔 true 迁移到此，仍受 autoPauseEnabled 总开关管辖）；
  // 'saver' 电池时实时渲染热限帧 ≤30 fps（不暂停、不改持久化帧率档、不随外观预设覆盖）。旧布尔 false 迁移为 'off'。
  pauseOnBattery: 'off',
  // 启动时暂停：每次重启 DSH 都从暂停状态开始，即使退出前正在播放 ——
  // 用户不想每次开窗口都手动暂停一遍。它与「记住上次播放态」是两回事（这里是
  // 强制先暂停），落地只在启动链：宿主设置落地后把播放意图置为暂停，随后恢复
  // 壁纸时即以暂停态挂载。已选壁纸与其他设置照常保留；手动点「播放」本次会话
  // 正常播放。**只影响启动意图，不落盘播放态**（`playing` 本就在瞬态里）。
  startPaused: false,
  // 实时壁纸播放时停用右栏玻璃模糊（#532 S2-1）：DEFAULTS 与作者预设新装均为关，保持所有既有观感。
  // 开启后用磨砂换 GPU：视频 / 场景内嵌视频真实在播，或场景 / 网页实时渲染已出帧时，
  // 只摘右侧装饰叶的 backdrop-filter；暂停、静态、图片、浅/深色非玻璃模式保持原样。
  // 门控由 glass-layer.js 的 weRightSidebarBlurYields 读取，开关写路径是播放页「播放与节能」。
  liveGlassBlurYield: false,
  // 玻璃模式的降载开关：**DEFAULTS 关，作者预设新装也显式关**（#625：开启后打开设置窗会“雾化失效”）。
  // 显式开启后只在两种高开销场景让路：①内圆（themeMode=glass + glassInnerCornersBeta）实时在播时，
  // 摘内圆全视口底板的 backdrop-filter；②任意玻璃模式（含外圆）打开设置窗、壁纸让路暂停时，
  // 摘设置遮罩与设置窗玻璃 ::before 的模糊。两处都只摘模糊，可读性地板（--we-readability-floor）
  // 与釉层保留。基线 / 关闭时，两种场景都保留原磨砂；浅色 / 深色非玻璃模式不受影响。
  // 门控由 glass-layer.js 写入 data-we-shell-blur-yield；开关在玻璃模式播放页「播放与节能」。
  // ⚠️ 新装观感以 factory-author 为准；这里保留的是回退 / 重置基线。
  liveShellBlurYield: false,
  // Horizontal mirror (CSS scaleX(-1)) — pure compositor, no main-thread cost.
  flip: false,
  // Fit mode for CUSTOM-uploaded wallpapers only (WE wallpapers keep cover):
  // 覆盖=cover · 填充=contain · 居中=center · 拉伸=fill (one object-fit var).
  objectFit: "cover",
  // Content-rating allow-set, reproducing Wallpaper Engine's own rating taxonomy
  // (project.json `contentrating`: "Everyone" / "PG13" / "Mature" — WE's
  // workshop tags G / PG13 / R; projects without the field are "unrated").
  // 多档勾选、自由组合（v7 起是数组）：勾上的档才允许出现在列表、轮播与播放里。
  // DEFAULTS 为 ['everyone']，对齐 WE 的保守首启口径（缺键 / 非法回退与重置基线）；
  // 作者预设 factory-author 的新装值则是四档全勾。
  contentRatingFilter: ['everyone'],
  // 类型筛选（v8 起是**勾选集合**数组，与 contentRatingFilter 同款治理）：
  // 勾满四档 = 不限类型；勾选集决定列表与「下一张」候选（不拦正在播的壁纸）。
  typeFilter: ['video', 'web', 'image', 'scene'],
  // 「文件夹」筛选：Wallpaper Engine 自己的「已安装」文件夹（`config.json`
  // `general.browser.folders`）里的一个 id，或 `"all"`（不筛）。id 由宿主按
  // «profile + 文件夹名路径» 生成，**跨机器不通用**（见 PRESET_EXCLUDED_KEYS）。
  // 效力与 typeFilter 不同：它只收窄选择器网格，不参与轮播 / 播放闸门。
  folderFilter: 'all',
  // 壁纸方向筛选（单档）：只筛可见列表，不影响轮播成员 / 「下一张」候选 / 正在播的壁纸。
  orientationFilter: 'all',
  // Thumbnail-card style: "classic" (WE's original aspect-ratio 16/9 cards —
  // the CD-like look the author liked; can overlap in older browsers) or
  // "fixed" (fixed-height cards that never overlap). The vinyl
  // record next to the selection is shown in BOTH styles (here + modal head).
  pickerLayout: "fixed",
  // Edge 兼容渲染：Edge（且仅 Edge）会在任何"可见的 <video>"上绘制浏览器
  // 自带的「下载 / 投屏」悬浮工具栏且无官方开关，故 DEFAULTS 与作者预设新装均为 true，在 Edge 中把视频壁纸
  // 由 canvas 渲染（见 IS_EDGE / weStartDraw）；关闭后所有浏览器一律使用
  // 原生 <video>（Edge 上悬浮栏会重新出现，属预期）。
  edgeCompat: true,
  // Settings-page liquid-glass theming:
  // - accent: the plugin's own accent color (#rrggbb), written to --we-accent
  //   and consumed by buttons/sliders/selected cards/badges/glass highlights —
  //   independent of the shell's theme brand token.
  // - glassAlpha: glass-surface transparency in % (0–100, step 5), written to
  //   --we-glass-alpha and used by the settings window, settings card, composer
  //   card, bubbles and sidebar panels. Higher = MORE transparent (clearer
  //   wallpaper shows through), lower = closer to solid.
  // - glassColor: the GLASS BASE COLOR of the settings window (#rrggbb),
  //   written to --we-glass-color. The DEFAULTS pair is white for both themes
  //   (the dark theme's actual tint is clamped toward deep navy); the
  //   factory-author preset supplies its own pair for new installs. Once the
  //   user picks a color BOTH themes use it, so the window glass can be tinted to taste.
  // - glassFidelity: 玻璃保真度 in % (0–100, step 5). DEFAULTS is 100 = the full
  //   readability red line (回退 / 重置基线); the factory-author preset sets 20
  //   for new installs. The glass color is brightness-clamped per theme so body
  //   text keeps ≥4.5:1 on the worst-case wallpaper. Lowering it lerps the tint
  //   linearly toward the raw user color (monotone hue-fidelity recovery, no
  //   darker/lighter-than-100 midpoints) while the floor-layer weight thins out
  //   by the same factor (READABILITY_FLOOR × fidelity) — text readability on
  //   extreme wallpapers gives way. Plumbing: glass-layer.js writes
  //   --we-glass-fidelity and passes the same scalar to weClampSurfaceColor;
  //   glass-css.js composes --we-readability-floor = floor constant × fidelity.
  // - chatGlassFidelity: 对话栏玻璃保真度 in % (0–100, step 5). DEFAULTS is 100;
  //   the factory-author preset sets 0 for new installs.
  //   独立于 glassFidelity 的第二把尺子，只作用对话栏的**框架**玻璃面（消息气泡 /
  //   输入卡片含工具弹卡）。正文里的 markdown 内容面（代码块 / 行内代码 / 引用等）
  //   刻意不跟本旋钮 —— 它们与侧边栏一起跟随 glassFidelity
  //   Plumbing: glass-layer.js writes --we-chat-glass-fidelity + a second
  //   pair of clamped tints (--we-chat-surface-tint-*) and glass-css.js composes
  //   --we-chat-readability-floor = floor constant × chat fidelity, consumed by
  //   exactly the bubble/input token declarations.
  accent: "#4f8cff",
  glassAlpha: 20,
  // 宿主 Modal 遮罩浓度（0–100）：100 = 与宿主原值逐位相同（浅 0.24 / 深 0.50），
  // 0 = 完全不遮。按主题折算 alpha，不改宿主其他令牌。
  settingsMaskStrength: 100,
  // 设置窗遮罩模糊（#629，默认关）：打开后设置窗的宿主遮罩跟随全局 --we-blur；
  // 关闭（默认）只摘设置窗遮罩模糊、保留遮罩浓度与设置窗自身独立雾化，不改全局雾化。
  settingsMaskBlur: false,
  glassColor: GLASS_COLOR_DEFAULTS,
  //   面板开关「深色单独设置」（玻璃色那一行）。与 themeDarkSeparate 同构 ——
  //   关 = 只给一个色（写进两套），**仅影响面板**，不改存储形态（内部永远是一对）。
  glassDarkSeparate: false,
  glassSettingsCardsClear: false,
  //   设置窗底色 / 遮罩独立开关。DEFAULTS 与作者预设均为关；只在液态玻璃接管设置页且
  //   逐面策略为「自动」时生效（「保留原生」档不画该行）。
  glassSettingsWindowClear: false,
  glassFidelity: 100,
  // Experimental refraction is opt-in: existing users keep their native glass.
  glassOptics: false,
  // Sparse overrides: absent surfaces follow the global switch.
  glassOpticsSurfaces: {},
  // - 追光：形状 / 大小 / 亮度。DEFAULTS 与作者预设新装均为横向椭圆 @100% 亮度，
  //   老用户升级后观感不变。亮度 0 = 不画光圈，同时运行时**停止写坐标**
  //   （pointermove 不再调度 rAF）—— 这一档就是"嫌动态效果费电/分心"时要的那个开关。
  glassGlareShape: 'wide',
  glassGlareScale: 100,
  glassGlareBrightness: 100,
  // - glassSheenStrength：镜面高光（釉光）强度 in % (0–100, step 5), DEFAULTS 与作者预设新装均为 100 = 现状。
  //   玻璃面板顶上那道白色镜面渐变由两组变量给出：主块三档（--we-panel-sheen-a/b/c）
  //   与侧栏由透明度派生的那一路（--we-sidebar-sheen）。0 = 两组全部归零，
  //   只保留底与霜；100 = 与接线前逐值相同。Plumbing: glass-layer.js 写
  //   --we-sheen-scale (0–1)，glass-css.js 把主块三档乘上它，glass.js 在侧栏派生档的
  //   写入点乘同一个变量 ⇒ 一个旋钮管全部釉光。
  glassSheenStrength: 100,
  // - textShadow：正文文字阴影（开关，DEFAULTS 与作者预设新装均为关）。关时客户端一条规则都不生成 ⇒ 与接线前
  //   逐字节一致；开时 src/font/apply.js 建 <style id="we-text-shadow"> 写固定三层（只压对话正文，
  //   代码块 / 表格 / 气泡 / 输入卡让回 none）。与 fontCustom 解耦：关掉字体自定义仍生效。
  textShadow: false,
  chatGlassFidelity: 100,
  // - extraGlassSelectors: 额外补雾化的 CSS 选择器清单（逗号 / 换行分隔，DEFAULTS 与作者预设新装均为空串）。
  //   空串就是"关"：客户端一条规则都不生成 ⇒ 与今天逐字节一致。消毒见
  //   sanitizeExtraGlassSelectors（白名单 + 限条数 + 限长）。
  extraGlassSelectors: "",
  // - capsuleBlur：文字胶囊一族的雾化半径（px，0–60；DEFAULTS 8，作者预设新装 6）。胶囊 = 新会话 /
  //   「加载更早历史」「回到底部」导航按钮（消费 --we-inline-code-blur 的
  //   那批面，全部挂在 data-we-thinking-glass 门下）。行内代码胶囊**不再**吃霜：
  //   它自带 backdrop-filter 载体会把壁纸重采样一遍（宽胶囊里变成糊条），故只留雾底。
  //   兜底值（无生产者、无设置键 ⇒ 用户实测"调不了"，故接成旋钮）；
  //   DEFAULTS 的 8 = 原观感逐位不变（回退 / 重置基线）。刻度与模糊类同一把（D2：0–60px）。
  capsuleBlur: 8,
  // - capsuleColor：胶囊族雾底的釉色（#rrggbb，DEFAULTS 与作者预设新装均为白 = 原观感）。胶囊 = 行内代码 /
  //   新会话 / 导航按钮 / 聊天滚动条拇指（消费 --we-capsule-tint-rgb 的那批面）。
  //   宿主原样是写死的 10% 白（--we-inline-code-alpha 管浓度、无色相旋钮）；
  //   接成旋钮后浓度档不变（0.10），只放色相 —— 与思考玻璃同族，滑杆/色板只在
  //   该开关打开时渲染。刻意**不过** weClampSurfaceColor：10% 雾底不是正文面，
  //   不参与可读性下限（钳了反而改变原观感）。
  capsuleColor: '#ffffff',
  // 左侧栏液态玻璃（DEFAULTS 基线关；作者预设新装开）：原生**左栏**（会话列表 / 工作区那一列）在壁纸下本来就
  // 是"透明的洞"—— --dsw-specific-sidebar-fill 被本插件置 transparent，那一列因此
  // 直接透出**原样**壁纸，既没有霜也没有本套玻璃参数。打开后左栏拿到与其余面板
  // **同一张配方表**：玻璃颜色 @ 玻璃透明度 压在可读性下限之上 + 雾化（--we-blur）
  // + 边框（--dsw-alias-border-l3 那条竖分割线）+ 配色（accent 高亮映射，作用于
  // 选中/悬停行、徽标与焦点环）。关闭 = 今天的样子，逐字节不变。
  // ⚠️ 与 sidebarGlass（dsh-better-sidebar 那套「侧栏液态玻璃」）的分工：
  //    那个管第三方侧栏插件自己的面板（DEFAULTS 与作者预设新装均**跟随全局**，见 sidebarFollowGlobal；
  //    关掉跟随才有自己的一套独立旋钮）；本键只管**宿主原生左栏**，始终只跟随
  //    「主题 / 细节」两节里的全局参数。⇒ 跟随态下两侧栏是同一条配方。
  leftSidebarGlass: false,
  // ── 侧边栏四角圆角 / 直角（外观 → 侧边栏圆角）──────────────────────────────
  // 左右两条侧栏各自一套：**统一档**（'native' 跟随宿主 / 6px / 12px / 20px）+ 四角
  // **单独开关**（true = 这一角强制直角 0px，覆盖统一档）。
  // ⚠️ 宿主原生左栏与右栏面板都**不带圆角**（.pI_x6G_sidebarCol 只有底色与右分割线，
  //    右栏面板的圆角长在内部 pane 上）⇒「圆角」必须靠统一档给一个 px 值才看得见；
  //    「直角」是**覆盖**用的那一半（把某一角从统一值按回 0）。
  // ⚠️ DEFAULTS 与作者预设新装均为 **作者的定妆形**：两侧统一 20px，四角各自成对角形 ——
  //    左栏「外直内圆」（左上 / 左下直角，右上 / 右下圆角）、右栏镜像「外圆内直」
  //    （左上 / 左下圆角，右上 / 右下直角）。想回到"一点都不动"就选「跟随原生」。
  leftSidebarCornerRadius: '20',
  leftSidebarSquareTL: true,
  leftSidebarSquareTR: false,
  leftSidebarSquareBR: false,
  leftSidebarSquareBL: true,
  rightSidebarCornerRadius: '20',
  rightSidebarSquareTL: false,
  rightSidebarSquareTR: true,
  rightSidebarSquareBR: true,
  rightSidebarSquareBL: false,
  // 标题栏液态玻璃（DEFAULTS 与作者预设均为关）：壳层顶栏（AppFrame 那个 grid 容器，锚点是
  // `div[class*="pI_x6G_frame"]` 这个**构建哈希子串**；不要用 `.dshDesktopFrameTitlebar` ——它在
  // 当前 app.asar 命中 0 次）是本插件**唯一刻意留成不透明**的面 —— 外壳画布被清成 transparent
  // （否则整片盖住壁纸，见 styles.js 的「外壳画布底」注释），而标题栏那条不透明底必须保留，
  // 否则标题栏文字直接压在壁纸上。打开后这一层改吃**与其余面板同一张配方表**，且与左侧栏
  // 那条**逐条同形**（同一组釉层变量、同一条可读性下限、同一条玻璃色）：玻璃颜色 @
  // 玻璃透明度 压在可读性下限之上 + 雾化（`--we-titlebar-blur`）+ 釉光（**不画**底分割线）。
  // 关闭 = 逐字节回到今天的样子。⚠️ 与 leftSidebarGlass 同为**乙类**（关 = 恢复壳层那条
  // 不透明底），而非"关 = 回到原生不透明纯色块"的甲类子项 ⇒ 它的独立配置挂在**本开关**
  // 下面（panelOff）。
  titlebarGlass: false,
  // 思考块液态玻璃（DEFAULTS 与作者预设新装均为关）：宿主推理面与轮次触发回执在壁纸下会画出不透明黑底，
  // 全玻璃模式下显得割裂。基线关 = 保持黑底方便阅读（作者口径）；打开后
  // 轮次触发回执磨砂、VCP 推理面透明，跟会话玻璃对齐。
  // ⚠️ 它与 thinkingNative 是**三挡开关的两半**：关 / 液态玻璃 /
  //    原生。两个布尔共 4 种组合，**原生挡赢** —— 门控属性在 glass-layer.js 里互斥
  //    （thinkingNative ⇒ 不挂 data-we-thinking-glass），UI 的三挡分段维持两键一致。
  //    不改成字符串枚举是为了不迁移存量布尔值与出厂预设文件（存储形状不动）。
  thinkingGlass: false,
  // 正文原生挡（「思考块液态玻璃」三挡之一，DEFAULTS 与作者预设均为关）：**只有正文内容**（消息气泡 /
  // 代码块与行内代码 / 标签 / 分段 / 引用等 markdown 家族）在正文子树（[data-chat-flow] /
  // [data-vcp-rawhtml]）内把插件令牌退回宿主原生值；**对话画布与输入框不碰**（用户二次
  // 收窄：输入对话框保留玻璃）—— 若整列原生，composerSeat 的渐变底衬会现形成"输入区黑楔"。
  // 开着时它赢过 thinkingGlass（见上）；CSS 见 glass-css.js「正文原生挡」块。
  thinkingNative: false,
  // 输入框原生挡（DEFAULTS 与作者预设均为关）：把输入卡（composer）与它读的
  // `--dsw-specific-input-major` 退回宿主原值，其余玻璃（气泡 / 侧栏 / 设置窗）不变。
  // 与 thinkingNative 的关键区别：那一挡明确「输入框保持玻璃」，这一挡只换输入框，
  // 正文不动 —— 两挡互相独立，可同时开。
  composerNative: false,
  // 代码块吸顶条原生实底（DEFAULTS 与作者预设均为关）：代码块滚动时宿主 .bannerWrap 会吸顶，本插件为它重铺
  // 玻璃底板并做滚动裁切动画（见 glass-css.js「吸顶条」块）。打开后这一条退回宿主原生：
  // 不透明底板、摘霜、停掉滚动裁切；代码块正文与其余玻璃面一字不改。
  codeBannerNative: false,
  // 代码块标题条不吸顶（DEFAULTS 与作者预设均为关）：宿主给 .bannerWrap 写死 position: sticky; top: 0。
  // 打开后把它按回 static ⇒ 标题条随代码块一起滚走、不再贴顶；外观沿用当前配方。
  codeBannerUnstick: false,
  // 开屏不接管（DEFAULTS 与作者预设均为关）：启动后先不挂页面玻璃门（data-we-glass-page 一族），
  // 让宿主开屏 / 第三方 boot 动画按原生亮度播完再上玻璃。放行条件：首次交互
  // （指针 / 键盘 / 触摸）或 GLASS_BOOT_HOLD_MAX_MS（10s）上限，任一先到即放行，
  // 之后本页生命周期内不再回退。基线关 = 与接线前逐值相同。
  glassBootHold: false,
  // 保留宿主默认表格样式，允许在液态玻璃挡单独关闭。
  tableReadability: true,
  // 对话正文在输入框上沿的底部裁切（#541，DEFAULTS 与作者预设新装均为开）：壁纸透底时宿主输入座位的渐隐
  // 遮罩失效，裁掉超出 [data-composer-seat] 顶沿的消息流，避免历史消息盖住输入卡与
  // 底栏；关闭只是撤掉这条内联 clip-path，正文可能重新滚到输入框背后。
  chatBottomClip: true,
  // 「玻璃 UI」各面的**模式**（R3b-ii：三键收成两态里的"态"之一）：
  //   · `'inherit'`（DEFAULTS 基线里**每个面都是它**）= 该面的每个参数都读**全局**键
  //   · `'custom'`                            = 读该面**自己**的键（用户显式打开「独立配置」后）
  // ⚠️ 作者预设新装把 `sidebarContent` / `conversation` 设为 `'custom'`，其余面为 `'inherit'`。
  // ⚠️ **没有** `glassOverrides`（"哪些面的哪些参数有能力读自己的值"）这个键：那个能力现在
  //    由**注册表与接线共同保证** —— 注册表的 `params` 必须逐参数等于 `glassValue(面, 参数, …)`
  //    的调用点（守卫第 ④ 组），而写出的每个按面变量必须被 CSS 真的读到（第 ⑬ 组）。
  //    手抄一张能力表 = 多一个会漂的副本（表恒空、死旋钮，都是它的教训）。
  glassMode: GLASS_MODE_DEFAULTS,
  glassSurfacePolicy: {},
  // 第三方插件表面的实底底板（DEFAULTS 与作者预设均为开 —— 现状是"透成一团"，开即修复；
  // 关掉可恢复宿主原生的半透明观感，对应用户说的「可调节或者可关闭」）。
  floaterSolidBase: true,
  // 插件市场（dsh-market）吸顶条下的内容裁切（DEFAULTS 与作者预设均为开：玻璃下不裁 ⇒ 卡片文字压在半透明的
  // 搜索/分类条上；开即修复）。marketStickyFade = 渐隐带宽度 px（0 = 硬切口，也是有效值）。
  // 门是属性在不在而不是值（见 packages/glass/src/glass.js 的写法），所以 DEFAULTS 取 true（作者预设也开）。
  marketStickyClip: true,
  marketStickyFade: 26,
  // 形状版本（R3b）：随 settings 持久化，供下一次读档时的迁移判档用。见 KINDS.settingsVersion。
  settingsVersion: SETTINGS_VERSION,
  // 子 UI 玻璃的独立值：DEFAULTS 在这里按 GLASS_CHILDREN 的 params / defaults 生成基线
  // （颜色取白釉、保真度 100；其余见登记表），供缺键 / 非法回退与重置；新装值以作者预设为准。
  // 独立值是否生效由 glassMode 决定：基线各面都是 inherit（读全局），用户显式开
  // 「独立配置」把该面设为 custom 后才读这些键；进入 custom 时的 seed 由面板从当前
  // 跟随的有效值反算（见 GLASS_ZONE_SEED），不是直接把这组 DEFAULTS 当成屏上效果。
  // ⚠️ 键名与量程由 GLASS_CHILDREN 生成（单一真源），不在这里手写。
  ...Object.fromEntries(GLASS_CHILDREN.flatMap((c) => Object.entries(c.params).map(([p, fallback]) => [
    childGlassKey(c.id, p),
    p === 'color' ? GLASS_COLOR_DEFAULT : p === 'fidelity' ? 100
      : (c.defaults && c.defaults[p] !== undefined ? c.defaults[p] : fallback),
  ]))),
  // dsh-better-sidebar 液态玻璃：与设置窗口玻璃同级的一套「细节自由」控制，
  // 独立于会话玻璃（玻璃 / 玻璃透明度）——侧栏想多透 / 多糊 / 换个底色都行：
  // - sidebarGlass：总开关，关闭后侧栏恢复原生外观（不透明 / 不模糊）；
  // - sidebarBlur：侧栏专用 backdrop 模糊半径（px，0 = 关闭毛玻璃）；
  // - sidebarAlpha：侧栏玻璃透明度（%），语义与玻璃透明度一致（越大越透）。
  //   DEFAULTS 为 60（0–100 刻度；旧 0–200 刻度的 120 经迁移减半），作者预设新装为 85。
  //   较低值让面板明显发亮（实测）：已存配置经 sanitize 只钳范围不覆盖，故两个来源分别只影响
  //   缺键/非法回退与重置基线、新装作者观感；编辑器/终端
  //   内容面有独立近不透明底色兜底，文字可读性不受影响。
  // - sidebarColor：侧栏玻璃基底色调（#rrggbb），DEFAULTS 与作者预设新装均为白色，双主题统一生效。
  sidebarGlass: true,
  // 侧栏全透明（DEFAULTS 与作者预设新装均为关）：壁纸激活时把插件画在侧栏上的那层底**整块撤掉** ——
  // 可读性下限（浅 0.45 / 深 0.59 的 color-mix 地板）、色染（--we-sidebar-tint）与釉光
  //（sheen 渐变 + 发丝高亮）全部归零，壁纸原样透出、文字直接压在壁纸上；玻璃关着时
  // 右栏那条原生不透明兜底（读插件面板色的那条）也改画 transparent。
  // 语义边界：只撤「底色层」—— 模糊 / 饱和仍由侧栏模糊与全局雾化旋钮管（想全清晰就
  // 把模糊调 0）；只在壁纸激活时生效（无壁纸时侧栏压着的是聊天界面，全透不可读）。
  // 基线关 = 可读性下限照旧兜底（最坏壁纸像素下正文 ≥4.5:1 的判据只对基线态负责 ——
  // 这是 issue 里用户明确要求「主动放弃下限换全透」的显式开关，不是改基线行为）。
  sidebarFullClear: false,
  // 侧栏玻璃**跟随全局**（DEFAULTS 与作者预设新装均为开）：打开时上面那三个旋钮不生效，侧栏的模糊 / 透明度 /
  // 底色全部取自全局玻璃三件套（玻璃模糊 --we-blur、玻璃透明度 --we-glass-alpha、
  // 玻璃颜色经按主题钳制后的 --we-follow-tint）——于是侧栏与原生左栏、与其余面板
  // 走的是**同一条配方**（两侧栏不一致的现场：左栏中性 63% / 10px，右栏青色 76% / 37px）。
  // 关闭后恢复下面那套独立旋钮（想给侧栏单独换色 / 加糊的用法仍然在）。
  sidebarFollowGlobal: true,
  sidebarBlur: 16,
  sidebarAlpha: 60,
  sidebarColor: "#ffffff",
  // 内容面（编辑器/终端）近不透明玻璃底的细调——既有固定调色板（语法高亮/
  // ANSI）为不透明底设计，全透明毛玻璃下注释灰不可读，全不透明又失去玻璃感：
  // - sidebarContentAlpha：内容面透明度（%），越大越透（映射到底色不透明度
  //   100%→20%；DEFAULTS 为 38 ≈ 70% 不透明，作者预设新装为 20 ≈ 84% 不透明；
  //   亮/暗主题实测显示均合理，玻璃感与注释可读性平衡）；
  // - sidebarContentColor：内容面底色（#rrggbb），空 = 跟随主题面板色
  //   (--dsw-alias-bg-layer-1)，选定后双主题统一使用该色。
  sidebarContentAlpha: 38,
  sidebarContentColor: "",
  // Persisted: show the top floating pull-cord mascot (DEFAULTS 与作者预设均为开启；用户仍可在设置里关闭).
  ropeShown: true,
  // 右侧栏开始页入口 / 低版本抽屉 / 呼出快捷键总开关：DEFAULTS 与作者预设均为开启。
  // 显式存过的 true/false 原样保留；关闭只撤下开始页「壁纸引擎」入口卡与快捷键，
  // 官方右侧栏仍可由拉绳等交互呼出，不删 QuickPanel 状态。
  sidebarUiEnabled: true,
  // Persisted: which mascot artwork + how big. ropeForm ∈ ROPE_FORM_VALUES（见本文件顶部；
  // DEFAULTS 与作者预设新装值均为 `deepseek` —— 上游口径：刚下载、没改过任何配置的人看见的就是它）;
  // ropeScale multiplies the form's base box (0.5×–2.5×).
  ropeForm: "deepseek",
  ropeScale: 1,
  // Persisted "what's new" notice: the last version the user dismissed. Stored
  // with the other settings (host file, port-independent) so it survives DSH
  // Desktop's random --port restarts and never re-shows after being closed.
  noticeSeen: "",
  // 预设首次应用的引导是否已被「不再提示」永久关掉（"1" = 关）。
  // 与 noticeSeen 同一个理由住设置里（宿主文件、与端口无关），而不是 localStorage：
  // DSH 以 --port 0 起服务，换 origin 就丢，用户下次启动又被拦一次。
  // ⚠️ 必须同时在 PRESET_EXCLUDED_KEYS 里 —— 否则作者预设的整机快照会把它带过去。
  presetGuideDismissed: "",
  // ── 字体自定义（精简回归版）：仅字体颜色 / 字重 / 字体族 ──
  // - fontCustom：总开关。关闭 = 全部恢复 dsh 原生字体外观（清空注入的变量与
  //   样式表，即「恢复默认」）；开启后下方三项才生效。DEFAULTS 关闭（全局
  //   染色的开箱观感不佳，基线不给用户任何覆盖）；新装作者预设 factory-author 则显式开启。
  // - fontColor / fontWeight / fontFamily：应用范围与报错红字保护见
  //   applyFontStyles()（<style id="we-font-patch">）。
  fontCustom: false,
  // 场景壁纸静态帧生成档位记忆：{ [wallpaperId]: 0 或 4 }（出图来源）。
  // 档位进入 scene-frame 请求的 ?v= 参数与宿主缓存键，各档互不覆盖。
  frameVariants: {},
  // 场景实时渲染失败记忆：{ [wallpaperId]: true }。心跳判定失败（首帧超时/
  // 运行期失联）后写入，该壁纸此后走降级链（sceneVideo → 出图来源）；「场景实时渲染」开关重开时
  // 清空全部（显式重试入口）。
  sceneLiveFailures: {},
  // 自定义画面（截屏导入）状态记忆：{ [wallpaperId]: true }。
  customFrames: {},
  // 输入光标颜色（空 = 跟随 dsh 原生）：壁纸透过玻璃输入框直贴光标，
  // 光标色与壁纸相近时会「隐形」。caret-color 经独立 <style id="we-caret-patch">
  // 以 !important 注入 textarea / input / contenteditable，与字体自定义
  // （fontCustom）互不依赖 —— 只想要光标可见时无需打开全局字体染色。
  caretColor: "",
  // ── 全局 UI 配色：把散在宿主界面里的"蓝色元素"并入配色调色板 ──
  // 用户的原始症状："我给你的图片里这些蓝色的东西也要加入配色修改"。
  // **根因（在宿主产物里实证，不是推断）**：这几处读的令牌本插件此前**一处都没改过**
  // （`--dsw-alias-button-info-fill` / `--dsw-alias-link` / `--dsw-alias-label-deep-diving`
  // 各 0 处），而 `--dsw-alias-state-business-primary` 虽有 3 处，却只在**对话框 / 左右栏**
  // 作用域内 —— 主会话区不在其中 ⇒ 用户无论怎么选配色，那几处都不动。
  // 令牌 → 宿主消费者（实测自 DSH 产物 CSS）：
  //   · 发送键            `--dsw-alias-button-info-fill`（dsh-client-ui-conversation 的输入区主按钮）
  //   · 链接文字          `--dsw-alias-link`
  //   · `</>` 文件图标    `--dsw-alias-link`（dsh-client-ui-deliverables 的 fileIcon —— 与上一条**同令牌**）
  //   · 会话页签 + 下划线 `--dsw-alias-state-business-primary`（tabActive 与它的 :after）
  //   · 深度求索状态文字  `--dsw-alias-label-deep-diving`（+ `-shimmer` 微光伴生）
  // ⚠️ 链接与文件图标**共用一个令牌** ⇒ 要分别可调**必须**作用域覆盖，不能只改令牌
  //    （改一次两个一起变）。作用域一律用宿主自带的 `data-` 锚点（`[data-composer-card]` /
  //    `[data-chat-flow]` / `[data-presented-file]` / `[data-conversation-header]`）——
  //    本仓纪律：**不猜 CSS 模块哈希**。
  // ⚠️ 空串 = 跟随「全局配色」（accent）⇒ 打开自定义那一刻**观感零变化**，随后逐项微调；
  //    关掉自定义即整批回到 accent，非破坏性（不改写已设的自定义值）。
  uiColorCustom: false,
  uiColorSend: "",
  uiColorLink: "",
  uiColorFileIcon: "",
  uiColorTab: "",
  uiColorDeepDiving: "",
  // ── 壁纸音轨（壁纸引擎视频自带的声音）────────────────────────────────
  // 音量 0–1，0 = 静音。原版把视频壁纸一律 muted，这里把静音变成「音量 0」
  // 这一特例，并补上一个可记忆的总开关。
  videoVolume: 0,
  // 音轨总开关：false = 静音但保留 videoVolume 数值（关掉再打开能恢复原音量）。
  videoAudioEnabled: true,
  // 角色色（F1）：内部**始终**存 {light,dark} 两套，缺一即丢该角色。
  themeColors: {},
  themeDarkSeparate: false,
  /** 三态主题模式：'light'（浅色）| 'dark'（深色）| 'glass'（液态玻璃；DEFAULTS 与作者预设新装均为玻璃态）。 */
  themeMode: 'glass',
  /** 跟随系统深浅：开启后按系统（Windows 应用深浅色）在浅色与深色之间自动切换；玻璃态不参与。 */
  themeFollowSystem: false,
  /**
   * #632 与第三方皮肤中心共存（默认开）：皮肤在台上（html[data-dsh-skin]）时暂停本插件的
   * 主题接管 —— 不写主题模式 / 全局 UI 配色令牌、不切换宿主 theme id。仅影响主题层；
   * 没有这类皮肤插件时（标记不存在）本开关不改变任何呈现，壁纸 / 玻璃 / 字体仍按原路径。
   */
  skinThemeCoexist: true,
  /** 六大主题基底：浅色/深色/玻璃全模式实时生效，'pure' = 纯净官方（DEFAULTS 与作者预设新装均为它）。 */
  glassThemeBase: 'pure',
  /**
   * 玻璃主题的明暗档：'dark'（DEFAULTS 与作者预设新装均为它，深色底 + 浅字）| 'light'（浅色底 + 深字）
   * | 'auto'（跟随宿主浅/深偏好，宿主偏好是「跟随系统」时按系统外观）。
   * 入口在「外观 → 主题模式 → 高级」折叠里（只在玻璃主题下可见）—— 浅色玻璃在亮壁纸上可读性
   * 明显下降，所以不摆到台面；切到浅/深主题时整段隐藏，取值保留。
   * **谁会拿到 'auto'**（两条通道）：
   *   ① 旧版存档缺这个键 ⇒ 迁移补 'auto'（`migrateSettings`，把浅色观感还回来）；
   *   ② 旧预设缺这个键 ⇒ 消毒补 'auto'（`sanitizePresetValues`）。
   * DEFAULTS 保持 'dark'；作者预设新装也为 dark。
   */
  glassScheme: 'dark',
  /** Beta 功能：切换为 Prismux 内圆角设计语言（居中内嵌圆角画窗 + 连续外框）。 */
  glassInnerCornersBeta: false,
  /** Beta 子功能：将输入框下方的状态统计条纳入 Beta 底部连续玻璃外框（DEFAULTS 与作者预设均为开，仅在开启 Beta 内圆角时生效）。 */
  glassBetaStatusDock: true,
  /** 鲸跃开机动画：显式 opt-in。默认关闭，缺失该键的旧存档也按关闭处理；关闭后不再自动播放，样式、缩略图与预览控件一并隐藏，重新开启后恢复。 */
  bootAnimationEnabled: false,
  bootAnimationStyle: 'ink',
  /** 思考态动图定制（0 Token 纯宿主层）：总开关（DEFAULTS 与作者预设均为开，关 = 保持 DSH 原生思考态）/ 来源 / 尺寸 / 像素锐利 / 文件名 / 压缩摘要。 */
  thinkingIndicatorEnabled: true,
  thinkingIndicatorMode: 'default',
  thinkingIndicatorSize: 36,
  thinkingIndicatorPixelCrisp: false,
  thinkingIndicatorFile: '',
  thinkingIndicatorMeta: '',
  // 排版偏移（F2）：{ 角色: px }；空 = 完全不接管排版。
  themeSize: {},
  // 角色字重（G4）：{ 角色: 100–900 }；空 = 官方字重。
  themeWeight: {},
  // 角色字族（G4）：{ 角色: 族键 }；空 = 官方字族。
  themeFamily: {},
  // **全局字族**（本机字体 / 内置族的"默认字体"）：空 = 跟随 DSH。
  // 它是**默认**而不是强制：角色级（themeFamily）与组件级（componentFonts）仍可单独覆盖
  // —— DSH 的字族层次（标题/正文/代码/表格）不会被一个全局值压平。
  globalFamily: '',
  // 组件级字体（G3/G4）：{ 组件前缀: { size?, weight?, family? } }；空 = 全部官方值。
  // `family` 自本版起存**族键**（内置键或 `sys:` 键）；F3 之前存的是 CSS 栈，仍照旧可用
  // （解析侧两条都认，见 src/client.js 的 fontFamilyStack）—— 老字体集不必迁移。
  componentFonts: {},
  // 面板视图开关（G4「高级字体设置」子分支）：defaults-only ⇒ 不进白名单、不持久化。
  fontAdvanced: false,
  // 面板视图开关（与「字体集」子分支同款）：defaults-only。
  fontSetOpen: false,
  // 面板视图开关（F2「只看改过的」）：defaults-only ⇒ 不进白名单、不持久化。
  // DEFAULTS_ONLY 为 true（面板初始化起点）：排版角色表有十几行，多数用户只改其中两三行 —— 一进来就铺满全表，反而看不出
  // "我到底改了哪些"。筛完是空的时候面板有专门一行提示（不是"表格坏了"）。
  themeTypeOnly: true,
  // ── 「扩展」页签 · 点击效果与拖尾效果（第二个扩展模块）────────────────────────
  // 两种"跟随光标"的光效（屏上表现由 packages/fx/src/fx-layer.js 画，参数控件在「扩展」页签的该模块
  // 岛里）：点击时在落点炸开一圈涟漪 / 一簇星火，光标划过时留下一条会自行淡完的拖尾。
  // 整层是 body 级固定浮层、画在暗化层之上、界面之下，且 `pointer-events: none` —— 它只是
  // 装饰，不接管任何输入（点击仍落在原来的控件上）。
  // ── 「扩展」页签 · 性能监控（第四个扩展模块，重做）──────────────
  // 只在「扩展」页签里按需挂采样器：关着时不挂任何定时器 / rAF，也不轮询宿主。
  perfEnabled: false,      // 模块总开关（DEFAULTS 与作者预设均为关：采样本身有开销，用户要才开）
  perfFloat: false,        // 桌面悬浮窗（只在 perfEnabled 开着时有意义；位置另存 localStorage）
  fxEnabled: false,        // 模块总开关（DEFAULTS 与作者预设均为关：它只在"有人动光标"时才看得见）
  fxClick: true,           // 点击效果（子开关：关掉只留拖尾）
  fxClickStyle: 'ripple',  // 点击样式，见 FX_CLICK_STYLE_VALUES
  fxClickSize: 140,        // 点击效果的半径（px）：涟漪扩到多远 / 星火飞多远
  fxClickGlow: 60,         // 点击效果的光晕（%，0 = 只留干净的圆环与亮点）
  fxTrail: true,           // 拖尾效果（子开关：关掉只留点击）
  fxTrailStyle: 'comet',   // 拖尾样式，见 FX_TRAIL_STYLE_VALUES
  fxTrailLength: 420,      // 拖尾的记忆时长（ms）—— 光标停住后轨迹在这段时间里淡完
  fxTrailWidth: 3,         // 拖尾粗细（px）
  fxTrailGlow: 60,         // 拖尾的光晕（%）
  fxOpacity: 85,           // 整层不透明度（%）
  fxBlend: 'screen',       // 与壁纸的混合模式，见 FX_BLEND_VALUES（DEFAULTS 与作者预设新装均为滤色 = 发光叠加）
  fxColorMode: 'accent',   // 配色档，见 FX_COLOR_MODE_VALUES
  fxColor: '#4f8cff',      // 自定义颜色（只在 fxColorMode 为 custom 时生效）

  // ── 「扩展」页签 · 3D 效果（第三个扩展模块）──────────────────────────────────
  // 光标移动时，把**壁纸层与吉祥物**按"关于屏幕中心对称"的方向挪一小段
  // （视差纵深）：壁纸与吉祥物反向走、**界面整块与壁纸同向走**（同向/反向只差一个符号，
  // 见 parallax-layer 的 PARALLAX_UI_SIGN）。屏上表现由 packages/parallax/src/parallax-layer.js 每帧把算完的
  // 位移直接写进那几个元素自己的独立属性 translate（自定义属性一个都不写，理由见该文件头，
  // 屏上一条 CSS 规则都不加）；参数控件在「扩展」页签的该模块岛里。
  // 缓动距离的单位是**最长对角线的百分比**：光标**贴到屏幕角上**（偏离中心
  // 半条对角线）时，该层的位移恰好 = pct% × 对角线 —— 旧口径"走完一整条对角线时挪 pct%"
  // 少一个 ×2，已随距离改口径一并退役（见 parallax-layer 文件头的推导）。方向常量见
  // parallax-layer 的 PARALLAX_DIRECTION（壁纸 / 吉祥物，反向）与 PARALLAX_UI_SIGN（界面组，与壁纸同向）。
  parallaxEnabled: false,  // 模块总开关（DEFAULTS 与作者预设均为关：它只在"有人动光标"时才看得见）
  parallaxBg: 1,           // 壁纸层的缓动距离（% 对角线，DEFAULTS 与作者预设新装均为 1）—— 壁纸同时放大 1+pct/50 以免露边（补边 = 两侧最大位移）
  parallaxMascot: true,    // 吉祥物挂件是否跟着挪（与壁纸同一个距离；DEFAULTS 与作者预设均为开）
  parallaxUi: false,       // 界面整块是否跟着挪（文字与玻璃一起动；DEFAULTS 与作者预设均为关 —— 它动的是真实界面）
  // 插件前端那一整块的开关（用户诉求 m03549："把插件前端也单独归类加开关"；裁决 = **独立开关、DEFAULTS 与作者预设新装均关**）：
  // 它**不依赖** parallaxUi（两件事互不牵连：只开这个也能让插件组动，反之亦然），关的理由与
  // parallaxUi 同一条 —— 它挪的是真实界面，而且是别的插件画出来的界面。
  parallaxPlugin: false,   // 别的插件注册进来的前端元素组是否参与缓动（DEFAULTS 与作者预设均为关）
  // 四个区域各自的最大缓动距离（用户裁决 m02697-①/③：**每块自己就是绝对距离**，不再有总倍率；
  // 单位与壁纸同一个 —— 光标在屏幕角上时，这一块挪 pct% 个最长对角线）。滑杆域/分度仍是
  // 0..10% / 0.1%（用户裁决 m02848 的前半条），**DEFAULTS 与作者预设新装值**则是用户实际调好的那一组（用户诉求 m04159：
  // 「修改原生前端在开启时的默认值」⇒ 会话文本区 1.2 / 输入卡片 1.8 / 侧栏 1.6 / 用户气泡 1.4：
  // 输入卡片最靠前、侧栏居中、气泡只比文本区多一点点）；**0 = 这一块完全不缓动**。
  // 左栏那一档还有一条机制上的差别：它不改 translate，改相对定位偏移（见 parallax-layer 文件头 ②）。
  parallaxUiChatDepth: 1.2,      // 会话文本区（含里面的用户气泡的基准），DEFAULTS / 作者预设新装 1.2%
  parallaxUiComposerDepth: 1.8,  // 输入卡片（最近的一层 ⇒ 走得最远），DEFAULTS / 作者预设新装 1.8%
  parallaxUiSidebarDepth: 1.6,   // 左侧栏，DEFAULTS / 作者预设新装 1.6%
  parallaxUiBubbleDepth: 1.4,    // 用户气泡：在会话文本区之上**再叠**一档，DEFAULTS / 作者预设新装 1.4%
  // 别的插件注册的前端元素组（用户裁决 m02697-②/③）：**槽键 → 最大缓动距离（% 对角线）**。
  // ⚠️ 整张表只在 parallaxPlugin 开着时才算数（用户诉求 m03549：这一块有自己独立的开关）——
  // 开关关着时层一个插件组都不认（面板也不画行），表里的值原样留着、开关一开就照旧生效。
  // 缺键 = 按 PARALLAX_PLUGIN_DEFAULT（1%）算（用户裁决 m02848：缺省距离与原生区域相近）；值为 0 = 这一组
  // 完全不缓动。哪些槽键会出现由运行期发现决定（见 parallax-layer 的 parallaxDiscoveredGroups）—— 面板只为
  // "发现到的组"画行 ⇒ 旧档里留下的孤儿键不参与屏上表现。
  parallaxPluginDepths: {},
  parallaxSmooth: 85,      // 缓动平滑（%）：0 = 立刻跟手，越大越柔和（跟得越慢）

  // ── 壁纸层取景：位置 + 缩放（对齐 WE 的「水平 / 垂直 / 缩放」）──────────────
  // WE 的壁纸属性面板里那三项（对齐方式 = 自由 时的 水平 / 垂直 / 缩放）是**引擎内置**
  // 属性，存在 WE 自己的 `config.json`（`<user>.wproperties.<壁纸路径>.MonitorN.
  // {alignmentx,alignmenty,alignmentz}`），**不在** `project.json` ⇒ 本插件的
  // 「壁纸属性」面板（只读 `general.properties`）看不到它们，场景层的适配也只有
  // cover / contain / center / fill（见 SCENE_LIVE_FIT）⇒ 用户只能在这里重设一遍。
  // 刻度与 WE 那三条滑条**同量程**，便于对拷：
  //   layerPositionX / layerPositionY —— 0..100，50 = 居中；整屏百分比偏移，
  //     100 → 层自身尺寸的 +25%（层即视口，所以就是"整屏的 1/4"）。
  //   layerScale —— 50..150，100 = 原大小（95 = 缩到 95%，四周露出页面底色）。
  // 应用方式是 `.we-layer` 上的**独立属性** translate / scale（不是 transform，见
  // styles.js 的层位置段），值由 effects.js 的 applyEffects 写变量。
  layerPositionX: 50,
  layerPositionY: 50,
  layerScale: 100,

  // ── 「扩展」页签 · 自定义会话头像（第一个扩展模块）────────────────────────────
  // 会话双方各一张头像（DEFAULTS **关**；新装作者预设 factory-author 为开）：开启后消息左右分列 —— 你的消息在右、头像在右，
  // 助手的消息在左、头像在左，像好友之间互相发消息。图不由设置携带（见 AVATAR_FILE_RE
  // 上方的注释）：`avatarUserImage` / `avatarAiImage` 是宿主头像目录里的**文件名**，
  // 空串 = 这一方还没导入过图片（界面画内置的默认头像）。
  avatarEnabled: false,      // 模块总开关（DEFAULTS 关；新装作者预设开。它改的是会话界面的排布）
  avatarSize: 40,            // 头像边长（px），见 AVATAR_SIZE_MIN/MAX
  avatarRadius: 100,         // 圆角强度（%，100 = 正圆），见 AVATAR_RADIUS_MIN/MAX
  avatarAiRepeatRows: 6,     // 助手头像再出现的间隔（可见流条目数），见 AVATAR_AI_REPEAT_*
  // 助手回复气泡（「扩展」页签模块）：DEFAULTS 与作者预设新装均为关 —— 打开后给助手正文垫一层随内容收缩的气泡。
  // 只在有壁纸时生效（没有壁纸时宿主本来就是实底）。下列参数只在开关打开后参与绘制：
  //   · 颜色**跟随玻璃**（--we-panel-color），勾「自定义背景色」才用 assistantBubbleColor；
  //   · 雾化 0 = 只垫底色、最省合成；
  //   · 圆角 18px、左下角（尾巴）7px；内边距 14×18；边框与阴影开；
  //   · 最大宽度 0 = 跟随内容列（640 + 40 = 680 − 32），>0 = 固定 px。
  assistantBubbleEnabled: false,
  assistantBubbleCustomColor: false,
  assistantBubbleColor: '#ffffff',
  assistantBubbleOpacity: 58,       // 背景不透明度（%）
  assistantBubbleBlur: 0,           // 背景雾化（px）
  assistantBubbleRadius: 18,        // 圆角（px），四角统一
  assistantBubbleTailRadius: 7,     // 左下角（尾巴）圆角（px）
  assistantBubblePadY: 14,          // 内边距（上下，px）
  assistantBubblePadX: 18,          // 内边距（左右，px）
  assistantBubbleBorder: true,      // 边框
  assistantBubbleShadow: true,      // 阴影
  assistantBubbleMaxWidth: 0,       // 0 = 跟随内容列；>0 = 固定 px
  avatarUserImage: '',       // 「我」的头像文件名（空 = 用内置默认头像）
  avatarAiImage: '',         // 「助手」的头像文件名（空 = 用内置默认头像）
  // 按模型的助手头像（DEFAULTS 为 false，也是新装值；排除键）：给每个模型各配一张脸，切模型即换脸；没配的模型用它（全局那张）。
  // 用户侧不参与（这一族只覆盖助手那一侧）。键是 `<provider>/<model>`，值是 MODEL_AVATAR_FILE_RE 形状的文件名。
  avatarModelEnabled: false,
  avatarModelImages: {},

  // ── 「扩展」页签 · 聊天吉祥物的自定义立绘 ───────────────────────────────────
  // 空 = 用「吉祥物形态」选的内置立绘；非空 = 主页面那只吉祥物改用这张图
  //（形态卡片此时禁用，清除后恢复可选 —— 见 src/panel-tabs.js 的吉祥物节）。
  mascotImage: '',           // 立绘文件名（宿主数据目录 mascot/ 下，空 = 内置）
  mascotImageBox: '',        // 显示盒 `<宽>x<高>`（导入时算好；空 = 盒缺省，回落内置尺寸）

  // ── 皮肤中心互操作的**落盘记忆**（无界面；enter / exit 自动写，不进任何页签）────
  // 让路态要能跨重启：enterSkinYield 把"退场前的壁纸与轮播开关"落盘（盘上同时记着
  // 清空后的现状），认领与启动复位靠它把选择放回来 —— 否则重启一次模块记忆就丢、
  // 之后退皮肤永远放不回来（审查 P3）。空串 / false = 没有待恢复的选择。
  skinYieldRestoreId: '',          // 让路前的壁纸 id（str 档，与壁纸 id 同一口径）
  skinYieldRestoreRotation: false, // 让路前的轮播开关
};

// 只做缺省 / 初始化值、既不 sanitize 也不持久化的键（纯展示态字段）。
const DEFAULTS_ONLY = ['rotationInterval', 'sceneFrameUrl', 'themeTypeOnly', 'fontAdvanced', 'fontSetOpen'];
/**
 * `DEFAULTS_ONLY` 那几个键的 DEFAULTS 基线值（只用于面板初始化，不进预设）。
 *
 * **为什么必须单独给一份**：它们不在持久化白名单里 ⇒ 客户端的 `readPersisted()` **不提供**它们、
 * 缓存里也没有 ⇒ 若初始化时不显式铺一层，`selection.<key>` 就是 `undefined`。DEFAULTS 里值为 `false` 的
 * 键（`fontAdvanced` / `fontSetOpen`）靠"undefined 也假"侥幸正确，**值为 `true` 的键（如
 * `themeTypeOnly`）会静默失效** —— 代码声称开、界面上却是关的。
 */
function panelDefaults() {
  const out = {};
  for (const key of DEFAULTS_ONLY) out[key] = DEFAULTS[key];
  return out;
}
// 客户端独占：客户端会写进 localStorage，但**宿主不收**（设备本地记忆）。
const CLIENT_ONLY = ['frameVariants', 'customFrames'];

/**
 * 每个键的校验元数据。kind 的语义：
 *   num       数值钳制（min/max 可为字面量或常量名）；越界/非数 → DEFAULTS 该键值
 *   enum      白名单取值；不在表内 → DEFAULTS 该键值
 *   bool      只接受真布尔值；缺键或非布尔 → `DEFAULTS` 中该键的值
 *   const     固定为 DEFAULTS 该键值：忽略存储与输入（**常开键**——UI 无开关、行为常开，
 *             老配置里的关闭值在读取那一刻被 DEFAULTS 值取代；键仍留在白名单里，
 *             因为运行时两侧还要读它，serialize 也照常带它）
 *   hex       `#rrggbb`（大小写不敏感）；不合法 → DEFAULTS 该键值
 *   str       非字符串 → DEFAULTS 该键值
 *   strArray  数组 → 只留非空字符串
 *   map       普通对象 → 浅拷贝（非对象/数组 → {}）
 *   props     壁纸属性：只收标量值 + 字符串长度上限（宿主原有的严格口径，两侧统一）
 *   failures  实时渲染失败记忆：值只收 true | 'timeout' | 'stall'
 *   groups    轮播列表：逐组规范化（name/interval/order/wallpaperIds）
 *
 * ⚠️ 这张表同时是**字体集**的 kind 表：F3 的七个字体键（`FONTSET_KEYS`）也在这里 ——
 * 它们**不在** settings 的持久化白名单里（见 `sanitizeFromSchema` / `serializeSettings`），
 * 但 `sanitizeFontset` 按这张表消毒，两处因此共用一条路径。
 */
const KINDS = {
  id: { kind: 'str' },
  scrim: { kind: 'num', min: 0, max: 1 },
  border: { kind: 'num', min: 0, max: 1 },
  blur: { kind: 'num', min: 0, max: 60 },
  wallpaperBlur: { kind: 'num', min: 0, max: 60 },
  backgroundBrightness: { kind: 'num', min: 40, max: 160 },
  backgroundContrast: { kind: 'num', min: 40, max: 200 },
  backgroundSaturate: { kind: 'num', min: 0, max: 200 },
  wallpaperOpacity: { kind: 'num', min: 0, max: 90 },
  chatVeil: { kind: 'num', min: 0, max: 90 },
  switchTransition: { kind: 'enum', values: SWITCH_TRANSITION_VALUES },
  switchTransitionDir: { kind: 'enum', values: SWITCH_DIRS },
  switchTransitionSpeed: { kind: 'enum', values: SWITCH_SPEED_VALUES },
  rotationEnabled: { kind: 'bool' },
  // 图内过场秒数：0 = 跟随壁纸（WE 预设），上限 1 小时。
  pictureSlideSeconds: { kind: 'num', min: 0, max: 3600 },
  // 轮播实时覆盖：0 = 跟随列表预设；上限与 rotationInterval 同域。
  rotationLiveInterval: { kind: 'num', min: 0, max: 1440 },
  rotationGroupId: { kind: 'str' },
  rotationGroups: { kind: 'groups' },
  rotationSeeded: { kind: 'bool' },
  hiddenIds: { kind: 'strArray' },
  workshopSort: { kind: 'str' },
  workshopQuery: { kind: 'str' },
  workshopTags: { kind: 'str' },
  workshopMaxConcurrent: { kind: 'enum', values: [1, 2, 3, 4] },
  workshopMaxDownloads: { kind: 'enum', values: [0, 4, 8, 12, 16] },
  workshopCellId: { kind: 'str' },
  workshopShowTasks: { kind: 'bool' },
  playbackRate: { kind: 'num', min: 0.5, max: 2 },
  videoVolume: { kind: 'num', min: 0, max: 1 },
  videoAudioEnabled: { kind: 'bool' },
  uploadMaxBytes: { kind: 'enum', values: UPLOAD_LIMIT_VALUES },
  fpsCap: { kind: 'enum', values: FPS_CAP_VALUES },
  sceneLive: { kind: 'bool' },
  sceneLiveFps: { kind: 'enum', values: SCENE_LIVE_FPS_VALUES },
  // 播放模式（语义见 DEFAULTS.playbackMode 与 PLAYBACK_MODE_VALUES）。
  playbackMode: { kind: 'enum', values: PLAYBACK_MODE_VALUES },
  sceneMouseParallax: { kind: 'bool' },
  // 自动画质开关（语义见 DEFAULTS 同名键）：true = 帧率不足时允许引擎降后处理/粒子/AA。
  sceneAutoQuality: { kind: 'bool' },
  sceneSoftRenderPause: { kind: 'bool' },
  // 画质档（语义见 DEFAULTS 同名键）。
  sceneRenderQuality: { kind: 'enum', values: SCENE_RENDER_QUALITY_VALUES },
  sceneRenderDpr: { kind: 'enum', values: SCENE_RENDER_DPR_VALUES },
  // 抗锯齿档（语义见 DEFAULTS 同名键与 SCENE_ANTIALIASING_VALUES）。
  sceneAntiAliasing: { kind: 'enum', values: SCENE_ANTIALIASING_VALUES },
  // SceneScript 每壁纸信任档（语义见 DEFAULTS.sceneScriptTrust 与 SCENE_SCRIPT_TRUST_VALUES）。
  sceneScriptTrust: { kind: 'scriptTrustMap' },
  liveBootDelay: { kind: 'num', min: 0, max: 30 },
  audioSource: { kind: 'const' },
  adapterTarget: { kind: 'enum', values: ADAPTER_TARGET_VALUES },
  mediaIntegration: { kind: 'const' },
  userProps: { kind: 'props' },
  autoPauseEnabled: { kind: 'bool' },
  pauseOnIdle: { kind: 'bool' },
  idleProbeEnabled: { kind: 'bool' },
  pauseOnSettings: { kind: 'bool' },
  pauseOnCovered: { kind: 'bool' },
  pageOcclusionEnabled: { kind: 'bool' },
  pauseOnHidden: { kind: 'bool' },
  pauseOnBlur: { kind: 'bool' },
  pauseOnBattery: { kind: 'batteryPolicy' },
  // 启动时暂停（语义见 DEFAULTS 同名键）：true = 每次重启从暂停态开始。
  startPaused: { kind: 'bool' },
  // 实时壁纸播放时停用右栏玻璃模糊（语义见 DEFAULTS 同名键）：DEFAULTS 与作者预设新装均关，显式开启才生效。
  liveGlassBlurYield: { kind: 'bool' },
  // 实时壁纸播放时停用内圆壳底板玻璃模糊（语义见 DEFAULTS 同名键）：**DEFAULTS 关**（新装作者预设也关）——
  // 走 bool 消毒档（缺键或非布尔 → DEFAULTS 的 false），显式 true 才开启。
  liveShellBlurYield: { kind: 'bool' },
  flip: { kind: 'bool' },
  objectFit: { kind: 'enum', values: OBJECT_FIT_VALUES },
  // 勾选集合（数组）；消毒见 readOne 的 `ratingSet` 分支。
  contentRatingFilter: { kind: 'ratingSet' },
  // 勾选集合（数组）；消毒见 readOne 的 `typeSet` 分支。
  typeFilter: { kind: 'typeSet' },
  folderFilter: { kind: 'str' },
  orientationFilter: { kind: 'enum', values: ORIENTATION_FILTER_VALUES },
  pickerLayout: { kind: 'enum', values: PICKER_LAYOUT_VALUES },
  edgeCompat: { kind: 'bool' },
  accent: { kind: 'hex' },
  glassAlpha: { kind: 'num', min: 0, max: 100 },
  settingsMaskStrength: { kind: 'num', min: 0, max: 100 },
  settingsMaskBlur: { kind: 'bool' },
  glassColor: { kind: 'glassColors' },
  // 玻璃色的「深色单独设置」开关。与 themeDarkSeparate 同构（关 = 写进两套）。
  glassDarkSeparate: { kind: 'bool' },
  glassSettingsCardsClear: { kind: 'bool' },
  glassSettingsWindowClear: { kind: 'bool' },
  glassFidelity: { kind: 'num', min: 0, max: 100 },
  glassOptics: { kind: 'bool' },
  glassOpticsSurfaces: { kind: 'disabledMap', ids: [
    // ⚠️ 这张名单的**顺序**被 verify-glass-optics 逐项钉死（它同时是面板渲染顺序）。
    // 面自己的 opticsId 由 P1 判据核对「必须在这张表里」，但不在这里就地派生 —— 派生会
    // 改变顺序，而顺序是既有契约。
    'composer', 'bubble', 'inlineCode', 'codeBlock', 'table', 'changedFiles', 'presentedFile', 'toBottom',
    'leftSidebar', 'rightSidebar', 'betterSidebar', 'settings', 'dialog', 'subagent', 'picker', 'versions', 'declared', 'extra',
  ] },
// 追光形态：形状枚举 + 两个百分比刻度，语义见 DEFAULTS。
  glassGlareShape: { kind: 'enum', values: GLARE_SHAPE_VALUES },
  glassGlareScale: { kind: 'num', min: 40, max: 200 },
  glassGlareBrightness: { kind: 'num', min: 0, max: 100 },
  // 镜面高光强度（语义见 DEFAULTS.glassSheenStrength）
  glassSheenStrength: { kind: 'num', min: 0, max: 100 },
  // 正文文字阴影开关（；语义见 DEFAULTS.textShadow）
  textShadow: { kind: 'bool' },
  // 胶囊雾化（模糊类同一把刻度，见 DEFAULTS.capsuleBlur）
  capsuleBlur: { kind: 'num', min: 0, max: 60 },
  // 胶囊釉色（hex；见 DEFAULTS.capsuleColor）
  capsuleColor: { kind: 'hex' },
  chatGlassFidelity: { kind: 'num', min: 0, max: 100 },
  // 额外补雾化的选择器：给**本插件没有接管、但读的是被改写令牌**的面补上
  // 毛玻璃通道 —— 典型就是第三方插件自己的面板。kind 见 sanitizeExtraGlassSelectors。
  extraGlassSelectors: { kind: 'extraSelectors' },
  leftSidebarGlass: { kind: 'bool' },
  // 侧边栏四角圆角 / 直角（语义见 DEFAULTS 同名键）
  // 四个角都走 bool：缺键值统一取 DEFAULTS，直角 / 圆角只由 DEFAULTS 的该键值决定。
  leftSidebarCornerRadius: { kind: 'enum', values: SIDEBAR_CORNER_RADIUS_VALUES },
  leftSidebarSquareTL: { kind: 'bool' },
  leftSidebarSquareTR: { kind: 'bool' },
  leftSidebarSquareBR: { kind: 'bool' },
  leftSidebarSquareBL: { kind: 'bool' },
  rightSidebarCornerRadius: { kind: 'enum', values: SIDEBAR_CORNER_RADIUS_VALUES },
  rightSidebarSquareTL: { kind: 'bool' },
  rightSidebarSquareTR: { kind: 'bool' },
  rightSidebarSquareBR: { kind: 'bool' },
  rightSidebarSquareBL: { kind: 'bool' },
  // 标题栏液态玻璃（乙类；语义见 DEFAULTS.titlebarGlass）
  titlebarGlass: { kind: 'bool' },
  thinkingGlass: { kind: 'bool' },
  // 正文原生挡（与 thinkingGlass 组成三挡，原生赢；见 DEFAULTS.thinkingNative）
  thinkingNative: { kind: 'bool' },
  // 输入框原生挡（见 DEFAULTS.composerNative）
  composerNative: { kind: 'bool' },
  // 代码块吸顶条两挡（见 DEFAULTS.codeBannerNative / codeBannerUnstick）
  codeBannerNative: { kind: 'bool' },
  codeBannerUnstick: { kind: 'bool' },
  // 开屏不接管（见 DEFAULTS.glassBootHold）
  glassBootHold: { kind: 'bool' },
  tableReadability: { kind: 'bool' },
  // 对话底部裁切（见 DEFAULTS.chatBottomClip）
  chatBottomClip: { kind: 'bool' },
  // ── 设置形状的版本标记（R3b）──────────────────────────────────────────────────
  // 为什么需要它：本次改动**改变了默认语义**
  //（`glassIndependent` 从"既有面默认开"变成"全部默认跟随全局"）。旧存档里那两条
  // `sidebar: true` / `sidebarContent: true` 是**旧默认的残留**，不是用户的选择
  //（修好默认值机制之前它们从未生效过）⇒ 必须靠版本号把旧档认出来并**丢弃**旧值。
  // 它随 settings 一起持久化（`const` ⇒ 写回的就是当前版本），所以只需要迁移一次。
  settingsVersion: { kind: 'const' },
  // 「玻璃 UI」各面的**模式**（面 → `'inherit' | 'custom'`）。取代布尔开关：
  // 布尔只能表达"开/关"，而这里真正要表达的是"**读全局** 还是 **读自己**"这两态（见 DEFAULTS）。
  glassMode: { kind: 'modeMap' },
  glassSurfacePolicy: { kind: 'surfacePolicy', ids: [
    ...GLASS_SURFACES.map((s) => s.policyId).filter(Boolean), 'declared', 'extra',
  ] },
// 第三方插件表面的实底底板（DEFAULTS 与作者预设均为开）。玻璃把宿主层令牌改成半透明之后，
  // 第三方写的弹窗 / 框架层 / 吸顶条（没有本仓认得的锚点）会变成"半透明且无模糊"
  // ⇒ 背后内容透上来叠成一团。开 ⇒ 给这三类面补实底；关 ⇒ 恢复宿主原生的半透明观感。
  floaterSolidBase: { kind: 'bool' },
// 市场吸顶条裁切（归属「细节」）：开关与渐隐宽度。0 是有效值（硬切口）⇒ min 0。
  marketStickyClip: { kind: 'bool' },
  marketStickyFade: { kind: 'num', min: 0, max: 60 },
  // 各子 UI 的**独立值**键：键名由 `childGlassKey()` 生成；DEFAULTS 基线取自
  // GLASS_CHILDREN 的 params / defaults（与上方 DEFAULTS 的生成点同源）。
  // ⚠️ 这里**生成**而不是手写四套：手抄必然漂（本仓实测结论）。
  ...Object.fromEntries(GLASS_CHILDREN.flatMap((c) => Object.entries(c.params).map(([p, max]) => {
    const key = childGlassKey(c.id, p);
    if (p === 'color') return [key, { kind: 'hex' }];
    if (p === 'fidelity') return [key, { kind: 'num', min: 0, max: 100 }];
    return [key, { kind: 'num', min: 0, max }];
  }))),
  sidebarGlass: { kind: 'bool' },
  sidebarFullClear: { kind: 'bool' },
  sidebarFollowGlobal: { kind: 'bool' },
  sidebarBlur: { kind: 'num', min: 0, max: 60 },
  sidebarAlpha: { kind: 'num', min: 0, max: 100 },
  sidebarColor: { kind: 'hex' },
  sidebarContentAlpha: { kind: 'num', min: 0, max: 100 },
  sidebarContentColor: { kind: 'hex' },
  ropeShown: { kind: 'bool' },
  sidebarUiEnabled: { kind: 'bool' },
  ropeForm: { kind: 'enum', values: ROPE_FORM_VALUES },
  ropeScale: { kind: 'num', min: ROPE_SCALE_MIN, max: ROPE_SCALE_MAX },
  noticeSeen: { kind: 'str' },
  presetGuideDismissed: { kind: 'str' },
  fontCustom: { kind: 'bool' },
  frameVariants: { kind: 'map' },
  sceneLiveFailures: { kind: 'failures' },
  customFrames: { kind: 'map' },
  caretColor: { kind: 'hex' },
  // 全局 UI 配色：总开关（与 fontCustom 同结构；DEFAULTS 两者都关，但作者预设 fontCustom 为开、本键为关）+ 五个元素各自的颜色
  // （空 = 跟随「全局配色」accent，见 DEFAULTS 那段注释里的令牌实证与作用域纪律）。
  uiColorCustom: { kind: 'bool' },
  uiColorSend: { kind: 'hex' },
  uiColorLink: { kind: 'hex' },
  uiColorFileIcon: { kind: 'hex' },
  uiColorTab: { kind: 'hex' },
  uiColorDeepDiving: { kind: 'hex' },
  // F1：文字颜色角色（空 = 完全不接管，保留 DSH 原生层次）。
  themeColors: { kind: 'themeColors' },
  // F1：面板开关「深色单独设置」。关 = 只给一个色（写进两套）；仅影响面板，不改存储形态。
  themeDarkSeparate: { kind: 'bool' },
  themeMode: { kind: 'enum', values: THEME_MODE_VALUES },
  themeFollowSystem: { kind: 'bool' },
  skinThemeCoexist: { kind: 'bool' },
  glassScheme: { kind: 'enum', values: GLASS_SCHEME_VALUES },
  glassThemeBase: { kind: 'enum', values: GLASS_THEME_BASE_VALUES },
  glassInnerCornersBeta: { kind: 'bool' },
  glassBetaStatusDock: { kind: 'bool' },
  bootAnimationEnabled: { kind: 'bool' },
  bootAnimationStyle: { kind: 'enum', values: ['ink', 'terminal', 'sunset', 'orbit'] },
  thinkingIndicatorEnabled: { kind: 'bool' },
  thinkingIndicatorMode: { kind: 'enum', values: THINKING_INDICATOR_MODE_VALUES },
  thinkingIndicatorSize: { kind: 'num', min: THINKING_INDICATOR_SIZE_MIN, max: THINKING_INDICATOR_SIZE_MAX },
  thinkingIndicatorPixelCrisp: { kind: 'bool' },
  thinkingIndicatorFile: { kind: 'thinkingFile' },
  thinkingIndicatorMeta: { kind: 'str' },
  // F2/G4：排版角色**字号绝对值**（px，整数 8–48；空 = 用 DSH 官方值）。
  themeSize: { kind: 'typeSizes' },
  // G4：角色级字重（100–900；空 = DSH 官方字重）。
  themeWeight: { kind: 'typeWeights' },
  // G4：角色级字族（族键，见 FONT_FAMILY_VALUES / SYSTEM_FONT_KEY_PREFIX；空 = DSH 官方字族）。
  themeFamily: { kind: 'typeFamily' },
  // 全局字族（族键；空 = 跟随 DSH）。校验只管"能不能安全进 CSS" —— 本机字体没有静态白名单。
  globalFamily: { kind: 'familyKey' },
  // G3/G4：组件级字体（字号/字重/字族；空 = 官方值）。
  componentFonts: { kind: 'componentFonts' },
  // 「扩展」页签 · 点击效果与拖尾效果的外观参数（语义见 DEFAULTS 同名键的注释）。
  // 范围取"看得见又不过分"的一档：半径 40..400px（再大就糊满一屏）、记忆时长 80..2000ms
  // （再长屏幕上就摊着一团线）、粗细 1..12px、两种光晕 0..100%、不透明度 10..100%。
  perfEnabled: { kind: 'bool' },
  perfFloat: { kind: 'bool' },
  fxEnabled: { kind: 'bool' },
  fxClick: { kind: 'bool' },
  fxClickStyle: { kind: 'enum', values: FX_CLICK_STYLE_VALUES },
  fxClickSize: { kind: 'num', min: 40, max: 400 },
  fxClickGlow: { kind: 'num', min: 0, max: 100 },
  fxTrail: { kind: 'bool' },
  fxTrailStyle: { kind: 'enum', values: FX_TRAIL_STYLE_VALUES },
  fxTrailLength: { kind: 'num', min: 80, max: 2000 },
  fxTrailWidth: { kind: 'num', min: 1, max: 12 },
  fxTrailGlow: { kind: 'num', min: 0, max: 100 },
  fxOpacity: { kind: 'num', min: 10, max: 100 },
  fxBlend: { kind: 'enum', values: FX_BLEND_VALUES },
  fxColorMode: { kind: 'enum', values: FX_COLOR_MODE_VALUES },
  fxColor: { kind: 'hex' },
  // 「扩展」页签 · 3D 效果的参数（语义见 DEFAULTS 同名键的注释）。所有缓动距离一律 0..10%
  // （单位 = 最长对角线的百分比，0 = 这一块完全不缓动；面板滑杆分度 0.1%）；平滑 0..98%
  // （100% 就等于永远不动，留 2% 的余量）。壁纸的补边放大由 --we-parallax-bg 推出
  // （1 + pct/50 —— 位移最大是 ±pct% × 视口宽，见 parallax-layer 的 PARALLAX_STEP_DIV）。
  parallaxEnabled: { kind: 'bool' },
  parallaxBg: { kind: 'num', min: 0, max: 10 },
  parallaxMascot: { kind: 'bool' },
  parallaxUi: { kind: 'bool' },
  // 插件前端那一整块自己的开关（用户诉求 m03549；独立于 parallaxUi，DEFAULTS 与作者预设均关）。
  parallaxPlugin: { kind: 'bool' },
  // 四个区域距离：0..10。**存档即屏上单位**（% 对角线）—— 面板不再 ×100/÷100 换算。
  parallaxUiChatDepth: { kind: 'num', min: 0, max: 10 },
  parallaxUiComposerDepth: { kind: 'num', min: 0, max: 10 },
  parallaxUiSidebarDepth: { kind: 'num', min: 0, max: 10 },
  parallaxUiBubbleDepth: { kind: 'num', min: 0, max: 10 },
  // 别的插件前端元素组的距离：**槽键 → %**。键是运行期发现的槽名（槽名不可枚举 ⇒ 只能走 map
  // 档：浅拷贝、不校验值；值由面板滑杆落在上面那个 0..10 区间里钳）。
  parallaxPluginDepths: { kind: 'map' },
  parallaxSmooth: { kind: 'num', min: 0, max: 98 },
  // 壁纸层取景（语义见 DEFAULTS 同名键）：位置两条 0..100（50 = 居中），缩放 50..150
  // （100 = 原大小）。刻度与 WE 自带的三条滑条一致 ⇒ 用户可以从 WE 那边对拷数值。
  // ⚠️ 这几个键必须同时出现在**客户端与宿主**：两端的 sanitize / serialize 都遍历本表，
  // 漏一个 ⇒ selection 里恒 undefined（滑块无值、拖动写不进），宿主还会把它当未知键丢掉。
  layerPositionX: { kind: 'num', min: 0, max: 100 },
  layerPositionY: { kind: 'num', min: 0, max: 100 },
  layerScale: { kind: 'num', min: 50, max: 150 },
  // 「扩展」页签 · 自定义会话头像的参数（语义见 DEFAULTS 同名键的注释）。两个滑块的范围
  // 直接引上面的常量（与 panel-tabs 的 SliderRow 读的是同一对值 ⇒ 改范围只改一处）；
  // 两个文件名走 avatarFile 档 —— 只认宿主落盘那种 `<side>-<stamp>.<ext>` 形状，
  // 别的一律当"没设置"（空串），于是设置文件里塞不进一个能指向目录外的东西。
  avatarEnabled: { kind: 'bool' },
  avatarSize: { kind: 'num', min: AVATAR_SIZE_MIN, max: AVATAR_SIZE_MAX },
  avatarRadius: { kind: 'num', min: AVATAR_RADIUS_MIN, max: AVATAR_RADIUS_MAX },
  avatarAiRepeatRows: { kind: 'num', min: AVATAR_AI_REPEAT_MIN, max: AVATAR_AI_REPEAT_MAX },
  avatarUserImage: { kind: 'avatarFile' },
  avatarAiImage: { kind: 'avatarFile' },
  // 按模型的助手头像：开关 + 「模型键 → 文件名」表。表项逐条校验（见 readOne 的 modelAvatarMap），
  // 坏一项只丢一项，不整表作废。
  avatarModelEnabled: { kind: 'bool' },
  avatarModelImages: { kind: 'modelAvatarMap' },
  // 助手回复气泡（见 DEFAULTS.assistantBubbleEnabled）
  assistantBubbleEnabled: { kind: 'bool' },
  assistantBubbleCustomColor: { kind: 'bool' },
  assistantBubbleColor: { kind: 'hex' },
  assistantBubbleOpacity: { kind: 'num', min: 0, max: 100 },
  assistantBubbleBlur: { kind: 'num', min: 0, max: 60 },
  assistantBubbleRadius: { kind: 'num', min: 0, max: 40 },
  assistantBubbleTailRadius: { kind: 'num', min: 0, max: 40 },
  assistantBubblePadY: { kind: 'num', min: 0, max: 40 },
  assistantBubblePadX: { kind: 'num', min: 0, max: 60 },
  assistantBubbleBorder: { kind: 'bool' },
  assistantBubbleShadow: { kind: 'bool' },
  assistantBubbleMaxWidth: { kind: 'num', min: 0, max: 1200 },
  // 自定义吉祥物立绘：文件名只认宿主落盘那种形状；显示盒只认 `<宽>x<高>`。
  // 两者**互不牵连**地各自消毒：盒坏了（空）就回落内置尺寸，图还在、不影响导入结果。
  mascotImage: { kind: 'mascotFile' },
  mascotImageBox: { kind: 'mascotBox' },
  // 皮肤互操作的落盘记忆：id 走与壁纸 id 同一个 str 档，轮播开关走 bool。
  skinYieldRestoreId: { kind: 'str' },
  skinYieldRestoreRotation: { kind: 'bool' },
};

// ── 整机配置快照 · 派生段（`PROFILE_PRESET_KEYS` 必须由 `KINDS` 派生，见上方四段注释）──
/**
 * **settings 段** = `KINDS` 里"剩下的那批键"。
 *
 * ⚠️ 为什么**派生**而不手抄第二份白名单：手抄的键表必然漂（本仓实测结论 —— `GLASS_CHILDREN`
 * 登记表之所以存在就是同一个理由）。派生之后**新增设置键自动进 settings 段**，除非有人显式
 * 把它落进 `PRESET_ASSET_KEYS`（本体不在 settings 里）或 `PRESET_EXCLUDED_KEYS`
 * （内容 / 运行期记忆）并写明理由 —— 于是「预设带不动某个键」这类缺陷不会随功能增长而复现。
 *
 * 减去的是另外四类：`DEFAULTS_ONLY`（不持久化）/ `CLIENT_ONLY`（宿主不收）/
 * 资产段 / 硬排除。守卫按"`KINDS` 每个键恰好落在五类之一"双向对账（缺一即红、重叠即红）。
 */
const PROFILE_PRESET_KEYS = Object.keys(KINDS).filter((k) => !DEFAULTS_ONLY.includes(k)
  && !CLIENT_ONLY.includes(k) && !PRESET_ASSET_KEYS.includes(k) && !PRESET_EXCLUDED_KEYS.includes(k));

/**
 * **模块级重置的分组表**：回答"点这一块的 ↺，该把哪些键写回 DEFAULTS 基线值"。
 *
 * 覆盖两处的模块：扩展页签的七个（`avatar` / `fx` / `parallax` / `perf` / `assistantBubble` / `mascot` / `bootAnimation`）
 * 与外观页签的七个
 * （`theme` / `detail` / `glass` / `beta` / `corners` / `uiColor` / `font`）—— "每个模块单独重置"，
 * 而"模块"在两处存在的形态不同：扩展模块是注册表里的一项，
 * 外观模块是一个折叠节。
 *
 * ⚠️ 扩展的七个**按前缀派生**（`avatar*` / `fx*` / `parallax*` / `perf*` / `assistantBubble*` / `bootAnimation*`，
 * 以及聊天吉祥物的 `rope*` / `mascotImage*`，在 `KINDS` 里各自唯一归属）；
 * 外观那七个**只能手写**（键名与节之间没有可推导关系：`sidebarGlass` 在玻璃、
 * `leftSidebarCornerRadius` 在圆角、`accent` 在配色）。手写的那部分靠守卫对账 ——
 * 页签划分必须是**完整划分**：每个可重置键恰属一个页签，或落在显式排除表里；新增键两边都
 * 没登记就当场判红（键数由该守卫现报，不写在这里）。
 *
 * ⚠️ 只排除**会话态**：`DEFAULTS_ONLY`（面板视图开关，展开/收起那类）与 `CLIENT_ONLY`
 * （设备本地记忆）不进分组 —— 重置用户配置不该顺手改掉"这一节是展开还是收起"。
 * 反过来，**头像文件名这类"资产段"的键照样进分组**：重置一个模块就该把它带回内置形态
 * （磁盘上那张图不动，只是不再被引用 —— 删文件是另一件事，不在重置的语义里）。
 */
const RESET_MODULES = {
  // ── 扩展页签的七个模块（前六个按前缀派生；聊天吉祥物用 rope* / mascotImage*）──
  avatar: Object.keys(KINDS).filter((k) => k.indexOf('avatar') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  fx: Object.keys(KINDS).filter((k) => k.indexOf('fx') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  parallax: Object.keys(KINDS).filter((k) => k.indexOf('parallax') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  perf: Object.keys(KINDS).filter((k) => k.indexOf('perf') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  assistantBubble: Object.keys(KINDS).filter((k) => k.indexOf('assistantBubble') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  // 聊天吉祥物（扩展页最上方的模块）：显隐 / 形态 / 大小 + 自定义立绘文件名与显示盒。
  mascot: Object.keys(KINDS).filter((k) => (k.indexOf('rope') === 0 || k.indexOf('mascotImage') === 0)
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  bootAnimation: Object.keys(KINDS).filter((k) => k.indexOf('bootAnimation') === 0
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
  // ── 外观页签的七个模块 ──
  // 分派依据 = 该键由哪个节的渲染器读（键名与模块之间没有可推导关系，故手写；靠守卫对账）。
  theme: ['themeMode', 'themeFollowSystem', 'skinThemeCoexist', 'glassThemeBase', 'glassInnerCornersBeta', 'glassBetaStatusDock', 'thinkingIndicatorEnabled', 'thinkingIndicatorMode', 'thinkingIndicatorSize', 'thinkingIndicatorPixelCrisp', 'thinkingIndicatorFile', 'thinkingIndicatorMeta', 'chatBottomClip'], // 主题 / 皮肤主题共存 / 玻璃圆角态 / 主题基底 / 思考态动图 / 对话底部裁切
  detail: ['border', 'marketStickyClip', 'marketStickyFade'], // 细节（边框 + 市场吸顶条裁切；0 是硬切口，min 0 而不是 1）
  glass: [                                                   // 玻璃 UI（含各面玻璃与浮层）
    'blur', 'glassAlpha', 'settingsMaskStrength', 'settingsMaskBlur', 'glassColor', 'glassDarkSeparate', 'glassFidelity', 'glassSettingsCardsClear', 'glassSettingsWindowClear', 'glassSheenStrength', 'glassMode', 'glassSurfacePolicy', 'glassScheme',
    'floaterSolidBase',                                        // #277 第三方表面实底底板
    'extraGlassSelectors',                                     // 额外补雾化的选择器（/ #204）
    'capsuleBlur', 'capsuleColor', 'chatGlassFidelity', 'conversationColor',
    'settingsWindowTransparency', 'settingsWindowBlur',
    'leftSidebarGlass', 'leftSidebarTransparency', 'leftSidebarBlur',
    'titlebarGlass', 'titlebarTransparency', 'titlebarBlur',
    'thinkingGlass', 'thinkingNative', 'composerNative', 'codeBannerNative', 'codeBannerUnstick', 'glassBootHold', 'tableReadability', 'thinkingTriggerTransparency', 'thinkingTriggerBlur',
    'floatersTransparency', 'floatersBlur', 'filePreviewTransparency', 'filePreviewBlur',
    'hoverCardTransparency', 'hoverCardBlur',                     // 宿主 HoverCard 浮卡
    'sidebarGlass', 'sidebarFullClear', 'sidebarFollowGlobal',
    'sidebarBlur', 'sidebarAlpha', 'sidebarColor', 'sidebarContentAlpha', 'sidebarContentColor',
  ],
  beta: [                                                    // 新 Beta 的透镜折射与追光
    'glassOptics', 'glassOpticsSurfaces', 'glassGlareShape', 'glassGlareScale', 'glassGlareBrightness',
  ],
  corners: [                                                 // 侧边栏圆角
    'leftSidebarCornerRadius',
    'leftSidebarSquareTL', 'leftSidebarSquareTR', 'leftSidebarSquareBR', 'leftSidebarSquareBL',
    'rightSidebarCornerRadius',
    'rightSidebarSquareTL', 'rightSidebarSquareTR', 'rightSidebarSquareBR', 'rightSidebarSquareBL',
  ],
  uiColor: [                                                 // 全局 UI 配色（含原「输入光标」）
    'accent', 'caretColor', 'uiColorCustom',
    'uiColorSend', 'uiColorLink', 'uiColorFileIcon', 'uiColorTab', 'uiColorDeepDiving',
  ],
  font: [                                                    // 全局字体
    'fontCustom', 'textShadow', 'themeColors', 'themeDarkSeparate',
    'themeSize', 'themeWeight', 'themeFamily', 'globalFamily', 'componentFonts',
  ],
};

/**
 * **页签级重置的划分表**。
 *
 * 与 `RESET_MODULES` 的分工：那是**模块**级（扩展页签里的单个模块，粒度更细），这是**页签**级
 * （整页一起回 DEFAULTS 基线）。两者都在，构成 模块 < 页签 < 全局 三档。
 *
 * ⚠️ 为什么这里**手写**而不像 `RESET_MODULES` 那样按前缀派生：键名与页签之间没有可推导的关系 ——
 * `sidebarGlass` 在外观、`pauseOnHidden` 在系统、`layerScale` 在播放，"按前缀猜"猜错就是
 * "重置某个页签却动了别的页签的设置"。派生不了就靠**对账**：守卫保证它是一份完整划分
 * （`RESET_TABS` 的并集 ∪ `RESET_TABS_EXCLUDED` == 全部可重置键，且互不重叠）——
 * 新增键若两边都没登记，当场判红。
 *
 * 分派依据 = **哪个渲染器读它**：`renderWallpaperTab` → library、
 * `renderAppearanceTab` → appearance、`renderEffectsTab` + `renderAudioTab` → playback、
 * `renderAdvancedTab` → system；聊天吉祥物模块（`renderMascotTab`）与五个 `ext-*` 模块 → extensions。
 */
const RESET_TABS = {
  // 壁纸库：切换过场 / 自动轮播 / 图内过场 / 过滤与浏览方式。
  library: [
    'switchTransition', 'switchTransitionDir', 'switchTransitionSpeed',
    'rotationEnabled', 'rotationGroupId', 'rotationGroups', 'rotationSeeded',
    'rotationLiveInterval', 'pictureSlideSeconds',
    'contentRatingFilter', 'typeFilter', 'folderFilter', 'orientationFilter', 'pickerLayout',
    // 创意工坊浏览记忆（排序 / 搜索词 / 标签筛选）：同属「浏览方式」，随壁纸库页签重置。
    'workshopSort', 'workshopQuery', 'workshopTags',
    'workshopMaxConcurrent', 'workshopMaxDownloads', 'workshopCellId', 'workshopShowTasks',
  ],
  // 外观：玻璃 / 侧栏与四角 / 标题栏 / 思考块 / 浮层 / 主题预设 / 字体 / UI 配色。
  appearance: [
    'border', 'blur',
    'accent', 'glassAlpha', 'settingsMaskStrength', 'settingsMaskBlur', 'glassColor', 'glassDarkSeparate', 'glassFidelity', 'glassOptics', 'glassOpticsSurfaces', 'glassSettingsCardsClear', 'glassSettingsWindowClear', 'glassGlareShape', 'glassGlareScale', 'glassGlareBrightness', 'glassSheenStrength', 'textShadow', 'glassMode', 'glassSurfacePolicy',
    'floaterSolidBase', 'marketStickyClip', 'marketStickyFade',
    'extraGlassSelectors',
    'capsuleBlur', 'capsuleColor', 'chatGlassFidelity',
    'settingsWindowTransparency', 'settingsWindowBlur',
    'leftSidebarGlass', 'leftSidebarCornerRadius',
    'leftSidebarSquareTL', 'leftSidebarSquareTR', 'leftSidebarSquareBR', 'leftSidebarSquareBL',
    'leftSidebarTransparency', 'leftSidebarBlur',
    'rightSidebarCornerRadius',
    'rightSidebarSquareTL', 'rightSidebarSquareTR', 'rightSidebarSquareBR', 'rightSidebarSquareBL',
    'titlebarGlass', 'titlebarTransparency', 'titlebarBlur',
    'thinkingGlass', 'thinkingNative', 'composerNative', 'codeBannerNative', 'codeBannerUnstick', 'glassBootHold', 'tableReadability', 'thinkingTriggerTransparency', 'thinkingTriggerBlur',
    'conversationColor', 'caretColor', 'chatBottomClip',
    'floatersTransparency', 'floatersBlur', 'filePreviewTransparency', 'filePreviewBlur',
    'hoverCardTransparency', 'hoverCardBlur',
    'sidebarGlass', 'sidebarFullClear', 'sidebarFollowGlobal',
    'sidebarBlur', 'sidebarAlpha', 'sidebarColor', 'sidebarContentAlpha', 'sidebarContentColor',
    'fontCustom', 'themeColors', 'themeDarkSeparate',
    'themeMode', 'themeFollowSystem', 'skinThemeCoexist', 'glassScheme', 'glassThemeBase', 'glassInnerCornersBeta', 'glassBetaStatusDock',
    'thinkingIndicatorEnabled', 'thinkingIndicatorMode', 'thinkingIndicatorSize', 'thinkingIndicatorPixelCrisp', 'thinkingIndicatorFile', 'thinkingIndicatorMeta',
    'themeSize', 'themeWeight', 'themeFamily', 'globalFamily', 'componentFonts',
    'uiColorCustom', 'uiColorSend', 'uiColorLink', 'uiColorFileIcon', 'uiColorTab', 'uiColorDeepDiving',
  ],
  // 播放：画面（暗化 / 模糊 / 明暗饱和度 / 取景）/ 出图与帧率 / 音频与媒体。
  playback: [
    'scrim', 'wallpaperBlur', 'wallpaperOpacity', 'chatVeil',
    'backgroundBrightness', 'backgroundContrast', 'backgroundSaturate',
    'flip', 'objectFit', 'layerPositionX', 'layerPositionY', 'layerScale',
    'playbackRate', 'uploadMaxBytes', 'fpsCap', 'sceneLive', 'sceneLiveFps', 'playbackMode', 'sceneMouseParallax', 'sceneAutoQuality', 'sceneSoftRenderPause', 'sceneRenderQuality', 'sceneRenderDpr', 'sceneAntiAliasing', 'liveBootDelay',
    'liveGlassBlurYield', 'liveShellBlurYield',
    'autoPauseEnabled', 'pauseOnIdle', 'idleProbeEnabled', 'pauseOnSettings', 'pauseOnCovered', 'pageOcclusionEnabled',
    'pauseOnHidden', 'pauseOnBlur', 'pauseOnBattery', 'startPaused',
    'videoVolume', 'videoAudioEnabled', 'audioSource',
    'mediaIntegration',
  ],
  // 系统：兼容性 / 公告已读（聊天吉祥物已迁到扩展页）。
  system: [
    'adapterTarget', 'edgeCompat',
    'noticeSeen',
    'presetGuideDismissed',
    'sidebarUiEnabled',
  ],
  // 扩展：七个模块（与 RESET_MODULES 同集，这里只是把它挂进页签划分）。
  // ⚠️ 新增扩展模块时**两处都要加前缀**（RESET_MODULES 与这里）—— 漏一处判据会当场判红。
  extensions: Object.keys(KINDS).filter((k) => (k.indexOf('avatar') === 0 || k.indexOf('fx') === 0
    || k.indexOf('parallax') === 0 || k.indexOf('perf') === 0 || k.indexOf('assistantBubble') === 0
    || k.indexOf('rope') === 0 || k.indexOf('mascotImage') === 0 || k.indexOf('bootAnimation') === 0)
    && !DEFAULTS_ONLY.includes(k) && !CLIENT_ONLY.includes(k)),
};

/**
 * **不进任何页签重置的键**（显式排除，各带理由）。它们仍是合法设置键，只是"重置这一页"
 * 不该动 —— 要么是内容选择、要么是运行期簿记、要么动它会波及别的机制。
 */
const RESET_TABS_EXCLUDED = [
  'id',                        // 当前选中的壁纸：**内容选择**不是参数，重置它等于把壁纸关掉
  'hiddenIds',                 // 已隐藏壁纸名单：用户手工维护的内容清单
  'userProps',                 // 逐壁纸的属性覆盖：与具体壁纸绑定，不是全局参数
  'settingsVersion',           // schema 版本哨兵：改写它会波及 migrateSettings 的语义 ⚠️
  'skinYieldRestoreId',        // 皮肤共存的一次性恢复记忆（运行期簿记）
  'skinYieldRestoreRotation',  // 同上
  'sceneLiveFailures',         // 实时渲染失败记忆（运行期诊断态，不是用户参数）
  'sceneScriptTrust',          // 每壁纸 SceneScript 信任授权（按壁纸的内容选择，不是全局参数）
];


/**
 * 把任意输入规范成**完整的 settings 段快照**：只收 settings 段白名单键、逐键过 KINDS
 * 同一套校验（委托 `sanitizeFromSchema` —— 不复述任何 kind 语义）、缺键补 DEFAULTS 基线值。
 * 两侧共用（宿主落盘前、客户端保存前都过它）⇒ 存储里的形状只有一个。
 *
 * ⚠️ 预设正文是**当前形状**的快照，不是历史存档 —— 必须显式盖上当前版本号再委托：
 *    `sanitizeFromSchema` 入口会跑 `migrateSettings`，而那函数对"没有版本号的档"一律按
 *    旧刻度做 v4 换算（glassAlpha ×100/60 等）—— 不盖版本号，快照里已在新刻度上的值
 *    会被当成旧刻度整批改写（实测 70 → 100）。盖了它，迁移按"≥ 当前 ⇒ 原样返回"短路。
 */
function sanitizePresetValues(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const full = sanitizeFromSchema(Object.assign({}, src, { settingsVersion: SETTINGS_VERSION }), 'host');
  const out = {};
  for (const key of PROFILE_PRESET_KEYS) out[key] = full[key];
  // **只在这一条通道**认「键缺席」：旧预设没有 `glassScheme`，补 DEFAULTS 基线值会把浅色设计的老预设
  // 钉成深色玻璃 ⇒ 浅字压亮玻璃、发白发灰，且发布版里
  // 没有恢复入口。缺键读作 'auto'（跟随宿主浅/深偏好），显式写了 dark / light 的照原样保留。
  // 持久化设置自己的缺键仍补 DEFAULTS 的 'dark' —— 那条通道与本函数无关，老用户观感不变。
  if (!Object.prototype.hasOwnProperty.call(src, 'glassScheme')) out.glassScheme = 'auto';
  return out;
}

/**
 * 把任意输入规范成**三个资产段**（`{ font?, mascot?, avatar? }`）。
 *
 * ⚠️ **缺席的段不写键**（不是空对象）：段缺席的语义是"那一族键保持现值不动"，而空对象
 * 与"用户勾了这一项但里面是空的"不可区分 ⇒ 消毒产物必须能让下游把两者分开
 * （判据：`'font' in assets`）。见 D4 的两段语义。
 *
 * ⚠️ **段值是 `null` = 「显式声明无」（D4 的三态）**：那一族**回到内置默认**
 * （吉祥物 / 头像：删掉本机文件 + 键置空；字体：落默认字体集值）。三态必须分清 ——
 * 缺席 = 不动、`null` = 声明无、**字符串** = 指向内置形态、对象 = 携带自定义图：
 *   · 只有"声明无"存在，一份**范围小**的预设才能撤销前一份**范围大**的预设装上的资产
 *     （实测出厂预设两两走 A→B→A，42 个有序对里 30 个不收敛 —— 缺口全在资产族）。
 *   · `null` 原样留在产物里（不折成空对象、也不丢键）：下游判据 `assets.mascot === null`。
 *   · **`mascot` 的字符串态**（D4 第四态）是"**同一个字段既指内置形态、也指自定义图**"
 *     的那半边：`null` + settings 段里的 `ropeForm` 虽然**功能等价**，但要把"这套预设用哪只吉祥物"
 *     读出来得拼两个地方；字符串态让它自解释，并让出厂预设**不内嵌**就能指向内置的那只。
 *
 * 各段的形状（**只认这一种**，不猜别的写法）：
 *   · `font`   = `{ name: 集名, values: { …FONTSET_KEYS } }` —— 写回字体集而不是塞进 settings
 *     （那 7 键**不在** settings 持久化白名单里）。`values` 走 `sanitizeFontset` 同源消毒；
 *     入参只有扁平的 7 键（没有 `values` 包一层）时也认。
 *   · `mascot` = **两种指向**（"同一个字段指内置形态 / 指自定义图"）：
 *       · **字符串** = 指向**出厂自带形态**：`'whale'` / `'phoebe'` / `'deepseek'` / …（=`ropeForm`
 *         的值域 `ROPE_FORM_VALUES`）。套用者：删掉自己的自定义立绘 + 把 `ropeForm` 钉成它
 *         （零字节 —— 内置那张图本来就在包里，没有理由再内嵌一份副本）。
 *       · **对象** = `{ file: 文件名, box: 显示盒, data: 图本体(base64) }` —— `file` / `box`
 *         走 `readOne` 的 `mascotFile` / `mascotBox` 两档（即 `MASCOT_FILE_RE` / `MASCOT_BOX_RE`
 *         加设计上限），落盘语义复用 packages/mascot-avatar/lib/routes/mascot.js。
 *   · `avatar` = `{ user?: { file, data }, ai?: { file, data } }` —— 两张图各自独立，
 *     `file` 走 `avatarFile` 档（即 `AVATAR_FILE_RE`）；只勾一张就只写那一方。
 */
function sanitizePresetAssets(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const out = {};
  // 图本体：**只认字符串**，且不判它是不是合法 base64 —— 合法性由落盘那一侧（解码时）判，
  // 这里判了也只是多一条会与它分叉的口径。非字符串一律丢（丢了 = 这段仍然出现、只是没图，
  // 与"段缺席"是两回事）。
  const dataOf = (v) => (typeof v === 'string' ? v : '');
  // 「显式声明无」：`seg: null` ⇒ 那一族回内置默认。**逐段就地判**（不是先跑一遍循环）——
  // 产物键序必须与"段的自然顺序" font→mascot→avatar 一致：预设文件里就是这个顺序，
  // `test/verify-presets.mjs` 的"规范形"判据拿 `JSON.stringify(产物)` 与文件正文直接比对，
  // 先落一遍 null 会把 `{font, mascot:null}` 变成 `{mascot:null, font}` 而误判不成规范形。
  // **只认字面 null**（`false` / `0` / `''` 不是"声明无" —— 不猜别的写法）。
  const f = src.font;
  if (f === null) out.font = null;
  else if (f && typeof f === 'object' && !Array.isArray(f)) {
    const inner = (f.values && typeof f.values === 'object' && !Array.isArray(f.values)) ? f.values : f;
    out.font = {
      name: typeof f.name === 'string' ? f.name.slice(0, 64) : '',
      values: sanitizeFontset(inner),
    };
  }
  const m = src.mascot;
  // 「指向出厂自带形态」：字符串 = `ropeForm` 的值域，逐字认，**认不清的整段丢掉**
  // （丢了 ⇒ 语义回到"缺席 = 不动"）。不猜 `'builtin:whale'` 这类写法、也不把垃圾折成
  // `'whale'`：把 `"mascot-x.png"` 当形态收下，会把"用户指错了"变成"悄悄换了一只吉祥物"。
  if (typeof m === 'string' && ROPE_FORM_VALUES.includes(m)) out.mascot = m;
  else if (m === null) out.mascot = null;
  else if (m && typeof m === 'object' && !Array.isArray(m)) {
    out.mascot = {
      file: readOne(KINDS.mascotImage, m, 'file', DEFAULTS.mascotImage),
      box: readOne(KINDS.mascotImageBox, m, 'box', DEFAULTS.mascotImageBox),
      data: dataOf(m.data),
    };
  }
  const a = src.avatar;
  if (a === null) out.avatar = null;
  else if (a && typeof a === 'object' && !Array.isArray(a)) {
    const one = (side, fileDef) => {
      const v = a[side];
      if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
      return { file: readOne(KINDS[fileDef], v, 'file', DEFAULTS[fileDef]), data: dataOf(v.data) };
    };
    const avatar = {};
    const user = one('user', 'avatarUserImage');
    const ai = one('ai', 'avatarAiImage');
    if (user) avatar.user = user;
    if (ai) avatar.ai = ai;
    if (user || ai) out.avatar = avatar;
  }
  // ── 主题段（浅 / 深偏好）：**唯一**会写到插件**之外**的一段（宿主 `theme` 服务）──
  // 为什么单独成段、不塞进 settings 段：深浅是**宿主的**设置（`data-ds-dark-theme` 由宿主写），
  // 插件 settings 里没有这个键 —— 写进 settings 段既过不了白名单，也没有消费方。
  // 语义与其它资产段一致：**缺席 = 不动对方当前主题**，声明了才写。
  // 只认 `'dark'` / `'light'` 两个字面值（宿主偏好值域就是这两档）；不认 `'auto'` / `'system'` ——
  // 猜一个不存在的档位会让 setTheme 变成空操作，用户以为套用了其实没变。
  const th = src.theme;
  if (th && typeof th === 'object' && !Array.isArray(th)) {
    const pref = typeof th.preference === 'string' ? th.preference.trim() : '';
    if (PREFERENCE_VALUES.includes(pref)) out.theme = { preference: pref };
  }
  return out;
}

const HEX_RE = /^#[0-9a-f]{6}$/i;

// F1 开放的 5 个文字颜色角色（**只做校验白名单**；令牌映射与 UI 名在 src/font/color-roles.js）。
// 为什么这里要再写一份：宿主也 import 本文件，而 theme-layer.js 只进浏览器包 —— 两份必须一致，
// 由 test/verify-theme-layer.mjs 断言（有守卫的重复，好过拿不到的共享）。
const THEME_COLOR_ROLE_IDS = ["primary", "secondary", "tertiary", "caption", "dimmed"];

/** 角色色：只留已知角色，且每个角色必须同时有合法的 light 与 dark。 */
function readThemeColors(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const role of THEME_COLOR_ROLE_IDS) {
    const v = raw[role];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const light = typeof v.light === 'string' && HEX_RE.test(v.light.trim()) ? v.light.trim() : null;
    const dark = typeof v.dark === 'string' && HEX_RE.test(v.dark.trim()) ? v.dark.trim() : null;
    // 缺一套就整角色丢弃：服务要求成对，落单的那套在另一配色下会不可读。
    if (light && dark) out[role] = { light, dark };
  }
  return out;
}

/**
 * 玻璃色：**永远产出完整的一对** `{light, dark}`，绝不产出半对、绝不抛。
 * 三种入参形态都是真实存在的，都要认：
 *   · 一对 `{light, dark}` —— 面板写的新形态（开关关着时两侧同值，见 DEFAULTS.glassDarkSeparate）；
 *   · 标量 hex —— 旧存档（`migrateSettings` 会补成一对），以及**绕过迁移**的那些路径：
 *     出厂预设 `lib/glass-presets/*.json` 走 `sanitizePresetValues`（它盖当前版本号 ⇒ 迁移按"≥ 当前"短路），
 *     老预设定档/手改 config 的值也直传 ⇒ 不认标量就会把 author/night/vivid 静默洗成白釉；
 *   · 其它/残缺 —— 半对用存在的那一侧补齐两侧（保住用户选的色相），两侧都无效才回退到白釉基线。
 * 与 readThemeColors 的差别：那里「缺一套就整角色丢弃」是因为落单的角色在另一配色下会不可读；
 * 这里只有色相，对比度由 src/effects.js 的 weClampSurfaceColor 按主题兜底，所以残缺只补不丢。
 */
function readGlassColors(raw) {
  const out = { light: GLASS_COLOR_DEFAULT, dark: GLASS_COLOR_DEFAULT };
  if (typeof raw === 'string') {
    const v = raw.trim();
    if (HEX_RE.test(v)) { out.light = v; out.dark = v; }
    return out;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const light = typeof raw.light === 'string' && HEX_RE.test(raw.light.trim()) ? raw.light.trim() : null;
  const dark = typeof raw.dark === 'string' && HEX_RE.test(raw.dark.trim()) ? raw.dark.trim() : null;
  out.light = light || dark || out.light;
  out.dark = dark || light || out.dark;
  return out;
}

/**
 * 面板侧读「玻璃颜色」那一对。与上面的 `readGlassColors` 同族但**语义不同**，
 * 不许互相替代（ADR-0016 第二刀起玻璃包 glass-panel.js 的渲染器归位到这里 —— 主包写路径
 * `onGlassColor` 与玻璃子包的渲染器都要它，双消费方共享一份，防漂移）：
 *   · `readGlassColors`：**落盘/应用**口径 —— 缺省/残缺回 `GLASS_COLOR_DEFAULT`（白釉），
 *     因为写进设置的值必须是一个真颜色；
 *   · `panelGlassPair`：**面板显示**口径 —— 缺省/残缺回**空串**，空串只让色板行没有选中项，
 *     **不猜颜色**（猜错的代价是面板显示与实际不符）。
 * 形态：内部永远是一对 `{light, dark}`；标量（老预设定档直传）两侧同值；缺一侧用另一侧补。
 * 浏览器安全（无 Node API、无 document）—— 本文件整体会被内联进主 bundle，玻璃子包经
 * 主 bundle 的 HOST_BRIDGE 键集取同一份。
 */
function panelGlassPair(sel) {
  const clean = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : "");
  const raw = sel && sel.glassColor;
  if (typeof raw === "string") { const v = clean(raw); return { light: v, dark: v }; }
  if (!raw || typeof raw !== "object") return { light: "", dark: "" };
  const light = clean(raw.light) || clean(raw.dark);
  const dark = clean(raw.dark) || light;
  return { light, dark };
}

// F2 开放的排版角色（**只做校验白名单**；令牌名与基准表达式在 src/font/typography.js）。
// 与颜色角色同理：宿主也 import 本文件，而 theme-typography.js 只进浏览器包 ——
// 两份必须一致，由 test/verify-theme-layer.mjs 断言。
const THEME_TYPE_ROLE_IDS = ["markdown-h1", "markdown-h2", "markdown-h3", "markdown-h4",
  "markdown-base", "markdown-small", "markdown-code", "markdown-code-block",
  "markdown-table", "markdown-table-head", "xs-13", "xxs-12"];
// 偏移范围与 src/font/typography.js 的 THEME_SIZE_MIN/THEME_SIZE_MAX 必须一致（由守卫断言 ——
// 两份不能共用一个绑定：宿主只 import 本文件，而那个模块只进浏览器包）。

/** 字号（绝对值 px）：只留已知角色、只留 8–48 的整数（未设置 = 用 DSH 官方值）。 */
function readTypeSizes(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const role of THEME_TYPE_ROLE_IDS) {
    const v = raw[role];
    if (typeof v !== 'number' || !Number.isInteger(v) || v === 0) continue;
    if (v < 8 || v > 48) continue;
    out[role] = v;
  }
  return out;
}

/**
 * 角色字重（G4 字重两条路径之"角色级"）：只留已知角色、只留 100–900 的整数步进。
 * 与字号偏移同理 —— 不设置 = 用 DSH 官方字重（组合式里的字面量前缀）。
 */
function readTypeWeights(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const role of THEME_TYPE_ROLE_IDS) {
    const v = raw[role];
    if (typeof v !== 'number' || !Number.isInteger(v)) continue;
    if (v < 100 || v > 900) continue;
    out[role] = v;
  }
  return out;
}

/**
 * 角色字族（G4 字族细化）：只留已知角色、只留**族键**（内置键或 `sys:<本机字体>`）。
 * 存**族键**而不是 CSS 栈 —— 栈（含中文 fallback 链）由客户端 fontFamilyStack 解析，
 * 宿主不必知道字体栈长什么样（同一份键在两侧的含义一致）。
 */
function readTypeFamily(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const role of THEME_TYPE_ROLE_IDS) {
    const key = sanitizeFamilyKey(raw[role]);
    if (!key) continue;
    out[role] = key;
  }
  return out;
}

// G4/G3 开放的**组件**白名单：这里是**设置键**（=面板一行 = 持久化字段名），
// 与 CSS-module 的**模块名**不是一回事（id→模块名 / 钩子 / route 见 src/font/components.js）。
// 键名刻意保持稳定（`table` 不随模块名改成 `tableScroll`）⇒ 老设置零迁移。
// 与颜色/排版角色同理：宿主也 import 本文件，而 components.js 只进浏览器包 ——
// 两份必须一致，由 test/verify-component-fonts.mjs 断言。
const COMPONENT_FONT_KEYS = ["markdown", "codeBlock", "terminal", "table"];
const COMPONENT_FONT_SIZE_MIN = 6, COMPONENT_FONT_SIZE_MAX = 40;
const COMPONENT_FONT_WEIGHT_MIN = 100, COMPONENT_FONT_WEIGHT_MAX = 900;

/**
 * 组件字体：只留已知组件，只留三项（字号/字重/字族），且**值必须能安全进 CSS**。
 * 字族是唯一进 CSS 的字符串 ⇒ 走共享的 `sanitizeFamilyValue`（`sys:` 键 / 历史 CSS 栈
 * 两条形态都在它那里消毒）。宁可丢一个值，也不让设置文件里的字符串变成任意 CSS 注入。
 */
function readComponentFonts(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const key of COMPONENT_FONT_KEYS) {
    const v = raw[key];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const one = {};
    if (typeof v.size === 'number' && Number.isInteger(v.size)
      && v.size >= COMPONENT_FONT_SIZE_MIN && v.size <= COMPONENT_FONT_SIZE_MAX) one.size = v.size;
    if (typeof v.weight === 'number' && Number.isInteger(v.weight)
      && v.weight >= COMPONENT_FONT_WEIGHT_MIN && v.weight <= COMPONENT_FONT_WEIGHT_MAX) one.weight = v.weight;
    const family = sanitizeFamilyValue(v.family);
    if (family) one.family = family;
    if (Object.keys(one).length) out[key] = one;
  }
  return out;
}

function clampNum(v, lo, hi, fallback) {
  return typeof v === 'number' && v >= lo && v <= hi ? v : fallback;
}

/**
 * 轮播间隔的**唯一取值域**（分钟）。的根因就是这两条边界没有名字：
 * `rotationInterval` 是 `DEFAULTS_ONLY` 键（不持久化、没有 kind），
 * 而 `src/client.js` 的处理器用 `schemaRange("rotationInterval")` 去问它的范围 ⇒
 * `[undefined, undefined]` ⇒ `clampNum` 恒回落 `DEFAULTS.rotationInterval` 的 30（"选任何时间都无效"）。
 *
 * ⇒ 轮播间隔的真源是**轮播列表的字段**（`readRotationGroups` 与客户端同一个域），
 *    所以边界必须在这里具名、由两侧共同引用；别再让任何一个调用点去问 `KINDS`。
 */
const ROTATION_INTERVAL_MIN = 1, ROTATION_INTERVAL_MAX = 1440;
/** 轮播列表的**推进方式**。 */
const ROTATION_TRIGGER_VALUES = ['interval', 'videoEnd'];

/**
 * 轮播列表规范化（客户端与宿主同一套：两边只有回退间隔的来源不同）。
 */
function readRotationGroups(raw, fallbackInterval) {
  if (!Array.isArray(raw)) return [];
  const groups = [];
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue;
    const id = typeof g.id === 'string' && g.id ? g.id : '';
    if (!id) continue;
    groups.push({
      id,
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim() : '轮播列表',
      interval: clampNum(g.interval, ROTATION_INTERVAL_MIN, ROTATION_INTERVAL_MAX, fallbackInterval),
      order: g.order === 'random' ? 'random' : 'sequence',
      // 推进方式：按固定间隔（缺省 / 未知取值回退）/ 当前视频播完就换。
      // 旧存档缺这个字段 ⇒ 'interval'，行为逐字不变（加键是加性的，无需迁移）。
      trigger: ROTATION_TRIGGER_VALUES.includes(g.trigger) ? g.trigger : 'interval',
      wallpaperIds: Array.isArray(g.wallpaperIds)
        ? g.wallpaperIds.filter((x) => typeof x === 'string' && x)
        : [],
    });
  }
  return groups;
}
/**
 * **模式映射**（一层：面 → `'inherit' | 'custom'`）—— 用于 `glassMode`
 * （取代布尔映射 `glassChildren` / `glassIndependent`）。
 *
 * ⚠️ 纪律三条，全是**实测教训**：
 *   **① 缺省键取基线值**：`def`（由 `DEFAULTS.glassMode` 传入）是权威起点，不是"没这个键就空"。
 *      丢掉 `def` 会让 DEFAULTS 基线变成**死代码**（真实会话里恒为空表）⇒"控件在、开关滑杆动了没反应"。
 *      **`def` 必须从 `readOne` 传进来** —— 这是本函数存在的前提。
 *   **② 显式值一律保留**（`'custom'` 与 `'inherit'` 都要能存住）。
 *   **③ 非法取值一概忽略**（含旧版的布尔 `true`）：旧布尔由 `migrateSettings` 在消毒**之前**
 *      转换，所以到这里只剩字符串。
 */
function readModeMap(raw, def) {
  const base = (def && typeof def === 'object' && !Array.isArray(def)) ? Object.assign({}, def) : {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || !k || k.length > 64) continue;
    if (v === 'inherit' || v === 'custom' || v === 'off') base[k] = v;
  }
  return base;
}

/** 壁纸属性：只收标量值，字符串限长（防设置文件被灌爆）。 */
function readUserProps(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || !k || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const inner = {};
    for (const [n, val] of Object.entries(v)) {
      if (typeof n !== 'string' || !n) continue;
      if (typeof val === 'string') inner[n] = val.slice(0, 2000);
      else if (typeof val === 'number' || typeof val === 'boolean') inner[n] = val;
    }
    out[k] = inner;
  }
  return out;
}

/** 实时渲染失败记忆：值只收 true（兼容旧值）与两个已知原因。 */
function readLiveFailures(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k && (v === true || v === 'timeout' || v === 'stall')) out[k] = v;
  }
  return out;
}

/**
 * 每壁纸 SceneScript 信任覆盖：`{ [wallpaperId]: 'off' | 'isolated' | 'trusted' }`。
 * 逐壁纸缺项 = trusted（兼容优先回退；DEFAULTS.sceneScriptTrust 本身的基线是空映射）。逐条校验、丢弃未知档与
 * 空/超长键 —— 坏的一条不该把其它壁纸的显式选择一起作废。
 *
 * **不设独立条数上限（#622）**：这里绝不能静默截断。缺键按 trusted 解释，丢一条显式
 * off / isolated 就等于把用户的限制悄悄升级成完全信任。条数只受设置写入体的 64 KiB
 * 硬上限约束；超限会返回 413，而不是 200 后截断。
 */
function readScriptTrustMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || !k || k.length > 256) continue;
    if (!SCENE_SCRIPT_TRUST_VALUES.includes(v)) continue;
    out[k] = v;
  }
  return out;
}

/** 单个键的取值（`def` 已在调用处按 key 取好）。 */
function readOne(meta, raw, key, def) {
  const v = raw ? raw[key] : undefined;
  switch (meta.kind) {
    case 'num': {
      const lo = typeof meta.min === 'string' ? CONSTS[meta.min] : meta.min;
      const hi = typeof meta.max === 'string' ? CONSTS[meta.max] : meta.max;
      return clampNum(v, lo, hi, def);
    }
    case 'enum': return meta.values.includes(v) ? v : def;
    case 'bool': return typeof v === 'boolean' ? v : def;
    // 旧档 / 旧预设的布尔值（v11 及更早 pauseOnBattery 是裸布尔）：true = 电池时暂停。
    // 放在 readOne 而不是只放 migrateSettings：sanitizePresetValues（盖当前版本号）与手改 config 都会绕过版本迁移。
    case 'batteryPolicy':
      if (typeof v === 'boolean') return v ? 'pause' : 'off';
      return BATTERY_POLICY_VALUES.includes(v) ? v : def;
    case 'const': return def;
    case 'hex': return typeof v === 'string' && HEX_RE.test(v) ? v : def;
    case 'themeColors': return readThemeColors(v);
    case 'glassColors': return readGlassColors(v);
    case 'typeSizes': return readTypeSizes(v);
    case 'typeWeights': return readTypeWeights(v);
    case 'typeFamily': return readTypeFamily(v);
    case 'familyKey': return sanitizeFamilyKey(v) || def;
    case 'componentFonts': return readComponentFonts(v);
    case 'str': return typeof v === 'string' ? v : def;
    // 选择器清单：**消毒而不是"修好它"** —— 不合法的单条整条丢（见函数头注释）。
    case 'extraSelectors': return sanitizeExtraGlassSelectors(v);
    case 'strArray': return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : def;
    // 内容分级的「勾选集合」（v7）：只留白名单内的档、按规范顺序去重；**空集合回退到 DEFAULTS 的基线集合** ——
    // 一个都不勾等于"什么都不许播"，那只会让用户以为坏了（UI 也不许取消最后一个）。
    case 'ratingSet': {
      // 旧档单档字符串也认（v7 前、用户层旧预设、手改 config）——映射见 LEGACY_RATING_SETS。
      if (typeof v === 'string') return (LEGACY_RATING_SETS[v] || def.slice()).slice();
      if (!Array.isArray(v)) return def.slice();
      const picked = RATING_TIER_VALUES.filter((tier) => v.includes(tier));
      return picked.length ? picked : def.slice();
    }
    // 类型筛选的「勾选集合」（v8）：同 ratingSet —— 只留白名单内的档、按规范顺序去重；
    // **空集合回退到 DEFAULTS 的基线集合**（UI 不许取消最后一个，一个都不勾等于网格空白）。
    case 'typeSet': {
      // 旧档单档字符串也认（v8 前、用户层旧预设、手改 config）——映射见 LEGACY_TYPE_FILTERS。
      if (typeof v === 'string') return (LEGACY_TYPE_FILTERS[v] || def.slice()).slice();
      if (!Array.isArray(v)) return def.slice();
      const picked = TYPE_TIER_VALUES.filter((tier) => v.includes(tier));
      return picked.length ? picked : def.slice();
    }
    // 头像文件名：只认宿主落盘的那种形状（见 AVATAR_FILE_RE）。**不"修好它"** ——
    // 名字是 `<img>` 的缓存键，修剪过的名字会让"换了图却还吃旧缓存"这件事无从判断；
    // 不合法即作废（空串 = 未设置），重新导入一次即可。
    case 'avatarFile': return typeof v === 'string' && AVATAR_FILE_RE.test(v) ? v : def;
    // 吉祥物立绘的文件名与显示盒（同一条"不修好它、不合法即作废"的口径）。盒在形状
    // 之外还限**设计上限**（MASCOT_BOX_MAX_W/H）：形状合法的 `999x999` 不是合法的盒。
    case 'mascotFile': return typeof v === 'string' && MASCOT_FILE_RE.test(v) ? v : def;
    case 'thinkingFile': return typeof v === 'string' && THINKING_FILE_RE.test(v) ? v : def;
    case 'mascotBox': {
      if (typeof v !== 'string' || !MASCOT_BOX_RE.test(v)) return def;
      const bx = v.indexOf('x');
      const bw = Number(v.slice(0, bx));
      const bh = Number(v.slice(bx + 1));
      return (bw >= 1 && bw <= MASCOT_BOX_MAX_W && bh >= 1 && bh <= MASCOT_BOX_MAX_H) ? v : def;
    }
    case 'map': return (v && typeof v === 'object' && !Array.isArray(v)) ? Object.assign({}, v) : {};
    // 按模型的助手头像表：`{ "<provider>/<model>": "<文件名>" }`。
    // **逐条丢弃而不是整表作废**：一条坏键不该把用户配好的其它模型一起清掉（与 'map' 的
    // "整块照抄"不同，这里每个值都能独立判定）。键与值各走自己的白名单正则 —— 路径穿越在
    // 这一步就不可能（模型键拒绝空段与独立的点段，文件名只认固定前缀、不含目录分隔符）。
    // 条数上限防无界增长；超出的按键序截断（读是确定的，不随对象插入序抖动之外的方式变化）。
    case 'modelAvatarMap': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
      const out = {};
      let n = 0;
      for (const k of Object.keys(v)) {
        if (n >= AVATAR_MODEL_MAX) break;
        if (!MODEL_AVATAR_KEY_RE.test(k)) continue;
        const name = v[k];
        if (typeof name !== 'string' || !MODEL_AVATAR_FILE_RE.test(name)) continue;
        out[k] = name;
        n++;
      }
      return out;
    }
    // ⚠️ `def` **必须**传进去（见 readModeMap 头注释）：丢掉它等于把这个键的 DEFAULTS 基线值变成
    //    死代码 —— 真实会话里恒为 `{}`，那就是"控件在、开关滑杆动了没反应"的根因。
    case 'modeMap': return readModeMap(v, def);
    case 'surfacePolicy': return Object.fromEntries(meta.ids.flatMap(id =>
      v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, id)
        && (v[id] === 'auto' || v[id] === 'native') ? [[id, v[id]]] : []));
    case 'disabledMap': return Object.fromEntries(meta.ids.flatMap(id =>
      v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, id)
        && v[id] === false ? [[id, false]] : []));
    case 'props': return readUserProps(v);
    case 'failures': return readLiveFailures(v);
    case 'scriptTrustMap': return readScriptTrustMap(v);
    case 'groups': return readRotationGroups(v, DEFAULTS.rotationInterval);
    default: throw new Error('settings-schema: 未知 kind ' + meta.kind + '（键 ' + key + '）');
  }
}

/** kind 里用常量名表达 min/max（如 ropeScale）时的解析表。 */
const CONSTS = { ROPE_SCALE_MIN, ROPE_SCALE_MAX };

// ── F3：字体集（`fontsets/<id>.json`）的共享内核 ──────────────────────────────
/**
 * 字体集**正文**的键集 = 全部持久化字体键（**不含** `fontCustom`：总开关留在 settings 里）。
 * 宿主写文件、读文件、导入导出与校验都用这一份 ⇒ 不会出现两份清单。
 * 依赖：每个键都必须在 `KINDS` 里（`sanitizeFontset` 按它的 kind 消毒）—— 由守卫钉住。
 * ⚠️ **加键是加性的**：老文件缺这个键 ⇒ 消毒时回落 DEFAULTS 基线（空），无需迁移；因此
 * `FONTSET_SCHEMA_VERSION` 不随加键升 —— 升版本会让**所有**已导出的 `.json` 变成"读不懂"。
 *
 * ⚠️ 归属（字体系统拆成独立子包之后，务必先读这一段再动字体键）：
 *    （正本 = ADR-0013 **D20**，落地说明见
 *    `docs/adr/0014-subpackage-contract.md` 与 `docs/adr/0013-bundle-multi-component-rows.md` D20）。
 *    ⇒ **键名、DEFAULTS 基线、kind、消毒、持久化、`selection`/`setSetting`/`emit` 全部留在这里**，
 *      字体的浏览器半边（`packages/fonts/**`）只随包走**渲染器与描述符**。
 *    ⇒ 拆包**没有**把状态分家：`FONTSET_KEYS` 的每个键仍然只有这一个定义点。
 *    ⇒ 子包**不持键、不持久化、不注册 `settings.section`**；它读值只经主包构造的渲染 ctx。
 *    为什么不让键跟着包走：那会把 settings 的**单写者**（M4=0）拆成两个，并制造存档兼容问题。
 */
const FONTSET_KEYS = ['themeColors', 'themeDarkSeparate', 'themeSize', 'themeWeight', 'themeFamily', 'globalFamily', 'componentFonts'];

/** 字体集文件的 `$schema` 版本。读不懂的版本一律**拒绝并说明**，不猜、不静默降级。 */
const FONTSET_SCHEMA_VERSION = 1;
const FONTSET_SCHEMA_TAG = 'dsh-we/fontset@' + FONTSET_SCHEMA_VERSION;

/**
 * 一次性迁移产物的 id（落在**用户层**）。客户端在活动 id 还未知时也拿它当写目标
 * ⇒ 两端必须同一个字面量（这里就是那份单一真源）。
 * ⚠️ 随包预设**不许**用这个名字：同 id 时用户层胜，那份随包预设会被永久遮住。
 */
const FONTSET_MIGRATED_ID = 'default';

/**
 * 字体集 id 的形状：只允许**单段**文件名安全字符（路径分隔符与 `..` 进不来，因为 `.` 不在表内）。
 * `FONTSET_RESERVED_IDS` 是保留段：它们与子资源路径同名，当 id 用会让路由分派歧义
 * ⇒ 一律不许。
 */
const FONTSET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const FONTSET_RESERVED_IDS = ['import', 'export'];
function isFontSetId(v) {
  return typeof v === 'string' && FONTSET_ID_RE.test(v) && !FONTSET_RESERVED_IDS.includes(v);
}

/**
 * 规范化一份字体集正文（未信任输入：磁盘上的文件 / 导入的文件 / PUT 上来的 body）。
 * 逐键走 `readOne` —— 与 settings **共用同一条消毒路径**，避免"同一个键两套宽严口径"
 * （那种分叉会让"存进去的"与"读出来的"悄悄不同）。缺键回落 DEFAULTS 该键值；非对象视作空集
 * （形状与版本由调用方判，见 packages/fonts/lib/routes/fontsets.js）。
 */
function sanitizeFontset(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const key of FONTSET_KEYS) out[key] = readOne(KINDS[key], src, key, DEFAULTS[key]);
  return out;
}

/**
 * 按 schema 规范化一份设置。
 *
 * ⚠️ **字体键（`FONTSET_KEYS`）不在这里**：它们住 `fontsets/<id>.json`（D1），
 * 不进 settings blob。但它们的 kind 元数据**仍留在 `KINDS` 里** —— `sanitizeFontset`
 * 要按同一份 kind 消毒（一条消毒路径，两处宽严不会分叉）。所以：
 *   · **settings 的持久化白名单 = `KINDS` − `FONTSET_KEYS`**（下面两处 `continue` 就是这条）；
 *   · **字体集正文的键集 = `FONTSET_KEYS`**（`sanitizeFontset`）。
 * @param raw 未信任的输入（localStorage 缓存 / PUT 上来的 JSON）
 * @param side 'client' | 'host' —— 宿主侧不收 CLIENT_ONLY 的键
 */
/**
 * 设置形状的**一次性迁移**（R3b）。按 `settingsVersion` 分档：
 *   · **v1 → v2**（没有版本号 = 引入版本号之前的档）：**丢弃**旧的 `glassIndependent`。
 *     那两条 `sidebar: true` / `sidebarContent: true` 是**旧默认值的残留**，不是用户的选择 ——
 *     修好默认值机制之前 `glassOverrides` 恒空 ⇒ 独立档**从未真正生效过**。
 *     留着它等于让"全局参数对侧栏无效"这个已被判定为缺陷的行为**永久留在老用户身上**。
 *   · **v2 → v3**：布尔开关 `glassIndependent` 改名并改形为 `glassMode`（`'inherit' | 'custom'`）。
 *     这时 `true` **只可能**来自用户的显式操作（v2 的默认已全是 `false`）⇒ **翻译成 `'custom'`
 *     保留下来**（与 v1 的"残留"不同：这一次丢的是用户的真实选择，不能丢）。
 *   · **v3 → v4**：**刻度换算**（R4 量纲统一）。各面共用规范刻度（模糊 0–60 px · 透明度 0–100 %）
 *     之后，旧数值必须换到新刻度上，否则同一个数字会指向另一个位置（观感全变）。
 *     换算法按参数的**性质**分两类 —— 这是本档最容易做错的地方：
 *       · **位置量（有曲线）**：透明度那几项。按**占比**换算（`×新上界/旧上界`），于是
 *         "归一化位置"不变 ⇒ 观感逐点不变（曲线在 glass.js / effects.js 里同步改分母）。
 *       · **直接量（无曲线）**：`sidebarBlur` 直接就是 px（`--we-sidebar-blur: <x>px`）。
 *         对它换算**会改观感**（16px 变成 4.8px）⇒ 只**钳制**到新上界 60，不乘系数。
 *         代价：旧值 > 60 的用户（0–200 档的最上段）会被钳到 60px —— 那是刻度的真实上限，
 *         而且背景模糊在 60px 以上早已观感饱和。
 *   · 版本号 ≥ 当前 ⇒ **原样返回**：迁移是一次性动作，不是每次读档都跑的逻辑（幂等）。
 *   · **v5 → v6**：`glassColor` 从**标量 hex** 变成**一对** `{light, dark}`（分主题玻璃色）。
 *     旧标量 = "一个颜色同时用于两套" ⇒ 两侧都写它，`glassDarkSeparate` 保持 DEFAULTS 的 `false`
 *     ⇒ 观感逐位不变。
 *     ⚠️ 这一步与 `readGlassColors` 的"认标量"**不是二选一，而是两层**：
 *       · 读容忍（readGlassColors 认标量 ⇒ 两侧同值）是**必需**的兜底：手工编辑过的档、
 *         测试台架的 selection 都**不过迁移**（预设那条路还显式盖当前版本号短路）。
 *       · 迁移是**一次性**动作：让存档形状收敛到当前刻度，否则每次读档都要重新解释一遍旧形态，
 *         而"存档形状"这件事本身没有守卫能钉住（守卫只能钉读出来的值）。
 *     两层都留：删读容忍 ⇒ 老预设立刻变白；删迁移 ⇒ 旧档永久停在标量形态（今天看不出，
 *     下次有人动 reader 时就是静默变白）。守卫见 test/verify-client.mjs 的玻璃色迁移判据。
 *   · **v8 → v9**：玻璃明暗档 `glassScheme` 的**历史用户**迁移。旧档没有这个键
 *     ⇒ 补 `'auto'`（跟随宿主当前明暗），把浅色玻璃观感还回来；
 *     显式写过 dark / light 的档不动，**空壳档**（没有版本号）不迁 ⇒ DEFAULTS 的 `'dark'`
 *     （新装 / 空档仍是深色玻璃）。
 *   · **v9 → v10**：① 无门控面的「关」升格为显式第三态 `off` ——
 *     旧面板把关闭写成 `custom` + 参数归零，迁移只认"该面 transparency / blur 全为 0"
 *     的 custom 档，翻成 `off` 并保留参数（切回自定义即恢复原值）；设置窗 / 内容面
 *     （策略原生）与对话框（thinkingNative）不迁。② 文字胶囊从"值即状态"并入
 *     `glassMode.capsule`（blur=0 ⇒ off、8+#ffffff ⇒ 跟随、其余 ⇒ 自定义），观感不变。
 * ⚠️ 只在**两侧共用**的消毒入口调用 ⇒ 宿主与客户端不会各迁一次，也不会只迁一边。
 */
function migrateSettings(raw) {
  const v = Number(raw && raw.settingsVersion);
  if (Number.isFinite(v) && v >= SETTINGS_VERSION) return raw;
  const out = Object.assign({}, raw);
  const legacy = out.glassIndependent;
  if (v >= 2 && legacy && typeof legacy === 'object') {
    const mode = Object.assign({}, GLASS_MODE_DEFAULTS);
    for (const [k, on] of Object.entries(legacy)) if (on === true) mode[k] = 'custom';
    out.glassMode = mode;
  }
  delete out.glassIndependent;      // v1 的残留 / v2 的布尔开关，到这里都退出历史
  delete out.glassOverrides;        // v<当前 的档里可能还留着那张能力表（已删除的键）
  // ── v → v5：「要不要玻璃」这一层**退役**（关并不能如预期回到原生纯色，
  //    而要做到"关得像样"得连令牌层一起回退 ⇒ 删掉这一层）。旧档里那两类键直接丢弃：
  //      · `glassWindow`（「设置窗口液态玻璃」）—— 功能由「设置窗口玻璃·独立配置」接管，
  //        行为与"开启时"一致（本面恒挂门控属性）；
  //      · `glassChildren`（每个子面"要不要玻璃"）—— 恒为"要"，不再是用户可选项。
  delete out.glassWindow;
  delete out.glassChildren;
  // ── v → v4：刻度换算（从任何更早的档来都要做 —— 它们的数值都在旧刻度上）──────────
  //    ⚠️ 只对 v<4（以及没有版本号的老档）生效：v4 起就是新刻度，再换算一次会把
  //    已经在新刻度上的值二次缩放（55 → 92）。v4→v5→v6→v7 的档也必须**跳过**这一段 ——
  //    **别靠「v >= SETTINGS_VERSION 早退」隐式保证**：SETTINGS_VERSION 一抬高这层保证就消失，
  //    必须显式判档（判据：test/verify-settings-namespaces.mjs ④ 与 verify-client ③）。
  const preV4Scale = !(Number.isFinite(v) && v >= 4);
  const asNum = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
  const rescale = (key, factor, max) => {
    const x = asNum(out[key]);
    if (x === null) return;
    out[key] = Math.min(max, Math.round(x * factor));
  };
  if (preV4Scale) {
    rescale('glassAlpha', 100 / 60, 100);            // 0–60  → 0–100（位置量）
    rescale('sidebarAlpha', 1 / 2, 100);             // 0–200 → 0–100（位置量）
    rescale('sidebarContentAlpha', 100 / 80, 100);   // 0–80  → 0–100（位置量）
    // 三个「子项独立值」的透明度键与全局同刻度（旧档里它们也是 0–60）
    for (const k of ['settingsWindowTransparency', 'floatersTransparency', 'leftSidebarTransparency']) {
      rescale(k, 100 / 60, 100);
    }
  }
  // 模糊：**只钳制不换算**（它直接就是 px，理由见上）
  const sb = asNum(out.sidebarBlur);
  if (sb !== null) out.sidebarBlur = Math.min(60, Math.round(sb));
  // ── v → v6：`glassColor` 从**标量 hex** 变成**一对** `{light, dark}`。
  //    旧档里的那个标量 = "一个颜色同时用于两套" ⇒ 两侧都写它，开关缺键时回退 DEFAULTS 的 false，
  //    观感逐位不变（深色下的实际取色仍由 weClampSurfaceColor 按主题钳制）。
  //    ⚠️ 只有带了旧版本号的档会走到这里：`sanitizePresetValues` 盖当前版本号绕过迁移，
  //    所以 readGlassColors 必须自己认标量（用户层旧预设与手改 config 仍可能是标量）。
  if (typeof out.glassColor === 'string') {
    out.glassColor = { light: out.glassColor, dark: out.glassColor };
  }
  // ── v → v7：`contentRatingFilter` 从**单档枚举**变成**勾选集合**（数组）。
  //    旧档是"累积上限"语义（单选一档 = 允许它及其更低的档），翻译成等价集合，
  //    保证"允许哪几档播"完全不变：all ⇒ 四档全勾、everyone ⇒ 仅全年龄、
  //    pg13 ⇒ 全年龄+PG13、mature ⇒ 全年龄+PG13+成人、unrated ⇒ 仅未分级；
  //    认不得的旧值 ⇒ 回落只勾全年龄（fail-closed，与 enum 时代回退 DEFAULTS 的处置一致）。
  if (typeof out.contentRatingFilter === 'string') {
    out.contentRatingFilter = LEGACY_RATING_SETS[out.contentRatingFilter] || ['everyone'];
  }
  // ── v → v8：`typeFilter` 从**单档枚举**变成**勾选集合**（数组，与 contentRatingFilter
  //    同款）。旧档 `all` ⇒ 四档全勾（=不限类型）；具体档 ⇒ 仅那一档；认不得的旧值
  //    ⇒ 四档全勾（与 enum 时代回落「全部」的处置一致）。
  if (typeof out.typeFilter === 'string') {
    out.typeFilter = LEGACY_TYPE_FILTERS[out.typeFilter] || TYPE_TIER_VALUES.slice();
  }
  // ── v → v9：玻璃明暗档的**历史用户**迁移 ──────────────────────────────────────
  // 早期玻璃只是叠在宿主浅/深令牌上的一层，用户实际用过「浅色玻璃」；后来的外观重构把玻璃
  // 固定成深色，这批人升级后观感被抹掉。旧档里没有 `glassScheme` ⇒ 落 `'auto'`（跟随宿主当前明暗），
  // 让他们的观感回来。
  // ⚠️ **只补缺键，且只补「真存过盘」的档**（`v` 有限 = 这份档带过版本号）：
  //    · 显式写过 dark / light 的档（含 v8 之后用户自己选的）一个都不动；
  //    · 形状是空壳（宿主没有 settings 段 ⇒ 传 null；组件自造的 `{}`）不算"用过旧版"，
  //      保持 DEFAULTS 的 'dark'（空壳档回退与重置基线）；作者预设 factory-author 的新装值也是深色。
  //    判据见 test/verify-settings-namespaces.mjs ⑩。
  if (Number.isFinite(v) && !Object.prototype.hasOwnProperty.call(out, 'glassScheme')) out.glassScheme = 'auto';
  // ── v → v10：无门控面的「关」从"值归零"升格为显式第三态 ─────────────────────
  // v9 及更早，面板把「关闭」表达成 `glassMode[id]='custom'` + 该面所有参数为 0：
  // 既不可区分（与用户把滑杆拖到 0 相同），也不可逆（切回自定义会写死 40/12）。
  // v10 起 `off` 是 glassMode 的第三种值，参数原样保留 ⇒ 切回即恢复。
  // ⚠️ 只迁**值即关**的四个面：设置窗 / 内容面的关是 `glassSurfacePolicy='native'`，
  //    对话框的关是 `thinkingNative` —— 它们参数为 0 只可能是用户自己拖到底，不能改语义。
  // 迁移条件 = "旧面板写出来的形态"：custom 且该面的 transparency / blur **全部**为 0。
  if (out.glassMode && typeof out.glassMode === 'object') {
    const mode = Object.assign({}, out.glassMode);
    for (const id of ['thinkingTrigger', 'floaters', 'filePreview', 'hoverCard']) {
      if (mode[id] !== 'custom') continue;
      const ps = ['transparency', 'blur'];
      if (ps.every((p) => Number(out[childGlassKey(id, p)]) === 0)) mode[id] = 'off';
    }
    // 文字胶囊：旧档只有两个参数（capsuleBlur / capsuleColor），"状态"是从值反推的：
    //   blur=0 ⇒ 关；8+#ffffff ⇒ 跟随（inherit 的 followValues）；其余 ⇒ 自定义。
    // v10 起状态住在 glassMode.capsule，参数只在 custom 档生效；这里按旧口径补齐一次。
    if (mode.capsule === undefined) {
      const hasBlur = out.capsuleBlur !== undefined && out.capsuleBlur !== null;
      const blurNum = Number(out.capsuleBlur);
      const color = String(out.capsuleColor || '').toLowerCase();
      if (hasBlur && Number.isFinite(blurNum) && blurNum === 0) mode.capsule = 'off';
      else if ((hasBlur && Number.isFinite(blurNum) && blurNum !== 8) || (color && color !== '#ffffff')) mode.capsule = 'custom';
    }
    out.glassMode = mode;
  }
  // ── ropeShown 的 DEFAULTS 基线已恢复为 true ─────────────────────────────────
  // 不再把 v < 11 存档里的 ropeShown: true 强制改回 false；缺键回落 DEFAULTS 的 true，
  // 显式存过的 true / false 均原样保留。
  return out;
}

function sanitizeFromSchema(raw, side) {
  if (!raw || typeof raw !== 'object') {
    // 宿主由调用方判空；客户端回落到 DEFAULTS 基线对象（两侧同一套判据的客户端半边）
    return side === 'host' ? null : Object.assign({ id: '' }, DEFAULTS);
  }
  const src = migrateSettings(raw);
  const out = {};
  for (const [key, meta] of Object.entries(KINDS)) {
    if (side === 'host' && CLIENT_ONLY.includes(key)) continue;
    if (FONTSET_KEYS.includes(key)) continue; // D1：字体值住字体集文件，不住 settings blob
    const def = key === 'id' ? '' : DEFAULTS[key];
    out[key] = readOne(meta, src, key, def);
  }
  return out;
}

/** 持久化的白名单（客户端 PUT / localStorage 只带这些键；id 在前，保持既有形状）。 */
function serializeSettings(sel) {
  const s = sel && typeof sel === 'object' ? sel : {};
  const out = { id: typeof s.id === 'string' ? s.id : '' };
  for (const key of Object.keys(KINDS)) {
    if (key === 'id') continue;
    if (FONTSET_KEYS.includes(key)) continue; // D1：同上 —— 字体值走字体集通道
    out[key] = s[key];
  }
  return out;
}

// ── 设置命名空间（本分支的语义层：per-component 子段 + 单一写入者）────────────────
// 上游版**没有这一层**（所有键同段、`PUT /settings` 整段覆盖）。本分支在追版本后把这一层
// 重新贴回上游 schema 之上 —— 键集与 `sanitizeFromSchema` 的白名单逐键对账，判据见
// `test/verify-settings-namespaces.mjs`。
const SETTINGS_NAMESPACES = {
  // 壁纸选择 + 播放 + 层位置（含 5 个"跨簇共用但唯一归属"的键：layerPositionX/Y/Scale、userProps、noticeSeen）
  core: [
    'id', 'hiddenIds', 'workshopSort', 'workshopQuery', 'workshopTags',
    'workshopMaxConcurrent', 'workshopMaxDownloads', 'workshopCellId', 'workshopShowTasks', 'rotationEnabled', 'rotationGroupId', 'rotationGroups', 'rotationSeeded',
    'rotationLiveInterval', 'pictureSlideSeconds',
    'playbackRate', 'videoVolume', 'videoAudioEnabled', 'fpsCap', 'sceneLive', 'sceneLiveFps', 'playbackMode', 'sceneMouseParallax',
    'sceneAutoQuality', 'sceneSoftRenderPause', 'sceneRenderQuality', 'sceneRenderDpr', 'sceneAntiAliasing',
    'uploadMaxBytes', 'liveBootDelay', 'liveGlassBlurYield', 'liveShellBlurYield', 'sceneLiveFailures', 'sceneScriptTrust', 'autoPauseEnabled', 'pauseOnIdle', 'idleProbeEnabled', 'pauseOnSettings', 'pauseOnCovered', 'pageOcclusionEnabled', 'pauseOnHidden', 'pauseOnBlur', 'pauseOnBattery', 'startPaused',
    'flip', 'objectFit', 'contentRatingFilter', 'typeFilter', 'folderFilter', 'orientationFilter', 'pickerLayout', 'edgeCompat',
    'userProps', 'noticeSeen', 'presetGuideDismissed', 'perfEnabled', 'perfFloat', 'sidebarUiEnabled', 'layerPositionX', 'layerPositionY', 'layerScale',
  ],
  // 玻璃 / 材质 / 侧栏 / 过渡（`accent`、`glassMode` 与皮肤让路之外的整套玻璃登记表都在这里）
  appearance: [
    'scrim', 'chatVeil', 'border', 'blur', 'wallpaperBlur', 'backgroundBrightness', 'backgroundContrast',
    'backgroundSaturate', 'wallpaperOpacity', 'switchTransition', 'switchTransitionDir',
    'switchTransitionSpeed', 'accent', 'glassAlpha', 'settingsMaskStrength', 'settingsMaskBlur', 'skinThemeCoexist', 'glassColor', 'glassDarkSeparate',
    'glassFidelity', 'glassOptics', 'glassOpticsSurfaces', 'glassSettingsCardsClear', 'glassSettingsWindowClear', 'glassGlareShape', 'glassGlareScale', 'glassGlareBrightness', 'glassSheenStrength', 'capsuleBlur', 'capsuleColor', 'chatGlassFidelity', 'leftSidebarGlass',
    'leftSidebarCornerRadius', 'leftSidebarSquareTL', 'leftSidebarSquareTR', 'leftSidebarSquareBR',
    'leftSidebarSquareBL', 'rightSidebarCornerRadius', 'rightSidebarSquareTL', 'rightSidebarSquareTR',
    'rightSidebarSquareBR', 'rightSidebarSquareBL', 'titlebarGlass', 'thinkingGlass', 'thinkingNative', 'composerNative', 'codeBannerNative', 'codeBannerUnstick', 'glassBootHold', 'tableReadability', 'chatBottomClip',
    'glassMode', 'glassSurfacePolicy', 'floaterSolidBase', 'marketStickyClip', 'marketStickyFade',
    'settingsWindowTransparency', 'settingsWindowBlur', 'conversationColor',
    'thinkingTriggerTransparency', 'thinkingTriggerBlur', 'floatersTransparency', 'floatersBlur',
    'filePreviewTransparency', 'filePreviewBlur', 'hoverCardTransparency', 'hoverCardBlur',
    'leftSidebarTransparency', 'leftSidebarBlur', 'titlebarTransparency', 'titlebarBlur',
    'sidebarGlass', 'sidebarFullClear', 'sidebarFollowGlobal', 'sidebarBlur', 'sidebarAlpha',
    'sidebarColor', 'sidebarContentAlpha', 'sidebarContentColor', 'extraGlassSelectors',
    'themeMode', 'themeFollowSystem', 'glassScheme', 'glassThemeBase', 'glassInnerCornersBeta', 'glassBetaStatusDock',
    'bootAnimationEnabled', 'bootAnimationStyle',
    'thinkingIndicatorEnabled', 'thinkingIndicatorMode', 'thinkingIndicatorSize', 'thinkingIndicatorPixelCrisp', 'thinkingIndicatorFile', 'thinkingIndicatorMeta',
  ],
  // 吉祥物 + 头像 + 皮肤让路（`skinYieldRestore*` 是"皮肤让路 ↔ 轮播交互"的跨簇共用键）
  mascot: [
    'ropeShown', 'ropeForm', 'ropeScale', 'avatarEnabled', 'avatarSize', 'avatarRadius',
    'avatarAiRepeatRows', 'avatarModelEnabled', 'avatarModelImages',
    'assistantBubbleEnabled', 'assistantBubbleCustomColor', 'assistantBubbleColor', 'assistantBubbleOpacity',
    'assistantBubbleBlur', 'assistantBubbleRadius', 'assistantBubbleTailRadius',
    'assistantBubblePadY', 'assistantBubblePadX', 'assistantBubbleBorder', 'assistantBubbleShadow',
    'assistantBubbleMaxWidth',
    'avatarUserImage', 'avatarAiImage', 'mascotImage', 'mascotImageBox',
    'skinYieldRestoreId', 'skinYieldRestoreRotation',
  ],
  // 点击 / 拖尾特效
  fx: [
    'fxEnabled', 'fxClick', 'fxClickStyle', 'fxClickSize', 'fxClickGlow', 'fxTrail', 'fxTrailStyle',
    'fxTrailLength', 'fxTrailWidth', 'fxTrailGlow', 'fxOpacity', 'fxBlend', 'fxColorMode', 'fxColor',
  ],
  parallax: [
    'parallaxEnabled', 'parallaxBg', 'parallaxMascot', 'parallaxUi', 'parallaxPlugin',
    'parallaxUiChatDepth', 'parallaxUiComposerDepth', 'parallaxUiSidebarDepth', 'parallaxUiBubbleDepth',
    'parallaxPluginDepths', 'parallaxSmooth',
  ],
  // 字体壳 + UI 配色 + 主题跟随（字体值本身不在这里 —— 它们住字体集，见 FONTSET_KEYS）
  typeColor: [
    'fontCustom', 'textShadow', 'caretColor', 'uiColorCustom', 'uiColorSend', 'uiColorLink', 'uiColorFileIcon',
    'uiColorTab', 'uiColorDeepDiving',
  ],
  // 适配器 + 媒体集成（`adapterTarget` 是跨簇共用键，归这里）
  media: ['audioSource', 'adapterTarget', 'mediaIntegration'],
};

/** 组件簇名（**只有这 7 个有路由**：`meta` 不在这张表里 ⇒ `/settings/meta` 是未知 ns ⇒ 404）。 */
const SETTINGS_NAMESPACE_NAMES = Object.keys(SETTINGS_NAMESPACES);

/**
 * 元数据簇：`settingsVersion` **只由规范化路径写**（`sanitizeFromSchema` 的 `migrateSettings` 每次
 * 读写都会碰它），因此**不给它组件路由** —— 否则每个簇的 PUT 都能改版本号，等于把"每次写入都盖章"
 * 这条不变量拆成 7 份。它仍属宿主持久白名单，所以对账时要算进 `meta`
 * （白名单键数由 `test/verify-settings-namespaces.mjs` 现算 —— 此处不抄数字）。
 */
const SETTINGS_META_NAMESPACE = 'meta';
const SETTINGS_META_KEYS = ['settingsVersion'];

/** 键 → 簇 的反查表（模块加载时建一次；`settingsNamespaceOf` 的 O(1) 实现）。 */
const SETTINGS_NAMESPACE_BY_KEY = (() => {
  const map = new Map();
  for (const ns of SETTINGS_NAMESPACE_NAMES) for (const key of SETTINGS_NAMESPACES[ns]) map.set(key, ns);
  for (const key of SETTINGS_META_KEYS) map.set(key, SETTINGS_META_NAMESPACE);
  return map;
})();

/**
 * 某个键属于哪个簇：组件键 → 簇名；元数据键 → `'meta'`；**不在宿主持久白名单里的键 → `''`**
 * （`DEFAULTS_ONLY` / `CLIENT_ONLY` / `FONTSET_KEYS` / 未知键都是 `''`）。
 *
 * ⚠️ 调用点必须把 `''` 当"不进宿主设置段"处理 —— **不要**拿它去拼 `/settings/<ns>` 路由
 * （客户端差分就是这么用的：`''` 的键只留在 localStorage，不发请求）。
 */
function settingsNamespaceOf(key) {
  return SETTINGS_NAMESPACE_BY_KEY.get(key) || '';
}
export {
  DEFAULTS, KINDS, DEFAULTS_ONLY, CLIENT_ONLY, RESET_MODULES, RESET_TABS, RESET_TABS_EXCLUDED, THEME_COLOR_ROLE_IDS, THEME_TYPE_ROLE_IDS,
  UI_COLOR_KEYS,
  COMPONENT_FONT_KEYS,
  FONTSET_KEYS, FONTSET_SCHEMA_TAG,
  FONTSET_MIGRATED_ID, isFontSetId, sanitizeFontset,
  SIDEBAR_CORNER_RADIUS_VALUES,
  ADAPTER_TARGET_VALUES,
  FX_BLEND_VALUES,
  ROPE_FORM_VALUES, ROPE_SCALE_MIN, ROPE_SCALE_MAX,
  systemFontKeyOf, isSystemFontKey,
  // 额外补雾化的选择器：消毒入口（客户端拼规则与守卫复算共用同一份判据）。
  // 三个量纲常量 EXTRA_GLASS_* 本地线**不导出** —— 它们只在本模块内使用，导出即零消费者
  // 导出（test/verify-settings-schema-exports.mjs 硬档）。
  sanitizeExtraGlassSelectors,
  systemFontNameOf, sanitizeFamilyKey, sanitizeFamilyValue,
  FPS_CAP_VALUES, SCENE_LIVE_FPS_VALUES, SCENE_ANTIALIASING_VALUES,
  UPLOAD_LIMIT_VALUES, uploadLimitOf, uploadLimitIsDefault, uploadLimitLabel,
  SWITCH_TRANSITION_VALUES, SWITCH_DIRS, SWITCH_SPEED_VALUES,
  ROTATION_INTERVAL_MIN, ROTATION_INTERVAL_MAX,
  AVATAR_AI_REPEAT_MIN, AVATAR_AI_REPEAT_MAX,
  // 按模型的助手头像：文件名 / 模型键两条白名单正则与条数上限（宿主路由、客户端与守卫共用同一份）
  MODEL_AVATAR_FILE_RE, MODEL_AVATAR_KEY_RE, MODEL_AVATAR_GC_MIN_AGE_MS, AVATAR_MODEL_MAX,
  clampNum,
  sanitizeFromSchema, serializeSettings, panelDefaults,
  // 子 UI 玻璃登记表（面板按它渲染「子 UI 玻璃 / 子 UI 独立配置」两级；守卫按 id 对账）
  GLASS_CHILDREN, childGlassKey, GLASS_MODE_DEFAULTS,
  GLASS_SURFACES,
  // 玻璃颜色对面板的显示口径（缺省回空串不猜色；与 readGlassColors 的落盘口径互补；
  // ADR-0016 第二刀起主包 onGlassColor 与玻璃子包渲染器双消费方共享这一份）
  panelGlassPair,
  // 整机配置快照（四段键集 + 两端同源消毒；id 白名单与字体集同一条）
  PROFILE_PRESET_SCHEMA_TAG, GLASS_PRESET_TOMBSTONE_TAG,
  PROFILE_PRESET_KEYS, PRESET_ASSET_KEYS, PRESET_EXCLUDED_KEYS,
  sanitizePresetValues, sanitizePresetAssets, isGlassPresetId,
  SETTINGS_NAMESPACES, SETTINGS_NAMESPACE_NAMES, SETTINGS_META_NAMESPACE, SETTINGS_META_KEYS, settingsNamespaceOf,
};
