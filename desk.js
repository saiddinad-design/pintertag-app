/* desktop: the list of every account's posts sits left of the phone, like a planning desk.
   it reads the app inside the phone frame (same origin) and never writes to it, except to open an account and a post when a row is clicked. */
(function(){
  const ifr = document.querySelector('.pt-screen iframe'), stage = document.querySelector('.pt-stage');
  if (!ifr || !stage) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function app(){ try { const w = ifr.contentWindow; if (!w || !w.PTSpaces || !w.PTState) return null; return { w, state: w.PTState(), S: w.PTSpaces, W: w.PTWork }; } catch(_) { return null; } }

  const css = document.createElement('style');
  css.textContent = `
  .pt-desk-on .pt-stage{left:var(--dk)}
  body{--dk:clamp(330px,34vw,420px)}
  .pt-dk{position:fixed;left:0;top:0;bottom:0;width:var(--dk);display:flex;flex-direction:column;background:#f6f5f2;border-right:1px solid #dedbd5;font:14px/1.4 Helvetica,Arial,sans-serif;color:#1d1d1d}
  @media(prefers-color-scheme:dark){.pt-dk{background:#141414;border-color:#2a2a2a;color:#e8e8e8}}
  .pt-dk-head{padding:22px 22px 10px}
  .pt-dk-head h2{margin:0 0 2px;font-size:20px;letter-spacing:-.3px}
  .pt-dk-head p{margin:0;font-size:12.5px;opacity:.6}
  .pt-dk-filter{display:flex;gap:6px;flex-wrap:wrap;padding:6px 22px 12px;border-bottom:1px solid rgba(0,0,0,.08)}
  .pt-dk-filter button{border:1px solid rgba(0,0,0,.14);background:transparent;color:inherit;border-radius:999px;padding:6px 11px;font:inherit;font-size:12.5px;cursor:pointer;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pt-dk-filter button[aria-pressed=true]{background:#111;color:#fff;border-color:#111}
  @media(prefers-color-scheme:dark){.pt-dk-filter button{border-color:rgba(255,255,255,.18)}.pt-dk-filter button[aria-pressed=true]{background:#fff;color:#111;border-color:#fff}}
  .pt-dk-list{flex:1;overflow:auto;padding:4px 12px 24px}
  .pt-dk-sec{font-size:11.5px;font-weight:700;opacity:.55;margin:16px 10px 6px;text-transform:none}
  .pt-dk-row{display:grid;grid-template-columns:44px 1fr auto;gap:12px;align-items:center;width:100%;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:8px 10px;border-radius:12px;cursor:pointer}
  .pt-dk-row:hover{background:rgba(0,0,0,.05)}
  @media(prefers-color-scheme:dark){.pt-dk-row:hover{background:rgba(255,255,255,.06)}}
  .pt-dk-th{width:44px;aspect-ratio:4/5;border-radius:6px;overflow:hidden;background:var(--c,#e4e1db);color:#fff;display:grid;place-items:center;font-weight:700;opacity:.9}
  @media(prefers-color-scheme:dark){.pt-dk-th{background-color:#262626}}
  .pt-dk-th img{width:100%;height:100%;object-fit:cover}
  .pt-dk-tx{min-width:0;display:grid}
  .pt-dk-tx b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pt-dk-tx small{opacity:.62;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .pt-dk-tx .pl{display:inline-flex;align-items:center;gap:4px}
  .pt-dk-tx .pl i{width:7px;height:7px;border-radius:50%;background:var(--c)}
  .pt-dk-st{font-size:11.5px;font-weight:600;color:#fff;background:var(--c);border-radius:6px;padding:3px 7px;white-space:nowrap}
  .pt-dk-empty{padding:28px 12px;opacity:.6;font-size:13px}
  .pt-dk-acc{display:grid;grid-template-columns:32px 1fr;gap:10px;align-items:center;padding:6px 10px;border-radius:10px;width:100%;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .pt-dk-acc:hover{background:rgba(0,0,0,.05)}
  .pt-dk-av{width:32px;height:32px;border-radius:50%;overflow:hidden;background:var(--c,#e4e1db);color:#fff;display:grid;place-items:center;font-size:12px;font-weight:700;opacity:.9}
  .pt-dk-av img{width:100%;height:100%;object-fit:cover}`;
  document.head.appendChild(css);

  const box = document.createElement('aside'); box.className = 'pt-dk'; box.setAttribute('aria-label', 'Pintertag');
  let filter = 'all', sig = '', thumbs = {};
  const wide = () => innerWidth >= 860 && innerHeight >= 560;
  function place(){ const on = wide(); document.body.classList.toggle('pt-desk-on', on); if (on && !box.isConnected) document.body.appendChild(box); if (!on && box.isConnected) box.remove(); dispatchEvent(new Event('resize-desk')); }

  /* thumbnails: the open account's photos are in memory; the others come from the device database by reference */
  async function thumb(a, d, id){
    const p = (d.photos || []).find(x => x && x.id === id); if (!p || !p.src) return '';
    if (/^data:/.test(p.src)) return p.src;
    if (/^idb:/.test(p.src)){ const k = p.src.slice(4); if (thumbs[k] !== undefined) return thumbs[k];
      thumbs[k] = ''; try { const v = await a.w.PTStore.get(k); thumbs[k] = typeof v === 'string' ? v : ''; if (thumbs[k]) sig = ''; } catch(_) {} return thumbs[k]; }
    return /^(https?:|blob:|assets\/)/.test(p.src) ? p.src : '';
  }
  function collect(a){
    const today = a.w.localDate(new Date()), rows = [];
    a.S.list().forEach(acc => { if (filter !== 'all' && filter !== acc.id) return; const d = a.S.dataOf(acc.id);
      const pls = d.pillars || (acc.id === a.state.acc && a.W ? a.W.pillars() : []);
      (d.plans || []).filter(p => p && p.date && p.date >= today && p.purpose !== 'story').forEach(p => {
        const ph = (d.photos || []).find(x => x && x.id === p.photos[0]) || { id: p.photos[0] };
        const st = a.W ? a.W.statusOf(ph, d) : null, pl = ph.pillar ? pls.find(x => x.id === ph.pillar) : null;
        rows.push({ acc, d, p, ph, st, pl, today: p.date === today }); }); });
    rows.sort((x, y) => (x.p.date + (x.p.time || '')).localeCompare(y.p.date + (y.p.time || '')));
    return rows;
  }
  function day(a, s){ const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(a.state.lang === 'en' ? 'en-GB' : 'tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function draw(){
    const a = app(); if (!a || !box.isConnected) return;
    const accs = a.S.list(); if (filter !== 'all' && !accs.some(x => x.id === filter)) filter = 'all';
    const rows = collect(a);
    const key = JSON.stringify([filter, a.state.lang, a.state.acc, accs.map(x => [x.id, a.S.label(x), !!a.S.avatar(x)]), rows.map(r => [r.acc.id, r.p.id, r.p.date, r.p.time, r.st && r.st[0], r.pl && r.pl.id, r.ph.src && r.ph.src.length])]);
    if (key === sig) return; sig = key;
    const L = (x, y) => a.state.lang === 'en' ? y : x;
    const kind = p => p.purpose === 'carousel' || (p.photos || []).length > 1 ? L('Kaydırmalı gönderi', 'Carousel') : L('Gönderi', 'Post');
    const row = r => `<button class="pt-dk-row" data-acc="${esc(r.acc.id)}" data-photo="${esc(r.p.photos[0])}">
        <span class="pt-dk-th" style="--c:${a.S.mark(r.acc).c};color:${a.W ? a.W.ink(a.S.mark(r.acc).c) : '#fff'}" data-th="${esc(r.acc.id)}|${esc(r.p.photos[0])}">${esc(a.S.mark(r.acc).ch)}</span>
        <span class="pt-dk-tx"><b>${esc(a.S.label(r.acc))}</b><small>${esc(day(a, r.p.date))}${r.p.time ? ' · ' + esc(r.p.time) : ''} · ${kind(r.p)}${r.pl ? ` · <span class="pl"><i style="--c:${esc(r.pl.c)}"></i>${esc(a.W && a.W.pn ? a.W.pn(r.pl) : r.pl.name)}</span>` : ''}</small>${r.p.caption ? `<small>${esc(String(r.p.caption).slice(0, 60))}</small>` : ''}</span>
        ${r.st ? `<span class="pt-dk-st" style="--c:${r.st[3]};color:${a.W.ink(r.st[3])}">${esc(a.W.stName(r.st))}</span>` : ''}</button>`;
    const todays = rows.filter(r => r.today), next = rows.filter(r => !r.today);
    const accList = accs.map(x => `<button class="pt-dk-acc" data-acc="${esc(x.id)}"><span class="pt-dk-av" style="--c:${a.S.mark(x).c};color:${a.W ? a.W.ink(a.S.mark(x).c) : '#fff'}">${a.S.avatar(x) ? `<img src="${esc(a.S.avatar(x))}" alt="">` : esc(a.S.mark(x).ch)}</span><span class="pt-dk-tx"><b>${esc(a.S.label(x))}${x.id === a.state.acc ? ' ✓' : ''}</b><small>${x.type === 'brand' ? L('Marka', 'Brand') : L('Kişisel', 'Personal')}</small></span></button>`).join('');
    box.innerHTML = `<div class="pt-dk-head"><h2>${L('Tüm hesaplar', 'All accounts')}</h2><p>${L('Planlanan paylaşımların, hesap hesap. Satıra tıkla, telefonda açılsın.', 'Your planned posts, every account. Click a row to open it on the phone.')}</p></div>
      <div class="pt-dk-filter" role="group"><button data-f="all" aria-pressed="${filter === 'all'}">${L('Tümü', 'All')}</button>${accs.map(x => `<button data-f="${esc(x.id)}" aria-pressed="${filter === x.id}">${esc(a.S.label(x))}</button>`).join('')}</div>
      <div class="pt-dk-list">
        ${todays.length ? `<div class="pt-dk-sec">${L('Bugün', 'Today')}</div>${todays.map(row).join('')}` : ''}
        <div class="pt-dk-sec">${L('Sıradakiler', 'Coming up')}</div>${next.length ? next.map(row).join('') : `<p class="pt-dk-empty">${L('Planlanmış paylaşım yok. Telefonda bir kareye dokun, tarih ve saat seç.', 'Nothing planned. Tap a photo on the phone and set a date and time.')}</p>`}
        <div class="pt-dk-sec">${L('Hesaplar', 'Accounts')} · ${accs.length}</div>${accList}
      </div>`;
    box.querySelectorAll('[data-th]').forEach(async el => { const [aid, pid] = el.dataset.th.split('|'); const src = await thumb(a, a.S.dataOf(aid), pid); if (src && el.isConnected){ el.innerHTML = ''; const im = new Image(); im.alt = ''; im.src = src; el.appendChild(im); } });
  }
  box.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]'); if (f){ filter = f.dataset.f; sig = ''; draw(); return; }
    const r = e.target.closest('[data-acc]'); const a = app(); if (!r || !a) return;
    if (r.dataset.acc !== a.state.acc) await a.S.to(r.dataset.acc);
    if (r.dataset.photo && typeof a.w.simpleSheet === 'function'){ try { a.w.simpleSheet(r.dataset.photo); } catch(_) {} }
    sig = ''; draw();
  });
  addEventListener('resize', place); place();
  setInterval(draw, 1200); ifr.addEventListener('load', () => setTimeout(draw, 400));
})();
