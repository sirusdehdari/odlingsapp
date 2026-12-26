// Sun and shade on the metre model. Deliberately approximate: only latitude is known, so "solar
// hour" means hours counted with 12 at solar noon, not clock time, and the seasonal figures come
// from a handful of representative dates and hours. Always present the results as estimates.
// Depends on Geo.
const Sun = (() => { // KARTA:sol
  const SAMPLE_DAYS = [105, 135, 166, 196, 227, 258]; // about the 15th of April to September
  const SAMPLE_HOURS = [8, 10, 12, 14, 16, 18];
  const MIN_ELEVATION_DEG = 5; // lower light is too grazing to matter for plants
  // Used when an object has no height of its own. Types not listed cast no shade without a height.
  const DEFAULT_HEIGHT = { buske: 1.2, trad: 3, byggnad: 3, hack: 3 }; // KARTA:sol-hojder
  const BUCKET_LABEL = { sol: 'Full sol', halvskugga: 'Halvskugga', skugga: 'Skugga' };

  const declination = doy => 23.45 * Geo.RAD * Math.sin(2 * Math.PI * (284 + doy) / 365);

  // Standard low-precision formulas. Azimuth is a compass bearing.
  function position(latDeg, doy, solarHour) { // KARTA:sol-lage
    const lat = latDeg * Geo.RAD, decl = declination(doy);
    const hourAngle = (solarHour - 12) * 15 * Geo.RAD;
    const sinElev = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
    const elevation = Math.asin(Geo.clamp(sinElev, -1, 1));
    const cosElev = Math.cos(elevation);
    let azimuth = 0;
    if (cosElev > 0.0001) {
      azimuth = Math.acos(Geo.clamp((Math.sin(decl) - Math.sin(elevation) * Math.sin(lat)) / (cosElev * Math.cos(lat)), -1, 1));
      if (hourAngle > 0) azimuth = 2 * Math.PI - azimuth; // afternoon: the west side
    }
    return { elevationDeg: elevation / Geo.RAD, azimuthDeg: azimuth / Geo.RAD };
  }

  function dayLength(latDeg, doy) {
    const cosH0 = Geo.clamp(-Math.tan(latDeg * Geo.RAD) * Math.tan(declination(doy)), -1, 1);
    return 2 * Math.acos(cosH0) / Geo.RAD / 15;
  }

  // Counted in UTC so that the switch to summer time does not shift the day.
  function dayOfYear(date) {
    return Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000);
  }

  function heightOf(o) {
    return Number.isFinite(o.height) ? o.height : (DEFAULT_HEIGHT[o.type] || 0);
  }

  // Every object that casts shade, wherever it stands: a neighbour's house outside the plot counts.
  function casters(state, exceptId) {
    return state.objects
      .filter(o => o.id !== exceptId && heightOf(o) > 0)
      .map(o => ({ object: o, height: heightOf(o), box: Geo.bbox(o), poly: o.shape === 'circle' ? null : Geo.footprint(o) }));
  }

  // A point is shaded when the line toward the sun, as long as the object's shadow, meets its footprint.
  function isShaded(casterList, p, pos) { // KARTA:sol-skuggtest
    const perMetre = 1 / Math.tan(pos.elevationDeg * Geo.RAD), dir = Geo.fromFrame(0, 1, pos.azimuthDeg);
    return casterList.some(c => {
      const len = c.height * perMetre, q = [p[0] + dir[0] * len, p[1] + dir[1] * len], b = c.box;
      if (Math.max(p[0], q[0]) < b.x0 || Math.min(p[0], q[0]) > b.x1 || Math.max(p[1], q[1]) < b.y0 || Math.min(p[1], q[1]) > b.y1) return false;
      return Geo.segmentHits(c.object, p, q, c.poly);
    });
  }

  const tooLow = pos => pos.elevationDeg <= MIN_ELEVATION_DEG;

  // 'sol', 'skugga' or 'natt' (sun below the useful height) for one point at one moment.
  function at(state, point, date, solarHour, exceptId) { // KARTA:sol-punkt
    if (!state.plot) return null;
    const pos = position(state.plot.latitude, dayOfYear(date), solarHour);
    if (tooLow(pos)) return 'natt';
    return isShaded(casters(state, exceptId), point, pos) ? 'skugga' : 'sol';
  }

  // Map layer for one moment. Square cells of stepM metres, row 0 southernmost, column 0 westernmost.
  // values[row * cols + col] is as in at(), or null for cells that do not reach the plot.
  function raster(state, date, solarHour, stepM = 0.5) { // KARTA:sol-raster
    if (!state.plot) return null;
    const outline = state.plot.outline, b = Geo.boundsOf(outline);
    const pos = position(state.plot.latitude, dayOfYear(date), solarHour);
    const night = tooLow(pos), list = night ? [] : casters(state);
    const cols = Math.ceil((b.x1 - b.x0) / stepM), rows = Math.ceil((b.y1 - b.y0) / stepM);
    const values = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const p = [b.x0 + (col + 0.5) * stepM, b.y0 + (row + 0.5) * stepM];
        if (Geo.polyDistance(outline, p) > stepM * Math.SQRT1_2) values.push(null);
        else values.push(night ? 'natt' : isShaded(list, p, pos) ? 'skugga' : 'sol');
      }
    }
    return { x0: b.x0, y0: b.y0, step: stepM, cols, rows, values, elevationDeg: pos.elevationDeg, azimuthDeg: pos.azimuthDeg };
  }

  function bucketFor(litFraction) {
    if (litFraction >= 0.7) return 'sol';
    return litFraction >= 0.3 ? 'halvskugga' : 'skugga';
  }

  // Points spread over the footprint, at least 3 x 3 and about one per metre for long objects.
  function samplePoints(o) {
    const { w, l } = Geo.size(o), n = v => Geo.clamp(Math.ceil(v), 3, 8), nw = n(w), nl = n(l), points = [];
    for (let i = 0; i < nw; i++) {
      for (let j = 0; j < nl; j++) {
        const p = Geo.local(o, w * ((i + 0.5) / nw - 0.5), l * ((j + 0.5) / nl - 0.5));
        if (Geo.contains(o, p)) points.push(p);
      }
    }
    return points.length ? points : [[o.x, o.y]];
  }

  // States are never changed in place, so a list of objects always gives the same shade. Planting a
  // crop or ticking off a task keeps the list and with it the remembered values.
  const remembered = new WeakMap();

  // Seasonal average over the footprint (April to September): { litFraction, approxHours, bucket }.
  // Null without a plot.
  function seasonFor(state, object) { // KARTA:sol-sasong
    if (!state.plot) return null;
    if (!remembered.has(state.objects)) remembered.set(state.objects, new Map());
    const cache = remembered.get(state.objects), hit = cache.get(object);
    if (hit && hit.latitude === state.plot.latitude) return hit.value;
    const value = seasonValue(state, object);
    cache.set(object, { latitude: state.plot.latitude, value });
    return value;
  }

  function seasonValue(state, object) {
    const lat = state.plot.latitude;
    const suns = SAMPLE_DAYS.flatMap(d => SAMPLE_HOURS.map(h => position(lat, d, h))).filter(p => !tooLow(p));
    if (!suns.length) return { litFraction: 0, approxHours: 0, bucket: 'skugga' };
    const list = casters(state, object.id), points = samplePoints(object);
    const lit = points.reduce((n, p) => n + suns.filter(s => !isShaded(list, p, s)).length, 0);
    const litFraction = lit / (points.length * suns.length);
    const avgDay = SAMPLE_DAYS.reduce((sum, d) => sum + dayLength(lat, d), 0) / SAMPLE_DAYS.length;
    return { litFraction, approxHours: Math.round(litFraction * avgDay * 2) / 2, bucket: bucketFor(litFraction) };
  }

  return { BUCKET_LABEL, DEFAULT_HEIGHT, position, dayLength, dayOfYear, heightOf, casters, isShaded, at, raster, bucketFor, samplePoints, seasonFor };
})();
