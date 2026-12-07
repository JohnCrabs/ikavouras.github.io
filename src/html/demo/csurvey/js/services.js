// Ερωτήματα στις υπηρεσίες ArcGIS REST του Κτηματολογίου και του ΤΕΕ.
(function () {
  const services = CS.services = {};
  const cfg = CS.config;

  async function post(url, params) {
    const body = new URLSearchParams({ f: 'json', ...params });
    const res = await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message || 'Σφάλμα υπηρεσίας');
    return data;
  }

  const polygonParam = rings => JSON.stringify({ rings, spatialReference: { wkid: 2100 } });
  const envelopeParam = b => b.join(',');

  function query(layerUrl, { rings, point, bbox, where, outFields = '*', geometry = true, offset, resultOffset }) {
    const p = { outFields, returnGeometry: geometry, outSR: 2100 };
    if (where) p.where = where;
    if (rings) { p.geometry = polygonParam(rings); p.geometryType = 'esriGeometryPolygon'; }
    if (point) { p.geometry = point.join(','); p.geometryType = 'esriGeometryPoint'; }
    if (bbox) { p.geometry = envelopeParam(bbox); p.geometryType = 'esriGeometryEnvelope'; }
    if (p.geometry) { p.inSR = 2100; p.spatialRel = 'esriSpatialRelIntersects'; }
    if (offset) p.maxAllowableOffset = offset;
    if (resultOffset) p.resultOffset = resultOffset;
    return post(layerUrl + '/query', p);
  }
  services.query = query;

  const toParcel = (f, source) => {
    const rings = (f.geometry?.rings || []).map(CS.geo.cleanRing).filter(Boolean);
    rings.sort((a, b) => Math.abs(CS.geo.signedArea(b)) - Math.abs(CS.geo.signedArea(a)));
    return rings.length ? { rings, attributes: f.attributes, source } : null;
  };

  async function findParcel(args) {
    let failure = null;
    for (const src of cfg.cadastre) {
      try {
        const data = await query(src.url, args);
        const parcel = data.features?.length ? toParcel(data.features[0], src.title) : null;
        if (parcel) return parcel;
      } catch (e) { failure = e; }
    }
    if (failure) throw failure;
    return null;
  }

  services.parcelAtPoint = point => findParcel({ point });

  services.parcelByKaek = function (kaek) {
    const clean = kaek.trim().toUpperCase().split('/')[0].replace(/[\s'"]/g, '');
    if (!clean) return Promise.resolve(null);
    return findParcel({ where: "KAEK='" + clean + "'" });
  };

  // Όλα τα στάδια του Κτηματολογίου. Για ίδιο ΚΑΕΚ κρατιέται το πιο προχωρημένο στάδιο.
  services.parcelsInBbox = async function (bbox) {
    const results = await Promise.allSettled(cfg.cadastre.map(src => query(src.url, { bbox, outFields: 'KAEK' })));
    if (results.every(r => r.status === 'rejected')) throw results[0].reason;
    const seen = new Set();
    return results.flatMap(r => {
      const features = (r.value?.features || []).filter(f => !seen.has(f.attributes.KAEK));
      features.forEach(f => seen.add(f.attributes.KAEK));
      return features;
    });
  };

  // Πολύγωνα δασικού χάρτη μέσα σε πλαίσιο. offset: απλοποίηση σε μέτρα.
  services.forest = async function (key, bbox, offset) {
    const src = cfg.forest.find(f => f.key === key);
    const out = { key, title: src.title, features: [], truncated: false };
    for (let page = 0; page < 4; page++) {
      const data = await query(src.url, { bbox, offset, resultOffset: page * 2000 });
      for (const f of data.features || []) {
        const a = f.attributes;
        if (!f.geometry?.rings) continue;
        out.features.push({
          rings: f.geometry.rings,
          code: String(a.KATHGORDX || a.KATHGOROLD || '').trim(),
          reforest: [a.KATHGORAL1, a.KATHGORAL2].some(v => String(v || '').trim() === 'ΑΝ')
        });
      }
      out.truncated = !!data.exceededTransferLimit;
      if (!out.truncated) break;
    }
    return out;
  };

  // «auto»: ο κυρωμένος, και αν δεν έχει στοιχεία στο πλαίσιο, ο αναρτημένος.
  services.forestFor = async function (choice, bbox, offset) {
    if (choice !== 'auto') return services.forest(choice, bbox, offset);
    const ratified = await services.forest('kyr', bbox, offset);
    return ratified.features.length ? ratified : services.forest('anart', bbox, offset);
  };

  // Οι γραμμικές οντότητες και τα πολύγωνα γύρω από το οικόπεδο (για χάρτη, διάγραμμα, DXF).
  const CONTEXT = {
    rg: 11, og: 12, otherLines: 13, blocks: 6, pedestrian: 8, common: 22, coast: 1, stream: 7, preserved: 2
  };

  services.context = async function (rings, radius) {
    const b = CS.geo.bbox(rings);
    const bbox = [b[0] - radius, b[1] - radius, b[2] + radius, b[3] + radius];
    const out = { bbox, failed: [] };
    const jobs = Object.entries(CONTEXT).map(async ([key, id]) => {
      try {
        const data = await query(cfg.tee.planning + '/' + id, { bbox });
        out[key] = data.features || [];
        if (data.exceededTransferLimit) out.truncated = true;
      } catch (e) { out[key] = []; out.failed.push(key); }
    });
    jobs.push((async () => {
      try {
        out.parcels = [];
        for (let page = 0; page < 5; page++) {
          const data = await query(cfg.cadastre[0].url, { bbox, outFields: 'KAEK', resultOffset: out.parcels.length });
          out.parcels.push(...(data.features || []));
          if (!data.exceededTransferLimit) break;
        }
      } catch (e) { out.parcels = []; out.failed.push('parcels'); }
    })());
    await Promise.all(jobs);
    return out;
  };

  // Ζώνες όρων δόμησης και λοιπές ζώνες που τέμνουν το οικόπεδο.
  const ZONES = {
    height: 16, plot: 17, coverage: 18, system: 19, sd: 20, useErs: 21, useGps: 26,
    settlement: 3, outsidePlan: 9, otherZones: 5, unit: 14, archZone: 23, expropriation: 24,
    block: 6, common: 22, pedestrian: 8
  };

  services.zones = async function (rings) {
    const samples = CS.geo.samplePoints(rings);
    const out = { failed: [] };
    await Promise.all(Object.entries(ZONES).map(async ([key, id]) => {
      try {
        const data = await query(cfg.tee.planning + '/' + id, { rings, offset: 0.2 });
        out[key] = (data.features || []).map(f => ({
          ...f.attributes,
          coverage: CS.geo.coverage(samples, f.geometry?.rings || [])
        }));
      } catch (e) { out[key] = []; out.failed.push(key); }
    }));
    return out;
  };

  services.extraInfo = async function (rings) {
    const b = CS.geo.bbox(rings);
    const groups = [];
    const failed = [];
    const tee = cfg.tee.extra.map(async svc => {
      try {
        const data = await post(svc.url + '/identify', {
          geometry: polygonParam(rings), geometryType: 'esriGeometryPolygon', sr: 2100, tolerance: 0,
          layers: 'all', returnGeometry: false,
          mapExtent: [b[0] - 50, b[1] - 50, b[2] + 50, b[3] + 50].join(','), imageDisplay: '800,800,96'
        });
        const items = (data.results || []).map(r => ({ layer: r.layerName, attributes: r.attributes }));
        groups.push({ title: svc.title, items });
      } catch (e) { failed.push(svc.title); }
    });
    const forest = cfg.forest.map(async svc => {
      try {
        const data = await query(svc.url, { rings, geometry: false });
        groups.push({ title: svc.title, items: (data.features || []).map(f => ({ layer: svc.title, attributes: f.attributes })) });
      } catch (e) { failed.push(svc.title); }
    });
    await Promise.all([...tee, ...forest]);
    return { groups, failed };
  };
})();
