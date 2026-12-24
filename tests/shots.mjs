// Takes the pictures of screenshots/ from the app itself, twice as sharp as they are wide:
//   node tests/shots.mjs [folder]     (needs ffmpeg)
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finish, lookBack } from "../ui/engine.js";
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
async function open(person, viewport, colorScheme, sharp = 2) {
  await run("open", {}, person); await run("set", { knows: true }, person);
  const touch = viewport === PHONE, page = await (await browser.newContext({ viewport, colorScheme, deviceScaleFactor: sharp, hasTouch: touch, isMobile: touch })).newPage();
  await page.goto(`${address}?person=${person}&language=en`);
  await page.waitForTimeout(2600);
  const frame = page.frames()[1];
  await frame.waitForFunction(() => window.omok?.book && omok.lists && omok.review);
  return { page, frame, shot: (name, more = {}) => page.screenshot({ path: `${folder}/${name}.png`, ...more }) };
}
/** Opens the app, brings it to where the picture is, waits until it is still, and takes it. */
async function scene(name, person, viewport, light, bring, given, wait = 3000) {
  const { page, frame, shot } = await open(person, viewport, light);
  await frame.evaluate(bring, given);
  await page.waitForTimeout(wait);
  await shot(name);
  await page.context().close();
}
const play = ([step, moves]) => void omok.start("chosen", { id: omok.letters(), chosen: true, step, mine: 1, renju: false, moves }, { fresh: true });

await scene("title", "ada", { width: 1600, height: 800 }, "light", () => { document.head.append(Object.assign(document.createElement("style"), { textContent: "#home .choices, #home .top { visibility: hidden; }" })); }, null, 300);
await scene("mobile-1", "dana", PHONE, "light", play, [1, middle(1, 5, 18)]);
await scene("mobile-2", "min", PHONE, "dark", play, [13, middle(13, 12, 24)]);
await scene("mobile-3", "jo", PHONE, "light", () => void omok.book.lesson(6, 0), null);
await scene("desktop-1", "jo", DESK, "light", play, [4, middle(4, 9, 22)]);
{ // a game that was lost, gone over
  let game, found, seed = 40;
  do { game = match("average", 11, chances(seed++)).game; found = game.five && finish(lookBack(game)); } while (!found || found.instead < 0 || game.board[game.five[0]] !== 2 || game.moves.length < 24 || game.moves.length > 34);
  const { page, frame, shot } = await open("ada", DESK, "light");
  await frame.evaluate(play, [11, game.moves.slice(0, 4)]);
  await page.waitForTimeout(2600);
  await frame.evaluate((game) => { omok.keys([]); void omok.review.open({ game, me: 1, leave() {} }); }, JSON.parse(JSON.stringify({ ...game, board: [...game.board] })));
  await page.waitForTimeout(9000);
  await shot("desktop-2");
  await page.context().close();
}
await scene("desktop-3", "min", DESK, "dark", () => void omok.lists.looks(), null, 2200);

{ // the seven at one table
  const art = (name) => `data:image/webp;base64,${readFileSync(new URL(`../ui/art/${name}.webp`, import.meta.url)).toString("base64")}`;
  const seven = [["bori", "Bori", "glad"], ["danbi", "Danbi", "plain"], ["bau", "Bau", "think"], ["sol", "Sol", "glad"], ["yeoul", "Yeoul", "plain"], ["maru", "Maru", "glad"], ["haneul", "Haneul", "plain"]];
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 460 }, deviceScaleFactor: 2 })).newPage();
  await page.setContent(`<style>
    body { margin: 0; height: 460px; overflow: hidden; background: url(${art("room-wide-day")}) center 30% / cover; position: relative; }
    #table { position: absolute; inset: auto 0 0; height: 112px; background: linear-gradient(rgb(255 226 180 / .35), rgb(150 84 40 / .12)), url(${art("table")}) center / cover; box-shadow: 0 -1px 0 rgb(255 236 205 / .8), 0 -8px 26px rgb(90 46 16 / .28); }
    #seven { position: absolute; inset: 0 22px 52px; display: flex; align-items: end; }
    figure { flex: 1; margin: 0; position: relative; height: 340px; }
    figure img { position: absolute; bottom: 0; left: 50%; translate: -50%; width: 262px; filter: drop-shadow(0 5px 5px rgb(80 40 14 / .34)); }
    figcaption { position: absolute; bottom: -42px; left: 50%; translate: -50%; padding: 4px 15px 6px; border-radius: 6px; background: linear-gradient(170deg, #e9bf84, #c98f50); color: #35200f; font: 700 19px Georgia, serif; box-shadow: inset 0 1px 0 rgb(255 240 210 / .75), 0 2px 0 #92602f, 0 4px 7px rgb(80 40 14 / .35); }
  </style><div id="table"></div><div id="seven">${seven.map(([key, name, mood]) => `<figure><img src="${art(`bust-${key}-${mood}`)}"><figcaption>${name}</figcaption></figure>`).join("")}</div>`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${folder}/neighbors.png` });
  await page.context().close();
}

{ // the fifth stone, moving: from the browser's own frames
  const { page, frame } = await open("dana", PHONE, "light", 1), frames = mkdtempSync(join(tmpdir(), "omok-")), got = [];
  await frame.evaluate(play, [12, [112, 97, 113, 98, 128, 83, 144, 68, 114, 99, 160, 100]]);
  await page.waitForTimeout(3200);
  const watch = await page.context().newCDPSession(page);
  watch.on("Page.screencastFrame", ({ data, metadata, sessionId }) => { got.push([metadata.timestamp, data]); watch.send("Page.screencastFrameAck", { sessionId }).catch(() => {}); });
  await watch.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  await page.waitForTimeout(500);
  const five = await frame.evaluate(() => { const { game } = omok.playing; for (let point = 0; point < 225; point++) if (!game.board[point]) { const board = [...game.board]; board[point] = 1; for (const step of [1, 14, 15, 16]) { let n = 1; for (const way of [step, -step]) for (let at = point + way; board[at] === 1; at += way) n++; if (n === 5) return point; } } return -1; });
  await frame.evaluate((point) => omok.table.onPlace(point), five);
  await page.waitForTimeout(6200);
  await watch.send("Page.stopScreencast");
  const every = 1 / 14, from = got[0][0], count = Math.floor((got.at(-1)[0] - from) / every);
  for (let i = 0; i < count; i++) writeFileSync(join(frames, `${String(i).padStart(4, "0")}.png`), Buffer.from(got.filter(([at]) => at <= from + i * every).at(-1)[1], "base64"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "14", "-i", join(frames, "%04d.png"), "-vf", "scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", `${folder}/play.gif`]);
  await page.context().close();
}
await browser.close();
// The wide ones are taken twice as large and brought down, in every color of theirs.
for (const name of ["title", "desktop-1", "desktop-2", "desktop-3", "neighbors"]) {
  const wide = join(folder, `${name}.png`), less = join(folder, `${name}-less.png`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wide, "-vf", "scale=1920:-2:flags=lanczos", "-pix_fmt", "rgb24", "-compression_level", "9", "-pred", "mixed", less]);
  renameSync(less, wide);
}
process.exit(0);
