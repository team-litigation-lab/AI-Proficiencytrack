/* 🏅 This course on the standard LSH Scorecard (lsh-scorecard.js, the same file as the Settlement and Liens Specialist Track's).
   A day has two graded pieces: its knowledge checks (scored by the course, the best try) and its practice (scored by a trainer, here).
   A day's score is the average of the pieces graded so far, 80 passes, and a piece under 80 needs work: that track's rules. */
(function () {
    const { days, slides } = window.COURSE, PASS = 80, fin = (v) => typeof v === 'number' && isFinite(v);
    const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const quiz = (d) => slides.slice(d.checks.from - 1, d.checks.to), size = (d) => d.to - d.from + 1;
    const say = (s) => { const t = document.createElement('div'); t.innerHTML = (s.html.match(/<div class="answer[^>]*>([\s\S]*?)<\/div>/) || ['', ''])[1]; return t.textContent.replace(/^\s*Answer: [A-D]\.\s*/, '').trim(); };
    const when = (at) => { const d = new Date(at); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
    const KC = 'Knowledge Checks', FINAL = 'Final Knowledge Check';
    const DIMS = [{ id: 'ai', icon: '🧠', label: 'AI Foundations & Tool Choice' }, { id: 'pr', icon: '✍️', label: 'Prompting & Workflow Design' }, { id: 'ck', icon: '🔎', label: 'Checking & Legal Accuracy' }, { id: 'sf', icon: '🛡️', label: 'Responsible & Safe Use' }];
    const FEEDS = [['ai'], ['pr'], ['ai'], ['ck'], ['ck'], ['pr', 'ck'], ['pr'], ['pr', 'sf'], ['pr', 'sf'], ['sf']];

    let staff = false;   // 🧑‍💼 the staff edition: a practice counts when it is handed in; nobody scores it
    function compute(rec, extra) {
        const p = extra['progress:' + rec.id] || {}, m = extra['marks:' + rec.id] || {}, seen = p.seen || {}, ans = p.answers || {}, best = p.best || {}, marks = m.scores || {};
        const out = days.map((d, i) => {
            const n = i + 1, qs = quiz(d), given = qs.filter((q) => ans[q.id]), right = given.filter((q) => ans[q.id] === q.key), wrong = given.filter((q) => ans[q.id] !== q.key), tries = (p.runs || {})[n] || 0, mark = marks[n], work = (p.work || {})[n], sent = work && work.sent;
            const pieces = [
                { name: n === 10 ? FINAL : KC, sub: `${qs.length} questions, scored by the course`, score: fin(best[n]) ? best[n] : null, dims: FEEDS[i],
                    why: fin(best[n]) ? [given.length === qs.length ? `${right.length} of ${qs.length} right on the latest try.` : `A new try is under way: ${given.length} of ${qs.length} answered.`, tries ? `Best score of ${tries + (given.length === qs.length ? 1 : 0)} finished tries.` : 'First try.'] : [given.length ? `${given.length} of ${qs.length} answered so far.` : 'Not answered yet, so it isn’t in the day’s score.'],
                    great: right.map((q) => q.title), wrong: wrong.map((q) => `${q.title} Chose ${ans[q.id]}; the answer is ${q.key}.`), better: wrong.map(say) },
                { name: `${n === 10 ? 'Capstone' : 'Practice'}: ${d.practice}`, sub: `Out of ${d.outOf}, scored by a trainer`, score: mark && fin(mark.score) ? Math.round(100 * mark.score / d.outOf) : null, work, dims: FEEDS[i],
                    why: mark ? [`${mark.score} of ${d.outOf} points${mark.by ? `, from ${mark.by}` : ''}${mark.at ? `, ${when(mark.at)}` : ''}.`] : [sent ? `Handed in ${when(sent)}. Waiting for a trainer’s score, so it isn’t in the day’s score yet.` : work ? 'Started, not handed in yet.' : 'Not handed in yet, so it isn’t in the day’s score.'], great: [], wrong: [], better: [] }
            ];
            const lab = pieces[1]; if (staff) pieces.pop();   // (said beside the slides instead: it has no score to show)
            const scored = pieces.filter((x) => fin(x.score)), low = scored.filter((x) => x.score < PASS), missing = pieces.filter((x) => !fin(x.score)).concat(staff && !sent ? [lab] : []), reached = Math.min(size(d), seen[n] || 0), read = reached >= size(d);
            const score = scored.length ? Math.round(scored.reduce((t, x) => t + x.score, 0) / scored.length) : null, short = (x) => x.name.replace(/:.*/, '').toLowerCase();
            const result = low.length ? 'Needs work' : read && !missing.length ? 'Passed' : reached || scored.length || given.length || work ? 'In progress' : 'Not started';
            const todo = [missing.length ? `Still to do: ${missing.map((x) => short(x) + (x === pieces[1] && sent ? ' (handed in, waiting for a trainer)' : '')).join(' and ')}.` : '', read ? '' : 'Finish the day’s slides.'].filter(Boolean).join(' ');
            const remark = result === 'Passed' ? (score >= 95 ? 'Excellent: every piece well above the pass mark.' : 'Passed: every graded piece is at the pass mark or above.')
                : result === 'Needs work' ? `Below ${PASS}: ${low.map((x) => `${short(x)} (${x.score})`).join(' and ')}. Go back over the feedback and try again.` : result === 'In progress' ? todo : '';
            return { n, score, result, remark, progress: `📚 Slides ${reached} / ${size(d)}${staff ? ` · 🧪 Practice ${sent ? `handed in ${when(sent)}` : work ? 'started' : 'not started'}` : ''}`, pieces };
        });
        const got = out.filter((d) => fin(d.score));
        return { days: out, overall: got.length ? Math.round(got.reduce((t, d) => t + d.score, 0) / got.length) : null,
            result: out.every((d) => d.result === 'Passed') ? (staff ? 'Completed' : 'Ready for certification') : out.some((d) => d.result === 'Needs work') ? 'Needs work' : out.some((d) => d.result !== 'Not started') ? 'In progress' : 'Not started' };
    }

    let box = null, trainer = false, all = {}, busy = false;
    const signedOut = (r) => { if (r.status === 401) location.replace('/'); return r; };
    const read = async (u) => { const r = signedOut(await fetch(u, { cache: 'no-store' })); if (!r.ok) throw new Error('try again'); return r.json(); };
    const send = async (body) => { const r = signedOut(await fetch('/api/marks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'try again'); if (all[body.id]) all[body.id].marks = d.marks; return d; };
    const rec = (t) => ({ id: t.id, name: t.name, batch: t.batch, approved: true });
    const part = (k) => { const [kind, id] = k.split(/:(.*)/), t = all[id]; return !t ? null : kind === 'trainee' ? rec(t) : kind === 'progress' ? t.progress : kind === 'marks' ? t.marks : kind === 'scfb' ? { pieces: t.marks.pieces } : null; };

    // ✍️ the trainer's scores for the practices of the trainee whose card is open
    function marksHtml(id) {
        const t = all[id]; if (!t) return '';
        return `<section class="lsc-sec marks" data-id="${E(id)}"><h3>✍️ Score The Practices <span>${E(t.name)}</span></h3><form class="marks-g">${days.map((d, i) => { const m = (t.marks.scores || {})[i + 1], w = (t.progress.work || {})[i + 1];
            return `<label><span><b>Day ${i + 1}</b> ${E(d.practice)}${w ? `<button type="button" class="see" data-work="${i + 1}">${w.sent ? `📄 Read their work · ${when(w.sent)}` : '📝 Started, not handed in'}</button>` : '<small>Not handed in</small>'}</span><span class="n"><input type="number" name="${i + 1}" min="0" max="${d.outOf}" step="any" inputmode="decimal" value="${m ? E(m.score) : ''}" aria-label="Day ${i + 1}, ${E(d.practice)}, out of ${d.outOf}"> / ${d.outOf}</span></label>`; }).join('')}
            <div class="go"><button type="submit" class="gold">Save Scores</button><small role="status">Leave a box empty until the practice is done. ${E(t.name.split(' ')[0])} sees the score on their Scorecard.</small></div></form></section>`;
    }
    function draw() {
        if (!box || box.hidden || busy) return;
        if (box.contains(document.activeElement) && document.activeElement.closest('.marks')) return;   // (a trainer typing a score isn't interrupted)
        const top = box.scrollTop, html = (trainer ? LSHScorecard.adminHtml() : LSHScorecard.mineHtml())
            .replace("the day's score, every activity of the day (one not done counts as 0)", "the day's score, the average of its graded pieces (a piece not graded yet is left out, not counted as 0)").replace('Overall = the average of the days;', 'Overall = the average of the days that have a score;');
        box.innerHTML = staff ? html.replace(/<span>🧩 [^<]*<\/span>/g, '').replace(/<span>1 trainee<\/span>|1 trainee/, '').replace(/>Trainee</g, '>Name<').replace(/the trainee's card/g, 'the card below') : html; const card = trainer && box.querySelector('.lsc-card'); if (card) card.insertAdjacentHTML('beforebegin', marksHtml(card.id.slice(9)));
        box.scrollTop = top;
    }
    LSHScorecard.setup({
        course: 'AI Proficiency Training', pass: PASS, dims: DIMS, compute, days: () => days.map((d, i) => ({ n: i + 1, title: d.title })), keys: (id) => ['progress:' + id, 'marks:' + id], redraw: draw,
        list: async (prefix) => { if (prefix !== 'trainee:' || (staff && !trainer)) return []; all = Object.fromEntries((await read('/api/trainees')).trainees.map((t) => [t.id, t])); return Object.keys(all).map((id) => prefix + id); },
        getMany: async (keys) => keys.map(part),
        me: async () => { const t = await read('/api/me'); window.LSHCourseScores.marks(t.marks); all = { [t.id]: t }; return { rec: rec(t), extra: { ['progress:' + t.id]: t.progress, ['marks:' + t.id]: t.marks, ['scfb:' + t.id]: { pieces: t.marks.pieces } } }; },
        set: (key, fb) => send({ id: key.slice(5), pieces: fb.pieces })
    });
    window.LSHCourseScores = {
        compute,
        setup(isTrainer, isStaff) { trainer = isTrainer; staff = !!isStaff; },
        open(el) {
            if (!box) {
                box = el;
                box.addEventListener('click', (e) => { const b = e.target.closest('[data-work]'); if (!b) return; e.preventDefault(); const t = all[b.closest('.marks').dataset.id], n = +b.dataset.work; window.LSHCourseScores.read(t.name, n, t.progress.work[n]); });
                box.addEventListener('submit', async (e) => {
                    const f = e.target.closest('.marks-g'); if (!f) return; e.preventDefault();
                    const id = f.parentElement.dataset.id, note = f.querySelector('small'), b = f.querySelector('button'), scores = {};
                    for (const i of f.querySelectorAll('input')) scores[i.name] = i.value.trim() === '' ? null : Number(i.value);
                    b.disabled = true; busy = true; note.className = ''; note.textContent = 'Saving…';
                    try { await send({ id, scores }); busy = false; document.activeElement.blur(); await LSHScorecard.reload(); draw(); const n = box.querySelector('.marks small'); if (n) { n.className = 'ok'; n.textContent = 'Saved ✓'; } }
                    catch (err) { note.className = 'no'; note.textContent = `Not saved: ${err.message}`; }
                    busy = false; b.disabled = false;
                });
            }
            LSHScorecard.refresh(); draw(); box.scrollTop = 0;
        }
    };
})();
