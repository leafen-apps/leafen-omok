// The lessons and the collection of problems, at one's own pace. The other side
// answers as well as it can, so that a way is only a win if it is one; a way
// that leads nowhere is gone back on, as often as it takes.
import { recall, remember } from "./leafen.js";
import { run } from "./today.js";
import { FOURS, PLAIN, SURE, Sight, THREES, WINS, byFours, choose } from "./engine.js";
import { LESSONS, answersTo, movesOf } from "./lessons.js";
import { LINES } from "./problems.js";
import { colorOf, forbidden, over, play, replay, takeBack, turnOf, winnerOf } from "./rules.js";
import { among, fourOf, read, stands } from "./signs.js";
import { think } from "./solo.js";
import { sound } from "./sound.js";
import { answer, wayOn } from "./tutor.js";

const nap = (ms) => new Promise((done) => setTimeout(done, ms));
/** The kinds: where the numbers of each begin among all, and who sits across. */
const KINDS = { f: { first: 0, who: "yeoul" }, t: { first: 250, who: "danbi" }, h: { first: 400, who: "bau" }, b: { first: 500, who: "maru" } };
const problems = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));
for (const line of LINES.trim().split("\n")) { const [what, moves, holds] = line.split(" "); problems[what[0]].push({ kind: what[0], hard: Number(what[1]), moves, holds: holds ? read(holds) : null }); }
export const many = Object.values(problems).reduce((sum, list) => sum + list.length, 0), lessonsMany = LESSONS.length;

export function make(app) {
  const { say, table, el, button } = app;
  let going = 0;
  const book = {
    saved: { step: 9 }, me: 1, done: { problem: new Set(), lesson: new Set() }, waits: [],
    async load() {
      const kept = await recall("done"); // what was solved while cut off is sent with the next one
      if (kept) { for (const kind of ["problem", "lesson"]) for (const number of kept[kind] ?? []) book.done[kind].add(number); book.waits = kept.waits ?? []; }
      try { const now = await run("done"); for (const kind of ["problem", "lesson"]) for (const number of now[kind]) book.done[kind].add(number); } catch { /* what is known here will do */ }
      void book.send();
    },
    async did(kind, number) {
      if (book.done[kind].has(number)) return;
      book.done[kind].add(number);
      if (app.state?.done) app.state.done = { ...app.state.done, [kind]: book.done[kind].size };
      book.waits.push([kind, number]);
      await book.send();
    },
    async send() {
      const { waits } = book, keep = () => remember("done", { problem: [...book.done.problem], lesson: [...book.done.lesson], waits: book.waits });
      void keep();
      for (const kind of ["problem", "lesson"]) {
        const numbers = waits.filter(([each]) => each === kind).map(([, number]) => number).slice(0, 100);
        if (!numbers.length) continue;
        try { await run("did", { kind, numbers }); book.waits = book.waits.filter(([each, number]) => each !== kind || !numbers.includes(number)); void keep(); } catch { /* kept for the next time */ }
      }
    },
    card(card) {
      const { lesson = 0, problem = 0 } = app.state.done ?? {};
      card(app.sign("lessons"), say("book"), lesson < lessonsMany && !problem ? say("book.first") : say("book.count", { count: problem, all: many }), () => book.sheet());
    },

    // ————— What there is
    sheet(which) {
      const { lists } = app, { done } = book;
      which ??= book.shown ?? (done.lesson.size < lessonsMany ? "l" : "f");
      const box = el("div"), draw = (kind) => {
        book.shown = kind;
        if (kind === "l") {
          const at = app.settings.lessonAt?.stage > 0 ? app.settings.lessonAt.number : -1; // one left halfway
          box.replaceChildren(el("p", { textContent: say("lessons.line") }), el("div", { className: "rows lessons" }, ...LESSONS.map((_, i) => button("", { onclick: () => { sound.press(); app.closeSheet(); void book.lesson(i, at === i ? app.settings.lessonAt.stage : 0); } },
            el("i", { className: `own ${done.lesson.has(i) ? "black" : "hollow"}` }), el("span", { className: "grow" }, el("b", { textContent: `${i + 1}. ${say(`lesson.${i + 1}`)}` }), el("small", { textContent: say(`lesson.${i + 1}.line`) })), ...(at === i ? [el("small", { textContent: `${app.settings.lessonAt.stage}/${LESSONS[i].length}` })] : [])))));
          return;
        }
        const list = problems[kind], { first } = KINDS[kind], solved = list.filter((_, i) => done.problem.has(first + i)).length, last = list.findLastIndex((_, i) => done.problem.has(first + i)), after = list.findIndex((_, i) => i > last && !done.problem.has(first + i)), next = after >= 0 ? after : list.findIndex((_, i) => !done.problem.has(first + i)); // on from the last one solved
        const groups = [];
        let from = 0;
        for (let i = 1; i <= list.length; i++) if (i === list.length || list[i].hard !== list[from].hard && i - from >= 10) { groups.push([from, i]); from = i; }
        box.replaceChildren(el("p", { textContent: say(`book.${kind}.line`) }),
          button("big", { textContent: say(next < 0 ? "book.again" : solved ? "book.goOn" : "book.begin"), onclick: () => { sound.press(); app.closeSheet(); void book.open(kind, Math.max(0, next)); } }),
          el("p", { className: "tellsMany", textContent: say("book.count", { count: solved, all: list.length }) }),
          ...groups.flatMap(([a, z], n) => [el("h3", { className: "hard", ariaLabel: String(n + 1) }, ...Array.from({ length: groups.length }, (_, k) => el("i", { className: k <= n ? "full" : "" }))),
            el("div", { className: "numbers" }, ...list.slice(a, z).map((_, k) => button(done.problem.has(first + a + k) ? "solved" : "", { textContent: a + k + 1, onclick: () => { sound.press(); app.closeSheet(); void book.open(kind, a + k); } })))]));
      };
      app.sheet(say("book"), [lists.picks([["l", say("lessons")], ["f", say("book.f")], ["t", say("book.t")], ["h", say("book.h")], ["b", say("book.b")]], which, draw), box]);
      document.querySelector("#sheet .picks").classList.add("tabs");
      draw(which);
      const tabs = document.querySelector("#sheet .tabs"); for (const each of tabs.children) each.addEventListener("click", () => { document.getElementById("sheet").scrollTop = 0; }); // each from its top
      if (which === "l" || which !== book.kind || !book.problem) return;
      const last = document.querySelectorAll("#sheet .numbers button")[book.index]; // where one was, not the top again
      if (last && book.index >= 30) { last.classList.add("here"); last.scrollIntoView({ block: "center" }); }
    },

    // ————— On the board
    lay(moves, renju, who, title) {
      app.playing?.leave?.();
      app.playing = book;
      const token = ++going, { board } = table;
      book.live = () => token === going;
      Object.assign(book, { from: moves, game: replay(moves, renju), stuck: 0, ended: false, saved: { step: { yeoul: 12, danbi: 3, bau: 6, maru: 15, sol: 9 }[who] } });
      book.me = turnOf(book.game);
      board.clean(); board.clearMarks(); board.mark({ numbers: false }); board.shade(0, 0); board.sink(0, 0);
      board.show(book.game.moves, colorOf); board.mark({ last: -1 });
      app.title(title);
      table.seat("them", { face: who, name: say(`name.${who}`), color: 3 - book.me });
      table.seat("me", { name: say("you"), color: book.me, seal: app.mark });
      Object.assign(table, { only: false, sure: false, teach: false, onSkip: null, onIdle: null });
    },
    get list() { const kind = book.stage ? "l" : book.kind; return kind && (() => book.sheet(kind)); },
    leave() { going++; table.aiming = false; table.ready(false); table.onSkip = null; },

    open(kind, index) {
      const problem = problems[kind]?.[index];
      if (!problem) return app.home();
      Object.assign(book, { problem, kind, index, stage: null, narrowed: -1, helped: false });
      book.lay(read(problem.moves), kind === "b", KINDS[kind].who, `${say(`book.${kind}`)} ${index + 1}`);
      void app.go(`book/${kind}${index + 1}`);
      Object.assign(table, { onPlace: (point) => void book.place(point), onAim: (point, hover) => book.aimed(point, hover) });
      app.screen("play");
      book.turn();
      table.say(book.goal());
      return undefined;
    },
    goal() { const { kind, problem } = book; return kind === "f" ? say("day.goal", { count: problem.hard }) : say(`book.${kind}.goal`); },
    keys() {
      const moved = book.game.moves.length - book.from.length;
      app.keys([
        { id: "undo", icon: "undo", label: "undo", off: moved < 2 || book.ended, press: () => book.back(2) },
        { id: "hint", icon: "bulb", label: "day.hint", off: book.ended, press: () => void book.hint() },
        { id: "restart", icon: "anew", label: "back.restart", small: true, off: moved < 2 || book.ended, press: () => book.back(moved) },
      ].filter(Boolean));
    },
    get only() { return book.kind === "f" || book.kind === "b"; }, // only fours and fives count
    turn() {
      const { game, me } = book, sight = book.sight = new Sight(game);
      book.held = sight.all(3 - me, WINS); book.wins = sight.all(me, WINS);
      book.mine = true;
      table.turn("me"); table.face?.rest("plain");
      table.aiming = true; table.ready(true, me);
      const now = stands(sight, 3 - me), show = book.kind === "h" ? now.level > 0 : now.level >= 2;
      const barred = [];
      if (game.renju) for (let p = 0; p < 225; p++) if (game.board[p] === 0 && forbidden(game.board, p)) barred.push(p); // where black may not go is what white plays for
      table.board.mark({ bands: show ? now.rows.map((points) => ({ points, ink: now.level > 1 ? "danger" : "three" })) : [], dots: [], barred, cross: -1 });
      book.keys();
      const able = !book.only || book.wins.length || sight.all(me, FOURS).some((point) => !book.held.length || book.held.length === 1 && point === book.held[0]);
      if (!able) book.astray("day.stuck"); else table.say(book.held.length && !book.wins.length ? say(book.only ? "day.held" : "table.block") : "", book.held.length ? "danger" : "");
    },
    astray(key) { book.stuck++; table.aiming = false; table.ready(false); book.keys(); table.say(say(key), "turned"); $undo()?.classList.add("shine"); },
    aimed(point, hover) {
      if (point < 0) return null;
      if (book.only && book.sight.kindAt(point, book.me) < FOURS) { if (!hover) table.say(say("day.only"), "danger"); return { no: true, cross: !hover }; }
      return null;
    },
    async place(point) {
      const { game, me, kind } = book, { board } = table, live = book.live, them = 3 - me;
      if (book.ended || play(game, point)) return;
      book.mine = false;
      table.ready(false); table.aiming = false;
      table.turn(over(game) ? "" : "them");
      board.mark({ bands: [], dots: [], barred: kind === "b" ? board.marks.barred : [] });
      table.say("");
      const n = (game.moves.length - book.from.length + 1) / 2, after = new Sight(game), four = after.all(me, WINS);
      await board.drop(point, me, game.moves.length - 1, { weight: four.length || over(game) ? 2 : 0, row: n, side: 1 });
      if (!live()) return;
      sound.stone(me === 2, four.length ? 1.15 : 1);
      if (over(game)) return void book.solved();
      if (four.length) { sound.four(n - 1); void board.sweep(fourOf(game.board, four[0], me)); }
      table.turn("them", { thinking: true }); table.face?.rest("think");
      const quiet = kind === "h" && !four.length; // a four only puts it off: it is stopped, and the stone that holds is still to be found
      const work = quiet ? book.breaks(point) : answer(game, me), [reply] = await Promise.all([think(work, { board, still: live, through: true, most: 12000 }), nap(four.length ? 380 : 650)]);
      if (!live()) return;
      if (quiet) { if (!reply?.way) return void book.solved(point); return void book.shown_(reply.way); }
      if (kind === "b" && four.length && !four.some((p) => after.may(p, them))) { // the one answer is barred
        board.mark({ cross: four[0] }); table.say(say("book.trapped"), "gold"); table.face?.startle("sorry", 1500);
        await nap(900);
        if (!live()) return;
      }
      const at = reply && reply.point >= 0 && after.may(reply.point, them) ? reply.point : await think(choose(game, PLAIN), { board, still: live, through: true });
      if (!live()) return;
      play(game, at);
      const hand = table.face?.reach();
      await board.drop(at, them, game.moves.length - 1, { weight: new Sight(game).all(them, WINS).length || over(game) ? 2 : 1, side: -1, hand });
      if (!live()) return;
      sound.stone(them === 2);
      table.face?.rest("plain");
      if (over(game) && winnerOf(game) === them) { board.mark({ line: { points: game.five, ink: "ivory", part: 1 } }); book.astray("day.lost"); return; }
      book.turn();
      if (kind === "t" && reply?.holds) book.astray("book.out");
    },
    /** What the other does with a stone that doesn't hold: its way to the win, or nothing where it holds. */
    * breaks(point) {
      const { game, problem, me } = book, them = 3 - me, sight = new Sight(game), way = [];
      if (problem.holds.includes(point) && game.moves.length === book.from.length + 1) return { way: null };
      const played = replay(game.moves, game.renju);
      if ((yield* wayOn(sight, them, 150000)) === -1) return { way: null };
      while (!over(played) && way.length < 14) { // both go on as well as they can
        const now = new Sight(played), turn = turnOf(played);
        let next = now.find(turn, WINS);
        if (next === -1 && turn === them) next = yield* wayOn(now, them);
        if (next === -1) next = turn === them ? yield* choose(played, PLAIN) : (yield* answer(played, them)).point;
        if (next < 0 || play(played, next)) break;
        way.push(next);
      }
      return { way };
    },
    /** What the other would still try against a stone that holds, and the answers to it. */
    * tries() {
      const { game, me } = book, them = 3 - me, way = [], played = replay(game.moves, game.renju);
      while (way.length < 6 && !over(played)) {
        const now = new Sight(played);
        let next = now.find(them, WINS), most = 0;
        if (next === -1) for (let p = 0; p < 225; p++) if (now.board[p] === 0 && now.kind[them][p] >= THREES && now.worth[them][p] > most) { most = now.worth[them][p]; next = p; }
        if (next === -1 || play(played, next)) break;
        const reply = yield* answer(played, them);
        if (!reply.holds || play(played, reply.point)) break; // only what is sure is shown
        way.push(next, reply.point);
        if (new Sight(played).find(them, THREES) === -1) break;
      }
      return way;
    },
    /** Lays those out on the board while the words of the end stand below, and takes them up again. */
    async holdsOn() {
      const live = book.live, { board } = table, { game } = book, before = game.moves.length;
      const [way] = await Promise.all([think(book.tries(), { board, still: live, through: true, most: 12000 }), nap(900)]);
      if (!live() || !way?.length) return;
      board.clearMarks();
      for (const [i, point] of way.entries()) {
        const color = i % 2 ? book.me : 3 - book.me;
        board.mark({ last: -1 });
        await board.drop(point, color, before + i, { weight: 0, side: color === book.me ? 1 : -1 });
        if (!live()) return;
        sound.stone(color === 2, 0.7);
        await nap(i % 2 ? 620 : 380);
        if (!live()) return;
      }
      await nap(1700);
      if (!live()) return;
      sound.back();
      await board.lift([...way].reverse(), 500, 180);
      if (live()) board.mark({ last: game.moves.at(-1) });
    },
    async shown_(way) {
      const { game } = book, { board } = table, live = book.live;
      table.say(say("book.notHeld"), "turned");
      for (const point of way) {
        const color = turnOf(game);
        if (play(game, point)) break;
        const four = new Sight(game).all(color, WINS).length;
        await board.drop(point, color, game.moves.length - 1, { weight: four || over(game) ? 2 : 0, side: color === book.me ? 1 : -1 });
        if (!live()) return;
        sound.stone(color === 2);
        await nap(430); // long enough to see why
        if (!live()) return;
      }
      if (game.five) board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
      table.face?.feel("glad", 1200);
      await nap(1500);
      if (!live()) return;
      book.stuck++;
      book.back(game.moves.length - book.from.length, true);
      table.say(say("book.retry"), "turned");
    },
    back(count, quiet = false) {
      const { game } = book, { board } = table, gone = [], token = ++going;
      book.live = () => token === going;
      while (gone.length < count && game.moves.length > book.from.length) { gone.push(game.moves.at(-1)); takeBack(game); }
      if (turnOf(game) !== book.me && game.moves.length > book.from.length) { gone.push(game.moves.at(-1)); takeBack(game); }
      board.clearMarks();
      sound.back();
      void board.lift(gone, Math.min(quiet ? 700 : 500, 180 + 60 * (gone.length - 1)), 180).then(() => { if (book.live()) board.mark({ last: game.moves.length > book.from.length ? game.moves.at(-1) : -1 }); });
      book.turn();
    },
    async hint(from = "day.here") {
      if (!book.mine) { // asked for while the other still puts theirs: told as soon as the turn comes
        const live = book.live, key = document.getElementById("hint");
        if (book.asked) return;
        book.asked = true; key?.classList.add("thinks");
        for (let i = 0; i < 100 && live() && !book.ended && !book.mine; i++) await nap(80);
        book.asked = false; document.getElementById("hint")?.classList.remove("thinks");
        if (!live() || book.ended || !book.mine) return;
        await nap(120);
        if (!live()) return;
      }
      const { kind, problem } = book, find = () => {
        const { sight, me } = book;
        if (book.wins.length) return book.wins[0];
        if (kind === "h") return problem.holds[0];
        const fours = book.only && byFours(sight, me, 9, { left: 60000 });
        return fours ? fours[0] : -1;
      };
      let point = find();
      const live = book.live, fours = book.game.moves.length - book.from.length;
      if (kind === "h" && fours && !book.wins.length) { book.back(fours); return void book.hint("book.anew"); }
      if (point < 0 && !book.only) point = await think(wayOn(book.sight, book.me), { board: table.board, still: live, through: true, most: 15000, slice: 13 }) ?? -1;
      if (!live()) return;
      const moved = book.game.moves.length - book.from.length;
      if (point < 0 && moved) { book.back(moved); return void book.hint("book.anew"); } // no way from here: from the start
      if (point >= 0) { table.aiming = true; table.ready(true, book.me); const at = book.game.moves.length;
        const some = among(book.sight, book.me, point, book.only ? FOURS : 0);
        if (from === "day.here" && book.narrowed !== at && !book.wins.length && some.length > 1) { // first it is one of a few that may be tried; asked again, it is the one
          book.narrowed = at; table.board.mark({ dots: some.map((each) => ({ point: each })), cross: -1 }); table.say(say("day.among")); return;
        }
        book.helped = true; table.board.mark({ dots: [{ point }], barred: table.board.marks.barred.filter((each) => each !== point), cross: -1 }); table.say(say(from)); }
    },
    async solved(held = -1) {
      const { game, kind, index } = book, { board } = table, live = book.live, number = KINDS[kind].first + index, again = book.done.problem.has(number), helped = book.helped && !again; // led to the end: not yet one of those solved
      book.ended = true;
      book.keys(); table.turn(""); table.aiming = false; table.ready(false);
      table.face?.feel("glad", 1e9);
      if (!helped) void book.did("problem", number);
      if (held >= 0) { table.say(say("book.held"), "gold"); board.mark({ bands: [], dots: [] }); sound.seal(); await board.seal(held, true); }
      else app.weight = 0.45, await board.win(game.five, true, game.moves.at(-1), () => { table.say(say("day.won"), helped ? "gold" : "cheer"); if (helped) sound.seal(); else sound.five(); }, helped);
      if (!live()) return;
      const list = problems[kind], { first } = KINDS[kind];
      let next = index + 1;
      while (next < list.length && book.done.problem.has(first + next) && !again) next++;
      app.panel({
        title: say(held >= 0 ? "book.held" : "day.won"), tone: "gold", dots: null, why: helped ? say("book.helped") : kind === "f" && (game.moves.length - book.from.length + 1) / 2 - 1 > book.problem.hard ? say("day.shorter") : say("book.count", { count: list.filter((_, i) => book.done.problem.has(first + i)).length, all: list.length }),
        main: next < list.length ? { label: "day.next", press: () => book.open(kind, next) } : { label: "book.list", press: () => { void app.home(); book.sheet(kind); } },
        side: [helped && { label: "back.restart", press: () => book.open(kind, index) }, next < list.length && { label: "book.list", press: () => { void app.home(); book.sheet(kind); } }, { label: "end.home", press: () => app.home() }].filter(Boolean), strip: null,
      });
      if (held >= 0) void book.holdsOn();
    },

    // ————— Lessons
    lesson(number, stage = 0) {
      const place = LESSONS[number]?.[stage];
      if (!place) return app.home();
      Object.assign(book, { number, stage, spot: place, kind: "l" });
      book.lay(movesOf(place), !!place.renju, "sol", `${say(`lesson.${number + 1}`)} · ${stage + 1}/${LESSONS[number].length}`);
      void app.go(`book/l${number + 1}`);
      book.goals = answersTo(place);
      Object.assign(book, { sight: new Sight(book.game), touch: ["long", "fours", "threes"].includes(place.ask) });
      const now = stands(book.sight, 3 - book.me);
      Object.assign(table, { onPlace: (point) => void book.answers(point), onAim: () => null });
      app.screen("play");
      table.turn("me"); table.aiming = true; table.ready(true, book.me);
      table.board.mark({ bands: ["block", "hold", "first"].includes(place.ask) ? now.rows.map((points) => ({ points, ink: now.level > 1 ? "danger" : "three" })) : [], dots: [], barred: [] });
      book.missed = 0;
      app.keys([{ id: "hint", icon: "bulb", label: "day.hint", press: () => { table.board.mark({ dots: [{ point: book.goals[0] }] }); table.say(say("day.here")); } }]);
      table.say(say(`ask.${place.ask}`));
      return undefined;
    },
    async answers(point) {
      const { game, me, goals, spot: place, number, stage } = book, { board } = table, live = book.live;
      if (!goals.includes(point)) {
        board.refuse(); sound.not(); board.mark({ cross: point }); table.say(say(++book.missed > 1 ? "lesson.look" : "lesson.not"), "danger");
        if (book.missed > 1) board.mark({ dots: goals.slice(0, 3).map((each) => ({ point: each })) });
        table.aiming = true; table.ready(true, me);
        return;
      }
      table.aiming = false; table.ready(false); table.turn("");
      board.mark({ dots: [], bands: [], cross: -1 });
      if (book.touch) { board.mark({ barred: goals }); sound.held(); table.say(say(`barred.${place.ask}`), "gold"); }
      else {
        const good = () => { table.say(say("lesson.good"), "gold"); table.face?.feel("glad", 1e9); };
        play(game, point);
        await board.drop(point, me, game.moves.length - 1, { weight: 2, side: 1 });
        if (!live()) return;
        sound.stone(me === 2, 1.1);
        good();
        if (over(game)) { sound.seal(); await board.win(game.five, true, point, null, stage + 1 < LESSONS[number].length); }
        else if (!["block", "hold", "three"].includes(place.ask)) { // and what comes of it
          await nap(420);
          while (live() && !over(game) && game.moves.length < book.from.length + 12) {
            const color = turnOf(game), sight = new Sight(game);
            let next = sight.find(color, WINS);
            if (next === -1) next = color === me ? byFours(sight, me, 6, { left: 20000 })?.[0] ?? sight.find(me, SURE) : (await think(answer(game, me), { board, still: live, through: true }))?.point ?? -1;
            if (next < 0 || play(game, next)) { next = await think(choose(game, PLAIN), { board, still: live, through: true }) ?? -1; if (next < 0 || play(game, next)) break; }
            if (!live()) return;
            await board.drop(next, color, game.moves.length - 1, { weight: color === me ? 2 : 1, side: color === me ? 1 : -1 });
            sound.stone(color === 2);
            await nap(200);
          }
          if (!live()) return;
          if (game.five) { sound.seal(); await board.win(game.five, true, game.moves.at(-1), null, stage + 1 < LESSONS[number].length); }
        } else { sound.held(); void board.sweep([point], "gold", 700); await nap(700); }
      }
      await nap(500);
      if (!live()) return;
      const last = stage + 1 === LESSONS[number].length;
      if (last) void book.did("lesson", number);
      app.set({ lessonAt: { number, stage: last ? 0 : stage + 1 } });
      const more = number + 1 < LESSONS.length;
      app.panel({
        title: say(last ? "lesson.done" : "lesson.good"), tone: "gold", dots: null, why: say(book.touch ? `barred.${place.ask}` : `lesson.${number + 1}.line`),
        main: !last ? { label: "day.next", press: () => book.lesson(number, stage + 1) } : more ? { label: "lesson.next", press: () => book.lesson(number + 1) } : { label: "book.list", press: () => { void app.home(); book.sheet("f"); } },
        side: [last && { label: "book.list", press: () => { void app.home(); book.sheet("l"); } }, { label: "end.home", press: () => app.home() }].filter(Boolean), strip: null,
      });
    },
  };
  const $undo = () => document.getElementById("undo");
  void book.load();
  return book;
}
