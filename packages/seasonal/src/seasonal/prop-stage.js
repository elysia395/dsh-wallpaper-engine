/**
 * Composer roof-mounted Seasonal & Festival Stage with 1:1 HiDPI 3-depth ambient particles
 * (112px tall with soft top mask, <= 22 particles, 30fps cap, strict 0-FPS idle suspension).
 */
const DEFAULT_ROOF_PROP_ANCHOR_X_RATIO = 0.84;
const DEFAULT_ROOF_PROP_WIDTH_PX = 60;
const PROP_INTERACTION_BURST_MS = 2_800;
const AMBIENT_CANVAS_HEIGHT_PX = 112;
const MAX_AMBIENT_PARTICLES = 22;
const AMBIENT_DEPTH_LAYERS = 3;
const AMBIENT_FRAME_INTERVAL_MS = 33; // ~30fps upper bound
const STAMP_PX = 48;
const DEPTH_PROFILES = [
    // Layer 0: far background (small, slow, soft-focus atmospheric depth)
    {
        scaleMin: 0.56,
        scaleMax: 0.72,
        speedMul: 0.52,
        alphaMin: 0.42,
        alphaMax: 0.58,
        swayAmp: 0.16,
        softFocus: true,
    },
    // Layer 1: mid-ground (standard clarity & velocity)
    {
        scaleMin: 0.88,
        scaleMax: 1.08,
        speedMul: 0.96,
        alphaMin: 0.72,
        alphaMax: 0.88,
        swayAmp: 0.32,
        softFocus: false,
    },
    // Layer 2: near foreground (slightly larger, brisk parallax)
    {
        scaleMin: 1.18,
        scaleMax: 1.42,
        speedMul: 1.32,
        alphaMin: 0.85,
        alphaMax: 0.98,
        swayAmp: 0.48,
        softFocus: false,
    },
];
/**
 * Resolves single-track (base season) vs dual-track (active festival + base season)
 * ambient particles within the <= 22 particle budget.
 */
function resolveAmbientParticleTracks(seasonParticleKind, festivalParticleKind, festivalId) {
    if (festivalId === null) {
        return {
            primaryKind: seasonParticleKind,
            secondaryKind: null,
            primaryShare: 1,
            isDualTrack: false,
        };
    }
    if (festivalId === "qingming") {
        return {
            primaryKind: "willow-rain",
            secondaryKind: "qingming-mist",
            primaryShare: 0.6,
            isDualTrack: true,
        };
    }
    if (festivalParticleKind === seasonParticleKind) {
        return {
            primaryKind: festivalId === "christmas" ? "christmas-sparkles" : festivalParticleKind,
            secondaryKind: festivalId === "christmas" ? "snow" : "starlight",
            primaryShare: 0.58,
            isDualTrack: true,
        };
    }
    return {
        primaryKind: festivalParticleKind,
        secondaryKind: seasonParticleKind,
        primaryShare: 0.6,
        isDualTrack: true,
    };
}
/** Splits a total particle budget (<= MAX_AMBIENT_PARTICLES) across primary & secondary tracks. */
function allocateDualTrackCounts(totalParticles, plan) {
    const clampedTotal = Math.max(0, Math.min(MAX_AMBIENT_PARTICLES, Math.round(totalParticles)));
    if (!plan.isDualTrack || plan.secondaryKind === null || clampedTotal <= 1) {
        return { primary: clampedTotal, secondary: 0 };
    }
    const primary = Math.max(1, Math.min(clampedTotal - 1, Math.round(clampedTotal * plan.primaryShare)));
    return { primary, secondary: clampedTotal - primary };
}
const PARTICLE_PALETTES = {
    sakura: ["#fbcfe8", "#f9a8d4", "#ffe4e6", "#f472b6"],
    fireflies: ["#fef08a", "#fde047", "#7dd3fc", "#bef264"],
    "maple-leaves": ["#dc2626", "#ea580c", "#f59e0b", "#b91c1c"],
    snow: ["#ffffff", "#f0f9ff", "#e0f2fe"],
    fireworks: ["#ef4444", "#fbbf24", "#fde047", "#f472b6"],
    "lantern-sparks": ["#fb923c", "#fde047", "#fef3c7", "#f97316"],
    "willow-rain": ["#6ee7b7", "#a7f3d0", "#bae6fd", "#34d399"],
    "qingming-mist": ["#a7f3d0", "#bae6fd", "#6ee7b7", "#9ab8ae"],
    "river-petals": ["#34d399", "#fbbf24", "#7dd3fc", "#6ee7b7"],
    starlight: ["#c4b5fd", "#f472b6", "#fef08a", "#93c5fd"],
    osmanthus: ["#fde047", "#fbbf24", "#fef9c3", "#f59e0b"],
    chrysanthemum: ["#facc15", "#f59e0b", "#fde68a", "#fb923c"],
    confetti: ["#facc15", "#38bdf8", "#f472b6", "#34d399"],
    hearts: ["#fb7185", "#f43f5e", "#fda4af", "#e11d48"],
    "pastel-sparkles": ["#c084fc", "#6ee7b7", "#fbcfe8", "#fde047"],
    "spooky-bats": ["#f97316", "#a855f7", "#fde047", "#c084fc"],
    "christmas-sparkles": ["#fde047", "#ef4444", "#fbbf24", "#4ade80"],
};
function isRisingParticleKind(kind) {
    return (kind === "fireflies" ||
        kind === "lantern-sparks" ||
        kind === "hearts" ||
        kind === "starlight" ||
        kind === "christmas-sparkles");
}
function usesFlutterScale(kind) {
    return (kind === "maple-leaves" ||
        kind === "sakura" ||
        kind === "confetti" ||
        kind === "chrysanthemum" ||
        kind === "osmanthus");
}
function baseDrawSizeForKind(kind) {
    switch (kind) {
        case "maple-leaves":
            return 14.5;
        case "sakura":
            return 12;
        case "snow":
            // Refined multi-scale bokeh powder snow (2.5px..8px across 3 depth layers, like AGY)
            return 6.2;
        case "fireflies":
        case "lantern-sparks":
            return 14;
        case "willow-rain":
            return 15.5;
        case "qingming-mist":
            return 11.5;
        case "fireworks":
        case "starlight":
        case "pastel-sparkles":
        case "christmas-sparkles":
            return 13.5;
        case "spooky-bats":
            return 15.5;
        case "osmanthus":
            return 10.5;
        default:
            return 12;
    }
}
function renderStampArtwork(ctx, kind, color, variantIdx, isDark) {
    const half = STAMP_PX / 2;
    ctx.save();
    ctx.translate(half, half);
    switch (kind) {
        case "snow": {
            // Photorealistic multi-scale bokeh powder snow particles (crisp pinpoints + soft powder puffs + delicate crystal flecks)
            const tintCore = isDark ? color : "#ffffff";
            const tintEdge = isDark ? "rgba(219, 234, 254, 0.52)" : "rgba(56, 189, 248, 0.48)";
            if (variantIdx % 3 === 0) {
                // Soft atmospheric radial bokeh snow puff
                const g = ctx.createRadialGradient(0, 0, 1.5, 0, 0, 18);
                g.addColorStop(0, tintCore);
                g.addColorStop(0.42, isDark ? "rgba(241, 248, 255, 0.88)" : "rgba(224, 242, 254, 0.92)");
                g.addColorStop(0.76, tintEdge);
                g.addColorStop(1, "rgba(224, 242, 254, 0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(0, 0, 18, 0, Math.PI * 2);
                ctx.fill();
            }
            else if (variantIdx % 3 === 1) {
                // Crisp distant crystalline powder speck
                const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 11.5);
                g.addColorStop(0, "#ffffff");
                g.addColorStop(0.55, isDark ? "rgba(232, 244, 255, 0.92)" : "rgba(186, 230, 253, 0.88)");
                g.addColorStop(1, "rgba(224, 242, 254, 0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
                ctx.fill();
            }
            else {
                // Ultra-fine translucent 6-point ice crystal star glint
                const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 15);
                halo.addColorStop(0, "rgba(255, 255, 255, 0.9)");
                halo.addColorStop(0.45, tintEdge);
                halo.addColorStop(1, "rgba(224, 242, 254, 0)");
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(0, 0, 15, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.88)" : "rgba(56, 189, 248, 0.72)";
                ctx.lineWidth = 1.6;
                ctx.lineCap = "round";
                for (let arm = 0; arm < 6; arm += 1) {
                    ctx.save();
                    ctx.rotate((arm * Math.PI) / 3);
                    ctx.beginPath();
                    ctx.moveTo(0, 0);
                    ctx.lineTo(0, -13.5);
                    ctx.moveTo(-3.2, -9.5);
                    ctx.lineTo(0, -6.8);
                    ctx.lineTo(3.2, -9.5);
                    ctx.stroke();
                    ctx.restore();
                }
            }
            break;
        }
        case "maple-leaves": {
            // Serrated 5-lobe red/amber maple leaf with central palmate veins
            const grad = ctx.createLinearGradient(0, -17, 0, 14);
            grad.addColorStop(0, variantIdx % 2 === 0 ? "#fb7185" : "#fbbf24");
            grad.addColorStop(0.42, color);
            grad.addColorStop(1, "#7f1d1d");
            ctx.beginPath();
            ctx.moveTo(0, -17.5);
            ctx.lineTo(2.6, -11.4);
            ctx.lineTo(5.6, -13.0);
            ctx.lineTo(4.4, -7.2);
            ctx.lineTo(13.6, -10.8);
            ctx.lineTo(11.0, -5.2);
            ctx.lineTo(16.6, -3.2);
            ctx.lineTo(10.0, 1.4);
            ctx.lineTo(12.2, 5.4);
            ctx.lineTo(5.4, 4.6);
            ctx.lineTo(6.6, 10.6);
            ctx.lineTo(1.4, 7.6);
            ctx.lineTo(0, 9.2);
            ctx.lineTo(-1.4, 7.6);
            ctx.lineTo(-6.6, 10.6);
            ctx.lineTo(-5.4, 4.6);
            ctx.lineTo(-12.2, 5.4);
            ctx.lineTo(-10.0, 1.4);
            ctx.lineTo(-16.6, -3.2);
            ctx.lineTo(-11.0, -5.2);
            ctx.lineTo(-13.6, -10.8);
            ctx.lineTo(-4.4, -7.2);
            ctx.lineTo(-5.6, -13.0);
            ctx.lineTo(-2.6, -11.4);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.strokeStyle = "rgba(124, 45, 18, 0.48)";
            ctx.lineWidth = 0.85;
            ctx.stroke();
            // Delicate palmate veins & petiole stem
            ctx.strokeStyle = "rgba(254, 243, 199, 0.56)";
            ctx.lineWidth = 0.9;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(0, 8.5);
            ctx.lineTo(0, -13.5);
            ctx.moveTo(0, 2);
            ctx.lineTo(10.8, -6.4);
            ctx.moveTo(0, 2);
            ctx.lineTo(-10.8, -6.4);
            ctx.moveTo(0, 5.2);
            ctx.lineTo(8.4, 2.2);
            ctx.moveTo(0, 5.2);
            ctx.lineTo(-8.4, 2.2);
            ctx.stroke();
            ctx.strokeStyle = "#78350f";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(0, 8.4);
            ctx.quadraticCurveTo(1.2, 13.5, 0.4, 17.5);
            ctx.stroke();
            break;
        }
        case "sakura": {
            // Cherry blossom petal with signature apical V-notch & blush gradient
            const grad = ctx.createRadialGradient(0, 6, 1, 0, -2, 17);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(0.45, color);
            grad.addColorStop(1, "#f472b6");
            ctx.beginPath();
            ctx.moveTo(0, 14.5);
            ctx.bezierCurveTo(11.5, 8.5, 13.8, -5.8, 5.4, -14.8);
            // Apical cherry blossom cleft notch
            ctx.lineTo(0, -9.8);
            ctx.lineTo(-5.4, -14.8);
            ctx.bezierCurveTo(-13.8, -5.8, -11.5, 8.5, 0, 14.5);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.strokeStyle = isDark ? "rgba(255, 241, 242, 0.42)" : "rgba(219, 39, 119, 0.25)";
            ctx.lineWidth = 0.9;
            ctx.stroke();
            // Delicate central crease
            ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(0, 11);
            ctx.quadraticCurveTo(0.8, 1, 0, -8.2);
            ctx.stroke();
            break;
        }
        case "fireflies": {
            // Soft glowing firefly bokeh halo + luminous core + gossamer wings
            const halo = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 18);
            halo.addColorStop(0, "#ffffff");
            halo.addColorStop(0.22, color);
            halo.addColorStop(0.55, isDark ? "rgba(253, 224, 71, 0.28)" : "rgba(234, 179, 8, 0.34)");
            halo.addColorStop(1, "rgba(253, 224, 71, 0)");
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, 18, 0, Math.PI * 2);
            ctx.fill();
            // Tiny translucent gossamer wings
            ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.38)" : "rgba(186, 230, 253, 0.52)";
            ctx.beginPath();
            ctx.ellipse(-4.2, -3.6, 4.4, 1.9, -0.55, 0, Math.PI * 2);
            ctx.ellipse(4.2, -3.6, 4.4, 1.9, 0.55, 0, Math.PI * 2);
            ctx.fill();
            // Crisp incandescent core
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(0, 0.6, 3.1, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case "willow-rain": {
            if (variantIdx % 2 === 0) {
                // Qingming slanted silver-jade fine spring rain silk thread
                ctx.rotate(0.26);
                const grad = ctx.createLinearGradient(0, -17, 0, 17);
                grad.addColorStop(0, "rgba(186, 230, 253, 0)");
                grad.addColorStop(0.45, isDark ? "rgba(186, 230, 253, 0.84)" : "rgba(14, 116, 144, 0.58)");
                grad.addColorStop(1, "rgba(110, 231, 183, 0.08)");
                ctx.strokeStyle = grad;
                ctx.lineWidth = 2.0;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(0, -16.5);
                ctx.lineTo(0, 16.5);
                ctx.stroke();
            }
            else {
                // Tender slender Qingming willow leaf
                ctx.rotate(-0.22);
                const grad = ctx.createLinearGradient(0, -16, 0, 16);
                grad.addColorStop(0, "#a7f3d0");
                grad.addColorStop(0.5, color);
                grad.addColorStop(1, "#059669");
                ctx.beginPath();
                ctx.moveTo(0, -16);
                ctx.quadraticCurveTo(6.2, -2, 0, 16);
                ctx.quadraticCurveTo(-6.2, -2, 0, -16);
                ctx.closePath();
                ctx.fillStyle = grad;
                ctx.fill();
                ctx.strokeStyle = "rgba(236, 253, 245, 0.5)";
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(0, -13);
                ctx.lineTo(0, 13);
                ctx.stroke();
            }
            break;
        }
        case "qingming-mist": {
            if (variantIdx % 2 === 0) {
                // Soft solemn pale celadon spring-mist droplet
                const g = ctx.createRadialGradient(-2, -2, 0.5, 0, 0, 12);
                g.addColorStop(0, "rgba(236, 253, 245, 0.9)");
                g.addColorStop(0.5, color);
                g.addColorStop(1, "rgba(167, 243, 208, 0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(0, 0, 12, 0, Math.PI * 2);
                ctx.fill();
            }
            else {
                // Whisper-delicate pale celadon willow leaf drifting gently
                ctx.rotate(-0.3);
                ctx.beginPath();
                ctx.moveTo(0, -14);
                ctx.quadraticCurveTo(4.8, -1, 0, 14);
                ctx.quadraticCurveTo(-4.8, -1, 0, -14);
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
            }
            break;
        }
        case "fireworks":
        case "starlight":
        case "pastel-sparkles":
        case "christmas-sparkles": {
            // Radiant 4/8-point starburst + soft colored bokeh aura
            const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
            halo.addColorStop(0, "#ffffff");
            halo.addColorStop(0.32, color);
            halo.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(0, -16);
            ctx.quadraticCurveTo(1.8, -1.8, 16, 0);
            ctx.quadraticCurveTo(1.8, 1.8, 0, 16);
            ctx.quadraticCurveTo(-1.8, 1.8, -16, 0);
            ctx.quadraticCurveTo(-1.8, -1.8, 0, -16);
            ctx.closePath();
            ctx.fill();
            if (kind === "fireworks" || kind === "christmas-sparkles") {
                ctx.strokeStyle = "#fef9c3";
                ctx.lineWidth = 1.4;
                ctx.lineCap = "round";
                for (let i = 0; i < 4; i += 1) {
                    const a = Math.PI / 4 + (i * Math.PI) / 2;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
                    ctx.lineTo(Math.cos(a) * 11.5, Math.sin(a) * 11.5);
                    ctx.stroke();
                }
            }
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case "lantern-sparks": {
            const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
            halo.addColorStop(0, "#fffbeb");
            halo.addColorStop(0.35, color);
            halo.addColorStop(1, "rgba(251, 146, 60, 0)");
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, 16, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#fffbeb";
            ctx.beginPath();
            ctx.moveTo(0, -10);
            ctx.lineTo(4.2, 0);
            ctx.lineTo(0, 10);
            ctx.lineTo(-4.2, 0);
            ctx.closePath();
            ctx.fill();
            break;
        }
        case "osmanthus": {
            // Unmistakable 4-petal tiny golden osmanthus cross-floret
            for (let i = 0; i < 4; i += 1) {
                ctx.save();
                ctx.rotate((i * Math.PI) / 2);
                ctx.beginPath();
                ctx.ellipse(0, -7.2, 4.4, 6.2, 0, 0, Math.PI * 2);
                ctx.fillStyle = color;
                ctx.fill();
                ctx.restore();
            }
            ctx.fillStyle = "#d97706";
            ctx.beginPath();
            ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case "chrysanthemum": {
            const grad = ctx.createLinearGradient(0, -15, 0, 15);
            grad.addColorStop(0, "#fef9c3");
            grad.addColorStop(0.5, color);
            grad.addColorStop(1, "#d97706");
            ctx.beginPath();
            ctx.moveTo(0, -15.5);
            ctx.bezierCurveTo(5.6, -11, 5.2, 8, 0, 15.5);
            ctx.bezierCurveTo(-5.2, 8, -5.6, -11, 0, -15.5);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();
            break;
        }
        case "river-petals": {
            if (variantIdx % 2 === 0) {
                ctx.rotate(0.35);
                ctx.beginPath();
                ctx.moveTo(0, -15);
                ctx.quadraticCurveTo(6.5, -1, 0, 15);
                ctx.quadraticCurveTo(-6.5, -1, 0, -15);
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
            }
            else {
                const halo = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 14);
                halo.addColorStop(0, "#ffffff");
                halo.addColorStop(0.4, color);
                halo.addColorStop(1, "rgba(255,255,255,0)");
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(0, 0, 14, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        }
        case "hearts": {
            const grad = ctx.createLinearGradient(-10, -12, 10, 14);
            grad.addColorStop(0, "#ffe4e6");
            grad.addColorStop(0.38, color);
            grad.addColorStop(1, "#be123c");
            ctx.beginPath();
            ctx.moveTo(0, 12.5);
            ctx.bezierCurveTo(-16.5, 1.5, -13.5, -15.5, 0, -5.2);
            ctx.bezierCurveTo(13.5, -15.5, 16.5, 1.5, 0, 12.5);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
            ctx.beginPath();
            ctx.ellipse(-4.6, -4.6, 2.4, 1.4, -0.5, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case "confetti": {
            ctx.rotate(0.28);
            const grad = ctx.createLinearGradient(-12, -5, 12, 5);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(0.25, color);
            grad.addColorStop(1, color);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(-12, -5.2, 24, 10.4, 2.5);
            ctx.fill();
            break;
        }
        case "spooky-bats": {
            if (variantIdx % 2 === 0) {
                // Scalloped-wing mini Halloween bat silhouette
                ctx.fillStyle = isDark ? "#c084fc" : "#581c87";
                ctx.beginPath();
                ctx.moveTo(0, -4);
                ctx.lineTo(3, -8.5);
                ctx.lineTo(4.6, -3.6);
                ctx.quadraticCurveTo(11, -11, 18.5, -4);
                ctx.quadraticCurveTo(13.5, 1, 11.2, 5.6);
                ctx.quadraticCurveTo(7.4, 1.8, 4.4, 5.2);
                ctx.lineTo(0, 8.5);
                ctx.lineTo(-4.4, 5.2);
                ctx.quadraticCurveTo(-7.4, 1.8, -11.2, 5.6);
                ctx.quadraticCurveTo(-13.5, 1, -18.5, -4);
                ctx.quadraticCurveTo(-11, -11, -4.6, -3.6);
                ctx.lineTo(-3, -8.5);
                ctx.closePath();
                ctx.fill();
                // Tiny glowing amber eyes
                ctx.fillStyle = "#fde047";
                ctx.beginPath();
                ctx.arc(-2, -1.6, 1.1, 0, Math.PI * 2);
                ctx.arc(2, -1.6, 1.1, 0, Math.PI * 2);
                ctx.fill();
            }
            else {
                const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 14);
                halo.addColorStop(0, "#fef08a");
                halo.addColorStop(0.42, color);
                halo.addColorStop(1, "rgba(249, 115, 22, 0)");
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(0, 0, 14, 0, Math.PI * 2);
                ctx.fill();
            }
            break;
        }
    }
    ctx.restore();
}
function buildStampSet(kind, isDark) {
    if (typeof document === "undefined")
        return null;
    const palette = PARTICLE_PALETTES[kind] ?? PARTICLE_PALETTES.snow;
    const crisp = [];
    const soft = [];
    for (let i = 0; i < palette.length; i += 1) {
        const color = palette[i] ?? "#ffffff";
        const sharpCanvas = document.createElement("canvas");
        sharpCanvas.width = STAMP_PX;
        sharpCanvas.height = STAMP_PX;
        const sharpCtx = sharpCanvas.getContext("2d");
        if (sharpCtx) {
            renderStampArtwork(sharpCtx, kind, color, i, isDark);
        }
        crisp.push(sharpCanvas);
        // Pre-bake far-depth soft-focus stamp once (zero per-frame filter cost!)
        const blurCanvas = document.createElement("canvas");
        blurCanvas.width = STAMP_PX;
        blurCanvas.height = STAMP_PX;
        const blurCtx = blurCanvas.getContext("2d");
        if (blurCtx) {
            blurCtx.save();
            if ("filter" in blurCtx) {
                blurCtx.filter = "blur(1.25px)";
            }
            blurCtx.globalAlpha = 0.88;
            blurCtx.drawImage(sharpCanvas, 0, 0);
            blurCtx.restore();
        }
        soft.push(blurCanvas);
    }
    return { crisp, soft };
}
function pickDepthLayer(index, total) {
    const frac = index / Math.max(1, total);
    if (frac < 0.36)
        return 0;
    if (frac < 0.77)
        return 1;
    return 2;
}
function spawnParticle(width, height, kind, track, layer, randomY) {
    const profile = DEPTH_PROFILES[layer];
    const palette = PARTICLE_PALETTES[kind] ?? PARTICLE_PALETTES.snow;
    const isRising = isRisingParticleKind(kind);
    const scale = profile.scaleMin + Math.random() * (profile.scaleMax - profile.scaleMin);
    const drawSize = baseDrawSizeForKind(kind) * scale;
    const baseVy = kind === "willow-rain"
        ? 1.15 + Math.random() * 0.75
        : kind === "qingming-mist"
            ? 0.28 + Math.random() * 0.34
            : isRising
                ? -(0.22 + Math.random() * 0.34)
                : 0.3 + Math.random() * 0.48;
    const baseVx = kind === "willow-rain" ? -(0.28 + Math.random() * 0.2) : (Math.random() - 0.5) * 0.42;
    return {
        track,
        kind,
        x: Math.random() * width,
        y: randomY ? Math.random() * height : isRising ? height + drawSize : -drawSize,
        vx: baseVx * profile.speedMul,
        vy: baseVy * profile.speedMul,
        layer,
        scale,
        drawSize,
        rot: kind === "willow-rain" || kind === "qingming-mist" ? 0 : Math.random() * Math.PI * 2,
        vrot: kind === "willow-rain" || kind === "qingming-mist" || kind === "fireflies"
            ? 0
            : (Math.random() - 0.5) * 0.036 * profile.speedMul,
        phase: Math.random() * Math.PI * 2,
        vphase: 0.032 + Math.random() * 0.028,
        flutterPhase: Math.random() * Math.PI * 2,
        alpha: profile.alphaMin + Math.random() * (profile.alphaMax - profile.alphaMin),
        variantIdx: Math.floor(Math.random() * palette.length),
    };
}
function mountAmbientCanvasLoop(canvas, trackPlan, accumulationKind, festivalId) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return () => { };
    let cssWidth = Math.max(180, Math.round(canvas.getBoundingClientRect().width || 480));
    const cssHeight = AMBIENT_CANVAS_HEIGHT_PX;
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let isDark = seasonalIsDarkTheme();
    let primaryStamps = buildStampSet(trackPlan.primaryKind, isDark);
    let secondaryStamps = trackPlan.secondaryKind
        ? buildStampSet(trackPlan.secondaryKind, isDark)
        : null;
    const applyCanvasSize = (nextWidth) => {
        const clampedWidth = Math.max(180, Math.round(nextWidth));
        dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        cssWidth = clampedWidth;
        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (canvas.width !== targetW)
            canvas.width = targetW;
        if (canvas.height !== targetH)
            canvas.height = targetH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    applyCanvasSize(cssWidth);
    const desiredCount = (w) => Math.min(MAX_AMBIENT_PARTICLES, Math.max(12, Math.round(w / 38)));
    const particles = [];
    const syncParticleCount = (w) => {
        const total = desiredCount(w);
        const { primary, secondary } = allocateDualTrackCounts(total, trackPlan);
        particles.length = 0;
        for (let i = 0; i < primary; i += 1) {
            particles.push(spawnParticle(w, cssHeight, trackPlan.primaryKind, "primary", pickDepthLayer(i, primary), true));
        }
        if (trackPlan.secondaryKind !== null) {
            for (let i = 0; i < secondary; i += 1) {
                particles.push(spawnParticle(w, cssHeight, trackPlan.secondaryKind, "secondary", pickDepthLayer(i, secondary), true));
            }
        }
        particles.sort((a, b) => a.layer - b.layer);
    };
    syncParticleCount(cssWidth);
    const unobserveResize = seasonalObserveResizeArray(canvas, (entries) => {
        const entry = entries[0];
        if (!entry)
            return;
        const measuredW = entry.contentRect.width;
        if (measuredW > 20 && Math.abs(measuredW - cssWidth) >= 2) {
            applyCanvasSize(measuredW);
            syncParticleCount(cssWidth);
        }
    });
    const themeObserver = typeof MutationObserver === "function"
        ? new MutationObserver(() => {
            const nextDark = seasonalIsDarkTheme();
            if (nextDark !== isDark) {
                isDark = nextDark;
                primaryStamps = buildStampSet(trackPlan.primaryKind, isDark);
                secondaryStamps = trackPlan.secondaryKind
                    ? buildStampSet(trackPlan.secondaryKind, isDark)
                    : null;
            }
        })
        : null;
    themeObserver?.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
    });
    // seasonalIsDarkTheme() prioritizes body[data-we-theme-mode]; observe it alongside
    // the html class so dark/light stamp palettes refresh on themeMode-only changes.
    if (themeObserver && document.body) {
        themeObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-we-theme-mode", "data-ds-dark-theme"],
        });
    }
    let rafId = 0;
    let lastTs = 0;
    const tick = (ts) => {
        if (seasonalIsLowPowerOrOccluded()) {
            ctx.clearRect(0, 0, cssWidth, cssHeight);
            rafId = 0;
            return;
        }
        if (ts - lastTs >= AMBIENT_FRAME_INTERVAL_MS) {
            const dt = lastTs === 0 ? 1 : Math.min(2.2, (ts - lastTs) / AMBIENT_FRAME_INTERVAL_MS);
            lastTs = ts;
            const currentDpr = Math.min(window.devicePixelRatio || 1, 2.5);
            if (Math.abs(currentDpr - dpr) > 0.01) {
                applyCanvasSize(cssWidth);
            }
            ctx.clearRect(0, 0, cssWidth, cssHeight);
            for (let i = 0; i < particles.length; i += 1) {
                const p = particles[i];
                if (!p)
                    continue;
                const pRising = isRisingParticleKind(p.kind);
                const pFlutter = usesFlutterScale(p.kind);
                const profile = DEPTH_PROFILES[p.layer];
                p.phase += p.vphase * dt;
                p.flutterPhase += 0.065 * dt;
                const sway = p.kind === "willow-rain" ? 0 : Math.sin(p.phase) * profile.swayAmp;
                p.x += (p.vx + sway) * dt;
                p.y += p.vy * dt;
                p.rot += p.vrot * dt;
                const margin = p.drawSize + 10;
                // Real-time roof collision deposition: dispatch by festivalId FIRST so southern-hemisphere
                // seasons never drop festival particles (snow/osmanthus/confetti/bats/petals).
                if (!pRising && p.y >= cssHeight - 2) {
                    if (p.x >= 0 && p.x <= cssWidth) {
                        if (festivalId !== null) {
                            emitRoofParticleLanding({
                                xNorm: p.x / Math.max(1, cssWidth),
                                weight: 0.14 + p.layer * 0.08,
                                kind: accumulationKind,
                                festivalId,
                            });
                        }
                        else {
                            const targetAcc = p.kind === "snow"
                                ? "winter-snow"
                                : p.kind === "maple-leaves"
                                    ? "autumn-leaves"
                                    : p.kind === "sakura"
                                        ? "sakura-petals"
                                        : null;
                            if (targetAcc) {
                                emitRoofParticleLanding({
                                    xNorm: p.x / Math.max(1, cssWidth),
                                    weight: 0.14 + p.layer * 0.08,
                                    kind: targetAcc,
                                    festivalId: null,
                                });
                            }
                        }
                    }
                    particles[i] = spawnParticle(cssWidth, cssHeight, p.kind, p.track, p.layer, false);
                    continue;
                }
                if ((pRising && p.y < -margin) || p.x < -margin - 8 || p.x > cssWidth + margin + 8) {
                    particles[i] = spawnParticle(cssWidth, cssHeight, p.kind, p.track, p.layer, false);
                    continue;
                }
                const stampSet = p.track === "secondary" ? secondaryStamps : primaryStamps;
                const bank = profile.softFocus ? stampSet?.soft : stampSet?.crisp;
                const stamp = bank?.[p.variantIdx % Math.max(1, bank.length)];
                if (!stamp)
                    continue;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                if (pFlutter) {
                    const flipX = 0.48 + 0.52 * Math.abs(Math.cos(p.flutterPhase));
                    ctx.scale(flipX, 1);
                }
                const pulse = pRising ? 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(p.phase * 1.6)) : 1;
                ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * pulse));
                const halfDraw = p.drawSize / 2;
                ctx.drawImage(stamp, -halfDraw, -halfDraw, p.drawSize, p.drawSize);
                ctx.restore();
            }
        }
        rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
        if (rafId)
            window.cancelAnimationFrame(rafId);
        unobserveResize();
        themeObserver?.disconnect();
        ctx.clearRect(0, 0, cssWidth, cssHeight);
    };
}
function AmbientSeasonalCanvas({ kind, seasonParticleKind, accumulationKind, festivalId, suspended, }) {
    const canvasRef = React.useRef(null);
    const trackPlan = resolveAmbientParticleTracks(seasonParticleKind, kind, festivalId);
    const { primaryKind, secondaryKind, primaryShare, isDualTrack } = trackPlan;
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- drives HiDPI Canvas2D 3-depth single/dual-track ambient particle RAF loop and ResizeObserver sizing
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || suspended)
            return;
        return mountAmbientCanvasLoop(canvas, { primaryKind, secondaryKind, primaryShare, isDualTrack }, accumulationKind, festivalId);
    }, [
        accumulationKind,
        festivalId,
        isDualTrack,
        primaryKind,
        primaryShare,
        secondaryKind,
        suspended,
    ]);
    if (suspended)
        return null;
    return (React.createElement("canvas", { ref: canvasRef, "aria-hidden": "true", "data-pmx-ambient-canvas": "1", "data-pmx-ambient-kind": primaryKind, "data-pmx-ambient-dual": isDualTrack ? "1" : "0", "data-pmx-ambient-secondary-kind": secondaryKind ?? "", "data-pmx-ambient-layers": String(AMBIENT_DEPTH_LAYERS), className: "we-pmx-seasonal-ambient-canvas", style: {
            maskImage: "linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.55) 20%, #000 42%, #000 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.55) 20%, #000 42%, #000 100%)",
        } }));
}
function mountStageWidthObserver(el, onWidth) {
    const initial = Math.round(el.getBoundingClientRect().width);
    if (initial > 40)
        onWidth(initial);
    return seasonalObserveResizeArray(el, (entries) => {
        const w = Math.round(entries[0]?.contentRect.width ?? 0);
        if (w > 40)
            onWidth(w);
    });
}
function ComposerSeasonalPropStage({ hidden = false, hasTopDrawerOverlap = false, snapshotOverride, bubbleOverride, burstingOverride = false, }) {
    seasonalUseLocaleRevision();
    const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
    const stageRef = React.useRef(null);
    const [stageWidthPx, setStageWidthPx] = React.useState(640);
    const [suspended, setSuspended] = React.useState(() => seasonalIsLowPowerOrOccluded());
    const [dismissedBurstSeq, setDismissedBurstSeq] = React.useState(0);
    const [dismissedBubbleSeq, setDismissedBubbleSeq] = React.useState(0);
    const snapshot = snapshotOverride ?? bridge.snapshot;
    const shouldRender = !hidden && !hasTopDrawerOverlap && snapshot.active;
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- tracks live roof stage width for zero-overlap pet-to-prop arrival bounds
    React.useEffect(() => {
        const el = stageRef.current;
        if (!el || !shouldRender || snapshotOverride)
            return;
        return mountStageWidthObserver(el, (nextW) => {
            setStageWidthPx((prev) => (Math.abs(prev - nextW) >= 4 ? nextW : prev));
        });
    }, [shouldRender, snapshotOverride]);
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- observes host low-power, occlusion, focus, visibility, and reduced-motion signals so ambient particles drop to 0 FPS immediately
    React.useEffect(() => {
        if (typeof document === "undefined" || typeof window === "undefined")
            return;
        const sync = () => setSuspended(seasonalIsLowPowerOrOccluded());
        sync();
        const observer = typeof MutationObserver === "function" ? new MutationObserver(sync) : null;
        observer?.observe(document.documentElement, {
            attributes: true,
            attributeFilter: [
                "data-pmx-gpu",
                "data-prismux-gpu",
                "data-pmx-occluded",
                "data-pmx-window-blurred",
                "data-pmx-reduced-motion",
            ],
        });
        const mediaQuery = typeof window.matchMedia === "function"
            ? window.matchMedia("(prefers-reduced-motion: reduce)")
            : null;
        mediaQuery?.addEventListener?.("change", sync);
        document.addEventListener("visibilitychange", sync);
        window.addEventListener("focus", sync);
        window.addEventListener("blur", sync);
        return () => {
            observer?.disconnect();
            mediaQuery?.removeEventListener?.("change", sync);
            document.removeEventListener("visibilitychange", sync);
            window.removeEventListener("focus", sync);
            window.removeEventListener("blur", sync);
        };
    }, []);
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- registers the mounted roof prop anchor into the external seasonal bridge registry for pet plugin coordination
    React.useEffect(() => {
        if (snapshotOverride)
            return;
        if (!shouldRender) {
            registerSeasonalRoofProp(null);
            return;
        }
        registerSeasonalRoofProp({
            propId: `roof:${snapshot.propKind}`,
            propKind: snapshot.propKind,
            anchorXRatio: DEFAULT_ROOF_PROP_ANCHOR_X_RATIO,
            propWidthPx: DEFAULT_ROOF_PROP_WIDTH_PX,
            stageWidthPx,
            labelZh: snapshot.propNameZh,
            labelEn: snapshot.propNameEn,
        });
        return () => {
            registerSeasonalRoofProp(null);
        };
    }, [
        shouldRender,
        snapshot.propKind,
        snapshot.propNameEn,
        snapshot.propNameZh,
        snapshotOverride,
        stageWidthPx,
    ]);
    const lastSeq = bridge.lastInteraction?.seq ?? 0;
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- schedules ephemeral burst (2.8s synced with pet play) and standalone bubble auto-dismiss timers
    React.useEffect(() => {
        if (lastSeq === 0 || snapshotOverride)
            return;
        const burstTimer = window.setTimeout(() => setDismissedBurstSeq(lastSeq), PROP_INTERACTION_BURST_MS);
        const bubbleTimer = window.setTimeout(() => setDismissedBubbleSeq(lastSeq), 4_200);
        return () => {
            window.clearTimeout(burstTimer);
            window.clearTimeout(bubbleTimer);
        };
    }, [lastSeq, snapshotOverride]);
    if (!shouldRender)
        return null;
    const isBursting = burstingOverride || (!snapshotOverride && lastSeq > 0 && dismissedBurstSeq !== lastSeq);
    // Ownership rule: whenever actor==="pet" OR an active pet is mounted, the pet owns the speech bubble.
    const suppressPropBubble = bubbleOverride === undefined &&
        (bridge.hasActivePet || bridge.lastInteraction?.actor === "pet");
    const isZhLocale = seasonalIsZh();
    const activeBubble = bubbleOverride !== undefined
        ? bubbleOverride
        : !suppressPropBubble && !snapshotOverride && lastSeq > 0 && dismissedBubbleSeq !== lastSeq
            ? ((isZhLocale ? bridge.lastInteraction?.messageZh : bridge.lastInteraction?.messageEn) ??
                null)
            : null;
    const showAmbientParticles = !snapshotOverride;
    // 左键双击（或键盘 Enter / Space、辅助技术的合成 click）才呼出侧栏并记一次互动：
    // 屋檐摆件在输入区边缘，指针单击很容易在点输入框时误触；双击保留入口但显著降低误开概率。
    const activateSeasonalProp = () => {
        if (typeof wallSidebarToggle === "function") {
            try { wallSidebarToggle(); } catch { /* ignore */ }
        }
        triggerSeasonalPropInteraction({
            propId: `roof:${snapshot.propKind}`,
            actor: "user",
            action: "click",
        });
    };
    return (React.createElement("div", { ref: stageRef, "data-pmx-seasonal-roof-stage": "1", "data-pmx-seasonal-prop": snapshot.propKind, "data-pmx-seasonal-festival": snapshot.festival?.id ?? "none", className: "we-pmx-seasonal-prop-stage" },
        showAmbientParticles ? (React.createElement(AmbientSeasonalCanvas, { kind: snapshot.particleKind, seasonParticleKind: snapshot.season.particleKind, accumulationKind: snapshot.accumulationKind, festivalId: snapshot.festival?.id ?? null, suspended: suspended })) : null,
        React.createElement("div", { className: "we-pmx-seasonal-prop-anchor", style: { left: `${(DEFAULT_ROOF_PROP_ANCHOR_X_RATIO * 100).toFixed(1)}%` } },
            activeBubble ? (React.createElement("div", { role: "status", "data-pmx-seasonal-bubble": "1", className: "we-pmx-seasonal-bubble pmx-pet-bubble-pop" },
                React.createElement("span", null, activeBubble),
                React.createElement("span", { "aria-hidden": "true", className: "we-pmx-seasonal-bubble-tail" }))) : null,
            React.createElement("button", { type: "button", "data-pmx-seasonal-prop-button": snapshot.propKind,
                // oxlint-disable-next-line prismux/no-native-title-tooltip -- roof easter egg button provides compact hover hint without mounting a tooltip portal over the composer
                title: `${seasonalIsZh() ? snapshot.propNameZh : snapshot.propNameEn} · ${seasonalIsZh() ? snapshot.propHintZh : snapshot.propHintEn} · ${seasonalT("双击切换壁纸侧边栏")}`, "aria-label": `${seasonalIsZh() ? snapshot.propNameZh : snapshot.propNameEn}: ${seasonalIsZh() ? snapshot.propHintZh : snapshot.propHintEn}`,
                onDoubleClick: (e) => {
                    if (e && typeof e.button === "number" && e.button !== 0) return;
                    activateSeasonalProp();
                },
                // 指针单击（detail >= 1）不激活；辅助技术/程序化 click 的 detail 为 0，
                // 仍需保留可用的激活路径。键盘 Enter / Space 由下面的 onKeyDown 处理，
                // 已 preventDefault 掉原生合成 click，不会重复触发。
                onClick: (e) => {
                    if (e && e.detail === 0) activateSeasonalProp();
                },
                onKeyDown: (e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    activateSeasonalProp();
                }, className: "we-pmx-seasonal-prop-btn" },
                React.createElement(SeasonalPropArtwork, { kind: snapshot.propKind, bursting: isBursting, sizePx: DEFAULT_ROOF_PROP_WIDTH_PX })))));
}
