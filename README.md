# LSH AI Proficiency Track

The 10-day AI Proficiency and Mastery course: 200 slides with worked examples, practices, 33 knowledge checks, a final check and a capstone. It opens from its card on the LSH Academy Index.

- **Sign-in:** only through the LSH Training Portal (any signed-in person). The slides are not served to anyone else.
- **Progress:** saved to the trainee's account. A day is done when every slide was reached and every knowledge check answered. The day's score is the share of first answers that were right. The course opens where the trainee stopped.
- **Trainers** can look through everything; nothing of theirs is saved.

## Set up on Cloudflare

Workers & Pages → Create → Import a repository → this one. Keep the name `ai-proficiencytrack` and the suggested settings. Every push to `main` then deploys. There is no secret to add: the Portal checks each sign-in.

## Design

The look is the Settlement and Liens Specialist Track's: a dashboard of day cards and a lesson player that fills the window. `public/course.css` is the page, `public/deck.css` and `public/slide.css` the slides. `public/course.js` sizes each slide's words to fill it.

## Change the course

- `source/slides/<id>.html` is one slide each; `source/course.json` has the days, their icons and themes, and the order.
- Then run `npm run build` and commit what it changed (`public/slides.js` and `worker/course.js`).
- `npm ci && npm test` checks the sign-in, the saving, and that every slide fits one screen at five window sizes and on a phone (once: `npx playwright install chromium`).
- **This repository is public.** Never add speaker notes, practice answer keys, passwords or client information. The build and the tests refuse speaker notes.
- Product details, court figures and prices in the slides were checked on December 29, 2026. Check them again before each new group.

## How it fits the Portal

The Academy Index card opens the Portal's `/api/launch?tool=aitrack`, and `worker/index.js` has the Portal check the ticket it is given, as the Website Management and Social Media Management tracks do. Progress is in the shared `LSH_KV`, under `aitrack:`.
