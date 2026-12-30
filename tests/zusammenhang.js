// Zusammenhang-Test: spielt mit verstellter Uhr ein Betriebsjahr durch, alles über die echten Seiten und Knöpfe.
// Nach jedem Schritt wird geprüft, ob er überall ankommt (Startseite, Plan, Widget, Rechnung, Buchhaltung …).
//
// Start wie beim Smoke-Test: App lokal ausliefern, dann `npm run test:zusammenhang`.

process.env.TZ = 'Europe/Berlin';
const { chromium, devices } = require('playwright');

const BASE = process.env.APP_URL || 'http://localhost:8765/';

async function spiel(b, name, ablauf) {
  const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce', acceptDownloads: true })).newPage();
  p.setDefaultTimeout(4000);
  let gut = 0;
  const falsch = [];
  let kapitel = '';
  p.on('pageerror', (e) => falsch.push(`${kapitel}: JavaScript-Fehler: ${e.message}`));
  await p.route(/nominatim|open-meteo|osrm/, (r) => r.abort());
  await p.addInitScript(() => {
    window.dialoge = [];
    new MutationObserver(() => {
      const h = document.querySelector('.frage-huelle:not(.beantwortet)');
      if (!h) return;
      h.classList.add('beantwortet');
      window.dialoge.push(h.innerText.replace(/\s+/g, ' '));
      const ein = h.querySelector('.frage-eingabe');
      if (ein) ein.value = 'LÖSCHEN';
      setTimeout(() => h.querySelector('[data-act=ok]').click(), 0);
    }).observe(document, { childList: true, subtree: true });
  });
  const warte = (ms = 250) => p.waitForTimeout(ms);
  const pruefe = (name, ist, soll) => {
    if (JSON.stringify(ist) === JSON.stringify(soll)) gut++;
    else falsch.push(`${kapitel}: ${name}\n    ist:  ${JSON.stringify(ist)}\n    soll: ${JSON.stringify(soll)}`);
  };
  const enthaelt = (name, text, teil, soll = true) => {
    if (text.replace(/\s+/g, ' ').includes(teil) === soll) gut++;
    else falsch.push(`${kapitel}: ${name}: „${teil}“ ${soll ? 'fehlt' : 'steht da, sollte aber nicht'} in:\n    ${text.replace(/\s+/g, ' ').slice(0, 500)}`);
  };
  const geh = async (hash) => { await p.goto('about:blank'); await p.goto(`${BASE}#${hash}`); await warte(330); };
  const text = async (hash, sel = 'main') => { await geh(hash); return p.innerText(sel); };
  const uhr = (iso) => p.clock.setFixedTime(new Date(iso));
  const db = (fn, arg) => p.evaluate(fn, arg);
  const setze = (felder) => p.evaluate((fs) => {
    for (const [name, wert] of Object.entries(fs)) {
      const el = document.querySelector(`main [name="${name}"]`);
      if (!el) throw new Error(`Feld ${name} fehlt`);
      if (el.type === 'checkbox') el.checked = wert; else el.value = wert;
      if (el.type !== 'checkbox' && el.value !== String(wert)) throw new Error(`Feld ${name}: „${wert}“ nicht möglich`);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, felder);
  const senden = async (ms = 550) => { await p.evaluate(() => { const f = [...document.querySelectorAll('main form')].find((x) => x.querySelector('[type=submit]')); f.requestSubmit(f.querySelector('[type=submit]')); }); await warte(ms); };
  const klick = async (sel, ms = 450) => { await p.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error(`Knopf ${s} fehlt`); e.click(); }, sel); await warte(ms); };
  const unterschreiben = async (sel) => {
    await klick(sel);
    const r = await p.locator('.sig-box').boundingBox();
    await p.mouse.move(r.x + 40, r.y + 50); await p.mouse.down(); await p.mouse.move(r.x + 160, r.y + 90, { steps: 4 }); await p.mouse.up();
    await klick('.sheet [data-act=ok]');
  };
  const schritt = async (name, fn) => {
    kapitel = name;
    try { await fn(); } catch (e) { falsch.push(`${name}: ABGEBROCHEN: ${e.message.split('\n')[0]}`); }
  };
  const hausId = (strasse) => db(async (s) => (await DB.all('objects')).find((o) => o.strasse === s)?.id, strasse);
  const einrichten = async (tag) => {
    await uhr(`${tag}T09:00:00`);
    await geh('/');
    await db(async () => { for (const s of DB.stores) await DB.clear(s); await DB.put('settings', { id: 'main', firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'Hauptstr. 1', plzOrt: '67105 Schifferstadt', steuernummer: '1/2/3', iban: 'DE02120300000000202051', bank: 'Sparkasse', zahlungsziel: 14, kalkV3: true, einfuehrung: true, einfuehrungVersion: 99 }); });
    await p.reload(); await warte();
  };
  await ablauf({ p, warte, pruefe, enthaelt, geh, text, uhr, db, setze, senden, klick, unterschreiben, schritt, hausId, einrichten, falsch });
  await p.context().close();
  return { name, gut, falsch };
}

/* ---------- Teil 1: ein ganzes Jahr, vom Angebot bis zur Kündigung ---------- */
async function jahr({ p, warte, pruefe, enthaelt, geh, text, uhr, db, setze, senden, klick, unterschreiben, schritt, hausId }) {
  let A; let K; let C; let J;

  await schritt('1 Einrichten', async () => {
    await uhr('2026-03-02T09:00:00');
    await geh('/');
    await db(async () => { for (const s of DB.stores) await DB.clear(s); await DB.put('settings', { id: 'main', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99 }); });
    await p.reload(); await warte();
    enthaelt('Startseite weist auf fehlende Firmendaten hin', await text('/'), 'Firmendaten fehlen');
    await geh('/einstellungen');
    await setze({ firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'Hauptstr. 1', plzOrt: '67105 Schifferstadt', steuernummer: '1/2/3', bank: 'Sparkasse', iban: 'DE02120300000000202051', zahlungsziel: '14' });
    await senden();
    enthaelt('Hinweis ist weg', await text('/'), 'Firmendaten fehlen', false);
  });

  await schritt('2 Angebot bis Auftrag', async () => {
    await geh('/angebot/neu');
    await setze({ kundeId: '__neu', eName: 'Hausverwaltung Rhein', eAnsprech: 'Frau Meier', eStrasse: 'Verwalterweg 2', ePlzOrt: '67059 Ludwigshafen', strasse: 'Musterweg 5', plzOrt: '67105 Schifferstadt', intervall: '7' });
    await senden();
    const a = await db(async () => (await DB.all('angebote'))[0]);
    enthaelt('Angebot in der Liste', await text('/angebote'), a.nummer);
    await geh(`/angebot/${a.id}`);
    await klick('[data-annehmen="A"]', 700);
    A = await hausId('Musterweg 5');
    const o = await db((id) => DB.get('objects', id), A);
    K = o.kundeId;
    pruefe('Preis aus dem Angebot am Haus', o.monatspauschale, a.monatspreis);
    pruefe('Rhythmus aus dem Angebot am Haus', o.intervallTage, 7);
    enthaelt('Auftraggeber angelegt', await text('/kunden'), 'Hausverwaltung Rhein');
    enthaelt('Startseite mahnt keine Unterschrift an (Verträge gehen auf Papier raus)', await text('/'), 'Unterschrift des Auftraggebers', false);
    enthaelt('Vertrag ohne Beginn gilt nicht als laufend', await text(`/objekt/${A}/fristen`, '.frist-stand'), 'Läuft unbefristet', false);
  });

  await schritt('3 Haus, Vertrag, Schlüssel', async () => {
    await geh(`/objekt/${A}/bearbeiten`);
    await setze({ startdatum: '2026-03-04', wochentag: '3', uhrzeit: '10:00', monatspauschale: '250', winterAbrechnung: 'einsatz', winterPreis: '30', zugang: 'Code 4711' });
    await senden();
    pruefe('Erste Reinigung am Mittwoch, 4. März', await db(async () => planning(await loadAll()).map((x) => [x.datum, x.uhrzeit])), [['2026-03-04', '10:00']]);
    await geh(`/objekt/${A}/vertrag`);
    await setze({ beginn: '2026-03-01', frist: '3' });
    await warte(); await unterschreiben('#signAG'); await unterschreiben('#signAN');
    enthaelt('Vertragsliste: unbefristet, 3 Monate', await text('/vertraege'), 'endet er am 30.06.2026');
    pruefe('Unterschriebener Vertrag: Frist gesperrt', await db(async (id) => { location.hash = `#/objekt/${id}/fristen`; await new Promise((r) => setTimeout(r, 300)); return document.querySelector('[name=frist]').disabled; }, A), true);
    await geh(`/schluessel/neu?objekt=${A}`); await setze({ nummer: '12', ort: 'Haken 3' }); await senden();
    enthaelt('Haus zeigt den Schlüssel', (await geh(`/objekt/${A}`), await klick('#hausDetails summary'), await p.innerText('main')), '1 Schlüssel bei dir');
  });

  await schritt('4 Weitere Auftraggeber', async () => {
    await geh('/kunde/neu'); await setze({ name: 'Eigentümer Klein', strasse: 'Kleinweg 1', plzOrt: '67105 Schifferstadt' }); await senden();
    await geh('/objekt/neu');
    const klein = await db(async () => (await DB.all('customers')).find((c) => c.name === 'Eigentümer Klein').id);
    await setze({ kundeId: klein, strasse: 'Stundenweg 7', plzOrt: '67105 Schifferstadt', abrechnung: 'stunde', stundensatz: '30', intervallTage: '14', startdatum: '2026-03-05', aktiv: true }); await senden();
    C = await hausId('Stundenweg 7');
    pruefe('Plan nach Datum sortiert', await db(async () => planning(await loadAll()).map((x) => x.datum)), ['2026-03-04', '2026-03-05']);
  });

  await schritt('5 Arbeitstag mit Stoppuhr', async () => {
    await uhr('2026-03-03T19:00:00');
    enthaelt('Vorabend: Morgen-Hinweis', await text('/'), 'Morgen 1 Termin');
    await uhr('2026-03-04T10:00:00');
    let t = await text('/', '.jetzt');
    enthaelt('Heute dran', t, 'Heute dran'); enthaelt('Haus steht oben', t, 'Musterweg 5'); enthaelt('Türcode steht dabei', t, 'Code 4711');
    enthaelt('Tour zeigt das Haus', await text('/tour'), 'Musterweg 5');
    pruefe('Widget: Haus zuerst', await db(async () => (await widgetDaten()).plan.map((x) => x.name)), ['Musterweg 5', 'Stundenweg 7']);
    await geh('/'); await klick('.jetzt [data-start]');
    enthaelt('Startseite: Zeit läuft', await p.innerText('.jetzt'), 'Läuft gerade');
    pruefe('Widget: Zeit läuft', await db(async () => (await widgetDaten()).timer?.name), 'Musterweg 5');
    await uhr('2026-03-04T11:30:00');
    await p.reload(); await warte(400);
    await klick('#jetztFertig', 700);
    pruefe('Zeit übernommen', await db(() => ['von', 'bis', 'stunden'].map((n) => document.querySelector(`main [name=${n}]`).value)), ['10:00', '11:30', '1.5']);
    await senden(800);
    pruefe('Nächster Termin eingetragen', await db(async () => (await DB.all('appointments')).filter((x) => !x.erledigt).map((x) => [x.datum, x.uhrzeit])), [['2026-03-11', '10:00']]);
    t = await text('/', '.jetzt');
    enthaelt('Danach: heute alles geschafft', t, 'Alles geschafft'); enthaelt('Als Nächstes das andere Haus', t, 'Stundenweg 7');
    pruefe('Widget: jetzt das andere Haus', await db(async () => { const d = await widgetDaten(); return [d.timer, d.plan[0].name]; }), [null, 'Stundenweg 7']);
    enthaelt('Haus: heute gereinigt', await text(`/objekt/${A}`, '.haus-stats'), 'Heute');
  });

  const einsatz = async (haus, tag, von, bis, ohneTermin = false) => {
    await uhr(`${tag}T${bis}:00`);
    const termin = ohneTermin ? '' : await db(async ([h, d]) => (await DB.by('appointments', 'objektId', h)).find((x) => !x.erledigt && x.datum === d)?.id || '', [haus, tag]);
    await geh(`/einsatz/neu?objekt=${haus}${termin ? `&termin=${termin}` : ''}&von=${von}&bis=${bis}`);
    await senden(650);
  };
  await schritt('5b Einsatz ohne Termin erfasst', async () => {
    const nr = (f) => db(f, A);
    pruefe('Reinigung am Vortag: Termin wird mit erledigt', await nr(async () => [
      passendeTermine([{ datum: '2026-03-11' }], '2026-03-10', 7).length, passendeTermine([{ datum: '2026-03-18' }], '2026-03-10', 7).length,
      passendeTermine([{ datum: '2026-03-04' }, { datum: '2026-03-11' }, { datum: '2026-03-18' }], '2026-03-12', 7).length,
      passendeTermine([{ datum: '2026-03-11', typ: 'besichtigung' }], '2026-03-11', 7).length]), [1, 0, 2, 0]);
  });

  await schritt('6 Der Rest vom März', async () => {
    await einsatz(C, '2026-03-05', '13:00', '15:00');
    for (const t of ['11', '18', '25']) await einsatz(A, `2026-03-${t}`, '10:00', '11:30');
    await einsatz(C, '2026-03-19', '13:00', '14:30');
    pruefe('Kein Termin doppelt', await db(async () => (await DB.all('appointments')).filter((x) => !x.erledigt).map((x) => x.datum).sort()), ['2026-04-01', '2026-04-02']);
    pruefe('Jeder erledigte Termin kennt seinen Einsatz', await db(async () => { const v = new Set((await DB.all('visits')).map((x) => x.id)); return (await DB.all('appointments')).filter((x) => x.erledigt && !v.has(x.visitId)).length; }), 0);
    await uhr('2026-03-12T06:30:00');
    await geh('/winter/neu'); await setze({ objektId: A, datum: '2026-03-12', von: '05:30' }); await senden();
    await geh('/mangel/neu'); await setze({ objektId: A, datum: '2026-03-12', ort: 'Keller', text: 'Licht defekt' }); await senden();
    const m = await db(async () => (await DB.all('maengel'))[0].id);
    enthaelt('Haus zeigt offenen Mangel', await text(`/objekt/${A}`), 'Offene Mängel (1)');
    await uhr('2026-03-20T12:00:00'); await geh(`/mangel/${m}`); await klick('#done');
    enthaelt('Behobener Mangel verschwindet beim Haus', await text(`/objekt/${A}`), 'Offene Mängel', false);
  });

  let R1;
  await schritt('7 Monatsabschluss März', async () => {
    await uhr('2026-04-01T08:00:00');
    let t = await text('/');
    enthaelt('Startseite: Rechnungen für März', t, 'Rechnungen für März 2026');
    enthaelt('Monatsabschluss: zwei fehlen', await text('/monatsabschluss?monat=2026-03'), '2 fehlen noch');
    await geh(`/rechnung/neu?kunde=${K}&monat=2026-03`); await senden(700);
    R1 = await db(async (k) => (await DB.all('invoices')).find((i) => i.kundeId === k), K);
    pruefe('Summe: Pauschale 250 € + Winterdienst 30 €', [R1.summe, R1.faellig, R1.nummer], [28000, '2026-04-15', 'RE-2026-001']);
    pruefe('Alle vier Einsätze und der Winterdienst sind abgerechnet', await db(async (id) => [(await DB.all('visits')).filter((v) => v.rechnungId === id).length, (await DB.all('winter')).filter((v) => v.rechnungId === id).length], R1.id), [4, 1]);
    const klein = await db(async (id) => (await DB.get('objects', id)).kundeId, C);
    await geh(`/rechnung/neu?kunde=${klein}&monat=2026-03`); await senden(700);
    const R2 = await db(async (k) => (await DB.all('invoices')).find((i) => i.kundeId === k), klein);
    pruefe('Nach Stunden: 3,5 h × 30 €', [R2.summe, R2.nummer], [10500, 'RE-2026-002']);
    enthaelt('Monatsabschluss: beide erstellt', await text('/monatsabschluss?monat=2026-03'), '2 von 2 Rechnungen erstellt');
    t = await text('/');
    enthaelt('Startseite: März ist erledigt', t, 'Rechnungen für März 2026', false);
    enthaelt('Rechnungsliste: offen 385 €', await text('/rechnungen'), '385,00 €');
    await geh(`/kunde/${K}/monatsbericht?monat=2026-03`);
    t = await p.innerText('.bericht');
    enthaelt('Bericht: vier Reinigungen', t, '4 Reinigungen'); enthaelt('Bericht: Winterdienst', t, '1 Winterdienst'); enthaelt('Bericht: Mangel behoben', t, '1 Mangel behoben');
    pruefe('Bericht findet die Rechnung (Pauschale)', await p.locator('#mitRechnung').count(), 1);
    await geh(`/kunde/${klein}/monatsbericht?monat=2026-03`);
    pruefe('Bericht findet die Rechnung (nach Stunden)', await p.locator('#mitRechnung').count(), 1);
    enthaelt('Leistungsnachweis: gleiche Stunden wie Einsätze', await text(`/objekt/${A}/nachweis?monat=2026-03`), '6 Std.');
    // Abgerechneter Einsatz lässt sich nicht löschen
    const v = await db(async (id) => (await DB.by('visits', 'objektId', id))[0].id, A);
    await geh(`/einsatz/${v}`); pruefe('Abgerechneter Einsatz hat keinen Löschen-Knopf', await p.locator('#del').count(), 0);
  });

  await schritt('8 Teilzahlung, Mahnung, Rest', async () => {
    await uhr('2026-04-10T09:00:00');
    await geh(`/rechnung/${R1.id}`); await klick('#teil');
    await p.locator('.sheet input[inputmode=decimal], .sheet input[type=number]').first().fill('100');
    await p.locator('.sheet .btn:not(.ghost)').last().click(); await warte(500);
    enthaelt('Rechnung: 180 € offen', await text(`/rechnung/${R1.id}`), 'offen 180,00 €');
    pruefe('Buchhaltung: 100 € eingenommen', await db(async () => { const d = await financeData('2026'); return [d.sumE, d.offen]; }), [10000, 28500]);
    enthaelt('Startseite April: 100 € eingenommen', await text('/', '.kpi-grid'), '100,00 €');
    await uhr('2026-04-20T09:00:00');
    enthaelt('Startseite: zwei überfällig', await text('/'), '2 Rechnungen sind überfällig');
    enthaelt('Mahnung nur über den Rest', await text(`/rechnung/${R1.id}/mahnung`, '.invoice-doc'), 'Offener Betrag 180,00 €');
    await db(() => { window.print = () => {}; }); await klick('#print', 600);
    enthaelt('Rechnung kennt die Erinnerung und bietet Stufe 1 an', await text(`/rechnung/${R1.id}`), '1. Mahnung');
    await klick('#paid', 700);
    pruefe('Bezahlt, Einnahme genau einmal gezählt', await db(async (id) => [(await DB.get('invoices', id)).status, (await financeData('2026')).sumE], R1.id), ['bezahlt', 28000]);
    enthaelt('Startseite: nur noch eine überfällig', await text('/'), '1 Rechnung ist überfällig');
    await geh(`/rechnung/${R1.id}/mahnung`); pruefe('Bezahlte Rechnung ist nicht mehr mahnbar', await db(() => location.hash), `#/rechnung/${R1.id}`);
  });

  await schritt('9 Ausgaben und Fahrten', async () => {
    await geh('/ausgabe/neu'); await setze({ beschreibung: 'Reiniger', betrag: '20', datum: '2026-04-20' }); await senden();
    await geh('/fahrt/neu'); await setze({ datum: '2026-04-20', km: '10' }); await senden();
    pruefe('Gewinn = 280 − 20 − 3', await db(async () => (await financeData('2026')).gewinn), 25700);
    for (const s of ['/finanzen', '/buchhaltung']) enthaelt(`${s} zeigt denselben Gewinn`, (await text(s)).replace(',00', ''), '257');
    const g = await db(async () => { const an = await analyticsData('2026'); return Object.keys(an).join(); });
    if (process.env.DEBUG) console.log('Auswertung:', g, (await text('/auswertung')).replace(/\s+/g, ' ').slice(0, 600));
  });

  await schritt('10 Preisanpassung', async () => {
    await geh('/preise');
    await db(([a]) => { const f = document.querySelector('#f'); f.ab.value = '2026-06-01'; document.querySelector(`.neu[data-o="${a}"]`).value = '270'; }, [A]);
    await senden();
    enthaelt('Vertragsliste zeigt den neuen Preis', await text('/vertraege'), 'Ab 01.06.2026: 270,00 €');
    pruefe('Mai alter Preis, Juni neuer Preis', await db(async (id) => { const o = await DB.get('objects', id); return [priceFor(o, '2026-05'), priceFor(o, '2026-06')]; }, A), [25000, 27000]);
    await uhr('2026-06-01T08:00:00'); await geh('/');
    pruefe('Am Stichtag übernommen, Mai bleibt alt', await db(async (id) => { const o = await DB.get('objects', id); return [o.monatspauschale, priceFor(o, '2026-05'), priceFor(o, '2026-06'), preisSeit(o, [])]; }, A), [27000, 25000, 27000, '2026-06-01']);
    await geh(`/rechnung/neu?kunde=${K}&monat=2026-05`);
    enthaelt('Mai-Rechnung mit altem Preis', await p.innerText('#total'), '250,00 €');
    await geh(`/rechnung/neu?kunde=${K}&monat=2026-06`);
    enthaelt('Juni-Rechnung mit neuem Preis', await p.innerText('#total'), '270,00 €');
  });

  await schritt('11 Urlaub', async () => {
    await einsatz(A, '2026-06-03', '10:00', '11:30', true);
    pruefe('Alter offener Termin ist mit erledigt', await db(async (id) => (await DB.by('appointments', 'objektId', id)).filter((a) => !a.erledigt).map((a) => a.datum), A), ['2026-06-10']);
    await geh('/abwesenheit'); await setze({ von: '2026-06-08', bis: '2026-06-14' }); await senden(700);
    pruefe('Termin auf Mittwoch nach dem Urlaub verschoben', await db(async (id) => planning(await loadAll()).filter((x) => x.objektId === id).map((x) => x.datum), A), ['2026-06-17']);
  });

  await schritt('12 Jahresrechnung mit Raten', async () => {
    await uhr('2026-06-05T09:00:00');
    await geh('/objekt/neu'); await setze({ kundeId: K, strasse: 'Jahresallee 9', plzOrt: '67105 Schifferstadt', abrechnung: 'monat', monatspauschale: '100', aktiv: true }); await senden();
    J = await hausId('Jahresallee 9');
    await geh(`/objekt/${J}/vertrag`); await setze({ beginn: '2027-01-18', zyklus: 'voraus' }); await warte(300);
    enthaelt('Haus fehlt in der Monatsrechnung nicht heimlich: Warnung kommt', await text('/monatsabschluss?monat=2026-11'), 'Jahresrechnung 2027 vorbereiten');
    enthaelt('Ohne Winterdienst: Weg zur Einstellung', await text(`/objekt/${J}/jahresrechnung?jahr=2027&modus=voraus`), 'beim Haus ändern');
    await geh(`/objekt/${J}/bearbeiten`); await setze({ winterAbrechnung: 'pauschal' }); await senden();
    enthaelt('Winterdienst im Preis: Hinweis im Formular', await text(`/objekt/${J}/jahresrechnung?jahr=2027&modus=voraus`), 'Winterdienst ist im Preis enthalten');
    enthaelt('Vertrag: Winterdienst in der Pauschale', await text(`/objekt/${J}/vertrag`, '.doc-wrap'), 'in der monatlichen Pauschale enthalten');
    await geh(`/objekt/${J}/jahresrechnung?jahr=2027&modus=voraus`);
    await setze({ zahlung: 'raten', ersteRate: '2027-01-18' }); await senden(700);
    const r = await db(async () => (await DB.all('invoices')).find((i) => i.raten));
    pruefe('Januar anteilig (14 von 31 Tagen), dann 11 volle Monate', [r.raten.length, r.raten[0].betrag, r.summe], [12, 4516, 114516]);
    enthaelt('Winterdienst steht auf der Jahresrechnung', await text(`/rechnung/${r.id}`, '.invoice-doc'), 'Winterdienst inklusive');
    pruefe('Zweite Rate einen Monat später', r.raten[1].faellig, '2027-02-18');
    enthaelt('Monatsabschluss kennt die Jahresrechnung', await text('/monatsabschluss?monat=2026-11'), 'Rechnung erstellt');
    enthaelt('Auswahl zeigt fertige Jahresrechnung', await text('/jahresrechnung?jahr=2027'), `Schon erstellt: ${r.nummer}`);
    enthaelt('Knopf auf der Rechnungsseite', await text('/rechnungen'), 'Jahresrechnung erstellen');
    await uhr('2027-02-20T09:00:00'); await geh(`/rechnung/${r.id}`);
    await klick('[data-rate="1"]', 600);
    pruefe('Rate zählt im Jahr der Zahlung', await db(async () => [(await financeData('2027')).sumE, (await financeData('2026')).sumE]), [4516, 28000]);
    enthaelt('Mahnung nur über die überfällige Rate', await text(`/rechnung/${r.id}/mahnung`, '.invoice-doc'), 'Offener Betrag 100,00 €');
    await uhr('2026-06-05T09:00:00');
  });

  await schritt('13 Löschen und Zurückholen', async () => {
    await geh(`/rechnung/${R1.id}`);
    const vor = await db(async () => [(await financeData('2026')).sumE, (await DB.all('visits')).filter((v) => v.rechnungId).length]);
    await klick('#loeschen', 600);
    pruefe('Gelöscht: Einnahme und Verknüpfung weg', await db(async () => [(await financeData('2026')).sumE, (await DB.all('visits')).filter((v) => v.rechnungId).length]), [0, 2]);
    await geh('/papierkorb'); await klick('[data-zurueck]', 600);
    pruefe('Zurückgeholt: alles wie vorher', await db(async () => [(await financeData('2026')).sumE, (await DB.all('visits')).filter((v) => v.rechnungId).length]), vor);
    await geh(`/objekt/${A}/bearbeiten`); await klick('#del', 600);
    pruefe('Haus mit abgerechneten Einsätzen bleibt', await db(async (id) => !!(await DB.get('objects', id)), A), true);
  });

  await schritt('14 Kündigung', async () => {
    await uhr('2026-06-18T09:00:00');
    await geh(`/objekt/${A}/fristen`);
    await setze({ gekuendigt: true, am: '2026-06-18', zum: '2026-09-30' }); await senden(700);
    if (process.env.DEBUG) console.log(await db(async (id) => [dialoge, location.hash, JSON.stringify((await DB.get('objects', id)).kuendigung), [...document.querySelectorAll('main :invalid')].map((e) => e.name + ' ' + e.validationMessage), document.querySelector('#toast').innerText], A));
    await uhr('2026-09-10T09:00:00');
    enthaelt('Startseite warnt im letzten Monat', await text('/'), 'Vertrag endet am 30.09.2026');
    enthaelt('Schlüssel noch zurückgeben', await text(`/objekt/${A}/fristen`), 'Noch 1 Schlüssel zurückgeben');
    await einsatz(A, '2026-09-30', '10:00', '11:30');
    pruefe('Nach Vertragsende kein neuer Termin', await db(async (id) => planning(await loadAll()).filter((x) => x.objektId === id && x.datum > '2026-09-30').map((x) => x.datum), A), []);
    enthaelt('September wird noch abgerechnet', await text('/monatsabschluss?monat=2026-09'), 'Rechnung vorbereiten');
    await uhr('2026-11-02T09:00:00');
    enthaelt('Startseite: Vertrag beendet', await text('/'), 'Vertrag ist seit 30.09.2026 beendet');
    await geh(`/rechnung/neu?kunde=${K}&monat=2026-10&objekt=${A}`);
    enthaelt('Oktober: keine Pauschale mehr', await p.innerText('#total'), '270,00', false);
    await geh(`/objekt/${A}/fristen`); await klick('#pause', 600);
    enthaelt('Pausiert: Startseite ruhig', await text('/'), 'Vertrag ist seit', false);
    enthaelt('Schlüsselliste mahnt zur Rückgabe', await text('/schluessel'), 'Dieses Haus betreust du nicht mehr');
    const s = await db(async () => (await DB.all('schluessel'))[0].id);
    await geh(`/schluessel/${s}`); await klick('#zurueck', 700);
    enthaelt('Rückgabeprotokoll', await p.innerText('.invoice-doc'), 'Rückgabe');
  });

  await schritt('15 Monat vor dem Start', async () => {
    enthaelt('Februar 2026 (vor Vertragsbeginn) wird nicht abgerechnet', await text('/monatsabschluss?monat=2026-02'), 'Rechnung vorbereiten', false);
  });

  await schritt('16 Sicherung', async () => {
    const stand = () => db(async () => { const r = {}; for (const s of DB.stores) r[s] = (await DB.all(s)).map((x) => JSON.stringify(x, (k, v) => (v instanceof Blob ? v.size : ['letzteSicherung', 'einfuehrungVersion'].includes(k) ? undefined : v))).sort(); return r; });
    const vor = await stand();
    const json = await db(() => buildBackupJson());
    await db(async () => { for (const s of DB.stores) await DB.clear(s); });
    await geh('/einstellungen');
    await p.setInputFiles('#import', { name: 'sicherung.json', mimeType: 'application/json', buffer: Buffer.from(json) }); await warte(1800);
    const nach = await stand();
    pruefe('Nach dem Wiederherstellen alles gleich', Object.keys(vor).filter((s) => JSON.stringify(vor[s]) !== JSON.stringify(nach[s])), []);
    enthaelt('Rechnungen wieder da', await text('/rechnungen'), 'RE-2026-001');
  });
}

/* ---------- Teil 2: Sonderfälle bei der Abrechnung, bei denen kein Geld liegen bleiben und nichts doppelt berechnet werden darf ---------- */
async function abrechnung({ p, pruefe, enthaelt, geh, text, uhr, db, setze, senden, klick, schritt, einrichten }) {
  // Grunddaten direkt anlegen, abgerechnet wird über die Seiten
  const lege = (store, x) => db(([s, y]) => DB.put(s, y), [store, x]);
  const haus = (id, kundeId, rest) => lege('objects', { id, kundeId, name: '', strasse: id, plzOrt: '67105 Schifferstadt', aktiv: true, aufgaben: [], abrechnung: 'monat', monatspauschale: 10000, stundensatz: 3000, winterAbrechnung: 'keiner', intervallTage: 0, ...rest });
  const einsatz = (id, objektId, kundeId, datum, rest) => lege('visits', { id, objektId, kundeId, datum, stunden: 1, aufgaben: [], extras: [], rechnungId: null, ...rest });
  const extra = (preis) => [{ name: 'Kellertreppe', menge: 1, einheit: 'pauschal', preis, art: 'arbeit' }];
  const letzte = () => db(async () => (await DB.all('invoices')).sort((a, b) => b.nummer.localeCompare(a.nummer))[0]);
  const summe = async () => (await p.innerText('#total b')).replace(/\s/g, ' ');

  await einrichten('2026-04-01');
  for (const k of ['K1', 'K2', 'K3', 'K4']) await lege('customers', { id: k, name: `Kunde ${k}`, strasse: 'Weg 1', plzOrt: '67105 Schifferstadt' });

  await schritt('B1 Zwei Häuser, einzeln abgerechnet', async () => {
    await haus('Nordweg', 'K1'); await haus('Südweg', 'K1', { monatspauschale: 15000 });
    await einsatz('n1', 'Nordweg', 'K1', '2026-03-10'); await einsatz('s1', 'Südweg', 'K1', '2026-03-10');
    await geh('/rechnung/neu?kunde=K1&monat=2026-03&objekt=Nordweg'); pruefe('Nur Nordweg', await summe(), '100,00 €'); await senden();
    const t = await text('/monatsabschluss?monat=2026-03');
    enthaelt('Monatsabschluss: Südweg fehlt noch', t, 'Noch nicht berechnet: Südweg'); enthaelt('Rest abrechnen', t, 'Rest abrechnen');
    enthaelt('Startseite erinnert auch', await text('/'), 'Rechnungen für März 2026');
    await geh('/rechnung/neu?kunde=K1&monat=2026-03'); pruefe('Rest ist nur Südweg', await summe(), '150,00 €'); await senden();
    enthaelt('Jetzt erledigt', await text('/monatsabschluss?monat=2026-03'), '1 von 1 Rechnungen erstellt');
    await geh('/rechnung/neu?kunde=K1&monat=2026-03&objekt=Nordweg'); pruefe('Pauschale nicht zweimal', await summe(), '0,00 €');
    enthaelt('Hinweis nennt die Rechnung', await p.innerText('#visits'), 'steht schon in Rechnung RE-2026-001');
  });

  await schritt('B2 Sammelrechnung', async () => {
    await geh('/rechnung/neu?kunde=K1&monat=2026-04'); pruefe('Beide Häuser zusammen', await summe(), '250,00 €'); await senden();
    const r = await letzte();
    pruefe('Beide Häuser auf der Rechnung', r.objekte.map((o) => o.id).sort(), ['Nordweg', 'Südweg']);
    await uhr('2026-05-02T09:00:00');
    await geh(`/rechnung/${r.id}`); await klick('#storno');
    enthaelt('Nach Storno wieder offen', await text('/monatsabschluss?monat=2026-04'), 'Rechnung vorbereiten');
  });

  await schritt('B3 Einsatz nachgetragen', async () => {
    await einsatz('n2', 'Nordweg', 'K1', '2026-03-24');
    enthaelt('Ohne Extras steckt er in der Pauschale', await text('/monatsabschluss?monat=2026-03'), '1 von 1 Rechnungen erstellt');
    enthaelt('Einsatzliste sagt das auch', await text('/einsaetze'), 'in Pauschale');
    await einsatz('n3', 'Nordweg', 'K1', '2026-03-25', { extras: extra(4000) });
    enthaelt('Mit Extra fehlt noch etwas', await text('/monatsabschluss?monat=2026-03'), 'Noch nicht berechnet: Nordweg');
    await geh('/rechnung/neu?kunde=K1&monat=2026-03'); pruefe('Nur das Extra', await summe(), '40,00 €'); await senden();
    enthaelt('Alles abgerechnet', await text('/monatsabschluss?monat=2026-03'), '1 von 1 Rechnungen erstellt');
  });

  await schritt('B4 Nach Stunden, einzelner Einsatz vorab berechnet', async () => {
    await haus('Stundenhof', 'K2', { abrechnung: 'stunde' });
    await einsatz('h1', 'Stundenhof', 'K2', '2026-04-03'); await einsatz('h2', 'Stundenhof', 'K2', '2026-04-17', { stunden: 2 });
    await geh('/rechnung/neu?kunde=K2&monat=2026-04&objekt=Stundenhof&einsatz=h1'); pruefe('Einzelrechnung', await summe(), '30,00 €'); await senden();
    enthaelt('Der andere Einsatz fehlt noch', await text('/monatsabschluss?monat=2026-04'), 'Noch nicht berechnet: Stundenhof');
    await geh('/rechnung/neu?kunde=K2&monat=2026-04'); pruefe('Nur der Rest', await summe(), '60,00 €'); await senden();
  });

  await schritt('B5 Haus nach Kündigung pausiert', async () => {
    await haus('Altbau', 'K3', { abrechnung: 'stunde', aktiv: false, kuendigung: { zum: '2026-04-30' } });
    await haus('Altpauschal', 'K3', { aktiv: false, kuendigung: { zum: '2026-04-30' } });
    await einsatz('a1', 'Altbau', 'K3', '2026-04-20', { stunden: 3 });
    enthaelt('Letzter Monat geht nicht verloren', await text('/monatsabschluss?monat=2026-04'), 'Kunde K3');
    await geh('/rechnung/neu?kunde=K3&monat=2026-04'); pruefe('90 € Stunden + 100 € Pauschale', await summe(), '190,00 €'); await senden();
    enthaelt('Danach ist Ruhe', await text('/monatsabschluss?monat=2026-05'), 'Kunde K3', false);
  });

  await schritt('B6 Jahresrechnung mit Extras und Winterdienst', async () => {
    await haus('Jahrhaus', 'K4', { vertrag: { zyklus: 'jahr', beginn: '2025-01-01' }, winterAbrechnung: 'einsatz', winterPreis: 3000 });
    await einsatz('j1', 'Jahrhaus', 'K4', '2025-06-10', { extras: extra(5000) });
    await lege('winter', { id: 'w1', objektId: 'Jahrhaus', kundeId: 'K4', datum: '2026-04-01', rechnungId: null });
    await geh('/rechnung/neu?kunde=K4&monat=2026-04'); pruefe('Monatlich nur der Winterdienst', await summe(), '30,00 €'); await senden();
    await geh('/objekt/Jahrhaus/jahresrechnung?jahr=2025&modus=nach'); await setze({ zahlung: 'raten', ersteRate: '2026-06-01' }); await senden();
    const r = await letzte();
    pruefe('Zwölf Monate und das Extra', r.summe, 125000);
    pruefe('Raten ergeben die Summe', [r.raten.length, r.raten.reduce((s, x) => s + x.betrag, 0)], [12, 125000]);
    await haus('Voraushaus', 'K4', { vertrag: { zyklus: 'voraus', beginn: '2026-01-01' } });
    await geh('/objekt/Voraushaus/jahresrechnung?jahr=2026&modus=voraus'); await senden();
    await einsatz('v1', 'Voraushaus', 'K4', '2026-04-08'); await einsatz('v2', 'Voraushaus', 'K4', '2026-04-15', { extras: extra(2500) });
    await geh('/rechnung/neu?kunde=K4&monat=2026-04'); pruefe('Vorausbezahlt: nur das Extra', await summe(), '25,00 €'); await senden();
    pruefe('Nichts mehr offen', await db(async () => { const d = await loadAll(); return d.visits.filter((v) => einsatzOffen(d, v)).length; }), 0);
  });

  await schritt('B7 Haus wechselt den Auftraggeber', async () => {
    await einsatz('x1', 'Stundenhof', 'K2', '2026-05-01');
    await db(async () => { const o = await DB.get('objects', 'Stundenhof'); o.kundeId = 'K1'; await DB.put('objects', o); });
    await geh('/rechnung/neu?kunde=K1&monat=2026-05&objekt=Stundenhof'); await senden();
    const r = await letzte();
    await geh(`/rechnung/${r.id}`); await klick('#storno');
    pruefe('Storno gibt den Einsatz wieder frei', await db(async () => (await DB.get('visits', 'x1')).rechnungId), null);
  });

  await schritt('B8 Plan nach Kündigung', async () => {
    await haus('Planhaus', 'K1', { intervallTage: 7, wochentag: 3, startdatum: '2026-05-06', kuendigung: { zum: '2026-05-31' } });
    await geh('/objekt/Planhaus/plan?monate=3'); await klick('#create', 700);
    pruefe('Nur Termine bis Vertragsende', await db(async () => (await DB.by('appointments', 'objektId', 'Planhaus')).map((a) => a.datum).sort()), ['2026-05-06', '2026-05-13', '2026-05-20', '2026-05-27']);
  });
}

(async () => {
  const b = await chromium.launch();
  const nur = process.argv[2];
  const teile = [['Jahr', jahr], ['Abrechnung', abrechnung]].filter(([n]) => !nur || n.toLowerCase() === nur);
  const erg = await Promise.all(teile.map(([n, fn]) => spiel(b, n, fn)));
  for (const { name, gut, falsch } of erg) console.log(`${name}: ${falsch.length ? `\n${falsch.map((x) => `✗ ${x}`).join('\n')}\n` : 'alles ok, '}${gut} Prüfungen richtig, ${falsch.length} falsch`);
  await b.close();
  process.exitCode = erg.some((e) => e.falsch.length) ? 1 : 0;
})();
