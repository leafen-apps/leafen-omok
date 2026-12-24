// Those the computer plays as, the gentlest first: seven of them, three steps
// each. What stands here is all there is to add or change one: a name in
// ui/locales ("name-<who>"), the pictures ui/art/bust-<who>-<look>.webp and
// face-<who>-plain.webp, and the thing they bring along, prop-<thing>.webp.
//
// `pace` is how long they take over a stone, in milliseconds. `manner` is what
// they like among moves about as good: to `push` their own rows, to `guard`
// against the other's (`holds`: a three that stands is always stopped), to make `fours`, to play `wide` of what stands, to stay
// beside their `own` last stone, or to go on the `slant`; `gives` is how much of
// a better move they let go of for it.
//
// How strong a step is: the computer always takes its own five and stops the
// other's. The first go by the look of each point: `eager` is what its own
// shapes are worth to it, `sees` how often it notices an open three or two
// threats made by one stone, and `blur` how roughly it judges. The later look
// `depth` moves ahead and, as often as `deeper` says, one more: `loose` is how
// far from its best it may choose, `fours` how long a win by fours it finds, and
// `threats` one with threes among them.
export const FOES = [
  { who: "bori", thing: "tangerine", pace: 500, manner: { own: 1 }, steps: [
    { eager: 0.12, sees: 0.55, blur: 1.6 },
    { eager: 0.2, sees: 0.62, blur: 1.45 },
    { eager: 0.33, sees: 0.7, blur: 1.25 },
  ] },
  { who: "danbi", thing: "bun", pace: 420, manner: { push: 1 }, steps: [
    { eager: 1.25, sees: 0.55, blur: 1.4 },
    { eager: 1.3, sees: 0.6, blur: 1.3 },
    { eager: 1.35, sees: 0.65, blur: 1.2 },
  ] },
  { who: "bau", thing: "plane", pace: 1000, manner: { guard: 1, holds: 1 }, steps: [
    { eager: 0.6, sees: 0.5, blur: 1 },
    { eager: 0.62, sees: 0.62, blur: 0.86 },
    { eager: 0.66, sees: 0.74, blur: 0.72 },
  ] },
  { who: "sol", thing: "book", pace: 800, manner: { slant: 1, gives: 110 }, steps: [
    { eager: 0.95, sees: 0.93, blur: 0.42, fours: 1 },
    { eager: 1, sees: 0.96, blur: 0.34, fours: 2 },
    { depth: 2, wide: 12, nodes: 1500, sees: 0.85, loose: 135, fours: 2, threats: 0 },
  ] },
  { who: "yeoul", thing: "kite", pace: 560, manner: { fours: 1, gives: 45 }, steps: [
    { depth: 2, deeper: 0.25, wide: 12, nodes: 1600, sees: 0.88, loose: 75, fours: 4, threats: 0 },
    { depth: 2, deeper: 0.5, wide: 12, nodes: 1900, sees: 0.92, loose: 62, fours: 6, threats: 0 },
    { depth: 2, deeper: 0.7, wide: 12, nodes: 2300, sees: 0.95, loose: 48, fours: 8, threats: 0 },
  ] },
  { who: "maru", thing: "cone", pace: 1150, manner: { wide: 1, gives: 130 }, steps: [
    { depth: 3, wide: 12, nodes: 3000, sees: 0.98, loose: 17, fours: 6, threats: 0 },
    { depth: 3, wide: 12, nodes: 4500, sees: 0.99, loose: 10, fours: 7, threats: 1 },
    { depth: 3, deeper: 0.4, wide: 12, nodes: 7000, sees: 1, loose: 5, fours: 9, threats: 3 },
  ] },
  { who: "haneul", thing: "tea", pace: 1000, manner: { own: 1, gives: 14 }, steps: [
    { depth: 3, deeper: 0.6, wide: 12, nodes: 9000, sees: 1, loose: 10, fours: 9, threats: 2 },
    { depth: 4, wide: 12, nodes: 9000, sees: 0.9, loose: 26, fours: 9, threats: 2 },
    { depth: 4, wide: 12, nodes: 16000, sees: 1, loose: 5, fours: 12, threats: 4, proves: 5 },
  ] },
];

export const HIGHEST = FOES.length * 3 - 1;
export const KNOWN = 9;            // where someone who knows the game begins
const foeOf = (step) => FOES[Math.max(0, Math.min(FOES.length - 1, Math.floor(step / 3)))];
export const whoOf = (step) => foeOf(step).who;
export const paceOf = (step) => foeOf(step).pace;
export const thingOf = (step) => foeOf(step).thing;
/** How a step plays: its strength, and the manner of the one it belongs to. */
export const STEPS_OF = FOES.flatMap(({ steps, manner }) => steps.map((step) => ({ ...step, manner })));
