// What moves in the room by itself: the shadow of leaves by day, dust in the light.
import { BOARDS } from "./looks.js";
import { bakeStones } from "./stones.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Bakes the shadow the leaves outside throw; the page only moves it. */
export function bakeLeaves(canvas) {
  const wide = 360, high = 360, b = canvas.getContext("2d");
  canvas.width = wide; canvas.height = high;
  let seed = 11;
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  b.filter = "blur(2.2px)"; b.fillStyle = "rgba(104,46,26,.34)"; b.strokeStyle = "rgba(104,46,26,.24)";
  for (let branch = 0; branch < 5; branch++) {
    let x = wide * (0.05 + branch * 0.2 + chance() * 0.1), y = -10, way = 0.9 + chance() * 0.7;
    b.lineWidth = 2.4; b.beginPath(); b.moveTo(x, y);
    const twigs = [];
    for (let i = 0; i < 9 - branch * 0.7; i++) { x += Math.cos(way) * 25; y += Math.sin(way) * 25; way += (chance() - 0.5) * 0.5; b.lineTo(x, y); twigs.push([x, y, way]); }
    b.stroke();
    for (const [tx, ty, tw] of twigs) for (const side of [-1, 1]) {
      const long = 15 + chance() * 13, turn = tw + side * (0.65 + chance() * 0.5);
      b.save(); b.translate(tx, ty); b.rotate(turn); b.beginPath(); b.moveTo(0, 0); b.quadraticCurveTo(long * 0.5, -long * 0.3, long, 0); b.quadraticCurveTo(long * 0.5, long * 0.3, 0, 0); b.fill(); b.restore();
    }
  }
}
/** And the light that comes between them: slanting rows of bright patches, as it lies on the painted table. */
const sun = (() => {
  let baked = null;
  return () => {
    if (baked) return baked;
    const sharp = new OffscreenCanvas(480, 480), b = sharp.getContext("2d");
    let seed = 5;
    const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    b.scale(2 / 3, 2 / 3); b.translate(360, 360); b.rotate(0.55); b.fillStyle = "#ffdcae";
    for (const [y, tall, a] of [[-400, 60, 0.7], [-262, 84, 0.95], [-96, 66, 1], [58, 92, 0.9], [224, 62, 0.8], [368, 80, 0.7]]) for (let x = -560; x < 560; x += 34 + chance() * 40) for (let i = 0; i < 2; i++) {
      const long = 26 + chance() * 46, thin = 8 + chance() * 13; b.globalAlpha = a * (0.55 + chance() * 0.45);
      b.beginPath(); b.ellipse(x + (chance() - 0.5) * 30, y + (chance() - 0.5) * tall, long, thin, (chance() - 0.5) * 0.5, 0, 7); b.fill();
    }
    baked = new OffscreenCanvas(480, 480); const soft = baked.getContext("2d"); soft.filter = "blur(2.6px)"; soft.drawImage(sharp, 0, 0); // softened once, all together
    return baked;
  };
})();
export function bakeSun(canvas) { canvas.width = canvas.height = 480; canvas.getContext("2d").drawImage(sun(), 0, 0); return canvas; }
/** Dust that drifts through the window's light on the first screen. */
export function drift(canvas) {
  const grains = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.5, vx: 0.004 + Math.random() * 0.008, vy: (Math.random() - 0.4) * 0.006, at: Math.random() * 7 }));
  let on = false, was = 0;
  const frame = (now) => {
    if (!on) return;
    requestAnimationFrame(frame);
    if (now - was < 32) return;
    const passed = Math.min(0.1, (now - was) / 1000), dpr = Math.min(2, devicePixelRatio || 1), wide = canvas.clientWidth, high = canvas.clientHeight;
    was = now;
    if (canvas.width !== Math.round(wide * dpr) || canvas.height !== Math.round(high * dpr)) { canvas.width = wide * dpr; canvas.height = high * dpr; }
    const b = canvas.getContext("2d");
    b.setTransform(dpr, 0, 0, dpr, 0, 0); b.clearRect(0, 0, wide, high); b.fillStyle = "#fff3cf";
    for (const each of grains) {
      each.x = (each.x + each.vx * passed + 1) % 1; each.y = (each.y + each.vy * passed + 1) % 1; each.at += passed;
      b.globalAlpha = (0.32 + 0.32 * Math.sin(each.at)) * Math.max(0, 1 - each.y * 1.1);
      b.beginPath(); b.arc(each.x * wide, each.y * high, each.r, 0, 7); b.fill();
    }
  };
  return (go) => { if (go === on || calm.matches) return; on = go; if (on) requestAnimationFrame(frame); };
}

// ————— Leaves and gold for who wins
const LEAF = (() => { // a maple's leaf, one unit from its heart to its tip
  const path = new Path2D(), tips = [[-90, 1], [-38, 0.86], [-142, 0.86], [12, 0.6], [168, 0.6]].sort(([a], [b]) => a - b);
  path.moveTo(0, 0.5);
  tips.forEach(([way, long], i) => {
    const at = (turn, far) => [Math.cos((way + turn) * Math.PI / 180) * far, Math.sin((way + turn) * Math.PI / 180) * far];
    path.lineTo(...at(-24, 0.36)); path.lineTo(...at(-13, long * 0.62)); path.lineTo(...at(-7, long * 0.6)); path.lineTo(...at(0, long)); path.lineTo(...at(7, long * 0.6)); path.lineTo(...at(13, long * 0.62)); path.lineTo(...at(24, 0.36));
  });
  path.closePath();
  return path;
})();
const PAINTED = [1, 2, 3, 4].map((n) => { const image = new Image(); image.src = new URL(`./art/leaf-${n}.webp`, import.meta.url); return image; });
const HUES = [["#ffc94a", "#b9760f"], ["#fff3d6", "#d9bd8a"], ["#d9502b", "#8f2c14"], ["#e98a2b", "#9f5212"], ["#7e9b3a", "#4f6620"]];
/** A leaf close to the eye: painted once, out of focus. */
const blurred = new Map();
function near(image) {
  if (!blurred.has(image)) { const canvas = new OffscreenCanvas(150, 150), b = canvas.getContext("2d"); b.filter = "blur(4px)"; b.drawImage(image, 18, 18, 114, 114); blurred.set(image, canvas); }
  return blurred.get(image);
}
/** What flies over the whole screen: burst(points, night) bursts from a row; after it a leaf now and then, till stop(). */
export function party(canvas) {
  let behind = null, all = [], on = false, last = 0, next = Infinity, ground = null;
  const some = (from, to) => from + Math.random() * (to - from), b = canvas.getContext("2d");
  const add = (much) => all.push({ turn: some(0, 7), spin: some(-3, 3), flip: some(0, 7), flips: some(3, 8), age: 0, hue: HUES[Math.random() < 0.55 ? (Math.random() < 0.62 ? 0 : 1) : 2 + Math.floor(Math.random() * 3)], leaf: Math.random() < 0.55, art: PAINTED[Math.floor(Math.random() * 4)], ...much });
  const paint = (each) => {
    const turned = Math.cos(each.flip), { x, y, size } = each;
    b.save(); b.translate(x, y); b.rotate(each.turn);
    b.globalAlpha = each.alpha;
    if (each.rest && !each.leaf) { b.save(); b.translate(size * 0.18, size * 0.24); b.scale(size, size * 0.72); b.fillStyle = "rgba(50,22,4,.3)"; b.fill(LEAF); b.restore(); }
    if (each.rest) { b.shadowColor = "rgba(50,22,4,.45)"; b.shadowBlur = 5; b.shadowOffsetX = 2.5; b.shadowOffsetY = 4; }
    b.scale(1, (0.14 + 0.86 * Math.abs(turned)));
    b.fillStyle = each.hue[turned > 0 ? 0 : 1];
    if (each.front && each.art.naturalWidth) b.drawImage(near(each.art), -size * 1.6, -size * 1.6, size * 3.2, size * 3.2);
    else if (each.leaf && each.art.naturalWidth) { b.drawImage(each.art, -size * 1.25, -size * 1.25, size * 2.5, size * 2.5); if (turned < 0) { b.globalAlpha *= 0.2; b.fillStyle = "#4a1c06"; b.scale(size, size); b.fill(LEAF); } }
    else if (each.leaf) { b.scale(size, size); b.fill(LEAF); if (size > 5) { b.strokeStyle = each.hue[turned > 0 ? 1 : 0]; b.globalAlpha *= 0.55; b.lineWidth = 0.05; b.beginPath(); b.moveTo(0, 0.7); b.lineTo(0, -0.8); b.moveTo(0, 0.1); b.lineTo(0.5, -0.4); b.moveTo(0, 0.1); b.lineTo(-0.5, -0.4); b.stroke(); } }
    else { b.beginPath(); b.moveTo(0, -size); b.lineTo(size * 0.7, 0); b.lineTo(0, size); b.lineTo(-size * 0.7, 0); b.fill(); }
    b.restore();
  };
  const frame = (now) => {
    if (!on) return;
    const passed = Math.min(0.05, (now - last) / 1000 || 0.016), wide = innerWidth, high = innerHeight;
    last = now;
    if (now > next) { next = now + some(3000, 5000); add({ x: some(0, wide), y: -20, vx: some(-14, 14), vy: some(34, 52), pull: 0, drag: 0, sway: some(18, 30), size: some(8, 12), life: 14, leaf: true, slow: true, lands: Math.random() < 0.6 && ground ? ground.bottom - some(2, 12) : undefined }); if (all.filter((each) => each.rest).length > 14) all.splice(all.findIndex((each) => each.rest), 1); }
    b.clearRect(0, 0, wide, high);
    for (const each of all) {
      each.age += passed; if (each.age < 0) continue;
      if (!each.rest) {
        each.vy += each.pull * passed; const slow = Math.exp(-each.drag * passed); each.vx *= slow; if (each.vy < 0 || each.vy > each.most) each.vy *= slow;
        each.x += (each.vx + Math.sin(each.age * 1.7 + each.flips) * (each.sway ?? 30)) * passed; each.y += each.vy * passed;
        each.turn += each.spin * passed * (each.slow ? 0.35 : 1); each.flip += each.flips * passed * (each.slow ? 0.3 : 1);
        if (each.lands !== undefined && each.y > each.lands && each.vy > 0) { each.rest = true; each.flip = Math.cos(each.flip) > 0 ? 0.35 : 2.8; }
      }
      const left = each.life - each.age;
      each.alpha = each.rest ? 0.95 : Math.min(1, left / 0.6) * (each.front ? 0.8 : each.back ? 0.65 : 1);
      if (each.alpha > 0) paint(each);
    }
    for (const plate of behind?.() ?? []) b.clearRect(plate.left, plate.top, plate.width, plate.height); // they fly behind what is to be read
    all = all.filter((each) => each.rest || (each.age < each.life && each.y < high + 60));
    if (all.some((each) => !each.rest) || next < Infinity) requestAnimationFrame(frame); else on = false;
  };
  return {
    /** much: 1 as ever, less for a small thing, more for a game that was long or hard. */
    burst(points, box, plate, much = 1) {
      behind = plate;
      if (calm.matches) return;
      const dpr = Math.min(2, devicePixelRatio || 1), wide = innerWidth, high = innerHeight, few = wide < 760, unit = few ? 1 : 1.35;
      canvas.width = wide * dpr; canvas.height = high * dpr; canvas.style.width = `${wide}px`; canvas.style.height = `${high}px`; canvas.hidden = false; b.setTransform(dpr, 0, 0, dpr, 0, 0);
      all = []; ground = box;
      const lean = matchMedia("(prefers-reduced-data: reduce)").matches || (navigator.hardwareConcurrency ?? 8) < 4;
      const from = () => points[Math.floor(Math.random() * points.length)], many = (few ? 1 : 1.7) * (lean ? 0.45 : 1) * much;
      const along = Math.atan2(points.at(-1)[1] - points[0][1], points.at(-1)[0] - points[0][0]);
      const low = points.reduce((sum, [, y]) => sum + y, 0) / points.length > high * 0.5; // the great leaves cross where the five are not
      const throwOne = (much, fast) => { const [x, y] = from(), way = along + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2 + some(-0.75, 0.75), v = some(0.35, 1) * fast * unit; add({ age: -Math.random() * 0.16, x, y, vx: Math.cos(way) * v, vy: Math.sin(way) * v, pull: 620, drag: 2.7, most: some(60, 90), life: some(1.9, 2.7), ...much }); };
      for (let i = 0; i < 26 * many; i++) throwOne({ size: some(1.6, 3) * unit, leaf: false, hue: HUES[0], life: some(1, 1.8), most: 60 }, 900); // gold dust
      for (let i = 0; i < 13 * many; i++) throwOne({ size: some(4.5, 6) * unit, leaf: true, back: true, most: some(45, 65) }, 760);
      for (let i = 0; i < 19 * many; i++) throwOne({ size: some(9, 15) * unit, leaf: true, most: some(65, 95) }, 1000);
      for (let i = 0; i < 4; i++) { const left = Math.random() < 0.5; all.push({ ...all.at(-1), front: true, leaf: true, rest: false, lands: undefined, size: some(26, 40) * unit, x: left ? -60 : wide + 60, y: low ? box.top + some(0.03, 0.16) * box.height : some(0.78, 0.96) * high, vx: (left ? 1 : -1) * some(0.55, 0.95) * wide, vy: low ? some(-10, 20) : some(-20, 60), pull: low ? 8 : 30, drag: 0.25, most: 400, age: -i * 0.13, life: 2.4, art: PAINTED[i % 4], turn: some(0, 7), spin: some(-2, 2), sway: 0 }); }
      // A few come to rest at the front of the board, and stay till the next game.
      for (let i = 0; i < 6; i++) throwOne({ size: some(7, 10) * unit, leaf: true, life: 9, lands: some(box.bottom - box.height * 0.03, box.bottom + 20), most: some(90, 130) }, 860);
      next = performance.now() + 3600;
      if (!on) { on = true; last = performance.now(); requestAnimationFrame(frame); }
    },
    /** Something heavy lands among them, and the near ones fly up and away from it. */
    parts(box) {
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      for (const each of all) {
        const dx = each.x - x, dy = each.y - y, far = Math.hypot(Math.max(0, Math.abs(dx) - box.width / 2), Math.max(0, Math.abs(dy) - box.height / 2));
        if (each.age < 0 || each.front || far > 120) continue;
        const way = Math.atan2(dy, dx), hard = 420 * (1 - far / 150); each.vx += Math.cos(way) * hard; each.vy += Math.sin(way) * hard - 90; each.spin *= 1.6;
      }
    },
    /** What came to rest goes along with the board. */
    shift(by) { all = all.filter((each) => !(each.rest || each.lands !== undefined) || (each.rest ? each.y : each.lands) + each.size * 1.4 < ground.bottom); for (const each of all) if (each.rest) each.y += by; else if (each.lands !== undefined) each.lands += by; },
    stop() { next = Infinity; all = []; on = false; canvas.hidden = true; void ground; },
  };
}

const QUADS = { // the corners of the painted board's lines, in each picture
  "home-tall-day": [887, 1774, [178, 536], [698, 536], [780, 892], [108, 892]], "home-tall-night": [887, 1774, [176, 490], [696, 490], [790, 841], [88, 841]],
  "home-day": [1254, 1254, [361, 502], [880, 502], [974, 851], [275, 851]], "home-night": [1254, 1254, [360, 511], [880, 511], [968, 851], [281, 851]],
  "home-wide-day": [1774, 887, [333.5, 366.4], [846.5, 366.4], [942, 672.8], [244.4, 672.8]], "home-wide-night": [1774, 887, [294.2, 364], [790.3, 364], [881.8, 690.8], [201.7, 690.8]],
};
/** The stones that lie on it, from the far ones to the near: across, down, and whether white. */
const LAID = [[6, 5, 1], [8, 5, 1], [5, 6, 1], [7, 6, 0], [5, 7, 0], [6, 7, 0], [7, 7, 1], [9, 7, 0], [5, 8, 0], [6, 8, 1], [7, 8, 1], [8, 8, 0], [4, 9, 0]];
const BARE = { // where the stones lie in each picture: the same wood without them is laid over it as they go
  "home-day": [0.36762, 0.46332, 0.23206, 0.11563], "home-night": [0.36842, 0.46970, 0.23046, 0.11404], "home-tall-day": [0.31905, 0.35006, 0.32244, 0.08286],
  "home-tall-night": [0.31003, 0.32131, 0.33033, 0.08230], "home-wide-day": [0.24295, 0.48816, 0.16291, 0.14994], "home-wide-night": [0.21702, 0.49154, 0.15953, 0.15558],
};
const FRONT = { "home-day": 58, "home-night": 56, "home-tall-day": 72, "home-tall-night": 62, "home-wide-day": 51, "home-wide-night": 61 };
/** The matrix that takes four points to four others, as CSS writes it. */
function matrix(from, to) {
  const rows = [];
  from.forEach(([x, y], i) => { const [u, v] = to[i]; rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let i = 0; i < 8; i++) {
    let best = i;
    for (let k = i + 1; k < 8; k++) if (Math.abs(rows[k][i]) > Math.abs(rows[best][i])) best = k;
    [rows[i], rows[best]] = [rows[best], rows[i]];
    for (let k = 0; k < 8; k++) if (k !== i) { const by = rows[k][i] / rows[i][i]; for (let c = i; c < 9; c++) rows[k][c] -= by * rows[i][c]; }
  }
  const [a, b, c, d, e, f, g, h] = rows.map((row, i) => row[8] / row[i]);
  return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].map((each) => each.toFixed(7)).join(",")})`;
}
const load = async (name) => { const image = new Image(); image.src = new URL(`./art/${name}.webp`, import.meta.url); await image.decode(); return image; };
const DRAWN = new Map(), LYING = new Map(), breath = () => new Promise((go) => { setTimeout(go); }); // so that a finger, and what moves, comes in between
/** The board in the wood that is played on, as it lies in the painting, sharp at `fine` times the painting's size, with nothing on it. */
function lying(name, look, fine) {
  const key = `${name} ${look} ${fine}`;
  if (LYING.size > 3 && !LYING.has(key)) LYING.delete(LYING.keys().next().value);
  if (!LYING.has(key)) LYING.set(key, (async () => {
    const own = BOARDS[look], night = /night/.test(name), wood = await load(own.art);
    const [w, h, ...corners] = QUADS[name], across = 15.3, map = new DOMMatrix(matrix([[0.65, 0.65], [14.65, 0.65], [14.65, 14.65], [0.65, 14.65]], corners)), front = FRONT[name];
    const onto = (x, y) => { const point = map.transformPoint(new DOMPoint(x, y)); return [point.x / point.w, point.y / point.w]; };
    const [a, z, c, d] = [[0, 0], [across, 0], [across, across], [0, across]].map(([x, y]) => onto(x, y)), left = Math.floor(Math.min(a[0], d[0])) - 2, top = Math.floor(a[1]) - 2, wide = Math.ceil(Math.max(z[0], c[0])) + 2 - left, high = Math.ceil(d[1] + front) + 2 - top;
    const empty = document.createElement("canvas"), b = empty.getContext("2d");
    empty.width = Math.round(wide * fine); empty.height = Math.round(high * fine);
    b.scale(fine, fine); b.translate(-left, -top); b.imageSmoothingQuality = "high";
    // The top, a line of it at a time: its far edge and its near one lie level, so each line of the screen is one of the wood.
    const back = map.inverse(), deep = (y) => { const point = back.transformPoint(new DOMPoint(a[0], y)); return point.y / point.w / across; }, step = 1 / fine;
    const deeper = `contrast(1.14) saturate(1.05)${own.lift ? ` brightness(${own.lift})` : ""}`;
    let since = performance.now();
    for (let y = a[1]; y < d[1]; y += step) {
      const from = Math.max(0, deep(y)) * wood.height, to = Math.min(1, deep(y + step)) * wood.height, part = (y - a[1]) / (d[1] - a[1]), x = a[0] + (d[0] - a[0]) * part, end = z[0] + (c[0] - z[0]) * part;
      if (to > from) b.drawImage(wood, 0, Math.min(from, wood.height - 1), wood.width, Math.max(1, to - from), x, y, end - x, step * 1.6);
      if (performance.now() - since > 8) { await breath(); since = performance.now(); }
    }
    // The front: the ends of the same grain, drawn out along it.
    b.save(); b.beginPath(); b.moveTo(...d); b.lineTo(...c); b.lineTo(c[0] - 1, c[1] + front - 3); b.quadraticCurveTo(c[0] - 1, c[1] + front, c[0] - 5, c[1] + front); b.lineTo(d[0] + 5, d[1] + front); b.quadraticCurveTo(d[0] + 1, d[1] + front, d[0] + 1, d[1] + front - 3); b.clip();
    b.translate(d[0], d[1] + front); b.rotate(-Math.PI / 2); b.drawImage(wood, wood.width * 0.3, 0, wood.width * 0.16, wood.height, 0, 0, front, c[0] - d[0]); b.restore();
    { const plain = twin(empty); b.save(); b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = "copy"; b.filter = deeper; b.drawImage(plain, 0, 0); b.restore(); } // once for all of it: a filter for each line takes seconds
    await breath();
    b.globalCompositeOperation = "source-atop";
    if (!night) { // the same slanting light that lies on the table, and the warm shade between
      b.save(); b.beginPath(); for (const point of [a, z, c, d]) b.lineTo(...point); b.clip();
      b.globalCompositeOperation = "multiply"; b.fillStyle = "rgba(214,146,84,.42)"; b.fillRect(left, top, wide, high);
      b.globalCompositeOperation = "screen"; b.globalAlpha = 0.34; b.drawImage(sun(), left - wide * 0.1, top - high * 0.25, wide * 1.2, high * 1.35); b.restore();
      b.globalCompositeOperation = "source-atop";
    }
    const lay = (color, ...box) => { b.fillStyle = color; b.fillRect(...box); }, fade = (line, stops) => { for (const [at, color] of stops) line.addColorStop(at, color); return line; };
    if (night) { b.globalCompositeOperation = "multiply"; b.fillStyle = own.dusk ?? "#cb9a62"; b.beginPath(); for (const point of [a, z, c, d]) b.lineTo(...point); b.fill(); b.fillStyle = "#9c6236"; b.beginPath(); for (const point of [d, c, [c[0], c[1] + front], [d[0], d[1] + front]]) b.lineTo(...point); b.fill(); b.globalCompositeOperation = "source-atop"; }
    const size = c[0] - d[0];
    lay(fade(b.createRadialGradient(a[0] + size * 0.1, a[1], size * 0.04, a[0] + size * 0.2, a[1] + high * 0.2, size * 1.05), night ? [[0, "rgba(255,200,108,.5)"], [0.4, "rgba(255,172,80,.16)"], [0.7, "rgba(30,12,16,.14)"], [1, "rgba(30,14,30,.5)"]] : [[0, "rgba(255,248,222,.42)"], [0.45, "rgba(255,240,205,.08)"], [1, "rgba(104,40,8,.26)"]]), left, top, wide, d[1] - top);
    lay(fade(b.createLinearGradient(0, d[1], 0, d[1] + front), [[0, "rgba(110,54,12,.3)"], [0.8, "rgba(84,38,8,.44)"], [1, "rgba(40,16,2,.66)"]]), left, d[1], wide, front + 2);
    lay(fade(b.createLinearGradient(d[0], 0, c[0], 0), [[0, "rgba(255,190,110,.12)"], [0.35, "rgba(60,20,4,0)"], [1, night ? "rgba(22,6,4,.5)" : "rgba(70,24,4,.26)"]]), left, d[1], wide, front + 2);
    // Its lines, as deep as they lie, and the light along its edges.
    b.globalCompositeOperation = "source-over"; b.fillStyle = night ? own.inkNight : own.ink;
    const quad = (x, y, x2, y2) => { b.beginPath(); for (const point of [[x, y], [x2, y], [x2, y2], [x, y2]]) b.lineTo(...onto(...point)); b.fill(); };
    for (let i = 0; i < 15; i++) { const at = i + 0.65, thin = i % 14 ? 0.022 : 0.036; quad(at - thin, 0.65, at + thin, 14.65); quad(0.65, at - thin * 1.25, 14.65, at + thin * 1.25); }
    for (const [x, y] of [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]) { b.beginPath(); for (let i = 0; i < 20; i++) b.lineTo(...onto(x + 0.65 + Math.cos(i / 10 * Math.PI) * 0.11, y + 0.65 + Math.sin(i / 10 * Math.PI) * 0.11)); b.fill(); }
    b.lineWidth = 1.2; b.strokeStyle = night ? "rgba(255,206,140,.4)" : "rgba(255,247,222,.8)";
    b.beginPath(); b.moveTo(...d); b.lineTo(...a); b.lineTo(...z); b.stroke(); b.beginPath(); b.moveTo(...d); b.lineTo(...c); b.stroke();
    return { empty, onto, left, top, wide, high };
  })().catch(() => { LYING.delete(key); return null; }));
  return LYING.get(key);
}
/** The same with its stones, and without. */
function drawn(name, look, made, fine, laid = LAID) {
  const key = `${name} ${look} ${made} ${fine} ${laid.join()}`;
  if (DRAWN.size > 6 && !DRAWN.has(key)) DRAWN.delete(DRAWN.keys().next().value);
  if (!DRAWN.has(key)) DRAWN.set(key, (async () => {
    const night = /night/.test(name), { empty, onto, left, top, wide, high } = await lying(name, look, fine);
    await breath();
    // The very stones that are played with, lying down with the board: each a lens a little higher than its shadow.
    const full = twin(empty), s = full.getContext("2d"), baked = shaped(night, made);
    await breath();
    s.scale(fine, fine); s.translate(-left, -top); s.imageSmoothingQuality = "high";
    const stones = laid.map(([x, y, white], i) => { const [cx, cy] = onto(x + 0.65, y + 0.65), wide = (onto(x + 1.12, y + 0.65)[0] - onto(x + 0.18, y + 0.65)[0]) / 2, deep = (onto(x + 0.65, y + 1.12)[1] - onto(x + 0.65, y + 0.18)[1]) / 2; return { cx, cy, wide, deep, art: baked[white ? "white" : "black"][i % 5], white }; });
    const oval = (x, y, rx, ry) => { s.beginPath(); s.ellipse(x, y, rx, ry, 0, 0, 7); };
    const soft = (x, y, rx, ry, dark, full) => { s.save(); s.translate(x, y); s.scale(rx, ry); const round = s.createRadialGradient(0, 0, 0, 0, 0, 1); round.addColorStop(0, `rgba(${dark})`); round.addColorStop(full, `rgba(${dark})`); round.addColorStop(1, `rgba(${dark.replace(/[\d.]+$/, "0")})`); s.fillStyle = round; s.beginPath(); s.arc(0, 0, 1, 0, 7); s.fill(); s.restore(); };
    for (const { cx, cy, wide, deep } of stones) {
      soft(cx + wide * 0.34, cy + deep * 0.5, wide * 1.26, deep * 1.24, night ? "20,6,2,.62" : "74,34,8,.46", 0.52);
      soft(cx + wide * 0.06, cy + deep * 0.3, wide * 1.04, deep, night ? "14,4,2,.7" : "58,24,4,.55", 0.8);
    }
    for (const { cx, cy, wide, deep, art, white } of stones) {
      const tall = deep * 1.16, y = cy - deep * 0.12, pad = 1 + 4 / 128;
      s.drawImage(art, cx - wide * pad, y - tall * pad, wide * 2 * pad, tall * 2 * pad);
      s.save(); oval(cx, y, wide, tall); s.clip();
      const under = s.createLinearGradient(0, y, 0, y + tall); // it turns away towards the wood, and takes a little of its color
      under.addColorStop(0, "rgba(80,36,8,0)"); under.addColorStop(0.62, white ? "rgba(150,88,34,.16)" : "rgba(10,4,2,.2)"); under.addColorStop(1, white ? (night ? "rgba(92,44,14,.62)" : "rgba(150,88,36,.55)") : "rgba(120,62,22,.42)");
      s.fillStyle = under; s.fillRect(cx - wide, y - tall, wide * 2, tall * 2); s.restore();
    }
    return { full, empty, at: [left, top, wide, high] };
  })().catch(() => { DRAWN.delete(key); return null; }));
  return DRAWN.get(key);
}
const SHAPED = new Map(), shaped = (night, made) => { const key = `${night} ${made}`; if (!SHAPED.has(key)) { if (SHAPED.size > 2) SHAPED.clear(); SHAPED.set(key, bakeStones(128, night, made, 5)); } return SHAPED.get(key); };
const twin = (canvas) => { const other = document.createElement("canvas"); other.width = canvas.width; other.height = canvas.height; other.getContext("2d").drawImage(canvas, 0, 0); return other; };
/** Where a picture lies that covers a box. */
const lies = (scene, look, name) => { const [w, h] = QUADS[name], wide = scene.clientWidth, high = scene.clientHeight, scale = Math.max(wide / w, high / h), [ax, ay] = look.backgroundPosition.split(" ").map((each) => Number.parseFloat(each) / 100); return { scale, ox: (wide - w * scale) * ax, oy: (high - h * scale) * ay }; };
/** Lays the chosen wood over the painted board of the first screen. */
export async function dress(scene, look, stones, laid) {
  const of = scene.querySelector(document.documentElement.dataset.theme !== "dark" ? ".day" : ".night"), style = getComputedStyle(of), name = /art\/([\w-]+)\.webp/.exec(style.backgroundImage)?.[1];
  if (!QUADS[name] || !scene.clientWidth) return;
  const key = `${name} ${look} ${stones} ${scene.clientWidth} ${scene.clientHeight} ${laid?.join() ?? ""}`;
  if (scene.dataset.wood === key) return;
  scene.dataset.wood = key;
  // Until it is drawn anew, the one that is there goes where the picture went.
  const lay = (image, at) => { const { scale, ox, oy } = lies(scene, style, name), [x, y, w, h] = at; Object.assign(image.style, { left: `${ox + x * scale}px`, top: `${oy + y * scale}px`, width: `${w * scale}px`, height: `${h * scale}px` }); };
  for (const each of scene.querySelectorAll(".dyed")) if (scene.dyed?.name === name && each === scene.dyed.full) lay(each, scene.dyed.at); else each.remove();
  const made = await drawn(name, look, stones, Math.min(3, Math.max(1, Math.round(lies(scene, style, name).scale * (devicePixelRatio || 1) * 4) / 4)), laid);
  if (scene.dataset.wood !== key) return;
  scene.dyed = made && { ...made, name };
  for (const each of scene.querySelectorAll(".dyed")) each.remove();
  if (!made) return;
  const image = made.full;
  lay(image, made.at);
  image.className = "dyed";
  of.append(image);
}
/** The painted board lies down into the one that is played on: both go the same way, line on line, and change over halfway. */
/** What holds the first screen away while a game is on: kept here, as a browser may let go of an animation that has ended and still shows. */
const held = new Set();
export function unhold() { for (const each of held) each.cancel(); held.clear(); }
export function unfold(scene, stage, cell, edge = 0.65, from = 0, folds = false) {
  const of = scene.querySelector(document.documentElement.dataset.theme !== "dark" ? ".day" : ".night"), look = getComputedStyle(of), name = /art\/([\w-]+)\.webp/.exec(look.backgroundImage)?.[1], quad = QUADS[name];
  if (!quad || !scene.clientWidth) return null;
  const [w, h, ...corners] = quad, wide = scene.clientWidth, high = scene.clientHeight, scale = Math.max(wide / w, high / h), [ax, ay] = look.backgroundPosition.split(" ").map((each) => Number.parseFloat(each) / 100);
  const ox = (wide - w * scale) * ax, oy = (high - h * scale) * ay, first = corners.map(([x, y]) => [ox + x * scale, oy + y * scale]);
  const seen = scene.getBoundingClientRect(), ground = stage.offsetParent.getBoundingClientRect(), left = ground.left + stage.offsetLeft - seen.left, top = ground.top + stage.offsetTop - seen.top, // all from the painting's corner, however far the page is scrolled
    a = cell * edge, z = cell * (14 + edge), flat = [[a, a], [z, a], [z, z], [a, z]], last = flat.map(([x, y]) => [left + x, top + y]);
  const [bx, by, bw, bh] = BARE[name], bare = document.createElement("img");
  bare.className = "bare"; bare.alt = ""; bare.src = new URL(`./art/${name.replace("home", "bare")}.webp`, import.meta.url);
  Object.assign(bare.style, { left: `${ox + bx * w * scale}px`, top: `${oy + by * h * scale}px`, width: `${bw * w * scale}px`, height: `${bh * h * scale}px` });
  scene.querySelector(".bare")?.remove(); of.after(bare);
  bare.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, fill: "forwards" });
  // Only the board rises: cut out of the painting, over a room that steps back.
  const own = scene.dyed?.name === name ? scene.dyed : null, over = own && own.at.map((each, i) => each * scale + (i === 0 ? ox : i === 1 ? oy : 0));
  const riser = document.createElement("i"), across = cell * (14 + 2 * edge), map = new DOMMatrix(matrix(flat, first)), onto = ([x, y]) => { const point = map.transformPoint(new DOMPoint(x, y)); return [point.x / point.w, point.y / point.w]; };
  const outer = [[0, 0], [across, 0], [across, across], [0, across]].map(onto), front = FRONT[name] * scale, cut = (high) => `polygon(${[outer[0], outer[1], outer[2], [outer[2][0], outer[2][1] + high], [outer[3][0], outer[3][1] + high], outer[3]].map(([x, y]) => `${x}px ${y}px`).join(",")})`;
  riser.className = "riser"; Object.assign(riser.style, { translate: `${seen.left}px ${seen.top}px`, backgroundImage: `url("${bare.src}"), ${look.backgroundImage}`, backgroundRepeat: "no-repeat", backgroundSize: `${bw * w * scale}px ${bh * h * scale}px, ${w * scale}px ${h * scale}px`, backgroundPosition: `${ox + bx * w * scale}px ${oy + by * h * scale}px, ${ox}px ${oy}px` });
  const lay = (into, className) => { if (!own) return into; const canvas = twin(folds ? own.full : own.empty); canvas.className = className; Object.assign(canvas.style, { left: `${over[0]}px`, top: `${over[1]}px`, width: `${over[2]}px`, height: `${over[3]}px` }); into.append(canvas); return canvas; };
  if (own) { riser.style.backgroundImage = "none"; bare.remove(); if (!folds) lay(of, "dyed bare").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, fill: "forwards" }); lay(riser, "dyed"); } // in the wood that was chosen
  else if (folds) { bare.remove(); riser.style.backgroundImage = look.backgroundImage; riser.style.backgroundSize = `${w * scale}px ${h * scale}px`; riser.style.backgroundPosition = `${ox}px ${oy}px`; } // never a patch of other wood on it
  for (const each of document.querySelectorAll(".riser")) each.remove(); document.body.append(riser);
  const fill = folds ? "both" : "forwards"; // what has lain down lies there till the painting has taken its place, however busy the device is
  const steps = 30, painting = [], front_ = [], board = [], rim = (high) => `polygon(${[outer[3], outer[2], [outer[2][0], outer[2][1] + high], [outer[3][0], outer[3][1] + high]].map(([x, y]) => `${x}px ${y}px`).join(",")})`, flatFront = 18 * (first[3][1] - first[0][1]) / (last[3][1] - last[0][1]);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, part = t < 0.2 ? 0 : ((u) => { const e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; return e + 0.012 * Math.sin(Math.min(1, Math.max(0, (u - 0.7) / 0.3)) * Math.PI); })((t - 0.2) / 0.8), now = first.map(([x, y], k) => [x + (last[k][0] - x) * part, y + (last[k][1] - y) * part]);
    painting.push({ transform: matrix(first, now), clipPath: cut(front + (flatFront - front) * Math.min(1, part * 1.15)), opacity: t < 0.17 && !folds ? 0 : 1 - Math.min(1, Math.max(0, (t - 0.5) / 0.16)) }); // the painted lines give way to the drawn ones while it still lies there
    front_.push({ transform: painting.at(-1).transform, clipPath: rim(front + (flatFront - front) * Math.min(1, part * 1.15)), opacity: t < 0.17 && !folds ? 0 : 1 - Math.min(1, Math.max(0, (t - 0.5) / 0.38)) }); // its front stays till it is seen from above
    const under = 18 * (1 - Math.min(1, Math.max(0, (t - 0.46) / 0.12))); // its own edge comes as the painted front goes
    board.push({ transform: matrix(flat, now.map(([x, y]) => [x - left, y - top])), clipPath: `inset(-40px -40px ${t > 0.9 ? -40 : under}px -40px)`, opacity: t < 0.17 ? 0 : 1 });
  }
  // The painted board leaves the painting as the one that rises covers it: there is only ever one.
  const gone = document.createElement("canvas"), g = gone.getContext("2d"), part = 0.5;
  gone.width = Math.ceil(wide * part); gone.height = Math.ceil(high * part); g.fillRect(0, 0, gone.width, gone.height);
  g.globalCompositeOperation = "destination-out"; g.filter = "blur(9px)"; g.scale(part, part); g.lineJoin = "round"; g.lineWidth = 26; g.beginPath();
  { const [one, two, three, four] = outer, long = (three[0] - four[0]) * 0.17; for (const [x, y] of [one, two, [three[0] + long, three[1] + front * 1.25], [four[0], four[1] + front * 1.35]]) g.lineTo(x, y); g.closePath(); g.fill(); g.stroke(); }
  if (!document.body.classList.contains("wide")) { g.setTransform(1, 0, 0, 1, 0, 0); g.filter = "none"; const foot = g.createLinearGradient(0, gone.height * 0.6, 0, gone.height); foot.addColorStop(0, "transparent"); foot.addColorStop(1, "#000"); g.fillStyle = foot; g.fillRect(0, 0, gone.width, gone.height); }
  const hole = `url("${gone.toDataURL("image/png")}") 0 0 / 100% 100%`;
  const under = document.createElement("i"); under.className = "fallen"; Object.assign(under.style, { width: `${across}px`, height: `${across + 18}px` }); document.querySelector("#room").append(under);
  under.animate(board.map(({ transform }, i) => { const t = i / steps, off = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.2) / 0.8))); return { transform: `translate(${seen.left + left + 16 + 34 * off}px, ${seen.top + top + 20 + 46 * off}px) ${transform}`, opacity: t < 0.17 ? 0 : 0.42 - 0.16 * off }; }), { duration: 900, fill: "forwards" }).finished.then(() => under.remove(), () => under.remove());
  riser.style.transformOrigin = stage.style.transformOrigin = "0 0";
  const lip = riser.cloneNode(); lay(lip, "dyed"); document.body.append(lip); lip.style.transformOrigin = "0 0"; lip.animate(front_, { duration: 900, fill }).finished.then(() => folds || lip.remove(), () => lip.remove());
  riser.animate(painting, { duration: 900, fill }).finished.then(() => folds || riser.remove(), () => riser.remove());
  unhold();
  const away = [scene.animate([{ transform: "none" }, { transform: "none", offset: 0.15 }, { transform: "scale(1.09)" }], { duration: 900, fill: "forwards", easing: "ease-in" }),
    scene.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0, offset: 0.44 }, { opacity: 0 }], { duration: 900, fill: "forwards" }), // one room goes before the other comes: never two windows
    scene.closest("#home").animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0, offset: 0.48 }, { opacity: 0 }], { duration: 900, fill: "forwards" })];
  for (const each of away) held.add(each);
  const rises = stage.animate(board, { duration: 900, fill: folds ? "both" : "none" });
  if (folds) return fold();
  const cover = () => { if (!scene.closest("#home").classList.contains("leaving")) return; if (rises.playState === "running" && rises.currentTime < 175) requestAnimationFrame(cover); else of.style.setProperty("mask", hole, "important"); };
  requestAnimationFrame(cover); // not before the one that rises is really there
  void rises.finished.then(() => stage.animate([{ translate: "0 0" }, { translate: "0 3px", offset: 0.35 }, { translate: "0 0" }], { duration: 170, easing: "ease-out" }), () => {}); // its weight as it comes down
  /** The same way back: the board that was played on lies down into the painting. */
  function fold() {
    const all = [rises, ...[under, riser, lip, scene, scene.closest("#home")].flatMap((one) => one.getAnimations())].filter((each) => each.effect.getTiming().duration === 900);
    of.style.setProperty("mask", hole, "important");
    for (const each of all) { const frames = each.effect.getKeyframes(); if (frames.length === 4 && frames[3].opacity === "0" && !frames[0].transform) each.effect.setKeyframes([{ opacity: 1 }, { opacity: 1, offset: 0.44 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }]); } // the room is there before the board lies down in it
    for (const each of all) { each.currentTime = 820; each.playbackRate = -1.45; }
    const lies = [...scene.querySelectorAll(".bare")];
    for (const each of lies) for (const one of each.getAnimations()) one.finish();
    const done = () => {
      of.style.removeProperty("mask");
      for (const each of [under, riser, lip]) each.remove();
      for (const each of lies) each.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards", easing: "ease-in" }).finished.then(() => each.remove(), () => each.remove()); // the stones of the painting come back on it
    };
    let over = false;
    const end = () => { if (over) return; over = true; for (const each of all) each.cancel(); done(); };
    const finished = new Promise((told) => { const look = () => { if (over || rises.playState !== "running" || rises.currentTime < 165) { end(); told(); } else requestAnimationFrame(look); }; requestAnimationFrame(look); }); // before the one that lies down is gone, the painted one is there
    return { finished, end };
  }
  if (from) for (const each of [rises, under, riser, lip, scene, scene.closest("#home")].flatMap((one) => one.getAnimations?.() ?? [one])) if (each.effect.getTiming().duration === 900) each.currentTime = from; // someone who chose from a sheet has seen the room
  return rises;
}

/** What lives in the first screen's painting: the leaves behind the panes sway, the lamp's flame flickers. */
export function enliven(scene) {
  const PARTS = { // where in each picture, in parts of it
    "home-tall-day": [[[0.695, 0], [0.888, 0], [0.888, 0.04], [0.695, 0.049]], [[0.695, 0.057], [0.888, 0.046], [0.888, 0.211], [0.695, 0.204]]],
    "home-day": [[[0.683, 0], [0.838, 0], [0.838, 0.058], [0.683, 0.071]], [[0.683, 0.088], [0.838, 0.074], [0.838, 0.312], [0.683, 0.299]]],
    "home-wide-day": [[[0.4645, 0], [0.5985, 0], [0.5985, 0.062], [0.4645, 0.08]], [[0.4645, 0.1], [0.5985, 0.084], [0.5985, 0.335], [0.4645, 0.318]]],
  };
  const holder = scene.querySelector(".alive");
  return () => {
    const day = document.documentElement.dataset.theme !== "dark", of = scene.querySelector(day ? ".day" : ".night"), look = getComputedStyle(of), name = /art\/([\w-]+)\.webp/.exec(look.backgroundImage)?.[1];
    const wide = scene.clientWidth, high = scene.clientHeight, key = `${name} ${wide} ${high}`;
    if (!wide || holder.dataset.key === key) return;
    holder.dataset.key = key; holder.replaceChildren();
    if (!name || calm.matches) return;
    const [w, h] = name.includes("tall") ? [887, 1774] : name.includes("wide") ? [1774, 887] : [1254, 1254], scale = Math.max(wide / w, high / h), pw = w * scale, ph = h * scale;
    const [ax, ay] = look.backgroundPosition.split(" ").map((each) => parseFloat(each) / 100), ox = (wide - pw) * ax, oy = (high - ph) * ay;
    const make = (className, css) => { const box = document.createElement("span"); box.className = className; Object.assign(box.style, css); holder.append(box); return box; };
    for (const pane of PARTS[name] ?? []) {
      const box = make("pane", { clipPath: `polygon(${pane.map(([x, y]) => `${ox + x * pw}px ${oy + y * ph}px`).join(",")})` }), leaves = document.createElement("i");
      Object.assign(leaves.style, { left: `${ox}px`, top: `${oy}px`, width: `${pw}px`, height: `${ph}px`, backgroundImage: look.backgroundImage, transformOrigin: `${pane[1][0] * 100}% 0` });
      box.append(leaves);
    }
    if (name === "home-tall-night") {
      const x = ox + 0.086 * pw, y = oy + 0.183 * ph, s = 0.028 * ph;
      const flame = make("flame", { left: `${x - s}px`, top: `${y - s * 1.1}px`, width: `${s * 2}px`, height: `${s * 2}px`, backgroundImage: look.backgroundImage, backgroundSize: `${pw}px ${ph}px`, backgroundPosition: `${ox - x + s}px ${oy - y + s * 1.1}px` });
      flame.style.transformOrigin = "50% 88%";
      make("lamplight", { background: `radial-gradient(${0.55 * ph}px ${0.42 * ph}px at ${x}px ${y + s}px, rgb(255 176 74 / .34), rgb(255 140 50 / .13) 45%, transparent)` });
    } else if (!day) make("lamplight", { background: "radial-gradient(70% 90% at 0% 45%, rgb(255 176 74 / .3), transparent)" });
  };
}
