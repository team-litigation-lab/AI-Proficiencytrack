// A trainee goes through the course in a browser: the dashboard, every slide, every check, back later, a phone, a trainer. On a computer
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
  const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(base + "/?ticket=" + ticket(who)); await p.waitForSelector(".day"); await p.evaluate(() => document.fonts.ready); return p;
};
const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png` });
const oneScreen = async (p, what) => assert.ok(await p.evaluate(() => { const e = document.documentElement, f = document.querySelector(".foot").getBoundingClientRect(); return e.scrollHeight <= innerHeight && e.scrollWidth <= innerWidth && f.bottom <= innerHeight + 1; }), what + ": one screen");
const SIZES = [[1366, 768], [1920, 1080], [1280, 720], [1440, 900], [1898, 901]];

for (const [width, height] of SIZES) {
  const p = await open(trainer, { width, height }), at = `${width}x${height}`; await oneScreen(p, at + " dashboard");
  assert.deepEqual(await p.$$eval(".day", (ds) => ds.filter((d) => d.scrollHeight > d.clientHeight + 1 || [...d.querySelectorAll(".bd, .hd, button")].some((e) => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 1)).map((d) => d.innerText.slice(0, 40))), [], at + ": every card shows all its words");
  await shot(p, "home-" + at);
  await p.click(".day button"); await p.evaluate(() => document.fonts.ready);
  const bad = await p.evaluate(async () => {
    const out = [], box = document.getElementById("slide"), s = box.shadowRoot.getElementById("s"), k = () => s.getBoundingClientRect().height / 1080;
    await Promise.all([600, 700, 800].map((w) => document.fonts.load(w + " 20px 'League Spartan'")));
    for (let n = 1; n <= COURSE.slides.length; n++) {
      location.hash = "#" + n; await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => requestAnimationFrame(r));
      const f = s.querySelector(".fit"), b = box.getBoundingClientRect(), id = COURSE.slides[n - 1].id;
      if (f) { const m = f.parentElement.getBoundingClientRect(), r = f.getBoundingClientRect(); if (r.height > m.height + 2) out.push(id + " too tall"); }
      for (const e of s.querySelectorAll("h1,h2,p,li,td,th")) { const r = e.getBoundingClientRect(); if (r.bottom > b.bottom + 1 || r.right > b.right + 1 || r.top < b.top - 1) { out.push(id + " cut off: " + e.textContent.slice(0, 30)); break; } }
      if (f) { const px = Math.min(...[...f.querySelectorAll("p,li,td")].map((e) => parseFloat(getComputedStyle(e).fontSize))) * f.style.zoom * k(); out.push([+px.toFixed(1), id]); }
    }
    return out;
  });
  assert.deepEqual(bad.filter((x) => typeof x === "string"), [], at); small.push([at, ...bad.filter(Array.isArray).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x.join(" "))].join(", ")); await oneScreen(p, at + " lesson");
  if (shots) for (const [id, name] of [["cover", "cover"], ["knows", "table"], ["whywrong", "cards"], ["pm1", "practice"], ["recap1", "recap"], ["m2", "day"], ["goals3", "goals"], ["weakstrong", "pair"], ["close", "close"], ["accounts", "dense"]]) { await p.evaluate((id) => { location.hash = "#" + (COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await p.waitForTimeout(250); await shot(p, `${name}-${at}`); }
  await p.context().close();
}

// a trainee, start to finish
const p = await open(trainee(), { width: 1366, height: 768 }), total = await p.evaluate(() => COURSE.slides.length);
await p.click("#re-go"); let checks = 0;
for (let n = 1; n <= total; n++) {
  await p.waitForFunction((n) => location.hash === "#" + n, n);
  if (await p.evaluate((n) => COURSE.slides[n - 1].kind === "quiz", n)) {
    checks++; if (checks === 1) await shot(p, "ask");
    assert.equal(await p.locator("#slide .answer").isVisible(), false, "the answer is hidden until one is chosen");
    if (checks % 2) await p.locator("#slide .opt").nth(n % 4).click(); else await p.keyboard.press("ABCD"[n % 4]);
    assert.equal(await p.locator("#slide .answer").isVisible(), true); assert.match(await p.textContent("#note"), /^(Correct|You chose)/); if (checks === 1) { await p.waitForTimeout(200); await shot(p, "answered"); }
  }
  if (n < total) await p.click("#next");
}
assert.equal(checks, 33); assert.ok(await p.isDisabled("#next")); await p.click("#to-home");
await p.waitForFunction(() => document.querySelectorAll(".day.done").length === 10, null, { timeout: 9000 }); assert.match(await p.textContent("#stats"), /100%Program complete10\/10/); await shot(p, "finished"); await oneScreen(p, "finished");
await p.click(".day [data-map]"); assert.equal(await p.locator("#map-l li").count(), 22); await shot(p, "map"); await p.locator("#map-l button").nth(3).click(); assert.equal(await p.evaluate(() => location.hash), "#4");
await p.waitForTimeout(4500);

const back = await open(trainee(), { width: 390, height: 844 }); assert.match(await back.textContent("#re-t"), /Left Off/); await shot(back, "phone-home"); await back.click("#re-go"); assert.equal(await back.evaluate(() => location.hash), "#4", "opens where they stopped");
const ids = await back.evaluate(() => COURSE.slides.map((s) => s.id)), show = ["whywrong", "knows", "q1", "pm2", "chain", "m2", "weakstrong", "fluency"];
for (const id of ids) { await back.evaluate((id) => { location.hash = "#" + (COURSE.slides.findIndex((s) => s.id === id) + 1); }, id); await back.waitForTimeout(show.includes(id) ? 600 : 15); assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (() => { const b = document.getElementById("slide"), r = b.getBoundingClientRect().right; return [...b.shadowRoot.querySelectorAll("#s p, #s h2, #s h3, #s li, #s td")].every((e) => !e.offsetWidth || e.closest(".side") || e.getBoundingClientRect().right <= r + 1); })()), id + " fits a phone's width"); if (show.includes(id)) await shot(back, "phone-" + id); }
assert.deepEqual(errors, []); await browser.close(); server.close();
console.log(`Browser test passed: ${total} slides at ${SIZES.length} window sizes, ${checks} knowledge checks.\nSmallest words on a slide (px):\n` + small.join("\n"));
