// Logik-Test: prüft Rechenregeln, bei denen Fehler nicht sofort auffallen
// (Terminplanung, Rechnungsnummern, Kassenbon-Erkennung, EÜR-Summen).
//
// Start wie beim Smoke-Test: App lokal ausliefern, dann `npm run test:logik`.

const { chromium, devices } = require('playwright');

const BASE = process.env.APP_URL || 'http://localhost:8765/';

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' })).newPage();
  const fehler = [];
  p.on('pageerror', (e) => fehler.push(e.message));
  await p.goto(BASE + '#/');
  await p.waitForTimeout(400);

  const ergebnisse = await p.evaluate(async () => {
    const out = [];
    const pruefe = (name, ist, soll) => out.push({ name, ok: JSON.stringify(ist) === JSON.stringify(soll), ist, soll });
    const wtag = (iso) => new Date(iso + 'T12:00:00').getDay();

    /* Terminplanung */
    const leer = { visits: [], appointments: [] };
    const basis = { aktiv: true, intervallTage: 14, aufgaben: [], wochentag: '' };
    pruefe('Haus ohne Einsatz und ohne Startdatum wird nicht geplant',
      planning({ ...leer, objects: [{ ...basis, id: 'a' }] }).length, 0);
    pruefe('Haus mit Startdatum: erster Termin am Startdatum',
      planning({ ...leer, objects: [{ ...basis, id: 'a', startdatum: '2030-03-04' }] })[0]?.datum, '2030-03-04');
    pruefe('Letzter Einsatz + 14 Tage',
      planning({ ...leer, objects: [{ ...basis, id: 'a' }], visits: [{ objektId: 'a', datum: '2030-03-01' }] })[0]?.datum, '2030-03-15');
    pruefe('Übersprungener Termin setzt den Zyklus neu',
      planning({ ...leer, objects: [{ ...basis, id: 'a', uebersprungen: ['2030-03-15'] }], visits: [{ objektId: 'a', datum: '2030-03-01' }] })[0]?.datum, '2030-03-29');
    pruefe('Nichts vor dem Startdatum planen',
      planning({ ...leer, objects: [{ ...basis, id: 'a', startdatum: '2030-06-01' }], visits: [{ objektId: 'a', datum: '2030-03-01' }] })[0]?.datum >= '2030-06-01', true);
    const mitTag = planning({ ...leer, objects: [{ ...basis, id: 'a', wochentag: 3 }], visits: [{ objektId: 'a', datum: '2030-03-01' }] })[0]?.datum;
    pruefe('Wochentag wird eingehalten (Mittwoch)', wtag(mitTag), 3);
    pruefe('Inaktives Haus wird nicht geplant',
      planning({ ...leer, objects: [{ ...basis, id: 'a', aktiv: false, startdatum: '2030-03-04' }] }).length, 0);
    pruefe('Offener Termin ersetzt die automatische Planung',
      planning({ objects: [{ ...basis, id: 'a', startdatum: '2030-03-04' }], visits: [], appointments: [{ id: 't', objektId: 'a', datum: '2030-03-10', erledigt: false }] }).map((i) => i.type), ['termin']);

    /* Vertragsfristen */
    pruefe('Monate: Monatsende bleibt Monatsende', [monatePlus('2027-02-28', 1), monatePlus('2026-12-31', -3), monatePlus('2027-01-31', 1), monatePlus('2027-05-30', -3), monatePlus('2027-06-15', -3)], ['2027-03-31', '2026-09-30', '2027-02-28', '2027-02-28', '2027-03-15']);
    const vt = (vertrag, heute, extra = {}) => { const f = fristInfo({ vertrag, ...extra }, heute); return [f.art, f.bis || '', f.ende || '', f.warnung]; };
    pruefe('Vertrag: keiner eingetragen', vt(undefined, '2027-01-10'), ['keiner', '', '', false]);
    pruefe('Vertrag: unbefristet, 3 Monate zum Monatsende', vt({ frist: 3, beginn: '2026-01-01' }, '2027-01-10'), ['offen', '', '2027-04-30', false]);
    pruefe('Vertrag: Frist über den Jahreswechsel', vt({ frist: 3, beginn: '2026-01-01' }, '2026-11-30'), ['offen', '', '2027-02-28', false]);
    const jahr = { frist: 3, laufzeit: '12', ende: '2027-12-31' };
    pruefe('Vertrag: Verlängerung, noch viel Zeit', vt(jahr, '2027-06-01'), ['verlaengert', '2027-09-30', '2027-12-31', false]);
    pruefe('Vertrag: Verlängerung, 45 Tage vorher warnen', vt(jahr, '2027-08-16'), ['verlaengert', '2027-09-30', '2027-12-31', true]);
    pruefe('Vertrag: letzter Kündigungstag zählt noch', vt(jahr, '2027-09-30'), ['verlaengert', '2027-09-30', '2027-12-31', true]);
    pruefe('Vertrag: Frist verpasst, nächstes Jahr', vt(jahr, '2027-10-01'), ['verlaengert', '2028-09-30', '2028-12-31', false]);
    pruefe('Vertrag: gesehen heißt keine Warnung', vt(jahr, '2027-09-01', { fristGesehen: '2027-09-30' })[3], false);
    pruefe('Vertrag: gesehen gilt nur für dieses Jahr', vt(jahr, '2028-09-01', { fristGesehen: '2027-09-30' })[3], true);
    pruefe('Vertrag: befristet läuft aus', vt({ frist: 3, laufzeit: '0', ende: '2027-03-31' }, '2027-02-10'), ['befristet', '', '2027-03-31', true]);
    pruefe('Vertrag: gekündigt geht vor', vt(jahr, '2027-06-01', { kuendigung: { zum: '2027-06-20' } }), ['gekuendigt', '', '2027-06-20', true]);
    pruefe('Nach dem Vertragsende wird nichts geplant',
      planning({ ...leer, objects: [{ ...basis, id: 'a', kuendigung: { zum: '2030-03-14' } }], visits: [{ objektId: 'a', datum: '2030-03-01' }] }).length, 0);
    pruefe('Preis gilt seit: letzte Anpassung, sonst erster Einsatz', [preisSeit({ id: 'a', preisHistorie: [{ ab: '2025-01-01' }], preisSeit: '2025-06-01' }, []), preisSeit({ id: 'a' }, [{ objektId: 'a', datum: '2025-03-02' }, { objektId: 'a', datum: '2025-02-02' }])], ['2025-06-01', '2025-02-02']);

    /* Monatsbericht */
    const mg = (id, datum, status, erledigtAm) => ({ id, objektId: 'a', datum, ort: '', text: '', status, erledigtAm });
    const bd = berichtDaten({ objects: [{ id: 'a', kundeId: 'k' }, { id: 'b', kundeId: 'x' }], winter: [],
      visits: [{ objektId: 'a', datum: '2027-03-01' }, { objektId: 'a', datum: '2027-03-31' }, { objektId: 'a', datum: '2027-04-01' }, { objektId: 'b', datum: '2027-03-05' }],
      maengel: [mg('alt', '2027-01-05', 'erledigt', '2027-02-20'), mg('fix', '2027-02-05', 'erledigt', '2027-03-10'), mg('neu', '2027-03-05', 'offen'), mg('spaeter', '2027-03-06', 'erledigt', '2027-04-10'), mg('zukunft', '2027-04-02', 'offen')] }, 'k', '2027-03');
    pruefe('Monatsbericht: nur eigene Häuser und dieser Monat', [bd.haeuser.length, bd.reinigungen], [1, 2]);
    pruefe('Monatsbericht: Mängel mit Stand am Monatsende', bd.haeuser[0].maengel.map((x) => [x.id, x.behoben]), [['fix', true], ['neu', false], ['spaeter', false]]);
    pruefe('Monatsbericht: Fotos über den Monat verteilt', berichtFotos([[{ typ: 'vorher', datum: '1' }, { typ: 'nachher', datum: '1' }], [{ typ: 'nachher', datum: '2' }]], 2).map((x) => x.typ + x.datum), ['nachher1', 'nachher2']);

    /* Rechnungsnummern */
    for (const s of DB.stores) await DB.clear(s);
    pruefe('Erste Nummer im Jahr', await nextNumber('invoices', 'RE', '2030-01-05'), 'RE-2030-001');
    pruefe('Startnummer aus den Einstellungen', await nextNumber('invoices', 'RE', '2030-01-05', 17), 'RE-2030-017');
    await DB.put('invoices', { nummer: 'RE-2030-001' });
    await DB.put('invoices', { nummer: 'RE-2030-002' });
    await DB.put('invoices', { nummer: 'RE-2029-045' });
    pruefe('Fortlaufend im selben Jahr', await nextNumber('invoices', 'RE', '2030-06-01'), 'RE-2030-003');
    pruefe('Neues Jahr beginnt wieder bei 001', await nextNumber('invoices', 'RE', '2031-01-02'), 'RE-2031-001');

    pruefe('Lücke in der Rechnungsnummer wird gefunden',
      nummernLuecken([{ nummer: 'RE-2026-001' }, { nummer: 'RE-2026-003' }, { nummer: 'RE-2026-004' }, { nummer: 'RE-2027-001' }]),
      [{ key: 'RE-2026', fehlend: [2] }]);
    pruefe('Lückenlose Nummern melden nichts', nummernLuecken([{ nummer: 'RE-2026-001' }, { nummer: 'RE-2026-002' }]), []);

    /* Abrechnungsart je Haus */
    pruefe('Standard-Abrechnung ist monatlich', zyklusOf({}), 'monat');
    pruefe('Jährlich nachträglich wird nicht monatlich abgerechnet', monatlichAbgerechnet({ vertrag: { zyklus: 'jahr' } }), false);
    pruefe('Im Voraus wird nicht monatlich abgerechnet', monatlichAbgerechnet({ vertrag: { zyklus: 'voraus' } }), false);

    /* Angebote nachfassen in zwei Stufen */
    const vor = (n) => addDays(today(), -n);
    pruefe('Nachfassen: nach 6 Tagen noch nicht', angebotNachfassen({ status: 'offen', datum: vor(6) }), false);
    pruefe('Nachfassen: erste Nachfrage nach 7 Tagen', angebotNachfassen({ status: 'offen', datum: vor(7) }), true);
    pruefe('Nachfassen: zweite erst 7 Tage nach der ersten', angebotNachfassen({ status: 'offen', datum: vor(20), nachfassStufe: 1, letzteNachfrage: vor(3) }), false);
    pruefe('Nachfassen: zweite Nachfrage fällig', angebotNachfassen({ status: 'offen', datum: vor(20), nachfassStufe: 1, letzteNachfrage: vor(7) }), true);
    pruefe('Nachfassen: nach zwei Nachfragen Schluss', angebotNachfassen({ status: 'offen', datum: vor(40), nachfassStufe: 2, letzteNachfrage: vor(20) }), false);
    pruefe('Dialoge ohne Emojis', ohneEmoji('🎉 Angebot angenommen? ☐ A'), 'Angebot angenommen? ☐ A');

    /* Kassenbon */
    pruefe('Bon mit SUMME-Zeile', parseBon('REWE\nMilch 1,29\nPutzmittel 4,99\nSUMME EUR 6,28\n02.11.2026 10:15'), { betrag: 628, datum: '2026-11-02' });
    pruefe('Bon mit Tausenderpunkt und 2-stelligem Jahr', parseBon('Bauhaus\nHochdruckreiniger 1.249,00\nGesamt 1.249,00\n05.03.26'), { betrag: 124900, datum: '2026-03-05' });
    pruefe('Bon ohne Summe: größter Betrag', parseBon('Kiosk\n2,50\n3,80\n01.01.2027'), { betrag: 380, datum: '2027-01-01' });
    pruefe('Unsinniges Datum wird ignoriert', parseBon('Summe 1,00\n45.19.2026').datum, null);

    /* EÜR */
    for (const s of DB.stores) await DB.clear(s);
    S.steuerRuecklage = 25;
    await DB.put('invoices', { nummer: 'RE-2030-001', status: 'bezahlt', datum: '2030-12-20', bezahltAm: '2031-01-05', summe: 50000 });
    await DB.put('invoices', { nummer: 'RE-2030-002', status: 'bezahlt', datum: '2030-05-01', bezahltAm: '2030-05-10', summe: 30000 });
    await DB.put('invoices', { nummer: 'RE-2030-003', status: 'offen', datum: '2030-06-01', summe: 20000 });
    await DB.put('invoices', { nummer: 'RE-2030-004', status: 'storniert', datum: '2030-06-02', summe: 99900 });
    await DB.put('ausgaben', { datum: '2030-02-01', betrag: 10000, kategorie: 'Reinigungsmittel', privat: 0 });
    await DB.put('ausgaben', { datum: '2030-02-02', betrag: 20000, kategorie: 'Telefon & Internet', privat: 50 });
    await DB.put('ausgaben', { datum: '2030-02-03', betrag: 8000, kategorie: KFZ_KATEGORIE, privat: 0 });
    await DB.put('fahrten', { datum: '2030-03-01', km: 100 });
    const d = await financeData('2030');
    pruefe('Einnahmen nach Zahlungseingang (Dezember-Rechnung erst im Folgejahr)', d.sumE, 30000);
    pruefe('Ausgaben: privater Anteil abgezogen, Tanken nicht doppelt, km × 0,30 €', d.sumA, 10000 + 10000 + 3000);
    pruefe('Gewinn', d.gewinn, 30000 - 23000);
    pruefe('Steuer-Rücklage 25 %', d.ruecklage, 1750);
    pruefe('Kleinunternehmergrenze nach Zahlungseingang (nicht nach Rechnungsdatum)', d.umsatz, 30000);
    pruefe('Offene Rechnungen', d.offen, 20000);
    const d31 = await financeData('2031');
    pruefe('Dezember-Rechnung zählt im Jahr der Zahlung', d31.sumE, 50000);

    /* Ratenzahlung */
    const plan = ratenPlan(10001, 12, '2027-01-15');
    pruefe('Ratenplan: 12 Raten', plan.length, 12);
    pruefe('Ratenplan: Summe bleibt exakt', plan.reduce((s, r) => s + r.betrag, 0), 10001);
    pruefe('Ratenplan: letzte Rate nimmt den Cent-Rest auf', plan[11].betrag, Math.floor(10001 / 12) + (10001 - Math.floor(10001 / 12) * 12));
    pruefe('Ratenplan: erste und letzte Fälligkeit', [plan[0].faellig, plan[11].faellig], ['2027-01-15', '2027-12-15']);
    pruefe('Ratenplan: Monatsende wird geklemmt', ratenPlan(1200, 12, '2027-01-31')[1].faellig, '2027-02-28');
    const teil = { raten: plan.map((r, i) => ({ ...r, bezahltAm: i < 2 ? '2027-02-01' : null })) };
    pruefe('Teilzahlung: Rechnung bleibt offen, nächste Fälligkeit', [ratenStand(teil).status, ratenStand(teil).faellig], ['offen', '2027-03-15']);
    const voll = { raten: plan.map((r) => ({ ...r, bezahltAm: '2027-06-01' })) };
    pruefe('Alle Raten bezahlt: Rechnung bezahlt', ratenStand(voll).status, 'bezahlt');
    for (const s of DB.stores) await DB.clear(s);
    await DB.put('invoices', { nummer: 'RE-2030-010', status: 'offen', datum: '2030-01-01', faellig: '2030-02-01', summe: 1200, kunde: { name: 'R' }, raten: ratenPlan(1200, 12, '2030-02-01').map((r, i) => ({ ...r, bezahltAm: i < 3 ? '2030-03-0' + (i + 1) : (i === 3 ? '2031-01-05' : null) })) });
    const rd = await financeData('2030');
    pruefe('EÜR: jede bezahlte Rate zählt im Monat ihres Eingangs (3 Raten 2030)', rd.sumE, 300);
    pruefe('EÜR: Rate aus 2031 zählt nicht in 2030', rd.einnahmen.length, 3);
    pruefe('Offener Betrag = Summe der unbezahlten Raten', restBetrag({ raten: ratenPlan(1200, 12, '2030-02-01').map((r, i) => ({ ...r, bezahltAm: i < 3 ? 'x' : null })) }), 900);
    for (const s of DB.stores) await DB.clear(s);

    /* Teilzahlungen */
    const tz = { nummer: 'RE-2030-020', status: 'offen', datum: '2030-11-01', faellig: '2030-11-15', summe: 25000, kunde: { name: 'T' }, zahlungen: [{ datum: '2031-01-04', betrag: 5000 }, { datum: '2030-12-01', betrag: 10000 }] };
    Object.assign(tz, zahlungsStand(tz));
    pruefe('Teilzahlungen: Rest bleibt offen', [tz.status, restBetrag(tz)], ['offen', 10000]);
    pruefe('Teilzahlungen: zählen im Jahr ihres Eingangs', [summeIn(zufluesse([tz]), '2030'), summeIn(zufluesse([tz]), '2031')], [10000, 5000]);
    tz.zahlungen.push({ datum: '2031-02-01', betrag: 10000 });
    Object.assign(tz, zahlungsStand(tz));
    pruefe('Teilzahlungen: letzte Zahlung macht die Rechnung bezahlt', [tz.status, tz.bezahltAm, restBetrag(tz)], ['bezahlt', '2031-02-01', 0]);
    pruefe('Teilzahlungen: Summe der Einnahmen = Rechnungsbetrag', zufluesse([tz]).reduce((s, z) => s + z.betrag, 0), 25000);
    pruefe('Rechnung ohne Teilzahlung zählt wie bisher', zufluesse([{ nummer: 'X', status: 'bezahlt', bezahltAm: '2030-05-01', datum: '2030-04-01', summe: 700 }]).map((z) => [z.datum, z.betrag, z.nummer]), [['2030-05-01', 700, 'X']]);

    /* QR-Code zum Überweisen */
    pruefe('IBAN-Prüfziffer', [ibanOk('DE02 1203 0000 0000 2020 51'), ibanOk('DE03120300000000202051'), ibanOk('')], [true, false, false]);
    const konto = { inhaber: 'Jörg Müller', iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001' };
    pruefe('GiroCode-Inhalt', giroDaten(konto, 25050, 'Rechnung RE-2030-020'), 'BCD\n002\n1\nSCT\nBYLADEM1001\nJörg Müller\nDE02120300000000202051\nEUR250.50\n\n\nRechnung RE-2030-020');
    pruefe('GiroCode: eigener Kontoinhaber geht vor', giroDaten({ ...konto, kontoinhaber: 'Pure Toth' }, 100, 'x').split('\n')[5], 'Pure Toth');
    pruefe('GiroCode: kein Code bei falscher IBAN oder 0 €', [giroDaten({ ...konto, iban: 'DE03120300000000202051' }, 100, 'x'), giroDaten(konto, 0, 'x')], [null, null]);

    /* Sicherung in Stücken */
    const lang = 'ab😀c😀😀d';
    pruefe('Sicherung: Stücke zerschneiden keine Emojis', [[...stuecke(lang, 3)].join(''), [...stuecke(lang, 3)].every((x) => x.isWellFormed())], [lang, true]);

    /* Gewinn pro Haus: Fahrtkosten aus dem Fahrtenbuch, Material nach Stunden */
    for (const s of DB.stores) await DB.clear(s);
    const j = String(new Date().getFullYear());
    const h1 = await DB.put('objects', { kundeId: 'k', strasse: 'A', abrechnung: 'monat', monatspauschale: 10000, aktiv: true, aufgaben: [] });
    const h2 = await DB.put('objects', { kundeId: 'k', strasse: 'B', abrechnung: 'monat', monatspauschale: 10000, aktiv: true, aufgaben: [] });
    await DB.put('visits', { objektId: h1.id, datum: `${j}-01-10`, stunden: 3 });
    await DB.put('visits', { objektId: h2.id, datum: `${j}-01-11`, stunden: 1 });
    await DB.put('fahrten', { datum: `${j}-01-10`, km: 100, objektIds: [h1.id, h2.id] });
    await DB.put('ausgaben', { datum: `${j}-01-05`, betrag: 4000, kategorie: 'Reinigungsmittel', privat: 0 });
    await DB.put('invoices', { nummer: `RE-${j}-001`, status: 'bezahlt', datum: `${j}-01-31`, bezahltAm: `${j}-02-05`, summe: 20000, kundeId: 'k', kunde: { name: 'K' }, positionen: [{ objektId: h1.id, betrag: 10000 }, { objektId: h2.id, betrag: 10000 }] });
    const an = await analyticsData(j);
    const r1 = an.houses.find((h) => h.o.id === h1.id);
    pruefe('Gewinn pro Haus: Fahrtkosten je zur Hälfte (100 km × 0,30 € / 2)', r1.fahrt, 1500);
    pruefe('Gewinn pro Haus: Material nach Stundenanteil (3 von 4 Std.)', r1.material, 3000);
    pruefe('Gewinn pro Haus: Ergebnis nach Kosten', r1.ergebnis, 10000 - 1500 - 3000);
    pruefe('Gewinn pro Haus: Stundenlohn nach Kosten', r1.wageNetto, Math.round(5500 / 3));

    /* Ausgabe einem Haus zugeordnet: zählt direkt dort, wird nicht verteilt */
    await DB.put('ausgaben', { datum: `${j}-02-05`, betrag: 2000, kategorie: 'Reinigungsmittel', privat: 0, objektId: h2.id, fotoAnzahl: 1 });
    const an2 = await analyticsData(j);
    pruefe('Haus-Zuordnung: Ausgabe zählt direkt beim Haus', an2.houses.find((h) => h.o.id === h2.id).direkt, 2000);
    pruefe('Haus-Zuordnung: anderes Haus unverändert', an2.houses.find((h) => h.o.id === h1.id).material, 3000);

    /* Jahresabschluss-Assistent */
    const pr = jahresabschlussPruefung(j, await financeData(j), await DB.all('invoices'), await DB.all('visits'));
    pruefe('Jahresabschluss: sieben Prüfpunkte', pr.length, 7);
    pruefe('Jahresabschluss: Rechnungsnummern lückenlos erkannt', pr[0].ok, true);
    pruefe('Jahresabschluss: fehlendes Belegfoto erkannt', pr[1].ok, false);
    pruefe('Jahresabschluss: unvollständiges Fahrtenbuch erkannt', pr[4].ok, false);
    pruefe('Jahresabschluss: unter der Kleinunternehmergrenze', pr[5].ok, true);

    for (const s of DB.stores) await DB.clear(s);
    return out;
  });

  for (const e of ergebnisse) console.log(`${e.ok ? '✓' : '✗'} ${e.name}${e.ok ? '' : `\n    ist:  ${JSON.stringify(e.ist)}\n    soll: ${JSON.stringify(e.soll)}`}`);
  const falsch = ergebnisse.filter((e) => !e.ok).length;
  console.log(`\n${ergebnisse.length - falsch}/${ergebnisse.length} richtig${fehler.length ? `\nFehler: ${fehler.join(' | ')}` : ''}`);
  await b.close();
  process.exitCode = falsch || fehler.length ? 1 : 0;
})();
