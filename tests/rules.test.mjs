// The rules, and that the worker's say the same:  node --test tests/
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BLACK, WHITE, dead, fiveThrough, forbidden, newBoard, newGame, over, play, replay, takeBack, turnOf, winnerOf } from "../ui/rules.js";
import { Sight, choose, finish, follow, hint, lookBack, review } from "../ui/engine.js";
import { LINES as COLLECTION } from "../ui/problems.js";
import { answer, wayOn } from "../ui/tutor.js";
import { holdsOut, leads, parse, trulyHolds } from "./collection.mjs";
import { besides, read, stands, why as reason } from "../ui/signs.js";
import { chances, match } from "./measure.mjs";
import { NEAR, fewest, read as stonesOf, shared } from "./puzzles.mjs";
import { LESSONS, answersTo, movesOf } from "../ui/lessons.js";

/** A board from its rows: x black, o white, and * the point asked about. */
export function drawn(...rows) {
  const board = newBoard();
  let point = -1;
  rows.forEach((row, y) => [...row].forEach((mark, x) => {
    const p = (y + 3) * 15 + x;
    if (mark === "x") board[p] = BLACK; else if (mark === "o") board[p] = WHITE; else if (mark === "*") point = p;
  }));
  return { board, point };
}
const why = (...rows) => { const { board, point } = drawn(...rows); return forbidden(board, point); };

const cases = [
  ["one three is allowed", "", "....xx*"],
  ["two open threes", "threes", "...xx*..", ".....x..", ".....x.."],
  ["a three and a closed three", "", "..oxx*..", ".....x..", ".....x.."],
  ["a split three counts", "threes", "..x.x*...", ".....x...", ".....x..."],
  ["two fours", "fours", "..xxx*..", ".....x..", ".....x..", ".....x.."],
  ["two fours on one line", "fours", ".x.xx*..x..".replace("*..x", "*.x.")],
  ["two fours on one line, three between", "fours", "x.x*x.x"],
  ["an open four is one four", "", "...xxx*..."],
  ["a four and a three are allowed", "", "..xxx*..", ".....x..", ".....x.."],
  ["six in a row", "long", ".xxx*xx."],
  ["five wins though it makes two threes", "", ".oxxxx*.", "......x.", "......x."],
  ["five wins though it makes six the other way", "", "xxxx*....", "....x....", "....x....", "....x....", "....x....", "....x...."],
  ["a three with no room for an open four", "", "o.xx*.o..", "....x....", "....x...."],
  ["at the edge", "", "xx*......", "..x......", "..x......"],
];
for (const [name, answer, ...rows] of cases) test(`Renju: ${name}`, () => assert.equal(why(...rows), answer));

test("Renju: a three whose open four black may not make is no three", () => {
  // The row's next points are each forbidden, as either would make a second four or six.
  const { board, point } = drawn("..xx*....", "....x....", "....x....");
  assert.equal(forbidden(board, point), "threes");
  // White closes one side of the row, and it is a three no more.
  board[3 * 15 + 1] = WHITE;
  assert.equal(forbidden(board, point), "");
});

test("five, six, and black's six in Renju", () => {
  const { board } = drawn(".xxxxxx.", ".oooooo.");
  assert.equal(fiveThrough(board, 3 * 15 + 2, false).length, 6);
  assert.equal(fiveThrough(board, 3 * 15 + 2, true), null);
  assert.equal(fiveThrough(board, 4 * 15 + 2, true).length, 6);
});

test("a game goes by its turns and ends", () => {
  const game = newGame();
  for (const p of [0, 15, 1, 16, 2, 17, 3, 18]) assert.equal(play(game, p), "");
  assert.equal(play(game, 3), "taken");
  assert.equal(play(game, 225), "taken");
  assert.equal(play(game, 1.5), "taken");
  assert.equal(play(game, 4), "");
  assert.equal(winnerOf(game), BLACK);
  assert.equal(play(game, 100), "over");
  takeBack(game);
  assert.equal(over(game), false);
  assert.equal(game.board[4], 0);
});

test("no row runs over the board's edge", () => {
  const game = replay([13, 100, 14, 102, 15, 104, 16, 106, 17]);
  assert.equal(over(game), false);
});

test("the worker's rules say the same of every point of many games", { timeout: 60000 }, () => {
  const asked = [];
  for (let seed = 0; seed < 400; seed++) {
    const chance = chances(seed), renju = seed % 4 !== 0, game = newGame(renju);
    // Stones thrown down close together make more doubles than people do.
    while (!over(game) && game.moves.length < 60) play(game, Math.floor(3 + chance() * 9) * 15 + Math.floor(3 + chance() * 9));
    const from = replay(game.moves.slice(0, -1), renju);
    asked.push({ renju, moves: game.moves, winner: winnerOf(game), before: [...from.board].map((cell, p) => (cell ? "" : forbidden(from.board, p))) });
  }
  assert.ok(asked.flatMap((each) => each.before).filter(Boolean).length > 40, "too few forbidden points to tell by");
  const folder = mkdtempSync(join(tmpdir(), "rules-"));
  cpSync(new URL("../worker/rules.go", import.meta.url), join(folder, "rules.go"));
  writeFileSync(join(folder, "go.mod"), "module rules\n\ngo 1.24\n");
  writeFileSync(join(folder, "main.go"), `package main
import ("encoding/json"; "fmt"; "os")
func main() {
	asked := []struct{ Renju bool; Moves []int; Winner byte; Before []string }{}
	if err := json.NewDecoder(os.Stdin).Decode(&asked); err != nil { panic(err) }
	for number, each := range asked {
		now, why := replay(each.Moves, each.Renju)
		if why != "" || now.winner != each.Winner { fmt.Println("game", number, why, now.winner, each.Winner) }
		if written(readMoves(written(each.Moves))) != written(each.Moves) { fmt.Println("game", number, "as text") }
		before, _ := replay(each.Moves[:len(each.Moves)-1], each.Renju)
		for point, want := range each.Before {
			if got := before.board.forbidden(point); got != want { fmt.Println("game", number, "point", point, got, "not", want) }
		}
	}
}
`);
  assert.equal(execFileSync("go", ["run", "."], { cwd: folder, input: JSON.stringify(asked), encoding: "utf8" }), "");
});

test("the three warm-ups take one, two and three fours", () => {
  const [, list] = readFileSync(new URL("../ui/days.js", import.meta.url), "utf8").match(/const trials = (\[.*?\]);/);
  assert.deepEqual(JSON.parse(list).map((moves) => fewest(read(moves), 1)), [1, 2, 3]);
});

test("a threat is told by what makes it, and where it is met", () => {
  const at = (x, y) => y * 15 + x, set = (black, white) => { const sight = new Sight({ renju: false, moves: [] }); for (const p of black) sight.put(p, 1); for (const p of white) sight.put(p, 2); return sight; };
  const three = stands(set([at(5, 7), at(6, 7), at(7, 7)], []), 1);
  assert.equal(three.level, 1);
  assert.deepEqual(three.rows, [[at(5, 7), at(6, 7), at(7, 7)]]);
  assert.ok(three.points.includes(at(4, 7)) && three.points.includes(at(8, 7)));
  // Two rows of three that are closed at one end meet in a point that makes two fours.
  const double = stands(set([at(3, 7), at(4, 7), at(5, 7), at(6, 8), at(6, 9), at(6, 10)], [at(2, 7), at(6, 11)]), 1);
  assert.deepEqual([double.level, double.double, double.points], [1, true, [at(6, 7)]]);
  const open = stands(set([at(3, 7), at(4, 7), at(5, 7), at(6, 7)], []), 1);
  assert.deepEqual([open.level, open.double], [3, false]);
});

test("what a problem's hint shows is never said to lead nowhere, and a stone that holds does", { timeout: 60000 }, () => {
  const kept = parse(COLLECTION), some = (kind, every) => kept.filter((each) => each.kind === kind).filter((_, i) => i % every === 0);
  for (const { moves } of some("t", 9)) {
    const game = replay(read(moves), false), me = turnOf(game);
    while (!over(game)) {
      assert.equal(play(game, finish(wayOn(new Sight(game), me))), "", moves);
      if (over(game)) break;
      const reply = finish(answer(game, me));
      assert.equal(reply.holds, false, moves);
      play(game, reply.point);
    }
    assert.equal(winnerOf(game), me, moves);
  }
  for (const { moves, holds } of some("h", 9)) for (const point of read(holds)) {
    const game = replay(read(moves), false), me = turnOf(game);
    play(game, point);
    assert.equal(finish(wayOn(new Sight(game), 3 - me)), -1, moves);
  }
});

test("where a hint says there is a win, following it wins", { timeout: 60000 }, () => {
  const letters = "abcdefghijklmno", from = ["hhhgigjfjhihjihf", "hhihigjfhfhggfjh", "hhhgggfffhghfihf", "hhgifhghggeiffiieeddhihgiffiejgffediciheegdhcefg"]; // Renju, where the points a five would need are often barred
  for (const text of from) {
    const game = replay(text.match(/../g).map((two) => letters.indexOf(two[1]) * 15 + letters.indexOf(two[0])), true), me = turnOf(game);
    while (!over(game) && game.moves.length < 90) {
      const mine = turnOf(game) === me, told = mine ? finish(hint(game)) : null;
      if (mine) assert.equal(told.lean, 2, `after ${game.moves.length} moves of ${text}`);
      assert.equal(play(game, mine ? told.points[0] : finish(choose(game, 20, chances(game.moves.length)))), "");
    }
    assert.equal(winnerOf(game), me);
  }
});

test("a hint and going over the game say the same of who has won", { timeout: 60000 }, () => {
  const letters = "abcdefghijklmno", points = "hhgifhghggeiffiieeddhihgiffiejgffediciheegdhcefgehdedfbdefedcfbfcgchfdgcbh".match(/../g).map((two) => letters.indexOf(two[1]) * 15 + letters.indexOf(two[0]));
  const { leans } = finish(review(replay(points, true)));
  for (let at = 20; at < points.length; at += 2) {
    assert.equal(finish(hint(replay(points.slice(0, at), true))).lean, 2, `the hint after ${at} moves`);
    assert.ok(leans[at] > 0.9 && leans[at + 1] > 0.9, `gone over, after ${at} moves: ${leans[at]}, ${leans[at + 1]}`);
  }
});

test("every problem of the collection is what it says: the hints lead to its win, and what holds, holds", { timeout: 240000 }, () => {
  const n = {};
  for (const each of parse(COLLECTION)) {
    n[each.kind] = (n[each.kind] ?? 0) + 1;
    if (each.kind === "h") { assert.equal(trulyHolds(each).length, each.holds.length / 2, `h${n.h}`); assert.ok(holdsOut(each), `h${n.h}: a win is left against it`); }
    else assert.ok(leads(each), `${each.kind}${n[each.kind]}`);
  }
});

test("no two of the days' problems are one, nor two places of the lessons", { timeout: 60000 }, () => {
  const days = readFileSync(new URL("../worker/puzzles.txt", import.meta.url), "utf8").trim().split("\n").map((line) => stonesOf(line.slice(2)));
  days.forEach((each, i) => { for (let k = 0; k < i; k++) assert.ok(shared(days[k], each) < NEAR, `${k + 1} and ${i + 1}`); });
  const places = LESSONS.flat();
  places.forEach((each, i) => { assert.ok(answersTo(each).length > 0); for (let k = 0; k < i; k++) assert.ok(shared(movesOf(places[k]), movesOf(each)) < 1, `places ${k + 1} and ${i + 1}`); });
});

test("what lost a game is told as it was: a three that was blocked on the wrong side isn't one left open", { timeout: 60000 }, () => {
  // White's J9 closes one side of black's G12 H11 I10, where only F13 would have held.
  const at = (text) => text.split(" ").map((each) => (15 - Number(each.slice(1))) * 15 + each.charCodeAt(0) - 65);
  const black = at("H8 G9 H10 F10 F8 F11 H11 I11 D12 G12 I10"), white = at("I9 I8 H9 G10 F9 G11 I7 E11 J12 E7 J9");
  const moves = black.flatMap((stone, i) => [stone, white[i]]), game = replay(moves, true);
  assert.equal(reason(game, { turn: 21, instead: at("F13")[0], kind: "three" }), "why.side");
  assert.equal(reason(replay([...moves.slice(0, 21), at("A1")[0]], true), { turn: 21, instead: at("F13")[0], kind: "three" }), "why.three");
});

test("a stone away from the three is not said to have blocked it", () => {
  const at = (name) => (15 - Number(name.slice(1))) * 15 + name.charCodeAt(0) - 65;
  const row = [at("F8"), at("G8"), at("H8")];
  assert.ok(besides(row, at("E8")) && besides(row, at("I8")) && besides(row, at("D8")));
  assert.ok(!besides(row, at("C8")) && !besides(row, at("G9")) && !besides(row, at("L11")));
});

test("a game gone over falls where it was lost, and not before", () => {
  let seen = 0;
  for (const seed of [1, 3, 5, 6, 8, 10, 11, 12]) {
    const { game } = match(seed % 2 ? "expert" : "average", 15 + seed % 6, chances(seed * 131));
    const found = game.five && finish(lookBack(game));
    if (!found || found.instead < 0 || game.board[game.five[0]] !== 2) continue;
    seen++;
    const { leans, turns } = finish(review(game, found)), sign = found.turn % 2 === 0 ? 1 : -1;
    assert.ok(leans[found.turn] * sign >= -0.5, `game ${seed}: told as lost before it was`);
    assert.ok(leans.slice(found.turn + 1).every((lean) => lean * sign < -0.79), `game ${seed}: not told as lost after it was`);
    const turn = turns.find((each) => each.turn === found.turn);
    assert.ok(turn);
    if (leans[found.turn] * sign < -0.15 && !["win", "way", "five"].includes(found.kind)) assert.ok(turn.late, `game ${seed}: behind by then, and not said so`);
  }
  assert.ok(seen >= 4);
});

test("what the hint gave is not blamed afterwards", () => {
  for (const [first, step, me] of [["hhigih", 20, 1], ["hhghii", 18, 1], ["hhihhigg", 20, 1]]) {
    const game = newGame();
    for (const point of read(first)) play(game, point);
    while (!over(game) && game.moves.length < 60) {
      const mine = game.moves.length % 2 === me - 1, told = mine && finish(hint(game));
      if (mine) (game.advised ??= {})[game.moves.length] = told.points;
      play(game, mine ? told.points[0] : finish(choose(game, step, () => 0.3)));
    }
    if (!game.five || game.board[game.five[0]] === me) continue;
    const found = finish(lookBack(game)), { turns } = finish(review(game, found));
    for (const { turn } of [...turns, ...(found.instead >= 0 ? [found] : [])]) assert.ok(!game.advised[turn]?.includes(game.moves[turn]), `${first}: move ${turn + 1}`);
  }
});

/** A game nobody can win: pairs side by side, one row the other way round of the last. */
export const drawnOut = () => {
  const [black, white] = [0, 1].map((half) => Array.from({ length: 225 }, (_, p) => p).filter((p) => (((p % 15) >> 1) + Math.floor(p / 15)) % 2 === half)), moves = [];
  while (white.length && black.length) moves.push(black.shift(), white.shift());
  return moves;
};
test("a game no five can come of is drawn before the board is full", () => {
  const game = newGame(), moves = drawnOut();
  let since = -1;
  for (const point of moves) {
    assert.equal(play(game, point), "");
    if (since < 0 && dead(game)) since = game.moves.length;
  }
  assert.ok(since > 60 && since < 225, `drawn from ${since} on`);
  assert.equal(over(game), false); // a table of two people plays on till they agree
  assert.equal(dead(replay(moves.slice(0, since - 1))), false);
});

test("from a better point it goes on by moves that may be made, and stops at a five", () => {
  for (const seed of [3, 11, 19, 27]) {
    const { game } = match("average", 6, chances(seed)), { turns } = finish(review(game));
    for (const { turn, instead } of turns.filter(({ instead }) => instead >= 0)) {
      const line = finish(follow(game, turn, instead)), again = replay(game.moves.slice(0, turn), game.renju);
      assert.ok(line[0] === instead && line.length <= 5 && (line.length > 1 || fiveThrough(replay([...game.moves.slice(0, turn), instead], game.renju).board, instead)));
      for (const point of line) { assert.ok(!over(again), "nothing after a five"); assert.ok(play(again, point) !== false, "a move that may not be made"); }
    }
  }
});
