// Plays the app in a browser as someone of a given strength would, by touch on a
// phone's size or by mouse on a desktop's, and films it to look at:
//   node tests/look.mjs <folder> [phone|small|desktop] [light|dark] [who] [games] [language]
// who is one of measure.mjs's people: novice, helped, average, expert or careless.
// It writes film.webm and log.json: what happened when, in seconds of the film.
import { createRequire } from "node:module";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { person } from "./measure.mjs";
import { serve } from "./serve.mjs";
import { replay } from "../ui/rules.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const [folder = "dist/look", size = "phone", colorScheme = "light", who = "helped", games = "1", language = "en", start = ""] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const { server, address, run } = await serve(0, { people: { dana: "Dana", min: "민서", jo: "Jo", ada: "Ada" } });
if (start === "knows") { await run("open", {}, "dana"); await run("set", { knows: true }, "dana"); }
const touch = size !== "desktop", viewport = { phone: { width: 390, height: 844 }, small: { width: 360, height: 640 }, desktop: { width: 1280, height: 800 } }[size];
const browser = await chromium.launch();
const page_ = await browser.newContext({ viewport, colorScheme, hasTouch: touch, isMobile: touch, recordVideo: { dir: folder, size: viewport } });
const page = await page_.newPage(), began = Date.now(), log = [];
const note = (what) => log.push([Number(((Date.now() - began) / 1000).toFixed(2)), what]);
page.on("pageerror", (error) => note(`ERROR ${error.stack}`));
page.on("console", (line) => { if (["error", "warning"].includes(line.type())) note(`ERROR ${line.text()}`); });
await page.goto(`${address}?language=${language}`);
const frame = page.frames()[1], press = (what) => (touch ? frame.tap(what) : frame.click(what));
await frame.waitForSelector("#go b:not(:empty)");
await page.waitForTimeout(900);
await press("#go");
const until = Date.now() + 1000 * Number(process.env.SECONDS ?? 55);
for (let game = 0; game < Number(games) && Date.now() < until;) {
  await frame.waitForFunction(() => omok.table.may || !document.getElementById("after").hidden, null, { timeout: 20000 });
  if (await frame.evaluate(() => !document.getElementById("after").hidden)) {
    note(`panel: ${await frame.evaluate(() => document.getElementById("after").innerText.replaceAll("\n", " / "))} | ${await frame.evaluate(() => document.getElementById("words").innerText)}`);
    await page.waitForTimeout(game + 1 < Number(games) ? 1300 : 4200);
    game++;
    if (game < Number(games)) await press("#after .big");
    await page.waitForTimeout(500);
    continue;
  }
  const { words, moves, renju, level } = await frame.evaluate(() => ({ words: document.getElementById("words").innerText, moves: [...omok.playing.game.moves], renju: omok.playing.game.renju, level: omok.playing.now?.level ?? 0 }));
  const point = person(who, replay(moves, renju), Math.random);
  const [x, y] = await frame.evaluate((point) => { const { board } = omok.table, box = board.canvas.getBoundingClientRect(), [px, py] = board.place(point); return [box.left + 34 + px, box.top + 34 + py]; }, point);
  note(`${moves.length} ${"!".repeat(level)} ${words}`);
  await page.waitForTimeout(250 + Math.random() * 350);
  if (touch) { await page.touchscreen.tap(x, y); await page.waitForTimeout(260); await press("#put").catch(() => {}); } else { await page.mouse.move(x, y, { steps: 4 }); await page.waitForTimeout(120); await page.mouse.click(x, y); }
  await page.waitForTimeout(100);
  if (await frame.evaluate((was) => omok.solo.game.moves.length === was && omok.table.may, moves.length)) { note("pressed twice"); if (touch) await press("#put").catch(() => {}); else await page.mouse.click(x, y); }
}
const video = page.video();
await page_.close();
renameSync(await video.path(), `${folder}/film.webm`);
writeFileSync(`${folder}/log.json`, JSON.stringify(log, null, 1));
console.log(log.filter(([, what]) => /panel|ERROR/.test(what)).map((each) => each.join(" ")).join("\n"));
await browser.close();
server.close();
process.exit(0);
