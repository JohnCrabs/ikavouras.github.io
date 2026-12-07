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

  const sources = {};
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
      vector('og', new ol.style.Style({ stroke: stroke('#1f6fd1', 2, [7, 5]) }), 22),
      vector('otherLines', new ol.style.Style({ stroke: stroke('#8e44ad', 1.5, [2, 4]) }), 21),
      vector('rg', new ol.style.Style({ stroke: stroke('#e0262b', 2.5) }), 23),
      vector('parcel', f => f.getGeometry().getType() === 'Point'
        ? new ol.style.Style({ text: text(f.get('label'), '#000') })
        : new ol.style.Style({ stroke: stroke('#ff8c00', 3), fill: fill('rgba(255,170,0,0.18)') }), 30),
      vector('route', f => f.getGeometry().getType() === 'Point'
        ? new ol.style.Style({ image: new ol.style.Circle({ radius: 7, fill: fill('#157a4a'), stroke: stroke('#fff', 2) }), text: new ol.style.Text({ text: 'Αφετηρία', offsetY: -16, font: 'bold 12px sans-serif', fill: fill('#0c4a2c'), stroke: stroke('#fff', 3) }) })
        : new ol.style.Style({ stroke: stroke('rgba(20,100,220,0.85)', 5) }), 31),
      vector('marker', new ol.style.Style({ image: new ol.style.Circle({ radius: 8, fill: fill('#d40000'), stroke: stroke('#fff', 3) }) }), 33),
      vector('draw', new ol.style.Style({ stroke: stroke('#ff8c00', 2, [4, 4]), fill: fill('rgba(255,170,0,0.1)') }), 32)
    ];

    const map = M.map = new ol.Map({
      target,
      layers: [base, overlay, ...Object.values(M.layers).map(l => l.layer), ...ctx],
      view: new ol.View({ projection: 'EPSG:2100', center: [420000, 4300000], zoom: 3, constrainResolution: false, maxZoom: 16 }),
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
    const idle = () => M.selecting && !draw && !clickKey && Date.now() > quietUntil;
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

  const lineFeatures = list => list.filter(f => f.geometry?.paths).map(f => new ol.Feature(new ol.geom.MultiLineString(f.geometry.paths)));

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
