// The app around the games: the first screen, the sheets, what is kept on the
// server, and which game is on the table.
import { context, go, on, recall, remember, words } from "./leafen.js";
import { run, today } from "./today.js";
import { load, thumb } from "./board.js";
import { icon, sign } from "./icons.js";
import { PAD } from "./board.js";
import { bakeLeaves, bakeSun, dress as dressScene, drift, enliven, party, unfold, unhold } from "./light.js";
import { BLACK, WHITE, colorOf, other } from "./rules.js";
import { read, written } from "./signs.js";
import { Solo } from "./solo.js";
import { loud, sound } from "./sound.js";
import { $, Table, el, sentences, stepDots, whoOf, widen } from "./table.js";
import { FOES, HIGHEST, thingOf } from "./foes.js";
import { STONES, boardOf } from "./looks.js";
import { fill, inStyle } from "./stones.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const word = await words();
// Words are named by where they stand, "why.five"; in the files that is one name, "why-five".
const say = (key, values) => word(key.replaceAll(".", "-"), values);
const bowls = {};
const root = document.documentElement, body = document.body;
const letters = () => crypto.randomUUID().replaceAll("-", "").slice(0, 20);
const wise = () => app.player.solo >= 100;
const button = (className, given, ...inside) => el("button", { type: "button", className, ...given }, ...inside);
const merge = (into, more) => { for (const [key, value] of Object.entries(more)) into[key] = value && typeof value === "object" && !Array.isArray(value) ? merge({ ...into[key] }, value) : value; return into; };
const chip = (label, press, sign, given = {}) => button("chip", { onclick: () => { sound.press(); press(); }, ...given }, ...(sign ? [icon(sign)] : []), el("span", { textContent: label }));

export const app = {
  going: [], go, say, el, icon, sign, button, chip, letters, table: null, solo: null,
  player: { solo: 0, step: 0 }, settings: {}, screenID: "",

  // ————— What the server keeps
  /** What was solved and is still on its way to the server is solved. */
  owed() { const { day } = app.state; if (day && app.solves.some((each) => each.day === day.day)) day.solved = true; },
  take(home) {
    if (!home) return;
    if (home.screen) { app.screenID = home.screen; void remember("screen", home.screen); }
    const moved = app.goesOn(home);
    app.state = home; app.player = home.player; app.settings = home.player.settings ?? {};
    for (const mine of [...app.going, app.patch ?? {}]) app.settings = home.player.settings = merge({ ...app.settings }, mine); // what was just set and may not have got there yet
    if (app.settings.saw && !Array.isArray(app.settings.saw)) app.settings.saw = Object.values(app.settings.saw); // a list once kept as something else
    app.owed();
    void remember("home", home);
    app.dress();
    app.feats?.look();
    for (const slot of moved) app.wentOn(slot);
  },
  /** The save each game here goes on from: what is played is sent as played after it, and another device's save in between shows. */
  base: {},
  /** Lays what waits here over what the server told, and answers which games went on elsewhere since. */
  goesOn(home) {
    const moved = [];
    for (const slot of ["main", "chosen", "back", "climb", "pair"]) {
      const there = home.solo[slot], now = home.went?.[slot] ?? { n: 0, mark: there ? `first:${there.id}:${there.moves}` : "" }, was = app.base[slot];
      if (app.unsent[slot]?.length) { // it goes in after this, and only then it shows whether another device went on
        const last = app.unsent[slot].at(-1);
        home.solo[slot] = last; if (last.over) delete home.solo[slot];
      } else if (was && now.n < was.n) { // an answer from before the last save
        home.solo[slot] = app.state?.solo?.[slot]; if (!home.solo[slot]) delete home.solo[slot];
      } else {
        if (was && was.mark !== now.mark) moved.push(slot);
        app.base[slot] = now;
      }
    }
    return moved;
  },
  /** Another device went on with a game: that one stands. lost: stones were put here, too, and gave way to it. */
  wentOn(slot, lost = false) {
    const here = body.dataset.screen === "play" && (slot === "pair" ? app.pair && app.playing === app.pair : app.playing === app.solo && app.solo.slot === slot) && (lost || !document.body.classList.contains("ended"));
    if (here) { if (!app.state.solo[slot]) void app.home(); else if (slot === "pair") app.pair.begin(); else void app.resume(slot); }
    if (here || lost) app.toast(say(lost ? "went.instead" : "went.on"), lost ? 8000 : 4000);
  },
  /** Asks how things stand, as when one comes back to it: another device may have gone on meanwhile. */
  async fresh() {
    if (app.guest || !app.state || app.cut || performance.now() - (app.freshAt ?? -1e9) < 3000) return;
    app.freshAt = performance.now();
    try { await app.send(); if (app.cut) return; app.take(await run("look", { screen: app.screenID })); if (body.dataset.screen === "home") app.draw(); } catch { /* what is known stays */ }
  },
  /** Keeps a game: what can't reach the server waits, and is sent once it can. */
  async keep(slot, saved, over = false, answer = false) {
    const game = { id: saved.id, step: saved.step, mine: saved.mine, renju: saved.renju, moves: written(saved.moves), chosen: !!saved.chosen, undone: !!saved.undone, resigned: !!saved.resigned, ladder: 2, ...(saved.base ? { base: saved.base } : {}), ...(saved.of ? { of: saved.of, from: saved.from } : {}) };
    const waits = app.unsent[slot] ?? [], last = waits.at(-1), on = last?.id === game.id && !last.sent; // one that never left is only longer now
    Object.assign(game, { over, answer: answer && last?.id !== game.id, mark: on ? last.mark : letters(), after: on ? last.after : last ? [last.after[0], ...last.after.slice(1), last.mark].filter((mark, i, all) => i === 0 || i >= all.length - 500) : [app.base[slot]?.mark ?? ""] });
    if (over && (slot === "main" || slot === "climb")) game.end = saved.resigned || app.solo.saved?.id !== saved.id ? -1 : app.solo.game.five ? (app.solo.game.board[app.solo.game.five[0]] === saved.mine ? 1 : -1) : 0; // how far it moves one, should the server not hear of it before the game is opened again
    app.unsent[slot] = [...waits.filter((each) => each.id !== game.id), game];
    void remember("unsent", app.unsent);
    if (app.state) { app.state.solo = { ...app.state.solo, [slot]: game }; if (over) delete app.state.solo[slot]; } // one that is over isn't there to go on with, though the server may not know yet
    return app.send();
  },
  /** What is asked of the server, or that it can't be reached: never a wait without an end. */
  async reached(ask) {
    const lost = () => Object.assign(new Error(say("cut")), { code: "offline" });
    if (!navigator.onLine) throw lost();
    let stop, late;
    const cut = new Promise((_, no) => { stop = () => no(lost()); addEventListener("offline", stop); late = setTimeout(stop, 20000); });
    try { return await Promise.race([ask(), cut]); } finally { removeEventListener("offline", stop); clearTimeout(late); }
  },
  unsent: {}, solves: [], sending: null,
  send() {
    if (!app.screenID) return Promise.resolve(); // the server hasn't answered yet, and takes nothing from a screen it doesn't know: what waits is sent once it has
    app.sending ??= (async () => {
      const gave = new Set(); // games another device went on with
      await null; // so that this is "sending" before it can be done, even with nothing to send
      try {
        for (;;) {
          if (app.solves.length) { // problems of the day solved while cut off
            const [solved] = app.solves;
            try { const now = await app.reached(() => run("solve", solved)); if (now.day === app.state?.day?.day) app.state.day = now; } catch (error) {
              if (["unreachable", "timeout", "offline"].includes(error.code) || !error.code) throw error;
              app.toast(error.message); // refused, and said so
            }
            app.solves = app.solves.filter((each) => each !== solved);
            void remember("solves", app.solves);
            continue;
          }
          const slot = Object.keys(app.unsent).find((each) => app.unsent[each].length);
          if (!slot) break;
          const [game] = app.unsent[slot], was = app.player, { mark, after, answer, ...kept } = game;
          let home;
          game.sent = true;
          try { home = await app.reached(() => run("save", { screen: app.screenID, slot, mark, after, answer, game: kept })); } catch (error) {
            if (["unreachable", "timeout", "offline"].includes(error.code) || !error.code) throw error;
            home = null; // refused: it can't be kept as it is, and isn't tried again
          }
          // While that was on its way the game may have gone on: only what was sent is done with.
          app.unsent[slot] = app.unsent[slot].filter((each) => each !== game);
          void remember("unsent", app.unsent);
          if (home) {
            if (home.player.solo === was.solo + 1 && home.player.solo === 3) app.eased = home.eased;
            if (home.refused || home.went[slot]?.mark === mark) app.base[slot] = home.went[slot];
            app.take(home);
            if (home.refused) gave.add(slot);
            if (gave.has(slot) && !app.unsent[slot].length) { gave.delete(slot); app.wentOn(slot, true); }
          }
        }
        app.trouble(false);
      } catch { app.trouble(true); clearTimeout(app.later); app.later = setTimeout(() => app.send(), 6000); }
      finally { app.sending = null; }
    })();
    return app.sending;
  },
  trouble(is) { app.cut = is; app.heads(is ? say("away.short") : app.titled ?? ""); if (app.state) { $("trouble").hidden = !is; $("trouble").textContent = is ? say("away") : ""; } },
  async settle(key, found) {
    try { await run("settle", { key, turn: found.turn, instead: found.instead, why: found.kind }); if (app.state) app.take({ ...await run("look", { screen: app.screenID }) }); } catch { /* it is found again when the game is looked at */ }
  },
  /** Sets something of the person's: shown at once, kept behind it. */
  set(patch) {
    app.settings = app.player.settings = merge({ ...app.settings }, patch);
    app.dress();
    app.patch = merge(app.patch ?? {}, patch);
    clearTimeout(app.setting);
    app.waits();
    if (app.guest) return; // theirs stays in their own browser
    app.setting = setTimeout(() => { const settings = app.patch; app.patch = null; app.going.push(settings); const gone = () => { app.going = app.going.filter((each) => each !== settings); }; run("set", { settings }).then(() => { gone(); if (app.state && !app.guest) void remember("home", app.state); app.waits(); }, () => { gone(); app.patch = merge(settings, app.patch ?? {}); }); }, 300);
  },
  /** What was set and hasn't reached the server is still so when the game is opened again. */
  waits() { void remember("set", [...app.going, app.patch ?? {}].reduce((all, each) => merge(all, each), {})); },
  won(solo) { app.lastWon = true; if (solo.slot === "main") app.set({ losses: Math.max(0, (app.settings.losses ?? 0) - 1) }); }, // what was made easier for them goes a little at a time
  lost(solo) { app.lastWon = false; app.set({ lost: (app.settings.lost ?? 0) + 1, ...(solo.slot === "main" ? { losses: Math.min(6, (app.settings.losses ?? 0) + 1) } : {}) }); },

  // ————— How it looks
  dress() {
    sound.set(loud(app.settings), !!app.settings.shake, app.settings.music !== false); sound.room(body.dataset.screen === "play", root.dataset.theme === "dark");
    for (const key of document.querySelectorAll("button.sound")) { key.replaceChildren(icon(loud(app.settings) ? "loud" : "quiet")); key.ariaLabel = say(loud(app.settings) ? "sound.off" : "sound.on"); }
    if (app.table) { app.table.once = !!app.settings.once; app.table.board.coords = !!app.settings.coords; app.table.board.look = thumb.look = boardOf(app.settings); app.table.board.made = thumb.made = app.settings.stones in STONES ? app.settings.stones : "shell"; wears(); }
    if (body.dataset.screen === "home") requestAnimationFrame(() => app.enliven?.());
    const looks = `${thumb.look} ${thumb.made}`;
    if (app.looks && app.looks !== looks && app.state && body.dataset.screen === "home") requestAnimationFrame(() => app.draw()); // the small boards of the list, too
    app.looks = looks;
  },
  screen(name) {
    app.trying?.stop(true);
    if (name === "play" && app.returning) { const { end } = app.returning; app.returning = null; body.classList.remove("returning"); end?.(); }
    sound.room(name === "play", root.dataset.theme === "dark");
    if (name === "home") app.party?.stop();
    if (name === "home" && body.dataset.screen === "play" && !$("play").hidden && !calm.matches && app.table.board.cell) return app.folds();
    if (name === "home") { unhold(); document.querySelector(".bare")?.remove(); for (const each of document.querySelectorAll("#home .scene i")) each.style.removeProperty("mask"); }
    if (name === "play" && body.dataset.screen === "home" && !$("home").hidden && !calm.matches) { // the painting comes nearer and gives way
      const home = $("home"), done = () => { home.classList.remove("leaving"); if (body.dataset.screen !== "home") home.hidden = true; body.classList.remove("arriving"); };
      body.dataset.screen = name; $("play").hidden = false; home.classList.add("leaving"); body.classList.add("arriving");
      clearTimeout(app.leaving); app.leaving = setTimeout(done, 1500); app.left = done;
    }
    if (body.dataset.screen !== name) { $("home").classList.remove("leaving"); body.classList.remove("arriving"); body.dataset.screen = name; $("home").hidden = name !== "home"; $("play").hidden = name !== "play"; }
    body.classList.remove("raw"); if (body.classList.contains("waits")) requestAnimationFrame(() => body.classList.remove("waits")); // the room is there first, then its words, in their place
    app.dust(name === "home"); if (name === "home") requestAnimationFrame(app.enliven);
    if (name === "play") { app.closePanel(); void app.table.layout(root.dataset.theme === "dark"); app.things(); if (body.classList.contains("arriving")) {
      const rises = unfold(document.querySelector("#home .scene"), $("stage"), app.table.board.cell, app.table.board.edge, performance.now() - (app.chose ?? -1e9) < 600 ? 170 : 0);
      app.risen = rises?.finished.catch(() => {});
      if (rises) { clearTimeout(app.leaving); rises.finished.then(() => { app.leaving = setTimeout(app.left, 560); }, app.left); } // the first screen stays till the board stands, however slowly
    } }
  },
  /** The way back to the first screen: what stands around the board goes, and the board lies down again. */
  async folds() {
    const home = $("home"), play = $("play"), scene = document.querySelector("#home .scene");
    clearTimeout(app.leaving);
    for (const each of $("stage").getAnimations()) each.finish();
    unhold();
    document.querySelector(".bare")?.remove(); for (const each of document.querySelectorAll("#home .scene i")) each.style.removeProperty("mask");
    sound.room(false, root.dataset.theme === "dark");
    body.classList.remove("arriving"); home.classList.remove("leaving");
    body.dataset.screen = "home"; home.hidden = false; body.classList.add("returning");
    app.table.board.shade?.(0, 0);
    const token = app.returning = {};
    await Promise.race([app.enliven(), new Promise((go) => { setTimeout(go, 160); })]); // the painting shows the game that is going on before the board lies down in it
    if (app.returning !== token) return;
    const lies = unfold(scene, $("stage"), app.table.board.cell, app.table.board.edge, 0, true);
    const done = () => { if (app.returning !== token) return; app.returning = null; body.classList.remove("returning"); if (body.dataset.screen === "home") { play.hidden = true; app.dust(true); app.enliven(); } };
    if (!lies) return void done();
    app.returning.end = lies.end; void lies.finished.then(done, done);
  },
  title(text = "") { app.titled = text; if (!app.cut) app.heads(text); },
  /** On one line between the keys, in smaller letters where it is long. */
  heads(text) {
    const title = $("title");
    title.textContent = text; title.style.fontSize = ""; title.style.whiteSpace = "nowrap";
    let size = Number.parseFloat(getComputedStyle(title).fontSize);
    while (title.scrollWidth > title.clientWidth + 1 && size > 12) title.style.fontSize = `${size -= 1}px`;
    if (title.scrollWidth > title.clientWidth + 1) title.style.whiteSpace = "";
  },
  toast(text, stays = 3600) { const line = $("say"); line.textContent = text; line.hidden = false; const at = () => line.style.setProperty("--board", `${$("stage").getBoundingClientRect().top + 10}px`); at(); setTimeout(at, 60); setTimeout(at, 400); clearTimeout(app.toasted); app.toasted = setTimeout(() => { line.hidden = true; }, stays); },
  /** alone: the keys are an answer to give, with nothing to place meanwhile. */
  keys(list, alone = false) {
    $("keys").classList.toggle("alone", alone);
    const box = document.querySelector("#keys .more"), key = JSON.stringify(list.map(({ id, off }) => [id, off]));
    app.pressKeys = Object.fromEntries(list.map((each) => [each.id, each]));
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const known = new Map([...box.children].map((each) => [each.id, each]));
    box.replaceChildren(...list.map(({ id, icon: sign, label, off, small }) => {
      const made = known.get(id) ?? el("button", { type: "button", className: "chip", id, onclick: () => { sound.press(); app.pressKeys[id]?.press(); } }, sign === "black" || sign === "white" ? el("i", { className: `own ${sign} onKey` }) : icon(sign), ...(small || id === "more" ? [] : [el("span", { textContent: say(label) })]));
      made.ariaLabel = say(label);
      made.disabled = !!off;
      return made;
    }));
    // Where the words of the keys have no room, their signs tell enough.
    const narrow = () => { box.classList.remove("signs"); if ([...box.children].some((each) => { const own = each.getBoundingClientRect(); return each.scrollWidth > each.clientWidth + 1 || [...each.children].some((part) => { const box = part.getBoundingClientRect(); return box.width && (box.right > own.right - 6 || box.left < own.left + 6); }); }) || box.scrollWidth > box.clientWidth + 1) box.classList.add("signs"); };
    app.fitKeys = narrow;
    if (box.clientWidth) narrow(); else requestAnimationFrame(narrow);
    void document.fonts?.ready.then(() => { if (box.isConnected) narrow(); }); // the letters of some languages come a little later
  },

  // ————— The first screen
  async home() {
    app.playing?.leave?.();
    app.playing = null; $("say").hidden = true;
    app.closePanel(); app.closeSheet();
    app.draw();
    app.screen("home");
    void go("");
    try { await app.send(); if (!app.cut) { app.take(await run("look", { screen: app.screenID })); if (body.dataset.screen === "home") app.draw(); } } catch { /* what is known stays */ }
  },
  draw() {
    const { state, player, settings } = app;
    if (!state) return;
    const n = player.solo, main = state.solo?.main, upcoming = main ?? { step: app.stands.step }, who = whoOf(upcoming.step);
    const later = settings.since !== undefined && state.day && state.day.day > settings.since;
    if (settings.since === undefined && state.day) app.set({ since: state.day.day });
    const key = $("go");
    key.querySelector("b").textContent = say(main ? "goOn" : "play");
    const small = key.querySelector("small"), face = key.querySelector(".face");
    small.replaceChildren(...(n > 0 || main ? [el("span", { textContent: say(`name.${who}`) }), ...(n >= 3 ? [el("span", { className: "dots onKey" }, ...stepDots(upcoming.step))] : [])] : []));
    face.hidden = !(n > 0 || main);
    key.querySelector(".own")?.remove(); if (face.hidden) key.prepend(el("i", { className: "own black" }));
    if (!face.hidden && face.dataset.who !== who) { face.dataset.who = who; face.dataset.look = "plain"; face.replaceChildren(el("img", { className: "plain", src: `./art/face-${who}-plain.webp`, alt: "" })); }
    $("anew").hidden = !main; $("anew").textContent = say("anew"); $("anew").dataset.sure = "";
    $("knows").hidden = n > 0 || !!main; $("knows").textContent = say("knows");
    const cards = [];
    const card = (art, title, line, press, due, extra) => cards.push(button("card", { onclick: () => { sound.press(); press(); } }, el("span", { className: "art" }, art), el("span", {}, el("b", { textContent: title }), ...(line ? [el("small", { textContent: line })] : [])), ...(due ? [el("span", { className: "due", textContent: due })] : []), ...(extra ? [extra] : [])));
    const small_ = (moves, turned, mine) => { const canvas = el("canvas"); queueMicrotask(() => requestAnimationFrame(() => thumb(canvas, moves, colorOf, turned, root.dataset.theme === "dark"))); void mine; return canvas; };
    app.friends?.cards(card, small_);
    if (state.solo?.chosen) card(small_(read(state.solo.chosen.moves), -1), say("chosen.goOn"), `${say(`name.${whoOf(state.solo.chosen.step)}`)}`, () => app.resume("chosen"));
    if (n >= 3 && app.friends) card(sign("friends"), say("friends"), say("friends.line"), () => app.friends.sheet());
    if (state.solo?.climb || app.climbing()) card(sign("climb"), say("climb"), say("climb.now", { won: app.climbing()?.won ?? 0, lost: app.climbing()?.lost ?? 0 }), () => app.climb());
    if (state.solo?.pair) card(small_(read(state.solo.pair.moves), -1), say("pair.goOn"), say("pair.line"), () => app.pair?.begin());
    if (state.solo?.back) card(small_(read(state.solo.back.moves), -1), say("back.goOn"), say(`name.${whoOf(state.solo.back.step)}`), () => app.resume("back"));
    else if (state.again > 0 && !(n >= 9 && state.kept > 0)) card(sign("again"), say("back.card"), say("back.count", { count: state.again }), () => app.lists?.games(true));
    if (app.days && (n >= 4 || n >= 2 && later)) app.days.card(card, small_);
    if (n >= 6 && app.book) app.book.card(card);
    if (n >= 7) card(sign("choose"), say("choose"), say("choose.line"), () => app.lists?.choose());
    if ((n >= 8 || player.back > 0) && state.kept > 0) card(sign("games"), say("games"), state.again > 0 && n >= 9 ? say("back.count", { count: state.again }) : say("games.count", { count: state.kept }), () => app.lists?.games());
    if (n >= 9 && app.lists) card(sign("ranks"), say("ranks"), [...(player.scored > 0 ? [`${say("skill")} ${player.skill}`] : []), app.feats ? app.feats.line() : say("ranks.line")].join(" · "), () => app.lists.ranks());
    const shape = cards.map((each) => each.querySelector("b").textContent).join("|"), had = new Map([...$("cards").children].map((each) => [each.querySelector("b").textContent, each.offsetTop]));
    if (app.shape !== undefined && app.shape !== shape && body.dataset.screen === "home" && !app.returning) { // a row came or went: a press that was meant for another isn't taken
      $("cards").inert = true; setTimeout(() => { $("cards").inert = false; }, 380);
      if (!calm.matches) requestAnimationFrame(() => { for (const each of cards) { const was = had.get(each.querySelector("b").textContent), way = { duration: 280, easing: "cubic-bezier(.2, .8, .3, 1)" }; if (was === undefined) each.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], way); else if (was !== each.offsetTop) each.animate([{ translate: `0 ${was - each.offsetTop}px` }, { translate: "0 0" }], way); } });
    }
    app.shape = shape;
    $("cards").replaceChildren(...cards);
    $("home").classList.toggle("lone", cards.length === 0);
    $("home").classList.toggle("full", cards.length > 0);
    $("home").classList.toggle("few", cards.length > 0 && cards.length < 4);
    $("home").classList.toggle("some", cards.length === 4 || cards.length === 5);
  },

  // ————— Games against the computer
  /** Where one stands, with the games counted that the server hasn't heard of yet. */
  get stands() {
    const now = { step: app.player.step, solo: app.player.solo };
    for (const { id, step, undone } of app.unsent.main ?? []) {
      if (!app.ends.has(id)) continue;
      now.solo++; now.step = undone ? step : Math.min(HIGHEST, Math.max(0, step + app.ends.get(id)));
    }
    return now;
  },
  ends: new Map(),
  begin() { return app.state?.solo?.main ? app.resume("main") : app.newMain(); },
  newMain() {
    const { step, solo } = app.stands;
    return app.start("main", { id: letters(), step, mine: solo % 2 === 0 ? BLACK : WHITE, renju: !!app.settings.renju, moves: [] }, { fresh: true });
  },
  /** A game after another, each a step stronger, till three are lost. */
  /** Where the climb stands, with what the server hasn't counted yet; null when it is over. */
  climbing() {
    let now = app.player.climb ?? null;
    for (const { over, end, step } of app.unsent.climb ?? []) {
      if (!over || end === undefined) continue;
      now = { step: Math.min(HIGHEST, step + (end > 0 ? 1 : 0)), won: (now?.won ?? 0) + (end > 0 ? 1 : 0), lost: (now?.lost ?? 0) + (end < 0 ? 1 : 0) };
      if (now.lost >= 3) now = null;
    }
    return now;
  },
  climb(mine = BLACK, renju = !!app.settings.renju) {
    if (app.state?.solo?.climb) return app.resume("climb");
    const step = app.climbing()?.step ?? Math.max(0, app.player.step - 4);
    return app.start("climb", { id: letters(), step, mine, renju, moves: [] }, { fresh: true });
  },
  start(slot, saved, how) {
    app.playing?.leave?.();
    app.playing = app.solo;
    app.title(slot === "back" ? say("back.title") : slot === "climb" ? `${say("climb")}${saved.renju ? ` · ${say("renju")}` : ""}` : slot === "chosen" ? say(saved.renju ? "renju" : "free") : saved.renju ? say("renju") : "");
    void go(slot === "main" ? "play" : `play/${slot}`);
    body.classList.remove("aims");
    return app.solo.open(slot, saved, how);
  },
  resume(slot) {
    const game = app.state?.solo?.[slot];
    if (!game) return app.home();
    if (slot === "back") app.backTries = 0;
    setTimeout(() => void app.fresh(), 0);
    return app.start(slot, { ...game, moves: read(game.moves) });
  },
  next(slot, saved) {
    if (slot === "climb") return (app.sending ?? Promise.resolve()).then(() => app.climb(other(saved.mine)));
    if (slot === "chosen") return app.start("chosen", { id: letters(), step: saved.step, mine: saved.mine, renju: saved.renju, chosen: true, moves: [] }, { fresh: true });
    return app.sending && !app.cut ? app.sending.then(() => app.newMain()) : app.newMain();
  },
  async anew() {
    const game = app.state?.solo?.main, key = $("anew");
    if (!game) return app.newMain();
    if (game.moves.length >= 4 && !key.dataset.sure) { key.dataset.sure = "1"; key.textContent = say(game.undone ? "choose.sure" : "anew.sure"); return; }
    await app.keep("main", { ...game, moves: read(game.moves), resigned: true }, true);
    app.lastWon = false; app.ends.set(game.id, -1);
    app.newMain();
  },
  /** Goes back into a finished game, to before the move that decided it. */
  goBack({ step, mine, renju, moves, of, turn, instead, why, first }) {
    app.backTries = 0;
    const guide = first && (why === "win" || why === "way" || why === "slow") ? 3 : 0;
    app.solo.guided = guide;
    app.solo.helped = false;
    return app.start("back", { id: letters(), step, mine, renju, moves: moves.slice(0, turn), of, from: turn, hold: instead }, { guide });
  },

  // ————— After a game
  panel({ title, tone = "", won = 0, dots, from, undone, why, asked, main, side, strip, curve, reserve }) {
    const box = $("after"), { board } = app.table, fresh = box.hidden;
    if (document.querySelector(".riser")) { for (const each of document.querySelectorAll(".riser")) each.remove(); for (const each of $("stage").getAnimations()) each.finish(); } // the board is about to move: no other rises to where it was
    box.replaceChildren();
    const result = el("div", { className: "result" });
    if (won) result.append(el("span", { className: "face small winner" }, el("span", { className: "seal" }, el("i", { className: `own ${won === WHITE ? "white" : "black"}` }))));
    const h2 = el("h2", { textContent: title }); h2.dataset.tone = tone;
    result.append(h2);
    if (dots !== null && dots !== undefined) {
      if (from >= 0 && dots < from && whoOf(from) !== whoOf(dots)) result.append(el("span", { className: "step" }, el("span", { textContent: undone || say("end.easier", { name: say(`name.${whoOf(dots)}`) }) }))); // without its stones: three of a weaker one would read as more
      else result.append(el("span", { className: "step" }, el("span", { textContent: undone || say("end.nextFoe", { name: say(`name.${whoOf(dots)}`) }) })));
    } else if (undone) result.append(el("span", { className: "step", textContent: undone }));
    box.append(result);
    result.classList.toggle("way", dots !== null && dots !== undefined && !undone);
    if (dots !== null && dots !== undefined && !undone) { // the whole way, three to each of the seven: it only ever grows as one wins
      const stones = Array.from({ length: 21 }, (_, i) => el("i", { className: i <= dots ? "full" : "" }));
      stones.forEach((stone, i) => { if (from >= 0 && i > from && i <= dots) { stone.classList.add("new"); stone.style.animationDelay = `${0.35 + 0.18 * (i - from - 1)}s`; } });
      result.lastElementChild.append(el("span", { className: "rail", role: "img", ariaLabel: `${dots + 1} / 21` }, ...Array.from({ length: 7 }, (_, i) => el("span", { className: "dots" }, ...stones.slice(i * 3, i * 3 + 3)))));
    }
    if (curve) box.append(curve);
    let to;
    box.append(el("p", { className: reserve ? "why reserve" : "why", hidden: !why }, ...sentences(why ?? "")));
    if (strip) {
      const slide = el("input", { type: "range", min: 0, max: strip.length, value: strip.at, ariaLabel: say("strip") });
      if (strip.turned >= 0) slide.style.setProperty("--turned-at", `${(strip.turned + 1) / strip.length * 100}%`);
      to = (value) => { slide.value = value; strip.move(Number(slide.value)); };
      slide.addEventListener("input", () => strip.move(Number(slide.value)));
      box.append(el("div", { className: "strip" }, button("plain", { ariaLabel: say("strip.back"), onclick: () => to(Number(slide.value) - 1) }, icon("back")), slide, button("plain", { ariaLabel: say("strip.on"), onclick: () => to(Number(slide.value) + 1) }, icon("next"))));
    }
    const opened = fresh ? performance.now() : 0, press = (what) => () => { if (performance.now() - opened < (strip ? 700 : 250) || box.hidden) return; sound.press(); what(); }; // a press meant for the board isn't taken
    if (asked) box.append(el("p", { className: "asked" }, ...sentences(asked)));
    box.append(button(asked ? "big asks" : "big", { textContent: say(main.label), onclick: press(main.press) }));
    if (side.length) box.append(el("div", { className: "side" }, ...side.map((each) => {
      const key = button("chip", { onclick: press(() => { if (each.sure && !key.dataset.sure) { key.dataset.sure = "1"; key.firstElementChild.textContent = say(each.sure); for (const other of key.parentElement.children) other.hidden = other !== key; clearTimeout(app.unsure); app.unsure = setTimeout(() => { if (!key.isConnected) return; delete key.dataset.sure; key.firstElementChild.textContent = say(each.label); for (const other of key.parentElement.children) other.hidden = false; }, 5000); app.fit(); return; } each.press(); }) }, el("span", { textContent: say(each.label) }));
      return key;
    })));
    // The board goes over to its new place as the paper comes up.
    const stage = $("stage"), was = stage.getBoundingClientRect().top, face = document.querySelector("#them .face"), tall = face.offsetHeight;
    box.hidden = false;
    body.classList.add("ended");
    for (let size = Number.parseFloat(getComputedStyle(h2).fontSize); h2.scrollWidth > h2.clientWidth + 1 && size > 16; size -= 1) h2.style.fontSize = `${size}px`; // on one line in every language
    app.fit();
    { const wide = body.classList.contains("wide"), top = innerHeight - box.offsetHeight - 40, ends = (what) => document.querySelector(what).getBoundingClientRect().bottom;
      body.classList.toggle("crowds", wide && top < ends("#them .face")); body.classList.toggle("nears", wide && top < ends("#them .name")); } // the paper covers who sits there, or only the name
    const moved = was - stage.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) app.party.shift(-moved);
    if (Math.abs(moved) > 1) for (const each of [stage, ...(body.classList.contains("across") ? [$("them")] : [])]) each.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2, .8, .3, 1)" });
    app.shrinks(face, tall);
    void board;
    return { to };
  },
  /** Whoever sits across grows or shrinks to where they now sit. */
  shrinks(face, tall) {
    if (!tall || !face.offsetHeight || Math.abs(face.offsetHeight - tall) < 2 || !body.classList.contains("across")) return;
    face.animate([{ scale: tall / face.offsetHeight }, { scale: 1 }], { duration: 300, easing: "cubic-bezier(.2, .8, .3, 1)" });
  },
  /** A long word: the one across gives way before the paper does. */
  fit() {
    const box = $("after");
    if (!box.hidden && body.classList.contains("wide")) return void body.classList.toggle("roomy", box.offsetTop > 56);
    if (box.hidden) return;
    const over = box.offsetTop + box.offsetHeight - innerHeight + Math.max(0, box.scrollHeight - box.clientHeight), sit = Number.parseFloat(getComputedStyle(body).getPropertyValue("--sit")) || 0;
    if (over <= 0) return;
    body.style.setProperty("--sit", `${Math.max(0, sit - over - 2)}px`);
    app.gave = (app.gave ?? 0) + over; body.classList.toggle("tight", app.gave > 40);
  },
  closePanel() {
    app.gave = 0;
    body.style.removeProperty("--sit"); body.classList.remove("tight", "crowds", "nears");
    app.party?.stop();
    if ($("after").hidden) return;
    const stage = $("stage"), was = stage.getBoundingClientRect().top, face = document.querySelector("#them .face"), tall = face.offsetHeight;
    body.classList.add("settles"); setTimeout(() => body.classList.remove("settles"), 260); $("after").hidden = true; body.classList.remove("ended");
    const moved = was - stage.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) for (const each of [stage, ...(body.classList.contains("across") ? [$("them")] : [])]) each.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 250, easing: "ease-out" });
    app.shrinks(face, tall);
  },

  // ————— Sheets
  sheet(title, inside, { onclose } = {}) {
    if ($("anew").dataset.sure) { $("anew").dataset.sure = ""; $("anew").textContent = say("anew"); } // what was asked is asked no more
    const sheet = $("sheet");
    app.sheets = (app.sheets ?? 0) + 1;
    $("say").hidden = true;
    app.onclose = onclose;
    sheet.replaceChildren(el("header", {}, el("h2", { textContent: title }), button("plain", { ariaLabel: say("close"), onclick: () => app.closeSheet() }, icon("close"))), ...inside);
    if (!sheet.open) { $("veil").hidden = false; sheet.show(); }
    sheet.scrollTop = 0;
    return sheet;
  },
  /** Fills a sheet with what the server has. While it can't be reached: what was there last, or why there is nothing, and it is asked again. */
  async fills(sheet, action, show, keep = true) {
    const at = app.sheets, line = sheet.lastElementChild, mine = () => sheet.open && app.sheets === at;
    let came = false, stands = false;
    const meanwhile = async () => {
      if (came || stands || !mine()) return;
      stands = true;
      const known = keep ? await recall(action) : undefined;
      if (came || !mine()) return;
      if (known) { show(known); sheet.firstElementChild.after(el("p", { textContent: say("away.short") })); } else line.textContent = say("cut");
    };
    const late = setTimeout(meanwhile, 2500);
    while (mine()) {
      try {
        const now = await app.reached(() => run(action));
        came = true; clearTimeout(late);
        if (keep) void remember(action, now);
        if (mine()) show(now);
        return;
      } catch { await meanwhile(); await new Promise((go) => { setTimeout(go, 3000); }); }
    }
  },
  closeSheet() { const sheet = $("sheet"); if (!sheet.open) return false; sheet.close(); app.chose = performance.now(); $("veil").hidden = true; app.onclose?.(); app.onclose = null; return true; },
  toggle(label, line, is, change) {
    const row = button("", { role: "switch", ariaChecked: String(is), onclick: () => { is = !is; row.ariaChecked = String(is); sound.press(); change(is); } }, el("span", { className: "grow" }, el("span", { textContent: label }), ...(line ? [el("small", { textContent: line })] : [])), el("span", { className: "switch" }));
    return row;
  },
  more(list) {
    app.sheet(say("more"), [el("div", { className: "rows" }, ...list.map(({ label, sign = "door", is, sure, press }) => {
      if (is !== undefined) return app.toggle(say(label), "", is, press);
      const words = el("span", { className: "grow", textContent: say(label) });
      const row = button("", { onclick: () => { if (sure && !row.dataset.sure) { row.dataset.sure = "1"; words.textContent = say(sure); return; } sound.press(); app.closeSheet(); press(); } }, words, icon(sign));
      return row;
    }))]);
  },
  /** What stands beside the board where there is room for it. */
  things() {
    const step = app.playing?.saved?.step; body.style.setProperty("--thing", step >= 0 && body.classList.contains("across") ? `url("${new URL(`./art/side-${thingOf(step)}.webp`, import.meta.url)}")` : "none");
    const mine = app.playing?.me ?? BLACK;
    const set = (id, name) => {
      const box = $(id), made = app.table.board.made, bowl = name.startsWith("bowl"), key = bowl ? `${name} ${made}` : name;
      if (box.dataset.shows === key) return;
      box.dataset.shows = key;
      if (!bowl) { box.style.backgroundImage = `url("./art/prop-${name}.webp")`; return; }
      bowls[key] ??= load(`prop-${name}`).then((image) => fill(image, made, name.endsWith("white"))).catch(() => `./art/prop-${name}.webp`);
      void bowls[key].then((url) => { if (box.dataset.shows === key) box.style.backgroundImage = `url("${url}")`; });
    };
    set("thing-a", mine === BLACK ? "bowl-white" : "bowl-black"); set("thing-b", thingOf(app.playing?.saved?.step ?? app.player.step)); set("thing-c", mine === BLACK ? "bowl-black" : "bowl-white");
    if (!body.classList.contains("wide")) return;
    const at = $("stage"), box = { left: at.offsetLeft + $("play").offsetLeft, top: at.offsetTop + $("play").offsetTop, height: at.offsetHeight }, high0 = box.height, room = box.left - 16, size = Math.min(190 * Math.max(1, high0 / 900), Math.max(90, room - 16));
    const top = box.top, high = box.height;
    [["thing-a", 0.02, 1], ["thing-b", 0.5, 0.82], ["thing-c", 0.98, 1]].forEach(([id, way, part]) => {
      const wide = size * part;
      Object.assign($(id).style, { width: `${wide}px`, height: `${wide}px`, left: `${Math.max(8, box.left - 22 - (room > 330 ? room * 0.28 : 0) - wide)}px`, top: `${top + (high - wide) * way}px`, display: room < 90 ? "none" : "" });
    });
  },
};
window.omok = app;

// ————— Setting out
const seen = (name) => new Promise((done) => { const image = new Image(); image.onload = image.onerror = done; image.src = `./art/${name}.webp`; });
/** Has the pictures of who is met next there before they sit down. */
app.meet = (...steps) => { for (const step of steps) if (step >= 0) for (const name of [...["plain", "blink", "think", "down", "wow", "glad", "sorry", "reach"].map((look) => `bust-${whoOf(step)}-${look}`), `prop-${thingOf(step)}`, `side-${thingOf(step)}`]) void seen(name); };
const told = await context;
const night = matchMedia("(prefers-color-scheme: dark)");
let theme = told.theme;
const wears = () => { const night = root.dataset.theme === "dark", stones = `${thumb.made} ${night}`; if (app.stones === stones) return; app.stones = stones; for (const [color, made] of Object.entries(inStyle(thumb.made, night))) root.style.setProperty(`--${color}-stone`, made); };
const dressRoom = () => { root.dataset.theme = theme ?? (night.matches ? "dark" : "light"); sound.room(body.dataset.screen === "play", root.dataset.theme === "dark"); if (app.table) wears(); if (app.table && body.dataset.screen === "play") { void app.table.layout(root.dataset.theme === "dark"); app.things(); } if (body.dataset.screen === "home") requestAnimationFrame(() => app.enliven?.()); if (body.dataset.screen === "home") app.draw(); };
root.dataset.theme = theme ?? (night.matches ? "dark" : "light");
on("context", (now) => { theme = now.theme; dressRoom(); });
night.addEventListener("change", dressRoom);
document.title = $("name").textContent = say("name");
$("put").append(el("span", { textContent: say("put") }));
app.table = new Table(); app.table.onWhy = () => app.fit();
app.table.board.onBurst = (points) => { const box = $("board").getBoundingClientRect(), stage = $("stage").getBoundingClientRect(); const at = points.map(([x, y]) => [box.left + PAD + x, box.top + PAD + y]), light = $("glory");
  app.party.burst(at, stage, () => {
    if (body.classList.contains("ended")) return [$("after").getBoundingClientRect()];
    const plate = $("words").firstElementChild;
    return $("words").dataset.tone === "cheer" && plate.checkVisibility?.({ opacityProperty: true }) !== false ? [plate.getBoundingClientRect()] : [];
  }, app.weight ?? 1); app.weight = 1;
  light.style.setProperty("--x", `${at[2][0]}px`); light.style.setProperty("--y", `${at[2][1]}px`); app.table.glory(); const lands = app.table.proclaim(points); if (lands) setTimeout(() => app.party.parts($("words").firstElementChild.getBoundingClientRect()), lands); };
app.solo = new Solo(app, app.table);
const wide = widen();
// Nothing is shown before its picture and its letters are there, or a moment went by.
const ready = Promise.race([Promise.all([document.fonts.load("700 20px 'Gowun Batang'", document.title + say("play")), seen(`home-${wide ? "wide-" : "tall-"}${root.dataset.theme === "dark" ? "night" : "day"}`), seen("table")]), new Promise((done) => setTimeout(done, 2500))])
  .then(() => { body.classList.remove("raw"); app.meet(app.player.step); for (const name of ["board", "prop-bowl-black", "prop-bowl-white"]) void seen(name); });
app.dust = drift($("motes")); const alive = enliven(document.querySelector("#home .scene"));
new ResizeObserver(() => app.enliven()).observe(document.querySelector("#home .scene")); // the picture moves as the cards come in
/** What lies on the board of the first screen: the game that goes on there, back to front; without one, a few stones as painted. */
const laidOf = (game) => { const moves = game ? read(game.moves) : []; return !moves.length ? undefined : moves.map((point, turn) => [point % 15, Math.floor(point / 15), colorOf(turn) === WHITE ? 1 : 0]).sort((one, two) => one[1] - two[1] || one[0] - two[0]); };
app.enliven = () => { // and the name fits, however long it is there
  if (body.classList.contains("waits") && !app.state) return undefined; // the first screen isn't laid out yet
  alive();
  const dressed = dressScene(document.querySelector("#home .scene"), boardOf(app.settings), app.table.board.made, laidOf(app.state?.solo?.main ?? app.state?.solo?.chosen));
  const name = $("name"); name.style.fontSize = "";
  for (let size = Number.parseFloat(getComputedStyle(name).fontSize); name.scrollWidth > name.clientWidth && size > 18; size -= 2) name.style.fontSize = `${size}px`;
  return dressed;
};
 app.party = party($("party"));
for (const each of ["leaves", "homeleaves", "boardleaves"]) bakeLeaves($(each));
bakeSun($("roomsun"));
for (const key of document.querySelectorAll("button.sound")) key.addEventListener("click", () => { app.set({ sound: !loud(app.settings) }); sound.press(); });
const back = document.querySelector("#play .back");
back.append(icon("back")); back.ariaLabel = say("backHome");
app.back = () => { const from = app.playing?.list; void app.home(); from?.(); }; // a problem goes back to its list
back.addEventListener("click", () => app.back());
const cog = document.querySelector("#home .settings");
cog.append(icon("settings")); cog.ariaLabel = say("settings");
cog.addEventListener("click", () => app.lists?.settings());
$("go").addEventListener("click", () => { sound.press(); if (app.state) void app.begin(); });
$("anew").addEventListener("click", () => void app.anew());
$("knows").addEventListener("click", async () => { try { app.player = (await run("set", { knows: true })).player; app.state.player = app.player; app.settings = app.player.settings; app.draw(); } catch (error) { app.toast(error.message); } });
$("veil").addEventListener("click", () => app.closeSheet());
let resized;
addEventListener("resize", () => { clearTimeout(resized); resized = setTimeout(async () => { await app.table.layout(root.dataset.theme === "dark"); app.things(); app.fitKeys?.(); app.fit(); app.enliven(); }, 60); });
addEventListener("keydown", (event) => {
  if (event.key === "Escape") { if (!app.closeSheet() && body.dataset.screen === "play") app.back(); return; }
  if ($("sheet").open || body.dataset.screen !== "play" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (app.table.key(event)) { event.preventDefault(); return; }
  if (event.key.toLowerCase() === "u") app.pressKeys?.undo && !app.pressKeys.undo.off && app.pressKeys.undo.press();
  if (event.key.toLowerCase() === "m") app.set({ sound: !loud(app.settings) });
});
addEventListener("online", async () => { if (!app.screenID) return void app.begins?.(); clearTimeout(app.later); await app.sending; try { await app.send(); if (!app.cut) { app.take(await run("look", { screen: app.screenID })); if (body.dataset.screen === "home") app.draw(); } } catch { /* what is known stays */ } });
addEventListener("offline", () => app.trouble(true));
document.addEventListener("visibilitychange", () => { if (!document.hidden) void app.fresh(); });

await ready;
// What another way of holding the phone, the night, or a list shows is there before it is asked for: the server may be away by then.
const kept = [], keep = (names) => { for (const name of names) { const image = new Image(); image.src = new URL(`./art/${name}.webp`, import.meta.url).href; kept.push(image); } };
setTimeout(keep, 200, FOES.map(({ who }) => `face-${who}-plain`));
if (!navigator.connection?.saveData) setTimeout(() => FOES.forEach((_, i) => setTimeout(() => app.meet(i * 3), i * 500)), 4000); // whoever sits at a problem or a lesson is there while cut off, too
setTimeout(() => keep([...(root.dataset.theme === "dark" ? ["night", "day"] : ["day", "night"]).flatMap((time) => ["home", "home-wide", "room", "room-wide"].map((place) => `${place}-${time}`)), "table"]), 1500);
// A picture that could not come leaves its place empty rather than broken, and is asked for again once there is a way.
const missing = new Set();
document.addEventListener("error", ({ target }) => { if (target instanceof HTMLImageElement) { target.style.visibility = "hidden"; missing.add(target); } }, true);
addEventListener("online", () => { for (const image of missing) { image.addEventListener("load", () => { image.style.visibility = ""; }, { once: true }); image.src = image.src; } missing.clear(); });
const show = (open) => {
  const [place, which] = (open ?? "").split("/");
  if (place === "table" && app.friends) return app.friends.enter(which);
  if (place === "book" && app.book && /^[lfthb]\d+$/.test(which ?? "")) { if (app.playing === app.book) return undefined; const number = Number(which.slice(1)) - 1; return which[0] === "l" ? app.book.lesson(number) : app.book.open(which[0], number); }
  if (place === "day" && app.days) return app.playing === app.days ? undefined : app.days.open();
  if (place === "play" && which === "pair") return app.playing === app.pair ? undefined : app.state?.solo?.pair ? app.pair.begin() : app.home();
  if (place === "play") { const slot = which ?? "main"; if (app.playing === app.solo && app.solo.slot === slot) return undefined; return app.state?.solo?.[slot] ? app.resume(slot) : slot === "main" ? app.begin() : app.home(); }
  if (body.dataset.screen !== "home") return app.home();
  return undefined;
};
app.show = show;

const parts = await Promise.allSettled([import("./lists.js"), import("./days.js"), import("./friends.js"), import("./book.js"), import("./pair.js"), import("./review.js"), import("./trying.js"), import("./feats.js")]);
parts.forEach((part, i) => { if (part.status === "fulfilled") app[["lists", "days", "friends", "book", "pair", "review", "trying", "feats"][i]] = part.value.make(app); });
if (told.guest) await app.friends.guest(told.room);
else {
  app.unsent = (await recall("unsent")) ?? {}; app.solves = (await recall("solves")) ?? [];
  const waited = (await recall("set")) ?? {};
  const known = await recall("home");
  // What waits from before was on its way, or may have been.
  for (const game of Object.values(app.unsent).flat()) { game.sent = true; game.mark ??= letters(); if (game.end !== undefined) app.ends.set(game.id, game.end); }
  if (known?.done) { const waits = app.unsent; app.unsent = {}; app.goesOn(known); app.unsent = waits; app.goesOn(known); }
  for (const [slot, list] of Object.entries(app.unsent)) for (const game of list) game.after ??= [app.base[slot]?.mark ?? ""]; // kept before there were marks
  if (known && known.done) { app.state = known; app.player = known.player; app.settings = merge({ ...known.player.settings }, waited); if (!Array.isArray(app.settings.saw)) delete app.settings.saw; app.dress(); app.screen("home"); app.draw(); }
  let opening = false;
  const begin = async () => {
    if (opening) return;
    opening = true; clearTimeout(app.later);
    try {
      const home = await app.reached(async () => run("open", { before: (await recall("screen")) ?? "" }));
      app.take(home); // what was played while cut off goes in after it
      if (Object.keys(waited).length) app.set(waited);
      if (app.solves.length || Object.values(app.unsent).some((list) => list.length)) await app.send();
      if (app.cut) app.trouble(false);
      $("trouble").hidden = true; body.classList.remove("shut");
      if (body.dataset.screen !== "play") { app.screen("home"); app.draw(); }
      on("open", ({ open }) => show(open));
    } catch (error) {
      if (body.dataset.screen === "play") app.trouble(true); // it goes on, and is kept once there is an answer
      else { app.dress(); app.screen("home"); }
      $("trouble").hidden = false; $("trouble").textContent = error.message; body.classList.toggle("shut", !app.state); // nothing to press while nothing is known
      app.later = setTimeout(begin, 5000);
    } finally { opening = false; }
  };
  app.begins = begin;
  await begin();
}
