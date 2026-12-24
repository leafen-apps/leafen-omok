// Achievements: counted from what is kept anyway, so whatever was done before
// there were any is theirs from the first moment.
import { FOES } from "./foes.js";
import { sound } from "./sound.js";
import { stepDots } from "./table.js";

/** What is counted, and from how many on each is earned. The problems of a kind are earned whole, too. */
export const FEATS = [
  { id: "white", title: "feat.white", goals: [1, 4, 7], count: (feats) => feats.white },
  { id: "renju", title: "feat.renju", goals: [1, 4, 7], count: (feats) => feats.renju },
  { id: "nine", title: "feat.foe", got: "stamp.nine", goals: [1], count: (feats, player) => player.stamps & 1 },
  { id: "nineWhite", title: "feat.foe", got: "stamp.white", with: "white", goals: [1], count: (feats, player) => player.stamps >> 1 & 1 },
  { id: "nineRenju", title: "feat.foe", got: "stamp.renju", with: "renju", goals: [1], count: (feats, player) => player.stamps >> 2 & 1 },
  { id: "won", title: "feat.won", goals: [10, 50, 200], count: (feats) => feats.won },
  { id: "climbed", title: "own.climbed", goals: [3, 6, 10], count: (feats, player) => player.climbed },
  { id: "back", title: "own.back", goals: [1, 10, 30], count: (feats, player) => player.back },
  { id: "lesson", title: "lessons", goals: [1, 6, 12], count: (feats) => feats.lesson },
  { id: "f", title: "book.f", of: "feat.problems", goals: [10, 240], count: (feats) => feats.problemF },
  { id: "t", title: "book.t", of: "feat.problems", goals: [10, 130], count: (feats) => feats.problemT },
  { id: "h", title: "book.h", of: "feat.problems", goals: [10, 100], count: (feats) => feats.problemH },
  { id: "b", title: "book.b", of: "feat.problems", goals: [10, 80], count: (feats) => feats.problemB },
  { id: "days", title: "feat.days", goals: [1, 30, 100], count: (feats) => feats.days },
  { id: "dayrun", title: "feat.dayrun", goals: [3, 7, 30], count: (feats) => feats.dayrun },
  { id: "people", title: "own.wins", goals: [1, 10, 50], count: (feats, player) => player.wins },
  { id: "run", title: "own.run", goals: [2, 5, 10], count: (feats, player) => player.longest },
];
export const ALL = FOES.length + FEATS.reduce((sum, { goals }) => sum + goals.length, 0);
/** Who was beaten: at any step, the strongest among them whatever else is known. */
const beaten = (feats, player) => FOES.map((_, i) => feats[`foe${i}`] > 0 || player.top > 0 && Math.floor((player.top - 1) / 3) === i);

/** The names of all that is earned. */
export const earned = (feats, player) => [...beaten(feats, player).flatMap((is, i) => (is ? [`foe${i}`] : [])), ...FEATS.flatMap(({ id, goals, count }) => goals.filter((goal) => (count(feats, player) ?? 0) >= goal).map((goal) => `${id}${goal}`))];

export function make(app) {
  const { say, el } = app, now = () => [app.state?.feats ?? {}, app.player];
  const titled = ({ title, of, with: how }) => `${of ? `${say(of)} · ` : ""}${say(title, title === "feat.foe" ? { name: say(`name.${FOES[6].who}`) } : undefined)}${how ? ` · ${say(how)}` : ""}`;
  const nameOf = (one) => {
    const foe = /^foe(\d)$/.exec(one);
    if (foe) return say("feat.foe", { name: say(`name.${FOES[foe[1]].who}`) });
    const [, id, goal] = /^(\D+)(\d+)$/.exec(one), found = FEATS.find((each) => each.id === id);
    return found.got ? say(found.got) : found.goals.length === 1 ? titled(found) : `${titled(found)} ${goal}`;
  };
  /** What is new waits for a quiet place: the panel at the end of a game, or the first screen; never on the board. */
  const waits = [];
  let timer = 0;
  const tell = () => {
    clearTimeout(timer);
    if (!waits.length) return;
    const after = document.getElementById("after"), { screen } = document.body.dataset, ends = screen === "play" && !after.hidden && !document.body.classList.contains("ending") && after.querySelector(".head, h2");
    if (!ends && (screen !== "home" || document.getElementById("sheet").open)) { timer = setTimeout(tell, 500); return; }
    const text = `${say("feats")} ${feats.count()} · ${nameOf(waits.find((each) => each.startsWith("nine")) ?? waits[0])}${waits.length > 1 ? ` +${waits.length - 1}` : ""}`;
    waits.length = 0;
    if (ends) { after.querySelector(".earned")?.remove(); ends.closest("#after > *").after(el("p", { className: "earned", role: "status", textContent: text })); } else app.toast(text, 5000);
    sound.seal();
  };
  const feats = {
    count: () => `${earned(...now()).length} / ${ALL}`,
    line: () => `${say("feats")} ${feats.count()}`,
    /** Tells what is new, once whatever goes on on the board is over. What was there before the first look is only there. */
    look() {
      if (app.guest || !app.state?.feats) return;
      const have = earned(...now()), seen = app.settings.feats, fresh = seen ? have.filter((each) => !seen.includes(each)) : [];
      if (seen && !fresh.length && seen.every((each) => have.includes(each))) return;
      app.set({ feats: have });
      if (!fresh.length) return;
      waits.push(...fresh);
      tell();
    },
    sheet(from) {
      const [counts, player] = now(), met = beaten(counts, player);
      const medal = (is, text) => el("span", { className: `medal${is ? " got" : ""}`, textContent: text });
      const faces = el("div", { className: "feat" }, el("div", { className: "head" }, el("span", { className: "grow", textContent: say("feat.all") }), el("b", { textContent: `${met.filter(Boolean).length} / 7` })),
        el("div", { className: "met" }, ...FOES.map(({ who }, i) => { const face = app.lists.face(who); face.classList.toggle("got", met[i]); return el("span", {}, face, el("small", { textContent: say(`name.${who}`) })); })));
      const row = (each) => {
        const { id, goals, count, got } = each;
        const many = count(counts, player) ?? 0, last = goals.at(-1), top = goals.find((goal) => many < goal) ?? last;
        return el("div", { className: "feat" }, el("div", { className: "head" }, el("span", { className: "grow", textContent: got && count(counts, player) ? say(got) : titled(each) }), ...(id.startsWith("nine") ? [el("span", { className: "dots" }, ...stepDots(20)), medal(many > 0, many > 0 ? "✓" : "")] : [el("b", { textContent: many >= last ? many : `${many} / ${top}` })])),
          ...(goals.length === 1 ? [] : [el("div", { className: "goals" }, el("span", { className: "bar", role: "img", ariaLabel: `${many} / ${top}` }, el("i", { style: `width:${Math.min(1, many / top) * 100}%` })), ...goals.map((goal) => medal(many >= goal, goal)))]));
      };
      app.sheet(say("feats"), [el("p", { textContent: `${feats.count()}` }), faces, ...FEATS.map(row)], { onclose: () => { if (from && document.body.dataset.screen === "home") from(); } });
    },
  };
  return feats;
}
