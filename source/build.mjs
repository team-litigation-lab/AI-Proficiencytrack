/* Puts the course together from source/: writes public/slides.js (the slides) and worker/course.js (the days and the answer key).
   Run from the repository root after any change:  npm run build  */
import fs from "node:fs";
const { days } = JSON.parse(fs.readFileSync("source/course.json", "utf8")), all = (d) => [...d.lesson, ...d.practice, ...d.checks], order = days.flatMap(all);
if (new Set(order).size !== order.length) throw new Error("source/course.json lists a slide twice");
const words = (h) => h.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const inside = (html, re) => words((html.match(re) || [, ""])[1]);
const slides = [], key = {}, spans = []; let n = 0;
days.forEach((day, d) => {
  // a day stands on its own: it opens with its title and goals, and only its own numbered slides are in it
  const own = all(day).filter((id) => /^(m|goals|pm|recap)\d+$/.test(id));
  if (day.lesson[0] !== `m${d + 1}` || day.lesson[1] !== `goals${d + 1}` || own.some((id) => id.replace(/\D+/, "") !== String(d + 1))) throw new Error(`Day ${d + 1}: its title, then its goals, then only its own slides`);
  // its three pages: the lesson, the Practice Lab, the knowledge check
  for (const id of all(day)) {
    const html = fs.readFileSync(`source/slides/${id}.html`, "utf8").trim();
    // this repository is public: speaker notes and practice answer keys are never kept here
    if (/<aside|speaker notes/i.test(html)) throw new Error(`${id}: take the speaker notes out`);
    if (!new RegExp(`^<section id="${id}"`).test(html)) throw new Error(`${id}: the file is one <section id="${id}">`);
    const kind = /class="quiz/.test(html) ? "quiz" : /class="divider/.test(html) ? "day" : /^(pm\d+|capstone)$/.test(id) ? "practice" : /^recap/.test(id) ? "recap" : /^goals/.test(id) ? "goals" : id === "rubric" ? "rubric" : "lesson", should = day.checks.includes(id) ? "quiz" : day.practice.includes(id) ? /practice|rubric/ : /lesson|day|goals|recap/;
    if (!new RegExp(`^(${should.source || should})$`).test(kind)) throw new Error(`${id}: a ${kind} slide is on the wrong page of Day ${d + 1}`);
    const s = { id, kind, topic: inside(html, /<p class="eyebrow">([\s\S]*?)<\/p>/), title: inside(html, kind === "quiz" ? /<p class="q">([\s\S]*?)<\/p>/ : /<h[12][^>]*>([\s\S]*?)<\/h[12]>/), html };
    if (kind === "quiz") s.topic = s.topic.replace("knowledge check", "Knowledge Check");
    if (!s.title) throw new Error(`${id}: no title`);
    if (kind === "quiz") {
      s.key = (html.match(/<b>Answer: ([A-D])\.<\/b>/) || [])[1]; if (!s.key) throw new Error(`${id}: the answer should start "Answer: X."`);
      key[id] = { day: d + 1, answer: s.key };
    }
    slides.push(s);
  }
  const mark = slides.filter((s) => s.kind === "practice" && day.practice.includes(s.id)); if (mark.length !== 1) throw new Error(`Day ${d + 1} should have one practice`);
  spans.push({ practice: mark[0].title, outOf: mark[0].id === "capstone" ? 100 : 15, title: day.title, icon: day.icon, theme: day.theme, from: n + 1, to: (n += day.lesson.length), lab: n + 1, checks: { from: (n += day.practice.length) + 1, to: (n += day.checks.length) } });
});
const made = "/* Made by source/build.mjs: change source/ and build again, not this file. */\n", line = (o) => JSON.stringify(o).replace(/<\//g, "<\\/");
fs.writeFileSync("public/slides.js", `${made}window.COURSE = { days: [\n${spans.map(line).join(",\n")}\n], slides: [\n${slides.map(line).join(",\n")}\n] };\n`);
fs.writeFileSync("worker/course.js", `${made}export const DAYS = ${JSON.stringify(spans.map(({ from, to, outOf }) => ({ from, to, outOf })))};\nexport const KEY = ${JSON.stringify(key)};\n`);
console.log(`${slides.length} slides, ${Object.keys(key).length} knowledge checks, ${days.length} days.`);
