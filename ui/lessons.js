// The lessons: twelve, three places each. A place is the stones of each color,
// two letters each, and what is asked for there; whoever has as many stones as
// the other, or fewer, is to move. What counts as an answer is worked out from
// the position, so that a place needs nothing else written with it. The words are
// "lesson-<n>" and "lesson-<n>-line" in ui/locales.
//
//   five    make five                     block   close the other's four
//   open    a four open at both ends      hold    stop a three
//   three   an open three                 double  two fours at once
//   fork    a four and an open three      first   one's own win, faster than theirs
//   long, fours, threes   Renju: touch where black may not go
//   trap    Renju, as white: lead black to where it may not go
import { FORK, FOURS, SURE, Sight, THREES, WINS, byFours } from "./engine.js";
import { careless, read, twofold } from "./signs.js";
import { forbidden } from "./rules.js";

const place = (ask, black, white, renju = false) => ({ ask, black, white, renju });
export const LESSONS = [
  [place("five", "fhghhhih", "fggihjjg"), place("five", "fhghihjh", "ggighikj"), place("five", "ffgghhii", "eeghhiif")],
  [place("open", "ghhhih", "gghiji"), place("open", "hfhghi", "ggihgj"), place("open", "gihhig", "ghhijj")],
  [place("block", "ehgghiig", "fhghhhih"), place("block", "gfhijiih", "ffggiijj"), place("block", "hcgfiegh", "hdhehfhg")],
  [place("three", "hhih", "hgij"), place("three", "ggii", "ghih"), place("three", "hhhf", "ghih")],
  [place("hold", "ggijhj", "ghhhih"), place("hold", "hhgiif", "gfhgih"), place("hold", "hghjif", "ghhhjh")],
  [place("five", "hdhfhghh", "gfighiie"), place("hold", "gfihgj", "hfhghi"), place("open", "ghihjh", "hgigii")],
  [place("double", "fhghhhieifig", "ehidgghijfkj"), place("double", "eeffggihjhkh", "ddlhgiigjjfg"), place("double", "hihjhkigjfke", "hlldggjhkkei")],
  [place("fork", "fhghhhigif", "ehjfhigfkk"), place("fork", "eeffggihjh", "ddjghigjkf"), place("fork", "hihjhkigjf", "hlggjhfjki")],
  [place("first", "ghhhih", "jejfjg"), place("first", "fhghhhieifig", "ehidgjhjijkd"), place("first", "hihjhkigjfke", "hlldefegehkk")],
  [place("long", "dhehfhhhih", "gghiijefkd", true), place("long", "hchdhehghh", "gfigjegikf", true), place("five", "dhehfhhhjcjdjejgjh", "ggigfiiekfkhiihjge", true)],
  [place("fours", "gihiiijfjgjh", "fijegkdheele", true), place("fours", "chehghih", "dgfihgji", true), place("fork", "hdhehffggg", "hcffiegikj", true)],
  [place("threes", "ghihhghi", "fgjijfdk", true), place("threes", "ffggihjh", "fijgkkge", true), { ask: "trap", moves: "jgfhejhhjkhkghfigjhjhl", renju: true }],
];

const colorsOf = ({ black, white }) => [read(black), read(white)];
/** A place as moves by turns, black's first: in which order they came is no matter. */
export function movesOf(place) {
  if (place.moves) return read(place.moves);
  const [black, white] = colorsOf(place);
  return Array.from({ length: black.length + white.length }, (_, turn) => (turn % 2 ? white : black)[turn >> 1]);
}
/** The points that answer what a place asks. */
export function answersTo(place) {
  const moves = movesOf(place), sight = new Sight({ renju: place.renju, moves }), me = moves.length % 2 === 0 ? 1 : 2, them = 3 - me;
  const every = Array.from({ length: 225 }, (_, point) => point), is = (kind) => every.filter((point) => sight.board[point] === 0 && sight.kindAt(point, me) === kind);
  switch (place.ask) {
    case "five": return is(WINS);
    case "open": return is(SURE).filter((point) => !twofold(sight, point, me));
    case "block": return sight.all(them, WINS);
    case "three": { // side by side first: a gap in the row comes in a later lesson
      const own = every.filter((point) => sight.board[point] === me), far = (point) => own.map((stone) => Math.max(Math.abs(stone % 15 - point % 15), Math.abs(Math.floor(stone / 15) - Math.floor(point / 15)))).sort((a, b) => a - b).slice(0, 2).reduce((a, b) => a + b, 0);
      return is(THREES).sort((a, b) => far(a) - far(b));
    }
    case "hold": return every.filter((point) => sight.board[point] === 0 && sight.may(point, me) && sight.kindAt(point, me) < FOURS && careless(sight, point, me) === 0);
    case "double": return is(SURE).filter((point) => twofold(sight, point, me));
    case "fork": return is(FORK);
    case "first": { const sure = is(SURE); return sure.length ? sure : [byFours(sight, me, 6, { left: 20000 })?.[0] ?? -1]; }
    case "trap": return [byFours(sight, me, 6, { left: 20000 })?.[0] ?? -1];
    default: return every.filter((point) => forbidden(sight.board, point) === place.ask);
  }
}
