// A trainee goes through the course in a browser: each day as its own set, every slide, every check, the scorecards, a phone, a trainer. On a computer
// everything fits one screen at every size below, and no slide's words run out of it.   node test/browser.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { chromium } from "playwright";
import worker from "../worker/index.js";
import { makeEnv, ticket, trainee, trainer } from "./env.mjs";
const env = makeEnv(), shots = process.env.SHOTS;
const server = http.createServer(async (q, s) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const r = await worker.fetch(new Request("http://localhost:" + server.address().port + q.url, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => k !== "host")), body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => server.listen(0, r));
const base = "http://localhost:" + server.address().port, browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// the page's fonts, from npm, so the test measures the real ones without the network
const font = (name, pkg, w) => `@font-face{font-family:'${name}';font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`).toString("base64")}) format('woff2')}`;
const FONTS = [["League Spartan", "league-spartan", [600, 700, 800]], ["Plus Jakarta Sans", "plus-jakarta-sans", [600, 700, 800]], ["Merriweather", "merriweather", [700]]].flatMap(([n, p, ws]) => ws.map((w) => font(n, p, w))).join("");
const errors = [], small = [];
const open = async (who, viewport) => {
  const c = await browser.newContext({ viewport }); await c.route(/fonts\.googleapis/, (r) => r.fulfill({ contentType: "text/css", headers: { "Access-Control-Allow-Origin": "*" }, body: FONTS })); await c.route(/fonts\.gstatic/, (r) => r.abort());
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.addInitScript(() => { window.HASH = (n) => { const i = COURSE.days.findIndex((d) => n <= d.to); return `#day${i + 1}-${n - COURSE.days[i].from + 1}`; }; }); await p.goto(base + "/?ticket=" + ticket(who)); await p.waitForSelector(".day"); await p.evaluate(() => document.fonts.ready); return p;
};
const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png` });
const oneScreen = async (p, what) => assert.ok(await p.evaluate(() => { const e = document.documentElement, f = document.querySelector(".foot").getBoundingClientRect(); return e.scrollHeight <= innerHeight && e.scrollWidth <= innerWidth && f.bottom <= innerHeight + 1; }), what + ": one screen");
const SIZES = process.env.QUICK ? [[1366, 768]] : [[1366, 768], [1920, 1080], [1280, 720], [1440, 900], [1898, 901]];

for (const [width, height] of SIZES) {
  const p = await open(trainer, { width, height }), at = `${width}x${height}`; await oneScreen(p, at + " dashboard");
  assert.deepEqual(await p.$$eval(".day", (ds) => ds.filter((d) => d.scrollHeight > d.clientHeight + 1 || [...d.querySelectorAll(".bd, .hd, button")].some((e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 1)).map((d) => d.innerText.slice(0, 40))), [], at + ": every card shows all its words");
  await shot(p, "home-" + at);
  await p.click(".day button"); await p.evaluate(() => document.fonts.ready);
  const bad = await p.evaluate(async () => {
    const out = [], box = document.getElementById("slide"), s = box.shadowRoot.getElementById("s"), k = () => s.getBoundingClientRect().height / 1080;
    await Promise.all([600, 700, 800].map((w) => document.fonts.load(w + " 20px 'League Spartan'")));
    for (let n = 1; n <= COURSE.slides.length; n++) {
      location.hash = HASH(n); await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => requestAnimationFrame(r));
      if (s.firstElementChild?.id !== COURSE.slides[n - 1].id) { out.push(COURSE.slides[n - 1].id + " did not open"); continue; }
      const f = s.querySelector(".fit"), b = box.getBoundingClientRect(), id = COURSE.slides[n - 1].id;
      if (f) { const m = f.parentElement.getBoundingClientRect(), r = f.getBoundingClientRect(); if (r.height > m.height + 2) out.push(id + " too tall"); }
      for (const e of s.querySelectorAll("h1,h2,p,li,td,th")) { const r = e.getBoundingClientRect(); if (r.bottom > b.bottom + 1 || r.right > b.right + 1 || r.top < b.top - 1) { out.push(id + " cut off: " + e.textContent.slice(0, 30)); break; } }
      if (f) { const px = Math.min(...[...f.querySelectorAll("p,li,td")].map((e) => parseFloat(getComputedStyle(e).fontSize))) * f.style.zoom * k(); out.push([+px.toFixed(1), id]); }
    }
    return out;
  });
  assert.deepEqual(bad.filter((x) => typeof x === "string"), [], at); small.push([at, ...bad.filter(Array.isArray).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x.join(" "))].join(", ")); await oneScreen(p, at + " lesson");
  if (shots) for (const [id, name] of [["knows", "table"], ["whywrong", "cards"], ["pm1", "practice"], ["recap1", "recap"], ["m2", "day"], ["goals3", "goals"], ["weakstrong", "pair"], ["close", "close"], ["accounts", "dense"]]) { await p.evaluate((id) => { location.hash = HASH(COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await p.waitForTimeout(250); await shot(p, `${name}-${at}`); }
  await p.context().close();
}

// a trainee, start to finish
const p = await open(trainee(), { width: 1366, height: 768 }), total = await p.evaluate(() => COURSE.slides.length);
let checks = 0;
const spans = await p.evaluate(() => COURSE.days);   // (one wrong answer, in Day 1's first try)
for (const [i, d] of spans.entries()) {
  await p.locator(".day").nth(i).getByRole("button", { name: `Start Day ${i + 1}`, exact: true }).click(); assert.ok(await p.isDisabled("#prev"), "a day starts at its own first slide");
  for (let n = d.from; n <= d.to; n++) {
    await p.waitForFunction((h) => location.hash === h, `#day${i + 1}-${n - d.from + 1}`); assert.equal(await p.textContent("#badge"), `Slide ${n - d.from + 1} of ${d.to - d.from + 1}`);
    const key = await p.evaluate((n) => COURSE.slides[n - 1].key, n);
    if (key) {
      checks++; if (checks === 1) await shot(p, "ask"); const pick = checks === 1 ? (key === "A" ? "B" : "A") : key;
      assert.equal(await p.locator("#slide .answer").isVisible(), false, "the answer is hidden until one is chosen");
      if (checks % 2) await p.locator("#slide .opt").nth("ABCD".indexOf(pick)).click(); else await p.keyboard.press(pick);
      assert.equal(await p.locator("#slide .answer").isVisible(), true); assert.match(await p.textContent("#note"), /^(Correct|You chose)/); if (checks === 1) { await p.waitForTimeout(200); await shot(p, "answered"); }
    }
    if (n === d.to) { await p.keyboard.press("ArrowRight"); assert.equal(await p.textContent("#next"), `Finish Day ${i + 1} ✓`); if (!i) await shot(p, "day-end"); }
    await p.click("#next");
  }
  assert.ok(await p.isVisible("#home"), "a day ends at the dashboard");
}
assert.equal(checks, 33);
await p.waitForFunction(() => document.querySelectorAll(".day.done").length === 10, null, { timeout: 9000 }); assert.match(await p.textContent("#stats"), /100%Program complete10\/10/); await shot(p, "finished"); await oneScreen(p, "finished");
await p.click(".day [data-map]"); assert.equal(await p.locator("#map-l li").count(), 21); await shot(p, "map"); await p.locator("#map-l button").nth(3).click(); assert.equal(await p.evaluate(() => location.hash), "#day1-4");
await p.click("#map-b"); assert.equal(await p.isVisible("#map-d"), false, "the Slide Map is this day's only"); await p.click("#map-x");

// the scorecard: the trainee's own, then a trainer scores and comments, then the trainee sees both; and the checks again
await p.click("#to-score"); await p.waitForSelector(".lsc-mine .lsc-card"); assert.match(await p.textContent("#score"), /My Scorecard/); assert.match(await p.textContent("#score .lsc-sheet"), /67%.*100%/s); assert.equal(await p.locator("#score .marks").count(), 0); await shot(p, "score-mine"); await oneScreen(p, "scorecard");
await open(trainee({ u: "8", full: "Ben Santos", batch: "B110226" }), { width: 1366, height: 768 }); 
const t = await open(trainer, { width: 1366, height: 768 }); await t.click("#to-score"); await t.waitForSelector(".marks"); assert.equal(await t.locator(".lsc-sheet tbody tr").count(), 2); await shot(t, "score-trainer");
await t.selectOption(".lsc-pick select >> nth=0", "B110226"); assert.equal(await t.locator(".lsc-sheet tbody tr").count(), 1); await t.selectOption(".lsc-pick select >> nth=0", "");
await t.locator(".lsc-sheet tbody tr", { hasText: "Ana" }).click();
for (let n = 1; n <= 9; n++) await t.fill(`.marks input[name="${n}"]`, n === 2 ? "9" : "13.5"); await t.fill('.marks input[name="10"]', "88"); await t.click(".marks .go button"); await t.waitForSelector(".marks small.ok");
assert.equal(await t.inputValue('.marks input[name="10"]'), "88"); assert.match(await t.textContent(".lsc-card"), /Needs work/);
const fb = t.locator('.lsc-fb[data-k="1|Knowledge Checks"]'); await fb.locator("textarea").fill("Slow down on question one."); await fb.locator("button").click(); await fb.getByText("Saved ✓").waitFor();
await t.locator(".marks").scrollIntoViewIfNeeded(); await shot(t, "score-marks"); await t.locator(".lsc-card").evaluate((e) => e.scrollIntoView()); await shot(t, "score-card");
const [file] = await Promise.all([t.waitForEvent("download"), t.getByRole("button", { name: "⬇ Download" }).click()]); assert.match(fs.readFileSync(await file.path(), "utf8"), /"Ana Cruz","B100926"/);
await p.click("#to-home"); await p.click("#to-score"); await p.getByText("Slow down on question one.").waitFor(); assert.match(await p.textContent("#score"), /13.5 of 15 points, from Coach/);
const q1 = await p.evaluate(() => COURSE.slides.findIndex((s) => s.kind === "quiz") + 1); await p.evaluate((n) => { location.hash = HASH(n); }, q1); await p.click("#again"); assert.equal(await p.locator("#slide .answer").isVisible(), false);
for (let n = q1; n < q1 + 3; n++) { await p.keyboard.press(await p.evaluate((n) => COURSE.slides[n - 1].key, n)); if (n < q1 + 2) await p.click("#next"); } await p.waitForTimeout(500); assert.equal(await p.isVisible("#again"), false, "nothing left to better");
await p.click("#to-score"); await p.waitForFunction(() => /95%/.test(document.querySelector("#score .lsc-sheet")?.textContent || "")); assert.match(await p.textContent("#score"), /Best score of 2 finished tries/);

const back = await open(trainee(), { width: 390, height: 844 }); await shot(back, "phone-home"); await back.click("#to-score"); await back.waitForSelector(".lsc-mine .lsc-card"); await shot(back, "phone-score"); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the scorecard fits a phone's width");
await back.click("#to-home"); await back.click(".day button");
const ids = await back.evaluate(() => COURSE.slides.map((s) => s.id)), show = ["whywrong", "knows", "q1", "pm2", "chain", "m2", "weakstrong", "fluency"];
for (const id of ids) { await back.evaluate((id) => { location.hash = HASH(COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await back.waitForTimeout(show.includes(id) ? 600 : 15); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (() => { const b = document.getElementById("slide"), r = b.getBoundingClientRect().right; return [...b.shadowRoot.querySelectorAll("#s p, #s h2, #s h3, #s li, #s td")].every((e) => !e.offsetWidth || e.closest(".side") || e.getBoundingClientRect().right <= r + 1); })()), id + " fits a phone's width"); if (show.includes(id)) await shot(back, "phone-" + id); }
assert.deepEqual(errors, []); await browser.close(); server.close();
console.log(`Browser test passed: ${total} slides at ${SIZES.length} window sizes, ${checks} knowledge checks.\nSmallest words on a slide (px):\n` + small.join("\n"));
