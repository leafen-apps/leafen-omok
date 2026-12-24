// The sheets of the first screen: settings, whom to play, the games kept and the rankings.
import { run } from "./leafen.js";
import { drawSeal, thumb } from "./board.js";
import { BLACK, WHITE, colorOf, replay } from "./rules.js";
import { meant, read, why } from "./signs.js";
import { sound } from "./sound.js";
import { stepDots, whoOf } from "./table.js";

export function make(app) {
  const { say, el, button } = app, dark = () => document.documentElement.dataset.theme === "dark";
  const picks = (list, now, choose) => {
    const box = el("div", { className: "picks" });
    box.append(...list.map(([value, label]) => {
      const each = button("chip", { onclick: () => { sound.press(); for (const other of box.children) other.ariaPressed = String(other === each); choose(value); }, ariaPressed: String(value === now) }, el("span", { textContent: label }));
      return each;
    }));
    return box;
  };
  const face = (who) => { const box = el("span", { className: "face small" }, el("img", { className: "plain", src: `./art/face-${who}-plain.webp`, alt: "" })); box.dataset.look = "plain"; return box; };

  const lists = {
    picks, face,
    settings() {
      const { settings, player } = app, wise = player.solo >= 7;
      const rows = [
        app.toggle(say("settings.sound"), "", !!settings.sound, (is) => { app.set({ sound: is }); if (is) sound.stone(); }),
        ...(sound.canShake ? [app.toggle(say("settings.shake"), "", !!settings.shake, (is) => { app.set({ shake: is }); if (is) sound.stone(); })] : []),
        app.toggle(say("settings.once"), say("settings.once.line"), !!settings.once, (is) => app.set({ once: is })),
        ...(wise ? [
          app.toggle(say("settings.fours"), say("settings.fours.line"), settings.fours !== false, (is) => app.set({ fours: is })),
          app.toggle(say("settings.coords"), "", !!settings.coords, (is) => { app.set({ coords: is }); void app.table.layout(dark()); }),
          app.toggle(say("settings.renju"), say("settings.renju.line"), !!settings.renju, (is) => app.set({ renju: is })),
        ] : []),
        ...(app.friends && player.solo >= 3 ? [app.toggle(say("settings.tell"), say("settings.tell.line"), player.tell, (is) => void run("set", { tell: is }).then((now) => { app.player.tell = now.player.tell; }, (error) => app.toast(error.message)))] : []),
        ...(player.scored > 0 || player.solo >= 9 ? [app.toggle(say("settings.nameless"), "", player.nameless, (is) => void run("set", { nameless: is }).then((now) => { app.player.nameless = now.player.nameless; }, (error) => app.toast(error.message)))] : []),
      ];
      app.sheet(say("settings"), [el("div", { className: "rows" }, ...rows)]);
    },

    /** Any of the nine, the rules and a color; one's own step stays where it is. */
    choose() {
      const { player } = app, how = { step: player.step, renju: !!app.settings.renju, mine: BLACK };
      const steps = [], foes = ["bori", "sol", "haneul"].map((who, i) => el("div", { className: "foe" }, face(who), el("b", { textContent: say(`name.${who}`) }), el("span", { className: "steps" }, ...[0, 1, 2].map((k) => {
        const step = i * 3 + k, each = button("chip", { ariaPressed: String(step === how.step), ariaLabel: `${say(`name.${who}`)} ${k + 1}`, onclick: () => { sound.press(); how.step = step; for (const other of steps) other.ariaPressed = String(other === each); } }, el("span", { className: "dots" }, ...stepDots(step)));
        steps.push(each);
        return each;
      }))));
      const stamps = [[1, "stamp.nine"], [2, "stamp.white"], [4, "stamp.renju"]].filter(([bit]) => player.stamps & bit).map(([, key]) => el("p", { textContent: `● ${say(key)}` }));
      app.sheet(say("choose"), [
        el("div", { className: "picks foes" }, ...foes), ...stamps,
        el("h3", { textContent: say("choose.color") }), picks([[BLACK, say("black")], [WHITE, say("white")]], how.mine, (value) => { how.mine = value; }),
        el("h3", { textContent: say("choose.rules") }), picks([[false, say("free")], [true, say("renju")]], how.renju, (value) => { how.renju = value; note.textContent = say(value ? "renju.line" : "free.line"); }),
        ...[el("p", { textContent: say(how.renju ? "renju.line" : "free.line"), id: "rules-line" })],
        el("p", { textContent: say(app.state.solo?.chosen ? "choose.over" : "choose.note") }),
        button("big", { textContent: say("play"), onclick: () => { app.closeSheet(); app.start("chosen", { id: crypto.randomUUID().replaceAll("-", "").slice(0, 20), chosen: true, moves: [], ...how }, { fresh: true }); } }),
      ]);
      const note = document.getElementById("rules-line");
    },

    async games(again = false) {
      const sheet = app.sheet(say(again ? "back.card" : "games"), [el("p", { textContent: "…" })]);
      let games;
      try { ({ games } = await run("games")); } catch (error) { sheet.lastElementChild.textContent = error.message; return; }
      if (!sheet.open) return;
      const list = again ? games.filter((each) => each.again === 1) : games;
      const box = el("div", { className: "kept" }, ...list.map((game) => {
        const canvas = el("canvas"), moves = read(game.moves), name = game.kind === "computer" ? say(`name.${whoOf(game.step)}`) : game.kind === "guest" ? say("guest") : game.name || say("someone");
        const tile = el("div", {}, button("open", { onclick: () => { app.closeSheet(); lists.look({ ...game, moves, name }); } }, canvas, el("b", { textContent: name }), el("br"), el("span", { textContent: say(`result.${game.result}`) })));
        requestAnimationFrame(() => {
          thumb(canvas, moves, colorOf, game.turn, dark());
          if (game.again === 2) { const mark = el("canvas", { className: "mark", width: 102, height: 102 }), b = mark.getContext("2d"); drawSeal(b, 51, 51, 44); tile.append(mark); }
        });
        return tile;
      }));
      const clear = button("quiet", { textContent: say("games.clear"), onclick: async () => {
        if (!clear.dataset.sure) { clear.dataset.sure = "1"; clear.textContent = say("games.clearSure"); return; }
        try { app.take(await run("drop", { all: true, screen: app.screenID })); app.closeSheet(); app.draw(); } catch (error) { app.toast(error.message); }
      } });
      sheet.replaceChildren(sheet.firstElementChild, ...(list.length ? [box] : [el("p", { textContent: say("games.none") })]), ...(!again && games.length ? [clear] : []));
    },

    /** A finished game on the board, to go through, take up again or delete. */
    look(game) {
      const { table } = app, { board } = table;
      app.playing?.leave?.();
      app.playing = { leave() {}, me: game.color, saved: { step: game.kind === "computer" ? game.step : 3 } };
      app.title(say("games"));
      board.clean(); board.clearMarks(); board.shade(0, 0); board.sink(0, 0);
      table.aiming = false; table.ready(false); table.turn(""); table.onSkip = null; table.onIdle = null;
      table.seat("them", { face: game.kind === "computer" ? whoOf(game.step) : undefined, name: game.name, color: 3 - game.color, dots: game.kind === "computer" ? game.step : undefined, seal: game.kind === "person" ? [...game.name][0] : "" });
      table.seat("me", { name: say("you"), color: game.color, seal: app.mark });
      table.say("");
      app.keys([]);
      app.screen("play");
      const show = (to) => {
        board.clean(); board.mark({ bands: [] });
        board.show(game.moves.slice(0, to), colorOf);
        const end = to === game.moves.length && replay(game.moves, game.renju).five;
        if (end) board.mark({ line: { points: end, ink: game.result === "won" ? "gold" : "ivory", part: 1 } });
        if (to === game.turn + 1 && game.turn >= 0) { board.mark({ ring: game.moves[game.turn], ringPart: 1, hold: game.instead, ghost: game.instead >= 0 ? game.moves[game.turn] : -1, bands: game.result === "lost" ? meant(game, { turn: game.turn, instead: game.instead, kind: game.why }) : [] }); table.say(say(game.result === "won" ? "why.them" : why(game, { turn: game.turn, instead: game.instead, kind: game.why })), "turned"); }
        else table.say("");
      };
      const from = game.turn >= 0 ? game.turn + 1 : game.moves.length;
      const can = game.result === "lost" && game.turn >= 0;
      const drop = async () => { try { app.take(await run("drop", { key: game.key, screen: app.screenID })); app.home(); } catch (error) { app.toast(error.message); } };
      app.panel({
        title: say(`result.${game.result}`), tone: game.result === "won" ? "gold" : "", why: "",
        main: can ? { label: "end.again", press: () => { app.backStage = 99; app.goBack({ step: game.kind === "computer" ? game.step : app.player.step, mine: game.color, renju: game.renju, moves: game.moves, of: game.key, turn: game.turn, instead: game.instead, why: game.why }); } } : { label: "end.home", press: () => app.home() },
        side: [can && { label: "end.home", press: () => app.home() }, { label: "delete", sure: "delete.sure", press: drop }].filter(Boolean),
        strip: { length: game.moves.length, at: from, turned: game.turn, move: show },
      });
      show(from);
    },

    async ranks() {
      const sheet = app.sheet(say("ranks"), [el("p", { textContent: "…" })]);
      let now;
      try { now = await run("ranks"); } catch (error) { sheet.lastElementChild.textContent = error.message; return; }
      if (!sheet.open) return;
      const { player } = app, body = el("div");
      const row = (each) => el("div", { className: each.mine ? "mine" : "" }, el("span", { className: "place", textContent: each.place }), el("span", { className: "grow", textContent: each.mine ? say("you") : each.name || say("someone") }), el("span", { textContent: each.score }));
      const draw = (which) => {
        const list = now[which], few = which === "week" ? now.few : now.fewEver;
        body.replaceChildren(
          ...(few && which === "week" ? [el("div", { className: "rows" }, el("div", {}, el("span", { className: "grow", textContent: say("ranks.mineNow") }), el("b", { textContent: now.mine[0] })), el("div", {}, el("span", { className: "grow", textContent: say("ranks.mineLast") }), el("b", { textContent: now.mine[1] }))), el("p", { textContent: say("ranks.few") })]
            : [el("div", { className: "rows" }, ...list.map(row)), el("p", { textContent: say(few ? "ranks.fewEver" : which === "week" ? "ranks.week.line" : "ranks.ever.line") })]));
      };
      draw("week");
      const own = [["own.top", player.top ? el("span", { className: "topped" }, `${say(`name.${whoOf(player.top - 1)}`)} `, el("span", { className: "dots" }, ...stepDots(player.top - 1))) : "–"], ["own.back", player.back], ["own.games", player.games], ["own.wins", player.wins], ["own.run", player.longest]];
      sheet.replaceChildren(sheet.firstElementChild, picks([["week", say("ranks.week")], ["ever", say("ranks.ever")]], "week", draw), body,
        el("h3", { textContent: say("own") }), el("div", { className: "rows" }, ...own.map(([key, value]) => el("div", {}, el("span", { className: "grow", textContent: say(key) }), el("b", {}, value instanceof Node ? value : String(value)))))); 
    },
  };
  return lists;
}
