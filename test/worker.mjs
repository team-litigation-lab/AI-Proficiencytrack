// Sign-in, what is served to whom, and progress and scoring.   node test/worker.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import worker, { mergeProgress, dayProgress } from "../worker/index.js";
import { DAYS, KEY } from "../worker/course.js";
import { makeEnv, ticket, trainee, trainer } from "./env.mjs";

const base = "https://ai-proficiencytrack.legalsupporthelp.workers.dev", env = makeEnv();
const hit = (path, { cookie, body, origin } = {}) => worker.fetch(new Request(base + path, { method: body ? "POST" : "GET", headers: { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) }, body: body && (typeof body === "string" ? body : JSON.stringify(body)) }), env);
const enter = async (t, o) => { const r = await hit("/?ticket=" + t, o); return { r, cookie: (r.headers.get("Set-Cookie") || "").split(";")[0] }; };

// signed out: sent to the Portal, and nothing of the course is served
let r = await hit("/"); assert.equal(r.status, 302); assert.equal(r.headers.get("Location"), "https://cm-training-activity.pages.dev/api/launch?tool=aitrack");
for (const p of ["/index.html", "/slides-data.js", "/slides/cover.webp", "/slides/q1-answer.webp", "/course.js", "/nothing", "/%73lides-data.js", "//slides-data.js", "/api/me", "/api/progress"]) assert.equal((await hit(p)).status, 401, p);
r = await hit("/?in=1"); assert.equal(r.status, 401); assert.match(await r.text(), /Allow Cookies/);
assert.equal((await hit("/lsh-logo-dark.svg")).status, 200);

// tickets the Portal refuses, or made for something else, open nothing
for (const bad of ["forged", ticket({ ok: false }), ticket(trainee({ p: "websitetrack" })), ticket(trainee({ p: undefined })), ticket(trainee({ u: undefined })), ticket({ ok: true, system: true, p: "aitrack" }), ticket("down")]) { const e = await enter(bad); assert.ok(e.r.status >= 400 && !e.cookie, bad); }
const good = ticket(trainee()), a = await enter(good);
assert.equal(a.r.status, 302); assert.equal(a.r.headers.get("Location"), "/?in=1"); assert.match(a.r.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
assert.match(await (await enter(good)).r.text(), /Already Used/);
r = (await enter(good, { cookie: a.cookie })).r; assert.equal(r.headers.get("Location"), "/", "Back on a used link, still signed in");
assert.ok(![...env.store.keys()].some((k) => !k.startsWith("aitrack:") || k.includes(a.cookie.split("=")[1])), "only under aitrack:, and never the cookie itself");
for (const p of ["/", "/slides-data.js", "/slides/cover.webp"]) assert.equal((await hit(p, { cookie: a.cookie })).status, 200, p);
assert.equal((await hit("/slides-data.js", { cookie: "lsh_ai=" + "0".repeat(64) })).status, 401);

// progress: the first answer stays, slides only go up, bad input is dropped, the day is done and scored
const size = (n) => DAYS[n - 1].to - DAYS[n - 1].from + 1, day1 = Object.keys(KEY).filter((k) => KEY[k].day === 1), wrong = KEY.q1.answer === "A" ? "B" : "A";
assert.equal(day1.length, 3);
const save = async (body, cookie = a.cookie) => (await hit("/api/progress", { cookie, body })).json();
r = await save({ slide: 5, seen: { 1: size(1) }, answers: { q1: wrong, zz: "A", q3: "Z" } }); assert.deepEqual(r.answers, { q1: wrong }); assert.equal(r.days[1].done, false);
r = await save({ slide: 9999, seen: { 1: 1, 2: 999, 77: 5 }, answers: Object.fromEntries(day1.map((k) => [k, KEY[k].answer])) });
assert.equal(r.answers.q1, wrong); assert.equal(r.days[1].done, true); assert.equal(r.days[1].score, 67); assert.equal(r.days[2].seen, size(2)); assert.equal(r.days[2].done, false); assert.equal(r.days[77], undefined);
const back = await enter(ticket(trainee({ full: "Ana M. Cruz", batch: "B1" }))), me = await (await hit("/api/me", { cookie: back.cookie })).json();
assert.equal(me.name, "Ana M. Cruz"); assert.equal(me.progress.slide, 5); assert.equal(me.days[1].score, 67, "kept by account, whatever the name"); assert.equal(me.days[1].doneAt, r.days[1].doneAt);
const ben = await enter(ticket(trainee({ u: "8", full: "Ben Cruz" }))); assert.deepEqual((await (await hit("/api/me", { cookie: ben.cookie })).json()).days, {}, "only their own");
for (const b of ["null", "[]", "{", "x".repeat(30000)]) assert.equal((await hit("/api/progress", { cookie: a.cookie, body: b })).status, 400);
assert.equal((await hit("/api/progress", { cookie: a.cookie, body: {}, origin: "https://evil.example" })).status, 403);
assert.deepEqual(mergeProgress(null, null), { slide: 1, seen: {}, answers: {} }); assert.deepEqual(dayProgress(mergeProgress({}, {})), {});
const all = dayProgress(mergeProgress({}, { seen: Object.fromEntries(DAYS.map((d, i) => [i + 1, 999])), answers: Object.fromEntries(Object.entries(KEY).map(([k, v]) => [k, v.answer])) }));
assert.ok(Object.keys(all).length === 10 && Object.values(all).every((d) => d.done && d.score === 100), "every day can be finished");

// a trainer: opens everything, nothing is saved
const boss = await enter(ticket(trainer)), before = env.store.size;
assert.equal((await (await hit("/api/me", { cookie: boss.cookie })).json()).role, "trainer"); assert.equal((await save({ seen: { 1: 3 } }, boss.cookie)).saved, false); assert.equal(env.store.size, before);

// the course's files: every slide has its picture, and no speaker notes are in this public repository
globalThis.window = {}; await import("../public/slides-data.js"); const { slides, days } = globalThis.window.COURSE;
assert.equal(days.length, 10); assert.equal(days[9].to, slides.length);
for (const s of slides) { assert.ok(fs.existsSync(`public/slides/${s.id}.webp`), s.id); if (s.answer) { assert.ok(fs.existsSync(`public/slides/${s.id}-answer.webp`)); assert.equal(KEY[s.id].answer, s.key); } }
for (const f of fs.readdirSync("source/slides")) assert.doesNotMatch(fs.readFileSync("source/slides/" + f, "utf8"), /<aside|speaker notes/i, f);
console.log("Worker test passed.");
