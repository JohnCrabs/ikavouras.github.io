// Χάρτης OpenLayers: υπόβαθρα, δικά μου υπόβαθρα, επίπεδα, σχεδίαση.
(function () {
  const M = CS.map = {};
  const store = CS.store = {
    get(key, fallback) {
      try { const v = JSON.parse(localStorage.getItem('csurvey.' + key)); return v === null ? fallback : v; }
      catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem('csurvey.' + key, JSON.stringify(value)); } catch (e) { /* χωρίς αποθήκευση */ } }
  };

  M.custom = () => store.get('layers', []);
  // Το OpenStreetMap απορρίπτει αιτήματα χωρίς Referer, άρα όχι από αρχείο στον δίσκο.
  M.allBasemaps = () => [...CS.config.basemaps.filter(b => !(b.needsHttp && location.protocol === 'file:')), ...M.custom().filter(l => !l.overlay)];
  M.basemapDef = id => M.allBasemaps().find(b => b.id === id) || CS.config.basemaps[0];

  // Δημιουργία πηγής εικόνων. Χρησιμοποιείται και για τον χάρτη και για τις εξαγωγές.
  M.makeSource = function (def) {
    const crossOrigin = def.cors === false ? undefined : 'anonymous';
    if (def.type === 'xyz') {
      return new ol.source.XYZ({ url: def.url, maxZoom: def.maxZoom || 19, crossOrigin, attributions: def.attr });
    }
    if (def.type === 'wms') {
      return new ol.source.TileWMS({
        url: def.url, projection: 'EPSG:2100' === def.srs || def.id === 'kt-wms' ? 'EPSG:2100' : 'EPSG:3857',
        params: { LAYERS: def.layer, VERSION: def.version || '1.3.0', FORMAT: 'image/png', TRANSPARENT: true },
        crossOrigin, attributions: def.attr
      });
    }
    if (def.type === 'wmts') {
      const caps = new ol.format.WMTSCapabilities().read(def.capabilities);
      const options = ol.source.WMTS.optionsFromCapabilities(caps, { layer: def.layer, projection: 'EPSG:3857' }) ||
        ol.source.WMTS.optionsFromCapabilities(caps, { layer: def.layer });
      if (!options) throw new Error('Το επίπεδο WMTS δεν υποστηρίζεται');
      return new ol.source.WMTS({ ...options, crossOrigin, attributions: def.attr });
    }
    return null;
  };

  M.makeTileLayer = function (def) {
    const layer = new ol.layer.Tile();
    try { const src = M.makeSource(def); if (src) layer.setSource(src); }
    catch (e) { CS.status('Αποτυχία υποβάθρου «' + def.name + '»: ' + e.message, true); }
    return layer;
  };

  const stroke = (color, width, lineDash) => new ol.style.Stroke({ color, width, lineDash });
  const fill = color => new ol.style.Fill({ color });
  const text = (value, color) => new ol.style.Text({
    text: value, font: '12px sans-serif', fill: fill(color || '#222'), stroke: stroke('#fff', 3), overflow: false
  });

  const sources = M.sources = {};
  const vector = (key, style, zIndex) => {
    sources[key] = new ol.source.Vector();
    return new ol.layer.Vector({ source: sources[key], style, zIndex });
  };

  M.init = function (target) {
    const base = M.base = new ol.layer.Tile({ zIndex: 0 });

    // Εικόνα της πολεοδομικής πληροφορίας του ΤΕΕ για περιήγηση (ορατή σε κοντινές κλίμακες).
    const teeImage = ids => new ol.layer.Image({
      zIndex: 5, maxResolution: 4,
      source: new ol.source.ImageArcGISRest({
        url: CS.config.tee.planning, params: { LAYERS: 'show:' + ids, FORMAT: 'PNG32', TRANSPARENT: true },
        ratio: 1, projection: 'EPSG:2100', crossOrigin: 'anonymous'
      })
    });

    const cadastre = new ol.layer.Vector({
      zIndex: 10, maxResolution: 1.2,
      style: f => new ol.style.Style({ stroke: stroke('#e8a317', 1), fill: fill('rgba(0,0,0,0)'), text: f.getGeometry().getArea() > 150 ? text(String(f.get('KAEK') || ''), '#7a5200') : undefined }),
      declutter: true
    });
    const cadSource = new ol.source.Vector({
      strategy: ol.loadingstrategy.tile(ol.tilegrid.createXYZ({ extent: [0, 3750000, 1000000, 4700000], tileSize: 256, minZoom: 11, maxZoom: 11 })),
      loader: async (extent, res, proj, success, failure) => {
        try {
          const feats = (await CS.services.parcelsInBbox(extent)).filter(f => f.geometry).map(f => {
            const feature = new ol.Feature({ geometry: new ol.geom.Polygon(f.geometry.rings), KAEK: f.attributes.KAEK });
            feature.setId(f.attributes.KAEK + '|' + f.geometry.rings[0][0].join(','));
            return feature;
          });
          cadSource.addFeatures(feats);
          success(feats);
        } catch (e) { cadSource.removeLoadedExtent(extent); failure(); }
      }
    });
    cadastre.setSource(cadSource);

    M.layers = {
      cadastre: { title: 'Γεωτεμάχια Κτηματολογίου', layer: cadastre, on: true },
      lines: { title: 'Ρυμοτομικές και οικοδομικές γραμμές', layer: teeImage('11,12,13'), on: true },
      blocks: { title: 'Οικοδομικά τετράγωνα', layer: teeImage('6'), on: false },
      uses: { title: 'Χρήσεις γης', layer: teeImage('26,21'), on: false },
      sd: { title: 'Συντελεστής δόμησης', layer: teeImage('20'), on: false },
      settlements: { title: 'Όρια οικισμών / εκτός σχεδίου', layer: teeImage('3,9'), on: false }
    };

    const forestStyle = feature => {
      const [color] = CS.config.forestCodes[feature.get('code')] || ['#888888'];
      return new ol.style.Style({
        stroke: stroke(feature.get('reforest') ? '#d40000' : color, feature.get('reforest') ? 2 : 1.2),
        fill: fill(color + '55'),
        text: text(feature.get('code') + (feature.get('reforest') ? ' ΑΝ' : ''), '#111')
      });
    };
    for (const src of CS.config.forest) {
      const source = new ol.source.Vector({
        strategy: ol.loadingstrategy.bbox,
        loader: async (extent, res, proj, success, failure) => {
          try {
            const data = await CS.services.forest(src.key, extent, 0.5);
            const feats = data.features.map(f => new ol.Feature({ geometry: new ol.geom.Polygon(f.rings), code: f.code, reforest: f.reforest }));
            // Ένα πολύγωνο μπορεί να έρθει από δύο γειτονικά πλαίσια, γι' αυτό μπαίνει μοναδικό αναγνωριστικό.
            feats.forEach((f, i) => f.setId(data.features[i].code + '|' + data.features[i].rings[0][0].join(',') + '|' + data.features[i].rings[0].length));
            source.addFeatures(feats);
            success(feats);
          } catch (e) { source.removeLoadedExtent(extent); failure(); }
        }
      });
      M.layers['forest-' + src.key] = {
        title: src.title, on: false,
        layer: new ol.layer.Vector({ source, style: forestStyle, zIndex: 4, maxResolution: 5, declutter: true })
      };
    }

    const overlay = M.overlayGroup = new ol.layer.Group({ zIndex: 3 });

    // Διανυσματικά της επιλεγμένης περιοχής.
    const ctx = [
      vector('blocks', f => new ol.style.Style({ stroke: stroke('#7d7d7d', 1), text: f.get('label') ? text('ΟΤ ' + f.get('label')) : undefined }), 20),
      vector('og', new ol.style.Style({ stroke: stroke(CS.geo.LINE_COLORS.og, 2.5) }), 22),
      vector('otherLines', new ol.style.Style({ stroke: stroke('#8e44ad', 1.5, [2, 4]) }), 21),
      vector('rg', feature => new ol.style.Style({ stroke: stroke(feature.get('same') ? CS.geo.LINE_COLORS.og : CS.geo.LINE_COLORS.rg, 2.5) }), 23),
      vector('parcel', f => f.getGeometry().getType() === 'Point'
        ? new ol.style.Style({ text: text(f.get('label'), '#000') })
        : new ol.style.Style({ stroke: stroke('#ff8c00', 3), fill: fill('rgba(255,170,0,0.18)') }), 30),
      vector('route', f => f.getGeometry().getType() === 'Point'
        ? new ol.style.Style({ image: new ol.style.Circle({ radius: 7, fill: fill('#157a4a'), stroke: stroke('#fff', 2) }), text: new ol.style.Text({ text: 'Αφετηρία', offsetY: -16, font: 'bold 12px sans-serif', fill: fill('#0c4a2c'), stroke: stroke('#fff', 3) }) })
        : new ol.style.Style({ stroke: stroke('rgba(20,100,220,0.85)', 5) }), 31),
      vector('marker', new ol.style.Style({ image: new ol.style.Circle({ radius: 8, fill: fill('#d40000'), stroke: stroke('#fff', 3) }) }), 33),
      vector('points', f => new ol.style.Style({
        zIndex: f.get('selected') ? 1 : 0,
        image: f.get('selected')
          ? new ol.style.Circle({ radius: 8, fill: fill('#ff8c00'), stroke: stroke('#000', 2) })
          : new ol.style.Circle({ radius: 5, fill: fill('#7b1fa2'), stroke: stroke('#fff', 1.5) }),
        text: new ol.style.Text({ text: f.get('label'), offsetY: -11, font: '11px sans-serif', fill: fill('#3d0a52'), stroke: stroke('#fff', 3) })
      }), 34),
      vector('current', new ol.style.Style({ image: new ol.style.Circle({ radius: 10, stroke: stroke('#ff8c00', 3) }) }), 35),
      vector('lines', new ol.style.Style({ stroke: stroke('#7b1fa2', 2, [6, 5]) }), 33),
      vector('snap', f => new ol.style.Style({
        image: new ol.style.RegularShape({ points: 4, radius: 15, angle: Math.PI / 4, stroke: stroke('#00a3c4', 3) }),
        text: new ol.style.Text({ text: f.get('label'), offsetY: -22, font: 'bold 13px sans-serif', fill: fill('#00586b'), stroke: stroke('#fff', 4) })
      }), 36),
      vector('draw', new ol.style.Style({ stroke: stroke('#ff8c00', 2, [4, 4]), fill: fill('rgba(255,170,0,0.1)') }), 32)
    ];

    const map = M.map = new ol.Map({
      target,
      moveTolerance: 6,
      layers: [base, overlay, ...Object.values(M.layers).map(l => l.layer), ...ctx],
      view: new ol.View({ projection: 'EPSG:2100', center: [420000, 4300000], zoom: 3, constrainResolution: false, minResolution: 0.002 }),
      controls: ol.control.defaults.defaults({ rotate: false }).extend([
        new ol.control.ScaleLine(),
        new ol.control.MousePosition({ projection: 'EPSG:2100', coordinateFormat: c => 'ΕΓΣΑ87  Χ ' + c[0].toFixed(2) + '  Υ ' + c[1].toFixed(2), className: 'ol-mouse', placeholder: ' ' })
      ])
    });
    map.getView().fit([100000, 3850000, 860000, 4620000]);

    // Επιλογή οικοπέδου με κλικ: το γεωτεμάχιο κάτω από τον δείκτη τονίζεται.
    const hoverSource = new ol.source.Vector();
    map.addLayer(new ol.layer.Vector({
      source: hoverSource, zIndex: 29,
      style: f => new ol.style.Style({
        stroke: stroke('#0a66c2', 3), fill: fill('rgba(10,102,194,0.18)'),
        text: new ol.style.Text({ text: 'ΚΑΕΚ ' + f.get('KAEK'), font: 'bold 13px sans-serif', fill: fill('#06427e'), stroke: stroke('#fff', 4), overflow: true })
      })
    }));
    let hovered = null;
    const setHover = feature => {
      if (feature === hovered) return;
      hovered = feature;
      hoverSource.clear();
      if (feature) hoverSource.addFeature(new ol.Feature({ geometry: feature.getGeometry(), KAEK: feature.get('KAEK') }));
      map.getTargetElement().classList.toggle('over-parcel', !!feature);
    };
    const idle = () => M.selecting && !blockers.size && !pointEdit && !draw && !clickKey && Date.now() > quietUntil;
    map.on('pointermove', e => {
      if (e.dragging) return;
      setHover(idle() ? map.forEachFeatureAtPixel(e.pixel, f => f, { layerFilter: l => l === cadastre }) || null : null);
    });
    map.getViewport().addEventListener('pointerleave', () => setHover(null));
    map.on('singleclick', e => {
      if (!idle() || !M.onSelect) return;
      if (map.getView().getResolution() > cadastre.getMaxResolution()) return CS.status('Κάνε ζουμ για να φανούν τα γεωτεμάχια και μετά κλικ.');
      setHover(null);
      M.onSelect(e.coordinate);
    });

    const saved = store.get('layerState', {});
    for (const [key, l] of Object.entries(M.layers)) l.layer.setVisible(saved[key] ?? l.on);
    M.setBasemap(store.get('basemap', 'esri-street'));
    M.base.setOpacity(store.get('opacity', 100) / 100);
    M.refreshOverlays();
    return map;
  };

  M.setBasemap = function (id) {
    const def = M.basemapDef(id);
    M.baseId = def.id;
    store.set('basemap', def.id);
    try { M.base.setSource(M.makeSource(def)); }
    catch (e) { CS.status('Αποτυχία υποβάθρου: ' + e.message, true); }
  };

  M.setLayerVisible = function (key, on) {
    M.layers[key].layer.setVisible(on);
    const saved = store.get('layerState', {});
    saved[key] = on;
    store.set('layerState', saved);
  };

  M.refreshOverlays = function () {
    const list = M.custom().filter(l => l.overlay && l.visible !== false);
    M.overlayGroup.setLayers(new ol.Collection(list.map(M.makeTileLayer)));
  };

  const lineFeatures = list => list.filter(f => f.geometry?.paths).map(f => new ol.Feature({ geometry: new ol.geom.MultiLineString(f.geometry.paths), same: CS.geo.isCoincident(f) }));

  M.showContext = function (ctx) {
    for (const key of ['rg', 'og', 'otherLines']) { sources[key].clear(); sources[key].addFeatures(lineFeatures(ctx[key] || [])); }
    sources.blocks.clear();
    sources.blocks.addFeatures((ctx.blocks || []).filter(f => f.geometry?.rings).map(f => new ol.Feature({ geometry: new ol.geom.Polygon(f.geometry.rings), label: f.attributes.OT_NUM })));
  };

  M.showParcel = function (rings, fit = true) {
    sources.parcel.clear();
    sources.draw.clear();
    const geometry = new ol.geom.Polygon(rings);
    sources.parcel.addFeature(new ol.Feature(geometry));
    const n = rings[0].length - 1;
    if (n <= 60) rings[0].slice(0, n).forEach((p, i) => sources.parcel.addFeature(new ol.Feature({ geometry: new ol.geom.Point(p), label: CS.geo.vertexName(i, n) })));
    // Μετά από κλικ η προβολή μένει όπως είναι, εκτός αν το οικόπεδο βγαίνει εκτός οθόνης.
    const visible = ol.extent.containsExtent(M.map.getView().calculateExtent(M.map.getSize()), geometry.getExtent());
    if (fit || !visible) M.map.getView().fit(geometry.getExtent(), { padding: [90, 90, 90, 90 + M.leftInset()], minResolution: fit ? 0.15 : M.map.getView().getResolution() });
  };

  M.clearContext = function () {
    for (const key of ['rg', 'og', 'otherLines', 'blocks', 'parcel', 'marker']) sources[key].clear();
  };

  M.showRoute = function (start, coords) {
    sources.route.clear();
    if (coords) sources.route.addFeature(new ol.Feature(new ol.geom.LineString(coords)));
    if (start) sources.route.addFeature(new ol.Feature(new ol.geom.Point(start)));
  };

  // Σημεία από αρχείο (ΕΓΣΑ87). Πάνω από 300, χωρίς ετικέτες.
  M.showPoints = function (points, fit) {
    sources.points.clear();
    sources.lines.clear();
    sources.current.clear();
    if (!points.length) return;
    sources.points.addFeatures(points.map(p => {
      const feature = new ol.Feature({ geometry: new ol.geom.Point([p.x, p.y]), label: points.length <= 300 ? p.name : '' });
      feature.setId(p.id);
      return feature;
    }));
    if (fit) M.map.getView().fit(sources.points.getExtent(), { padding: [60, 60, 60, 60 + M.leftInset()], minResolution: 0.1, maxZoom: 15 });
  };

  M.markPoints = function (ids) {
    sources.points.forEachFeature(f => {
      const on = ids.has(f.getId());
      if (!!f.get('selected') !== on) f.set('selected', on);
    });
  };

  // Η γραμμή που σχεδιάζεται από σημεία, πριν ολοκληρωθεί.
  M.showDraft = function (coords) {
    sources.lines.clear();
    if (coords?.length > 1) sources.lines.addFeature(new ol.Feature(new ol.geom.LineString(coords)));
  };

  M.highlightPoint = function (point) {
    sources.current.clear();
    if (point) sources.current.addFeature(new ol.Feature(new ol.geom.Point([point.x, point.y])));
  };

  // Επεξεργασία σημείων: σύρσιμο, προσθήκη με κλικ, έλξη σε κορυφές. null = τέλος.
  M.editPoints = function (options) {
    pointInteractions.forEach(i => M.map.removeInteraction(i));
    pointInteractions = [];
    pointClick.forEach(key => ol.Observable.unByKey(key));
    pointClick = [];
    M.map.getTargetElement().classList.remove('over-point');
    sources.snap.clear();
    // Στην επεξεργασία σημείων το διπλό κλικ δεν κάνει ζουμ, ώστε να μη χάνονται γρήγορα κλικ.
    M.map.getInteractions().forEach(i => { if (i instanceof ol.interaction.DoubleClickZoom) i.setActive(!options); });
    pointEdit = options;
    if (!options) return;
    const use = interaction => { M.map.addInteraction(interaction); pointInteractions.push(interaction); return interaction; };

    if (options.add) use(new ol.interaction.Draw({ type: 'Point' })).on('drawend', e => options.onAdd(e.feature.getGeometry().getCoordinates()));

    // Σύρσιμο μόνο όταν έχει ενεργοποιηθεί το κουμπί «Μετακίνηση».
    if (options.move) {
      const modify = use(new ol.interaction.Modify({ source: sources.points, pixelTolerance: 20 }));
      const before = new Map();
      modify.on('modifystart', e => e.features.forEach(f => before.set(f.getId(), f.getGeometry().getCoordinates().join())));
      modify.on('modifyend', e => {
        const moved = e.features.getArray().filter(f => before.get(f.getId()) !== f.getGeometry().getCoordinates().join());
        before.clear();
        // Μετά το τέλος του συμβάντος, γιατί η ενημέρωση ξαναφτιάχνει τα σημεία.
        if (moved.length) setTimeout(() => options.onMove(moved[0].getId(), moved[0].getGeometry().getCoordinates()), 0);
      });
    }

    // Η έλξη προστίθεται τελευταία, για να διορθώνει τη θέση πριν τη δουν τα προηγούμενα.
    if (options.snap) {
      use(new ol.interaction.Snap({ source: M.layers.cadastre.layer.getSource() }));
      use(new ol.interaction.Snap({ source: sources.parcel }));
    }

    // Shift + σύρσιμο: επιλογή όλων των σημείων μέσα στο πλαίσιο.
    const box = use(new ol.interaction.DragBox({ condition: ol.events.condition.shiftKeyOnly }));
    box.on('boxend', () => options.onBox(sources.points.getFeaturesInExtent(box.getGeometry().getExtent()).map(f => f.getId())));

    // Snap: το πλησιέστερο σημείο σε ακτίνα 20 pixel σημειώνεται με τετράγωνο, και το κλικ επιλέγει αυτό.
    const near = pixel => {
      const feature = sources.points.getClosestFeatureToCoordinate(M.map.getCoordinateFromPixel(pixel));
      if (!feature) return null;
      const at = M.map.getPixelFromCoordinate(feature.getGeometry().getCoordinates());
      return Math.hypot(at[0] - pixel[0], at[1] - pixel[1]) <= 20 ? feature : null;
    };
    const showSnap = feature => {
      sources.snap.clear();
      if (feature) sources.snap.addFeature(new ol.Feature({ geometry: feature.getGeometry().clone(), label: feature.get('label') }));
      M.map.getTargetElement().classList.toggle('over-point', !!feature);
    };
    pointClick = [
      // «click» και όχι «singleclick»: εκτελείται αμέσως, χωρίς αναμονή για πιθανό διπλό κλικ.
      M.map.on('click', e => {
        if (options.add || e.originalEvent.shiftKey) return;
        const feature = near(e.pixel);
        if (feature) options.onPick(feature.getId());
      }),
      M.map.on('pointermove', e => showSnap(e.dragging || options.add ? null : near(e.pixel)))
    ];
  };

  M.doubleClickZoom = on => M.map.getInteractions().forEach(i => { if (i instanceof ol.interaction.DoubleClickZoom) i.setActive(on); });

  // Πλάτος που κρύβει το αναδυόμενο παράθυρο αριστερά.
  M.leftInset = () => 0;

  // Εστίαση σε αποτέλεσμα αναζήτησης διεύθυνσης.
  M.showAddress = function (point, bbox) {
    sources.marker.clear();
    sources.marker.addFeature(new ol.Feature(new ol.geom.Point(point)));
    M.map.getView().fit(bbox, { padding: [40, 40, 40, 40 + M.leftInset()], minResolution: 0.35 });
  };

  // Επόμενο κλικ στον χάρτη.
  let clickKey = null;
  M.pickPoint = function (callback) {
    M.stopInteractions();
    M.map.getTargetElement().classList.add('picking');
    clickKey = M.map.once('singleclick', e => { M.stopInteractions(); callback(e.coordinate); });
  };

  let draw = null;
  const blockers = new Set(); // εργαλεία που απενεργοποιούν προσωρινά την επιλογή οικοπέδου
  M.blockSelect = (key, on) => on ? blockers.add(key) : blockers.delete(key);
  let pointEdit = null, pointClick = [], pointInteractions = [];
  let quietUntil = 0; // το κλικ που κλείνει ένα πολύγωνο δεν πρέπει να επιλέξει οικόπεδο
  M.selecting = true;
  M.onSelect = null;
  M.drawPolygon = function (callback) {
    M.stopInteractions();
    sources.draw.clear();
    draw = new ol.interaction.Draw({ source: sources.draw, type: 'Polygon' });
    draw.on('drawend', e => {
      const rings = e.feature.getGeometry().getCoordinates();
      setTimeout(() => { M.stopInteractions(); callback(rings); }, 250);
    });
    M.map.addInteraction(draw);
  };

  M.stopInteractions = function () {
    if (draw) { M.map.removeInteraction(draw); draw = null; quietUntil = Date.now() + 700; }
    if (clickKey) { ol.Observable.unByKey(clickKey); clickKey = null; }
    M.map.getTargetElement().classList.remove('picking');
  };

  // Εικόνα υποβάθρου σε ακριβές πλαίσιο ΕΓΣΑ87, για τις σελίδες Α4.
  M.renderImage = function (extent, widthPx, heightPx, def) {
    return new Promise((resolve, reject) => {
      if (def.type === 'none') return resolve(null);
      if (def.cors === false) return reject(new Error('Το υπόβαθρο «' + def.name + '» δεν επιτρέπει εξαγωγή εικόνας. Διάλεξε άλλο.'));
      const host = document.createElement('div');
      host.style.width = widthPx + 'px';
      host.style.height = heightPx + 'px';
      document.getElementById('render-host').appendChild(host);
      const layers = [M.makeTileLayer(def), ...M.custom().filter(l => l.overlay && l.visible !== false && l.cors !== false).map(M.makeTileLayer)];
      const map = new ol.Map({
        target: host, layers, controls: [], interactions: [], pixelRatio: 1,
        view: new ol.View({ projection: 'EPSG:2100', center: [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2], resolution: (extent[2] - extent[0]) / widthPx })
      });
      let failedTiles = 0;
      layers.forEach(l => l.getSource()?.on('tileloaderror', () => failedTiles++));
      const cleanup = () => { clearInterval(timer); map.setTarget(null); host.remove(); };
      let waited = 0;
      const timer = setInterval(() => {
        if (!document.hidden && ++waited >= 60) { cleanup(); reject(new Error('Το υπόβαθρο άργησε να φορτώσει.')); }
      }, 1000);
      map.once('rendercomplete', () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = widthPx;
          canvas.height = heightPx;
          const g = canvas.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, widthPx, heightPx);
          host.querySelectorAll('.ol-layer canvas, canvas.ol-layer').forEach(c => {
            if (!c.width) return;
            g.globalAlpha = Number(c.parentNode.style.opacity || 1);
            const m = c.style.transform.match(/^matrix\(([^)]*)\)$/);
            g.setTransform(...(m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0]));
            g.drawImage(c, 0, 0);
          });
          const url = canvas.toDataURL('image/jpeg', 0.92);
          cleanup();
          resolve({ url, failedTiles });
        } catch (e) { cleanup(); reject(e); }
      });
    });
  };
})();
