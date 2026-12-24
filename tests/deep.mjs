// Whether a side wins by fours and open threes alone, looked at to the very end
// (without Renju's bars): slower than the game's own search and with nothing left out.
// Every answer to a three is tried, so a win is a win, and "none" is none at all.
const LINES = [], THROUGH = Array.from({ length: 225 }, () => []);
for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
  const ex = x + 4 * dx, ey = y + 4 * dy;
  if (ex > 14 || ey > 14 || ey < 0) continue;
  const line = Array.from({ length: 5 }, (_, i) => (y + i * dy) * 15 + x + i * dx);
  for (const p of line) THROUGH[p].push(LINES.length);
  LINES.push(line);
}
const MANY = LINES.length, FLAT = Int16Array.from(LINES.flat());
let seed = 7;
const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 5) & 0x3ffffff; };
const HIGH = Int32Array.from({ length: 450 }, random), LOW = Int32Array.from({ length: 450 }, random);

class Deep {
  board = new Int8Array(225); count = [null, new Int8Array(MANY), new Int8Array(MANY)]; high = 0; low = 0; known = new Map(); nodes = 0;
  constructor(moves, most) { this.most = most; moves.forEach((point, turn) => this.put(point, turn % 2 + 1)); }
  put(p, color) { this.board[p] = color; const at = p * 2 + color - 1; this.high ^= HIGH[at]; this.low ^= LOW[at]; const count = this.count[color]; for (const line of THROUGH[p]) count[line]++; }
  take(p) { const color = this.board[p], at = p * 2 + color - 1; this.board[p] = 0; this.high ^= HIGH[at]; this.low ^= LOW[at]; const count = this.count[color]; for (const line of THROUGH[p]) count[line]--; }
  /** Where it has a five to make: none, one, or -2 for more. */
  five(color, lines) {
    const own = this.count[color], their = this.count[3 - color], { board } = this;
    let one = -1;
    const all = lines === undefined, many = all ? MANY : lines.length;
    for (let i = 0; i < many; i++) {
      const line = all ? i : lines[i];
      if (own[line] !== 4 || their[line] !== 0) continue;
      for (let at = line * 5; ; at++) { const p = FLAT[at]; if (board[p] === 0) { if (one !== -1 && one !== p) return -2; one = p; break; } }
    }
    return one;
  }
  /** Whether it has a stone to put that leaves two fives to make. */
  strong(color) {
    const own = this.count[color], their = this.count[3 - color], { board } = this;
    for (let line = 0; line < MANY; line++) if (own[line] === 3 && their[line] === 0) for (let at = line * 5; at < line * 5 + 5; at++) {
      const p = FLAT[at];
      if (board[p] !== 0) continue;
      this.put(p, color); const two = this.five(color, THROUGH[p]) === -2; this.take(p);
      if (two) return true;
    }
    return false;
  }
  /** 1: it wins with so many threes. 0: it doesn't. -1: not known, the time was up. */
  attack(color, threes) {
    if (++this.nodes > this.most) return -1;
    if (this.five(color) !== -1) return 1;
    const theirs = this.five(3 - color);
    if (theirs === -2) return 0;
    if (theirs !== -1) { this.put(theirs, color); const won = this.defend(color, threes); this.take(theirs); return won; }
    const key = (this.high * 0x4000000 + this.low) * 2 + color - 1, before = this.known.get(key); // [no win with so many, a win with so many]
    if (before) { if (threes >= before[1]) return 1; if (threes <= before[0]) return 0; }
    const keep = (won) => { const [no, yes] = this.known.get(key) ?? [-1, 99]; this.known.set(key, won ? [no, Math.min(yes, threes)] : [Math.max(no, threes), yes]); return won; };
    const own = this.count[color], their = this.count[3 - color], { board } = this, seen = new Uint8Array(225), fours = [], others = [];
    for (let line = 0; line < MANY; line++) if (own[line] === 3 && their[line] === 0) for (let at = line * 5; at < line * 5 + 5; at++) {
      const p = FLAT[at];
      if (board[p] !== 0 || seen[p]) continue;
      seen[p] = 1; this.put(p, color); const two = this.five(color, THROUGH[p]) === -2, more = !two && this.strong(color); this.take(p);
      if (two) return keep(1);
      if (more) fours.unshift(p); else fours.push(p);
    }
    for (const p of fours) { this.put(p, color); const won = this.defend(color, threes); this.take(p); if (won === 1) return keep(1); if (won < 0) return -1; }
    if (threes > 0) {
      for (let line = 0; line < MANY; line++) if (own[line] === 2 && their[line] === 0) for (let at = line * 5; at < line * 5 + 5; at++) {
        const p = FLAT[at];
        if (board[p] !== 0 || seen[p]) continue;
        seen[p] = 1; this.put(p, color); const is = this.strong(color); this.take(p);
        if (is) { let worth = 0; for (const each of THROUGH[p]) if (their[each] === 0) worth += own[each] ** 2; others.push([worth, p]); }
      }
      others.sort((a, b) => b[0] - a[0]);
      for (const [, p] of others) { this.put(p, color); const won = this.defend(color, threes - 1); this.take(p); if (won === 1) return keep(1); if (won < 0) return -1; }
    }
    return keep(0);
  }
  defend(color, threes) {
    const them = 3 - color;
    if (this.five(them) !== -1) return 0;
    const must = this.five(color);
    if (must === -2) return 1;
    if (must !== -1) { this.put(must, them); const won = this.attack(color, threes); this.take(must); return won; }
    if (!this.strong(color)) return 0;
    const own = this.count[color], their = this.count[them], block = [], fours = [];
    for (let p = 0; p < 225; p++) {
      if (this.board[p] !== 0 || !THROUGH[p].some((line) => (own[line] >= 2 && their[line] === 0) || (their[line] === 3 && own[line] === 0))) continue;
      this.put(p, them); const four = this.five(them, THROUGH[p]) !== -1, stops = !this.strong(color); this.take(p);
      if (stops) block.push(p); else if (four) fours.push(p);
    }
    for (const p of [...block, ...fours]) { this.put(p, them); const won = this.attack(color, threes); this.take(p); if (won !== 1) return won; }
    return 1;
  }
}

/** The number of threes a win takes that side, whose turn it is after those moves; -1 where there is none, null where it can't be told. */
export function winsBy(moves, color, { threes = 8, nodes = 150000 } = {}) {
  const deep = new Deep(moves, nodes);
  for (let some = 0; some <= threes; some++) { deep.nodes = 0; const won = deep.attack(color, some); if (won === 1) return some; if (won < 0) return null; }
  return -1;
}
