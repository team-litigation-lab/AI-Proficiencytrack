/* The course page: the dashboard of day cards, and the lesson player. The slides come from slides.js (window.COURSE) and sit in a shadow
   root with deck.css + slide.css, so their styles and the page's never mix. A slide is as wide as the stage, and its words grow or
   shrink until they fill it: nothing scrolls on a computer. Progress is kept on the server (/api/progress); a trainer looks round
   without anything being saved. #12 opens slide 12; no number is the dashboard. */
(async function () {
    const { days, slides } = window.COURSE, N = slides.length, $ = (id) => document.getElementById(id);
    const KIND = { lesson: 'Lesson', practice: 'Practice', quiz: 'Knowledge Check', day: 'Today', goals: 'Goals', recap: 'Recap' }, MARK = { practice: '✍️ ', quiz: '✅ ' };
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const valid = (v) => { const n = parseInt(v, 10); return n >= 1 && n <= N ? n : 0; };
    let me;
    try {
        const r = await fetch('/api/me', { cache: 'no-store' });
        if (r.status === 401) return location.replace('/');   // signed out: the Portal signs them in again
        if (!r.ok) throw 0; me = await r.json();
    } catch (e) { $('who').textContent = "The course couldn't load. Check your connection and refresh the page."; return; }
    const p = me.progress, trainer = me.role === 'trainer'; let done = me.days || {}, at = 0;
    $('who').textContent = `· ${me.name}${trainer ? ' · Trainer view: nothing is saved' : ' · Progress saves to your account'}`;
    if (window.lshNoCopy) lshNoCopy.setUser({ role: me.role, name: me.name });

    const dayOf = (n) => days.findIndex((d) => n >= d.from && n <= d.to), size = (d) => d.to - d.from + 1;
    const inDay = (d, kind) => { const out = []; for (let n = d.from; n <= d.to; n++) if (!kind || slides[n - 1].kind === kind) out.push(n); return out; };
    const label = (n) => { const s = slides[n - 1]; return s.kind === 'quiz' ? s.topic : s.title; };
    const given = (n) => p.answers[slides[n - 1].id], checks = slides.map((s, i) => i + 1).filter((n) => slides[n - 1].kind === 'quiz');

    /* ---------- saving: a moment after the last move, at once on an answer or when the page is left ---------- */
    let timer = 0, dirty = false, unsaved = false;
    async function save(leaving) {
        clearTimeout(timer); if (!dirty) return; dirty = false;
        try {
            const r = await fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: !!leaving });
            if (r.status === 401) return location.replace('/');
            if (!r.ok) throw 0;
            done = (await r.json()).days; if (unsaved) { unsaved = false; tell(); } if (!at) draw();
        } catch (e) { dirty = true; if (!leaving) { unsaved = true; tell(); timer = setTimeout(save, 15000); } }
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
    window.addEventListener('pagehide', () => save(true));

    /* ---------- the dashboard ---------- */
    function draw() {
        const seen = days.reduce((t, d, i) => t + (p.seen[i + 1] || 0), 0), said = checks.filter(given), right = said.filter((n) => given(n) === slides[n - 1].key).length, full = days.filter((d, i) => (done[i + 1] || {}).done).length;
        $('stats').innerHTML = [[Math.round(100 * (seen + said.length) / (N + checks.length)) + '%', 'Program complete'], [`${full}/${days.length}`, 'Days finished'], [`${seen}/${N}`, 'Slides reached'], [`${said.length}/${checks.length}`, 'Checks answered'], [said.length ? Math.round(100 * right / said.length) + '%' : '–', 'Check score']].map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join('');
        $('days').innerHTML = days.map((d, i) => {
            const pr = inDay(d, 'practice'), q = inDay(d, 'quiz'), s = p.seen[i + 1] || 0, ok = (done[i + 1] || {}).done, go = ok || !s ? d.from : Math.min(d.to, d.from + s - 1);
            return `<article class="day${ok ? ' done' : ''}"><div class="hd"><small>Day ${i + 1}${ok ? ' ✓ Finished' : ''}</small><h2>${esc(d.title)}</h2></div><div class="bd"><i aria-hidden="true">${d.icon}</i><p>${esc(d.theme)}</p></div>
                <div class="ac"><button type="button" data-go="${go}" aria-label="${ok ? 'Review' : s ? 'Continue' : 'Start'} Day ${i + 1}">${ok ? 'Review' : s ? 'Continue' : 'Start'}</button><button type="button" data-map="${i}">☰ Topics · ${size(d)}</button></div>
                <div class="ft"><button type="button" data-go="${pr[0]}">✍️ Practice · ${pr.length}</button><button type="button" data-go="${q.find((n) => !given(n)) || q[0]}">✅ Checks · ${q.filter(given).length}/${q.length}</button></div></article>`;
        }).join('');
        const n = p.slide;
        $('re-t').textContent = n > 1 ? 'Pick Up Where You Left Off' : 'Start Here';
        $('re-s').textContent = n > 1 ? `Day ${dayOf(n) + 1} · ${label(n)}` : 'Day 1 begins with what this training covers.';
        $('re-go').textContent = n > 1 ? 'Continue →' : 'Start →'; $('re-go').dataset.go = n || 1;
    }
    function where() { $('to-home').toggleAttribute('aria-current', !at); $('home').hidden = !!at; $('player').hidden = !at; }
    function home() {
        at = 0; if (document.fullscreenElement) document.exitFullscreen();
        draw(); where(); history.replaceState(null, '', '/'); save();
    }

    /* ---------- a slide, dressed in the track's look: the panel, the title with its icon and gold rule, the stripe ---------- */
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON = { lesson: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'), practice: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M13 20h7"/>'), quiz: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-.9.8-.9 1.7M12 17h.01"/>'),
        goals: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>'), recap: svg('<path d="M4 12l5 5L20 6"/>') };
    const STRIPE = '<div class="stripe" aria-hidden="true"><svg viewBox="0 0 200 1080" preserveAspectRatio="none"><path d="M60 0H200V1080H180z" fill="#1a2238"/><path d="M0 0H60L180 1080H120z" fill="#d4772a"/></svg></div>';
    const box = $('slide'), root = box.attachShadow({ mode: 'open' });
    root.innerHTML = '<link rel="stylesheet" href="/deck.css"><link rel="stylesheet" href="/slide.css"><div id="s"></div>';
    const stage = root.getElementById('s');
    function dress(n) {
        const { kind, html } = slides[n - 1], d = dayOf(n), day = days[d];
        stage.innerHTML = html; const sec = stage.firstElementChild, foot = sec.querySelector(':scope > .foot'), note = foot ? foot.textContent : '';
        if (foot) foot.remove();
        if (sec.id === 'cover') { sec.classList.add('cover'); sec.removeAttribute('style'); sec.firstElementChild.remove(); sec.firstElementChild.style.width = 'auto'; sec.querySelector('img').src = '/lsh-logo-dark.svg'; sec.querySelector('.lead').style.maxWidth = 'none'; }
        if (sec.classList.contains('accent')) { sec.classList.replace('accent', 'divider'); sec.querySelector('.lead').className = 'sub'; }
        if (kind === 'day' || sec.id === 'cover' || sec.classList.contains('divider')) return;
        sec.classList.remove('dark');
        const eyebrow = sec.querySelector(':scope > .eyebrow'), h = sec.querySelector(':scope > h2'), top = document.createElement('div');
        top.className = 'top'; top.innerHTML = `<div class="ic">${ICON[kind]}</div><div></div>`; if (eyebrow) top.lastChild.append(eyebrow);
        if (h) top.lastChild.append(h); else { const t = document.createElement('h2'); t.textContent = 'Knowledge Check'; top.lastChild.append(t); }
        const main = document.createElement('div'), rule = document.createElement('div'); main.className = 'main'; main.innerHTML = '<div class="fit"></div>'; main.firstChild.append(...sec.children); rule.className = 'rule';
        sec.classList.add('std'); sec.append(top, rule, main);
        if (/fictional/i.test(note)) { const e = document.createElement('p'); e.className = 'src'; e.textContent = 'Fictional scenario. Your trainer has the answer key.'; sec.append(e); }
        // the panel's page: this slide among the day's, so a trainee sees where they are
        const from = Math.max(day.from, Math.min(n - 1, day.to - 3)), near = [];
        for (let i = from; i <= day.to && near.length < 4; i++) near.push(`<p class="${i === n ? 'on' : ''}">${esc(label(i))}</p>`);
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
        p.answers[s.id] = l; marks(at); tell(); $('next').focus({ preventScroll: true }); dirty = true; save();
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

    /* ---------- the player ---------- */
    function tell() {
        const note = $('note'), a = at && slides[at - 1].kind === 'quiz' && given(at), key = at && slides[at - 1].key; note.className = 'note'; note.textContent = '';
        if (unsaved) { note.textContent = 'Not saved yet. Trying again.'; note.classList.add('bad'); return; }
        if (!at) return;
        const d = dayOf(at), left = inDay(days[d], 'quiz').filter((n) => !given(n)).length;
        if (a) { note.textContent = a === key ? `Correct: ${a}` : `You chose ${a}. The answer is ${key}.`; note.classList.add(a === key ? 'good' : 'bad'); }
        else if (slides[at - 1].kind === 'quiz') note.textContent = 'Choose your answer';
        else if (at === days[d].to) { note.textContent = left ? `${left} knowledge check${left > 1 ? 's' : ''} left today` : `Day ${d + 1} complete`; if (!left) note.classList.add('good'); }
    }
    function show(n) {
        at = Math.min(N, Math.max(1, n)); where();
        const i = dayOf(at), d = days[i], pos = at - d.from + 1;
        dress(at); fit(); box.scrollTop = 0;
        $('chip').textContent = `Day ${i + 1} · ${KIND[slides[at - 1].kind]}`; $('title').textContent = d.title; $('badge').textContent = `Slide ${pos} of ${size(d)}`;
        $('prog').style.width = 100 * pos / size(d) + '%'; $('step').textContent = `Step ${at} of ${N}`;
        $('dots').innerHTML = days.map((x, j) => `<button type="button" data-go="${x.from}" class="${j < i ? 'past' : j === i ? 'on' : ''}" title="Day ${j + 1} · ${esc(x.title)}" aria-label="Day ${j + 1}: ${esc(x.title)}"></button>`).join('');
        $('next').disabled = at === N; $('next').textContent = at === d.to && at < N ? `Day ${i + 2} →` : 'Next →';
        $('up').hidden = at === N; if (at < N) $('up-t').textContent = label(at + 1);
        p.slide = at; p.seen[i + 1] = Math.max(p.seen[i + 1] || 0, pos);
        tell(); history.replaceState(null, '', '/#' + at);
        dirty = true; clearTimeout(timer); timer = setTimeout(save, 4000);
    }

    /* ---------- ☰ Topics and the 🗺 Slide Map ---------- */
    const map = $('map');
    function openMap(i) {
        $('map-t').textContent = `Day ${i + 1} · ${days[i].title}`;
        $('map-d').innerHTML = days.map((d, j) => `<button type="button" data-map="${j}" aria-pressed="${j === i}">Day ${j + 1}</button>`).join('');
        $('map-l').innerHTML = inDay(days[i]).map((n) => `<li><button type="button" data-go="${n}" class="${n === at ? 'on' : ''}"><small>${(MARK[slides[n - 1].kind] || '') + (n - days[i].from + 1)}</small><span>${esc(label(n))}${given(n) ? ' · answered' : ''}</span></button></li>`).join('');
        if (!map.open) map.showModal();
    }
    document.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]'), m = e.target.closest('[data-map]');
        if (go) { if (map.open) map.close(); show(+go.dataset.go); } else if (m) openMap(+m.dataset.map); else if (e.target === map || e.target.closest('#map-x')) map.close();
    });
    root.addEventListener('click', (e) => { const o = e.target.closest('.opt'); if (o) answer(o.dataset.letter); });
    root.addEventListener('keydown', (e) => { const o = e.target.closest('.opt'); if (o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); answer(o.dataset.letter); } });
    $('to-home').onclick = home; $('to-map').onclick = $('map-b').onclick = () => openMap(at ? dayOf(at) : dayOf(p.slide || 1));
    $('prev').onclick = () => at > 1 ? show(at - 1) : home(); $('next').onclick = () => show(at + 1);
    $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('player').requestFullscreen();
    document.addEventListener('keydown', (e) => {
        if (!at || map.open || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); if (at < N) show(at + 1); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); if (at > 1) show(at - 1); }
        else if (/^[a-d]$/i.test(e.key)) answer(e.key.toUpperCase());
    });
    window.addEventListener('hashchange', () => { const n = valid(location.hash.slice(1)); if (n && n !== at) show(n); else if (!n && at) home(); });
    const n0 = valid(location.hash.slice(1)); if (n0) show(n0); else home();
})();
