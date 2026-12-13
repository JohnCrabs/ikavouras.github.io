/* Editor UI. State lives in `data`; it is autosaved to localStorage and never leaves the browser. */
(function (CG) {
  'use strict';

  const KEY = 'cgantt.project.v1';
  const $ = id => document.getElementById(id);

  let data;
  let chart;
  let formTab = 'project';
  let viewTab = 'chart';
  let history = [];
  let future = [];
  let last = '';
  let timer = 0;
  const open = new Set();

  /* ---------- tiny DOM helpers ---------- */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
    return el;
  }

  const field = (label, control, cls) => h('label', { class: 'field ' + (cls || '') }, h('span', null, label), control);

  function input(obj, key, attrs = {}) {
    const el = h('input', { type: 'text', ...attrs });
    el.value = obj[key];
    el.addEventListener('input', () => { obj[key] = el.value; schedule(); });
    el.addEventListener('change', commit);
    return el;
  }

  function select(obj, key, options) {
    const el = h('select', null, options.map(([v, t]) => h('option', { value: v }, t)));
    el.value = obj[key];
    el.addEventListener('change', () => { obj[key] = el.value; commit(); });
    return el;
  }

  function check(label, checked, onToggle) {
    const box = h('input', { type: 'checkbox' });
    box.checked = checked;
    box.addEventListener('change', () => { onToggle(box.checked); commit(); });
    return h('label', { class: 'check' }, box, label);
  }

  const partnerOptions = () => [['', '—'], ...data.partners.map(p => [p.uid, p.short || '(unnamed)'])];
  const button = (label, onclick, title, cls) => h('button', { type: 'button', class: cls, title, 'aria-label': title, onclick }, label);

  function structural(fn) {
    fn();
    commit();
    buildForm();
  }

  function rowTools(list, i, what) {
    const move = d => structural(() => { [list[i], list[i + d]] = [list[i + d], list[i]]; });
    return h('span', { class: 'tools' },
      button('↑', () => i > 0 && move(-1), `Move ${what} up`),
      button('↓', () => i < list.length - 1 && move(1), `Move ${what} down`),
      button('✕', () => structural(() => list.splice(i, 1)), `Delete ${what}`, 'danger'));
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* A button that opens a calendar of months; the value is stored as YYYY-MM, or '' for none.
     (The browser's own month field is awkward to use, and missing in Firefox and Safari.) */
  function monthPicker(label, obj, key) {
    const parts = () => (/^\d{4}-\d{2}$/.test(obj[key]) ? obj[key].split('-').map(Number) : null);
    const name = () => (parts() ? `${MONTHS[parts()[1] - 1]} ${parts()[0]}` : 'Choose a month…');
    let year;

    const toggle = h('button', { type: 'button', class: 'picker-toggle', 'aria-expanded': 'false' });
    const panel = h('div', { class: 'calendar', role: 'group', 'aria-label': label, hidden: true });
    const showName = () => toggle.replaceChildren(h('span', null, name()), h('span', { 'aria-hidden': 'true' }, '📅'));

    const close = () => {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    };
    const choose = value => {
      obj[key] = value;
      showName();
      close();
      commit();
    };
    const draw = () => {
      const selected = parts();
      panel.replaceChildren(
        h('div', { class: 'calendar-head' },
          button('‹', () => { year--; draw(); panel.querySelector('button').focus(); }, 'Previous year'),
          h('strong', { 'aria-live': 'polite' }, String(year)),
          button('›', () => { year++; draw(); panel.querySelector('.calendar-head button:last-child').focus(); }, 'Next year')),
        h('div', { class: 'calendar-months' }, MONTHS.map((m, i) => h('button', {
          type: 'button', 'aria-label': `${m} ${year}`,
          'aria-pressed': String(Boolean(selected) && selected[0] === year && selected[1] === i + 1),
          onclick: () => choose(`${year}-${String(i + 1).padStart(2, '0')}`)
        }, m.slice(0, 3)))),
        selected ? button('Clear date', () => choose(''), 'Clear date', 'add') : '');
    };

    toggle.addEventListener('click', () => {
      if (!panel.hidden) return close();
      year = parts() ? parts()[0] : new Date().getFullYear();
      draw();
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
    });
    const box = h('div', { class: 'field' }, h('span', null, label), toggle, panel);
    box.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) close(); });
    showName();
    return box;
  }

  /* Miniature of a theme: header strip and three bars. */
  function swatches(t) {
    const rx = { square: 0, rounded: 1, pill: 3 }[t.corners];
    const bars = [[2, 14, 30], [14, 22, 34], [28, 30, 30]].map(([x, y, w], i) =>
      `<rect x="${x}" y="${y}" width="${w}" height="5" rx="${rx}" fill="${t.palette[i]}"/>`).join('');
    const el = h('span', { class: 'swatch', 'aria-hidden': 'true' });
    el.innerHTML = `<svg viewBox="0 0 64 38"><rect width="64" height="38" fill="#fff"/><rect width="64" height="9" fill="${t.headerColor}"/>${bars}</svg>`;
    return el;
  }

  /* ---------- forms ---------- */
  const forms = {
    project() {
      const p = data.project;
      const duration = h('input', { type: 'number', min: 1, max: CG.MAX_MONTHS, value: p.duration });
      duration.addEventListener('input', () => {
        const v = Math.round(Number(duration.value));
        if (v >= 1 && v <= CG.MAX_MONTHS) { p.duration = v; schedule(); }
      });
      duration.addEventListener('change', () => { duration.value = p.duration; commit(); });
      return [
        field('Acronym', input(p, 'acronym')),
        field('Full title', input(p, 'title')),
        field('Call / topic ID', input(p, 'callId')),
        field('Duration (months)', duration),
        monthPicker('Start date (optional, adds calendar years)', p, 'start'),
        field('Reporting periods end at months', input(p, 'periods', { placeholder: 'e.g. 18, 36' }))
      ];
    },

    partners() {
      return [
        h('p', { class: 'hint' }, 'Participant numbers follow this order; number 1 is the coordinator.'),
        data.partners.map((p, i) => h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('strong', null, `Participant ${i + 1}`), h('span', { class: 'tools' },
            button('↑', () => i > 0 && structural(() => data.partners.splice(i - 1, 0, ...data.partners.splice(i, 1))), 'Move partner up'),
            button('↓', () => i < data.partners.length - 1 && structural(() => data.partners.splice(i + 1, 0, ...data.partners.splice(i, 1))), 'Move partner down'),
            button('✕', () => structural(() => removePartner(p.uid)), 'Delete partner', 'danger'))),
          h('div', { class: 'grid' },
            field('Short name', input(p, 'short')),
            field('Country', input(p, 'country')),
            field('Legal name', input(p, 'name'), 'wide')))),
        button('+ Add partner', () => structural(() => data.partners.push({ uid: CG.uid(), short: '', name: '', country: '' })), 'Add partner', 'add')
      ];
    },

    wps() {
      return [
        data.wps.map((wp, i) => wpCard(wp, i)),
        button('+ Add work package', () => structural(() => {
          const wp = { uid: CG.uid(), title: '', lead: '', months: '', color: '', effort: {}, tasks: [], deliverables: [] };
          data.wps.push(wp);
          open.add(wp.uid);
        }), 'Add work package', 'add')
      ];
    },

    milestones() {
      return [
        data.milestones.map((m, i) => h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('strong', null, `MS${i + 1}`), rowTools(data.milestones, i, 'milestone')),
          h('div', { class: 'grid' },
            field('Name', input(m, 'title'), 'wide'),
            field('Due month', input(m, 'month', { inputmode: 'numeric' })),
            field('Means of verification', input(m, 'verification'), 'wide')),
          h('div', { class: 'checks' }, h('span', null, 'Related WPs:'), data.wps.map((w, k) =>
            check(`WP${k + 1}`, m.wps.includes(w.uid), on => {
              m.wps = on ? [...m.wps, w.uid] : m.wps.filter(x => x !== w.uid);
            }))))),
        button('+ Add milestone', () => structural(() => data.milestones.push({ uid: CG.uid(), title: '', month: String(data.project.duration), verification: '', wps: [] })), 'Add milestone', 'add'),
        data.milestones.length > 1 && button('Sort by month (renumbers)', () => structural(() =>
          data.milestones.sort((a, b) => (CG.parseMonth(a.month) || 999) - (CG.parseMonth(b.month) || 999))), 'Sort milestones by month')
      ];
    },

    theme() {
      const d = data.display;
      const theme = CG.resolveTheme(d);
      const set = (key, value) => { d.custom = { ...d.custom, [key]: value }; };
      const picker = h('div', { class: 'themes', role: 'group', 'aria-label': 'Themes' }, Object.entries(CG.THEMES).map(([id, t]) =>
        h('button', {
          type: 'button', class: 'theme', 'aria-pressed': String(d.theme === id),
          onclick: () => structural(() => { d.theme = id; d.custom = {}; })
        }, swatches(t), h('span', null, t.name))));

      const colorInput = (value, label, onPick) => {
        const el = h('input', { type: 'color', value, title: label, 'aria-label': label });
        el.addEventListener('input', () => { onPick(el.value); schedule(); });
        el.addEventListener('change', commit);
        return el;
      };

      const controls = Object.entries(CG.THEME_OPTIONS).map(([key, opt]) => {
        if (opt.toggle) return check(opt.label, theme[key], on => set(key, on));
        if (opt.color) return field(opt.label, colorInput(theme[key], opt.label, v => set(key, v)));
        if (opt.values) {
          const el = h('select', null, Object.entries(opt.values).map(([v, t]) => h('option', { value: v }, t)));
          el.value = theme[key];
          el.addEventListener('change', () => { set(key, el.value); commit(); });
          return field(opt.label, el);
        }
        const el = h('input', { type: 'range', min: opt.min, max: opt.max, step: opt.step, value: theme[key] });
        el.addEventListener('input', () => { set(key, Number(el.value)); schedule(); });
        el.addEventListener('change', commit);
        return field(opt.label, el);
      });

      const palette = h('div', { class: 'palette' }, theme.palette.map((c, i) =>
        colorInput(c, `Colour of WP${i + 1}`, v => {
          const next = CG.resolveTheme(d).palette.slice();
          next[i] = v;
          set('palette', next);
        })));
      const ownColors = data.wps.filter(w => w.color).length;

      const oneColor = check('Same colour for all work packages', d.oneColor, on => { d.oneColor = on; });
      oneColor.querySelector('input').addEventListener('change', buildForm);
      const colors = d.oneColor
        ? [field('Colour of all work packages', colorInput(CG.sharedColor(d), 'Colour of all work packages', v => { d.oneColorValue = v; }))]
        : [
          h('div', { class: 'field' }, h('span', null, 'Work package colours (WP1, WP2, …)'), palette),
          ownColors > 0 && h('p', { class: 'hint' }, `${ownColors} work package(s) use their own colour, which overrides the theme. `,
            button('Use theme colours', () => structural(() => data.wps.forEach(w => { w.color = ''; })), 'Use theme colours for all work packages'))
        ];

      return [
        picker,
        h('h4', null, 'Customise'),
        h('p', { class: 'hint' }, 'Changes apply on top of the selected theme. Picking a theme discards them (Undo restores).'),
        oneColor,
        ...colors,
        h('div', { class: 'grid' }, controls),
        check('Greyscale', d.grayscale, on => { d.grayscale = on; }),
        Object.keys(d.custom).length > 0 && h('div', null,
          button('Reset to theme', () => structural(() => { d.custom = {}; }), 'Discard changes to this theme', 'add'))
      ];
    },

    display() {
      const d = data.display;
      const toggle = (label, key) => check(label, d[key], on => { d[key] = on; });
      const number = (key, min, max, step) => {
        const el = h('input', { type: 'range', min, max, step, value: d[key] });
        const out = h('output', null, String(d[key]));
        el.addEventListener('input', () => { d[key] = Number(el.value); out.textContent = el.value; schedule(); });
        el.addEventListener('change', commit);
        return h('span', { class: 'range' }, el, out);
      };
      return [
        field('Page format', select(d, 'page', Object.entries(CG.PAGES).map(([k, v]) => [k, `${v.name} (${v.w} mm wide)`]))),
        field('Font size (pt, as printed)', number('font', 6, 14, 0.5)),
        field('Label column width (%)', number('labelWidth', 15, 60, 1)),
        h('div', { class: 'checks column' },
          toggle('Show tasks', 'showTasks'),
          toggle('Show deliverables', 'showDeliverables'),
          toggle('Show milestones', 'showMilestones'),
          toggle('Vertical lines at milestones', 'milestoneLines'),
          toggle('Show lead partner in labels', 'showLeads'),
          toggle('Show reporting periods', 'showPeriods'),
          toggle('Show calendar years (needs start date)', 'showCalendar'),
          toggle('Show legend', 'showLegend'))
      ];
    }
  };

  function wpCard(wp, i) {
    const n = i + 1;
    const color = h('input', {
      type: 'color', value: CG.barColor(data.display, wp, i), disabled: data.display.oneColor,
      title: data.display.oneColor ? 'All work packages share one colour (see the Theme tab)' : 'Bar colour'
    });
    color.addEventListener('input', () => { wp.color = color.value; schedule(); });
    color.addEventListener('change', commit);

    const summary = h('summary', null, h('strong', null, `WP${n}`), ' ', wp.title || h('em', null, 'untitled'));
    const details = h('details', { class: 'card', open: open.has(wp.uid) }, summary);
    details.addEventListener('toggle', () => (details.open ? open.add(wp.uid) : open.delete(wp.uid)));

    const tasks = wp.tasks.map((t, j) => h('div', { class: 'item' },
      h('div', { class: 'card-head' }, h('strong', null, `T${n}.${j + 1}`), rowTools(wp.tasks, j, 'task')),
      h('div', { class: 'grid' },
        field('Title', input(t, 'title'), 'wide'),
        field('Months', input(t, 'months', { placeholder: '1-6, 13-18' })),
        field('Lead', select(t, 'lead', partnerOptions()))),
      data.partners.length > 0 && h('div', { class: 'checks' }, h('span', null, 'Participants:'), data.partners.map(p =>
        check(p.short || '?', t.partners.includes(p.uid), on => {
          t.partners = on ? [...t.partners, p.uid] : t.partners.filter(x => x !== p.uid);
        })))));

    const deliverables = wp.deliverables.map((d, j) => h('div', { class: 'item' },
      h('div', { class: 'card-head' }, h('strong', null, `D${n}.${j + 1}`), rowTools(wp.deliverables, j, 'deliverable')),
      h('div', { class: 'grid' },
        field('Name', input(d, 'title'), 'wide'),
        field('Due month', input(d, 'month', { inputmode: 'numeric' })),
        field('Lead (blank = WP lead)', select(d, 'lead', partnerOptions())),
        field('Type', select(d, 'type', CG.TYPES.map(x => [x, x]))),
        field('Dissemination', select(d, 'level', CG.LEVELS.map(x => [x, x]))))));

    const effort = data.partners.map(p => {
      const el = h('input', { type: 'number', min: 0, step: 0.5, value: wp.effort[p.uid] || '' });
      el.addEventListener('input', () => {
        if (Number(el.value) > 0) wp.effort[p.uid] = Number(el.value);
        else delete wp.effort[p.uid];
        schedule();
      });
      el.addEventListener('change', commit);
      return field(p.short || '?', el);
    });

    details.append(
      h('div', { class: 'card-head' }, color, rowTools(data.wps, i, 'work package')),
      h('div', { class: 'grid' },
        field('WP title', input(wp, 'title'), 'wide'),
        field('Lead', select(wp, 'lead', partnerOptions())),
        field('Months (blank = from tasks)', input(wp, 'months', { placeholder: 'auto' }))),
      h('h4', null, 'Tasks'), ...tasks,
      button('+ Add task', () => structural(() => wp.tasks.push({ uid: CG.uid(), title: '', months: '', lead: wp.lead, partners: [] })), 'Add task', 'add'),
      h('h4', null, 'Deliverables'), ...deliverables,
      button('+ Add deliverable', () => structural(() => wp.deliverables.push({ uid: CG.uid(), title: '', month: '', lead: '', type: 'R', level: 'PU' })), 'Add deliverable', 'add'),
      h('h4', null, 'Person-months'),
      data.partners.length ? h('div', { class: 'grid effort' }, effort) : h('p', { class: 'hint' }, 'Add partners first.'));
    return details;
  }

  function removePartner(uid) {
    data.partners = data.partners.filter(p => p.uid !== uid);
    for (const wp of data.wps) {
      if (wp.lead === uid) wp.lead = '';
      delete wp.effort[uid];
      for (const t of wp.tasks) {
        if (t.lead === uid) t.lead = '';
        t.partners = t.partners.filter(x => x !== uid);
      }
      for (const d of wp.deliverables) if (d.lead === uid) d.lead = '';
    }
  }

  function buildForm() {
    const panel = $('form');
    const scroll = panel.scrollTop;
    panel.replaceChildren(...forms[formTab]().flat(3).filter(Boolean));
    panel.scrollTop = scroll;
    for (const b of $('form-tabs').children) b.setAttribute('aria-selected', String(b.dataset.tab === formTab));
  }

  /* ---------- preview ---------- */
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  }

  function render() {
    clearTimeout(timer);
    chart = CG.buildChart(data);
    const issues = CG.validate(data);
    if (data.display.font < 8) issues.push({ level: 'warning', text: 'Font below 8 pt may be unreadable for evaluators; check the call’s formatting rules.' });
    const tooTall = chart.heightMm > chart.pageHeightMm;
    if (tooTall) issues.push({ level: 'warning', text: `The chart is ${Math.round(chart.heightMm)} mm tall and the page holds ${chart.pageHeightMm} mm. Hide tasks, reduce the font or widen the label column; printing shrinks it to fit.` });

    $('issue-count').textContent = issues.length ? String(issues.length) : '';
    $('issue-count').classList.toggle('error', issues.some(x => x.level === 'error'));
    $('size-info').textContent = `${chart.widthMm} × ${Math.round(chart.heightMm)} mm${tooTall ? ' — taller than one page' : ''}`;
    for (const b of $('view-tabs').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.tab === viewTab));
    for (const id of ['chart', 'tables', 'checks']) $('view-' + id).hidden = id !== viewTab;

    if (viewTab === 'chart') {
      $('view-chart').innerHTML = chart.svg.replace(/width="[^"]+" height="[^"]+"/, '');
    } else if (viewTab === 'tables') {
      $('view-tables').replaceChildren(...CG.buildTables(data).map(tableBlock));
    } else {
      $('view-checks').replaceChildren(issues.length
        ? h('ul', { class: 'issues' }, issues.map(x => h('li', { class: x.level }, h('b', null, x.level === 'error' ? 'Error' : 'Warning'), ' ', x.text)))
        : h('p', null, '✓ No problems found.'));
    }
  }

  function tableBlock(t) {
    const holder = h('div', { class: 'table-scroll' });
    holder.innerHTML = CG.tableHTML(t); // every cell is escaped in tableHTML
    return h('section', null,
      h('div', { class: 'card-head' }, h('h3', null, t.title), h('span', { class: 'tools' },
        button('Copy for Word', () => attempt(() => CG.copyRich(CG.tableHTML(t), CG.tableText(t)), 'Table copied.'), `Copy ${t.title}`),
        button('CSV', () => CG.download(fileName(t.id, 'csv'), new Blob(['﻿' + CG.tableCSV(t)], { type: 'text/csv;charset=utf-8' })), `Download ${t.title} as CSV`))),
      holder);
  }

  /* ---------- state ---------- */
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      toast('Autosave is unavailable in this browser. Use “Save” to keep your work.');
    }
  }

  function commit() {
    const now = JSON.stringify(data);
    if (now !== last) {
      history.push(last);
      if (history.length > 100) history.shift();
      future = [];
      last = now;
      save();
      updateUndo();
    }
    render();
  }

  function step(from, to) {
    if (!from.length) return;
    to.push(last);
    last = from.pop();
    data = JSON.parse(last);
    save();
    buildForm();
    render();
    updateUndo();
  }

  function updateUndo() {
    $('undo').disabled = !history.length;
    $('redo').disabled = !future.length;
  }

  function replaceProject(next) {
    data = next;
    open.clear();
    if (data.wps[0]) open.add(data.wps[0].uid);
    commit();
    buildForm();
  }

  function fileName(part, ext) {
    const base = (data.project.acronym || 'project').replace(/[^\w-]+/g, '_');
    return `${base}_${part}.${ext}`;
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el.timer);
    el.timer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  async function attempt(action, done) {
    try {
      await action();
      if (done) toast(done);
    } catch (e) {
      toast(e.message || 'That did not work.');
    }
  }

  async function loadFile(file) {
    await attempt(async () => {
      if (file.size > 2e6) throw new Error('That file is too large to be a CGantt project.');
      let raw;
      try { raw = JSON.parse(await file.text()); } catch (e) { throw new Error('That file is not valid JSON.'); }
      replaceProject(CG.normalize(raw));
    }, 'Project loaded.');
  }

  function start() {
    try {
      const stored = localStorage.getItem(KEY);
      data = stored ? CG.normalize(JSON.parse(stored)) : CG.exampleProject();
    } catch (e) {
      data = CG.exampleProject();
    }
    last = JSON.stringify(data);
    if (data.wps[0]) open.add(data.wps[0].uid);

    for (const b of $('form-tabs').children) b.addEventListener('click', () => { formTab = b.dataset.tab; $('form').scrollTop = 0; buildForm(); });
    for (const b of $('view-tabs').querySelectorAll('button')) b.addEventListener('click', () => { viewTab = b.dataset.tab; render(); });

    $('new').onclick = () => { replaceProject(CG.emptyProject()); toast('New empty project. Undo brings the previous one back.'); };
    $('example').onclick = () => { replaceProject(CG.exampleProject()); toast('Example loaded. Undo brings the previous project back.'); };
    $('open').onclick = () => $('file').click();
    $('file').onchange = e => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; };
    $('save').onclick = () => CG.download(fileName('gantt', 'json'), new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    $('undo').onclick = () => step(history, future);
    $('redo').onclick = () => step(future, history);
    $('svg').onclick = () => { render(); CG.download(fileName('gantt', 'svg'), new Blob([chart.svg], { type: 'image/svg+xml' })); };
    $('png').onclick = () => { render(); attempt(async () => CG.download(fileName('gantt', 'png'), await CG.renderPNG(chart))); };
    $('copy').onclick = () => { render(); attempt(() => CG.copyPNG(chart), 'Chart copied. Paste it into your document.'); };
    $('print').onclick = () => window.print();
    window.addEventListener('beforeprint', () => { render(); CG.preparePrint(chart, data.display.page); });

    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); step(history, future); }
      else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); step(future, history); }
    });

    window.addEventListener('pagehide', save); // keeps text still being typed

    buildForm();
    updateUndo();
    render();
  }

  start();
})(globalThis.CG = globalThis.CG || {});
