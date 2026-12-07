// Επιλογή ισχυόντων όρων δόμησης και σύνθεση του πίνακα.
(function () {
  const T = CS.terms = {};
  const fmt = (v, d) => CS.geo.fmt(v, d);
  const MIN_COVERAGE = 0.1; // όπως ο χάρτης του Κτηματολογίου: κάτω από 10% αγνοείται

  const has = v => v !== null && v !== undefined && v !== '';
  const dateKey = s => {
    const m = /^(\d{2})-(\d{2})-(\d{4})/.exec(s || '');
    return m ? m[3] + m[2] + m[1] : '00000000';
  };

  const plotValue = r => [has(r.ELAX_EMBADO_M2) ? fmt(r.ELAX_EMBADO_M2) + ' τ.μ.' : null, has(r.ELAX_PROSOP_M) ? fmt(r.ELAX_PROSOP_M) + ' μ.' : null].filter(Boolean).join(' / ');
  const isDeviation = r => /ΠΑΡΕΚΚΛΙΣ/i.test(r.OROS_TYPE || '');

  // Κάθε κατηγορία: από ποιο επίπεδο, ποιες εγγραφές έχουν τιμή, πώς περιγράφονται.
  T.categories = [
    { key: 'rule', title: 'Αρτιότητα κατά κανόνα', zone: 'plot', filter: r => !isDeviation(r) && (has(r.ELAX_EMBADO_M2) || has(r.ELAX_PROSOP_M)), value: plotValue },
    { key: 'deviation', title: 'Αρτιότητα κατά παρέκκλιση', zone: 'plot', filter: r => isDeviation(r) && (has(r.ELAX_EMBADO_M2) || has(r.ELAX_PROSOP_M)), value: plotValue },
    { key: 'sd', title: 'Συντελεστής δόμησης', zone: 'sd', filter: r => has(r.SD_TIMH), value: r => fmt(r.SD_TIMH) },
    { key: 'coverage', title: 'Ποσοστό κάλυψης', zone: 'coverage', filter: r => has(r.SYNT_KALYPSIS), value: r => fmt(r.SYNT_KALYPSIS) + ' %' },
    { key: 'height', title: 'Μέγιστο ύψος', zone: 'height', filter: r => has(r.MAX_HEIGHT_M), value: r => fmt(r.MAX_HEIGHT_M) + ' μ.' },
    { key: 'floors', title: 'Αριθμός ορόφων', zone: 'height', filter: r => has(r.NUM_OROFON), value: r => String(r.NUM_OROFON) },
    { key: 'system', title: 'Οικοδομικό σύστημα', zone: 'system', filter: r => has(r.OIK_SYSTHMA), value: r => r.OIK_SYSTHMA },
    { key: 'use', title: 'Χρήση γης', zone: ['useGps', 'useErs'], filter: r => has(r.GEN_XRHSH_GPS) || has(r.GEN_XRHSH), value: r => r.GEN_XRHSH_GPS || r.GEN_XRHSH }
  ];

  // Υποψήφιες εγγραφές ανά κατηγορία, η πιο πρόσφατη πρώτη.
  T.candidates = function (zones) {
    const out = {};
    for (const c of T.categories) {
      const list = [].concat(c.zone).flatMap(z => zones[z] || []).filter(c.filter);
      const seen = new Set();
      out[c.key] = list
        .sort((a, b) => (b.coverage >= MIN_COVERAGE) - (a.coverage >= MIN_COVERAGE) || dateKey(b.PUBL_DATE).localeCompare(dateKey(a.PUBL_DATE)) || b.coverage - a.coverage)
        .filter(r => {
          const id = c.value(r) + '|' + r.FEK + '|' + (r.SYNTHIKI_TXT || '');
          return seen.has(id) ? false : seen.add(id);
        });
    }
    return out;
  };

  T.defaultPicks = candidates => Object.fromEntries(T.categories.map(c => [c.key, candidates[c.key][0]?.coverage >= MIN_COVERAGE ? 0 : -1]));

  T.picked = (state, key) => state.picks[key] >= 0 ? state.candidates[key][state.picks[key]] : null;

  T.warnings = function (state) {
    const out = [];
    for (const c of T.categories) {
      const chosen = T.picked(state, c.key);
      if (!chosen) continue;
      const rivals = state.candidates[c.key].filter(r => r !== chosen && r.coverage >= MIN_COVERAGE && r.PUBL_DATE === chosen.PUBL_DATE && c.value(r) !== c.value(chosen));
      if (rivals.length) out.push(c.title + ': υπάρχουν και άλλες τιμές με την ίδια ημερομηνία (' + rivals.map(c.value).join(', ') + ').');
      if (chosen.coverage < 0.9) out.push(c.title + ': η επιλεγμένη ζώνη καλύπτει περίπου ' + Math.round(chosen.coverage * 100) + '% του οικοπέδου.');
    }
    if (T.picked(state, 'sd')?.SD_KLIMAKOTOS === 'ΝΑΙ') out.push('Ο συντελεστής δόμησης είναι κλιμακωτός. Η «Δόμηση» του πίνακα υπολογίζεται απλά (εμβαδόν × Σ.Δ.) και πρέπει να ελεγχθεί.');
    if ((state.zones.outsidePlan || []).some(r => r.coverage >= MIN_COVERAGE)) out.push('Το ακίνητο είναι σε περιοχή εκτός σχεδίου. Οι γενικοί όροι εκτός σχεδίου μπορεί να μη δίνονται από τις υπηρεσίες.');
    if ((state.zones.settlement || []).some(r => r.coverage >= MIN_COVERAGE)) out.push('Το ακίνητο είναι εντός καθορισμένου ορίου οικισμού.');
    if (!T.picked(state, 'height') && !/\d/.test(state.edits['height.a'] || '')) out.push('Δεν δόθηκε μέγιστο ύψος. Συμπλήρωσέ το στον πίνακα για να υπολογιστούν τα δ και Δ.');
    if (state.zones.failed.length) out.push('Μερικά ερωτήματα προς το ΤΕΕ απέτυχαν. Ο πίνακας μπορεί να είναι ελλιπής, δοκίμασε ξανά.');
    return out;
  };

  // Οι γραμμές του πίνακα. edits: { "κλειδί.στήλη": κείμενο }.
  T.rows = function (state) {
    const { edits, formulas } = state;
    const area = state.area;
    const front = CS.geo.edges(state.rings[0]).filter((e, i) => state.front[i]).reduce((s, e) => s + e.length, 0);

    // Αριθμός από διορθωμένο κελί, αλλιώς από την επιλεγμένη εγγραφή.
    const num = (key, fallback) => {
      const edited = edits[key + '.a'];
      if (edited !== undefined) {
        const m = edited.replace(',', '.').match(/\d+(\.\d+)?/);
        return m ? Number(m[0]) : null;
      }
      return has(fallback) ? Number(fallback) : null;
    };
    const rule = T.picked(state, 'rule'), dev = T.picked(state, 'deviation');
    const sdRec = T.picked(state, 'sd'), covRec = T.picked(state, 'coverage');
    const sd = num('sd', sdRec?.SD_TIMH);
    const cov = num('coverage', covRec?.SYNT_KALYPSIS);
    const height = num('height', T.picked(state, 'height')?.MAX_HEIGHT_M);
    const floors = T.picked(state, 'floors')?.NUM_OROFON;

    let covArea = cov !== null ? area * cov / 100 : null;
    if (covArea !== null && has(covRec?.MAX_EMBADO_M2)) covArea = Math.min(covArea, covRec.MAX_EMBADO_M2);

    const existing = (key, rec) => {
      const base = fmt(area) + ' τ.μ. / ' + (front > 0 ? fmt(front) + ' μ.' : '- μ.');
      const edited = edits[key + '.a'];
      let minArea = rec?.ELAX_EMBADO_M2, minFront = rec?.ELAX_PROSOP_M;
      if (edited !== undefined) {
        const n = (edited.replace(/,/g, '.').match(/\d+(\.\d+)?/g) || []).map(Number);
        [minArea, minFront] = [n[0], n[1]];
      }
      if (!has(minArea) && !has(minFront)) return base;
      if (has(minArea) && area < minArea) return base + ' (μη άρτιο)';
      if (has(minFront) && front <= 0) return base + ' (έλεγχος προσώπου)';
      return base + (has(minFront) && front < minFront ? ' (μη άρτιο)' : ' (άρτιο)');
    };

    const f = formulas;
    const dist = (a, b) => height === null ? '-' : a + '+' + b.toFixed(2) + 'Η = ' + fmt(a + b * height) + ' μ.';

    const laws = [...new Set(['rule', 'deviation', 'sd', 'coverage', 'height', 'floors', 'system', 'use']
      .map(k => T.picked(state, k)?.FEK).filter(Boolean))].map(f => 'ΦΕΚ ' + f).join(', ');

    const rows = [
      { key: 'area', label: 'Εμβαδόν οικοπέδου', a: '-', b: fmt(area) + ' τ.μ.' },
      { key: 'rule', label: 'Αρτιότητα κατά κανόνα', a: rule ? plotValue(rule) : '-', b: existing('rule', rule) },
      { key: 'deviation', label: 'Αρτιότητα κατά παρέκκλιση', a: dev ? plotValue(dev) : '-', b: existing('deviation', dev) },
      { key: 'sd', label: 'Συντελεστής δόμησης (Σ.Δ.)', a: fmt(sd), b: '-' },
      { key: 'build', label: 'Δόμηση', a: sd !== null ? fmt(area * sd) + ' τ.μ.' : '-', b: '- τ.μ.' },
      { key: 'coverage', label: 'Ποσοστό κάλυψης', a: cov !== null ? fmt(cov) + ' %' : '-', b: '- %' },
      { key: 'covArea', label: 'Κάλυψη', a: covArea !== null ? fmt(covArea) + ' τ.μ.' : '-', b: '- τ.μ.' },
      { key: 'height', label: 'Μέγιστο ύψος', a: height !== null ? fmt(height) + ' μ.' : '-', b: '-' },
      { key: 'floors', label: 'Αριθμός ορόφων', a: has(floors) ? String(floors) : '-', b: '-' },
      { key: 'side', label: 'Πλάγια απόσταση (δ)', a: height === null ? '-' : 'δ = ' + dist(f.da, f.db), b: '' },
      { key: 'rear', label: 'Οπίσθια απόσταση (Δ)', a: height === null ? '-' : 'Δ = ' + dist(f.Da, f.Db), b: '' },
      { key: 'laws', label: 'Νομοθεσία', a: laws || '-', merged: true }
    ];
    for (const r of rows) {
      for (const col of ['a', 'b']) {
        const k = r.key + '.' + col;
        if (edits[k] !== undefined) { r[col] = edits[k]; (r.edited = r.edited || {})[col] = true; }
      }
    }
    return rows;
  };

  T.header = ['Όροι δόμησης', 'Ισχύοντες', 'Υφιστάμενα'];
})();
