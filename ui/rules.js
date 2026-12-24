// The rules, with nothing of drawing or of the computer's play in them.
// worker/rules.go says the same in Go, and tests/rules.test.mjs holds the two together.
//
// A board is 225 numbers, row by row: 0 empty, 1 black, 2 white. Black begins.
export const SIZE = 15, POINTS = SIZE * SIZE;
export const EMPTY = 0, BLACK = 1, WHITE = 2;
export const other = (color) => 3 - color;
export const colorOf = (turn) => (turn % 2 === 0 ? BLACK : WHITE); // of the move with this number, from 0
export const LINES = [[1, 0], [0, 1], [1, 1], [1, -1]];

export const newBoard = () => new Uint8Array(POINTS);
export const at = (x, y) => y * SIZE + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

/** The color `steps` away along a line, or -1 past the edge. */
function look(board, point, [dx, dy], steps) {
  const x = (point % SIZE) + dx * steps, y = Math.floor(point / SIZE) + dy * steps;
  return inside(x, y) ? board[y * SIZE + x] : -1;
}
const along = (point, [dx, dy], steps) => point + dx * steps + dy * steps * SIZE;

/** How far the unbroken row through a point reaches, back and ahead. */
function row(board, point, line, color) {
  let back = 0, ahead = 0;
  while (look(board, point, line, -back - 1) === color) back++;
  while (look(board, point, line, ahead + 1) === color) ahead++;
  return [back, ahead];
}

/** The points of the winning row through a stone, or null. Black in Renju needs exactly five. */
export function fiveThrough(board, point, renju) {
  const color = board[point];
  if (color === EMPTY) return null;
  for (const line of LINES) {
    const [back, ahead] = row(board, point, line, color);
    const long = back + ahead + 1;
    if (long === 5 || (long > 5 && !(renju && color === BLACK))) {
      return Array.from({ length: long }, (_, index) => along(point, line, index - back));
    }
  }
  return null;
}

/** Whether black, with a stone on both points, has exactly five through them on this line. */
function fiveWith(board, point, line, steps) {
  if (look(board, point, line, steps) !== EMPTY) return false;
  const put = along(point, line, steps);
  board[put] = BLACK;
  const [back, ahead] = row(board, point, line, BLACK);
  board[put] = EMPTY;
  return back + ahead + 1 === 5 && steps >= -back && steps <= ahead;
}

/** How many fours black's stone makes on one line: 0, 1 or 2. An open four is one. */
function foursOn(board, point, line) {
  const found = [];
  for (let steps = -4; steps <= 4; steps++) if (steps !== 0 && fiveWith(board, point, line, steps)) found.push(steps);
  if (found.length < 2) return found.length;
  const [back, ahead] = row(board, point, line, BLACK);
  return found.length === 2 && back + ahead + 1 === 4 ? 1 : 2;
}

/** Whether black's stone makes a three on a line: one more, on a point black may take, is an open four. */
function threeOn(board, point, line) {
  for (let steps = -3; steps <= 3; steps++) {
    if (steps === 0 || look(board, point, line, steps) !== EMPTY) continue;
    const put = along(point, line, steps);
    board[put] = BLACK;
    const [back, ahead] = row(board, point, line, BLACK);
    const open = back + ahead + 1 === 4 && steps >= -back && steps <= ahead
      && fiveWith(board, point, line, -back - 1) && fiveWith(board, point, line, ahead + 1);
    board[put] = EMPTY;
    if (open && !forbidden(board, put)) return true;
  }
  return false;
}

/**
 * Why black may not take an empty point in Renju: "long", "fours" or "threes", or "" where black may.
 * A point that makes exactly five is always black's to take.
 */
export function forbidden(board, point) {
  if (board[point] !== EMPTY) return "";
  board[point] = BLACK;
  let why = "", fours = 0, threes = 0, five = false;
  for (const line of LINES) {
    const [back, ahead] = row(board, point, line, BLACK);
    if (back + ahead + 1 === 5) five = true;
    else if (back + ahead + 1 > 5) why = "long";
  }
  if (five) why = "";
  else if (!why) {
    for (const line of LINES) {
      const made = foursOn(board, point, line);
      fours += made;
      if (made === 0 && threeOn(board, point, line)) threes++;
    }
    why = fours > 1 ? "fours" : threes > 1 ? "threes" : "";
  }
  board[point] = EMPTY;
  return why;
}

/** A game from its moves: whose turn it is and how it ended. Throws on a move the rules don't allow. */
export function replay(moves, renju = false) {
  const game = newGame(renju);
  for (const point of moves) {
    const why = play(game, point);
    if (why) throw new Error(why);
  }
  return game;
}

export const newGame = (renju = false) => ({ renju, board: newBoard(), moves: [], five: null, full: false });
export const over = (game) => game.five !== null || game.full;
export const turnOf = (game) => colorOf(game.moves.length);
export const winnerOf = (game) => (game.five ? game.board[game.five[0]] : EMPTY);

/** Puts the next stone. Answers "" once it is down, or why it may not be: over, taken, long, fours, threes. */
export function play(game, point) {
  if (over(game)) return "over";
  if (!Number.isInteger(point) || point < 0 || point >= POINTS || game.board[point] !== EMPTY) return "taken";
  const color = turnOf(game);
  if (game.renju && color === BLACK) {
    const why = forbidden(game.board, point);
    if (why) return why;
  }
  game.board[point] = color;
  game.moves.push(point);
  game.five = fiveThrough(game.board, point, game.renju);
  game.full = !game.five && game.moves.length === POINTS;
  return "";
}

/** Whether no five can come any more, whoever plays where: every five points in a row hold both colors. Such a game is drawn. */
export function dead(game) {
  if (game.five || game.moves.length < 60) return false;
  const { board } = game;
  for (let point = 0; point < POINTS; point++) {
    for (const [dx, dy] of LINES) {
      const x = point % SIZE + 4 * dx, y = Math.floor(point / SIZE) + 4 * dy;
      if (x >= SIZE || y < 0 || y >= SIZE) continue;
      let seen = 0;
      for (let i = 0; i < 5; i++) seen |= board[point + i * (dx + dy * SIZE)];
      if (seen !== 3) return false;
    }
  }
  return true;
}

/** Takes back the last stone. */
export function takeBack(game) {
  if (game.moves.length === 0) return;
  game.board[game.moves.pop()] = EMPTY;
  game.five = null;
  game.full = false;
}
