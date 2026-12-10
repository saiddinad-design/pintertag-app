/* computer: no phone frame. The whole window is used: the grid on the left, the calendar on the right.
   The app draws its grid as usual; this only moves that grid into the left column and adds the calendar beside it.
   Phones, tablets and narrow windows keep the app exactly as it is. */
(function(){
  const main = document.getElementById('main'); if (!main || typeof simpleCalendar !== 'function') return;
  const mq = matchMedia('(min-width:760px) and (hover:hover) and (pointer:fine)');
  const q = new URLSearchParams(location.search);
  const isWide = () => mq.matches && q.get('pt-frame') !== '1' && q.get('legacy') !== '1';
  const pos = { g: 0, c: 0 };
  let busy = false;

  function layout(){
    const on = isWide() && document.body.classList.contains('simple-mode') && !simplePreview;
    document.body.classList.toggle('pt-wide', on);
    if (!on || busy) return;
    const app = main.querySelector(':scope > .simple-app'); if (!app) return;
    /* both are on screen, so the grid is always the left one */
    if (simpleTab === 'calendar'){ simpleTab = 'grid'; render(); return; }
    busy = true;
    try {
      const wrap = document.createElement('div'); wrap.className = 'pt-wide-app';
      const cal = document.createElement('section'); cal.className = 'pt-w-cal simple-app'; cal.innerHTML = simpleCalendar();
      app.classList.add('pt-w-grid');
      main.insertBefore(wrap, app); wrap.appendChild(app); wrap.appendChild(cal);
      app.scrollTop = pos.g; cal.scrollTop = pos.c;
      app.addEventListener('scroll', () => pos.g = app.scrollTop, { passive: true });
      cal.addEventListener('scroll', () => pos.c = cal.scrollTop, { passive: true });
    } finally { busy = false; }
  }
  /* whatever draws the screen, lay it out again right after */
  new MutationObserver(layout).observe(main, { childList: true });
  mq.addEventListener('change', () => { if (!isWide()){ document.body.classList.remove('pt-wide'); render(); } else layout(); });
  layout();
})();
