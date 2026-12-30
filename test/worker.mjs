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
for (const p of ["/index.html", "/slides.js", "/deck.css", "/course.js", "/nothing", "/%73lides.js", "//slides.js", "/api/me", "/api/progress"]) assert.equal((await hit(p)).status, 401, p);
r = await hit("/?in=1"); assert.equal(r.status, 401); assert.match(await r.text(), /Allow Cookies/);
assert.equal((await hit("/lsh-logo-dark.svg")).status, 200);

// tickets the Portal refuses, or made for something else, open nothing
for (const bad of ["forged", ticket({ ok: false }), ticket(trainee({ p: "websitetrack" })), ticket(trainee({ p: undefined })), ticket(trainee({ u: undefined })), ticket({ ok: true, system: true, p: "aitrack" }), ticket("down")]) { const e = await enter(bad); assert.ok(e.r.status >= 400 && !e.cookie, bad); }
const good = ticket(trainee()), a = await enter(good);
assert.equal(a.r.status, 302); assert.equal(a.r.headers.get("Location"), "/?in=1"); assert.match(a.r.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
assert.match(await (await enter(good)).r.text(), /Already Used/);
r = (await enter(good, { cookie: a.cookie })).r; assert.equal(r.headers.get("Location"), "/", "Back on a used link, still signed in");
assert.ok(![...env.store.keys()].some((k) => !k.startsWith("aitrack:") || k.includes(a.cookie.split("=")[1])), "only under aitrack:, and never the cookie itself");
for (const p of ["/", "/slides.js", "/slide.css"]) assert.equal((await hit(p, { cookie: a.cookie })).status, 200, p);
assert.equal((await hit("/slides.js", { cookie: "lsh_ai=" + "0".repeat(64) })).status, 401);

// progress: the first answer stays, slides only go up, bad input is dropped, the day is done and scored
const size = (n) => DAYS[n - 1].to - DAYS[n - 1].from + 1, day1 = Object.keys(KEY).filter((k) => KEY[k].day === 1), wrong = KEY.q1.answer === "A" ? "B" : "A";
assert.equal(day1.length, 3);
const save = async (body, cookie = a.cookie) => (await hit("/api/progress", { cookie, body })).json();
r = await save({ slide: 5, seen: { 1: size(1) }, answers: { q1: wrong, zz: "A", q3: "Z" } }); assert.deepEqual(r.answers, { q1: wrong }); assert.equal(r.days[1].done, false);
r = await save({ slide: 9999, seen: { 1: 1, 2: 999, 77: 5 }, answers: Object.fromEntries(day1.map((k) => [k, KEY[k].answer])) });
assert.equal(r.answers.q1, wrong); assert.equal(r.days[1].done, false, "67 does not pass, and nothing is handed in"); assert.equal(r.days[1].score, 67); assert.equal(r.days[2].seen, size(2)); assert.equal(r.days[2].done, false); assert.equal(r.days[77], undefined);
const back = await enter(ticket(trainee({ full: "Ana M. Cruz", batch: "B1" }))), me = await (await hit("/api/me", { cookie: back.cookie })).json();
assert.equal(me.name, "Ana M. Cruz"); assert.equal(me.progress.slide, 5); assert.equal(me.days[1].score, 67, "kept by account, whatever the name"); 
const ben = await enter(ticket(trainee({ u: "8", full: "Ben Cruz" }))); assert.deepEqual((await (await hit("/api/me", { cookie: ben.cookie })).json()).days, {}, "only their own");
for (const b of ["null", "[]", "{", "x".repeat(300000)]) assert.equal((await hit("/api/progress", { cookie: a.cookie, body: b })).status, 400);
assert.equal((await hit("/api/progress", { cookie: a.cookie, body: {}, origin: "https://evil.example" })).status, 403);
assert.deepEqual(mergeProgress(null, null), { slide: 1, seen: {}, answers: {}, runs: {}, best: {}, work: {} }); assert.deepEqual(dayProgress(mergeProgress({}, {})), {});
const all = dayProgress(mergeProgress({}, { seen: Object.fromEntries(DAYS.map((d, i) => [i + 1, 999])), answers: Object.fromEntries(Object.entries(KEY).map(([k, v]) => [k, v.answer])), work: Object.fromEntries(DAYS.map((d, i) => [i + 1, { a: ["done"], at: "2026-12-30T10:00:00.000Z", sent: "2026-12-30T10:00:00.000Z" }])) }));
assert.ok(Object.keys(all).length === 10 && Object.values(all).every((d) => d.done && d.score === 100), "every day can be finished");

// the checks again: a new try starts clean, and the best finished try is the score
r = await save({ runs: { 1: 1 }, answers: {} }); assert.equal(r.answers.q1, undefined); assert.equal(r.days[1].score, 67);
r = await save({ runs: { 1: 0 }, answers: { q1: wrong } }); assert.equal(r.answers.q1, undefined, "an old window can't bring the first try back");
r = await save({ runs: { 1: 1 }, answers: Object.fromEntries(day1.map((k) => [k, KEY[k].answer])) }); assert.equal(r.days[1].score, 100);
r = await save({ runs: { 1: 2 }, answers: Object.fromEntries(day1.map((k) => [k, KEY[k].answer === "A" ? "B" : "A"])) }); assert.equal(r.days[1].score, 100, "a worse try doesn't lower it");

// the Practice Lab: written, handed in, and only then is the day done; an older window can't undo it
const T = (s) => `2026-12-30T10:00:0${s}.000Z`;
r = await save({ work: { 1: { a: ["one", ""], at: T(1), sent: T(1) }, 77: { a: ["x"], at: T(1) }, 2: { a: "no", at: T(1) } } }); assert.equal(r.days[1].sent, undefined, "an empty step isn't handed in"); assert.equal(r.days[1].done, false);
r = await save({ work: { 1: { a: ["one", "two"], at: T(3), sent: T(3) } } }); assert.equal(r.days[1].sent, T(3)); assert.equal(r.days[1].done, true); assert.ok(r.days[1].doneAt);
r = await save({ work: { 1: { a: ["old"], at: T(2) } } }); assert.equal(r.days[1].done, true); r = await save({ work: { 1: { a: ["one", "two, better"], at: T(5) } } }); assert.equal(r.days[1].sent, T(3));
for (const t of [T(6), T(7)]) { r = await save({ work: { 1: { a: ["one", " "], at: t } } }); assert.equal(r.days[1].sent, T(3), "emptied after it was handed in: still handed in"); }
r = await save({ work: { 1: { a: ["one", "two, better"], at: T(8) } } });
let kept = (await (await hit("/api/me", { cookie: a.cookie })).json()).progress.work; assert.deepEqual(kept, { 1: { a: ["one", "two, better"], at: T(8), sent: T(3) } });

// the Scorecards: trainers see everyone and give marks; a trainee sees their own only
const coach = await enter(ticket(trainer)), mark = (body, cookie = coach.cookie, origin) => hit("/api/marks", { cookie, body, origin });
assert.equal((await hit("/api/trainees", { cookie: a.cookie })).status, 403); assert.equal((await mark({ id: "7", scores: { 1: 15 } }, a.cookie)).status, 403); assert.equal((await hit("/api/trainees")).status, 401);
await enter(ticket(trainee({ u: "9", full: "Cy Uy" })));
let list = (await (await hit("/api/trainees", { cookie: coach.cookie })).json()).trainees; assert.deepEqual(list.map((t) => [t.id, t.name]), [["7", "Ana Cruz"], ["8", "Ben Cruz"], ["9", "Cy Uy"]], "everyone who has opened the course"); assert.equal(list[0].days[1].score, 100);
for (const scores of [{ 1: 16 }, { 1: -1 }, { 1: "12" }, { 10: 101 }]) assert.equal((await mark({ id: "7", scores })).status, 400);
assert.equal((await mark({ id: "nobody", scores: { 1: 5 } })).status, 404); assert.equal((await mark({ id: "7", scores: { 1: 5 } }, coach.cookie, "https://evil.example")).status, 403);
assert.equal((await mark({ id: "7", scores: { 1: 12, 10: 85, 2: null } })).status, 200); assert.equal((await mark({ id: "7", pieces: { "1|Knowledge Checks": { text: " Good work " }, junk: { text: "x" } } })).status, 200);
const mine = await (await hit("/api/me", { cookie: a.cookie })).json(); assert.equal(mine.marks.scores[1].score, 12); assert.equal(mine.marks.scores[1].by, "Coach"); assert.equal(mine.marks.scores[10].score, 85); assert.deepEqual(Object.keys(mine.marks.pieces), ["1|Knowledge Checks"]); assert.equal(mine.marks.pieces["1|Knowledge Checks"].text, "Good work");
assert.deepEqual((await (await hit("/api/me", { cookie: ben.cookie })).json()).marks, { scores: {}, pieces: {} });
assert.equal((await mark({ id: "7", scores: { 1: null } })).status, 200); assert.equal((await (await hit("/api/me", { cookie: a.cookie })).json()).marks.scores[1], undefined, "a mark can be taken back");

// a trainer: opens everything, nothing is saved
const boss = await enter(ticket(trainer)), before = env.store.size;
assert.equal((await (await hit("/api/me", { cookie: boss.cookie })).json()).role, "trainer"); assert.equal((await save({ seen: { 1: 3 } }, boss.cookie)).saved, false); assert.equal(env.store.size, before);

// the course's files: the answer key matches the slides, and no speaker notes are in this public repository
globalThis.window = {}; await import("../public/slides.js"); const { slides, days } = globalThis.window.COURSE;
assert.equal(days.length, 10); days.forEach((d, i) => { assert.equal(d.from, i ? days[i - 1].checks.to + 1 : 1); assert.equal(slides[d.from - 1].id, `m${i + 1}`, "a day opens on its own title"); for (const s of slides.slice(d.from - 1, d.checks.to)) { const n = /^(?:Day|Practice) (\d+)/.exec(s.topic); if (n) assert.equal(+n[1], i + 1, s.id + " is in its own day"); } }); assert.equal(days[9].checks.to, slides.length);
for (const s of slides) if (s.kind === "quiz") assert.equal(KEY[s.id].answer, s.key, s.id);
for (const f of fs.readdirSync("source/slides")) assert.doesNotMatch(fs.readFileSync("source/slides/" + f, "utf8"), /<aside|speaker notes/i, f);
// 🧑‍💼 the staff edition: its own records, done with no trainer's score, and no words that need one
const staffOf = (o = {}) => ticket(trainee({ p: "STAFF AI PROFICIENCY TRAINING", u: "21", first: "Bo", last: "Tan", full: "Bo Tan", batch: "B01012026", ...o })), bo = await enter(staffOf()), KEYS = Object.fromEntries(Object.entries(KEY).map(([k, v]) => [k, v.answer]));
const STAFF_REC = "aistaff:trainee:bo-tan--b010126", staffRec = () => JSON.parse(env.store.get(STAFF_REC));
assert.equal(bo.r.status, 302); assert.equal((await (await hit("/api/me", { cookie: bo.cookie })).json()).staff, true); assert.ok(!env.store.has("aitrack:progress:21"));
await save({ seen: { 1: 999 }, answers: KEYS }, bo.cookie); assert.equal(staffRec().dayProgress[1].done, false, "not handed in yet"); await save({ work: { 1: { a: ["a", "b", "c"], at: T(1), sent: T(1) } } }, bo.cookie);
assert.equal(staffRec().dayProgress[1].done, true); assert.equal(staffRec().dayProgress[1].score, 100); assert.ok(staffRec().dayProgress[1].doneAt);
for (const p of ["/api/trainees", "/api/marks"]) assert.equal((await hit(p, { cookie: bo.cookie })).status, 404);
const look = await enter(ticket({ ...trainer, p: "STAFF AI PROFICIENCY TRAINING" })); assert.equal((await save({ seen: { 1: 9 } }, look.cookie)).saved, false);
assert.match((await hit("/", { cookie: "lsh_edition=staff" })).headers.get("Location"), /program=STAFF%20AI/);
env.store.set("aistaff:access:blocked", JSON.stringify({ ids: { "bo-tan--b010126": {} } })); assert.equal((await hit("/api/me", { cookie: bo.cookie })).status, 403); assert.equal((await enter(staffOf())).r.status, 403);
{ const w = {}, words = fs.readFileSync("public/staff-edition.js", "utf8").replace(/^\/\*[\s\S]*?\*\//, ""); new Function("window", fs.readFileSync("public/slides.js", "utf8"))(w);
  const swaps = new Function(words.match(/const SWAP = .*;/)[0] + "return SWAP;")(), own = [...words.matchAll(/^        (\w+): \{/gm)].map((m) => m[1]), NEEDS = /trainer|trainee|\bpairs?\b|to present/i;
  assert.deepEqual(w.COURSE.slides.filter((s) => !own.includes(s.id) && NEEDS.test(swaps.reduce((h, [x, y]) => h.split(x).join(y), s.html).replace(/<[^>]+>/g, " "))).map((s) => s.id), [], "a slide staff see needs a trainer or a partner"); assert.ok(!NEEDS.test(words.slice(words.indexOf("const TEXT")))); }

console.log("Worker test passed.");
