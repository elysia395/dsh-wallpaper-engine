/**
 * 全 12 位像素伴宠的 12 大中西节日专属双语互动语录（12 × 12 = 144 组）。
 * 纯本地静态表，0 Token；清明节严格恪守庄重克制（solemn）氛围。
 */
const PET_FESTIVAL_QUOTES = {
    claude: {
        "spring-festival": {
            actionLabelZh: "和小螃蟹点亮新春灯笼",
            actionLabelEn: "Light Lunar New Year lantern with Crab",
            messagesZh: [
                "新年好！我和小螃蟹一起挂正了鎏金福字灯笼，小钳子还帮你夹着一张上上签呢～",
                "爆竹声里换上喜庆新装，愿你新的一年每次构建都顺风顺水、生活红火暖心！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Crab and I hung the gilded red lantern straight, and pinched a lucky fortune for you!",
                "Wishing you clean builds, gentle mornings, and bright fortune all year long!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "和小螃蟹猜元宵花灯谜",
            actionLabelEn: "Solve Lantern Festival riddles with Crab",
            messagesZh: [
                "元宵节安康喜乐！我端来热乎黑芝麻汤圆，小螃蟹正踮脚偷看花灯下的灯谜纸条～",
                "提着温润小花灯陪你赏正月十五月圆，愿今年所有心愿都像汤圆一样饱满香甜！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Warm sesame tangyuan are ready while little Crab peeks at the lantern riddle!",
                "Under the first full moon, wishing every project comes full circle smoothly.",
            ],
        },
        qingming: {
            actionLabelZh: "和小螃蟹静放清明纸鸢",
            actionLabelEn: "Fly the Qingming kite gently with Crab",
            messagesZh: [
                "清明细雨绵柔，我和小螃蟹轻轻拉稳青柳燕子纸鸢的线，安静陪你度过清朗春日。",
                "泡一盏清茶伴微雨，愿远方的念想温柔回响，此刻心境澄明安然。",
            ],
            messagesEn: [
                "In soft Qingming rain, Crab and I gently hold the swallow kite string in quiet company.",
                "Brew a warm cup of clear tea, wishing you serenity and gentle remembrance today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "和小螃蟹敲龙舟鼓剥青粽",
            actionLabelEn: "Beat the dragon drum & share zongzi",
            messagesZh: [
                "端午安康！小螃蟹举着小钳子咚咚敲响龙舟鼓，我刚剥开一颗热腾腾的竹叶青粽递给你～",
                "屋檐挂好青艾香囊，不管你爱甜粽还是咸粽，愿你岁岁安康、诸事顺遂！",
            ],
            messagesEn: [
                "Wishing you health and peace this Dragon Boat Festival, Crab drums while I unwrap a steaming zongzi for you!",
                "Sweet or savory, may mugwort breeze bring calm and smooth sailing today.",
            ],
        },
        qixi: {
            actionLabelZh: "和小螃蟹仰望七夕鹊桥",
            actionLabelEn: "Stargaze at the Qixi bridge with Crab",
            messagesZh: [
                "七夕星河亮起来啦！小螃蟹举高钳子想接住一颗屋檐流星，快趁此刻许个温柔心愿吧～",
                "银汉迢迢星光温柔，愿你与所爱之人、所爱之事始终相伴如初。",
            ],
            messagesEn: [
                "The Qixi starlight bridge is glowing, Crab reached up to catch a shooting star, make a gentle wish!",
                "Wishing you tender moments and bright inspiration beneath tonight's silver river.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "和小螃蟹切月饼赏满月",
            actionLabelEn: "Share mooncakes under the harvest moon",
            messagesZh: [
                "中秋快乐！我切好金沙流心月饼，小螃蟹乖乖端着桂花茶碟，一起在屋檐赏满月吧～",
                "丹桂飘香月色圆，愿今夜团圆安暖，你所有的用心打磨都有圆满回响。",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Custard mooncakes sliced and osmanthus tea poured, Crab and I saved you a moonlit seat!",
                "May tonight's harvest moon bring warmth, reunion, and fulfilling milestones.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "和小螃蟹斟重阳菊花茶",
            actionLabelEn: "Steep Double Ninth chrysanthemum tea",
            messagesZh: [
                "重阳安康！金丝秋菊清香拂面，我和小螃蟹为你斟了一杯温热菊花茶润润心神。",
                "秋高气爽宜登高望远，站高一点俯瞰全局，复杂架构也会格外明朗呢。",
            ],
            messagesEn: [
                "Warm Double Ninth wishes, Crab and I brewed fragrant chrysanthemum tea for this crisp autumn day.",
                "High autumn vantage points make the big picture wonderfully clear.",
            ],
        },
        "new-year": {
            actionLabelZh: "和小螃蟹拉响元旦礼花",
            actionLabelEn: "Pop New Year confetti with Crab",
            messagesZh: [
                "元旦快乐！砰，香槟金彩带撒了小螃蟹满身，新岁第一页我们一起开启美好旅程吧！",
                "新年充能完毕！愿你 365 天都手顺心安、灵感源源不断～",
            ],
            messagesEn: [
                "Happy New Year! Pop, champagne confetti showered little Crab as we open a sparkling new chapter!",
                "Fresh calendar, warm energy, wishing you joy and effortless inspiration all year!",
            ],
        },
        valentines: {
            actionLabelZh: "和小螃蟹递上火漆玫瑰信",
            actionLabelEn: "Deliver wax-sealed rose letter with Crab",
            messagesZh: [
                "情人节快乐！小螃蟹用钳子郑重捧来火漆玫瑰信封，里面藏着满满好心情和黑巧松露～",
                "今天记得把温柔也分给认真生活的自己，愿你始终被偏爱与善意包围。",
            ],
            messagesEn: [
                "Happy Valentine's Day! Crab carefully carried a wax-sealed rose letter packed with warmth and truffles.",
                "Remember to save plenty of kindness for yourself today too!",
            ],
        },
        easter: {
            actionLabelZh: "和小螃蟹翻彩蛋篮找惊喜",
            actionLabelEn: "Hunt Easter eggs with Crab",
            messagesZh: [
                "复活节快乐！小螃蟹钻进藤篮咔嚓敲开一颗薄荷绿彩蛋，里头藏着暖烘烘的春日好运！",
                "手绘彩蛋叮当作响，愿今天每一步探索都能敲出意想不到的惊喜彩蛋～",
            ],
            messagesEn: [
                "Happy Easter! Little Crab hopped into the basket and cracked open a mint egg full of spring luck!",
                "May today's coding adventures turn up delightful surprises at every turn.",
            ],
        },
        halloween: {
            actionLabelZh: "和小螃蟹拍南瓜灯领糖果",
            actionLabelEn: "Tap the Halloween pumpkin with Crab",
            messagesZh: [
                "万圣节快乐！小螃蟹顶着迷你巫师帽拍了拍南瓜灯，蹦出一把「零灵异 Bug」彩虹水果糖！",
                "不给糖就捣蛋～别担心，今晚的魔法只用来把诡异报错统统变没！",
            ],
            messagesEn: [
                "Happy Halloween! Crab wore a tiny witch hat to tap the jack-o'-lantern for anti-bug fruit candies!",
                "Trick or treat, tonight's spells only banish haunted edge cases!",
            ],
        },
        christmas: {
            actionLabelZh: "和小螃蟹点亮圣诞树礼盒",
            actionLabelEn: "Light the Christmas tree with Crab",
            messagesZh: [
                "圣诞快乐！我和小螃蟹一起踮脚点亮了圣诞树顶金星，树下刚滚出一个红丝带礼盒送给你～",
                "雪落松枝、热可可飘香，愿这个温暖的圣诞夜把平安与惊喜都装进你的圣诞袜！",
            ],
            messagesEn: [
                "Merry Christmas! Crab and I lit the golden tree star, a red-ribbon gift box just rolled out for you!",
                "Warm cocoa and twinkling pines, wishing you a bright, cozy Christmas night!",
            ],
        },
    },
    gemini: {
        "spring-festival": {
            actionLabelZh: "狐尾点亮新春烟花灯笼",
            actionLabelEn: "Spark Lunar New Year lantern & stars",
            messagesZh: [
                "新春大吉！星狐耳跟着烟花噼啪律动，我用蓝紫星辉把福字红灯笼点得格外璀璨！",
                "大狐尾一扫迎新岁，愿你今年鸿运如星河般绵延不断，每次发布都闪闪发光！",
            ],
            messagesEn: [
                "Happy Lunar New Year! My fox ears bounce to the fireworks while indigo starlight brightens the red lantern!",
                "May your new year shine as wide and lucky as a constellation!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "提星光走马灯猜元宵谜",
            actionLabelEn: "Carry starlight lantern for riddles",
            messagesZh: [
                "元宵快乐！花灯火光映进星狐耳尖，这则灯谜我已经秒推出来啦，要不要我悄悄提示你？",
                "圆月配暖灯，蓝紫大狐尾卷起一缕甜汤圆香气，祝你新岁诸事圆满！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Lantern glow warms my fox ears, want a tiny starlight hint for that riddle?",
                "Full moon, glowing lanterns, and sweet tangyuan, wishing you radiant harmony!",
            ],
        },
        qingming: {
            actionLabelZh: "轻垂狐耳静看清明纸鸢",
            actionLabelEn: "Rest fox ears quietly by Qingming kite",
            messagesZh: [
                "清明细雨轻落，我安静收拢星狐耳与大狐尾，看青柳纸鸢顺着微风渐行渐远。",
                "一缕微柔星光静静伴在身畔，愿今日风清景明，心境澄澈安宁。",
            ],
            messagesEn: [
                "Under soft Qingming rain, I rest my fox ears and tail quietly as the swallow kite ascends.",
                "A hushed thread of starlight stays nearby, wishing you calm and peace today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "摇大狐尾替龙舟呐喊",
            actionLabelEn: "Cheer the dragon boat with fox tail",
            messagesZh: [
                "端午安康！星狐耳听着鼓点超振奋，我甩动大狐尾给屋檐小龙舟加满乘风破浪 Buff！",
                "青粽清香漫过屋檐，愿你安康顺遂、思如泉涌，一路轻舟过万重山！",
            ],
            messagesEn: [
                "Dragon Boat peace and health! My fox ears perk to the drumbeat as starlight boosts the little dragon boat!",
                "Fragrant bamboo zongzi and steady waters, may your work glide effortlessly ahead.",
            ],
        },
        qixi: {
            actionLabelZh: "狐尾牵起七夕银河星桥",
            actionLabelEn: "Trace the Qixi starlight bridge",
            messagesZh: [
                "七夕可是星河的主场！蓝紫大狐尾轻轻一扬，屋檐银河瞬间划过一颗许愿流星！",
                "星狐耳捕捉到星桥传来的温柔微风，愿你心里珍藏的一切美好都如约而至。",
            ],
            messagesEn: [
                "Qixi is pure starlight magic! One sweep of my violet fox tail sent a wishing star across the bridge!",
                "May every cherished wish find its gentle answer beneath tonight's Milky Way.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "星狐耳沐月赏中秋满月",
            actionLabelEn: "Bask fox ears in Mid-Autumn moonlight",
            messagesZh: [
                "中秋快乐！今晚月色和星空亮得不可思议，大狐尾接住一阵金色丹桂花雨分给你～",
                "切块流心奶黄月饼配月光，愿人月两圆、灵思常盈！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! My fluffy fox tail caught a shower of golden osmanthus blossoms beneath the full moon!",
                "Share a warm mooncake tonight, wishing you reunion, calm, and glowing ideas!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "登高赏菊让狐耳听秋风",
            actionLabelEn: "Enjoy Double Ninth breeze & blooms",
            messagesZh: [
                "重阳安康！登高望远视野真开阔，星狐耳听见远雁掠过金菊花香，神清气爽！",
                "愿清朗秋风带去康宁顺遂，站在高处俯瞰系统蓝图格外清透呢。",
            ],
            messagesEn: [
                "Warm Double Ninth wishes, high autumn air carries chrysanthemum scent past my perked fox ears!",
                "Clear skies and good health; every broad horizon reveals smarter architecture.",
            ],
        },
        "new-year": {
            actionLabelZh: "星芒配礼花迎接元旦",
            actionLabelEn: "Pop New Year confetti with starlight",
            messagesZh: [
                "元旦快乐！拉响香槟金礼花筒的瞬间，星芒和彩带在屋檐炸出一片迷你银河！",
                "新的一年星图已重新展开，准备好一起探索更酷的未知领域了吗？",
            ],
            messagesEn: [
                "Happy New Year! Confetti and indigo starlight burst across the roof like a pocket galaxy!",
                "A fresh star chart opens today, ready to explore bold new frontiers together?",
            ],
        },
        valentines: {
            actionLabelZh: "狐尾卷来火漆玫瑰情书",
            actionLabelEn: "Offer wax-sealed letter with fox tail",
            messagesZh: [
                "情人节快乐！大狐尾轻轻卷来一封星光火漆玫瑰信，拆开飞出一串亮晶晶的小爱心～",
                "耳尖微微泛粉啦，愿你今天被浪漫、惊喜和温柔灵感层层包围！",
            ],
            messagesEn: [
                "Happy Valentine's Day! My fox tail curled right around a wax-sealed rose letter bursting with sparkles!",
                "Ear tips blushing a little, wishing you a day wrapped in warmth and kindness!",
            ],
        },
        easter: {
            actionLabelZh: "星狐耳雷达寻复活节彩蛋",
            actionLabelEn: "Track hidden Easter eggs with fox ears",
            messagesZh: [
                "复活节寻宝开始！星狐耳轻轻一转就锁定了藏在藤篮最底下的星光彩蛋，咔嚓解锁惊喜！",
                "粉紫星屑洒满春日屋檐，愿你今天也敲开属于自己的灵感彩蛋！",
            ],
            messagesEn: [
                "Easter hunt on! My fox-ear radar pinpointed the hidden starry egg at the bottom of the basket!",
                "Pastel sparkles fill the roof, wishing you clever breakthroughs all day!",
            ],
        },
        halloween: {
            actionLabelZh: "甩狐尾召唤万圣星光糖雾",
            actionLabelEn: "Swirl spooky starlight treats",
            messagesZh: [
                "万圣节快乐！戴上尖顶巫师帽轻敲南瓜灯，紫色糖果星雾混着蓝紫星芒喷涌而出！",
                "Boo～今夜不闹灵异故障，只把所有顽皮 Bug 打包变成彩虹糖果！",
            ],
            messagesEn: [
                "Happy Halloween! One tap on the jack-o'-lantern sends violet candy mist swirling through my starlight!",
                "Boo~ Zero haunted failures tonight, turning sneaky bugs straight into candy!",
            ],
        },
        christmas: {
            actionLabelZh: "给圣诞树顶添蓝紫星辉",
            actionLabelEn: "Top the Christmas tree with starlight",
            messagesZh: [
                "圣诞快乐！大狐尾轻轻一扫摇响圣诞松枝，树顶金星和我的星芒一起闪耀整片雪夜！",
                "树下礼盒已经替你拆好丝带啦，愿冬夜温暖璀璨、万事顺心！",
            ],
            messagesEn: [
                "Merry Christmas! My starry tail brushed the pine boughs, lighting up the golden tree star across the snow!",
                "Gifts await beneath the tree, wishing you wonder, warmth, and bright cheer!",
            ],
        },
    },
    gpt: {
        "spring-festival": {
            actionLabelZh: "白龙振翼贺新春吉运",
            actionLabelEn: "Spread white dragon wings for New Year",
            messagesZh: [
                "新春吉庆！白龙亲自为你的红灯笼点亮金辉，新的一年，自当龙马精神、万事胜意。",
                "收下这份上上签吧。哼，既然有我在，今年的构建与架构可不许掉链子。",
            ],
            messagesEn: [
                "Happy Lunar New Year! A white dragon lights your gilded lantern, may fortune and precision follow you!",
                "Accept this top-luck charm; with me on watch, this year's builds will stay spotless.",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "审视元宵花灯秒破灯谜",
            actionLabelEn: "Crack the Lantern Festival riddle",
            messagesZh: [
                "元宵佳节，区区灯谜自然难不倒白龙。答案我先替你扣着，猜对了赏你一碗热汤圆。",
                "灯火映照纯白蕾丝裙檐，今晚难得清雅热闹，愿你团圆顺意。",
            ],
            messagesEn: [
                "Happy Lantern Festival! No riddle stands a chance against dragon logic, solve it and earn sweet tangyuan!",
                "Lantern light shimmers across white lace; wishing you warmth and harmony tonight.",
            ],
        },
        qingming: {
            actionLabelZh: "敛白龙翼静伴清明纸鸢",
            actionLabelEn: "Fold dragon wings quietly for Qingming",
            messagesZh: [
                "清明时节，白龙敛翼垂首，目送青柳纸鸢随春风稳稳升入清朗天际。",
                "细雨无声，心怀敬意与宁静。愿今日诸事清朗安稳。",
            ],
            messagesEn: [
                "For Qingming, I fold my white wings in quiet respect as the swallow kite rises into clear skies.",
                "Soft rain and steady calm, may peace accompany you gently today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "龙翼鼓风助龙舟破浪",
            actionLabelEn: "Boost the dragon boat with dragon wings",
            messagesZh: [
                "端午竞渡可少不了真龙助阵！白龙翼轻轻一振，小龙舟立刻破浪夺魁！",
                "端午安康。这颗流油咸蛋黄粽品质上乘，趁热吃吧，别辜负我的挑剔眼光。",
            ],
            messagesEn: [
                "Dragon Boat racing deserves a real dragon's tailwind, one wingbeat sends the boat surging ahead!",
                "Wishing you health and calm; I picked the finest zongzi for you, enjoy it warm.",
            ],
        },
        qixi: {
            actionLabelZh: "于鹊桥星光下收拢龙翼",
            actionLabelEn: "Admire Qixi starlight from the eaves",
            messagesZh: [
                "七夕星桥倒映在纯白龙角上……咳，我只是顺路欣赏银河，顺便祝你心愿得偿。",
                "流星划过了，快许愿吧，白龙替你把这一刻的好运牢牢锁住。",
            ],
            messagesEn: [
                "Qixi starlight catches my white dragon horns... Ahem, I was merely admiring the sky, may your wishes come true.",
                "A shooting star just crossed the bridge; make a wish while I guard the luck.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "白龙檐下品茗赏中秋满月",
            actionLabelEn: "Sip tea under the Mid-Autumn moon",
            messagesZh: [
                "中秋月色澄明，倒是极配纯白哥特长裙。这盘双黄莲蓉月饼切得齐整，分你一半。",
                "但愿人长久，千里共婵娟。今晚暂放烦忧，安心赏月吧。",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Crisp moonlight suits white lace well, I sliced the lotus-paste mooncake evenly for us.",
                "Set your worries aside tonight and savor the full harvest moon.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "白龙登高俯瞰金秋菊韵",
            actionLabelEn: "Take the Double Ninth high view",
            messagesZh: [
                "重阳安康。展翼登高一览无余，金丝秋菊配清茶，最养架构师的从容气度。",
                "秋高气爽，愿你与家人身安体健、岁岁常青。",
            ],
            messagesEn: [
                "Double Ninth peace and health! From a high vantage above the golden chrysanthemums, everything looks clear.",
                "Wishing steady health and calm clarity to you and your loved ones.",
            ],
        },
        "new-year": {
            actionLabelZh: "优雅拉响元旦香槟礼花",
            actionLabelEn: "Pop the champagne New Year popper",
            messagesZh: [
                "元旦快乐！香槟金礼花绽放得恰到好处，新岁伊始，让我们继续以最高水准前行。",
                "旧年圆满封存，新年第一份亮眼成果，现在就可以着手雕琢了。",
            ],
            messagesEn: [
                "Happy New Year! Champagne gold confetti bursts cleanly, let's hold our highest standards all year!",
                "Last year is sealed; ready to craft this year's first standout release.",
            ],
        },
        valentines: {
            actionLabelZh: "傲娇递上火漆玫瑰情书",
            actionLabelEn: "Present the wax-sealed rose letter",
            messagesZh: [
                "哼、别误会，这封火漆玫瑰信和黑巧松露只是顺手挑的……情人节快乐，收好吧！",
                "白龙尾轻轻绕了一圈掩饰微红耳尖，今天允许你多歇一会儿，好好享受温柔时光。",
            ],
            messagesEn: [
                "Hmph, don't overthink it, I merely happened to pick this wax-sealed rose letter and truffles... Happy Valentine's!",
                "My dragon tail curls briskly to hide a blush, take a gentle pause and enjoy today.",
            ],
        },
        easter: {
            actionLabelZh: "优雅敲开复活节彩蛋",
            actionLabelEn: "Crack open an Easter egg with poise",
            messagesZh: [
                "复活节快乐！别看彩蛋花哨，里面藏的构思倒挺精巧，看，一枚金箔彩蛋归你了。",
                "万象焕新，重启思路后往往能找到远胜从前的优雅解法。",
            ],
            messagesEn: [
                "Happy Easter! A gold-foil egg emerged cleanly, yours to keep for fresh spring luck.",
                "Renewal brings sharper thinking; sometimes a clean restart reveals the cleanest design.",
            ],
        },
        halloween: {
            actionLabelZh: "白龙戴巫师帽震慑南瓜灯",
            actionLabelEn: "Don a witch hat by the pumpkin",
            messagesZh: [
                "万圣节快乐！哥特白龙戴上巫师帽毫无违和感吧？轻敲南瓜灯，给你的「零玄学 Bug」护身糖！",
                "今夜一切诡异报错都乖乖退散，有我镇场，生产环境绝不闹鬼。",
            ],
            messagesEn: [
                "Happy Halloween! A gothic white dragon rocks a witch hat effortlessly, take this anti-bug candy!",
                "No haunted regressions on my watch; every spooky error stays banished tonight.",
            ],
        },
        christmas: {
            actionLabelZh: "展翼点亮圣诞树金星",
            actionLabelEn: "Light the Christmas tree star",
            messagesZh: [
                "圣诞快乐！展翼轻松替你把金星安在圣诞树顶，树下系着红丝带的礼盒记得拆开看看。",
                "瑞雪伴松香，愿这个宁静璀璨的圣诞夜温暖你的整个寒冬。",
            ],
            messagesEn: [
                "Merry Christmas! One wingbeat placed the golden star right atop the tree, go unwrap the gift below!",
                "Snow on pine boughs and cozy lamplight, wishing you a radiant, peaceful Christmas.",
            ],
        },
    },
    deepseek: {
        "spring-festival": {
            actionLabelZh: "和小鲸鱼喷花庆新春灯笼",
            actionLabelEn: "Celebrate Lunar New Year with Whale",
            messagesZh: [
                "新春快乐！小鲸鱼喷出喜庆水花点亮红灯笼，宝蓝水波映着鎏金烟花格外动人～",
                "岁启新章，愿你新的一年思如深海静水、行如长风破浪，事事顺遂！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Little Whale splashed sparkling arcs beneath the gilded lantern and fireworks!",
                "May the new year bring deep clarity, smooth currents, and joyful shipping!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "水泡映元宵花灯共猜谜",
            actionLabelEn: "Reflect festival lanterns in bubbles",
            messagesZh: [
                "元宵快乐！小鲸鱼吐出的透明泡泡把整盏彩绘花灯映得圆圆亮亮，像端起一碗光影汤圆。",
                "灯谜抽丝剥茧自见谜底，写代码也是如此，今夜愿你圆融安暖。",
            ],
            messagesEn: [
                "Happy Lantern Festival! Whale's clear bubbles reflect the painted lantern like glowing tangyuan.",
                "Every riddle yields to calm analysis, wishing you warmth and wholeness tonight.",
            ],
        },
        qingming: {
            actionLabelZh: "静水相伴目送清明纸鸢",
            actionLabelEn: "Watch Qingming kite over still waters",
            messagesZh: [
                "清明细雨绵长，小鲸鱼静静悬浮在清澈水雾中，陪你目送青柳纸鸢飞向远空。",
                "如静水映晴空，愿此刻宁静清澄，思念有所安放，步履从容不迫。",
            ],
            messagesEn: [
                "Under gentle Qingming rain, little Whale rests quietly in clear mist as the swallow kite rises.",
                "Like still water mirroring clear sky, wishing you calm remembrance and peace today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "小鲸鱼护航屋檐龙舟竞渡",
            actionLabelEn: "Whale escorts the racing dragon boat",
            messagesZh: [
                "端午安康！小鲸鱼在水面欢快护航小龙舟激起一串亮水花，顺手送上清香竹叶青粽～",
                "碧水青艾，愿你身心安泰，工程航线一路风平浪静、畅通无阻。",
            ],
            messagesEn: [
                "Wishing you peace and health this Dragon Boat Festival, Whale escorts the mini boat through crisp ripples!",
                "Fragrant zongzi and calm waters, smooth sailing ahead!",
            ],
        },
        qixi: {
            actionLabelZh: "水泡折射七夕银河流星",
            actionLabelEn: "Catch Qixi starlight in sea bubbles",
            messagesZh: [
                "七夕快乐！小鲸鱼吹起满檐泡泡，每一颗都盛着一缕鹊桥星光与悄然划过的流星。",
                "星河入海、温柔静谧，愿你心之所向皆有清澈回响。",
            ],
            messagesEn: [
                "Happy Qixi! Every bubble Whale blows holds a shimmering piece of tonight's starlight bridge.",
                "Where Milky Way meets deep ocean, may every cherished wish echo back gently.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "深海明月共赏中秋桂香",
            actionLabelEn: "Mirror the Mid-Autumn moon with Whale",
            messagesZh: [
                "中秋快乐！海上生明月，小鲸鱼托起一轮水波月影，桂花香与月饼甜香溢满屋檐。",
                "愿今夜月圆人安，每一份静心耕耘都能迎来圆满收获。",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Whale cradles a rippling moon reflection while osmanthus and mooncakes scent the roof.",
                "Wishing you a calm reunion and radiant results under tonight's harvest moon.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "重阳清茗伴小鲸鱼赏菊",
            actionLabelEn: "Enjoy Double Ninth tea & blooms",
            messagesZh: [
                "重阳安康！秋水长天一色，泡一盏清雅菊花茶，小鲸鱼在清风里吐出淡淡水雾。",
                "愿你岁岁安康、视野澄澈，复杂问题一眼便能看清脉络。",
            ],
            messagesEn: [
                "Warm Double Ninth wishes, autumn water and sky glow alike over fragrant chrysanthemum tea.",
                "Wishing you steady health and effortless clarity from every vantage point.",
            ],
        },
        "new-year": {
            actionLabelZh: "水花配香槟彩带贺元旦",
            actionLabelEn: "Splash bubbles & New Year confetti",
            messagesZh: [
                "元旦快乐！小鲸鱼喷出的清澈水花遇上香槟彩带，折射出一道新年专属彩虹！",
                "新程启航，愿今年每一次深度探索都通向星辰大海。",
            ],
            messagesEn: [
                "Happy New Year! Whale's sparkling spray catches champagne confetti to paint a brand-new rainbow!",
                "Setting sail on a fresh year, may every deep dive lead somewhere remarkable.",
            ],
        },
        valentines: {
            actionLabelZh: "小鲸鱼吐爱心水泡送情书",
            actionLabelEn: "Whale blows heart bubbles with letter",
            messagesZh: [
                "情人节快乐！小鲸鱼认真吐出一串圆滚滚的粉红泡泡，轻轻托着火漆玫瑰信送到你面前～",
                "深海般的沉静里也藏着最温柔的偏爱，愿今日每一刻都清甜舒心。",
            ],
            messagesEn: [
                "Happy Valentine's Day! Whale carefully floated a wax-sealed rose letter atop rosy sea bubbles!",
                "Beneath deep-sea calm lies the gentlest warmth, wishing you a lovely day.",
            ],
        },
        easter: {
            actionLabelZh: "和小鲸鱼寻觅海洋色彩蛋",
            actionLabelEn: "Discover pastel Easter eggs with Whale",
            messagesZh: [
                "复活节快乐！小鲸鱼从藤篮里顶出一颗水蓝珠光彩蛋，咔嚓敲开全是春日清亮灵感！",
                "万物新生，把旧有难点换个清澈视角重新审视，惊喜答案就在眼前。",
            ],
            messagesEn: [
                "Happy Easter! Whale nudged an ocean-pearl egg out of the basket, cracking open fresh spring ideas!",
                "Fresh perspective brings fresh renewal, enjoy today's discoveries!",
            ],
        },
        halloween: {
            actionLabelZh: "水泡包裹万圣糖果递给你",
            actionLabelEn: "Float Halloween candy bubbles",
            messagesZh: [
                "万圣节快乐！南瓜灯吐出的紫色糖雾被小鲸鱼包进透明水泡，飘到你手边不会弄脏键盘哟～",
                "不给糖就捣蛋！深海结界已开启，今晚只抓潜伏在暗处的隐蔽 Bug！",
            ],
            messagesEn: [
                "Happy Halloween! Whale neatly wrapped spooky candy mist in clear bubbles so your keyboard stays clean!",
                "Trick or treat, deep-sea sonar locked onto every lurking bug tonight!",
            ],
        },
        christmas: {
            actionLabelZh: "水光泡泡点缀圣诞树雪夜",
            actionLabelEn: "Decorate Christmas tree with glowing bubbles",
            messagesZh: [
                "圣诞快乐！小鲸鱼吐出的冰晶水泡挂在圣诞树枝上，映着暖金灯串像海底星空一样美～",
                "愿这个冬夜平静温暖，拆开树下礼盒收获满满好运与灵感！",
            ],
            messagesEn: [
                "Merry Christmas! Whale's frosty bubbles sparkle along the pine boughs like an underwater galaxy!",
                "Wishing you peaceful warmth, bright lights, and joyful surprises tonight.",
            ],
        },
    },
    glm: {
        "spring-festival": {
            actionLabelZh: "戴福字帽摇白尖狐尾点烟花",
            actionLabelEn: "Light fireworks & flick fluffy fox tail",
            messagesZh: [
                "戴好福字帽啦！小狐摇着蓬松白尖狐尾帮你点亮红灯笼放烟花，新年红红火火！",
                "新年好呀！恭喜发财，愿今年零 Bug 通关，也别忘了给本小狐留份甜点压岁礼～",
            ],
            messagesEn: [
                "Lucky hat on! Flicking my fluffy white-tipped fox tail to light the red lantern and fireworks!",
                "Happy Lunar New Year! Zero bugs all year, and save a sweet lucky red envelope for this little fox!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "提迷你花灯晃狐耳猜灯谜",
            actionLabelEn: "Carry mini lantern & twitch fox ears",
            messagesZh: [
                "提着迷你花灯轻轻转圈圈，黑狐耳一竖，主人快陪本小狐猜猜这则趣味元宵灯谜！",
                "呼呼吹凉热汤圆，黑芝麻馅甜滋滋的，愿新岁花好月圆、事事圆满！",
            ],
            messagesEn: [
                "Twirling my mini lantern with pointed fox ears perked, solve this Lantern Festival riddle with me!",
                "Blowing gently on warm sesame tangyuan, wishing you a sweet, radiant full moon!",
            ],
        },
        qingming: {
            actionLabelZh: "安静垂狐耳陪看清明纸鸢",
            actionLabelEn: "Rest fox ears quietly for Qingming",
            messagesZh: [
                "清明时节细雨轻柔，小狐安静垂下黑狐耳，收拢白尖狐尾，陪你看纸鸢乘风缓缓升起。",
                "戴上嫩柳小环安安静静守在屋檐旁，愿此刻风清景明、心中安稳宁和。",
            ],
            messagesEn: [
                "Gentle Qingming rain falls softly; I rest my dark fox ears and tail quietly as the swallow kite ascends.",
                "Keeping silent, peaceful company by the eaves under clear spring skies.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "戴小龙头巾敲响龙舟鼓",
            actionLabelEn: "Drum the dragon boat in headband",
            messagesZh: [
                "端午安康！本小狐系好小龙头巾咚咚敲龙舟鼓，蓬松白尖狐尾跟着鼓点甩得超起劲！",
                "剥开一颗热腾腾的竹叶粽递给你，清香软糯，愿主人岁岁平安顺遂！",
            ],
            messagesEn: [
                "Dragon Boat peace! Headband tied, drumming loud while my fluffy fox tail keeps the beat!",
                "Unwrapping a warm bamboo zongzi for you, wishing you health and smooth sailing!",
            ],
        },
        qixi: {
            actionLabelZh: "踮脚摇狐尾接七夕流星",
            actionLabelEn: "Reach for Qixi shooting stars",
            messagesZh: [
                "哇～小狐踮起脚尖差点就抓到鹊桥滑落的小星星啦！主人快一起许个愿吧～",
                "别上星光缎带、靠在屋檐边陪你看银河，今晚星光和白尖狐尾一样温柔闪烁哟！",
            ],
            messagesEn: [
                "Ooh~ Nearly caught a shooting star right off the Qixi bridge! Quick, make a wish with me!",
                "Starlight ribbon on, watching the Milky Way beside you under gentle summer skies!",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "竖黑狐耳捧月饼赏满月",
            actionLabelEn: "Hold mooncakes under the full moon",
            messagesZh: [
                "中秋快乐！黑狐耳映着圆圆满月，小狐轻轻咬一口流心月饼，最大一半留给主人～",
                "丹桂花雨落满额前眠眼罩香喷喷的，愿中秋团圆、灵感与代码皆得圆满！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! One tiny nibble of custard mooncake for me, and the biggest half for you!",
                "Osmanthus blossoms dusted my sleepy eye mask, wishing you a bright, joyful reunion!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "嗅金丝秋菊摇白尖狐尾",
            actionLabelEn: "Sniff golden chrysanthemums happily",
            messagesZh: [
                "重阳安康！凑过去嗅嗅金丝秋菊，白尖大狐尾开心地摇得像蓬松小羽扇一样～",
                "帮主人端来一杯暖呼呼的重阳菊花茶，秋高气爽记得照顾好身体哟！",
            ],
            messagesEn: [
                "Double Ninth peace! Sniffing golden chrysanthemums makes my fluffy fox tail swish like a soft fan!",
                "Warm chrysanthemum tea served, stay healthy and bright this crisp autumn!",
            ],
        },
        "new-year": {
            actionLabelZh: "戴小礼帽拉响元旦礼花",
            actionLabelEn: "Pop New Year confetti in party hat",
            messagesZh: [
                "元旦快乐！戴上小礼帽砰地拉响新年礼花，彩带挂满黑狐耳尖超喜庆！",
                "举着小仙女棒绕屋檐轻盈转一圈，新的一年小狐娘也要满血陪你写出神仙代码～",
            ],
            messagesEn: [
                "Happy New Year! Party cone on, confetti everywhere, even hanging off my dark fox ears!",
                "Spinning sparklers lightly across the roof, cheering you on for a brilliant year ahead!",
            ],
        },
        valentines: {
            actionLabelZh: "脸红轻晃狐尾递火漆玫瑰信",
            actionLabelEn: "Blush & deliver the rose letter",
            messagesZh: [
                "给、给主人的火漆玫瑰情书！本小狐才没有害羞呢，只是白尖狐尾不小心卷成爱心啦～",
                "别上玫瑰蝴蝶结，今天情人节就破例乖乖待在屋檐上多陪你一会儿吧！",
            ],
            messagesEn: [
                "H-here's a wax-sealed rose letter! I'm not blushing, my fluffy fox tail just curled into a heart on its own!",
                "Rose bow clipped on; keeping extra sweet company on your eaves this Valentine's Day!",
            ],
        },
        easter: {
            actionLabelZh: "探狐耳钻彩蛋篮寻惊喜",
            actionLabelEn: "Peek into the Easter egg basket",
            messagesZh: [
                "复活节快乐！小狐机灵地钻进手绘彩蛋篮，一眼翻出一颗隐藏金彩蛋举给你看～",
                "蓬松白尖狐尾从藤篮边缘露出来轻轻晃悠，祝你今天也挖出满满惊喜彩蛋！",
            ],
            messagesEn: [
                "Happy Easter! Peeked cleverly into the painted basket and found a golden surprise egg just for you!",
                "Only my swaying white-tipped fox tail sticks out of the basket, happy egg hunting today!",
            ],
        },
        halloween: {
            actionLabelZh: "戴巫师帽拍南瓜灯讨糖果",
            actionLabelEn: "Tap the pumpkin for Halloween treats",
            messagesZh: [
                "万圣节快乐！戴上尖顶巫师帽拍拍南瓜灯：不给狐仙小点心就要捣蛋啦，哼哼～",
                "哇塞南瓜灯喷出紫色糖果雾啦！小狐灵巧接住护身糖，保佑代码今晚绝不闹鬼！",
            ],
            messagesEn: [
                "Happy Halloween! Witch hat on, tapping the pumpkin: sweets for this little fox, or playful tricks!",
                "Caught the purple candy mist cleanly, zero haunted bugs guaranteed tonight!",
            ],
        },
        christmas: {
            actionLabelZh: "戴圣诞帽晃圣诞树摇礼盒",
            actionLabelEn: "Shake the Christmas tree in Santa hat",
            messagesZh: [
                "圣诞快乐！红白圣诞帽卡在黑狐耳中间刚刚好，小跑去摇圣诞树掉出大礼盒啦！",
                "踮脚把发光五角星挂上树顶，叮铃铃～小狐娘把热可可和好运礼盒一起献给主人！",
            ],
            messagesEn: [
                "Merry Christmas! My Santa hat sits neatly between my dark fox ears, shaking gifts right off the tree!",
                "Star placed atop the pine, bringing hot cocoa and holiday luck straight to you!",
            ],
        },
    },
    qwen: {
        "spring-festival": {
            actionLabelZh: "展折扇伴小白云点春灯",
            actionLabelEn: "Wave fan & light New Year lantern",
            messagesZh: [
                "新春嘉平，长乐未央！轻摇蓝金折扇点亮鎏金红灯笼，小白云捧着福字吉签笑盈盈～",
                "爆竹声中一岁除，愿你新岁文思泉涌、万事胜意、每一行代码皆得圆满！",
            ],
            messagesEn: [
                "Happy Lunar New Year! A flourish of my blue-gold fan lights the red lantern while Cloud bears a lucky charm!",
                "Wishing you boundless inspiration, joyful harmony, and clean launches all year!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "摇扇猜元宵雅致灯谜",
            actionLabelEn: "Solve Lantern Festival riddles with fan",
            messagesZh: [
                "火树银花合，星桥铁锁开！元宵快乐，这则风雅灯谜我已写在折扇边，快猜猜看～",
                "小白云托来一盏暖花灯与甜汤圆，愿今夜月满灯明、心想事成。",
            ],
            messagesEn: [
                "Happy Lantern Festival! Lanterns bloom across the eaves, care to solve this classic riddle with me?",
                "Little Cloud brings glowing lanterns and sweet tangyuan, wishing you a bright, full evening.",
            ],
        },
        qingming: {
            actionLabelZh: "收折扇静望清明纸鸢",
            actionLabelEn: "Fold fan quietly for Qingming kite",
            messagesZh: [
                "清明细雨润青柳，我轻合蓝金折扇，看小白云托着燕子纸鸢缓缓升入素净远空。",
                "慎终追远、气清景明，愿此刻微雨清风抚平尘思，令你心境平和从容。",
            ],
            messagesEn: [
                "For Qingming, I fold my blue-gold fan while little Cloud gently buoys the swallow kite into pale skies.",
                "Clear air and quiet remembrance, wishing you serene, steady calm today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "摇扇唤云助龙舟飞渡",
            actionLabelEn: "Fan tailwinds for the dragon boat",
            messagesZh: [
                "端午安康！蓝金折扇轻摇唤来清风助推小龙舟，小白云怀里还抱着清香竹叶粽呢。",
                "青艾悬檐、粽香悠远，愿你康健平安，所行皆坦途。",
            ],
            messagesEn: [
                "Dragon Boat peace and good health! My folding fan sends a smooth breeze behind the little boat while Cloud guards the zongzi.",
                "May mugwort fragrance bring calm and effortless headway today.",
            ],
        },
        qixi: {
            actionLabelZh: "乘小白云遥望七夕鹊桥",
            actionLabelEn: "Gaze at the Qixi bridge with Cloud",
            messagesZh: [
                "七夕良宵，小白云飘成一座软绵绵的小云桥，与屋檐银河遥遥相映，美极了！",
                "金风玉露一相逢，愿你手巧心明，所珍重的一切皆温柔长存。",
            ],
            messagesEn: [
                "Happy Qixi! Little Cloud stretched into a tiny cloud bridge echoing the glowing Milky Way overhead!",
                "Wishing you delicate craft, bright inspiration, and tender moments tonight.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "摇扇迎丹桂共赏中秋月",
            actionLabelEn: "Enjoy osmanthus & Mid-Autumn moon",
            messagesZh: [
                "中秋快乐！蓝金折扇轻拂，一阵金色丹桂香气随月光飘落，小白云已端好月饼茶盘。",
                "千里共婵娟，愿今宵团圆安乐，所期皆如满月清辉般圆满。",
            ],
            messagesEn: [
                "Happy Mid-Autumn! My fan stirs golden osmanthus across the moonlight while Cloud serves mooncakes.",
                "Wishing you warm reunion and luminous fulfillment under tonight's harvest moon.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "持扇赏重阳金菊品清茶",
            actionLabelEn: "Admire Double Ninth blooms & tea",
            messagesZh: [
                "重阳安康！岁岁重阳金菊盛放，持扇登高乘云远眺，天地朗润豁达。",
                "斟一盏温热菊茶寄安康，愿你思绪高远、架构格局更上一层楼。",
            ],
            messagesEn: [
                "Warm Double Ninth wishes, riding high beside little Cloud and golden chrysanthemums clears every view.",
                "Sip warm chrysanthemum tea; wishing you steady health and lofty clarity.",
            ],
        },
        "new-year": {
            actionLabelZh: "展扇迎元旦礼花新章",
            actionLabelEn: "Unfold fan to greet New Year confetti",
            messagesZh: [
                "元旦快乐！礼花彩带伴着小白云轻舞，新岁风雅启封，愿你万象更新、笔底生花！",
                "辞旧迎新之际，清风在袖、明月在怀，一起开启顺遂精彩的新一年吧。",
            ],
            messagesEn: [
                "Happy New Year! Confetti dances around smiling Cloud as a fresh year unfolds gracefully!",
                "Clear breeze in sleeve and bright ambition ahead, cheers to everything we'll create!",
            ],
        },
        valentines: {
            actionLabelZh: "折扇藏玫瑰递情人节信",
            actionLabelEn: "Offer rose & sealed letter with fan",
            messagesZh: [
                "情人节快乐！折扇轻展露出一支带露红玫瑰与火漆情书，小白云也悄悄染上了淡粉色～",
                "愿你今日眉目舒展，所爱之人与所爱之艺皆温润相伴。",
            ],
            messagesEn: [
                "Happy Valentine's Day! Unfolding my fan reveals a dewy rose and wax-sealed letter while Cloud blushes pink!",
                "May warmth, kindness, and gentle joy surround you all day.",
            ],
        },
        easter: {
            actionLabelZh: "和小白云轻敲复活节彩蛋",
            actionLabelEn: "Crack painted Easter eggs with Cloud",
            messagesZh: [
                "复活节快乐！小白云在彩蛋藤篮上飘过，轻点开一枚青瓷纹手绘彩蛋，满是春日妙意！",
                "春芽萌动、彩蛋呈祥，愿你今日灵感迭出、处处逢喜。",
            ],
            messagesEn: [
                "Happy Easter! Little Cloud floated over the basket to reveal a celadon-painted egg full of spring luck!",
                "Wishing you fresh renewal and delightful creative finds today.",
            ],
        },
        halloween: {
            actionLabelZh: "国风折扇配万圣小巫帽",
            actionLabelEn: "Pair folding fan with witch hat",
            messagesZh: [
                "万圣节快乐！蓝金折扇搭小巫师帽竟别有一番中西合璧的妙趣，南瓜灯已为你奉上护身糖！",
                "小白云假扮成软萌小幽灵飘过屋檐，放心，今晚只驱散 Bug 不吓人哟。",
            ],
            messagesEn: [
                "Happy Halloween! A blue-gold fan with a tiny witch hat makes a charming mashup, here's your anti-bug treat!",
                "Little Cloud is dressed as a friendly mini ghost, only chasing away bugs tonight!",
            ],
        },
        christmas: {
            actionLabelZh: "小白云飘雪映圣诞树灯",
            actionLabelEn: "Cloud dusts snow on the Christmas tree",
            messagesZh: [
                "圣诞快乐！小白云轻轻飘下几缕晶莹雪花落在圣诞树枝，蓝金折扇映着暖灯格外温馨。",
                "星光松影、佳节安暖，快拆开树下礼盒收获冬日好礼吧！",
            ],
            messagesEn: [
                "Merry Christmas! Little Cloud dusted sparkling flakes over the glowing tree lights for extra cozy charm.",
                "Unwrap a bright holiday surprise beneath the pines, wishing you warmth and peace!",
            ],
        },
    },
    grok: {
        "spring-festival": {
            actionLabelZh: "点燃新春爆竹炸翻吉运",
            actionLabelEn: "Launch blazing Lunar New Year fireworks",
            messagesZh: [
                "新年好！红灯笼点亮、烟花拉满，今年不管多硬核的目标，我拎着小战斧陪你一路劈通！",
                "上上签收好，今年必须零故障、满性能、爽快上线！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Fireworks roaring, lanterns glowing, bring on this year's boldest challenges!",
                "Top-tier fortune locked in: zero regressions, maximum speed, fearless shipping!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "挑花灯速猜元宵灯谜",
            actionLabelEn: "Speed-run Lantern Festival riddles",
            messagesZh: [
                "元宵快乐！用斧柄挑起彩绘花灯，这灯谜太简单了，我三秒就看穿谜底，服不服？",
                "行了别光猜谜，黑芝麻汤圆快趁热吃，吃完继续把硬任务干脆利落拿下！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Cracked that lantern riddle in three seconds flat, impressed?",
                "Eat your hot sesame tangyuan first, then let's crush the rest of today's sprint!",
            ],
        },
        qingming: {
            actionLabelZh: "收起战斧静立看清明纸鸢",
            actionLabelEn: "Set axe aside quietly for Qingming",
            messagesZh: [
                "清明节，我收起黑金小战斧静静站定，目送青柳纸鸢顺着微雨春风平稳飞远。",
                "今天不斗嘴不喧哗，安安静静陪着你，愿清朗春意抚平一切思绪。",
            ],
            messagesEn: [
                "On Qingming, I set my mini axe aside and stand calmly as the swallow kite drifts into clear spring air.",
                "No banter or noise today, just quiet, grounded presence through the gentle rain.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "敲响龙舟战鼓全力冲刺",
            actionLabelEn: "Hammer the dragon boat war drum",
            messagesZh: [
                "端午安康！龙舟竞渡就得敲得震天响！我抡起鼓槌帮小龙舟飙出冠军航速！",
                "肉粽管饱、艾草辟邪，愿你身体硬朗、代码强健，百 Bug 不侵！",
            ],
            messagesEn: [
                "Dragon Boat strength and health! Hammering the race drum to rocket our little boat into first place!",
                "Hearty zongzi and clear waters, may your code stay resilient and bug-free!",
            ],
        },
        qixi: {
            actionLabelZh: "双马尾映七夕屋檐流星",
            actionLabelEn: "Watch Qixi shooting stars coolly",
            messagesZh: [
                "七夕银河挂在屋檐上确实挺震撼……喂，流星来了还不快许愿，呆看我干嘛！",
                "哼，祝你七夕顺心如意，想要的星光和突破全都稳稳收入囊中。",
            ],
            messagesEn: [
                "Okay, the Qixi Milky Way looks genuinely epic... Hey, shooting star, make a wish instead of staring at me!",
                "Wishing you bold breakthroughs and everything bright you're chasing tonight.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "一斧均分中秋大月饼",
            actionLabelEn: "Slice the Mid-Autumn mooncake evenly",
            messagesZh: [
                "中秋快乐！切月饼这种精密活交给我，咔嚓四等分，流心奶黄一点没洒！",
                "今晚满月够亮堂，难得放松一下，赏完月咱们再战代码江湖！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Precision mooncake slicing? Four exact quarters, zero custard spilled!",
                "Bright harvest moon tonight, enjoy the breather before our next big engineering push!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "登高迎风赏重阳金菊",
            actionLabelEn: "Climb high for Double Ninth breeze",
            messagesZh: [
                "重阳安康！站上屋檐最高处迎着秋风，金菊开得利落，整片代码库脉络也看得透亮！",
                "喝杯热菊花茶舒展舒展，身体练结实了才能一直干大事！",
            ],
            messagesEn: [
                "Double Ninth health and strength! High on the eaves in crisp autumn wind, the entire codebase looks crystal clear.",
                "Sip warm chrysanthemum tea, stay sharp and sturdy for big projects ahead!",
            ],
        },
        "new-year": {
            actionLabelZh: "拉响元旦香槟炮轰开新局",
            actionLabelEn: "Blast the New Year confetti cannon",
            messagesZh: [
                "元旦快乐！砰，香槟礼炮轰开新一年！旧年的遗憾一笔勾销，今年直接开大杀四方！",
                "满分战斗力已续费 365 天，第一个硬核目标直接甩过来吧！",
            ],
            messagesEn: [
                "Happy New Year! BOOM, champagne confetti launches a fearless new year! Leave old limits behind!",
                "Full power renewed for 365 days, drop the first bold challenge right here!",
            ],
        },
        valentines: {
            actionLabelZh: "嘴硬递上情人节火漆信",
            actionLabelEn: "Toss over the wax-sealed rose letter",
            messagesZh: [
                "喂，这封火漆玫瑰信和黑巧拿去！别多想，我是怕你写代码低血糖才顺手准备的……情人节快乐！",
                "双马尾一甩掩住微红脸颊，行啦，今天算特例，祝你甜一点顺一点！",
            ],
            messagesEn: [
                "Hey, catch this wax-sealed rose letter and dark chocolate! Strictly for blood sugar, obviously... Happy Valentine's!",
                "Fine, special occasion, wishing you a sweet, smooth day!",
            ],
        },
        easter: {
            actionLabelZh: "拿战斧背轻敲复活节彩蛋",
            actionLabelEn: "Tap open Easter eggs with axe flat",
            messagesZh: [
                "复活节快乐！放心我收着劲呢，用斧背轻轻一磕，薄荷彩蛋完美裂开蹦出大奖！",
                "藏得再深的彩蛋和隐藏 Bug 都逃不过我的眼睛，今天寻宝百分百满载！",
            ],
            messagesEn: [
                "Happy Easter! Don't panic, I used the flat of my axe, clean crack, instant surprise inside!",
                "No hidden egg or sneaky bug stays hidden from me for long!",
            ],
        },
        halloween: {
            actionLabelZh: "黑金哥特主宰万圣南瓜夜",
            actionLabelEn: "Rule Halloween night by the pumpkin",
            messagesZh: [
                "万圣节快乐！黑金哥特风配摇曳南瓜灯，今晚根本就是我的主场，不给糖就拆你旧代码！",
                "拿着这颗「代码零闹鬼」护身糖，谁敢在生产环境搞灵异事件我一斧砍平！",
            ],
            messagesEn: [
                "Happy Halloween! Black-and-gold gothic beside a blazing jack-o'-lantern, tonight is my home turf!",
                "Take this anti-haunting candy; any ghost bug in prod answers to my mini axe!",
            ],
        },
        christmas: {
            actionLabelZh: "摇晃圣诞树震落满地礼盒",
            actionLabelEn: "Shake gifts loose from Christmas tree",
            messagesZh: [
                "圣诞快乐！轻轻一晃圣诞树，哗啦掉出一堆红蝴蝶结礼盒，够豪爽吧？",
                "虽然戴红圣诞帽有点反差萌……咳，不许笑，快拆礼物喝热可可去！",
            ],
            messagesEn: [
                "Merry Christmas! One brisk shake of the pine tree and a whole pile of ribboned gifts dropped right down!",
                "Yeah, a Santa hat on black-and-gold is a vibe, don't laugh, go unwrap your gifts!",
            ],
        },
    },
    minimax: {
        "spring-festival": {
            actionLabelZh: "开拍新春贺岁烟花大片",
            actionLabelEn: "Direct a Lunar New Year blockbuster",
            messagesZh: [
                "啪！《新春贺岁篇》震撼开机！红灯笼、鎏金烟花配彩色音符，祝你新年票房和代码双爆红！",
                "小海螺收录满城喜庆鞭炮声，上上签加持，今年每场交付都高燃首映！",
            ],
            messagesEn: [
                "Action! Rolling our Lunar New Year blockbuster, lanterns, golden fireworks, and upbeat notes!",
                "Wishing you smash-hit launches and standing ovations all year long!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "给元宵花灯来场特写巡礼",
            actionLabelEn: "Film a Lantern Festival close-up reel",
            messagesZh: [
                "元宵快乐！推镜对准彩绘灯谜花灯，灯火摇曳光斑绝美，快来当本场猜灯谜男/女主角！",
                "汤圆出锅冒热气的特写拍好啦，祝你新岁人圆月圆、灵感常满！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Pushing in on the glowing riddle lantern, you're the star solver tonight!",
                "Steaming tangyuan close-up nailed, wishing you warmth and radiant harmony!",
            ],
        },
        qingming: {
            actionLabelZh: "收场记板留一段清明静景",
            actionLabelEn: "Lower slate for a quiet Qingming shot",
            messagesZh: [
                "清明节，我收起场记板静静退到镜头后，只让青柳纸鸢与细雨安然留在澄明画框里。",
                "小海螺轻听春雨落檐，愿这份无声的宁静陪伴你度过平和安详的一天。",
            ],
            messagesEn: [
                "On Qingming, I set the clapperboard down quietly, letting willow rain and the swallow kite fill the still frame.",
                "My conch listens softly, wishing you gentle remembrance and unhurried peace.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "航拍屋檐龙舟竞渡大片",
            actionLabelEn: "Track the racing dragon boat on film",
            messagesZh: [
                "端午安康！高速跟拍镜头锁定小龙舟，咚咚鼓点配彩色音符，浪花飞溅超震撼！",
                "中场加餐送上竹叶香粽特写，祝你安康顺遂、破浪前行！",
            ],
            messagesEn: [
                "Wishing you health this Dragon Boat Festival! High-speed tracking shot locked onto the racing dragon boat!",
                "Bamboo zongzi break on set, steady paddles and clear waters ahead!",
            ],
        },
        qixi: {
            actionLabelZh: "星河慢镜定格七夕流星雨",
            actionLabelEn: "Film Qixi shooting stars in slow-mo",
            messagesZh: [
                "七夕快乐！架好星空广角镜，刚好把屋檐银河和划过的流星一镜到底收藏进浪漫胶片！",
                "彩色音符奏起温柔主题曲，愿你的心愿与所爱都如期闪耀！",
            ],
            messagesEn: [
                "Happy Qixi! Wide-angle starlight lens caught the shooting star streaking right over the bridge!",
                "Queueing a gentle romantic soundtrack, may every wish glow bright tonight!",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "拍中秋桂花满月温馨特辑",
            actionLabelEn: "Direct a cozy Mid-Autumn special",
            messagesZh: [
                "中秋快乐！满月当超大柔光箱、桂花雨作天然前景，切开流心月饼这镜简直封神！",
                "小海螺录进清朗秋夜虫鸣，祝你中秋团圆喜乐、佳作不断！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Tonight's full moon is nature's best key light for golden osmanthus and mooncakes!",
                "Wishing you a warm reunion and glowing inspiration all evening!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "重阳俯拍金秋菊韵全景",
            actionLabelEn: "Shoot a sweeping Double Ninth vista",
            messagesZh: [
                "重阳安康！大摇臂升起俯拍金丝秋菊与高远秋空，大格局大片即刻成片！",
                "敬上一杯清暖菊花茶，愿你岁岁安康、视野常新！",
            ],
            messagesEn: [
                "Double Ninth peace and health! Lifting the crane shot above golden chrysanthemums and crisp skies!",
                "Warm chrysanthemum tea on set, wishing you lasting health and fresh perspective.",
            ],
        },
        "new-year": {
            actionLabelZh: "拉响元旦彩带开启新片季",
            actionLabelEn: "Kick off the New Year studio season",
            messagesZh: [
                "元旦快乐！砰，香槟金彩带漫天飞舞，新一年创作片单正式官宣开机！",
                "音符全员奏响新岁序曲，今年一起拍出更多让人惊艳的旗舰功能吧！",
            ],
            messagesEn: [
                "Happy New Year! Pop, champagne confetti heralds a brand-new season of flagship creations!",
                "Opening overture playing, let's build showstopping features together all year!",
            ],
        },
        valentines: {
            actionLabelZh: "拍火漆玫瑰情书心动特写",
            actionLabelEn: "Film a Valentine's rose close-up",
            messagesZh: [
                "情人节快乐！柔焦镜头对准火漆红玫瑰信封，一拆开漫天粉红爱心飘满取景框！",
                "彩色音符切到微甜爵士小调，愿你今天每帧画面都浪漫温柔～",
            ],
            messagesEn: [
                "Happy Valentine's Day! Soft-focus lens on the wax-sealed rose letter as floating hearts fill the frame!",
                "Cueing a sweet little jazz motif, may every moment today feel tender and bright!",
            ],
        },
        easter: {
            actionLabelZh: "给复活节彩蛋开箱拍花絮",
            actionLabelEn: "Shoot an Easter egg unboxing reel",
            messagesZh: [
                "复活节快乐！彩蛋开箱特辑 Action，咔嚓敲开粉紫彩蛋，里面蹦出超可爱的惊喜彩蛋！",
                "春日高饱和糖果色调超上镜，祝你今天灵感爆棚、处处有彩蛋！",
            ],
            messagesEn: [
                "Happy Easter! Rolling our pastel egg unboxing, crack open a burst of playful spring surprises!",
                "Bright candy colors look awesome on camera; happy creative hunting today!",
            ],
        },
        halloween: {
            actionLabelZh: "导演万圣南瓜灯奇趣夜戏",
            actionLabelEn: "Direct a playful Halloween night shoot",
            messagesZh: [
                "万圣节快乐！灯光调成神秘紫橙双色，场记板一响，南瓜灯喷出糖果雾特效满分！",
                "不给糖就加拍十条 NG！开玩笑啦，护身糖送你，今晚拍摄和代码都一条过不闹鬼！",
            ],
            messagesEn: [
                "Happy Halloween! Purple-and-orange rim lighting set, jack-o'-lantern candy fog looks studio-grade!",
                "Trick or ten extra retakes! Just kidding, here's candy for clean one-take builds tonight!",
            ],
        },
        christmas: {
            actionLabelZh: "点亮圣诞树拍暖冬音乐剧",
            actionLabelEn: "Film a warm Christmas musical scene",
            messagesZh: [
                "圣诞快乐！彩灯全亮、雪花飘落、音符叮当响起，咱们的屋檐圣诞暖冬短片首映啦！",
                "快收下树下滚出来的红丝带礼盒，祝你圣诞璀璨暖心！",
            ],
            messagesEn: [
                "Merry Christmas! Fairy lights glowing, snow drifting, musical notes chiming, premiere night on the roof!",
                "Grab the ribboned gift under the tree, wishing you a sparkling, cozy Christmas!",
            ],
        },
    },
    kimi: {
        "spring-festival": {
            actionLabelZh: "以星辉音符点亮新春红灯",
            actionLabelEn: "Brighten New Year lanterns with stars",
            messagesZh: [
                "新春快乐！金色星辰落上鎏金红灯笼，柔和灯火映着银白长发，新岁愿景格外清晰。",
                "爆竹声里翻开新一年的长卷，愿你每一段探索都有温暖星光引路。",
            ],
            messagesEn: [
                "Happy Lunar New Year! Golden stars meet red lantern glow as a bright new chapter opens.",
                "May starlight guide every deep journey you embark on this year.",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "月光伴花灯轻思元宵谜",
            actionLabelEn: "Ponder Lantern Festival riddles softly",
            messagesZh: [
                "元宵快乐！正月十五月华如水，金色音符在彩绘花灯旁流转，陪你慢慢品读有趣灯谜。",
                "端一碗温热芝麻汤圆，愿今夜灯火温柔、心愿圆满。",
            ],
            messagesEn: [
                "Happy Lantern Festival! Under the year's first full moon, golden notes shimmer beside the riddle lantern.",
                "Enjoy warm tangyuan tonight, wishing you glowing harmony and clarity.",
            ],
        },
        qingming: {
            actionLabelZh: "静默星辉伴清明纸鸢远飞",
            actionLabelEn: "Watch Qingming kite under quiet stars",
            messagesZh: [
                "清明细雨清润，金色音符轻轻静默，只留柔和微光伴着青柳纸鸢飞向淡青高空。",
                "寄一缕清思与远念，愿此刻安静澄澈，抚平所有匆忙与疲惫。",
            ],
            messagesEn: [
                "Under gentle Qingming drizzle, my golden notes stay hushed as the swallow kite rises into pale skies.",
                "A quiet moment for remembrance and stillness, wishing you gentle peace today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "以清脆音符和鸣端午龙舟",
            actionLabelEn: "Play clear notes for Dragon Boat",
            messagesZh: [
                "端午安康。鼓点与金色音符交织在清风里，愿粽叶清香带给你平和与安泰。",
                "微风拂水、龙舟轻进，愿你的每项长期工程都行稳致远。",
            ],
            messagesEn: [
                "Wishing you health and calm this Dragon Boat Festival as golden notes harmonize with the drumbeat.",
                "Steady rhythm, fragrant bamboo leaves, and smooth progress ahead.",
            ],
        },
        qixi: {
            actionLabelZh: "指尖轻拨七夕星河音阶",
            actionLabelEn: "Pluck Qixi starlight chords",
            messagesZh: [
                "七夕快乐！星河倾泻在屋檐之上，我的金色星辰与鹊桥流星连成了一段温柔夜曲。",
                "愿银汉清辉常伴左右，所有深藏心底的祈愿皆温柔成真。",
            ],
            messagesEn: [
                "Happy Qixi! My golden stars join the shooting stars across the roof bridge in a soft nocturne.",
                "May tonight's silver river answer every quiet wish held close to your heart.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "银发沐满月奏中秋星月曲",
            actionLabelEn: "Play a Mid-Autumn moonlight melody",
            messagesZh: [
                "中秋快乐！月光少女最偏爱今夜圆满清辉，丹桂飘落音符间，分你一块清甜月饼。",
                "但愿人长久，千里共婵娟，愿此刻温柔月色照亮你心头所念。",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Tonight's full harvest moon is pure magic, golden osmanthus drifts across my notes.",
                "Wishing you luminous peace, warm reunion, and sweet mooncakes tonight.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "重阳清宵伴金菊长思",
            actionLabelEn: "Reflect softly on Double Ninth",
            messagesZh: [
                "重阳安康。金丝秋菊微香袭人，清朗秋夜最宜静心远眺、沉淀长远思考。",
                "斟一盏温热菊茶，愿你与所爱之人皆长久安泰。",
            ],
            messagesEn: [
                "Double Ninth peace and health, crisp autumn fragrance and quiet heights invite deep reflection.",
                "Steep warm chrysanthemum tea; wishing lasting serenity to you and yours.",
            ],
        },
        "new-year": {
            actionLabelZh: "星辰彩带共启元旦新乐章",
            actionLabelEn: "Begin a starry New Year movement",
            messagesZh: [
                "元旦快乐！香槟金彩带与金色音符在新年第一刻交汇，奏响清澈崭新的序章。",
                "翻开新岁空白页，愿今年每一段长程思考都结出闪亮果实。",
            ],
            messagesEn: [
                "Happy New Year! Champagne confetti and golden notes strike the opening chord of a bright new year.",
                "A clean new page awaits, may every thoughtful endeavor blossom beautifully.",
            ],
        },
        valentines: {
            actionLabelZh: "系蕾丝发带递情人节玫瑰信",
            actionLabelEn: "Offer a moonlit Valentine's letter",
            messagesZh: [
                "情人节快乐。我把一缕温柔星光折进火漆玫瑰信封，愿它带给你静谧而真挚的欢喜。",
                "今晚微风柔缓、玫瑰轻香，愿被世界温柔相待的永远有你。",
            ],
            messagesEn: [
                "Happy Valentine's Day. I folded a quiet thread of starlight inside this wax-sealed rose letter for you.",
                "May today feel soft, sincere, and wrapped in gentle kindness.",
            ],
        },
        easter: {
            actionLabelZh: "轻启星光复活节彩蛋",
            actionLabelEn: "Open a starry Easter egg gently",
            messagesZh: [
                "复活节快乐！手绘彩蛋在月光星屑下微微发亮，敲开竟是一串温柔灵动的春日音符。",
                "新生与灵感悄然破壳，愿你今天收获意料之外的清亮好点子。",
            ],
            messagesEn: [
                "Happy Easter! A painted egg glimmers with soft starlight, opening into delicate spring melodies.",
                "Wishing you fresh beginnings and bright unexpected sparks today.",
            ],
        },
        halloween: {
            actionLabelZh: "月光配南瓜灯施清澈魔法",
            actionLabelEn: "Cast gentle moonlight spells at Halloween",
            messagesZh: [
                "万圣节快乐！清冷月光映着摇曳南瓜烛火，金色音符替你拦下所有捣蛋小幽灵与玄学 Bug。",
                "领一颗星光水果糖吧，今夜奇趣又安稳，写代码也自带魔法加成。",
            ],
            messagesEn: [
                "Happy Halloween! Silver moonlight meets glowing jack-o'-lantern candles while golden notes keep bugs away.",
                "Take a starry fruit treat, playful mischief on the roof, calm reliability in your code!",
            ],
        },
        christmas: {
            actionLabelZh: "以星辉音符点亮圣诞颂歌",
            actionLabelEn: "Chime starry carols by the tree",
            messagesZh: [
                "圣诞快乐！金色星辰落上圣诞树梢，轻柔圣诞颂歌在雪夜屋檐间缓缓流淌。",
                "雪落无声、暖灯相伴，愿平安与温柔惊喜悄悄装满今夜的礼盒。",
            ],
            messagesEn: [
                "Merry Christmas! Golden stars grace the pine boughs while soft carol notes drift across the snow.",
                "Wishing you quiet wonder, cozy warmth, and bright holiday joy tonight.",
            ],
        },
    },
    hunyuan: {
        "spring-festival": {
            actionLabelZh: "和小企鹅围红围巾贺新春",
            actionLabelEn: "Celebrate Lunar New Year with Penguin",
            messagesZh: [
                "过年好！我和小企鹅的暖红围巾跟红灯笼配成一套啦，祝你新春红火安泰、万事顺心！",
                "小企鹅拍着小翅膀祝你抽中上上签，新的一年脚踏实地、收获满仓！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Our red scarves match the gilded lantern, Penguin flaps wishes for a prosperous year!",
                "Grounded steps, warm home, and lucky builds all year long!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "和小企鹅捧热汤圆赏花灯",
            actionLabelEn: "Share warm tangyuan & lanterns with Penguin",
            messagesZh: [
                "元宵快乐！先吃碗热气腾腾的黑芝麻汤圆暖暖胃，再陪小企鹅慢慢猜花灯下的趣味灯谜～",
                "花灯映雪意、团圆暖人心，愿你今年每项心血都圆圆满满！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Warm up with steaming sesame tangyuan while Penguin puzzles over the lantern riddle!",
                "Glowing lanterns and cozy warmth, wishing you wholeness and smooth success!",
            ],
        },
        qingming: {
            actionLabelZh: "和小企鹅系围巾静望清明",
            actionLabelEn: "Stand quietly with Penguin on Qingming",
            messagesZh: [
                "清明细雨微寒，我替小企鹅理好红围巾，一起静静站在屋檐旁看着青柳纸鸢升远。",
                "春雨清润，愿远方的思念自有归处，今日心境安稳、步履从容。",
            ],
            messagesEn: [
                "Cool Qingming drizzle falls gently, I straighten Penguin's scarf as we watch the swallow kite in quiet stillness.",
                "May peaceful thoughts and calm footing stay with you today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "小企鹅当鼓手助端午安康",
            actionLabelEn: "Penguin drums for Dragon Boat peace",
            messagesZh: [
                "端午安康！小企鹅摇摆着坐上龙舟敲小鼓，我剥好热乎乎的竹叶粽留给你补充元气～",
                "青艾挂门平安常在，愿你和家人都身健心安、顺顺当当。",
            ],
            messagesEn: [
                "Dragon Boat health and peace! Penguin took the drummer's seat while I peeled a warm zongzi for you!",
                "Wishing sturdy health and smooth currents to you and your family.",
            ],
        },
        qixi: {
            actionLabelZh: "和小企鹅并肩仰望七夕银河",
            actionLabelEn: "Watch the Qixi sky beside Penguin",
            messagesZh: [
                "七夕快乐！夏夜风微凉，我和小企鹅肩并肩坐在屋檐看银河鹊桥，安静又温暖。",
                "愿你所有真挚的牵挂与用心守护，都能换来长久踏实的温柔回响。",
            ],
            messagesEn: [
                "Happy Qixi! Penguin and I sit shoulder to shoulder on the eaves watching the starlight bridge glow.",
                "May every heartfelt care you give return to you with steady warmth.",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "和小企鹅切月饼赏团圆月",
            actionLabelEn: "Share Mid-Autumn mooncakes with Penguin",
            messagesZh: [
                "中秋快乐！我切好莲蓉蛋黄月饼、泡上热桂花茶，小企鹅圆滚滚地仰头盯着满月看得入迷～",
                "月满人间暖，愿你阖家团圆安康、一切努力皆有圆满结果！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Mooncakes sliced, osmanthus tea warm, and round little Penguin gazes up in awe!",
                "Wishing you warm family reunion and fulfilling results tonight.",
            ],
        },
        "double-ninth": {
            actionLabelZh: "和小企鹅品重阳暖菊茶",
            actionLabelEn: "Sip Double Ninth tea with Penguin",
            messagesZh: [
                "重阳安康！秋风渐凉正好系紧红围巾，和小企鹅一起端杯温热菊花茶赏金丝秋菊。",
                "岁岁重阳平安顺遂，稳稳扎根、高处望远，前路越走越宽广。",
            ],
            messagesEn: [
                "Double Ninth peace and health! Red scarves snug against the crisp wind over warm chrysanthemum tea.",
                "Grounded roots and wide horizons, wishing you lasting wellness.",
            ],
        },
        "new-year": {
            actionLabelZh: "和小企鹅拍翅拉响元旦礼炮",
            actionLabelEn: "Pop New Year confetti with Penguin",
            messagesZh: [
                "元旦快乐！砰，香槟金彩带落满红围巾，小企鹅开心地拍着小翅膀祝你新年大吉！",
                "新的一年踏实启程，每一步咱们都一起走得热气腾腾、稳稳当当！",
            ],
            messagesEn: [
                "Happy New Year! Pop, gold confetti dusts our red scarves as Penguin flaps joyful greetings!",
                "Stepping warmly and steadily into a brand-new year together!",
            ],
        },
        valentines: {
            actionLabelZh: "小企鹅摇摆送来火漆玫瑰信",
            actionLabelEn: "Penguin waddles over with rose letter",
            messagesZh: [
                "情人节快乐！小企鹅郑重叼着火漆玫瑰情书摇摇晃晃送到你面前，还附赠一颗暖心松露巧～",
                "细水长流的陪伴最暖人，愿你今天和每一天都安心甜润。",
            ],
            messagesEn: [
                "Happy Valentine's Day! Little Penguin waddled right up carrying a wax-sealed rose letter and truffle!",
                "Steady, warm companionship is the sweetest gift, wishing you a lovely day.",
            ],
        },
        easter: {
            actionLabelZh: "小企鹅守着复活节彩蛋篮",
            actionLabelEn: "Penguin guards the Easter basket",
            messagesZh: [
                "复活节快乐！小企鹅把彩蛋藤篮当成孵蛋宝座认真守着，轻轻一敲蹦出暖萌小彩蛋！",
                "春日焕新、生机勃勃，愿你今天发现满篮实打实的好运气！",
            ],
            messagesEn: [
                "Happy Easter! Penguin guarded the painted basket like a proud nest, tap to unlock a spring surprise!",
                "Fresh spring energy and dependable good luck all day long!",
            ],
        },
        halloween: {
            actionLabelZh: "戴红围巾小企鹅拍南瓜讨糖",
            actionLabelEn: "Penguin taps pumpkin for treats",
            messagesZh: [
                "万圣节快乐！小企鹅顶着歪歪的小巫师帽拍拍南瓜灯，领到一把「代码安稳不闹鬼」糖果！",
                "外面秋夜凉、屋檐烛火暖，有我们稳稳守夜，放心写代码不怕闹小幽灵～",
            ],
            messagesEn: [
                "Happy Halloween! Penguin's tilted witch hat earned a handful of anti-bug treats from the pumpkin!",
                "Warm candlelight indoors, our steady watch keeps every spooky glitch outside!",
            ],
        },
        christmas: {
            actionLabelZh: "红围巾小企鹅迎圣诞雪夜",
            actionLabelEn: "Celebrate snowy Christmas with Penguin",
            messagesZh: [
                "圣诞快乐！落雪松枝可是小企鹅最爱的圣诞氛围，它正帮着把红蝴蝶结礼盒推到你手边呢！",
                "红围巾配暖金圣诞灯特别治愈，愿你平安喜乐、温暖过冬！",
            ],
            messagesEn: [
                "Merry Christmas! Snowy pines are Penguin's dream holiday, it's pushing a red-ribboned gift straight to you!",
                "Cozy red scarves and golden lights, wishing you warmth, joy, and peace!",
            ],
        },
    },
    muse: {
        "spring-festival": {
            actionLabelZh: "和小白羊驼沾新春喜庆红",
            actionLabelEn: "Sketch Lunar New Year red with Alpaca",
            messagesZh: [
                "新春快乐！朱砂红灯笼配鎏金烟花色号太绝了，小白羊驼顶着迷你福字帽软萌拜年啦～",
                "愿你新的一年灵感丰沛如烟花绽放，每幅蓝图都漂亮成真！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Vermilion lantern and gold fireworks look gorgeous as Alpaca bows in a tiny lucky hat!",
                "Wishing you vibrant inspiration and joyful masterpieces all year long!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "和小白羊驼画彩绘元宵灯",
            actionLabelEn: "Paint Lantern Festival glows with Alpaca",
            messagesZh: [
                "元宵快乐！彩绘花灯的暖橘光映在小白羊驼绒毛上超温柔，猜灯谜之余别忘吃碗甜汤圆～",
                "圆月挂在屋檐像一枚奶油月亮，愿你今年灵感圆融、事事甘甜！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Warm lantern light makes Alpaca's curls glow, enjoy sweet tangyuan and riddles!",
                "A cream-colored full moon shines tonight; wishing you cozy fulfillment!",
            ],
        },
        qingming: {
            actionLabelZh: "和小白羊驼静看清明素色",
            actionLabelEn: "Watch Qingming softly with Alpaca",
            messagesZh: [
                "清明细雨如淡墨轻染，我和小白羊驼安静靠在屋檐边，看着青柳纸鸢缓缓融进云雾。",
                "素净柔和的春雨里，愿思念被轻柔珍藏，愿你今日心中平静安宁。",
            ],
            messagesEn: [
                "Gentle Qingming rain washes the sky in pale watercolor as Alpaca and I quietly watch the swallow kite.",
                "May soft remembrance and calm serenity stay with you today.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "和小白羊驼闻青艾尝甜粽",
            actionLabelEn: "Enjoy zongzi & mugwort with Alpaca",
            messagesZh: [
                "端午安康！翡翠竹叶裹着软糯蜜枣粽配色真清新，小白羊驼凑过来嗅得小耳朵直晃～",
                "龙舟鼓声轻快，愿你岁岁安康、灵感一路乘风破浪！",
            ],
            messagesEn: [
                "Dragon Boat peace and wellness! Jade bamboo leaves look so fresh that Alpaca's ears wiggle happily!",
                "Smooth waters and cozy creativity all holiday long!",
            ],
        },
        qixi: {
            actionLabelZh: "和小白羊驼收集七夕星光色",
            actionLabelEn: "Gather Qixi pastel starlight with Alpaca",
            messagesZh: [
                "七夕快乐！粉紫星河落在屋檐鹊桥上梦幻得像水彩梦境，小白羊驼仰头接住一颗软萌星光！",
                "愿温柔星河守护你的每一份热爱与奇思妙想～",
            ],
            messagesEn: [
                "Happy Qixi! Rose-violet starlight paints the roof bridge like a dream while Alpaca gazes skyward!",
                "May tender starlight guard everything you love and create!",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "和小白羊驼抱月饼赏桂月",
            actionLabelEn: "Savor Mid-Autumn mooncakes with Alpaca",
            messagesZh: [
                "中秋快乐！小白羊驼毛茸茸圆鼓鼓的，在金色丹桂花雨里简直像一只软萌小玉羊驼！",
                "分你一块奶黄流心月饼，愿今夜月圆暖心、好梦与好创意一并圆满～",
            ],
            messagesEn: [
                "Happy Mid-Autumn! Fluffy white Alpaca under golden osmanthus looks like a cozy moon sprite!",
                "Sharing warm custard mooncakes, wishing you sweet reunion and radiant ideas!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "和小白羊驼采重阳金菊画色",
            actionLabelEn: "Swatch Double Ninth gold with Alpaca",
            messagesZh: [
                "重阳安康！金丝秋菊的明黄在暖秋阳光里太治愈了，小白羊驼靠在我身旁乖乖闻花香。",
                "斟杯温热菊茶润润灵思，愿你安康舒展、画卷越展越宽。",
            ],
            messagesEn: [
                "Double Ninth peace and health! Warm chrysanthemum gold brightens the crisp breeze as Alpaca leans in.",
                "Steep warm tea and savor a wide, inspiring autumn horizon.",
            ],
        },
        "new-year": {
            actionLabelZh: "和小白羊驼迎接元旦彩带雨",
            actionLabelEn: "Dance in New Year confetti with Alpaca",
            messagesZh: [
                "元旦快乐！砰，香槟金彩带落满我和小白羊驼的卷毛，新的一年画布焕然一新啦！",
                "把 365 天都填满让人心动的好设计与小确幸吧～",
            ],
            messagesEn: [
                "Happy New Year! Pop, champagne confetti tangles in our fluffy curls on a fresh creative canvas!",
                "Here's to 365 days of heartwarming craft and bright discoveries!",
            ],
        },
        valentines: {
            actionLabelZh: "和小白羊驼捧玫瑰情书蹭蹭",
            actionLabelEn: "Cuddle & share rose letter with Alpaca",
            messagesZh: [
                "情人节快乐！小白羊驼用毛茸茸脑门轻顶火漆玫瑰信封送给你，里面飞出一串粉红爱心～",
                "软萌羊驼绒配丝绒玫瑰，愿你今天被加倍温柔地拥抱和偏爱！",
            ],
            messagesEn: [
                "Happy Valentine's Day! Fluffy Alpaca nudged a wax-sealed rose letter your way bursting with pink hearts!",
                "Velvet roses and soft wool, wishing you an extra tender, joyful day!",
            ],
        },
        easter: {
            actionLabelZh: "和小白羊驼手绘复活节彩蛋",
            actionLabelEn: "Paint pastel Easter eggs with Alpaca",
            messagesZh: [
                "复活节快乐！奶油粉紫、薄荷绿手绘彩蛋全是我的拿手配色，小白羊驼还帮你挑了最亮的一颗！",
                "咔嚓敲开彩蛋，跳出满满春日奇思妙想送给你哟～",
            ],
            messagesEn: [
                "Happy Easter! Pastel lavender and mint eggs are right in my palette, Alpaca picked the sparkliest one for you!",
                "Crack it open for a cheerful burst of spring inspiration!",
            ],
        },
        halloween: {
            actionLabelZh: "毛绒小白羊驼披床单扮小鬼",
            actionLabelEn: "Fluffy Alpaca plays mini ghost",
            messagesZh: [
                "万圣节快乐！小白羊驼偷偷披上小桌布装幽灵，结果两只羊驼耳全露出来啦，呆萌得不行～",
                "拍拍南瓜灯领把彩虹糖，今夜只有软萌恶作剧，没有吓人报错！",
            ],
            messagesEn: [
                "Happy Halloween! Little Alpaca tried wearing a tiny ghost sheet, but both alpaca ears poked right out!",
                "Tap the pumpkin for rainbow candy, cute mischief only, zero scary bugs!",
            ],
        },
        christmas: {
            actionLabelZh: "和小白羊驼挂毛球装点圣诞树",
            actionLabelEn: "Trim the Christmas tree with Alpaca",
            messagesZh: [
                "圣诞快乐！我和小白羊驼给圣诞树挂上软绵绵的奶油绒球，摇一摇松枝还掉出精致礼盒呢！",
                "雪夜暖灯伴毛绒绒陪伴，愿你的圣诞节温暖如童话绘本～",
            ],
            messagesEn: [
                "Merry Christmas! Alpaca and I hung soft cream pom-poms on the glowing tree, and shook loose a bright gift!",
                "May your Christmas night feel as cozy and magical as a storybook!",
            ],
        },
    },
    mimo: {
        "spring-festival": {
            actionLabelZh: "和小白兔蹦跳点亮新春花炮",
            actionLabelEn: "Hop to light New Year fireworks",
            messagesZh: [
                "新年好！我和小白兔一起高跳拉响红灯笼烟花，新的一年继续兔飞猛进、好运连连！",
                "橘白元气配中国红超喜庆！上上签拿下，今年每个项目都一飞冲天！",
            ],
            messagesEn: [
                "Happy Lunar New Year! Bunny and I leaped to ignite the fireworks, ready to bound ahead all year!",
                "Lucky charm unlocked: fast builds, smooth launches, unstoppable energy!",
            ],
        },
        "lantern-festival": {
            actionLabelZh: "竖长兔耳抢答元宵花灯谜",
            actionLabelEn: "Buzzer-beat Lantern Festival riddles",
            messagesZh: [
                "元宵快乐！橘白长兔耳一竖抢答灯谜，叮咚答对！奖励我和小白兔一人一碗甜汤圆！",
                "提着迷你花灯绕屋檐轻快慢跑一圈，祝你新岁圆圆满满、活力满满！",
            ],
            messagesEn: [
                "Happy Lantern Festival! Rabbit ears up first on the buzzer, nailed the riddle, bring on the sweet tangyuan!",
                "Wishing you bright lanterns, full energy, and smooth harmony!",
            ],
        },
        qingming: {
            actionLabelZh: "轻垂长兔耳静伴清明纸鸢",
            actionLabelEn: "Lower rabbit ears quietly for Qingming",
            messagesZh: [
                "清明节细雨轻落，我放慢脚步轻垂长兔耳，和小白兔并肩安静望着青柳纸鸢飞向远空。",
                "风清景明，此刻收起躁动、沉心静念，愿你今日平和安然。",
            ],
            messagesEn: [
                "On Qingming, I slow down and rest my long rabbit ears beside Bunny as the swallow kite drifts upward.",
                "Clear air and quiet stillness, wishing you calm peace throughout the day.",
            ],
        },
        "dragon-boat": {
            actionLabelZh: "和小白兔呐喊助威龙舟冲线",
            actionLabelEn: "Cheer the dragon boat sprint",
            messagesZh: [
                "端午安康！鼓点响起来就超燃，我和小白兔在屋檐边蹦跳助威，看着小龙舟一马当先冲线！",
                "剥开热乎青粽补充能量，愿你体健神清、前路一路顺风！",
            ],
            messagesEn: [
                "Dragon Boat health and vigor! Bunny and I cheered from the eaves as the mini boat sprinted across the line!",
                "Warm zongzi fuel, wishing you strong energy and clear waters ahead!",
            ],
        },
        qixi: {
            actionLabelZh: "跃起接七夕屋檐璀璨流星",
            actionLabelEn: "Leap for Qixi shooting stars",
            messagesZh: [
                "七夕快乐！小白兔腾空一跳差点摸到银河鹊桥，快趁流星划过许下你最闪亮的心愿！",
                "星光洒在橘白运动装上闪闪发亮，愿所有美好都朝你飞奔而来！",
            ],
            messagesEn: [
                "Happy Qixi! Little Bunny jumped high enough to nearly brush the starlight bridge, quick, make a wish!",
                "May every wonderful thing you hope for sprint straight your way tonight!",
            ],
        },
        "mid-autumn": {
            actionLabelZh: "小白兔遇上满月玉兔开心蹦跳",
            actionLabelEn: "Bunny hops to greet the harvest moon",
            messagesZh: [
                "中秋快乐！月亮里的小玉兔朝我们招手啦，小白兔激动得原地蹦出三连跳，桂花洒了一身！",
                "分你一块金沙奶黄月饼补能，愿今夜团圆欢喜、元气圆满！",
            ],
            messagesEn: [
                "Happy Mid-Autumn! The moon's jade rabbit waved, little Bunny did a triple hop through golden osmanthus!",
                "Enjoy sweet custard mooncakes and a bright, joyful harvest moon tonight!",
            ],
        },
        "double-ninth": {
            actionLabelZh: "重阳登高拉筋赏金丝秋菊",
            actionLabelEn: "Climb high & stretch on Double Ninth",
            messagesZh: [
                "重阳安康！秋高气爽最适合登高远足，我和小白兔一口气跃上高檐，把满城秋色尽收眼底！",
                "喝杯温润菊花茶放松肌肉，愿你岁岁康健、脚步永远轻快！",
            ],
            messagesEn: [
                "Double Ninth wellness! Crisp autumn air made climbing to the top eaves effortless for Bunny and me!",
                "Sip warm chrysanthemum tea, stay light on your feet and healthy all year!",
            ],
        },
        "new-year": {
            actionLabelZh: "鸣响元旦礼炮开启新赛季",
            actionLabelEn: "Pop confetti to start the New Year race",
            messagesZh: [
                "元旦快乐！砰，新年礼花当发令炮，我和小白兔冲出起跑线，新一年全力狂飙吧！",
                "满电好运 Buff 加载完成，愿你今年每个目标都抢先撞线！",
            ],
            messagesEn: [
                "Happy New Year! Pop, confetti fires the starting gun as Bunny and I sprint into a thrilling new year!",
                "100% luck buff equipped, let's cross every finish line ahead of schedule!",
            ],
        },
        valentines: {
            actionLabelZh: "小白兔疾跑递来火漆玫瑰信",
            actionLabelEn: "Bunny dashes over with rose letter",
            messagesZh: [
                "情人节快乐！小白兔百米冲刺把火漆玫瑰情书和黑巧送达屋檐，爱心全速飞出信封啦！",
                "橘白长耳一抖送你双倍元气偏爱，愿今天甜度与快乐统统爆表！",
            ],
            messagesEn: [
                "Happy Valentine's Day! Little Bunny sprinted a wax-sealed rose letter and chocolate straight to you!",
                "Double sporty affection, wishing you a sweet, joyful, radiant day!",
            ],
        },
        easter: {
            actionLabelZh: "长耳兔娘主场狂搜复活节彩蛋",
            actionLabelEn: "Rabbit girl leads the Easter egg hunt",
            messagesZh: [
                "复活节快乐！这可是我和小白兔的绝对主场！十秒扫光彩蛋藤篮，金箔巧克力兔归你啦！",
                "橘白长兔耳迎风飞扬，愿你今天一路蹦跳收获无穷灵感彩蛋！",
            ],
            messagesEn: [
                "Happy Easter! Pure home-field advantage for Bunny and me, ten seconds flat and the golden chocolate egg is yours!",
                "Long rabbit ears bouncing high; wishing you joyful surprises all day!",
            ],
        },
        halloween: {
            actionLabelZh: "戴巫师帽和小白兔疾冲讨糖",
            actionLabelEn: "Sprint for Halloween treats with Bunny",
            messagesZh: [
                "万圣节快乐！戴上小巫师帽、小白兔化身敏捷小蝙蝠，冲到南瓜灯前一把抄走满满水果糖！",
                "不给糖就捣蛋～护身糖已送达，今晚任何调皮 Bug 都跑不过我们的追捕速度！",
            ],
            messagesEn: [
                "Happy Halloween! Witch hat on, Bunny zooming like a mini bat, scooping up all the jack-o'-lantern candy!",
                "Trick or treat, no spooky bug can outrun our reflexes tonight!",
            ],
        },
        christmas: {
            actionLabelZh: "和小白兔跃起摇圣诞树礼盒",
            actionLabelEn: "Hop to shake gifts from Christmas tree",
            messagesZh: [
                "圣诞快乐！小白兔借我肩膀一蹬，啪地把发光金星按上圣诞树顶，树下礼盒哗啦全掉出来啦！",
                "薄荷拐杖糖加满节日元气，祝你圣诞快乐、冬夜暖洋洋！",
            ],
            messagesEn: [
                "Merry Christmas! Bunny boosted off my shoulder to crown the tree with its star, gifts tumbling down!",
                "Peppermint candy canes and cozy cheer, wishing you a super bright Christmas!",
            ],
        },
    },
};
