// Μέτρηση αποστάσεων και εμβαδών στον χάρτη (υπολογισμοί στο επίπεδο ΕΓΣΑ87).
(function () {
  const U = CS.measure = {};
  const geo = CS.geo;

  let source, layer, mode = 'quick', on = false, drawing = null, interactions = [];
  const counters = { distance: 0, area: 0 };
  const $ = id => document.getElementById(id);

  const metres = v => v >= 1000 ? (v / 1000).toFixed(3) + ' χλμ.' : v.toFixed(2) + ' μ.';
  const squares = v => v.toFixed(2) + ' τ.μ.' + (v >= 1000 ? ' (' + (v / 1000).toFixed(3) + ' στρ.)' : '');
  const segments = coords => coords.slice(1).map((b, i) => ({ a: coords[i], b, length: Math.hypot(b[0] - coords[i][0], b[1] - coords[i][1]) })).filter(s => s.length > 0.001);

  function values(geometry) {
    const polygon = geometry.getType() === 'Polygon';
    const coords = polygon ? geometry.getCoordinates()[0] : geometry.getCoordinates();
    const parts = segments(coords);
    return { polygon, coords, parts, length: parts.reduce((s, p) => s + p.length, 0), area: polygon ? geo.area(geometry.getCoordinates()) : null };
  }

  const text = (value, extra) => new ol.style.Text({
    text: value, font: '12px sans-serif', fill: new ol.style.Fill({ color: '#111' }),
    backgroundFill: new ol.style.Fill({ color: 'rgba(255,255,255,0.88)' }), padding: [1, 3, 0, 3], overflow: true, ...extra
  });

  // Το ίδιο στυλ για τη μέτρηση που σχεδιάζεται και για τις ολοκληρωμένες, ώστε οι τιμές να φαίνονται ζωντανά.
  function style(feature) {
    const geometry = feature.getGeometry();
    const type = geometry.getType();
    const base = new ol.style.Style({
      stroke: new ol.style.Stroke({ color: '#00695c', width: 2.5, lineDash: [8, 5] }),
      fill: new ol.style.Fill({ color: 'rgba(0,150,130,0.12)' }),
      image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: '#fff' }), stroke: new ol.style.Stroke({ color: '#00695c', width: 2 }) })
    });
    // Στη μέτρηση εμβαδού οι ετικέτες μπαίνουν μόνο στο πολύγωνο, όχι και στη βοηθητική γραμμή.
    if (type === 'Point' || (type === 'LineString' && feature.get('kind') !== 'distance' && mode === 'area')) return [base];
    const v = values(geometry);
    const styles = [base];
    for (const s of v.parts) {
      styles.push(new ol.style.Style({
        geometry: new ol.geom.Point([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]),
        text: text(s.length.toFixed(2))
      }));
    }
    if (feature.get('letters')) {
      const closedRing = v.polygon;
      const n = closedRing ? v.coords.length - 1 : v.coords.length;
      for (let i = 0; i < n; i++) {
        styles.push(new ol.style.Style({
          geometry: new ol.geom.Point(v.coords[i]),
          image: new ol.style.Circle({ radius: 3, fill: new ol.style.Fill({ color: '#00695c' }) }),
          text: new ol.style.Text({ text: geo.vertexName(i, n), offsetX: 9, offsetY: -9, font: 'bold 13px sans-serif', fill: new ol.style.Fill({ color: '#00423a' }), stroke: new ol.style.Stroke({ color: '#fff', width: 4 }) })
        }));
      }
    }
    if (v.polygon && v.parts.length > 2) {
      styles.push(new ol.style.Style({
        geometry: geometry.getInteriorPoint(),
        text: text('Ε = ' + squares(v.area) + '\nΠ = ' + metres(v.length), { font: 'bold 13px sans-serif' })
      }));
    } else if (!v.polygon && v.parts.length > 1) {
      styles.push(new ol.style.Style({
        geometry: new ol.geom.Point(v.coords[v.coords.length - 1]),
        text: text('Σύνολο ' + metres(v.length), { font: 'bold 13px sans-serif', offsetY: -18 })
      }));
    }
    return styles;
  }

  const summary = f => {
    const v = values(f.getGeometry());
    return f.get('name') + ': ' + (v.polygon ? squares(v.area) + ', περίμετρος ' + metres(v.length) : metres(v.length) + (v.parts.length > 1 ? ' (' + v.parts.length + ' τμήματα)' : ''));
  };

  // Πλευρές με ονόματα κορυφών (Α-Β, Β-Γ, …).
  function sides(feature) {
    const v = values(feature.getGeometry());
    const coords = v.coords;
    const n = v.polygon ? coords.length - 1 : coords.length;
    return coords.slice(1).map((b, i) => ({
      name: geo.vertexName(i, n) + '-' + geo.vertexName((i + 1) % n, n),
      length: Math.hypot(b[0] - coords[i][0], b[1] - coords[i][1])
    }));
  }

  const report = f => [summary(f), ...sides(f).map(s => s.name + '\t' + s.length.toFixed(2))].join('\n');

  function copy(value) {
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = value;
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      CS.status(ok ? 'Αντιγράφηκε.' : 'Ο browser δεν επέτρεψε την αντιγραφή.', !ok);
    };
    if (!navigator.clipboard) return fallback();
    navigator.clipboard.writeText(value).then(() => CS.status('Αντιγράφηκε.'), fallback);
  }

  function details(f) {
    const box = document.createElement('details');
    box.className = 'sides';
    box.open = !!f.get('letters');
    const title = document.createElement('summary');
    title.textContent = 'Μήκη πλευρών';
    const table = document.createElement('table');
    for (const s of sides(f)) {
      const row = table.insertRow();
      row.insertCell().textContent = s.name;
      row.insertCell().textContent = s.length.toFixed(2) + ' μ.';
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Αντιγραφή';
    button.addEventListener('click', () => copy(report(f)));
    box.append(title, table, button);
    return box;
  }

  function render() {
    $('m-list').replaceChildren(...source.getFeatures().slice().sort((a, b) => a.get('order') - b.get('order')).map(f => {
      const row = document.createElement('div');
      row.className = 'item removable';
      const label = document.createElement('span');
      label.textContent = summary(f);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '✕';
      remove.setAttribute('aria-label', 'Διαγραφή: ' + f.get('name'));
      remove.addEventListener('click', () => { source.removeFeature(f); render(); });
      row.append(label, remove);
      const item = document.createElement('div');
      item.append(row, details(f));
      return item;
    }));
    $('m-clear').hidden = source.isEmpty();
  }

  // Ό,τι βρίσκεται κάτω από τον δείκτη, με σειρά προτεραιότητας: δικά σου σχήματα, ακίνητο, γεωτεμάχια, γραμμές.
  function targetAt(pixel) {
    const map = CS.map.map;
    const wanted = [CS.draw.source(), CS.map.sources.parcel, CS.map.layers.cadastre.layer.getSource(), CS.map.sources.rg, CS.map.sources.og, CS.map.sources.otherLines, CS.map.sources.blocks];
    for (const target of wanted) {
      const hits = [];
      map.forEachFeatureAtPixel(pixel, f => { if (f.getGeometry().getType() !== 'Point') hits.push(f); }, { layerFilter: l => l.getSource() === target, hitTolerance: 8 });
      if (!hits.length) continue;
      const size = f => f.getGeometry().getType() === 'Polygon' ? f.getGeometry().getArea() : 0;
      const feature = hits.sort((a, b) => size(a) - size(b))[0];
      const name = target === wanted[0] ? feature.get('shape').name || 'Σχήμα'
        : target === wanted[1] ? 'Ακίνητο'
        : feature.get('KAEK') ? 'ΚΑΕΚ ' + feature.get('KAEK')
        : target === wanted[3] ? (feature.get('same') ? 'Ρυμοτομική και οικοδομική γραμμή' : 'Ρυμοτομική γραμμή') : target === wanted[4] ? 'Οικοδομική γραμμή' : target === wanted[6] ? 'Οικοδομικό τετράγωνο' : 'Γραμμή';
      return { geometry: feature.getGeometry(), name, key: ol.util.getUid(feature) };
    }
    return null;
  }

  // Γραμμή που κλείνει στην αρχή της μετριέται ως πολύγωνο. Σε πολλαπλή γραμμή παίρνεται το τμήμα κοντά στο κλικ.
  function measurable(geometry, coordinate) {
    if (geometry.getType() === 'MultiLineString') {
      geometry = geometry.getLineStrings().sort((a, b) => {
        const d = g => { const p = g.getClosestPoint(coordinate); return Math.hypot(p[0] - coordinate[0], p[1] - coordinate[1]); };
        return d(a) - d(b);
      })[0];
    }
    if (geometry.getType() === 'LineString') {
      const c = geometry.getCoordinates();
      const first = c[0], last = c[c.length - 1];
      if (c.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.01) return new ol.geom.Polygon([c]);
    }
    return geometry.clone();
  }

  function quick(e) {
    const target = targetAt(e.pixel);
    if (!target) return CS.status('Δεν υπάρχει γραμμή ή πολύγωνο σε αυτό το σημείο.', true);
    // Κρατιέται μία γρήγορη μέτρηση τη φορά, οι χειροκίνητες μένουν.
    source.getFeatures().filter(f => f.get('letters')).forEach(f => source.removeFeature(f));
    hover.clear();
    const feature = new ol.Feature(measurable(target.geometry, e.coordinate));
    feature.setProperties({ kind: 'distance', letters: true, name: target.name, order: ++order });
    source.addFeature(feature);
    render();
    CS.status(summary(feature));
  }

  let order = 0, hover, keys = [];
  function setup() {
    const map = CS.map.map;
    interactions.forEach(i => map.removeInteraction(i));
    interactions = [];
    drawing = null;
    keys.forEach(k => ol.Observable.unByKey(k));
    keys = [];
    hover.clear();
    CS.map.blockSelect('measure', on);
    if (!on) return;
    const use = i => { map.addInteraction(i); interactions.push(i); return i; };

    if (mode === 'quick') {
      // Τονίζεται αυτό που θα μετρηθεί με το κλικ.
      let over = null;
      keys = [
        map.on('pointermove', e => {
          if (e.dragging) return;
          const target = targetAt(e.pixel);
          if (target?.key === over) return;
          over = target?.key;
          hover.clear();
          if (target) hover.addFeature(new ol.Feature(target.geometry.clone()));
        }),
        map.on('click', quick)
      ];
      return;
    }

    drawing = use(new ol.interaction.Draw({ type: mode === 'area' ? 'Polygon' : 'LineString', style, snapTolerance: 12 }));
    drawing.on('drawstart', e => {
      e.feature.set('kind', mode);
      e.feature.getGeometry().on('change', () => {
        const v = values(e.feature.getGeometry());
        CS.status(v.polygon ? (v.parts.length > 2 ? 'Εμβαδόν ' + squares(v.area) + ' · περίμετρος ' + metres(v.length) : 'Συνέχισε με κλικ.') : 'Απόσταση ' + metres(v.length));
      });
    });
    drawing.on('drawend', e => {
      const f = e.feature;
      f.set('kind', mode);
      f.set('name', (mode === 'area' ? 'Εμβαδόν ' : 'Απόσταση ') + (++counters[mode]));
      f.set('order', ++order);
      setTimeout(() => { source.addFeature(f); render(); CS.status(summary(f)); }, 0);
    });

    // Η έλξη προστίθεται τελευταία, για να διορθώνει τη θέση πριν τη δει το εργαλείο.
    if ($('m-snap').checked) {
      const sources = [source, CS.draw.source(), CS.map.sources.points, CS.map.sources.parcel, CS.map.sources.rg, CS.map.sources.og, CS.map.layers.cadastre.layer.getSource()];
      for (const s of sources) use(new ol.interaction.Snap({ source: s, pixelTolerance: 12 }));
    }
  }

  function setMode(next) {
    mode = next;
    for (const [id, name] of [['m-quick', 'quick'], ['m-distance', 'distance'], ['m-area', 'area']]) {
      $(id).classList.toggle('on', mode === name);
      $(id).setAttribute('aria-pressed', mode === name);
    }
    setup();
    if (on) CS.status(mode === 'quick' ? 'Κλικ πάνω σε γραμμή ή πολύγωνο.' : 'Κλικ για κορυφές, διπλό κλικ για τέλος. Backspace σβήνει την τελευταία, Esc ακυρώνει.');
  }

  U.setActive = function (value) {
    if (value === on) return;
    on = value;
    setMode(mode);
  };

  U.init = function () {
    source = new ol.source.Vector();
    layer = new ol.layer.Vector({ source, style, zIndex: 40 });
    CS.map.map.addLayer(layer);
    hover = new ol.source.Vector();
    CS.map.map.addLayer(new ol.layer.Vector({
      source: hover, zIndex: 39,
      style: new ol.style.Style({ stroke: new ol.style.Stroke({ color: 'rgba(0,163,196,0.9)', width: 5 }), fill: new ol.style.Fill({ color: 'rgba(0,163,196,0.18)' }) })
    }));
    $('m-quick').addEventListener('click', () => setMode('quick'));
    $('m-distance').addEventListener('click', () => setMode('distance'));
    $('m-area').addEventListener('click', () => setMode('area'));
    $('m-snap').addEventListener('change', setup);
    $('m-clear').addEventListener('click', () => {
      source.clear();
      counters.distance = counters.area = 0;
      render();
      CS.status('Οι μετρήσεις καθαρίστηκαν.');
    });
    document.addEventListener('keydown', e => {
      if (!on || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') drawing?.abortDrawing();
      else if (e.key === 'Backspace') { e.preventDefault(); drawing?.removeLastPoint(); }
    });
    render();
  };
})();
