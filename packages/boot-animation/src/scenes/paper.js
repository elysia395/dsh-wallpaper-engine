// 01 · 纸面、远山和飞白共用蓝墨，折线采样保留落笔轻重与连笔方向。
function paperSky(s) {
  const { g, X, T, B } = s;
  sky(s, 0, "#edeae3", 0.36, "#f9f8ef", 0.7, "#f6f5ed", 1, "#e8e7df");
  const r = rng(26721);
  for (let i = 0; i < 320; i++) {
    const x = (r() * 2 - 1) * X,
      y = mix(T, B, r());
    glow(g, x, y, 20 + r() * 180, 6 + r() * 76, i % 2 ? "#acbdbd" : "#fffcf9", 0.031 + r() * 0.068);
  }
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    for (let layer = 0; layer < 5; layer++) {
      const start = 100 + layer * 43,
        base = 417 + layer * 14,
        freq = 1.12 + 0.26 * layer;
      const peak = side === -1 ? 0.94 : 1.12;
      g.beginPath();
      g.moveTo(start, base + 10);
      for (let x = start; x <= X + 6; x += 2.4) {
        const z =
          s.cloud((x / 174) * freq + 13 * layer, 13 + side) + 0.17 * s.noise(x * 0.045, layer * 13) + 0.057 * r();
        const h = pow(z, 1.49) * (255 - 18 * layer) * smooth(start, start + 360, x) * peak;
        g.lineTo(x, base - h);
      }
      g.lineTo(X + 9, base + 25);
      g.closePath();
      g.fillStyle = vertical(g, base - 208, base + 12, 0, "#203e62", 0.48, "#557290", 1, "#f8f7ee00");
      g.globalAlpha = 0.16 + layer * 0.07;
      g.fill();
    }
    g.restore();
  }
  for (let i = 0; i < 640; i++) {
    const x = (r() * 2 - 1) * X,
      y = 437 + r() ** 1.8 * 138;
    line(g, x, y, x + r() * 117, y - 0.56 * r(), "#729899", 0.42 + r() * 1.35, 0.054 + r() * 0.12);
  }
  for (let i = 0; i < 3400; i++) {
    const x = (r() * 2 - 1) * X,
      y = T + (B - T) * r();
    line(g, x, y, x + (r() - 0.5) * 13, y + (r() - 0.5) * 8, i % 2 ? "#425869" : "#fffaf6", 0.5, 0.065);
  }
  grain(s, 0.245);
}
function pen(strokes) {
  let length = 0;
  const points = [];
  for (const [start, ...curves] of strokes) {
    let p = start;
    for (const [a, b, c, d, x, y, width] of curves) {
      let u = p[0],
        v = p[1];
      for (let j = 1; j <= 65; j++) {
        const t = j / 65,
          q = 1 - t;
        const xx = q * q * q * p[0] + 3 * q * q * t * a + 3 * q * t * t * c + t * t * t * x;
        const yy = q * q * q * p[1] + 3 * q * q * t * b + 3 * q * t * t * d + t * t * t * y;
        length += Math.hypot(xx - u, yy - v);
        points.push([u, v, xx, yy, mix(p[2], width, t), length]);
        u = xx;
        v = yy;
      }
      p = [x, y, width];
    }
  }
  return { length, points };
}
function createSignature() {
  return pen([
    [
      [-164, 42, 1],
      [-137, 8, -115, -30, -106, -63, 7.4],
      [-113, -43, -174, 62, -166, 55, 1.25],
    ],
    [
      [-210, -14, 1.3],
      [-198, -39, -80, -106, -58, -58, 4.3],
      [-31, 3, -192, 84, -207, 51, 7.9],
      [-216, 32, -119, 20, -52, 7, 1.1],
    ],
    [
      [53, -53, 1.1],
      [38, -28, 82, -87, 40, -83, 3.2],
      [5, -81, -77, -35, -54, -16, 9.6],
      [-40, -4, 18, -7, 9, 10, 5.7],
      [-8, 41, -149, 73, -100, 43, 2.4],
      [-77, 29, 46, -1, 99, -27, 1.1],
    ],
    [
      [67, 10, 1.3],
      [82, -21, 120, -101, 100, -72, 3.4],
      [78, -39, 37, 41, 24, 44, 8],
      [30, 43, 45, 28, 54, 17, 1.2],
    ],
    [
      [163, -80, 1.7],
      [132, -37, 93, 35, 96, 39, 8.7],
      [99, 45, 112, 26, 128, 14, 1.2],
    ],
    [
      [14, 10, 1.1],
      [69, -11, 129, -30, 206, -44, 5],
      [213, -44, 196, -44, 187, -43, 0.5],
    ],
    [
      [-227, 82, 0.6],
      [-176, 55, 80, 40, 209, 49, 3.5],
      [165, 48, 137, 51, 122, 52, 0.42],
    ],
  ]);
}
function sign(s, p) {
  const { g, hand, mark } = s;
  if (p <= 0) return;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.scale(0.94, 0.94);
  g.rotate(-0.026);
  const total = hand.length * p;
  let last;
  for (const pt of hand.points) {
    const [x, y, u, v, w, d] = pt;
    if (d > total) break;
    line(g, x, y, u, v, "#102c50", w, 1);
    if (w > 4.5) line(g, x + 0.17 * w, y - 0.6 * w, u + 0.22 * w, v - 0.62 * w, "#294771", 0.68, 0.6);
    last = pt;
  }
  if (p < 1 && last) dot(g, last[2], last[3], max(last[4] * 0.58, 1.65), "#123b6b");
  if (p > 0.965) {
    g.translate(194, 14);
    g.rotate(0.094);
    g.globalAlpha *= smooth(0.965, 1, p);
    g.fillStyle = "#c83e26";
    g.beginPath();
    g.roundRect(-16, -17, 32, 34, 3);
    g.fill();
    g.strokeStyle = "#f6efe5";
    g.lineWidth = 1.2;
    g.strokeRect(-13, -14, 26, 28);
    g.translate(-10, -7);
    g.scale(0.86, 0.86);
    g.fillStyle = "#fff7ed";
    g.fill(mark);
  }
  g.restore();
}
function drawPaper(s, t) {
  const { g, X } = s;
  const ink = "#134584",
    wave = pulse(t, 0.021, 0.162, 0.505, 0.725);
  g.save();
  g.globalAlpha = wave;
  for (let i = 0; i < 47; i++) {
    const [a, b, c, d] = s.specks[i];
    const cx = (a - 0.5) * 430,
      cy = 458 + (b - 0.5) * 37,
      sw = 56 + d * 228;
    line(g, cx - sw, cy, cx + sw, cy + 2.1 * c, "#254e7a", 0.8 + c * 2.7, 0.04 + d * 0.07);
  }
  const brush = smooth(0.04, 0.41, t);
  for (let i = 0; i < 22; i++) {
    const [a, b, c, d] = s.specks[i + 50];
    ellipse(
      g,
      -5,
      374,
      338 + 35 * d,
      252 + 22 * c,
      -0.32,
      ink,
      i < 2 ? 5 : 1.6 * d + 0.4,
      0.04 + 0.105 * b,
      -0.05 - 3.62 * brush * a - 0.12,
      -0.05,
    );
  }
  for (let i = 0; i < 91; i++) {
    const [a, b, c, d, e] = s.specks[100 + i],
      theta = a * PI * 1.09;
    if (a > brush) continue;
    const x = cos(theta) * (388 + b * 72),
      y = 370 - sin(theta) * (306 + c * 50) - 0.17 * x;
    dot(g, x, y, d * d * (i % 15 === 0 ? 9 : 2.15) + 0.35, ink, (1 - c) * 0.64);
    if (i % 10 === 0) dot(g, x - 6, y + 13, d * 2.7, "#103e80", 0.46);
  }
  g.restore();
  const drop = smooth(0.002, 0.109, t);
  if (drop < 1) {
    const dy = 46 + drop * drop * 403;
    dot(g, 66, dy, 7 + drop * 2, ink, 0.92);
    dot(g, 67, dy - 21, 2.2, ink, 0.62);
  }
  ripples(s, t, 9, 457, ink, 0.96, 0.76);
  s.breach(s, t, -6, 464, 1060, 0.22);
  spray(s, t, 0, 453, ink, 0.92, 129);
  const settle = smooth(0.57, 0.724, t);
  g.save();
  g.translate(-5, 570 - 202 * settle);
  const z = 1 + 0.31 * settle;
  g.scale(z, z);
  sign(s, smooth(0.105, 0.351, t));
  g.restore();
}
