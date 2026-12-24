// Tries the screen in a browser, with the built worker behind it: node --test tests/screen.test.mjs
// It needs Playwright, and its Chrome or the one CHROME names.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { serve } from "./serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
let browser, host;
const bad = [], phone = { width: 390, height: 844 };
before(async () => { host = await serve(0); browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); });
after(async () => { await browser?.close(); host?.server.close(); setTimeout(() => process.exit(), 200).unref(); });

async function open(query, { viewport = phone, touch = true } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, permissions: ["clipboard-read", "clipboard-write"] }), page = await context.newPage();
  page.on("pageerror", (error) => bad.push(`${query}: ${error.stack}`));
  await page.goto(`${host.address}?language=en&${query}`);
  const it = { page, get frame() { return page.frames()[1]; } };
  it.press = (what) => (touch ? it.frame.tap(what) : it.frame.click(what));
  it.until = (what, given) => it.frame.waitForFunction(what, given, { timeout: 9000 });
  it.moves = () => it.frame.evaluate(() => omok.playing?.game?.moves.length ?? -1);
  it.put = async (x, y) => {
    await it.until(() => omok.table.may && document.getElementById("stage").getAnimations().length === 0);
    const [px, py] = await it.frame.evaluate((point) => { const { board } = omok.table, box = board.canvas.getBoundingClientRect(), [px, py] = board.place(point); return [box.left + 34 + px, box.top + 34 + py]; }, y * 15 + x);
    if (touch) { await page.touchscreen.tap(px, py); await it.until((point) => omok.table.aimPoint === point, y * 15 + x); await it.press("#put"); } else await page.mouse.click(px, py);
  };
  await it.until(() => !document.body.classList.contains("waits") && ["home", "play"].includes(document.body.dataset.screen));
  return it;
}

test("the first game: one press, a stone, an answer, and it goes on after a reload", async () => {
  const one = await open("person=dana");
  assert.equal(await one.frame.evaluate(() => document.querySelectorAll(".card").length), 0);
  await one.press("#go");
  await one.put(7, 7);
  await one.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await one.page.waitForTimeout(500);
  await one.page.reload();
  await one.until(() => window.omok && document.querySelector("#go b")?.textContent === "Go on" && !document.body.classList.contains("waits"));
  await one.press("#go");
  await one.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await one.page.context().close();
});

test("home and back again: what is played is kept each time", async () => {
  const one = await open("person=dana"), kept = async () => (await host.run("look", { screen: "x" }, "dana")).output.solo.main;
  for (const [x, y] of [[3, 3], [11, 3], [3, 11]]) {
    await one.press("#go");
    const before = await one.moves();
    await one.put(x, y);
    await one.until((many) => omok.solo.game.moves.length === many + 2 && omok.table.may, before);
    await one.page.waitForTimeout(500);
    assert.equal((await kept()).moves.length, (before + 2) * 2);
    await one.press("#play .back");
    await one.until(() => document.body.dataset.screen === "home" && document.querySelector("#go b").textContent === "Go on");
  }
  await one.page.context().close();
});

test("cut off, the game goes on, and is saved once the server is back", async () => {
  const one = await open("person=min");
  await one.press("#go");
  await one.put(7, 7);
  await one.until(() => omok.solo.game.moves.length === 2);
  await one.page.waitForTimeout(400);
  await one.page.evaluate(() => { window.cut = true; });
  await one.put(3, 3);
  await one.until(() => omok.solo.game.moves.length === 4 && omok.cut);
  assert.equal((await host.run("look", { screen: "x" }, "min")).output.solo.main.moves.length, 4);
  await one.page.evaluate(() => { window.cut = false; });
  await one.frame.evaluate(() => omok.send());
  assert.equal((await host.run("look", { screen: "x" }, "min")).output.solo.main.moves.length, 8);
  await one.page.context().close();
});

test("opened on another device, that one goes on and the first stops", async () => {
  const one = await open("person=jo");
  await one.press("#go");
  await one.put(7, 7);
  await one.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await one.page.waitForTimeout(400);
  const two = await open("person=jo", { viewport: { width: 1280, height: 800 }, touch: false });
  await two.press("#go");
  await two.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await two.put(3, 3);
  await two.until(() => omok.solo.game.moves.length === 4);
  await one.put(10, 10);
  await one.until(() => document.getElementById("sheet").open && document.getElementById("sheet").innerText.includes("Playing somewhere else"));
  await two.page.waitForTimeout(300);
  assert.equal(await two.moves(), 4);
  await one.page.context().close(); await two.page.context().close();
});

test("a friend with no account comes by a link, the line drops, and it ends for both", async () => {
  await host.run("open", {}, "ada"); await host.run("set", { knows: true }, "ada");
  const one = await open("person=ada");
  await one.press(".card:has-text('Play a friend')");
  await one.press("button:has-text('Invite by a link')");
  await one.until(() => document.querySelector("#after:not([hidden]) .big"));
  await one.press("#after .big");
  await one.page.waitForTimeout(200);
  const link = await one.page.evaluate(() => navigator.clipboard.readText()), room = new URL(link).searchParams.get("room");
  const two = await open(`room=${room}`, { viewport: { width: 1280, height: 800 }, touch: false });
  await two.until(() => omok.playing.now?.state === "playing");
  await one.until(() => omok.playing.now?.state === "playing");
  assert.equal(await two.frame.evaluate(() => document.querySelector("#them .name").textContent), "Your host");
  const twoFirst = await two.frame.evaluate(() => omok.playing.now.turn === omok.playing.you), [a, z] = twoFirst ? [two, one] : [one, two];
  // With people a mouse, too, aims first: a second press on the same place puts it.
  const put = async (who, x, y) => { await who.put(x, y); if (who === two) { await who.until(() => omok.table.aimPoint >= 0); await who.press("#put"); } };
  for (let i = 0; i < 4; i++) { await put(a, 4 + i, 7); await put(z, 4 + i * 2, 11); if (i === 1) { host.cut(); await a.page.waitForTimeout(200); } }
  await put(a, 8, 7);
  for (const each of [a, z]) await each.until(() => omok.playing.now?.state === "over" && !document.getElementById("after").hidden);
  assert.match(await a.frame.evaluate(() => document.querySelector("#after h2").textContent), /You won/u);
  assert.match(await z.frame.evaluate(() => document.querySelector("#after h2").textContent), /won/u);
  await a.press("#after .big"); await z.until(() => /wants one more|Play again/u.test(document.getElementById("after").innerText)); await z.press("#after .big");
  await a.until(() => omok.playing.now?.state === "playing" && omok.playing.now.round === 2);
  await one.page.context().close(); await two.page.context().close();
});

test("nothing went wrong in any of them", () => assert.deepEqual(bad, []));
