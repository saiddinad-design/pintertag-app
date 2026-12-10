/* workflow: where each post stands (idea → posted) and what it is about (the account's own 3-5 content pillars).
   status and pillar live on the photo; the pillars and the Content Map switch live on the account (see spaces.js KEYS).
   Content Map colours the grid by pillar so you can see whether the feed is balanced; switch it off for the clean Instagram view. */
(function(){
  const STATUS = [
    ['idea',    'Fikir',     'Idea',      '#9A968E'],
    ['shoot',   'Çekilecek', 'To shoot',  '#B98A4E'],
    ['edit',    'Kurguda',   'Editing',   '#5E7482'],
    ['review',  'Onayda',    'In review', '#6F5C6E'],
    ['planned', 'Planlandı', 'Planned',   '#3F4B5D'],
    ['posted',  'Yayında',   'Posted',    '#4E7A55']];
  /* the same muted family as the grid plan, dark enough for white text */
  const COLORS = ['#9B7D5E', '#3F4B5D', '#7E8C7B', '#6F5C6E', '#5E7482', '#A0627A', '#8C8578', '#4E5A49'];
  const DEF = {
    brand:    [['Ürün', 'Product'], ['Kampanya', 'Campaign'], ['Kamera arkası', 'Behind the scenes'], ['Müşteri', 'Customers']],
    personal: [['Stil', 'Style'], ['Mekân', 'Places'], ['Anlar', 'Moments'], ['Portre', 'Portrait']]
  };
  const MAXP = 5;
  const stOf = id => STATUS.find(s => s[0] === id);
  const stName = s => T(s[1], s[2]);
  const planOf = (id, d) => ((d || state).plans || []).find(x => x && x.photos && x.photos[0] === id && x.purpose !== 'story');
  /* a photo with no status of its own: planned if it has a date, else an idea */
  const statusOf = (p, d) => stOf(p && p.status) || (p && planOf(p.id, d) ? stOf('planned') : stOf('idea'));
  function pillars(){
    if (!Array.isArray(state.pillars) || !state.pillars.length){
      const base = DEF[state.mode === 'brand' ? 'brand' : 'personal'];
      state.pillars = base.map((n, i) => ({ id: 'p' + i, name: T(n[0], n[1]), c: COLORS[i] }));
    }
    return state.pillars;
  }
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
    const bar = `<div class="pt-plan-bar pt-view"><div class="pt-plan-seg pt-view-seg" role="group" aria-label="${T('Grid görünümü', 'Grid view')}">${seg('clean', T('Temiz', 'Clean'))}${seg('plan', T('Plan', 'Plan'))}${seg('pillar', 'Pillar')}</div></div>`;
    h = h.replace(/<div class="pt-plan-bar">[\s\S]*?<\/label><\/div>/, bar);
    if (!mapOn()) return h;
    h = h.replace('<div class="simple-feed">', '<div class="simple-feed pt-mapon">');
    h = h.replace(/<button class="simple-tile" data-action="s-photo" data-id="([^"]*)">/g, (m, id) => {
      const pl = pillarOf(simplePhoto(unesc(id)));
      return m + `<span class="pt-map" style="--c:${pl ? pl.c : '#B5B1AA'}" aria-hidden="true">${esc(pl ? pl.name : T('Pillar yok', 'No pillar'))}</span>`; });
    const ids = simpleIds(), cnt = {}; ids.slice(0, 9).forEach(id => { const pl = pillarOf(simplePhoto(id)); const k = pl ? pl.id : ''; cnt[k] = (cnt[k] || 0) + 1; });
    const leg = pillars().map(x => `<span><i style="--c:${x.c}"></i>${esc(x.name)} · ${cnt[x.id] || 0}</span>`).join('') + (cnt[''] ? `<span><i style="--c:#B5B1AA"></i>${T('Pillar yok', 'No pillar')} · ${cnt['']}</span>` : '');
    const legend = `<div class="pt-map-legend"><div>${leg}</div>${action('pt-pl-edit', T('Pillar’ları düzenle', 'Edit pillars'), 'text-button')}</div>`;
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
  };
  function block(p){
    const cur = statusOf(p), pl = pillarOf(p);
    return `<div class="pt-wf" data-id="${esc(p.id)}">
      <div class="pt-wf-label">${T('Durum', 'Status')}</div>
      <div class="pt-wf-chips" role="group" aria-label="${T('Durum', 'Status')}">${STATUS.map(s => `<button type="button" class="pt-wf-chip" data-action="pt-wf-status" data-v="${s[0]}" style="--c:${s[3]}" aria-pressed="${s === cur}">${stName(s)}</button>`).join('')}</div>
      ${cur[0] !== 'posted' ? action('pt-wf-posted', '✓ ' + T('Yayında olarak işaretle', 'Mark as posted'), 'pill wide pt-wf-post') : `<p class="small muted pt-wf-done">✓ ${T('Instagram’da yayında.', 'Live on Instagram.')}</p>`}
      <div class="pt-wf-label">${T('Pillar', 'Pillar')} <button type="button" class="text-button pt-wf-editp" data-action="pt-pl-edit">${T('düzenle', 'edit')}</button></div>
      <div class="pt-wf-chips" role="group" aria-label="Pillar">${pillars().map(x => `<button type="button" class="pt-wf-chip" data-action="pt-wf-pillar" data-v="${esc(x.id)}" style="--c:${x.c}" aria-pressed="${!!pl && pl.id === x.id}">${esc(x.name)}</button>`).join('')}</div>
    </div>`;
  }
  function refreshBlock(p){ const el = document.querySelector('#modal-body .pt-wf'); if (el) el.outerHTML = block(p); }

  /* ---------- pillar editor: 3-5 names, each with a colour ---------- */
  let back = null;
  function editor(){
    const list = pillars().map(x => ({ ...x }));
    const row = (x, i) => `<div class="pt-pl-row" data-i="${i}"><input class="field" maxlength="22" data-pl-name value="${esc(x.name)}" placeholder="${T('Pillar adı', 'Pillar name')}">
      <div class="pt-pl-colors" role="group" aria-label="${T('Renk', 'Colour')}">${COLORS.map(c => `<button type="button" data-pl-color="${c}" style="--c:${c}" aria-pressed="${c === x.c}" aria-label="${c}"></button>`).join('')}</div></div>`;
    modal(T('pillar’lar.', 'pillars.'), `<form id="pt-pl-form" class="pt-pl"><p class="small muted">${T('Bu hesabın 3-5 ana konusu. Content Map grid’ini bu renklerle boyar; dengeyi bir bakışta görürsün.', 'This account’s 3-5 main topics. Content Map colours your grid with them so you see the balance at a glance.')}</p>
      ${Array.from({ length: MAXP }, (_, i) => row(list[i] || { name: '', c: COLORS[i] }, i)).join('')}
      <p class="small muted">${T('Boş bıraktığın satır kaydedilmez. En az 3 pillar önerilir.', 'Empty rows are not saved. 3 or more pillars work best.')}</p>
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
    if (!out.length){ toast(T('En az bir pillar yaz.', 'Write at least one pillar.')); return; }
    state.pillars = out; persist();
    if (back){ const id = back; back = null; simpleSheet(id); } else closeModal();
    render(); toast(T('Pillar’lar kaydedildi.', 'Pillars saved.'));
  });

  /* the first screen was drawn before this file loaded */
  if (document.querySelector('.simple-profile')) { try { render(); } catch(_) {} }
  window.PTState = () => state;
  window.PTWork = { STATUS, statusOf, stName, pillars, pillarOf, planOf };
})();
