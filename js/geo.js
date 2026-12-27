// Geometry for the plot map. Lengths in metres, x east, y north, points as [x, y].
// Angles are compass bearings in degrees (0 = north, 90 = east). An object's `rot` is the bearing
// of its own "up" direction, so a rectangle's l side runs along `rot` and its w side across it.
//
// Object shapes: rect { x, y, w, l, rot }, circle { x, y, r }, poly { x, y, rot, points } and
// path { x, y, rot, w, points }, where points are metres in the object's own frame relative to its
// centre (x, y). A path is a centre line with the width w: everything within w / 2 of the line,
// so its joints and ends are round.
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

  // Shortest distance between the segments a-b and c-d, 0 when they cross or touch.
  function segmentDistance(a, b, c, d) {
    if (segmentsCrossProperly(a, b, c, d)) return 0;
    return Math.min(pointToSegment(a, c, d), pointToSegment(b, c, d), pointToSegment(c, a, b), pointToSegment(d, a, b));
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

  // ---------- Lines ----------
  // Paths are measured from their centre line and never from an offset outline, because an outline
  // folds over itself in sharp bends and where the line crosses itself.

  const segments = line => line.slice(1).map((q, i) => [line[i], q]);
  const lineLength = line => segments(line).reduce((sum, [a, b]) => sum + dist(a, b), 0);
  function lineDistance(line, p) {
    let min = Infinity;
    for (let i = 1; i < line.length; i++) min = Math.min(min, pointToSegment(p, line[i - 1], line[i]));
    return min;
  }

  // Point halfway along a line, with the direction of the line there.
  function lineMiddle(line) {
    let left = lineLength(line) / 2;
    for (const [a, b] of segments(line)) {
      const len = dist(a, b);
      if (len && left <= len) return { at: [a[0] + (b[0] - a[0]) * left / len, a[1] + (b[1] - a[1]) * left / len], dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
      left -= len;
    }
    return { at: line[line.length - 1], dir: [1, 0] };
  }

  // Douglas-Peucker: the fewest of the points that keep the line within `tol` of every one of them.
  function simplify(line, tol) { // KARTA:geo-forenkla
    const keep = new Set([0, line.length - 1]), todo = [[0, line.length - 1]];
    while (todo.length) {
      const [i, j] = todo.pop();
      let far = 0, at = -1;
      for (let k = i + 1; k < j; k++) { const d = pointToSegment(line[k], line[i], line[j]); if (d > far) { far = d; at = k; } }
      if (far > tol) { keep.add(at); todo.push([i, at], [at, j]); }
    }
    return line.filter((_, i) => keep.has(i));
  }

  const CIRCLE_CORNERS = 32;
  // Counterclockwise outline of everything within r of the segment a-b. The corners of the round
  // ends lie in the same directions for every segment, so that neighbours share them in a joint.
  function capsule(a, b, r) {
    const step = 2 * Math.PI / CIRCLE_CORNERS, dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const cap = (c, mid) => {
      const from = mid - Math.PI / 2, to = mid + Math.PI / 2, angles = [from];
      for (let k = Math.floor(from / step) + 1; k * step < to - 1e-6; k++) if (k * step > from + 1e-6) angles.push(k * step);
      return [...angles, to].map(v => [c[0] + r * Math.cos(v), c[1] + r * Math.sin(v)]);
    };
    return [...cap(b, dir), ...cap(a, dir + Math.PI)];
  }

  // The part [t0, t1] of the segment p-q that lies inside a convex counterclockwise polygon, or null.
  function insideConvex(p, q, poly) {
    let t0 = 0, t1 = 1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], u = cross(a, b, p), v = cross(a, b, q);
      if (u < 0 && v < 0) return null;
      if (u < 0) t0 = Math.max(t0, u / (u - v)); else if (v < 0) t1 = Math.min(t1, u / (u - v));
    }
    return t0 < t1 ? [t0, t1] : null;
  }

  // A path as an area, in its own frame: { parts, rim, area }. The parts are one convex polygon per
  // segment, and the path is their union. The rim is the edge of the union as open lines, that is the
  // sides of the parts except where another part covers them; loops leave holes. Remembered per
  // list of points, because objects are never changed in place and a moved object keeps its list.
  const solids = new WeakMap();
  function solid(o) { // KARTA:geo-linjeyta
    const known = solids.get(o.points);
    if (known && known.w === o.w) return known;
    // Hair-thin differences in width decide which part owns an edge that two parts share.
    const parts = segments(o.points).map(([a, b], i) => capsule(a, b, o.w / 2 + i * 1e-7)), boxes = parts.map(boundsOf), rim = [];
    let area = 0;
    parts.forEach((poly, i) => {
      const b = boxes[i], apart = (c, d) => c.x0 > d.x1 || c.x1 < d.x0 || c.y0 > d.y1 || c.y1 < d.y0, near = parts.map((k, j) => ({ k, box: boxes[j] })).filter((q, j) => j !== i && !apart(q.box, b));
      let chain = null;
      edges(poly).forEach(([p, q]) => {
        const at = t => (t === 0 ? p : t === 1 ? q : [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        const add = (t0, t1) => {
          if (t1 - t0 < 1e-9) return;
          const s = at(t0), e = at(t1);
          area += (s[0] * e[1] - e[0] * s[1]) / 2;
          if (chain && t0 === 0 && chain[chain.length - 1] === p) chain.push(e); else rim.push(chain = [s, e]);
        };
        const side = { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) };
        let t = 0;
        near.map(({ k, box }) => (apart(side, box) ? null : insideConvex(p, q, k))).filter(Boolean).sort((x, y) => x[0] - y[0]).forEach(([t0, t1]) => { add(t, t0); t = Math.max(t, t1); });
        add(t, 1);
      });
    });
    const value = { w: o.w, parts, rim, area };
    solids.set(o.points, value);
    return value;
  }

  // ---------- Objects ----------

  // Width and length of an object in its own frame.
  function size(o) {
    if (o.shape === 'circle') return { w: 2 * o.r, l: 2 * o.r };
    if (o.shape !== 'poly' && o.shape !== 'path') return { w: o.w, l: o.l };
    const b = boundsOf(o.points), edge = o.shape === 'path' ? o.w : 0;
    return { w: b.x1 - b.x0 + edge, l: b.y1 - b.y0 + edge };
  }
  // The measure that decides how easy an object is to hit: a path's own width, however far it winds.
  function thickness(o) {
    const s = size(o);
    return o.shape === 'path' ? o.w : Math.min(s.w, s.l);
  }

  const toWorld = (o, points) => points.map(p => local(o, p[0], p[1]));
  // A path's centre line in world coordinates.
  const centreLine = o => toWorld(o, o.points);

  // Outline polygon in world coordinates. A circle is approximated; the distance, containment and
  // intersection functions below treat it exactly. A path has no single outline, since it can close
  // around a hole: use parts, rim or centreLine for shapes that may be paths.
  function footprint(o) { // KARTA:geo-fotavtryck
    if (o.shape === 'path') throw new Error('Geo.footprint: a path has no single outline');
    if (o.shape === 'circle') {
      return Array.from({ length: CIRCLE_CORNERS }, (_, i) => {
        const v = fromFrame(0, o.r, -i * 360 / CIRCLE_CORNERS);
        return [o.x + v[0], o.y + v[1]];
      });
    }
    const corners = o.shape === 'poly' ? o.points
      : [[o.w / 2, o.l / 2], [-o.w / 2, o.l / 2], [-o.w / 2, -o.l / 2], [o.w / 2, -o.l / 2]];
    return toWorld(o, corners);
  }

  // Polygons that together cover the object, and the lines along its edge, in world coordinates.
  const parts = o => (o.shape === 'path' ? solid(o).parts.map(poly => toWorld(o, poly)) : [footprint(o)]); // KARTA:geo-delar
  const rim = o => (o.shape === 'path' ? solid(o).rim.map(line => toWorld(o, line)) : [footprint(o)].map(f => [...f, f[0]]));

  // The area of a path counts ground that it passes twice only once.
  const area = o => (o.shape === 'circle' ? Math.PI * o.r * o.r : o.shape === 'path' ? solid(o).area : polyArea(footprint(o)));

  function bbox(o) {
    if (o.shape === 'circle') return { x0: o.x - o.r, y0: o.y - o.r, x1: o.x + o.r, y1: o.y + o.r };
    if (o.shape !== 'path') return boundsOf(footprint(o));
    const b = boundsOf(centreLine(o)), r = o.w / 2;
    return { x0: b.x0 - r, y0: b.y0 - r, x1: b.x1 + r, y1: b.y1 + r };
  }

  function contains(o, p) { // KARTA:geo-innehaller
    if (o.shape === 'circle') return dist([o.x, o.y], p) <= o.r;
    return o.shape === 'path' ? lineDistance(centreLine(o), p) <= o.w / 2 : inPoly(p, footprint(o));
  }

  // Distance from a point to the edge of a polygon or an object, 0 inside it.
  function polyDistance(poly, p) {
    return inPoly(p, poly) ? 0 : poly.reduce((min, a, i) => Math.min(min, pointToSegment(p, a, poly[(i + 1) % poly.length])), Infinity);
  }
  function pointDistance(o, p) {
    if (o.shape === 'path') return Math.max(0, lineDistance(centreLine(o), p) - o.w / 2);
    return o.shape === 'circle' ? Math.max(0, dist([o.x, o.y], p) - o.r) : polyDistance(footprint(o), p);
  }

  // Shortest distance between two footprints, 0 when they touch or overlap.
  function distance(a, b) { // KARTA:geo-avstand
    if (a.shape === 'circle') return Math.max(0, pointDistance(b, [a.x, a.y]) - a.r);
    if (b.shape === 'circle') return distance(b, a);
    if (a.shape === 'path') return pathDistance(a, b);
    if (b.shape === 'path') return pathDistance(b, a);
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

  // From a path to another path or to an object with straight sides.
  function pathDistance(a, b) {
    const line = centreLine(a), other = b.shape === 'path' ? centreLine(b) : footprint(b);
    if (b.shape !== 'path' && inPoly(line[0], other)) return 0;
    const sides = b.shape === 'path' ? segments(other) : edges(other), reach = a.w / 2 + (b.shape === 'path' ? b.w / 2 : 0);
    const min = segments(line).reduce((m, [s, t]) => sides.reduce((k, [u, v]) => Math.min(k, segmentDistance(s, t, u, v)), m), Infinity);
    return Math.max(0, min - reach);
  }

  // What segmentHits needs of an object, worked out once by a caller that tests many segments.
  const hitShape = o => (o.shape === 'circle' ? null : o.shape === 'path' ? centreLine(o) : footprint(o));

  // Does the segment p-q touch or pass through the object? `poly` is the object's hitShape.
  function segmentHits(o, p, q, poly = null) { // KARTA:geo-stracka
    if (o.shape === 'circle') return pointToSegment([o.x, o.y], p, q) <= o.r;
    if (!poly) poly = hitShape(o);
    if (o.shape === 'path') {
      for (let i = 1; i < poly.length; i++) if (segmentDistance(p, q, poly[i - 1], poly[i]) <= o.w / 2) return true;
      return false;
    }
    return inPoly(p, poly) || inPoly(q, poly) || poly.some((a, i) => segmentsMeet(p, q, a, poly[(i + 1) % poly.length]));
  }

  // The whole footprint lies inside the polygon.
  function insidePoly(o, poly) {
    if (o.shape === 'circle') return inPoly([o.x, o.y], poly) && edges(poly).every(([a, b]) => pointToSegment([o.x, o.y], a, b) >= o.r);
    if (o.shape === 'path') {
      const line = centreLine(o);
      return line.every(p => inPoly(p, poly)) && segments(line).every(([a, b]) => edges(poly).every(([c, d]) => segmentDistance(a, b, c, d) >= o.w / 2));
    }
    const f = footprint(o);
    return f.every(p => inPoly(p, poly)) && !edges(f).some(([a, b]) => edges(poly).some(([c, d]) => segmentsCrossProperly(a, b, c, d)));
  }

  return {
    RAD, clamp, snap, tidy, dist, mid, normDeg, bearing,
    toFrame, fromFrame, local, toLocal,
    signedArea, polyArea, centroid, boundsOf, inPoly, pointToSegment, isSimple, longAxisDeg,
    lineLength, lineMiddle, simplify, centreLine, parts, rim, hitShape, thickness,
    size, footprint, area, bbox, contains, pointDistance, polyDistance, distance, segmentHits, insidePoly
  };
})();
