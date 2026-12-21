/* /api/kontakt  POST: webbplatsens formulär (kontakt, samtal, nästa steg, konferens, Alpha) → mejl till NOTIFY_TO */
import { json, readBody, turnstileOk, TURNSTILE_FEL, clean, isEmail, sendMail, mailLayout, esc } from '../../server/lib.js';

// Rubriken som syns först i ämnesraden i info-mejlen. Nyckeln skickas från formuläret (fältet _form).
const RUBRIK = { kontakt: 'Kontakt', samtal: 'Samtal & stöd', nasta: 'Nästa steg', konferens: 'Uthyrning', alpha: 'Alpha-anmälan' };
const ETIKETT = { 'förnamn': 'Förnamn', efternamn: 'Efternamn', email: 'E-post', telefon: 'Telefon', 'ämne': 'Gäller', meddelande: 'Meddelande' };

export async function onRequestPost({ env, request }) {
  let b;
  try { b = await readBody(request); } catch { return json({ fel: 'Kunde inte läsa formuläret' }, 400); }
  if (b._gotcha) return json({ ok: true });
  const ts = await turnstileOk(env, request, b);
  if (ts !== true) return json({ fel: TURNSTILE_FEL, kod: ts }, 403);
  if (!isEmail(b.email)) return json({ fel: 'Ange en giltig e-postadress.' }, 400);
  const amne = RUBRIK[b._form] || 'Kontakt';
  const rader = Object.entries(b).filter(([k]) => !k.startsWith('_') && !k.startsWith('cf-')).map(([k, v]) => [ETIKETT[k] || k, clean(v, 4000)]);
  const namn = clean(`${b['förnamn'] || ''} ${b.efternamn || ''}`, 120) || b.email;
  const r = await sendMail(env, {
    to: env.NOTIFY_TO || 'info@hoglidenkyrkan.se',
    subject: `${amne} – ${namn}`,
    replyTo: clean(b.email, 160),
    html: mailLayout(`<p><strong>${esc(amne)}</strong> via hoglidenkyrkan.se</p>
<table style="border-collapse:collapse;font:15px Arial,sans-serif">${rader.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#6b6767;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;white-space:pre-wrap">${esc(v || '–')}</td></tr>`).join('')}</table>
<p style="font:13px Arial,sans-serif;color:#6b6767">Svara direkt på det här mejlet för att svara avsändaren.</p>`),
  });
  return r.ok ? json({ ok: true }) : json({ fel: 'Det gick inte att skicka just nu.' }, 502);
}
