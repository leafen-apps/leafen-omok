// Makes worker/puzzles.txt, the days' problems: a win by fours alone, taken
// from games the computer played with itself.
//   node tests/puzzles.mjs [seconds]
// A line is the number of fours to the five, and the position as its moves,
// two letters each. Every one is checked: there is a way, and none is shorter.
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { Sight, byFours, choose, finish } from "../ui/engine.js";
import { newGame, over, play } from "../ui/rules.js";
import { chances } from "./measure.mjs";

const letters = "abcdefghijklmno";
export const written = (moves) => moves.map((p) => letters[p % 15] + letters[Math.floor(p / 15)]).join("");
export const read = (text) => text.match(/../g).map((two) => letters.indexOf(two[1]) * 15 + letters.indexOf(two[0]));

/** The fewest fours to a win, up to `most`, or 0. */
export function fewest(moves, color, most = 8) {
  for (let fours = 0; fours <= most; fours++) {
    const budget = { left: 60000 };
    if (byFours(new Sight({ renju: false, moves }), color, fours, budget)) return fours;
    if (budget.left <= 0) return 0;
  }
  return 0;
}

/** A position as its smallest of eight, turned and mirrored: the same for all of them. */
export const alike = (moves) => Array.from({ length: 8 }, (_, way) => written(moves.map((point) => turned(point, way)).sort((a, b) => a - b))).sort()[0];
/** How much of one position stands in the other, however either is turned: 1 is all of it. */
export function shared(one, other) {
  const stones = new Set(one.map((point, turn) => point * 2 + turn % 2)), most = Math.max(one.length, other.length);
  let best = 0;
  for (let way = 0; way < 8; way++) best = Math.max(best, other.filter((point, turn) => stones.has(turned(point, way) * 2 + turn % 2)).length);
  return best / most;
}
export const NEAR = 0.8; // from here on two are one problem to who solves them
export function turned(point, way) {
  let x = point % 15, y = Math.floor(point / 15);
  if (way & 4) x = 14 - x;
  for (let i = 0; i < (way & 3); i++) [x, y] = [14 - y, x];
  return y * 15 + x;
}

function search(seed) {
  const chance = chances(seed), game = newGame(), found = [];
  const steps = [4 + Math.floor(chance() * 3), 4 + Math.floor(chance() * 3)];
  // Six stones anywhere near the middle, so that no two games go the same way.
  while (game.moves.length < 6) play(game, (4 + Math.floor(chance() * 7)) * 15 + 4 + Math.floor(chance() * 7));
  while (!over(game) && game.moves.length < 70) {
    if (game.moves.length % 2 === 0 && game.moves.length >= 10) {
      const fours = fewest(game.moves, 1);
      if (fours >= 2 && fours <= 7) {
        // How many first moves keep a way open: fewer is the better problem.
        const sight = new Sight(game);
        const first = sight.all(1, 3);
        found.push({ fours, moves: written(game.moves), choices: first.length });
        break;
      }
      if (fours === 1) break;
    }
    // One that attacks loosely and one that holds leave long wins lying about.
    play(game, finish(choose(game, { ...{ depth: 2, wide: 12, nodes: 1500, sees: 1, loose: 60, fours: 0, threats: 0 }, loose: steps[game.moves.length % 2] * 12 }, chance)));
  }
  return found;
}

if (!isMainThread && workerData?.puzzles) {
  parentPort.on("message", (seed) => parentPort.postMessage(search(seed)));
} else if (process.argv[1] === new URL(import.meta.url).pathname) {
  // From Monday: 2 3 3 4 4 5 fours, and 3 on Sunday; the lines go by the day of the week.
  const week = [2, 3, 3, 4, 4, 5, 3], wanted = 60 * 7, need = {};
  for (let n = 0; n < wanted; n++) need[week[n % 7]] = (need[week[n % 7]] ?? 0) + 1;
  const kept = { 2: [], 3: [], 4: [], 5: [] }, known = [];
  for (const line of readFileSync(new URL("../worker/puzzles.txt", import.meta.url), "utf8").trim().split("\n")) { // what is there stays, each on its day; one too near to another before it leaves its place to a new one
    const [fours, moves] = line.split(" "), stones = read(moves), pool = kept[Math.min(5, fours)];
    if (known.some((each) => shared(each, stones) >= NEAR)) pool.push(null); else { known.push(stones); pool.push({ fours: Number(fours), moves }); }
  }
  const lacks = (fours) => { const hole = kept[fours].indexOf(null); return hole >= 0 ? hole : kept[fours].length < need[fours] ? kept[fours].length : -1; };
  let seed = Number(process.argv[3] ?? 1);
  const until = Date.now() + 1000 * Number(process.argv[2] ?? 55);
  const enough = () => Date.now() > until || Object.keys(need).every((fours) => lacks(fours) < 0);
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, () => new Promise((finished) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { puzzles: true } });
    worker.on("message", (found) => {
      for (const each of found) {
        const fours = Math.min(each.fours, 5), stones = read(each.moves);
        if (each.choices < 3 || lacks(fours) < 0 || known.some((other) => shared(other, stones) >= NEAR)) continue;
        known.push(stones);
        kept[fours][lacks(fours)] = each;
      }
      if (enough() || seed > 4000000) worker.terminate().then(finished); else worker.postMessage(seed++);
    });
    worker.postMessage(seed++);
  })));
  console.log(seed, Object.fromEntries(Object.entries(kept).map(([fours, list]) => [fours, `${list.filter(Boolean).length} of ${need[fours]}`])));
  for (const fours in kept) kept[fours] = kept[fours].filter(Boolean);
  // Where there are too few, one comes again months later, turned or mirrored.
  const lines = [], used = {};
  for (let n = 0; n < wanted; n++) {
    const pool = kept[week[n % 7]], index = used[week[n % 7]] = (used[week[n % 7]] ?? -1) + 1, { fours, moves } = pool[index % pool.length];
    lines.push(`${fours} ${written(read(moves).map((point) => turned(point, [0, 5, 2, 7, 1, 4, 3, 6][Math.floor(index / pool.length) % 8])))}`);
  }
  writeFileSync(new URL("../worker/puzzles.txt", import.meta.url), lines.join("\n") + "\n");
}
