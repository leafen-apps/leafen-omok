// What stands on a board, as the screen points it out: whose stones make the
// four or the three, where it is met, and what a stone would do.
import { FORK, PAIR, SURE, Sight, WINS, byFours } from "./engine.js";
import { LINES, SIZE, other } from "./rules.js";

const letters = "abcdefghijklmno";
export const written = (moves) => moves.map((p) => letters[p % SIZE] + letters[Math.floor(p / SIZE)]).join("");
export const read = (text) => (text.match(/../g) ?? []).map((two) => letters.indexOf(two[1]) * SIZE + letters.indexOf(two[0]));

/** The stones of a color on a line through a point, over one gap at most each way. */
export function rowThrough(board, point, [dx, dy], color) {
  const found = [];
  for (const way of [-1, 1]) {
    for (let i = 1, gaps = 0; i <= 4 && gaps < 2; i++) {
      const x = point % SIZE + dx * i * way, y = Math.floor(point / SIZE) + dy * i * way;
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) break;
      const at = y * SIZE + x;
      if (board[at] === color) found.push(at); else if (board[at] === 0) gaps++; else break;
    }
  }
  return found;
}
/** The four stones that a point would make five of. */
export function fourOf(board, point, color) {
  for (const [dx, dy] of LINES) {
    const row = [];
    for (const way of [-1, 1]) for (let i = 1; i <= 4; i++) {
      const x = point % SIZE + dx * i * way, y = Math.floor(point / SIZE) + dy * i * way;
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || board[y * SIZE + x] !== color) break;
      row.push(y * SIZE + x);
    }
    if (row.length >= 4) return row.sort((a, z) => a - z);
  }
  return [];
}
/** The three stones that a point would make an open four of. */
function threeOf(sight, point, color) {
  let best = [];
  for (const line of LINES) {
    const row = rowThrough(sight.board, point, line, color);
    if (row.length < 3) continue;
    sight.put(point, color);
    const ends = sight.all(color, WINS).filter((end) => rowThrough(sight.board, end, line, color).includes(point));
    sight.take(point);
    if (ends.length > 1 && (best.length === 0 || row.length < best.length)) best = row.sort((a, z) => a - z);
  }
  return best.length > 3 ? best.filter((_, i) => i < 3) : best;
}

/** What `by` threatens as the other is to move: { level, points, rows }. Level 1 a three, 2 a four, 3 more than one answer meets. */
export function stands(sight, by) {
  const wins = sight.all(by, WINS);
  if (wins.length) {
    const rows = [];
    for (const point of wins) { const row = fourOf(sight.board, point, by); if (row.length && !rows.some((known) => known.join() === row.join())) rows.push(row); }
    return { level: wins.length > 1 ? 3 : 2, points: wins, rows, double: rows.length > 1 && !rows.some((row) => wins.filter((win) => fits(row, win)).length > 1) };
  }
  const sure = sight.all(by, SURE), rows = [];
  for (const point of sure) { const row = threeOf(sight, point, by); if (row.length === 3 && !rows.some((known) => known.join() === row.join())) rows.push(row); }
  // No three, and yet one stone makes two fours: the rows that would meet there.
  const double = rows.length === 0 && sure.length > 0;
  if (double) for (const line of LINES) { const row = rowThrough(sight.board, sure[0], line, by); if (row.length >= 3) rows.push(row.sort((a, z) => a - z)); }
  if (rows.length === 0) return { level: 0, points: [], rows };
  // Where one stone takes the open four away.
  const near = new Set(sure);
  for (const row of rows) for (const line of LINES) for (const stone of row) for (const way of [-1, 1]) {
    const x = stone % SIZE + line[0] * way, y = Math.floor(stone / SIZE) + line[1] * way;
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && rowThrough(sight.board, y * SIZE + x, line, by).filter((p) => row.includes(p)).length === 3) near.add(y * SIZE + x);
  }
  const me = other(by), points = [];
  for (const point of near) {
    if (!sight.may(point, me)) continue;
    sight.put(point, me);
    if (sight.all(by, SURE).length === 0) points.push(point);
    sight.take(point);
  }
  points.sort((a, z) => sight.worth[me][z] + sight.worth[by][z] - sight.worth[me][a] - sight.worth[by][a]);
  return { level: 1, points: points.slice(0, 3), rows, double };
}

/** Whether a point that can't be answered makes two fours at once, rather than one open at both ends. */
export function twofold(sight, point, color) {
  sight.put(point, color);
  const { double } = stands(sight, color);
  sight.take(point);
  return double;
}
/** Whether a point is on the line of a row and next to it. */
function fits(row, point) {
  const step = row[1] - row[0], gaps = row.map((stone, i) => (i ? stone - row[i - 1] : 0)).slice(1), one = Math.min(...gaps, step);
  return point === row[0] - one || point === row.at(-1) + one || row.some((stone, i) => i && stone - row[i - 1] === one * 2 && point === stone - one);
}

/** Whether a stone there would leave the other a win that can no longer be met, with no four of one's own. */
export function careless(sight, point, me) {
  if (!sight.may(point, me) || sight.kindAt(point, me) === WINS) return 0;
  const by = other(me);
  sight.put(point, me);
  const mine = sight.all(me, WINS).length, wins = sight.all(by, WINS).length, sure = mine ? 0 : sight.all(by, SURE).length;
  sight.take(point);
  return wins ? 2 : sure ? 1 : 0;
}

/** Whether a stone there decides the game: two fours, an open four, or a four with an open three the other can't four against. */
export function decides(sight, point, me) {
  const kind = sight.kindAt(point, me), by = other(me);
  if (kind !== SURE && kind !== FORK || sight.all(by, WINS).some((win) => win !== point)) return null;
  sight.put(point, me);
  const wins = sight.all(me, WINS), rows = wins.map((win) => fourOf(sight.board, win, me)).filter((row) => row.length);
  let sure = wins.length > 1;
  if (wins.length === 1) {
    if (!sight.may(wins[0], by)) sure = true;
    else {
      sight.put(wins[0], by);
      const threes = sight.all(by, WINS).length ? [] : sight.all(me, SURE);
      if (threes.length) { sure = true; const row = threeOf(sight, threes[0], me); if (row.length) rows.push(row); }
      sight.take(wins[0]);
    }
  }
  sight.take(point);
  return sure ? rows : null;
}
export const fourWins = (sight, me) => byFours(sight, me, 5, { left: 300 });
export { Sight, WINS, SURE, FORK, PAIR as PAIR_UP };

/** The rows the words about a found move speak of, to be ringed. */
export function meant(game, found) {
  if (found.kind === "win" || found.kind === "way" || found.kind === "five" || found.turn < 0) return [];
  const what = stands(new Sight({ renju: game.renju, moves: game.moves.slice(0, found.turn) }), found.turn % 2 === 0 ? 2 : 1);
  return what.rows.map((points) => ({ points, ink: what.level > 1 ? "danger" : "three" }));
}

/** Three points of which one is the one looked for: the two others make as much of a color's stones as any. */
export function among(sight, color, point, least = 0) { // least: what a point has to make to be allowed there
  const { worth, kind } = sight, sum = (p) => worth[color][p] + 0.6 * worth[3 - color][p], left = [];
  for (let p = 0; p < 225; p++) if (p !== point && sight.board[p] === 0 && kind[color][p] < WINS && (!least || sight.kindAt(p, color) >= least) && worth[color][p] + worth[3 - color][p] > 0) left.push(p);
  left.sort((a, z) => sum(z) - sum(a));
  return [point, ...left.slice(0, 2)].sort((a, z) => a - z); // in the order of the board, so that it doesn't tell
}

/** Whether a point is on the line of a row, in it or within two of its ends. */
export function besides(row, point) {
  const at = (p) => [p % SIZE, Math.floor(p / SIZE)], [a, z] = [at(row[0]), at(row.at(-1))], [x, y] = at(point);
  const dx = Math.sign(z[0] - a[0]), dy = Math.sign(z[1] - a[1]), long = Math.max(Math.abs(z[0] - a[0]), Math.abs(z[1] - a[1]));
  const along = dx ? (x - a[0]) * dx : (y - a[1]) * dy;
  return x === a[0] + dx * along && y === a[1] + dy * along && along >= -2 && along <= long + 2;
}

/** What decided a game, as the word for it that fits what is marked. */
export function why(game, found) {
  if (found.instead < 0) return "why.none";
  if (found.kind === "win") {
    const sight = new Sight({ renju: game.renju, moves: game.moves.slice(0, found.turn) }), me = found.turn % 2 === 0 ? 1 : 2;
    if (sight.kindAt(found.instead, me) === SURE) return twofold(sight, found.instead, me) ? "why.double" : "why.open";
  }
  if (found.kind === "three") { // it was blocked, and yet not where it had to be
    const me = found.turn % 2 === 0 ? 1 : 2;
    const sight = new Sight({ renju: game.renju, moves: game.moves.slice(0, found.turn) }), was = game.moves[found.turn];
    if (careless(sight, was, me) === 0 && stands(sight, other(me)).rows.some((row) => besides(row, was))) return "why.side";
  }
  return `why.${found.kind}`;
}
