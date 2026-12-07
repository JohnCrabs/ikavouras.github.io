// Οδοιπορική: εύρεση διεύθυνσης (Nominatim) και δρομολόγηση (OSRM της FOSSGIS).
(function () {
  const R = CS.route = {};

  async function getJson(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  R.geocode = async function (text) {
    const q = new URLSearchParams({ q: text, format: 'jsonv2', limit: '5', countrycodes: 'gr', 'accept-language': 'el' });
    const list = await getJson(CS.config.geocoder + '?' + q);
    const to2100 = (lon, lat) => proj4('EPSG:4326', 'EPSG:2100', [Number(lon), Number(lat)]);
    return list.map(r => {
      const [south, north, west, east] = r.boundingbox;
      return {
        name: r.display_name,
        short: r.display_name.split(', ').slice(0, 4).join(', '),
        point: to2100(r.lon, r.lat),
        bbox: [...to2100(west, south), ...to2100(east, north)]
      };
    });
  };

  const SIDE = {
    left: 'αριστερά', right: 'δεξιά', 'slight left': 'ελαφρώς αριστερά', 'slight right': 'ελαφρώς δεξιά',
    'sharp left': 'απότομα αριστερά', 'sharp right': 'απότομα δεξιά', straight: 'ευθεία', uturn: 'αναστροφή'
  };

  function instruction(step) {
    const m = step.maneuver;
    const name = step.name || step.ref || '';
    const into = name ? ' στην ' + name : '';
    const side = SIDE[m.modifier] || '';
    switch (m.type) {
      case 'depart': return 'Εκκίνηση' + (name ? ' από ' + name : '');
      case 'arrive': return 'Άφιξη στο ακίνητο' + (side && side !== 'ευθεία' ? ' (' + side + ')' : '');
      case 'roundabout': case 'rotary': return 'Στον κυκλικό κόμβο, έξοδος ' + (m.exit || 1) + (name ? ' προς ' + name : '');
      case 'merge': return 'Συγχώνευση' + into;
      case 'on ramp': return 'Είσοδος σε κόμβο ' + side + into;
      case 'off ramp': return 'Έξοδος ' + side + into;
      case 'fork': return 'Στη διακλάδωση ' + side + into;
      default:
        if (m.modifier === 'uturn') return 'Αναστροφή' + into;
        if (!side || side === 'ευθεία') return 'Συνέχισε ευθεία' + into;
        return 'Στρίψε ' + side + into;
    }
  }

  R.find = async function (start, end, profile) {
    const ll = p => proj4('EPSG:2100', 'EPSG:4326', p).map(v => v.toFixed(6)).join(',');
    const url = CS.config.routing[profile] + ll(start) + ';' + ll(end) + '?overview=full&geometries=geojson&steps=true';
    const data = await getJson(url);
    const route = data.routes?.[0];
    if (!route) throw new Error('Δεν βρέθηκε διαδρομή.');
    const steps = route.legs[0].steps.map(s => ({ text: instruction(s), distance: s.distance }));
    // Συγχώνευση διαδοχικών ίδιων οδηγιών.
    const merged = [];
    for (const s of steps) {
      const last = merged[merged.length - 1];
      if (last && s.text.startsWith('Συνέχισε') && last.text.endsWith(s.text.replace('Συνέχισε ευθεία', ''))) last.distance += s.distance;
      else merged.push(s);
    }
    return {
      coords: route.geometry.coordinates.map(c => proj4('EPSG:4326', 'EPSG:2100', c)),
      distance: route.distance, duration: route.duration, steps: merged
    };
  };

  R.distanceText = m => m >= 1000 ? (m / 1000).toFixed(1) + ' χλμ.' : Math.round(m) + ' μ.';
  R.summary = r => R.distanceText(r.distance) + ', περίπου ' + Math.max(1, Math.round(r.duration / 60)) + ' λεπτά';
})();
