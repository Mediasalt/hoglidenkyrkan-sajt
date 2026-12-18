# Höglidenkyrkan – webbplats

Statisk sajt som byggs på Cloudflare Pages. Byggd av Mediasalt.

- **Build command:** `npm run build` · **Output directory:** `dist` · Node 20+
- Innehållet redigeras på **/admin** (Decap CMS). Varje "Publicera" blir en commit här → Cloudflare bygger om sajten (ca 1 min).

## Mappar

| Mapp/fil | Innehåll | Vem ändrar |
|---|---|---|
| `data/kalender.json` | Kalendern (veckovisa serier, enstaka händelser, predikan/lovsång per datum) | Administratören via /admin |
| `content/sidor/*.json` | Texter, bilder och rutor på varje sida | Administratören via /admin |
| `content/aktuellt/*.json` | Nyheter (blir egna sidor under /aktuellt/) | Administratören via /admin |
| `content/medarbetare.json` | Medarbetare | Administratören via /admin |
| `content/installningar.json` | Kontaktuppgifter, gåvonummer, gudstjänsttid | Administratören via /admin |
| `src/static/img/uploads/` | Uppladdade bilder och PDF:er (krymps automatiskt vid bygget) | Administratören via /admin |
| `build.js`, `lib/`, `src/assets/` | Mallar, design, kalenderlogik | Mediasalt |
| `admin/config.yml` | Formulären i /admin – **skapas av** `tools/generera-admin.py` | Mediasalt |
| `src/static/_redirects` | 301 från gamla Wix-adresser | Mediasalt |

> **Viktigt för utvecklare:** administratören ändrar filer i `content/` och `data/` direkt i GitHub.
> Utgå alltid från senaste versionen i repot – ladda aldrig upp gamla kopior av de mapparna.

## Formulär, anmälningar och utskick (functions/ + server/)
Sajtens formulär och eventanmälningar hanteras av Cloudflare Pages Functions:
- `/api/kontakt` – alla formulär → mejl till `NOTIFY_TO` (svara-till = avsändaren)
- `/api/nyhetsbrev` – läggs direkt i Brevo-listan `BREVO_LIST_ID` (nyhetsbreven skrivs och skickas i Brevo); utan Brevo sparas i D1
- `/api/anmalan/<event>` – anmälan med platstak, väntelista och bekräftelsemejl
- `/api/avboka?t=…` – avbokningslänk i mejlen; första på väntelistan flyttas upp automatiskt
- `/api/export/<event>` – deltagarlista som CSV (Excel). Skydda med Cloudflare Access.
- `/api/utskick` – anropas dagligen av `workers/cron` (påminnelse, packlista; raderar uppgifter X dagar efter eventet)

Engångsinställning: skapa D1-databasen `hoglidenkyrkan`, sätt dess id i `wrangler.toml`, kör `migrations/0001_init.sql`,
lägg in hemligheterna `MAIL_API_KEY`, `CRON_SECRET`, `EXPORT_KEY` i Pages-projektet, verifiera avsändardomänen hos e-posttjänsten (SPF/DKIM)
och driftsätt `workers/cron` med samma `CRON_SECRET`. Test lokalt: `node tools/test-api.mjs`.

## Lokalt
```
npm install
npm run build                                          # riktig kalender
node preview.js                                        # kopia med relativa länkar i dist-preview/
python3 tools/generera-admin.py                        # efter ändring av fälten i /admin
```

## Inloggning till /admin (engångsinställning)
1. GitHub → Settings → Developer settings → OAuth Apps → ny app. Callback-URL: `https://<oauth-worker>/callback`.
2. Driftsätt en Decap-OAuth-proxy som Cloudflare Worker i samma Cloudflare-konto, med appens Client ID/Secret som hemligheter.
3. Sätt `OAUTH_URL` och kör `python3 tools/generera-admin.py` (eller ändra `base_url` i `admin/config.yml`).
4. Bjud in administratören som medarbetare (Write) i det här repot.

## Att göra före lansering
- [ ] E-posttjänst (Brevo/Resend) + D1 + cron-worker (se ovan)
- [ ] OAuth-proxy för /admin (se ovan)
- [ ] PDF:er från Wix (`/_files/ugd/...`) → ladda upp via /admin och byt länkarna
- [ ] Podcast: flytta från Wix Podcasts, lägg in länkar på /podcast/
- [ ] Bloggen: flytta inlägg som ska vara kvar till Aktuellt
- [ ] Vårterminens FROG, BOOST och Alpha i kalendern
- [ ] Logga i vektorformat (SVG)
- [ ] DNS: hoglidenkyrkan.se (Crossnet) → Cloudflare. **Flytta med MX-poster för e-post!**
- [ ] Google Search Console: verifiera domänen och skicka in `sitemap.xml`
- [ ] Veckovis Deploy hook i Cloudflare så att kalenderns fönster rullar framåt
