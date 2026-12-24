// Measures the game with players made up for it, on every core at once:
//   node tests/measure.mjs steps [games]    each of the computer's steps against the one below
//   node tests/measure.mjs people [games]   three kinds of people against each step
//     RENJU=1 plays by those rules; a third word picks some: "novice [1-4]"
//   node tests/measure.mjs climb [games]    twenty games in a row, the step going up and down as in the game
//   node tests/measure.mjs manner [games]   how each of the seven plays: what they push, hold and spread
//   node tests/measure.mjs flow [games]     how the danger comes and goes within a game
//   node tests/measure.mjs again [games]    what playing on from the deciding move changes
import { availableParallelism } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { GENTLE, GENTLER, Sight, choose, danger, finish, lookBack } from "../ui/engine.js";
import { FOES, HIGHEST } from "../ui/foes.js";
import { forbidden, newGame, over, play, replay, turnOf, winnerOf } from "../ui/rules.js";

export const chances = (seed) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// People: how often each stops a four, which the screen shows, and an open three,
// which it doesn't, and how they choose otherwise. `helped` is the first three
// games, in which it shows both and where to stop them; `eased` the three after,
// in which it shows both but not where.
export const PEOPLE = {
  novice: { four: 0.96, three: 0.5, how: { depth: 1, wide: 14, nodes: 400, sees: 0.35, loose: 190, fours: 1, threats: 0 } },
  helped: { four: 0.99, three: 0.92, how: { depth: 1, wide: 14, nodes: 400, sees: 0.35, loose: 190, fours: 1, threats: 0 } },
  eased: { four: 0.98, three: 0.78, how: { depth: 1, wide: 14, nodes: 400, sees: 0.35, loose: 190, fours: 1, threats: 0 } },
  careless: { four: 0.35, three: 0, how: { depth: 1, wide: 14, nodes: 400, sees: 0.1, loose: 400, fours: 0, threats: 0 } },
  led: { four: 0.7, three: 0.4, how: { depth: 1, wide: 14, nodes: 400, sees: 0.1, loose: 400, fours: 0, threats: 0 } }, // the careless one, with where to block shown
  average: { four: 0.995, three: 0.9, how: { depth: 2, wide: 10, nodes: 1200, sees: 0.85, loose: 60, fours: 2, threats: 0 } },
  expert: { four: 1, three: 0.99, how: { depth: 3, wide: 12, nodes: 5000, sees: 0.99, loose: 14, fours: 6, threats: 2 } },
};
export function person(kind, game, chance) {
  const { four, three, how } = PEOPLE[kind], me = turnOf(game);
  const stands = danger(game, me);
  const missed = stands.level >= 2 ? chance() > four : stands.level === 1 && chance() > three;
  if (missed) { // looks elsewhere: a plain move near its own stones
    const free = [];
    const mine = game.moves.filter((_, turn) => turn % 2 === game.moves.length % 2);
    for (const from of mine.length ? mine : [112]) for (const step of [-16, -15, -14, -1, 1, 14, 15, 16]) {
      const to = from + step;
      if (to >= 0 && to < 225 && game.board[to] === 0 && !stands.points.includes(to) && !(renju && me === 1 && forbidden(game.board, to)) && Math.abs((to % 15) - (from % 15)) <= 1) free.push(to);
    }
    if (free.length) return free[Math.floor(chance() * free.length)];
  }
  return finish(choose(game, how, chance));
}

/** One game: a side is a step's number or a kind of person. Answers the game and the danger each side stood in. */
const renju = process.env.RENJU === "1";
export function match(black, white, chance, from = []) {
  const game = replay(from, renju), stood = [];
  while (!over(game) && game.moves.length < 200) {
    const who = game.moves.length % 2 === 0 ? black : white;
    const point = typeof who !== "string" ? finish(choose(game, who, chance)) : person(who, game, chance);
    const why = play(game, point);
    if (why) throw new Error(`${why} at ${point} in ${game.moves}`);
    if (!over(game)) stood.push(danger(game, turnOf(game)).level);
  }
  return { game, stood };
}

const jobs = {
  steps({ step }, chance, index) {
    const first = index % 2 === 0, { game } = match(first ? step : step - 1, first ? step - 1 : step, chance);
    return { won: winnerOf(game) === (first ? 1 : 2) ? 1 : 0, long: game.moves.length, begins: String(game.moves.slice(0, 10)) };
  },
  people({ kind, step }, chance, index) {
    const first = index % 2 === 0, { game, stood } = match(first ? kind : step, first ? step : kind, chance);
    const mine = stood.filter((_, turn) => (turn % 2 === 1) === first);
    return { won: winnerOf(game) === (first ? 1 : 2) ? 1 : 0, first, long: game.moves.length, crises: mine.filter((each, i) => each > 0 && !(mine[i - 1] > 0)).length };
  },
  climb({ kind }, chance) {
    let step = 0, lost = 0, streak = 0, losses = 0;
    const steps = [], won = [], crises = [], long = [];
    for (let n = 0; n < 20; n++) {
      const foe = step <= 1 && losses >= 2 ? losses >= 4 ? GENTLER : GENTLE : step; // as the game does
      const first = n % 2 === 0, who = kind === "careless" && n < 3 ? "led" : kind !== "novice" || n > 5 && lost < 2 ? kind : n < 3 ? "helped" : "eased", { game, stood } = match(first ? who : foe, first ? foe : who, chance);
      const mine = stood.filter((_, turn) => (turn % 2 === 1) === first);
      const win = winnerOf(game) === (first ? 1 : 2);
      steps.push(step); won.push(win ? 1 : 0); long.push(game.moves.length);
      crises.push(mine.filter((each, i) => each > 0 && !(mine[i - 1] > 0)).length);
      step = Math.max(0, Math.min(HIGHEST, step + (win ? streak > 0 ? game.moves.length <= 13 ? 3 : 2 : 1 : -1) - ((n === 2 || n === 5) && !win ? 2 : 0)));
      streak = win ? streak + 1 : 0; // a step easier each time some of the help ends, but for who won
      losses = win ? Math.max(0, losses - 1) : Math.min(6, losses + 1);
      lost = win ? 0 : lost + 1;         // two lost in a row, and threes are shown until one is won
    }
    return { steps, won, crises, long };
  },
  manner({ step }, chance, index) { // against the even one of its own strength
    const first = index % 2 === 0, { game } = match(first ? step : 10, first ? 10 : step, chance), told = { own: 0, holds: 0, fours: 0, far: 0, beside: 0, slant: 0, near: 0, met: 0, many: 0, could: 0, did: 0 };
    game.moves.forEach((point, turn) => {
      if (turn < 4 || (turn % 2 === 0) !== first) return;
      const sight = new Sight({ renju: false, moves: game.moves.slice(0, turn) }), color = turn % 2 === 0 ? 1 : 2, mine = sight.worth[color][point], theirs = sight.worth[3 - color][point];
      told.many++;
      if (mine > theirs) told.own++; else told.holds++;
      if (sight.kind[color][point] >= 3 && sight.kind[color][point] < 6 && turn < game.moves.length - 8) told.fours++;
      if (turn < game.moves.length - 8 && sight.find(3 - color, 6) === -1 && sight.all(color, 3).length) { told.could++; if (sight.kind[color][point] >= 3) told.did++; }
      const last = game.moves.slice(0, turn).map((p) => Math.max(Math.abs(p % 15 - point % 15), Math.abs((p / 15 | 0) - (point / 15 | 0))));
      if (Math.min(...last) > 1) told.far++;
      if (last.at(-2) === 1) told.beside++;
      game.moves.slice(0, turn).forEach((p, i) => { if (i % 2 === turn % 2 && last[i] === 1) { told.near++; if (p % 15 !== point % 15 && (p / 15 | 0) !== (point / 15 | 0)) told.slant++; } });
      if (last.at(-1) === 1) told.met++;
    });
    return { ...told, won: winnerOf(game) === (first ? 1 : 2) ? 1 : 0, long: game.moves.length };
  },
  flow({ kind, step }, chance, index) {
    const first = index % 2 === 0, { game, stood } = match(first ? kind : step, first ? step : kind, chance);
    return { stood: stood.filter((_, turn) => (turn % 2 === 1) === first), won: winnerOf(game) === (first ? 1 : 2) ? 1 : 0 };
  },
  again({ kind, step }, chance) {
    const { game } = match(kind, step, chance);
    if (winnerOf(game) !== 2) return { lost: 0 };
    const seen = finish(lookBack(game));
    if (!seen || seen.instead < 0) return { lost: 1, found: 0, long: game.moves.length };
    const from = game.moves.slice(0, seen.turn);
    const right = match(kind, step, chance, [...from, seen.instead]).game;
    const same = match(kind, step, chance, [...from, game.moves[seen.turn]]).game;
    return { lost: 1, found: 1, turn: seen.turn, long: game.moves.length, kind: seen.kind, right: winnerOf(right) === 1 ? 1 : 0, same: winnerOf(same) === 1 ? 1 : 0 };
  },
};

if (!isMainThread && workerData?.measure) {
  parentPort.on("message", ({ job, what, index }) => {
    const chance = chances(index * 7919 + (what.step ?? 0) * 104729 + (what.kind ?? "").length * 31 + 5);
    parentPort.postMessage(jobs[job](what, chance, index));
  });
} else if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [job = "people", games = "40", only = ""] = process.argv.slice(2);
  const kinds = Object.keys(PEOPLE), range = [...Array(HIGHEST + 1).keys()], tens = [...Array(10).keys()];
  const own = [["novice", 2], ["average", 10], ["expert", 18]].map(([kind, step]) => ({ kind, step })); // where each ends up
  const whats = { steps: range.slice(1).map((step) => ({ step })), people: kinds.flatMap((kind) => range.map((step) => ({ kind, step }))),
    climb: kinds.filter((kind) => kind !== "helped" && kind !== "eased" && kind !== "led").map((kind) => ({ kind })), again: own, flow: own, manner: range.filter((step) => step % 3 === 1).map((step) => ({ step })) }[job].filter((what) => !only || new RegExp(only).test(`${what.kind ?? ""} ${what.step + 1}`));
  const todo = whats.flatMap((what) => Array.from({ length: Number(games) }, (_, index) => ({ job, what, index })));
  const done = new Map(whats.map((what) => [what, []]));
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, () => new Promise((finished, failed) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { measure: true } });
    let now;
    const next = () => { now = todo.pop(); if (now) worker.postMessage(now); else worker.terminate().then(finished); };
    worker.on("message", (answer) => { done.get(now.what).push(answer); next(); });
    worker.on("error", failed);
    next();
  })));
  const mean = (list) => list.reduce((sum, each) => sum + each, 0) / (list.length || 1), round = (n) => Math.round(n * 10) / 10;
  const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  for (const [what, all] of done) {
    const name = [what.kind, what.step !== undefined && `step ${what.step + 1}`].filter(Boolean).join(" ");
    if (job === "climb") {
      const by = (key) => [...Array(20).keys()].map((n) => round(mean(all.map((each) => each[key][n])) + (key === "steps" ? 1 : 0)));
      console.log(`${name}\n  step   ${by("steps").join(" ")}\n  won    ${by("won").join(" ")}\n  crises ${by("crises").join(" ")}\n  moves  ${by("long").join(" ")}`);
      console.log(`  one run: ${all[0].steps.map((s, i) => `${s + 1}${all[0].won[i] ? "+" : "-"}${all[0].crises[i]}`).join(" ")}`);
    } else if (job === "manner") {
      const part = (key) => `${Math.round(100 * mean(all.map((each) => each[key] / (each.many || 1))))}%`;
      console.log(`${FOES[Math.floor(what.step / 3)].who}: its own rows ${part("own")}, the other's ${part("holds")}, fours ${part("fours")} (${Math.round(100 * mean(all.map((each) => each.did)) / (mean(all.map((each) => each.could)) || 1))}% of when it could), apart ${part("far")}, beside its last ${part("beside")}, on the slant ${Math.round(100 * mean(all.map((each) => each.slant)) / mean(all.map((each) => each.near)))}% of its neighbors, beside the stone just played ${part("met")}, moves ${middle(all.map((each) => each.long))}, won ${Math.round(100 * mean(all.map((each) => each.won)))}%`);
    } else if (job === "again") {
      const lost = all.filter((each) => each.lost), found = lost.filter((each) => each.found);
      const why = {}; for (const { kind } of found) why[kind] = (why[kind] ?? 0) + 1;
      console.log(`${name}: lost ${lost.length} of ${all.length}, found ${found.length}, ${round(mean(found.map((each) => each.long - each.turn)))} moves before the end; from there again: won ${round(mean(found.map((each) => each.right)) * 100)}% with the other move, ${round(mean(found.map((each) => each.same)) * 100)}% with the same`, why);
    } else if (job === "flow") {
      const long = all.filter((each) => each.stood.length >= 5);
      const tenth = tens.map((n) => Math.round(100 * mean(long.map(({ stood }) => stood.slice(Math.floor(n * stood.length / 10), Math.floor((n + 1) * stood.length / 10) || 1).some((each) => each > 0) ? 1 : 0))));
      const met = all.flatMap(({ stood }) => stood.map((each, i) => (each > 0 && !(stood[i - 1] > 0) ? { got: stood.slice(i + 1).some((next) => next === 0) || each < 3 && i === stood.length - 1 ? 1 : 0 } : null)).filter(Boolean));
      console.log(`${name}: in danger, by tenths of a game: ${tenth.join(" ")}%; dangers a game ${round(met.length / all.length)}, got out of ${Math.round(100 * mean(met.map((each) => each.got)))}%`);
      for (const { stood, won } of long.slice(0, 5)) console.log(`   ${stood.map((each) => ".-=#"[each]).join("")} ${won ? "won" : "lost"}`);
    } else {
      const long = all.map((each) => each.long);
      if (job === "steps") console.log(`   ${new Set(all.map((each) => each.begins)).size} of ${all.length} begin unlike the others`);
      const side = (black) => Math.round(mean(all.filter((each) => each.first === black).map((each) => each.won)) * 100);
      console.log(`${name}: won ${Math.round(mean(all.map((each) => each.won)) * 100)}%${job === "people" ? ` (black ${side(true)}, white ${side(false)})` : ""}, moves ${middle(long)} (${Math.min(...long)}–${Math.max(...long)})${job === "people" ? `, crises ${round(mean(all.map((each) => each.crises)))}` : ""}`);
    }
  }
}
