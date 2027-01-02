// 04 · 围绕鲸跃建立三层轨道。八个光点穿过前后景，在落水时回到同一中心。
const palette = ["#ff5488", "#ff9355", "#ffdf64", "#6bf5b7", "#62edff", "#6193ff", "#a16aff", "#f381fb"];
function orbitSky(s) {
  const { g, X, B, T } = s;
  sky(s, 0, "#080819", 0.43, "#100f2e", 0.69, "#171234", 1, "#070615");
  glow(g, -272, 283, 645, 455, "#2e35a6", 0.42);
  glow(g, 375, 475, 693, 491, "#8c2d99", 0.23);
  glow(g, 0, 360, 432, 415, "#080917", 0.87);
  nebula(s);
  staticStars(s, B, 2.76, 0.96);
  const rand = rng(67424);
  for (let j = 0; j < 2000; j++) {
    const p = rand() * TAU,
      r = 270 + rand() ** 1.8 * 120;
    const x = cos(p) * r,
      y = 350 + sin(p) * r;
    dot(g, x, y, 0.2 + rand() * 0.8, j % 4 ? "#a999ee" : "#ffe19b", rand() * 0.45);
  }
  for (let j = 0; j < 18; j++) {
    const x = (rand() * 2 - 1) * X,
      y = T + rand() * (B - T),
      sz = 4 + rand() * 8;
    glow(g, x, y, sz * 3, sz * 3, "#817afc", 0.48);
    star(g, x, y, sz, "#f9eaff", 0.87, 1.24);
  }
  grain(s, 0.082);
}
function orbitXY(a, r, h, rot) {
  return [cos(a) * r * cos(rot) - sin(a) * h * sin(rot), sin(a) * h * cos(rot) + cos(a) * r * sin(rot)];
}
function drawStars(s, t) {
  const { g, X, B } = s;
  const rise = out(t / 0.19),
    sink = smooth(0.516, 0.75, t),
    u = (1 - sink) * rise;
  const center = 340 + 20 * sink;
  twinkle(s, t, B, 119);
  for (let i = 0; i < 6; i++) {
    const [a, b, c, d] = s.specks[i + 61],
      f = sat((t - 0.044 - i * 0.083) / 0.184);
    if (f <= 0 || f >= 1) continue;
    const x = (2 * a - 1) * X + 260 - f * 481,
      y = b * 345 + 164 * f;
    line(g, x, y, x + 155, y - 54, across(g, x, x + 155, 0, "#ffedc5", 1, "#eec9fe00"), 1.2, sin(f * PI));
    dot(g, x, y, 1.5, "#ffffff", sin(f * PI));
  }
  if (u > 0.003) {
    g.save();
    g.translate(0, center);
    g.globalAlpha = sat(1.9 * u);
    g.scale(u, u);
    for (let j = 0; j < 4; j++) {
      const r = [266, 284, 301, 317][j];
      ellipse(
        g,
        0,
        0,
        r,
        r,
        0,
        j % 2 ? "#c7b4ff" : "#fee5a4",
        j === 1 ? 1.25 : 0.68,
        0.25 + j * 0.047,
        -PI * 0.5,
        -PI * 0.5 + TAU * rise,
      );
    }
    for (let i = 0; i < 120; i++) {
      const angle = (i * PI) / 60 + t * 0.21;
      const a = cos(angle),
        b = sin(angle),
        sz = i % 5 === 0 ? 9 : 3;
      line(g, a * 295, b * 295, a * (295 + sz), b * (295 + sz), "#f7e3ba", 1, 0.4);
      if (i % 15 === 0) star(g, a * 317, b * 317, 5.7, "#ffdf96", 0.93, 1.25);
    }
    for (let j = 0; j < 3; j++) {
      const r = [456, 487, 387][j],
        h = [108, 180, 96][j];
      const angle = [-0.31, 0.416, -0.72][j] + t * 0.16;
      ellipse(g, 0, 0, r, h, angle, ["#ffe0a9", "#aab7ff", "#a694e8"][j], 0.93, j === 0 ? 0.83 : 0.39);
      if (!j) ellipse(g, 0, 0, r + 9, h + 9, angle, "#fff6dc", 0.5, 0.7);
    }
    g.restore();
  }
  const nodes = [];
  for (let i = 0; i < 8; i++) {
    const a = TAU * (i / 8 + t * 0.18) + 0.35,
      r = (i % 2 === 0 ? 429 : 331) * u;
    const x = cos(a) * r,
      y = center + sin(a) * r * 0.704;
    nodes.push([x, y]);
    const col = palette[i],
      rr = 6.5 + 2 * cos(i + 5 * t);
    glow(g, x, y, 40, 40, col, 0.48 * u);
    glow(g, x, y, 15, 15, col, 0.8 * u);
    dot(g, x, y, rr * 0.43, "#fff9e0", u);
    star(g, x, y, rr * 2.1, "#fffaff", u, 1.43);
  }
  if (u > 0.001) {
    for (let i = 0; i < 8; i++) line(g, ...nodes[i], ...nodes[(i + 1) % 8], "#c9b8fa", 0.86, 0.27 * u);
  }
  glow(g, 0, 326, 346, 291, "#0a0a2b", u * 0.86);
  const p = pulse(t, 0.04, 0.16, 0.48, 0.69);
  glow(g, 0, 504, 412, 109, "#6445d6", 0.39 * p);
  s.breach(s, t, -14, 508, 1082);
  for (let i = 0; i < 468; i++) {
    const [a, b, c, d, e, f] = s.specks[i + 210],
      launch = (i % 2 ? 0.073 : 0.46) + a * 0.158;
    const q = sat((t - launch) / 0.268);
    if (q === 0 || q === 1) continue;
    const r = out(q);
    const target = orbitXY(b * TAU + q, 463, 116, -0.297 + t * 0.16);
    const x = mix((i % 2 ? 124 : -169) + (c - 0.5) * 126, target[0], r) * (1 - sink);
    const y = mix(516 + 47 * (d - 0.5), center + target[1], r) - sin(q * PI) * 136 * f;
    const al = sin(q * PI),
      color = i % 3 ? "#ffe2a0" : "#dbceff";
    if (i % 12 === 0) star(g, x, y, 2 + e * 6, color, al, 1.36);
    else dot(g, x, y, 0.55 + 1.25 * e, color, al * 0.84);
  }
  if (u > 0.004) {
    g.save();
    g.translate(0, center);
    g.scale(u, u);
    const rot = -0.31 + t * 0.16,
      spread = pulse(t, 0.03, 0.161, 0.55, 0.732);
    ellipse(g, 0, 0, 456, 108, rot, "#ffeabc", 1.45, 0.84 * spread, 0.14, PI - 0.32);
    for (let j = 0; j < 126; j++) {
      const [a, b, c, d] = s.specks[j + 114],
        angle = ((a + t * 0.48) % 1) * PI;
      const [x, y] = orbitXY(angle, 456 + (c - 0.5) * 20, 108 + (b - 0.5) * 19, rot);
      dot(g, x, y, 0.66 + 1.6 * d, "#ffde9f", 0.83 * spread);
      if (j % 14 === 0) star(g, x, y, 4.8, "#fff4da", 0.89 * spread, 1.23);
    }
    g.restore();
  }
  const energy = smooth(0.52, 0.73, t);
  glow(g, 0, center, 240, 214, "#e5beff", energy * 0.58);
  glow(g, 0, center, 278, 12, "#ffd8ab", energy * 0.9);
  star(g, 0, center, 62, "#fff4ce", energy, 1.23);
}
