/* free account + cloud copy (supabase). sign in with an email code, no password.
   the plan (state) goes to the pt_state table, photos to the private "photos" bucket under <user id>/.
   only the public publishable key lives here; every row and file is locked to its owner by row level security.
   reels videos stay on the device for now (too large for the free tier). */
(function(){
  const URL_ = 'https://mtmjadjiofgopmutdvnw.supabase.co', KEYP = 'sb_publishable_fS-1AGEHPyL4hIMwtiWMgw_S9wC_-zu';
  const LS = 'pintertag-demo-v1', META = 'pintertag-cloud', TOKEN = 'sb-mtmjadjiofgopmutdvnw-auth-token';
  const LOCAL_ONLY = ['view', 'reorder', 'account', 'remembered', 'guest', 'trialOffered'];
  const HQ_SIDE = 2160;
  let sb = null, user = null, timer = null, busy = false, again = false, status = 'idle', lastErr = '';
  const meta = () => { try { return JSON.parse(localStorage.getItem(META) || '{}'); } catch(_) { return {}; } };
  const setMeta = o => { try { localStorage.setItem(META, JSON.stringify({ ...meta(), ...o })); } catch(_) {} };
  const tr = (a, b) => (typeof T === 'function' ? T(a, b) : a);
  const say = m => { try { toast(m); } catch(_) {} };

  /* ---------- client (loaded only when needed) ---------- */
  function lib(){ if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/supabase.js?v=2454'; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.appendChild(s); }); }
  async function client(){ if (sb) return sb; await lib();
    sb = window.supabase.createClient(URL_, KEYP, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: TOKEN } });
    sb.auth.onAuthStateChange((ev, s) => { const was = user && user.id; user = s ? s.user : null;
      if (!user) synced = null; if (user && user.id !== was && ev === 'SIGNED_IN') afterSignIn(); paint(); });
    const { data } = await sb.auth.getSession(); user = data.session ? data.session.user : null; return sb; }
  const signedHint = () => { try { return !!localStorage.getItem(TOKEN) || /access_token=|type=magiclink/.test(location.hash); } catch(_) { return false; } };

  /* ---------- what we send: the same slim copy the device keeps (photos as short references) ---------- */
  /* sign out and clear this device: plan, photos, link keys. Language and theme stay. */
  async function wipeOut(){ let keep = {};
    try { const o = JSON.parse(localStorage.getItem(LS) || '{}'); ['lang', 'langSet', 'theme'].forEach(k => { if (o[k] !== undefined) keep[k] = o[k]; }); } catch(_) {}
    try { await sb.auth.signOut(); } catch(_) {}
    user = null; sentTo = '';
    try { Object.keys(localStorage).forEach(k => { if (/^pintertag|^sb-/.test(k)) localStorage.removeItem(k); }); } catch(_) {}
    try { if (Object.keys(keep).length) localStorage.setItem(LS, JSON.stringify(keep)); } catch(_) {}
    try { await PTStore.clear(); } catch(_) {}
    try { sessionStorage.setItem('pt-signed-out', '1'); } catch(_) {}
    location.replace(location.pathname); }
  function snapshot(){ let o = {}; try { o = JSON.parse(localStorage.getItem(LS) || '{}'); } catch(_) {}
    LOCAL_ONLY.forEach(k => delete o[k]); return o; }
  function refs(x, out = new Set()){ if (typeof x === 'string'){ if (x.startsWith('idb:')) out.add(x.slice(4)); }
    else if (Array.isArray(x)) x.forEach(v => refs(v, out)); else if (x && typeof x === 'object') for (const k in x) refs(x[k], out); return out; }
  function photoIds(d){ const ids = new Set(); const add = arr => (arr || []).forEach(p => { if (p && p.id && !/^sample\d+$/.test(p.id)) ids.add(String(p.id)); });
    add(d.photos); add(d.storyMedia); for (const k in (d.spaces || {})){ add(d.spaces[k].photos); add(d.spaces[k].storyMedia); } return ids; }
  /* storage accepts short names of plain characters only: keep such keys as they are (so files already uploaded keep
     their names) and turn any other key into a short fixed name, the same on every device */
  const hash = (str, seed) => { let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++){ const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0'); };
  const safe = k => { k = String(k); return /^[A-Za-z0-9._-]{1,100}$/.test(k) ? k : 'h-' + hash(k, 1) + hash(k, 2) + (/:orig$/.test(k) ? '-orig' : ''); };
  const pathOf = (uid, k) => uid + '/' + safe(k);
  /* the database writes times as +00:00, the app as Z: compare the moments, not the text */
  const sameTime = (a, b) => !!a && !!b && Date.parse(a) === Date.parse(b);
  const linked = () => { const m = meta(); return !!user && (m.linked === user.id || (m.linked === undefined && m.uid === user.id)); };
  const link = () => setMeta({ linked: user.id });
  const countOf = d => photoIds(d || {}).size;
  const hasOwn = d => (d.plans || []).length > 0 || [...photoIds(d)].length > 0;
  const toBlob = v => v instanceof Blob ? Promise.resolve(v) : fetch(v).then(r => r.blob());
  const toData = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
  async function shrink(b){ try { const u = URL.createObjectURL(b); const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
      const r = Math.min(1, HQ_SIDE / Math.max(im.naturalWidth, im.naturalHeight)); if (r === 1 && b.size < 1.6e6){ URL.revokeObjectURL(u); return b; }
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      return await new Promise(res => c.toBlob(x => res(x || b), 'image/jpeg', .9)); } catch(_) { return b; } }

  /* ---------- push: files first, then the plan ---------- */
  async function push(force){ if (!user || restoring) return; if (!force && !linked()) return; if (busy){ again = true; return; } busy = true; status = 'saving'; paint(); let step = 'photos';
    try { const uid = user.id, d = snapshot(), m = meta(), up = new Set(m.uid === uid ? (m.up || []) : []);
      for (const k of refs(d)){ if (up.has(k)) continue; const v = await PTStore.get(k); if (!v) continue;
        const { error } = await sb.storage.from('photos').upload(pathOf(uid, k), await toBlob(v), { upsert: true, contentType: 'image/jpeg' });
        if (error) throw error; up.add(k); setMeta({ uid, up: [...up] }); }
      step = 'originals'; for (const id of photoIds(d)){ const k = id + ':orig'; if (up.has(k)) continue; const b = window.PTHQ && await PTHQ.get(id); if (!b){ up.add(k); continue; }
        const { error } = await sb.storage.from('photos').upload(pathOf(uid, k), await shrink(b), { upsert: true, contentType: 'image/jpeg' });
        if (error) throw error; up.add(k); setMeta({ uid, up: [...up] }); }
      step = 'plan ' + Math.round(JSON.stringify(d).length / 1024) + 'KB'; const row = { user_id: uid, data: d, updated_at: new Date().toISOString() };
      if (typeof m.marketing === 'boolean') row.marketing = m.marketing;
      const { error } = await sb.from('pt_state').upsert(row); if (error) throw error;
      setMeta({ uid, up: [...up], at: row.updated_at, dirty: false, linked: uid }); status = 'ok'; lastErr = '';
    } catch (e) { status = 'error'; lastErr = '[' + (step || 'push') + '] ' + String(e && (e.message || e.error || e.statusCode) || e); try { console.error('pt cloud', e); } catch(_) {} }
    finally { busy = false; paint(); if (again){ again = false; schedule(1500); } } }
  function schedule(ms = 4000){ if (!user) return; clearTimeout(timer); timer = setTimeout(push, ms); }

  /* ---------- pull: bring the account's plan and photos onto this device ---------- */
  /* restore: the account's photos come back first (six at a time, with a progress screen the person can't tap through),
     the plan is swapped in only once its photos are on the device, and the full-size originals follow quietly afterwards */
  let restoring = false;
  const pool = async (list, n, fn) => { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length){ const x = list[i++]; try { await fn(x); } catch(_) {} } })); };
  function veil(done, all){ let v = document.getElementById('pt-restore');
    if (done === null){ if (v) v.remove(); return; }
    if (!v){ v = document.createElement('div'); v.id = 'pt-restore'; v.setAttribute('role', 'status'); v.setAttribute('aria-live', 'polite'); document.body.appendChild(v); }
    v.innerHTML = `<div class="pt-r-in"><div class="pt-w-brand">pintertag</div><p>${tr('Hesabın geri yükleniyor', 'Bringing your account back')}</p>
      <div class="pt-r-bar"><i style="width:${all ? Math.round(done / all * 100) : 4}%"></i></div><small>${all ? `${done} / ${all} ${tr('fotoğraf', 'photos')}` : tr('Hazırlanıyor…', 'Getting ready…')}</small>
      <small class="pt-r-note">${tr('Sayfayı kapatma. Biter bitmez her şey eskisi gibi görünür.', 'Keep this page open. Everything looks as before as soon as it’s done.')}</small></div>`; }
  async function restore(row){ const uid = user.id, d = row.data || {}; status = 'loading'; restoring = true; paint(); veil(0, 0);
    try { const up = new Set(), keys = [...refs(d)]; let done = 0; veil(0, keys.length);
      await pool(keys, 6, async k => { up.add(k); if (!(await PTStore.get(k))){ const { data: b } = await sb.storage.from('photos').download(pathOf(uid, k)); if (b) await PTStore.put(k, await toData(b)); } veil(++done, keys.length); });
      try { const prev = localStorage.getItem(LS); if (prev && countOf(JSON.parse(prev)) > 0) localStorage.setItem(LS + '-before-restore', prev); } catch(_) {}
      const keep = {}; ['lang', 'langSet', 'theme', 'guest', 'account', 'remembered'].forEach(k => { if (state[k] !== undefined) keep[k] = state[k]; });
      /* the language stays the one this device opened with; the account's copy never switches it */
      try { const pl = localStorage.getItem('pt-lang'); if (pl === 'tr' || pl === 'en'){ keep.lang = pl; keep.langSet = true; } } catch(_) {}
      const next = Object.assign({ photos: [], plans: [], result: [], before: [], recipes: [] }, JSON.parse(JSON.stringify(d)), keep);
      try { await PTStore.hydrate(next); } catch(_) {}
      Object.keys(state).forEach(k => { if (!['lang', 'theme', 'view'].includes(k)) delete state[k]; }); Object.assign(state, next);
      clearTimeout(timer); try { save(); } catch(_) {}
      photoIds(d).forEach(id => up.add(id + ':orig'));
      setMeta({ uid, up: [...up], at: row.updated_at, dirty: false }); status = 'ok';
      /* full-size originals for crops and shares: in the background, never blocking */
      const ids = [...photoIds(d)]; setTimeout(() => pool(ids, 3, async id => { if (window.PTHQ && await PTHQ.get(id)) return;
        const { data: b } = await sb.storage.from('photos').download(pathOf(uid, id + ':orig')); if (b) await PTStore.put(id + ':orig', b); }), 1500);
    } finally { restoring = false; veil(null); paint(); try { render(); } catch(_) {} } }
  async function fetchRow(){ const { data, error } = await sb.from('pt_state').select('data, updated_at, marketing').eq('user_id', user.id).maybeSingle(); if (error) throw error; return data; }

  /* first sign in on a device, or a newer copy from another device */
  let synced = null;
  async function afterSignIn(){ if (!user || synced === user.id) return; synced = user.id; if (!meta().up) window.PTStats && PTStats.track('signup'); try { const row = await fetchRow(), m = meta(), mine = m.uid === user.id;
      if (!row){ await push(true); link(); say(tr('Hesabın hazır. Planın artık yedekleniyor.', 'Account ready. Your plan is backed up now.')); return; }
      if (typeof m.marketing !== 'boolean' && typeof row.marketing === 'boolean') setMeta({ marketing: row.marketing });
      const local = snapshot(), localHas = hasOwn(local), cloudHas = hasOwn(row.data || {});
      const nLocal = countOf(local), nCloud = countOf(row.data);
      /* the account's copy is newer: take it, unless this device holds clearly more photos (then ask) */
      if (mine && !m.dirty){ if (sameTime(row.updated_at, m.at)){ link(); schedule(500); return; }
        if (nLocal > nCloud){ choose(row); return; } await restore(row); link(); return; }
      if (!localHas || (mine && sameTime(row.updated_at, m.at))){ await restore(row); link(); if (cloudHas) say(tr('Planın geri geldi.', 'Your plan is back.')); return; }
      if (!cloudHas){ await push(true); link(); return; }
      choose(row);
    } catch (e) { status = 'error'; lastErr = '[sync] ' + String(e && (e.message || e.error || e.statusCode) || e); try { console.error('pt cloud', e); } catch(_) {} paint(); }
    finally { /* after sign in: bring back any photo this device has lost from the backup */
    try { if ((state.photos || []).some(p => p.lost) && await PTStore.hydrate(state)){ save(); render(); } } catch(_) {} } }
  function choose(row){ const when = new Date(row.updated_at).toLocaleString(state.lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const nC = countOf(row.data), nL = countOf(snapshot()), accN = d => ((d && d.accounts) || []).length || 1;
    modal(tr('hangisi kalsın?', 'which one stays?'), `<div class="cl-sheet"><p>${tr('Hem hesabında hem bu cihazda bir plan var. Fotoğrafı çok olanı seç; diğerinin yerine geçer.', 'There is a plan in your account and on this device. Pick the one with your photos; it replaces the other.')}</p>
      <button class="cl-opt" data-action="cl-take-cloud"><b>${tr('Hesabımdakini getir', 'Bring my account’s plan')}</b><small>${tr(`${nC} fotoğraf · ${accN(row.data)} hesap · son kayıt `, `${nC} photos · ${accN(row.data)} accounts · last saved `) + when}</small></button>
      <button class="cl-opt" data-action="cl-take-local"><b>${tr('Bu cihazdakini kaydet', 'Keep this device’s plan')}</b><small>${tr(`${nL} fotoğraf · ${accN(snapshot())} hesap · hesaptaki planın yerine geçer`, `${nL} photos · ${accN(snapshot())} accounts · replaces your account’s plan`)}</small></button></div>`);
    pendingRow = row; }
  let pendingRow = null;

  /* ---------- sign in sheet ---------- */
  let sentTo = '';
  /* ---------- one-tap sign-in: Google / Apple, shown only for providers switched on in the project (web only for now) ---------- */
  let providers = null, mode = '';
  async function enabled(){ if (providers) return providers; if (window.PT_NATIVE) return (providers = {});
    try { const r = await fetch(URL_ + '/auth/v1/settings', { headers: { apikey: KEYP } }); const j = r.ok ? await r.json() : {}; const x = j.external || {};
      providers = { google: !!x.google, apple: !!x.apple }; } catch(_) { providers = {}; } return providers; }
  const G_ICON = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const A_ICON = '<svg viewBox="0 0 384 512" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>';
  function oauthRow(p){ if (!p || (!p.google && !p.apple)) return '';
    return `<div class="cl-oauth">${p.apple ? `<button type="button" class="cl-oa cl-oa-apple" data-action="cl-oauth" data-p="apple">${A_ICON}<span>${tr('Apple ile devam et', 'Continue with Apple')}</span></button>` : ''}${p.google ? '<div class="cl-gsi" data-gsi></div>' : ''}</div><div class="cl-or"><span>${tr('ya da e-postayla', 'or with email')}</span></div>`; }
  /* Google's own button: signs in with an ID token, so no client secret is ever needed */
  const GOOGLE_CID = '1002169797202-crircll26ag7ilbu5scs4h4fjle2umrc.apps.googleusercontent.com';
  let gsiP = null, rawNonce = '';
  const gsiLib = () => gsiP || (gsiP = new Promise((res, rej) => { if (window.google && google.accounts && google.accounts.id) return res();
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = res; sc.onerror = () => { gsiP = null; rej(new Error('gsi')); }; document.head.appendChild(sc); }));
  async function mountGsi(){ const slots = [...document.querySelectorAll('[data-gsi]:not([data-done])')]; if (!slots.length) return;
    try { await gsiLib();
      rawNonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce)); const hashed = Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
      google.accounts.id.initialize({ client_id: GOOGLE_CID, nonce: hashed, ux_mode: 'popup', itp_support: true, use_fedcm_for_button: true,
        callback: async r => { try { await client(); setMeta({ consent: Date.now(), welcomed: 1 });
          const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token: r.credential, nonce: rawNonce }); if (error) throw error;
          document.querySelectorAll('.pt-welcome').forEach(x => x.remove()); state.guest = true; document.getElementById('pt-onb')?.remove(); document.body.classList.remove('pt-onb-open'); closeModal(); say(tr('Google ile giriş yapıldı.', 'Signed in with Google.'));
        } catch (err) { say(tr('Google ile olmadı, e-postayla dene.', 'Google sign-in didn’t work; try email.')); } } });
      slots.forEach(el => { el.dataset.done = '1'; const w = Math.min(400, Math.max(200, Math.round(el.getBoundingClientRect().width || 320)));
        google.accounts.id.renderButton(el, { type: 'standard', theme: document.body.classList.contains('dark') ? 'outline' : 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'center', width: w, locale: state.lang === 'tr' ? 'tr' : 'en' }); });
    } catch(_) { slots.forEach(el => { const g = el.closest('.cl-btn-g'); if (g){ g.remove(); return; } const box = el.closest('.cl-oauth') || el, nx = box.nextElementSibling;
        if (nx && /\b(cl-or|pt-w-or)\b/.test(nx.className)) nx.remove(); if (box.classList.contains('cl-oauth') && box.children.length <= 1) box.remove(); else el.remove(); }); } }
  new MutationObserver(() => { if (document.querySelector('[data-gsi]:not([data-done])')) mountGsi(); }).observe(document.body, { childList: true, subtree: true });

  async function oauth(p){ await client(); setMeta({ consent: Date.now(), welcomed: 1 });
    const { error } = await sb.auth.signInWithOAuth({ provider: p, options: { redirectTo: location.origin + location.pathname } }); if (error) throw error; }

  /* ---------- first visit: a quiet welcome with the ways in; never a wall ---------- */
  function welcome(){ if (user || signedHint() || /[?&]signup=1/.test(location.search) || meta().welcomed || hasOwn(snapshot()) || document.querySelector('.pt-welcome')) return;
    const w = document.createElement('div'); w.className = 'pt-welcome'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Pintertag');
    const paintW = p => { w.innerHTML = `<div class="pt-w-in"><img class="pt-w-logo" src="assets/logo.png" alt="" width="44" height="50"><div class="pt-w-brand">pintertag</div>
      <h1>${tr('Akışının sanat yönetmeni.', 'Your feed’s art director.')}</h1><p>${tr('Sonraki 9 gönderini planla, her hesabı tek yerden yönet.', 'Plan your next 9 posts. Run every account from one place.')}</p>
      <div class="pt-w-act">${p && p.apple ? `<button class="cl-oa cl-oa-apple" data-action="cl-w-oauth" data-p="apple">${A_ICON}<span>${tr('Apple ile devam et', 'Continue with Apple')}</span></button>` : ''}${p && p.google ? '<div class="cl-gsi" data-gsi></div>' : ''}
        ${p && (p.google || p.apple) ? `<div class="pt-w-or"><span>${tr('ya da e-postayla', 'or with email')}</span></div>` : ''}
        <div class="pt-w-pair"><button class="pill solid wide" data-action="cl-w-up">${tr('Hesap oluştur', 'Sign up')}</button><button class="pill wide" data-action="cl-w-in">${tr('Giriş yap', 'Log in')}</button></div>
        <button class="pt-w-skip" data-action="cl-w-skip">${tr('Hesapsız dene', 'Try without an account')}</button></div>
      <small>${p && (p.google || p.apple) ? tr('Devam edersen planının AB’deki (İrlanda) sunucuda yedeklenmesine rıza vermiş ve ', 'By continuing you agree that your plan is backed up on a server in the EU (Ireland) and accept the ') : tr('Hesap açarsan ', 'If you sign up you accept the ')}<button class="cl-link" data-action="m-legal" data-doc="terms">${tr('Kullanım Koşulları', 'Terms')}</button>${tr('’nı kabul etmiş olursun.', '.')}</small></div>`; };
    paintW(null); document.body.appendChild(w); enabled().then(p => { if (document.body.contains(w)) paintW(p); }); }
  const closeWelcome = () => { setMeta({ welcomed: 1 }); if (!state.account){ state.guest = true; try { save(); } catch(_) {} } document.querySelectorAll('.pt-welcome').forEach(x => x.remove()); };
  setTimeout(welcome, 400);

  /* one centred column, like the sign-in sheets people know: the ways in stacked as equal buttons, email opens its own step */
  let step = 'choose';
  const MAIL_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const legalLine = () => `<p class="cl-note">${tr('Devam edersen ', 'By continuing you accept the ')}<button type="button" class="cl-link" data-action="m-legal" data-doc="terms">${tr('Koşullar', 'Terms')}</button>${tr(' ve ', ' and ')}<button type="button" class="cl-link" data-action="m-legal" data-doc="privacy">${tr('Gizlilik', 'Privacy')}</button>${tr('’i kabul etmiş olursun.', '.')}</p>`;
  function sheet(){ const m = meta(); if (!mode) mode = m.last ? 'in' : 'up';
    if (user) return modal(tr('hesabın.', 'your account.'), `<div class="cl-sheet cl-center"><span class="cl-av cl-av-lg">${esc((user.email || '?')[0].toUpperCase())}</span>
      <div class="cl-id"><b>${esc(user.email || '')}</b><small class="cl-state">${stateLine()}</small></div>
      <p class="cl-note">${tr('Grid’in, planların ve fotoğrafların hesabında yedekli. Başka cihazda aynı hesapla girince hepsi gelir. Reels videoları şimdilik sadece bu cihazda.', 'Your grid, plans and photos are backed up to your account. Sign in with the same account on another device and it all comes back. Reels videos stay on this device for now.')}</p>
      <label class="m-check"><input type="checkbox" id="cl-mk" ${m.marketing ? 'checked' : ''}><span>${tr('Yeni özellik ve ipuçlarını e-postayla almak istiyorum.', 'Email me new features and tips.')}</span></label>
      <div class="cl-stack">${action('cl-sync', tr('Şimdi yedekle', 'Back up now'), 'cl-btn')}${action('cl-out', tr('Çıkış yap', 'Sign out'), 'cl-btn ghost')}</div>
      <button class="cl-del" data-action="cl-del">${tr('Hesabımı sil', 'Delete my account')}</button></div>`);
    if (sentTo) return modal(tr('kodu gir.', 'enter your code.'), `<form class="cl-sheet cl-center" id="cl-code-form"><span class="cl-av cl-av-lg cl-av-soft">${MAIL_ICON}</span>
      <p class="cl-lead">${tr(`<b>${esc(sentTo)}</b> adresine 6 haneli bir kod gönderdik.`, `We sent a 6-digit code to <b>${esc(sentTo)}</b>.`)}</p>
      <input class="cl-input cl-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" placeholder="••••••" required>
      <div class="cl-stack"><button class="cl-btn" type="submit">${tr('Giriş yap', 'Sign in')}</button></div>
      <p class="cl-note">${tr('E-postadaki butona da dokunabilirsin. Gelmediyse spam klasörüne bak.', 'You can also tap the button in the email. Not there? Check spam.')}</p>
      <button type="button" class="cl-link" data-action="cl-back">${tr('Başka e-posta kullan', 'Use another email')}</button></form>`);
    const last = m.last || '', signin = mode === 'in', p = providers || {}, any = p.google || p.apple;
    const title = signin ? tr('giriş yap.', 'log in.') : tr('hesap oluştur.', 'sign up.');
    const lead = signin ? tr('Planın ve fotoğrafların seni bekliyor.', 'Your plan and photos are waiting.') : tr('Ücretsiz. Planın yedeklenir, her cihazda açılır.', 'Free. Your plan is backed up and opens on any device.');
    const swap = `<p class="cl-swap">${signin ? tr('Hesabın yok mu? ', 'New here? ') : tr('Zaten hesabın var mı? ', 'Have an account? ')}<button type="button" class="cl-link" data-action="cl-mode" data-m="${signin ? 'up' : 'in'}">${signin ? tr('Hesap oluştur', 'Sign up') : tr('Giriş yap', 'Log in')}</button></p>`;
    if (any && step !== 'email') return modal(title, `<div class="cl-sheet cl-center cl-auth"><img class="cl-logo" src="assets/logo.png" alt="" width="34" height="38"><p class="cl-lead">${lead}</p>
      <div class="cl-stack">${p.google ? '<div class="cl-btn cl-btn-g"><div class="cl-gsi" data-gsi></div></div>' : ''}${p.apple ? `<button type="button" class="cl-btn" data-action="cl-oauth" data-p="apple">${A_ICON}<span>${tr('Apple ile devam et', 'Continue with Apple')}</span></button>` : ''}
        <button type="button" class="cl-btn" data-action="cl-step" data-s="email">${MAIL_ICON}<span>${tr('E-postayla devam et', 'Continue with email')}</span></button></div>
      ${legalLine()}${swap}</div>`);
    modal(title, `<form class="cl-sheet cl-center cl-auth" id="cl-mail-form">${any ? '' : '<img class="cl-logo" src="assets/logo.png" alt="" width="34" height="38">'}<p class="cl-lead">${any ? tr('Şifre yok: e-postana 6 haneli bir kod gelir.', 'No password: we email you a 6-digit code.') : lead}</p>
      <input class="cl-input" name="email" type="email" autocomplete="email" inputmode="email" placeholder="${tr('e-posta adresin', 'your email')}" value="${esc(last)}" required>
      ${signin ? '' : `<label class="m-check"><input type="checkbox" name="consent" required><span>${tr('Yedeğimin AB’deki (İrlanda) sunucuda saklanmasına açık rıza veriyorum.', 'I consent to my backup being stored on a server in the EU (Ireland).')}</span></label>
      <label class="m-check"><input type="checkbox" name="mk"><span>${tr('Yeni özellikleri e-postayla almak istiyorum.', 'Email me new features.')}</span></label>`}
      <div class="cl-stack"><button class="cl-btn" type="submit">${signin ? tr('Giriş kodu gönder', 'Send me a login code') : tr('Kod gönder, hesabı aç', 'Send code and sign up')}</button></div>
      ${any ? `<button type="button" class="cl-link" data-action="cl-step" data-s="choose">${tr('← Diğer seçenekler', '← Other options')}</button>` : legalLine()}${swap}</form>`); }
  function stateLine(){ const m = meta();
    if (status === 'saving' || status === 'loading') return tr('Yedekleniyor…', 'Backing up…');
    if (status === 'error') return tr('Yedeklenemedi', 'Backup failed') + (lastErr ? ' · ' + String(lastErr).slice(0, 140) : tr('. İnternetini kontrol et.', '. Check your connection.'));
    if (m.at) return tr('Yedeklendi · ', 'Backed up · ') + new Date(m.at).toLocaleTimeString(state.lang === 'tr' ? 'tr-TR' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    return tr('Bağlandı', 'Connected'); }
  function paint(){ const s = document.querySelector('#modal[open] .cl-state'); if (s) s.textContent = stateLine(); card(); }

  /* settings: the "this device" card becomes the account card */
  function card(){ document.querySelectorAll('.m-acct-card').forEach(b => { b.dataset.action = 'cl-open'; delete b.dataset.page;
    const html = user ? `<span class="m-avatar">${esc((user.email || 'P')[0].toUpperCase())}</span><span><b>${esc(user.email || '')}</b><small>${stateLine()}</small></span><em class="m-badge">${tr('Ücretsiz', 'Free')}</em>`
      : `<span class="m-avatar" aria-hidden="true">+</span><span><b>${tr('Ücretsiz hesap aç', 'Create a free account')}</b><small>${tr('Planın yedeklensin, kaybolmasın', 'Back up your plan so it’s never lost')}</small></span><em class="m-badge">${tr('Ücretsiz', 'Free')}</em>`;
    if (b.dataset.cl !== html){ b.innerHTML = html; b.dataset.cl = html; }
    const box = b.closest('.native-settings-content') || b.parentElement; if (!box || box.closest('.pd-set-r')) return;
    let r = box.querySelector(':scope > .cl-auth-row'); if (!r){ r = document.createElement('button'); r.type = 'button'; r.className = 'cl-auth-row'; box.appendChild(r); }
    const t = user ? tr('Çıkış yap', 'Log out') : tr('Giriş yap', 'Log in'), act = user ? 'cl-out' : 'cl-open-in';
    if (r.dataset.action !== act){ r.dataset.action = act; r.textContent = t; r.classList.toggle('out', !!user); } }); nudge(); }

  /* home: one quiet line while the plan lives only on this device */
  function nudge(){ const grid = document.querySelector('.simple-app .pt-plan-bar'), old = document.querySelector('.cl-nudge');
    const show = grid && !user && !signedHint() && hasOwn(snapshot()) && !(Date.now() < (meta().snooze || 0));
    if (!show){ if (old) old.remove(); return; } if (old) return;
    const n = document.createElement('div'); n.className = 'cl-nudge';
    n.innerHTML = `<button data-action="cl-open"><b>${tr('Planın sadece bu telefonda.', 'Your plan lives only on this phone.')}</b><span>${tr('Ücretsiz hesapla yedekle', 'Back it up with a free account')}</span></button><button class="cl-x" data-action="cl-snooze" aria-label="${tr('Kapat', 'Close')}">×</button>`;
    grid.before(n); }

  /* ---------- actions ---------- */
  document.addEventListener('click', async e => { const b = e.target.closest('[data-action]'); if (!b) return; const a = b.dataset.action;
    if (!/^cl-/.test(a)) return; e.preventDefault(); e.stopImmediatePropagation();
    try {
      if (a === 'cl-oauth'){ b.disabled = true; try { await oauth(b.dataset.p); } catch (err) { b.disabled = false; say(tr('Şu an olmadı, e-postayla dene.', 'That didn’t work right now; try email.')); } return; }
      if (a === 'cl-w-oauth'){ b.disabled = true; try { await oauth(b.dataset.p); } catch (err) { b.disabled = false; say(tr('Şu an olmadı, e-postayla dene.', 'That didn’t work right now; try email.')); } return; }
      if (a === 'cl-w-mail' || a === 'cl-w-in' || a === 'cl-w-up'){ mode = a === 'cl-w-in' ? 'in' : 'up'; step = 'choose'; closeWelcome(); await enabled(); sheet(); return; }
      if (a === 'cl-step'){ step = b.dataset.s === 'email' ? 'email' : 'choose'; sheet(); if (step === 'email') setTimeout(() => document.querySelector('#cl-mail-form [name=email]')?.focus(), 60); return; }
      if (a === 'cl-mode'){ mode = b.dataset.m === 'in' ? 'in' : 'up'; const e = document.querySelector('#cl-mail-form [name=email]'); if (e) setMeta({ last: e.value.trim().toLowerCase() }); sheet(); return; }
      if (a === 'cl-open-in'){ mode = 'in'; step = 'choose'; await enabled(); sheet(); return; }
      if (a === 'cl-w-skip'){ closeWelcome(); return; }
      if (a === 'cl-open'){ step = 'choose'; if (!providers) enabled().then(() => { if (!user && document.getElementById('cl-mail-form')) sheet(); });
        sheet(); client().then(() => { paint(); if (user && document.querySelector('#cl-mail-form')) sheet(); }).catch(() => {}); }
      if (a === 'cl-snooze'){ setMeta({ snooze: Date.now() + 3 * 864e5 }); nudge(); }
      if (a === 'cl-back'){ sentTo = ''; sheet(); }
      if (restoring && /^cl-(sync|out|take)/.test(a)){ say(tr('Hesabın geri yükleniyor, biraz bekle.', 'Your account is still coming back, one moment.')); return; }
      if (a === 'cl-sync'){ const mk = document.getElementById('cl-mk'); if (mk) setMeta({ marketing: mk.checked });
        /* Back up now never overwrites a fuller copy in the account without asking */
        const row = await fetchRow(); if (row && countOf(row.data) > countOf(snapshot()) && !sameTime(row.updated_at, meta().at)){ choose(row); return; }
        await push(true); say(status === 'ok' ? tr('Yedeklendi.', 'Backed up.') : tr('Yedeklenemedi.', 'Backup failed.')); }
      /* signing out leaves nothing behind on this device: the plan is backed up first, then this device is cleared.
         If the backup cannot be confirmed, nothing is cleared until the person decides. */
      if (a === 'cl-out'){ b.disabled = true; say(tr('Yedekleniyor…', 'Backing up…'));
        if (linked()) await push();
        const m = meta();
        if (!linked() || status !== 'ok' || m.dirty){ b.disabled = false;
          modal(tr('yedek doğrulanamadı', 'backup not confirmed'), `<div class="cl-sheet"><p>${tr('Bu cihazdaki son değişikliklerin hesabına yedeklendiğini doğrulayamadım. Çıkış yaparsan bu cihaz temizlenir; yedeklenmemiş değişiklikler kaybolabilir.', 'I could not confirm that the latest changes on this device are backed up. Signing out clears this device; changes that are not backed up may be lost.')}</p>
            <div class="actions">${action('cl-sync', tr('Önce yedekle', 'Back up first'), 'pill solid')}${action('cl-out-wipe', tr('Yine de çıkış yap', 'Sign out anyway'), 'pill')}</div></div>`); return; }
        await wipeOut(); }
      if (a === 'cl-out-wipe'){ b.disabled = true; await wipeOut(); }
      if (a === 'cl-take-cloud' && pendingRow){ closeModal(); await restore(pendingRow); pendingRow = null; link(); say(tr('Hesabındaki plan getirildi.', 'Your account’s plan is here.')); }
      if (a === 'cl-take-local'){ closeModal(); pendingRow = null; setMeta({ uid: user.id, dirty: true }); await push(true); link(); say(tr('Bu cihazdaki plan hesabına kaydedildi.', 'This device’s plan is saved to your account.')); }
      if (a === 'cl-del'){ modal(tr('hesabı sil?', 'delete account?'), `<div class="cl-sheet"><p>${tr('Hesabın, buluttaki planın ve fotoğrafların kalıcı olarak silinir. Bu cihazdaki planın kalır. Geri alınamaz.', 'Your account, cloud plan and photos are deleted for good. The plan on this device stays. This can’t be undone.')}</p><div class="actions">${action('cl-del-yes', tr('Kalıcı olarak sil', 'Delete for good'), 'pill m-danger')}${action('cl-open', tr('Vazgeç', 'Cancel'), 'pill')}</div></div>`); }
      if (a === 'cl-del-yes'){ b.disabled = true; await removeAccount(); closeModal(); say(tr('Hesabın silindi.', 'Your account is deleted.')); }
    } catch (err) { say(tr('Bir sorun oldu: ', 'Something went wrong: ') + (err && err.message || err)); paint(); }
  }, true);
  document.addEventListener('change', e => { if (e.target && e.target.id === 'cl-mk'){ setMeta({ marketing: e.target.checked, dirty: true }); schedule(800); } });
  document.addEventListener('submit', async e => { const f = e.target; if (!f || !/^cl-/.test(f.id)) return; e.preventDefault();
    const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    try { await client();
      if (f.id === 'cl-mail-form'){ const email = f.elements.email.value.trim().toLowerCase(), up = mode !== 'in'; setMeta({ ...(f.elements.mk ? { marketing: !!f.elements.mk.checked } : {}), ...(up ? { consent: Date.now() } : {}), last: email });
        const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: up, emailRedirectTo: location.origin + location.pathname } });
        if (error && !up && /signup|not allowed|not found|otp_disabled/i.test(error.message || '')){ mode = 'up'; sheet(); say(tr('Bu e-postayla hesap yok. Hesap oluşturabilirsin.', 'No account with this email yet. You can sign up.')); return; }
        if (error) throw error; sentTo = email; sheet(); setTimeout(() => document.querySelector('.cl-code')?.focus(), 60); }
      if (f.id === 'cl-code-form'){ const token = f.elements.code.value.replace(/\D/g, '');
        const { error } = await sb.auth.verifyOtp({ email: sentTo, token, type: 'email' }); if (error) throw error;
        sentTo = ''; closeModal(); state.guest = true; document.getElementById('pt-onb')?.remove(); document.body.classList.remove('pt-onb-open'); say(tr('Giriş yapıldı.', 'Signed in.')); }
    } catch (err) { const msg = String(err && err.message || err);
      say(/rate|seconds|too many/i.test(msg) ? tr('Çok sık denendi. Biraz bekleyip tekrar dene.', 'Too many tries. Wait a moment and try again.')
        : /expired|invalid|token/i.test(msg) ? tr('Kod hatalı ya da süresi geçmiş.', 'The code is wrong or expired.') : tr('Olmadı: ', 'Didn’t work: ') + msg);
      if (btn) btn.disabled = false; } }, true);

  async function removeAccount(){ const uid = user.id;
    for (;;){ const { data, error } = await sb.storage.from('photos').list(uid, { limit: 1000 }); if (error) throw error; if (!data || !data.length) break;
      const { error: e2 } = await sb.storage.from('photos').remove(data.map(o => uid + '/' + o.name)); if (e2) throw e2; if (data.length < 1000) break; }
    const { error } = await sb.rpc('delete_my_account'); if (error) throw error;
    await sb.auth.signOut(); user = null; localStorage.removeItem(META); paint(); }

  /* every local save marks the device copy as newer and backs it up a few seconds later */
  const _save = PTStore.save;
  PTStore.save = function(st, warn){ const r = _save.apply(this, arguments); if (user){ setMeta({ dirty: true }); schedule(); } return r; };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && user && meta().dirty) push(); });
  let raf = 0; new MutationObserver(() => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; card(); }); }).observe(document.body, { childList: true, subtree: true });

  /* every open Pintertag tab follows a sign out or a sign in made in another tab, so no tab keeps an old copy */
  window.addEventListener('storage', e => { if (e.key !== TOKEN) return; const was = !!e.oldValue, now = !!e.newValue;
    if (was !== now) setTimeout(() => location.replace(location.pathname), 300); });
  /* returning user (or coming back from the email link): connect quietly */
  if (signedHint()) client().then(() => { if (user) afterSignIn(); paint(); }).catch(() => {});
  /* from the score page: "plan your next 9 posts" opens the free account sheet once */
  if (/[?&]signup=1/.test(location.search) && !signedHint()) setTimeout(() => { try { history.replaceState(null, '', location.pathname); } catch(_) {} if (!user) sheet(); }, 2200);
  try { if (sessionStorage.getItem('pt-signed-out')){ sessionStorage.removeItem('pt-signed-out'); setTimeout(() => say(tr('Çıkış yapıldı. Bu cihazda planından hiçbir şey kalmadı; tekrar girince her şey geri gelir.', 'Signed out. Nothing of your plan is left on this device; sign in again to bring it all back.')), 900); } } catch(_) {}
  window.PTCloud = { push, client, path: pathOf, get busy(){ return busy; }, get user(){ return user; }, get status(){ return status; }, get error(){ return lastErr; }, _set(c, u){ sb = c; user = u; } };
})();
