// State version 3 and everything that changes it. No DOM access; storage is always passed in.
//
// State: { version: 3,
//          plot: null | { outline: [[x, y], ...], latitude, axisDeg, areaConfirmed, photo?, roadSide? },
//          objects: [{ id, type, shape, x, y, w, l, rot, r, points, height, name, kind, species, approx }],
//            shape 'path' is a line drawn with the finger, only for types with `line` in PALETTE, for example
//            { id: 'o9', type: 'grusgang', shape: 'path', x: 6, y: 4, rot: 0, w: 1, points: [[-2, -1], [0, 1], [2, 1]], name: 'Grus/gång 1' }
//            w is its width; it has no l, and its length follows from the points
//          boxes: { [objectId]: { active: [{ cropId, plantedDate }], history: [{ cropId, plantedDate, harvestedDate, note }] } },
//          done: { [taskKey]: 'YYYY-MM-DD' } }
// Object geometry is described in geo.js. plot.photo is optional and holds only where an aerial
// photo lies (never the picture): { w, h, mPerPx, ox, oy }, see imageToWorld. plot.roadSide is the
// index of the side that faces a road, drawn for orientation only.
//
// Every editing function takes a state, leaves it untouched and returns
//   { ok: true, state, label, ... }  or  { ok: false, reason, message }.
// A drag calls the function with the state from the start of the gesture and the total movement,
// shows the result with store.preview and ends with store.commit, which makes one undo step.
// Depends on Geo.
const Model = (() => { // KARTA:modell
  const STORAGE_KEY = 'odling_state_v3';
  const OLD_STORAGE_KEY = 'odling_state_v2';
  const BROKEN_STORAGE_KEY = 'odling_state_v3_olaslig';
  const DEFAULT_LATITUDE = 59.3; // Stockholm
  const MAX_CROPS_PER_BOX = 4;
  const MAX_UNDO = 50;
  const MIN_SIZE = 0.2, MAX_SIZE = 80;
  const PATH_WIDTH = [0.3, 5], MIN_PATH_LENGTH = 0.5, MAX_PATH_POINTS = 200;

  const PALETTE = { // KARTA:modell-palett
    box:       { label: 'Odlingslåda', shape: 'rect', w: 1.2, l: 1.2, growing: true },
    pallkrage: { label: 'Pallkrage', shape: 'rect', w: 1.2, l: 0.8, growing: true },
    badd:      { label: 'Odlingsbädd', shape: 'rect', w: 1.2, l: 4, growing: true },
    buske:     { label: 'Bärbuske', shape: 'circle', r: 0.6, height: 1.2 },
    trad:      { label: 'Träd', shape: 'circle', r: 2, height: 5 },
    hack:      { label: 'Häck', shape: 'rect', w: 0.8, l: 5, height: 1.5, line: true },
    byggnad:   { label: 'Byggnad', shape: 'rect', w: 3, l: 4, height: 2.5 },
    altan:     { label: 'Altan/uteplats', shape: 'rect', w: 3, l: 4 },
    grusgang:  { label: 'Grus/gång', shape: 'rect', w: 1, l: 5, line: true },
    sten:      { label: 'Sten', shape: 'circle', r: 0.5 }
  };
  const DRAW_ORDER = ['grusgang', 'altan', 'badd', 'pallkrage', 'box', 'hack', 'sten', 'byggnad', 'buske', 'trad'];

  const { tidy, snap, clamp } = Geo;
  const num = Number.isFinite;
  const isGrowing = type => !!(PALETTE[type] && PALETTE[type].growing);
  const emptyState = () => ({ version: 3, plot: null, objects: [], boxes: {}, done: {} });
  const emptyEntry = () => ({ active: [], history: [] });

  const ok = (state, label, extra) => ({ ok: true, state, label, ...extra });
  const fail = (reason, message) => ({ ok: false, reason, message });
  const missing = () => fail('missing', 'Objektet finns inte längre.');

  // ---------- Reading ----------

  const getObject = (state, id) => state.objects.find(o => o.id === id) || null;
  const getEntry = (state, id) => state.boxes[id] || emptyEntry();
  const hasCropData = (state, id) => getEntry(state, id).active.length > 0 || getEntry(state, id).history.length > 0;
  const axisOf = state => (state.plot ? state.plot.axisDeg : 0);
  const plotArea = plot => Geo.polyArea(plot.outline);
  const sideLength = (plot, i) => Geo.dist(plot.outline[i], plot.outline[(i + 1) % plot.outline.length]);

  function speciesName(o) {
    const list = o.type === 'trad' && typeof TREE_SPECIES !== 'undefined' ? Object.values(TREE_SPECIES).flat()
      : o.type === 'buske' && typeof BUSH_SPECIES !== 'undefined' ? BUSH_SPECIES : [];
    const found = list.find(s => s.id === o.species);
    return found ? found.name : null;
  }
  const displayName = o => o.name || speciesName(o) || PALETTE[o.type].label;

  // Object under a point. Small objects get a finger-sized target and win over large ones.
  function hitTest(state, x, y, pxPerM) { // KARTA:modell-traff
    const hits = state.objects.map(o => {
      const px = Geo.thickness(o) * pxPerM;
      return { o, px, d: Geo.pointDistance(o, [x, y]) * pxPerM, tol: o.shape === 'poly' ? 0 : clamp((44 - px) / 2, 4, 20), area: Geo.area(o) };
    }).filter(h => h.d <= h.tol);
    const rank = h => (h.px < 44 ? (h.d === 0 ? 0 : 1) : (h.d === 0 ? 2 : 3));
    hits.sort((p, q) => rank(p) - rank(q) || p.d - q.d || p.area - q.area);
    return hits.length ? hits[0].o.id : null;
  }

  // ---------- Helpers for changes ----------

  function snapPoint(state, x, y) { // KARTA:modell-snapp
    const deg = axisOf(state), f = Geo.toFrame(x, y, deg);
    return Geo.fromFrame(snap(f[0]), snap(f[1]), deg).map(tidy);
  }

  function replaceObject(state, object) {
    return { ...state, objects: state.objects.map(o => (o.id === object.id ? object : o)) };
  }
  const without = (source, ...keys) => Object.fromEntries(Object.entries(source).filter(([k]) => !keys.includes(k)));

  // New ids look like o12. Numbers still used by a crop entry are skipped as well.
  function nextId(state) {
    const used = [...state.objects.map(o => o.id), ...Object.keys(state.boxes)].map(id => /^o(\d+)$/.exec(id)).filter(Boolean).map(m => Number(m[1]));
    return 'o' + (Math.max(0, ...used) + 1);
  }
  function uniqueName(state, base) {
    const names = new Set(state.objects.map(o => o.name));
    let k = 1;
    while (names.has(`${base} ${k}`)) k++;
    return `${base} ${k}`;
  }

  // Free place for a w x l rectangle as far north in the plot as possible, scanned row by row, so
  // that several calls in turn give a row. Falls back to just north of the plot.
  function freeSpot(state, w, l) { // KARTA:modell-ledig-plats
    const gap = 0.4, axis = axisOf(state), deg = Geo.normDeg(axis) % 90 > 45 ? Geo.normDeg(axis) % 90 - 90 : Geo.normDeg(axis) % 90;
    const spot = (r, u) => { const p = Geo.fromFrame(r, u, deg); return { shape: 'rect', x: tidy(p[0]), y: tidy(p[1]), w, l, rot: tidy(Geo.normDeg(deg)) }; };
    const isFree = c => state.objects.every(o => Geo.distance(c, o) >= gap - 1e-6);
    const b = Geo.boundsOf((state.plot ? state.plot.outline : [[0, 0]]).map(p => Geo.toFrame(p[0], p[1], deg)));
    if (state.plot) {
      for (let u = b.y1 - l / 2 - gap; u >= b.y0 + l / 2; u -= 0.5) {
        for (let r = b.x0 + w / 2 + gap; r <= b.x1 - w / 2; r += 0.2) {
          const c = spot(r, u);
          if (Geo.insidePoly(c, state.plot.outline) && isFree(c)) return c;
        }
      }
    }
    let r = b.x0 + w / 2;
    while (!isFree(spot(r, b.y1 + 1 + l / 2))) r += 0.2;
    return spot(r, b.y1 + 1 + l / 2);
  }

  // ---------- Editing objects ----------

  function addObject(state, type, x, y, props = {}) { // KARTA:modell-lagg-till
    const t = PALETTE[type];
    if (!t || !num(x) || !num(y)) return fail('invalid', 'Objektet kunde inte läggas till.');
    let p = snapPoint(state, x, y);
    const step = Geo.fromFrame((t.w || 2 * t.r) + 0.3, 0, axisOf(state));
    while (state.objects.some(o => Geo.dist([o.x, o.y], p) < 0.3)) p = snapPoint(state, p[0] + step[0], p[1] + step[1]);
    const id = nextId(state);
    const o = { id, type, shape: t.shape, x: p[0], y: p[1] };
    if (t.shape === 'circle') o.r = t.r; else Object.assign(o, { w: t.w, l: t.l, rot: tidy(axisOf(state)) });
    if (t.height) o.height = t.height;
    o.name = uniqueName(state, t.label);
    Object.assign(o, without(props, 'id', 'type'));
    const boxes = isGrowing(type) ? { ...state.boxes, [id]: emptyEntry() } : state.boxes;
    return ok({ ...state, objects: [...state.objects, o], boxes }, 'lade till ' + displayName(o), { id });
  }

  // Free-form object from corners in world metres, for the types that are normally rectangles.
  function addPolygon(state, type, corners) { // KARTA:modell-fri-form
    const t = PALETTE[type];
    if (!t || t.shape !== 'rect' || !Array.isArray(corners) || !corners.every(isPoint)) return fail('invalid', 'Formen kunde inte läggas till.');
    if (corners.length < 3) return fail('invalid', 'Formen behöver minst tre hörn.');
    if (!Geo.isSimple(corners)) return fail('crossing', 'Sidorna får inte korsa varandra.');
    const base = { id: nextId(state), type, shape: 'poly', x: 0, y: 0, rot: tidy(axisOf(state)), name: uniqueName(state, t.label), ...(t.height ? { height: t.height } : {}) };
    const o = withPoints(base, corners.map(p => Geo.toLocal(base, p)));
    const boxes = isGrowing(type) ? { ...state.boxes, [o.id]: emptyEntry() } : state.boxes;
    return ok({ ...state, objects: [...state.objects, o], boxes }, 'ritade ' + displayName(o), { id: o.id });
  }

  // ---------- Paths ----------

  const pathWidth = w => clamp(Math.round(w * 100) / 100, ...PATH_WIDTH);
  const tooShort = () => fail('short', `Linjen måste vara minst ${String(MIN_PATH_LENGTH).replace('.', ',')} m lång.`);
  // Keeps to the highest number of points by dropping those that matter least to the shape.
  function limitPoints(points) {
    for (let tol = 0.01; points.length > MAX_PATH_POINTS; tol *= 1.5) points = Geo.simplify(points, tol);
    return points;
  }

  // Line with a width, from points in world metres, for the types marked `line`.
  function addPath(state, type, line, w) { // KARTA:modell-linje
    const t = PALETTE[type];
    if (!t || !t.line || !Array.isArray(line) || line.length < 2 || !line.every(isPoint)) return fail('invalid', 'Linjen kunde inte läggas till.');
    if (Geo.lineLength(line) < MIN_PATH_LENGTH) return tooShort();
    const base = { id: nextId(state), type, shape: 'path', x: 0, y: 0, rot: tidy(axisOf(state)), w: pathWidth(w > 0 ? w : t.w), name: uniqueName(state, t.label), ...(t.height ? { height: t.height } : {}) };
    const o = withPoints(base, limitPoints(line).map(p => Geo.toLocal(base, p)));
    return ok({ ...state, objects: [...state.objects, o] }, 'ritade ' + displayName(o), { id: o.id });
  }

  // Continues a path from its first point (end 0) or its last (end 1) through new points in world metres.
  function extendPath(state, id, end, line) { // KARTA:modell-forlang
    const o = getObject(state, id);
    if (!o) return missing();
    if (o.shape !== 'path' || !Array.isArray(line) || !line.length || !line.every(isPoint)) return fail('invalid', 'Linjen kunde inte förlängas.');
    const added = line.map(p => Geo.toLocal(o, p)), points = end ? [...o.points, ...added] : [...added.reverse(), ...o.points];
    return ok(replaceObject(state, withPoints(o, limitPoints(points))), 'förlängde ' + displayName(o), { id });
  }

  // "approx" on a growing object is about its place, so placing it by hand settles it. On measured
  // objects such as the house it is about the size as well, and stays.
  function moveObject(state, id, dx, dy) { // KARTA:modell-flytta
    const o = getObject(state, id);
    if (!o) return missing();
    if (!num(dx) || !num(dy)) return fail('invalid', 'Objektet kunde inte flyttas.');
    const label = 'flyttade ' + displayName(o);
    if (!dx && !dy) return ok(state, label);
    const p = snapPoint(state, o.x + dx, o.y + dy);
    return ok(replaceObject(state, { ...(isGrowing(o.type) ? without(o, 'approx') : o), x: p[0], y: p[1] }), label);
  }

  // A path keeps its width: only its centre line is stretched, and not across a straight line.
  function withSize(o, w, l) {
    if (o.shape !== 'poly' && o.shape !== 'path') return { ...o, w, l };
    const s = Geo.size(o);
    if (o.shape === 'path') {
      const k = (want, now) => (now - o.w > 0.01 ? Math.max(want - o.w, 0.1) / (now - o.w) : 1), kw = k(w, s.w), kl = k(l, s.l);
      return { ...o, points: o.points.map(p => [tidy(p[0] * kw), tidy(p[1] * kl)]) };
    }
    return { ...o, points: o.points.map(p => [tidy(p[0] * w / s.w), tidy(p[1] * l / s.l)]) };
  }

  // The corner (sx, sy), each -1 or 1 in the object's own frame, follows the finger while the
  // opposite corner stays put. (dx, dy) is the movement in world metres.
  function resizeObject(state, id, sx, sy, dx, dy) { // KARTA:modell-storlek
    const o = getObject(state, id);
    if (!o) return missing();
    if (o.shape === 'circle' || !num(dx) || !num(dy)) return fail('invalid', 'Storleken kunde inte ändras.');
    const s = Geo.size(o), f = Geo.toFrame(dx, dy, o.rot);
    let w = clamp(snap(s.w + sx * f[0]), MIN_SIZE, MAX_SIZE), l = clamp(snap(s.l + sy * f[1]), MIN_SIZE, MAX_SIZE);
    const next = withSize(o, w, l);
    if (o.shape === 'path') {
      if (Geo.lineLength(next.points) < MIN_PATH_LENGTH) return tooShort();
      ({ w, l } = Geo.size(next));
    }
    const c = Geo.local(o, sx * (w - s.w) / 2, sy * (l - s.l) / 2);
    return ok(replaceObject(state, { ...without(next, 'approx'), x: tidy(c[0]), y: tidy(c[1]) }), 'ändrade storlek på ' + displayName(o));
  }
  function resizeCircle(state, id, dr) {
    const o = getObject(state, id);
    if (!o) return missing();
    if (o.shape !== 'circle' || !num(dr)) return fail('invalid', 'Storleken kunde inte ändras.');
    return ok(replaceObject(state, { ...without(o, 'approx'), r: tidy(clamp(snap(2 * (o.r + dr)), MIN_SIZE, MAX_SIZE) / 2) }), 'ändrade storlek på ' + displayName(o));
  }

  // key: 'w', 'l', 'd' (diameter), 'r' or 'height', in metres with two decimals. A path has no 'l'.
  function setDimension(state, id, key, value) { // KARTA:modell-matt
    const o = getObject(state, id);
    if (!o) return missing();
    const allowed = key === 'height' || (o.shape === 'circle' ? key === 'd' || key === 'r' : key === 'w' || (key === 'l' && o.shape !== 'path'));
    if (!allowed || !num(value) || value <= 0) return fail('invalid', 'Skriv ett mått större än 0.');
    const v = clamp(Math.round(value * 100) / 100, key === 'height' || key === 'r' ? 0.1 : MIN_SIZE, key === 'r' ? MAX_SIZE / 2 : MAX_SIZE);
    let next;
    if (key === 'height') next = { ...o, height: v };
    else if (key === 'd') next = { ...o, r: tidy(v / 2) };
    else if (key === 'r') next = { ...o, r: v };
    else if (o.shape === 'path') next = { ...o, w: pathWidth(value) };
    else { const s = Geo.size(o); next = withSize(o, key === 'w' ? v : s.w, key === 'l' ? v : s.l); }
    return ok(replaceObject(state, without(next, 'approx')), 'ändrade mått på ' + displayName(o));
  }

  // Turns to the next 15 degree step counted from the plot's axis. dir is 1 (clockwise) or -1.
  function rotateObject(state, id, dir) { // KARTA:modell-rotera
    const o = getObject(state, id);
    if (!o) return missing();
    if (o.shape === 'circle') return fail('invalid', 'Ett runt objekt kan inte roteras.');
    const axis = axisOf(state), rel = (o.rot - axis) / 15, r = Math.round(rel);
    const next = Math.abs(rel - r) < 1e-3 ? r + dir : (dir > 0 ? Math.ceil(rel) : Math.floor(rel));
    return ok(replaceObject(state, { ...o, rot: tidy(Geo.normDeg(axis + next * 15)) }), 'roterade ' + displayName(o));
  }

  // The copy lands beside the original and starts without crops.
  function duplicateObject(state, id) { // KARTA:modell-duplicera
    const o = getObject(state, id);
    if (!o) return missing();
    const newId = nextId(state);
    const v = Geo.fromFrame(Geo.size(o).w + 0.4, 0, o.shape === 'circle' ? axisOf(state) : o.rot);
    const copy = { ...without(o, 'approx'), id: newId, name: uniqueName(state, displayName(o).replace(/ \d+$/, '')), x: tidy(o.x + v[0]), y: tidy(o.y + v[1]) };
    const boxes = isGrowing(o.type) ? { ...state.boxes, [newId]: emptyEntry() } : state.boxes;
    return ok({ ...state, objects: [...state.objects, copy], boxes }, 'duplicerade ' + displayName(o), { id: newId });
  }

  function cropDataWarning(state, o, consequence) {
    const e = getEntry(state, o.id), parts = [];
    if (e.active.length) parts.push(e.active.length === 1 ? '1 gröda' : `${e.active.length} grödor`);
    if (e.history.length) parts.push(e.history.length === 1 ? '1 skörd i dagboken' : `${e.history.length} skördar i dagboken`);
    return fail('has-crops', `${displayName(o)} har ${parts.join(' och ')}. ${consequence}`);
  }

  // Removes the crop entry and the ticked-off tasks that belong to the object (keys "group:id:...").
  function dropEntry(state, id) {
    return { ...state, boxes: without(state.boxes, id), done: Object.fromEntries(Object.entries(state.done).filter(([k]) => k.split(':')[1] !== id)) };
  }

  function deleteObject(state, id, { force = false } = {}) { // KARTA:modell-ta-bort
    const o = getObject(state, id);
    if (!o) return missing();
    if (hasCropData(state, id) && !force) return cropDataWarning(state, o, 'De försvinner om du tar bort den.');
    return ok(dropEntry({ ...state, objects: state.objects.filter(q => q.id !== id) }, id), 'tog bort ' + displayName(o));
  }

  function changeType(state, id, type, { force = false } = {}) { // KARTA:modell-byt-typ
    const o = getObject(state, id), t = PALETTE[type];
    if (!o) return missing();
    if (!t) return fail('invalid', 'Okänd typ.');
    const label = 'ändrade typ på ' + displayName(o);
    if (o.type === type) return ok(state, label);
    if (o.shape === 'path' && !t.line) return fail('invalid', 'En ritad linje kan bara vara grus/gång eller häck.');
    if (isGrowing(o.type) && !isGrowing(type) && hasCropData(state, id) && !force) return cropDataWarning(state, o, 'De försvinner om du byter till en typ där inget odlas.');
    let n = { ...without(o, 'species', 'kind'), type };
    if (o.name && o.name.replace(/ \d+$/, '') === PALETTE[o.type].label) n.name = uniqueName(state, t.label);
    if (t.shape === 'circle' && o.shape !== 'circle') {
      const s = Geo.size(o);
      n = { ...without(n, 'w', 'l', 'rot', 'points'), shape: 'circle', r: tidy(Math.max(MIN_SIZE, snap(Math.min(s.w, s.l))) / 2) };
    } else if (t.shape === 'rect' && o.shape === 'circle') {
      n = { ...without(n, 'r'), shape: 'rect', w: tidy(2 * o.r), l: tidy(2 * o.r), rot: tidy(axisOf(state)) };
    }
    n = t.height ? { ...n, height: o.height || t.height } : without(n, 'height');
    const next = replaceObject(state, n);
    if (isGrowing(o.type) && !isGrowing(type)) return ok(dropEntry(next, id), label);
    return ok(isGrowing(type) && !next.boxes[id] ? { ...next, boxes: { ...next.boxes, [id]: emptyEntry() } } : next, label);
  }

  function renameObject(state, id, name) { // KARTA:modell-namn
    const o = getObject(state, id), text = String(name || '').trim();
    if (!o) return missing();
    if (!text) return fail('invalid', 'Skriv ett namn.');
    return ok(replaceObject(state, { ...o, name: text }), 'bytte namn på ' + displayName(o));
  }

  // kind ('frukt' | 'ickefrukt') applies to trees only.
  function setSpecies(state, id, species, kind) {
    const o = getObject(state, id);
    if (!o) return missing();
    if (o.type !== 'trad' && o.type !== 'buske') return fail('invalid', 'Bara träd och buskar har en art.');
    const next = { ...without(o, 'species', 'kind'), ...(species ? { species } : {}), ...(o.type === 'trad' && kind ? { kind } : {}) };
    return ok(replaceObject(state, next), 'ändrade art på ' + displayName(o));
  }

  // ---------- Editing an object's corners ----------

  // Stores new corners or path points given in the object's frame and moves its centre back to their middle.
  function withPoints(o, points) {
    const b = Geo.boundsOf(points), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, c = Geo.local(o, cx, cy);
    return { ...(o.shape === 'path' ? without(o, 'approx') : { ...without(o, 'w', 'l', 'approx'), shape: 'poly' }), x: tidy(c[0]), y: tidy(c[1]), points: points.map(p => [tidy(p[0] - cx), tidy(p[1] - cy)]) };
  }
  // A rectangle's corners in the same order as in Geo.footprint, so indexes match what is drawn.
  function cornersOf(o) {
    if (o.shape === 'poly' || o.shape === 'path') return o.points;
    return o.shape === 'rect' ? Geo.footprint(o).map(p => Geo.toLocal(o, p)) : null;
  }
  function editCorners(state, id, change) {
    const o = getObject(state, id);
    if (!o) return missing();
    const corners = cornersOf(o), points = corners && change(corners, o);
    if (!points) return fail('invalid', o.shape === 'path' ? 'Punkten kunde inte ändras.' : 'Hörnet kunde inte ändras.');
    if (o.shape === 'path') {
      if (Geo.lineLength(points) < MIN_PATH_LENGTH) return tooShort();
      return ok(replaceObject(state, withPoints(o, points)), 'ändrade formen på ' + displayName(o));
    }
    if (!Geo.isSimple(points)) return fail('crossing', 'Sidorna får inte korsa varandra.');
    return ok(replaceObject(state, withPoints(o, points)), 'ändrade formen på ' + displayName(o));
  }

  // These turn a rectangle into a polygon. On a path the corners are the points of its line.
  function moveCorner(state, id, index, dx, dy) { // KARTA:modell-horn
    return editCorners(state, id, (corners, o) => {
      if (!corners[index]) return null;
      const w = Geo.local(o, corners[index][0], corners[index][1]), p = snapPoint(state, w[0] + dx, w[1] + dy);
      return corners.map((c, i) => (i === index ? Geo.toLocal(o, p) : c));
    });
  }
  // New corner in the middle of the side that starts at `index`.
  function addCorner(state, id, index) {
    return editCorners(state, id, (corners, o) => {
      if (!corners[index] || (o.shape === 'path' && (index > corners.length - 2 || corners.length >= MAX_PATH_POINTS))) return null;
      return insertMidpoint(corners, index);
    });
  }
  function removeCorner(state, id, index) {
    return editCorners(state, id, (corners, o) => (corners[index] && corners.length > (o.shape === 'path' ? 2 : 3) ? corners.filter((_, i) => i !== index) : null));
  }
  const insertMidpoint = (points, i) => [...points.slice(0, i + 1), Geo.mid(points[i], points[(i + 1) % points.length]), ...points.slice(i + 1)];

  // ---------- Editing the plot ----------

  const noPlot = () => fail('no-plot', 'Det finns ingen tomt ännu.');

  // Everything moves with the scale. Sizes follow only where they were estimated: a growing box or
  // an object with a typed size keeps its metres. `scale` lets the view keep the same picture.
  function rescalePlot(state, k) { // KARTA:modell-skala
    if (!state.plot) return noPlot();
    if (!num(k) || k < 0.05 || k > 20) return fail('invalid', 'Måttet är inte rimligt.');
    const by = p => [p[0] * k, p[1] * k];
    const plot = { ...state.plot, outline: state.plot.outline.map(by), areaConfirmed: true };
    if (plot.photo) plot.photo = { ...plot.photo, mPerPx: plot.photo.mPerPx * k };
    const objects = state.objects.map(o => {
      const n = { ...o, x: o.x * k, y: o.y * k };
      if (!o.approx || isGrowing(o.type)) return n;
      if (o.shape === 'circle') n.r = o.r * k;
      else if (o.shape === 'poly') n.points = o.points.map(by);
      else if (o.shape === 'path') { n.points = o.points.map(by); n.w = pathWidth(o.w * k); }
      else { n.w = o.w * k; n.l = o.l * k; }
      return n;
    });
    return ok({ ...state, plot, objects }, 'ändrade tomtens mått', { scale: k });
  }
  const setPlotArea = (state, m2) => (state.plot ? rescalePlot(state, m2 > 0 ? Math.sqrt(m2 / plotArea(state.plot)) : NaN) : noPlot());
  const setPlotSide = (state, i, metres) => (state.plot ? rescalePlot(state, metres > 0 && state.plot.outline[i] ? metres / sideLength(state.plot, i) : NaN) : noPlot());

  // The axis follows a four-sided plot. With other corner counts it is left alone, because the axis
  // of an irregular shape could jump while a corner is dragged.
  function editPlotCorners(state, change, roadSide = r => r) {
    if (!state.plot) return noPlot();
    const outline = change(state.plot.outline);
    if (!outline) return fail('invalid', 'Hörnet kunde inte ändras.');
    if (!Geo.isSimple(outline)) return fail('crossing', 'Tomtens sidor får inte korsa varandra.');
    const axisDeg = outline.length === 4 && state.plot.outline.length === 4 ? Geo.longAxisDeg(outline) : state.plot.axisDeg;
    const plot = { ...state.plot, outline, axisDeg };
    if (num(plot.roadSide)) plot.roadSide = roadSide(plot.roadSide);
    return ok({ ...state, plot }, 'ändrade tomtgränsen');
  }
  function movePlotCorner(state, index, dx, dy) { // KARTA:modell-tomthorn
    return editPlotCorners(state, points => {
      if (!points[index]) return null;
      const p = snapPoint(state, points[index][0] + dx, points[index][1] + dy);
      return points.map((q, i) => (i === index ? p : q));
    });
  }
  const addPlotCorner = (state, index) => editPlotCorners(state, points => (points[index] ? insertMidpoint(points, index) : null), r => (r > index ? r + 1 : r));
  // The two sides that met in the corner become one.
  const removePlotCorner = (state, index) => editPlotCorners(state, points => (points[index] && points.length > 3 ? points.filter((_, i) => i !== index) : null),
    r => (r < index ? r : r > 0 ? r - 1 : state.plot.outline.length - 2));

  function setLatitude(state, latitude) {
    if (!state.plot) return noPlot();
    if (!num(latitude) || Math.abs(latitude) > 89) return fail('invalid', 'Latituden ska vara ett tal, till exempel 59,9.');
    return ok({ ...state, plot: { ...state.plot, latitude } }, 'ändrade latituden');
  }

  // ---------- New plots ----------

  // Width runs east-west, length north-south. Corners in order north-east, north-west, south-west,
  // south-east, so that side 2 is the southern one. Null if the sizes are not usable.
  function newRectPlot(width, length, latitude = DEFAULT_LATITUDE) { // KARTA:modell-ny-tomt
    if (![width, length].every(v => num(v) && v >= 1 && v <= 1000) || !num(latitude)) return null;
    const outline = [[width, length], [0, length], [0, 0], [width, 0]];
    return { outline, latitude, axisDeg: Geo.longAxisDeg(outline), areaConfirmed: true };
  }

  const imageToWorld = (t, p) => [(p[0] - t.ox) * t.mPerPx, (t.oy - p[1]) * t.mPerPx];

  // Plot traced from an aerial photo with north up. cornersPx are image pixels (y down). Known size:
  // { areaM2 } or { sideM: [i, metres] }, where side i runs from corner i to the next; latitude is
  // optional. Returns { plot, transform } or null. The transform also lies in plot.photo, where it
  // follows later changes of scale.
  function plotFromPhotoCorners(cornersPx, known, imageW, imageH) { // KARTA:modell-tomt-foto
    if (!Array.isArray(cornersPx) || !cornersPx.every(p => Array.isArray(p) && num(p[0]) && num(p[1])) || !Geo.isSimple(cornersPx)) return null;
    let mPerPx = NaN;
    if (known && known.sideM) {
      const [i, metres] = known.sideM;
      if (cornersPx[i]) mPerPx = metres / Geo.dist(cornersPx[i], cornersPx[(i + 1) % cornersPx.length]);
    } else if (known) mPerPx = Math.sqrt(known.areaM2 / Geo.polyArea(cornersPx));
    if (!num(mPerPx) || mPerPx <= 0) return null;
    const c = Geo.centroid(cornersPx), transform = { w: imageW, h: imageH, mPerPx, ox: c[0], oy: c[1] };
    const outline = cornersPx.map(p => imageToWorld(transform, p).map(tidy));
    const latitude = num(known.latitude) ? known.latitude : DEFAULT_LATITUDE;
    return { plot: { outline, latitude, axisDeg: Geo.longAxisDeg(outline), areaConfirmed: true, photo: transform }, transform };
  }

  // Moves a plot and its photo so that the plot's centre lies at `point`. A new plot has an origin of
  // its own; this puts it over the objects that are already there.
  function centrePlot(plot, point) {
    const c = Geo.centroid(plot.outline), dx = point[0] - c[0], dy = point[1] - c[1], f = plot.photo;
    const moved = { ...plot, outline: plot.outline.map(p => [tidy(p[0] + dx), tidy(p[1] + dy)]) };
    if (f) moved.photo = { ...f, ox: f.ox - dx / f.mPerPx, oy: f.oy + dy / f.mPerPx };
    return moved;
  }

  // Puts in a new plot and keeps the objects where they are.
  function setPlot(state, plot) {
    if (!validPlot(plot)) return fail('invalid', 'Tomtens mått kunde inte användas.');
    return ok({ ...state, plot }, 'ändrade tomten');
  }

  // Replaces the plot and everything that is not grown in. Existing growing objects keep id, type,
  // name, crops and history and take over the template's box places (position and size): first the
  // place with the same name, then the places left over in the order the objects were created. Extra
  // objects keep their size and stand in a row at the north end; missing ones are created empty.
  // With { dryRun: true } nothing but the summary is returned.
  function applyPlotTemplate(state, template, { dryRun = false } = {}) { // KARTA:modell-mall
    if (!template || !validPlot(template.plot) || !Array.isArray(template.objects) || !template.objects.every(o => validObject({ id: 'x', ...o }))) {
      return fail('invalid', 'Tomtmallen kunde inte läsas.');
    }
    const existing = state.objects.filter(o => isGrowing(o.type));
    const slots = template.objects.filter(o => isGrowing(o.type));
    const geometry = o => Object.fromEntries(['shape', 'x', 'y', 'w', 'l', 'rot', 'r', 'points', 'approx'].filter(k => o[k] !== undefined).map(k => [k, o[k]]));
    const sameName = (a, b) => displayName(a).trim().toLowerCase() === displayName(b).trim().toLowerCase();
    const slotOf = new Map(), left = new Set(slots);
    const pair = (o, slot) => { if (slot) { slotOf.set(o, slot); left.delete(slot); } };
    existing.forEach(o => pair(o, [...left].find(slot => sameName(o, slot))));
    existing.filter(o => !slotOf.has(o)).forEach(o => pair(o, [...left][0]));
    const paired = existing.filter(o => slotOf.has(o));
    const kept = paired.map(o => ({ ...without(o, 'shape', 'x', 'y', 'w', 'l', 'rot', 'r', 'points', 'approx'), ...geometry(slotOf.get(o)) }));

    // Existing ids stay reserved, also those of removed objects.
    let next = { ...state, plot: template.plot, objects: kept, boxes: { ...state.boxes } };
    let number = Number(nextId(state).slice(1));
    const add = o => { next.objects = [...next.objects, o]; };
    const createdNames = [], addedNames = [];
    left.forEach(slot => {
      const wanted = displayName(slot), others = [...next.objects, ...existing];
      const name = others.some(o => o.name === wanted) ? uniqueName({ objects: [...others, ...slots] }, wanted.replace(/ \d+$/, '')) : wanted;
      const o = { ...slot, id: 'o' + number++, name };
      add(o);
      next.boxes[o.id] = emptyEntry();
      createdNames.push(o.name);
    });
    template.objects.filter(o => !isGrowing(o.type)).forEach(o => { add({ ...withinLimits(o), id: 'o' + number++ }); addedNames.push(displayName(o)); });
    const extra = existing.filter(o => !slotOf.has(o));
    extra.forEach(o => {
      const s = Geo.size(o), spot = freeSpot(next, s.w, s.l);
      add({ ...o, x: spot.x, y: spot.y, ...(o.shape === 'circle' ? {} : { rot: spot.rot }), approx: true });
    });

    const removed = state.objects.filter(o => !isGrowing(o.type));
    const count = key => existing.reduce((n, o) => n + getEntry(state, o.id)[key].length, 0);
    const summary = {
      plotName: template.name || '', areaM2: Math.round(plotArea(template.plot)),
      kept: kept.map((o, i) => ({ id: o.id, name: displayName(o), slot: displayName(slotOf.get(paired[i])) })),
      extra: extra.map(o => ({ id: o.id, name: displayName(o) })),
      created: createdNames, added: addedNames,
      removed: removed.map(o => ({ id: o.id, name: displayName(o), type: o.type })),
      activeCrops: count('active'), historyEntries: count('history')
    };
    summary.text = templateSummaryText(summary);
    return dryRun ? { ok: true, summary } : ok(next, 'hämtade tomtmallen', { summary });
  }

  function templateSummaryText(s) {
    const n = (k, one, many) => (k === 1 ? `1 ${one}` : `${k} ${many}`);
    const parts = [`Tomten blir ${String(s.areaM2).replace(/\B(?=(\d{3})+$)/g, '\u00a0')} m².`];
    const boxes = s.kept.length + s.extra.length;
    if (boxes) parts.push(`${n(boxes, 'befintlig odling', 'befintliga odlingar')} behålls med ${n(s.activeCrops, 'gröda', 'grödor')} och ${n(s.historyEntries, 'skörd i dagboken', 'skördar i dagboken')}, men flyttas till nya platser.`);
    if (s.extra.length) parts.push(`${s.extra.map(o => o.name).join(', ')} får inte plats i mallen och ställs längst i norr.`);
    if (s.created.length) parts.push(`${n(s.created.length, 'ny tom låda', 'nya tomma lådor')} läggs till.`);
    if (s.removed.length) parts.push(`${n(s.removed.length, 'annat objekt', 'andra objekt')} på den nuvarande kartan ersätts.`);
    return parts.join(' ');
  }

  // ---------- Crops, diary and ticked-off tasks ----------

  function editEntry(state, id, label, change) {
    const o = getObject(state, id);
    if (!o || !isGrowing(o.type)) return missing();
    const entry = change(getEntry(state, id), o);
    if (!entry) return fail('invalid', 'Grödan kunde inte ändras.');
    if (entry.active.length > MAX_CROPS_PER_BOX && entry.active.length > getEntry(state, id).active.length) return fail('full', `Det får plats högst ${MAX_CROPS_PER_BOX} grödor.`);
    return ok({ ...state, boxes: { ...state.boxes, [id]: entry } }, `${label} ${displayName(o)}`);
  }
  const addCrop = (state, id, cropId, plantedDate) => // KARTA:modell-grodor
    editEntry(state, id, 'lade till en gröda i', e => (cropId ? { ...e, active: [...e.active, { cropId, plantedDate: plantedDate || null }] } : null));
  const updateCrop = (state, id, index, changes) =>
    editEntry(state, id, 'ändrade en gröda i', e => (e.active[index] ? { ...e, active: e.active.map((a, i) => (i === index ? { ...a, ...changes } : a)) } : null));
  const removeCrop = (state, id, index) =>
    editEntry(state, id, 'tog bort en gröda i', e => (e.active[index] ? { ...e, active: e.active.filter((_, i) => i !== index) } : null));

  // Moves the crop from the box to the diary.
  const harvestCrop = (state, id, index, harvestedDate, note = '') => // KARTA:modell-skord
    editEntry(state, id, 'skördade i', e => {
      const a = e.active[index];
      return a ? { ...e, active: e.active.filter((_, i) => i !== index), history: [...e.history, { ...a, harvestedDate, note }] } : null;
    });
  const setHistoryNote = (state, id, index, note) =>
    editEntry(state, id, 'ändrade en anteckning för', e => (e.history[index] ? { ...e, history: e.history.map((h, i) => (i === index ? { ...h, note } : h)) } : null));

  // dateStr ticks the task off, null brings it back.
  function setDone(state, taskKey, dateStr) { // KARTA:modell-klart
    const done = without(state.done, taskKey);
    if (dateStr) done[taskKey] = dateStr;
    return ok({ ...state, done }, dateStr ? 'bockade av en uppgift' : 'tog tillbaka en uppgift');
  }

  // ---------- Reading saved data ----------

  const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const isPoint = p => Array.isArray(p) && num(p[0]) && num(p[1]);
  const validPlot = p => isRecord(p) && Array.isArray(p.outline) && p.outline.length >= 3 && p.outline.every(isPoint) && num(p.latitude) && num(p.axisDeg);

  function validObject(o) {
    if (!isRecord(o) || typeof o.id !== 'string' || !PALETTE[o.type] || !num(o.x) || !num(o.y)) return false;
    if (o.shape === 'circle') return o.r > 0;
    if (!num(o.rot)) return false;
    if (o.shape === 'path') return !!PALETTE[o.type].line && o.w > 0 && num(o.w) && Array.isArray(o.points) && o.points.length >= 2 && o.points.every(isPoint) && Geo.lineLength(o.points) > 0.01;
    return o.shape === 'poly' ? Array.isArray(o.points) && o.points.length >= 3 && o.points.every(isPoint) : o.shape === 'rect' && o.w > 0 && o.l > 0;
  }

  // Brings a readable path from a file within the limits. Everything else is left as it is.
  function withinLimits(o) {
    if (o.shape !== 'path' || (o.w === clamp(o.w, ...PATH_WIDTH) && o.points.length <= MAX_PATH_POINTS)) return o;
    return { ...o, w: clamp(o.w, ...PATH_WIDTH), points: limitPoints(o.points) };
  }

  // Makes objects and boxes agree without losing crops: every growing object gets an entry, an empty
  // entry without a growing object is dropped, and one with crops or history gets a new box. `places`
  // may say where the object that used to own the entry stood.
  function reconcile(state, places = {}) { // KARTA:modell-radda-lador
    const boxes = {};
    let next = { ...state };
    Object.entries(state.boxes).forEach(([id, e]) => {
      if (isRecord(e)) boxes[id] = Array.isArray(e.active) && Array.isArray(e.history) ? e : { ...e, active: Array.isArray(e.active) ? e.active : [], history: Array.isArray(e.history) ? e.history : [] };
    });
    next.boxes = boxes;
    Object.keys(boxes).forEach(id => {
      const owner = getObject(next, id);
      if (owner && isGrowing(owner.type)) return;
      if (!hasCropData(next, id)) { next.boxes = without(next.boxes, id); return; }
      const t = PALETTE.box, at = owner ? [owner.x, owner.y] : places[id];
      const spot = at ? { shape: 'rect', x: at[0], y: at[1], w: t.w, l: t.l, rot: tidy(axisOf(next)) } : freeSpot(next, t.w, t.l);
      // The entry is keyed by id, so the box gets the id and the other object a new one.
      if (owner) next = { ...next, objects: next.objects.map(o => (o === owner ? { ...o, id: nextId(next) } : o)) };
      next = { ...next, objects: [...next.objects, { id, type: 'box', ...spot, name: uniqueName(next, 'Återställd låda'), approx: true }] };
    });
    next.objects.filter(o => isGrowing(o.type) && !next.boxes[o.id]).forEach(o => { next.boxes = { ...next.boxes, [o.id]: emptyEntry() }; });
    return next;
  }

  // Version 3 data from a file or from storage. Objects that cannot be read are left out, but never
  // their crops. Null if it is not version 3 data at all.
  function normalize(raw) { // KARTA:modell-lasning
    if (!isRecord(raw) || raw.version !== 3 || !Array.isArray(raw.objects) || !isRecord(raw.boxes)) return null;
    const seen = new Set();
    const objects = raw.objects.filter(o => validObject(o) && !seen.has(o.id) && seen.add(o.id)).map(withinLimits);
    return reconcile({ ...raw, plot: validPlot(raw.plot) ? raw.plot : null, objects, done: isRecord(raw.done) ? raw.done : {} });
  }

  // ---------- Migration from the 1 m grid (version 2) ----------
  // Cells are 1-indexed, x eastward and y northward: cell (x, y) covers [x-1, x] by [y-1, y].

  const isV2 = d => isRecord(d) && d.version === undefined && d.plot !== undefined && Array.isArray(d.objects) && isRecord(d.boxes)
    && (d.plot === null || (isRecord(d.plot) && Number(d.plot.width) > 0 && Number(d.plot.height) > 0));

  function isConnected(cells) {
    const left = new Set(cells.map(String)), queue = [cells[0]];
    left.delete(String(cells[0]));
    while (queue.length) {
      const [x, y] = queue.pop();
      [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].forEach(c => { if (left.delete(String(c))) queue.push(c); });
    }
    return left.size === 0;
  }

  // Outer outline of a connected set of cells, counterclockwise. Follows the cells' edges with the
  // area on the left and turns left where two cells meet only at a corner.
  function cellsOutline(cells) { // KARTA:modell-rutkontur
    const set = new Set(cells.map(String)), has = (x, y) => set.has(`${x},${y}`), from = new Map();
    const add = (a, b) => { const k = String(a); from.set(k, [...(from.get(k) || []), b]); };
    cells.forEach(([x, y]) => {
      if (!has(x, y - 1)) add([x - 1, y - 1], [x, y - 1]);
      if (!has(x + 1, y)) add([x, y - 1], [x, y]);
      if (!has(x, y + 1)) add([x, y], [x - 1, y]);
      if (!has(x - 1, y)) add([x - 1, y], [x - 1, y - 1]);
    });
    const loops = [];
    while (from.size) {
      // A corner passed only once is a safe place to start and to recognise when the loop closes.
      const keys = [...from.keys()], start = (keys.find(k => from.get(k).length === 1) || keys[0]).split(',').map(Number), loop = [];
      let p = start, dir = null;
      do {
        const k = String(p), outs = from.get(k);
        const turn = q => (dir ? dir[0] * (q[1] - p[1]) - dir[1] * (q[0] - p[0]) : 0); // 1 = left
        const q = outs.reduce((a, b) => (turn(b) > turn(a) ? b : a));
        if (outs.length > 1) from.set(k, outs.filter(o => o !== q)); else from.delete(k);
        const d = [q[0] - p[0], q[1] - p[1]];
        if (!dir || d[0] !== dir[0] || d[1] !== dir[1]) loop.push(p);
        p = q; dir = d;
      } while (from.has(String(p)) && !(p[0] === start[0] && p[1] === start[1]));
      loops.push(loop.filter((c, i) => { // drops the start point if it lies on a straight side
        const a = loop[(i + loop.length - 1) % loop.length], b = loop[(i + 1) % loop.length];
        return (c[0] - a[0]) * (b[1] - c[1]) !== (c[1] - a[1]) * (b[0] - c[0]);
      }));
    }
    return loops.reduce((a, b) => (Geo.signedArea(b) > Geo.signedArea(a) ? b : a));
  }

  function shapeFromCells(type, rawCells) { // KARTA:modell-rutor-till-form
    const cells = [...new Set(rawCells.map(c => `${c[0]},${c[1]}`))].map(k => k.split(',').map(Number));
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]), n = cells.length;
    const connected = isConnected(cells);
    if (type === 'trad' || type === 'buske') {
      const mean = v => v.reduce((a, b) => a + b, 0) / n - 0.5;
      return { shape: 'circle', x: tidy(mean(xs)), y: tidy(mean(ys)), r: tidy(Math.sqrt(n / Math.PI)), ...(connected ? {} : { approx: true }) };
    }
    const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs), y0 = Math.min(...ys) - 1, y1 = Math.max(...ys);
    const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, rect = { shape: 'rect', ...c, w: x1 - x0, l: y1 - y0, rot: 0 };
    if (n === rect.w * rect.l) return rect;
    if (!connected) return { ...rect, approx: true };
    const points = cellsOutline(cells);
    // A hole in the middle cannot be kept in one outline.
    const exact = Math.abs(Geo.signedArea(points) - n) < 1e-6;
    return { shape: 'poly', ...c, rot: 0, points: points.map(p => [p[0] - c.x, p[1] - c.y]), ...(exact ? {} : { approx: true }) };
  }

  // Null if the data is not version 2.
  function migrateV2(old) { // KARTA:modell-migrering
    if (!isV2(old)) return null;
    const plot = old.plot ? newRectPlot(Number(old.plot.width), Number(old.plot.height), num(Number(old.plot.latitude ?? NaN)) ? Number(old.plot.latitude) : DEFAULT_LATITUDE) : null;
    const state = { ...emptyState(), plot, boxes: old.boxes }, places = {}, seen = new Set();
    old.objects.forEach(o => {
      if (!isRecord(o) || typeof o.id !== 'string' || seen.has(o.id)) return;
      const cells = (Array.isArray(o.cells) ? o.cells : []).filter(c => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]));
      if (!cells.length) return;
      const shape = shapeFromCells(o.type, cells);
      places[o.id] = [shape.x, shape.y];
      if (!PALETTE[o.type]) return; // lawn is the background now
      seen.add(o.id);
      const props = Object.fromEntries(['name', 'height', 'kind', 'species'].filter(k => o[k] !== undefined).map(k => [k, o[k]]));
      state.objects.push({ id: o.id, type: o.type, ...shape, ...props });
    });
    return reconcile(state, places);
  }

  // ---------- Storage and backup ----------

  function readJson(storage, key) {
    try { return JSON.parse(storage.getItem(key)); } catch (e) { return undefined; }
  }

  function save(storage, state) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  // Version 3 if there is any, otherwise version 2 converted and saved as version 3. The old key is
  // never changed. Unreadable version 3 data is put aside under its own key before it is replaced.
  function load(storage) { // KARTA:modell-ladda
    const state = normalize(readJson(storage, STORAGE_KEY));
    if (state) return state;
    const migrated = migrateV2(readJson(storage, OLD_STORAGE_KEY));
    try {
      const broken = storage.getItem(STORAGE_KEY);
      if (broken) storage.setItem(BROKEN_STORAGE_KEY, broken);
    } catch (e) { return migrated || emptyState(); }
    if (migrated) save(storage, migrated);
    return migrated || emptyState();
  }

  const exportBackup = state => JSON.stringify(state, null, 2); // KARTA:modell-sakerhetskopia

  // { ok, state, fromVersion } or { ok: false, message }.
  function importBackup(text) {
    const bad = fail('invalid', 'Filen kunde inte läsas. Är det en säkerhetskopia från Odlingsappen?');
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return bad; }
    if (isRecord(raw) && raw.version > 3) return fail('newer', 'Säkerhetskopian kommer från en nyare version av appen. Uppdatera appen och försök igen.');
    if (isRecord(raw) && raw.version === 3 && raw.plot !== null && !validPlot(raw.plot)) return bad;
    const state = normalize(raw) || migrateV2(raw);
    return state ? ok(state, 'läste in säkerhetskopian', { fromVersion: raw.version === 3 ? 3 : 2 }) : bad;
  }

  // Current state with undo. Every lasting change goes through commit, so that undo always takes
  // back the latest one. Within one key (a stepper button), changes less than 900 ms apart count as
  // one step; `now` is a time in milliseconds.
  function createStore(storage) { // KARTA:modell-lager
    let state = load(storage), committed = state, undoStack = [], last = { key: '', at: -Infinity };
    const listeners = new Set();
    const tell = () => listeners.forEach(fn => fn(state));
    return {
      get state() { return state; },
      get canUndo() { return undoStack.length > 0; },
      get undoLabel() { return undoStack.length ? undoStack[undoStack.length - 1].label : ''; },
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      // Shows a result without saving it. preview(null) goes back to the saved state.
      preview(result) {
        if (result && !result.ok) return result;
        state = result ? result.state : committed;
        tell();
        return result;
      },
      // Saves an edit's result. Adds `saved` (false if the device refused to store it).
      commit(result, { key = '', now = 0 } = {}) {
        if (!result.ok || !result.state) {
          state = committed;
          tell();
          return result;
        }
        let saved = true;
        if (JSON.stringify(result.state) !== JSON.stringify(committed)) {
          const sameStep = key && key === last.key && now - last.at < 900 && undoStack.length;
          if (sameStep) undoStack[undoStack.length - 1].scale *= result.scale || 1;
          else undoStack = [...undoStack, { state: committed, label: result.label, scale: result.scale || 1 }].slice(-MAX_UNDO);
          last = { key, at: now };
          committed = result.state;
          saved = save(storage, committed);
        }
        state = committed;
        tell();
        return { ...result, saved };
      },
      // { ok, label, scale } where scale is how much the plot's lengths changed by undoing.
      undo() {
        const step = undoStack[undoStack.length - 1];
        if (!step) return fail('empty', 'Det finns inget att ångra.');
        undoStack = undoStack.slice(0, -1);
        last = { key: '', at: -Infinity };
        state = committed = step.state;
        const saved = save(storage, committed);
        tell();
        return { ok: true, state, label: step.label, scale: 1 / step.scale, saved };
      },
      // Reads storage again, for example after a change in another tab. Clears undo if it differed.
      reload() {
        const fresh = load(storage);
        if (JSON.stringify(fresh) === JSON.stringify(committed)) return false;
        state = committed = fresh;
        undoStack = [];
        tell();
        return true;
      }
    };
  }

  return {
    STORAGE_KEY, OLD_STORAGE_KEY, BROKEN_STORAGE_KEY, DEFAULT_LATITUDE, MAX_CROPS_PER_BOX, PATH_WIDTH, MAX_PATH_POINTS, PALETTE, DRAW_ORDER,
    isGrowing, emptyState, getObject, getEntry, hasCropData, displayName, speciesName, plotArea, sideLength, hitTest, snapPoint, freeSpot,
    addObject, addPolygon, addPath, extendPath, moveObject, resizeObject, resizeCircle, setDimension, rotateObject, duplicateObject, deleteObject, changeType, renameObject, setSpecies,
    moveCorner, addCorner, removeCorner,
    rescalePlot, setPlotArea, setPlotSide, movePlotCorner, addPlotCorner, removePlotCorner, setLatitude,
    newRectPlot, imageToWorld, plotFromPhotoCorners, centrePlot, setPlot, applyPlotTemplate,
    addCrop, updateCrop, removeCrop, harvestCrop, setHistoryNote, setDone,
    normalize, migrateV2, cellsOutline, load, save, exportBackup, importBackup, createStore
  };
})();
