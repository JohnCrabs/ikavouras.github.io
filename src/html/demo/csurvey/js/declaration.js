// Σύνταξη δήλωσης μηχανικού / ιδιοκτήτη: πρότυπα, στοιχεία από το ακίνητο, δικά σου κείμενα.
//
// Η δομή στηρίζεται σε: Ν.651/1977 άρθρο 5, λίστα περιεχομένων τοπογραφικού εντός σχεδίου και
// υπόδειγμα δήλωσης εκτός σχεδίου (βλ. README). Οι διατυπώσεις πρέπει να ελέγχονται από τον μηχανικό.
//
// Αρχή: όσα απαιτούν αυτοψία δεν δηλώνονται ποτέ αυτόματα. Προσυμπληρώνονται μόνο όσα προκύπτουν από τα δεδομένα.
(function () {
  const N = CS.declaration = {};
  const geo = CS.geo;
  const store = CS.store;

  // ---------- Στοιχεία ακινήτου ----------
  function facts(context) {
    if (!context) return null;
    const { state, rows } = context;
    const ring = state.rings[0];
    const count = ring.length - 1;
    const names = [...Array(count).keys()].map(i => geo.vertexName(i, count));
    const covered = key => (state.zones[key] || []).filter(r => r.coverage >= 0.1);
    const row = key => rows.find(r => r.key === key) || {};
    const front = geo.edges(ring).filter((e, i) => state.front[i]).reduce((s, e) => s + e.length, 0);

    const fits = r => /\(άρτιο\)/.test(r.b || '');
    const unfit = r => /μη άρτιο/.test(r.b || '');
    const artiotita = fits(row('rule')) ? 'kanona' : fits(row('deviation')) ? 'parekklisi' : unfit(row('rule')) && unfit(row('deviation')) ? 'oxi' : '';
    const thesi = covered('outsidePlan').length ? 'ektos' : covered('settlement').length ? 'oikismos' : covered('block').length ? 'entos' : '';

    const extra = state.extra?.groups || [];
    const found = text => extra.filter(g => g.title.includes(text) && g.items.length).length > 0;
    const forest = extra.filter(g => /Δασικός/.test(g.title)).flatMap(g => g.items.map(i => String(i.attributes.KATHGORDX || i.attributes.KATHGOROLD || '').trim())).filter(Boolean);
    const natura = extra.flatMap(g => g.items).some(i => /natura/i.test(i.layer));

    // Ενδείξεις από τα δεδομένα, για να βοηθηθεί η κρίση του μηχανικού. Δεν είναι δήλωση.
    const hints = {
      dasos: forest.length ? 'Ο δασικός χάρτης δίνει: ' + [...new Set(forest)].join(', ') : 'Δεν βρέθηκε εγγραφή δασικού χάρτη (δεν σημαίνει ότι δεν είναι δασικό).',
      natura: natura ? 'Τα δεδομένα δείχνουν τομή με περιοχή Natura.' : 'Δεν βρέθηκε τομή με Natura.',
      arxaia: covered('archZone').length || found('Αρχαιολογικά') ? 'Υπάρχει αρχαιολογική εγγραφή στην περιοχή: έλεγξέ την.' : 'Δεν βρέθηκε αρχαιολογική εγγραφή.',
      apallotriosi: covered('expropriation').length ? 'Τα δεδομένα δείχνουν ζώνη απαλλοτρίωσης.' : 'Δεν βρέθηκε ζώνη απαλλοτρίωσης.',
      grammes: (state.context.stream || []).length ? 'Υπάρχει οριοθετημένο ρέμα κοντά στο ακίνητο.' : '',
      aigialos: (state.context.coast || []).length ? 'Υπάρχουν γραμμές αιγιαλού / παραλίας στην περιοχή.' : '',
      diatiritea: (state.context.preserved || []).length ? 'Υπάρχουν διατηρητέα στην ευρύτερη περιοχή.' : ''
    };

    return {
      vertices: names.concat(names[0]).join('-'),
      area: state.area.toFixed(2),
      kaek: state.kaek || '',
      dimos: Object.values(state.zones).flat().find(r => r?.KALL_DHM_NAME)?.KALL_DHM_NAME || '',
      ot: covered('block')[0]?.OT_NUM || '',
      front: front > 0 ? front.toFixed(2) : '',
      rule: row('rule').a !== '-' ? row('rule').a : '',
      deviation: row('deviation').a !== '-' ? row('deviation').a : '',
      sd: row('sd').a !== '-' ? row('sd').a : '',
      coverage: row('coverage').a !== '-' ? row('coverage').a : '',
      laws: row('laws').a !== '-' ? row('laws').a : '',
      artiotita, thesi, hints
    };
  }

  // ---------- Στοιχεία μηχανικού ----------
  // Μένουν στον browser του χρήστη, δεν γράφονται ποτέ μέσα στον κώδικα.
  const person = () => ({ gender: 'm', specialty: '', am: '', city: '', ...store.get('declaration.person', {}) });
  const undersigned = () => person().gender === 'f' ? 'Η κάτωθι υπογεγραμμένη' : 'Ο κάτωθι υπογεγραμμένος';
  const engineerSigner = () => person().gender === 'f' ? 'Η δηλούσα μηχανικός' : 'Ο δηλών μηχανικός';
  const greek = value => String(value ?? '').replace(/(\d)\.(\d{2})(?!\d)/g, '$1,$2'); // υποδιαστολή με κόμμα

  // ---------- Όροι (clauses) ----------
  const minimum = value => value ? ' (ελάχιστο εμβαδόν / πρόσωπο: ' + greek(value) + ')' : '';
  const front = f => f.front ? ', με πρόσωπο ' + greek(f.front) + ' μ.' : '';

  const CLAUSES = [
    { key: 'thesi', title: 'Θέση ως προς το σχέδιο', auto: f => f.thesi, options: [
      ['entos', 'Εντός σχεδίου', f => 'βρίσκεται εντός εγκεκριμένου ρυμοτομικού σχεδίου' + (f.ot ? ', στο Ο.Τ. ' + f.ot : '')],
      ['oikismos', 'Εντός ορίων οικισμού', () => 'βρίσκεται εντός των ορίων οικισμού'],
      ['ektos', 'Εκτός σχεδίου και οικισμού', () => 'βρίσκεται εκτός σχεδίου πόλεως και εκτός ορίων οικισμού']] },
    { key: 'artiotita', title: 'Αρτιότητα', auto: f => f.artiotita, options: [
      ['kanona', 'Άρτιο κατά κανόνα', f => 'είναι άρτιο και οικοδομήσιμο κατά κανόνα' + minimum(f.rule) + front(f) + ', σύμφωνα με τις ισχύουσες πολεοδομικές διατάξεις'],
      ['parekklisi', 'Άρτιο κατά παρέκκλιση', f => 'είναι άρτιο και οικοδομήσιμο κατά παρέκκλιση' + minimum(f.deviation) + front(f) + ', σύμφωνα με τις ισχύουσες πολεοδομικές διατάξεις'],
      ['a25', 'Άρτιο κατά το άρθρο 25 Ν.1337/83', () => 'είναι άρτιο και οικοδομήσιμο σύμφωνα με το άρθρο 25 του Ν.1337/1983'],
      ['oxi', 'Μη άρτιο', () => 'δεν είναι άρτιο και οικοδομήσιμο σύμφωνα με τις ισχύουσες πολεοδομικές διατάξεις']] },
    { key: 'eisfora', title: 'Ν.1337/83 (εισφορά)', options: [
      ['oxi', 'Δεν εμπίπτει', () => 'δεν εμπίπτει στις διατάξεις του Ν.1337/1983, όπως τροποποιήθηκε με τον Ν.4315/2014, περί εισφορών σε γη και χρήμα'],
      ['nai', 'Εμπίπτει', () => 'εμπίπτει στις διατάξεις του Ν.1337/1983, όπως τροποποιήθηκε με τον Ν.4315/2014, περί εισφορών σε γη και χρήμα']] },
    { key: 'ktimatologio', title: 'Εθνικό Κτηματολόγιο', options: [
      ['nai', 'Σε λειτουργούν κτηματολόγιο', f => 'εμπίπτει σε περιοχή λειτουργίας του Εθνικού Κτηματολογίου' + (f.kaek ? ', με ΚΑΕΚ ' + f.kaek : '')],
      ['oxi', 'Δεν έχει ενταχθεί', () => 'βρίσκεται σε περιοχή που δεν έχει ενταχθεί στο Εθνικό Κτηματολόγιο']] },
    { key: 'grammes', title: 'ΔΕΗ, αέριο, ρέμα, οδός προ 1923', options: [
      ['oxi', 'Δεν διέρχονται', () => 'εντός αυτού και του οικοδομικού τετραγώνου δεν διέρχονται εναέριες γραμμές υψηλής τάσης της Δ.Ε.Η., αγωγός φυσικού αερίου, ρέμα ή οδός προϋφιστάμενη του 1923'],
      ['nai', 'Διέρχεται (συμπλήρωσε)', () => 'εντός αυτού ή του οικοδομικού τετραγώνου διέρχεται: ………………']] },
    { key: 'dentra', title: 'Δέντρα', options: [
      ['oxi', 'Δεν υπάρχουν', () => 'εντός αυτού και κατά μήκος του προσώπου του δεν υπάρχουν δέντρα'],
      ['nai', 'Υπάρχουν', () => 'εντός αυτού ή κατά μήκος του προσώπου του υπάρχουν δέντρα, όπως αποτυπώνονται στο διάγραμμα']] },
    { key: 'diatiritea', title: 'Διατηρητέα στα όμορα', options: [
      ['oxi', 'Δεν υφίστανται', () => 'στα όμορα οικόπεδα δεν υφίστανται διατηρητέα κτίσματα'],
      ['nai', 'Υφίστανται', () => 'στα όμορα οικόπεδα υφίστανται διατηρητέα κτίσματα']] },
    { key: 'dasos', title: 'Δασικός χαρακτήρας', options: [
      ['oxi', 'Μη δασικό', () => 'δεν εμπίπτει σε δάσος ή δασική έκταση'],
      ['nai', 'Δασικό (εν όλω ή εν μέρει)', () => 'εμπίπτει, εν όλω ή εν μέρει, σε δάσος ή δασική έκταση']] },
    { key: 'aigialos', title: 'Αιγιαλός / παραλία', options: [
      ['oxi', 'Δεν εμπίπτει', () => 'δεν εμπίπτει σε ζώνη αιγιαλού ή παραλίας'],
      ['nai', 'Εμπίπτει', () => 'εμπίπτει σε ζώνη αιγιαλού ή παραλίας']] },
    { key: 'arxaia', title: 'Αρχαιολογικός χώρος', options: [
      ['oxi', 'Δεν βρίσκεται', () => 'δεν βρίσκεται σε καθορισμένο αρχαιολογικό χώρο'],
      ['nai', 'Βρίσκεται', () => 'βρίσκεται σε καθορισμένο αρχαιολογικό χώρο']] },
    { key: 'apallotriosi', title: 'Απαλλοτρίωση', options: [
      ['oxi', 'Δεν θίγεται', () => 'δεν θίγεται από κηρυγμένη απαλλοτρίωση'],
      ['nai', 'Θίγεται', () => 'θίγεται από κηρυγμένη απαλλοτρίωση']] },
    { key: 'natura', title: 'Natura 2000', options: [
      ['oxi', 'Εκτός', () => 'βρίσκεται εκτός προστατευόμενων περιοχών του δικτύου Natura 2000'],
      ['nai', 'Εντός', () => 'βρίσκεται εντός προστατευόμενης περιοχής του δικτύου Natura 2000']] }
  ];

  const NOTES = [
    ['egsa', 'Σύστημα ΕΓΣΑ87', 'Το διάγραμμα είναι ενταγμένο στο κρατικό σύστημα συντεταγμένων ΕΓΣΑ ’87.'],
    ['analytika', 'Εμβαδά από συντεταγμένες', 'Οι διαστάσεις και τα εμβαδά υπολογίστηκαν αναλυτικά από τις συντεταγμένες των κορυφών.'],
    ['hepos', 'Εξάρτηση με GNSS / HEPOS', 'Η εξάρτηση από το ΕΓΣΑ ’87 έγινε με δορυφορικό δέκτη GNSS και χρήση του Ελληνικού Συστήματος Εντοπισμού HEPOS.'],
    ['oria', 'Υπόδειξη ορίων', 'Τα όρια και τους όμορους υπέδειξε ο/η εργοδότης.'],
    ['pigi', 'Γεωμετρία από Κτηματολόγιο', 'Η γεωμετρία του ακινήτου προέρχεται από τα διαγράμματα του Ελληνικού Κτηματολογίου και δεν αποτελεί επιτόπια αποτύπωση.']
  ];

  const description = f => 'με στοιχεία (' + f.vertices + '), εμβαδού ' + f.area + ' τ.μ.' +
    (f.ot ? ', στο Ο.Τ. ' + f.ot : '') + (f.dimos ? ', του Δήμου ' + f.dimos : '');

  const BLANK = '………………';

  // Κείμενο ανά πρότυπο. o: { engineer, client, place }
  const TEMPLATES = {
    n651: {
      name: 'Δήλωση μηχανικού Ν.651/1977', title: 'ΔΗΛΩΣΗ ΜΗΧΑΝΙΚΟΥ (Ν.651/77)', clauses: true, engineer: true,
      text(f, o, picks, notes) {
        const p = person();
        // Η εισαγωγή ακολουθεί αυτολεξεί το υπόδειγμα του γραφείου.
        const lines = [undersigned() + ' ' + (o.engineer || BLANK) + ', ' + (p.specialty || BLANK) + ', με αριθμό μητρώου ΤΕΕ ' + (p.am || BLANK) +
          ', δηλώνω με ατομική μου ευθύνη και γνωρίζοντας τις κυρώσεις που προβλέπονται από τις διατάξεις της παρ. 6 του άρθρου 22 του Ν.1599/1986, για το οικόπεδο με στοιχεία «' +
          f.vertices + '» και εμβαδόν Ε = ' + greek(f.area) + ' τ.μ., ότι:'];
        const items = [];
        if (o.place || f.dimos) items.push('βρίσκεται' + (o.place ? ' στη θέση ' + o.place + (f.dimos ? ',' : '') : '') + (f.dimos ? ' στον Δήμο ' + f.dimos : ''));
        for (const clause of CLAUSES) {
          const option = clause.options.find(c => c[0] === picks[clause.key]);
          if (option) items.push(option[2](f));
        }
        items.forEach((item, i) => lines.push((i + 1) + ') ' + item[0].toUpperCase() + item.slice(1) + '.'));
        if (!items.length) lines.push('(επίλεξε όρους αριστερά)');
        if (f.laws) lines.push('', 'Ισχύουσα νομοθεσία όρων δόμησης: ' + f.laws + '.');
        const chosen = NOTES.filter(([key]) => notes[key]);
        if (chosen.length) lines.push('', 'ΠΑΡΑΤΗΡΗΣΕΙΣ', ...chosen.map(([, , text], i) => (i + 1) + '. ' + text));
        return lines.join('\n');
      }
    },
    owner: {
      name: 'Δήλωση ιδιοκτήτη (όρια)', title: 'ΔΗΛΩΣΗ ΙΔΙΟΚΤΗΤΗ', signer: 'Ο/Η δηλών/ούσα',
      text: (f, o) => 'Ο/Η υπογράφων/ουσα ' + (o.client || BLANK) + ' δηλώνω ότι είμαι κύριος ή έχω νόμιμο δικαίωμα επί του ακινήτου ' + description(f) +
        (f.kaek ? ', με ΚΑΕΚ ' + f.kaek : '') + ', και ότι ευθύνομαι για την ακρίβεια των δηλούμενων ορίων του, όπως αποτυπώνονται στο παρόν διάγραμμα, καθώς και για την ύπαρξη και την αιτία του δικαιώματός μου να ζητήσω την έκδοση άδειας δόμησης.'
    },
    forest: {
      name: 'Δήλωση για δασικό χαρακτήρα (Ν.1599/1986)', title: 'ΥΠΕΥΘΥΝΗ ΔΗΛΩΣΗ (άρθρο 8 Ν.1599/1986)', engineer: true,
      text: (f, o) => undersigned() + ' ' + (o.engineer || BLANK) + ', συντάκτης του παρόντος τοπογραφικού διαγράμματος, δηλώνω με ατομική μου ευθύνη και γνωρίζοντας τις κυρώσεις που προβλέπονται, ότι το ακίνητο ' +
        description(f) + (f.kaek ? ', με ΚΑΕΚ ' + f.kaek : '') + ', δεν εμπίπτει στις διατάξεις της δασικής νομοθεσίας.'
    },
    custom: {
      name: 'Κενή (δικό μου κείμενο)', title: 'ΔΗΛΩΣΗ ΜΗΧΑΝΙΚΟΥ', engineer: true, own: true,
      body: '{Ο_ΥΠΟΓΕΓΡΑΜΜΕΝΟΣ} {ΜΕΛΕΤΗΤΗΣ}, {ΕΙΔΙΚΟΤΗΤΑ}, με αριθμό μητρώου ΤΕΕ {ΑΜ_ΤΕΕ}, δηλώνω ότι …'
    }
  };

  const PLACEHOLDERS = {
    ΚΟΡΥΦΕΣ: f => f?.vertices, ΕΜΒΑΔΟΝ: f => greek(f?.area), ΚΑΕΚ: f => f?.kaek, ΔΗΜΟΣ: f => f?.dimos, ΟΤ: f => f?.ot,
    ΠΡΟΣΩΠΟ: f => greek(f?.front), ΑΡΤΙΟΤΗΤΑ_ΚΑΝΟΝΑ: f => greek(f?.rule), ΑΡΤΙΟΤΗΤΑ_ΠΑΡΕΚΚΛΙΣΗ: f => greek(f?.deviation), ΣΔ: f => greek(f?.sd),
    ΚΑΛΥΨΗ: f => greek(f?.coverage), ΝΟΜΟΘΕΣΙΑ: f => f?.laws,
    ΘΕΣΗ: (f, o) => o.place, ΜΕΛΕΤΗΤΗΣ: (f, o) => o.engineer, ΕΡΓΟΔΟΤΗΣ: (f, o) => o.client, ΗΜΕΡΟΜΗΝΙΑ: (f, o) => o.date,
    Ο_ΥΠΟΓΕΓΡΑΜΜΕΝΟΣ: () => undersigned(), ΕΙΔΙΚΟΤΗΤΑ: () => person().specialty, ΑΜ_ΤΕΕ: () => person().am
  };
  const fill = (text, f, o) => text.replace(/\{([Α-Ω_]+)\}/g, (m, key) => PLACEHOLDERS[key] ? PLACEHOLDERS[key](f, o) || BLANK : m);

  // ---------- Κατάσταση και διεπαφή ----------
  let getContext = () => null, getOptions = () => ({}), changed = () => {};
  let current = store.get('declaration.template', 'n651');
  const picks = {};          // επιλογές όρων ανά ακίνητο
  const notes = store.get('declaration.notes', { egsa: true });
  const manual = {};         // χειροκίνητο κείμενο ανά ακίνητο και πρότυπο
  const $ = id => document.getElementById(id);

  const own = () => store.get('declaration.own', []);
  const template = () => TEMPLATES[current] || (() => {
    const t = own().find(x => x.id === current);
    return t ? { name: t.name, title: t.title, signer: t.signer, engineer: t.engineer, own: true, saved: true, body: t.body } : TEMPLATES.n651;
  })();

  const propertyKey = f => f ? f.kaek || f.vertices + f.area : '-';
  const picksFor = f => {
    const key = propertyKey(f);
    if (!picks[key]) {
      // Προσυμπλήρωση μόνο όσων προκύπτουν από τα δεδομένα.
      picks[key] = {};
      for (const c of CLAUSES) if (c.auto && f) picks[key][c.key] = c.auto(f) || '';
      if (f?.kaek) picks[key].ktimatologio = 'nai';
    }
    return picks[key];
  };

  function generated(f) {
    const t = template();
    const o = getOptions();
    if (t.own) return fill(t.body, f, o);
    if (!f) return 'Πρώτα κάνε αναζήτηση ακινήτου, ή διάλεξε «Κενή (δικό μου κείμενο)».';
    return t.text(f, o, picksFor(f), notes);
  }

  const manualKey = f => propertyKey(f) + '|' + current;

  // Το κείμενο της σελίδας: το χειροκίνητο, αν υπάρχει, αλλιώς αυτό που προκύπτει από τις επιλογές.
  N.content = function () {
    const f = facts(getContext());
    const t = template();
    const signer = t.engineer ? engineerSigner() : t.signer || 'Ο/Η δηλών/ούσα';
    const date = String(getOptions().date || '').replace(/-/g, '/');
    const city = t.engineer ? person().city : '';
    return { title: t.title, text: manual[manualKey(f)] ?? generated(f), footer: [(city ? city + ', ' : '') + date, signer] };
  };

  N.hasContent = () => {
    const f = facts(getContext());
    return manual[manualKey(f)] !== undefined || template().own || Object.values(picks[propertyKey(f)] || {}).some(Boolean);
  };

  function renderTemplates() {
    const option = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; };
    $('dl-template').replaceChildren(...Object.entries(TEMPLATES).map(([k, t]) => option(k, t.name)), ...own().map(t => option(t.id, 'Δικό μου: ' + t.name)));
    $('dl-template').value = current;
    if (!$('dl-template').value) $('dl-template').value = current = 'n651';
  }

  function renderClauses(f) {
    const box = $('dl-clauses');
    box.replaceChildren();
    if (!template().clauses || !f) return;
    const chosen = picksFor(f);
    const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };

    for (const clause of CLAUSES) {
      const label = el('label', null, clause.title);
      const select = el('select');
      for (const [value, text] of [['', '— δεν δηλώνεται —'], ...clause.options]) {
        const o = el('option', null, text);
        o.value = value;
        select.appendChild(o);
      }
      select.value = chosen[clause.key] || '';
      select.addEventListener('change', () => { chosen[clause.key] = select.value; update(); });
      label.appendChild(select);
      const auto = clause.auto?.(f);
      const hint = f.hints[clause.key] || (auto && auto === chosen[clause.key] ? 'Προσυμπληρώθηκε από τα δεδομένα, έλεγξέ το.' : '');
      if (hint) label.appendChild(el('span', 'hint block', hint));
      box.appendChild(label);
    }

    box.appendChild(el('h3', null, 'Παρατηρήσεις'));
    for (const [key, title] of NOTES) {
      const label = el('label', 'inline');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = !!notes[key];
      input.addEventListener('change', () => { notes[key] = input.checked; store.set('declaration.notes', notes); update(); });
      label.append(input, title);
      box.appendChild(label);
    }
  }

  function renderText() {
    const f = facts(getContext());
    const key = manualKey(f);
    if (document.activeElement !== $('dl-text')) $('dl-text').value = manual[key] ?? generated(f);
    $('dl-reset').hidden = manual[key] === undefined;
    $('dl-edited').hidden = manual[key] === undefined;
  }

  function update() {
    renderText();
    changed();
  }

  N.refresh = function () {
    renderTemplates();
    const f = facts(getContext());
    renderClauses(f);
    $('dl-delete').hidden = !template().saved;
    $('dl-placeholders').hidden = !template().own;
    $('dl-person').hidden = !template().engineer;
    const p = person();
    for (const input of document.querySelectorAll('input[name=dl-gender]')) input.checked = input.value === p.gender;
    for (const [id, value] of [['dl-name', getOptions().engineer], ['dl-specialty', p.specialty], ['dl-am', p.am], ['dl-city', p.city]]) {
      if (document.activeElement !== $(id)) $(id).value = value || '';
    }
    $('dl-check').hidden = !template().saved;
    renderText();
  };

  N.init = function (options) {
    getContext = options.context;
    getOptions = options.options;
    changed = options.changed;
    $('dl-keys').textContent = Object.keys(PLACEHOLDERS).map(k => '{' + k + '}').join('  ');

    $('dl-template').addEventListener('change', e => {
      current = e.target.value;
      store.set('declaration.template', current);
      N.refresh();
      options.templateChanged();
    });
    const savePerson = patch => { store.set('declaration.person', { ...person(), ...patch }); update(); };
    for (const input of document.querySelectorAll('input[name=dl-gender]')) input.addEventListener('change', () => savePerson({ gender: input.value }));
    for (const [id, key] of [['dl-specialty', 'specialty'], ['dl-am', 'am'], ['dl-city', 'city']]) {
      $(id).addEventListener('input', () => savePerson({ [key]: $(id).value.trim() }));
    }
    // Το ονοματεπώνυμο είναι το ίδιο με το «Μελετητής» της πινακίδας.
    $('dl-name').addEventListener('input', () => {
      $('s-engineer').value = $('dl-name').value;
      $('s-engineer').dispatchEvent(new Event('input'));
    });

    $('dl-text').addEventListener('input', () => {
      manual[manualKey(facts(getContext()))] = $('dl-text').value;
      $('dl-reset').hidden = $('dl-edited').hidden = false;
      changed(500);
    });
    $('dl-reset').addEventListener('click', () => {
      delete manual[manualKey(facts(getContext()))];
      update();
    });

    $('dl-save').addEventListener('click', () => {
      const t = template();
      const name = (window.prompt('Όνομα για το δικό σου πρότυπο:', t.saved ? t.name : '') || '').trim();
      if (!name) return;
      const list = own().filter(x => x.name !== name);
      // Τα στοιχεία του τρέχοντος ακινήτου γίνονται θέσεις προς συμπλήρωση, ώστε το πρότυπο να ισχύει και σε άλλα.
      let body = $('dl-text').value;
      const f = facts(getContext());
      const o = getOptions();
      // Σύντομες τιμές (π.χ. αριθμός Ο.Τ.) αντικαθίστανται μόνο μαζί με τις λέξεις που τις συνοδεύουν.
      const swaps = [];
      const add = (key, before = '', after = '') => {
        const value = PLACEHOLDERS[key](f, o);
        if (value) swaps.push([before + value + after, before + '{' + key + '}' + after]);
      };
      add('ΚΟΡΥΦΕΣ');
      add('ΝΟΜΟΘΕΣΙΑ');
      add('ΑΡΤΙΟΤΗΤΑ_ΚΑΝΟΝΑ', 'πρόσωπο: ');
      add('ΑΡΤΙΟΤΗΤΑ_ΠΑΡΕΚΚΛΙΣΗ', 'πρόσωπο: ');
      add('ΠΡΟΣΩΠΟ', 'με πρόσωπο ', ' μ.');
      add('ΕΜΒΑΔΟΝ', 'εμβαδόν Ε = ', ' τ.μ.');
      add('ΕΜΒΑΔΟΝ', 'εμβαδού ', ' τ.μ.');
      add('ΚΑΕΚ');
      add('ΟΤ', 'Ο.Τ. ');
      add('ΔΗΜΟΣ', 'Δήμο ');
      add('ΔΗΜΟΣ', 'Δήμου ');
      add('ΘΕΣΗ', 'στη θέση ');
      add('ΜΕΛΕΤΗΤΗΣ', 'υπογεγραμμένος ');
      add('ΜΕΛΕΤΗΤΗΣ', 'υπογεγραμμένη ');
      add('ΕΡΓΟΔΟΤΗΣ', 'υπογράφων/ουσα ');
      add('ΕΙΔΙΚΟΤΗΤΑ', ', ', ', με αριθμό');
      add('ΑΜ_ΤΕΕ', 'μητρώου ΤΕΕ ');
      for (const [value, key] of swaps) body = body.split(value).join(key);
      // Κενά στοιχεία (……) και η προσφώνηση γίνονται κι αυτά θέσεις προς συμπλήρωση.
      for (const [before, key] of [['υπογεγραμμένος ', 'ΜΕΛΕΤΗΤΗΣ'], ['υπογεγραμμένη ', 'ΜΕΛΕΤΗΤΗΣ'], ['υπογράφων/ουσα ', 'ΕΡΓΟΔΟΤΗΣ'], ['μητρώου ΤΕΕ ', 'ΑΜ_ΤΕΕ']]) {
        body = body.split(before + BLANK).join(before + '{' + key + '}');
      }
      body = body.split(', ' + BLANK + ', με αριθμό').join(', {ΕΙΔΙΚΟΤΗΤΑ}, με αριθμό')
        .split('Ο κάτωθι υπογεγραμμένος').join('{Ο_ΥΠΟΓΕΓΡΑΜΜΕΝΟΣ}').split('Η κάτωθι υπογεγραμμένη').join('{Ο_ΥΠΟΓΕΓΡΑΜΜΕΝΟΣ}');
      const saved = { id: 'own-' + Date.now(), name, title: getOptions().title || t.title, signer: t.signer, engineer: t.engineer, body };
      store.set('declaration.own', [...list, saved]);
      if (!own().some(x => x.id === saved.id)) return CS.status('Ο browser δεν επέτρεψε την αποθήκευση.', true);
      delete manual[manualKey(f)];
      current = saved.id;
      store.set('declaration.template', current);
      N.refresh();
      options.templateChanged();
      CS.status('Το πρότυπο «' + name + '» αποθηκεύτηκε.');
    });

    $('dl-delete').addEventListener('click', () => {
      if (!window.confirm('Να διαγραφεί το πρότυπο «' + template().name + '»;')) return;
      store.set('declaration.own', own().filter(x => x.id !== current));
      current = 'n651';
      store.set('declaration.template', current);
      N.refresh();
      options.templateChanged();
    });

    $('dl-copy').addEventListener('click', () => {
      const text = $('dl-text').value;
      const done = () => CS.status('Το κείμενο αντιγράφηκε.');
      const fallback = () => { $('dl-text').select(); CS.status(document.execCommand('copy') ? 'Το κείμενο αντιγράφηκε.' : 'Ο browser δεν επέτρεψε την αντιγραφή.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    });
    renderTemplates();
  };

  // Έγγραφο που ανοίγει σε Word / LibreOffice.
  N.word = function (title, content) {
    const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const paragraph = line => {
      const item = /^(\d+[).])\s+(.*)$/.exec(line);
      return item
        ? '<p style="text-align:justify;margin:0;margin-left:30pt;text-indent:-30pt">' + item[1] + '<span style="mso-tab-count:1">&#9;</span>' + esc(item[2]) + '</p>'
        : '<p style="text-align:justify;margin:0">' + (esc(line) || '&nbsp;') + '</p>';
    };
    const lines = content.text.split('\n');
    return '\uFEFF<html><head><meta charset="utf-8"><title>' + esc(title) + '</title></head>' +
      '<body style="font-family:Arial;font-size:11pt"><p style="font-size:12pt"><b><u>' + esc(title) + '</u></b></p>' +
      '<p>&nbsp;</p>' + lines.map((line, i) => paragraph(line) + (i === 0 ? '<p style="margin:0">&nbsp;</p>' : '')).join('') +
      '<p>&nbsp;</p>' + content.footer.map(line => '<p style="margin:0">' + esc(line) + '</p>').join('') + '</body></html>';
  };
})();
