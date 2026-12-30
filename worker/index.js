/* LSH AI Proficiency Track: the Worker. It serves the course to people signed in on the LSH Training Portal, and to nobody else.
 *
 * The card on the LSH Academy Index opens the Portal's /api/launch?tool=aitrack, which sends the person here with a ticket good for
 * five minutes. The Portal checks the ticket (/api/verify-ticket), so no secret is kept here: the same as the Website Management and
 * Social Media Management tracks. A ticket works once; the session it starts lasts 8 hours.
 *
 * Kept in the shared LSH_KV, under "aitrack:":
 *   used:<ticket hash>    a ticket already used (15 minutes)
 *   sess:<cookie hash>    {role, id, name} (8 hours)
 *   progress:<account>    a trainee's {name, batch, slide, seen, answers, days, updatedAt}, by their Portal account id, kept a year
 *                         after they last used the course. seen = {day: slides reached}, answers = {check: first answer},
 *                         runs = {day: tries started after the first}, best = {day: best score of a finished try},
 *                         work = {day: {a: [an answer to each step], at, sent}} (the Practice Lab),
 *                         days = {n: {seen, slides, done, doneAt, sent, score}}: done = the lesson read, the practice handed in, the knowledge check passed (80)
 *   marks:<account>       what trainers gave them: {scores: {day: {score, by, at}}, pieces: {"day|piece": {text, at}}}
 *
 * 🧑‍💼 The staff edition (a ticket for "STAFF AI PROFICIENCY TRAINING") is the same course, self-paced: nobody scores a practice, and its records
 * are its own (staff.js, under "aistaff:").
 */
import { staffSignIn, staffWork, staffSave, isBlocked } from "./staff.js";
import { DAYS, KEY } from "./course.js";

const PORTAL = "https://cm-training-activity.pages.dev", TOOL = "aitrack", PREFIX = "aitrack:";
const STAFF_TOPIC = "STAFF AI PROFICIENCY TRAINING", STAFF = "aistaff:";
const COOKIE = "lsh_ai", HOURS = 8, KEEP = 365 * 86400;
const OPEN = new Set(["/lsh-logo-dark.svg", "/favicon.png"]);
const HEAD = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "Content-Security-Policy": "frame-ancestors 'none'" };

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...HEAD, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const parse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const get = async (env, k) => parse((await env.LSH_KV.get(PREFIX + k)) || "null");
const put = (env, k, v, ttl) => env.LSH_KV.put(PREFIX + k, JSON.stringify(v), { expirationTtl: ttl });

/* ---------- progress ---------- */
// What the browser sends is merged, never trusted to replace: slides reached only go up, and in one try at a day's checks the first
// answer stays. A new try (runs[day] one higher) starts that day's checks again; the best finished try is kept (best[day]).
const checksOf = (n) => Object.keys(KEY).filter((id) => KEY[id].day === n);
const scoreOf = (n, answers) => { const c = checksOf(n); return c.every((id) => answers[id]) ? Math.round(100 * c.filter((id) => answers[id] === KEY[id].answer).length / c.length) : null; };
const PASS = 80, STAMP = /^\d{4}-\d\d-\d\dT[\d:.]{8,12}Z$/;
const workOf = (p, n) => { const w = isObj(p.work) ? p.work[n] : null; if (!isObj(w) || !Array.isArray(w.a) || !STAMP.test(w.at || "")) return null; const a = w.a.slice(0, 6).map((t) => String(t == null ? "" : t).slice(0, 6000)); return { a, at: w.at, ...(STAMP.test(w.sent || "") && a.every((t) => t.trim()) ? { sent: w.sent } : {}) }; };
export function mergeProgress(old, inc) {
  old = isObj(old) ? old : {}; inc = isObj(inc) ? inc : {};
  const out = { slide: DAYS.some((d) => inc.slide >= d.from && inc.slide <= d.to) ? Math.floor(inc.slide) : DAYS.some((d) => old.slide >= d.from && old.slide <= d.to) ? old.slide : 1, seen: {}, answers: {}, runs: {}, best: {}, work: {} };
  const num = (o, n) => Math.floor(Number(isObj(o) ? o[n] : 0)) || 0;
  DAYS.forEach((d, i) => {
    const n = i + 1, most = Math.min(d.to - d.from + 1, Math.max(0, num(old.seen, n), num(inc.seen, n))); if (most) out.seen[n] = most;
    const a = isObj(old.answers) ? old.answers : {}, b = isObj(inc.answers) ? inc.answers : {}, ra = num(old.runs, n), rb = Math.min(num(inc.runs, n), 999);
    const from = rb > ra ? [b] : rb < ra ? [a] : [a, b]; if (Math.max(ra, rb) > 0) out.runs[n] = Math.max(ra, rb);
    for (const src of from) for (const id of checksOf(n)) if (!out.answers[id] && /^[A-D]$/.test(src[id] || "")) out.answers[id] = src[id];
    const tries = [isObj(old.best) && Number.isFinite(old.best[n]) ? old.best[n] : null, scoreOf(n, a), scoreOf(n, out.answers)].filter((x) => x !== null);
    // the Practice Lab: the newest writing stays, and once handed in it stays handed in (a step emptied later keeps its last answer)
    const w = [workOf(old, n), workOf(inc, n)].filter(Boolean).sort((x, y) => (x.at < y.at ? 1 : -1)); if (w.length) { const sent = w.map((x) => x.sent).filter(Boolean).sort()[0]; out.work[n] = { a: sent && w[1] ? w[0].a.map((t, k) => (t.trim() ? t : w[1].a[k] || "")) : w[0].a, at: w[0].at, ...(sent ? { sent } : {}) }; }
    if (tries.length) out.best[n] = Math.max(...tries);
  });
  return out;
}
export function dayProgress(p, before = {}) {
  const out = {};
  DAYS.forEach((d, i) => {
    const n = i + 1, seen = p.seen[n] || 0, all = p.best[n] !== undefined; if (!seen && !p.work[n] && !checksOf(n).some((id) => p.answers[id])) return;
    const done = seen >= d.to - d.from + 1 && !!(p.work[n] && p.work[n].sent) && p.best[n] >= PASS, was = isObj(before) && isObj(before[n]) ? before[n] : {};
    out[n] = { seen, slides: d.to - d.from + 1, done, ...(done ? { doneAt: was.doneAt || new Date().toISOString() } : {}), ...(p.work[n] && p.work[n].sent ? { sent: p.work[n].sent } : {}), ...(all ? { score: p.best[n] } : {}) };
  });
  return out;
}

/* ---------- the trainer's marks: a score for each day's practice, and words on any graded piece ---------- */
export function mergeMarks(old, inc, by) {
  const out = { scores: { ...(isObj(old) && isObj(old.scores) ? old.scores : {}) }, pieces: { ...(isObj(old) && isObj(old.pieces) ? old.pieces : {}) } }, at = new Date().toISOString();
  if (isObj(inc.scores)) for (const [n, v] of Object.entries(inc.scores)) {
    const d = DAYS[n - 1]; if (!d) continue;
    if (v === null) delete out.scores[n];
    else if (typeof v !== "number" || !(v >= 0 && v <= d.outOf)) return null;
    else if (!out.scores[n] || out.scores[n].score !== v) out.scores[n] = { score: v, by, at };
  }
  if (isObj(inc.pieces)) { out.pieces = {}; for (const [k, v] of Object.entries(inc.pieces).slice(0, 40)) if (/^\d+\|/.test(k) && k.length < 160 && isObj(v) && String(v.text || "").trim()) out.pieces[k] = { text: String(v.text).trim().slice(0, 4000), at: String(v.at || at).slice(0, 30) }; }
  return out;
}
async function everyone(env) {
  const names = []; let cursor;
  do { const r = await env.LSH_KV.list({ prefix: PREFIX + "progress:", cursor }); r.keys.forEach((k) => names.push(k.name)); cursor = r.list_complete ? undefined : r.cursor; } while (cursor);
  const keys = names.concat(names.map((k) => k.replace("progress:", "marks:"))), got = new Map();
  for (let i = 0; i < keys.length; i += 100) for (const [k, v] of await env.LSH_KV.get(keys.slice(i, i + 100))) got.set(k, parse(v || "null"));
  return names.map((k) => [k.slice((PREFIX + "progress:").length), got.get(k), got.get(k.replace("progress:", "marks:"))]).filter(([, r]) => isObj(r))
    .map(([id, r, marks]) => { const progress = mergeProgress(r, {}); return { id, name: r.name, batch: r.batch, updatedAt: r.updatedAt, progress, days: dayProgress(progress, r.days), marks: mergeMarks(marks, {}) }; });
}

/* ---------- the page someone who can't come in sees ---------- */
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const page = (status, title, text) => new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>AI Proficiency Training</title><link rel="icon" href="/favicon.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#262A40;font-family:Inter,Arial,sans-serif;color:#171B30}main{box-sizing:border-box;width:min(460px,92vw);background:#FAF7F2;border-top:8px solid #E07A2B;padding:36px 34px;text-align:center}img{background:#262A40;padding:10px 16px;border-radius:8px}h1{font-size:24px;margin:22px 0 10px}p{font-size:17px;line-height:1.5;margin:0 0 24px}a{display:inline-block;background:#262A40;color:#fff;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:999px}a:focus-visible{outline:3px solid #E07A2B;outline-offset:3px}</style></head>
<body><main><img src="/lsh-logo-dark.svg" alt="Legal Support Help" width="120" height="74"><h1>${esc(title)}</h1><p>${esc(text)}</p><a href="${PORTAL}/programs.html">Go to LSH Academy Index</a></main></body></html>`,
  { status, headers: { ...HEAD, "Content-Type": "text/html; charset=UTF-8", "Cache-Control": "no-store" } });

const AGAIN = "Please open the course again from its card on the LSH Academy Index.";

async function signIn(env, ticket) {
  let who = null;
  try {
    const r = await fetch(PORTAL + "/api/verify-ticket", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket }) });
    who = await r.json(); if (!r.ok) who.ok = false;
  } catch (e) { return page(502, "Couldn't Reach The Portal", "Your sign-in couldn't be checked. " + AGAIN); }
  // only a ticket the Portal made for this course, for a person with an account
  const staff = isObj(who) && who.p === STAFF_TOPIC;
  if (!isObj(who) || who.ok !== true || (who.p !== TOOL && !staff) || who.system || (!who.admin && !who.u)) return page(401, "This Link Has Expired", AGAIN);
  const used = "used:" + await sha(ticket);
  if (await get(env, used)) return page(401, "This Link Was Already Used", AGAIN);
  await put(env, used, 1, 900);
  const me = who.admin ? { role: "trainer", name: String(who.name || "Trainer") } : { role: "trainee", id: String(who.u), name: String(who.full || `${who.first} ${who.last}`), batch: String(who.batch || "") };
  if (staff) {
    me.staff = true;
    if (me.id) { const mine = await staffSignIn(env.LSH_KV, STAFF, who); if (!mine) return page(403, "Access Revoked", "Your access to this course has been closed. Please ask your administrator if you believe this is a mistake."); Object.assign(me, mine); }
  }
  // on the Scorecards from their first visit, under the name and batch they have on the Portal now
  if (me.id && !staff) { const rec = (await get(env, "progress:" + me.id)) || {}; if (rec.name !== me.name || rec.batch !== me.batch) await put(env, "progress:" + me.id, { ...rec, name: me.name, batch: me.batch, updatedAt: rec.updatedAt || new Date().toISOString() }, KEEP); }
  const id = hex(crypto.getRandomValues(new Uint8Array(32)));
  await put(env, "sess:" + await sha(id), me, HOURS * 3600);
  // (lsh_edition: which edition this browser opened last, so a session that ends signs in to the same one again)
  const headers = new Headers({ ...HEAD, "Cache-Control": "no-store", Location: "/?in=1", "Set-Cookie": `${COOKIE}=${id}; Path=/; Max-Age=${HOURS * 3600}; HttpOnly; Secure; SameSite=Lax` });
  headers.append("Set-Cookie", `lsh_edition=${staff ? "staff" : ""}; Path=/; Max-Age=${staff ? 180 * 86400 : 0}; HttpOnly; Secure; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (OPEN.has(path)) return env.ASSETS.fetch(request);
      const cookie = ((request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`)) || [])[1];
      const me = cookie ? await get(env, "sess:" + await sha(cookie)) : null;
      if (request.method === "GET" && url.searchParams.has("ticket")) {
        const r = await signIn(env, url.searchParams.get("ticket").slice(0, 4000));
        // (the browser's Back button on a used link: whoever is still signed in goes on)
        return r.status !== 302 && me ? new Response(null, { status: 302, headers: { ...HEAD, "Cache-Control": "no-store", Location: "/" } }) : r;
      }
      if (!me) {
        if (path.startsWith("/api/")) return json({ error: "Sign-in required" }, 401);
        if (path !== "/") return new Response("Please open this course from the LSH Training Portal.", { status: 401, headers: { ...HEAD, "Cache-Control": "no-store" } });
        // (?in=1: just signed in, but the browser kept no cookie: say so instead of going round in circles)
        if (url.searchParams.has("in")) return page(401, "Please Allow Cookies", "This course needs cookies to keep you signed in. Allow them for this site, then open it again from the LSH Academy Index.");
        return new Response(null, { status: 302, headers: { ...HEAD, "Cache-Control": "no-store", Location: `${PORTAL}/api/launch?${/(?:^|;\s*)lsh_edition=staff(?:;|$)/.test(request.headers.get("Cookie") || "") ? "program=" + encodeURIComponent(STAFF_TOPIC) : "tool=" + TOOL}` } });
      }
      const trainee = me.role === "trainee";
      if (me.staff && path.startsWith("/api/")) {   // 🧑‍💼 their own record only; an admin looks round and nothing is kept
        if (trainee && await isBlocked(env.LSH_KV, STAFF, me.id)) return json({ error: "Your access to this course has been closed.", code: "access-offboarded" }, 403);
        const rec = trainee ? await staffWork(env.LSH_KV, STAFF, me.id) : null;
        if (path === "/api/me") { const progress = mergeProgress(rec, {}); return json({ role: me.role, name: me.name, staff: true, progress, days: dayProgress(progress), ...(trainee ? { id: me.id, batch: me.batch, marks: mergeMarks(null, {}) } : {}) }); }
        if (path !== "/api/progress") return json({ error: "Not found" }, 404);
        if (request.method !== "POST") return json({ error: "POST only" }, 405);
        const origin = request.headers.get("Origin"); if (origin && origin !== url.origin) return json({ error: "Not allowed" }, 403);
        const text = await request.text(), inc = text.length < 200000 ? parse(text) : null; if (!isObj(inc)) return json({ error: "Bad request" }, 400);
        const p = mergeProgress(rec, inc), days = trainee ? await staffSave(env.LSH_KV, STAFF, me, p, dayProgress(p)) : dayProgress(p);
        return json({ ok: true, saved: trainee, days, answers: p.answers });
      }
      if (path === "/api/me") {
        const rec = trainee ? await get(env, "progress:" + me.id) : null, progress = mergeProgress(rec, {});
        return json({ role: me.role, name: me.name, progress, days: dayProgress(progress, rec && rec.days), ...(trainee ? { id: me.id, batch: me.batch, marks: mergeMarks(await get(env, "marks:" + me.id), {}) } : {}) });
      }
      if (path === "/api/trainees") return trainee ? json({ error: "For trainers" }, 403) : json({ trainees: await everyone(env) });
      if (path === "/api/progress" || path === "/api/marks") {
        if (request.method !== "POST") return json({ error: "POST only" }, 405);
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return json({ error: "Not allowed" }, 403);
        const text = await request.text(), inc = text.length < 200000 ? parse(text) : null;
        if (!isObj(inc)) return json({ error: "Bad request" }, 400);
        if (path === "/api/marks") {
          if (trainee) return json({ error: "For trainers" }, 403);
          const id = String(inc.id || ""); if (!/^[\w-]{1,80}$/.test(id) || !(await get(env, "progress:" + id))) return json({ error: "No such trainee" }, 404);
          const marks = mergeMarks(await get(env, "marks:" + id), inc, me.name); if (!marks) return json({ error: "That score isn't possible" }, 400);
          await put(env, "marks:" + id, marks, KEEP); return json({ ok: true, marks });
        }
        const old = trainee ? await get(env, "progress:" + me.id) : null, p = mergeProgress(old, inc), days = dayProgress(p, old && old.days);
        // a trainer looks round without anything being saved
        if (trainee) await put(env, "progress:" + me.id, { name: me.name, batch: me.batch, ...p, days, updatedAt: new Date().toISOString() }, KEEP);
        return json({ ok: true, saved: trainee, days, answers: p.answers });
      }
      if (path.startsWith("/api/")) return json({ error: "Not found" }, 404);
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405, headers: HEAD });
      const res = await env.ASSETS.fetch(request), out = new Response(res.body, res);
      for (const k in HEAD) out.headers.set(k, HEAD[k]);
      out.headers.set("Cache-Control", "private, no-cache");
      return out;
    } catch (e) {
      console.error((e && e.stack) || e);
      return path.startsWith("/api/") ? json({ error: "Something went wrong. Please try again." }, 500) : page(500, "Something Went Wrong", "Please try again. If it happens again, tell your trainer.");
    }
  }
};
