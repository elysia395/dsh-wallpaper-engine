/**
 * workshop/tags.js — Steam 创意工坊标签目录（浏览器半边纯数据，唯一真源）。
 *
 * 从 WallpaperEM src/lib/tags.ts 移植（去掉 WallpaperEM 独有的两个库内维度：Steam 工坊没有对应标签）。
 *
 * 铁律：标签 name 必须与 Steam 工坊完全一致（大小写、空格都不能改）—— 直接作为
 * requiredtags[] / excludedtags[] 的值发给 Steam，写错就是静默零结果。
 *
 * 契约（构建期内联进 bundle 工厂作用域）：
 *   · 零 import / 零 DOM / 零顶层可执行语句：数据结构只含 Steam 英文标签名（name），
 *     中文显示名一律经 weT(...) 在**调用时**取（不固化语言；纯 ASCII 的显示名不参与词表）。
 *   · workshopTagLabel(name, isZh) / workshopGroupLabel(key, isZh)：展示名（英文界面回 Steam 原名）。
 */

const WORKSHOP_TAG_GROUPS = [
  {
    kind: "type",
    labelKey: "type",
    tags: [
      { name: "Scene" },
      { name: "Video" },
      { name: "Web" },
      { name: "GIF" },
    ],
  },
  {
    kind: "rating",
    labelKey: "rating",
    tags: [
      { name: "Everyone" },
      { name: "Questionable" },
      { name: "Mature" },
    ],
  },
  {
    kind: "category",
    labelKey: "category",
    tags: [
      { name: "Wallpaper" },
      { name: "Preset" },
      { name: "Asset" },
    ],
  },
  {
    kind: "genre",
    labelKey: "genre",
    tags: [
      { name: "Abstract" },
      { name: "Animal" },
      { name: "Anime" },
      { name: "Cartoon" },
      { name: "CGI" },
      { name: "Cyberpunk" },
      { name: "Fantasy" },
      { name: "Game" },
      { name: "Girls" },
      { name: "Guys" },
      { name: "Landscape" },
      { name: "Medieval" },
      { name: "Memes" },
      { name: "MMD" },
      { name: "Music" },
      { name: "Nature" },
      { name: "Pixel art" },
      { name: "Relaxing" },
      { name: "Retro" },
      { name: "Sci-Fi" },
      { name: "Sports" },
      { name: "Technology" },
      { name: "Television" },
      { name: "Vehicle" },
      { name: "Unspecified" },
    ],
  },
  {
    kind: "resolution",
    labelKey: "resolution",
    tags: [
      { name: "Standard Definition" },
      { name: "1280 x 720" },
      { name: "1366 x 768" },
      { name: "1920 x 1080" },
      { name: "2560 x 1440" },
      { name: "3840 x 2160" },
      { name: "Ultrawide Standard Definition" },
      { name: "Ultrawide 2560 x 1080" },
      { name: "Ultrawide 3440 x 1440" },
      { name: "Dual Standard Definition" },
      { name: "Dual 3840 x 1080" },
      { name: "Dual 5120 x 1440" },
      { name: "Dual 7680 x 2160" },
      { name: "Triple Standard Definition" },
      { name: "Triple 4096 x 768" },
      { name: "Triple 5760 x 1080" },
      { name: "Triple 7680 x 1440" },
      { name: "Triple 11520 x 2160" },
      { name: "Portrait Standard Definition" },
      { name: "Portrait 720 x 1280" },
      { name: "Portrait 1080 x 1920" },
      { name: "Portrait 1440 x 2560" },
      { name: "Portrait 2160 x 3840" },
      { name: "Other resolution" },
      { name: "Dynamic resolution" },
    ],
  },
  {
    kind: "misc",
    labelKey: "misc",
    tags: [
      { name: "Approved" },
      { name: "Audio responsive" },
      { name: "Customizable" },
      { name: "3D" },
      { name: "Puppet Warp" },
      { name: "HDR" },
      { name: "Media Integration" },
      { name: "User Shortcut" },
      { name: "Video Texture" },
      { name: "Asset Pack" },
    ],
  },
];

// 分组展示名 —— per-call 取词。
function workshopGroupLabel(key, isZh) {
  if (!isZh) return key;
  switch (key) {
    case "type": return weT("类型");
    case "rating": return weT("年龄分级");
    case "category": return weT("分类");
    case "genre": return weT("题材");
    case "resolution": return weT("分辨率");
    case "misc": return weT("功能特性");
    default: return key;
  }
}

// 标签展示名 —— per-call 取词；纯 ASCII 的显示名直接返回字面量（不进词表）。
function workshopTagLabel(name, isZh) {
  if (!isZh) return String(name);
  switch (name) {
    case "Scene": return weT("场景");
    case "Video": return weT("视频");
    case "Web": return weT("网页");
    case "GIF": return "GIF";
    case "Everyone": return weT("大众级");
    case "Questionable": return weT("指导级");
    case "Mature": return weT("成人级");
    case "Wallpaper": return weT("壁纸");
    case "Preset": return weT("预设");
    case "Asset": return weT("素材");
    case "Abstract": return weT("抽象");
    case "Animal": return weT("动物");
    case "Anime": return weT("动漫");
    case "Cartoon": return weT("卡通");
    case "CGI": return "CGI";
    case "Cyberpunk": return weT("赛博朋克");
    case "Fantasy": return weT("奇幻");
    case "Game": return weT("游戏");
    case "Girls": return weT("女性");
    case "Guys": return weT("男性");
    case "Landscape": return weT("风景");
    case "Medieval": return weT("中世纪");
    case "Memes": return weT("梗图");
    case "MMD": return "MMD";
    case "Music": return weT("音乐");
    case "Nature": return weT("自然");
    case "Pixel art": return weT("像素画");
    case "Relaxing": return weT("解压");
    case "Retro": return weT("复古");
    case "Sci-Fi": return weT("科幻");
    case "Sports": return weT("运动");
    case "Technology": return weT("科技");
    case "Television": return weT("影视");
    case "Vehicle": return weT("载具");
    case "Unspecified": return weT("未分类");
    case "Standard Definition": return weT("标清");
    case "1280 x 720": return "1280 × 720";
    case "1366 x 768": return "1366 × 768";
    case "1920 x 1080": return "1920 × 1080";
    case "2560 x 1440": return "2560 × 1440";
    case "3840 x 2160": return weT("3840 × 2160（4K）");
    case "Ultrawide Standard Definition": return weT("带鱼屏 标清");
    case "Ultrawide 2560 x 1080": return weT("带鱼屏 2560 × 1080");
    case "Ultrawide 3440 x 1440": return weT("带鱼屏 3440 × 1440");
    case "Dual Standard Definition": return weT("双屏 标清");
    case "Dual 3840 x 1080": return weT("双屏 3840 × 1080");
    case "Dual 5120 x 1440": return weT("双屏 5120 × 1440");
    case "Dual 7680 x 2160": return weT("双屏 7680 × 2160");
    case "Triple Standard Definition": return weT("三屏 标清");
    case "Triple 4096 x 768": return weT("三屏 4096 × 768");
    case "Triple 5760 x 1080": return weT("三屏 5760 × 1080");
    case "Triple 7680 x 1440": return weT("三屏 7680 × 1440");
    case "Triple 11520 x 2160": return weT("三屏 11520 × 2160");
    case "Portrait Standard Definition": return weT("竖屏 标清");
    case "Portrait 720 x 1280": return weT("竖屏 720 × 1280");
    case "Portrait 1080 x 1920": return weT("竖屏 1080 × 1920");
    case "Portrait 1440 x 2560": return weT("竖屏 1440 × 2560");
    case "Portrait 2160 x 3840": return weT("竖屏 2160 × 3840");
    case "Other resolution": return weT("其他分辨率");
    case "Dynamic resolution": return weT("动态分辨率");
    case "Approved": return weT("官方推荐");
    case "Audio responsive": return weT("音频响应");
    case "Customizable": return weT("可自定义");
    case "3D": return "3D";
    case "Puppet Warp": return weT("骨骼动画");
    case "HDR": return "HDR";
    case "Media Integration": return weT("媒体集成");
    case "User Shortcut": return weT("快捷键");
    case "Video Texture": return weT("视频纹理");
    case "Asset Pack": return weT("素材包");
    default: return String(name);
  }
}

/** 工坊排序档（对齐 Steam browsesort；actualsort 实测无效，不列）。 */
const WORKSHOP_SORTS = [
  { value: "trend" },
  { value: "mostrecent" },
  { value: "lastupdated" },
  { value: "totaluniquesubscribers" },
  { value: "totalfavorited" },
  { value: "timecreated" },
];

/** 排序档展示名 —— per-call 取词。 */
function workshopSortLabel(value, isZh) {
  if (!isZh) {
    const en = { trend: "Trend", mostrecent: "Most recent", lastupdated: "Last updated",
      totaluniquesubscribers: "Most subscribed", totalfavorited: "Most favorited", timecreated: "Created" };
    return en[value] || String(value);
  }
  switch (value) {
    case "trend": return weT("趋势");
    case "mostrecent": return weT("最新发布");
    case "lastupdated": return weT("最近更新");
    case "totaluniquesubscribers": return weT("最多订阅");
    case "totalfavorited": return weT("最多收藏");
    case "timecreated": return weT("创建时间");
    default: return String(value);
  }
}

/** 趋势时间范围（days 只对 sort=trend 生效；0 = 全部时间 = 不传）。 */
const WORKSHOP_TREND_DAYS = [
  { value: 1 },
  { value: 7 },
  { value: 30 },
  { value: 90 },
  { value: 180 },
  { value: 365 },
];

/** 趋势范围展示名 —— per-call 取词。 */
function workshopTrendLabel(value, isZh) {
  if (!isZh) {
    const en = { 1: "Today", 7: "This week", 30: "This month", 90: "3 months", 180: "6 months", 365: "1 year" };
    return en[value] || String(value);
  }
  switch (Number(value)) {
    case 1: return weT("今天");
    case 7: return weT("本周");
    case 30: return weT("本月");
    case 90: return weT("三个月");
    case 180: return weT("半年");
    case 365: return weT("一年");
    default: return String(value);
  }
}
