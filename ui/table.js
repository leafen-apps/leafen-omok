// The screen one plays on: the board with a hand over it, the two seats, the
// line of words and the keys. Games of every kind are played on it.
import { Board, EDGE, PAD } from "./board.js";
import { WHITE } from "./rules.js";
import { sound } from "./sound.js";

const $ = (id) => document.getElementById(id);
const el = (name, given = {}, ...inside) => { const made = Object.assign(document.createElement(name), given); made.append(...inside); return made; };
export { $, el };
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Each sentence as a piece of its own, so that a line ends with one where it can. */
export const sentences = (text) => !text ? [] : text.split(/(?<=[.!?。！？।؟])\s+/u).flatMap((each, i) => [...(i ? [" "] : []), el("span", { className: "one", textContent: each })]);

export class Table {
  #hand = null; #mouse = false; #aimed = 0; #still = null; #shadeAt = "";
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
    if (said?.no) { board.mark({ aim: null, cross: said.cross ? point : -1 }); this.held = false; this.#key(); return; }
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
      if (point < 0 || this.board.stones.has(point)) return;
      this.aim(point);
      if (this.aimPoint !== point || !this.may) return;
      const again = this.held === point;
      if (this.sure && !again || this.onAim(point, false)?.again && !again) { this.held = point; return; }
      this.put();
      return;
    }
    this.canvas.setPointerCapture?.(event.pointerId);
    if (point === -2) { this.board.refuse(); return; }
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
    if (!hand || event.pointerType === "mouse") return;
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
    if (why && document.body.classList.contains("ended")) { why.replaceChildren(...sentences(text)); why.hidden = !text; }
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
    box.querySelector(".dots").replaceChildren(...(dots ? stepDots(dots) : []));
    box.classList.toggle("plainly", !face && !seal);
    const round = box.querySelector(".face");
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
    shade.style.opacity = Math.min(1, dark * (this.board.night ? 0.62 : 0.45) + dim * 0.3);
    shade.hidden = dark === 0 && dim === 0;
    document.body.classList.toggle("dusk", dark > 0.45); // what is written turns light as the room does

  }
  /** The whole room takes the light on as someone wins. */
  glory() { const light = $("glory"); if (calm.matches) return; light.classList.remove("on"); void light.offsetWidth; light.classList.add("on"); }
  /** The word of a win stands large on the board, clear of the five, and then takes its place. */
  proclaim(points) {
    const plate = $("words").firstElementChild;
    if (calm.matches || $("words").dataset.tone !== "cheer" || !plate.textContent) return;
    const { across } = this.board, stage = $("stage").getBoundingClientRect(), low = points.reduce((sum, [, y]) => sum + y, 0) / points.length > across * 0.5, wide = document.body.classList.contains("wide");
    for (const each of plate.getAnimations()) each.cancel();
    plate.style.animation = "none";
    const own = plate.getBoundingClientRect(), size = Math.min(3, across * (wide ? 0.46 : 0.62) / own.width), dx = stage.left + across / 2 - (own.left + own.width / 2), dy = stage.top + across * (low ? 0.17 : 0.83) - (own.top + own.height / 2);
    const there = (scale) => `translate(${dx}px, ${dy}px) scale(${scale})`;
    plate.style.transformOrigin = "50% 50%";
    plate.animate([{ transform: there(size * 1.35), opacity: 0, easing: "cubic-bezier(.3, 0, .3, 1)" }, { transform: there(size * 0.97), opacity: 1, offset: 0.1 }, { transform: there(size), offset: 0.16 }, { transform: there(size), offset: 0.66, easing: "cubic-bezier(.6, 0, .2, 1)" }, { transform: "none" }], { duration: 1500, delay: 170, fill: "backwards" });
  }
  /** Lays the screen out for its size. */
  async layout(night) {
    const wide = widen();
    const stage = $("stage");
    const across = wide ? Math.floor(Math.min(innerHeight * 0.9, innerWidth - 320 - 72, 900))
      : Math.floor(Math.min(innerWidth - 8, innerHeight - (innerHeight < 700 ? 252 : 336), 720));
    stage.style.width = `${across}px`; stage.style.height = `${across + EDGE}px`;
    document.documentElement.style.setProperty("--board", `${across}px`);
    document.documentElement.style.setProperty("--sit", `${wide ? Math.min(380, Math.max(130, innerHeight * 0.385)) : Math.min(188, Math.max(78, innerHeight - across - (innerHeight < 700 ? 188 : 212)))}px`);
    const far = document.getElementById("far"), band = wide ? 0 : stage.offsetTop;
    if (!wide) { // the room behind: the far edge of its table a little above where the board begins
      const across2 = Math.max(innerWidth, band * 1.02), edge = across2 * 0.5;
      Object.assign(far.style, { height: `${band + 26}px`, left: "", width: "", backgroundSize: `${across2}px auto`, backgroundPosition: `50% ${Math.min(0, band - 26 - edge)}px` });
      document.documentElement.style.setProperty("--lx", `${(innerWidth - across2) / 2 + across2 * 0.086}px`); document.documentElement.style.setProperty("--ly", `${Math.min(0, band - 26 - edge) + across2 * 0.366}px`);
    } else {
      const left = stage.offsetLeft + across + 14, room = innerWidth - left, high = stage.offsetTop + 44 + Number.parseFloat(document.documentElement.style.getPropertyValue("--sit")) + 6, edge = high - Math.max(46, Number.parseFloat(document.documentElement.style.getPropertyValue("--sit")) * 0.2), size = Math.max(room * 1.05, edge / 0.293);
      Object.assign(far.style, { height: `${high + 70}px`, left: `${left}px`, width: `${room}px`, backgroundSize: `${size}px auto`, backgroundPosition: `${Math.min(0, room * 0.42 - size * 0.32)}px ${edge - size * 0.293}px` });
    }
    await this.board.layout(across, night);
  }
}

/** Whether there is room for a column beside the board; the page is told. */
export function widen() {
  const wide = innerWidth > innerHeight && innerWidth >= 760;
  document.body.classList.toggle("wide", wide);
  return wide;
}
/** Three stones for the three steps of one the computer plays as; the ones reached are filled. */
export const stepDots = (step) => Array.from({ length: 3 }, (_, i) => el("i", { className: i <= step % 3 ? "full" : "" }));
export const whoOf = (step) => ["bori", "sol", "haneul"][Math.floor(step / 3)];

/** Who sits across: painted to the elbows, at rest, thinking, glad or sorry. */
export class Face {
  #until = 0; #timer; #now = "plain"; #rest = "plain";
  constructor(box, who) {
    this.who = who;
    this.box = box;
    this.images = Object.fromEntries(["plain", "blink", "think", "down", "wow", "glad", "sorry"].map((look) => [look, el("img", { src: `./art/bust-${who}-${look}.webp`, alt: "", className: look, draggable: false, decoding: "sync" })]));
    box.append(...Object.values(this.images));
    this.#show("plain", true);
    const blink = () => {
      if (!box.isConnected || box.firstChild !== this.images.plain) return;
      if (this.#now === "plain" && !calm.matches) { box.classList.add("blinks"); setTimeout(() => box.classList.remove("blinks"), 120); }
      setTimeout(blink, 2800 + Math.random() * 3200);
    };
    setTimeout(blink, 1800);
  }
  /** Towards the board, as a stone is put. */
  lean() { if (!calm.matches) this.box.animate([{ translate: "0 0" }, { translate: "0 6px", scale: 1.04, offset: 0.32 }, { translate: "0 0" }], { duration: 360, easing: "cubic-bezier(.3, .7, .3, 1)" }); }
  shiver() { if (!calm.matches) this.box.animate([{ translate: "0 0" }, { translate: "-3px 0" }, { translate: "3px 0" }, { translate: "-2px 0" }, { translate: "0 0" }], { duration: 300, delay: 60 }); }
  /** A bow, as one does across a board once it is over. */
  bow() { if (!calm.matches) this.box.animate([{ translate: "0 0", rotate: "0deg" }, { translate: "0 7px", rotate: "-5deg", offset: 0.35 }, { translate: "0 7px", rotate: "-5deg", offset: 0.6 }, { translate: "0 0", rotate: "0deg" }], { duration: 1100, easing: "ease-in-out" }); }
  #show(look, quiet) {
    if (this.#now === look && !quiet) return;
    this.#now = look;
    if (quiet || calm.matches) { this.box.dataset.look = look; return; }
    // Down a little, changed at the bottom of it, up past where it was, and at rest: never two faces at once.
    clearTimeout(this.changing);
    const image = this.images[look];
    void (image.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => { clearTimeout(this.changing); if (this.#now === look) this.changing = setTimeout(() => { this.box.dataset.look = look; }, 70); }); // never before the new one is there to be shown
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
    if (ms < 1e6) this.#timer = setTimeout(() => this.#show(this.#rest), ms);
  }
}
