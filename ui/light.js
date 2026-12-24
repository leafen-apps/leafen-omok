// What moves in the room by itself: the shadow of leaves by day, dust in the light.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Bakes the shadow the leaves outside throw; the page only moves it. */
export function bakeLeaves(canvas) {
  const wide = 360, high = 360, b = canvas.getContext("2d");
  canvas.width = wide; canvas.height = high;
  let seed = 11;
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  b.filter = "blur(3.2px)"; b.fillStyle = "rgba(104,52,38,.32)"; b.strokeStyle = "rgba(104,52,38,.24)";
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
/** And the light between them, in slanting panes. */
export function bakeSun(canvas) {
  const wide = 420, high = 420, b = canvas.getContext("2d");
  canvas.width = wide; canvas.height = high;
  let seed = 5;
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  b.filter = "blur(5px)"; b.translate(wide / 2, high / 2); b.rotate(0.5); b.fillStyle = "#ffe9b0";
  for (const [x, w, a] of [[-250, 74, 0.9], [-150, 62, 1], [-62, 78, 0.85], [48, 56, 0.7], [138, 70, 0.55]]) { b.globalAlpha = a; for (let y = -340; y < 330; y += 124) b.fillRect(x, y, w, 104); }
  b.globalCompositeOperation = "destination-out"; b.globalAlpha = 1;
  for (let i = 0; i < 90; i++) { const x = (chance() - 0.5) * 640, y = (chance() - 0.5) * 640, long = 26 + chance() * 30; b.save(); b.translate(x, y); b.rotate(chance() * 7); b.beginPath(); b.moveTo(-long, 0); b.quadraticCurveTo(0, -long * 0.55, long, 0); b.quadraticCurveTo(0, long * 0.55, -long, 0); b.fill(); b.restore(); }
}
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
    burst(points, box, plate) {
      behind = plate;
      if (calm.matches) return;
      const dpr = Math.min(2, devicePixelRatio || 1), wide = innerWidth, high = innerHeight, few = wide < 760, unit = few ? 1 : 1.35;
      canvas.width = wide * dpr; canvas.height = high * dpr; canvas.style.width = `${wide}px`; canvas.style.height = `${high}px`; canvas.hidden = false; b.setTransform(dpr, 0, 0, dpr, 0, 0);
      all = []; ground = box;
      const lean = matchMedia("(prefers-reduced-data: reduce)").matches || (navigator.hardwareConcurrency ?? 8) < 4;
      const from = () => points[Math.floor(Math.random() * points.length)], many = (few ? 1 : 1.7) * (lean ? 0.45 : 1);
      const along = Math.atan2(points.at(-1)[1] - points[0][1], points.at(-1)[0] - points[0][0]);
      const throwOne = (much, fast) => { const [x, y] = from(), way = along + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2 + some(-0.75, 0.75), v = some(0.35, 1) * fast * unit; add({ age: -Math.random() * 0.16, x, y, vx: Math.cos(way) * v, vy: Math.sin(way) * v, pull: 620, drag: 2.7, most: some(60, 90), life: some(1.9, 2.7), ...much }); };
      for (let i = 0; i < 26 * many; i++) throwOne({ size: some(1.6, 3) * unit, leaf: false, hue: HUES[0], life: some(1, 1.8), most: 60 }, 900); // gold dust
      for (let i = 0; i < 13 * many; i++) throwOne({ size: some(4.5, 6) * unit, leaf: true, back: true, most: some(45, 65) }, 760);
      for (let i = 0; i < 19 * many; i++) throwOne({ size: some(9, 15) * unit, leaf: true, most: some(65, 95) }, 1000);
      for (let i = 0; i < 5; i++) { const left = Math.random() < 0.5; all.push({ ...all.at(-1), front: true, leaf: true, rest: false, lands: undefined, size: some(26, 40) * unit, x: left ? -60 : wide + 60, y: some(0.38, 0.8) * high, vx: (left ? 1 : -1) * some(0.55, 0.95) * wide, vy: some(-20, 90), pull: 30, drag: 0.25, most: 400, age: -i * 0.13, life: 2.4, art: PAINTED[i % 4], turn: some(0, 7), spin: some(-2, 2), sway: 0 }); }
      // A few come to rest at the front of the board, and stay till the next game.
      for (let i = 0; i < 6; i++) throwOne({ size: some(7, 10) * unit, leaf: true, life: 9, lands: some(box.bottom - box.height * 0.03, box.bottom + 20), most: some(90, 130) }, 860);
      next = performance.now() + 3600;
      if (!on) { on = true; last = performance.now(); requestAnimationFrame(frame); }
    },
    /** What came to rest goes along with the board. */
    shift(by) { all = all.filter((each) => !(each.rest || each.lands !== undefined) || (each.rest ? each.y : each.lands) < ground.bottom - 4); for (const each of all) if (each.rest) each.y += by; else if (each.lands !== undefined) each.lands += by; },
    stop() { next = Infinity; all = []; on = false; canvas.hidden = true; void ground; },
  };
}

const QUADS = { // the corners of the painted board's lines, in each picture
  "home-tall-day": [887, 1774, [178, 536], [698, 536], [780, 892], [108, 892]], "home-tall-night": [887, 1774, [176, 490], [696, 490], [790, 841], [88, 841]],
  "home-day": [1254, 1254, [361, 502], [880, 502], [974, 851], [275, 851]], "home-night": [1254, 1254, [360, 511], [880, 511], [968, 851], [281, 851]],
  "home-wide-day": [1774, 887, [333.5, 366.4], [846.5, 366.4], [942, 672.8], [244.4, 672.8]], "home-wide-night": [1774, 887, [294.2, 364], [790.3, 364], [881.8, 690.8], [201.7, 690.8]],
};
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
/** The painted board lies down into the one that is played on: both go the same way, line on line, and change over halfway. */
export function unfold(scene, stage, cell) {
  const of = scene.querySelector(document.documentElement.dataset.theme !== "dark" ? ".day" : ".night"), look = getComputedStyle(of), name = /art\/([\w-]+)\.webp/.exec(look.backgroundImage)?.[1], quad = QUADS[name];
  if (!quad || !scene.clientWidth) return null;
  const [w, h, ...corners] = quad, wide = scene.clientWidth, high = scene.clientHeight, scale = Math.max(wide / w, high / h), [ax, ay] = look.backgroundPosition.split(" ").map((each) => Number.parseFloat(each) / 100);
  const ox = (wide - w * scale) * ax, oy = (high - h * scale) * ay, first = corners.map(([x, y]) => [ox + x * scale, oy + y * scale]);
  const left = stage.offsetLeft, top = stage.offsetTop, a = cell * 0.65, z = cell * 14.65, flat = [[a, a], [z, a], [z, z], [a, z]], last = flat.map(([x, y]) => [left + x, top + y]);
  const [bx, by, bw, bh] = BARE[name], bare = document.createElement("img");
  bare.className = "bare"; bare.alt = ""; bare.src = new URL(`./art/${name.replace("home", "bare")}.webp`, import.meta.url);
  Object.assign(bare.style, { left: `${ox + bx * w * scale}px`, top: `${oy + by * h * scale}px`, width: `${bw * w * scale}px`, height: `${bh * h * scale}px` });
  scene.querySelector(".bare")?.remove(); of.after(bare);
  bare.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, fill: "forwards" });
  // Only the board rises: cut out of the painting, over a room that steps back.
  const riser = document.createElement("i"), across = cell * 15.3, map = new DOMMatrix(matrix(flat, first)), onto = ([x, y]) => { const point = map.transformPoint(new DOMPoint(x, y)); return [point.x / point.w, point.y / point.w]; };
  const outer = [[0, 0], [across, 0], [across, across], [0, across]].map(onto), front = FRONT[name] * scale, cut = (high) => `polygon(${[outer[0], outer[1], outer[2], [outer[2][0], outer[2][1] + high], [outer[3][0], outer[3][1] + high], outer[3]].map(([x, y]) => `${x}px ${y}px`).join(",")})`;
  riser.className = "riser"; Object.assign(riser.style, { backgroundImage: `url("${bare.src}"), ${look.backgroundImage}`, backgroundRepeat: "no-repeat", backgroundSize: `${bw * w * scale}px ${bh * h * scale}px, ${w * scale}px ${h * scale}px`, backgroundPosition: `${ox + bx * w * scale}px ${oy + by * h * scale}px, ${ox}px ${oy}px` });
  document.querySelector(".riser")?.remove(); document.body.append(riser);
  const steps = 30, painting = [], board = [], flatFront = 18 * (first[3][1] - first[0][1]) / (last[3][1] - last[0][1]);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, part = t < 0.2 ? 0 : ((u) => { const e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; return e + 0.012 * Math.sin(Math.min(1, Math.max(0, (u - 0.7) / 0.3)) * Math.PI); })((t - 0.2) / 0.8), now = first.map(([x, y], k) => [x + (last[k][0] - x) * part, y + (last[k][1] - y) * part]);
    painting.push({ transform: matrix(first, now), clipPath: cut(front + (flatFront - front) * Math.min(1, part * 1.15)), opacity: t < 0.2 ? 0 : t < 0.8 ? 1 : Math.max(0, 1 - (t - 0.8) / 0.12) });
    painting.at(-1).opacity = t < 0.17 ? 0 : painting.at(-1).opacity || (t < 0.8 ? 1 : 0);
    board.push({ transform: matrix(flat, now.map(([x, y]) => [x - left, y - top])), opacity: t < 0.72 ? 0 : 1 });
  }
  riser.style.transformOrigin = stage.style.transformOrigin = "0 0";
  riser.animate(painting, { duration: 900, fill: "forwards" }).finished.then(() => riser.remove(), () => riser.remove());
  scene.animate([{ transform: "none" }, { transform: "none", offset: 0.15 }, { transform: "scale(1.09)" }], { duration: 900, fill: "forwards", easing: "ease-in" }).id = "unfold";
  scene.closest("#home").animate([{ opacity: 1 }, { opacity: 1, offset: 0.24 }, { opacity: 0, offset: 0.58 }, { opacity: 0 }], { duration: 900, fill: "forwards" }).id = "unfold";
  return stage.animate(board, { duration: 900 });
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
