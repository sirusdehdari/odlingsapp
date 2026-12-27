// Tester för grundmodulerna i js/. Kör från webapp/:  node verktyg/test.js
// Skriver ut varje fel och en sammanfattning. Avslutar med kod 1 om något är fel.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const MODULES = ['js/geo.js', 'js/model.js', 'js/sun.js', 'js/season.js', 'js/advice.js'];

// Loads the plain scripts into a context of their own, with either the real data or fixtures.
function loadApp(dataSource) {
  const context = vm.createContext({});
  if (dataSource) vm.runInContext(dataSource, context, { filename: 'testdata' });
  else ['js/crops.js', 'js/berries.js', 'js/trees.js'].forEach(f => vm.runInContext(read(f), context, { filename: f }));
  ['js/boxes.js', ...MODULES].forEach(f => vm.runInContext(read(f), context, { filename: f }));
  return vm.runInContext('({ Geo, Model, Sun, Season, Advice, CROPS, BERRIES, FRUIT_TREES })', context);
}

let group = '', passed = 0;
const failures = [];
function ok(name, condition, info = '') {
  if (condition) passed++;
  else failures.push(`${group}: ${name}${info === '' ? '' : ` (fick ${typeof info === 'string' ? info : JSON.stringify(info)})`}`);
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const nearP = (a, b, e = 1e-6) => near(a[0], b[0], e) && near(a[1], b[1], e);
// Objects from another vm context have other prototypes, so values are compared as JSON.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = v => JSON.parse(JSON.stringify(v));
const equal = (name, got, want) => ok(name, same(got, want), got);
function test(name, fn) {
  group = name;
  try { fn(); } catch (e) { failures.push(`${name}: avbröts av ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
}
function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, writes: [], getItem(k) { return k in data ? data[k] : null; }, setItem(k, v) { this.writes.push(k); data[k] = String(v); } };
}

// ---------- Fixtures ----------

const P = (...cls) => cls.map(c => ({ cls: c, label: c }));
const crop = (name, days, family, feederType, zone, perioder, extra) => ({ name, growth: { germinateDays: [5, 10], harvestDays: days }, family, feederType, zone, maintenance: 'latt', perioder, companionGood: [], companionBad: [], ...extra });
const FIXTURE = {
  CROPS: {
    radisa: crop('Rädisa', [20, 30], 'kal', 'light', 'valfri', P('så', 'så-skörda', 'så-skörda', 'så-skörda', 'vila', 'vila'), { harvestMode: 'once', careSteps: [{ id: 'gallra', text: 'Gallra', fromDay: 7, toDay: 14 }, { id: 'rensa', text: 'Rensa', fromDay: 5, everyDays: 7, toDay: 20 }] }),
    mangold: crop('Mangold', [50, 60], 'spenatvaxt', 'light', 'skugga', P('så', 'vårda-skörda', 'skörda', 'skörda', 'skörda', 'vila'), { harvestMode: 'continuous', careSteps: [{ id: 'godsla', text: 'Gödsla', fromDay: 40, everyDays: 30 }] }),
    buskbona: crop('Buskböna', [55, 75], 'baljvaxt', 'builder', 'sol', P('så', 'så', 'vårda-skörda', 'skörda', 'skörda', 'vila')),
    bondbona: crop('Bondböna', [85, 100], 'baljvaxt', 'builder', 'skugga', P('så', 'vårda', 'skörda', 'skörda', 'vila', 'vila')),
    tomat: crop('Tomat', [60, 80], 'nattskatta', 'heavy', 'sol', P('vila', 'plantera', 'vårda', 'vårda-skörda', 'skörda', 'vila'), { companionGood: ['basilika'], companionBad: ['potatis'] }),
    potatis: crop('Potatis', [70, 110], 'nattskatta', 'heavy', 'sol', P('så', 'vårda', 'vårda', 'skörda', 'vila', 'vila')),
    squash: crop('Squash', [45, 60], 'gurkvaxt', 'heavy', 'sol', P('vila', 'plantera', 'vårda-skörda', 'skörda', 'vila', 'vila'), { fillsBox: true }),
    pumpa: crop('Pumpa', [90, 110], 'gurkvaxt', 'heavy', 'sol', P('vila', 'plantera', 'vårda', 'vårda', 'skörda', 'vila'), { fillsBox: true }),
    basilika: crop('Basilika', [30, 45], 'kransblommig', 'light', 'sol', P('vila', 'plantera', 'vårda-skörda', 'skörda', 'skörda', 'vila'), { effectRadius: 2 }),
    timjan: crop('Timjan', [35, 60], 'kransblommig', 'light', 'sol', P('plantera', 'skörda', 'skörda', 'skörda', 'vårda', 'vårda'), { harvestMode: 'continuous', careSteps: [{ id: 'klippa', text: 'Klipp ned', fromDay: 345, everyDays: 365 }] }),
    vitkal: crop('Vitkål', [70, 90], 'kal', 'heavy', 'sol', P('så', 'plantera', 'vårda', 'vårda', 'skörda', 'vila')),
    gronkal: crop('Grönkål', [60, 80], 'kal', 'heavy', 'skugga', P('så', 'plantera', 'vårda', 'vårda', 'skörda', 'skörda'))
  },
  BERRIES: { hallon: { name: 'Hallon', calendar: [{ from: '11-15', to: '03-31', kind: 'beskara', text: 'Klipp bort gamla skott' }, { from: '07-10', to: '09-30', kind: 'skorda', text: 'Plocka mogna bär' }, { from: '09-01', to: '10-31', kind: 'plantera', text: 'Plantera nya' }] }, aronia: { name: 'Aronia' } },
  FRUIT_TREES: { appel: { name: 'Äppelträd', calendar: [{ from: '02-01', to: '03-31', kind: 'beskara', text: 'Beskär kronan' }] } }
};
const { Geo, Model, Sun, Season, Advice } = loadApp(Object.entries(FIXTURE).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join('\n'));
const REAL = loadApp(null);
const TEMPLATE = JSON.parse(read('tomter/uppland-2000.json'));

const rect = (id, type, x, y, w, l, extra) => ({ id, type, shape: 'rect', x, y, w, l, rot: 0, ...extra });
const circle = (id, type, x, y, r, extra) => ({ id, type, shape: 'circle', x, y, r, ...extra });
function stateWith(objects, boxes = {}, latitude = 59.8) {
  const entries = Object.fromEntries(objects.filter(o => Model.isGrowing(o.type)).map(o => [o.id, { active: [], history: [], ...boxes[o.id] }]));
  return { ...Model.emptyState(), plot: Model.newRectPlot(40, 60, latitude), objects, boxes: entries };
}
const day = s => Season.toDate(s);
const sown = (cropId, plantedDate) => ({ cropId, plantedDate });

// ---------- Geometry ----------

test('Geometri', () => {
  const r = rect('a', 'box', 10, 10, 2, 4), t = { ...r, rot: 90 };
  ok('Rektangelns yta', near(Geo.area(r), 8));
  equal('Rektangelns omslutande ruta', Geo.bbox(r), { x0: 9, y0: 8, x1: 11, y1: 12 });
  ok('Roterad 90° byter bredd och längd', near(Geo.bbox(t).x0, 8) && near(Geo.bbox(t).y0, 9));
  ok('Punkt i roterad rektangel', Geo.contains(t, [11.5, 10]) && !Geo.contains(t, [10, 11.5]));
  ok('Bäring är medurs från norr', near(Geo.bearing([0, 0], [1, 0]), 90) && near(Geo.bearing([0, 0], [0, -1]), 180));
  ok('Ram fram och tillbaka', nearP(Geo.toFrame(...Geo.fromFrame(1.3, -2.7, 33), 33), [1.3, -2.7]));
  ok('rot är riktningen för l-sidan', nearP(Geo.local(rect('b', 'box', 0, 0, 1, 1, { rot: 90 }), 0, 1), [1, 0]));
  ok('Avstånd mellan rektanglar', near(Geo.distance(r, rect('b', 'box', 15, 10, 2, 2)), 3));
  ok('Avstånd snett', near(Geo.distance(rect('a', 'box', 0, 0, 2, 2), rect('b', 'box', 5, 6, 2, 2)), 5));
  ok('Överlapp ger 0', Geo.distance(r, rect('b', 'box', 10.5, 10, 0.2, 0.2)) === 0 && Geo.distance(rect('b', 'box', 10.5, 10, 0.2, 0.2), r) === 0);
  ok('Kors utan hörn i varandra ger 0', Geo.distance(rect('a', 'box', 0, 0, 10, 1), rect('b', 'box', 0, 0, 1, 10)) === 0);
  ok('Avstånd cirkel–rektangel', near(Geo.distance(circle('c', 'trad', 14, 10, 1), r), 2) && near(Geo.distance(r, circle('c', 'trad', 14, 10, 1)), 2));
  ok('Avstånd cirkel–cirkel', near(Geo.distance(circle('c', 'trad', 0, 0, 1), circle('d', 'trad', 3, 4, 1.5)), 2.5));
  ok('Sträcka genom, bredvid och in i en form', Geo.segmentHits(r, [0, 10], [20, 10]) && !Geo.segmentHits(r, [0, 13], [20, 13]) && Geo.segmentHits(r, [0, 10], [10, 10]) && !Geo.segmentHits(r, [0, 10], [8, 10]));
  ok('Sträcka och cirkel', Geo.segmentHits(circle('c', 'trad', 5, 1, 1.1), [0, 0], [10, 0]) && !Geo.segmentHits(circle('c', 'trad', 5, 1, 0.9), [0, 0], [10, 0]));
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]], poly = { id: 'l', type: 'altan', shape: 'poly', x: 0, y: 0, rot: 0, points: L };
  ok('L-form: yta och tyngdpunkt', near(Geo.polyArea(L), 12) && nearP(Geo.centroid(L), [5 / 3, 5 / 3]));
  ok('L-form: hacket ligger utanför', Geo.contains(poly, [1, 3]) && !Geo.contains(poly, [3, 3]) && near(Geo.pointDistance(poly, [3, 3]), 1));
  ok('Korsande sidor upptäcks', Geo.isSimple(L) && !Geo.isSimple([[0, 0], [2, 2], [2, 0], [0, 2]]));
  ok('Längdaxel: stående 0°, liggande 90°, kvadrat 0°', Geo.longAxisDeg([[2, 5], [0, 5], [0, 0], [2, 0]]) === 0 && Geo.longAxisDeg([[5, 2], [0, 2], [0, 0], [5, 0]]) === 90 && Geo.longAxisDeg([[5, 5], [0, 5], [0, 0], [5, 0]]) === 0);
  ok('Längdaxel för fler än fyra hörn', Geo.longAxisDeg([[0, 0], [2, 0], [2, 4], [2, 9], [0, 9]]) === 0);
});

// ---------- Migration ----------

const cellsOf = (x0, y0, x1, y1) => { const c = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) c.push([x, y]); return c; };
const v2 = () => ({
  plot: { width: 40, height: 20, latitude: 59.86 },
  objects: [
    { id: 'obj-1', type: 'box', cells: cellsOf(3, 5, 4, 7), name: 'Låda 1' },
    { id: 'obj-2', type: 'box', cells: [[10, 10], [11, 10], [10, 11]], name: 'Vinkeln' },
    { id: 'obj-3', type: 'altan', cells: [[20, 3], [24, 6]] },
    { id: 'obj-4', type: 'trad', cells: cellsOf(30, 10, 31, 11), kind: 'frukt', species: 'appel', height: 4.5 },
    { id: 'obj-5', type: 'gras', cells: cellsOf(1, 1, 2, 2) },
    { id: 'obj-6', type: 'buske', cells: [[15, 15]], species: 'hallon' },
    { id: 'obj-7', type: 'byggnad', cells: cellsOf(33, 1, 38, 4), height: 6 }
  ],
  boxes: {
    'obj-1': { active: [{ cropId: 'radisor', plantedDate: '2026-05-02' }, { cropId: 'okand', plantedDate: null }], history: [{ cropId: 'spenat', plantedDate: '2026-04-01', harvestedDate: '2026-05-20', note: 'Bra "skörd"' }] },
    'obj-2': { active: [], history: [] }
  }
});

test('Omräkning från v2', () => {
  const old = v2(), before = clone(old), s = Model.migrateV2(old), get = id => Model.getObject(s, id);
  equal('Indata ändras inte', old, before);
  ok('Version 3 och tomtens mått', s.version === 3 && Model.plotArea(s.plot) === 800 && s.plot.latitude === 59.86 && s.plot.areaConfirmed === true);
  ok('Tomtens hörn och längdaxel', same(Geo.boundsOf(s.plot.outline), { x0: 0, y0: 0, x1: 40, y1: 20 }) && s.plot.axisDeg === 90, s.plot);
  equal('Rektangel', get('obj-1'), { id: 'obj-1', type: 'box', shape: 'rect', x: 3, y: 5.5, w: 2, l: 3, rot: 0, name: 'Låda 1' });
  const L = get('obj-2');
  ok('L-form blir månghörning med sex hörn och ytan 3', L.shape === 'poly' && L.points.length === 6 && near(Geo.area(L), 3) && !L.approx, L);
  ok('L-formen ligger på sina rutor', Geo.contains(L, [9.5, 9.5]) && Geo.contains(L, [10.5, 9.5]) && Geo.contains(L, [9.5, 10.5]) && !Geo.contains(L, [10.5, 10.5]));
  equal('Osammanhängande rutor blir omslutande rektangel, ungefärlig', get('obj-3'), { id: 'obj-3', type: 'altan', shape: 'rect', x: 21.5, y: 4, w: 5, l: 4, rot: 0, approx: true });
  const t = get('obj-4');
  ok('Träd blir cirkel med samma yta', t.shape === 'circle' && t.x === 30 && t.y === 10 && near(Geo.area(t), 4, 1e-3), t);
  ok('Höjd, sort och art följer med', t.height === 4.5 && t.kind === 'frukt' && t.species === 'appel' && get('obj-6').species === 'hallon' && get('obj-7').height === 6);
  ok('Gräs tas bort', !get('obj-5') && s.objects.length === 6);
  equal('Grödor och dagbok är oförändrade', s.boxes, before.boxes);
});

test('Omräkning, särfall', () => {
  equal('Null-tomt', Model.migrateV2({ plot: null, objects: [], boxes: {} }), { version: 3, plot: null, objects: [], boxes: {}, done: {} });
  const nullPlot = Model.migrateV2({ plot: null, objects: [{ id: 'b', type: 'box', cells: [[1, 1]], name: 'L' }], boxes: { b: { active: [sown('radisor', '2026-05-01')], history: [] } } });
  ok('Lådor överlever utan tomt', nullPlot.objects.length === 1 && nullPlot.boxes.b.active.length === 1);
  const entry = { active: [], history: [{ cropId: 'spenat', plantedDate: null, harvestedDate: '2026-06-01', note: '' }] };
  const lost = Model.migrateV2({ plot: { width: 10, height: 10, latitude: 60 }, objects: [{ id: 'g', type: 'gras', cells: [[2, 2]] }, { id: 's', type: 'sten', cells: [[5, 5]] }], boxes: { g: entry, s: entry, borta: entry, tom: { active: [], history: [] } } });
  ok('Dagbok utan låda får en återställd låda', ['g', 's', 'borta'].every(id => same(lost.boxes[id], entry) && Model.getObject(lost, id).type === 'box'), lost);
  ok('Tom post utan låda tas bort', !lost.boxes.tom);
  ok('Stenen finns kvar med nytt id', lost.objects.filter(o => o.type === 'sten').length === 1);
  const ring = Model.migrateV2({ plot: { width: 10, height: 10, latitude: 60 }, objects: [{ id: 'r', type: 'grusgang', cells: cellsOf(1, 1, 3, 3).filter(c => !(c[0] === 2 && c[1] === 2)) }, { id: 'p', type: 'grusgang', cells: cellsOf(5, 5, 7, 7).filter(c => String(c) !== '6,6' && String(c) !== '7,7') }], boxes: {} });
  ok('Ring blir ytterkontur, ungefärlig', near(Geo.area(ring.objects[0]), 9) && ring.objects[0].approx === true, ring.objects[0]);
  ok('Hål som rör ytterkanten i ett hörn ger rätt yta', near(Geo.area(ring.objects[1]), 7) && !ring.objects[1].approx, ring.objects[1]);
  ok('Saknad latitud blir Stockholm', Model.migrateV2({ plot: { width: 5, height: 5 }, objects: [], boxes: {} }).plot.latitude === 59.3);
  // Every connected shape of up to nine cells in a 3 x 3 square keeps its area unless it has a hole.
  let wrong = 0, shapes = 0;
  for (let mask = 1; mask < 512; mask++) {
    const cells = cellsOf(1, 1, 3, 3).filter((_, i) => mask & (1 << i));
    const o = Model.migrateV2({ plot: null, objects: [{ id: 'x', type: 'altan', cells }], boxes: {} }).objects[0];
    if (o.shape !== 'poly') continue;
    shapes++;
    const inside = cells.every(([x, y]) => Geo.contains(o, [x - 0.5, y - 0.5]));
    if (!inside || (!o.approx && !near(Geo.area(o), cells.length))) wrong++;
  }
  ok(`Alla sammanhängande former i 3 × 3 rutor (${shapes})`, shapes > 150 && wrong === 0, `${wrong} fel av ${shapes}`);
});

test('Inläsning', () => {
  const raw = JSON.stringify(v2()), st = fakeStorage({ odling_state_v2: raw }), s = Model.load(st);
  ok('v2 räknas om och sparas som v3', JSON.parse(st.data.odling_state_v3).version === 3 && s.objects.length === 6);
  ok('v2-nyckeln är orörd', st.data.odling_state_v2 === raw && !st.writes.includes('odling_state_v2'));
  const moved = Model.moveObject(s, 'obj-1', 1, 0).state;
  Model.save(st, moved);
  equal('v3 går före v2', Model.load(st), moved);
  equal('Tomt minne ger tomt läge', Model.load(fakeStorage()), Model.emptyState());
  ok('Tomt minne skrivs inte', (() => { const f = fakeStorage(); Model.load(f); return f.writes.length === 0; })());
  const broken = fakeStorage({ odling_state_v3: '{trasig', odling_state_v2: raw });
  ok('Oläslig v3 läggs undan och v2 används', Model.load(broken).objects.length === 6 && broken.data[Model.BROKEN_STORAGE_KEY] === '{trasig' && broken.data.odling_state_v2 === raw);
  const damaged = clone(s);
  damaged.objects[0].w = null;
  const fixed = Model.load(fakeStorage({ odling_state_v3: JSON.stringify(damaged) }));
  ok('Låda med trasiga mått förlorar inte sina grödor', same(fixed.boxes['obj-1'], s.boxes['obj-1']) && Geo.area(Model.getObject(fixed, 'obj-1')) > 0);
});

// ---------- Editing ----------

const base = () => stateWith([rect('o1', 'box', 10, 10, 1.2, 1.2, { name: 'Låda 1' }), circle('o2', 'trad', 20, 20, 2, { height: 5, name: 'Träd 1', species: 'appel', kind: 'frukt' }), rect('o3', 'byggnad', 30, 40, 6, 8, { height: 5, name: 'Hus', approx: true })],
  { o1: { active: [sown('radisa', '2026-05-01')], history: [] } });

test('Redigering', () => {
  const s = base(), before = clone(s);
  let r = Model.addObject(s, 'pallkrage', 5.04, 5.06);
  const added = Model.getObject(r.state, r.id);
  ok('Lägg till: mått, snäpp, namn och tom post', r.ok && added.w === 1.2 && added.l === 0.8 && near(added.x, 5) && near(added.y, 5.1) && added.name === 'Pallkrage 1' && same(r.state.boxes[r.id], { active: [], history: [] }), added);
  ok('Lägg till på upptagen punkt hamnar bredvid', Geo.dist([10, 10], (o => [o.x, o.y])(Model.getObject(...(q => [q.state, q.id])(Model.addObject(s, 'box', 10, 10))))) >= 1.2);
  ok('Okänd typ avvisas', !Model.addObject(s, 'gras', 1, 1).ok);
  Object.keys(Model.PALETTE).forEach(type => { const q = Model.addObject(s, type, 3, 3); ok(`Paletten: ${type}`, q.ok && Geo.area(Model.getObject(q.state, q.id)) > 0 && !!q.state.boxes[q.id] === Model.isGrowing(type)); });
  equal('Odlingstyper', Object.keys(Model.PALETTE).filter(Model.isGrowing), ['box', 'pallkrage', 'badd']);

  r = Model.moveObject(s, 'o1', 1.04, -2);
  ok('Flytta', near(Model.getObject(r.state, 'o1').x, 11) && near(Model.getObject(r.state, 'o1').y, 8));
  ok('Flytt behåller ungefärligt på huset men inte på en låda', Model.getObject(Model.moveObject(s, 'o3', 1, 1).state, 'o3').approx && !Model.getObject(Model.moveObject({ ...s, objects: s.objects.map(o => ({ ...o, approx: true })) }, 'o1', 1, 1).state, 'o1').approx);
  const turned = { ...s, plot: { ...s.plot, axisDeg: 30 } }, p = Model.snapPoint(turned, 3.337, -4.281), f = Geo.toFrame(p[0], p[1], 30);
  ok('Snäpp till 0,1 m längs tomtens axel', near(f[0] * 10, Math.round(f[0] * 10), 1e-3) && near(f[1] * 10, Math.round(f[1] * 10), 1e-3));

  const tilted = { ...s, objects: s.objects.map(o => (o.id === 'o1' ? { ...o, rot: 33 } : o)) }, o = Model.getObject(tilted, 'o1');
  const v = Geo.fromFrame(0.83, 1.31, 33), big = Model.getObject(Model.resizeObject(tilted, 'o1', 1, 1, ...v).state, 'o1');
  ok('Ändra storlek: 1,2 × 1,2 blir 2,0 × 2,5', near(big.w, 2) && near(big.l, 2.5), big);
  ok('Motsatt hörn ligger kvar', nearP(Geo.local(big, -big.w / 2, -big.l / 2), Geo.local(o, -0.6, -0.6), 1e-4));
  ok('Minsta storlek 0,2 m', Model.getObject(Model.resizeObject(s, 'o1', 1, 1, -9, -9).state, 'o1').w === 0.2);
  ok('Ändra storlek med NaN avvisas', !Model.resizeObject(s, 'o1', 1, 1, NaN, 0).ok);
  ok('Trädets radie', near(Model.getObject(Model.resizeCircle(s, 'o2', 0.52).state, 'o2').r, 2.5));

  const house = Model.getObject(Model.setDimension(s, 'o3', 'w', 7.256).state, 'o3');
  ok('Skriv mått: två decimaler, inte längre ungefärligt', house.w === 7.26 && house.l === 8 && !house.approx);
  ok('Diameter och höjd', Model.getObject(Model.setDimension(s, 'o2', 'd', 3).state, 'o2').r === 1.5 && Model.getObject(Model.setDimension(s, 'o2', 'height', 9).state, 'o2').height === 9);
  ok('Fel mått avvisas', [NaN, 0, -1].every(q => !Model.setDimension(s, 'o1', 'w', q).ok) && !Model.setDimension(s, 'o1', 'd', 1).ok && !Model.setDimension(s, 'o2', 'w', 1).ok);

  ok('Rotera 15° och tillbaka', near(Model.getObject(Model.rotateObject(s, 'o1', 1).state, 'o1').rot, 15) && near(Model.getObject(Model.rotateObject(s, 'o1', -1).state, 'o1').rot, 345));
  ok('Snett objekt hamnar på jämnt steg', near(Model.getObject(Model.rotateObject(tilted, 'o1', 1).state, 'o1').rot, 45));
  ok('Cirkel roteras inte', !Model.rotateObject(s, 'o2', 1).ok);

  r = Model.duplicateObject(s, 'o1');
  const copy = Model.getObject(r.state, r.id);
  ok('Duplicera: samma mått, nytt namn, intill, utan grödor', copy.w === 1.2 && copy.name === 'Låda 2' && near(copy.x, 11.6) && r.state.boxes[r.id].active.length === 0 && r.state.boxes.o1.active.length === 1);
  ok('Byt namn', Model.getObject(Model.renameObject(s, 'o1', ' Norra ').state, 'o1').name === 'Norra' && !Model.renameObject(s, 'o1', '  ').ok);
  ok('Byt art', Model.getObject(Model.setSpecies(s, 'o2', 'valnot', 'ickefrukt').state, 'o2').species === 'valnot' && !Model.setSpecies(s, 'o1', 'appel').ok);
  ok('Objekt som saknas', ['moveObject', 'rotateObject', 'duplicateObject', 'deleteObject', 'renameObject'].every(fn => Model[fn](s, 'xx', 1, 1).reason === 'missing'));
  equal('Ingen redigering ändrar indata', s, before);
});

test('Borttagning och typbyte', () => {
  const s = { ...base(), done: { 'skord:o1:radisa:2026-05-01:redo': '2026-05-25', 'skot:art-appel:beskara:02-01:2026': '2026-02-03' } };
  const no = Model.deleteObject(s, 'o1');
  ok('Låda med gröda kräver force', !no.ok && no.reason === 'has-crops' && /1 gröda/.test(no.message), no);
  ok('Låda med bara dagbok kräver force', Model.deleteObject({ ...s, boxes: { o1: { active: [], history: [{ cropId: 'radisa' }] } } }, 'o1').reason === 'has-crops');
  const yes = Model.deleteObject(s, 'o1', { force: true });
  ok('Med force försvinner låda, post och dess avbockningar', yes.ok && !Model.getObject(yes.state, 'o1') && !yes.state.boxes.o1 && same(Object.keys(yes.state.done), ['skot:art-appel:beskara:02-01:2026']));
  ok('Träd och tom låda tas bort utan force', Model.deleteObject(s, 'o2').ok && Model.deleteObject({ ...s, boxes: { o1: { active: [], history: [] } } }, 'o1').ok);
  ok('Byte till typ utan odling kräver force', Model.changeType(s, 'o1', 'altan').reason === 'has-crops' && !Model.changeType(s, 'o1', 'altan', { force: true }).state.boxes.o1);
  ok('Byte mellan odlingstyper behåller grödorna', Model.changeType(s, 'o1', 'badd').state.boxes.o1.active.length === 1);
  const b = Model.getObject(Model.changeType(s, 'o2', 'byggnad').state, 'o2');
  ok('Träd till byggnad', b.shape === 'rect' && b.w === 4 && b.height === 5 && !b.species && !('r' in b) && b.name === 'Byggnad 1', b);
  const t = Model.getObject(Model.changeType(s, 'o3', 'trad').state, 'o3');
  ok('Byggnad till träd', t.shape === 'circle' && t.r === 3 && !('w' in t) && t.name === 'Hus', t);
  ok('Träd till låda får en post', same(Model.changeType(s, 'o2', 'box').state.boxes.o2, { active: [], history: [] }));
});

test('Hörn', () => {
  const s = base(), corners = Geo.footprint(Model.getObject(s, 'o3'));
  let r = Model.moveCorner(s, 'o3', 0, 2, 1);
  const o = Model.getObject(r.state, 'o3'), after = Geo.footprint(o);
  ok('Rektangel blir månghörning när ett hörn dras', o.shape === 'poly' && !('w' in o) && nearP(after[0], [corners[0][0] + 2, corners[0][1] + 1], 1e-4) && [1, 2, 3].every(i => nearP(after[i], corners[i], 1e-4)), after);
  ok('Mitten räknas om', nearP([Geo.size(o).w, Geo.size(o).l], [8, 9], 1e-4) && nearP([o.x, o.y], [31, 40.5], 1e-4));
  r = Model.addCorner(r.state, 'o3', 1);
  ok('Nytt hörn mitt på sidan', Model.getObject(r.state, 'o3').points.length === 5 && near(Geo.area(Model.getObject(r.state, 'o3')), Geo.area(o), 1e-3));
  ok('Ta bort hörn', Model.getObject(Model.removeCorner(r.state, 'o3', 2).state, 'o3').points.length === 4);
  ok('Korsande sidor avvisas', Model.moveCorner(s, 'o3', 0, -20, -4).reason === 'crossing');
  ok('Träd har inga hörn', !Model.moveCorner(s, 'o2', 0, 1, 1).ok);
  const moved = Model.getObject(Model.moveObject(r.state, 'o3', 1, 0).state, 'o3'), wide = Model.getObject(Model.setDimension(r.state, 'o3', 'w', 4).state, 'o3');
  ok('Månghörning flyttas och skalas som en rektangel', near(Geo.area(moved), Geo.area(o), 1e-3) && near(Geo.size(wide).w, 4, 1e-4) && near(Geo.area(wide), Geo.area(o) / 2, 1e-2));
});

test('Tomtens mått', () => {
  const s = Model.setDimension(base(), 'o2', 'd', 4).state, r = Model.setPlotArea(s, 2400 * 1.44), q = id => Model.getObject(r.state, id);
  ok('Ny yta', near(Model.plotArea(r.state.plot), 3456, 1e-6) && near(r.scale, 1.2));
  ok('Uppskattat hus skalas, låda och skrivna mått behålls', near(q('o3').w, 7.2) && q('o1').w === 1.2 && q('o2').r === 2 && q('o3').height === 5);
  ok('Lägena följer skalan', near(q('o1').x, 12) && near(q('o3').y, 48));
  const box = Model.rescalePlot({ ...s, objects: s.objects.map(o => ({ ...o, approx: true })) }, 1.5).state;
  ok('Ungefärligt placerad låda behåller 1,2 m', Model.getObject(box, 'o1').w === 1.2 && Model.getObject(box, 'o2').r === 3);
  ok('En sidas längd', near(Model.sideLength(Model.setPlotSide(s, 2, 30).state.plot, 2), 30));
  ok('Orimliga mått avvisas', [-5, 0, NaN, 1e9].every(m => !Model.setPlotArea(s, m).ok) && !Model.setPlotSide(s, 9, 10).ok && !Model.setPlotArea(Model.emptyState(), 100).ok);
  const c = Model.movePlotCorner(s, 0, 3, 2).state.plot;
  ok('Flytta tomthörn', nearP(c.outline[0], [43, 62], 1e-4) && c.axisDeg !== 0);
  ok('Tomthörn: korsning avvisas, lägg till och ta bort', Model.movePlotCorner(s, 0, -80, -30).reason === 'crossing' && Model.addPlotCorner(s, 1).state.plot.outline.length === 5 && Model.removePlotCorner(s, 1).state.plot.outline.length === 3 && !Model.removePlotCorner(Model.removePlotCorner(s, 1).state, 0).ok);
  ok('Latitud', Model.setLatitude(s, 61).state.plot.latitude === 61 && !Model.setLatitude(s, NaN).ok);
});

test('Grödor och avbockning', () => {
  let s = base();
  s = Model.addCrop(s, 'o1', 'mangold', '2026-05-10').state;
  equal('Lägg till gröda', s.boxes.o1.active[1], { cropId: 'mangold', plantedDate: '2026-05-10' });
  const h = Model.harvestCrop(s, 'o1', 0, '2026-05-28', 'Fina').state;
  equal('Skörd flyttas till dagboken i samma form som förr', h.boxes.o1, { active: [{ cropId: 'mangold', plantedDate: '2026-05-10' }], history: [{ cropId: 'radisa', plantedDate: '2026-05-01', harvestedDate: '2026-05-28', note: 'Fina' }] });
  ok('Ändra datum, ta bort, anteckning', Model.updateCrop(s, 'o1', 0, { plantedDate: '2026-05-03' }).state.boxes.o1.active[0].plantedDate === '2026-05-03' && Model.removeCrop(s, 'o1', 0).state.boxes.o1.active.length === 1 && Model.setHistoryNote(h, 'o1', 0, 'Ny').state.boxes.o1.history[0].note === 'Ny');
  const full = ['a', 'b'].reduce((q, id) => Model.addCrop(q, 'o1', id, null).state, s);
  ok('Högst fyra grödor', Model.addCrop(full, 'o1', 'c', null).reason === 'full');
  ok('Fel index och träd avvisas', !Model.harvestCrop(s, 'o1', 7, '2026-01-01').ok && !Model.addCrop(s, 'o2', 'radisa', null).ok);
  const d = Model.setDone(s, 'k', '2026-05-05').state;
  ok('Bocka av och ångra avbockning', d.done.k === '2026-05-05' && !('k' in Model.setDone(d, 'k', null).state.done));
});

test('Lager och ångra', () => {
  const storage = fakeStorage(), start = base();
  Model.save(storage, start);
  const store = Model.createStore(storage);
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.preview(Model.moveObject(store.state, 'o1', 1, 0));
  ok('Förhandsvisning sparas inte', Model.getObject(store.state, 'o1').x === 11 && Model.getObject(JSON.parse(storage.data.odling_state_v3), 'o1').x === 10 && !store.canUndo);
  store.preview(null);
  equal('Avbruten förhandsvisning', store.state, start);
  ok('Sparas', store.commit(Model.moveObject(store.state, 'o1', 1, 0)).saved && Model.getObject(JSON.parse(storage.data.odling_state_v3), 'o1').x === 11);
  store.commit(Model.moveObject(store.state, 'o1', 0, 0));
  ok('Ändring utan verkan ger inget ångra-steg', store.undo().label === 'flyttade Låda 1' && !store.canUndo);
  equal('Ångra återställer', store.state, start);
  store.commit(Model.deleteObject(store.state, 'o1', { force: true }));
  store.commit(Model.setPlotArea(store.state, 9600));
  store.commit(Model.addObject(store.state, 'trad', 4, 4));
  ok('Avvisad ändring ändrar inget', !store.commit(Model.setPlotArea(store.state, -1)).ok && store.undoLabel === 'lade till Träd 2');
  store.undo();
  ok('Ångra skaländring anger skalan', near(store.undo().scale, 0.5));
  store.undo();
  equal('Flera steg bakåt, även borttagen låda med grödor', store.state, start);
  ok('Tom ångra-lista', !store.undo().ok);
  store.commit(Model.setDimension(store.state, 'o1', 'w', 1.3), { key: 'w', now: 1000 });
  store.commit(Model.setDimension(store.state, 'o1', 'w', 1.4), { key: 'w', now: 1500 });
  store.undo();
  equal('Upprepade tryck är ett steg', store.state, start);
  for (let i = 0; i < 60; i++) store.commit(Model.moveObject(store.state, 'o1', 0.1, 0));
  let n = 0;
  while (store.canUndo) { store.undo(); n++; }
  ok('Högst 50 steg', n === 50, n);
  stop();
  const c = calls;
  Model.save(storage, start);
  ok('Läs om från minnet', store.reload() && same(store.state, start) && !store.reload() && calls === c);
  ok('Fullt minne rapporteras', (() => { const s = Model.createStore({ getItem: () => null, setItem() { throw new Error('full'); } }); return s.commit(Model.setPlot(s.state, Model.newRectPlot(10, 10))).saved === false; })());
});

test('Träff', () => {
  const s = stateWith([rect('hus', 'byggnad', 20, 20, 10, 10), rect('b', 'box', 20, 20, 1.2, 1.2), circle('t', 'trad', 5, 5, 2)]);
  ok('Liten låda på stor yta vinner', Model.hitTest(s, 20, 20, 10) === 'b' && Model.hitTest(s, 21.2, 20, 10) === 'b');
  ok('Hus, träd och tom mark', Model.hitTest(s, 24, 24, 10) === 'hus' && Model.hitTest(s, 5, 6.5, 10) === 't' && Model.hitTest(s, 12, 12, 10) === null);
});

// ---------- New plots, template, backup ----------

test('Nya tomter', () => {
  const p = Model.newRectPlot(25, 40, 60.1);
  ok('Rektangel', Model.plotArea(p) === 1000 && p.axisDeg === 0 && p.latitude === 60.1 && near(Model.sideLength(p, 2), 25));
  ok('Orimlig rektangel', Model.newRectPlot(0, 5) === null && Model.newRectPlot('a', 5) === null);
  const px = [[175, 19], [83, 93], [288, 453], [403, 347]], a = Model.plotFromPhotoCorners(px, { areaM2: 2000, latitude: 59.9 }, 430, 482);
  ok('Tomt från foto med yta', near(Model.plotArea(a.plot), 2000, 1e-2) && near(a.transform.mPerPx, 0.19054, 1e-5) && [22.5, 78.9, 29.8, 76.1].every((v, i) => near(Model.sideLength(a.plot, i), v, 0.06)));
  ok('Norr är uppåt och hörnen hamnar rätt', a.plot.outline[0][1] > a.plot.outline[2][1] && px.every((q, i) => nearP(Model.imageToWorld(a.transform, q), a.plot.outline[i], 1e-4)));
  ok('Längdaxel cirka 328°', near(a.plot.axisDeg, 327.8, 0.1));
  const b = Model.plotFromPhotoCorners(px, { sideM: [2, 30] }, 430, 482);
  ok('Tomt från foto med en sida', near(Model.sideLength(b.plot, 2), 30, 1e-3) && b.plot.latitude === 59.3);
  ok('Fler hörn går bra', Model.plotFromPhotoCorners([[0, 0], [0, 50], [0, 100], [50, 120], [50, 0]], { areaM2: 500 }, 200, 200).plot.outline.length === 5);
  ok('Fel hörn eller mått avvisas', Model.plotFromPhotoCorners([[0, 0], [10, 10], [10, 0], [0, 10]], { areaM2: 100 }, 20, 20) === null && Model.plotFromPhotoCorners(px, { areaM2: -1 }, 430, 482) === null && Model.plotFromPhotoCorners(px, { sideM: [7, 10] }, 430, 482) === null);
  const scaled = Model.setPlotArea({ ...Model.emptyState(), plot: a.plot }, 1000).state.plot;
  ok('Fotots läge följer en ny skala', px.every((q, i) => nearP(Model.imageToWorld(scaled.photo, q), scaled.outline[i], 1e-3)));
});

test('Tomtmallen', () => {
  const plot = TEMPLATE.plot, all = TEMPLATE.objects, boxes = all.filter(o => o.type === 'box'), named = n => all.find(o => o.name === n);
  ok('Yta, latitud och sidor', near(Model.plotArea(plot), 2000, 0.1) && plot.latitude === 59.9 && [22.5, 78.9, 29.8, 76.1].every((v, i) => near(Model.sideLength(plot, i), v, 0.06)));
  equal('Elva lådor', boxes.map(o => o.name), ['Häcken 1', 'Häcken 2', 'Häcken 3', 'Häcken 4', 'Häcken 5', 'Häcken 6', 'Häcken 7', 'Soliga 1', 'Soliga 2', 'Soliga 3', 'Soliga 4']);
  ok('Allt är märkt som ungefärligt', all.every(o => o.approx === true));
  ok('Lådor och häck ligger inom tomten', [...boxes, named('Häck')].every(o => Geo.insidePoly(o, plot.outline)));
  const solid = all.filter(o => ['byggnad', 'altan', 'hack', 'trad', 'box'].includes(o.type));
  const overlaps = boxes.flatMap(b => solid.filter(o => o !== b && Geo.distance(b, o) < 0.3).map(o => `${b.name}/${o.name}`));
  equal('Ingen låda överlappar något', overlaps, []);
  const [A, , , D] = plot.outline, edge = o => Geo.pointToSegment([o.x, o.y], D, A);
  ok('Häcklådorna 2,0 m och häcken 0,5 m innanför gränsen', boxes.slice(0, 7).every(o => near(edge(o), 2, 0.01)) && near(edge(named('Häck')), 0.5, 0.01));
  const mid = named('Häcken 4');
  ok('Raden: mitten 21 m från hörn D, delning 1,6 m', near(Math.sqrt(Geo.dist([mid.x, mid.y], D) ** 2 - 4), 21, 0.01) && boxes.slice(1, 7).every((o, i) => near(Geo.dist([o.x, o.y], [boxes[i].x, boxes[i].y]), 1.6, 0.01)));
  ok('Numreringen börjar i norr', boxes[0].y > boxes[6].y && boxes[7].y > boxes[9].y);
  const s = Model.applyPlotTemplate(Model.emptyState(), TEMPLATE).state, bucket = n => Sun.seasonFor(s, s.objects.find(o => o.name === n)).bucket;
  ok('Sollådorna får sol och ingen häcklåda räknas som sol', [1, 2, 3, 4].every(i => bucket(`Soliga ${i}`) === 'sol') && [1, 2, 3, 4, 5, 6, 7].every(i => bucket(`Häcken ${i}`) !== 'sol'));
});

test('Läsa in tomtmall', () => {
  const fresh = Model.applyPlotTemplate(Model.emptyState(), TEMPLATE);
  ok('Tom app: alla objekt skapas', fresh.ok && fresh.state.objects.length === TEMPLATE.objects.length && Object.keys(fresh.state.boxes).length === 11 && new Set(fresh.state.objects.map(o => o.id)).size === TEMPLATE.objects.length);
  equal('Läget går att spara och läsa in oförändrat', Model.normalize(clone(fresh.state)), fresh.state);

  const old = Model.migrateV2(v2()), before = clone(old), dry = Model.applyPlotTemplate(old, TEMPLATE, { dryRun: true });
  ok('Provkörning ger bara en sammanfattning', dry.ok && !dry.state && dry.summary.kept.length === 2 && dry.summary.created.length === 9 && dry.summary.removed.length === 4 && dry.summary.activeCrops === 2 && dry.summary.historyEntries === 1, dry.summary);
  ok('Sammanfattning på svenska', /2 befintliga odlingar behålls med 2 grödor och 1 skörd/.test(dry.summary.text), dry.summary.text);
  const r = Model.applyPlotTemplate(old, TEMPLATE), one = Model.getObject(r.state, 'obj-1');
  equal('Indata ändras inte', old, before);
  equal('Sammanfattningen är densamma', r.summary, dry.summary);
  const slot = TEMPLATE.objects.find(o => o.name === 'Häcken 1');
  ok('Lådan behåller id, namn och grödor och tar mallens plats', one.name === 'Låda 1' && one.x === slot.x && one.y === slot.y && one.w === 1.2 && one.rot === slot.rot && same(r.state.boxes['obj-1'], old.boxes['obj-1']));
  ok('L-formen släpper sina hörn', !('points' in Model.getObject(r.state, 'obj-2')) && Model.getObject(r.state, 'obj-2').name === 'Vinkeln');
  ok('Gamla träd och hus är borta, elva lådor', !Model.getObject(r.state, 'obj-7') && r.state.objects.filter(o => o.type === 'box').length === 11);

  const many = Array.from({ length: 14 }, (_, i) => rect(`b${i}`, 'box', i, 1, 1, 1, { name: `B${i}` }));
  const m = Model.applyPlotTemplate(stateWith(many, { b13: { active: [sown('radisa', '2026-05-01')], history: [] } }), TEMPLATE), extra = ['b11', 'b12', 'b13'].map(id => Model.getObject(m.state, id));
  ok('Överskjutande lådor hamnar i en rad i norr, inom tomten och utan överlapp', m.summary.extra.length === 3 && extra.every(o => o.y > 25 && Geo.insidePoly(o, TEMPLATE.plot.outline) && m.state.objects.every(q => q === o || Geo.distance(o, q) > 0.3)), extra);
  ok('Och behåller sina grödor', m.state.boxes.b13.active.length === 1 && Object.keys(m.state.boxes).length === 14);
  const again = Model.applyPlotTemplate(fresh.state, TEMPLATE);
  ok('Samma mall två gånger ger samma lådor', same(again.state.objects.filter(o => o.type === 'box').map(o => [o.id, o.name, o.x, o.y]), fresh.state.objects.filter(o => o.type === 'box').map(o => [o.id, o.name, o.x, o.y])));
  ok('Trasig mall avvisas', !Model.applyPlotTemplate(old, { plot: null }).ok && !Model.applyPlotTemplate(old, null).ok && !Model.applyPlotTemplate(old, { ...TEMPLATE, objects: [{ type: 'box' }] }).ok);
});

test('Para ihop lådor med mallen', () => {
  const box = (id, name, extra) => rect(id, 'box', 1, 1, 1, 1, { name, ...extra });
  const s = stateWith([box('a', 'Min låda'), box('b', ' soliga 2 '), box('c', 'Häcken 1'), box('d', 'Häcken 1'), rect('e', 'badd', 5, 5, 1, 4, { name: 'Bädden' })], { b: { active: [sown('radisa', '2026-05-01')], history: [] } });
  const r = Model.applyPlotTemplate(s, TEMPLATE), slot = n => TEMPLATE.objects.find(o => o.name === n), at = (id, n) => nearP([Model.getObject(r.state, id).x, Model.getObject(r.state, id).y], [slot(n).x, slot(n).y]);
  equal('Namn först, därefter i den ordning de skapades', r.summary.kept.map(k => [k.id, k.slot]), [['a', 'Häcken 2'], ['b', 'Soliga 2'], ['c', 'Häcken 1'], ['d', 'Häcken 3'], ['e', 'Häcken 4']]);
  ok('Objekten står på platserna', at('a', 'Häcken 2') && at('b', 'Soliga 2') && at('c', 'Häcken 1') && at('d', 'Häcken 3') && at('e', 'Häcken 4'));
  ok('Namn, typ och grödor följer med', Model.getObject(r.state, 'a').name === 'Min låda' && Model.getObject(r.state, 'e').type === 'badd' && r.state.boxes.b.active.length === 1);
  const growing = r.state.objects.filter(o => Model.isGrowing(o.type));
  ok('Övriga platser fylls och ingen plats används två gånger', growing.length === 11 && new Set(growing.map(o => `${o.x},${o.y}`)).size === 11 && r.summary.created.length === 6 && !r.summary.created.includes('Soliga 2'), r.summary.created);
  const many = [...Array.from({ length: 11 }, (_, i) => box(`m${i}`, `L${i}`)), box('sist', 'Soliga 4')], m = Model.applyPlotTemplate(stateWith(many), TEMPLATE);
  ok('En låda med rätt namn får sin plats även om den skapades sist', m.summary.kept.find(k => k.id === 'sist').slot === 'Soliga 4' && same(m.summary.extra.map(e => e.id), ['m10']), m.summary.extra);
});

test('Fri form', () => {
  const s = stateWith([]), corners = [[2, 2], [8, 2], [8, 5], [5, 5], [5, 9], [2, 9]], r = Model.addPolygon(s, 'byggnad', corners), o = Model.getObject(r.state, r.id);
  ok('Hörnen hamnar där de ritades', r.ok && o.shape === 'poly' && Geo.footprint(o).every((p, i) => nearP(p, corners[i], 1e-4)) && near(Geo.area(o), 30, 1e-3) && !('w' in o), o);
  ok('Namn, höjd och ångra-text', o.name === 'Byggnad 1' && o.height === 2.5 && r.label === 'ritade Byggnad 1' && s.objects.length === 0);
  equal('Går att spara och läsa in oförändrad', Model.normalize(clone(r.state)), r.state);
  const tilted = Model.addPolygon({ ...s, plot: TEMPLATE.plot }, 'badd', corners), b = Model.getObject(tilted.state, tilted.id);
  ok('Bädd på sned tomt: följer tomtens axel och går att odla i', b.rot === TEMPLATE.plot.axisDeg && Geo.footprint(b).every((p, i) => nearP(p, corners[i], 1e-4)) && same(tilted.state.boxes[b.id], { active: [], history: [] }));
  ok('Får rätt storlek när bredden skrivs in', near(Geo.size(Model.getObject(Model.setDimension(r.state, r.id, 'w', 12).state, r.id)).w, 12, 1e-4));
  ok('För få hörn, korsande sidor och runda typer avvisas', Model.addPolygon(s, 'altan', [[0, 0], [1, 1]]).reason === 'invalid' && Model.addPolygon(s, 'altan', [[0, 0], [5, 5], [5, 0], [0, 5]]).reason === 'crossing' && !Model.addPolygon(s, 'trad', corners).ok && !Model.addPolygon(s, 'altan', [[0, 0], [1, NaN], [2, 2]]).ok);
});

test('Linjer', () => {
  const path = (points, w, extra) => ({ id: 'p', type: 'hack', shape: 'path', x: 0, y: 0, rot: 0, w, points, height: 2, ...extra });
  const corner = path([[0, 0], [10, 0], [10, 10]], 1), sharp = path([[0, 0], [6, 0], [0, 1]], 1.6), eight = path([[0, 0], [8, 8], [8, 0], [0, 8]], 1), ring = path([[0, 0], [6, 0], [6, 6], [0, 6], [0, 0.5]], 1);
  const curl = path(Array.from({ length: 40 }, (_, i) => [Math.cos(i * 0.4) * (1 + i * 0.08), Math.sin(i * 0.4) * (1 + i * 0.08)]), 0.7), turned = { ...eight, x: 5, y: -3, rot: 33 }, all = [corner, sharp, eight, ring, curl, turned];
  ok('Innehåll i vinkeln, inte i dess gap', Geo.contains(corner, [10.4, 0.1]) && Geo.contains(corner, [10.3, -0.3]) && !Geo.contains(corner, [10.4, -0.4]) && Geo.contains(corner, [5, 0.49]) && !Geo.contains(corner, [5, 5]));
  ok('En sluten slinga har ett hål', Geo.contains(ring, [0, 0.25]) && !Geo.contains(ring, [3, 3]) && near(Geo.pointDistance(ring, [3, 3]), 2.5));
  ok('Avstånd till punkt', near(Geo.pointDistance(corner, [5, 2]), 1.5) && Geo.pointDistance(corner, [10, 5]) === 0 && near(Geo.pointDistance(corner, [13, 14]), 4.5));
  equal('Omslutande ruta med halva bredden runt om', Geo.bbox(corner), { x0: -0.5, y0: -0.5, x1: 10.5, y1: 10.5 });
  ok('Storlek och längd', same(Geo.size(corner), { w: 11, l: 11 }) && Geo.thickness(corner) === 1 && Geo.lineLength(corner.points) === 20);
  const m = Geo.lineMiddle([[0, 0], [2, 0], [2, 6]]);
  ok('Mitt på linjen, med riktning', nearP(m.at, [2, 2]) && nearP(m.dir, [0, 1]));

  // Every shape against a grid: the polygons that are drawn cover what contains() says, without holes.
  // They are turned, so that no edge runs along the rows of the grid.
  all.map(o => ({ ...o, rot: o.rot + 17.3 })).forEach((o, n) => {
    const b = Geo.bbox(o), step = 0.137, parts = Geo.parts(o), r = Math.PI / 32; let wrong = 0, inside = 0;
    for (let x = b.x0 + step / 2; x < b.x1; x += step) {
      for (let y = b.y0 + step / 3; y < b.y1; y += step) {
        const at = Geo.contains(o, [x, y]), drawn = parts.some(q => Geo.inPoly([x, y], q)); if (at) inside++;
        if (at !== drawn && Geo.pointDistance({ ...o, w: o.w * Math.cos(r) - 1e-4 }, [x, y]) === 0) wrong++;
        if (drawn && !at && Geo.pointDistance(o, [x, y]) > 1e-4) wrong++;
      }
    }
    ok(`Form ${n + 1}: ritad yta och innehåll stämmer överens`, wrong === 0, wrong);
    ok(`Form ${n + 1}: ytan räknar dubbelt passerad mark en gång`, near(Geo.area(o) / (inside * step * step), 1, 0.015), [Geo.area(o), inside * step * step]);
    const rim = Geo.rim(o), off = rim.flat().map(p => Geo.dist(p, [0, 0]) >= 0 && Math.min(...Geo.centreLine(o).slice(1).map((q, i) => Geo.pointToSegment(p, Geo.centreLine(o)[i], q))));
    ok(`Form ${n + 1}: kanten ligger en halv bredd från linjen`, rim.length > 0 && off.every(d => d < o.w / 2 + 1e-4 && d > o.w / 2 * Math.cos(r) - 1e-4), [Math.min(...off), Math.max(...off)]);
  });
  ok('Rak linje: rektangel och två halvcirklar', near(Geo.area(path([[0, 0], [10, 0]], 1)), 10 + Math.PI / 4, 0.01) && near(Geo.area(path([[0, 0], [4, 0], [7, 0], [10, 0]], 1)), 10 + Math.PI / 4, 0.01) && near(Geo.area(path([[0, 0], [10, 0], [0, 0]], 1)), 10 + Math.PI / 4, 0.01));

  const house = rect('h', 'byggnad', 5, 5, 4, 4), tree = circle('t', 'trad', 5, 3, 1);
  ok('Avstånd till rektangel, cirkel och linje, åt båda håll', [[house, 2.5], [tree, 1.5], [path([[0, 4], [2, 4]], 1), 3], [rect('i', 'box', 10, 5, 0.2, 0.2), 0], [path([[5, -3], [5, 3]], 0.4), 0]].every(([o, d]) => near(Geo.distance(corner, o), d) && near(Geo.distance(o, corner), d)));
  ok('Lådan mitt i en slinga ligger utanför linjen', near(Geo.distance(ring, rect('i', 'box', 3, 3, 1, 1)), 2) && near(Geo.distance(rect('i', 'box', 3, 3, 1, 1), ring), 2) && Geo.distance(path([[4, 5], [6, 5]], 0.4), house) === 0);
  ok('Sträcka som träffar', Geo.segmentHits(corner, [5, -2], [5, 2]) && Geo.segmentHits(corner, [5, 2], [5, 0.5]) && !Geo.segmentHits(corner, [5, 2], [5, 0.6]) && !Geo.segmentHits(ring, [2, 2], [4, 4]) && Geo.segmentHits(corner, [2, 0.1], [3, 0.1]));
  const plot = [[0, 0], [20, 0], [20, 20], [0, 20]], at = (points, w = 1) => Geo.insidePoly(path(points, w), plot);
  ok('Inom tomten räknar bredden', at([[1, 1], [10, 19]]) && at([[0.5, 1], [0.5, 9]]) && !at([[0.4, 1], [0.4, 9]]) && !at([[5, 5], [25, 5], [5, 6]]) && !Geo.insidePoly(path([[1, 1], [9, 1], [9, 9]], 1), [[0, 0], [10, 0], [10, 10], [7, 10], [7, 0.8], [0, 10]]));

  const wavy = Array.from({ length: 200 }, (_, i) => [i * 0.05, Math.sin(i * 0.05) + (i % 2 ? 0.02 : 0)]), few = Geo.simplify(wavy, 0.05), off = wavy.map(p => Math.min(...few.slice(1).map((q, i) => Geo.pointToSegment(p, few[i], q))));
  ok('Strecket förenklas inom toleransen med kvar ändar', few.length < 20 && few.length > 4 && Math.max(...off) <= 0.05 && few[0] === wavy[0] && few[few.length - 1] === wavy[199], few.length);
  ok('Rakt streck blir två punkter, slutet streck behåller formen', Geo.simplify([[0, 0], [1, 0.01], [2, 0], [3, 0]], 0.05).length === 2 && Geo.simplify([[0, 0], [5, 0], [5, 5], [0, 0]], 0.1).length === 4);
  ok('Fotavtryck finns inte för en linje', (() => { try { Geo.footprint(corner); return false; } catch (e) { return true; } })());
});

test('Linjer: skugga', () => {
  const june = new Date(2026, 5, 21), line = [[10, 20], [20, 20], [20, 30]], s = stateWith([]), r = Model.addPath(s, 'hack', line, 0.8), tall = Model.setDimension(r.state, r.id, 'height', 3).state;
  const reach = 0.4 + 3 / Math.tan(Sun.position(59.8, 172, 12).elevationDeg * Math.PI / 180), is = (x, y, h = 12) => Sun.at(tall, [x, y], june, h);
  ok('Skuggan faller längs hela sträckningen mitt på dagen', Array.from({ length: 101 }, (_, i) => 10 + i / 10).every(x => is(x, 20 + reach - 0.05) === 'skugga') && is(15, 20 + reach + 0.05) === 'sol' && is(15, 19) === 'sol');
  ok('… och väster om det andra benet på förmiddagen', Array.from({ length: 91 }, (_, i) => 21 + i / 10).every(y => is(19, y, 8) === 'skugga') && is(22, 27, 8) === 'sol');
  const rects = stateWith([rect('a', 'hack', 15, 20, 10, 0.8, { height: 3 }), rect('b', 'hack', 20, 25, 0.8, 10, { height: 3 }), ...line.map((p, i) => circle('c' + i, 'trad', p[0], p[1], 0.4, { height: 3 }))]);
  ok('Samma skugga som av raka bitar med rundade skarvar', [7, 9, 12, 15, 18].every(h => same(Sun.raster(tall, june, h, 0.5).values, Sun.raster(rects, june, h, 0.5).values)));
  ok('En grusgång skuggar inte', Sun.raster(Model.addPath(s, 'grusgang', line, 1).state, june, 12, 2).values.every(v => v === 'sol'));
  const box = stateWith([rect('l', 'box', 15, 21, 1.2, 1.2)]), shaded = Model.addPath(box, 'hack', line, 0.8).state;
  ok('Lådans säsongsvärde räknar med häcken', Sun.seasonFor(shaded, shaded.objects[0]).litFraction < Sun.seasonFor(box, box.objects[0]).litFraction);
});

test('Linjer: redigering', () => {
  const s = { ...stateWith([]), plot: TEMPLATE.plot }, line = [[2, 3], [6, 3], [6, 9], [11, 12]], r = Model.addPath(s, 'grusgang', line, 1.2), id = r.id, get = q => Model.getObject(q.state || q, id), o = get(r);
  const on = (q, pts, e = 1e-4) => { const l = Geo.centreLine(get(q)); return l.length === pts.length && l.every((p, i) => nearP(p, pts[i], e)); };
  ok('Punkterna hamnar där de ritades', r.ok && o.shape === 'path' && on(r, line) && o.w === 1.2 && !('l' in o) && !('height' in o) && o.rot === TEMPLATE.plot.axisDeg, o);
  ok('Namn och ångra-text', o.name === 'Grus/gång 1' && r.label === 'ritade Grus/gång 1' && s.objects.length === 0 && !r.state.boxes[id]);
  ok('Häck får höjd och förvald bredd', (q => q.w === 0.8 && q.height === 1.5)(Model.addPath(s, 'hack', line).state.objects[0]));
  equal('Går att spara och läsa in oförändrad', Model.normalize(clone(r.state)), r.state);
  ok('Fel typ, för få punkter, för kort och ogiltiga tal avvisas', Model.addPath(s, 'byggnad', line, 1).reason === 'invalid' && Model.addPath(s, 'box', line, 1).reason === 'invalid' && !Model.addPath(s, 'hack', [[1, 1]], 1).ok && Model.addPath(s, 'hack', [[1, 1], [1.4, 1]], 1).reason === 'short' && !Model.addPath(s, 'hack', [[1, 1], [NaN, 4]], 1).ok);
  ok('Bredden hålls mellan 0,3 och 5 m', get(Model.addPath(s, 'hack', line, 0.1)).w === 0.3 && get(Model.setDimension(r.state, id, 'w', 9)).w === 5 && get(Model.setDimension(r.state, id, 'w', 0.1)).w === 0.3 && on(Model.setDimension(r.state, id, 'w', 2), line) && !Model.setDimension(r.state, id, 'l', 9).ok && !Model.setDimension(r.state, id, 'w', -1).ok);
  const long = Model.addPath(s, 'hack', Array.from({ length: 260 }, (_, i) => [i * 0.1, i % 2]), 1);
  ok('Taket på antal punkter hålls', get(long).points.length <= Model.MAX_PATH_POINTS && get(long).points.length > 1, get(long).points.length);
  ok('Förläng i slutet och i början', on(Model.extendPath(r.state, id, 1, [[12, 12], [14, 15]]), [...line, [12, 12], [14, 15]]) && on(Model.extendPath(r.state, id, 0, [[1, 1], [0, -4]]), [[0, -4], [1, 1], ...line]) && Model.extendPath(r.state, id, 1, [[12, 12]]).state.objects.length === 1 && !Model.extendPath(r.state, id, 1, []).ok && Model.extendPath(r.state, 'x', 1, line).reason === 'missing');
  const mv = get(Model.moveObject(r.state, id, 3, -2)), dx = mv.x - o.x, dy = mv.y - o.y;
  ok('Flytta tar med hela linjen', near(dx, 3, 0.08) && near(dy, -2, 0.08) && Geo.centreLine(mv).every((p, i) => nearP(p, [line[i][0] + dx, line[i][1] + dy], 1e-4)));
  const p1 = Model.moveCorner(r.state, id, 1, 1, 1), added = Model.addCorner(r.state, id, 1), two = Model.removeCorner(Model.removeCorner(r.state, id, 1).state, id, 1);
  ok('Punkter flyttas, läggs till och tas bort, minst två kvar', get(p1).shape === 'path' && get(p1).w === 1.2 && nearP(Geo.centreLine(get(p1))[1], [7, 4], 0.08) && nearP(Geo.centreLine(get(p1))[3], line[3], 1e-4) && on(added, [line[0], line[1], [6, 6], line[2], line[3]]) && !Model.addCorner(r.state, id, 3).ok && on(two, [line[0], line[3]]) && !Model.removeCorner(two.state, id, 0).ok);
  ok('En linje får korsa sig själv men inte krympa ihop', Model.moveCorner(r.state, id, 3, -10, -8).ok && Model.moveCorner(Model.addPath(s, 'hack', [[0, 0], [1, 0]], 1).state, 'o1', 1, -1, 0).reason === 'short');
  ok('Typen byts bara mellan linjetyper', get(Model.changeType(r.state, id, 'hack')).height === 1.5 && get(Model.changeType(r.state, id, 'hack')).name === 'Häck 1' && on(Model.changeType(r.state, id, 'hack'), line) && !('height' in get(Model.changeType(Model.changeType(r.state, id, 'hack').state, id, 'grusgang'))) && ['box', 'altan', 'trad'].every(t => Model.changeType(r.state, id, t).reason === 'invalid'));
  const copy = Model.duplicateObject(r.state, id), c = copy.state.objects[1];
  ok('Kopia bredvid, nytt namn, borttagning', c.shape === 'path' && c.name === 'Grus/gång 2' && c.w === 1.2 && same(c.points, o.points) && Geo.dist([c.x, c.y], [o.x, o.y]) > 1 && Model.renameObject(r.state, id, 'Gången').state.objects[0].name === 'Gången' && !Model.deleteObject(r.state, id).state.objects.length);
  const flat = Model.addPath(stateWith([]), 'hack', [[0, 0], [10, 0], [10, 4]], 1), wide = get(Model.resizeObject(flat.state, id, 1, 1, 5, 2)), straight = get(Model.resizeObject(Model.addPath(stateWith([]), 'hack', [[0, 0], [10, 0]], 1).state, id, 1, 1, 5, 2));
  ok('Handtagen sträcker linjen men inte bredden', on({ state: { objects: [wide] } }, [[0, 0], [15, 0], [15, 6]]) && wide.w === 1 && on({ state: { objects: [straight] } }, [[0, 0], [15, 0]]) && straight.w === 1, [wide, straight]);
  ok('Rotera vrider runt mitten', (q => near(q.rot, 15) && q.x === get(flat).x && same(q.points, get(flat).points))(get(Model.rotateObject(flat.state, id, 1))));
  const k = 1.1, scaled = q => get(Model.rescalePlot(q, k)), rough = { ...r.state, objects: [{ ...o, approx: true }] };
  ok('Tomtens skala: läget alltid, måtten bara om de är ungefärliga', nearP([scaled(r.state).x, scaled(r.state).y], [o.x * k, o.y * k]) && scaled(r.state).w === 1.2 && same(scaled(r.state).points, o.points) && near(scaled(rough).w, 1.32) && near(Geo.lineLength(scaled(rough).points), Geo.lineLength(line) * k, 1e-3));
  ok('Träff: på linjen, bredvid med fingermån, inte i bågens mitt', (q => Model.hitTest(q.state, 5, 0, 10) === 'o1' && Model.hitTest(q.state, 5, 2, 10) === 'o1' && Model.hitTest(q.state, 5, 5, 10) === null && Model.hitTest({ ...q.state, objects: [...q.state.objects, rect('b', 'box', 5, 0, 1.2, 1.2)] }, 5, 0, 10) === 'b')(Model.addPath(stateWith([]), 'grusgang', [[0, 0], [10, 0], [10, 10], [0, 10]], 1)));

  const read = extra => Model.normalize({ ...clone(r.state), objects: [{ ...clone(o), ...extra }] }).objects;
  ok('Oläsbara linjer hoppas över', [{ type: 'byggnad' }, { type: 'box' }, { w: 0 }, { w: 'bred' }, { w: undefined }, { points: undefined }, { points: [[0, 0]] }, { points: [[0, 0], [1, null]] }, { points: [[1, 1], [1, 1]] }, { rot: null }].every(e => read(e).length === 0));
  ok('Bredd och punkter utanför gränserna rättas', read({ w: 40 })[0].w === 5 && read({ w: 0.01 })[0].w === 0.3 && read({ points: Array.from({ length: 260 }, (_, i) => [i * 0.1, i % 2]) })[0].points.length <= Model.MAX_PATH_POINTS);
  const back = Model.importBackup(Model.exportBackup(added.state));
  ok('Säkerhetskopia tur och retur', back.ok && back.fromVersion === 3 && same(back.state, added.state));
  const template = { name: 'x', plot: TEMPLATE.plot, objects: [without(o)] }, applied = Model.applyPlotTemplate(r.state, template);
  ok('En tomtmall kan innehålla linjer', applied.ok && applied.summary.removed.length === 1 && applied.state.objects.length === 1 && on({ state: { objects: [{ ...applied.state.objects[0], id }] } }, line));
  const store = Model.createStore(fakeStorage()); store.commit(Model.setPlot(store.state, TEMPLATE.plot)); store.commit(Model.addPath(store.state, 'hack', line, 1)); store.commit(Model.extendPath(store.state, 'o1', 1, [[20, 20]])); store.undo();
  ok('Ångra tar tillbaka förlängningen, sedan linjen', store.state.objects[0].points.length === 4 && store.undo().label === 'ritade Häck 1' && store.state.objects.length === 0);
  function without({ id: _, ...rest }) { return rest; }
});

test('Ny tomt över befintliga objekt', () => {
  const px = [[175, 19], [83, 93], [288, 453], [403, 347]], a = Model.plotFromPhotoCorners(px, { areaM2: 2000 }, 430, 482).plot, moved = Model.centrePlot(a, [12, -7]);
  ok('Tomtens mitt hamnar på punkten', nearP(Geo.centroid(moved.outline), [12, -7], 1e-3) && near(Model.plotArea(moved), 2000, 0.1));
  ok('Fotot följer med', px.every((p, i) => nearP(Model.imageToWorld(moved.photo, p), moved.outline[i], 1e-3)));
  ok('Utan foto går det också', nearP(Geo.centroid(Model.centrePlot(Model.newRectPlot(10, 20), [0, 0]).outline), [0, 0], 1e-6));
});

test('Sidan mot vägen', () => {
  const s = Model.applyPlotTemplate(Model.emptyState(), TEMPLATE).state, ends = q => [q.plot.outline[q.plot.roadSide], q.plot.outline[(q.plot.roadSide + 1) % q.plot.outline.length]];
  const add = i => Model.addPlotCorner(s, i).state, remove = (q, i) => Model.removePlotCorner(q, i).state, onSide = (q, side) => ends(q).every(p => Geo.pointToSegment(p, ...side) < 1e-6), side = ends(s);
  ok('Mallens väg ligger i sydost', s.plot.roadSide === 2 && ends(s).every(p => p[1] < -20));
  ok('Följer med när hörn läggs till', [0, 1, 2, 3].every(i => onSide(add(i), side)) && add(0).plot.roadSide === 3 && add(3).plot.roadSide === 2);
  ok('Tillbaka när hörnen tas bort', [0, 1, 2, 3].every(i => same(remove(add(i), i + 1).plot, s.plot)));
  const first = { ...s, plot: { ...s.plot, roadSide: 0 } };
  ok('Första hörnet bort: sidan mot vägen blir den sammanslagna', remove(first, 0).plot.roadSide === 2);
  ok('Tomter utan väg får ingen', !('roadSide' in Model.addPlotCorner(stateWith([]), 0).state.plot));
});

test('Säkerhetskopia', () => {
  const s = Model.applyPlotTemplate(Model.migrateV2(v2()), TEMPLATE).state, back = Model.importBackup(Model.exportBackup(s));
  ok('Fram och tillbaka', back.ok && back.fromVersion === 3 && same(back.state, s));
  const old = Model.importBackup(JSON.stringify(v2()));
  ok('Gammal säkerhetskopia räknas om', old.ok && old.fromVersion === 2 && same(old.state, Model.migrateV2(v2())));
  ['', 'hej', 'null', '[]', '{}', '{"version":3}', '{"plot":{},"objects":[],"boxes":{}}', '{"version":3,"plot":{"outline":[]},"objects":[],"boxes":{}}'].forEach(t => { const r = Model.importBackup(t); ok(`Avvisar ${t || 'tom fil'}`, !r.ok && /kunde inte läsas/.test(r.message), r); });
  ok('Nyare version avvisas med eget besked', /nyare version/.test(Model.importBackup('{"version":4}').message));
});

// ---------- Season ----------

test('Perioder och datum', () => {
  equal('Period för varje månad', Array.from({ length: 12 }, (_, m) => Season.currentPeriodIndex(new Date(2026, m, 15))), [5, 5, 5, 0, 0, 1, 2, 3, 4, 4, 5, 5]);
  ok('Datum som text', Season.currentPeriodIndex('2026-06-30') === 1 && Season.currentPeriodIndex('2026-07-01') === 2 && Season.dateStr(day('2026-03-29')) === '2026-03-29');
  ok('Dagar över sommartid', Season.daysBetween(day('2026-03-28'), day('2026-03-30')) === 2);
});

test('Tillväxtstadium', () => {
  const { radisa, mangold, timjan, gronkal } = FIXTURE.CROPS, key = (c, p, d, f) => (Season.stage(c, p, d, f) || {}).key;
  equal('En skörd', ['2026-04-30', '2026-05-03', '2026-05-10', '2026-05-21', '2026-05-31', '2026-06-01'].map(d => key(radisa, '2026-05-01', d)), ['planned', 'sprouting', 'growing', 'ready', 'ready', 'late']);
  ok('Etiketter som förr', Season.stage(radisa, '2026-05-01', '2026-05-25').label === 'Redo att skörda' && Season.stage(radisa, '2026-05-01', '2026-07-01').label === 'Försenad – kolla den' && Season.stage(radisa, '2026-05-01', '2026-07-01').cls === 'overdue');
  equal('Skugga förskjuter: dag 20 blir dag 23', ['2026-05-21', '2026-05-24'].map(d => key(radisa, '2026-05-01', d, 1.15)), ['growing', 'ready']);
  ok('Solfaktorer', Season.sunFactor('sol') === 1 && Season.sunFactor('skugga') === 1.15 && Season.sunFactor('halvskugga') > 1 && Season.sunFactor('halvskugga') < 1.15);
  equal('Löpande skörd till sista skördeperiodens slut, aldrig försenad', ['2026-06-29', '2026-06-30', '2026-08-15', '2026-10-31', '2026-11-01'].map(d => key(mangold, '2026-05-11', d)), ['growing', 'continuous', 'continuous', 'continuous', 'over']);
  ok('Löpande skörd: etikett', Season.stage(mangold, '2026-05-11', '2026-09-01').label === 'Skördas löpande');
  equal('Vinterskörd går över nyår', ['2027-03-31', '2027-04-01'].map(d => key({ ...gronkal, harvestMode: 'continuous' }, '2026-06-05', d)), ['continuous', 'over']);
  equal('Flerårig växt kommer igen', ['2026-08-01', '2026-10-01', '2027-01-10', '2027-05-01', '2027-06-10'].map(d => key(timjan, '2026-05-01', d)), ['continuous', 'growing', 'resting', 'growing', 'continuous']);
  ok('Utan datum eller tillväxtdata', Season.stage(radisa, null, '2026-05-01') === null && Season.stage({ name: 'x' }, '2026-05-01', '2026-05-01') === null);
});

test('Sen sådd', () => {
  const { buskbona, radisa } = FIXTURE.CROPS;
  ok('Buskböna sådd 25 maj varnar inte, juni är också såperiod', Season.lateSowing(buskbona, '2026-05-25') === null);
  ok('Buskböna sådd 25 juni varnar', /25 jun, bara 5 dagar/.test(Season.lateSowing(buskbona, '2026-06-25')), Season.lateSowing(buskbona, '2026-06-25'));
  ok('Gräns och ental', Season.lateSowing(radisa, '2026-08-21') === null || /10/.test(Season.lateSowing(radisa, '2026-08-21')) === false);
  ok('En dag och samma dag', /bara 1 dag innan/.test(Season.lateSowing(radisa, '2026-08-30')) && /samma dag/.test(Season.lateSowing(radisa, '2026-08-31')));
  ok('Tio dagar kvar varnar inte, nio varnar', Season.lateSowing(radisa, '2026-08-21') === null && !!Season.lateSowing(radisa, '2026-08-22'));
  ok('Utanför såperiod', Season.lateSowing(radisa, '2026-09-25') === null && Season.lateSowing(radisa, null) === null);
});

test('Att göra', () => {
  const box = (id, x) => rect(id, 'box', x, 10, 1.2, 1.2, { name: `Låda ${id}` });
  const one = (entry, date, extra) => Season.tasks({ ...stateWith([box('a', 10)], { a: { active: [entry] } }), ...extra }, date);
  const kinds = list => list.map(t => t.kind);
  equal('Skörd: snart, redo, försenad', ['2026-05-14', '2026-05-15', '2026-05-21', '2026-06-05'].map(d => kinds(one(sown('radisa', '2026-05-01'), d).skord)), [[], ['snart'], ['redo'], ['forsenad']]);
  const ready = one(sown('radisa', '2026-05-01'), '2026-05-22').skord[0];
  ok('Uppgiftens fält', ready.objectId === 'a' && ready.cropId === 'radisa' && ready.title === 'Rädisa' && ready.group === 'skord' && ready.estimate === true && ready.done === null && /Låda a/.test(ready.reason), ready);
  ok('Stabil nyckel nästa dag', ready.key === one(sown('radisa', '2026-05-01'), '2026-05-23').skord[0].key);
  ok('Avbockad uppgift bär datumet', one(sown('radisa', '2026-05-01'), '2026-05-23', { done: { [ready.key]: '2026-05-22' } }).skord[0].done === '2026-05-22');
  const w = d => one(sown('mangold', '2026-05-11'), d).skord[0];
  ok('Löpande skörd återkommer varje vecka', w('2026-07-01').kind === 'lopande' && w('2026-07-01').key === w('2026-07-05').key && w('2026-07-01').key !== w('2026-07-08').key);
  ok('Efter säsongen: ta in det sista', w('2026-11-05').kind === 'avsluta');

  const care = (entry, d) => one(entry, d).skot.map(t => `${t.title}:${t.key.split(':').pop()}`);
  equal('Engångssteg mellan dag 7 och 14, återkommande var 7:e dag', ['2026-05-05', '2026-05-06', '2026-05-08', '2026-05-15', '2026-05-16'].map(d => care(sown('radisa', '2026-05-01'), d)), [[], ['Rensa:0'], ['Gallra:0', 'Rensa:0'], ['Gallra:0', 'Rensa:1'], ['Rensa:1']]);
  equal('Ingen ny omgång efter toDay', ['2026-05-20', '2026-05-26', '2026-05-27'].map(d => care(sown('radisa', '2026-05-01'), d)), [['Rensa:2'], ['Rensa:2'], []]);
  equal('Omgång som börjat i god tid slutar på toDay', [30, 31].map(a => Season.dueStep({ fromDay: 10, toDay: 30, everyDays: 7 }, a, 100)), [{ n: 2, from: 24 }, null]);
  equal('Sista omgången som börjar på toDay syns en vecka', [30, 49, 50, 56, 57].map(a => (Season.dueStep({ fromDay: 30, toDay: 50, everyDays: 20 }, a, 100) || {}).n ?? null), [0, 0, 1, 1, null]);
  equal('Utan toDay till skördens slut', ['2026-06-19', '2026-06-20', '2026-10-20', '2026-11-20'].map(d => care(sown('mangold', '2026-05-11'), d)), [[], ['Gödsla:0'], ['Gödsla:4'], []]);
  equal('Årligt steg visas en månad om året', ['2027-04-10', '2027-04-12', '2027-05-20', '2028-04-15'].map(d => care(sown('timjan', '2026-05-01'), d)), [[], ['Klipp ned:0'], [], ['Klipp ned:1']]);
  equal('Höstplanterad flerårig växt följer kalendern', ['2027-08-26', '2028-04-15'].map(d => care(sown('timjan', '2026-09-15'), d)), [[], ['Klipp ned:0']]);
  ok('Skötsel är uppskattningar med intervall', /varannan|vecka/.test(one(sown('radisa', '2026-05-01'), '2026-05-06').skot[0].reason) && one(sown('radisa', '2026-05-01'), '2026-05-06').skot[0].estimate === true);
  equal('Intervall i text', [1, 2, 3, 7, 14, 21, 11, 365].map(Season.intervalText), ['varje dag', 'varannan dag', 'var 3:e dag', 'en gång i veckan', 'varannan vecka', 'var 21:a dag', 'var 11:e dag', 'en gång om året']);

  equal('Planerad sådd visas sex dagar före', ['2026-05-13', '2026-05-14'].map(d => kinds(one(sown('radisa', '2026-05-20'), d).sa)), [[], ['planerad']]);
  ok('Planerad utplantering', /^Plantera tomat/.test(one(sown('tomat', '2026-06-05'), '2026-06-01').sa[0].title));
  ok('Så en ny omgång när skörden är igång', same(kinds(one(sown('radisa', '2026-05-01'), '2026-05-25').sa), ['omgang']) && !one(sown('radisa', '2026-08-20'), '2026-09-15').sa.length);
  const free = Season.tasks(stateWith([box('a', 10), box('b', 20)]), '2026-05-10').sa;
  ok('Lediga lådor får förslag', free.length === 2 && free.every(t => t.kind === 'ledig' && t.cropIds.length > 0), free);
  ok('Förslagets nyckel är stabil inom perioden', free[0].key === Season.tasks(stateWith([box('a', 10)]), '2026-04-02').sa[0].key && free[0].key !== Season.tasks(stateWith([box('a', 10)]), '2026-06-02').sa[0].key);
  equal('Inga såförslag på vintern', Season.tasks(stateWith([box('a', 10)]), '2026-12-10').sa, []);

  const plants = stateWith([circle('h1', 'buske', 5, 5, 0.6, { species: 'hallon' }), circle('h2', 'buske', 8, 5, 0.6, { species: 'hallon' }), circle('t', 'trad', 20, 30, 2, { species: 'appel', kind: 'frukt', height: 3 }), circle('g', 'trad', 25, 30, 2, { species: 'gran', kind: 'ickefrukt', height: 3 }), circle('ar', 'buske', 9, 9, 0.6, { species: 'aronia' }), circle('u', 'buske', 9, 12, 0.6)]);
  const feb = Season.tasks(plants, '2026-02-10').skot, dec = Season.tasks(plants, '2025-12-10').skot;
  ok('Kalender: en uppgift per art', feb.length === 2 && same(feb[0].objectIds, ['h1', 'h2']) && feb[0].speciesId === 'hallon' && /Hallon \(2 st\)/.test(feb[0].reason) && feb[1].speciesId === 'appel', feb);
  ok('Kalender över årsskiftet har samma nyckel', dec.length === 1 && dec[0].key === feb[0].key);
  ok('Bärskörd under Skörda, plantering utelämnas', same(kinds(Season.tasks(plants, '2026-09-10').skord), ['skorda']) && Season.tasks(plants, '2026-09-10').skot.length === 0);
  ok('Tomt läge', same(Season.tasks(Model.emptyState(), '2026-05-01'), { skord: [], sa: [], skot: [] }));
  const unknown = stateWith([box('a', 10)], { a: { active: [sown('finnsinte', '2026-05-01'), sown('buskbona', null), sown('buskbona', '2026-05-20')] } });
  ok('Okänd gröda, saknat datum och saknade fält ger inga fel', same(Season.tasks(unknown, '2026-06-01'), { skord: [], sa: [], skot: [] }));
});

test('Lådans läge', () => {
  const box = rect('a', 'box', 10, 10, 1.2, 1.2), at = (active, date) => Season.boxStatus(stateWith([box, circle('t', 'trad', 30, 50, 1)], { a: { active } }), 'a', date);
  const all = [sown('radisa', '2026-05-01'), sown('mangold', '2026-05-11')];
  equal('Ledig', at([], '2026-05-01'), { key: 'ledig', label: 'Ledig' });
  equal('Gror, växer, redo, försenad', ['2026-05-02', '2026-05-12', '2026-05-22', '2026-06-20'].map(d => at([all[0]], d)).map(s => `${s.key}:${s.label}`), ['vaxer:Gror', 'vaxer:Växer', 'skorda:Redo att skörda', 'sen:Försenad']);
  equal('Den mest brådskande grödan avgör', ['2026-05-22', '2026-07-10'].map(d => at(all, d).key), ['skorda', 'sen']);
  equal('Löpande skörd och säsongens slut', ['2026-07-10', '2026-11-05'].map(d => at([all[1]], d)), [{ key: 'skorda', label: 'Skördas löpande' }, { key: 'vilar', label: 'Säsongen är över' }]);
  equal('Planerad: den närmaste visas', at([sown('radisa', '2026-07-01'), sown('radisa', '2026-06-10')], '2026-05-22'), { key: 'vilar', label: 'Planerad 10 jun' });
  equal('Vilande flerårig växt', at([sown('timjan', '2026-05-01')], '2027-01-10'), { key: 'vilar', label: 'Vilar' });
  equal('Utan datum och okänd gröda', [at([sown('radisa', null)], '2026-05-22').key, at([sown('finnsinte', '2026-05-01')], '2026-05-22').label], ['vaxer', 'Datum saknas']);
  ok('Bara för odlingar', Season.boxStatus(stateWith([circle('t', 'trad', 5, 5, 1)]), 't', '2026-05-01') === null && at([], '2026-05-01') && Season.boxStatus(Model.emptyState(), 'x', '2026-05-01') === null);
  const s = stateWith([box, rect('b', 'box', 20, 10, 1.2, 1.2)], { a: { active: [all[1]] }, b: { active: [all[0], sown('finnsinte', '2026-05-01')] } });
  equal('Närmaste skörd', [Season.nextHarvest(s, '2026-05-12'), Season.nextHarvest(s, '2026-05-25'), Season.nextHarvest(s, '2026-08-01')], [{ objectId: 'b', cropId: 'radisa', date: '2026-05-21' }, { objectId: 'a', cropId: 'mangold', date: '2026-06-30' }, null]);
});

test('Kalender som perioder', () => {
  const { hallon } = FIXTURE.BERRIES, w = (from, to, kind) => ({ from, to, kind, text: kind });
  equal('Hallon', Season.calendarPeriods(hallon.calendar).map(p => p.cls), ['vila', 'vila', 'skörda', 'skörda', 'plantera-skörda', 'vårda']);
  equal('Etikett', Season.calendarPeriods([w('04-01', '04-30', 'plantera'), w('05-01', '05-10', 'godsla')])[0], { cls: 'plantera-vårda', label: 'Plantera + vårda' });
  equal('Periodernas gränser', Season.calendarPeriods([w('06-30', '07-01', 'skorda')]).map(p => p.cls), ['vila', 'skörda', 'skörda', 'vila', 'vila', 'vila']);
  equal('Fönster över årsskiftet och helt inuti vintern', [w('11-15', '03-31', 'beskara'), w('01-10', '01-20', 'skydda')].map(x => Season.calendarPeriods([x]).map(p => p.cls).join()), Array(2).fill('vila,vila,vila,vila,vila,vårda'));
  equal('Saknad kalender', Season.calendarPeriods(undefined).map(p => p.cls), Array(6).fill('vila'));
  equal('Aktuella fönster', ['2026-01-10', '2026-09-10', '2026-05-10'].map(d => Season.calendarNow(hallon.calendar, d).map(x => x.kind)), [['beskara'], ['skorda', 'plantera'], []]);
  equal('Nästa period för sådd eller plantering', [['2026-05-10', 'tomat'], ['2026-06-10', 'tomat'], ['2026-08-10', 'tomat'], ['2026-12-10', 'radisa']].map(([d, id]) => Season.nextStartPeriod(FIXTURE.CROPS[id], d)), [1, 1, 1, 0]);
  equal('Lök och knölar planteras, frö sås', [['vitlok', '2026-09-15'], ['potatis', '2026-05-05'], ['morotter', '2026-05-05'], ['tomat', '2026-06-05']].map(([id, d]) => REAL.Season.startVerb(REAL.CROPS[id], d)), ['Plantera', 'Plantera', 'Så', 'Plantera']);
  ok('Gröda utan såperiod', Season.nextStartPeriod({ perioder: P('vila', 'vila', 'vila', 'vila', 'vila', 'vila') }, '2026-05-10') === null);
  const care = Season.tasks(stateWith([rect('a', 'box', 10, 10, 1.2, 1.2)], { a: { active: [sown('radisa', '2026-05-01')] } }), '2026-05-08').skot;
  equal('Skötseluppgiften säger vilket steg den gäller', care.map(t => t.stepId), ['gallra', 'rensa']);
});

// ---------- Advice ----------

test('Råd', () => {
  const box = (id, x, extra) => rect(id, 'box', x, 10, 1.2, 1.2, { name: `Låda ${id}`, ...extra });
  const s = stateWith([box('a', 10), box('b', 11.6), box('c', 14), circle('v', 'trad', 10, 19, 1, { species: 'valnot', height: 8 })], { b: { active: [sown('potatis', '2026-05-01')] }, c: { active: [sown('basilika', '2026-06-05')] } });
  const ids = (...list) => list.map(c => sown(c, null)), run = (entries, state = s, date = '2026-06-10') => Advice.boxAdvice(state, 'a', entries, date), kinds = r => r.warnings.map(q => q.kind);
  equal('Inget valt ger inga råd', run([]), { warnings: [], tips: [] });
  ok('Tar upp hela lådan', /tar upp en hel låda\. De andra/.test(run(ids('squash', 'radisa')).warnings[0].text) && /Squash och Pumpa/.test(run(ids('squash', 'pumpa')).warnings[0].text) && !run(ids('squash')).warnings.length);
  ok('Samodling i lådan, åt båda hållen', kinds(run(ids('potatis', 'tomat'))).includes('samodling') && kinds(run(ids('tomat', 'potatis'))).includes('samodling'));
  const t = run(ids('tomat'));
  const n = t.warnings.find(q => q.kind === 'granne');
  ok('Granne 0,4 m bort', n && n.objectId === 'b' && /Låda b, cirka 0,4 m bort/.test(n.text), n);
  ok('Tips genom grödans räckvidd 2 m', t.tips.length === 0 && run(ids('tomat'), { ...s, objects: s.objects.map(o => (o.id === 'c' ? { ...o, x: 13 } : o)) }).tips[0].objectId === 'c');
  ok('Juglon inom trädets höjd', t.warnings.some(q => q.kind === 'juglon' && q.objectId === 'v' && /Riskzonen är ungefär 8 m/.test(q.text)), t.warnings);
  const tree = (h, y) => ({ ...s, objects: s.objects.map(o => (o.id === 'v' ? { ...o, height: h, y } : o)) });
  ok('Juglon: minst 5 m, men inte längre bort', kinds(run(ids('tomat'), tree(2, 16.5))).includes('juglon') && !kinds(run(ids('tomat'), tree(2, 17))).includes('juglon') && !kinds(run(ids('radisa'))).includes('juglon'));
  ok('Sen sådd', same(kinds(run([sown('radisa', '2026-08-28')], s, '2026-08-29')), ['sen-sadd']) && !run([sown('radisa', '2026-08-28')], s, '2026-10-20').warnings.length);
  const dark = { ...s, objects: [box('a', 10), rect('m', 'hack', 10, 6, 20, 5, { height: 15 }), rect('n', 'hack', 6, 10, 5, 20, { height: 15 }), rect('o', 'hack', 14, 10, 5, 20, { height: 15 })] };
  ok('Solgröda i skugga', Sun.seasonFor(dark, dark.objects[0]).bucket === 'skugga' && same(kinds(run(ids('tomat'), dark)), ['sol']) && !run(ids('mangold'), dark).warnings.length, run(ids('tomat'), dark));
  ok('Okänd gröda och okänt objekt', same(run(ids('finnsinte')), { warnings: [], tips: [] }) && same(Advice.boxAdvice(s, 'zz', ids('tomat'), '2026-06-01'), { warnings: [], tips: [] }));

  const after = c => ({ ...s, boxes: { ...s.boxes, a: { active: [], history: [{ cropId: 'radisa' }, { cropId: c, plantedDate: null, harvestedDate: '2026-08-01', note: '' }] } } });
  equal('Växtföljd efter tomat: en baljväxt, inte två', Advice.rotation(after('tomat'), 'a').map(r => r.id), ['bondbona']);
  const many = Advice.rotation(after('bondbona'), 'a');
  ok('Växtföljd efter böna: högst tre, en per familj', many.length === 3 && new Set(many.map(r => r.crop.family)).size === 3, many.map(r => r.id));
  ok('Ingen historik ger inga förslag', Advice.rotation(s, 'a').length === 0);
  const now = Advice.sowCandidates(after('gronkal'), 'a', '2026-05-10');
  ok('Såförslag: rätt period, inte samma familj som förra grödan', now.length > 0 && now.every(id => FIXTURE.CROPS[id].family !== 'kal' && ['så', 'plantera'].includes(FIXTURE.CROPS[id].perioder[0].cls)), now);
  ok('Såförslag i skugga utan solgrödor', Advice.sowCandidates(dark, 'a', '2026-05-10').every(id => FIXTURE.CROPS[id].zone !== 'sol'));
});

// ---------- Sun ----------

test('Sol och skugga', () => {
  const noon = Sun.position(59.8, 172, 12);
  ok('Midsommar kl. 12: höjd 53,65°, riktning 180°', near(noon.elevationDeg, 53.65, 0.01) && near(noon.azimuthDeg, 180, 1e-3), noon);
  ok('Dagens längd cirka 18,4 h', near(Sun.dayLength(59.8, 172), 18.4, 0.1), Sun.dayLength(59.8, 172));
  ok('Förmiddag i öster, eftermiddag i väster', Sun.position(59.8, 172, 8).azimuthDeg < 180 && Sun.position(59.8, 172, 16).azimuthDeg > 180);
  ok('Dagnummer', Sun.dayOfYear(new Date(2026, 0, 1)) === 1 && Sun.dayOfYear(new Date(2026, 5, 21)) === 172);
  const june = new Date(2026, 5, 21), tree = h => stateWith([circle('t', 'trad', 20, 20, 1, { height: h })]);
  ok('12 m högt träd skuggar punkten, 2 m gör det inte', Sun.at(tree(12), [20, 26], june, 12) === 'skugga' && Sun.at(tree(2), [20, 26], june, 12) === 'sol');
  ok('Skuggan faller norrut mitt på dagen och västerut på morgonen', Sun.at(tree(12), [20, 14], june, 12) === 'sol' && Sun.at(tree(12), [13, 20], june, 7) === 'skugga');
  ok('Skuggans längd stämmer', Sun.at(tree(12), [20, 20 + 1 + 12 / Math.tan(noon.elevationDeg * Math.PI / 180) - 0.05], june, 12) === 'skugga' && Sun.at(tree(12), [20, 20 + 1 + 12 / Math.tan(noon.elevationDeg * Math.PI / 180) + 0.05], june, 12) === 'sol');
  const flat = stateWith([rect('a', 'altan', 20, 20, 5, 5), rect('b', 'box', 20, 30, 1.2, 1.2), circle('t', 'trad', 10, 10, 2, { height: 0 })]);
  ok('Inget skuggas när inget har höjd', Sun.raster(flat, june, 12, 2).values.every(v => v === 'sol') && Sun.seasonFor(flat, flat.objects[1]).litFraction === 1);
  ok('Buske utan höjd räknas som 1,2 m', Sun.heightOf({ type: 'buske' }) === 1.2 && Sun.at(stateWith([circle('b', 'buske', 20, 20, 0.6)]), [20, 21], june, 12) === 'skugga');
  ok('Natt under 5°', Sun.at(tree(5), [1, 1], new Date(2026, 11, 21), 9) === 'natt' && Sun.raster(tree(5), new Date(2026, 11, 21), 9, 4).values.every(v => v === 'natt'));
  ok('Grannens hus utanför tomten skuggar', Sun.at(stateWith([rect('g', 'byggnad', 20, -5, 10, 8, { height: 9 })]), [20, 2], june, 12) === 'skugga');
  const r = Sun.raster(tree(12), june, 12, 1), value = (x, y) => r.values[Math.floor(y - r.y0) * r.cols + Math.floor(x - r.x0)];
  ok('Rastret stämmer med punkterna', r.cols === 40 && r.rows === 60 && r.values.length === 2400 && value(20.5, 25.5) === 'skugga' && value(20.5, 15.5) === 'sol');
  const t = Sun.raster({ ...Model.emptyState(), plot: TEMPLATE.plot }, june, 12, 1);
  ok('Rastret täcker bara tomten', t.values.filter(Boolean).length > 1950 && t.values.filter(Boolean).length < 2250 && t.values.includes(null), t.values.filter(Boolean).length);
  const near2 = stateWith([rect('b', 'box', 20, 23, 1.2, 1.2), circle('t', 'trad', 20, 20, 2, { height: 10 })]), info = Sun.seasonFor(near2, near2.objects[0]);
  ok('Säsongsvärde nära ett träd', info.litFraction > 0 && info.litFraction < 0.9 && ['sol', 'halvskugga', 'skugga'].includes(info.bucket) && info.approxHours * 2 % 1 === 0, info);
  ok('Ett objekt skuggar inte sig självt', Sun.seasonFor(tree(12), tree(12).objects[0]).litFraction === 1);
  equal('Gränser för sol, halvskugga och skugga', [0.7, 0.69, 0.3, 0.29].map(Sun.bucketFor), ['sol', 'halvskugga', 'halvskugga', 'skugga']);
  ok('Utan tomt', Sun.at(Model.emptyState(), [0, 0], june, 12) === null && Sun.raster(Model.emptyState(), june, 12) === null && Sun.seasonFor(Model.emptyState(), circle('x', 'trad', 0, 0, 1)) === null);
});

// ---------- Everything together, with the real data ----------

test('Riktiga grödor', () => {
  const M = REAL.Model, start = M.applyPlotTemplate(M.emptyState(), TEMPLATE).state, boxes = start.objects.filter(o => M.isGrowing(o.type));
  const crops = Object.keys(REAL.CROPS), keys = new Set();
  let bad = 0, duplicates = 0;
  crops.forEach((id, i) => {
    let s = M.addCrop(start, boxes[i % boxes.length].id, id, i % 2 ? '2026-05-10' : '2026-09-10').state;
    s = { ...s, objects: s.objects.map((o, k) => (o.type === 'trad' ? { ...o, kind: 'frukt', species: Object.keys(REAL.FRUIT_TREES)[k % 6] } : o)) };
    for (let d = 0; d < 800; d += 23) {
      const t = REAL.Season.tasks(s, REAL.Season.addDays(new Date(2026, 3, 1), d)), all = [...t.skord, ...t.sa, ...t.skot];
      if (all.some(q => !q.key || !q.title || !q.reason || /undefined|NaN/.test(q.key + q.title + q.reason))) bad++;
      if (new Set(all.map(q => q.key)).size !== all.length) duplicates++;
      all.forEach(q => keys.add(q.key));
    }
    const a = REAL.Advice.boxAdvice(s, boxes[0].id, crops.slice(i, i + 4).map(c => sown(c, '2026-05-20')), '2026-05-21');
    if ([...a.warnings, ...a.tips].some(q => /undefined|NaN/.test(q.text))) bad++;
  });
  ok('Alla grödor ger hela uppgifter under två år', bad === 0 && keys.size > 100, `${bad} trasiga, ${keys.size} nycklar`);
  ok('Inga dubbla nycklar', duplicates === 0, duplicates);
  const first = REAL.Season.tasks(start, '2026-05-10').sa.map(t => t.cropIds[0]);
  ok('Lediga lådor får olika förslag', first.length === 11 && new Set(first).size >= 9, first);
  const stages = crops.filter(id => REAL.CROPS[id].harvestMode === 'continuous').flatMap(id => [30, 90, 150, 250, 400].map(d => REAL.Season.stage(REAL.CROPS[id], '2026-05-01', REAL.Season.addDays(new Date(2026, 4, 1), d)).key));
  ok('Löpande skörd blir aldrig försenad', stages.length > 0 && !stages.includes('late'));
  ok('Växtföljd ger högst en per familj', crops.every(id => { const s = { ...start, boxes: { ...start.boxes, [boxes[7].id]: { active: [], history: [{ cropId: id }] } } }, r = REAL.Advice.rotation(s, boxes[7].id); return r.length <= 3 && new Set(r.map(q => q.crop.family)).size === r.length; }));
});

test('Offline och version', () => {
  const page = read('index.html'), sw = read('sw.js'), assets = [...sw.match(/ASSETS = \[([\s\S]*?)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]);
  const loaded = [...page.matchAll(/(?:src|href)="(?!https?:)([^"]+)"/g)].map(m => m[1]);
  equal('Allt som sidan laddar finns i sw.js', loaded.filter(f => !assets.includes(f)), []);
  equal('Alla filer i js/ och css/ finns i sw.js', ['js', 'css'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).map(f => `${d}/${f}`)).filter(f => !assets.includes(f)), []);
  equal('Alla filer i sw.js finns', assets.filter(f => f && !fs.existsSync(path.join(ROOT, f))), []);
  ok('Samma version i sw.js och js/etiketter.js', sw.match(/CACHE_NAME = '([^']+)'/)[1] === read('js/etiketter.js').match(/APP_VERSION = '([^']+)'/)[1]);
});

test('Modulerna', () => {
  MODULES.forEach(f => {
    const source = read(f).replace(/\/\/.*$/gm, '');
    ok(`${f}: ingen dold dagens tid, inget DOM`, !/new Date\(\)|Date\.now|document\.|window\.|localStorage/.test(source));
  });
});

failures.forEach(f => console.log(`FEL  ${f}`));
console.log(`${passed + failures.length} kontroller: ${failures.length} fel.`);
process.exitCode = failures.length ? 1 : 0;
