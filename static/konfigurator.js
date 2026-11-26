// Marles Konfigurator v1.0
window.MarlesKonfigurator = (function() {
  'use strict';

  // Stanje (sessionStorage za persistence)
  var STORAGE_KEY = 'marles_konf_state';

  function getState() {
    try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch(e) { return null; }
  }
  function setState(s) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }
  function clearState() { sessionStorage.removeItem(STORAGE_KEY); }

  var API_BASE = 'https://marles-hise.up.railway.app';

  var KORAKI_JS = {
    1: { vprasanje: 'Kaj gradite?', moznosti: ['Družinska hiša', 'Manjša hiša ali nadomestna gradnja', 'Individualna hiša po meri', 'Poslovni ali turistični objekt'] },
    2: { vprasanje: 'Koliko spalnic?', moznosti: ['1–2 spalnici', '3 spalnice', '4 ali več spalnic'] },
    3: { vprasanje: 'Kakšna velikost?', moznosti: ['Do 90 m²', '90–130 m²', '130–180 m²', '180+ m²'] },
    4: { vprasanje: 'Kakšna streha?', moznosti: ['Dvokapnica', 'Enokapnica ali ravna', 'Vseeno'] },
    5: { vprasanje: 'Posebne želje?', moznosti: ['Velika dnevna z odprto kuhinjo', 'Dodatna soba / pisarna', 'Pritličje brez stopnic', 'Garaža ali nadstrešek', 'Terasa ali atrij', 'Dve kopalnici', 'Možnost širitve'], multi: true },
    6: { vprasanje: 'Do kam naj Marles gradi?', moznosti: ['Montaža elementov', 'Zunaj dokončan objekt', 'Delni ključ', 'Ključ v roke', 'Še ne vem'],
         opisi: { 'Montaža elementov': 'Samo strukturni elementi; fasada, streha in okna niso vključeni.', 'Zunaj dokončan objekt': 'Streha, fasada, okna in zunanja vrata.', 'Delni ključ': 'Zunaj dokončano + instalacije + kopalnice in tlaki.', 'Ključ v roke': 'Vse do vselitve: tlaki, ploščice, sanitarije, barvanje, notranja vrata.', 'Še ne vem': 'Svetovalec bo razložil prednosti vsakega paketa.' }
    },
    7: { vprasanje: 'Kje ste s projektom?', moznosti: ['Imam parcelo', 'Parcela + lokacijska informacija', 'Parcela + gradbeno dovoljenje', 'Še iščem parcelo', 'Samo zbiram informacije'] }
  };

  var selectedMulti = new Set();
  var currentState = null;

  // CSS styles
  var CSS = [
    /* Mobilni overlay (pod 900px) */
    '#mrl-konf-overlay {',
    '  position: fixed; inset: 0; z-index: 10000000;',
    '  background: rgba(0,0,0,0.6);',
    '  display: flex; align-items: center; justify-content: center;',
    '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
    '}',
    '#mrl-konf-panel {',
    '  background: #fff; border-radius: 16px;',
    '  max-width: 560px; width: 92%; max-height: 90vh;',
    '  overflow-y: auto; padding: 32px 28px;',
    '  box-shadow: 0 20px 60px rgba(0,0,0,0.3);',
    '  position: relative;',
    '}',
    /* Desktop side-panel (900px+): brez backdropa, plava levo od chat widgeta */
    '@media (min-width: 900px) {',
    '  #mrl-konf-overlay {',
    '    background: transparent !important;',
    '    inset: auto !important;',
    '    bottom: 20px !important;',
    '    right: 420px !important;',
    '    width: 400px !important;',
    '    height: auto !important;',
    '    display: block !important;',
    '    align-items: unset !important;',
    '    justify-content: unset !important;',
    '    pointer-events: none;',
    '  }',
    '  #mrl-konf-panel {',
    '    max-width: 100% !important;',
    '    width: 100% !important;',
    '    max-height: 85vh !important;',
    '    pointer-events: all;',
    '    animation: mrlSlideIn 0.2s ease;',
    '  }',
    '}',
    '@keyframes mrlSlideIn {',
    '  from { opacity: 0; transform: translateY(12px); }',
    '  to   { opacity: 1; transform: translateY(0); }',
    '}',
    '#mrl-konf-close {',
    '  position: absolute; top: 16px; right: 16px;',
    '  background: none; border: none; cursor: pointer;',
    '  font-size: 24px; color: #666; padding: 4px 8px;',
    '  border-radius: 4px; line-height: 1;',
    '}',
    '#mrl-konf-close:hover { background: #f0f0f0; }',
    '.mrl-konf-progress { display: flex; gap: 6px; margin-bottom: 24px; }',
    '.mrl-konf-step-dot {',
    '  flex: 1; height: 4px; border-radius: 2px; background: #e0e0e0;',
    '  transition: background 0.3s;',
    '}',
    '.mrl-konf-step-dot.active { background: #F7941D; }',
    '.mrl-konf-step-dot.done { background: #d97d0e; }',
    '.mrl-konf-title { font-size: 20px; font-weight: 700; color: #1a1a1a; margin-bottom: 8px; }',
    '.mrl-konf-subtitle { font-size: 14px; color: #666; margin-bottom: 20px; }',
    '.mrl-konf-btn-grid { display: flex; flex-direction: column; gap: 10px; }',
    '.mrl-konf-btn {',
    '  padding: 16px 20px; border: 2px solid #e0e0e0; border-radius: 10px;',
    '  background: #fff; cursor: pointer; text-align: left;',
    '  font-size: 15px; font-weight: 500; color: #1a1a1a;',
    '  transition: all 0.15s; min-height: 64px; line-height: 1.3;',
    '}',
    '.mrl-konf-btn:hover { border-color: #F7941D; background: #fff9f4; }',
    '.mrl-konf-btn.selected { border-color: #F7941D; background: #FFF3E6; }',
    '.mrl-konf-btn-opis { font-size: 12px; color: #888; margin-top: 4px; font-weight: 400; }',
    '.mrl-konf-nav { display: flex; gap: 10px; margin-top: 20px; }',
    '.mrl-konf-nav-btn {',
    '  flex: 1; padding: 14px; border-radius: 8px; border: none;',
    '  cursor: pointer; font-size: 15px; font-weight: 600;',
    '}',
    '.mrl-konf-back { background: #f0f0f0; color: #333; }',
    '.mrl-konf-next { background: #F7941D; color: #fff; }',
    '.mrl-konf-next:disabled { opacity: 0.4; cursor: not-allowed; }',
    '.mrl-konf-izbira { font-size: 13px; color: #888; margin-top: 16px; }',
    '.mrl-konf-izbira span { color: #F7941D; font-weight: 600; }',
    '.mrl-rezultat-naslov { font-size: 18px; font-weight: 700; margin-bottom: 6px; }',
    '.mrl-rezultat-sub { font-size: 14px; color: #666; margin-bottom: 20px; }',
    '.mrl-kartica {',
    '  border: 1px solid #e0e0e0; border-radius: 12px;',
    '  padding: 16px; margin-bottom: 12px;',
    '}',
    '.mrl-kartica-linija { font-size: 11px; font-weight: 700; color: #F7941D; letter-spacing: 0.08em; text-transform: uppercase; }',
    '.mrl-kartica-ime { font-size: 18px; font-weight: 700; margin: 2px 0 8px; }',
    '.mrl-kartica-meta { font-size: 13px; color: #555; margin-bottom: 10px; }',
    '.mrl-kartica-btns { display: flex; gap: 8px; flex-wrap: wrap; }',
    '.mrl-kartica-btn {',
    '  padding: 8px 14px; border-radius: 6px; font-size: 13px; font-weight: 600;',
    '  cursor: pointer; text-decoration: none; border: none;',
    '}',
    '.mrl-kartica-btn-primary { background: #F7941D; color: #fff; }',
    '.mrl-kartica-btn-secondary { background: #f0f0f0; color: #333; }',
    '.mrl-opomba { background: #FFF3E6; border-left: 3px solid #F7941D; padding: 12px; border-radius: 4px; font-size: 13px; margin-bottom: 16px; }',
    '.mrl-form-naslov { font-size: 17px; font-weight: 700; margin: 20px 0 6px; }',
    '.mrl-form-sub { font-size: 13px; color: #666; margin-bottom: 16px; }',
    '.mrl-form-group { margin-bottom: 14px; }',
    '.mrl-form-label { font-size: 13px; font-weight: 600; display: block; margin-bottom: 4px; }',
    '.mrl-form-input {',
    '  width: 100%; padding: 10px 12px; border: 1.5px solid #e0e0e0; border-radius: 8px;',
    '  font-size: 15px; outline: none; transition: border-color 0.15s; box-sizing: border-box;',
    '}',
    '.mrl-form-input:focus { border-color: #F7941D; }',
    '.mrl-form-soglasje { display: flex; gap: 8px; align-items: flex-start; margin-top: 12px; font-size: 13px; }',
    '.mrl-form-soglasje input { margin-top: 2px; flex-shrink: 0; width: 16px; height: 16px; }',
    '.mrl-form-submit {',
    '  width: 100%; padding: 15px; background: #F7941D; color: #fff;',
    '  border: none; border-radius: 8px; font-size: 15px; font-weight: 700;',
    '  cursor: pointer; margin-top: 12px;',
    '}',
    '.mrl-form-submit:hover { background: #d97d0e; }',
    '.mrl-form-submit:disabled { opacity: 0.5; cursor: not-allowed; }',
    '.mrl-form-error { color: #c0392b; font-size: 13px; margin-top: 4px; }',
    '.mrl-hvala { text-align: center; padding: 20px 0; }',
    '.mrl-hvala-ikona { font-size: 48px; margin-bottom: 12px; }',
    '.mrl-hvala-naslov { font-size: 20px; font-weight: 700; margin-bottom: 8px; }',
    '.mrl-hvala-text { color: #555; margin-bottom: 16px; }',
    '.mrl-hvala-tel { font-size: 16px; font-weight: 700; color: #F7941D; text-decoration: none; display: block; }',
    '@media (max-width: 899px) {',
    '  #mrl-konf-panel { padding: 24px 20px; }',
    '}'
  ].join('\n');

  function inject() {
    if (document.getElementById('mrl-konf-style')) return;
    var style = document.createElement('style');
    style.id = 'mrl-konf-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function getSessionId() {
    return sessionStorage.getItem('kv_session_id') || localStorage.getItem('mh_widget_session') || '';
  }

  function startKonfigurator() {
    inject();
    currentState = getState();
    if (!currentState) {
      fetch(API_BASE + '/chat/konfigurator/start', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({message: '', session_id: getSessionId()})
      }).then(function(r) { return r.json(); }).then(function(d) {
        currentState = d.konf;
        setState(currentState);
        renderOverlay();
      }).catch(function() {
        currentState = {korak: 1, odgovori: {}, rezultat: [], aktiven: true, pot: 'tipska'};
        setState(currentState);
        renderOverlay();
      });
    } else {
      renderOverlay();
    }
  }

  function isDesktop() {
    return window.innerWidth >= 900;
  }

  function renderOverlay() {
    var el = document.getElementById('mrl-konf-overlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'mrl-konf-overlay';
      document.body.appendChild(el);
      // Click-outside zapre samo na mobilnem (na desktopu ni backdrop-a)
      el.addEventListener('click', function(e) {
        if (!isDesktop() && e.target === el) closeOverlay();
      });
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') closeOverlay();
      });
    }

    var korak = currentState ? currentState.korak : 1;
    if (korak >= 8) {
      el.innerHTML = renderRezultatHTML();
    } else {
      el.innerHTML = renderKorakHTML(korak);
    }

    attachEvents();
    // Desktop: block (CSS media query pozicionira panel); Mobile: flex (centrira v overlay)
    el.style.display = isDesktop() ? 'block' : 'flex';

    var firstBtn = el.querySelector('.mrl-konf-btn');
    if (firstBtn && !isDesktop()) firstBtn.focus();
  }

  function renderKorakHTML(korak) {
    var k = KORAKI_JS[korak];
    if (!k) return '';

    var dots = '';
    for (var i = 1; i <= 7; i++) {
      var cls = 'mrl-konf-step-dot';
      if (i < korak) cls += ' done';
      else if (i === korak) cls += ' active';
      dots += '<div class="' + cls + '" aria-label="Korak ' + i + '"></div>';
    }

    var multi = k.multi;
    var selectedInStep = multi ? selectedMulti : (function() {
      var s = new Set();
      var v = currentState.odgovori[korak];
      if (v) s.add(v);
      return s;
    })();

    var btns = k.moznosti.map(function(m) {
      var sel = selectedInStep.has(m) ? ' selected' : '';
      var opis = k.opisi ? '<div class="mrl-konf-btn-opis">' + (k.opisi[m] || '') + '</div>' : '';
      return '<button class="mrl-konf-btn' + sel + '" data-val="' + escapeAttr(m) + '" aria-pressed="' + (sel ? 'true' : 'false') + '">' + escapeHtml(m) + opis + '</button>';
    }).join('');

    var izbiraLines = [];
    for (var j = 1; j < korak; j++) {
      var v = currentState.odgovori[j];
      if (v) izbiraLines.push(Array.isArray(v) ? v.join(', ') : v);
    }
    var izbira = izbiraLines.length ? '<div class="mrl-konf-izbira">Vaša izbira: <span>' + escapeHtml(izbiraLines.join(' · ')) + '</span></div>' : '';

    var backBtn = korak > 1 ? '<button class="mrl-konf-nav-btn mrl-konf-back" id="mrl-konf-back">← Nazaj</button>' : '';
    var nextDisabled = multi ? '' : 'disabled';

    return '<div id="mrl-konf-panel" role="dialog" aria-modal="true" aria-label="Konfigurator Poišči svojo hišo">' +
      '<button id="mrl-konf-close" aria-label="Zapri konfigurator">✕</button>' +
      '<div style="font-size:11px;font-weight:700;color:#F7941D;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:12px;">POIŠČI SVOJO HIŠO · KORAK ' + korak + ' OD 7</div>' +
      '<div class="mrl-konf-progress">' + dots + '</div>' +
      '<div class="mrl-konf-title">' + escapeHtml(k.vprasanje) + '</div>' +
      (multi ? '<div class="mrl-konf-subtitle">Izberite vse, kar vas zanima.</div>' : '') +
      '<div class="mrl-konf-btn-grid">' + btns + '</div>' +
      '<div class="mrl-konf-nav">' + backBtn + '<button class="mrl-konf-nav-btn mrl-konf-next" id="mrl-konf-next" ' + nextDisabled + '>Naprej →</button></div>' +
      izbira +
      '</div>';
  }

  function renderRezultatHTML() {
    var rezultat = currentState.rezultat || [];
    var opomba = currentState.opomba || '';
    var pot = currentState.pot;
    var content = '';

    if (pot === 'individualna') {
      content = '<div class="mrl-rezultat-naslov">Individualna hiša po meri</div>' +
        '<div class="mrl-rezultat-sub">Za hiše po meri skrbi arhitekturni studio Marles Forever Mine.</div>' +
        '<div class="mrl-kartica">' +
        '<div class="mrl-kartica-linija">Forever Mine</div>' +
        '<div class="mrl-kartica-ime">Hiša po vaši meri</div>' +
        '<div class="mrl-kartica-meta">Popolnoma prilagojena zasnova od ideje do ključa.</div>' +
        '<div class="mrl-kartica-btns"><a href="https://www.marles.com/forever-mine" target="_blank" class="mrl-kartica-btn mrl-kartica-btn-primary">Ogled Forever Mine</a></div>' +
        '</div>';
    } else if (pot === 'b2b') {
      content = '<div class="mrl-rezultat-naslov">Poslovni in turistični objekti</div>' +
        '<div class="mrl-rezultat-sub">Marles gradi turistične objekte, stanovanjske komplekse in javne stavbe.</div>' +
        '<div class="mrl-kartica">' +
        '<div class="mrl-kartica-linija">B2B</div>' +
        '<div class="mrl-kartica-ime">Poslovni in turistični program</div>' +
        '<div class="mrl-kartica-meta">Luksuzne vile, hoteli, modularni sistemi, javne stavbe.</div>' +
        '<div class="mrl-kartica-btns"><a href="https://www.marles.com/b2b" target="_blank" class="mrl-kartica-btn mrl-kartica-btn-primary">Ogled B2B programa</a></div>' +
        '</div>';
    } else if (rezultat.length === 0) {
      content = '<div class="mrl-rezultat-naslov">Ni natančnega ujemanja</div>' +
        '<div class="mrl-rezultat-sub">Za vaše zahteve nimamo primernega modela v ponudbi. Pokličite nas za individualen pogovor.</div>';
    } else {
      var kartice = rezultat.map(function(m, i) {
        var m2 = m.m2_min === m.m2_max ? m.m2_min + ' m²' : m.m2_min + '–' + m.m2_max + ' m²';
        var spalnice = m.spalnice_min === m.spalnice_max ? m.spalnice_min + ' spalnice' : m.spalnice_min + '–' + m.spalnice_max + ' spalnice';
        var variante = (m.variante_m2 && m.variante_m2.length) ? '<span style="color:#888;font-size:12px;">Variante: ' + m.variante_m2.join(', ') + ' m²</span>' : '';
        var priporoceno = i === 0 ? '<div style="font-size:11px;color:#F7941D;font-weight:700;margin-bottom:4px;">★ PRIPOROČENO</div>' : '';
        var borderStyle = i === 0 ? ' style="border-color:#F7941D;"' : '';
        return '<div class="mrl-kartica"' + borderStyle + '>' +
          priporoceno +
          '<div class="mrl-kartica-linija">' + escapeHtml(m.linija) + '</div>' +
          '<div class="mrl-kartica-ime">' + escapeHtml(m.ime) + '</div>' +
          '<div class="mrl-kartica-meta">' + m2 + ' · ' + spalnice + ' · ' + escapeHtml(m.streha) + (m.etaznost === 'pritlicje' ? ' · pritličje' : '') + ' ' + variante + '</div>' +
          '<div style="font-size:13px;color:#555;margin-bottom:10px;">' + escapeHtml(m.opis) + '</div>' +
          '<div class="mrl-kartica-btns">' +
          '<a href="' + m.url + '" target="_blank" class="mrl-kartica-btn mrl-kartica-btn-primary">Ogled modela</a>' +
          '<a href="' + m.brosura_url + '" target="_blank" class="mrl-kartica-btn mrl-kartica-btn-secondary">Brošura</a>' +
          '</div></div>';
      }).join('');

      content = '<div class="mrl-rezultat-naslov">Priporočeni modeli za vas</div>' +
        '<div class="mrl-rezultat-sub">Na podlagi vaših odgovorov smo izbrali ' + rezultat.length + ' model' + (rezultat.length > 1 ? 'e' : '') + '.</div>' +
        (opomba ? '<div class="mrl-opomba">' + escapeHtml(opomba) + '</div>' : '') +
        kartice;
    }

    content += renderObrazecHTML();

    return '<div id="mrl-konf-panel">' +
      '<button id="mrl-konf-close" aria-label="Zapri">✕</button>' +
      '<div style="font-size:11px;font-weight:700;color:#F7941D;letter-spacing:0.08em;margin-bottom:16px;">POIŠČI SVOJO HIŠO · REZULTAT</div>' +
      content +
      '</div>';
  }

  function renderObrazecHTML() {
    var od = currentState.odgovori;
    var summary = Object.keys(od).map(function(k) {
      var v = od[k];
      return '<div style="display:flex;gap:8px;padding:4px 0;border-bottom:1px solid #f0f0f0;">' +
        '<span style="color:#888;font-size:12px;min-width:80px;">Korak ' + k + ':</span>' +
        '<span style="font-size:12px;">' + escapeHtml(Array.isArray(v) ? v.join(', ') : String(v)) + '</span>' +
        '</div>';
    }).join('');

    return '<div class="mrl-form-naslov">Pošljite povpraševanje</div>' +
      '<div class="mrl-form-sub">Vnesite podatke za stik. Marles svetovalec vas bo kontaktiral.</div>' +
      '<div style="background:#f9f9f9;border-radius:8px;padding:12px;margin-bottom:16px;font-size:12px;">' +
      '<div style="font-weight:700;margin-bottom:6px;">Vaše izbire:</div>' + summary + '</div>' +
      '<div id="mrl-lead-form">' +
      '<div style="display:flex;gap:12px;">' +
      '<div class="mrl-form-group" style="flex:1;"><label class="mrl-form-label" for="mrl-ime">Ime *</label><input class="mrl-form-input" id="mrl-ime" type="text" placeholder="Janez" autocomplete="given-name"></div>' +
      '<div class="mrl-form-group" style="flex:1;"><label class="mrl-form-label" for="mrl-priimek">Priimek *</label><input class="mrl-form-input" id="mrl-priimek" type="text" placeholder="Novak" autocomplete="family-name"></div>' +
      '</div>' +
      '<div class="mrl-form-group"><label class="mrl-form-label" for="mrl-tel">Telefon *</label><input class="mrl-form-input" id="mrl-tel" type="tel" placeholder="041 123 456" autocomplete="tel"></div>' +
      '<div class="mrl-form-group"><label class="mrl-form-label" for="mrl-email">E-pošta *</label><input class="mrl-form-input" id="mrl-email" type="email" placeholder="ime@email.si" autocomplete="email"></div>' +
      '<div class="mrl-form-group"><label class="mrl-form-label">Tip osebe</label>' +
      '<div style="display:flex;gap:10px;margin-top:4px;">' +
      '<label style="display:flex;gap:6px;align-items:center;font-size:14px;cursor:pointer;"><input type="radio" name="mrl-tip" value="fizicna" checked> Fizična oseba</label>' +
      '<label style="display:flex;gap:6px;align-items:center;font-size:14px;cursor:pointer;"><input type="radio" name="mrl-tip" value="pravna"> Pravna oseba</label>' +
      '</div></div>' +
      '<div class="mrl-form-soglasje"><input type="checkbox" id="mrl-soglasje" aria-required="true">' +
      '<label for="mrl-soglasje">Strinjam se z obdelavo osebnih podatkov. <a href="#" style="color:#F7941D;">Pravilnik o zasebnosti</a> (besedilo pripravi Marles).</label></div>' +
      '<div id="mrl-form-err" class="mrl-form-error" style="display:none;"></div>' +
      '<button class="mrl-form-submit" id="mrl-submit">Pošlji povpraševanje →</button>' +
      '</div>' +
      '<div id="mrl-hvala" style="display:none;" class="mrl-hvala">' +
      '<div class="mrl-hvala-ikona">✓</div>' +
      '<div class="mrl-hvala-naslov">Hvala! Povpraševanje je pri Marlesu.</div>' +
      '<div class="mrl-hvala-text">Marles svetovalec vas bo kontaktiral. Za takojšnji stik:</div>' +
      '<a href="tel:024294500" class="mrl-hvala-tel">02 429 45 00</a>' +
      '</div>';
  }

  function attachEvents() {
    var panel = document.getElementById('mrl-konf-panel');
    if (!panel) return;

    var closeBtn = document.getElementById('mrl-konf-close');
    if (closeBtn) closeBtn.onclick = closeOverlay;

    var korak = currentState ? currentState.korak : 1;
    if (korak >= 8) {
      attachRezultatEvents();
      return;
    }

    var k = KORAKI_JS[korak];
    var multi = k && k.multi;

    panel.querySelectorAll('.mrl-konf-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var val = btn.dataset.val;
        if (multi) {
          if (selectedMulti.has(val)) {
            selectedMulti.delete(val);
            btn.classList.remove('selected');
            btn.setAttribute('aria-pressed', 'false');
          } else {
            selectedMulti.add(val);
            btn.classList.add('selected');
            btn.setAttribute('aria-pressed', 'true');
          }
          var nextBtn = document.getElementById('mrl-konf-next');
          if (nextBtn) nextBtn.disabled = false;
        } else {
          panel.querySelectorAll('.mrl-konf-btn').forEach(function(b) {
            b.classList.remove('selected');
            b.setAttribute('aria-pressed', 'false');
          });
          btn.classList.add('selected');
          btn.setAttribute('aria-pressed', 'true');
          var nextBtn2 = document.getElementById('mrl-konf-next');
          if (nextBtn2) nextBtn2.disabled = false;
        }
      });
    });

    var nextBtn = document.getElementById('mrl-konf-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function() {
        var odgovor;
        if (multi) {
          odgovor = Array.from(selectedMulti);
          if (odgovor.length === 0) odgovor = ['Preskočim'];
          selectedMulti = new Set();
        } else {
          var sel = panel.querySelector('.mrl-konf-btn.selected');
          if (!sel) return;
          odgovor = sel.dataset.val;
        }
        posljiOdgovor(odgovor);
      });
    }

    var backBtn = document.getElementById('mrl-konf-back');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (currentState.korak > 1) {
          currentState.korak--;
          delete currentState.odgovori[currentState.korak + 1];
          setState(currentState);
          renderOverlay();
        }
      });
    }
  }

  function posljiOdgovor(odgovor) {
    var korak = currentState.korak;
    fetch(API_BASE + '/chat/konfigurator/korak', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({session_id: getSessionId(), korak_stevilka: korak, korak_odgovor: odgovor})
    }).then(function(r) { return r.json(); }).then(function(d) {
      currentState = d.konf;
      setState(currentState);
      renderOverlay();
    }).catch(function() {
      // Fallback: lokalni izračun
      currentState.odgovori[korak] = odgovor;
      currentState.korak = korak < 7 ? korak + 1 : 8;
      setState(currentState);
      renderOverlay();
    });
  }

  function attachRezultatEvents() {
    var submitBtn = document.getElementById('mrl-submit');
    if (!submitBtn) return;

    submitBtn.addEventListener('click', function() {
      var ime = (document.getElementById('mrl-ime') || {}).value || '';
      var priimek = (document.getElementById('mrl-priimek') || {}).value || '';
      var tel = (document.getElementById('mrl-tel') || {}).value || '';
      var email = (document.getElementById('mrl-email') || {}).value || '';
      var soglasjeEl = document.getElementById('mrl-soglasje');
      var soglasje = soglasjeEl ? soglasjeEl.checked : false;
      var tipEl = document.querySelector('input[name="mrl-tip"]:checked');
      var tip = tipEl ? tipEl.value : 'fizicna';
      var errDiv = document.getElementById('mrl-form-err');

      ime = ime.trim(); priimek = priimek.trim(); tel = tel.trim(); email = email.trim();

      if (!ime || !priimek || !tel || !email) {
        if (errDiv) { errDiv.textContent = 'Izpolnite vsa obvezna polja.'; errDiv.style.display = 'block'; }
        return;
      }
      if (!soglasje) {
        if (errDiv) { errDiv.textContent = 'Potrdite soglasje za obdelavo podatkov.'; errDiv.style.display = 'block'; }
        return;
      }

      if (errDiv) errDiv.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = 'Pošiljam...';

      fetch(API_BASE + '/chat/lead', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          session_id: getSessionId(), ime: ime, priimek: priimek, telefon: tel, email: email, tip_osebe: tip,
          odgovori: currentState.odgovori,
          modeli: (currentState.rezultat || []).map(function(m) { return m.ime; }),
          pot: currentState.pot
        })
      }).then(function() {}).catch(function() {}).finally(function() {
        var formEl = document.getElementById('mrl-lead-form');
        var hvalaEl = document.getElementById('mrl-hvala');
        if (formEl) formEl.style.display = 'none';
        if (hvalaEl) hvalaEl.style.display = 'block';
        clearState();
      });
    });
  }

  function closeOverlay() {
    var el = document.getElementById('mrl-konf-overlay');
    if (el) el.style.display = 'none';
  }

  function escapeHtml(text) {
    var d = document.createElement('div');
    d.textContent = String(text);
    return d.innerHTML;
  }

  function escapeAttr(text) {
    return String(text).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function checkDeepLink() {
    if (window.location.search.includes('start=konfigurator')) {
      setTimeout(startKonfigurator, 500);
    }
  }

  // Javni API
  return { start: startKonfigurator, close: closeOverlay, checkDeepLink: checkDeepLink };
})();

// Deep link check
document.addEventListener('DOMContentLoaded', function() {
  if (window.MarlesKonfigurator) window.MarlesKonfigurator.checkDeepLink();
});
