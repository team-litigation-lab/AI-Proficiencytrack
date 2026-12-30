/* The course page. A day is three pages, one linked to the next, as in the Settlement and Liens Specialist Track:
     #day3 or #day3-5     the lesson: Day 3's slides, on their own
     #day3-practice       its Practice Lab: the work, done step by step and handed in
     #day3-check          its Knowledge Check: the start and the result; #day3-check-2 is the second question
   and round them the dashboard (no address), #practice (every Practice Lab) and #scorecard. The slides come from slides.js
   (window.COURSE) and sit in a shadow root with deck.css + slide.css, so their styles and the page's never mix. A slide is as wide as
   the stage, and its words grow or shrink until they fill it. Progress is kept on the server (/api/progress); a trainer looks round
   without their own being saved. */
(async function () {
    const { days, slides } = window.COURSE, $ = (id) => document.getElementById(id), PASS = 80;
    const KIND = { lesson: 'Lesson', quiz: 'Knowledge Check', day: 'Today', goals: 'Goals', recap: 'Recap' };
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let me;
    try {
        const r = await fetch('/api/me', { cache: 'no-store' });
        if (r.status === 403) { $('who').textContent = (await r.json()).error + ' Please ask your administrator if you believe this is a mistake.'; return; }
        if (r.status === 401) return location.replace('/');   // signed out: the Portal signs them in again
        if (!r.ok) throw 0; me = await r.json();
    } catch (e) { $('who').textContent = "The course couldn't load. Check your connection and refresh the page."; return; }
    const p = me.progress, trainer = me.role === 'trainer', staff = !!me.staff; let done = me.days || {}, at = 0, view = '', day = 0;   // (day: the open day, from 0; at: the slide in the player)
    $('who').textContent = `· ${me.name}${trainer ? ' · Trainer view: your own progress is not saved' : ' · Progress saves to your account'}`;
    if (staff) window.LSH_STAFF.apply();   // 🧑‍💼 the staff edition: the same course at their own pace, with nobody scoring a practice (staff-edition.js)
    if (window.lshNoCopy) lshNoCopy.setUser({ role: me.role, name: me.name });

    const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), size = (d) => d.to - d.from + 1, quiz = (d) => range(d.checks.from, d.checks.to);
    const dayOf = (n) => days.findIndex((d) => n >= d.from && n <= d.checks.to), isQuiz = (n) => slides[n - 1].kind === 'quiz';
    const label = (n) => isQuiz(n) ? slides[n - 1].topic : slides[n - 1].title, given = (n) => p.answers[slides[n - 1].id];
    const sent = (i) => (p.work[i + 1] || {}).sent, score = (i) => (done[i + 1] || {}).score, read = (i) => (p.seen[i + 1] || 0) >= size(days[i]), passed = (i) => score(i) >= PASS;
    const when = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
    const TOTAL = days.reduce((t, d) => t + size(d), 0);
    // where to go on in a day: the lesson, then the Practice Lab, then the Knowledge Check
    const onward = (i) => { const s = p.seen[i + 1] || 0; return !read(i) ? `day${i + 1}-${Math.max(1, s)}` : !sent(i) ? `day${i + 1}-practice` : !passed(i) ? `day${i + 1}-check` : `day${i + 1}-1`; };

    /* ---------- saving: a moment after the last change, at once on an answer or when the page is left ---------- */
    let timer = 0, dirty = false, unsaved = false; const wrote = new Set();
    const soon = (ms) => { dirty = true; clearTimeout(timer); timer = setTimeout(save, ms); };
    async function save(leaving) {
        clearTimeout(timer); if (!dirty) return true; dirty = false; const ws = [...wrote]; wrote.clear();
        try {
            const body = { ...p, work: Object.fromEntries(ws.map((n) => [n, p.work[n]])) };   // (only the practices written in since the last save)
            const r = await fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: leaving === true });
            if (r.status === 401) { location.replace('/'); return false; }
            if (!r.ok) throw 0;
            done = (await r.json()).days; unsaved = false; fresh(); return true;
        } catch (e) { dirty = true; ws.forEach((n) => wrote.add(n)); if (leaving !== true) { unsaved = true; fresh(); timer = setTimeout(save, 15000); } return false; }
    }
    const fresh = () => { if (day >= 0 && !$('route').hidden) route(); if (view === 'home') draw(); else if (view === 'player') bar(); else if (view === 'lab') labNote(); else if (view === 'check') result(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
    window.addEventListener('pagehide', () => save(true));

    /* ---------- going to a page: every link is an address ---------- */
    function open(to) {
        const [, d, rest] = /^day(\d+)(?:-(.+))?$/.exec(to) || [], x = days[d - 1];
        if (view === 'lab') save();
        if (!x) { day = -1; if (to === 'practice') return go('hub', to, hub); if (to === 'scorecard' && !(staff && trainer)) return scorecard(); return go('home', '', () => { draw(); save(); }); }
        day = d - 1;
        if (rest === 'practice') return go('lab', to, lab);
        const c = /^check(?:-(\d+))?$/.exec(rest || '');
        if (c) { const n = x.checks.from + Number(c[1] || 0) - 1; return c[1] && n >= x.checks.from && n <= x.checks.to ? show(n) : go('check', `day${d}-check`, result); }
        show(Math.min(x.to, Math.max(x.from, x.from + (parseInt(rest, 10) || 1) - 1)));
    }
    function go(name, address, then) {
        view = name; if (name !== 'player') { at = 0; if (document.fullscreenElement) document.exitFullscreen(); }
        for (const id of ['home', 'hub', 'player', 'lab', 'check', 'score']) $(id).hidden = id !== name;
        for (const [id, on] of [['to-home', 'home'], ['to-hub', 'hub'], ['to-score', 'score']]) $(id).toggleAttribute('aria-current', on === name);
        $('route').hidden = !['player', 'lab', 'check'].includes(name); if (!$('route').hidden) route();
        const url = '/' + (address ? '#' + address : ''); if (location.pathname + location.hash !== url) history[address.replace(/-\d+$/, '') === last ? 'replaceState' : 'pushState'](null, '', url); last = address.replace(/-\d+$/, '');
        then(); if (name !== 'player') scrollTo(0, 0);
    }
    let last = location.hash.slice(1).replace(/-\d+$/, '');   // (a day's page is one step of the Back button, not one for each of its slides)
    const scorecard = async () => { await save(); go('score', 'scorecard', () => LSHCourseScores.open($('score'))); };

    // the day's three pages, on each of them: where you are, what is done, and the way to the others
    function route() {
        const d = day + 1, here = view === 'lab' ? 1 : view === 'check' || (at && isQuiz(at)) ? 2 : 0;
        $('route').innerHTML = `<b>Day ${d}</b>` + [['📖', 'Lesson', `day${d}-${Math.max(1, Math.min(size(days[day]), p.seen[d] || 1))}`, read(day)], ['🧪', 'Practice Lab', `day${d}-practice`, sent(day)], ['✅', 'Knowledge Check', `day${d}-check`, passed(day)]]
            .map(([ic, t, to, ok], i) => `<button type="button" data-go="${to}" class="${ok ? 'ok' : ''}"${i === here ? ' aria-current="step"' : ''}><i>${ok ? '✓' : i + 1}</i>${ic} ${t}</button>`).join('<span aria-hidden="true">→</span>');
    }

    /* ---------- the dashboard ---------- */
    function draw() {
        const seen = days.reduce((t, d, i) => t + (p.seen[i + 1] || 0), 0), labs = days.filter((d, i) => sent(i)).length, got = days.map((d, i) => score(i)).filter((s) => s >= 0), full = days.filter((d, i) => (done[i + 1] || {}).done).length;
        $('stats').innerHTML = [[Math.floor(100 * (seen + labs + days.filter((d, i) => passed(i)).length) / (TOTAL + 20)) + '%', 'Program complete'], [`${full}/10`, 'Days finished'], [`${seen}/${TOTAL}`, 'Slides reached'], [`${labs}/10`, 'Practices handed in'], [got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) + '%' : '–', 'Check score']].map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join('');
        $('days').innerHTML = days.map((d, i) => {
            const n = i + 1, ok = (done[n] || {}).done, on = p.seen[n] || p.work[n] || score(i) >= 0;
            return `<article class="day${ok ? ' done' : ''}"><div class="hd"><small>Day ${n}${ok ? ' ✓ Finished' : ''}</small><h2>${esc(d.title)}</h2></div><div class="bd"><i aria-hidden="true">${d.icon}</i><p>${esc(d.theme)}</p></div>
                <div class="ac"><button type="button" data-go="${onward(i)}" aria-label="${ok ? 'Review' : on ? 'Continue' : 'Start'} Day ${n}">${ok ? 'Review' : on ? 'Continue' : 'Start'}</button><button type="button" data-map="${i}">☰ Topics · ${size(d)}</button></div>
                <div class="ft"><button type="button" data-go="day${n}-practice">${sent(i) ? '✓' : '🧪'} Practice Lab</button><button type="button" data-go="day${n}-check">${passed(i) ? '✓' : '✅'} Check${score(i) >= 0 ? ` · ${score(i)}%` : `s · ${quiz(d).length}`}</button></div></article>`;
        }).join('');
    }

    /* ---------- 🧪 every Practice Lab ---------- */
    const mins = (i) => (slides[days[i].lab - 1].topic.match(/\d+ minutes/) || [''])[0], marked = (i) => ((me.marks || {}).scores || {})[i + 1];
    function hub() {
        $('labs').innerHTML = days.map((d, i) => {
            const m = marked(i), s = sent(i), say = trainer ? (staff ? 'Written and handed in' : `Out of ${d.outOf}`) : m ? `Scored ${m.score} / ${d.outOf}` : s ? `Handed in ${when(s)}` : p.work[i + 1] ? 'Started' : 'Not started';
            return `<article class="day${s ? ' done' : ''}"><div class="hd"><small>Day ${i + 1} · ${i === 9 ? 'Capstone' : 'Practice Lab'}</small><h2>${esc(d.practice)}</h2></div><div class="bd"><i aria-hidden="true">${d.icon}</i><p>${esc(d.title)}<br>⏱ ${mins(i)}</p></div>
                <div class="ac one"><button type="button" data-go="day${i + 1}-practice" aria-label="Open Day ${i + 1}'s Practice Lab">${trainer || (!s && !p.work[i + 1]) ? 'Open' : s ? 'Open Again' : 'Continue'} →</button></div><p class="st">${s ? '✓ ' : ''}${say}</p></article>`;
        }).join('');
    }

    /* ---------- 🧪 one day's Practice Lab: what you are given, then a box for each step, then hand it in ---------- */
    let steps = 0;
    // the words of the task and of the result: as big as the page has room for
    function grow() {
        const wide = innerWidth > 1000, max = Math.min(32, Math.max(20, innerWidth / 58));
        for (const el of document.querySelectorAll('.lab:not([hidden]) .grow')) { let s = wide ? max : 18; const box = el.closest('.fill'); el.style.fontSize = s + 'px'; while (wide && s > 15 && box.scrollHeight > box.clientHeight + 1) el.style.fontSize = (s -= .5) + 'px'; }
    }
    window.addEventListener('resize', grow); if (document.fonts) { document.fonts.ready.then(grow); document.fonts.addEventListener('loadingdone', grow); }
    function lab() {
        const d = days[day], n = day + 1, s = slides[d.lab - 1], w = p.work[n] || { a: [] }, t = document.createElement('div'); t.innerHTML = s.html;
        const given = t.querySelector('.panel'), todo = [...t.querySelectorAll('.step')], tag = given.querySelector('.tag'); if (tag) tag.remove(); steps = todo.length;
        const m = marked(day), words = (((me.marks || {}).pieces || {})[`${n}|${n === 10 ? 'Capstone' : 'Practice'}: ${d.practice}`] || {}).text;
        let rubric = ''; if (n === 10) { const r = document.createElement('div'); r.innerHTML = slides[d.lab].html; const tb = r.querySelector('table'); tb.removeAttribute('class'); tb.querySelectorAll('colgroup').forEach((x) => x.remove()); rubric = `<details><summary>📐 ${esc(slides[d.lab].title)}</summary>${tb.outerHTML}<p>${r.querySelector('.callout').textContent}</p></details>`; }
        $('lab').innerHTML = `<header class="lab-h"><div><small>${esc(s.topic)}</small><h1>${esc(s.title)}</h1></div>${m ? `<span class="badge">Score ${m.score} / ${d.outOf}</span>` : `${staff ? '' : `<span class="badge">Out of ${d.outOf}</span>`}`}</header>
            <div class="lab-b"><section class="given"><h2>📂 ${esc(tag ? tag.textContent : 'The Task')}</h2><div class="fill grow">${given.innerHTML}${rubric}${/fictional/i.test(s.html) ? '<p class="src">Fictional scenario. Never put client information here.</p>' : ''}${staff ? '<button type="button" class="btn" id="copy">📋 Copy This Text For Your AI Tool</button>' : ''}</div></section>
            <section class="todo"><h2>✍️ Your Work</h2><div>${words ? `<p class="said"><b>💬 From your trainer:</b> ${esc(words)}</p>` : ''}${todo.map((x, i) => `<label><span><i>${i + 1}</i><b>${x.querySelector('h3').innerHTML}</b> ${x.querySelector('.step-body p').innerHTML}</span><textarea data-step="${i}" maxlength="6000" rows="2" placeholder="Write or paste your answer here">${esc(w.a[i] || '')}</textarea></label>`).join('')}${staff ? `<div class="selfcheck" id="selfcheck" hidden><h3>🔎 Now Check It Yourself</h3><ul>${window.LSH_STAFF.check(s.id).map((c) => `<li>${c}</li>`).join('')}</ul><p>Found something? Change it above: it saves by itself.</p></div>` : ''}</div></section></div>
            <div class="bar"><button type="button" class="btn" data-go="day${n}-${size(d)}">← Lesson</button><p class="note" id="lab-note" role="status"></p><button type="button" class="btn hand" id="hand">📤 Hand In</button><button type="button" class="gold" data-go="day${n}-check">Knowledge Check →</button></div>`;
        labNote(); grow();
    }
    const filled = () => { const a = (p.work[day + 1] || { a: [] }).a; return range(1, steps).filter((i) => (a[i - 1] || '').trim()).length; };
    function labNote(say, bad) {
        const note = $('lab-note'), s = sent(day), k = filled(); if (!note) return;
        const boxes = [...$('lab').querySelectorAll('textarea')], gone = s && boxes.find((t) => !t.value.trim()), full = boxes.find((t) => t.value.length >= t.maxLength);
        if (!say && !unsaved && !trainer && (gone || full)) { bad = true; say = gone ? `Step ${+gone.dataset.step + 1} is empty. Your last answer stays until you write a new one.` : `Step ${+full.dataset.step + 1} is full: a box holds ${full.maxLength.toLocaleString('en-US')} characters. Check that the end of your answer is there.`; }
        note.className = 'note' + (bad || unsaved ? ' bad' : s ? ' good' : '');
        note.textContent = say || (unsaved ? 'Not saved yet. Trying again.' : trainer ? (staff ? 'Staff write here and hand it in. Nothing you type is saved.' : 'Trainees write here and hand it in. You read and score it on Scorecards.') : s ? `Handed in ${when(s)}. Changes save by themselves.` : `${k} of ${steps} steps written${k ? ' · saved as you write' : ''}`);
        $('hand').hidden = !!s || trainer; $('lab').classList.toggle('sent', !!s); if ($('selfcheck')) $('selfcheck').hidden = !s;
    }
    $('lab').addEventListener('input', (e) => {
        const i = e.target.dataset.step; if (i === undefined) return; const n = day + 1, w = p.work[n] = p.work[n] || { a: [] };
        w.a = range(0, steps - 1).map((k) => k === +i ? e.target.value : w.a[k] || ''); w.at = new Date().toISOString(); wrote.add(n); labNote(); soon(2500);
    });
    $('lab').addEventListener('click', async (e) => {
        const c = e.target.closest('#copy'); if (c) { const t = [...c.parentElement.querySelectorAll('p:not(.src)')].filter((x) => !x.closest('details')).map((x) => x.innerText.trim()).join('\n\n'); try { await navigator.clipboard.writeText(t); c.textContent = '✓ Copied'; } catch (err) { c.textContent = 'This browser wouldn’t copy it. Please type it instead.'; } return; }
        if (!e.target.closest('#hand')) return;
        if (filled() < steps) { const box = [...$('lab').querySelectorAll('textarea')].find((t) => !t.value.trim()); box.focus(); return labNote(`Write an answer for step ${+box.dataset.step + 1} first`, true); }
        const n = day + 1, w = p.work[n]; w.sent = w.at = new Date().toISOString(); wrote.add(n); dirty = true; labNote('Handing it in…'); $('hand').hidden = true; await save();
    });

    /* ---------- ✅ one day's Knowledge Check: the start, and the result ---------- */
    const why = (s) => { const t = document.createElement('div'); t.innerHTML = s.html; const a = t.querySelector('.answer'); return a ? a.textContent.replace(/^\s*Answer: [A-D]\.\s*/, '').trim() : ''; };
    const option = (s, l) => { const t = document.createElement('div'); t.innerHTML = s.html; const o = t.querySelectorAll('.opt')['ABCD'.indexOf(l)]; return o ? [...o.querySelectorAll('p')].map((x) => x.textContent).filter((x) => !/^[A-D]$/.test(x.trim())).join(' ') : ''; };
    const dot = (t) => /[.?!”]$/.test(t.trim()) ? t.trim() : t.trim() + '.';
    function result() {
        const d = days[day], n = day + 1, qs = quiz(d), did = qs.filter(given), all = did.length === qs.length, right = qs.filter((q) => given(q) === slides[q - 1].key).length, now = Math.round(100 * right / qs.length), best = Math.max(all ? now : 0, score(day) >= 0 ? score(day) : 0), ok = best >= PASS, name = n === 10 ? 'Final Knowledge Check' : 'Knowledge Check';
        const last = n === 10, go = `day${n}-check-${(all ? 0 : qs.findIndex((q) => !given(q))) + 1}`;
        const intro = `<div class="kc-start"><span class="ring">✅</span><h2>${did.length ? `${did.length} Of ${qs.length} Answered` : `${qs.length} Questions On Today’s Lesson`}</h2><p>The answer and the reason show after each one. <b>${PASS}% passes</b>, and you can take it again: your best try counts.${score(day) >= 0 ? ` Your best so far: <b>${score(day)}%</b>.` : ''}</p><button type="button" class="gold" data-go="${go}">${did.length ? 'Continue' : 'Start'} The Knowledge Check →</button></div>`;
        const card = `<div class="kc-done grow"><div class="kc-score ${now >= PASS ? 'ok' : 'no'}"><b>${now}%</b><span>${right} of ${qs.length} right</span><em>${now >= PASS ? 'Passed' : ok ? `Passed before with ${best}%` : `Not passed yet: ${PASS}% passes`}</em></div>
            <ol${qs.length > 4 ? ' class="two"' : ''}>${qs.map((q) => { const s = slides[q - 1], a = given(q), good = a === s.key; return `<li class="${good ? 'ok' : 'no'}"><b>${good ? '✓' : '✗'} ${esc(s.title)}</b><p>${good ? '' : `You chose: ${esc(dot(option(s, a)))}<br>`}<strong>Answer: ${esc(dot(option(s, s.key)))}</strong> ${esc(why(s))}</p></li>`; }).join('')}</ol></div>`;
        $('check').innerHTML = `<header class="lab-h"><div><small>Day ${n} · ${esc(d.title)}</small><h1>${name}</h1></div><span class="badge">${all ? 'Your Result' : `${qs.length} Questions`}</span></header><div class="kc fill">${all ? card : intro}</div>
            <div class="bar"><button type="button" class="btn" data-go="day${n}-practice">← Practice Lab</button>${all && now < 100 ? '<button type="button" class="btn hand" id="again">↻ Take It Again</button>' : ''}<p class="note${unsaved ? ' bad' : (done[n] || {}).done ? ' good' : ''}" role="status">${unsaved ? 'Not saved yet. Trying again.' : (done[n] || {}).done ? `Day ${n} is finished` : all && ok && !trainer ? `Still to do today: ${[!read(day) && 'the lesson', !sent(day) && 'the Practice Lab'].filter(Boolean).join(' and ') || 'nothing'}` : ''}</p>
            ${all ? `${last ? '<button type="button" class="btn" id="card">My Scorecard</button>' : ''}<button type="button" class="gold" data-go="">Back To The Day Cards →</button>` : ''}</div>`;   // (never on into the next day: a day is started from its card)
        grow();
        if ($('card') && staff && trainer) $('card').remove();
        if ($('card')) { $('card').textContent = trainer ? 'Scorecards' : 'My Scorecard'; $('card').onclick = scorecard; }
        if ($('again')) $('again').onclick = () => { p.runs[n] = (p.runs[n] || 0) + 1; qs.forEach((q) => { delete p.answers[slides[q - 1].id]; }); dirty = true; save(); open(`day${n}-check-1`); };
    }

    /* ---------- a slide, dressed in the track's look: the panel, the title with its icon and gold rule, the stripe ---------- */
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON = { lesson: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'), quiz: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-.9.8-.9 1.7M12 17h.01"/>'),
        goals: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>'), recap: svg('<path d="M4 12l5 5L20 6"/>') };
    const STRIPE = '<div class="stripe" aria-hidden="true"><svg viewBox="0 0 200 1080" preserveAspectRatio="none"><path d="M60 0H200V1080H180z" fill="#1a2238"/><path d="M0 0H60L180 1080H120z" fill="#d4772a"/></svg></div>';
    const box = $('slide'), root = box.attachShadow({ mode: 'open' });
    root.innerHTML = '<link rel="stylesheet" href="/deck.css"><link rel="stylesheet" href="/slide.css"><div id="s"></div>';
    const stage = root.getElementById('s');
    function dress(n) {
        const { kind, html } = slides[n - 1], d = dayOf(n), day = days[d];
        stage.innerHTML = html; const sec = stage.firstElementChild, foot = sec.querySelector(':scope > .foot'), note = foot ? foot.textContent : '';
        if (foot) foot.remove();
        if (sec.classList.contains('accent')) { sec.classList.replace('accent', 'divider'); sec.querySelector('.lead').className = 'sub'; }
        if (kind === 'day' || sec.classList.contains('divider')) return;
        sec.classList.remove('dark');
        const eyebrow = sec.querySelector(':scope > .eyebrow'), h = sec.querySelector(':scope > h2'), top = document.createElement('div');
        top.className = 'top'; top.innerHTML = `<div class="ic">${ICON[kind]}</div><div></div>`; if (eyebrow) top.lastChild.append(eyebrow);
        if (h) top.lastChild.append(h); else { const t = document.createElement('h2'); t.textContent = 'Knowledge Check'; top.lastChild.append(t); }
        const main = document.createElement('div'), rule = document.createElement('div'); main.className = 'main'; main.innerHTML = '<div class="fit"></div>'; main.firstChild.append(...sec.children); rule.className = 'rule';
        sec.classList.add('std'); sec.append(top, rule, main);
        if (/fictional/i.test(note)) { const e = document.createElement('p'); e.className = 'src'; e.textContent = 'Fictional scenario.'; sec.append(e); }
        // the panel's page: this slide among the day's, so a trainee sees where they are
        const part = kind === 'quiz' ? day.checks : day, from = Math.max(part.from, Math.min(n - 1, part.to - 3)), near = [];
        for (let i = from; i <= part.to && near.length < 4; i++) near.push(`<p class="${i === n ? 'on' : ''}">${esc(label(i))}</p>`);
        sec.insertAdjacentHTML('beforeend', `<div class="side" aria-hidden="true"><div class="lg"><img src="/lsh-logo-dark.svg" alt=""></div><div class="paper"><span class="ic">${day.icon}</span><h4>${KIND[kind]}</h4>${near.join('')}</div><div class="cap"><p>${esc(day.title)}</p></div></div>${STRIPE}`);
        if (kind === 'quiz') marks(n);
    }
    // a knowledge check: the options are buttons until one is chosen; then the answer shows
    function marks(n) {
        const s = slides[n - 1], a = given(n), opts = [...stage.querySelectorAll('.opt')], wrap = stage.querySelector('.fit');
        wrap.classList.toggle('done', !!a); stage.querySelector('.answer').classList.toggle('shown', !!a);
        opts.forEach((o, i) => {
            const l = 'ABCD'[i]; o.dataset.letter = l;
            if (a) { o.removeAttribute('tabindex'); o.removeAttribute('role'); o.classList.toggle('right', l === s.key); o.classList.toggle('wrong', l === a && a !== s.key); }
            else { o.tabIndex = 0; o.setAttribute('role', 'button'); }
        });
    }
    function answer(l) {
        const s = slides[at - 1]; if (!at || s.kind !== 'quiz' || p.answers[s.id]) return;
        p.answers[s.id] = l; marks(at); bar(); $('next').focus({ preventScroll: true }); dirty = true; save();
    }
    // 1080 tall, as wide as the stage, so the slide fills it edge to edge; then the words grow (or shrink) until they fill the slide
    function fit() {
        const w = box.clientWidth, h = box.clientHeight, sec = stage.firstElementChild; if (!w || !h || !sec) return;
        const phone = w < 620; stage.classList.toggle('phone', phone); box.style.overflow = phone ? 'hidden auto' : 'hidden';
        const W = phone ? 900 : Math.max(1920, Math.min(3200, 1080 * w / h)), k = phone ? w / W : Math.min(w / W, h / 1080), panel = W >= 2050 ? Math.min(560, W * .2) : 0, f = sec.querySelector('.fit');
        stage.style.width = W + 'px'; stage.style.setProperty('--w', W + 'px'); stage.style.setProperty('--p', panel + 'px'); stage.style.setProperty('--r', (phone ? 0 : Math.min(170, W * .065)) + 'px');
        sec.classList.toggle('nopanel', !panel);
        if (phone) { stage.style.transform = ''; stage.style.zoom = k; sec.style.minHeight = h / k + 'px'; if (f) f.style.zoom = 1; return; }
        stage.style.zoom = ''; sec.style.minHeight = ''; stage.style.transform = `translate(${(w - W * k) / 2}px, ${(h - 1080 * k) / 2}px) scale(${k})`;
        if (!f) return;
        const main = f.parentElement, ok = () => f.getBoundingClientRect().height <= main.getBoundingClientRect().height + 1 && f.scrollWidth <= f.clientWidth + 1;
        let z = 1.4; f.style.zoom = z; while (z > .5 && !ok()) { z -= .03; f.style.zoom = z; }
    }
    new ResizeObserver(fit).observe(box);
    root.querySelectorAll('link').forEach((l) => l.addEventListener('load', fit));
    if (document.fonts) { document.fonts.ready.then(fit); document.fonts.addEventListener('loadingdone', fit); }

    /* ---------- the player: a lesson's slides, or a knowledge check's questions ---------- */
    const spot = () => { const d = days[dayOf(at)], q = isQuiz(at), a = q ? d.checks.from : d.from, b = q ? d.checks.to : d.to; return { d, q, a, b, pos: at - a + 1, all: b - a + 1, name: `day${dayOf(at) + 1}${q ? '-check' : ''}` }; };
    function show(n) { at = n; const s = spot(); go('player', `${s.name}-${s.pos}`, slide); }
    function slide() {
        const { d, q, pos, all } = spot();
        dress(at); fit(); box.scrollTop = 0;
        $('chip').textContent = `Day ${day + 1} · ${KIND[slides[at - 1].kind]}`; $('title').textContent = d.title; $('badge').textContent = `${q ? 'Question' : 'Slide'} ${pos} of ${all}`; $('prog').style.width = 100 * pos / all + '%';
        if (!q) { p.slide = at; p.seen[day + 1] = Math.max(p.seen[day + 1] || 0, pos); route(); }
        bar(); soon(4000);
    }
    function bar() {
        const { d, q, a, b } = spot(), g = q && given(at), key = slides[at - 1].key, end = at === b, note = $('note'), n = day + 1;
        $('map-b').hidden = q; $('prev').textContent = at === a && q ? '← Knowledge Check' : '← Previous'; $('prev').disabled = at === a && !q;
        $('next').textContent = !end ? 'Next →' : q ? 'See My Result →' : '🧪 Practice Lab →'; $('next').disabled = q && !g;
        $('up').hidden = end; if (!end) $('up-t').textContent = label(at + 1);
        note.className = 'note'; note.textContent = '';
        if (unsaved) { note.textContent = 'Not saved yet. Trying again.'; note.classList.add('bad'); }
        else if (g) { note.textContent = g === key ? `Correct: ${g}` : `You chose ${g}. The answer is ${key}.`; note.classList.add(g === key ? 'good' : 'bad'); }
        else if (q) note.textContent = 'Choose your answer';
        else if (end) { note.textContent = `Day ${n}’s lesson is done. Next: the Practice Lab.`; note.classList.add('good'); }
    }
    function next() { const { q, b } = spot(); if (q && !given(at)) return; if (at < b) show(at + 1); else open(`day${day + 1}-${q ? 'check' : 'practice'}`); }
    function prev() { const { q, a } = spot(); if (at > a) show(at - 1); else if (q) open(`day${day + 1}-check`); }

    /* ---------- ☰ Topics and the 🗺 Slide Map ---------- */
    const map = $('map');
    function openMap(i, only) {
        const d = days[i], n = i + 1; $('map-d').hidden = !!only;   // (the Slide Map is the open day's slides; Lessons has every day)
        $('map-t').textContent = `Day ${n} · ${d.title}`;
        $('map-d').innerHTML = days.map((x, j) => `<button type="button" data-map="${j}" aria-pressed="${j === i}">Day ${j + 1}</button>`).join('');
        $('map-l').innerHTML = range(d.from, d.to).map((s) => `<li><button type="button" data-go="day${n}-${s - d.from + 1}" class="${s === at ? 'on' : ''}"><small>${s - d.from + 1}</small><span>${esc(label(s))}</span></button></li>`).join('')
            + [['practice', '🧪', `Practice Lab: ${d.practice}`], ['check', '✅', n === 10 ? 'Final Knowledge Check' : 'Knowledge Check']].map(([to, ic, t]) => `<li class="next"><button type="button" data-go="day${n}-${to}"><small>${ic}</small><span>${esc(t)}</span></button></li>`).join('');
        if (!map.open) map.showModal();
    }
    document.addEventListener('click', (e) => {
        const to = e.target.closest('[data-go]'), m = e.target.closest('[data-map]');
        if (to) { if (map.open) map.close(); open(to.dataset.go); } else if (m) openMap(+m.dataset.map); else if (e.target === map || e.target.closest('#map-x')) map.close();
    });
    root.addEventListener('click', (e) => { const o = e.target.closest('.opt'); if (o) answer(o.dataset.letter); });
    root.addEventListener('keydown', (e) => { const o = e.target.closest('.opt'); if (o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); answer(o.dataset.letter); } });
    $('score-t').textContent = trainer ? 'Scorecards' : 'My Scorecard'; $('to-score').onclick = scorecard; LSHCourseScores.setup(trainer, staff); LSHCourseScores.marks = (m) => { me.marks = m; };   // (the newest scores, for the Practice Lab pages too)
    // a trainer reads what a trainee handed in
    LSHCourseScores.read = (name, n, w) => {
        const d = days[n - 1], t = document.createElement('div'); t.innerHTML = slides[d.lab - 1].html;
        $('map-t').textContent = `${name} · Day ${n}: ${d.practice}`; $('map-d').hidden = true;
        $('map-l').innerHTML = [...t.querySelectorAll('.step')].map((x, i) => `<li class="ans"><b>${i + 1}. ${x.querySelector('h3').innerHTML}</b><small>${x.querySelector('.step-body p').innerHTML}</small><p>${esc(w.a[i] || '') || '<i>Nothing written yet.</i>'}</p></li>`).join('');
        if (!map.open) map.showModal();
    };
    $('to-map').onclick = () => openMap(day >= 0 ? day : Math.max(0, dayOf(p.slide))); $('map-b').onclick = () => openMap(day, true);
    $('prev').onclick = prev; $('next').onclick = next;
    $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('player').requestFullscreen();
    document.addEventListener('keydown', (e) => {
        if (!at || map.open || e.altKey || e.ctrlKey || e.metaKey) return;
        const { a, b } = spot();
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); if (at < b) next(); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); if (at > a) prev(); }
        else if (/^[a-d]$/i.test(e.key)) answer(e.key.toUpperCase());
    });
    if (staff && trainer) $('to-score').hidden = true;   // (nobody's scores are here: the Portal's Staff CLE completion report has them)
    window.addEventListener('popstate', () => open(location.hash.slice(1)));
    open(location.hash.slice(1));
})();
