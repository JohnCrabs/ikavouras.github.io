// Σύνθεση σελίδων Α4 ως SVG με μονάδα 1 = 1 χιλιοστό. Το ίδιο SVG δίνει προεπισκόπηση, PDF, PNG.
(function () {
  const S = CS.sheet = {};
  const geo = CS.geo;
  const FONT = 'DejaVu';

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = v => Math.round(v * 1000) / 1000;

  const measurer = document.createElement('canvas').getContext('2d');
  const textWidth = (s, size, bold) => {
    measurer.font = (bold ? 'bold ' : '') + '100px ' + FONT + ', sans-serif';
    return measurer.measureText(s).width * size / 100;
  };

  function wrap(s, width, size, bold) {
    const out = [];
    for (const para of String(s ?? '').split('\n')) {
      let line = '';
      for (let word of para.split(/\s+/)) {
        const attempt = line ? line + ' ' + word : word;
        if (textWidth(attempt, size, bold) <= width) { line = attempt; continue; }
        if (line) out.push(line);
        while (textWidth(word, size, bold) > width && word.length > 1) {
          let k = word.length - 1;
          while (k > 1 && textWidth(word.slice(0, k), size, bold) > width) k--;
          out.push(word.slice(0, k));
          word = word.slice(k);
        }
        line = word;
      }
      out.push(line);
    }
    return out;
  }

  const T = (x, y, s, size = 2.8, o = {}) =>
    `<text x="${n(x)}" y="${n(y)}" font-family="${FONT}" font-size="${size}" font-weight="${o.bold ? 'bold' : 'normal'}" text-anchor="${o.anchor || 'start'}" fill="${o.fill || '#000'}"${o.rotate ? ` transform="rotate(${n(o.rotate)} ${n(x)} ${n(y)})"` : ''}>${esc(s)}</text>`;
  const L = (x1, y1, x2, y2, w = 0.2, color = '#000', dash) =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const Rect = (x, y, w, h, o = {}) =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${o.fill || 'none'}" stroke="${o.stroke || '#000'}" stroke-width="${o.width ?? 0.25}"/>`;

  S.styles = {
    parcels: { color: '#9a9a9a', width: 0.13 },
    blocks: { color: '#555', width: 0.18 },
    rg: { color: geo.LINE_COLORS.rg, width: 0.55 },
    og: { color: geo.LINE_COLORS.og, width: 0.55 },
    otherLines: { color: '#7b2d8e', width: 0.3, dash: '0.6 0.8' },
    parcel: { color: '#000', width: 0.7 }
  };

  // Πολεοδομικές γραμμές κατά είδος, με τη σειρά που σχεδιάζονται.
  function buildingLines(ctx) {
    const paths = list => list.flatMap(f => f.geometry?.paths || []);
    const rg = ctx.rg || [];
    return [
      { style: S.styles.og, paths: paths(ctx.og || []) },
      { style: S.styles.og, paths: paths(rg.filter(geo.isCoincident)), same: true },
      { style: S.styles.rg, paths: paths(rg.filter(f => !geo.isCoincident(f))) }
    ];
  }

  const niceStep = value => {
    const p = Math.pow(10, Math.floor(Math.log10(value)));
    return [1, 2, 5, 10].map(m => m * p).find(v => v >= value);
  };

  function northArrow(x, y) {
    return `<path d="M${x} ${y} L${x + 3} ${y + 10} L${x} ${y + 8} Z" fill="#000" stroke="#000" stroke-width="0.2"/>` +
      `<path d="M${x} ${y} L${x - 3} ${y + 10} L${x} ${y + 8} Z" fill="#fff" stroke="#000" stroke-width="0.2"/>` +
      T(x, y - 1.2, 'Β', 3.5, { bold: true, anchor: 'middle' });
  }

  function scaleBar(x, y, scale, maxWidth) {
    const metres = niceStep(maxWidth * scale / 1000 / 2.5);
    const len = Math.min(maxWidth, metres * 1000 / scale);
    let out = '';
    for (let i = 0; i < 4; i++) out += Rect(x + i * len / 4, y, len / 4, 1.4, { fill: i % 2 ? '#fff' : '#000', width: 0.15 });
    return out + T(x, y + 4, '0', 2.2, { anchor: 'middle' }) + T(x + len, y + 4, metres + ' μ.', 2.2, { anchor: 'middle' });
  }

  // Πίνακας όρων δόμησης. Σχεδιάζεται σε πλάτος 170 και κλιμακώνεται.
  function termsTable(x, y, width, rows) {
    const base = 170, cols = [60, 48, 62];
    const size = 3.2, pad = 2.2, lh = 4.4;
    let body = T(0, 5.5, 'ΠΙΝΑΚΑΣ ΟΡΩΝ ΔΟΜΗΣΗΣ', 4.8, { bold: true });
    body += L(0, 6.8, textWidth('ΠΙΝΑΚΑΣ ΟΡΩΝ ΔΟΜΗΣΗΣ', 4.8, true), 6.8, 0.5);
    let top = 10;
    const addRow = (cells, widths, bold) => {
      const wrapped = cells.map((c, i) => wrap(c, widths[i] - 2 * pad, size, bold));
      const h = Math.max(8, Math.max(...wrapped.map(w => w.length)) * lh + 3);
      let cx = 0;
      wrapped.forEach((lines, i) => {
        body += Rect(cx, top, widths[i], h);
        const start = top + h / 2 - (lines.length - 1) * lh / 2 + size * 0.35;
        lines.forEach((line, k) => {
          body += T(i === 0 ? cx + pad : cx + widths[i] / 2, start + k * lh, line, size, { bold, anchor: i === 0 ? 'start' : 'middle' });
        });
        cx += widths[i];
      });
      top += h;
    };
    addRow(CS.terms.header, cols, true);
    for (const r of rows) {
      if (r.merged) addRow([r.label, r.a], [cols[0], cols[1] + cols[2]]);
      else addRow([r.label, r.a, r.b], cols);
    }
    const k = width / base;
    return { height: top * k, svg: `<g transform="translate(${n(x)} ${n(y)}) scale(${n(k)})">${body}</g>` };
  }

  const page = (orientation, body) => {
    const [w, h] = orientation === 'landscape' ? [297, 210] : [210, 297];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">` +
      `<rect x="0" y="0" width="${w}" height="${h}" fill="#fff"/>` + body + '</svg>';
  };

  const layout = orientation => orientation === 'landscape'
    ? { w: 297, h: 210, title: [108.5, 15], frame: { x: 10, y: 20, w: 197, h: 180 }, side: { x: 211, y: 20, w: 76, h: 180 } }
    : { w: 210, h: 297, title: [105, 15], frame: { x: 10, y: 21, w: 190, h: 188 }, bottom: { x: 10, y: 212, w: 190, h: 75 } };

  // Αντιστοίχιση ΕΓΣΑ87 <-> χιλιοστά σελίδας.
  function projector(frame, center, scale) {
    const perMetre = 1000 / scale;
    const f = p => [frame.x + frame.w / 2 + (p[0] - center[0]) * perMetre, frame.y + frame.h / 2 - (p[1] - center[1]) * perMetre];
    f.extent = [center[0] - frame.w / 2 / perMetre, center[1] - frame.h / 2 / perMetre, center[0] + frame.w / 2 / perMetre, center[1] + frame.h / 2 / perMetre];
    return f;
  }

  const pathData = (pts, pr) => pts.map((p, i) => { const q = pr(p); return (i ? 'L' : 'M') + n(q[0]) + ' ' + n(q[1]); }).join(' ');
  const strokePath = (d, st, fill = 'none') =>
    `<path d="${d}" fill="${fill}" stroke="${st.color}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''} stroke-linejoin="round"/>`;

  // Αποκοπή τμήματος στο πλαίσιο (Liang-Barsky), ώστε να μη χρειάζεται clipPath.
  function clipSegment(a, b, e) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - e[0]], [dx, e[2] - a[0]], [-dy, a[1] - e[1]], [dy, e[3] - a[1]]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
    return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
  }

  function clipPaths(paths, extent) {
    const out = [];
    for (const path of paths) {
      let current = null;
      for (let i = 0; i < path.length - 1; i++) {
        const seg = clipSegment(path[i], path[i + 1], extent);
        if (!seg) { current = null; continue; }
        const last = current && current[current.length - 1];
        if (last && Math.hypot(last[0] - seg[0][0], last[1] - seg[0][1]) < 1e-6) current.push(seg[1]);
        else out.push(current = [seg[0], seg[1]]);
      }
    }
    return out;
  }
  S.clipPaths = clipPaths;

  const inside = (p, e) => p[0] > e[0] && p[0] < e[2] && p[1] > e[1] && p[1] < e[3];

  function titleBlock(x, y, w, h, o, extra) {
    let out = Rect(x, y, w, h, { width: 0.4 });
    let cy = y + 4.5;
    for (const line of wrap(o.title, w - 4, 3.2, true).slice(0, 2)) { out += T(x + w / 2, cy, line, 3.2, { bold: true, anchor: 'middle' }); cy += 3.9; }
    out += L(x, cy - 2, x + w, cy - 2);
    cy += 1.6;
    const fields = [['Θέση', o.place], ['ΚΑΕΚ', o.kaek], ['Εργοδότης', o.client], ['Μελετητής', o.engineer], ['Ημερομηνία', o.date], ...extra];
    for (const [label, value] of fields) {
      const lines = wrap(value || '', w - 26, 2.5).slice(0, 2);
      if (cy + lines.length * 3.2 > y + h - 2) break;
      out += T(x + 2, cy, label + ':', 2.5, { fill: '#444' });
      lines.forEach((line, i) => { out += T(x + 24, cy + i * 3.2, line, 2.5); });
      cy += Math.max(1, lines.length) * 3.2 + 1.1;
    }
    return out;
  }

  function legend(x, y, items) {
    let out = T(x, y + 2.5, 'ΥΠΟΜΝΗΜΑ', 2.6, { bold: true });
    items.forEach(([label, st], i) => {
      const cy = y + 7 + i * 4.4;
      out += L(x, cy - 0.9, x + 10, cy - 0.9, st.width, st.color, st.dash) + T(x + 12, cy, label, 2.4);
    });
    return out;
  }

  function coordsTable(x, y, w, h, ring) {
    const count = ring.length - 1;
    let out = T(x, y + 2.5, 'ΣΥΝΤΕΤΑΓΜΕΝΕΣ ΕΓΣΑ87', 2.6, { bold: true });
    const row = 3.3;
    const max = Math.max(0, Math.floor((h - 8) / row) - 1);
    const shown = count <= max ? count : Math.max(0, max - 1);
    out += T(x, y + 6.8, 'Σημ.', 2.2, { fill: '#444' }) + T(x + w * 0.52, y + 6.8, 'Χ', 2.2, { anchor: 'end', fill: '#444' }) + T(x + w, y + 6.8, 'Υ', 2.2, { anchor: 'end', fill: '#444' });
    out += L(x, y + 7.8, x + w, y + 7.8, 0.15);
    for (let i = 0; i < shown; i++) {
      const cy = y + 11 + i * row;
      out += T(x, cy, geo.vertexName(i, count), 2.2) + T(x + w * 0.52, cy, ring[i][0].toFixed(2), 2.2, { anchor: 'end' }) + T(x + w, cy, ring[i][1].toFixed(2), 2.2, { anchor: 'end' });
    }
    if (shown < count) out += T(x, y + 11 + shown * row, 'και ' + (count - shown) + ' ακόμη (βλ. αρχείο txt / DXF)', 2.2);
    return out;
  }

  // --- Πολεοδομικό διάγραμμα ---
  S.plan = async function (data, o) {
    const lay = layout(o.orientation);
    const frame = lay.frame;
    const pr = projector(frame, geo.center(data.rings), o.scale);
    const ext = pr.extent;
    const ctx = data.context;
    let body = T(lay.title[0], lay.title[1], o.title, 5, { bold: true, anchor: 'middle' });

    if (o.background) {
      const dpi = 200;
      const img = await CS.map.renderImage(ext, Math.round(frame.w * dpi / 25.4), Math.round(frame.h * dpi / 25.4), o.basemap);
      if (img) body += `<image x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" preserveAspectRatio="none" href="${img.url}"/>`;
    }

    const labels = [];
    const rings = (features) => features.flatMap(f => f.geometry?.rings || []);
    const paths = (features) => features.flatMap(f => f.geometry?.paths || []);

    if (o.parcels) {
      for (const p of clipPaths(rings(ctx.parcels || []), ext)) body += strokePath(pathData(p, pr), S.styles.parcels);
    }
    for (const p of clipPaths(rings(ctx.blocks || []), ext)) body += strokePath(pathData(p, pr), S.styles.blocks);
    for (const p of clipPaths(paths(ctx.otherLines || []), ext)) body += strokePath(pathData(p, pr), S.styles.otherLines);
    let coincident = false;
    for (const group of buildingLines(ctx)) {
      for (const p of clipPaths(group.paths, ext)) { body += strokePath(pathData(p, pr), group.style); coincident = coincident || !!group.same; }
    }

    // Αριθμοί οικοδομικών τετραγώνων, στο ορατό τμήμα τους.
    for (const f of ctx.blocks || []) {
      if (!f.attributes.OT_NUM || !f.geometry?.rings) continue;
      // Από τα σημεία του τετραγώνου μέσα στο πλαίσιο, το πιο απομακρυσμένο από το οικόπεδο και τα όριά του.
      let spot = null, best = 0;
      for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
        const q = [ext[0] + (ext[2] - ext[0]) * i / 16, ext[1] + (ext[3] - ext[1]) * j / 16];
        if (!geo.pointInRings(q, f.geometry.rings) || geo.pointInRings(q, data.rings)) continue;
        const room = Math.min(geo.distToPaths(q, data.rings), geo.distToPaths(q, f.geometry.rings));
        if (room > best) { best = room; spot = q; }
      }
      if (spot && !geo.pointInRings(spot, data.rings)) { const q = pr(spot); labels.push(T(q[0], q[1], 'ΟΤ ' + f.attributes.OT_NUM, 3, { anchor: 'middle', bold: true, fill: '#333' })); }
    }

    // Οικόπεδο και διαστάσεις.
    const d = data.rings.map(r => pathData(r, pr) + ' Z').join(' ');
    body += `<path d="${d}" fill="#ffb000" fill-opacity="0.18" fill-rule="evenodd" stroke="${S.styles.parcel.color}" stroke-width="${S.styles.parcel.width}"/>`;

    if (o.lengths) {
      const ring = data.rings[0];
      const sign = geo.signedArea(ring) > 0 ? 1 : -1;
      const count = ring.length - 1;
      for (const e of geo.edges(ring)) {
        if (!inside(e.a, ext) || !inside(e.b, ext)) continue;
        const a = pr(e.a), b = pr(e.b);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 7) continue;
        // Εσωτερική κάθετος σε συντεταγμένες σελίδας.
        const nx = (b[1] - a[1]) / len * sign, ny = -(b[0] - a[0]) / len * sign;
        let angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        const down = Math.cos((angle + 90) * Math.PI / 180) * nx + Math.sin((angle + 90) * Math.PI / 180) * ny > 0;
        const off = down ? 3 : 1.2;
        labels.push(T((a[0] + b[0]) / 2 + nx * off, (a[1] + b[1]) / 2 + ny * off, e.length.toFixed(2), 2.3, { anchor: 'middle', rotate: angle }));
      }
      const c = pr(geo.center(data.rings));
      for (let i = 0; i < count; i++) {
        if (!inside(ring[i], ext)) continue;
        const q = pr(ring[i]);
        const len = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
        labels.push(`<circle cx="${n(q[0])}" cy="${n(q[1])}" r="0.55" fill="#fff" stroke="#000" stroke-width="0.25"/>`);
        labels.push(T(q[0] + (q[0] - c[0]) / len * 4.2, q[1] + (q[1] - c[1]) / len * 4.2 + 1.1, geo.vertexName(i, count), 3, { bold: true, anchor: 'middle' }));
      }
    }
    const c = pr(geo.center(data.rings));
    if (inside(geo.center(data.rings), ext)) labels.push(T(c[0], c[1], 'Ε = ' + data.area.toFixed(2) + ' τ.μ.', 2.6, { anchor: 'middle', bold: true }));
    body += labels.join('');

    if (o.grid) {
      const step = niceStep(o.scale * 0.05);
      for (let gx = Math.ceil(ext[0] / step) * step; gx <= ext[2]; gx += step) {
        for (let gy = Math.ceil(ext[1] / step) * step; gy <= ext[3]; gy += step) {
          const q = pr([gx, gy]);
          if (q[0] - 2 < frame.x || q[0] + 2 > frame.x + frame.w || q[1] - 2 < frame.y || q[1] + 2 > frame.y + frame.h) continue;
          body += L(q[0] - 1.8, q[1], q[0] + 1.8, q[1], 0.15) + L(q[0], q[1] - 1.8, q[0], q[1] + 1.8, 0.15);
        }
        const q = pr([gx, ext[1]]);
        if (q[0] > frame.x + 8 && q[0] < frame.x + frame.w - 8) body += T(q[0] - 0.6, frame.y + frame.h - 2, 'Χ=' + gx, 2, { rotate: -90 });
      }
      for (let gy = Math.ceil(ext[1] / step) * step; gy <= ext[3]; gy += step) {
        const q = pr([ext[0], gy]);
        if (q[1] > frame.y + 6 && q[1] < frame.y + frame.h - 14) body += T(frame.x + 1.5, q[1] - 0.6, 'Υ=' + gy, 2);
      }
    }

    if (o.inset) {
      const width = 88;
      const height = termsTable(0, 0, width, data.rows).height;
      const b = geo.bbox(data.rings);
      const lo = pr([b[0], b[3]]), hi = pr([b[2], b[1]]);
      const right = frame.x + frame.w - width - 3, left = frame.x + 3;
      const bottom = frame.y + frame.h - height - 3, top = frame.y + 3;
      const overlap = ([x, y]) => Math.max(0, Math.min(x + width, hi[0] + 5) - Math.max(x, lo[0] - 5)) * Math.max(0, Math.min(y + height, hi[1] + 5) - Math.max(y, lo[1] - 5));
      const [x, y] = [[right, bottom], [left, bottom], [left, top]].sort((p, q) => overlap(p) - overlap(q))[0];
      body += Rect(x - 2, y - 1, width + 4, height + 3, { fill: '#fff' }) + termsTable(x, y, width, data.rows).svg;
    }

    body += Rect(frame.x + frame.w - 13, frame.y + 2, 11, 19, { fill: '#fff', width: 0.15 }) + northArrow(frame.x + frame.w - 7.5, frame.y + 7.5);
    body += Rect(frame.x, frame.y, frame.w, frame.h, { width: 0.4 });

    const items = [['Όριο οικοπέδου', S.styles.parcel], ['Ρυμοτομική γραμμή', S.styles.rg], ['Οικοδομική γραμμή', S.styles.og], ['Λοιπές πολεοδ. γραμμές', S.styles.otherLines], ['Οικοδομικό τετράγωνο', S.styles.blocks]];
    if (coincident) items.splice(3, 0, ['Ρ.Γ. και Ο.Γ. ταυτόσημες', S.styles.og]);
    if (o.parcels) items.push(['Γεωτεμάχια', S.styles.parcels]);
    const extra = [['Κλίμακα', '1:' + o.scale]];
    const credit = o.background && o.basemap.attr ? 'Υπόβαθρο: ' + o.basemap.attr + '. ' : '';
    const note = (credit + (o.note || '')).trim();

    if (o.orientation === 'landscape') {
      const s = lay.side;
      body += legend(s.x, s.y, items) + scaleBar(s.x, s.y + 35, o.scale, 55);
      if (o.coords) body += coordsTable(s.x, s.y + 44, s.w, 62, data.rings[0]);
      wrap(note, s.w, 2.1).slice(0, 9).forEach((line, i) => { body += T(s.x, s.y + 110 + i * 2.9, line, 2.1, { fill: '#333' }); });
      body += titleBlock(s.x, s.y + s.h - 42, s.w, 42, o, extra);
    } else {
      const b = lay.bottom;
      body += legend(b.x, b.y, items) + scaleBar(b.x, b.y + 40, o.scale, 40);
      if (o.coords) body += coordsTable(b.x + 52, b.y, 52, 56, data.rings[0]);
      body += titleBlock(b.x + 109, b.y, 81, 56, o, extra);
      wrap(note, b.w, 2.1).slice(0, 5).forEach((line, i) => { body += T(b.x, b.y + 62 + i * 2.9, line, 2.1, { fill: '#333' }); });
    }
    return { svg: page(o.orientation, body), frame, extent: ext, mm: [lay.w, lay.h], scale: o.scale };
  };

  // --- Οδοιπορική εξάρτηση ---
  S.route = async function (data, o) {
    const [w, h] = o.orientation === 'landscape' ? [297, 210] : [210, 297];
    const steps = o.steps && data.route ? data.route.steps : [];
    const stepsHeight = steps.length ? (o.orientation === 'landscape' ? 0 : 62) : 0;
    const stepsWidth = steps.length && o.orientation === 'landscape' ? 78 : 0;
    const frame = { x: 10, y: 21, w: w - 20 - stepsWidth, h: h - 21 - 38 - stepsHeight };
    const target = geo.center(data.rings);

    let center = target, scale = o.scale;
    const focus = [target];
    if (data.route) focus.push(...data.route.coords);
    else if (data.start) focus.push(data.start);
    if (o.fit && focus.length > 1) {
      const b = geo.bbox([focus]);
      center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const need = Math.max((b[2] - b[0]) * 1000 / (frame.w - 24), (b[3] - b[1]) * 1000 / (frame.h - 24));
      scale = [500, 1000, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000, 75000, 100000, 200000, 500000, 1000000, 2000000, 5000000].find(s => s >= need) || Math.ceil(need);
    }
    const pr = projector(frame, center, scale);
    const ext = pr.extent;

    let body = T(w / 2, 15, o.title, 5, { bold: true, anchor: 'middle' });
    const dpi = 150;
    const img = await CS.map.renderImage(ext, Math.round(frame.w * dpi / 25.4), Math.round(frame.h * dpi / 25.4), o.basemap);
    if (img) body += `<image x="${frame.x}" y="${frame.y}" width="${n(frame.w)}" height="${n(frame.h)}" preserveAspectRatio="none" href="${img.url}"/>`;

    if (data.route) {
      for (const p of clipPaths([data.route.coords], ext)) {
        body += strokePath(pathData(p, pr), { color: '#fff', width: 2.2 }) + strokePath(pathData(p, pr), { color: '#1450d2', width: 1.3 });
      }
    }
    const marker = (p, color, label) => {
      if (!inside(p, ext)) return '';
      const q = pr(p);
      const half = textWidth(label, 3, true) / 2 + 1.2;
      return `<circle cx="${n(q[0])}" cy="${n(q[1])}" r="2.2" fill="${color}" stroke="#fff" stroke-width="0.6"/>` +
        Rect(q[0] - half, q[1] - 8, half * 2, 4.6, { fill: '#fff', stroke: color }) + T(q[0], q[1] - 4.6, label, 3, { bold: true, anchor: 'middle' });
    };
    const q = pr(target);
    if (inside(target, ext)) body += `<circle cx="${n(q[0])}" cy="${n(q[1])}" r="6" fill="none" stroke="#d40000" stroke-width="0.8"/>`;
    const parcel = data.rings.flatMap(r => clipPaths([r], ext));
    for (const p of parcel) body += strokePath(pathData(p, pr), { color: '#d40000', width: 0.6 });
    if (data.start) body += marker(data.start, '#157a4a', 'Αφετηρία');
    body += marker(target, '#d40000', 'Θέση ακινήτου');
    body += Rect(frame.x + frame.w - 13, frame.y + 2, 11, 19, { fill: '#fff', width: 0.15 }) + northArrow(frame.x + frame.w - 7.5, frame.y + 7.5);
    body += Rect(frame.x, frame.y, frame.w, frame.h, { width: 0.4 });

    if (steps.length) {
      const sx = stepsWidth ? frame.x + frame.w + 4 : frame.x;
      const sy = stepsWidth ? frame.y : frame.y + frame.h + 3;
      const colW = stepsWidth ? stepsWidth - 4 : 93;
      const maxY = stepsWidth ? frame.y + frame.h : sy + stepsHeight - 3;
      body += T(sx, sy + 3, 'ΔΙΑΔΡΟΜΗ: ' + CS.route.summary(data.route), 2.8, { bold: true });
      let cx = sx, cy = sy + 8, column = 0, shown = 0;
      for (let i = 0; i < steps.length; i++) {
        const lines = wrap((i + 1) + '. ' + steps[i].text + (steps[i].distance > 0 ? ' (' + CS.route.distanceText(steps[i].distance) + ')' : ''), colW, 2.3);
        if (cy + (lines.length - 1) * 3 > maxY) {
          if (stepsWidth || column === 1) break;
          column = 1; cx = sx + 97; cy = sy + 8;
        }
        lines.forEach((line, k) => { body += T(cx, cy + k * 3, line, 2.3); });
        cy += lines.length * 3 + 0.4;
        shown++;
      }
      if (shown < steps.length) body += T(cx, cy, '(+' + (steps.length - shown) + ' βήματα)', 2.2, { fill: '#555' });
    }

    const by = h - 33;
    body += scaleBar(10, by + 4, scale, 45) + T(10, by + 13, 'Κλίμακα 1:' + scale, 2.6, { bold: true });
    const info = [o.place && 'Θέση: ' + o.place, o.kaek && 'ΚΑΕΚ: ' + o.kaek, 'Συντεταγμένες ΕΓΣΑ87: Χ=' + target[0].toFixed(0) + ', Υ=' + target[1].toFixed(0), [o.engineer, o.date].filter(Boolean).join(' · ')].filter(Boolean);
    info.forEach((line, i) => { body += T(65, by + 3 + i * 3.4, wrap(line, w - 75, 2.5)[0], 2.5); });
    const credit = [CS.config.credit, o.basemap.attr && 'Υπόβαθρο: ' + o.basemap.attr, data.route && 'Διαδρομή: OSRM / FOSSGIS, © OpenStreetMap'].filter(Boolean).join('. ');
    body += T(10, h - 12, wrap(credit, w - 20, 2)[0], 2, { fill: '#444' });
    return { svg: page(o.orientation, body), frame, extent: ext, mm: [w, h], scale, missingTiles: img?.failedTiles || 0 };
  };

  // Αποκοπή δακτυλίου στο πλαίσιο (Sutherland-Hodgman).
  function clipRing(ring, e) {
    let pts = ring.slice(0, -1);
    for (const [axis, limit, sign] of [[0, e[0], 1], [0, e[2], -1], [1, e[1], 1], [1, e[3], -1]]) {
      const keep = p => (p[axis] - limit) * sign >= 0;
      const out = [];
      pts.forEach((b, i) => {
        const a = pts[(i + pts.length - 1) % pts.length];
        if (keep(a) !== keep(b)) {
          const t = (limit - a[axis]) / (b[axis] - a[axis]);
          out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
        if (keep(b)) out.push(b);
      });
      pts = out;
      if (!pts.length) return null;
    }
    return pts.concat([pts[0]]);
  }

  // Ετικέτα με λευκό φόντο, για να διαβάζεται πάνω σε φωτογραφία.
  const boxed = (x, y, s, size, bold) => {
    const half = textWidth(s, size, bold) / 2 + 0.5;
    return `<rect x="${n(x - half)}" y="${n(y - size * 0.85)}" width="${n(half * 2)}" height="${n(size * 1.15)}" fill="#fff" fill-opacity="0.85"/>` + T(x, y, s, size, { bold, anchor: 'middle' });
  };

  // Εμβαδόν του οικοπέδου ανά κατηγορία, σε τ.μ.
  function forestShares(rings, forest) {
    const shares = {};
    const box = geo.bbox(rings);
    for (const f of forest.features) {
      const other = geo.bbox(f.rings);
      if (other[0] > box[2] || other[2] < box[0] || other[1] > box[3] || other[3] < box[1]) continue;
      const area = geo.overlapArea(rings, f.rings);
      if (area < 0.5) continue;
      const code = f.code + (f.reforest ? ' (ΑΝ)' : '');
      shares[code] = (shares[code] || 0) + area;
    }
    return shares;
  }

  // --- Απόσπασμα ορθοφωτοχάρτη, ιστορικής αεροφωτογραφίας ή δασικού χάρτη ---
  S.photo = async function (data, o) {
    const lay = layout(o.orientation);
    const frame = lay.frame;
    const pr = projector(frame, geo.center(data.rings), o.scale);
    const ext = pr.extent;
    const codes = CS.config.forestCodes;

    const dpi = 250;
    const [img, forest] = await Promise.all([
      CS.map.renderImage(ext, Math.round(frame.w * dpi / 25.4), Math.round(frame.h * dpi / 25.4), o.source),
      o.forest === 'none' ? null : CS.services.forestFor(o.forest, ext)
    ]);

    const own = forest ? await CS.services.forest(forest.key, geo.bbox(data.rings)) : null;

    let body = T(lay.title[0], lay.title[1], o.title, 4.6, { bold: true, anchor: 'middle' });
    if (img) body += `<image x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" preserveAspectRatio="none" href="${img.url}"/>`;

    const labels = [];
    const present = new Set();
    for (const f of forest?.features || []) {
      const clipped = f.rings.map(r => clipRing(r, ext)).filter(Boolean);
      if (!clipped.length) continue;
      const [color] = codes[f.code] || ['#888888'];
      present.add(f.code);
      if (f.reforest) present.add('ΑΝ');
      body += `<path d="${clipped.map(r => pathData(r, pr) + ' Z').join(' ')}" fill="${color}" fill-opacity="0.32" fill-rule="evenodd" stroke="${f.reforest ? codes['ΑΝ'][0] : color}" stroke-width="${f.reforest ? 0.7 : 0.4}"/>`;
      let spot = null, best = 0;
      for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) {
        const q = [ext[0] + (ext[2] - ext[0]) * i / 14, ext[1] + (ext[3] - ext[1]) * j / 14];
        if (!geo.pointInRings(q, f.rings) || geo.pointInRings(q, data.rings)) continue;
        const room = geo.distToPaths(q, clipped);
        if (room > best) { best = room; spot = q; }
      }
      if (spot && best * 1000 / o.scale > 3) { const q = pr(spot); labels.push(boxed(q[0], q[1], f.code + (f.reforest ? ' ΑΝ' : ''), 2.8, true)); }
    }

    const halo = (pts, st) => strokePath(pathData(pts, pr), { color: '#fff', width: st.width + 0.35, dash: st.dash }) + strokePath(pathData(pts, pr), st);
    if (o.parcels) for (const p of clipPaths((data.context.parcels || []).flatMap(f => f.geometry?.rings || []), ext)) body += strokePath(pathData(p, pr), { color: '#ffe600', width: 0.18 });
    let coincident = false;
    if (o.lines) {
      for (const group of buildingLines(data.context)) {
        for (const p of clipPaths(group.paths, ext)) { body += halo(p, group.style); coincident = coincident || !!group.same; }
      }
    }
    // Γαλάζιο περίγραμμα, για να μη συγχέεται με την κόκκινη οικοδομική.
    const outline = { color: '#00c8ff', width: 0.7 };
    for (const r of data.rings) for (const p of clipPaths([r], ext)) body += halo(p, outline);

    if (o.lengths) {
      const ring = data.rings[0];
      const count = ring.length - 1;
      const c = pr(geo.center(data.rings));
      // Γράμματα κορυφών μόνο όπου δεν πέφτουν το ένα πάνω στο άλλο.
      const placed = [];
      for (let i = 0; i < count; i++) {
        if (!inside(ring[i], ext)) continue;
        const q = pr(ring[i]);
        const len = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
        const at = [q[0] + (q[0] - c[0]) / len * 3.8, q[1] + (q[1] - c[1]) / len * 3.8 + 1];
        if (placed.some(p => Math.hypot(p[0] - at[0], p[1] - at[1]) < 3.5)) continue;
        placed.push(at);
        labels.push(boxed(at[0], at[1], geo.vertexName(i, count), 2.6, true));
      }
    }
    body += labels.join('');

    if (o.grid) {
      const step = niceStep(o.scale * 0.05);
      for (let gx = Math.ceil(ext[0] / step) * step; gx <= ext[2]; gx += step) {
        for (let gy = Math.ceil(ext[1] / step) * step; gy <= ext[3]; gy += step) {
          const q = pr([gx, gy]);
          if (q[0] - 2 < frame.x || q[0] + 2 > frame.x + frame.w || q[1] - 2 < frame.y || q[1] + 2 > frame.y + frame.h) continue;
          for (const [color, width] of [['#000', 0.5], ['#fff', 0.2]]) body += L(q[0] - 1.8, q[1], q[0] + 1.8, q[1], width, color) + L(q[0], q[1] - 1.8, q[0], q[1] + 1.8, width, color);
        }
        const q = pr([gx, ext[1]]);
        if (q[0] > frame.x + 8 && q[0] < frame.x + frame.w - 8) body += boxed(q[0], frame.y + frame.h - 1.5, 'Χ=' + gx, 2);
      }
      for (let gy = Math.ceil(ext[1] / step) * step; gy <= ext[3]; gy += step) {
        const q = pr([ext[0], gy]);
        if (q[1] > frame.y + 6 && q[1] < frame.y + frame.h - 8) body += boxed(frame.x + 8, q[1], 'Υ=' + gy, 2);
      }
    }

    body += Rect(frame.x + frame.w - 13, frame.y + 2, 11, 19, { fill: '#fff', width: 0.15 }) + northArrow(frame.x + frame.w - 7.5, frame.y + 7.5);
    body += Rect(frame.x, frame.y, frame.w, frame.h, { width: 0.4 });

    // Υπόμνημα: όρια και, αν υπάρχει, οι κατηγορίες δασικού χάρτη που φαίνονται.
    const lines = [['Όριο οικοπέδου', { color: outline.color, width: 0.7 }]];
    if (o.parcels) lines.push(['Γεωτεμάχια', { color: '#c9b600', width: 0.3 }]);
    if (o.lines) lines.push(['Ρυμοτομική γραμμή', S.styles.rg], ['Οικοδομική γραμμή', S.styles.og]);
    if (coincident) lines.push(['Ρ.Γ. και Ο.Γ. ταυτόσημες', S.styles.og]);

    const side = lay.side, bottom = lay.bottom;
    const col = side ? { x: side.x, y: side.y, w: side.w } : { x: bottom.x, y: bottom.y, w: 50 };
    body += legend(col.x, col.y, lines);
    let y = col.y + 7 + lines.length * 4.4 + 1;
    if (forest) {
      const list = Object.keys(codes).filter(c => present.has(c));
      for (const text of wrap(forest.title, col.w, 2.3, true)) { body += T(col.x, y, text, 2.3, { bold: true }); y += 3; }
      if (!list.length) {
        for (const text of wrap('Δεν βρέθηκαν στοιχεία του χάρτη στο πλαίσιο.', col.w, 2.2)) { body += T(col.x, y, text, 2.2); y += 2.9; }
      }
      for (const code of list) {
        const text = wrap(code + ': ' + codes[code][1], col.w - 6, 2.1);
        body += Rect(col.x, y - 2, 4, 2.4, { fill: codes[code][0], width: 0.15 });
        text.forEach((part, i) => { body += T(col.x + 5.5, y + i * 2.6, part, 2.1); });
        y += text.length * 2.6 + 0.8;
      }
    }
    const barY = side ? Math.max(y + 2, col.y + 40) : Math.max(y + 1, col.y + 52);
    body += scaleBar(col.x, barY, o.scale, 40);

    // Μεσαία στήλη: ποσοστά οικοπέδου ανά κατηγορία ή συντεταγμένες.
    const mid = side ? { x: side.x, y: barY + 9, w: side.w, h: side.y + side.h - 62 - barY - 9 } : { x: bottom.x + 54, y: bottom.y, w: 50, h: 56 };
    let my = mid.y;
    if (forest) {
      const shares = Object.entries(forestShares(data.rings, own));
      const missing = data.area - shares.reduce((s, [, area]) => s + area, 0);
      if (shares.length && missing > Math.max(1, data.area * 0.001)) shares.push(['Χωρίς στοιχεία', missing]);
      body += T(mid.x, my + 2.5, 'ΟΙΚΟΠΕΔΟ ΑΝΑ ΚΑΤΗΓΟΡΙΑ', 2.4, { bold: true });
      my += 6.5;
      if (!shares.length) { body += T(mid.x, my, 'Χωρίς στοιχεία χάρτη.', 2.2); my += 3; }
      for (const [code, area] of shares.slice(0, 7)) {
        body += T(mid.x, my, code + ':', 2.3) + T(mid.x + mid.w, my, area.toFixed(2) + ' τ.μ. (' + (area / data.area * 100).toFixed(1) + '%)', 2.3, { anchor: 'end' });
        my += 3.2;
      }
      my += 2;
    }
    if (o.coords && mid.y + mid.h - my > 14) body += coordsTable(mid.x, my, mid.w, mid.y + mid.h - my, data.rings[0]);

    const note = ('Υπόβαθρο: ' + o.source.name + ' (' + o.source.attr + '). ' + (o.note || '')).trim();
    if (side) {
      wrap(note, side.w, 2.1).slice(0, 6).forEach((text, i) => { body += T(side.x, side.y + side.h - 59 + i * 2.8, text, 2.1, { fill: '#333' }); });
      body += titleBlock(side.x, side.y + side.h - 40, side.w, 40, o, [['Κλίμακα', '1:' + o.scale]]);
    } else {
      body += titleBlock(bottom.x + 109, bottom.y, 81, 56, o, [['Κλίμακα', '1:' + o.scale]]);
      wrap(note, bottom.w, 2.1).slice(0, 4).forEach((text, i) => { body += T(bottom.x, bottom.y + 67 + i * 2.8, text, 2.1, { fill: '#333' }); });
    }
    return { svg: page(o.orientation, body), frame, extent: ext, mm: [lay.w, lay.h], scale: o.scale, missingTiles: img?.failedTiles || 0 };
  };

  // --- Σελίδα πίνακα ---
  S.table = async function (data, o) {
    const [w, h] = o.orientation === 'landscape' ? [297, 210] : [210, 297];
    const x = (w - 170) / 2;
    let body = T(w / 2, 17, o.title, 5, { bold: true, anchor: 'middle' });
    const table = termsTable(x, 25, 170, data.rows);
    body += table.svg;
    let y = 25 + table.height + 8;
    const info = [o.kaek && 'ΚΑΕΚ: ' + o.kaek, o.place && 'Θέση: ' + o.place, o.client && 'Εργοδότης: ' + o.client, o.engineer && 'Μελετητής: ' + o.engineer, 'Ημερομηνία: ' + o.date, o.note].filter(Boolean);
    for (const entry of info) {
      for (const line of wrap(entry, 170, 2.8)) {
        if (y > h - 8) break;
        body += T(x, y, line, 2.8);
        y += 4;
      }
    }
    return { svg: page(o.orientation, body), mm: [w, h] };
  };

  // --- Δήλωση: μία ή περισσότερες σελίδες ---
  S.declaration = async function (content, o) {
    const [w, h] = o.orientation === 'landscape' ? [297, 210] : [210, 297];
    const left = 20, width = w - 40, size = 3.5, lh = 5, indent = 12;

    // Πλήρης στοίχιση: οι λέξεις μοιράζονται σε όλο το πλάτος (εκτός από την τελευταία γραμμή της παραγράφου).
    const justified = (x, y, line, available) => {
      const words = line.split(' ');
      if (words.length < 2) return T(x, y, line, size);
      const used = words.reduce((s, word) => s + textWidth(word, size), 0);
      const gap = (available - used) / (words.length - 1);
      let cx = x;
      return words.map(word => { const out = T(cx, y, word, size); cx += textWidth(word, size) + gap; return out; }).join('');
    };

    const rows = [];
    content.text.split('\n').forEach((paragraph, i) => {
      if (!paragraph) return rows.push({ gap: true });
      const item = /^(\d+[).])\s+(.*)$/.exec(paragraph);
      const offset = item ? indent : 0;
      const lines = wrap(item ? item[2] : paragraph, width - offset, size);
      lines.forEach((line, k) => rows.push({ line, offset, marker: item && k === 0 ? item[1] : null, last: k === lines.length - 1, bold: paragraph === 'ΠΑΡΑΤΗΡΗΣΕΙΣ' }));
      if (i === 0) rows.push({ gap: true });
    });

    const header = () => T(left, 22, o.title, 4.4, { bold: true }) + L(left, 23.4, left + textWidth(o.title, 4.4, true), 23.4, 0.45);
    const sheets = [];
    let body = header(), y = 34;
    const flush = () => sheets.push({ svg: page(o.orientation, body), mm: [w, h] });
    const room = needed => { if (y + needed > h - 15) { flush(); body = header(); y = 34; } };
    for (const row of rows) {
      if (row.gap) { y += lh * 0.8; continue; }
      room(0);
      if (row.marker) body += T(left, y, row.marker, size);
      const x = left + row.offset;
      body += row.last || row.bold ? T(x, y, row.line, size, { bold: row.bold }) : justified(x, y, row.line, width - row.offset);
      y += lh;
    }
    room(28);
    y += 6;
    content.footer.forEach((line, i) => { body += T(left, y + i * lh, line, size); });
    flush();
    return { ...sheets[0], extra: sheets.slice(1) };
  };

  S.termsTable = termsTable;

  // Η γραμματοσειρά με ελληνικά: για την οθόνη και ενσωματωμένη στις εξαγωγές.
  let fontData = null;
  S.fonts = function () {
    if (!fontData) {
      fontData = (async () => {
        const out = {};
        for (const [weight, url] of Object.entries(CS.config.fonts)) {
          const res = await fetch(url);
          if (!res.ok) throw new Error('Δεν φορτώθηκε η γραμματοσειρά.');
          const bytes = new Uint8Array(await res.arrayBuffer());
          let binary = '';
          for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
          out[weight] = btoa(binary);
          const face = new FontFace(FONT, bytes.buffer, { weight });
          await face.load();
          document.fonts.add(face);
        }
        return out;
      })().catch(e => { fontData = null; throw e; });
    }
    return fontData;
  };
})();
