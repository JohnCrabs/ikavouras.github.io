// Εισαγωγή πολυγώνων από κείμενο και αρχεία. Επιστρέφουν λίστα [{ name, rings }] σε ΕΓΣΑ87.
(function () {
  const I = CS.importers = {};
  const geo = CS.geo;

  // Δακτύλιοι σε άγνωστο σύστημα -> καθαρό πολύγωνο ΕΓΣΑ87.
  function polygon(name, rawRings) {
    const first = rawRings[0]?.[0];
    if (!first) return null;
    const crs = geo.guessCrs(first[0], first[1]);
    if (!crs) throw new Error('Άγνωστο σύστημα συντεταγμένων (π.χ. ' + first[0] + ', ' + first[1] + '). Δεκτά: ΕΓΣΑ87 ή WGS84.');
    const rings = rawRings.map(r => geo.cleanRing(r.map(p => geo.to2100([p[0], p[1]], crs)))).filter(Boolean);
    return rings.length ? { name, rings } : null;
  }

  I.fromText = function (content) {
    const ring = [];
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // Με κενό, tab ή ; ως διαχωριστικό, το κόμμα είναι υποδιαστολή.
      const parts = /[\s;]/.test(trimmed)
        ? trimmed.split(/[\s;]+/).map(t => t.replace(/,+$/, '').replace(',', '.'))
        : trimmed.split(',');
      const nums = parts.map(Number).filter((v, i) => parts[i] !== '' && Number.isFinite(v));
      let pair = null;
      for (let i = 0; i < nums.length - 1 && !pair; i++) {
        if (geo.guessCrs(nums[i], nums[i + 1]) === 'EPSG:2100') pair = [nums[i], nums[i + 1]];
        else if (geo.guessCrs(nums[i + 1], nums[i]) === 'EPSG:2100') pair = [nums[i + 1], nums[i]];
      }
      if (pair) ring.push(pair);
    }
    if (ring.length < 3) throw new Error('Χρειάζονται τουλάχιστον 3 γραμμές με συντεταγμένες Χ Υ σε ΕΓΣΑ87.');
    const p = polygon('Συντεταγμένες', [ring]);
    return p ? [p] : [];
  };

  function fromGeometry(geom, name, out) {
    if (!geom) return;
    if (geom.type === 'Polygon') out.push(polygon(name, geom.coordinates));
    else if (geom.type === 'MultiPolygon') geom.coordinates.forEach((c, i) => out.push(polygon(name + ' (' + (i + 1) + ')', c)));
    else if (geom.type === 'GeometryCollection') geom.geometries.forEach(g => fromGeometry(g, name, out));
    else if (geom.type === 'LineString') {
      const c = geom.coordinates;
      if (c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1]) out.push(polygon(name, [c]));
    }
  }

  I.fromGeoJson = function (content) {
    const json = JSON.parse(content);
    const features = json.type === 'FeatureCollection' ? json.features : [json.type === 'Feature' ? json : { geometry: json }];
    const out = [];
    features.forEach((f, i) => fromGeometry(f.geometry, f.properties?.KAEK || f.properties?.name || 'Πολύγωνο ' + (i + 1), out));
    return out.filter(Boolean);
  };

  I.fromKml = function (content) {
    const features = new ol.format.KML({ extractStyles: false }).readFeatures(content);
    const writer = new ol.format.GeoJSON();
    const out = [];
    features.forEach((f, i) => {
      if (f.getGeometry()) fromGeometry(writer.writeGeometryObject(f.getGeometry()), f.get('name') || 'Πολύγωνο ' + (i + 1), out);
    });
    return out.filter(Boolean);
  };

  // DXF ASCII: κλειστές LWPOLYLINE / POLYLINE, και αλυσίδες από LINE.
  I.fromDxf = function (content) {
    if (content.startsWith('AutoCAD Binary DXF')) throw new Error('Το DXF είναι δυαδικό. Αποθήκευσέ το ως ASCII DXF.');
    const lines = content.split(/\r?\n/);
    const pairs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1].trim()]);
    const shapes = [], segments = [];
    let inEntities = false, entity = null, poly = null;
    const flush = () => {
      if (!entity) return;
      const e = entity;
      entity = null;
      if (e.type === 'LWPOLYLINE') shapes.push({ layer: e.layer, closed: e.flags & 1, pts: e.pts });
      else if (e.type === 'POLYLINE') poly = { layer: e.layer, closed: e.flags & 1, pts: [] };
      else if (e.type === 'VERTEX' && poly) poly.pts.push([e.x, e.y]);
      else if (e.type === 'SEQEND' && poly) { shapes.push(poly); poly = null; }
      else if (e.type === 'LINE') segments.push({ layer: e.layer, a: [e.x, e.y], b: [e.x2, e.y2] });
    };
    for (const [code, value] of pairs) {
      if (code === 2 && value === 'ENTITIES') { inEntities = true; continue; }
      if (!inEntities) continue;
      if (code === 0) {
        flush();
        if (value === 'ENDSEC') break;
        entity = { type: value, layer: '0', flags: 0, pts: [] };
      } else if (entity) {
        if (code === 8) entity.layer = value;
        else if (code === 70) entity.flags = parseInt(value, 10);
        else if (code === 10) { entity.x = Number(value); if (entity.type === 'LWPOLYLINE') entity.pts.push([Number(value), 0]); }
        else if (code === 20) { entity.y = Number(value); if (entity.type === 'LWPOLYLINE' && entity.pts.length) entity.pts[entity.pts.length - 1][1] = Number(value); }
        else if (code === 11) entity.x2 = Number(value);
        else if (code === 21) entity.y2 = Number(value);
      }
    }
    const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
    // Ένωση μεμονωμένων γραμμών σε κλειστά περιγράμματα.
    const free = segments.slice(0, 5000);
    while (free.length) {
      const s = free.pop();
      const chain = [s.a, s.b];
      let grew = true;
      while (grew && !same(chain[0], chain[chain.length - 1])) {
        grew = false;
        const end = chain[chain.length - 1];
        const i = free.findIndex(o => o.layer === s.layer && (same(o.a, end) || same(o.b, end)));
        if (i >= 0) { const o = free.splice(i, 1)[0]; chain.push(same(o.a, end) ? o.b : o.a); grew = true; }
      }
      if (chain.length > 3 && same(chain[0], chain[chain.length - 1])) shapes.push({ layer: s.layer, closed: 1, pts: chain });
    }
    const out = [];
    for (const s of shapes) {
      if (s.pts.length < 3) continue;
      if (!s.closed && !same(s.pts[0], s.pts[s.pts.length - 1])) continue;
      if (geo.guessCrs(s.pts[0][0], s.pts[0][1]) !== 'EPSG:2100') continue;
      const p = polygon('Επίπεδο ' + s.layer, [s.pts]);
      if (p) out.push(p);
    }
    const isPlot = p => /OIKOP|ΟΙΚΟΠ|PLOT|PARCEL/i.test(p.name) ? 0 : 1;
    out.sort((a, b) => isPlot(a) - isPlot(b));
    if (!out.length) throw new Error('Δεν βρέθηκε κλειστή polyline με συντεταγμένες ΕΓΣΑ87 στο DXF.');
    return out;
  };

  // Shapefile (.shp): πολύγωνα και πολυγραμμές. Το σύστημα αναγνωρίζεται από τις τιμές.
  I.fromShp = function (buffer) {
    const view = new DataView(buffer);
    if (view.getInt32(0) !== 9994) throw new Error('Το αρχείο δεν είναι shapefile.');
    const out = [];
    let off = 100, record = 0;
    while (off + 12 <= view.byteLength) {
      const length = view.getInt32(off + 4) * 2;
      const start = off + 8;
      const type = view.getInt32(start, true);
      record++;
      if ([3, 5, 13, 15, 23, 25].includes(type)) {
        const nParts = view.getInt32(start + 36, true);
        const nPoints = view.getInt32(start + 40, true);
        const parts = [];
        for (let i = 0; i < nParts; i++) parts.push(view.getInt32(start + 44 + i * 4, true));
        const base = start + 44 + nParts * 4;
        const rings = parts.map((from, i) => {
          const to = i + 1 < nParts ? parts[i + 1] : nPoints;
          const ring = [];
          for (let k = from; k < to; k++) ring.push([view.getFloat64(base + k * 16, true), view.getFloat64(base + k * 16 + 8, true)]);
          return ring;
        });
        const p = polygon('Εγγραφή ' + record, rings);
        if (p) out.push(p);
      }
      off = start + length;
    }
    return out;
  };

  I.fromFile = async function (file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'shp') return I.fromShp(await file.arrayBuffer());
    if (ext === 'zip' || ext === 'kmz') {
      const entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()));
      const names = Object.keys(entries);
      const shp = names.find(n => n.toLowerCase().endsWith('.shp'));
      if (shp) return I.fromShp(entries[shp].slice().buffer);
      const kml = names.find(n => n.toLowerCase().endsWith('.kml'));
      if (kml) return I.fromKml(fflate.strFromU8(entries[kml]));
      throw new Error('Το συμπιεσμένο αρχείο δεν περιέχει .shp ή .kml.');
    }
    const content = CS.points.decode(new Uint8Array(await file.arrayBuffer()));
    if (ext === 'dxf') return I.fromDxf(content);
    if (ext === 'kml') return I.fromKml(content);
    if (ext === 'geojson' || ext === 'json') return I.fromGeoJson(content);
    return I.fromText(content);
  };
})();
