/* Builds the Gantt chart as a standalone SVG string. One SVG unit = one typographic point,
   so the font size chosen in the UI is the printed font size at the selected page width. */
(function (CG) {
  'use strict';

  const PT_PER_MM = 72 / 25.4;
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n2 = v => Math.round(v * 100) / 100;

  /* Approximate advance widths (Arial, scaled per font), so layout is identical everywhere (no canvas needed). */
  let fontWidth = 1;
  function textWidth(text, size, bold) {
    let w = 0;
    for (const c of String(text)) {
      if ('il.,:;|!\'ij'.includes(c)) w += 0.25;
      else if ('ftr()[]-/ I'.includes(c)) w += 0.31;
      else if ('mMW@'.includes(c)) w += 0.87;
      else if (c >= 'A' && c <= 'Z') w += 0.69;
      else w += 0.54;
    }
    return w * size * fontWidth * (bold ? 1.07 : 1);
  }

  function ellipsize(text, maxW, size, bold) {
    if (textWidth(text, size, bold) <= maxW) return text;
    let t = text;
    while (t && textWidth(t + '…', size, bold) > maxW) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  function wrap(text, maxW, size, bold, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (let i = 0; i < words.length; i++) {
      const next = line ? line + ' ' + words[i] : words[i];
      if (!line || textWidth(next, size, bold) <= maxW) { line = next; continue; }
      if (lines.length === maxLines - 1) { line = line + ' ' + words.slice(i).join(' '); break; }
      lines.push(line);
      line = words[i];
    }
    if (line) lines.push(line);
    return lines.map(l => ellipsize(l, maxW, size, bold));
  }

  function mix(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const ch = shift => Math.round(((n >> shift) & 255) * (1 - amount) + 255 * amount);
    return '#' + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('');
  }

  function toGray(hex) {
    const n = parseInt(hex.slice(1), 16);
    const y = Math.round(0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255));
    return '#' + y.toString(16).padStart(2, '0').repeat(3);
  }

  /* Readable text colour on a filled background. */
  function inkOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 150 ? '#111111' : '#ffffff';
  }

  const darken = (hex, amount) => {
    const n = parseInt(hex.slice(1), 16);
    return '#' + [16, 8, 0].map(s => Math.round(((n >> s) & 255) * (1 - amount)).toString(16).padStart(2, '0')).join('');
  };

  /* Greedy placement of marker labels in as few lanes as possible. */
  function placeMarkers(items, xOf, size, left, right) {
    const byMonth = new Map();
    for (const it of items) {
      if (!byMonth.has(it.month)) byMonth.set(it.month, []);
      byMonth.get(it.month).push(it);
    }
    const lanes = [];
    const r = size * 0.45;
    const placed = [...byMonth.keys()].sort((a, b) => a - b).map(month => {
      const group = byMonth.get(month);
      const label = group.map(g => g.id).join(', ');
      const x = xOf(month);
      const tw = textWidth(label, size);
      const flip = x + r + 2 + tw > right && x - r - 2 - tw >= left;
      const from = flip ? x - r - 2 - tw : x - r;
      const to = flip ? x + r : x + r + 2 + tw;
      let lane = lanes.findIndex(end => from > end + 2);
      if (lane < 0) lane = lanes.push(0) - 1;
      lanes[lane] = to;
      return { x, lane, label, flip, month, title: group.map(g => `${g.id} ${g.title} (M${month})`).join('\n') };
    });
    return { placed, lanes: lanes.length, r };
  }

  function buildChart(data) {
    const { project, display } = data;
    const page = CG.PAGES[display.page];
    const D = project.duration;
    const fs = display.font;
    const lh = fs * 1.2;
    const W = n2(page.w * PT_PER_MM);
    const labelW = n2(W * display.labelWidth / 100);
    const cell = (W - 1 - labelW) / D;
    const X = m => n2(labelW + m * cell);
    const mid = m => labelW + (m - 0.5) * cell;
    const color = c => (display.grayscale ? toGray(c) : c);
    const theme = CG.resolveTheme(display);
    const font = CG.FONTS[theme.font];
    fontWidth = font.width;
    const msColor = color(theme.milestoneColor);
    const dlvColor = color(theme.deliverableColor);
    const solid = theme.headerStyle === 'solid';
    const headFill = color(theme.headerColor);
    const headInk = inkOn(headFill);
    const headStroke = solid ? mix(headFill, 0.35) : '#9aa4b0';
    const periodFill = i => (solid ? mix(headFill, i % 2 ? 0.12 : 0) : darken(headFill, i % 2 ? 0.09 : 0.04));
    const radius = h => (theme.corners === 'pill' ? h / 2 : theme.corners === 'square' ? 0 : fs * 0.11);
    const out = [];

    const rect = (x, y, w, h, fill, extra = '') =>
      out.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="${fill}"${extra}/>`);
    const line = (x1, y1, x2, y2, stroke, width, extra = '') =>
      out.push(`<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="${stroke}" stroke-width="${width}"${extra}/>`);
    const text = (x, y, s, { anchor = 'start', bold = false, fill = '#111', size = fs } = {}) =>
      out.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${size}" text-anchor="${anchor}" fill="${fill}"${bold ? ' font-weight="bold"' : ''}>${esc(s)}</text>`);
    const polygon = (points, fill, extra = '') =>
      out.push(`<polygon points="${points.map(([px, py]) => `${n2(px)},${n2(py)}`).join(' ')}" fill="${fill}"${extra}/>`);
    const marker = (shape, x, y, r, fill) => {
      const edge = ' stroke="#fff" stroke-width="0.5"';
      if (shape === 'circle') out.push(`<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r * 0.9)}" fill="${fill}"${edge}/>`);
      else if (shape === 'square') rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6, fill, edge);
      else if (shape === 'triangle') polygon([[x, y - r], [x + r * 1.1, y + r * 0.9], [x - r * 1.1, y + r * 0.9]], fill, edge);
      else if (shape === 'flag') {
        line(x - r * 0.7, y - r * 1.15, x - r * 0.7, y + r * 1.15, fill, n2(r * 0.35));
        polygon([[x - r * 0.7, y - r * 1.15], [x + r * 1.1, y - r * 0.55], [x - r * 0.7, y + r * 0.1]], fill);
      } else if (shape === 'star') {
        polygon(Array.from({ length: 10 }, (_, i) => {
          const a = -Math.PI / 2 + i * Math.PI / 5;
          const rad = (i % 2 ? 0.45 : 1) * r * 1.25;
          return [x + rad * Math.cos(a), y + rad * Math.sin(a)];
        }), fill);
      } else polygon([[x, y - r], [x + r, y], [x, y + r], [x - r, y]], fill, edge);
    };
    const bar = (x, y, w, h, fill, shape) => {
      if (shape !== 'bracket') return rect(x, y, w, h, fill, ` rx="${n2(radius(h))}"`);
      /* Summary bracket: a thin beam with a downward tip at each end. */
      const tip = Math.min(h * 0.6, w / 2);
      rect(x, y, w, h * 0.5, fill);
      polygon([[x, y], [x + tip, y + h * 0.5], [x, y + h]], fill);
      polygon([[x + w, y], [x + w - tip, y + h * 0.5], [x + w, y + h]], fill);
    };

    /* ---- header ---- */
    const headH = lh + 3;
    const ends = display.showPeriods ? CG.periodEnds(data) : [];
    const start = display.showCalendar && /^\d{4}-(0[1-9]|1[0-2])$/.test(project.start) ? project.start.split('-').map(Number) : null;
    let y = 0.5;
    const headerTop = y;
    const headerRows = 1 + (ends.length ? 1 : 0) + (start ? 1 : 0);
    if (solid) rect(0.5, headerTop, labelW - 0.5, headerRows * headH, headFill);
    const headText = (x, ty, s, opts) => text(x, ty, s, { fill: headInk, ...opts });

    if (ends.length) {
      let prev = 0;
      ends.forEach((end, i) => {
        rect(X(prev), y, (end - prev) * cell, headH, periodFill(i), ` stroke="${headStroke}" stroke-width="0.5"`);
        const full = `Reporting period ${i + 1}`;
        const label = textWidth(full, fs) < (end - prev) * cell - 4 ? full : `RP${i + 1}`;
        if (textWidth(label, fs) < (end - prev) * cell) headText(X(prev) + (end - prev) * cell / 2, y + fs + 1.5, label, { anchor: 'middle' });
        prev = end;
      });
      y += headH;
    }

    if (start) {
      const [sy, sm] = start;
      let m = 0;
      while (m < D) {
        const year = sy + Math.floor((sm - 1 + m) / 12);
        const span = Math.min(D - m, 12 - ((sm - 1 + m) % 12));
        rect(X(m), y, span * cell, headH, headFill, ` stroke="${headStroke}" stroke-width="0.5"`);
        const from = `${MONTH_NAMES[(sm - 1 + m) % 12]} ${year}`;
        const label = [from, String(year), `'${String(year).slice(2)}`].find(s => textWidth(s, fs) < span * cell - 2);
        if (label) headText(X(m) + span * cell / 2, y + fs + 1.5, label, { anchor: 'middle' });
        m += span;
      }
      y += headH;
    }

    const step = [1, 2, 3, 6, 12, 24].find(s => s * cell >= textWidth(String(D), fs) + 1.5) || 24;
    const prefix = step * cell >= textWidth('M' + D, fs) + 2 ? 'M' : '';
    const monthRowY = y;
    rect(labelW, y, D * cell, headH, headFill, ` stroke="${headStroke}" stroke-width="0.5"`);
    for (let m = step === 1 ? 1 : step; m <= D; m += step) {
      /* With thinned labels, each label sits just left of the gridline that ends that month. */
      const x = step === 1 ? mid(m) : X(m) - 1.5;
      headText(x, y + fs + 1.5, prefix + m, { anchor: step === 1 ? 'middle' : 'end' });
    }
    y += headH;
    headText(4, y - 4, ellipsize(project.acronym || 'Work plan', labelW - 8, fs, true), { bold: true });
    const bodyTop = y;

    /* ---- rows ---- */
    const rows = [];
    data.wps.forEach((wp, i) => {
      const n = i + 1;
      const base = color(CG.barColor(display, wp, i));
      const lead = display.showLeads && CG.partnerShort(data, wp.lead);
      const markers = display.showDeliverables
        ? wp.deliverables.map((d, j) => ({ id: `D${n}.${j + 1}`, title: d.title, month: CG.parseMonth(d.month) }))
          .filter(d => d.month && d.month <= D)
        : [];
      rows.push({
        kind: 'wp', indent: 4, bold: true, color: base, markers,
        label: `WP${n} ${wp.title}${lead ? ` (${lead})` : ''}`,
        segments: CG.wpSegments(wp)
      });
      if (display.showTasks) {
        wp.tasks.forEach((t, j) => {
          const who = display.showLeads && CG.partnerShort(data, t.lead);
          rows.push({
            kind: 'task', indent: 4 + fs, bold: false, color: mix(base, theme.taskTint), markers: [],
            label: `T${n}.${j + 1} ${t.title}${who ? ` (${who})` : ''}`,
            segments: CG.parseMonths(t.months).segments
          });
        });
      }
    });
    const milestones = display.showMilestones
      ? data.milestones.map((m, i) => ({ id: `MS${i + 1}`, title: m.title, month: CG.parseMonth(m.month) }))
        .filter(m => m.month && m.month <= D)
      : [];
    if (milestones.length) rows.push({ kind: 'ms', indent: 4, bold: true, markers: milestones, label: 'Milestones', segments: [] });

    for (const row of rows) {
      row.lines = wrap(row.label, labelW - row.indent - 4, fs, row.bold, 2);
      row.marks = placeMarkers(row.markers, mid, fs, labelW, W - 1);
      row.barH = (row.kind === 'wp' ? fs * 0.8 : row.kind === 'task' ? fs * 0.65 : 0) * theme.barSize;
      const content = row.barH + row.marks.lanes * lh;
      row.h = Math.max(row.lines.length * lh, content) + 4;
      row.y = y;
      y += row.h;
    }
    const bodyBottom = y;

    /* backgrounds, grid */
    rows.forEach((row, i) => {
      if (theme.rowStyle === 'zebra') {
        if (i % 2) rect(0.5, row.y, W - 1, row.h, '#f1f3f6');
      } else if (row.kind === 'wp' && theme.rowStyle === 'tint') rect(0.5, row.y, W - 1, row.h, mix(row.color, 0.9));
      else if (row.kind === 'wp' && theme.rowStyle === 'label') rect(0.5, row.y, labelW - 0.5, row.h, row.color);
      else if (row.kind === 'ms' && theme.rowStyle !== 'plain') rect(0.5, row.y, W - 1, row.h, '#f3f5f8');
    });
    if (theme.grid === 'full') for (let m = step; m < D; m += step) line(X(m), bodyTop, X(m), bodyBottom, '#d5dae1', 0.4);
    if (theme.grid !== 'none') for (const row of rows) line(0.5, row.y + row.h, W - 0.5, row.y + row.h, '#c3c9d1', 0.4);
    if (display.showMilestones && display.milestoneLines) {
      for (const m of new Set(milestones.map(x => x.month))) {
        line(mid(m), bodyTop, mid(m), bodyBottom, msColor, 0.6, ' stroke-dasharray="3 2"');
      }
    }

    /* labels, bars, markers */
    for (const row of rows) {
      const textTop = row.y + (row.h - row.lines.length * lh) / 2;
      const ink = row.kind === 'wp' && theme.rowStyle === 'label' ? inkOn(row.color) : '#111';
      row.lines.forEach((l, i) => text(row.indent, textTop + i * lh + fs * 0.93, l, { bold: row.bold, fill: ink }));

      const content = row.barH + row.marks.lanes * lh;
      const top = row.y + (row.h - content) / 2;
      for (const [a, b] of row.segments) {
        if (a > D) continue;
        const w = (Math.min(b, D) - a + 1) * cell;
        out.push(`<g><title>${esc(`${row.label}: ${CG.formatSegments([[a, b]])}`)}</title>`);
        bar(X(a - 1), top + 0.5, w, row.barH - 1, row.color, row.kind === 'wp' ? theme.wpShape : 'bar');
        out.push('</g>');
      }
      for (const mk of row.marks.placed) {
        const cy = top + row.barH + mk.lane * lh + lh / 2;
        out.push(`<g><title>${esc(mk.title)}</title>`);
        if (row.kind === 'ms') marker(theme.milestoneShape, mk.x, cy, row.marks.r, msColor);
        else marker(theme.deliverableShape, mk.x, cy, row.marks.r, dlvColor);
        const tx = mk.flip ? mk.x - row.marks.r - 2 : mk.x + row.marks.r + 2;
        text(tx, cy + fs * 0.35, mk.label, { anchor: mk.flip ? 'end' : 'start' });
        out.push('</g>');
      }
    }

    /* reporting period boundaries and frame */
    for (const end of ends) {
      if (end < D) line(X(end), headerTop, X(end), bodyBottom, '#333', 1.1);
    }
    line(labelW, headerTop, labelW, bodyBottom, '#667', theme.frame ? 0.8 : 0.4);
    line(0.5, bodyTop, W - 0.5, bodyTop, '#667', 0.8);
    if (theme.frame) {
      if (!solid) line(0.5, monthRowY, labelW, monthRowY, '#667', 0.5);
      rect(0.5, monthRowY, W - 1, bodyBottom - monthRowY, 'none', ' stroke="#667" stroke-width="0.8"');
    } else line(0.5, bodyBottom, W - 0.5, bodyBottom, '#667', 0.8);

    /* ---- legend ---- */
    if (display.showLegend) {
      const cy = y + 4 + lh / 2;
      let x = 4;
      const entry = (draw, label, gw) => {
        draw(x + gw / 2);
        text(x + gw + 3, cy + fs * 0.35, label);
        x += gw + 3 + textWidth(label, fs) + 14;
      };
      const sample = rows.length && rows[0].kind === 'wp' ? rows[0].color : color(theme.palette[0]);
      entry(cx => bar(cx - 8, cy - fs * 0.35, 16, fs * 0.7, sample, theme.wpShape), 'Work package', 16);
      if (display.showTasks) entry(cx => bar(cx - 8, cy - fs * 0.28, 16, fs * 0.56, mix(sample, theme.taskTint), 'bar'), 'Task', 16);
      if (display.showDeliverables) entry(cx => marker(theme.deliverableShape, cx, cy, fs * 0.45, dlvColor), 'Deliverable', fs);
      if (milestones.length) entry(cx => marker(theme.milestoneShape, cx, cy, fs * 0.45, msColor), 'Milestone', fs);
      if (ends.length > 1) entry(cx => line(cx, cy - fs * 0.55, cx, cy + fs * 0.55, '#333', 1.1), 'End of reporting period', 4);
      y += lh + 6;
    }

    const H = n2(y + 1);
    const title = `Gantt chart${project.acronym ? ' – ' + project.acronym : ''}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(page.w)}mm" height="${n2(H / PT_PER_MM)}mm" viewBox="0 0 ${W} ${H}" font-family="${font.stack}" role="img">`
      + `<title>${esc(title)}</title><rect width="${W}" height="${H}" fill="#fff"/>${out.join('')}</svg>`;

    fontWidth = 1;
    return { svg, width: W, height: H, widthMm: page.w, heightMm: H / PT_PER_MM, pageHeightMm: page.h };
  }

  Object.assign(CG, { buildChart, textWidth, wrap, esc });
})(globalThis.CG = globalThis.CG || {});
