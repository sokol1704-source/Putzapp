'use strict';

const KAT_REPARATUR = 'Reparatur & Wartung';
const KAT_MIETE = 'Miete (Lager, Garage)';
const KAT_FORTBILDUNG = 'Fortbildung';
const KAT_BERATUNG = 'Steuer & Beratung';
const KATEGORIEN = ['Reinigungsmittel', 'Streumittel', 'Arbeitsmaterial & Geräte', 'Arbeitskleidung', 'Computer, Handy & Software', 'Büromaterial & Porto', 'Telefon & Internet', 'Versicherungen', 'Werbung', KAT_REPARATUR, KAT_MIETE, KAT_FORTBILDUNG, KAT_BERATUNG, 'Sonstiges'];
// Nur der berufliche Anteil zählt (z. B. Laptop zu 50 % privat genutzt)
// Alt erfasste Fahrzeug-Kosten (Tanken, Werkstatt) zählen nicht – die km-Pauschale deckt sie ab
const KFZ_KATEGORIE = 'Fahrzeug (Tanken, Werkstatt)';
const FAHRTEN_NAME = 'Fahrten';
// Symbol und Farbe je Ausgaben-Kategorie
const KAT_STIL = {
  Reinigungsmittel: ['droplet', 'c-gruen'], Streumittel: ['snow', 'c-cyan'], 'Arbeitsmaterial & Geräte': ['package', 'c-orange'],
  Arbeitskleidung: ['user', 'c-lila'], 'Computer, Handy & Software': ['smartphone', 'c-indigo'], 'Büromaterial & Porto': ['mail', 'c-blau'],
  'Telefon & Internet': ['phone', 'c-blau'], Versicherungen: ['shield', 'c-gold'], Werbung: ['star', 'c-rot'], [KAT_REPARATUR]: ['settings', 'c-orange'], [KAT_MIETE]: ['building', 'c-gruen'], [KAT_FORTBILDUNG]: ['book', 'c-lila'], [KAT_BERATUNG]: ['bank', 'c-indigo'], [KFZ_KATEGORIE]: ['truck', 'c-blau'], [FAHRTEN_NAME]: ['truck', 'c-blau'],
};
const katSymbol = (k) => (KAT_STIL[k] || ['tag'])[0];
const katFarbe = (k) => (KAT_STIL[k] || [0, 'c-gold'])[1];
const betrieblich = (a) => Math.round((a.betrag * (100 - (Number(a.privat) || 0))) / 100);

/* Abschreibung (AfA): Teure Geräte werden über ihre Nutzungsdauer verteilt, ab dem Monat des Kaufs, jeden Monat gleich viel.
   a.afaJahre = Nutzungsdauer in Jahren, a.afaSofort = bewusst sofort abgesetzt. Fehlt beides, ist es noch nicht entschieden (zählt sofort). */
const GWG_NETTO = 80000; // 800 € ohne MwSt., auch bei Kleinunternehmern (R 9b Abs. 2 EStR)
const GWG_BRUTTO = 95200; // dasselbe mit 19 % MwSt.
const AFA_KATEGORIEN = ['Arbeitsmaterial & Geräte', 'Sonstiges'];
const AFA_NAME = 'Abschreibung (Geräte)';
const REST_NAME = 'Restwert verkaufter Geräte';
const AFA_JAHRE = [['Scheuersaugmaschine', 8], ['Hochdruckreiniger', 8], ['Industriesauger', 7], ['Kehrmaschine', 9]];
// Computer und Software sind im Kaufjahr voll absetzbar, ein Handy nicht (5 Jahre laut AfA-Tabelle).
// a.geraetArt hält deshalb in dieser Kategorie fest, was gekauft wurde: 'handy' oder 'computer'
const KAT_DIGITAL = 'Computer, Handy & Software';
const HANDY_JAHRE = 5;
const artFehlt = (kategorie, betrag, art) => kategorie === KAT_DIGITAL && betrag > GWG_BRUTTO && !art;
const artRaten = (text) => (/\b(tablet|ipad|galaxy tab|laptop|notebook|macbook|computer|pc|drucker|monitor|software|lizenz)\b/i.test(text) ? 'computer' : /handy|smartphone|iphone|\bgalaxy\b|\bpixel\b|xiaomi|redmi/i.test(text) ? 'handy' : '');
const afaMoeglich = (kategorie, betrag, art) => (AFA_KATEGORIEN.includes(kategorie) || (kategorie === KAT_DIGITAL && art === 'handy')) && betrag > GWG_NETTO;
// Was regelmäßig wiederkommt (Miete, Versicherung), ist kein Gerät und wird nie verteilt
const afaOffen = (a) => !a.festId && !a.afaJahre && !a.afaSofort && a.betrag > GWG_BRUTTO && (artFehlt(a.kategorie, a.betrag, a.geraetArt) || afaMoeglich(a.kategorie, a.betrag, a.geraetArt));
// Bis Ende des Monats insgesamt abgeschrieben. Aus der Gesamtsumme gerechnet, damit am Ende kein Cent fehlt. Nach einem Verkauf kommt nichts mehr dazu.
function afaBis(a, ym, summe = betrieblich(a)) {
  const [j, m] = (a.verkauft && ym > a.verkauft.slice(0, 7) ? a.verkauft : ym).split('-').map(Number);
  const [kj, km] = a.datum.split('-').map(Number);
  const monate = (j - kj) * 12 + m - km + 1;
  const gesamt = a.afaJahre * 12;
  return Math.round((summe * Math.max(0, Math.min(monate, gesamt))) / gesamt);
}
// Was beim Verkauf noch nicht abgeschrieben ist, wird auf einmal abgezogen. Immer ohne Privatanteil,
// weil auch der Verkaufspreis voll zählt (BFH, 16.06.2020, VIII R 9/18).
const restBeimVerkauf = (a) => (a.afaJahre && a.verkauft ? a.betrag - afaBis(a, a.verkauft.slice(0, 7), a.betrag) : 0);
const restAbzug = (a, zeit) => (a.verkauft?.startsWith(zeit) ? restBeimVerkauf(a) : 0);
// Was von einer Ausgabe in einem Monat oder Jahr abziehbar ist
function abzugMonat(a, ym) {
  if (a.kategorie === KFZ_KATEGORIE) return 0;
  if (!a.afaJahre) return steuerMonatVon(a, a.datum) === ym ? betrieblich(a) : 0;
  const [j, m] = ym.split('-').map(Number);
  return afaBis(a, ym) - afaBis(a, m === 1 ? `${j - 1}-12` : `${j}-${pad(m - 1)}`) + restAbzug(a, ym);
}
const afaJahr = (a, jahr) => afaBis(a, `${jahr}-12`) - afaBis(a, `${Number(jahr) - 1}-12`);
function abzugJahr(a, jahr) {
  if (a.kategorie === KFZ_KATEGORIE) return 0;
  if (!a.afaJahre) return ausgabeJahr(a) === String(jahr) ? betrieblich(a) : 0;
  return afaJahr(a, jahr) + restAbzug(a, String(jahr));
}
// In welchem Steuerjahr eine Ausgabe geführt wird (Geräte immer im Jahr des Kaufs)
const ausgabeJahr = (a) => (a.afaJahre ? yearOf(a.datum) : steuerJahrVon(a, a.datum));

// Was im Fahrtenbuch noch fehlt (Finanzamt verlangt Datum, km-Stand, Strecke, Zweck und Ziel)
const fahrtMaengel = (f) => {
  const m = [];
  if (!f.datum) m.push('Datum fehlt');
  const start = num(f.kmStart);
  const ende = num(f.kmEnde);
  if (!f.kmStart || !f.kmEnde) m.push('km-Stand fehlt');
  else if (ende < start) m.push('km-Stand Ende ist kleiner als Start');
  else if (num(f.km) !== ende - start) m.push('Strecke passt nicht zum km-Stand');
  if (!num(f.km)) m.push('Strecke fehlt');
  if (!String(f.zweck || '').trim()) m.push('Zweck fehlt');
  if (!String(f.ziel || '').trim() && !f.objektIds?.length) m.push('Ziel fehlt');
  return m;
};
function steuerHinweis(kategorie, betrag, art) {
  if (kategorie === KAT_DIGITAL && betrag > GWG_NETTO) return art === 'computer' ? '💻 Computer, Zubehör und Software sind im Kaufjahr komplett absetzbar (Nutzungsdauer 1 Jahr).' : '';
  if (kategorie === KAT_DIGITAL) return '✓ Im Kaufjahr komplett absetzbar. Bei einem Handy gilt das bis 800 € ohne MwSt.';
  if (betrag > 0 && betrag <= GWG_NETTO && /Geräte/.test(kategorie)) return '✓ Bis 800 € ohne MwSt. sofort voll absetzbar.';
  return '';
}
const yearOf = (d) => (d || '').slice(0, 4);
const yearSeg = (base, jahr, years) => `<div class="seg">${years.map((y) => `<a href="${base}?jahr=${y}" class="${String(y) === String(jahr) ? 'active' : ''}">${y}</a>`).join('')}</div>`;
// Jahre ab dem Jahr vor dem Betriebsstart (sonst die letzten drei): Kosten vor dem Start zählen im Jahr der Zahlung
const lastYears = () => {
  const y = new Date().getFullYear();
  const start = S.betriebsstart ? Number(S.betriebsstart.slice(0, 4)) - 1 : y - 2;
  const jahre = [y - 2, y - 1, y].filter((x) => x >= start);
  return jahre.length ? jahre : [y];
};

// Dunkle Karte oben auf den Geld-Seiten: Titel, großer Betrag, ein Satz darunter
const geldKopf = (titel, wert, unter, chip = '', art = '') => `<div class="card profit profit-hero geld-kopf mt"><div class="ph-kopf"><span>${titel}</span>${chip ? `<span class="ph-chip ${art}">${chip}</span>` : ''}</div><div class="profit-value">${wert}</div><p>${unter}</p></div>`;
const tagMonat = (d) => parseISO(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const nachKategorie = (liste) => {
  const k = {};
  liste.forEach((a) => { k[a.kategorie] = (k[a.kategorie] || 0) + betrieblich(a); });
  return Object.entries(k).sort((x, y) => y[1] - x[1]);
};
// Balken je Kategorie, der längste ist die größte Ausgabe
const katBalken = (kats, link = null, aktiv = '', groesste = 0) => {
  const max = Math.max(1, groesste, ...kats.map((k) => k[1]));
  return kats.map(([k, v]) => {
    const innen = `<span class="liste-av ${katFarbe(k)}">${icon(katSymbol(k))}</span><span class="grow"><span class="kb-kopf"><b>${esc(k)}</b><b class="geld">${money(v)}</b></span><i class="kb"><i class="${katFarbe(k)}" style="width:${Math.max(3, Math.round((v / max) * 100))}%"></i></i></span>`;
    return link ? `<a class="info-zeile kat-zeile ${aktiv && aktiv !== k ? 'blass' : ''}" href="${link(k)}">${innen}</a>` : `<div class="info-zeile kat-zeile">${innen}</div>`;
  }).join('');
};
// Was in die Kategorie gehört, steht unter der Auswahl
const nachHaeufigkeit = (liste) => {
  const n = {};
  liste.forEach((k) => { n[k] = (n[k] || 0) + 1; });
  return Object.keys(n).sort((x, y) => n[y] - n[x]);
};
const KAT_HILFE = {
  Reinigungsmittel: 'Putzmittel, Tücher, Müllsäcke', Streumittel: 'Streusalz, Splitt', 'Arbeitsmaterial & Geräte': 'Sauger, Wischer, Eimer, Leiter', Arbeitskleidung: 'Handschuhe, Arbeitsschuhe, Arbeitshose',
  'Computer, Handy & Software': 'Geräte, Zubehör, Programme', 'Büromaterial & Porto': 'Papier, Druckerpatronen, Briefmarken', 'Telefon & Internet': 'Handyvertrag, Internet', Versicherungen: 'Auch Handwerkskammer, Gewerbeanmeldung und andere Gebühren',
  Werbung: 'Flyer, Visitenkarten, Anzeigen', [KAT_REPARATUR]: 'Reparatur und Wartung von Geräten', [KAT_MIETE]: 'Lager oder Garage für die Arbeit', [KAT_FORTBILDUNG]: 'Kurse und Schulungen', [KAT_BERATUNG]: 'Steuerprogramm, Beratung', Sonstiges: 'Alles, was sonst nirgends passt',
};

/* ---------- Ausgaben ---------- */
route('/ausgaben', async (_, q) => {
  const jahr = q.jahr || String(new Date().getFullYear());
  const list = (await DB.all('ausgaben')).filter((a) => yearOf(a.datum) === jahr).sort((a, b) => b.datum.localeCompare(a.datum));
  const alleKats = nachKategorie(list);
  const kat = alleKats.some(([k]) => k === q.kat) ? q.kat : '';
  const [oben, rest] = [alleKats.slice(0, 3), alleKats.slice(3)];
  const katLink = (k) => `#/ausgaben?jahr=${jahr}${k === kat ? '' : `&kat=${encodeURIComponent(k)}`}`;
  const gezeigt = kat ? list.filter((a) => a.kategorie === kat) : list;
  const sum = list.reduce((s, a) => s + betrieblich(a), 0);
  const privat = list.reduce((s, a) => s + a.betrag - betrieblich(a), 0);
  const months = [...new Set(gezeigt.map((a) => a.datum.slice(0, 7)))];
  const omapA = Object.fromEntries((await DB.all('objects')).map((o) => [o.id, o]));
  const ohneBeleg = list.filter((a) => !a.fotoAnzahl).length;
  render('Ausgaben', `
    ${yearSeg('#/ausgaben', jahr, lastYears())}
    ${geldKopf(`Ausgaben ${jahr}`, money(sum), `${list.length === 1 ? '1 Ausgabe' : `${list.length} Ausgaben`}${privat ? `, dazu ${money(privat)} privat` : ''}`, !list.length ? '' : ohneBeleg ? `${ohneBeleg} ohne Beleg` : 'Alle Belege da', ohneBeleg ? 'warnt' : '')}
    <a class="btn block mt" href="#/ausgabe/neu">${icon('camera')} Beleg fotografieren & erfassen</a>
    ${festkostenHinweis()}
    ${alleKats.length > 1 ? `<h3 class="section">Wofür</h3><div class="card">${katBalken(oben, katLink, kat)}${rest.length ? `<details class="kat-rest" ${rest.some(([k]) => k === kat) ? 'open' : ''}><summary>${rest.length === 1 ? 'Eine weitere Kategorie' : `${rest.length} weitere Kategorien`}</summary>${katBalken(rest, katLink, kat, alleKats[0][1])}</details>` : ''}</div>` : ''}
    ${kat ? `<a class="btn ghost block mt" href="#/ausgaben?jahr=${jahr}">${icon('x')} Wieder alle zeigen</a>` : ''}
    ${months.map((m) => {
      const items = gezeigt.filter((a) => a.datum.startsWith(m));
      return `<h3 class="section monat-kopf">${esc(monthLabel(m))}<span>${money(items.reduce((s, a) => s + betrieblich(a), 0))}</span></h3><div class="card geld-liste">${items.map((a) => {
        const zusatz = [a.privat ? `${a.privat} % privat, bezahlt ${money(a.betrag)}` : '', a.afaJahre ? `auf ${a.afaJahre} Jahre verteilt` : ausgabeJahr(a) !== yearOf(a.datum) ? `zählt ${ausgabeJahr(a)}` : '', a.objektId && omapA[a.objektId] ? esc(objLabel(omapA[a.objektId])) : ''].filter(Boolean);
        return `<a class="info-zeile menue-zeile" href="#/ausgabe/${a.id}/ansicht"><span class="liste-av ${katFarbe(a.kategorie)}">${icon(katSymbol(a.kategorie))}</span><span class="grow"><b class="zwei-zeilen">${esc(a.beschreibung || a.kategorie)}</b><small>${tagMonat(a.datum)}${a.beschreibung ? ` · ${esc(a.kategorie)}` : ''}</small>${zusatz.length ? `<small>${zusatz.join(' · ')}</small>` : ''}${a.fotoAnzahl ? '' : '<small class="danger-text">Beleg fehlt</small>'}</span><b class="geld">${money(betrieblich(a))}</b></a>`;
      }).join('')}</div>`;
    }).join('') || '<div class="empty">Noch keine Ausgaben.<br><span class="small">Putzmittel, Streusalz, Werkzeug … mit Foto vom Kassenzettel erfassen.</span></div>'}
  `);
});

// Eine Ausgabe zum Anschauen: Beleg groß, darunter alle Angaben. Ändern erst über „Bearbeiten“.
route('/ausgabe/:id/ansicht', async ({ id }) => {
  const a = await DB.get('ausgaben', id);
  if (!a) return go('#/ausgaben', true);
  const fotos = await DB.by('photos', 'visitId', id);
  const haus = a.objektId ? await DB.get('objects', a.objektId) : null;
  const zeile = (ic, farbe, name, wert, unter = '') => `<div class="info-zeile"><span class="liste-av ${farbe}">${icon(ic)}</span><span class="grow"><small>${name}</small><b>${wert}</b>${unter ? `<small>${unter}</small>` : ''}</span></div>`;
  const nr = a.kategorie === KFZ_KATEGORIE ? 0 : a.afaJahre ? EUER_KATEGORIE[AFA_NAME] : euerZeile(a);
  const jahr = a.afaJahre ? yearOf(a.datum) : ausgabeJahr(a);
  render('Ausgabe', `
    <div class="card profit profit-hero geld-kopf">
      <div class="ph-kopf"><span class="ph-kat">${icon(katSymbol(a.kategorie))}${esc(a.kategorie)}</span></div>
      <div class="profit-value">${money(a.betrag)}</div>
      <p>${esc(a.beschreibung || 'Ohne Beschreibung')}</p>
    </div>
    ${fotos.length ? `<div class="beleg-bilder mt">${fotos.map((f) => `<button type="button" data-gross><img src="${objUrl(f.blob)}" alt="Beleg, antippen zum Vergrößern"></button>`).join('')}</div>`
    : `<a class="card hint mt" href="#/ausgabe/${a.id}">🧾 <b>Beleg fehlt.</b> Tippe hier und fotografiere ihn.</a>`}
    <div class="card mt">
      ${zeile('calendar', 'c-blau', 'Bezahlt am', fmtDate(a.datum), a.zahlung ? `mit ${esc(a.zahlung)}`.replace('mit Überweisung', 'per Überweisung').replace('mit Bar', 'in bar') : '')}
      ${a.kategorie === KFZ_KATEGORIE ? zeile('check', 'c-gold', 'Absetzbar', 'Zählt nicht extra', 'Die Kilometer im Fahrtenbuch decken das ab') : zeile('check', 'c-gruen', `Absetzbar in der Steuer ${jahr}`, money(abzugJahr(a, jahr)), [a.privat ? `${a.privat} % sind privat` : '', a.afaJahre ? `auf ${a.afaJahre} Jahre verteilt` : ''].filter(Boolean).join(', '))}
      ${nr ? zeile('fileEdit', 'c-indigo', 'In ELSTER', `Zeile ${nr}`, esc(EUER_ZEILEN[nr])) : ''}
      ${haus ? zeile('building', 'c-orange', 'Für das Haus', esc(objLabel(haus))) : ''}
      ${a.festId ? zeile('repeat', 'c-lila', 'Feste Kosten', 'Kommt regelmäßig wieder') : ''}
    </div>
    <a class="btn block mt" href="#/ausgabe/${a.id}">${icon('edit')} Bearbeiten</a>
  `, { back: true });
  $$('[data-gross]').forEach((b) => b.addEventListener('click', () => lightbox(b.querySelector('img').src)));
});

route('/ausgabe/neu', (_, q) => ausgabeForm(null, q));
route('/ausgabe/:id', async ({ id }) => ausgabeForm(await DB.get('ausgaben', id)));

async function ausgabeForm(a, q = {}) {
  const isNew = !a;
  a = a || { id: DB.uid(), datum: today(), betrag: 0, kategorie: KATEGORIEN[0], beschreibung: '', zahlung: 'Karte' };
  const existing = isNew ? [] : await DB.by('photos', 'visitId', a.id);
  const pending = [];
  const verkauf = isNew ? null : (await DB.all('einnahmen')).find((e) => e.geraetId === a.id && e.art === 'geraet');
  const fest = a.festId && (S.festeKosten || []).find((x) => x.id === a.festId);
  const haeuser = (await DB.all('objects')).filter((o) => o.aktiv !== false || o.id === a.objektId).sort((x, y) => objLabel(x).localeCompare(objLabel(y), 'de'));
  render(isNew ? 'Neue Ausgabe' : 'Ausgabe', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Beleg', '<div id="photos"></div>', 'Betrag und Datum werden erkannt')}
      ${abschnitt(2, 'Betrag & Kategorie', `
      <div class="grid2">
        <label>Betrag (€) *<input name="betrag" type="number" step="0.01" min="0" inputmode="decimal" required value="${centsInput(a.betrag)}"></label>
        <label>Datum<input type="date" name="datum" value="${esc(a.datum)}"></label>
      </div>
      <div class="kat-wahl"><span class="feld-name">Kategorie</span><div class="kat-kacheln" id="katKacheln" role="group" aria-label="Kategorie"></div>
        <select name="kategorie" class="kat-select" tabindex="-1" aria-hidden="true">${[...new Set([...KATEGORIEN, a.kategorie])].map((k) => `<option ${k === a.kategorie ? 'selected' : ''}>${k}</option>`).join('')}</select>
        <p class="muted small" id="katHilfe"></p></div>
      <label>Was / wo gekauft?<input name="beschreibung" value="${esc(a.beschreibung)}" placeholder="z. B. Bodenreiniger, Mikrofasertücher – Großhandel"></label>
      <label>Bezahlt mit<select name="zahlung">${['Karte', 'Bar', 'Überweisung', 'PayPal'].map((z) => `<option ${z === a.zahlung ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
      ${a.festId ? (fest ? `<p class="muted small">Gehört zu den festen Kosten „${esc(fkName(fest))}“ (${FK_RHYTHMEN[fest.rhythmus]}).</p>` : '') : `<label>Kommt das wieder?<select name="rhythmus"><option value="">Nein, einmalig</option>${Object.entries(FK_RHYTHMEN).map(([n, t]) => `<option value="${n}" ${q.fest === n ? 'selected' : ''}>Ja, ${t}</option>`).join('')}</select></label>`}`)}
      ${abschnitt(3, 'Steuer', `
      ${haeuser.length ? `<label>Für welches Haus? <span class="muted small">(optional – macht den Gewinn pro Haus genau)</span><select name="objektId"><option value="">– für alle / allgemein –</option>${haeuser.map((o) => `<option value="${o.id}" ${o.id === a.objektId ? 'selected' : ''}>${esc(objLabel(o))}</option>`).join('')}</select></label>` : ''}
      <label>Privater Anteil <span class="muted small">(z. B. Laptop oder Handy auch privat genutzt)</span><select name="privat">${[0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90].map((pct) => `<option value="${pct}" ${Number(a.privat || 0) === pct ? 'selected' : ''}>${pct ? `${pct} % privat – ${100 - pct} % absetzbar` : 'rein beruflich – 100 % absetzbar'}</option>`).join('')}</select></label>
      <label id="artFeld" hidden>Was hast du gekauft?<select name="geraetArt"><option value="">– bitte wählen –</option><option value="handy">Handy</option><option value="computer">Computer, Laptop, Tablet, Zubehör oder Software</option></select></label>
      <div id="afa" class="afa-feld" hidden>
        <label>Teures Gerät: wie absetzen?<select name="afa"><option value="jahre">Über mehrere Jahre verteilen</option><option value="sofort">Sofort komplett</option></select></label>
        <div id="afaDauer"><label>Nutzungsdauer in Jahren<input name="afaJahre" type="number" inputmode="numeric" min="2" max="30" step="1" value="${a.afaJahre || 8}"></label>
        <div class="chips" id="afaSchnell">${AFA_JAHRE.map(([n, j]) => `<button type="button" data-jahre="${j}">${n}: ${j}</button>`).join('')}</div></div>
        <p class="muted small" id="afaText"></p>
      </div>
      <label id="neujahrFeld" hidden>Für welches Jahr ist die Zahlung? <span class="muted small">(Regelmäßige Zahlungen um Neujahr zählen im Jahr, für das sie sind)</span><select name="steuerJahr"></select></label>
      ${verkauf ? `<a class="card ok-note small" href="#/einnahme/${verkauf.id}">Verkauft am ${fmtDate(verkauf.datum)} für ${money(verkauf.betrag)}. Seitdem wird nichts mehr abgeschrieben.</a>` : a.afaJahre ? `<a class="btn ghost block" href="#/einnahme/neu?geraet=${a.id}">Gerät verkauft?</a>` : ''}
      <div class="card ok-note small" id="steuerHint" hidden></div>
      ${isNew ? '<p class="muted small">Tanken trägst du nicht hier ein, sondern die Kilometer im Fahrtenbuch.</p>' : ''}
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Löschen</button>'}`)}
      ${speicherLeiste('ausgabeInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `);
  photoEditor($('#photos'), existing, pending, [['beleg', 'Beleg']]);
  $('#photos').addEventListener('change', (e) => {
    const datei = e.target.files?.[0];
    if (datei && e.target.dataset.typ === 'beleg') belegLesen(datei, $('#f'));
  });
  // Kategorie als Kacheln: zuerst die meistgenutzten, der Rest klappt auf
  const genutzt = nachHaeufigkeit((await DB.all('ausgaben')).map((x) => x.kategorie));
  let katAlle = false;
  let katGezeigt = '';
  const kacheln = () => {
    const aktiv = $('#f').kategorie.value;
    const stand = `${aktiv}|${katAlle}`;
    if (stand === katGezeigt) return;
    katGezeigt = stand;
    const alle = [...new Set([...KATEGORIEN, aktiv])];
    const reihe = [...new Set([...genutzt.filter((k) => KATEGORIEN.includes(k)), ...KATEGORIEN])].slice(0, 5);
    const zeige = katAlle ? alle : reihe.includes(aktiv) ? reihe : [aktiv, ...reihe.slice(0, 4)];
    $('#katKacheln').innerHTML = zeige.map((k) => `<button type="button" class="${k === aktiv ? 'active' : ''}" aria-pressed="${k === aktiv}" data-kat="${esc(k)}"><span class="liste-av ${katFarbe(k)}">${icon(katSymbol(k))}</span>${esc(k.replace(/ \(.*/, ''))}</button>`).join('')
      + (katAlle ? '' : `<button type="button" data-mehr><span class="liste-av">${icon('grid')}</span>Alle zeigen</button>`);
    $('#katHilfe').textContent = KAT_HILFE[aktiv] || '';
  };
  $('#katKacheln').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('mehr' in b.dataset) { katAlle = true; return kacheln(); }
    katAlle = false;
    $('#f').kategorie.value = b.dataset.kat;
    $('#f').kategorie.dispatchEvent(new Event('change', { bubbles: true }));
  });
  let afaGewaehlt = !!(a.afaJahre || a.afaSofort);
  if (afaGewaehlt) $('#f').afa.value = a.afaJahre ? 'jahre' : 'sofort';
  // Handy oder Computer: aus der Bezeichnung vorgeschlagen, bis selbst gewählt wurde
  let artGewaehlt = !!a.geraetArt;
  let jahreGewaehlt = !!a.afaJahre;
  $('#f').geraetArt.value = a.geraetArt || '';
  const hint = () => {
    const f = $('#f');
    kacheln();
    if (!artGewaehlt) f.geraetArt.value = artRaten(f.beschreibung.value);
    const digital = !a.festId && !f.rhythmus?.value && f.kategorie.value === KAT_DIGITAL && toCents(f.betrag.value) > GWG_NETTO;
    const art = digital ? f.geraetArt.value : '';
    $('#artFeld').hidden = !digital;
    if (!jahreGewaehlt) f.afaJahre.value = art === 'handy' ? HANDY_JAHRE : 8;
    $('#afaSchnell').hidden = art === 'handy';
    const t = steuerHinweis(f.kategorie.value, toCents(f.betrag.value), art || (digital ? '' : 'computer'));
    $('#steuerHint').hidden = !t;
    $('#steuerHint').textContent = t;
    const betrag = toCents(f.betrag.value);
    const pct = Number(f.privat.value) || 0;
    // Abschreibung: Vorschlag nach Preis, bis selbst gewählt wurde
    const teuer = !a.festId && !f.rhythmus?.value && afaMoeglich(f.kategorie.value, betrag, art);
    $('#afa').hidden = !teuer;
    if (!afaGewaehlt) f.afa.value = betrag > GWG_BRUTTO ? 'jahre' : 'sofort';
    const verteilt = teuer && f.afa.value === 'jahre';
    // Um Neujahr: Jahr wählbar, vorbelegt mit dem Tag der Zahlung
    const nachbar = !verteilt && f.datum.value ? steuerNachbar(f.datum.value) : '';
    const eigenes = f.datum.value.slice(0, 4);
    $('#neujahrFeld').hidden = !nachbar;
    if (f.steuerJahr.dataset.fuer !== `${eigenes}${nachbar}`) {
      f.steuerJahr.dataset.fuer = `${eigenes}${nachbar}`;
      f.steuerJahr.innerHTML = nachbar ? `<option value="">${eigenes} (Tag der Zahlung)</option><option value="${nachbar}" ${a.steuerJahr === nachbar ? 'selected' : ''}>${nachbar}</option>` : '';
    }
    $('#afaDauer').hidden = !verteilt;
    f.afaJahre.disabled = !verteilt;
    const jahre = Math.round(Number(f.afaJahre.value));
    const probe = { datum: f.datum.value || today(), betrag, privat: pct, afaJahre: jahre };
    const kaufjahr = yearOf(probe.datum);
    const gueltig = verteilt && jahre >= 2 && jahre <= 30;
    $('#afaSchnell').querySelectorAll('button').forEach((b) => b.classList.toggle('active', Number(b.dataset.jahre) === jahre));
    $('#afaText').textContent = !teuer ? '' : verteilt
      ? (gueltig ? `${kaufjahr}: ${money(abzugJahr(probe, kaufjahr))}, danach ${money(abzugJahr(probe, Number(kaufjahr) + 1))} im Jahr. Die Jahre sind Richtwerte aus der AfA-Tabelle des Finanzministeriums.` : 'Bitte 2 bis 30 Jahre eintragen.')
      : betrag > GWG_BRUTTO ? 'Achtung: Sofort geht nur bis 800 € ohne MwSt. (952 € mit 19 % MwSt.). Darüber musst du ein Gerät normalerweise verteilen.'
        : 'Sofort geht, wenn der Preis ohne MwSt. höchstens 800 € ist (952 € mit 19 % MwSt.). Hast du ohne MwSt. gekauft, z. B. gebraucht von privat, musst du verteilen.';
    $('#ausgabeInfo').innerHTML = `<b>${betrag ? money(betrag) : 'Betrag fehlt'}</b><small>${esc(f.kategorie.value)}${betrag ? (gueltig ? ` · ${money(abzugJahr(probe, kaufjahr))} in ${kaufjahr} absetzbar` : ` · ${money(Math.round((betrag * (100 - pct)) / 100))} absetzbar`) : ''}</small>`;
  };
  $('#f').afa.addEventListener('input', () => { afaGewaehlt = true; });
  $('#f').geraetArt.addEventListener('input', () => { artGewaehlt = true; });
  $('#f').afaJahre.addEventListener('input', () => { jahreGewaehlt = true; });
  $('#afaSchnell').addEventListener('click', (e) => { const b = e.target.closest('[data-jahre]'); if (b) { jahreGewaehlt = true; $('#f').afaJahre.value = b.dataset.jahre; hint(); } });
  $('#f').addEventListener('input', hint);
  $('#f').addEventListener('change', hint);
  hint();
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    hint();
    const fd = new FormData(e.target);
    Object.assign(a, { betrag: toCents(fd.get('betrag')), datum: fd.get('datum'), kategorie: fd.get('kategorie'), beschreibung: fd.get('beschreibung').trim(), zahlung: fd.get('zahlung'), privat: Number(fd.get('privat')) || 0, objektId: fd.get('objektId') || '' });
    if (!a.betrag) return hinweis('Bitte einen Betrag eintragen.');
    if (!a.datum) return hinweis('Bitte das Datum eintragen.');
    const einmalig = !a.festId && !fd.get('rhythmus');
    a.geraetArt = einmalig && a.kategorie === KAT_DIGITAL && a.betrag > GWG_NETTO ? fd.get('geraetArt') || '' : '';
    if (einmalig && artFehlt(a.kategorie, a.betrag, a.geraetArt)) return hinweis('Bitte bei „Was hast du gekauft?“ Handy oder Computer wählen. Ein teures Handy wird über mehrere Jahre abgesetzt, ein Computer sofort.');
    if ($('#save').disabled) return;
    const teuer = einmalig && afaMoeglich(a.kategorie, a.betrag, a.geraetArt);
    a.afaJahre = teuer && fd.get('afa') === 'jahre' ? Math.round(Number(fd.get('afaJahre'))) : 0;
    a.afaSofort = teuer && !a.afaJahre;
    // Leer heißt bei festen Kosten: noch nicht entschieden. Eine frühere Wahl für den Zahlungstag bleibt stehen.
    const wahl = fd.get('steuerJahr') || '';
    a.steuerJahr = wahl || (a.steuerJahr === yearOf(a.datum) ? a.steuerJahr : '');
    $('#save').disabled = true;
    await savePhotos(a.id, pending);
    a.fotoAnzahl = existing.length + pending.length;
    await DB.put('ausgaben', a);
    const rhythmus = Number(fd.get('rhythmus')) || 0;
    if (rhythmus) {
      const f = await festkostenAnlegen(a, rhythmus);
      a.festId = f.id;
      await DB.put('ausgaben', a);
      toast(`✓ Gespeichert, kommt ${FK_RHYTHMEN[rhythmus]} wieder`);
      return go('#/festkosten', true);
    }
    toast('✓ Ausgabe gespeichert');
    // Gehört der Beleg in ein anderes Jahr, gleich dort zeigen
    go(yearOf(a.datum) === yearOf(today()) || !lastYears().includes(Number(yearOf(a.datum))) ? '#/ausgaben' : `#/ausgaben?jahr=${yearOf(a.datum)}`, true);
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Ausgabe inkl. Beleg löschen?')) return;
    await inPapierkorb({ titel: 'Ausgabe', unter: `${a.beschreibung || a.kategorie} · ${money(a.betrag)}`, eintraege: [{ store: 'ausgaben', item: a }], fotos: await fotoIds(a.id) });
    go('#/ausgaben', true);
  });
}

/* ---------- Fahrtenbuch ---------- */
route('/fahrten', async (_, q) => {
  const jahr = q.jahr || String(new Date().getFullYear());
  const [all, objects] = await Promise.all([DB.all('fahrten'), DB.all('objects')]);
  const omap = Object.fromEntries(objects.map((o) => [o.id, o]));
  const list = all.filter((f) => yearOf(f.datum) === jahr).sort((a, b) => b.datum.localeCompare(a.datum));
  const km = list.reduce((s, f) => s + num(f.km), 0);
  const letzte = all.slice().sort((a, b) => b.datum.localeCompare(a.datum))[0];
  const wiederholen = letzte ? `#/fahrt/neu?km=${encodeURIComponent(String(letzte.km || ''))}&objekte=${(letzte.objektIds || []).join(',')}&zweck=${encodeURIComponent(letzte.zweck || '')}&ziel=${encodeURIComponent(letzte.ziel || '')}` : '';
  render('Fahrtenbuch', `
    ${yearSeg('#/fahrten', jahr, lastYears())}
    ${geldKopf(`Gefahren ${jahr}`, `${fmtNum(Math.round(km))} km`, `${list.length === 1 ? '1 Fahrt' : `${list.length} Fahrten`}, ${money(Math.round(km * KM_SATZ))} absetzbar`)}
    <div class="quick mt">
      <a class="btn" href="#/fahrt/neu">+ Fahrt eintragen</a>
      ${letzte ? `<a class="btn ghost" href="${wiederholen}">↻ Letzte wiederholen</a>` : ''}
    </div>
    ${list.some((f) => fahrtMaengel(f).length) ? `<div class="card hint mt">⚠️ <b>${(() => { const n = list.filter((f) => fahrtMaengel(f).length).length; return n === 1 ? 'Eine Fahrt ist' : `${n} Fahrten sind`; })()} unvollständig.</b> Das Finanzamt verlangt Datum, km-Stand, Strecke, Zweck und Ziel.</div>` : (list.length ? `<div class="card ok-note mt">✓ Alle ${list.length} Fahrten in ${jahr} sind vollständig.</div>` : '')}
    <div class="mt">${list.map((f) => `<a class="card link mit-datum" href="#/fahrt/${f.id}">${datumKachel(f.datum, fahrtMaengel(f).length ? 'rot' : 'blau')}<div class="grow">
      <div class="row between"><b>${esc(f.zweck || 'Fahrt')}</b><b class="betrag">${fmtNum(f.km)} km</b></div>
      <div class="muted small">${money(Math.round(num(f.km) * KM_SATZ))}${f.objektIds?.length ? ` · 🏢 ${esc(f.objektIds.map((id) => objLabel(omap[id])).join(', '))}` : f.ziel ? ` · ${esc(f.ziel)}` : ''}</div>${fahrtMaengel(f).length ? `<div class="danger-text small">⚠️ ${esc(fahrtMaengel(f).join(' · '))}</div>` : ''}</div></a>`).join('') || '<div class="empty">Noch keine Fahrten.<br><span class="small">Tipp: In der Tagestour mit einem Tipp eintragen.</span></div>'}</div>
  `);
});

route('/fahrt/neu', (_, q) => fahrtForm(null, q));
route('/fahrt/:id', async ({ id }) => fahrtForm(await DB.get('fahrten', id), {}));

async function fahrtForm(f, q) {
  const objects = (await DB.all('objects')).filter((o) => o.aktiv !== false || f?.objektIds?.includes(o.id)).sort((a, b) => objLabel(a).localeCompare(objLabel(b), 'de'));
  const isNew = !f;
  const pre = (q.objekte || '').split(',').filter(Boolean);
  f = f || { datum: q.datum || today(), km: q.km || '', kmStart: '', kmEnde: '', zweck: q.zweck || (pre.length ? 'Reinigungstour' : ''), ziel: q.ziel || '', objektIds: pre };
  render(isNew ? 'Fahrt eintragen' : 'Fahrt', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Strecke', `
      <label>Datum<input type="date" name="datum" value="${esc(f.datum)}"></label>
      <div class="dauer-chips" id="kmSchnell">${[5, 10, 15, 20, 30].map((k) => `<button type="button" data-km="${k}">${k} km</button>`).join('')}</div>
      <div class="grid3">
        <label>km-Stand Start<input name="kmStart" type="number" inputmode="numeric" value="${esc(f.kmStart)}"></label>
        <label>km-Stand Ende<input name="kmEnde" type="number" inputmode="numeric" value="${esc(f.kmEnde)}"></label>
        <label>Gefahren (km) *<input name="km" type="number" step="0.1" min="0" inputmode="decimal" required value="${esc(f.km)}"></label>
      </div>`)}
      ${abschnitt(2, 'Wohin & warum?', `
      <div class="chip-row" id="zweckSchnell">${['Reinigungstour', 'Einkauf Großhandel', 'Kundentermin', 'Besichtigung'].map((z) => `<button type="button" class="chip" data-zweck="${z}">${z}</button>`).join('')}</div>
      <label>Zweck<input name="zweck" value="${esc(f.zweck)}" placeholder="z. B. Reinigungstour, Einkauf Großhandel"></label>
      <label>Ziel, wenn kein Haus <span class="muted small">(z. B. Großhandel, Lager)</span><input name="ziel" value="${esc(f.ziel || '')}"></label>
      <div class="label">Angefahrene Häuser</div>
      <div class="chip-row">${objects.map((o) => `<label class="chip toggle ${f.objektIds.includes(o.id) ? 'on' : ''}"><input type="checkbox" name="objektIds" value="${o.id}" ${f.objektIds.includes(o.id) ? 'checked' : ''} hidden>🏢 ${esc(objLabel(o))}</label>`).join('') || '<span class="muted small">Noch keine Häuser.</span>'}</div>
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Löschen</button>'}`)}
      ${speicherLeiste('fahrtInfo', '<button class="btn" type="submit">Speichern</button>')}
    </form>
  `);
  const form = $('#f');
  const calc = () => { if (form.kmStart.value && form.kmEnde.value) form.km.value = Math.max(0, Number(form.kmEnde.value) - Number(form.kmStart.value)); };
  form.kmStart.addEventListener('input', calc);
  form.kmEnde.addEventListener('input', calc);
  form.addEventListener('change', (e) => { const chip = e.target.closest('.chip'); if (chip) chip.classList.toggle('on', e.target.checked); });
  const fahrtInfo = () => {
    const km = num(form.km.value);
    const h = form.querySelectorAll('[name=objektIds]:checked').length;
    $('#fahrtInfo').innerHTML = `<b>${km ? `${fmtNum(km)} km` : 'km fehlen'}</b><small>${km ? `${money(Math.round(km * KM_SATZ))} absetzbar` : '0,30 € je km'}${h ? ` · ${h} ${h === 1 ? 'Haus' : 'Häuser'}` : ''}</small>`;
    $('#kmSchnell').querySelectorAll('[data-km]').forEach((x) => x.classList.toggle('on', Number(x.dataset.km) === km));
  };
  $('#kmSchnell').addEventListener('click', (e) => {
    const b = e.target.closest('[data-km]');
    if (!b) return;
    form.km.value = b.dataset.km;
    vibrate(8);
    fahrtInfo();
  });
  $('#zweckSchnell').addEventListener('click', (e) => {
    const b = e.target.closest('[data-zweck]');
    if (!b) return;
    form.zweck.value = b.dataset.zweck;
    vibrate(8);
  });
  form.addEventListener('input', fahrtInfo);
  form.addEventListener('change', fahrtInfo);
  fahrtInfo();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    Object.assign(f, { datum: fd.get('datum'), kmStart: fd.get('kmStart'), kmEnde: fd.get('kmEnde'), km: num(fd.get('km')), zweck: fd.get('zweck').trim() || 'Betriebliche Fahrt', ziel: fd.get('ziel').trim(), objektIds: fd.getAll('objektIds') });
    await DB.put('fahrten', f);
    toast(`🚗 ${fmtNum(f.km)} km eingetragen`);
    go('#/fahrten', true);
  });
  $('#del')?.addEventListener('click', async () => { if (await frage('Fahrt löschen?')) { await inPapierkorb({ titel: 'Fahrt', unter: `${fmtDate(f.datum)} · ${fmtNum(f.km)} km`, eintraege: [{ store: 'fahrten', item: f }] }); go('#/fahrten', true); } });
}

/* ---------- Finanzen / EÜR ---------- */
async function financeData(jahr) {
  const [invoices, ausgaben, fahrten, weitere] = await Promise.all([DB.all('invoices'), ausgabenMitVerkauf(), DB.all('fahrten'), DB.all('einnahmen')]);
  // Einnahmen zählen bei der EÜR, wenn das Geld da ist (Zuflussprinzip). Bei Ratenzahlung zählt jede Rate im Monat ihres Eingangs.
  const zu = zufluesse(invoices);
  const andere = weitere.filter((e) => yearOf(e.datum) === jahr).map((e) => ({ datum: e.datum, jahr, monat: e.datum.slice(0, 7), betrag: e.betrag, nummer: '', kunde: { name: e.beschreibung || einnahmeArt(e).name }, andere: e }));
  const einnahmen = [...zu.filter((z) => z.jahr === jahr), ...andere].sort((a, b) => a.datum.localeCompare(b.datum));
  const aus = ausgaben.filter((a) => ausgabeJahr(a) === jahr).sort((a, b) => a.datum.localeCompare(b.datum));
  const fa = fahrten.filter((f) => yearOf(f.datum) === jahr).sort((a, b) => a.datum.localeCompare(b.datum));
  const km = fa.reduce((s, f) => s + num(f.km), 0);
  const fahrtkosten = Math.round(km * KM_SATZ);
  const sumE = einnahmen.reduce((s, z) => s + z.betrag, 0);
  // Fahrzeug-Kosten zählen nicht, weil die km-Pauschale sie abdeckt
  // Geräte auf Raten: nur der Anteil dieses Jahres, auch wenn der Kauf länger her ist
  const abzug = ausgaben.flatMap((a) => (a.afaJahre
    ? [{ ...a, kategorie: AFA_NAME, abzug: afaJahr(a, jahr) }, { ...a, kategorie: REST_NAME, abzug: restAbzug(a, jahr) }]
    : [{ ...a, abzug: abzugJahr(a, jahr) }])).filter((a) => a.abzug).sort((a, b) => a.datum.localeCompare(b.datum));
  const anlagen = ausgaben.filter((a) => a.afaJahre && yearOf(a.datum) <= jahr && (abzugJahr(a, jahr) || yearOf(a.datum) === jahr || a.verkauft?.startsWith(jahr))).sort((a, b) => a.datum.localeCompare(b.datum))
    .map((a) => ({ a, afa: afaJahr(a, jahr), abgang: restAbzug(a, jahr), weg: !!a.verkauft && yearOf(a.verkauft) <= jahr, rest: a.verkauft && yearOf(a.verkauft) <= jahr ? 0 : betrieblich(a) - afaBis(a, `${jahr}-12`) }));
  const byKat = {};
  abzug.forEach((a) => { byKat[a.kategorie] = (byKat[a.kategorie] || 0) + a.abzug; });
  const sumA = abzug.reduce((s, a) => s + a.abzug, 0) + fahrtkosten;
  const offen = invoices.filter((i) => i.status === 'offen').reduce((s, i) => s + restBetrag(i), 0);
  // Kleinunternehmergrenze: immer nach dem Tag des Zahlungseingangs, ohne Geräteverkauf und Erstattungen
  const umsatz = summeIn(zu, jahr) + andere.filter((z) => einnahmeArt(z.andere).ku).reduce((s, z) => s + z.betrag, 0);
  const gewinn = sumE - sumA;
  const ruecklage = Math.max(0, Math.round((gewinn * (S.steuerRuecklage ?? 25)) / 100));
  // Zahlungen an beiden Jahreswechseln, die noch keinem Jahr zugeordnet sind
  const neujahr = [Number(jahr) - 1, Number(jahr)].flatMap((j) => neujahrZahlungen(j, invoices, ausgaben).filter((x) => x.offen).map((x) => ({ ...x, wechsel: j })));
  return { andere, neujahr, ausgaben, anlagen, einnahmen, aus, abzug, fa, km, fahrtkosten, sumE, sumA, byKat, gewinn, ruecklage, offen, umsatz };
}

route('/finanzen', async (_, q) => {
  const jahr = q.jahr || String(new Date().getFullYear());
  const d = await financeData(jahr);
  const kats = Object.entries(d.byKat).sort((a, b) => b[1] - a[1]);
  render('Finanzen', `
    ${yearSeg('#/finanzen', jahr, lastYears())}
    <div class="card profit profit-hero mt">
      <div class="ph-kopf"><span>Gewinn ${jahr}</span><span class="ph-chip">${S.jahresabschluss?.[jahr] ? 'abgeschlossen' : 'vorläufig'}</span></div>
      <div class="profit-value ${d.gewinn < 0 ? 'neg' : ''}" ${d.gewinn > 0 ? `data-count="${d.gewinn}" data-money` : ''}>${money(d.gewinn)}</div>
      <div class="geld-rechnung">
        <div><span>Einnahmen (bezahlt)</span><b>${money(d.sumE)}</b></div>
        ${d.andere.length ? `<div class="leise"><span>davon andere Einnahmen</span><span>${money(d.andere.reduce((s, z) => s + z.betrag, 0))}</span></div>` : ''}
        <div><span>Ausgaben mit Fahrten</span><b>− ${money(d.sumA)}</b></div>
        ${d.offen ? `<div class="leise"><span>Noch offen, nicht im Gewinn</span><span>${money(d.offen)}</span></div>` : ''}
      </div>
      ${d.ruecklage ? `<div class="ph-ruecklage">${icon('bank')}<span class="grow">Für die Steuer zurücklegen (${S.steuerRuecklage ?? 25} %)</span><b>${money(d.ruecklage)}</b></div>` : ''}
    </div>
    ${d.ruecklage ? `<p class="muted small">Die Rücklage ist ein Richtwert, etwa ${money(Math.round(d.ruecklage / 12))} im Monat. Den Satz änderst du in den Einstellungen.</p>` : ''}
    <h3 class="section">Ausgaben nach Kategorie</h3>
    <div class="card">
      ${kats.length || d.km ? katBalken([...kats, ...(d.fahrtkosten ? [[FAHRTEN_NAME, d.fahrtkosten]] : [])].sort((x, y) => y[1] - x[1])) : '<div class="muted small">Noch keine Ausgaben erfasst.</div>'}
      ${d.km ? `<p class="muted small">Fahrten: ${fmtNum(d.km)} km × 0,30 €</p>` : ''}
    </div>
    <div class="quick">
      <a class="btn ghost" href="#/ausgabe/neu">🧾 Ausgabe</a>
      <a class="btn ghost" href="#/fahrt/neu">🚗 Fahrt</a>
      <a class="btn ghost" href="#/auswertung?jahr=${jahr}">📊 Auswertung</a>
      <a class="btn ghost" href="#/ausgaben?jahr=${jahr}">📋 Alle Ausgaben bearbeiten</a>
    </div>
    <h3 class="section">Für die Anlage EÜR in ELSTER</h3>
    <div class="card">
      ${elsterKurz(elsterWerte(d, jahr)).trim()}
      <p class="muted small">${formularHinweis(jahr)}</p>
      <a class="btn block" href="#/elster?jahr=${jahr}">${icon('fileEdit')} Schritt für Schritt eintragen</a>
    </div>
    ${d.anlagen.length ? `<h3 class="section">Geräteliste</h3>
    <div class="card">${d.anlagen.map(({ a, afa, abgang, rest }) => `<a class="info-zeile menue-zeile" href="#/ausgabe/${a.id}"><span class="liste-av c-orange">${icon('package')}</span><span class="grow"><b>${esc(a.beschreibung || a.kategorie)}</b><small>gekauft am ${fmtDate(a.datum)} für ${money(betrieblich(a))}, auf ${a.afaJahre} Jahre<br>${a.verkauft && yearOf(a.verkauft) <= jahr ? `verkauft am ${fmtDate(a.verkauft)}, Restwert ${money(abgang)} abgezogen` : `Rest Ende ${jahr}: ${money(rest)}`}</small></span><b>${money(afa)}</b></a>`).join('')}
      <p class="muted small">Der Betrag rechts zählt ${jahr} als Abschreibung. ELSTER fragt diese Angaben in der Anlage AVEÜR ab.</p></div>` : ''}
    <h3 class="section">Für die Steuer</h3>
    <div class="card">
      <p class="small">Die Datei enthält alle Einnahmen, Ausgaben und Fahrten ${jahr} – öffnet sich in Excel, Numbers oder Google Tabellen. Ideal zum Übertragen in die Anlage EÜR bei ELSTER.</p>
      <div class="quick"><button class="btn" id="csv">📊 Excel-Datei (CSV) teilen</button><button class="btn ghost" id="belege">🧾 Alle Belege teilen</button></div>
      <p class="muted small">Kleinunternehmergrenze: ${money(d.umsatz)} Einnahmen ${jahr} nach Zahlungseingang. Grenze im laufenden Jahr 100.000 €, für ${Number(jahr) + 1} zählen 25.000 €. Vereinfachte Übersicht – ersetzt keine Steuerberatung.</p>
    </div>
  `);
  $('#csv').addEventListener('click', () => {
    const c = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const eur = (cents) => (cents / 100).toFixed(2).replace('.', ',');
    const rows = [[`Einnahmen-Überschuss-Rechnung ${jahr} – ${S.firma}`], [], ['Datum', 'Art', 'Kategorie', 'Beschreibung', 'Betrag (EUR)', 'Beleg']];
    d.einnahmen.forEach((z) => rows.push([fmtDate(z.datum), 'Einnahme', z.andere ? einnahmeArt(z.andere).euer : 'Betriebseinnahme (§ 19 UStG)', `${z.nummer} ${z.kunde.name}`.trim() + (z.jahr !== yearOf(z.datum) ? ` (gehört zu ${z.jahr}, § 11 EStG)` : ''), eur(z.betrag), z.nummer]));
    d.aus.filter((a) => !a.afaJahre).forEach((a) => rows.push([fmtDate(a.datum), 'Ausgabe', a.kategorie === KFZ_KATEGORIE ? `${a.kategorie} (nicht abgezogen, km-Pauschale)` : a.kategorie, `${a.beschreibung} (${a.zahlung})${a.privat ? ` – ${100 - a.privat} % beruflich von ${eur(a.betrag)} €` : ''}${ausgabeJahr(a) !== yearOf(a.datum) ? ` (gehört zu ${ausgabeJahr(a)}, § 11 EStG)` : ''}`, eur(-betrieblich(a)), a.fotoAnzahl ? 'Foto in App' : 'fehlt']));
    d.fa.forEach((f) => rows.push([fmtDate(f.datum), 'Ausgabe', 'Fahrtkosten (0,30 €/km)', `${fmtNum(f.km)} km – ${f.zweck}`, eur(-Math.round(num(f.km) * KM_SATZ)), 'Fahrtenbuch']));
    d.anlagen.forEach(({ a, afa }) => rows.push([`31.12.${jahr}`, 'Ausgabe', AFA_NAME, `${a.beschreibung || a.kategorie}, gekauft ${fmtDate(a.datum)}, Nutzungsdauer ${a.afaJahre} Jahre`, eur(-afa), a.fotoAnzahl ? 'Foto' : '']));
    d.anlagen.filter((x) => x.abgang).forEach(({ a, abgang }) => rows.push([fmtDate(a.verkauft), 'Ausgabe', REST_NAME, a.beschreibung || a.kategorie, eur(-abgang), '']));
    if (d.anlagen.length) rows.push([], ['', 'Geräteliste (Anlage AVEÜR)'], ['Kaufdatum', 'Gerät', 'Nutzungsdauer (Jahre)', 'Kaufpreis (beruflich)', `Abschreibung ${jahr}`, `Rest Ende ${jahr}`, 'Verkauft am', 'Restwert beim Verkauf'],
      ...d.anlagen.map(({ a, afa, abgang, rest, weg }) => [fmtDate(a.datum), a.beschreibung || a.kategorie, a.afaJahre, eur(betrieblich(a)), eur(afa), eur(rest), weg ? fmtDate(a.verkauft) : '', abgang ? eur(abgang) : '']));
    rows.push([], ['', 'Ausgaben nach Kategorie'], ...Object.entries(d.byKat).sort((a, b) => b[1] - a[1]).map(([k, v]) => ['', k, '', '', eur(-v)]));
    const w = elsterWerte(d, jahr);
    rows.push([], ['', `Übertrag für die Anlage EÜR (Zeilen aus dem Formular ${EUER_JAHR})`], ...Object.entries(w.zeilen).map(([z, x]) => [`Zeile ${z}`, EUER_ZEILEN[z], '', '', eur(x.betrag)]), ['Zeile 23', 'Summe Betriebseinnahmen', '', '', eur(w.einnahmen)], ['Zeile 76', 'Summe Betriebsausgaben', '', '', eur(w.ausgaben)]);
    rows.push([], ['', 'Summe Einnahmen', '', '', eur(d.sumE)], ['', 'Summe Ausgaben', '', '', eur(-d.sumA)], ['', 'Gewinn', '', '', eur(d.gewinn)], ['', 'Steuer-Rücklage (Richtwert)', '', '', eur(d.ruecklage)]);
    const csv = '﻿' + rows.map((r) => r.map(c).join(';')).join('\r\n');
    saveFile(new Blob([csv], { type: 'text/csv' }), `EUeR-${jahr}-Toths-Reinigung.csv`);
  });
  $('#belege').addEventListener('click', async () => {
    const files = [];
    for (const a of [...d.aus, ...d.andere.map((z) => ({ ...z.andere, kategorie: 'Einnahme' }))]) {
      const photos = await DB.by('photos', 'visitId', a.id);
      photos.forEach((p, i) => files.push({ blob: p.blob, name: `${a.datum}_${a.kategorie.split(' ')[0]}_${eur2(a.betrag)}${i ? `_${i + 1}` : ''}.jpg` }));
    }
    if (!files.length) return toast('Keine Belegfotos in diesem Jahr');
    if (!(await shareFiles(files, `Belege ${jahr}`))) toast('Teilen wird auf diesem Gerät nicht unterstützt');
  });
});
// Betrag und Datum aus dem erkannten Text eines Kassenbons
function parseBon(text) {
  const betragRe = /(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/g;
  const betraege = (zeile) => [...String(zeile).matchAll(betragRe)].map((m) => Math.round(parseFloat(m[1].replace(/\./g, '') + '.' + m[2]) * 100));
  const zeilen = String(text || '').split('\n');
  // Zuerst die Zeile mit Summe/Gesamt, sonst den größten Betrag auf dem Bon
  const summe = zeilen.filter((z) => /zu zahlen|gesamt|summe|total/i.test(z) && betraege(z).length);
  let betrag = summe.length ? betraege(summe[summe.length - 1]).pop() : null;
  if (!betrag) {
    const alle = zeilen.flatMap(betraege).filter((b) => b > 0 && b < 1000000);
    betrag = alle.length ? Math.max(...alle) : null;
  }
  const datum = (() => {
    const m = String(text || '').match(/(\d{2})\.(\d{2})\.(\d{4}|\d{2})/);
    if (!m) return null;
    const jahr = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${jahr}-${m[2]}-${m[1]}`;
    return Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? iso : null;
  })();
  return { betrag, datum };
}

// Bon-Foto lesen (nur in der Android-App, im Browser gibt es keine Texterkennung)
async function belegLesen(file, form) {
  if (!NATIVE) return;
  toast('🔎 Bon wird gelesen…');
  try {
    const data = (await blobToDataUrl(file)).split(',')[1];
    const { uri } = await native('Filesystem', 'writeFile', { path: `bon-${Date.now()}.jpg`, data, directory: 'CACHE' });
    const { text } = await native('TextRecognition', 'processImage', { path: uri });
    const { betrag, datum } = parseBon(text);
    if (betrag) form.betrag.value = (betrag / 100).toFixed(2); // Zahlenfeld: nur mit Punkt
    if (datum) form.datum.value = datum;
    form.dispatchEvent(new Event('input')); // Anzeige und Abschreibung mitziehen
    toast(betrag || datum ? '✓ Gelesen – bitte Betrag und Datum prüfen' : 'Nichts erkannt – bitte von Hand eintragen');
  } catch {
    toast('Bon konnte nicht gelesen werden');
  }
}

const eur2 = (cents) => (cents / 100).toFixed(2).replace('.', ',') + 'EUR';


/* ---------- Buchhaltung (Übersicht) ---------- */
route('/buchhaltung', async (_, q) => {
  const jetzt = String(new Date().getFullYear());
  const jahr = q.jahr || jetzt;
  const jahre = lastYears();
  const abgeschlossen = S.jahresabschluss?.[jahr];
  const d = await financeData(jahr);
  const invoices = await DB.all('invoices');
  const offen = invoices.filter((i) => i.status === 'offen');
  const overdue = offen.filter((i) => i.faellig < today());
  const objects = await DB.all('objects');
  const belegeFehlen = d.aus.filter((a) => !a.fotoAnzahl).length;
  // Bis zur Abgabe Ende Juli an das Vorjahr erinnern
  const vj = String(Number(jetzt) - 1);
  const dVj = jahr === jetzt && new Date().getMonth() < 7 && !S.jahresabschluss?.[vj] ? await financeData(vj) : null;
  const vorjahr = dVj && (dVj.sumE || dVj.sumA) ? dVj : null;
  // Monatsverlauf: Einnahmen und Ausgaben (inkl. km-Pauschale) je Monat
  const monate = Array.from({ length: 12 }, (_, i) => {
    const m = `${jahr}-${pad(i + 1)}`;
    const e = d.einnahmen.filter((z) => z.monat === m).reduce((s, z) => s + z.betrag, 0);
    const a = d.ausgaben.reduce((s, x) => s + abzugMonat(x, m), 0)
      + Math.round(d.fa.filter((f) => f.datum.startsWith(m)).reduce((s, f) => s + num(f.km), 0) * KM_SATZ);
    return { e, a };
  });
  const maxM = Math.max(1, ...monate.map((m) => Math.max(m.e, m.a)));
  const monatJetzt = jahr === jetzt ? new Date().getMonth() : -1;
  const diagramm = `<div class="mini-chart" aria-hidden="true">${monate.map((m, i) => `<div class="mc-spalte ${i === monatJetzt ? 'jetzt' : ''}">
      <div class="mc-balken"><i class="e" style="height:${Math.round((m.e / maxM) * 100)}%"></i><i class="a" style="height:${Math.round((m.a / maxM) * 100)}%"></i></div>
      <small>${'JFMAMJJASOND'[i]}</small></div>`).join('')}</div>`;
  render('Buchhaltung', `
    ${jahre.length > 1 ? yearSeg('#/buchhaltung', jahr, jahre) : ''}
    <div class="card profit profit-hero mt">
      <div class="ph-kopf"><span>Gewinn ${jahr}</span><span class="ph-chip">${abgeschlossen ? 'abgeschlossen' : 'vorläufig'}</span></div>
      <div class="profit-value ${d.gewinn < 0 ? 'neg' : ''}" ${d.gewinn > 0 ? `data-count="${d.gewinn}" data-money` : ''}>${money(d.gewinn)}</div>
      ${diagramm}
      <div class="ph-legende"><span><i class="e"></i>Einnahmen</span><span><i class="a"></i>Ausgaben</span></div>
      <div class="ph-werte">
        <div><small>Einnahmen</small><b>${money(d.sumE)}</b></div>
        <div><small>Ausgaben</small><b>− ${money(d.sumA)}</b></div>
        <div><small>Offen</small><b>${money(offen.reduce((s, i) => s + restBetrag(i), 0))}</b></div>
      </div>
      ${d.ruecklage ? `<div class="ph-ruecklage">${icon('bank')}<span class="grow">Für die Steuer zurücklegen (${S.steuerRuecklage ?? 25} %)</span><b>${money(d.ruecklage)}</b></div>` : ''}
    </div>
    ${vorjahr ? `<a class="card hint" href="#/jahresabschluss?jahr=${vj}">📅 <b>Steuer ${vj}:</b> Gewinn bisher ${money(vorjahr.gewinn)}. Jahresabschluss machen, Abgabe bis 31. Juli.</a>` : ''}
    ${festkostenHinweis()}
    ${await neujahrHinweis()}
    ${overdue.length ? `<a class="card hint rot" href="#/rechnungen?filter=offen">⏰ <b>${overdue.length} Rechnung${overdue.length === 1 ? '' : 'en'} überfällig</b> – jetzt Zahlungserinnerung schicken.</a>` : ''}
    ${belegeFehlen ? `<a class="card hint" href="#/ausgaben?jahr=${jahr}">🧾 Bei <b>${belegeFehlen} Ausgabe${belegeFehlen === 1 ? '' : 'n'}</b> fehlt noch das Belegfoto.</a>` : ''}
    <div class="qa">
      <a href="#/ausgabe/neu"><span>${icon('camera')}</span>Beleg</a>
      <a href="#/fahrt/neu"><span>${icon('truck')}</span>Fahrt</a>
      <a href="#/monatsabschluss"><span>${icon('calendar')}</span>Monat</a>
      <a href="#/jahresabschluss${q.jahr ? `?jahr=${jahr}` : ''}"><span>${icon('checkCircle')}</span>Jahr</a>
    </div>
    <h3 class="section">Laufend</h3>
    <div class="card menue">
      ${menueZeile(`#/ausgaben?jahr=${jahr}`, 'receipt', 'c-gold', 'Ausgaben', `${d.aus.length} in ${jahr} · ${money(d.aus.reduce((s, a) => s + betrieblich(a), 0))}`, belegeFehlen ? `${belegeFehlen} ohne Beleg` : '')}
      ${menueZeile(`#/einnahmen?jahr=${jahr}`, 'plus', 'c-gruen', 'Andere Einnahmen', d.andere.length ? `${d.andere.length} in ${jahr} · ${money(d.andere.reduce((s, z) => s + z.betrag, 0))}` : 'Gerät verkauft, Erstattung')}
      ${menueZeile('#/festkosten', 'repeat', 'c-lila', 'Feste Kosten', (S.festeKosten || []).length ? `${S.festeKosten.length} eingetragen` : 'Handy, Versicherung und Co.', festkostenFaellig().length ? `${festkostenFaellig().length} offen` : '')}
      ${menueZeile(`#/fahrten?jahr=${jahr}`, 'truck', 'c-blau', 'Fahrtenbuch', `${fmtNum(d.km)} km in ${jahr} · ${money(d.fahrtkosten)}`)}
      ${menueZeile('#/rechnungen?filter=offen', 'euro', 'c-rot', 'Offene Rechnungen', `${offen.length} offen`, overdue.length ? `${overdue.length} überfällig` : '')}
      ${menueZeile('#/preise', 'trendUp', 'c-gruen', 'Preisanpassung', 'Preise erhöhen & ankündigen', objects.some((o) => o.neuerPreis) ? 'geplant' : '')}
    </div>
    <h3 class="section">Steuer & Überblick</h3>
    <div class="card menue">
      ${menueZeile(`#/jahresabschluss${q.jahr ? `?jahr=${jahr}` : ''}`, 'checkCircle', 'c-gruen', 'Jahresabschluss', 'Schritt für Schritt zur EÜR')}
      ${menueZeile(`#/elster?jahr=${vorjahr && !q.jahr ? vj : jahr}`, 'fileEdit', 'c-gold', 'ELSTER-Hilfe', 'Zeile für Zeile, was du einträgst')}
      ${menueZeile('#/fragebogen', 'bank', 'c-blau', 'Fragebogen Finanzamt', fbErledigt() ? `Abgeschickt am ${fmtDate(S.fragebogen.gesendet)}` : 'Anmeldung beim Finanzamt ausfüllen', fbErledigt() || S.steuernummer ? '' : 'offen')}
      ${menueZeile(`#/finanzen?jahr=${jahr}`, 'book', 'c-indigo', 'Finanzen & Steuer', 'Gewinn, EÜR-Export, Belege')}
      ${menueZeile(`#/auswertung?jahr=${jahr}`, 'barChart', 'c-lila', 'Auswertung', 'Was bringt welches Haus?')}
      ${menueZeile('#/buchhaltung/tipps', 'bulb', 'c-orange', 'Tipps & Infos', 'Was du als Kleingewerbe beachten musst')}
    </div>
  `);
});

/* ---------- Tipps & Infos zur Buchhaltung (Kleingewerbe) ---------- */
route('/buchhaltung/tipps', () => {
  const punkt = (titel, text, offen = false) => `<details class="card grp" ${offen ? 'open' : ''}>
    <summary>${titel}</summary>
    <div class="grp-body"><div class="small">${text}</div></div>
  </details>`;
  render('Tipps & Infos', `
    <div class="card hint"><b>Stand 2026, ohne Gewähr.</b> Maßgeblich sind das Einkommensteuergesetz, das Umsatzsteuergesetz und die Verwaltungsanweisungen. Bei Unsicherheit frag das Finanzamt, die Kammer oder einen Steuerberater. Die offiziellen Quellen findest du bei ELSTER und beim Bundesfinanzministerium.</div>
    ${punkt('🧾 Belege aufbewahren', `<p>Buchungsbelege (Rechnungen, Kassenbons, Kontoauszüge) musst du <b>8 Jahre</b> aufbewahren (bis Ende 2024 waren es 10). Die App speichert Belegfotos an der Ausgabe. Halte zusätzlich eine Sicherung bereit.</p>`, true)}
    ${punkt('💶 Was du absetzen kannst', `<ul>
      <li>Reinigungsmittel, Material, Arbeitskleidung, Werkzeug</li>
      <li>Telefon, Internet, Porto, Büromaterial</li>
      <li>Versicherungen (z. B. Betriebshaftpflicht), Werbung, Gebühren</li>
      <li><b>Fahrten</b> mit dem eigenen Auto: 0,30 € je km. Damit sind Tanken und Werkstatt abgegolten, sie zählen nicht zusätzlich.</li>
      <li>Privat genutzte Anteile (z. B. Handy) nicht absetzen, nur den beruflichen Teil.</li>
    </ul>`)}
    ${punkt('🔧 Abschreibung und GWG', `<p><b>Geringwertige Wirtschaftsgüter</b> bis <b>800 € netto</b> kannst du im Jahr des Kaufs komplett absetzen (Sofortabschreibung). Zwischen 250 € und 1.000 € gibt es alternativ den <b>Sammelposten</b>, der über 5 Jahre gleichmäßig abgeschrieben wird.</p>
      <p>Teurere Anschaffungen (z. B. ein größeres Gerät) werden über die Nutzungsdauer abgeschrieben. Trägst du so ein Gerät als Ausgabe ein, rechnet die App das für dich aus. Bei 800 € netto bringt die Sofortabschreibung dir sofort einen Vorteil, deshalb lohnt sich eine Anschaffung zum Jahresende nur, wenn du sie ohnehin brauchst.</p>
      <p class="muted small">Der Bundesrat hat 2026 vorgeschlagen, die Grenze ab 2027 auf 1.200 € anzuheben. Der Bundestag hat das nicht übernommen (Stand Dezember 2026).</p>`)}
    ${punkt('🧮 Kleinunternehmer: Umsatzsteuer und Vorsteuer', `<p>Als Kleinunternehmer weist du keine Umsatzsteuer aus. Dafür kannst du auch keine Vorsteuer aus Einkäufen abziehen. Ausgaben zählen daher mit dem <b>vollen Bruttobetrag</b>. Die Umsatzgrenzen sind 25.000 € im Vorjahr und 100.000 € im laufenden Jahr.</p>`)}
    ${punkt('🏛️ Gewerbesteuer', `<p>Für Einzelunternehmer gibt es einen <b>Freibetrag von 24.500 € Gewinn</b> im Jahr. Liegt dein Gewinn darunter, fällt keine Gewerbesteuer an. Der Freibetrag gilt auch im Nebenberuf.</p>`)}
    ${punkt('📅 Zahlungen um Neujahr', `<p>Normal zählt der Tag, an dem das Geld fließt. Ausnahme: <b>Regelmäßige Zahlungen</b>, die zwischen 22. Dezember und 10. Januar <b>fällig und bezahlt</b> sind, zählen in dem Jahr, für das sie gedacht sind. Die App fragt dich bei solchen Zahlungen nach dem Jahr.</p>`)}
    ${punkt('💰 Steuer-Rücklage', `<p>Lege laufend einen Teil des Gewinns zurück. Die App rechnet dir den Richtwert im Finanzen-Tab aus. Die tatsächliche Steuer hängt von deinem Gesamteinkommen ab, also auch von deinem Hauptjob. Nach dem ersten Steuerbescheid kannst du den Prozentsatz anpassen.</p>`)}
    ${punkt('📅 Fristen und Ablauf', `<ul>
      <li>Fragebogen zur steuerlichen Erfassung nach der Gewerbeanmeldung (über ELSTER)</li>
      <li>Einkommensteuererklärung mit <b>Anlage EÜR</b>. Ohne Steuerberater ist die Abgabe in der Regel bis 31. Juli des Folgejahres fällig.</li>
      <li>Jahresabschluss-Checkliste in der Buchhaltung kurz vor Jahresende durchgehen</li>
    </ul>`)}
    <h3 class="section">🔧 Abschreibung Schritt für Schritt</h3>
    ${[
      ['Was ist Abschreibung überhaupt?', '<p>Teure Anschaffungen, die länger als ein Jahr nutzbar sind (z. B. ein Hochdruckreiniger), verteilst du über ihre Nutzungsdauer auf mehrere Jahre. Jedes Jahr setzt du einen Teil davon als Betriebsausgabe ab. Das nennt man AfA (Absetzung für Abnutzung).</p>'],
      ['Wann nutze ich welche Methode?', '<ul><li><b>bis 250 € netto:</b> sofort komplett absetzen (GWG)</li><li><b>250 bis 800 € netto:</b> wahlweise sofort (GWG) oder in den Sammelposten</li><li><b>Sammelposten:</b> alle Anschaffungen zwischen 250 und 1.000 € gemeinsam, 5 Jahre lang je ein Fünftel</li><li><b>über 800 € netto:</b> AfA über die Nutzungsdauer</li></ul>'],
      ['Was ist die Nutzungsdauer?', '<p>Die Zeit, in der ein Gerät voraussichtlich genutzt werden kann. Die Finanzverwaltung gibt in ihrer AfA-Tabelle Richtwerte vor, passend zu deiner Branche. Dort schaust du nach, wenn du den Wert festlegst.</p>'],
      ['Beispiel: Gerät für 1.200 € netto, Nutzungsdauer 5 Jahre', '<p>Jährliche AfA: 1.200 € : 5 = <b>240 € pro Jahr</b>.</p><p>Kaufst du es im März, rechnest du monatsgenau ab März, den Anschaffungsmonat voll mit: 10 Monate im ersten Jahr, also 200 €. Danach jeweils 240 €, im letzten Jahr der Rest.</p>'],
      ['Gilt die 800-€-Grenze auch als Kleinunternehmer?', '<p>Ja. Für die Grenze zählt immer der Preis <b>ohne MwSt.</b>, auch wenn du keine Vorsteuer abziehen kannst. Mit 19 % MwSt. sind das <b>952 €</b>. Abgesetzt wird bei dir aber der volle Preis mit MwSt. Kaufst du ohne MwSt., z. B. gebraucht von privat, liegt die Grenze bei 800 €.</p>'],
      ['Was ist ein GWG-Verzeichnis?', '<p>Bei GWG zwischen 250 und 800 € netto musst du die Anschaffungen in einem Verzeichnis festhalten: Gerät, Datum, Preis, Nutzung. In der EÜR gibt es dafür eine gemeinsame Zeile. Die Belegfotos in der App helfen dabei.</p>'],
      ['Wie gehe ich mit Handy und Laptop um?', '<p>Liegt der Preis unter 800 € netto, kannst du das Gerät als GWG sofort absetzen, soweit du es beruflich nutzt. Bei privater Mitnutzung nur den beruflichen Anteil. Das kannst du bei der Ausgabe in der App mit dem privaten Anteil festhalten.</p><p>Darüber kommt es auf das Gerät an: Computer, Laptop und Tablet darfst du trotzdem im Kaufjahr komplett absetzen. Ein <b>Handy</b> verteilst du auf 5 Jahre.</p>'],
      ['Muss ich auch das Auto abschreiben?', '<p>Nein. Für deinen Privatwagen gilt die Kilometerpauschale von 0,30 € je km. Damit sind die Abschreibung und alle Kfz-Kosten abgegolten. Ein Auto gibst du in der App daher nicht als Anschaffung an.</p>'],
      ['Was passiert, wenn ich ein Gerät verkaufe?', '<p>Der ganze Verkaufspreis ist eine Betriebseinnahme, auch wenn du das Gerät teilweise privat genutzt hast. Ist es noch nicht vollständig abgeschrieben, ziehst du den Restwert gleichzeitig ab. Trag den Verkauf unter „Andere Einnahmen“ ein, dann rechnet die App das aus.</p>'],
      ['Gebrauchte Geräte: gilt das Gleiche?', '<p>Ja. Entscheidend ist der Kaufpreis, nicht ob das Gerät neu oder gebraucht ist. Für die Nutzungsdauer bei Gebrauchten gibt es Sonderregeln, die du beim Finanzamt nachschlagen kannst.</p>'],
      ['Zählen Lieferung und Montage zum Preis?', '<p>Ja, Anschaffungsnebenkosten wie Versand oder Montage gehören zum Anschaffungspreis. Für die GWG-Grenze zählen sie also mit.</p>'],
    ].map(([q, a]) => `<details class="card grp"><summary>${q}</summary><div class="grp-body"><div class="small">${a}</div></div></details>`).join('')}
    <h3 class="section">❓ Häufige Fragen</h3>
    ${[
      ['Muss ich eine Steuererklärung machen, auch bei wenig Umsatz?', 'Wenn das Finanzamt dich dazu auffordert, ja. Auch bei kleinem Gewinn kannst du verpflichtet sein. Im Zweifel fragst du bei der Kammer oder beim Finanzamt nach.'],
      ['Welche Anlagen brauche ich?', 'Die Einkommensteuererklärung mit der Anlage G und dazu die Anlage EÜR. Was du in welche Zeile einträgst, zeigt dir die ELSTER-Hilfe in der Buchhaltung.'],
      ['Muss ich Umsatzsteuer auf die Rechnung schreiben?', 'Nein, als Kleinunternehmer weist du keine Umsatzsteuer aus. Stattdessen steht auf der Rechnung der Hinweis nach § 19 UStG. Den setzt die App automatisch.'],
      ['Was zählt als Betriebsausgabe?', 'Alles, was für deine Reinigungsarbeit nötig ist: Material, Telefon, Versicherung, Fahrten, Werbung. Private Anteile zählen nicht.'],
      ['Was passiert mit Ausgaben vor dem Gewerbebeginn?', 'Du kannst sie absetzen, z. B. die Gewerbeanmeldung oder erste Putzmittel. Sie zählen in dem Jahr, in dem du sie bezahlt hast, auch wenn du erst im Jahr danach startest. Für das Jahr gibst du dann eine Anlage EÜR mit Verlust ab. Trag sie mit dem Zahlungstag ein, die App ordnet sie richtig zu.'],
      ['Brauche ich eine Betriebshaftpflicht?', 'Nicht gesetzlich vorgeschrieben, aber dringend empfohlen, sobald du für mehrere Auftraggeber in fremden Gebäuden arbeitest. Der Vertrag sollte Reinigungsarbeiten ausdrücklich einschließen.'],
      ['Muss ich in die Kammer?', 'Oft ja. Bei geringem Gewinn gibt es häufig Ermäßigungen oder Befreiungen. Frag bei der IHK oder Handwerkskammer nach.'],
      ['Was mache ich, wenn ich einen Fehler gemacht habe?', 'Du kannst die Erklärung in ELSTER korrigieren oder dagegen Einspruch einlegen. Dafür gibt es eine Frist, die im Bescheid steht.'],
      ['Wie lange muss ich Belege aufbewahren?', '8 Jahre, gerechnet ab dem Ende des Jahres. Die Belegfotos in der App und eine Sicherung helfen dabei.'],
      ['Wann ist die Abgabefrist?', 'Ohne Steuerberater in der Regel bis 31. Juli des Folgejahres. Wenn du einen Berater beauftragst, gibt es meist eine längere Frist.'],
    ].map(([q, a]) => `<details class="card grp"><summary>${q}</summary><div class="grp-body"><div class="small">${a}</div></div></details>`).join('')}
    ${punkt('📌 Häufige Fehler', `<ul>
      <li>Belege fehlen oder sind nicht mit dem Betrag und Datum vollständig</li>
      <li>Private Ausgaben vermischt mit betrieblichen</li>
      <li>Fahrten ohne Datum, km-Stand oder Ziel – das Finanzamt verlangt diese Angaben</li>
      <li>Kosten vor dem Gewerbebeginn vergessen (z. B. Gewerbeanmeldung, erste Reinigungsmittel – sie zählen als vorweggenommene Betriebsausgaben)</li>
    </ul>`)}
  `, { tab: '', back: true });
});

/* ---------- Jahresabschluss-Assistent: Schritt für Schritt zur EÜR ---------- */
// Prüft das Jahr auf typische Lücken, bevor die Werte in die Anlage EÜR (ELSTER) übertragen werden.
function jahresabschlussPruefung(jahr, d, invoices, visits, omap = {}) {
  const luecken = nummernLuecken(invoices).filter((l) => l.key.endsWith(`-${jahr}`));
  const ohneBeleg = d.aus.filter((a) => !a.fotoAnzahl && a.kategorie !== KFZ_KATEGORIE);
  const offen = invoices.filter((i) => i.status === 'offen' && yearOf(i.datum) === jahr);
  const unbilled = visits.filter((v) => yearOf(v.datum) === jahr && einsatzOffen({ invoices, omap }, v));
  const fahrtenFehler = d.fa.filter((f) => fahrtMaengel(f).length);
  const gross = d.aus.filter(afaOffen);
  const ku = d.umsatz <= KU_GRENZE_VORJAHR;
  return [
    { ok: !luecken.length, titel: 'Rechnungsnummern lückenlos',
      text: luecken.length ? `Es fehlen: ${luecken.map((l) => `${l.key}-${l.fehlend.map((n) => String(n).padStart(3, '0')).join(', ')}`).join('; ')}. Halte fest, warum (z. B. „Entwurf, nie versendet“).` : 'Alle Nummern sind fortlaufend vergeben.',
      href: '#/rechnungen' },
    { ok: !ohneBeleg.length, titel: 'Belege vollständig',
      text: ohneBeleg.length ? `Bei ${ohneBeleg.length} Ausgabe${ohneBeleg.length === 1 ? '' : 'n'} fehlt das Belegfoto (${money(ohneBeleg.reduce((s, a) => s + betrieblich(a), 0))}). Belege 8 Jahre aufbewahren.` : 'Zu jeder Ausgabe gibt es ein Belegfoto.',
      href: '#/ausgaben' },
    { ok: !offen.length, titel: 'Offene Rechnungen geklärt', warn: true,
      text: offen.length ? `${offen.length} Rechnung${offen.length === 1 ? '' : 'en'} aus ${jahr} noch offen (${money(offen.reduce((s, i) => s + restBetrag(i), 0))}). Sie zählen erst im Jahr der Zahlung als Einnahme.` : 'Alle Rechnungen des Jahres sind bezahlt oder storniert.',
      href: '#/rechnungen?filter=offen' },
    { ok: !unbilled.length, titel: 'Alle Einsätze abgerechnet', warn: true,
      text: unbilled.length ? `${unbilled.length} ${unbilled.length === 1 ? 'Einsatz' : 'Einsätze'} aus ${jahr} ohne Rechnung. Prüfe im Monatsabschluss, ob etwas vergessen wurde.` : 'Jeder Einsatz steckt in einer Rechnung.',
      href: '#/monatsabschluss' },
    { ok: !fahrtenFehler.length, titel: 'Fahrtenbuch vollständig',
      text: fahrtenFehler.length ? `${fahrtenFehler.length} von ${d.fa.length} Fahrten sind unvollständig (Datum, km-Stand, Strecke, Zweck, Ziel).` : `${d.fa.length} Fahrten, ${fmtNum(d.km)} km = ${money(d.fahrtkosten)} Fahrtkosten.`,
      href: `#/fahrten?jahr=${jahr}` },
    { ok: ku, titel: 'Kleinunternehmergrenze', warn: !ku,
      text: ku ? `Einnahmen ${jahr}: ${money(d.umsatz)} – unter 25.000 €, damit bleibst du ${Number(jahr) + 1} Kleinunternehmer.` : `Einnahmen ${jahr}: ${money(d.umsatz)} – über 25.000 €. Ab ${Number(jahr) + 1} gilt die Kleinunternehmerregelung nicht mehr. Bitte mit Finanzamt oder Steuerberater klären.`,
      href: '#/rechnungen' },
    { ok: !gross.length, titel: 'Größere Anschaffungen geprüft', warn: true,
      text: gross.length ? `${gross.map((a) => `${esc(a.beschreibung || a.kategorie)} (${money(betrieblich(a))})`).join(', ')}: Öffne die Ausgabe und wähle, über wie viele Jahre sie verteilt wird.` : d.anlagen.length ? `${d.anlagen.length} ${d.anlagen.length === 1 ? 'Gerät wird' : 'Geräte werden'} über mehrere Jahre verteilt.` : 'Kein teures Gerät ohne Angabe zur Abschreibung.',
      href: gross.length ? `#/ausgabe/${gross[0].id}` : `#/finanzen?jahr=${jahr}` },
    { ok: !d.neujahr.length, titel: 'Zahlungen um Neujahr zugeordnet', warn: true,
      text: d.neujahr.length ? `${d.neujahr.length} ${d.neujahr.length === 1 ? 'Zahlung kann' : 'Zahlungen können'} auch ins Nachbarjahr zählen. Wähle, für welches Jahr sie ${d.neujahr.length === 1 ? 'war' : 'waren'}.` : 'Keine offene Zuordnung rund um den Jahreswechsel.',
      href: `#/neujahr?jahr=${d.neujahr[0]?.wechsel ?? jahr}` },
  ];
}

route('/jahresabschluss', async (_, q) => {
  const jetzt = new Date();
  const jahr = q.jahr || String(jetzt.getMonth() < 7 ? jetzt.getFullYear() - 1 : jetzt.getFullYear());
  const [d, { invoices, visits, omap }] = await Promise.all([financeData(jahr), loadAll()]);
  const checks = jahresabschlussPruefung(jahr, d, invoices, visits, omap);
  const fertig = checks.filter((c) => c.ok).length;
  const erledigt = S.jahresabschluss?.[jahr];
  const jahre = [...new Set([...lastYears(), Number(jahr)])].sort();
  render(`Jahresabschluss ${jahr}`, `
    ${yearSeg('#/jahresabschluss', jahr, jahre)}
    <div class="card mt">
      <div class="row between"><b>${fertig} von ${checks.length} Punkten in Ordnung</b>${erledigt ? `<span class="badge ok">abgeschlossen am ${fmtDate(erledigt)}</span>` : ''}</div>
      <div class="bar"><div style="width:${Math.round((fertig / checks.length) * 100)}%"></div></div>
      <div class="muted small">Abgabe der Steuererklärung ${jahr} ohne Steuerberater in der Regel bis 31. Juli ${Number(jahr) + 1}.</div>
    </div>
    <h3 class="section">Prüfen</h3>
    ${checks.map((c, i) => `<a class="card link pruefpunkt ${c.ok ? 'ok' : c.warn ? 'warn' : 'offen'}" href="${c.href}">
      <span class="pruef-icon">${icon(c.ok ? 'check' : c.warn ? 'info' : 'alert')}</span>
      <span class="grow"><b>${i + 1}. ${c.titel}</b><span class="small muted">${c.text}</span></span>
    </a>`).join('')}
    <h3 class="section">Werte für die Anlage EÜR</h3>
    <div class="card">
      ${elsterKurz(elsterWerte(d, jahr)).trim()}
      <p class="muted small mt">${formularHinweis(jahr)} Einnahmen nach Zahlungseingang, privater Anteil abgezogen. Ersetzt keine Steuerberatung.</p>
      <a class="btn block" href="#/elster?jahr=${jahr}">${icon('fileEdit')} Schritt für Schritt in ELSTER eintragen</a>
      <a class="btn ghost block" href="#/finanzen?jahr=${jahr}">📊 Zur EÜR-Datei und den Belegen</a>
    </div>
    <button class="btn ghost block" id="abschluss">${erledigt ? 'Abschluss zurücknehmen' : `✓ Jahresabschluss ${jahr} als erledigt markieren`}</button>
  `, { tab: '', back: true });
  $('#abschluss').addEventListener('click', async () => {
    S.jahresabschluss = { ...(S.jahresabschluss || {}) };
    if (erledigt) delete S.jahresabschluss[jahr];
    else { S.jahresabschluss[jahr] = today(); confetti(); }
    await saveSettings();
    router();
  });
});
