/**
 * HiDPI transparent 128x128 WebP roof easter-egg sprites for all 16 seasonal/festival props.
 * Provides 16 bespoke per-prop reaction choreographies and animated expanding/floating bursts.
 */
const PROP_REACTION_SPECS = {
    "christmas-tree": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-twinkle",
        burstMotion: "shower",
        glowColor: "rgba(253, 224, 71, 0.36)",
        shadowColor: "rgba(30, 64, 115, 0.34)",
        burstColors: ["#fde047", "#ef4444", "#38bdf8", "#4ade80"],
        burstShape: "star",
        glyph: "★",
    },
    "spring-lantern": {
        idleClass: "pmx-sprop-sway",
        reactionClass: "pmx-sprop-rx-lantern",
        burstMotion: "firework",
        glowColor: "rgba(251, 146, 60, 0.38)",
        shadowColor: "rgba(127, 29, 29, 0.34)",
        burstColors: ["#fde047", "#ef4444", "#fb923c", "#fef3c7"],
        burstShape: "spark",
        glyph: "福",
    },
    "riddle-lantern": {
        idleClass: "pmx-sprop-sway",
        reactionClass: "pmx-sprop-rx-riddle",
        burstMotion: "float-up",
        glowColor: "rgba(251, 146, 60, 0.36)",
        shadowColor: "rgba(124, 45, 18, 0.32)",
        burstColors: ["#fde047", "#fb923c", "#fef3c7", "#f97316"],
        burstShape: "spark",
        glyph: "谜",
    },
    "qingming-kite": {
        idleClass: "pmx-sprop-still",
        reactionClass: "pmx-sprop-rx-kite",
        burstMotion: "breeze",
        glowColor: "rgba(108, 154, 139, 0.24)",
        shadowColor: "rgba(15, 118, 110, 0.24)",
        burstColors: ["#a7f3d0", "#6ee7b7", "#bae6fd", "#6c9a8b"],
        burstShape: "leaf",
        glyph: "柳",
        solemn: true,
    },
    "dragon-boat": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-drum",
        burstMotion: "splash",
        glowColor: "rgba(16, 185, 129, 0.32)",
        shadowColor: "rgba(6, 78, 59, 0.34)",
        burstColors: ["#34d399", "#38bdf8", "#fbbf24", "#6ee7b7"],
        burstShape: "splash",
        glyph: "粽",
    },
    "qixi-bridge": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-starlight",
        burstMotion: "orbit-float",
        glowColor: "rgba(167, 139, 250, 0.36)",
        shadowColor: "rgba(67, 56, 202, 0.3)",
        burstColors: ["#c4b5fd", "#f472b6", "#fef08a", "#7dd3fc"],
        burstShape: "star",
        glyph: "✦",
    },
    "mid-autumn-moon": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-moon",
        burstMotion: "orbit-float",
        glowColor: "rgba(251, 191, 36, 0.38)",
        shadowColor: "rgba(120, 53, 15, 0.32)",
        burstColors: ["#fef08a", "#fde047", "#facc15", "#f59e0b"],
        burstShape: "osmanthus",
        glyph: "月",
    },
    "chongyang-chrysanthemum": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-bloom",
        burstMotion: "drift",
        glowColor: "rgba(250, 204, 21, 0.34)",
        shadowColor: "rgba(113, 63, 18, 0.32)",
        burstColors: ["#facc15", "#f59e0b", "#fde68a", "#dc2626"],
        burstShape: "petal",
        glyph: "菊",
    },
    "new-year-popper": {
        idleClass: "pmx-sprop-hop",
        reactionClass: "pmx-sprop-rx-popper",
        burstMotion: "fountain",
        glowColor: "rgba(250, 204, 21, 0.36)",
        shadowColor: "rgba(146, 64, 14, 0.3)",
        burstColors: ["#fde047", "#38bdf8", "#f472b6", "#34d399"],
        burstShape: "confetti",
        glyph: "✦",
    },
    "valentine-letter": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-flutter",
        burstMotion: "float-up",
        glowColor: "rgba(251, 113, 133, 0.36)",
        shadowColor: "rgba(136, 19, 55, 0.3)",
        burstColors: ["#fb7185", "#f43f5e", "#fda4af", "#fde68a"],
        burstShape: "heart",
        glyph: "♥",
    },
    "easter-basket": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-egg-hop",
        burstMotion: "fountain",
        glowColor: "rgba(192, 132, 252, 0.32)",
        shadowColor: "rgba(120, 53, 15, 0.28)",
        burstColors: ["#c084fc", "#6ee7b7", "#fbcfe8", "#fde047"],
        burstShape: "star",
        glyph: "✿",
    },
    "halloween-pumpkin": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-spooky",
        burstMotion: "float-up",
        glowColor: "rgba(249, 115, 22, 0.38)",
        shadowColor: "rgba(88, 28, 135, 0.38)",
        burstColors: ["#c084fc", "#f97316", "#fde047", "#a855f7"],
        burstShape: "bat",
        glyph: "✦",
    },
    "spring-chime": {
        idleClass: "pmx-sprop-sway",
        reactionClass: "pmx-sprop-rx-chime",
        burstMotion: "drift",
        glowColor: "rgba(244, 143, 177, 0.34)",
        shadowColor: "rgba(157, 23, 77, 0.26)",
        burstColors: ["#fbcfe8", "#f9a8d4", "#f472b6", "#fef08a"],
        burstShape: "petal",
        glyph: "春",
    },
    "summer-watermelon": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-crunch",
        burstMotion: "splash",
        glowColor: "rgba(56, 189, 248, 0.32)",
        shadowColor: "rgba(15, 118, 110, 0.3)",
        burstColors: ["#7dd3fc", "#4ade80", "#fb7185", "#fef08a"],
        burstShape: "splash",
        glyph: "夏",
    },
    "autumn-leaves-pile": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-rustle",
        burstMotion: "drift",
        glowColor: "rgba(245, 158, 11, 0.34)",
        shadowColor: "rgba(124, 45, 18, 0.36)",
        burstColors: ["#ef4444", "#f97316", "#f59e0b", "#facc15"],
        burstShape: "leaf",
        glyph: "枫",
    },
    "winter-snowman": {
        idleClass: "pmx-sprop-breathe",
        reactionClass: "pmx-sprop-rx-snowman",
        burstMotion: "puff",
        glowColor: "rgba(147, 197, 253, 0.36)",
        shadowColor: "rgba(30, 64, 115, 0.34)",
        burstColors: ["#ffffff", "#e0f2fe", "#7dd3fc", "#fde047"],
        burstShape: "snow",
        glyph: "❄",
    },
};
const BURST_PARTICLES_BY_MOTION = {
    shower: [
        { id: "sh1", dx: -26, dy: -26, rot: -35, scale: 1.05, delayMs: 0, colorIdx: 0 },
        { id: "sh2", dx: 24, dy: -28, rot: 40, scale: 1.1, delayMs: 60, colorIdx: 1 },
        { id: "sh3", dx: -34, dy: -8, rot: -55, scale: 0.9, delayMs: 120, colorIdx: 2 },
        { id: "sh4", dx: 34, dy: -10, rot: 52, scale: 0.95, delayMs: 160, colorIdx: 3 },
        { id: "sh5", dx: -12, dy: -36, rot: -20, scale: 0.92, delayMs: 220, colorIdx: 0 },
        { id: "sh6", dx: 12, dy: -35, rot: 25, scale: 0.96, delayMs: 280, colorIdx: 2 },
        { id: "sh7", dx: -22, dy: -18, rot: -45, scale: 0.85, delayMs: 420, colorIdx: 3 },
        { id: "sh8", dx: 22, dy: -20, rot: 45, scale: 0.88, delayMs: 520, colorIdx: 0 },
        { id: "sh9", dx: 0, dy: -40, rot: 15, scale: 1.08, delayMs: 360, colorIdx: 1 },
    ],
    puff: [
        { id: "pf1", dx: -28, dy: -18, rot: -40, scale: 1.05, delayMs: 0, colorIdx: 0 },
        { id: "pf2", dx: 28, dy: -20, rot: 45, scale: 1.08, delayMs: 50, colorIdx: 1 },
        { id: "pf3", dx: -16, dy: -30, rot: -25, scale: 0.95, delayMs: 110, colorIdx: 2 },
        { id: "pf4", dx: 16, dy: -32, rot: 30, scale: 0.92, delayMs: 160, colorIdx: 0 },
        { id: "pf5", dx: -34, dy: -4, rot: -60, scale: 0.84, delayMs: 240, colorIdx: 1 },
        { id: "pf6", dx: 34, dy: -5, rot: 60, scale: 0.86, delayMs: 300, colorIdx: 2 },
        { id: "pf7", dx: -8, dy: -24, rot: -15, scale: 0.9, delayMs: 460, colorIdx: 3 },
        { id: "pf8", dx: 10, dy: -26, rot: 20, scale: 0.88, delayMs: 560, colorIdx: 0 },
    ],
    splash: [
        { id: "sp1", dx: -30, dy: -22, rot: -45, scale: 1.05, delayMs: 0, colorIdx: 0 },
        { id: "sp2", dx: 30, dy: -24, rot: 45, scale: 1.05, delayMs: 40, colorIdx: 1 },
        { id: "sp3", dx: -20, dy: -34, rot: -28, scale: 0.95, delayMs: 90, colorIdx: 2 },
        { id: "sp4", dx: 20, dy: -34, rot: 28, scale: 0.95, delayMs: 140, colorIdx: 3 },
        { id: "sp5", dx: -36, dy: -8, rot: -65, scale: 0.85, delayMs: 220, colorIdx: 1 },
        { id: "sp6", dx: 36, dy: -8, rot: 65, scale: 0.85, delayMs: 260, colorIdx: 0 },
        { id: "sp7", dx: -10, dy: -28, rot: -18, scale: 0.9, delayMs: 420, colorIdx: 2 },
        { id: "sp8", dx: 12, dy: -30, rot: 18, scale: 0.9, delayMs: 500, colorIdx: 3 },
    ],
    "float-up": [
        { id: "fu1", dx: -18, dy: -34, rot: -16, scale: 1.02, delayMs: 0, colorIdx: 0 },
        { id: "fu2", dx: 16, dy: -36, rot: 18, scale: 1.06, delayMs: 80, colorIdx: 1 },
        { id: "fu3", dx: -28, dy: -26, rot: -24, scale: 0.92, delayMs: 160, colorIdx: 2 },
        { id: "fu4", dx: 26, dy: -28, rot: 22, scale: 0.94, delayMs: 240, colorIdx: 3 },
        { id: "fu5", dx: 0, dy: -42, rot: 8, scale: 1.08, delayMs: 320, colorIdx: 0 },
        { id: "fu6", dx: -12, dy: -38, rot: -12, scale: 0.9, delayMs: 440, colorIdx: 1 },
        { id: "fu7", dx: 12, dy: -36, rot: 14, scale: 0.92, delayMs: 540, colorIdx: 2 },
        { id: "fu8", dx: -22, dy: -30, rot: -20, scale: 0.86, delayMs: 640, colorIdx: 3 },
    ],
    fountain: [
        { id: "fn1", dx: -16, dy: -42, rot: -50, scale: 1.06, delayMs: 0, colorIdx: 0 },
        { id: "fn2", dx: 16, dy: -44, rot: 54, scale: 1.1, delayMs: 40, colorIdx: 1 },
        { id: "fn3", dx: -28, dy: -34, rot: -75, scale: 0.96, delayMs: 90, colorIdx: 2 },
        { id: "fn4", dx: 28, dy: -36, rot: 72, scale: 0.98, delayMs: 130, colorIdx: 3 },
        { id: "fn5", dx: 0, dy: -46, rot: 20, scale: 1.12, delayMs: 70, colorIdx: 0 },
        { id: "fn6", dx: -36, dy: -22, rot: -90, scale: 0.88, delayMs: 220, colorIdx: 1 },
        { id: "fn7", dx: 36, dy: -24, rot: 88, scale: 0.88, delayMs: 260, colorIdx: 2 },
        { id: "fn8", dx: -10, dy: -38, rot: -35, scale: 0.94, delayMs: 420, colorIdx: 3 },
        { id: "fn9", dx: 10, dy: -40, rot: 35, scale: 0.96, delayMs: 490, colorIdx: 0 },
    ],
    drift: [
        { id: "dr1", dx: -30, dy: -22, rot: -48, scale: 1.02, delayMs: 0, colorIdx: 0 },
        { id: "dr2", dx: 26, dy: -26, rot: 36, scale: 1.05, delayMs: 90, colorIdx: 1 },
        { id: "dr3", dx: -36, dy: -10, rot: -64, scale: 0.92, delayMs: 180, colorIdx: 2 },
        { id: "dr4", dx: 34, dy: -14, rot: 52, scale: 0.94, delayMs: 260, colorIdx: 3 },
        { id: "dr5", dx: -16, dy: -34, rot: -28, scale: 0.9, delayMs: 360, colorIdx: 0 },
        { id: "dr6", dx: 14, dy: -32, rot: 24, scale: 0.92, delayMs: 460, colorIdx: 1 },
        { id: "dr7", dx: -24, dy: -16, rot: -40, scale: 0.86, delayMs: 560, colorIdx: 2 },
        { id: "dr8", dx: 22, dy: -20, rot: 38, scale: 0.88, delayMs: 650, colorIdx: 3 },
    ],
    "orbit-float": [
        { id: "ob1", dx: -26, dy: -24, rot: -25, scale: 1.04, delayMs: 0, colorIdx: 0 },
        { id: "ob2", dx: 26, dy: -26, rot: 25, scale: 1.08, delayMs: 70, colorIdx: 1 },
        { id: "ob3", dx: -12, dy: -36, rot: -15, scale: 0.96, delayMs: 160, colorIdx: 2 },
        { id: "ob4", dx: 12, dy: -36, rot: 15, scale: 0.96, delayMs: 240, colorIdx: 3 },
        { id: "ob5", dx: -34, dy: -12, rot: -35, scale: 0.88, delayMs: 340, colorIdx: 0 },
        { id: "ob6", dx: 34, dy: -12, rot: 35, scale: 0.88, delayMs: 420, colorIdx: 1 },
        { id: "ob7", dx: 0, dy: -40, rot: 0, scale: 1.06, delayMs: 520, colorIdx: 2 },
        { id: "ob8", dx: 20, dy: -20, rot: 22, scale: 0.9, delayMs: 620, colorIdx: 3 },
    ],
    breeze: [
        { id: "bz1", dx: -22, dy: -18, rot: -14, scale: 0.92, delayMs: 0, colorIdx: 0 },
        { id: "bz2", dx: 20, dy: -22, rot: 16, scale: 0.95, delayMs: 140, colorIdx: 1 },
        { id: "bz3", dx: -12, dy: -28, rot: -10, scale: 0.88, delayMs: 280, colorIdx: 2 },
        { id: "bz4", dx: 14, dy: -30, rot: 12, scale: 0.86, delayMs: 420, colorIdx: 3 },
        { id: "bz5", dx: -26, dy: -10, rot: -18, scale: 0.84, delayMs: 560, colorIdx: 0 },
        { id: "bz6", dx: 24, dy: -14, rot: 18, scale: 0.86, delayMs: 700, colorIdx: 1 },
    ],
    firework: [
        { id: "fw1", dx: -28, dy: -28, rot: -45, scale: 1.08, delayMs: 0, colorIdx: 0 },
        { id: "fw2", dx: 28, dy: -28, rot: 45, scale: 1.08, delayMs: 40, colorIdx: 1 },
        { id: "fw3", dx: 0, dy: -40, rot: 0, scale: 1.14, delayMs: 20, colorIdx: 0 },
        { id: "fw4", dx: -36, dy: -12, rot: -70, scale: 0.94, delayMs: 100, colorIdx: 2 },
        { id: "fw5", dx: 36, dy: -12, rot: 70, scale: 0.94, delayMs: 130, colorIdx: 3 },
        { id: "fw6", dx: -16, dy: -38, rot: -24, scale: 0.96, delayMs: 260, colorIdx: 1 },
        { id: "fw7", dx: 16, dy: -38, rot: 24, scale: 0.96, delayMs: 310, colorIdx: 0 },
        { id: "fw8", dx: -24, dy: -20, rot: -38, scale: 0.88, delayMs: 480, colorIdx: 3 },
        { id: "fw9", dx: 24, dy: -20, rot: 38, scale: 0.88, delayMs: 540, colorIdx: 2 },
    ],
};
function BurstParticleGlyph({ shape, color, }) {
    switch (shape) {
        case "star":
            return (React.createElement("path", { d: "M0 -4.5 L1.2 -1.2 L4.5 0 L1.2 1.2 L0 4.5 L-1.2 1.2 L-4.5 0 L-1.2 -1.2 Z", fill: color }));
        case "snow":
            return (React.createElement("g", { stroke: color, strokeWidth: "1.05", strokeLinecap: "round" },
                React.createElement("line", { x1: "0", y1: "-4.0", x2: "0", y2: "4.0" }),
                React.createElement("line", { x1: "-3.4", y1: "-2.0", x2: "3.4", y2: "2.0" }),
                React.createElement("line", { x1: "-3.4", y1: "2.0", x2: "3.4", y2: "-2.0" }),
                React.createElement("circle", { cx: "0", cy: "0", r: "1.15", fill: color, stroke: "none" })));
        case "petal":
            return (React.createElement("path", { d: "M0 -3.8 C2.8 -4.0 3.8 -0.4 0 3.6 C-3.8 -0.4 -2.8 -4.0 0 -3.8 Z", fill: color }));
        case "heart":
            return (React.createElement("path", { d: "M0 -1.2 C-1.7 -3.6 -4.4 -1.9 -2.5 0.9 L0 3.6 L2.5 0.9 C4.4 -1.9 1.7 -3.6 0 -1.2 Z", fill: color }));
        case "bat":
            return (React.createElement("path", { d: "M0 -1.4 Q2.6 -4.2 5.2 -1.0 Q2.8 0.8 1.4 2.0 L0 2.8 L-1.4 2.0 Q-2.8 0.8 -5.2 -1.0 Q-2.6 -4.2 0 -1.4 Z", fill: color }));
        case "confetti":
            return React.createElement("rect", { x: "-3.4", y: "-1.6", width: "6.8", height: "3.2", rx: "0.8", fill: color });
        case "splash":
            return (React.createElement("path", { d: "M0 -4.2 Q2.8 0.4 2.2 2.4 A2.2 2.2 0 0 1 -2.2 2.4 Q-2.8 0.4 0 -4.2 Z", fill: color }));
        case "osmanthus":
            return (React.createElement("g", { fill: color },
                React.createElement("ellipse", { cx: "0", cy: "-2.2", rx: "1.25", ry: "1.9" }),
                React.createElement("ellipse", { cx: "0", cy: "2.2", rx: "1.25", ry: "1.9" }),
                React.createElement("ellipse", { cx: "-2.2", cy: "0", rx: "1.9", ry: "1.25" }),
                React.createElement("ellipse", { cx: "2.2", cy: "0", rx: "1.9", ry: "1.25" }),
                React.createElement("circle", { cx: "0", cy: "0", r: "0.95", fill: color, opacity: "0.68" })));
        case "leaf":
            return React.createElement("path", { d: "M0 -4.4 Q2.2 0 0 4.4 Q-2.2 0 0 -4.4 Z", fill: color });
        case "spark":
            return (React.createElement("g", null,
                React.createElement("circle", { cx: "0", cy: "0", r: "2.2", fill: color, opacity: "0.35" }),
                React.createElement("path", { d: "M0 -3.8 L0.9 -0.9 L3.8 0 L0.9 0.9 L0 3.8 L-0.9 0.9 L-3.8 0 L-0.9 -0.9 Z", fill: color })));
    }
}
function SeasonalPropArtwork({ kind, bursting = false, sizePx = 58, }) {
    const src = SEASONAL_PROP_ASSETS[kind];
    const meta = PROP_REACTION_SPECS[kind];
    const imgRef = useRef(null);
    const [loadedSrc, setLoadedSrc] = useState(null);
    const [failedSrc, setFailedSrc] = useState(null);
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- syncs cached browser HTMLImageElement decode status on mount or src change so placeholder clears immediately without flicker
    useEffect(() => {
        const el = imgRef.current;
        if (el && el.complete && el.naturalWidth > 0) {
            setLoadedSrc(src);
        }
    }, [src]);
    const isLoaded = loadedSrc === src;
    const hasFailed = failedSrc === src;
    const burstParticles = BURST_PARTICLES_BY_MOTION[meta.burstMotion];
    return (React.createElement("span", { "aria-hidden": "true", "data-pmx-seasonal-prop-artwork": kind, "data-pmx-seasonal-prop-bursting": bursting ? "1" : "0", "data-pmx-seasonal-prop-reaction": meta.reactionClass, "data-pmx-seasonal-prop-burst-motion": meta.burstMotion, className: "relative inline-flex select-none items-end justify-center overflow-visible", style: { width: sizePx, height: sizePx } },
        React.createElement("span", { className: "pointer-events-none absolute -bottom-0.5 left-1/2 z-0 -translate-x-1/2 rounded-full blur-xs transition-transform duration-200 group-hover:scale-x-95", style: {
                width: Math.round(sizePx * 0.78),
                height: Math.max(6, Math.round(sizePx * 0.13)),
                background: `radial-gradient(ellipse at center, ${meta.shadowColor} 0%, transparent 74%)`,
            } }),
        React.createElement("span", { className: `pointer-events-none absolute inset-1 z-0 rounded-full transition-all duration-300 group-hover:scale-110 group-hover:opacity-95 ${bursting && !meta.solemn ? "pmx-sprop-aura-pulse" : ""}`, style: {
                opacity: bursting ? (meta.solemn ? 0.78 : 1) : 0.56,
                transform: bursting ? (meta.solemn ? "scale(1.08)" : "scale(1.24)") : undefined,
                background: `radial-gradient(circle at 50% 56%, ${meta.glowColor} 0%, transparent 72%)`,
            } }),
        !isLoaded && !hasFailed ? (React.createElement("span", { "data-pmx-seasonal-prop-placeholder": "1", className: "pointer-events-none absolute bottom-1.5 left-1/2 z-0 -translate-x-1/2 rounded-full transition-opacity duration-200", style: {
                width: Math.round(sizePx * 0.58),
                height: Math.round(sizePx * 0.58),
                background: `radial-gradient(circle at 50% 45%, ${meta.glowColor} 0%, rgba(255,255,255,0.06) 62%, transparent 78%)`,
            } })) : null,
        React.createElement("span", { className: "relative z-10 flex h-full w-full items-end justify-center transition-transform duration-200 ease-out group-hover:-translate-y-0.5 group-hover:-rotate-[2.5deg] group-hover:scale-[1.03]" },
            React.createElement("span", { className: `flex h-full w-full items-end justify-center ${bursting ? meta.reactionClass : meta.idleClass}` }, !hasFailed ? (React.createElement("img", { ref: imgRef, src: src, width: sizePx, height: sizePx, alt: "", "aria-hidden": "true", draggable: false, decoding: "async", "data-pmx-seasonal-prop-img": kind, onLoad: () => setLoadedSrc(src), onError: () => setFailedSrc(src), className: "h-full w-full object-contain drop-shadow-xs dark:drop-shadow-sm" })) : (React.createElement("span", { "data-pmx-seasonal-prop-fallback": kind, className: "inline-flex size-9 items-center justify-center rounded-full border border-border/70 bg-popover/85 text-sm font-semibold text-foreground/90 shadow-xs backdrop-blur-xs", style: { boxShadow: `0 0 12px ${meta.glowColor}` } }, meta.glyph)))),
        bursting ? (React.createElement("span", { "aria-hidden": "true", "data-pmx-seasonal-prop-burst": "1", className: "pointer-events-none absolute inset-0 z-20 overflow-visible" }, burstParticles.map((p) => {
            const particleStyle = {
                "--pmx-bx": `${p.dx}px`,
                "--pmx-by": `${p.dy}px`,
                "--pmx-br": `${p.rot}deg`,
                "--pmx-bs": String(p.scale),
                animationDelay: `${p.delayMs}ms`,
            };
            return (React.createElement("svg", { key: p.id, width: 14, height: 14, viewBox: "-7 -7 14 14", fill: "none", "aria-hidden": "true", className: `pmx-sprop-burst-particle pmx-sprop-burst-${meta.burstMotion} pointer-events-none absolute top-1/2 left-1/2 -mt-[7px] -ml-[7px] overflow-visible`, style: particleStyle },
                React.createElement(BurstParticleGlyph, { shape: meta.burstShape, color: meta.burstColors[p.colorIdx] })));
        }))) : null));
}
