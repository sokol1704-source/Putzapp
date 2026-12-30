'use strict';

/* ---------- Papierkorb ---------- */
// Gelöschtes bleibt 30 Tage erhalten. Ein Eintrag bündelt alles, was zusammen gelöscht wurde:
//   eintraege: [{ store, item }]          die gelöschten Datensätze
//   wieder:    [{ store, id, felder }]    Verknüpfungen, die beim Wiederherstellen zurückgesetzt werden
//   fotos:     [id]                       Fotos bleiben in ihrer Tabelle liegen und werden erst beim Leeren entfernt
const PAPIERKORB_TAGE = 30;
const PAPIERKORB_ICON = { einnahmen: 'euro', zaehler: 'gauge', aufgaben: 'clipboard', customers: 'users', objects: 'building', visits: 'checkSquare', appointments: 'calendar', invoices: 'receipt', angebote: 'fileEdit', maengel: 'alert', winter: 'snow', ausgaben: 'receipt', fahrten: 'truck', material: 'droplet', akquise: 'target', schluessel: 'key', unterschriften: 'edit', photos: 'camera' };

async function inPapierkorb({ titel, unter = '', art, eintraege = [], wieder = [], fotos = [] }) {
  // Erst sichern, dann löschen: Bricht die App dazwischen ab, geht nichts verloren
  const p = await DB.put('papierkorb', { titel, unter, art: art || eintraege[0].store, geloescht: new Date().toISOString(), eintraege, wieder, fotos });
  for (const { store, item } of eintraege) await DB.del(store, item.id);
  toast(`${titel} gelöscht`, { knopf: 'Rückgängig', fn: () => ausPapierkorb(p.id) });
  return p;
}
const fotoIds = async (...besitzer) => (await Promise.all(besitzer.map((id) => DB.by('photos', 'visitId', id)))).flat().map((f) => f.id);

// Grund, warum ein Eintrag gerade nicht zurückgeholt werden kann, oder '' wenn alles passt
async function papierkorbHindernis(p) {
  const dabei = new Set(p.eintraege.map((e) => e.item.id));
  const fehlt = async (store, id) => id && !dabei.has(id) && !(await DB.get(store, id));
  for (const { store, item } of p.eintraege) {
    if (await DB.get(store, item.id)) return 'Diesen Eintrag gibt es schon wieder.';
    if (item.objektId && ['visits', 'appointments', 'maengel', 'winter', 'schluessel', 'zaehler', 'aufgaben'].includes(store) && await fehlt('objects', item.objektId)) return 'Das Haus dazu ist gelöscht. Stelle zuerst das Haus wieder her.';
    if (store === 'objects' && await fehlt('customers', item.kundeId)) return 'Der Auftraggeber dazu ist gelöscht. Stelle zuerst den Auftraggeber wieder her.';
    if (['invoices', 'angebote'].includes(store) && (await DB.all(store)).some((x) => x.nummer === item.nummer)) return `Die Nummer ${item.nummer} ist inzwischen neu vergeben. Deshalb geht das Wiederherstellen nicht mehr.`;
  }
  // Einsätze der gelöschten Rechnung dürfen nicht zweimal abgerechnet werden
  for (const w of p.wieder) {
    if (!w.felder.rechnungId) continue;
    const x = await DB.get(w.store, w.id);
    if (x?.rechnungId && x.rechnungId !== w.felder.rechnungId) return 'Einsätze aus dieser Rechnung stehen inzwischen in einer anderen Rechnung. Deshalb geht das Wiederherstellen nicht mehr.';
  }
  if (p.art === 'photos' && !(await fotoBesitzer(p.wieder[0].felder.visitId))) return 'Der Eintrag zu diesem Foto ist gelöscht. Stelle zuerst den Eintrag wieder her.';
  return '';
}
async function fotoBesitzer(id) {
  for (const store of ['visits', 'maengel', 'winter', 'ausgaben', 'material', 'angebote', 'zaehler', 'aufgaben', 'einnahmen']) {
    const item = await DB.get(store, id);
    if (item) return { store, item };
  }
  return null;
}

async function ausPapierkorb(id) {
  const p = await DB.get('papierkorb', id);
  if (!p) return;
  const grund = await papierkorbHindernis(p);
  if (grund) return hinweis(grund);
  for (const { store, item } of p.eintraege) await DB.put(store, item);
  for (const w of p.wieder) {
    const x = await DB.get(w.store, w.id);
    if (x) await DB.put(w.store, { ...x, ...w.felder });
  }
  if (p.art === 'photos') {
    const b = await fotoBesitzer(p.wieder[0].felder.visitId);
    if (b && b.item.fotoAnzahl != null) await DB.put(b.store, { ...b.item, fotoAnzahl: (await DB.by('photos', 'visitId', b.item.id)).length });
  }
  await DB.del('papierkorb', id);
  haptik('erfolg');
  toast(`✓ ${p.titel} ist wieder da`);
  router();
}

async function papierkorbWeg(p) {
  for (const f of p.fotos) await DB.del('photos', f);
  await DB.del('papierkorb', p.id);
}
const papierkorbRest = (p) => PAPIERKORB_TAGE - daysBetween(isoDate(new Date(p.geloescht)), today());
async function papierkorbAufraeumen() {
  for (const p of await DB.all('papierkorb')) if (papierkorbRest(p) <= 0) await papierkorbWeg(p);
}

// Einzelnes Foto: gehört im Papierkorb niemandem und taucht deshalb nirgends mehr auf
async function fotoLoeschen(foto) {
  const visitId = foto.visitId;
  await DB.put('photos', { ...foto, url: undefined, visitId: `papierkorb:${foto.id}` });
  await inPapierkorb({ titel: 'Foto', art: 'photos', wieder: [{ store: 'photos', id: foto.id, felder: { visitId } }], fotos: [foto.id] });
}

route('/papierkorb', async () => {
  const liste = (await DB.all('papierkorb')).sort((a, b) => b.geloescht.localeCompare(a.geloescht));
  render('Papierkorb', `
    ${liste.length ? `<p class="muted">Gelöschtes bleibt ${PAPIERKORB_TAGE} Tage hier. Danach entfernt die App es für immer.</p>
    ${liste.map((p) => {
      const rest = papierkorbRest(p);
      return `<div class="card papier">
        <div class="info-zeile"><span class="liste-av">${icon(PAPIERKORB_ICON[p.art] || 'trash')}</span>
          <span class="grow"><b>${esc(p.titel)}</b><small>${p.unter ? `${esc(p.unter)}<br>` : ''}Gelöscht am ${fmtDate(isoDate(new Date(p.geloescht)))} · noch ${rest} Tag${rest === 1 ? '' : 'e'}${p.fotos.length && p.art !== 'photos' ? ` · ${p.fotos.length} Foto${p.fotos.length === 1 ? '' : 's'}` : ''}</small></span></div>
        <div class="quick"><button class="btn" type="button" data-zurueck="${p.id}">${icon('repeat')} Zurückholen</button><button class="btn danger ghost" type="button" data-weg="${p.id}">Endgültig löschen</button></div>
      </div>`;
    }).join('')}
    <button class="btn danger ghost block mt" type="button" id="leeren">${icon('trash')} Papierkorb leeren</button>`
    : `<div class="empty">Der Papierkorb ist leer.<br><span class="small">Was du löschst, liegt hier noch ${PAPIERKORB_TAGE} Tage bereit.</span></div>`}
  `);
  onView('click', async (e) => {
    const zurueck = e.target.closest('[data-zurueck]');
    if (zurueck) return ausPapierkorb(zurueck.dataset.zurueck);
    const weg = e.target.closest('[data-weg]');
    if (weg) {
      const p = liste.find((x) => x.id === weg.dataset.weg);
      if (!await frage(`${p.titel} endgültig löschen?`, { text: 'Das lässt sich nicht mehr rückgängig machen.', gefahr: true, ja: 'Löschen' })) return;
      await papierkorbWeg(p);
      router();
    }
  });
  $('#leeren')?.addEventListener('click', async () => {
    if (!await frage('Papierkorb leeren?', { text: `${liste.length} ${liste.length === 1 ? 'Eintrag wird' : 'Einträge werden'} für immer gelöscht.`, gefahr: true, ja: 'Leeren' })) return;
    for (const p of liste) await papierkorbWeg(p);
    toast('✓ Papierkorb geleert');
    router();
  });
});
