// Σύνδεση της διεπαφής με τα υπόλοιπα.
(function () {
  const $ = id => document.getElementById(id);
  const $$ = sel => [...document.querySelectorAll(sel)];
  const { geo, services, terms, exporter, store } = CS;
  const M = CS.map;

  let state = null;       // το τρέχον ακίνητο
  let searchId = 0;       // για να αγνοούνται απαντήσεις παλιότερης αναζήτησης
  let page = 'plan';
  let sheet = null;
  let routing = { start: null, route: null };

  CS.status = function (message, isError) {
    const el = $('status');
    el.textContent = message || '';
    el.classList.toggle('error', !!isError);
  };

  // Δημιουργία στοιχείων χωρίς innerHTML: οι τιμές των υπηρεσιών μπαίνουν μόνο ως κείμενο.
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return el;
  }
  const link = (url, label) => /^https?:\/\//i.test(url || '') ? h('a', { href: url, target: '_blank', rel: 'noopener' }, label) : label;

  const guard = fn => async (...args) => {
    try { await fn(...args); }
    catch (e) { console.error(e); CS.status(e.message === 'Failed to fetch' ? 'Η υπηρεσία δεν απάντησε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.' : e.message, true); }
  };

  // ---------- Αναζήτηση ----------
  // Διορθώσεις πίνακα ανά ΚΑΕΚ, ώστε ένα κλικ σε άλλο οικόπεδο να μην τις χάνει.
  const kept = new Map();

  async function analyse(rings, { kaek, attributes, source, fit = true } = {}) {
    if (state?.kaek) kept.set(state.kaek, { edits: state.edits, picks: state.picks, front: state.front });
    const id = ++searchId;
    const area = geo.area(rings);
    if (area > 2000000) throw new Error('Το πολύγωνο είναι πολύ μεγάλο (πάνω από 2.000 στρέμματα).');
    showView('search');
    setResults(true);
    M.clearContext();
    M.showParcel(rings, fit);
    routing.route = null;
    M.showRoute(routing.start, null);
    $('results').hidden = true;
    $('empty').hidden = false;
    $('empty').textContent = 'Αναζήτηση όρων δόμησης…';
    CS.status('Ερωτήματα στις υπηρεσίες…');
    const radius = Math.min(1000, Math.max(30, Number($('radius').value) || 150));
    const [zones, context] = await Promise.all([services.zones(rings), services.context(rings, radius)]);
    if (id !== searchId) return;

    const candidates = terms.candidates(zones);
    state = {
      rings, area, kaek, attributes, source, zones, context, candidates, radius,
      picks: terms.defaultPicks(candidates), edits: {}, extra: null,
      front: geo.frontEdges(rings[0], (context.rg || []).flatMap(f => f.geometry?.paths || []))
    };
    if (kept.has(kaek)) Object.assign(state, kept.get(kaek));
    M.showContext(context);
    renderResults();
    CS.status(context.failed.length || zones.failed.length ? 'Ολοκληρώθηκε με ελλείψεις: κάποια ερωτήματα απέτυχαν.' : 'Έτοιμο.', context.failed.length + zones.failed.length > 0);

    services.extraInfo(rings).then(extra => {
      if (id !== searchId) return;
      state.extra = extra;
      renderOther();
      renderWarnings();
    });
  }

  async function useParcel(parcel, options) {
    if (!parcel) throw new Error('Δεν βρέθηκε γεωτεμάχιο στο Κτηματολόγιο.');
    await analyse(parcel.rings, { kaek: parcel.attributes.KAEK, attributes: parcel.attributes, source: parcel.source, ...options });
  }

  const searchPoint = guard(async point => {
    CS.status('Αναζήτηση γεωτεμαχίου…');
    const parcel = await services.parcelAtPoint(point);
    if (parcel) return useParcel(parcel);
    // Χωρίς γεωτεμάχιο (π.χ. δρόμος ή περιοχή χωρίς κτηματολόγιο): όροι σε μικρό τετράγωνο γύρω από το σημείο.
    const [x, y] = point;
    await analyse([[[x - 2, y - 2], [x - 2, y + 2], [x + 2, y + 2], [x + 2, y - 2], [x - 2, y - 2]]], { source: 'Σημείο χωρίς γεωτεμάχιο (τετράγωνο 4×4 μ.)' });
  });

  function choosePolygons(list) {
    const box = $('poly-choices');
    box.replaceChildren();
    if (!list.length) throw new Error('Δεν βρέθηκε πολύγωνο.');
    if (list.length === 1) return analyse(list[0].rings, { source: list[0].name });
    box.append(h('p', { class: 'hint' }, 'Βρέθηκαν ' + list.length + ' πολύγωνα. Διάλεξε:'));
    list.slice(0, 200).forEach(p => box.append(h('button', { type: 'button', onclick: guard(() => analyse(p.rings, { source: p.name })) }, p.name + ' (' + geo.area(p.rings).toFixed(0) + ' τ.μ.)')));
    CS.status('Διάλεξε πολύγωνο από τη λίστα.');
  }

  // ---------- Αποτελέσματα ----------
  const formulas = () => ({ da: Number($('d-a').value), db: Number($('d-b').value), Da: Number($('D-a').value), Db: Number($('D-b').value) });

  function data() {
    if (!state) throw new Error('Πρώτα κάνε αναζήτηση ακινήτου.');
    state.formulas = formulas();
    return {
      rings: state.rings, area: state.area, kaek: state.kaek, context: state.context,
      rows: terms.rows(state), route: routing.route, start: routing.start
    };
  }

  function renderResults() {
    $('empty').hidden = true;
    $('results').hidden = false;
    const first = k => state.zones[k]?.find(r => r.coverage >= 0.1);
    const block = first('block');
    const info = [
      ['ΚΑΕΚ', state.kaek || '-'],
      ['Πηγή γεωμετρίας', state.source || '-'],
      ['Εμβαδόν (γεωμ.)', state.area.toFixed(2) + ' τ.μ.'],
      ['Δήμος', Object.values(state.zones).flat().find(r => r.KALL_DHM_NAME)?.KALL_DHM_NAME || '-'],
      ['Οικοδ. τετράγωνο', block?.OT_NUM || '-']
    ];
    const kv = h('div', { class: 'kv' });
    for (const [k, v] of info) kv.append(h('span', null, k), h('span', null, v));
    if (state.attributes?.LINK) kv.append(h('span', null, 'Κτηματολόγιο'), h('span', null, link(state.attributes.LINK, 'Σελίδα ΟΤΑ')));
    $('parcel-info').replaceChildren(h('h3', null, 'Ακίνητο'), kv);
    renderFront();
    renderPicks();
    renderTable();
    renderOther();
  }

  function renderWarnings() {
    const list = terms.warnings(state);
    const hits = (state.extra?.groups || []).filter(g => g.items.length).map(g => g.title);
    if (hits.length) list.push('Το ακίνητο τέμνει ή εφάπτεται σε: ' + hits.join(', ') + '. Δες «Λοιπά στοιχεία».');
    if (state.extra?.failed.length) list.push('Δεν απάντησαν: ' + state.extra.failed.join(', ') + '.');
    if (state.context.truncated) list.push('Η περιοχή έχει πολλές οντότητες και κάποιες παραλείφθηκαν. Μίκρυνε την ακτίνα.');
    $('warnings').replaceChildren(...list.map(w => h('div', { class: 'warn' }, w)));
  }

  function renderTable() {
    state.formulas = formulas();
    const rows = terms.rows(state);
    const cell = (r, col, extra) => h('td', {
      contenteditable: 'plaintext-only', class: r.edited?.[col] ? 'edited' : null, ...extra,
      onblur: e => {
        const value = e.target.textContent.trim();
        if (value === r[col]) return;
        state.edits[r.key + '.' + col] = value;
        // Μετά την ολοκλήρωση του blur, ώστε να μη χαθεί η εστίαση στο επόμενο κελί.
        setTimeout(() => { if (!$('terms-table').contains(document.activeElement)) renderTable(); }, 0);
      }
    }, r[col]);
    const table = h('table', null, h('tr', null, ...terms.header.map(t => h('th', null, t))),
      ...rows.map(r => r.merged
        ? h('tr', null, h('td', null, r.label), cell(r, 'a', { colspan: 2 }))
        : h('tr', null, h('td', null, r.label), cell(r, 'a'), cell(r, 'b'))));
    $('terms-table').replaceChildren(table);
    renderWarnings();
  }

  function renderPicks() {
    const box = $('rule-picks');
    box.replaceChildren();
    for (const c of terms.categories) {
      const list = state.candidates[c.key];
      const wrap = h('div', { class: 'pick' }, h('strong', null, c.title));
      if (!list.length) { wrap.append(h('div', { class: 'src' }, 'Δεν δίνεται από την υπηρεσία.')); box.append(wrap); continue; }
      const details = h('div', { class: 'src' });
      const show = () => {
        const r = terms.picked(state, c.key);
        details.replaceChildren();
        if (!r) return;
        details.append(link(r.FEK_FILE_URL, 'ΦΕΚ ' + (r.FEK || '-')), ' · ' + (r.APOF_EIDOS || '') + (r.NUMBER_ ? ' ' + r.NUMBER_ : '') + ' · ισχύς ' + (r.PUBL_DATE || '-') + ' · κάλυψη ' + Math.round(r.coverage * 100) + '%');
        const notes = [r.SYNTHIKI_TXT, r.REMARKS, r.REMARK, r.SD_COMMENT, r.SD_TOMEAS && 'Τομέας: ' + r.SD_TOMEAS, r.OROR_MAX_HEIGHT_COMMENT, r.OROR_NUM_OROFON_COMMENT, r.EPXR_COMMENT, r.OROIKS_COMMENT, r.DATE_PAREKLISIS && 'Ημ/νία παρέκκλισης: ' + r.DATE_PAREKLISIS].filter(Boolean);
        notes.forEach(t => details.append(h('div', null, t)));
      };
      const select = h('select', {
        'aria-label': c.title,
        onchange: e => { state.picks[c.key] = Number(e.target.value); for (const col of ['a', 'b']) delete state.edits[c.key + '.' + col]; show(); renderTable(); }
      },
        h('option', { value: -1 }, '(καμία)'),
        ...list.map((r, i) => h('option', { value: i }, c.value(r) + ' · ' + (r.FEK || '-') + (r.coverage < 0.1 ? ' (μόνο εφάπτεται)' : ''))));
      select.value = state.picks[c.key];
      wrap.append(select, details);
      show();
      box.append(wrap);
    }
  }

  function renderFront() {
    $('front-edges').replaceChildren(...geo.edges(state.rings[0]).map((e, i) => h('label', { class: 'inline' },
      h('input', { type: 'checkbox', checked: state.front[i], onchange: ev => { state.front[i] = ev.target.checked; renderTable(); } }),
      e.name + '  ' + e.length.toFixed(2) + ' μ.')));
  }

  const ZONE_TITLES = {
    settlement: 'Καθορισμένο όριο οικισμού', outsidePlan: 'Περιοχή εκτός σχεδίου', otherZones: 'Λοιπές ζώνες ρυμοτομικού σχεδίου',
    unit: 'Πολεοδομική ενότητα', archZone: 'Αρχαιολογική ζώνη', expropriation: 'Ζώνη απαλλοτρίωσης', block: 'Οικοδομικό τετράγωνο',
    common: 'Κοινόχρηστοι / κοινωφελείς χώροι', pedestrian: 'Πεζόδρομος'
  };
  const HIDDEN = /^(OBJECTID|Shape|SHAPE|coverage|KEY_FLAG|FEK_FILE_URL|GlobalID)/i;

  function attributeList(attrs) {
    const kv = h('div', { class: 'kv' });
    for (const [k, v] of Object.entries(attrs)) {
      if (HIDDEN.test(k) || v === null || v === '' || v === 'Null') continue;
      kv.append(h('span', null, k), h('span', null, /^https?:\/\//.test(v) ? link(v, 'άνοιγμα') : String(v)));
    }
    if (attrs.FEK_FILE_URL) kv.append(h('span', null, 'Αρχείο ΦΕΚ'), h('span', null, link(attrs.FEK_FILE_URL, 'άνοιγμα')));
    return kv;
  }

  function renderOther() {
    const box = $('other-info');
    box.replaceChildren();
    for (const [key, title] of Object.entries(ZONE_TITLES)) {
      for (const r of state.zones[key] || []) {
        if (r.coverage < 0.01) continue;
        box.append(h('div', { class: 'item' }, h('strong', null, title + ' (' + Math.round(r.coverage * 100) + '%)'), attributeList(r)));
      }
    }
    if (!state.extra) { box.append(h('p', { class: 'hint' }, 'Φόρτωση δασικών, Natura, αρχαιολογικών…')); return; }
    for (const g of state.extra.groups) {
      if (!g.items.length) { box.append(h('p', { class: 'hint' }, g.title + ': καμία εγγραφή.')); continue; }
      g.items.slice(0, 40).forEach(it => box.append(h('div', { class: 'item' }, h('strong', null, it.layer), attributeList(it.attributes))));
    }
  }

  // ---------- Σελίδες Α4 ----------
  const TITLES = { plan: 'ΑΠΟΣΠΑΣΜΑ ΡΥΜΟΤΟΜΙΚΟΥ ΣΧΕΔΙΟΥ', ortho: 'ΑΠΟΣΠΑΣΜΑ ΟΡΘΟΦΩΤΟΧΑΡΤΗ', history: 'ΑΠΟΣΠΑΣΜΑ ΑΕΡΟΦΩΤΟΓΡΑΦΙΑΣ 1945-1960', forest: 'ΑΠΟΣΠΑΣΜΑ ΔΑΣΙΚΟΥ ΧΑΡΤΗ', route: 'ΟΔΟΙΠΟΡΙΚΗ ΕΞΑΡΤΗΣΗ', table: 'ΟΡΟΙ ΔΟΜΗΣΗΣ', declaration: '' };
  const titles = store.get('titles', {});
  const pageSettings = {
    plan: { scale: 500, orientation: 'portrait', basemap: null },
    route: { scale: 5000, orientation: 'portrait' },
    table: { orientation: 'portrait' },
    declaration: { orientation: 'portrait' },
    ortho: { scale: 1000, orientation: 'portrait', source: 'kt-1516', forest: 'none' },
    history: { scale: 2000, orientation: 'portrait', source: 'kt-1945', forest: 'none' },
    forest: { scale: 2000, orientation: 'portrait', source: 'kt-1516', forest: 'auto' }
  };
  Object.entries(store.get('pages', {})).forEach(([k, v]) => Object.assign(pageSettings[k], v));

  function options(kind) {
    const s = pageSettings[kind];
    const checked = id => $(id).checked;
    const date = $('s-date').value.split('-').reverse().join('-');
    return {
      title: titles[kind] || TITLES[kind] || '', scale: Math.min(10000000, Math.max(10, Math.round(s.scale || 500))), orientation: s.orientation,
      background: checked('s-bg'), parcels: checked('s-parcels'), lengths: checked('s-lengths'), grid: checked('s-grid'),
      coords: checked('s-coords'), inset: checked('s-inset'), fit: checked('r-fit'), steps: checked('r-steps'),
      engineer: $('s-engineer').value, client: $('s-client').value, place: $('s-place').value, date, note: (CS.config.credit + '. ' + $('s-note').value).trim(),
      kaek: state?.kaek || '', basemap: M.basemapDef(M.baseId),
      lines: checked('s-lines'), source: s.source ? M.basemapDef(s.source) : null, forest: s.forest || 'none'
    };
  }

  const PHOTO_PAGES = ['ortho', 'history', 'forest'];

  async function build(kind) {
    if (kind === 'declaration') {
      await CS.sheet.fonts();
      const content = CS.declaration.content();
      const o = options(kind);
      return CS.sheet.declaration(content, { ...o, title: o.title || content.title });
    }
    const d = data();
    await CS.sheet.fonts();
    return CS.sheet[PHOTO_PAGES.includes(kind) ? 'photo' : kind](d, options(kind));
  }

  let renderToken = 0, renderTimer = null;
  const refresh = (delay = 250) => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(guard(async () => {
      if ($('view-sheet').hidden) return;
      const token = ++renderToken;
      sheet = null;
      if (!state && page !== 'declaration') { $('preview').replaceChildren(h('p', { class: 'hint' }, 'Πρώτα κάνε αναζήτηση ακινήτου.')); return; }
      CS.status('Σύνθεση σελίδας…');
      try {
        const result = await build(page);
        if (token !== renderToken) return;
        sheet = result;
        $('preview').replaceChildren(...[result, ...(result.extra || [])].map(sheet => {
          const node = new DOMParser().parseFromString(sheet.svg, 'image/svg+xml').documentElement;
          const el = document.importNode(node, true);
          el.setAttribute('width', sheet.mm[0] * 3.4);
          el.setAttribute('height', sheet.mm[1] * 3.4);
          return el;
        }));
        if (page === 'route' && $('r-fit').checked) $('s-scale').value = result.scale;
        CS.status(result.missingTiles ? 'Προσοχή: λείπουν ' + result.missingTiles + ' πλακίδια υποβάθρου.' : 'Έτοιμο.', !!result.missingTiles);
      } catch (e) {
        if (token === renderToken) $('preview').replaceChildren(h('p', { class: 'hint' }, e.message));
        throw e;
      }
    }), delay);
  };

  function showPage(kind) {
    page = kind;
    $$('#view-sheet [data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(kind); });
    $('page-name').textContent = PAGE_NAMES[kind];
    if (kind === 'declaration') CS.declaration.refresh();
    $('s-title').value = titles[kind] || (kind === 'declaration' ? CS.declaration.content().title : TITLES[kind]);
    $('s-scale').value = pageSettings[kind].scale || 500;
    $('s-orient').value = pageSettings[kind].orientation;
    if (PHOTO_PAGES.includes(kind)) {
      $('s-source').value = pageSettings[kind].source;
      $('s-forest').value = pageSettings[kind].forest;
    }
    $('x-info').textContent = '';
    markRibbon();
    refresh(0);
  }

  function showView(view) {
    $('view-search').hidden = view !== 'search';
    $('view-sheet').hidden = view !== 'sheet';
    if (view === 'search') { M.map.updateSize(); markRibbon(); }
    else { openPanel(null); showPage(page); }
  }

  // ---------- Ribbon, αναδυόμενο παράθυρο, στήλη αποτελεσμάτων ----------
  const PAGE_NAMES = { declaration: 'Δήλωση', plan: 'Πολεοδομικό απόσπασμα', ortho: 'Απόσπασμα ορθοφωτοχάρτη', history: 'Ιστορική αεροφωτογραφία', forest: 'Δασικός χάρτης', route: 'Οδοιπορική εξάρτηση', table: 'Σελίδα πίνακα' };
  const PANELS = {
    address: 'Αναζήτηση με διεύθυνση', kaek: 'Αναζήτηση με ΚΑΕΚ', coords: 'Αναζήτηση με συντεταγμένες', geometry: 'Αναζήτηση με γεωμετρία',
    basemap: 'Υπόβαθρα', layers: 'Επίπεδα', custom: 'Δικά μου υπόβαθρα (XYZ, WMS, WMTS)', export: 'Περισσότερες εξαγωγές', measure: 'Μέτρηση', draw: 'Σχεδίαση: επίπεδα και αρχεία', points: 'Σημεία: επεξεργασία και μετατροπή'
  };
  let panel = null;
  let ready = false;

  function markRibbon() {
    const onMap = !$('view-search').hidden;
    $$('#ribbon [data-panel]').forEach(b => b.classList.toggle('on', b.dataset.panel === panel));
    $$('#ribbon [data-page]').forEach(b => b.classList.toggle('on', !onMap && b.dataset.page === page));
    $$('#ribbon [data-view]').forEach(b => b.classList.toggle('on', onMap));
    $('btn-select').classList.toggle('on', M.selecting);
    $('btn-select').setAttribute('aria-pressed', M.selecting);
    $('btn-results').classList.toggle('on', onMap && !$('results-panel').hidden);
  }

  function openPanel(name) {
    panel = name;
    $('panel').hidden = !name;
    $('panel').classList.toggle('wide', name === 'points');
    $('panel').classList.toggle('over-table', name === 'draw');
    $$('#panel [data-pane]').forEach(p => { p.hidden = p.dataset.pane !== name; });
    $('panel-title').textContent = PANELS[name] || '';
    CS.points.setActive?.(name === 'points');
    if (ready) {
      CS.draw.setActive(name === 'draw');
      CS.measure.setActive(name === 'measure');
      // Στα εργαλεία σχεδίασης το διπλό κλικ τελειώνει το σχήμα, δεν κάνει ζουμ.
      M.doubleClickZoom(!['points', 'draw', 'measure'].includes(name));
    }
    markRibbon();
  }

  function togglePanel(name) {
    M.stopInteractions();
    if (panel === name) return openPanel(null);
    if (name !== 'export') showView('search');
    openPanel(name);
    $('panel').querySelector('[data-pane="' + name + '"] input:not([type=file]):not([type=checkbox])')?.focus();
  }

  function setResults(visible) {
    $('results-panel').hidden = !visible;
    M.map.updateSize();
    markRibbon();
  }

  // Από τον χάρτη εξάγεται το πολεοδομικό, από τις σελίδες αυτή που φαίνεται.
  const exportPage = () => $('view-sheet').hidden ? 'plan' : page;

  const fileName = suffix => (state?.kaek || 'csurvey') + '_' + suffix;

  // ---------- Διαδρομή ----------
  const computeRoute = guard(async () => {
    if (!routing.start) return;
    if (!state) throw new Error('Πρώτα κάνε αναζήτηση ακινήτου.');
    CS.status('Υπολογισμός διαδρομής…');
    $('r-summary').textContent = '';
    routing.route = null;
    M.showRoute(routing.start, null);
    const route = await CS.route.find(routing.start, geo.center(state.rings), $('r-profile').value);
    routing.route = route;
    M.showRoute(routing.start, route.coords);
    $('r-summary').textContent = 'Διαδρομή: ' + CS.route.summary(route);
    CS.status('Έτοιμο.');
    refresh(0);
  });

  function setStart(point) {
    routing.start = point;
    openPanel(null);
    $('r-matches').replaceChildren();
    showView('sheet');
    computeRoute();
  }

  // ---------- Δικά μου υπόβαθρα ----------
  function renderBasemaps() {
    const select = $('basemap');
    select.replaceChildren(...M.allBasemaps().map(b => h('option', { value: b.id }, b.name)));
    select.value = M.baseId;
    // Για τις σελίδες χρειάζονται υπόβαθρα που επιτρέπουν εξαγωγή εικόνας.
    $('s-source').replaceChildren(...M.allBasemaps().filter(b => b.cors !== false && b.type !== 'none').map(b => h('option', { value: b.id }, b.name)));
  }

  function renderCustomList() {
    const all = M.custom();
    const save = list => { store.set('layers', list); renderBasemaps(); renderCustomList(); M.refreshOverlays(); };
    $('cl-list').replaceChildren(...all.map(l => h('div', { class: 'removable item' },
      h('label', { class: 'inline' },
        l.overlay ? h('input', { type: 'checkbox', checked: l.visible !== false, onchange: e => { l.visible = e.target.checked; save(all); } }) : null,
        l.name + ' (' + l.type.toUpperCase() + (l.overlay ? ', επίθεμα' : '') + ')'),
      h('button', {
        type: 'button', 'aria-label': 'Διαγραφή ' + l.name,
        onclick: () => { if (M.baseId === l.id) M.setBasemap('esri-street'); save(all.filter(o => o !== l)); }
      }, '✕'))));
  }

  const serviceBase = url => {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) if (/^(service|request|version|layers|bbox|width|height|srs|crs)$/i.test(key)) u.searchParams.delete(key);
    return u;
  };

  let capsText = null;
  async function loadCapabilities() {
    const type = $('cl-type').value;
    const u = serviceBase($('cl-url').value.trim());
    u.searchParams.set('SERVICE', type.toUpperCase());
    u.searchParams.set('REQUEST', 'GetCapabilities');
    CS.status('Ανάγνωση GetCapabilities…');
    const res = await fetch(u);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    capsText = await res.text();
    const xml = new DOMParser().parseFromString(capsText, 'text/xml');
    const names = type === 'wmts'
      ? [...xml.getElementsByTagNameNS('*', 'Layer')].map(l => [...l.children].find(c => c.localName === 'Identifier')?.textContent)
      : [...xml.getElementsByTagName('Layer')].map(l => [...l.children].find(c => c.localName === 'Name')?.textContent);
    const list = names.filter(Boolean);
    if (!list.length) throw new Error('Η υπηρεσία δεν έδωσε επίπεδα.');
    $('cl-layer-list').replaceChildren(...list.map(name => h('option', { value: name })));
    if (!list.includes($('cl-layer').value)) $('cl-layer').value = list[0];
    CS.status('Βρέθηκαν ' + list.length + ' επίπεδα.');
  }

  async function addCustom() {
    const type = $('cl-type').value;
    const url = $('cl-url').value.trim();
    const name = $('cl-name').value.trim() || 'Δικό μου ' + (M.custom().length + 1);
    if (!/^https?:\/\//i.test(url)) throw new Error('Δώσε URL που αρχίζει με http ή https.');
    const def = { id: 'user-' + Date.now(), name, type, url, overlay: $('cl-overlay').checked, attr: name };
    if (type === 'xyz') {
      if (!/\{x\}/.test(url) || !/\{z\}/.test(url)) throw new Error('Το XYZ URL χρειάζεται τα {z}, {x}, {y} (ή {-y}).');
      def.url = url.replace('{s}', '{a-c}');
      def.maxZoom = 20;
    } else {
      if (!capsText) await loadCapabilities();
      def.layer = $('cl-layer').value.trim();
      if (!def.layer) throw new Error('Δώσε όνομα επιπέδου.');
      if (type === 'wms') def.url = serviceBase(url).toString();
      else def.capabilities = capsText;
    }
    // Έλεγχος αν η υπηρεσία επιτρέπει εξαγωγή εικόνας (CORS).
    const probe = type === 'xyz'
      ? def.url.replace(/\{(\w)-\w\}/, '$1').replace(/\{(\d)-\d\}/, '$1').replace('{z}', '6').replace('{x}', '36').replace(/\{-?y\}/, '24')
      : url;
    try { await fetch(probe, { mode: 'cors' }); } catch (e) { def.cors = false; }
    const list = [...M.custom(), def];
    store.set('layers', list);
    if (JSON.stringify(M.custom()) !== JSON.stringify(list)) throw new Error('Ο browser δεν επέτρεψε την αποθήκευση (πολύ μεγάλο αρχείο ή ιδιωτική περιήγηση).');
    if (def.overlay) M.refreshOverlays(); else M.setBasemap(def.id);
    renderBasemaps();
    renderCustomList();
    $('cl-name').value = $('cl-url').value = '';
    capsText = null;
    CS.status(def.cors === false ? 'Προστέθηκε. Δεν επιτρέπει εξαγωγή εικόνας, μόνο προβολή.' : 'Το υπόβαθρο αποθηκεύτηκε.');
  }

  // ---------- Εκκίνηση ----------
  function init() {
    M.init('map');
    renderBasemaps();
    renderCustomList();
    $('base-opacity').value = store.get('opacity', 100);
    $('layer-list').replaceChildren(...Object.entries(M.layers).map(([key, l]) => h('label', { class: 'inline' },
      h('input', { type: 'checkbox', checked: l.layer.getVisible(), onchange: e => M.setLayerVisible(key, e.target.checked) }), l.title)));

    $('basemap').addEventListener('change', e => { M.setBasemap(e.target.value); refresh(); });
    $('base-opacity').addEventListener('input', e => { M.base.setOpacity(e.target.value / 100); store.set('opacity', Number(e.target.value)); });

    M.leftInset = () => panel && window.innerWidth > 1000 ? $('panel').offsetWidth + 40 : 0;
    $$('#ribbon [data-panel]').forEach(b => b.addEventListener('click', () => togglePanel(b.dataset.panel)));
    $$('#ribbon [data-page]').forEach(b => b.addEventListener('click', () => { M.stopInteractions(); page = b.dataset.page; showView('sheet'); }));
    $$('#ribbon [data-view]').forEach(b => b.addEventListener('click', () => showView('search')));
    $('btn-results').addEventListener('click', () => {
      const show = $('view-search').hidden || $('results-panel').hidden;
      showView('search');
      setResults(show);
    });
    $('results-close').addEventListener('click', () => setResults(false));
    $('panel-close').addEventListener('click', () => { M.stopInteractions(); openPanel(null); });

    // Η διεύθυνση που συμπληρώθηκε αυτόματα δεν πρέπει να μείνει στην πινακίδα άλλου ακινήτου.
    let autoPlace = null;
    const clearAutoPlace = () => {
      if (autoPlace !== null && $('s-place').value === autoPlace) $('s-place').value = store.get('field.s-place', '');
      autoPlace = null;
    };

    // Επιλογή οικοπέδου με κλικ (ενεργή από την αρχή, κλείνει από το ribbon).
    const setSelecting = on => {
      M.selecting = on;
      store.set('selecting', on);
      markRibbon();
    };
    let clicks = 0;
    M.onSelect = guard(async point => {
      const click = ++clicks;
      CS.status('Αναζήτηση γεωτεμαχίου…');
      const parcel = await services.parcelAtPoint(point);
      if (click !== clicks) return;
      if (!parcel) return CS.status('Δεν υπάρχει γεωτεμάχιο σε αυτό το σημείο.', true);
      $('kaek-in').value = parcel.attributes.KAEK;
      if (state && parcel.attributes.KAEK === state.kaek) { setResults(true); return CS.status('Έτοιμο.'); }
      clearAutoPlace();
      await useParcel(parcel, { fit: false });
    });
    $('btn-select').addEventListener('click', () => {
      M.stopInteractions();
      const on = !M.selecting || !$('view-sheet').hidden;
      showView('search');
      setSelecting(on);
      CS.status(on ? 'Κάνε κλικ σε οικόπεδο για να το επιλέξεις.' : 'Η επιλογή με κλικ απενεργοποιήθηκε.');
    });
    $('btn-kaek-pick').addEventListener('click', () => {
      M.stopInteractions();
      setSelecting(true);
      CS.status('Κάνε κλικ σε οικόπεδο για να το επιλέξεις.');
    });
    setSelecting(store.get('selecting', true));

    // 1. Διεύθυνση
    const searchAddress = guard(async () => {
      const q = $('addr-in').value.trim();
      if (!q) throw new Error('Γράψε διεύθυνση ή τοποθεσία.');
      CS.status('Αναζήτηση διεύθυνσης…');
      $('addr-matches').replaceChildren();
      const matches = await CS.route.geocode(q);
      if (!matches.length) throw new Error('Δεν βρέθηκε η διεύθυνση. Δοκίμασε χωρίς αριθμό ή πρόσθεσε τον δήμο.');
      const choose = m => {
        M.showAddress(m.point, m.bbox);
        clearAutoPlace();
        $('s-place').value = autoPlace = m.short;
        CS.status('Κάνε κλικ στο οικόπεδο που σε ενδιαφέρει.');
        M.pickPoint(searchPoint);
      };
      $('addr-matches').replaceChildren(...matches.map(m => h('button', { type: 'button', onclick: () => choose(m) }, m.name)));
      if (matches.length === 1) choose(matches[0]);
      else CS.status('Διάλεξε διεύθυνση από τη λίστα.');
    });
    $('btn-addr').addEventListener('click', searchAddress);
    $('addr-in').addEventListener('keydown', e => { if (e.key === 'Enter') searchAddress(); });

    const submitPoint = () => {
      const x = Number($('pt-x').value.trim().replace(',', '.'));
      const y = Number($('pt-y').value.trim().replace(',', '.'));
      if (geo.guessCrs(x, y) !== 'EPSG:2100') return CS.status('Δώσε συντεταγμένες ΕΓΣΑ87 (Χ περίπου 100000-860000, Υ περίπου 3850000-4620000).', true);
      clearAutoPlace();
      searchPoint([x, y]);
    };
    $('btn-point').addEventListener('click', submitPoint);
    ['pt-x', 'pt-y'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') submitPoint(); }));
    $('btn-pick').addEventListener('click', () => {
      CS.status('Κάνε κλικ στον χάρτη.');
      M.pickPoint(c => { clearAutoPlace(); $('pt-x').value = c[0].toFixed(2); $('pt-y').value = c[1].toFixed(2); searchPoint(c); });
    });

    const submitKaek = guard(async () => {
      if (!$('kaek-in').value.trim()) throw new Error('Δώσε ΚΑΕΚ.');
      clearAutoPlace();
      CS.status('Αναζήτηση ΚΑΕΚ…');
      await useParcel(await services.parcelByKaek($('kaek-in').value));
    });
    $('btn-kaek').addEventListener('click', submitKaek);
    $('kaek-in').addEventListener('keydown', e => { if (e.key === 'Enter') submitKaek(); });

    $('btn-draw').addEventListener('click', () => {
      clearAutoPlace();
      CS.status('Σχεδίασε το πολύγωνο στον χάρτη.');
      M.drawPolygon(guard(async rings => {
        const clean = rings.map(geo.cleanRing).filter(Boolean);
        if (clean.length) await analyse(clean, { source: 'Σχεδίαση στον χάρτη' });
      }));
    });
    $('btn-coords').addEventListener('click', guard(() => (clearAutoPlace(), choosePolygons(CS.importers.fromText($('coords-in').value)))));
    $('file-in').addEventListener('change', guard(async e => {
      const file = e.target.files[0];
      if (!file) return;
      clearAutoPlace();
      try { await choosePolygons(await CS.importers.fromFile(file)); }
      finally { e.target.value = ''; }
    }));

    ['d-a', 'd-b', 'D-a', 'D-b'].forEach(id => $(id).addEventListener('input', () => { if (state) renderTable(); }));
    $('btn-reset-edits').addEventListener('click', () => { if (state) { state.edits = {}; renderTable(); } });
    $('radius').addEventListener('change', guard(async () => {
      if (!state) return;
      const current = state;
      current.radius = Math.min(1000, Math.max(30, Number($('radius').value) || 150));
      CS.status('Φόρτωση περιοχής…');
      const context = await services.context(current.rings, current.radius);
      if (current !== state) return;
      state.context = context;
      M.showContext(context);
      renderWarnings();
      CS.status('Έτοιμο.');
    }));

    const dxfScale = () => pageSettings.plan.scale || 500;
    $('btn-dxf').addEventListener('click', guard(async () => {
      const d = data();
      CS.status('Δημιουργία DXF…');
      const results = await Promise.allSettled(CS.config.forest.map(f => services.forest(f.key, d.context.bbox, 0.05)));
      const forests = results.filter(r => r.status === 'fulfilled').map(r => r.value);
      exporter.download(fileName('poleodomiko.dxf'), exporter.planDxf(d, dxfScale(), forests), 'application/dxf');
      CS.status(forests.length < results.length ? 'Το DXF αποθηκεύτηκε χωρίς κάποιους δασικούς χάρτες (δεν απάντησε η υπηρεσία).' : 'Το DXF αποθηκεύτηκε.', forests.length < results.length);
    }));
    $('btn-table-dxf').addEventListener('click', guard(() => exporter.download(fileName('pinakas.dxf'), exporter.tableDxf(data(), dxfScale()), 'application/dxf')));
    $('btn-xlsx').addEventListener('click', guard(() => exporter.xlsx(data(), [['ΚΑΕΚ', state.kaek || '-'], ['Θέση', $('s-place').value || '-'], [CS.config.credit]], fileName('oroi_domisis'))));
    $('btn-geojson').addEventListener('click', guard(() => exporter.download(fileName('oikopedo.geojson'), exporter.geojson(data()), 'application/geo+json')));
    $('btn-txt').addEventListener('click', guard(() => exporter.download(fileName('syntetagmenes.txt'), exporter.txt(data()), 'text/plain')));

    // Σελίδες
    $$('[data-keep]').forEach(el => {
      if (el.id === 's-title') return;
      el.value = store.get('field.' + el.id, el.value);
      el.addEventListener('input', () => { store.set('field.' + el.id, el.value); if (page === 'declaration') CS.declaration.refresh(); refresh(500); });
    });
    $('s-title').addEventListener('input', e => { titles[page] = e.target.value; store.set('titles', titles); refresh(500); });
    $('s-scale').addEventListener('change', e => {
      pageSettings[page].scale = Number(e.target.value);
      if (page === 'route') $('r-fit').checked = false;
      store.set('pages', pageSettings);
      refresh();
    });
    $('s-orient').addEventListener('change', e => { pageSettings[page].orientation = e.target.value; store.set('pages', pageSettings); refresh(); });
    for (const [id, key] of [['s-source', 'source'], ['s-forest', 'forest']]) {
      $(id).addEventListener('change', e => { pageSettings[page][key] = e.target.value; store.set('pages', pageSettings); refresh(); });
    }
    $('s-date').valueAsDate = new Date();
    ['s-date', 's-bg', 's-parcels', 's-lengths', 's-grid', 's-coords', 's-inset', 's-lines', 'r-fit', 'r-steps'].forEach(id => $(id).addEventListener('change', () => refresh()));

    $('x-pdf').addEventListener('click', guard(async () => {
      CS.status('Δημιουργία PDF…');
      const kind = exportPage();
      await exporter.pdf([await build(kind)], fileName(kind));
      CS.status('Το PDF αποθηκεύτηκε. Εκτύπωσε σε 100% για να κρατηθεί η κλίμακα.');
    }));
    $('x-pdf-all').addEventListener('click', guard(async () => {
      CS.status('Δημιουργία PDF…');
      const sheets = [];
      for (const kind of ['plan', ...PHOTO_PAGES, 'route', 'table', ...(CS.declaration.hasContent() ? ['declaration'] : [])]) sheets.push(await build(kind));
      await exporter.pdf(sheets, fileName('fakelos'));
      CS.status('Το PDF αποθηκεύτηκε. Εκτύπωσε σε 100% για να κρατηθεί η κλίμακα.');
    }));
    $('x-png').addEventListener('click', guard(async () => {
      CS.status('Δημιουργία εικόνας…');
      const kind = exportPage();
      $('x-info').textContent = await exporter.png(await build(kind), Number($('s-dpi').value), fileName(kind));
      if (panel !== 'export') openPanel('export');
      CS.status('Έτοιμο.');
    }));
    $('x-svg').addEventListener('click', guard(async () => exporter.download(fileName(exportPage() + '.svg'), (await build(exportPage())).svg, 'image/svg+xml')));

    // Διαδρομή
    const geocode = guard(async () => {
      const q = $('r-query').value.trim();
      if (!q) throw new Error('Γράψε διεύθυνση ή τοποθεσία.');
      CS.status('Αναζήτηση διεύθυνσης…');
      const matches = await CS.route.geocode(q);
      if (!matches.length) throw new Error('Δεν βρέθηκε η τοποθεσία.');
      $('r-matches').replaceChildren(...matches.map(m => h('button', { type: 'button', onclick: () => setStart(m.point) }, m.name)));
      CS.status('Διάλεξε αφετηρία από τη λίστα.');
    });
    $('r-search').addEventListener('click', geocode);
    $('r-query').addEventListener('keydown', e => { if (e.key === 'Enter') geocode(); });
    $('r-click').addEventListener('click', () => {
      if (!state) return CS.status('Πρώτα κάνε αναζήτηση ακινήτου.', true);
      showView('search');
      setResults(false);
      const view = M.map.getView();
      view.animate({ resolution: Math.max(view.getResolution(), 4), duration: 300 });
      CS.status('Κάνε κλικ στο σημείο αφετηρίας.');
      M.pickPoint(setStart);
    });
    $('r-gps').addEventListener('click', () => {
      if (!navigator.geolocation) return CS.status('Ο browser δεν δίνει θέση.', true);
      CS.status('Λήψη θέσης…');
      navigator.geolocation.getCurrentPosition(
        p => setStart(proj4('EPSG:4326', 'EPSG:2100', [p.coords.longitude, p.coords.latitude])),
        () => CS.status('Δεν δόθηκε η θέση. Διάλεξε αφετηρία στον χάρτη.', true), { timeout: 15000 });
    });
    $('r-profile').addEventListener('change', computeRoute);

    // Δικά μου υπόβαθρα
    const customForm = () => {
      const xyz = $('cl-type').value === 'xyz';
      $('cl-caps').hidden = $('cl-layer-wrap').hidden = xyz;
      $('cl-url').placeholder = xyz ? 'https://…/{z}/{x}/{y}.png' : 'https://…/wms ή /wmts';
      $('cl-layer').value = '';
      $('cl-layer-list').replaceChildren();
      capsText = null;
    };
    $('cl-type').addEventListener('change', customForm);
    $('cl-url').addEventListener('input', () => { capsText = null; });
    $('cl-caps').addEventListener('click', guard(loadCapabilities));
    $('cl-add').addEventListener('click', guard(addCustom));

    CS.draw.init({
      points: () => CS.points.current2100?.() || [],
      analyse: guard((rings, source) => { setSelecting(true); openPanel(null); return analyse(rings, { source }); })
    });
    CS.drawFiles.init();
    CS.measure.init();
    CS.points.init();
    CS.declaration.init({
      context: () => state && { state, rows: data().rows },
      options: () => options('declaration'),
      changed: delay => refresh(delay),
      templateChanged: () => { delete titles.declaration; store.set('titles', titles); showPage('declaration'); }
    });
    $('dl-word').addEventListener('click', guard(() => {
      const content = CS.declaration.content();
      const o = options('declaration');
      exporter.download(fileName('dilosi.doc'), CS.declaration.word(o.title || content.title, content), 'application/msword');
    }));
    $('dl-dxf').addEventListener('click', guard(() => {
      const content = CS.declaration.content();
      const o = options('declaration');
      exporter.download(fileName('dilosi.dxf'), exporter.declarationDxf(data(), content, o.title || content.title, pageSettings.plan.scale || 500), 'application/dxf');
    }));
    ready = true;
    openPanel('address');

    // Σύνδεσμοι της μορφής index.html#kaek=... ή #xy=481500,4208000
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get('kaek')) { openPanel('kaek'); $('kaek-in').value = params.get('kaek'); submitKaek(); }
    else if (params.get('xy')) {
      const [x, y] = params.get('xy').split(',');
      openPanel('coords');
      $('pt-x').value = x; $('pt-y').value = y;
      submitPoint();
    }
  }

  init();
})();
