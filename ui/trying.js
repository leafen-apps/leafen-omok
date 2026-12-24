// Stones put down only to see what would come of them, on the board of a game
// that is being played: thin ones, numbered, Black and White in turn. The game
// itself stays as it is, and so do its clock and what it counts for.
import { BLACK, colorOf, forbidden, over, play, replay, takeBack, turnOf } from "./rules.js";
import { sound } from "./sound.js";

export function make(app) {
  const { say, table } = app;
  let hand = null;
  const trying = {
    on: false, from: null, game: null,
    /** moves: those of the game. me: one's own color. leave: brings back its keys and marks. */
    open({ moves, renju, me, leave }) {
      trying.stop(true);
      const { onPlace, onAim, onSkip, onIdle, only, sure, teach, once, aiming, may, color } = table;
      hand = { onPlace, onAim, onSkip, onIdle, only, sure, teach, once, aiming, may, color, leave };
      Object.assign(trying, { on: true, me, from: [...moves], game: replay(moves, renju) });
      Object.assign(table, { onPlace: trying.place, onAim: trying.aimed, onSkip: null, onIdle: null, only: false, sure: false, teach: false, once: true, aiming: true });
      table.aim(-1);
      table.board.mark({ bands: [], dots: [], hold: -1, line: null, aim: null });
      trying.draw();
    },
    draw(put = false) {
      const { game, from } = trying, { board } = table, points = game.moves.slice(from.length), color = turnOf(game), barred = [];
      if (game.renju && color === BLACK && !over(game)) for (let p = 0; p < 225; p++) if (game.board[p] === 0 && forbidden(game.board, p)) barred.push(p);
      board.mark({ barred, after: points.length ? { points, turn: from.length, newest: true, since: performance.now() - (points.length - (put ? 1 : -1)) * 420 } : null, line: game.five ? { points: game.five, ink: "ivory", part: 1 } : null });
      table.aiming = !over(game);
      table.ready(!over(game), color);
      table.turn(over(game) ? "" : color === trying.me ? "me" : "them");
      app.keys([
        { id: "undo", icon: "undo", label: "undo", off: !points.length, press: trying.undo },
        { id: "tried", icon: "back", label: "try.back", press: () => trying.stop() },
      ]);
      table.say(say("try.line"));
    },
    aimed(point) {
      const { game } = trying;
      if (point < 0) return null;
      if (game.board[point]) return { no: true };
      const why = game.renju && turnOf(game) === BLACK ? forbidden(game.board, point) : "";
      if (!why) { table.say(say("try.line")); return null; }
      table.say(say(`barred.${why}`), "danger");
      return { no: true, cross: true };
    },
    place(point) {
      const { game } = trying, color = colorOf(game.moves.length);
      if (play(game, point)) return;
      sound.stone(color !== BLACK, 0.6);
      trying.draw(true);
    },
    undo() {
      if (trying.game.moves.length <= trying.from.length) return;
      takeBack(trying.game); table.aim(-1); sound.aim();
      trying.draw();
    },
    /** quiet: the game goes on by itself, or is left. */
    stop(quiet = false) {
      if (!trying.on) return;
      const { leave, aiming, may, color, ...own } = hand;
      trying.on = false; hand = null;
      table.board.mark({ after: null, line: null, aim: null, cross: -1, barred: [] });
      if (table.onPlace !== trying.place) return; // another game has the table already
      Object.assign(table, own, { aiming });
      table.ready(may, color); table.turn(may ? "me" : "them");
      table.say("");
      if (!quiet) leave();
    },
  };
  return trying;
}
