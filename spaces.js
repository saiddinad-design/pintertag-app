/* accounts: as many Instagram accounts as you manage, each with its own grid, profile, order and plans.
   the open account lives in state; the others are put away in state.spaces[id] (photos as short references only).
   the two original spaces keep their ids ('brand', 'personal'), so data saved before accounts existed opens as two accounts.
   each account has a type (brand / personal) that drives the grid plan; the Brand / Personal buttons set the open account's type. */
(function(){
  const KEYS = ['tagSets', 'photos', 'plans', 'result', 'previousResult', 'simpleOrder', 'simpleUndo', 'hiddenGrid', 'gridRemoved',
    'storyMedia', 'storyIds', 'igp', 'vibeTarget', 'seriesMain', 'campaign', 'scoreLog', 'simpleRemovedPlan', 'removedPlan', 'before', 'reorder', 'pillars', 'contentMap', 'slotPlan'];
  const FRESH = { photos: [], plans: [], result: [], simpleOrder: [] };
  const MAX = 20;
  let busy = false;
  const typeOf = v => v === 'brand' ? 'brand' : 'personal';
  const uid = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const tr = (a, b) => (typeof T === 'function' ? T(a, b) : b);

  /* first run (or data from before accounts): the open space and the put-away one become two accounts. nothing is moved. */
  function ensure(){
    const list = Array.isArray(state.accounts) ? state.accounts.filter(a => a && a.id) : [];
    if (list.length && list.some(a => a.id === state.acc)){ state.accounts = list; return; }
    const cur = typeOf(state.mode);
    if (list.length){ state.accounts = list; if (!list.some(a => a.id === cur)) list.unshift({ id: cur, name: '', type: cur }); state.acc = cur; return; }
    const user = id => ((id === cur ? state.igp : state.spaces && state.spaces[id] && state.spaces[id].igp) || {}).user || '';
    state.accounts = ['brand', 'personal'].map(id => ({ id, name: user(id), type: id }));
    state.acc = cur;
  }
  const all = () => (ensure(), state.accounts);
  const find = id => all().find(a => a.id === id);
  const current = () => find(state.acc);
  /* the data of an account: live state for the open one, the put-away copy for the others */
  const dataOf = id => id === state.acc ? state : ((state.spaces || {})[id] || {});
  const label = a => { const d = dataOf(a.id), u = d.igp && d.igp.user; return a.name || u || (a.type === 'brand' ? tr('Marka', 'Brand') : tr('Kişisel', 'Personal')); };
  /* an account with no photo still has a face: its first letter on its own colour */
  const MARK = ['#5CC8C2', '#2B4FD8', '#F2762E', '#F28DB2', '#6FA35A', '#B07E6C', '#B3261E', '#3A3D42'];
  const inkOf = c => (window.PTWork && PTWork.ink) ? PTWork.ink(c) : '#fff';
  /* each account keeps its own colour: the first one no other account uses yet */
  function colour(a){ if (MARK.includes(a.color)) return a.color; const used = new Set(all().map(x => x.color).filter(Boolean));
    a.color = MARK.find(c => !used.has(c)) || MARK[all().indexOf(a) % MARK.length]; return a.color; }
  const mark = a => { const ch = (String(label(a)).match(/[\p{L}\p{N}]/u) || ['#'])[0].toLocaleUpperCase(state.lang === 'en' ? 'en' : 'tr');
    return { ch, c: colour(a) }; };
  const markHtml = a => { const m = mark(a); return `<span class="pt-acc-mark" style="--c:${m.c};--on:${inkOf(m.c)}" aria-hidden="true">${esc(m.ch)}</span>`; };
  const avatar = a => { const d = dataOf(a.id); return d.igp && d.igp.avatar || ''; };

  async function to(id){
    ensure(); const next = find(id); if (busy || !next || id === state.acc) return; busy = true;
    try {
      state.spaces = state.spaces || {};
      const away = {}; KEYS.forEach(k => { if (state[k] !== undefined) away[k] = state[k]; });
      state.spaces[state.acc] = away;
      const data = state.spaces[id] || FRESH; delete state.spaces[id];
      KEYS.forEach(k => { if (data[k] !== undefined) state[k] = JSON.parse(JSON.stringify(data[k])); else delete state[k]; });
      Object.keys(FRESH).forEach(k => { if (!Array.isArray(state[k])) state[k] = []; });
      state.acc = id; state.mode = typeOf(next.type);
      if (window.PTStore) await PTStore.hydrate(state);
      try { save(); } catch(_) {}
      if (typeof closeModal === 'function' && document.getElementById('modal')?.open) closeModal();
      render();
      toast(tr(`${label(next)} açıldı.`, `Switched to ${label(next)}.`));
    } finally { busy = false; }
  }
  async function add(name, type, target){
    ensure(); if (all().length >= MAX){ toast(tr(`En fazla ${MAX} hesap.`, `Up to ${MAX} accounts.`)); return; }
    const a = { id: uid(), name: String(name || '').trim().slice(0, 30), type: typeOf(type) }; if (target > 0) a.target = Math.min(99, target);
    state.accounts.push(a); try { save(); } catch(_) {}
    await to(a.id);
  }
  function setType(v){ const a = current(); if (!a) return; a.type = typeOf(v); state.mode = a.type; try { save(); } catch(_) {} }
  async function remove(id){
    ensure(); if (all().length < 2) return false;
    if (id === state.acc){ const other = all().find(a => a.id !== id); await to(other.id); }
    if (state.spaces) delete state.spaces[id];
    state.accounts = all().filter(a => a.id !== id);
    try { save(); } catch(_) {} return true;
  }

  /* what each account has coming: today's posts, the next date, this week's count */
  function plansOf(id){ return (dataOf(id).plans || []).filter(p => p && p.date); }
  /* monthly package: posts planned this month (stories not counted) against the account's monthly target */
  function month(a){ const m = localDate(new Date()).slice(0, 7), n = plansOf(a.id).filter(p => p && p.purpose !== 'story' && String(p.date || '').slice(0, 7) === m).length;
    const t = Math.max(0, parseInt(a.target, 10) || 0); return { n, t, txt: t ? tr(`bu ay ${n}/${t}`, `${n}/${t} this month`) : '' }; }
  function summary(){
    const today = localDate(new Date()), wk = localDate(new Date(Date.now() + 6 * 864e5));
    const rows = all().map(a => { const ps = plansOf(a.id).filter(p => p.date >= today).sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
      const d = dataOf(a.id), n = (d.simpleOrder && d.simpleOrder.length) || (d.photos || []).length;
      return { a, n, next: ps[0], week: ps.filter(p => p.date <= wk).length, today: ps.filter(p => p.date === today), month: month(a) }; });
    const todays = rows.flatMap(r => r.today.map(p => ({ a: r.a, p }))).sort((x, y) => String(x.p.time || '').localeCompare(String(y.p.time || '')));
    return { rows, todays };
  }

  /* ---------- screens ---------- */
  const face = a => avatar(a) ? `<img src="${esc(avatar(a))}" alt="">` : markHtml(a);
  const day = s => { const [y, m, d] = String(s).split('-').map(Number); const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(state.lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short' }); };
  const stat = t => { const W = window.PTWork; if (!W) return ''; const d = dataOf(t.a.id), ph = (d.photos || []).find(x => x && x.id === t.p.photos[0]); return W.stName(W.statusOf(ph || { id: t.p.photos[0] }, d)); };
  const kind = p => p.purpose === 'story' ? T('Hikaye', 'Story') : p.purpose === 'carousel' ? T('Kaydırmalı gönderi', 'Carousel') : T('Gönderi', 'Post');
  function list(){
    const { rows, todays } = summary();
    const today = todays.length ? `<div class="pt-acc-sec">${tr('Bugün paylaşılacaklar', 'Posting today')}</div>
      <div class="pt-acc-today">${todays.map(t => `<button class="pt-acc-row" data-action="pt-acc-go" data-id="${esc(t.a.id)}"><span class="pt-acc-av">${face(t.a)}</span>
        <span class="pt-acc-txt"><b>${esc(label(t.a))}</b><small>${esc(t.p.time || '')} · ${kind(t.p)} · ${esc(stat(t))}${t.p.caption ? ' · ' + esc(String(t.p.caption).slice(0, 40)) : ''}</small></span></button>`).join('')}</div>` : '';
    const acc = rows.map(r => { const on = r.a.id === state.acc;
      const sub = [r.n ? tr(`${r.n} kare`, `${r.n} photos`) : tr('Boş', 'Empty'), r.next ? tr(`sıradaki ${day(r.next.date)}`, `next ${day(r.next.date)}`) : tr('plan yok', 'nothing planned'), r.week ? tr(`bu hafta ${r.week}`, `${r.week} this week`) : '', r.month.txt].filter(Boolean).join(' · ');
      return `<div class="pt-acc-item${on ? ' on' : ''}"><button class="pt-acc-row" data-action="pt-acc-go" data-id="${esc(r.a.id)}" aria-current="${on}">
        <span class="pt-acc-av">${face(r.a)}</span><span class="pt-acc-txt"><b>${esc(label(r.a))}</b><small>${r.a.type === 'brand' ? tr('Marka', 'Brand') : tr('Kişisel', 'Personal')} · ${sub}</small></span>
        ${on ? '<span class="pt-acc-check" aria-label="' + tr('Açık hesap', 'Open account') + '">✓</span>' : ''}</button>
        <button class="icon-button pt-acc-more" data-action="pt-acc-edit" data-id="${esc(r.a.id)}" aria-label="${tr('Hesabı düzenle', 'Edit account')}">⋯</button></div>`; }).join('');
    modal(tr('hesaplar.', 'accounts.'), `<div class="pt-acc">${today}<div class="pt-acc-sec">${tr('Hesapların', 'Your accounts')} · ${rows.length}</div>${acc}
      ${all().length < MAX ? action('pt-acc-new', '＋ ' + tr('Hesap ekle', 'Add account'), 'pill wide pt-acc-add') : ''}
      <p class="small muted">${tr('Her hesabın kendi grid’i, profili ve planı var. Instagram’a bağlanmaz, otomatik paylaşmaz.', 'Each account keeps its own grid, profile and plans. Pintertag doesn’t connect to Instagram or post on its own.')}</p></div>`);
  }
  const seg = (t) => `<div class="preference-segment pt-acc-type" role="group" aria-label="${tr('Hesap türü', 'Account type')}">
    <button type="button" data-acc-type="brand" aria-pressed="${t === 'brand'}">${tr('Marka', 'Brand')}</button><button type="button" data-acc-type="personal" aria-pressed="${t !== 'brand'}">${tr('Kişisel', 'Personal')}</button></div>`;
  function form(a){
    const isNew = !a, t = a ? a.type : 'brand';
    modal(isNew ? tr('yeni hesap.', 'new account.') : tr('hesap.', 'account.'), `<form id="pt-acc-form" class="pt-acc-form" data-id="${a ? esc(a.id) : ''}">
      <label class="control-label" for="pt-acc-name">${tr('Hesap adı', 'Account name')}</label>
      <input id="pt-acc-name" class="field" maxlength="30" required autocapitalize="off" autocorrect="off" spellcheck="false" value="${a ? esc(a.name || label(a)) : ''}" placeholder="${tr('örn. markanın kullanıcı adı', 'e.g. the brand’s username')}">
      <div class="control-label">${tr('Hesap türü', 'Account type')}</div>${seg(t)}
      <label class="control-label" for="pt-acc-target">${tr('Aylık gönderi hedefi', 'Monthly post target')}</label>
      <input id="pt-acc-target" class="field" type="number" min="0" max="99" inputmode="numeric" value="${a && a.target ? esc(a.target) : ''}" placeholder="${tr('örn. 12 (müşteri paketi)', 'e.g. 12 (client package)')}">
      <p class="small muted">${tr('Tür, grid önerisini belirler: marka için ürün ve detay, kişisel için portre ve an.', 'The type sets the grid plan: product and detail for brands, portrait and moments for personal.')}</p>
      ${!isNew && window.PTClient ? `<button type="button" class="pill wide pt-acc-client" data-action="pt-cl-open" data-id="${esc(a.id)}">🔗 ${PTClient.has(a.id) ? tr('Müşteri linki · açık', 'Client link · on') : tr('Müşteri linki oluştur', 'Create a client link')}</button>` : ''}
      <div class="actions"><button class="pill solid" type="submit">${isNew ? tr('Hesabı ekle', 'Add account') : tr('Kaydet', 'Save')}</button>${action('pt-acc-open', tr('Geri', 'Back'), 'pill')}</div>
      ${!isNew && all().length > 1 ? action('pt-acc-del', tr('Bu hesabı sil', 'Delete this account'), 'text-button wide pt-acc-delbtn', `data-id="${esc(a.id)}" type="button"`) : ''}</form>`);
  }
  function confirmDel(a){
    const d = dataOf(a.id), n = (d.photos || []).length, p = (d.plans || []).length;
    modal(tr('hesap silinsin mi?', 'delete account?'), `<p><b>${esc(label(a))}</b> ${tr(`ve içindeki ${n} fotoğraf ile ${p} plan bu uygulamadan silinir. Geri alınamaz.`, `and its ${n} photos and ${p} plans are removed from this app. This can’t be undone.`)}</p>
      <div class="actions">${action('pt-acc-del-yes', tr('Sil', 'Delete'), 'pill solid', `data-id="${esc(a.id)}"`)}${action('pt-acc-edit', tr('Vazgeç', 'Cancel'), 'pill', `data-id="${esc(a.id)}"`)}</div>`);
  }

  /* the username at the top of the grid opens the accounts, as on Instagram */
  const LINK_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.6 6M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const chevron = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (typeof simpleGrid === 'function'){ const _g = simpleGrid;
    simpleGrid = function(){ let h = _g.apply(this, arguments); const a = current(); if (!a) return h;
      if (!avatar(a)) h = h.replace(/(<button class="pt-ig-avatar"[^>]*>)<span class="pt-ig-ph"[^>]*>#<\/span>/, (m, o) => o + markHtml(a));
      return h.replace(/<div class="simple-profile"><div><strong>[^<]*<\/strong>(<span>)?/, (all0, sp) => `<div class="simple-profile"><div><span class="pt-acc-head"><button class="pt-acc-title" data-action="pt-acc-open" aria-label="${tr('Hesapları aç', 'Open accounts')}"><strong>${esc(label(a))}</strong>${chevron}${all().length > 1 ? `<i>${all().length}</i>` : ''}</button>${window.PTClient ? `<button type="button" class="pt-acc-link${PTClient.has(a.id) ? ' on' : ''}" data-action="pt-cl-open" data-id="${esc(a.id)}">${LINK_ICON}<span>${tr('Müşteri linki', 'Client link')}</span></button>` : ''}</span>${sp || ''}`); }; }

  /* calendar: this account, or every account's next two weeks day by day */
  if (typeof simpleCalendar === 'function'){ const _c = simpleCalendar;
    simpleCalendar = function(){ const all = state.calAll === true && accounts().length > 1;
      const seg = accounts().length > 1 ? `<div class="pt-plan-seg pt-cal-seg" role="group" aria-label="${tr('Takvim', 'Calendar')}"><button type="button" class="${all ? '' : 'on'}" data-action="pt-cal" data-v="one" aria-pressed="${!all}">${tr('Bu hesap', 'This account')}</button><button type="button" class="${all ? 'on' : ''}" data-action="pt-cal" data-v="all" aria-pressed="${all}">${tr('Tüm hesaplar', 'All accounts')}</button></div>` : '';
      if (!all){ const h = _c.apply(this, arguments); const i = h.indexOf('</div>'); return i >= 0 ? h.slice(0, i + 6) + seg + h.slice(i + 6) : seg + h; }
      return `<div class="simple-title"><h1>${tr('takvimin.', 'your calendar.')}</h1><p>${tr('Tüm hesapların önümüzdeki iki haftası.', 'Every account, the next two weeks.')}</p></div>${seg}${calAll()}`; }; }
  function calAll(){
    const W = window.PTWork, days = [], now = new Date();
    for (let i = 0; i < 14; i++){ const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); days.push(localDate(d)); }
    const rows = []; all().forEach(a => { const d = dataOf(a.id);
      (d.plans || []).forEach(p => { if (p && p.date && days.includes(p.date)) rows.push({ a, d, p }); }); });
    rows.sort((x, y) => (x.p.date + (x.p.time || '')).localeCompare(y.p.date + (y.p.time || '')));
    if (!rows.length) return `<p class="simple-hint pt-cal-empty">${tr('İki hafta içinde hiçbir hesapta plan yok.', 'Nothing planned on any account in the next two weeks.')}</p>`;
    const head = s => { const [y, m, dd] = s.split('-').map(Number); const dt = new Date(y, m - 1, dd);
      const rel = s === days[0] ? tr('Bugün', 'Today') : s === days[1] ? tr('Yarın', 'Tomorrow') : '';
      return (rel ? rel + ' · ' : '') + dt.toLocaleDateString(state.lang === 'en' ? 'en-GB' : 'tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }); };
    let out = '', last = '';
    rows.forEach(r => { if (r.p.date !== last){ if (last) out += '</div>'; last = r.p.date; out += `<div class="pt-cal-day"><h3>${esc(head(r.p.date))}</h3>`; }
      const ph = (r.d.photos || []).find(x => x && x.id === r.p.photos[0]) || { id: r.p.photos[0] };
      const st = W ? W.statusOf(ph, r.d) : null;
      out += `<button class="pt-cal-row" data-action="pt-cal-open" data-acc="${esc(r.a.id)}" data-id="${esc(r.p.photos[0])}" data-plan="${esc(r.p.id)}">
        <span class="pt-cal-th" data-th="${esc(r.a.id)}|${esc(r.p.photos[0])}">${face(r.a)}</span>
        <span class="pt-acc-txt"><b>${esc(label(r.a))}</b><small>${esc(r.p.time || '')} · ${kind(r.p)}${r.p.caption ? ' · ' + esc(String(r.p.caption).slice(0, 40)) : ''}</small></span>
        ${st ? `<span class="pt-cal-st" style="--c:${st[3]};--on:${inkOf(st[3])}">${esc(W.stName(st))}</span>` : ''}</button>`; });
    setTimeout(thumbs, 0);
    return `<div class="pt-cal-all">${out}</div></div>`;
  }
  /* the open account's photos are in memory; the others come from the device database by reference */
  async function thumbs(){ for (const el of document.querySelectorAll('.pt-cal-th[data-th]')){ const [aid, pid] = el.dataset.th.split('|'); el.removeAttribute('data-th');
      const p = (dataOf(aid).photos || []).find(x => x && x.id === pid); if (!p || !p.src) continue; let src = '';
      if (/^data:|^blob:|^assets\//.test(p.src)) src = p.src; else if (/^idb:/.test(p.src) && window.PTStore){ try { const v = await PTStore.get(p.src.slice(4)); if (typeof v === 'string') src = v; } catch(_) {} }
      if (src && el.isConnected){ el.innerHTML = ''; const im = new Image(); im.alt = ''; im.src = src; el.appendChild(im); } } }
  const accounts = () => all();

  /* catch the account-type buttons first (plan bar and settings): they set the open account's type, never move data */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-action="pt-plan-mode"], [data-action="s-mode-choice"]'); if (!b) return;
    e.stopImmediatePropagation(); e.preventDefault();
    setType(b.dataset.v || b.dataset.value); render();
    if (document.querySelector('.settings-content') && typeof simpleSettings === 'function') simpleSettings();
  }, true);
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-acc-type]'); if (t){ t.parentElement.querySelectorAll('[data-acc-type]').forEach(x => x.setAttribute('aria-pressed', String(x === t))); return; }
    const b = e.target.closest('[data-action^="pt-acc-"], [data-action="pt-cal"], [data-action="pt-cal-open"]'); if (!b) return; const a = b.dataset.action, id = b.dataset.id;
    if (a === 'pt-cal'){ state.calAll = b.dataset.v === 'all'; try { save(); } catch(_) {} render(); return; }
    if (a === 'pt-cal-open'){ if (id !== undefined && b.dataset.acc !== state.acc) await to(b.dataset.acc);
      if (typeof simpleDate === 'function') simpleDate(b.dataset.id, b.dataset.plan); return; }
    if (a === 'pt-acc-open') list();
    if (a === 'pt-acc-go'){ if (id === state.acc){ closeModal(); return; } await to(id); }
    if (a === 'pt-acc-new') form(null);
    if (a === 'pt-acc-edit'){ const x = find(id); if (x) form(x); }
    if (a === 'pt-acc-del'){ const x = find(id); if (x) confirmDel(x); }
    if (a === 'pt-acc-del-yes'){ const x = find(id); if (!x) return; const nm = label(x); if (await remove(id)){ render(); list(); toast(tr(`${nm} silindi.`, `${nm} deleted.`)); } }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'pt-acc-form') return; e.preventDefault();
    const f = e.target, name = f.querySelector('#pt-acc-name').value.trim(), type = (f.querySelector('[data-acc-type][aria-pressed="true"]') || {}).dataset?.accType || 'brand';
    if (!name) return;
    if (!f.dataset.id){ closeModal(); await add(name, type, parseInt((f.querySelector('#pt-acc-target') || {}).value, 10)); return; }
    const x = find(f.dataset.id); if (!x) return; x.name = name.slice(0, 30); x.type = typeOf(type); { const t = parseInt((f.querySelector('#pt-acc-target') || {}).value, 10); if (t > 0) x.target = Math.min(99, t); else delete x.target; }
    if (x.id === state.acc) state.mode = x.type;
    try { save(); } catch(_) {} render(); list();
  });

  ensure();
  /* the first screen was drawn before this file loaded: draw it again so the account title shows at once */
  if (document.querySelector('.simple-profile')) { try { render(); } catch(_) {} }
  window.PTSpaces = { month, to, add, remove, setType, list: all, current, summary, label, avatar, dataOf, mark, KEYS };
})();
