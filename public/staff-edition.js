/* 🧑‍💼 The staff edition's words. Staff take this course on their own, so a practice that needs a trainer or a partner is written here so one
   person can do it. course.js puts these in place of the trainee wording when /api/me says staff; everything else is the same slides
   (slides.js, made from source/). This repository is public: no answers here. */
(function () {
    const { slides } = window.COURSE, set = (t, sel, html) => { const e = t.querySelector(sel); if (e) e.innerHTML = html; };
    const SWAP = [['Fictional scenario. Your trainer has the answer key.', 'Fictional scenario.'], ['How The Capstone Is Marked', 'Check Your Capstone Against This'], ['>Presentation<', '>Clarity<'], ['Clear, on time, honest about limits', 'Clear, short, honest about limits'], ['Pass: 80 of 100', 'Aim for 80 of 100'], ['Present one tested workflow in the capstone.', 'Test one workflow and defend it in the capstone.'], ['<h3>Test With A Colleague</h3>', '<h3>Test It As A Stranger Would</h3>'], ['ask a colleague to use your skill without any help from you, and watch.', 'use your skill on a new fictional case, following only what you wrote.']];
    const TEXT = {
        pm3: {
            brief: '<p>Pick two assistants LSH allows you to use. <b>Only one?</b> Run the task in two new chats, the second with a better prompt of your own, and compare those.</p><p>Give both the same task: <b>“Rewrite this for a worried client at an 8th-grade reading level, in under 120 words. Do not change any fact.”</b></p><p><b>Text:</b> “Please be advised that your independent medical examination has been rescheduled to February 9 at 10:15 a.m. Failure to attend may adversely affect your claim. Kindly furnish photo identification upon arrival and refrain from volunteering information regarding the matter.”</p>',
            steps: { 3: ['Score Them Again', 'Take a break, hide your first scores, and score both once more. Did they match? If not, why?'] } },
        pm7: { steps: { 1: ['List The Steps', 'In order, one line each: planner, executors, critic, human gate.'] } },
        pm8: {
            brief: '<p><b>Step 1. Spot repetition:</b> choose a task you do at least three times a week.</p><p><b>Step 2. Codify rules:</b> write what a careful colleague would need to know.</p><p><b>Step 3. Attach tools:</b> give it only the files or access it needs. Often that is none.</p><p><b>Step 4. Test and finish:</b> run five fictional cases, fix, then hand it in here.</p><p>No approved tool with skills? Write it as a saved prompt.</p>',
            steps: { 4: ['Finish It', 'Paste the final skill or prompt, with its owner, the date and your test results.'], 3: ['Read It As A Stranger', 'Could a colleague use it without asking you? List what they would ask, then fix it.'] } },
        capstone: {
            brief: '<p>Choose one: <b>intake summary</b>, <b>document checklist</b> or <b>appointment letters</b>.</p><p>Use fictional data only. Allow <b>90 minutes</b>.</p><p>Then the managing attorney asks: <b>“What happens when it is wrong?”</b> Your answer goes in step 3.</p>',
            steps: { 3: ['Protect It', 'Data level, human gate, failure plan. Then answer the managing attorney in three sentences.'] }
        }
    };
    window.LSH_STAFF = {
        CHECK: ['Every step has an answer, and each fact in it comes from the scenario or the lesson.', 'No client information went into an AI tool: fictional data only.', 'Anything an AI wrote was checked against its source before you used it.', 'Whatever is the attorney’s decision is asked, not decided.'],
        check: (id) => window.LSH_STAFF.CHECK.map((c, i) => ((TEXT[id] || {}).check || {})[i] || c),
        apply() {
            slides.forEach((s) => {
                const t = document.createElement('template'); t.innerHTML = s.html;
                const sec = t.content.firstElementChild, w = TEXT[s.id];
                if (w && w.brief) sec.querySelector('.panel').innerHTML = `<p class="tag">${sec.querySelector('.panel .tag').textContent}</p>${w.brief}`;
                if (w) Object.entries(w.steps).forEach(([i, [h, p]]) => { const b = sec.querySelectorAll('.step-body')[i - 1]; set(b, 'h3', h); set(b, 'p', p); });
                s.html = SWAP.reduce((h, [a, b]) => h.split(a).join(b), sec.outerHTML);
                s.title = SWAP.reduce((h, [a, b]) => h.split(a).join(b), s.title);
            });
            document.body.classList.add('staff'); document.title += ' · Staff CLE';
            document.querySelector('#home .hero p').textContent = '10 days at your own pace: prompting, checking, legal support work, agents and responsible AI.';
            document.querySelector('#hub .hero p').textContent = 'One hands-on task a day. Do it, write your answers, hand it in, then check it yourself.';
            const a = document.querySelector('.top nav a'); a.href += '?index=staff'; a.innerHTML = '🎓 Staff CLE Index';
        }
    };
})();
