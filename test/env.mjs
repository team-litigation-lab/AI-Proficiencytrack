// A stand-in for Cloudflare: the KV namespace in memory, the files of public/, and the Portal's /api/verify-ticket.
import fs from "node:fs";
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webp: "image/webp" };
export function makeEnv() {
  const store = new Map();
  return { store,
    LSH_KV: { get: async (k) => Array.isArray(k) ? new Map(k.map((x) => [x, store.get(x) ?? null])) : store.get(k) ?? null,
      list: async ({ prefix, cursor }) => { const all = [...store.keys()].filter((k) => k.startsWith(prefix)).sort(), i = +(cursor || 0), done = i + 2 >= all.length; return { keys: all.slice(i, i + 2).map((name) => ({ name })), list_complete: done, ...(done ? {} : { cursor: String(i + 2) }) }; }, put: async (k, v) => void store.set(k, String(v)), delete: async (k) => void store.delete(k) },
    ASSETS: { fetch: async (r) => { let p = new URL(r.url).pathname; if (p === "/") p = "/index.html"; const f = "public" + p;
      return fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f), { headers: { "Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream" } }) : new Response("not found", { status: 404 }); } } };
}
// the Portal: a ticket is whatever answer the test wants its check to give
const real = globalThis.fetch; let n = 0; const answers = new Map();
export const ticket = (answer) => { const t = "ticket-" + ++n; answers.set(t, answer); return t; };
globalThis.fetch = async (u, o) => {
  if (String(u) !== "https://cm-training-activity.pages.dev/api/verify-ticket") return real(u, o);
  const a = answers.get(JSON.parse(o.body).ticket);
  if (a === "down") throw new Error("offline");
  return new Response(JSON.stringify(a || { ok: false, code: "signature" }), { status: a ? 200 : 401 });
};
export const trainee = (o = {}) => ({ ok: true, first: "Ana", last: "Cruz", batch: "B100926", full: "Ana Cruz", u: "7", p: "aitrack", ...o });
export const trainer = { ok: true, admin: true, name: "Coach", p: "aitrack" };
