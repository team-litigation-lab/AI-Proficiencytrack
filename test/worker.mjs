// Sign-in, what is served to whom, progress and scoring, and the Portal's block list.   node test/worker.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import worker, { traineeId, canonicalBatch, mergeProgress, dayProgress } from "../worker/index.js";
import { DAYS, KEY } from "../worker/course.js";
import { makeEnv, ticket } from "./env.mjs";

const base = "https://ai-proficiencytrack.legalsupporthelp.workers.dev";
const ana = { first: "Ana", last: "Dela Cruz", b: "B100926", u: "7" };
let env = makeEnv();
const hit = (path, { cookie, body, method, origin } = {}) => worker.fetch(new Request(base + path, { method: method || (body ? "POST" : "GET"), headers: { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) }, body: body ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined }), env);
const enter = async (t) => { const r = await hit("/?ticket=" + t); return { r, cookie: (r.headers.get("Set-Cookie") || "").split(";")[0] }; };

// signed out: a page that says where to go, and nothing of the course
let r = await hit("/"); assert.equal(r.status, 200); let t = await r.text(); assert.match(t, /<html/); assert.match(t, /Academy Index/); assert.doesNotMatch(t, /slides-data/);
for (const p of ["/index.html", "/slides-data.js", "/slides/cover.webp", "/slides/q1-answer.webp", "/course.js", "/nothing", "/%73lides-data.js", "//slides-data.js"]) assert.equal((await hit(p)).status, 401, p);
for (const p of ["/api/me", "/api/progress"]) assert.equal((await hit(p)).status, 401, p);
assert.equal((await hit("/lsh-logo-dark.svg")).status, 200);

// tickets: refused when forged, expired, for another program, without a program, or used twice
for (const [bad, why] of [[ticket(ana, "other"), /same sign-in secret/], [ticket({ ...ana, exp: Date.now() - 1 }), /expired/], [ticket({ ...ana, exp: Date.now() + 9e9 }), /expired/], [ticket({ ...ana, p: "BOOKKEEPING" }), /another program/], [ticket({ ...ana, p: undefined }), /another program/], ["x", /isn.*t complete/], [ticket({ first: "Ana" }), /isn.*t complete/]]) {
  const { r, cookie } = await enter(bad); assert.ok(r.status >= 400 && !cookie, String(why)); assert.match(await r.text(), why);
}
const good = ticket(ana); const a = await enter(good);
assert.equal(a.r.status, 302); assert.equal(a.r.headers.get("Location"), "/"); assert.match(a.r.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
assert.match(await (await enter(good)).r.text(), /already used/);
r = await hit("/?ticket=" + good, { cookie: a.cookie }); assert.equal(r.status, 302, "Back on a used link, still signed in");

// the trainee's record: the id every LSH program uses, approved, with a Time In
const id = "ana-dela-cruz--b100926"; assert.equal(traineeId("Ana Dela Cruz", "b 10-09-2026"), id); assert.equal(canonicalBatch("B1"), "");
let rec = JSON.parse(env.store.get("ai:trainee:" + id)); assert.equal(rec.approved, true); assert.equal(rec.batch, "B100926");
assert.ok([...env.store.keys()].some((k) => k.startsWith("ai:checkin:") && k.endsWith(":" + id)));
assert.ok([...env.store.keys()].every((k) => k.startsWith("ai:")), "nothing is written outside ai:");

// signed in: the course is served; a changed cookie isn't one
for (const p of ["/", "/slides-data.js", "/slides/cover.webp"]) assert.equal((await hit(p, { cookie: a.cookie })).status, 200, p);
assert.equal((await hit("/slides-data.js", { cookie: a.cookie.replace("t.ana", "a.ana") })).status, 401);
assert.equal((await hit("/slides-data.js", { cookie: a.cookie.slice(0, -2) + "xx" })).status, 401);

// progress: first answer stays, slides only go up, bad input is dropped, the day is done and scored
const size = (n) => DAYS[n - 1].to - DAYS[n - 1].from + 1, day1 = Object.keys(KEY).filter((k) => KEY[k].day === 1);
assert.equal(day1.length, 3);
const wrong = KEY.q1.answer === "A" ? "B" : "A";
r = await (await hit("/api/progress", { cookie: a.cookie, body: { slide: 5, seen: { 1: size(1) }, answers: { q1: wrong, zz: "A", q3: "Z" } } })).json();
assert.deepEqual(r.answers, { q1: wrong }); assert.equal(r.days[1].done, false);
r = await (await hit("/api/progress", { cookie: a.cookie, body: { slide: 9999, seen: { 1: 1, 2: 999, 77: 5 }, answers: Object.fromEntries(day1.map((k) => [k, KEY[k].answer])) } })).json();
assert.equal(r.answers.q1, wrong, "the first answer stays"); assert.equal(r.days[1].done, true); assert.equal(r.days[1].score, 67); assert.equal(r.days[2].seen, size(2)); assert.equal(r.days[2].done, false); assert.equal(r.days[77], undefined);
rec = JSON.parse(env.store.get("ai:trainee:" + id)); assert.equal(rec.dayProgress[1].score, 67); const at = rec.dayProgress[1].doneAt; assert.ok(at);
const me = await (await hit("/api/me", { cookie: a.cookie })).json(); assert.equal(me.name, "Ana Dela Cruz"); assert.equal(me.progress.slide, 5); assert.equal(me.days[1].doneAt, at);
const again = await enter(ticket(ana)); assert.equal(JSON.parse(env.store.get("ai:trainee:" + id)).dayProgress[1].score, 67, "signing in again keeps the record"); assert.ok(again.cookie);
for (const b of ["null", "[]", "{", "x".repeat(30000)]) assert.equal((await hit("/api/progress", { cookie: a.cookie, body: b })).status, 400);
assert.equal((await hit("/api/progress", { cookie: a.cookie, body: {}, origin: "https://evil.example" })).status, 403);
assert.deepEqual(mergeProgress(null, null), { slide: 1, seen: {}, answers: {} }); assert.deepEqual(dayProgress(mergeProgress({}, {})), {});
const all = dayProgress(mergeProgress({}, { seen: Object.fromEntries(DAYS.map((d, i) => [i + 1, 999])), answers: Object.fromEntries(Object.entries(KEY).map(([k, v]) => [k, v.answer])) }));
assert.ok(Object.keys(all).length === 10 && Object.values(all).every((d) => d.done && d.score === 100), "every day can be finished");

// a trainer: opens everything, nothing is saved
const boss = await enter(ticket({ r: "a", n: "Coach R. Ana", first: undefined })); const before = env.store.size;
const bm = await (await hit("/api/me", { cookie: boss.cookie })).json(); assert.equal(bm.role, "trainer"); assert.equal(bm.name, "Coach R. Ana");
assert.equal((await (await hit("/api/progress", { cookie: boss.cookie, body: { seen: { 1: 3 } } })).json()).saved, false); assert.equal(env.store.size, before);

// the Portal's sign-in check, and a person's ticket sent there gets nothing
r = await hit("/api/auth/portal", { body: { ticket: ticket({ r: "s" }) } }); assert.equal(r.status, 200); assert.ok((await r.json()).token);
r = await hit("/api/auth/portal", { body: { ticket: ticket(ana, "other") } }); assert.equal(r.status, 401); assert.equal((await r.json()).code, "signature");

// 🚫 revoked on the Portal: refused at the door
env.store.set("ai:access:blocked", JSON.stringify({ ids: { [id]: { why: "offboarded" } } }));
const out = await enter(ticket(ana)); assert.equal(out.r.status, 403); assert.ok(!out.cookie);
r = await hit("/slides-data.js", { cookie: a.cookie }); assert.notEqual(r.status, 200); assert.equal((await hit("/api/me", { cookie: a.cookie })).status, 403);

// no secret yet: nobody gets in, and it says why
env = makeEnv(""); const none = await enter(ticket(ana, "")); assert.equal(none.r.status, 503); assert.match(await none.r.text(), /PORTAL_SSO_SECRET/);
assert.equal((await hit("/slides-data.js", { cookie: a.cookie })).status, 401); assert.match(await (await hit("/version")).text(), /not set/);

// the course's files: every slide has its picture, and no speaker notes are in this public repository
globalThis.window = {}; await import("../public/slides-data.js"); const { slides, days } = globalThis.window.COURSE;
assert.equal(days.length, 10); assert.equal(days[9].to, slides.length);
for (const s of slides) { assert.ok(fs.existsSync(`public/slides/${s.id}.webp`), s.id); if (s.answer) { assert.ok(fs.existsSync(`public/slides/${s.id}-answer.webp`)); assert.equal(KEY[s.id].answer, s.key); } }
for (const f of fs.readdirSync("source/slides")) assert.doesNotMatch(fs.readFileSync("source/slides/" + f, "utf8"), /<aside|speaker notes/i, f);
console.log("Worker test passed.");
