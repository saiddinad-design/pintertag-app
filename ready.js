/* ready to post: a planned post shows what it still needs (photo, caption, date and time, and the client's approval
   when the account has a client link). Two hours before posting time, a post that is not ready raises a warning.
   Hashtag sets: each account keeps its own saved sets; one tap adds a set to the caption. */
(function(){
  if (typeof state === 'undefined') return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => window.PTSpaces;
  const MAXSETS = 8;

  /* ---------- readiness ---------- */
  function check(v, d, acc){
    d = d || state; const id = v.photo, ph = (d.photos || []).find(x => x && x.id === id);
    const needOk = !!(window.PTClient && PTClient.has(acc || state.acc));
    const st = ph && ph.status;
    const items = [
      [T('Fotoğraf', 'Photo'), !!ph && !ph.lost],
      [T('Açıklama', 'Caption'), v.purpose === 'story' || !!String(v.caption || '').trim()],
      [T('Tarih ve saat', 'Date & time'), !!(v.date && v.time)]];
    if (needOk) items.push([st === 'fix' ? T('Müşteri düzeltme istedi', 'Client asked for changes') : T('Müşteri onayı', 'Client approval'), st === 'approved' || st === 'posted']);
    const missing = items.filter(x => !x[1]).map(x => x[0]);
    return { items, missing, ready: !missing.length };
  }
  const ofPlan = (p, d, acc) => check({ photo: p.photos && p.photos[0], caption: p.caption, date: p.date, time: p.time, purpose: p.purpose }, d, acc);
  const box = r => `<div class="pt-ready${r.ready ? ' ok' : ''}" role="status"><b>${r.ready ? T('Paylaşıma hazır', 'Ready to post') : T('Paylaşıma hazır değil', 'Not ready yet')}</b>
    <span>${r.items.map(x => `<i class="${x[1] ? 'y' : 'n'}">${x[1] ? '✓' : '○'} ${esc(x[0])}</i>`).join('')}</span></div>`;

  /* ---------- hashtag sets (per account) ---------- */
  const sets = () => (Array.isArray(state.tagSets) ? state.tagSets : (state.tagSets = []));
  const tagsIn = t => [...new Set((String(t || '').match(/#[\p{L}\p{N}_]+/gu) || []).map(x => x.toLowerCase()))];
  const tagRow = () => `<div class="pt-tags"><div class="pt-tags-h">${T('Hashtag setleri', 'Hashtag sets')}</div><div class="pt-tags-l">${sets().map((x, i) =>
      `<span class="pt-tag"><button type="button" data-action="pt-tag-add" data-i="${i}" title="${esc(x.tags.join(' '))}">${esc(x.name)} <small>${x.tags.length}</small></button><button type="button" class="pt-tag-x" data-action="pt-tag-del" data-i="${i}" aria-label="${T('Seti sil', 'Delete set')}">×</button></span>`).join('')}
    <button type="button" class="pt-tag-new" data-action="pt-tag-save">＋ ${T('Açıklamadaki hashtag’leri kaydet', 'Save the hashtags in the caption')}</button></div></div>`;

  /* ---------- the date & caption sheet ---------- */
  let last = { id: null, plan: null };
  if (typeof simpleDate === 'function'){ const _d = simpleDate;
    simpleDate = function(id, planId){ last = { id, plan: planId || null }; const r = _d.apply(this, arguments); try { decorate(); } catch(_) {} return r; }; }
  function formValues(f){ const ex = (state.plans || []).find(x => last.plan ? x.id === last.plan : x.photos && x.photos[0] === last.id && x.purpose !== 'story');
    return { photo: (ex && ex.photos && ex.photos[0]) || last.id, caption: f.elements.caption.value, date: f.elements.day.value, time: f.elements.hour.value, purpose: f.elements.kind.value === 'story' ? 'story' : 'post' }; }
  function paintReady(){ const f = document.getElementById('simple-date-form'); if (!f) return; const el = f.querySelector('.pt-ready'); const html = box(check(formValues(f)));
    if (el) el.outerHTML = html; else f.querySelector('.pt-tags')?.insertAdjacentHTML('afterend', html); }
  function decorate(){ const f = document.getElementById('simple-date-form'); if (!f || f.dataset.ready) return; f.dataset.ready = '1';
    const ta = f.elements.caption; ta.closest('label').insertAdjacentHTML('afterend', tagRow()); paintReady();
    f.addEventListener('input', paintReady); f.addEventListener('change', paintReady); }
  function repaintTags(){ const r = document.querySelector('#simple-date-form .pt-tags'); if (r) r.outerHTML = tagRow(); }

  document.addEventListener('click', e => { const b = e.target.closest('[data-action^="pt-tag-"]'); if (!b) return; e.preventDefault(); e.stopPropagation();
    const f = document.getElementById('simple-date-form'), ta = f && f.elements.caption, a = b.dataset.action;
    if (a === 'pt-tag-add' && ta){ const s = sets()[+b.dataset.i]; if (!s) return; const have = new Set(tagsIn(ta.value)), add = s.tags.filter(t => !have.has(t.toLowerCase()));
      if (!add.length){ toast(T('Bu set zaten açıklamada.', 'This set is already in the caption.')); return; }
      ta.value = ta.value.replace(/\s*$/, '') + (ta.value.trim() ? '\n\n' : '') + add.join(' '); paintReady(); ta.focus(); }
    if (a === 'pt-tag-save' && ta){ const tags = tagsIn(ta.value);
      if (!tags.length){ toast(T('Önce açıklamaya hashtag yaz, sonra kaydet.', 'Write hashtags in the caption first, then save.')); ta.focus(); return; }
      if (sets().some(x => x.tags.join(' ') === tags.join(' '))){ toast(T('Bu set zaten kayıtlı.', 'This set is already saved.')); return; }
      if (sets().length >= MAXSETS) sets().shift();
      sets().push({ name: tags[0] + (tags.length > 1 ? ' +' + (tags.length - 1) : ''), tags: tags.slice(0, 30) }); try { save(); } catch(_) {} repaintTags(); toast(T('Hashtag seti kaydedildi.', 'Hashtag set saved.')); }
    if (a === 'pt-tag-del'){ sets().splice(+b.dataset.i, 1); try { save(); } catch(_) {} repaintTags(); }
  }, true);

  /* ---------- the photo sheet: show readiness for a planned photo ---------- */
  /* monthly package in the phone header: "bu ay 7/12" before the grid score */
  function month(){ const g = document.querySelector('.simple-profile .m-prog'); if (!g || g.querySelector('.pt-month') || !S() || !S().month) return;
    const a = S().current && S().current(); if (!a) return; const m = S().month(a); if (!m.txt) return;
    g.insertAdjacentHTML('afterbegin', `<b class="pt-month${m.n >= m.t ? ' full' : ''}">${esc(m.txt)}</b> · `); }
  new MutationObserver(() => { month(); const w = document.querySelector('#modal[open] .pt-wf:not([data-ready])'); if (!w) { decorate(); return; } w.dataset.ready = '1';
    const id = w.dataset.id, p = (state.plans || []).find(x => x && x.photos && x.photos[0] === id && x.purpose !== 'story'); if (!p) return;
    w.insertAdjacentHTML('beforeend', box(ofPlan(p))); }).observe(document.body, { childList: true, subtree: true });

  /* ---------- two hours before posting: warn about what is missing (every account) ---------- */
  const KEY = 'pt-ready-warned';
  const warned = (() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch(_) { return new Set(); } })();
  function rows(){ const s = S(); if (!s) return (state.plans || []).map(p => ({ p, acc: state.acc || '', d: state, name: '' }));
    return s.summary().rows.flatMap(r => { const d = r.a.id === state.acc ? state : s.dataOf(r.a.id); return (d.plans || []).map(p => ({ p, acc: r.a.id, d, name: s.label(r.a) })); }); }
  function warn(x, r){ document.querySelector('.pt-due-banner')?.remove();
    const el = document.createElement('div'); el.className = 'pt-due-banner'; el.setAttribute('role', 'alert');
    el.innerHTML = `<div><b>${esc(x.name ? x.name + ' · ' : '')}${T(`${x.p.time} paylaşımı hazır değil`, `${x.p.time} post isn’t ready`)}</b><small>${T('Eksik: ', 'Missing: ')}${esc(r.missing.join(', '))}</small></div>
      <button class="pill solid" type="button">${T('Tamamla', 'Fix it')}</button><button class="pt-due-x" type="button" aria-label="${T('Kapat', 'Close')}">×</button>`;
    el.querySelector('.pill').onclick = async () => { el.remove(); if (x.acc && S() && state.acc !== x.acc) await S().to(x.acc); setTimeout(() => simpleDate(x.p.photos[0], x.p.id), 200); };
    el.querySelector('.pt-due-x').onclick = () => el.remove();
    document.body.appendChild(el); }
  function tick(){ const now = Date.now();
    for (const x of rows()){ const p = x.p; if (!p || p.done || !p.date || !p.time || !p.photos || !p.photos[0]) continue;
      const t = new Date(p.date + 'T' + p.time + ':00').getTime(), k = p.id + '@' + p.date + p.time;
      if (isNaN(t) || t <= now || t - now > 2 * 3600e3 || warned.has(k)) continue;
      const r = ofPlan(p, x.d, x.acc); if (r.ready) continue;
      warned.add(k); try { localStorage.setItem(KEY, JSON.stringify([...warned].slice(-300))); } catch(_) {}
      warn(x, r); return; } }
  setTimeout(tick, 5000); setInterval(tick, 60000);

  window.PTReady = { check, ofPlan, tick };
})();
