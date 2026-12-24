// Takes the pictures of screenshots/ from the app itself, twice as sharp as they are wide:
//   node tests/shots.mjs [folder]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { chances, match } from "./measure.mjs";
import { written } from "./puzzles.mjs";
import { serve } from "./serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const folder = process.argv[2] ?? "screenshots";
mkdirSync(folder, { recursive: true });
const { address, run } = await serve(0, { people: { dana: "Dana", min: "Min", jo: "Jo", ada: "Ada" } });
const browser = await chromium.launch(), PHONE = { width: 390, height: 844 }, DESK = { width: 1440, height: 860 };

/** The middle of a game that was really played against that step, with one's own turn next. */
function middle(step, seed, stones) {
  for (;; seed++) { const { moves } = match("average", step, chances(seed)).game; if (moves.length > stones + 2) return moves.slice(0, stones); }
}
async function open(person, viewport, colorScheme) {
  const touch = viewport === PHONE, page = await (await browser.newContext({ viewport, colorScheme, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch })).newPage();
  await page.goto(`${address}?person=${person}&language=en`);
  await page.waitForTimeout(2600);
  return { page, frame: page.frames()[1], shot: (name, more = {}) => page.screenshot({ path: `${folder}/${name}.png`, ...more }) };
}
async function playing(name, person, viewport, light, step, seed, stones) {
  const { screen } = (await run("open", {}, person)).output, moves = middle(step, seed, stones);
  await run("set", { knows: true }, person);
  await run("save", { screen, slot: "main", game: { id: `shot-${name}`, step, mine: 1, renju: false, moves: written(moves), chosen: false, undone: false, resigned: false } }, person);
  const { page, frame, shot } = await open(person, viewport, light);
  await frame.click("#go");
  await page.waitForTimeout(2600);
  await shot(name);
  await page.context().close();
}

await Promise.all([
  (async () => { // the first scene, with nothing over it
    const { page, frame, shot } = await open("ada", { width: 1600, height: 800 }, "light");
    await frame.addStyleTag({ content: "#home .choices, #home .top { visibility: hidden; }" });
    await shot("title");
    await page.context().close();
  })(),
  playing("mobile-1", "dana", PHONE, "light", 1, 5, 18),
  playing("mobile-3", "min", PHONE, "dark", 7, 12, 24),
  playing("desktop-1", "jo", DESK, "light", 4, 9, 22),
]);
await Promise.all([
  playing("mobile-2", "ada", PHONE, "light", 4, 21, 16),
  playing("desktop-2", "dana", DESK, "dark", 8, 3, 26),
  (async () => { const { page, shot } = await open("min", DESK, "dark"); await shot("desktop-3"); await page.context().close(); })(),
]);
await browser.close();
process.exit(0);
