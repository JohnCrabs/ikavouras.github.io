(() => {
  'use strict';

  const LS_PROFILE = 'coffer.profile.v1';
  const LS_OFFER = 'coffer.offer.v1';

  const $ = (s, el = document) => el.querySelector(s);
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
  const fmt = (n) => n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const lines = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);

  /** Δέχεται 1650 / 1650,5 / 1.650,50 / 1,650.50 / 1650.5 */
  function parseNum(v) {
    let s = String(v ?? '').trim().replace(/[\s€]/g, '');
    if (!s) return NaN;
    const hasComma = s.includes(','), hasDot = s.includes('.');
    if (hasComma && hasDot) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (hasComma) {
      s = s.replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, ''); // 1.650 => 1650
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[3]} / ${m[2]} / ${m[1]}` : '';
  };

  const catalogIndex = {};
  window.COFFER_CATALOG.forEach((g) => g.items.forEach((p) => { catalogIndex[p.id] = p; }));

  // ------------------------------------------------------------------ state
  const emptyProfile = () => ({ name: '', title: '', address: '', phone: '', email: '', website: '', ids: '', logo: '' });
  const emptyOffer = () => ({
    number: '', date: todayISO(), validity: '', completion: '', vatRate: '24',
    client: { name: '', address: '', phone: '', email: '', project: '', location: '' },
    items: [], terms: '', remarks: '', blankRemarks: '',
  });

  const load = (key, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ? Object.assign(fallback(), v) : fallback(); }
    catch { return fallback(); }
  };

  const state = { profile: load(LS_PROFILE, emptyProfile), offer: load(LS_OFFER, emptyOffer) };
  state.offer.client = Object.assign(emptyOffer().client, state.offer.client);

  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(LS_PROFILE, JSON.stringify(state.profile));
        localStorage.setItem(LS_OFFER, JSON.stringify(state.offer));
      } catch (e) { console.warn('Αποτυχία αποθήκευσης', e); }
    }, 250);
  }

  const getPath = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), state);
  const setPath = (path, val) => {
    const keys = path.split('.'); const last = keys.pop();
    keys.reduce((o, k) => o[k], state)[last] = val;
  };

  // ------------------------------------------------------------------ calc
  function vatRate() { const r = parseNum(state.offer.vatRate); return Number.isFinite(r) ? r : 0; }

  function calcItem(it) {
    const net = parseNum(it.price);
    if (!Number.isFinite(net)) return { has: false, net: 0, vat: 0, total: 0 };
    const vat = it.vatOn ? round2(net * vatRate() / 100) : 0;
    return { has: true, net: round2(net), vat, total: round2(net + vat) };
  }

  function calcTotals() {
    let net = 0, vat = 0, exempt = 0;
    state.offer.items.forEach((it) => {
      const c = calcItem(it);
      net += c.net; vat += c.vat;
      if (c.has && !it.vatOn) exempt += c.net;
    });
    return { net: round2(net), vat: round2(vat), total: round2(net + vat), exempt: round2(exempt) };
  }

  // ------------------------------------------------------------------ editor: bound fields
  function initBindings() {
    document.querySelectorAll('[data-bind]').forEach((el) => {
      el.value = getPath(el.dataset.bind) ?? '';
      el.addEventListener('input', () => {
        setPath(el.dataset.bind, el.value);
        save();
        if (el.dataset.bind === 'offer.vatRate') refreshItemSums();
        renderDoc();
      });
    });
    renderLogoThumb();
  }

  // ------------------------------------------------------------------ editor: catalog
  function renderCatalog() {
    $('#catalog').innerHTML = window.COFFER_CATALOG.map((g) => `
      <div class="cat-group">
        <div class="cat-title">${esc(g.group)}</div>
        <div class="cat-list">
          ${g.items.map((p) => `
            <button type="button" class="cat-btn" data-add="${esc(p.id)}" title="${esc(p.hint || '')}">
              <span class="cat-code">${esc(p.code)}</span><span class="cat-name">${esc(p.title)}</span>
              <span class="cat-range">${fmt(p.min).replace(',00', '')}–${fmt(p.max).replace(',00', '')} €</span>
            </button>`).join('')}
          <button type="button" class="cat-btn custom" data-add="__custom">
            <span class="cat-code">+</span><span class="cat-name">Ελεύθερη υπηρεσία / Έξοδο</span><span class="cat-range"></span>
          </button>
        </div>
      </div>`).join('');
  }

  function addItem(productId) {
    const p = catalogIndex[productId];
    const item = p
      ? { id: uid(), productId: p.id, title: p.title, price: '', vatOn: true,
          tasks: p.tasks.map(([desc, hint]) => ({ id: uid(), desc, notes: '', hint, on: true })) }
      : { id: uid(), productId: null, title: '', price: '', vatOn: true,
          tasks: [{ id: uid(), desc: '', notes: '', hint: '', on: true }] };
    state.offer.items.push(item);
    save(); renderItems(); renderDoc();
    const card = document.querySelector(`[data-item="${item.id}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      (p ? $('[data-f="price"]', card) : $('[data-f="title"]', card))?.focus({ preventScroll: true });
    }
  }

  // ------------------------------------------------------------------ editor: items
  function itemSumText(it) {
    const c = calcItem(it);
    if (!c.has) return '<span class="muted">Συμπληρώστε τιμή</span>';
    return `Καθαρή ${fmt(c.net)} € + ΦΠΑ ${fmt(c.vat)} € = <b>${fmt(c.total)} €</b>`;
  }

  function renderItems() {
    const box = $('#items');
    const items = state.offer.items;
    if (!items.length) { box.innerHTML = '<p class="empty">Δεν έχουν προστεθεί υπηρεσίες.</p>'; return; }
    box.innerHTML = items.map((it, i) => {
      const p = it.productId ? catalogIndex[it.productId] : null;
      const suggest = p ? Math.round((p.min + p.max) / 2 / 10) * 10 : null;
      return `
      <div class="item" data-item="${it.id}">
        <div class="item-head">
          <span class="item-no">${i + 1}</span>
          <input data-f="title" value="${esc(it.title)}" placeholder="Τίτλος υπηρεσίας / εξόδου">
          <div class="item-tools">
            <button type="button" class="icon" data-act="up" title="Μετακίνηση πάνω" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon" data-act="down" title="Μετακίνηση κάτω" ${i === items.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon danger" data-act="remove" title="Αφαίρεση">✕</button>
          </div>
        </div>
        <div class="tasks">
          <div class="task task-head"><span></span><span>Περιγραφή εργασίας</span><span>Παρατηρήσεις</span><span></span></div>
          ${it.tasks.map((t) => `
            <div class="task" data-task="${t.id}">
              <input type="checkbox" data-t="on" ${t.on ? 'checked' : ''} title="Εμφάνιση στην προσφορά">
              <input data-t="desc" value="${esc(t.desc)}" placeholder="Περιγραφή εργασίας">
              <textarea data-t="notes" rows="1" placeholder="${esc(t.hint || '')}">${esc(t.notes)}</textarea>
              <button type="button" class="icon" data-act="del-task" title="Διαγραφή εργασίας">✕</button>
            </div>`).join('')}
          <button type="button" class="link" data-act="add-task">+ Προσθήκη εργασίας</button>
        </div>
        <div class="price-row">
          <label>Καθαρή τιμή (€)
            <input data-f="price" inputmode="decimal" value="${esc(it.price)}" placeholder="${p ? `${p.min}–${p.max}` : '0,00'}">
          </label>
          <label class="chk"><input type="checkbox" data-f="vatOn" ${it.vatOn ? 'checked' : ''}> Υπόκειται σε ΦΠΑ</label>
          ${p ? `<button type="button" class="suggest" data-act="suggest" data-val="${suggest}" title="${esc(p.hint || '')}">Πρόταση: ${fmt(suggest)} €</button>` : ''}
        </div>
        ${p ? `<div class="hint">Ενδεικτικό εύρος ${fmt(p.min)} – ${fmt(p.max)} € (χωρίς ΦΠΑ). ${esc(p.hint || '')}</div>` : ''}
        <div class="item-sum">${itemSumText(it)}</div>
      </div>`;
    }).join('');
    box.querySelectorAll('textarea').forEach(autoGrow);
  }

  function refreshItemSums() {
    state.offer.items.forEach((it) => {
      const el = document.querySelector(`[data-item="${it.id}"] .item-sum`);
      if (el) el.innerHTML = itemSumText(it);
    });
  }

  function autoGrow(t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; }

  function findItem(el) {
    const card = el.closest('[data-item]');
    if (!card) return {};
    const item = state.offer.items.find((x) => x.id === card.dataset.item);
    const tEl = el.closest('[data-task]');
    const task = tEl && item ? item.tasks.find((x) => x.id === tEl.dataset.task) : null;
    return { card, item, task };
  }

  function initItemEvents() {
    $('#catalog').addEventListener('click', (e) => {
      const b = e.target.closest('[data-add]');
      if (b) addItem(b.dataset.add);
    });

    const box = $('#items');
    const onEdit = (e) => {
      const el = e.target;
      const { card, item, task } = findItem(el);
      if (!item) return;
      if (el.dataset.f) item[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
      else if (el.dataset.t && task) task[el.dataset.t] = el.type === 'checkbox' ? el.checked : el.value;
      else return;
      if (el.tagName === 'TEXTAREA') autoGrow(el);
      $('.item-sum', card).innerHTML = itemSumText(item);
      save(); renderDoc();
    };
    box.addEventListener('input', onEdit);
    box.addEventListener('change', (e) => { if (e.target.type === 'checkbox') onEdit(e); });

    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const { item, task } = findItem(b);
      if (!item) return;
      const items = state.offer.items;
      const idx = items.indexOf(item);
      switch (b.dataset.act) {
        case 'up': if (idx > 0) [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]]; break;
        case 'down': if (idx < items.length - 1) [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]]; break;
        case 'remove':
          if (!confirm(`Αφαίρεση της υπηρεσίας «${item.title || 'χωρίς τίτλο'}»;`)) return;
          items.splice(idx, 1); break;
        case 'add-task': item.tasks.push({ id: uid(), desc: '', notes: '', hint: '', on: true }); break;
        case 'del-task': item.tasks = item.tasks.filter((t) => t !== task); break;
        case 'suggest': item.price = String(b.dataset.val); break;
        default: return;
      }
      save(); renderItems(); renderDoc();
      if (b.dataset.act === 'add-task') {
        const inputs = document.querySelectorAll(`[data-item="${item.id}"] [data-t="desc"]`);
        inputs[inputs.length - 1]?.focus();
      }
    });
  }

  // ------------------------------------------------------------------ logo
  function renderLogoThumb() {
    const img = $('#logo-thumb');
    img.hidden = !state.profile.logo;
    if (state.profile.logo) img.src = state.profile.logo;
  }

  function initLogo() {
    $('#logo-input').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 400;
          const k = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          state.profile.logo = c.toDataURL('image/png');
          save(); renderLogoThumb(); renderDoc();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
    });
    $('#logo-clear').addEventListener('click', () => { state.profile.logo = ''; save(); renderLogoThumb(); renderDoc(); });
  }

  // ------------------------------------------------------------------ document preview
  function contactLine() {
    const p = state.profile;
    return [p.name, p.address, p.phone, p.email, p.website].filter((x) => String(x || '').trim()).map(esc).join(' • ');
  }

  function projectTitle() {
    const c = state.offer.client;
    if (c.project.trim()) return c.project;
    return state.offer.items.map((i) => i.title).filter(Boolean).join(', ');
  }

  function renderDoc() {
    const p = state.profile, o = state.offer, c = o.client;
    const rate = vatRate();
    const t = calcTotals();
    const items = o.items;

    const header = `
      <div class="d-head">
        ${p.logo ? `<img class="d-logo" src="${p.logo}" alt="">` : ''}
        <div>
          <div class="d-name">${esc(p.name)}</div>
          <div class="d-title">${nl2br(p.title)}</div>
          ${p.ids ? `<div class="d-ids">${esc(p.ids)}</div>` : ''}
        </div>
      </div>`;

    const contact = [c.phone, c.email].filter((x) => x.trim()).map(esc).join(' / ');
    const infoRows = [
      ['ΠΡΟΣ:', esc(c.name)],
      ['ΔΙΕΥΘΥΝΣΗ:', esc(c.address)],
      ['ΤΗΛ. / EMAIL:', contact],
      ['ΕΡΓΟ:', esc(projectTitle())],
    ];
    if (c.location.trim()) infoRows.push(['ΘΕΣΗ ΑΚΙΝΗΤΟΥ:', esc(c.location)]);

    // 1. Αντικείμενο
    const multi = items.length > 1;
    let scopeRows = '';
    items.forEach((it, i) => {
      const tasks = it.tasks.filter((x) => x.on && (x.desc.trim() || x.notes.trim()));
      if (multi || !tasks.length) scopeRows += `<tr class="grp"><td colspan="2">${i + 1}. ${esc(it.title)}</td></tr>`;
      tasks.forEach((x) => { scopeRows += `<tr><td>${esc(x.desc)}</td><td class="notes">${nl2br(x.notes)}</td></tr>`; });
    });
    if (!scopeRows) scopeRows = '<tr><td>&nbsp;</td><td></td></tr>';

    // 2. Οικονομική
    let finRows = items.map((it, i) => {
      const k = calcItem(it);
      const v = (n) => (k.has ? fmt(n) : '');
      return `<tr>
        <td class="c">${i + 1}</td><td>${esc(it.title)}</td>
        <td class="r">${v(k.net)}</td>
        <td class="r">${k.has ? (it.vatOn ? fmt(k.vat) : '—') : ''}</td>
        <td class="r">${v(k.total)}</td></tr>`;
    }).join('');
    if (!finRows) finRows = '<tr><td class="c">&nbsp;</td><td></td><td></td><td></td><td></td></tr>';

    // 3. Όροι
    const terms = [];
    if (String(o.validity).trim()) terms.push(`Η προσφορά ισχύει για <b>${esc(o.validity)}</b> ημέρες από την ημερομηνία έκδοσης.`);
    if (o.completion.trim()) {
      const comp = /^\d{4}-\d{2}-\d{2}$/.test(o.completion) ? fmtDate(o.completion).replace(/ /g, '') : o.completion;
      terms.push(`Ο εκτιμώμενος χρόνος ολοκλήρωσης είναι <b>${esc(comp)}</b>.`);
    }
    terms.push('Τυχόν πρόσθετες εργασίες που δεν περιλαμβάνονται στην παρούσα προσφορά θα κοστολογούνται κατόπιν συμφωνίας.');
    if (t.exempt > 0) terms.push('Οι γραμμές με «—» στη στήλη ΦΠΑ αφορούν έξοδα/παράβολα που δεν επιβαρύνονται με ΦΠΑ.');
    lines(o.terms).forEach((l) => terms.push(esc(l)));

    // 4. Παρατηρήσεις
    const rem = lines(o.remarks);
    const blanks = Math.max(0, Math.min(10, parseInt(o.blankRemarks, 10) || 0));
    const remList = rem.length ? `<ul class="d-terms">${rem.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '';
    const remLines = blanks ? `<div class="d-lines">${'<div></div>'.repeat(blanks)}</div>` : '';

    $('#doc').innerHTML = `
      <div class="doc-body">
      ${header}
      <h1 class="d-h1">ΤΕΧΝΙΚΗ &amp; ΟΙΚΟΝΟΜΙΚΗ ΠΡΟΣΦΟΡΑ</h1>
      <div class="d-meta">
        <span>Ημερομηνία: ${fmtDate(o.date)}</span>
        ${o.number.trim() ? `<span>Αρ. Προσφοράς: ${esc(o.number)}</span>` : ''}
      </div>
      <table class="t info">${infoRows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>

      <h2 class="d-h2">1. ΑΝΤΙΚΕΙΜΕΝΟ ΠΡΟΣΦΟΡΑΣ</h2>
      <p>Η παρούσα προσφορά αφορά την παροχή των παρακάτω τεχνικών υπηρεσιών για το έργο/ακίνητο που αναφέρεται ανωτέρω.</p>
      <table class="t scope">
        <thead><tr><th>ΠΕΡΙΓΡΑΦΗ ΕΡΓΑΣΙΑΣ</th><th>ΠΑΡΑΤΗΡΗΣΕΙΣ</th></tr></thead>
        <tbody>${scopeRows}</tbody>
      </table>

      <h2 class="d-h2">2. ΟΙΚΟΝΟΜΙΚΗ ΠΡΟΣΦΟΡΑ</h2>
      <table class="t fin">
        <thead><tr><th class="c">Α/Α</th><th>Περιγραφή</th><th class="r">Καθαρή Αξία (€)</th><th class="r">ΦΠΑ ${fmtRate(rate)}% (€)</th><th class="r">Σύνολο (€)</th></tr></thead>
        <tbody>${finRows}</tbody>
        <tfoot>
          <tr><td colspan="4">Καθαρή Αξία</td><td class="r">${fmt(t.net)} €</td></tr>
          <tr><td colspan="4">ΦΠΑ ${fmtRate(rate)}%</td><td class="r">${fmt(t.vat)} €</td></tr>
          <tr class="total"><td colspan="4">ΣΥΝΟΛΟ</td><td class="r">${fmt(t.total)} €</td></tr>
        </tfoot>
      </table>

      <h2 class="d-h2">3. ΟΡΟΙ ΚΑΙ ΠΡΟΫΠΟΘΕΣΕΙΣ</h2>
      <ul class="d-terms">${terms.map((x) => `<li>${x}</li>`).join('')}</ul>

      ${rem.length || blanks ? `<h2 class="d-h2">4. ΠΑΡΑΤΗΡΗΣΕΙΣ</h2>${remList}${remLines}` : ''}

      <div class="d-sign">
        <div>Ο Μηχανικός</div>
        <div class="d-sign-space"></div>
        <div>${esc(p.name)}</div>
      </div>
      </div>

      <footer class="d-foot">${contactLine()}</footer>`;
    fitToPage();
  }

  // ------------------------------------------------------------------ fit σε μία σελίδα A4
  // Ωφέλιμη περιοχή A4 με τα περιθώρια του @page: 180 x 277 mm.
  // Κρατάμε ~11 mm στο κάτω μέρος για το υποσέλιδο με τα στοιχεία επικοινωνίας.
  const MM = 96 / 25.4;
  const AVAIL_H = 266 * MM;
  const MIN_ZOOM = 0.5;

  function fitToPage() {
    const body = $('#doc .doc-body');
    const note = $('#fit-note');
    if (!body) return;
    const heightAt = (z) => { body.style.zoom = z; return body.getBoundingClientRect().height; };
    let z = 1;
    if (heightAt(1) > AVAIL_H) {
      let lo = MIN_ZOOM, hi = 1;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (heightAt(mid) <= AVAIL_H) lo = mid; else hi = mid;
      }
      z = lo;
      heightAt(z);
    }
    const fits = body.getBoundingClientRect().height <= AVAIL_H + 1;
    note.classList.toggle('warn', !fits || z < 0.75);
    note.textContent = z >= 1 ? 'Χωράει σε μία σελίδα A4'
      : !fits ? 'Το περιεχόμενο δεν χωράει σε μία σελίδα ακόμη και σε σμίκρυνση 50% — συντομεύστε τις περιγραφές.'
      : `Σμίκρυνση ${Math.floor(z * 100)}% ώστε να χωρά σε μία σελίδα A4${z < 0.75 ? ' (μικρά γράμματα — σκεφτείτε να συντομεύσετε)' : ''}`;
  }

  const fmtRate = (r) => String(r).replace('.', ',');

  // ------------------------------------------------------------------ toolbar
  function safeName(s) { return String(s || '').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_'); }

  function fileBase() {
    const parts = ['Προσφορά', safeName(state.offer.client.name), safeName(projectTitle())].filter(Boolean);
    return parts.join('_').slice(0, 120);
  }

  function initToolbar() {
    $('#btn-print').addEventListener('click', () => {
      const prev = document.title;
      document.title = fileBase(); // ο browser το προτείνει ως όνομα PDF
      window.print();
      setTimeout(() => { document.title = prev; }, 500);
    });

    $('#btn-new').addEventListener('click', () => {
      if (!confirm('Έναρξη νέας προσφοράς; Η τρέχουσα θα διαγραφεί (τα στοιχεία μηχανικού διατηρούνται). Αποθηκεύστε πρώτα σε αρχείο αν τη χρειάζεστε.')) return;
      state.offer = emptyOffer();
      save(); refreshAll();
    });

    $('#btn-export').addEventListener('click', () => {
      const data = { app: 'COffer', version: 1, savedAt: new Date().toISOString(), offer: state.offer };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${fileBase()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    $('#file-import').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      f.text().then((txt) => {
        const data = JSON.parse(txt);
        if (!data || !data.offer) throw new Error('Μη έγκυρο αρχείο');
        const o = Object.assign(emptyOffer(), data.offer);
        o.client = Object.assign(emptyOffer().client, data.offer.client);
        o.items = (o.items || []).map((it) => ({ ...it, id: it.id || uid(), tasks: (it.tasks || []).map((t) => ({ hint: '', ...t, id: t.id || uid() })) }));
        state.offer = o;
        save(); refreshAll();
      }).catch((err) => alert(`Δεν ήταν δυνατό το άνοιγμα του αρχείου: ${err.message}`));
    });
  }

  function refreshAll() {
    document.querySelectorAll('[data-bind]').forEach((el) => { el.value = getPath(el.dataset.bind) ?? ''; });
    renderLogoThumb(); renderItems(); renderDoc();
  }

  // ------------------------------------------------------------------ init
  initBindings();
  renderCatalog();
  initItemEvents();
  initLogo();
  initToolbar();
  renderItems();
  renderDoc();
  if (!state.profile.name) $('#card-profile').open = true;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitToPage);
  window.addEventListener('beforeprint', fitToPage);
})();
