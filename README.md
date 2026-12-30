# LSH AI Proficiency Track

The 10-day AI Proficiency and Mastery course: 200 slides with worked examples, practices, 33 knowledge checks, a final check and a capstone. It opens from its card on the LSH Academy Index.

- **Sign-in:** only through the LSH Training Portal (program `AI PROFICIENCY TRAINING`). The slides are not served to anyone else.
- **Progress:** saved to the trainee's account. A day is done when every slide was reached and every knowledge check answered. The day's score is the share of first answers that were right. Trainers see both on the Portal, in Trainee Progress.
- **Trainers** can look through everything; nothing of theirs is saved.

## Set up on Cloudflare

1. Workers & Pages → Create → Import a repository → this one. Keep the name `ai-proficiencytrack` and the suggested settings. Every push to `main` then deploys.
2. In the new Worker: Settings → Variables and Secrets → add the secret `PORTAL_SSO_SECRET`, with the same value as the Training Portal's.
3. Open `/version` on the site: it says whether the secret is set and the records are connected.

## Change the course

- `source/slides/<id>.html` is one slide each, `source/slides.css` their look, `source/course.json` the days and the order.
- Then run `npm ci && npm run build` (once: `npx playwright install chromium`). It draws the slides again, stops if text doesn't fit, and writes `public/slides-data.js` and `worker/course.js`. Commit what it changed.
- `npm test` checks the sign-in, the saving and every slide in a browser.
- **This repository is public.** Never add speaker notes, practice answer keys, passwords or client information. The build and the tests refuse speaker notes.
- Product details, court figures and prices in the slides were checked on December 29, 2026. Check them again before each new group.

## How it fits the Portal

The records follow `COURSE-PROGRAMS.md` in the Training-Portal repository: shared `LSH_KV`, keys under `ai:`. `worker/index.js` explains each one.
