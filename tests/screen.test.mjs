// Tries the screen in a browser, with the built worker behind it: node --test tests/screen.test.mjs
// It needs Playwright, and its Chrome or the one CHROME names.
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { serve } from "./serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
let browser, host;
const bad = [], phone = { width: 390, height: 844 };
before(async () => { host = await serve(0, { people: { dana: "Dana", min: "민서", jo: "Jo", ada: "Ada", kai: "Kai", lee: "Lee", noa: "Noa", ola: "Ola", per: "Per", ren: "Ren", mia: "Mia", ned: "Ned", oda: "Oda", pia: "Pia" } }); browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); });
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

test("what is played before the first answer has come is kept", async () => {
  const one = await knowing("sam");
  await one.page.waitForTimeout(400);
  let answers; const held = new Promise((go) => { answers = go; });
  await one.page.route("**/run", async (route) => { if (route.request().postData()?.includes('"action":"open"')) await held; await route.continue(); });
  await one.page.reload();
  await one.until(() => document.body.dataset.screen === "home" && document.querySelector("#go b")?.textContent);
  await one.press("#go");
  await one.put(7, 7);
  await one.until(() => omok.solo.game.moves.length >= 2);
  await one.page.waitForTimeout(600);
  answers();
  await one.until(() => omok.screenID && !Object.values(omok.unsent).flat().length);
  assert.equal(await one.frame.evaluate(() => document.getElementById("sheet").open), false, "nobody else plays it");
  assert.ok((await host.run("look", { screen: "x" }, "sam")).output.solo.main.moves.length >= 4);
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

/** What a page around the app complains of while it is cut off itself. */
const forgive = (person) => { for (let i = bad.length; i--;) if (bad[i].startsWith(`person=${person}: TypeError: Failed to fetch`) && !bad[i].includes("/ui/")) bad.splice(i, 1); };
const desk = { viewport: { width: 1280, height: 800 }, touch: false };

test("another device goes on with a game: that one stands, and the first is told and goes on from it", async () => {
  const one = await open("person=jo");
  await one.press("#go");
  await one.put(7, 7);
  await one.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await one.page.waitForTimeout(400);
  const two = await open("person=jo", desk);
  await two.press("#go");
  await two.until(() => omok.solo.game.moves.length === 2 && omok.table.may);
  await two.put(3, 3);
  await two.until(() => omok.solo.game.moves.length === 4);
  await two.page.waitForTimeout(400);
  await one.put(10, 10);
  await one.until(() => !document.getElementById("say").hidden && document.getElementById("say").textContent === omok.say("went.instead"));
  await one.until(() => omok.solo.game.moves.length === 4 && omok.solo.game.board[48] && !omok.solo.game.board[160]);
  assert.equal((await host.run("look", { screen: "x" }, "jo")).output.solo.main.moves.length, 8);
  await one.page.context().close(); await two.page.context().close();
});

for (const { slot, more, how } of [{ slot: "main", how: "(e) => omok.start('main', e)" }, { slot: "chosen", more: { chosen: true }, how: "(e) => omok.start('chosen', e)" }, { slot: "climb", how: "(e) => omok.start('climb', e)" }, { slot: "back", more: { of: "c:some-game", base: 2 }, how: null }, { slot: "pair", more: { step: -2 }, how: null }]) {
  test(`played on while cut off, and another device only looked: it is kept (${slot})`, async () => {
    const person = `off${slot}`, one = await open(`person=${person}`);
    await one.frame.evaluate(async ([slot, more]) => {
      const saved = { id: omok.letters(), step: 0, mine: 1, renju: false, moves: [112, 113], ...more };
      if (slot === "climb") { await omok.climb(); return; }
      omok.keep(slot, { ...saved, moves: saved.moves }, false); await omok.send();
      if (slot === "pair") await omok.pair.open(saved); else await omok.start(slot, saved);
    }, [slot, more ?? {}]);
    const playing = () => omok.playing?.game && omok.table.may && !omok.unsent[omok.playing === omok.pair ? "pair" : omok.solo.slot]?.length;
    await one.until(playing);
    const was = await one.moves(), free = async () => one.frame.evaluate(() => { const { board } = omok.playing.game; return [16, 28, 196, 208, 18, 26].filter((point) => !board[point]); });
    await one.page.context().setOffline(true);
    for (let i = 0; i < 2; i++) { const [point] = await free(), before = await one.moves(); await one.put(point % 15, Math.floor(point / 15)); await one.until((many) => omok.playing.game.moves.length > many && omok.table.may, before); }
    const now = await one.moves();
    assert.ok(now > was);
    const two = await open(`person=${person}`, desk); // looks, opens the same game, and puts nothing
    await two.frame.evaluate((slot) => (slot === "pair" ? omok.pair.begin() : omok.resume(slot)), slot);
    await two.page.waitForTimeout(600);
    await two.page.context().close();
    await one.page.context().setOffline(false);
    await one.frame.evaluate(() => void omok.send());
    await one.until(() => !omok.cut && Object.values(omok.unsent).every((list) => !list.length));
    const kept = (await host.run("look", { screen: "x" }, person)).output.solo[slot];
    assert.equal(kept.moves.length / 2, now);
    assert.equal(await one.moves(), now);
    await one.page.context().close(); forgive(person);
  });
}

test("a hundred stones put while cut off are all kept, and two climbs won in a row count as two", async () => {
  const one = await open("person=many");
  await one.frame.evaluate(async () => {
    omok.long = { id: omok.letters(), step: -2, mine: 1, renju: false, moves: [] };
    // Rows of two and two apart: no five anywhere.
    omok.order = [0, 1].flatMap((color) => Array.from({ length: 225 }, (_, i) => i).filter((i) => ((i % 15 + 2 * Math.floor(i / 15)) % 4 < 2) === !color).map((i) => [color, i])); const each = [0, 1].map((color) => omok.order.filter(([own]) => own === color).map(([, i]) => i));
    omok.order = Array.from({ length: 202 }, (_, i) => each[i % 2][i >> 1]);
    omok.keep("pair", { ...omok.long, moves: omok.order.slice(0, 1) }); await omok.send();
  });
  await one.page.context().setOffline(true);
  await one.frame.evaluate(async () => { for (let n = 2; n <= 201; n++) { omok.keep("pair", { ...omok.long, moves: omok.order.slice(0, n) }); omok.unsent.pair.at(-1).sent = true; await null; } });
  await one.page.context().setOffline(false);
  await one.frame.evaluate(() => void omok.send());
  await one.until(() => !omok.cut && Object.values(omok.unsent).every((list) => !list.length));
  assert.equal((await host.run("look", { screen: "x" }, "many")).output.solo.pair.moves.length, 402);
  const { read } = await import("./puzzles.mjs"), moves = read("dhaaehacfhaeghag");
  await one.frame.evaluate(async (moves) => { await omok.climb(); await omok.send(); omok.climbStep = omok.climbing()?.step ?? omok.solo.saved.step; }, moves);
  await one.page.context().setOffline(true);
  for (let i = 0; i < 2; i++) {
    await one.frame.evaluate(async (moves) => { const saved = { id: omok.letters(), step: omok.climbing()?.step ?? omok.climbStep, mine: 1, renju: false, moves }; await omok.start("climb", saved); }, moves);
    await one.put(7, 7);
    await one.until(() => document.body.classList.contains("ended") && omok.unsent.climb?.at(-1)?.over);
    await one.frame.evaluate(() => omok.closePanel());
  }
  assert.equal(await one.frame.evaluate(() => omok.climbing().won), 2);
  await one.page.context().setOffline(false);
  await one.frame.evaluate(() => void omok.send());
  await one.until(() => !omok.cut && Object.values(omok.unsent).every((list) => !list.length));
  assert.equal((await host.run("look", { screen: "x" }, "many")).output.player.climb.won, 2);
  await one.page.context().close(); forgive("many");
});

test("closed a tenth of a second after a stone, it is there on the next device", async () => {
  const one = await open("person=quick");
  await one.press("#go");
  await one.put(7, 7);
  await one.page.waitForTimeout(100);
  await one.page.close();
  await new Promise((done) => { setTimeout(done, 300); });
  const kept = (await host.run("look", { screen: "x" }, "quick")).output.solo.main;
  assert.ok(kept.moves.length >= 2 && kept.moves.startsWith("hh"), kept.moves);
  await one.page.context().close();
});

test("a game won while cut off counts though another device only looked, and gives way when that one played on", async () => {
  const { read } = await import("./puzzles.mjs");
  for (const [person, plays] of [["winone", false], ["wintwo", true]]) {
    const one = await open(`person=${person}`), moves = read("dhaaehacfhaeghag");
    await one.frame.evaluate((moves) => omok.start("main", { id: omok.letters(), step: 0, mine: 1, renju: false, moves }), moves.slice(0, 2));
    await one.frame.evaluate(async (moves) => { omok.solo.saved.moves = moves; omok.keep("main", { ...omok.solo.saved, moves }); await omok.send(); await omok.start("main", { ...omok.solo.saved, moves }); }, moves);
    await one.until(() => omok.table.may);
    await one.page.context().setOffline(true);
    await one.put(7, 7);
    await one.until(() => document.body.classList.contains("ended"));
    const two = await open(`person=${person}`, desk);
    await two.press("#go");
    await two.until(() => omok.solo.game.moves.length === 8 && omok.table.may);
    if (plays) { await two.put(14, 14); await two.until(() => omok.solo.game.moves.length === 10); await two.page.waitForTimeout(400); }
    await two.page.context().close();
    await one.page.context().setOffline(false);
    await one.frame.evaluate(() => void omok.send());
    await one.until(() => !omok.cut && Object.values(omok.unsent).every((list) => !list.length));
    const { player, solo } = (await host.run("look", { screen: "x" }, person)).output;
    if (plays) { assert.deepEqual([player.solo, solo.main.moves.length], [0, 20]); await one.until(() => omok.solo.game.moves.length === 10); assert.equal(await one.frame.evaluate(() => document.getElementById("say").textContent === omok.say("went.instead")), true); }
    else { assert.deepEqual([player.solo, player.step > 0, solo.main?.moves.length === 18], [1, true, false]); }
    await one.page.context().close(); forgive(person);
  }
});

test("back home after a game, the key to play is really seen, and can be pressed", async () => {
  for (const [person, view] of [["seen", undefined], ["seenwide", desk]]) {
    const one = await open(`person=${person}`, view);
    for (let i = 0; i < 4; i++) {
      await one.press("#go");
      await one.until(() => document.body.dataset.screen === "play" && omok.table.may);
      await one.press("#play .back");
      await one.until(() => {
        const key = document.getElementById("go"), box = key?.getBoundingClientRect();
        if (document.body.dataset.screen !== "home" || !box?.width) return false;
        let clear = 1;
        for (let each = key; each; each = each.parentElement) clear *= Number(getComputedStyle(each).opacity);
        return clear > 0.99 && key.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      });
    }
    await one.page.context().close();
  }
});

test("the keys of a sheet are no layers of their own", async () => {
  const one = await open("person=layer", desk);
  const mixed = await one.frame.evaluate(() => { omok.lists.choose(); return [...document.querySelectorAll("#sheet *")].flatMap((each) => [each, "::before", "::after"].map((part, i) => getComputedStyle(each, i ? part : undefined).mixBlendMode)).filter((mode) => mode !== "normal").length; });
  assert.equal(mixed, 0);
  await one.page.context().close();
});

test("a guest who closed the page and opens the link again sits down within seconds and goes on", async () => {
  await host.run("open", {}, "ola"); await host.run("set", { knows: true }, "ola");
  const one = await open("person=ola");
  await one.press(".card:has-text('Play a friend')");
  await one.press("button:has-text('Invite by a link')");
  await one.until(() => document.querySelector("#after:not([hidden]) .big"));
  await one.press("#after .big");
  await one.page.waitForTimeout(200);
  const room = new URL(await one.page.evaluate(() => navigator.clipboard.readText())).searchParams.get("room"), two = await open(`room=${room}`);
  await one.until(() => omok.playing.now?.state === "playing");
  const first = await one.frame.evaluate(() => omok.playing.now.turn === omok.playing.you) ? one : two;
  await first.put(7, 7);
  await one.until(() => omok.playing.now.moves.length === 2);
  await two.page.context().close();
  const again = await open(`room=${room}`), from = Date.now();
  await again.until(() => omok.playing.now?.state === "playing" && [...document.querySelectorAll("button")].some((each) => each.textContent.includes(omok.say("table.sit")) && each.offsetParent));
  assert.ok(Date.now() - from < 8000);
  await again.frame.evaluate(() => [...document.querySelectorAll("button")].find((each) => each.textContent.includes(omok.say("table.sit")) && each.offsetParent).click());
  await again.until(() => omok.playing.you >= 0);
  const second = await one.frame.evaluate(() => omok.playing.now.turn === omok.playing.you) ? one : again;
  await second.put(8, 8);
  for (const each of [one, again]) await each.until(() => omok.playing.now.moves.length === 4);
  await one.page.context().close(); await again.page.context().close();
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
  // Whoever looked at the end of a game finds everything as it was when they open it again.
  await one.page.waitForTimeout(700); await one.page.goto(`${host.address}?language=en&person=ada`);
  await one.until(() => document.querySelectorAll("#home .card").length >= 5);
  assert.ok(await one.frame.evaluate(() => Array.isArray(omok.settings.saw) && omok.settings.saw.length === 1));
  await one.page.context().close(); await two.page.context().close();
});

/** Everything there from the start, as for someone who knows the game. */
async function knowing(person) { await host.run("open", {}, person); await host.run("set", { knows: true }, person); return open(`person=${person}`); }

test("a lesson, a problem and a way that doesn't hold; what is solved is kept", async () => {
  const one = await knowing("kai");
  await one.frame.evaluate(() => omok.book.lesson(11, 0));
  for (let stage = 0; stage < 3; stage++) {
    await one.until((at) => omok.playing === omok.book && omok.book.stage === at && omok.table.may, stage);
    const wrong = await one.frame.evaluate(() => { const { goals, game } = omok.book; for (let p = 0; p < 225; p++) if (!game.board[p] && !goals.includes(p)) return p; });
    await one.put(wrong % 15, Math.floor(wrong / 15));
    await one.until(() => omok.book.missed === 1 && omok.table.may);
    const right = await one.frame.evaluate(() => omok.book.goals[0]);
    await one.put(right % 15, Math.floor(right / 15));
    await one.until(() => !document.getElementById("after").hidden);
    if (stage < 2) await one.press("#after .big");
  }
  await one.page.waitForTimeout(300);
  assert.deepEqual((await host.run("done", {}, "kai")).output.lesson, [11]);
  await one.frame.evaluate(() => omok.book.open("h", 30));
  await one.until(() => omok.book.kind === "h" && omok.table.may);
  const { bad, good } = await one.frame.evaluate(() => { const { sight, problem, me } = omok.book; for (let p = 0; p < 225; p++) if (!sight.board[p] && !problem.holds.includes(p) && sight.may(p, me)) return { bad: p, good: problem.holds[0] }; });
  await one.put(bad % 15, Math.floor(bad / 15));
  await one.until(() => omok.book.stuck === 1 && omok.table.may && omok.table.board.stones.size === omok.book.game.moves.length);
  await one.put(good % 15, Math.floor(good / 15));
  await one.until(() => !document.getElementById("after").hidden);
  await one.page.waitForTimeout(300);
  assert.deepEqual((await host.run("done", {}, "kai")).output.problem, [430]);
  await one.page.context().close();
});

test("two at one screen: to the end, gone over, and kept", async () => {
  const one = await knowing("lee");
  await one.frame.evaluate(() => omok.pair.begin());
  for (const [x, y] of [[7, 7], [7, 8], [8, 7], [8, 8], [9, 7], [9, 8], [10, 7], [10, 8]]) {
    const before = await one.moves();
    await one.put(x, y);
    await one.until((many) => omok.pair.game.moves.length === many + 1 && omok.table.may, before);
  }
  await one.press("#undo");
  await one.until(() => omok.pair.game.moves.length === 7 && omok.table.board.stones.size === 7);
  await one.put(10, 8);
  await one.until(() => omok.pair.game.moves.length === 8 && omok.table.may);
  await one.put(11, 7);
  await one.until(() => !document.getElementById("after").hidden);
  await one.page.waitForTimeout(700); // a press meant for the board does not take a key of the panel
  await one.frame.evaluate(() => document.querySelector("#after .side .chip").click());
  await one.until(() => document.querySelector("#after .curve") && omok.playing.game.reviewed);
  const { games } = (await host.run("games", {}, "lee")).output;
  assert.equal(games[0].kind, "pair");
  await one.page.context().close();
});

test("a hint makes it practice, and an opening isn't taken back", async () => {
  const one = await knowing("noa");
  await one.frame.evaluate(() => omok.start("chosen", { id: omok.letters(), chosen: true, step: 9, mine: 1, renju: true, moves: [112, 97, 98], base: 3 }, { fresh: true }));
  await one.until(() => omok.solo?.game.moves.length === 4 && omok.table.may);
  await one.press("#advice"); // the first time it only tells what it costs
  await one.page.waitForTimeout(300);
  assert.equal(await one.frame.evaluate(() => !!omok.solo.saved.undone), false);
  await one.press("#advice");
  await one.until(() => omok.solo.saved.undone && omok.table.board.marks.dots?.length > 0);
  await one.put(3, 3);
  await one.until(() => omok.solo.game.moves.length === 6 && omok.table.may);
  for (let i = 0; i < 3; i++) await one.frame.evaluate(() => { const key = document.getElementById("undo"); if (!key.disabled) key.click(); });
  await one.page.waitForTimeout(500);
  assert.ok(await one.moves() >= 3);
  await one.page.context().close();
});

test("two who look for someone now meet, and what isn't theirs can be watched", async () => {
  const one = await knowing("ola"), two = await knowing("per");
  await one.frame.evaluate(() => omok.friends.quick({ renju: false, clock: 0 }));
  await one.page.waitForTimeout(500);
  await two.frame.evaluate(() => omok.friends.quick({ renju: false, clock: 0 }));
  for (const each of [one, two]) await each.until(() => omok.friends.you >= 0 && omok.friends.now?.seats?.every?.(Boolean) !== false && omok.friends.game);
  await one.page.context().close(); await two.page.context().close();
});

test("sound begins with the first press, is held within bounds, and stays off once it is turned off", async () => {
  const one = await knowing("rae"), files = [], names = () => [...new Set(files.map((url) => url.split("/").at(-1)))].sort();
  one.page.on("request", (request) => { if (request.url().endsWith(".mp3")) files.push(request.url()); });
  // What a test runs in the page counts as a press to the browser, and here only a real one may.
  await one.page.addInitScript(() => Object.defineProperty(navigator, "userActivation", { value: { isActive: false } }));
  await one.page.reload(); await one.until(() => document.querySelector("#home .card"));
  await one.page.waitForTimeout(500);
  assert.deepEqual(files, [], "nothing is fetched before the first press");
  await one.frame.evaluate(() => { globalThis.played = new Set(); const { play } = HTMLMediaElement.prototype; HTMLMediaElement.prototype.play = function () { played.add(this); return play.call(this); }; });
  await one.page.touchscreen.tap(150, 60);
  await one.page.waitForTimeout(1500);
  assert.deepEqual(names(), ["effects.mp3", "room.mp3"]);
  await one.frame.evaluate(() => { globalThis.room = [...played].filter((each) => each.src.endsWith("room.mp3")); omok.set({ music: false }); });
  await one.page.waitForTimeout(1200);
  assert.ok(await one.frame.evaluate(() => room.length > 0 && room.every((each) => each.paused)));
  await one.press("button.sound >> visible=true");
  await one.until(() => omok.settings.sound === false);
  await one.page.waitForTimeout(800);
  files.length = 0;
  await one.page.reload(); await one.until(() => document.querySelector("#home .card"));
  await one.page.touchscreen.tap(150, 60);
  await one.page.waitForTimeout(1200);
  assert.deepEqual(files, [], "turned off is remembered");
  await one.page.context().close();
});

test("the first screen opens in every language", { timeout: 120000 }, async () => {
  const files = readdirSync(new URL("../ui/locales/", import.meta.url));
  await Promise.all(Array.from({ length: 4 }, async (_, i) => {
    const page = await browser.newPage();
    page.on("pageerror", (error) => bad.push(`a language: ${error.message}`));
    for (const file of files.filter((_, k) => k % 4 === i)) {
      const language = file.replace(".json", ""), words = JSON.parse(readFileSync(new URL(`../ui/locales/${file}`, import.meta.url), "utf8"));
      await page.goto(`${host.address}?person=ola&language=${language}`);
      await page.frames()[1].waitForFunction((play) => document.getElementById("home")?.innerText.includes(play), words.play, { timeout: 15000 }).catch(() => assert.fail(`${language} doesn't open`));
    }
    await page.close();
  }));
});

test("on every size each point of the board takes a press, and the word of a win stands before it", { timeout: 120000 }, async () => {
  for (const [person, width, height, touch] of [["mia", 1920, 1080, false], ["ned", 1366, 768, false], ["oda", 390, 844, true], ["pia", 844, 390, true]]) {
    const one = await open(`person=${person}`, { viewport: { width, height }, touch });
    await one.frame.evaluate(() => void omok.start("chosen", { id: omok.letters(), chosen: true, step: 5, mine: 1, renju: false, moves: [112, 97, 113, 98, 114, 3, 115, 30] }));
    await one.until(() => omok.table.may && !document.body.classList.contains("arriving") && !document.getElementById("stage").getAnimations().length);
    assert.deepEqual(await one.frame.evaluate(() => {
      const { board } = omok.table, box = board.canvas.getBoundingClientRect();
      return Array.from({ length: 225 }, (_, point) => point).filter((point) => { const [x, y] = board.place(point); return document.elementFromPoint(box.left + 34 + x, box.top + 34 + y) !== board.canvas; });
    }), [], `${width} wide`);
    await one.frame.evaluate(() => void omok.solo.place(116));
    await one.until(() => { // told while it lies on the board
      const plate = document.getElementById("words").firstElementChild; if (document.getElementById("words").dataset.tone !== "cheer") return false;
      const now = plate.getAnimations().find((each) => each.playState === "running"); if (!now || now.currentTime < 400) return false;
      const box = plate.getBoundingClientRect(), over = document.getElementById("stage").getBoundingClientRect(), were = [plate.style.pointerEvents, plate.parentElement.style.pointerEvents];
      plate.style.pointerEvents = plate.parentElement.style.pointerEvents = "auto";
      const top = plate.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      [plate.style.pointerEvents, plate.parentElement.style.pointerEvents] = were;
      return top && box.top >= over.top - 2 && box.bottom <= over.bottom + 2 && box.left >= over.left && box.right <= over.right;
    });
    await one.page.context().close();
  }
});

test("the day's problem: solved while cut off, on a clock a day ahead, it is kept once the server is back", async () => {
  const { byFours, Sight } = await import("../ui/engine.js"), { read } = await import("./puzzles.mjs");
  const one = await open("person=ren");
  const there = (await host.run("open", {}, "ren")).output.day.day; // the server's day: the device's own may be another one already
  const later = (day) => { const now = Date.now, [y, m, d] = new Date((day + 4) * 86400000).toISOString().slice(0, 10).split("-"), off = new Date(+y, m - 1, +d, 12).getTime() - now(); Date.now = () => now() + off; const Then = Date; globalThis.Date = class extends Then { constructor(...given) { super(...(given.length ? given : [Date.now()])); } static now() { return Then.now(); } }; };
  await one.frame.evaluate(later, there + 1);
  await one.frame.evaluate(() => void omok.days.open("today"));
  await one.until((day) => omok.state.day.day === day + 1 && omok.playing === omok.days && omok.table.may, there);
  const moves = read(await one.frame.evaluate(() => omok.state.day.moves));
  const way = byFours(new Sight({ renju: false, moves }), moves.length % 2 ? 2 : 1, 8, { left: 60000 }).filter((_, i) => i % 2 === 0);
  await one.page.context().setOffline(true);
  for (const point of way) { await one.until(() => omok.table.may); await one.frame.evaluate((at) => void omok.days.place(at), point); }
  await one.until(() => document.body.classList.contains("ended"));
  assert.equal(await one.frame.evaluate(() => omok.solves.length), 1);
  await one.page.context().setOffline(false);
  await one.until(() => omok.solves.length === 0 && !omok.cut);
  const kept = await host.run("open", { today: there + 1 }, "ren");
  assert.equal((kept.output ?? kept).day.solved, true);
  for (let i = bad.length; i--;) if (bad[i].startsWith("person=ren: TypeError: Failed to fetch") && !bad[i].includes("/ui/")) bad.splice(i, 1); // the page around the app, which was cut off with it
  await one.page.context().close();
});

test("stones put down only to see leave the game as it is, and give way when the other plays", async () => {
  const one = await knowing("una"), two = await knowing("vic");
  const tries = (who) => who.frame.evaluate(() => { omok.pressKeys.more.press(); [...document.querySelectorAll("#sheet button")].find((each) => each.textContent === omok.say("try")).click(); });
  await one.frame.evaluate(() => void omok.start("chosen", { id: omok.letters(), chosen: true, step: 6, mine: 1, renju: false, moves: [112, 113] }, { fresh: true }));
  await one.until(() => omok.playing?.game?.moves.length === 2 && omok.table.may && omok.pressKeys.more);
  await tries(one);
  assert.deepEqual(await one.frame.evaluate(() => { const { table, trying } = omok; for (const point of [98, 97, 84, 83]) { table.aim(point); table.put(); } table.aim(112); const taken = table.aimPoint; omok.pressKeys.undo.press(); return [trying.on, trying.game.moves, taken, omok.playing.game.moves, table.board.marks.after.points]; }),
    [true, [112, 113, 98, 97, 84], -1, [112, 113], [98, 97, 84]]);
  assert.deepEqual(await one.frame.evaluate(() => { omok.pressKeys.tried.press(); return [omok.trying.on, omok.table.board.marks.after, omok.playing.game.moves.length, omok.table.may, !!omok.pressKeys.more, omok.playing.saved.undone ?? false]; }), [false, null, 2, true, true, false]);
  await tries(one); // left for the first screen while at it, the game is there as it was
  await one.frame.evaluate(() => { omok.table.aim(98); omok.table.put(); void omok.home(); });
  await one.until(() => document.body.dataset.screen === "home" && !omok.trying.on);
  assert.equal(await one.frame.evaluate(() => omok.playing?.game?.moves.length ?? 2), 2);
  await one.frame.evaluate(() => omok.friends.quick({ renju: false, clock: 0 }));
  await one.page.waitForTimeout(500);
  await two.frame.evaluate(() => omok.friends.quick({ renju: false, clock: 0 }));
  for (const each of [one, two]) await each.until(() => omok.friends.now?.state === "playing");
  const first = await one.frame.evaluate(() => omok.friends.now.turn === omok.friends.you) ? one : two, second = first === one ? two : one;
  await tries(second); // while the other thinks
  await second.frame.evaluate(() => { for (const point of [80, 81]) { omok.table.aim(point); omok.table.put(); } });
  assert.deepEqual(await second.frame.evaluate(() => [omok.trying.on, omok.friends.now.moves]), [true, ""]);
  await first.until(() => omok.table.may);
  await first.frame.evaluate(() => { omok.table.aim(112); omok.table.put(); });
  await second.until(() => !omok.trying.on && omok.friends.game.moves.length === 1 && omok.table.may);
  assert.deepEqual(await second.frame.evaluate(() => { const { marks, stones } = omok.table.board; return [marks.after, [...stones.keys()], omok.table.only]; }), [null, [112], true]);
  await second.frame.evaluate(() => { omok.table.aim(113); omok.table.put(); });
  await first.until(() => omok.friends.game.moves.length === 2);
  await one.page.context().close(); await two.page.context().close();
});

test("nothing went wrong in any of them", () => assert.deepEqual(bad, []));
