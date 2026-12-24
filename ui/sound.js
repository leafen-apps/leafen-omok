// Every sound is made here, from a few strikes and tones; it is off until its
// person turns it on, and nothing is told by sound alone.
let context, out;
const state = { on: false, shake: false };
function begin() {
  if (!context) {
    context = new AudioContext();
    const press = new DynamicsCompressorNode(context, { threshold: -16, ratio: 6, attack: 0.002, release: 0.12 });
    out = new GainNode(context, { gain: 0.42 });
    out.connect(press).connect(context.destination);
  }
  if (context.state === "suspended") void context.resume();
  return context.currentTime + 0.004;
}
function tone(at, hertz, long, loud, { kind = "sine", to = hertz } = {}) {
  const from = new OscillatorNode(context, { type: kind, frequency: hertz }), level = new GainNode(context, { gain: 0 });
  from.frequency.setValueAtTime(hertz, at); from.frequency.exponentialRampToValueAtTime(to, at + long);
  level.gain.setValueAtTime(0, at); level.gain.linearRampToValueAtTime(loud, at + 0.003); level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  from.connect(level).connect(out); from.start(at); from.stop(at + long + 0.02);
}
let grit;
function strike(at, hertz, long, loud, narrow = 1) {
  if (!grit) { grit = new AudioBuffer({ length: context.sampleRate * 0.3, sampleRate: context.sampleRate }); const data = grit.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }
  const from = new AudioBufferSourceNode(context, { buffer: grit }), band = new BiquadFilterNode(context, { type: "bandpass", frequency: hertz, Q: narrow }), level = new GainNode(context, { gain: loud });
  level.gain.setValueAtTime(loud, at); level.gain.exponentialRampToValueAtTime(0.0004, at + long);
  from.connect(band).connect(level).connect(out); from.start(at); from.stop(at + long + 0.02);
}
const sounds = {
  aim: (at) => strike(at, 3200, 0.018, 0.05, 2),
  stone(at, white = false, hard = 1) {
    const high = (white ? 1.09 : 1) * (0.96 + Math.random() * 0.08);
    strike(at, 2900 * high, 0.022, 0.62 * hard, 1.4);
    for (const [hertz, long, loud] of [[196, 0.13, 0.34], [412, 0.09, 0.26], [873, 0.06, 0.2], [1540, 0.04, 0.14], [2630, 0.028, 0.1]]) tone(at, hertz * high, long, loud * hard);
  },
  four(at, higher = 0) { const up = 2 ** (Math.min(higher, 2) * 2 / 12); tone(at, 98 * up, 0.62, 0.7, { to: 52 * up }); strike(at, 260, 0.09, 0.35, 0.8); },
  decide(at) { sounds.four(at); sounds.four(at + 0.19, 1); },
  held(at) { tone(at, 1174, 0.22, 0.2); tone(at + 0.01, 1760, 0.16, 0.1); },
  five(at) { [392, 440, 523, 587, 784].forEach((hertz, i) => { sounds.stone(at + i * 0.09, i % 2 === 1, 0.45); tone(at + i * 0.09, hertz, 0.5, 0.2); }); for (const hertz of [392, 587, 784, 1174]) tone(at + 0.52, hertz, 1.5, 0.12, { kind: "triangle" }); },
  lost(at) { tone(at, 330, 0.5, 0.2); tone(at + 0.26, 247, 0.8, 0.2); },
  back(at) { for (let i = 0; i < 9; i++) strike(at + 0.07 * i * (0.7 + i * 0.05), 2300 - i * 90, 0.02, 0.18, 2); },
  seal(at) { strike(at, 700, 0.09, 0.7, 0.8); tone(at, 130, 0.25, 0.5); for (const hertz of [784, 1174, 1568]) tone(at + 0.1, hertz, 1.1, 0.1); },
  turn(at) { tone(at, 880, 0.5, 0.16); tone(at + 0.12, 1318, 0.6, 0.11); },
  press: (at) => strike(at, 1500, 0.03, 0.22, 1.2),
  tick: (at) => strike(at, 1900, 0.03, 0.3, 3),
};
const shakes = { stone: 8, four: 20, decide: [20, 60, 20], five: [20, 40, 40, 40, 60] };
export const sound = {
  set(on, shake) { state.on = on; state.shake = shake; if (on) begin(); },
  get on() { return state.on; },
  canShake: typeof navigator.vibrate === "function",
  ...Object.fromEntries(Object.keys(sounds).map((name) => [name, (...how) => {
    if (state.shake && shakes[name]) try { navigator.vibrate?.(shakes[name]); } catch { /* not here */ }
    if (state.on) sounds[name](begin(), ...how);
  }])),
};
