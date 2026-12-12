/* CI only (never in a store build): taps through the app by itself so a crash can be tied to a step.
   Shows the last step in a red strip at the bottom; screenshots of the simulator read it. */
(function(){
  const NO = /(del|remove|reset|wipe|out$|sign-?out|cl-out|erase|clear|upload|file|import|camera|booth|photo-add|pick-photos|ig-connect|cl-oauth|cl-w-oauth)/i;
  const seen = new Set(); let n = 0;
  const strip = document.createElement('div');
  strip.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#d00;color:#fff;font:bold 13px monospace;padding:6px 8px;pointer-events:none';
  const say = t => { strip.textContent = 'AUTOTEST ' + (++n) + ': ' + t; try { localStorage.setItem('pt-autotest-last', strip.textContent); } catch(_) {} };
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; };
  function step(){
    if (n > 80) { say('DONE ' + seen.size + ' actions'); return; }
    const all = [...document.querySelectorAll('[data-action]')].filter(el => visible(el) && !el.disabled);
    const next = all.find(el => { const k = el.dataset.action + '|' + (el.dataset.id || el.dataset.p || el.dataset.s || ''); return !seen.has(k) && !NO.test(el.dataset.action); });
    if (!next){ say('close'); try { if (typeof closeModal === 'function') closeModal(); } catch(_) {} document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (!all.some(el => !seen.has(el.dataset.action + '|' + (el.dataset.id || el.dataset.p || el.dataset.s || '')) && !NO.test(el.dataset.action))) { say('DONE ' + seen.size + ' actions'); return; } }
    else { const k = next.dataset.action + '|' + (next.dataset.id || next.dataset.p || next.dataset.s || ''); seen.add(k); say(k); try { next.click(); } catch(e) { say('ERR ' + k + ' ' + e.message); } }
    setTimeout(step, 1200); }
  window.addEventListener('error', e => say('JSERR ' + (e.message || '') ));
  addEventListener('load', () => { document.body.appendChild(strip); say('start'); setTimeout(step, 4000); });
})();
