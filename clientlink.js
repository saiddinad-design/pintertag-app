/* client link: one private link per account, for the brand's owner.
   The client opens it without signing in and sees only that account: the planned grid and the next two weeks.
   How: the account's summary is saved as a small file in the user's own private cloud folder, and the link
   carries a long, unguessable access key to that file (and to its photos). Nothing else is reachable with it.
   The file is refreshed whenever the account's plan changes, so the same link always shows the current week.
   Closing the link deletes the file; the link then shows "closed". Needs the free account (cloud backup). */
(function(){
  if (typeof state === 'undefined') return;
  const VIEW = 'https://pintertag.com/v/';
  const YEAR = 60 * 60 * 24 * 365;
  const S = () => window.PTSpaces, C = () => window.PTCloud;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const accOf = id => (state.accounts || []).find(a => a && a.id === id);
  const fileOf = (uid, id) => uid + '/client-' + String(id).replace(/[^A-Za-z0-9_-]/g, '') + '.json';
  const ymd = d => localDate(d);

  /* what the client sees: profile, the first 12 frames in grid order, and the next 14 days of posts */
  function summary(accId){
    const a = accOf(accId), d = S().dataOf(accId), order = (d.simpleOrder && d.simpleOrder.length ? d.simpleOrder : (d.photos || []).map(p => p.id)).slice(0, 12);
    const photo = id => (d.photos || []).find(p => p && p.id === id);
    /* the image as the cloud backup names it: a loaded photo carries its full image, the backup keeps it under a short key */
    const srcOf = p => { if (!p) return ''; if (p.lost && p.lost.src) return 'idb:' + p.lost.src; const v = p.src;
      if (typeof v === 'string' && v.startsWith('data:')) return 'idb:' + p.id + ':src:' + v.length + ':' + v.slice(-24); return v || ''; };
    const today = ymd(new Date()), end = ymd(new Date(Date.now() + 14 * 864e5));
    const plans = (d.plans || []).filter(p => p && p.date && p.date >= today && p.date <= end && p.photos && p.photos[0]).sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
    const planFor = id => (d.plans || []).find(p => p && p.photos && p.photos[0] === id && p.purpose !== 'story' && p.date && p.date >= today);
    return {
      v: 1, lang: state.lang || 'en', name: S().label(a), type: a.type, avatar: (d.igp && d.igp.avatar && d.igp.avatar.length < 90000) ? d.igp.avatar : '',
      user: d.igp && d.igp.user || '', bio: d.igp && d.igp.bio || '',
      grid: order.map(id => { const p = photo(id), pl = planFor(id); return p ? { id: p.id, cap: pl ? String(pl.caption || '') : null, src: srcOf(p), st: ['review', 'fix', 'approved', 'posted'].includes(p.status) ? p.status : '', n: (p.carousel || []).length + 1, date: pl ? pl.date : '', time: pl ? pl.time || '' : '', posted: !!p.posted } : null; }).filter(Boolean),
      week: plans.map(p => ({ id: p.photos[0], st: (photo(p.photos[0]) || {}).status || '', src: srcOf(photo(p.photos[0])), date: p.date, time: p.time || '', kind: p.purpose === 'story' ? 'story' : p.photos.length > 1 ? 'carousel' : 'post', caption: p.caption || '', done: !!p.done }))
    };
  }
  const sigOf = o => { const s = JSON.stringify(o); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };

  /* photos: device-only references become signed links to the copies already in the user's cloud folder */
  async function resolve(sb, uid, o){
    const items = [...o.grid, ...o.week], paths = [];
    items.forEach(x => { if (/^idb:/.test(x.src)) paths.push(C().path(uid, x.src.slice(4))); });
    const map = {};
    if (paths.length){ const { data, error } = await sb.storage.from('photos').createSignedUrls([...new Set(paths)], YEAR); if (error) throw error;
      (data || []).forEach(r => { if (r && r.signedUrl && !r.error) map[r.path] = r.signedUrl; }); }
    items.forEach(x => { if (/^idb:/.test(x.src)) x.src = map[C().path(uid, x.src.slice(4))] || '';
      else if (/^assets\//.test(x.src)) x.src = 'https://pintertag.com/app/' + x.src; else if (!/^https:/.test(x.src)) x.src = ''; });
    return o;
  }

  async function publish(accId, quiet){
    const cl = C(); if (!cl || !cl.user) throw new Error('signin');
    const sb = await cl.client(), uid = cl.user.id, a = accOf(accId); if (!a) return;
    if (cl.busy) await new Promise(r => setTimeout(r, 2500)); await cl.push(); /* the photos must be in the cloud first */
    const raw = summary(accId), sig = sigOf(raw);
    const o = await resolve(sb, uid, JSON.parse(JSON.stringify(raw))); o.at = new Date().toISOString();
    const path = fileOf(uid, accId);
    /* the photos folder may accept image files only: try the plain types first, then the image type it surely takes
       (the client page reads the text either way) */
    let error = null;
    for (const type of ['application/json', 'text/plain', 'image/jpeg']){
      ({ error } = await sb.storage.from('photos').upload(path, new Blob([JSON.stringify(o)], { type }), { upsert: true, contentType: type, cacheControl: '30' }));
      if (!error) break; }
    if (error) throw error;
    /* the link reads as pintertag.com/v/#<name>/<edit key>/<view key>; the edit key works only once the owner's
       cloud knows it (pt_links). Without it the link stays view-only, so a missing table never breaks a link. */
    a.client = a.client || { since: o.at };
    if (!a.client.tok || /#d=/.test(a.client.link || '')){ const r = await sb.storage.from('photos').createSignedUrl(path, YEAR); if (r.error) throw r.error;
      const tok = (String(r.data.signedUrl).match(/[?&]token=([^&]+)/) || [])[1]; if (!tok) throw new Error('link'); a.client.tok = decodeURIComponent(tok); }
    if (!a.client.sx){ const sec = a.client.sec || Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
      try { const { error: e2 } = await sb.from('pt_links').upsert({ secret: sec, owner: uid, acc: String(accId) }); a.client.sec = sec; if (!e2) a.client.sx = true; } catch(_) {} }
    const nm = String((S() && S().label(a)) || 'plan').toLowerCase().replace(/[^a-z0-9._]+/g, '').slice(0, 30) || 'plan';
    a.client.link = VIEW + '#' + nm + (a.client.sx ? '/' + a.client.sec : '') + '/' + a.client.tok;
    a.client.sig = sig; a.client.at = o.at;
    try { save(); } catch(_) {}
    if (!quiet) render();
    return a.client.link;
  }
  async function close(accId){ const cl = C(), a = accOf(accId); if (!a) return;
    if (cl && cl.user){ const sb = await cl.client(); await sb.storage.from('photos').remove([fileOf(cl.user.id, accId)]);
      if (a.client && a.client.sec) try { await sb.from('pt_links').delete().eq('secret', a.client.sec); } catch(_) {} }
    delete a.client; try { save(); } catch(_) {} render(); }

  /* keep every open link current: after a change, refresh the accounts whose summary changed */
  let t = null;
  function soon(){ clearTimeout(t); t = setTimeout(async () => { const cl = C(); if (!cl || !cl.user || !S()) return;
    for (const a of (state.accounts || [])){ if (!a || !a.client || !a.client.link) continue;
      try { if (sigOf(summary(a.id)) !== a.client.sig || /#d=/.test(a.client.link) || !a.client.sx) await publish(a.id, true); } catch(_) {} } }, 8000); }
  /* on opening, bring every open link up to date once the account is signed in */
  [6000, 15000, 40000].forEach(ms => setTimeout(soon, ms));
  if (window.PTStore && !PTStore.__client){ const s0 = PTStore.save; PTStore.save = function(){ const r = s0.apply(this, arguments); soon(); return r; }; PTStore.__client = true; }


  /* ---------- client suggestions: a client proposes, the owner decides ---------- */
  let inbox = [], seen = '';
  async function pull(){ const cl = C(); if (!cl || !cl.user || !(state.accounts || []).some(a => a && a.client && a.client.sx)) return;
    try { const sb = await cl.client(); const { data, error } = await sb.from('pt_suggest').select('id,acc,data,created_at').eq('status', 'new').order('created_at', { ascending: true }).limit(30);
      if (error || !Array.isArray(data)) return;
      let ok = 0, fix = 0, who = '';
      for (const x of data){ const dec = x.data && x.data.decisions; if (!dec || !accOf(x.acc)) continue; const d = S().dataOf(x.acc);
        Object.entries(dec).slice(0, 40).forEach(([pid, v]) => { const ph = (d.photos || []).find(q => q && q.id === pid); if (!ph || !v || (v.d !== 'ok' && v.d !== 'fix')) return;
          const at = x.created_at; if (ph.clientNote && ph.clientNote.at >= at) return;
          ph.status = v.d === 'ok' ? 'approved' : 'fix'; ph.clientNote = { d: v.d, text: String(v.note || '').slice(0, 600), at }; v.d === 'ok' ? ok++ : fix++; who = S().label(accOf(x.acc)); });
        const rest = x.data.order || (x.data.captions && Object.keys(x.data.captions).length) || x.data.note;
        if (!rest) try { await sb.from('pt_suggest').update({ status: 'done' }).eq('id', x.id); x.__done = true; } catch(_) {} }
      if (ok || fix){ try { save(); } catch(_) {} render(); toast(T(`${who}: ${ok} gönderi onaylandı${fix ? `, ${fix} düzeltme istendi` : ''}.`, `${who}: ${ok} approved${fix ? `, ${fix} changes requested` : ''}.`)); }
      inbox = data.filter(x => !x.__done && accOf(x.acc)); const key = inbox.map(x => x.id).join(',');
      banner(); if (key && key !== seen){ seen = key; const a = accOf(inbox[0].acc); toast(T(`${S().label(a)} müşterisinden öneri geldi.`, `A suggestion arrived from ${S().label(a)}'s client.`)); } } catch(_) {} }
  [9000, 25000].forEach(ms => setTimeout(pull, ms)); setInterval(pull, 90000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });
  function banner(){ let b = document.querySelector('.pt-cl-inbox'); if (!inbox.length){ if (b) b.remove(); return; }
    if (!b){ b = document.createElement('button'); b.className = 'pt-cl-inbox'; b.dataset.action = 'pt-cl-inbox'; document.body.appendChild(b); }
    b.textContent = '✎ ' + (inbox.length === 1 ? T('Müşteri önerisi', 'Client suggestion') : T(`${inbox.length} müşteri önerisi`, `${inbox.length} client suggestions`)); }
  const cleanOrder = (d, ids) => { const have = new Set((d.photos || []).map(p => p && p.id)); const cur = (d.simpleOrder && d.simpleOrder.length ? d.simpleOrder : (d.photos || []).map(p => p.id));
    const head = []; (Array.isArray(ids) ? ids : []).forEach(id => { if (typeof id === 'string' && have.has(id) && !head.includes(id)) head.push(id); });
    return head.length ? [...head, ...cur.filter(id => !head.includes(id))] : null; };
  const planOfPhoto = (d, id) => (d.plans || []).find(p => p && p.photos && p.photos[0] === id && p.purpose !== 'story' && p.date && p.date >= ymd(new Date()));
  function review(x){ if (!x) { closeModal(); return; } const a = accOf(x.acc), d = S().dataOf(x.acc), sg = x.data || {};
    const pic = id => { const p = (d.photos || []).find(q => q && q.id === id); return p && typeof p.src === 'string' && !p.src.startsWith('idb:') ? `<img src="${esc(p.src)}" alt="">` : '<i></i>'; };
    const cur = (d.simpleOrder && d.simpleOrder.length ? d.simpleOrder : (d.photos || []).map(p => p.id)).slice(0, 12), next = (cleanOrder(d, sg.order) || cur).slice(0, 12);
    const moved = next.some((id, i) => id !== cur[i]);
    const caps = Object.entries(sg.captions || {}).filter(([id, t]) => typeof t === 'string' && planOfPhoto(d, id) && String(planOfPhoto(d, id).caption || '') !== t).slice(0, 20);
    const grid = ids => `<div class="pt-cl-mini">${ids.map(id => `<span>${pic(id)}</span>`).join('')}</div>`;
    modal(T('Müşteri önerisi', 'Client suggestion'), `<div class="pt-cl-review">
      <p class="muted">${esc(S().label(a))} · ${esc(new Date(x.created_at).toLocaleString(state.lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</p>
      ${sg.note ? `<blockquote>${esc(String(sg.note).slice(0, 600))}</blockquote>` : ''}
      ${moved ? `<div class="pt-cl-cmp"><div><b>${T('Şu an', 'Now')}</b>${grid(cur)}</div><div><b>${T('Önerilen', 'Suggested')}</b>${grid(next)}</div></div>` : ''}
      ${caps.map(([id, t]) => `<div class="pt-cl-cap"><span>${pic(id)}</span><div><small>${T('Açıklama', 'Caption')}</small><p>${esc(t.slice(0, 2200))}</p></div></div>`).join('')}
      ${!moved && !caps.length && !sg.note ? `<p class="muted">${T('Bu öneride değişiklik kalmamış.', 'Nothing left to change in this suggestion.')}</p>` : ''}
      <div class="pt-cl-row"><button class="pill solid" data-action="pt-cl-yes" data-sid="${x.id}">${T('Kabul et', 'Accept')}</button><button class="pill" data-action="pt-cl-no" data-sid="${x.id}">${T('Reddet', 'Decline')}</button></div></div>`); }
  async function decide(id, yes){ const x = inbox.find(q => String(q.id) === String(id)); if (!x) return; const cl = C(); if (!cl || !cl.user) return;
    if (yes){ const d = S().dataOf(x.acc), sg = x.data || {}, ord = cleanOrder(d, sg.order);
      if (ord){ d.simpleUndo = (d.simpleOrder && d.simpleOrder.length ? [...d.simpleOrder] : (d.photos || []).map(p => p.id)); d.simpleOrder = ord; }
      Object.entries(sg.captions || {}).forEach(([pid, t]) => { const pl = planOfPhoto(d, pid); if (pl && typeof t === 'string') pl.caption = t.slice(0, 2200); });
      try { save(); } catch(_) {} render(); }
    try { const sb = await cl.client(); await sb.from('pt_suggest').update({ status: yes ? 'done' : 'rejected' }).eq('id', x.id); } catch(_) {}
    inbox = inbox.filter(q => q !== x); banner(); toast(yes ? T('Öneri plana işlendi.', 'Suggestion applied to the plan.') : T('Öneri reddedildi.', 'Suggestion declined.'));
    if (inbox.length) review(inbox[0]); else closeModal(); }

  /* ---------- the sheet ---------- */
  async function copy(text){ try { await navigator.clipboard.writeText(text); return true; } catch(_) { return false; } }
  function sheet(accId, busy, err){
    const a = accOf(accId); if (!a) return; const signed = C() && C().user, link = a.client && a.client.link;
    const nm = esc(S().label(a));
    let body;
    if (!signed) body = `<p class="muted">${T('Müşteri linki için ücretsiz hesap gerekiyor: fotoğraflar senin bulut klasöründen gösterilir.', 'A client link needs the free account: the photos are shown from your cloud folder.')}</p>
      <button class="pill solid wide" data-action="cl-open">${T('Ücretsiz hesapla giriş yap', 'Sign in with the free account')}</button>`;
    else if (!link) body = `<p class="muted">${T(`${nm} için özel bir link oluşur. Müşterin giriş yapmadan sadece bu hesabın grid'ini ve önümüzdeki iki haftanın planını görür; sırayı ve açıklamaları öneri olarak gönderebilir, sen onaylamadan hiçbir şey değişmez. Planı değiştirdikçe link kendiliğinden güncellenir.`, `A private link for ${nm}. Your client sees only this account's grid and the next two weeks, without signing in. They can send order and caption changes as a suggestion; nothing changes until you accept it. It updates itself as you change the plan.`)}</p>
      <button class="pill solid wide" data-action="pt-cl-make" data-id="${esc(accId)}"${busy ? ' disabled' : ''}>${busy ? T('Hazırlanıyor…', 'Preparing…') : T('Link oluştur', 'Create link')}</button>`;
    else body = `<p class="muted">${T('Bu linki müşterine gönder. Her açtığında güncel planı görür.', 'Send this link to your client. It always shows the current plan.')}</p>
      <div class="pt-cl-link"><input class="field" readonly value="${esc(link)}" aria-label="${T('Müşteri linki', 'Client link')}"></div>
      <div class="pt-cl-row"><button class="pill solid" data-action="pt-cl-copy" data-id="${esc(accId)}">${T('Linki kopyala', 'Copy link')}</button>
        ${navigator.share ? `<button class="pill" data-action="pt-cl-share" data-id="${esc(accId)}">${T('Gönder', 'Send')}</button>` : ''}
        <a class="pill" href="${esc(link)}" target="_blank" rel="noopener">${T('Müşteri gibi bak', 'View as client')}</a></div>
      <p class="small muted">${T('Son güncelleme', 'Last updated')}: ${esc(new Date(a.client.at || a.client.since).toLocaleString(state.lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</p>
      <button class="text-button danger" data-action="pt-cl-close" data-id="${esc(accId)}">${T('Linki kapat', 'Close the link')}</button>`;
    const errBox = err ? `<p class="pt-cl-err" role="alert">${T('Link oluşturulamadı.', 'Could not create the link.')} <small>${esc(err)}</small></p>` : '';
    modal(T('müşteri linki.', 'client link.'), `<div class="pt-cl"><p class="pt-cl-acc">${nm}</p>${errBox}${body}</div>`);
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-action]'); if (!b) return; const a = b.dataset.action, id = b.dataset.id || state.acc;
    if (a === 'pt-cl-inbox') review(inbox[0]);
    if (a === 'pt-cl-yes' || a === 'pt-cl-no'){ b.disabled = true; await decide(b.dataset.sid, a === 'pt-cl-yes'); }
    if (a === 'pt-cl-open'){ e.stopPropagation(); sheet(id); }
    if (a === 'pt-cl-make'){ sheet(id, true); try { await publish(id); sheet(id); toast(T('Link hazır.', 'Link ready.')); }
      catch(err){ const m = err && err.message === 'signin' ? T('Önce ücretsiz hesapla giriş yap.', 'Sign in with the free account first.') : String(err && (err.message || err.error || err.statusCode) || err || '').slice(0, 160);
        sheet(id, false, m || T('İnternet bağlantını kontrol edip tekrar dene.', 'Check your connection and try again.')); } }
    if (a === 'pt-cl-copy'){ const l = accOf(id)?.client?.link; if (l) toast(await copy(l) ? T('Link kopyalandı. WhatsApp’a yapıştırıp gönder.', 'Link copied. Paste it into WhatsApp.') : T('Kopyalanamadı; linki seçip kopyala.', 'Could not copy; select the link and copy it.')); }
    if (a === 'pt-cl-share'){ const x = accOf(id); if (x && x.client) try { await navigator.share({ title: S().label(x), text: T(`${S().label(x)} · haftalık plan`, `${S().label(x)} · weekly plan`), url: x.client.link }); } catch(_) {} }
    if (a === 'pt-cl-close'){ try { await close(id); closeModal(); toast(T('Link kapatıldı. Eski link artık açılmaz.', 'Link closed. The old link no longer opens.')); } catch(_) { toast(T('Kapatılamadı, tekrar dene.', 'Could not close it, try again.')); } }
  });

  window.PTClient = { publish, close, summary, sheet, pull, review, get inbox(){ return inbox; }, has: id => !!(accOf(id) && accOf(id).client && accOf(id).client.link) };
})();
