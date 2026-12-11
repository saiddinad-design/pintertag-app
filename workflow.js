/* workflow: where each post stands (idea → posted) and what it is about (the account's own 3-5 content pillars).
   status and pillar live on the photo; the pillars and the Content Map switch live on the account (see spaces.js KEYS).
   Content Map colours the grid by pillar so you can see whether the feed is balanced; switch it off for the clean Instagram view. */
(function(){
  const STATUS = [
    ['idea',    'Fikir',     'Idea',      '#9A968E'],
    ['shoot',   'Çekilecek', 'To shoot',  '#B98A4E'],
    ['edit',    'Kurguda',   'Editing',   '#5E7482'],
    ['review',  'Onayda',    'In review', '#6F5C6E'],
    ['fix',     'Düzeltme',  'Changes',   '#A4553F'],
    ['approved','Onaylandı', 'Approved',  '#2F6B66'],
    ['planned', 'Planlandı', 'Planned',   '#3F4B5D'],
    ['posted',  'Yayında',   'Posted',    '#4E7A55']];
  /* content colours: the 2027 palette (aqua, royal blue, orange, pop pink, meadow green, clay, deep red, anthracite).
     only content is coloured (pillars, Content Map, account marks); the app itself stays black, white and grey. */
  const COLORS = ['#5CC8C2', '#2B4FD8', '#F2762E', '#F28DB2', '#6FA35A', '#B07E6C', '#B3261E', '#3A3D42'];
  const NAMES = [['Aqua', 'Aqua'], ['Kraliyet', 'Royal'], ['Turuncu', 'Orange'], ['Pembe', 'Pink'], ['Çayır', 'Meadow'], ['Kil', 'Clay'], ['Kırmızı', 'Red'], ['Antrasit', 'Anthracite']];
  const DEF = {
    brand:    [['Ürün', 'Product', 1], ['Kampanya', 'Campaign', 6], ['Kamera arkası', 'Behind the scenes', 5], ['Müşteri', 'Customers', 4]],
    personal: [['Stil', 'Style', 3], ['Mekân', 'Places', 0], ['Anlar', 'Moments', 2], ['Portre', 'Portrait', 7]]
  };
  /* text on a colour: dark on light colours, white on dark ones (whichever reads better) */
  function ink(hex){ const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return '#fff';
    const n = parseInt(m[1], 16), ch = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
    const L = .2126 * ch(n >> 16 & 255) + .7152 * ch(n >> 8 & 255) + .0722 * ch(n & 255);
    return (1.05 / (L + .05)) >= ((L + .05) / .0655) ? '#fff' : '#151515'; }
  const cv = c => `--c:${c};--on:${ink(c)}`;
  const MAXP = 5;
  const stOf = id => STATUS.find(s => s[0] === id);
  const stName = s => T(s[1], s[2]);
  const planOf = (id, d) => ((d || state).plans || []).find(x => x && x.photos && x.photos[0] === id && x.purpose !== 'story');
  /* a photo with no status of its own: planned if it has a date, else an idea */
  const statusOf = (p, d) => stOf(p && p.status) || (p && planOf(p.id, d) ? stOf('planned') : stOf('idea'));
  function pillars(){
    if (!Array.isArray(state.pillars) || !state.pillars.length){
      const base = DEF[state.mode === 'brand' ? 'brand' : 'personal'];
      state.pillars = base.map((n, i) => ({ id: 'p' + i, name: T(n[0], n[1]), c: COLORS[n[2]] }));
    }
    return state.pillars;
  }
  /* a starter pillar follows the app language; a name the person typed stays as typed */
  const pn = x => { if (!x) return ''; for (const k in DEF) for (const d of DEF[k]) if (x.name === d[0] || x.name === d[1]) return T(d[0], d[1]); return x.name; };
  const pillarOf = p => p && p.pillar ? pillars().find(x => x.id === p.pillar) : null;
  const mapOn = () => state.contentMap === true;
  const view = () => mapOn() ? 'pillar' : state.slotPlan === false ? 'clean' : 'plan';
  const persist = () => { try { save(); } catch(_) {} };

  /* ---------- grid: Content Map switch in the plan bar, colours on the tiles, legend under the grid ---------- */
  const _grid = simpleGrid;
  simpleGrid = function(){
    let h = _grid.apply(this, arguments);
    /* one control for how the grid looks: Clean (as on Instagram) · Plan (what goes where) · Pillar (Content Map) */
    const v = view(), seg = (k, l) => `<button type="button" class="${v === k ? 'on' : ''}" data-action="pt-view" data-v="${k}" aria-pressed="${v === k}">${l}</button>`;
    const bar = `<div class="pt-plan-bar pt-view"><div class="pt-plan-seg pt-view-seg" role="group" aria-label="${T('Grid görünümü', 'Grid view')}">${seg('clean', T('Temiz', 'Clean'))}${seg('plan', T('Plan', 'Plan'))}${seg('pillar', T('Ana konu', 'Pillar'))}</div></div>`;
    h = h.replace(/<div class="pt-plan-bar">[\s\S]*?<\/label><\/div>/, bar);
    /* Plan view: a small status chip on tiles whose status was set by hand (the default "idea"/"planned" stays off the photo) */
    if (v === 'plan') h = h.replace(/<button class="simple-tile" data-action="s-photo" data-id="([^"]*)">/g, (m, id) => {
      const p = simplePhoto(unesc(id)), st = p && stOf(p.status); if (!st || st[0] === 'idea') return m;
      return m + `<span class="pt-st" style="${cv(st[3])}" aria-label="${esc(stName(st))}">${st[0] === 'posted' ? '✓ ' : ''}${esc(stName(st))}</span>`; });
    if (!mapOn()) return h;
    h = h.replace('<div class="simple-feed">', '<div class="simple-feed pt-mapon">');
    h = h.replace(/<button class="simple-tile" data-action="s-photo" data-id="([^"]*)">/g, (m, id) => {
      const pl = pillarOf(simplePhoto(unesc(id)));
      return m + `<span class="pt-map" style="${cv(pl ? pl.c : '#B5B1AA')}" aria-hidden="true">${esc(pl ? pn(pl) : T('Ana konu yok', 'No pillar'))}</span>`; });
    const ids = simpleIds(), cnt = {}; ids.slice(0, 9).forEach(id => { const pl = pillarOf(simplePhoto(id)); const k = pl ? pl.id : ''; cnt[k] = (cnt[k] || 0) + 1; });
    const leg = pillars().map(x => `<span><i style="--c:${x.c}"></i>${esc(pn(x))} · ${cnt[x.id] || 0}</span>`).join('') + (cnt[''] ? `<span><i style="--c:#B5B1AA"></i>${T('Ana konu yok', 'No pillar')} · ${cnt['']}</span>` : '');
    const legend = `<div class="pt-map-legend"><div>${leg}</div>${action('pt-pl-edit', T('Ana konuları düzenle', 'Edit pillars'), 'text-button')}</div>`;
    const at = h.indexOf('<p class="simple-hint">');
    return at >= 0 ? h.slice(0, at) + legend + h.slice(at) : h + legend;
  };
  const unesc = s => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  /* ---------- the photo sheet: status and pillar on top ---------- */
  const _sheet = simpleSheet;
  simpleSheet = function(id){
    _sheet.apply(this, arguments);
    const p = simplePhoto(id), box = document.querySelector('#modal-body .edit-links') || document.querySelector('#modal-body .sheet-actions'); if (!p || !box) return;
    box.insertAdjacentHTML('afterend', block(p));
    /* one screen, no scrolling: photo on the left, the four tools beside it; the marketing line goes */
    const ed = document.querySelector('#modal-body .photo-editor'), ov = ed && ed.querySelector('.edit-overview');
    if (ov){ ed.classList.add('pt-compact'); const text = ov.querySelector(':scope > div:not(.simple-sheet-photo)'), tools = document.createElement('div');
      tools.className = 'pt-tools'; [ed.querySelector('.edit-primary'), ed.querySelector('.edit-links')].forEach(x => x && tools.appendChild(x));
      if (text) text.replaceWith(tools); else ov.appendChild(tools);
      const dlg = ed.closest('dialog'); if (dlg) dlg.classList.add('pt-compact-dlg');  showPicked(); }
  };
  function block(p){
    const cur = statusOf(p), pl = pillarOf(p);
    const plan = planOf(p.id), share = plan && plan.purpose !== 'story' ? `<button type="button" class="pill solid pt-wf-share" data-action="m-share" data-plan="${esc(plan.id)}">${T('Instagram’da paylaş', 'Share on Instagram')}</button>` : '';
    return `<div class="pt-wf" data-id="${esc(p.id)}">${share}
      ${p.clientNote && (p.status === 'fix' || p.status === 'approved') ? `<div class="pt-wf-note"><b>${p.status === 'fix' ? T('Müşteri düzeltme istedi', 'Client asked for changes') : T('Müşteri onayladı', 'Client approved')}</b>${p.clientNote.text ? `<span>${esc(p.clientNote.text)}</span>` : ''}</div>` : ''}
      <div class="pt-wf-label">${T('Durum', 'Status')}</div>
      <div class="pt-wf-chips pt-row" role="group" aria-label="${T('Durum', 'Status')}">${STATUS.map(s => `<button type="button" class="pt-wf-chip" data-action="pt-wf-status" data-v="${s[0]}" style="${cv(s[3])}" aria-pressed="${s === cur}">${stName(s)}</button>`).join('')}</div>
      <div class="pt-wf-label">${T('Ana konu', 'Pillar')} <button type="button" class="text-button pt-wf-editp" data-action="pt-pl-edit">${T('düzenle', 'edit')}</button></div>
      <div class="pt-wf-chips" role="group" aria-label="${T('Ana konu', 'Pillar')}">${pillars().map(x => `<button type="button" class="pt-wf-chip" data-action="pt-wf-pillar" data-v="${esc(x.id)}" style="${cv(x.c)}" aria-pressed="${!!pl && pl.id === x.id}">${esc(pn(x))}</button>`).join('')}</div>
    </div>`;
  }
  function showPicked(){ const r = document.querySelector('#modal-body .pt-row'), c = r && r.querySelector('[aria-pressed="true"]');
    if (r && getComputedStyle(r).flexWrap === 'wrap') return; if (c && (c.offsetLeft + c.offsetWidth > r.scrollLeft + r.clientWidth || c.offsetLeft < r.scrollLeft)){ const prev = c.previousElementSibling; r.scrollLeft = (prev ? prev.offsetLeft : c.offsetLeft) - 22; } }
  function refreshBlock(p){ const el = document.querySelector('#modal-body .pt-wf'), x = el && el.querySelector('.pt-row'), sl = x ? x.scrollLeft : 0;
    if (el) el.outerHTML = block(p); const n = document.querySelector('#modal-body .pt-row'); if (n) n.scrollLeft = sl; }

  /* ---------- pillar editor: 3-5 names, each with a colour ---------- */
  let back = null;
  function editor(){
    const list = pillars().map(x => ({ ...x }));
    const row = (x, i) => `<div class="pt-pl-row" data-i="${i}"><input class="field" maxlength="22" data-pl-name value="${esc(pn(x))}" placeholder="${T('Ana konu adı', 'Pillar name')}">
      <div class="pt-pl-colors" role="group" aria-label="${T('Renk', 'Colour')}">${COLORS.map(c => `<button type="button" data-pl-color="${c}" style="--c:${c}" aria-pressed="${c === x.c}" aria-label="${T(...NAMES[COLORS.indexOf(c)])}" title="${T(...NAMES[COLORS.indexOf(c)])}"></button>`).join('')}</div></div>`;
    modal(T('ana konular.', 'pillars.'), `<form id="pt-pl-form" class="pt-pl"><p class="small muted">${T('Bu hesabın 3-5 ana konusu. İçerik haritası grid’ini bu renklerle boyar; dengeyi bir bakışta görürsün.', 'This account’s 3-5 main topics. Content Map colours your grid with them so you see the balance at a glance.')}</p>
      ${Array.from({ length: MAXP }, (_, i) => row(list[i] || { name: '', c: COLORS[i] }, i)).join('')}
      <p class="small muted">${T('Boş bıraktığın satır kaydedilmez. En az 3 ana konu önerilir.', 'Empty rows are not saved. 3 or more pillars work best.')}</p>
      <div class="actions"><button class="pill solid" type="submit">${T('Kaydet', 'Save')}</button>${back ? action('pt-pl-back', T('Geri', 'Back'), 'pill') : ''}</div></form>`);
  }

  document.addEventListener('click', e => { const b = e.target.closest('[data-action="pt-view"]'); if (!b) return;
    const v = b.dataset.v; state.contentMap = v === 'pillar'; state.slotPlan = v === 'plan'; persist(); render(); });
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-pl-color]'); if (c){ c.parentElement.querySelectorAll('[data-pl-color]').forEach(x => x.setAttribute('aria-pressed', String(x === c))); return; }
    const b = e.target.closest('[data-action]'); if (!b) return; const a = b.dataset.action;
    const box = b.closest('.pt-wf'), p = box && simplePhoto(box.dataset.id);
    if (a === 'pt-wf-status' && p){ p.status = b.dataset.v; persist(); refreshBlock(p); render(); }
    if (a === 'pt-wf-posted' && p){ p.status = 'posted'; persist(); refreshBlock(p); render(); toast(T('Yayında olarak işaretlendi.', 'Marked as posted.')); }
    if (a === 'pt-wf-pillar' && p){ p.pillar = p.pillar === b.dataset.v ? undefined : b.dataset.v; if (!p.pillar) delete p.pillar; persist(); refreshBlock(p); render(); }
    if (a === 'pt-pl-edit'){ back = p ? p.id : null; editor(); }
    if (a === 'pt-pl-back' && back){ const id = back; back = null; simpleSheet(id); }
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'pt-pl-form') return; e.preventDefault();
    const old = pillars(), out = [];
    e.target.querySelectorAll('.pt-pl-row').forEach((r, i) => { const name = r.querySelector('[data-pl-name]').value.trim(); if (!name) return;
      const c = (r.querySelector('[data-pl-color][aria-pressed="true"]') || {}).dataset?.plColor || COLORS[i];
      out.push({ id: (old[i] && old[i].id) || ('p' + Date.now().toString(36) + i), name, c }); });
    if (!out.length){ toast(T('En az bir ana konu yaz.', 'Write at least one pillar.')); return; }
    state.pillars = out; persist();
    if (back){ const id = back; back = null; simpleSheet(id); } else closeModal();
    render(); toast(T('Ana konular kaydedildi.', 'Pillars saved.'));
  });

  /* the first screen was drawn before this file loaded */
  if (document.querySelector('.simple-profile')) { try { render(); } catch(_) {} }
  window.PTState = () => state;
  window.PTWork = { pn, ink, COLORS, STATUS, statusOf, stName, pillars, pillarOf, planOf };
})();
