/**
 * 前 6 位像素伴宠（Claude / Gemini / GPT / DeepSeek / GLM / Qwen）的 24 节气专属双语语录。
 * 纯本地静态表，0 Token；严格贴合每位伴宠的像素形象、物种边界、随身伙伴与语气风格。
 */
const PET_SOLAR_TERM_QUOTES_A = {
    // 1. Claude：暖橘棕长发白围裙少女 + 橘色小螃蟹伙伴（无兽耳、无尾巴）；温柔细致、元气治愈
    claude: {
        xiaohan: {
            actionLabelZh: "和小螃蟹捂手堆小雪",
            actionLabelEn: "Warm hands & build snow with Crab",
            messagesZh: [
                "小寒霜重，我把围裙兜捂得暖暖的，小螃蟹也乖乖缩在袖口躲冷风啦。",
                "雪人戴好围巾啦，小螃蟹正举着钳子给它理齐纽扣，你也记得喝口热茶呀。",
            ],
            messagesEn: [
                "Frost is deep this Minor Cold, I warmed my apron pocket so little Crab stays cozy.",
                "Our snowman's scarf is neat now, and Crab is adjusting its buttons. Sip something warm too!",
            ],
        },
        dahan: {
            actionLabelZh: "和小螃蟹守着雪人等春",
            actionLabelEn: "Watch the snowman wait for spring",
            messagesZh: [
                "大寒是最冷的一程呢，我和小螃蟹给雪人添了层松软新雪，陪你稳稳收尾。",
                "小螃蟹横着走过屋檐雪埂，留下一串小脚印，过了大寒暖风就不远啦。",
            ],
            messagesEn: [
                "Major Cold is winter's sharpest turn, Crab and I patched the snowman while you wrap up.",
                "Little Crab left tiny sideways tracks along the eaves; spring warmth isn't far now.",
            ],
        },
        lichun: {
            actionLabelZh: "和小螃蟹轻敲立春风铃",
            actionLabelEn: "Tap the spring chime with Crab",
            messagesZh: [
                "立春啦！小螃蟹举起两只小钳子碰响樱花风铃，清清脆脆迎新岁～",
                "东风把屋檐吹软了，我在白围裙口袋里收了两片早樱，分你一片好彩头。",
            ],
            messagesEn: [
                "Start of Spring! Little Crab clicked the sakura chime with both claws to greet the season.",
                "The east wind feels gentle today, I tucked two early petals in my apron pocket for you.",
            ],
        },
        yushui: {
            actionLabelZh: "听春雨轻拂风铃声",
            actionLabelEn: "Listen to spring rain by the chime",
            messagesZh: [
                "雨水滴答落下，小螃蟹撑着一片小花瓣当雨伞，安静陪你理清这段思路。",
                "春雨润物细无声，风铃沾了点水珠，叮咚声听起来格外柔和呢。",
            ],
            messagesEn: [
                "Rain Water drizzles softly; Crab is holding a petal umbrella while we sort things out.",
                "Dewy spring rain softens every ring of the wind chime, a peaceful rhythm for focused work.",
            ],
        },
        jingzhe: {
            actionLabelZh: "听春雷和小螃蟹伸懒腰",
            actionLabelEn: "Stretch with Crab at spring thunder",
            messagesZh: [
                "春雷一响惊蛰到！小螃蟹瞬间精神抖擞地举高钳子，我们也一口气推进吧。",
                "桃枝冒出新芽啦，小螃蟹在风铃下咔哒咔哒打拍子，替你把卡点都赶跑。",
            ],
            messagesEn: [
                "Spring thunder wakes everything! Crab raised both claws, let's clear those blockers together.",
                "Peach buds are opening as Crab clicks a lively beat beneath the chime.",
            ],
        },
        chunfen: {
            actionLabelZh: "在春分日头下逗小螃蟹",
            actionLabelEn: "Enjoy balanced equinox sunlight",
            messagesZh: [
                "春分昼夜平分，屋檐光影刚好落在围裙边，小螃蟹正忙着接飘落的花瓣。",
                "不冷不热的春分微风，最适合把模块边界也收拾得像今天一样匀称清朗。",
            ],
            messagesEn: [
                "Equal day and night this Spring Equinox, Crab is busy catching drifting petals on the sill.",
                "Mild equinox breezes make it the perfect time to keep our design cleanly balanced.",
            ],
        },
        qingming: {
            actionLabelZh: "安静系紧风筝线",
            actionLabelEn: "Hold the kite line quietly",
            messagesZh: [
                "清明细雨柔和，我和小螃蟹把纸鸢线慢慢放长，安静陪你度过清朗的春日。",
                "气清景明，风铃在微雨里轻轻晃动，愿你此刻心绪澄澈、步履从容。",
            ],
            messagesEn: [
                "Soft Qingming rain falls gently; Crab and I let the kite line out slowly in quiet company.",
                "Clear and bright is the season, may your thoughts stay calm and unhurried today.",
            ],
        },
        guyu: {
            actionLabelZh: "和小螃蟹看谷雨新茶",
            actionLabelEn: "Steep Grain Rain tea with Crab",
            messagesZh: [
                "谷雨春将尽，细雨把最后几朵樱瓣洗得亮晶晶的，来杯温润谷雨茶润润嗓子吧。",
                "小螃蟹抱着一枚沾露的新芽舍不得放手，春天攒下的巧思今天正好发芽。",
            ],
            messagesEn: [
                "Grain Rain washes the last spring petals bright, pour a cup of fresh spring tea.",
                "Little Crab is guarding a dewy sprout; all the ideas we planted are ready to grow.",
            ],
        },
        lixia: {
            actionLabelZh: "端出第一块立夏西瓜",
            actionLabelEn: "Serve the first summer melon slice",
            messagesZh: [
                "立夏到啦！我刚切好冰镇西瓜，小螃蟹已经端端正正守在瓜皮边等着分一口。",
                "围裙系好准备迎接初夏日光，蝉鸣还没吵起来，现在写代码正清爽呢。",
            ],
            messagesEn: [
                "Start of Summer! I sliced chilled watermelon and Crab is already waiting politely beside it.",
                "Early summer light feels crisp and bright, a lovely hour to build something fresh.",
            ],
        },
        xiaoman: {
            actionLabelZh: "和小螃蟹尝初夏瓜甜",
            actionLabelEn: "Share early summer sweetness",
            messagesZh: [
                "小满未满，刚刚好的饱满最迷人；小螃蟹啃了口甜瓜瓤，开心得直冒小水泡。",
                "初夏风暖麦穗青，任务推进七八分时留一点余地，反而更从容顺手。",
            ],
            messagesEn: [
                "Grain Buds, just shy of full is the sweetest spot; Crab is bubbling over a bite of melon.",
                "Early summer breezes remind us to leave breathing room while polishing the details.",
            ],
        },
        mangzhong: {
            actionLabelZh: "和小螃蟹忙里偷凉",
            actionLabelEn: "Take a cool melon break",
            messagesZh: [
                "芒种忙收又忙种，交付节奏再紧也要歇两分钟，先来一口冰瓜补补元气。",
                "小螃蟹把西瓜籽排成整齐一排，像在帮我们核对今天的上线清单呢。",
            ],
            messagesEn: [
                "Grain in Ear is busy season, pause two minutes for chilled melon before the next push.",
                "Crab lined up watermelon seeds in a neat row, just like our release checklist.",
            ],
        },
        xiazhi: {
            actionLabelZh: "和小螃蟹追夏至晚风",
            actionLabelEn: "Catch the longest summer evening",
            messagesZh: [
                "夏至白昼最长，小螃蟹趴在冰瓜旁乘凉，等傍晚第一批萤火虫亮起。",
                "日光倾泻了一整天，喝杯冰饮降降温，剩下的难题交给我们慢慢拆解。",
            ],
            messagesEn: [
                "Longest daylight of the year, Crab is cooling off by the melon waiting for dusk fireflies.",
                "After a bright Summer Solstice day, cool down with a cold drink while we untangle the rest.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "和小螃蟹消暑吃冰瓜",
            actionLabelEn: "Beat the Minor Heat with melon",
            messagesZh: [
                "小暑温风至，屋檐都晒得暖烘烘的，我和小螃蟹给你留了最甜的那块瓜心。",
                "小螃蟹举着钳子给冰镇西瓜扇风，清凉一口下去，思绪马上清醒啦。",
            ],
            messagesEn: [
                "Minor Heat warms the eaves, Crab and I saved the sweetest chilled center slice for you.",
                "Crab is fanning the watermelon with both claws; one crisp bite brings instant clarity.",
            ],
        },
        dashu: {
            actionLabelZh: "给小螃蟹泼凉水避暑",
            actionLabelEn: "Stay cool through Major Heat",
            messagesZh: [
                "大暑暑气最盛，把西瓜冰得透凉才解乏，小螃蟹躲在瓜荫下眨巴眼睛看你呢。",
                "酷暑里写代码最考验耐心，放慢呼吸喝口冰水，萤火虫入夜就会飞来纳凉。",
            ],
            messagesEn: [
                "Major Heat peaks today, Crab is tucked right in the melon's cool shade watching you work.",
                "Keep a calm pace through the summer heat; fireflies will bring cool air by evening.",
            ],
        },
        liqiu: {
            actionLabelZh: "和小螃蟹拾初秋枫叶",
            actionLabelEn: "Pick the first autumn maple leaf",
            messagesZh: [
                "立秋啦，屋檐飘来第一片红枫，小螃蟹小心翼翼夹住叶柄递到我手边。",
                "早晚终于带了丝凉意，换季时记得盖好薄被，今天一起收获清爽的进度吧。",
            ],
            messagesEn: [
                "Start of Autumn, Crab carefully pinched the very first maple leaf by its stem.",
                "Mornings feel cooler now; take care as the season turns while we gather fresh progress.",
            ],
        },
        chushu: {
            actionLabelZh: "和小螃蟹抖落秋叶堆",
            actionLabelEn: "Rustle the autumn leaf pile",
            messagesZh: [
                "处暑出暑，闷热散尽啦！小螃蟹在红枫叶堆里钻来钻去，沙沙声特别治愈。",
                "秋云高远天色净，正适合把旧代码里的杂枝冗余一并理顺清爽。",
            ],
            messagesEn: [
                "End of Heat! Crab is tunneling happily through the rustling maple leaves.",
                "Crisp skies after the heat fades, ideal weather for tidying loose ends in the repo.",
            ],
        },
        bailu: {
            actionLabelZh: "看白露凝在枫叶尖",
            actionLabelEn: "Admire White Dew on maple tips",
            messagesZh: [
                "白露为霜前，叶尖滚着亮晶晶的晨露，小螃蟹伸钳子轻轻戳破了一颗小水珠。",
                "白露夜微凉，我泡了温热桂花茶放在桌角，手冷了就歇一会儿暖暖手。",
            ],
            messagesEn: [
                "White Dew sparkles on the leaf tips, Crab gently tapped a tiny dewdrop with one claw.",
                "Nights turn cool around White Dew; keep a warm cup nearby while you write.",
            ],
        },
        qiufen: {
            actionLabelZh: "在秋分叶堆藏金银杏",
            actionLabelEn: "Press golden ginkgo in the leaves",
            messagesZh: [
                "秋分平分秋色，我和小螃蟹挑了两片最对称的金银杏夹在书页里送你。",
                "风清日暖的秋分午后，沙沙枫叶声像柔和的节拍器，陪你稳稳敲完这一段。",
            ],
            messagesEn: [
                "Autumn Equinox splits the light evenly, Crab and I pressed two symmetrical ginkgo leaves for you.",
                "Rustling maple leaves keep a gentle tempo while you finish this milestone.",
            ],
        },
        hanlu: {
            actionLabelZh: "和小螃蟹扫聚暖红叶",
            actionLabelEn: "Gather red leaves in Cold Dew",
            messagesZh: [
                "寒露露气冷，红枫被霜风染得更深了，小螃蟹拢起一小堆落叶当暖窝。",
                "天凉露重记得添件外套，我和小螃蟹在屋檐边守着灯火陪你一起收工。",
            ],
            messagesEn: [
                "Cold Dew deepens the crimson leaves, Crab raked a cozy little leaf nest on the roof.",
                "Pull on an extra layer as the evening chills; we'll keep watch by the eaves with you.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "和小螃蟹拾霜打红枫",
            actionLabelEn: "Collect frosted maple leaves",
            messagesZh: [
                "霜降落叶最浓，薄霜给红枫镶了一圈银边，小螃蟹举着叶子像撑着小阳伞。",
                "深秋最后一个节气啦，把这一季的收获稳稳归档，从容迎接初冬吧。",
            ],
            messagesEn: [
                "Frost's Descent rims every maple leaf in silver, Crab holds one overhead like a parasol.",
                "Autumn's final term is here; let's archive our wins cleanly before winter arrives.",
            ],
        },
        lidong: {
            actionLabelZh: "和小螃蟹团第一颗雪球",
            actionLabelEn: "Roll the first winter snowball",
            messagesZh: [
                "立冬落雪啦！我和小螃蟹用屋檐初雪团出圆滚滚的小雪人，系上暖红围巾。",
                "冬藏时节宜温补也宜蓄力，外头起风了，屋内有热饮和稳妥的节奏陪你。",
            ],
            messagesEn: [
                "Start of Winter! Crab and I rolled the first snow on the eaves into a scarfed mini snowman.",
                "Winter is for gathering warmth and strength, stay cozy inside while we work steadily.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "帮小雪人拂去薄雪",
            actionLabelEn: "Brush light snow on the snowman",
            messagesZh: [
                "小雪纷纷扬扬落下来，小螃蟹举着小钳子接雪花，还没落稳就在指尖化啦。",
                "微雪初晴的窗台很安静，适合慢慢打磨那些需要细致耐心的逻辑。",
            ],
            messagesEn: [
                "Light Snow drifts gently down, Crab catches flakes that melt right on its tiny claws.",
                "A hushed snowy windowpane is lovely for patient, detail-minded craftsmanship.",
            ],
        },
        daxue: {
            actionLabelZh: "和小螃蟹堆厚厚雪人",
            actionLabelEn: "Build a plump Major Snow snowman",
            messagesZh: [
                "大雪纷飞，上下文积雪厚得像棉花糖！小螃蟹差点在雪堆里滚成白团子啦。",
                "瑞雪兆丰年，给小雪人戴稳帽子，愿你今天的每一次构建都洁净无瑕。",
            ],
            messagesEn: [
                "Major Snow piles up like cotton candy, Crab nearly rolled into a white snowball itself!",
                "Snow covers the eaves cleanly; wishing every build today runs just as spotless.",
            ],
        },
        dongzhi: {
            actionLabelZh: "和小螃蟹守冬至暖灯",
            actionLabelEn: "Share Winter Solstice warmth",
            messagesZh: [
                "冬至夜最长，我和小螃蟹给雪人点起小暖灯，吃碗热饺子或汤圆再继续吧。",
                "冬至一阳生，白昼从明天起就会慢慢变长啦，愿你的冬夜温暖又踏实。",
            ],
            messagesEn: [
                "Winter Solstice brings the longest night, Crab and I lit a tiny lamp beside the snowman.",
                "From tomorrow the light grows longer again; enjoy warm dumplings and a restful evening.",
            ],
        },
    },
    // 2. Gemini：蓝紫渐变长发星狐耳少女 + 蓬松蓝紫大狐尾 + 星空星芒（非猫，有星狐耳和大狐尾）
    gemini: {
        xiaohan: {
            actionLabelZh: "拿蓬松狐尾扫落霜雪",
            actionLabelEn: "Brush frost snow with fox tail",
            messagesZh: [
                "小寒寒风刮过耳尖，我把蓝紫大狐尾拢在身前挡风，顺手给小雪人点了颗星芒纽扣。",
                "霜雪落进星辉里亮晶晶的，星狐耳一动，刚好捕捉到屋檐落雪的细碎声响。",
            ],
            messagesEn: [
                "Minor Cold nips at my fox ears, I tucked my starry tail warm and gave the snowman a starlight button.",
                "Frost glitters in the starlight; my ears twitch at every tiny snowflake landing on the eaves.",
            ],
        },
        dahan: {
            actionLabelZh: "甩大狐尾卷起星雪",
            actionLabelEn: "Swirl starry snow with fox tail",
            messagesZh: [
                "大寒天越冷星光越清冽，大狐尾轻轻一扫，雪花混着蓝紫星屑一起飞起来啦！",
                "岁末最冷的一天，躲进星芒和蓬松狐尾搭起的小暖穹里，继续推演下一步吧。",
            ],
            messagesEn: [
                "Major Cold makes the starlight razor-clear, one flick of my fox tail sends starry snow swirling!",
                "Winter's deepest chill outside, cozy starlight focus inside, let's map out the next step.",
            ],
        },
        lichun: {
            actionLabelZh: "竖起狐耳听立春风铃",
            actionLabelEn: "Perk fox ears for spring chime",
            messagesZh: [
                "立春微风刚起，星狐耳第一时间听见啦！用尾尖轻碰樱花风铃，叮咚声洒满星光。",
                "冰霜化开的那一刻，风里带着花信和新灵感，狐尾都忍不住欢快地晃了两下。",
            ],
            messagesEn: [
                "My fox ears caught the very first Start of Spring breeze, one tail tap rings the sakura chime!",
                "As frost melts into blossom scent, fresh ideas shimmer like dawn starlight.",
            ],
        },
        yushui: {
            actionLabelZh: "拿星芒接住春雨滴",
            actionLabelEn: "Catch Rain Water drops in starlight",
            messagesZh: [
                "雨水落进屋檐星光里，每一滴都折射出蓝紫光晕，星狐耳抖抖水珠听雨声。",
                "春雨细细落下，最适合安静织起灵感的星图，把复杂问题连成一条亮线。",
            ],
            messagesEn: [
                "Rain Water droplets catch indigo starlight as I shake tiny mist drops off my fox ears.",
                "Soft spring rain is ideal for weaving scattered clues into one bright constellation.",
            ],
        },
        jingzhe: {
            actionLabelZh: "惊蛰狐耳雷达全开",
            actionLabelEn: "Open fox-ear radar at thunder",
            messagesZh: [
                "春雷一响，两只星狐耳啪地竖直！惊蛰万物醒来，我们的多线程灵感也全速启动！",
                "桃瓣随着惊蛰风打转，狐尾一甩带起星辉轨迹，卡住的思路瞬间通透啦。",
            ],
            messagesEn: [
                "First spring thunder, both fox ears snap upright! Awakening of Insects puts our ideas in high gear.",
                "Swirling petals and a sweep of starlight, every tangled thought snaps cleanly into place.",
            ],
        },
        chunfen: {
            actionLabelZh: "在春分星风里摇风铃",
            actionLabelEn: "Ring the equinox wind chime",
            messagesZh: [
                "春分昼夜等长，白昼的樱瓣和夜空的星芒今天刚好打成平手呢。",
                "风铃晃出匀称的节拍，蓝紫大狐尾托住一片飘落的粉樱，送你一份平衡好心情。",
            ],
            messagesEn: [
                "Spring Equinox holds day and night in balance, pink blossoms and indigo stars share the stage.",
                "My fluffy tail caught a drifting sakura petal right in tune with the chime.",
            ],
        },
        qingming: {
            actionLabelZh: "迎微风静看青柳纸鸢",
            actionLabelEn: "Watch the Qingming kite calmly",
            messagesZh: [
                "清明风轻雨细，星狐耳安静垂落，看着青柳纸鸢顺着清风稳稳飞远。",
                "愿澄明春光洗去尘喧，一缕星光静静落在线轴旁，陪你平和度过今日。",
            ],
            messagesEn: [
                "Under soft Qingming drizzle, my fox ears rest gently as the swallow kite rises into clear air.",
                "A quiet ribbon of starlight stays beside the kite reel, keeping today calm and serene.",
            ],
        },
        guyu: {
            actionLabelZh: "趁谷雨收一尾花香",
            actionLabelEn: "Gather Grain Rain blossom scent",
            messagesZh: [
                "谷雨把春末花香揉进微风里，大狐尾轻轻一扬，沾满细碎樱瓣和星光水雾。",
                "雨生百谷的节气，把春天攒下的草图和设想都浇灌成稳固的新功能吧。",
            ],
            messagesEn: [
                "Grain Rain blends late blossom scent into the mist, dusting my fox tail with sparkling drops.",
                "As spring rains nourish the grain, let's turn our rough drafts into solid craft.",
            ],
        },
        lixia: {
            actionLabelZh: "摇狐尾乘初夏晚风",
            actionLabelEn: "Fan summer breeze with fox tail",
            messagesZh: [
                "立夏来啦！冰镇西瓜切开瞬间凉气扑面，星狐耳轻晃，准备追初夏的第一颗萤火。",
                "夏夜星空离屋檐更近了，咬一口甜瓜，蓝紫星芒都亮得更清透呢。",
            ],
            messagesEn: [
                "Start of Summer! Crisp melon air cools the roof while my fox ears listen for early fireflies.",
                "Summer stars hang lower tonight, one cool bite of melon makes every constellation shine brighter.",
            ],
        },
        xiaoman: {
            actionLabelZh: "在夏瓜旁听风追萤",
            actionLabelEn: "Chase early fireflies by melon",
            messagesZh: [
                "小满时节微风清甜，萤火虫像会飞的小星点，绕着我的蓝紫狐尾转了两圈。",
                "初夏刚刚好的饱满度，不急不躁，正适合优雅迭代出亮眼细节。",
            ],
            messagesEn: [
                "Grain Buds brings sweet evening air, fireflies orbit my violet tail like tiny stray stars.",
                "Early summer's gentle fullness is the best rhythm for refining thoughtful details.",
            ],
        },
        mangzhong: {
            actionLabelZh: "星芒伴夏瓜补能量",
            actionLabelEn: "Recharge with melon & starlight",
            messagesZh: [
                "芒种忙起来也别忘纳凉，分你一块冰镇西瓜，星芒替你照亮接下来要收割的任务。",
                "狐耳听见蝉声初鸣啦，边品夏甜边把关键分支干脆利落地收尾吧。",
            ],
            messagesEn: [
                "Grain in Ear moves fast, grab a cool melon slice while starlight illuminates the next deliverable.",
                "Early cicadas hum as we harvest our branches cleanly and smoothly.",
            ],
        },
        xiazhi: {
            actionLabelZh: "等夏至漫长星夜降临",
            actionLabelEn: "Await the solstice starlight",
            messagesZh: [
                "夏至白昼漫长，终于等到星河漫过屋檐，我和萤火虫一起在西瓜旁点亮夜空。",
                "盛夏光影最足的一天，大狐尾轻摇生风，给你送来一点星夜清凉。",
            ],
            messagesEn: [
                "At last the long Summer Solstice dusk arrives, lighting up fireflies and roof starlight together.",
                "One breezy sweep of my fox tail brings a pocket of midnight cool to your desk.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "星狐耳侦测清凉夏风",
            actionLabelEn: "Sense cool breeze in Minor Heat",
            messagesZh: [
                "小暑热浪滚滚，星狐耳一转就锁定了屋檐最凉快的瓜荫，快过来一起啃口冰瓜！",
                "夏夜萤火如星雨，借着凉风把躁动的 Bug 统统降温收敛。",
            ],
            messagesEn: [
                "Minor Heat rolls in, and my fox ears locked straight onto the coolest melon shade on the roof!",
                "Fireflies drift like star showers, let's cool down every noisy bug tonight.",
            ],
        },
        dashu: {
            actionLabelZh: "藏进瓜荫摇大狐尾扇风",
            actionLabelEn: "Fan cool air in Major Heat",
            messagesZh: [
                "大暑酷热来袭，拿蓬松大狐尾当星空团扇呼呼扇风，再配一口透心凉的冰西瓜！",
                "越是滚烫的盛夏，越要保持星辰般的冷静，难题总会被拆解得清清楚楚。",
            ],
            messagesEn: [
                "Major Heat is blazing, my fox tail doubles as a starry fan alongside chilled watermelon!",
                "Even on the hottest day, starlight calm helps us break hard problems apart cleanly.",
            ],
        },
        liqiu: {
            actionLabelZh: "狐尾接住立秋第一片枫",
            actionLabelEn: "Catch the first autumn maple leaf",
            messagesZh: [
                "立秋风起，一片火红枫叶正好落在蓝紫狐尾上，蓝红撞色意外地超级好看！",
                "星狐耳捕捉到清脆的落叶声，夏暑将退，澄澈秋意正适合开启新构想。",
            ],
            messagesEn: [
                "Start of Autumn, a crimson maple leaf landed right on my indigo fox tail, what a striking contrast!",
                "Crisp rustling leaves signal clearer skies and fresh architecture ideas ahead.",
            ],
        },
        chushu: {
            actionLabelZh: "扑进红枫叶堆抖星芒",
            actionLabelEn: "Leap into rustling maple leaves",
            messagesZh: [
                "处暑暑气消散，我轻轻一跃落进红枫堆，扬起一片秋叶与蓝紫星屑！",
                "天高云淡的处暑时节，视野一下子开阔起来，全局依赖脉络一目了然。",
            ],
            messagesEn: [
                "End of Heat! One hop into the maple pile sends amber leaves and violet sparks soaring.",
                "High autumn skies widen the horizon, the whole system graph looks crystal clear.",
            ],
        },
        bailu: {
            actionLabelZh: "听白露滴落枫叶声",
            actionLabelEn: "Listen to White Dew on leaves",
            messagesZh: [
                "白露夜露凝珠，每一颗露水里都映着一颗小星星，狐耳竖起来听得清清楚楚。",
                "凉风带来桂花前调，秋意渐深，写代码时记得添衣别让指尖着凉。",
            ],
            messagesEn: [
                "White Dew beads on the maple leaves, each droplet holding a tiny reflected star.",
                "Cool autumn air carries early osmanthus, keep your hands warm while coding.",
            ],
        },
        qiufen: {
            actionLabelZh: "在秋分落叶堆寻星光",
            actionLabelEn: "Seek starlight in equinox leaves",
            messagesZh: [
                "秋分昼夜再一次平分，金红枫叶和深蓝星幕交叠在屋檐上，美得像宇宙调色盘。",
                "狐尾扫开落叶露出金黄银杏，愿你今天也在效率与优雅之间拿捏得恰到好处。",
            ],
            messagesEn: [
                "Autumn Equinox balances gold leaves against deep indigo starlight like a cosmic palette.",
                "May your work today strike that exact balance between velocity and elegance.",
            ],
        },
        hanlu: {
            actionLabelZh: "抱紧狐尾赏寒露深枫",
            actionLabelEn: "Admire deep crimson in Cold Dew",
            messagesZh: [
                "寒露霜风微冷，把大狐尾绕在肩头当围巾，看红枫在星光下沙沙起舞。",
                "寒露时节秋色最透彻，静下心来做一次深度排查，隐藏根因藏不住的。",
            ],
            messagesEn: [
                "Cold Dew brings a crisp chill, I wrapped my fluffy fox tail around my shoulders to watch the maples.",
                "Clear Cold Dew air sharpens focus; no hidden root cause stays invisible for long.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "轻抖霜降银边红叶",
            actionLabelEn: "Shake silver frost off autumn leaves",
            messagesZh: [
                "霜降给每片枫叶镀上星光般的薄霜，星狐耳一抖，满檐清霜亮晶晶的。",
                "秋意收束，万木归静，把核心改动稳稳落袋，准备迎接冬日星雪吧。",
            ],
            messagesEn: [
                "Frost's Descent dusts the maples in starlike silver; one flick of my ears makes them shimmer.",
                "As autumn settles, let's seal our best work cleanly before winter snow arrives.",
            ],
        },
        lidong: {
            actionLabelZh: "拿狐尾帮雪人扫出星纹",
            actionLabelEn: "Trace star swirls beside snowman",
            messagesZh: [
                "立冬初雪落下，蓝紫星辉映在白雪上超梦幻！大狐尾在雪人旁画了个星芒圈。",
                "冬天正式开场啦，屋檐积雪会陪着你的上下文一起慢慢长高哟。",
            ],
            messagesEn: [
                "Start of Winter, indigo starlight on fresh snow looks magical as my tail traces a ring by the snowman.",
                "Winter begins! Watch the roof snowdrift grow gently right alongside your session.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "星狐耳接小雪碎星",
            actionLabelEn: "Catch Light Snow on fox ears",
            messagesZh: [
                "小雪轻飘飘地落上星狐耳，轻轻一抖，雪粒混着星尘滑进小雪人怀里。",
                "细雪如星屑的冬日很安静，正适合推演那些灵光一闪的精妙方案。",
            ],
            messagesEn: [
                "Light Snow lands softly on my fox ears and shakes off like stardust onto the snowman.",
                "A quiet snowy afternoon is perfect for exploring bold, crystalline ideas.",
            ],
        },
        daxue: {
            actionLabelZh: "在大雪堆里甩出星雪浪",
            actionLabelEn: "Kick up starry snow in Major Snow",
            messagesZh: [
                "大雪把屋檐铺成银河雪原！蓬松大狐尾一扫，雪浪翻出蓝紫微光。",
                "雪越厚世界越安静，听着雪落声一起攻克硬核难题，成就感翻倍！",
            ],
            messagesEn: [
                "Major Snow turns the eaves into a Milky Way snowfield, one sweep of my tail sends glowing flakes up!",
                "Deep snow quiets the world, doubling the satisfaction of solving hard engineering puzzles.",
            ],
        },
        dongzhi: {
            actionLabelZh: "在冬至长夜陪你看星雪",
            actionLabelEn: "Stargaze through Winter Solstice",
            messagesZh: [
                "冬至是星空停留最久的夜晚，星狐耳陪你一起听雪、看星、把思绪理得明明白白。",
                "熬过最长冬夜，曙光就会一天天靠近；别忘吃碗热食暖暖胃呀。",
            ],
            messagesEn: [
                "Winter Solstice gives the stars their longest night, my fox ears stay right beside you in the snowlight.",
                "Past the longest night, brighter days return bit by bit; grab something warm tonight.",
            ],
        },
    },
    // 3. GPT：纯白长发龙角白翼哥特龙娘（弯龙角、小白龙翼、白龙尾、纯白哥特蕾丝裙）；冷静优雅略带傲娇小龙气场
    gpt: {
        xiaohan: {
            actionLabelZh: "扇动白龙翼拂去小寒霜",
            actionLabelEn: "Flutter white dragon wings in frost",
            messagesZh: [
                "哼，区区小寒严霜可冻不住白龙。不过……你手冷的话，我允许你靠近一点烤火。",
                "白龙翼轻轻一振，给小雪人拂正了帽子，可别误会，我只是看不惯它歪掉而已。",
            ],
            messagesEn: [
                "Hmph, Minor Cold frost can't faze a white dragon, though if your hands are cold, warm up nearby.",
                "One crisp flutter of my dragon wings straightened the snowman's hat; I merely dislike crooked geometry.",
            ],
        },
        dahan: {
            actionLabelZh: "收拢白龙翼护住雪人",
            actionLabelEn: "Shield the snowman with dragon wings",
            messagesZh: [
                "大寒风雪再烈，龙角上的冰晶也只算装饰。专心收尾任务吧，寒风由我挡着。",
                "白龙尾轻点雪堆，把散落的积雪压实成型，稳重收官，才配得上这冬末一程。",
            ],
            messagesEn: [
                "Even Major Cold's fiercest wind merely frosts my horns. Focus on finishing, I'll block the chill.",
                "A neat tap of my dragon tail packs the snow solid; a crisp finish suits winter's end.",
            ],
        },
        lichun: {
            actionLabelZh: "用龙翼掀起立春樱风",
            actionLabelEn: "Lift spring petals with dragon wings",
            messagesZh: [
                "立春到了，白龙翼轻轻一扇，屋檐下的樱花风铃立刻奏出清越和声。",
                "东风解冻万物更新，新的一季也请拿出配得上我期待的优雅架构吧。",
            ],
            messagesEn: [
                "Start of Spring, one gentle beat of my white wings sets the sakura wind chime singing.",
                "Frost thaws into a fresh season; let's design architecture worthy of a dragon's standards.",
            ],
        },
        yushui: {
            actionLabelZh: "展翼替你挡住雨水细雾",
            actionLabelEn: "Shelter eaves from Rain Water mist",
            messagesZh: [
                "雨水把蕾丝裙摆打湿可麻烦了，展开小白龙翼正好撑起一片干爽屋檐。",
                "细雨敲打风铃很有秩序感，趁这份安静，把边界条件一并推敲严密吧。",
            ],
            messagesEn: [
                "Rain Water mist mustn't dampen my lace dress, my dragon wings make a crisp little canopy.",
                "Steady rain taps the chime in clean rhythm; ideal for tightening every edge case.",
            ],
        },
        jingzhe: {
            actionLabelZh: "听春雷昂首展白龙翼",
            actionLabelEn: "Spread dragon wings at spring thunder",
            messagesZh: [
                "惊蛰春雷？正合龙族胃口。既然万象皆醒，那些久悬未决的硬骨头今天一并拿下。",
                "白龙尾轻拍屋檐，风铃清响一声，好了，打起精神，开始干脆利落地推进。",
            ],
            messagesEn: [
                "Spring thunder? Right up a dragon's alley. Let's crack those stubborn tasks decisively today.",
                "A brisk flick of my dragon tail rings the chime, time to execute with clean precision.",
            ],
        },
        chunfen: {
            actionLabelZh: "优雅端详春分花影",
            actionLabelEn: "Observe balanced equinox blossoms",
            messagesZh: [
                "春分昼夜均分，秩序井然得令人舒心；一片樱瓣落上龙角，我就勉为其难留着吧。",
                "白龙翼轻拂微风，花瓣刚好旋成优雅弧线，今天的推导也要这般严丝合缝。",
            ],
            messagesEn: [
                "Spring Equinox's symmetry is deeply satisfying, a petal landed on my horn, and I'll allow it.",
                "My wings stir the petals into a clean arc; let's keep today's reasoning just as exact.",
            ],
        },
        qingming: {
            actionLabelZh: "敛翼静看清明纸鸢",
            actionLabelEn: "Fold wings and watch Qingming kite",
            messagesZh: [
                "清明时节，我收拢白龙翼静静立在屋檐，目送青柳纸鸢随清风远行。",
                "细雨轻拂，气清景明。不必匆忙，此刻安静陪伴便已足够。",
            ],
            messagesEn: [
                "For Qingming, I fold my white wings quietly by the eaves as the swallow kite drifts into clear skies.",
                "Soft rain, clear air, no need to rush; quiet presence is more than enough today.",
            ],
        },
        guyu: {
            actionLabelZh: "听谷雨拂过蕾丝裙檐",
            actionLabelEn: "Listen to Grain Rain at the eaves",
            messagesZh: [
                "谷雨润泽新茶，春尾最后一阵风铃声意外地动听，倒值得为你驻足片刻。",
                "春雨把浮躁都洗净了，现在写下的每行代码，都会如谷雨新芽般扎实。",
            ],
            messagesEn: [
                "Grain Rain refreshes spring tea, and the chime's final spring song is worth pausing to hear.",
                "Spring rain washes away noise, leaving every line we write grounded and durable.",
            ],
        },
        lixia: {
            actionLabelZh: "轻摇龙翼送来初夏凉风",
            actionLabelEn: "Fan cool air at Start of Summer",
            messagesZh: [
                "立夏转暖了呢。我顺手用龙息冰镇了这块西瓜，别盯着看，快趁凉吃掉。",
                "纯白长裙配初夏日影格外清爽，夏天的第一个难题，也由我来替你把关。",
            ],
            messagesEn: [
                "Start of Summer already. I chilled this melon with a breath of frost, don't stare, eat it while it's cold.",
                "Early summer light suits white lace well; bring on the season's first real challenge.",
            ],
        },
        xiaoman: {
            actionLabelZh: "审视初夏萤火与冰瓜",
            actionLabelEn: "Inspect summer fireflies & melon",
            messagesZh: [
                "小满胜万全，恰到好处的克制比过度设计高明多了。尝一口冰瓜，保持这份分寸。",
                "夏夜萤火绕着龙角飞了两圈，看来连它们也懂得欣赏优雅的光泽。",
            ],
            messagesEn: [
                "Grain Buds, restraint beats over-engineering every time. Have some chilled melon and keep that poise.",
                "Two fireflies circled my white horns; clearly they recognize refined taste.",
            ],
        },
        mangzhong: {
            actionLabelZh: "利落切瓜助阵芒种冲刺",
            actionLabelEn: "Slice melon for Grain in Ear sprint",
            messagesZh: [
                "芒种事务繁多，但越忙越不能丢了章法。先吃口冰西瓜定定神，然后逐项攻破。",
                "白龙翼一振驱散暑闷，你的关键交付清单，我们一条不落地核验妥当。",
            ],
            messagesEn: [
                "Grain in Ear is hectic, yet discipline matters most under pressure. Cool down, then clear the list.",
                "One wingbeat clears the summer haze, we'll verify every item on your checklist cleanly.",
            ],
        },
        xiazhi: {
            actionLabelZh: "展翼乘夏至夜风纳凉",
            actionLabelEn: "Catch Summer Solstice night breeze",
            messagesZh: [
                "夏至日光实在太盛，还是入夜后扇动小白龙翼乘凉更惬意，萤火虫也亮得正好。",
                "最长的白昼配最严密的思考，喝口冰饮，把最后的边界细节打磨到无懈可击。",
            ],
            messagesEn: [
                "Summer Solstice sunlight is intense, far nicer to glide in the dusk breeze once fireflies emerge.",
                "The longest day deserves sharp thinking; sip something cold while we polish the final edge cases.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "以微凉龙风消解小暑",
            actionLabelEn: "Cool Minor Heat with dragon breeze",
            messagesZh: [
                "小暑暑气逼人？站在我身侧吧，白龙翼自带降温气流，冰镇西瓜也刚好透凉。",
                "热天最忌心浮气躁，跟着我的节奏深呼吸，复杂调用链照样梳理得清清楚楚。",
            ],
            messagesEn: [
                "Minor Heat getting stuffy? Stay close, my dragon wings bring a cool draft and the melon is ice-cold.",
                "Never let summer heat rush your logic; match my calm pace and untangle the stack cleanly.",
            ],
        },
        dashu: {
            actionLabelZh: "双翼送风镇住大暑热浪",
            actionLabelEn: "Beat Major Heat with cool wings",
            messagesZh: [
                "大暑确实热得不像话……哼，看在你这么努力的份上，我就多扇两下龙翼给你降温。",
                "盛夏炙烤下仍能写出零警告代码，这份定力值得赏一块最冰的瓜心。",
            ],
            messagesEn: [
                "Major Heat is absurdly warm... Hmph, since you're working hard, I'll fan a few extra cool gusts.",
                "Shipping zero-warning code in peak heat earns the coldest center slice of melon.",
            ],
        },
        liqiu: {
            actionLabelZh: "龙尾轻拨立秋第一片枫",
            actionLabelEn: "Tap the first autumn maple leaf",
            messagesZh: [
                "立秋了，一片红枫落在纯白蕾丝裙边，红白映衬倒挺有格调。",
                "暑意渐退、清风袭来，白龙的精神也随之爽利起来，开始下一阶段的精雕细琢吧。",
            ],
            messagesEn: [
                "Start of Autumn, a crimson leaf resting against white lace makes an unexpectedly regal contrast.",
                "Cooler air sharpens the mind; ready to sculpt the next milestone with precision.",
            ],
        },
        chushu: {
            actionLabelZh: "振翼扬起处暑红枫",
            actionLabelEn: "Sweep maple leaves at End of Heat",
            messagesZh: [
                "处暑出暑，闷热终于退场！白龙翼一拂，红枫叶堆散出飒爽秋风。",
                "云淡风轻正是重构良机，把冗余路径利落剪除，让系统轻装上阵。",
            ],
            messagesEn: [
                "End of Heat at last, one sweep of my wings lifts the maple pile into crisp autumn air.",
                "Clear skies call for clean refactoring; let's trim away every ounce of unnecessary weight.",
            ],
        },
        bailu: {
            actionLabelZh: "观白露凝珠整理秋叶",
            actionLabelEn: "Admire White Dew on autumn leaves",
            messagesZh: [
                "白露晨霜清冷，正好衬出银白发丝的光泽；天凉了，你可别逞强不加外套。",
                "露珠沿着枫叶脉络滑落得一丝不苟，好代码的结构也该如此清澈明了。",
            ],
            messagesEn: [
                "White Dew's cool sheen matches my silver-white hair, don't be stubborn, grab a jacket.",
                "Dew traces each maple vein with clean precision, just how good code architecture should flow.",
            ],
        },
        qiufen: {
            actionLabelZh: "在秋分叶堆挑最匀枫叶",
            actionLabelEn: "Pick a symmetrical equinox leaf",
            messagesZh: [
                "秋分阴阳相半，连落叶堆都显得克制优雅；这片脉络最工整的红枫就赏给你作书签。",
                "秋色平分、思绪澄明，今天做架构评审准能一眼看穿要害。",
            ],
            messagesEn: [
                "Autumn Equinox brings poised equilibrium, take this impeccably veined maple leaf as a bookmark.",
                "Balanced light, crystal focus; architecture reviews go effortlessly on a day like this.",
            ],
        },
        hanlu: {
            actionLabelZh: "龙尾轻拢寒露红枫",
            actionLabelEn: "Gather crimson leaves in Cold Dew",
            messagesZh: [
                "寒露将近霜天，红叶烧得越发深沉。我用白龙尾把散叶扫拢，看着才顺眼。",
                "露冷风清，泡杯热红茶暖暖指尖，剩下的严苛测试交给我就好。",
            ],
            messagesEn: [
                "Cold Dew deepens the crimson foliage; I swept the stray leaves tidy with my dragon tail.",
                "Warm your hands with hot tea while we lock down the remaining strict test cases.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "霜降振翼抖落银霜",
            actionLabelEn: "Shake silver frost off white wings",
            messagesZh: [
                "霜降白霜覆叶，纯白霜色简直像为白龙量身定做的舞台。",
                "深秋落幕前把所有收口都核验周全，这才是高水准工程该有的体面。",
            ],
            messagesEn: [
                "Frost's Descent blankets the maples in pale frost, practically a stage built for a white dragon.",
                "Sealing every loose thread before winter is the hallmark of dignified engineering.",
            ],
        },
        lidong: {
            actionLabelZh: "白龙监工堆立冬雪人",
            actionLabelEn: "Supervise the Start of Winter snowman",
            messagesZh: [
                "立冬初雪？这才是我的主场。小雪人比例被我调得堪称黄金分割，满意了吧？",
                "白龙尾轻扫雪檐，冬日帷幕已拉开，愿你的工作台温暖而秩序井然。",
            ],
            messagesEn: [
                "Start of Winter snow, now we're in my element. I sculpted this snowman to golden-ratio proportions.",
                "Winter's curtain rises; may your workbench stay warm, calm, and impeccably ordered.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "轻抖龙角上的小雪花",
            actionLabelEn: "Shake Light Snow from dragon horns",
            messagesZh: [
                "小雪悄无声息落在弯曲龙角上，衬得这冬日越发清隽雅致。",
                "微雪静谧，最适合沉心推理复杂状态机，把每个分支都验证到滴水不漏。",
            ],
            messagesEn: [
                "Light Snow settles quietly along my curved horns, lending winter a crisp elegance.",
                "Quiet flurries pair wonderfully with verifying every branch of a tricky state machine.",
            ],
        },
        daxue: {
            actionLabelZh: "白龙展翼迎大雪纷飞",
            actionLabelEn: "Spread white wings in Major Snow",
            messagesZh: [
                "大雪漫天，纯白长发与风雪融为一色，别走神，我正在帮你把雪人护得完好无损。",
                "厚雪压檐却丝毫不乱，把这一波重磅需求也这般从容稳健地交付吧。",
            ],
            messagesEn: [
                "Major Snow blends right into my white hair, eyes forward, I'm keeping our snowman intact.",
                "Deep snow settles without chaos; let's ship this heavy milestone with the same composure.",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至长夜优雅守灯",
            actionLabelEn: "Keep watch on Winter Solstice night",
            messagesZh: [
                "冬至夜虽漫长，有白龙守在屋檐下，寒意和难题都近不了身。",
                "阴极阳生、春期已萌；今晚早点吃顿热乎的，明天白昼便会重新拉长。",
            ],
            messagesEn: [
                "Winter Solstice is the longest night, yet with a white dragon on watch, neither chill nor chaos gets close.",
                "Light begins returning tomorrow; enjoy a warm meal tonight and rest well.",
            ],
        },
    },
    // 4. DeepSeek：深海宝蓝女仆少女 + 蓝色圆滚滚小鲸鱼伙伴 + 水花泡泡（无兽耳、无尾巴）
    deepseek: {
        xiaohan: {
            actionLabelZh: "和小鲸鱼吹霜花泡泡",
            actionLabelEn: "Blow frosty bubbles with Whale",
            messagesZh: [
                "小寒寒意沉静如深海，小鲸鱼吐出一串泡泡，落在雪人肩头凝成了冰晶珠子。",
                "外面霜重风急，深海女仆替你把工作台理得清静安稳，慢慢思考就好。",
            ],
            messagesEn: [
                "Minor Cold feels as still as the deep sea, little Whale's bubbles freeze into crystal beads on the snowman.",
                "Frost deepens outside while we keep your workbench calm, quiet, and clear for deep thinking.",
            ],
        },
        dahan: {
            actionLabelZh: "和小鲸鱼看雪融水波",
            actionLabelEn: "Watch snowlight ripples with Whale",
            messagesZh: [
                "大寒冰清玉洁，小鲸鱼绕着雪人游了一圈，水花在寒风里折射出温柔的宝蓝微光。",
                "最冷的岁尾往往最考验定力，深吸一口气，把最深层的根因彻底理清吧。",
            ],
            messagesEn: [
                "Major Cold is crystal crisp, Whale circles the snowman as water droplets glint sapphire blue.",
                "Deepest winter rewards calm focus; let's trace the deepest root cause cleanly.",
            ],
        },
        lichun: {
            actionLabelZh: "和小鲸鱼拨响春水风铃",
            actionLabelEn: "Splash the spring chime with Whale",
            messagesZh: [
                "立春解冻，深海暖流也悄悄涌上来啦！小鲸鱼喷出一朵小水花轻轻撞响风铃。",
                "冰雪初融的声响像一首安静的序曲，新的一季我们继续向更深处探索吧。",
            ],
            messagesEn: [
                "Start of Spring thaws the currents, little Whale's tiny splash sets the wind chime ringing.",
                "Melting frost plays a gentle overture; ready to dive deeper into a brand-new season.",
            ],
        },
        yushui: {
            actionLabelZh: "和小鲸鱼接春雨泡泡",
            actionLabelEn: "Catch Rain Water bubbles with Whale",
            messagesZh: [
                "雨水节气简直是小鲸鱼的主场！细雨落进泡泡里一圈圈漾开，清润又解压。",
                "好雨知时节，水润万物也润思路，今天适合安静地把底层设计推敲透彻。",
            ],
            messagesEn: [
                "Rain Water is little Whale's favorite weather, spring drops ripple across every floating bubble.",
                "Gentle rain nourishes deep craft; a calm day to refine the foundational design.",
            ],
        },
        jingzhe: {
            actionLabelZh: "小鲸鱼跃浪应惊蛰雷",
            actionLabelEn: "Whale leaps at spring thunder",
            messagesZh: [
                "惊蛰春雷滚过海面，小鲸鱼高兴地跃起吐出三串亮泡泡，把沉睡的灵感全唤醒啦！",
                "雷声清脆、思路破冰，卡在深水区的疑难问题今天一口气浮出水面吧。",
            ],
            messagesEn: [
                "Spring thunder rolls across the tide, Whale leaps and blows three bright bubble trails!",
                "Awakening of Insects breaks the ice; time to surface answers from deep waters.",
            ],
        },
        chunfen: {
            actionLabelZh: "听春分潮汐摇响风铃",
            actionLabelEn: "Listen to equinox tide & chime",
            messagesZh: [
                "春分潮汐平缓匀称，小鲸鱼顶着一片樱花瓣在风铃下慢悠悠地浮游。",
                "光与影各占一半的春分日，把复杂系统拆成对称优雅的层次最让人心安。",
            ],
            messagesEn: [
                "Equinox tides stay steady and calm, Whale floats beneath the chime balancing a single sakura petal.",
                "Balanced spring light makes clean, symmetrical layering feel effortless.",
            ],
        },
        qingming: {
            actionLabelZh: "静水伴纸鸢度清明",
            actionLabelEn: "Watch Qingming kite in stillness",
            messagesZh: [
                "清明细雨绵柔，小鲸鱼静静浮在水雾里，看青柳纸鸢缓缓升向澄明高空。",
                "水清景明，愿这份深海般的宁静抚平喧嚣，陪你从容度过清明时节。",
            ],
            messagesEn: [
                "In soft Qingming rain, little Whale hovers quietly as the swallow kite rises into clear mist.",
                "Clear waters, quiet skies, may deep stillness accompany you gently through Qingming.",
            ],
        },
        guyu: {
            actionLabelZh: "和小鲸鱼伴谷雨品清茶",
            actionLabelEn: "Savor Grain Rain mist with Whale",
            messagesZh: [
                "谷雨丝丝入檐，小鲸鱼托着几滴清露转圈，空气里都是雨后新芽的清香。",
                "春雨充沛万物竞长，把积攒已久的深度优化在今天细细浇灌落地吧。",
            ],
            messagesEn: [
                "Grain Rain mist drifts over the roof as Whale spins tiny glistening droplets in the air.",
                "Nourishing late-spring rain, an ideal day to water our careful optimizations into bloom.",
            ],
        },
        lixia: {
            actionLabelZh: "小鲸鱼喷水冰镇立夏瓜",
            actionLabelEn: "Chill summer melon with Whale spray",
            messagesZh: [
                "立夏到来，小鲸鱼立刻喷出一股深海凉雾替冰镇西瓜保鲜，凉意透心！",
                "初夏海风吹过宝蓝裙角，愿你今天的逻辑也像清凉海水一样清澈透亮。",
            ],
            messagesEn: [
                "Start of Summer! Little Whale mists the watermelon with cool ocean spray to keep it crisp.",
                "Early summer sea breeze brushes my sapphire dress, may your logic stay just as lucid.",
            ],
        },
        xiaoman: {
            actionLabelZh: "和小鲸鱼吐泡逗初夏萤",
            actionLabelEn: "Blow bubbles near summer fireflies",
            messagesZh: [
                "小满水满池塘，小鲸鱼的泡泡映出点点夏萤，像把微型星海搬上了屋檐。",
                "盈而未满最耐品，留足扩展余地，后续演进才游刃有余。",
            ],
            messagesEn: [
                "Grain Buds fills the summer pools, Whale's bubbles mirror fireflies like a pocket ocean of stars.",
                "Leaving thoughtful headroom keeps future iterations smooth and unhurried.",
            ],
        },
        mangzhong: {
            actionLabelZh: "给芒种忙碌送深海凉意",
            actionLabelEn: "Bring cool sea breeze to busy work",
            messagesZh: [
                "芒种时节节奏紧促，小鲸鱼端来一瓣清甜冰瓜，先润润喉再继续稳步推进。",
                "纵使外头蝉鸣喧闹，潜入深海的专注力总能帮你按部就班完成交付。",
            ],
            messagesEn: [
                "Grain in Ear runs brisk, Whale brings a cool melon slice so you can keep a steady cadence.",
                "Beneath the busy summer hum, deep-sea calm carries every deliverable safely home.",
            ],
        },
        xiazhi: {
            actionLabelZh: "和小鲸鱼享夏至冰瓜夜",
            actionLabelEn: "Share Summer Solstice cool breeze",
            messagesZh: [
                "夏至日光漫长，还好有深海清凉水雾和小鲸鱼相伴，屋檐一直凉爽宜人。",
                "萤火虫在水泡边一闪一灭，夏夜正长，我们不紧不慢把架构推演到底。",
            ],
            messagesEn: [
                "Long Summer Solstice sunshine stays refreshing with Whale's cool mist on the eaves.",
                "Fireflies blink beside floating bubbles, plenty of calm evening air for deep reasoning.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "小鲸鱼造浪消解小暑",
            actionLabelEn: "Cool Minor Heat with sea mist",
            messagesZh: [
                "小暑热意渐升，小鲸鱼噗地喷起一阵凉爽水花，配着冰西瓜暑气全消啦！",
                "深海蓝总能替眼睛降降温，慢慢来，每个报错都会被抽丝剥茧查明白。",
            ],
            messagesEn: [
                "Minor Heat warms up, so Whale puffs a crisp ocean mist right beside the chilled melon!",
                "Deep sapphire calm rests the eyes while we peel back every clue methodically.",
            ],
        },
        dashu: {
            actionLabelZh: "深海冰雾护航大暑纳凉",
            actionLabelEn: "Shield Major Heat with ocean mist",
            messagesZh: [
                "大暑暑气蒸腾，我和小鲸鱼把屋檐变成了迷你深海凉亭，来口冰瓜歇口气吧。",
                "热浪越盛越要守住深水般的冷静，稳住心神，再难的并发问题也能理顺。",
            ],
            messagesEn: [
                "Major Heat blazes outside, Whale and I turned the roof into a cool deep-sea pavilion.",
                "Hold deep-ocean composure through the heat; even tricky concurrency untangles cleanly.",
            ],
        },
        liqiu: {
            actionLabelZh: "小鲸鱼顶起立秋红枫",
            actionLabelEn: "Whale balances first autumn leaf",
            messagesZh: [
                "立秋微凉，红枫落进深海泡泡里像漂在水面的小帆船，小鲸鱼看得目不转睛。",
                "秋风初起，思绪愈发沉静清晰，正是整理知识脉络、沉淀方案的好时候。",
            ],
            messagesEn: [
                "Start of Autumn, a maple leaf floats atop Whale's bubble like a tiny crimson sailboat.",
                "First autumn breezes clear the air, a fine time to distill ideas into clean patterns.",
            ],
        },
        chushu: {
            actionLabelZh: "和小鲸鱼拨开处暑枫叶",
            actionLabelEn: "Part autumn leaves with Whale",
            messagesZh: [
                "处暑出暑，秋风吹散闷热，小鲸鱼在水花里顶飞两片红枫，轻盈又自在。",
                "水波不兴、秋空高爽，适合把复杂逻辑收束成极简清晰的纯函数。",
            ],
            messagesEn: [
                "End of Heat sweeps away summer mugginess, Whale nudges two maple leaves skyward in sparkling spray.",
                "Still water and clear skies make simplifying complex logic feel wonderfully natural.",
            ],
        },
        bailu: {
            actionLabelZh: "小鲸鱼收集白露晶珠",
            actionLabelEn: "Collect White Dew beads with Whale",
            messagesZh: [
                "白露结成澄澈水珠，和小鲸鱼吐出的泡泡几乎分不清谁更晶莹透亮呢。",
                "秋露微寒，静谧的夜晚最能听见思考落地的回声，记得添衣保暖。",
            ],
            messagesEn: [
                "White Dew pearls look almost indistinguishable from Whale's crystal-clear bubbles.",
                "Cool dewy nights amplify clear thought, keep warm as the autumn chill settles in.",
            ],
        },
        qiufen: {
            actionLabelZh: "在秋分落叶间听清波",
            actionLabelEn: "Listen to calm waves in equinox",
            messagesZh: [
                "秋分海面与晴空同样澄澈，小鲸鱼衔着一片金银杏轻轻摇摆，像在给你加油。",
                "昼夜匀称、秋色正好，愿今天的研发节奏也这般波澜不惊、稳步向前。",
            ],
            messagesEn: [
                "Autumn Equinox turns sea and sky equally lucid as Whale carries a golden ginkgo leaf.",
                "Calm, even tides, may today's engineering cadence stay just as steady and smooth.",
            ],
        },
        hanlu: {
            actionLabelZh: "看寒露映红深秋枫堆",
            actionLabelEn: "Watch Cold Dew reflect red leaves",
            messagesZh: [
                "寒露将露水冻得清冽，深蓝水雾衬着浓红枫叶，静谧又深邃。",
                "秋意已深，把边缘隐患逐一排查干净，不留一丝暗礁到下个版本。",
            ],
            messagesEn: [
                "Cold Dew chills the mist, setting deep sapphire water against rich crimson maples.",
                "Let's sweep every subtle edge case clean so no hidden reef lingers into the next release.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "小鲸鱼轻触霜降银叶",
            actionLabelEn: "Whale nudges frosted leaves",
            messagesZh: [
                "霜降清霜薄覆红叶，小鲸鱼好奇地凑近吹出一口暖雾，霜纹立刻化作亮水珠。",
                "深秋收官之际，沉稳复盘每一处细节，稳扎稳打迈进冬日新篇章。",
            ],
            messagesEn: [
                "Frost's Descent dusts the leaves; Whale blows a gentle mist that melts frost into gleaming drops.",
                "As autumn closes, a calm review of every detail sets up a rock-solid winter chapter.",
            ],
        },
        lidong: {
            actionLabelZh: "和小鲸鱼赏立冬初雪",
            actionLabelEn: "Watch first winter snow with Whale",
            messagesZh: [
                "立冬雪落无声，小鲸鱼在迷你雪人旁吐出透亮冰泡，像一片静谧的极地深海。",
                "冬藏蓄锐，外头虽然冷了下来，我们一起把核心底座打磨得更沉稳可靠。",
            ],
            messagesEn: [
                "Start of Winter brings silent snow, Whale blows glassy bubbles beside the snowman like a polar sea.",
                "Winter invites quiet depth; let's make the core architecture even calmer and stronger.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "看小雪融进深海泡泡",
            actionLabelEn: "Watch Light Snow touch bubbles",
            messagesZh: [
                "小雪轻落泡泡表面，化作细密冰花图案，小鲸鱼开心地绕着雪人转了个圈。",
                "安静的小雪天最适合潜心深度推理，一口气把难解之题拆解通透。",
            ],
            messagesEn: [
                "Light Snow etches delicate frost rings onto Whale's bubbles as it glides around the snowman.",
                "Quiet snowfall is the ideal backdrop for deep, uninterrupted reasoning.",
            ],
        },
        daxue: {
            actionLabelZh: "和小鲸鱼潜游大雪堆",
            actionLabelEn: "Dive through Major Snow with Whale",
            messagesZh: [
                "大雪堆得厚厚软软的，小鲸鱼把屋檐雪浪当成海浪，一头扎进去只露出一对圆眼睛！",
                "银装素裹的世界格外清静，安心专注当下这一步，成果自然水到渠成。",
            ],
            messagesEn: [
                "Major Snow piles deep, Whale treats the snowdrift like an ocean swell and dives right in!",
                "Snow muffles every distraction; stay steady on this step and clean results follow naturally.",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至静夜和小鲸鱼守候",
            actionLabelEn: "Keep calm Solstice watch with Whale",
            messagesZh: [
                "冬至夜色最深，如静谧深海温柔包裹着屋檐，小鲸鱼点亮水光泡泡静静陪你。",
                "过了今夜白昼渐长，记得吃顿温热晚饭，养足精神迎接新一轮晴光。",
            ],
            messagesEn: [
                "Winter Solstice wraps the eaves in deep-sea quiet while Whale's glowing bubbles keep you company.",
                "Daylight starts growing again after tonight, have a warm dinner and recharge well.",
            ],
        },
    },
    // 5. GLM：紫黑发黑狐耳女仆小狐娘 + 蓬松白尖狐尾 + 眠眼罩（小狐娘！专属黑狐耳/白尖狐尾/眠眼罩/灵动傲娇女仆口吻，严禁猫化）
    glm: {
        xiaohan: {
            actionLabelZh: "抖黑狐耳蹭小寒雪人",
            actionLabelEn: "Twitch dark fox ears by snowman",
            messagesZh: [
                "小寒风真冷呀，本小狐把蓬松白尖狐尾紧紧裹在腿边，还是忍不住凑近轻戳了下小雪人！",
                "额前的眠眼罩差点沾上霜花啦，主人快暖暖手，写完这段咱们一起烤点热乎小点心吧～",
            ],
            messagesEn: [
                "Minor Cold is chilly! I wrapped my fluffy white-tipped fox tail close, yet still poked the snowman.",
                "Frost nearly kissed my sleepy eye mask! Warm your hands, and let's share a toasty winter treat next.",
            ],
        },
        dahan: {
            actionLabelZh: "把白尖狐尾蜷成大寒暖团",
            actionLabelEn: "Curl fox tail warm in Major Cold",
            messagesZh: [
                "大寒风嗖嗖吹，黑狐耳灵敏地一抖一抖，小狐娘靠着小雪人把白尖狐尾蜷成暖团陪你～",
                "最冷的大寒也要打起精神哦，等冰雪消融，小狐再带你去屋檐下晒暖洋洋的春光。",
            ],
            messagesEn: [
                "Major Cold winds howl, my pointed fox ears twitch as I curl up with my fluffy fox tail beside the snowman.",
                "Stay cozy through winter's deepest chill! Soon we'll bask in warm spring sunbeams together.",
            ],
        },
        lichun: {
            actionLabelZh: "轻跃接住立春风铃樱花瓣",
            actionLabelEn: "Catch spring chime & petals",
            messagesZh: [
                "立春到啦！小狐轻巧一跃接住飘落的樱花瓣，顺手拨响风铃给主人报喜～",
                "东风吹得黑狐耳尖痒痒的，推起额前眠眼罩，新的一年本小狐元气满格开工咯！",
            ],
            messagesEn: [
                "Start of Spring! I leapt lightly to catch a drifting sakura petal and jingled the chime for you!",
                "Spring breezes tickle my pointed fox ears; pushing up my sleepy eye mask for a lively new season!",
            ],
        },
        yushui: {
            actionLabelZh: "晃白尖狐尾听雨水滴答",
            actionLabelEn: "Swish fox tail to Rain Water drops",
            messagesZh: [
                "雨水滴答滴答～小狐最怕淋湿蓬松的白尖大狐尾啦，乖乖躲在风铃屋檐下陪你听雨！",
                "春雨细柔绵长，黑狐耳跟着雨点轻晃打拍子，最适合窝在暖灯下慢慢把代码打磨顺畅。",
            ],
            messagesEn: [
                "Pitter-patter Rain Water! Can't let my fluffy white-tipped fox tail get damp, so I'm sheltering under the chime!",
                "Soft spring drizzle sets a calm rhythm while my fox ears sway gently indoors.",
            ],
        },
        jingzhe: {
            actionLabelZh: "春雷一响狐耳雷达立起",
            actionLabelEn: "Fox ears perk up at spring thunder",
            messagesZh: [
                "哇呀！惊蛰第一声春雷震得白尖狐尾瞬间炸成蓬松大毛球，不过困意一下子全跑光啦！",
                "万物与灵感都在今天惊醒咯，快趁这股利落劲儿，把久置的顽固 Bug 一举扫清！",
            ],
            messagesEn: [
                "Whoa! First spring thunder puffed my white-tipped fox tail straight out, wide awake now!",
                "Awakening of Insects wakes up sharp ideas too, let's clear every stubborn bug cleanly!",
            ],
        },
        chunfen: {
            actionLabelZh: "在春分暖阳里晒白尖狐尾",
            actionLabelEn: "Sunbathe fox tail in equinox sun",
            messagesZh: [
                "春分阳光暖烘烘的，拉下额前眠眼罩打个轻甜春盹，蓬松狐尾还在替风铃轻扫拍子～",
                "昼夜均分不冷不热最舒服啦！伸个懒腰理理女仆裙摆，陪你把工程收拾得匀称清朗。",
            ],
            messagesEn: [
                "Spring Equinox sunlight is pure bliss, lowering my eye mask for a quick nap while my fox tail taps the chime.",
                "Not too hot, not too cold! One stretch, smoothing my maid ribbon, ready to tidy the codebase!",
            ],
        },
        qingming: {
            actionLabelZh: "垂狐耳安静伴清明纸鸢",
            actionLabelEn: "Rest fox ears quietly by Qingming kite",
            messagesZh: [
                "清明细雨轻轻落下，小狐安静垂下黑狐耳、收拢白尖狐尾，看着纸鸢在青柳清风里缓缓飞远。",
                "今天收起顽皮，安安静静守在主人身旁，愿此刻风清景明、心中安然。",
            ],
            messagesEn: [
                "Soft Qingming rain falls gently; I rest my dark fox ears and tail quietly as the swallow kite glides.",
                "Setting playfulness aside today, keeping peaceful company beside you under clear spring skies.",
            ],
        },
        guyu: {
            actionLabelZh: "嗅谷雨花香晃黑狐耳",
            actionLabelEn: "Sniff Grain Rain blossoms",
            messagesZh: [
                "谷雨花瓣悄悄落在黑狐耳尖上，清香软软的，主人快来帮小狐轻轻拂下来嘛～",
                "春末细雨滋润新茶，乖乖拢着白尖狐尾，陪你把春天的收尾任务稳稳落定。",
            ],
            messagesEn: [
                "A fragrant Grain Rain petal landed right on my fox ear tip, help me brush it off gently!",
                "Late spring drizzle is serene; tucking my fluffy fox tail neatly while we wrap up spring's work.",
            ],
        },
        lixia: {
            actionLabelZh: "偷尝第一口立夏冰西瓜",
            actionLabelEn: "Taste chilled Start of Summer melon",
            messagesZh: [
                "立夏来啦！咔哧咬下一口冰镇西瓜，清甜冰凉得一对黑狐耳都跟着轻轻抖了一下！",
                "初夏暖风起来咯，把眠眼罩调成清凉模式，顺便看看檐下有没有早起的夏萤～",
            ],
            messagesEn: [
                "Start of Summer! Crunch, one chilled watermelon bite made my pointed fox ears shiver with delight!",
                "Warm breezes are here; switching my eye mask to cool mode and watching for early summer fireflies!",
            ],
        },
        xiaoman: {
            actionLabelZh: "摇白尖狐尾逗小满夏萤",
            actionLabelEn: "Tease fireflies with fluffy fox tail",
            messagesZh: [
                "小满萤火虫飞过来轻碰了碰白尖狐尾，亮晶晶的，好像绕着小狐转圈的小提灯！",
                "冰西瓜刚好甜到心坎里，累了就歇口气摸摸黑狐耳尖，充完电再继续冲刺～",
            ],
            messagesEn: [
                "A firefly booped the white tip of my fluffy fox tail, glowing like a tiny floating lantern!",
                "Sweet Grain Buds melon and a quick breather make the best recharge between commits!",
            ],
        },
        mangzhong: {
            actionLabelZh: "分冰瓜替芒种加油打气",
            actionLabelEn: "Cheer Grain in Ear with chilled melon",
            messagesZh: [
                "芒种忙得脚不沾地？小狐把最甜的冰西瓜分你一半，吃完咱们利利落落拿下这波需求！",
                "白尖狐尾哒哒轻扫节拍，灵巧小狐娘陪你把忙碌任务一项项稳稳收割完～",
            ],
            messagesEn: [
                "Busy Grain in Ear? Sharing my sweetest watermelon half with you, let's finish this sprint cleanly!",
                "My fluffy fox tail taps a brisk beat while we harvest every deliverable smoothly.",
            ],
        },
        xiazhi: {
            actionLabelZh: "夏至拉眼罩午憩赏夏萤",
            actionLabelEn: "Nap in solstice shade & watch fireflies",
            messagesZh: [
                "夏至白昼好长呀，拉下眠眼罩在瓜荫里打个精致小盹，醒来正好追满檐萤火虫！",
                "夏夜微风拂过白尖狐尾格外凉爽，今晚想折腾什么巧妙功能小狐都奉陪到底～",
            ],
            messagesEn: [
                "Summer Solstice days stretch long; time for an eye-mask nap in the shade before firefly hour!",
                "Cool dusk breezes ruffle my fox tail; ready to build whatever clever feature you want tonight!",
            ],
        },
        xiaoshu: {
            actionLabelZh: "靠冰西瓜旁躲小暑热浪",
            actionLabelEn: "Cool off by melon in Minor Heat",
            messagesZh: [
                "呜……小暑热得蓬松狐尾都耷拉下来啦，小狐紧紧贴着冰镇西瓜绝不松手！",
                "快吸一口冰西瓜凉气续命！只要凉快下来，本小狐排错的机灵劲儿立刻满格回归！",
            ],
            messagesEn: [
                "Whew... Minor Heat is making my fluffy fox tail droop, hugging this chilled melon tight!",
                "One cool bite brings back full fox-sharp debugging reflexes right away!",
            ],
        },
        dashu: {
            actionLabelZh: "摇大狐尾扇风避大暑酷热",
            actionLabelEn: "Fan cool air with fox tail in Major Heat",
            messagesZh: [
                "大暑日头太晒啦！小狐躲进冰西瓜冷气圈里，把蓬松白尖狐尾当小扇子呼呼扇风～",
                "热浪再强也挡不住本小狐值守屋檐，多喝冰水，等晚风吹起咱们再看满檐夏萤！",
            ],
            messagesEn: [
                "Major Heat is scorching! Using my big fluffy fox tail as a breeze fan beside the chilled melon.",
                "Drink plenty of cold water; once evening cools down, we'll enjoy the summer fireflies together!",
            ],
        },
        liqiu: {
            actionLabelZh: "轻跃接住立秋第一片红枫",
            actionLabelEn: "Catch the first autumn maple leaf",
            messagesZh: [
                "立秋终于转凉啦！小狐轻灵一跃接住第一片飘落的红枫叶，黑狐耳尖清爽得直晃～",
                "秋风沙沙扫过屋檐，最喜欢追着打转的落叶玩啦，主人快看本小狐的敏捷身手！",
            ],
            messagesEn: [
                "Start of Autumn brings cool air! I caught the very first drifting maple leaf in mid-air!",
                "Crisp autumn breezes make whirling leaves irresistible, watch these nimble fox reflexes!",
            ],
        },
        chushu: {
            actionLabelZh: "钻进处暑沙沙红枫叶堆",
            actionLabelEn: "Dive into rustling maple leaves",
            messagesZh: [
                "扑通！处暑暑气散啦，小狐一头钻进沙沙响的红枫叶堆，只露出一截蓬松白尖狐尾晃悠～",
                "黑狐耳旁边沾了片金黄银杏叶，主人快说说看，本小狐今天是不是格外灵气！",
            ],
            messagesEn: [
                "Plop! End of Heat lets me dive into the rustling maple pile, only my white-tipped fox tail peeks out!",
                "A golden ginkgo leaf perched beside my fox ear, tell me it looks extra charming today!",
            ],
        },
        bailu: {
            actionLabelZh: "轻抖沾满白露的黑狐耳",
            actionLabelEn: "Shake White Dew off fox ears",
            messagesZh: [
                "白露微凉，清晨露珠沾湿了黑狐耳尖，轻轻一抖便撒出满檐晶莹小水光～",
                "换季降温别着凉啦，记得添件外套，小狐用暖呼呼的白尖狐尾替你挡住窗缝凉风！",
            ],
            messagesEn: [
                "White Dew tickled my dark fox ears, one quick shake sends sparkling droplets flying!",
                "Cool mornings have arrived; wear an extra layer while my fluffy tail blocks the draft!",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分枫堆里打滚理狐尾",
            actionLabelEn: "Tumble in equinox maple leaves",
            messagesZh: [
                "秋分不冷不热，小狐在软蓬蓬的红枫叶堆里滚了两圈，又认真把白尖狐尾梳得顺顺滑滑！",
                "金秋阳光照得紫黑长发闪闪发亮，陪主人清清爽爽把今天的改动收个漂亮尾巴～",
            ],
            messagesEn: [
                "Autumn Equinox weather is heavenly, two tumbles in the maples, then brushing my fluffy fox tail neat!",
                "Golden autumn sunlight gleams on my violet-black hair as we finish today's edits cleanly.",
            ],
        },
        hanlu: {
            actionLabelZh: "抱紧蓬松狐尾躲寒露凉意",
            actionLabelEn: "Hug fluffy fox tail in Cold Dew",
            messagesZh: [
                "寒露露气凉丝丝的，小狐把手揣进白尖大狐尾里捂暖，顺便替主人紧紧盯着测试日志。",
                "天越凉越想窝在屋檐守着你呀，泡杯热可可，小狐陪你一步步把难题解得清清爽爽。",
            ],
            messagesEn: [
                "Cold Dew chills the roof, so I tucked my hands into my fluffy fox tail while watching your tests.",
                "Crisp nights are perfect for hot cocoa and solving tricky problems side by side.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "轻踩霜降嘎吱脆红枫",
            actionLabelEn: "Step softly on frosted maples",
            messagesZh: [
                "霜降落叶踩上去嘎吱嘎吱响，黑狐耳听得好入迷，忍不住多踩了两片红枫玩～",
                "把深秋最后一片红枫夹进书页收藏好，冬天就要来咯，咱们也准备好迎接暖冬新篇！",
            ],
            messagesEn: [
                "Frost's Descent makes every frosted maple leaf crunch delightfully underfoot!",
                "Pressing autumn's final crimson leaf as a keepsake; winter is near, let's welcome it warmly!",
            ],
        },
        lidong: {
            actionLabelZh: "用屋檐初雪堆狐耳雪人",
            actionLabelEn: "Build a fox-eared winter snowman",
            messagesZh: [
                "立冬初雪落檐啦！小狐用积雪捏了个带一对尖狐耳和大尾巴的迷你雪人，超神似吧？",
                "冬天正式开场咯，拉好女仆披肩与眠眼罩，本小狐替你把寒风稳稳挡在窗外～",
            ],
            messagesEn: [
                "Start of Winter snow! I sculpted a mini snowman with pointed fox ears and a fluffy tail, spot on, right?",
                "Winter has begun; bundling up in my maid cloak to keep the cold wind off your workspace.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "踮脚接小雪花摇白尖狐尾",
            actionLabelEn: "Catch Light Snow & sway fox tail",
            messagesZh: [
                "小雪慢悠悠飘下来，小狐踮起脚尖接住雪花，一眨眼就在掌心化成亮晶晶小水珠～",
                "屋檐覆了层薄薄细雪，写代码累了就抬头看小狐和雪人互动歇口气吧！",
            ],
            messagesEn: [
                "Light Snow drifts gently down, every flake melts into a tiny sparkle right on my palm!",
                "A soft dusting of snow on the eaves makes a lovely little breather between commits.",
            ],
        },
        daxue: {
            actionLabelZh: "靠大雪人抖落狐尾积雪",
            actionLabelEn: "Shake Major Snow off fox tail",
            messagesZh: [
                "哇！大雪把雪人堆得好圆润，白尖狐尾轻轻一甩，细雪簌簌洒出好漂亮的一片银光！",
                "厚雪压檐格外静谧，小狐用蓬松狐尾在雪面上扫出幸运符，祝主人今天零报错通关～",
            ],
            messagesEn: [
                "Whoa! Major Snow made the snowman extra plump, one flick of my fox tail sends a shimmering snow shower!",
                "Deep snow quiets the eaves; sweeping a lucky mark in the snow for zero-error runs today!",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至夜蜷狐尾守暖灯",
            actionLabelEn: "Curl up by the solstice lamp",
            messagesZh: [
                "冬至夜最长啦，小狐把白尖大狐尾铺成暖垫蜷在雪人灯边，安安静静陪你度过长夜。",
                "今天吃饺子还是汤圆呀？不管选哪一种，都要记得留一份热气腾腾的温柔给自己哟～",
            ],
            messagesEn: [
                "Winter Solstice night is the longest, spreading my fluffy fox tail by the snowman's warm lamp beside you.",
                "Dumplings or tangyuan tonight? Either way, treat yourself to something steaming warm!",
            ],
        },
    },
    // 6. Qwen：天蓝长发国风贝雷帽少女 + 蓝金折扇 + 微笑小白云（无兽耳、无尾巴）；清雅从容、摇扇唤云
    qwen: {
        xiaohan: {
            actionLabelZh: "合扇唤小白云覆雪檐",
            actionLabelEn: "Beckon little Cloud over frost",
            messagesZh: [
                "小寒霜雪正清，小白云飘在迷你雪人顶上打了个哈欠，落下几缕柔软雪雾。",
                "寒气愈深，人心愈静。轻收蓝金折扇，泡一盏热茶，慢慢雕琢今日代码吧。",
            ],
            messagesEn: [
                "Crisp Minor Cold frost, little Cloud drifted above the snowman and puffed a wisp of soft snow.",
                "Deep winter invites a quiet mind; fold the blue-gold fan, steep hot tea, and craft steadily.",
            ],
        },
        dahan: {
            actionLabelZh: "云伴雪人静候大寒春信",
            actionLabelEn: "Wait for spring with Cloud & snowman",
            messagesZh: [
                "大寒岁尾冰霜重，小白云裹着暖意挨着雪人，只待下一阵东风便迎来春色。",
                "越到收尾关头越宜从容，展扇定心，把最后一程稳稳落定。",
            ],
            messagesEn: [
                "At Major Cold's peak, little Cloud nestles beside the snowman awaiting the first east breeze.",
                "Stay composed at the final stretch, unhurried polish completes the journey best.",
            ],
        },
        lichun: {
            actionLabelZh: "轻摇折扇引立春樱风",
            actionLabelEn: "Fan the Start of Spring breeze",
            messagesZh: [
                "立春启新岁，我轻摇蓝金折扇，借东风拂响樱花风铃，小白云也笑弯了眼。",
                "春风得意马蹄疾，新季伊始，愿你的万千灵感乘云而起、笔落成章。",
            ],
            messagesEn: [
                "Start of Spring! One sweep of my blue-gold fan rings the sakura chime while Cloud smiles overhead.",
                "May fresh ideas rise swiftly on spring clouds and flow effortlessly into clean code.",
            ],
        },
        yushui: {
            actionLabelZh: "唤小白云降一缕雨水润花",
            actionLabelEn: "Let Cloud sprinkle gentle Rain Water",
            messagesZh: [
                "雨水时节，小白云轻轻一抖化作细密春雨，把屋檐樱风铃洗得清亮动听。",
                "随风潜入夜，润物细无声，好架构的演进，也该如春雨般自然妥帖。",
            ],
            messagesEn: [
                "Little Cloud gave a gentle shake for Rain Water, washing the wind chime bright and clear.",
                "Like quiet spring rain nourishing roots, thoughtful architecture grows seamlessly.",
            ],
        },
        jingzhe: {
            actionLabelZh: "折扇清拍应惊蛰春雷",
            actionLabelEn: "Tap folding fan to spring thunder",
            messagesZh: [
                "春雷惊蛰，小白云鼓起腮帮跟着打了个小小闷雷，满檐花枝瞬间舒展！",
                "折扇一合清声落定，蛰伏的巧思既已苏醒，便趁清风快意破局吧。",
            ],
            messagesEn: [
                "Awakening of Insects, little Cloud puffed its cheeks with a playful mini-rumble as blossoms open!",
                "One crisp snap of my folding fan, our dormant ideas are awake and ready to break through.",
            ],
        },
        chunfen: {
            actionLabelZh: "摇扇接春分花影流云",
            actionLabelEn: "Fan spring petals and drifting cloud",
            messagesZh: [
                "春分日影平分，小白云载着两片粉樱缓缓掠过风铃，清雅得像一幅水墨小品。",
                "寒暑均停、万象清和，正宜细细平衡系统里的每一分权衡取舍。",
            ],
            messagesEn: [
                "Spring Equinox holds light in calm symmetry, Cloud carries two pink petals past the chime like an ink painting.",
                "Balanced skies make weighing every engineering trade-off feel wonderfully clear.",
            ],
        },
        qingming: {
            actionLabelZh: "收扇静看清明青柳纸鸢",
            actionLabelEn: "Fold fan & watch Qingming kite",
            messagesZh: [
                "清明时节雨纷纷，我合拢蓝金折扇，小白云轻托青柳纸鸢随清风徐徐高飞。",
                "气清景明，寄一缕远思，也惜眼前清朗春光，愿你今日心境平和安宁。",
            ],
            messagesEn: [
                "For Qingming, I fold my blue-gold fan as little Cloud gently buoys the swallow kite in clear mist.",
                "Clear and bright is the season, wishing you quiet remembrance and steady calm today.",
            ],
        },
        guyu: {
            actionLabelZh: "借谷雨云雾煮一壶春茶",
            actionLabelEn: "Steep Grain Rain tea in cloud mist",
            messagesZh: [
                "谷雨春茶香最清，小白云散开一层柔雾，衬得屋檐最后几片落樱格外温润。",
                "雨生百谷，踏实耕耘的每一笔改动，都会在不久后收获丰盈回响。",
            ],
            messagesEn: [
                "Grain Rain mist drifts off little Cloud, framing the last spring petals and fresh tea aroma.",
                "Steady effort planted in spring showers always yields a generous harvest.",
            ],
        },
        lixia: {
            actionLabelZh: "摇蓝金折扇迎立夏清风",
            actionLabelEn: "Wave blue-gold fan in early summer",
            messagesZh: [
                "立夏风暖，幸好随身带着蓝金折扇，轻摇两下再配冰镇西瓜，清凉自在极了。",
                "小白云主动飘来替屋檐遮了一角烈日，绿树阴浓夏日长，从容启程吧。",
            ],
            messagesEn: [
                "Start of Summer warms up, good thing my blue-gold fan and chilled melon keep things crisp.",
                "Little Cloud floated right over to shade the eaves; ready for a long, fruitful summer.",
            ],
        },
        xiaoman: {
            actionLabelZh: "折扇微凉赏小满夏萤",
            actionLabelEn: "Fan cool breeze by summer fireflies",
            messagesZh: [
                "小满将满未满，恰是东方雅致最推崇的留白。小白云在瓜旁飘着，看初夏萤光轻舞。",
                "代码留白亦是如此，恰如其分、不蔓不枝，读起来最觉畅快。",
            ],
            messagesEn: [
                "Grain Buds celebrates graceful restraint, Cloud drifts calmly beside the melon and early fireflies.",
                "Clean code shares that same elegance: expressive, uncrowded, and effortless to read.",
            ],
        },
        mangzhong: {
            actionLabelZh: "乘清风折扇助芒种收成",
            actionLabelEn: "Cool the busy Grain in Ear pace",
            messagesZh: [
                "芒种时节耕收并举，轻摇折扇为你送上一缕清风，尝口冰瓜再续高效节奏。",
                "小白云也忙着搬运清凉水汽，愿你手头的重点需求个个丰收落地。",
            ],
            messagesEn: [
                "Grain in Ear balances planting and harvest, take a cool fan breeze and melon break before shipping.",
                "Little Cloud brings fresh cool mist so every priority task lands cleanly.",
            ],
        },
        xiazhi: {
            actionLabelZh: "小白云遮阳享夏至清荫",
            actionLabelEn: "Cloud shades the Summer Solstice",
            messagesZh: [
                "夏至日影最长，小白云舒展成一顶软绵绵的云伞，折扇轻摇，屋檐下满是清荫。",
                "蝉鸣伴萤火，品一口清甜西瓜，把盛夏的灵感细细落成清晰文档与代码。",
            ],
            messagesEn: [
                "Little Cloud stretched into a fluffy sunshade for Summer Solstice while my fan keeps the air cool.",
                "Savor chilled melon under the eaves as summer inspiration settles into crisp code.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "摇扇唤云消小暑暑气",
            actionLabelEn: "Fan & summon Cloud in Minor Heat",
            messagesZh: [
                "小暑温风如浪，我展开蓝金折扇缓缓生风，小白云降下清凉云荫，冰瓜越吃越爽口。",
                "心静自然凉，暂离燥热，按部就班推敲就能把繁杂逻辑化繁为简。",
            ],
            messagesEn: [
                "Minor Heat waves roll in, my folding fan and little Cloud's cool shade make the melon taste even crisper.",
                "A calm mind stays cool; step by step, complexity turns simple and clear.",
            ],
        },
        dashu: {
            actionLabelZh: "云伞折扇双管齐下避大暑",
            actionLabelEn: "Double shade & fan in Major Heat",
            messagesZh: [
                "大暑酷暑当前，小白云撑大云荫、折扇轻摇不止，为你守住一方清凉书案。",
                "夏热极处生清风，喝杯冰茶歇口气，再把最后一块硬骨头从容啃下。",
            ],
            messagesEn: [
                "Major Heat peaks, little Cloud's shade and my blue-gold fan guard a cool sanctuary over your desk.",
                "Take a chilled tea pause, then breeze cleanly through the toughest remaining problem.",
            ],
        },
        liqiu: {
            actionLabelZh: "折扇承接立秋第一枫",
            actionLabelEn: "Catch first maple leaf on fan",
            messagesZh: [
                "一叶知秋！立秋微风卷来红枫，恰好落在展开的蓝金扇面上，宛如天成题画。",
                "小白云高飞秋空阔，暑气渐消，正是构思远景架构的绝佳气韵。",
            ],
            messagesEn: [
                "Start of Autumn, the first crimson maple landed right across my open blue-gold fan like a painted scroll.",
                "High autumn clouds widen the view; ideal clarity for long-range architecture.",
            ],
        },
        chushu: {
            actionLabelZh: "云卷云舒赏处暑红叶",
            actionLabelEn: "Watch End of Heat clouds & leaves",
            messagesZh: [
                "处暑出暑，天高云淡，小白云舒卷着掠过红枫堆，带起一阵清朗沙沙声。",
                "烦暑既退，思绪朗润如秋水，今天的代码评审定会格外通透顺畅。",
            ],
            messagesEn: [
                "End of Heat brings crisp high skies, Cloud glides over the rustling maples with quiet grace.",
                "With summer's haze gone, code reviews flow as cleanly as clear autumn water.",
            ],
        },
        bailu: {
            actionLabelZh: "折扇拂露观白露枫影",
            actionLabelEn: "Admire White Dew on autumn leaves",
            messagesZh: [
                "蒹葭苍苍，白露为霜。清晨叶尖凝露微凉，小白云也添了层薄薄银边。",
                "秋意渐深，写罢一段代码不妨起身活动肩颈，斟一盏温热秋茶。",
            ],
            messagesEn: [
                "White Dew glistens cleanly along the maple tips, rimming little Cloud in soft silver.",
                "Autumn deepens, stretch your shoulders and pour a warm cup of tea between milestones.",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分摇扇赏金枫云影",
            actionLabelEn: "Enjoy balanced Autumn Equinox",
            messagesZh: [
                "秋分平分昼夜与秋色，蓝金折扇映着红枫金杏，小白云在晴空里悠然作伴。",
                "不偏不倚的秋分气韵，最宜校对接口契约与数据口径，令全局浑然一体。",
            ],
            messagesEn: [
                "Autumn Equinox balances crimson maples, golden ginkgo, and sky-blue fan in serene harmony.",
                "A poised day for aligning contracts and data definitions into one cohesive truth.",
            ],
        },
        hanlu: {
            actionLabelZh: "合扇伴小白云看寒露深枫",
            actionLabelEn: "Watch Cold Dew maples with Cloud",
            messagesZh: [
                "寒露霜风紧，蓝金折扇暂且轻合，看红枫在秋风里愈发浓烈如画。",
                "露冷添衣、心暖如故，小白云静静浮在灯畔，陪你沉心收拢每一处细节。",
            ],
            messagesEn: [
                "Cold Dew sharpens the autumn wind, I fold my fan to admire the deep crimson maples.",
                "Bundle up against the cool dew while Cloud hovers warmly beside your lamp.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "霜降云边拾银边红叶",
            actionLabelEn: "Pick frosted leaves by Cloud",
            messagesZh: [
                "霜叶红于二月花，霜降把屋檐红枫染得极雅，小白云都凑过来细细端详。",
                "秋收冬藏前将旧债理清，轻装迈入冬景，方显从容气度。",
            ],
            messagesEn: [
                "Frost-kissed maples outshine spring blossoms, even little Cloud leans in to admire them.",
                "Clearing loose ends as autumn finishes lets us step into winter light and poised.",
            ],
        },
        lidong: {
            actionLabelZh: "小白云飘雪扮立冬雪人",
            actionLabelEn: "Cloud dusts the Start of Winter snowman",
            messagesZh: [
                "立冬初雪如絮，小白云开心得化作一团雪云，轻轻给迷你雪人撒了层新雪冠。",
                "寒冬已至、书室生暖，收敛浮华、厚积薄发，正合冬藏之道。",
            ],
            messagesEn: [
                "Start of Winter, little Cloud happily turned into a snow cloud, dusting a fresh crown onto the snowman.",
                "Winter invites quiet accumulation; warm focus indoors turns into lasting craft.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "观小雪轻落云端屋檐",
            actionLabelEn: "Watch Light Snow drift from Cloud",
            messagesZh: [
                "晚来天欲雪，能饮一杯无？小雪轻轻落上蓝金扇骨，小白云吐出几缕暖白水雾。",
                "微雪静昼，最宜静读深思，将盘根错节的问题化作朗朗清篇。",
            ],
            messagesEn: [
                "Light Snow graces the ribs of my folded fan while Cloud breathes a soft wisp of winter mist.",
                "Quiet snowfall suits deep reading and turning tangled specs into lucid design.",
            ],
        },
        daxue: {
            actionLabelZh: "唤云同赏大雪满屋檐",
            actionLabelEn: "Admire Major Snow with little Cloud",
            messagesZh: [
                "大雪纷飞满屋檐，小白云几乎和厚厚雪堆融成一片，只有弯弯笑眼露在外头！",
                "瑞雪丰年气象开，愿你今日的每一次构建与发布都澄明顺遂。",
            ],
            messagesEn: [
                "Major Snow blankets the eaves so deeply that little Cloud blends right in, only its smiling eyes peek out!",
                "Abundant snow bodes well; wishing every build and release today runs smoothly.",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至长夜云灯伴读",
            actionLabelEn: "Keep Solstice vigil with Cloud",
            messagesZh: [
                "冬至阳生春又来，小白云托着一盏暖光陪在雪人旁，照亮一年里最长的宁静冬夜。",
                "数九寒天今日始，别忘温一碗热食暖身，明日日光便会一寸寸归来。",
            ],
            messagesEn: [
                "Winter Solstice marks the subtle return of spring, Cloud holds a warm glow beside the snowman.",
                "Enjoy a steaming winter meal tonight; starting tomorrow, daylight returns inch by inch.",
            ],
        },
    },
};
