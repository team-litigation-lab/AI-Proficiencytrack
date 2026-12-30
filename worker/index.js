/* LSH AI Proficiency Track: the Worker.
 *
 * Trainees and trainers come in from the LSH Training Portal only: its /api/launch sends them here with a signed ticket
 * (/?ticket=…) that works once and for five minutes. The Worker checks it, keeps the sign-in in an HttpOnly cookie, and
 * serves the course. Nothing but the sign-in page, the logo and the icon is served without that cookie.
 *
 * Records follow the Portal's contract (Training-Portal, COURSE-PROGRAMS.md), in the shared LSH_KV under "ai:":
 *   ai:trainee:<id>       {id, name, firstName, lastName, batch, approved, registeredAt, lastActive, dayProgress}
 *                         dayProgress[n] = {seen, done, doneAt, score}: Program Progress on the Portal reads it
 *   ai:progress:<id>      {slide, seen: {day: slides reached}, answers: {check id: first answer}}
 *   ai:checkin:<date>:<id>  the automatic Time In (Eastern time), kept 40 days: Attendance on the Portal reads it
 *   ai:access:blocked     written by the Portal: whoever is on it is out at once
 *
 * One secret, set in Cloudflare (this Worker → Settings → Variables and Secrets):
 *   PORTAL_SSO_SECRET     the same value as the Portal's. Until it is set nobody can sign in.
 */
import { DAYS, KEY } from "./course.js";

export const TOPIC = "AI PROFICIENCY TRAINING";
const PREFIX = "ai:";
const PORTAL = "https://cm-training-activity.pages.dev";
const COOKIE = "lsh_ai";
const TICKET_MAX_MS = 10 * 60 * 1000;
const HOURS = { t: 30 * 24, a: 8 };   // a trainee isn't signed out for being idle; a trainer's sign-in lasts 8 hours of no use
const OPEN = new Set(["/lsh-logo-dark.svg", "/favicon.png"]);

const enc = new TextEncoder();
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const secretOf = (env) => String(env.PORTAL_SSO_SECRET || "").trim();
async function hmac(secret, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}
function same(a, b) {
  a = String(a); b = String(b); if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const parse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/* ---------- KV, under this program's prefix ---------- */
const kvOf = (env) => ({
  get: async (k) => parse((await env.LSH_KV.get(PREFIX + k)) || "null"),
  put: (k, v, o) => env.LSH_KV.put(PREFIX + k, JSON.stringify(v), o)
});

/* ---------- trainee ids: the same rule as every LSH program (candidateIds) ---------- */
const slugPart = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const realDay = (mm, dd, yy) => { const d = new Date(Date.UTC(2000 + yy, mm - 1, dd)); return mm >= 1 && mm <= 12 && dd >= 1 && d.getUTCMonth() === mm - 1; };
export function canonicalBatch(raw) {
  const m = /^B?(\d{2})(\d{2})(\d{4}|\d{2})(?:LSH[A-Z]*\d+)?$/.exec(String(raw || "").toUpperCase().replace(/[\s\-]/g, ""));
  if (!m) return "";
  const yy = m[3].slice(-2);
  return realDay(+m[1], +m[2], +yy) || realDay(+m[2], +m[1], +yy) ? `B${m[1]}${m[2]}${yy}` : "";
}
export function traineeId(name, batch) {
  let slug = slugPart(name).slice(0, 40);
  if (!slug) { let h = 0; for (const c of String(name || "")) h = (h * 31 + c.codePointAt(0)) >>> 0; slug = "trainee-" + h.toString(36); }
  const b = slugPart(canonicalBatch(batch) || batch).slice(0, 20);
  return b ? `${slug}--${b}` : slug;
}

/* ---------- the Portal's ticket ---------- */
async function readTicket(env, ticket) {
  const secret = secretOf(env);
  if (!secret) return { code: "portal-secret-missing" };
  const [body, sig, more] = String(ticket || "").split(".");
  if (!body || !sig || more !== undefined) return { code: "format" };
  if (!same(await hmac("portal-sso:" + secret, body), sig)) return { code: "signature" };
  let t; try { t = JSON.parse(fromB64(body)); } catch (e) { return { code: "format" }; }
  const exp = Number(t && t.exp);
  if (!exp || Date.now() > exp || exp - Date.now() > TICKET_MAX_MS) return { code: "expired" };
  if (String(t.p || "") !== TOPIC) return { code: "audience" };   // made for another program
  // a ticket works once: its signature is remembered for longer than it lives
  const used = PREFIX + "sso-used:" + sig.slice(0, 43);
  if (await env.LSH_KV.get(used)) return { code: "used" };
  await env.LSH_KV.put(used, "1", { expirationTtl: 660 });
  if (t.r === "s") return { system: true };
  if (t.r === "a") return { admin: true, name: String(t.n || "Trainer").trim().slice(0, 60) };
  const first = String(t.first || "").trim(), last = String(t.last || "").trim(), batch = String(t.b || "").trim();
  return first && last && batch ? { first, last, batch, name: `${first} ${last}` } : { code: "format" };
}
const WHY = {
  "portal-secret-missing": [503, "This program isn't connected to the LSH Training Portal yet. Please tell your administrator: PORTAL_SSO_SECRET needs to be set on this program's Worker, to the same value as the Portal's."],
  signature: [401, "The LSH Training Portal couldn't be verified. Please tell your administrator: the Portal and this program need the same sign-in secret."],
  audience: [401, "This sign-in link was made for another program. Open AI Proficiency Training from the LSH Academy Index."],
  used: [401, "This sign-in link was already used. Open the program again from the LSH Academy Index."],
  expired: [401, "This sign-in link has expired. Open the program again from the LSH Academy Index."],
  format: [401, "This sign-in link isn't complete. Open the program again from the LSH Academy Index."],
  "access-offboarded": [403, "Your access to this program has been revoked. Contact your trainer if you believe this is a mistake."]
};

/* ---------- the session cookie: role.subject.expiry.signature ---------- */
const sign = (env, body) => hmac("ai-session:" + secretOf(env), body);
async function cookieFor(env, role, subject) {
  const body = `${role}.${encodeURIComponent(subject).replace(/\./g, "%2E")}.${Date.now() + HOURS[role] * 3600e3}`;
  return `${COOKIE}=${body}.${await sign(env, body)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${HOURS[role] * 3600}`;
}
async function sessionOf(env, request) {
  if (!secretOf(env)) return null;
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  const p = m ? m[1].split(".") : [];
  if (p.length !== 4 || !HOURS[p[0]] || !(Date.now() < Number(p[2]))) return null;
  if (!same(await sign(env, p.slice(0, 3).join(".")), p[3])) return null;
  return { role: p[0], id: decodeURIComponent(p[1]), renew: Number(p[2]) - Date.now() < HOURS[p[0]] * 3600e3 * 0.75 };
}

/* ---------- 🚫 whoever the Portal closed access for ---------- */
let blocked = { at: 0, ids: {} };
async function isBlocked(env, id, fresh) {
  if (fresh || Date.now() - blocked.at > 60000) {
    const v = await kvOf(env).get("access:blocked").catch(() => null);
    blocked = { at: Date.now(), ids: isObj(v) && isObj(v.ids) ? v.ids : {} };
  }
  return !!blocked.ids[id];
}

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
async function timeIn(env, id, rec) {
  const now = new Date(), g = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  const kv = kvOf(env), key = `checkin:${g.year}-${g.month}-${g.day}:${id}`;
  if (await kv.get(key)) return;
  const v = { timeIn: `${g.hour}:${g.minute}`, at: now.toISOString(), name: String(rec.name || id).slice(0, 80), batch: String(rec.batch || "").slice(0, 24), training: "" };
  await kv.put(key, v, { expirationTtl: 40 * 86400, metadata: { t: v.timeIn, at: v.at, n: v.name, b: v.batch, tr: "" } });
}
async function openTrainee(env, who) {
  const kv = kvOf(env), id = traineeId(who.name, who.batch);
  if (await isBlocked(env, id, true)) return { code: "access-offboarded" };
  const old = await kv.get("trainee:" + id);
  if (old && (old.archived || old.rejected)) return { code: "access-offboarded" };
  const rec = { registeredAt: new Date().toISOString(), dayProgress: {}, ...(old || {}), id, name: who.name, firstName: who.first, lastName: who.last, batch: canonicalBatch(who.batch) || who.batch, approved: true, lastActive: new Date().toISOString() };
  await kv.put("trainee:" + id, rec);
  await timeIn(env, id, rec);
  return { id };
}

/* ---------- the page a visitor without a sign-in sees ---------- */
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const signInPage = (status, title, text) => new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>AI Proficiency Training</title><link rel="icon" href="/favicon.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#262A40;font-family:Inter,Arial,sans-serif;color:#171B30}main{box-sizing:border-box;width:min(460px,92vw);background:#FAF7F2;border-top:8px solid #E07A2B;padding:36px 34px;text-align:center}img{background:#262A40;padding:10px 16px;border-radius:8px}h1{font-size:24px;margin:22px 0 10px}p{font-size:17px;line-height:1.5;margin:0 0 24px}a{display:inline-block;background:#262A40;color:#fff;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:999px}a:focus-visible{outline:3px solid #E07A2B;outline-offset:3px}</style></head>
<body><main><img src="/lsh-logo-dark.svg" alt="Legal Support Help" width="120" height="74"><h1>${esc(title)}</h1><p>${esc(text)}</p><a href="${PORTAL}/programs.html">Go to LSH Academy Index</a></main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=UTF-8", "Cache-Control": "no-store" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (path === "/version") return new Response(`Deployment: ${(env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || "unknown"}\nPortal sign-in secret: ${secretOf(env) ? "set" : "not set"}\nCourse records (LSH_KV): ${env.LSH_KV ? "connected" : "not connected"}\n`, { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
      if (OPEN.has(path)) return env.ASSETS.fetch(request);

      // the Portal's sign-in check (System Management): does this program accept its ticket?
      if (path === "/api/auth/portal") {
        if (request.method !== "POST") return json({ error: "POST only" }, 405);
        const who = await readTicket(env, ((await request.json().catch(() => null)) || {}).ticket);
        if (who.code) return json({ error: WHY[who.code][1], code: who.code }, WHY[who.code][0]);
        if (!who.system) return json({ error: WHY.format[1], code: "format" }, 401);
        return json({ admin: true, token: "ok" });
      }
      // someone arriving from the Portal
      if (path === "/" && url.searchParams.has("ticket")) {
        const who = await readTicket(env, url.searchParams.get("ticket"));
        const back = (cookie) => new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store", ...(cookie ? { "Set-Cookie": cookie } : {}) } });
        // (the browser's Back button on a used link: whoever is still signed in just goes on)
        if ((who.code === "used" || who.code === "expired") && await sessionOf(env, request)) return back();
        if (who.code || who.system) { const [s, t] = WHY[who.code || "format"]; return signInPage(s, "Couldn't Open The Course", t); }
        if (who.admin) return back(await cookieFor(env, "a", who.name));
        const t = await openTrainee(env, who);
        if (t.code) return signInPage(WHY[t.code][0], "Access Revoked", WHY[t.code][1]);
        return back(await cookieFor(env, "t", t.id));
      }

      const me = await sessionOf(env, request);
      const out = me && me.role === "t" && await isBlocked(env, me.id);
      if (!me || out) {
        if (path.startsWith("/api/")) return json(out ? { error: WHY["access-offboarded"][1], code: "access-offboarded" } : { error: "Sign-in required", code: "sign-in" }, out ? 403 : 401);
        if (out) return signInPage(403, "Access Revoked", WHY["access-offboarded"][1]);
        return path === "/" ? signInPage(200, "AI Proficiency Training", "Sign in on the LSH Training Portal, then open this course from its card on the LSH Academy Index.") : new Response("Sign-in required", { status: 401, headers: { "Cache-Control": "no-store" } });
      }
      const kv = kvOf(env), renew = me.renew ? { "Set-Cookie": await cookieFor(env, me.role, me.id) } : {};

      if (path === "/api/me") {
        if (me.role === "a") return json({ role: "trainer", name: me.id, progress: mergeProgress({}, {}), days: {} }, 200, renew);
        const [rec, p] = await Promise.all([kv.get("trainee:" + me.id), kv.get("progress:" + me.id)]);
        if (!rec || rec.archived || rec.rejected) return json({ error: "Sign-in required", code: "sign-in" }, 401);
        await timeIn(env, me.id, rec);
        const progress = mergeProgress(p, {});
        return json({ role: "trainee", name: rec.name, progress, days: dayProgress(progress, rec.dayProgress) }, 200, renew);
      }
      if (path === "/api/progress") {
        if (request.method !== "POST") return json({ error: "POST only" }, 405);
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return json({ error: "Not allowed" }, 403);
        const text = await request.text();
        const inc = text.length < 20000 ? parse(text) : null;
        if (!isObj(inc)) return json({ error: "Bad request" }, 400);
        if (me.role === "a") { const p = mergeProgress({}, inc); return json({ ok: true, saved: false, days: dayProgress(p) }); }
        const [rec, old] = await Promise.all([kv.get("trainee:" + me.id), kv.get("progress:" + me.id)]);
        if (!rec || rec.archived || rec.rejected) return json({ error: "Sign-in required", code: "sign-in" }, 401);
        const p = mergeProgress(old, inc), days = dayProgress(p, rec.dayProgress);
        await kv.put("progress:" + me.id, p);
        await kv.put("trainee:" + me.id, { ...rec, dayProgress: days, lastActive: new Date().toISOString() });
        return json({ ok: true, saved: true, days, answers: p.answers });
      }
      if (path.startsWith("/api/")) return json({ error: "Not found" }, 404);
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405 });

      const res = await env.ASSETS.fetch(request), h = new Headers(res.headers);
      h.set("Cache-Control", path.startsWith("/slides/") && res.ok ? "private, max-age=3600" : "private, no-cache");
      h.set("X-Robots-Tag", "noindex");
      return new Response(res.body, { status: res.status, headers: h });
    } catch (e) {
      console.error(e && e.stack || e);
      return path.startsWith("/api/") ? json({ error: "Something went wrong. Please try again." }, 500) : signInPage(500, "Something Went Wrong", "Please try again. If it happens again, tell your trainer.");
    }
  }
};
