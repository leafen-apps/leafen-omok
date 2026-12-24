// The app around the games: the first screen, the sheets, what is kept on the
// server, and which game is on the table.
import { context, go, on, recall, remember, run, words } from "./leafen.js";
import { thumb } from "./board.js";
import { icon } from "./icons.js";
import { PAD } from "./board.js";
import { bakeLeaves, bakeSun, drift, enliven, party, unfold } from "./light.js";
import { BLACK, WHITE, colorOf, other } from "./rules.js";
import { read, written } from "./signs.js";
import { Solo } from "./solo.js";
import { sound } from "./sound.js";
import { $, Table, el, sentences, stepDots, whoOf, widen } from "./table.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const word = await words();
// Words are named by where they stand, "why.five"; in the files that is one name, "why-five".
const say = (key, values) => word(key.replaceAll(".", "-"), values);
const root = document.documentElement, body = document.body;
const letters = () => crypto.randomUUID().replaceAll("-", "").slice(0, 20);
const wise = () => app.player.solo >= 100;
const button = (className, given, ...inside) => el("button", { type: "button", className, ...given }, ...inside);
const chip = (label, press, sign, given = {}) => button("chip", { onclick: () => { sound.press(); press(); }, ...given }, ...(sign ? [icon(sign)] : []), el("span", { textContent: label }));

export const app = {
  go, say, el, icon, button, chip, table: null, solo: null,
  player: { solo: 0, step: 0 }, settings: {}, screenID: "",

  // ————— What the server keeps
  take(home) {
    if (!home) return;
    if (home.screen) { app.screenID = home.screen; void remember("screen", home.screen); }
    app.state = home; app.player = home.player; app.settings = home.player.settings ?? {};
    void remember("home", home);
    app.dress();
    if (home.elsewhere && body.dataset.screen === "play" && app.playing === app.solo) app.elsewhere();
  },
  /** Keeps a game: what can't reach the server waits, and is sent once it can. */
  async keep(slot, saved) {
    const game = { id: saved.id, step: saved.step, mine: saved.mine, renju: saved.renju, moves: written(saved.moves), chosen: !!saved.chosen, undone: !!saved.undone, resigned: !!saved.resigned, ...(saved.of ? { of: saved.of, from: saved.from } : {}) };
    app.unsent[slot] = [...(app.unsent[slot] ?? []).filter((each) => each.id !== game.id), game];
    void remember("unsent", app.unsent);
    if (app.state) app.state.solo = { ...app.state.solo, [slot]: game };
    return app.send();
  },
  unsent: {}, sending: null,
  send() {
    app.sending ??= (async () => {
      await null; // so that this is "sending" before it can be done, even with nothing to send
      try {
        for (;;) {
          const slot = Object.keys(app.unsent).find((each) => app.unsent[each].length);
          if (!slot) break;
          const [game] = app.unsent[slot], was = app.player;
          let home;
          try { home = await run("save", { screen: app.screenID, slot, game }); } catch (error) {
            if (["unreachable", "timeout", "offline"].includes(error.code) || !error.code) throw error;
            home = null; // refused: it can't be kept as it is, and isn't tried again
          }
          // While that was on its way the game may have gone on: only what was sent is done with.
          app.unsent[slot] = app.unsent[slot].filter((each) => each !== game);
          void remember("unsent", app.unsent);
          if (home) {
            if (home.elsewhere) app.unsent = {};
            else if (home.player.solo === was.solo + 1 && home.player.solo === 3) app.eased = home.player.step < Math.min(8, Math.max(0, was.step + (app.lastWon ? 1 : -1)));
            const later = app.unsent[slot]?.at(-1);
            app.take(home);
            if (later) app.state.solo[slot] = later;
          }
        }
        app.trouble(false);
      } catch { app.trouble(true); clearTimeout(app.later); app.later = setTimeout(() => app.send(), 6000); }
      finally { app.sending = null; }
    })();
    return app.sending;
  },
  trouble(is) { app.cut = is; $("title").textContent = is ? say("away") : app.titled ?? ""; },
  async settle(key, found) {
    try { await run("settle", { key, turn: found.turn, instead: found.instead, why: found.kind }); if (app.state) app.take({ ...await run("look", { screen: app.screenID }) }); } catch { /* it is found again when the game is looked at */ }
  },
  /** Sets something of the person's: shown at once, kept behind it. */
  set(patch) {
    const merge = (into, more) => { for (const [key, value] of Object.entries(more)) into[key] = value && typeof value === "object" ? merge({ ...into[key] }, value) : value; return into; };
    app.settings = app.player.settings = merge({ ...app.settings }, patch);
    app.dress();
    app.patch = merge(app.patch ?? {}, patch);
    clearTimeout(app.setting);
    app.setting = setTimeout(() => { const settings = app.patch; app.patch = null; run("set", { settings }).catch(() => { app.patch = merge(settings, app.patch ?? {}); }); }, 300);
  },
  won(solo) { app.lastWon = true; if (solo.slot === "main") app.set({ losses: 0 }); },
  lost(solo) { app.lastWon = false; app.set({ lost: (app.settings.lost ?? 0) + 1, ...(solo.slot === "main" && solo.n >= 6 ? { losses: (app.settings.losses ?? 0) + 1 } : {}) }); },

  // ————— How it looks
  dress() {
    sound.set(!!app.settings.sound, !!app.settings.shake);
    for (const key of document.querySelectorAll("button.sound")) { key.replaceChildren(icon(app.settings.sound ? "loud" : "quiet")); key.ariaLabel = say(app.settings.sound ? "sound.off" : "sound.on"); }
    if (app.table) { app.table.once = !!app.settings.once; app.table.board.coords = !!app.settings.coords; }
  },
  screen(name) {
    if (name === "home") app.party?.stop();
    if (name === "home") { for (const box of [$("home"), document.querySelector("#home .scene")]) for (const each of box.getAnimations()) if (each.id === "unfold") each.cancel(); document.querySelector(".bare")?.remove(); }
    if (name === "play" && body.dataset.screen === "home" && !$("home").hidden && !calm.matches) { // the painting comes nearer and gives way
      const home = $("home"), done = () => { home.classList.remove("leaving"); if (body.dataset.screen !== "home") home.hidden = true; body.classList.remove("arriving"); };
      body.dataset.screen = name; $("play").hidden = false; home.classList.add("leaving"); body.classList.add("arriving");
      clearTimeout(app.leaving); app.leaving = setTimeout(done, 1050);
    }
    if (body.dataset.screen !== name) { $("home").classList.remove("leaving"); body.classList.remove("arriving"); body.dataset.screen = name; $("home").hidden = name !== "home"; $("play").hidden = name !== "play"; }
    body.classList.remove("raw"); if (body.classList.contains("waits")) requestAnimationFrame(() => body.classList.remove("waits")); // with its words in place
    app.dust(name === "home"); if (name === "home") requestAnimationFrame(app.enliven);
    if (name === "play") { app.closePanel(); void app.table.layout(root.dataset.theme === "dark"); app.things(); if (body.classList.contains("arriving")) unfold(document.querySelector("#home .scene"), $("stage"), app.table.board.cell); }
  },
  title(text = "") { app.titled = text; if (!app.cut) $("title").textContent = text; },
  toast(text) { const line = $("say"); line.textContent = text; line.hidden = false; clearTimeout(app.toasted); app.toasted = setTimeout(() => { line.hidden = true; }, 3600); },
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
  },

  // ————— The first screen
  async home() {
    app.playing?.leave?.();
    app.playing = null;
    app.closePanel(); app.closeSheet();
    app.screen("home");
    app.draw();
    void go("");
    try { await app.send(); if (!app.cut) { app.take(await run("look", { screen: app.screenID })); if (body.dataset.screen === "home") app.draw(); } } catch { /* what is known stays */ }
  },
  draw() {
    const { state, player, settings } = app;
    if (!state) return;
    const n = player.solo, main = state.solo?.main, upcoming = main ?? { step: player.step }, who = whoOf(upcoming.step);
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
    if (n >= 3 && app.friends) card(icon("person"), say("friends"), say("friends.line"), () => app.friends.sheet());
    if (state.solo?.back) card(small_(read(state.solo.back.moves), -1), say("back.goOn"), "", () => app.resume("back"));
    else if (state.again > 0) card(icon("undo"), say("back.card"), say("back.count", { count: state.again }), () => app.lists?.games(true));
    if (app.days && (n >= 4 || n >= 2 && later)) app.days.card(card, small_);
    if (n >= 7) card(icon("choose"), say("choose"), say("choose.line"), () => app.lists?.choose());
    if ((n >= 8 || player.back > 0) && state.kept > 0) card(icon("list"), say("games"), say("games.count", { count: state.kept }), () => app.lists?.games());
    if (n >= 9 && app.lists) card(icon("rank"), say("ranks"), say("ranks.line"), () => app.lists.ranks());
    $("cards").replaceChildren(...cards);
    $("home").classList.toggle("lone", cards.length === 0);
    $("home").classList.toggle("full", cards.length > 0);
    $("home").classList.toggle("few", cards.length > 0 && cards.length < 4);
  },

  // ————— Games against the computer
  begin() { return app.state?.solo?.main ? app.resume("main") : app.newMain(); },
  newMain() {
    const { player } = app;
    return app.start("main", { id: letters(), step: player.step, mine: player.solo % 2 === 0 ? BLACK : WHITE, renju: !!app.settings.renju, moves: [] }, { fresh: true });
  },
  start(slot, saved, how) {
    app.playing?.leave?.();
    app.playing = app.solo;
    app.title(slot === "back" ? say("back.title") : slot === "chosen" ? say(saved.renju ? "renju" : "free") : saved.renju ? say("renju") : "");
    void go(slot === "main" ? "play" : `play/${slot}`);
    body.classList.remove("aims");
    return app.solo.open(slot, saved, how);
  },
  resume(slot) {
    const game = app.state?.solo?.[slot];
    if (!game) return app.home();
    if (slot === "back") app.backTries = 0;
    return app.start(slot, { ...game, moves: read(game.moves) });
  },
  next(slot, saved) {
    if (slot === "chosen") return app.start("chosen", { id: letters(), step: saved.step, mine: other(saved.mine), renju: saved.renju, chosen: true, moves: [] }, { fresh: true });
    return app.sending ? app.sending.then(() => app.newMain()) : app.newMain();
  },
  async anew() {
    const game = app.state?.solo?.main, key = $("anew");
    if (!game) return app.newMain();
    if (game.moves.length >= 10 && !key.dataset.sure) { key.dataset.sure = "1"; key.textContent = say("anew.sure"); return; }
    await app.keep("main", { ...game, moves: read(game.moves), resigned: true });
    if (app.cut) return app.toast(say("away"));
    app.lastWon = false;
    app.newMain();
  },
  /** Goes back into a finished game, to before the move that decided it. */
  goBack({ step, mine, renju, moves, of, turn, instead, why, first }) {
    app.backTries = 0;
    const guide = first && (why === "win" || why === "slow") ? 3 : 0;
    app.solo.guided = guide;
    app.solo.helped = false;
    return app.start("back", { id: letters(), step, mine, renju, moves: moves.slice(0, turn), of, from: turn, hold: instead }, { guide });
  },
  elsewhere() {
    if (!$("sheet").open) app.sheet(say("elsewhere"), [el("p", { textContent: say("elsewhere.line") }), button("big", { textContent: say("elsewhere.here"), onclick: async () => { app.closeSheet(); app.take(await run("open", {})); app.home(); } })]);
    app.playing?.leave?.();
  },

  // ————— After a game
  panel({ title, tone = "", won = 0, dots, from, undone, why, asked, main, side, thumb: small, strip }) {
    const box = $("after"), { board } = app.table, fresh = box.hidden;
    if (document.querySelector(".riser")) { document.querySelector(".riser").remove(); for (const each of $("stage").getAnimations()) each.finish(); } // the board is about to move: no other rises to where it was
    box.replaceChildren();
    const result = el("div", { className: "result" });
    if (small) { const canvas = el("canvas"); result.append(button("thumb", { ariaLabel: say("end.theirs"), onclick: small.press }, canvas)); requestAnimationFrame(() => thumb(canvas, small.moves, colorOf, -1, root.dataset.theme === "dark")); }
    if (won) result.append(el("span", { className: "face small winner" }, el("span", { className: "seal" }, el("i", { className: `own ${won === WHITE ? "white" : "black"}` }))));
    const h2 = el("h2", { textContent: title }); h2.dataset.tone = tone;
    result.append(h2);
    if (dots !== null && dots !== undefined) {
      const stones = stepDots(dots), risen = dots > from;
      if (risen) stones[dots % 3].classList.add("new");
      result.append(el("span", { className: "step" }, el("span", { textContent: undone || say(`name.${whoOf(dots)}`) }), el("span", { className: "dots" }, ...stones)));
    } else if (undone) result.append(el("span", { className: "step", textContent: undone }));
    box.append(result);
    box.append(el("p", { className: "why", hidden: !why }, ...sentences(why ?? "")));
    if (strip) {
      const slide = el("input", { type: "range", min: 0, max: strip.length, value: strip.at, ariaLabel: say("strip") });
      if (strip.turned >= 0) slide.style.setProperty("--turned-at", `${(strip.turned + 1) / strip.length * 100}%`);
      const to = (value) => { slide.value = value; strip.move(Number(slide.value)); };
      slide.addEventListener("input", () => strip.move(Number(slide.value)));
      box.append(el("div", { className: "strip" }, button("plain", { ariaLabel: say("strip.back"), onclick: () => to(Number(slide.value) - 1) }, icon("back")), slide, button("plain", { ariaLabel: say("strip.on"), onclick: () => to(Number(slide.value) + 1) }, icon("next"))));
    }
    const opened = fresh ? performance.now() : 0, press = (what) => () => { if (performance.now() - opened < 250) return; sound.press(); what(); }; // a press meant for the board isn't taken
    if (asked) box.append(el("p", { className: "asked" }, ...sentences(asked)));
    box.append(button(asked ? "big asks" : "big", { textContent: say(main.label), onclick: press(main.press) }));
    if (side.length) box.append(el("div", { className: "side" }, ...side.map((each) => {
      const key = button("chip", { onclick: press(() => { if (each.sure && !key.dataset.sure) { key.dataset.sure = "1"; key.firstElementChild.textContent = say(each.sure); return; } each.press(); }) }, el("span", { textContent: say(each.label) }));
      return key;
    })));
    // The board goes over to its new place as the paper comes up.
    const stage = $("stage"), was = stage.getBoundingClientRect().top;
    box.hidden = false;
    body.classList.add("ended");
    const over = box.offsetTop + box.offsetHeight - innerHeight; // a long word: the one across gives way before the paper does
    if (over > 0 && !body.classList.contains("wide")) { body.style.setProperty("--sit", `${Math.max(0, Number.parseFloat(getComputedStyle(body).getPropertyValue("--sit")) - over - 2)}px`); body.classList.toggle("tight", over > 40); }
    const moved = was - stage.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) app.party.shift(-moved);
    if (Math.abs(moved) > 1) for (const each of [stage, ...(body.classList.contains("across") ? [$("them")] : [])]) each.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2, .8, .3, 1)" });
    void board;
  },
  closePanel() {
    body.style.removeProperty("--sit"); body.classList.remove("tight");
    app.party?.stop();
    if ($("after").hidden) return;
    const stage = $("stage"), was = stage.getBoundingClientRect().top;
    $("after").hidden = true; body.classList.remove("ended");
    const moved = was - stage.getBoundingClientRect().top;
    if (Math.abs(moved) > 1) for (const each of [stage, ...(body.classList.contains("across") ? [$("them")] : [])]) each.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 250, easing: "ease-out" });
  },

  // ————— Sheets
  sheet(title, inside, { onclose } = {}) {
    const sheet = $("sheet");
    app.onclose = onclose;
    sheet.replaceChildren(el("header", {}, el("h2", { textContent: title }), button("plain", { ariaLabel: say("close"), onclick: () => app.closeSheet() }, icon("close"))), ...inside);
    if (!sheet.open) { $("veil").hidden = false; sheet.show(); }
    sheet.scrollTop = 0;
    return sheet;
  },
  closeSheet() { const sheet = $("sheet"); if (!sheet.open) return false; sheet.close(); $("veil").hidden = true; app.onclose?.(); app.onclose = null; return true; },
  toggle(label, line, is, change) {
    const row = button("", { role: "switch", ariaChecked: String(is), onclick: () => { is = !is; row.ariaChecked = String(is); sound.press(); change(is); } }, el("span", { className: "grow" }, el("span", { textContent: label }), ...(line ? [el("small", { textContent: line })] : [])), el("span", { className: "switch" }));
    return row;
  },
  more(list) {
    app.sheet(say("more"), [el("div", { className: "rows" }, ...list.map(({ label, sure, press }) => {
      const row = button("", { onclick: () => { if (sure && !row.dataset.sure) { row.dataset.sure = "1"; row.textContent = say(sure); return; } sound.press(); app.closeSheet(); press(); }, textContent: say(label) });
      return row;
    }))]);
  },
  /** What stands beside the board where there is room for it. */
  things() {
    const who = whoOf(app.playing?.saved?.step ?? app.player.step), mine = app.playing?.me ?? BLACK;
    const set = (id, name) => { $(id).style.backgroundImage = `url("./art/prop-${name}.webp")`; };
    set("thing-a", mine === BLACK ? "bowl-white" : "bowl-black"); set("thing-b", { bori: "tangerine", sol: "book", haneul: "tea" }[who]); set("thing-c", mine === BLACK ? "bowl-black" : "bowl-white");
    if (!body.classList.contains("wide")) return;
    const at = $("stage"), box = { left: at.offsetLeft + $("play").offsetLeft, top: at.offsetTop + $("play").offsetTop, height: at.offsetHeight }, room = box.left - 16, size = Math.min(190, Math.max(90, room - 16));
    const top = box.top, high = box.height;
    [["thing-a", 0.02, 1], ["thing-b", 0.5, 0.82], ["thing-c", 0.98, 1]].forEach(([id, way, part]) => {
      const wide = size * part;
      Object.assign($(id).style, { width: `${wide}px`, height: `${wide}px`, left: `${Math.max(8, box.left - 22 - (room > 330 ? room * 0.28 : 0) - wide)}px`, top: `${top + (high - wide) * way}px`, display: room < 90 ? "none" : "" });
    });
  },
};
window.omok = app;

// ————— Setting out
const told = await context;
const night = matchMedia("(prefers-color-scheme: dark)");
let theme = told.theme;
const dressRoom = () => { root.dataset.theme = theme ?? (night.matches ? "dark" : "light"); if (app.table && body.dataset.screen === "play") { void app.table.layout(root.dataset.theme === "dark"); app.things(); } if (body.dataset.screen === "home") requestAnimationFrame(() => app.enliven?.()); if (body.dataset.screen === "home") app.draw(); };
root.dataset.theme = theme ?? (night.matches ? "dark" : "light");
on("context", (now) => { theme = now.theme; dressRoom(); });
night.addEventListener("change", dressRoom);
document.title = $("name").textContent = say("name");
$("put").append(el("span", { textContent: say("put") }));
app.table = new Table();
app.table.board.onBurst = (points) => { const box = $("board").getBoundingClientRect(), stage = $("stage").getBoundingClientRect(); const at = points.map(([x, y]) => [box.left + PAD + x, box.top + PAD + y]), light = $("glory");
  app.party.burst(at, stage, () => {
    if (body.classList.contains("ended")) return [$("after").getBoundingClientRect()];
    const plate = $("words").firstElementChild;
    return $("words").dataset.tone === "cheer" && plate.checkVisibility?.({ opacityProperty: true }) !== false ? [plate.getBoundingClientRect()] : [];
  });
  light.style.setProperty("--x", `${at[2][0]}px`); light.style.setProperty("--y", `${at[2][1]}px`); app.table.glory(); app.table.proclaim(points); };
app.solo = new Solo(app, app.table);
const wide = widen();
// Nothing is shown before its picture and its letters are there, or a moment went by.
const seen = (name) => new Promise((done) => { const image = new Image(); image.onload = image.onerror = done; image.src = `./art/${name}.webp`; });
const ready = Promise.race([Promise.all([document.fonts.load("700 20px 'Gowun Batang'", document.title + say("play")), seen(`home-${wide ? "wide-" : "tall-"}${root.dataset.theme === "dark" ? "night" : "day"}`), seen("table")]), new Promise((done) => setTimeout(done, 2500))])
  .then(() => { body.classList.remove("raw"); for (const name of ["bori", "sol", "haneul"].flatMap((who) => ["plain", "blink", "think", "down", "wow", "glad", "sorry"].map((look) => `bust-${who}-${look}`)).concat(["board", "prop-bowl-black", "prop-bowl-white", "prop-tangerine", "prop-book", "prop-tea"])) void seen(name); });
app.dust = drift($("motes")); const alive = enliven(document.querySelector("#home .scene"));
app.enliven = () => { // and the name fits, however long it is there
  alive();
  const name = $("name"); name.style.fontSize = "";
  for (let size = Number.parseFloat(getComputedStyle(name).fontSize); name.scrollWidth > name.clientWidth && size > 18; size -= 2) name.style.fontSize = `${size}px`;
};
 app.party = party($("party"));
for (const each of ["leaves", "homeleaves", "boardleaves"]) bakeLeaves($(each));
bakeSun($("boardsun"));
for (const key of document.querySelectorAll("button.sound")) key.addEventListener("click", () => { app.set({ sound: !app.settings.sound }); sound.press(); });
const back = document.querySelector("#play .back");
back.append(icon("back")); back.ariaLabel = say("backHome");
back.addEventListener("click", () => app.home());
const cog = document.querySelector("#home .settings");
cog.append(icon("settings")); cog.ariaLabel = say("settings");
cog.addEventListener("click", () => app.lists?.settings());
$("go").addEventListener("click", () => { sound.press(); if (app.state) void app.begin(); });
$("anew").addEventListener("click", () => void app.anew());
$("knows").addEventListener("click", async () => { try { app.player = (await run("set", { knows: true })).player; app.state.player = app.player; app.settings = app.player.settings; app.draw(); } catch (error) { app.toast(error.message); } });
$("veil").addEventListener("click", () => app.closeSheet());
let resized;
addEventListener("resize", () => { clearTimeout(resized); resized = setTimeout(async () => { await app.table.layout(root.dataset.theme === "dark"); app.things(); app.enliven(); }, 60); });
addEventListener("keydown", (event) => {
  if (event.key === "Escape") { if (!app.closeSheet() && body.dataset.screen === "play") void app.home(); return; }
  if ($("sheet").open || body.dataset.screen !== "play" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (app.table.key(event)) { event.preventDefault(); return; }
  if (event.key.toLowerCase() === "u") app.pressKeys?.undo && !app.pressKeys.undo.off && app.pressKeys.undo.press();
  if (event.key.toLowerCase() === "m") app.set({ sound: !app.settings.sound });
});
addEventListener("online", () => app.cut && app.send());

await ready;
const show = (open) => {
  const [place, which] = (open ?? "").split("/");
  if (place === "table" && app.friends) return app.friends.enter(which);
  if (place === "day" && app.days) return app.playing === app.days ? undefined : app.days.open();
  if (place === "play") { const slot = which ?? "main"; if (app.playing === app.solo && app.solo.slot === slot) return undefined; return app.state?.solo?.[slot] ? app.resume(slot) : slot === "main" ? app.begin() : app.home(); }
  if (body.dataset.screen !== "home") return app.home();
  return undefined;
};
app.show = show;

const parts = await Promise.allSettled([import("./lists.js"), import("./days.js"), import("./friends.js")]);
parts.forEach((part, i) => { if (part.status === "fulfilled") app[["lists", "days", "friends"][i]] = part.value.make(app); });
if (told.guest) await app.friends.guest(told.room);
else {
  app.unsent = (await recall("unsent")) ?? {};
  const known = await recall("home");
  if (known) { app.state = known; app.player = known.player; app.settings = known.player.settings ?? {}; app.dress(); app.screen("home"); app.draw(); }
  const waiting = app.unsent;
  const begin = async () => {
    try {
      const home = await run("open", { before: (await recall("screen")) ?? "" });
      // What was played while cut off goes in, unless another device went on since.
      app.take(home);
      app.unsent = home.same ? waiting : {};
      if (Object.values(app.unsent).some((list) => list.length)) await app.send();
      $("trouble").hidden = true;
      if (body.dataset.screen !== "play") { app.screen("home"); app.draw(); }
      on("open", ({ open }) => show(open));
    } catch (error) {
      app.dress(); app.screen("home");
      $("trouble").hidden = false; $("trouble").textContent = error.message;
      setTimeout(begin, 5000);
    }
  };
  await begin();
}
