// A finished game gone over: how it stood after each move, drawn as a curve
// while it is worked out, and the moves that changed it most, with a better
// point for each.
import { settled, follow, review as goOver } from "./engine.js";
import { colorOf } from "./rules.js";
import { think } from "./solo.js";

/** Tells what a search yields on its way. */
function* told(work, tell) { for (;;) { const { done, value } = work.next(); if (done) return value; if (value) tell(value); yield; } }

const SIDE = 61; // the slider under the curve: its key, the gap and half its stone

export function make(app) {
  const { say, table, el } = app;
  let going = 0;
  const own = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();
  const review = {
    /**
     * game: finished. me: whose side it is told from, or 0 for none. found: the move said to have decided it.
     * leave: what the key back does.
     */
    async open({ game, me = 0, found = null, leave }) {
      const token = ++going, live = () => token === going && app.playing === playing, { playing } = app, { board } = table, many = game.moves.length;
      const known = game.reviewed, leans = known ? known.leans : [];
      let { turns } = known ?? { turns: [] }, at = many, panel;
      const canvas = el("canvas", { className: "curve", ariaHidden: "true" });
      const draw = () => {
        const wide = canvas.clientWidth, HIGH = canvas.clientHeight || 72, dpr = Math.min(3, devicePixelRatio || 1), b = canvas.getContext("2d"), dark = document.documentElement.dataset.theme === "dark";
        if (!wide) return;
        if (canvas.width !== Math.round(wide * dpr) || canvas.height !== Math.round(HIGH * dpr)) { canvas.width = Math.round(wide * dpr); canvas.height = Math.round(HIGH * dpr); }
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        b.clearRect(0, 0, wide, HIGH);
        const x = (n) => SIDE + (wide - 2 * SIDE) * n / many, y = (lean) => HIGH / 2 - lean * (HIGH / 2 - 9), middle = HIGH / 2;
        // Level at each stone and never past it, so that nothing is told which wasn't so.
        const flow = () => { for (let n = 1; n < leans.length; n++) { const half = (x(n - 1) + x(n)) / 2; b.bezierCurveTo(half, y(leans[n - 1]), half, y(leans[n]), x(n), y(leans[n])); } };
        const area = () => { b.beginPath(); b.moveTo(x(0), middle); b.lineTo(x(0), y(leans[0])); flow(); b.lineTo(x(leans.length - 1), middle); b.closePath(); };
        b.fillStyle = dark ? "rgba(255,196,120,.12)" : "rgba(150,104,50,.24)"; b.beginPath(); b.roundRect(x(0) - 13, 0, x(many) - x(0) + 26, HIGH, 3); b.fill(); // as long as the slider under it
        if (leans.length > 1) for (const [top, fill] of [[true, dark ? "#0d0807" : "#2c211b"], [false, dark ? "#efe2c6" : "#fffaf0"]]) {
          b.save(); b.beginPath(); b.rect(0, top ? 0 : middle, wide, middle); b.clip(); area(); b.fillStyle = fill; b.fill(); b.restore();
        }
        // Whose side is which: Black above, White below.
        for (const [at, fill] of [[HIGH * 0.27, dark ? "#0d0807" : "#2c211b"], [HIGH * 0.73, dark ? "#efe2c6" : "#fffaf0"]]) { b.beginPath(); b.arc(SIDE * 0.42, at, Math.min(8, HIGH * 0.13), 0, 7); b.fillStyle = fill; b.fill(); b.strokeStyle = dark ? "#c79a62" : "#8a5a2c"; b.lineWidth = 1; b.stroke(); }
        b.strokeStyle = dark ? "#c79a62" : "#8a5a2c"; b.lineWidth = 1.5; b.lineJoin = "round";
        if (leans.length > 1) { b.beginPath(); b.moveTo(x(0), y(leans[0])); flow(); b.stroke(); }
        b.globalAlpha = 0.5; b.lineWidth = 1; b.beginPath(); b.moveTo(x(0), middle); b.lineTo(x(many), middle); b.stroke(); b.globalAlpha = 1;
        b.fillStyle = own("--ink") || "#2a1d15"; b.fillRect(x(at) - 1, 2, 2, HIGH - 4);
        for (const { turn } of turns) {
          b.beginPath(); b.arc(x(turn + 1), y(leans[turn + 1] ?? 0), turn + 1 === at ? 7 : 5, 0, 7);
          b.fillStyle = own("--turned") || "#17584d"; b.fill(); b.strokeStyle = dark ? "#24150d" : "#fff6e2"; b.lineWidth = 2; b.stroke();
        }
      };
      // It is drawn anew when it is given another size, and when the light changes.
      const redrawn = () => { if (canvas.isConnected) draw(); else if (!live()) { sized.disconnect(); lit.disconnect(); } }, sized = new ResizeObserver(redrawn), lit = new MutationObserver(redrawn);
      sized.observe(canvas); lit.observe(document.documentElement, { attributeFilter: ["data-theme"] });
      let over = !!known;
      /** From the better point it goes on for a few moves, once its mark has been seen. */
      const goes = async (turn) => {
        const here = () => live() && over && at === turn.turn + 1;
        await new Promise((done) => setTimeout(done, 700));
        turn.goes ??= here() ? await think(follow(game, turn.turn, turn.instead), { board, still: here, through: true, most: 6000 }) : undefined;
        if (here() && turn.goes?.length > 1 && !board.marks.after) board.mark({ after: { points: turn.goes, turn: turn.turn, since: performance.now() } });
      };
      const show = (to) => {
        at = to;
        if (over) document.querySelector("#after .big").disabled = !turns.length || turns.length === 1 && at === turns[0].turn + 1;
        const turn = turns.find((each) => each.turn + 1 === to);
        board.gilded = null;
        board.mark({ ring: -1, hold: -1, ghost: -1, line: null, bands: [], dots: [], after: null });
        board.show(game.moves.slice(0, to), colorOf);
        if (turn) board.mark({ ring: game.moves[turn.turn], ringPart: 1, hold: turn.instead, ghost: turn.instead >= 0 ? game.moves[turn.turn] : -1 });
        if (turn?.instead >= 0) void goes(turn);
        if (to === many && game.five) board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
        const lean = leans[to] ?? 0;
        table.say(turn ? say(turn.late && (!me || colorOf(turn.turn) === me) ? "review.last" : !me ? "review.turn" : colorOf(turn.turn) === me ? "review.mine" : "review.theirs", { count: turn.turn + 1 }) : leans.length <= to ? say("review.looking") : say(Math.abs(lean) < 0.15 ? "review.even" : lean > 0 ? Math.abs(lean) > 0.85 ? "review.blackWins" : "review.black" : Math.abs(lean) > 0.85 ? "review.whiteWins" : "review.white"), turn ? "turned" : "");
        draw();
      };
      const lone = () => document.getElementById("after").classList.toggle("lone", over && turns.length < 2); // with one turning point there is no next
      const press = (event) => {
        const box = canvas.getBoundingClientRect(), near = (event.clientX - box.left - SIDE) / (box.width - 2 * SIDE) * many;
        let to = Math.max(0, Math.min(many, Math.round(near)));
        const turn = event.type === "pointerdown" && turns.map((each) => each.turn + 1).sort((a, z) => Math.abs(a - near) - Math.abs(z - near))[0];
        if (turn && Math.abs(turn - near) / many * box.width < 20) to = turn; // the marked ones are easy to hit
        panel.to(to);
      };
      canvas.addEventListener("pointerdown", (event) => { canvas.setPointerCapture?.(event.pointerId); press(event); });
      canvas.addEventListener("pointermove", (event) => { if (event.buttons) press(event); });
      const next = () => { const list = turns.map(({ turn }) => turn + 1); if (list.length) panel.to(list.find((to) => to > at) ?? list[0]); };
      table.onSkip = null;
      const raw = [];
      const back = { label: "review.back", press: () => { going++; table.say(""); leave(); } }, lay = () => {
        panel = app.panel({ title: say("review"), tone: "", dots: null, why: " ", reserve: true, curve: canvas, main: { label: "review.next", press: next }, side: [back], strip: { length: many, at, turned: -1, move: show } });
        document.querySelector("#after .big").disabled = !turns.length; lone();
        requestAnimationFrame(() => { draw(); if (live()) show(at); });
      };
      board.clean();
      app.party?.stop(); table.face?.feel("plain", 0); table.face?.rest("plain"); // what was won is over
      lay();
      if (!known) {
        const done = await think(told(goOver(game, found), ({ lean }) => { raw.push(lean); leans.splice(0, leans.length, ...settled(raw)); if (canvas.isConnected) draw(); }), { board, still: live, through: true, most: 20000 }) ?? (raw.length = 0, await think(told(goOver(game, found, true), ({ lean }) => { raw.push(lean); }), { board, still: live, through: true, most: Infinity })); // a slow device looks less deep, and still to the end: nothing is said of what was not looked at
        if (!live() || !done) return;
        game.reviewed = done;
        leans.splice(0, leans.length, ...done.leans); turns = done.turns; over = true;
        document.querySelector("#after .big").disabled = !turns.length; lone();
      }
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      if (!live()) return;
      if (turns.length) panel.to((turns.find((each) => each.found) ?? turns[0]).turn + 1); else table.say(say("review.none"));
    },
  };
  return review;
}
