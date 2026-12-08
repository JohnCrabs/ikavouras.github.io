// Εξαγωγές: DXF (R12, ΕΓΣΑ87), PDF, PNG με world file, SVG, Excel, GeoJSON, txt.
(function () {
  const X = CS.exporter = {};
  const geo = CS.geo;

  X.download = function (name, content, type = 'application/octet-stream') {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };

  // ---------- DXF ----------
  // Τα ελληνικά γράφονται ως \U+XXXX ώστε να διαβάζονται ανεξάρτητα από κωδικοσελίδα.
  const dxfText = s => String(s).replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));

  const LAYERS = [
    ['OIKOPEDO', 7, 'CONTINUOUS'], ['KORYFES', 7, 'CONTINUOUS'], ['DIASTASEIS', 3, 'CONTINUOUS'],
    ['RYMOTOMIKI_GRAMMI', 3, 'CONTINUOUS'], ['OIKODOMIKI_GRAMMI', 1, 'CONTINUOUS'], ['RG_OG_TAYTOSIMES', 1, 'CONTINUOUS'], ['LOIPES_GRAMMES', 6, 'DASHED'],
    ['OIK_TETRAGONA', 8, 'CONTINUOUS'], ['GEOTEMAXIA', 9, 'CONTINUOUS'], ['KAEK', 9, 'CONTINUOUS'],
    ['KOINOXRISTOI', 42, 'CONTINUOUS'], ['PEZODROMOI', 4, 'CONTINUOUS'], ['AIGIALOS_REMA', 4, 'CONTINUOUS'],
    ['PINAKAS', 7, 'CONTINUOUS'], ['DASIKOS_KYROMENOS', 3, 'CONTINUOUS'], ['DASIKOS_ANARTHMENOS', 94, 'CONTINUOUS'],
    ['DASIKOS_1945_60', 40, 'CONTINUOUS'],
    ['SIMEIA', 1, 'CONTINUOUS'], ['ARITHMOI', 7, 'CONTINUOUS'], ['YPSOMETRA', 3, 'CONTINUOUS'], ['KODIKOI', 4, 'CONTINUOUS'],
    ['GRAMMES', 5, 'CONTINUOUS'], ['DILOSI', 7, 'CONTINUOUS']
  ];

  X.Dxf = Dxf;

  // Το DXF γράφεται σε Windows-1253, ώστε τα ελληνικά ονόματα layers να διαβάζονται από το CAD.
  const CP1253 = new Map([...new TextDecoder('windows-1253').decode(Uint8Array.from({ length: 128 }, (_, i) => 128 + i))].map((c, i) => [c, 128 + i]));
  const encode = s => Uint8Array.from(s, c => c.charCodeAt(0) < 128 ? c.charCodeAt(0) : CP1253.get(c) ?? 95);

  // Όνομα layer αποδεκτό από DXF R12: χωρίς κενά και ειδικά σύμβολα, έως 31 χαρακτήρες.
  X.layerName = s => [...String(s).trim().replace(/[\s<>\/\\":;?*|=,`'.]+/g, '_')].map(c => c.charCodeAt(0) < 128 || CP1253.has(c) ? c : '_').join('').slice(0, 31) || 'LAYER';

  function Dxf(extraLayers = []) {
    const layers = LAYERS.concat(extraLayers.filter(l => !LAYERS.some(k => k[0] === l[0])));
    const out = [];
    const used = new Set();
    const ext = [Infinity, Infinity, -Infinity, -Infinity];
    const g = (code, value) => { if (code === 8) used.add(value); out.push(String(code), String(value)); };
    const grow = p => { ext[0] = Math.min(ext[0], p[0]); ext[1] = Math.min(ext[1], p[1]); ext[2] = Math.max(ext[2], p[0]); ext[3] = Math.max(ext[3], p[1]); };
    const num = v => v.toFixed(3);
    return {
      polyline(layer, pts, closed, decimals = 3) {
        const list = closed && pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9 ? pts.slice(0, -1) : pts;
        if (list.length < 2) return;
        const solid = list.every(p => p.length > 2); // με υψόμετρο σε όλες τις κορυφές: 3D πολυγραμμή
        g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, (closed ? 1 : 0) + (solid ? 8 : 0));
        for (const p of list) {
          grow(p);
          g(0, 'VERTEX'); g(8, layer); g(10, p[0].toFixed(decimals)); g(20, p[1].toFixed(decimals)); g(30, solid ? num(p[2]) : 0);
          if (solid) g(70, 32);
        }
        g(0, 'SEQEND'); g(8, layer);
      },
      text(layer, p, height, value, rotation = 0, center = false, z = 0, decimals = 3) {
        grow(p);
        g(0, 'TEXT'); g(8, layer); g(10, p[0].toFixed(decimals)); g(20, p[1].toFixed(decimals)); g(30, num(z)); g(40, height.toFixed(Math.max(3, decimals))); g(1, dxfText(value));
        if (rotation) g(50, num(rotation));
        g(7, 'STANDARD');
        if (center) { g(72, 1); g(11, p[0].toFixed(decimals)); g(21, p[1].toFixed(decimals)); g(31, num(z)); }
      },
      point(layer, p, z = 0, decimals = 3) { grow(p); g(0, 'POINT'); g(8, layer); g(10, p[0].toFixed(decimals)); g(20, p[1].toFixed(decimals)); g(30, num(z)); },
      toBytes() {
        const head = [];
        const h = (code, value) => head.push(String(code), String(value));
        h(0, 'SECTION'); h(2, 'HEADER');
        h(9, '$ACADVER'); h(1, 'AC1009');
        h(9, '$DWGCODEPAGE'); h(3, 'ANSI_1253');
        h(9, '$EXTMIN'); h(10, num(ext[0] === Infinity ? 0 : ext[0])); h(20, num(ext[1] === Infinity ? 0 : ext[1]));
        h(9, '$EXTMAX'); h(10, num(ext[2] === -Infinity ? 0 : ext[2])); h(20, num(ext[3] === -Infinity ? 0 : ext[3]));
        h(9, '$LTSCALE'); h(40, '1.0');
        h(0, 'ENDSEC');
        h(0, 'SECTION'); h(2, 'TABLES');
        h(0, 'TABLE'); h(2, 'LTYPE'); h(70, 2);
        h(0, 'LTYPE'); h(2, 'CONTINUOUS'); h(70, 0); h(3, 'Solid line'); h(72, 65); h(73, 0); h(40, '0.0');
        h(0, 'LTYPE'); h(2, 'DASHED'); h(70, 0); h(3, '__ __ __'); h(72, 65); h(73, 2); h(40, '1.5'); h(49, '1.0'); h(49, '-0.5');
        h(0, 'ENDTAB');
        const present = layers.filter(l => used.has(l[0]));
        h(0, 'TABLE'); h(2, 'LAYER'); h(70, present.length);
        for (const [name, color, type] of present) { h(0, 'LAYER'); h(2, name); h(70, 0); h(62, color); h(6, type); }
        h(0, 'ENDTAB');
        h(0, 'TABLE'); h(2, 'STYLE'); h(70, 1);
        h(0, 'STYLE'); h(2, 'STANDARD'); h(70, 0); h(40, '0.0'); h(41, '1.0'); h(50, '0.0'); h(71, 0); h(42, '2.5'); h(3, 'arial.ttf'); h(4, '');
        h(0, 'ENDTAB');
        h(0, 'ENDSEC');
        h(0, 'SECTION'); h(2, 'ENTITIES');
        return encode(head.concat(out, ['0', 'ENDSEC', '0', 'EOF', '']).join('\r\n'));
      }
    };
  }

  // Σχέδιο σε πραγματικές συντεταγμένες ΕΓΣΑ87, μονάδες μέτρα.
  const FOREST_LAYERS = { kyr: 'DASIKOS_KYROMENOS', anart: 'DASIKOS_ANARTHMENOS', hist: 'DASIKOS_1945_60' };

  X.planDxf = function (data, scale, forests = []) {
    const dxf = Dxf();
    const ctx = data.context;
    const th = scale * 0.0025; // ύψος κειμένου 2.5 mm στο χαρτί
    const paths = (layer, features) => features.forEach(f => (f.geometry?.paths || []).forEach(p => dxf.polyline(layer, p, false)));
    const rings = (layer, features) => features.forEach(f => (f.geometry?.rings || []).forEach(r => dxf.polyline(layer, r, true)));

    paths('RYMOTOMIKI_GRAMMI', (ctx.rg || []).filter(f => !geo.isCoincident(f)));
    paths('RG_OG_TAYTOSIMES', (ctx.rg || []).filter(geo.isCoincident));
    paths('OIKODOMIKI_GRAMMI', ctx.og || []);
    paths('LOIPES_GRAMMES', ctx.otherLines || []);
    paths('AIGIALOS_REMA', [...(ctx.coast || []), ...(ctx.stream || [])]);
    rings('OIK_TETRAGONA', ctx.blocks || []);
    rings('KOINOXRISTOI', ctx.common || []);
    rings('PEZODROMOI', ctx.pedestrian || []);
    rings('GEOTEMAXIA', ctx.parcels || []);
    for (const f of ctx.parcels || []) {
      if (f.attributes.KAEK && f.geometry?.rings) {
        const c = geo.center(f.geometry.rings);
        if (geo.pointInRings(c, f.geometry.rings)) dxf.text('KAEK', c, th * 0.7, f.attributes.KAEK, 0, true);
      }
    }
    for (const f of ctx.blocks || []) {
      if (f.attributes.OT_NUM && f.geometry?.rings) dxf.text('OIK_TETRAGONA', geo.center(f.geometry.rings), th * 1.4, 'ΟΤ ' + f.attributes.OT_NUM, 0, true);
    }

    for (const forest of forests) {
      const layer = FOREST_LAYERS[forest.key];
      for (const f of forest.features) {
        f.rings.forEach(r => dxf.polyline(layer, r, true));
        // Ο κωδικός γράφεται μέσα στο πολύγωνο, κοντά στο οικόπεδο.
        const b = ctx.bbox;
        let spot = null, best = Infinity;
        for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
          const q = [b[0] + (b[2] - b[0]) * i / 20, b[1] + (b[3] - b[1]) * j / 20];
          const d = Math.hypot(q[0] - (b[0] + b[2]) / 2, q[1] - (b[1] + b[3]) / 2);
          if (d < best && geo.pointInRings(q, f.rings)) { best = d; spot = q; }
        }
        if (spot) dxf.text(layer, spot, th * 1.2, f.code + (f.reforest ? ' ΑΝ' : ''), 0, true);
      }
    }

    data.rings.forEach(r => dxf.polyline('OIKOPEDO', r, true));
    const ring = data.rings[0];
    const count = ring.length - 1;
    const c = geo.center(data.rings);
    for (let i = 0; i < count; i++) {
      const p = ring[i];
      const len = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
      dxf.point('KORYFES', p);
      dxf.text('KORYFES', [p[0] + (p[0] - c[0]) / len * th * 1.5, p[1] + (p[1] - c[1]) / len * th * 1.5], th, geo.vertexName(i, count), 0, true);
    }
    for (const e of geo.edges(ring)) {
      let angle = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180 / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      dxf.text('DIASTASEIS', [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], th * 0.9, e.length.toFixed(2), angle, true);
    }
    dxf.text('OIKOPEDO', c, th, 'Ε = ' + data.area.toFixed(2) + ' τ.μ.', 0, true);
    dxf.text('PINAKAS', [ctx.bbox[0], ctx.bbox[1] - th * 3], th, CS.config.credit);
    return dxf.toBytes();
  };

  // Πίνακας όρων ως γραμμές και κείμενα, δίπλα στο οικόπεδο, σε μέγεθος για την κλίμακα.
  X.tableDxf = function (data, scale) {
    const dxf = Dxf();
    const k = scale / 1000; // 1 mm χαρτιού σε μέτρα
    const b = geo.bbox(data.rings);
    const x0 = b[2] + 20 * k, y0 = b[3];
    const cols = [55, 55, 70];
    const wrapChars = (s, width) => {
      const max = Math.floor(width / 1.9);
      const out = [''];
      for (const w of String(s).split(' ')) {
        if (out[out.length - 1] && (out[out.length - 1] + ' ' + w).length > max) out.push(w);
        else out[out.length - 1] += (out[out.length - 1] ? ' ' : '') + w;
      }
      return out;
    };
    dxf.text('PINAKAS', [x0, y0 + 3 * k], 3.5 * k, 'ΠΙΝΑΚΑΣ ΟΡΩΝ ΔΟΜΗΣΗΣ');
    let y = y0;
    const row = (cells, widths) => {
      const lines = cells.map((c, i) => wrapChars(c, widths[i] - 3));
      const h = (Math.max(...lines.map(l => l.length)) * 4.2 + 2.8) * k;
      let x = x0;
      lines.forEach((l, i) => {
        const w = widths[i] * k;
        dxf.polyline('PINAKAS', [[x, y], [x + w, y], [x + w, y - h], [x, y - h]], true);
        l.forEach((line, j) => {
          const ty = y - h / 2 + ((l.length - 1) * 2.1 - j * 4.2 - 1.25) * k;
          dxf.text('PINAKAS', i === 0 ? [x + 1.5 * k, ty] : [x + w / 2, ty], 2.5 * k, line, 0, i !== 0);
        });
        x += w;
      });
      y -= h;
    };
    row(CS.terms.header, cols);
    for (const r of data.rows) {
      if (r.merged) row([r.label, r.a], [cols[0], cols[1] + cols[2]]);
      else row([r.label, r.a, r.b], cols);
    }
    return dxf.toBytes();
  };

  // Η δήλωση ως γραμμές κειμένου, δίπλα στο οικόπεδο, σε μέγεθος για την κλίμακα.
  X.declarationDxf = function (data, content, title, scale) {
    const dxf = Dxf();
    const k = scale / 1000;
    const b = geo.bbox(data.rings);
    const x = b[2] + 20 * k;
    let y = b[3];
    const line = (value, height = 2.5) => { if (value) dxf.text('DILOSI', [x, y], height * k, value); y -= height * 1.8 * k; };
    line(title, 3.5);
    for (const paragraph of content.text.split('\n')) {
      let current = '';
      for (const word of paragraph.split(' ')) {
        if (current && (current + ' ' + word).length > 90) { line(current); current = word; }
        else current += (current ? ' ' : '') + word;
      }
      line(current);
    }
    line('');
    content.footer.forEach(value => line(value));
    return dxf.toBytes();
  };

  // ---------- Σελίδες ----------
  async function rasterize(sheet, dpi) {
    const fonts = await CS.sheet.fonts();
    const face = Object.entries(fonts).map(([w, b64]) => `@font-face{font-family:DejaVu;font-weight:${w};src:url(data:font/ttf;base64,${b64})}`).join('');
    const w = Math.round(sheet.mm[0] * dpi / 25.4), h = Math.round(sheet.mm[1] * dpi / 25.4);
    const svg = sheet.svg
      .replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${w}" height="${h}"`)
      .replace(/(<svg[^>]*>)/, `$1<style>${face}</style>`);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      // Δεύτερη προσπάθεια σχεδίασης: οι ενσωματωμένες γραμματοσειρές φορτώνουν με μικρή καθυστέρηση.
      await new Promise(r => setTimeout(r, 300));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
      if (!blob) throw new Error('Η εικόνα είναι πολύ μεγάλη για τον browser. Δοκίμασε μικρότερη ανάλυση.');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }

  X.png = async function (sheet, dpi, name) {
    const blob = await rasterize(sheet, dpi);
    X.download(name + '.png', blob);
    if (!sheet.extent) return 'Η εικόνα αποθηκεύτηκε.';
    // World file για όλη τη σελίδα: το πλαίσιο του χάρτη είναι προσανατολισμένο στον βορρά.
    const px = sheet.scale * 25.4 / dpi / 1000;
    const left = sheet.extent[0] - sheet.frame.x * sheet.scale / 1000;
    const top = sheet.extent[3] + sheet.frame.y * sheet.scale / 1000;
    const exactX = sheet.mm[0] * sheet.scale / 1000 / Math.round(sheet.mm[0] * dpi / 25.4);
    const exactY = sheet.mm[1] * sheet.scale / 1000 / Math.round(sheet.mm[1] * dpi / 25.4);
    const world = [exactX, 0, 0, -exactY, left + exactX / 2, top - exactY / 2].map(v => v.toFixed(8)).join('\r\n') + '\r\n';
    await new Promise(r => setTimeout(r, 400));
    X.download(name + '.pgw', world, 'text/plain');
    const w = sheet.mm[0] * sheet.scale / 1000, h = sheet.mm[1] * sheet.scale / 1000;
    return `Για εισαγωγή σε CAD: κάτω αριστερή γωνία Χ=${left.toFixed(3)}, Υ=${(top - h).toFixed(3)}, πλάτος εικόνας ${w.toFixed(3)} μ., ύψος ${h.toFixed(3)} μ. (1 pixel = ${(px * 100).toFixed(2)} cm). Το αρχείο .pgw κρατήστε το δίπλα στην εικόνα.`;
  };

  X.pdf = async function (sheets, name) {
    const fonts = await CS.sheet.fonts();
    const orientation = s => s.mm[0] > s.mm[1] ? 'landscape' : 'portrait';
    const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: orientation(sheets[0]), compress: true });
    for (const [weight, b64] of Object.entries(fonts)) {
      doc.addFileToVFS(`DejaVu-${weight}.ttf`, b64);
      doc.addFont(`DejaVu-${weight}.ttf`, 'DejaVu', weight);
    }
    sheets = sheets.flatMap(s => [s, ...(s.extra || [])]);
    const host = document.getElementById('render-host');
    for (let i = 0; i < sheets.length; i++) {
      if (i) doc.addPage('a4', orientation(sheets[i]));
      const element = new DOMParser().parseFromString(sheets[i].svg, 'image/svg+xml').documentElement;
      const node = document.importNode(element, true);
      host.appendChild(node);
      try { await doc.svg(node, { x: 0, y: 0, width: sheets[i].mm[0], height: sheets[i].mm[1] }); }
      finally { node.remove(); }
    }
    X.download(name + '.pdf', doc.output('blob'));
  };

  X.xlsx = function (data, info, name) {
    const rows = [['ΠΙΝΑΚΑΣ ΟΡΩΝ ΔΟΜΗΣΗΣ'], [], CS.terms.header];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
    for (const r of data.rows) {
      if (r.merged) merges.push({ s: { r: rows.length, c: 1 }, e: { r: rows.length, c: 2 } });
      rows.push(r.merged ? [r.label, r.a] : [r.label, r.a, r.b]);
    }
    rows.push([]);
    for (const line of info) rows.push(line);
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!merges'] = merges;
    ws['!cols'] = [{ wch: 32 }, { wch: 30 }, { wch: 44 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Όροι δόμησης');
    XLSX.writeFile(wb, name + '.xlsx');
  };

  X.geojson = function (data) {
    return JSON.stringify({
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::2100' } },
      features: [{ type: 'Feature', properties: { KAEK: data.kaek || null, area: Number(data.area.toFixed(2)) }, geometry: { type: 'Polygon', coordinates: data.rings } }]
    });
  };

  X.txt = function (data) {
    const ring = data.rings[0];
    const count = ring.length - 1;
    return ring.slice(0, count).map((p, i) => geo.vertexName(i, count) + '\t' + p[0].toFixed(3) + '\t' + p[1].toFixed(3)).join('\r\n') + '\r\n';
  };
})();
