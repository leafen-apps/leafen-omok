// The board on its table: what stands on it, what is marked, and everything that
// moves there. It knows no rules: it is told what to show and what just happened.
import { STONES, bakeStones, kindOf } from "./stones.js";
import { SIZE, POINTS } from "./rules.js";
import { BOARDS } from "./looks.js";
import { bakeSun } from "./light.js";

export const HELD = 250; // how long fingers hold a stone over the board, in ms
export const PAD = 34;   // around the wood, for its shadow and for stones on their way down
export const EDGE = 18;         // the front of the slab that shows
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, from = 0, to = 1) => Math.min(to, Math.max(from, value));
const mix = (a, b, t) => a + (b - a) * t;
export const ease = {
  fall: (t) => t * t,
  rise: (t) => 1 - (1 - t) ** 3,
  slide: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
};
const INKS = {
  danger: ["#ff7350", "#4a1006", "#ffb497", "#4d0c02"],
  three: ["#ffd27e", "#6b3c0a", "#ffd591", "#2a1503"],
  turned: ["#b4e8d8", "#17584d", "#a4e4d2", "#08302a"],
  ivory: ["#fffaf0", "#2b160a", "#fff3d6", "#1c0f06"],
  here: ["#e9f0b4", "#46591a", "#dfe99c", "#223008"],
  gold: ["#ffd970", "#5a3a08", "#ffe08a", "#241604"],
};
export const load = (name) => new Promise((done, no) => { const image = new Image(); image.onload = () => done(image); image.onerror = no; image.crossOrigin = "anonymous"; image.src = new URL(`./art/${name}.webp`, import.meta.url); });
const woods = {};
const wood = (name) => (woods[name] ??= load(name));
wood("board");

export class Board {
  #brush; #base; #still; #baked; #effects = []; #asked = false; #clock = 0; #slow = 0; #lean = false;
  constructor(canvas) {
    this.canvas = canvas;
    this.#brush = canvas.getContext("2d");
    this.stones = new Map();         // point → { color, turn }
    this.marks = { bands: [], dots: [], barred: [], ring: -1, hold: -1, ghost: -1, line: null, aim: null, cross: -1, numbers: false, last: -1, after: null };
    this.dark = 0;                   // how much of the light has drawn in, 0 to 1
    this.dim = 0;                    // and how low it has sunk everywhere
    this.focus = [7, 7];
    this.onShade = () => {};
    this.night = false;
    this.look = "kaya"; this.made = "shell"; // what the board and the stones are of
  }

  /** Lays the board out: the wood `across` CSS pixels wide. */
  async layout(room, night) {
    const across = Math.max(120, room); // while a window opens or turns there can be none at all
    const dpr = Math.min(3, devicePixelRatio || 1);
    if (this.across === across && this.night === night && this.dpr === dpr && this.lettered === !!this.coords && this.laid === `${this.look} ${this.made}`) return;
    Object.assign(this, { lettered: !!this.coords, laid: `${this.look} ${this.made}`, across, night, dpr, edge: this.coords ? 0.98 : 0.65 }); // the letters need room beyond the stones
    this.cell = across / (14 + 2 * this.edge);
    const wide = Math.round((across + PAD * 2) * dpr), high = Math.round((across + EDGE + PAD * 2) * dpr);
    this.canvas.width = wide; this.canvas.height = high;
    this.canvas.style.width = `${wide / dpr}px`; this.canvas.style.height = `${high / dpr}px`;
    this.canvas.style.margin = `${-PAD}px`;
    this.#baked = bakeStones(this.cell * 0.94 * dpr, night, this.made);
    this.#base = null;
    this.#still = null;
    this.draw();
    const { laid } = this, image = await wood(BOARDS[this.look].art).catch(() => wood("board"));
    if (this.across !== across || this.night !== night || this.laid !== laid) return;
    this.#base = this.#bakeWood(image, wide, high);
    this.draw();
  }

  #bakeWood(image, wide, high) {
    const { dpr, across, cell, night } = this, own = BOARDS[this.look], canvas = new OffscreenCanvas(wide, high), b = canvas.getContext("2d");
    b.scale(dpr, dpr);
    b.translate(PAD, PAD);
    // Two shadows on the table: close and dark where it rests, long and soft away from the light.
    for (const [blur, x, y, dark] of [[4, 2, 5, night ? 0.75 : 0.45], [22, 13, 20, night ? 0.62 : 0.32]]) {
      b.save();
      b.shadowColor = `rgba(${night ? "4,2,1" : "62,30,10"},${dark})`;
      b.shadowBlur = blur * dpr; b.shadowOffsetX = x * dpr; b.shadowOffsetY = y * dpr;
      b.fillStyle = "#7a4d22";
      b.beginPath(); b.roundRect(1, 1, across - 2, across + EDGE - 3, 4); b.fill();
      b.restore();
    }
    // The front of the slab, from the lower end of the same wood.
    b.save();
    b.beginPath(); b.roundRect(0, across - 8, across, EDGE + 8, [0, 0, 5, 5]); b.clip();
    b.drawImage(image, 0, image.height * 0.94, image.width, image.height * 0.06, 0, across - 8, across, EDGE + 8);
    const front = b.createLinearGradient(0, across, 0, across + EDGE);
    if (own.gray) { front.addColorStop(0, "rgba(40,48,42,.3)"); front.addColorStop(0.12, "rgba(38,46,40,.4)"); front.addColorStop(0.8, "rgba(28,34,30,.52)"); front.addColorStop(1, "rgba(12,16,14,.8)"); } // stone all through
    else { front.addColorStop(0, "rgba(96,48,12,.34)"); front.addColorStop(0.12, "rgba(110,54,12,.46)"); front.addColorStop(0.8, "rgba(84,38,8,.56)"); front.addColorStop(1, "rgba(40,16,2,.8)"); }
    b.fillStyle = front; b.fillRect(0, across - 8, across, EDGE + 8);
    if (night) { b.globalCompositeOperation = "multiply"; b.fillStyle = own.gray ? "#8a8272" : "#9c6236"; b.fillRect(0, across - 8, across, EDGE + 8); b.globalCompositeOperation = "source-over"; }
    const away = b.createLinearGradient(0, 0, across, 0); // and darker the farther from the light
    away.addColorStop(0, "rgba(255,190,110,.1)"); away.addColorStop(0.35, "rgba(60,20,4,0)"); away.addColorStop(1, night ? "rgba(22,6,4,.55)" : "rgba(70,24,4,.3)");
    b.fillStyle = away; b.fillRect(0, across - 8, across, EDGE + 8);
    b.restore();
    // The top.
    b.save();
    b.beginPath(); b.roundRect(0, 0, across, across, [5, 5, 2, 2]); b.clip();
    b.filter = `contrast(1.14) saturate(1.05)${own.lift ? ` brightness(${own.lift})` : ""}`; b.drawImage(image, 0, 0, across, across); b.filter = "none";
    if (night) { b.globalCompositeOperation = "multiply"; b.fillStyle = own.dusk ?? "#cb9a62"; b.fillRect(0, 0, across, across); b.globalCompositeOperation = "source-over"; }
    const glow = b.createRadialGradient(across * 0.2, across * 0.12, across * 0.05, across * 0.3, across * 0.28, across * 1.1);
    if (night) { glow.addColorStop(0, "rgba(255,200,108,.50)"); glow.addColorStop(0.35, "rgba(255,172,80,.18)"); glow.addColorStop(0.7, "rgba(30,12,16,.12)"); glow.addColorStop(1, "rgba(30,14,30,.54)"); }
    else { glow.addColorStop(0, "rgba(255,248,222,.46)"); glow.addColorStop(0.42, "rgba(255,240,205,.08)"); glow.addColorStop(0.72, "rgba(140,64,14,.1)"); glow.addColorStop(1, "rgba(104,40,8,.34)"); }
    b.fillStyle = glow; b.fillRect(0, 0, across, across);
    if (!night) { // the light between the leaves lies on it too, faint where the stones stand
      const light = bakeSun(new OffscreenCanvas(1, 1)), l = light.getContext("2d"), fade = l.createRadialGradient(240, 254, 40, 240, 254, 288);
      l.globalCompositeOperation = "destination-in"; fade.addColorStop(0, "rgba(0,0,0,.42)"); fade.addColorStop(0.55, "rgba(0,0,0,.6)"); fade.addColorStop(1, "#000"); l.fillStyle = fade; l.fillRect(0, 0, 480, 480);
      b.globalCompositeOperation = "soft-light"; b.globalAlpha = 0.62; b.drawImage(light, 0, 0, across, across); b.globalAlpha = 1; b.globalCompositeOperation = "source-over";
    }
    b.restore();
    // Its lit upper edge and the bevel at the front.
    b.lineWidth = 1; b.strokeStyle = night ? "rgba(255,206,140,.34)" : "rgba(255,247,222,.75)";
    b.beginPath(); b.moveTo(0.5, across - 2); b.lineTo(0.5, 5); b.arcTo(0.5, 0.5, 5, 0.5, 4.5); b.lineTo(across - 4, 0.5); b.stroke();
    b.fillStyle = night ? "rgba(255,206,140,.34)" : "rgba(255,240,205,.6)"; b.fillRect(1, across - 1, across - 2, 1);
    // The lines, on whole device pixels, a hair of light beneath each as if cut in.
    const snap = (value) => Math.round(value * dpr) / dpr, thin = Math.max(1, Math.round(cell * dpr * 0.03)) / dpr;
    const ink = night ? own.inkNight : own.ink, lit = night ? "rgba(255,200,130,.12)" : own.lit;
    const from = snap(this.#line(0)), to = snap(this.#line(14));
    for (const [color, off] of [[lit, 1 / dpr], [ink, 0]]) {
      b.fillStyle = color;
      for (let i = 0; i < SIZE; i++) {
        const heavy = i === 0 || i === 14 ? thin * 1.7 : thin, place = snap(this.#line(i) - heavy / 2) + off;
        b.fillRect(place, from, heavy, to - from); b.fillRect(from, place, to - from, heavy);
      }
    }
    b.fillStyle = ink;
    for (const [x, y] of [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]) { b.beginPath(); b.arc(this.#line(x), this.#line(y), Math.max(2, cell * 0.105), 0, 7); b.fill(); }
    if (this.coords) { // A to O along the front, 1 to 15 up the side
      b.fillStyle = ink; b.font = `600 ${Math.max(8.5, cell * 0.31)}px system-ui, sans-serif`; b.textAlign = "center"; b.textBaseline = "middle";
      for (let i = 0; i < SIZE; i++) { b.fillText("ABCDEFGHIJKLMNO"[i], this.#line(i), across - cell * 0.24); b.fillText(String(SIZE - i), cell * 0.24, this.#line(i)); }
    }
    return canvas;
  }
  #line(i) { return (i + this.edge) * this.cell; }
  place(point) { return [this.#line(point % SIZE), this.#line(Math.floor(point / SIZE))]; }

  /** The point nearest to a place on the page, or -1 off the board. */
  pointAt(clientX, clientY) {
    const box = this.canvas.getBoundingClientRect(), x = (clientX - box.left - PAD) / this.cell - this.edge, y = (clientY - box.top - PAD) / this.cell - this.edge;
    if (x < -0.75 || y < -0.75 || x > 14.75 || y > 14.75) return -1;
    return Math.round(clamp(y, 0, 14)) * SIZE + Math.round(clamp(x, 0, 14));
  }

  // ————— What stands there

  /** Shows a game as it stands, with nothing moving. */
  show(moves, colorOf) {
    this.stones = new Map(moves.map((point, turn) => [point, { color: colorOf(turn), turn }]));
    this.marks.last = moves.at(-1) ?? -1;
    this.marks.line = null;
    this.#effects = [];
    this.#still = null;
    this.draw();
  }
  mark(marks) {
    if ("ring" in marks && marks.ring !== this.marks.ring && !("ghost" in marks)) marks = { ghost: -1, ...marks };
    if ("ghost" in marks && marks.ghost !== this.marks.ghost) this.#still = null;
    if (marks.bands) { // a threat is seen a moment after its stone lies, and drawn from it to the other end
      const known = new Set(this.marks.bands.filter(({ ink }) => ink === "danger").map(({ points }) => String(points))), fresh = marks.bands.filter(({ ink, points }) => ink === "danger" && !known.has(String(points)) && points.includes(this.marks.last));
      this.#only("grows"); this.grown = null;
      if (fresh.length && !calm.matches) {
        const from = this.marks.last, all = new Set(fresh.map(({ points }) => String(points))), row = fresh[0].points, far = Math.max(...row.map((point) => this.#apart(point, from)));
        this.grown = { all, from, part: 0 };
        void this.effect(320, { name: "grows", tick: (t) => { if (this.grown) this.grown.part = ease.slide(clamp((t * 320 - 100) / 220)); }, end: () => { this.grown = null; },
          move: (t) => new Map(row.filter((point) => point !== from).map((point) => [point, { lift: 0.09 * Math.sin(Math.PI * clamp((t * 320 - 100 - 150 * this.#apart(point, from) / far) / 110)) }])) });
      }
    }
    Object.assign(this.marks, marks);
    this.draw();
  }
  #apart(a, z) { return Math.max(Math.abs(a % SIZE - z % SIZE), Math.abs(Math.floor(a / SIZE) - Math.floor(z / SIZE))); }
  clearMarks() { this.mark({ bands: [], dots: [], barred: [], ring: -1, hold: -1, ghost: -1, line: null, aim: null, cross: -1, after: null }); }

  /** Whether anything moves that the computer's thinking should wait for. */
  get busy() { return this.#effects.some((each) => each.heavy); }
  wait(ms) { return new Promise((done) => setTimeout(done, ms)); }

  /** Something that goes on for a while: paint(t from 0 to 1, ms). Answers once it is over. */
  effect(length, how) {
    return new Promise((done) => {
      this.#effects.push({ length, start: performance.now() + (how.after ?? 0), done, ...how });
      this.draw();
    });
  }
  /** Ends all that moves, as it would have ended. */
  hurry() {
    const all = this.#effects;
    this.#effects = [];
    for (const each of all) { each.end?.(); each.done(); }
    this.#still = null;
    this.draw();
  }

  /** A stone goes from the fingers that hold it, over whatever lies between, to its point: over the page, as a hand is beyond the board. */
  #flies(hand, point, color, length, high) {
    const { dpr, cell } = this, art = this.#baked[color === 1 ? "black" : "white"], from = art[kindOf(point)], box = this.canvas.getBoundingClientRect(), [px, py] = this.place(point), x = box.left + PAD + px, y = box.top + PAD + py, wide = from.width / dpr;
    const stone = document.createElement("canvas"), shade = document.createElement("i");
    stone.width = from.width; stone.height = from.height; stone.getContext("2d").drawImage(from, 0, 0);
    stone.className = "flying"; shade.className = "flying shade";
    for (const each of [shade, stone]) Object.assign(each.style, { left: `${x - wide / 2}px`, top: `${y - wide / 2}px`, width: `${wide}px`, height: `${wide}px` });
    document.body.append(shade, stone);
    const hold = HELD / length;
    const to = (at) => { // told by the board's own clock, so that it is down the moment the board has it
      const t = clamp((at - hold) / (1 - hold)), left = 1 - t * t * (1.9 - 0.9 * t), back = t === 0 ? Math.sin(clamp(at / hold) * Math.PI) * 0.1 : 0; // drawn back a little before it goes
      const lift = high * Math.sin(Math.PI * t) + (t === 0 ? 0.03 : 0), dx = (hand.x - x) * left, dy = (hand.y - y) * left, there = clamp((at / hold - 0.38) * 5);
      stone.style.transform = `translate(${dx}px, ${dy - lift * cell * 0.9 - back * cell}px) scale(${1 + lift * 0.55})`; stone.style.opacity = there;
      shade.style.transform = `translate(${dx + (0.1 + lift * 0.9) * cell}px, ${dy + (0.14 + lift * 1.1) * cell}px) scale(${1 + lift * 0.2})`; shade.style.opacity = there * (0.5 - lift * 0.3);
    };
    to(0);
    return { to, done: () => { stone.remove(); shade.remove(); } };
  }
  /** A stone comes down. weight: 0 plain, 1 it blocks, 2 it makes a four; more with each four after another. */
  drop(point, color, turn, { weight = 0, row = 1, side = 0, hand } = {}) {
    const stone = { color, turn, down: false };
    this.stones.set(point, stone);
    this.marks.last = point;
    this.#still = null;
    if (calm.matches) { stone.down = true; return this.effect(150, { move: (t) => new Map([[point, { alpha: t }]]) }); }
    const length = hand ? HELD + 300 : (weight === 2 ? 190 : 160) + (side < 0 ? 60 : 0), high = weight === 2 ? 0.62 : 0.42, [x, y] = this.place(point), far = this.cell * 1.7;
    const flown = hand && this.#flies(hand, point, color, length, high), landed = this.effect(length, { heavy: true, top: point, move: (t) => {
      // From the side it is played from, in an arc, and the last of it is a fall.
      const rest = (1 - t) ** 2;
      if (flown) { flown.to(t); return new Map([[point, { alpha: 0 }]]); }
      return new Map([[point, { dx: side ? far * 0.45 * rest : 0, dy: side * far * rest, lift: high * Math.min(1, (0.55 + t * 1.1) * (1 - ease.fall(t)) * 1.25), alpha: 1 }]]);
    } });
    return landed.then(() => {
      stone.down = true;
      flown?.done();
      this.#still = null;
      const { cell } = this, strong = weight === 2 ? 1 + (Math.min(row, 3) - 1) * 0.35 : 1;
      const near = [...this.stones.keys()].filter((other) => other !== point && Math.max(Math.abs(other % SIZE - point % SIZE), Math.abs((other / SIZE | 0) - (point / SIZE | 0))) <= (weight === 2 ? 2 : 1));
      const push = Math.max(2, 0.05 * cell) * strong;
      void this.effect(260, {
        heavy: weight === 2,
        move: (t) => {
          const moved = new Map([[point, { squash: 1 - 0.1 * (1 - ease.back(clamp(t * 1.6))) }]]);
          const wave = Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t);
          for (const other of near) {
            const [ox, oy] = this.place(other), far = Math.hypot(ox - x, oy - y);
            moved.set(other, { dx: (ox - x) / far * push * wave, dy: (oy - y) / far * push * wave });
          }
          return moved;
        },
      });
      if (weight === 2) this.shake(3 * strong + (strong - 1) * 1.5); else if (weight === 1) this.shake(1.2);
      this.#press(x, y, strong);
      this.#dust(x, y, weight === 2 ? 14 : weight ? 10 : 7, strong);
    });
  }

  /** A threat breaks where it is held: each red band parts there and shrinks back to its ends, and its lacquer flies. */
  snap(rows, from, again = false) {
    if (calm.matches || !rows.length) return;
    const { cell } = this, [x, y] = this.place(from), r = cell * 0.53, [heart] = this.#ink("danger");
    const halves = rows.flatMap((points) => [this.place(Math.min(...points)), this.place(Math.max(...points))]).filter(([ex, ey]) => Math.hypot(ex - x, ey - y) > cell * 0.6);
    void this.effect(340, { under: (b, t) => {
      for (const [ex, ey] of halves) {
        const part = ease.rise(t), sx = mix(x, ex, part), sy = mix(y, ey, part), angle = Math.atan2(ey - y, ex - x), slim = r * (1 - t * 0.5);
        b.globalAlpha = 1 - t * t;
        b.fillStyle = this.night ? "rgba(255,64,28,.4)" : "rgba(226,58,24,.28)";
        const path = (p) => { p.arc(sx, sy, slim, angle + Math.PI / 2, angle + Math.PI * 1.5); p.arc(ex, ey, slim, angle - Math.PI / 2, angle + Math.PI / 2); p.closePath(); };
        b.beginPath(); path(b); b.fill();
        this.#cord(b, path, Math.max(2.8, cell * 0.13), 1);
      }
    } });
    const hop = (t, up) => t < 0.5 ? 0.7 * (t / 0.5) ** 2 - up * Math.sin(t / 0.5 * Math.PI) : 0.7 - 0.28 * up * Math.sin(Math.min(1, (t - 0.5) / 0.22) * Math.PI);
    const chips = Array.from({ length: this.#lean ? 6 : again ? 9 : 16 }, (_, i) => { const [ex, ey] = halves[i % halves.length] ?? [x + 1, y]; return { way: Math.atan2(ey - y, ex - x) + (Math.random() - 0.5) * 1.3, far: 1.1 + Math.random() * 2.2, up: 0.6 + Math.random() * 1.1, size: 0.1 + Math.random() * 0.09, long: i < 4 ? 2.1 : i < 10 ? 1.4 : 0.8, spin: Math.random() * 12 - 6 }; });
    void this.effect(1150, { over: (b, t) => {
      for (const { way, far, up, size, long, spin } of chips) {
        const at = ease.rise(Math.min(1, t / 0.72)) * far * cell;
        b.save(); b.globalAlpha = Math.min(1, (1 - t) * 4); b.translate(x + Math.cos(way) * at, y + Math.sin(way) * at * 0.6 + cell * hop(t, up)); b.rotate(spin * Math.min(t, 0.72));
        b.fillStyle = spin > 0 ? heart : this.night ? "#c2371b" : "#9c2410"; const s = size * cell; b.beginPath(); b.moveTo(-s * 1.4 * long, -s * 0.35); b.lineTo(s * 0.9 * long, -s * 0.85); b.lineTo(s * 1.4 * long, s * 0.15); b.lineTo(s * 0.7 * long, s * 0.75); b.lineTo(-s * 1.1 * long, s * 0.65); b.fill(); b.fillStyle = "rgba(255,220,190,.5)"; b.fillRect(-s * long * 0.7, -s * 0.7, s * long * 1.2, s * 0.22); b.restore();
      }
    } });
    // The stone that did it takes the light.
    void this.effect(again ? 450 : 750, { under: (b, t) => this.#halo(b, from, "#ffd27a", 2 * (1 - t) ** 1.2, 1.9) });
    void this.effect(again ? 450 : 750, { over: (b, t) => {
      const flash = clamp(1 - t * 5), glow = (1 - t) ** 1.2;
      b.globalAlpha = glow; b.strokeStyle = "#ffdf96"; b.lineWidth = Math.max(2, cell * 0.12); b.beginPath(); b.arc(x, y, cell * 0.5, 0, 7); b.stroke();
      if (flash > 0) { b.globalAlpha = flash; b.strokeStyle = "#fffdf2"; b.lineWidth = Math.max(3, cell * 0.2); b.beginPath(); b.arc(x, y, cell * 0.5, 0, 7); b.stroke(); }
    } });
  }
  shake(pixels) {
    if (!calm.matches) void this.effect(280, { shake: (t) => [0, Math.sin(t * Math.PI * 3) * pixels * (1 - t) ** 2] });
  }
  #rings(x, y, count, color, strong = 1) {
    if (calm.matches) return;
    const { cell } = this;
    for (let i = 0; i < count; i++) void this.effect(320 + i * 90, { after: i * 70, over: (b, t) => {
      b.globalAlpha = 0.75 * (1 - t) ** 1.6; b.strokeStyle = color; b.lineWidth = Math.max(1.2, cell * 0.11 * (1 - t));
      b.beginPath(); b.arc(x, y, cell * mix(0.5, (1.5 + i * 0.35) * strong, ease.rise(t)), 0, 7); b.stroke();
    } });
  }
  /** The wood gives a little and takes the light where a stone comes down. */
  #press(x, y, strong = 1) {
    if (calm.matches) return;
    const wide = this.cell * 1.35 * strong;
    void this.effect(300, { under: (b, t) => {
      const light = b.createRadialGradient(x, y, wide * 0.3, x, y, wide * (0.7 + 0.5 * ease.rise(t)));
      light.addColorStop(0, `rgba(70,30,6,${0.34 * (1 - t)})`); light.addColorStop(0.45, `rgba(255,224,160,${(this.night ? 0.3 : 0.55) * (1 - t)})`); light.addColorStop(1, "rgba(255,224,160,0)");
      b.fillStyle = light; b.fillRect(x - wide * 1.3, y - wide * 1.3, wide * 2.6, wide * 2.6);
    } });
  }
  #dust(x, y, count, strong) {
    if (calm.matches || this.#lean) return;
    const { cell } = this, grains = Array.from({ length: count }, (_, i) => ({ angle: (i + Math.random() * 0.8) / count * 7, far: (0.75 + Math.random() * 0.6) * strong, size: cell * (0.03 + Math.random() * 0.045) }));
    void this.effect(420, { over: (b, t) => {
      b.fillStyle = this.night ? "#f0c080" : "#9a6430";
      for (const { angle, far, size } of grains) {
        const at = cell * (0.45 + far * ease.rise(t));
        b.globalAlpha = 0.85 * (1 - t);
        b.beginPath(); b.arc(x + Math.cos(angle) * at, y + Math.sin(angle) * at - cell * 0.35 * Math.sin(t * Math.PI), size, 0, 7); b.fill();
      }
    } });
  }
  /** A stone's row lights up, one after the other: a four of one's own. */
  sweep(points, ink = "ivory", length = 500) {
    const color = this.#ink(ink)[0];
    return this.effect(length, { under: (b, t) => {
      points.forEach((point, i) => {
        const glow = clamp(1 - Math.abs(t * (points.length + 2) - i - 1) / 1.6);
        if (glow > 0) this.#halo(b, point, color, glow, 1.1, true);
      });
    } });
  }
  /** `around`: the light runs round the stone, which keeps its own color. */
  #halo(b, point, color, strong, wide = 1.1, around = false) {
    const [x, y] = this.place(point), { cell } = this, light = b.createRadialGradient(x, y, cell * 0.3, x, y, cell * wide);
    light.addColorStop(0, around ? `${color}00` : color); if (around) { light.addColorStop(0.08, `${color}00`); light.addColorStop(0.24, color); } light.addColorStop(1, `${color}00`);
    b.globalAlpha = (around ? 0.95 : 0.5) * Math.min(strong, around ? 1 : 2); b.fillStyle = light; b.fillRect(x - cell * wide, y - cell * wide, cell * wide * 2, cell * wide * 2);
    b.globalAlpha = 1;
  }
  /** What can't be met any more: both rows rise at once and a light goes once over the board. */
  decide(rows, center, mine) {
    const all = [...new Set(rows.flat())], [x, y] = this.place(center), { cell, across } = this;
    if (calm.matches) return this.sweep(all);
    void this.effect(560, { heavy: true, move: (t) => new Map(all.map((point) => [point, { lift: 0.13 * Math.sin(t * Math.PI) }])) });
    if (!mine) return Promise.resolve();
    return this.effect(900, { under: (b, t) => {
      const at = ease.rise(t) * across * 1.3, light = b.createRadialGradient(x, y, Math.max(0, at - cell * 7), x, y, at + cell * 3);
      light.addColorStop(0, "rgba(255,240,205,0)"); light.addColorStop(0.55, this.night ? `rgba(255,186,104,${0.36 * (1 - t)})` : `rgba(255,240,205,${0.5 * (1 - t)})`); light.addColorStop(1, "rgba(255,240,205,0)");
      b.fillStyle = light; b.fillRect(0, 0, across, across);
    } });
  }

  /** The light draws in around stones, or lets go. */
  shade(to, length, points) {
    if (points) { const at = points.map((point) => this.place(point)); this.focus = [at.reduce((sum, [x]) => sum + x, 0) / at.length, at.reduce((sum, [, y]) => sum + y, 0) / at.length]; }
    this.#only("shade");
    const from = this.dark;
    if (from === to && !points) return;
    const set = (value) => { this.dark = value; this.onShade(this.dark, this.dim, this.focus); };
    void this.effect(calm.matches ? 150 : length, { name: "shade", tick: (t) => set(mix(from, to, ease.slide(t))), end: () => set(to) });
  }
  sink(to, length) {
    this.#only("sink");
    const from = this.dim, set = (value) => { this.dim = value; this.onShade(this.dark, this.dim, this.focus); };
    if (from !== to) void this.effect(length, { name: "sink", tick: (t) => set(mix(from, to, t)), end: () => set(to) });
  }
  #only(name) { this.#effects = this.#effects.filter((each) => each.name !== name); }
  pulse(length = 700) { this.#only("pulse"); void this.effect(length, { name: "pulse", tick: (t) => { this.beat = calm.matches ? 0 : Math.sin(Math.min(1, t * 1.4) * Math.PI); }, end: () => { this.beat = 0; } }); }

  /** A row from the end nearer to the stone that made it. */
  #from(row, last) { const at = row.indexOf(last); return at > (row.length - 1) / 2 ? [...row].reverse() : row; }
  /** Five in a row, won: the stones spring up, a gold line runs through, and all the board feels it. */
  /** `tell` is called as the gold closes round the five: the word comes with the height of it. `soft` is for a step on the way, not a win: the gold alone. */
  async win(row, quick, last, tell, soft = false) {
    const five = this.#from(row, last);
    if (calm.matches) { tell?.(); this.marks.line = { points: five, ink: "gold" }; return this.effect(400, { tick: () => {} }); }
    const { cell, across } = this, heart = this.place(five[2]);
    // Hold: all goes quiet and the light draws in around the five.
    this.shake(2);
    this.shade(this.night ? 1.15 : 1.5, 260, five);
    await this.effect(quick ? 120 : 260, { heavy: true });
    const beats = quick ? [0, 60, 120, 180, 240] : [0, 155, 285, 390, 470], beat = beats[4] / 4; // faster towards the last
    void this.effect(4 * beat + 340, {
      heavy: true,
      move: (t, ms) => new Map(five.map((point, i) => { const each = clamp((ms - beats[i]) / 340); return [point, { lift: (0.34 + 0.13 * i) * Math.sin(each * Math.PI) * (1 - each * 0.2), gold: clamp(each * 2.4) }]; })),
      over: (b, t) => { const ms = t * (4 * beat + 340); five.forEach((point, i) => { const near = 1 - Math.abs(ms - beats[i] - 110) / 110; if (near > 0) this.#halo(b, point, "#fffdf0", 1.7 * near, 1.3); }); },
      end: () => { this.gilded = new Set(five); this.#still = null; },
    });
    await this.effect(4 * beat + 340 + (quick ? 0 : 150), { heavy: true });
    if (soft) {
      tell?.(); this.shade(0, 700);
      return this.effect(420, { tick: (t) => { this.marks.line = { points: five, ink: "gold", part: ease.slide(t) }; }, end: () => { this.marks.line = { points: five, ink: "gold", part: 1 }; } });
    }
    // The height of it, all in one: the fifth lands, the gold closes, the word comes, light and leaves burst.
    this.marks.line = { points: five, ink: "gold", part: 0 };
    this.shake(6); tell?.();
    this.onBurst?.(five.map((point) => this.place(point)));
    void this.effect(260, { move: (t) => new Map(five.map((point) => [point, { gold: 1, lift: 0.3 * (1 - ease.fall(t)) }])) });
    const [ax, ay] = this.place(five[0]), [zx, zy] = this.place(five[4]), angle = Math.atan2(zy - ay, zx - ax), half = Math.hypot(zx - ax, zy - ay) / 2;
    void this.effect(1300, { under: (b, t) => { // light along the row itself, under the stones, and past both its ends
      const strong = Math.min(1, t * 14) * (1 - t) ** 1.5, long = half * (0.9 + 1.1 * ease.rise(Math.min(1, t * 2.4)));
      if (this.night) b.globalCompositeOperation = "lighter";
      b.translate(...heart); b.rotate(angle); b.scale(1, 0.34);
      const light = b.createRadialGradient(0, 0, 0, 0, 0, long * 1.35);
      const day = !this.night; light.addColorStop(0, day ? `rgba(255,246,222,${0.98 * strong})` : `rgba(255,214,140,${0.95 * strong})`); light.addColorStop(0.45, day ? `rgba(255,206,130,${0.8 * strong})` : `rgba(242,150,60,${0.5 * strong})`); light.addColorStop(1, day ? "rgba(255,180,96,0)" : "rgba(242,150,60,0)");
      b.fillStyle = light; b.fillRect(-long * 1.4, -long * 1.4, long * 2.8, long * 2.8);
    } });
    void this.effect(620, { over: (b, t) => { // the shock goes out over the wood: clear outside, soft within
      const at = ease.rise(t) * across * 1.15, edge = Math.min(heart[0], heart[1], across - heart[0], across - heart[1]), left = (1 - t) * (1 - clamp((at - edge + cell) / (cell * 4))), light = b.createRadialGradient(...heart, Math.max(0, at - cell * 2.2), ...heart, at);
      light.addColorStop(0, "rgba(255,190,100,0)"); light.addColorStop(0.86, `rgba(255,206,130,${0.5 * left})`); light.addColorStop(0.97, `rgba(255,240,206,${0.85 * left})`); light.addColorStop(1, "rgba(255,240,206,0)");
      b.beginPath(); b.rect(0, 0, across, across); b.clip(); b.fillStyle = light; b.fillRect(0, 0, across, across);
    } });
    void this.effect(420, { over: (b, t) => { // a blade of light through the row
      const long = half * 2.1 * ease.rise(t), thick = cell * 0.34 * (1 - t);
      b.globalCompositeOperation = "lighter"; b.translate(...heart); b.rotate(angle); b.globalAlpha = 0.6 * (1 - t); // the five stay five
      const light = b.createLinearGradient(-long, 0, long, 0);
      light.addColorStop(0, "rgba(255,194,58,0)"); light.addColorStop(0.5, "#fffbe8"); light.addColorStop(1, "rgba(255,194,58,0)");
      b.fillStyle = light; b.beginPath(); b.ellipse(0, 0, long, thick, 0, 0, 7); b.fill();
    } });
    const closes = this.effect(150, { heavy: true, tick: (t) => { this.marks.line.part = ease.slide(t); }, end: () => { this.marks.line = { points: five, ink: "gold", part: 1 }; } });
    this.shade(0, 1700);
    await closes;
    await this.effect(700, { heavy: true, move: (t) => {
      const moved = new Map(), front = t * across * 1.5;
      for (const point of this.stones.keys()) {
        if (five.includes(point)) continue;
        const [x, y] = this.place(point), since = (front - Math.hypot(x - heart[0], y - heart[1])) / (cell * 4);
        if (since > 0 && since < 1) moved.set(point, { lift: 0.36 * Math.sin(since * Math.PI) });
      }
      return moved;
    } });
    await this.wait(quick ? 250 : 900);
    this.#glint(five);
  }

  /** While the end stands there, a light runs over the gold now and then. */
  #glint(five) {
    if (calm.matches || !this.gilded || this.#lean) return;
    void this.effect(1000, { after: 2600, over: (b, t) => { if (!this.gilded) return; five.forEach((point, i) => { const near = 1 - Math.abs(t * 7 - i - 1) / 1.3; if (near > 0) this.#halo(b, point, "#fffbe0", near, 0.85); }); } }).then(() => this.#glint(five));
  }

  /** Five in a row, lost: quiet, one after the other, and the light goes down a step. */
  async lose(row, last) {
    const five = this.#from(row, last);
    await this.effect(180, {});
    void this.sweep(five, "ivory", 900);
    void this.effect(five.length * 80 + 260, { move: (t, ms) => new Map(five.map((point, i) => { const each = clamp((ms - i * 80) / 260); return [point, { lift: 0.08 * Math.sin(each * Math.PI) }]; })) });
    this.marks.line = { points: five, ink: "ivory", part: 0 };
    await this.effect(700, { tick: (t) => { if (this.marks.line) this.marks.line.part = ease.slide(t); }, end: () => { if (this.marks.line) this.marks.line.part = 1; } });
    this.shade(0.9, 300);
    await this.wait(600);
  }
  /** An end with no five: everything settles a little. */
  settle() {
    this.sink(0.3, 500);
    return this.effect(500, { move: (t) => new Map([...this.stones.keys()].map((point) => [point, { lift: -0.03 * ease.slide(t) }])) });
  }

  /** The last stones leave, the newest first, in `length` ms for all. */
  lift(points, length, each = 300) {
    const gone = () => { for (const point of points) this.stones.delete(point); this.#still = null; };
    this.marks.last = -1;
    if (calm.matches) return this.effect(150, { move: (t) => new Map(points.map((p) => [p, { alpha: 1 - t }])), end: gone });
    const slow = [170, 250, 330], quickly = length < 700, gaps = points.slice(1).map((_, i) => { const left = points.length - 2 - i; return quickly ? 45 : left < 3 ? slow[2 - left] : 90; });
    const whole = gaps.slice(0, -3).reduce((sum, gap) => sum + gap, 0), fit = quickly ? 1 : Math.min(1, 1000 / Math.max(1, whole)), starts = [0];
    gaps.forEach((gap, i) => starts.push(starts[i] + (i < gaps.length - 3 ? gap * fit : gap)));
    return this.effect(starts.at(-1) + each, {
      heavy: true, end: gone,
      move: (t, ms) => new Map(points.map((point, i) => {
        const at = clamp((ms - starts[i]) / each), side = this.stones.get(point)?.color === 1 ? 1 : -1;
        return [point, { lift: 0.5 * ease.rise(Math.min(1, at * 1.8)), dx: this.cell * 0.7 * at * at, dy: side * this.cell * 2.2 * at ** 2.2, alpha: 1 - clamp((at - 0.72) / 0.28) }];
      })),
    });
  }
  /** Another game: what lies there is swept from the board, White's to one side and Black's to the other. */
  wipe() {
    const all = [...this.stones].filter(([point]) => typeof point === "number").map(([point, stone]) => { const side = stone.color === 1 ? 1 : -1, row = Math.floor(point / 15); return { point, side, wait: (side > 0 ? 14 - row : row) * 9 }; }), gone = () => { for (const { point } of all) this.stones.delete(point); this.#still = null; };
    this.marks.last = -1;
    if (calm.matches) return this.effect(150, { move: (t) => new Map(all.map(({ point }) => [point, { alpha: 1 - t }])), end: gone });
    return this.effect(620, { heavy: true, end: () => { gone(); this.gilded = null; }, move: (t, ms) => new Map(all.map(({ point, side, wait }) => { const at = clamp((ms - wait) / 480), row = Math.floor(point / 15), far = (side > 0 ? 15.2 - row : row + 1.2) * this.cell; return [point, { lift: 0.12 * Math.min(1, at * 4), dy: side * far * at ** 1.9, alpha: 1 - clamp((at - 0.82) / 0.18) }]; })) });
  }
  /** Many stones back at once. */
  async bring(moves, colorOf, length = 200) {
    moves.forEach((point, turn) => { if (!this.stones.has(point)) this.stones.set(point, { color: colorOf(turn), turn, fresh: true }); });
    this.marks.last = -1; // told once they are all there
    this.#still = null;
    const fresh = [...this.stones].filter(([, stone]) => stone.fresh).map(([point, stone]) => { delete stone.fresh; return point; });
    // One after the other, quickly, so that the eye can follow them.
    const gap = fresh.length > 1 ? Math.min(60, 700 / fresh.length) : 0;
    await this.effect(length + gap * fresh.length, { move: (t, ms) => new Map(fresh.map((point, i) => { const each = clamp((ms - i * gap) / length); return [point, { alpha: each, lift: 0.2 * (1 - ease.rise(each)) }]; })) });
    if (this.marks.last < 0 && this.stones.has(moves.at(-1))) this.mark({ last: moves.at(-1) });
  }
  /** The ring that says where it turned, drawn as with a brush. */
  ring(point, hold) {
    this.mark({ ring: point, ringPart: 0, hold, ghost: hold >= 0 ? point : -1 });
    return this.effect(400, { tick: (t) => { this.marks.ringPart = ease.slide(t); }, end: () => { this.marks.ringPart = 1; } });
  }
  unring() {
    const point = this.marks.ring, [x, y] = this.place(Math.max(0, point));
    this.mark({ ring: -1 });
    if (point >= 0) this.#rings(x, y, 2, this.#ink("turned")[0], 1.2);
    this.pulse(600);
  }
  /** Won back: the ring turns to gold and the seal comes down on it. */
  async seal(point, solved = false, stays = false) { // solved: a tick instead of the way back, and it goes once it was seen, unless it stays
    const { cell } = this;
    this.mark({ ring: point, ringPart: 0 });
    await this.effect(350, { tick: (t) => { this.marks.ringPart = t; this.marks.ringGold = t; }, end: () => { this.marks.ringPart = 1; this.marks.ringGold = 1; } });
    const [x, y] = this.place(point);
    await this.effect(130, { over: (b, t) => drawSeal(b, x, y, cell * 1.05 * mix(1.9, 1, ease.fall(t)), clamp(t * 2), solved) });
    if (solved && !stays) {
      this.shake(4); this.#rings(x, y, 2, "#ffd970", 1.6); this.#dust(x, y, 16, 1.6);
      await this.effect(620, { over: (b) => drawSeal(b, x, y, cell * 1.05, 1, true) });
      await this.effect(240, { over: (b, t) => drawSeal(b, x, y - cell * 0.5 * ease.slide(t), cell * 1.05 * mix(1, 0.8, t), 1 - t, true) });
      return;
    }
    this.marks.seal = point; this.marks.sealAt = null; this.marks.sealed = 0; this.marks.ticked = solved;
    this.shake(4);
    this.#rings(x, y, 2, "#ffd970", 1.6);
    this.#dust(x, y, 16, 1.6);
    await this.wait(520);
    // It goes to rest in the corner, so that the five is seen whole.
    const corner = [this.across - cell * 1.15, this.across - cell * 1.15];
    await this.effect(380, { tick: (t) => { const e = ease.slide(t); this.marks.sealAt = [mix(x, corner[0], e), mix(y, corner[1], e)]; }, end: () => { this.marks.sealAt = corner; this.marks.sealed = this.across; this.mark({ ring: -1 }); } });
  }
  /** Not there: the stone being aimed is shaken a little, from side to side. */
  refuse(point = -1) { void this.effect(240, { name: "refuse", ...(point >= 0 ? { move: (t) => new Map([[point, { dx: Math.sin(t * Math.PI * 4) * 2.4 * (1 - t) }]]) } : {}), aim: (t) => ({ dx: Math.sin(t * Math.PI * 4) * 3 * (1 - t) }) }); }
  press() { void this.effect(160, { name: "press", aim: (t) => ({ scale: 1 - 0.06 * Math.sin(t * Math.PI) }) }); }

  // ————— Drawing

  #ink(name) { const four = INKS[name]; return this.night ? four.slice(2) : four.slice(0, 2); }
  draw() {
    if (this.#asked || !this.across) return;
    this.#asked = true;
    requestAnimationFrame((now) => { this.#asked = false; this.#frame(now); });
  }
  get #breathing() { const { dots, hold, aim } = this.marks; return !calm.matches && (this.marks.bands.some(({ ink }) => ink === "danger") || dots.length > 0 || hold >= 0 || aim?.breathe); }

  #frame(now) {
    now = Math.max(now, performance.now());
    if (this.#clock && this.#effects.length && now - this.#clock < 200) this.#slow += now - this.#clock > 22 ? 1 : this.#slow > 0 ? -0.1 : 0;
    if (this.#slow > 12) this.#lean = true;
    this.#clock = now;
    const over = [];
    const moved = new Map(), under = [], above = [];
    let shake = [0, 0], aimed = {}, top = -1;
    for (const each of this.#effects) {
      const ms = now - each.start, t = clamp(ms / each.length);
      if (ms < 0) continue;
      if (t >= 1) { over.push(each); each.end?.(); if (each.tick) each.tick(1); continue; }
      each.tick?.(t, ms);
      if (each.move) for (const [point, how] of each.move(t, ms)) moved.set(point, { ...moved.get(point), ...how });
      if (each.shake) shake = each.shake(t);
      if (each.aim) aimed = { ...aimed, ...each.aim(t) };
      if (each.under) under.push([each.under, t]);
      if (each.over) above.push([each.over, t]);
      if (each.top !== undefined) top = each.top;
    }
    this.#effects = this.#effects.filter((each) => !over.includes(each));
    this.#paint(now, moved, under, above, shake, aimed, top);
    for (const each of over) each.done();
    if (this.#effects.length || this.#breathing) this.draw(); else this.#clock = 0;
  }

  #paint(now, moved, under, above, shake, aimed, top) {
    const { canvas, dpr, cell, across, marks } = this, b = this.#brush;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.clearRect(0, 0, canvas.width, canvas.height);
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.translate(PAD + shake[0], PAD + shake[1]);
    if (this.#base) b.drawImage(this.#base, -PAD, -PAD, canvas.width / dpr, canvas.height / dpr);
    for (const [paint, t] of under) { b.save(); b.beginPath(); b.rect(0, 0, across, across); b.clip(); paint(b, t); b.restore(); }
    const breath = calm.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now / 420);

    if (marks.aim && !marks.aim.no) { // the lines of the point that is aimed at
      const [x, y] = this.place(marks.aim.point);
      b.fillStyle = this.night ? "rgba(255,226,170,.30)" : "rgba(255,250,232,.5)";
      const thick = Math.max(2, cell * 0.12);
      b.fillRect(this.#line(0), y - thick / 2, cell * 14, thick); b.fillRect(x - thick / 2, this.#line(0), thick, cell * 14);
    }

    this.#under(b, breath);
    // The stones: as one picture while they rest, one by one while any moves.
    if (moved.size === 0) {
      if (!this.#still) {
        this.#still = new OffscreenCanvas(canvas.width, canvas.height);
        const s = this.#still.getContext("2d");
        s.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
        this.#stonesOn(s, moved, -1);
      }
      b.drawImage(this.#still, -PAD, -PAD, canvas.width / dpr, canvas.height / dpr);
    } else this.#stonesOn(b, moved, top);

    if (this.dark > 0 || this.dim > 0) { // the light that draws in
      b.save();
      b.beginPath(); b.roundRect(0, 0, across, across + EDGE, 4); b.clip();
      const rgb = this.night ? "7,3,2" : "42,20,8";
      if (this.dark > 0) {
        const least = this.night ? 0.34 : 0.24, light = b.createRadialGradient(...this.focus, across * 0.2, ...this.focus, across * 0.85);
        light.addColorStop(0, `rgba(${rgb},0)`); light.addColorStop(0.35, `rgba(${rgb},${least * 0.45 * this.dark})`); light.addColorStop(1, `rgba(${rgb},${least * this.dark})`);
        b.fillStyle = light; b.fillRect(0, 0, across, across + EDGE);
      }
      if (this.dim > 0) { b.fillStyle = `rgba(${rgb},${0.34 * this.dim})`; b.fillRect(0, 0, across, across + EDGE); }
      b.restore();
    }
    this.#marksOn(b, breath, aimed);
    for (const [paint, t] of above) { b.save(); paint(b, t); b.restore(); }
  }

  #stonesOn(b, moved, top) {
    const { cell, dpr } = this, { shade } = this.#baked, long = this.night ? 1.7 : 1;
    const each = [...this.stones].sort(([a], [z]) => (a === top) - (z === top) || (moved.get(a)?.lift > 0) - (moved.get(z)?.lift > 0));
    for (const [point] of each) { // shadows first: none falls on a stone
      const { dx = 0, dy = 0, lift = 0, alpha = point === this.marks.ghost ? 0.25 : 1 } = moved.get(point) ?? {}, [x, y] = this.place(point), away = Math.max(0, lift) * cell;
      const image = shade[lift > 0.3 ? 2 : lift > 0.05 ? 1 : 0], wide = image.width / dpr;
      b.globalAlpha = (this.night ? 0.62 : 0.44) * alpha * (1 - Math.min(0.55, Math.max(0, lift)));
      b.drawImage(image, x + dx + cell * 0.07 * long + away * 0.75 - wide / 2, y + dy + cell * 0.1 * long + away * 1.0 - wide / 2, wide, wide);
      if (lift <= 0.05) { b.globalAlpha *= 0.5; const soft = shade[1]; b.drawImage(soft, x + dx + cell * 0.16 * long - wide / 2, y + dy + cell * 0.2 * long - wide / 2, wide, wide); }
    }
    b.globalAlpha = 1;
    for (const [point, stone] of each) {
      const how = { ...(point === this.marks.ghost ? { alpha: 0.36 } : {}), ...moved.get(point) }, [x, y] = this.place(point);
      this.#stoneOn(b, x + (how.dx ?? 0), y + (how.dy ?? 0) - Math.max(0, how.lift ?? 0) * cell * 0.35, point, stone, how);
    }
    b.globalAlpha = 1;
  }
  #stoneOn(b, x, y, point, stone, { lift = 0, alpha = 1, squash = 1, gold = this.gilded?.has(point) ? 1 : 0, scale = 1 }) {
    const { dpr, cell } = this, image = this.#baked[stone.color === 1 ? "black" : "white"][kindOf(point)];
    let wide = this.#baked.size / dpr * (1 + lift) * scale;
    b.globalAlpha = alpha;
    if (lift === 0 && squash === 1 && scale === 1) { x = Math.round((x + PAD) * dpr) / dpr - PAD; y = Math.round((y + PAD) * dpr) / dpr - PAD; if (this.#baked.size % 2) { x += 0.5 / dpr; y += 0.5 / dpr; } }
    const high = wide * squash; wide *= 2 - squash;
    b.drawImage(image, x - wide / 2, y - high / 2, wide, high);
    if (gold > 0) {
      const r = cell * 0.47 * (1 + lift), light = b.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x, y, r);
      light.addColorStop(0, "#fffbe0"); light.addColorStop(0.22, "#ffe594"); light.addColorStop(0.58, "#f0b030"); light.addColorStop(0.88, "#a9640f"); light.addColorStop(1, "#d8952c");
      b.globalAlpha = alpha * gold;
      b.fillStyle = light; b.beginPath(); b.arc(x, y, r, 0, 7); b.fill();
      b.globalAlpha = alpha;
    }
    if (this.marks.numbers && stone.turn >= 0) this.#numberOn(b, x, y, stone, gold);
  }
  #numberOn(b, x, y, { color, turn }, gold = 0) {
    b.fillStyle = color === 1 && !gold ? "#f7ecd8" : "#33200f"; b.font = `600 ${this.cell * (turn > 98 ? 0.36 : 0.43)}px system-ui, sans-serif`; b.textAlign = "center"; b.textBaseline = "alphabetic";
    const told = String(turn + 1), { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = b.measureText(told);
    b.fillText(told, x, y + (up - down) / 2);
  }
  /** How it would have gone: stones that never lay there, thinner than those that did, in the order of their numbers. */
  #afterOn(b) {
    const { cell, marks: { after, numbers } } = this, now = performance.now();
    after.points.forEach((point, i) => {
      const part = calm.matches ? 1 : clamp((now - after.since - i * 420) / 260), color = (after.turn + i) % 2 === 0 ? 1 : 2;
      if (part < 1) this.draw();
      if (part <= 0) return;
      const [x, y] = this.place(point);
      this.#stoneOn(b, x, y, point, { color, turn: -1 }, { alpha: part * (color === 1 ? 0.66 : 0.8), scale: mix(0.8, 1, ease.back(part)), gold: 0 });
      b.globalAlpha = part;
      this.#numberOn(b, x, y, { color, turn: numbers ? after.turn + i : i });
      if (i === (after.newest ? after.points.length - 1 : 0)) this.#twice(b, "turned", (p) => p.arc(x, y, cell * 0.5, 0, 7), Math.max(1.8, cell * 0.08));
      b.globalAlpha = 1;
    });
  }

  /** A line of two layers: a dark edge and a bright heart, to be read on wood, on black and on white. */
  /** A cord of red lacquer: its shadow, its body, and the light along it. */
  #cord(b, path, wide, breath) {
    b.lineCap = "round"; b.lineJoin = "round";
    for (const [color, much, dx] of [["rgba(48,8,0,.55)", wide + 3, 1], [this.night ? "#c8371a" : "#a92a14", wide + 0.8, 0], [`rgba(${this.night ? "255,120,72" : "226,84,48"},${0.75 + 0.25 * breath})`, wide * 0.6, -0.4], ["rgba(255,226,196,.7)", Math.max(0.7, wide * 0.16), -wide * 0.2]]) { b.save(); b.translate(dx, dx); b.strokeStyle = color; b.lineWidth = much; b.beginPath(); path(b); b.stroke(); b.restore(); }
  }
  #twice(b, ink, path, wide = Math.max(2, this.cell * 0.09), dash) {
    const [heart, edge] = this.#ink(ink);
    b.lineCap = "round"; b.lineJoin = "round";
    if (dash) b.setLineDash(dash);
    for (const [color, more] of [[edge, 3], [heart, 0]]) { b.strokeStyle = color; b.lineWidth = wide + more; b.beginPath(); path(b); b.stroke(); }
    b.setLineDash([]);
  }
  /** What lies on the wood beneath the stones, so that no line runs over one. */
  #under(b, breath) {
    const { cell, marks } = this;
    if (marks.hold >= 0) this.#halo(b, marks.hold, this.#ink("turned")[0], 0.9 + 0.5 * breath, 1.4);
    for (const { point, size = 1, gold } of marks.dots) { this.#halo(b, point, gold ? (this.night ? "#ffe27a" : "#ff7d0a") : this.made === "jade" ? "#fff6cf" : this.night ? "#eaffa0" : "#5fae2e", (this.night ? 1 : 0.95) + 0.5 * breath, 1.5 * size); this.#halo(b, point, gold ? "#fff3b8" : "#f6ffd0", 1.3 + 0.5 * breath, 0.7 * size); }
    // One band around a whole row, so that it stays clear where stones stand close.
    for (const { points, ink, strong = 1 } of marks.bands) {
      if (points.some((point) => this.stones.get(point)?.down === false)) continue; // told once the stone lies there
      let from = this.place(Math.min(...points)), to = this.place(Math.max(...points));
      const beat = this.beat ?? 0, angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
      if (ink === "danger" && this.grown?.all.has(String(points))) { const { from: made, part } = this.grown, at = this.place(made); if (!part) continue; from = from.map((each, i) => mix(at[i], each, part)); to = to.map((each, i) => mix(at[i], each, part)); }
      const r = cell * (0.53 + 0.16 * beat);
      if (beat > 0 && ink === "danger") { b.save(); b.globalAlpha = 0.5 * beat; b.strokeStyle = this.#ink(ink)[0]; b.lineWidth = cell * 0.2; b.lineCap = "round"; b.filter = "none"; b.beginPath(); b.arc(...from, r, angle + Math.PI / 2, angle + Math.PI * 1.5); b.arc(...to, r, angle - Math.PI / 2, angle + Math.PI / 2); b.closePath(); b.stroke(); b.restore(); }
      if (ink === "danger") { b.save(); b.shadowColor = this.night ? `rgba(255,84,34,${0.5 + 0.45 * breath})` : `rgba(214,52,18,${0.45 + 0.45 * breath})`; b.shadowBlur = cell * 0.62 * this.dpr; b.fillStyle = this.night ? `rgba(255,70,30,${0.3 + 0.16 * breath})` : `rgba(222,60,26,${0.22 + 0.16 * breath})`; b.beginPath(); b.arc(...from, r, angle + Math.PI / 2, angle + Math.PI * 1.5); b.arc(...to, r, angle - Math.PI / 2, angle + Math.PI / 2); b.closePath(); b.fill(); b.restore(); }
      b.globalAlpha = strong;
      const round = (p) => { p.arc(...from, r, angle + Math.PI / 2, angle + Math.PI * 1.5); p.arc(...to, r, angle - Math.PI / 2, angle + Math.PI / 2); p.closePath(); };
      if (ink === "danger") this.#cord(b, round, Math.max(2.8, cell * 0.12), breath);
      else this.#twice(b, ink, round, Math.max(2.2, cell * (ink === "danger" ? 0.075 : 0.06)), ink === "here" ? [cell * 0.2, cell * 0.26] : undefined);
      b.globalAlpha = 1;
    }
    if (marks.line) { // around the five, not through them, growing from where it was made
      const { points, ink, part = 1 } = marks.line, from = this.place(points[0]), end = this.place(points.at(-1)), to = [mix(from[0], end[0], part), mix(from[1], end[1], part)];
      const angle = Math.atan2(end[1] - from[1], end[0] - from[0]), r = cell * 0.56;
      if (part > 0) this.#twice(b, ink, (p) => { p.arc(...from, r, angle + Math.PI / 2, angle + Math.PI * 1.5); p.arc(...to, r, angle - Math.PI / 2, angle + Math.PI / 2); p.closePath(); }, ink === "gold" ? Math.max(3, cell * 0.13) : Math.max(this.night ? 2 : 3, cell * (this.night ? 0.09 : 0.13)));
    }
  }
  #marksOn(b, breath, aimed) {
    const { cell, marks } = this;
    // Each stone of a row that threatens is ringed too: a slanting row is half hidden by its neighbours.
    for (const { points, ink } of marks.bands) if (!points.some((point) => this.stones.get(point)?.down === false)) for (const point of points) {
      if (ink === "danger" && this.grown?.all.has(String(points)) && this.#apart(point, this.grown.from) > this.grown.part * 5) continue;
      const [x, y] = this.place(point), [heart, edge] = this.#ink(ink), r = cell * 0.4;
      if (ink === "here") b.setLineDash([r * 0.6, r * 0.447]);
      if (ink === "three") { b.globalAlpha = 0.9; b.strokeStyle = edge; b.lineWidth = Math.max(2, cell * 0.09); b.beginPath(); b.arc(x, y, r, 0, 7); b.stroke(); b.strokeStyle = heart; b.lineWidth = Math.max(1, cell * 0.045); b.beginPath(); b.arc(x, y, r, 0, 7); b.stroke(); b.globalAlpha = 1; continue; }
      b.strokeStyle = edge; b.lineWidth = Math.max(2.6, cell * 0.13); b.beginPath(); b.arc(x, y, r, 0, 7); b.stroke();
      b.strokeStyle = heart; b.lineWidth = Math.max(1.5, cell * 0.075); b.beginPath(); b.arc(x, y, r, 0, 7); b.stroke();
      b.setLineDash([]);
    }
    if (marks.last >= 0 && this.stones.get(marks.last)?.down !== false && this.stones.has(marks.last) && !marks.numbers && !marks.line) {
      const [x, y] = this.place(marks.last);
      b.fillStyle = this.stones.get(marks.last).color === 1 ? "#fff3d6" : "#3a2415";
      b.beginPath(); b.arc(x, y, Math.max(2.2, cell * 0.12), 0, 7); b.fill();
    }
    for (const point of marks.barred) {
      const [x, y] = this.place(point), r = cell * 0.17;
      this.#twice(b, "danger", (p) => { p.moveTo(x - r, y - r); p.lineTo(x + r, y + r); p.moveTo(x + r, y - r); p.lineTo(x - r, y + r); }, Math.max(1.6, cell * 0.07));
    }
    for (const { point, size = 1, gold } of marks.dots) {
      const [x, y] = this.place(point), r = cell * (0.27 + 0.05 * breath) * Math.min(size, 1.25), ink = gold ? "gold" : "here";
      this.#twice(b, ink, (p) => p.arc(x, y, r, 0, 7), Math.max(2.2, cell * 0.09));
      b.fillStyle = this.#ink(ink)[1]; b.beginPath(); b.arc(x, y, Math.max(1.8, cell * 0.07), 0, 7); b.fill();
    }
    if (marks.ring >= 0) {
      const [x, y] = this.place(marks.ring), part = marks.ringPart ?? 1, ink = marks.ringGold > 0.5 ? "gold" : "turned";
      const won = ink === "gold";
      for (const r of won ? [0.5, 0.64] : [0.53]) this.#twice(b, ink, (p) => p.arc(x, y, cell * r, -2, -2 + Math.PI * 2 * part), won ? Math.max(1.8, cell * 0.07) : Math.max(1.3, cell * 0.045), won ? undefined : [cell * 0.16, cell * 0.17]);
    }
    if (marks.seal >= 0) { const grown = marks.sealed ? this.across / marks.sealed : 1, [x, y] = marks.sealAt?.map((v) => v * grown) ?? this.place(marks.seal); drawSeal(b, x, y, cell * 1.05, 1, marks.ticked); }
    if (marks.hold >= 0 && !marks.after) {
      const [x, y] = this.place(marks.hold), r = cell * (0.4 + 0.035 * breath);
      this.#twice(b, "turned", (p) => p.arc(x, y, r, 0, Math.PI * 2), Math.max(2.6, cell * 0.12));
      b.fillStyle = this.#ink("turned")[1]; b.beginPath(); b.arc(x, y, cell * 0.13 + 1.2, 0, 7); b.fill();
      b.fillStyle = this.#ink("turned")[0]; b.beginPath(); b.arc(x, y, cell * 0.13, 0, 7); b.fill();
    }
    if (marks.after) this.#afterOn(b);
    if (marks.cross >= 0) { const [x, y] = this.place(marks.cross), r = cell * 0.3; this.#twice(b, "danger", (p) => { p.moveTo(x - r, y - r); p.lineTo(x + r, y + r); p.moveTo(x + r, y - r); p.lineTo(x - r, y + r); }, cell * 0.12); }
    if (marks.aim && !marks.aim.no) {
      const { point, color, since } = marks.aim, [x, y] = this.place(point), grown = calm.matches ? 1 : mix(0.7, 1, ease.back(clamp((performance.now() - since) / 90)));
      this.#stoneOn(b, x + (aimed.dx ?? 0), y, point, { color, turn: -1 }, { alpha: color === 1 ? (this.night ? 0.74 : 0.62) : 0.78, scale: grown * (aimed.scale ?? 1), gold: 0 });
      b.globalAlpha = 0.8; b.strokeStyle = color === 1 ? "#fff3d6" : "#4a2f17"; b.lineWidth = 1.2; b.beginPath(); b.arc(x + (aimed.dx ?? 0), y, cell * 0.47 * grown, 0, 7); b.stroke(); b.globalAlpha = 1;
      if (grown < 1) this.draw();
    }
  }
  /** Takes the gold and the seal away, for another game. */
  clean(gold = false) { if (!gold) this.gilded = null; this.beat = 0; Object.assign(this.marks, { seal: -1, ringGold: 0, ring: -1, hold: -1, ghost: -1, line: null, after: null }); this.#still = null; this.draw(); }

  /** What is around a point, twice as large, for the glass above a finger. */
  glass(brush, point, wide) {
    const { dpr } = this, [x, y] = this.place(point), part = wide / 2;
    brush.drawImage(this.canvas, (x + PAD - part / 2) * dpr, (y + PAD - part / 2) * dpr, part * dpr, part * dpr, 0, 0, brush.canvas.width, brush.canvas.height);
  }
}

/** The seal of a game won back: a round of gold leaf, with a way back in it. */
export function drawSeal(b, x, y, r, alpha = 1, solved = false) {
  b.save(); b.translate(x, y); b.rotate(-0.12); b.globalAlpha = alpha;
  const leaf = b.createLinearGradient(-r, -r, r, r);
  leaf.addColorStop(0, "#ffeaa6"); leaf.addColorStop(0.45, "#e9b13c"); leaf.addColorStop(1, "#a86b12");
  b.fillStyle = leaf; b.strokeStyle = "#5a3a08"; b.lineWidth = Math.max(1, r * 0.07);
  b.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, far = r * (1 + 0.025 * Math.sin(i * 5.3) + 0.018 * Math.sin(i * 2.1)); b.lineTo(Math.cos(a) * far, Math.sin(a) * far); } b.closePath(); b.fill(); b.stroke();
  b.lineWidth = r * 0.045; b.strokeStyle = "rgba(90,58,8,.6)"; b.beginPath(); b.arc(0, 0, r * 0.8, 0, 7); b.stroke();
  b.strokeStyle = "#4a2f07"; b.lineWidth = r * 0.17; b.lineCap = "round"; b.lineJoin = "round";
  if (solved) { b.beginPath(); b.moveTo(-r * 0.38, r * 0.02); b.lineTo(-r * 0.1, r * 0.32); b.lineTo(r * 0.42, -r * 0.32); b.stroke(); b.restore(); return; }
  b.beginPath(); b.arc(0, 0.04 * r, r * 0.4, -0.6, Math.PI * 1.25); b.stroke();
  const a = -0.6, tx = Math.cos(a) * r * 0.4, ty = Math.sin(a) * r * 0.4 + 0.04 * r;
  b.beginPath(); b.moveTo(tx - r * 0.3, ty - r * 0.02); b.lineTo(tx + r * 0.02, ty + r * 0.0); b.lineTo(tx + r * 0.05, ty - r * 0.32); b.stroke();
  b.restore();
}

/** How the small pictures are drawn: not on the graphics card, where each of a sheet full of them is a layer of its own. */
export const FLAT = { willReadFrequently: true };
/** A game as a small picture: every stone, and the one that decided it. */
export function thumb(canvas, moves, colorOf, turned = -1, night = false, look = thumb.look, made = thumb.made, grain = null) {
  const wide = canvas.clientWidth || 64, dpr = Math.min(3, devicePixelRatio || 1), b = canvas.getContext("2d", FLAT), cell = wide / 15.2;
  canvas.width = canvas.height = Math.round(wide * dpr);
  b.scale(dpr, dpr);
  const light = b.createLinearGradient(0, 0, wide, wide);
  const [from, to] = (BOARDS[look] ?? BOARDS.kaya).small; light.addColorStop(0, from); light.addColorStop(1, to);
  b.fillStyle = light; b.fillRect(0, 0, wide, wide);
  if (grain) { b.globalAlpha = 0.85; b.drawImage(grain, 0, 0, wide, wide); b.globalAlpha = 1; }
  if (night) { b.fillStyle = "rgba(60,26,6,.36)"; b.fillRect(0, 0, wide, wide); }
  b.fillStyle = "rgba(66,38,14,.35)";
  for (let i = 0; i < SIZE; i++) { b.fillRect((i + 0.6) * cell, cell * 0.6, 0.6, cell * 14); b.fillRect(cell * 0.6, (i + 0.6) * cell, cell * 14, 0.6); }
  const tones = made in STONES && made !== "shell" ? ["black", "white"].map((color) => `rgb(${STONES[made][color].base.map((c) => Math.round(255 * Math.min(1, c * (color === "black" ? 1.25 : 1)))).join(" ")})`) : ["#211a18", "#fdf6e6"];
  moves.forEach((point, turn) => {
    const x = (point % SIZE + 0.6) * cell, y = ((point / SIZE | 0) + 0.6) * cell, black = colorOf(turn) === 1;
    b.fillStyle = "rgba(50,22,4,.35)"; b.beginPath(); b.arc(x + cell * 0.12, y + cell * 0.16, cell * 0.47, 0, 7); b.fill();
    b.fillStyle = tones[black ? 0 : 1]; b.beginPath(); b.arc(x, y, cell * 0.47, 0, 7); b.fill();
    if (turn === turned) { b.strokeStyle = "#0c3d41"; b.lineWidth = 3.2; b.beginPath(); b.arc(x, y, cell * 0.62, 0, 7); b.stroke(); b.strokeStyle = "#7fe3e6"; b.lineWidth = 1.6; b.stroke(); }
  });
}
export { POINTS };
