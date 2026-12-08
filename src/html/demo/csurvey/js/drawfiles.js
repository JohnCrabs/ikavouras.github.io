// Εισαγωγή και εξαγωγή γραμμών και πολυγώνων: DXF, Shapefile, KML/KMZ, GeoJSON, Excel.
(function () {
  const F = CS.drawFiles = {};
  const geo = CS.geo;
  const P = CS.points;

  // ---------- Εισαγωγή ----------
  // Κάθε αναγνώστης δίνει [{ type, layerName, color, name, attrs, parts: [[[x, y, z]]] }]

  const ACI = { 1: '#e00000', 2: '#b59b00', 3: '#1d8f1d', 4: '#008c99', 5: '#0047d6', 6: '#b000a8', 7: '#333333' };

  function fromDxf(content) {
    if (content.startsWith('AutoCAD Binary DXF')) throw new Error('Το DXF είναι δυαδικό. Αποθήκευσέ το ως ASCII DXF.');
    const lines = content.split(/\r?\n/);
    const unicode = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)));
    const colors = {}, entities = [];
    let section = '', record = null, current = null;
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = parseInt(lines[i], 10), value = lines[i + 1].trim();
      if (code === 2 && (value === 'ENTITIES' || value === 'TABLES')) { section = value; continue; }
      if (code === 0) {
        if (value === 'ENDSEC') { section = ''; continue; }
        record = section === 'TABLES' && value === 'LAYER' ? {} : null;
        current = null;
        if (section === 'ENTITIES') entities.push(current = { type: value, layer: '0', verts: [], flags: 0 });
      } else if (record) {
        if (code === 2) record.name = unicode(value);
        else if (code === 62 && record.name) colors[record.name] = ACI[Math.abs(Number(value))];
      } else if (current) {
        if (code === 8) current.layer = unicode(value);
        else if (code === 70) current.flags = parseInt(value, 10);
        else if (code === 38) current.elevation = Number(value);
        else if (code === 10) { current.x = Number(value); if (current.type === 'LWPOLYLINE') current.verts.push([Number(value), 0]); }
        else if (code === 20) { current.y = Number(value); if (current.type === 'LWPOLYLINE' && current.verts.length) current.verts[current.verts.length - 1][1] = Number(value); }
        else if (code === 30) current.z = Number(value);
        else if (code === 11) current.x2 = Number(value);
        else if (code === 21) current.y2 = Number(value);
        else if (code === 31) current.z2 = Number(value);
      }
    }
    const out = [];
    const push = (layer, closed, pts) => {
      if (pts.length < 2) return;
      const same = pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-3;
      const ring = same ? pts.slice(0, -1) : pts;
      out.push({ type: (closed || same) && ring.length > 2 ? 'polygon' : 'line', layerName: layer, color: colors[layer], name: '', attrs: {}, parts: [ring] });
    };
    let poly = null;
    for (const e of entities) {
      if (e.type === 'LWPOLYLINE') push(e.layer, e.flags & 1, e.verts.map(v => e.elevation ? [v[0], v[1], e.elevation] : v));
      else if (e.type === 'POLYLINE') poly = { layer: e.layer, flags: e.flags, verts: [] };
      else if (e.type === 'VERTEX' && poly) poly.verts.push(poly.flags & 8 ? [e.x, e.y, e.z ?? 0] : [e.x, e.y]);
      else if (e.type === 'SEQEND' && poly) { push(poly.layer, poly.flags & 1, poly.verts); poly = null; }
      else if (e.type === 'LINE') push(e.layer, false, e.z || e.z2 ? [[e.x, e.y, e.z ?? 0], [e.x2, e.y2, e.z2 ?? 0]] : [[e.x, e.y], [e.x2, e.y2]]);
    }
    return out;
  }

  const signed = ring => geo.signedArea([...ring, ring[0]].map(p => [p[0], p[1]]));

  function fromShp(shp, dbf, encoding, layerName) {
    const view = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
    if (view.getInt32(0) !== 9994) throw new Error('Το αρχείο δεν είναι shapefile.');
    const table = dbf ? P.dbfTable(dbf, encoding) : { fields: [], rows: [] };
    const out = [];
    let off = 100, record = 0;
    while (off + 12 <= view.byteLength) {
      const length = view.getInt32(off + 4) * 2, start = off + 8, type = view.getInt32(start, true);
      const row = table.rows[record] || [];
      const attrs = {};
      let name = '', layer = layerName;
      table.fields.forEach((f, i) => {
        if (/^(name|onoma)$/i.test(f)) name = row[i];
        else if (/^layer$/i.test(f)) layer = row[i] || layerName;
        else if (!/^(length|area|vertices|closed)$/i.test(f)) attrs[f] = row[i] ?? '';
      });
      if ([3, 5, 13, 15, 23, 25].includes(type)) {
        const nParts = view.getInt32(start + 36, true), nPoints = view.getInt32(start + 40, true);
        const base = start + 44 + nParts * 4;
        const zBase = type === 13 || type === 15 ? base + nPoints * 16 + 16 : 0;
        const parts = [];
        for (let i = 0; i < nParts; i++) {
          const from = view.getInt32(start + 44 + i * 4, true);
          const to = i + 1 < nParts ? view.getInt32(start + 48 + i * 4, true) : nPoints;
          const pts = [];
          for (let k = from; k < to; k++) {
            const p = [view.getFloat64(base + k * 16, true), view.getFloat64(base + k * 16 + 8, true)];
            if (zBase) p.push(view.getFloat64(zBase + k * 8, true));
            pts.push(p);
          }
          parts.push(pts);
        }
        if (type % 10 === 3) parts.forEach(part => out.push({ type: 'line', layerName: layer, name, attrs, parts: [part] }));
        else {
          // Εξωτερικοί δακτύλιοι δεξιόστροφοι, οπές αριστερόστροφες.
          const rings = parts.map(r => r.slice(0, -1)).filter(r => r.length > 2);
          const outers = rings.filter(r => signed(r) < 0);
          const shells = (outers.length ? outers : rings.slice(0, 1)).map(r => [r]);
          for (const ring of rings) {
            if (shells.some(s => s[0] === ring)) continue;
            const home = shells.find(s => geo.pointInRings(ring[0], [[...s[0], s[0][0]]]));
            if (home) home.push(ring); else shells.push([ring]);
          }
          shells.forEach(s => out.push({ type: 'polygon', layerName: layer, name, attrs, parts: s }));
        }
      }
      off = start + length;
      record++;
    }
    return out;
  }

  function fromKml(content, layerName) {
    const xml = new DOMParser().parseFromString(content, 'text/xml');
    const child = (node, name) => [...node.children].find(c => c.localName === name);
    const coords = node => node.getElementsByTagName('coordinates')[0].textContent.trim().split(/\s+/).map(t => t.split(',').map(Number)).map(c => c.length > 2 && c[2] !== 0 ? c : c.slice(0, 2));
    const out = [];
    for (const place of xml.getElementsByTagName('Placemark')) {
      const attrs = {};
      for (const d of place.getElementsByTagName('Data')) attrs[d.getAttribute('name')] = child(d, 'value')?.textContent ?? '';
      for (const d of place.getElementsByTagName('SimpleData')) attrs[d.getAttribute('name')] = d.textContent;
      const folder = place.parentElement?.localName === 'Folder' ? child(place.parentElement, 'name')?.textContent : null;
      const base = { layerName: folder || layerName, name: child(place, 'name')?.textContent || '', attrs };
      for (const line of place.getElementsByTagName('LineString')) out.push({ ...base, type: 'line', parts: [coords(line)] });
      for (const polygon of place.getElementsByTagName('Polygon')) {
        const rings = ['outerBoundaryIs', 'innerBoundaryIs'].flatMap(tag => [...polygon.getElementsByTagName(tag)].map(b => coords(b).slice(0, -1)));
        out.push({ ...base, type: 'polygon', parts: rings });
      }
    }
    return out;
  }

  function fromGpx(content, layerName) {
    const xml = new DOMParser().parseFromString(content, 'text/xml');
    const out = [];
    for (const [tag, point] of [['trkseg', 'trkpt'], ['rte', 'rtept']]) {
      for (const node of xml.getElementsByTagName(tag)) {
        const pts = [...node.getElementsByTagName(point)].map(p => {
          const z = p.getElementsByTagName('ele')[0]?.textContent;
          const c = [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))];
          return z === undefined ? c : [...c, Number(z)];
        });
        const owner = tag === 'rte' ? node : node.parentElement;
        out.push({ type: 'line', layerName, name: [...owner.children].find(c => c.localName === 'name')?.textContent || '', attrs: {}, parts: [pts] });
      }
    }
    return out;
  }

  function fromGeoJson(content, layerName) {
    const json = JSON.parse(content);
    const features = json.type === 'FeatureCollection' ? json.features : [json.type === 'Feature' ? json : { geometry: json }];
    const out = [];
    for (const f of features) {
      const { name = '', layer, length, area, closed, ...attrs } = f.properties || {};
      const base = { layerName: layer || layerName, name: String(name), attrs };
      const g = f.geometry;
      const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
      const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
      lines.forEach(c => out.push({ ...base, type: 'line', parts: [c] }));
      polygons.forEach(c => out.push({ ...base, type: 'polygon', parts: c.map(r => r.slice(0, -1)) }));
    }
    return out;
  }

  F.read = async function (file) {
    const ext = file.name.split('.').pop().toLowerCase();
    const layerName = file.name.replace(/\.[^.]+$/, '');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let list;
    if (ext === 'zip' || ext === 'kmz') {
      const entries = fflate.unzipSync(bytes);
      const names = Object.keys(entries);
      const shps = names.filter(n => n.toLowerCase().endsWith('.shp'));
      if (shps.length) {
        list = shps.flatMap(n => {
          const base = n.slice(0, -4);
          const sibling = e => entries[names.find(x => x.toLowerCase() === (base + e).toLowerCase())];
          const cpg = sibling('.cpg');
          return fromShp(entries[n], sibling('.dbf'), cpg && P.decode(cpg), base.split('/').pop());
        });
      } else {
        const kml = names.find(n => n.toLowerCase().endsWith('.kml'));
        if (!kml) throw new Error('Το συμπιεσμένο αρχείο δεν περιέχει .shp ή .kml.');
        list = fromKml(P.decode(entries[kml]), layerName);
      }
    } else if (ext === 'shp') list = fromShp(bytes, null, null, layerName);
    else if (ext === 'dxf') list = fromDxf(P.decode(bytes));
    else if (ext === 'kml') list = fromKml(P.decode(bytes), layerName);
    else if (ext === 'gpx') list = fromGpx(P.decode(bytes), layerName);
    else if (ext === 'geojson' || ext === 'json') list = fromGeoJson(P.decode(bytes), layerName);
    else if (ext === 'dwg') throw new Error('Το DWG δεν διαβάζεται. Αποθήκευσέ το από το CAD ως DXF.');
    else throw new Error('Για γραμμές και πολύγωνα: DXF, SHP/zip, KML, KMZ, GPX ή GeoJSON.');

    list = list.filter(s => s.parts[0]?.length >= (s.type === 'line' ? 2 : 3));
    if (!list.length) throw new Error('Δεν βρέθηκαν γραμμές ή πολύγωνα στο αρχείο.');
    if (list.length > 5000) throw new Error('Το αρχείο έχει ' + list.length + ' σχήματα. Το όριο είναι 5.000.');

    const first = list[0].parts[0][0];
    const crs = geo.guessCrs(first[0], first[1]);
    if (!crs) throw new Error('Άγνωστο σύστημα συντεταγμένων. Δεκτά: ΕΓΣΑ87, WGS84, Web Mercator.');
    return list.map(s => ({
      type: s.type, layerName: s.layerName, color: s.color, name: s.name, attrs: s.attrs,
      rings: s.parts.map(part => part.map(c => {
        const [x, y] = geo.to2100([c[0], c[1]], crs);
        return { x, y, z: c.length > 2 && Number.isFinite(c[2]) ? c[2] : null };
      }))
    }));
  };

  // ---------- Εξαγωγή ----------

  const GREEK = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o' };
  // Λατινικά, ασφαλή ονόματα για layers DXF και πεδία Shapefile.
  const latin = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[α-ω]/g, c => GREEK[c] || c)
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
  const unique = (name, used, max) => {
    let out = name.slice(0, max) || 'F';
    for (let i = 2; used.has(out); i++) out = name.slice(0, max - String(i).length) + i;
    used.add(out);
    return out;
  };
  const xml = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const nearestAci = hex => {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const target = rgb(hex);
    return Number(Object.keys(ACI).sort((a, b) => {
      const d = k => rgb(ACI[k]).reduce((s, v, i) => s + (v - target[i]) ** 2, 0);
      return d(a) - d(b);
    })[0]);
  };

  const closed = (s, ring) => s.type === 'polygon' ? [...ring, ring[0]] : ring;
  const at = p => p.z === null ? [p.x, p.y] : [p.x, p.y, p.z];

  function dxf(shapes, o) {
    // Τα layers του DXF έχουν τα ονόματα των δικών σου επιπέδων.
    const taken = new Set();
    const names = new Map(o.layers.map(l => [l.id, unique(CS.exporter.layerName(l.name), taken, 31)]));
    const d = CS.exporter.Dxf(o.layers.map(l => [names.get(l.id), nearestAci(l.color), 'CONTINUOUS']));
    const decimals = o.crs === 'EPSG:4326' ? 8 : 3;
    for (const s of shapes) {
      for (const ring of s.rings) {
        const solid = ring.every(p => p.z !== null);
        d.polyline(names.get(s.layer), ring.map(p => solid ? [p.x, p.y, p.z] : [p.x, p.y]), s.type === 'polygon', decimals);
      }
      if (s.name) {
        const c = s.type === 'polygon' ? geo.center([s.rings[0].map(p => [p.x, p.y])]) : [(s.rings[0][0].x + s.rings[0][1].x) / 2, (s.rings[0][0].y + s.rings[0][1].y) / 2];
        d.text(names.get(s.layer), c, o.crs === 'EPSG:4326' ? 0.000008 : 0.8, s.name, 0, true, 0, decimals);
      }
    }
    return d.toBytes();
  }

  const properties = (s, o) => {
    const m = o.measures.get(s.id);
    return {
      name: s.name, layer: o.layers.find(l => l.id === s.layer).name, ...s.attrs,
      length: Number(m.length.toFixed(3)), ...(m.area === null ? {} : { area: Number(m.area.toFixed(3)) })
    };
  };

  function geojson(shapes, o) {
    return JSON.stringify({
      type: 'FeatureCollection',
      ...(o.crs === 'EPSG:4326' ? {} : { crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:' + o.crs.replace(':', '::') } } }),
      features: shapes.map(s => ({
        type: 'Feature', properties: properties(s, o),
        geometry: s.type === 'line'
          ? { type: 'LineString', coordinates: s.rings[0].map(at) }
          : { type: 'Polygon', coordinates: s.rings.map(r => closed(s, r).map(at)) }
      }))
    });
  }

  function kml(shapes, o) {
    const abgr = (hex, a) => a + hex.slice(5, 7) + hex.slice(3, 5) + hex.slice(1, 3);
    const text = r => r.map(p => at(p).map((v, i) => i < 2 ? v.toFixed(8) : v).join(',')).join(' ');
    const ring = (s, r) => `<LinearRing><coordinates>${text(closed(s, r))}</coordinates></LinearRing>`;
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n' +
      o.layers.map((l, i) => `<Style id="s${i}"><LineStyle><color>${abgr(l.color, 'ff')}</color><width>2</width></LineStyle><PolyStyle><color>${abgr(l.color, '40')}</color></PolyStyle></Style>`).join('') +
      o.layers.map((l, i) => {
        const own = shapes.filter(s => s.layer === l.id);
        if (!own.length) return '';
        return `<Folder><name>${xml(l.name)}</name>` + own.map(s => {
          const data = Object.entries(s.attrs).map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`).join('');
          const shape = s.type === 'line'
            ? `<LineString><tessellate>1</tessellate><coordinates>${text(s.rings[0])}</coordinates></LineString>`
            : `<Polygon><outerBoundaryIs>${ring(s, s.rings[0])}</outerBoundaryIs>${s.rings.slice(1).map(r => `<innerBoundaryIs>${ring(s, r)}</innerBoundaryIs>`).join('')}</Polygon>`;
          return `<Placemark><name>${xml(s.name)}</name><styleUrl>#s${i}</styleUrl>${data ? `<ExtendedData>${data}</ExtendedData>` : ''}${shape}</Placemark>`;
        }).join('\n') + '</Folder>';
      }).join('\n') + '\n</Document></kml>\n';
  }

  // Ένα shapefile για κάθε επίπεδο. Αν το επίπεδο έχει και γραμμές και πολύγωνα, οι γραμμές πάνε σε «_grammes».
  function shapefile(shapes, o) {
    const files = {};
    const encoder = new TextEncoder();
    const decimals = o.crs === 'EPSG:4326' ? 8 : 3;
    const used = new Set(['NAME', 'LAYER', 'LENGTH', 'AREA']);
    const fields = o.fields.map(f => ({ key: f, label: unique(latin(f), used, 10) }));
    const taken = new Set();

    for (const layer of o.layers) {
      const members = shapes.filter(s => s.layer === layer.id);
      const mixed = new Set(members.map(s => s.type)).size > 1;
      for (const type of ['polygon', 'line']) {
        const own = members.filter(s => s.type === type);
        if (!own.length) continue;
        const [shp, shx] = geometry(type, own);
        const dbf = P.shp.dbf(
          [['NAME', 'C', 80, 0], ['LAYER', 'C', 60, 0], ...fields.map(f => [f.label, 'C', 120, 0]), ['LENGTH', 'N', 19, decimals], ['AREA', 'N', 19, decimals]],
          own.map(s => {
            const m = o.measures.get(s.id);
            return [s.name, layer.name, ...fields.map(f => s.attrs[f.key] ?? ''), m.length.toFixed(decimals), m.area === null ? '' : m.area.toFixed(decimals)];
          }));
        const file = layer.name.replace(/[\/\\:*?"<>|]+/g, '_').trim() || 'epipedo';
        let base = file + (mixed && type === 'line' ? '_grammes' : '');
        for (let i = 2; taken.has(base.toLowerCase()); i++) base = file + '_' + i;
        taken.add(base.toLowerCase());
        Object.assign(files, { [base + '.shp']: shp, [base + '.shx']: shx, [base + '.dbf']: dbf, [base + '.prj']: encoder.encode(P.shp.prj[o.crs]), [base + '.cpg']: encoder.encode('UTF-8') });
      }
    }
    return fflate.zipSync(files);
  }

  function geometry(type, own) {
    const solid = own.every(s => s.rings.every(r => r.every(p => p.z !== null)));
    const records = own.map(s => {
      // Shapefile: εξωτερικός δακτύλιος δεξιόστροφος, οπές αριστερόστροφες.
      const parts = s.rings.map((r, i) => {
        if (type === 'line') return r;
        const clockwise = signed(r.map(p => [p.x, p.y])) < 0;
        const ring = clockwise === (i === 0) ? r : r.slice().reverse();
        return closed(s, ring);
      });
      const pts = parts.flat();
      const n = pts.length;
      return {
        content: 44 + 4 * parts.length + 16 * n + (solid ? 16 + 8 * n : 0),
        write(view, off) {
          geo.bbox([pts.map(p => [p.x, p.y])]).forEach((v, i) => view.setFloat64(off + 4 + i * 8, v, true));
          view.setInt32(off + 36, parts.length, true);
          view.setInt32(off + 40, n, true);
          let start = 0;
          parts.forEach((part, i) => { view.setInt32(off + 44 + i * 4, start, true); start += part.length; });
          const base = off + 44 + 4 * parts.length;
          pts.forEach((p, i) => { view.setFloat64(base + i * 16, p.x, true); view.setFloat64(base + i * 16 + 8, p.y, true); });
          if (solid) {
            const z = base + 16 * n;
            view.setFloat64(z, pts.reduce((m, p) => Math.min(m, p.z), Infinity), true);
            view.setFloat64(z + 8, pts.reduce((m, p) => Math.max(m, p.z), -Infinity), true);
            pts.forEach((p, i) => view.setFloat64(z + 16 + i * 8, p.z, true));
          }
        }
      };
    });
    return P.shp.pair(type === 'line' ? (solid ? 13 : 3) : (solid ? 15 : 5), records, own.flatMap(s => s.rings.flat()));
  }

  function excel(shapes, o) {
    const layerName = s => o.layers.find(l => l.id === s.layer).name;
    const decimals = o.crs === 'EPSG:4326' ? 8 : 3;
    const num = v => v === null ? '' : Number(v.toFixed(decimals));
    const table = [['Name', 'Type', 'Layer', ...o.fields, 'Vertices', 'Length', 'Area'],
      ...shapes.map(s => { const m = o.measures.get(s.id); return [s.name, s.type, layerName(s), ...o.fields.map(f => s.attrs[f] ?? ''), m.vertices, num(m.length), num(m.area)]; })];
    const vertices = [['Name', 'Layer', 'Ring', 'Vertex', 'X', 'Y', 'Z'],
      ...shapes.flatMap(s => s.rings.flatMap((r, k) => r.map((p, i) => [s.name, layerName(s), k + 1, i + 1, num(p.x), num(p.y), num(p.z)])))];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(table), 'Σχήματα');
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(vertices), 'Κορυφές');
    return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
  }

  F.FORMATS = {
    dxf: { title: 'DXF', ext: 'dxf', make: dxf },
    shp: { title: 'Shapefile (zip)', ext: 'zip', make: shapefile },
    geojson: { title: 'GeoJSON', ext: 'geojson', make: geojson },
    kml: { title: 'KML', ext: 'kml', wgs: true, make: kml },
    kmz: { title: 'KMZ', ext: 'kmz', wgs: true, make: (s, o) => fflate.zipSync({ 'doc.kml': new TextEncoder().encode(kml(s, o)) }) },
    xlsx: { title: 'Excel (πίνακας και κορυφές)', ext: 'xlsx', make: excel }
  };

  // Μήκη και εμβαδά υπολογίζονται πάντα σε ΕΓΣΑ87, ανεξάρτητα από το σύστημα εξόδου.
  F.export = function (shapes, format, crs) {
    const f = F.FORMATS[format];
    const target = f.wgs ? 'EPSG:4326' : crs;
    const measures = new Map(shapes.map(s => [s.id, CS.draw.measure(s)]));
    const converted = shapes.map(s => ({
      ...s,
      rings: s.rings.map(r => P.transform(r, 'EPSG:2100', target))
    }));
    const name = 'sximata_' + { 'EPSG:2100': 'egsa87', 'EPSG:4326': 'wgs84', 'EPSG:3857': 'mercator' }[target];
    // Μόνο τα επίπεδα που έχουν σχήμα στην εξαγωγή.
    const layers = CS.draw.layers().filter(l => shapes.some(s => s.layer === l.id));
    const content = f.make(converted, { crs: target, layers, fields: CS.draw.fields(), measures }, name);
    return { filename: name + '.' + f.ext, content };
  };

  F.init = function () {
    const $ = id => document.getElementById(id);
    const option = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; };
    $('d-format').replaceChildren(...Object.entries(F.FORMATS).map(([k, f]) => option(k, f.title)));
    $('d-crs').replaceChildren(...Object.entries(P.CRS).map(([k, v]) => option(k, v)));
    const sync = () => {
      const wgs = F.FORMATS[$('d-format').value].wgs;
      $('d-crs').disabled = !!wgs;
      if (wgs) $('d-crs').value = 'EPSG:4326';
    };
    $('d-format').addEventListener('change', sync);

    $('d-file').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const ids = CS.draw.add(await F.read(file));
        CS.draw.zoom(ids);
        CS.status('Εισήχθησαν ' + ids.length + ' σχήματα από το ' + file.name + '.');
      } catch (error) { console.error(error); CS.status(error.message, true); }
      finally { e.target.value = ''; }
    });

    $('d-export').addEventListener('click', () => {
      try {
        const chosen = CS.draw.selected();
        const shapes = chosen.length ? chosen : CS.draw.shapes();
        if (!shapes.length) throw new Error('Δεν υπάρχουν σχήματα για εξαγωγή.');
        const out = F.export(shapes, $('d-format').value, $('d-crs').value);
        CS.exporter.download(out.filename, out.content);
        CS.status('Αποθηκεύτηκε το ' + out.filename + ' (' + shapes.length + (chosen.length ? ' επιλεγμένα' : '') + ' σχήματα).');
      } catch (error) { console.error(error); CS.status(error.message, true); }
    });
  };
})();
