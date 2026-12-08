// Μετατροπή αρχείων σημείων. Κάθε αρχείο διαβάζεται ως πίνακας στηλών και μετά ορίζεται ποια στήλη είναι τι.
(function () {
  const P = CS.points = {};
  const geo = CS.geo;

  P.CRS = { 'EPSG:2100': 'ΕΓΣΑ87', 'EPSG:4326': 'WGS84 (μήκος, πλάτος)', 'EPSG:3857': 'Web Mercator' };
  P.FIELDS = { name: 'Όνομα / Α/Α', x: 'Χ (ή μήκος)', y: 'Υ (ή πλάτος)', z: 'Υψόμετρο', code: 'Κωδικός / περιγραφή' };

  // ---------- Ανάγνωση ----------

  // UTF-8, αλλιώς Windows-1253 (συνηθισμένο σε αρχεία οργάνων και CAD στα ελληνικά).
  function decode(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); }
    catch (e) { return new TextDecoder('windows-1253').decode(bytes); }
  }

  const toNumber = P.toNumber = value => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const s = String(value ?? '').trim().replace(/^(-?\d+),(\d+)$/, '$1.$2');
    return /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : null;
  };

  function splitQuoted(line, delimiter) {
    const out = [''];
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { out[out.length - 1] += '"'; i++; }
        else quoted = !quoted;
      } else if (c === delimiter && !quoted) out.push('');
      else out[out.length - 1] += c;
    }
    return out.map(s => s.trim());
  }

  function parseText(content) {
    const lines = content.split(/\r?\n/).map((text, i) => ({ text: text.trim(), line: i + 1 })).filter(l => l.text && !/^(#|\/\/)/.test(l.text));
    if (!lines.length) throw new Error('Το αρχείο είναι κενό.');
    const sample = lines.slice(1, 30).concat(lines.length === 1 ? lines : []);
    const share = test => sample.filter(l => test(l.text)).length / sample.length;
    let delimiter = null; // null = κενά
    if (share(t => t.includes('\t')) > 0.8) delimiter = '\t';
    else if (share(t => t.includes(';')) > 0.8) delimiter = ';';
    // «1 481500,00 4208000,00»: διαχωριστικό το κενό και το κόμμα υποδιαστολή.
    else if (share(t => t.split(/\s+/).filter(v => /^-?\d+,\d+$/.test(v)).length >= 2) > 0.8) delimiter = null;
    else if (share(t => t.includes(',')) > 0.8) delimiter = ',';
    return lines.map(l => ({ cells: delimiter ? splitQuoted(l.text, delimiter) : l.text.split(/\s+/), line: l.line }));
  }

  function dxfTable(content) {
    if (content.startsWith('AutoCAD Binary DXF')) throw new Error('Το DXF είναι δυαδικό. Αποθήκευσέ το ως ASCII DXF.');
    const lines = content.split(/\r?\n/);
    const unicode = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)));
    const entities = [];
    let inside = false, current = null;
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = parseInt(lines[i], 10), value = lines[i + 1].trim();
      if (code === 2 && value === 'ENTITIES') { inside = true; continue; }
      if (!inside) continue;
      if (code === 0) {
        if (value === 'ENDSEC') break;
        entities.push(current = { type: value, layer: '0', verts: [] });
      } else if (current) {
        if (code === 8) current.layer = unicode(value);
        else if (code === 1) current.text = unicode(value);
        else if (code === 2) current.tag = unicode(value);
        else if (code === 66) current.follows = value === '1';
        else if (code === 40) current.height = Number(value);
        else if (code === 10) { current.x = Number(value); if (current.type === 'LWPOLYLINE') current.verts.push([Number(value), null]); }
        else if (code === 20) { current.y = Number(value); if (current.type === 'LWPOLYLINE' && current.verts.length) current.verts[current.verts.length - 1][1] = Number(value); }
        else if (code === 30) current.z = Number(value);
      }
    }

    // Σημεία και μπλοκ (με τις ιδιότητές τους).
    let points = [], block = null;
    for (const e of entities) {
      if (e.type === 'POINT') points.push({ x: e.x, y: e.y, z: e.z ?? null, name: '', code: e.layer });
      else if (e.type === 'INSERT') {
        const p = { x: e.x, y: e.y, z: e.z ?? null, name: '', code: e.layer, attributes: [] };
        points.push(p);
        block = e.follows ? p : null;
      } else if (e.type === 'ATTRIB' && block) block.attributes.push(e);
      else if (e.type === 'SEQEND') block = null;
    }
    for (const p of points) {
      for (const a of p.attributes || []) {
        if (/^(ELEV|Z|H|YPS|ΥΨ)/i.test(a.tag || '') && toNumber(a.text) !== null) p.z = toNumber(a.text);
        else if (/^(NUM|NAME|ID|PT|POINT|AA|AR|NO|Α)/i.test(a.tag || '') && !p.name) p.name = a.text || '';
        else if (/^(CODE|DESC|KOD|ΚΩΔ|ΠΕΡ)/i.test(a.tag || '') && a.text) p.code = a.text;
      }
    }
    let note = '';

    if (!points.length) {
      // Χωρίς σημεία: οι κορυφές των γραμμών.
      let poly = null;
      for (const e of entities) {
        if (e.type === 'LWPOLYLINE') e.verts.forEach(v => points.push({ x: v[0], y: v[1], z: e.z ?? null, name: '', code: e.layer }));
        else if (e.type === 'POLYLINE') poly = e;
        else if (e.type === 'VERTEX' && poly) points.push({ x: e.x, y: e.y, z: e.z ?? null, name: '', code: poly.layer });
        else if (e.type === 'SEQEND') poly = null;
      }
      if (points.length) note = 'Το DXF δεν έχει σημεία: πάρθηκαν οι κορυφές των γραμμών.';
    }

    // Ονόματα από τα κοντινά κείμενα (συνηθισμένο σε τοπογραφικά σχέδια).
    const texts = entities.filter(e => (e.type === 'TEXT' || e.type === 'MTEXT') && e.text && e.x !== undefined);
    if (texts.length && points.length && texts.length * points.length < 3e7) {
      const nearest = new Map();
      for (const t of texts) {
        const reach = 4 * (t.height || 0.5);
        let best = null, distance = reach;
        for (const p of points) {
          const d = Math.hypot(p.x - t.x, p.y - t.y);
          if (d <= distance) { best = p; distance = d; }
        }
        if (!best || best.name) continue;
        const value = t.text.trim();
        if (best.z !== null && toNumber(value) !== null && Math.abs(toNumber(value) - best.z) < 0.006) continue; // ετικέτα υψομέτρου
        if (!nearest.has(best) || distance < nearest.get(best).distance) nearest.set(best, { value, distance });
      }
      for (const [p, t] of nearest) p.name = t.value;
      if (nearest.size) note = (note + ' Τα ονόματα ' + nearest.size + ' σημείων πάρθηκαν από κοντινά κείμενα, έλεγξέ τα.').trim();
    }
    if (!points.length) throw new Error('Δεν βρέθηκαν σημεία, μπλοκ ή γραμμές στο DXF.');
    return table(['Όνομα', 'X', 'Y', 'Z', 'Κωδικός'], points.map(p => [p.name, p.x, p.y, p.z ?? '', p.code]), note);
  }

  const table = (header, rows, note) => ({ header, rows: rows.map((cells, i) => ({ cells, line: i + 1 })), note });

  function dbfTable(bytes, encoding) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(4, true), headerSize = view.getUint16(8, true), recordSize = view.getUint16(10, true);
    const text = slice => {
      if (encoding && !/utf-?8/i.test(encoding)) return new TextDecoder('windows-1253').decode(slice);
      return decode(slice);
    };
    const fields = [];
    for (let off = 32; off < headerSize - 1 && bytes[off] !== 0x0d; off += 32) {
      fields.push({ name: text(bytes.subarray(off, off + 11)).replace(/\0.*$/, ''), length: bytes[off + 16] });
    }
    const rows = [];
    for (let i = 0; i < count; i++) {
      let off = headerSize + i * recordSize + 1;
      rows.push(fields.map(f => { const v = text(bytes.subarray(off, off + f.length)).replace(/\0/g, '').trim(); off += f.length; return v; }));
    }
    return { fields: fields.map(f => f.name), rows };
  }

  function shpTable(shp, dbf, encoding) {
    const view = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
    if (view.getInt32(0) !== 9994) throw new Error('Το αρχείο δεν είναι shapefile.');
    const attributes = dbf ? dbfTable(dbf, encoding) : { fields: [], rows: [] };
    const rows = [];
    let off = 100, record = 0;
    while (off + 12 <= view.byteLength) {
      const length = view.getInt32(off + 4) * 2, start = off + 8, type = view.getInt32(start, true);
      const extra = attributes.rows[record] || attributes.fields.map(() => '');
      const add = (x, y, z) => rows.push([...extra, x, y, z ?? '']);
      if ([1, 11, 21].includes(type)) {
        add(view.getFloat64(start + 4, true), view.getFloat64(start + 12, true), type === 11 ? view.getFloat64(start + 20, true) : null);
      } else if ([8, 18, 28].includes(type)) {
        const n = view.getInt32(start + 36, true);
        for (let i = 0; i < n; i++) add(view.getFloat64(start + 40 + i * 16, true), view.getFloat64(start + 48 + i * 16, true), type === 18 ? view.getFloat64(start + 40 + n * 16 + 16 + i * 8, true) : null);
      } else if (type !== 0) throw new Error('Το shapefile δεν είναι σημείων. Για πολύγωνα χρησιμοποίησε την αναζήτηση «Γεωμετρία».');
      off = start + length;
      record++;
    }
    return table([...attributes.fields, 'X', 'Y', 'Z'], rows);
  }

  function geojsonTable(content) {
    const json = JSON.parse(content);
    const features = json.type === 'FeatureCollection' ? json.features : [json.type === 'Feature' ? json : { geometry: json }];
    const keys = [...new Set(features.flatMap(f => Object.keys(f.properties || {})))].filter(k => !['X', 'Y', 'Z'].includes(k));
    const rows = [];
    for (const f of features) {
      const g = f.geometry;
      const coords = g?.type === 'Point' ? [g.coordinates] : g?.type === 'MultiPoint' ? g.coordinates : [];
      for (const c of coords) rows.push([...keys.map(k => f.properties?.[k] ?? ''), c[0], c[1], c[2] ?? '']);
    }
    if (!rows.length) throw new Error('Το GeoJSON δεν έχει σημεία.');
    return table([...keys, 'X', 'Y', 'Z'], rows);
  }

  const child = (el, name) => [...el.children].find(c => c.localName === name)?.textContent.trim() || '';

  function xmlTable(content) {
    const xml = new DOMParser().parseFromString(content, 'text/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('Το XML του αρχείου δεν διαβάζεται.');
    const rows = [];
    if (xml.documentElement.localName === 'gpx') {
      // Αν υπάρχουν σημεία (wpt), οι κορυφές διαδρομών δεν διαβάζονται ξανά ως σημεία.
      const tags = xml.getElementsByTagName('wpt').length ? ['wpt'] : ['rtept', 'trkpt'];
      for (const tag of tags) {
        for (const p of xml.getElementsByTagName(tag)) rows.push([child(p, 'name'), p.getAttribute('lon'), p.getAttribute('lat'), child(p, 'ele'), child(p, 'desc')]);
      }
    } else {
      for (const place of xml.getElementsByTagName('Placemark')) {
        for (const point of place.getElementsByTagName('Point')) {
          const [lon, lat, alt] = child(point, 'coordinates').split(',');
          rows.push([child(place, 'name'), lon, lat, alt ?? '', child(place, 'description')]);
        }
      }
    }
    if (!rows.length) throw new Error('Το αρχείο δεν έχει σημεία.');
    return table(['Όνομα', 'Longitude', 'Latitude', 'Z', 'Περιγραφή'], rows);
  }

  function excelTable(bytes) {
    const book = XLSX.read(bytes, { type: 'array' });
    for (const name of book.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: true, defval: '' });
      const filled = rows.map((cells, i) => ({ cells, line: i + 1 })).filter(r => r.cells.some(c => c !== ''));
      if (filled.length) return { rows: filled, note: book.SheetNames.length > 1 ? 'Διαβάστηκε το φύλλο «' + name + '».' : '' };
    }
    throw new Error('Το βιβλίο εργασίας είναι κενό.');
  }

  // ---------- Αντιστοίχιση στηλών ----------

  const NAMES = {
    x: /^(x|χ|e|east(ing)?|lon(g|gitude)?|x[_ ]?(egsa|εγσα)?.*)$/i,
    y: /^(y|υ|ψ|n|north(ing)?|lat(itude)?|y[_ ]?(egsa|εγσα)?.*)$/i,
    z: /^(z|h|elev(ation)?|alt(itude)?|height|υψ.*|υψόμετρο)$/i,
    name: /^(name|id|no|num(ber)?|point|pt|aa|a\/a|α\/α|α\.α\.?|σημ.*|όνομα|ονομα|αρ.*)$/i,
    code: /^(code|desc(ription)?|layer|type|remark|κωδ.*|περιγρ.*|παρατ.*)$/i
  };

  function guessColumns(header, rows) {
    const width = Math.max(header?.length || 0, ...rows.slice(0, 50).map(r => r.cells.length));
    const map = { name: -1, x: -1, y: -1, z: -1, code: -1 };
    if (header) {
      for (const key of Object.keys(map)) map[key] = header.findIndex(h => NAMES[key].test(String(h).trim()));
      if (map.x >= 0 && map.y >= 0) return map;
    }
    const sample = rows.slice(0, 50);
    const share = (col, test) => sample.filter(r => { const v = toNumber(r.cells[col]); return v !== null && test(v); }).length / sample.length;
    const columns = [...Array(width).keys()];
    const find = test => columns.find(c => share(c, test) > 0.6) ?? -1;
    map.x = find(v => v > 50000 && v < 1100000);
    map.y = find(v => v > 3700000 && v < 4700000);
    if (map.x < 0 || map.y < 0) { map.x = find(v => v >= 19 && v <= 30); map.y = find(v => v >= 34 && v <= 42); }
    if (map.x < 0 || map.y < 0) {
      const numeric = columns.filter(c => share(c, () => true) > 0.6);
      [map.x = -1, map.y = -1] = numeric.length >= 3 ? numeric.slice(1) : numeric;
    }
    const after = Math.max(map.x, map.y) + 1;
    map.name = Math.min(map.x, map.y) > 0 ? 0 : -1;
    map.z = after < width && share(after, v => v > -500 && v < 9000) > 0.5 ? after : -1;
    const rest = (map.z >= 0 ? map.z : after - 1) + 1;
    map.code = rest < width ? rest : -1;
    return map;
  }

  // Αρχείο -> { header, rows, map, joinCode, note }
  P.read = async function (file) {
    const ext = file.name.split('.').pop().toLowerCase();
    let bytes = new Uint8Array(await file.arrayBuffer());
    let result;
    if (ext === 'zip' || ext === 'kmz') {
      const entries = fflate.unzipSync(bytes);
      const find = e => Object.keys(entries).find(n => n.toLowerCase().endsWith(e));
      if (find('.shp')) result = shpTable(entries[find('.shp')], entries[find('.dbf')], find('.cpg') && decode(entries[find('.cpg')]));
      else if (find('.kml')) result = xmlTable(decode(entries[find('.kml')]));
      else throw new Error('Το συμπιεσμένο αρχείο δεν περιέχει .shp ή .kml.');
    } else if (ext === 'shp') result = shpTable(bytes);
    else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') result = excelTable(bytes);
    else if (ext === 'dxf') result = dxfTable(decode(bytes));
    else if (ext === 'dwg') throw new Error('Το DWG δεν διαβάζεται. Αποθήκευσέ το από το CAD ως DXF.');
    else if (ext === 'kml' || ext === 'gpx') result = xmlTable(decode(bytes));
    else if (ext === 'geojson' || ext === 'json') result = geojsonTable(decode(bytes));
    else result = { rows: parseText(decode(bytes)) };

    // Πίνακες χωρίς γνωστή κεφαλίδα: η πρώτη γραμμή είναι κεφαλίδα όταν δεν έχει δύο αριθμούς.
    if (!result.header && result.rows.length > 1 && result.rows[0].cells.filter(c => toNumber(c) !== null).length < 2) {
      result.header = result.rows.shift().cells.map(String);
    }
    result.map = guessColumns(result.header, result.rows);
    return result;
  };

  // Στήλες -> σημεία. Όσες γραμμές δεν έχουν έγκυρα Χ, Υ αναφέρονται, δεν χάνονται σιωπηλά.
  P.build = function (data, map) {
    const points = [], skipped = [];
    if (map.x < 0 || map.y < 0) return { points, skipped: data.rows.map(r => r.line) };
    const width = data.header?.length;
    data.rows.forEach(row => {
      const x = toNumber(row.cells[map.x]), y = toNumber(row.cells[map.y]);
      if (x === null || y === null) return skipped.push(row.line);
      let code = map.code >= 0 ? String(row.cells[map.code] ?? '') : '';
      // Περιγραφή με κενά σε αρχείο χωρισμένο με κενά: ενώνονται οι υπόλοιπες λέξεις.
      if (map.code >= 0 && map.code === (width || row.cells.length) - 1 && row.cells.length > map.code + 1) code = row.cells.slice(map.code).join(' ');
      else if (map.code >= 0 && !width && map.code === Math.max(map.x, map.y, map.z) + 1) code = row.cells.slice(map.code).join(' ');
      points.push({
        name: (map.name >= 0 ? String(row.cells[map.name] ?? '').trim() : '') || String(points.length + 1),
        x, y, z: map.z >= 0 ? toNumber(row.cells[map.z]) : null, code: code.trim()
      });
    });
    return { points, skipped };
  };

  P.guessCrs = points => {
    const p = points.find(q => geo.guessCrs(q.x, q.y));
    return p ? geo.guessCrs(p.x, p.y) : null;
  };

  P.transform = (points, from, to) => from === to ? points : points.map(p => {
    const [x, y] = proj4(from, to, [p.x, p.y]);
    return { ...p, x, y };
  });

  // ---------- Εξαγωγή ----------

  const xml = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const zText = (p, d) => p.z === null ? '' : p.z.toFixed(d);

  function delimited(points, o, delimiter, header) {
    const order = o.order === 'yx' ? ['y', 'x'] : ['x', 'y'];
    const quote = s => delimiter !== '\t' && (s.includes(delimiter) || s.includes('"')) ? '"' + s.replace(/"/g, '""') + '"' : s.replace(/\t/g, ' ');
    const lines = points.map(p => [p.name, ...order.map(k => p[k].toFixed(o.xyDecimals)), zText(p, o.decimals), p.code].map(v => quote(String(v))).join(delimiter));
    if (header) lines.unshift(['Name', ...order.map(k => k.toUpperCase()), 'Z', 'Code'].join(delimiter));
    return lines.join('\r\n') + '\r\n';
  }

  const closedList = line => line.closed ? [...line.pts, line.pts[0]] : line.pts;

  function dxf(points, o, name, lines) {
    const layerName = l => CS.exporter.layerName(l.layer);
    const d = CS.exporter.Dxf(lines.map(l => [layerName(l), 5, 'CONTINUOUS']));
    const h = o.textHeight;
    const degrees = o.crs === 'EPSG:4326';
    const size = degrees ? h / 100000 : h; // σε μοίρες το κείμενο πρέπει να είναι αντίστοιχα μικρό
    for (const p of points) {
      const at = dy => [p.x + size * 0.4, p.y + dy * size];
      d.point('SIMEIA', [p.x, p.y], p.z ?? 0, degrees ? 8 : 3);
      d.text('ARITHMOI', at(0.2), size, p.name, 0, false, p.z ?? 0, degrees ? 8 : 3);
      if (p.z !== null) d.text('YPSOMETRA', at(-1.1), size * 0.8, p.z.toFixed(o.decimals), 0, false, p.z, degrees ? 8 : 3);
      if (p.code) d.text('KODIKOI', at(-2.2), size * 0.8, p.code, 0, false, p.z ?? 0, degrees ? 8 : 3);
    }
    for (const line of lines) {
      const solid = line.pts.every(p => p.z !== null);
      d.polyline(layerName(line), line.pts.map(p => solid ? [p.x, p.y, p.z] : [p.x, p.y]), line.closed, degrees ? 8 : 3);
    }
    return d.toBytes();
  }

  function kml(points, lines) {
    const at = p => p.x.toFixed(8) + ',' + p.y.toFixed(8) + (p.z === null ? '' : ',' + p.z);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n' +
      [
        ...points.map(p => `<Placemark><name>${xml(p.name)}</name><description>${xml(p.code)}</description><Point><coordinates>${at(p)}</coordinates></Point></Placemark>`),
        ...lines.map(l => `<Placemark><name>${xml(l.name)}</name><LineString><tessellate>1</tessellate><coordinates>${closedList(l).map(at).join(' ')}</coordinates></LineString></Placemark>`)
      ].join('\n') + '\n</Document></kml>\n';
  }

  function gpx(points, o, name, lines) {
    const ele = p => p.z === null ? '' : `<ele>${p.z}</ele>`;
    const at = p => `lat="${p.y.toFixed(8)}" lon="${p.x.toFixed(8)}"`;
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CSurvey" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      [
        ...points.map(p => `<wpt ${at(p)}>${ele(p)}<name>${xml(p.name)}</name><desc>${xml(p.code)}</desc></wpt>`),
        ...lines.map(l => `<trk><name>${xml(l.name)}</name><trkseg>${closedList(l).map(p => `<trkpt ${at(p)}>${ele(p)}</trkpt>`).join('')}</trkseg></trk>`)
      ].join('\n') + '\n</gpx>\n';
  }

  function geojson(points, o, name, lines) {
    const at = p => p.z === null ? [p.x, p.y] : [p.x, p.y, p.z];
    return JSON.stringify({
      type: 'FeatureCollection',
      ...(o.crs === 'EPSG:4326' ? {} : { crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:' + o.crs.replace(':', '::') } } }),
      features: [
        ...points.map(p => ({ type: 'Feature', properties: { name: p.name, code: p.code, z: p.z }, geometry: { type: 'Point', coordinates: at(p) } })),
        ...lines.map(l => ({ type: 'Feature', properties: { name: l.name, layer: l.layer, closed: l.closed }, geometry: { type: 'LineString', coordinates: closedList(l).map(at) } }))
      ]
    });
  }

  const PRJ = {
    'EPSG:2100': 'PROJCS["GGRS87_Greek_Grid",GEOGCS["GCS_GGRS_1987",DATUM["D_GGRS_1987",SPHEROID["GRS_1980",6378137.0,298.257222101],TOWGS84[-199.87,74.79,246.62,0,0,0,0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",24.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]',
    'EPSG:4326': 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
    'EPSG:3857': 'PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Mercator_Auxiliary_Sphere"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",0.0],PARAMETER["Standard_Parallel_1",0.0],PARAMETER["Auxiliary_Sphere_Type",0.0],UNIT["Meter",1.0]]'
  };

  const encoder = new TextEncoder();

  // records: [{ content: αριθμός byte, write(view, offset) }]
  function shpPair(type, records, coords) {
    const shp = new DataView(new ArrayBuffer(100 + records.reduce((s, r) => s + 8 + r.content, 0)));
    const shx = new DataView(new ArrayBuffer(100 + records.length * 8));
    const box = geo.bbox([coords.map(p => [p.x, p.y])]);
    const zs = coords.map(p => p.z ?? 0);
    const zMin = zs.reduce((a, b) => Math.min(a, b), Infinity), zMax = zs.reduce((a, b) => Math.max(a, b), -Infinity);
    for (const view of [shp, shx]) {
      view.setInt32(0, 9994);
      view.setInt32(24, view.byteLength / 2);
      view.setInt32(28, 1000, true);
      view.setInt32(32, type, true);
      [...box, type > 10 ? zMin : 0, type > 10 ? zMax : 0, 0, 0].forEach((v, i) => view.setFloat64(36 + i * 8, v, true));
    }
    let off = 100;
    records.forEach((r, i) => {
      shx.setInt32(100 + i * 8, off / 2);
      shx.setInt32(104 + i * 8, r.content / 2);
      shp.setInt32(off, i + 1);
      shp.setInt32(off + 4, r.content / 2);
      shp.setInt32(off + 8, type, true);
      r.write(shp, off + 8);
      off += 8 + r.content;
    });
    return [new Uint8Array(shp.buffer), new Uint8Array(shx.buffer)];
  }

  // fields: [όνομα, τύπος C/N, μήκος, δεκαδικά]
  function dbfFile(fields, rows) {
    const recordSize = 1 + fields.reduce((s, f) => s + f[2], 0);
    const headerSize = 33 + fields.length * 32;
    const dbf = new Uint8Array(headerSize + rows.length * recordSize + 1).fill(0);
    const head = new DataView(dbf.buffer);
    const now = new Date();
    dbf.set([3, now.getFullYear() - 1900, now.getMonth() + 1, now.getDate()]);
    head.setUint32(4, rows.length, true);
    head.setUint16(8, headerSize, true);
    head.setUint16(10, recordSize, true);
    fields.forEach(([label, kind, length, decimals], i) => {
      const off = 32 + i * 32;
      dbf.set(encoder.encode(label), off);
      dbf[off + 11] = kind.charCodeAt(0);
      dbf[off + 16] = length;
      dbf[off + 17] = decimals;
    });
    dbf[headerSize - 1] = 0x0d;
    rows.forEach((values, i) => {
      let off = headerSize + i * recordSize;
      dbf[off++] = 0x20;
      fields.forEach(([, kind, length], k) => {
        dbf.fill(0x20, off, off + length);
        let bytes = encoder.encode(String(values[k]));
        if (bytes.length > length) bytes = encoder.encode(new TextDecoder().decode(bytes.subarray(0, length)).replace(/\uFFFD+$/, ''));
        dbf.set(bytes, kind === 'N' ? off + length - bytes.length : off);
        off += length;
      });
    });
    dbf[dbf.length - 1] = 0x1a;
    return dbf;
  }

  const lineLength = pts => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);

  function shapefile(points, o, name, lines) {
    const files = {};
    const add = (base, [shp, shx], dbf) => Object.assign(files, {
      [base + '.shp']: shp, [base + '.shx']: shx, [base + '.dbf']: dbf,
      [base + '.prj']: encoder.encode(PRJ[o.crs]), [base + '.cpg']: encoder.encode('UTF-8')
    });

    const hasZ = points.some(p => p.z !== null);
    add(name, shpPair(hasZ ? 11 : 1, points.map(p => ({
      content: hasZ ? 36 : 20,
      write(view, at) {
        view.setFloat64(at + 4, p.x, true);
        view.setFloat64(at + 12, p.y, true);
        if (hasZ) view.setFloat64(at + 20, p.z ?? 0, true);
      }
    })), points), dbfFile(
      [['NAME', 'C', 60, 0], ['X', 'N', 19, o.xyDecimals], ['Y', 'N', 19, o.xyDecimals], ['Z', 'N', 19, o.decimals], ['CODE', 'C', 120, 0]],
      points.map(p => [p.name, p.x.toFixed(o.xyDecimals), p.y.toFixed(o.xyDecimals), zText(p, o.decimals), p.code])));

    // Ένα shapefile γραμμών για κάθε επίπεδο.
    for (const layer of new Set(lines.map(l => l.layer))) {
      const own = lines.filter(l => l.layer === layer);
      const solid = own.every(l => l.pts.every(p => p.z !== null));
      let base = layer.replace(/[\/\\:*?"<>|]+/g, '_').trim() || 'grammes';
      while (files[base + '.shp']) base += '_grammes';
      add(base, shpPair(solid ? 13 : 3, own.map(l => {
        const pts = closedList(l), n = pts.length;
        return {
          content: 48 + 16 * n + (solid ? 16 + 8 * n : 0),
          write(view, at) {
            geo.bbox([pts.map(p => [p.x, p.y])]).forEach((v, i) => view.setFloat64(at + 4 + i * 8, v, true));
            view.setInt32(at + 36, 1, true);
            view.setInt32(at + 40, n, true);
            view.setInt32(at + 44, 0, true);
            pts.forEach((p, i) => { view.setFloat64(at + 48 + i * 16, p.x, true); view.setFloat64(at + 56 + i * 16, p.y, true); });
            if (solid) {
              const z = at + 48 + 16 * n;
              view.setFloat64(z, Math.min(...pts.map(p => p.z)), true);
              view.setFloat64(z + 8, Math.max(...pts.map(p => p.z)), true);
              pts.forEach((p, i) => view.setFloat64(z + 16 + i * 8, p.z, true));
            }
          }
        };
      }), own.flatMap(l => l.pts)), dbfFile(
        [['NAME', 'C', 60, 0], ['LAYER', 'C', 60, 0], ['CLOSED', 'C', 3, 0], ['VERTICES', 'N', 8, 0], ['LENGTH', 'N', 19, o.xyDecimals]],
        own.map(l => [l.name, l.layer, l.closed ? 'YES' : 'NO', l.pts.length, lineLength(closedList(l)).toFixed(o.xyDecimals)])));
    }
    return fflate.zipSync(files);
  }

  // BOM μόνο όταν υπάρχουν μη λατινικοί χαρακτήρες, για να διαβάζει σωστά τα ελληνικά το Excel.
  const withBom = s => /[^\x00-\x7f]/.test(s) ? '﻿' + s : s;

  P.FORMATS = {
    csv: { title: 'CSV (κόμμα)', ext: 'csv', make: (pts, o) => withBom(delimited(pts, o, ',', o.header)) },
    csv2: { title: 'CSV (ερωτηματικό)', ext: 'csv', make: (pts, o) => withBom(delimited(pts, o, ';', o.header)) },
    txt: { title: 'TXT (tab, χωρίς κεφαλίδα)', ext: 'txt', make: (pts, o) => delimited(pts, o, '\t', false) },
    xlsx: {
      title: 'Excel (xlsx)', ext: 'xlsx', make: (pts, o, name, lines) => {
        const order = o.order === 'yx' ? ['y', 'x'] : ['x', 'y'];
        const round = (v, d) => v === null ? '' : Number(v.toFixed(d));
        const sheet = XLSX.utils.aoa_to_sheet([['Name', ...order.map(k => k.toUpperCase()), 'Z', 'Code'], ...pts.map(p => [p.name, ...order.map(k => round(p[k], o.xyDecimals)), round(p.z, o.decimals), p.code])]);
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, 'Σημεία');
        if (lines.length) {
          const rows = lines.flatMap(l => l.pts.map((p, i) => [l.layer, l.name, l.closed ? 'ναι' : 'όχι', i + 1, p.name, ...order.map(k => round(p[k], o.xyDecimals)), round(p.z, o.decimals)]));
          XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Layer', 'Line', 'Closed', 'Vertex', 'Name', ...order.map(k => k.toUpperCase()), 'Z'], ...rows]), 'Γραμμές');
        }
        return new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
      }
    },
    dxf: { title: 'DXF (σημεία και κείμενα)', ext: 'dxf', make: dxf },
    shp: { title: 'Shapefile (zip)', ext: 'zip', make: shapefile },
    geojson: { title: 'GeoJSON', ext: 'geojson', make: geojson },
    kml: { title: 'KML', ext: 'kml', wgs: true, make: (pts, o, name, lines) => kml(pts, lines) },
    kmz: { title: 'KMZ', ext: 'kmz', wgs: true, make: (pts, o, name, lines) => fflate.zipSync({ 'doc.kml': encoder.encode(kml(pts, lines)) }) },
    gpx: { title: 'GPX', ext: 'gpx', wgs: true, make: gpx }
  };

  // Μορφές που δεν χωράνε γραμμές.
  P.POINTS_ONLY = ['csv', 'csv2', 'txt'];

  // Επιστρέφει { filename, content } για λήψη. lines: [{ name, closed, pts: σε ΕΓΣΑ87 }].
  P.export = function (points, sourceCrs, format, options, baseName, lines = []) {
    const f = P.FORMATS[format];
    const crs = f.wgs ? 'EPSG:4326' : options.crs;
    const o = { ...options, crs, xyDecimals: crs === 'EPSG:4326' ? 8 : options.decimals };
    const name = baseName + '_' + { 'EPSG:2100': 'egsa87', 'EPSG:4326': 'wgs84', 'EPSG:3857': 'mercator' }[crs];
    const converted = P.transform(points, sourceCrs, crs);
    const joined = lines.map(l => ({ ...l, pts: P.transform(l.pts, 'EPSG:2100', crs) })).filter(l => l.pts.length > 1);
    return { filename: name + '.' + f.ext, content: f.make(converted, o, name, joined) };
  };

  P.decode = decode;
  P.dbfTable = dbfTable;
  P.shp = { pair: shpPair, dbf: dbfFile, prj: PRJ };

  // ---------- Διεπαφή και επεξεργασία ----------
  const PAGE = 50;

  P.init = function () {
    const $ = id => document.getElementById(id);
    const el = (tag, attrs, ...children) => {
      const node = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) if (v !== false && v !== null) node.setAttribute(k, v);
      node.append(...children);
      return node;
    };

    let data = null;          // ο πίνακας του αρχείου (για αλλαγή αντιστοίχισης στηλών)
    let points = [];          // τα σημεία εργασίας, στο σύστημα του αρχείου
    let draft = null;         // η γραμμή που σχεδιάζεται
    let skipped = [];
    let fileName = 'simeia';
    let history = [];         // τα σημεία δεν τροποποιούνται, αντικαθίστανται: αρκεί αντίγραφο της λίστας
    let edited = false, active = false, adding = false, moving = false, lining = false, page = 0, highlighted = null;
    const selected = new Set();

    $('p-format').replaceChildren(...Object.entries(P.FORMATS).map(([k, f]) => el('option', { value: k }, f.title)));
    for (const id of ['p-from', 'p-to']) $(id).replaceChildren(...Object.entries(P.CRS).map(([k, v]) => el('option', { value: k }, v)));

    const fail = e => { console.error(e); CS.status(e.message, true); };
    const from = () => $('p-from').value;
    const valid = p => geo.guessCrs(p.x, p.y) === from();
    const round = v => Number(v.toFixed(from() === 'EPSG:4326' ? 8 : 3));
    const withIds = list => list.map(p => ({ ...p, id: CS.uid() }));
    const discardOk = () => !edited || window.confirm('Θα χαθούν οι αλλαγές που έκανες στα σημεία. Να συνεχίσω;');

    const save = () => CS.store.set('points', points.length && points.length <= 20000 ? { points, crs: from(), name: fileName } : null);

    // Κάθε αλλαγή περνά από εδώ, ώστε να αναιρείται και να αποθηκεύεται.
    function change(next) {
      history.push(points);
      if (history.length > 50) history.shift();
      points = next;
      edited = true;
      render();
      save();
    }

    function drawMap(fit) {
      if (!points.length) { CS.map.showPoints([]); return; }
      const visible = points.filter(valid).slice(0, 5000);
      CS.map.showPoints(P.transform(visible, from(), 'EPSG:2100'), fit);
      CS.map.markPoints(selected);
      drawDraft();
    }

    // Συντεταγμένες ΕΓΣΑ87 των σημείων μιας γραμμής.
    const byId = () => new Map(points.map(p => [p.id, p]));
    const lineCoords = (ids, index) => P.transform(ids.map(id => index.get(id)).filter(p => p && valid(p)), from(), 'EPSG:2100').map(p => [p.x, p.y]);

    const in2100 = () => P.transform(points.filter(valid), from(), 'EPSG:2100');
    P.current2100 = in2100;

    function drawDraft() {
      const index = byId();
      CS.map.showDraft(draft ? P.transform(draft.map(id => index.get(id)).filter(Boolean), from(), 'EPSG:2100').map(p => [p.x, p.y]) : null);
    }

    // Γραμμή ή πολύγωνο με κορυφές δεμένες στα σημεία: περνά στη «Σχεδίαση».
    function shapeFrom(ids, closed, name) {
      const index = new Map(in2100().map(p => [p.id, p]));
      const ring = ids.map(id => index.get(id)).filter(Boolean).map(p => ({ x: p.x, y: p.y, z: p.z, p: p.id }));
      const type = closed && ring.length > 2 ? 'polygon' : 'line';
      return { type, name: name || (type === 'line' ? 'Γραμμή ' : 'Πολύγωνο ') + (CS.draw.shapes().length + 1), rings: [ring] };
    }

    // Ολοκλήρωση της γραμμής που σχεδιάζεται.
    function finishLine(closed) {
      const ids = draft;
      draft = null;
      drawDraft();
      if (ids?.length > 1) {
        CS.draw.add([shapeFrom(ids, closed)]);
        CS.status((closed && ids.length > 2 ? 'Το πολύγωνο' : 'Η γραμμή') + ' δημιουργήθηκε (' + ids.length + ' κορυφές) στο επίπεδο «' + CS.draw.activeLayer().name + '».');
      }
    }

    function extendLine(id) {
      if (!draft) draft = [];
      if (id === draft[0] && draft.length > 2) return finishLine(true);
      if (id === draft[draft.length - 1]) return finishLine(false);
      draft.push(id);
      drawDraft();
      CS.status('Κορυφές: ' + draft.length + '. Κλικ στο πρώτο σημείο κλείνει πολύγωνο, στο τελευταίο τελειώνει τη γραμμή.');
    }

    const filtered = () => {
      const q = $('p-search').value.trim().toLowerCase();
      return q ? points.filter(p => (p.name + ' ' + p.code).toLowerCase().includes(q)) : points;
    };

    function renderInfo() {
      const outside = points.filter(p => !valid(p)).length;
      const messages = ['Σημεία: ' + points.length + '.'];
      if (skipped.length) messages.push('Παραλείφθηκαν ' + skipped.length + ' γραμμές χωρίς έγκυρα Χ, Υ (γραμμή ' + skipped.slice(0, 8).join(', ') + (skipped.length > 8 ? '…' : '') + ').');
      if (outside) messages.push('Προσοχή: ' + outside + ' σημεία έχουν τιμές εκτός των ορίων του συστήματος «' + P.CRS[from()] + '». Έλεγξε στήλες και σύστημα.');
      if (data?.note) messages.push(data.note);
      $('p-info').textContent = messages.join(' ');
      $('p-info').classList.toggle('warn', skipped.length > 0 || outside > 0);
    }

    function renderTable() {
      const list = filtered();
      const pages = Math.max(1, Math.ceil(list.length / PAGE));
      page = Math.min(page, pages - 1);
      const rows = list.slice(page * PAGE, (page + 1) * PAGE);

      const field = (p, key) => {
        const input = el('input', { value: p[key] ?? '', 'data-key': key, 'aria-label': P.FIELDS[key] + ' σημείου ' + p.name });
        input.addEventListener('change', () => {
          let value = input.value.trim();
          if (key === 'x' || key === 'y' || key === 'z') {
            const number = value === '' && key === 'z' ? null : P.toNumber(value);
            if (number === null && !(key === 'z' && value === '')) {
              input.value = p[key] ?? '';
              return CS.status('Μη έγκυρος αριθμός: «' + value + '».', true);
            }
            value = number;
          }
          if (value !== p[key]) change(points.map(q => q.id === p.id ? { ...q, [key]: value } : q));
        });
        return el('td', {}, input);
      };

      const all = el('input', { type: 'checkbox', 'aria-label': 'Επιλογή όλων της σελίδας' });
      all.checked = rows.length > 0 && rows.every(p => selected.has(p.id));
      all.addEventListener('change', () => { rows.forEach(p => all.checked ? selected.add(p.id) : selected.delete(p.id)); renderTable(); });

      $('p-table').replaceChildren(el('table', {},
        el('tr', {}, el('th', {}, all), ...['Όνομα', 'Χ', 'Υ', 'Z', 'Κωδικός'].map(t => el('th', {}, t))),
        ...rows.map(p => {
          const box = el('input', { type: 'checkbox', 'aria-label': 'Επιλογή σημείου ' + p.name });
          box.checked = selected.has(p.id);
          box.addEventListener('change', () => { if (box.checked) selected.add(p.id); else selected.delete(p.id); updateButtons(); });
          const row = el('tr', { 'data-id': p.id, class: p.id === highlighted ? 'current' : valid(p) ? null : 'invalid' },
            el('td', {}, box), field(p, 'name'), field(p, 'x'), field(p, 'y'), field(p, 'z'), field(p, 'code'));
          row.addEventListener('focusin', () => CS.map.highlightPoint(valid(p) ? P.transform([p], from(), 'EPSG:2100')[0] : null));
          return row;
        })));

      $('p-pager').hidden = pages < 2;
      $('p-page').textContent = 'Σελίδα ' + (page + 1) + ' από ' + pages + ' (' + list.length + ' σημεία)';
      updateButtons();
    }

    function updateButtons() {
      $('p-delete').textContent = 'Διαγραφή' + (selected.size ? ' (' + selected.size + ')' : '');
      $('p-undo').textContent = 'Αναίρεση' + (history.length ? ' (' + history.length + ')' : '');
      $('p-unselect').hidden = !selected.size;
      CS.map.markPoints(selected);
    }

    function render(fit) {
      for (const id of [...selected]) if (!points.some(p => p.id === id)) selected.delete(id);
      renderInfo();
      renderTable();
      drawMap(fit);
      CS.draw.sync();
    }

    function open(withMapping) {
      $('p-body').hidden = false;
      $('p-mapping').hidden = !withMapping;
    }

    function reset() {
      history = [];
      draft = null;
      selected.clear();
      edited = false;
      page = 0;
      highlighted = null;
      $('p-search').value = '';
    }

    function columnsUi() {
      const width = Math.max(data.header?.length || 0, ...data.rows.slice(0, 50).map(r => r.cells.length));
      const label = i => (data.header?.[i] ?? 'Στήλη ' + (i + 1)) + ' (π.χ. ' + String(data.rows[0]?.cells[i] ?? '').slice(0, 14) + ')';
      $('p-columns').replaceChildren(...Object.entries(P.FIELDS).map(([key, title]) => {
        const select = el('select', { 'data-column': key }, el('option', { value: -1 }, '(καμία)'), ...[...Array(width).keys()].map(i => el('option', { value: i }, label(i))));
        select.value = data.map[key];
        select.addEventListener('change', () => {
          if (!discardOk()) { select.value = data.map[key]; return; }
          data.map[key] = Number(select.value);
          fromFile();
        });
        return el('label', {}, title, select);
      }));
      $('p-mapping').open = data.map.x < 0 || data.map.y < 0;
    }

    function fromFile() {
      const built = P.build(data, data.map);
      reset();
      points = withIds(built.points);
      skipped = built.skipped;
      const crs = P.guessCrs(points);
      if (crs) $('p-from').value = crs;
      render(true);
      save();
    }

    $('p-file').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const next = await P.read(file);
        if (!discardOk()) return;
        data = next;
        fileName = file.name.replace(/\.[^.]+$/, '');
        open(true);
        columnsUi();
        fromFile();
        CS.status('Διαβάστηκε το ' + file.name + '.');
      } catch (error) { fail(error); }
      finally { e.target.value = ''; }
    });

    $('p-new').addEventListener('click', () => {
      if (!discardOk()) return;
      data = null;
      points = [];
      skipped = [];
      fileName = 'simeia';
      reset();
      $('p-from').value = 'EPSG:2100';
      open(false);
      render();
      save();
      CS.status('Νέα λίστα. Πρόσθεσε σημεία με κλικ στον χάρτη ή με το «Νέο σημείο».');
    });

    $('p-from').addEventListener('change', () => { render(true); save(); });
    $('p-search').addEventListener('input', () => { page = 0; renderTable(); });
    $('p-prev').addEventListener('click', () => { page = Math.max(0, page - 1); renderTable(); });
    $('p-next').addEventListener('click', () => { page++; renderTable(); });

    // Το επόμενο όνομα: συνέχεια της αρίθμησης (π.χ. S12 -> S13).
    function nextName() {
      const last = points[points.length - 1]?.name || '';
      const m = /^(.*?)(\d+)$/.exec(last);
      if (!m) return String(points.length + 1);
      const used = new Set(points.map(p => p.name));
      let n = Number(m[2]);
      let name;
      do { name = m[1] + String(++n).padStart(m[2].length, '0'); } while (used.has(name));
      return name;
    }

    function addPoint(at2100) {
      const [x, y] = P.transform([{ x: at2100[0], y: at2100[1] }], 'EPSG:2100', from()).map(p => [p.x, p.y])[0];
      const point = { id: CS.uid(), name: nextName(), x: round(x), y: round(y), z: null, code: '' };
      $('p-search').value = '';
      page = Math.floor(points.length / PAGE);
      highlighted = point.id;
      change([...points, point]);
      reveal(point.id);
    }

    function reveal(id) {
      const row = $('p-table').querySelector('tr[data-id="' + id + '"]');
      row?.scrollIntoView({ block: 'nearest' });
    }

    const interactions = () => CS.map.editPoints(active ? {
      add: adding, move: moving, snap: $('p-snap').checked,
      onAdd: addPoint,
      onMove(id, at2100) {
        const moved = P.transform([{ x: at2100[0], y: at2100[1] }], 'EPSG:2100', from())[0];
        highlighted = id;
        change(points.map(p => p.id === id ? { ...p, x: round(moved.x), y: round(moved.y) } : p));
      },
      // Κλικ σε σημείο: μπαίνει ή βγαίνει από την επιλογή.
      onPick(id) {
        if (lining) return extendLine(id);
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        showRow(id);
        const point = points.find(p => p.id === id);
        CS.status((selected.has(id) ? 'Επιλέχθηκε το ' : 'Αποεπιλέχθηκε το ') + point.name + '. Επιλεγμένα: ' + selected.size + '.');
      },
      onBox(ids) {
        if (lining || !ids.length) return;
        ids.forEach(id => selected.add(id));
        showRow(ids[0]);
        CS.status('Επιλεγμένα: ' + selected.size + '.');
      }
    } : null);

    function showRow(id) {
      highlighted = id;
      $('p-search').value = '';
      page = Math.floor(points.findIndex(p => p.id === id) / PAGE);
      renderTable();
      reveal(id);
    }

    // Προσθήκη, μετακίνηση και σχεδίαση γραμμής δεν είναι ποτέ ενεργές μαζί.
    function setMode(mode) {
      if (lining && mode !== 'line') { lining = false; finishLine(false); }
      adding = mode === 'add';
      moving = mode === 'move';
      lining = mode === 'line';
      for (const [id, on] of [['p-add-map', adding], ['p-move', moving], ['p-line', lining]]) {
        $(id).classList.toggle('on', on);
        $(id).setAttribute('aria-pressed', on);
      }
      interactions();
    }

    $('p-add').addEventListener('click', () => addPoint(CS.map.map.getView().getCenter()));
    $('p-add-map').addEventListener('click', () => {
      setMode(adding ? null : 'add');
      CS.status(adding ? 'Κάθε κλικ στον χάρτη προσθέτει σημείο.' : 'Η προσθήκη με κλικ σταμάτησε.');
    });
    $('p-move').addEventListener('click', () => {
      setMode(moving ? null : 'move');
      CS.status(moving ? 'Σύρε ένα σημείο για να το μετακινήσεις. Πάτησε ξανά «Μετακίνηση» για να κλειδώσουν.' : 'Τα σημεία κλείδωσαν.');
    });
    $('p-line').addEventListener('click', () => {
      const start = !lining;
      setMode(start ? 'line' : null);
      if (start) CS.status('Κάνε κλικ στα σημεία με τη σειρά. Πάτησε ξανά «Γραμμή με κλικ» για τέλος.');
    });

    $('p-line-selected').addEventListener('click', () => {
      const ids = [...selected]; // με τη σειρά που επιλέχθηκαν
      if (ids.length < 2) return CS.status('Επίλεξε τουλάχιστον δύο σημεία.', true);
      CS.draw.add([shapeFrom(ids, false)]);
      CS.status('Η γραμμή ενώνει τα ' + ids.length + ' επιλεγμένα σημεία με τη σειρά που τα επέλεξες.');
    });

    $('p-line-code').addEventListener('click', () => {
      const groups = new Map();
      for (const p of points) if (p.code) groups.set(p.code, [...(groups.get(p.code) || []), p.id]);
      const existing = new Set(CS.draw.shapes().map(s => s.name));
      const wanted = [...groups].filter(([code, ids]) => ids.length > 1 && !existing.has(code));
      if (!wanted.length) return CS.status('Δεν υπάρχει νέος κωδικός με δύο ή περισσότερα σημεία.', true);
      if (!window.confirm('Θα δημιουργηθεί μία γραμμή για κάθε κωδικό: ' + wanted.slice(0, 15).map(([c, ids]) => c + ' (' + ids.length + ')').join(', ') + (wanted.length > 15 ? '…' : '') + '. Να συνεχίσω;')) return;
      CS.draw.add(wanted.map(([code, ids]) => shapeFrom(ids, false, code)));
      CS.status('Δημιουργήθηκαν ' + wanted.length + ' γραμμές από τους κωδικούς.');
    });

    $('p-snap').addEventListener('change', interactions);

    $('p-unselect').addEventListener('click', () => {
      selected.clear();
      highlighted = null;
      renderTable();
      CS.status('Η επιλογή καθαρίστηκε.');
    });

    $('p-delete').addEventListener('click', () => {
      if (!selected.size) return CS.status('Τσέκαρε πρώτα τα σημεία που θα διαγραφούν.', true);
      const count = selected.size;
      change(points.filter(p => !selected.has(p.id)));
      CS.status((count === 1 ? 'Διαγράφηκε 1 σημείο' : 'Διαγράφηκαν ' + count + ' σημεία') + '. Η «Αναίρεση» επαναφέρει τη διαγραφή.');
    });
    $('p-undo').addEventListener('click', () => {
      if (!history.length) return CS.status('Δεν υπάρχει αλλαγή για αναίρεση.');
      points = history.pop();
      draft = null;
      edited = history.length > 0;
      render();
      save();
    });

    const options = () => {
      const format = $('p-format').value;
      const wgs = P.FORMATS[format].wgs;
      $('p-to').disabled = !!wgs;
      if (wgs) $('p-to').value = 'EPSG:4326';
      $('p-text-wrap').hidden = format !== 'dxf';
      $('p-order-wrap').hidden = !['csv', 'csv2', 'txt', 'xlsx'].includes(format);
      $('p-header-wrap').hidden = !['csv', 'csv2'].includes(format);
    };
    $('p-format').addEventListener('change', options);
    options();

    $('p-download').addEventListener('click', () => {
      try {
        if (!points.length) throw new Error('Δεν υπάρχουν σημεία για εξαγωγή.');
        // Μαζί με τα σημεία βγαίνουν τα σχήματα της «Σχεδίασης» που έχουν κορυφή πάνω τους.
        const own = new Set(points.map(p => p.id));
        const linked = CS.draw.shapes().filter(s => s.rings.some(r => r.some(v => own.has(v.p))))
          .map(s => ({ name: s.name, layer: CS.draw.layers().find(l => l.id === s.layer).name, closed: s.type === 'polygon', pts: s.rings[0] }));
        const out = P.export(points, from(), $('p-format').value, {
          crs: $('p-to').value, order: $('p-order').value, header: $('p-header').checked,
          decimals: Math.min(8, Math.max(0, Math.round(Number($('p-decimals').value)))), textHeight: Number($('p-text').value) || 0.5
        }, fileName, linked);
        CS.exporter.download(out.filename, out.content);
        const dropped = linked.length && P.POINTS_ONLY.includes($('p-format').value);
        CS.status('Αποθηκεύτηκε το ' + out.filename + ' (' + points.length + ' σημεία' + (linked.length && !dropped ? ', ' + linked.length + ' γραμμές' : '') + ').' + (dropped ? ' Προσοχή: αυτή η μορφή δεν περιέχει τις γραμμές.' : ''), !!dropped);
      } catch (error) { fail(error); }
    });

    // Η επεξεργασία στον χάρτη ισχύει μόνο όσο είναι ανοιχτό το παράθυρο.
    P.setActive = function (on) {
      if (on === active && !on) return;
      active = on;
      if (!on) { CS.map.highlightPoint(null); setMode(null); }
      else interactions();
    };

    // Επαναφορά της λίστας της προηγούμενης φοράς.
    const kept = CS.store.get('points', null);
    if (kept?.points?.length) {
      points = kept.points;
      fileName = kept.name;
      $('p-from').value = kept.crs;
      open(false);
      render();
      // Γραμμές από παλιότερη έκδοση: μεταφέρονται στη «Σχεδίαση».
      if (kept.lines?.length) {
        CS.draw.add(kept.lines.map(l => shapeFrom(l.ids, l.closed, l.name)).filter(s => s.rings[0].length > 1));
        save();
      }
    }
  };
})();
