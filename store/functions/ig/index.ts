// Pintertag × Instagram: connect an Instagram professional account (Instagram API with Unified Login,
// Facebook Login for Business with a configuration: the person signs in with Instagram or Facebook and shares the account),
// publish a planned post now, or keep it and publish it at its time (run every 5 minutes by pg_cron).
// Tokens stay on the server. The person always decides: nothing is published without their tap.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_ID = Deno.env.get("META_APP_ID") || "4664077413850831";          // Pintertag app on Meta for Developers (public id)
const CONFIG_ID = Deno.env.get("META_CONFIG_ID") || "1694629842341636";   // "Instagram API (unified login)" configuration (public id)
const APP_SECRET = Deno.env.get("META_APP_SECRET") || "";                 // set in Supabase > Edge Functions > Secrets
const GRAPH = "https://graph.facebook.com/v25.0";
const SELF = `${URL_}/functions/v1/ig`;
const CALLBACK = `${SELF}/callback`;
const BACK = "https://pintertag.com/app/";
const db = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const enc = new TextEncoder();
const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(s: string) { const k = await crypto.subtle.importKey("raw", enc.encode(SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(s)))); }
async function sign(o: unknown) { const p = b64u(enc.encode(JSON.stringify(o))); return p + "." + await hmac(p); }
async function unsign(s: string) { const [p, h] = String(s || "").split("."); if (!p || !h || h !== await hmac(p)) return null;
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))); } catch { return null; } }
async function userOf(req: Request) { const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!t) return null;
  const { data } = await db.auth.getUser(t); return data?.user || null; }
const hx = (x: string) => String(x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]);
const page = (title0: string, text0: string, ok = true) => { const title = hx(title0), text = hx(text0); return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font:16px -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px;background:#fff;color:#111">
<div style="max-width:360px"><div style="font-size:40px">${ok ? "✓" : "!"}</div><h1 style="font-size:22px">${title}</h1><p style="color:#666">${text}</p>
<p><a href="${BACK}" style="display:inline-block;padding:14px 22px;border-radius:99px;background:#111;color:#fff;text-decoration:none">Pintertag’e dön</a></p></div></body>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" } }); };

async function form(url: string, body: Record<string, string>) { const r = await fetch(url, { method: "POST", body: new URLSearchParams(body) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.error || j.error_message) throw new Error(j.error_message || j.error?.message || `HTTP ${r.status}`); return j; }
async function get(url: string) { const r = await fetch(url); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`); return j; }
async function post(path: string, token: string, body: Record<string, string>) { return form(`${GRAPH}${path}`, { ...body, access_token: token }); }

/* publish: one photo, or a carousel of up to 10, from photos the person uploaded to their own folder */
async function publish(conn: { ig_id: string; token: string }, paths: string[], caption: string) {
  const urls: string[] = [];
  for (const p of paths) { const { data, error } = await db.storage.from("photos").createSignedUrl(p, 3600); if (error || !data) throw new Error("photo not found"); urls.push(data.signedUrl); }
  const wait = async (id: string) => { for (let i = 0; i < 40; i++) { const s = await get(`${GRAPH}/${id}?fields=status_code&access_token=${conn.token}`);
      if (s.status_code === "FINISHED") return; if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error("Instagram could not process the photo"); await new Promise(r => setTimeout(r, 3000)); }
    throw new Error("Instagram took too long"); };
  let creation: string;
  if (urls.length === 1) { creation = (await post(`/${conn.ig_id}/media`, conn.token, { image_url: urls[0], caption })).id; await wait(creation); }
  else { const kids: string[] = [];
    for (const u of urls.slice(0, 10)) { const k = (await post(`/${conn.ig_id}/media`, conn.token, { image_url: u, is_carousel_item: "true" })).id; kids.push(k); }
    for (const k of kids) await wait(k);
    creation = (await post(`/${conn.ig_id}/media`, conn.token, { media_type: "CAROUSEL", children: kids.join(","), caption })).id; await wait(creation); }
  const media = (await post(`/${conn.ig_id}/media_publish`, conn.token, { creation_id: creation })).id;
  let permalink = ""; try { permalink = (await get(`${GRAPH}/${media}?fields=permalink&access_token=${conn.token}`)).permalink || ""; } catch { /* the post is live either way */ }
  return { media, permalink };
}
const connOf = async (owner: string, acc: string) => (await db.from("pt_ig").select("ig_id, token, username").eq("owner", owner).eq("acc", acc).maybeSingle()).data;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method" }, 405);
  if (Number(req.headers.get("content-length") || 0) > 64000) return json({ error: "too large" }, 413);
  const u = new URL(req.url), route = u.pathname.replace(/^.*\/ig/, "") || "/";
  try {
    if (route === "/start") { const user = await userOf(req); if (!user) return json({ error: "sign in first" }, 401);
      if (!APP_ID || !APP_SECRET) return json({ error: "not configured" }, 503);
      const { acc, name } = await req.json(); if (!acc) return json({ error: "acc" }, 400);
      const state = await sign({ u: user.id, a: String(acc).slice(0, 64), n: String(name || "").slice(0, 60), t: Date.now() });
      const q = new URLSearchParams({ client_id: APP_ID, config_id: CONFIG_ID, display: "page", override_default_response_type: "true", redirect_uri: CALLBACK, response_type: "code", state, prompt: "login" });
      return json({ url: `https://www.facebook.com/dialog/oauth?${q}` }); }

    if (route === "/callback") { const st = await unsign(u.searchParams.get("state") || "");
      if (!st || Date.now() - st.t > 30 * 60e3) return page("Bağlantı zaman aşımına uğradı", "Pintertag’den yeniden “Instagram’ı bağla”ya dokun.", false);
      if (u.searchParams.get("error")) return page("Bağlantı iptal edildi", "Instagram izni verilmedi. İstediğin zaman yeniden bağlayabilirsin.", false);
      /* the code becomes a system-user token owned by the person's business portfolio (it does not expire) */
      const tok = await get(`${GRAPH}/oauth/access_token?client_id=${APP_ID}&client_secret=${APP_SECRET}&redirect_uri=${encodeURIComponent(CALLBACK)}&code=${encodeURIComponent(u.searchParams.get("code") || "")}`);
      const token = tok.access_token as string;
      let list: { id: string; username?: string }[] = [];
      try { list = (await get(`${GRAPH}/me/assigned_instagram_accounts?fields=id,username&access_token=${token}`)).data || []; }
      catch { list = (await get(`${GRAPH}/me/assigned_instagram_accounts?access_token=${token}`)).data || []; }
      for (const x of list) if (!x.username) { try { x.username = (await get(`${GRAPH}/${x.id}?fields=username&access_token=${token}`)).username; } catch { /* name is optional */ } }
      if (!list.length) return page("Instagram hesabı paylaşılmadı", "Girişte en az bir Instagram hesabını seçip Pintertag ile paylaşman gerekiyor. Yeniden dene.", false);
      const norm = (x: string) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const pick = list.find(x => norm(x.username || "") && norm(x.username || "") === norm(st.n)) || list[0];
      const me = { user_id: pick.id, username: pick.username || "" };
      /* not saved yet: the signed-in person who started this must finish it in the app (/finish), so a link sent by someone else cannot attach this account to them */
      const nonce = b64u(crypto.getRandomValues(new Uint8Array(32)));
      await db.from("pt_ig_pending").delete().lt("created_at", new Date(Date.now() - 15 * 60e3).toISOString());
      const { error } = await db.from("pt_ig_pending").insert({ nonce, owner: st.u, acc: st.a, ig_id: String(me.user_id), username: me.username, token });
      if (error) throw error;
      return Response.redirect(`${BACK}?ig=${encodeURIComponent(nonce)}`, 302); }

    if (route === "/finish") { const user = await userOf(req); if (!user) return json({ error: "sign in first" }, 401);
      const { nonce } = await req.json(); if (typeof nonce !== "string" || nonce.length < 32 || nonce.length > 80) return json({ error: "link" }, 400);
      const { data: pend } = await db.from("pt_ig_pending").select("*").eq("nonce", nonce).maybeSingle();
      if (!pend || Date.now() - new Date(pend.created_at).getTime() > 15 * 60e3) return json({ error: "expired" }, 410);
      await db.from("pt_ig_pending").delete().eq("nonce", nonce);
      if (pend.owner !== user.id) return json({ error: "this connection was started by another account" }, 403);
      const { error } = await db.from("pt_ig").upsert({ owner: user.id, acc: pend.acc, ig_id: pend.ig_id, username: pend.username, token: pend.token, expires_at: null, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ acc: pend.acc, username: pend.username }); }

    if (route === "/publish") { const user = await userOf(req); if (!user) return json({ error: "sign in first" }, 401);
      const b = await req.json(); const paths: string[] = (b.paths || []).filter((p: string) => typeof p === "string" && p.startsWith(user.id + "/ig/") && /^[0-9a-f-]{36}\/ig\/[\w-]{1,120}\.jpg$/.test(p)).slice(0, 10);
      if (!paths.length) return json({ error: "no photos" }, 400);
      if (typeof b.acc !== "string" || b.acc.length > 64) return json({ error: "acc" }, 400);
      const conn = await connOf(user.id, b.acc); if (!conn) return json({ error: "not connected" }, 409);
      const at = b.at ? new Date(b.at) : null;
      if (at && at.getTime() > Date.now() + 2 * 60e3) {
        await db.from("pt_ig_queue").delete().eq("owner", user.id).eq("plan", b.plan || "").eq("status", "scheduled");
        const { data, error } = await db.from("pt_ig_queue").insert({ owner: user.id, acc: b.acc, plan: b.plan || null, at: at.toISOString(), caption: String(b.caption || "").slice(0, 2200), images: paths }).select("id").single();
        if (error) throw error; return json({ queued: data.id, at: at.toISOString(), username: conn.username }); }
      const r = await publish(conn, paths, String(b.caption || "").slice(0, 2200));
      return json({ published: r.media, permalink: r.permalink, username: conn.username }); }

    if (route === "/run") { /* only the scheduler, which sends the private token kept in pt_cfg */
      const want = (await db.from("pt_cfg").select("v").eq("k", "cron").maybeSingle()).data?.v || "";
      const got = req.headers.get("x-pt-cron") || "";
      if (!want || got.length !== want.length || (await hmac(got)) !== (await hmac(want))) return json({ error: "forbidden" }, 403);
      const now = new Date().toISOString(); let done = 0;
      const { data: due } = await db.from("pt_ig_queue").select("*").eq("status", "scheduled").lte("at", now).order("at").limit(10);
      for (const q of due || []) {
        const { data: claimed } = await db.from("pt_ig_queue").update({ status: "publishing", updated_at: now }).eq("id", q.id).eq("status", "scheduled").select("id");
        if (!claimed?.length) continue;
        try { const conn = await connOf(q.owner, q.acc); if (!conn) throw new Error("Instagram is no longer connected");
          const r = await publish(conn, q.images, q.caption || "");
          await db.from("pt_ig_queue").update({ status: "published", media_id: r.media, permalink: r.permalink, updated_at: new Date().toISOString() }).eq("id", q.id); done++; }
        catch (e) { await db.from("pt_ig_queue").update({ status: "failed", error: String((e as Error).message || e).slice(0, 300), updated_at: new Date().toISOString() }).eq("id", q.id); } }
      return json({ published: done }); }

    if (route === "/health") return json({ ok: true, configured: !!(APP_ID && APP_SECRET) });
    return json({ error: "not found" }, 404);
  } catch (e) { if (route === "/callback") return page("Instagram bağlanamadı", "Hesabın İşletme ya da İçerik Üreticisi hesabı olmalı. Hata: " + String((e as Error).message || e).slice(0, 160), false);
    return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); }
});
