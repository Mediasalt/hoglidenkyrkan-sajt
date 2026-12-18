/* /api/avboka?t=<token>  GET: bekräftelsesida  ·  POST: avboka (och flytta upp första på väntelistan) */
import { esc, loadEvent, nowIso, mailParticipant, sendMail, mailLayout, todaySthlm } from '../../server/lib.js';

const page = (title, body) => new Response(`<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Höglidenkyrkan</title><link rel="stylesheet" href="/assets/style.css"></head>
<body><main><section class="page-hero"><div class="wrap"><h1>${esc(title)}</h1></div></section><section class="section on-light"><div class="wrap prose">${body}<p style="margin-top:2rem"><a class="btn dark" href="/">Till startsidan</a></p></div></section></main></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

async function find(env, t) {
  if (!/^[a-f0-9]{36}$/.test(t || '')) return null;
  return env.DB.prepare('SELECT * FROM anmalningar WHERE token = ?').bind(t).first();
}

export async function onRequestGet({ env, request }) {
  const t = new URL(request.url).searchParams.get('t');
  const a = await find(env, t);
  if (!a) return page('Länken fungerar inte', '<p>Vi hittar ingen anmälan för den här länken. Den kan redan vara borttagen. Hör av dig till <a href="mailto:info@hoglidenkyrkan.se">info@hoglidenkyrkan.se</a> om du behöver hjälp.</p>');
  const ev = await loadEvent(env, request, a.event);
  const namn = ev ? ev.rubrik || ev.titel : a.event;
  if (a.status === 'avbokad') return page('Redan avbokad', `<p>Anmälan för <strong>${esc(a.namn)}</strong> till ${esc(namn)} är redan avbokad.</p>`);
  return page('Avboka', `<p>Vill du avboka <strong>${esc(a.namn)}</strong> från <strong>${esc(namn)}</strong>${a.status === 'vantelista' ? ' (väntelistan)' : ''}?</p>
<form method="post" action="/api/avboka?t=${esc(t)}"><button class="btn solid-dark" type="submit">Ja, avboka</button></form>`);
}

export async function onRequestPost({ env, request }) {
  const t = new URL(request.url).searchParams.get('t');
  const a = await find(env, t);
  if (!a || a.status === 'avbokad') return onRequestGet({ env, request });
  const ev = await loadEvent(env, request, a.event);
  await env.DB.prepare("UPDATE anmalningar SET status = 'avbokad', andrad = ? WHERE id = ?").bind(nowIso(), a.id).run();

  let flyttad = null;
  if (ev && a.status === 'bekraftad' && ev.vantelista && todaySthlm() <= String(ev.datum_fran).slice(0, 10)) {
    flyttad = await env.DB.prepare("SELECT * FROM anmalningar WHERE event = ? AND status = 'vantelista' ORDER BY id LIMIT 1").bind(a.event).first();
    if (flyttad) {
      await env.DB.prepare("UPDATE anmalningar SET status = 'bekraftad', andrad = ? WHERE id = ?").bind(nowIso(), flyttad.id).run();
      await mailParticipant(env, ev, flyttad, ev.plats_ledig_amne, ev.plats_ledig_text, new URL(request.url).origin);
    }
  }
  if (ev) {
    await sendMail(env, {
      to: ev.notifiera || env.NOTIFY_TO,
      subject: `${ev.rubrik || ev.titel} – avbokning – ${a.namn}`,
      html: mailLayout(`<p><strong>${esc(a.namn)}</strong> (${esc(a.epost)}) har avbokat sig från ${esc(ev.rubrik || ev.titel)}.</p>${flyttad ? `<p>${esc(flyttad.namn)} har flyttats upp från väntelistan och fått ett mejl.</p>` : ''}`),
    });
  }
  return page('Avbokat', `<p>Anmälan för <strong>${esc(a.namn)}</strong> är avbokad. Tack för att du hörde av dig – då kan någon annan få platsen.</p>`);
}
