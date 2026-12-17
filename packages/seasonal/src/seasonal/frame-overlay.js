/**
 * Composer Seasonal Frame & 1:1 HiDPI Context-Linked Roof Buildup Overlay.
 * Supports dual-layer glass splitting (`layer="roof"` outer / `layer="frame"` inner) and 12 festivals.
 */
const ROOF_CANVAS_HEIGHT_PX = 46;
const ROOF_BASELINE_Y = 30;
const COMPACTION_BURST_DURATION_MS = 1_150;
const COMPACTION_SETTLE_DURATION_MS = 520;
const AUTUMN_LEAF_PALETTE = ["#dc2626", "#ea580c", "#f59e0b", "#b91c1c", "#eab308"];
const SAKURA_PETAL_PALETTE = ["#fff1f2", "#fbcfe8", "#f9a8d4", "#f472b6"];
const QINGMING_WILLOW_PALETTE = ["#86efac", "#6ee7b7", "#a7f3d0", "#6c9a8b"];
const FESTIVAL_FRAME_OVERLAY_STYLES = {
    "spring-festival": {
        radialBg: "radial-gradient(150px 88px at 100% 4%, rgba(239,68,68,0.18), rgba(251,191,36,0.06) 54%, transparent 78%), radial-gradient(130px 76px at 0% 96%, rgba(251,191,36,0.15), rgba(239,68,68,0.06) 54%, transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(251,191,36,0.28), inset -1px 0 0 rgba(239,68,68,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(180, 83, 9, 0.26))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(153, 27, 27, 0.22))",
    },
    "lantern-festival": {
        radialBg: "radial-gradient(150px 88px at 100% 4%, rgba(251,146,60,0.18), rgba(253,224,71,0.06) 54%, transparent 78%), radial-gradient(128px 76px at 0% 96%, rgba(253,224,71,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(253,224,71,0.26), inset -1px 0 0 rgba(251,146,60,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(180, 83, 9, 0.24))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(154, 52, 18, 0.2))",
    },
    qingming: {
        radialBg: "radial-gradient(148px 90px at 100% 8%, rgba(108,154,139,0.14), transparent 76%), radial-gradient(118px 74px at 0% 94%, rgba(154,184,174,0.11), transparent 74%)",
        insetShadow: "inset 0 1px 0 rgba(154,184,174,0.22)",
        trFilterCss: "drop-shadow(0 1px 3px rgba(6, 95, 70, 0.16))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(6, 95, 70, 0.14))",
        maxCornerOpacity: 0.78,
    },
    "dragon-boat": {
        radialBg: "radial-gradient(150px 88px at 100% 6%, rgba(16,185,129,0.17), rgba(110,231,183,0.06) 54%, transparent 78%), radial-gradient(126px 76px at 0% 94%, rgba(5,150,105,0.13), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(52,211,153,0.26), inset -1px 0 0 rgba(16,185,129,0.16)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(6, 78, 59, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(6, 78, 59, 0.18))",
    },
    qixi: {
        radialBg: "radial-gradient(150px 88px at 100% 6%, rgba(167,139,250,0.18), rgba(244,114,182,0.06) 54%, transparent 78%), radial-gradient(128px 76px at 0% 94%, rgba(244,114,182,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(196,181,253,0.26), inset -1px 0 0 rgba(244,114,182,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(76, 29, 149, 0.24))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(131, 24, 67, 0.18))",
    },
    "mid-autumn": {
        radialBg: "radial-gradient(154px 92px at 100% 6%, rgba(250,204,21,0.18), rgba(254,243,199,0.07) 54%, transparent 78%), radial-gradient(130px 78px at 0% 94%, rgba(245,158,11,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(254,240,138,0.3), inset -1px 0 0 rgba(245,158,11,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(146, 64, 14, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(146, 64, 14, 0.18))",
    },
    "double-ninth": {
        radialBg: "radial-gradient(152px 90px at 100% 6%, rgba(234,179,8,0.17), rgba(217,119,6,0.06) 54%, transparent 78%), radial-gradient(128px 78px at 0% 94%, rgba(245,158,11,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(250,204,21,0.26), inset -1px 0 0 rgba(217,119,6,0.16)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(120, 53, 15, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(120, 53, 15, 0.18))",
    },
    "new-year": {
        radialBg: "radial-gradient(152px 90px at 100% 6%, rgba(250,204,21,0.17), rgba(125,211,252,0.07) 54%, transparent 78%), radial-gradient(128px 78px at 0% 94%, rgba(56,189,248,0.15), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(254,240,138,0.28), inset -1px 0 0 rgba(125,211,252,0.2)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(30, 64, 175, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(146, 64, 14, 0.18))",
    },
    valentines: {
        radialBg: "radial-gradient(152px 90px at 100% 6%, rgba(251,113,133,0.18), rgba(253,164,175,0.07) 54%, transparent 78%), radial-gradient(128px 78px at 0% 94%, rgba(244,63,94,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(253,164,175,0.28), inset -1px 0 0 rgba(251,113,133,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(136, 19, 55, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(136, 19, 55, 0.18))",
    },
    easter: {
        radialBg: "radial-gradient(152px 90px at 100% 6%, rgba(192,132,252,0.17), rgba(110,231,183,0.07) 54%, transparent 78%), radial-gradient(128px 78px at 0% 94%, rgba(110,231,183,0.14), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(216,180,254,0.26), inset -1px 0 0 rgba(110,231,183,0.18)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(91, 33, 182, 0.18))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(5, 150, 105, 0.16))",
    },
    halloween: {
        radialBg: "radial-gradient(152px 90px at 100% 6%, rgba(168,85,247,0.18), rgba(249,115,22,0.06) 54%, transparent 78%), radial-gradient(128px 78px at 0% 94%, rgba(249,115,22,0.13), transparent 76%)",
        insetShadow: "inset 0 1px 0 rgba(192,132,252,0.24), inset -1px 0 0 rgba(249,115,22,0.16)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(88, 28, 135, 0.28))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(88, 28, 135, 0.24))",
    },
    christmas: {
        radialBg: "radial-gradient(156px 96px at 100% 6%, rgba(186,230,253,0.2), rgba(52,211,153,0.07) 54%, transparent 78%), radial-gradient(132px 84px at 0% 96%, rgba(52,211,153,0.15), rgba(186,230,253,0.06) 54%, transparent 78%)",
        insetShadow: "inset 0 1px 0 rgba(224,242,254,0.32), inset -1px 0 0 rgba(52,211,153,0.2)",
        trFilterCss: "drop-shadow(0 1px 4px rgba(20, 83, 45, 0.22))",
        blFilterCss: "drop-shadow(0 1px 3px rgba(20, 83, 45, 0.2))",
    },
};
/**
 * Computes winter snow height in CSS px along `xNorm` in [0..1].
 * Keeps `< 4%` center clear, converges 4..10% to a full thin layer at 10%, thickens to 100%.
 */
function computeWinterSnowEnvelope(xNorm, ratio) {
    return computeSculptedWinterProfile(xNorm, ratio);
}
/** Computes organic botanical & midsummer pile height along the unified 10% buildup curve. */
function computeBotanicalPileEnvelope(xNorm, ratio) {
    return computeSculptedBotanicalProfile(xNorm, ratio);
}
function drawMapleLeafGlyph(ctx, x, y, scale, rot, fill, isGinkgo, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    if (isGinkgo) {
        ctx.beginPath();
        ctx.moveTo(0, 5.5);
        ctx.quadraticCurveTo(-7.2, 0.5, -6.2, -5.2);
        ctx.quadraticCurveTo(-2.4, -7.2, -0.4, -4.4);
        ctx.lineTo(0, -2.5);
        ctx.lineTo(0.4, -4.4);
        ctx.quadraticCurveTo(2.4, -7.2, 6.2, -5.2);
        ctx.quadraticCurveTo(7.2, 0.5, 0, 5.5);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
    }
    else {
        ctx.beginPath();
        ctx.moveTo(0, -8.4);
        ctx.lineTo(1.7, -3.8);
        ctx.lineTo(6.6, -5.4);
        ctx.lineTo(4.3, -1.0);
        ctx.lineTo(8.2, 1.4);
        ctx.lineTo(3.0, 2.5);
        ctx.lineTo(3.6, 5.8);
        ctx.lineTo(0, 3.8);
        ctx.lineTo(-3.6, 5.8);
        ctx.lineTo(-3.0, 2.5);
        ctx.lineTo(-8.2, 1.4);
        ctx.lineTo(-4.3, -1.0);
        ctx.lineTo(-6.6, -5.4);
        ctx.lineTo(-1.7, -3.8);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
    }
    ctx.restore();
}
function drawSakuraPetalGlyph(ctx, x, y, scale, rot, fill, alpha, isDark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, 5.2);
    ctx.bezierCurveTo(4.6, 3.1, 5.2, -2.4, 2.2, -5.6);
    ctx.lineTo(0, -3.5);
    ctx.lineTo(-2.2, -5.6);
    ctx.bezierCurveTo(-5.2, -2.4, -4.6, 3.1, 0, 5.2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = isDark ? "rgba(255, 241, 242, 0.36)" : "rgba(219, 39, 119, 0.24)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.restore();
}
function drawWillowLeafGlyph(ctx, x, y, scale, rot, fill, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.quadraticCurveTo(2.4, 0, 0, 6.5);
    ctx.quadraticCurveTo(-2.4, 0, 0, -6.5);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
}
const FESTIVAL_BURST_PALETTES = {
    "spring-festival": ["#ef4444", "#fbbf24", "#fde047", "#dc2626"],
    "lantern-festival": ["#fb923c", "#fde047", "#fffbeb", "#f97316"],
    qingming: QINGMING_WILLOW_PALETTE,
    "dragon-boat": ["#10b981", "#34d399", "#6ee7b7", "#fbbf24"],
    qixi: ["#c4b5fd", "#f472b6", "#fef08a", "#a78bfa"],
    "mid-autumn": ["#fef08a", "#fde047", "#facc15", "#f59e0b"],
    "double-ninth": ["#fde047", "#facc15", "#f59e0b", "#dc2626"],
    "new-year": ["#fef08a", "#facc15", "#7dd3fc", "#38bdf8"],
    valentines: ["#ffe4e6", "#fda4af", "#fb7185", "#e11d48"],
    easter: ["#e9d5ff", "#fbcfe8", "#a7f3d0", "#fef08a"],
    halloween: ["#c084fc", "#a855f7", "#f97316", "#fde047"],
    christmas: ["#ffffff", "#fde047", "#22c55e", "#ef4444"],
};
function spawnCompactionBurstParticles(width, kind, festivalId, dropDelta) {
    const intensity = Math.max(0.45, Math.min(1, dropDelta * 1.45));
    const isQingming = festivalId === "qingming";
    const count = isQingming ? Math.round(12 + intensity * 8) : Math.round(18 + intensity * 16);
    const particles = [];
    for (let i = 0; i < count; i += 1) {
        const xNorm = 0.05 + Math.random() * 0.9;
        const x = xNorm * width;
        const y = ROOF_BASELINE_Y - 2 - Math.random() * 10;
        if (festivalId !== null) {
            const palette = FESTIVAL_BURST_PALETTES[festivalId];
            const color = palette[i % palette.length] ?? "#fde047";
            const speedMul = isQingming ? 0.55 : 1;
            particles.push({
                x,
                y,
                vx: (Math.random() - 0.5) * 2.8 * speedMul,
                vy: -(1.2 + Math.random() * 2.1) * speedMul,
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * (isQingming ? 0.06 : 0.16),
                size: festivalId === "mid-autumn" || festivalId === "easter"
                    ? 2.6 + Math.random() * 2.2
                    : 0.72 + Math.random() * 0.45,
                gravity: isQingming ? 0.032 : 0.058,
                drag: 0.978,
                swayAmp: isQingming ? 0.35 : 0.55,
                flutterPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 820 + Math.random() * 280,
                color,
                variant: i % 3,
            });
            continue;
        }
        const spreadVx = (Math.random() - 0.5) * (kind === "autumn-leaves" ? 3.2 : 2.6);
        if (kind === "winter-snow") {
            particles.push({
                x,
                y,
                vx: spreadVx,
                vy: -(1.4 + Math.random() * 2.5),
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.16,
                size: 2.2 + Math.random() * 3.4,
                gravity: 0.125,
                drag: 0.985,
                swayAmp: 0.12,
                flutterPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 780 + Math.random() * 340,
                color: i % 3 === 0 ? "#e0f2fe" : "#ffffff",
                variant: i % 2,
            });
        }
        else if (kind === "autumn-leaves") {
            particles.push({
                x,
                y,
                vx: spreadVx,
                vy: -(1.5 + Math.random() * 2.2),
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.14,
                size: 0.68 + Math.random() * 0.42,
                gravity: 0.048,
                drag: 0.975,
                swayAmp: 0.65,
                flutterPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 880 + Math.random() * 260,
                color: AUTUMN_LEAF_PALETTE[i % AUTUMN_LEAF_PALETTE.length] ?? "#ea580c",
                variant: i % 4 === 2 ? 1 : 0,
            });
        }
        else if (kind === "sakura-petals") {
            particles.push({
                x,
                y,
                vx: spreadVx * 0.9,
                vy: -(1.3 + Math.random() * 2.0),
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.14,
                size: 0.72 + Math.random() * 0.4,
                gravity: 0.044,
                drag: 0.976,
                swayAmp: 0.58,
                flutterPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 860 + Math.random() * 260,
                color: SAKURA_PETAL_PALETTE[i % SAKURA_PETAL_PALETTE.length] ?? "#fbcfe8",
                variant: 0,
            });
        }
        else {
            const variant = i % 3;
            const isFirefly = variant === 1;
            const isMintLeaf = variant === 2;
            particles.push({
                x,
                y,
                vx: spreadVx * (isFirefly ? 0.85 : 1.1),
                vy: isFirefly ? -(1.2 + Math.random() * 1.8) : -(1.5 + Math.random() * 2.1),
                rot: isMintLeaf ? Math.random() * Math.PI * 2 : 0,
                vrot: isMintLeaf ? (Math.random() - 0.5) * 0.14 : 0,
                size: isFirefly
                    ? 4.4 + Math.random() * 2.4
                    : isMintLeaf
                        ? 0.72 + Math.random() * 0.38
                        : 2.0 + Math.random() * 1.6,
                gravity: isFirefly ? -0.015 : isMintLeaf ? 0.048 : 0.14,
                drag: 0.98,
                swayAmp: isFirefly || isMintLeaf ? 0.48 : 0,
                flutterPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 780 + Math.random() * 340,
                color: isFirefly ? "#fef08a" : isMintLeaf ? "#34d399" : "#7dd3fc",
                variant,
            });
        }
    }
    return particles;
}
function drawCompactionBurstParticles(ctx, kind, festivalId, particles, isDark) {
    for (const p of particles) {
        const progress = p.life / Math.max(1, p.maxLife);
        if (progress >= 1)
            continue;
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.55));
        if (festivalId !== null) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = alpha * 0.92;
            if (festivalId === "qingming" || festivalId === "dragon-boat") {
                drawWillowLeafGlyph(ctx, 0, 0, p.size, 0, p.color, alpha * 0.9);
            }
            else if (festivalId === "mid-autumn") {
                // 4-petal golden osmanthus floret (zero maple leaves!)
                ctx.fillStyle = p.color;
                for (let k = 0; k < 4; k += 1) {
                    ctx.save();
                    ctx.rotate((k * Math.PI) / 2);
                    ctx.beginPath();
                    ctx.ellipse(0, -p.size * 0.65, p.size * 0.36, p.size * 0.55, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            }
            else if (festivalId === "valentines") {
                drawSakuraPetalGlyph(ctx, 0, 0, p.size, 0, p.color, alpha * 0.92, isDark);
            }
            else if (festivalId === "halloween" && p.variant === 0) {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.moveTo(0, -2);
                ctx.quadraticCurveTo(3.5, -5, 6.5, -1.5);
                ctx.quadraticCurveTo(3, 1.5, 0, 3);
                ctx.quadraticCurveTo(-3, 1.5, -6.5, -1.5);
                ctx.quadraticCurveTo(-3.5, -5, 0, -2);
                ctx.fill();
            }
            else if (festivalId === "spring-festival" ||
                festivalId === "new-year" ||
                festivalId === "qixi" ||
                festivalId === "lantern-festival" ||
                festivalId === "christmas") {
                if (p.variant === 0) {
                    const r = 3.2 + p.size;
                    ctx.fillStyle = p.color;
                    ctx.beginPath();
                    ctx.moveTo(0, -r);
                    ctx.quadraticCurveTo(0.6, -0.6, r, 0);
                    ctx.quadraticCurveTo(0.6, 0.6, 0, r);
                    ctx.quadraticCurveTo(-0.6, 0.6, -r, 0);
                    ctx.quadraticCurveTo(-0.6, -0.6, 0, -r);
                    ctx.closePath();
                    ctx.fill();
                }
                else {
                    ctx.fillStyle = p.color;
                    ctx.fillRect(-3.2, -1.5, 6.4, 3.0);
                }
            }
            else {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.ellipse(0, 0, 3.2, 1.8, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
            continue;
        }
        if (kind === "winter-snow") {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = alpha * 0.94;
            if (p.variant === 0) {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2);
                ctx.arc(p.size * 0.35, -p.size * 0.18, p.size * 0.45, 0, Math.PI * 2);
                ctx.fill();
                if (!isDark) {
                    ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
                    ctx.lineWidth = 0.65;
                    ctx.stroke();
                }
            }
            else {
                ctx.fillStyle = isDark ? "#e0f2fe" : "#38bdf8";
                ctx.beginPath();
                ctx.moveTo(0, -p.size);
                ctx.lineTo(p.size * 0.55, 0);
                ctx.lineTo(0, p.size);
                ctx.lineTo(-p.size * 0.55, 0);
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }
        else if (kind === "autumn-leaves") {
            const flutterScale = 0.45 + 0.55 * Math.abs(Math.cos(p.flutterPhase));
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.scale(flutterScale, 1);
            drawMapleLeafGlyph(ctx, 0, 0, p.size, p.rot, p.color, p.variant === 1, alpha * 0.94);
            ctx.restore();
        }
        else if (kind === "sakura-petals") {
            const flutterScale = 0.5 + 0.5 * Math.abs(Math.cos(p.flutterPhase));
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.scale(flutterScale, 1);
            drawSakuraPetalGlyph(ctx, 0, 0, p.size, p.rot, p.color, alpha * 0.92, isDark);
            ctx.restore();
        }
        else {
            ctx.save();
            ctx.globalAlpha = alpha;
            if (p.variant === 1) {
                const g = ctx.createRadialGradient(p.x, p.y, 0.4, p.x, p.y, p.size);
                g.addColorStop(0, "#ffffff");
                g.addColorStop(0.35, p.color);
                g.addColorStop(1, "rgba(254, 240, 138, 0)");
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
            else if (p.variant === 2) {
                drawWillowLeafGlyph(ctx, p.x, p.y, p.size, p.rot, p.color, alpha * 0.92);
            }
            else {
                ctx.fillStyle = isDark ? "rgba(186, 230, 253, 0.85)" : "rgba(56, 189, 248, 0.78)";
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }
}
function mountRoofCanvasController({ canvas, kind, festivalId, ratio, startRatio, lastDropDelta, shouldPlayBurst, }) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return { update() { }, dispose() { } };
    const themeId = resolveRoofVisualThemeId(kind, festivalId);
    let cssWidth = Math.max(180, Math.round(canvas.getBoundingClientRect().width || 560));
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let isDark = seasonalIsDarkTheme();
    let liveRatio = ratio;
    let rafId = 0;
    let pendingDepositTimer = 0;
    let activeParticles = null;
    const heightfield = new SeasonalHeightfield(180, themeId === "winter-snow" || themeId === "christmas" ? 3.2 : 3.8);
    const syncBaseProfile = (renderRatio) => {
        if (festivalId !== null) {
            heightfield.setBaseProfile((xNorm) => computeFestivalRoofProfile(festivalId, xNorm, renderRatio));
        }
        else if (kind === "winter-snow") {
            heightfield.setBaseProfile((xNorm) => computeSculptedWinterProfile(xNorm, renderRatio));
        }
        else if (kind === "summer-dew") {
            heightfield.setBaseProfile((xNorm) => computeSculptedBotanicalProfile(xNorm, renderRatio, 19.3, 0.92));
        }
        else {
            heightfield.setBaseProfile((xNorm) => computeSculptedBotanicalProfile(xNorm, renderRatio));
        }
    };
    const applyCanvasSize = (nextWidth) => {
        cssWidth = Math.max(180, Math.round(nextWidth));
        dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(ROOF_CANVAS_HEIGHT_PX * dpr);
        if (canvas.width !== targetW)
            canvas.width = targetW;
        if (canvas.height !== targetH)
            canvas.height = targetH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const drawScene = (renderRatio, burstParticles) => {
        ctx.clearRect(0, 0, cssWidth, ROOF_CANVAS_HEIGHT_PX);
        syncBaseProfile(renderRatio);
        // Subtle outer top-edge atmospheric hairline glow smoothly wrapping rounded-[20px] shoulder
        renderOuterTopHairlineGlow(ctx, cssWidth, ROOF_BASELINE_Y, themeId, renderRatio, isDark);
        if (festivalId !== null) {
            renderPhysicsFestivalRoofBuildup(ctx, cssWidth, ROOF_BASELINE_Y, heightfield, festivalId, renderRatio, isDark);
        }
        else if (kind === "winter-snow") {
            renderPhysicsSnowRidge(ctx, cssWidth, ROOF_BASELINE_Y, heightfield, renderRatio, isDark);
        }
        else if (kind === "autumn-leaves") {
            renderPhysicsMaplePile(ctx, cssWidth, ROOF_BASELINE_Y, heightfield, renderRatio, isDark);
        }
        else if (kind === "sakura-petals") {
            renderPhysicsSakuraPile(ctx, cssWidth, ROOF_BASELINE_Y, heightfield, renderRatio, null, isDark);
        }
        else {
            renderPhysicsSummerLushPile(ctx, cssWidth, ROOF_BASELINE_Y, heightfield, renderRatio, isDark);
        }
        if (burstParticles && burstParticles.length > 0) {
            drawCompactionBurstParticles(ctx, kind, festivalId, burstParticles, isDark);
        }
    };
    applyCanvasSize(cssWidth);
    const startBurst = (burstStartRatio, nextRatio, dropDelta) => {
        if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
        }
        liveRatio = nextRatio;
        heightfield.clearDeposits();
        const effectiveStart = Math.max(burstStartRatio, Math.min(1, liveRatio + Math.max(0.24, dropDelta)));
        activeParticles = spawnCompactionBurstParticles(cssWidth, kind, festivalId, Math.max(dropDelta, effectiveStart - liveRatio));
        const startTs = performance.now();
        let prevTs = startTs;
        const tickBurst = (now) => {
            if (seasonalIsLowPowerOrOccluded()) {
                rafId = 0;
                activeParticles = null;
                drawScene(liveRatio, null);
                return;
            }
            const elapsed = now - startTs;
            const dtMs = Math.min(48, Math.max(8, now - prevTs));
            const dtFactor = dtMs / 16.67;
            prevTs = now;
            const settleT = Math.min(1, elapsed / COMPACTION_SETTLE_DURATION_MS);
            const easedSettle = 1 - Math.pow(1 - settleT, 3);
            const currentRatio = effectiveStart + (liveRatio - effectiveStart) * easedSettle;
            let alive = 0;
            if (activeParticles) {
                for (const p of activeParticles) {
                    p.life += dtMs;
                    if (p.life < p.maxLife) {
                        alive += 1;
                        p.flutterPhase += 0.14 * dtFactor;
                        p.vx *= Math.pow(p.drag, dtFactor);
                        p.vy += p.gravity * dtFactor;
                        p.x += (p.vx + Math.sin(p.flutterPhase) * p.swayAmp) * dtFactor;
                        p.y += p.vy * dtFactor;
                        p.rot += p.vrot * dtFactor;
                    }
                }
            }
            drawScene(currentRatio, activeParticles);
            if (elapsed < COMPACTION_BURST_DURATION_MS && alive > 0) {
                rafId = window.requestAnimationFrame(tickBurst);
            }
            else {
                rafId = 0;
                activeParticles = null;
                drawScene(liveRatio, null);
            }
        };
        rafId = window.requestAnimationFrame(tickBurst);
    };
    if (shouldPlayBurst) {
        startBurst(startRatio, ratio, lastDropDelta);
    }
    else {
        drawScene(liveRatio, null);
    }
    const unsubscribeLanding = subscribeRoofParticleLanding((evt) => {
        if (!doesRoofLandingMatchTarget(evt, kind, festivalId) ||
            rafId !== 0 ||
            seasonalIsLowPowerOrOccluded()) {
            return;
        }
        if (liveRatio < 0.04 && evt.xNorm > 0.22 && evt.xNorm < 0.78)
            return;
        heightfield.deposit(evt.xNorm, evt.weight, 2);
        if (pendingDepositTimer === 0) {
            pendingDepositTimer = window.setTimeout(() => {
                pendingDepositTimer = 0;
                if (rafId === 0) {
                    drawScene(liveRatio, null);
                }
            }, 160);
        }
    });
    const unobserveResize = seasonalObserveResizeArray(canvas, (entries) => {
        const entry = entries[0];
        if (!entry)
            return;
        const measuredW = entry.contentRect.width;
        if (measuredW > 20 && Math.abs(measuredW - cssWidth) >= 1) {
            applyCanvasSize(measuredW);
            if (rafId === 0) {
                drawScene(liveRatio, null);
            }
        }
    });
    const themeObserver = typeof MutationObserver === "function"
        ? new MutationObserver(() => {
            const nextDark = seasonalIsDarkTheme();
            if (nextDark !== isDark) {
                isDark = nextDark;
                if (rafId === 0) {
                    drawScene(liveRatio, null);
                }
            }
        })
        : null;
    themeObserver?.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
    });
    // seasonalIsDarkTheme() prioritizes body[data-we-theme-mode]; watch it as well so
    // themeMode-only changes repaint instead of waiting for an unrelated render.
    if (themeObserver && document.body) {
        themeObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-we-theme-mode", "data-ds-dark-theme"],
        });
    }
    return {
        update(next) {
            liveRatio = next.ratio;
            if (next.shouldPlayBurst) {
                startBurst(next.startRatio, next.ratio, next.lastDropDelta);
            }
            else if (rafId === 0) {
                drawScene(liveRatio, null);
            }
        },
        dispose() {
            if (rafId)
                window.cancelAnimationFrame(rafId);
            if (pendingDepositTimer)
                window.clearTimeout(pendingDepositTimer);
            unsubscribeLanding();
            unobserveResize();
            themeObserver?.disconnect();
        },
    };
}
function ComposerSeasonalRoofCanvas({ kind, festivalId, ratio, compactionSeq, lastDropDelta, compactionPulseOverride, }) {
    const canvasRef = React.useRef(null);
    const controllerRef = React.useRef(null);
    const prevRatioRef = React.useRef(ratio);
    const lastBurstKeyRef = React.useRef(`${compactionSeq}:${compactionPulseOverride ? 1 : 0}`);
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- mounts 1:1 HiDPI Canvas2D roof heightfield once per theme/festival
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return undefined;
        const ctrl = mountRoofCanvasController({
            canvas,
            kind,
            festivalId,
            ratio: prevRatioRef.current,
            startRatio: prevRatioRef.current,
            lastDropDelta: 0,
            shouldPlayBurst: false,
        });
        controllerRef.current = ctrl;
        return () => {
            controllerRef.current = null;
            if (ctrl && typeof ctrl.dispose === "function")
                ctrl.dispose();
        };
    }, [festivalId, kind]);
    React.useEffect(() => {
        const ctrl = controllerRef.current;
        const burstKey = `${compactionSeq}:${compactionPulseOverride ? 1 : 0}`;
        const shouldPlayBurst = burstKey !== lastBurstKeyRef.current &&
            (compactionSeq > 0 || compactionPulseOverride) &&
            !seasonalIsLowPowerOrOccluded();
        lastBurstKeyRef.current = burstKey;
        const startRatio = prevRatioRef.current;
        prevRatioRef.current = ratio;
        if (ctrl && typeof ctrl.update === "function") {
            ctrl.update({
                ratio,
                startRatio,
                lastDropDelta,
                shouldPlayBurst,
            });
        }
    }, [compactionPulseOverride, compactionSeq, lastDropDelta, ratio]);
    return (React.createElement("canvas", { ref: canvasRef, "aria-hidden": "true", "data-pmx-composer-roof-hidpi": "1", "data-pmx-composer-roof-kind": kind, "data-pmx-composer-roof-theme": resolveRoofVisualThemeId(kind, festivalId), className: "we-pmx-seasonal-roof-canvas" }));
}
function mountRimGlassCanvasController(canvas, kind, festivalId, ratio) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return () => { };
    let cssW = Math.max(180, Math.round(canvas.getBoundingClientRect().width || 560));
    let cssH = Math.max(48, Math.round(canvas.getBoundingClientRect().height || 88));
    let isDark = seasonalIsDarkTheme();
    const paint = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const tw = Math.round(cssW * dpr);
        const th = Math.round(cssH * dpr);
        if (canvas.width !== tw)
            canvas.width = tw;
        if (canvas.height !== th)
            canvas.height = th;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderProceduralRimGlassEffect(ctx, cssW, cssH, kind, festivalId, ratio, isDark);
    };
    paint();
    const unobserve = seasonalObserveResizeArray(canvas, (entries) => {
        const rect = entries[0]?.contentRect;
        if (!rect)
            return;
        if (rect.width > 20 &&
            rect.height > 20 &&
            (Math.abs(rect.width - cssW) >= 1 || Math.abs(rect.height - cssH) >= 1)) {
            cssW = Math.round(rect.width);
            cssH = Math.round(rect.height);
            paint();
        }
    });
    const themeObs = typeof MutationObserver === "function"
        ? new MutationObserver(() => {
            const nextDark = seasonalIsDarkTheme();
            if (nextDark !== isDark) {
                isDark = nextDark;
                paint();
            }
        })
        : null;
    themeObs?.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
    });
    if (themeObs && document.body) {
        themeObs.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-we-theme-mode", "data-ds-dark-theme"],
        });
    }
    return () => {
        unobserve();
        themeObs?.disconnect();
    };
}
function ComposerRimGlassCanvas({ kind, festivalId, ratio, }) {
    const canvasRef = React.useRef(null);
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- mounts 1:1 HiDPI procedural glass rim controller synchronized with ResizeObserver & theme changes (0 FPS idle)
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        return mountRimGlassCanvasController(canvas, kind, festivalId, ratio);
    }, [festivalId, kind, ratio]);
    return (React.createElement("canvas", { ref: canvasRef, "aria-hidden": "true", "data-pmx-composer-rim-glass": "1", "data-pmx-composer-rim-kind": kind, "data-pmx-composer-rim-theme": resolveRoofVisualThemeId(kind, festivalId), className: "we-pmx-seasonal-rim-canvas" }));
}
function FrameCornerTexture({ assetId, corner, widthPx, heightPx, opacity, scale, mirror180 = false, filterCss }) {
    const src = useSeasonalBlobUrl(getSeasonalFrameAssetPath(assetId));
    if (!src) return null;
    const isTopRight = corner === "top-right";
    const transformParts = [`scale(${scale.toFixed(3)})`];
    if (mirror180) transformParts.push("rotate(180deg)");
    return (React.createElement("img", { src: src, alt: "", "aria-hidden": "true", draggable: false, decoding: "async", width: widthPx, height: heightPx, "data-pmx-frame-asset": assetId, "data-pmx-frame-corner": corner, style: {
            position: "absolute",
            ...(isTopRight ? { top: 0, right: 0 } : { bottom: 0, left: 0 }),
            width: widthPx,
            height: heightPx,
            objectFit: "contain",
            objectPosition: isTopRight ? "top right" : "bottom left",
            opacity,
            transformOrigin: isTopRight ? "top right" : "bottom left",
            transform: transformParts.join(" "),
            transition: "opacity 480ms ease, transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
            ...(filterCss ? { filter: filterCss } : {}),
        } }));
}
function ComposerSeasonalFrameOverlay(props) {
    const { layer = "all", hideRoofBuildup = false, contextRatioOverride, compactionPulseOverride = false, } = props;
    const bridge = seasonalUseSyncStore(subscribeSeasonalBridge, getSeasonalBridgeState);
    const [dismissedCompactionSeq, setDismissedCompactionSeq] = React.useState(0);
    const compactionSeq = bridge.contextBuildup.compactionSeq;
    // oxlint-disable-next-line prismux/no-unreasoned-state-sync -- manages transient 1.15s shake-off auto-dismiss timer triggered by external context compaction sequence bumps
    React.useEffect(() => {
        if (compactionSeq === 0)
            return;
        const timer = window.setTimeout(() => setDismissedCompactionSeq(compactionSeq), COMPACTION_BURST_DURATION_MS);
        return () => window.clearTimeout(timer);
    }, [compactionSeq]);
    const { snapshot } = bridge;
    if (!snapshot.active) {
        return null;
    }
    const ratio = typeof contextRatioOverride === "number"
        ? seasonalClamp01(contextRatioOverride)
        : bridge.contextBuildup.ratio;
    const level = computeSeasonalBuildupLevel(ratio);
    const isShaking = compactionPulseOverride || (compactionSeq > 0 && dismissedCompactionSeq !== compactionSeq);
    const kind = snapshot.accumulationKind;
    const festivalId = snapshot.festival?.id ?? null;
    const themeId = resolveRoofVisualThemeId(kind, festivalId);
    const isSolemnQingming = festivalId === "qingming";
    const showRoof = !hideRoofBuildup && (layer === "all" || layer === "roof");
    const showFrame = layer === "all" || layer === "frame";
    const cornerOpacity = Number((0.46 + level * 0.46).toFixed(3));
    const cornerScale = Number((0.86 + level * 0.22).toFixed(3));
    const festivalCorners = festivalId ? FESTIVAL_FRAME_CORNER_ASSETS[festivalId] : null;
    const festivalStyle = festivalId ? FESTIVAL_FRAME_OVERLAY_STYLES[festivalId] : null;
    return (React.createElement(React.Fragment, null,
        showRoof ? (React.createElement("div", { "aria-hidden": "true", "data-pmx-composer-seasonal-roof": kind, "data-pmx-composer-seasonal-theme": themeId, "data-pmx-composer-seasonal-level": level.toFixed(2), "data-pmx-composer-seasonal-compacting": isShaking ? "1" : "0", className: `we-pmx-seasonal-roof ${isShaking && !isSolemnQingming ? "pmx-sbuildup-shake" : ""}` },
            React.createElement(ComposerSeasonalRoofCanvas, { kind: kind, festivalId: festivalId, ratio: ratio, compactionSeq: compactionSeq, lastDropDelta: bridge.contextBuildup.lastDropDelta, compactionPulseOverride: compactionPulseOverride }))) : null,
        showFrame ? (React.createElement("div", { "aria-hidden": "true", "data-pmx-composer-seasonal-frame": kind, "data-pmx-composer-seasonal-festival": festivalId ?? "", "data-pmx-composer-seasonal-theme": themeId, className: "we-pmx-seasonal-frame" },
            React.createElement(ComposerRimGlassCanvas, { kind: kind, festivalId: festivalId, ratio: ratio }),
            festivalId && festivalCorners && festivalStyle ? (React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-seasonal-corner-tint", style: {
                        opacity: isSolemnQingming
                            ? Number((cornerOpacity * 0.72).toFixed(3))
                            : cornerOpacity,
                        background: festivalStyle.radialBg,
                        boxShadow: festivalStyle.insetShadow,
                    } }),
                React.createElement(FrameCornerTexture, { assetId: festivalCorners.tr, corner: "top-right", widthPx: 164, heightPx: 115, opacity: Number(Math.min(festivalStyle.maxCornerOpacity ?? 0.86, cornerOpacity + 0.06).toFixed(3)), scale: cornerScale, filterCss: festivalStyle.trFilterCss }),
                React.createElement(FrameCornerTexture, { assetId: festivalCorners.bl, corner: "bottom-left", widthPx: 142, heightPx: 100, opacity: Number(Math.min(festivalStyle.maxCornerOpacity ?? 0.8, cornerOpacity * 0.84).toFixed(3)), scale: cornerScale, filterCss: festivalStyle.blFilterCss }))) : null,
            festivalId === null && kind === "winter-snow" ? (React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-seasonal-corner-tint", style: {
                        opacity: Number(Math.min(0.96, cornerOpacity * 0.92).toFixed(3)),
                        background: "radial-gradient(180px 112px at 100% 4%, rgba(186,230,253,0.34), rgba(125,211,252,0.12) 54%, transparent 78%), radial-gradient(156px 104px at 0% 96%, rgba(186,230,253,0.3), rgba(125,211,252,0.1) 52%, transparent 78%)",
                        boxShadow: "inset 0 1px 0 rgba(224,242,254,0.48), inset -1px 0 0 rgba(186,230,253,0.34), inset 1px 0 0 rgba(186,230,253,0.26), inset 0 -1px 0 rgba(186,230,253,0.22)",
                    } }),
                React.createElement(FrameCornerTexture, { assetId: "winter-frost-tr", corner: "top-right", widthPx: 184, heightPx: 130, opacity: Number(Math.min(0.92, cornerOpacity + 0.08).toFixed(3)), scale: cornerScale, filterCss: "drop-shadow(0 0 8px rgba(186, 230, 253, 0.48)) drop-shadow(0 1px 3px rgba(15, 23, 42, 0.34))" }),
                React.createElement(FrameCornerTexture, { assetId: "winter-frost-bl", corner: "bottom-left", widthPx: 158, heightPx: 112, opacity: Number(Math.min(0.86, cornerOpacity + 0.04).toFixed(3)), scale: cornerScale, filterCss: "drop-shadow(0 0 7px rgba(186, 230, 253, 0.44)) drop-shadow(0 1px 3px rgba(15, 23, 42, 0.3))" }))) : null,
            festivalId === null && kind === "autumn-leaves" ? (React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-seasonal-corner-tint", style: {
                        opacity: cornerOpacity,
                        background: "radial-gradient(156px 96px at 100% 8%, rgba(249,115,22,0.16), rgba(245,158,11,0.06) 56%, transparent 80%), radial-gradient(132px 86px at 0% 94%, rgba(239,68,68,0.13), transparent 76%)",
                        boxShadow: "inset 0 1px 0 rgba(251,146,60,0.26), inset -1px 0 0 rgba(245,158,11,0.16)",
                    } }),
                React.createElement(FrameCornerTexture, { assetId: "autumn-maple-corner-tr", corner: "top-right", widthPx: 172, heightPx: 121, opacity: Math.min(0.88, cornerOpacity + 0.04), scale: cornerScale, filterCss: "drop-shadow(0 2px 4px rgba(124, 45, 18, 0.22))" }),
                React.createElement(FrameCornerTexture, { assetId: "autumn-maple-corner-bl", corner: "bottom-left", widthPx: 146, heightPx: 103, opacity: Number((cornerOpacity * 0.82).toFixed(3)), scale: cornerScale, filterCss: "drop-shadow(0 1px 3px rgba(124, 45, 18, 0.18))" }))) : null,
            festivalId === null && kind === "sakura-petals" ? (React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-seasonal-corner-tint", style: {
                        opacity: cornerOpacity,
                        background: "radial-gradient(152px 92px at 100% 8%, rgba(249,168,212,0.18), transparent 76%), radial-gradient(124px 78px at 0% 94%, rgba(251,207,232,0.13), transparent 74%)",
                        boxShadow: "inset 0 1px 0 rgba(249,168,212,0.26)",
                    } }),
                React.createElement(FrameCornerTexture, { assetId: "spring-sakura-corner-tr", corner: "top-right", widthPx: 170, heightPx: 120, opacity: Math.min(0.86, cornerOpacity + 0.04), scale: cornerScale, filterCss: "drop-shadow(0 1px 3px rgba(190, 24, 93, 0.16))" }),
                React.createElement(FrameCornerTexture, { assetId: "spring-sakura-corner-tr", corner: "bottom-left", widthPx: 120, heightPx: 84, opacity: Number((cornerOpacity * 0.66).toFixed(3)), scale: cornerScale, mirror180: true }))) : null,
            festivalId === null && kind === "summer-dew" ? (React.createElement(React.Fragment, null,
                React.createElement("div", { className: "we-pmx-seasonal-corner-tint", style: {
                        opacity: cornerOpacity,
                        background: "radial-gradient(156px 94px at 100% 8%, rgba(56,189,248,0.18), rgba(52,211,153,0.08) 54%, transparent 78%), radial-gradient(132px 82px at 0% 94%, rgba(52,211,153,0.15), rgba(254,240,138,0.06) 56%, transparent 76%)",
                        boxShadow: "inset 0 1px 0 rgba(125,211,252,0.3), inset -1px 0 0 rgba(52,211,153,0.2)",
                    } }),
                React.createElement(FrameCornerTexture, { assetId: "summer-dew-corner-tr", corner: "top-right", widthPx: 168, heightPx: 118, opacity: Math.min(0.88, cornerOpacity + 0.06), scale: cornerScale, filterCss: "drop-shadow(0 1px 3px rgba(14, 116, 144, 0.22))" }),
                React.createElement(FrameCornerTexture, { assetId: "summer-dew-corner-tr", corner: "bottom-left", widthPx: 118, heightPx: 83, opacity: Number((cornerOpacity * 0.64).toFixed(3)), scale: cornerScale, mirror180: true, filterCss: "drop-shadow(0 1px 3px rgba(6, 95, 70, 0.16))" }))) : null)) : null));
}
