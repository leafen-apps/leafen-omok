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

/** Bakes every stone `across` device pixels wide: { black[], white[], shade, size }. */
export function bakeStones(across, night) {
  const size = Math.ceil(across) + 4, middle = size / 2, radius = across / 2;
  const light = [-0.46, -0.58, 0.67], sun = night ? [1, 0.83, 0.6] : [1, 0.97, 0.91];
  const fill = night ? [0.2, 0.2, 0.3] : [0.42, 0.44, 0.48];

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
        const line = Math.abs(ring - Math.round(ring)), grain = (1 - smooth(0.04, 0.26, line)) * smooth(1, 0.55, far) * 0.085;
        const base = [0.985 - grain, 0.955 - grain * 1.25, 0.895 - grain * 1.7];
        const bright = 0.72 * lit + 0.2, warm = smooth(0.45, 1, far) * Math.max(0, n[0] * 0.6 + n[1] * 0.6) * 0.24;
        color = base.map((c, i) => c * (bright * (night ? [1.08, 0.99, 0.83][i] : sun[i]) + fill[i] * (night ? 0.5 : 0.6)) + warm * [0.9, 0.55, 0.25][i]);
        const gloss = shine ** 60 * 0.3 + shine ** 12 * 0.06;
        color = color.map((c, i) => c + gloss * sun[i]);
      } else {
        const speck = (Math.sin(x * 12.9898 + y * 78.233 + kind) * 43758.5453) % 1 * 0.006;
        color = [0.07, 0.068, 0.076].map((c, i) => (c * (night ? 0.72 : 1) + speck) * (0.55 + lit * 0.9 * sun[i]));
        // The window (or the lamp) in it: a soft pane, with the bar across it by day.
        const px = u + 0.33 + (kind % 3 - 1) * 0.035, py = v + 0.38 + (kind % 4 - 1.5) * 0.03, along = px * 0.8 - py * 0.6, across = px * 0.6 + py * 0.8;
        let pane = smooth(0.36, 0.12, Math.abs(along)) * smooth(0.25, 0.06, Math.abs(across));
        if (night) pane = Math.exp(-(px * px + py * py) * 26) * 1.15; else pane *= 1 - 0.55 * smooth(0.045, 0.015, Math.abs(along));
        const gloss = shine ** (night ? 9 : 5) * (night ? 0.17 : 0.24) + pane * (night ? 0.52 : 0.4);
        const rim = smooth(0.7, 0.97, far) * Math.max(0, n[0] * 0.7 + n[1] * 0.7) * 0.34;
        color = color.map((c, i) => c + gloss * sun[i] + rim * (night ? 1.7 : 1) * [0.62, 0.4, 0.22][i]);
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
  return { size, black: Array.from({ length: KINDS }, (_, k) => stone(false, k)), white: Array.from({ length: KINDS }, (_, k) => stone(true, k)), shade };
}
export const kindOf = (point) => (point * 7 + (point >> 3)) % KINDS;
