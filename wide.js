/* computer: a planning desk, no phone frame.
   left: every account and what goes out today · middle: the grid, sized so 12 frames fit without scrolling
   right: the month, with each planned post as a small photo on its day.
   Drag a frame from the grid onto a day to plan it; drag a post in the month to another day to move it.
   Phones, tablets and narrow windows keep the app exactly as it is. */
(function(){
  const main = document.getElementById('main'); if (!main || typeof simpleGrid !== 'function') return;
  const mq = matchMedia('(min-width:1000px) and (hover:hover) and (pointer:fine)');
  const q = new URLSearchParams(location.search);
  const isWide = () => mq.matches && q.get('pt-frame') !== '1' && q.get('legacy') !== '1';
  const S = () => window.PTSpaces, W = () => window.PTWork;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const loc = () => state.lang === 'en' ? 'en-GB' : 'tr-TR';
  const ymd = d => localDate(d);
  let month = 0, busy = false, gridTop = 0;

  /* ---------- pieces ---------- */
  const face = a => { const S_ = S(), av = S_.avatar(a); if (av) return `<img src="${esc(av)}" alt="">`;
    const m = S_.mark(a), on = W() ? W().ink(m.c) : '#fff'; return `<span class="pd-mark" style="--c:${m.c};--on:${on}">${esc(m.ch)}</span>`; };
  const kind = p => p.purpose === 'story' ? T('Hikaye', 'Story') : p.purpose === 'carousel' ? T('Kaydırmalı gönderi', 'Carousel') : T('Gönderi', 'Post');
  const photoOf = (d, id) => (d.photos || []).find(x => x && x.id === id);

  function side(){
    const sum = S().summary(), today = sum.todays;
    const accs = sum.rows.map(r => { const on = r.a.id === state.acc;
      const sub = [r.n ? T(`${r.n} kare`, `${r.n} photos`) : T('Boş', 'Empty'), r.week ? T(`bu hafta ${r.week}`, `${r.week} this week`) : '', r.month && r.month.txt].filter(Boolean).join(' · ');
      return `<button class="pd-acc${on ? ' on' : ''}" data-action="pt-acc-go" data-id="${esc(r.a.id)}" aria-current="${on}">
        <span class="pd-av">${face(r.a)}</span><span class="pd-txt"><b>${esc(S().label(r.a))}${window.PTClient && PTClient.has(r.a.id) ? ` <i class="pd-cl" title="${T('Müşteri linki açık', 'Client link on')}">🔗</i>` : ''}</b><small>${sub}</small></span>${r.today.length ? `<i class="pd-badge">${r.today.length}</i>` : ''}</button>`; }).join('');
    const tod = today.length ? today.map(t => { const d = S().dataOf(t.a.id), st = W() ? W().statusOf(photoOf(d, t.p.photos[0]) || { id: t.p.photos[0] }, d) : null;
      return `<button class="pd-today" data-action="pt-cal-open" data-acc="${esc(t.a.id)}" data-id="${esc(t.p.photos[0])}" data-plan="${esc(t.p.id)}">
        <span class="pd-th" data-th="${esc(t.a.id)}|${esc(t.p.photos[0])}">${face(t.a)}</span>
        <span class="pd-txt"><b>${esc(t.p.time || '')} · ${esc(S().label(t.a))}</b><small>${kind(t.p)}${st ? ' · ' + esc(W().stName(st)) : ''}</small></span></button>`; }).join('')
      : `<p class="pd-empty">${T('Bugün paylaşılacak gönderi yok.', 'Nothing goes out today.')}</p>`;
    return `<aside class="pd-side">
      <div class="pd-logo">pintertag</div>
      <div class="pd-sec">${T('Hesaplar', 'Accounts')}</div><div class="pd-list">${accs}</div>
      <button class="pd-add" data-action="pt-acc-new">＋ ${T('Hesap ekle', 'Add account')}</button>
      <div class="pd-sec">${T('Bugün', 'Today')} · ${today.length}</div><div class="pd-list">${tod}</div>
      <div class="pd-foot"><button data-action="pt-booth-open">${T('Kabin', 'Booth')}</button><button data-action="s-settings">${T('Ayarlar', 'Settings')}</button></div>
    </aside>`;
  }

  function cal(){
    const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + month, 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const all = state.calAll === true && S().summary().rows.length > 1, today = ymd(now);
    const items = {}; /* date → posts */
    S().summary().rows.forEach(r => { if (!all && r.a.id !== state.acc) return; const d = S().dataOf(r.a.id);
      (d.plans || []).forEach(p => { if (!p || !p.date || p.purpose === 'story' || !p.photos || !p.photos[0]) return; (items[p.date] = items[p.date] || []).push({ a: r.a, d, p }); }); });
    Object.values(items).forEach(l => l.sort((x, y) => String(x.p.time || '').localeCompare(String(y.p.time || ''))));
    const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'short' }));
    let cells = '';
    for (let i = 0; i < 42; i++){
      const d = new Date(start); d.setDate(start.getDate() + i); const k = ymd(d), out = d.getMonth() !== first.getMonth();
      const list = items[k] || [], show = list.slice(0, 3);
      cells += `<div class="pd-day${out ? ' out' : ''}${k === today ? ' today' : ''}${k < today ? ' past' : ''}" data-pd-day="${k}" title="${T('Bu güne gönderi ekle','Add a post for this day')}">
        <span class="pd-num">${d.getDate()}</span><div class="pd-posts">${show.map(x => { const mine = x.a.id === state.acc;
          return `<button class="pd-post" ${mine ? `draggable="true" data-action="s-date" data-id="${esc(x.p.photos[0])}"` : `data-action="pt-cal-open" data-acc="${esc(x.a.id)}" data-id="${esc(x.p.photos[0])}"`} data-plan="${esc(x.p.id)}" style="--c:${S().mark(x.a).c}" title="${esc(S().label(x.a) + ' · ' + (x.p.time || '') + ' · ' + kind(x.p))}">
            <span class="pd-th"${mine ? '' : ` data-th="${esc(x.a.id)}|${esc(x.p.photos[0])}"`}>${mine ? simpleImage(x.p.photos[0]) : face(x.a)}</span><small>${esc(x.p.time || '')}</small></button>`; }).join('')}
          ${list.length > 3 ? `<span class="pd-more">+${list.length - 3}</span>` : ''}</div></div>`;
    }
    let legend = '';
    if (all){ const ym = ymd(first).slice(0, 7), cnt = {};
      Object.keys(items).forEach(k => { if (k.slice(0, 7) === ym) items[k].forEach(x => { cnt[x.a.id] = (cnt[x.a.id] || 0) + 1; }); });
      const rows = S().summary().rows, others = rows.some(r => r.a.id !== state.acc && cnt[r.a.id]);
      legend = `<div class="pd-legend">${rows.map(r => `<span><i style="--c:${S().mark(r.a).c}"></i>${esc(S().label(r.a))} · ${cnt[r.a.id] || 0}</span>`).join('')}${others ? '' : `<span class="pd-legend-note">${T('Diğer hesaplarda bu ay planlı gönderi yok.', 'No posts planned on other accounts this month.')}</span>`}</div>`; }
    const seg = S().summary().rows.length > 1 ? `<div class="pd-seg"><button data-action="pt-cal" data-v="one" aria-pressed="${!all}">${T('Bu hesap', 'This account')}</button><button data-action="pt-cal" data-v="all" aria-pressed="${all}">${T('Tüm hesaplar', 'All accounts')}</button></div>` : '';
    return `<section class="pd-cal">
      <header class="pd-calhead"><div class="pd-month"><button data-pd-month="-1" aria-label="${T('Önceki ay', 'Previous month')}">‹</button>
        <h2>${first.toLocaleDateString(loc(), { month: 'long', year: 'numeric' })}</h2><button data-pd-month="1" aria-label="${T('Sonraki ay', 'Next month')}">›</button>
        ${month ? `<button class="pd-now" data-pd-month="0">${T('Bugün', 'Today')}</button>` : ''}</div>${seg}</header>${legend}
      <div class="pd-wd">${wd.map(x => `<span>${esc(x)}</span>`).join('')}</div>
      <div class="pd-month-grid">${cells}</div>
    </section>`;
  }

  /* ---------- layout: take the grid the app just drew and set the desk around it ---------- */
  /* settings on a computer: the list on the left, the chosen page on the right, no page changes */
  function settingsSplit(){
    if (!isWide() || typeof settingsPage !== 'function' || typeof settingsScreen === 'undefined' || !settingsScreen) return false;
    if (!main.querySelector(':scope > .native-settings')) return !!main.querySelector(':scope > .pd-set');
    busy = true;
    try {
      const cur = settingsScreen, show = cur === 'home' ? 'backup' : cur;
      settingsScreen = 'home'; let left = settingsPage();
      settingsScreen = show; const right = settingsPage();
      settingsScreen = cur;
      left = left.replace('data-action="ns-back"', 'data-action="pd-set-exit"').replace(`data-page="${show}"`, `data-page="${show}" aria-current="page"`);
      main.innerHTML = `<div class="pd-set"><div class="pd-set-l">${left}</div><div class="pd-set-r">${right}</div></div>`;
    } finally { busy = false; }
    return true;
  }
  document.addEventListener('click', e => { if (!e.target.closest('[data-action="pd-set-exit"]')) return; settingsScreen = 'home'; settingsBack(); });

  function layout(){
    if (settingsSplit()) return;
    const on = isWide() && document.body.classList.contains('simple-mode') && !simplePreview && !!S();
    if (busy) return;
    if (!on){ document.body.classList.remove('pt-wide'); return; }
    const app = main.querySelector(':scope > .simple-app');
    /* the desk only replaces the grid screen; settings and other screens keep their own page and scroll */
    if (!app){ document.body.classList.toggle('pt-wide', !!main.querySelector(':scope > .pd')); return; }
    document.body.classList.add('pt-wide');
    if (simpleTab === 'calendar'){ simpleTab = 'grid'; render(); return; }
    const feed = app.querySelector('.simple-feed'); if (!feed){ document.body.classList.remove('pt-wide'); return; } /* empty account: the app's own first screen */
    busy = true;
    try {
      const a = S().current(), bar = app.querySelector('.pt-plan-bar'), legend = app.querySelector('.pt-map-legend');
      const n = (state.simpleOrder || []).length || (state.photos || []).length;
      const desk = document.createElement('div'); desk.className = 'pd';
      desk.innerHTML = side() + `<section class="pd-grid" data-drop="${T('Bırak, grid’e eklensin', 'Drop to add to the grid')}"><header class="pd-gridhead">
          <div class="pd-title">
            <button class="pd-who" data-action="pt-ig-edit" title="${T('Profili düzenle', 'Edit profile')}"><span class="pd-av">${face(a)}</span>
              <span class="pd-txt"><b>${esc(S().label(a))}</b><small>${a.type === 'brand' ? T('Marka', 'Brand') : T('Kişisel', 'Personal')} · ${T(`${n} kare`, `${n} photos`)}</small></span></button>
            <button class="pd-icon pd-plus" data-action="upload" aria-label="${T('Fotoğraf ekle', 'Add photos')}" title="${T('Fotoğraf ekle · ya da fotoğrafları grid’e sürükle', 'Add photos · or drag photos onto the grid')}"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
            <div class="pd-menu"><button class="pd-icon" data-pd-menu aria-haspopup="true" aria-expanded="false" aria-label="${T('Daha fazla', 'More')}">⋯</button>
              <div class="pd-pop" role="menu" hidden>
                <button role="menuitem" data-action="s-arrange"${n < 2 ? ' disabled' : ''}>${T('Benim için düzenle', 'Arrange for me')}</button>
                <button role="menuitem" data-action="pt-cl-open" data-id="${esc(a.id)}">🔗 ${T('Müşteri linki', 'Client link')}${window.PTClient && PTClient.has(a.id) ? ' · ' + T('açık', 'on') : ''}</button>
                <button role="menuitem" data-action="pt-ig-edit">${T('Profili düzenle', 'Edit profile')}</button>
                <button role="menuitem" data-action="pt-acc-edit" data-id="${esc(a.id)}">${T('Hesap ayarları', 'Account settings')}</button>
              </div></div></div>
          <div class="pd-tools"><span class="pd-slot-bar"></span></div>
        </header><div class="pd-feedwrap" title="${T('Bir kareyi takvimde bir günün üstüne sürükle: o güne planlanır.', 'Drag a frame onto a day in the calendar to plan it.')}"></div></section>` + cal();
      const wrap = desk.querySelector('.pd-feedwrap');
      if (bar) desk.querySelector('.pd-slot-bar').replaceWith(bar); else desk.querySelector('.pd-slot-bar').remove();
      wrap.appendChild(feed); if (legend) wrap.appendChild(legend);
      app.replaceWith(desk);
      const g = desk.querySelector('.pd-grid'); g.scrollTop = gridTop; g.addEventListener('scroll', () => gridTop = g.scrollTop, { passive: true });
      thumbs(desk);
    } finally { busy = false; }
  }
  /* other accounts' photos live in the device database */
  async function thumbs(root){
    for (const el of root.querySelectorAll('[data-th]')){ const [aid, pid] = el.dataset.th.split('|'); el.removeAttribute('data-th');
      if (aid === state.acc){ el.innerHTML = simpleImage(pid); continue; }
      const p = photoOf(S().dataOf(aid), pid); if (!p || !p.src) continue; let src = '';
      if (/^data:|^blob:|^assets\//.test(p.src)) src = p.src; else if (/^idb:/.test(p.src) && window.PTStore){ try { const v = await PTStore.get(p.src.slice(4)); if (typeof v === 'string') src = v; } catch(_) {} }
      if (src && el.isConnected){ el.innerHTML = ''; const im = new Image(); im.alt = ''; im.src = src; el.appendChild(im); } }
  }

  /* ---------- planning by dragging ---------- */
  function plan(pid, date){
    const p = simplePhoto(pid); if (!p) return;
    let pl = state.plans.find(x => x && x.photos && x.photos[0] === pid && x.purpose !== 'story');
    const moved = !!pl;
    if (pl) pl.date = date;
    else { pl = { id: crypto.randomUUID(), photos: [pid, ...(p.carousel || [])], date, time: '12:00', caption: '', purpose: (p.carousel || []).length ? 'carousel' : 'post' }; state.plans.push(pl); }
    try { save(); } catch(_) {}
    render();
    const nice = new Date(date + 'T12:00:00').toLocaleDateString(loc(), { day: 'numeric', month: 'long' });
    toast(moved ? T(`${nice} gününe taşındı.`, `Moved to ${nice}.`) : T(`${nice} · ${pl.time} için planlandı. Saati değiştirmek için takvimdeki posta tıkla.`, `Planned for ${nice} · ${pl.time}. Click the post in the calendar to change the time.`));
  }
  /* a frame dragged from the grid: dropped on a day it is planned, anywhere else the grid's own reorder runs */
  if (typeof gridDragEnd === 'function'){
    const _end = gridDragEnd;
    gridDragEnd = function(commit){
      const d = typeof gridDrag !== 'undefined' ? gridDrag : null;
      document.querySelectorAll('.pd-day.over').forEach(x => x.classList.remove('over'));
      if (d && d.active && commit && document.body.classList.contains('pt-wide')){
        const cell = document.elementFromPoint(d.x, d.y); const day = cell && cell.closest('[data-pd-day]');
        if (day){ _end(false); plan(d.id, day.dataset.pdDay); return; }
      }
      return _end.apply(this, arguments);
    };
    document.addEventListener('mousemove', e => { if (typeof gridDrag === 'undefined' || !gridDrag || !gridDrag.active || !document.body.classList.contains('pt-wide')) return;
      const el = document.elementFromPoint(e.clientX, e.clientY), day = el && el.closest('[data-pd-day]');
      document.querySelectorAll('.pd-day.over').forEach(x => x !== day && x.classList.remove('over')); if (day) day.classList.add('over'); });
  }
  /* a post in the month dragged to another day */
  document.addEventListener('dragstart', e => { const b = e.target.closest && e.target.closest('.pd-post[draggable]'); if (!b) return;
    e.dataTransfer.setData('text/x-pt-plan', b.dataset.plan); e.dataTransfer.effectAllowed = 'move'; });
  document.addEventListener('dragover', e => { const day = e.target.closest && e.target.closest('[data-pd-day]'); if (!day || !e.dataTransfer.types.includes('text/x-pt-plan')) return;
    e.preventDefault(); document.querySelectorAll('.pd-day.over').forEach(x => x !== day && x.classList.remove('over')); day.classList.add('over'); });
  document.addEventListener('dragleave', e => { const day = e.target.closest && e.target.closest('[data-pd-day]'); if (day && !day.contains(e.relatedTarget)) day.classList.remove('over'); });
  document.addEventListener('drop', e => { const day = e.target.closest && e.target.closest('[data-pd-day]'); const id = e.dataTransfer && e.dataTransfer.getData('text/x-pt-plan'); if (!day || !id) return;
    e.preventDefault(); day.classList.remove('over'); const pl = state.plans.find(x => x.id === id); if (pl) plan(pl.photos[0], day.dataset.pdDay); });

  /* clicking a day (not a post on it): pick a photo, then the date sheet opens already set to that day.
     The day is only remembered for two minutes, so a cancelled pick never moves a later post. */
  let pending = null;
  document.addEventListener('click', e => { const day = e.target.closest && e.target.closest('[data-pd-day]'); if (!day || e.target.closest('button')) return;
    pending = { day: day.dataset.pdDay, at: Date.now() }; const x = document.createElement('button'); x.dataset.action = 'pt-plan-pick'; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); });
  /* the date sheet for a new plan opens on the clicked day */
  if (typeof simpleDate === 'function'){ const _date = simpleDate;
    simpleDate = function(id, planId){ const r = _date.apply(this, arguments);
      if (id == null) return r; const day = pending && Date.now() - pending.at < 120000 ? pending.day : null; pending = null;
      const isNew = !planId && !state.plans.some(x => x && x.photos && x.photos[0] === id && x.purpose !== 'story');
      if (day && isNew){ let n = 0; const set = () => { const f = document.querySelector('#simple-date-form [name="day"]'); if (f){ f.value = day; f.dispatchEvent(new Event('change', { bubbles: true })); } else if (n++ < 40) setTimeout(set, 25); }; set(); }
      return r; }; }
  /* photos dragged in from the computer: drop them on the grid to add them */
  const isFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  let dragDepth = 0;
  document.addEventListener('dragenter', e => { if (!isFiles(e) || !document.body.classList.contains('pt-wide')) return; dragDepth++; document.body.classList.add('pd-dropping'); });
  document.addEventListener('dragleave', e => { if (!isFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('pd-dropping'); });
  document.addEventListener('dragover', e => { if (!isFiles(e) || !document.body.classList.contains('pt-wide')) return; e.preventDefault(); e.dataTransfer.dropEffect = e.target.closest('.pd-grid') ? 'copy' : 'none'; });
  document.addEventListener('drop', e => { if (!isFiles(e)) return; dragDepth = 0; document.body.classList.remove('pd-dropping');
    if (!document.body.classList.contains('pt-wide')) return; e.preventDefault(); if (!e.target.closest('.pd-grid')) return;
    const files = [...e.dataTransfer.files].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (!files.length){ toast(T('Sadece JPG, PNG ya da WEBP fotoğraf ekleyebilirsin.', 'Only JPG, PNG or WEBP photos can be added.')); return; }
    const up = document.getElementById('upload'); if (!up) return;
    try { const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); up.files = dt.files; up.dispatchEvent(new Event('change', { bubbles: true })); } catch(_) {} });

  /* the ⋯ menu: opens on click, closes on any other click or Escape */
  document.addEventListener('click', e => { const t = e.target.closest('[data-pd-menu]'), open = document.querySelector('.pd-pop:not([hidden])');
    if (open && (!t || open.parentElement !== t.parentElement)){ open.hidden = true; open.parentElement.querySelector('[data-pd-menu]').setAttribute('aria-expanded', 'false'); }
    if (t){ const pop = t.parentElement.querySelector('.pd-pop'); pop.hidden = !pop.hidden; t.setAttribute('aria-expanded', String(!pop.hidden)); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape'){ const o = document.querySelector('.pd-pop:not([hidden])'); if (o) o.hidden = true; } });
  document.addEventListener('click', e => { const b = e.target.closest('[data-pd-month]'); if (!b) return; const v = Number(b.dataset.pdMonth); month = v ? month + v : 0; render(); });

  new MutationObserver(layout).observe(main, { childList: true });
  mq.addEventListener('change', () => { if (!isWide()) document.body.classList.remove('pt-wide'); render(); });
  render();
})();
