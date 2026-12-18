/* /api/export/<event>  GET: deltagarlista som CSV (öppnas i Excel).
   Skydd: Cloudflare Access på /api/export/* (rekommenderas) eller ?key=EXPORT_KEY */
import { loadEvent, json } from '../../../server/lib.js';

export async function onRequestGet({ env, request, params }) {
  const url = new URL(request.url);
  const access = request.headers.get('cf-access-authenticated-user-email');
  if (!access && !(env.EXPORT_KEY && url.searchParams.get('key') === env.EXPORT_KEY)) return json({ fel: 'Obehörig' }, 401);
  const ev = await loadEvent(env, request, params.event);
  if (!ev) return json({ fel: 'Eventet finns inte' }, 404);
  const { results } = await env.DB.prepare("SELECT * FROM anmalningar WHERE event = ? AND status != 'avbokad' ORDER BY status, id").bind(ev.adress).all();
  const fragor = (ev.extra_fragor || []).map((q) => q.fraga);
  const head = ['Status', 'Namn', 'E-post', 'Telefon', 'Församling', 'Specialkost/allergier', ...fragor, 'Anmäld'];
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = (results || []).map((a) => {
    const x = JSON.parse(a.extra || '{}');
    return [a.status === 'bekraftad' ? 'Bekräftad' : 'Väntelista', a.namn, a.epost, a.telefon, a.forsamling, a.specialkost, ...fragor.map((f) => x[f] || ''),
      new Date(a.skapad).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' })];
  });
  const csv = '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${ev.adress}-deltagare.csv"`, 'cache-control': 'no-store' } });
}
