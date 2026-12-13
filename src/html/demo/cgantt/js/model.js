/* CGantt data model: parsing, numbering, normalisation and validation. No DOM access. */
(function (CG) {
  'use strict';

  const TYPES = ['R', 'DEM', 'DEC', 'DATA', 'DMP', 'ETHICS', 'SECURITY', 'OTHER'];
  const LEVELS = ['PU', 'SEN', 'R-UE/EU-R', 'C-UE/EU-C', 'S-UE/EU-S'];
  const PALETTE = ['#1f5aa6', '#c1610c', '#1b7f5a', '#8a3f8f', '#a8323e', '#0f7c8c', '#6b6b1f', '#4a4fb0', '#7a5230', '#48606e'];
  const PAGES = {
    a4l: { name: 'A4 landscape', w: 257, h: 170, css: 'A4 landscape' },
    a4p: { name: 'A4 portrait', w: 180, h: 257, css: 'A4 portrait' },
    a3l: { name: 'A3 landscape', w: 390, h: 262, css: 'A3 landscape' }
  };
  const MAX_MONTHS = 120;

  let seq = 0;
  const uid = () => 'x' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

  /* "1-6, M13-M18" -> { segments: [[1,6],[13,18]], error: null } (sorted, merged) */
  function parseMonths(text) {
    const parts = String(text == null ? '' : text).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    const segs = [];
    for (const part of parts) {
      const m = /^M?\s*(\d+)(?:\s*(?:-|–|—|\.\.)\s*M?\s*(\d+))?$/i.exec(part);
      if (!m) return { segments: [], error: `"${part}" is not a month or month range` };
      const a = Number(m[1]);
      const b = m[2] === undefined ? a : Number(m[2]);
      if (a < 1 || b < a) return { segments: [], error: `"${part}" is not a valid range` };
      segs.push([a, b]);
    }
    return { segments: merge(segs), error: null };
  }

  function merge(segs) {
    const out = [];
    for (const [a, b] of segs.slice().sort((x, y) => x[0] - y[0])) {
      const last = out[out.length - 1];
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
    }
    return out;
  }

  const formatSegments = segs => segs.map(([a, b]) => (a === b ? `M${a}` : `M${a}–M${b}`)).join(', ');

  function parseMonth(value) {
    const m = /^M?\s*(\d+)$/i.exec(String(value == null ? '' : value).trim());
    return m && Number(m[1]) >= 1 ? Number(m[1]) : null;
  }

  function wpSegments(wp) {
    const own = parseMonths(wp.months);
    if (String(wp.months || '').trim() && !own.error) return own.segments;
    return merge([].concat(...wp.tasks.map(t => parseMonths(t.months).segments)));
  }

  const wpPM = wp => Object.values(wp.effort || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const round = n => Math.round(n * 100) / 100;

  const partnerShort = (data, id) => {
    const p = data.partners.find(x => x.uid === id);
    return p ? p.short : '';
  };

  const wpColor = (wp, i, palette = PALETTE) => wp.color || palette[i % palette.length];

  function periodEnds(data) {
    return [...new Set(String(data.project.periods || '').split(/[,;\s]+/).map(parseMonth)
      .filter(m => m && m <= data.project.duration))].sort((a, b) => a - b);
  }

  function emptyProject() {
    return {
      version: 1,
      project: { acronym: '', title: '', callId: '', duration: 36, start: '', periods: '18, 36' },
      partners: [],
      wps: [],
      milestones: [],
      display: {
        page: 'a4l', font: 9, labelWidth: 34, showTasks: true, showDeliverables: true, showMilestones: true,
        milestoneLines: false, showLeads: true, showPeriods: true, showCalendar: true, showLegend: true, grayscale: false,
        theme: 'classic', custom: {}, oneColor: false, oneColorValue: ''
      }
    };
  }

  /* Coerce anything loaded from disk/localStorage into the expected shape. */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.wps)) throw new Error('Not a CGantt project file');
    const base = emptyProject();
    const str = v => (v == null || typeof v === 'object' ? '' : String(v));
    const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
    const id = v => (/^[\w-]+$/.test(str(v)) ? str(v) : uid());
    const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);

    const p = raw.project || {};
    const project = {
      acronym: str(p.acronym), title: str(p.title), callId: str(p.callId),
      duration: Math.round(num(p.duration, 36, 1, MAX_MONTHS)),
      start: /^\d{4}-(0[1-9]|1[0-2])$/.test(str(p.start)) ? p.start : '',
      periods: str(p.periods)
    };

    const d = raw.display || {};
    const display = {};
    for (const [k, v] of Object.entries(base.display)) {
      display[k] = typeof v === 'boolean' ? (typeof d[k] === 'boolean' ? d[k] : v) : v;
    }
    display.page = PAGES[d.page] ? d.page : 'a4l';
    display.font = num(d.font, 9, 6, 14);
    display.labelWidth = num(d.labelWidth, 34, 15, 60);
    display.theme = Object.prototype.hasOwnProperty.call(CG.THEMES, d.theme) ? d.theme : 'classic';
    display.custom = CG.cleanCustom(d.custom);
    display.oneColorValue = /^#[0-9a-f]{6}$/i.test(str(d.oneColorValue)) ? d.oneColorValue : '';

    return {
      version: 1,
      project,
      display,
      partners: list(raw.partners).map(x => ({ uid: id(x.uid), short: str(x.short), name: str(x.name), country: str(x.country) })),
      wps: list(raw.wps).map(w => {
        const effort = {};
        for (const [k, v] of Object.entries(w.effort || {})) {
          if (/^[\w-]+$/.test(k) && Number(v) > 0) effort[k] = Number(v);
        }
        return {
          uid: id(w.uid), title: str(w.title), lead: str(w.lead), months: str(w.months),
          color: /^#[0-9a-f]{6}$/i.test(str(w.color)) ? w.color : '',
          effort,
          tasks: list(w.tasks).map(t => ({
            uid: id(t.uid), title: str(t.title), months: str(t.months), lead: str(t.lead),
            partners: Array.isArray(t.partners) ? t.partners.map(str) : []
          })),
          deliverables: list(w.deliverables).map(x => ({
            uid: id(x.uid), title: str(x.title), month: str(x.month), lead: str(x.lead),
            type: TYPES.includes(x.type) ? x.type : 'R',
            level: LEVELS.includes(x.level) ? x.level : 'PU'
          }))
        };
      }),
      milestones: list(raw.milestones).map(m => ({
        uid: id(m.uid), title: str(m.title), month: str(m.month), verification: str(m.verification),
        wps: Array.isArray(m.wps) ? m.wps.map(str) : []
      }))
    };
  }

  function validate(data) {
    const issues = [];
    const err = text => issues.push({ level: 'error', text });
    const warn = text => issues.push({ level: 'warning', text });
    const D = data.project.duration;

    const shorts = data.partners.map(p => p.short.trim().toLowerCase());
    data.partners.forEach((p, i) => {
      if (!p.short.trim()) err(`Partner ${i + 1} has no short name.`);
      else if (shorts.indexOf(shorts[i]) !== i) err(`Partner short name "${p.short}" is used twice.`);
    });

    const ends = periodEnds(data);
    String(data.project.periods || '').split(/[,;\s]+/).filter(Boolean).forEach(t => {
      const m = parseMonth(t);
      if (!m || m > D) err(`Reporting period end "${t}" is not a month between 1 and ${D}.`);
    });
    if (ends.length && ends[ends.length - 1] !== D) warn(`The last reporting period should end at M${D}.`);
    if (!data.wps.length) warn('No work packages yet.');

    const checkRange = (label, text) => {
      const r = parseMonths(text);
      if (r.error) err(`${label}: ${r.error}.`);
      else if (r.segments.some(s => s[1] > D)) err(`${label}: runs past the project end (M${D}).`);
      return r;
    };
    const checkDue = (label, value) => {
      const m = parseMonth(value);
      if (!m) err(`${label}: no valid due month.`);
      else if (m > D) err(`${label}: due month M${m} is after the project end (M${D}).`);
      return m;
    };

    data.wps.forEach((wp, i) => {
      const n = i + 1;
      const name = `WP${n}`;
      const segs = wpSegments(wp);
      if (!wp.title.trim()) warn(`${name} has no title.`);
      if (!partnerShort(data, wp.lead)) warn(`${name} has no lead partner.`);
      if (String(wp.months || '').trim()) checkRange(name, wp.months);
      if (!segs.length) err(`${name} has no duration: add tasks with months, or set the WP months.`);
      if (!wp.deliverables.length) warn(`${name} has no deliverable.`);
      const inside = m => segs.some(([a, b]) => m >= a && m <= b);

      wp.tasks.forEach((t, j) => {
        const label = `T${n}.${j + 1}`;
        if (!t.title.trim()) warn(`${label} has no title.`);
        const r = checkRange(label, t.months);
        if (!r.error && !r.segments.length) err(`${label} has no months.`);
        if (String(wp.months || '').trim() && r.segments.some(([a, b]) => !segs.some(([x, y]) => a >= x && b <= y))) {
          warn(`${label} falls outside the months set for ${name}.`);
        }
      });
      wp.deliverables.forEach((x, j) => {
        const label = `D${n}.${j + 1}`;
        if (!x.title.trim()) warn(`${label} has no title.`);
        const m = checkDue(label, x.month);
        if (m && m <= D && segs.length && !inside(m)) warn(`${label} is due in M${m}, when ${name} is not active.`);
        if (!partnerShort(data, x.lead || wp.lead)) warn(`${label} has no lead partner.`);
      });

      const pm = wpPM(wp);
      if (data.partners.length && pm === 0) warn(`${name} has no person-months.`);
      else if (partnerShort(data, wp.lead) && !wp.effort[wp.lead]) {
        warn(`${name}: lead ${partnerShort(data, wp.lead)} has no person-months in this WP.`);
      }
    });

    data.milestones.forEach((m, i) => {
      const label = `MS${i + 1}`;
      if (!m.title.trim()) warn(`${label} has no title.`);
      checkDue(label, m.month);
      if (!m.verification.trim()) warn(`${label} has no means of verification.`);
    });

    return issues;
  }

  Object.assign(CG, {
    TYPES, LEVELS, PALETTE, PAGES, MAX_MONTHS, uid, parseMonths, parseMonth, formatSegments,
    wpSegments, wpPM, wpColor, partnerShort, periodEnds, emptyProject, normalize, validate, round
  });
})(globalThis.CG = globalThis.CG || {});
