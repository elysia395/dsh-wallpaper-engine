const CANONICAL_PET_MASCOT_IDS = [
    "claude",
    "gemini",
    "gpt",
    "deepseek",
    "glm",
    "qwen",
    "grok",
    "minimax",
    "kimi",
    "hunyuan",
    "muse",
    "mimo",
];
const PET_PERSONA_PROFILES = {
    claude: {
        id: "claude",
        displayName: "Claude",
        archetypeZh: "暖橘棕长发围裙少女与小螃蟹伙伴",
        archetypeEn: "Warm amber-haired apron girl with her tiny orange crab companion",
        signaturePropZh: "小螃蟹、白围裙",
        isCat: false,
        hasTail: false,
    },
    gemini: {
        id: "gemini",
        displayName: "Gemini",
        archetypeZh: "蓝紫渐变星狐耳少女与星芒大狐尾",
        archetypeEn: "Starlight fox-eared girl with a fluffy indigo-violet tail",
        signaturePropZh: "星狐耳、蓝紫大狐尾、星芒",
        isCat: false,
        hasTail: true,
    },
    gpt: {
        id: "gpt",
        displayName: "GPT",
        archetypeZh: "纯白长发龙角白翼哥特龙娘",
        archetypeEn: "White-haired gothic dragon girl with curved horns, small wings, and dragon tail",
        signaturePropZh: "弯龙角、小白龙翼、白龙尾",
        isCat: false,
        hasTail: true,
    },
    deepseek: {
        id: "deepseek",
        displayName: "DeepSeek",
        archetypeZh: "深海宝蓝女仆少女与蓝色小鲸鱼伙伴",
        archetypeEn: "Deep-sea sapphire maid girl with her round blue whale companion",
        signaturePropZh: "蓝色小鲸鱼、水花泡泡",
        isCat: false,
        hasTail: false,
    },
    glm: {
        id: "glm",
        displayName: "GLM",
        archetypeZh: "紫黑发黑狐耳女仆小狐娘与蓬松白尖狐尾",
        archetypeEn: "Violet-black haired fox-girl maid with pointed dark fox ears, sleepy eye mask, and fluffy white-tipped fox tail",
        signaturePropZh: "黑狐耳、白尖大狐尾、眠眼罩",
        isCat: false,
        hasTail: true,
    },
    qwen: {
        id: "qwen",
        displayName: "Qwen",
        archetypeZh: "天蓝长发国风贝雷帽少女与折扇小白云",
        archetypeEn: "Sky-blue haired scholar girl with a blue-gold folding fan and smiling white cloud",
        signaturePropZh: "蓝金折扇、小白云",
        isCat: false,
        hasTail: false,
    },
    grok: {
        id: "grok",
        displayName: "Grok",
        archetypeZh: "金发双马尾黑金哥特少女与小战斧",
        archetypeEn: "Blonde twin-tail gothic girl with her black-and-gold mini battleaxe",
        signaturePropZh: "双马尾、黑金小战斧",
        isCat: false,
        hasTail: false,
    },
    minimax: {
        id: "minimax",
        displayName: "MiniMax",
        archetypeZh: "珊瑚橘短发贝雷帽小导演少女与场记板小海螺",
        archetypeEn: "Coral-haired beret director girl with a clapperboard, conch shell, and music notes",
        signaturePropZh: "电影场记板、小海螺、彩色音符",
        isCat: false,
        hasTail: false,
    },
    kimi: {
        id: "kimi",
        displayName: "Kimi",
        archetypeZh: "银白长发蕾丝发带月光少女与金色星辰音符",
        archetypeEn: "Silver-haired moonlight girl with lace ribbon, golden stars, and floating notes",
        signaturePropZh: "月光蕾丝发带、星辰音符",
        isCat: false,
        hasTail: false,
    },
    hunyuan: {
        id: "hunyuan",
        displayName: "Hunyuan",
        archetypeZh: "墨黑长发金簪红围巾少女与红围巾小企鹅",
        archetypeEn: "Ink-haired girl with a golden hairpin, red scarf, and matching penguin companion",
        signaturePropZh: "暖红围巾、小企鹅",
        isCat: false,
        hasTail: false,
    },
    muse: {
        id: "muse",
        displayName: "Muse",
        archetypeZh: "奶油米白卷发羊驼耳少女与小白羊驼伙伴",
        archetypeEn: "Cream-haired alpaca-eared girl with her fluffy little white alpaca",
        signaturePropZh: "羊驼耳、小白羊驼、绒毛调色",
        isCat: false,
        hasTail: true,
    },
    mimo: {
        id: "mimo",
        displayName: "MiMo",
        archetypeZh: "银白长发橙白运动风长耳兔娘与小白兔",
        archetypeEn: "Silver-haired sporty lop-orange rabbit girl with her energetic bunny pal",
        signaturePropZh: "橘白长兔耳、小白兔",
        isCat: false,
        hasTail: true,
    },
};
/** 历史 Harness / Agent ID 到 12 位规范伴宠 ID 的统一归一化映射（与 composerMascotHarness 保持一致）。 */
const PET_MASCOT_LEGACY_ALIASES = Object.freeze({
    "claude-code": "claude",
    antigravity: "gemini",
    agy: "gemini",
    codex: "gpt",
    openai: "gpt",
    dsh: "deepseek",
    zcode: "glm",
    qoder: "qwen",
    grokbuild: "grok",
    "muse-code": "muse",
    musecode: "muse",
    "muse-spark": "muse",
    llama: "muse",
});
const CANONICAL_PET_ID_SET = new Set(CANONICAL_PET_MASCOT_IDS);
function normalizePetMascotId(rawId) {
    if (typeof rawId !== "string")
        return null;
    const normalized = rawId.trim().toLowerCase();
    if (normalized.length === 0)
        return null;
    if (CANONICAL_PET_ID_SET.has(normalized)) {
        return normalized;
    }
    return PET_MASCOT_LEGACY_ALIASES[normalized] ?? null;
}
