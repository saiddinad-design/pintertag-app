/* posting time on the web: while Pintertag is open (phone or computer), a planned post's time brings
   a notification, or an in-app banner when notifications are off. Tapping it opens that account and the post,
   with its Share on Instagram button. Every account counts, not only the open one.
   The iOS app has its own reminders (native.js) that also work when the app is closed. */
(function(){
  if (window.PT_NATIVE || typeof state === 'undefined') return;
  const KEY = 'pt-remind-done';
  const can = () => 'Notification' in window;
  const done = (() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch(_) { return new Set(); } })();
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify([...done].slice(-300))); } catch(_) {} };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function all(){ const S = window.PTSpaces;
    if (!S) return (state.plans || []).map(p => ({ p, acc: state.acc || '', name: '' }));
    return S.summary().rows.flatMap(r => (S.dataOf(r.a.id).plans || []).map(p => ({ p, acc: r.a.id, name: S.label(r.a) }))); }
  const at = p => new Date(p.date + 'T' + (p.time || '') + ':00').getTime();

  function open(x){ try { window.focus(); } catch(_) {}
    if (x.acc && window.PTSpaces && state.acc !== x.acc) PTSpaces.to(x.acc);
    const p = (state.plans || []).find(q => q && q.id === x.p.id); if (p && p.photos && p.photos[0]) setTimeout(() => simpleDate(p.photos[0], p.id), 250); }

  function banner(x){
    document.querySelector('.pt-due-banner')?.remove();
    const el = document.createElement('div'); el.className = 'pt-due-banner'; el.setAttribute('role', 'alert');
    el.innerHTML = `<div><b>${esc(x.name ? x.name + ' · ' : '')}${T('Paylaşım zamanı', 'Time to post')}</b><small>${esc((x.p.caption || '').split('\n')[0].slice(0, 70) || T('Planladığın gönderi hazır.', 'Your planned post is ready.'))}</small></div>
      <button class="pill solid" type="button">${T('Aç', 'Open')}</button><button class="pt-due-x" type="button" aria-label="${T('Kapat', 'Close')}">×</button>`;
    el.querySelector('.pill').onclick = () => { el.remove(); open(x); };
    el.querySelector('.pt-due-x').onclick = () => el.remove();
    document.body.appendChild(el);
  }

  function tick(){
    const now = Date.now();
    for (const x of all()){
      const p = x.p; if (!p || !p.date || !p.time || p.done) continue;
      const t = at(p); if (isNaN(t) || t > now || now - t > 30 * 60000 || done.has(p.id + '@' + p.date + p.time)) continue;
      done.add(p.id + '@' + p.date + p.time); keep();
      if (can() && Notification.permission === 'granted' && document.visibilityState !== 'visible'){
        try { const n = new Notification((x.name ? x.name + ' · ' : '') + (p.purpose === 'story' ? T('Hikaye zamanı', 'Story time') : T('Paylaşım zamanı', 'Time to post')),
          { body: (p.caption || '').slice(0, 90) || T('Dokun, paylaş.', 'Tap to share.'), tag: p.id, icon: 'assets/icon-192.png' });
          n.onclick = () => { n.close(); open(x); }; } catch(_) { banner(x); }
      } else banner(x);
    }
  }
  setInterval(tick, 20000); setTimeout(tick, 3000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });

  /* the post sheet offers to switch notifications on, once, where it matters */
  if (typeof simpleDate === 'function'){ const _d = simpleDate;
    simpleDate = function(){ const r = _d.apply(this, arguments);
      if (can() && Notification.permission === 'default'){ const box = document.querySelector('#modal-body .m-share');
        if (box && !box.querySelector('[data-action="pt-notify-on"]')) box.insertAdjacentHTML('beforeend', `<button type="button" class="text-button pt-notify-on" data-action="pt-notify-on">🔔 ${T('Paylaşım saatinde bildirim gönder', 'Notify me at posting time')}</button>`); }
      return r; }; }
  document.addEventListener('click', async e => { const b = e.target.closest('[data-action="pt-notify-on"]'); if (!b) return;
    try { const r = await Notification.requestPermission(); b.remove();
      toast(r === 'granted' ? T('Tamam. Pintertag açıkken paylaşım saatinde bildirim gelir.', 'Done. While Pintertag is open you’ll be notified at posting time.') : T('Bildirimler kapalı; saat gelince Pintertag içinde haber veririz.', 'Notifications are off; we’ll tell you inside Pintertag when it’s time.')); } catch(_) {} });
})();
