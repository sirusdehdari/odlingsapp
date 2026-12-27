/* The plot map (B13, B14, B18). Needs css/map.css, css/sheet.css, Geo, Model, Sun, Sheet and js/boxes.js.
   Demo and self-test in prototyp/karta-demo.html.

   const map = PlotMap.mount(container, {
     store,                               // Model.createStore(storage)
     today: () => new Date(),
     statusFor(object),                   // { key, label } for growing objects; keys as in STATUS below. Optional
     renderGrowing(bodyEl, objectId, api),// fills the top of the sheet of a growing object. Optional
                                          // api: refresh(), close(). Called again by itself when the object, its
                                          // crops or the ticked-off tasks have changed in the store
     bottomOffset,                        // px kept free below the map's sheets, for the tab bar
     onSelect(objectId | null),           // optional
     storage,                             // where the view and the layers are remembered; default localStorage
     photoDb,                             // name of the IndexedDB database for the aerial photo
     instant                              // true: no animations or delays, for tests
   });
   map.select(id)  map.deselect()  map.fit()  map.setLayer(name, on)  map.refresh()  map.openSetup()  map.destroy()
   Layers: north, grid, measures, photo, sun.

   The container fills the area between header and tab bar. It gets position: relative if it has none. Call
   destroy() or deselect() when the container is hidden, because the sheets lie outside it.

   World coordinates are metres, x east and y north. `view` says which world point is in the middle of the map
   (cx, cy), the zoom in px per metre (z) and which bearing points up (rot). While a plot is traced from a photo
   the world is the photo itself: 1 px is one unit and y is negative downwards. */

const PlotMap = (() => { // KARTA:karta
  const SITE_ROOT = new URL('../', document.currentScript.src).href;
  const { clamp, dist, mid, toFrame, fromFrame, RAD } = Geo;
  const { PALETTE } = Model;
  const PREFS_KEY = 'odling_karta_v1', PHOTO_DB = 'odling_karta';
  const TAP_PX = 8, DOUBLE_MS = 320, EDGE_PX = 44, EDGE_SPEED = 0.45; // px per ms at the very edge
  const GRAB_PX = 24, STROKE_PX = 2, STROKE_M = 0.05; // drawn lines: reach of an end, and how closely the finger is followed
  const MIN_HALF = 30; // px: keeps the corner handles of a small object apart and leaves room to grab its middle
  const MAX_ZOOM = 120, MAX_PHOTO_SIDE = 1600, MAX_PHOTO_BYTES = 50e6;
  const BRUSH_HINT = 'Dra med fingret för att rita linjen.';
  const NOT_SAVED = 'Ändringen kunde inte sparas på enheten. Den försvinner när appen stängs.';
  const STATUS = { ledig: 'Ledig', vaxer: 'Växer', skorda: 'Skörda', sen: 'Försenad', vilar: 'Vilar' };
  const SUN_COLOR = { sol: [255, 205, 70, 64], skugga: [38, 48, 88, 120], natt: [20, 26, 56, 150] };
  const SUN_LABEL = { sol: 'Sol', skugga: 'Skugga', natt: 'Natt eller mycket låg sol' };
  const FREE_FORM = { byggnad: 'Byggnad', altan: 'Altan', grusgang: 'Grus', badd: 'Bädd' };
  const COMPASS = ['Norra', 'Nordöstra', 'Östra', 'Sydöstra', 'Södra', 'Sydvästra', 'Västra', 'Nordvästra'];

  // ---------- Small helpers ----------

  const PATHS = {
    undo: '<path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/>', layers: '<path d="m12 3 9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    left: '<path d="M4 4v5h5M4.500 9a8 8 0 1 1-.5 5"/>', right: '<path d="M20 4v5h-5M19.500 9a8 8 0 1 0 .5 5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    down: '<path d="M5 9l7 7 7-7"/>', next: '<path d="M9 5l7 7-7 7"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    rect: '<rect x="4" y="6" width="16" height="12"/><path d="M4 3h16M1 6v12"/>', photo: '<path d="M4 6h16v13H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="15.500" cy="9.500" r="1"/>', cloud: '<path d="M7 18a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500 1.500A3.300 3.300 0 0 1 17 18M12 11v9M9 17l3 3 3-3"/>',
    shape: '<path d="M5 8l7-4 7 6-3 9H7z"/>', brush: '<path d="M4 20c0-5 3-7 7-7s6-2 6-6M17 7V3M17 7l3 3M17 7l-3 3"/>', points: '<path d="M6 18 10 8l8 6"/><circle cx="5" cy="19" r="2"/><circle cx="10" cy="7" r="2"/><circle cx="19" cy="15" r="2"/>'
  };
  const icon = k => `<svg class="map-icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[k]}</svg>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fragment = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const fmt = (v, digits) => (Math.round(v * 100) / 100).toLocaleString('sv-SE', { maximumFractionDigits: digits });
  const n1 = v => fmt(v, 1), n2 = v => fmt(v, 2), m2 = v => Math.round(v).toLocaleString('sv-SE') + ' m²';
  const parseNum = s => parseFloat(String(s).replace(/[\s\u00a0]/g, '').replace(',', '.'));
  const pointList = pts => pts.map(p => p[0].toFixed(3) + ',' + p[1].toFixed(3)).join(' ');
  const pad2 = n => String(n).padStart(2, '0');
  const dateText = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const hourText = h => `${Math.floor(h)}.${h % 1 ? '30' : '00'}`;

  // Updates elements in place. Replacing them would swallow a tap on a button that also ends typing in a field.
  function morph(a, b) {
    if (a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
    if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
    [...a.attributes].forEach(q => { if (!b.hasAttribute(q.name)) a.removeAttribute(q.name); });
    [...b.attributes].forEach(q => { if (a.getAttribute(q.name) !== q.value) a.setAttribute(q.name, q.value); });
    const have = [...a.childNodes], want = [...b.childNodes];
    want.forEach((n, i) => { if (have[i]) morph(have[i], n); else a.appendChild(n); });
    have.slice(want.length).forEach(n => n.remove());
    if (a.matches('input, select') && a !== document.activeElement && a.value !== b.value) a.value = b.value;
  }

  // The part of segment a-b inside a rectangle, or null.
  function clipSegment(a, b, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
      if (p === 0) { if (q < 0) return null; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
    }
    return t0 < t1 ? [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]] : null;
  }
  function frameBox(points, rot) {
    const b = Geo.boundsOf(points.map(p => toFrame(p[0], p[1], rot)));
    return { r0: b.x0, r1: b.x1, u0: b.y0, u1: b.y1 };
  }
  // Unit vector out of the plot from side i.
  function outward(outline, i) {
    const a = outline[i], b = outline[(i + 1) % outline.length], len = dist(a, b) || 1;
    const n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    return Geo.signedArea(outline) > 0 ? n : [-n[0], -n[1]];
  }
  function sideName(plot, i) {
    if (plot.roadSide === i) return 'Mot vägen';
    return COMPASS[Math.round(Geo.bearing([0, 0], outward(plot.outline, i)) / 45) % 8] + ' sidan';
  }

  // ---------- Aerial photo: the picture stays on this device (B16) ----------
  // Each picture is stored under the place it belongs to, so undoing a change of plot finds the old one again.

  const photoKey = f => [f.w, f.h, Math.round(f.ox * 10), Math.round(f.oy * 10)].join('_');
  function photoStore(dbName, write, run) { // KARTA:karta-foto
    return new Promise(resolve => {
      const failed = () => resolve({ ok: false });
      try {
        const r = indexedDB.open(dbName, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('foto');
        r.onerror = r.onblocked = failed;
        r.onsuccess = () => {
          const db = r.result;
          try {
            const t = db.transaction('foto', write ? 'readwrite' : 'readonly'), q = run(t.objectStore('foto'));
            t.oncomplete = () => { db.close(); resolve({ ok: true, value: q.result }); };
            t.onerror = t.onabort = () => { db.close(); failed(); };
          } catch (e) { db.close(); failed(); }
        };
      } catch (e) { failed(); }
    });
  }
  const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  // Scaled down, because a full-size phone photo would make panning slow. Throws an Error with a text for the user.
  async function readPhoto(file) {
    if (file.size > MAX_PHOTO_BYTES) throw new Error('Bilden är för stor. Välj en som är mindre än 50 MB.');
    const src = URL.createObjectURL(file);
    try {
      const i = await loadImage(src), k = Math.min(1, MAX_PHOTO_SIDE / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
      c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.9);
      if (url.length < 100) throw new Error('empty');
      return { url, w: c.width, h: c.height };
    } catch (e) { throw new Error('Bilden gick inte att läsa. Prova en annan.'); } finally { URL.revokeObjectURL(src); }
  }

  let serial = 0, tidied = false;

  function mount(container, options) {
    const { store } = options, uid = ++serial;
    const still = !!options.instant || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const photoDb = options.photoDb || PHOTO_DB;
    const signal = new AbortController(), listen = (target, types, fn, opt) => types.split(' ').forEach(t => target.addEventListener(t, fn, { signal: signal.signal, ...opt }));
    let prefStorage = options.storage;
    if (!prefStorage) { try { prefStorage = window.localStorage; } catch (e) { prefStorage = null; } }

    const root = fragment(`<div class="map-root" aria-label="Karta över tomten">
      <svg class="map-svg" aria-hidden="true"><defs><clipPath id="map-clip-${uid}"><polygon/></clipPath></defs><g data-map="world"></g><g data-map="over"></g></svg>
      <div class="map-scale map-float" data-map="scale"><span></span><i></i></div>
      <div class="map-tools map-float"><button type="button" data-map-a="undo">${icon('undo')}Ångra</button><button type="button" data-map-a="layers">${icon('layers')}Lager</button><button type="button" data-map-a="menu">${icon('menu')}Meny</button></div>
      <button type="button" class="map-sunchip" data-map-a="layers" hidden></button>
      <button type="button" class="map-compass" data-map-a="north" aria-label="Växla mellan norr upp och tomten upprätt"><svg viewBox="0 0 48 48" aria-hidden="true"><g><path d="M24 14.500l5.500 11.500H18.500z" fill="#C4491F"/><path d="M24 39l-5.500-13h11z" fill="#B9B1A4"/><text x="24" y="9.500" text-anchor="middle" dominant-baseline="central" font-size="11.500" font-weight="600" fill="#3B2F1E" font-family="Inter,sans-serif">N</text></g></svg></button>
      <div class="map-zoom map-float"><button type="button" data-map-a="zoomin" aria-label="Zooma in">${icon('plus')}</button><button type="button" data-map-a="zoomout" aria-label="Zooma ut">${icon('minus')}</button><button type="button" data-map-a="fit" aria-label="Visa hela tomten">${icon('fit')}</button></div>
      <button type="button" class="map-add" data-map-a="add">${icon('plus')}Lägg till</button>
      <div class="map-setup" hidden></div>
      <input type="file" accept="image/*" hidden tabindex="-1" aria-hidden="true">
    </div>`);
    const $ = q => root.querySelector(q), svg = $('.map-svg'), world = $('[data-map=world]'), over = $('[data-map=over]'), scaleBar = $('[data-map=scale]'), clip = $('clipPath polygon'), setupEl = $('.map-setup'), fileInput = $('input[type=file]');
    const toastEl = fragment('<div class="map-toast" role="status"></div>');
    const madeRelative = getComputedStyle(container).position === 'static';
    if (madeRelative) container.style.position = 'relative';
    container.appendChild(root); document.body.appendChild(toastEl);

    // ---------- State of the view ----------

    let W = 0, H = 0, view = { cx: 0, cy: 0, z: 10, rot: 0 }, needsFit = true, whenSized = null;
    const layers = { north: false, grid: false, measures: true, photo: false, sun: false, opacity: 0.8 };
    let sel = null;            // id of the selected object
    let corners = null;        // corner editing: { id } where id is null for the plot, and pick = chosen corner
    let brush = null;          // drawing lines with a finger: { type, w, id, start } where id is the one path to continue, if any, and start the state when it began
    let draw = null;           // free-form drawing: { type, points } or tracing: { trace: photo, points, known, side }
    let panel = null, modal = null, placeOpen = false, sizeSide = 0, sunDate = dateText(options.today()), sunHour = 13;
    let photo = null;          // { key, url, fits }
    let g = null, lastTap = null, sheetTimer = 0, syncTimer = 0, cover = 0, dodging = false, own = false, destroyed = false;
    let lastOutline = null;
    const pointers = new Map(), photos = new Map();

    const S = () => store.state;
    const plot = () => S().plot;
    const selected = () => (sel ? Model.getObject(S(), sel) : null);
    const tracing = () => !!(draw && draw.trace);
    const mode = () => (draw ? (panel && panel.kind === 'tracesize' ? 'fixed' : 'draw') : brush ? 'brush' : corners ? 'corners' : 'select');
    const setSel = id => { if (id === sel) return; sel = id; if (options.onSelect) options.onSelect(id); };

    const plotMark = () => JSON.stringify(plot() && plot().outline.map(p => p.map(Math.round)));
    let prefTimer = 0;
    function savePrefs() {
      clearTimeout(prefTimer); prefTimer = 0;
      if (tracing()) return; // the view belongs to the photo then
      const { sun, ...kept } = layers; // a dark map the next day would puzzle more than it helps
      try { prefStorage.setItem(PREFS_KEY, JSON.stringify({ layers: kept, view, plot: plotMark() })); } catch (e) { /* only the view is lost; failing to save data is reported in apply */ }
    }
    const savePrefsSoon = () => { clearTimeout(prefTimer); prefTimer = setTimeout(savePrefs, 400); };
    function loadPrefs() {
      let d = null;
      try { d = JSON.parse(prefStorage.getItem(PREFS_KEY)); } catch (e) { /* unreadable: start from the whole plot */ }
      if (!d || !d.layers) return;
      Object.keys(layers).forEach(k => { if (typeof d.layers[k] === typeof layers[k]) layers[k] = d.layers[k]; });
      const v = d.view;
      if (plot() && v && [v.cx, v.cy, v.z, v.rot].every(Number.isFinite) && v.z > 0 && d.plot === plotMark()) { view = v; needsFit = false; }
    }

    // ---------- View transform ----------

    function toScreen(x, y) { const f = toFrame(x - view.cx, y - view.cy, view.rot); return [W / 2 + f[0] * view.z, H / 2 - f[1] * view.z]; }
    const vecToWorld = (dx, dy, v = view) => fromFrame(dx / v.z, -dy / v.z, v.rot);
    function toWorld(sx, sy) { const v = vecToWorld(sx - W / 2, sy - H / 2); return [view.cx + v[0], view.cy + v[1]]; }

    // What the view is fitted to: the plot, or the photo while it is traced.
    function fitPoints() {
      if (tracing()) { const { w, h } = draw.trace; return [[0, 0], [w, 0], [w, -h], [0, -h]]; }
      return plot() ? plot().outline : [[-10, -10], [10, -10], [10, 10], [-10, 10]];
    }
    // Objects outside the plot must be reachable too. While something is dragged the starting positions
    // count, otherwise the limit would move along with the object.
    function reachPoints() {
      const list = tracing() ? [] : (g && g.base ? g.base : S()).objects;
      return fitPoints().concat(list.flatMap(o => { const b = Geo.bbox(o); return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]; }));
    }
    const wantedRot = () => (tracing() || layers.north || !plot() ? 0 : plot().axisDeg);
    function fitTarget(rot = wantedRot()) { // KARTA:karta-vy
      const b = frameBox(fitPoints(), rot), tilted = rot !== 0 && !tracing();
      const side = tracing() ? 14 : tilted ? 64 : 30, top = tracing() ? 76 : 88, end = H - cover, bottom = cover || tracing() ? 22 : 80;
      const z = clamp(Math.min((W - 2 * side) / (b.r1 - b.r0), Math.max(end - top - bottom, 60) / (b.u1 - b.u0)), 0.05, MAX_ZOOM);
      const c = fromFrame((b.r0 + b.r1) / 2, (b.u0 + b.u1) / 2 - (H / 2 - (top + end - bottom) / 2) / z, rot);
      return { cx: c[0], cy: c[1], z, rot };
    }
    function zoomLimits() {
      const b = frameBox(reachPoints(), view.rot), lo = Math.min(W / (b.r1 - b.r0), H / (b.u1 - b.u0)) * 0.45;
      return [lo, Math.max(tracing() ? 8 : MAX_ZOOM, lo * 4)];
    }
    function clampView() {
      const b = frameBox(reachPoints(), view.rot), f = toFrame(view.cx, view.cy, view.rot), mr = 0.45 * W / view.z, mu = 0.45 * H / view.z;
      const c = fromFrame(clamp(f[0], b.r0 - mr, b.r1 + mr), clamp(f[1], b.u0 - mu, b.u1 + mu), view.rot);
      view.cx = c[0]; view.cy = c[1];
    }
    // Puts world point p under screen point (sx, sy) at zoom z.
    function anchor(p, sx, sy, z) {
      const [lo, hi] = zoomLimits(); view.z = clamp(z, lo, hi);
      const v = vecToWorld(sx - W / 2, sy - H / 2); view.cx = p[0] - v[0]; view.cy = p[1] - v[1]; clampView();
    }

    let anim = null;
    function animate(step, ms = 220) {
      finishAnim();
      if (still) { step(1); viewChanged(); return; }
      const a = anim = { step, t0: 0 };
      const tick = t => {
        if (anim !== a) return;
        a.t0 = a.t0 || t; const q = clamp((t - a.t0) / ms, 0, 1);
        step(1 - Math.pow(1 - q, 3)); viewChanged();
        if (q < 1) requestAnimationFrame(tick); else anim = null;
      };
      requestAnimationFrame(tick);
    }
    function finishAnim() { if (anim) { const a = anim; anim = null; a.step(1); viewChanged(); } }
    function animateTo(t) {
      finishAnim();
      const a = { ...view }, dr = ((t.rot - a.rot) % 360 + 540) % 360 - 180;
      animate(q => { view.cx = a.cx + (t.cx - a.cx) * q; view.cy = a.cy + (t.cy - a.cy) * q; view.z = a.z * Math.pow(t.z / a.z, q); view.rot = Geo.normDeg(a.rot + dr * q); });
    }
    function zoomBy(f, sx = W / 2, sy = (H - cover) / 2) {
      finishAnim();
      const p = toWorld(sx, sy), z0 = view.z; animate(q => anchor(p, sx, sy, z0 * Math.pow(f, q)));
    }
    const fitView = () => animateTo(fitTarget());
    const isFitted = () => { const t = fitTarget(view.rot); return Math.abs(view.z / t.z - 1) < 0.01 && dist([view.cx, view.cy], [t.cx, t.cy]) * view.z < 3; };
    const jumpToFit = () => { finishAnim(); view = fitTarget(); drawAll(); savePrefsSoon(); };

    function screenBox(o) {
      if (o.shape === 'circle') { const c = toScreen(o.x, o.y), r = o.r * view.z; return { x0: c[0] - r, x1: c[0] + r, y0: c[1] - r, y1: c[1] + r }; }
      if (o.shape !== 'path') return Geo.boundsOf(Geo.footprint(o).map(p => toScreen(p[0], p[1])));
      const b = Geo.boundsOf(Geo.centreLine(o).map(p => toScreen(p[0], p[1]))), r = o.w / 2 * view.z;
      return { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r };
    }
    // Moves the view as little as possible so that the selected object and its handles are clear of the panel.
    function ensureVisible() {
      const o = selected(); if (!o || H - cover < 130) return;
      finishAnim();
      const b = Geo.boundsOf(handles(o).map(q => q.p)), s = screenBox(o), pad = 28;
      const shift = (a, z, lo, hi) => (z - a > hi - lo ? (lo + hi) / 2 - (a + z) / 2 : a < lo ? lo - a : z > hi ? hi - z : 0);
      const dx = shift(Math.min(b.x0, s.x0), Math.max(b.x1, s.x1), pad, W - pad), dy = shift(Math.min(b.y0, s.y0), Math.max(b.y1, s.y1), pad + 22, H - cover - pad);
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const v = vecToWorld(dx, dy); animateTo({ ...view, cx: view.cx - v[0], cy: view.cy - v[1] });
    }
    // Middle of the visible part, zoomed in if the object is too small to work with there.
    function centreOn(o, wanted) {
      const s = Geo.size(o), room = Math.min(W - 80, Math.max(H - cover - 130, 80)), long = Math.max(s.w, s.l, 0.2);
      const z = clamp(Math.min(wanted || Math.max(view.z, 64 / Math.max(Math.min(s.w, s.l), 0.2)), room / long), 0.05, MAX_ZOOM);
      const v = vecToWorld(0, (62 + Math.max(H - cover, 124)) / 2 - H / 2, { ...view, z });
      animateTo({ ...view, z, cx: o.x - v[0], cy: o.y - v[1] });
    }

    // ---------- Sun and shade (B11) ----------

    let sunImage = null;
    function sunLayer() { // KARTA:karta-sol
      const b = Geo.boundsOf(plot().outline), cells = (b.x1 - b.x0) * (b.y1 - b.y0);
      const step = Math.max(0.5, Math.sqrt(cells / 25000)) * (editing() ? 2 : 1), at = S();
      if (sunImage && sunImage.objects === at.objects && sunImage.plot === at.plot && sunImage.date === sunDate && sunImage.hour === sunHour && sunImage.step === step) return sunImage;
      const r = Sun.raster(at, toDate(sunDate), sunHour, step), c = document.createElement('canvas'); c.width = r.cols; c.height = r.rows;
      const ctx = c.getContext('2d'), d = ctx.createImageData(r.cols, r.rows);
      r.values.forEach((v, i) => { if (v) d.data.set(SUN_COLOR[v], ((r.rows - 1 - Math.floor(i / r.cols)) * r.cols + i % r.cols) * 4); });
      ctx.putImageData(d, 0, 0);
      const lit = r.values.filter(v => v === 'sol').length, all = r.values.filter(Boolean).length;
      return (sunImage = { objects: at.objects, plot: at.plot, date: sunDate, hour: sunHour, step, raster: r, night: r.values.includes('natt'), share: all ? lit / all : 0, url: c.toDataURL() });
    }
    const sunSvg = () => {
      const { raster: r, url } = sunLayer();
      return `<g clip-path="url(#map-clip-${uid})"><image href="${url}" width="${r.cols}" height="${r.rows}" preserveAspectRatio="none" transform="matrix(${r.step},0,0,${-r.step},${r.x0},${r.y0 + r.rows * r.step})"/></g>`;
    };

    // ---------- Drawing ----------

    const nd = (o, v) => (o.approx ? n1(v) : n2(v)); // estimated sizes are shown to 0,1 m, typed ones as typed
    const lengthText = o => n1(Geo.lineLength(o.points)) + ' m';
    const dimText = o => { const s = Geo.size(o); return o.shape === 'path' ? `${lengthText(o)}, bredd ${nd(o, o.w)} m` : o.shape === 'circle' ? `Ø ${nd(o, s.w)} m` : `${nd(o, s.w)} × ${nd(o, s.l)} m`; };
    const lines = list => list.map(pts => 'M' + pointList(pts).replace(/ /g, 'L')).join('');
    // A path is filled part by part in one go, and its edge is drawn on its own so that no joints show.
    const pathSvg = (o, cls) => `<path class="map-ns ${cls} map-fill-only" d="${lines(Geo.parts(o))}"/><path class="map-ns ${cls} map-edge-only" d="${lines(Geo.rim(o))}"/>`;
    const shapeSvg = (o, cls) => (o.shape === 'path' ? pathSvg(o, cls) : o.shape === 'circle' ? `<circle class="map-ns ${cls}" cx="${o.x}" cy="${o.y}" r="${o.r}"/>` : `<polygon class="map-ns ${cls}" points="${pointList(Geo.footprint(o))}"/>`);

    // The status depends on the season's sun, which is costly to work out for every frame of a drag.
    let statuses = new Map();
    function statusOf(o) {
      if (!options.statusFor || !Model.isGrowing(o.type)) return null;
      if (!statuses.has(o.id)) statuses.set(o.id, options.statusFor(o));
      return statuses.get(o.id);
    }
    function objectClass(o) {
      const s = statusOf(o);
      return `map-o map-t-${o.type}${Model.isGrowing(o.type) ? ' map-growing' : ''}${s && STATUS[s.key] ? ' map-s-' + s.key : ''}`;
    }

    let roadLabel = null;
    function drawWorld() { // KARTA:karta-ritning
      const p = plot(); let h = ''; roadLabel = null;
      if (tracing()) {
        const { url, w, h: ih } = draw.trace;
        svg.classList.remove('map-with-photo');
        world.innerHTML = `<image href="${url}" width="${w}" height="${ih}" transform="matrix(1,0,0,-1,0,0)"/>`;
        return;
      }
      if (!p) { world.innerHTML = ''; return; }
      const c = p.outline, showPhoto = layers.photo && photo && p.photo;
      if (Number.isInteger(p.roadSide) && c[p.roadSide]) {
        // Width and distance of the road are only for orientation.
        const a = c[p.roadSide], b = c[(p.roadSide + 1) % c.length], n = outward(c, p.roadSide), d = [(b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)];
        const off = (q, along, out) => [q[0] + d[0] * along + n[0] * out, q[1] + d[1] * along + n[1] * out];
        roadLabel = { at: off(mid(a, b), 0, 3.6), a, b };
        h += `<polygon class="map-road" points="${pointList([off(a, -60, 1), off(b, 60, 1), off(b, 60, 6.2), off(a, -60, 6.2)])}"/>`;
      }
      h += `<polygon class="map-ns map-lawn" points="${pointList(c)}"/>`;
      svg.classList.toggle('map-with-photo', !!showPhoto);
      if (showPhoto) { const f = p.photo; h += `<image href="${photo.url}" width="${f.w}" height="${f.h}" preserveAspectRatio="none" opacity="${layers.opacity}" data-map="photo" transform="matrix(${f.mPerPx},0,0,${-f.mPerPx},${-f.ox * f.mPerPx},${f.oy * f.mPerPx})"/>`; }
      clip.setAttribute('points', pointList(c));
      if (layers.grid) h += gridSvg(p);
      const order = [...S().objects].sort((a, b) => Model.DRAW_ORDER.indexOf(a.type) - Model.DRAW_ORDER.indexOf(b.type));
      const object = o => {
        let q = shapeSvg(o, objectClass(o));
        if (o.type === 'trad') q += `<circle class="map-trunk" cx="${o.x}" cy="${o.y}" r="${clamp(o.r * 0.12, 0.1, 0.3)}"/>`;
        if (o.type === 'buske') [[-0.4, 0.24], [0.36, 0.4], [0.1, -0.44]].forEach(b => { q += `<circle class="map-berry" cx="${o.x + b[0] * o.r}" cy="${o.y + b[1] * o.r}" r="${o.r * 0.14}"/>`; });
        return q;
      };
      // Shade falls on the ground and on the beds, while trees and houses stay readable on top of it.
      const flat = o => !Sun.DEFAULT_HEIGHT[o.type];
      h += order.filter(flat).map(object).join('') + (layers.sun ? sunSvg() : '') + order.filter(o => !flat(o)).map(object).join('');
      h += `<polygon class="map-ns map-edge" points="${pointList(c)}"/>`;
      const s = selected() || (brush && brush.id && Model.getObject(S(), brush.id)); if (s) h += shapeSvg(s, 'map-halo') + shapeSvg(s, 'map-selected');
      world.innerHTML = h;
    }
    function gridSvg(p) {
      const deg = p.axisDeg, b = frameBox(p.outline, deg), big = Math.max(b.r1 - b.r0, b.u1 - b.u0) > 200; let fine = '', bold = '';
      const line = (q, r) => { q = fromFrame(q[0], q[1], deg); r = fromFrame(r[0], r[1], deg); return `M${q[0].toFixed(3)} ${q[1].toFixed(3)}L${r[0].toFixed(3)} ${r[1].toFixed(3)}`; };
      const add = (k, s) => { if (k % 5 === 0) bold += s; else if (!big) fine += s; };
      for (let r = Math.ceil(b.r0); r <= b.r1; r++) add(r, line([r, b.u0], [r, b.u1]));
      for (let u = Math.ceil(b.u0); u <= b.u1; u++) add(u, line([b.r0, u], [b.r1, u]));
      return `<g clip-path="url(#map-clip-${uid})"><path class="map-ns map-grid" d="${fine}"/><path class="map-ns map-grid map-grid5" d="${bold}"/></g>`;
    }

    function handles(o) {
      if (o.shape === 'circle') {
        const v = fromFrame(Math.max(o.r * view.z, 36) / view.z, 0, view.rot);
        return [{ circle: true, p: toScreen(o.x + v[0], o.y + v[1]) }, { hidden: true, p: toScreen(o.x, o.y) }];
      }
      const s = Geo.size(o), a = Math.max(s.w / 2, MIN_HALF / view.z), b = Math.max(s.l / 2, MIN_HALF / view.z);
      return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => ({ sx, sy, p: toScreen(...Geo.local(o, sx * a, sy * b)) }));
    }
    const onLine = () => !!corners.id && selected().shape === 'path'; // the corners are the points of a line, which does not close
    const cornerPoints = () => (onLine() ? Geo.centreLine(selected()) : corners.id ? Geo.footprint(selected()) : plot().outline);
    // Midpoints where a corner can be added, left out where they would crowd the corners.
    const midPoints = pts => pts.map((a, i) => ({ i, p: mid(a, pts[(i + 1) % pts.length]), len: dist(a, pts[(i + 1) % pts.length]) })).filter(q => q.len >= 60 && !(onLine() && q.i === pts.length - 1));

    // Everything that keeps its size on screen: names, measurements and handles.
    function drawOver() { // KARTA:karta-namn
      let h = ''; const placed = [], bottom = H - cover;
      const box = (x, y, w, hh) => [x - w / 2, y - hh / 2, x + w / 2, y + hh / 2];
      const free = b => !placed.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      const text = (x, y, s, cls = '') => `<text class="map-label ${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(s)}</text>`;
      const place = (x, y, s, cls) => { const b = box(x, y, s.length * 7.4, 17); if (!free(b)) return false; placed.push(b); h += text(x, y, s, cls); return true; };
      // Length along a side, written outside it. `out` points away from the shape.
      const sideLabel = (a, b, out, s) => {
        const k = clipSegment(a, b, 8, 8, W - 8, bottom - 8), w = s.length * 8.2;
        if (!k || dist(k[0], k[1]) < w + 12) return;
        let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
        const c = mid(k[0], k[1]), x = c[0] + out[0] * 15, y = c[1] + out[1] * 15, v = Math.abs(Math.sin(ang * RAD)), u = Math.abs(Math.cos(ang * RAD));
        placed.push(box(x, y, w * u + 16 * v, w * v + 16 * u));
        h += `<text class="map-label map-label-side" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(2)})">${s}</text>`;
      };
      const sideLabels = (pts, length) => {
        const up = Geo.signedArea(pts) > 0 ? 1 : -1;
        pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], len = dist(a, b) || 1; sideLabel(a, b, [up * (b[1] - a[1]) / len, -up * (b[0] - a[0]) / len], n1(length(i)) + ' m'); });
      };
      const knob = (p, cls = '', r = 9) => `<circle class="map-knob ${cls}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}"/>`;
      const p = plot(), kind = mode(), s = selected();
      let pill = null;
      if (s && kind === 'select') {
        const hs = handles(s), b = screenBox(s), t = dimText(s), w = t.length * 8 + 18;
        pill = { hs, t, w, x: clamp((b.x0 + b.x1) / 2, w / 2 + 6, W - w / 2 - 6), y: Math.max(16, Math.min(b.y0, ...hs.map(q => q.p[1])) - 28) };
        placed.push(box(pill.x, pill.y, w, 26));
      }

      if (p && !tracing()) {
        const cs = p.outline.map(c => toScreen(c[0], c[1]));
        if (panel && panel.kind === 'size' && cs[sizeSide]) { const a = cs[sizeSide], b = cs[(sizeSide + 1) % cs.length]; h += `<path class="map-side-on" d="M${a.join(' ')}L${b.join(' ')}"/>`; }
        if (layers.measures || (corners && !corners.id) || (panel && panel.kind === 'size')) sideLabels(cs, i => Model.sideLength(p, i));
        if (roadLabel && view.z > 5 && !(layers.photo && photo)) {
          const r = toScreen(...roadLabel.at), a = toScreen(...roadLabel.a), b = toScreen(...roadLabel.b); let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
          if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
          const q = box(r[0], r[1], 34, 18); if (free(q)) { placed.push(q); h += `<text class="map-label map-label-road" transform="translate(${r[0].toFixed(1)} ${r[1].toFixed(1)}) rotate(${ang.toFixed(2)})">Väg</text>`; }
        }
        h += names(place, placed);
      }
      function names() {
        const start = h; h = '';
        // Boxes keep their own surface free from other names.
        const shown = S().objects.map(o => ({ o, b: screenBox(o), name: Model.displayName(o), grows: Model.isGrowing(o.type) })).filter(q => q.b.x1 >= 0 && q.b.x0 <= W && q.b.y1 >= 0 && q.b.y0 <= H);
        shown.filter(q => q.grows && q.b.x1 - q.b.x0 < 90).forEach(q => placed.push([q.b.x0, q.b.y0, q.b.x1, q.b.y1]));
        const rows = new Map();
        // Biggest first; a name that would collide is left out until the user zooms in.
        shown.sort((q, r) => Geo.area(r.o) - Geo.area(q.o)).forEach(({ o, b, name, grows }) => {
          if (o.id === sel) return;
          if (o.shape === 'path') { lineName(o, name); return; }
          const w = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, inside = o.shape !== 'circle' && w > name.length * 7.4 + 2 && b.y1 - b.y0 > 24, number = name.match(/^(.*\S)\s+(\d+)$/);
          if (inside && (grows ? (h += text(cx, cy, name), true) : place(cx, cy, name))) return;
          if (!inside && view.z >= 20 && place(cx, o.shape === 'circle' && b.y1 - b.y0 > 60 ? cy + 18 : b.y1 + 12, name)) return;
          if (number && grows) { if (w > 17) h += text(cx, cy, number[2]); if (!rows.has(number[1])) rows.set(number[1], []); rows.get(number[1]).push(b); }
        });
        // Far out, a row such as "Häcken 1-7" gets one name beside it.
        rows.forEach((list, name) => {
          if (list.length < 2) return;
          const b = { x0: Math.min(...list.map(q => q.x0)), x1: Math.max(...list.map(q => q.x1)), y0: Math.min(...list.map(q => q.y0)), y1: Math.max(...list.map(q => q.y1)) };
          const w = name.length * 7.4, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
          [[cx, b.y0 - 11], [b.x0 - w / 2 - 6, cy], [b.x1 + w / 2 + 6, cy], [cx, b.y1 + 12]].some(([x, y]) => x > w / 2 && x < W - w / 2 && place(x, y, name, 'map-label-group'));
        });
        const out = h; h = start; return out;
      }
      // The middle of a bent line's box may lie beside it, so its name goes halfway along it: on the line if it is wide enough, else next to it.
      function lineName(o, name) {
        const m = Geo.lineMiddle(Geo.centreLine(o)), [x, y] = toScreen(...m.at), f = toFrame(m.dir[0], m.dir[1], view.rot), r = o.w / 2 * view.z;
        if (r >= 11 && Geo.lineLength(o.points) * view.z > 40) { place(x, y, name); return; }
        if (view.z < 20) return;
        const out = r + Math.abs(f[1]) * name.length * 3.7 + Math.abs(f[0]) * 8.5 + 4, side = f[0] < 0 ? -1 : 1; // below the line if there is room, otherwise above it
        if (!place(x + f[1] * side * out, y + f[0] * side * out, name)) place(x - f[1] * side * out, y - f[0] * side * out, name);
      }

      if (pill) {
        const { hs, t, w, x, y } = pill, size = Geo.size(s);
        if (s.shape === 'path' || (s.shape !== 'circle' && Math.min(size.w, size.l) / 2 * view.z < MIN_HALF)) h += `<polygon class="map-frame" points="${pointList(hs.map(q => q.p))}"/>`;
        if (s.shape === 'circle' && s.r * view.z < 36) h += `<path class="map-frame" d="M${hs[1].p.join(' ')}L${hs[0].p.join(' ')}"/>`;
        h += `<rect class="map-pill" x="${x - w / 2}" y="${y - 13}" width="${w}" height="26" rx="13"/><text class="map-pill-text" x="${x}" y="${y + 0.5}">${t}</text>`;
        hs.filter(q => !q.hidden).forEach(q => { h += knob(q.p); });
      }
      if (kind === 'corners') {
        const pts = cornerPoints().map(q => toScreen(q[0], q[1]));
        if (onLine()) h += `<polyline class="map-centre" points="${pointList(pts)}"/>`;
        else if (corners.id) { const f = Geo.footprint(s); sideLabels(pts, i => dist(f[i], f[(i + 1) % f.length])); }
        midPoints(pts).forEach(({ p: [x, y] }) => { h += `<circle class="map-plus" cx="${x}" cy="${y}" r="9"/><path class="map-plus-sign" d="M${x - 4} ${y}h8M${x} ${y - 4}v8"/>`; });
        pts.forEach((q, i) => { h += knob(q, i === corners.pick ? 'map-knob-on' : '', onLine() ? 8 : 11); }); // the points of a line can lie close together
      }
      if (brush) {
        if (g && g.mode === 'brush') {
          const w = g.target.end ? g.target.end.o.w : brush.w, line = pointList(g.stroke.map(q => toScreen(q[0], q[1])));
          h += `<polyline class="map-stroke map-stroke-edge" points="${line}" stroke-width="${w * view.z + 4}"/><polyline class="map-stroke map-stroke-${brush.type}" points="${line}" stroke-width="${w * view.z}"/>`;
        } else lineEnds().forEach(q => { h += knob(q.p, '', 7); });
      }
      if (draw) {
        const pts = draw.points.map(q => toScreen(q[0], q[1])), closed = kind === 'fixed';
        if (pts.length > 1) h += `<polygon class="map-draft-line" points="${pointList(pts)}" ${pts.length < 3 ? 'fill="none"' : ''}/><polygon class="map-draft" points="${pointList(pts)}"/>`;
        if (!tracing() && pts.length > 1) (pts.length > 2 ? sideLabels : (q, len) => sideLabel(q[0], q[1], [0, -1], n1(len(0)) + ' m'))(pts, i => dist(draw.points[i], draw.points[(i + 1) % pts.length]));
        if (closed && draw.known === 'side') { const a = pts[draw.side], b = pts[(draw.side + 1) % pts.length]; h += `<path class="map-side-on" d="M${a.join(' ')}L${b.join(' ')}"/>`; }
        pts.forEach((q, i) => { h += knob(q, !closed && i === 0 && pts.length > 2 ? 'map-knob-on' : '', closed ? 7 : 11); });
      }
      over.innerHTML = h;
    }

    function drawView() {
      const z = view.z, c = Math.cos(view.rot * RAD) * z, s = Math.sin(view.rot * RAD) * z, o = toScreen(0, 0);
      world.setAttribute('transform', `matrix(${c},${-s},${-s},${-c},${o[0]},${o[1]})`);
      drawOver();
      const m = [50, 20, 10, 5, 2, 1, 0.5].find(q => q * z <= 90) || 0.5;
      scaleBar.firstElementChild.textContent = n1(m) + ' m'; scaleBar.lastElementChild.style.width = m * z + 'px';
      scaleBar.style.bottom = 14 + cover + 'px';
      $('.map-compass g').setAttribute('transform', `rotate(${-view.rot} 24 24)`);
    }
    function drawControls() {
      const empty = !plot() && !draw, busy = !!(draw || brush);
      if (setupEl.hidden && empty) setupEl.innerHTML = `<div><h2>Rita in din tomt</h2><p>Kartan visar tomten i rätt mått, med odlingslådor, hus och träd. Välj hur du vill börja. Allt går att ändra efteråt.</p><div class="map-choice">${setupChoices()}</div></div>`;
      setupEl.hidden = !empty;
      ['.map-tools', '.map-compass', '.map-zoom'].forEach(q => { $(q).hidden = empty; });
      $('.map-compass').hidden = empty || tracing();
      scaleBar.hidden = empty || tracing();
      $('.map-add').hidden = empty || !!panel || busy;
      $('[data-map-a=undo]').disabled = draw ? !draw.points.length || mode() === 'fixed' : brush ? !strokesDone() : !store.canUndo;
      $('[data-map-a=layers]').disabled = $('[data-map-a=menu]').disabled = busy;
      const chip = $('.map-sunchip'); chip.hidden = empty || busy || !layers.sun || (panel && panel.kind === 'layers') || H - cover < 200;
      chip.innerHTML = icon('sun') + esc(sunText());
    }
    const sunText = () => `${toDate(sunDate).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} kl. ${hourText(sunHour)}`;

    let raf = 0, dirty = true;
    function flush() {
      if (raf) cancelAnimationFrame(raf); raf = 0;
      if (destroyed || !W) return;
      if (corners && corners.id && !selected()) return;
      if (dirty) { dirty = false; if (!editing()) statuses = new Map(); drawWorld(); }
      drawControls(); drawView();
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; flush(); }); };
    function drawAll() { dirty = true; schedule(); }
    function viewChanged() { schedule(); savePrefsSoon(); }

    // ---------- Changes ----------

    // Saves an edit from Model and shows what went wrong, if anything.
    function apply(result, key = '') { // KARTA:karta-andra
      own = true;
      const r = store.commit(result, { key, now: performance.now() });
      own = false;
      if (!r.ok) toast(r.message);
      else { if (r.scale) scaleView(r.scale); if (r.saved === false) toast(NOT_SAVED); }
      drawAll(); syncPanel();
      return r;
    }
    const tell = (r, text, withUndo) => { if (r.ok && r.saved !== false) toast(text, withUndo); };
    // Same picture on screen with new numbers when the plot's scale changes.
    function scaleView(k) { finishAnim(); view.cx *= k; view.cy *= k; view.z /= k; }
    function undo() {
      if (draw) { if (mode() === 'draw') { draw.points.pop(); drawAll(); syncPanel(); } return; }
      if (brush) { if (g && g.mode === 'brush') { dropStroke(); return; } if (!strokesDone()) return; }
      leaveField(); finishAnim();
      own = true; const r = store.undo(); own = false;
      if (!r.ok) { toast(r.message); return; }
      scaleView(r.scale);
      if (sel && !selected()) { if (panel) closePanel(); else setSel(null); }
      if (corners) corners.pick = null;
      loadPhoto(); drawAll(); syncPanel();
      toast(r.saved ? 'Ångrat: ' + r.label : NOT_SAVED);
    }
    const unsubscribe = store.subscribe(() => {
      const outline = plot() && plot().outline;
      if (outline !== lastOutline) {
        // Replaced from outside, for example by a backup.
        if (!own && !editing() && JSON.stringify(outline) !== JSON.stringify(lastOutline)) { if (W) view = fitTarget(); else needsFit = true; loadPhoto(); }
        lastOutline = outline;
      }
      if (sel && !selected() && !own) { if (panel) closePanel(); else setSel(null); }
      if (corners && !corners.id && !plot()) closePanel();
      if (brush && (!plot() || (brush.id && !Model.getObject(S(), brush.id)))) closePanel();
      drawAll();
      if (!editing() && !syncTimer) syncTimer = setTimeout(syncPanel, 50);
    });

    // ---------- Gestures ----------

    const editing = () => !!(g && ['move', 'size', 'corner'].includes(g.mode));
    const at = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const nearest = (pts, p) => pts.map((q, i) => ({ i, d: dist(q, p) })).sort((a, b) => a.d - b.d)[0];

    // What a drag from this point would do.
    function pickTarget(p) { // KARTA:karta-grepp
      const kind = mode();
      if (kind === 'brush') return { kind: 'brush', end: lineEnds().map(q => ({ ...q, d: dist(q.p, p) })).filter(q => q.d <= Math.max(GRAB_PX, q.o.w / 2 * view.z)).sort((a, b) => a.d - b.d)[0] };
      if (kind === 'draw' && draw.points.length) {
        const n = nearest(draw.points.map(q => toScreen(q[0], q[1])), p);
        return n.d <= 24 ? { kind: 'dot', i: n.i } : { kind: 'pan' };
      }
      if (kind === 'corners') {
        const pts = cornerPoints().map(q => toScreen(q[0], q[1])), n = nearest(pts, p), mids = midPoints(pts), m = mids.length ? nearest(mids.map(q => q.p), p) : { d: Infinity };
        if (n.d <= 26 && n.d <= m.d) return { kind: 'corner', i: n.i };
        return m.d <= 24 ? { kind: 'corner', i: mids[m.i].i + 1, addAfter: mids[m.i].i } : { kind: 'pan' };
      }
      const o = kind === 'select' && selected();
      if (o) {
        const h = handles(o).filter(q => !q.hidden).map(q => ({ ...q, d: dist(q.p, p) })).sort((a, b) => a.d - b.d)[0];
        if (h.d <= 24 && h.d < dist(toScreen(o.x, o.y), p)) return { kind: 'size', handle: h };
        if (Geo.pointDistance(o, toWorld(...p)) * view.z <= clamp((44 - Geo.thickness(o) * view.z) / 2, 4, 22)) return { kind: 'move' };
      }
      return { kind: 'pan' };
    }
    const snap = p => (tracing() ? p : Model.snapPoint(S(), p[0], p[1]));
    const addCornerTo = (state, i) => (corners.id ? Model.addCorner(state, corners.id, i) : Model.addPlotCorner(state, i));

    function onDown(e) {
      if (e.button > 0 || e.target.closest('button, input, .map-setup') || (!plot() && !draw)) return;
      leaveField(); finishAnim();
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers cannot be captured */ }
      const p = at(e);
      if (pointers.size >= 2) return;
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        // A pinch whose first finger landed on the object nudges it first: take that nudge back.
        if (editing()) endEdit(dist(g.p0, g.p) < 24);
        else if (g && g.mode === 'brush') dropStroke();
        startPinch(); return;
      }
      g = { mode: 'wait', id: e.pointerId, p0: p, p, target: pickTarget(p), c0: [view.cx, view.cy] };
    }
    function startPinch() {
      const [a, b] = [...pointers.values()], m = mid(a, b);
      g = { mode: 'pinch', d0: Math.max(dist(a, b), 1), z0: view.z, w: toWorld(m[0], m[1]) };
    }
    function onMove(e) {
      if (!pointers.has(e.pointerId) || !g) return;
      const p = at(e); pointers.set(e.pointerId, p);
      if (g.mode === 'pinch') { const [a, b] = [...pointers.values()], m = mid(a, b); anchor(g.w, m[0], m[1], g.z0 * Math.max(dist(a, b), 1) / g.d0); viewChanged(); return; }
      if (g.id !== e.pointerId) return;
      g.p = p;
      if (g.mode === 'wait') {
        if (dist(p, g.p0) < TAP_PX) return;
        g.w0 = toWorld(...g.p0);
        g.mode = g.target.kind;
        if (g.mode === 'corner' && g.target.addAfter !== undefined) { const r = addCornerTo(S(), g.target.addAfter); g.start = r.ok ? r.state : null; if (!r.ok) g.mode = 'pan'; }
        if (g.mode === 'brush' && !startStroke()) return;
        if (editing()) { g.base = S(); g.start = g.start || g.base; if (corners) corners.pick = g.target.i; dodge(true); }
      }
      if (g.mode === 'pan') { const v = vecToWorld(p[0] - g.p0[0], p[1] - g.p0[1]); view.cx = g.c0[0] - v[0]; view.cy = g.c0[1] - v[1]; clampView(); viewChanged(); return; }
      if (g.mode === 'dot') { draw.points[g.target.i] = snap(toWorld(...p)); drawAll(); return; }
      if (editing() || g.mode === 'brush') { follow(); startAutoPan(); }
    }

    // ---------- Drawing lines with a finger (B32) ----------

    // The ends that a new stroke can continue from, in screen coordinates.
    function lineEnds() {
      return S().objects.filter(o => o.shape === 'path' && (brush.id ? o.id === brush.id : o.type === brush.type))
        .flatMap(o => { const line = Geo.centreLine(o); return [0, 1].map(end => { const at = line[end ? line.length - 1 : 0]; return { o, end, at, p: toScreen(at[0], at[1]) }; }); });
    }
    const brushWidth = () => (brush.id ? Model.getObject(S(), brush.id).w : brush.w);
    const strokesDone = () => store.canUndo && S() !== brush.start;
    function startStroke() {
      const { end } = g.target;
      if (!brush) { g = null; return false; } // closed from outside while the finger was down
      if (brush.id && !end) { g = null; toast('Börja vid en av linjens ändar.'); return false; }
      g.stroke = [end ? end.at : g.w0]; g.gap = end ? [end.at[0] - g.w0[0], end.at[1] - g.w0[1]] : [0, 0]; g.fade = 4 * Math.hypot(...g.gap);
      dodge(true); return true;
    }
    // A continued line goes on from its end although the finger landed beside it. The gap between the two closes
    // over a short distance, so that no kink shows.
    function followStroke() {
      const f = toWorld(...g.p), left = g.fade ? Math.max(0, 1 - dist(f, g.w0) / g.fade) : 0, w = [f[0] + g.gap[0] * left, f[1] + g.gap[1] * left];
      if (!left) g.fade = 0;
      if (dist(w, g.stroke[g.stroke.length - 1]) * view.z >= 2) { g.stroke.push(w); schedule(); }
    }
    function dropStroke() { g = null; cancelAnimationFrame(panRaf); panRaf = 0; dodge(false); drawAll(); }
    function endStroke() { // KARTA:karta-pensel-slut
      const { stroke, target: { end } } = g, line = Geo.simplify(stroke, Math.max(STROKE_M, STROKE_PX / view.z));
      dropStroke();
      if (Geo.lineLength(line) * view.z < TAP_PX) { toast(BRUSH_HINT); return; }
      apply(end ? Model.extendPath(S(), end.o.id, end.end, line.slice(1)) : Model.addPath(S(), brush.type, line, brush.w));
    }
    // Shows the edit with the finger where it is now. Counted in the world, so that it holds when the map moves too.
    function follow() {
      if (g.mode === 'brush') { followStroke(); return; }
      const w = toWorld(...g.p), dx = w[0] - g.w0[0], dy = w[1] - g.w0[1], t = g.target, from = g.start;
      const r = g.mode === 'move' ? Model.moveObject(from, sel, dx, dy)
        : g.mode === 'corner' ? (corners.id ? Model.moveCorner(from, corners.id, t.i, dx, dy) : Model.movePlotCorner(from, t.i, dx, dy))
        : t.handle.circle ? Model.resizeCircle(from, sel, toFrame(dx, dy, view.rot)[0])
        : Model.resizeObject(from, sel, t.handle.sx, t.handle.sy, dx, dy);
      g.problem = r.ok ? null : r.message;
      if (r.ok) { g.last = r; store.preview(r); }
    }
    function endEdit(takeBack) {
      const { last, problem, mode: was } = g; g = null; cancelAnimationFrame(panRaf); panRaf = 0;
      dodge(false);
      if (takeBack || !last) { store.preview(null); if (corners) corners.pick = null; } else apply(last);
      if (problem && !takeBack) toast(problem);
      statuses = new Map(); drawAll();
      if (was !== 'corner') ensureVisible();
    }

    // Near the edge of the map the view follows an object that is dragged. A drag that starts there does not
    // count until the finger has moved further out. A line is followed more slowly, because it has to be steered.
    let panRaf = 0;
    function edgePush() {
      const f = (v, max, v0) => (v < EDGE_PX && v < v0 - 6 ? -Math.min(1, (EDGE_PX - v) / EDGE_PX) : v > max - EDGE_PX && v > v0 + 6 ? Math.min(1, (v - max + EDGE_PX) / EDGE_PX) : 0);
      return [f(g.p[0], W, g.p0[0]), f(g.p[1], H, g.p0[1])];
    }
    function autoPan(ms) { // KARTA:karta-kantskroll
      if (!editing() && !(g && g.mode === 'brush')) return false;
      const [x, y] = edgePush(); if (!x && !y) return false;
      const speed = EDGE_SPEED * (g.mode === 'brush' ? 0.4 : 1), v = vecToWorld(x * ms * speed, y * ms * speed); view.cx += v[0]; view.cy += v[1]; clampView();
      follow(); viewChanged();
      return true;
    }
    function startAutoPan() {
      if (panRaf || !edgePush().some(Boolean)) return;
      let last = 0;
      const tick = t => { panRaf = autoPan(last ? Math.min(50, t - last) : 16) ? requestAnimationFrame(tick) : 0; last = t; };
      panRaf = requestAnimationFrame(tick);
    }

    function onUp(e, cancelled) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (!g) return;
      if (g.mode === 'pinch') {
        const rest = [...pointers.entries()][0];
        g = rest ? { mode: 'pan', id: rest[0], p0: rest[1], p: rest[1], c0: [view.cx, view.cy] } : null; // the finger still down keeps panning
        return;
      }
      if (g.id !== e.pointerId) return;
      if (g.mode === 'wait') { const { p0, target } = g; g = null; if (!cancelled) tap(p0, target); return; }
      if (g.mode === 'brush') { if (cancelled || !brush) dropStroke(); else endStroke(); return; }
      if (editing()) { endEdit(false); return; }
      const wasDot = g.mode === 'dot'; g = null; if (wasDot) syncPanel();
    }
    function tap(p, target) { // KARTA:karta-tryck
      const kind = mode();
      if (kind === 'fixed') return;
      if (kind === 'brush') { toast(BRUSH_HINT); return; }
      if (kind === 'draw') {
        if (target.kind === 'dot') { if (target.i === 0 && draw.points.length > 2) finishDraw(); return; }
        draw.points.push(snap(toWorld(...p))); drawAll(); syncPanel(); return;
      }
      if (kind === 'corners') {
        if (target.addAfter !== undefined) { if (apply(addCornerTo(S(), target.addAfter)).ok) corners.pick = target.i; } else corners.pick = target.kind === 'corner' && target.i !== corners.pick ? target.i : null;
        drawAll(); syncPanel(); return;
      }
      const now = performance.now();
      if (lastTap && now - lastTap.t < DOUBLE_MS && dist(lastTap.p, p) < 32) {
        lastTap = null; const waiting = sheetTimer; clearTimeout(sheetTimer); sheetTimer = 0;
        zoomBy(2, p[0], p[1]); if (waiting) sheetTimer = setTimeout(openObject, 300);
        return;
      }
      lastTap = { t: now, p };
      const id = Model.hitTest(S(), ...toWorld(...p), view.z);
      // The panel waits a moment so that it cannot slide in under the second tap of a double tap.
      if (id) { if (id !== sel || !panel || panel.kind !== 'object') select(id, true); } else if (target.kind === 'pan') deselect();
    }

    listen(root, 'pointerdown', onDown); listen(root, 'pointermove', onMove);
    listen(root, 'pointerup', e => onUp(e, false)); listen(root, 'pointercancel', e => onUp(e, true));
    listen(root, 'wheel', e => { if (e.target.closest('.map-setup')) return; e.preventDefault(); finishAnim(); const p = at(e); anchor(toWorld(...p), p[0], p[1], view.z * Math.exp(-e.deltaY * 0.0015)); viewChanged(); }, { passive: false });
    // iOS Safari ignores user-scalable=no; these stop page zoom, rubber-banding and the text magnifier (B13).
    listen(root, 'touchstart', e => { if (!e.target.closest('button, .map-setup')) e.preventDefault(); }, { passive: false });
    listen(root, 'touchmove', e => { if (e.touches.length > 1 || !e.target.closest('.map-setup')) e.preventDefault(); }, { passive: false });
    listen(document, 'gesturestart gesturechange gestureend', e => e.preventDefault(), { passive: false });
    listen(root, 'contextmenu', e => e.preventDefault());
    listen(document, 'keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'z' || e.target.matches('input, select, textarea') || !root.offsetWidth || modal) return;
      e.preventDefault(); undo();
    });

    // ---------- Selection ----------

    function openObject() { sheetTimer = 0; if (selected()) { openPanel('object'); ensureVisible(); } }
    function select(id, delayed) {
      if (!Model.getObject(S(), id)) return false;
      leaveField(); clearTimeout(sheetTimer); sheetTimer = 0;
      corners = null; draw = null; brush = null; setSel(id); drawAll();
      if (delayed && !still && !panel) sheetTimer = setTimeout(openObject, DOUBLE_MS); else openObject();
      return true;
    }
    function deselect() {
      leaveField(); clearTimeout(sheetTimer); sheetTimer = 0;
      if (panel) closePanel();
      setSel(null); drawAll();
    }

    // ---------- Sheets that leave the map usable ----------

    const stepper = (o, key, cap, value, step) => `<div class="map-cell"><label class="map-cap" for="map-${uid}-${key}">${cap}</label><div class="map-step"><button type="button" data-map-step="${key}" data-by="${-step}" aria-label="Minska ${cap}">−</button><input id="map-${uid}-${key}" data-map-dim="${key}" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${value}"><button type="button" data-map-step="${key}" data-by="${step}" aria-label="Öka ${cap}">+</button></div></div>`;
    const switchRow = (key, text) => `<button type="button" class="map-row" role="switch" aria-checked="${!!layers[key]}" data-map-layer="${key}"><span>${text}</span><span class="map-switch"></span></button>`;
    const textField = (data, cap, value, attrs = 'inputmode="decimal"') => `<label><span class="map-cap">${cap}</span><input class="map-field" ${data} type="text" ${attrs} enterkeyhint="done" autocomplete="off" value="${esc(value)}"></label>`;
    const seg = (data, now, list) => `<div class="map-seg">${list.map(([v, t]) => `<button type="button" ${data}="${v}" aria-pressed="${v === now}">${t}</button>`).join('')}</div>`;
    const btn = (action, text, cls = '', attrs = '') => `<button type="button" class="map-btn ${cls}" data-map-a="${action}" ${attrs}>${text}</button>`;

    function speciesField(o) {
      if (o.type !== 'trad' && o.type !== 'buske') return '';
      const opt = (v, name) => `<option value="${v}"${v === `${o.kind || ''}:${o.species || ''}` || (o.type === 'buske' && v === `:${o.species}`) ? ' selected' : ''}>${esc(name)}</option>`;
      const groups = o.type === 'trad' ? `<optgroup label="Fruktträd">${TREE_SPECIES.frukt.map(s => opt('frukt:' + s.id, s.name)).join('')}</optgroup><optgroup label="Andra träd">${TREE_SPECIES.ickefrukt.map(s => opt('ickefrukt:' + s.id, s.name)).join('')}</optgroup>` : BUSH_SPECIES.map(s => opt(':' + s.id, s.name)).join('');
      return `<label class="map-full"><span class="map-cap">Art</span><select class="map-field" data-map-species><option value="">Välj art</option>${groups}</select></label>`;
    }
    function seasonText(o) {
      const s = Sun.seasonFor(S(), o); if (!s) return null;
      return { short: `${Sun.BUCKET_LABEL[s.bucket]}, uppskattat`, long: `${Sun.BUCKET_LABEL[s.bucket]}: cirka ${n1(s.approxHours)} soltimmar per dag i snitt, april till september. Det är en uppskattning efter höjden på det som står runt om.` };
    }
    function objectHtml() { // KARTA:karta-objektblad
      const o = selected(), t = PALETTE[o.type], s = Geo.size(o), circle = o.shape === 'circle', path = o.shape === 'path', season = t.growing ? seasonText(o) : null;
      const folded = t.growing && options.renderGrowing;
      const head = folded ? `<button type="button" class="map-placehead" data-map-a="place" aria-expanded="${placeOpen}"><span><b>Plats och mått</b><small>${dimText(o)}${season ? ' · ' + season.short : ''}</small></span>${icon('down')}</button>` : '';
      if (folded && !placeOpen) return head;
      let f = t.growing ? `<div class="map-full">${textField('data-map-name maxlength="40"', 'Namn', Model.displayName(o), '')}</div>` : '';
      f += circle ? stepper(o, 'd', o.type === 'trad' ? 'Krona Ø (m)' : 'Diameter (m)', nd(o, s.w), o.type === 'trad' ? 0.5 : 0.1) : path ? stepper(o, 'w', 'Bredd (m)', nd(o, o.w), 0.1) + `<div class="map-cell"><span class="map-cap">Längd</span><div class="map-fact">${lengthText(o)}</div></div>` : stepper(o, 'w', 'Bredd (m)', nd(o, s.w), 0.1) + stepper(o, 'l', 'Längd (m)', nd(o, s.l), 0.1);
      if (t.height) f += stepper(o, 'height', 'Höjd (m)', n2(Sun.heightOf(o)), o.type === 'buske' || o.type === 'hack' ? 0.1 : 0.5);
      f += `<label class="${circle ? (t.height ? 'map-full' : '') : t.height ? '' : 'map-full'}"><span class="map-cap">Typ</span><select class="map-field" data-map-type>${Object.keys(PALETTE).filter(k => !path || PALETTE[k].line).map(k => `<option value="${k}"${k === o.type ? ' selected' : ''}>${PALETTE[k].label}</option>`).join('')}</select></label>` + speciesField(o);
      const turn = circle ? '' : btn('rotl', icon('left') + 'Rotera', '', 'aria-label="Rotera 15 grader åt vänster"') + btn('rotr', icon('right') + 'Rotera', '', 'aria-label="Rotera 15 grader åt höger"');
      const approx = !o.approx ? '' : t.growing ? 'Platsen är ungefärlig. Dra lådan dit den står.' : 'Ungefärlig, uppmätt från flygfoto.';
      return `${head}<div class="map-fields">${f}</div><div class="map-acts">${turn}${btn('duplicate', icon('copy') + 'Duplicera')}${btn('delete', icon('bin') + 'Ta bort', 'map-danger')}</div>
        ${path ? `<div class="map-btnrow map-btnfit">${btn('objectcorners', icon('points') + 'Ändra linjens punkter')}${btn('drawon', icon('brush') + 'Rita vidare')}</div>` : o.shape === 'poly' || FREE_FORM[o.type] ? btn('objectcorners', icon('shape') + 'Ändra formens hörn', 'map-wide') : ''}
        ${season ? `<p class="map-note">${season.long}</p>` : ''}${approx ? `<p class="map-note">${approx}</p>` : ''}`;
    }

    function layersHtml() {
      const p = plot(), swatch = (cls, text) => `<span><svg viewBox="0 0 18 18" aria-hidden="true"><rect class="${cls}" x="1.500" y="1.500" width="15" height="15" rx="2"/></svg>${text}</span>`;
      let sun = switchRow('sun', 'Sol och skugga');
      if (layers.sun) {
        const { night, share } = sunLayer();
        sun += `<div class="map-sub"><div class="map-fields"><label><span class="map-cap">Datum</span><input class="map-field" type="date" data-map-sundate value="${sunDate}"></label><label class="map-cell"><span class="map-cap">Klockslag: <b>${hourText(sunHour)}</b></span><input type="range" min="4" max="22" step="0.5" value="${sunHour}" data-map-sunhour aria-label="Klockslag"></label></div>
          <div class="map-legend">${(night ? ['natt'] : ['sol', 'skugga']).map(k => `<span><i class="map-sun-i" style="background:rgba(${SUN_COLOR[k].slice(0, 3)},${SUN_COLOR[k][3] / 255})"></i>${SUN_LABEL[k]}</span>`).join('')}</div>
          <p class="map-note">${night ? 'Solen är nere eller står för lågt för att räknas.' : `Ungefär ${Math.round(share * 100)} % av tomten har sol då.`} Uppskattning efter objektens höjd. Klockan räknas i soltid: 12 är när solen står högst, ungefär kl. 13 sommartid.</p></div>`;
      }
      let pic = '';
      if (!p) pic = '';
      else if (!p.photo) pic = `<div class="map-row"><span>Flygfoto<small>Tomten är inte ritad efter ett foto, så kartan vet inte var ett foto ska ligga. Använd Meny, Tomt och mått, Rita av från flygfoto.</small></span></div>`;
      else if (photo) pic = switchRow('photo', 'Flygfoto') + (layers.photo ? `<label class="map-cell"><span class="map-cap">Fotots synlighet</span><input type="range" min="10" max="100" step="5" value="${Math.round(layers.opacity * 100)}" data-map-opacity></label>` : '')
        + (photo.fits ? '' : '<p class="map-note map-note-first">Bilden har andra proportioner än fotot som tomten är ritad efter, så den kan ligga fel.</p>')
        + `<div class="map-btnrow">${btn('pickphoto', 'Byt foto')}${btn('dropphoto', 'Ta bort foto', 'map-danger')}</div>`;
      else pic = `<div class="map-row"><span>Flygfoto<small>Välj samma bild som tomten är ritad efter. Den sparas bara på den här enheten.</small></span></div>${btn('pickphoto', 'Välj flygfoto', 'map-wide')}`;
      const legend = options.statusFor ? `<h3>Lådornas färger</h3><div class="map-legend">${Object.entries(STATUS).map(([k, l]) => swatch(`map-t-box map-s-${k}`, l)).join('')}</div>` : '';
      return seg('data-map-north', layers.north ? '1' : '0', [['0', 'Tomten upprätt'], ['1', 'Norr upp']]) + sun + switchRow('grid', 'Rutnät, 1 m') + switchRow('measures', 'Mått längs tomtgränsen') + pic + legend;
    }

    function sizeHtml() {
      const p = plot(); if (sizeSide >= p.outline.length) sizeSide = 0;
      return `<p class="map-note map-note-first">Fyll i ett mått du är säker på, ytan eller en sida. Resten räknas om i samma skala. Lådor och objekt med inskrivna mått behåller sin storlek.</p>
        <div class="map-fields"><div class="map-full">${textField('data-map-size="area"', 'Tomtens yta (m²)', Math.round(Model.plotArea(p)))}</div>
        <label><span class="map-cap">Sida</span><select class="map-field" data-map-side>${p.outline.map((_, i) => `<option value="${i}"${i === sizeSide ? ' selected' : ''}>${sideName(p, i)}</option>`).join('')}</select></label>
        ${textField('data-map-size="side"', 'Längd (m)', n1(Model.sideLength(p, sizeSide)))}
        ${textField('data-map-latitude', 'Latitud (för solen)', n2(p.latitude))}<div class="map-cell"><span class="map-cap">&nbsp;</span>${btn('locate', 'Använd min plats', '', 'style="width:100%;padding:0 6px"')}</div></div>
        ${btn('plotcorners', icon('shape') + 'Justera tomtgränsen', 'map-wide')}`;
    }

    function cornersHtml() {
      const o = corners.id && selected();
      if (o && o.shape === 'path') {
        return `<p class="map-note map-note-first">Dra i en vit punkt för att flytta den. Tryck på ett plus för att lägga till en punkt. Tryck på en vit punkt för att kunna ta bort den.</p>
        <div class="map-sides"><span>Längd <b>${lengthText(o)}</b></span><span>Punkter <b>${o.points.length}</b></span></div>
        <div class="map-btnrow">${btn('dropcorner', icon('bin') + 'Ta bort punkt', 'map-danger', corners.pick == null || o.points.length <= 2 ? 'disabled' : '')}${btn('cornersdone', 'Klar', 'map-main')}</div>`;
      }
      const n = o ? Geo.footprint(o).length : plot().outline.length, area = o ? Geo.area(o) : Model.plotArea(plot());
      return `<p class="map-note map-note-first">Dra i en vit punkt för att flytta hörnet. Tryck på ett plus för att lägga till ett hörn. Tryck på en vit punkt för att kunna ta bort den.${o ? '' : ' Hus, träd och lådor ligger kvar.'}</p>
        <div class="map-sides"><span>Yta <b>${o ? n1(area) + ' m²' : m2(area)}</b></span><span>Hörn <b>${n}</b></span></div>
        <div class="map-btnrow">${btn('dropcorner', icon('bin') + 'Ta bort hörn', 'map-danger', corners.pick == null || n <= 3 ? 'disabled' : '')}${btn('cornersdone', 'Klar', 'map-main')}</div>`;
    }

    function brushHtml() { // KARTA:karta-pensel-blad
      const text = brush.id ? 'Dra vidare från någon av linjens ändar, markerade med vita punkter.' : 'Dra med ett finger. Börja vid en vit punkt för att förlänga en linje.';
      return `<p class="map-note map-note-first">${text} Två fingrar flyttar och zoomar.</p>
        <div class="map-fields">${stepper(null, 'brush', 'Bredd (m)', n2(brushWidth()), 0.1)}${brush.id ? '' : `<div class="map-cell"><span class="map-cap">&nbsp;</span>${btn('straight', 'Rak bit i stället', '', 'style="width:100%;padding:0 6px"')}</div>`}</div>
        <div class="map-btnrow">${btn('undo', 'Ångra senaste', '', strokesDone() ? '' : 'disabled')}${btn('brushdone', 'Klar', 'map-main')}</div>`;
    }
    function drawHtml() {
      const n = draw.points.length, enough = n > 2, area = enough ? Geo.polyArea(draw.points) : 0;
      const text = !n ? (draw.trace ? 'Tryck på tomtens första hörn i fotot. Flytta med ett finger och nyp för att zooma.' : 'Tryck på kartan där det första hörnet ska vara.')
        : !enough ? 'Fortsätt med nästa hörn, runt i tur och ordning. En punkt går att dra om den hamnade fel.' : 'Tryck på den orange punkten eller på Klar när alla hörn är med.';
      return `${draw.trace ? '' : seg('data-map-draw', draw.type, Object.entries(FREE_FORM))}<p class="map-note" style="margin:${draw.trace ? 0 : 8}px 0 0">${text}</p>
        ${draw.trace ? '<p class="map-note" style="margin-top:4px">Norr antas vara uppåt i fotot.</p>' : enough ? `<div class="map-sides"><span>Yta <b>${n1(area)} m²</b></span></div>` : ''}
        <div class="map-btnrow">${btn('close', 'Avbryt')}${btn('undo', 'Ångra punkt', '', n ? '' : 'disabled')}${btn('drawdone', 'Klar', 'map-main', enough ? '' : 'disabled')}</div>`;
    }
    function traceSizeHtml() {
      const side = draw.known === 'side', n = draw.points.length;
      return `<p class="map-note map-note-first">Skriv ett mått du känner till, så får resten av tomten rätt storlek.${plot() ? ' Den nuvarande tomtgränsen ersätts. Lådor och andra objekt ligger kvar.' : ''}</p>${seg('data-map-known', draw.known, [['area', 'Tomtens yta'], ['side', 'En sida']])}
        <div class="map-fields">${side ? `<label><span class="map-cap">Sida (orange)</span><select class="map-field" data-map-traceside>${draw.points.map((_, i) => `<option value="${i}"${i === draw.side ? ' selected' : ''}>Hörn ${i + 1} till ${(i + 1) % n + 1}</option>`).join('')}</select></label>` : ''}
        <div class="${side ? '' : 'map-full'}">${textField('data-map-tracevalue data-map-enter="tracedone"', side ? 'Längd (m)' : 'Yta (m²)', draw.value || '')}</div></div>
        <p class="map-error" role="alert"></p><div class="map-btnrow">${btn('retrace', 'Ändra hörnen')}${btn('tracedone', 'Rita in tomten', 'map-main')}</div>`;
    }

    const PANELS = { // KARTA:karta-blad
      object: { title: objectTitle, html: objectHtml, snaps: ['peek', 'half', 'full'], label: 'Valt objekt' },
      layers: { title: () => 'Lager', html: layersHtml, snaps: ['peek', 'half', 'full'] },
      size: { title: () => 'Tomtens mått', html: sizeHtml, snaps: ['peek', 'half', 'full'] },
      corners: { title: () => (corners.id ? (onLine() ? 'Ändra punkter: ' : 'Ändra hörn: ') + Model.displayName(selected()) : 'Justera tomtgränsen'), html: cornersHtml },
      brush: { title: () => (brush.id ? 'Rita vidare: ' + Model.displayName(Model.getObject(S(), brush.id)) : 'Rita ' + PALETTE[brush.type].label.toLowerCase()), html: brushHtml, locked: true },
      draw: { title: () => (draw.trace ? 'Rita av tomten' : 'Rita fri form'), html: drawHtml, locked: true },
      tracesize: { title: () => 'Hur stor är tomten?', html: traceSizeHtml, locked: true }
    };
    // Things that are not grown in are mostly renamed and measured, so their name is a field from the start.
    function objectTitle() {
      const o = selected();
      return Model.isGrowing(o.type) ? Model.displayName(o) : fragment(`<input class="map-title" data-map-name aria-label="Namn" type="text" enterkeyhint="done" autocomplete="off" maxlength="40" value="${esc(Model.displayName(o))}">`);
    }

    function openPanel(kind) {
      leaveField(); clearTimeout(sheetTimer); sheetTimer = 0;
      const def = PANELS[kind], before = panel, p = { kind, h: null, part: null, grow: null, seen: null };
      if (kind !== 'object' && !(kind === 'corners' && corners.id)) setSel(null);
      if (kind !== 'corners') corners = null;
      if (kind !== 'draw' && kind !== 'tracesize') draw = null;
      if (kind !== 'brush') brush = null;
      if (kind !== 'object') placeOpen = false;
      panel = p;
      p.h = Sheet.open({
        id: 'map-panel-' + uid, title: def.title(), label: def.label, modal: false, dismissible: !def.locked, bottomOffset: options.bottomOffset, snaps: def.snaps,
        initial: def.snaps && (before && before.kind === kind ? before.h.snap() : 'half'),
        render(body) {
          p.grow = fragment('<div class="map-grow"></div>'); p.part = fragment('<div class="map-sheet"></div>');
          body.replaceChildren(p.grow, p.part);
          if (kind === 'object') renderGrow(p);
          p.part.innerHTML = def.html();
        },
        onSnap: () => { updateCover(); if (kind === 'object') ensureVisible(); drawAll(); },
        onClose: reason => { if (reason !== 'replace' && panel === p) panelClosed(p); }
      });
      if (panel !== p) return; // closed again while its content was built
      wireSheet(p.h.el);
      updateCover(); drawAll();
    }
    function closePanel() { if (panel && panel.h) panel.h.close(); }
    function panelClosed(p) {
      const refit = p.kind === 'size' || (p.kind === 'layers' && isFitted()) || (p.kind === 'corners' && !corners.id), traced = tracing();
      panel = null; corners = null; draw = null; brush = null; placeOpen = false; cover = 0; setSel(null);
      if (traced) jumpToFit(); else if (refit && plot()) fitView();
      drawAll();
    }
    // The part of the sheet that the screens fill in.
    function renderGrow(p, force) {
      const o = selected();
      if (!options.renderGrowing || !o || !Model.isGrowing(o.type) || p.rendering) return;
      const now = [o, S().boxes[o.id], S().done];
      if (!force && p.seen && now.every((v, i) => v === p.seen[i])) return;
      p.seen = now; p.rendering = true;
      const body = p.grow.parentElement, top = body ? body.scrollTop : 0;
      p.grow.replaceChildren();
      try { options.renderGrowing(p.grow, o.id, { refresh: () => { if (panel === p) { renderGrow(p, true); syncPanel(); } }, close: deselect }); } finally { p.rendering = false; }
      if (body && body.scrollTop !== top) body.scrollTop = top;
    }
    function syncPanel() {
      clearTimeout(syncTimer); syncTimer = 0;
      const p = panel; if (destroyed || !p || !p.h || editing() || (g && g.mode === 'brush')) return;
      if (p.kind === 'object') {
        const o = selected(); if (!o) return;
        if (Model.isGrowing(o.type)) renderGrow(p); else { p.grow.replaceChildren(); p.seen = null; }
        if (panel !== p) return;
        const field = p.h.el.querySelector('.map-title'), name = Model.displayName(o);
        if (!!field === Model.isGrowing(o.type)) p.h.setTitle(objectTitle());
        else if (!field) { if (p.h.el.querySelector('.sheet-h').textContent !== name) p.h.setTitle(name); } else if (field !== document.activeElement) field.value = name;
      }
      const next = p.part.cloneNode(false); next.innerHTML = PANELS[p.kind].html(); morph(p.part, next);
      updateCover(); drawAll();
    }
    // How much of the map the panel covers from below.
    function updateCover() {
      if (!panel || !panel.h || dodging) { cover = 0; return; }
      const el = panel.h.el, top = el.parentElement.clientHeight - (parseFloat(getComputedStyle(el).bottom) || 0) - panel.h.height();
      cover = clamp(root.getBoundingClientRect().bottom - top, 0, H);
    }
    function dodge(on) { dodging = on; if (panel && panel.h) panel.h.el.classList.toggle('sheet-dodge', on); updateCover(); }
    // Ends typing first, so that the field's value is saved to the object it belongs to.
    function leaveField() {
      const a = document.activeElement;
      if (a && a.matches('input, select, textarea') && [panel, modal].some(p => p && p.h && p.h.el.contains(a))) a.blur();
    }

    // ---------- Sheets that must be answered first ----------

    const setupChoices = () => [['newrect', 'rect', 'Rektangel', 'Skriv tomtens bredd och längd.'], ['picktrace', 'photo', 'Rita av från flygfoto', 'Välj en bild i telefonen och tryck ut hörnen.'], ['newcode', 'cloud', 'Hämta färdig tomt', 'För dig som har en tomtkod.']]
      .map(([a, i, t, d]) => `<button type="button" data-map-a="${a}">${icon(i)}<span><b>${t}</b><small>${d}</small></span></button>`).join('');
    const menuRow = (a, t, d = '') => `<button type="button" class="map-row" data-map-a="${a}"><span>${t}${d ? `<small>${d}</small>` : ''}</span>${icon('next')}</button>`;
    function typeIcon(k) {
      const t = PALETTE[k], scale = 28 / Math.max(t.w || 0, t.l || 0, 1.6), w = Math.max(t.w * scale, 7), l = t.l * scale;
      const shape = t.shape === 'circle' ? `<circle class="map-o map-t-${k}" cx="17" cy="17" r="${k === 'trad' ? 15 : k === 'buske' ? 11 : 9}"/>` : `<rect class="map-o map-t-${k}" x="${17 - w / 2}" y="${17 - l / 2}" width="${w}" height="${l}" rx="1.500"/>`;
      return `<svg viewBox="0 0 34 34" aria-hidden="true">${shape}${k === 'trad' ? '<circle class="map-trunk" cx="17" cy="17" r="2.500"/>' : ''}${k === 'buske' ? '<circle class="map-berry" cx="14" cy="14" r="1.800"/><circle class="map-berry" cx="21" cy="16" r="1.800"/><circle class="map-berry" cx="17" cy="22" r="1.800"/>' : ''}</svg>`;
    }
    const replaceNote = () => (plot() ? '<p class="map-note map-note-first">Den nuvarande tomtgränsen ersätts. Lådor och andra objekt ligger kvar och kan flyttas efteråt.</p>' : '');
    const MODALS = { // KARTA:karta-dialoger
      add: () => ['Lägg till', `<div class="map-palette">${Object.entries(PALETTE).map(([k, t]) => `<button type="button" data-map-add="${k}">${typeIcon(k)}<span><b>${t.label}</b><small>${t.line ? 'Ritas för hand' : (t.shape === 'circle' ? 'Ø ' + n1(2 * t.r) : n1(t.w) + ' × ' + n1(t.l)) + ' m'}</small></span></button>`).join('')}
        <button type="button" class="map-full" data-map-a="freeform"><svg viewBox="0 0 34 34" aria-hidden="true"><path class="map-o map-t-altan" d="M4 12L17 4l13 9-4 16H9z"/></svg><span><b>Rita fri form</b><small>Tryck ut hörnen på en byggnad, altan, grusyta eller bädd</small></span></button></div>`],
      menu: () => ['Meny', menuRow('setup', 'Tomt och mått', 'Tomtens storlek, gräns och nya tomter') + menuRow('help', 'Så fungerar kartan')],
      help: () => ['Så fungerar kartan', `<p class="map-note map-note-first">Dra med ett finger för att flytta kartan och nyp med två fingrar för att zooma. Dubbeltryck zoomar in.</p>
        <p class="map-note">Tryck på en låda eller något annat för att välja det. Dra sedan i det för att flytta det, eller i de vita punkterna för att ändra storlek.</p><p class="map-note">Grus/gång och häck ritas med fingret efter att du har valt dem under Lägg till.</p><p class="map-note">Kompassen växlar mellan norr uppåt och tomten upprätt. Ångra tar tillbaka det senaste du gjorde, även grödor.</p>`],
      setup: () => ['Tomt och mått', (plot() ? menuRow('size', 'Tomtens mått', `${m2(Model.plotArea(plot()))}, latitud ${n1(plot().latitude)}`) + menuRow('plotcorners', 'Justera tomtgränsen', 'Flytta, lägg till eller ta bort hörn') + '<h3>Byt tomt</h3>' : '') + `<div class="map-choice">${setupChoices()}</div>`],
      rect: () => ['Rektangel', `${replaceNote()}<div class="map-fields">${textField('data-map-rect="w" data-map-enter="rectdone"', 'Bredd, väst till öst (m)', '')}${textField('data-map-rect="l" data-map-enter="rectdone"', 'Längd, syd till norr (m)', '')}</div>
        <p class="map-note">Hörnen går att justera efteråt om tomten är sned.</p><p class="map-error" role="alert"></p>${btn('rectdone', 'Rita in tomten', 'map-main map-wide')}`],
      code: () => ['Hämta färdig tomt', `${textField('data-map-code data-map-enter="fetchcode" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="60"', 'Tomtkod', '', '')}<p class="map-note">Du får se vad som ändras innan något byts ut.</p><p class="map-error" role="alert"></p>${btn('fetchcode', 'Hämta', 'map-main map-wide')}`],
      template: ({ summary }) => [summary.plotName || 'Färdig tomt', `<p style="margin:0">${esc(summary.text)}</p>${summary.kept.length ? `<h3>Dina lådor får platserna</h3><div class="map-sides" style="margin-top:0">${summary.kept.map(k => `<span>${k.name === k.slot ? `<b>${esc(k.name)}</b>` : `${esc(k.name)} <b>→ ${esc(k.slot)}</b>`}</span>`).join('')}</div>` : ''}
        <div class="map-btnrow">${btn('closemodal', 'Avbryt')}${btn('usetemplate', 'Använd tomten', 'map-main')}</div>`],
      confirm: ({ title, text, yes }) => [title, `<p style="margin:0">${esc(text)}</p><div class="map-btnrow">${btn('closemodal', 'Avbryt')}${btn('confirmed', yes, 'map-danger map-main')}</div>`]
    };
    function openModal(kind, data = {}) {
      leaveField();
      const [title, content] = MODALS[kind](data), m = { kind, data };
      m.h = Sheet.open({ id: 'map-modal-' + uid, title, content: `<div class="map-sheet">${content}</div>`, onClose: () => { if (modal === m) { modal = null; if (data.cancelled && !data.answered) data.cancelled(); } } });
      modal = m; wireSheet(m.h.el);
    }
    const closeModal = () => { if (modal) modal.h.close(); };
    const field = q => modal && modal.h.el.querySelector(q);
    function showError(text) { const p = (modal || panel).h.el.querySelector('.map-error'); if (p) p.textContent = text; else toast(text); }
    // Asks before crops and diary entries are lost. `run(force)` returns a result from Model.
    function withConfirm(run, title, yes, done, cancelled) { // KARTA:karta-bekrafta
      const first = run(false);
      if (first.reason !== 'has-crops') { done(apply(first)); return; }
      const data = { title, text: first.message, yes, cancelled, run: () => done(apply(run(true))) };
      openModal('confirm', data);
    }

    // ---------- Actions ----------

    function setLayer(name, on) {
      if (!(name in layers) || name === 'opacity') return;
      if (name === 'north') { setNorth(!!on); return; }
      layers[name] = !!on; savePrefs(); drawAll(); syncPanel();
    }
    function setNorth(on) {
      finishAnim();
      const zoomedIn = view.z > fitTarget(view.rot).z * 1.25;
      layers.north = on;
      animateTo(zoomedIn ? { ...view, rot: wantedRot() } : fitTarget());
      savePrefs(); toast(on ? 'Norr är uppåt' : 'Tomten står upprätt'); syncPanel();
    }
    function add(type) {
      const p = toWorld(W / 2, (H - cover) / 2), r = apply(Model.addObject(S(), type, p[0], p[1]));
      closeModal(); if (r.ok) select(r.id);
    }
    // Drawing mode for the types marked `line`. With an id only that path is continued.
    function startBrush(type, id = null) { // KARTA:karta-pensel
      closeModal(); closePanel(); setSel(null);
      brush = { type, id, w: PALETTE[type].w, start: S() };
      openPanel('brush');
    }
    // The width of the lines to come, or of the line that is being continued.
    function setBrushWidth(v, key) {
      if (!(v > 0)) { toast('Skriv ett mått i meter, till exempel 1,2'); return; }
      if (brush.id) { apply(Model.setDimension(S(), brush.id, 'w', v), key); return; }
      brush.w = clamp(Math.round(v * 100) / 100, ...Model.PATH_WIDTH); syncPanel();
    }
    function startDraw(state) { // KARTA:karta-fri-form
      closeModal(); closePanel(); setSel(null);
      draw = { points: [], known: 'area', side: 0, value: '', ...state };
      openPanel('draw'); if (draw.trace) jumpToFit();
    }
    function finishDraw() {
      if (!Geo.isSimple(draw.points)) { toast('Sidorna får inte korsa varandra. Dra i en punkt eller ångra.'); return; }
      if (draw.trace) { openPanel('tracesize'); fitView(); return; }
      const r = apply(Model.addPolygon(S(), draw.type, draw.points));
      if (r.ok) select(r.id);
    }
    function startCorners(id) { // KARTA:karta-horn
      corners = { id, pick: null };
      openPanel('corners');
      if (id) { const s = Geo.size(selected()); centreOn(selected(), Math.min(W - 90, Math.max(H - cover - 130, 80)) / Math.max(s.w, s.l)); } else fitView();
    }
    const middleOf = state => { const b = Geo.boundsOf(state.objects.flatMap(o => { const q = Geo.bbox(o); return [[q.x0, q.y0], [q.x1, q.y1]]; })); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };
    // The new plot lies over the old one, or over the objects if there was none.
    function usePlot(next) { // KARTA:karta-ny-tomt
      const s = S(), at = s.plot ? Geo.centroid(s.plot.outline) : s.objects.length ? middleOf(s) : null;
      const r = apply(Model.setPlot(s, at ? Model.centrePlot(next, at) : next));
      closeModal(); closePanel(); jumpToFit(); loadPhoto();
      tell(r, 'Tomten är inritad', true);
      return r;
    }
    function finishTrace() {
      const v = parseNum(draw.value), known = draw.known === 'side' ? { sideM: [draw.side, v] } : { areaM2: v }, { trace } = draw;
      if (plot()) known.latitude = plot().latitude;
      const r = v > 0 && Model.plotFromPhotoCorners(draw.points.map(p => [p[0], -p[1]]), known, trace.w, trace.h);
      if (!r) { showError('Skriv måttet med siffror, till exempel ' + (draw.known === 'side' ? '25,5' : '1 200') + '.'); return; }
      const area = Model.plotArea(r.plot);
      if (area < 10 || area > 1e6) { showError(`Då blir tomten ${m2(area)}. Kontrollera måttet.`); return; }
      layers.photo = true;
      if (usePlot(r.plot).ok) keepPhoto(trace);
    }

    // Reads tomter/<code>.json and shows what it would change (B18).
    async function fetchTemplate() { // KARTA:karta-tomtkod
      const code = field('[data-map-code]').value.trim().toLowerCase(), m = modal, button = field('[data-map-a=fetchcode]');
      if (!/^[a-z0-9-]+$/.test(code)) { showError(code ? 'Koden har bara bokstäverna a–z, siffror och bindestreck.' : 'Skriv tomtkoden först.'); return; }
      showError(''); button.disabled = true; button.textContent = 'Hämtar …';
      let template = null, problem = '';
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
      try {
        const r = await fetch(new URL(`tomter/${code}.json`, SITE_ROOT), { signal: stop.signal });
        if (r.status === 404) problem = `Det finns ingen tomt med koden ${code}.`;
        else if (!r.ok) problem = 'Tomten kunde inte hämtas just nu. Försök igen senare.';
        else { const text = await r.text(); try { template = JSON.parse(text); } catch (e) { problem = 'Tomtmallen kunde inte läsas.'; } }
      } catch (e) { problem = 'Tomten kunde inte hämtas. Kontrollera att telefonen har internet.'; }
      clearTimeout(timer);
      if (modal !== m || destroyed) return; // the user has closed the sheet
      const dry = template && Model.applyPlotTemplate(S(), template, { dryRun: true });
      if (!problem && !dry.ok) problem = dry.message;
      if (problem) { showError(problem); button.disabled = false; button.textContent = 'Hämta'; return; }
      openModal('template', { template, summary: dry.summary });
    }
    function applyTemplate() {
      const r = apply(Model.applyPlotTemplate(S(), modal.data.template));
      closeModal(); closePanel(); if (!r.ok) return;
      jumpToFit(); loadPhoto(); tell(r, 'Tomten är hämtad', true);
    }

    // ---------- Photo layer ----------

    const fitsPlot = (w, h, f) => Math.abs(w / h / (f.w / f.h) - 1) < 0.03;
    // Pictures of plots that have been replaced are kept only as long as undo can bring the plot back.
    function tidyPhotos() {
      if (tidied || !plot() || !plot().photo) return;
      tidied = true; const key = photoKey(plot().photo);
      photoStore(photoDb, true, s => { const q = s.getAllKeys(); q.onsuccess = () => q.result.filter(k => k !== key).forEach(k => s.delete(k)); return q; });
    }
    // Finds the stored picture for the current plot, if there is one.
    async function loadPhoto() {
      const f = plot() && plot().photo, key = f && photoKey(f);
      if (photo && photo.key === key) return;
      photo = null; drawAll();
      if (!key) return;
      if (!photos.has(key)) { const r = await photoStore(photoDb, false, s => s.get(key)); if (r.ok && r.value) photos.set(key, r.value); }
      const url = photos.get(key); if (!url || destroyed) return;
      const i = await loadImage(url).catch(() => null);
      const now = plot() && plot().photo; if (destroyed || !now || photoKey(now) !== key) return;
      if (!i) { toast('Det sparade flygfotot gick inte att visa.'); return; }
      photo = { key, url, fits: fitsPlot(i.naturalWidth, i.naturalHeight, now) }; drawAll(); syncPanel();
    }
    async function keepPhoto({ url, w, h }) {
      const f = plot().photo, key = photoKey(f);
      photos.set(key, url); photo = { key, url, fits: fitsPlot(w, h, f) }; layers.photo = true; savePrefs(); drawAll(); syncPanel();
      const r = await photoStore(photoDb, true, s => s.put(url, key));
      if (!destroyed && !r.ok) toast('Fotot visas nu, men kunde inte sparas till nästa gång.');
      return r.ok;
    }
    let filePurpose = '';
    function pickFile(purpose) { filePurpose = purpose; fileInput.click(); }
    listen(fileInput, 'change', async () => {
      const file = fileInput.files[0], purpose = filePurpose; fileInput.value = ''; if (!file) return;
      try {
        const p = await readPhoto(file); if (destroyed) return;
        if (purpose === 'trace') startDraw({ trace: p });
        else if (plot() && plot().photo) { if (await keepPhoto(p)) toast('Fotot ligger på kartan'); }
      } catch (e) { toast(e.message); }
    });
    async function dropPhoto() {
      const { key } = photo; photo = null; photos.delete(key); layers.photo = false; savePrefs(); drawAll(); syncPanel();
      const r = await photoStore(photoDb, true, s => s.delete(key));
      if (!destroyed) toast(r.ok ? 'Fotot är borttaget från enheten' : 'Fotot kunde inte tas bort från enheten.');
    }
    function locate() {
      const failed = () => toast('Platsen kunde inte hämtas. Skriv latituden i stället.');
      if (!navigator.geolocation) { failed(); return; }
      navigator.geolocation.getCurrentPosition(q => { if (!destroyed && plot()) tell(apply(Model.setLatitude(S(), Math.round(q.coords.latitude * 100) / 100)), 'Latituden är hämtad'); }, failed, { timeout: 15000 });
    }

    const ACTIONS = {
      undo, layers: () => { const whole = isFitted(); openPanel('layers'); if (whole) fitView(); }, menu: () => openModal('menu'), north: () => setNorth(!layers.north), zoomin: () => zoomBy(1.6), zoomout: () => zoomBy(1 / 1.6), fit: fitView,
      add: () => openModal('add'), close: () => closePanel(), closemodal: closeModal, help: () => openModal('help'), setup: () => openModal('setup'),
      place: () => { placeOpen = !placeOpen; syncPanel(); if (placeOpen) { const b = panel.h.body; b.scrollTop += Math.max(0, panel.part.getBoundingClientRect().top - b.getBoundingClientRect().top - 60); } },
      rotl: () => apply(Model.rotateObject(S(), sel, -1), sel + 'rot'), rotr: () => apply(Model.rotateObject(S(), sel, 1), sel + 'rot'),
      duplicate: () => { const r = apply(Model.duplicateObject(S(), sel)); if (r.ok) select(r.id); },
      delete: () => {
        const id = sel, name = Model.displayName(selected());
        withConfirm(force => Model.deleteObject(S(), id, { force }), `Ta bort ${name}?`, 'Ta bort ändå', r => { if (r.ok) { deselect(); tell(r, name + ' är borttagen', true); } });
      },
      confirmed: () => { const { data } = modal; data.answered = true; closeModal(); data.run(); },
      objectcorners: () => startCorners(sel), plotcorners: () => { closeModal(); startCorners(null); },
      dropcorner: () => { const { id, pick } = corners; if (apply(id ? Model.removeCorner(S(), id, pick) : Model.removePlotCorner(S(), pick)).ok) { corners.pick = null; drawAll(); syncPanel(); } },
      drawon: () => startBrush(selected().type, sel), straight: () => add(brush.type), brushdone: () => { if (brush.id) select(brush.id); else closePanel(); },
      cornersdone: () => { if (corners.id) select(corners.id); else closePanel(); },
      freeform: () => startDraw({ type: 'altan' }), drawdone: finishDraw, retrace: () => { openPanel('draw'); fitView(); }, tracedone: finishTrace,
      size: () => { closeModal(); sizeSide = plot().roadSide || 0; openPanel('size'); fitView(); }, locate,
      newrect: () => openModal('rect'), newcode: () => openModal('code'), picktrace: () => pickFile('trace'),
      rectdone: () => {
        const p = Model.newRectPlot(parseNum(field('[data-map-rect=w]').value), parseNum(field('[data-map-rect=l]').value), plot() ? plot().latitude : undefined);
        if (p) usePlot(p); else showError('Skriv bredd och längd i meter, mellan 1 och 1 000.');
      },
      fetchcode: fetchTemplate, usetemplate: applyTemplate, pickphoto: () => pickFile('layer'), dropphoto: dropPhoto
    };

    function onClick(e) {
      const b = e.target.closest('button'); if (!b || b.disabled || b.closest('.map-grow')) return;
      const d = b.dataset;
      if (d.mapA) { leaveField(); ACTIONS[d.mapA](); return; }
      if (d.mapAdd) { if (PALETTE[d.mapAdd].line) startBrush(d.mapAdd); else add(d.mapAdd); } else if (d.mapStep === 'brush') { leaveField(); setBrushWidth(Math.max(0.1, Math.round((brushWidth() + Number(d.by)) * 10) / 10), 'brush'); }
      else if (d.mapStep) {
        leaveField(); const o = selected(), s = Geo.size(o), key = d.mapStep, now = key === 'height' ? Sun.heightOf(o) : key === 'l' ? s.l : o.shape === 'path' ? o.w : s.w;
        apply(Model.setDimension(S(), sel, key, Math.max(0.1, Math.round((now + Number(d.by)) * 10) / 10)), sel + key);
      } else if (d.mapLayer) setLayer(d.mapLayer, !layers[d.mapLayer]);
      else if (d.mapNorth) setNorth(d.mapNorth === '1');
      else if (d.mapDraw) { draw.type = d.mapDraw; syncPanel(); } else if (d.mapKnown) { leaveField(); draw.known = d.mapKnown; draw.value = ''; syncPanel(); drawAll(); }
    }
    listen(root, 'click', onClick);
    function onChange(e) {
      const i = e.target, d = i.dataset, o = selected(); if (i.closest('.map-grow')) return;
      if (d.mapDim === 'brush') { if (brush) { setBrushWidth(parseNum(i.value)); i.value = n2(brushWidth()); } return; }
      if ('mapName' in d && o) { const r = apply(Model.renameObject(S(), sel, i.value)); if (!r.ok) i.value = Model.displayName(o); } else if ('mapType' in d) {
        i.blur(); const type = i.value, name = Model.displayName(o);
        withConfirm(force => Model.changeType(S(), sel, type, { force }), `Byta typ på ${name}?`, 'Byt ändå', () => {}, () => { i.value = selected().type; });
      } else if ('mapSpecies' in d) { const [kind, species] = i.value.split(':'); apply(Model.setSpecies(S(), sel, species, kind)); } else if (d.mapDim && o) {
        const v = parseNum(i.value), r = apply(v > 0 ? Model.setDimension(S(), sel, d.mapDim, v) : { ok: false, message: 'Skriv ett mått i meter, till exempel 1,2' });
        const q = r.ok ? selected() : o, s = Geo.size(q); i.value = d.mapDim === 'height' ? n2(Sun.heightOf(q)) : nd(q, d.mapDim === 'l' ? s.l : q.shape === 'path' ? q.w : s.w);
      } else if (d.mapSize) {
        const v = parseNum(i.value), r = apply(d.mapSize === 'area' ? Model.setPlotArea(S(), v) : Model.setPlotSide(S(), sizeSide, v));
        i.value = d.mapSize === 'area' ? Math.round(Model.plotArea(plot())) : n1(Model.sideLength(plot(), sizeSide)); if (r.ok) savePrefsSoon();
      } else if ('mapSide' in d) { sizeSide = Number(i.value); syncPanel(); } else if ('mapLatitude' in d) { apply(Model.setLatitude(S(), parseNum(i.value))); i.value = n2(plot().latitude); } else if ('mapSundate' in d) { if (i.value) sunDate = i.value; else i.value = sunDate; drawAll(); syncPanel(); } else if ('mapTraceside' in d) { draw.side = Number(i.value); drawAll(); }
    }
    function onInput(e) {
      const i = e.target, d = i.dataset;
      if ('mapOpacity' in d) { layers.opacity = i.value / 100; const image = $('[data-map=photo]'); if (image) image.setAttribute('opacity', layers.opacity); savePrefsSoon(); } else if ('mapSunhour' in d) { sunHour = Number(i.value); drawAll(); if (!syncTimer) syncTimer = setTimeout(syncPanel, 60); } else if ('mapTracevalue' in d) draw.value = i.value;
    }
    function wireSheet(el) {
      el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('input', onInput);
      el.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || !e.target.matches('input') || e.target.closest('.map-grow')) return;
        const next = e.target.dataset.mapEnter; e.target.blur(); if (next) ACTIONS[next]();
      });
    }

    let toastTimer = 0;
    function toast(text, withUndo) {
      const r = root.getBoundingClientRect(); clearTimeout(toastTimer);
      toastEl.style.left = r.left + 10 + 'px'; toastEl.style.top = r.top + 68 + 'px'; toastEl.style.maxWidth = Math.min(420, Math.max(r.width - 84, 200)) + 'px';
      toastEl.innerHTML = `<span>${esc(text)}</span>${withUndo ? '<button type="button">Ångra</button>' : ''}`; toastEl.classList.add('map-toast-on');
      toastTimer = setTimeout(() => toastEl.classList.remove('map-toast-on'), withUndo ? 6000 : Math.max(2400, text.length * 70));
    }
    listen(toastEl, 'click', e => { if (e.target.closest('button')) undo(); });

    // ---------- Size, start and end ----------

    function measure() { W = root.clientWidth; H = root.clientHeight; }
    function onResize() {
      if (destroyed) return;
      const w0 = W, h0 = H; measure();
      if (!W || !H) { W = w0; H = h0; return; } // hidden: keep the last size
      const typing = document.activeElement && document.activeElement.matches('input');
      updateCover();
      if (needsFit) { needsFit = false; view = fitTarget(); } else if (w0 && !typing && (Math.abs(W - w0) > 40 || Math.abs(H - h0) > 160)) view = fitTarget();
      if (whenSized) { setTimeout(whenSized); whenSized = null; }
      drawAll();
    }
    const observer = new ResizeObserver(onResize); observer.observe(root);
    listen(window, 'pagehide', () => { if (prefTimer) savePrefs(); });
    lastOutline = plot() && plot().outline;
    loadPrefs(); onResize(); flush(); loadPhoto(); tidyPhotos();

    function settle() {
      finishAnim(); if (sheetTimer) { clearTimeout(sheetTimer); openObject(); finishAnim(); }
      if (syncTimer) syncPanel(); updateCover(); Sheet.settle(); flush();
    }
    return {
      // Selects, opens the sheet and puts the object in the middle of what is left of the map.
      select(id) {
        if (!Model.getObject(S(), id)) return false;
        if (!W) { whenSized = () => { if (!destroyed) this.select(id); }; return true; }
        select(id); centreOn(selected()); return true;
      },
      deselect, fit: () => fitView(), setLayer, openSetup: () => openModal('setup'),
      // For changes the store does not tell about: the date, the status or a container that has been shown again.
      refresh() { statuses = new Map(); sunImage = null; onResize(); if (panel && panel.kind === 'object') renderGrow(panel, true); syncPanel(); },
      destroy() {
        if (destroyed) return;
        leaveField(); if (prefTimer) savePrefs();
        closeModal(); closePanel(); destroyed = true;
        [sheetTimer, syncTimer, toastTimer, prefTimer].forEach(clearTimeout); cancelAnimationFrame(raf); cancelAnimationFrame(panRaf); anim = null;
        unsubscribe(); observer.disconnect(); signal.abort(); root.remove(); toastEl.remove();
        if (madeRelative) container.style.position = '';
      },
      // For the self-test and scripted states only.
      debug: {
        root, toast: toastEl, settle, toScreen, toWorld, autoPan, startDraw, openPanel, openModal, act: name => ACTIONS[name](),
        handles: () => (corners ? cornerPoints().map(p => ({ p: toScreen(p[0], p[1]) })) : handles(selected())), midPoints: () => midPoints(cornerPoints().map(p => toScreen(p[0], p[1]))), box: id => screenBox(Model.getObject(S(), id)),
        setPhoto: async url => { const i = await loadImage(url); return keepPhoto({ url, w: i.naturalWidth, h: i.naturalHeight }); }, tracePhoto: async url => { const i = await loadImage(url); startDraw({ trace: { url, w: i.naturalWidth, h: i.naturalHeight } }); },
        setSun: (date, hour) => { sunDate = date; sunHour = hour; setLayer('sun', true); }, setView: v => { finishAnim(); Object.assign(view, v); drawAll(); }, savePrefs,
        get view() { return { ...view }; }, get size() { return [W, H]; }, get cover() { return cover; }, get mode() { return mode(); }, get sel() { return sel; }, get layers() { return { ...layers }; },
        get panel() { return panel; }, get modal() { return modal; }, get draw() { return draw; }, get brush() { return brush; }, get stroke() { return g && g.mode === 'brush' ? g.stroke : null; }, get corners() { return corners; }, get photo() { return photo; }, get sun() { return sunImage; }
      }
    };
  }

  return { mount };
})();
