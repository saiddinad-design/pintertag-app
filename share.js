/* posting moment: when a plan is due, one tap sends its photos to the phone's share sheet (choose instagram there)
   and copies the caption. reminders go to the phone's own calendar. nothing is posted automatically. */
(function(){
  const pad2 = n => String(n).padStart(2,'0');
  async function saveBlob(blob, name){ const r = await PTSave.save(name, blob); return ['saved','shared','started'].includes(r); }
  const planOf = id => state.plans.find(p => p.id === id);
  const kindOf = p => p.purpose === 'story' ? T('Hikaye', 'Story') : p.photos.length > 1 ? T('Kaydırmalı gönderi', 'Carousel') : T('Gönderi', 'Post');
  const when = p => new Date(p.date + 'T' + (p.time || '19:00'));

  /* reminders: an .ics file with two alerts, ten minutes before and on time */
  calendarFile = async function(id){ const p = planOf(id); if (!p) return; const d = when(p);
    const utc = x => x.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
    const clean = s => String(s).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
    const title = `Pintertag · ${kindOf(p)} ${T('paylaşma zamanı','time to post')}`;
    const body = T('Pintertag’i aç, “Instagram’da paylaş”a dokun.','Open Pintertag and tap “Share on Instagram”.') + (p.caption ? '\n\n' + p.caption : '');
    const alarm = tr => ['BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:' + clean(title),'TRIGGER:' + tr,'END:VALARM'];
    const text = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Pintertag//Plan//TR','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:' + p.id + '@pintertag','DTSTAMP:' + utc(new Date()),
      'DTSTART:' + utc(d),'DTEND:' + utc(new Date(d.getTime() + 15*60000)),'SUMMARY:' + clean(title),'DESCRIPTION:' + clean(body),...alarm('-PT10M'),...alarm('PT0M'),'END:VEVENT','END:VCALENDAR'].join('\r\n');
    const ok = await saveBlob(new Blob([text], { type:'text/calendar' }), `pintertag-${p.date}-${(p.time||'').replace(':','')}.ics`);
    toast(ok ? T('Takvim dosyası hazır. Açınca telefonunun takvimine eklenir; paylaşmadan 10 dakika önce hatırlatır.','Calendar file ready. Open it to add it to your phone’s calendar; it reminds you 10 minutes before.') : T('Takvim dosyası kaydedilemedi.','Could not save the calendar file.')); };

  /* share: photos to the share sheet, caption to the clipboard */
  async function fileOf(src, name){ const r = await fetch(src); const b = await r.blob(); const type = b.type && b.type.startsWith('image/') ? b.type : 'image/jpeg';
    return new File([b], name.replace(/\.\w+$/, type === 'image/png' ? '.png' : type === 'image/webp' ? '.webp' : '.jpg'), { type }); }
  /* posting: Instagram never accepts a caption from another app, so the flow is one tap that copies the caption and hands
     the photos to Instagram, then the person checks the account, pastes, and posts themselves. The photos are prepared
     as soon as the sheet opens, so the tap opens the share sheet at once (a slow tap is what made phones fall back to a download). */
  let ready = null;
  const accName = () => { try { const a = window.PTSpaces && PTSpaces.current && PTSpaces.current(); return a ? PTSpaces.label(a) : ''; } catch(_) { return ''; } };
  function prepare(p, photos){ return Promise.all(photos.map((x, i) => window.PTHQ ? PTHQ.exportFile(x, `pintertag-${p.date}-${i + 1}.jpg`) : fileOf(x.src, `pintertag-${p.date}-${i + 1}.jpg`))).catch(() => []); }
  async function sharePlan(id){ const p = planOf(id); if (!p) return; const photos = p.photos.map(x => simplePhoto(x)).filter(Boolean);
    if (!photos.length){ toast(T('Bu planın fotoğrafı bulunamadı.', 'This plan has no photo.')); return; }
    let files = null; ready = prepare(p, photos).then(f => (files = f));
    const canShare = !!navigator.share, acc = accName(), cap = String(p.caption || '');
    modal(T('instagram’da paylaş.', 'post on instagram.'), `<div class="ig-post">
      <div class="ig-thumbs">${photos.slice(0, 4).map(x => `<img src="${esc(x.src)}" alt="">`).join('')}${photos.length > 4 ? `<span>+${photos.length - 4}</span>` : ''}</div>
      ${acc ? `<p class="ig-acc">${T('Hesap', 'Account')}: <b>@${esc(acc)}</b></p>` : ''}
      <ol class="ig-steps">
        <li><b>${T('Kopyala ve gönder', 'Copy and send')}</b> ${T('Açıklama panoya kopyalanır, fotoğraflar Instagram’a gider.', 'The caption is copied and the photos go to Instagram.')}</li>
        <li><b>${T('Hesabı kontrol et', 'Check the account')}</b> ${acc ? T(`Instagram’da üstte <b>@${esc(acc)}</b> seçili olsun.`, `Make sure <b>@${esc(acc)}</b> is selected at the top in Instagram.`) : T('Instagram’da doğru hesabın seçili olduğuna bak.', 'Make sure the right account is selected in Instagram.')}</li>
        <li><b>${T('Yapıştır ve paylaş', 'Paste and post')}</b> ${T('Açıklama alanına dokun, “Yapıştır”, sonra “Paylaş”. Son onay senin.', 'Tap the caption field, “Paste”, then “Share”. The final tap is yours.')}</li></ol>
      ${cap ? `<details class="ig-cap"><summary>${T('Açıklama', 'Caption')}</summary><p>${esc(cap).replace(/\n/g, '<br>')}</p></details>` : `<p class="small muted">${T('Bu gönderinin açıklaması boş.', 'This post has no caption.')}</p>`}
      <div class="ig-actions"><button type="button" class="pill solid wide" data-action="ig-go" data-plan="${esc(p.id)}">${canShare ? T('Kopyala ve Instagram’a gönder', 'Copy and send to Instagram') : T('Kopyala, indir ve Instagram’ı aç', 'Copy, download and open Instagram')}</button>
        ${cap ? `<button type="button" class="pill wide" data-action="ig-copy" data-plan="${esc(p.id)}">${T('Sadece açıklamayı kopyala', 'Copy the caption only')}</button>` : ''}
        <button type="button" class="text-button" data-action="m-done" data-plan="${esc(p.id)}">${p.done ? T('İşareti kaldır', 'Unmark') : T('Paylaştım ✓', 'I posted it ✓')}</button></div></div>`);
    sharePlan.files = () => files; if (window.PTIG) PTIG.decorate(p, ready); }
  function copyCap(p){ const t = String(p.caption || ''); if (!t) return Promise.resolve(false);
    try { return navigator.clipboard.writeText(t).then(() => true, () => legacyCopy(t)); } catch(_) { return Promise.resolve(legacyCopy(t)); } }
  function legacyCopy(t){ try { const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch(_) { return false; } }
  async function go(id, btn){ const p = planOf(id); if (!p) return;
    const copied = copyCap(p);                                  /* started inside the tap */
    let files = sharePlan.files && sharePlan.files();
    if (!files){ btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = T('Fotoğraflar hazırlanıyor…', 'Preparing photos…'); files = await ready; btn.disabled = false; btn.textContent = btn.dataset.t;
      toast(T('Hazır. Bir kez daha dokun.', 'Ready. Tap once more.')); return; }   /* a second tap keeps the share sheet allowed */
    if (files.length && navigator.canShare && navigator.canShare({ files })){
      try { await navigator.share({ files }); const ok = await copied;
        toast(ok ? T('Instagram’da açıklama alanına dokunup “Yapıştır”. Paylaşınca “Paylaştım ✓”.', 'In Instagram, tap the caption field and “Paste”. After posting, tap “I posted it ✓”.') : T('Paylaşınca “Paylaştım ✓”a dokun.', 'After posting, tap “I posted it ✓”.')); return; }
      catch(e){ if (e && e.name === 'AbortError') return; } }
    /* no share sheet (most computers): save the photos, copy the caption, open Instagram */
    let saved = 0; for (const f of files) if (await saveBlob(f, f.name)) saved++;
    const ok = await copied; window.open('https://www.instagram.com/', '_blank', 'noopener');
    toast(T(`${saved} fotoğraf indirildi${ok ? ', açıklama kopyalandı' : ''}. Instagram’da “Oluştur”a bas, fotoğrafları seç, açıklamayı yapıştır.`, `${saved} photo${saved > 1 ? 's' : ''} downloaded${ok ? ', caption copied' : ''}. In Instagram press “Create”, pick the photos, paste the caption.`)); }
  function markDone(id){ const p = planOf(id); if (!p) return; p.done = !p.done;
    if (p.done && p.purpose !== 'story') p.photos.forEach(x => { const ph = simplePhoto(x); if (ph){ ph.posted = true; ph.locked = true; ph.status = 'posted'; } });
    if (!p.done) p.photos.forEach(x => { const ph = simplePhoto(x); if (ph && ph.status === 'posted') ph.status = 'planned'; });
    save(); closeModal(); render(); toast(p.done ? T('Paylaşıldı olarak işaretlendi. Bu kare artık grid’inde yerinde kalır.','Marked as posted. This photo now stays in place in your grid.') : T('İşaret kaldırıldı.','Unmarked.')); }

  const box = p => `<div class="m-share"><p class="m-share-h">${p.done ? '✓ ' + T('Instagram’da paylaşıldı','Posted on Instagram') : T('Paylaşım anı','Posting moment')}</p>
    <div class="m-share-row">${action('m-share', T('Instagram’da paylaş','Share on Instagram'), 'pill solid', `data-plan="${esc(p.id)}"`)}${action('calendar', T('Takvimime ekle','Add to my calendar'), 'pill', `data-id="${esc(p.id)}"`)}</div>
    ${action('m-done', p.done ? T('İşareti kaldır','Unmark') : T('Paylaştım ✓','I posted it ✓'), 'text-button', `data-plan="${esc(p.id)}"`)}
    <p class="small muted">${T('Pintertag her şeyi hazırlar; hesabı kontrol edip son dokunuşu Instagram’da sen yaparsın.','Pintertag prepares everything; you check the account and make the final tap in Instagram.')}</p></div>`;
  const _date = simpleDate;
  simpleDate = function(id, planId){ _date(id, planId); const p = state.plans.find(x => planId ? x.id === planId : x.photos?.[0] === id && x.purpose !== 'story'); if (!p) return;
    const f = document.getElementById('simple-date-form'); if (f) f.insertAdjacentHTML('beforebegin', box(p)); };

  /* due now: one card at the top when a plan's time has come */
  function due(){ const now = Date.now(); return state.plans.filter(p => !p.done && p.photos?.length && when(p).getTime() - now < 30*60000 && now - when(p).getTime() < 6*3600000).sort((a,b) => when(a) - when(b))[0]; }
  function dueCard(){ const p = due(); if (!p) return '';
    return `<div class="m-due"><div class="m-due-img">${simpleImage(p.photos[0])}</div><div><b>${T('Paylaşım zamanı','Time to post')} · ${esc(p.time)}</b><small>${kindOf(p)}${p.caption ? ' · ' + esc(p.caption.split('\n')[0].slice(0,40)) : ''}</small></div>${action('m-share', T('Paylaş','Share'), 'pill solid', `data-plan="${esc(p.id)}"`)}</div>`; }
  const _grid = simpleGrid; simpleGrid = function(){ const h = _grid(), c = dueCard(); return c ? h.replace('<div class="simple-tools">', c + '<div class="simple-tools">') : h; };
  const _cal = simpleCalendar; simpleCalendar = function(){ const h = _cal(), c = dueCard(); return c ? c + h : h; };
  const _render = render; render = function(){ _render();
    state.plans.filter(p => p.done).forEach(p => document.querySelectorAll(`.simple-plan-text[data-plan="${CSS.escape(p.id)}"] strong`).forEach(el => { if (!el.querySelector('.m-done-tag')) el.insertAdjacentHTML('beforeend', ` <span class="m-done-tag">✓ ${T('paylaşıldı','posted')}</span>`); })); };

  document.addEventListener('click', e => { const b = e.target.closest('[data-action]'); if (!b) return; const a = b.dataset.action;
    if (a === 'm-share') sharePlan(b.dataset.plan);
    if (a === 'ig-go') go(b.dataset.plan, b);
    if (a === 'ig-copy'){ const p = planOf(b.dataset.plan); if (p) copyCap(p).then(ok => toast(ok ? T('Açıklama kopyalandı.', 'Caption copied.') : T('Kopyalanamadı; açıklamayı basılı tutup kopyala.', 'Couldn’t copy; press and hold the caption to copy it.'))); }
    if (a === 'm-done') markDone(b.dataset.plan); });
  window.__PTShare = { sharePlan, due, calendarFile: id => calendarFile(id) };
  render();
})();
