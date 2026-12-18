/* /api/utskick  POST (anropas dagligen av cron-workern): schemalagda mejl + radering enligt GDPR */
import { json, loadAllEvents, todaySthlm, daysBetween, nowIso, mailParticipant } from '../../server/lib.js';

export async function onRequestPost({ env, request }) {
  if (!env.CRON_SECRET || request.headers.get('x-cron-secret') !== env.CRON_SECRET) return json({ fel: 'Obehörig' }, 401);
  const today = todaySthlm();
  const site = new URL(request.url).origin;
  const rapport = [];
  for (const ev of await loadAllEvents(env, request)) {
    const fran = String(ev.datum_fran).slice(0, 10), till = String(ev.datum_till || ev.datum_fran).slice(0, 10);
    // 1) schemalagda utskick (påminnelse, packlista …) – bara före eventets start
    if (today <= fran) {
      const kvar = daysBetween(today, fran);
      const due = (ev.utskick || []).filter((u) => u.id && kvar <= Number(u.dagar_fore)).sort((x, y) => Number(y.dagar_fore) - Number(x.dagar_fore));
      for (const [i, u] of due.entries()) {
        const senare = due.slice(i + 1).map((x) => x.id); // utskick som också är aktuella och ligger närmare eventet
        const { results } = await env.DB.prepare(`SELECT * FROM anmalningar a WHERE event = ? AND status = 'bekraftad'
          AND NOT EXISTS (SELECT 1 FROM utskick_logg l WHERE l.anmalan_id = a.id AND l.utskick = ?) LIMIT 200`).bind(ev.adress, u.id).all();
        for (const a of results || []) {
          // har personen anmält sig sent och ett senare utskick (t.ex. packlistan) också ska gå ut: hoppa över det äldre (påminnelsen)
          const r = senare.length ? { ok: true, hoppad: true } : await mailParticipant(env, ev, a, u.amne, u.text, site);
          if (r.ok) await env.DB.prepare('INSERT OR IGNORE INTO utskick_logg (anmalan_id, utskick, skickad) VALUES (?, ?, ?)').bind(a.id, u.id, nowIso()).run();
        }
        rapport.push({ event: ev.adress, utskick: u.id, skickade: (results || []).length });
      }
    }
    // 2) radera personuppgifter X dagar efter eventet
    const n = Number(ev.radera_efter_dagar);
    if (n > 0 && daysBetween(till, today) > n) {
      await env.DB.prepare('DELETE FROM utskick_logg WHERE anmalan_id IN (SELECT id FROM anmalningar WHERE event = ?)').bind(ev.adress).run();
      const d = await env.DB.prepare('DELETE FROM anmalningar WHERE event = ?').bind(ev.adress).run();
      if (d.meta && d.meta.changes) rapport.push({ event: ev.adress, raderade: d.meta.changes });
    }
  }
  // Håll Brevo-nyckeln aktiv: Brevo stänger av nycklar som inte används på 90 dagar.
  if (env.MAIL_API_KEY && (env.MAIL_PROVIDER || 'brevo') === 'brevo' && env.BREVO_LIST_ID) {
    try {
      const r = await fetch(`https://api.brevo.com/v3/contacts/lists/${env.BREVO_LIST_ID}`, { headers: { 'api-key': env.MAIL_API_KEY, accept: 'application/json' } });
      rapport.push({ brevo: r.status });
    } catch (e) { rapport.push({ brevo: 'fel' }); }
  }
  return json({ datum: today, rapport });
}
