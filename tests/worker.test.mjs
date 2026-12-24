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
const solo = (n, more = {}) => ({ id: id(n), ladder: 2, step: 0, mine: 1, renju: false, moves: short, chosen: false, undone: false, resigned: false, ...more });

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

test("a game goes on where it was left: only a device that really played on stands in the way", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  const save = (mark, after, more = {}, rest = {}) => dana("save", { screen: "any", slot: "main", mark, after, game: solo(1, more), ...rest });
  const long = `${short}oooc`;
  await save("a", [""]);
  await dana("open"); // looked at elsewhere
  assert.equal((await save("b", ["a"], { moves: long })).refused, undefined);
  assert.equal((await save("b", ["a"], { moves: long })).refused, undefined); // the answer was lost, and it is sent again
  const other = await save("c", ["a"]); // had not heard of it
  assert.deepEqual([other.refused, other.solo.main.moves], [true, long]);
  assert.equal((await save("d", ["a"], { moves: long })).refused, undefined); // the very same
  assert.equal((await save("e", ["b"], { moves: `${long}oaob` }, { answer: true })).refused, true); // before that
  assert.equal((await save("e", ["d"], { moves: `${long}oa` }, { answer: true })).refused, undefined); // the other only had the computer answer
  assert.equal((await save("f", ["d"], { moves: short, undone: true })).refused, undefined); // stones taken back are no other game
  // It ended on one device: the other's end isn't counted, a game of its own is, beside what stands.
  assert.equal((await save("g", ["f"], { moves: won })).player.solo, 1);
  assert.equal((await save("h", ["f"], { moves: won, mine: 2 })).player.solo, 1);
  await dana("save", { screen, slot: "main", mark: "i", after: ["g"], game: solo(2) });
  const beside = await dana("save", { screen, slot: "main", mark: "j", after: ["f"], game: solo(3, { moves: won }) });
  assert.deepEqual([beside.refused, beside.player.solo, beside.solo.main.id], [undefined, 2, id(2)]);
  // A screen from before there were marks still gives way to a later one.
  assert.equal((await dana("save", { screen, slot: "main", game: solo(2, { moves: won }) })).elsewhere, true);
  const old = (await dana("open")).screen;
  await dana("save", { screen: "new", slot: "climb", mark: "p", after: [""], game: solo(5) });
  await dana("save", { screen: "new", slot: "climb", mark: "q", after: ["p"], game: solo(5, { moves: long }) });
  const behind = await dana("save", { screen: old, slot: "climb", game: solo(5) }); // the later screen's open, and yet behind what was played since
  assert.deepEqual([behind.elsewhere, behind.solo.climb.moves], [true, long]);
  assert.equal((await dana("save", { screen: old, slot: "climb", game: solo(5, { moves: `${long}oaob` }) })).elsewhere, false);
});

test("what was done before there were achievements is counted, and so is the day's problem, in a row", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  await dana("save", { screen, slot: "main", game: solo(1, { moves: won }) });
  await dana("did", { kind: "lesson", numbers: [0] }); await dana("did", { kind: "problem", numbers: [260] });
  const { feats } = await dana("look", { screen });
  assert.deepEqual([feats.foe0, feats.won, feats.white, feats.lesson, feats.problemT, feats.days], [1, 1, 0, 1, 1, 0]);
});

test("a guest's seat is free as soon as its page is gone, and only another guest's to take", async () => {
  const host = await openHost(), { one, two, plays, seat } = await table(host, { second: { guest: "g1" } });
  await plays("hh");
  const back = seat({ guest: "g2" }), other = seat({ person: "min" });
  assert.equal((await back.say({ do: "hello" })).table.seats.some((each) => each.free), false);
  host.clock.ahead += 6; // only quiet: it is still there
  assert.equal((await back.say({ do: "here" })).table.seats[1].free, undefined);
  await back.say({ do: "sit" });
  assert.equal(back.you, -1);
  two.leave();
  host.clock.ahead += 6;
  assert.equal((await back.say({ do: "here" })).table.seats[1].free, true);
  await other.say({ do: "sit" });
  assert.notEqual(other.you, 1); // someone else with an account waits longer
  await back.say({ do: "sit" });
  assert.equal(back.you, 1);
  assert.equal((await one.say({ do: "here" })).table.moves, "hh");
});

test("a game the rules don't allow is refused", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  for (const moves of [`${won}aa`, "hhhh", "zz", "h"]) {
    const answer = await host.run("save", { screen, slot: "main", game: solo(1, { moves }) }, "dana");
    if (answer.ok) assert.notEqual((await dana("look", { screen })).player.solo, 1, moves);
  }
  assert.equal((await host.run("save", { screen, slot: "main", game: solo(1, { step: 21 }) }, "dana")).ok, false);
  assert.equal((await host.run("open", null, null)).ok, false);
});

test("steps go up and down, an undone or chosen game leaves them", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  let n = 0, last;
  const plays = async (more) => (last = (await dana("save", { screen, slot: more.chosen ? "chosen" : "main", game: solo(++n, { moves: won, step: last?.step ?? 0, ...more }) })).player);
  await plays({}); await plays({});         // one step, then two for the one won before, and one for how soon it was over
  assert.equal(last.step, 4);
  const third = await dana("save", { screen, slot: "main", game: solo(++n, { moves: won, step: 4, mine: 2 }) }); // lost, and what teaches ends: two easier still
  last = third.player;
  assert.deepEqual([last.step, last.solo, third.eased], [1, 3, true]);
  await plays({ undone: true });
  assert.deepEqual([last.step, last.top], [1, 2]);
  await plays({ step: 3, mine: 2 });        // the other side won
  assert.equal(last.step, 2);
  await plays({ step: 20, chosen: true });
  assert.deepEqual([last.step, last.top, last.stamps, last.solo], [2, 21, 1, 5]);
  await plays({ moves: "hhii", resigned: true });
  assert.deepEqual([last.step, last.solo], [2, 5]);
  await plays({ moves: short, resigned: true });
  assert.deepEqual([last.step, last.solo], [0, 6]);
  const eli = act(host, "eli"), own = (await eli("open")).screen; // who wins all three needs no easier one after them
  let now = { player: { step: 0 } };
  for (let i = 0; i < 3; i++) now = await eli("save", { screen: own, slot: "main", game: solo(20 + i, { moves: won, step: now.player.step, mine: 1 }) });
  assert.deepEqual([now.player.step, now.player.solo, !!now.eased], [7, 3, false]);
  for (let i = 3; i < 7; i++) { const before = now.player.step; now = await eli("save", { screen: own, slot: "main", game: solo(20 + i, { moves: won, step: before, mine: 1 }) }); assert.ok(now.player.step > before, "a win never brings a weaker one"); }
});

test("a screen is known again though the answer that named it got lost, and not once another came between", async () => {
  const host = await openHost(), dana = act(host, "dana"), one = (await dana("open", { before: "" })).screen;
  await dana("open", { before: one }); // this answer is lost
  assert.equal((await dana("open", { before: one })).same, true);
  const two = await dana("open", { before: one });
  assert.equal(two.same, true);
  await dana("open", { before: "" }); // another device
  assert.ok(!(await dana("open", { before: two.screen })).same);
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

test("a game that ended while one was away is told on their first screen", async () => {
  const host = await openHost(), { both, plays, now } = await table(host), { turn } = await now();
  await plays("hhii");
  await both[turn].say({ do: "resign" });
  const told = async (person) => (await act(host, person)("open")).tables.map(({ state, won, round }) => [state, !!won, round]);
  const all = [await told("dana"), await told("min")];
  assert.deepEqual(all.map((each) => each.length), [1, 1]);
  assert.deepEqual(all.flat().map(([state, , round]) => [state, round]), [["over", 1], ["over", 1]]);
  assert.deepEqual(all.flat().map(([, won]) => won).sort(), [false, true]);
  host.clock.ahead = 4 * 86400;
  assert.deepEqual(await told("dana"), []);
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
  assert.deepEqual((await dana("look")).tables.map(({ asks, state }) => [asks, state]), [["no", "waiting"]]);
  assert.equal((await min("look")).tables.length, 0);
  await dana("withdraw", { room });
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
  assert.equal((await host.run("solve", { day: day.day - 9, moves: way }, "dana")).ok, false);
  const after = await dana("solve", { day: day.day, moves: way });
  assert.deepEqual([after.solved, after.count], [true, 1]);
  void written;
});

test("the day turns at the person's own midnight, and what was solved is kept whichever side of it", async () => {
  const lines = readFileSync(new URL("../worker/puzzles.txt", import.meta.url), "utf8").trim().split("\n");
  const wins = (day) => { const moves = read(lines[day % lines.length].slice(2)); return byFours(new Sight({ renju: false, moves }), 1, 8, { left: 60000 }).filter((_, n) => n % 2 === 0); };
  const host = await openHost(), dana = act(host, "dana"), here = (await dana("open")).day.day;
  for (const ahead of [-1, 0, 1]) {
    const today = here + ahead, person = act(host, ["min", "dana", "jo"][ahead + 1]);
    assert.equal((await person("open", { today })).day.day, today);
    assert.equal((await person("day", { today, before: true })).day, today - 1);
    assert.equal((await person("solve", { today, day: today, moves: wins(today) })).solved, true);
    assert.equal((await person("open", { today })).day.solved, true);
  }
  for (const off of [-30, 2, 400]) assert.equal((await dana("open", { today: here + off })).day.day, here, "a clock that is wrong isn't followed");
  assert.equal((await dana("solve", { today: here + 1, day: here, moves: wins(here) })).solved, true, "begun before midnight");
  assert.equal((await dana("solve", { today: here, day: here - 5, moves: wins(here - 5) })).solved, true, "solved while cut off");
  assert.equal((await host.run("solve", { today: here, day: here + 1, moves: wins(here + 1) }, "dana")).ok, false);
});

test("what was kept while the computer had nine steps goes on among twenty-one", async () => {
  const old = (step) => JSON.stringify({ id: id(step), step, mine: 1, renju: false, moves: short, chosen: false, undone: false, resigned: false });
  const host = await openHost({ before: (data) => {
    data.exec("INSERT INTO players (person, step, top, solo) VALUES ('dana', 4, 5, 9), ('min', 8, 9, 30), ('jo', 2, 0, 3)");
    data.prepare("INSERT INTO solo VALUES ('dana', 'main', ?), ('min', 'main', ?)").run(old(4), old(8));
    data.exec("INSERT INTO finished (person, key, foe, step, color, renju, moves, result, how) VALUES ('dana', 'c:a', '', 3, 1, 0, 'hh', 'won', 'five'), ('dana', 'c:b', '', 3, 1, 0, 'hh', 'lost', 'five'), ('dana', 't:1', 'min', -1, 2, 0, 'hh', 'won', 'five')");
  } });
  const dana = await act(host, "dana")("open"), min = await act(host, "min")("open"), jo = await act(host, "jo")("open");
  assert.deepEqual([dana.player.step, dana.player.top, dana.solo.main.step, dana.solo.main.ladder], [10, 11, 10, 2]);
  assert.deepEqual([min.player.step, min.player.top, min.solo.main.step, jo.player.step], [20, 21, 20, 2]);
  assert.deepEqual((await act(host, "dana")("games")).games.map((each) => each.step), [-1, 9, 9]);
  assert.deepEqual((await act(host, "dana")("record")).record.map(({ foe, won, lost }) => [foe, won, lost]), [[3, 1, 1], [7, 1, 0]]);
  // A screen that was cut off since then still sends the step as it was.
  const { solo: kept } = await act(host, "dana")("save", { screen: dana.screen, slot: "main", game: { ...solo(4), ladder: undefined, step: 4 } });
  assert.equal(kept.main.step, 10);
});

test("a climb goes a step up with each win, and is over with the third loss", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  await dana("set", { knows: true });
  let n = 0, last;
  const plays = async (step, mine) => (last = (await dana("save", { screen, slot: "climb", game: solo(++n, { step, mine, moves: won }) })).player);
  assert.equal((await host.run("save", { screen, slot: "climb", game: solo(1, { step: 9, moves: won }) }, "dana")).ok, false);
  await dana("save", { screen, slot: "climb", game: solo(50, { step: 5 }) });
  assert.deepEqual((await dana("look", { screen })).player.climb, { step: 5, won: 0, lost: 0 });
  await plays(5, 1); await plays(6, 1); await plays(7, 2); await plays(7, 2);
  assert.deepEqual([last.climb, last.climbed, last.step, last.solo], [{ step: 7, won: 2, lost: 2 }, 2, 9, 100]);
  await plays(7, 2);
  assert.deepEqual([last.climb, last.climbed], [null, 2]);
});

test("two at one screen: the game is kept, and counts for no one", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  await dana("save", { screen, slot: "pair", game: solo(1, { step: -2 }) });
  assert.equal((await dana("look", { screen })).solo.pair.moves, short);
  const after = await dana("save", { screen, slot: "pair", game: solo(1, { step: -2, moves: won }) });
  assert.deepEqual([after.player.solo, after.solo.pair], [0, undefined]);
  assert.deepEqual((await dana("games")).games.map((each) => [each.kind, each.result]), [["pair", "won"]]);
  assert.equal((await dana("record")).record.length, 0);
  assert.equal((await host.run("save", { screen, slot: "main", game: solo(2, { step: -2 }) }, "dana")).ok, false);
});

test("a game at once: the seat of the one nearest in skill, or one's own is opened", async () => {
  const host = await openHost({ people: { dana: "Dana", min: "Min", jo: "Jo" } }), dana = act(host, "dana"), min = act(host, "min"), jo = act(host, "jo");
  for (const each of [dana, min, jo]) await each("open");
  host.data.exec("UPDATE players SET skill = 1400 WHERE person = 'min'; UPDATE players SET skill = 1350 WHERE person = 'jo'");
  const first = await dana("seek", { clock: 0 });
  assert.equal(first.found, false);
  assert.deepEqual(await dana("seek", { clock: 0 }), first); // one's own is waited at, not doubled
  const second = await min("invite", { clock: 0, listed: true });
  assert.equal((await jo("seek", { clock: 30 })).found, false);
  assert.deepEqual(await jo("seek", { clock: 0 }), { room: second.room, found: true });
  assert.equal((await host.run("seek", { clock: 7 }, "jo")).ok, false);
});

test("a game may be watched where that was agreed to, and names stay out where they were left out", async () => {
  const host = await openHost({ people: { dana: "Dana", min: "Min", jo: "Jo" } }), jo = act(host, "jo");
  const { plays } = await table(host);
  await plays("hhii");
  assert.equal((await jo("open")).live, 0);
  const { room, plays: goes } = await table(host, { given: { watch: true } });
  await goes("hhii");
  await act(host, "dana")("set", { nameless: true });
  assert.equal((await jo("open")).live, 1);
  assert.equal((await act(host, "min")("open")).live, 0); // one's own isn't among them
  const { games } = await jo("live");
  assert.deepEqual([games.length, games[0].room, [...games[0].names].sort()], [1, room, ["", "Min"]]);
  assert.deepEqual([...(await jo("names", { room })).names].sort(), ["", "Min"]);
  assert.deepEqual([...(await act(host, "min")("names", { room })).names].sort(), ["Dana", "Min"]);
  host.clock.ahead += 3600;
  assert.equal((await jo("live")).games.length, 0);
});

test("problems and lessons done are kept once, and records are let go of whole", async () => {
  const host = await openHost(), dana = act(host, "dana"), { screen } = await dana("open");
  await dana("did", { kind: "problem", numbers: [3, 4, 3] }); await dana("did", { kind: "problem", numbers: [4] }); await dana("did", { kind: "lesson", numbers: [0] });
  assert.deepEqual(await dana("done"), { problem: [3, 4], lesson: [0] });
  assert.deepEqual((await dana("look", { screen })).done, { problem: 2, lesson: 1 });
  for (const input of [{ kind: "else", numbers: [1] }, { kind: "problem", numbers: [-1] }, { kind: "problem", numbers: [] }]) assert.equal((await host.run("did", input, "dana")).ok, false);
  await dana("save", { screen, slot: "main", game: solo(1, { moves: won }) });
  assert.deepEqual((await dana("record")).record, [{ foe: 0, color: 1, renju: 0, won: 1, lost: 0, drawn: 0 }]);
  const after = await dana("drop", { all: true, screen });
  assert.deepEqual([after.done, (await dana("record")).record], [{}, []]);
});
