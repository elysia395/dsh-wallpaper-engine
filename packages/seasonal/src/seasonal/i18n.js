/**
 * packages/seasonal/src/seasonal/i18n.js — 季节子包自包含英文词表与运行期取词器（随宿主 locale 联动）。
 */

const SEASONAL_I18N_EN = {
  "季节与节气氛围": "Seasonal & Solar Terms",
  "触发屋檐互动": "Trigger roof prop",
  "时区自动检测二十四节气、农历与中西 12 大节日：输入框屋檐随上下文占比自然堆积、压缩触发抖落爆发，点击屋檐小景可触发灵檐伴宠互动（Ctrl+Alt+S 随时切换）。": "Timezone-aware 24 solar terms & 12 festivals: context-linked roof buildup with compaction bursts, ambient particles, and pet interactions (Ctrl+Alt+S).",
  "启用季节与节日氛围": "Enable seasonal atmosphere",
  "开启后在输入框屋檐渲染季节堆积、飘落粒子与节日互动道具": "Render roof buildup, ambient particles, and interactive props above the composer",
  "呈现强度": "Render intensity",
  "完整氛围与堆积": "Full atmosphere",
  "仅屋檐彩蛋": "Props only",
  "仅节气微标": "Badge only",
  "节日范围": "Festival scope",
  "中西双开": "All festivals",
  "仅中国传统": "Chinese only",
  "仅西方节日": "Western only",
  "仅二十四节气": "Solar terms only",
  "半球季节": "Hemisphere",
  "随系统时区": "Auto timezone",
  "北半球": "Northern",
  "南半球": "Southern",
  "打开悬浮控制面板": "Open Seasonal Control Panel",
  "恢复跟随实时日期": "Restore Live Date",
  "即时场景预览": "Live Scene Preview",
  "切换节气与节日": "Seasonal & Festivals",
  "关闭面板": "Close",
  "氛围已开启": "Enabled",
  "氛围已关闭": "Disabled",
  "恢复时区自动": "Restore Auto",
  "四季与节日": "Seasons & Festivals",
  "二十四节气": "24 Solar Terms",
  "四季常态": "Four Seasons",
  "中国传统节日": "Chinese Festivals",
  "西方经典节日": "Western Festivals",
  "效果强度": "Intensity",
  "上下文堆积实测与抖落预览": "Context Buildup & Compaction Preview",
  "实测 · ": "Live · ",
  "模拟 · ": "Sim · ",
  "点击道具": "Interact Prop",
  "触发压缩抖落": "Trigger Compaction",
  "手动预览中 · {badge}": "Manual preview · {badge}",
  "自动 ({tz}) · {badge}": "Auto ({tz}) · {badge}",
  "农历 {lunar}": "Lunar {lunar}",
  "点击触发屋檐互动彩蛋": "Click to interact with roof prop",
  "已关闭": "Disabled",
  "春 · 六节气": "Spring (6 Terms)",
  "夏 · 六节气": "Summer (6 Terms)",
  "秋 · 六节气": "Autumn (6 Terms)",
  "冬 · 六节气": "Winter (6 Terms)",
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
