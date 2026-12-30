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
 *                         days = {n: {seen, slides, done, doneAt, score}}
 */
import { DAYS, KEY } from "./course.js";

const PORTAL = "https://cm-training-activity.pages.dev", TOOL = "aitrack", PREFIX = "aitrack:";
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
// What the browser sends is merged, never trusted to replace: slides reached only go up, and a check's first answer stays.
export function mergeProgress(old, inc) {
  old = isObj(old) ? old : {}; inc = isObj(inc) ? inc : {};
  const out = { slide: DAYS.some((d) => inc.slide >= d.from && inc.slide <= d.to) ? Math.floor(inc.slide) : old.slide || 1, seen: {}, answers: {} };
  DAYS.forEach((d, i) => {
    const n = i + 1, v = [old.seen, inc.seen].map((s) => Math.floor(Number(isObj(s) ? s[n] : 0)) || 0);
    const most = Math.min(d.to - d.from + 1, Math.max(0, ...v));
    if (most) out.seen[n] = most;
  });
  for (const src of [old.answers, inc.answers]) if (isObj(src)) for (const id of Object.keys(KEY))
    if (!out.answers[id] && /^[A-D]$/.test(src[id] || "")) out.answers[id] = src[id];
  return out;
}
export function dayProgress(p, before = {}) {
  const out = {};
  DAYS.forEach((d, i) => {
    const n = i + 1, checks = Object.keys(KEY).filter((id) => KEY[id].day === n), given = checks.filter((id) => p.answers[id]);
    const seen = p.seen[n] || 0; if (!seen && !given.length) return;
    const all = given.length === checks.length, done = all && seen >= d.to - d.from + 1, was = isObj(before) && isObj(before[n]) ? before[n] : {};
    out[n] = { seen, slides: d.to - d.from + 1, done, ...(done ? { doneAt: was.doneAt || new Date().toISOString() } : {}),
      ...(all && checks.length ? { score: Math.round(100 * checks.filter((id) => p.answers[id] === KEY[id].answer).length / checks.length) } : {}) };
  });
  return out;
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
  if (!isObj(who) || who.ok !== true || who.p !== TOOL || who.system || (!who.admin && !who.u)) return page(401, "This Link Has Expired", AGAIN);
  const used = "used:" + await sha(ticket);
  if (await get(env, used)) return page(401, "This Link Was Already Used", AGAIN);
  await put(env, used, 1, 900);
  const me = who.admin ? { role: "trainer", name: String(who.name || "Trainer") } : { role: "trainee", id: String(who.u), name: String(who.full || `${who.first} ${who.last}`), batch: String(who.batch || "") };
  const id = hex(crypto.getRandomValues(new Uint8Array(32)));
  await put(env, "sess:" + await sha(id), me, HOURS * 3600);
  return new Response(null, { status: 302, headers: { ...HEAD, "Cache-Control": "no-store", Location: "/?in=1", "Set-Cookie": `${COOKIE}=${id}; Path=/; Max-Age=${HOURS * 3600}; HttpOnly; Secure; SameSite=Lax` } });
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
        return new Response(null, { status: 302, headers: { ...HEAD, "Cache-Control": "no-store", Location: `${PORTAL}/api/launch?tool=${TOOL}` } });
      }
      const trainee = me.role === "trainee";
      if (path === "/api/me") {
        const rec = trainee ? await get(env, "progress:" + me.id) : null, progress = mergeProgress(rec, {});
        return json({ role: me.role, name: me.name, progress, days: dayProgress(progress, rec && rec.days) });
      }
      if (path === "/api/progress") {
        if (request.method !== "POST") return json({ error: "POST only" }, 405);
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return json({ error: "Not allowed" }, 403);
        const text = await request.text(), inc = text.length < 20000 ? parse(text) : null;
        if (!isObj(inc)) return json({ error: "Bad request" }, 400);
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
