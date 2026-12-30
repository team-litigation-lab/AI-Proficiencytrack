// A trainee goes through the course in a browser: each day's lesson, Practice Lab and Knowledge Check as separate pages, the scorecards, a phone, a trainer. On a computer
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
  s.writeHead(r.status, { ...Object.fromEntries(r.headers), ...(r.headers.getSetCookie().length ? { "set-cookie": r.headers.getSetCookie() } : {}) }); s.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => server.listen(0, r));
const base = "http://localhost:" + server.address().port, browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// the page's fonts, from npm, so the test measures the real ones without the network
const font = (name, pkg, w) => `@font-face{font-family:'${name}';font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`).toString("base64")}) format('woff2')}`;
const FONTS = [["League Spartan", "league-spartan", [600, 700, 800]], ["Plus Jakarta Sans", "plus-jakarta-sans", [600, 700, 800]], ["Merriweather", "merriweather", [700]]].flatMap(([n, p, ws]) => ws.map((w) => font(n, p, w))).join("");
const errors = [], small = [];
const open = async (who, viewport) => {
  const c = await browser.newContext({ viewport }); await c.route(/fonts\.googleapis/, (r) => r.fulfill({ contentType: "text/css", headers: { "Access-Control-Allow-Origin": "*" }, body: FONTS })); await c.route(/fonts\.gstatic/, (r) => r.abort());
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.addInitScript(() => { window.HASH = (n) => { const i = COURSE.days.findIndex((d) => n <= d.checks.to), d = COURSE.days[i]; return `#day${i + 1}-${n > d.to ? `check-${n - d.checks.from + 1}` : n - d.from + 1}`; }; }); await p.goto(base + "/?ticket=" + ticket(who)); await p.waitForSelector(".day"); await p.evaluate(() => document.fonts.ready); return p;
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
      if (/practice|rubric/.test(COURSE.slides[n - 1].kind)) continue;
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
  if (shots) for (const [id, name] of [["knows", "table"], ["whywrong", "cards"], ["recap1", "recap"], ["m2", "day"], ["goals3", "goals"], ["weakstrong", "pair"], ["close", "close"], ["accounts", "dense"]]) { await p.evaluate((id) => { location.hash = HASH(COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await p.waitForTimeout(250); await shot(p, `${name}-${at}`); }
  // every Practice Lab, and the pages round them
  for (let d = 1; d <= 10; d++) { await p.evaluate((d) => { location.hash = `#day${d}-practice`; }, d); await p.waitForFunction((d) => document.querySelector(".route b").textContent === "Day " + d && !document.getElementById("lab").hidden, d); await oneScreen(p, `${at} practice ${d}`); assert.ok(await p.$$eval("#lab textarea", (t) => t.length >= 3 && t.every((x) => x.clientHeight >= 40))); if ([1, 4, 10].includes(d)) await shot(p, `lab${d}-${at}`); }
  await p.evaluate(() => { location.hash = "#day1-check"; }); await p.waitForSelector(".kc-start"); await oneScreen(p, at + " check"); await shot(p, "check-" + at);
  await p.click("#to-hub"); assert.equal(await p.locator("#labs .day").count(), 10); await oneScreen(p, at + " labs"); await shot(p, "hub-" + at);
  await p.context().close();
}

// a trainee, start to finish
const p = await open(trainee(), { width: 1366, height: 768 }), total = await p.evaluate(() => COURSE.slides.length);
let checks = 0;
const spans = await p.evaluate(() => COURSE.days);   // (one wrong answer, in Day 1's first try)
const page = (h) => p.waitForFunction((h) => location.hash === h, h);
for (const [i, d] of spans.entries()) {
  const n = i + 1, first = i === 0;
  // the lesson, alone
  await p.locator("#days .day").nth(i).getByRole("button", { name: `Start Day ${n}`, exact: true }).click(); assert.ok(await p.isDisabled("#prev"), "a day starts at its own first slide");
  for (let s = 1; s <= d.to - d.from + 1; s++) { await page(`#day${n}-${s}`); assert.equal(await p.textContent("#badge"), `Slide ${s} of ${d.to - d.from + 1}`); assert.equal(await p.locator("#slide .opt").count(), 0, "no question inside a lesson"); if (d.from + s - 1 === d.to) { await p.keyboard.press("ArrowRight"); assert.match(await p.textContent("#next"), /Practice Lab/); if (first) await shot(p, "lesson-end"); } await p.click("#next"); }
  // its Practice Lab
  await page(`#day${n}-practice`); assert.match(await p.textContent("#lab h1"), new RegExp(d.practice.slice(0, 8))); const boxes = p.locator("#lab textarea");
  if (first) { await p.click("#hand"); assert.match(await p.textContent("#lab-note"), /step 1 first/); }
  for (let k = 0; k < await boxes.count(); k++) await boxes.nth(k).fill(`Day ${n}, answer ${k + 1}`);
  if (first) await shot(p, "lab-filled"); await p.click("#hand"); await p.waitForFunction(() => /^Handed in/.test(document.getElementById("lab-note").textContent)); if (first) await shot(p, "lab-sent"); await p.click("#lab .gold");
  // its Knowledge Check
  await page(`#day${n}-check`); await p.click(".kc-start .gold");
  for (let q = 1, all = d.checks.to - d.checks.from + 1; q <= all; q++) {
    await page(`#day${n}-check-${q}`); assert.equal(await p.textContent("#badge"), `Question ${q} of ${all}`); assert.ok(await p.isDisabled("#next"), "answer first");
    checks++; if (checks === 1) await shot(p, "ask"); const key = await p.evaluate((x) => COURSE.slides[x - 1].key, d.checks.from + q - 1), pick = checks === 1 ? (key === "A" ? "B" : "A") : key;
    assert.equal(await p.locator("#slide .answer").isVisible(), false, "the answer is hidden until one is chosen");
    if (checks % 2) await p.locator("#slide .opt").nth("ABCD".indexOf(pick)).click(); else await p.keyboard.press(pick);
    assert.equal(await p.locator("#slide .answer").isVisible(), true); assert.match(await p.textContent("#note"), /^(Correct|You chose)/); if (checks === 1) { await p.waitForTimeout(200); await shot(p, "answered"); }
    await p.click("#next");
  }
  await page(`#day${n}-check`); await p.waitForSelector(".kc-done"); assert.match(await p.textContent(".kc-score"), first ? /67%.*Not passed yet/ : /100%.*Passed/);
  if (first) { await shot(p, "result"); await oneScreen(p, "result"); await p.setViewportSize({ width: 1898, height: 901 }); await p.waitForTimeout(150); await shot(p, "result-big"); await p.setViewportSize({ width: 1366, height: 768 }); }
  if (n === 2) { await p.goBack(); assert.equal(await p.evaluate(() => location.hash), "#day2-practice", "Back goes back one page"); await p.goForward(); await page("#day2-check"); }
  await p.waitForFunction(() => { const k = document.querySelector(".kc"), w = Math.min(...[...k.querySelectorAll("li p")].map((e) => parseFloat(getComputedStyle(e).fontSize))); return k.scrollHeight <= k.clientHeight + 1 && w >= 15; }, null, { timeout: 5000 }); /* the result fits, in big words */ if (n === 10) await shot(p, "result10");
  assert.equal(await p.locator(`#check [data-go^="day${n + 1}"]`).count(), 0, "a day never leads into the next one"); await p.click("#check .bar .gold"); assert.ok(await p.isVisible("#home"));
}
assert.equal(checks, 33);
await p.waitForFunction(() => document.querySelectorAll("#days .day.done").length === 9, null, { timeout: 9000 }); await shot(p, "finished"); await oneScreen(p, "finished"); await p.click("#to-hub"); assert.equal(await p.locator("#labs .st", { hasText: "Handed in" }).count(), 10); await p.click("#to-home");
await p.click(".day [data-map]"); assert.equal(await p.locator("#map-l li").count(), 19); await shot(p, "map"); await p.locator("#map-l button").nth(3).click(); assert.equal(await p.evaluate(() => location.hash), "#day1-4");
await p.click("#map-b"); assert.equal(await p.isVisible("#map-d"), false, "the Slide Map is this day's only"); await p.click("#map-x");

// the scorecard: the trainee's own, then a trainer scores and comments, then the trainee sees both; and the checks again
await p.click("#to-score"); await p.waitForSelector(".lsc-mine .lsc-card"); assert.match(await p.textContent("#score"), /My Scorecard/); assert.match(await p.textContent("#score .lsc-sheet"), /67%.*100%/s); assert.equal(await p.locator("#score .marks").count(), 0); await shot(p, "score-mine"); await oneScreen(p, "scorecard");
await open(trainee({ u: "8", full: "Ben Santos", batch: "B110226" }), { width: 1366, height: 768 }); 
const t = await open(trainer, { width: 1366, height: 768 }); await t.click("#to-score"); await t.waitForSelector(".marks"); assert.equal(await t.locator(".lsc-sheet tbody tr").count(), 2); await shot(t, "score-trainer");
await t.selectOption(".lsc-pick select >> nth=0", "B110226"); assert.equal(await t.locator(".lsc-sheet tbody tr").count(), 1); await t.selectOption(".lsc-pick select >> nth=0", "");
await t.locator(".lsc-sheet tbody tr", { hasText: "Ana" }).click();
for (let n = 1; n <= 9; n++) await t.fill(`.marks input[name="${n}"]`, n === 2 ? "9" : "13.5"); await t.fill('.marks input[name="10"]', "88"); await t.locator(".marks .see").first().click(); assert.match(await t.textContent("#map-l"), /Day 1, answer 1/); await shot(t, "read-work"); await t.click("#map-x"); await t.click(".marks .go button"); await t.waitForSelector(".marks small.ok");
assert.equal(await t.inputValue('.marks input[name="10"]'), "88"); assert.match(await t.textContent(".lsc-card"), /Needs work/);
const fb = t.locator('.lsc-fb[data-k="1|Knowledge Checks"]'); await fb.locator("textarea").fill("Slow down on question one."); await fb.locator("button").click(); await fb.getByText("Saved ✓").waitFor();
await t.locator(".marks").scrollIntoViewIfNeeded(); await shot(t, "score-marks"); await t.locator(".lsc-card").evaluate((e) => e.scrollIntoView()); await shot(t, "score-card");
const [file] = await Promise.all([t.waitForEvent("download"), t.getByRole("button", { name: "⬇ Download" }).click()]); assert.match(fs.readFileSync(await file.path(), "utf8"), /"Ana Cruz","B100926"/);
await p.click("#to-home"); await p.click("#to-score"); await p.getByText("Slow down on question one.").waitFor(); assert.match(await p.textContent("#score"), /13.5 of 15 points, from Coach/);
await p.locator("#to-hub").click(); await p.locator("#labs .day button").first().click(); assert.match(await p.textContent("#lab"), /Score 13.5 \/ 15/); assert.equal(await p.inputValue("#lab textarea"), "Day 1, answer 1");
await p.locator("#route button").nth(2).click(); await p.click("#again"); await page("#day1-check-1"); assert.equal(await p.locator("#slide .answer").isVisible(), false);
for (let q = 0; q < 3; q++) { await p.keyboard.press(await p.evaluate((x) => COURSE.slides[x - 1].key, spans[0].checks.from + q)); await p.click("#next"); } await p.waitForSelector(".kc-score.ok"); await p.waitForFunction(() => /Day 1 is finished/.test(document.getElementById("check").textContent)); assert.equal(await p.locator("#again").count(), 0, "nothing left to better");
await p.click("#to-score"); await p.waitForFunction(() => /95%/.test(document.querySelector("#score .lsc-sheet")?.textContent || "")); assert.match(await p.textContent("#score"), /Best score of 2 finished tries/);

const back = await open(trainee(), { width: 390, height: 844 }); await shot(back, "phone-home"); await back.click("#to-score"); await back.waitForSelector(".lsc-mine .lsc-card"); await shot(back, "phone-score"); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the scorecard fits a phone's width");
for (const h of ["day1-practice", "day1-check", "practice"]) { await back.evaluate((h) => { location.hash = h; }, h); await back.waitForTimeout(200); await shot(back, "phone-" + h); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + " fits a phone's width"); }
await back.click("#to-home"); await back.click(".day button");
const ids = await back.evaluate(() => COURSE.slides.filter((s) => !/practice|rubric/.test(s.kind)).map((s) => s.id)), show = ["whywrong", "knows", "q1", "chain", "m2", "weakstrong", "fluency"];
for (const id of ids) { await back.evaluate((id) => { location.hash = HASH(COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await back.waitForTimeout(show.includes(id) ? 600 : 15); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (() => { const b = document.getElementById("slide"), r = b.getBoundingClientRect().right; return [...b.shadowRoot.querySelectorAll("#s p, #s h2, #s h3, #s li, #s td")].every((e) => !e.offsetWidth || e.closest(".side") || e.getBoundingClientRect().right <= r + 1); })()), id + " fits a phone's width"); if (show.includes(id)) await shot(back, "phone-" + id); }
assert.deepEqual(errors, []); await browser.close(); server.close();
console.log(`Browser test passed: ${total} slides at ${SIZES.length} window sizes, ${checks} knowledge checks.\nSmallest words on a slide (px):\n` + small.join("\n"));
