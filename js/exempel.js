// Sample data for ?demo= and the self-test. Kept in memory, never in the saved data.
//   uppland     the plot template with a season of crops
//   tom         nothing at all, as after a first installation
//   utan-odling the template without boxes
//   v2          data as the grid version of the app saved it
const Samples = (() => { // KARTA:exempeldata
  // [box, crop, sown or planted, harvested, note]. The date decides what is planned, growing or in
  // the diary, so that one season can be followed from start to end.
  const PLANTINGS = [
    ['Häcken 5', 'vitlok', '2025-09-16', '2026-07-24', '14 lökar.'],
    ['Soliga 1', 'potatis', '2025-05-10', '2025-08-22', '4 kg, något skorviga.'],
    ['Soliga 3', 'tomat', '2025-06-05', '2025-09-14', ''],
    ['Häcken 1', 'spenat', '2026-04-15', '2026-06-20', 'Fyra omgångar blad innan den gick i blom.'],
    ['Häcken 1', 'radisor', '2026-05-20', '2026-06-18', ''],
    ['Häcken 1', 'spenat', '2026-07-28', '2026-10-04', ''],
    ['Häcken 2', 'ruccola', '2026-05-10', '2026-06-30', 'Hål i bladen av jordloppor men god.'],
    ['Häcken 2', 'sallat', '2026-06-18', '2026-08-22', ''],
    ['Häcken 3', 'sallat', '2026-04-28', '2026-07-12', 'Började smaka beskt i slutet.'],
    ['Häcken 3', 'mangold', '2026-05-12', '2026-11-10', 'Skördad löpande hela sensommaren.'],
    ['Häcken 4', 'sockerartor', '2026-04-25', '2026-08-08', 'Ungefär två liter baljor.'],
    ['Häcken 6', 'radisor', '2026-04-18', '2026-05-24', 'Årets första skörd.'],
    ['Häcken 6', 'persilja', '2026-04-30', '2026-10-18', ''],
    ['Häcken 6', 'pakchoi', '2026-07-24', '2026-09-14', ''],
    ['Häcken 7', 'gronkal', '2026-06-06', null, ''],
    ['Soliga 1', 'potatis', '2026-05-08', '2026-09-20', '6 kg från hela lådan.'],
    ['Soliga 2', 'morotter', '2026-05-06', '2026-09-28', ''],
    ['Soliga 2', 'rodbetor', '2026-05-14', '2026-09-20', ''],
    ['Soliga 3', 'tomat', '2026-06-06', '2026-09-24', 'De sista gröna fick mogna inne.'],
    ['Soliga 3', 'basilika', '2026-06-06', '2026-09-08', ''],
    ['Soliga 4', 'squash', '2026-06-17', '2026-09-12', '']
  ];
  const PLANNED_DAYS = 14; // sowings this close are already entered as planned

  let template = null;
  async function loadTemplate() {
    if (!template) template = await (await fetch('tomter/uppland-2000.json')).json();
    return template;
  }

  function uppland(date) {
    const today = Season.dateStr(Season.toDate(date)), soon = Season.dateStr(Season.addDays(Season.toDate(date), PLANNED_DAYS));
    let s = Model.applyPlotTemplate(Model.emptyState(), template).state;
    const id = name => s.objects.find(o => o.name === name).id;
    [['Träd 1', 'appel'], ['Träd 3', 'plommon'], ['Träd 4', 'appel']].forEach(([name, species]) => { s = Model.setSpecies(s, id(name), species, 'frukt').state; });
    [[-12, 32], [-10.5, 31]].forEach(([x, y]) => { s = Model.addObject(s, 'buske', x, y, { species: 'hallon', name: '' }).state; });
    s = Model.addObject(s, 'buske', -14, 30, { species: 'svartavinbar', name: '' }).state;
    PLANTINGS.filter(p => p[2] <= soon).sort((a, b) => (a[3] || '9').localeCompare(b[3] || '9')).forEach(([box, cropId, planted, harvested, note]) => {
      s = Model.addCrop(s, id(box), cropId, planted).state;
      if (harvested && harvested <= today) s = Model.harvestCrop(s, id(box), Model.getEntry(s, id(box)).active.length - 1, harvested, note).state;
    });
    return s;
  }

  const cells = (x0, y0, x1, y1) => { const c = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) c.push([x, y]); return c; };
  const v2 = () => ({
    plot: { width: 20, height: 30, latitude: 59.9 },
    objects: [
      { id: 'obj-1', type: 'box', cells: cells(3, 5, 4, 6), name: 'Låda 1' },
      { id: 'obj-2', type: 'box', cells: cells(8, 5, 8, 6), name: 'Låda 2' },
      { id: 'obj-3', type: 'byggnad', cells: cells(12, 12, 17, 18), height: 6, name: 'Hus' },
      { id: 'obj-4', type: 'trad', cells: cells(2, 20, 3, 21), kind: 'frukt', species: 'appel', height: 4 }
    ],
    boxes: {
      'obj-1': { active: [{ cropId: 'radisor', plantedDate: '2026-05-20' }], history: [{ cropId: 'spenat', plantedDate: '2026-04-10', harvestedDate: '2026-05-18', note: 'Bra skörd' }] },
      'obj-2': { active: [], history: [] }
    }
  });

  function memory(data = {}) {
    return { data, getItem: k => (k in data ? data[k] : null), setItem(k, v) { data[k] = String(v); } };
  }

  async function seeds(name, date) { // { key: text } to put in a storage
    await loadTemplate();
    if (name === 'v2') return { [Model.OLD_STORAGE_KEY]: JSON.stringify(v2()) };
    if (name === 'tom') return {};
    if (name === 'utan-odling') return { [Model.STORAGE_KEY]: JSON.stringify(Model.applyPlotTemplate(Model.emptyState(), { ...template, objects: template.objects.filter(o => o.type !== 'box') }).state) };
    return { [Model.STORAGE_KEY]: JSON.stringify(uppland(date)) };
  }
  const storage = async (name, date) => memory(await seeds(name, date || Season.dateStr(new Date())));

  return { seeds, storage, memory, v2 };
})();
