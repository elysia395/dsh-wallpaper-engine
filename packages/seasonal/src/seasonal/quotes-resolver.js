/** 全部 12 位规范伴宠 × 24 个节气的专属双语语录总表（12 × 24 = 288 组，0 Token 纯本地）。 */
const PET_SOLAR_TERM_QUOTES = {
    ...PET_SOLAR_TERM_QUOTES_A,
    ...PET_SOLAR_TERM_QUOTES_B,
};
/** 未知/扩展伴宠及无伴宠场景的 24 节气中性双语兜底语录（严格不含任何特定物种或角色特征词）。 */
const NEUTRAL_SOLAR_TERM_QUOTES = {
    xiaohan: {
        actionLabelZh: "轻拍小寒雪人",
        actionLabelEn: "Pat the Minor Cold snowman",
        messagesZh: [
            "小寒霜重风寒，轻拍迷你雪人，屋内暖灯相伴写代码更踏实。",
            "岁暮小寒雪花轻落，记得添衣保暖，泡杯热茶再继续推进。",
        ],
        messagesEn: [
            "Minor Cold frost settles outside; pat the mini snowman and keep your workspace cozy.",
            "Crisp winter air on Minor Cold, pour something warm and build steadily.",
        ],
    },
    dahan: {
        actionLabelZh: "整理大寒迷你雪人",
        actionLabelEn: "Tidy the Major Cold snowman",
        messagesZh: [
            "大寒岁尾寒意最深，替小雪人整理好红围巾，过了这一程暖风就不远啦。",
            "窗外大寒飞雪、屋内专心收尾，一步步把任务落定最安心。",
        ],
        messagesEn: [
            "Major Cold marks winter's deepest chill, straighten the snowman's scarf as spring nears.",
            "Snow outside, steady focus inside, a calm hour to wrap things up cleanly.",
        ],
    },
    lichun: {
        actionLabelZh: "轻摇立春樱风铃",
        actionLabelEn: "Ring the Start of Spring chime",
        messagesZh: [
            "立春东风解冻，轻拨樱花风铃，清脆铃声陪你开启清爽新篇章。",
            "屋檐飘落早春花瓣，万物复苏的节气里适合种下新的灵感。",
        ],
        messagesEn: [
            "Start of Spring thaws the frost, tap the sakura wind chime for a bright new chapter.",
            "Fresh petals drift across the eaves, welcoming crisp spring momentum.",
        ],
    },
    yushui: {
        actionLabelZh: "听雨水拂动风铃",
        actionLabelEn: "Listen to Rain Water chimes",
        messagesZh: [
            "雨水时节细雨绵柔，风铃沾满微润水光，最适合沉心打磨细节。",
            "好雨知时节，伴着柔和雨声理清思路，稳稳把难题拆顺。",
        ],
        messagesEn: [
            "Rain Water brings soft drizzle to the chime, ideal weather for patient, focused craft.",
            "Gentle spring showers quiet the world so complex ideas align smoothly.",
        ],
    },
    jingzhe: {
        actionLabelZh: "应惊蛰春雷拨风铃",
        actionLabelEn: "Ring chime at spring thunder",
        messagesZh: [
            "惊蛰春雷轻响、万物舒展，清脆风铃声替你唤醒满满行动力！",
            "桃枝初绽、灵感苏醒，今天适合干脆利落地冲破久置的卡点。",
        ],
        messagesEn: [
            "Awakening of Insects stirs fresh energy, let the wind chime spark a lively breakthrough!",
            "Blossoms open and dormant ideas wake up; great momentum for clearing blockers.",
        ],
    },
    chunfen: {
        actionLabelZh: "赏春分花影摇风铃",
        actionLabelEn: "Enjoy Spring Equinox chime",
        messagesZh: [
            "春分昼夜均分、微风清和，轻轻摇响樱风铃，愿今日节奏从容平衡。",
            "明媚不燥的春分时光，正好把工程结构也收拾得匀称清朗。",
        ],
        messagesEn: [
            "Spring Equinox balances day and night, a gentle wind chime for steady, harmonious progress.",
            "Mild spring skies make keeping designs clean and well-balanced effortless.",
        ],
    },
    qingming: {
        actionLabelZh: "静看清明青柳纸鸢",
        actionLabelEn: "Watch the Qingming kite calmly",
        messagesZh: [
            "清明细雨柔和，轻轻拉稳纸鸢线，伴着清朗微风安静度过此时节。",
            "气清景明，沏一杯温润清茶，愿今日心绪平和、步履从容。",
        ],
        messagesEn: [
            "Soft Qingming rain falls gently; hold the kite line steadily in quiet stillness.",
            "Clear and bright is the season, wishing you a calm, unhurried day.",
        ],
    },
    guyu: {
        actionLabelZh: "伴谷雨微风轻拨风铃",
        actionLabelEn: "Savor Grain Rain breeze",
        messagesZh: [
            "谷雨润泽新茶与嫩芽，春末最后一阵樱风铃格外清润动听。",
            "雨生百谷，把春天积累的巧思细心浇灌落地，静待丰硕成果。",
        ],
        messagesEn: [
            "Grain Rain refreshes spring shoots while soft breezes stir the sakura chime.",
            "Late spring showers nourish careful work into durable results.",
        ],
    },
    lixia: {
        actionLabelZh: "尝第一口立夏冰瓜",
        actionLabelEn: "Taste Start of Summer melon",
        messagesZh: [
            "立夏转暖，屋檐端出清甜冰镇西瓜，一口下去神清气爽！",
            "初夏日影明朗，蝉声未喧，正是清爽开展新迭代的好时节。",
        ],
        messagesEn: [
            "Start of Summer arrives with chilled watermelon on the eaves, crisp and refreshing!",
            "Bright early summer skies bring fresh energy to every new iteration.",
        ],
    },
    xiaoman: {
        actionLabelZh: "小满微风赏瓜伴夏萤",
        actionLabelEn: "Enjoy Grain Buds melon & glow",
        messagesZh: [
            "小满将满未满，初夏晚风清甜，点点夏萤掠过冰镇西瓜格外雅致。",
            "恰如其分的留白让节奏舒展从容，细节也打磨得更有光彩。",
        ],
        messagesEn: [
            "Grain Buds brings sweet dusk breezes and early fireflies glowing beside chilled melon.",
            "Thoughtful breathing room keeps every iteration graceful and clear.",
        ],
    },
    mangzhong: {
        actionLabelZh: "吃口冰瓜助芒种推进",
        actionLabelEn: "Cool melon break for Grain in Ear",
        messagesZh: [
            "芒种忙收又忙种，歇一口气尝块冰西瓜，补足元气再稳步交付。",
            "节奏紧凑时更要保持清爽定力，逐项清完清单特别解压。",
        ],
        messagesEn: [
            "Grain in Ear moves briskly, pause for a chilled melon slice before the next push.",
            "Calm focus turns even a busy checklist into smooth, steady shipping.",
        ],
    },
    xiazhi: {
        actionLabelZh: "夏至晚风纳凉赏萤",
        actionLabelEn: "Cool off on Summer Solstice",
        messagesZh: [
            "夏至白昼最长，待暮色降临伴着冰镇西瓜与屋檐萤火纳凉，惬意非常。",
            "盛夏光影充沛，喝杯冰饮降降温，稳稳攻克手头的重点难题。",
        ],
        messagesEn: [
            "Summer Solstice stretches the day long, unwind at dusk with cold melon and gentle fireflies.",
            "Stay cool and hydrated while turning bright summer momentum into clean code.",
        ],
    },
    xiaoshu: {
        actionLabelZh: "切冰西瓜消解小暑",
        actionLabelEn: "Cool Minor Heat with melon",
        messagesZh: [
            "小暑温风渐盛，来一口透心凉的冰镇西瓜，燥热瞬间退散！",
            "心静自然凉，放缓呼吸一步步排查，复杂问题也能迎刃而解。",
        ],
        messagesEn: [
            "Minor Heat warms the roof, one crisp bite of chilled watermelon clears the haze!",
            "Keep a cool, unhurried rhythm and even tangled issues untangle cleanly.",
        ],
    },
    dashu: {
        actionLabelZh: "品冰镇西瓜度大暑",
        actionLabelEn: "Beat Major Heat with cold melon",
        messagesZh: [
            "大暑暑气最浓，屋檐备好冰西瓜与清凉微风，记得多喝水注意防暑。",
            "盛夏炙热里保持澄澈冷静，最考验人的难关也能稳步跨越。",
        ],
        messagesEn: [
            "Major Heat peaks today, stay hydrated and cool beside the chilled roof melon.",
            "Composure through peak summer heat carries every tough milestone across the line.",
        ],
    },
    liqiu: {
        actionLabelZh: "拾起立秋第一片红枫",
        actionLabelEn: "Pick up the first autumn leaf",
        messagesZh: [
            "立秋微凉悄至，屋檐飘落第一片红枫，清爽秋意正式拉开序幕。",
            "早晚渐生凉风，最适合在澄澈空气里整理架构、收获新进展。",
        ],
        messagesEn: [
            "Start of Autumn brings the very first crimson maple leaf floating onto the sill.",
            "Crisper mornings refresh the mind for clean architecture and steady progress.",
        ],
    },
    chushu: {
        actionLabelZh: "轻拨处暑沙沙红枫堆",
        actionLabelEn: "Rustle End of Heat maple pile",
        messagesZh: [
            "处暑出暑，闷热消散殆尽，拨开红枫落叶堆听见清脆沙沙声。",
            "秋高云净、视野开阔，趁着清爽时节把旧逻辑理顺瘦身吧。",
        ],
        messagesEn: [
            "End of Heat sweeps away mugginess, rustling crimson leaves sound wonderfully crisp.",
            "Clear autumn skies make tidying and simplifying code feel effortless.",
        ],
    },
    bailu: {
        actionLabelZh: "看白露凝珠映红枫",
        actionLabelEn: "Admire White Dew on leaves",
        messagesZh: [
            "白露清晨露珠晶莹，缀在红枫叶尖透着秋日微凉，记得添衣保暖。",
            "秋露清澄、万籁渐静，正适合专注攻克需要细心的关键模块。",
        ],
        messagesEn: [
            "White Dew beads cleanly on the maple tips, grab a light layer as mornings cool.",
            "Quiet dewy air sharpens concentration for detail-heavy engineering.",
        ],
    },
    qiufen: {
        actionLabelZh: "赏秋分红枫与金银杏",
        actionLabelEn: "Enjoy Autumn Equinox foliage",
        messagesZh: [
            "秋分平分秋色与昼夜，红枫与金银杏交映屋檐，温和朗润。",
            "不急不躁的平衡节律，最利于做出经得起检验的工程决策。",
        ],
        messagesEn: [
            "Autumn Equinox splits the light evenly across crimson maples and golden ginkgo.",
            "Balanced pacing supports calm, durable engineering decisions.",
        ],
    },
    hanlu: {
        actionLabelZh: "寒露拢聚暖色红枫",
        actionLabelEn: "Gather crimson leaves in Cold Dew",
        messagesZh: [
            "寒露风清露冷，红枫染出浓郁深秋暖色，泡杯热茶暖暖双手吧。",
            "深秋静谧宜沉淀，把潜在边界问题逐项扫清格外踏实。",
        ],
        messagesEn: [
            "Cold Dew deepens the red foliage, warm your hands with hot tea as evening chills.",
            "Late autumn quiet is great for sweeping every subtle edge case clean.",
        ],
    },
    shuangjiang: {
        actionLabelZh: "拾起霜降银边红叶",
        actionLabelEn: "Collect frosted maple leaves",
        messagesZh: [
            "霜降薄霜轻覆红枫边缘，深秋最后一景清雅动人。",
            "秋收冬藏前将工作稳妥归档，轻装迎接纯净雪季。",
        ],
        messagesEn: [
            "Frost's Descent outlines every maple leaf in silver, autumn's crisp finale.",
            "Archive autumn's wins cleanly before stepping into winter.",
        ],
    },
    lidong: {
        actionLabelZh: "用立冬初雪堆小雪人",
        actionLabelEn: "Build a Start of Winter snowman",
        messagesZh: [
            "立冬初雪轻落屋檐，团起圆滚滚的迷你雪人，开启温暖冬日篇章。",
            "冬藏蓄锐、灯火可亲，外头微寒，室内一起稳稳推进核心任务。",
        ],
        messagesEn: [
            "Start of Winter dusts the roof, roll a cozy mini snowman to greet the season.",
            "Warm light indoors makes winter a steady season for deep craft.",
        ],
    },
    xiaoxue: {
        actionLabelZh: "轻拂小雪屋檐积雪",
        actionLabelEn: "Brush Light Snow on the eaves",
        messagesZh: [
            "小雪纷纷扬扬无声飘落，为迷你雪人添上一层细腻白霜。",
            "微雪安静的窗台最适合潜心思考，把复杂逻辑推敲得滴水不漏。",
        ],
        messagesEn: [
            "Light Snow drifts softly down, adding a fine white coat to the roof snowman.",
            "Hushed snowfall makes uninterrupted deep thinking feel natural.",
        ],
    },
    daxue: {
        actionLabelZh: "拍拍大雪厚实迷你雪人",
        actionLabelEn: "Pat the plump Major Snow snowman",
        messagesZh: [
            "大雪纷飞，屋檐积雪厚实松软，给迷你雪人戴稳帽子格外可爱。",
            "瑞雪丰年、静谧纯粹，愿今天的每一次构建都顺利全绿。",
        ],
        messagesEn: [
            "Major Snow piles soft and deep across the eaves beside our sturdy snowman.",
            "Clean winter stillness, wishing every build today passes effortlessly.",
        ],
    },
    dongzhi: {
        actionLabelZh: "冬至长夜点亮暖冬微光",
        actionLabelEn: "Keep warm on Winter Solstice",
        messagesZh: [
            "冬至夜最长，屋檐暖灯陪你度过宁静冬夜，记得吃碗热饺子或汤圆。",
            "冬至一阳生，从明天起白昼渐长，愿温暖与新光一路相伴。",
        ],
        messagesEn: [
            "Winter Solstice brings the longest night, enjoy something steaming warm by cozy light.",
            "Daylight grows longer starting tomorrow; wishing you warmth and steady progress.",
        ],
    },
};
/** 未知/扩展伴宠及无伴宠场景的 12 节日中性双语兜底语录。 */
const NEUTRAL_FESTIVAL_QUOTES = {
    "spring-festival": {
        actionLabelZh: "点亮新春红灯笼",
        actionLabelEn: "Light the Lunar New Year lantern",
        messagesZh: [
            "🧧 新春快乐！点亮鎏金福字红灯笼，愿新的一年万事胜意、代码零 Bug！",
            "🎆 屋檐绽放鎏金新春烟花，祝你新年顺风顺水、灵感满满！",
        ],
        messagesEn: [
            "Happy Lunar New Year! The gilded red lantern glows, wishing you clean builds and good fortune!",
            "Golden fireworks light the eaves, cheers to a bright, joyful year ahead!",
        ],
    },
    "lantern-festival": {
        actionLabelZh: "提花灯猜元宵灯谜",
        actionLabelEn: "Solve a Lantern Festival riddle",
        messagesZh: [
            "🏮 元宵快乐！彩绘花灯轻轻摇晃，一起来解一则趣味灯谜吧！",
            "🍡 端上一碗热气腾腾的黑芝麻汤圆，愿今夜团圆顺遂、诸事圆满！",
        ],
        messagesEn: [
            "Happy Lantern Festival! Tap the swaying riddle lantern and enjoy warm sweet tangyuan.",
            "Under the year's first full moon, wishing everything comes full circle smoothly!",
        ],
    },
    qingming: {
        actionLabelZh: "轻拉青柳纸鸢线",
        actionLabelEn: "Hold the Qingming swallow kite",
        messagesZh: [
            "🪁 清明细雨轻风，轻轻拉起纸鸢线，燕子纸鸢乘风缓缓升起。",
            "🌿 气清景明心自安，沏一杯微温春茶，安静度过清朗春日。",
        ],
        messagesEn: [
            "Soft wind and clear rain on Qingming, the swallow kite lifts gently into pale spring skies.",
            "Wishing you a quiet, peaceful day of calm remembrance.",
        ],
    },
    "dragon-boat": {
        actionLabelZh: "敲龙舟鼓剥青粽",
        actionLabelEn: "Beat the dragon drum & share zongzi",
        messagesZh: [
            "🥁 端午安康！屋檐小龙舟鼓声清脆，愿你岁岁平安、一路顺畅！",
            "🍙 剥开一颗清香竹叶粽，愿青艾微风带去健康与宁静。",
        ],
        messagesEn: [
            "Wishing you peace and good health this Dragon Boat Festival!",
            "Fragrant bamboo zongzi and steady waters, may everything sail smoothly today.",
        ],
    },
    qixi: {
        actionLabelZh: "仰望七夕鹊桥星河",
        actionLabelEn: "Gaze at the Qixi starlight bridge",
        messagesZh: [
            "🌠 七夕快乐！一颗璀璨流星划过屋檐银河，快许个温柔心愿吧！",
            "✨ 银汉星光点亮屋檐，愿美好与灵感皆如约而至。",
        ],
        messagesEn: [
            "Happy Qixi Festival! A shooting star arcs across the roof's silver river, make a wish!",
            "Starlight glows softly overhead, wishing you tender moments and bright ideas.",
        ],
    },
    "mid-autumn": {
        actionLabelZh: "赏中秋满月吃月饼",
        actionLabelEn: "Enjoy Mid-Autumn moon & mooncakes",
        messagesZh: [
            "🌕 中秋快乐！满月清辉照屋檐，一阵金色丹桂花雨飘然落下。",
            "🥮 切开一块流心奶黄月饼配热茶，愿人月两团圆、诸事圆满！",
        ],
        messagesEn: [
            "Happy Mid-Autumn Festival! Golden osmanthus drifts down beneath tonight's full harvest moon.",
            "Slice a mooncake and steep warm tea, wishing you bright reunion and peace!",
        ],
    },
    "double-ninth": {
        actionLabelZh: "赏重阳金丝秋菊",
        actionLabelEn: "Admire Double Ninth chrysanthemums",
        messagesZh: [
            "🌼 重阳安康！金丝秋菊迎风舒展，清雅花香随秋风拂面而来。",
            "🍵 斟一杯温热菊花茶，愿你登高望远、身心康宁。",
        ],
        messagesEn: [
            "Warm Double Ninth wishes, golden chrysanthemums bloom under crisp autumn skies.",
            "Steep warm chrysanthemum tea for clarity, perspective, and good health.",
        ],
    },
    "new-year": {
        actionLabelZh: "拉响元旦新年礼花",
        actionLabelEn: "Pop the New Year confetti cannon",
        messagesZh: [
            "🎉 元旦快乐！砰，香槟金彩带与星屑漫天飞舞，新岁精彩启封！",
            "🥂 新年已注入 100% 好运 Buff，愿每一步探索都闪闪发光！",
        ],
        messagesEn: [
            "Happy New Year! Champagne gold confetti bursts across the roof for a brand-new chapter!",
            "Fresh calendar, bright momentum, cheers to everything you'll build this year!",
        ],
    },
    valentines: {
        actionLabelZh: "拆开火漆玫瑰信封",
        actionLabelEn: "Open the wax-sealed Valentine's letter",
        messagesZh: [
            "💌 情人节快乐！拆开红丝绒火漆信封，飞出一串温柔粉红小爱心～",
            "🌹 递上一支带露红玫瑰与黑巧松露，愿今日被善意与暖意包围。",
        ],
        messagesEn: [
            "Happy Valentine's Day! Break the wax seal for floating hearts, roses, and warm wishes.",
            "May today feel extra kind, sweet, and gently uplifting!",
        ],
    },
    easter: {
        actionLabelZh: "轻敲复活节彩蛋篮",
        actionLabelEn: "Crack open an Easter basket egg",
        messagesZh: [
            "🥚 复活节快乐！咔嚓敲开手绘彩蛋，蹦出一份春日小惊喜！",
            "🌸 粉紫彩蛋撒出一路春光星屑，祝你今天发现意想不到的好灵感！",
        ],
        messagesEn: [
            "Happy Easter! Tap the painted basket to crack open a playful spring surprise!",
            "Pastel sparks and fresh starts, happy creative hunting today!",
        ],
    },
    halloween: {
        actionLabelZh: "轻拍万圣节南瓜灯",
        actionLabelEn: "Tap the glowing jack-o'-lantern",
        messagesZh: [
            "🎃 万圣节快乐！南瓜灯眨了眨眼，吐出一把「代码不闹鬼」彩虹水果糖！",
            "🍬 Trick or Treat！今夜只保留奇趣装饰，把诡异报错统统驱散！",
        ],
        messagesEn: [
            "Happy Halloween! The jack-o'-lantern drops a handful of anti-bug rainbow treats!",
            "Trick or treat, playful lanterns on the roof, zero haunted errors in production!",
        ],
    },
    christmas: {
        actionLabelZh: "摇亮屋檐圣诞树礼盒",
        actionLabelEn: "Shake the glowing Christmas tree",
        messagesZh: [
            "🎄 圣诞快乐！彩灯全亮、树顶金星闪耀，树下滚出一个红蝴蝶结礼盒！",
            "❄️ 轻摇松枝飘落晶莹雪花，愿冬夜温暖璀璨、平安喜乐！",
        ],
        messagesEn: [
            "Merry Christmas! Fairy lights twinkle and a red-ribboned gift drops beneath the pine!",
            "Snowflakes, warm cocoa, and festive cheer, wishing you a bright holiday!",
        ],
    },
};
/** 供测试、自检与 Issue 交付报告使用的「角色 × 24 节气 & 12 节日」覆盖清单一览。 */
const PET_SEASONAL_COVERAGE_INVENTORY = Object.freeze({
    totalPets: CANONICAL_PET_MASCOT_IDS.length,
    totalSolarTerms: SOLAR_TERMS.length,
    totalFestivals: Object.keys(FESTIVALS_CATALOG).length,
    solarTermDedicatedCount: CANONICAL_PET_MASCOT_IDS.reduce((sum, petId) => sum + Object.keys(PET_SOLAR_TERM_QUOTES[petId]).length, 0),
    festivalDedicatedCount: CANONICAL_PET_MASCOT_IDS.reduce((sum, petId) => sum + Object.keys(PET_FESTIVAL_QUOTES[petId]).length, 0),
    perPet: CANONICAL_PET_MASCOT_IDS.map((petId) => ({
        petId,
        displayName: PET_PERSONA_PROFILES[petId].displayName,
        archetypeZh: PET_PERSONA_PROFILES[petId].archetypeZh,
        solarTermDedicated: Object.keys(PET_SOLAR_TERM_QUOTES[petId]).length,
        festivalDedicated: Object.keys(PET_FESTIVAL_QUOTES[petId]).length,
    })),
});
function pickCycledLine(pool, cursor, fallback) {
    if (pool.length === 0)
        return fallback;
    const safeIndex = Math.abs(Math.trunc(cursor)) % pool.length;
    return pool[safeIndex] ?? fallback;
}
/**
 * 统一的节气/节日互动文案与动作标签解析器（单一真相源，纯本地 0 Token）：
 * - 当存在可识别的当前展示伴宠（支持 12 个规范 ID 及历史别名）时，返回该角色专属节气/节日台词与动作文案；
 * - 当伴宠未知/缺失，或无伴宠场景用户直接点击道具时，回退到严格中性的节气/节日兜底文案。
 */
function resolveSeasonalInteractionCopy(input) {
    const cursor = input.cursor ?? 0;
    const festivalId = input.snapshot.festival?.id ?? null;
    const solarTermId = input.snapshot.solarTerm.id;
    const sceneKey = festivalId ? `festival:${festivalId}` : `solar-term:${solarTermId}`;
    const resolvedPetId = normalizePetMascotId(input.petHarnessId);
    if (resolvedPetId !== null) {
        const dedicatedSet = festivalId !== null
            ? PET_FESTIVAL_QUOTES[resolvedPetId][festivalId]
            : PET_SOLAR_TERM_QUOTES[resolvedPetId][solarTermId];
        return {
            messageZh: pickCycledLine(dedicatedSet.messagesZh, cursor, input.snapshot.greetingZh),
            messageEn: pickCycledLine(dedicatedSet.messagesEn, cursor, input.snapshot.greetingEn),
            actionLabelZh: dedicatedSet.actionLabelZh,
            actionLabelEn: dedicatedSet.actionLabelEn,
            resolvedPetId,
            isDedicated: true,
            sceneKey,
        };
    }
    // Standalone user click without an active pet keeps rich prop-click surprises when available,
    // paired with neutral bilingual fallback copy.
    const neutralSet = festivalId !== null
        ? NEUTRAL_FESTIVAL_QUOTES[festivalId]
        : NEUTRAL_SOLAR_TERM_QUOTES[solarTermId];
    const standaloneZhPool = input.actor === "user" && input.snapshot.clickMessagesZh.length > 0
        ? input.snapshot.clickMessagesZh
        : neutralSet.messagesZh;
    return {
        messageZh: pickCycledLine(standaloneZhPool, cursor, neutralSet.messagesZh[0]),
        messageEn: pickCycledLine(neutralSet.messagesEn, cursor, neutralSet.messagesEn[0]),
        actionLabelZh: neutralSet.actionLabelZh,
        actionLabelEn: neutralSet.actionLabelEn,
        resolvedPetId: null,
        isDedicated: false,
        sceneKey,
    };
}
