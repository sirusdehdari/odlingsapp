// Geometry for the plot map. Lengths in metres, x east, y north, points as [x, y].
// Angles are compass bearings in degrees (0 = north, 90 = east). An object's `rot` is the bearing
// of its own "up" direction, so a rectangle's l side runs along `rot` and its w side across it.
//
// Object shapes: rect { x, y, w, l, rot }, circle { x, y, r } and poly { x, y, rot, points },
// where points are metres in the object's own frame relative to its centre (x, y).
const Geo = (() => { // KARTA:geo
  const RAD = Math.PI / 180;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const snap = v => Math.round(v * 10) / 10;
  const tidy = v => Math.round(v * 1e5) / 1e5 || 0; // "|| 0" turns -0 into 0
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const normDeg = d => ((d % 360) + 360) % 360;
  const bearing = (from, to) => normDeg(Math.atan2(to[0] - from[0], to[1] - from[1]) / RAD);

  // ---------- Rotated frames ----------

  // Components of a world vector along "right" and "up" when `deg` points up.
  function toFrame(x, y, deg) { // KARTA:geo-ram
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    return [x * c - y * s, x * s + y * c];
  }
  function fromFrame(right, up, deg) {
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    return [right * c + up * s, -right * s + up * c];
  }
  // World position of a point given in an object's own frame, and back.
  function local(o, right, up) {
    const v = fromFrame(right, up, o.rot || 0);
    return [o.x + v[0], o.y + v[1]];
  }
  const toLocal = (o, p) => toFrame(p[0] - o.x, p[1] - o.y, o.rot || 0);

  // ---------- Polygons ----------

  function signedArea(poly) {
    return poly.reduce((sum, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2;
  }
  const polyArea = poly => Math.abs(signedArea(poly)); // KARTA:geo-yta

  function centroid(poly) {
    const a = signedArea(poly);
    let x = 0, y = 0;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], c = p[0] * q[1] - q[0] * p[1];
      x += (p[0] + q[0]) * c;
      y += (p[1] + q[1]) * c;
    });
    return [x / (6 * a), y / (6 * a)];
  }

  function boundsOf(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }

  function inPoly(p, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  const edges = poly => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  function pointToSegment(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1) : 0;
    const ex = p[0] - a[0] - t * dx, ey = p[1] - a[1] - t * dy;
    return Math.sqrt(ex * ex + ey * ey); // much faster than Math.hypot, and called for every ray
  }

  function segmentsCrossProperly(a, b, c, d) {
    return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
  }
  // Touching counts as meeting.
  function segmentsMeet(a, b, c, d) {
    if (segmentsCrossProperly(a, b, c, d)) return true;
    return pointToSegment(a, c, d) < 1e-9 || pointToSegment(b, c, d) < 1e-9 || pointToSegment(c, a, b) < 1e-9 || pointToSegment(d, a, b) < 1e-9;
  }

  // True for a polygon with an area whose sides do not cross each other. Corners may touch.
  function isSimple(poly) {
    if (!Array.isArray(poly) || poly.length < 3 || polyArea(poly) < 0.01) return false;
    const e = edges(poly);
    return !e.some((s, i) => e.some((t, j) => j > i && segmentsCrossProperly(s[0], s[1], t[0], t[1])));
  }

  // Bearing of a polygon's long axis, chosen among the two directions so that north is most "up"
  // (the result lies in 270..360 or 0..90). A four-sided plot uses the lines between the midpoints
  // of opposite sides; other shapes use the long side of the smallest enclosing rectangle.
  function longAxisDeg(poly) { // KARTA:geo-langaxel
    let candidates;
    if (poly.length === 4) {
      const m = edges(poly).map(([a, b]) => mid(a, b));
      candidates = [[m[2], m[0]], [m[1], m[3]]].map(([a, b]) => ({ deg: bearing(a, b), len: dist(a, b) }));
    } else {
      const boxes = edges(poly).map(([a, b]) => {
        const deg = bearing(a, b), f = boundsOf(poly.map(p => toFrame(p[0], p[1], deg)));
        return { deg, w: f.x1 - f.x0, l: f.y1 - f.y0 };
      });
      const best = boxes.reduce((p, q) => (q.w * q.l < p.w * p.l - 1e-9 ? q : p));
      candidates = [{ deg: best.deg, len: best.l }, { deg: best.deg + 90, len: best.w }];
    }
    const up = candidates.map(c => {
      const d = normDeg(c.deg);
      return { deg: d > 90 + 1e-9 && d <= 270 + 1e-9 ? normDeg(d - 180) : d, len: c.len };
    });
    const tilt = c => Math.min(c.deg, 360 - c.deg);
    const [p, q] = up;
    const nearlyEqual = Math.abs(p.len - q.len) < 0.01 * Math.max(p.len, q.len);
    const pick = nearlyEqual ? (tilt(q) < tilt(p) ? q : p) : (q.len > p.len ? q : p);
    return tidy(pick.deg) % 360;
  }

  // ---------- Objects ----------

  // Width and length of an object in its own frame.
  function size(o) {
    if (o.shape === 'circle') return { w: 2 * o.r, l: 2 * o.r };
    if (o.shape !== 'poly') return { w: o.w, l: o.l };
    const b = boundsOf(o.points);
    return { w: b.x1 - b.x0, l: b.y1 - b.y0 };
  }

  const CIRCLE_CORNERS = 32;
  // Outline polygon in world coordinates. A circle is approximated; the distance, containment and
  // intersection functions below treat it exactly.
  function footprint(o) { // KARTA:geo-fotavtryck
    if (o.shape === 'circle') {
      return Array.from({ length: CIRCLE_CORNERS }, (_, i) => {
        const v = fromFrame(0, o.r, -i * 360 / CIRCLE_CORNERS);
        return [o.x + v[0], o.y + v[1]];
      });
    }
    const corners = o.shape === 'poly' ? o.points
      : [[o.w / 2, o.l / 2], [-o.w / 2, o.l / 2], [-o.w / 2, -o.l / 2], [o.w / 2, -o.l / 2]];
    return corners.map(p => local(o, p[0], p[1]));
  }

  const area = o => (o.shape === 'circle' ? Math.PI * o.r * o.r : polyArea(footprint(o)));

  function bbox(o) {
    if (o.shape === 'circle') return { x0: o.x - o.r, y0: o.y - o.r, x1: o.x + o.r, y1: o.y + o.r };
    return boundsOf(footprint(o));
  }

  const contains = (o, p) => (o.shape === 'circle' ? dist([o.x, o.y], p) <= o.r : inPoly(p, footprint(o))); // KARTA:geo-innehaller

  // Distance from a point to the edge of a polygon or an object, 0 inside it.
  function polyDistance(poly, p) {
    return inPoly(p, poly) ? 0 : poly.reduce((min, a, i) => Math.min(min, pointToSegment(p, a, poly[(i + 1) % poly.length])), Infinity);
  }
  function pointDistance(o, p) {
    return o.shape === 'circle' ? Math.max(0, dist([o.x, o.y], p) - o.r) : polyDistance(footprint(o), p);
  }

  // Shortest distance between two footprints, 0 when they touch or overlap.
  function distance(a, b) { // KARTA:geo-avstand
    if (a.shape === 'circle') return Math.max(0, pointDistance(b, [a.x, a.y]) - a.r);
    if (b.shape === 'circle') return distance(b, a);
    const p = footprint(a), q = footprint(b);
    if (inPoly(p[0], q) || inPoly(q[0], p)) return 0;
    let min = Infinity;
    for (const [s, t] of edges(p)) {
      for (const [u, v] of edges(q)) {
        if (segmentsMeet(s, t, u, v)) return 0;
        min = Math.min(min, pointToSegment(s, u, v), pointToSegment(u, s, t));
      }
    }
    return min;
  }

  // Does the segment p-q touch or pass through the object's footprint?
  // A caller that tests many segments against one object can pass its footprint.
  function segmentHits(o, p, q, poly = null) { // KARTA:geo-stracka
    if (o.shape === 'circle') return pointToSegment([o.x, o.y], p, q) <= o.r;
    if (!poly) poly = footprint(o);
    return inPoly(p, poly) || inPoly(q, poly) || poly.some((a, i) => segmentsMeet(p, q, a, poly[(i + 1) % poly.length]));
  }

  // The whole footprint lies inside the polygon.
  function insidePoly(o, poly) {
    if (o.shape === 'circle') return inPoly([o.x, o.y], poly) && edges(poly).every(([a, b]) => pointToSegment([o.x, o.y], a, b) >= o.r);
    const f = footprint(o);
    return f.every(p => inPoly(p, poly)) && !edges(f).some(([a, b]) => edges(poly).some(([c, d]) => segmentsCrossProperly(a, b, c, d)));
  }

  return {
    RAD, clamp, snap, tidy, dist, mid, normDeg, bearing,
    toFrame, fromFrame, local, toLocal,
    signedArea, polyArea, centroid, boundsOf, inPoly, pointToSegment, isSimple, longAxisDeg,
    size, footprint, area, bbox, contains, pointDistance, polyDistance, distance, segmentHits, insidePoly
  };
})();
