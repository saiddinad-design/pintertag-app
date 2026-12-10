/* anonymous usage counts. no user id, no device id, no photo, no text: only which feature was used, on which day, platform and app version.
   one "open" per device per day. sends nothing else. */
(function(){
  const URL_ = 'https://mtmjadjiofgopmutdvnw.supabase.co/rest/v1/pt_events', KEY = 'sb_publishable_fS-1AGEHPyL4hIMwtiWMgw_S9wC_-zu';
  const OK = new Set(['open','score','carousel','shoot','fit','export','signup']), V = '1.0';
  const platform = window.PT_NATIVE ? 'ios' : (/iphone|ipad|android/i.test(navigator.userAgent) ? 'mobile-web' : 'web');
  const local = !window.PT_NATIVE && /^(localhost|127\.|\[::1\])/.test(location.hostname) || location.protocol === 'file:';
  let last = {};
  function track(event){ if (!OK.has(event) || local) return; const now = Date.now(); if (last[event] && now - last[event] < 4000) return; last[event] = now;
    try { const lang = (typeof state !== 'undefined' && state.lang) || 'en';
      fetch(URL_, { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ event, platform, app_ver: V, lang: lang === 'tr' ? 'tr' : 'en' }) }).catch(() => {}); } catch(_) {} }
  function daily(){ try { const d = new Date().toISOString().slice(0, 10); if (localStorage.getItem('pt-stat-day') === d) return; localStorage.setItem('pt-stat-day', d); } catch(_) {} track('open'); }
  if (window.PTSave && PTSave.save){ const s = PTSave.save; PTSave.save = async function(){ const r = await s.apply(this, arguments); if (['saved','shared','started'].includes(r)) track('export'); return r; }; }
  /* anonymous error reports: only the error text (cut to 160 chars, links and numbers removed), which file and line, platform and app version.
     at most 5 per session, each one once. nothing about the user or their photos. */
  const ERR = URL_.replace('pt_events', 'pt_errors'), seen = new Set();
  function report(msg, src, line){ if (local || seen.size >= 5) return;
    try { msg = String(msg || 'error').replace(/https?:\/\/\S+/g, '').replace(/\d{3,}/g, '#').slice(0, 160); src = String(src || '').split('/').pop().split('?')[0].slice(0, 40);
      const k = msg + src + line; if (seen.has(k)) return; seen.add(k);
      fetch(ERR, { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ msg, src, line: line | 0, platform, app_ver: V }) }).catch(() => {}); } catch(_) {} }
  addEventListener('error', e => { if (e && e.message) report(e.message, e.filename, e.lineno); });
  addEventListener('unhandledrejection', e => { const r = e && e.reason; report(r && r.message || r, r && r.stack && (r.stack.match(/[\w-]+\.js/) || [''])[0], 0); });
  window.PTStats = { track, report };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(daily, 1500)); else setTimeout(daily, 1500);
})();
