// The rules, and that the worker's say the same:  node --test tests/
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BLACK, WHITE, fiveThrough, forbidden, newBoard, newGame, over, play, replay, takeBack, winnerOf } from "../ui/rules.js";
import { Sight } from "../ui/engine.js";
import { read, stands } from "../ui/signs.js";
import { chances } from "./measure.mjs";
import { fewest } from "./puzzles.mjs";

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
