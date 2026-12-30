/* The course player. window.COURSE (slides-data.js): days [{title, from, to}] and slides [{id, title, text, answer?}].
   Progress is kept on the server (/api/progress); a trainer looks round without anything being saved. #12 opens slide 12. */
(async function () {
    const { days, slides } = window.COURSE, N = slides.length, $ = (id) => document.getElementById(id);
    const src = (n, ans) => `/slides/${slides[n - 1].id}${ans ? '-answer' : ''}.webp`;
    const letters = [...$('ask').querySelectorAll('button')];
    const valid = (v) => { const n = parseInt(v, 10); return n >= 1 && n <= N ? n : 0; };
    let me;
    try {
        const r = await fetch('/api/me', { cache: 'no-store' });
        if (r.status === 401 || r.status === 403) return location.replace('/');   // signed out: the Portal signs them in again
        me = await r.json(); if (!r.ok) throw 0;
    } catch (e) { $('note').textContent = "The course couldn't load. Check your connection and refresh the page."; return; }
    const p = me.progress; let done = me.days || {}, at = valid(location.hash.slice(1)) || p.slide || 1;
    $('who').textContent = me.role === 'trainer' ? `${me.name} · Trainer view` : me.name;
    if (window.lshNoCopy) lshNoCopy.setUser({ role: me.role, name: me.name });

    const dayOf = (n) => days.findIndex((d) => n >= d.from && n <= d.to);
    const checksOf = (d) => slides.slice(days[d].from - 1, days[d].to).filter((s) => s.answer);
    function labels() { [...$('day').options].forEach((o, d) => { o.textContent = `${done[d + 1] && done[d + 1].done ? '✓ ' : ''}Day ${d + 1} · ${days[d].title}`; }); }
    $('day').innerHTML = days.map((d, i) => `<option value="${i}"></option>`).join(''); labels();

    /* saving: a moment after the last move, at once on an answer or when the page is left */
    let timer = 0, dirty = false, warned = false;
    async function save(leaving) {
        clearTimeout(timer); if (!dirty) return; dirty = false;
        try {
            const r = await fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: !!leaving });
            if (r.status === 401) return location.replace('/');
            if (!r.ok) throw 0;
            const d = await r.json(); done = d.days; labels(); if (warned) { warned = false; tell(); }
        } catch (e) { dirty = true; if (!leaving) { warned = true; $('note').textContent = 'Not saved yet. Trying again.'; timer = setTimeout(save, 15000); } }
    }
    const later = () => { dirty = true; clearTimeout(timer); timer = setTimeout(save, 4000); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
    window.addEventListener('pagehide', () => save(true));

    function tell() {
        const s = slides[at - 1], d = dayOf(at), given = p.answers[s.id];
        const left = checksOf(d).filter((x) => !p.answers[x.id]).length;
        $('note').textContent = s.answer && given ? (given === s.key ? `Correct: ${given}` : `You chose ${given}. The answer is ${s.key}.`)
            : at === days[d].to ? (left ? `${left} knowledge check${left > 1 ? 's' : ''} left to answer today` : `Day ${d + 1} complete`) : '';
    }
    function show(n) {
        at = Math.min(N, Math.max(1, n));
        const s = slides[at - 1], d = dayOf(at), day = days[d], pos = at - day.from + 1, size = day.to - day.from + 1, given = p.answers[s.id];
        $('slide').src = src(at, s.answer && given);
        $('slide').alt = `Slide: ${s.title}`;
        $('day').value = d; $('count').textContent = `Slide ${pos} of ${size}`;
        p.slide = at; p.seen[d + 1] = Math.max(p.seen[d + 1] || 0, pos);
        $('meter').setAttribute('aria-valuemax', size); $('meter').setAttribute('aria-valuenow', p.seen[d + 1]); $('meter').firstElementChild.style.width = `${100 * p.seen[d + 1] / size}%`;
        $('ask').hidden = !(s.answer && !given);
        $('prev').disabled = at === 1; $('next').disabled = at === N;
        $('next').textContent = at === day.to && at < N ? `Day ${d + 2} →` : 'Next →';
        const h = document.createElement('h2'); h.textContent = s.title;
        $('text').replaceChildren(h, ...s.text.concat(s.answer && given ? [s.answer] : []).map((t) => { const e = document.createElement('p'); e.textContent = t; return e; }));
        tell(); history.replaceState(null, '', '/#' + at); later();
        if (at < N) new Image().src = src(at + 1);
    }
    function answer(l) { const s = slides[at - 1]; if (!s.answer || p.answers[s.id]) return; p.answers[s.id] = l; show(at); $('next').focus(); dirty = true; save(); }
    letters.forEach((b) => { b.onclick = () => answer(b.textContent); });
    $('prev').onclick = () => show(at - 1); $('next').onclick = () => show(at + 1);
    $('day').onchange = (e) => { show(days[+e.target.value].from); e.target.blur(); };
    $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen();
    document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
    document.addEventListener('keydown', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.target.id === 'day') return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); show(at + 1); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); show(at - 1); }
        else if (/^[a-d]$/i.test(e.key)) answer(e.key.toUpperCase());
    });
    window.addEventListener('hashchange', () => { const n = valid(location.hash.slice(1)); if (n && n !== at) show(n); });
    show(at);
})();
