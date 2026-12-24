// What the board and the stones can be made of. A board is a picture,
// ui/art/<art>.webp, with the ink of its lines on it and the light they are
// cut in with, by day and by night, how the lamp colors it (dusk), and the colors of its small picture.
export const BOARDS = {
  kaya: { art: "board", ink: "rgba(66,38,14,.82)", lit: "rgba(255,244,214,.38)", inkNight: "rgba(34,17,6,.86)", small: ["#efb767", "#dfa254"] },
  walnut: { art: "board-walnut", ink: "rgba(28,12,4,.92)", lit: "rgba(255,220,170,.34)", inkNight: "rgba(12,5,2,.95)", small: ["#b1683a", "#8d4f28"], lift: 1.32 },
  cherry: { art: "board-cherry", ink: "rgba(62,20,8,.86)", lit: "rgba(255,226,190,.36)", inkNight: "rgba(34,9,3,.9)", small: ["#d0713a", "#b3592a"] },
  bamboo: { art: "board-bamboo", ink: "rgba(74,56,18,.84)", lit: "rgba(255,250,220,.4)", inkNight: "rgba(36,26,6,.88)", small: ["#f0c66e", "#dfb05a"] },
  paper: { art: "board-paper", ink: "rgba(52,36,30,.8)", lit: "rgba(255,255,255,.2)", inkNight: "rgba(28,16,10,.86)", small: ["#f6dfae", "#e6cb92"] },
  slate: { art: "board-slate", ink: "rgba(24,32,28,.88)", lit: "rgba(236,248,238,.32)", inkNight: "rgba(8,14,12,.94)", small: ["#a3a891", "#898e79"], lift: 1.1, gray: true, dusk: "#b3a48c" },
};
export { STONES } from "./stones.js";
export const boardOf = (settings) => (settings?.board in BOARDS ? settings.board : "kaya");

// The three stones that begin a game of Renju, as the world's players number
// them: the first in the middle, white's straight above it (D) or to its upper
// right (I), and black's next, thirteen of each.
const D = ["hf", "if", "jf", "ig", "jg", "ih", "jh", "hi", "ii", "ji", "hj", "ij", "jj"], I = ["jf", "jg", "jh", "ji", "jj", "ih", "ii", "ij", "hi", "hj", "gi", "gj", "fj"];
export const OPENINGS = [...D.map((third, i) => ({ code: `D${i + 1}`, moves: `hhhg${third}` })), ...I.map((third, i) => ({ code: `I${i + 1}`, moves: `hhig${third}` }))];
