// The screen one plays on: the board with a hand over it, the two seats, the
// line of words and the keys. Games of every kind are played on it.
import { Board, EDGE, HELD, PAD } from "./board.js";
import { WHITE } from "./rules.js";
import { sound } from "./sound.js";
import { whoOf } from "./foes.js";

const $ = (id) => document.getElementById(id);
const el = (name, given = {}, ...inside) => { const made = Object.assign(document.createElement(name), given); made.append(...inside); return made; };
export { $, el };
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Each sentence as a piece of its own, so that a line ends with one where it can. */
export const sentences = (text) => !text ? [] : text.split(/(?<=[.!?。！？।؟])\s+/u).flatMap((each, i) => [...(i ? [" "] : []), el("span", { className: "one", textContent: each })]);

export class Table {
  #hand = null; #mouse = false; #aimed = 0; #still = null; #shadeAt = ""; #press = -1;
  constructor() {
    this.canvas = $("board");
    this.board = new Board(this.canvas);
    this.glass = $("glass");
    this.color = 1;
    this.may = false;         // whether a stone may be put now
    this.aiming = false;      // whether one may be aimed
    this.sure = false;        // a mouse, too, aims first and puts with a second press
    this.only = false;        // a finger puts with the key alone
    this.once = false;        // one press is enough, as its person set it
    this.onPlace = () => {};
    this.onAim = () => null;  // answers { no, words } for a point that can't be taken, { again } for one to press twice
    this.onSkip = null;
    this.free = () => true;
    this.board.onShade = (dark, dim) => this.#shade(dark, dim);
    const { canvas } = this;
    canvas.addEventListener("pointerdown", (event) => this.#down(event));
    canvas.addEventListener("pointermove", (event) => this.#move(event));
    canvas.addEventListener("pointerup", (event) => this.#up(event));
    canvas.addEventListener("pointercancel", () => { this.#hand = null; this.glass.hidden = true; });
    canvas.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse" && this.hovering && !this.held) this.aim(-1); });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    $("put").addEventListener("click", () => this.put());
  }

  // ————— The hand
  get aimPoint() { return this.board.marks.aim?.point ?? -1; }

  /** Aims at a point, or at none with -1. */
  aim(point, { hover = false } = {}) {
    const { board } = this, was = board.marks.aim;
    this.hovering = hover; // a mouse that leaves takes only its own aim along, not a finger's
    if (point === -1 || !this.aiming) { if (was || board.marks.cross >= 0) board.mark({ aim: null, cross: -1 }); this.held = false; this.#key(); this.onAim(-1, hover); return; }
    if (was?.point === point) return;
    const said = this.onAim(point, hover);
    if (said?.no) { if (!hover) sound.not(); board.mark({ aim: null, cross: said.cross ? point : -1 }); this.held = false; this.#key(); return; }
    board.mark({ aim: { point, color: this.color, since: performance.now() }, cross: -1 });
    this.#aimed = performance.now();
    this.#key();
    if (!hover) sound.aim();
  }
  #key() {
    const ready = this.may && this.aimPoint >= 0, key = $("put");
    document.body.classList.toggle("once", !!this.once && !this.only);
    key.disabled = !ready;
    clearTimeout(this.nudge);
    key.classList.remove("nudge");
    if (ready && this.teach) this.nudge = setTimeout(() => key.classList.add("nudge"), 1600);
  }
  /** Puts the aimed stone. */
  put() {
    const point = this.aimPoint;
    if (!this.may || point < 0) return;
    this.held = false;
    this.board.mark({ aim: null });
    this.#key();
    this.onPlace(point);
  }
  ready(may, color = this.color) {
    if (color !== this.color && this.board.marks.aim) this.board.mark({ aim: { ...this.board.marks.aim, color } });
    this.color = color;
    this.may = may;
    if (!this.aiming) this.aim(-1);
    this.#key();
  }

  #nearest(event, up = 0) { // a stone's place goes to the nearest free point beside it
    const point = this.board.pointAt(event.clientX, event.clientY - up);
    if (point < 0 || !this.board.stones.has(point)) return point;
    if (event.type === "pointerdown") { const box = this.canvas.getBoundingClientRect(), [px, py] = this.board.place(point); if (Math.hypot(px - event.clientX + box.left + PAD, py - event.clientY + up + box.top + PAD) < this.board.cell * 0.34) return -2; } // the stone itself was pressed, not a place beside it
    if (this.once && !this.only) return -2; // where one press is enough, only a free point takes it
    let best = -1, least = 1.45;
    const box = this.canvas.getBoundingClientRect(), x = event.clientX - box.left - PAD, y = event.clientY - box.top - PAD;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = point % 15 + dx, ny = Math.floor(point / 15) + dy, at = ny * 15 + nx;
      if (nx < 0 || ny < 0 || nx > 14 || ny > 14 || this.board.stones.has(at)) continue;
      const [px, py] = this.board.place(at), far = Math.hypot(px - x, py - y) / this.board.cell;
      if (far < least) { least = far; best = at; }
    }
    return best === -1 ? -2 : best;
  }
  #down(event) {
    if (event.button) return;
    if (this.onSkip) { this.onSkip(); return; }
    if (!this.aiming) { this.onIdle?.(); return; }
    event.preventDefault();
    const point = event.pointerType === "mouse" ? this.board.pointAt(event.clientX, event.clientY) : this.#nearest(event);
    if (event.pointerType === "mouse") {
      if (this.board.stones.has(point)) { this.board.refuse(point); sound.aim(); return; } // taken: the stone there says so itself
      if (point < 0) return;
      this.aim(point);
      if (this.aimPoint !== point || !this.may) return;
      const again = this.held === point;
      if (this.sure && !again || this.onAim(point, false)?.again && !again) { this.held = point; return; }
      this.#press = point; // it is put as the button comes up on the same point: whoever slips off may think again
      return;
    }
    this.canvas.setPointerCapture?.(event.pointerId);
    if (point === -2) { this.aim(-1); this.board.refuse(this.board.pointAt(event.clientX, event.clientY)); sound.aim(); return; }
    const now = performance.now(), same = point >= 0 && point === this.aimPoint;
    this.#hand = { point, same, since: now, x: event.clientX, y: event.clientY, moved: false, early: now - this.#aimed < 350 };
    if (!same) this.aim(point);
    clearTimeout(this.#still);
    this.#still = setTimeout(() => { if (this.#hand) { this.#hand.long = true; this.#lens(event.clientX, event.clientY); } }, same ? 260 : 130);
  }
  #move(event) {
    if (event.pointerType === "mouse") {
      if (!this.aiming || this.onSkip) return;
      const point = this.board.pointAt(event.clientX, event.clientY);
      if (this.held !== false && this.held !== undefined && this.held !== point) this.held = false;
      this.aim(point >= 0 && !this.board.stones.has(point) ? point : -1, { hover: true });
      return;
    }
    const hand = this.#hand;
    if (!hand) return;
    if (Math.hypot(event.clientX - hand.x, event.clientY - hand.y) > 7) hand.moved = true;
    if (!hand.moved) return;
    const point = this.#nearest(event);
    if (point >= 0 && point !== this.aimPoint) this.aim(point); else if (point === -1) this.aim(-1);
    this.#lens(event.clientX, event.clientY);
  }
  #up(event) {
    const hand = this.#hand;
    this.#hand = null;
    clearTimeout(this.#still);
    this.glass.hidden = true;
    const press = this.#press;
    this.#press = -1;
    if (event.pointerType === "mouse") { if (press >= 0 && !this.onSkip && this.aimPoint === press && this.board.pointAt(event.clientX, event.clientY) === press) this.put(); return; }
    if (!hand) return;
    if (this.once && this.may && this.aimPoint >= 0 && !hand.moved && !hand.long && !this.only && !this.onAim(this.aimPoint, false)?.again) return this.put();
    if (!hand.same || hand.moved || hand.long || !this.may) return;
    if (this.only || hand.early) { this.board.press(); return; }
    this.put();
  }
  #lens(x, y) {
    if (this.aimPoint < 0) { this.glass.hidden = true; return; }
    const wide = 112, box = this.canvas.getBoundingClientRect(), dpr = this.board.dpr;
    this.glass.hidden = false;
    if (this.glass.width !== wide * dpr) this.glass.width = this.glass.height = wide * dpr;
    const above = y - 70 - wide / 2 > 4;
    this.glass.style.translate = `${Math.min(innerWidth - wide - 4, Math.max(4, x - wide / 2))}px ${above ? y - 70 - wide / 2 : y + 46}px`;
    requestAnimationFrame(() => { if (!this.glass.hidden && box) this.board.glass(this.glass.getContext("2d"), Math.max(0, this.aimPoint), wide); });
  }
  /** What a key does here, or false. */
  key(event) {
    const ways = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (ways && this.aiming) {
      const from = this.aimPoint >= 0 ? this.aimPoint : this.cursor ?? 112;
      let [x, y] = [from % 15, Math.floor(from / 15)];
      do { x += ways[0]; y += ways[1]; } while (x >= 0 && y >= 0 && x < 15 && y < 15 && this.board.stones.has(y * 15 + x));
      if (x >= 0 && y >= 0 && x < 15 && y < 15) { this.cursor = y * 15 + x; this.aim(this.cursor); }
      return true;
    }
    if ((event.key === "Enter" || event.key === " ") && this.aimPoint >= 0 && this.may && !event.target.closest("button, input, select, a")) {
      const point = this.aimPoint;
      if (this.onAim(point, false)?.again && this.held !== point) { this.held = point; return true; }
      this.put();
      return true;
    }
    return false;
  }

  // ————— Words, seats and light
  /** Says a line; one that is less than what is said is left. */
  say(text, tone = "") {
    const line = $("words");
    if (line.dataset.text === text && line.dataset.tone === tone) return;
    line.dataset.text = text; line.dataset.tone = tone;
    const why = document.querySelector("#after .why");
    if (why && document.body.classList.contains("ended")) { why.replaceChildren(...sentences(text)); why.hidden = !text; this.onWhy?.(); }
    line.firstElementChild.replaceChildren(...sentences(text));
    line.classList.remove("new"); void line.offsetWidth; if (text) line.classList.add("new");
    line.firstElementChild.style.fontSize = "";
    line.style.removeProperty("--cheer");
    if (tone === "cheer") { const plate = line.firstElementChild, room = document.body.classList.contains("wide") ? 312 : line.clientWidth - 12; if (plate.offsetWidth > room) line.style.setProperty("--cheer", Math.max(0.45, (room - 40) / (plate.offsetWidth - 40)).toFixed(3)); }
    for (let size = document.body.classList.contains("wide") ? 0 : 15; size > 11.5 && line.firstElementChild.scrollHeight > line.clientHeight + 2; size -= 0.5) line.firstElementChild.style.fontSize = `${size}px`;
  }
  /** seat: "them" or "me"; { face, name, color, note, seal } */
  seat(which, { face, name, color, note = "", dots, seal }) {
    const box = $(which);
    box.querySelector(".name").textContent = name;
    box.querySelector(".note").textContent = note;
    box.querySelector(".stone").dataset.color = color === WHITE ? "white" : color ? "black" : "none";
    box.querySelector(".dots").replaceChildren(...(Array.isArray(dots) ? dots : dots ? stepDots(dots) : []));
    box.classList.toggle("plainly", !face && !seal);
    const round = box.querySelector(".face");
    if (which === "them" && face && this.face && this.face.who !== face && !calm.matches && document.body.dataset.screen === "play" && !document.body.classList.contains("arriving")) { // one gets up, another sits down
      const old = round.cloneNode(true); Object.assign(old.style, { position: "absolute", left: `${round.offsetLeft}px`, top: `${round.offsetTop}px`, pointerEvents: "none" });
      round.after(old);
      old.animate([{ translate: "0 0", opacity: 1 }, { translate: "0 34px", opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" }).finished.finally(() => old.remove());
      round.animate([{ translate: "0 34px", opacity: 0 }, { translate: "0 -3px", opacity: 1, offset: 0.7 }, { translate: "0 0", opacity: 1 }], { duration: 340, delay: 200, easing: "ease-out", fill: "backwards" });
    }
    round.replaceChildren();
    round.classList.toggle("bust", !!face);
    if (which === "them") document.body.classList.toggle("across", !!face);
    this[which === "them" ? "face" : "mine"] = face ? new Face(round, face) : null;
    if (!face) round.append(el("span", { className: "seal" }, seal || el("i", { className: `own ${color === WHITE ? "white" : color ? "black" : "none"}` })));
  }
  turn(which, { thinking = false } = {}) {
    for (const each of ["them", "me"]) $(each).classList.toggle("turn", each === which);
    $("them").classList.toggle("thinking", thinking && which === "them");
  }
  #shade(dark, dim) {
    const key = `${dark.toFixed(2)} ${dim.toFixed(2)}`, shade = $("shade");
    if (key === this.#shadeAt) return;
    this.#shadeAt = key;
    sound.mood(Math.min(1, dark) * 0.7);
    shade.style.opacity = Math.min(1, dark * (this.board.night ? 0.62 : 0.45) + dim * 0.3);
    shade.hidden = dark === 0 && dim === 0;
    document.body.classList.toggle("dusk", dark > 0.45); // what is written turns light as the room does

  }
  /** One of what may still be lost goes out. */
  lose() {
    const each = [...document.querySelectorAll("#me .life.full")].at(-1);
    if (!each) return;
    const gone = () => each.classList.remove("full");
    if (calm.matches) gone(); else each.animate([{ scale: 1 }, { scale: 2.1, filter: "brightness(1.7)", offset: 0.3 }, { scale: 0.4, opacity: 0.2 }], { duration: 620, easing: "ease-in-out" }).finished.then(gone, gone);
  }
  /** The whole room takes the light on as someone wins. */
  glory() { const light = $("glory"); if (calm.matches) return; light.classList.remove("on"); void light.offsetWidth; light.classList.add("on"); }
  /** The word of a win stands large on the board, clear of the five, and then takes its place. */
  proclaim(points) {
    const plate = $("words").firstElementChild;
    if (calm.matches || $("words").dataset.tone !== "cheer" || !plate.textContent) return;
    const { across } = this.board, stage = $("stage").getBoundingClientRect(), middle = points.reduce((sum, [, y]) => sum + y, 0) / points.length, wide = document.body.classList.contains("wide");
    for (const each of plate.getAnimations()) each.cancel();
    plate.style.animation = "none";
    const own = plate.getBoundingClientRect(), size = Math.min(3, across * (wide ? 0.46 : 0.62) / own.width), dx = stage.left + across / 2 - (own.left + own.width / 2), dy = stage.top + across * this.#clear(middle / across) - (own.top + own.height / 2);
    const zoom = plate.currentCSSZoom ?? (wide ? Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--large")) || 1 : 1); // what is written on large screens is drawn larger, and so would its way be
    const there = (scale) => `translate(${dx / zoom}px, ${dy / zoom}px) scale(${scale})`;
    plate.style.transformOrigin = "50% 50%";
    const high = "drop-shadow(0 26px 16px rgb(40 14 0 / .3))", low = "drop-shadow(0 3px 3px rgb(40 14 0 / .55))"; // a thing of wood that falls and lands
    plate.animate([{ transform: there(size * 1.3), opacity: 0, filter: high }, { transform: there(size * 1.27), opacity: 1, filter: high, offset: 0.03, easing: "cubic-bezier(.6, 0, .9, .6)" }, { transform: there(size), filter: low, offset: 0.13, easing: "ease-out" }, { transform: there(size * 0.965), filter: low, offset: 0.155, easing: "ease-out" }, { transform: there(size), filter: low, offset: 0.23 }, { transform: there(size), filter: low, offset: 0.66, easing: "cubic-bezier(.6, 0, .2, 1)" }, { transform: "none", filter: "none" }], { duration: 1500, delay: 170, fill: "backwards" });
    return 170 + 1500 * 0.13;
  }
  /** How far down the board the word of a win covers the fewest stones, and none of the five. */
  #clear(five) {
    const { board } = this, at = [...board.stones.keys()].map((point) => board.place(point).map((each) => each / board.across)).filter(([x]) => Math.abs(x - 0.5) < 0.36);
    const covers = (y) => at.filter((each) => Math.abs(each[1] - y) < 0.115).length + (Math.abs(five - y) < 0.28 ? 50 : 0) + Math.abs(0.17 - Math.min(y, 1 - y)) * 2;
    return Array.from({ length: 22 }, (_, i) => 0.08 + i * 0.04).sort((a, z) => covers(a) - covers(z))[0];
  }
  /** Lays the screen out for its size. */
  async layout(night) {
    const wide = widen();
    if (wide) { document.body.style.removeProperty("--sit"); document.body.classList.remove("tight", "crowds", "nears"); } // what gave way on a narrow screen needn't here
    const stage = $("stage");
    const across = wide ? Math.floor(Math.min(innerHeight * 0.9, innerWidth - (innerWidth < 760 ? 268 : 392) * big, 900 * big))
      : Math.floor(Math.min(innerWidth - 8, innerHeight - (innerHeight < 700 ? 252 : 336), 720));
    stage.style.width = `${across}px`; stage.style.height = `${across + EDGE}px`;
    document.documentElement.style.setProperty("--board", `${across}px`);
    document.documentElement.style.setProperty("--sit", `${wide ? Math.min(380, across / big * 0.42, Math.max(84, innerHeight / big - 548), Math.max(84, across / big + EDGE - (innerWidth <= 880 ? 300 : across < 560 ? 332 : 276))) : Math.min(188, Math.max(78, innerHeight - across - (innerHeight < 700 ? 188 : 212)))}px`);
    const far = document.getElementById("far"), band = wide ? 0 : stage.offsetTop;
    if (!wide) { // the room behind: the far edge of its table a little above where the board begins
      const across2 = Math.max(innerWidth, band * 1.02), edge = across2 * 0.5;
      Object.assign(far.style, { height: `${Math.min(edge, band - 26)}px`, left: "", width: "", backgroundSize: `${across2}px auto`, backgroundPosition: `50% ${Math.min(0, band - 26 - edge)}px` });
      document.documentElement.style.setProperty("--lx", `${(innerWidth - across2) / 2 + across2 * 0.086}px`); document.documentElement.style.setProperty("--ly", `${Math.min(0, band - 26 - edge) + across2 * 0.366}px`);
    } else {
      const left = stage.offsetLeft + across + 14, room = innerWidth - left, sit = Number.parseFloat(document.documentElement.style.getPropertyValue("--sit")) * big;
      const high = down($("play")) + 28 * big + sit + 6, edge = high - Math.max(46 * big, sit * 0.13), size = Math.max(room * 1.05, edge / 0.293);
      Object.assign($("sill").style, { top: `${high + 27 * big}px`, left: `${left - 8}px` });
      Object.assign(far.style, { height: `${edge}px`, left: `${left}px`, width: `${room}px`, backgroundSize: `${size}px auto`, backgroundPosition: `${Math.min(0, room * 0.42 - size * 0.32)}px ${edge - size * 0.293}px` });
    }
    await this.board.layout(across, night);
  }
}

/** How far down the page something lies, whatever moves it for now. */
const down = (box) => { let sum = 0; for (let each = box; each; each = each.offsetParent) sum += each.offsetTop; return sum; };

let big = 1;
/** How many of the screen's points go to one of a small picture's own. */
export const sharp = () => Math.min(3, (devicePixelRatio || 1) * big);

/** Whether there is room for a column beside the board; the page is told. */
export function widen() {
  const wide = innerWidth > innerHeight && (innerWidth >= 760 || innerHeight < 480 && innerWidth >= 540); // a phone on its side, too
  big = wide ? Math.max(1, Math.min(2.2, innerHeight / 840, innerWidth / 1440)) : 1; // on a large screen all of it is larger
  document.documentElement.style.setProperty("--large", String(big));
  document.body.classList.toggle("wide", wide);
  return wide;
}
/** Three stones for the three steps of one the computer plays as; the ones reached are filled. */
export const stepDots = (step) => Array.from({ length: 3 }, (_, i) => el("i", { className: i <= step % 3 ? "full" : "" }));
export { whoOf };

/** The lamp's light on a picture by night: warm on its side and dark on the other, cut to the very outline, and gone with the picture it lies on. */
function lampOn(image, look) {
  const light = el("canvas", { className: `lit ${look}` }), draw = () => {
    if (!image.naturalWidth) return;
    const { naturalWidth: w, naturalHeight: h } = image, b = light.getContext("2d");
    light.width = w; light.height = h; b.drawImage(image, 0, 0); b.globalCompositeOperation = "source-in";
    const falls = b.createLinearGradient(w * 0.08, h * 0.3, w * 0.94, h * 0.52);
    for (const [at, color] of [[0, "rgb(255 158 66 / .42)"], [0.3, "rgb(255 140 60 / .16)"], [0.55, "rgb(60 30 70 / .12)"], [1, "rgb(18 8 34 / .5)"]]) falls.addColorStop(at, color);
    b.fillStyle = falls; b.fillRect(0, 0, w, h);
  };
  if (image.complete) draw(); else image.addEventListener("load", draw, { once: true });
  return light;
}

/** Where the fingers are that put a stone, across each one's picture. */
const HANDS = { sol: 0.09, bori: 0.035, haneul: 0.11, danbi: 0.02, bau: 0.085, yeoul: 0.255, maru: 0.355 };
/** Who sits across: painted to the elbows, at rest, thinking, glad or sorry. */
export class Face {
  #until = 0; #timer; #now = "plain"; #rest = "plain";
  constructor(box, who) {
    this.who = who;
    this.box = box;
    this.blinks = 0;
    this.images = Object.fromEntries(["plain", "blink", "think", "down", "wow", "glad", "sorry", "lift", "reach"].map((look) => [look, el("img", { src: `./art/bust-${who}-${look}.webp`, alt: "", className: look, draggable: false, decoding: "sync" })]));
    box.append(...Object.values(this.images), ...Object.entries(this.images).map(([look, image]) => lampOn(image, look)));
    this.#show("plain", true);
    const blink = () => {
      if (!box.isConnected || box.firstChild !== this.images.plain) return;
      if (this.#now === "plain" && !calm.matches) {
        box.classList.add("blinks"); setTimeout(() => box.classList.remove("blinks"), 120);
        if (document.body.classList.contains("ended") && ++this.blinks % 3 === 0) setTimeout(() => { if (this.#now === "plain") this.feel("down", 1100); }, 500); // a look back at the board now and then
      }
      setTimeout(blink, 2800 + Math.random() * 3200);
    };
    setTimeout(blink, 1800);
    // Every now and then something small: a look down at the board, or the head to one side (not where a piece of the table hangs on it).
    const stirs = () => {
      if (!box.isConnected || box.firstChild !== this.images.plain) return;
      if (!calm.matches && !document.hidden && performance.now() > this.#until && !document.body.classList.contains("ending")) {
        if (this.#now === "plain" && (Math.random() < 0.5 || innerHeight <= 520)) this.feel("down", 1300);
        else { const way = Math.random() < 0.5 ? -1 : 1; box.animate([{ rotate: "0deg", easing: "ease-in-out" }, { rotate: `${1.3 * way}deg`, translate: `${2 * way}px 0`, offset: 0.24 }, { rotate: `${1.3 * way}deg`, translate: `${2 * way}px 0`, offset: 0.7, easing: "ease-in-out" }, { rotate: "0deg" }], { duration: 2600 }); }
      }
      setTimeout(stirs, 6000 + Math.random() * 4000);
    };
    setTimeout(stirs, 5000 + Math.random() * 3000);
  }
  /** Towards the board, as a stone is put. */
  lean() { if (!calm.matches) this.box.animate([{ translate: "0 0" }, { translate: "0 6px", scale: 1.04, offset: 0.32 }, { translate: "0 0" }], { duration: 360, easing: "cubic-bezier(.3, .7, .3, 1)" }); }
  /** Puts a stone: leans over the board with an arm out, and takes it back. Answers where the hand is, on the page. */
  reach() {
    const box = this.box.getBoundingClientRect(), wide = document.body.classList.contains("wide");
    if (calm.matches) return null;
    clearTimeout(this.#timer); clearTimeout(this.changing);
    // The hand rises, goes out and stays till the stone is down; then it comes back the same way.
    const look = this.images.reach.naturalWidth ? "reach" : "down", half = this.images.lift.naturalWidth ? "lift" : look, down = HELD + 300;
    this.#now = look; this.#wear(half); this.changing = setTimeout(() => this.#wear(look), 90); this.#until = performance.now() + down + 280;
    this.box.animate([{ translate: "0 0", easing: "cubic-bezier(.3, 0, .3, 1)" }, { translate: wide ? "-6px 5px" : "0 6px", scale: 1.035, offset: 0.16 }, { translate: wide ? "-6px 5px" : "0 6px", scale: 1.035, offset: 0.27 }, { translate: wide ? "-11px 8px" : "0 9px", scale: 1.045, offset: 0.4 }, { translate: wide ? "-9px 7px" : "0 8px", scale: 1.04, offset: 0.72, easing: "ease-in-out" }, { translate: "0 0" }], { duration: 900 });
    this.#timer = setTimeout(() => { this.#wear(half); this.#timer = setTimeout(() => { this.#now = this.#rest; this.#wear(this.#rest); }, half === look ? 0 : 120); }, down + 160);
    const across = Math.min(box.width, box.height), at = HANDS[this.who] ?? 0.1; // the picture stands in the middle of its box
    return { x: box.left + box.width / 2 + across * (at - 0.5), y: box.bottom + 6 };
  }
  shiver() { if (!calm.matches) this.box.animate([{ translate: "0 0" }, { translate: "-3px 0" }, { translate: "3px 0" }, { translate: "-2px 0" }, { translate: "0 0" }], { duration: 300, delay: 60 }); }
  /** A bow, as one does across a board once it is over. */
  bow() { if (!calm.matches) this.box.animate([{ translate: "0 0", rotate: "0deg" }, { translate: "0 7px", rotate: "-5deg", offset: 0.35 }, { translate: "0 7px", rotate: "-5deg", offset: 0.6 }, { translate: "0 0", rotate: "0deg" }], { duration: 1100, easing: "ease-in-out" }); }
  #wear(look) { this.box.dataset.look = look; }
  #show(look, quiet) {
    if (this.#now === look && !quiet) return;
    this.#now = look;
    if (quiet || calm.matches) { this.#wear(look); return; }
    // Down a little, changed at the bottom of it, up past where it was, and at rest: never two faces at once.
    clearTimeout(this.changing);
    const image = this.images[look];
    void (image.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => { if (this.#now !== look) return; clearTimeout(this.changing); this.changing = setTimeout(() => this.#wear(look), 70); }); // never before the new one is there to be shown
    this.box.animate([{ transform: "scale(1, 1)", easing: "ease-in" }, { transform: "scale(1.012, .965)", offset: 0.27, easing: "ease-out" }, { transform: "scale(.994, 1.026)", offset: 0.6, easing: "ease-in-out" }, { transform: "scale(1, 1)" }], { duration: 300 });
  }
  /** What it is while nothing happens: plain or think. What it feels stays its time first. */
  rest(look) { this.#rest = look; if (performance.now() > this.#until) this.#show(look); }
  /** Taken by surprise, and then what that leaves. */
  startle(look, ms) { this.feel("wow", 460); clearTimeout(this.#timer); this.#until = performance.now() + 460 + ms; this.#timer = setTimeout(() => this.feel(look, ms), 460); }
  feel(look, ms) {
    this.#show(look);
    this.#until = performance.now() + ms;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#show(ms < 1e6 ? this.#rest : "plain"), Math.min(ms, 3000)); // even a great joy settles
  }
}
