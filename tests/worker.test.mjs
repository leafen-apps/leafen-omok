// Tries the built worker: node --test tests/
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { byFours, Sight } from "../ui/engine.js";
import { openHost } from "./host.mjs";
import { read, written } from "./puzzles.mjs";

const at = (text) => read(text)[0];
// Black wins with five along the eighth line; white plays apart from it.
const won = "dhaaehacfhaeghaghh", short = won.slice(0, -2);
const id = (n) => `game-000${n}`;
const good = (answer) => { assert.equal(answer.ok, true, answer.message); return answer.output; };
const act = (host, person) => async (action, input) => good(await host.run(action, input, person));
const solo = (n, more = {}) => ({ id: id(n), step: 0, mine: 1, renju: false, moves: short, chosen: false, undone: false, resigned: false, ...more });

/** Two at a table: what each heard last, and says. */
async function table(host, { given = {}, second = { person: "min" } } = {}) {
  const { room } = await act(host, "dana")("invite", { clock: 0, ...given });
  const seat = (who) => {
    const each = { heard: [], you: undefined };
    const place = host.enter(room, who, (text) => { const said = JSON.parse(text); if ("you" in said) each.you = said.you; else each.heard.push(said); });
    each.leave = place.leave;
    each.say = async (message) => { good(await place.say(message)); return each.heard.at(-1); };
    return each;
  };
  const one = seat({ person: "dana" }), two = seat(second);
  await one.say({ do: "hello" });
  await two.say({ do: "hello" });
  const both = [one, two];
  const now = async () => (await one.say({ do: "here" })).table;
  /** Plays moves on from where the game stands, whoever's turn it is. */
  const plays = async (moves) => {
    let last;
    for (const point of read(moves)) { const { turn, moves: were } = await now(); last = await both[turn].say({ do: "place", turn: were.length / 2, at: point }); assert.equal(last.no, undefined); }
    return last?.table ?? now();
  };
  return { room, one, two, both, now, plays, seat };
}

test("a game against the computer is kept, goes on, and is counted once", async () => {
  const host = await openHost(), dana = act(host, "dana");
  const { screen, player } = await dana("open");
  assert.equal(player.step, 0);
  await dana("save", { screen, slot: "main", game: solo(1) });
  const again = await dana("look", { screen });
  assert.equal(again.solo.main.moves, short);
  const { player: after, solo: left } = await dana("save", { screen, slot: "main", game: solo(1, { moves: won }) });
  assert.deepEqual([after.step, after.top, after.solo, left.main], [1, 1, 1, undefined]);
  assert.equal((await dana("save", { screen, slot: "main", game: solo(1, { moves: won }) })).player.solo, 1);
  assert.equal((await dana("games")).games.length, 1);
});

test("the screen opened later goes on, the earlier one stops", async () => {
  const host = await openHost(), dana = act(host, "dana");
  const first = (await dana("open")).screen, second = (await dana("open")).screen;
  await dana("save", { screen: second, slot: "main", game: solo(1) });
  const late = await dana("save", { screen: first, slot: "main", game: solo(2, { moves: won }) });
  assert.equal(late.elsewhere, true);
  assert.equal(late.solo.main.id, id(1));
  assert.equal(late.player.solo, 0);
});

test("a game the rules don't allow is refused", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  for (const moves of [`${won}aa`, "hhhh", "zz", "h"]) {
    const answer = await host.run("save", { screen, slot: "main", game: solo(1, { moves }) }, "dana");
    if (answer.ok) assert.notEqual((await dana("look", { screen })).player.solo, 1, moves);
  }
  assert.equal((await host.run("save", { screen, slot: "main", game: solo(1, { step: 9 }) }, "dana")).ok, false);
  assert.equal((await host.run("open", null, null)).ok, false);
});

test("steps go up and down, an undone or chosen game leaves them", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  let n = 0, last;
  const plays = async (more) => (last = (await dana("save", { screen, slot: more.chosen ? "chosen" : "main", game: solo(++n, { moves: won, step: last?.step ?? 0, ...more }) })).player);
  await plays({}); await plays({});
  assert.equal(last.step, 2);
  await plays({ undone: true });            // the third still counts, and what teaches ends: a step easier
  assert.deepEqual([last.step, last.solo], [2, 3]);
  await plays({ undone: true });
  assert.deepEqual([last.step, last.top], [2, 3]);
  await plays({ mine: 2 });                 // the other side won
  assert.equal(last.step, 1);
  await plays({ step: 8, chosen: true });
  assert.deepEqual([last.step, last.top, last.stamps, last.solo], [1, 9, 1, 5]);
  await plays({ moves: "hhii", resigned: true });
  assert.deepEqual([last.step, last.solo], [1, 5]);
  await plays({ moves: short, resigned: true });
  assert.deepEqual([last.step, last.solo], [0, 6]);
});

test("a lost game is won back", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  await dana("save", { screen, slot: "main", game: solo(1, { mine: 2, moves: won }) });
  await dana("settle", { key: `c:${id(1)}`, turn: 5, instead: at("hh"), why: "three" });
  assert.equal((await dana("look", { screen })).again, 1);
  const back = await dana("save", { screen, slot: "back", game: solo(2, { mine: 1, moves: won, of: `c:${id(1)}`, from: 5 }) });
  assert.deepEqual([back.again, back.player.back, back.player.solo], [0, 1, 1]);
  assert.equal((await dana("games")).games[0].again, 2);
  await dana("drop", { key: `c:${id(1)}`, screen });
  assert.equal((await dana("games")).games.length, 0);
});

test("two play by a link to the end, and both records change once", async () => {
  const host = await openHost();
  const { one, two, both, plays, now } = await table(host);
  assert.deepEqual([one.you, two.you], [0, 1]);
  const { turn } = await now();
  assert.equal((await both[1 - turn].say({ do: "place", turn: 0, at: 1 })).no, "turn");
  await plays("hh");
  assert.equal((await both[1 - turn].say({ do: "place", turn: 1, at: at("hh") })).no, "taken");
  assert.equal((await both[1 - turn].say({ do: "place", turn: 0, at: 3 })).no, "turn");
  await both[turn].say({ do: "ask", what: "undo" });
  assert.equal((await both[turn].say({ do: "yes" })).table.moves, "hh");
  assert.equal((await both[1 - turn].say({ do: "yes" })).table.moves, "");
  const end = await plays(won);
  assert.deepEqual([end.state, end.winner, end.how], ["over", turn, "five"]);
  const skill = Object.fromEntries((await act(host, "dana")("ranks")).ever.map((each) => [each.name, each.score]));
  assert.deepEqual(skill, {}); // three games first
  const people = host.data.prepare("SELECT skill, games, wins FROM players ORDER BY skill DESC").all().map((each) => ({ ...each }));
  assert.deepEqual(people.map((each) => [each.games, each.wins]), [[1, 1], [1, 0]]);
  assert.equal(people[0].skill + people[1].skill, 2000);
  assert.equal(people[0].skill, 1012); // black was to win more than half of them
  assert.equal((await one.say({ do: "place", turn: 9, at: 7 })).no, "over");
  await one.say({ do: "again" });
  const next = (await two.say({ do: "again" })).table;
  assert.deepEqual([next.state, next.black, next.round], ["playing", 1 - turn, 2]);
});

test("of two who sit down or press at once one is first", async () => {
  const host = await openHost();
  const { one, two, both, now, seat } = await table(host);
  const three = seat({ person: "jo" });
  await three.say({ do: "hello" });
  assert.equal(three.you, -1);
  assert.equal((await three.say({ do: "place", turn: 0, at: 5 })).no, "watching");
  const { turn } = await now();
  await Promise.all([both[turn].say({ do: "place", turn: 0, at: 5 }), both[turn].say({ do: "place", turn: 0, at: 6 })]);
  assert.equal((await now()).moves.length, 2);
  void one, two;
});

test("the server is started anew, and the game stands", async () => {
  const host = await openHost({ people: { dana: "Dana", min: "Min" } });
  const { room, plays } = await table(host);
  await plays("hhii");
  const later = host.enter(room, { person: "min" }, () => {});
  good(await later.say({ do: "hello" }));
  const home = await act(host, "min")("open");
  assert.equal(home.tables[0].moves, "hhii");
  assert.equal(home.tables[0].name, "Dana");
});

test("a clock waits till both are ready, and ends a game", async () => {
  const host = await openHost();
  const { one, two, both, now, plays } = await table(host, { given: { clock: 30 } });
  assert.equal((await now()).state, "held");
  assert.equal((await one.say({ do: "place", turn: 0, at: 0 })).no, "held");
  await one.say({ do: "ready" });
  assert.equal((await two.say({ do: "ready" })).table.state, "playing");
  await plays("hhiihjij");
  const { turn } = await now();
  assert.equal((await both[1 - turn].say({ do: "late" })).table.state, "playing");
  host.clock.ahead += 33;
  assert.equal((await both[turn].say({ do: "place", turn: 4, at: 0 })).table.how, "time");
  assert.equal((await now()).winner, 1 - turn);
  assert.equal(host.data.prepare("SELECT count(*) AS n FROM players WHERE games > 0").get().n, 0); // four moves only
});

test("a clock no one watched stops, and the one who comes back may win", async () => {
  const host = await openHost();
  const { one, two, both, now, plays } = await table(host, { given: { clock: 60 } });
  await one.say({ do: "ready" }); await two.say({ do: "ready" });
  await plays("hhiihjijhk");
  const { turn } = await now();
  host.clock.ahead += 3600;
  assert.equal((await both[1 - turn].say({ do: "late" })).table.state, "held");
  assert.equal((await both[1 - turn].say({ do: "void" })).no, "early");
  assert.equal((await both[1 - turn].say({ do: "idle" })).no, "early");
  host.clock.ahead += 3 * 86400;
  assert.equal((await both[turn].say({ do: "idle" })).no, "early");
  const end = (await both[1 - turn].say({ do: "idle" })).table;
  assert.deepEqual([end.winner, end.how], [1 - turn, "idle"]);
});

test("a clock that stopped, one came back ready and the other never does", async () => {
  const host = await openHost(), { one, two, plays, now } = await table(host, { given: { clock: 30 } });
  await one.say({ do: "ready" }); await two.say({ do: "ready" });
  await plays("hhaaehacfhae");
  const { turn } = await now(), [mover, other] = turn === 0 ? [one, two] : [two, one];
  host.clock.ahead += 90;               // no one was there to say that the time is up
  assert.equal((await other.say({ do: "late" })).table.state, "held");
  await mover.say({ do: "ready" });     // whose time it was comes back, the other doesn't
  assert.equal((await mover.say({ do: "idle" })).no, "early");
  host.clock.ahead += 3 * 86400 + 60;
  assert.equal((await other.say({ do: "idle" })).no, "early");
  const { table: ended } = await mover.say({ do: "idle" });
  assert.deepEqual([ended.state, ended.how, ended.winner], ["over", "idle", turn]);
});

test("days: three and the one who waited may end it, fourteen and the server does", async () => {
  const host = await openHost();
  const { both, now, plays, room } = await table(host);
  await plays("hhiihjijhk");
  const { turn } = await now();
  assert.equal((await both[1 - turn].say({ do: "idle" })).no, "early");
  host.clock.ahead += 15 * 86400;
  await act(host, "jo")("open").catch(() => act(host, "dana")("open"));
  const { state, data } = host.data.prepare("SELECT state, data FROM tables WHERE room = ?").get(room);
  assert.equal(state, "over");
  assert.equal(JSON.parse(data).winner, 1 - turn);
});

test("a guest who leaves: nothing counts, and the computer may go on", async () => {
  const host = await openHost();
  const { one, two, now, plays, seat } = await table(host, { second: { guest: "g1" } });
  assert.equal(two.you, 1);
  await plays("hhii");
  assert.equal((await one.say({ do: "stand" })).no, "early");
  host.clock.ahead += 130;
  assert.equal((await one.say({ do: "stand" })).table.seats[1].stand, true);
  for (const point of read("hjij")) { const { moves } = await now(); assert.equal((await one.say({ do: "place", turn: moves.length / 2, at: point })).no, undefined); }
  assert.equal((await two.say({ do: "sit" })).table.seats[1].stand, false);
  two.leave();
  host.clock.ahead += 700;
  const other = seat({ guest: "g2" });
  await other.say({ do: "sit" });
  assert.equal(other.you, 1);
  assert.doesNotMatch(JSON.stringify(other.heard), /dana|Dana/);
  host.clock.ahead += 130;
  await one.say({ do: "void" });
  assert.equal((await now()).how, "void");
  assert.equal((await act(host, "dana")("games")).games.length, 0);
  assert.equal(host.data.prepare("SELECT count(*) AS n FROM players WHERE games > 0").get().n, 0);
});

test("one sets three stones, the other chooses the color", async () => {
  const host = await openHost();
  const { both, now, plays } = await table(host, { given: { swap: true } });
  const { opener } = await now();
  await plays("hhiihj");
  assert.equal((await both[opener].say({ do: "pick", what: "black" })).no, "not");
  assert.equal((await both[1 - opener].say({ do: "place", turn: 3, at: 0 })).no, "choose");
  const { table: picked } = await both[1 - opener].say({ do: "pick", what: "black" });
  assert.deepEqual([picked.black, picked.turn], [1 - opener, opener]);
  assert.equal((await both[opener].say({ do: "ask", what: "undo" })).no, "not");
});

test("someone asked by name says yes or no, an open seat is anyone's", async () => {
  const host = await openHost({ people: { dana: "Dana", min: "Min", jo: "Jo" } });
  const dana = act(host, "dana"), min = act(host, "min"), jo = act(host, "jo");
  await min("set", { tell: true });
  const { room } = await dana("invite", { clock: 0, person: "min" });
  assert.equal(host.notices.length, 1);
  assert.equal((await min("open")).tables[0].asks, "me");
  assert.equal((await jo("open")).tables.length, 0);
  const place = host.enter(room, { person: "jo" }, () => {});
  good(await place.say({ do: "sit" }));
  assert.equal((await dana("look")).tables[0].state, "waiting");
  await min("withdraw", { room });
  assert.equal((await dana("look")).tables.length, 0);
  const open = await dana("invite", { clock: 0, listed: true });
  const seen = (await jo("open")).open;
  assert.deepEqual([seen.length, seen[0].room, seen[0].name], [1, open.room, ""]);
  assert.equal((await host.run("invite", { clock: 7 }, "dana")).ok, false);
});

test("the same two are counted six times a week", async () => {
  const host = await openHost();
  const { one, two, plays } = await table(host);
  for (let n = 0; n < 8; n++) { await plays(won); await one.say({ do: "again" }); await two.say({ do: "again" }); }
  const { scored, one_won, two_won } = host.data.prepare("SELECT * FROM pairs").get();
  assert.equal(scored, 8);
  assert.equal(one_won + two_won, 8);
  assert.deepEqual(host.data.prepare("SELECT won FROM weeks").all().map((each) => each.won), [3, 3]);
  const { ever, few } = await act(host, "dana")("ranks");
  assert.equal(ever.length, 2);
  assert.equal(few, true);
  await act(host, "dana")("set", { nameless: true });
  const seen = (await act(host, "min")("ranks")).ever;
  assert.equal(seen.filter((each) => each.name === "").length, 1);
});

test("every day's problem is won by fours alone, and a wrong way isn't", async () => {
  const lines = readFileSync(new URL("../worker/puzzles.txt", import.meta.url), "utf8").trim().split("\n");
  for (const line of lines) {
    const moves = read(line.slice(2));
    assert.ok(byFours(new Sight({ renju: false, moves }), moves.length % 2 ? 2 : 1, Number(line[0]) + 1, { left: 60000 }), line);
  }
  const host = await openHost(), dana = act(host, "dana"), { day } = await dana("open");
  const moves = read(day.moves), way = byFours(new Sight({ renju: false, moves }), 1, 8, { left: 60000 }).filter((_, n) => n % 2 === 0);
  assert.equal((await host.run("solve", { day: day.day, moves: [0, 1, 2] }, "dana")).ok, false);
  assert.equal((await host.run("solve", { day: day.day - 3, moves: way }, "dana")).ok, false);
  const after = await dana("solve", { day: day.day, moves: way });
  assert.deepEqual([after.solved, after.count], [true, 1]);
  void written;
});
