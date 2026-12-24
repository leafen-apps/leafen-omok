// The day's problem: win by fours alone. The other side only answers, always
// where it must; a way that leads nowhere is gone back on, as often as it takes.
import { run } from "./leafen.js";
import { FOURS, Sight, WINS, byFours } from "./engine.js";
import { colorOf, over, play, replay, takeBack, turnOf, winnerOf } from "./rules.js";
import { fourOf, read } from "./signs.js";
import { sound } from "./sound.js";

// The first three are for learning how it goes: one four, two, and three.
const trials = ["hhggfjigfgfheigkehhjegefcjgfejek", "hhihigjfhfhijgkgiekiggfhgejhhgfg", "hhiijfigifkfhihjjhjgghfhhgjeihkh"];
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export function make(app) {
  const { say, table } = app;
  let going = 0;
  const days = {
    saved: { step: 8 }, me: 1,
    card(card, small) {
      const { day } = app.state, trial = app.settings.trials ?? 0, first = trial < trials.length && !day.solved;
      const canvas = small(read(day.moves), -1);
      card(canvas, say("day"), first ? say("day.first") : day.solved ? (day.count > 1 ? say("day.others", { count: day.count }) : say("day.solved")) : say("day.line", { count: day.fours }), () => days.open());
    },
    /** what: a trial's number, "before" for yesterday's, or today's. */
    async open(what) {
      app.playing?.leave?.();
      app.playing = days;
      const token = ++going, { board } = table;
      days.live = () => token === going;
      const trial = app.settings.trials ?? 0;
      if (what === undefined && trial < trials.length && !app.state.day.solved) what = trial;
      let problem;
      if (typeof what === "number") problem = { trial: what, fours: what + 1, moves: trials[what] };
      else if (what === "before") { try { problem = { ...await run("day", { before: true }), before: true }; } catch (error) { app.toast(error.message); return app.home(); } }
      else { problem = app.state.day; void run("day").then((now) => { if (app.state && now.day === app.state.day.day) app.state.day = now; }, () => {}); }
      if (!days.live()) return undefined;
      void app.go("day");
      days.problem = problem;
      days.from = read(problem.moves);
      days.game = replay(days.from);
      days.me = turnOf(days.game);
      days.stuck = 0; days.hinted = 0; days.done = false;
      board.clean(); board.clearMarks(); board.mark({ numbers: false }); board.shade(0, 0); board.sink(0, 0);
      board.show(days.game.moves, colorOf); board.mark({ last: -1 });
      app.title(problem.trial !== undefined ? say("day.trial", { count: problem.trial + 1 }) : say(problem.before ? "day.before" : "day"));
      table.seat("them", { face: "haneul", name: say("name.haneul"), color: 3 - days.me });
      table.seat("me", { name: say("you"), color: days.me, seal: app.mark });
      Object.assign(table, { only: false, sure: false, teach: false, onSkip: null, onIdle: null, onPlace: (point) => void days.place(point), onAim: (point, hover) => days.aimed(point, hover) });
      app.screen("play");
      days.turn();
      if (problem.trial === 0) table.say(say("day.how"));
      else table.say(say("day.goal", { count: problem.fours }));
      if (problem.trial === 0) board.mark({ dots: [{ point: byFours(days.sight, days.me, 1, { left: 9000 })[0] }] });
      return undefined;
    },
    leave() { going++; table.aiming = false; table.ready(false); table.onSkip = null; },
    keys() {
      const moved = days.game.moves.length > days.from.length;
      app.keys([
        { id: "undo", icon: "undo", label: "day.back", off: !moved || days.done, press: () => days.back(2) },
        moved && days.game.moves.length > days.from.length + 2 && { id: "restart", icon: "back", label: "back.restart", off: days.done, press: () => days.back(days.game.moves.length - days.from.length) },
        days.stuck >= 2 && { id: "hint", icon: "hand", label: "day.hint", off: days.done, press: () => days.hint() },
      ].filter(Boolean));
    },
    turn() {
      const { game, me } = days, sight = days.sight = new Sight(game);
      days.held = sight.all(3 - me, WINS);
      days.wins = sight.all(me, WINS);
      table.turn("me"); table.face?.rest("plain");
      table.aiming = true; table.ready(true, me);
      const bands = days.held.map((point) => ({ points: fourOf(game.board, point, 3 - me), ink: "danger" }));
      table.board.mark({ bands, dots: [], barred: [] });
      days.keys();
      const able = days.wins.length || sight.all(me, FOURS).some((point) => !days.held.length || days.held.length === 1 && point === days.held[0]);
      if (!able) { days.stuck++; days.keys(); table.say(say("day.stuck"), "turned"); table.aiming = false; table.ready(false); }
      else table.say(days.held.length ? say("day.held") : "", days.held.length ? "danger" : "");
    },
    aimed(point, hover) {
      if (point < 0 || days.sight.kindAt(point, days.me) >= FOURS) return null;
      if (!hover) table.say(say("day.only"), "danger");
      return { no: true, cross: !hover };
    },
    async place(point) {
      const { game, me } = days, { board } = table, live = days.live, them = 3 - me;
      if (play(game, point)) return;
      table.ready(false); table.aiming = false;
      board.mark({ bands: [], dots: [] });
      table.say("");
      const n = (game.moves.length - days.from.length + 1) / 2;
      await board.drop(point, me, game.moves.length - 1, { weight: 2, row: n, side: 1 });
      if (!live()) return;
      sound.stone(me === 2, 1.15);
      if (over(game)) return void days.solved();
      sound.four(n - 1);
      const after = new Sight(game), must = after.all(me, WINS), theirs = after.all(them, WINS);
      void board.sweep(fourOf(game.board, must[0], me));
      table.turn("them", { thinking: true }); table.face?.rest("think");
      await nap(380);
      if (!live()) return;
      const answer = theirs[0] ?? must[0];
      play(game, answer);
      await board.drop(answer, them, game.moves.length - 1, { weight: theirs.length ? 2 : 1, side: -1 });
      if (!live()) return;
      sound.stone(them === 2);
      table.face?.rest("plain");
      if (over(game) && winnerOf(game) === them) {
        board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
        days.stuck++; days.keys();
        table.say(say("day.lost"), "turned");
        return;
      }
      days.turn();
    },
    back(many) {
      const { game } = days, { board } = table, gone = [];
      const token = ++going;
      days.live = () => token === going;
      for (let i = 0; i < many && game.moves.length > days.from.length; i++) { gone.push(game.moves.at(-1)); takeBack(game); }
      board.clearMarks();
      sound.back();
      void board.lift(gone, Math.min(500, 180 + 60 * (gone.length - 1)), 180).then(() => { if (days.live()) board.mark({ last: game.moves.length > days.from.length ? game.moves.at(-1) : -1 }); });
      days.turn();
    },
    /** Shows the next point of a way that is still there, or goes back to where one was. */
    hint() {
      let way = byFours(days.sight, days.me, 8, { left: 60000 });
      const back = days.game.moves.length - days.from.length;
      if (!way && back > 0) { days.back(back); way = byFours(days.sight, days.me, 8, { left: 60000 }); }
      if (way) { table.board.mark({ dots: [{ point: way[0] }] }); table.say(say("day.here")); }
    },
    async solved() {
      const { game, problem } = days, { board } = table, live = days.live;
      days.done = true;
      days.keys(); table.turn(""); table.aiming = false;
      table.face?.feel("glad", 1e9);
      const tries = game.moves.slice(days.from.length).filter((_, i) => i % 2 === 0);
      let now;
      if (problem.trial !== undefined) app.set({ trials: Math.max(app.settings.trials ?? 0, problem.trial + 1) });
      else now = run("solve", { day: problem.day, moves: tries }).catch((error) => { app.toast(error.message); });
      await board.win(game.five, (app.settings.ends ?? 0) >= 10, game.moves.at(-1), () => { table.say(say("day.won"), "cheer"); sound.five(); });
      if (!live()) return;
      if (problem.trial === undefined) { sound.seal(); await board.seal(game.moves.at(-1)); }
      now = await now;
      if (!live()) return;
      if (now && now.day === app.state.day.day) app.state.day = now;
      const next = problem.trial !== undefined
        ? problem.trial + 1 < trials.length ? { label: "day.next", press: () => days.open(problem.trial + 1) } : { label: "day.today", press: () => days.open("today") }
        : { label: "end.home", press: () => app.home() };
      app.panel({
        title: say("day.won"), tone: "gold", dots: null,
        why: problem.trial !== undefined ? "" : now?.count > 1 ? say("day.others", { count: now.count }) : problem.before ? "" : say("day.tomorrow"),
        main: next, side: [
          problem.trial !== undefined && { label: "end.home", press: () => app.home() },
          problem.trial === undefined && !problem.before && { label: "day.before", press: () => days.open("before") },
          problem.trial === undefined && { label: "day.practice", press: () => days.open(0) },
        ].filter(Boolean), thumb: null, strip: null,
      });
    },
  };
  return days;
}
