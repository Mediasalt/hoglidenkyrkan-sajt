// Lokalt test av formulärtjänsten utan Cloudflare: D1 emuleras med node:sqlite, e-post fångas upp.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'migrations/0001_init.sql'), 'utf8'));
const D1 = { prepare(sql) { let args = []; const st = db.prepare(sql); return {
  bind(...a) { args = a; return this; },
  async run() { const r = st.run(...args); return { meta: { changes: r.changes } }; },
  async all() { return { results: st.all(...args) }; },
  async first() { return st.get(...args) ?? null; } }; } };
const mails = [];
globalThis.fetch = async (url, opt) => { mails.push(JSON.parse(opt.body)); return new Response('{}', { status: 201 }); };
const ASSETS = { fetch: async (u) => { const p = path.join(ROOT, 'dist', new URL(u).pathname); return fs.existsSync(p) ? new Response(fs.readFileSync(p)) : new Response('', { status: 404 }); } };
const env = { DB: D1, ASSETS, MAIL_API_KEY: 'test', MAIL_PROVIDER: 'brevo', MAIL_FROM: 'Höglidenkyrkan <info@hoglidenkyrkan.se>', NOTIFY_TO: 'info@hoglidenkyrkan.se', CRON_SECRET: 's', EXPORT_KEY: 'k' };
const anm = await import(path.join(ROOT, 'functions/api/anmalan/[event].js'));
const avb = await import(path.join(ROOT, 'functions/api/avboka.js'));
const uts = await import(path.join(ROOT, 'functions/api/utskick.js'));
const exp = await import(path.join(ROOT, 'functions/api/export/[event].js'));
const kon = await import(path.join(ROOT, 'functions/api/kontakt.js'));
const B = 'https://www.hoglidenkyrkan.se';
const form = (o) => { const fd = new FormData(); for (const [k, v] of Object.entries(o)) fd.append(k, v); return fd; };
const req = (u, o) => new Request(B + u, o);
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FEL ') + m); if (!c) process.exitCode = 1; };

// minska kapaciteten till 2 för testet
const evPath = path.join(ROOT, 'dist/_data/anmalan/risen.json');
const orig = fs.readFileSync(evPath, 'utf8'); const ev = JSON.parse(orig); ev.max_platser = 2; delete ev.anmalan_oppnar; fs.writeFileSync(evPath, JSON.stringify(ev));
try {
  // automatisk öppning: före öppningstiden är anmälan stängd
  fs.writeFileSync(evPath, JSON.stringify({ ...ev, anmalan_oppnar: '2099-01-15T18:00' }));
  let r0 = await anm.onRequestGet({ env, request: req('/api/anmalan/risen'), params: { event: 'risen' } });
  let j0 = await r0.json(); ok(!j0.oppen && j0.oppnar === '2099-01-15T18:00', `öppnar senare: ${JSON.stringify(j0)}`);
  r0 = await anm.onRequestPost({ env, request: req('/api/anmalan/risen', { method: 'POST', body: form({ namn: 'Tidig', epost: 't@ex.se', telefon: '070', samtycke: 'ja' }) }), params: { event: 'risen' } });
  ok(r0.status === 409, 'anmälan före öppning stoppas');
  fs.writeFileSync(evPath, JSON.stringify({ ...ev, anmalan_oppnar: '2020-01-01T00:00' }));
  j0 = await (await anm.onRequestGet({ env, request: req('/api/anmalan/risen'), params: { event: 'risen' } })).json();
  ok(j0.oppen && !j0.oppnar, 'efter öppningstiden är anmälan öppen');
  fs.writeFileSync(evPath, JSON.stringify(ev));
  let r = await anm.onRequestGet({ env, request: req('/api/anmalan/risen'), params: { event: 'risen' } });
  let j = await r.json(); ok(j.oppen && j.kvar === 2, `status: ${JSON.stringify(j)}`);
  r = await anm.onRequestPost({ env, request: req('/api/anmalan/risen', { method: 'POST', body: form({ namn: 'A', epost: 'x' }) }), params: { event: 'risen' } });
  j = await r.json(); ok(r.status === 400 && j.falt.includes('epost') && j.falt.includes('samtycke'), `validering: ${JSON.stringify(j.falt)}`);
  const p = (namn, epost) => anm.onRequestPost({ env, request: req('/api/anmalan/risen', { method: 'POST', body: form({ namn, epost, telefon: '070-123 45 67', forsamling: 'Höglidenkyrkan', specialkost: 'Gluten', extra_0: 'ja', samtycke: 'ja' }) }), params: { event: 'risen' } }).then((r) => r.json());
  ok((await p('Anna Berg', 'anna@ex.se')).status === 'bekraftad', 'anmälan 1 bekräftad');
  ok((await p('Anna Berg', 'anna@ex.se')).fel?.includes('redan'), 'dubblett stoppas');
  ok((await p('Bo Ek', 'bo@ex.se')).status === 'bekraftad', 'anmälan 2 bekräftad');
  ok((await p('Cia Al', 'cia@ex.se')).status === 'vantelista', 'anmälan 3 på väntelista');
  ok(mails.length === 6, `mejl skickade: ${mails.length} (3 deltagare + 3 kopior)`);
  console.log('     ämne:', mails[0].subject, '| till:', mails[0].to[0].email);
  // avboka Anna → Cia flyttas upp
  const anna = db.prepare("SELECT token FROM anmalningar WHERE namn='Anna Berg'").get();
  r = await avb.onRequestGet({ env, request: req('/api/avboka?t=' + anna.token) }); ok((await r.text()).includes('Ja, avboka'), 'avbokningssida');
  r = await avb.onRequestPost({ env, request: req('/api/avboka?t=' + anna.token, { method: 'POST' }) });
  const cia = db.prepare("SELECT status FROM anmalningar WHERE namn='Cia Al'").get();
  ok(cia.status === 'bekraftad', 'Cia flyttad upp från väntelistan');
  ok(mails.some((m) => m.subject.includes('fått en plats')), 'mejl om ledig plats');
  // export
  r = await exp.onRequestGet({ env, request: req('/api/export/risen?key=k'), params: { event: 'risen' } });
  const csv = await r.text(); ok(csv.includes('Bo Ek') && csv.includes('Jag kommer som ledare') && !csv.includes('Anna Berg'), 'CSV-export');
  r = await exp.onRequestGet({ env, request: req('/api/export/risen'), params: { event: 'risen' } }); ok(r.status === 401, 'export kräver nyckel');
  // utskick: låtsas att det är 2 dagar kvar → packlistan (påminnelsen hoppas över för samma personer)
  const realDTF = Intl.DateTimeFormat; const fake = new Date(Date.parse(ev.datum_fran) - 2 * 864e5);
  Intl.DateTimeFormat = function (l, o) { const f = new realDTF(l, o); return { format: () => f.format(fake), formatToParts: () => f.formatToParts(fake) }; };
  const before = mails.length;
  r = await uts.onRequestPost({ env, request: req('/api/utskick', { method: 'POST', headers: { 'x-cron-secret': 's' } }) });
  j = await r.json(); console.log('     utskick:', JSON.stringify(j.rapport));
  const nya = mails.slice(before).map((m) => m.subject);
  ok(nya.length === 2 && nya.every((s) => s.startsWith('Packlista')), `packlista till 2 (inga dubbla påminnelser): ${nya.join(' | ')}`);
  r = await uts.onRequestPost({ env, request: req('/api/utskick', { method: 'POST', headers: { 'x-cron-secret': 's' } }) });
  ok(mails.length === before + 2, 'inga dubbletter vid nästa körning');
  Intl.DateTimeFormat = realDTF;
  // kontaktformulär
  r = await kon.onRequestPost({ env, request: req('/api/kontakt', { method: 'POST', body: form({ _form: 'samtal', 'förnamn': 'Eva', email: 'eva@ex.se', meddelande: 'Hej' }) }) });
  ok(r.ok && mails.at(-1).to[0].email === 'info@hoglidenkyrkan.se' && mails.at(-1).replyTo.email === 'eva@ex.se', 'kontaktformulär → info@ med svara-till');
  ok(mails.at(-1).subject === 'Samtal & stöd – Eva', 'ämnesrad: ' + mails.at(-1).subject);
  for (const [k, v] of [['konferens','Uthyrning'],['alpha','Alpha-anmälan'],['kontakt','Kontakt'],['nasta','Nästa steg']]) {
    await kon.onRequestPost({ env, request: req('/api/kontakt', { method: 'POST', body: form({ _form: k, 'förnamn': 'Test', email: 't@ex.se' }) }) });
    ok(mails.at(-1).subject === v + ' – Test', 'ämnesrad: ' + mails.at(-1).subject);
  }
  const arr = mails.map(m => m.subject).filter(x => /ny anmälan|avbokning|Nyhetsbrev/.test(x));
  console.log('     arrangörsmejl:', [...new Set(arr)].join(' | '));
  fs.writeFileSync('/tmp/mail-exempel.html', mails[0].htmlContent);
} finally { fs.writeFileSync(evPath, orig); }
