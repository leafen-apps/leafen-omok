// What stands behind the problems of threes and fours: the way on for whoever
// solves, and the best answer of the other side. Both look the same way, so that a
// point shown is never one that is then said to lead nowhere;
// tests/collection.mjs keeps only problems where that holds to the end.
import { FOURS, PLAIN, SURE, Sight, WINS, byFours, byThreats, choose } from "./engine.js";

const DEEP = 45000;
/** The first move of a win for the side to move, or -1. */
export function* wayOn(sight, color, nodes = DEEP) {
  const five = sight.find(color, WINS);
  if (five !== -1) return five;
  for (const deep of [2, 4, 6, 10]) { // the shortest first
    yield;
    const fours = byFours(sight, color, deep, { left: 6000 });
    if (fours) return fours[0];
  }
  return yield* byThreats(sight, color, 6, { left: nodes });
}

/** The best answer to a stone just put, and whether it holds: what the attacker's threats come to is looked at to the end. */
export function* answer(game, attacker) {
  const sight = new Sight(game), me = 3 - attacker, own = sight.all(me, WINS), must = sight.all(attacker, WINS);
  if (own.length) return { point: own[0], holds: true };
  const lost = function* (point, nodes) { // with this answer
    sight.put(point, me);
    const mine = sight.all(me, WINS);
    let is = mine.length === 0 && sight.find(attacker, WINS) !== -1;
    if (!is && mine.length === 0) is = (yield* wayOn(sight, attacker, nodes)) !== -1;
    else if (!is && mine.length === 1 && sight.may(mine[0], attacker)) { // a four in answer is blocked first
      sight.put(mine[0], attacker);
      is = sight.find(me, WINS) === -1 && (yield* wayOn(sight, attacker, nodes)) !== -1;
      sight.take(mine[0]);
    }
    sight.take(point);
    return is;
  };
  if (must.length) {
    const may = must.filter((point) => sight.may(point, me));
    if (must.length > 1 || !may.length) return { point: may[0] ?? -1, holds: false };
    return { point: may[0], holds: !(yield* lost(may[0], DEEP)) };
  }
  const tries = [];
  for (let p = 0; p < 225; p++) if (sight.board[p] === 0 && (sight.kind[attacker][p] > 0 || sight.kind[me][p] >= FOURS) && sight.may(p, me)) tries.push(p);
  tries.sort((a, b) => sight.kind[attacker][b] - sight.kind[attacker][a] || sight.worth[me][b] - sight.worth[me][a]);
  let last = -1;
  for (const point of tries.slice(0, 40)) {
    yield;
    if (!(yield* lost(point, 6000)) && !(yield* lost(point, DEEP))) return { point, holds: true };
    if (last === -1 || sight.kind[attacker][point] >= SURE && sight.kind[attacker][last] < SURE) last = point;
  }
  return { point: last === -1 ? yield* choose(game, PLAIN) : last, holds: false };
}
