// The stones, their light worked out for each point of the screen, so that they
// are sharp at any size. Light comes from the upper left; at night it is a lamp's.
const KINDS = 8;
const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (from, to, value) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t); };

function sprite(size, paint) {
  const canvas = new OffscreenCanvas(size, size), brush = canvas.getContext("2d"), image = brush.createImageData(size, size);
  paint(image.data);
  brush.putImageData(image, 0, 0);
  return canvas;
}

// What stones are made of: the color of each kind, how strongly the rings of
// the white and the flecks of either show, how sharply they shine, and what a
// clear one lets through of the light on its far side.
export const STONES = {
  shell: { white: { base: [0.985, 0.955, 0.895], rings: 1, shine: 1 }, black: { base: [0.07, 0.068, 0.076], shine: 1 } },
  glass: { white: { base: [0.93, 0.965, 0.96], rings: 0, shine: 2.6, through: 0.3 }, black: { base: [0.045, 0.06, 0.1], shine: 1.7, through: 0.34, tint: [0.2, 0.42, 0.62] } },
  jade: { white: { base: [0.78, 0.92, 0.77], rings: 0, cloud: 0.05, shine: 1.5, through: 0.16 }, black: { base: [0.06, 0.23, 0.17], cloud: 0.06, shine: 1.25, through: 0.26, tint: [0.2, 0.62, 0.44] } },
  wood: { white: { base: [0.95, 0.845, 0.66], rings: 1.5, shine: 0.25 }, black: { base: [0.2, 0.105, 0.065], rings: 0.7, shine: 0.45 } },
  clay: { white: { base: [0.95, 0.885, 0.79], rings: 0, flecks: 0.075, shine: 0.06 }, black: { base: [0.19, 0.17, 0.165], flecks: 0.05, shine: 0.1 } },
  river: { white: { base: [0.9, 0.895, 0.875], rings: 0, cloud: 0.07, flecks: 0.045, shine: 0.35 }, black: { base: [0.15, 0.165, 0.185], cloud: 0.045, flecks: 0.03, shine: 0.5 } },
};

const rgb = (color, by = 1) => `rgb(${color.map((c) => Math.round(255 * clamp(c * by))).join(" ")})`;
/** The very stones of the board as a style sheet has them, for the ones beside names: { black, white }. */
export function inStyle(made, night) {
  const baked = bakeStones(132, night, made, 1);
  return Object.fromEntries(["black", "white"].map((color) => {
    const canvas = document.createElement("canvas"), { size } = baked;
    canvas.width = canvas.height = size - 4;
    canvas.getContext("2d").drawImage(baked[color][0], -2, -2);
    return [color, `url("${canvas.toDataURL("image/png")}") center / 100% 100%`];
  }));
}
/** The painted bowl with the stones in it that lie on the board: the black ones without the brown of the paint. */
export function fill(bowl, made, white) {
  const { width, height } = bowl, canvas = document.createElement("canvas"), b = canvas.getContext("2d"), { base } = STONES[made][white ? "white" : "black"];
  canvas.width = width; canvas.height = height;
  b.drawImage(bowl, 0, 0);
  b.beginPath(); b.arc(width * 0.498, height * 0.49, width * 0.362, 0, 7); b.clip();
  b.globalCompositeOperation = "color"; b.globalAlpha = made === "shell" ? (white ? 0.35 : 0.86) : white ? 0.6 : 1; b.fillStyle = rgb(base); b.fillRect(0, 0, width, height); b.globalAlpha = 1;
  if (white) { b.globalCompositeOperation = "multiply"; b.fillStyle = rgb(base.map((c, i) => c / STONES.shell.white.base[i])); } else if (made === "shell") { b.globalCompositeOperation = "multiply"; b.fillStyle = "#a9a7ac"; } else { b.globalCompositeOperation = "screen"; b.fillStyle = rgb(base, 0.8); }
  b.fillRect(0, 0, width, height);
  return canvas.toDataURL("image/webp", 0.9);
}

/** Bakes every stone `across` device pixels wide: { black[], white[], shade, size }. */
export function bakeStones(across, night, made = "shell", kinds = KINDS) {
  const size = Math.ceil(across) + 4, middle = size / 2, radius = across / 2;
  const light = [-0.46, -0.58, 0.67], sun = night ? [1, 0.83, 0.6] : [1, 0.97, 0.91];
  const fill = night ? [0.2, 0.2, 0.3] : [0.42, 0.44, 0.48];

  const stuff = STONES[made] ?? STONES.shell;
  // Two slow waves across each other: clouds in a stone; and grains, each its own.
  const cloudy = (u, v, kind) => Math.sin(u * 3.1 + v * 2.3 + kind * 1.9) * 0.6 + Math.sin(u * 5.3 - v * 4.1 + kind * 2.7) * 0.4;
  const fleck = (u, v, kind) => { const x = Math.floor(u * 11 + 20), y = Math.floor(v * 11 + 20), h = Math.sin(x * 127.1 + y * 311.7 + kind * 74.7) * 43758.5453; return h - Math.floor(h) - 0.5; };
  const stone = (white, kind) => sprite(size, (data) => {
    const turn = kind * 0.77 + 0.3, cos = Math.cos(turn), sin = Math.sin(turn), bend = (kind % 3 - 1) * 0.35, shift = (kind * 0.37) % 1;
    for (let y = 0, to = 0; y < size; y++) for (let x = 0; x < size; x++, to += 4) {
      const u = (x + 0.5 - middle) / radius, v = (y + 0.5 - middle) / radius, far = Math.hypot(u, v);
      const cover = clamp((1 - far) * radius + 0.5);
      if (cover === 0) continue;
      // A lens: flatter on top than a ball, and rounding off quickly at its edge.
      const r = Math.min(far, 0.999), slope = r * 0.17 + 1.12 * r ** 8;
      const nx = far ? u / far * slope : 0, ny = far ? v / far * slope : 0, long = Math.hypot(nx, ny, 1);
      const n = [nx / long, ny / long, 1 / long];
      const lit = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
      const half = [light[0], light[1], light[2] + 1], halfLong = Math.hypot(...half);
      const shine = Math.max(0, (n[0] * half[0] + n[1] * half[1] + n[2] * half[2]) / halfLong);
      let color;
      if (white) {
        // The rings of the shell, close together and a little bent.
        const a = u * cos + v * sin, b = -u * sin + v * cos, ring = (a + bend * b * b) * 9 + shift;
        const line = Math.abs(ring - Math.round(ring)), grain = (1 - smooth(0.04, 0.26, line)) * smooth(1, 0.55, far) * 0.05;
        const { base: own, rings = 1, cloud = 0, flecks = 0, shine: glossy = 1, through = 0 } = stuff.white, mixed = cloud * cloudy(u, v, kind) + flecks * fleck(u, v, kind);
        const base = [own[0] - grain * rings + mixed, own[1] - grain * 1.25 * rings + mixed, own[2] - grain * 1.7 * rings + mixed];
        const bright = 0.72 * lit + 0.2, warm = smooth(0.45, 1, far) * Math.max(0, n[0] * 0.6 + n[1] * 0.6) * 0.24;
        color = base.map((c, i) => c * (bright * (night ? [1.08, 0.99, 0.83][i] : sun[i]) + fill[i] * (night ? 0.5 : 0.6)) + warm * [0.9, 0.55, 0.25][i]);
        const gloss = shine ** 60 * 0.3 + shine ** 12 * 0.06;
        const clear = through * smooth(-0.1, 0.85, u * 0.55 + v * 0.7) * smooth(1, 0.72, far); // light gathers on the side away from it
        color = color.map((c, i) => c * (1 - through * 0.55 * smooth(0.3, -0.6, u * 0.55 + v * 0.7)) + (gloss * glossy + clear) * sun[i]);
      } else {
        const speck = (Math.sin(x * 12.9898 + y * 78.233 + kind) * 43758.5453) % 1 * 0.006;
        const { base: own, rings = 0, cloud = 0, flecks = 0, shine: glossy = 1, through = 0, tint = [0.3, 0.3, 0.3] } = stuff.black;
        const a = u * cos + v * sin, b = -u * sin + v * cos, ring = (a + bend * b * b) * 9 + shift, grain = rings ? (1 - smooth(0.04, 0.3, Math.abs(ring - Math.round(ring)))) * smooth(1, 0.55, far) * 0.07 * rings : 0;
        const mixed = cloud * cloudy(u, v, kind) + flecks * fleck(u, v, kind) - grain;
        color = own.map((c) => Math.max(0.02, c + mixed)).map((c, i) => (c * (night ? 0.72 : 1) + speck) * (0.55 + lit * 0.9 * sun[i]));
        // The window (or the lamp) in it: a soft pane, with the bar across it by day.
        const px = u + 0.33 + (kind % 3 - 1) * 0.035, py = v + 0.38 + (kind % 4 - 1.5) * 0.03, along = px * 0.8 - py * 0.6, across = px * 0.6 + py * 0.8;
        let pane = smooth(0.5, 0.06, Math.abs(along)) * smooth(0.36, 0.03, Math.abs(across));
        if (night) pane = Math.exp(-(px * px + py * py) * 26) * 1.15; else pane *= 1 - 0.3 * smooth(0.07, 0.01, Math.abs(along));
        const gloss = shine ** (night ? 9 : 5) * (night ? 0.17 : 0.13) + pane * (night ? 0.52 : 0.36);
        const rim = smooth(0.7, 0.97, far) * Math.max(0, n[0] * 0.7 + n[1] * 0.7) * 0.34;
        const clear = through * (smooth(-0.1, 0.85, u * 0.55 + v * 0.7) * smooth(0.98, 0.72, far) + 1.5 * smooth(0.55, 0.95, u * 0.62 + v * 0.78) * smooth(0.95, 0.88, far) * smooth(0.66, 0.8, far)), edge = through ? 1 - 0.75 * smooth(0.86, 0.96, far) : 1; // a bright sickle within a dark outline
        color = color.map((c, i) => c * edge + gloss * glossy * sun[i] + clear * tint[i] + (through ? 0.15 : 1) * rim * (night ? 1.7 : 1) * [0.62, 0.4, 0.22][i]);
      }
      for (let i = 0; i < 3; i++) data[to + i] = 255 * clamp(color[i]);
      data[to + 3] = 255 * cover;
    }
  });

  // The shadow a stone throws, softer the farther it falls: drawn moved down and right.
  const wide = size * 2;
  const shade = [0.1, 0.3, 0.62].map((soft) => sprite(wide, (data) => {
    for (let y = 0, to = 0; y < wide; y++) for (let x = 0; x < wide; x++, to += 4) {
      const far = Math.hypot(x + 0.5 - wide / 2, y + 0.5 - wide / 2) / radius;
      data[to] = 38; data[to + 1] = 18; data[to + 2] = 6;
      data[to + 3] = 255 * smooth(1 + soft, 1 - soft, far);
    }
  }));
  return { size, black: Array.from({ length: kinds }, (_, k) => stone(false, k)), white: Array.from({ length: kinds }, (_, k) => stone(true, k)), shade };
}
export const kindOf = (point) => (point * 7 + (point >> 3)) % KINDS;
