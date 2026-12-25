/**
 * theme-follow.js — 主题取色辅助（原「主题随壁纸」自动切换已下线）。
 *
 * 历史：本模块曾在 `selection.themeFollow === true` 时订阅宿主 theme、按壁纸配色 /
 * 预览图 / 真实帧写深/浅主题。该设置已从 `lib/settings-schema.js` 与面板移除；首装
 * 主题偏好改由作者预设的 `assets.theme.preference` 决定。原自动写入路径留在代码里
 * 只会永久短路，还会误导后续维护者，因此一并删除。
 *
 * 现在只保留仍被画布兜底底色使用的纯取色函数：
 *   · `themeFollowSchemeColorOf(sel)` —— 作者配色 / 面板覆盖值（`src/live-layer/underlay.js`）
 *   · `themeFollowModeColorOf(px, w, h)` —— 像素缓冲区占比最大色
 * 本文件不读 `selection.themeFollow`、不订阅 theme 服务、不写宿主主题。
 */

// 浅色门槛：只有**明显偏亮**的颜色才配浅色界面。这里不取中灰（0.2159）—— 实测本机库
// 作者配色的亮度中位数是 0.214，中灰阈值正好切在分布最密处（±0.05 内 27 张），于是饱和
// 中间调会被判浅而人眼看是深的（`#00918A` 的 WCAG 亮度 0.2209，只超中灰 0.005）。
// 0.40 对应约 `#AAA` 的中亮灰，语义是"亮到这个程度，浅色界面才好看"。
const THEME_FOLLOW_LIGHT_ABOVE = 0.40;
// 画面取样的边长（64×64 = 4096 px，够稳又几乎不要钱；与 live-frame 内容判据同一档）。
const THEME_FOLLOW_SAMPLE_PX = 64;

/** sRGB 分量 (0–255) → 线性分量。 */
function themeFollowLinear(c) {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** WCAG 相对亮度（0–1）。入参是 [r,g,b]（0–255）。 */
function themeFollowLuminance(rgb) {
  return 0.2126 * themeFollowLinear(rgb[0]) + 0.7152 * themeFollowLinear(rgb[1]) + 0.0722 * themeFollowLinear(rgb[2]);
}

/**
 * 解析一个颜色字符串 → [r,g,b]（0–255 整数）；不认得的形状返回 null。
 * 支持三种来源的写法：宿主的 `rgb(r, g, b)`、CSS 的 `#rrggbb` / `#rgb`，
 * 以及 WE 属性面板的 0–1 浮点三元组 `"0.114 0.220 0.329"`。
 */
function themeFollowParseColor(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s) return null;
  let m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (m) return [m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(Number(x)))));
  m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split("").map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)$/.exec(s);
  if (m) {
    const f = [m[1], m[2], m[3]].map(Number);
    if (f.some((x) => !Number.isFinite(x))) return null;
    // 浮点三元组：WE 用 0–1；> 1 就按已经是 0–255 处理（兼容手改过的工程文件）。
    const scale = f.every((x) => x <= 1) ? 255 : 1;
    return f.map((x) => Math.max(0, Math.min(255, Math.round(x * scale))));
  }
  return null;
}

/** 颜色 → 主题判决：'dark' / 'light'；拿不到颜色返回 ''（=不动）。 */
function themeFollowVerdict(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return "";
  return themeFollowLuminance(rgb) > THEME_FOLLOW_LIGHT_ABOVE ? "light" : "dark";
}

/**
 * 一个 RGBA 像素缓冲区里**占比最大的颜色桶中心**（纯函数，守卫直测）。
 * 4 bit/通道 = 4096 桶：足够把渐变与噪点吸进同一桶，又不至于把主色糊掉。
 * alpha < 128 的像素不参与（透明区域不是画面）。
 */
function themeFollowModeColorOf(px, w, h) {
  if (!px || !w || !h) return null;
  const bins = new Map();
  let counted = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    counted++;
    const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
    bins.set(key, (bins.get(key) || 0) + 1);
  }
  if (!counted) return null;
  let bestKey = -1;
  let bestCount = -1;
  // 同票时取 key 小的（确定性输出：同一张图任何时候都得到同一个答案）。
  for (const [key, count] of bins) {
    if (count > bestCount || (count === bestCount && key < bestKey)) { bestCount = count; bestKey = key; }
  }
  const r = (bestKey >> 8) & 0xf;
  const g = (bestKey >> 4) & 0xf;
  const b = bestKey & 0xf;
  // 桶中心：把 4 bit 值映射回 0–255 的区间中点。
  return [r * 16 + 8, g * 16 + 8, b * 16 + 8];
}

/**
 * 恰好 (0,0,0) —— WE 新建工程的 schemecolor 默认值。**只对作者值**用它判"没填"；
 * 面板覆盖值是用户显式填的，不受这条影响。
 */
function themeFollowIsUnfilledSchemeColor(rgb) {
  return Array.isArray(rgb) && rgb.length >= 3 && rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0;
}

/** 当前壁纸声明的配色：面板覆盖值优先，其次宿主给的作者值（纯黑作者值视作没填）。 */
function themeFollowSchemeColorOf(sel) {
  try {
    const token = typeof propTokenOf === "function" ? propTokenOf(sel) : "";
    if (token && typeof storedUserPropsOf === "function") {
      const over = storedUserPropsOf(token);
      const fromPanel = over && over.schemecolor;
      const parsed = themeFollowParseColor(fromPanel);
      if (parsed) return parsed;   // 面板里填的照用（含纯黑：那是明确意图）
    }
  } catch { /* 覆盖值读不到就退回作者值 */ }
  const author = themeFollowParseColor(sel && sel.schemeColor);
  return themeFollowIsUnfilledSchemeColor(author) ? null : author;
}

export {
  THEME_FOLLOW_LIGHT_ABOVE, THEME_FOLLOW_SAMPLE_PX,
  themeFollowParseColor, themeFollowLuminance, themeFollowVerdict, themeFollowModeColorOf,
  themeFollowIsUnfilledSchemeColor, themeFollowSchemeColorOf,
};
