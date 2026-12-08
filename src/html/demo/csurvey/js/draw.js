// Γραμμές και πολύγωνα με επίπεδα και πίνακα ιδιοτήτων. Όλες οι συντεταγμένες σε ΕΓΣΑ87.
// Σχήμα: { id, type: 'line'|'polygon', layer, name, attrs, rings: [[{ x, y, z, p }]] }
// p = αναγνωριστικό σημείου: όσο υπάρχει το σημείο, η κορυφή το ακολουθεί.
(function () {
  const D = CS.draw = {};
  const geo = CS.geo;
  const store = CS.store;

  // Μοναδικά αναγνωριστικά και μεταξύ διαφορετικών συνεδριών.
  CS.uid = CS.uid || (() => { let n = Date.now() * 1000; return () => ++n; })();

  const COLORS = ['#d6006c', '#0067b9', '#2f8f1f', '#c25e00', '#6a3fc2', '#00857c', '#8a6d00', '#444444'];
  const PAGE = 100;
  const fresh = () => ({ layers: [{ id: 1, name: 'Επίπεδο 1', color: COLORS[0], visible: true, locked: false }], shapes: [], fields: [], active: 1 });

  let doc = fresh();
  let history = [];
  let mode = 'select';
  let on = false;
  let page = 0;
  let current = null; // γραμμή του πίνακα που τονίζεται
  const selected = new Set();
  let getPoints = () => []; // σημεία σε ΕΓΣΑ87

  const $ = id => document.getElementById(id);
  const el = (tag, attrs, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== false && v !== null && v !== undefined) node.setAttribute(k, v);
    node.append(...children);
    return node;
  };

  const layerOf = s => doc.layers.find(l => l.id === s.layer) || doc.layers[0];
  const editable = s => layerOf(s).visible && !layerOf(s).locked;
  const xy = ring => ring.map(v => [v.x, v.y]);
  const closedXy = ring => [...xy(ring), [ring[0].x, ring[0].y]];

  D.measure = function (s) {
    const rings = s.rings.map(r => s.type === 'polygon' ? closedXy(r) : xy(r));
    const length = rings.reduce((sum, r) => sum + r.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - r[i][0], p[1] - r[i][1]), 0), 0);
    return { length, area: s.type === 'polygon' ? geo.area(rings) : null, vertices: s.rings.reduce((n, r) => n + r.length, 0) };
  };

  const save = () => store.set('drawing', doc);

  function change(patch) {
    history.push(doc);
    if (history.length > 60) history.shift();
    doc = { ...doc, ...patch };
    render();
    save();
  }

  const setShapes = shapes => change({ shapes });
  const patchShape = (id, patch) => setShapes(doc.shapes.map(s => s.id === id ? { ...s, ...patch } : s));

  // ---------- Χάρτης ----------
  let source, layer, picked, interactions = [], keys = [], drawing = null;

  const rgba = (hex, a) => 'rgba(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',') + ',' + a + ')';

  function style(feature) {
    const s = feature.get('shape');
    const l = layerOf(s);
    const chosen = selected.has(s.id);
    const styles = [new ol.style.Style({
      stroke: new ol.style.Stroke({ color: chosen ? '#ff8c00' : l.color, width: chosen ? 4 : 2 }),
      fill: s.type === 'polygon' ? new ol.style.Fill({ color: chosen ? 'rgba(255,140,0,0.25)' : rgba(l.color, 0.14) }) : undefined,
      text: s.name ? new ol.style.Text({
        text: s.name, placement: s.type === 'line' ? 'line' : 'point', textBaseline: s.type === 'line' ? 'bottom' : 'middle', overflow: s.type === 'line',
        font: '12px sans-serif', fill: new ol.style.Fill({ color: '#111' }), stroke: new ol.style.Stroke({ color: '#fff', width: 3 })
      }) : undefined,
      zIndex: chosen ? 2 : s.type === 'line' ? 1 : 0
    })];
    // Οι κορυφές των επιλεγμένων φαίνονται όταν τις επεξεργαζόμαστε.
    if (chosen && mode === 'vertex') {
      styles.push(new ol.style.Style({
        image: new ol.style.RegularShape({ points: 4, radius: 6, angle: Math.PI / 4, fill: new ol.style.Fill({ color: '#fff' }), stroke: new ol.style.Stroke({ color: '#000', width: 1.5 }) }),
        geometry: new ol.geom.MultiPoint(s.rings.flat().map(v => [v.x, v.y]))
      }));
    }
    return styles;
  }

  const geometryOf = s => s.type === 'line' ? new ol.geom.LineString(xy(s.rings[0])) : new ol.geom.Polygon(s.rings.map(closedXy));

  function renderMap() {
    source.clear();
    source.addFeatures(doc.shapes.filter(s => layerOf(s).visible).map(s => {
      const f = new ol.Feature({ geometry: geometryOf(s), shape: s });
      f.setId(s.id);
      return f;
    }));
    syncPicked();
  }

  // Τα επιλεγμένα (και ξεκλείδωτα) σχήματα που δέχονται επεξεργασία.
  function syncPicked() {
    picked.clear();
    for (const s of doc.shapes) {
      if (selected.has(s.id) && editable(s)) { const f = source.getFeatureById(s.id); if (f) picked.push(f); }
    }
    layer.changed();
  }

  // Κορυφή από συντεταγμένη χάρτη: η παλιά αν δεν άλλαξε, αλλιώς δεμένη με σημείο αν πέφτει πάνω του.
  function vertexAt(c, old = [], points = getPoints()) {
    const same = old.find(v => Math.hypot(v.x - c[0], v.y - c[1]) < 1e-6);
    if (same) return same;
    const p = points.find(q => Math.hypot(q.x - c[0], q.y - c[1]) < 0.001);
    return p ? { x: p.x, y: p.y, z: p.z, p: p.id } : { x: c[0], y: c[1], z: null };
  }

  function commit(features) {
    const points = getPoints();
    const changed = new Map(features.map(f => [f.getId(), f.getGeometry()]));
    setShapes(doc.shapes.map(s => {
      const g = changed.get(s.id);
      if (!g) return s;
      const old = s.rings.flat();
      const coords = s.type === 'line' ? [g.getCoordinates()] : g.getCoordinates().map(r => r.slice(0, -1));
      return { ...s, rings: coords.map(r => r.map(c => vertexAt(c, old, points))) };
    }));
  }

  function shapeAt(pixel) {
    const hits = [];
    CS.map.map.forEachFeatureAtPixel(pixel, f => { hits.push(f.get('shape')); }, { layerFilter: l => l === layer, hitTolerance: 10 });
    // Πρώτα οι γραμμές, μετά το μικρότερο πολύγωνο.
    return hits.find(s => s.type === 'line') || hits.sort((a, b) => D.measure(a).area - D.measure(b).area)[0] || null;
  }

  function create(type, coords) {
    const target = doc.layers.find(l => l.id === doc.active);
    if (target.locked || !target.visible) return CS.status('Το ενεργό επίπεδο «' + target.name + '» είναι κλειδωμένο ή κρυφό.', true);
    const points = getPoints();
    const rings = (type === 'line' ? [coords] : coords.map(r => r.slice(0, -1))).map(r => r.map(c => vertexAt(c, [], points)));
    const count = doc.shapes.filter(s => s.type === type).length + 1;
    const shape = { id: CS.uid(), type, layer: target.id, name: (type === 'line' ? 'Γραμμή ' : 'Πολύγωνο ') + count, attrs: {}, rings };
    selected.clear();
    selected.add(shape.id);
    setShapes([...doc.shapes, shape]);
    const m = D.measure(shape);
    CS.status(shape.name + ': ' + m.length.toFixed(2) + ' μ.' + (m.area === null ? '' : ', ' + m.area.toFixed(2) + ' τ.μ.'));
  }

  function setup() {
    const map = CS.map.map;
    interactions.forEach(i => map.removeInteraction(i));
    interactions = [];
    keys.forEach(k => ol.Observable.unByKey(k));
    keys = [];
    drawing = null;
    CS.map.blockSelect('draw', on);
    if (!on) return;

    map.getInteractions().forEach(i => { if (i instanceof ol.interaction.DoubleClickZoom) i.setActive(false); });
    const use = i => { map.addInteraction(i); interactions.push(i); return i; };

    if (mode === 'line' || mode === 'polygon') {
      drawing = use(new ol.interaction.Draw({ type: mode === 'line' ? 'LineString' : 'Polygon', snapTolerance: 12 }));
      drawing.on('drawend', e => {
        const coords = e.feature.getGeometry().getCoordinates();
        setTimeout(() => create(mode === 'line' ? 'line' : 'polygon', coords), 0);
      });
    } else {
      if (mode === 'vertex') {
        const modify = use(new ol.interaction.Modify({
          features: picked, pixelTolerance: 12,
          deleteCondition: e => ol.events.condition.shiftKeyOnly(e) && ol.events.condition.singleClick(e)
        }));
        modify.on('modifyend', e => { const list = e.features.getArray().slice(); setTimeout(() => commit(list), 0); });
      }
      if (mode === 'move') {
        const translate = use(new ol.interaction.Translate({ features: picked, hitTolerance: 10 }));
        translate.on('translateend', e => {
          if (Math.hypot(e.coordinate[0] - e.startCoordinate[0], e.coordinate[1] - e.startCoordinate[1]) < 1e-6) return;
          const list = e.features.getArray().slice();
          setTimeout(() => commit(list), 0);
        });
      }
      if (mode === 'select') {
        const box = use(new ol.interaction.DragBox({ condition: ol.events.condition.shiftKeyOnly }));
        box.on('boxend', () => {
          const extent = box.getGeometry().getExtent();
          source.forEachFeatureIntersectingExtent(extent, f => { selected.add(f.getId()); });
          renderSelection();
        });
      }
      keys.push(map.on('click', e => {
        if (e.originalEvent.shiftKey) return;
        const s = shapeAt(e.pixel);
        if (!s) return;
        if (mode === 'select') {
          if (selected.has(s.id)) selected.delete(s.id); else selected.add(s.id);
        } else if (!selected.has(s.id)) {
          selected.clear();
          selected.add(s.id);
        } else return;
        current = s.id;
        const index = doc.shapes.findIndex(x => x.id === s.id);
        page = Math.floor(index / PAGE);
        renderSelection();
        $('d-table').querySelector('tr[data-id="' + s.id + '"]')?.scrollIntoView({ block: 'nearest' });
        if (!editable(s) && mode !== 'select') CS.status('Το επίπεδο «' + layerOf(s).name + '» είναι κλειδωμένο.', true);
      }));
    }

    // Η έλξη προστίθεται τελευταία: διορθώνει τη θέση πριν τη δουν τα εργαλεία.
    if (mode !== 'select' && $('d-snap').checked) {
      const sources = [source, CS.map.sources.points, CS.map.layers.cadastre.layer.getSource(), CS.map.sources.parcel];
      for (const s of sources) use(new ol.interaction.Snap({ source: s, pixelTolerance: 12 }));
    }
  }

  const HINTS = {
    select: 'Κλικ σε σχήμα για επιλογή (δεύτερο κλικ αποεπιλέγει). Shift + σύρσιμο για πλαίσιο.',
    line: 'Κλικ για κορυφές, διπλό κλικ για τέλος. Backspace σβήνει την τελευταία, Esc ακυρώνει.',
    polygon: 'Κλικ για κορυφές, διπλό κλικ για κλείσιμο. Backspace σβήνει την τελευταία, Esc ακυρώνει.',
    vertex: 'Κλικ σε σχήμα. Σύρε κορυφή για μετακίνηση, σύρε πλευρά για νέα κορυφή, Shift + κλικ σε κορυφή τη σβήνει.',
    move: 'Κλικ σε σχήμα και σύρε το ολόκληρο.'
  };

  function setMode(next) {
    mode = next;
    document.querySelectorAll('#drawbar [data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', b.dataset.mode === mode); });
    setup();
    layer.changed();
    if (on) CS.status(HINTS[mode]);
  }

  function remove() {
    const ids = [...selected].filter(id => { const s = doc.shapes.find(x => x.id === id); return s && editable(s); });
    if (!ids.length) return CS.status('Δεν υπάρχει επιλεγμένο ξεκλείδωτο σχήμα.', true);
    ids.forEach(id => selected.delete(id));
    setShapes(doc.shapes.filter(s => !ids.includes(s.id)));
    CS.status('Διαγράφηκαν ' + ids.length + ' σχήματα. Η «Αναίρεση» τα επαναφέρει.');
  }

  function undo() {
    if (!history.length) return CS.status('Δεν υπάρχει αλλαγή για αναίρεση.');
    doc = history.pop();
    sync(false);
    render();
    save();
  }

  function zoom(ids) {
    const extent = ol.extent.createEmpty();
    doc.shapes.filter(s => !ids || ids.includes(s.id)).forEach(s => ol.extent.extend(extent, geometryOf(s).getExtent()));
    if (!ol.extent.isEmpty(extent)) CS.map.map.getView().fit(extent, { padding: [60, 60, 60, 60 + CS.map.leftInset()], minResolution: 0.1 });
  }

  // ---------- Επίπεδα ----------
  function renderLayers() {
    const patch = (id, p) => change({ layers: doc.layers.map(l => l.id === id ? { ...l, ...p } : l) });
    $('d-layers').replaceChildren(...doc.layers.map(l => {
      const count = doc.shapes.filter(s => s.layer === l.id).length;
      const radio = el('input', { type: 'radio', name: 'd-active', title: 'Ενεργό επίπεδο (εδώ σχεδιάζεις)', 'aria-label': 'Ενεργό: ' + l.name });
      radio.checked = l.id === doc.active;
      radio.addEventListener('change', () => change({ active: l.id }));
      const color = el('input', { type: 'color', value: l.color, 'aria-label': 'Χρώμα ' + l.name });
      color.addEventListener('change', () => patch(l.id, { color: color.value }));
      const name = el('input', { value: l.name, 'aria-label': 'Όνομα επιπέδου' });
      name.addEventListener('change', () => patch(l.id, { name: name.value.trim() || l.name }));
      const toggle = (key, label) => {
        const box = el('input', { type: 'checkbox' });
        box.checked = l[key];
        box.addEventListener('change', () => patch(l.id, { [key]: box.checked }));
        return el('label', { class: 'inline' }, box, label);
      };
      const del = el('button', { type: 'button', 'aria-label': 'Διαγραφή επιπέδου ' + l.name }, '✕');
      del.addEventListener('click', () => {
        if (doc.layers.length === 1) return CS.status('Πρέπει να υπάρχει τουλάχιστον ένα επίπεδο.', true);
        if (count && !window.confirm('Το επίπεδο «' + l.name + '» έχει ' + count + ' σχήματα. Να διαγραφούν μαζί του;')) return;
        const layers = doc.layers.filter(x => x.id !== l.id);
        change({ layers, shapes: doc.shapes.filter(s => s.layer !== l.id), active: doc.active === l.id ? layers[0].id : doc.active });
      });
      return el('div', { class: 'layer-row' }, radio, color, name, el('span', { class: 'hint' }, String(count)), toggle('visible', 'ορατό'), toggle('locked', 'κλείδωμα'), del);
    }));
  }

  // ---------- Πίνακας ιδιοτήτων ----------
  const filtered = () => {
    const q = $('d-search').value.trim().toLowerCase();
    if (!q) return doc.shapes;
    return doc.shapes.filter(s => [s.name, layerOf(s).name, ...Object.values(s.attrs)].join(' ').toLowerCase().includes(q));
  };

  function renderTable() {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    page = Math.min(page, pages - 1);
    const rows = list.slice(page * PAGE, (page + 1) * PAGE);

    const all = el('input', { type: 'checkbox', 'aria-label': 'Επιλογή όλων της σελίδας' });
    all.checked = rows.length > 0 && rows.every(s => selected.has(s.id));
    all.addEventListener('change', () => { rows.forEach(s => all.checked ? selected.add(s.id) : selected.delete(s.id)); renderSelection(); });

    const head = el('tr', {}, el('th', {}, all), ...['Όνομα', 'Τύπος', 'Επίπεδο', 'Κορυφές', 'Μήκος (μ.)', 'Εμβαδόν (τ.μ.)'].map(t => el('th', {}, t)),
      ...doc.fields.map(f => {
        const del = el('button', { type: 'button', class: 'tiny', title: 'Διαγραφή πεδίου ' + f }, '✕');
        del.addEventListener('click', () => {
          if (!window.confirm('Να διαγραφεί το πεδίο «' + f + '» από όλα τα σχήματα;')) return;
          change({ fields: doc.fields.filter(x => x !== f), shapes: doc.shapes.map(s => { const attrs = { ...s.attrs }; delete attrs[f]; return { ...s, attrs }; }) });
        });
        return el('th', {}, f, del);
      }));

    const body = rows.map(s => {
      const m = D.measure(s);
      const box = el('input', { type: 'checkbox', 'aria-label': 'Επιλογή ' + s.name });
      box.checked = selected.has(s.id);
      box.addEventListener('change', () => { if (box.checked) selected.add(s.id); else selected.delete(s.id); renderSelection(); });
      const input = (value, label, apply) => {
        const node = el('input', { value, 'aria-label': label });
        node.disabled = layerOf(s).locked;
        node.addEventListener('change', () => apply(node.value));
        return el('td', {}, node);
      };
      const select = el('select', { 'aria-label': 'Επίπεδο' }, ...doc.layers.map(l => el('option', { value: l.id }, l.name)));
      select.value = s.layer;
      select.disabled = layerOf(s).locked;
      select.addEventListener('change', () => patchShape(s.id, { layer: Number(select.value) }));
      const row = el('tr', { 'data-id': s.id, class: selected.has(s.id) ? 'chosen' : null },
        el('td', {}, box), input(s.name, 'Όνομα', v => patchShape(s.id, { name: v.trim() })),
        el('td', {}, s.type === 'line' ? 'γραμμή' : 'πολύγωνο'), el('td', {}, select),
        el('td', { class: 'num' }, String(m.vertices)), el('td', { class: 'num' }, m.length.toFixed(2)), el('td', { class: 'num' }, m.area === null ? '' : m.area.toFixed(2)),
        ...doc.fields.map(f => input(s.attrs[f] ?? '', f, v => patchShape(s.id, { attrs: { ...s.attrs, [f]: v } }))));
      row.addEventListener('dblclick', e => { if (!/INPUT|SELECT/.test(e.target.tagName)) zoom([s.id]); });
      return row;
    });

    $('d-table').replaceChildren(el('table', {}, head, ...body));
    $('d-count').textContent = doc.shapes.length + ' σχήματα' + (selected.size ? ', ' + selected.size + ' επιλεγμένα' : '') + (pages > 1 ? ' · σελίδα ' + (page + 1) + '/' + pages : '');
    $('d-prev').hidden = $('d-next').hidden = pages < 2;
  }

  function renderSelection() {
    syncPicked();
    renderTable();
  }

  function render() {
    for (const id of [...selected]) if (!doc.shapes.some(s => s.id === id)) selected.delete(id);
    renderMap();
    renderLayers();
    renderTable();
  }

  // ---------- Σημεία ----------
  // Ενημέρωση των δεμένων κορυφών από τις τρέχουσες θέσεις των σημείων.
  function sync(redraw = true) {
    const byId = new Map(getPoints().map(p => [p.id, p]));
    let moved = false;
    const shapes = doc.shapes.map(s => {
      let touched = false;
      const rings = s.rings.map(r => r.map(v => {
        const p = v.p && byId.get(v.p);
        if (!p || (p.x === v.x && p.y === v.y && p.z === v.z)) return v;
        touched = moved = true;
        return { x: p.x, y: p.y, z: p.z, p: v.p };
      }));
      return touched ? { ...s, rings } : s;
    });
    if (!moved) return;
    doc = { ...doc, shapes };
    save();
    if (redraw) render();
  }
  D.sync = () => sync();

  D.ensureLayer = function (name, color) {
    const found = doc.layers.find(l => l.name === name);
    if (found) return found.id;
    const added = { id: CS.uid(), name, color: color || COLORS[doc.layers.length % COLORS.length], visible: true, locked: false };
    doc = { ...doc, layers: [...doc.layers, added] };
    return added.id;
  };

  // Προσθήκη σχημάτων από άλλα εργαλεία: [{ type, layerName, color, name, attrs, rings }]
  D.add = function (list) {
    history.push(doc);
    const added = list.map(s => ({
      id: CS.uid(), type: s.type, name: s.name || '', attrs: s.attrs || {}, rings: s.rings,
      layer: s.layerName ? D.ensureLayer(s.layerName, s.color) : doc.active // χωρίς όνομα: στο ενεργό επίπεδο
    }));
    const fields = [...doc.fields];
    for (const s of added) for (const key of Object.keys(s.attrs)) if (!fields.includes(key) && fields.length < 30) fields.push(key);
    doc = { ...doc, shapes: [...doc.shapes, ...added], fields };
    render();
    save();
    return added.map(s => s.id);
  };

  D.shapes = () => doc.shapes;
  D.layers = () => doc.layers;
  D.source = () => source;
  D.activeLayer = () => doc.layers.find(l => l.id === doc.active) || doc.layers[0];
  D.fields = () => doc.fields;
  D.selected = () => doc.shapes.filter(s => selected.has(s.id));
  D.zoom = zoom;

  D.setActive = function (value) {
    if (value === on) return;
    on = value;
    $('drawbar').hidden = !on;
    $('attr-table').hidden = !on;
    if (!on) {
      CS.map.map.getInteractions().forEach(i => { if (i instanceof ol.interaction.DoubleClickZoom) i.setActive(true); });
      mode = 'select';
    }
    setMode(mode);
    CS.map.map.updateSize();
  };

  D.init = function (options) {
    getPoints = options.points;
    source = new ol.source.Vector();
    layer = new ol.layer.Vector({ source, style, zIndex: 32 });
    picked = new ol.Collection();
    CS.map.map.addLayer(layer);

    const kept = store.get('drawing', null);
    if (kept?.layers?.length) doc = kept;

    document.querySelectorAll('#drawbar [data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    $('d-delete').addEventListener('click', remove);
    $('d-undo').addEventListener('click', undo);
    $('d-zoom').addEventListener('click', () => zoom(selected.size ? [...selected] : null));
    $('d-unselect').addEventListener('click', () => { selected.clear(); renderSelection(); });
    $('d-snap').addEventListener('change', setup);
    $('d-search').addEventListener('input', () => { page = 0; renderTable(); });
    $('d-prev').addEventListener('click', () => { page = Math.max(0, page - 1); renderTable(); });
    $('d-next').addEventListener('click', () => { page++; renderTable(); });
    $('d-collapse').addEventListener('click', () => {
      const collapsed = $('attr-table').classList.toggle('collapsed');
      $('d-collapse').textContent = collapsed ? 'Ανάπτυξη' : 'Σύμπτυξη';
      $('d-collapse').setAttribute('aria-expanded', !collapsed);
      CS.map.map.updateSize();
    });
    $('d-new-layer').addEventListener('click', () => {
      let n = doc.layers.length + 1;
      while (doc.layers.some(l => l.name === 'Επίπεδο ' + n)) n++;
      const added = { id: CS.uid(), name: 'Επίπεδο ' + n, color: COLORS[doc.layers.length % COLORS.length], visible: true, locked: false };
      change({ layers: [...doc.layers, added], active: added.id });
    });
    $('d-field').addEventListener('click', () => {
      const name = (window.prompt('Όνομα νέου πεδίου (π.χ. Ιδιοκτήτης, Χρήση):') || '').trim();
      if (!name) return;
      if (doc.fields.includes(name)) return CS.status('Υπάρχει ήδη πεδίο με αυτό το όνομα.', true);
      change({ fields: [...doc.fields, name] });
    });
    $('d-terms').addEventListener('click', () => {
      const polygons = D.selected().filter(s => s.type === 'polygon');
      if (polygons.length !== 1) return CS.status('Επίλεξε ένα (μόνο) πολύγωνο.', true);
      options.analyse(polygons[0].rings.map(r => geo.cleanRing(xy(r))).filter(Boolean), polygons[0].name || 'Σχεδίαση');
    });

    document.addEventListener('keydown', e => {
      if (!on || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') drawing?.abortDrawing();
      else if (e.key === 'Backspace' && drawing) { e.preventDefault(); drawing.removeLastPoint(); }
      else if (e.key === 'Delete') remove();
      else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
    });

    render();
  };
})();
