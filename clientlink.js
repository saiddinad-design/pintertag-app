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
      grid: order.map(id => { const p = photo(id), pl = planFor(id); return p ? { src: srcOf(p), n: (p.carousel || []).length + 1, date: pl ? pl.date : '', time: pl ? pl.time || '' : '', posted: !!p.posted } : null; }).filter(Boolean),
      week: plans.map(p => ({ src: srcOf(photo(p.photos[0])), date: p.date, time: p.time || '', kind: p.purpose === 'story' ? 'story' : p.photos.length > 1 ? 'carousel' : 'post', caption: p.caption || '', done: !!p.done }))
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
    /* the link reads as pintertag.com/v/#<name>/<key>; links made in the older long form are renewed once */
    if (!a.client || !a.client.link || /#d=/.test(a.client.link)){ const r = await sb.storage.from('photos').createSignedUrl(path, YEAR); if (r.error) throw r.error;
      const tok = (String(r.data.signedUrl).match(/[?&]token=([^&]+)/) || [])[1]; if (!tok) throw new Error('link');
      const nm = String((S() && S().label(a)) || 'plan').toLowerCase().replace(/[^a-z0-9._]+/g, '').slice(0, 30) || 'plan';
      a.client = { link: VIEW + '#' + nm + '/' + decodeURIComponent(tok), since: (a.client && a.client.since) || o.at }; }
    a.client.sig = sig; a.client.at = o.at;
    try { save(); } catch(_) {}
    if (!quiet) render();
    return a.client.link;
  }
  async function close(accId){ const cl = C(), a = accOf(accId); if (!a) return;
    if (cl && cl.user){ const sb = await cl.client(); await sb.storage.from('photos').remove([fileOf(cl.user.id, accId)]); }
    delete a.client; try { save(); } catch(_) {} render(); }

  /* keep every open link current: after a change, refresh the accounts whose summary changed */
  let t = null;
  function soon(){ clearTimeout(t); t = setTimeout(async () => { const cl = C(); if (!cl || !cl.user || !S()) return;
    for (const a of (state.accounts || [])){ if (!a || !a.client || !a.client.link) continue;
      try { if (sigOf(summary(a.id)) !== a.client.sig || /#d=/.test(a.client.link)) await publish(a.id, true); } catch(_) {} } }, 8000); }
  /* on opening, bring every open link up to date once the account is signed in */
  [6000, 15000, 40000].forEach(ms => setTimeout(soon, ms));
  if (window.PTStore && !PTStore.__client){ const s0 = PTStore.save; PTStore.save = function(){ const r = s0.apply(this, arguments); soon(); return r; }; PTStore.__client = true; }

  /* ---------- the sheet ---------- */
  async function copy(text){ try { await navigator.clipboard.writeText(text); return true; } catch(_) { return false; } }
  function sheet(accId, busy, err){
    const a = accOf(accId); if (!a) return; const signed = C() && C().user, link = a.client && a.client.link;
    const nm = esc(S().label(a));
    let body;
    if (!signed) body = `<p class="muted">${T('Müşteri linki için ücretsiz hesap gerekiyor: fotoğraflar senin bulut klasöründen gösterilir.', 'A client link needs the free account: the photos are shown from your cloud folder.')}</p>
      <button class="pill solid wide" data-action="cl-open">${T('Ücretsiz hesapla giriş yap', 'Sign in with the free account')}</button>`;
    else if (!link) body = `<p class="muted">${T(`${nm} için özel bir link oluşur. Müşterin giriş yapmadan sadece bu hesabın grid'ini ve önümüzdeki iki haftanın planını görür; hiçbir şeyi değiştiremez. Planı değiştirdikçe link kendiliğinden güncellenir.`, `A private link for ${nm}. Your client sees only this account's grid and the next two weeks, without signing in, and can't change anything. It updates itself as you change the plan.`)}</p>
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
    if (a === 'pt-cl-open'){ e.stopPropagation(); sheet(id); }
    if (a === 'pt-cl-make'){ sheet(id, true); try { await publish(id); sheet(id); toast(T('Link hazır.', 'Link ready.')); }
      catch(err){ const m = err && err.message === 'signin' ? T('Önce ücretsiz hesapla giriş yap.', 'Sign in with the free account first.') : String(err && (err.message || err.error || err.statusCode) || err || '').slice(0, 160);
        sheet(id, false, m || T('İnternet bağlantını kontrol edip tekrar dene.', 'Check your connection and try again.')); } }
    if (a === 'pt-cl-copy'){ const l = accOf(id)?.client?.link; if (l) toast(await copy(l) ? T('Link kopyalandı. WhatsApp’a yapıştırıp gönder.', 'Link copied. Paste it into WhatsApp.') : T('Kopyalanamadı; linki seçip kopyala.', 'Could not copy; select the link and copy it.')); }
    if (a === 'pt-cl-share'){ const x = accOf(id); if (x && x.client) try { await navigator.share({ title: S().label(x), text: T(`${S().label(x)} · haftalık plan`, `${S().label(x)} · weekly plan`), url: x.client.link }); } catch(_) {} }
    if (a === 'pt-cl-close'){ try { await close(id); closeModal(); toast(T('Link kapatıldı. Eski link artık açılmaz.', 'Link closed. The old link no longer opens.')); } catch(_) { toast(T('Kapatılamadı, tekrar dene.', 'Could not close it, try again.')); } }
  });

  window.PTClient = { publish, close, summary, sheet, has: id => !!(accOf(id) && accOf(id).client && accOf(id).client.link) };
})();
