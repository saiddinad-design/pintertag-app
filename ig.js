/* Instagram, connected: link a Pintertag account to its Instagram account once (Meta's own sign-in),
   then publish a planned post now, or leave it to go out at its planned time. The token stays on the server.
   Nothing is published without the person's tap; "now" asks for a second tap. */
(function(){
  const FALLBACK = 'https://mtmjadjiofgopmutdvnw.supabase.co';
  let links = null, loading = null;                          /* [{acc, username}] for the signed-in person */
  const tt = (a, b) => (typeof T === 'function' ? T(a, b) : a);
  const escq = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const signedIn = () => !!(window.PTCloud && PTCloud.user);
  const accId = () => state.acc || 'brand';
  const linkOf = acc => (links || []).find(l => l.acc === acc) || null;

  async function api(route, body){ const sb = await PTCloud.client(); const { data } = await sb.auth.getSession();
    const tok = data && data.session && data.session.access_token; if (!tok) throw new Error(tt('Önce giriş yap.', 'Sign in first.'));
    const r = await fetch(`${sb.supabaseUrl || FALLBACK}/functions/v1/ig${route}`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: sb.supabaseKey || '' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'HTTP ' + r.status); return j; }

  function load(force){ if (!signedIn()) { links = null; return Promise.resolve([]); }
    if (links && !force) return Promise.resolve(links); if (loading) return loading;
    loading = PTCloud.client().then(sb => sb.rpc('pt_ig_list')).then(r => { links = (r && r.data) || []; return links; })
      .catch(() => (links = links || [])).finally(() => { loading = null; }); return loading; }

  /* published in the background: mark those plans done, say once what failed */
  async function sweep(){ if (!signedIn()) return;
    try { const sb = await PTCloud.client(); const { data } = await sb.from('pt_ig_queue').select('id, plan, status, error, permalink').in('status', ['published', 'failed']).order('updated_at', { ascending: false }).limit(50);
      let seen = {}; try { seen = JSON.parse(localStorage.getItem('pt-ig-seen') || '{}'); } catch(_) {}
      let changed = false;
      for (const q of data || []){ const p = state.plans.find(x => x.id === q.plan);
        if (q.status === 'published' && p && !p.done){ p.done = true; p.igLink = q.permalink || ''; delete p.igQueued; changed = true; }
        if (q.status === 'failed' && !seen[q.id]){ seen[q.id] = 1; if (p) delete p.igQueued; changed = true;
          toast(tt('Otomatik paylaşım olmadı: ', 'Auto-post failed: ') + String(q.error || '').slice(0, 120)); } }
      try { localStorage.setItem('pt-ig-seen', JSON.stringify(seen)); } catch(_) {}
      if (changed){ try { save(); } catch(_) {} try { render(); } catch(_) {} } } catch(_) {} }

  const whenOf = p => new Date(p.date + 'T' + (p.time || '19:00'));

  /* the block inside the "post on instagram" sheet */
  function block(p){ const l = linkOf(accId()), later = whenOf(p).getTime() > Date.now() + 3 * 60e3;
    if (!signedIn()) return `<div class="ig-auto"><p class="small muted">${tt('Otomatik paylaşım için hesabına giriş yap.', 'Sign in to post automatically.')}</p></div>`;
    if (!l) return `<div class="ig-auto"><button type="button" class="pill wide" data-action="ig-connect">${tt('Instagram’ı bağla (otomatik paylaşım)', 'Connect Instagram (auto-post)')}</button>
      <p class="small muted">${tt('Bir kez bağla; sonra tek dokunuşla ya da saatinde kendiliğinden paylaşılır.', 'Connect once; then post in one tap, or on time by itself.')}</p></div>`;
    return `<div class="ig-auto"><p class="ig-acc">${tt('Bağlı', 'Connected')}: <b>@${escq(l.username || '')}</b></p>
      ${p.igQueued ? `<p class="small">${tt('Saatinde paylaşılacak', 'Will post on time')}: <b>${escq(p.date)} ${escq(p.time || '19:00')}</b></p>
        <button type="button" class="text-button" data-action="ig-unqueue" data-plan="${escq(p.id)}">${tt('Otomatik paylaşımı iptal et', 'Cancel auto-post')}</button>`
      : `${later ? `<button type="button" class="pill solid wide" data-action="ig-later" data-plan="${escq(p.id)}">${tt('Saatinde otomatik paylaş', 'Post automatically on time')} · ${escq(p.time || '19:00')}</button>` : ''}
        <button type="button" class="pill ${later ? '' : 'solid '}wide" data-action="ig-now" data-plan="${escq(p.id)}">${tt('Şimdi paylaş', 'Post now')}</button>`}
      <button type="button" class="text-button small" data-action="ig-unlink">${tt('Bağlantıyı kaldır', 'Disconnect')}</button></div>`; }

  function decorate(p, ready){ if (window.PT_NATIVE) return;   /* Meta's sign-in returns to the website, not the app */
    const host = document.querySelector('#modal .ig-post'); if (!host) return;
    host.dataset.plan = p.id; host._ready = ready;
    const put = () => { host.querySelectorAll('.ig-auto').forEach(n => n.remove()); host.insertAdjacentHTML('afterbegin', block(p)); };
    put(); if (signedIn()) load().then(() => { if (host.isConnected) put(); }); }

  async function upload(p, files){ const sb = await PTCloud.client(), uid = PTCloud.user.id, paths = [];
    for (let i = 0; i < files.length && i < 10; i++){ const path = `${uid}/ig/${String(p.id).replace(/[^\w-]/g, '').slice(0, 60)}-${Date.now()}-${i + 1}.jpg`;
      const { error } = await sb.storage.from('photos').upload(path, files[i], { contentType: 'image/jpeg', upsert: true }); if (error) throw error; paths.push(path); }
    return paths; }

  async function publish(id, btn, later){ const p = state.plans.find(x => x.id === id); if (!p) return;
    const host = document.querySelector('#modal .ig-post');
    if (!later && btn.dataset.sure !== '1'){ btn.dataset.sure = '1'; btn.textContent = tt('Emin misin? Şimdi paylaşmak için tekrar dokun', 'Sure? Tap again to post now'); return; }
    const label = btn.textContent; btn.disabled = true; btn.textContent = tt('Fotoğraflar yükleniyor…', 'Uploading photos…');
    try { const files = (host && host._ready ? await host._ready : null) || []; if (!files.length) throw new Error(tt('Fotoğraf hazırlanamadı.', 'Photos could not be prepared.'));
      const paths = await upload(p, files); btn.textContent = later ? tt('Sıraya alınıyor…', 'Scheduling…') : tt('Instagram’a gönderiliyor…', 'Posting to Instagram…');
      const r = await api('/publish', { acc: accId(), plan: p.id, caption: String(p.caption || ''), paths, at: later ? whenOf(p).toISOString() : null });
      if (r.queued){ p.igQueued = r.queued; toast(tt(`Tamam. ${p.date} ${p.time || '19:00'}’da @${r.username || ''} hesabında kendiliğinden paylaşılacak.`, `Done. It will post on @${r.username || ''} at ${p.date} ${p.time || '19:00'}.`)); }
      else { p.done = true; p.igLink = r.permalink || ''; toast(tt(`Paylaşıldı: @${r.username || ''}`, `Posted to @${r.username || ''}`)); }
      try { save(); } catch(_) {} try { closeModal(); } catch(_) {} try { render(); } catch(_) {} }
    catch(e){ btn.disabled = false; btn.textContent = label; delete btn.dataset.sure; toast(tt('Paylaşılamadı: ', 'Could not post: ') + String(e.message || e).slice(0, 140)); } }

  document.addEventListener('click', async e => { const b = e.target.closest('[data-action^="ig-"]'); if (!b) return; const a = b.dataset.action;
    if (a === 'ig-connect'){ b.disabled = true; b.textContent = tt('Meta açılıyor…', 'Opening Meta…');
      try { const a2 = window.PTSpaces && PTSpaces.current && PTSpaces.current(); const r = await api('/start', { acc: accId(), name: a2 ? PTSpaces.label(a2) : '' });
        try { sessionStorage.setItem('pt-ig-back', accId()); } catch(_) {} location.href = r.url; }
      catch(err){ b.disabled = false; b.textContent = tt('Instagram’ı bağla (otomatik paylaşım)', 'Connect Instagram (auto-post)');
        toast(/configured/.test(err.message) ? tt('Instagram bağlantısı henüz açılmadı (sunucu ayarı eksik).', 'Instagram connection is not switched on yet (server setting missing).') : String(err.message).slice(0, 140)); } }
    if (a === 'ig-now') publish(b.dataset.plan, b, false);
    if (a === 'ig-later') publish(b.dataset.plan, b, true);
    if (a === 'ig-unqueue'){ const p = state.plans.find(x => x.id === b.dataset.plan); if (!p) return;
      try { const sb = await PTCloud.client(); await sb.from('pt_ig_queue').delete().eq('id', p.igQueued).eq('status', 'scheduled'); } catch(_) {}
      delete p.igQueued; try { save(); } catch(_) {} toast(tt('Otomatik paylaşım iptal edildi.', 'Auto-post canceled.')); try { closeModal(); } catch(_) {} }
    if (a === 'ig-unlink'){ if (b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = tt('Kaldırmak için tekrar dokun', 'Tap again to disconnect'); return; }
      try { const sb = await PTCloud.client(); await sb.rpc('pt_ig_remove', { p_acc: accId() }); } catch(_) {}
      await load(true); toast(tt('Instagram bağlantısı kaldırıldı.', 'Instagram disconnected.')); try { closeModal(); } catch(_) {} } });

  /* back from Meta's sign-in */
  async function returned(){ const q = new URLSearchParams(location.search), n = q.get('ig'); if (!n) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (!/^[\w-]{32,80}$/.test(n)) return;
    for (let i = 0; i < 20 && !signedIn(); i++) await new Promise(r => setTimeout(r, 500));
    try { const r = await api('/finish', { nonce: n });
      if (r.acc && Array.isArray(state.accounts) && state.accounts.some(a => a.id === r.acc) && state.acc !== r.acc && window.PTSpaces){ try { PTSpaces.to(r.acc); } catch(_) {} }
      links = null; toast(tt(`Instagram bağlandı${r.username ? ': @' + r.username : ''}. Bir gönderiyi açıp “Şimdi paylaş” ya da “Saatinde otomatik paylaş”a dokunabilirsin.`, `Instagram connected${r.username ? ': @' + r.username : ''}. Open a post and tap “Post now” or “Post automatically on time”.`)); }
    catch(e){ toast(tt('Instagram bağlanamadı: ', 'Instagram was not connected: ') + String(e.message || e).slice(0, 120)); } }

  if (!window.PT_NATIVE){ returned(); setTimeout(() => { load().then(sweep); }, 2500); }
  setInterval(() => { if (document.visibilityState === 'visible') sweep(); }, 5 * 60e3);
  window.PTIG = { decorate, load, sweep, linkOf };
})();
