// Games between people: calling someone, and a game at a table in a room. The
// server is the referee; this screen sends what its person does and shows what
// the server answers.
import { guestLink, joinRoom, link, pickPeople, run } from "./leafen.js";
import { Sight, WINS, choose, lookBack } from "./engine.js";
import { BLACK, colorOf, forbidden, replay } from "./rules.js";
import { decides, fourOf, meant, read, stands, why } from "./signs.js";
import { think } from "./solo.js";
import { sound } from "./sound.js";
import { $ } from "./table.js";

const says = ["hello", "good", "oops", "wait", "thanks", "more"];
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export function make(app) {
  const { say, el, icon, button, chip, table } = app;
  let going = 0;

  const friends = {
    me: BLACK, saved: { step: 3 }, room: null,

    // ————— The first screen
    cards(card, small) {
      const { state } = app;
      for (const each of state.tables ?? []) {
        const name = each.kind === "guest" ? say("guest") : each.name ? say("named", { name: each.name }) : say("someone");
        if (each.asks === "me") {
          card(icon("person"), say("asked.card", { name }), say(each.renju ? "renju" : "free") + (each.clock ? ` · ${say("clock.each", { count: each.clock })}` : ""), () => friends.enter(each.room), say("asked.new"));
        } else if (each.state === "waiting") card(icon(each.listed ? "door" : "link"), say(each.asks === "them" ? "waits.for" : each.listed ? "waits.open" : "waits.link", { name }), say("waits.line"), () => friends.enter(each.room));
        else card(small(read(each.moves), -1), each.kind ? say("table.with", { name }) : say("table"), each.turn ? "" : say("table.theirs"), () => friends.enter(each.room), each.turn ? say("table.mine") : "");
      }
      for (const each of (state.open ?? []).slice(0, 3)) card(icon("door"), say("open.card"), say(each.renju ? "renju" : "free") + (each.clock ? ` · ${say("clock.each", { count: each.clock })}` : ""), () => friends.enter(each.room));
    },
    sheet() {
      const how = { renju: !!app.settings.renju, clock: 0, swap: app.player.skill > 1200 };
      const call = async (more, key) => {
        key.setAttribute("aria-busy", "true");
        try { const { room } = await run("invite", { ...how, ...more }); app.closeSheet(); return friends.enter(room); } catch (error) { app.toast(error.message); return undefined; } finally { key.removeAttribute("aria-busy"); }
      };
      const row = (sign, title, line, press) => { const key = button("", { onclick: () => { sound.press(); void press(key); } }, icon(sign), el("span", { className: "grow" }, el("b", { textContent: title }), el("small", { textContent: line }))); return key; };
      const line = el("p", { textContent: say(how.renju ? "renju.line" : "free.line") });
      const rules = el("details", {}, el("summary", { textContent: say("friends.how") }),
        el("h3", { textContent: say("choose.rules") }), app.lists.picks([[false, say("free")], [true, say("renju")]], how.renju, (value) => { how.renju = value; line.textContent = say(value ? "renju.line" : "free.line"); }), line,
        el("h3", { textContent: say("clock") }), app.lists.picks([[0, say("clock.none")], [30, say("clock.seconds", { count: 30 })], [60, say("clock.seconds", { count: 60 })]], how.clock, (value) => { how.clock = value; }),
        app.toggle(say("swap"), say("swap.line"), how.swap, (is) => { how.swap = is; }));
      app.sheet(say("friends"), [el("div", { className: "rows" },
        row("link", say("friends.link"), say("friends.link.line"), (key) => call({}, key)),
        row("person", say("friends.pick"), say("friends.pick.line"), async (key) => { let people; try { people = await pickPeople({ most: 1 }); } catch (error) { app.toast(error.message); return undefined; } return people?.length ? call({ person: people[0].id }, key) : undefined; }),
        row("door", say("friends.open"), say("friends.open.line"), (key) => call({ listed: true }, key))), rules]);
    },

    // ————— At a table
    /** Whoever has only the link: a table is all there is. */
    async guest(room) {
      app.settings = {}; app.guest = true;
      document.body.classList.add("guest");
      app.dress();
      await friends.enter(room);
    },
    async enter(room) {
      if (friends.at === room && app.playing === friends) return;
      app.playing?.leave?.();
      app.playing = friends;
      const token = ++going;
      Object.assign(friends, { live: () => token === going, at: room, now: null, you: -1, names: ["", ""], shownMoves: [], round: 0, asked: new Map(), next: 1, computing: false, toldLink: null, lastSaid: "" });
      const { board } = table;
      for (const box of ["them", "me"]) delete $(box).dataset.key; // another table: the seats are written anew
      board.clean(); board.clearMarks(); board.mark({ numbers: !!app.settings.numbers }); board.shade(0, 0); board.sink(0, 0); board.show([], colorOf);
      app.keys([]); app.title("");
      table.seat("them", { name: "", color: 0 }); table.seat("me", { name: say("you"), color: 0 }); table.turn("");
      Object.assign(table, { only: true, sure: true, teach: false, onSkip: null, onIdle: null, onPlace: (point) => friends.place(point), onAim: (point, hover) => friends.aimed(point, hover) });
      table.aiming = false; table.ready(false);
      app.screen("play");
      document.body.classList.add("aims");
      table.say(say("table.coming"));
      if (!app.guest) void app.go(`table/${room}`);
      let joined;
      try { joined = await joinRoom(room); } catch (error) { if (friends.live()) friends.gone(error.message); return; }
      if (!friends.live()) { joined.close(); return; }
      friends.room = joined;
      joined.onMessage((text) => { if (friends.live()) try { friends.hear(JSON.parse(text)); } catch (error) { console.error(error); } });
      joined.onAway(() => { if (friends.live()) { friends.away = true; app.titled = ""; $("title").textContent = say("table.away"); friends.draw(); } });
      joined.onBack(() => { if (friends.live()) { friends.away = false; $("title").textContent = app.titled ?? ""; friends.send("hello"); } });
      joined.onClose(({ message }) => { if (friends.live()) friends.gone(message); });
      friends.send("hello");
      friends.beat = setInterval(() => { if (!document.hidden) friends.send("here"); }, 12000);
      friends.second = setInterval(() => friends.tick(), 250);
      document.addEventListener("visibilitychange", friends.seen);
    },
    seen() { if (!document.hidden && friends.room) friends.send("hello"); },
    leave() {
      going++;
      clearInterval(friends.beat); clearInterval(friends.second);
      document.removeEventListener("visibilitychange", friends.seen);
      friends.room?.close(); friends.room = null; friends.at = "";
      document.body.classList.remove("aims");
      for (const each of ["them", "me"]) { $(each).classList.remove("gone"); $(each).querySelector(".clock").hidden = true; }
      table.aiming = false; table.ready(false);
    },
    gone(message) {
      friends.over = true;
      table.aiming = false; table.ready(false); app.keys([]);
      clearInterval(friends.second);
      app.panel({ title: say("table.gone"), tone: "", dots: null, why: message ?? "", main: app.guest ? { label: "table.retry", press: () => { const { at } = friends; friends.leave(); void friends.enter(at); } } : { label: "end.home", press: () => app.home() }, side: [], thumb: null, strip: null });
    },
    send(what, more = {}) {
      if (!friends.room) return;
      const n = `${friends.next++}-${Math.random().toString(36).slice(2, 8)}`;
      friends.asked.set(n, { do: what, ...more });
      if (friends.asked.size > 40) friends.asked.delete(friends.asked.keys().next().value);
      friends.room.send(JSON.stringify({ n, do: what, ...more }));
    },

    hear(told) {
      if (told.you !== undefined) { friends.you = told.you; friends.draw(); return; }
      if (told.gone) { friends.gone(say("table.gone.line")); return; }
      if (told.say) { friends.bubble(told.say); return; }
      const mine = told.n && friends.asked.get(told.n);
      if (mine) friends.asked.delete(told.n);
      if (mine && told.no) friends.refused(mine, told.no);
      const { table: now } = told, was = friends.now;
      if (!now || was && now.v < was.v) return;
      friends.now = now;
      friends.heardAt = performance.now();
      if (!was || now.round !== was.round || now.seats.some((seat, i) => seat.kind !== was.seats[i].kind)) void friends.readNames();
      friends.show();
    },
    refused(mine, why) {
      if (["here", "hello", "late", "idle"].includes(mine.do)) return;
      if (mine.do === "place") { friends.pending = null; friends.shownMoves = null; } // drawn again as it stands
      const key = { long: "barred.long", fours: "barred.fours", threes: "barred.threes" }[why] ?? `no.${why}`;
      app.toast(say(key));
    },
    async readNames() {
      if (app.guest) return;
      const live = friends.live;
      try { const { names, asked } = await run("names", { room: friends.at }); if (live()) { friends.names = names.map((name) => name && say("named", { name })); friends.askedName = asked && say("named", { name: asked }); delete $("after").dataset.waits; friends.draw(); } } catch { /* they stay unnamed */ }
    },
    nameOf(seat) {
      const { now, you } = friends;
      if (seat === you || you < 0 && seat === 1 && now.asked && now.state === "waiting") return say("you");
      const { kind, stand } = now.seats[seat];
      if (stand) return say("computer");
      if (kind === "guest") return say("guest");
      return friends.names[seat] || (app.guest ? say("host") : kind ? say("someone") : say("seat.free"));
    },
    get seat() { return friends.you >= 0 ? friends.you : friends.now?.asked && friends.now.state === "waiting" ? 1 : 0; }, // someone asked looks from the seat kept for them

    // ————— What the table shows
    show() {
      const { now } = friends, moves = read(now.moves), known = friends.shownMoves, { board } = table;
      if (now.round !== friends.round || !known) {
        if (friends.round !== now.round) { app.closePanel(); friends.looked = null; friends.ended = false; board.clean(); board.shade(0, 200); board.sink(0, 200); }
        friends.round = now.round;
        board.show(moves, colorOf);
        friends.shownMoves = moves; friends.pending = null;
      } else {
        // What was just put and isn't answered yet stays, whatever older news comes in between.
        if (friends.pending !== null && friends.pending !== undefined && moves.length === known.length - 1 && known.at(-1) === friends.pending) { friends.draw(); return; }
        friends.pending = null;
        let same = 0;
        while (same < known.length && same < moves.length && known[same] === moves[same]) same++;
        if (same < known.length) { // taken back
          const gone = known.slice(same).reverse();
          board.clearMarks(); board.shade(0, 300);
          void board.lift(gone, Math.min(500, 180 + 60 * (gone.length - 1)), 180).then(() => board.mark({ last: moves.at(-1) ?? -1 }));
        }
        friends.shownMoves = moves;
        const fresh = moves.slice(same);
        void friends.bring(fresh, same, fresh.length > 3);
      }
      friends.draw();
    },
    async bring(fresh, from, many) {
      const live = friends.live, { you } = friends;
      for (let i = 0; i < fresh.length; i++) {
        const turn = from + i, color = colorOf(turn), point = fresh[i];
        if (!table.board.stones.has(point)) {
          if (table.aimPoint === point) table.aim(-1);
          void friends.stone(point, color, turn, color === friends.colorOfSeat(you) && you >= 0);
          if (many) await nap(120);
        }
        if (!live()) return;
      }
    },
    /** A stone comes down, with what it does told as in every game. */
    async stone(point, color, turn, mine) {
      const { board } = table, live = friends.live, { renju } = friends.now, before = replay(friends.shownMoves.slice(0, turn), renju);
      const sight = new Sight(before), rows = decides(sight, point, color), met = sight.all(3 - color, WINS).includes(point);
      const after = replay([...before.moves, point], renju), four = new Sight(after).all(color, WINS), alarm = app.settings.fours !== false;
      await board.drop(point, color, turn, { weight: four.length || after.five ? 2 : met ? 1 : 0, side: mine ? 1 : -1 });
      if (!live()) return;
      sound.stone(color === 2, four.length ? 1.15 : 1);
      if (after.five) return;
      if (rows && alarm) { sound.decide(); void board.decide(rows, point, mine); } else if (four.length && (mine || alarm)) sound.four();
      if (four.length && !mine && alarm && friends.you >= 0) { board.shade(1, board.dark > 0 ? 200 : 350, [...new Set(four.flatMap((win) => fourOf(after.board, win, color)))]); board.pulse(); }
      else if (four.length && mine && !rows) void board.sweep(fourOf(after.board, four[0], color));
      if (met) { sound.held(); board.shade(0.5, 150); void nap(1000).then(() => { if (live() && board.dark === 0.5) board.shade(0, 600); }); }
      else if (!four.length) board.shade(0, 300);
      if (!mine && friends.now.turn === friends.you && friends.now.state === "playing") sound.turn();
    },
    colorOfSeat(seat) {
      const { now } = friends;
      if (!now || now.state === "waiting" || now.opening) return 0;
      return now.black === seat ? 1 : 2;
    },
    draw() {
      const { now, you, seat } = friends, { board } = table;
      if (!now) return;
      const them = 1 - seat, sitting = you >= 0;
      for (const [box, at] of [["them", them], ["me", seat]]) {
        const { kind, stand, silent } = now.seats[at], name = friends.nameOf(at), gone = !!kind && !stand && at !== you && silent > 30 && now.state !== "over" && now.state !== "waiting";
        const note = stand ? "" : gone && (now.clock || now.seats.some((each) => each.kind === "guest")) ? say("table.gone.seat") : "";
        const key = JSON.stringify([name, kind, stand, friends.colorOfSeat(at), note]);
        if ($(box).dataset.key !== key) { $(box).dataset.key = key; table.seat(box, { face: stand ? "sol" : undefined, name, color: friends.colorOfSeat(at), note, seal: kind === "person" && at !== you && name !== say("host") ? [...name][0] : undefined }); }
        $(box).classList.toggle("gone", gone);
      }
      const playing = now.state === "playing", turn = now.turn;
      table.turn(playing ? (turn === seat ? "me" : "them") : "");
      const game = replay(read(now.moves), now.renju);
      friends.game = game;
      friends.sight = new Sight(game);
      const moverStands = now.seats[turn]?.stand;
      const color = colorOf(game.moves.length), may = sitting && playing && turn === you && !friends.pending && !friends.away && !(now.opening && game.moves.length >= 3);
      friends.me = friends.colorOfSeat(seat) || BLACK;
      table.aiming = sitting && playing && !now.opening || may;
      table.ready(may, now.opening ? color : friends.colorOfSeat(you) || color);
      // Fours are pointed out to both, and to who only watches; threes are for the players to see.
      const bands = [], barred = [];
      if (now.state !== "over" && app.settings.fours !== false) for (const by of sitting ? [3 - (friends.colorOfSeat(you) || 0)] : [1, 2]) if (by === 1 || by === 2) { const what = stands(friends.sight, by); if (what.level >= 2) for (const points of what.rows) bands.push({ points, ink: "danger" }); }
      if (may && now.renju && color === BLACK && !now.opening) for (let p = 0; p < 225; p++) if (game.board[p] === 0 && forbidden(game.board, p)) barred.push(p);
      if (now.state !== "over" || friends.ended !== `${now.round}`) board.mark({ bands, barred, dots: [] }); // over, what turned it stays marked
      if (now.state === "over") { void friends.end(game); return; }
      friends.words(); friends.keys(); friends.tick();
      if (moverStands && playing && sitting && turn !== you) void friends.compute();
    },
    words() {
      const { now, you, seat } = friends, them = friends.nameOf(1 - seat), n = now.moves.length / 2;
      if (now.state === "waiting") { friends.waiting(); return; }
      const line = (key, values, tone) => table.say(say(key, { name: them, ...values }), tone);
      if (you < 0) { line("watching"); return; }
      if (now.state === "held") { line(now.ready[you] ? "held.wait" : now.ready[1 - you] ? "held.ready" : "held", {}); return; }
      if (now.ask.what) { line(now.ask.by === you ? "ask.sent" : `ask.${now.ask.what}`); return; }
      if (now.opening) { line(n < 3 ? (now.turn === you ? "swap.set" : "swap.wait") : now.turn === you ? "swap.pick" : "swap.picks", { count: 3 - n }); return; }
      if (now.turn === you && !friends.settled("first") && n < 2) { line("table.first"); return; }
      if (now.turn === you && !friends.settled("block") && stands(friends.sight, 3 - friends.me).level === 2) { app.set({ learned: { ...app.settings.learned, block: true } }); table.say(say("table.block"), "danger"); return; }
      const day = 86400, wins = 3 * day;
      if (!now.clock && now.idle > wins - day && now.seats.every((each) => each.kind === "person")) { line(now.idle >= wins ? (now.turn === you ? "idle.late" : "idle.may") : now.turn === you ? "idle.soon" : "idle.near"); return; }
      if (!now.clock && now.turn !== you && !app.guest && now.seats.every((each) => each.kind === "person")) {
        if (!app.player.tell && !app.settings.askedTell && n > 1) { line("tell.ask"); friends.askTell = true; return; }
        line("table.leave"); return;
      }
      line("");
    },
    settled: (what) => app.player.solo > 0 || app.settings.learned?.[what],
    waiting() {
      const { now, you } = friends, box = $("after");
      table.say("");
      if (box.dataset.waits === `${now.v}` && !box.hidden) return;
      if (you < 0 && now.asked) { // someone asked this person by name
        app.panel({ title: say("asked.title", { name: friends.names[0] || say("someone") }), tone: "", dots: null, why: `${say(now.renju ? "renju.line" : "free.line")}${now.clock ? ` ${say("clock.each", { count: now.clock })}` : ""}`, main: { label: "asked.yes", press: () => { app.closePanel(); friends.send("sit"); } }, side: [{ label: "asked.no", press: async () => { try { app.take(await run("withdraw", { room: friends.at, screen: app.screenID })); } catch { /* it was gone already */ } app.home(); } }], thumb: null, strip: null });
        box.dataset.waits = `${now.v}`;
        return;
      }
      const share = async () => {
        try {
          friends.toldLink ??= now.asked || now.listed ? await link(`table/${friends.at}`) : (await guestLink(friends.at, 1440)).url;
          await navigator.clipboard.writeText(friends.toldLink);
          app.toast(say("link.copied"));
        } catch (error) {
          if (friends.toldLink) { app.sheet(say("link"), [el("p", { textContent: say("link.byHand") }), el("input", { value: friends.toldLink, readOnly: true, className: "address", onfocus: (event) => event.target.select() })]); return; }
          // No guests here: the link is one for people with an account.
          try { friends.toldLink = await link(`table/${friends.at}`); friends.inside = true; await share(); app.toast(say("link.inside")); } catch { app.toast(error.message); }
        }
      };
      app.panel({
        title: say(now.asked ? "waits.for" : now.listed ? "waits.open" : "waits.friend", { name: friends.askedName || say("someone") }), tone: "", dots: null,
        why: say(now.asked ? "waits.asked.line" : now.listed ? "waits.listed.line" : "waits.link.line"),
        main: { label: "link.copy", press: () => void share() },
        side: [{ label: "waits.back", press: async () => { try { app.take(await run("withdraw", { room: friends.at, screen: app.screenID })); } catch { /* it was gone already */ } app.home(); } }, { label: "end.home", press: () => app.home() }],
        thumb: null, strip: null,
      });
      box.dataset.waits = `${now.v}`;
    },
    keys() {
      const { now, you } = friends;
      if (now.state !== "waiting" && $("after").dataset.waits) { delete $("after").dataset.waits; if (now.state !== "over") app.closePanel(); }
      if (you < 0) {
        const free = now.seats.some((seat) => seat.kind === "guest" && seat.silent > 600);
        app.keys(free ? [{ id: "sit", icon: "person", label: "table.sit", press: () => friends.send("sit") }] : [], true);
        return;
      }
      const other = now.seats[1 - you], guests = now.seats.some((each) => each.kind === "guest"), away = guests && !other.stand && other.silent > 120, n = now.moves.length / 2;
      const list = [];
      let alone = true;
      if (now.state === "held") {
        if (!now.ready[you]) list.push({ id: "ready", icon: "hand", label: "ready", press: () => friends.send("ready") });
        if (now.idle >= 3 * 86400 && n >= 5 && now.ready[you] && !now.ready[1 - you]) list.push({ id: "idle", icon: "rank", label: "idle.end", press: () => friends.send("idle") });
      } else if (now.ask.what && now.ask.by !== you) list.push({ id: "yes", icon: "hand", label: "ask.yes", press: () => friends.send("yes") }, { id: "no", icon: "close", label: "ask.no", press: () => friends.send("no") });
      else if (now.opening && n >= 3 && now.turn === you) list.push({ id: "black", icon: "black", label: "swap.black", press: () => friends.send("pick", { what: "black" }) }, { id: "white", icon: "white", label: "swap.white", press: () => friends.send("pick", { what: "white" }) });
      else if (away) { list.push({ id: "stand", icon: "choose", label: "away.stand", press: () => friends.send("stand") }); if (n < 5 || other.silent > 3600) list.push({ id: "void", icon: "close", label: "away.void", press: () => friends.send("void") }); }
      else if (!now.clock && !guests && now.idle >= 3 * 86400 && now.turn !== you) list.push({ id: "idle", icon: "rank", label: "idle.end", press: () => friends.send("idle") });
      else if (friends.askTell && !app.player.tell && !app.settings.askedTell && now.turn !== you && n > 1) list.push({ id: "tell", icon: "say", label: "tell.yes", press: () => { app.set({ askedTell: true }); friends.askTell = false; void run("set", { tell: true }).then((told) => { app.player.tell = told.player.tell; app.toast(say("tell.done")); friends.draw(); }, (error) => app.toast(error.message)); } }, { id: "untell", icon: "close", label: "tell.no", small: true, press: () => { app.set({ askedTell: true }); friends.askTell = false; friends.draw(); } });
      else {
        alone = false;
        const back = now.turn === you ? 2 : 1;
        list.push({ id: "askundo", icon: "undo", label: "undo", small: true, off: now.tried[you] || other.stand || now.opening || n < back + (now.swap ? 3 : 0), press: () => friends.send("ask", { what: "undo" }) });
        list.push({ id: "talk", icon: "say", label: "say", small: true, press: () => friends.talk() });
      }
      list.push({ id: "more", icon: "more", label: "more", press: () => friends.more() });
      app.keys(list, alone);
    },
    more() {
      const { now, you } = friends, other = now.seats[1 - you];
      app.more([
        !now.tried[you] && !now.opening && !other.stand && { label: "ask.draw.do", press: () => friends.send("ask", { what: "draw" }) },
        !app.guest && { label: "link.copy.table", press: async () => { try { await navigator.clipboard.writeText(now.seats.some((each) => each.kind === "guest") ? (await guestLink(friends.at, 1440)).url : await link(`table/${friends.at}`)); app.toast(say("link.copied")); } catch (error) { app.toast(error.message); } } },
        { label: app.settings.fours === false ? "more.foursOn" : "more.foursOff", press: () => { app.set({ fours: app.settings.fours === false }); friends.draw(); } },
        { label: "more.resign", sure: "more.resignSure", press: () => friends.send("resign") },
      ].filter(Boolean));
    },
    talk() {
      app.sheet(say("say"), [el("div", { className: "picks says" }, ...says.map((what) => chip(say(`say.${what}`), () => { app.closeSheet(); friends.send("say", { what }); })))]);
    },
    bubble({ by, what }) {
      if (!says.includes(what)) return;
      const box = $(by === friends.seat ? "me" : "them"), old = box.querySelector(".bubble");
      old?.remove();
      const made = el("span", { className: "bubble", textContent: say(`say.${what}`) });
      box.append(made);
      setTimeout(() => made.remove(), 3200);
    },

    // ————— One's own turn
    aimed(point) {
      const { now, game } = friends;
      if (point < 0 || !game) return null;
      if (now.opening || !now.renju || friends.me !== BLACK) return null;
      const why = forbidden(game.board, point);
      if (!why) return null;
      table.say(say(`barred.${why}`), "danger");
      return { no: true, cross: true };
    },
    place(point) {
      const { game } = friends, turn = game.moves.length;
      friends.pending = point;
      table.ready(false);
      friends.shownMoves = [...game.moves, point];
      void friends.stone(point, colorOf(turn), turn, true);
      table.board.mark({ bands: [], barred: [] });
      friends.send("place", { turn, at: point });
      setTimeout(() => { if (friends.pending === point && friends.room) friends.send("hello"); }, 4000);
    },
    tick() {
      const { now, seat } = friends;
      if (!now) return;
      for (const [box, at] of [["them", 1 - seat], ["me", seat]]) {
        const face = $(box).querySelector(".clock"), on = now.clock > 0 && (now.state === "playing" || now.state === "held");
        face.hidden = !on;
        if (!on) continue;
        const mine = now.state === "playing" && now.turn === at, left = mine ? Math.max(0, now.left - (performance.now() - friends.heardAt)) : now.clock * 1000, seconds = Math.ceil(left / 1000);
        if (face.textContent !== String(seconds)) { face.textContent = seconds; if (mine && seconds <= 10 && seconds > 0 && at === friends.you) sound.tick(); }
        face.classList.toggle("hurry", mine && seconds <= 10);
        face.style.visibility = mine ? "" : "hidden";
        if (mine && left <= 0 && performance.now() - (friends.lateAt ?? 0) > 1700) { friends.lateAt = performance.now(); friends.send("late"); }
      }
    },
    /** Plays for whoever left, on this screen, as the server lets the one who stayed. */
    async compute() {
      if (friends.computing) return;
      friends.computing = true;
      const live = friends.live, { game } = friends, at = game.moves.length;
      try {
        const [point] = await Promise.all([think(choose(game, 4), { board: table.board, still: live }), nap(800)]);
        if (!live() || point === undefined || friends.game.moves.length !== at) return;
        if (friends.now.opening && at >= 3) friends.send("pick", { what: "black" }); else friends.send("place", { turn: at, at: point });
      } finally { setTimeout(() => { friends.computing = false; if (live()) friends.draw(); }, 400); }
    },

    // ————— The end
    async end(game) {
      const { now, you, seat } = friends, { board } = table, live = friends.live;
      const key = `${now.round}`;
      app.keys([]); table.aiming = false; table.ready(false);
      for (const each of ["them", "me"]) $(each).querySelector(".clock").hidden = true;
      if (friends.ended === key) { if (friends.ending) return; friends.panel(game); return; }
      friends.ended = key; friends.ending = true;
      const won = now.winner >= 0 ? now.winner === seat : null;
      table.say("");
      await nap(160);
      if (!live()) return;
      if (now.how !== "five") board.shade(0, 250);
      const began = performance.now();
      table.onSkip = () => { if (performance.now() - began > 500) board.hurry(); };
      const looking = now.how === "five" ? think(lookBack(game), { board, through: true, still: live, most: 9000 }) : Promise.resolve(null);
      if (now.how === "five") { if (won || you < 0) { await board.win(game.five, true, game.moves.at(-1), () => { if (won && you >= 0) table.say(say("end.won"), "cheer"); sound.five(); }); } else { sound.lost(); await board.lose(game.five, game.moves.at(-1)); } } else await board.settle();
      const found = await Promise.race([looking, nap(900).then(() => undefined)]);
      if (!live()) return;
      friends.looked = found ?? null;
      if (found && won === false && you >= 0) {
        board.mark({ line: null, last: -1 }); board.shade(0, 600); sound.back();
        await board.lift(game.moves.slice(found.turn + 1).reverse(), 800);
        if (!live()) return;
        table.say(say(why(game, found)), "turned");
        board.mark({ bands: meant(game, found) });
        await board.ring(game.moves[found.turn], found.instead);
      }
      if (!live()) return;
      table.onSkip = null;
      board.shade(0, 300);
      friends.ending = false;
      friends.panel(game);
      if (!app.guest && you >= 0) {
        void run("look", { screen: app.screenID }).then((home) => { app.take(home); }, () => {});
        void looking.then((late) => { if (late) void app.settle(`${friends.at || now.room}:${now.round}`, late); });
      }
    },
    panel(game) {
      const { now, you, looked, seat } = friends, won = now.winner >= 0 ? now.winner === seat : null, name = friends.nameOf(1 - seat);
      const title = now.how === "void" ? say("end.void") : won === null ? say("end.draw") : you < 0 ? say("end.watched", { name: friends.nameOf(now.winner) }) : say(won ? "end.won" : "end.lost.to", { name });
      const how = ["resigned", "time", "idle"].includes(now.how) ? say(`how.${now.how}`) : "";
      const again = you < 0 ? null : { label: now.again[you] ? "again.sent" : now.again[1 - you] ? "again.yes" : "end.same", press: () => { if (!now.again[you]) friends.send("again"); } };
      const back = !app.guest && you >= 0 && won === false && looked ? { label: "end.again", press: () => { const { at } = friends; app.backStage = 99; app.goBack({ step: app.player.step, mine: friends.me, renju: now.renju, moves: game.moves, of: `${at}:${now.round}`, turn: looked.turn, instead: looked.instead, why: looked.kind }); } } : null;
      const home = app.guest ? null : { label: "end.home", press: () => app.home() };
      app.panel({
        title, tone: won && you >= 0 ? "gold" : "", won: won && you >= 0 ? friends.me : 0, dots: null, asked: you >= 0 && now.again[1 - seat] && !now.again[seat] ? say("again.asks", { name }) : "", why: how || (you >= 0 && won === false && looked ? $("words").dataset.text : ""),
        main: again ?? home ?? { label: "end.watch", press: () => {} }, side: [back, again && home].filter(Boolean), thumb: null,
        strip: { length: game.moves.length, at: looked && won === false && you >= 0 ? looked.turn + 1 : game.moves.length, turned: looked?.turn ?? -1, move: (to) => {
          const { board } = table;
          board.gilded = null; board.mark({ ring: -1, hold: -1, line: null, bands: [] });
          board.show(game.moves.slice(0, to), colorOf);
          if (looked && to === looked.turn + 1) board.mark({ ring: game.moves[looked.turn], ringPart: 1, hold: looked.instead, ghost: looked.instead >= 0 ? game.moves[looked.turn] : -1, bands: meant(game, looked) });
          if (to === game.moves.length && game.five) board.mark({ line: { points: game.five, ink: "ivory", part: 1 } });
        } },
      });
    },
  };
  return friends;
}
