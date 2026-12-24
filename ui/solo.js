// A game against the computer: its turns, what is taught in the first ones,
// how it ends, and how one goes back to the move that decided it.
import { choose, lookBack, advise } from "./engine.js";
import { SURE, Sight, WINS, PAIR_UP, careless, decides, fourOf, fourWins, meant, stands, twofold, why } from "./signs.js";
import { BLACK, colorOf, forbidden, newGame, other, over, play, replay, takeBack, turnOf } from "./rules.js";
import { $, whoOf } from "./table.js";
import { sound } from "./sound.js";

const paces = { bori: 500, sol: 800, haneul: 1000 };
const nap = (ms) => new Promise((done) => setTimeout(done, ms));
let going = 0; // the game on the screen: what an earlier one still waits for is dropped

/** Runs a search a little in each frame, and not while something that matters moves. */
export async function think(work, { board, through = false, still = () => true, most = 4000 }) {
  const until = performance.now() + most;
  for (;;) {
    if (!still()) return undefined;
    if (through || !board.busy) {
      const from = performance.now();
      while (performance.now() - from < 7) {
        const { done, value } = work.next();
        if (done) return value;
      }
      if (performance.now() > until) return undefined;
    }
    await nap(9);
  }
}

export class Solo {
  constructor(app, table) { this.app = app; this.table = table; this.say = app.say; }

  /** slot main, chosen or back; saved is the game as the server keeps it. */
  async open(slot, saved, { fresh = false, guide = 0, kind } = {}) {
    this.token = ++going;
    document.body.classList.remove("ending");
    Object.assign(this, { slot, saved, guide, kind, ending: false, fours: 0, softened: false, warned: -1, told: "", shown: null });
    this.game = replay(saved.moves, saved.renju);
    this.me = saved.mine;
    this.n = slot === "main" ? this.app.player.solo : slot === "back" ? (this.app.backStage ?? 99) : 99;
    const { app, table } = this, { settings } = app;
    this.eased = slot === "main" && this.n >= 6 && this.n < 100 && (settings.losses ?? 0) >= 2;
    // full: the answers are shown. rings: what stands is. fours: a four alone, once.
    this.help = this.n < 3 ? "full" : this.n < 6 || this.eased ? "rings" : "fours";
    this.who = whoOf(saved.step);
    table.board.clean();
    table.board.clearMarks();
    table.board.mark({ numbers: !!app.settings.numbers });
    table.board.shade(0, 200);
    table.board.sink(0, 200);
    table.board.show(this.game.moves, colorOf);
    table.seat("them", { face: this.who, name: this.say(`name.${this.who}`), color: other(this.me), dots: this.n >= 3 ? saved.step : undefined });
    table.seat("me", { name: this.say("you"), color: this.me, seal: app.mark });
    table.only = slot === "back" && !app.settings.once;
    table.sure = false;
    table.teach = slot === "main" && this.n === 0;
    table.onPlace = (point) => this.place(point);
    table.onAim = (point, hover) => this.aimed(point, hover);
    table.onSkip = null;
    table.onIdle = null;
    this.keys();
    app.screen("play");
    if (over(this.game)) return this.end();
    if (slot === "back") void this.keep(); // it is there to go on with from its first moment
    if (fresh && slot === "main") {
      const line = this.n === 1 ? "learn.white" : this.n === 3 ? (app.eased ? "learn.fourthEased" : "learn.fourth") : this.n === 6 ? "learn.seventh" : this.eased ? "learn.eased" : "";
      if (line) { this.line(line); this.opening = performance.now() + 2600; if (this.n === 1) $("me").classList.add("hop"); }
    }
    this.turn();
  }
  live() { const token = this.token; return () => token === going; }
  leave() { document.body.classList.remove("ending"); going++; this.table.aiming = false; this.table.ready(false); this.table.onSkip = null; }
  line(key, tone, values) { this.told = key; this.table.say(key ? this.say(key, values) : "", tone); }
  known(what) { return this.n >= 100 || this.app.settings.learned?.[what]; }
  learn(what) { if (!this.known(what)) this.app.set({ learned: { [what]: true } }); }

  keys() {
    const { app, slot, n } = this, undo = slot !== "back" && (n >= 4 || this.known("undo"));
    this.canUndo = undo;
    const mine = this.game.moves.filter((_, turn) => colorOf(turn) === this.me).length;
    app.keys([
      undo && { id: "undo", icon: "undo", label: "undo", off: mine === 0 || this.ending, press: () => this.undo() },
      slot === "back" && { id: "restart", icon: "undo", label: "back.restart", off: this.game.moves.length <= this.saved.from, press: () => this.again(false) },
      slot === "back" && (app.backTries ?? 0) >= 2 && !this.helped && { id: "help", icon: "hand", label: "back.help", press: () => this.getHelp() },
      slot !== "back" && n >= 7 && { id: "more", icon: "more", label: "more", press: () => app.more([
        { label: settingFours(app) ? "more.foursOff" : "more.foursOn", press: () => { app.set({ fours: !settingFours(app) }); this.turn(); } },
        { label: app.settings.numbers ? "more.numbersOff" : "more.numbersOn", press: () => { app.set({ numbers: !app.settings.numbers }); this.table.board.mark({ numbers: !!app.settings.numbers }); this.table.board.show(this.game.moves, colorOf); this.turn(); } },
        { label: app.settings.once ? "more.onceOff" : "more.onceOn", press: () => app.set({ once: !app.settings.once }) },
        { label: "more.resign", sure: "more.resignSure", press: () => this.resign() },
      ]) },
    ].filter(Boolean));
  }

  // ————— One's own turn
  turn() {
    const { game, table } = this;
    if (over(game)) return this.end();
    this.keys();
    if (turnOf(game) !== this.me) return this.theirs();
    const sight = this.sight = new Sight(game), now = this.now = stands(sight, other(this.me));
    this.wins = sight.all(this.me, WINS);
    table.turn("me");
    table.face?.rest("plain");
    table.aiming = true;
    this.marks();
    table.ready(true, this.me);
    if (this.slot === "back" && game.moves.length === this.saved.from) table.board.mark({ hold: this.n < 7 || (this.app.backTries ?? 0) > 0 ? this.saved.hold ?? -1 : -1 }); // who knows the game looks for it alone first
    if (this.guide > 0) void this.lead();
    this.words();

  }
  /** Rings and points for what stands, as far as this game shows it. */
  marks() {
    const { now, help, table, game } = this, bands = [], dots = [], full = help === "full";
    const show = settingFours(this.app) || full;
    if (now.level >= 2 && show) for (const points of now.rows) bands.push({ points, ink: "danger" });
    if (now.level === 1 && help !== "fours" && !(full && this.wins.length)) {
      const mine = full && this.sight.find(this.me, SURE) >= 0; // one's own three, where that is the faster
      for (const points of (mine ? stands(this.sight, this.me) : now).rows) bands.push({ points, ink: mine ? "here" : "three" });
    }
    if (full && this.wins.length) { if (this.n === 0) dots.push(...this.wins.map((point) => ({ point, gold: true }))); }
    else if (full && now.level === 2) dots.push({ point: now.points[0] });
    else if (full && now.level === 1) {
      // One's own open four, or fours to the end, come before their three.
      this.faster = this.sight.find(this.me, SURE);
      const chain = this.faster < 0 ? fourWins(this.sight, this.me) : null;
      this.chain = chain !== null;
      this.shown ??= this.app.settings.chain ? -1 : 0; // the first four of the first such chain is shown; after that finding it is the game
      if (this.chain && (this.shown === 0 || this.shown === game.moves.length)) { if (!this.shown) this.app.set({ chain: true }); this.shown = game.moves.length; if (chain.length) dots.push({ point: chain[0], gold: true }); }
      if (this.faster >= 0) dots.push({ point: this.faster }); else if (!this.chain) now.points.forEach((point) => dots.push({ point }));
    }
    if (!dots.length && this.slot === "main" && this.n === 0 && game.moves.length === 0) dots.push({ point: 112, size: 1.5 });
    if (!dots.length) dots.push(...this.lesson());
    const barred = [];
    if (game.renju && this.me === BLACK) for (let p = 0; p < 225; p++) if (game.board[p] === 0 && forbidden(game.board, p)) barred.push(p);
    this.barred = barred;
    table.board.mark({ bands, dots, barred });
  }
  /** One new thing at a time, once what came before is known and nothing presses. */
  lesson() {
    this.teaching = "";
    if (this.slot !== "main" || this.now.level > 0 || this.wins.length || this.n >= 100) return [];
    const { sight, me } = this;
    if (this.n >= 2 && !this.known("extend")) {
      const sure = sight.all(me, SURE);
      if (sure.length) { this.teaching = "extend"; return sure.slice(0, 2).map((point) => ({ point, size: 0.8 })); }
    } else if (this.n >= 3 && !this.known("undo") && this.calmed) {
      this.teaching = "undo"; this.learn("undo"); this.app.settings.learned = { ...this.app.settings.learned, undo: true }; this.keys(); $("undo")?.classList.add("shine");
    } else if (this.n >= 4 && !this.known("pair")) {
      const two = [];
      for (let p = 0; p < 225; p++) if (sight.kind[me][p] === PAIR_UP && sight.may(p, me)) two.push(p);
      if (two.length) { this.teaching = "pair"; this.pair = two[0]; return [{ point: two[0] }]; }
    }
    return [];
  }
  words() {
    const { now, help, game, table } = this, full = help === "full", { moves } = game;
    if (this.slot === "back" && moves.length === this.saved.from) return this.line("back.begin", "turned");
    if (this.guide > 0) return this.line("back.follow");
    if (full && this.wins.length) return this.line(this.n === 0 ? "learn.win" : "learn.canWin", "gold");
    if (now.level === 3) return this.line(full ? (now.double ? "learn.twoFours" : "learn.openFour") : this.canUndo && this.n < 100 && this.slot === "main" ? "learn.openFourUndo" : "", "danger", {});
    if (full && now.level === 2) return this.line("learn.four", "danger");
    if (full && now.level === 1) return this.faster >= 0 ? this.line(this.n === 0 ? "learn.fasterFirst" : twofold(this.sight, this.faster, this.me) ? "learn.fasterTwo" : "learn.faster", "gold") : this.chain ? this.line("learn.chain", "gold") : this.line(now.points.length === 0 ? "learn.twoThrees" : now.double ? "learn.double" : "learn.three", "three");
    if (this.teaching) return this.line(`learn.${this.teaching}`);
    if (this.barred.length && !this.known("barred")) { this.learn("barred"); return this.line("learn.barred", "danger"); }
    if (this.slot === "main" && this.n === 0 && moves.length === 0) return this.line("learn.first");
    if (this.opening && performance.now() < this.opening) { const token = this.live(); setTimeout(() => { if (token() && this.told.startsWith("learn.")) this.words(); }, 2700); return; }
    this.line("");

  }
  aimed(point, hover) {
    if (point < 0) { if (this.warned >= 0) { this.warned = -1; if (this.now && !this.ending) this.words(); } return null; }
    const why = this.game.renju && this.me === BLACK ? forbidden(this.game.board, point) : "";
    if (why) { if (!hover || this.barred?.includes(point)) this.line(`barred.${why}`, "danger"); this.warned = point; return { no: true, cross: true }; }
    if (this.help === "full" && this.now?.level > 0 && turnOf(this.game) === this.me && !(this.now.level === 3 && !this.wins.length) && !(this.now.level === 1 && !this.now.points.length)) {
      const how = this.now.level === 2 && this.now.points.includes(point) ? 0 : careless(this.sight, point, this.me); // the one place that holds a four is never warned of
      if (how && !this.wins.includes(point)) {
        if (!hover) { this.line(how === 2 ? "learn.careFour" : "learn.careThree", "danger"); this.warned = point; }
        return { again: true };
      }
    }
    if (this.warned >= 0) { this.warned = -1; this.words(); }
    if (!hover && this.table.teach && this.game.moves.length < 2 && matchMedia("(pointer: coarse)").matches) this.line("learn.put");
    return null;
  }
  async lead() {
    const live = this.live(), at = this.game.moves.length, fours = fourWins(this.sight, this.me);
    if (fours && this.guide < 2) this.guide = 2; // led to the end of a win that is there
    const point = this.wins[0] ?? fours?.[0] ?? await think(advise(this.game), { board: this.table.board, still: live });
    if (!live() || point === undefined || this.game.moves.length !== at) return;
    this.table.board.mark({ dots: [{ point }] });
  }

  place(point) {
    const { game, table, sight, now, me } = this, { board } = table;
    if (this.ending || turnOf(game) !== me) return;
    if (this.help === "full" && careless(sight, point, me) && now.level > 0 && now.level < 3 && now.points.length > 0 && !(now.level === 2 && now.points.includes(point)) && !this.wins.includes(point) && this.warned !== point) { this.warned = point; table.aim(point); return; }
    const rows = decides(sight, point, me), met = now.level === 2 && now.points.includes(point), eased = now.level > 0;
    if (play(game, point)) { board.refuse(); return; }
    table.aiming = true;      // the next may be aimed while the other thinks
    table.ready(false, me);
    if (this.teaching === "pair" && point === this.pair) this.learn("pair");
    if (this.guide > 0) this.guide--;
    const after = new Sight(game), four = after.all(me, WINS);
    if (this.n >= 2 && four.length) this.learn("extend");
    this.relief = met && !four.length;
    this.calmed = eased && !after.all(other(me), SURE).length;
    if (board.marks.ring >= 0) board.unring();
    board.mark({ hold: -1 });
    board.mark({ dots: [], barred: [] });
    this.warned = -1;
    this.fours = four.length ? this.fours + 1 : 0;
    this.stone(point, me, { four, met, rows, fours: this.fours });
    const still = this.live();
    setTimeout(() => { if (!still() || game.five) return; if (four.length) table.face?.startle("plain", 100); else if (met) table.face?.startle("sorry", 900); else table.face?.feel("down", 420); }, 190);
    this.line("");
    this.turn();
  }

  /** A stone comes down with its weight: what it does to the light is told once it touches. */
  async stone(point, color, { four, met, rows, fours = 1 }) {
    const { table, game } = this, { board } = table, live = this.live(), mine = color === this.me;
    const five = game.five, alarm = settingFours(this.app) || this.help === "full";
    const left = !mine ? 0 : new Sight(game).all(other(color), WINS).length;
    await board.drop(point, color, game.moves.length - 1, { weight: four.length || five ? 2 : met ? 1 : 0, row: mine ? fours : 1, side: mine ? 1 : -1 });
    if (!live()) return;
    if (mine) { if (met && alarm) board.snap(board.marks.bands.filter(({ ink }) => ink === "danger").map(({ points }) => points), point, this.theirFours > 1); board.mark({ bands: [] }); }
    sound.stone(color === 2, four.length ? 1.15 : 1);
    if (five) { if (!mine) board.shade(0.9, 250); return; } // lost, the light stays low until the stones go back
    if (rows && alarm) { sound.decide(); void board.decide(rows, point, mine); }
    else if (four.length && (mine || alarm)) sound.four(mine ? fours - 1 : 0);
    if (mine) {
      if (four.length && !rows) void board.sweep(fourOf(game.board, four[0], color));
      if (met && !left) { sound.held(); board.shade(0, 520); table.face?.shiver(); }
    } else if (four.length && alarm) {
      const row = four.flatMap((win) => fourOf(game.board, win, color));
      board.shade(1, board.dark > 0 ? 200 : 350, [...new Set(row)]);
      board.pulse();
    } else board.shade(0, 300);
  }

  // ————— The computer's
  async theirs() {
    const { game, table, saved } = this, live = this.live(), at = game.moves.length, them = other(this.me);
    table.turn("them", { thinking: true });
    table.aiming = true;
    table.ready(false, this.me);
    if (table.aimPoint >= 0 && game.board[table.aimPoint]) table.aim(-1);
    const began = performance.now(), sight = new Sight(game), forced = sight.all(this.me, WINS);
    setTimeout(() => { if (live() && game.moves.length === at) table.face?.rest("think"); }, 120);
    const step = this.guide > 0 || this.helped ? Math.max(0, saved.step - 2) : saved.step;
    let point = await think(choose(game, step), { board: table.board, still: () => live() && game.moves.length === at });
    if (!live() || game.moves.length !== at) return;
    if (point === undefined) { const quick = choose(game, 4); let last; do last = quick.next(); while (!last.done); point = last.value; }
    // Time to breathe after a four was held, before the next stone.
    const pace = this.relief ? 1250 : forced.length === 1 ? 350 : at < 2 ? 420 : paces[this.who] * (0.85 + Math.random() * 0.3);
    await nap(Math.max(pace - (performance.now() - began), table.board.busy ? 260 : 60));
    if (!live() || game.moves.length !== at) return;
    const rows = decides(sight, point, them), met = forced.includes(point);
    play(game, point);
    if (table.aimPoint === point) table.aim(-1);
    const four = new Sight(game).all(them, WINS);
    this.theirFours = four.length ? (this.theirFours ?? 0) + 1 : 0;
    table.face?.rest("plain"); table.face?.lean();
    if (four.length) setTimeout(() => { if (live() && !game.five) table.face?.feel("glad", 1300); }, 420);
    void this.stone(point, them, { four, met, rows, fours: this.theirFours });
    if (!over(game)) this.keep();
    // The next stone may go down from the moment this one touches.
    await nap(four.length ? 180 : 140);
    if (live()) this.turn();
  }

  keep(more = {}) {
    Object.assign(this.saved, { moves: [...this.game.moves] }, more);
    return this.app.keep(this.slot, this.saved);
  }

  /** Back to when one was last to move; a stone just put and not yet answered only comes back. */
  undo() {
    const { game, me, table } = this;
    if (this.ending || !this.canUndo) return;
    const mine = game.moves.filter((_, turn) => colorOf(turn) === me).length;
    if (!mine) return;
    const answered = turnOf(game) === me;
    let many = answered ? 2 : 1;
    if (answered && this.now?.level === 3) many = this.farBack();
    const gone = [];
    for (let i = 0; i < many; i++) { gone.push(game.moves.at(-1)); takeBack(game); }
    going++; this.token = going;
    this.fours = 0; this.theirFours = 0; this.calmed = false;
    if (answered && !this.saved.undone) { this.keep({ undone: true }); this.table.seatNote?.(); } else this.keep();
    const board = table.board;
    board.clearMarks();
    table.aim(-1);
    void board.lift(gone, Math.min(500, 180 + 60 * (gone.length - 1)), 180).then(() => { board.mark({ last: game.moves.at(-1) ?? -1 }); });
    sound.aim();
    if (!stands(new Sight(game), other(me)).rows.length || new Sight(game).all(other(me), WINS).length === 0) board.shade(0, 300);
    this.turn();
    if (answered && this.n >= 3 && this.n < 1000 && !this.app.settings.learned?.practice) { this.learn("practice"); this.line("practice"); }
  }
  /** How many stones to where the win could still be held off, four pairs at most. */
  farBack() {
    const moves = [...this.game.moves], them = other(this.me);
    for (let pairs = 1; pairs <= 4 && moves.length - pairs * 2 >= 0; pairs++) {
      const sight = new Sight({ renju: this.game.renju, moves: moves.slice(0, moves.length - pairs * 2) });
      if (sight.all(them, WINS).length < 2 && stands(sight, them).level < 3 && !fourWins(sight, them)) return pairs * 2;
    }
    return Math.min(2, moves.length);
  }
  async resign() {
    this.ending = true;
    going++; this.token = going;
    this.table.aiming = false; this.table.ready(false);
    if (this.game.moves.length >= 5) await this.table.board.settle();
    await this.keep({ resigned: true });
    if (this.game.moves.length < 5) return this.app.home();
    this.app.lost(this);
    this.panel({ won: false, how: "resigned", found: null });
  }

  // ————— The end
  async end() {
    const { game, table, app, slot } = this, { board } = table, live = this.live();
    this.ending = true;
    this.keys();
    table.aiming = false; table.ready(false); table.turn("");
    board.mark({ bands: [], dots: [], barred: [] });
    const won = game.five && game.board[game.five[0]] === this.me, quick = app.player.solo >= 10 && app.player.solo < 100 || app.settings.ends >= 10;
    app.set({ ends: (app.settings.ends ?? 0) + 1 });

    // The end is told once its last stone is down.
    await nap(170);
    if (!live()) return;
    app.keys([{ id: "skip", icon: "next", label: "skip", press: () => table.onSkip?.() }]);
    let skipped = 0;
    const began = performance.now();
    document.body.classList.add("ending");
    table.onSkip = () => { if (performance.now() - began < 500) return; skipped++; board.hurry(); };
    const wait = async (ms) => { const until = performance.now() + ms, had = skipped; while (performance.now() < until && skipped === had && live()) await nap(16); };
    if (slot === "back" && !won) document.body.classList.remove("ending");
    if (!game.five) board.shade(0, 250);
    if (slot === "back" && !won) return this.lostAgain(live);
    const kept = this.keep();
    if (!game.five) { await board.settle(); if (live()) { table.onSkip = null; await kept; this.panel({ won: null, how: "full", found: null }); } return; }
    if (slot === "back") {
      table.face?.startle("sorry", 1e9);
      await board.win(game.five, quick, game.moves.at(-1), () => { this.line("end.back", "cheer"); sound.five(); });
      if (!live()) return;
      sound.seal();
      await board.seal(this.saved.moves[this.saved.from] ?? game.five[2]);
      await kept;
      if (!live()) return;
      table.onSkip = null;
      app.backTries = 0;
      this.line("back.won", "gold");
      return this.panel({ won: true, how: "back", found: null });
    }
    if (won) app.won(this); else app.lost(this);
    const showing = !won; // how the other lost is there to be looked at later
    // Looking back begins as the five is there, and goes on through its lines.
    const looking = think(lookBack(game), { board, through: !won, still: live, most: won ? 6000 : 9000 });
    void looking.then(async (found) => { if (found === undefined || !found) return; await kept; await app.settle(`c:${this.saved.id}`, found); });
    if (won) { table.face?.startle("sorry", 1e9); await board.win(game.five, quick, game.moves.at(-1), () => { this.line("end.won", "cheer"); sound.five(); }); }
    else { this.line("end.lost", "fell"); sound.lost(); table.face?.feel("glad", 1300); await board.lose(game.five, game.moves.at(-1)); table.face?.bow(); if (!quick) await wait(300); }
    if (!live()) return;
    let found;
    if (showing) {
      found = await Promise.race([looking, nap(1000).then(() => undefined)]);
      if (!live()) return;
      if (found) await this.rewind(found, { won, wait, first: !won && (app.settings.lost ?? 0) <= 3 && !["four", "five"].includes(found.kind) && game.moves.length - found.turn > 3 && game.moves.length - found.turn <= 9 });
      if (!live()) return;
    }
    table.onSkip = null;
    if (!won && !found) { board.sink(0, 300); board.shade(0, 300); }
    await Promise.race([kept, nap(1200)]);
    if (!live()) return;
    this.panel({ won, how: "five", found });
    if (!won && found === undefined) void looking.then((late) => { if (live() && late) this.panel({ won, how: "five", found: late, late: true }); });
  }

  /** The stones fly back to the move that decided it. */
  async rewind(found, { won, wait = nap, first = false }) {
    const { game, table } = this, { board } = table, live = this.live(), gone = game.moves.slice(found.turn + 1).reverse();
    this.found = found;
    board.mark({ line: null, last: -1 });
    board.gilded = null;
    board.sink(0, 700); board.shade(0, 650);
    await wait(560); // light first, then back in time
    if (!live()) return;
    sound.back();
    await board.lift(gone, 800);
    if (!live()) return;
    this.line(won ? "why.them" : why(this.game, found), "turned");
    this.meant(found);
    await board.ring(game.moves[found.turn], found.instead);
    if (first && live()) {
      await wait(700);
      await this.replayEnd(found, wait);
    }
  }
  meant(found) { this.table.board.mark({ bands: meant(this.game, found) }); }
  /** What came after it, one by one at an even pace; then back again. Only where it is short enough to follow. */
  async replayEnd(found, wait = nap) {
    const { game, table } = this, { board } = table, live = this.live(), { moves } = game;
    const said = $("words").dataset.text;
    this.line("why.then", "turned");
    board.mark({ ghost: -1, bands: [], hold: -1 });
    if (found.instead >= 0) await board.bring(moves.slice(0, found.turn + 1), colorOf);
    for (let turn = found.turn + 1; turn < moves.length; turn++) {
      if (!live()) return;
      await board.drop(moves[turn], colorOf(turn), turn, { weight: turn === moves.length - 1 ? 2 : 0 });
      sound.stone(colorOf(turn) === 2);
      await wait(130);
    }
    board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
    await wait(420);
    if (!live()) return;
    board.mark({ line: null });
    await board.lift(moves.slice(found.turn + 1).reverse(), 300, 200);
    if (live()) board.mark({ ring: moves[found.turn], ringPart: 1, hold: found.instead, ghost: found.instead >= 0 ? moves[found.turn] : -1 }), this.meant(found), table.say(said, "turned");
  }

  panel({ won, how, found, late = false }) {
    document.body.classList.remove("ending");
    const { app, slot, saved, game, table } = this, { say } = this, dots = this.n >= 2 && slot === "main" ? app.player.step : null;
    this.found = found ?? null;
    if (late && found) { table.board.show(game.moves.slice(0, found.turn + 1), colorOf); table.board.ring(game.moves[found.turn], found.instead); this.line(why(this.game, found), "turned"); this.meant(found); }
    const title = how === "back" ? say("end.back") : won === null ? say("end.draw") : won ? say("end.won") : how === "resigned" ? say("end.resigned") : say("end.lost");
    const again = won === false && found ? { label: "end.again", press: () => this.goBack(found) } : null;
    const next = { label: slot === "chosen" ? "end.same" : "end.next", press: () => app.next(slot, saved) };
    const risen = dots !== null && whoOf(dots) !== whoOf(saved.step) && dots > saved.step;
    const steps = dots !== null && !found && !app.settings.learned?.steps;
    if (steps) this.app.set({ learned: { steps: true } });
    app.panel({
      title, tone: how === "back" ? "turned" : won ? "gold" : "",
      won: won === true ? this.me : 0, dots, from: saved.step, undone: saved.undone && this.n >= 3 && slot === "main" ? say("practice") : "",
      why: found ? $("words").dataset.text : how === "back" ? say("back.seal") : risen ? say("end.stronger", { name: say(`name.${whoOf(dots)}`) }) : steps ? say("learn.steps") : won ? say("end.moves", { count: game.moves.length }) : "",
      main: again ?? next, side: [again && next,
        found && (app.settings.lost ?? 0) > 3 && this.n < 8 && { label: "end.after", press: () => this.watch() },
        { label: "end.home", press: () => app.home() }].filter(Boolean),
      thumb: won && (this.n >= 4 || slot === "chosen") && how !== "back" ? { moves: game.moves, press: () => this.lookAtTheirs() } : null,
      strip: how !== "back" && (this.n >= 8 || slot === "chosen") ? { length: game.moves.length, at: found ? found.turn + 1 : game.moves.length, turned: found?.turn ?? -1, move: (to) => this.show(to) } : null,
    });
  }
  show(to) {
    const { board } = this.table, { moves, five } = this.game;
    board.gilded = null;
    board.mark({ ring: -1, hold: -1, line: null, bands: [] });
    board.show(moves.slice(0, to), colorOf);
    if (this.found && to === this.found.turn + 1) board.mark({ ring: moves[this.found.turn], ringPart: 1, hold: this.found.instead, ghost: this.found.instead >= 0 ? moves[this.found.turn] : -1 }), this.meant(this.found);
    if (to === moves.length && five) board.mark({ line: { points: five, ink: board.night || true ? "ivory" : "", part: 1 } });
  }
  async watch() { this.app.closePanel(); this.table.onSkip = () => this.table.board.hurry(); await this.replayEnd(this.found); this.table.onSkip = null; this.panel({ won: false, how: "five", found: this.found }); }
  async lookAtTheirs() {
    const live = this.live(), found = this.found ?? await think(lookBack(this.game), { board: this.table.board, still: live, most: 6000 });
    if (!live() || !found) return;
    this.app.closePanel();
    this.table.board.clean();
    await this.rewind(found, { won: true });
    if (live()) this.panel({ won: true, how: "five", found });
  }

  /** Goes on from before the move that decided it. */
  async goBack(found) {
    const { app, saved } = this;
    app.backTries = 0;
    app.backStage = this.slot === "main" ? this.n : 99;
    await app.goBack({ step: saved.step, mine: this.me, renju: saved.renju, moves: this.game.moves, of: `c:${saved.id}`, turn: found.turn, instead: found.instead, why: found.kind, first: this.n < 3 && this.slot === "main" });
  }
  async lostAgain(live) {
    const { app, table, game, saved } = this, { board } = table;
    app.backTries = (app.backTries ?? 0) + 1;
    board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
    sound.lost(); table.face?.feel("glad", 1100);
    await nap(500);
    if (!live()) return;
    await this.again(true);

  }
  /** The same place once more. */
  async again(lost) {
    const { game, saved, table } = this, { board } = table, gone = game.moves.slice(saved.from).reverse();
    going++; this.token = going;
    const live = this.live();
    this.ending = true;
    table.onSkip = null;
    table.aiming = false; table.ready(false);
    board.clearMarks(); board.shade(0, 200); board.sink(0, 300);
    sound.back();
    await board.lift(gone, lost ? 600 : 400, 200);
    if (!live()) return;
    while (game.moves.length > saved.from) takeBack(game);
    this.ending = false;
    this.guide = this.guided ?? 0;
    this.fours = 0;
    board.mark({ last: game.moves.at(-1) ?? -1 });
    this.turn();
    if (lost) this.line("back.retry", "turned");
  }
  getHelp() { this.helped = true; this.guide = this.guided = 3; this.again(false); }
}
const settingFours = (app) => app.settings.fours !== false;

