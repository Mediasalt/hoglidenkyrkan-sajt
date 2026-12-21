#!/usr/bin/env node
/* Höglidenkyrkan – byggskript.
   Kör: npm run build  (eller: node build.js)  →  färdig sajt i dist/
   Cloudflare Pages: Build command "npm run build", Output directory "dist".

   Innehållet ligger i content/ och data/ och redigeras i /admin (Decap CMS).
   Layout och design ligger här, i lib/ och i src/assets/. */

const fs = require('fs');
const path = require('path');
const { SITE, ROOT, esc, slug, ICON, PLATSER, KATEGORIER, KATEGORI_ALIAS } = require('./lib/gemensamt');
const K = require('./lib/kalender');
const { parseRss } = require('./lib/podd');

const DIST = path.join(ROOT, 'dist');
const BUILD_ID = Date.now().toString(36);

// Formulären skickas till sajtens egen formulärtjänst (functions/api/), som mejlar info@hoglidenkyrkan.se
const FORM_URL = '/api/kontakt';
const NEWS_URL = '/api/nyhetsbrev';
// Cloudflare Turnstile (osynligt skydd mot robotar i formulären). Den publika nyckeln; den hemliga ligger i Cloudflare (TURNSTILE_SECRET).
const TURNSTILE_SITEKEY = '0x4AAAAAAG7QYvEGT3kf2heo';
const ts = () => (TURNSTILE_SITEKEY ? `<div class="cf-turnstile" data-sitekey="${TURNSTILE_SITEKEY}" data-appearance="interaction-only" data-size="flexible" data-language="sv"></div>` : '');

/* ---------- Innehåll ---------- */

const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const S = readJson('content/installningar.json');
const PERSONER = readJson('content/medarbetare.json').personer || [];
const sida = (namn) => readJson(`content/sidor/${namn}.json`);

const today = K.fmtDate(K.todayInStockholm());
const NYHETER = fs.readdirSync(path.join(ROOT, 'content/aktuellt'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ ...readJson(`content/aktuellt/${f}`), fil: f }))
  .filter((n) => n.titel && n.datum)
  .map((n) => ({ ...n, slug: slug(n.titel), datum: String(n.datum).slice(0, 10) }))
  .sort((a, b) => b.datum.localeCompare(a.datum));
// Event med anmälan (t.ex. Risen Conference) – egna sidor på /<adress>/
const ANMALAN = fs.existsSync(path.join(ROOT, 'content/anmalan')) ? fs.readdirSync(path.join(ROOT, 'content/anmalan'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson(`content/anmalan/${f}`))
  .filter((e) => /^[a-z0-9-]+$/.test(e.adress || '') && e.datum_fran)
  .map((e) => ({ ...e, datum_fran: String(e.datum_fran).slice(0, 10), datum_till: String(e.datum_till || e.datum_fran).slice(0, 10) })) : [];
const aktiv = (n) => !n.visa_till || String(n.visa_till).slice(0, 10) >= today;

/* ---------- Markdown ---------- */

let marked = null;
try { marked = require('marked').marked; marked.setOptions({ breaks: false, gfm: true }); } catch { /* reservlösning nedan */ }
function md(src = '') {
  if (!src) return '';
  let html;
  if (marked) html = marked.parse(String(src));
  else html = String(src).split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')}</p>`).join('');
  // rubriker från brödtext märks så att de inte får versaler automatiskt; externa länkar får rel=noopener
  html = html.replace(/<h([23])>/g, '<h$1 class="md">');
  return html.replace(/<a href="(https?:\/\/(?!www\.hoglidenkyrkan\.se)[^"]+)"/g, '<a href="$1" rel="noopener"');
}
// Ett första stycke som är helt i fetstil blir ingress (större text)
const withLead = (html) => html.replace(/^<p><strong>([\s\S]*?)<\/strong><\/p>/, '<p class="lead">$1</p>');

/* ---------- Bilder ----------
   Uppladdade bilder (src/static/img/uploads) krymps vid bygget till 800 och 1600 px (WebP).
   Kräver paketet sharp (installeras automatiskt på Cloudflare). Saknas det används originalet. */

let sharp = null;
try { sharp = require('sharp'); } catch { /* utan sharp används originalbilden */ }
const IMG_JOBS = new Map();
function imgSrc(src) {
  if (!src) return null;
  if (/^https?:/.test(src) || !sharp) return { src, srcset: '' };
  const file = path.join(ROOT, 'src/static', src);
  if (!fs.existsSync(file)) { console.warn(`Bild saknas: ${src}`); return { src, srcset: '' }; }
  const base = path.basename(src).replace(/\.[^.]+$/, '');
  const out = (w) => `/img/r/${slug(base)}-${w}.webp`;
  IMG_JOBS.set(file, [800, 1600].map((w) => ({ w, out: path.join(DIST, out(w)) })));
  return { src: out(1600), small: out(800), srcset: `${out(800)} 800w, ${out(1600)} 1600w` };
}
function img(src, alt = '', { cls = '', eager = false, sizes = '100vw', w = 1600, h = 1000 } = {}) {
  const r = imgSrc(src);
  if (!r) return '';
  return `<img${cls ? ` class="${cls}"` : ''} src="${r.src}"${r.srcset ? ` srcset="${r.srcset}" sizes="${sizes}"` : ''} width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>`;
}
async function processImages() {
  for (const [file, outs] of IMG_JOBS) {
    for (const { w, out } of outs) {
      if (fs.existsSync(out)) continue;
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await sharp(file).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toFile(out);
    }
  }
}
const LOGO = '/img/logo.png';
const abs = (u) => (u && u.startsWith('/') ? SITE + u : u);

/* ---------- Gemensam mall ---------- */

const NAV_MAIN = [['/kalender/', 'Kalender'], ['/ny-har/', 'Ny här'], ['/om-oss/', 'Om oss'], ['/ge/', 'Ge en gåva'], ['/kontakt/', 'Kontakt']];
const MENU = [
  ['Besök oss', [['/ny-har/', 'Ny här?'], ['/kalender/', 'Kalender'], ['/aktuellt/', 'Aktuellt'], ['/podcast/', 'Predikningar & podcast'], ['/kontakt/', 'Kontakt']]],
  ['Verksamhet', [...ANMALAN.filter((e) => e.datum_till >= today).map((e) => [`/${e.adress}/`, e.rubrik || e.titel]), ['/alpha/', 'Alpha'], ['/frog/', 'FROG (åk 3–6)'], ['/boost/', 'BOOST (åk 7+)'], ['/forskolan-klippan/', 'Förskolan Klippan'], ['/konferens/', 'Hyra konferenslokal']]],
  ['Tro & stöd', [['/nasta-steg/', 'Ta nästa steg'], ['/samtal/', 'Samtal & stöd'], ['/resurser/', 'Resurser'], ['/ge/', 'Ge en gåva']]],
  ['Om kyrkan', [['/om-oss/', 'Om oss'], ['/om-oss/#medarbetare', 'Medarbetare'], ['/om-oss/#historia', 'Historia'], ['/integritetspolicy/', 'Integritetspolicy']]],
];
const tel = (t) => '+46' + String(t).replace(/\D/g, '').replace(/^0/, '');
const SOC = (yt = true) => `<a href="${S.instagram}" aria-label="Instagram" rel="noopener">${ICON.ig}</a><a href="${S.facebook}" aria-label="Facebook" rel="noopener">${ICON.fb}</a>${yt && S.youtube ? `<a href="${S.youtube}" aria-label="YouTube" rel="noopener">${ICON.yt}</a>` : ''}`;

const orgLd = () => ({
  '@type': 'Church', '@id': `${SITE}/#kyrkan`, name: S.namn, alternateName: 'Pingst Hudiksvall', url: SITE + '/',
  logo: abs(LOGO), email: S.epost, telephone: tel(S.telefon),
  address: { '@type': 'PostalAddress', streetAddress: S.gata, postalCode: S.postnr, addressLocality: S.ort, addressCountry: 'SE' },
  sameAs: [S.instagram, S.facebook, S.youtube].filter(Boolean), foundingDate: '1917',
});

function layout(meta, body, extraLd = []) {
  const url = SITE + meta.path;
  const title = meta.path === '/' || /höglid/i.test(meta.titel) || meta.titel.length > 44 ? meta.titel : `${meta.titel} | ${S.namn}`;
  const crumbs = meta.path === '/' || meta.path === '/404' ? [] : [{ name: 'Start', path: '/' }, ...(meta.parent ? [meta.parent] : []), { name: meta.crumb, path: meta.path }];
  const ld = [orgLd(), ...extraLd];
  if (crumbs.length) ld.push({ '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path })) });
  const cur = (href) => (meta.path === href ? ' aria-current="page"' : '');
  const og = meta.ogImage ? imgSrc(meta.ogImage) : imgSrc('/img/uploads/hero.jpg');
  return `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(meta.beskrivning)}">
${meta.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
<meta property="og:type" content="${meta.ogType || 'website'}">
<meta property="og:locale" content="sv_SE">
<meta property="og:site_name" content="${esc(S.namn)}">
<meta property="og:title" content="${esc(meta.titel)}">
<meta property="og:description" content="${esc(meta.beskrivning)}">
<meta property="og:url" content="${url}">
${og ? `<meta property="og:image" content="${abs(og.src)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0d0d0d">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/bitter.woff" as="font" type="font/woff" crossorigin>
${meta.preload ? `<link rel="preload" as="image" href="${meta.preload.src}"${meta.preload.srcset ? ` imagesrcset="${meta.preload.srcset}" imagesizes="100vw"` : ''} fetchpriority="high">\n` : ''}<link rel="stylesheet" href="/assets/style.css?v=${BUILD_ID}">
${meta.path === '/kalender/' ? '<link rel="alternate" type="text/calendar" title="Höglidenkyrkans kalender" href="/kalender.ics">\n' : ''}<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>
<script defer src="/assets/main.js?v=${BUILD_ID}"></script>${TURNSTILE_SITEKEY ? '\n<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}
</head>
<body>
<a class="skip" href="#innehall">Hoppa till innehållet</a>
<div class="topbar"><div class="wrap">
  <a href="mailto:${S.epost}" class="hide-sm">${ICON.mail.replace('<svg', '<svg style="fill:none;stroke:currentColor"')} ${esc(S.epost)}</a>
  <a href="/nasta-steg/">${ICON.heart} Be / Tacka</a>
  <a href="/kalender/" class="hide-xs">${esc(S.gudstjanst_text)}</a>
  <div class="soc">${SOC(false)}</div>
</div></div>
<header class="site-header"><div class="wrap">
  <a class="logo" href="/" aria-label="${esc(S.namn)} – till startsidan"><img src="${LOGO}" width="80" height="43" alt="${esc(S.namn)}"></a>
  <nav class="main-nav" aria-label="Huvudmeny"><ul>${NAV_MAIN.map(([h, t]) => `<li><a href="${h}"${cur(h)}>${t}</a></li>`).join('')}</ul></nav>
  <button class="menu-btn" aria-expanded="false" aria-controls="meny"><span class="label">Meny</span><span class="bars"></span></button>
</div></header>
<div class="menu" id="meny"><div class="wrap"><div class="cols">
${MENU.map(([h, items]) => `<div><h2>${h}</h2><ul>${items.map(([u, t]) => `<li><a href="${u}"${cur(u)}>${t}</a></li>`).join('')}</ul></div>`).join('\n')}
</div></div></div>
<main id="innehall">
${caps(body)}
</main>
<footer class="site-footer"><div class="wrap">
  <div class="cols">
    <div>
      <h2>${esc(S.namn)}</h2>
      <p>${esc(S.sidfot_text)}</p>
      <address>${esc(S.gata)}, ${esc(S.postnr)} ${esc(S.ort)}<br><a href="mailto:${S.epost}">${esc(S.epost)}</a><br>Swish ${esc(S.swish)} · BG ${esc(S.bankgiro)}</address>
      <div class="soc">${SOC()}</div>
      <img class="flogo" src="${LOGO}" width="86" height="46" alt="" loading="lazy">
    </div>
    <div>
      <h2>Håll dig uppdaterad!</h2>
      <p>${esc(S.nyhetsbrev_text)}</p>
      <form class="news" action="${NEWS_URL}" method="POST"><label class="sr-only" for="nb-mail">E-post</label><input id="nb-mail" type="email" name="email" required placeholder="Din e-postadress" autocomplete="email">${ts()}<button type="submit">Prenumerera</button></form>
    </div>
    <div>
      <h2>Snabblänkar</h2>
      <ul><li><a href="/kalender/">Kalender</a></li><li><a href="/aktuellt/">Aktuellt</a></li><li><a href="/om-oss/">Om oss</a></li><li><a href="/podcast/">Podcast</a></li><li><a href="/forskolan-klippan/">Förskolan Klippan</a></li><li><a href="/konferens/">Konferens & event</a></li><li><a href="https://www.connectfm.se/" rel="noopener">Connect:FM</a></li><li><a href="/kontakt/">Kontakt</a></li></ul>
    </div>
  </div>
  <div class="bottom"><span>© ${new Date().getFullYear()} ${esc(S.namn)} | Pingst Hudiksvall · Org.nr ${esc(S.orgnr)}</span><span class="credit">Sajten är byggd med kärlek av <a href="https://mediasalt.se" rel="noopener">Mediasalt</a></span><a href="/integritetspolicy/">Integritetspolicy</a></div>
</div></footer>
</body>
</html>
`;
}
// Korta rubriker (≤ 22 tecken) får versaler, längre skrivs normalt för läsbarhet
function caps(html) {
  return html.replace(/<h2(?: class="([^"]*)")?([^>]*)>([^<]{1,22})<\/h2>/g, (all, c, rest, txt) =>
    (c && /month|sr-only|md|h-res/.test(c) ? all : `<h2 class="${c ? c + ' ' : ''}caps"${rest}>${txt}</h2>`));
}

/* ---------- Byggstenar ---------- */

function hero(meta, bild, ingress) {
  const crumbs = `<nav class="crumbs" aria-label="Brödsmulor"><a href="/">Start</a>${meta.parent ? ` / <a href="${meta.parent.path}">${esc(meta.parent.name)}</a>` : ''} / <span>${esc(meta.crumb)}</span></nav>`;
  return `<section class="page-hero">${bild ? img(bild, '', { cls: 'bg', eager: true, w: 2000, h: 900 }) : ''}<div class="wrap">${meta.path === '/404' ? '' : crumbs}<h1>${esc(meta.rubrik)}</h1>${ingress ? `<p>${esc(ingress)}</p>` : ''}</div></section>`;
}

const FORM_AMNE = { kontakt: 'Kontakt', samtal: 'Samtal & stöd', nasta: 'Nästa steg', konferens: 'Uthyrning', alpha: 'Alpha-anmälan' };
function form(kind) {
  const select = kind === 'nasta' ? `<label>Vad gäller det?<select name="ämne" required><option value="">Välj ett alternativ</option><option>Jag har börjat tro på Jesus</option><option>Jag vill döpa mig</option><option>Jag vill bli medlem</option><option>Jag vill att någon ber för mig</option><option>Jag vill tacka för ett bönesvar</option><option>Jag vill prata med någon</option><option>Jag vill hjälpa till som volontär</option></select></label>` : '';
  return `<div class="form-wrap"><form class="f" data-ajax action="${FORM_URL}" method="POST">
<input type="hidden" name="_form" value="${kind}">
<label class="hp" aria-hidden="true">Lämna tomt<input type="text" name="_gotcha" tabindex="-1" autocomplete="off"></label>
<div class="row"><label>Förnamn<input name="förnamn" required autocomplete="given-name"></label><label>Efternamn<input name="efternamn" autocomplete="family-name"></label></div>
<div class="row"><label>E-post<input type="email" name="email" required autocomplete="email"></label><label>Telefon <span class="hint">(valfritt)</span><input type="tel" name="telefon" autocomplete="tel"></label></div>
${select}
<label>Meddelande<textarea name="meddelande"${kind === 'samtal' ? ' placeholder="Berätta gärna kort vad du vill prata om, och när det passar dig."' : ''}></textarea></label>
<p class="hint">Dina uppgifter läses bara av ett fåtal personer i kyrkan och delas aldrig vidare. <a href="/integritetspolicy/">Så hanterar vi personuppgifter</a>.</p>
${ts()}
<div><button class="btn solid-dark" type="submit">Skicka</button></div>
</form><p class="form-ok" role="status">Tack! Vi har tagit emot ditt meddelande och hör av oss inom kort.</p></div>`;
}

const btnLink = (text, lank, cls = 'btn solid-dark') => (text && lank ? `<a class="${cls}" href="${esc(lank)}"${/^https?:/.test(lank) ? ' rel="noopener"' : ''}>${esc(text)}${/^https?:/.test(lank) ? ` ${ICON.arrow}` : ''}</a>` : '');
const card = (k) => `<div class="card">${k.rubrik ? `<h3>${esc(k.rubrik)}</h3>` : ''}${md(k.text)}${btnLink(k.knapp_text, k.knapp_lank)}</div>`;
const facts = (list) => (list && list.length ? `<ul class="facts">${list.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '');
const datumText = (d) => { const x = K.parseDate(d); return `${x.getUTCDate()} ${K.MANADER[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };

function newsCards(list, extra = '') {
  return `<div class="news-grid${extra}">${list.map((n) => `<a class="news-card" href="/aktuellt/${n.slug}/">${n.bild ? img(n.bild, '', { w: 800, h: 500, sizes: '(max-width:820px) 100vw, 33vw' }) : ''}<div><time datetime="${n.datum}">${datumText(n.datum)}</time><h3>${esc(n.titel)}</h3>${n.ingress ? `<p>${esc(n.ingress)}</p>` : ''}<span class="more-link">Läs mer ${ICON.arrow}</span></div></a>`).join('')}</div>`;
}

/* ---------- Podd ---------- */
let PODD = [];
async function loadPodd() {
  const p = sida('podcast');
  if (!p.podd_rss) return;
  try {
    const res = await fetch(p.podd_rss, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status);
    PODD = parseRss(await res.text(), Number(p.podd_antal) || 12);
  } catch (e) {
    const cache = path.join(ROOT, 'data/podd-cache.json');
    if (fs.existsSync(cache)) PODD = readJson('data/podd-cache.json').avsnitt || [];
    console.warn(`Podden kunde inte hämtas (${e.message}) – använder sparade avsnitt (${PODD.length})`);
  }
}
const minuter = (l) => { const p = String(l || '').split(':').map(Number); if (!p.length || p.some(isNaN)) return ''; const sek = p.reduce((a, b) => a * 60 + b, 0); return sek ? `${Math.round(sek / 60)} min` : ''; };
function renderPodd(antal) {
  if (!PODD.length) return '';
  return `<ul class="podd" data-api="/api/podd" data-antal="${antal}">${PODD.slice(0, antal).map((a) => `<li class="ep">
<div class="ep-meta">${a.datum ? `<time datetime="${a.datum}">${datumText(a.datum)}</time>` : ''}${minuter(a.langd) ? `<span>${minuter(a.langd)}</span>` : ''}</div>
<h3>${esc(a.titel)}</h3>${a.beskrivning ? `<p>${esc(a.beskrivning)}</p>` : ''}
<audio controls preload="none" src="${esc(a.ljud)}"></audio></li>`).join('')}</ul>`;
}

/* ---------- Sidmallar ---------- */

function mallStandard(p, meta, cal) {
  const left = `${p.fakta_efter_text ? '' : facts(p.fakta)}${withLead(md(p.text))}${p.podd_rss ? renderPodd(Number(p.podd_antal) || 12) : ''}${p.fakta_efter_text ? facts(p.fakta) : ''}${p.knapp_text ? `<p>${btnLink(p.knapp_text, p.knapp_lank)}</p>` : ''}`;
  const kontakt = p.visa_kontaktuppgifter ? `<ul class="list-plain">
<li><b>Adress</b><span><a href="https://maps.google.com/?q=${encodeURIComponent(`${S.gata}, ${S.postnr} ${S.ort}`)}" rel="noopener">${esc(S.gata)}, ${esc(S.postnr)} ${esc(S.ort)}</a></span></li>
<li><b>E-post</b><span><a href="mailto:${S.epost}">${esc(S.epost)}</a></span></li>
<li><b>Telefon</b><span><a href="tel:${tel(S.telefon)}">${esc(S.telefon)}</a></span></li>
<li><b>Gudstjänst</b><span>${esc(S.gudstjanst_text.replace(/^Gudstjänst /, ''))}</span></li>
<li><b>Instagram</b><span><a href="${S.instagram}" rel="noopener">@${esc(S.instagram.split('/').filter(Boolean).pop())}</a></span></li>
<li><b>Facebook</b><span><a href="${S.facebook}" rel="noopener">${esc(S.namn)}</a></span></li>
<li><b>Org.nr</b><span>${esc(S.orgnr)}</span></li></ul>` : '';
  const formHtml = p.formular ? (p.formular_rubrik ? `<div class="card" id="${slug(p.formular_rubrik)}"><h3>${esc(p.formular_rubrik)}</h3>${p.formular_text ? `<p>${esc(p.formular_text)}</p>` : ''}${form(p.formular)}</div>` : form(p.formular)) : '';
  const sideCards = (p.sidokort || []).map(card).join('');
  // Kontaktsidan: uppgifter + kort till vänster, formulär till höger
  const leftAll = p.visa_kontaktuppgifter ? kontakt + left + `<div class="stack">${sideCards}</div>` : `<div class="prose">${left}</div>`;
  const right = p.visa_kontaktuppgifter ? formHtml : `${formHtml}<div class="stack">${sideCards}</div>`;
  const hasRight = p.visa_kontaktuppgifter || formHtml || sideCards;
  let html = hero(meta, p.toppbild, p.ingress);
  html += `<section class="section on-light">${hasRight ? `<div class="wrap grid-2"><div>${leftAll}</div><div>${right}</div></div>` : `<div class="wrap prose">${left}</div>`}`;
  if (p.filer && p.filer.length) html += `<div class="wrap narrow">${p.filer.map((f) => `<div class="resource"><span class="ico">${ICON.dl}</span><div><h2 class="h-res">${esc(f.rubrik)}</h2>${md(f.text)}${f.fil ? `<a class="btn solid-dark" href="${esc(f.fil)}" rel="noopener">${ICON.dl} ${esc(f.knapp_text || 'Ladda ner (PDF)')}</a>` : ''}</div></div>`).join('')}</div>`;
  if (p.galleri && p.galleri.length) html += `<div class="wrap gallery">${p.galleri.map((g) => img(g.bild, g.alt, { w: 800, h: 600, sizes: '(max-width:700px) 50vw, 33vw' })).join('')}</div>`;
  html += '</section>';
  if (p.visa_kommande) html += `<section class="section on-cream"><div class="wrap"><h2>Det här händer härnäst</h2>${K.renderUpcoming(cal.events, 3)}<a class="btn dark" href="/kalender/">Hela kalendern ${ICON.arrow}</a></div></section>`;
  return html;
}

// Årstidsbild: vinter dec–mar, vår apr–maj, sommar jun–aug, höst sep–nov (Hälsingland-anpassat).
const ARSTID = (m) => (m === 12 || m <= 3 ? 'vinter' : m <= 5 ? 'var' : m <= 8 ? 'sommar' : 'host');
function arstidsHero(meta, p) {
  const a = p.arstidsbilder || {};
  const bilder = Object.fromEntries(['vinter', 'var', 'sommar', 'host'].map((k) => [k, a[k] || p.toppbild]).filter(([, v]) => v));
  const nu = bilder[ARSTID(Number(today.slice(5, 7)))] || p.toppbild;
  const data = Object.fromEntries(Object.entries(bilder).map(([k, v]) => { const r = imgSrc(v); return [k, r ? { src: r.src, srcset: r.srcset || '' } : null]; }));
  return hero(meta, nu, p.ingress).replace('<section class="page-hero">', `<section class="page-hero" data-arstid='${esc(JSON.stringify(data))}'>`);
}
function mallKalender(p, meta, cal) {
  return arstidsHero(meta, p) + `<section class="section on-light"><div class="wrap">
<h2 class="sr-only">Varje vecka</h2>${K.renderWeekly(cal.weekly)}
<div class="cal-tools"><div class="chips" role="group" aria-label="Filtrera kalendern">
<button class="chip" data-cat="alla" aria-pressed="true">Alla</button>
<button class="chip" data-cat="gudstjanst" aria-pressed="false">Gudstjänst</button>
<button class="chip" data-cat="barn" aria-pressed="false">Barn</button>
<button class="chip" data-cat="unga" aria-pressed="false">Unga</button>
<button class="chip" data-cat="bon" aria-pressed="false">Bön</button>
<button class="chip" data-cat="ovrigt" aria-pressed="false">Övrigt</button></div>
<div class="subscribe"><a href="webcal://www.hoglidenkyrkan.se/kalender.ics">${ICON.cal} Prenumerera i mobilen</a><a href="/kalender.ics" download>${ICON.dl} Ladda ner (.ics)</a></div></div>
<div class="cal-list">${K.renderCalendar(cal.events)}</div>
${p.text ? `<div class="cal-note">${md(p.text)}</div>` : ''}
</div></section>`;
}

function mallGe(p, meta) {
  const k = (lbl, nr) => `<div class="card"><span class="eyebrow">${lbl}</span><p class="bignum">${esc(nr)}</p><button class="copy" data-copy="${esc(nr.replace(/ /g, lbl === 'Swish' ? '' : ' '))}">Kopiera nummer</button></div>`;
  return hero(meta, p.toppbild, p.ingress) + `<section class="section on-light"><div class="wrap grid-3">${k('Swish', S.swish)}${k('Bankgiro', S.bankgiro)}${k('Plusgiro', S.plusgiro)}</div><div class="wrap prose" style="margin-top:3rem">${md(p.text)}</div></section>`;
}

function mallOmOss(p, meta) {
  return hero(meta, p.toppbild, p.ingress) + `
<section class="section on-cream"><div class="wrap grid-2"><div class="prose">${withLead(md(p.intro))}</div>
<div>${p.folder_pdf ? `<div class="card"><h3>Välkommen till ${esc(S.namn)}</h3><p>Ladda ner foldern och läs om vår vision, vårt uppdrag och vår kultur.</p><a class="btn solid-dark" href="${esc(p.folder_pdf)}" rel="noopener">${ICON.dl} Ladda ner foldern (PDF)</a></div>` : ''}</div></div></section>
<section class="section on-light" id="tro"><div class="wrap"><span class="eyebrow">Vår tro</span><h2>${esc(p.tro_rubrik)}</h2>
<div class="grid-3" style="margin-top:2rem">${(p.tro || []).map((t) => `<article class="card"><h3>${esc(t.rubrik)}</h3>${t.vers ? `<blockquote class="verse">${esc(t.vers)}${t.referens ? `<cite>${esc(t.referens)}</cite>` : ''}</blockquote>` : ''}${md(t.text)}</article>`).join('')}</div></div></section>
<section class="section on-dark" id="varderingar"><div class="wrap"><span class="eyebrow">Kulturvärderingar</span><h2>${esc(p.varderingar_rubrik)}</h2>
<div class="prose" style="max-width:780px">${md(p.varderingar_intro)}</div>
<div class="value-grid">${(p.varderingar || []).map((v) => `<div><h3>${esc(v.rubrik)}</h3>${md(v.text)}</div>`).join('')}</div></div></section>
<section class="section on-cream" id="medarbetare"><div class="wrap"><h2>Våra medarbetare</h2>
<ul class="people">${PERSONER.map((m) => `<li>${m.bild ? img(m.bild, m.namn, { cls: 'avatar', w: 160, h: 160, sizes: '80px' }) : ''}<div><strong>${esc(m.namn)}</strong><span>${esc(m.roll)}</span>${m.epost ? `<a href="mailto:${esc(m.epost)}">${esc(m.epost)}</a>` : ''}${m.telefon ? `<a href="tel:${tel(m.telefon)}">${esc(m.telefon)}</a>` : ''}</div></li>`).join('')}</ul></div></section>
${NYHETER.length ? `<section class="section on-light" id="aktuellt"><div class="wrap"><h2>Aktuellt</h2>${newsCards(NYHETER.slice(0, 3))}<p style="margin-top:1.5rem"><a class="btn dark" href="/aktuellt/">Alla nyheter ${ICON.arrow}</a></p></div></section>` : ''}
<section class="section on-cream" id="historia"><div class="wrap prose">${md(p.historia)}</div></section>`;
}

function utvalt(u) {
  if (!u || !u.visa || !u.rubrik || !u.datum) return '';
  const datum = String(u.datum).slice(0, 10);
  if (datum < today) return '';
  const tid = u.tid || '';
  const start = tid ? K.isoLocal(datum, tid) : `${datum}T00:00:00`;
  const end = u.slut ? K.isoLocal(datum, u.slut) : (tid ? new Date(new Date(start).getTime() + 2 * 3600e3).toISOString() : `${datum}T23:59:00`);
  const plats = PLATSER[u.plats] || { namn: u.plats || '', adress: '' };
  const d = K.parseDate(datum);
  const bg = u.bild && u.bild_som_bakgrund;
  return `<section class="featured ${bg ? 'bg-img' : 'on-moss'}${u.bild && !bg ? ' has-img' : ''}" data-start="${start}" data-end="${end}" data-title="${esc(u.rubrik)}" data-place="${esc(plats.namn + (plats.adress ? ', ' + plats.adress : ''))}" id="utvalt-${slug(u.rubrik)}">
${bg ? img(u.bild, '', { cls: 'f-bg', w: 1920, h: 1080, sizes: '100vw' }) : u.bild ? `<div class="f-img">${img(u.bild, u.rubrik, { w: 1200, h: 900, sizes: '(max-width:820px) 100vw, 45vw' })}</div>` : ''}
<div class="wrap f-body">
<div class="f-date" aria-hidden="true"><span class="d">${d.getUTCDate()}</span><span class="m">${K.MANADER[d.getUTCMonth()].slice(0, 3)}</span>${tid ? `<span class="t">kl ${tid.replace(':', '.')}</span>` : ''}</div>
<div class="f-text"><span class="eyebrow">${esc(u.etikett || 'Välkommen')}</span><h2 class="md">${esc(u.rubrik)}</h2>
<p class="f-when">${K.DAGAR[d.getUTCDay()].replace(/^./, (c) => c.toUpperCase())} ${d.getUTCDate()} ${K.MANADER[d.getUTCMonth()]}${tid ? ` kl ${tid.replace(':', '.')}` : ''}${plats.namn ? ` · ${esc(plats.namn)}` : ''}</p>
${md(u.text)}
<div class="btn-row">${u.knapp_text && u.knapp_lank ? btnLink(u.knapp_text, u.knapp_lank, bg ? 'btn solid-dark' : 'btn solid') : ''}<button class="btn ics" type="button">${ICON.cal} Lägg till i kalendern</button></div></div>
</div></section>`;
}

// Hälsning (t.ex. julhälsning): samma utseende som utvald händelse men utan datum. Byts in automatiskt vid visa_fran
// (svensk tid) – i webbläsaren även om sajten inte har byggts om – och försvinner efter visa_till.
function halsning(h) {
  if (!h || !h.visa || !h.rubrik) return '';
  const till = h.visa_till ? String(h.visa_till).slice(0, 10) : '';
  if (till && till < today) return '';
  const m = String(h.visa_fran || '').match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  const fran = m ? K.isoLocal(m[1], m[2] || '00:00') : '';
  const synlig = !m || m[1] <= today;
  const end = till ? K.isoLocal(K.fmtDate(new Date(K.parseDate(till).getTime() + 864e5)), '00:00') : '';
  const bg = h.bild && h.bild_som_bakgrund;
  return `<section class="featured halsning ${bg ? 'bg-img' : 'on-moss'}${h.bild && !bg ? ' has-img' : ''}" id="halsning"${fran ? ` data-visa-fran="${fran}"` : ''}${end ? ` data-end="${end}"` : ''}${synlig ? '' : ' hidden'}>
${bg ? img(h.bild, '', { cls: 'f-bg', w: 1920, h: 1080, sizes: '100vw' }) : h.bild ? `<div class="f-img">${img(h.bild, h.rubrik, { w: 1200, h: 900, sizes: '(max-width:820px) 100vw, 45vw' })}</div>` : ''}
<div class="wrap f-body">
<div class="f-text"><span class="eyebrow">${esc(h.etikett || 'Hälsning')}</span><h2 class="md">${esc(h.rubrik)}</h2>
${md(h.text)}
${h.knapp_text && h.knapp_lank ? `<div class="btn-row">${btnLink(h.knapp_text, h.knapp_lank, bg ? 'btn solid-dark' : 'btn solid')}</div>` : ''}</div>
</div></section>`;
}

function mallStartsida(p, meta, cal) {
  const puff = p.puff || {};
  const startNews = NYHETER.filter((n) => n.visa_pa_startsidan && aktiv(n)).slice(0, 4);
  return `<section class="hero">${img(p.toppbild, p.toppbild_alt, { cls: 'bg', eager: true, w: 2000, h: 1250 })}<div class="wrap">
<a class="service-pill" href="/kalender/"><span class="dot"></span> ${esc(S.gudstjanst_text)}</a>
<h1>${esc(p.rubrik)}</h1><p class="sub">${esc(p.underrubrik)}</p>
<div class="btn-row">${(p.knappar || []).map((b) => `<a class="btn" href="${esc(b.lank)}">${ICON[b.ikon] || ''} ${esc(b.text)}</a>`).join('')}</div></div></section>
${utvalt(p.utvalt)}
${halsning(p.halsning)}

<section class="section on-cream tagline"><div class="wrap"><h2>${esc(p.tagline)}</h2><p class="lead">${esc(p.intro)}</p>
<div class="btn-row"><a class="btn dark" href="/om-oss/">Läs mer om oss</a><a class="btn dark" href="/ny-har/">Ny här? Planera ditt besök</a></div></div></section>

<section class="section on-light"><div class="wrap"><span class="eyebrow">Kalender</span><h2>${esc(p.kalender_rubrik)}</h2>${K.renderUpcoming(cal.events, 4)}<a class="btn dark" href="/kalender/">Se hela kalendern ${ICON.arrow}</a></div></section>
${startNews.length ? `<section class="section on-cream"><div class="wrap"><span class="eyebrow">Aktuellt</span><h2>Nytt från kyrkan</h2>${newsCards(startNews, startNews.length === 4 ? ' fyra' : '')}</div></section>` : ''}
<section class="split on-dark"><div class="media">${img(puff.bild, puff.bild_alt, { w: 1200, h: 900, sizes: '(max-width:820px) 100vw, 55vw' })}</div>
<div class="body"><span class="eyebrow">${esc(puff.etikett)}</span><h2>${esc(puff.rubrik)}</h2><p>${esc(puff.text)}</p><div>${btnLink(puff.knapp_text, puff.knapp_lank, 'btn')}</div></div></section>

<section class="section on-moss"><div class="wrap" style="text-align:center"><h2>${esc(p.nasta_steg_rubrik)}</h2><p class="lead" style="max-width:640px;margin-inline:auto">${esc(p.nasta_steg_ingress)}</p>
<div class="steps"><a class="step" href="/nasta-steg/">${ICON.cross}<span>Jag har börjat tro på Jesus</span></a><a class="step" href="/ge/">${ICON.gift}<span>Jag vill ge en gåva</span></a><a class="step" href="/samtal/">${ICON.talk}<span>Jag vill prata med någon</span></a></div></div></section>

<section class="tiles" aria-label="Verksamheter">${(p.rutor || []).map((r) => `<a class="tile" href="${esc(r.lank)}"${/^https?:/.test(r.lank) ? ' rel="noopener"' : ''}>${img(r.bild, r.alt, { w: 600, h: 1000, sizes: '(max-width:900px) 50vw, 25vw' })}<span>${esc(r.text)} ›<small>${esc(r.under)}</small></span></a>`).join('')}</section>

<section class="give">
<div class="on-cream"><h2>Ge en gåva</h2><p>${esc(p.gava_text)}</p>
<p class="num">Swish ${esc(S.swish)} <button class="copy" data-copy="${esc(S.swish.replace(/ /g, ''))}">Kopiera</button></p>
<p class="num">BG ${esc(S.bankgiro)} <button class="copy" data-copy="${esc(S.bankgiro)}">Kopiera</button></p>
<p style="margin-top:1.4rem"><a class="btn dark" href="/ge/">Fler sätt att ge</a></p></div>
<div class="on-moss"><h2>Dop</h2><p class="lead">${esc(p.dop_text)}</p><p style="margin-top:1.4rem"><a class="btn" href="/nasta-steg/">Ta ett nästa steg</a></p></div>
</section>`;
}

function mallAktuellt(p, meta) {
  return hero(meta, p.toppbild, p.ingress) + `<section class="section on-light"><div class="wrap">${NYHETER.length ? newsCards(NYHETER) : '<p>Inga nyheter just nu.</p>'}</div></section>`;
}

function mallNyhet(n, meta) {
  return hero(meta, n.bild, '') + `<section class="section on-light"><article class="wrap prose"><p class="eyebrow"><time datetime="${n.datum}">${datumText(n.datum)}</time></p>${n.ingress ? `<p class="lead">${esc(n.ingress)}</p>` : ''}${md(n.text)}<p style="margin-top:2.5rem"><a class="btn dark" href="/aktuellt/">← Alla nyheter</a></p></article></section>`;
}

function datumSpann(f, t) {
  const a = K.parseDate(f), b = K.parseDate(t || f);
  if (f === (t || f)) return datumText(f);
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()}–${b.getUTCDate()} ${K.MANADER[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return `${a.getUTCDate()} ${K.MANADER[a.getUTCMonth()]}–${b.getUTCDate()} ${K.MANADER[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}
const anmalanOppen = (e) => e.anmalan_oppen && (!e.sista_anmalan || today <= String(e.sista_anmalan).slice(0, 10)) && today <= e.datum_fran;
const oppnarTid = (e) => { const m = String(e.anmalan_oppnar || '').match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/); return m ? { datum: m[1], tid: m[2] ? `${m[2]}.${m[3]}` : '' } : null; };
const oppnarText = (e) => { const o = oppnarTid(e); if (!o) return ''; const d = new Date(o.datum + 'T12:00:00Z'); return `${K.DAGAR[d.getUTCDay()].toLowerCase()} ${datumText(o.datum)}${o.tid && o.tid !== '00.00' ? ' kl ' + o.tid : ''}`; };

function anmalanForm(e) {
  const fragor = (e.extra_fragor || []).map((q, i) => {
    const req = q.obligatorisk ? ' required' : '';
    if (q.typ === 'kryssruta') return `<label class="check"><input type="checkbox" name="extra_${i}" value="ja"${req}> ${esc(q.fraga)}</label>`;
    if (q.typ === 'val') return `<label>${esc(q.fraga)}<select name="extra_${i}"${req}><option value="">Välj</option>${(q.alternativ || []).map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`;
    return `<label>${esc(q.fraga)}<input name="extra_${i}"${req}></label>`;
  }).join('');
  const oppen = anmalanOppen(e);
  const form = oppen ? `<div class="form-wrap anmalan" data-event="${esc(e.adress)}"${e.anmalan_oppnar ? ` data-oppnar-text="${esc(oppnarText(e))}"` : ''}>
<p class="platser" aria-live="polite"></p>
<form class="f" data-anmalan action="/api/anmalan/${esc(e.adress)}" method="POST" novalidate>
<label class="hp" aria-hidden="true">Lämna tomt<input type="text" name="_gotcha" tabindex="-1" autocomplete="off"></label>
<label>Namn<input name="namn" required autocomplete="name"></label>
<div class="row"><label>E-post<input type="email" name="epost" required autocomplete="email"></label><label>Telefon<input type="tel" name="telefon" required autocomplete="tel"></label></div>
<label>Församling <span class="hint">(om du tillhör någon)</span><input name="forsamling"></label>
<label>Specialkost / allergier<textarea name="specialkost" rows="3" placeholder="Lämna tomt om du inte har någon"></textarea></label>
${fragor}
<label class="check"><input type="checkbox" name="samtycke" value="ja" required> <span>${esc(e.samtycke_text)}</span></label>
${ts()}
<p class="form-error" role="alert" hidden></p>
<div><button class="btn solid-dark" type="submit">Skicka anmälan</button></div>
</form>
<div class="form-ok" role="status"></div></div>` : `<p class="lead">Anmälan är stängd.</p>`;
  return { form, oppen };
}
const factsList = (e) => `<ul class="list-plain"><li><b>När</b><span>${esc(datumSpann(e.datum_fran, e.datum_till))}</span></li><li><b>Var</b><span>${esc((PLATSER[e.plats] || { namn: e.plats }).namn)}</span></li>${e.pris ? `<li><b>Pris</b><span>${esc(e.pris)}</span></li>` : ''}${e.anmalan_oppnar && oppnarTid(e).datum >= today ? `<li><b>Anmälan öppnar</b><span>${esc(oppnarText(e))}</span></li>` : ''}${e.sista_anmalan ? `<li><b>Sista anmälan</b><span>${esc(datumText(String(e.sista_anmalan).slice(0, 10)))}</span></li>` : ''}</ul>`;

function mallAnmalan(e, meta) {
  if (e.tema === 'ung') return mallUng(e, meta);
  const { form, oppen } = anmalanForm(e);
  return `<section class="page-hero event-hero">${e.toppbild ? img(e.toppbild, '', { cls: 'bg', eager: true, w: 2000, h: 900 }) : ''}<div class="wrap">
<nav class="crumbs" aria-label="Brödsmulor"><a href="/">Start</a> / <span>${esc(meta.crumb)}</span></nav>
<h1>${esc(e.rubrik || e.titel)}</h1><p>${esc(e.underrubrik || datumSpann(e.datum_fran, e.datum_till))}</p>
${oppen ? '<p><a class="btn solid" href="#anmalan">Anmäl dig</a></p>' : ''}</div></section>
<section class="section on-light"><div class="wrap grid-2">
<div class="prose">${facts(e.fakta)}${withLead(md(e.text))}</div>
<div id="anmalan"><div class="card"><h2 class="h-res">Anmälan</h2>
${factsList(e)}
${form}</div></div>
</div></section>`;
}

/* Ungdomlig variant (t.ex. Risen): mörk scen, neongul accent, rullande slagord */
function mallUng(e, meta) {
  const { form, oppen } = anmalanForm(e);
  const ord = (e.slagord || []).map((w) => `<span>${esc(w)}</span><i aria-hidden="true">✦</i>`).join('');
  const sched = (e.schema || []).map((d) => `<div class="u-day"><h3>${esc(d.dag)}</h3><ul>${String(d.rader || '').split('\n').filter(Boolean).map((r) => { const m = r.match(/^(\d{1,2}[.:]\d{2})\s+(.*)$/); return m ? `<li><time>${esc(m[1])}</time>${esc(m[2])}</li>` : `<li>${esc(r)}</li>`; }).join('')}</ul></div>`).join('');
  return `<div class="tema-ung">
<section class="u-hero">${e.toppbild ? img(e.toppbild, '', { cls: 'bg', eager: true, w: 2000, h: 1250 }) : ''}<div class="wrap">
${e.logga ? `<div class="u-logo">${img(e.logga, e.rubrik, { w: 500, h: 500, eager: true, sizes: '(max-width:700px) 46vw, 260px' })}</div>` : ''}
<div class="u-head"><p class="u-kicker">${esc(e.underrubrik || datumSpann(e.datum_fran, e.datum_till))}</p>
<h1>${esc(e.rubrik)}</h1>
<p class="u-count" data-start="${e.datum_fran}" hidden></p>
<div class="btn-row">${oppen ? '<a class="btn u-btn" href="#anmalan">Säkra din plats</a>' : ''}${(e.schema || []).length ? '<a class="btn" href="#schema">Se schemat</a>' : ''}</div></div>
</div></section>
${ord ? `<div class="u-marquee" aria-label="${esc((e.slagord || []).join(', '))}"><div class="u-track">${ord}${ord}</div></div>` : ''}
<section class="section u-intro"><div class="wrap grid-2"><h2 class="md">${esc(e.intro_rubrik || '')}</h2><div class="prose">${facts(e.fakta)}${withLead(md(e.text))}</div></div></section>
${(e.hojdpunkter || []).length ? `<section class="section u-dark"><div class="wrap"><h2 class="md u-h">Det här väntar dig</h2><div class="u-grid">${e.hojdpunkter.map((h) => `<div class="u-card"><h3>${esc(h.rubrik)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div></div></section>` : ''}
${(e.bilder || []).length ? `<section class="u-photos">${e.bilder.map((b) => img(b.bild, b.alt, { w: 1200, h: 900, sizes: '(max-width:820px) 100vw, 34vw' })).join('')}</section>` : ''}
${sched ? `<section class="section u-dark" id="schema"><div class="wrap"><h2 class="md u-h">${esc(e.schema_rubrik || 'Schema')}</h2>${e.schema_info ? `<p class="u-sub">${esc(e.schema_info)}</p>` : ''}<div class="u-sched">${sched}</div></div></section>` : ''}
${e.medverkande_text || (e.medverkande || []).length ? `<section class="section u-dark u-alt"><div class="wrap"><h2 class="md u-h">Medverkande</h2>${(e.medverkande || []).length ? `<div class="u-grid">${e.medverkande.map((m) => `<div class="u-card u-person">${m.bild ? img(m.bild, m.namn, { w: 400, h: 400, sizes: '160px' }) : ''}<h3>${esc(m.namn)}</h3><p>${esc(m.text || '')}</p></div>`).join('')}</div>` : ''}${e.medverkande_text ? `<p class="u-sub">${esc(e.medverkande_text)}</p>` : ''}${e.instagram ? `<p><a class="btn" href="${esc(e.instagram)}" rel="noopener">${ICON.ig} Följ på Instagram</a></p>` : ''}</div></section>` : ''}
<section class="section u-signup" id="anmalan"><div class="wrap grid-2">
<div><h2 class="md u-h">Säkra din plats</h2><p class="u-sub">Max ${esc(e.max_platser || '')} platser – först till kvarn.</p>${factsList(e)}</div>
<div class="card">${form}</div></div></section>
${(e.faq || []).length ? `<section class="section u-dark"><div class="wrap narrow"><h2 class="md u-h">Frågor &amp; svar</h2>${e.faq.map((q) => `<details class="u-faq"><summary>${esc(q.fraga)}</summary>${md(q.svar)}</details>`).join('')}</div></section>` : ''}
</div>`;
}

/* ---------- Sidregister (adresserna styrs här, inte i redigeringsläget) ---------- */

const PAGES = [
  { fil: 'startsida', path: '/', mall: mallStartsida, priority: '1.0' },
  { fil: 'kalender', path: '/kalender/', mall: mallKalender, priority: '0.9' },
  { fil: 'ny-har', path: '/ny-har/', crumb: 'Ny här' },
  { fil: 'om-oss', path: '/om-oss/', mall: mallOmOss },
  { fil: 'aktuellt', path: '/aktuellt/', mall: mallAktuellt },
  { fil: 'samtal', path: '/samtal/', crumb: 'Samtal & stöd' },
  { fil: 'nasta-steg', path: '/nasta-steg/' },
  { fil: 'ge', path: '/ge/', mall: mallGe },
  { fil: 'alpha', path: '/alpha/' },
  { fil: 'frog', path: '/frog/' },
  { fil: 'boost', path: '/boost/' },
  { fil: 'forskolan-klippan', path: '/forskolan-klippan/' },
  { fil: 'konferens', path: '/konferens/', crumb: 'Konferens & event' },
  { fil: 'resurser', path: '/resurser/', crumb: 'Resurser' },
  { fil: 'podcast', path: '/podcast/' },
  { fil: 'kontakt', path: '/kontakt/', crumb: 'Kontakt' },
  { fil: 'integritetspolicy', path: '/integritetspolicy/', priority: '0.3' },
];

async function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.cpSync(path.join(ROOT, 'src/assets'), path.join(DIST, 'assets'), { recursive: true });
  // uppladdade bilder kopieras inte när sharp finns – de ersätts av krympta WebP-versioner (PDF:er kopieras alltid)
  fs.cpSync(path.join(ROOT, 'src/static'), DIST, { recursive: true, filter: (s) => !(sharp && s.includes(path.join('img', 'uploads', '')) && /\.(jpe?g|png|webp|gif|heic)$/i.test(s)) });
  fs.cpSync(path.join(ROOT, 'admin'), path.join(DIST, 'admin'), { recursive: true });

  const cal = K.loadCalendar();
  await loadPodd();
  // anmälningsevent syns också i kalendern
  for (const e of ANMALAN) {
    if (e.datum_till < today) continue;
    const plats = PLATSER[e.plats] || { namn: e.plats || 'Höglidenkyrkan', adress: '' };
    const tid = e.starttid || '10:00';
    cal.events.push({ id: `${e.adress}-${e.datum_fran}`, titel: e.rubrik || e.titel, kategori: KATEGORIER[e.kategori] ? e.kategori : (KATEGORI_ALIAS[e.kategori] || 'unga'), datum: e.datum_fran, tid, slut: '', plats,
      beskrivning: e.beskrivning || '', egenBeskrivning: true, predikan: '', lovsang: '', info: `${datumSpann(e.datum_fran, e.datum_till)}${anmalanOppen(e) ? (e.anmalan_oppnar && oppnarTid(e).datum >= today ? ` · Anmälan öppnar ${datumText(oppnarTid(e).datum).replace(/ \d{4}$/, '')}${oppnarTid(e).tid ? ' kl ' + oppnarTid(e).tid : ''}` : ' · Anmälan öppen') : ''}`,
      lank: `/${e.adress}/`, start: K.isoLocal(e.datum_fran, tid), end: K.isoLocal(e.datum_till, '23:59'), aterkommande: null, installt: false });
  }
  cal.events.sort((a, b) => a.start.localeCompare(b.start));
  const urls = [];
  // Länkar till Connect:FM (sajten och appen) öppnas i ett nytt fönster, så att besökaren också blir kvar på kyrkans sajt.
  const nyttFonster = (html) => html.replace(/<a\b([^>]*\bhref="(?:https?:\/\/(?:www\.)?connectfm\.se|https:\/\/apps\.apple\.com\/[^"]*connect-fm|https:\/\/play\.google\.com\/[^"]*com\.m9c10a43f247f\.app)[^"]*"[^>]*)>/g,
    (m, attrs) => (/\btarget=/.test(attrs) ? m : `<a${attrs.replace(/\s+rel="[^"]*"/, '')} target="_blank" rel="noopener">`));
  const write = (p, html) => { const dir = path.join(DIST, p); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), nyttFonster(html)); };

  for (const def of PAGES) {
    const p = sida(def.fil);
    const meta = { path: def.path, titel: p.titel || p.rubrik, rubrik: p.rubrik || p.titel, beskrivning: p.beskrivning || '', crumb: def.crumb || p.rubrik || p.titel, ogImage: p.toppbild || null };
    if (def.fil === 'startsida') meta.preload = imgSrc(p.toppbild);
    const body = (def.mall || mallStandard)(p, meta, cal);
    const adr = { '@type': 'PostalAddress', streetAddress: S.gata, postalCode: S.postnr, addressLocality: S.ort, addressCountry: 'SE' };
    const extra = def.path === '/kalender/' ? K.eventsJsonLd(cal.events)
      : def.fil === 'forskolan-klippan' ? [{ '@type': 'Preschool', name: 'Förskolan Klippan', url: SITE + def.path, address: adr, parentOrganization: { '@id': `${SITE}/#kyrkan` }, description: p.beskrivning }]
      : def.fil === 'konferens' ? [{ '@type': 'EventVenue', name: 'Högliden Konferens & Event', url: SITE + def.path, address: adr, maximumAttendeeCapacity: 350, description: p.beskrivning,
          amenityFeature: ['Hiss', 'RWC', 'Gratis parkering', 'Dusch', 'Kök och café', 'Ljud, ljus och storbildsskärm'].map((n) => ({ '@type': 'LocationFeatureSpecification', name: n, value: true })) }]
      : [];
    write(def.path, layout(meta, body, extra));
    urls.push({ loc: SITE + def.path, prio: def.priority || '0.7' });
  }

  fs.mkdirSync(path.join(DIST, '_data/anmalan'), { recursive: true });
  for (const e of ANMALAN) {
    const p = `/${e.adress}/`;
    const meta = { path: p, titel: e.titel || e.rubrik, rubrik: e.rubrik, beskrivning: e.beskrivning || '', crumb: e.rubrik || e.titel, ogImage: e.toppbild || null };
    const plats = PLATSER[e.plats] || { namn: e.plats, adress: '' };
    const ld = { '@type': 'Event', name: e.titel || e.rubrik, startDate: K.isoLocal(e.datum_fran, e.starttid || '10:00'), endDate: e.datum_till,
      eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: { '@type': 'Place', name: plats.namn, address: plats.adress }, organizer: { '@id': `${SITE}/#kyrkan` },
      ...(e.max_platser ? { maximumAttendeeCapacity: Number(e.max_platser) } : {}), description: e.beskrivning || '', url: SITE + p };
    write(p, layout(meta, mallAnmalan(e, meta), [ld]));
    urls.push({ loc: SITE + p, prio: '0.8' });
    fs.writeFileSync(path.join(DIST, `_data/anmalan/${e.adress}.json`), JSON.stringify(e));
  }
  fs.writeFileSync(path.join(DIST, '_data/anmalan/index.json'), JSON.stringify(ANMALAN.map((e) => e.adress)));

  for (const n of NYHETER) {
    const p = `/aktuellt/${n.slug}/`;
    const meta = { path: p, titel: n.titel, rubrik: n.titel, beskrivning: n.ingress || n.titel, crumb: n.titel, parent: { name: 'Aktuellt', path: '/aktuellt/' }, ogImage: n.bild || null, ogType: 'article' };
    const ld = { '@type': 'NewsArticle', headline: n.titel, datePublished: n.datum, publisher: { '@id': `${SITE}/#kyrkan` }, ...(n.bild ? { image: abs(imgSrc(n.bild).src) } : {}) };
    write(p, layout(meta, mallNyhet(n, meta), [ld]));
    urls.push({ loc: SITE + p, prio: '0.5' });
  }

  const m404 = { path: '/404', titel: 'Sidan hittades inte', rubrik: 'Sidan finns inte', beskrivning: 'Sidan du letar efter finns inte längre.', crumb: '404', noindex: true };
  fs.writeFileSync(path.join(DIST, '404.html'), layout(m404, hero(m404, '', 'Sidan kan ha flyttats när vi byggde om webbplatsen.') + `<section class="section on-light"><div class="wrap btn-row"><a class="btn dark" href="/">Till startsidan</a><a class="btn dark" href="/kalender/">Kalender</a><a class="btn dark" href="/kontakt/">Kontakt</a></div></section>`));

  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${today}</lastmod><priority>${u.prio}</priority></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${SITE}/sitemap.xml\n`);
  fs.writeFileSync(path.join(DIST, 'kalender.ics'), K.buildIcs(cal.events));
  fs.writeFileSync(path.join(DIST, 'kalender.json'), JSON.stringify(cal.events.map(({ plats, ...e }) => ({ ...e, plats: plats.namn, adress: plats.adress })), null, 1));

  if (sharp) await processImages();
  console.log(`Klart: ${urls.length} sidor, ${cal.events.length} kalenderhändelser, ${IMG_JOBS.size} bilder${sharp ? '' : ' (okrympta – sharp saknas)'} → dist/`);
}

build().catch((e) => { console.error(e); process.exit(1); });
