// The game's sounds: recorded effects, music that turns back without a break, and a place for sounds made in code.
// A game starts with its sounds on: call set(true) within the first press (browsers allow no sound before one),
// unless the player turned them off before. Keep that choice with the save. Nothing is read before set(true).
//
//   const sounds = openSounds({ base: new URL("./sound/", import.meta.url).href, EFFECTS, MUSIC });
//   button.onclick = () => sounds.set(!sounds.on);
//   sounds.play("roar", { loud: 1, pitch: 1.1, side: -0.3 });   sounds.music("battle");   sounds.mood(1);   sounds.dip();
//
// `out` and `context` are for sounds made in code; they are there once set(true) was called.
const VOICES = 8, FADE = 0.35;

export function openSounds({ base, EFFECTS = {}, MUSIC = {}, musicLoud = 0.5 }) {
  let context = null, out, songs, dark, on = false, wanted = null, now = null, tense = 0;
  const voices = [];

  // The screen makes no requests of its own: a file's sound comes through an <audio>.
  function player(file, to) {
    const audio = new Audio(), gain = context.createGain(), pan = context.createStereoPanner();
    audio.crossOrigin = "anonymous"; audio.preload = "auto"; audio.preservesPitch = false; audio.src = base + file; gain.gain.value = 0;
    context.createMediaElementSource(audio).connect(gain).connect(pan).connect(to);
    return { audio, gain: gain.gain, pan: pan.pan, until: 0, turn: 0, stop: 0 };
  }
  function build() {
    context = new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: "interactive" });
    const least = context.createDynamicsCompressor(); least.threshold.value = -12; least.ratio.value = 6; least.attack.value = 0.003; least.connect(context.destination);
    out = context.createGain(); out.connect(least);
    songs = context.createGain(); songs.gain.value = musicLoud; dark = context.createBiquadFilter(); dark.type = "lowpass"; dark.frequency.value = 20000; dark.connect(songs).connect(least);
    if (Object.keys(EFFECTS).length) for (let i = 0; i < VOICES; i++) voices.push(player("effects.mp3", out));
    for (const each of voices) each.audio.play().then(() => each.until || each.audio.pause()).catch(() => {}); // a phone lets them play later only once each was started in a press
    document.addEventListener("visibilitychange", () => { if (document.hidden) hush(); else if (on) wake(); });
  }
  const wake = () => { context.resume(); if (now) now.players[now.at].audio.play().catch(() => {}); };
  function hush() { context.suspend(); for (const each of voices) each.audio.pause(); if (now) for (const each of now.players) each.audio.pause(); }

  function play(name, { loud = 1, pitch = 1, side = 0 } = {}) {
    const place = EFFECTS[name];
    if (!on || !place || context.state !== "running" || document.hidden) return false;
    const time = context.currentTime, each = voices.reduce((a, b) => (b.until < a.until ? b : a)), turn = ++each.turn;
    clearTimeout(each.stop); each.until = time + place[1] / pitch;
    each.gain.cancelScheduledValues(time); each.gain.setValueAtTime(0, time); each.pan.value = side; each.audio.playbackRate = pitch;
    const start = () => {
      if (turn !== each.turn || !on) return;
      const at = context.currentTime; each.until = at + place[1] / pitch;
      each.gain.setValueAtTime(0, at); each.gain.linearRampToValueAtTime(loud, at + 0.004);
      each.audio.play().catch(() => {});
      each.stop = setTimeout(() => { if (turn === each.turn) { each.gain.setTargetAtTime(0, context.currentTime, 0.02); each.audio.pause(); each.until = 0; } }, (place[1] / pitch) * 1000 + 40);
    };
    each.audio.pause(); each.audio.addEventListener("seeked", start, { once: true }); each.audio.currentTime = place[0];
    return true;
  }

  // Two players take turns: the next begins where the music turns back, while the last goes on a moment longer.
  function begin(name) {
    const song = MUSIC[name], players = [player(song.file, dark), player(song.file, dark)], mine = { name, players, at: 0, watch: 0 };
    players[1].audio.currentTime = song.from - FADE / 2;
    players[0].gain.linearRampToValueAtTime(1, context.currentTime + 1.2);
    for (const each of players) each.audio.play().then(() => { if (each !== players[0]) { each.audio.pause(); each.audio.currentTime = song.from - FADE / 2; } }).catch(() => {});
    const look = () => {
      const last = players[mine.at], left = song.to - FADE / 2 - last.audio.currentTime;
      if (!last.audio.paused && left <= 0.03) {
        const next = players[1 - mine.at], at = context.currentTime + Math.max(0, left);
        next.audio.play().catch(() => {});
        for (const [each, to] of [[next, 1], [last, 0]]) { each.gain.cancelScheduledValues(at); each.gain.setValueAtTime(1 - to, at); each.gain.linearRampToValueAtTime(to, at + FADE); }
        setTimeout(() => { last.audio.pause(); last.audio.currentTime = song.from - FADE / 2; }, FADE * 1000 + 200);
        mine.at = 1 - mine.at;
      }
      mine.watch = setTimeout(look, left > 1 ? 250 : 8);
    };
    look(); return mine;
  }
  function end(mine, over = 0.8) {
    clearTimeout(mine.watch);
    for (const each of mine.players) { each.gain.cancelScheduledValues(context.currentTime); each.gain.setTargetAtTime(0, context.currentTime, over / 4); }
    setTimeout(() => { for (const each of mine.players) { each.audio.pause(); each.audio.removeAttribute("src"); each.audio.load(); each.pan.value = 0; } }, over * 1000 + 100);
  }
  function music(name) {
    wanted = MUSIC[name] ? name : null;
    if (!on || now?.name === wanted) return;
    if (now) { end(now); now = null; }
    if (wanted) now = begin(wanted);
  }

  return {
    get on() { return on; }, get context() { return context; }, get out() { return out; },
    set(yes) {
      if (yes === on) return;
      if (yes) { on = true; if (!context) build(); wake(); music(wanted); } else { if (now) { end(now, 0.1); now = null; } on = false; setTimeout(() => on || hush(), 200); }
    },
    play, music,
    // 0 is as the music is; 1 is held down and dark, for danger.
    mood(much) { tense = Math.min(1, Math.max(0, much)); if (dark) dark.frequency.setTargetAtTime(20000 * (500 / 20000) ** tense, context.currentTime, 0.4); },
    // The music steps back for a moment under something great.
    dip(long = 0.8) { if (!songs) return; const at = context.currentTime; songs.gain.cancelScheduledValues(at); songs.gain.setTargetAtTime(musicLoud * 0.35, at, 0.04); songs.gain.setTargetAtTime(musicLoud, at + long, 0.35); },
  };
}
