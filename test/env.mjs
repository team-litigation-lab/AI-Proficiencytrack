// A stand-in for Cloudflare: the KV namespace in memory, the files of public/, and the Portal's ticket (its makeTicket).
import fs from "node:fs";
import crypto from "node:crypto";
export const SECRET = "test-secret";
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", webp: "image/webp" };
export function makeEnv(secret = SECRET) {
  const store = new Map();
  return { store, PORTAL_SSO_SECRET: secret,
    LSH_KV: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, String(v)) },
    ASSETS: { fetch: async (r) => { let p = new URL(r.url).pathname; if (p === "/") p = "/index.html"; const f = "public" + p;
      return fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f), { headers: { "Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream" } }) : new Response("not found", { status: 404 }); } } };
}
export function ticket(body, secret = SECRET) {
  const p = Buffer.from(JSON.stringify({ p: "AI PROFICIENCY TRAINING", exp: Date.now() + 300000, j: crypto.randomBytes(6).toString("hex"), ...body })).toString("base64url");
  return p + "." + crypto.createHmac("sha256", "portal-sso:" + secret).update(p).digest("base64url");
}
