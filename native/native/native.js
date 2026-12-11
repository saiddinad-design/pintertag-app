/* native layer for the iOS app (Capacitor). loaded only in the app bundle, before the app scripts.
   - share sheet: navigator.share / canShare with files go through the iOS share sheet (Instagram, Save Image, AirDrop)
   - post reminders: every planned post with a date and time gets a local notification at that time
   - haptics on key actions, light status bar, splash hidden once the app has drawn */
(function(){
  const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  window.PT_NATIVE = true;
  const { Share } = window.capacitorShare || {}, { Filesystem, Directory } = window.capacitorFilesystemPluginCapacitor || window.capacitorFilesystem || {};
  const { LocalNotifications } = window.capacitorLocalNotifications || {}, { Haptics, ImpactStyle } = window.capacitorHaptics || {};
  const { StatusBar, Style } = window.capacitorStatusBar || {}, { SplashScreen } = window.capacitorSplashScreen || {};
  const tr = (a, b) => (typeof T === 'function' ? T(a, b) : b);

  /* ---------- share sheet ---------- */
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  const safeName = (n, i) => (String(n || 'pintertag-' + i).replace(/[^\w.\-]+/g, '-').slice(-80)) || ('pintertag-' + i);
  if (Share && Filesystem){
    navigator.canShare = data => !!data && (!data.files || data.files.length > 0);
    navigator.share = async data => {
      data = data || {}; const files = [];
      for (const [i, f] of (data.files || []).entries()){
        const r = await Filesystem.writeFile({ path: 'share/' + Date.now() + '-' + safeName(f.name, i), data: await b64(f), directory: Directory.Cache, recursive: true });
        files.push(r.uri); }
      try { await Share.share({ text: data.text || undefined, url: data.url || undefined, files: files.length ? files : undefined, dialogTitle: data.title || undefined }); }
      catch (e){ const m = String(e && (e.message || e)); if (/cancel/i.test(m)){ const err = new Error('Share canceled'); err.name = 'AbortError'; throw err; } throw e; } };
  }

  /* ---------- post reminders ---------- */
  const idOf = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000 || 1; };
  let asked = false, timer = null;
  /* every account's planned posts, not only the open one */
  function allPlans(){ const S = window.PTSpaces;
    if (!S) return (state.plans || []).map(p => ({ p, acc: null, name: '' }));
    return S.summary().rows.flatMap(r => (S.dataOf(r.a.id).plans || []).map(p => ({ p, acc: r.a.id, name: S.label(r.a) }))); }
  async function syncReminders(){
    if (!LocalNotifications || typeof state === 'undefined') return;
    const now = Date.now(), soon = allPlans().filter(x => x.p && x.p.date && x.p.time && !x.p.done).map(x => Object.assign(x, { at: new Date(x.p.date + 'T' + x.p.time + ':00') }))
      .filter(x => !isNaN(x.at) && x.at.getTime() > now + 60000).sort((a, b) => a.at - b.at).slice(0, 60);
    try {
      const pending = await LocalNotifications.getPending(); if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
      if (!soon.length) return;
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted'){ if (asked || perm.display === 'denied') return; asked = true; perm = await LocalNotifications.requestPermissions(); if (perm.display !== 'granted') return; }
      await LocalNotifications.schedule({ notifications: soon.map(({ p, at, acc, name }) => ({ id: idOf(p.id), at,
        title: (name ? name + ' · ' : '') + (p.purpose === 'story' ? tr('Story zamanı', 'Story time') : tr('Paylaşım zamanı', 'Time to post')),
        body: (p.caption ? String(p.caption).slice(0, 90) : tr('Planladığın post hazır. Dokun, paylaş.', 'Your planned post is ready. Tap to share.')), extra: { plan: p.id, acc: acc || '' } })) });
    } catch (_) {} }
  /* tapping a reminder opens that account and the post, with its Share button */
  let wanted = null;
  function openWanted(){ if (!wanted || typeof state === 'undefined' || typeof simpleDate !== 'function') return; const x = wanted; wanted = null;
    try { if (x.acc && window.PTSpaces && state.acc !== x.acc) PTSpaces.to(x.acc);
      const p = (state.plans || []).find(q => q && q.id === x.plan); if (p && p.photos && p.photos[0]) setTimeout(() => simpleDate(p.photos[0], p.id), 300); } catch (_) {} }
  if (LocalNotifications) try { LocalNotifications.addListener('localNotificationActionPerformed', ev => { const e = ev && ev.notification && ev.notification.extra || {}; if (!e.plan) return;
    wanted = e; if (document.readyState === 'complete') setTimeout(openWanted, 400); else window.addEventListener('load', () => setTimeout(openWanted, 900), { once: true }); }); } catch (_) {}
  const later = () => { clearTimeout(timer); timer = setTimeout(syncReminders, 1500); };
  function hookSave(){ if (!window.PTStore || PTStore.__native) return; const s = PTStore.save; PTStore.save = function(){ const r = s.apply(this, arguments); later(); return r; }; PTStore.__native = true; }
  document.addEventListener('DOMContentLoaded', () => { hookSave(); later(); });

  /* ---------- feel ---------- */
  const TAP = /^(s-accept|m-done|m-share|m-gc-keep|pt-plan-mode|pt-carousel-open|pt-fit-open|m-shot|pt-booth-open)$/;
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-action]'); if (b && Haptics && TAP.test(b.dataset.action)) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); }, true);
  try { StatusBar && StatusBar.setStyle({ style: Style.Light }); } catch (_) {}
  /* hide the static launch logo at once, with no fade, so it never overlaps the animated intro */
  const hideSplash = () => { try { SplashScreen && SplashScreen.hide({ fadeOutDuration: 0 }); } catch (_) {} };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideSplash, { once: true }); else hideSplash();
  /* links that leave the app open in Safari */
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href^="http"]'); if (!a) return; e.preventDefault(); window.open(a.href, '_blank'); }, true);
})();
