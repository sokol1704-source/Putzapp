'use strict';

/* ---------- ELSTER-Hilfe: Anlage EÜR Zeile für Zeile ausgefüllt ---------- */
// Zeilen und Namen aus dem amtlichen Vordruck 2026 (BMF-Schreiben vom 1. September 2026, IV C 6 - S 2142/00024/010/001).
// Jedes Jahr prüfen: Von 2025 auf 2026 sind ab Zeile 27 alle Nummern um eins gerutscht.
const EUER_JAHR = 2026;
const EUER_ZEILEN = {
  12: 'Betriebseinnahmen als umsatzsteuerlicher Kleinunternehmer',
  19: 'Veräußerung oder Entnahme von Anlagevermögen',
  21: 'Sonstige Sach-, Nutzungs- und Leistungsentnahmen',
  29: 'Waren, Rohstoffe und Hilfsstoffe einschließlich der Nebenkosten',
  34: 'AfA auf bewegliche Wirtschaftsgüter',
  37: 'Aufwendungen für geringwertige Wirtschaftsgüter',
  39: 'Restbuchwerte der ausgeschiedenen Anlagegüter',
  40: 'Miete/Pacht für Geschäftsräume und betrieblich genutzte Grundstücke',
  44: 'Aufwendungen für Telekommunikation',
  46: 'Fortbildungskosten (ohne Reisekosten)',
  47: 'Kosten für Rechts- und Steuerberatung, Buchführung',
  49: 'Erhaltungsaufwendungen (Wartung, Reparatur)',
  50: 'Beiträge, Gebühren, Abgaben und Versicherungen',
  51: 'Laufende EDV-Kosten',
  52: 'Arbeitsmittel (Bürobedarf, Porto, Fachliteratur)',
  55: 'Werbekosten',
  61: 'Übrige unbeschränkt abziehbare Betriebsausgaben',
  72: 'Fahrtkosten für nicht zum Betriebsvermögen gehörende Fahrzeuge (Nutzungseinlage)',
};
// Kurz in eigenen Worten, was in die Zeile gehört
const EUER_ERKLAERUNG = {
  12: 'Alles, was Kunden dir im Jahr bezahlt haben', 19: 'Geräte, die du verkauft hast', 21: 'Der private Anteil an deinen teuren Geräten',
  29: 'Putzmittel, Streusalz, Lappen', 34: 'Teure Geräte und Computer aus der Geräteliste', 37: 'Geräte bis 800 € ohne MwSt.',
  39: 'Was bei verkauften Geräten noch nicht abgeschrieben war', 40: 'Lager oder Garage für die Arbeit', 44: 'Handy und Internet, nur der berufliche Teil',
  46: 'Kurse und Schulungen', 47: 'Beratung, Steuerprogramm', 49: 'Reparatur und Wartung von Geräten', 50: 'Betriebshaftpflicht, Kammer, Gebühren',
  51: 'Software, Zubehör, Wartung', 52: 'Papier, Druckerpatronen, Briefmarken', 55: 'Flyer, Visitenkarten, Anzeigen',
  61: 'Arbeitskleidung, Kleinteile und alles, was sonst nirgends passt', 72: 'Fahrten mit deinem eigenen Auto, 0,30 € je km',
};
const EUER_KATEGORIE = {
  Reinigungsmittel: 29, Streumittel: 29, Arbeitskleidung: 61, 'Büromaterial & Porto': 52, 'Telefon & Internet': 44, Versicherungen: 50, Werbung: 55,
  [KAT_MIETE]: 40, [KAT_REPARATUR]: 49, [KAT_FORTBILDUNG]: 46, [KAT_BERATUNG]: 47, Sonstiges: 61, [AFA_NAME]: 34, [REST_NAME]: 39,
};
const GWG_LISTE = 25000; // Ab 250 € verlangt das Finanzamt ein Verzeichnis der Geräte
// Computer über der GWG-Grenze: Nutzungsdauer 1 Jahr, also sofort voll, aber über die Geräteliste (AVEÜR)
const computerListe = (a) => a.kategorie === KAT_DIGITAL && !a.festId && !a.afaJahre && a.geraetArt !== 'handy' && a.betrag > GWG_BRUTTO;
function euerZeile(a) {
  if (EUER_KATEGORIE[a.kategorie]) return EUER_KATEGORIE[a.kategorie];
  if (computerListe(a)) return 34;
  if (!a.festId && a.betrag > GWG_LISTE) return 37;
  return a.kategorie === KAT_DIGITAL ? 51 : 61;
}

// Alle Werte des Formulars aus den Buchungen. Der Gewinn ist derselbe wie überall in der App.
function elsterWerte(d, jahr) {
  const zeilen = {};
  const dazu = (z, betrag, titel, unter, href) => {
    if (!betrag) return;
    (zeilen[z] ||= { betrag: 0, posten: [] }).betrag += betrag;
    zeilen[z].posten.push({ titel, unter, betrag, href });
  };
  d.einnahmen.forEach((z) => dazu(z.andere?.art === 'geraet' ? 19 : 12, z.betrag, [z.nummer, z.kunde.name].filter(Boolean).join(' · '), fmtDate(z.datum), z.andere ? `#/einnahme/${z.andere.id}` : z.inv ? `#/rechnung/${z.inv.id}` : ''));

  // Geräteliste mit dem vollen Preis führen, der private Anteil der Abschreibung kommt in Zeile 21 dazu
  const vorjahr = `${Number(jahr) - 1}-12`;
  const geraete = d.ausgaben.filter((a) => (a.afaJahre || computerListe(a)) && ausgabeJahr(a) <= jahr && !(a.verkauft && yearOf(a.verkauft) < jahr))
    .sort((a, b) => a.datum.localeCompare(b.datum)).map((a) => {
      const neu = ausgabeJahr(a) === jahr;
      const start = neu || !a.afaJahre ? 0 : a.betrag - afaBis(a, vorjahr, a.betrag);
      const afa = a.afaJahre ? afaBis(a, `${jahr}-12`, a.betrag) - (neu ? 0 : afaBis(a, vorjahr, a.betrag)) : neu ? a.betrag : 0;
      const abgang = restAbzug(a, jahr);
      const zugang = neu ? a.betrag : 0;
      return { a, gruppe: a.kategorie === KAT_DIGITAL ? 'buero' : 'andere', alt: neu ? 0 : a.betrag, start, zugang, afa, abgang, ende: start + zugang - afa - abgang, privat: afa - (a.afaJahre ? afaJahr(a, jahr) : abzugJahr(a, jahr)) };
    });
  geraete.forEach((g) => {
    dazu(34, g.afa, g.a.beschreibung || g.a.kategorie, g.a.afaJahre ? `${g.a.afaJahre} Jahre Nutzungsdauer` : 'Computer: sofort im Kaufjahr', `#/ausgabe/${g.a.id}`);
    dazu(21, g.privat, g.a.beschreibung || g.a.kategorie, `${g.a.privat} % privat`, `#/ausgabe/${g.a.id}`);
  });
  d.abzug.filter((a) => euerZeile(a) !== 34).forEach((a) => dazu(euerZeile(a), a.abzug, a.beschreibung || a.kategorie, `${fmtDate(a.kategorie === REST_NAME ? a.verkauft : a.datum)}${a.privat && a.kategorie !== REST_NAME ? ` · ${100 - a.privat} % beruflich` : ''}`, `#/ausgabe/${a.id}`));
  dazu(72, d.fahrtkosten, `${fmtNum(d.km)} km × 0,30 €`, `${d.fa.length} ${d.fa.length === 1 ? 'Fahrt' : 'Fahrten'}`, `#/fahrten?jahr=${jahr}`);

  const summe = (von, bis) => Object.entries(zeilen).filter(([z]) => z >= von && z <= bis).reduce((s, [, x]) => s + x.betrag, 0);
  const einnahmen = summe(12, 22);
  const ausgaben = summe(24, 75);
  // Ohne eigenes Geschäftskonto gilt jede Einnahme als entnommen und jede Ausgabe als eingelegt (Anleitung zu Zeile 107 und 108)
  const e = S.elster?.[jahr] || {};
  const konto = S.geschaeftskonto || 'nein';
  const wert = (z) => zeilen[z]?.betrag || 0;
  const entnahmen = konto === 'nein' ? einnahmen : wert(21) + (e.entnommen || 0);
  const einlagen = konto === 'nein' ? ausgaben - wert(34) - wert(39) + geraete.reduce((s, g) => s + g.zugang, 0) : wert(72) + (e.eingelegt || 0);
  return { zeilen, geraete, einnahmen, ausgaben, gewinn: einnahmen - ausgaben, konto, entnahmen, einlagen };
}

// Summen der Anlage AVEÜR: [Zeile, Name, Betrag] je Gruppe
function aveuerZeilen(w) {
  const gruppen = [['buero', 'Büroausstattung', 48], ['andere', 'Andere', 55]].map(([id, name, z]) => {
    const l = w.geraete.filter((g) => g.gruppe === id);
    const s = (k) => l.reduce((x, g) => x + g[k], 0);
    return { name, liste: l, zeilen: [[z, 'Summe Anschaffungskosten (Geräte aus den Vorjahren)', s('alt')], [z + 1, 'Summe Buchwerte zu Beginn', s('start')], [z + 2, 'Summe Zugänge (dieses Jahr gekauft)', s('zugang')], [z + 4, 'Summe AfA', s('afa')], [z + 5, 'Summe Abgänge (verkauft)', s('abgang')], [z + 6, 'Summe Buchwerte am Ende', s('ende')]].filter(([, , v], i) => v || i === 5) };
  }).filter((g) => g.liste.length);
  return gruppen;
}

// Letzter Tag für die Abgabe: 31. Juli, am Wochenende der Montag danach
function abgabeTag(jahr) {
  const d = new Date(Number(jahr) + 1, 6, 31);
  while (d.getDay() % 6 === 0) d.setDate(d.getDate() + 1);
  return isoDate(d);
}
// Übersicht für Finanzen und Jahresabschluss
const elsterKurz = (w) => {
  const zeilen = (wahl) => Object.entries(w.zeilen).filter(([z]) => wahl(Number(z))).map(([z, x]) => `<div class="ek-zeile"><span class="ek-nr"><small>Zeile</small> ${z}</span> <span class="grow">${esc(EUER_ZEILEN[z])}</span> <b>${money(x.betrag)}</b></div>`).join('');
  return `
      ${zeilen((z) => z < 24)}
      <div class="ek-zeile summe"><span class="grow">Summe Betriebseinnahmen</span><b>${money(w.einnahmen)}</b></div>
      ${zeilen((z) => z >= 24) || '<div class="muted small">Noch keine Ausgaben in diesem Jahr.</div>'}
      <div class="ek-zeile summe"><span class="grow">Summe Betriebsausgaben</span><b>${money(w.ausgaben)}</b></div>
      <div class="ek-zeile summe gewinn"><span class="grow">Gewinn</span><b>${money(w.gewinn)}</b></div>`;
};
const formularHinweis = (jahr) => (Number(jahr) === EUER_JAHR ? `Zeilennummern aus dem amtlichen Formular ${EUER_JAHR}.`
  : `Die Zeilennummern sind aus dem Formular ${EUER_JAHR}. Für ${jahr} können sie um ein, zwei Zeilen verschoben sein. Richte dich dann nach dem Namen der Zeile.`);
const zahlElster = (cents) => (cents / 100).toFixed(2).replace('.', ',');

function elsterAllgemein() {
  const name = (S.inhaber || '').trim().split(/\s+/);
  return [
    [1, 'Name', name.length > 1 ? name[name.length - 1] : S.inhaber || '', 'Nachname'],
    [2, 'Vorname', name.slice(0, -1).join(' '), ''],
    [3, '(Betriebs-)Steuernummer', S.steuernummer || '', 'Steht im Brief vom Finanzamt'],
    [5, 'Wirtschafts-Identifikationsnummer', '', 'Nur ausfüllen, wenn du schon eine bekommen hast (beginnt mit DE)', true],
    [6, 'Art des Betriebs', 'Gebäudereinigung (Treppenhausreinigung)', ''],
    [7, 'Rechtsform des Betriebs', 'Einzelgewerbetreibender', 'In der Liste auswählen'],
    [8, 'Einkunftsart', 'Gewerbebetrieb', 'In der Liste auswählen (Nummer 2)'],
    [9, 'Betriebsinhaber', 'Steuerpflichtige Person', 'In der Liste auswählen (Nummer 1)'],
    [11, 'Grundstücke entnommen oder veräußert?', 'Nein', 'Muss ausgefüllt werden (Nummer 2)'],
  ];
}

// Eine Zeile zum Abtippen: Nummer, Name, Wert zum Kopieren, Haken. id: E = EÜR, A = AVEÜR, G = Anlage G. Ohne nr (null) kein Nummernfeld, wahl: in ELSTER auswählen statt abtippen
const elsterZeile = (ab, alle) => (id, nr, name, wert, unter = '', posten = [], fehlt = false, wahl = false) => {
  alle.push([id, wert]);
  const war = ab[id];
  const geaendert = war !== undefined && war !== wert;
  return `<div class="elz ${war !== undefined && !geaendert ? 'fertig' : ''} ${geaendert ? 'anders' : ''}" data-zeile="${id}">
    <div class="elz-kopf">
      ${nr === null ? '' : `<span class="elz-nr">${nr ? `<small>Zeile</small><b>${nr}</b>` : icon('fileEdit')}</span>`}
      <span class="grow"><b>${esc(name)}</b>${unter ? `<small>${esc(unter)}</small>` : ''}</span>
      <button type="button" class="elz-haken" data-haken="${id}" aria-pressed="${war !== undefined && !geaendert}" aria-label="${nr ? `Zeile ${nr}` : esc(name)} eingetragen">${icon('check')}</button>
    </div>
    ${fehlt ? `<a class="elz-wert fehlt" href="#/einstellungen">Fehlt, in den Einstellungen eintragen</a>` : wahl ? `<div class="elz-wert"><b>${esc(wert)}</b></div>` : wert ? `<button type="button" class="elz-wert" data-kopie="${esc(wert)}"><b>${esc(wert)}</b><span>Kopieren</span></button>` : ''}
    ${geaendert ? `<p class="small danger-text">Hat sich geändert. Eingetragen war: ${esc(war || 'leer')}</p>` : ''}
    ${posten.length ? `<details><summary>Was steckt drin? (${posten.length})</summary>${posten.map((p) => `<${p.href ? `a href="${p.href}"` : 'div'} class="elz-posten"><span class="grow">${esc(p.titel)}<small>${esc(p.unter)}</small></span><b>${money(p.betrag)}</b></${p.href ? 'a' : 'div'}>`).join('')}</details>` : ''}
  </div>`;
};
const elsterSchritt = (nr, titel, unter, inhalt) => `<h3 class="section">${nr}. ${titel}</h3><div class="card elz-karte">${unter ? `<p class="muted small">${unter}</p>` : ''}${inhalt}</div>`;
// Kopieren und Abhaken. lesen liefert die gespeicherten Haken, merken speichert sie
function elsterHaken(alle, lesen, merken) {
  onView('click', async (e) => {
    const kopie = e.target.closest('[data-kopie]');
    if (kopie) {
      try { await navigator.clipboard.writeText(kopie.dataset.kopie); toast('✓ Kopiert'); } catch { toast('Kopieren geht hier nicht. Bitte abtippen.'); }
      return;
    }
    const knopf = e.target.closest('[data-haken]');
    if (!knopf) return;
    const id = knopf.dataset.haken;
    const neu = { ...(lesen() || {}) };
    const wert = alle.find(([x]) => x === id)[1];
    const an = neu[id] !== wert;
    if (an) neu[id] = wert; else delete neu[id];
    const box = knopf.closest('.elz');
    box.classList.toggle('fertig', an);
    box.classList.remove('anders');
    box.querySelector('.danger-text')?.remove();
    knopf.setAttribute('aria-pressed', an);
    const n = alle.filter(([x, v]) => neu[x] === v).length;
    $('#elzZahl').textContent = `${n} von ${alle.length}`;
    $('#elzBalken').style.width = `${Math.round((n / alle.length) * 100)}%`;
    vibrate(10);
    await merken(neu);
    if (an && n === alle.length) { confetti(); toast('🎉 Alles eingetragen'); }
  });
}

route('/elster', async (_, q) => {
  const jetzt = new Date();
  const jahr = q.jahr || String(jetzt.getMonth() < 7 ? jetzt.getFullYear() - 1 : jetzt.getFullYear());
  const [d, { invoices, visits, omap }] = await Promise.all([financeData(jahr), loadAll()]);
  const w = elsterWerte(d, jahr);
  const aveuer = aveuerZeilen(w);
  const offen = jahresabschlussPruefung(jahr, d, invoices, visits, omap).filter((c) => !c.ok);
  const jahre = [...new Set([...lastYears(), Number(jahr)])].sort();
  const stand = S.elster?.[jahr] || {};
  const ab = stand.ab || {};
  const laeuft = Number(jahr) >= jetzt.getFullYear();
  const alle = [];

  const zeile = elsterZeile(ab, alle);
  const geld = (id, nr, name, cents, unter, posten) => zeile(id, nr, name, zahlElster(cents), unter, posten);
  const euer = (von, bis) => Object.entries(w.zeilen).filter(([z]) => z >= von && z <= bis).map(([z, x]) => geld(`E${z}`, z, EUER_ZEILEN[z], x.betrag, EUER_ERKLAERUNG[z], x.posten)).join('');
  const kontrolle = (nr, name, cents) => `<div class="elz-summe"><span>Zeile ${nr} · ${name}</span><b>${money(cents)}</b></div>`;

  const allgemein = elsterAllgemein().map(([nr, name, wert, unter, frei]) => zeile(`E${nr}`, nr, name, wert, unter, [], !wert && !frei)).join('');
  const einnahmen = euer(12, 22) || geld('E12', 12, EUER_ZEILEN[12], 0, `Im Jahr ${jahr} ist noch kein Geld eingegangen`);
  const ausgaben = euer(24, 75);
  const entnahme = `
      <label>Hast du ein eigenes Geschäftskonto?<select id="konto"><option value="nein" ${w.konto === 'nein' ? 'selected' : ''}>Nein, alles läuft über mein privates Konto</option><option value="ja" ${w.konto === 'ja' ? 'selected' : ''}>Ja, nur für die Arbeit</option></select></label>
      ${w.konto === 'ja' ? `<div class="grid2"><label>Privat abgehoben (€)<input id="entnommen" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(stand.entnommen || 0)}"></label><label>Privat eingezahlt (€)<input id="eingelegt" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(stand.eingelegt || 0)}"></label></div><p class="muted small">Das ganze Jahr zusammen, vom und auf das Geschäftskonto. Zu „eingezahlt“ zählt auch, was du für die Arbeit privat bezahlt hast.</p>` : ''}
      ${geld('E107', 107, 'Entnahmen einschließlich Sach-, Leistungs- und Nutzungsentnahmen', w.entnahmen, w.konto === 'nein' ? 'Ohne Geschäftskonto gilt jede Einnahme als privat entnommen' : 'Privat abgehobenes Geld')}
      ${geld('E108', 108, 'Einlagen einschließlich Sach-, Leistungs- und Nutzungseinlagen', w.einlagen, w.konto === 'nein' ? 'Ohne Geschäftskonto gilt jede Ausgabe als privat bezahlt' : 'Privat eingezahltes Geld und die Fahrten mit deinem Auto')}`;
  const liste = aveuer.map((g) => `<div class="label">${g.name}</div>
      ${g.zeilen.map(([nr, name, v]) => geld(`A${nr}`, nr, name, v)).join('')}
      <details class="elz-geraete"><summary>Geräte in dieser Gruppe (${g.liste.length})</summary>${g.liste.map((x) => `<a class="elz-posten" href="#/ausgabe/${x.a.id}"><span class="grow">${esc(x.a.beschreibung || x.a.kategorie)}<small>gekauft ${fmtDate(x.a.datum)} für ${money(x.a.betrag)} · Rest Ende ${jahr}: ${money(x.ende)}</small></span><b>${money(x.afa)}</b></a>`).join('')}</details>`).join('');
  const anlageG = geld('G1', '', 'Gewinn als Einzelunternehmer (1. Betrieb)', w.gewinn, `Ganz oben in der Anlage G${w.gewinn < 0 ? ', mit Minus davor' : ''}`);
  let nr = 0;
  const teile = [
    elsterSchritt(++nr, 'ELSTER öffnen', '', `<ol class="small elz-liste"><li>Auf <b>www.elster.de</b> mit deinem Zertifikat anmelden, am besten am Computer.</li><li>Links auf <b>Formulare & Leistungen</b> → <b>Alle Formulare</b>.</li><li><b>Einnahmenüberschussrechnung (EÜR)</b> öffnen und das Jahr <b>${jahr}</b> wählen.</li><li>Bei der Anlagenauswahl <b>Anlage EÜR</b>${aveuer.length ? ' und <b>Anlage AVEÜR</b>' : ''} auswählen.</li></ol>`),
    elsterSchritt(++nr, 'Allgemeine Angaben', 'Zeile 4 und 10 bleiben leer.', allgemein),
    ...(aveuer.length ? [elsterSchritt(++nr, 'Geräteliste (Anlage AVEÜR)', 'Zuerst ausfüllen: Die Summe der Abschreibung kommt danach in Zeile 34 der Anlage EÜR.', liste)] : []),
    elsterSchritt(++nr, 'Betriebseinnahmen', 'Es zählt der Tag, an dem das Geld kam. Zeile 13 bis 18 bleiben leer.', einnahmen + kontrolle(23, 'Summe Betriebseinnahmen', w.einnahmen)),
    elsterSchritt(++nr, 'Betriebsausgaben', ausgaben ? 'Alle Zeilen, die hier nicht stehen, bleiben leer.' : `Für ${jahr} ist noch keine Ausgabe eingetragen.`, ausgaben + kontrolle(76, 'Summe Betriebsausgaben', w.ausgaben)),
    elsterSchritt(++nr, 'Gewinn vergleichen', 'Das rechnet ELSTER selbst aus. Steht dort etwas anderes, stimmt eine Zeile nicht.', kontrolle(77, 'Summe der Betriebseinnahmen', w.einnahmen) + kontrolle(78, 'Summe der Betriebsausgaben', w.ausgaben) + kontrolle(98, 'Steuerpflichtiger Gewinn/Verlust', w.gewinn)),
    elsterSchritt(++nr, 'Entnahmen und Einlagen', 'Ändert nichts an deiner Steuer, das Finanzamt fragt aber danach.', entnahme),
    elsterSchritt(++nr, 'Gewinn in die Steuererklärung', `Danach in ELSTER die <b>Einkommensteuererklärung ${jahr}</b> öffnen und dort die <b>Anlage G</b> dazunehmen.`, anlageG),
    elsterSchritt(++nr, 'Prüfen und absenden', '', `<ol class="small elz-liste"><li>In beiden Formularen auf <b>Alles prüfen</b> tippen.</li><li>Zuerst die EÜR absenden, dann die Einkommensteuererklärung.</li><li>Das Übertragungsprotokoll als PDF speichern.</li><li>Belege nicht mitschicken, aber 8 Jahre aufheben.</li></ol>
      <p class="muted small">Letzter Tag für ${jahr}: <b>${fmtDate(abgabeTag(jahr))}</b>. Eine Umsatzsteuererklärung brauchst du als Kleinunternehmer nicht, eine Gewerbesteuererklärung erst ab 24.500 € Gewinn. Außer das Finanzamt fordert dich dazu auf.</p>`),
  ];
  const fertig = alle.filter(([id, wert]) => ab[id] === wert).length;
  render('ELSTER-Hilfe', `
    ${yearSeg('#/elster', jahr, jahre)}
    <div class="card mt elz-stand">
      <div class="row between"><b>Gewinn ${jahr}</b><b>${money(w.gewinn)}</b></div>
      <div class="bar"><div id="elzBalken" style="width:${Math.round((fertig / alle.length) * 100)}%"></div></div>
      <div class="muted small"><span id="elzZahl">${fertig} von ${alle.length}</span> eingetragen. Tippe auf den Betrag zum Kopieren und auf den Haken, wenn du ihn in ELSTER eingetragen hast.</div>
    </div>
    ${laeuft ? `<div class="card hint small"><b>${jahr} läuft noch.</b> Die Beträge sind vorläufig. Ausfüllen kannst du das Formular nach dem Jahresende.</div>` : ''}
    ${S.betriebsstart && jahr < yearOf(S.betriebsstart) ? `<div class="card hint small"><b>Kosten vor dem Start:</b> Dein Betrieb startet am ${fmtDate(S.betriebsstart)}. Was du schon ${jahr} dafür bezahlt hast, gehört in die Steuer ${jahr}. Ohne Einnahmen ergibt das einen Verlust. Das ist normal.</div>` : ''}
    ${offen.length ? `<a class="card hint" href="#/jahresabschluss?jahr=${jahr}">⚠️ <b>Vorher prüfen:</b> ${offen.map((c) => esc(c.titel)).join(', ')}.</a>` : ''}
    <p class="muted small">${formularHinweis(jahr)}</p>
    ${teile.join('')}
    <a class="btn block mt" href="#/elster/liste?jahr=${jahr}">${icon('printer')} Als PDF oder ausdrucken</a>
    <details class="card grp"><summary>Nichts vergessen? Das kannst du auch absetzen</summary><div class="grp-body small"><ul>
      <li>Miete für Lager oder Garage (Zeile 40)</li><li>Kurse und Schulungen (Zeile 46)</li><li>Steuerprogramm oder Beratung (Zeile 47)</li><li>Reparatur von Geräten (Zeile 49)</li><li>Haftpflicht, Kammer, Gewerbeanmeldung (Zeile 50)</li><li>Beruflicher Teil von Handy und Internet (Zeile 44)</li></ul>
      <p>Für alles gibt es bei den Ausgaben eine passende Kategorie.</p><a class="btn ghost block" href="#/ausgabe/neu">Ausgabe nachtragen</a></div></details>
    <p class="muted small">Ausfüllhilfe nach deinen Eintragungen in der App, keine Steuerberatung.</p>
  `, { tab: '', back: true });

  const merken = async (teil) => {
    S.elster = { ...(S.elster || {}), [jahr]: { ...(S.elster?.[jahr] || {}), ...teil } };
    await saveSettings();
  };
  elsterHaken(alle, () => S.elster?.[jahr]?.ab, (neu) => merken({ ab: neu }));
  $('#konto').addEventListener('change', async (e) => { S.geschaeftskonto = e.target.value; await saveSettings(); router(); });
  ['entnommen', 'eingelegt'].forEach((id) => $(`#${id}`)?.addEventListener('change', async (e) => { await merken({ [id]: Math.max(0, toCents(e.target.value)) }); router(); }));
});

/* Dasselbe als Blatt zum Danebenlegen */
route('/elster/liste', async (_, q) => {
  const jahr = q.jahr || String(new Date().getFullYear());
  const w = elsterWerte(await financeData(jahr), jahr);
  const tabelle = (titel, zeilen) => `<h3 class="elz-doc-titel">${titel}</h3><table class="inv-items elz-doc"><thead><tr><th>Zeile</th><th>Feld in ELSTER</th><th class="r">Eintragen</th></tr></thead><tbody>${zeilen.map(([nr, name, wert, fett]) => `<tr><td>${nr}</td><td>${fett ? `<b>${esc(name)}</b>` : esc(name)}</td><td class="r">${fett ? `<b>${esc(wert)}</b>` : esc(wert)}</td></tr>`).join('')}</tbody></table>`;
  const euer = (von, bis) => Object.entries(w.zeilen).filter(([z]) => z >= von && z <= bis).map(([z, x]) => [z, EUER_ZEILEN[z], zahlElster(x.betrag)]);
  render('ELSTER-Liste', `
    ${docActionButtons()}
    <div class="doc-wrap"><article class="invoice-doc">
      ${docHeader()}
      <h2 class="inv-title">Anlage EÜR <span>${jahr}</span></h2>
      <p>Ausfüllhilfe für ELSTER. ${formularHinweis(jahr)} Zeilen, die hier fehlen, bleiben leer.</p>
      ${tabelle('Allgemeine Angaben', elsterAllgemein().filter(([, , wert]) => wert).map(([nr, name, wert]) => [nr, name, wert]))}
      ${aveuerZeilen(w).map((g) => tabelle(`Anlage AVEÜR: ${g.name}`, g.zeilen.map(([nr, name, v]) => [nr, name, zahlElster(v)]))).join('')}
      ${tabelle('Betriebseinnahmen', [...euer(12, 22), [23, 'Summe Betriebseinnahmen (rechnet ELSTER)', zahlElster(w.einnahmen), true]])}
      ${tabelle('Betriebsausgaben', [...euer(24, 75), [76, 'Summe Betriebsausgaben (rechnet ELSTER)', zahlElster(w.ausgaben), true]])}
      ${tabelle('Gewinn, Entnahmen und Einlagen', [[98, 'Steuerpflichtiger Gewinn/Verlust (rechnet ELSTER)', zahlElster(w.gewinn), true], [107, 'Entnahmen', zahlElster(w.entnahmen)], [108, 'Einlagen', zahlElster(w.einlagen)]])}
      ${tabelle('Einkommensteuererklärung, Anlage G', [['', 'Gewinn als Einzelunternehmer (1. Betrieb)', zahlElster(w.gewinn), true]])}
      <p class="inv-note small">Erstellt am ${fmtDate(today())} aus den Eintragungen in der App. Keine Steuerberatung.</p>
    </article></div>
  `, { tab: '', back: true });
  wireDocButtons(`ELSTER-Hilfe ${jahr}`, `ELSTER-Ausfüllhilfe ${jahr}`);
});

/* ---------- Fragebogen zur steuerlichen Erfassung ---------- */
// Abschnitte nach dem amtlichen Fragebogen für Einzelunternehmen. S.fragebogen: { umsatz1, umsatz2, kosten, job, brutto, ab, gesendet }
const FB_KOSTEN = 60000; // Annahme für die Kosten im Jahr, solange nichts eingetragen ist
const ARBEITNEHMER_PAUSCHALE = 123000;
const FB_TAETIGKEIT = 'Gebäudereinigung: Treppenhausreinigung, Unterhaltsreinigung und Winterdienst';
const fbErledigt = () => !!S.fragebogen?.gesendet;
// Auf der Startseite erinnern, solange keine Steuernummer da ist: ab 45 Tage vor bis 60 Tage nach dem Beginn
const fragebogenOffen = (t) => !fbErledigt() && !S.steuernummer && (!S.betriebsstart || (t >= addDays(S.betriebsstart, -45) && t <= addDays(S.betriebsstart, 60)));

// Ein Monat nach dem Beginn, am Wochenende der Montag danach
function fragebogenFrist(beginn) {
  const [j, m, t] = beginn.split('-').map(Number);
  const d = new Date(j, m, Math.min(t, new Date(j, m + 1, 0).getDate()));
  while (d.getDay() % 6 === 0) d.setDate(d.getDate() + 1);
  return isoDate(d);
}
// Was die Häuser mit Monatspauschale in einem Jahr einbringen, der erste Monat taggenau
function umsatzSchaetzung(objects, jahr, start) {
  let summe = 0;
  for (const o of objects.filter((x) => isMonthly(x) && x.aktiv !== false)) {
    const haus = [o.startdatum, o.vertrag?.beginn].filter(Boolean).sort()[0] || start;
    const beginn = haus > start ? haus : start;
    for (let i = 1; i <= 12; i++) {
      const m = `${jahr}-${String(i).padStart(2, '0')}`;
      if (beginn > lastOfMonth(m) || !betreutIm(o, m)) continue;
      const tage = Number(lastOfMonth(m).slice(8, 10));
      const ab = beginn.startsWith(m) ? Number(beginn.slice(8, 10)) : 1;
      summe += Math.round((priceFor(o, m) * (tage - ab + 1)) / tage);
    }
  }
  return summe;
}

async function fragebogenDaten() {
  const [objects, ausgaben] = await Promise.all([DB.all('objects'), DB.all('ausgaben')]);
  const f = S.fragebogen || {};
  const vorschlag = objects.filter((o) => o.aktiv !== false).flatMap((o) => [o.startdatum, o.vertrag?.beginn]).filter(Boolean).sort()[0] || '';
  const beginn = S.betriebsstart || vorschlag;
  const jahr1 = beginn ? yearOf(beginn) : String(new Date().getFullYear());
  const jahr2 = String(Number(jahr1) + 1);
  const auto = [jahr1, jahr2].map((j) => umsatzSchaetzung(objects, j, beginn || today()));
  const umsatz = [f.umsatz1 ?? auto[0], f.umsatz2 ?? auto[1]];
  const kosten = f.kosten ?? FB_KOSTEN;
  // Gewinn nur geschätzt, deshalb auf volle Hunderter abgerundet
  const gewinn = umsatz.map((u) => (u ? Math.floor((u - kosten) / 10000) * 10000 : 0));
  const lohn = f.job === 'nein' ? null : f.brutto ? Math.max(0, f.brutto - ARBEITNEHMER_PAUSCHALE) : 0;
  // Einkauf von Material zählt schon als Beginn
  const frueh = beginn ? ausgaben.filter((a) => a.datum < beginn && ['Reinigungsmittel', 'Streumittel', 'Arbeitsmaterial & Geräte', 'Arbeitskleidung', KAT_DIGITAL].includes(a.kategorie)).map((a) => a.datum).sort()[0] : '';
  const klein = umsatz[0] <= KU_GRENZE_VORJAHR;
  const euro = (c) => String(Math.round(c / 100));
  const name = (S.inhaber || '').trim().split(/\s+/);
  // Feld: [id, Name, Wert, Erklärung, Art]. Art: wahl = auswählen, leer = nichts eintragen, selbst = nicht in der App, fehlt = in den Einstellungen ergänzen
  const eigen = (id, titel, wert, unter = '') => [id, titel, wert || '', unter, wert ? '' : 'fehlt'];
  const abschnitte = [
    ['Angaben zu dir', '', [
      ['steuernummer', 'Steuernummer', S.steuernummer || '', 'Die bisherige vom letzten Steuerbescheid. Hast du keine, bleibt das Feld leer', S.steuernummer ? '' : 'selbst'],
      eigen('name', 'Name', name.length > 1 ? name[name.length - 1] : S.inhaber),
      eigen('vorname', 'Vorname', name.length > 1 ? name.slice(0, -1).join(' ') : S.inhaber),
      eigen('strasse', 'Straße und Hausnummer', S.strasse),
      eigen('ort', 'PLZ und Ort', S.plzOrt),
      ['idnr', 'Identifikationsnummer', '', '11 Ziffern, steht auf der Lohnsteuerbescheinigung. Die App speichert sie nicht', 'selbst'],
      ['person', 'Geburtsdatum, Religion, Familienstand', '', 'Bei Verheirateten auch die Daten des Partners oder der Partnerin', 'selbst'],
      ['taetigkeit', 'Art der Tätigkeit', FB_TAETIGKEIT, 'Sollte zur Gewerbeanmeldung passen'],
      eigen('iban', 'Bankverbindung (IBAN)', S.iban, 'Für Geld, das du zurückbekommst'),
      ['beratung', 'Steuerliche Beratung, Empfangsvollmacht', 'Leer lassen', '', 'leer'],
    ]],
    ['Dein Betrieb', '', [
      ['firma', 'Bezeichnung des Unternehmens', [S.firma, S.inhaber].filter(Boolean).join(', '), 'Anschrift: deine Privatadresse, wenn du kein Büro hast'],
      ['beginn', 'Beginn der Tätigkeit', beginn ? fmtDate(beginn) : '', beginn ? 'Wie oben eingestellt' : 'Oben das Datum eintragen', beginn ? '' : 'selbst'],
      ['register', 'Handelsregistereintragung', 'Nein', '', 'wahl'],
      ['form', 'Gründungsform', 'Neugründung', beginn ? `Datum: ${fmtDate(beginn)}` : '', 'wahl'],
      ['frueher', 'Früherer Betrieb in den letzten 5 Jahren?', 'Nein', 'Hattest du schon einmal einen, dann Ja', 'wahl'],
    ]],
    ['Einkünfte schätzen', 'Hier kommt der Gewinn hinein, nicht der Umsatz. Eine Schätzung reicht.', [
      ['gewinn1', `Einkünfte aus Gewerbebetrieb ${jahr1}`, euro(gewinn[0]), `Umsatz ${money(umsatz[0])} minus ungefähr ${money(umsatz[0] ? kosten : 0)} Kosten`],
      ['gewinn2', `Einkünfte aus Gewerbebetrieb ${jahr2}`, euro(gewinn[1]), `Umsatz ${money(umsatz[1])} minus ungefähr ${money(umsatz[1] ? kosten : 0)} Kosten`],
      ...(lohn === null ? [] : [['lohn', `Einkünfte aus nichtselbständiger Arbeit ${jahr1} und ${jahr2}`, lohn ? euro(lohn) : '', lohn ? 'Brutto minus 1.230 € Pauschale, für beide Jahre' : 'Oben dein Jahresbrutto eintragen', lohn ? '' : 'selbst']]),
    ]],
    ['Gewinnermittlung', '', [
      ['euer', 'Art der Gewinnermittlung', 'Einnahmenüberschussrechnung', '', 'wahl'],
      ['wj', 'Abweichendes Wirtschaftsjahr', 'Nein', '', 'wahl'],
    ]],
    ['Bauleistungen und Lohnsteuer', '', [
      ['bau', 'Freistellungsbescheinigung für Bauleistungen', 'Leer lassen', 'Reinigung ist hier nicht gemeint', 'leer'],
      ['mitarbeiter', 'Arbeitnehmer', 'Leer lassen', 'Nur wenn du jemanden einstellst', 'leer'],
    ]],
    ['Umsatzsteuer', 'Der wichtigste Teil. Hier zählt der Umsatz, also alle Einnahmen ohne Abzug der Kosten.', [
      ['umsatz1', `Summe der Umsätze ${jahr1}`, euro(umsatz[0]), 'Geschätzt'],
      ['umsatz2', `Summe der Umsätze ${jahr2}`, euro(umsatz[1]), 'Geschätzt'],
      ['ku', 'Kleinunternehmer-Regelung', klein ? 'Wird in Anspruch genommen' : 'Nicht möglich', klein ? 'Im ersten Jahr gilt die Grenze von 25.000 €. Den Verzicht nicht ankreuzen, er bindet dich 5 Jahre' : `Mehr als 25.000 € Umsatz ${jahr1} geschätzt. Bitte beim Finanzamt nachfragen`, 'wahl'],
      ['ist', 'Soll- oder Istversteuerung', klein ? 'Leer lassen' : 'Istversteuerung', klein ? 'Fragt ELSTER trotzdem danach, dann Istversteuerung' : 'Steuer erst, wenn das Geld da ist', klein ? 'leer' : 'wahl'],
      ['ustid', 'Umsatzsteuer-Identifikationsnummer', 'Nein', 'Nur für Geschäfte im EU-Ausland nötig', 'wahl'],
      ['ust1tg', 'Bescheinigung für Gebäudereinigung (USt 1 TG)', 'Nein', 'Nur für Firmen, die selbst Reinigung einkaufen', 'wahl'],
    ]],
  ];
  return { f, objects, beginn, vorschlag: !S.betriebsstart && !!vorschlag, jahr1, jahr2, auto, umsatz, kosten, frueh, abschnitte };
}

route('/fragebogen', async () => {
  const d = await fragebogenDaten();
  const { f, beginn, jahr1, jahr2 } = d;
  const ab = f.ab || {};
  const alle = [];
  const zeile = elsterZeile(ab, alle);
  const teile = d.abschnitte.map(([titel, unter, felder], i) => elsterSchritt(i + 3, titel, unter, felder.map(([id, name, wert, text, art]) => zeile(id, null, name, wert, text, [], art === 'fehlt', art === 'wahl' || art === 'leer')).join(''))).join('');
  const fertig = alle.filter(([id, wert]) => ab[id] === wert).length;
  const stunden = d.objects.some((o) => o.aktiv !== false && !isMonthly(o));
  const geldFeld = (id, label, wert, platzhalter) => `<label>${label}<input id="${id}" data-fb="${id}" type="number" step="0.01" min="0" inputmode="decimal" value="${wert === undefined ? '' : centsInput(wert)}" placeholder="${platzhalter}"></label>`;
  const frist = beginn && fragebogenFrist(beginn);
  render('Fragebogen', `
    <div class="card elz-stand">
      ${fbErledigt() ? `<b>Abgeschickt am ${fmtDate(f.gesendet)}</b><p class="small">Die Steuernummer kommt meist nach 2 bis 6 Wochen mit der Post. Trag sie dann in den Einstellungen ein, damit sie auf deinen Rechnungen steht.</p><a class="btn block" href="#/einstellungen">Steuernummer eintragen</a>`
    : `<div class="row between"><b>Abgeben bis</b><b>${frist ? fmtDate(frist) : 'Beginn fehlt'}</b></div>`}
      <div class="bar"><div id="elzBalken" style="width:${Math.round((fertig / alle.length) * 100)}%"></div></div>
      <div class="muted small"><span id="elzZahl">${fertig} von ${alle.length}</span> eingetragen. Tippe auf den Wert zum Kopieren und auf den Haken, wenn du ihn in ELSTER eingetragen hast.</div>
    </div>
    <h3 class="section">1. Deine Angaben</h3>
    <div class="card elz-karte form">
      <label>Beginn der Tätigkeit<input id="fbBeginn" type="date" value="${beginn}"></label>
      ${d.vorschlag ? '<p class="muted small">Übernommen vom Vertragsbeginn deines Hauses. Stimmt das Datum nicht, ändere es hier.</p>' : ''}
      ${d.frueh ? `<div class="card hint small"><b>Du hast schon am ${fmtDate(d.frueh)} für den Betrieb eingekauft.</b> Material zu kaufen zählt schon als Beginn. Dann gehört dieses Datum hinein, und die Frist läuft ab da.<button type="button" class="btn ghost block mt" id="fbFrueh">${fmtDate(d.frueh)} übernehmen</button></div>` : ''}
      <div class="grid2">${geldFeld('umsatz1', `Umsatz ${jahr1} (€)`, f.umsatz1, centsInput(d.auto[0]))}${geldFeld('umsatz2', `Umsatz ${jahr2} (€)`, f.umsatz2, centsInput(d.auto[1]))}</div>
      <p class="muted small">Leer lassen, dann rechnet die App mit deinen Häusern: ${money(d.auto[0])} und ${money(d.auto[1])}.${stunden ? ' Häuser mit Abrechnung nach Stunden sind nicht dabei, zähl sie selbst dazu.' : ''}</p>
      ${geldFeld('kosten', 'Kosten im Jahr, geschätzt (€)', f.kosten, centsInput(FB_KOSTEN))}
      <p class="muted small">Putzmittel, Versicherung, Fahrten. Ohne Eintrag rechnet die App mit ${money(FB_KOSTEN)}.</p>
      <label>Hast du daneben einen Job?<select id="fbJob"><option value="ja" ${f.job !== 'nein' ? 'selected' : ''}>Ja, ich bin angestellt</option><option value="nein" ${f.job === 'nein' ? 'selected' : ''}>Nein</option></select></label>
      ${f.job === 'nein' ? '' : geldFeld('brutto', 'Jahresbrutto aus dem Job (€)', f.brutto, 'z. B. 30000')}
    </div>
    ${elsterSchritt(2, 'Fragebogen öffnen', '', '<ol class="small elz-liste"><li>Auf <b>www.elster.de</b> anmelden, am besten am Computer. Noch kein Konto? Dann zuerst registrieren, der Brief dauert ein bis zwei Wochen.</li><li>Auf <b>Formulare & Leistungen</b> → <b>Alle Formulare</b>.</li><li><b>Fragebogen zur steuerlichen Erfassung</b> → <b>Einzelunternehmen</b> wählen.</li></ol>')}
    <p class="muted small">In ELSTER kann die Reihenfolge etwas anders sein. Richte dich nach dem Namen des Feldes. Was hier nicht steht, bleibt leer.</p>
    ${teile}
    ${elsterSchritt(d.abschnitte.length + 3, 'Prüfen und absenden', '', `<ol class="small elz-liste"><li>Auf <b>Prüfen</b> tippen und alles noch einmal ansehen.</li><li>Absenden und das Protokoll als PDF speichern.</li></ol>
      <button type="button" class="btn ${fbErledigt() ? 'ghost' : ''} block" id="fbGesendet">${fbErledigt() ? 'Doch noch nicht abgeschickt' : `${icon('check')} Ich habe ihn abgeschickt`}</button>`)}
    <a class="btn ghost block mt" href="#/fragebogen/liste">${icon('printer')} Als PDF oder ausdrucken</a>
    <p class="muted small">Ausfüllhilfe nach deinen Angaben, keine Steuerberatung.</p>
  `, { tab: '', back: true });

  const merken = async (teil) => { S.fragebogen = { ...(S.fragebogen || {}), ...teil }; await saveSettings(); };
  // Neu zeichnen, ohne nach oben zu springen
  const neu = async () => { const y = window.scrollY; await router(); window.scrollTo(0, y); };
  elsterHaken(alle, () => S.fragebogen?.ab, async (haken) => {
    if (haken.beginn && beginn) S.betriebsstart = beginn;
    await merken({ ab: haken });
  });
  $('#fbBeginn').addEventListener('change', async (e) => { S.betriebsstart = e.target.value; await saveSettings(); neu(); });
  $('#fbFrueh')?.addEventListener('click', async () => { S.betriebsstart = d.frueh; await saveSettings(); neu(); });
  $('#fbJob').addEventListener('change', async (e) => { await merken({ job: e.target.value }); neu(); });
  $$('[data-fb]').forEach((el) => el.addEventListener('change', async () => { await merken({ [el.dataset.fb]: el.value === '' ? undefined : Math.max(0, toCents(el.value)) }); neu(); }));
  $('#fbGesendet').addEventListener('click', async () => {
    const jetzt = !fbErledigt();
    if (jetzt && beginn) S.betriebsstart = beginn;
    await merken({ gesendet: jetzt ? today() : '' });
    if (jetzt) { confetti(); toast('🎉 Geschafft'); }
    router();
  });
});

route('/fragebogen/liste', async () => {
  const d = await fragebogenDaten();
  render('Fragebogen-Liste', `
    ${docActionButtons()}
    <div class="doc-wrap"><article class="invoice-doc">
      ${docHeader()}
      <h2 class="inv-title">Fragebogen <span>zur steuerlichen Erfassung</span></h2>
      <p>Ausfüllhilfe für ELSTER, Einzelunternehmen.${d.beginn ? ` Abgeben bis ${fmtDate(fragebogenFrist(d.beginn))}.` : ''}</p>
      ${d.abschnitte.map(([titel, , felder]) => `<h3 class="elz-doc-titel">${titel}</h3><table class="inv-items fb-doc"><thead><tr><th>Feld in ELSTER</th><th>Eintragen</th></tr></thead><tbody>${felder.map(([, name, wert, unter, art]) => `<tr><td>${esc(name)}</td><td>${wert ? (art === 'leer' ? esc(wert) : `<b>${esc(wert)}</b>`) : `Selbst eintragen${unter && art !== 'fehlt' ? `<br><small>${esc(unter)}</small>` : ''}`}</td></tr>`).join('')}</tbody></table>`).join('')}
      <p class="inv-note small">Erstellt am ${fmtDate(today())}. Beträge in Euro, geschätzt. Keine Steuerberatung.</p>
    </article></div>
  `, { tab: '', back: true });
  wireDocButtons('Fragebogen steuerliche Erfassung', 'Ausfüllhilfe Fragebogen zur steuerlichen Erfassung');
});
