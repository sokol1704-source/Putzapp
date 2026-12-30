'use strict';

/* ---------- Andere Einnahmen: Geräteverkauf, Erstattungen, Sonstiges ---------- */
// einnahmen: { id, datum, betrag, art, beschreibung, geraetId, fotoAnzahl }
// ku: zählt zur Kleinunternehmergrenze. Verkauftes Anlagevermögen zählt dort nicht (§ 19 Abs. 2 UStG), eine Erstattung ist kein Umsatz.
const EINNAHME_ART = {
  geraet: { name: 'Gerät verkauft', euer: 'Verkauf von Anlagevermögen', symbol: 'package', farbe: 'c-orange', ku: false },
  erstattung: { name: 'Geld zurückbekommen', euer: 'Erstattung', symbol: 'repeat', farbe: 'c-blau', ku: false },
  sonstiges: { name: 'Sonstige Einnahme', euer: 'Betriebseinnahme (§ 19 UStG)', symbol: 'euro', farbe: 'c-gruen', ku: true },
};
const einnahmeArt = (e) => EINNAHME_ART[e.art] || EINNAHME_ART.sonstiges;

// Ausgaben laden und verkaufte Geräte mit dem Verkaufstag versehen. Steht nur am Verkauf, deshalb nie doppelt gespeichert.
async function ausgabenMitVerkauf() {
  const [ausgaben, einnahmen] = await Promise.all([DB.all('ausgaben'), DB.all('einnahmen')]);
  const verkauft = new Map(einnahmen.filter((e) => e.art === 'geraet' && e.geraetId).map((e) => [e.geraetId, e.datum]));
  return ausgaben.map((a) => (verkauft.has(a.id) ? { ...a, verkauft: verkauft.get(a.id) } : a));
}

route('/einnahmen', async (_, q) => {
  const jahr = q.jahr || String(new Date().getFullYear());
  const liste = (await DB.all('einnahmen')).filter((e) => yearOf(e.datum) === jahr).sort((a, b) => b.datum.localeCompare(a.datum));
  render('Andere Einnahmen', `
    <p class="muted small">Geld, das nicht über eine Rechnung kommt. Bezahlte Rechnungen zählt die App von selbst.</p>
    <a class="btn block" href="#/einnahme/neu">${icon('plus')} Einnahme eintragen</a>
    <div class="mt">${yearSeg('#/einnahmen', jahr, lastYears())}</div>
    ${liste.length ? `<div class="card mt">${liste.map((e) => `<a class="info-zeile menue-zeile" href="#/einnahme/${e.id}"><span class="liste-av ${einnahmeArt(e).farbe}">${icon(einnahmeArt(e).symbol)}</span><span class="grow"><b>${esc(e.beschreibung || einnahmeArt(e).name)}</b><small>${fmtDate(e.datum)}, ${einnahmeArt(e).name}</small></span><b>${money(e.betrag)}</b></a>`).join('')}</div>
    <p class="muted small center">Zusammen ${money(liste.reduce((s, e) => s + e.betrag, 0))}</p>`
    : `<div class="empty">Keine anderen Einnahmen in ${jahr}.<br><span class="small">Zum Beispiel, wenn du ein altes Gerät verkaufst oder Geld erstattet bekommst.</span></div>`}
  `, { tab: '', back: true });
});

async function einnahmeForm(e, q = {}) {
  const isNew = !e;
  const ausgaben = await ausgabenMitVerkauf();
  e = e || { id: DB.uid(), datum: today(), betrag: 0, art: q.geraet || q.art === 'geraet' ? 'geraet' : 'sonstiges', beschreibung: '', geraetId: q.geraet || '' };
  const geraete = ausgaben.filter((a) => a.afaJahre && (!a.verkauft || a.id === e.geraetId));
  if (!geraete.some((a) => a.id === e.geraetId) && isNew) e.geraetId = '';
  const existing = isNew ? [] : await DB.by('photos', 'visitId', e.id);
  const pending = [];
  render(isNew ? 'Neue Einnahme' : 'Einnahme', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Woher kommt das Geld?', `
        <label>Art<select name="art">${Object.entries(EINNAHME_ART).map(([k, v]) => `<option value="${k}" ${k === e.art ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
        <label id="geraetFeld">Welches Gerät?<select name="geraetId"><option value="">Schon komplett abgesetzt</option>${geraete.map((a) => `<option value="${a.id}" ${a.id === e.geraetId ? 'selected' : ''}>${esc(a.beschreibung || a.kategorie)} (${yearOf(a.datum)})</option>`).join('')}</select></label>
        <label>Beschreibung<input name="beschreibung" value="${esc(e.beschreibung)}" placeholder="z. B. alter Staubsauger"></label>`)}
      ${abschnitt(2, 'Wie viel und wann?', `
        <div class="grid2"><label>Betrag (€) *<input name="betrag" type="number" step="0.01" min="0.01" inputmode="decimal" required value="${centsInput(e.betrag)}"></label>
        <label>Geld bekommen am<input type="date" name="datum" required value="${esc(e.datum)}"></label></div>
        <p class="muted small" id="artText"></p>`)}
      ${abschnitt(3, 'Beleg', '<div id="photos"></div>', 'z. B. Kaufvertrag oder Gutschrift')}
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Löschen</button>'}
      ${speicherLeiste('einnahmeInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `, { tab: '', back: true });
  photoEditor($('#photos'), existing, pending, [['beleg', 'Beleg']]);
  const f = $('#f');
  const info = () => {
    const betrag = toCents(f.betrag.value);
    const art = f.art.value;
    $('#geraetFeld').hidden = art !== 'geraet';
    const geraet = art === 'geraet' && geraete.find((a) => a.id === f.geraetId.value);
    const rest = geraet && f.datum.value ? restBeimVerkauf({ ...geraet, verkauft: f.datum.value }) : 0;
    $('#artText').textContent = geraet
      ? `Das Gerät hat noch einen Restwert von ${money(rest)}. Den zieht die App gleichzeitig als Ausgabe ab.${betrag ? ` Für die Steuer bleibt ein ${betrag >= rest ? 'Gewinn' : 'Verlust'} von ${money(Math.abs(betrag - rest))}.` : ''}`
      : art === 'geraet' ? 'Der ganze Betrag zählt als Einnahme. Zur Kleinunternehmergrenze zählt er nicht.'
        : art === 'erstattung' ? 'Zum Beispiel von der Versicherung oder für zurückgegebene Ware, die du als Ausgabe eingetragen hast. Zählt nicht zur Kleinunternehmergrenze.'
          : 'Zählt als Einnahme und zur Kleinunternehmergrenze. Für Arbeit bei Kunden schreib besser eine Rechnung.';
    $('#einnahmeInfo').innerHTML = `<b>${betrag ? money(betrag) : 'Betrag fehlt'}</b><small>${EINNAHME_ART[art].name}</small>`;
  };
  f.addEventListener('input', info);
  f.addEventListener('change', info);
  info();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#save').disabled) return;
    const art = f.art.value;
    const geraet = art === 'geraet' && geraete.find((a) => a.id === f.geraetId.value);
    const betrag = toCents(f.betrag.value);
    if (!(betrag > 0)) return hinweis('Bitte einen Betrag eintragen.');
    if (geraet && f.datum.value < geraet.datum) return hinweis(`Das Gerät hast du erst am ${fmtDate(geraet.datum)} gekauft. Bitte prüf das Datum.`);
    $('#save').disabled = true;
    Object.assign(e, { art, betrag, datum: f.datum.value, geraetId: geraet ? geraet.id : '', beschreibung: f.beschreibung.value.trim() || (geraet ? geraet.beschreibung : '') });
    await savePhotos(e.id, pending);
    e.fotoAnzahl = existing.length + pending.length;
    await DB.put('einnahmen', e);
    toast('✓ Einnahme gespeichert');
    go(`#/einnahmen?jahr=${yearOf(e.datum)}`, true);
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Einnahme löschen?', { gefahr: true, ja: 'Löschen' })) return;
    await inPapierkorb({ titel: 'Einnahme', unter: `${e.beschreibung || einnahmeArt(e).name} · ${money(e.betrag)}`, eintraege: [{ store: 'einnahmen', item: await DB.get('einnahmen', e.id) }], fotos: await fotoIds(e.id) });
    go('#/einnahmen', true);
  });
}
route('/einnahme/neu', (_, q) => einnahmeForm(null, q));
route('/einnahme/:id', async ({ id }) => {
  const e = await DB.get('einnahmen', id);
  return e ? einnahmeForm(e) : go('#/einnahmen', true);
});

/* ---------- Zahlungen um Neujahr (§ 11 EStG) ---------- */
// Regelmäßige Zahlungen, die vom 22.12. bis 10.1. fällig UND bezahlt sind, zählen in dem Jahr, zu dem sie gehören.
// Zurück kommen alle betroffenen Zahlungen am Wechsel jahr → jahr + 1. vorschlag: Jahr, falls die Rechnung es verrät.
function neujahrZahlungen(jahr, invoices, ausgaben) {
  const [alt, neu] = [String(jahr), String(Number(jahr) + 1)];
  const nah = (d) => !!d && d >= `${alt}-12-22` && d <= `${neu}-01-10`;
  const out = [];
  zufluesse(invoices).forEach((z) => {
    const i = z.inv;
    const regelmaessig = i.raten || i.monat || i.zeitraum || i.positionen?.some((p) => p.visitId);
    const faellig = i.raten ? z.quelle.faellig : i.faellig;
    if (!regelmaessig || !nah(z.datum) || !nah(faellig)) return;
    const j = String(i.monat || i.zeitraum || '').slice(0, 4);
    out.push({ store: 'invoices', satz: i, quelle: z.quelle, name: z.kunde?.name || z.nummer, unter: z.nummer, betrag: z.betrag, datum: z.datum, faellig, plus: true, vorschlag: j === alt || j === neu ? j : '' });
  });
  ausgaben.forEach((a) => {
    const faellig = a.faellig || a.datum;
    if (a.afaJahre || a.kategorie === KFZ_KATEGORIE || !(a.festId || a.steuerJahr) || !nah(a.datum) || !nah(faellig)) return;
    out.push({ store: 'ausgaben', satz: a, quelle: a, name: a.beschreibung || a.kategorie, unter: a.kategorie, betrag: betrieblich(a), datum: a.datum, faellig, plus: false, vorschlag: '' });
  });
  return out.map((x) => ({ ...x, offen: !x.quelle.steuerJahr && x.vorschlag !== yearOf(x.datum), jahr: steuerJahrVon(x.quelle, x.datum) }))
    .sort((a, b) => a.datum.localeCompare(b.datum));
}

// Hinweis auf der Buchhaltung: ab dem 22. Dezember für den kommenden Wechsel, bis Juli für den letzten
async function neujahrHinweis() {
  const t = today();
  const j = Number(t.slice(0, 4));
  const wechsel = t.slice(5) >= '12-22' ? j : t.slice(5) < '08-01' ? j - 1 : 0;
  if (!wechsel) return '';
  const [invoices, ausgaben] = await Promise.all([DB.all('invoices'), DB.all('ausgaben')]);
  const n = neujahrZahlungen(wechsel, invoices, ausgaben).filter((x) => x.offen).length;
  return n ? `<a class="card hint" href="#/neujahr?jahr=${wechsel}">📅 <b>${n} ${n === 1 ? 'Zahlung' : 'Zahlungen'} um Neujahr:</b> ${wechsel} oder ${wechsel + 1}? Bitte zuordnen.</a>` : '';
}

route('/neujahr', async (_, q) => {
  const t = today();
  const jahr = Number(q.jahr) || Number(t.slice(0, 4)) - (t.slice(5) >= '12-22' ? 0 : 1);
  const [invoices, ausgaben] = await Promise.all([DB.all('invoices'), DB.all('ausgaben')]);
  const liste = neujahrZahlungen(jahr, invoices, ausgaben);
  render('Zahlungen um Neujahr', `
    <div class="card"><b>Für welches Jahr war die Zahlung?</b>
      <p class="muted small">Regelmäßige Zahlungen, die zwischen 22. Dezember und 10. Januar fällig und bezahlt sind, zählen in dem Jahr, für das sie gedacht sind. Beispiel: Die Rechnung für Dezember ist am 2. Januar fällig und wird am 5. Januar bezahlt. Sie zählt noch ins alte Jahr.</p></div>
    ${liste.map((x, i) => `<div class="card nj-karte">
      <div class="info-zeile"><span class="liste-av ${x.plus ? 'c-gruen' : 'c-rot'}">${icon(x.plus ? 'euro' : 'receipt')}</span><span class="grow"><b>${esc(x.name)}</b><small>${esc(x.unter)}<br>fällig ${fmtDate(x.faellig)}, bezahlt ${fmtDate(x.datum)}</small></span><b>${x.plus ? '' : '− '}${money(x.betrag)}</b></div>
      <div class="seg" role="group" aria-label="Jahr wählen">${[jahr, jahr + 1].map((j) => `<button type="button" data-nr="${i}" data-jahr="${j}" class="${!x.offen && x.jahr === String(j) ? 'active' : ''}" aria-pressed="${!x.offen && x.jahr === String(j)}">${j}</button>`).join('')}</div>
      ${x.offen ? `<p class="muted small">${x.vorschlag ? `Vorschlag: ${x.vorschlag}, das steht so auf der Rechnung. ` : ''}Bis du wählst, zählt sie ${x.jahr}.</p>` : ''}
    </div>`).join('') || `<div class="empty">Keine Zahlungen, bei denen das eine Rolle spielt.<br><span class="small">Die App prüft Rechnungen und feste Kosten rund um Neujahr ${jahr + 1}.</span></div>`}
    <p class="muted small">Für die Kleinunternehmergrenze zählt immer der Tag, an dem das Geld kam. Das ändert sich hier nicht.</p>
  `, { tab: '', back: true });
  let laeuft = false;
  onView('click', async (ev) => {
    const b = ev.target.closest('[data-nr]');
    if (!b || laeuft) return;
    laeuft = true;
    const x = liste[Number(b.dataset.nr)];
    x.quelle.steuerJahr = b.dataset.jahr;
    await DB.put(x.store, x.satz);
    toast(`✓ Zählt ${b.dataset.jahr}`);
    router();
  });
});
