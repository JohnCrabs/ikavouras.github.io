// Προβολές και γεωμετρικοί υπολογισμοί. Όλη η εφαρμογή δουλεύει σε ΕΓΣΑ87 (EPSG:2100).
(function () {
  proj4.defs('EPSG:2100', '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.9996 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=-199.87,74.79,246.62,0,0,0,0 +units=m +no_defs');
  ol.proj.proj4.register(proj4);
  // Ευρύτερη από την Ελλάδα, ώστε ο χάρτης να γεμίζει και πλατιές οθόνες.
  ol.proj.get('EPSG:2100').setExtent([-900000, 3000000, 1900000, 5500000]);

  const geo = CS.geo = {};

  // Ποιο σύστημα συντεταγμένων είναι, από το μέγεθος των αριθμών.
  geo.guessCrs = function (x, y) {
    if (Math.abs(x) <= 180 && Math.abs(y) <= 90) return 'EPSG:4326';
    if (x > 50000 && x < 1100000 && y > 3700000 && y < 4700000) return 'EPSG:2100';
    if (x > 2000000 && x < 3500000 && y > 3900000 && y < 5300000) return 'EPSG:3857';
    return null;
  };

  geo.to2100 = (pt, from) => from === 'EPSG:2100' ? pt : proj4(from, 'EPSG:2100', pt);

  // Καθαρισμός δακτυλίου: χωρίς διπλές κορυφές, κλειστός.
  geo.cleanRing = function (ring) {
    const out = [];
    for (const p of ring) {
      const last = out[out.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.005) out.push([p[0], p[1]]);
    }
    if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.005) out.pop();
    if (out.length < 3) return null;
    out.push([out[0][0], out[0][1]]);
    return out;
  };

  geo.signedArea = function (ring) {
    let s = 0;
    const x0 = ring[0][0], y0 = ring[0][1];
    for (let i = 0; i < ring.length - 1; i++) {
      s += (ring[i][0] - x0) * (ring[i + 1][1] - y0) - (ring[i + 1][0] - x0) * (ring[i][1] - y0);
    }
    return s / 2;
  };

  // Εμβαδόν με οπές: ο μεγαλύτερος δακτύλιος είναι το περίγραμμα, όσοι περιέχονται αφαιρούνται.
  geo.area = function (rings) {
    return rings.reduce((sum, r, i) => {
      const hole = rings.some((o, j) => j !== i && geo.pointInRings(r[0], [o]) && Math.abs(geo.signedArea(o)) > Math.abs(geo.signedArea(r)));
      return sum + (hole ? -1 : 1) * Math.abs(geo.signedArea(r));
    }, 0);
  };

  geo.bbox = function (rings) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) for (const p of r) {
      if (p[0] < b[0]) b[0] = p[0];
      if (p[1] < b[1]) b[1] = p[1];
      if (p[0] > b[2]) b[2] = p[0];
      if (p[1] > b[3]) b[3] = p[1];
    }
    return b;
  };

  geo.center = function (rings) {
    const b = geo.bbox(rings);
    return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  };

  geo.pointInRings = function (p, rings) {
    let inside = false;
    for (const r of rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) &&
            p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      }
    }
    return inside;
  };

  // Σημεία πλέγματος μέσα στο οικόπεδο, για το ποσοστό κάλυψης από κάθε ζώνη.
  geo.samplePoints = function (rings) {
    const b = geo.bbox(rings);
    for (let n = 30; n <= 240; n *= 2) {
      const pts = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const p = [b[0] + (i + 0.5) * (b[2] - b[0]) / n, b[1] + (j + 0.5) * (b[3] - b[1]) / n];
        if (geo.pointInRings(p, rings)) pts.push(p);
      }
      if (pts.length >= 100) return pts;
    }
    return [geo.center(rings)];
  };

  geo.coverage = function (samples, zoneRings) {
    return samples.filter(p => geo.pointInRings(p, zoneRings)).length / samples.length;
  };

  // Ακριβές εμβαδόν της τομής δύο σχημάτων (δακτύλιοι με οπές κατά τον κανόνα άρτιου-περιττού).
  geo.overlapArea = function (ringsA, ringsB) {
    const shape = rings => polygonClipping.xor(...rings.map(r => [[r]]));
    const result = polygonClipping.intersection(shape(ringsA), shape(ringsB));
    return result.reduce((sum, polygon) => sum + polygon.reduce((s, ring, i) => s + (i ? -1 : 1) * Math.abs(geo.signedArea(ring)), 0), 0);
  };

  geo.distToSegment = function (p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
    return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
  };

  geo.distToPaths = function (p, paths) {
    let best = Infinity;
    for (const path of paths) for (let i = 0; i < path.length - 1; i++) {
      best = Math.min(best, geo.distToSegment(p, path[i], path[i + 1]));
    }
    return best;
  };

  const LETTERS = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
  geo.vertexName = (i, n) => n <= LETTERS.length ? LETTERS[i] : String(i + 1);

  // Πλευρές του εξωτερικού περιγράμματος.
  geo.edges = function (ring) {
    const n = ring.length - 1;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[i + 1];
      out.push({ a, b, name: geo.vertexName(i, n) + '-' + geo.vertexName((i + 1) % n, n), length: Math.hypot(b[0] - a[0], b[1] - a[1]) });
    }
    return out;
  };

  // Πλευρές κοντά και περίπου παράλληλες σε ρυμοτομική γραμμή (πρόταση προσώπου, διορθώνεται από τον χρήστη).
  geo.frontEdges = function (ring, paths, tol = 2.5) {
    const segments = paths.flatMap(path => path.slice(1).map((b, i) => [path[i], b]));
    return geo.edges(ring).map(e => [0.15, 0.5, 0.85].every(t => {
      const p = [e.a[0] + t * (e.b[0] - e.a[0]), e.a[1] + t * (e.b[1] - e.a[1])];
      return segments.some(([a, b]) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!len || !e.length || geo.distToSegment(p, a, b) > tol) return false;
        const cos = Math.abs((b[0] - a[0]) * (e.b[0] - e.a[0]) + (b[1] - a[1]) * (e.b[1] - e.a[1])) / len / e.length;
        return cos > 0.94;
      });
    }));
  };

  // Χρώματα κατά τη συμβολογία του ΤΕΕ: ρυμοτομική πράσινη, οικοδομική κόκκινη, και οι δύο συμπαγείς.
  geo.LINE_COLORS = { rg: '#00a000', og: '#e00000' };
  // Ρυμοτομική που ταυτίζεται με την οικοδομική (βρίσκεται στο επίπεδο της ρυμοτομικής, σχεδιάζεται κόκκινη).
  geo.isCoincident = feature => /Ταυτόσημες/.test(feature.attributes?.RG_TYPE || '');

  geo.fmt = (v, d = 2) => (v === null || v === undefined || v === '' || Number.isNaN(v)) ? '-' : Number(v).toFixed(d);
})();
