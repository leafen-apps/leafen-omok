// Makes ui/problems.js, the collection of problems to go through at one's own
// pace, taken from games the computer played with itself:
//   node tests/collection.mjs [seconds] [seed]
// What is there already stays; run it again to fill up what is missing.
//
// A line is a kind, how hard it is from 1 to 9, the position as its moves, and
// for "h" the points that hold:
//   f  win by fours alone
//   t  win by fours and open threes, where fours alone don't
//   h  the other has a win coming: the stone that holds it
//   b  Renju, as white: win by leading black to where it may not go
//
// What people solved is kept by a problem's place among those of its kind: once
// a collection went out, only add to the end of each kind.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { FOURS, SURE, Sight, WINS, byFours, byThreats, choose, finish } from "../ui/engine.js";
import { newGame, over, play, replay, winnerOf } from "../ui/rules.js";
import { answer, wayOn } from "../ui/tutor.js";
import { winsBy } from "./deep.mjs";
import { chances } from "./measure.mjs";
import { NEAR, alike, fewest, read, shared, written } from "./puzzles.mjs";

export const WANTED = { f: 240, t: 130, h: 100, b: 80 };
const FILE = new URL("../ui/problems.js", import.meta.url);
const threats = (sight, color, left, nodes) => finish(byThreats(sight, color, left, { left: nodes }));

/** How long a win by fours and threes is: the least number of threes it needs, or 0. */
function threesNeeded(position, color) {
  for (let left = 1; left <= 5; left++) if (threats(new Sight(position), color, left, 5000) !== -1) return left;
  return 0;
}
/** The points that hold a position against what the other has coming, out of all that could. */
function holding(position, color) {
  const sight = new Sight(position), theirs = 3 - color, holds = [];
  let tried = 0;
  for (let point = 0; point < 225; point++) {
    if (sight.board[point] !== 0 || sight.worth[color][point] + sight.worth[theirs][point] < 30 || !sight.may(point, color)) continue;
    tried++;
    if (sight.kind[color][point] >= FOURS) continue; // it would only put it off
    sight.put(point, color);
    const lost = sight.find(theirs, WINS) !== -1 || threats(sight, theirs, 6, 7000) !== -1;
    sight.take(point);
    if (!lost) holds.push(point);
    if (holds.length > 3) return null;
  }
  return { holds, tried };
}

/** What is shown and what is judged on the board agree to the end: the way on, taken again and again, wins. */
export function leads({ kind, moves }) {
  const game = replay(read(moves), kind === "b"), me = game.moves.length % 2 ? 2 : 1;
  for (let step = 0; step < 16; step++) {
    const point = kind === "t" ? finish(wayOn(new Sight(game), me)) : byFours(new Sight(game), me, 9, { left: 60000 })?.[0] ?? -1;
    if (point === -1 || play(game, point)) return false;
    if (over(game)) return winnerOf(game) === me;
    const reply = finish(answer(game, me));
    if (kind === "t" && reply.holds) return false;
    if (reply.point === -1 || play(game, reply.point)) return kind === "b"; // the one answer is barred
  }
  return false;
}
/** Whether every stone said to hold does to the very end: no win by fours and threes is left against it. */
// A four that is only stopped holds nothing: the same is still to be answered after it.
export const holdsOut = ({ moves, holds }) => read(holds).every((point) => {
  const after = [...read(moves), point], one = after.length % 2 ? 1 : 2;
  return !new Sight({ renju: false, moves: after }).all(one, WINS).length && winsBy(after, 3 - one) === -1;
});
/** The stones said to hold against which the game itself finds no way either, so that it takes them for right. */
export function trulyHolds({ moves, holds }) {
  const before = read(moves), me = before.length % 2 ? 2 : 1;
  return read(holds).filter((point) => {
    const sight = new Sight({ renju: false, moves: before });
    sight.put(point, me);
    return finish(wayOn(sight, 3 - me)) === -1;
  });
}
/** A problem as it may be kept, or null. */
function checked(problem) {
  if (!problem) return null;
  if (problem.kind !== "h") return leads(problem) ? problem : null;
  const holds = trulyHolds(problem), gone = problem.holds.length / 2 - holds.length;
  const one = { ...problem, hard: Math.min(9, problem.hard + (gone && holds.length < 3 ? 1 : 0)), holds: written(holds) };
  return holds.length && holdsOut(one) ? one : null;
}

function search([kind, seed]) {
  const chance = chances(seed * 31 + kind.charCodeAt(0)), renju = kind === "b", game = newGame(renju), them = kind === "b" ? 1 : 0;
  const how = (loose) => ({ depth: 2, wide: 12, nodes: 1200, sees: 1, loose, fours: 0, threats: 0 });
  while (game.moves.length < 6) play(game, (4 + Math.floor(chance() * 7)) * 15 + 4 + Math.floor(chance() * 7));
  while (!over(game) && game.moves.length < 60) {
    const color = game.moves.length % 2 === 0 ? 1 : 2;
    if (game.moves.length >= 9) {
      const position = { renju, moves: [...game.moves] }, sight = new Sight(position), quiet = sight.find(3 - color, WINS) === -1 && sight.find(color, WINS) === -1 && sight.find(color, SURE) === -1;
      if (kind === "f" && quiet) {
        const fours = fewest(position.moves, color);
        if (fours >= 2 && fours <= 7 && sight.all(color, 3).length >= 3) return { kind, hard: fours, moves: written(position.moves) };
        if (fours) return null;
      } else if (kind === "t" && quiet && sight.find(3 - color, SURE) === -1 && !byFours(sight, color, 10, { left: 4000 })) {
        const threes = threesNeeded(position, color);
        if (threes >= 1) return threes <= 4 ? { kind, hard: threes * 2, moves: written(position.moves) } : null;
      } else if (kind === "h" && quiet && !byFours(sight, color, 10, { left: 3000 }) && threats(new Sight(position), color, 3, 2500) === -1) {
        const coming = byFours(new Sight(position), 3 - color, 10, { left: 3000 }), three = coming ? 0 : threats(new Sight(position), 3 - color, 4, 5000);
        if (coming || three !== -1) {
          const found = holding(position, color);
          if (!found?.holds.length) return null;
          const one = found.tried >= 14 && checked({ kind, hard: (coming ? Math.min(4, Math.ceil(coming.length / 3)) : 5) + (found.holds.length === 1 ? 2 : found.holds.length === 2 ? 1 : 0), moves: written(position.moves), holds: written(found.holds) });
          if (one) return one; // else the game goes on, and may come to another
        }
      } else if (kind === "b" && color === 2 && quiet) {
        const way = byFours(sight, 2, 9, { left: 6000 });
        if (way && way.at(-2) === -1 && way.length >= 3) { // the last answer is one black may not give
          let shortest = 0;
          for (let left = 0; left <= 8 && !shortest; left++) if (byFours(new Sight(position), 2, left, { left: 8000 })) shortest = Math.max(1, left);
          if (!byFours(new Sight({ renju: false, moves: position.moves }), 2, 9, { left: 12000 })) return { kind, hard: shortest, moves: written(position.moves) };
          return null;
        }
        if (way) return null;
      }
    }
    const point = finish(choose(game, how(game.moves.length % 2 === them ? 20 : 60), chance));
    if (play(game, point)) return null;
  }
  return null;
}

export const parse = (text) => text.trim().split("\n").map((line) => { const [what, moves, holds] = line.split(" "); return { kind: what[0], hard: Number(what[1]), moves, ...(holds ? { holds } : {}) }; });

if (!isMainThread && workerData?.collection) {
  parentPort.on("message", (what) => parentPort.postMessage(((found) => what.kind || found?.kind !== "h" ? checked(found) : found)(what.kind ? what : search(what))));
} else if (process.argv[1] === new URL(import.meta.url).pathname) {
  const kept = { f: [], t: [], h: [], b: [] }, seen = new Set(), most = { f: { 2: 40, 3: 60, 4: 60, 5: 40, 6: 25, 7: 15 }, h: { 1: 36, 2: 36 } };
  for (const line of readFileSync(new URL("../worker/puzzles.txt", import.meta.url), "utf8").trim().split("\n")) seen.add(alike(read(line.slice(2)))); // the days' own stay theirs
  if (existsSync(FILE)) for (const each of parse((await import(FILE)).LINES)) { if (each.kind === "h" && !holdsOut(each)) continue; kept[each.kind].push(each); seen.add(alike(read(each.moves))); }
  let seed = Number(process.argv[3] ?? 1);
  const until = Date.now() + 1000 * Number(process.argv[2] ?? 55), left = () => Object.keys(WANTED).filter((kind) => kept[kind].length < WANTED[kind]);
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, () => new Promise((finished, failed) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { collection: true } });
    const next = () => { const need = left(); if (!need.length || Date.now() > until) worker.terminate().then(finished); else { seed++; worker.postMessage([need[seed % need.length], seed]); } };
    worker.on("message", (found) => {
      if (found) {
        const pool = kept[found.kind], key = alike(read(found.moves)), full = most[found.kind]?.[found.hard];
        if (!seen.has(key) && !(found.kind === "h" && pool.some((each) => shared(read(each.moves), read(found.moves)) >= NEAR)) && pool.length < WANTED[found.kind] && !(full && pool.filter((each) => each.hard === found.hard).length >= full)) { seen.add(key); pool.push(found); if (process.argv[4]) console.log(found.kind, pool.length, found.hard); }
      }
      next();
    });
    worker.on("error", failed);
    next();
  })));
  for (const [kind, list] of Object.entries(kept)) console.log(kind, `${list.length} of ${WANTED[kind]}`, JSON.stringify(list.reduce((sum, { hard }) => ({ ...sum, [hard]: (sum[hard] ?? 0) + 1 }), {})));
  const lines = Object.values(kept).flatMap((list) => list.sort((a, b) => a.hard - b.hard).map(({ kind, hard, moves, holds }) => `${kind}${hard} ${moves}${holds ? ` ${holds}` : ""}`));
  writeFileSync(FILE, `// The collection of problems. tests/collection.mjs made it, and says what a line is.\nexport const LINES = \`${lines.join("\n")}\n\`;\n`);
  console.log("seed", seed);
}
