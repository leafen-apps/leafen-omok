// The sheets of the first screen: settings, whom to play, the games kept and the rankings.
import { run } from "./today.js";
import { FLAT, drawSeal, load, thumb } from "./board.js";
import { FOES } from "./foes.js";
import { BOARDS, OPENINGS, STONES, boardOf } from "./looks.js";
import { BLACK, WHITE, colorOf, replay } from "./rules.js";
import { meant, read, why } from "./signs.js";
import { loud, sound } from "./sound.js";
import { bakeStones } from "./stones.js";
import { calm, sharp, stepDots, whoOf } from "./table.js";

/** The middle of a board, near enough to tell its first stones apart. */
function corner(image, moves, night) {
  const canvas = document.createElement("canvas"), wide = image.clientWidth || 64, dpr = sharp(), b = canvas.getContext("2d", FLAT), cell = wide / 8, at = (p) => [(p % 15 - 3.5) * cell, (Math.floor(p / 15) - 3.5) * cell];
  canvas.width = canvas.height = Math.round(wide * dpr);
  b.scale(dpr, dpr);
  b.fillStyle = (BOARDS[thumb.look] ?? BOARDS.kaya).small[0]; b.fillRect(0, 0, wide, wide);
  if (night) { b.fillStyle = "rgba(60,26,6,.36)"; b.fillRect(0, 0, wide, wide); }
  b.fillStyle = "rgba(50,26,8,.5)";
  for (let i = 0; i < 8; i++) { b.fillRect((i + 0.5) * cell, 0, 1, wide); b.fillRect(0, (i + 0.5) * cell, wide, 1); }
  moves.forEach((p, turn) => { const [x, y] = at(p); b.beginPath(); b.arc(x, y, cell * 0.46, 0, 7); b.fillStyle = turn % 2 ? "#fdf6e6" : "#211a18"; b.fill(); b.strokeStyle = "rgba(40,18,4,.6)"; b.lineWidth = 0.8; b.stroke(); });
  image.src = canvas.toDataURL(); // twenty-six canvases would be as many layers
}
/** The two stones of a kind as pictures, made once. */
const made_ = new Map();
function pairOf(made, night, dpr) {
  const key = `${made} ${night} ${dpr}`;
  if (!made_.has(key)) { const across = Math.round(64 * dpr); made_.set(key, Object.assign(bakeStones(across, night, made, 1), { across })); }
  return made_.get(key);
}
/** A black and a white stone of a kind, side by side on the board there is. */
function twoStones(canvas, made, look, night) {
  const wide = canvas.clientWidth || 88, high = canvas.clientHeight || 60, dpr = sharp(), b = canvas.getContext("2d", FLAT), across = Math.round(Math.min(wide * 0.42, high * 0.86) * dpr), baked = pairOf(made, night, dpr), scale = across / baked.across;
  canvas.width = Math.round(wide * dpr); canvas.height = Math.round(high * dpr);
  const light = b.createLinearGradient(0, 0, canvas.width, canvas.height); light.addColorStop(0, BOARDS[look].small[0]); light.addColorStop(1, BOARDS[look].small[1]);
  b.fillStyle = light; b.fillRect(0, 0, canvas.width, canvas.height);
  if (night) { b.fillStyle = "rgba(60,26,6,.36)"; b.fillRect(0, 0, canvas.width, canvas.height); }
  [["black", 0.27], ["white", 0.73]].forEach(([color, part]) => {
    const x = canvas.width * part, y = canvas.height / 2, shade = baked.shade[0];
    const put = (image, dx, dy) => { const w = image.width * scale, h = image.height * scale; b.drawImage(image, x + dx - w / 2, y + dy - h / 2, w, h); };
    b.globalAlpha = 0.45; put(shade, 2 * dpr, 3 * dpr); b.globalAlpha = 1;
    put(baked[color][0], 0, 0);
  });
}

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
      const waits = Object.keys(STONES), warm = () => { const made = waits.shift(); if (made) { pairOf(made, dark(), sharp()); setTimeout(warm, 30); } }; // the stones to choose from, before they are asked for
      setTimeout(warm, 400);
      const rows = [
        app.toggle(say("settings.sound"), "", loud(settings), (is) => { app.set({ sound: is }); if (is) sound.stone(); }),
        ...(sound.hasMusic ? [app.toggle(say("settings.music"), "", settings.music !== false, (is) => app.set({ music: is }))] : []),
        ...(sound.canShake ? [app.toggle(say("settings.shake"), "", !!settings.shake, (is) => { app.set({ shake: is }); if (is) sound.stone(); })] : []),
        app.toggle(say("settings.once"), say("settings.once.line"), !!settings.once, (is) => app.set({ once: is })),
        ...(wise ? [
          app.toggle(say("settings.fours"), say("settings.fours.line"), settings.fours !== false, (is) => app.set({ fours: is })),
          app.toggle(say("settings.coords"), "", !!settings.coords, (is) => { app.set({ coords: is }); void app.table.layout(dark()); }),
          app.toggle(say("settings.renju"), say("settings.renju.line"), !!settings.renju, (is) => app.set({ renju: is })),
        ] : []),
        ...(app.friends && player.solo >= 3 ? [app.toggle(say("settings.tell"), say("settings.tell.line"), player.tell, (is) => void run("set", { tell: is }).then((now) => { app.player.tell = now.player.tell; }, (error) => app.toast(error.message)))] : []),
        ...(player.scored > 0 || player.solo >= 9 ? [app.toggle(say("settings.nameless"), say("settings.nameless.line"), player.nameless, (is) => void run("set", { nameless: is }).then((now) => { app.player.nameless = now.player.nameless; }, (error) => app.toast(error.message)))] : []),
      ];
      if (player.solo > 0 && player.solo < 7) rows.unshift(button("", { onclick: () => { sound.press(); void run("set", { knows: true }).then((now) => { app.player = now.player; app.state.player = app.player; app.settings = app.player.settings; app.closeSheet(); app.draw(); }, (error) => app.toast(error.message)); } }, el("span", { className: "grow" }, el("span", { textContent: say("knows") }), el("small", { textContent: say("knows.line") })), app.icon("next")));
      rows.unshift(button("", { onclick: () => { sound.press(); lists.looks(); } }, el("span", { className: "grow" }, el("span", { textContent: say("looks") }), el("small", { textContent: say("looks.line") })), app.icon("next")));
      app.sheet(say("settings"), [el("div", { className: "rows" }, ...rows)]);
    },

    /** Any of the twenty-one, the rules, a color and the first stones; one's own step stays where it is. */
    choose() {
      const { player } = app, n = player.solo, last = app.settings.chosenLast, how = { step: last?.step ?? player.step, renju: app.settings.chosenRenju ?? !!app.settings.renju, mine: last?.mine ?? BLACK, opening: null };
      const sure = (key, left) => { if (!left || left.moves.length < 4 || key.dataset.sure) return true; key.dataset.sure = "1"; (key.querySelector("small") ?? key).textContent = say("choose.sure"); return false; }; // a game that was begun is not let go of unasked
      const steps = [], foes = FOES.map(({ who }, i) => el("div", { className: "foe" }, face(who), el("span", { className: "grow" }, el("b", { textContent: say(`name.${who}`) }), el("small", { textContent: say(`manner.${who}`) })), el("span", { className: "steps" }, ...[0, 1, 2].map((k) => {
        const step = i * 3 + k, each = button("chip", { ariaPressed: String(step === how.step), ariaLabel: `${say(`name.${who}`)} ${k + 1}`, onclick: () => { sound.press(); how.step = step; app.meet(step); for (const other of steps) other.ariaPressed = String(other === each); } }, el("span", { className: "dots" }, ...stepDots(step)));
        steps.push(each);
        return each;
      }))));
      const note = el("p", { textContent: say(how.renju ? "renju.line" : "free.line") });
      const stamps = [[1, "stamp.nine"], [2, "stamp.white"], [4, "stamp.renju"]].filter(([bit]) => player.stamps & bit).map(([, key]) => el("p", { textContent: `● ${say(key)}` }));
      const row = (sign, title, line, press, may) => button("", { onclick: (event) => { sound.press(); if (may && !may(event.currentTarget)) return; app.closeSheet(); press(); } }, app.icon(sign), el("span", { className: "grow" }, el("b", { textContent: title }), el("small", { textContent: line })));
      const others = n >= 10 ? [el("div", { className: "rows others" },
        row("climb", say("climb"), player.climb ? say("climb.now", { won: player.climb.won, lost: player.climb.lost }) : player.climbed ? say("climb.best", { count: player.climbed }) : say("climb.line"), () => app.climb(BLACK, how.renju)),
        row("pair", say("pair"), say("pair.line"), () => app.pair.begin(how.renju), (key) => sure(key, app.state.solo?.pair && !!app.state.solo.pair.renju !== how.renju ? app.state.solo.pair : null)))] : [];
      const play = button("big", { textContent: say("play"), onclick: () => {
        if (!sure(play, app.state.solo?.chosen)) return;
        app.set({ chosenLast: { step: how.step, mine: how.mine } });
        const { opening, ...set } = how, moves = opening ? read(opening.moves) : [];
        app.closeSheet();
        app.start("chosen", { id: app.letters(), chosen: true, ...set, moves, ...(opening ? { base: 3 } : {}) }, { fresh: true });
      } });
      app.sheet(say("choose"), [
        ...others,
        el("div", { className: "pairs" }, el("div", {}, el("h3", { textContent: say("choose.color") }), picks([[BLACK, say("black")], [WHITE, say("white")]], how.mine, (value) => { how.mine = value; })),
        el("div", {}, el("h3", { textContent: say("choose.rules") }), picks([[false, say("free")], [true, say("renju")]], how.renju, (value) => { how.renju = value; app.set({ chosenRenju: value }); note.textContent = say(value ? "renju.line" : "free.line"); }))), note,
        el("div", { className: "picks foes" }, ...foes), ...stamps,
        ...(n >= 8 ? [lists.openings(how)] : []),
        el("p", { textContent: say(app.state.solo?.chosen ? "choose.over" : "choose.note") }), el("div", { className: "stays" }, play),
      ]);
    },
    /** The twenty-six ways the first three stones may stand. */
    openings(how) {
      const made = [], choose = (opening, key) => { sound.press(); how.opening = opening; for (const each of made) each.ariaPressed = String(each === key); };
      const none = button("chip", { ariaPressed: "true", onclick: () => choose(null, none) }, el("span", { textContent: say("opening.none") }));
      made.push(none);
      const box = el("div", { className: "openings" }, ...OPENINGS.map((opening) => {
        const canvas = el("img", { alt: "" }), key = button("opening", { ariaPressed: "false", ariaLabel: `${opening.code} ${say(`opening.${opening.code.toLowerCase()}`)}`, onclick: () => choose(opening, key) }, canvas, el("small", { textContent: say(`opening.${opening.code.toLowerCase()}`) }), el("small", { className: "code", textContent: opening.code }));
        made.push(key);
        return key;
      }));
      const all = el("details", {}, el("summary", { textContent: say("opening") }), el("p", { textContent: say("opening.line") }), none, box);
      all.addEventListener("toggle", () => { if (all.open) requestAnimationFrame(() => all.scrollIntoView({ block: "start", behavior: calm.matches ? "auto" : "smooth" })); if (all.open) OPENINGS.forEach(({ moves }, i) => corner(box.children[i].firstElementChild, read(moves), dark())); });
      return all;
    },
    /** What the board and the stones are of: all there from the start. */
    looks() {
      const { settings } = app, now = { board: boardOf(settings), stones: settings.stones in STONES ? settings.stones : "shell" };
      const shown = el("canvas", { className: "tryout" }), paint = async () => {
        const { Board, PAD } = await import("./board.js"), own = new Board(shown);
        Object.assign(own, { look: now.board, made: now.stones });
        await own.layout(innerWidth >= 1000 ? 300 : Math.min(innerHeight < 900 ? 176 : 264, innerHeight - 160), dark()); // all of it, to its edges
        own.canvas.style.margin = `${-PAD}px`;
        own.show(read("hhihhgighigiijgfjhiffe"), colorOf);
      };
      const painters = [], waits = [], next = () => { const began = performance.now(); do waits.shift()?.(); while (waits.length && performance.now() - began < 14); if (waits.length) requestAnimationFrame(next); }; // a few at a time, so that the sheet comes up at once
      const row = (list, key) => el("div", { className: "looks" }, ...list.map((name) => {
        const canvas = el("canvas"), each = button("look", { ariaPressed: String(now[key] === name), onclick: () => {
          sound.press(); now[key] = name; app.set({ [key]: name });
          for (const other of each.parentElement.children) other.ariaPressed = String(other === each);
          for (const [of, again] of painters) if (of !== key) waits.push(again); // the small pictures of the other kind follow
          requestAnimationFrame(next); void paint();
        } }, canvas, el("small", { textContent: say(`${key}.${name}`) }));
        canvas.style.background = BOARDS[key === "board" ? name : now.board].small[0]; // the board of it is there at once
        const again = () => (key === "board" ? load(BOARDS[name].art).catch(() => null).then((grain) => thumb(canvas, read("hhihhg"), colorOf, -1, dark(), name, now.stones, grain)) : twoStones(canvas, name, now.board, dark()));
        waits.push(again); painters.push([key, again]);
        return each;
      }));
      app.sheet(say("looks"), [el("div", { className: "tries" }, shown), el("h3", { textContent: say("looks.board") }), row(Object.keys(BOARDS), "board"), el("h3", { textContent: say("looks.stones") }), row(Object.keys(STONES), "stones")]);
      requestAnimationFrame(() => { next(); setTimeout(paint, 320); });
    },

    async games(again = false) {
      const sheet = app.sheet(say(again ? "back.card" : "games"), [el("p", { textContent: "…" })]);
      return app.fills(sheet, "games", ({ games }) => {
      const lost = games.filter((each) => each.again === 1), list = again ? lost : games;
      // Two hundred of them: each is painted as it comes into sight.
      const waits = new Map(), sees = new IntersectionObserver((seen) => { for (const { isIntersecting, target } of seen) if (isIntersecting) { sees.unobserve(target); waits.get(target)?.(); waits.delete(target); } }, { rootMargin: "300px" });
      const later = (canvas, paint) => { waits.set(canvas, paint); sees.observe(canvas); };
      const box = el("div", { className: "kept" }, ...list.map((game) => {
        const canvas = el("canvas"), moves = read(game.moves), name = game.kind === "computer" ? say(`name.${whoOf(game.step)}`) : game.kind === "pair" ? say("pair") : game.kind === "guest" ? say("guest") : game.name || say("someone");
        const tile = el("div", {}, button("open", { onclick: () => { app.closeSheet(); lists.look({ ...game, moves, name }); } }, canvas, el("b", { textContent: name }), el("br"), el("span", { textContent: lists.ended(game) })));
        later(canvas, () => {
          thumb(canvas, moves, colorOf, game.turn, dark());
          if (game.again === 2) { const mark = el("canvas", { className: "mark", width: 102, height: 102 }), b = mark.getContext("2d", FLAT); drawSeal(b, 51, 51, 44); tile.append(mark); }
        });
        return tile;
      }));
      const clear = button("quiet", { textContent: say("games.clear"), onclick: async () => {
        if (!clear.dataset.sure) { clear.dataset.sure = "1"; clear.textContent = say("games.clearSure"); return; }
        try { app.take(await run("drop", { all: true, screen: app.screenID })); app.closeSheet(); app.draw(); } catch (error) { app.toast(error.message); }
      } });
      const parts = lost.length && app.player.solo >= 9 ? [picks([[false, say("games")], [true, say("back.card")]], again, (value) => { if (value !== again) void lists.games(value); })] : [];
      sheet.replaceChildren(sheet.firstElementChild, ...parts, ...(list.length ? [box] : [el("div", { className: "empty" }, app.sign("games"), el("p", { textContent: say("games.none") }))]), ...(!again && games.length ? [clear] : []));
      });
    },

    ended: (game) => (game.kind === "pair" && game.result !== "draw" ? say(game.result === "won" ? "pair.black" : "pair.white") : say(`result.${game.result}`)),

    /** A finished game on the board, to go through, take up again or delete. */
    look(game) {
      const { table } = app, { board } = table;
      app.playing?.leave?.();
      app.playing = { leave() {}, me: game.color, saved: { step: game.kind === "computer" ? game.step : 9 } };
      app.title(say("games"));
      board.clean(); board.clearMarks(); board.shade(0, 0); board.sink(0, 0);
      table.aiming = false; table.ready(false); table.turn(""); table.onSkip = null; table.onIdle = null;
      table.seat("them", { face: game.kind === "computer" ? whoOf(game.step) : undefined, name: game.kind === "pair" ? say("white") : game.name, color: 3 - game.color, dots: game.kind === "computer" ? game.step : undefined, seal: game.kind === "person" ? [...game.name][0] : "" });
      table.seat("me", { name: say(game.kind === "pair" ? "black" : "you"), color: game.color, seal: game.kind === "pair" ? undefined : app.mark });
      table.say("");
      app.keys([]);
      app.screen("play");
      const played = replay(game.moves, game.renju);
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
        title: lists.ended(game), tone: game.result === "won" ? "gold" : "", why: "",
        main: can ? { label: "end.again", press: () => { app.backStage = 99; app.goBack({ step: game.kind === "computer" ? game.step : app.player.step, mine: game.color, renju: game.renju, moves: game.moves, of: game.key, turn: game.turn, instead: game.instead, why: game.why }); } } : { label: "end.home", press: () => app.home() },
        side: [app.player.solo >= 9 && game.moves.length >= 6 && { label: "review", press: () => void app.review.open({ game: played, me: game.kind === "pair" ? 0 : game.color, found: game.turn >= 0 ? { turn: game.turn, instead: game.instead } : null, leave: () => { app.closePanel(); lists.look(game); } }) },
          can && { label: "end.home", press: () => app.home() }, { label: "delete", sure: "delete.sure", press: drop }].filter(Boolean),
        strip: { length: game.moves.length, at: from, turned: game.turn, move: show },
      });
      show(from);
    },

    /** Won and lost against each of the seven and people, with either color. */
    record() {
      const box = el("div", { className: "record" });
      void run("record").then(({ record }) => {
        const sum = (list) => list.reduce(([won, lost, drawn], each) => [won + each.won, lost + each.lost, drawn + each.drawn], [0, 0, 0]);
        const line = (head, list) => { const [won, lost, drawn] = sum(list), all = won + lost + drawn; return all ? [el("div", { className: "tally" }, head, el("span", { className: "bar", ariaLabel: `${won} : ${lost}` }, el("i", { style: `flex:${won}` }), el("u", { style: `flex:${drawn}` }), el("s", { style: `flex:${lost}` })), el("b", { textContent: `${won} : ${lost}` }))] : []; };
        const named = (...inside) => el("span", { className: "who" }, ...inside);
        box.replaceChildren(
          ...FOES.flatMap(({ who }, i) => line(named(face(who), el("span", { textContent: say(`name.${who}`) })), record.filter(({ foe }) => foe === i))),
          ...line(named(app.icon("person"), el("span", { textContent: say("own.people") })), record.filter(({ foe }) => foe === 7)),
          ...[[1, "black"], [2, "white"]].flatMap(([color, name]) => line(named(el("i", { className: `own plainly ${name}` }), el("span", { textContent: say(name) })), record.filter((each) => each.color === color))),
          ...(record.some(({ renju }) => renju === 1) ? [[0, "free"], [1, "renju"]] : []).flatMap(([renju, name]) => line(named(el("i", { className: "own none" }), el("span", { textContent: say(name) })), record.filter((each) => each.renju === renju))));
      }, () => {});
      return box;
    },

    async ranks() {
      const sheet = app.sheet(say("ranks"), [el("p", { textContent: "…" })]);
      return app.fills(sheet, "ranks", (now) => {
      const { player } = app, body = el("div");
      const row = (each) => el("div", { className: each.mine ? "mine" : "" }, el("span", { className: "place", textContent: each.place }), el("span", { className: "grow", textContent: each.mine ? say("you") : each.name || say("someone") }), ...(each.won + each.lost > 0 ? [el("small", { className: "rate", textContent: `\u2066${each.won} : ${each.lost} · ${Math.round(each.won / (each.won + each.lost) * 100)}%\u2069` })] : []), el("b", { textContent: each.score }));
      const draw = (which) => {
        const list = now[which], few = which === "week" ? now.few : now.fewEver;
        body.replaceChildren(
          ...(few && which === "week" ? [el("div", { className: "rows" }, el("div", {}, el("span", { className: "grow", textContent: say("ranks.mineNow") }), el("b", { textContent: now.mine[0] })), el("div", {}, el("span", { className: "grow", textContent: say("ranks.mineLast") }), el("b", { textContent: now.mine[1] }))), el("p", { textContent: say("ranks.few") })]
            : [el("div", { className: "rows" }, ...list.map(row)), el("p", { textContent: say(few ? "ranks.fewEver" : which === "week" ? "ranks.week.line" : "ranks.ever.line") })]));
      };
      draw("week");
      const own = [["own.top", player.top ? el("span", { className: "topped" }, `${say(`name.${whoOf(player.top - 1)}`)} `, el("span", { className: "dots" }, ...stepDots(player.top - 1))) : "–"], ["own.back", player.back], ...(player.climbed ? [["own.climbed", player.climbed]] : []), ["own.games", player.games], ["own.wins", player.wins], ["own.run", player.longest]];
      sheet.replaceChildren(sheet.firstElementChild, picks([["week", say("ranks.week")], ["ever", say("ranks.ever")]], "week", draw), body,
        el("h3", { textContent: say("own") }), ...(app.feats ? [el("div", { className: "rows feated" }, el("div", {}, el("span", { className: "grow", textContent: say("skill") }), el("b", { textContent: player.scored > 0 ? player.skill : "–" })), button("", { onclick: () => { sound.press(); app.feats.sheet(() => void lists.ranks()); } }, el("span", { className: "grow", textContent: say("feats") }), el("b", { textContent: app.feats.count() }), app.icon("next")))] : []), lists.record(), el("div", { className: "rows" }, ...own.map(([key, value]) => el("div", {}, el("span", { className: "grow", textContent: say(key) }), el("b", {}, value instanceof Node ? value : String(value)))))); 
      });
    },
  };
  return lists;
}
