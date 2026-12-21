/* Höglidenkyrkan – liten JS-fil (inga ramverk). Sidan fungerar även utan JS. */
(function () {
  var d = document, root = d.documentElement;

  /* Meny */
  var btn = d.querySelector('.menu-btn');
  if (btn) {
    btn.addEventListener('click', function () {
      var open = root.classList.toggle('menu-open');
      btn.setAttribute('aria-expanded', open);
      btn.querySelector('.label').textContent = open ? 'Stäng' : 'Meny';
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && root.classList.contains('menu-open')) btn.click();
    });
  }

  /* Kopiera Swish/BG */
  d.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy).then(function () {
        var t = b.textContent; b.textContent = 'Kopierat!';
        setTimeout(function () { b.textContent = t; }, 1600);
      });
    });
  });

  /* Hälsning (t.ex. julhälsning) som byts in vid en viss tidpunkt – ersätter den utvalda händelsen */
  d.querySelectorAll('[data-visa-fran]').forEach(function (h) {
    var fran = Date.parse(h.dataset.visaFran);
    function visa() { h.hidden = false; d.querySelectorAll('.featured:not(.halsning)').forEach(function (u) { u.remove(); }); }
    if (Date.now() >= fran) visa();
    else if (fran - Date.now() < 864e5) setTimeout(visa, fran - Date.now());
  });

  /* Kalender: dölj passerade händelser, markera "pågår nu" */
  var now = Date.now();
  d.querySelectorAll('[data-end]').forEach(function (el) {
    var start = Date.parse(el.dataset.start), end = Date.parse(el.dataset.end);
    if (end < now) { el.remove(); return; }
    if (start <= now && !el.classList.contains('is-cancelled')) {
      var h = el.querySelector('h3, strong');
      if (h) h.insertAdjacentHTML('beforeend', ' <span class="badge now">Pågår nu</span>');
    }
  });
  // ta bort tomma månadsrubriker och begränsa startsidans lista
  d.querySelectorAll('.events').forEach(function (ul) {
    if (!ul.children.length) { var m = ul.previousElementSibling; if (m && m.classList.contains('month')) m.remove(); ul.remove(); }
  });
  d.querySelectorAll('.upcoming[data-limit]').forEach(function (ul) {
    var n = +ul.dataset.limit; [].slice.call(ul.children, n).forEach(function (li) { li.remove(); });
  });

  /* Kalender: visa fler */
  var calList = d.querySelector('.cal-list');
  var moreBtn = d.querySelector('.show-more');
  if (moreBtn) moreBtn.addEventListener('click', function () { calList.classList.add('show-all'); });
  // om "dolda" poster blivit få efter att passerade tagits bort: visa allt
  if (calList && calList.querySelectorAll('.event:not(.more)').length < 6) calList.classList.add('show-all');

  /* Podd: hämta senaste avsnitten (så att nya avsnitt syns direkt) */
  var podd = d.querySelector('.podd[data-api]');
  if (podd && window.fetch && !window.HK_PREVIEW) {
    fetch(podd.dataset.api).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.avsnitt || !j.avsnitt.length) return;
      var first = podd.querySelector('h3');
      if (first && first.textContent === j.avsnitt[0].titel) return; // redan aktuell
      var M = ['januari','februari','mars','april','maj','juni','juli','augusti','september','oktober','november','december'];
      var e = function (s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
      podd.innerHTML = j.avsnitt.slice(0, +podd.dataset.antal || 12).map(function (a) {
        var dt = a.datum ? new Date(a.datum + 'T12:00:00') : null;
        var p = String(a.langd || '').split(':').map(Number), sek = p.reduce(function (x, y) { return x * 60 + y; }, 0);
        return '<li class="ep"><div class="ep-meta">' + (dt ? '<time>' + dt.getDate() + ' ' + M[dt.getMonth()] + ' ' + dt.getFullYear() + '</time>' : '') + (sek ? '<span>' + Math.round(sek / 60) + ' min</span>' : '') +
          '</div><h3>' + e(a.titel) + '</h3>' + (a.beskrivning ? '<p>' + e(a.beskrivning) + '</p>' : '') + '<audio controls preload="none" src="' + e(a.ljud) + '"></audio></li>';
      }).join('');
    }).catch(function () {});
  }

  /* Nedräkning (Risen m.fl.) */
  d.querySelectorAll('.u-count[data-start]').forEach(function (el) {
    var days = Math.ceil((Date.parse(el.dataset.start + 'T00:00:00') - Date.now()) / 864e5);
    if (days > 1) { el.innerHTML = '<b>' + days + '</b> dagar kvar'; el.hidden = false; }
    else if (days === 1) { el.innerHTML = '<b>I morgon</b> kör vi!'; el.hidden = false; }
  });

  /* Kalender: filter */
  var chips = d.querySelectorAll('.chip[data-cat]');
  function applyFilter(cat) {
    chips.forEach(function (c) { c.setAttribute('aria-pressed', c.dataset.cat === cat); });
    var shown = 0;
    d.querySelectorAll('.event').forEach(function (ev) {
      var ok = cat === 'alla' || ev.dataset.cat === cat;
      ev.hidden = !ok; if (ok) shown++;
    });
    d.querySelectorAll('.month').forEach(function (m) {
      var list = m.nextElementSibling;
      m.hidden = list && ![].some.call(list.children, function (li) { return !li.hidden; });
    });
    if (calList) calList.classList.toggle('filtered', cat !== 'alla');
    var empty = d.querySelector('.cal-empty'); if (empty) empty.style.display = shown ? 'none' : 'block';
  }
  chips.forEach(function (c) {
    c.addEventListener('click', function () {
      applyFilter(c.dataset.cat);
      history.replaceState(null, '', c.dataset.cat === 'alla' ? location.pathname : '#' + c.dataset.cat);
    });
  });
  if (chips.length && location.hash) {
    var h = location.hash.slice(1);
    if (d.querySelector('.chip[data-cat="' + h + '"]')) applyFilter(h);
  }

  /* Kalender: lägg till enskild händelse i egen kalender (.ics) */
  function icsDate(iso) { return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function esc(s) { return (s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n'); }
  d.querySelectorAll('.ics').forEach(function (b) {
    b.addEventListener('click', function () {
      var ev = b.closest('[data-start]');
      var body = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hoglidenkyrkan//Kalender//SV', 'BEGIN:VEVENT',
        'UID:' + (ev.id || 'utvalt') + '@hoglidenkyrkan.se', 'DTSTAMP:' + icsDate(new Date().toISOString()),
        ev.dataset.datum ? 'DTSTART;VALUE=DATE:' + ev.dataset.datum.replace(/-/g, '') : 'DTSTART:' + icsDate(ev.dataset.start),
        ev.dataset.datum ? 'DTEND;VALUE=DATE:' + new Date(Date.parse(ev.dataset.datum + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10).replace(/-/g, '') : 'DTEND:' + icsDate(ev.dataset.end),
        'SUMMARY:' + esc(ev.dataset.title), 'LOCATION:' + esc(ev.dataset.place),
        'URL:https://www.hoglidenkyrkan.se/kalender/#' + ev.id, 'END:VEVENT', 'END:VCALENDAR'
      ].join('\r\n');
      var a = d.createElement('a');
      a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
      a.download = ev.id + '.ics'; d.body.appendChild(a); a.click(); a.remove();
    });
  });

  /* Formulär – skickas till sajtens formulärtjänst utan sidbyte */
  var PREVIEW = !!window.HK_PREVIEW; // förhandsvisning: inget skickas
  function resetTs(f) { var w = f.querySelector('.cf-turnstile'); if (w && window.turnstile) try { window.turnstile.reset(w); } catch (e) {} }
  function post(f) {
    if (PREVIEW) return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ status: 'bekraftad', ok: true }); } });
    return fetch(f.action, { method: 'POST', body: new FormData(f), headers: { Accept: 'application/json' } });
  }
  d.querySelectorAll('form.f[data-ajax], form.news').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (!window.fetch) return;
      e.preventDefault();
      var s = f.querySelector('[type=submit]'); if (s) { s.disabled = true; s.dataset.t = s.textContent; s.textContent = 'Skickar…'; }
      post(f).then(function (r) { if (!r.ok) throw 0; (f.closest('.form-wrap') || f).classList.add('sent'); if (f.classList.contains('news')) f.innerHTML = '<p>Tack! Du är nu anmäld till nyhetsbrevet.</p>'; })
        .catch(function () { resetTs(f); alert('Något gick fel. Ladda om sidan och försök igen, eller mejla oss på info@hoglidenkyrkan.se'); })
        .finally(function () { if (s) { s.disabled = false; s.textContent = s.dataset.t; } });
    });
  });

  /* Årstidsbild i toppen (kalendern): byter efter aktuell månad */
  d.querySelectorAll('[data-arstid]').forEach(function (h) {
    try {
      var b = JSON.parse(h.getAttribute('data-arstid')), m = new Date().getMonth() + 1;
      var k = (m === 12 || m <= 3) ? 'vinter' : m <= 5 ? 'var' : m <= 8 ? 'sommar' : 'host';
      var im = h.querySelector('img.bg'), x = b[k];
      if (im && x && im.getAttribute('src') !== x.src) { if (x.srcset) im.srcset = x.srcset; im.src = x.src; }
    } catch (e) {}
  });

  /* Anmälan till event */
  d.querySelectorAll('.anmalan[data-event]').forEach(function (wrap) {
    var f = wrap.querySelector('form'), info = wrap.querySelector('.platser'), err = wrap.querySelector('.form-error'), ok = wrap.querySelector('.form-ok');
    var st = PREVIEW ? Promise.resolve({ oppen: true, max: 100, kvar: 63, fullt: false, vantelista: true })
      : fetch(f.action, { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
    st.then(function (x) {
      if (!x.oppen && x.oppnar) {
        var txt = wrap.getAttribute('data-oppnar-text') || x.oppnar.replace('T', ' kl ');
        f.hidden = true; info.textContent = 'Anmälan öppnar ' + txt + '.'; info.classList.add('snart');
        // Kolla varje minut om anmälan har öppnat, så sidan öppnar sig själv utan att besökaren laddar om.
        if (!PREVIEW) var t = setInterval(function () {
          fetch(f.action, { headers: { Accept: 'application/json' }, cache: 'no-store' }).then(function (r) { return r.json(); })
            .then(function (y) { if (y.oppen) { clearInterval(t); location.reload(); } }).catch(function () {});
        }, 60000);
        return;
      }
      if (!x.oppen) { wrap.innerHTML = '<p class="lead">Anmälan är stängd.</p>'; return; }
      if (x.fullt) { info.textContent = x.vantelista ? 'Fullbokat – du kan anmäla dig till väntelistan.' : 'Fullbokat.'; info.classList.add('full'); if (!x.vantelista) f.hidden = true; }
      else if (x.kvar !== null && x.kvar <= 30) info.textContent = x.kvar + ' av ' + x.max + ' platser kvar';
    }).catch(function () {});
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      err.hidden = true;
      f.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
      var bad = [].filter.call(f.querySelectorAll('[required]'), function (el) { return el.type === 'checkbox' ? !el.checked : !el.value.trim() || !el.checkValidity(); });
      if (bad.length) { bad.forEach(function (el) { el.setAttribute('aria-invalid', 'true'); }); err.textContent = 'Fyll i de markerade fälten.'; err.hidden = false; bad[0].focus(); return; }
      var s = f.querySelector('[type=submit]'); s.disabled = true; s.textContent = 'Skickar…';
      post(f).then(function (r) { return r.json().then(function (j) { return { r: r, j: j }; }); })
        .then(function (x) {
          if (!x.r.ok) {
            (x.j.falt || []).forEach(function (n) { var el = f.elements[n]; if (el) el.setAttribute('aria-invalid', 'true'); });
            resetTs(f); err.textContent = x.j.fel || 'Något gick fel. Försök igen.'; err.hidden = false; return;
          }
          var namn = (f.elements.namn.value || '').split(' ')[0];
          ok.innerHTML = x.j.status === 'vantelista'
            ? '<strong>Du står på väntelistan, ' + namn.replace(/</g, '') + '.</strong> Vi mejlar dig om en plats blir ledig.'
            : '<strong>Tack ' + namn.replace(/</g, '') + ', du är anmäld!</strong> En bekräftelse är på väg till din e-post. Vill du anmäla fler? Ladda om sidan.';
          wrap.classList.add('sent'); f.hidden = true; info.hidden = true;
          ok.scrollIntoView({ block: 'center', behavior: 'smooth' });
        })
        .catch(function () { err.textContent = 'Något gick fel. Mejla oss gärna på info@hoglidenkyrkan.se'; err.hidden = false; })
        .finally(function () { s.disabled = false; s.textContent = 'Skicka anmälan'; });
    });
  });
})();
