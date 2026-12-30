// A trainee goes through the course in a browser: every slide, a check, a day finished, back later, a phone, a trainer.   node test/browser.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { chromium } from "playwright";
import worker from "../worker/index.js";
import { makeEnv, ticket } from "./env.mjs";
const env = makeEnv();
const server = http.createServer(async (q, s) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const r = await worker.fetch(new Request("http://localhost:" + server.address().port + q.url, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => k !== "host")), body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
  const h = Object.fromEntries(r.headers); s.writeHead(r.status, h); s.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => server.listen(0, r));
const base = "http://localhost:" + server.address().port, browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const open = async (who, viewport) => { const c = await browser.newContext({ viewport }); await c.route(/googleapis|gstatic/, (r) => r.abort()); const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.goto(base + "/?ticket=" + ticket(who)); await p.waitForFunction(() => /Slide/.test(document.getElementById("count").textContent)); return p; };
const drawn = (p) => p.waitForFunction(() => { const i = document.getElementById("slide"); return i.complete && i.naturalWidth === 1920; });
const ana = { first: "Ana", last: "Cruz", b: "B100926" };
const p = await open(ana, { width: 1366, height: 768 });
assert.equal(await p.textContent("#who"), "Ana Cruz"); assert.ok(!p.url().includes("ticket"));
let checks = 0; const total = await p.evaluate(() => COURSE.slides.length);
for (let n = 1; n <= total; n++) {
  await p.waitForFunction((n) => location.hash === "#" + n, n); await drawn(p);
  if (await p.isVisible("#ask")) { checks++; await p.click("#ask button >> nth=" + (n % 4)); await p.waitForFunction(() => /-answer\.webp$/.test(document.getElementById("slide").src)); await drawn(p); assert.match(await p.textContent("#note"), /^(Correct|You chose)/); }
  if (n < total) await p.click("#next");
}
assert.equal(checks, 33); assert.ok(await p.isDisabled("#next"));
await p.waitForFunction(() => [...document.getElementById("day").options].every((o) => o.textContent.startsWith("✓")), null, { timeout: 9000 });
assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true, "one screen, no scrolling");
const back = await open(ana, { width: 390, height: 844 });
assert.equal(await back.evaluate(() => location.hash), "#" + total, "opens where they stopped"); assert.match(await back.textContent("#day option"), /^✓ Day 1/);
assert.ok(await back.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a phone");
if (process.env.SHOTS) { await back.goto(base + "/#23"); await back.reload(); await drawn(back); await back.screenshot({ path: process.env.SHOTS + "/phone.png" }); }
const boss = await open({ r: "a", n: "Coach" }, { width: 1366, height: 768 }); assert.match(await boss.textContent("#who"), /Trainer view/);
await boss.evaluate(() => { location.hash = "#19"; }); await boss.waitForFunction(() => location.hash === "#19");
if (process.env.SHOTS) { const q = await boss.evaluate(() => COURSE.slides.findIndex((s) => s.answer) + 1); await boss.evaluate((q) => { location.hash = "#" + q; }, q); await drawn(boss); await boss.waitForTimeout(300); await boss.screenshot({ path: process.env.SHOTS + "/ask.png" }); await boss.keyboard.press("b"); await boss.waitForTimeout(500); await boss.screenshot({ path: process.env.SHOTS + "/answered.png" }); }
assert.deepEqual(errors, []); await browser.close(); server.close(); console.log(`Browser test passed: ${total} slides, ${checks} knowledge checks.`);
