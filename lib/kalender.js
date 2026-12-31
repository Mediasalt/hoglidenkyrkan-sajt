/* Kalendern: räknar ut återkommande händelser, renderar listor, .ics och JSON-LD. */
const fs = require('fs');
const path = require('path');
const { esc, slug, SITE, ROOT, PLATSER, KATEGORIER, KATEGORI_ALIAS } = require('./gemensamt');
const TZ = 'Europe/Stockholm';
const CAL_DAYS = 200; // hur långt fram kalendern räknas ut

/* ---------- Datum & tid (Europe/Stockholm) ---------- */

const DAGAR = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
const DAG_KORT = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fmtDate = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
const prettyTime = (t) => t.replace(':', '.');

function todayInStockholm() {
  const p = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parseDate(p);
}
// Lokal tid i Stockholm -> ISO-sträng med rätt offset (+01:00 / +02:00)
function isoLocal(dateStr, time) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  const off = Math.round((asUTC - guess) / 60000);
  const sign = off >= 0 ? '+' : '-';
  const oh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
  const om = String(Math.abs(off) % 60).padStart(2, '0');
  return `${dateStr}T${time}:00${sign}${oh}:${om}`;
}
const icsUTC = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/* ---------- Kalender ---------- */

function loadCalendar() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, process.env.KALENDER || 'data/kalender.json'), 'utf8'));
  // Kalendern är uppdelad på tre filer så att den blir lätt att redigera i /admin:
  //   data/kalender.json    – visningsperiod och återkommande händelser (serier)
  //   data/gudstjanster.json – detaljer per söndag (predikan, lovsång, info …) för söndagsgudstjänsten
  //   data/handelser.json   – enstaka händelser
  const extra = (fil) => { const f = path.join(ROOT, 'data', fil); return !process.env.KALENDER && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
  const hf = extra('handelser.json');
  if (hf) data.handelser = [...(data.handelser || []), ...(hf.handelser || [])];
  const gf = extra('gudstjanster.json');
  if (gf) {
    const serie = (data.veckovis || []).find((r) => r.kategori === 'gudstjanst' && String(r.dag).toLowerCase() === 'söndag');
    if (serie) serie.andringar = [...(serie.andringar || []), ...(gf.sondagar || [])];
    else console.warn('data/gudstjanster.json: hittar ingen återkommande söndagsgudstjänst att koppla söndagarna till');
  }
  const today = todayInStockholm();
  let last = addDays(today, CAL_DAYS);
  // visa_till: sista datum som kalendern visar (t.ex. "2027-04-30"); tomt = CAL_DAYS framåt
  if (data.visa_till && /^\d{4}-\d{2}-\d{2}/.test(data.visa_till)) { const s = parseDate(String(data.visa_till).slice(0, 10)); if (s < last) last = s; }
  const out = [];

  // src = serie eller enstaka händelse, ov = ev. detaljer/ändringar för just detta datum
  const make = (src, datum, rec, cancelled, ov = {}) => {
    const pick = (k) => (ov[k] !== undefined && ov[k] !== '' && ov[k] !== null ? ov[k] : src[k]);
    const tid = pick('tid') || '', slut = pick('slut') || '';
    const heldag = !tid; // ingen starttid = tid meddelas senare (visas utan klockslag, heldag i .ics)
    const start = isoLocal(datum, tid || '00:00');
    const end = heldag ? isoLocal(fmtDate(addDays(parseDate(datum), 1)), '00:00') : slut
      ? isoLocal(slut < tid ? fmtDate(addDays(parseDate(datum), 1)) : datum, slut)
      : new Date(new Date(start).getTime() + 90 * 60000).toISOString(); // antas 1,5 h om sluttid saknas
    const plats = PLATSER[pick('plats')] || { namn: pick('plats') || 'Höglidenkyrkan', adress: '' };
    return {
      id: `${slug(src.titel)}-${datum}${src.tid ? '-' + src.tid.replace(':', '') : ''}`,
      titel: pick('titel'), kategori: KATEGORIER[src.kategori] ? src.kategori : (KATEGORI_ALIAS[src.kategori] || 'ovrigt'),
      datum, tid, slut, plats,
      beskrivning: pick('beskrivning') || '', egenBeskrivning: !!ov.beskrivning,
      predikan: (ov.predikan ?? src.predikan) || '', lovsang: (ov.lovsang ?? src.lovsang) || '', info: (ov.info ?? src.info) || '',
      lank: pick('lank') || '', start, end, heldag, aterkommande: rec, installt: !!(cancelled || ov.installt),
    };
  };

  for (const r of data.veckovis || []) {
    const wd = DAGAR.indexOf((r.dag || '').toLowerCase());
    if (wd < 0) { console.warn(`Okänd dag "${r.dag}" i "${r.titel}" – hoppar över`); continue; }
    const step = Math.max(1, Number(r.intervall) || 1);
    let d = parseDate(r.fran || fmtDate(today));
    while (d.getUTCDay() !== wd) d = addDays(d, 1);
    const end = r.till ? parseDate(r.till) : last;
    const label = step === 1 ? `Varje ${r.dag}` : `Varannan ${r.dag}`;
    for (; d <= end && d <= last; d = addDays(d, 7 * step)) {
      if (d < today) continue;
      const ds = fmtDate(d);
      let ov = (r.andringar || []).find((a) => a.datum === ds) || {};
      // första tillfället i månaden (t.ex. nattvard) – gäller om inget annat angetts för datumet
      if (r.manadsinfo && d.getUTCDate() <= 7 && !ov.info) ov = { ...ov, info: r.manadsinfo };
      if ((r.utom || []).includes(ds) || ov.dolj) continue;
      out.push(make(r, ds, label, (r.installt || []).includes(ds), ov));
    }
  }
  for (const e of data.handelser || []) {
    const d = parseDate(e.datum);
    if (d < today || d > last) continue;
    out.push(make(e, e.datum, null, e.installt));
  }
  out.sort((a, b) => a.start.localeCompare(b.start) || a.titel.localeCompare(b.titel));

  // Sammanfattning "Varje vecka" (aktiva serier)
  const weekly = (data.veckovis || []).filter((r) => !r.till || parseDate(r.till) >= today).map((r) => {
    const step = Math.max(1, Number(r.intervall) || 1);
    const dag = r.dag.charAt(0).toUpperCase() + r.dag.slice(1);
    const when = (step === 1 ? `${dag}ar` : `Varannan ${r.dag}`) + ` ${prettyTime(r.tid)}`;
    const fran = parseDate(r.fran || fmtDate(today));
    const fromTxt = fran > today ? ` · från ${fran.getUTCDate()} ${MANADER[fran.getUTCMonth()].slice(0, 3)}` : '';
    return { key: `${r.titel}|${r.dag}|${r.tid}`, when, titel: r.titel, plats: (PLATSER[r.plats] || { namn: r.plats }).namn, fromTxt, fran, kategori: r.kategori };
  });
  // slå ihop serier med samma titel/dag/tid (t.ex. bön som växlar plats varannan vecka)
  const merged = [];
  for (const w of weekly) {
    const m = merged.find((x) => x.key === w.key);
    if (!m) { merged.push({ ...w }); continue; }
    if (!m.plats.split(' / ').includes(w.plats)) m.plats += ' / ' + w.plats;
    if (w.fran < m.fran) { m.fran = w.fran; m.fromTxt = w.fromTxt; }
    if (m.when.startsWith('Varannan')) { m.when = m.when.replace('Varannan ' + m.when.split(' ')[1], m.when.split(' ')[1].charAt(0).toUpperCase() + m.when.split(' ')[1].slice(1) + 'ar'); m.plats = 'Växelvis ' + m.plats; }
  }
  return { events: out, weekly: merged };
}

function eventMeta(e) {
  const d = parseDate(e.datum);
  return { d, dag: DAGAR[d.getUTCDay()], kort: DAG_KORT[d.getUTCDay()], dnum: d.getUTCDate(), man: MANADER[d.getUTCMonth()] };
}
const mapsLink = (p) => `https://maps.google.com/?q=${encodeURIComponent(p.namn + ', ' + p.adress)}`;

const seenSeries = new Set();
function renderEvent(e, extraCls = '') {
  const seriesKey = e.aterkommande ? `${e.titel}|${e.beskrivning}` : null;
  const showDesc = !seriesKey || e.egenBeskrivning || !seenSeries.has(seriesKey);
  if (seriesKey) seenSeries.add(seriesKey);
  const m = eventMeta(e);
  const tid = e.heldag ? '' : e.slut ? `${prettyTime(e.tid)}–${prettyTime(e.slut)}` : prettyTime(e.tid);
  return `<li class="event${e.installt ? ' is-cancelled' : ''}${extraCls}" id="${e.id}" data-cat="${e.kategori}" data-start="${e.start}" data-end="${e.end}"${e.heldag ? ` data-datum="${e.datum}"` : ''} data-title="${esc(e.titel)}" data-place="${esc(e.plats.namn + (e.plats.adress ? ', ' + e.plats.adress : ''))}">
  <time class="date" datetime="${e.start}"><span class="d">${m.dnum}</span><span class="w">${m.kort}</span></time>
  <div>
    <h3>${esc(e.titel)}${e.installt ? ' <span class="badge cancel">Inställt</span>' : ''}${e.aterkommande ? ` <span class="badge rec">${esc(e.aterkommande)}</span>` : ''}</h3>
    <div class="meta"><span>${m.dag.charAt(0).toUpperCase() + m.dag.slice(1)} ${m.dnum} ${m.man}${tid ? ` kl. ${tid}` : ''}</span><span><a href="${mapsLink(e.plats)}" rel="noopener">${esc(e.plats.namn)}</a></span></div>
    ${e.predikan || e.lovsang ? `<ul class="who">${e.predikan ? `<li><b>Predikan</b> ${esc(e.predikan)}</li>` : ''}${e.lovsang ? `<li><b>Lovsång</b> ${esc(e.lovsang)}</li>` : ''}</ul>` : ''}
    ${e.info ? `<p class="info">${esc(e.info)}</p>` : ''}
    ${e.beskrivning && showDesc ? `<p class="desc">${esc(e.beskrivning)}</p>` : ''}
    ${e.lank ? `<a class="ics" href="${esc(e.lank)}">Läs mer</a> &nbsp; ` : ''}<button class="ics" type="button">Lägg till i min kalender</button>
  </div>
  <span class="tag cat-${e.kategori}">${KATEGORIER[e.kategori]}</span>
</li>`;
}

function renderCalendar(events) {
  let html = '', cur = '', i = 0;
  const FIRST = 18; // antal som visas innan "Visa fler"
  seenSeries.clear();
  for (const e of events) {
    const more = i++ >= FIRST;
    const m = eventMeta(e);
    const key = `${m.man} ${m.d.getUTCFullYear()}`;
    if (key !== cur) { html += `${cur ? '</ul>' : ''}<h2 class="month${more ? ' more' : ''}">${key}</h2><ul class="events">`; cur = key; }
    html += renderEvent(e, more ? ' more' : '');
  }
  return html + (cur ? '</ul>' : '') + '<p class="cal-empty">Inga händelser i den här kategorin just nu.</p>' +
    (events.length > FIRST ? '<p class="show-more-wrap"><button class="btn solid-dark show-more" type="button">Visa fler händelser</button></p>' : '');
}

function renderUpcoming(events, n) {
  // skriv ut fler än som visas; JS tar bort passerade och begränsar till n
  const list = events.filter((e) => !e.installt).slice(0, n + 6);
  return `<ul class="upcoming" data-limit="${n}">${list.map((e) => {
    const m = eventMeta(e);
    return `<li data-start="${e.start}" data-end="${e.end}"><a href="/kalender/#${e.id}"><span class="when">${m.kort} ${m.dnum} ${m.man.slice(0, 3)}${e.heldag ? '' : ` · ${prettyTime(e.tid)}`}</span><strong>${esc(e.titel)}</strong>${e.predikan ? `<span class="who-s">Predikan: ${esc(e.predikan)}</span>` : ''}<span class="where">${esc(e.plats.namn)}</span></a></li>`;
  }).join('')}</ul>`;
}

function renderWeekly(weekly) {
  return `<ul class="weekly">${weekly.map((w) => `<li><span class="when">${esc(w.when)}${esc(w.fromTxt)}</span><strong>${esc(w.titel)}</strong><span class="where">${esc(w.plats)}</span></li>`).join('')}</ul>`;
}

const fullDesc = (e) => [e.predikan && `Predikan: ${e.predikan}`, e.lovsang && `Lovsång: ${e.lovsang}`, e.info, e.beskrivning].filter(Boolean).join('\n');
function eventsJsonLd(events) {
  return events.slice(0, 60).map((e) => ({
    '@type': 'Event',
    name: e.titel,
    startDate: e.heldag ? e.datum : e.start,
    ...(e.slut ? { endDate: e.end } : {}),
    eventStatus: e.installt ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: e.plats.namn, address: e.plats.adress },
    organizer: { '@id': `${SITE}/#kyrkan` },
    isAccessibleForFree: true,
    ...(fullDesc(e) ? { description: fullDesc(e) } : {}),
    url: `${SITE}/kalender/#${e.id}`,
  }));
}

function buildIcs(events) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hoglidenkyrkan//Kalender//SV', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Höglidenkyrkan', 'X-WR-TIMEZONE:Europe/Stockholm', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'];
  const stamp = icsUTC(new Date().toISOString());
  const t = (s) => (s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@hoglidenkyrkan.se`, `DTSTAMP:${stamp}`, ...(e.heldag ? [`DTSTART;VALUE=DATE:${e.datum.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${fmtDate(addDays(parseDate(e.datum), 1)).replace(/-/g, '')}`] : [`DTSTART:${icsUTC(e.start)}`, `DTEND:${icsUTC(e.end)}`]),
      `SUMMARY:${t((e.installt ? 'INSTÄLLT: ' : '') + e.titel)}`, `LOCATION:${t(e.plats.namn + (e.plats.adress ? ', ' + e.plats.adress : ''))}`,
      ...(fullDesc(e) ? [`DESCRIPTION:${t(fullDesc(e))}`] : []), `URL:${SITE}/kalender/#${e.id}`,
      ...(e.installt ? ['STATUS:CANCELLED'] : []), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  // radbrytning enligt RFC 5545 (max 75 oktetter)
  return lines.map((l) => {
    const b = Buffer.from(l); if (b.length <= 75) return l;
    const parts = []; let cur = '';
    for (const ch of l) { if (Buffer.byteLength(cur + ch) > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; } cur += ch; }
    parts.push(cur); return parts.join('\r\n ');
  }).join('\r\n') + '\r\n';
}

/* ---------- Mall ---------- */

module.exports = { isoLocal, loadCalendar, renderCalendar, renderUpcoming, renderWeekly, eventsJsonLd, buildIcs, todayInStockholm, parseDate, fmtDate, MANADER, DAGAR };
