/* Delad serverkod för formulär, anmälningar och utskick (Cloudflare Pages Functions).
   Miljövariabler (Cloudflare → Pages → Settings → Variables):
     MAIL_PROVIDER   "brevo" eller "resend"
     MAIL_API_KEY    API-nyckel hos e-posttjänsten (hemlig)
     MAIL_FROM       t.ex. "Höglidenkyrkan <info@hoglidenkyrkan.se>"
     NOTIFY_TO       vart formulär skickas, t.ex. "info@hoglidenkyrkan.se"
     CRON_SECRET     hemlig nyckel för schemalagda utskick (hemlig)
     EXPORT_KEY      hemlig nyckel för deltagarlistor (hemlig) – eller skydda /api/export med Cloudflare Access
   Bindning: DB = D1-databasen "hoglidenkyrkan" */

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const nowIso = () => new Date().toISOString();
const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

// Dagens datum i Stockholm som YYYY-MM-DD
export function todaySthlm(d = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
// Nu i Stockholm som YYYY-MM-DDTHH:MM (för jämförelse med t.ex. anmalan_oppnar)
export function nowSthlm(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
// "2027-01-15T18:00" eller "2027-01-15 18:00" → "2027-01-15T18:00"
export const normTid = (v) => { const m = String(v || '').trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/); return m ? `${m[1]}T${m[2] || '00'}:${m[3] || '00'}` : ''; };
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

export function datumText(fran, till) {
  const f = new Date(fran + 'T00:00:00Z'), t = new Date((till || fran) + 'T00:00:00Z');
  if (!till || till === fran) return `${f.getUTCDate()} ${MANADER[f.getUTCMonth()]} ${f.getUTCFullYear()}`;
  if (f.getUTCMonth() === t.getUTCMonth()) return `${f.getUTCDate()}–${t.getUTCDate()} ${MANADER[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
  return `${f.getUTCDate()} ${MANADER[f.getUTCMonth()]}–${t.getUTCDate()} ${MANADER[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}

// Läser eventets inställningar (byggs till /_data/anmalan/<adress>.json)
export async function loadEvent(env, request, adress) {
  if (!/^[a-z0-9-]+$/.test(adress || '')) return null;
  const res = await env.ASSETS.fetch(new URL(`/_data/anmalan/${adress}.json`, request.url));
  return res.ok ? res.json() : null;
}
export async function loadAllEvents(env, request) {
  const res = await env.ASSETS.fetch(new URL('/_data/anmalan/index.json', request.url));
  if (!res.ok) return [];
  const list = await res.json();
  return (await Promise.all(list.map((a) => loadEvent(env, request, a)))).filter(Boolean);
}

export async function counts(env, event) {
  const rows = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM anmalningar WHERE event = ? GROUP BY status').bind(event).all();
  const c = { bekraftad: 0, vantelista: 0 };
  for (const r of rows.results || []) c[r.status] = r.n;
  return c;
}

/* ---------- E-post ---------- */

// Mycket enkel markdown → HTML för mejl (stycken, fetstil, kursiv, punktlistor, länkar)
export function mdMail(text) {
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#395854">$1</a>');
  return String(text).split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('\n');
}
export function fill(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
}
export function mailLayout(bodyHtml) {
  return `<!doctype html><html lang="sv"><body style="margin:0;background:#faf7ee;font-family:Georgia,serif;color:#242323">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<div style="background:#0d0d0d;color:#faf7ee;padding:16px 20px;font:700 18px Georgia,serif">Höglidenkyrkan</div>
<div style="background:#fffdf7;border:1px solid #e6dfcc;padding:24px 22px;font-size:16px;line-height:1.6">${bodyHtml}</div>
<p style="font:12px/1.5 Arial,sans-serif;color:#6b6767;margin-top:14px">Höglidenkyrkan · Högliden 5, 824 52 Hudiksvall · <a href="https://www.hoglidenkyrkan.se" style="color:#395854">hoglidenkyrkan.se</a></p>
</div></body></html>`;
}

function parseFrom(from) {
  const m = String(from || '').match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].replace(/^"|"$/g, ''), email: m[2] } : { name: 'Höglidenkyrkan', email: from };
}

// Skickar ett mejl via Brevo eller Resend. Utan API-nyckel loggas mejlet bara (bra vid test).
export async function sendMail(env, { to, subject, html, text, replyTo }) {
  if (!env.MAIL_API_KEY) { console.log('[mail:test]', to, subject); return { ok: true, test: true }; }
  const from = parseFrom(env.MAIL_FROM);
  const provider = (env.MAIL_PROVIDER || 'brevo').toLowerCase();
  let res;
  if (provider === 'resend') {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.MAIL_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: `${from.name} <${from.email}>`, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
  } else {
    res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.MAIL_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject, htmlContent: html, ...(text ? { textContent: text } : {}), ...(replyTo ? { replyTo: { email: replyTo } } : {}) }),
    });
  }
  if (!res.ok) console.error('[mail:fel]', provider, res.status, await res.text().catch(() => ''));
  return { ok: res.ok };
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());
export const clean = (s, max = 500) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
export const randomToken = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Cloudflare Turnstile (skydd mot robotar). Kontrolleras bara när hemligheten TURNSTILE_SECRET är satt.
// Svarar true om allt är ok, annars en lista med felkoder från Cloudflare (visas i svaret för felsökning).
export async function turnstileOk(env, request, b) {
  if (!env.TURNSTILE_SECRET) return true;
  const token = b['cf-turnstile-response'];
  if (!token) return ['token-saknas'];
  const fd = new FormData();
  fd.append('secret', env.TURNSTILE_SECRET);
  fd.append('response', token);
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) fd.append('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
    const j = await r.json();
    if (!j.success) console.warn('[turnstile]', JSON.stringify(j['error-codes'] || []));
    if (j.success) return true;
    const koder = j['error-codes'] || ['okant-fel'];
    // Fel i vår egen inställning (fel eller saknad hemlig nyckel) ska aldrig stänga formulären för besökarna.
    if (koder.some((k) => /secret/.test(k))) { console.error('[turnstile] kontrollera TURNSTILE_SECRET:', koder.join(',')); return true; }
    return koder;
  } catch (e) { console.error('[turnstile]', e); return true; } // om kontrolltjänsten inte svarar släpps formuläret igenom
}
export const TURNSTILE_FEL = 'Säkerhetskontrollen gick inte igenom. Ladda om sidan och försök igen.';

export async function readBody(request) {
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) return request.json();
  const fd = await request.formData();
  const o = {};
  for (const [k, v] of fd.entries()) o[k] = typeof v === 'string' ? v : '';
  return o;
}

// Variabler som kan användas i mejltexter: {fornamn} {namn} {event} {datum} {pris} {avboka}
// (texten escapas i mdMail, så värdena här är rå text)
export function mailVars(ev, a, site) {
  return {
    fornamn: String(a.namn).split(' ')[0],
    namn: a.namn,
    event: ev.rubrik || ev.titel,
    datum: datumText(ev.datum_fran, ev.datum_till),
    pris: ev.pris || '',
    avboka: `${site}/api/avboka?t=${a.token}`,
  };
}
export async function mailParticipant(env, ev, a, amne, text, site) {
  const v = mailVars(ev, a, site);
  return sendMail(env, { to: a.epost, subject: fill(amne, v), html: mailLayout(mdMail(fill(text, v))), text: fill(text, v), replyTo: ev.notifiera || env.NOTIFY_TO });
}
