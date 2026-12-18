/**
 * packages/seasonal/src/seasonal/i18n.js — 季节子包自包含英文词表与运行期取词器（随宿主 locale 联动）。
 */

const SEASONAL_I18N_EN = {
  "季节与节日氛围": "Seasons & Festive Atmosphere",
  " · 预览中": " · Preview",
  "节气「{term}」": "Solar term \"{term}\"",
  "触发屋檐互动": "Trigger roof prop",
  "启用季节与节日氛围": "Enable seasonal atmosphere",
  "节日彩蛋范围": "Festival scope",
  "中西双开": "All festivals",
  "仅中国传统": "Chinese only",
  "仅西方节日": "Western only",
  "关闭": "Off",
  "北半球": "Northern",
  "南半球": "Southern",
  "实时场景预览": "Live Scene Preview",
  "跟随真实时区日期": "Follow Live Date",
  "恢复跟随真实时区日期": "Restore Live Date",
  "上下文堆料试看": "Context buildup preview",
  "恢复实时上下文": "Use live context",
  "当前跟随真实会话": "Synced to thread",
  "模拟压缩抖落": "Compaction",
  "四季常态": "Four Seasons",
  "中国传统节日": "Chinese Festivals",
  "新年快乐": "Happy New Year",
  "新年快乐！Happy New Year": "Happy New Year!",
  "西方经典节日": "Western Festivals",
  "农历 {lunar}": "Lunar {lunar}",
  "已关闭": "Disabled",
  "双击切换壁纸侧边栏": "Double-click to toggle wallpaper sidebar",
};

function seasonalIsZh() {
  try {
    if (typeof weLocaleId === "function") {
      return String(weLocaleId() || "zh").toLowerCase().startsWith("zh");
    }
  } catch { /* ignore */ }
  return true;
}

function seasonalT(zhText, vars) {
  const raw = seasonalIsZh()
    ? String(zhText)
    : (Object.prototype.hasOwnProperty.call(SEASONAL_I18N_EN, zhText) ? SEASONAL_I18N_EN[zhText] : String(zhText));
  if (!vars || typeof vars !== "object") return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

// Independent React roots (roof overlay, settings card) are detached from the host i18n
// tree, so client.js bridges host `weOnLocaleChange` into this revision store.
let seasonalLocaleRevision = 0;
const seasonalLocaleListeners = new Set();

function seasonalNotifyLocaleChange() {
  seasonalLocaleRevision += 1;
  for (const listener of Array.from(seasonalLocaleListeners)) {
    try { listener(); } catch { /* ignore */ }
  }
}

function seasonalSubscribeLocale(listener) {
  seasonalLocaleListeners.add(listener);
  return () => { seasonalLocaleListeners.delete(listener); };
}

function seasonalGetLocaleRevision() {
  return seasonalLocaleRevision;
}

function seasonalUseLocaleRevision() {
  if (typeof React !== "undefined" && typeof React.useSyncExternalStore === "function") {
    return React.useSyncExternalStore(seasonalSubscribeLocale, seasonalGetLocaleRevision, seasonalGetLocaleRevision);
  }
  const [revision, setRevision] = React.useState(() => seasonalGetLocaleRevision());
  React.useEffect(() => seasonalSubscribeLocale(() => setRevision(seasonalGetLocaleRevision())), []);
  return revision;
}
