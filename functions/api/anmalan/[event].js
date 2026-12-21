/* /api/anmalan/<event>  GET: platsläge  ·  POST: ny anmälan */
import { json, turnstileOk, TURNSTILE_FEL, loadEvent, counts, readBody, clean, isEmail, randomToken, nowIso, todaySthlm, nowSthlm, normTid, mailParticipant, sendMail, mailLayout, esc, datumText } from '../../../server/lib.js';

// Anmälan öppnar automatiskt vid anmalan_oppnar (lokal svensk tid, t.ex. "2027-01-15T18:00").
const oppnarSenare = (ev, nu = nowSthlm()) => { const o = normTid(ev.anmalan_oppnar); return o && nu < o ? o : ''; };
function oppen(ev, today = todaySthlm()) {
  if (!ev.anmalan_oppen) return false;
  if (oppnarSenare(ev)) return false;
  if (ev.sista_anmalan && today > String(ev.sista_anmalan).slice(0, 10)) return false;
  if (ev.datum_fran && today > String(ev.datum_fran).slice(0, 10)) return false;
  return true;
}
async function status(env, ev) {
  const c = await counts(env, ev.adress);
  const max = Number(ev.max_platser) || 0;
  const kvar = max ? Math.max(0, max - c.bekraftad) : null;
  return { oppen: oppen(ev), oppnar: (ev.anmalan_oppen && oppnarSenare(ev)) || null, max: max || null, kvar, fullt: max ? kvar === 0 : false, vantelista: !!ev.vantelista };
}

export async function onRequestGet({ env, request, params }) {
  const ev = await loadEvent(env, request, params.event);
  if (!ev) return json({ fel: 'Eventet finns inte' }, 404);
  return json(await status(env, ev));
}

export async function onRequestPost({ env, request, params }) {
  const ev = await loadEvent(env, request, params.event);
  if (!ev) return json({ fel: 'Eventet finns inte' }, 404);
  let b;
  try { b = await readBody(request); } catch { return json({ fel: 'Kunde inte läsa formuläret' }, 400); }
  if (b._gotcha) return json({ status: 'bekraftad' }); // skräppost – låtsas att allt gick bra
  const ts = await turnstileOk(env, request, b);
  if (ts !== true) return json({ fel: TURNSTILE_FEL, kod: ts }, 403);

  const st = await status(env, ev);
  if (!st.oppen) return json({ fel: st.oppnar ? 'Anmälan har inte öppnat än.' : 'Anmälan är stängd.' }, 409);

  const a = {
    namn: clean(b.namn, 120), epost: clean(b.epost, 160).toLowerCase(), telefon: clean(b.telefon, 40),
    forsamling: clean(b.forsamling, 160), specialkost: clean(b.specialkost, 500),
  };
  const fel = [];
  if (a.namn.length < 2) fel.push('namn');
  if (!isEmail(a.epost)) fel.push('epost');
  if (a.telefon.replace(/\D/g, '').length < 6) fel.push('telefon');
  if (!b.samtycke) fel.push('samtycke');
  const extra = {};
  (ev.extra_fragor || []).forEach((q, i) => {
    const v = b[`extra_${i}`];
    const val = q.typ === 'kryssruta' ? (v ? 'Ja' : 'Nej') : clean(v, 500);
    if (q.obligatorisk && (q.typ === 'kryssruta' ? !v : !val)) fel.push(`extra_${i}`);
    extra[q.fraga] = val;
  });
  if (fel.length) return json({ fel: 'Fyll i de markerade fälten.', falt: fel }, 400);

  let nyStatus = 'bekraftad';
  if (st.fullt) {
    if (!st.vantelista) return json({ fel: 'Tyvärr är det fullbokat.' }, 409);
    nyStatus = 'vantelista';
  }
  a.token = randomToken();
  try {
    await env.DB.prepare(`INSERT INTO anmalningar (event, token, status, namn, epost, telefon, forsamling, specialkost, extra, skapad)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(ev.adress, a.token, nyStatus, a.namn, a.epost, a.telefon, a.forsamling, a.specialkost, JSON.stringify(extra), nowIso()).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) return json({ fel: `${a.namn} är redan anmäld med den här e-postadressen.` }, 409);
    throw e;
  }

  const site = new URL(request.url).origin;
  const [amne, text] = nyStatus === 'bekraftad' ? [ev.bekraftelse_amne, ev.bekraftelse_text] : [ev.vantelista_amne, ev.vantelista_text];
  await mailParticipant(env, ev, a, amne, text, site);

  // kopia till arrangören
  const rader = [['Status', nyStatus === 'bekraftad' ? 'Bekräftad' : 'Väntelista'], ['Namn', a.namn], ['E-post', a.epost], ['Telefon', a.telefon],
    ['Församling', a.forsamling], ['Specialkost/allergier', a.specialkost], ...Object.entries(extra)];
  const c = await counts(env, ev.adress);
  await sendMail(env, {
    to: ev.notifiera || env.NOTIFY_TO,
    subject: `${ev.rubrik || ev.titel} – ny anmälan${nyStatus === 'vantelista' ? ' (väntelista)' : ''} – ${a.namn}`,
    replyTo: a.epost,
    html: mailLayout(`<p><strong>Ny anmälan till ${esc(ev.rubrik || ev.titel)}</strong> (${datumText(ev.datum_fran, ev.datum_till)})</p>
<table style="border-collapse:collapse;font:15px Arial,sans-serif">${rader.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#6b6767">${esc(k)}</td><td style="padding:4px 0">${esc(v || '–')}</td></tr>`).join('')}</table>
<p style="font:14px Arial,sans-serif">Anmälda: ${c.bekraftad}${ev.max_platser ? ` av ${ev.max_platser}` : ''}${c.vantelista ? ` · väntelista: ${c.vantelista}` : ''}</p>`),
  });
  return json({ status: nyStatus });
}
