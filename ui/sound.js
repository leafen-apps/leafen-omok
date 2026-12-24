// What is heard: short sounds made here, from a few strikes and tones, and the
// recorded ones and the music in ui/sound. It is on from the first press until
// its person turns it off, and nothing is told by sound alone.
import { openSounds } from "./shared/sounds.js";
import { EFFECTS, MUSIC } from "./sound/list.js";

const heard = openSounds({ base: new URL("./sound/", import.meta.url).href, EFFECTS, MUSIC, musicLoud: 0.32 });
let context, out;
const state = { on: false, shake: false, music: true, room: false, night: false };
/** A guitar by day, and a piano once the lamp is lit. */
const song = () => (state.music ? state.night ? "evening" : "room" : null);
/** Whether someone hears it: all who didn't turn it off. */
export const loud = (settings) => settings.sound !== false;
/** Sound may only begin within a press: it is heard from the first one, unless that turns it off. */
function wake(event) {
  if (!state.on || heard.on || event?.key?.toLowerCase() === "m" || event?.target?.closest?.("button.sound")) return;
  heard.set(true);
  if (!context) { context = heard.context; out = new GainNode(context, { gain: 0.42 }); out.connect(heard.out); }
  heard.music(song());
}
for (const press of ["pointerup", "keydown", "click"]) addEventListener(press, wake, { capture: true, passive: true });
function tone(at, hertz, long, loud, { kind = "sine", to = hertz } = {}) {
  const from = new OscillatorNode(context, { type: kind, frequency: hertz }), level = new GainNode(context, { gain: 0 });
  from.frequency.setValueAtTime(hertz, at); from.frequency.exponentialRampToValueAtTime(to, at + long);
  level.gain.setValueAtTime(0, at); level.gain.linearRampToValueAtTime(loud, at + 0.003); level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  from.connect(level).connect(out); from.start(at); from.stop(at + long + 0.02);
}
/** Struck, not blown: at its loudest at once, and dying away by a third part of itself each `fade` seconds. */
function ring(at, hertz, fade, loud) {
  const from = new OscillatorNode(context, { frequency: hertz }), level = new GainNode(context, { gain: 0 });
  level.gain.setValueAtTime(0, at); level.gain.linearRampToValueAtTime(loud, at + 0.0008); level.gain.setTargetAtTime(0, at + 0.0008, fade);
  from.connect(level).connect(out); from.start(at); from.stop(at + fade * 8 + 0.01);
}
let grit;
function strike(at, hertz, long, loud, narrow = 1) {
  if (!grit) { grit = new AudioBuffer({ length: context.sampleRate * 0.3, sampleRate: context.sampleRate }); const data = grit.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }
  const from = new AudioBufferSourceNode(context, { buffer: grit }), band = new BiquadFilterNode(context, { type: "bandpass", frequency: hertz, Q: narrow }), level = new GainNode(context, { gain: loud });
  level.gain.setValueAtTime(loud, at); level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  from.connect(band).connect(level).connect(out); from.start(at); from.stop(at + long + 0.02);
}
// Five knocks of wood on wood, as they ring: how high, how long and how loud each part is. They were taken from
// recordings (Kenney, CC0) and are made anew here, so that a stone is heard the moment it touches the board.
const KNOCKS = [
  [[330, 0.0068, 0.75], [145, 0.004, 0.34], [599, 0.0114, 0.18], [428, 0.0052, 0.28], [271, 0.025, 0.1], [340, 0.0547, 0.05], [69, 0.0088, 0.14], [538, 0.0324, 0.06], [365, 0.0324, 0.05]],
  [[289, 0.0052, 0.73], [69, 0.004, 0.24], [548, 0.0088, 0.18], [243, 0.0192, 0.1], [410, 0.0052, 0.16], [311, 0.0324, 0.05], [507, 0.0421, 0.03], [668, 0.004, 0.09], [333, 0.0324, 0.02]],
  [[311, 0.0068, 0.77], [127, 0.004, 0.37], [582, 0.0088, 0.21], [406, 0.0052, 0.29], [255, 0.025, 0.11], [322, 0.0421, 0.06], [69, 0.0088, 0.16], [349, 0.0324, 0.05], [521, 0.0324, 0.05]],
  [[256, 0.0052, 0.76], [69, 0.004, 0.24], [516, 0.0088, 0.18], [211, 0.0192, 0.11], [378, 0.0052, 0.17], [280, 0.0324, 0.06], [475, 0.0421, 0.03], [665, 0.004, 0.09], [302, 0.0324, 0.03]],
  [[346, 0.0052, 0.69], [69, 0.004, 0.21], [599, 0.0088, 0.19], [297, 0.0192, 0.09], [460, 0.0052, 0.16], [368, 0.0324, 0.05], [562, 0.0421, 0.03], [724, 0.004, 0.08], [618, 0.0421, 0.02]],
];
let knock = 0;
const sounds = {
  aim: (at) => strike(at, 3200, 0.018, 0.05, 2),
  stone(at, white = false, hard = 1) {
    const high = (white ? 1.09 : 1) * (0.96 + Math.random() * 0.08);
    strike(at, 2900 * high, 0.016, 0.5 * hard, 1.4); // the stone's own click
    for (const [hertz, long, loud] of [[1540, 0.03, 0.12], [2630, 0.022, 0.09]]) tone(at, hertz * high, long, loud * hard);
    knock = (knock + 1 + Math.floor(Math.random() * 3)) % KNOCKS.length; // never the same twice running
    for (const [hertz, long, loud] of KNOCKS[knock]) ring(at, hertz * high, long, loud * hard * 0.34);
  },
  four(at, higher = 0) { const up = 2 ** (Math.min(higher, 2) * 2 / 12); tone(at, 98 * up, 0.62, 0.7, { to: 52 * up }); strike(at, 260, 0.09, 0.35, 0.8); },
  decide(at) { sounds.four(at); sounds.four(at + 0.19, 1); },
  held(at) { tone(at, 1174, 0.22, 0.2); tone(at + 0.01, 1760, 0.16, 0.1); },
  five(at) { [392, 440, 523, 587, 784].forEach((hertz, i) => { sounds.stone(at + i * 0.09, i % 2 === 1, 0.45); tone(at + i * 0.09, hertz, 0.5, 0.2); }); for (const hertz of [392, 587, 784, 1174]) tone(at + 0.52, hertz, 1.5, 0.12, { kind: "triangle" }); },
  lost(at) { tone(at, 330, 0.5, 0.2); tone(at + 0.26, 247, 0.8, 0.2); },
  not(at) { strike(at, 420, 0.05, 0.5, 1.4); strike(at + 0.09, 330, 0.07, 0.42, 1.4); },
  back(at) { for (let i = 0; i < 9; i++) strike(at + 0.07 * i * (0.7 + i * 0.05), 2300 - i * 90, 0.02, 0.18, 2); },
  seal(at) { strike(at, 700, 0.09, 0.7, 0.8); tone(at, 130, 0.25, 0.5); for (const hertz of [784, 1174, 1568]) tone(at + 0.1, hertz, 1.1, 0.1); },
  turn(at) { tone(at, 880, 0.5, 0.16); tone(at + 0.12, 1318, 0.6, 0.11); },
  press: (at) => strike(at, 1500, 0.03, 0.22, 1.2),
  tick: (at) => strike(at, 1900, 0.03, 0.3, 3),
};
const shakes = { stone: 8, four: 20, decide: [20, 60, 20], five: [20, 40, 40, 40, 60] };
// Where a recorded sound is the better one, it is heard with the made one or in its place.
const recorded = {
  turn: ["bell-small", 0.45], reach: ["chips-collide-1", 0.3], clear: ["chips-collide-2", 0.5],
};
const own = (name) => typeof sounds[name] === "function";
export const sound = {
  set(on, shake, music = true) {
    Object.assign(state, { on, shake, music });
    if (!on) heard.set(false);
    else if (navigator.userActivation?.isActive) wake();
    if (heard.on) heard.music(song());
  },
  get on() { return state.on; },
  canShake: typeof navigator.vibrate === "function",
  hasMusic: Object.keys(MUSIC).length > 0,
  /** Danger holds the music down, as the light goes. */
  mood(much) { if (heard.on) heard.mood(much); },
  /** The room round a game: now and then a cup, tea, or what is outside the window. */
  room(playing, night) { state.room = playing; state.night = night; if (heard.on) heard.music(song()); },
  ...Object.fromEntries([...new Set([...Object.keys(sounds), ...Object.keys(recorded)])].map((name) => [name, (...how) => {
    if (state.shake && shakes[name]) try { navigator.vibrate?.(shakes[name]); } catch { /* not here */ }
    if (!state.on || !heard.on || heard.context.state !== "running") return;
    if (name === "five") heard.dip(1.6);
    const [file, loud] = recorded[name] ?? [];
    if (file && heard.play(file, { loud, pitch: 0.97 + Math.random() * 0.06 })) return;
    if (own(name)) sounds[name](context.currentTime + 0.004, ...how);
  }])),
};
const ROOM = [["birds", 0.16, "day"], ["teacup", 0.24], ["birds", 0.12, "day"], ["tea-pour", 0.16]];
let next = 0;
function breathe() {
  if (state.room && heard.on && !document.hidden) {
    const [name, loud, when] = ROOM[next++ % ROOM.length];
    if (!when || (when === "night") === state.night) heard.play(name, { loud, side: when ? 0.35 : -0.25 });
  }
  setTimeout(breathe, 9000 + Math.random() * 14000);
}
setTimeout(breathe, 6000);
