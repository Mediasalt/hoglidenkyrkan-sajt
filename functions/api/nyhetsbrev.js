/* /api/nyhetsbrev  POST: anmälan till nyhetsbrevet.
   Med BREVO_LIST_ID satt läggs adressen direkt i Brevo-listan (där nyhetsbreven skickas från).
   Utan Brevo sparas adressen i D1 och en avisering går till NOTIFY_TO. */
import { json, readBody, turnstileOk, TURNSTILE_FEL, clean, isEmail, nowIso, sendMail, mailLayout, esc } from '../../server/lib.js';

export async function onRequestPost({ env, request }) {
  let b;
  try { b = await readBody(request); } catch { return json({ fel: 'Kunde inte läsa formuläret' }, 400); }
  if (b._gotcha) return json({ ok: true });
  const ts = await turnstileOk(env, request, b);
  if (ts !== true) return json({ fel: TURNSTILE_FEL, kod: ts }, 403);
  const epost = clean(b.email, 160).toLowerCase();
  if (!isEmail(epost)) return json({ fel: 'Ange en giltig e-postadress.' }, 400);

  if (env.BREVO_LIST_ID && env.MAIL_API_KEY) {
    const res = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'api-key': env.MAIL_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: epost, listIds: [Number(env.BREVO_LIST_ID)], updateEnabled: true, attributes: { KALLA: 'hoglidenkyrkan.se' } }),
    });
    if (!res.ok && res.status !== 204) {
      console.error('[brevo:kontakt]', res.status, await res.text().catch(() => ''));
      return json({ fel: 'Det gick inte att anmäla dig just nu. Försök igen senare.' }, 502);
    }
    return json({ ok: true });
  }

  const r = await env.DB.prepare('INSERT OR IGNORE INTO nyhetsbrev (epost, skapad) VALUES (?, ?)').bind(epost, nowIso()).run();
  if (r.meta && r.meta.changes) {
    await sendMail(env, { to: env.NOTIFY_TO, subject: `Nyhetsbrev – ny prenumerant – ${epost}`, html: mailLayout(`<p>${esc(epost)} vill ha nyhetsbrevet.</p>`) });
  }
  return json({ ok: true });
}
