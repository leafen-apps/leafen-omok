// How the computer plays, and how a finished game is looked back on. It counts
// in positions looked at, never in time, so it is as strong on every device;
// each search is a generator that rests between small pieces of its work, for
// the screen to go on drawing.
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
  const most = Math.min(260, budget.left), part = { left: most };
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
  if (quick(sight, theirs, 3, budget)) return -1; // no time for a three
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
  if (quick(sight, theirs, 4, budget)) return true;
  if (!quick(sight, color, 6, budget)) return true;
  const tried = new Set(answers(sight, color));
  for (const point of sight.all(theirs, FOURS)) tried.add(point);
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
        lost = sight.find(color, WINS) !== -1 && sight.find(theirs, WINS) === -1 || (yield* byThreats(sight, color, left - 1, budget)) !== -1;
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
function* valued(sight, color, { depth, wide, nodes }) {
  let list = candidates(sight, color, wide).map((point) => ({ point, value: 0 }));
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

// The computer's nine steps, three to each of its three players. It always
// takes its own five and stops the other's. The first five go by the look of
// each point: `eager` is what its own shapes are worth to it, `sees` how often
// it notices an open three or two threats made by one stone, and `blur` how
// roughly it judges. From the sixth on it looks `depth` moves ahead: `loose`
// is how far from its best it may choose, `fours` how long a win by fours it
// finds, and `threats` one with threes among them.
export const STEPS_OF = [
  { eager: 0.12, sees: 0.55, blur: 1.6 },
  { eager: 0.2, sees: 0.62, blur: 1.45 },
  { eager: 0.33, sees: 0.7, blur: 1.25 },
  { eager: 0.58, sees: 0.84, blur: 0.95 },
  { eager: 0.95, sees: 0.97, blur: 0.4, fours: 1 },
  { depth: 2, wide: 12, nodes: 1500, sees: 0.85, loose: 135, fours: 2, threats: 0 },
  { depth: 2, wide: 12, nodes: 2000, sees: 0.95, loose: 48, fours: 3, threats: 0 },
  { depth: 3, wide: 12, nodes: 5000, sees: 1, loose: 14, fours: 6, threats: 0 },
  { depth: 4, wide: 12, nodes: 14000, sees: 1, loose: 6, fours: 10, threats: 3 },
];

/** Chooses by the look of each point alone, as someone does who is still learning. */
function plainly(sight, color, { eager, sees, blur }, chance) {
  const theirs = other(color), notices = chance() < sees;
  let best = -1, most = -Infinity;
  for (let p = 0; p < POINTS; p++) {
    if (sight.board[p] !== EMPTY || !sight.may(p, color)) continue;
    let mine = Math.min(sight.worth[color][p], 700) * eager, yours = Math.min(sight.worth[theirs][p], notices ? 2500 : 60);
    if (mine === 0 && yours === 0) continue;
    if (!notices) mine = Math.min(mine, 60);
    const value = (mine + yours + 12) * (1 + blur * (chance() - 0.5)) + near[p];
    if (value > most) { most = value; best = p; }
  }
  return best === -1 ? candidates(sight, color, 1)[0] : best;
}

/** Runs a search to its end at once, for tests and measuring. */
export function finish(work) { for (;;) { const { done, value } = work.next(); if (done) return value; } }

/** Chooses the computer's next move. `chance` answers numbers from 0 up to 1. */
export function* choose(game, step, chance = Math.random) {
  const how = typeof step === "number" ? STEPS_OF[step] : step;
  const sight = new Sight(game), color = game.moves.length % 2 === 0 ? BLACK : 2, theirs = other(color);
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
  if (!how.depth) return plainly(sight, color, how, chance);
  yield;
  if (how.threats) {
    const threat = yield* byThreats(sight, color, how.threats, { left: 500 * how.threats });
    if (threat !== -1) return threat;
    yield;
  }
  let list = yield* valued(sight, color, how);
  // What it didn't notice this time: it plays on as if those points were nothing much.
  if (how.sees < 1 && chance() > how.sees) {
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
  const close = list.filter(({ value }) => value >= list[0].value - (sight.count < 8 ? Math.max(how.loose, 45) : how.loose) && (value > -WIN / 2 || list[0].value < -WIN / 2));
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
  const point = yield* choose(game, 7, () => 0);
  return point;
}

/**
 * Looks back on a game someone won and finds the move that decided it: the
 * loser's last one before which there was still a way, and after which the
 * winner's threats can't all be met. Answers { turn, instead, kind }: the
 * number of that move, a point that would have held (-1 for none found), and what it missed:
 * "five", "win", "four", "three", "fork", "barred" or "slow".
 */
export function* lookBack(game) {
  const moves = game.moves, last = moves.length - 1;
  if (!game.five || last < 6) return null;
  const winner = game.board[game.five[0]], loser = other(winner);
  const before = (turn) => new Sight({ renju: game.renju, moves: moves.slice(0, turn) });
  const won = function* (sight) { return (yield* byThreats(sight, winner, 4, { left: 2600 })) !== -1; };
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
    const five = sight.find(loser, WINS), stands = danger(sight, loser);
    if (five !== -1) return { turn: decided, instead: five, kind: "five", loser, winner };
    if (stands.level === 3) continue;
    const fours = stands.level < 2 ? byFours(sight, loser, 6, { left: 300 }) : null;
    if (fours) return { turn: decided, instead: fours[0], kind: "win", loser, winner };
    let found = -1, tried = 0;
    for (const point of stands.level === 2 ? stands.points : candidates(sight, loser, 18)) {
      if (point === was || !sight.may(point, loser)) continue;
      sight.put(point, loser);
      let holds;
      const block = sight.find(loser, WINS);
      if (block === -1) holds = !(yield* won(sight));
      else if (!sight.may(block, winner)) holds = true;
      else { // a four of one's own only puts it off, unless something then holds
        sight.put(block, winner);
        holds = sight.find(winner, WINS) === -1 && (yield* held(sight, winner, 3, { left: 2000 }));
        sight.take(block);
      }
      if (holds && block === -1 && tried < 5) { // held at a first look: a longer one, for the best of them
        tried++;
        if (found === -1) found = point;
        yield;
        if ((yield* byThreats(sight, winner, 7, { left: 9000 })) !== -1) holds = false;
      }
      sight.take(point);
      yield;
      if (!holds) continue;
      found = point;
      break;
    }
    if (found !== -1) {
      // Said of the point that is marked: what it would have met.
      const kind = stands.level === 2 ? "four" : barred ? "barred" : stands.level === 1 && meets(sight, found, winner) ? "three" : sight.kind[winner][found] >= PAIR && sight.kind[winner][found] !== FOURS ? "fork" : "slow";
      return { turn: decided, instead: found, kind, loser, winner };
    }
  }
  return { turn: turn - 1, instead: -1, kind: "slow", loser, winner };
}
