/* Proposal tables (Horizon Europe Part B section 3.1 layout), as HTML for Word and as CSV. */
(function (CG) {
  'use strict';

  function buildTables(data) {
    const short = id => CG.partnerShort(data, id);
    const leadNo = id => {
      const i = data.partners.findIndex(p => p.uid === id);
      return i < 0 ? '' : i + 1;
    };
    const month = v => (CG.parseMonth(v) ? 'M' + CG.parseMonth(v) : '');
    const totalPM = CG.round(data.wps.reduce((s, w) => s + CG.wpPM(w), 0));

    const wps = {
      id: 'wps', title: 'Table 3.1a: List of work packages',
      head: ['WP No', 'Work package title', 'Lead participant No', 'Lead participant short name', 'Person-months', 'Start month', 'End month'],
      rows: data.wps.map((w, i) => {
        const s = CG.wpSegments(w);
        return ['WP' + (i + 1), w.title, leadNo(w.lead), short(w.lead), CG.round(CG.wpPM(w)),
          s.length ? 'M' + s[0][0] : '', s.length ? 'M' + s[s.length - 1][1] : ''];
      }),
      foot: ['', 'Total', '', '', totalPM, '', '']
    };

    const tasks = {
      id: 'tasks', title: 'List of tasks',
      head: ['Task No', 'Task title', 'Lead', 'Participants', 'Months'],
      rows: [].concat(...data.wps.map((w, i) => w.tasks.map((t, j) => [
        `T${i + 1}.${j + 1}`, t.title, short(t.lead), t.partners.map(short).filter(Boolean).join(', '),
        CG.formatSegments(CG.parseMonths(t.months).segments)
      ])))
    };

    const due = v => CG.parseMonth(v) || Infinity;
    const deliverables = {
      id: 'deliverables', title: 'Table 3.1c: List of deliverables',
      head: ['Deliverable No', 'Deliverable name', 'WP No', 'Lead participant short name', 'Type', 'Dissemination level', 'Delivery date (month)'],
      rows: [].concat(...data.wps.map((w, i) => w.deliverables.map((d, j) => ({
        due: due(d.month),
        row: [`D${i + 1}.${j + 1}`, d.title, 'WP' + (i + 1), short(d.lead || w.lead), d.type, d.level, month(d.month)]
      })))).sort((a, b) => (a.due === b.due ? 0 : a.due < b.due ? -1 : 1)).map(x => x.row)
    };

    const milestones = {
      id: 'milestones', title: 'Table 3.1d: List of milestones',
      head: ['Milestone No', 'Milestone name', 'Related WP(s)', 'Due date (month)', 'Means of verification'],
      rows: data.milestones.map((m, i) => [
        'MS' + (i + 1), m.title,
        data.wps.map((w, k) => (m.wps.includes(w.uid) ? 'WP' + (k + 1) : '')).filter(Boolean).join(', '),
        month(m.month), m.verification
      ])
    };

    const blankZero = v => (v ? CG.round(v) : '');
    const effort = {
      id: 'effort', title: 'Table 3.1f: Summary of staff effort (person-months)',
      head: ['Participant', ...data.wps.map((w, i) => 'WP' + (i + 1)), 'Total person-months'],
      rows: data.partners.map((p, i) => {
        const cells = data.wps.map(w => Number(w.effort[p.uid]) || 0);
        /* The lead of a WP is shown in bold, as the Horizon Europe template requests. */
        return [`${i + 1}. ${p.short}`, ...cells.map((v, k) => (data.wps[k].lead === p.uid ? { bold: true, value: blankZero(v) } : blankZero(v))),
          CG.round(cells.reduce((a, b) => a + b, 0))];
      }),
      foot: ['Total', ...data.wps.map(w => CG.round(data.partners.reduce((s, p) => s + (Number(w.effort[p.uid]) || 0), 0))),
        CG.round(data.wps.reduce((s, w) => s + data.partners.reduce((a, p) => a + (Number(w.effort[p.uid]) || 0), 0), 0))]
    };

    return [wps, tasks, deliverables, milestones, effort];
  }

  const value = c => (c && typeof c === 'object' ? c.value : c);

  function tableHTML(t) {
    const cell = 'border:1px solid #555;padding:2pt 4pt;vertical-align:top;';
    const tr = (cells, tag, style) => '<tr>' + cells.map(c => {
      const bold = c && typeof c === 'object' && c.bold;
      const v = CG.esc(value(c));
      return `<${tag} style="${cell}${style}">${bold ? `<b>${v}</b>` : v}</${tag}>`;
    }).join('') + '</tr>';
    return '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:9pt;width:100%">'
      + '<thead>' + tr(t.head, 'th', 'background:#dbe5f1;text-align:left;') + '</thead><tbody>'
      + t.rows.map(r => tr(r, 'td', '')).join('')
      + (t.foot ? tr(t.foot, 'td', 'font-weight:bold;background:#f2f2f2;') : '')
      + '</tbody></table>';
  }

  function tableCSV(t) {
    const q = c => {
      let s = String(value(c));
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets treating text as a formula
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [t.head, ...t.rows, ...(t.foot ? [t.foot] : [])].map(r => r.map(q).join(',')).join('\r\n');
  }

  const tableText = t => [t.head, ...t.rows, ...(t.foot ? [t.foot] : [])]
    .map(r => r.map(c => String(value(c)).replace(/\s+/g, ' ')).join('\t')).join('\n');

  Object.assign(CG, { buildTables, tableHTML, tableCSV, tableText });
})(globalThis.CG = globalThis.CG || {});
