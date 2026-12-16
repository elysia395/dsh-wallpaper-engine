/**
 * packages/seasonal/src/seasonal/i18n.js — 季节子包自包含英文词表与运行期取词器（随宿主 locale 联动）。
 */

const SEASONAL_I18N_EN = {
  "季节与节气氛围": "Seasonal & Solar Terms",
  "时区节气、自然堆积与中西节日彩蛋": "Timezone Solar Terms, Buildup & Festivals",
  "按所在时区自动感应二十四节气与四季：平日随上下文占用率在输入框顶檐自然堆积落樱 / 清露 / 落叶 / 积雪（压缩时同步抖落重置）；中西传统节日解锁精细互动小景，无伴宠插件也可独立畅玩，安装灵檐伴宠后自动联动。": "Automatically senses 24 solar terms and seasons in your timezone: composer roof builds petals/dew/leaves/snow with context usage (and shakes off on compaction); unlocks interactive festival scenes standalone or paired with Composer Mascots.",
  " · 预览中": " · Preview",
  "节气「{term}」": "Solar term \"{term}\"",
  "触发屋檐互动": "Trigger roof prop",
  "启用季节与节日氛围": "Enable seasonal atmosphere",
  "呈现强度": "Render intensity",
  "控制输入框堆料粒子与屋檐互动小景": "Control roof buildup particles and interactive props",
  "完整氛围与堆积": "Full atmosphere",
  "仅屋檐彩蛋": "Props only",
  "节日范围": "Festival scope",
  "节日彩蛋范围": "Festival scope",
  "自定义自动触发的中国传统与西方节日": "Customize automatically triggered Chinese & Western festivals",
  "中西双开": "All festivals",
  "仅中国传统": "Chinese only",
  "仅西方节日": "Western only",
  "仅二十四节气": "Solar terms only",
  "半球季节": "Hemisphere",
  "随系统时区": "Auto timezone",
  "北半球": "Northern",
  "南半球": "Southern",
  "实时场景预览": "Live Scene Preview",
  "随时在输入框顶檐体验四季与中西节日（支持快捷键 Ctrl+Alt+S）": "Preview seasons and festivals on the composer roof anytime (Ctrl+Alt+S)",
  "跟随真实时区日期": "Follow Live Date",
  "恢复跟随真实时区日期": "Restore Live Date",
  "上下文堆料试看": "Context buildup preview",
  "恢复实时上下文": "Use live context",
  "当前跟随真实会话": "Synced to thread",
  "模拟压缩抖落": "Compaction",
  "切换节气与节日": "Seasonal & Festivals",
  "关闭面板": "Close",
  "氛围已开启": "Enabled",
  "氛围已关闭": "Disabled",
  "恢复时区自动": "Restore Auto",
  "四季与节日": "Seasons & Festivals",
  "二十四节气": "24 Solar Terms",
  "四季常态": "Four Seasons",
  "中国传统节日": "Chinese Festivals",
  "新年快乐": "Happy New Year",
  "新年快乐！Happy New Year": "Happy New Year!",
  "西方经典节日": "Western Festivals",
  "效果强度": "Intensity",
  "上下文堆积实测与抖落预览": "Context Buildup & Compaction Preview",
  "实测 · ": "Live · ",
  "模拟 · ": "Sim · ",
  "手动预览中 · {badge}": "Manual preview · {badge}",
  "自动 ({tz}) · {badge}": "Auto ({tz}) · {badge}",
  "农历 {lunar}": "Lunar {lunar}",
  "已关闭": "Disabled",
  "春 · 六节气": "Spring (6 Terms)",
  "夏 · 六节气": "Summer (6 Terms)",
  "秋 · 六节气": "Autumn (6 Terms)",
  "冬 · 六节气": "Winter (6 Terms)",
  "点击切换壁纸侧边栏": "Click to toggle wallpaper sidebar",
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
