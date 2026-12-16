/**
 * 1D cellular heightfield deposition, angle-of-repose relaxation, procedural rim glass,
 * and 12-festival + 4-season physics roof buildup renderers.
 */
const landingListeners = new Set();
/**
 * Resolves the authoritative visual theme ID by prioritizing `festivalId` FIRST,
 * falling back to the 4 base seasons only when `festivalId === null`.
 */
function resolveRoofVisualThemeId(kind, festivalId) {
    return festivalId ?? kind;
}
/**
 * Matches a falling particle landing event against the active roof heightfield target.
 * Prioritizes `festivalId` so southern-hemisphere seasons never block festival deposition.
 */
function doesRoofLandingMatchTarget(event, targetKind, targetFestivalId) {
    if (targetFestivalId !== null) {
        return event.festivalId === targetFestivalId;
    }
    return (event.festivalId ?? null) === null && event.kind === targetKind;
}
/**
 * Zero-React-rerender micro-bus bridging falling ambient particles to real-time
 * 1D heightfield deposition in `ComposerSeasonalFrameOverlay`.
 */
function emitRoofParticleLanding(event) {
    if (landingListeners.size === 0)
        return;
    for (const listener of landingListeners) {
        listener(event);
    }
}
function subscribeRoofParticleLanding(listener) {
    landingListeners.add(listener);
    return () => {
        landingListeners.delete(listener);
    };
}
function clamp01(v) {
    if (!Number.isFinite(v))
        return 0;
    return Math.max(0, Math.min(1, v));
}
function smoothstep(t) {
    const c = clamp01(t);
    return c * c * (3 - 2 * c);
}
function hash1D(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
}
function valueNoise1D(x, seed) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const a = hash1D(i + seed * 57.3);
    const b = hash1D(i + 1 + seed * 57.3);
    return a + (b - a) * u;
}
/** Multi-octave fractional Brownian motion (fBm) noise in [0..1] for organic crests. */
function fbm1D(x, seed, octaves = 4) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o += 1) {
        value += amp * valueNoise1D(x * freq, seed + o * 19.1);
        norm += amp;
        freq *= 2.08;
        amp *= 0.5;
    }
    return norm > 0 ? value / norm : 0.5;
}
/** Computes gentle downward shoulder drop hugging the outer `rounded-[20px]` curve. */
function computeRoundedShoulderDropY(xPx, widthPx, radiusPx = 16) {
    const dEdge = Math.min(xPx, Math.max(0, widthPx - xPx));
    if (dEdge >= radiusPx)
        return 0;
    const dx = radiusPx - dEdge;
    const arcRadius = radiusPx + 4;
    return Math.max(0, arcRadius - Math.sqrt(Math.max(0, arcRadius * arcRadius - dx * dx)));
}
/**
 * 1D Cellular Heightfield simulating physical snow/leaf/petal deposition with
 * angle-of-repose relaxation so landed particles raise local mounds organically.
 */
class SeasonalHeightfield {
    binCount;
    base;
    depositDelta;
    maxDepositPx;
    constructor(binCount = 160, maxDepositPx = 3.8) {
        this.binCount = Math.max(32, binCount);
        this.base = new Float32Array(this.binCount);
        this.depositDelta = new Float32Array(this.binCount);
        this.maxDepositPx = maxDepositPx;
    }
    /** Recomputes deterministic base envelope into `this.base` from an arbitrary profile fn. */
    setBaseProfile(profileFn) {
        const denom = Math.max(1, this.binCount - 1);
        for (let i = 0; i < this.binCount; i += 1) {
            this.base[i] = Math.max(0, profileFn(i / denom));
        }
    }
    /** Physically deposits material at `xNorm` and relaxes neighbors obeying angle of repose. */
    deposit(xNorm, amountPx, radiusBins = 2) {
        const idx = Math.round(clamp01(xNorm) * (this.binCount - 1));
        const edgeGuard = smoothstep(Math.min(xNorm / 0.045, (1 - xNorm) / 0.045));
        if (edgeGuard <= 0.02)
            return;
        const scaled = amountPx * edgeGuard;
        for (let d = -radiusBins; d <= radiusBins; d += 1) {
            const target = idx + d;
            if (target < 1 || target >= this.binCount - 1)
                continue;
            const falloff = Math.cos((d / (radiusBins + 1)) * Math.PI * 0.5);
            const cur = this.depositDelta[target] ?? 0;
            this.depositDelta[target] = Math.min(this.maxDepositPx, cur + scaled * falloff);
        }
        this.relax(0.55, 2);
    }
    /** Runs cellular angle-of-repose relaxation so spikes settle into natural slopes. */
    relax(maxSlopePx = 0.55, iterations = 2) {
        for (let iter = 0; iter < iterations; iter += 1) {
            for (let i = 1; i < this.binCount - 1; i += 1) {
                const curTotal = (this.base[i] ?? 0) + (this.depositDelta[i] ?? 0);
                const leftTotal = (this.base[i - 1] ?? 0) + (this.depositDelta[i - 1] ?? 0);
                const rightTotal = (this.base[i + 1] ?? 0) + (this.depositDelta[i + 1] ?? 0);
                const diffL = curTotal - leftTotal;
                const diffR = curTotal - rightTotal;
                if (diffL > maxSlopePx && (this.depositDelta[i] ?? 0) > 0) {
                    const transfer = Math.min(this.depositDelta[i] ?? 0, (diffL - maxSlopePx) * 0.28);
                    this.depositDelta[i] = (this.depositDelta[i] ?? 0) - transfer;
                    this.depositDelta[i - 1] = Math.min(this.maxDepositPx, (this.depositDelta[i - 1] ?? 0) + transfer);
                }
                if (diffR > maxSlopePx && (this.depositDelta[i] ?? 0) > 0) {
                    const transfer = Math.min(this.depositDelta[i] ?? 0, (diffR - maxSlopePx) * 0.28);
                    this.depositDelta[i] = (this.depositDelta[i] ?? 0) - transfer;
                    this.depositDelta[i + 1] = Math.min(this.maxDepositPx, (this.depositDelta[i + 1] ?? 0) + transfer);
                }
            }
        }
    }
    /** Clears transient deposited delta (e.g. on context compaction or theme change). */
    clearDeposits() {
        this.depositDelta.fill(0);
    }
    /** Samples total height (base + physical deposition) at normalized x in [0..1]. */
    sampleAt(xNorm) {
        const pos = clamp01(xNorm) * (this.binCount - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(this.binCount - 1, i0 + 1);
        const frac = pos - i0;
        const h0 = (this.base[i0] ?? 0) + (this.depositDelta[i0] ?? 0);
        const h1 = (this.base[i1] ?? 0) + (this.depositDelta[i1] ?? 0);
        return h0 + (h1 - h0) * frac;
    }
    getTotalMaxHeight() {
        let maxH = 0;
        for (let i = 0; i < this.binCount; i += 1) {
            const h = (this.base[i] ?? 0) + (this.depositDelta[i] ?? 0);
            if (h > maxH)
                maxH = h;
        }
        return maxH;
    }
}
/**
 * Photorealistic winter snow profile: corner pillows at 0..4% (center clear),
 * converging 4..10% into a complete continuous thin layer at 10%, thickening to 100%.
 */
function computeSculptedWinterProfile(xNorm, ratio) {
    const x = clamp01(xNorm);
    const r = clamp01(ratio);
    const edgeFade = smoothstep(Math.min(x / 0.042, (1 - x) / 0.042));
    if (edgeFade <= 0.001)
        return 0;
    const cornerGrain = 0.78 + 0.44 * fbm1D(x * 28.0, 11.3, 4);
    let cornerShape = 0;
    const leftDist = Math.abs(x - 0.1) / 0.145;
    if (leftDist < 1) {
        cornerShape = Math.max(cornerShape, Math.pow(Math.cos(leftDist * Math.PI * 0.5), 1.32));
    }
    const rightDist = Math.abs(x - 0.9) / 0.145;
    if (rightDist < 1) {
        cornerShape = Math.max(cornerShape, Math.pow(Math.cos(rightDist * Math.PI * 0.5), 1.32));
    }
    const cornerLowT = Math.min(1, r / 0.1);
    const cornerHighT = Math.max(0, (r - 0.1) / 0.9);
    const cornerHeight = cornerShape * (2.8 + cornerLowT * 2.4 + cornerHighT * 5.8) * cornerGrain * edgeFade;
    if (r < 0.04) {
        return cornerHeight;
    }
    const creepT = Math.min(1, (r - 0.04) / 0.06);
    const growthT = r <= 0.1 ? 0 : smoothstep((r - 0.1) / 0.9);
    const distFromCenter = Math.abs(x - 0.5) * 2;
    const frontDist = 0.56 - 0.7 * creepT;
    const spreadMask = r >= 0.16 ? 1 : smoothstep((distFromCenter - frontDist + Math.max(0, r - 0.1) * 3.0) / 0.18);
    const warp = (fbm1D(x * 6.0, 13.7, 3) - 0.5) * 2.1;
    const moundA = Math.pow(Math.abs(Math.sin(x * Math.PI * 15.2 + warp)), 0.68);
    const moundB = Math.pow(Math.abs(Math.sin(x * Math.PI * 8.7 - warp * 0.7 + 1.4)), 0.85);
    const drift = fbm1D(x * 7.8, 3.7, 3);
    const crisp = fbm1D(x * 38.0, 71.4, 3);
    const ridgeProfile = 0.34 + 0.38 * moundA + 0.22 * moundB + 0.18 * drift + 0.12 * crisp;
    const shoulderLift = 0.94 + 0.12 * Math.pow(distFromCenter, 1.4);
    const baseThickness = 2.6 * smoothstep(creepT) + 10.6 * Math.pow(growthT, 0.86);
    const spanHeight = spreadMask * baseThickness * ridgeProfile * shoulderLift * edgeFade;
    return Math.min(15.8, Math.max(cornerHeight, spanHeight + cornerHeight * 0.16));
}
/**
 * Organic botanical, midsummer & festival pile profile: corner pillows at 0..4%,
 * converging 4..10% into a complete continuous thin layer at 10%, thickening to 100%.
 */
function computeSculptedBotanicalProfile(xNorm, ratio, seedOffset = 0, heightScale = 1) {
    const x = clamp01(xNorm);
    const r = clamp01(ratio);
    const edgeFade = smoothstep(Math.min(x / 0.044, (1 - x) / 0.044));
    if (edgeFade <= 0.001)
        return 0;
    let cornerShape = 0;
    const leftDist = Math.abs(x - 0.105) / 0.148;
    if (leftDist < 1) {
        cornerShape = Math.max(cornerShape, Math.pow(Math.cos(leftDist * Math.PI * 0.5), 1.3));
    }
    const rightDist = Math.abs(x - 0.895) / 0.148;
    if (rightDist < 1) {
        cornerShape = Math.max(cornerShape, Math.pow(Math.cos(rightDist * Math.PI * 0.5), 1.3));
    }
    const micro = 0.8 + 0.4 * fbm1D(x * 22.0, 41.7 + seedOffset, 3);
    const cornerHeight = cornerShape *
        (3.8 + Math.min(1, r / 0.1) * 3.0 + Math.max(0, (r - 0.1) / 0.9) * 7.8) *
        micro *
        edgeFade *
        heightScale;
    if (r < 0.04) {
        return cornerHeight;
    }
    const creepT = Math.min(1, (r - 0.04) / 0.06);
    const growthT = r <= 0.1 ? 0 : smoothstep((r - 0.1) / 0.9);
    const distFromCenter = Math.abs(x - 0.5) * 2;
    const frontDist = 0.56 - 0.7 * creepT;
    const spreadMask = r >= 0.16 ? 1 : smoothstep((distFromCenter - frontDist + Math.max(0, r - 0.1) * 3.0) / 0.18);
    const warp = (fbm1D(x * 5.2, 23.1 + seedOffset, 3) - 0.5) * 1.8;
    const heaps = Math.pow(Math.abs(Math.sin(x * Math.PI * 6.8 + warp)), 0.78);
    const organic = 0.46 + 0.34 * heaps + 0.28 * fbm1D(x * 11.4, 17.8 + seedOffset, 4);
    const baseThickness = 3.2 * smoothstep(creepT) + 14.0 * Math.pow(growthT, 0.88);
    const spanHeight = spreadMask * baseThickness * organic * edgeFade * heightScale;
    return Math.min(20.5 * heightScale, Math.max(cornerHeight, spanHeight + cornerHeight * 0.18));
}
/** Computes tailored roof heightfield profile for any of the 12 festivals. */
function computeFestivalRoofProfile(festivalId, xNorm, ratio) {
    switch (festivalId) {
        case "christmas":
            return computeSculptedWinterProfile(xNorm, ratio);
        case "qingming":
            return computeSculptedBotanicalProfile(xNorm, ratio, 7.1, 0.72);
        case "spring-festival":
            return computeSculptedBotanicalProfile(xNorm, ratio, 13.4, 0.92);
        case "lantern-festival":
            return computeSculptedBotanicalProfile(xNorm, ratio, 19.8, 0.86);
        case "dragon-boat":
            return computeSculptedBotanicalProfile(xNorm, ratio, 27.3, 0.94);
        case "qixi":
            return computeSculptedBotanicalProfile(xNorm, ratio, 33.9, 0.82);
        case "mid-autumn":
            return computeSculptedBotanicalProfile(xNorm, ratio, 41.2, 0.96);
        case "double-ninth":
            return computeSculptedBotanicalProfile(xNorm, ratio, 49.5, 0.96);
        case "new-year":
            return computeSculptedBotanicalProfile(xNorm, ratio, 57.1, 0.88);
        case "valentines":
            return computeSculptedBotanicalProfile(xNorm, ratio, 63.7, 0.92);
        case "easter":
            return computeSculptedBotanicalProfile(xNorm, ratio, 71.4, 0.9);
        case "halloween":
            return computeSculptedBotanicalProfile(xNorm, ratio, 83.2, 0.95);
    }
}
/** Draws subtle atmospheric top-edge hairline glow curving cleanly along the rounded tray bezel. */
function renderOuterTopHairlineGlow(ctx, width, baselineY, themeId, ratio, isDark) {
    const palette = {
        "winter-snow": ["186, 230, 253", "240, 249, 255"],
        "autumn-leaves": ["251, 146, 60", "253, 224, 71"],
        "sakura-petals": ["249, 168, 212", "255, 228, 230"],
        "summer-dew": ["56, 189, 248", "167, 243, 208"],
        "spring-festival": ["239, 68, 68", "251, 191, 36"],
        "lantern-festival": ["251, 146, 60", "253, 224, 71"],
        qingming: ["108, 154, 139", "167, 243, 208"],
        "dragon-boat": ["16, 185, 129", "110, 231, 183"],
        qixi: ["167, 139, 250", "244, 114, 182"],
        "mid-autumn": ["245, 158, 11", "254, 240, 138"],
        "double-ninth": ["234, 179, 8", "249, 115, 22"],
        "new-year": ["250, 204, 21", "125, 211, 252"],
        valentines: ["251, 113, 133", "253, 164, 175"],
        easter: ["192, 132, 252", "110, 231, 183"],
        halloween: ["168, 85, 247", "249, 115, 22"],
        christmas: ["52, 211, 153", "253, 224, 71"],
    };
    const [rgbA, rgbB] = palette[themeId];
    const alpha = (themeId === "qingming" ? 0.24 : isDark ? 0.42 : 0.34) * (0.65 + 0.35 * ratio);
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, `rgba(${rgbA}, 0)`);
    grad.addColorStop(0.08, `rgba(${rgbA}, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${rgbB}, ${(alpha * 0.92).toFixed(3)})`);
    grad.addColorStop(0.92, `rgba(${rgbA}, ${alpha.toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgbA}, 0)`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    const steps = Math.max(36, Math.ceil(width / 10));
    for (let i = 0; i <= steps; i += 1) {
        const x = (i / steps) * width;
        const y = baselineY - 0.5 + computeRoundedShoulderDropY(x, width, 16);
        if (i === 0)
            ctx.moveTo(x, y);
        else
            ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
}
/** Renders a contoured gradient cushion bed following the live 1D heightfield & rounded shoulder. */
function drawHeightfieldBed(ctx, width, baselineY, heightfield, heightFactor, stops) {
    const maxH = heightfield.getTotalMaxHeight();
    if (maxH <= 0.4)
        return;
    const bedSamples = Math.max(48, Math.ceil(width / 4));
    const xs = new Float32Array(bedSamples + 1);
    const drops = new Float32Array(bedSamples + 1);
    const hs = new Float32Array(bedSamples + 1);
    let maxDrop = 0;
    for (let i = 0; i <= bedSamples; i += 1) {
        const xNorm = i / bedSamples;
        const x = xNorm * width;
        const dropY = computeRoundedShoulderDropY(x, width, 16);
        xs[i] = x;
        drops[i] = dropY;
        hs[i] = heightfield.sampleAt(xNorm);
        if (dropY > maxDrop)
            maxDrop = dropY;
    }
    ctx.save();
    ctx.beginPath();
    let segStart = -1;
    const closeBedSegment = (startIdx, endIdx) => {
        for (let j = endIdx; j >= startIdx; j -= 1) {
            ctx.lineTo(xs[j] ?? 0, baselineY + (drops[j] ?? 0) + 1.2);
        }
        ctx.closePath();
    };
    for (let i = 0; i <= bedSamples; i += 1) {
        const x = xs[i] ?? 0;
        const dropY = drops[i] ?? 0;
        const h = hs[i] ?? 0;
        if (h > 0.35) {
            const y = baselineY + dropY - h * heightFactor;
            if (segStart === -1) {
                segStart = i;
                ctx.moveTo(x, baselineY + dropY + 1.2);
                ctx.lineTo(x, y);
            }
            else {
                ctx.lineTo(x, y);
            }
        }
        else if (segStart !== -1) {
            closeBedSegment(segStart, i);
            segStart = -1;
        }
    }
    if (segStart !== -1) {
        closeBedSegment(segStart, bedSamples);
    }
    const grad = ctx.createLinearGradient(0, baselineY - maxH * heightFactor - 1, 0, baselineY + maxDrop + 3);
    for (const [offset, color] of stops) {
        grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
}
/**
 * Draws the sculpted winter snow ridge from a live 1D heightfield with smooth shoulder wrap
 * and 3-layer subsurface glacier shading.
 */
function renderPhysicsSnowRidge(ctx, width, baselineY, heightfield, ratio, isDark) {
    const stepPx = 2;
    const samples = Math.max(48, Math.ceil(width / stepPx));
    const xs = new Float32Array(samples + 1);
    const hs = new Float32Array(samples + 1);
    const drops = new Float32Array(samples + 1);
    let maxH = 0;
    for (let i = 0; i <= samples; i += 1) {
        const xNorm = i / samples;
        const x = xNorm * width;
        const h = heightfield.sampleAt(xNorm);
        xs[i] = x;
        hs[i] = h;
        drops[i] = computeRoundedShoulderDropY(x, width, 16);
        if (h > maxH)
            maxH = h;
    }
    if (maxH <= 0.25)
        return;
    const segments = [];
    let segStart = -1;
    for (let i = 0; i <= samples; i += 1) {
        const h = hs[i] ?? 0;
        if (h > 0.22 && segStart === -1) {
            segStart = i;
        }
        else if (h <= 0.22 && segStart !== -1) {
            segments.push({ start: Math.max(0, segStart - 1), end: i });
            segStart = -1;
        }
    }
    if (segStart !== -1) {
        segments.push({ start: Math.max(0, segStart - 1), end: samples });
    }
    const seatY = baselineY - 1.5;
    for (const seg of segments) {
        const xFirst = xs[seg.start] ?? 0;
        const xLast = xs[seg.end] ?? width;
        let segMaxH = 0;
        let segMaxDrop = 0;
        for (let i = seg.start; i <= seg.end; i += 1) {
            const h = hs[i] ?? 0;
            const drop = drops[i] ?? 0;
            if (h > segMaxH)
                segMaxH = h;
            if (drop > segMaxDrop)
                segMaxDrop = drop;
        }
        if (segMaxH <= 0.3)
            continue;
        // Contoured contact shadow strictly hugging the rounded shoulder curve (`seatY + drops[i]`),
        // fading smoothly to zero at segment tips so no flat horizontal bar ever protrudes behind the shoulders.
        const segSpan = Math.max(1, xLast - xFirst);
        if (segSpan > 4) {
            const fadeStop = Math.min(0.2, 12 / segSpan);
            const baseRgb = isDark ? "10, 15, 30" : "51, 88, 132";
            const baseAlpha = isDark ? 0.54 : 0.22;
            const traceContactContour = (yOffset) => {
                ctx.beginPath();
                for (let i = seg.start; i <= seg.end; i += 1) {
                    const px = xs[i] ?? 0;
                    const py = seatY + (drops[i] ?? 0) + yOffset;
                    if (i === seg.start)
                        ctx.moveTo(px, py);
                    else
                        ctx.lineTo(px, py);
                }
            };
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            const outerGrad = ctx.createLinearGradient(xFirst, 0, xLast, 0);
            outerGrad.addColorStop(0, `rgba(${baseRgb}, 0)`);
            outerGrad.addColorStop(fadeStop, `rgba(${baseRgb}, ${(baseAlpha * 0.42).toFixed(3)})`);
            outerGrad.addColorStop(1 - fadeStop, `rgba(${baseRgb}, ${(baseAlpha * 0.42).toFixed(3)})`);
            outerGrad.addColorStop(1, `rgba(${baseRgb}, 0)`);
            ctx.strokeStyle = outerGrad;
            ctx.lineWidth = 2.6;
            traceContactContour(1.1);
            ctx.stroke();
            const innerGrad = ctx.createLinearGradient(xFirst, 0, xLast, 0);
            innerGrad.addColorStop(0, `rgba(${baseRgb}, 0)`);
            innerGrad.addColorStop(fadeStop, `rgba(${baseRgb}, ${(baseAlpha * 0.88).toFixed(3)})`);
            innerGrad.addColorStop(1 - fadeStop, `rgba(${baseRgb}, ${(baseAlpha * 0.88).toFixed(3)})`);
            innerGrad.addColorStop(1, `rgba(${baseRgb}, 0)`);
            ctx.strokeStyle = innerGrad;
            ctx.lineWidth = 1.3;
            traceContactContour(0.5);
            ctx.stroke();
            ctx.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(xFirst, seatY + (drops[seg.start] ?? 0) + 0.4);
        for (let i = seg.start; i <= seg.end; i += 1) {
            const px = xs[i] ?? 0;
            const py = seatY + (drops[i] ?? 0) - (hs[i] ?? 0);
            if (i === seg.start) {
                ctx.lineTo(px, py);
            }
            else {
                const prevX = xs[i - 1] ?? px;
                const prevY = seatY + (drops[i - 1] ?? 0) - (hs[i - 1] ?? 0);
                ctx.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
            }
        }
        // Trace the bottom edge back along the rounded shoulder contour instead of closing a flat chord.
        for (let i = seg.end; i >= seg.start; i -= 1) {
            ctx.lineTo(xs[i] ?? 0, seatY + (drops[i] ?? 0) + 0.4);
        }
        ctx.closePath();
        ctx.clip();
        const bodyGrad = ctx.createLinearGradient(0, seatY - segMaxH - 1, 0, seatY + segMaxDrop + 3);
        bodyGrad.addColorStop(0, "#ffffff");
        bodyGrad.addColorStop(0.48, "#ecf3fd");
        bodyGrad.addColorStop(0.78, "#cfe0f5");
        bodyGrad.addColorStop(1, "#a7c3e4");
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(xFirst - 1, seatY - segMaxH - 2, xLast - xFirst + 2, segMaxH + segMaxDrop + 10);
        ctx.beginPath();
        ctx.moveTo(xFirst, seatY + (drops[seg.start] ?? 0) + 0.8);
        for (let i = seg.start; i <= seg.end; i += 1) {
            const px = xs[i] ?? 0;
            const h = hs[i] ?? 0;
            const bellyRatio = 0.38 + 0.2 * fbm1D((px / Math.max(1, width)) * 18.0, 91.2, 3);
            ctx.lineTo(px, seatY + (drops[i] ?? 0) - h * bellyRatio);
        }
        for (let i = seg.end; i >= seg.start; i -= 1) {
            ctx.lineTo(xs[i] ?? 0, seatY + (drops[i] ?? 0) + 0.8);
        }
        ctx.closePath();
        const bellyGrad = ctx.createLinearGradient(0, seatY - segMaxH * 0.55, 0, seatY + segMaxDrop + 2);
        bellyGrad.addColorStop(0, isDark ? "rgba(218, 232, 250, 0.25)" : "rgba(210, 228, 248, 0.25)");
        bellyGrad.addColorStop(0.55, isDark ? "rgba(176, 202, 234, 0.52)" : "rgba(166, 198, 234, 0.44)");
        bellyGrad.addColorStop(1, isDark ? "rgba(134, 166, 206, 0.68)" : "rgba(126, 164, 210, 0.54)");
        ctx.fillStyle = bellyGrad;
        ctx.fill();
        const grainCount = Math.min(240, Math.round((xLast - xFirst) * 0.4));
        for (let g = 0; g < grainCount; g += 1) {
            const t = hash1D(g * 17.3 + seg.start * 3.1);
            const gx = xFirst + t * (xLast - xFirst);
            const sampleIdx = Math.min(seg.end, Math.max(seg.start, Math.round(seg.start + t * (seg.end - seg.start))));
            const localH = hs[sampleIdx] ?? 0;
            if (localH < 1.2)
                continue;
            const gy = seatY + (drops[sampleIdx] ?? 0) - hash1D(g * 31.9 + 5.7) * localH * 0.92;
            const bright = hash1D(g * 7.1) > 0.34;
            ctx.fillStyle = bright
                ? "rgba(255, 255, 255, 0.72)"
                : isDark
                    ? "rgba(148, 179, 214, 0.34)"
                    : "rgba(148, 179, 214, 0.28)";
            ctx.fillRect(gx, gy, 1.0, 1.0);
        }
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        for (let i = seg.start; i <= seg.end; i += 1) {
            const px = xs[i] ?? 0;
            const py = seatY + (drops[i] ?? 0) - (hs[i] ?? 0) + 0.35;
            if (i === seg.start)
                ctx.moveTo(px, py);
            else
                ctx.lineTo(px, py);
        }
        if (!isDark) {
            ctx.strokeStyle = "rgba(148, 180, 214, 0.46)";
            ctx.lineWidth = 1.4;
            ctx.stroke();
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.94)";
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.restore();
    }
    void ratio;
}
function drawDetailedAutumnLeaf(ctx, x, y, scale, rot, tiltY, isGinkgo, layer, seed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale * tiltY);
    if (isGinkgo) {
        const gGrad = ctx.createLinearGradient(0, -6.5, 0, 5.5);
        if (layer === 0) {
            gGrad.addColorStop(0, "#b45309");
            gGrad.addColorStop(1, "#78350f");
        }
        else if (layer === 1) {
            gGrad.addColorStop(0, "#fbbf24");
            gGrad.addColorStop(0.65, "#d97706");
            gGrad.addColorStop(1, "#92400e");
        }
        else {
            gGrad.addColorStop(0, "#fef08a");
            gGrad.addColorStop(0.45, "#facc15");
            gGrad.addColorStop(1, "#ca8a04");
        }
        ctx.beginPath();
        ctx.moveTo(0, 5.8);
        ctx.quadraticCurveTo(-7.6, 0.6, -6.6, -5.0);
        ctx.quadraticCurveTo(-2.5, -7.4, -0.5, -4.4);
        ctx.lineTo(0, -2.4);
        ctx.lineTo(0.5, -4.4);
        ctx.quadraticCurveTo(2.5, -7.4, 6.6, -5.0);
        ctx.quadraticCurveTo(7.6, 0.6, 0, 5.8);
        ctx.closePath();
        ctx.fillStyle = gGrad;
        ctx.fill();
        ctx.strokeStyle = "rgba(120, 53, 15, 0.45)";
        ctx.lineWidth = 0.55;
        ctx.stroke();
    }
    else {
        const huePick = hash1D(seed * 13.7);
        const mGrad = ctx.createLinearGradient(0, -8.8, 0, 6.2);
        if (layer === 0) {
            mGrad.addColorStop(0, huePick > 0.5 ? "#991b1b" : "#9a3412");
            mGrad.addColorStop(1, "#450a0a");
        }
        else if (layer === 1) {
            mGrad.addColorStop(0, huePick > 0.55 ? "#ef4444" : "#f97316");
            mGrad.addColorStop(0.6, huePick > 0.55 ? "#b91c1c" : "#c2410c");
            mGrad.addColorStop(1, "#7c2d12");
        }
        else {
            mGrad.addColorStop(0, huePick > 0.5 ? "#fb7185" : "#fbbf24");
            mGrad.addColorStop(0.42, huePick > 0.5 ? "#dc2626" : "#ea580c");
            mGrad.addColorStop(1, "#991b1b");
        }
        ctx.beginPath();
        ctx.moveTo(0, -8.8);
        ctx.lineTo(1.6, -4.4);
        ctx.lineTo(3.4, -5.6);
        ctx.lineTo(2.7, -3.2);
        ctx.lineTo(7.2, -5.2);
        ctx.lineTo(5.6, -1.8);
        ctx.lineTo(8.6, 0.8);
        ctx.lineTo(4.6, 2.2);
        ctx.lineTo(5.4, 4.6);
        ctx.lineTo(2.2, 3.6);
        ctx.lineTo(0, 5.2);
        ctx.lineTo(-2.2, 3.6);
        ctx.lineTo(-5.4, 4.6);
        ctx.lineTo(-4.6, 2.2);
        ctx.lineTo(-8.6, 0.8);
        ctx.lineTo(-5.6, -1.8);
        ctx.lineTo(-7.2, -5.2);
        ctx.lineTo(-2.7, -3.2);
        ctx.lineTo(-3.4, -5.6);
        ctx.lineTo(-1.6, -4.4);
        ctx.closePath();
        ctx.fillStyle = mGrad;
        ctx.fill();
        ctx.strokeStyle = layer === 0 ? "rgba(69, 10, 10, 0.62)" : "rgba(124, 45, 18, 0.44)";
        ctx.lineWidth = 0.52;
        ctx.stroke();
        if (layer >= 1) {
            ctx.strokeStyle = layer === 2 ? "rgba(254, 243, 199, 0.58)" : "rgba(254, 215, 170, 0.38)";
            ctx.lineWidth = 0.48;
            ctx.beginPath();
            ctx.moveTo(0, 4.2);
            ctx.lineTo(0, -6.6);
            ctx.moveTo(0, 1.0);
            ctx.lineTo(5.4, -3.2);
            ctx.moveTo(0, 1.0);
            ctx.lineTo(-5.4, -3.2);
            ctx.stroke();
        }
    }
    ctx.restore();
}
/** Draws a 3-depth physical autumn maple & ginkgo leaf pile driven by the live 1D heightfield. */
function renderPhysicsMaplePile(ctx, width, baselineY, heightfield, ratio, isDark) {
    if (heightfield.getTotalMaxHeight() <= 0.4)
        return;
    drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.56, [
        [0, isDark ? "rgba(124, 34, 12, 0.68)" : "rgba(154, 52, 18, 0.44)"],
        [0.65, isDark ? "rgba(69, 14, 8, 0.88)" : "rgba(120, 32, 12, 0.62)"],
        [1, isDark ? "rgba(28, 10, 6, 0.85)" : "rgba(88, 24, 10, 0.45)"],
    ]);
    const totalLeaves = Math.min(320, Math.max(48, Math.round((width / 3.2) * (0.36 + 0.64 * ratio))));
    for (let layer = 0; layer <= 2; layer = (layer + 1)) {
        const layerCount = Math.round(totalLeaves * (layer === 0 ? 0.38 : layer === 1 ? 0.36 : 0.26));
        ctx.save();
        if (layer > 0) {
            ctx.shadowColor = isDark ? "rgba(20, 6, 2, 0.58)" : "rgba(120, 42, 14, 0.28)";
            ctx.shadowBlur = layer === 2 ? 3.0 : 2.0;
            ctx.shadowOffsetY = 1.2;
        }
        for (let i = 0; i < layerCount; i += 1) {
            const seed = layer * 1009 + i * 37.13;
            const jitter = 0.14 + hash1D(seed + 1.7) * 0.72;
            const xNorm = 0.024 + ((i + jitter) / Math.max(1, layerCount)) * 0.952;
            const h = heightfield.sampleAt(xNorm);
            if (h < 0.45)
                continue;
            const lx = xNorm * width;
            const dropY = computeRoundedShoulderDropY(lx, width, 16);
            const yFrac = layer === 0
                ? 0.22 + hash1D(seed + 5.3) * 0.72
                : layer === 1
                    ? 0.06 + hash1D(seed + 7.9) * 0.7
                    : -0.06 + hash1D(seed + 11.1) * 0.56;
            const ly = baselineY + dropY - yFrac * h + 0.8;
            const rot = (hash1D(seed + 19.4) - 0.5) * 2.6;
            const tiltY = 0.58 + hash1D(seed + 23.7) * 0.38;
            const scale = (layer === 0 ? 0.76 : layer === 1 ? 0.8 : 0.84) +
                hash1D(seed + 29.2) * 0.44 +
                Math.min(0.24, h * 0.012);
            const isGinkgo = hash1D(seed + 41.3) > 0.76;
            drawDetailedAutumnLeaf(ctx, lx, ly, scale, rot, tiltY, isGinkgo, layer, seed);
        }
        ctx.restore();
    }
}
/** Draws a 3-depth physical spring sakura petal drift driven by the live 1D heightfield. */
function renderPhysicsSakuraPile(ctx, width, baselineY, heightfield, ratio, festivalId, isDark) {
    if (festivalId === "qingming") {
        renderPhysicsFestivalRoofBuildup(ctx, width, baselineY, heightfield, "qingming", ratio, isDark);
        return;
    }
    if (heightfield.getTotalMaxHeight() <= 0.4)
        return;
    drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.54, [
        [0, isDark ? "rgba(244, 166, 204, 0.56)" : "rgba(249, 168, 212, 0.48)"],
        [0.6, isDark ? "rgba(219, 108, 158, 0.66)" : "rgba(236, 72, 153, 0.34)"],
        [1, isDark ? "rgba(131, 36, 82, 0.68)" : "rgba(190, 24, 93, 0.28)"],
    ]);
    const count = Math.min(300, Math.max(46, Math.round((width / 3.4) * (0.36 + 0.64 * ratio))));
    for (let layer = 0; layer <= 2; layer += 1) {
        const layerCount = Math.round(count * (layer === 0 ? 0.38 : layer === 1 ? 0.36 : 0.26));
        ctx.save();
        if (layer > 0) {
            ctx.shadowColor = isDark ? "rgba(80, 12, 42, 0.38)" : "rgba(190, 24, 93, 0.18)";
            ctx.shadowBlur = 2.0;
            ctx.shadowOffsetY = 0.9;
        }
        for (let i = 0; i < layerCount; i += 1) {
            const seed = layer * 977 + i * 43.7;
            const jitter = 0.14 + hash1D(seed + 2.1) * 0.72;
            const xNorm = 0.026 + ((i + jitter) / Math.max(1, layerCount)) * 0.948;
            const h = heightfield.sampleAt(xNorm);
            if (h < 0.45)
                continue;
            const px = xNorm * width;
            const dropY = computeRoundedShoulderDropY(px, width, 16);
            const yFrac = layer === 0
                ? 0.2 + hash1D(seed + 9.3) * 0.74
                : layer === 1
                    ? 0.06 + hash1D(seed + 9.3) * 0.68
                    : -0.05 + hash1D(seed + 9.3) * 0.56;
            const py = baselineY + dropY - yFrac * h * 0.86 + 0.7;
            const rot = (hash1D(seed + 15.1) - 0.5) * 2.5;
            const scale = (layer === 0 ? 0.74 : layer === 1 ? 0.78 : 0.82) +
                hash1D(seed + 21.7) * 0.44 +
                Math.min(0.2, h * 0.01);
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(rot);
            ctx.scale(scale, scale * (0.62 + hash1D(seed + 33.1) * 0.36));
            const pGrad = ctx.createRadialGradient(0, 2.5, 0.5, 0, -1, 6.8);
            if (layer === 0) {
                pGrad.addColorStop(0, "#f9a8d4");
                pGrad.addColorStop(1, "#db2777");
            }
            else if (layer === 1) {
                pGrad.addColorStop(0, "#ffe4e6");
                pGrad.addColorStop(0.55, "#fbcfe8");
                pGrad.addColorStop(1, "#f472b6");
            }
            else {
                pGrad.addColorStop(0, "#ffffff");
                pGrad.addColorStop(0.5, "#ffe4e6");
                pGrad.addColorStop(1, "#f9a8d4");
            }
            ctx.beginPath();
            ctx.moveTo(0, 5.4);
            ctx.bezierCurveTo(4.8, 3.2, 5.4, -2.5, 2.3, -5.8);
            ctx.lineTo(0, -3.5);
            ctx.lineTo(-2.3, -5.8);
            ctx.bezierCurveTo(-5.4, -2.5, -4.8, 3.2, 0, 5.4);
            ctx.closePath();
            ctx.fillStyle = pGrad;
            ctx.fill();
            ctx.strokeStyle = isDark ? "rgba(255, 241, 242, 0.34)" : "rgba(219, 39, 119, 0.22)";
            ctx.lineWidth = 0.45;
            ctx.stroke();
            ctx.restore();
        }
        ctx.restore();
    }
}
function drawFourPointStar(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.closePath();
    ctx.fill();
}
function drawMiniGlassDroplet(ctx, x, y, r, isDark, tintRgb = "125, 211, 252") {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0.2, x, y, r);
    g.addColorStop(0, "rgba(255, 255, 255, 0.92)");
    g.addColorStop(0.55, `rgba(${tintRgb}, ${isDark ? "0.42" : "0.46"})`);
    g.addColorStop(1, `rgba(${tintRgb}, ${isDark ? "0.74" : "0.56"})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.beginPath();
    ctx.arc(x - r * 0.32, y - r * 0.32, Math.max(0.5, r * 0.24), 0, Math.PI * 2);
    ctx.fill();
}
/**
 * Draws a vibrant 1D-heightfield midsummer buildup fusing emerald lotus & mint leaves,
 * crystalline ice-cool water droplets / crushed-ice facets, and warm golden firefly orbs.
 */
function renderPhysicsSummerLushPile(ctx, width, baselineY, heightfield, ratio, isDark) {
    if (heightfield.getTotalMaxHeight() <= 0.35)
        return;
    drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.54, [
        [0, isDark ? "rgba(52, 211, 153, 0.56)" : "rgba(52, 211, 153, 0.42)"],
        [0.55, isDark ? "rgba(16, 185, 129, 0.68)" : "rgba(16, 185, 129, 0.44)"],
        [1, isDark ? "rgba(14, 116, 144, 0.68)" : "rgba(14, 165, 233, 0.34)"],
    ]);
    const totalItems = Math.min(280, Math.max(46, Math.round((width / 3.5) * (0.38 + 0.62 * ratio))));
    for (let layer = 0; layer <= 2; layer = (layer + 1)) {
        const layerCount = Math.round(totalItems * (layer === 0 ? 0.38 : layer === 1 ? 0.36 : 0.26));
        ctx.save();
        if (layer > 0) {
            ctx.shadowColor = isDark ? "rgba(6, 78, 59, 0.46)" : "rgba(14, 116, 144, 0.2)";
            ctx.shadowBlur = layer === 2 ? 2.6 : 1.8;
            ctx.shadowOffsetY = 0.9;
        }
        for (let i = 0; i < layerCount; i += 1) {
            const seed = layer * 1031 + i * 37.9;
            const jitter = 0.14 + hash1D(seed + 1.9) * 0.72;
            const xNorm = 0.026 + ((i + jitter) / Math.max(1, layerCount)) * 0.948;
            const h = heightfield.sampleAt(xNorm);
            if (h < 0.45)
                continue;
            const px = xNorm * width;
            const dropY = computeRoundedShoulderDropY(px, width, 16);
            const yFrac = layer === 0
                ? 0.18 + hash1D(seed + 6.3) * 0.72
                : layer === 1
                    ? 0.05 + hash1D(seed + 8.7) * 0.66
                    : -0.05 + hash1D(seed + 11.3) * 0.56;
            const py = baselineY + dropY - yFrac * h * 0.88 + 0.6;
            const roll = hash1D(seed + 19.1);
            ctx.save();
            ctx.translate(px, py);
            if (layer === 2 && roll > 0.8) {
                // Warm golden summer-night firefly orb glowing against cool emerald foliage
                const r = 4.2 + hash1D(seed + 23.7) * 3.0;
                const glow = ctx.createRadialGradient(0, -1.5, 0.4, 0, -1.5, r);
                glow.addColorStop(0, "#ffffff");
                glow.addColorStop(0.32, "rgba(254, 240, 138, 0.92)");
                glow.addColorStop(1, "rgba(253, 224, 71, 0)");
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(0, -1.5, r, 0, Math.PI * 2);
                ctx.fill();
            }
            else if (layer >= 1 && roll > 0.56) {
                // Glossy 3D chilled dew bead or crystalline crushed-ice facet
                if (i % 2 === 0) {
                    drawMiniGlassDroplet(ctx, 0, 0, 2.0 + hash1D(seed + 14.1) * 1.9, isDark, "125, 211, 252");
                }
                else {
                    ctx.rotate((hash1D(seed + 17.3) - 0.5) * 1.4);
                    const sz = 2.4 + hash1D(seed + 27.1) * 2.2;
                    const iceG = ctx.createLinearGradient(-sz, -sz, sz, sz);
                    iceG.addColorStop(0, "rgba(255, 255, 255, 0.92)");
                    iceG.addColorStop(0.55, "rgba(186, 230, 253, 0.74)");
                    iceG.addColorStop(1, "rgba(56, 189, 248, 0.56)");
                    ctx.fillStyle = iceG;
                    ctx.beginPath();
                    ctx.moveTo(0, -sz);
                    ctx.lineTo(sz * 0.72, 0);
                    ctx.lineTo(0, sz * 0.85);
                    ctx.lineTo(-sz * 0.72, 0);
                    ctx.closePath();
                    ctx.fill();
                }
            }
            else if (i % 3 === 0) {
                // Scalloped emerald lotus leaf fan with delicate radial veins
                ctx.rotate((hash1D(seed + 13.3) - 0.5) * 1.9);
                const s = 0.72 + hash1D(seed + 29.3) * 0.44;
                ctx.scale(s, s * 0.72);
                const lotusG = ctx.createRadialGradient(0, 1, 0.6, 0, 0, 7.6);
                lotusG.addColorStop(0, layer === 2 ? "#a7f3d0" : "#6ee7b7");
                lotusG.addColorStop(0.55, layer === 0 ? "#047857" : "#10b981");
                lotusG.addColorStop(1, "#065f46");
                ctx.fillStyle = lotusG;
                ctx.beginPath();
                ctx.arc(0, 0, 7.0, Math.PI * 0.14, Math.PI * 1.86);
                ctx.lineTo(0, 0);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = "rgba(236, 253, 245, 0.42)";
                ctx.lineWidth = 0.48;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(-5.2, -2.6);
                ctx.moveTo(0, 0);
                ctx.lineTo(0, -5.8);
                ctx.moveTo(0, 0);
                ctx.lineTo(5.2, -2.6);
                ctx.stroke();
            }
            else {
                // Crisp fresh mint leaf petal
                ctx.rotate((hash1D(seed + 15.7) - 0.5) * 2.4);
                const s = 0.76 + hash1D(seed + 25.1) * 0.46;
                ctx.scale(s, s * 0.78);
                const mintG = ctx.createLinearGradient(-6, 0, 6, 0);
                mintG.addColorStop(0, layer === 0 ? "#059669" : "#22c55e");
                mintG.addColorStop(0.55, layer === 2 ? "#bbf7d0" : "#4ade80");
                mintG.addColorStop(1, "#10b981");
                ctx.fillStyle = mintG;
                ctx.beginPath();
                ctx.moveTo(-6.5, 0);
                ctx.quadraticCurveTo(0, -3.6, 6.5, 0);
                ctx.quadraticCurveTo(0, 3.6, -6.5, 0);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = "rgba(255, 255, 255, 0.44)";
                ctx.lineWidth = 0.42;
                ctx.beginPath();
                ctx.moveTo(-5, 0);
                ctx.lineTo(5, 0);
                ctx.stroke();
            }
            ctx.restore();
        }
        ctx.restore();
    }
}
/**
 * Renders one of the 12 bespoke festival physics roof buildups driven by `heightfield`,
 * ensuring each festival has its own unmistakable palette and botanical/cultural motifs.
 */
function renderPhysicsFestivalRoofBuildup(ctx, width, baselineY, heightfield, festivalId, ratio, isDark) {
    const maxH = heightfield.getTotalMaxHeight();
    if (maxH <= 0.35)
        return;
    const forEachLayeredSample = (totalCount, seedMul, drawFn, shadowColor) => {
        for (let layer = 0; layer <= 2; layer = (layer + 1)) {
            const layerCount = Math.round(totalCount * (layer === 0 ? 0.36 : layer === 1 ? 0.36 : 0.28));
            ctx.save();
            if (layer > 0 && shadowColor) {
                ctx.shadowColor = shadowColor;
                ctx.shadowBlur = layer === 2 ? 2.6 : 1.8;
                ctx.shadowOffsetY = 0.9;
            }
            for (let i = 0; i < layerCount; i += 1) {
                const seed = layer * 1013 + i * seedMul;
                const jitter = 0.14 + hash1D(seed + 1.9) * 0.72;
                const xNorm = 0.028 + ((i + jitter) / Math.max(1, layerCount)) * 0.944;
                const h = heightfield.sampleAt(xNorm);
                if (h < 0.45)
                    continue;
                const px = xNorm * width;
                const dropY = computeRoundedShoulderDropY(px, width, 16);
                const yFrac = layer === 0
                    ? 0.2 + hash1D(seed + 6.1) * 0.7
                    : layer === 1
                        ? 0.06 + hash1D(seed + 8.3) * 0.66
                        : -0.04 + hash1D(seed + 11.7) * 0.56;
                const py = baselineY + dropY - yFrac * h * 0.88 + 0.6;
                drawFn(px, py, h, layer, seed, i);
            }
            ctx.restore();
        }
    };
    switch (festivalId) {
        case "spring-festival": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.58, [
                [0, isDark ? "rgba(220, 38, 38, 0.58)" : "rgba(220, 38, 38, 0.38)"],
                [0.55, isDark ? "rgba(185, 28, 28, 0.74)" : "rgba(185, 28, 28, 0.46)"],
                [1, isDark ? "rgba(127, 29, 29, 0.68)" : "rgba(153, 27, 27, 0.34)"],
            ]);
            const count = Math.min(220, Math.max(40, Math.round((width / 4.2) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 39.1, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 3 === 0) {
                    // Crimson-gold auspicious cloud wisp
                    const s = 0.65 + hash1D(seed + 4.2) * 0.55;
                    ctx.scale(s, s);
                    ctx.fillStyle = layer === 0 ? "#991b1b" : layer === 1 ? "#dc2626" : "#ef4444";
                    ctx.beginPath();
                    ctx.arc(-4, 0, 3.6, 0, Math.PI * 2);
                    ctx.arc(0, -1.6, 4.4, 0, Math.PI * 2);
                    ctx.arc(4.2, 0.2, 3.3, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = layer === 2 ? "#fde047" : "#fbbf24";
                    ctx.lineWidth = 0.85;
                    ctx.beginPath();
                    ctx.arc(0, -1.5, 4.4, Math.PI * 1.1, Math.PI * 1.9);
                    ctx.stroke();
                }
                else {
                    // Gilded firecracker confetti shard
                    ctx.rotate((hash1D(seed + 14.2) - 0.5) * 2.8);
                    const isGold = idx % 2 === 0;
                    ctx.fillStyle = isGold
                        ? layer === 2
                            ? "#fef08a"
                            : "#fbbf24"
                        : layer === 2
                            ? "#f87171"
                            : "#dc2626";
                    ctx.fillRect(-3.2, -1.7, 6.4, 3.4);
                }
                ctx.restore();
            }, isDark ? "rgba(69, 10, 10, 0.5)" : "rgba(185, 28, 28, 0.22)");
            return;
        }
        case "lantern-festival": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.54, [
                [0, isDark ? "rgba(251, 146, 60, 0.54)" : "rgba(249, 115, 22, 0.36)"],
                [0.6, isDark ? "rgba(234, 88, 12, 0.66)" : "rgba(234, 88, 12, 0.42)"],
                [1, isDark ? "rgba(154, 52, 18, 0.6)" : "rgba(180, 83, 9, 0.3)"],
            ]);
            const count = Math.min(200, Math.max(36, Math.round((width / 4.4) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 43.7, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 4 === 0) {
                    // Warm glowing lantern bokeh orb
                    const r = 3.2 + hash1D(seed + 7.1) * 3.0;
                    const g = ctx.createRadialGradient(0, 0, 0.4, 0, 0, r);
                    g.addColorStop(0, "#fffbeb");
                    g.addColorStop(0.42, layer === 2 ? "#fde047" : "#fb923c");
                    g.addColorStop(1, "rgba(249, 115, 22, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, 0, Math.PI * 2);
                    ctx.fill();
                }
                else {
                    // Curved warm orange-gold lantern petal & ember spark
                    ctx.rotate((hash1D(seed + 15.3) - 0.5) * 2.2);
                    ctx.fillStyle =
                        layer === 0
                            ? "#c2410c"
                            : layer === 1
                                ? "#fb923c"
                                : idx % 2 === 0
                                    ? "#fde047"
                                    : "#fdba74";
                    ctx.beginPath();
                    ctx.ellipse(0, 0, 4.1, 2.0, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }, "rgba(154, 52, 18, 0.28)");
            return;
        }
        case "qingming": {
            // SOLEMN: serene celadon willow leaves/twigs & soft rain mist — strictly ZERO red!
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.44, [
                [0, isDark ? "rgba(108, 154, 139, 0.34)" : "rgba(108, 154, 139, 0.26)"],
                [0.65, isDark ? "rgba(52, 116, 98, 0.42)" : "rgba(82, 140, 122, 0.28)"],
                [1, "rgba(15, 64, 54, 0.16)"],
            ]);
            const count = Math.min(96, Math.max(24, Math.round((width / 8.5) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 47.3, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 5 === 0) {
                    drawMiniGlassDroplet(ctx, 0, 0, 1.8 + hash1D(seed + 3.1) * 1.2, isDark, "167, 243, 208");
                }
                else {
                    ctx.rotate((hash1D(seed + 17.7) - 0.5) * 1.9);
                    const s = 0.72 + hash1D(seed + 21.1) * 0.42;
                    ctx.scale(s, s);
                    const wGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
                    wGrad.addColorStop(0, layer === 2 ? "#bbf7d0" : "#86efac");
                    wGrad.addColorStop(1, layer === 0 ? "#0f766e" : "#5e9e8c");
                    ctx.beginPath();
                    ctx.moveTo(0, -6.8);
                    ctx.quadraticCurveTo(2.1, -0.5, 0, 6.8);
                    ctx.quadraticCurveTo(-2.1, -0.5, 0, -6.8);
                    ctx.closePath();
                    ctx.fillStyle = wGrad;
                    ctx.fill();
                }
                ctx.restore();
            }, "rgba(6, 78, 59, 0.22)");
            return;
        }
        case "dragon-boat": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.54, [
                [0, isDark ? "rgba(16, 185, 129, 0.52)" : "rgba(16, 185, 129, 0.36)"],
                [0.65, isDark ? "rgba(5, 150, 105, 0.68)" : "rgba(5, 150, 105, 0.44)"],
                [1, isDark ? "rgba(6, 78, 59, 0.74)" : "rgba(6, 95, 70, 0.38)"],
            ]);
            const count = Math.min(220, Math.max(40, Math.round((width / 4.0) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 37.7, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 5 === 0) {
                    drawMiniGlassDroplet(ctx, 0, 0, 2.0 + hash1D(seed + 4.4) * 1.4, isDark, "110, 231, 183");
                }
                else {
                    // Emerald mugwort & bamboo reed leaf
                    ctx.rotate((hash1D(seed + 13.1) - 0.5) * 2.2);
                    const s = 0.76 + hash1D(seed + 25.3) * 0.48;
                    ctx.scale(s, s);
                    const g = ctx.createLinearGradient(-7, 0, 7, 0);
                    g.addColorStop(0, layer === 0 ? "#065f46" : "#059669");
                    g.addColorStop(0.55, layer === 2 ? "#6ee7b7" : "#10b981");
                    g.addColorStop(1, "#047857");
                    ctx.beginPath();
                    ctx.moveTo(-7.8, 0);
                    ctx.quadraticCurveTo(0, -3.2, 7.8, 0);
                    ctx.quadraticCurveTo(0, 3.2, -7.8, 0);
                    ctx.closePath();
                    ctx.fillStyle = g;
                    ctx.fill();
                    ctx.strokeStyle = "rgba(236, 253, 245, 0.36)";
                    ctx.lineWidth = 0.45;
                    ctx.beginPath();
                    ctx.moveTo(-6, 0);
                    ctx.lineTo(6, 0);
                    ctx.stroke();
                }
                ctx.restore();
            }, "rgba(6, 78, 59, 0.36)");
            return;
        }
        case "qixi": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.5, [
                [0, isDark ? "rgba(167, 139, 250, 0.48)" : "rgba(167, 139, 250, 0.36)"],
                [0.55, isDark ? "rgba(139, 92, 246, 0.56)" : "rgba(196, 181, 253, 0.34)"],
                [1, isDark ? "rgba(76, 29, 149, 0.52)" : "rgba(244, 114, 182, 0.22)"],
            ]);
            const count = Math.min(180, Math.max(36, Math.round((width / 4.8) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 41.3, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 3 === 0) {
                    // Silk nebula ribbon arc
                    ctx.rotate((hash1D(seed + 11.4) - 0.5) * 0.9);
                    ctx.strokeStyle =
                        layer === 2 ? "rgba(249, 168, 212, 0.84)" : "rgba(196, 181, 253, 0.74)";
                    ctx.lineWidth = 1.6;
                    ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.moveTo(-7, 1.5);
                    ctx.quadraticCurveTo(0, -3.2, 7, 1.2);
                    ctx.stroke();
                }
                else {
                    // Violet-rose starlight dust sparkle
                    const r = 2.0 + hash1D(seed + 7.9) * 2.4;
                    drawFourPointStar(ctx, r, idx % 2 === 0 ? "#fef08a" : layer === 2 ? "#f9a8d4" : "#c4b5fd");
                }
                ctx.restore();
            }, "rgba(76, 29, 149, 0.32)");
            return;
        }
        case "mid-autumn": {
            // ZERO MAPLE LEAVES! Golden osmanthus blossom clusters + warm moonlight cloud pile
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.56, [
                [0, isDark ? "rgba(254, 240, 138, 0.44)" : "rgba(253, 224, 71, 0.42)"],
                [0.58, isDark ? "rgba(245, 158, 11, 0.58)" : "rgba(251, 191, 36, 0.38)"],
                [1, isDark ? "rgba(146, 64, 14, 0.54)" : "rgba(217, 119, 6, 0.28)"],
            ]);
            const count = Math.min(280, Math.max(48, Math.round((width / 3.4) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 35.9, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(hash1D(seed + 13.7) * Math.PI);
                if (idx % 6 === 0) {
                    // Soft warm moonlight cloud puff
                    const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 6.2);
                    g.addColorStop(0, "rgba(255, 251, 235, 0.72)");
                    g.addColorStop(0.55, "rgba(254, 240, 138, 0.32)");
                    g.addColorStop(1, "rgba(251, 191, 36, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
                    ctx.fill();
                }
                else if (idx % 7 === 1 && layer === 0) {
                    // Subtle dark-olive osmanthus tiny leaf behind golden florets
                    ctx.fillStyle = "#4d7c0f";
                    ctx.beginPath();
                    ctx.ellipse(0, 0, 4.4, 2.0, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                else {
                    // Unmistakable 4-petal tiny golden osmanthus cross-floret
                    const s = 0.65 + hash1D(seed + 23.1) * 0.5;
                    ctx.scale(s, s);
                    const petalColor = layer === 0
                        ? "#d97706"
                        : layer === 1
                            ? "#facc15"
                            : idx % 2 === 0
                                ? "#fef08a"
                                : "#fde047";
                    for (let p = 0; p < 4; p += 1) {
                        ctx.save();
                        ctx.rotate((p * Math.PI) / 2);
                        ctx.fillStyle = petalColor;
                        ctx.beginPath();
                        ctx.ellipse(0, -2.6, 1.55, 2.3, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }
                    ctx.fillStyle = "#b45309";
                    ctx.beginPath();
                    ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }, isDark ? "rgba(120, 53, 15, 0.42)" : "rgba(180, 83, 9, 0.2)");
            return;
        }
        case "double-ninth": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.56, [
                [0, isDark ? "rgba(234, 179, 8, 0.52)" : "rgba(250, 204, 21, 0.44)"],
                [0.6, isDark ? "rgba(180, 83, 9, 0.64)" : "rgba(217, 119, 6, 0.38)"],
                [1, isDark ? "rgba(113, 63, 18, 0.66)" : "rgba(161, 98, 7, 0.3)"],
            ]);
            const count = Math.min(240, Math.max(44, Math.round((width / 3.8) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 38.3, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 5 === 0) {
                    // Crimson dogwood (zhuyu) berry cluster
                    for (const [bx, by] of [
                        [-2.1, 0.6],
                        [1.9, 0.8],
                        [0, -1.7],
                    ]) {
                        ctx.fillStyle = layer === 0 ? "#991b1b" : "#dc2626";
                        ctx.beginPath();
                        ctx.arc(bx, by, 1.85, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
                        ctx.beginPath();
                        ctx.arc(bx - 0.5, by - 0.5, 0.55, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
                else {
                    // Slender golden chrysanthemum petal
                    ctx.rotate((hash1D(seed + 19.1) - 0.5) * 2.6);
                    const s = 0.72 + hash1D(seed + 29.7) * 0.45;
                    ctx.scale(s, s);
                    const g = ctx.createLinearGradient(0, -5.8, 0, 5.8);
                    g.addColorStop(0, layer === 2 ? "#fef9c3" : "#fde047");
                    g.addColorStop(1, layer === 0 ? "#b45309" : "#f59e0b");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.moveTo(0, -5.8);
                    ctx.bezierCurveTo(2.3, -3.2, 2.0, 3.2, 0, 5.8);
                    ctx.bezierCurveTo(-2.0, 3.2, -2.3, -3.2, 0, -5.8);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.restore();
            }, "rgba(120, 53, 15, 0.32)");
            return;
        }
        case "new-year": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.48, [
                [0, isDark ? "rgba(250, 204, 21, 0.42)" : "rgba(250, 204, 21, 0.32)"],
                [0.55, isDark ? "rgba(56, 189, 248, 0.42)" : "rgba(125, 211, 252, 0.34)"],
                [1, isDark ? "rgba(30, 58, 138, 0.38)" : "rgba(56, 189, 248, 0.18)"],
            ]);
            const count = Math.min(200, Math.max(38, Math.round((width / 4.3) * (0.4 + 0.6 * ratio))));
            const colors = ["#fef08a", "#facc15", "#7dd3fc", "#38bdf8", "#ffffff"];
            forEachLayeredSample(count, 41.9, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                const color = colors[idx % colors.length] ?? "#facc15";
                if (idx % 4 === 0) {
                    drawFourPointStar(ctx, 2.2 + hash1D(seed + 5.1) * 2.2, color);
                }
                else if (idx % 4 === 1) {
                    // Serpentine ribbon curl
                    ctx.rotate((hash1D(seed + 9.2) - 0.5) * 1.4);
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1.45;
                    ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.moveTo(-6, 1.5);
                    ctx.bezierCurveTo(-2, -3.5, 2, 3.5, 6, -1.5);
                    ctx.stroke();
                }
                else {
                    // Metallic champagne/ice confetti rectangle
                    ctx.rotate((hash1D(seed + 15.7) - 0.5) * 3.0);
                    ctx.fillStyle = color;
                    ctx.globalAlpha = layer === 0 ? 0.72 : 0.94;
                    ctx.fillRect(-3.4, -1.5, 6.8, 3.0);
                }
                ctx.restore();
            }, "rgba(30, 64, 175, 0.24)");
            return;
        }
        case "valentines": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.56, [
                [0, isDark ? "rgba(251, 113, 133, 0.52)" : "rgba(251, 113, 133, 0.4)"],
                [0.6, isDark ? "rgba(225, 29, 72, 0.64)" : "rgba(244, 63, 94, 0.36)"],
                [1, isDark ? "rgba(136, 19, 55, 0.68)" : "rgba(190, 18, 60, 0.3)"],
            ]);
            const count = Math.min(240, Math.max(44, Math.round((width / 3.8) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 39.7, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 6 === 0) {
                    drawFourPointStar(ctx, 2.0 + hash1D(seed + 4.8) * 1.6, "#fde68a");
                }
                else {
                    // Velvet cupped rose petal
                    ctx.rotate((hash1D(seed + 14.9) - 0.5) * 2.5);
                    const s = 0.76 + hash1D(seed + 23.4) * 0.45;
                    ctx.scale(s, s * (0.66 + hash1D(seed + 31.1) * 0.3));
                    const rGrad = ctx.createRadialGradient(-1, -1.5, 0.5, 0, 0, 6.4);
                    if (layer === 0) {
                        rGrad.addColorStop(0, "#e11d48");
                        rGrad.addColorStop(1, "#881337");
                    }
                    else if (layer === 1) {
                        rGrad.addColorStop(0, "#fda4af");
                        rGrad.addColorStop(0.55, "#f43f5e");
                        rGrad.addColorStop(1, "#be123c");
                    }
                    else {
                        rGrad.addColorStop(0, "#ffe4e6");
                        rGrad.addColorStop(0.55, "#fb7185");
                        rGrad.addColorStop(1, "#e11d48");
                    }
                    ctx.fillStyle = rGrad;
                    ctx.beginPath();
                    ctx.moveTo(0, 5.2);
                    ctx.bezierCurveTo(5.6, 3.0, 5.4, -4.4, 0, -5.2);
                    ctx.bezierCurveTo(-5.4, -4.4, -5.6, 3.0, 0, 5.2);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.restore();
            }, "rgba(136, 19, 55, 0.34)");
            return;
        }
        case "easter": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.52, [
                [0, isDark ? "rgba(192, 132, 252, 0.48)" : "rgba(216, 180, 254, 0.46)"],
                [0.58, isDark ? "rgba(110, 231, 183, 0.5)" : "rgba(167, 243, 208, 0.42)"],
                [1, isDark ? "rgba(16, 185, 129, 0.45)" : "rgba(110, 231, 183, 0.3)"],
            ]);
            const count = Math.min(230, Math.max(42, Math.round((width / 3.9) * (0.4 + 0.6 * ratio))));
            const pastelColors = ["#e9d5ff", "#fbcfe8", "#fef08a", "#a7f3d0", "#bae6fd"];
            forEachLayeredSample(count, 42.1, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                ctx.rotate(hash1D(seed + 11.2) * Math.PI);
                if (idx % 3 === 0) {
                    // 3-leaf mint clover
                    const leafColor = layer === 0 ? "#059669" : layer === 1 ? "#34d399" : "#6ee7b7";
                    ctx.fillStyle = leafColor;
                    for (let k = 0; k < 3; k += 1) {
                        ctx.save();
                        ctx.rotate((k * Math.PI * 2) / 3);
                        ctx.beginPath();
                        ctx.arc(0, -2.4, 2.0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }
                }
                else if (idx % 3 === 1) {
                    // 5-petal pastel meadow blossom
                    const blossomColor = pastelColors[idx % pastelColors.length] ?? "#fbcfe8";
                    ctx.fillStyle = blossomColor;
                    for (let k = 0; k < 5; k += 1) {
                        ctx.save();
                        ctx.rotate((k * Math.PI * 2) / 5);
                        ctx.beginPath();
                        ctx.ellipse(0, -2.5, 1.4, 2.0, 0, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    }
                    ctx.fillStyle = "#facc15";
                    ctx.beginPath();
                    ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
                    ctx.fill();
                }
                else {
                    // Tiny speckled pastel petal
                    ctx.fillStyle = pastelColors[(idx + 2) % pastelColors.length] ?? "#e9d5ff";
                    ctx.beginPath();
                    ctx.ellipse(0, 0, 3.0, 1.8, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = "rgba(255,255,255,0.75)";
                    ctx.fillRect(-0.6, -0.5, 1.1, 1.1);
                }
                ctx.restore();
            }, "rgba(91, 33, 182, 0.22)");
            return;
        }
        case "halloween": {
            drawHeightfieldBed(ctx, width, baselineY, heightfield, 0.56, [
                [0, isDark ? "rgba(109, 40, 217, 0.62)" : "rgba(126, 34, 206, 0.44)"],
                [0.6, isDark ? "rgba(59, 7, 100, 0.78)" : "rgba(88, 28, 135, 0.54)"],
                [1, isDark ? "rgba(24, 9, 44, 0.82)" : "rgba(59, 7, 100, 0.46)"],
            ]);
            const count = Math.min(200, Math.max(38, Math.round((width / 4.4) * (0.4 + 0.6 * ratio))));
            forEachLayeredSample(count, 45.1, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 6 === 0) {
                    // Tiny violet bat silhouette perched along twilight crest
                    ctx.rotate((hash1D(seed + 8.1) - 0.5) * 0.5);
                    ctx.fillStyle = layer === 2 ? "#c084fc" : "#4c1d95";
                    ctx.beginPath();
                    ctx.moveTo(0, -1.4);
                    ctx.quadraticCurveTo(3.2, -4.4, 6.2, -1.2);
                    ctx.quadraticCurveTo(3.6, 0.8, 1.6, 2.2);
                    ctx.lineTo(0, 3.0);
                    ctx.lineTo(-1.6, 2.2);
                    ctx.quadraticCurveTo(-3.6, 0.8, -6.2, -1.2);
                    ctx.quadraticCurveTo(-3.2, -4.4, 0, -1.4);
                    ctx.closePath();
                    ctx.fill();
                    ctx.fillStyle = "#fde047";
                    ctx.fillRect(-1.2, -0.4, 0.8, 0.8);
                    ctx.fillRect(0.5, -0.4, 0.8, 0.8);
                }
                else if (idx % 3 === 0) {
                    // Curling mystic twilight vine tendril
                    ctx.strokeStyle = layer === 2 ? "#a855f7" : "#6d28d9";
                    ctx.lineWidth = 1.25;
                    ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.moveTo(-6, 1.2);
                    ctx.bezierCurveTo(-2, -3.5, 2.5, 3.2, 6, -1.4);
                    ctx.stroke();
                }
                else {
                    // Miniature serrated autumn pumpkin leaf
                    ctx.rotate((hash1D(seed + 17.3) - 0.5) * 2.4);
                    ctx.fillStyle = layer === 0 ? "#7c2d12" : layer === 1 ? "#c2410c" : "#f97316";
                    ctx.beginPath();
                    ctx.moveTo(0, -4.4);
                    ctx.lineTo(3.8, -1.2);
                    ctx.lineTo(2.6, 2.8);
                    ctx.lineTo(0, 4.0);
                    ctx.lineTo(-2.6, 2.8);
                    ctx.lineTo(-3.8, -1.2);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.restore();
            }, "rgba(24, 9, 44, 0.52)");
            return;
        }
        case "christmas": {
            // Snow-dusted pine needles + holly leaves + ruby berries + warm fairy-light bulbs
            renderPhysicsSnowRidge(ctx, width, baselineY, heightfield, ratio, isDark);
            const count = Math.min(200, Math.max(40, Math.round((width / 4.2) * (0.4 + 0.6 * ratio))));
            const bulbColors = ["#fde047", "#ef4444", "#38bdf8", "#4ade80"];
            forEachLayeredSample(count, 37.9, (px, py, _h, layer, seed, idx) => {
                ctx.save();
                ctx.translate(px, py);
                if (idx % 7 === 0) {
                    // Warm glowing fairy-light bulb
                    const bulbColor = bulbColors[idx % bulbColors.length] ?? "#fde047";
                    const g = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 4.8);
                    g.addColorStop(0, "#ffffff");
                    g.addColorStop(0.35, bulbColor);
                    g.addColorStop(1, "rgba(253, 224, 71, 0)");
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
                    ctx.fill();
                }
                else if (idx % 5 === 1) {
                    // Ruby holly berry cluster
                    for (const [bx, by] of [
                        [-1.7, 0.6],
                        [1.6, 0.8],
                        [0, -1.3],
                    ]) {
                        ctx.fillStyle = "#dc2626";
                        ctx.beginPath();
                        ctx.arc(bx, by, 1.65, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.fillStyle = "rgba(255,255,255,0.85)";
                        ctx.beginPath();
                        ctx.arc(bx - 0.5, by - 0.5, 0.5, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
                else {
                    // Snow-dusted pine needle sprig / holly leaf
                    ctx.rotate((hash1D(seed + 12.9) - 0.5) * 2.1);
                    ctx.strokeStyle = layer === 0 ? "#14532d" : layer === 1 ? "#15803d" : "#22c55e";
                    ctx.lineWidth = 1.45;
                    ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.moveTo(-5.5, 0.4);
                    ctx.lineTo(5.5, -0.4);
                    ctx.moveTo(-2.5, 0.2);
                    ctx.lineTo(-4.2, -2.5);
                    ctx.moveTo(0.8, 0);
                    ctx.lineTo(-1.0, -2.8);
                    ctx.moveTo(3.2, -0.2);
                    ctx.lineTo(1.8, -2.6);
                    ctx.stroke();
                    if (layer === 2) {
                        ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
                        ctx.fillRect(-1.5, -1.8, 2.2, 1.1);
                    }
                }
                ctx.restore();
            }, "rgba(20, 83, 45, 0.34)");
            return;
        }
    }
}
function drawPerimeterMistZones(ctx, width, height, rgbPrimary, rgbSecondary, strength, ratio, intensityMul = 1) {
    const zones = [
        {
            cx: width + 4,
            cy: 0,
            rx: 132 + ratio * 88,
            ry: height * 0.94,
            rgb: rgbPrimary,
            a: 0.15 * strength * intensityMul,
        },
        {
            cx: width + 4,
            cy: height,
            rx: 102 + ratio * 66,
            ry: height * 0.78,
            rgb: rgbSecondary,
            a: 0.11 * strength * intensityMul,
        },
        {
            cx: -2,
            cy: height + 2,
            rx: 84 + ratio * 54,
            ry: height * 0.64,
            rgb: rgbSecondary,
            a: 0.1 * strength * intensityMul,
        },
    ];
    for (const z of zones) {
        ctx.save();
        ctx.translate(z.cx, z.cy);
        ctx.scale(1, z.ry / Math.max(1, z.rx));
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, z.rx);
        g.addColorStop(0, `rgba(${z.rgb}, ${z.a.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(${z.rgb}, ${(z.a * 0.36).toFixed(3)})`);
        g.addColorStop(1, `rgba(${z.rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, z.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
function drawRimBokehOrbs(ctx, width, height, rgbA, rgbB, strength, ratio, seedOffset, asStars = false) {
    const count = Math.round(16 + ratio * 18);
    for (let i = 0; i < count; i += 1) {
        const s = i * 31.3 + seedOffset;
        const rightSide = hash1D(s) < 0.66;
        const maxD = 82 + ratio * 48;
        const dist = Math.pow(hash1D(s + 1.7), 1.48) * maxD;
        const px = rightSide ? width - dist : dist;
        const py = rightSide ? hash1D(s + 2.3) * height : height * (0.35 + 0.65 * hash1D(s + 3.7));
        const r = 1.6 + hash1D(s + 8.9) * 2.8;
        const a = 0.24 * strength * (1 - dist / maxD) * (0.45 + 0.55 * hash1D(s + 6.7));
        const rgb = i % 2 === 0 ? rgbA : rgbB;
        if (asStars && i % 3 === 0) {
            ctx.save();
            ctx.translate(px, py);
            ctx.globalAlpha = Math.min(0.65, a * 2.2);
            drawFourPointStar(ctx, r * 1.1, `rgb(${rgb})`);
            ctx.restore();
        }
        else {
            const g = ctx.createRadialGradient(px, py, 0.2, px, py, r);
            g.addColorStop(0, `rgba(${rgb}, ${a.toFixed(3)})`);
            g.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}
/**
 * Draws procedural inner-rim glass effects dispatching by `festivalId` FIRST across all 12
 * festivals and falling back to the 4 base seasons only when `festivalId === null`.
 */
function renderProceduralRimGlassEffect(ctx, width, height, kind, festivalId, ratio, isDark) {
    ctx.clearRect(0, 0, width, height);
    if (width < 40 || height < 24)
        return;
    const strength = 0.52 + clamp01(ratio) * 0.48;
    if (festivalId !== null) {
        switch (festivalId) {
            case "spring-festival":
                drawPerimeterMistZones(ctx, width, height, "239, 68, 68", "251, 191, 36", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "253, 224, 71", "248, 113, 113", strength, ratio, 11, true);
                return;
            case "lantern-festival":
                drawPerimeterMistZones(ctx, width, height, "251, 146, 60", "253, 224, 71", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "254, 240, 138", "251, 146, 60", strength, ratio, 23);
                return;
            case "qingming": {
                // Solemn misty celadon rain rim — strictly zero red!
                drawPerimeterMistZones(ctx, width, height, "108, 154, 139", "167, 243, 208", strength, ratio, 0.78);
                ctx.save();
                ctx.strokeStyle = isDark
                    ? `rgba(167, 243, 208, ${(0.14 * strength).toFixed(3)})`
                    : `rgba(15, 118, 110, ${(0.12 * strength).toFixed(3)})`;
                ctx.lineWidth = 0.65;
                const streaks = Math.round(12 + ratio * 12);
                for (let i = 0; i < streaks; i += 1) {
                    const s = i * 29.7 + 3.1;
                    const rightSide = hash1D(s) < 0.68;
                    const px = rightSide ? width - 6 - hash1D(s + 1.3) * 58 : 6 + hash1D(s + 1.3) * 42;
                    const py = 4 + hash1D(s + 2.9) * (height - 14);
                    const len = 7 + hash1D(s + 4.1) * 9;
                    ctx.beginPath();
                    ctx.moveTo(px, py);
                    ctx.lineTo(px - len * 0.24, py + len);
                    ctx.stroke();
                }
                ctx.restore();
                return;
            }
            case "dragon-boat": {
                drawPerimeterMistZones(ctx, width, height, "16, 185, 129", "110, 231, 183", strength, ratio);
                const dropCount = Math.round(16 + ratio * 22);
                for (let i = 0; i < dropCount; i += 1) {
                    const s = i * 43.1 + 9.2;
                    const rightSide = hash1D(s) < 0.65;
                    const dist = Math.pow(hash1D(s + 1.7), 1.5) * (54 + ratio * 42);
                    const px = rightSide ? width - 4 - dist : 4 + dist;
                    const py = rightSide
                        ? 6 + hash1D(s + 2.9) * (height - 12)
                        : height - 6 - hash1D(s + 3.7) * (height * 0.62);
                    ctx.save();
                    ctx.globalAlpha = Math.max(0.14, (1 - dist / 100) * strength * 0.68);
                    drawMiniGlassDroplet(ctx, px, py, 1.1 + hash1D(s + 5.1) * 1.9, isDark, "110, 231, 183");
                    ctx.restore();
                }
                return;
            }
            case "qixi":
                drawPerimeterMistZones(ctx, width, height, "167, 139, 250", "244, 114, 182", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "221, 214, 254", "249, 168, 212", strength, ratio, 41, true);
                return;
            case "mid-autumn":
                // Gilded osmanthus-moon rim (ZERO maple orange/red!)
                drawPerimeterMistZones(ctx, width, height, "250, 204, 21", "254, 243, 199", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "254, 240, 138", "245, 158, 11", strength, ratio, 53, true);
                return;
            case "double-ninth":
                drawPerimeterMistZones(ctx, width, height, "234, 179, 8", "217, 119, 6", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "253, 224, 71", "245, 158, 11", strength, ratio, 67);
                return;
            case "new-year":
                drawPerimeterMistZones(ctx, width, height, "250, 204, 21", "125, 211, 252", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "254, 240, 138", "125, 211, 252", strength, ratio, 79, true);
                return;
            case "valentines":
                drawPerimeterMistZones(ctx, width, height, "251, 113, 133", "253, 164, 175", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "255, 228, 230", "251, 113, 133", strength, ratio, 89);
                return;
            case "easter":
                drawPerimeterMistZones(ctx, width, height, "192, 132, 252", "110, 231, 183", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "233, 213, 255", "167, 243, 208", strength, ratio, 97, true);
                return;
            case "halloween":
                drawPerimeterMistZones(ctx, width, height, "168, 85, 247", "249, 115, 22", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "192, 132, 252", "251, 146, 60", strength, ratio, 109, true);
                return;
            case "christmas": {
                drawPerimeterMistZones(ctx, width, height, "186, 230, 253", "52, 211, 153", strength, ratio);
                drawRimBokehOrbs(ctx, width, height, "253, 224, 71", "248, 113, 113", strength, ratio, 127, true);
                // Subtle frosty stipple along perimeter
                const speckCount = Math.round(120 + ratio * 150);
                for (let i = 0; i < speckCount; i += 1) {
                    const s = i * 37.3 + 5.1;
                    const rightSide = hash1D(s) < 0.65;
                    const maxD = 54 + ratio * 52;
                    const d = Math.pow(hash1D(s + 1.3), 2.1) * maxD;
                    const px = rightSide ? width - d : d;
                    const py = hash1D(s + 2.7) * height;
                    const alpha = (isDark ? 0.36 : 0.28) * strength * (1 - d / maxD);
                    ctx.fillStyle = isDark
                        ? `rgba(240, 249, 255, ${alpha.toFixed(3)})`
                        : `rgba(147, 197, 253, ${alpha.toFixed(3)})`;
                    ctx.fillRect(px, py, 0.9, 0.9);
                }
                return;
            }
        }
    }
    if (kind === "winter-snow") {
        const frostZones = [
            { cx: width + 4, cy: 0, rx: 145 + ratio * 115, ry: height * 0.98, a: 0.34 * strength },
            { cx: width + 4, cy: height, rx: 115 + ratio * 90, ry: height * 0.84, a: 0.24 * strength },
            { cx: -2, cy: height + 2, rx: 94 + ratio * 66, ry: height * 0.72, a: 0.26 * strength },
            { cx: -2, cy: -2, rx: 56 + ratio * 42, ry: height * 0.5, a: 0.12 * strength },
        ];
        for (const z of frostZones) {
            ctx.save();
            ctx.translate(z.cx, z.cy);
            ctx.scale(1, z.ry / Math.max(1, z.rx));
            const g = ctx.createRadialGradient(0, 0, 2, 0, 0, z.rx);
            const rgb = isDark ? "226, 240, 255" : "186, 224, 252";
            g.addColorStop(0, `rgba(${rgb}, ${z.a.toFixed(3)})`);
            g.addColorStop(0.45, `rgba(${rgb}, ${(z.a * 0.4).toFixed(3)})`);
            g.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, z.rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        const drawDelicateIceNeedles = (originX, originY, baseAngle, spreadRad, maxLen, branches, maxAlpha, seedBase) => {
            ctx.save();
            ctx.lineCap = "round";
            for (let b = 0; b < branches; b += 1) {
                const s = seedBase + b * 31.7;
                const sx = Math.max(0, Math.min(width, originX + (hash1D(s + 1.1) - 0.5) * 14));
                const sy = Math.max(0, Math.min(height, originY + (hash1D(s + 2.3) - 0.5) * 16));
                const ang = baseAngle + (hash1D(s + 3.7) - 0.5) * spreadRad;
                const len = maxLen * (0.4 + 0.6 * hash1D(s + 5.1)) * (0.55 + 0.45 * strength);
                const ex = sx + Math.cos(ang) * len;
                const ey = sy + Math.sin(ang) * len;
                const lg = ctx.createLinearGradient(sx, sy, ex, ey);
                const edgeA = maxAlpha * strength * (0.5 + 0.5 * hash1D(s + 7.9));
                lg.addColorStop(0, isDark
                    ? `rgba(244, 250, 255, ${edgeA.toFixed(3)})`
                    : `rgba(125, 196, 248, ${edgeA.toFixed(3)})`);
                lg.addColorStop(0.55, isDark
                    ? `rgba(210, 232, 252, ${(edgeA * 0.36).toFixed(3)})`
                    : `rgba(147, 197, 253, ${(edgeA * 0.34).toFixed(3)})`);
                lg.addColorStop(1, "rgba(224, 242, 254, 0)");
                ctx.strokeStyle = lg;
                ctx.lineWidth = 0.55 + hash1D(s + 11.3) * 0.42;
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(ex, ey);
                ctx.stroke();
                const barbs = 1 + Math.floor(hash1D(s + 13.1) * 2);
                for (let k = 1; k <= barbs; k += 1) {
                    const frac = k / (barbs + 1.3);
                    const bx = sx + (ex - sx) * frac;
                    const by = sy + (ey - sy) * frac;
                    const bLen = len * (0.28 - frac * 0.1) * (0.65 + 0.35 * hash1D(s + k * 9.3));
                    for (const dir of [-1, 1]) {
                        const bAng = ang + dir * (Math.PI / 3 + (hash1D(s + k * 5.1 + dir) - 0.5) * 0.22);
                        ctx.strokeStyle = isDark
                            ? `rgba(232, 244, 255, ${(edgeA * (0.56 - frac * 0.26)).toFixed(3)})`
                            : `rgba(125, 196, 248, ${(edgeA * (0.52 - frac * 0.24)).toFixed(3)})`;
                        ctx.lineWidth = 0.46;
                        ctx.beginPath();
                        ctx.moveTo(bx, by);
                        ctx.lineTo(bx + Math.cos(bAng) * bLen, by + Math.sin(bAng) * bLen);
                        ctx.stroke();
                    }
                }
            }
            ctx.restore();
        };
        drawDelicateIceNeedles(width - 1, 6, Math.PI * 0.78, 1.0, 62 + ratio * 36, Math.round(6 + ratio * 5), isDark ? 0.52 : 0.46, 101);
        drawDelicateIceNeedles(width - 1, height * 0.52, Math.PI, 1.1, 48 + ratio * 26, Math.round(4 + ratio * 4), isDark ? 0.4 : 0.36, 307);
        drawDelicateIceNeedles(width - 2, height - 4, -Math.PI * 0.78, 0.9, 46 + ratio * 24, Math.round(4 + ratio * 3), isDark ? 0.38 : 0.34, 509);
        drawDelicateIceNeedles(2, height - 3, -Math.PI * 0.22, 0.85, 34 + ratio * 22, Math.round(4 + ratio * 3), isDark ? 0.42 : 0.38, 701);
        const speckCount = Math.round(240 + ratio * 320);
        for (let i = 0; i < speckCount; i += 1) {
            const s = i * 41.3 + 7.1;
            const zone = hash1D(s);
            let px;
            let py;
            let edgeFactor;
            if (zone < 0.62) {
                const maxD = 64 + ratio * 84;
                const d = Math.pow(hash1D(s + 1.3), 2.15) * maxD;
                px = width - d;
                py = hash1D(s + 2.7) * height;
                edgeFactor = 1 - d / maxD;
            }
            else if (zone < 0.84) {
                const maxD = 42 + ratio * 36;
                const d = Math.pow(hash1D(s + 3.1), 2.1) * maxD;
                px = d;
                py = height - Math.pow(hash1D(s + 4.3), 1.4) * (height * 0.65);
                edgeFactor = 1 - d / maxD;
            }
            else {
                px = hash1D(s + 5.7) * width;
                const top = hash1D(s + 6.9) > 0.45;
                const maxD = 12 + ratio * 10;
                const d = Math.pow(hash1D(s + 8.3), 2.2) * maxD;
                py = top ? d : height - d;
                edgeFactor = 1 - d / maxD;
            }
            const alpha = (isDark ? 0.46 : 0.36) *
                strength *
                (0.2 + 0.8 * edgeFactor) *
                (0.35 + 0.65 * hash1D(s + 11.7));
            const sz = 0.55 + hash1D(s + 13.9) * 0.95;
            ctx.fillStyle = isDark
                ? `rgba(240, 249, 255, ${alpha.toFixed(3)})`
                : `rgba(147, 197, 253, ${alpha.toFixed(3)})`;
            ctx.fillRect(px, py, sz, sz);
        }
        return;
    }
    if (kind === "autumn-leaves") {
        drawPerimeterMistZones(ctx, width, height, "251, 146, 60", "234, 88, 12", strength, ratio);
        drawRimBokehOrbs(ctx, width, height, "253, 224, 71", "251, 146, 60", strength, ratio, 5.3);
        return;
    }
    if (kind === "summer-dew") {
        // 1. Crisp ice-aqua & jade-mint cooling water-mist glaze hugging right & bottom-left glass rims
        drawPerimeterMistZones(ctx, width, height, "56, 189, 248", "52, 211, 153", strength, ratio, 1.05);
        // 2. Glistening spherical sliding condensation droplets with delicate vertical water micro-trails
        const dropCount = Math.round(30 + ratio * 46);
        for (let i = 0; i < dropCount; i += 1) {
            const s = i * 47.9 + 11.1;
            const rightSide = hash1D(s) < 0.65;
            const dist = Math.pow(hash1D(s + 1.7), 1.55) * (62 + ratio * 52);
            const px = rightSide ? width - 4 - dist : 4 + dist;
            const py = rightSide
                ? 8 + hash1D(s + 2.9) * (height - 14)
                : height - 6 - hash1D(s + 3.7) * (height * 0.65);
            const r = 1.2 + hash1D(s + 5.3) * 2.4;
            const fade = 1 - dist / (68 + ratio * 52);
            ctx.save();
            ctx.globalAlpha = Math.max(0.16, fade * strength * 0.82);
            if (r >= 2.2) {
                const trailLen = 6 + hash1D(s + 7.1) * 10;
                const trailG = ctx.createLinearGradient(px, py - trailLen, px, py);
                trailG.addColorStop(0, "rgba(224, 242, 254, 0)");
                trailG.addColorStop(1, isDark ? "rgba(186, 230, 253, 0.36)" : "rgba(56, 189, 248, 0.3)");
                ctx.strokeStyle = trailG;
                ctx.lineWidth = r * 0.55;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(px, Math.max(2, py - trailLen));
                ctx.lineTo(px, py);
                ctx.stroke();
            }
            drawMiniGlassDroplet(ctx, px, py, r, isDark, i % 3 === 0 ? "110, 231, 183" : "125, 211, 252");
            ctx.restore();
        }
        // 3. Warm golden summer-night firefly glow bokeh accents contrasting the cool aqua rim
        drawRimBokehOrbs(ctx, width, height, "254, 240, 138", "110, 231, 183", strength, ratio, 17.3);
        return;
    }
    drawPerimeterMistZones(ctx, width, height, "249, 168, 212", "251, 207, 232", strength, ratio);
    drawRimBokehOrbs(ctx, width, height, "255, 228, 230", "249, 168, 212", strength, ratio, 4.1);
}
