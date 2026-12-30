# LSH AI Proficiency Track

The 10-day AI Proficiency and Mastery course: 199 slides with worked examples, practices, 33 knowledge checks, a final check and a capstone. It opens from its card on the LSH Academy Index.

- **Sign-in:** only through the LSH Training Portal (any signed-in person). The slides are not served to anyone else.
- **Progress:** saved to the trainee's account. A day is done when its lesson is read, its Practice Lab is handed in and its Knowledge Check is passed (80). A day's checks are scored on the first answers; they can be tried again, and the best try counts.
- **A day is three linked pages**, as in the Settlement and Liens Specialist Track: the Lesson (`#day3-1`), its Practice Lab (`#day3-practice`: a box for each step, handed in to the trainer) and its Knowledge Check (`#day3-check`: one question at a time, then the result). The row at the top links them. `#practice` lists every Practice Lab. The build refuses a slide on the wrong page or in the wrong day.
- **Scorecards:** the standard LSH Scorecard (`public/lsh-scorecard.js`, the same file as the other courses'; `public/scorecard.js` plugs this course in). A day is its knowledge checks and its practice; 80 passes. Trainers open Scorecards to see every trainee, read what they handed in, score the practices (out of 15; the capstone out of 100), write feedback and download it. A trainee sees only their own.
- **Trainers** can look through everything; nothing of theirs is saved.

## Set up on Cloudflare

Workers & Pages → Create → Import a repository → this one. Keep the name `ai-proficiencytrack` and the suggested settings. Every push to `main` then deploys. There is no secret to add: the Portal checks each sign-in.

## Design

The look is the Settlement and Liens Specialist Track's: a dashboard of day cards and a lesson player that fills the window. `public/course.css` is the page, `public/deck.css` and `public/slide.css` the slides. `public/course.js` sizes each slide's words to fill it.

## Change the course

- `source/slides/<id>.html` is one slide each; `source/course.json` has the days, their icons and themes, and what is on each page (`lesson`, `practice`, `checks`).
- Then run `npm run build` and commit what it changed (`public/slides.js` and `worker/course.js`).
- `npm ci && npm test` checks the sign-in, the saving, and that every slide fits one screen at five window sizes and on a phone (once: `npx playwright install chromium`).
- **This repository is public.** Never add speaker notes, practice answer keys, passwords or client information. The build and the tests refuse speaker notes.
- Product details, court figures and prices in the slides were checked on December 29, 2026. Check them again before each new group.

## How it fits the Portal

The Academy Index card opens the Portal's `/api/launch?tool=aitrack`, and `worker/index.js` has the Portal check the ticket it is given, as the Website Management and Social Media Management tracks do. Progress is in the shared `LSH_KV`, under `aitrack:`.
