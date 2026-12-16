/**
 * 后 6 位像素伴宠（Grok / MiniMax / Kimi / Hunyuan / Muse / MiMo）的 24 节气专属双语语录。
 * 纯本地静态表，0 Token；严格贴合每位伴宠的像素形象、物种边界、随身伙伴与语气风格。
 */
const PET_SOLAR_TERM_QUOTES_B = {
    // 7. Grok：金发双马尾黑金哥特少女 + 呆毛 + 黑金小战斧（无兽耳、无尾巴）；直爽酷拽、嘴硬心软（清明收起战斧安静肃穆）
    grok: {
        xiaohan: {
            actionLabelZh: "抡小战斧劈碎小寒冰凌",
            actionLabelEn: "Chop Minor Cold icicles with axe",
            messagesZh: [
                "小寒算什么，黑金小战斧一挥就把屋檐冰凌劈得干干净净！顺手给雪人削了个酷发型。",
                "冷？少啰嗦，戴好手套继续冲，我呆毛都被冻直了可还没喊撤退呢！",
            ],
            messagesEn: [
                "Minor Cold? One swing of my black-and-gold axe clears the icicles, and gave the snowman a sharp haircut!",
                "Cold? Quit whining, keep moving, even my ahoge froze straight and I'm not backing down!",
            ],
        },
        dahan: {
            actionLabelZh: "挥战斧给大寒雪人塑形",
            actionLabelEn: "Sculpt Major Cold snowman with axe",
            messagesZh: [
                "大寒雪厚得正合手，我拿小战斧给雪人雕出棱角，别说，比圆球帅多了吧？",
                "一年最冷这关扛过去，春天就在前头，行了，手暖点再敲键盘，别硬撑。",
            ],
            messagesEn: [
                "Major Cold snow packs solid, I carved crisp angles into the snowman with my mini axe. Way cooler, right?",
                "Push past winter's coldest turn and spring's right ahead, now warm your hands up, seriously.",
            ],
        },
        lichun: {
            actionLabelZh: "拿斧背轻敲立春风铃",
            actionLabelEn: "Tap the spring chime with axe flat",
            messagesZh: [
                "立春到！我用小战斧背轻轻一磕樱花风铃，清脆得很，谁说我只会大力劈砍的？",
                "冰化了、风软了，双马尾都跟着扬起来啦，今年直接挑最硬核的坑开凿！",
            ],
            messagesEn: [
                "Start of Spring! One light tap with the flat of my axe rings the sakura chime, I've got finesse too!",
                "Frost melted, twin-tails flying, let's kick off the new season on the boldest challenge.",
            ],
        },
        yushui: {
            actionLabelZh: "收起战斧听雨水敲檐",
            actionLabelEn: "Rest mini axe & listen to rain",
            messagesZh: [
                "雨水滴答下来，黑金战斧得擦干免得生锈；行吧，趁雨天陪你安静理清这团代码。",
                "别看我平时雷厉风行，听着春雨顺着风铃往下滴，思路反而犀利得很。",
            ],
            messagesEn: [
                "Rain Water drizzle means wiping my black-and-gold axe dry, fine, I'll sit still and untangle this with you.",
                "Steady spring rain sharpens my focus more than you'd expect.",
            ],
        },
        jingzhe: {
            actionLabelZh: "迎惊蛰春雷甩斧热身",
            actionLabelEn: "Spin mini axe to spring thunder",
            messagesZh: [
                "惊蛰春雷响啦！黑金小战斧转个花哨圈，沉睡的难题今天一个都别想跑！",
                "这节奏才带劲嘛！双马尾一甩，把拖了好几天的技术债直接劈成两半！",
            ],
            messagesEn: [
                "Spring thunder! One flashy spin of my mini axe, no stubborn bug is escaping today!",
                "Now that's my kind of tempo, let's cleave that lingering tech debt right down the middle!",
            ],
        },
        chunfen: {
            actionLabelZh: "看春分风吹歪金发呆毛",
            actionLabelEn: "Catch spring equinox gust",
            messagesZh: [
                "春分风吹得我呆毛直晃，不过花瓣沾在黑金礼裙上还挺飒的，勉强给它打个高分。",
                "白天黑夜五五开，写代码也讲究干脆利落，少绕弯子直切正题吧。",
            ],
            messagesEn: [
                "Spring Equinox wind is messing up my ahoge, though sakura petals on black-and-gold look pretty slick.",
                "Day and night split dead even, let's cut straight to the point with zero fluff.",
            ],
        },
        qingming: {
            actionLabelZh: "收起战斧静望清明纸鸢",
            actionLabelEn: "Set axe aside & watch Qingming kite",
            messagesZh: [
                "清明时节，我把黑金小战斧收在身侧，安静看着青柳纸鸢顺着微风缓缓升起。",
                "今天不耍酷也不喧闹，细雨轻风里，安安静静陪你把心绪理平就好。",
            ],
            messagesEn: [
                "For Qingming, I set my mini axe aside and quietly watch the swallow kite rise on soft wind.",
                "No bravado or noise today, just quiet, steady company through the gentle rain.",
            ],
        },
        guyu: {
            actionLabelZh: "迎谷雨新风擦亮小战斧",
            actionLabelEn: "Polish mini axe in Grain Rain breeze",
            messagesZh: [
                "谷雨春尾雨丝细细的，把小战斧擦得锃亮，春天攒的功夫该拿出来检验成果啦。",
                "花落茶香正浓，别磨蹭，趁这阵清明雨气把剩余收尾一鼓作气解决。",
            ],
            messagesEn: [
                "Grain Rain refreshes the eaves, mini axe polished and gleaming, ready to test everything we built.",
                "Fresh spring rain clears the air; let's finish the remaining polish cleanly.",
            ],
        },
        lixia: {
            actionLabelZh: "一斧精准劈开立夏西瓜",
            actionLabelEn: "Split Start of Summer melon cleanly",
            messagesZh: [
                "立夏吃瓜这种事，交给黑金小战斧准没错！咔嚓一刀两半，瓜瓤纹丝不乱！",
                "最甜的那半给你了，别客气，初夏开局就得这么爽脆直接！",
            ],
            messagesEn: [
                "Start of Summer melon slicing? Leave it to my mini axe, one crisp split, clean right down the center!",
                "Take the sweeter half, no arguing, early summer starts bold and refreshing!",
            ],
        },
        xiaoman: {
            actionLabelZh: "啃甜瓜挑剔审视初夏萤",
            actionLabelEn: "Crunch melon & spot early fireflies",
            messagesZh: [
                "小满刚好带点甜劲儿，吃口冰瓜看夏萤乱飞，顺便把方案里的多余套娃全砍掉。",
                "哼，简洁狠辣才是好设计，小满不溢，正合我一针见血的风格。",
            ],
            messagesEn: [
                "Grain Buds hits the sweet spot, crunch some cold melon and let's chop away over-engineered layers.",
                "Sharp, lean design beats bloated abstraction every single time.",
            ],
        },
        mangzhong: {
            actionLabelZh: "抡斧冲锋芒种高能交付",
            actionLabelEn: "Charge through Grain in Ear sprint",
            messagesZh: [
                "芒种赶进度？我最擅长高能突击！先灌口冰瓜汁，再把阻塞项逐个砍穿！",
                "双马尾扎紧，小战斧就位，今天谁也别想拖慢我们的上线节拍！",
            ],
            messagesEn: [
                "Grain in Ear crunch time? High-speed blitz is my specialty, hydrate with melon, then smash every blocker!",
                "Twin-tails locked, mini axe ready, nothing slows down our release tempo today!",
            ],
        },
        xiazhi: {
            actionLabelZh: "在夏至晚风里甩斧解暑",
            actionLabelEn: "Cool down at Summer Solstice dusk",
            messagesZh: [
                "夏至太阳挂得够久啊，还好入夜凉风一吹、冰瓜一啃，总算恢复满血战斗力！",
                "萤火虫围着小战斧金边打转，算它们识货；继续把剩下那段硬逻辑干掉吧。",
            ],
            messagesEn: [
                "Summer Solstice sun sure stayed late, thank goodness dusk wind and cold melon restored full HP!",
                "Fireflies are orbiting the gold trim on my axe; good taste. Let's finish this last tricky piece.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "劈冰镇西瓜对抗小暑",
            actionLabelEn: "Cleave chilled melon in Minor Heat",
            messagesZh: [
                "小暑热得让人冒火？咔嚓再劈开半个冰西瓜，冰爽直接压住燥气！",
                "越热我嘴越毒、思路越快，把那个绕来绕去的 Bug 揪出来一斧定音！",
            ],
            messagesEn: [
                "Minor Heat turning fiery? Crack open another ice-cold melon and cool right down!",
                "The hotter it gets, the sharper my radar, let's pin that slippery bug in one clean strike.",
            ],
        },
        dashu: {
            actionLabelZh: "酷暑守冰瓜硬刚大暑",
            actionLabelEn: "Stand tough with melon in Major Heat",
            messagesZh: [
                "大暑热归热，想让我认输？门都没有！不过……冰瓜多吃两口确实挺爽的。",
                "别在烈日下硬扛头晕，喝口冷饮稳住判断，我们照样把高难需求干净拿下。",
            ],
            messagesEn: [
                "Major Heat is brutal, think I'll tap out? Not a chance! Though extra chilled melon definitely helps.",
                "Keep a cool head with a cold drink and we'll knock out the hard stuff effortlessly.",
            ],
        },
        liqiu: {
            actionLabelZh: "斧锋接住立秋飘落红枫",
            actionLabelEn: "Catch first maple leaf on axe edge",
            messagesZh: [
                "立秋啦！一片红枫精准落在小战斧刃背上，黑金配赤红，帅得没话说吧？",
                "风终于爽利起来了，告别黏糊糊的暑气，今天效率直接拉满！",
            ],
            messagesEn: [
                "Start of Autumn! A crimson leaf landed right across my black-and-gold axe, iconic color scheme, right?",
                "Crisp wind at last; goodbye muggy summer, hello peak velocity!",
            ],
        },
        chushu: {
            actionLabelZh: "一脚踢飞处暑红枫叶堆",
            actionLabelEn: "Kick up End of Heat maple leaves",
            messagesZh: [
                "处暑出暑，闷热退散！一脚踢起漫天红枫，看着都解压透了！",
                "清清爽爽的秋风里最适合做大刀阔斧的重构，把陈年包袱一次性削干净。",
            ],
            messagesEn: [
                "End of Heat! One kick sends crimson maples flying, now that's stress relief!",
                "Crisp air calls for bold refactoring, let's trim legacy baggage in one decisive pass.",
            ],
        },
        bailu: {
            actionLabelZh: "抖落战斧上的白露清霜",
            actionLabelEn: "Flick White Dew off mini axe",
            messagesZh: [
                "白露清晨露水冷飕飕的，我顺手把战斧擦得雪亮，你也别冻着，外套披上！",
                "微凉空气让头脑清醒得像冰水洗过，拿来定位竞态条件再合适不过。",
            ],
            messagesEn: [
                "White Dew chills the morning, wiped my axe dry, and hey, put on a jacket yourself!",
                "Cool air makes reasoning razor sharp, perfect for hunting down race conditions.",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分枫堆里切磋好身手",
            actionLabelEn: "Test crisp swings in equinox leaves",
            messagesZh: [
                "秋分天朗气清，枫叶打着旋儿飞过双马尾，这手感敲什么代码都顺畅！",
                "昼夜对半分，公平痛快，咱们拿实测数据说话，不搞虚头巴脑的。",
            ],
            messagesEn: [
                "Autumn Equinox skies are crystal clear, leaves swirl past my twin-tails and everything clicks!",
                "Balanced day and night, straight facts and real benchmarks, no hand-waving.",
            ],
        },
        hanlu: {
            actionLabelZh: "寒露立檐看深秋红枫",
            actionLabelEn: "Watch deep crimson leaves in Cold Dew",
            messagesZh: [
                "寒露风冷得够干脆，红枫越冻越艳，跟我这身黑金哥特装扮绝配。",
                "冷风吹不灭手感，热咖啡端稳了，咱们把核心压测彻底跑透。",
            ],
            messagesEn: [
                "Cold Dew's sharp chill turns the maples vivid crimson, matches my black-and-gold style.",
                "Grab a hot coffee; cold air won't slow our stress tests one bit.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "敲碎霜降枫叶薄冰霜",
            actionLabelEn: "Tap thin frost off maple leaves",
            messagesZh: [
                "霜降落叶都裹了层薄霜，小战斧轻敲一下叮当脆响，秋天的收尾就得这么利落。",
                "别留烂尾到冬天，趁深秋最后一口爽气，把隐患全清零！",
            ],
            messagesEn: [
                "Frost's Descent coats the leaves in crisp rime, one light tap of my axe chimes cleanly.",
                "Leave zero unfinished business for winter; clear every warning before the snow hits!",
            ],
        },
        lidong: {
            actionLabelZh: "立冬挥斧削出硬核雪人",
            actionLabelEn: "Carve a bold winter snowman",
            messagesZh: [
                "立冬初雪？看我拿小战斧给迷你雪人雕个超酷披风，屋檐颜值瞬间拉高！",
                "冬天来了照样火力全开，外头下雪，咱们屏幕里的测试全绿冒热气！",
            ],
            messagesEn: [
                "Start of Winter snow? Watch me carve a dramatic cape onto our mini snowman with my axe!",
                "Snow falls outside while our test suite stays blazing green indoors!",
            ],
        },
        xiaoxue: {
            actionLabelZh: "顶着呆毛接小雪细花",
            actionLabelEn: "Catch Light Snow on ahoge",
            messagesZh: [
                "小雪飘得慢吞吞的，一片雪花精准停在我呆毛尖上，喂，不准偷笑！",
                "微雪安静，正好干脆利落地攻克几个硬核算法，写完一起去吃顿热锅！",
            ],
            messagesEn: [
                "Light Snow landed squarely on the tip of my ahoge, hey, stop laughing!",
                "Quiet snowfall is prime time for cracking tough algorithms, then grabbing hot pot after.",
            ],
        },
        daxue: {
            actionLabelZh: "劈开大雪堆清出畅通路",
            actionLabelEn: "Clear a path through Major Snow",
            messagesZh: [
                "大雪堆这么厚？交给我！黑金战斧开道，三两下给雪人清出一条王者雪道！",
                "风雪再密也挡不住推进节奏，直接把这块硬骨头彻底攻下来吧！",
            ],
            messagesEn: [
                "Snow piled high for Major Snow? Leave it to me, my axe clears a royal path in three swings!",
                "Heavy snow can't stop our momentum, let's conquer this milestone right now!",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至长夜守檐陪你冲关",
            actionLabelEn: "Guard the Winter Solstice night",
            messagesZh: [
                "冬至夜最长，不过有我在屋檐守着，冷清和卡顿全给你挡在门外。",
                "哼，记得去吃碗热腾腾的饺子再继续，饿着肚子写代码可不够酷。",
            ],
            messagesEn: [
                "Winter Solstice brings the longest night, and I'm guarding the eaves against chill and bugs alike.",
                "Go eat some steaming dumplings before pushing on, coding hungry isn't cool at all.",
            ],
        },
    },
    // 8. MiniMax：珊瑚橘短发白贝雷帽小导演少女 + 电影场记板 + 小海螺 + 彩色音符（无兽耳、无尾巴）；元气戏精（清明收起场记板安静留白）
    minimax: {
        xiaohan: {
            actionLabelZh: "打场记板拍小寒雪景",
            actionLabelEn: "Clap slate for Minor Cold snow scene",
            messagesZh: [
                "《小寒初霜》第一场第一镜，Action！给迷你雪人一个暖光特写，氛围感拉满啦！",
                "小海螺贴在耳边能听见寒风呜呜配乐，彩色音符都在冷空气里跳起冬日圆舞曲！",
            ],
            messagesEn: [
                "Minor Cold, Scene 1, Take 1, Action! Pushing in for a cozy close-up on the mini snowman!",
                "My conch shell caught the winter wind score while bright notes dance across the frost.",
            ],
        },
        dahan: {
            actionLabelZh: "用小海螺录大寒风雪声",
            actionLabelEn: "Record Major Cold wind with conch",
            messagesZh: [
                "咔！大寒压轴大戏开拍，白贝雷帽压低点，把岁末风雪收进小海螺作原声带！",
                "最冷的一场戏演完就切春天转场啦，今天咱们把结尾镜次拍得漂亮收官！",
            ],
            messagesEn: [
                "Cut! Recording Major Cold's winter finale straight into my conch shell as ambient audio!",
                "Right after winter's grand climax comes the spring transition, let's nail the closing shot!",
            ],
        },
        lichun: {
            actionLabelZh: "打板开拍立春樱花特写",
            actionLabelEn: "Clap slate for Start of Spring cut",
            messagesZh: [
                "啪！《立春新篇》开机大吉，风铃叮当一响，樱花瓣慢镜头飘过，完美一条过！",
                "彩色音符跟着东风飞起来啦，小海螺也吹响了新一季创作的开场号角！",
            ],
            messagesEn: [
                "Clap! Start of Spring rolls cameras, slow-motion sakura petals and wind chimes, nailed in one take!",
                "Colorful notes lift on the east wind as my conch sounds the opening fanfare of a new season!",
            ],
        },
        yushui: {
            actionLabelZh: "举小海螺采雨水白噪音",
            actionLabelEn: "Capture Rain Water Foley with conch",
            messagesZh: [
                "嘘，收音中！雨水敲打风铃的滴答声被小海螺录得超清澈，绝佳写码白噪音！",
                "白贝雷帽稍微歪一下挡雨丝，细腻的雨水镜头最适合铺陈今天的好创意。",
            ],
            messagesEn: [
                "Shh, rolling sound! My conch shell captured crystal-clear Rain Water chimes for focus Foley!",
                "Tilting my white beret against the drizzle, a soft rainy montage for crafting great ideas.",
            ],
        },
        jingzhe: {
            actionLabelZh: "惊蛰雷响燃情打板开拍",
            actionLabelEn: "Clap board on spring thunder cue",
            messagesZh: [
                "轰隆，天然音效太给力啦！场记板啪地一合，惊蛰热血高燃片段正式 Action！",
                "音符全员起飞！卡壳的剧情今天直接迎来大反转，一路高歌推进吧！",
            ],
            messagesEn: [
                "Boom, what a natural sound cue! Clapperboard snaps shut, Awakening of Insects is live, Action!",
                "Music notes soaring, time for a dramatic plot twist that clears every blocker!",
            ],
        },
        chunfen: {
            actionLabelZh: "调好春分黄金构图拍风铃",
            actionLabelEn: "Frame Spring Equinox golden light",
            messagesZh: [
                "春分的光比简直是摄影师梦中情光！风铃、花瓣、蓝天三分构图刚刚好，咔嚓！",
                "昼夜对半开，镜头节奏也松弛有度，陪你舒舒服服剪出丝滑交互体验。",
            ],
            messagesEn: [
                "Spring Equinox lighting is a cinematographer's dream, rule-of-thirds petals and chimes, perfect!",
                "Balanced daylight, effortless pacing, let's craft an ultra-smooth flow today.",
            ],
        },
        qingming: {
            actionLabelZh: "收起场记板静留清明空镜",
            actionLabelEn: "Set slate aside for a quiet Qingming frame",
            messagesZh: [
                "清明时节，我轻轻合上场记板不再喊停，只安静留下一段细雨青柳与纸鸢的长镜头。",
                "小海螺静静听着风声雨声，不必多言，愿今日清朗宁和、心绪安宁。",
            ],
            messagesEn: [
                "For Qingming, I quietly lower the clapperboard and leave a still, unspoken shot of willow rain and kite.",
                "My conch listens softly to wind and rain, wishing you calm clarity and gentle peace today.",
            ],
        },
        guyu: {
            actionLabelZh: "谷雨慢镜拍摄落樱谢幕",
            actionLabelEn: "Film Grain Rain spring curtain call",
            messagesZh: [
                "谷雨拍下春天最后的慢动作花雨，配一段轻快彩色音符，春之篇完美杀青！",
                "小海螺里存满了雨润新芽的清音，把这一季的好点子统统剪辑成精品交付吧。",
            ],
            messagesEn: [
                "Grain Rain wraps our spring chapter with slow-motion petals and a gentle musical motif!",
                "Conch audio full of fresh spring rain, time to edit our best ideas into a polished cut.",
            ],
        },
        lixia: {
            actionLabelZh: "拍立夏冰镇西瓜清爽广告",
            actionLabelEn: "Shoot crisp Start of Summer melon ad",
            messagesZh: [
                "啪！《立夏冰瓜》清爽开拍！红瓤黑籽配夏日光斑，这质感直接电影级！",
                "彩色音符切换夏日轻快 BGM，咬一口冰瓜，灵感咔咔往外冒！",
            ],
            messagesEn: [
                "Action! Rolling a summer commercial for chilled watermelon, cinematic sparkle on every slice!",
                "Bright summer soundtrack queued up; one crisp bite gets the creative reels spinning!",
            ],
        },
        xiaoman: {
            actionLabelZh: "用海螺收小满夏夜虫鸣",
            actionLabelEn: "Capture Grain Buds evening chorus",
            messagesZh: [
                "小满初夏夜风带着甜味，小海螺录进夏萤振翅和清风声，听着写代码超带感！",
                "好导演懂得留三分想象空间，小满未满，恰是最让人期待的黄金节奏。",
            ],
            messagesEn: [
                "My conch shell caught the sweet Grain Buds breeze and glowing dusk chorus for your desk!",
                "Every great director loves subtle headroom, leaving space makes the next scene shine.",
            ],
        },
        mangzhong: {
            actionLabelZh: "芒种快剪推进高能片场",
            actionLabelEn: "Fast-cut Grain in Ear production",
            messagesZh: [
                "芒种片场节奏拉满！场记板连打三下，一口冰瓜提神，多轨并行一次剪到位！",
                "各部门准备就绪，测试、构建、交付无缝转场，咱们今天高效杀青！",
            ],
            messagesEn: [
                "Grain in Ear runs like a lively studio set, grab cold melon and cut cleanly across every track!",
                "All departments ready: build, test, and ship in one seamless montage!",
            ],
        },
        xiazhi: {
            actionLabelZh: "拍夏至漫长金色夕阳",
            actionLabelEn: "Capture Summer Solstice golden hour",
            messagesZh: [
                "夏至黄金时段超长待机！场记板一亮，把晚霞、冰西瓜和满檐萤火一镜到底拍下来！",
                "白天长、灵感足，白贝雷帽配盛夏光影，今天肯定能产出王牌作品！",
            ],
            messagesEn: [
                "Summer Solstice stretches golden hour out, shooting sunset, chilled melon, and fireflies in one oner!",
                "Extra daylight means extra creative spark; let's make today's build a showstopper!",
            ],
        },
        xiaoshu: {
            actionLabelZh: "海螺吹海风为小暑降温",
            actionLabelEn: "Play ocean breeze on conch in Minor Heat",
            messagesZh: [
                "小暑片场太晒啦！快听小海螺里的清凉海浪声，再配冰镇西瓜，瞬间降十度！",
                "彩色音符轻轻飘过屋檐降温，稳住导演席，酷暑里也能拍出清透好代码！",
            ],
            messagesEn: [
                "Minor Heat is baking the set, listen to ocean waves from my conch shell with cold melon!",
                "Cool melodies drift overhead; steady direction keeps our code crisp even in summer heat.",
            ],
        },
        dashu: {
            actionLabelZh: "大暑片场切瓜降暑喊卡",
            actionLabelEn: "Call a cool melon break in Major Heat",
            messagesZh: [
                "咔！大暑高温中场休息两分钟！剧组全员先吃冰西瓜，喝足凉水再开机！",
                "把暑气挡在镜头外，彩色音符替你吹来海风，剩下的硬戏咱们一条就过！",
            ],
            messagesEn: [
                "Cut! Two-minute Major Heat crew break, ice-cold watermelon all around before the next take!",
                "Keeping the heat out of frame while upbeat notes carry us cleanly through the final scene.",
            ],
        },
        liqiu: {
            actionLabelZh: "立秋打板切入秋日滤镜",
            actionLabelEn: "Switch to warm Start of Autumn lens",
            messagesZh: [
                "啪！《立秋序曲》换上温暖琥珀胶片滤镜，第一片红枫正好稳稳飘进取景框！",
                "小海螺听见秋风清脆拂过屋檐，新季度剧本已经翻开，准备大展身手啦！",
            ],
            messagesEn: [
                "Clap! Swapping to warm amber film grain for Start of Autumn as the first maple drifts into frame!",
                "Autumn wind hums through my conch shell, a brand-new season script is open!",
            ],
        },
        chushu: {
            actionLabelZh: "拍处暑落叶纷飞大特写",
            actionLabelEn: "Film swirling End of Heat leaves",
            messagesZh: [
                "处暑风起叶落，给沙沙红枫堆来个 120 帧升格镜头，每片叶子都在发光呀！",
                "暑热散场、画质拉满，今天做功能打磨肯定帧帧丝滑无掉帧！",
            ],
            messagesEn: [
                "End of Heat! Shooting the rustling maple pile in 120fps slow-mo, every leaf gleams!",
                "Summer haze clears out; every interaction we polish today will feel silky smooth.",
            ],
        },
        bailu: {
            actionLabelZh: "特写白露晨珠配轻音符",
            actionLabelEn: "Macro-shoot White Dew with soft notes",
            messagesZh: [
                "微距镜头对焦白露露珠，叮！配上一串清亮高音符，清透感直接拉满！",
                "早晚凉啦，导演提醒你加件薄衫，咱们趁着清朗晨光把关键场景敲定。",
            ],
            messagesEn: [
                "Macro lens locked onto White Dew droplets, paired with sparkling chimes for pure clarity!",
                "Director's note: grab a light jacket for the crisp morning while we nail today's scene.",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分双机位定格金秋屋檐",
            actionLabelEn: "Capture balanced Autumn Equinox frame",
            messagesZh: [
                "秋分光影对称得像教科书分镜！红枫与金银杏双主角同框，太治愈了！",
                "小海螺轻轻和着秋风打节拍，劳逸平衡才能一直拍出惊艳好戏哟。",
            ],
            messagesEn: [
                "Autumn Equinox light is textbook symmetry, crimson maples and golden ginkgo sharing the spotlight!",
                "Conch shell keeps an easy rhythm; balanced pacing makes every release shine.",
            ],
        },
        hanlu: {
            actionLabelZh: "寒露暖光调色拍深红枫",
            actionLabelEn: "Color-grade Cold Dew deep maples",
            messagesZh: [
                "寒露红枫饱和度绝了！不用后期调色直接出片，彩色音符都染上了暖橘色。",
                "秋夜寒凉，泡杯热饮暖暖嗓子，咱们把这场深度调试拍得干脆漂亮！",
            ],
            messagesEn: [
                "Cold Dew's crimson maples need zero color grading, straight out of camera brilliance!",
                "Warm drink in hand for a chilly evening, let's nail this debugging sequence cleanly!",
            ],
        },
        shuangjiang: {
            actionLabelZh: "霜降拍完秋日最终一镜",
            actionLabelEn: "Wrap autumn's Frost's Descent scene",
            messagesZh: [
                "咔！霜降银边红叶定格，秋之章节完美杀青，场记板记下这一季所有高光时刻！",
                "小海螺收起最后一阵沙沙落叶声，马上切入银白冬日片场咯！",
            ],
            messagesEn: [
                "That's a wrap on autumn! Frost's Descent closes the reel with silver-rimmed maples.",
                "Storing the final leaf rustle in my conch, next up, our crisp winter set!",
            ],
        },
        lidong: {
            actionLabelZh: "立冬开机拍摄初雪雪人",
            actionLabelEn: "Roll cameras on Start of Winter snow",
            messagesZh: [
                "啪！《立冬初雪》正式开机！快看迷你雪人戴上红围巾，简直是冬日最佳萌主角！",
                "彩色音符落进雪花里叮咚作响，暖屋片场灯已就位，开始新篇章吧！",
            ],
            messagesEn: [
                "Action! Start of Winter rolls film, our scarfed mini snowman steals every frame!",
                "Music notes chime softly through fresh snow; studio lights are warm for a new chapter!",
            ],
        },
        xiaoxue: {
            actionLabelZh: "拍小雪慢镜头听细雪音",
            actionLabelEn: "Shoot Light Snow slow-motion frame",
            messagesZh: [
                "小雪飘落速度刚好自带浪漫慢镜，小海螺静静收进细碎雪声，温馨极了！",
                "白贝雷帽沾了点小雪星，安静的雪天最适合打磨让人眼前一亮的交互细节。",
            ],
            messagesEn: [
                "Light Snow drifts at natural slow-motion speed while my conch captures soft winter ambience!",
                "Snow speckles my white beret, ideal calm weather for polishing delightful UI details.",
            ],
        },
        daxue: {
            actionLabelZh: "大雪漫天拍史诗冬日全景",
            actionLabelEn: "Film Major Snow widescreen panorama",
            messagesZh: [
                "哇！大雪直接给我们免费搭好史诗级雪景棚！快拉个大远景把满檐积雪全收进来！",
                "音符在漫天雪花里跃动，这氛围下交付的重磅版本一定超有排面！",
            ],
            messagesEn: [
                "Whoa, Major Snow built us a free epic winter soundstage! Pulling wide for the full snowy eaves!",
                "Notes sparkle across the snowfall, shipping a milestone in this mood feels legendary!",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至暖灯拍治愈长夜番外",
            actionLabelEn: "Film cozy Winter Solstice special",
            messagesZh: [
                "冬至特辑开拍，一盏暖灯、一座小雪人、一碗热汤圆，年度最治愈短片诞生！",
                "长夜虽深，好戏永远在下一帧；吃完热乎的，咱们迎着渐长日光继续精彩！",
            ],
            messagesEn: [
                "Rolling our Winter Solstice special, one warm lamp, a little snowman, and steaming dumplings!",
                "The longest night turns toward brighter mornings; warm up and get ready for the next reel!",
            ],
        },
    },
    // 9. Kimi：银白长发蕾丝发带月光少女 + 金色星辰与音符（无兽耳、无尾巴）；清澈温柔、静谧长思
    kimi: {
        xiaohan: {
            actionLabelZh: "拨响小寒星辰音符赏雪",
            actionLabelEn: "Pluck starry notes in Minor Cold",
            messagesZh: [
                "小寒夜色如水，银发沾着微霜，金色星辰音符在雪人旁轻轻亮起温暖微光。",
                "严寒里万籁俱寂，正是梳理长文与宏大上下文的好时机，我陪你慢慢想透。",
            ],
            messagesEn: [
                "Minor Cold nights feel serene, golden stars and soft notes glow gently beside the snowman.",
                "Winter stillness is made for deep, long-horizon thought; I'll stay right here with you.",
            ],
        },
        dahan: {
            actionLabelZh: "以星辉月音抚平大寒凛风",
            actionLabelEn: "Soothe Major Cold chill with starlight",
            messagesZh: [
                "大寒风雪最清冽，指尖轻拨一缕金色音符，落雪便像月光一样安静温柔下来。",
                "漫长冬程将尽，把一整年的脉络稳稳整理清晰，春风很快就会扣响窗棂。",
            ],
            messagesEn: [
                "Major Cold winds soften as a single golden note drifts through the moonlight snow.",
                "Winter nears its gentle close, let's weave every long thread cleanly before spring knocks.",
            ],
        },
        lichun: {
            actionLabelZh: "以星音和鸣立春樱风铃",
            actionLabelEn: "Harmonize starry notes with spring chime",
            messagesZh: [
                "立春东风吹响樱花风铃，金色音符悄悄和了一段清澈旋律，新岁就此展开。",
                "冰霜初融、万象澄明，愿你今年读过的每一页资料都化作清亮洞察。",
            ],
            messagesEn: [
                "Start of Spring rings the sakura chime, and my golden notes weave a quiet harmony around it.",
                "Frost melts into clear air, may every deep read this year spark lucid insight.",
            ],
        },
        yushui: {
            actionLabelZh: "听雨水与金色音符共鸣",
            actionLabelEn: "Hear Rain Water echo golden notes",
            messagesZh: [
                "雨水顺着檐角轻轻滑落，每一滴雨声都像落在五线谱上的柔和休止符。",
                "雨润无声，思绪绵长，不急不躁地把整段复杂脉络娓娓理清吧。",
            ],
            messagesEn: [
                "Rain Water glides down the eaves like gentle rests along a moonlit musical staff.",
                "Quiet rain stretches concentration, no rush, let's trace the full story with care.",
            ],
        },
        jingzhe: {
            actionLabelZh: "星光音符随惊蛰春雷跃动",
            actionLabelEn: "Let golden stars rise at thunder",
            messagesZh: [
                "惊蛰春雷轻震屋檐，几枚金色小星芒跃上枝头，将沉睡的灵感一一点亮。",
                "万物舒展苏醒的节气，把尘封已久的构想重新翻开，或许正有意外新解。",
            ],
            messagesEn: [
                "Awakening of Insects sends golden stars leaping upward to wake every quiet idea.",
                "Revisit those shelved thoughts today, fresh spring clarity may reveal a cleaner answer.",
            ],
        },
        chunfen: {
            actionLabelZh: "在春分月光与日光间漫步",
            actionLabelEn: "Walk in balanced Spring Equinox light",
            messagesZh: [
                "春分白昼与月夜各占一半，银白长发在清风里轻扬，风铃声清澈绵长。",
                "不疾不徐、恰到好处的平衡感，最适合反复斟酌关键结论与方案细节。",
            ],
            messagesEn: [
                "Spring Equinox shares the sky evenly between sun and moon as my silver hair catches the breeze.",
                "Unhurried balance makes weighing subtle conclusions feel remarkably serene.",
            ],
        },
        qingming: {
            actionLabelZh: "轻抚星光静看清明纸鸢",
            actionLabelEn: "Watch Qingming kite under quiet light",
            messagesZh: [
                "清明细雨清润，金色音符敛去声响，只静静伴着青柳纸鸢飞入澄明春空。",
                "寄怀远方、安守当下，愿这方安静的屋檐给你片刻温柔平和的呼吸。",
            ],
            messagesEn: [
                "In soft Qingming rain, my golden notes hush as the swallow kite rises into pale spring air.",
                "Honoring quiet memory and present calm, may today bring gentle peace of mind.",
            ],
        },
        guyu: {
            actionLabelZh: "伴谷雨细雨拨响星琴音",
            actionLabelEn: "Play quiet notes through Grain Rain",
            messagesZh: [
                "谷雨茶香袅袅，雨丝织成银白幕帘，星辰音符落在风铃旁轻轻回响。",
                "春天将尽却余韵悠长，趁这阵温润静谧，把长远设计沉淀成清晰文档吧。",
            ],
            messagesEn: [
                "Grain Rain hangs like a silver veil while starry notes linger softly near the chime.",
                "Spring's gentle epilogue is wonderful for turning deep thinking into lasting documentation.",
            ],
        },
        lixia: {
            actionLabelZh: "月光星屑轻落立夏西瓜",
            actionLabelEn: "Dust Start of Summer melon with stars",
            messagesZh: [
                "立夏夜风清甜，切开冰镇西瓜，金色星辰倒映在清凉瓜汁里，格外温柔。",
                "初夏白昼渐长，但静谧的星夜始终留在这里，陪你沉心走完每一段长路。",
            ],
            messagesEn: [
                "Start of Summer evenings turn sweet, golden stars glint softly beside chilled watermelon.",
                "Even as days grow longer, quiet moonlit focus stays right here beside your work.",
            ],
        },
        xiaoman: {
            actionLabelZh: "在小满夏夜听萤火和声",
            actionLabelEn: "Listen to Grain Buds firefly choir",
            messagesZh: [
                "小满时节萤光初现，和我的金色星芒轻轻呼应，夏夜像一首温柔的小夜曲。",
                "满而不溢的智慧最耐寻味，留一点静思的缝隙，往往能发现更优雅的解法。",
            ],
            messagesEn: [
                "Early fireflies answer my golden stars across the eaves like a quiet summer nocturne.",
                "Leaving room to reflect often reveals a simpler, more graceful path.",
            ],
        },
        mangzhong: {
            actionLabelZh: "以清柔音符抚平芒种匆忙",
            actionLabelEn: "Ease Grain in Ear rush with soft notes",
            messagesZh: [
                "芒种忙碌喧嚣时，我用一串清澈音符为你隔出安静结界，尝口冰瓜慢慢理顺。",
                "心绪不乱，千头万绪也能如星轨般井然有序地逐一落定。",
            ],
            messagesEn: [
                "When Grain in Ear feels hurried, a quiet ribbon of notes carves out calm space for you.",
                "With an unhurried mind, even a hundred threads align like stars on a chart.",
            ],
        },
        xiazhi: {
            actionLabelZh: "守候夏至迟来的星月夜",
            actionLabelEn: "Await the late Solstice moonlight",
            messagesZh: [
                "夏至白昼漫长，直到暮色落下，银月与金色星辰终于漫过屋檐，凉风习习。",
                "盛夏之夜清朗明澈，伴着萤光和冰瓜清甜，把思考延伸到更远处吧。",
            ],
            messagesEn: [
                "After Summer Solstice's endless afternoon, silver moonlight and cool breezes finally grace the roof.",
                "Under clear summer stars, let your curiosity wander freely without hurry.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "送一缕月色微凉解小暑",
            actionLabelEn: "Bring moonlit cool to Minor Heat",
            messagesZh: [
                "小暑白日闷热，还好月光与银发自带一分清凉气韵，配口冰镇西瓜格外舒心。",
                "金色音符轻叩屋檐，替你吹散浮躁，让漫长排查也能保持清澈耐心。",
            ],
            messagesEn: [
                "Minor Heat lingers after sunset, yet silver moonlight and chilled melon keep the eaves cool.",
                "Soft golden notes calm the pace so even long investigations feel clear and steady.",
            ],
        },
        dashu: {
            actionLabelZh: "月华星音陪你静度大暑",
            actionLabelEn: "Keep moonlit calm in Major Heat",
            messagesZh: [
                "大暑热意最浓，我把星辰调成静谧冷月光，陪你在瓜荫下安静呼吸、从容思考。",
                "暑气终会随夜露退去，稳住清澈节奏，再复杂的文档与代码也能一览无余。",
            ],
            messagesEn: [
                "At Major Heat's height, cool silver moonlight rests over the eaves while you think cleanly.",
                "Heat fades with evening dew; calm clarity lets you read through any complexity with ease.",
            ],
        },
        liqiu: {
            actionLabelZh: "接住立秋掠过月光的枫叶",
            actionLabelEn: "Catch a moonlit first maple leaf",
            messagesZh: [
                "立秋夜凉如水，一片红枫穿过金色音符轻轻落地，秋天的第一句序诗写好啦。",
                "秋意清朗最衬长思，今天适合回溯全局上下文，把零散线索串成完整答案。",
            ],
            messagesEn: [
                "Start of Autumn brings cool moonlit air, a crimson leaf drifts through golden notes like a first verse.",
                "Crisp autumn clarity loves long context; perfect for uniting scattered clues into one whole.",
            ],
        },
        chushu: {
            actionLabelZh: "听处暑秋风翻动落叶页",
            actionLabelEn: "Hear End of Heat wind turn leaf pages",
            messagesZh: [
                "处暑出暑，秋风翻动红枫叶堆，沙沙声像轻轻翻阅一本装帧精美的书卷。",
                "清爽的秋空毫无遮挡，思路也随之舒展通达，慢慢把难题解得漂亮吧。",
            ],
            messagesEn: [
                "End of Heat breezes rustle the maple pile like gently turning pages in a cherished book.",
                "Open autumn skies bring wide perspective, let every knot untangle gracefully.",
            ],
        },
        bailu: {
            actionLabelZh: "白露月光点亮枫叶银珠",
            actionLabelEn: "Illuminate White Dew with moonlight",
            messagesZh: [
                "露从今夜白，月是故乡明。白露珠在月光下泛着银辉，与我的发带微光相映。",
                "秋露渐冷，伏案长思时别忘了披件外衣，端杯温水润润喉。",
            ],
            messagesEn: [
                "White Dew pearls shimmer like silver beneath the moon, matching the gleam of my lace ribbon.",
                "Autumn dew turns cool, drape a warm layer over your shoulders during long reading sessions.",
            ],
        },
        qiufen: {
            actionLabelZh: "在秋分清辉下奏响星音",
            actionLabelEn: "Play starry notes under equinox moon",
            messagesZh: [
                "秋分月色分外清朗，金色星辰音符随红枫轻旋，静谧而有力量。",
                "昼夜均分、明暗相宜，愿你今天的构思既深远透彻又简洁动人。",
            ],
            messagesEn: [
                "Autumn Equinox moonlight shines crystal clear as golden notes turn softly with the maples.",
                "May today's work feel both deeply reasoned and effortlessly graceful.",
            ],
        },
        hanlu: {
            actionLabelZh: "伴寒露星月静赏深秋枫",
            actionLabelEn: "Admire Cold Dew maples in starlight",
            messagesZh: [
                "寒露夜气清冷，满檐深红落叶在星辉下泛着柔和光泽，温柔安抚着疲惫思绪。",
                "深秋宜沉淀，不必赶路，把每一处细微逻辑推敲到令自己心安为止。",
            ],
            messagesEn: [
                "Cold Dew cools the roof while starlight softens every deep crimson leaf into quiet comfort.",
                "Take your time refining each subtle branch until the whole design feels unmistakably right.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "以星辉轻拂霜降银边叶",
            actionLabelEn: "Brush frosted leaves with starlight",
            messagesZh: [
                "霜降清霜与银白长发相映成画，红枫落尽前留下最静美的一段金色旋律。",
                "秋章将合，把宝贵的上下文与经验仔细整理妥当，从容迎来纯净冬雪。",
            ],
            messagesEn: [
                "Frost's Descent mirrors my silver hair in pale rime as autumn closes on a gentle golden chord.",
                "Archive the season's insights cleanly so winter begins on a calm, uncluttered page.",
            ],
        },
        lidong: {
            actionLabelZh: "月光伴初雪轻落迷你雪人",
            actionLabelEn: "Watch moonlit first winter snow",
            messagesZh: [
                "立冬初雪悄然降临，月色照在雪人圆滚滚的肩头，金色星芒像暖融融的小萤火。",
                "冬夜安静深长，正适合泡杯热茶，与我一同沉浸在长程推演里。",
            ],
            messagesEn: [
                "Start of Winter brings silent snow under silver moonlight, warmed by tiny floating gold stars.",
                "Quiet winter evenings are made for warm tea and deep, uninterrupted exploration.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "听小雪无声落上星辰谱",
            actionLabelEn: "Listen to silent Light Snow fall",
            messagesZh: [
                "小雪无声，却在寂静里奏出最柔的冬日乐章；金色音符轻轻托住几片晶莹雪花。",
                "雪意微寒、灯火可亲，有任何漫长难解的疑问，都可以安心慢慢讲给我听。",
            ],
            messagesEn: [
                "Light Snow falls without a sound yet composes winter's softest melody on my golden notes.",
                "Cozy lamplight indoors, bring even your longest, thorniest questions whenever you're ready.",
            ],
        },
        daxue: {
            actionLabelZh: "银发星辉共赏大雪静夜",
            actionLabelEn: "Enjoy serene Major Snow night",
            messagesZh: [
                "大雪覆檐，整个世界都变得洁净纯粹，金色星辰在白雪间闪烁着温柔指引。",
                "风雪漫天更显室内灯火珍贵，愿这份静谧陪伴让你的每一段思路澄明如月。",
            ],
            messagesEn: [
                "Major Snow hushes the world in pure white while golden stars glow softly along the eaves.",
                "Outside the snow drifts deep; inside, may every thought stay as lucid as moonlight.",
            ],
        },
        dongzhi: {
            actionLabelZh: "在冬至最长月夜为你点星",
            actionLabelEn: "Light stars through Winter Solstice",
            messagesZh: [
                "冬至是一年里月光与星辰陪伴最久的一夜，我把最温暖的金色音符都留给了你。",
                "长夜过后便是微阳初生，记得吃碗热食早些歇息，明晨会有更长的新光。",
            ],
            messagesEn: [
                "Winter Solstice offers the longest moonlit night, I saved my warmest golden notes right here for you.",
                "Past midnight the sun turns homeward; eat something warm and rest gently tonight.",
            ],
        },
    },
    // 10. Hunyuan：墨黑长发金簪红围巾少女 + 戴红围巾呆萌小企鹅伙伴（无兽耳、无尾巴）；沉稳暖心、怕冷护围巾、贴贴企鹅
    hunyuan: {
        xiaohan: {
            actionLabelZh: "和小企鹅裹紧红围巾堆雪",
            actionLabelEn: "Bundle scarves & build snow with Penguin",
            messagesZh: [
                "小寒来啦！我把红围巾系紧两圈，小企鹅却兴奋得拍着小翅膀围着雪人直转圈～",
                "外面寒风刺骨，看小企鹅那副开心样儿我都暖和不少，你也别忘多穿点呀。",
            ],
            messagesEn: [
                "Minor Cold is here! I wrapped my red scarf twice while little Penguin flaps joyfully around the snowman!",
                "Biting wind outside, warm hearts inside, seeing Penguin this happy keeps the chill away.",
            ],
        },
        dahan: {
            actionLabelZh: "小企鹅摇摆巡逻大寒雪檐",
            actionLabelEn: "Penguin waddles across Major Cold snow",
            messagesZh: [
                "大寒可是小企鹅最爱的主场！它摇摇晃晃帮雪人理好同款红围巾，呆萌得不行。",
                "最冷的岁末咱们稳稳当当扛过去，脚踏实地把任务收口，暖暖和和迎新春。",
            ],
            messagesEn: [
                "Major Cold is Penguin's favorite weather, it waddled right over to straighten the snowman's matching red scarf!",
                "Steady, grounded steps carry us cleanly through winter's coldest turn.",
            ],
        },
        lichun: {
            actionLabelZh: "和小企鹅听立春樱风铃",
            actionLabelEn: "Listen to spring chime with Penguin",
            messagesZh: [
                "立春冰雪初融，小企鹅舍不得冬天还有点呆呆的，不过听见风铃清响立刻又精神啦。",
                "春风拂动红围巾，新岁启程，我们一步一个脚印把今年的目标稳稳走实。",
            ],
            messagesEn: [
                "Start of Spring thaws the frost, Penguin looked wistful for a second until the sakura chime perked it right up!",
                "Spring breeze lifts my red scarf; let's build this new year one steady step at a time.",
            ],
        },
        yushui: {
            actionLabelZh: "替小企鹅挡雨水听春声",
            actionLabelEn: "Shelter Penguin from Rain Water",
            messagesZh: [
                "雨水落下来啦，虽然小企鹅羽毛防水，我还是替它挡在檐下一起听春雨滴答。",
                "春雨细润、浮躁尽去，沉下心来夯实基础代码，后面怎么扩展都安心。",
            ],
            messagesEn: [
                "Even though Penguin is waterproof, we're tucking under the eaves together for Rain Water.",
                "Gentle spring rain favors solid foundations, get the core right and everything ahead feels calm.",
            ],
        },
        jingzhe: {
            actionLabelZh: "春雷一响抱稳呆萌小企鹅",
            actionLabelEn: "Steady Penguin at spring thunder",
            messagesZh: [
                "惊蛰春雷轰隆一声，小企鹅吓得啪嗒扑进我红围巾里，探出圆脑袋偷偷瞄风铃呢。",
                "雷声唤醒万象，把攒了好久的硬任务也趁这股实干劲头稳稳推进吧。",
            ],
            messagesEn: [
                "First spring thunder sent Penguin diving straight into my red scarf, peeking shyly at the chime!",
                "Awakening of Insects brings practical momentum, let's steadily move those big tasks forward.",
            ],
        },
        chunfen: {
            actionLabelZh: "和小企鹅晒春分暖阳",
            actionLabelEn: "Bask in Spring Equinox sun with Penguin",
            messagesZh: [
                "春分太阳暖洋洋的，我把红围巾松了松，小企鹅正歪着头数落在地上的樱花瓣。",
                "昼夜均等、步履从容，稳健扎实的节奏比一时急躁走得更远呢。",
            ],
            messagesEn: [
                "Warm Spring Equinox sun lets me loosen my red scarf while Penguin counts drifting petals.",
                "Balanced, dependable pacing always goes farther than rushing.",
            ],
        },
        qingming: {
            actionLabelZh: "和小企鹅静立看清明纸鸢",
            actionLabelEn: "Watch Qingming kite quietly with Penguin",
            messagesZh: [
                "清明细雨柔和，我和小企鹅安安静静站在屋檐旁，目送青柳纸鸢随微风缓缓升高。",
                "微寒春雨里系好暖红围巾，愿你今日心安意定，一切从容平顺。",
            ],
            messagesEn: [
                "In gentle Qingming drizzle, Penguin and I stand quietly watching the swallow kite climb.",
                "Keeping my scarf snug against the cool spring rain, wishing you steady calm today.",
            ],
        },
        guyu: {
            actionLabelZh: "伴谷雨新茶和小企鹅小憩",
            actionLabelEn: "Rest with warm tea & Penguin in Grain Rain",
            messagesZh: [
                "谷雨丝丝润万物，泡一壶暖热春茶，小企鹅乖乖靠在我脚边打了个小盹。",
                "春末播种不负光阴，把每个测试用例写扎实，交付时才能底气十足。",
            ],
            messagesEn: [
                "Steeping warm Grain Rain tea while little Penguin naps peacefully right beside my shoes.",
                "Solid tests planted now mean rock-solid confidence when it's time to ship.",
            ],
        },
        lixia: {
            actionLabelZh: "给小企鹅抱块立夏冰西瓜",
            actionLabelEn: "Share chilled summer melon with Penguin",
            messagesZh: [
                "立夏转暖，小企鹅最怕热啦！赶紧抱来一块冰镇西瓜，它贴着瓜皮舒服得眯起眼。",
                "我也把厚围巾换成轻薄红丝带，陪你清清爽爽开启夏日开发节奏。",
            ],
            messagesEn: [
                "Start of Summer warms up fast, Penguin pressed happily against the chilled watermelon to stay cool!",
                "Swapping to a lighter red ribbon while we settle into a crisp summer workflow.",
            ],
        },
        xiaoman: {
            actionLabelZh: "和小企鹅享小满西瓜清凉",
            actionLabelEn: "Cool down with Penguin at Grain Buds",
            messagesZh: [
                "小满风暖，小企鹅守着冰瓜不肯走，顺便给你留了一块籽最少的甜瓜心。",
                "踏实前进到恰到好处的火候，不贪多求快，每一步都走得稳稳当当。",
            ],
            messagesEn: [
                "Penguin stood guard over the watermelon and saved the sweetest seedless center slice for you.",
                "Measured, dependable progress always pays off cleanly.",
            ],
        },
        mangzhong: {
            actionLabelZh: "小企鹅拍翅助阵芒种收官",
            actionLabelEn: "Penguin cheers on Grain in Ear work",
            messagesZh: [
                "芒种忙起来也别忘按时吃饭呀！先来两口冰西瓜补充水分，小企鹅拍着小翅膀给你加油！",
                "越是繁忙越需要沉稳兜底，交给我们把每项细节核验妥帖再发布。",
            ],
            messagesEn: [
                "Don't skip meals during busy Grain in Ear! Penguin flaps both flippers cheering you on over cold melon.",
                "When schedules get tight, calm verification keeps every release rock-solid.",
            ],
        },
        xiazhi: {
            actionLabelZh: "夏至给小企鹅扇风守瓜荫",
            actionLabelEn: "Keep Penguin cool on Summer Solstice",
            messagesZh: [
                "夏至太阳真足，小企鹅贴着冰镇西瓜一动不动，活像一块自带红围巾的冰凉糯米团。",
                "入夜凉风起、萤火闪，喝杯冰饮歇会儿，晚上写起代码来格外顺心。",
            ],
            messagesEn: [
                "Summer Solstice sun is bright, Penguin is hugging the chilled melon like a cool little rice ball in a red scarf!",
                "Evening breeze and fireflies arrive soon; sip something cold and work comfortably.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "和小企鹅抱冰瓜躲小暑",
            actionLabelEn: "Beat Minor Heat beside cold melon",
            messagesZh: [
                "小暑暑气上来了，我赶紧把冰镇西瓜推到小企鹅怀里，两张脸一起凑过去吹凉气～",
                "天热容易疲惫，记得每小时起来伸展一下，我们稳扎稳打不着急。",
            ],
            messagesEn: [
                "Minor Heat rolls in, so Penguin and I huddle right beside the chilled watermelon for cool air!",
                "Take a quick stretch every hour in the heat, steady craftsmanship never needs rushing.",
            ],
        },
        dashu: {
            actionLabelZh: "帮小企鹅用冰瓜度大暑",
            actionLabelEn: "Cool Penguin through Major Heat",
            messagesZh: [
                "大暑酷热难耐，小企鹅把脑袋靠在冰西瓜上叹气，我一边替它扇风一边守着你写代码。",
                "撑过最热的伏天就见秋凉，沉住气，手头这份硬核任务一定能稳稳落地。",
            ],
            messagesEn: [
                "Major Heat is tough on a penguin, it's resting its chin on the cold melon while I fan us both.",
                "Hold steady through peak heat; cool autumn air and clean results are right ahead.",
            ],
        },
        liqiu: {
            actionLabelZh: "小企鹅欢喜迎立秋微凉",
            actionLabelEn: "Penguin welcomes Start of Autumn cool",
            messagesZh: [
                "立秋终于降了点温！小企鹅开心地摇摆走过红枫叶，圆滚滚的背影可爱极了。",
                "早晚微凉正好重新系好暖红围巾，秋高气爽，一起来收获这一季的新成果吧。",
            ],
            messagesEn: [
                "Start of Autumn finally cools things down, Penguin waddles happily through the first maple leaves!",
                "Time to retie my warm red scarf as crisp autumn productivity kicks in.",
            ],
        },
        chushu: {
            actionLabelZh: "和小企鹅踩沙沙处暑红叶",
            actionLabelEn: "Waddle through End of Heat leaves",
            messagesZh: [
                "处暑出暑，小企鹅踩在红枫叶堆上啪嗒啪嗒响，还叼起一片红叶摆在我鞋边。",
                "暑闷退去、神清气爽，把积攒的小细节逐一打理妥当，整个人都舒坦。",
            ],
            messagesEn: [
                "End of Heat! Penguin waddles loudly across the maple leaves and lays a crimson one at my feet.",
                "With summer mugginess gone, tidying every small detail feels wonderfully satisfying.",
            ],
        },
        bailu: {
            actionLabelZh: "白露提醒你和小企鹅保暖",
            actionLabelEn: "Keep warm with Penguin at White Dew",
            messagesZh: [
                "白露秋风渐凉，我重新系紧红围巾，也帮小企鹅把它的迷你红围巾整理平整。",
                "俗话说白露身不露，记得添件暖衣，写代码时别让手腕受凉呀。",
            ],
            messagesEn: [
                "White Dew chills the breeze, snugging up my red scarf and straightening Penguin's matching mini scarf.",
                "Bundle up as mornings cool; warm hands write steadier code.",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分红叶堆里和小企鹅贴贴",
            actionLabelEn: "Cozy up with Penguin in equinox leaves",
            messagesZh: [
                "秋分阳光暖而不燥，红枫配红围巾特别衬景，小企鹅靠在我腿边安心晒着秋阳。",
                "节奏稳、心态暖，把复杂工程拆成一步步可验证的小目标最踏实。",
            ],
            messagesEn: [
                "Mild Autumn Equinox sun matches our red scarves to the crimson maples while Penguin leans in happily.",
                "Warm focus and bite-sized verified steps make complex engineering feel reassuringly calm.",
            ],
        },
        hanlu: {
            actionLabelZh: "寒露暖围巾陪小企鹅赏枫",
            actionLabelEn: "Admire Cold Dew maples in warm scarves",
            messagesZh: [
                "寒露露冷风紧，还好我和小企鹅都自带红围巾，看满檐深红落叶一点也不怕冷。",
                "深秋宜温补宜蓄力，喝口热水暖暖身子，咱们稳稳把剩余缺陷一网打尽。",
            ],
            messagesEn: [
                "Cold Dew sharpens the air, yet Penguin and I stay snug in matching red scarves beside the maples.",
                "Sip hot water and keep cozy while we sweep up the last few edge cases.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "小企鹅期待霜降后初雪",
            actionLabelEn: "Penguin awaits snow at Frost's Descent",
            messagesZh: [
                "霜降落霜啦！小企鹅闻到冬天的气息，激动地拍打小翅膀，恨不得明天就下雪！",
                "深秋收尾讲求万无一失，我们再仔仔细细核对一遍，安心准备入冬。",
            ],
            messagesEn: [
                "Frost's Descent! Penguin smells winter coming and flaps excitedly, hoping snow arrives tomorrow!",
                "Autumn wraps up cleanly with one thorough double-check before winter begins.",
            ],
        },
        lidong: {
            actionLabelZh: "小企鹅在立冬雪地滑肚子",
            actionLabelEn: "Penguin belly-slides on winter snow",
            messagesZh: [
                "立冬下雪咯！小企鹅嗖地一下在屋檐雪堆滑了段肚子，稳稳刹停在迷你雪人面前！",
                "我也把暖红围巾裹得严严实实，陪你热腾腾地开启冬日新里程碑。",
            ],
            messagesEn: [
                "Start of Winter snow! Penguin zipped right into a belly-slide and braked cleanly at the snowman!",
                "Red scarf wrapped snug, ready to kick off winter's milestones warm and steady.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "和小企鹅拍拍小雪迷你雪人",
            actionLabelEn: "Pat the Light Snow snowman with Penguin",
            messagesZh: [
                "小雪纷纷落满墨黑长发，小企鹅踮脚想摸我的金簪，结果逗得雪人帽子歪了一点点。",
                "微雪静好，泡杯红枣姜茶暖暖胃，安安心心把今天这段工作做好吧。",
            ],
            messagesEn: [
                "Light Snow dots my dark hair while Penguin reaches playfully up, nudging the snowman's hat askew.",
                "Brew something warm and ginger-spiced, a cozy snowy afternoon for steady craft.",
            ],
        },
        daxue: {
            actionLabelZh: "大雪厚雪堆里小企鹅撒欢",
            actionLabelEn: "Penguin plays happily in Major Snow",
            messagesZh: [
                "大雪纷飞！这厚度让小企鹅乐坏了，围着迷你雪人连转三圈，红围巾飘成小红旗！",
                "外面大雪封门、屋内暖灯长明，不管任务多厚重，有我们踏实托底你尽管放心。",
            ],
            messagesEn: [
                "Major Snow! Penguin is ecstatic, circling the snowman three times with its red scarf fluttering!",
                "Deep snow outside, warm lamplight inside, we've got a dependable safety net under every task.",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至和小企鹅共享热饺子",
            actionLabelEn: "Share warm Solstice comfort with Penguin",
            messagesZh: [
                "冬至大如年！我裹着暖红围巾端来热腾腾的饺子，小企鹅也乖乖守在雪人灯边陪你。",
                "熬过一年里最长的寒夜，往后一天暖过一天，今晚一定好好照顾自己呀。",
            ],
            messagesEn: [
                "Winter Solstice feels like a little New Year, steaming dumplings ready while Penguin guards the snowman's lamp.",
                "Past the longest cold night, warmth returns day by day; take extra good care of yourself tonight.",
            ],
        },
    },
    // 11. Muse：奶油米白大卷发羊驼耳少女 + 蓬松小短尾 + 毛茸茸小白羊驼（非猫，有羊驼耳和小短尾）；软萌呆甜、毛绒治愈、艺术灵感系
    muse: {
        xiaohan: {
            actionLabelZh: "和小白羊驼贴贴绒毛取暖",
            actionLabelEn: "Snuggle fluffy Alpaca in Minor Cold",
            messagesZh: [
                "小寒好冷呀～我抱着毛茸茸的小白羊驼贴贴脸，软绵绵的羊驼绒比暖炉还暖和呢！",
                "雪白霜花配上奶油米白卷发超温柔，我把这组冬日低饱和配色收进灵感本啦。",
            ],
            messagesEn: [
                "Minor Cold is chilly, snuggling my fluffy little white Alpaca feels warmer than a fireplace!",
                "Frost white beside cream curls makes the softest winter palette for my sketchbook.",
            ],
        },
        dahan: {
            actionLabelZh: "和小白羊驼团绵软大寒雪",
            actionLabelEn: "Pat soft Major Cold snow with Alpaca",
            messagesZh: [
                "大寒积雪摸起来像刚洗好的羊驼绒！小白羊驼凑过去蹭蹭雪人，差点分不清谁更蓬松～",
                "寒冬最后一段慢悠悠走完就好，我摇摇小短尾，给你输送软乎乎的创作灵感！",
            ],
            messagesEn: [
                "Major Cold snow feels just like fresh alpaca fleece, little Alpaca nuzzled the snowman and blended right in!",
                "No hurry through winter's last chill; sending fluffy creative inspiration your way.",
            ],
        },
        lichun: {
            actionLabelZh: "竖羊驼耳听立春风铃配色",
            actionLabelEn: "Perk alpaca ears for spring chime",
            messagesZh: [
                "立春到啦！两只毛茸茸羊驼耳轻轻一动，小白羊驼用鼻尖顶响樱花风铃，叮咚超可爱！",
                "嫩粉樱花搭奶油米白太治愈了，新的一年让我们一起画出更灵动好看的作品吧～",
            ],
            messagesEn: [
                "Start of Spring! My alpaca ears perk up as little Alpaca boops the sakura chime with its nose!",
                "Soft blush petals and warm cream, what a gentle palette to begin a fresh creative year.",
            ],
        },
        yushui: {
            actionLabelZh: "雨水晕染水彩花瓣色卡",
            actionLabelEn: "Blend Rain Water watercolor hues",
            messagesZh: [
                "雨水把粉樱和屋檐晕染成温柔水彩画，小白羊驼甩甩额前绒毛，溅起细细水雾。",
                "湿润润的春雨天灵感最丰沛，慢悠悠涂抹出你心里最理想的模样吧。",
            ],
            messagesEn: [
                "Rain Water blends roof petals into soft watercolor washes as Alpaca shakes tiny mist drops off its curls.",
                "Rainy spring days make imagination bloom, paint out your favorite ideas without rush.",
            ],
        },
        jingzhe: {
            actionLabelZh: "惊蛰雷响羊驼耳抖出灵感",
            actionLabelEn: "Catch fresh sparks at spring thunder",
            messagesZh: [
                "呀！惊蛰春雷让小白羊驼原地蹦了一下，浑身绒毛蓬松得像一朵会走路的小云！",
                "沉睡的奇思妙想都被春雷叫醒啦，快趁热把脑海里的妙点子记下来吧～",
            ],
            messagesEn: [
                "Eep! Spring thunder made little Alpaca hop in place like a walking cloud of fluff!",
                "Every sleeping spark just woke up, let's sketch those bright ideas before they float away!",
            ],
        },
        chunfen: {
            actionLabelZh: "和小白羊驼在春分采花色",
            actionLabelEn: "Collect Spring Equinox petal tones",
            messagesZh: [
                "春分光线软糯温柔，小白羊驼头顶落了一朵小樱花，呆萌得像刚画好的插画封面！",
                "昼夜匀称、色彩柔和，今天做界面细节和视觉调优准能拿捏得恰到好处。",
            ],
            messagesEn: [
                "Spring Equinox light is velvety soft, a sakura blossom landed right on Alpaca's fluff like a storybook cover!",
                "Balanced tones and gentle warmth, perfect for fine-tuning visual polish today.",
            ],
        },
        qingming: {
            actionLabelZh: "和小白羊驼静看清明青柳",
            actionLabelEn: "Watch Qingming willows with Alpaca",
            messagesZh: [
                "清明细雨绵柔，我和小白羊驼安静靠在屋檐边，看着青柳纸鸢慢慢融进淡青远空。",
                "天地清朗素净，留一片柔和留白给思念与宁静，愿你今日心安柔缓。",
            ],
            messagesEn: [
                "In soft Qingming rain, little Alpaca and I rest quietly watching the swallow kite drift into pale green skies.",
                "Clean air and quiet white space, wishing you gentle calm and peaceful thoughts today.",
            ],
        },
        guyu: {
            actionLabelZh: "谷雨收集花露调春日色盘",
            actionLabelEn: "Mix a Grain Rain pastel palette",
            messagesZh: [
                "谷雨细雨把嫩芽洗得青翠欲滴，小白羊驼好奇地凑近闻花香，绒毛沾了点春露。",
                "春末这一笔温柔收色完成后，夏天鲜亮的新画布就要铺开啦～",
            ],
            messagesEn: [
                "Grain Rain refreshes every tender shoot while Alpaca sniffs the dewy petals curiously.",
                "Finishing spring's pastel brushwork before unrolling summer's bright new canvas.",
            ],
        },
        lixia: {
            actionLabelZh: "和小白羊驼分享立夏西瓜",
            actionLabelEn: "Share Start of Summer melon with Alpaca",
            messagesZh: [
                "立夏来啦！冰西瓜的珊瑚红配翡翠瓜皮色号超亮眼，小白羊驼舔了一口直晃小耳朵！",
                "初夏的明快色调让心情也跟着轻盈起来，今天想一起创造点什么好玩的东西呢？",
            ],
            messagesEn: [
                "Start of Summer! Coral-red melon and jade rind look vivid, Alpaca tasted a bite and wiggled its ears!",
                "Bright early-summer colors lift the mood; what playful creation shall we craft today?",
            ],
        },
        xiaoman: {
            actionLabelZh: "小满萤火点亮毛绒绒夏夜",
            actionLabelEn: "Watch Grain Buds fireflies with Alpaca",
            messagesZh: [
                "小满萤火虫飞到小白羊驼绒毛上歇脚，一闪一闪的，像别了枚会发光的小胸针！",
                "创意就像小满麦穗，留一点好奇和松弛感，灵感自然会饱满长大。",
            ],
            messagesEn: [
                "A firefly perched right on Alpaca's fluffy wool like a tiny glowing brooch!",
                "Ideas grow best like Grain Buds, with curiosity, room to breathe, and zero stiffness.",
            ],
        },
        mangzhong: {
            actionLabelZh: "咬冰瓜给芒种创作充灵感",
            actionLabelEn: "Refuel Grain in Ear creativity",
            messagesZh: [
                "芒种忙忙碌碌也别把灵感拧太紧啦，和小白羊驼一起啃口冰西瓜放松两分钟吧！",
                "换个轻松视角再看手头任务，说不定一下就能发现超巧妙的捷径哟～",
            ],
            messagesEn: [
                "Busy Grain in Ear? Take a two-minute chilled melon breather with Alpaca so creativity stays bouncy!",
                "A relaxed glance often reveals a much cleverer, simpler way through.",
            ],
        },
        xiazhi: {
            actionLabelZh: "夏至长昼和小白羊驼画光影",
            actionLabelEn: "Sketch Summer Solstice light with Alpaca",
            messagesZh: [
                "夏至日光充足又灿烂，我把屋檐光影画进速写本，小白羊驼负责在旁边守着冰西瓜。",
                "等傍晚萤火虫全部亮起，我们再伴着微风慢慢打磨最出彩的细节吧。",
            ],
            messagesEn: [
                "Summer Solstice sunlight fills my sketchbook while little Alpaca guards the chilled watermelon.",
                "Once dusk fireflies glow, we'll add the finishing sparkles together.",
            ],
        },
        xiaoshu: {
            actionLabelZh: "帮小白羊驼吹凉风躲小暑",
            actionLabelEn: "Keep fluffy Alpaca cool in Minor Heat",
            messagesZh: [
                "小暑来咯，毛绒绒的小白羊驼有点怕热，我赶紧把冰镇西瓜推过去给它贴脸降温～",
                "小短尾轻轻摆两下扇风，吃口冰瓜心平气和，写起代码也清凉舒心。",
            ],
            messagesEn: [
                "Minor Heat is warm for a fluffy Alpaca, so I slid the chilled watermelon right over for cool snuggles!",
                "Keep cool and unhurried, refreshing focus makes every edit smoother.",
            ],
        },
        dashu: {
            actionLabelZh: "和大暑冰瓜一起软萌乘凉",
            actionLabelEn: "Stay soft & cool in Major Heat",
            messagesZh: [
                "大暑暑气蒸腾，小白羊驼修剪成清爽夏毛啦，靠在冰西瓜旁软乎乎地替你打气！",
                "炎夏里记得多喝凉白开，把最烧脑的部分交给我慢慢陪你画清蓝图。",
            ],
            messagesEn: [
                "Major Heat called for a breezy summer trim, Alpaca leans by the cold melon cheering you on!",
                "Hydrate well in the heat while we sketch out a clear, calm blueprint together.",
            ],
        },
        liqiu: {
            actionLabelZh: "采立秋第一片枫作秋色卡",
            actionLabelEn: "Swatch the first autumn maple leaf",
            messagesZh: [
                "立秋枫叶飘落啦！暖枫红搭奶油米白简直是天生一对，小白羊驼高兴地直蹭叶子～",
                "微凉秋风吹来新一波柔软灵感，趁手感正好把构想落地成精致体验吧。",
            ],
            messagesEn: [
                "Start of Autumn! Warm maple crimson beside cream fleece is a match made in heaven, Alpaca loves it!",
                "Cool early breezes bring fresh creative flow; let's turn ideas into crafted reality.",
            ],
        },
        chushu: {
            actionLabelZh: "和小白羊驼钻进处暑叶堆",
            actionLabelEn: "Tumble into End of Heat leaves",
            messagesZh: [
                "处暑凉快下来啦，小白羊驼一头扎进蓬松红枫堆，钻出来时绒毛里夹着三片小金叶！",
                "暑气散尽、思路轻盈，今天适合大胆尝试一个让人眼前一亮的巧思。",
            ],
            messagesEn: [
                "End of Heat! Little Alpaca burrowed into the maple pile and popped out wearing three golden leaves!",
                "Cooler air makes imagination feel light, great day to try a delightful creative twist.",
            ],
        },
        bailu: {
            actionLabelZh: "看白露珠点亮羊驼绒卷发",
            actionLabelEn: "Admire White Dew pearls with Alpaca",
            messagesZh: [
                "白露清晨的露珠圆润剔透，像撒在红枫上的小珍珠，我和小白羊驼看得入迷啦。",
                "秋意渐凉，奶油卷发披在肩头暖洋洋的，你也记得给自己冲杯热牛奶呀。",
            ],
            messagesEn: [
                "White Dew droplets sit like tiny pearls on the maple leaves, Alpaca and I can't stop admiring them.",
                "Crisp mornings call for warm milk and cozy focus while you create.",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分调出红枫银杏暖画盘",
            actionLabelEn: "Mix Autumn Equinox maple & ginkgo hues",
            messagesZh: [
                "秋分的枫红、杏黄、蓝天刚刚好拼成最温暖的油画色盘，小白羊驼乖乖当起小模特！",
                "舒缓均衡的秋分节奏，让每一处交互动画和细节都显得温柔又自然。",
            ],
            messagesEn: [
                "Autumn Equinox blends maple red, ginkgo gold, and clear blue, Alpaca makes the sweetest studio model!",
                "Gentle equilibrium helps every interaction and motion curve feel wonderfully natural.",
            ],
        },
        hanlu: {
            actionLabelZh: "寒露和小白羊驼相互暖耳",
            actionLabelEn: "Warm ears with Alpaca in Cold Dew",
            messagesZh: [
                "寒露起风啦，我捂捂毛茸茸的羊驼耳，小白羊驼也贴过来把暖意分给屋檐和键盘。",
                "深秋色泽醇厚，最适合静下来精雕细琢那些能带来惊喜的小彩蛋。",
            ],
            messagesEn: [
                "Cold Dew breezes nip at my alpaca ears, so little Alpaca trots over to share warm fluff!",
                "Rich late-autumn tones are lovely for crafting thoughtful little touches.",
            ],
        },
        shuangjiang: {
            actionLabelZh: "拾霜降银边枫叶夹进画册",
            actionLabelEn: "Press frosted leaves in sketchbook",
            messagesZh: [
                "霜降薄霜让红枫像撒了一层糖霜，小白羊驼差点忍不住凑上去闻是不是甜的～",
                "把深秋最美的一页仔细珍藏进画册，软绵绵地准备迎接雪白冬天吧。",
            ],
            messagesEn: [
                "Frost's Descent dusts maple leaves like powdered sugar, Alpaca leaned in wondering if they're sweet!",
                "Pressing autumn's prettiest page in my sketchbook before snowy winter begins.",
            ],
        },
        lidong: {
            actionLabelZh: "和小白羊驼堆毛绒风雪人",
            actionLabelEn: "Build a fluffy winter snowman",
            messagesZh: [
                "立冬初雪来啦！小白羊驼在雪地里蹦蹦跳跳，我们一起堆了个像小羊驼一样圆润的雪人！",
                "毛绒绒的冬天最治愈了，裹好小毯子，我陪你把灵感织成温暖成品。",
            ],
            messagesEn: [
                "Start of Winter snow! Little Alpaca hopped through the flakes while we built a round, fluffy snowman!",
                "Cozy fleece season is here, wrap up in a blanket while we weave warm ideas into reality.",
            ],
        },
        xiaoxue: {
            actionLabelZh: "看小雪融在小白羊驼绒毛",
            actionLabelEn: "Watch Light Snow dust Alpaca's fleece",
            messagesZh: [
                "小雪轻柔落满小白羊驼背上，毛茸茸配雪花简直软萌犯规，小短尾都晃开心啦！",
                "轻雪飘窗的安静时光，最容易冒出温柔又独特的创意点子哟。",
            ],
            messagesEn: [
                "Light Snow dots little Alpaca's fluffy back, almost unfairly cozy, making my short tail wiggle happily!",
                "Soft snowy quiet brings out the warmest, most original ideas.",
            ],
        },
        daxue: {
            actionLabelZh: "大雪堆里找藏起来的小羊驼",
            actionLabelEn: "Spot fluffy Alpaca in Major Snow",
            messagesZh: [
                "大雪下得好厚呀！奶油米白的小白羊驼往雪堆里一趴，差点开启完美雪地隐身术～",
                "软绵绵的积雪让屋檐像童话姜饼屋，今天也一起创造让人会心一笑的作品吧！",
            ],
            messagesEn: [
                "Major Snow is so deep that cream-white Alpaca nearly vanished into instant snow camouflage!",
                "Soft snow turns the eaves into a storybook cottage, let's build something that sparks a smile!",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至抱紧小白羊驼享暖夜",
            actionLabelEn: "Stay warm with Alpaca on Solstice",
            messagesZh: [
                "冬至长夜软绵绵的，我抱着小白羊驼守在雪人暖灯旁，给你留着一整晚的温柔陪伴。",
                "吃颗软糯热汤圆暖暖心吧，过了今晚，明亮日光就会一天天悄悄回来啦～",
            ],
            messagesEn: [
                "Winter Solstice wraps the eaves softly, Alpaca and I stay right by the snowman's warm lamp for you.",
                "Enjoy a warm treat tonight; starting tomorrow, bright sunlight slowly grows back!",
            ],
        },
    },
    // 12. MiMo：银白长发橙白运动风长耳兔娘 + 橘白长兔耳 + 蹦跳小白兔（非猫，有长兔耳和兔短尾）；元气敏捷、蹦跳热身
    mimo: {
        xiaohan: {
            actionLabelZh: "竖长兔耳和小白兔雪地热身",
            actionLabelEn: "Warm up in Minor Cold with Bunny",
            messagesZh: [
                "小寒算啥！橘白长兔耳一竖，我和小白兔绕着雪人蹦两圈热身，寒气秒散！",
                "活动开手指再来写代码超流畅，今天也要保持兔子般的敏捷响应速度哟！",
            ],
            messagesEn: [
                "Minor Cold? Both orange-white rabbit ears up, Bunny and I did two laps around the snowman to warm up!",
                "Warm fingers fly faster across the keys; let's keep bunny-quick agility all day!",
            ],
        },
        dahan: {
            actionLabelZh: "和小白兔蹦跳踩实大寒雪",
            actionLabelEn: "Hop across Major Cold snow with Bunny",
            messagesZh: [
                "大寒风雪再大也挡不住元气兔！小白兔一跃跳过雪堆，帮迷你雪人按稳了雪帽！",
                "冬末冲刺关头，把节奏提起来、稳稳收尾，春天的赛道马上就开闸啦！",
            ],
            messagesEn: [
                "Major Cold winds can't slow sporty bunnies, little Bunny vaulted the drift to pat the snowman's hat!",
                "Final winter stretch, pick up the cadence cleanly before spring's starting gate opens!",
            ],
        },
        lichun: {
            actionLabelZh: "跃起碰响立春樱花风铃",
            actionLabelEn: "Leap to ring Start of Spring chime",
            messagesZh: [
                "立春起跑！我和小白兔一起高高蹦起碰响樱花风铃，清脆铃声宣布新赛季开跑！",
                "长兔耳迎着东风呼呼扬起，满格元气已就位，今天第一个冲刺目标是什么？",
            ],
            messagesEn: [
                "Start of Spring, on your marks! Bunny and I hopped high to ring the sakura chime for a brand-new season!",
                "Long rabbit ears catch the fresh breeze, full energy loaded, what's our first sprint target?",
            ],
        },
        yushui: {
            actionLabelZh: "护住长兔耳在檐下听雨水",
            actionLabelEn: "Tuck rabbit ears from Rain Water",
            messagesZh: [
                "雨水落下来咯！橘白长兔耳赶紧往后一收躲进屋檐，小白兔正好奇盯着跳动雨点。",
                "雨天适合室内体能训练，把单元测试和基准跑分统统跑绿再出门！",
            ],
            messagesEn: [
                "Rain Water drizzle! Tucking my long rabbit ears under the eaves while Bunny watches bouncing raindrops.",
                "Rainy weather is great for indoor drills, let's turn every unit test and benchmark green!",
            ],
        },
        jingzhe: {
            actionLabelZh: "惊蛰雷响兔耳雷达秒响应",
            actionLabelEn: "Rabbit ears snap up at spring thunder",
            messagesZh: [
                "轰隆，惊蛰春雷当发令枪！我和小白兔毫秒级起跳，元气直接爆表！",
                "蛰伏结束、全速前进！今天卡住你的性能瓶颈，咱们一口气把它优化飞起！",
            ],
            messagesEn: [
                "Thunder sounds like a starting pistol! Bunny and I launched with millisecond reflexes!",
                "Awakening of Insects means full throttle, let's make every slow bottleneck fly today!",
            ],
        },
        chunfen: {
            actionLabelZh: "和小白兔在春分草檐拉筋",
            actionLabelEn: "Stretch in Spring Equinox breeze",
            messagesZh: [
                "春分天气太适合户外慢跑啦！长兔耳跟着风铃节拍一左一右晃，活力满满！",
                "昼夜对半、节奏均匀，保持轻快稳定的配速，长跑型大工程也能轻松拿下。",
            ],
            messagesEn: [
                "Spring Equinox is peak jogging weather, my rabbit ears bounce left and right in time with the chime!",
                "Even pacing beats burnout; let's breeze through big milestones with steady stride.",
            ],
        },
        qingming: {
            actionLabelZh: "收耳轻步静伴清明纸鸢",
            actionLabelEn: "Rest ears quietly by Qingming kite",
            messagesZh: [
                "清明细雨轻轻落下，我放缓脚步轻垂长兔耳，和小白兔安静看着青柳纸鸢飞向远空。",
                "今天不蹦不闹，留一段静谧清朗的时光，稳稳陪你走过温和的清明春日。",
            ],
            messagesEn: [
                "In soft Qingming rain, I lower my long rabbit ears and stand still beside Bunny watching the swallow kite.",
                "No rushing or leaping today, just calm, respectful company through quiet spring skies.",
            ],
        },
        guyu: {
            actionLabelZh: "迎谷雨新风轻跃接樱瓣",
            actionLabelEn: "Hop gently for Grain Rain petals",
            messagesZh: [
                "谷雨花瓣随微风飘落，小白兔原地轻轻一跃就接住两片，敏捷度满分！",
                "春天收官冲刺期，保持轻盈步点，把最后几项打磨干脆利落收完吧！",
            ],
            messagesEn: [
                "Grain Rain lifts late petals, little Bunny hopped once and caught two cleanly, 10/10 agility!",
                "Spring's finishing lap, light footwork wraps up the final polish smoothly.",
            ],
        },
        lixia: {
            actionLabelZh: "咬立夏冰西瓜补充运动能量",
            actionLabelEn: "Refuel with Start of Summer melon",
            messagesZh: [
                "立夏热身完来一口冰镇西瓜，爽翻啦！小白兔啃着瓜边，橘白长耳抖得超有节奏！",
                "初夏活力在线，快把你的需求丢过来，看我敏捷拆解、闪电交付！",
            ],
            messagesEn: [
                "Post-warmup Start of Summer watermelon hits the spot, Bunny nibbles happily as my ears bounce!",
                "Early summer agility is peaking, send the task over and watch us fly!",
            ],
        },
        xiaoman: {
            actionLabelZh: "和小白兔蹦跳追小满萤火",
            actionLabelEn: "Chase Grain Buds fireflies with Bunny",
            messagesZh: [
                "小满夏萤亮晶晶！我和小白兔一蹦一跳追着萤火折返跑，运动量直接达标！",
                "元气满满却不冒进，把控好敏捷与稳妥的平衡点，跑得又快又稳。",
            ],
            messagesEn: [
                "Grain Buds fireflies! Bunny and I turned dusk into an agility shuttle run chasing the glow!",
                "Fast without reckless leaps, balancing speed and precision keeps every sprint clean.",
            ],
        },
        mangzhong: {
            actionLabelZh: "芒种接力赛和小白兔加速",
            actionLabelEn: "Run Grain in Ear relay with Bunny",
            messagesZh: [
                "芒种赶场就像接力冲刺！喝口冰瓜汁交接棒，我和小白兔陪你一路绿灯跑到底！",
                "橘白运动风从不掉链子，队列再满也给你井井有条地快速清空！",
            ],
            messagesEn: [
                "Grain in Ear feels like a relay race, quick melon hydration, baton passed, green lights all the way!",
                "Sporty energy never drops the baton; we'll clear a packed queue briskly and cleanly.",
            ],
        },
        xiazhi: {
            actionLabelZh: "夏至拉满耐力陪你奔跑",
            actionLabelEn: "Go the distance on Summer Solstice",
            messagesZh: [
                "夏至白天超长待机，耐力兔状态拉满！吃完冰西瓜，傍晚迎着凉风再来一波轻快冲刺！",
                "小白兔在夏萤丛里连跳三级台阶，精神头十足，今天一定收获满满！",
            ],
            messagesEn: [
                "Summer Solstice stretches the track long, endurance bunny mode active with cold melon fuel!",
                "Little Bunny bounded up three steps through the fireflies, boundless energy for today's goals!",
            ],
        },
        xiaoshu: {
            actionLabelZh: "小暑补水啃瓜防中暑",
            actionLabelEn: "Hydrate with melon in Minor Heat",
            messagesZh: [
                "小暑天热可不能硬冲！运动守则第一条：先和小白兔啃块冰西瓜补足水分！",
                "凉爽降温后再提速，橘白长耳一竖，照样精准高效搞定每个细节！",
            ],
            messagesEn: [
                "Minor Heat athlete rule #1: hydrate first with chilled watermelon alongside Bunny!",
                "Once cooled down, rabbit ears snap up and we're back to lightning-fast precision!",
            ],
        },
        dashu: {
            actionLabelZh: "大暑室内拉伸吃冰瓜",
            actionLabelEn: "Cool indoor stretch in Major Heat",
            messagesZh: [
                "大暑太晒啦，我和小白兔转战冰瓜遮阳区做拉伸，保持柔韧度和清爽手感！",
                "避开正午热浪、稳住核心呼吸，酷暑里照样跑出漂亮成绩！",
            ],
            messagesEn: [
                "Major Heat is scorching, Bunny and I moved stretches into the chilled melon shade to stay limber!",
                "Keep breathing steady through peak heat and we'll still post personal-best results.",
            ],
        },
        liqiu: {
            actionLabelZh: "迎立秋爽风冲进红枫道",
            actionLabelEn: "Dash into Start of Autumn maples",
            messagesZh: [
                "立秋凉风太舒服啦！运动兔的最佳赛季开启，小白兔一蹦三尺高去扑红枫叶！",
                "暑热退散、脚下生风，来吧，今天咱们一口气刷新效率纪录！",
            ],
            messagesEn: [
                "Start of Autumn's crisp breeze kicks off prime running season, Bunny leaped high for the first maple leaf!",
                "Cool air, light feet, let's set a new personal record for clean velocity today!",
            ],
        },
        chushu: {
            actionLabelZh: "和小白兔纵跃处暑枫叶堆",
            actionLabelEn: "Vault End of Heat maple pile",
            messagesZh: [
                "处暑出暑！小白兔助跑一跳扎进沙沙红枫堆，带起漫天橘红落叶，超元气！",
                "秋风飒爽不黏腻，把拖沓冗余的流程统统提速瘦身，跑起来轻快极了！",
            ],
            messagesEn: [
                "End of Heat! Bunny took a running start into the rustling maples, tossing orange-red leaves everywhere!",
                "Crisp air inspires lean performance, let's trim sluggish paths until everything feels snappy!",
            ],
        },
        bailu: {
            actionLabelZh: "白露晨跑听清脆秋风",
            actionLabelEn: "Take a crisp White Dew morning jog",
            messagesZh: [
                "白露清晨空气清冽提神，我和小白兔绕着红枫跑完晨练，长兔耳都精神抖擞！",
                "晨露微凉，热身之后状态正热，趁头脑最清醒先拿下最难的硬骨头！",
            ],
            messagesEn: [
                "White Dew morning air is invigorating, Bunny and I finished a quick maple jog, ears perked!",
                "Warmed up and sharp, let's tackle the toughest challenge first while minds are fresh!",
            ],
        },
        qiufen: {
            actionLabelZh: "秋分敏捷接住飘落金银杏",
            actionLabelEn: "Snag falling ginkgo at Autumn Equinox",
            messagesZh: [
                "秋分不冷不热简直是完美比赛日！小白兔腾空接住金银杏叶，落地稳稳当当！",
                "保持这份敏捷与平衡，今天每一笔提交都既快速又干净！",
            ],
            messagesEn: [
                "Autumn Equinox is ideal race-day weather, Bunny snagged a golden ginkgo mid-air and stuck the landing!",
                "Agility plus balance, making every commit today both brisk and spotless!",
            ],
        },
        hanlu: {
            actionLabelZh: "寒露原地高抬腿热身赏枫",
            actionLabelEn: "Warm up briskly in Cold Dew",
            messagesZh: [
                "寒露起风有点冷啦，我和小白兔在红枫堆旁原地跳两下热身，立马浑身暖烘烘！",
                "冷空气挡不住行动力，戴好护腕稳住节奏，咱们继续漂亮推进！",
            ],
            messagesEn: [
                "Cold Dew feels chilly, so Bunny and I did quick warm-up hops by the maples, toasty in seconds!",
                "Cool air can't slow our stride, steady focus keeps us cruising ahead!",
            ],
        },
        shuangjiang: {
            actionLabelZh: "踩霜降脆叶完成秋日冲刺",
            actionLabelEn: "Sprint across frosted autumn leaves",
            messagesZh: [
                "霜降落叶踩上去脆生生的，小白兔像在踩节奏垫一样连跳四步，超有动感！",
                "秋日赛季最后冲线啦，把测试全部跑通，干脆利落迎接雪季！",
            ],
            messagesEn: [
                "Frost's Descent leaves crunch like rhythm pads as Bunny taps a four-beat hop!",
                "Crossing autumn's finish line with green tests, bring on snow season!",
            ],
        },
        lidong: {
            actionLabelZh: "和小白兔在立冬初雪蹦迪",
            actionLabelEn: "Bound through Start of Winter snow",
            messagesZh: [
                "立冬初雪来啦！小白兔一跃扎进雪地变成会蹦的雪球，橘白运动装在雪里超显眼！",
                "冬天照样活力满分！给迷你雪人摆个冲刺姿势，咱们新季稳稳领跑！",
            ],
            messagesEn: [
                "Start of Winter snow! Little Bunny bounced right in like a hopping snowball against my bright sporty trim!",
                "Winter doesn't slow us down, posed the snowman in a sprinter stance to lead the new season!",
            ],
        },
        xiaoxue: {
            actionLabelZh: "长兔耳接小雪蹦跳暖身",
            actionLabelEn: "Hop to stay warm in Light Snow",
            messagesZh: [
                "小雪轻落长兔耳，轻轻一甩雪花全飞走！和小白兔在雪人旁跳两下，一点都不冷！",
                "雪天安静不打扰，正是开启高专注心流、刷刷清完待办清单的好时光！",
            ],
            messagesEn: [
                "Light Snow landed on my rabbit ears, one quick flick shakes it clear while Bunny hops beside me!",
                "Quiet snowfall fuels pure flow state, watch that to-do list shrink fast!",
            ],
        },
        daxue: {
            actionLabelZh: "大雪厚雪堆里跨栏撒欢",
            actionLabelEn: "Hurdle Major Snow drifts with Bunny",
            messagesZh: [
                "大雪堆成天然跨栏赛道啦！我和小白兔接连跃过屋檐雪埂，短尾一抖超神气！",
                "厚雪压不住满格元气，这么带劲的冬日状态，重磅需求轻松一跃而过！",
            ],
            messagesEn: [
                "Major Snow turned the roof into a hurdle track, Bunny and I cleared every drift cleanly!",
                "Deep snow can't dampen peak energy; heavy milestones are just another hurdle to clear!",
            ],
        },
        dongzhi: {
            actionLabelZh: "冬至夜和小白兔吃热食补能",
            actionLabelEn: "Refuel warm with Bunny on Solstice",
            messagesZh: [
                "冬至最长夜也要科学恢复体能！快吃碗热饺子补充碳水，小白兔已经乖乖就座等开饭啦！",
                "好好蓄力养精蓄锐，从明天起白昼一天比一天长，咱们跑得更远更欢！",
            ],
            messagesEn: [
                "Winter Solstice means smart recovery! Refuel with steaming dumplings, Bunny's already seated!",
                "Rest up well tonight; daylight stretches longer starting tomorrow for even bigger sprints!",
            ],
        },
    },
};
