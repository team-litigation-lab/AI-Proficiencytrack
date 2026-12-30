/* Builds the course from source/: draws every slide (public/slides/<id>.webp, and <id>-answer.webp for a knowledge check), and
   writes the words and the answer key (public/slides-data.js, worker/course.js).
   Run from the repository root after any change:  npm ci && npm run build
   Chrome: set CHROMIUM_PATH, or run `npx playwright install chromium` once. `npm run build -- q1 cover` draws only those slides. */
import fs from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";

const read = (f) => fs.readFileSync(f, "utf8"), only = process.argv.slice(2);
const { days } = JSON.parse(read("source/course.json")), order = days.flatMap((d) => d.slides);
if (new Set(order).size !== order.length) throw new Error("source/course.json lists a slide twice");
const font = (name, pkg, w) => ["latin-ext", "latin"].map((s) => `@font-face{font-family:'${name}';font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-${s}-${w}-normal.woff2`).toString("base64")}) format('woff2');${s === "latin" ? "unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;" : ""}}`).join("");
const css = [400, 600, 700, 800].map((w) => font("Poppins", "poppins", w) + font("Inter", "inter", w)).join("")
  + "body{margin:0}section{box-sizing:border-box;width:1920px;height:1080px;position:relative;overflow:hidden}x-shape{display:block}" + read("source/slides.css") + "*{animation:none!important}";
const logo = "data:image/png;base64," + fs.readFileSync("source/logo.png").toString("base64");

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
fs.mkdirSync("public/slides", { recursive: true });
const slides = [], key = {}, problems = [];
for (const [d, day] of days.entries()) for (const id of day.slides) {
  const html = read(`source/slides/${id}.html`);
  // this repository is public: speaker notes and practice answer keys are never kept here
  if (/<aside|speaker notes/i.test(html)) throw new Error(`${id}: take the speaker notes out`);
  await page.setContent(`<style>${css}</style>${html.replaceAll('src="logo.png"', `src="${logo}"`)}`);
  await page.evaluate(() => document.fonts.ready);
  const s = await page.evaluate(() => {
    const S = document.querySelector("section"), words = (e) => e.textContent.replace(/\s+/g, " ").trim(), foot = S.querySelector(".foot");
    const over = [...S.querySelectorAll("p,li,td,h1,h2,h3,.card,.panel,.answer,.callout")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > (foot && !foot.contains(e) ? foot.getBoundingClientRect().top : 1080) + 2 || r.right > 1920; }).map((e) => words(e).slice(0, 50));
    const T = S.querySelector("h1,h2,.q"), part = S.querySelector(".part"), ans = S.querySelector(".answer"), H = [...S.querySelectorAll("th")].map((e) => e.textContent.trim());
    const copy = S.cloneNode(true); copy.querySelectorAll("br").forEach((b) => b.after(" "));
    const text = [], heads = copy.querySelector("h1,h2,.q"); let lead = "";
    const w = document.createTreeWalker(copy, 1, (e) => (e.matches(".foot,.eyebrow,.num,.answer,.part") || e === heads ? 2 : 1));
    for (let e = w.nextNode(); e; e = w.nextNode()) {
      if (e.parentElement.closest("tr,.opt")) continue;
      if (e.matches(".opt")) text.push([...e.children].map(words).join(". "));
      else if (e.matches("tr")) { if (e.querySelector("td")) { const x = [...e.children].map(words); text.push(S.id === "frontier" ? x.map((v, i) => H[i] + ": " + v).join(" · ") : x.length > 2 ? x[0] + " — " + x.slice(1).map((v, i) => H[i + 1] + ": " + v).join(" · ") : x.join(": ")); } }
      else if (e.matches("p,h3,li") && !e.parentElement.closest("p,h3,li")) {
        const t = words(e); if (!t) continue;
        if (e.matches("h3,.tag,.n,.pname,.lab") || /^\d+$/.test(t)) lead += (lead ? (/^\d+$/.test(lead) ? ". " : " · ") : "") + t;
        else { text.push(lead ? lead + (/[.?!:]$/.test(lead) ? " " : ": ") + t : t); lead = ""; }
      }
    }
    if (lead) text.push(lead);
    return { title: (part ? words(part) + ": " : "") + words(T), text, answer: ans ? words(ans) : "", over };
  });
  if (s.over.length) problems.push(`${id}: runs over (${s.over.join(" | ")})`);
  const letter = (s.answer.match(/^Answer: ([A-D])\./) || [])[1];
  if (s.answer && !letter) throw new Error(`${id}: the answer should start "Answer: X."`);
  const draw = async (f) => fs.writeFileSync(`public/slides/${f}.webp`, await sharp(await page.screenshot()).webp({ quality: 84, effort: 6 }).toBuffer());
  if (!only.length || only.includes(id)) {
    await draw(id);
    if (letter) { await page.addStyleTag({ content: ".fragment{opacity:1!important}" }); await draw(id + "-answer"); }
  }
  slides.push({ id, title: s.title, text: s.text, ...(letter ? { answer: s.answer, key: letter } : {}) });
  if (letter) key[id] = { day: d + 1, answer: letter };
}
await browser.close();
if (problems.length) throw new Error("Text doesn't fit:\n" + problems.join("\n"));
for (const f of fs.readdirSync("public/slides")) if (!order.includes(f.replace(/(-answer)?\.webp$/, ""))) fs.unlinkSync("public/slides/" + f);
let n = 0; const spans = days.map((d) => ({ title: d.title, from: n + 1, to: (n += d.slides.length) }));
const made = "/* Made by source/build.mjs: change source/ and build again, not this file. */\n";
fs.writeFileSync("public/slides-data.js", `${made}window.COURSE = {\n  days: ${JSON.stringify(spans)},\n  slides: [\n${slides.map((s) => "    " + JSON.stringify(s)).join(",\n")}\n  ]\n};\n`);
fs.writeFileSync("worker/course.js", `${made}export const DAYS = ${JSON.stringify(spans.map(({ from, to }) => ({ from, to })))};\nexport const KEY = ${JSON.stringify(key)};\n`);
console.log(`${slides.length} slides, ${Object.keys(key).length} knowledge checks, ${days.length} days.`);
