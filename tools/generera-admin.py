# Skapar admin/config.yml (Decap CMS). Kör: python3 tools/generera-admin.py
# Ändra fälten här – inte direkt i config.yml – så hålls allt konsekvent.
import yaml, os, sys

REPO = os.environ.get('REPO', 'Mediasalt/hoglidenkyrkan-sajt')
OAUTH = os.environ.get('OAUTH_URL', 'https://hoglidenkyrkan-sajt.pages.dev')

def f(name, label, widget='string', required=False, **kw):
    d = {'name': name, 'label': label, 'widget': widget}
    if not required: d['required'] = False
    d.update(kw); return d

DATE = dict(widget='datetime', format='YYYY-MM-DD', date_format='YYYY-MM-DD', time_format=False, picker_utc=True)
MD = dict(widget='markdown', buttons=['bold', 'italic', 'link', 'heading-two', 'heading-three', 'bulleted-list', 'numbered-list', 'quote'], editor_components=[], modes=['rich_text', 'raw'])
TIME = dict(pattern=['^([01]\\d|2[0-3]):[0-5]\\d$', 'Skriv tiden som tt:mm, t.ex. 11:00'])
KAT = [{'label': 'Gudstjänst', 'value': 'gudstjanst'}, {'label': 'Barn', 'value': 'barn'}, {'label': 'Unga', 'value': 'unga'}, {'label': 'Bön', 'value': 'bon'}, {'label': 'Övrigt', 'value': 'ovrigt'}]
PLATS = [{'label': 'Höglidenkyrkan', 'value': 'hoglidenkyrkan'}, {'label': 'Baptistkyrkan', 'value': 'baptistkyrkan'}, {'label': 'Jakobs kyrka', 'value': 'jakobskyrkan'}]

SEO = [
    f('titel', 'Sidtitel (visas i Google och webbläsarfliken)', required=True),
    f('beskrivning', 'Beskrivning för Google (1–2 meningar)', 'text', hint='Kort sammanfattning som visas under länken i sökresultaten.'),
]
def bild(name='toppbild', label='Toppbild'):
    return f(name, label, 'image', choose_url=False, hint='Stora foton går bra – de krymps automatiskt.')

KORT = f('sidokort', 'Rutor i högerspalten', 'list', label_singular='ruta', collapsed=True, summary='{{fields.rubrik}}', fields=[
    f('rubrik', 'Rubrik'), f('text', 'Text', **MD), f('knapp_text', 'Knapptext (valfritt)'), f('knapp_lank', 'Knappens länk (t.ex. /kalender/ eller https://…)')])
GALLERI = f('galleri', 'Bildgalleri', 'list', label_singular='bild', collapsed=True, summary='{{fields.alt}}', fields=[
    bild('bild', 'Bild'), f('alt', 'Bildbeskrivning (för synskadade och Google)')])
FAKTA = f('fakta', 'Faktaetiketter (korta, t.ex. "Åk 3–6")', 'list', allow_add=True)

def standard(extra=None, form=None, flaggor=()):
    fl = SEO + [
        f('rubrik', 'Huvudrubrik (H1)', required=True), bild(), f('ingress', 'Text under rubriken', 'text'),
        FAKTA, f('text', 'Brödtext', **MD, hint='Tips: ett första stycke i fetstil visas som större ingress.'),
        f('knapp_text', 'Knapp under texten – text'), f('knapp_lank', 'Knapp under texten – länk'),
        KORT, GALLERI]
    if form:
        fl += [f('formular_rubrik', 'Rubrik ovanför formuläret (valfritt)'), f('formular_text', 'Text ovanför formuläret (valfritt)', 'text'),
               f('formular', 'Formulär', 'hidden', default=form)]
    # layoutval som styrs av oss, inte av redaktören (dolda men bevaras vid sparning)
    for flag in ('visa_kommande', 'fakta_efter_text', 'visa_kontaktuppgifter'):
        fl.append(f(flag, flag, 'hidden', default=flag in flaggor))
    return fl + (extra or [])

STANDARDSIDOR = [
    ('ny-har', 'Ny här', {'flaggor': ('visa_kommande',)}), ('samtal', 'Samtal & stöd', {'form': 'samtal'}), ('nasta-steg', 'Ta nästa steg', {'form': 'nasta'}),
    ('alpha', 'Alpha', {'form': 'alpha'}), ('frog', 'FROG', {}), ('boost', 'BOOST', {}), ('forskolan-klippan', 'Förskolan Klippan', {}),
    ('konferens', 'Konferens & event', {'form': 'konferens', 'flaggor': ('fakta_efter_text',)}), ('podcast', 'Podcast', {'podd': True}),
    ('kontakt', 'Kontakt', {'form': 'kontakt', 'flaggor': ('visa_kontaktuppgifter',)}),
    ('integritetspolicy', 'Integritetspolicy', {}),
]

pages = [
  {'name': 'startsida', 'label': 'Startsidan', 'file': 'content/sidor/startsida.json', 'fields': SEO + [
    bild(), f('toppbild_alt', 'Toppbildens beskrivning'),
    f('rubrik', 'Stor rubrik', required=True), f('underrubrik', 'Underrubrik'),
    f('knappar', 'Knappar i toppbilden', 'list', max=3, summary='{{fields.text}}', fields=[
        f('text', 'Text'), f('lank', 'Länk'),
        f('ikon', 'Ikon', 'select', options=[{'label': 'Frågetecken', 'value': 'q'}, {'label': 'Kalender', 'value': 'cal'}, {'label': 'Spela', 'value': 'play'}, {'label': 'Hjärta', 'value': 'heart'}, {'label': 'Pil', 'value': 'arrow'}])]),
    f('utvalt', 'Utvald händelse (stor inbjudan under toppbilden)', 'object', collapsed=False,
      hint='Visas på startsidan fram till och med datumet och försvinner sedan av sig själv. Kryssa ur "Visa" för att dölja.', fields=[
        f('visa', 'Visa', 'boolean', default=True), f('etikett', 'Liten etikett (t.ex. Välkommen, Inbjudan)'), f('rubrik', 'Rubrik'),
        f('datum', 'Datum', **DATE), f('tid', 'Starttid (tt:mm)'), f('slut', 'Sluttid (valfritt)'),
        f('plats', 'Plats', 'select', options=PLATS, default='hoglidenkyrkan'), f('text', 'Text', **MD),
        bild('bild', 'Bild (valfritt)'), f('bild_som_bakgrund', 'Använd bilden som bakgrund (passar ljusa bilder med luft till höger)', 'boolean', default=True),
        f('knapp_text', 'Knapptext (valfritt)'), f('knapp_lank', 'Knappens länk (valfritt)')]),
    f('halsning', 'Hälsning (t.ex. julhälsning) – ersätter den utvalda händelsen från en viss tidpunkt', 'object', collapsed=True,
      hint='Byts in automatiskt vid "Visas från" (svensk tid) och försvinner efter "Visas till och med". Kryssa ur "Visa" för att stänga av.', fields=[
        f('visa', 'Visa', 'boolean', default=False),
        f('visa_fran', 'Visas från (datum och tid)', 'datetime', format='YYYY-MM-DDTHH:mm', date_format='YYYY-MM-DD', time_format='HH:mm', picker_utc=True),
        f('visa_till', 'Visas till och med', **DATE),
        f('etikett', 'Liten etikett (t.ex. Julhälsning)'), f('rubrik', 'Rubrik'), f('text', 'Text', **MD),
        bild('bild', 'Bild (valfritt)'), f('bild_som_bakgrund', 'Använd bilden som bakgrund', 'boolean', default=True),
        f('knapp_text', 'Knapptext (valfritt)'), f('knapp_lank', 'Knappens länk (valfritt)')]),
    f('tagline', 'Stor text under toppbilden', 'text'), f('intro', 'Välkomsttext', 'text'),
    f('kalender_rubrik', 'Rubrik för kalenderdelen'),
    f('puff', 'Puff (stor bild + text, t.ex. Alpha)', 'object', collapsed=True, fields=[
        f('etikett', 'Liten etikett'), f('rubrik', 'Rubrik'), f('text', 'Text', 'text'), bild('bild', 'Bild'), f('bild_alt', 'Bildbeskrivning'),
        f('knapp_text', 'Knapptext'), f('knapp_lank', 'Knappens länk')]),
    f('nasta_steg_rubrik', 'Nästa steg – rubrik'), f('nasta_steg_ingress', 'Nästa steg – text'),
    f('rutor', 'Bildrutor (FROG, BOOST …)', 'list', max=4, collapsed=True, summary='{{fields.text}}', fields=[
        f('text', 'Rubrik'), f('under', 'Liten text'), f('lank', 'Länk'), bild('bild', 'Bild'), f('alt', 'Bildbeskrivning')]),
    f('gava_text', 'Ge en gåva – text', 'text'), f('dop_text', 'Dop – text', 'text')]},
  {'name': 'om-oss', 'label': 'Om oss', 'file': 'content/sidor/om-oss.json', 'fields': SEO + [
    f('rubrik', 'Huvudrubrik', required=True), bild(), f('ingress', 'Text under rubriken', 'text'),
    f('intro', 'Inledning', **MD), f('folder_pdf', 'Välkomstfolder (PDF)', 'file', choose_url=True),
    f('tro_rubrik', 'Vår tro – rubrik'),
    f('tro', 'Vår tro – kort', 'list', collapsed=True, summary='{{fields.rubrik}}', fields=[
        f('rubrik', 'Rubrik'), f('vers', 'Bibelvers', 'text'), f('referens', 'Bibelställe'), f('text', 'Text', **MD)]),
    f('varderingar_rubrik', 'Värderingar – rubrik'), f('varderingar_intro', 'Värderingar – inledning', **MD),
    f('varderingar', 'Värderingar', 'list', collapsed=True, summary='{{fields.rubrik}}', fields=[f('rubrik', 'Värdering'), f('text', 'Förklaring', **MD)]),
    f('historia', 'Historia och mission', **MD)]},
  {'name': 'kalender', 'label': 'Kalendersidan (texter)', 'file': 'content/sidor/kalender.json', 'fields': SEO + [
    f('rubrik', 'Huvudrubrik', required=True), bild(), f('ingress', 'Text under rubriken', 'text'), f('text', 'Text under kalendern', **MD),
    f('arstidsbilder', 'Årstidsbilder i toppen (byts automatiskt)', 'object', collapsed=True, hint='Vinter dec–mar, vår apr–maj, sommar jun–aug, höst sep–nov. Tom ruta = toppbilden ovan används.', fields=[
      bild('vinter', 'Vinter'), bild('var', 'Vår'), bild('sommar', 'Sommar'), bild('host', 'Höst')])]},
  {'name': 'ge', 'label': 'Ge en gåva', 'file': 'content/sidor/ge.json', 'fields': SEO + [
    f('rubrik', 'Huvudrubrik', required=True), bild(), f('ingress', 'Text under rubriken', 'text'),
    f('text', 'Text under gåvonumren', **MD, hint='Swish-, bankgiro- och plusgironummer ändras under Inställningar.')]},
  {'name': 'resurser', 'label': 'Resurser', 'file': 'content/sidor/resurser.json', 'fields': standard() + [
    f('filer', 'Nedladdningsbara filer', 'list', collapsed=True, summary='{{fields.rubrik}}', fields=[
        f('rubrik', 'Rubrik'), f('text', 'Beskrivning', **MD), f('fil', 'Fil (PDF)', 'file', choose_url=True), f('knapp_text', 'Knapptext (standard: Ladda ner (PDF))')])]},
  {'name': 'aktuellt-sida', 'label': 'Aktuellt (listsidan)', 'file': 'content/sidor/aktuellt.json', 'fields': SEO + [
    f('rubrik', 'Huvudrubrik', required=True), bild(), f('ingress', 'Text under rubriken', 'text')]},
]
for fil, label, opt in STANDARDSIDOR:
    extra = [f('podd_rss', 'Poddens RSS-flöde'), f('podd_antal', 'Antal avsnitt som visas', 'number', value_type='int', default=12, min=1)] if opt.get('podd') else None
    pages.append({'name': fil, 'label': label, 'file': f'content/sidor/{fil}.json', 'fields': standard(extra, form=opt.get('form'), flaggor=opt.get('flaggor', ()))})

# kalender
serie = [
    f('titel', 'Titel', required=True), f('kategori', 'Kategori', 'select', required=True, options=KAT),
    f('dag', 'Veckodag', 'select', required=True, options=['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']),
    f('tid', 'Starttid (tt:mm)', required=True, **TIME), f('slut', 'Sluttid (valfritt, tt:mm)'),
    f('plats', 'Plats', 'select', required=True, options=PLATS),
    f('beskrivning', 'Beskrivning (gäller alla tillfällen)', 'text'),
    f('manadsinfo', 'Info första tillfället varje månad (t.ex. Nattvard)'),
    f('intervall', 'Hur ofta', 'select', required=True, default=1, options=[{'label': 'Varje vecka', 'value': 1}, {'label': 'Varannan vecka', 'value': 2}]),
    f('fran', 'Första datum', required=True, **DATE), f('till', 'Sista datum (tomt = tills vidare)', **DATE),
    f('andringar', 'Detaljer för enskilda datum (predikan, lovsång, info, inställt …)', 'list', label_singular='datum', collapsed=True,
      hint='Lägg till ett datum och fyll bara i det som gäller just den dagen. Tomma fält = som vanligt.',
      summary='{{fields.datum}} {{fields.predikan}}', fields=[
        f('datum', 'Datum', required=True, **DATE), f('predikan', 'Predikan (vem)'), f('lovsang', 'Lovsång (vem)'),
        f('info', 'Info för just denna dag (t.ex. Nattvard, Barnvälsignelse)'), f('titel', 'Annan titel denna dag'),
        f('tid', 'Annan starttid denna dag (tt:mm)'), f('beskrivning', 'Annan beskrivning denna dag', 'text'),
        f('installt', 'Inställd (visas överstruken)', 'boolean', default=False), f('dolj', 'Dölj helt (t.ex. lov/uppehåll)', 'boolean', default=False)]),
]
handelse = [
    f('titel', 'Titel', required=True), f('kategori', 'Kategori', 'select', required=True, options=KAT),
    f('datum', 'Datum', required=True, **DATE), f('tid', 'Starttid (tt:mm) – lämna tomt om tiden inte är bestämd än', **TIME), f('slut', 'Sluttid (valfritt, tt:mm)'),
    f('plats', 'Plats', 'select', required=True, options=PLATS),
    f('predikan', 'Predikan (vem)'), f('lovsang', 'Lovsång (vem)'), f('info', 'Kort info'),
    f('beskrivning', 'Beskrivning', 'text'), f('lank', 'Länk för mer info (t.ex. /alpha/)'),
    f('installt', 'Inställd', 'boolean', default=False),
]

# Söndagar (data/gudstjanster.json): detaljer för söndagsgudstjänsten datum för datum
sondag = [
    f('datum', 'Söndag (datum)', required=True, **DATE), f('predikan', 'Predikan (vem)'), f('lovsang', 'Lovsång (vem)'),
    f('info', 'Info (t.ex. Nattvard · Ingen KIDS denna söndag)'),
    f('titel', 'Annan titel än ”Gudstjänst” (valfritt)'), f('tid', 'Annan starttid än 11:00 (valfritt, tt:mm)'),
    f('beskrivning', 'Annan beskrivning denna söndag (valfritt)', 'text'),
    f('installt', 'Inställd (visas överstruken)', 'boolean', default=False), f('dolj', 'Ingen gudstjänst – dölj söndagen helt', 'boolean', default=False)]
SONDAG_SUMMARY = "{{fields.datum}}  ·  {{fields.titel | default('Gudstjänst')}}{{fields.tid | ternary(' kl ', '')}}{{fields.tid}}  ·  Predikan: {{fields.predikan | default('–')}}  ·  Lovsång: {{fields.lovsang | default('–')}}{{fields.dolj | ternary('  ·  DOLD', '')}}{{fields.installt | ternary('  ·  INSTÄLLD', '')}}"
HANDELSE_SUMMARY = "{{fields.datum}}  ·  {{fields.tid | default('tid ej klar')}}  ·  {{fields.titel}}{{fields.installt | ternary('  ·  INSTÄLLD', '')}}"

MAILHJALP = 'Du kan använda {fornamn}, {namn}, {event}, {datum}, {pris} och {avboka} (avbokningslänk). **fetstil** och punktlistor med - fungerar.'
anmalan_coll = {'name': 'anmalan', 'label': 'Event med anmälan', 'label_singular': 'event med anmälan', 'folder': 'content/anmalan', 'create': True,
  'extension': 'json', 'format': 'json', 'identifier_field': 'adress', 'slug': '{{slug}}', 'summary': '{{rubrik}} ({{datum_fran}})', 'editor': {'preview': False},
  'description': 'Konferenser och läger där man anmäler sig på sajten, t.ex. Risen Conference. Varje event får en egen sida och syns i kalendern.',
  'fields': [
    f('adress', 'Sidans adress', required=True, pattern=['^[a-z0-9-]+$', 'Bara små bokstäver a–z, siffror och bindestreck'], hint='Blir hoglidenkyrkan.se/<adress>/ – t.ex. risen. Ändra inte när anmälan har öppnat.'),
    *SEO, f('rubrik', 'Stor rubrik', required=True), f('underrubrik', 'Text under rubriken'), bild(),
    f('datum_fran', 'Första dag', required=True, **DATE), f('datum_till', 'Sista dag', **DATE), f('starttid', 'Starttid första dagen (tt:mm)', **TIME),
    f('plats', 'Plats', 'select', options=PLATS, default='hoglidenkyrkan'), f('kategori', 'Kategori i kalendern', 'select', options=KAT, default='unga'),
    f('pris', 'Pris/betalning (visas på sidan och i mejl)'), FAKTA, f('text', 'Text om eventet', **MD),
    f('tema', 'Utseende', 'select', default='standard', options=[{'label': 'Som resten av sajten', 'value': 'standard'}, {'label': 'Ungdomligt (mörk scen, neongul accent)', 'value': 'ung'}]),
    bild('logga', 'Logga (ungdomligt utseende)'), f('instagram', 'Instagram-länk'),
    f('slagord', 'Rullande ord under toppbilden', 'list'), f('intro_rubrik', 'Stor rubrik bredvid texten'),
    f('hojdpunkter', 'Höjdpunkter (rutor)', 'list', collapsed=True, summary='{{fields.rubrik}}', fields=[f('rubrik', 'Rubrik'), f('text', 'Kort text', 'text')]),
    f('bilder', 'Bildrad (tre bilder passar bäst)', 'list', collapsed=True, summary='{{fields.alt}}', fields=[bild('bild', 'Bild'), f('alt', 'Bildbeskrivning')]),
    f('schema_rubrik', 'Schema – rubrik'), f('schema_info', 'Schema – text ovanför'),
    f('schema', 'Schema per dag', 'list', collapsed=True, summary='{{fields.dag}}', fields=[f('dag', 'Dag (t.ex. Fredag)'), f('rader', 'En rad per punkt, t.ex. "18.00 Middag"', 'text')]),
    f('medverkande_text', 'Medverkande – text', 'text'),
    f('medverkande', 'Medverkande', 'list', collapsed=True, summary='{{fields.namn}}', fields=[f('namn', 'Namn'), f('text', 'Kort presentation', 'text'), bild('bild', 'Bild')]),
    f('faq', 'Frågor & svar', 'list', collapsed=True, summary='{{fields.fraga}}', fields=[f('fraga', 'Fråga'), f('svar', 'Svar', **MD)]),
    f('anmalan_oppen', 'Anmälan öppen', 'boolean', default=True), f('anmalan_oppnar', 'Anmälan öppnar automatiskt (datum och tid, lämna tomt = öppen direkt)', 'datetime', required=False, format='YYYY-MM-DDTHH:mm', date_format='YYYY-MM-DD', time_format='HH:mm', picker_utc=True), f('max_platser', 'Max antal deltagare (tomt = obegränsat)', 'number', value_type='int', min=1),
    f('visa_platser_kvar', 'Visa hur många platser som är kvar', 'boolean', default=True), f('sista_anmalan', 'Sista anmälningsdag', **DATE),
    f('vantelista', 'Väntelista när det är fullt', 'boolean', default=True),
    f('extra_fragor', 'Extra frågor i anmälan', 'list', label_singular='fråga', collapsed=True, summary='{{fields.fraga}}',
      hint='Namn, e-post, telefon, församling och specialkost/allergier finns alltid med.', fields=[
        f('fraga', 'Fråga', required=True), f('typ', 'Typ', 'select', default='kryssruta', options=[{'label': 'Kryssruta (ja/nej)', 'value': 'kryssruta'}, {'label': 'Kort textsvar', 'value': 'text'}, {'label': 'Välj ett alternativ', 'value': 'val'}]),
        f('alternativ', 'Alternativ (för "Välj ett alternativ")', 'list'), f('obligatorisk', 'Måste besvaras', 'boolean', default=False)]),
    f('samtycke_text', 'Samtyckestext (måste kryssas i)', 'text', required=True),
    f('radera_efter_dagar', 'Radera anmälningarna så här många dagar efter eventet', 'number', value_type='int', default=30, min=1),
    f('notifiera', 'Skicka kopia av varje anmälan till', default='info@hoglidenkyrkan.se'),
    f('bekraftelse_amne', 'Bekräftelsemejl – ämne', required=True), f('bekraftelse_text', 'Bekräftelsemejl – text', 'text', required=True, hint=MAILHJALP),
    f('vantelista_amne', 'Väntelista – ämne'), f('vantelista_text', 'Väntelista – text', 'text', hint=MAILHJALP),
    f('plats_ledig_amne', 'Plats ledig (flyttad från väntelistan) – ämne'), f('plats_ledig_text', 'Plats ledig – text', 'text', hint=MAILHJALP),
    f('utskick', 'Automatiska utskick före eventet', 'list', label_singular='utskick', collapsed=True, summary='{{fields.dagar_fore}} dagar före – {{fields.amne}}',
      hint='Skickas automatiskt till alla bekräftade deltagare. Den som anmäler sig sent får utskicket direkt.', fields=[
        f('id', 'Kortnamn (unikt, t.ex. paminnelse)', required=True, pattern=['^[a-z0-9-]+$', 'Bara a–z, siffror och bindestreck']),
        f('dagar_fore', 'Antal dagar före första dagen', 'number', value_type='int', min=0, required=True),
        f('amne', 'Ämne', required=True), f('text', 'Text', 'text', required=True, hint=MAILHJALP)]),
  ]}

config = {
  'backend': {'name': 'github', 'repo': REPO, 'branch': 'main', 'base_url': OAUTH, 'auth_endpoint': 'api/auth', 'auth_scope': 'public_repo',
              'commit_messages': {'create': 'Skapa {{collection}} ”{{slug}}”', 'update': 'Uppdatera {{collection}} ”{{slug}}”', 'delete': 'Ta bort {{collection}} ”{{slug}}”', 'uploadMedia': 'Ladda upp ”{{path}}”', 'deleteMedia': 'Ta bort ”{{path}}”'}},
  'locale': 'sv', 'site_url': 'https://www.hoglidenkyrkan.se', 'display_url': 'https://www.hoglidenkyrkan.se',
  'logo_url': '/img/logo.png',
  'media_folder': 'src/static/img/uploads', 'public_folder': '/img/uploads',
  'collections': [
    {'name': 'kalender', 'label': 'Kalender', 'editor': {'preview': False},
     'description': 'Välj vad du vill ändra. Söndagsgudstjänsterna (predikan, lovsång, nattvard …) ligger överst.', 'files': [
      {'name': 'sondagar', 'label': '⛪ Söndagsgudstjänster – predikan, lovsång och info', 'file': 'data/gudstjanster.json', 'format': 'json', 'fields': [
        f('sondagar', 'Söndagar', 'list', label_singular='söndag', collapsed=True, summary=SONDAG_SUMMARY,
          hint='En rad per söndag, i datumordning. Klicka på en söndag för att ändra den. Lägg till kommande söndagar längst ner. Söndagar som inte finns här visas ändå i kalendern som vanlig gudstjänst kl 11.00.',
          fields=sondag)]},
      {'name': 'handelser', 'label': '📅 Enstaka händelser – konserter, möten, kvällar m.m.', 'file': 'data/handelser.json', 'format': 'json', 'fields': [
        f('handelser', 'Händelser', 'list', label_singular='händelse', collapsed=True, summary=HANDELSE_SUMMARY,
          hint='En rad per händelse, i datumordning. Passerade händelser visas inte på sajten och kan tas bort.', fields=handelse)]},
      {'name': 'kalender', 'label': '🔁 Återkommande händelser och visningsperiod', 'file': 'data/kalender.json', 'format': 'json', 'fields': [
        f('visa_till', 'Visa kalendern till och med (tomt = drygt ett halvår framåt)', **DATE),
        f('veckovis', 'Återkommande (varje/varannan vecka)', 'list', label_singular='återkommande händelse', collapsed=True, summary='{{fields.dag}} {{fields.tid}} – {{fields.titel}}', fields=serie)]}]},
    {'name': 'aktuellt', 'label': 'Aktuellt (nyheter)', 'label_singular': 'nyhet', 'folder': 'content/aktuellt', 'create': True,
     'extension': 'json', 'format': 'json', 'slug': '{{year}}-{{month}}-{{day}}-{{slug}}', 'identifier_field': 'titel',
     'summary': '{{datum}} – {{titel}}', 'sortable_fields': ['datum', 'titel'], 'editor': {'preview': False}, 'fields': [
        f('titel', 'Rubrik', required=True), f('datum', 'Datum', required=True, **DATE),
        f('ingress', 'Kort sammanfattning (visas i listor)', 'text'), bild('bild', 'Bild (valfritt)'),
        f('text', 'Text', **MD),
        f('visa_pa_startsidan', 'Visa på startsidan', 'boolean', default=True),
        f('visa_till', 'Visa på startsidan till och med (valfritt)', **DATE)]},
    anmalan_coll,
    {'name': 'sidor', 'label': 'Sidor', 'editor': {'preview': False}, 'files': [dict(p, format='json') for p in pages]},
    {'name': 'medarbetare', 'label': 'Medarbetare', 'editor': {'preview': False}, 'files': [
      {'name': 'medarbetare', 'label': 'Medarbetare', 'file': 'content/medarbetare.json', 'format': 'json', 'fields': [
        f('personer', 'Personer', 'list', label_singular='person', collapsed=True, summary='{{fields.namn}} – {{fields.roll}}', fields=[
          f('namn', 'Namn', required=True), f('roll', 'Roll'), f('epost', 'E-post'), f('telefon', 'Telefon'), bild('bild', 'Porträtt (valfritt)')])]}]},
    {'name': 'installningar', 'label': 'Inställningar', 'editor': {'preview': False}, 'files': [
      {'name': 'installningar', 'label': 'Kontaktuppgifter, gåvonummer m.m.', 'file': 'content/installningar.json', 'format': 'json', 'fields': [
        f('namn', 'Kyrkans namn', required=True), f('gudstjanst_text', 'Gudstjänsttid (visas i toppen av alla sidor)'),
        f('epost', 'E-post'), f('telefon', 'Telefon'), f('gata', 'Gatuadress'), f('postnr', 'Postnummer'), f('ort', 'Ort'),
        f('swish', 'Swish'), f('bankgiro', 'Bankgiro'), f('plusgiro', 'Plusgiro'), f('orgnr', 'Organisationsnummer'),
        f('instagram', 'Instagram (länk)'), f('facebook', 'Facebook (länk)'), f('youtube', 'YouTube (länk)'),
        f('sidfot_text', 'Text i sidfoten', 'text'), f('nyhetsbrev_text', 'Text vid nyhetsbrevet', 'text')]}]},
  ],
}
out = '# Skapas av tools/generera-admin.py – ändra där, inte här.\n' + yaml.safe_dump(config, allow_unicode=True, sort_keys=False, width=200)
open(os.path.join(os.path.dirname(__file__), '..', 'admin', 'config.yml'), 'w').write(out)
print('admin/config.yml skriven,', len(out), 'tecken')
