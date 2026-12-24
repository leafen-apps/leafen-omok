// Two at one screen: each puts the stones of one color, by turns. Nothing is
// counted, and the game is kept among one's own.
import { Sight, WINS } from "./engine.js";
import { BLACK, WHITE, colorOf, forbidden, other, over, play, replay, takeBack, turnOf } from "./rules.js";
import { decides, fourOf, read, stands } from "./signs.js";
import { sound } from "./sound.js";

const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export function make(app) {
  const { say, table } = app;
  let going = 0;
  const pair = {
    saved: { step: 9 }, me: BLACK,
    begin(renju) {
      const kept = app.state?.solo?.pair;
      return kept && (renju === undefined || !!kept.renju === renju) ? pair.open({ ...kept, moves: read(kept.moves) }) : pair.open({ id: app.letters(), step: -2, mine: BLACK, renju: renju ?? !!app.settings.renju, moves: [] });
    },
    open(saved) {
      app.playing?.leave?.();
      app.playing = pair;
      const token = ++going, { board } = table;
      Object.assign(pair, { live: () => token === going, game: replay(saved.moves, saved.renju), kept: saved, ending: false, fours: [0, 0, 0] });
      board.clean(); board.clearMarks(); board.mark({ numbers: !!app.settings.numbers }); board.shade(0, 0); board.sink(0, 0);
      board.show(pair.game.moves, colorOf);
      app.title(say(saved.renju ? "renju" : "free"));
      table.seat("them", { name: say("white"), color: WHITE }); table.seat("me", { name: say("black"), color: BLACK });
      Object.assign(table, { only: false, sure: false, teach: false, onSkip: null, onIdle: null, onPlace: (point) => void pair.place(point), onAim: (point) => pair.aimed(point) });
      void app.go("play/pair");
      app.screen("play");
      pair.turn();
      if (!pair.game.moves.length) table.say(say("pair.begin"));
    },
    leave() { document.body.classList.remove("ending"); going++; table.aiming = false; table.ready(false); table.onSkip = null; },
    save(more = {}) { Object.assign(pair.kept, { moves: [...pair.game.moves] }, more); return app.keep("pair", pair.kept); },
    turn() {
      const { game } = pair, color = turnOf(game), now = stands(new Sight(game), other(color)), barred = [];
      table.turn(color === BLACK ? "me" : "them");
      table.aiming = true; table.ready(true, color);
      if (game.renju && color === BLACK) for (let p = 0; p < 225; p++) if (game.board[p] === 0 && forbidden(game.board, p)) barred.push(p);
      table.board.mark({ bands: now.level >= 2 && app.settings.fours !== false ? now.rows.map((points) => ({ points, ink: "danger" })) : [], barred, dots: [] });
      app.keys([
        { id: "undo", icon: "undo", label: "undo", off: !game.moves.length, press: () => pair.undo() },
        { id: "more", icon: "more", label: "more", press: () => app.more([
          { label: "more.numbersOn", is: !!app.settings.numbers, press: () => { app.set({ numbers: !app.settings.numbers }); table.board.mark({ numbers: !!app.settings.numbers }); table.board.show(game.moves, colorOf); pair.turn(); } },
          { label: "settings.fours", is: app.settings.fours !== false, press: () => { app.set({ fours: app.settings.fours === false }); pair.turn(); } },
          app.trying && { label: "try", sign: "hand", press: () => { if (!over(pair.game)) app.trying.open({ moves: pair.game.moves, renju: pair.game.renju, me: BLACK, leave: () => pair.turn() }); } },
          { label: "pair.end", sure: "pair.endSure", press: async () => { await pair.save({ resigned: true }); app.home(); } },
        ].filter(Boolean)) },
      ]);
      table.say("");
    },
    aimed(point) {
      const { game } = pair, why = point >= 0 && game.renju && turnOf(game) === BLACK ? forbidden(game.board, point) : "";
      if (!why) return null;
      table.say(say(`barred.${why}`), "danger");
      return { no: true, cross: true };
    },
    async place(point) {
      const { game, live } = pair, color = turnOf(game), them = other(color), sight = new Sight(game), { board } = table;
      const rows = decides(sight, point, color), met = sight.all(them, WINS).includes(point), alarm = app.settings.fours !== false;
      if (play(game, point)) { board.refuse(); return; }
      const four = new Sight(game).all(color, WINS);
      pair.fours[color] = four.length ? pair.fours[color] + 1 : 0;
      table.ready(false);
      board.mark({ bands: [], barred: [], dots: [] });
      void pair.save();
      await board.drop(point, color, game.moves.length - 1, { weight: four.length || game.five ? 2 : met ? 1 : 0, row: pair.fours[color], side: color === BLACK ? 1 : -1 });
      if (!live()) return;
      sound.stone(color === WHITE, four.length ? 1.15 : 1);
      if (over(game)) return void pair.end();
      if (rows && alarm) { sound.decide(); void board.decide(rows, point, true); } else if (four.length) { sound.four(pair.fours[color] - 1); void board.sweep(fourOf(game.board, four[0], color)); }
      if (met && !four.length) sound.held();
      pair.turn();
    },
    undo() {
      const { game } = pair, { board } = table, gone = [game.moves.at(-1)];
      if (!game.moves.length) return;
      takeBack(game);
      const token = ++going;
      pair.live = () => token === going;
      pair.fours = [0, 0, 0];
      board.clearMarks(); table.aim(-1); sound.aim();
      void board.lift(gone, 180, 180).then(() => board.mark({ last: game.moves.at(-1) ?? -1 }));
      void pair.save();
      pair.turn();
    },
    async end() {
      const { game, live, kept } = pair, { board } = table;
      app.keys([]); table.aiming = false; table.ready(false); table.turn("");
      const winner = game.five ? game.board[game.five[0]] : 0, title = winner ? say(winner === BLACK ? "pair.black" : "pair.white") : say("end.draw");
      const began = performance.now();
      table.onSkip = () => { if (performance.now() - began > 500) board.hurry(); };
      document.body.classList.add("ending");
      app.keys([{ id: "skip", icon: "next", label: "skip", press: () => table.onSkip?.() }]);
      if (winner) await board.win(game.five, true, game.moves.at(-1), () => { table.say(title, "cheer"); sound.five(); }); else await board.settle();
      if (!live()) return;
      await nap(200);
      document.body.classList.remove("ending"); table.onSkip = null; app.keys([]);
      const panel = () => app.panel({ title, tone: winner ? "gold" : "", won: winner, dots: null, why: winner ? say("end.moves", { count: game.moves.length }) : "",
        main: { label: "end.same", press: () => pair.open({ id: app.letters(), step: -2, mine: BLACK, renju: kept.renju, moves: [] }) },
        side: [game.moves.length >= 6 && { label: "review", press: () => void app.review.open({ game, leave: () => { app.closePanel(); board.clean(); board.show(game.moves, colorOf); panel(); } }) }, { label: "end.home", press: () => app.home() }].filter(Boolean), strip: null });
      panel();
    },
  };
  return pair;
}
