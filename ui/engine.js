// How the computer plays, and how a finished game is looked back on. It counts
// in positions looked at, never in time, so it is as strong on every device;
// each search is a generator that rests between small pieces of its work, for
// the screen to go on drawing.
import { STEPS_OF } from "./foes.js";
import { BLACK, EMPTY, LINES, POINTS, SIZE, fiveThrough, forbidden, other } from "./rules.js";

// What a stone on a point would make on one line.
const NONE = 0, ONE = 1, TWO = 2, OPEN_TWO = 3, THREE = 4, OPEN_THREE = 5, FOUR = 6, OPEN_FOUR = 7, FIVE = 8;
const WORTH = [0, 2, 8, 28, 30, 150, 170, 1200, 20000];

// Every line of nine around a stone, four points each way: 0 free, 1 one's own, 2 closed.
const POWERS = [1, 3, 9, 27, 81, 243, 729, 2187];
const shapes = (() => {
  const known = new Uint8Array(6561).fill(255), line = new Uint8Array(9);
  const codeOf = () => { let code = 0; for (let i = 0, k = 0; i < 9; i++) if (i !== 4) code += line[i] * POWERS[k++]; return code; };
  const find = () => {
    const code = codeOf();
    if (known[code] !== 255) return known[code];
    let from = 4, to = 4;
    while (from > 0 && line[from - 1] === 1) from--;
    while (to < 8 && line[to + 1] === 1) to++;
    let shape = NONE;
    if (to - from >= 4) shape = FIVE;
    else {
      let fives = 0, best = NONE;
      for (let i = 0; i < 9; i++) {
        if (line[i] !== 0) continue;
        line[i] = 1;
        const next = find();
        line[i] = 0;
        if (next === FIVE) fives++;
        else if (next > best) best = next;
      }
      shape = fives > 1 ? OPEN_FOUR : fives === 1 ? FOUR
        : best === OPEN_FOUR ? OPEN_THREE : best === FOUR ? THREE
        : best === OPEN_THREE ? OPEN_TWO : best === THREE ? TWO : best === OPEN_TWO || best === TWO ? ONE : NONE;
    }
    known[code] = shape;
    return shape;
  };
  line[4] = 1;
  for (let code = 0; code < 6561; code++) {
    for (let i = 0, k = 0; i < 9; i++) if (i !== 4) line[i] = Math.floor(code / POWERS[k++]) % 3;
    find();
  }
  return known;
})();

const WIDE = SIZE + 8, STEPS = LINES.map(([dx, dy]) => dx + dy * WIDE);
const wide = Int16Array.from({ length: POINTS }, (_, p) => (Math.floor(p / SIZE) + 4) * WIDE + (p % SIZE) + 4);
const narrow = new Int16Array(WIDE * WIDE).fill(-1);
wide.forEach((to, from) => { narrow[to] = from; });
const near = Int32Array.from({ length: POINTS }, (_, p) => 7 - Math.max(Math.abs((p % SIZE) - 7), Math.abs(Math.floor(p / SIZE) - 7)));

// What a point is as a whole: a win at once, a win the turn after, and so on down.
export const WINS = 6, SURE = 5, FORK = 4, FOURS = 3, PAIR = 2, THREES = 1;

/** The board as the computer sees it: every point's worth to each color, kept up with each stone. */
export class Sight {
  constructor(game) {
    this.renju = game.renju;
    this.cells = new Uint8Array(WIDE * WIDE).fill(3);
    for (const point of wide) this.cells[point] = EMPTY;
    this.shape = [null, new Uint8Array(POINTS * 4), new Uint8Array(POINTS * 4)];
    this.worth = [null, new Int32Array(POINTS), new Int32Array(POINTS)];
    this.kind = [null, new Uint8Array(POINTS), new Uint8Array(POINTS)];
    this.sum = [0, 0, 0];
    this.board = new Uint8Array(POINTS);
    this.count = 0;
    this.last = -1;
    for (let p = 0; p < POINTS; p++) for (let d = 0; d < 4; d++) this.#read(p, d);
    for (let p = 0; p < POINTS; p++) this.#weigh(p);
    game.moves.forEach((point, turn) => this.put(point, turn % 2 === 0 ? BLACK : 2));
  }
  #read(p, d) {
    const { cells } = this, at = wide[p], step = STEPS[d];
    let one = 0, two = 0;
    for (let k = 0, off = -4; off <= 4; off++) {
      if (off === 0) continue;
      const cell = cells[at + off * step], power = POWERS[k++];
      if (cell === EMPTY) continue;
      one += (cell === 1 ? 1 : 2) * power;
      two += (cell === 2 ? 1 : 2) * power;
    }
    this.shape[1][p * 4 + d] = shapes[one];
    this.shape[2][p * 4 + d] = shapes[two];
  }
  #weigh(p) {
    for (let color = 1; color <= 2; color++) {
      const shape = this.shape[color];
      let worth = 0, five = 0, open = 0, four = 0, three = 0;
      for (let i = p * 4; i < p * 4 + 4; i++) {
        const each = shape[i];
        worth += WORTH[each];
        if (each === FIVE) five++; else if (each === OPEN_FOUR) open++; else if (each === FOUR) four++; else if (each === OPEN_THREE) three++;
      }
      const kind = five ? WINS : open || four > 1 ? SURE : four && three ? FORK : four ? FOURS : three > 1 ? PAIR : three ? THREES : 0;
      this.kind[color][p] = kind;
      worth = kind === SURE ? worth + 1500 : kind === FORK ? worth + 900 : kind === PAIR ? worth + 420 : worth;
      this.sum[color] += worth - this.worth[color][p];
      this.worth[color][p] = worth;
    }
  }
  #around(p) {
    const at = wide[p];
    for (let d = 0; d < 4; d++) {
      for (let off = -4; off <= 4; off++) {
        const cell = at + off * STEPS[d];
        if (off === 0 || this.cells[cell] !== EMPTY) continue;
        const other = narrow[cell];
        this.#read(other, d);
        this.#weigh(other);
      }
    }
  }
  put(p, color) {
    this.cells[wide[p]] = this.board[p] = color;
    this.count++;
    for (let each = 1; each <= 2; each++) { this.sum[each] -= this.worth[each][p]; this.worth[each][p] = 0; this.kind[each][p] = 0; }
    this.#around(p);
  }
  take(p) {
    this.cells[wide[p]] = this.board[p] = EMPTY;
    this.count--;
    for (let d = 0; d < 4; d++) this.#read(p, d);
    this.#weigh(p);
    this.#around(p);
  }
  /** What a point is to a color once Renju has had its say. */
  kindAt(p, color) {
    const kind = this.kind[color][p];
    if (!this.renju || color !== BLACK || kind === 0) return kind;
    if (kind === WINS) {
      this.board[p] = BLACK;
      const five = fiveThrough(this.board, p, true);
      this.board[p] = EMPTY;
      return five ? WINS : -1;
    }
    return kind === FOURS || kind === THREES ? (this.#long(p) ? -1 : kind) : forbidden(this.board, p) ? -1 : kind;
  }
  #long(p) { return forbidden(this.board, p) !== ""; }
  may(p, color) { return this.board[p] === EMPTY && !(this.renju && color === BLACK && forbidden(this.board, p)); }
  /** The first point of a kind for a color, or -1. */
  find(color, kind) {
    const kinds = this.kind[color];
    for (let p = 0; p < POINTS; p++) if (kinds[p] === kind && this.kindAt(p, color) === kind) return p;
    return -1;
  }
  all(color, least) {
    const found = [], kinds = this.kind[color];
    for (let p = 0; p < POINTS; p++) if (kinds[p] >= least && this.kindAt(p, color) >= least) found.push(p);
    return found;
  }
}

/** A win by fours alone: the attacker's moves and the forced answers in turn, or null. */
export function byFours(sight, color, left, budget) {
  const mine = sight.find(color, WINS);
  if (mine !== -1) return [mine];
  if (left <= 0 || budget.left-- <= 0) return null;
  const theirs = other(color), held = sight.find(theirs, WINS);
  if (held !== -1 && sight.all(theirs, WINS).length > 1) return null;
  const tries = held !== -1 ? (sight.kindAt(held, color) >= FOURS ? [held] : [])
    : sight.all(color, FOURS).sort((a, b) => sight.worth[color][b] - sight.worth[color][a]);
  for (const point of tries) {
    sight.put(point, color);
    let line = null;
    const next = sight.all(color, WINS);
    if (next.length > 0 && sight.find(theirs, WINS) === -1) {
      if (next.length > 1) line = [point, next[0], next[1]];
      else if (!sight.may(next[0], theirs)) line = [point, -1, next[0]];
      else {
        sight.put(next[0], theirs);
        const rest = byFours(sight, color, left - 1, budget);
        if (rest) line = [point, next[0], ...rest];
        sight.take(next[0]);
      }
    } else if (next.length > 0 && held === -1) line = null;
    sight.take(point);
    if (line) return line;
    if (budget.left <= 0) return null;
  }
  return null;
}

/** The same within a search that has more to do: a small part of what is left. */
function quick(sight, color, deep, budget) {
  const most = Math.min(budget.all ? 900 : 260, budget.left), part = { left: most };
  const line = byFours(sight, color, deep, part);
  budget.left -= most - part.left;
  return line;
}

/** Where a side may answer a three: what would become the attacker's four, best first. */
const answers = (sight, attacker) => sight.all(attacker, FOURS)
  .sort((a, b) => sight.kind[attacker][b] - sight.kind[attacker][a] || sight.worth[other(attacker)][b] - sight.worth[other(attacker)][a]);

/** A win by fours and open threes, each of which must be answered: the first move, or -1. */
export function* byThreats(sight, color, left, budget) {
  yield;
  const fours = quick(sight, color, 10, budget);
  if (fours) return fours[0];
  if (left <= 0 || budget.left <= 0) return -1;
  const theirs = other(color);
  if (sight.find(theirs, WINS) !== -1) return -1;
  if (!budget.whole && quick(sight, theirs, 3, budget)) return -1; // no time for a three, but for one that blocks as well: seen when looking at the `whole`
  const tries = sight.all(color, THREES).filter((p) => sight.kind[color][p] !== FOURS)
    .sort((a, b) => sight.worth[color][b] - sight.worth[color][a]).slice(0, 10);
  for (const point of tries) {
    sight.put(point, color);
    const holds = yield* held(sight, color, left, budget);
    sight.take(point);
    if (!holds) return point;
    if (budget.left <= 0) return -1;
  }
  return -1;
}
/** Whether the other side has an answer to the threat that stands. */
function* held(sight, color, left, budget) {
  yield;
  const theirs = other(color);
  if (quick(sight, theirs, budget.all ? 7 : 4, budget)) return true;
  if (!quick(sight, color, 6, budget)) return true;
  const tried = new Set(answers(sight, color));
  for (const point of sight.all(theirs, FOURS)) tried.add(point);
  // To be certain, every point with something on it for either, not only those that meet the threat.
  if (budget.all) for (let p = 0; p < POINTS; p++) if (sight.board[p] === EMPTY && (sight.worth[color][p] >= WORTH[TWO] || sight.worth[theirs][p] >= WORTH[TWO])) tried.add(p);
  for (const point of tried) {
    if (budget.left <= 0) return true;
    if (!sight.may(point, theirs)) continue;
    sight.put(point, theirs);
    const block = sight.find(theirs, WINS);
    let lost;
    if (block !== -1) { // the answer was a four of theirs, which comes first
      lost = false;
      if (sight.may(block, color)) {
        sight.put(block, color);
        // It is their turn again: a five to be made then has to be met, and else the threat still has to stand.
        const five = sight.all(color, WINS);
        if (sight.find(theirs, WINS) !== -1) lost = false;
        else if (five.length !== 1) lost = five.length > 1 || !(yield* held(sight, color, left, budget));
        else if (!sight.may(five[0], theirs)) lost = true;
        else {
          sight.put(five[0], theirs);
          lost = sight.find(theirs, WINS) === -1 && (yield* byThreats(sight, color, left - 1, budget)) !== -1;
          sight.take(five[0]);
        }
        sight.take(block);
      }
    } else lost = (yield* byThreats(sight, color, left - 1, budget)) !== -1;
    sight.take(point);
    if (!lost) return true;
  }
  return false;
}

const WIN = 1_000_000;
/** The points worth a look, the most promising first. */
function candidates(sight, color, most) {
  const theirs = other(color), mine = sight.worth[color], yours = sight.worth[theirs];
  if (sight.count === 0) return [112];
  const danger = sight.find(theirs, SURE) !== -1;
  const found = [];
  for (let p = 0; p < POINTS; p++) {
    if (sight.board[p] !== EMPTY || (mine[p] === 0 && yours[p] === 0)) continue;
    if (danger && sight.kind[color][p] < FOURS && sight.kind[theirs][p] < FOURS) continue;
    found.push(p);
  }
  const score = (p) => mine[p] * 1.15 + yours[p] + near[p];
  found.sort((a, b) => score(b) - score(a));
  if (found.length === 0) for (let p = 0; p < POINTS; p++) if (sight.board[p] === EMPTY) found.push(p);
  const kept = [];
  for (const p of found) { if (sight.may(p, color)) kept.push(p); if (kept.length === most) break; }
  return kept;
}

/** How a quiet position looks to the side to move. */
function weigh(sight, color) {
  const theirs = other(color);
  let mine = 0, yours = 0;
  for (let p = 0; p < POINTS; p++) {
    if (sight.worth[color][p] > mine) mine = sight.worth[color][p];
    if (sight.worth[theirs][p] > yours) yours = sight.worth[theirs][p];
  }
  return Math.max(-WIN / 2, Math.min(WIN / 2, (sight.sum[color] - sight.sum[theirs]) + mine * 1.4 - yours * 0.6));
}

function search(sight, color, depth, alpha, beta, ply, budget, wide) {
  budget.left--;
  const theirs = other(color);
  if (sight.find(color, WINS) !== -1) return WIN - ply;
  const block = sight.find(theirs, WINS);
  if (block !== -1) {
    if (!sight.may(block, color) || sight.all(theirs, WINS).length > 1) return ply + 1 - WIN;
    sight.put(block, color);
    const value = -search(sight, theirs, Math.max(depth - 1, 0), -beta, -alpha, ply + 1, budget, wide);
    sight.take(block);
    return value;
  }
  if (sight.find(color, SURE) !== -1) return WIN - ply - 2;
  if (depth <= 0 || budget.left <= 0) return weigh(sight, color);
  let best = -WIN;
  for (const p of candidates(sight, color, wide)) {
    sight.put(p, color);
    const value = -search(sight, theirs, depth - 1, -beta, -Math.max(alpha, best), ply + 1, budget, wide);
    sight.take(p);
    if (value > best) best = value;
    if (best >= beta || budget.left <= 0) break;
  }
  return best === -WIN ? weigh(sight, color) : best;
}

/** The same, resting between its pieces while there is much below. */
function* deeply(sight, color, depth, alpha, beta, ply, budget, wide) {
  const theirs = other(color);
  if (depth < 2 || sight.find(color, WINS) !== -1 || sight.find(theirs, WINS) !== -1 || sight.find(color, SURE) !== -1) {
    return search(sight, color, depth, alpha, beta, ply, budget, wide);
  }
  budget.left--;
  let best = -WIN;
  for (const p of candidates(sight, color, wide)) {
    sight.put(p, color);
    const value = -(yield* deeply(sight, theirs, depth - 1, -beta, -Math.max(alpha, best), ply + 1, budget, wide));
    sight.take(p);
    yield;
    if (value > best) best = value;
    if (best >= beta || budget.left <= 0) break;
  }
  return best;
}

/** Values for the points a side may choose from, looked at `depth` moves deep. */
function* valued(sight, color, { depth, wide, nodes }, also = []) {
  let list = [...new Set([...candidates(sight, color, wide), ...also])].map((point) => ({ point, value: 0 }));
  const budget = { left: nodes };
  for (let deep = 1; deep <= depth && list.length > 1; deep++) {
    let best = -WIN;
    const next = [];
    for (const { point } of list) {
      sight.put(point, color);
      const worst = yield* deeply(sight, other(color), deep - 1, -WIN, -best + 60, 1, budget, wide);
      sight.take(point);
      const value = -worst;
      if (value > best) best = value;
      next.push({ point, value });
      yield;
      if (budget.left <= 0) return deep > 1 ? list : [...next, ...list.slice(next.length).map((each) => ({ ...each, value: -WIN }))].sort((a, b) => b.value - a.value);
    }
    list = next.sort((a, b) => b.value - a.value);
    if (list[0].value > WIN - 100) break;
  }
  return list;
}

/** How the computer plays where it isn't one of its seven: for someone gone from a table, and for advice. */
export const PLAIN = { eager: 0.95, sees: 0.97, blur: 0.4, fours: 1 };
/** Plays along, and hardly for itself: for who has lost to the gentlest step again and again. */
export const GENTLE = { eager: 0, sees: 0.35, blur: 1.8, mild: true }, GENTLER = { ...GENTLE, sees: 0.04 }; // and the other after four
const KEEN = { depth: 3, wide: 12, nodes: 5000, sees: 1, loose: 14, fours: 6, threats: 0 };

/** How far a point leans on its own color corner to corner, more than side to side. */
function slanted(sight, p, color) {
  const x = p % SIZE, y = Math.floor(p / SIZE);
  let sum = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if ((dx || dy) && x + dx >= 0 && x + dx < SIZE && y + dy >= 0 && y + dy < SIZE && sight.board[p + dy * SIZE + dx] === color) sum += dx && dy ? 1 : -1;
  }
  return sum;
}

/** How much a point is to someone's liking, beside how good it is. */
function liking(sight, p, color, { push = 0, guard = 0, fours = 0, wide = 0, slant = 0, own = 0 }, last = -1) {
  let like = push * Math.min(sight.worth[color][p], 700) + guard * Math.min(sight.worth[other(color)][p], 700);
  if (fours) { // a four now, or a row that lets one come next
    if (sight.kind[color][p] >= FOURS) like += fours * 900;
    else { sight.put(p, color); like += fours * 90 * Math.min(6, sight.all(color, FOURS).length); sight.take(p); }
  }
  if (slant) like += slant * 160 * slanted(sight, p, color);
  if (own && last >= 0 && Math.max(Math.abs(p % SIZE - last % SIZE), Math.abs(Math.floor(p / SIZE) - Math.floor(last / SIZE))) === 1) like += own * 500;
  if (wide) { // a point or two off, and still on a line with a stone of one's own
    let closest = 9;
    const x = p % SIZE, y = Math.floor(p / SIZE);
    for (let q = 0; q < POINTS; q++) if (sight.board[q] !== EMPTY) closest = Math.min(closest, Math.max(Math.abs(q % SIZE - x), Math.abs(Math.floor(q / SIZE) - y)));
    like += wide * (closest === 2 ? 700 : closest === 3 ? 520 : 0);
  }
  return like;
}

/** Points a step or two off from everything, on a line with a stone of one's own: for one who plays wide. */
const afar = (sight, color) => candidates(sight, color, 60).slice(12).filter((p) => liking(sight, p, color, { wide: 1 }) > 0 && sight.worth[color][p] >= 28).slice(0, 5);

const seenAs = (sight, by, d) => { // the plainest open three on lines of one direction: 0 none, 1 with a gap, 2 three side by side
  let plain = 0;
  const step = STEPS[d], { cells } = sight;
  for (let p = 0; p < POINTS; p++) {
    const at = wide[p];
    if (cells[at] !== by || cells[at - step] !== EMPTY) continue;
    if (cells[at + step] === by && cells[at + 2 * step] === by) { if (cells[at + 3 * step] === EMPTY && (cells[at - 2 * step] === EMPTY || cells[at + 4 * step] === EMPTY)) return 2; }
    else if (cells[at + 4 * step] === EMPTY && cells[at + 3 * step] === by && (cells[at + step] === by) !== (cells[at + 2 * step] === by) && [cells[at + step], cells[at + 2 * step]].every((each) => each === by || each === EMPTY)) plain = 1;
  }
  return plain;
};
/**
 * How likely the computer is to notice what the other builds. People see three
 * stones side by side along the board; what they miss runs corner to corner,
 * has a gap in it, or is made by one stone in two ways. So does the computer:
 * the plainer the row, the less of its carelessness is left.
 */
export function noticing(sight, by, sees, tired = 0) {
  let least = 1;
  for (let d = 0; d < 4; d++) {
    const row = seenAs(sight, by, d), dx = LINES[d][0], dy = LINES[d][1];
    if (row) least = Math.min(least, row === 2 ? (dx && dy ? 0.42 : 0.12) : dx && dy ? 1.5 : 1.15);
  }
  if (sees >= 0.9 && sight.count < 14) least *= 0.35; // with few stones there, who plays this well hardly overlooks a row
  return Math.max(0, 1 - (1 - sees) * Math.max(least, tired));
}
/** Chooses by the look of each point alone, as someone does who is still learning. */
function plainly(sight, color, { eager, sees, blur, tired = 0, manner = {}, mild = false }, chance, recent) {
  const { push = 0, guard = 0, slant = 0, own = 0, holds = 0 } = manner, before = recent.at(-2) ?? -1, theirs = other(color), notices = chance() < (mild ? sees : noticing(sight, theirs, sees, tired));
  const stops = holds > 0 && chance() < holds;
  const far = (p) => Math.min(...recent.map((q) => Math.max(Math.abs(p % SIZE - q % SIZE), Math.abs(Math.floor(p / SIZE) - Math.floor(q / SIZE)))));
  let best = -1, most = -Infinity;
  for (let p = 0; p < POINTS; p++) {
    if (sight.board[p] !== EMPTY || !sight.may(p, color)) continue;
    let mine = Math.min(sight.worth[color][p], 700) * eager, yours = Math.min(sight.worth[theirs][p], notices ? 2500 : 60);
    if (mine === 0 && yours === 0) continue;
    if (mild && !notices && sight.kind[theirs][p] >= THREES) yours = 0;
    if (stops && sight.kind[theirs][p] === SURE) yours = Math.min(sight.worth[theirs][p], 2500); // a three that stands is never let by: what slips past is one stone that makes two
    if (!notices) mine = Math.min(mine, push ? 160 : 60);
    if (push && yours < 1000) { mine = mine * 1.35 + (mine > 25 ? 40 : 0); yours *= 0.4; } // their own row goes on, whatever the other builds
    if (guard && yours > 25) yours *= mine > 60 ? 1.7 : 1.3; // best of all where what holds the other builds something, too
    if (slant && mine < 1000) mine *= Math.max(0.35, 1 + 0.8 * slant * slanted(sight, p, color));
    if (own && before >= 0 && Math.max(Math.abs(p % SIZE - before % SIZE), Math.abs(Math.floor(p / SIZE) - Math.floor(before / SIZE))) === 1) { mine = mine * 2.4 + 70; yours *= 1.7; } else if (own && yours < 1000) yours *= 0.55; // beside the stone they put last
    let value = (mine + yours + 12) * (1 + blur * (chance() - 0.5)) + near[p];
    if (mild && sight.kind[color][p] >= THREES) value *= 0.02; // makes no threat, if there is anything else
    if (value < 400 && far(p) > 3) value *= 0.45; // the eye stays where the game is
    if (value > most) { most = value; best = p; }
  }
  return best === -1 ? candidates(sight, color, 1)[0] : best;
}

/** Runs a search to its end at once, for tests and measuring. */
export function finish(work) { for (;;) { const { done, value } = work.next(); if (done) return value; } }

/** Chooses the computer's next move. `chance` answers numbers from 0 up to 1. */
export function* choose(game, step, chance = Math.random) {
  const plays = typeof step === "number" ? STEPS_OF[step] : step, late = Math.min(1, Math.max(0, (game.moves.length - (plays.manner?.holds ? 28 : 34)) / (plays.manner?.holds ? 24 : 36))); // who only holds comes out of it sooner
  // The longer a game goes on, the more it is played to be won, and the more slips by.
  const how = late && !plays.mild && plays.sees < 1 ? { ...plays, sees: plays.sees - 0.3 * late, tired: 0.7 * late, ...(plays.eager ? { eager: plays.eager + 0.7 * late, manner: { ...plays.manner, guard: 0, holds: (plays.manner?.holds ?? 0) * (1 - late) } } : { loose: plays.loose + 25 * late }) } : plays;
  const sight = new Sight(game), color = game.moves.length % 2 === 0 ? BLACK : 2, theirs = other(color);
  const first = typeof step === "number" && color === BLACK && !game.renju && game.moves.length < 9; // going first is worth much without Renju's rules: its first stones aren't pressed home
  if (sight.count === 0) return 112;
  if (sight.count === 1) { // beside the first stone, on the side with more room
    const [x, y] = [game.moves[0] % SIZE, Math.floor(game.moves[0] / SIZE)];
    const spots = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && x + dx > 1 && x + dx < 13 && y + dy > 1 && y + dy < 13) spots.push((y + dy) * SIZE + x + dx);
    }
    return spots.length ? spots[Math.floor(chance() * spots.length)] : 112;
  }
  // Its own five and the other's are never overlooked: it plays to win at every step.
  const five = sight.find(color, WINS);
  if (five !== -1) return five;
  const block = sight.find(theirs, WINS);
  if (block !== -1 && sight.may(block, color)) return block;
  yield;
  const fours = how.fours ? byFours(sight, color, how.fours, { left: 60 * how.fours }) : null;
  if (fours) return fours[0];
  if (!how.depth) return plainly(sight, color, first ? { ...how, eager: how.eager * 0.5, blur: how.blur + 0.3 } : how, chance, game.moves.slice(-4));
  const looks = how.deeper && chance() < how.deeper ? { ...how, depth: how.depth + 1 } : how; // now and then one move further
  yield;
  if (how.threats) {
    const threat = yield* byThreats(sight, color, how.threats, { left: 500 * how.threats });
    if (threat !== -1) return threat;
    yield;
  }
  let list = yield* valued(sight, color, looks, how.manner?.wide ? afar(sight, color) : how.manner?.fours ? sight.all(color, FOURS) : []);
  // What it didn't notice this time: it plays on as if those points were nothing much.
  if (how.sees < 1 && chance() > noticing(sight, theirs, how.sees, how.tired)) {
    const plain = (p) => sight.kind[theirs][p] === 0 && sight.kind[color][p] < SURE;
    const others = candidates(sight, color, 40).filter(plain).slice(0, 6);
    if (others.length) list = others.map((point) => ({ point, value: sight.worth[color][point] + sight.worth[theirs][point] * 0.5 }));
    list.sort((a, b) => b.value - a.value);
  }
  if (how.threats && list.length > 1) { // not into a win of the other's
    for (const each of list.slice(0, 5)) {
      sight.put(each.point, color);
      const lost = sight.find(theirs, WINS) !== -1 || (yield* byThreats(sight, theirs, how.threats, { left: 300 * how.threats })) !== -1;
      sight.take(each.point);
      if (!lost || each.value > WIN / 2) { list = [each, ...list.filter((other) => other !== each && other.value < each.value)]; break; }
    }
  }
  const close = list.filter(({ value }) => value >= list[0].value - (sight.count < 9 ? Math.max(how.loose, first ? 150 : 45) : how.loose) && (value > -WIN / 2 || list[0].value < -WIN / 2));
  if (how.manner?.fours && sight.count > 6 && chance() < 0.95 && Math.abs(list[0].value) < WIN / 2) { // a four for the sake of it: the other must answer
    const fours = sight.all(color, FOURS).filter((p) => list.some(({ point, value }) => point === p && value > list[0].value - 900));
    if (fours.length) return fours[Math.floor(chance() * fours.length)];
  }
  if (how.manner && sight.count > (how.manner.wide ? 2 : 4) && Math.abs(list[0].value) < WIN / 2) { // what they like best of it, and a little less good for that
    const near = list.filter(({ value }) => value >= list[0].value - (first ? Math.max(how.loose, 150) : how.loose) - (how.manner.gives ?? 0));
    const liked = near.map(({ point }) => ({ point, like: liking(sight, point, color, how.manner, game.moves.at(-2)) * (0.6 + 0.8 * chance()) })).sort((a, b) => b.like - a.like);
    if (how.proves) for (const { point } of liked.slice(0, 6)) { // the strongest doesn't take what it likes where that lets the other win by force
      sight.put(point, color);
      const lost = byFours(sight, theirs, 10, { left: 60 * how.proves }) !== null || (yield* byThreats(sight, theirs, how.proves, { left: 300 * how.proves })) !== -1;
      sight.take(point);
      if (!lost) return point;
      yield;
    }
    return how.proves ? list[0].point : liked[0].point;
  }
  return close[Math.floor(chance() * close.length)].point;
}

/** What the side that just moved threatens: 0 nothing, 1 an open three, 2 a four, 3 more than one answer can meet. */
export function danger(game, against) {
  const sight = game instanceof Sight ? game : new Sight(game), by = other(against);
  const wins = sight.all(by, WINS);
  if (wins.length > 1) return { level: 3, points: wins };
  if (wins.length === 1) return { level: 2, points: wins };
  const sure = sight.all(by, SURE);
  if (sure.length) return { level: 1, points: sure };
  return { level: 0, points: [] };
}

/** Whether a stone there leaves the other no open four to make. */
function meets(sight, point, by) {
  sight.put(point, other(by));
  const met = sight.all(by, SURE).length === 0;
  sight.take(point);
  return met;
}

/** The best answers to what stands, for the one who asks; the first is the best. */
export function* advise(game) {
  const point = yield* choose(game, KEEN, () => 0);
  return point;
}

/** Whether the other side's threats can still be met after a stone there: one measure for what is advised and for what is blamed. */
function* keeps(sight, point, color) {
  const by = other(color);
  sight.put(point, color);
  const block = sight.find(color, WINS);
  let holds;
  if (block === -1) holds = sight.find(by, WINS) === -1 && (yield* byThreats(sight, by, 4, { left: 4000, whole: true })) === -1;
  else if (!sight.may(block, by)) holds = true;
  else { // a four of one's own only puts it off, unless something then holds
    sight.put(block, by);
    holds = sight.find(by, WINS) === -1 && (yield* held(sight, by, 3, { left: 3000, whole: true }));
    sight.take(block);
  }
  sight.take(point);
  return { holds, four: block !== -1 };
}
/** The longer look at one that held at first. */
function* keepsLong(sight, point, color) {
  sight.put(point, color);
  const holds = (yield* byThreats(sight, other(color), 7, { left: 9000, whole: true })) === -1;
  sight.take(point);
  return holds;
}

/** Whether, after a stone there and the best the other side has to put next, there is still a point that keeps the game. */
function* lasts(sight, point, color) {
  const by = other(color), put = [];
  const lay = (p, side) => { sight.put(p, side); put.push(p); };
  const undo = (to) => { while (put.length > to) sight.take(put.pop()); };
  lay(point, color);
  const block = sight.find(color, WINS);
  if (block !== -1) { if (!sight.may(block, by)) { undo(0); return true; } lay(block, by); if (sight.find(by, WINS) !== -1) { undo(0); return false; } undo(0); return true; }
  const before = put.length, next = (yield* valued(sight, by, { depth: 2, wide: 8, nodes: 500 })).slice(0, 3);
  let good = true;
  for (const { point: reply } of next) {
    lay(reply, by);
    const five = sight.all(by, WINS);
    let some = sight.find(color, WINS) !== -1;
    if (!some && five.length === 1) some = sight.may(five[0], color) && (yield* keeps(sight, five[0], color)).holds;
    else if (!some && !five.length) {
      const stands = sight.find(by, SURE) !== -1;
      for (const each of candidates(sight, color, stands ? 12 : 6)) { yield; if (sight.may(each, color) && (yield* keeps(sight, each, color)).holds) { some = true; break; } }
    }
    undo(before);
    if (!some) { good = false; break; }
  }
  undo(0);
  return good;
}

/** How well a stone there holds: 0 not at all, 1 at a first look, 2 at a longer one, 3 whatever the other side puts next. */
export function* firm(sight, point, color) {
  if (!(yield* keeps(sight, point, color)).holds) return 0;
  yield;
  if (!(yield* keepsLong(sight, point, color))) return 1;
  yield;
  return (yield* lasts(sight, point, color)) ? 3 : 2;
}

/**
 * Looks back on a game someone won and finds the move that decided it: the
 * loser's last one before which there was still a way, and after which the
 * winner's threats can't all be met. Answers { turn, instead, kind }: the
 * number of that move, a point that would have held (-1 for none found), and what it missed:
 * "five", "win", "way", "four", "three", "fork", "barred" or "slow".
 * Nothing is blamed that no better point was found for, nor a point the hint gave there: game.advised, { turn: points }.
 */
export function* lookBack(game) {
  const moves = game.moves, last = moves.length - 1;
  if (!game.five || last < 6) return null;
  const winner = game.board[game.five[0]], loser = other(winner);
  const before = (turn) => new Sight({ renju: game.renju, moves: moves.slice(0, turn) });
  const won = function* (sight) { return (yield* byThreats(sight, winner, 4, { left: 4000, whole: true })) !== -1; };
  // A four left open at the very end, where closing it would have held, is what decided it.
  const near = before(last - 1), open = danger(near, loser);
  if (near.find(loser, WINS) === -1 && open.level === 2 && near.may(open.points[0], loser)) {
    near.put(open.points[0], loser);
    const held = near.find(winner, WINS) === -1 && !(yield* won(near));
    if (held) return { turn: last - 1, instead: open.points[0], kind: "four", loser, winner };
  }
  let turn = last;            // a move of the winner's from which the win was there
  for (let look = turn - 2; look >= 4; look -= 2) {
    yield;
    const sight = before(look);
    if (sight.find(loser, WINS) !== -1) continue; // only answering a four: what stood before still may
    if (!(yield* won(sight))) break;
    turn = look;
  }
  // In Renju black may be led to where its only answer is barred.
  const end = before(last), barred = game.renju && loser === BLACK && end.all(winner, WINS).some((p) => !end.may(p, loser));
  // The move before it let the win in, if another would have held. If none
  // would, the game was lost by then, and an earlier one is looked at.
  for (let decided = turn - 1, back = 0; decided >= 1 && back < 4; decided -= 2, back++) {
    const sight = before(decided), was = moves[decided];
    if (game.advised?.[decided]?.includes(was)) continue;
    const five = sight.find(loser, WINS), stands = danger(sight, loser);
    if (five !== -1) return { turn: decided, instead: five, kind: "five", loser, winner };
    if (stands.level === 3) continue;
    const fours = stands.level < 2 ? byFours(sight, loser, 6, { left: 300 }) : null;
    if (fours) return { turn: decided, instead: fours[0], kind: "win", loser, winner };
    if (stands.level < 2) { // a win by threes, missed: only where no answer at all would have held
      yield;
      const way = yield* surely(sight, loser, 5, 30000);
      if (way !== -1 && way !== was) return { turn: decided, instead: way, kind: "way", loser, winner };
    }
    let found = -1, best = yield* firm(sight, was, loser), tried = 0;
    for (const point of stands.level === 2 ? stands.points : candidates(sight, loser, 18)) {
      if (best === 3 || tried === 8) break;
      if (point === was || !sight.may(point, loser)) continue;
      const how = yield* firm(sight, point, loser);
      yield;
      if (how) tried++;
      if (how > best) { best = how; found = point; }
    }
    if (found !== -1) {
      // Said of the point that is marked: what it would have met.
      const kind = stands.level === 2 ? "four" : barred ? "barred" : stands.level === 1 && meets(sight, found, winner) ? "three" : sight.kind[winner][found] >= PAIR && sight.kind[winner][found] !== FOURS ? "fork" : "slow";
      return { turn: decided, instead: found, kind, loser, winner };
    }
  }
  return { turn: turn - 1, instead: -1, kind: "slow", loser, winner };
}

/** The first point of a win no answer holds against, the shortest looked for first, or -1. */
function* surely(sight, color, threats, nodes) {
  const all = { left: nodes, all: true };
  for (let left = 0; left <= threats && all.left > 0; left++) {
    const sure = yield* byThreats(sight, color, left, all);
    if (sure !== -1) return sure;
  }
  return -1;
}

/** How well a side stands, from -1 to 1 for black, and a point that keeps it so. */
function* stand(sight, color, how) {
  const theirs = other(color), sign = color === BLACK ? 1 : -1;
  const mine = sight.find(color, WINS);
  if (mine !== -1) return { lean: sign, point: mine };
  const wins = sight.all(theirs, WINS);
  if (wins.length > 1) return { lean: -sign, point: wins[0] };
  if (wins.length === 1 && !sight.may(wins[0], color)) return { lean: -sign, point: -1 };
  if (wins.length === 1) { // only one answer: what stands after it
    sight.put(wins[0], color);
    const after = yield* stand(sight, theirs, how);
    sight.take(wins[0]);
    return { lean: after.lean, point: wins[0] };
  }
  // Said to be won only where no answer at all holds; the shortest way is looked for first.
  const sure = yield* surely(sight, color, how.threats, how.nodes * (how.sure ?? 2));
  if (sure !== -1) return { lean: sign * 0.97, point: sure };
  // A threat of theirs may stand already, and nothing here hold it.
  const lost = !(yield* held(sight, theirs, how.threats, { left: how.nodes * (how.sure ?? 2), all: true }));
  const way = lost ? -1 : yield* byThreats(sight, color, how.threats, { left: how.nodes });
  if (way !== -1) return { lean: sign * 0.8, point: way };
  const list = yield* valued(sight, color, { depth: how.depth, wide: how.wide, nodes: how.nodes });
  let best = list[0];
  if (lost) return { lean: -sign * 0.97, point: best.point };
  if (sight.all(theirs, THREES).length > 1) { // whether the best of them hold what the other could begin
    let holds = null;
    for (const each of list.slice(0, 6)) {
      sight.put(each.point, color);
      const lost = (yield* byThreats(sight, theirs, how.threats, { left: how.nodes })) !== -1;
      sight.take(each.point);
      if (!lost) { holds = each; break; }
    }
    if (!holds) return { lean: -sign * 0.9, point: best.point };
    best = holds;
  }
  if (Math.abs(best.value) > WIN / 2) return { lean: sign * Math.sign(best.value) * (best.value > 0 ? 0.8 : 0.95), point: best.point };
  // Nothing is decided: what each side has on the board. Whoever moved last always seems ahead,
  // so it is taken halfway between now and after the move that is due. It never looks as good as won.
  const apart = () => weigh(sight, color) - weigh(sight, theirs), now = apart();
  let then = now;
  if (best) { sight.put(best.point, color); then = apart(); sight.take(best.point); }
  return { lean: sign * Math.tanh((now + then) / 4 / 1200) * 0.5, point: best.point };
}

/** What someone may be told who asks: two or three good points where there are as many, and how it stands for them, from -2 to 2. `brief` for where there is no time to be sure. */
export function* hint(game, brief = false) {
  const sight = new Sight(game), color = game.moves.length % 2 === 0 ? BLACK : 2, how = brief ? { depth: 2, wide: 10, nodes: 700, threats: 1, sure: 1 } : { depth: 3, wide: 12, nodes: 5000, threats: 5, sure: 12 };
  const { lean, point } = yield* stand(sight, color, how), points = point === -1 ? [] : [point];
  let mine = color === BLACK ? lean : -lean;
  if (sight.count > 0 && mine < 0.9 && sight.all(other(color), WINS).length === 0) {
    const list = (yield* valued(sight, color, how)).filter(({ point: each, value }) => each !== point && value > -WIN / 2), top = list[0]?.value;
    for (const { point: each, value } of list) if (points.length < 2 ? value > top - 200 : points.length < 3 && value > top - 90) points.push(each);
  }
  let why = sight.all(other(color), WINS).length ? "block" : "";
  if (!why && sight.count > 0 && mine > -0.9 && mine < 0.75 && points.length) {
    // Nothing wins yet. What the other could begin is held first, and a four that leads nowhere is kept for later.
    const theirs = other(color), danger = sight.find(theirs, SURE) !== -1 || sight.find(theirs, FORK) !== -1;
    const quiet = (yield* valued(sight, color, how)).filter(({ point: each, value }) => sight.kind[color][each] !== FOURS && value > -WIN / 2), good = [];
    for (const { point: each } of quiet.slice(0, 10)) {
      if (good.length === 3) break;
      sight.put(each, color);
      const lost = danger && (yield* byThreats(sight, theirs, Math.min(2, how.threats), { left: how.nodes })) !== -1;
      sight.take(each);
      if (!lost) good.push(each);
    }
    if (good.length && (danger || sight.kind[color][points[0]] === FOURS)) points.splice(0, points.length, ...good);
    { // nothing is advised that would be blamed afterwards
      const kept = [], tried = new Set(), brittle = [], many = Math.max(1, points.length); // `brittle`: held at first, and not when looked at longer
      for (const each of [...points, ...quiet.map(({ point: p }) => p), ...candidates(sight, color, 18)]) {
        if (kept.length >= many || kept.length && tried.size >= 6 || brief && brittle.length >= many) break;
        if (tried.has(each) || !sight.may(each, color)) continue;
        tried.add(each);
        yield;
        const how = brief ? Number((yield* keeps(sight, each, color)).holds) : yield* firm(sight, each, color);
        if (how === 3) kept.push(each); else if (how) brittle.push([how, each]);
      }
      if (!kept.length) { const most = Math.max(0, ...brittle.map(([how]) => how)); kept.push(...brittle.filter(([how]) => how === most).slice(0, many).map(([, each]) => each)); }
      if (kept.length) points.splice(0, points.length, ...kept); else mine = -1;
    }
    why = danger ? "hold" : sight.kind[color][points[0]] === THREES ? "three" : "";
  }
  return { points, why, lean: mine > 0.9 ? 2 : mine > 0.15 ? 1 : mine < -0.85 ? -2 : mine < -0.15 ? -1 : 0 };
}

/**
 * Whoever just moved always seems a little ahead: a quiet stretch is told with its neighbors. One stone alone at
 * which it looks level, between two where the same side is well ahead, is only a threat not yet answered.
 */
export function settled(told) {
  const leans = told.map((lean, at) => {
    const [a, b] = [told[at - 1] ?? 0, told[at + 1] ?? 0], sign = Math.sign(a), least = Math.min(a * sign, b * sign);
    return least > 0.25 && lean * sign < least - 0.2 && Math.abs(lean) <= 0.85 ? sign * Math.min(0.8, least) : lean;
  });
  // What is decided never colors the stones before it: the curve falls where the game was lost, not ahead of it.
  const calm = (at, lean) => (leans[at] === undefined || Math.abs(leans[at]) > 0.6 ? lean : leans[at]);
  return leans.map((lean, at) => (Math.abs(lean) > 0.6 || at === 0 ? lean : (calm(at - 1, lean) + 2 * lean + calm(at + 1, lean)) / 4));
}

/**
 * How a finished game went: after each move, how it stood, from 1 for black to
 * -1 for white, and up to five moves that changed it most, with a better point for each.
 * Yields { at, lean } as it goes, so that the curve can be drawn meanwhile.
 */
export function* review(game, found = null, brief = false) {
  const { moves } = game, long = Math.min(1, 40 / moves.length), how = brief ? { depth: 2, wide: 8, nodes: 300, threats: 1, sure: 1 } : { depth: 3, wide: 12, nodes: Math.round(5000 * long), threats: 5, sure: 2 + Math.round(4 * long) }, leans = [], points = [];
  for (let at = 0; at <= moves.length; at++) {
    if (at === moves.length && game.five) { leans.push(game.board[game.five[0]] === BLACK ? 1 : -1); points.push(-1); }
    else if (at < 2 || at === moves.length) { leans.push(at < 2 ? 0 : 0); points.push(at === 0 ? 112 : -1); }
    else {
      const { lean, point } = yield* stand(new Sight({ renju: game.renju, moves: moves.slice(0, at) }), at % 2 === 0 ? BLACK : 2, how);
      leans.push(lean); points.push(point);
    }
    yield { at, lean: leans[at] };
  }
  for (const [turn, points] of Object.entries(game.advised ?? {})) { // what was advised is not told as a fall
    const at = Number(turn), sign = at % 2 === 0 ? 1 : -1;
    if (at + 1 < moves.length && points.includes(moves[at]) && (leans[at] - leans[at + 1]) * sign > 0.15) leans[at + 1] = leans[at] - 0.15 * sign;
  }
  const turns = [];
  if (!found) found = yield* lookBack(game); // the move that decided it, whoever lost
  if (found?.instead >= 0) {
    const sign = found.turn % 2 === 0 ? 1 : -1;
    for (let at = found.turn + 1; at < moves.length; at++) if (leans[at] * sign > -0.9) leans[at] = -0.9 * sign; // from there on it was lost
  }
  for (let turn = 2; turn < moves.length; turn++) { // the move with this number, from 0, by the side whose turn it was
    const sign = turn % 2 === 0 ? 1 : -1, lost = (leans[turn] - leans[turn + 1]) * sign;
    if (game.advised?.[turn]?.includes(moves[turn])) continue;
    if (turn === found?.turn && found.instead >= 0) turns.push({ turn, lost: 3, instead: found.instead, found: true }); // what was said of the game stands here, too
    else if (lost > 0.5 && leans[turn] * sign > -0.6 && Math.max(Math.abs(leans[turn]), Math.abs(leans[turn + 1])) > 0.85 && points[turn] !== -1 && points[turn] !== moves[turn]) turns.push({ turn, lost, instead: points[turn] });
  }
  // Where the one who lost had long been behind by then, it is told from where that began, too.
  const calm = settled(leans);
  if (found) {
    const sign = found.turn % 2 === 0 ? 1 : -1;
    if (found.instead >= 0) for (let at = found.turn; at > 1 && calm[at] * sign < -0.5; at--) calm[at] = -0.5 * sign; // what could still be held is not told as lost
    let from = found.turn;
    while (from > 2 && calm[from] * sign < -0.15) from--;
    const last = turns.find((each) => each.found);
    if (last && found.kind !== "win" && found.kind !== "way" && found.kind !== "five" && calm[found.turn] * sign < -0.15) last.late = true; // behind by then, and still to be held
    if (found.turn - from >= 2 && !turns.some(({ turn }) => turn >= from - 2 && turn < found.turn)) {
      for (let turn = from + (from % 2 === found.turn % 2 ? 0 : 1); turn < Math.min(from + 6, found.turn); turn += 2) {
        if (points[turn] !== -1 && points[turn] !== moves[turn] && !game.advised?.[turn]?.includes(moves[turn]) && calm[turn + 1] * sign < -0.15) { turns.push({ turn, lost: 0.5, instead: points[turn] }); break; }
      }
    }
  }
  return { leans: calm, turns: turns.sort((a, b) => b.lost - a.lost).slice(0, 5).sort((a, b) => a.turn - b.turn) };
}

/** How it would have gone from a better point: that move, and up to `more` of the best ones after it, each side in turn. */
export function* follow(game, turn, instead, more = 4) {
  const moves = [...game.moves.slice(0, turn), instead], line = [instead], how = { depth: 2, wide: 10, nodes: 1500, threats: 4, sure: 2 };
  const ended = (sight, color) => sight.kindAt(line.at(-1), color) >= WINS;
  for (let k = 0; k < more; k++) {
    const color = moves.length % 2 === 0 ? BLACK : 2, before = new Sight({ renju: game.renju, moves: moves.slice(0, -1) });
    if (ended(before, other(color))) break; // five
    const { point } = yield* stand(new Sight({ renju: game.renju, moves }), color, how);
    if (!(point >= 0)) break;
    moves.push(point); line.push(point);
  }
  return line;
}
