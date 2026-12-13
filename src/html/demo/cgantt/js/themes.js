/* Chart themes. A project stores the chosen theme id plus any individual adjustments
   (display.custom), which override the theme's values. To add a theme, add an entry below. */
(function (CG) {
  'use strict';

  const FONTS = {
    arial: { name: 'Arial', stack: 'Arial, Helvetica, sans-serif', width: 1 },
    calibri: { name: 'Calibri', stack: 'Calibri, Carlito, Arial, sans-serif', width: 0.95 },
    times: { name: 'Times New Roman', stack: "'Times New Roman', Times, serif", width: 0.95 },
    georgia: { name: 'Georgia', stack: 'Georgia, serif', width: 1.08 },
    verdana: { name: 'Verdana', stack: 'Verdana, Geneva, sans-serif', width: 1.16 }
  };

  const SHAPES = { diamond: 'Diamond', star: 'Star', circle: 'Circle', triangle: 'Triangle', square: 'Square', flag: 'Flag' };

  /* Every adjustable setting, in the order the editor shows them. */
  const OPTIONS = {
    font: { label: 'Font', values: Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, f.name])) },
    headerStyle: { label: 'Header style', values: { light: 'Light', solid: 'Solid colour' } },
    headerColor: { label: 'Header colour', color: true },
    rowStyle: { label: 'Work package rows', values: { tint: 'Tinted row', label: 'Coloured label cell', zebra: 'Alternating stripes', plain: 'Plain' } },
    grid: { label: 'Grid lines', values: { full: 'Months and rows', rows: 'Rows only', none: 'None' } },
    frame: { label: 'Outer frame', toggle: true },
    wpShape: { label: 'Work package bar', values: { bar: 'Solid bar', bracket: 'Summary bracket' } },
    corners: { label: 'Bar corners', values: { square: 'Square', rounded: 'Slightly rounded', pill: 'Fully rounded' } },
    barSize: { label: 'Bar thickness', min: 0.5, max: 1.6, step: 0.1 },
    taskTint: { label: 'Task bar lightness', min: 0, max: 0.7, step: 0.05 },
    deliverableShape: { label: 'Deliverable marker', values: SHAPES },
    deliverableColor: { label: 'Deliverable colour', color: true },
    milestoneShape: { label: 'Milestone marker', values: SHAPES },
    milestoneColor: { label: 'Milestone colour', color: true }
  };

  const base = {
    font: 'arial', headerStyle: 'light', headerColor: '#f3f5f8', rowStyle: 'tint', grid: 'full', frame: true,
    wpShape: 'bar', corners: 'rounded', barSize: 1, taskTint: 0.45,
    deliverableShape: 'diamond', deliverableColor: '#111111', milestoneShape: 'star', milestoneColor: '#a50f15'
  };
  const theme = (name, palette, changes) => ({ ...base, ...changes, name, palette });

  const THEMES = {
    classic: theme('Classic', CG.PALETTE, {}),
    europe: theme('European blue',
      ['#003399', '#1f6fbf', '#00708a', '#5b4b9a', '#2e4a7d', '#0b7fab', '#3d5fc4', '#46627f', '#173f5f', '#6a5acd'],
      { headerStyle: 'solid', headerColor: '#003399', rowStyle: 'zebra', deliverableColor: '#003399', milestoneColor: '#b98900' }),
    accessible: theme('Colour-blind safe',
      ['#0072b2', '#d55e00', '#009e73', '#aa4499', '#b07900', '#3a8fc0', '#332288', '#117733', '#882255', '#444444'],
      { rowStyle: 'label', corners: 'square', milestoneColor: '#000000', milestoneShape: 'triangle' }),
    soft: theme('Soft pastel',
      ['#6c9bd2', '#ee9f55', '#66b193', '#b287c2', '#df7b7b', '#55abbd', '#a8a85c', '#878ad0', '#b38b6d', '#849bac'],
      { font: 'calibri', headerColor: '#faf7f2', corners: 'pill', grid: 'rows', frame: false, barSize: 1.2, taskTint: 0.35,
        deliverableShape: 'circle', deliverableColor: '#4a4a4a', milestoneShape: 'flag', milestoneColor: '#c0392b' }),
    bold: theme('Bold',
      ['#2563eb', '#ea580c', '#059669', '#9333ea', '#dc2626', '#0891b2', '#a16207', '#4f46e5', '#be185d', '#475569'],
      { headerStyle: 'solid', headerColor: '#1f2933', rowStyle: 'label', barSize: 1.3, taskTint: 0.3, milestoneShape: 'flag', milestoneColor: '#dc2626' }),
    minimal: theme('Minimal',
      ['#334e68', '#627d98', '#486581', '#829ab1', '#243b53', '#54728c', '#3d5a73', '#7b8794', '#52606d', '#9aa5b1'],
      { headerColor: '#ffffff', rowStyle: 'plain', grid: 'rows', frame: false, wpShape: 'bracket', corners: 'square', barSize: 0.8,
        milestoneShape: 'diamond', milestoneColor: '#d64545' }),
    mono: theme('Black & white print',
      ['#222222', '#555555', '#333333', '#666666', '#444444', '#777777', '#2b2b2b', '#5e5e5e', '#3c3c3c', '#6e6e6e'],
      { headerColor: '#eeeeee', rowStyle: 'zebra', corners: 'square', wpShape: 'bracket', taskTint: 0.4,
        milestoneShape: 'triangle', milestoneColor: '#000000' })
  };

  const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

  /* Keep only valid overrides: these values end up inside SVG attributes. */
  function cleanCustom(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [key, opt] of Object.entries(OPTIONS)) {
      const v = raw[key];
      if (opt.values) { if (typeof v === 'string' && Object.prototype.hasOwnProperty.call(opt.values, v)) out[key] = v; }
      else if (opt.color) { if (isColor(v)) out[key] = v; }
      else if (opt.toggle) { if (typeof v === 'boolean') out[key] = v; }
      else if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(opt.max, Math.max(opt.min, v));
    }
    if (Array.isArray(raw.palette) && raw.palette.length === 10 && raw.palette.every(isColor)) out.palette = raw.palette.slice();
    return out;
  }

  const resolveTheme = display => ({ ...(THEMES[display.theme] || THEMES.classic), ...cleanCustom(display.custom) });

  /* With "one colour for all" on, an unset colour follows the theme's first colour.
     Colours set on individual work packages are kept, and apply again when it is turned off. */
  const sharedColor = display => (isColor(display.oneColorValue) ? display.oneColorValue : resolveTheme(display).palette[0]);
  const barColor = (display, wp, i) => (display.oneColor ? sharedColor(display) : CG.wpColor(wp, i, resolveTheme(display).palette));

  Object.assign(CG, { sharedColor, barColor, FONTS, SHAPES, THEMES, THEME_OPTIONS: OPTIONS, cleanCustom, resolveTheme });
})(globalThis.CG = globalThis.CG || {});
