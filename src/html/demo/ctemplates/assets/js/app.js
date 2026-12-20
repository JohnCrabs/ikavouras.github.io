(function () {
  'use strict';
  var I18N = {
    el: {
      heroTitle: 'Templates για φοιτητές και ακαδημαϊκούς',
      heroText: 'Εκθέσεις, πτυχιακές, διπλωματικές και προτάσεις χρηματοδότησης σε μορφή Word. Δες την προεπισκόπηση και κατέβασε.',
      searchPh: 'Αναζήτηση templates…', category: 'Κατηγορία', language: 'Γλώσσα', all: 'Όλα',
      report: 'Εκθέσεις', thesis: 'Εργασίες', proposal: 'Προτάσεις',
      noResults: 'Δεν βρέθηκαν templates.', count: function (n) { return n + (n === 1 ? ' template' : ' templates'); },
      footer: 'CTemplates – ανοιχτά templates για την ακαδημαϊκή κοινότητα',
      back: '← Όλα τα templates', download: 'Λήψη .docx', sections: 'Ενότητες', loading: 'Φόρτωση προεπισκόπησης…',
      failed: 'Η προεπισκόπηση δεν φορτώθηκε. Μπορείς να κατεβάσεις το αρχείο.', needServer: 'Η προεπισκόπηση χρειάζεται web server (όχι άνοιγμα αρχείου). Δες το README ή κατέβασε το αρχείο.', notFound: 'Το template δεν βρέθηκε.',
      mFormat: 'Μορφή', mPaper: 'Χαρτί', mLang: 'Γλώσσα', mVer: 'Έκδοση', mUpd: 'Ενημέρωση', bilingual: 'Δίγλωσσο (EL/EN)', theme: 'Αλλαγή θέματος'
    },
    en: {
      heroTitle: 'Templates for students and academics',
      heroText: 'Reports, theses and funding proposals as Word files. Preview a template, then download it.',
      searchPh: 'Search templates…', category: 'Category', language: 'Language', all: 'All',
      report: 'Reports', thesis: 'Theses', proposal: 'Proposals',
      noResults: 'No templates found.', count: function (n) { return n + (n === 1 ? ' template' : ' templates'); },
      footer: 'CTemplates – open templates for the academic community',
      back: '← All templates', download: 'Download .docx', sections: 'Sections', loading: 'Loading preview…',
      failed: 'Preview could not be loaded. You can still download the file.', needServer: 'Preview needs a web server (not opening the file from disk). See the README, or download the file.', notFound: 'Template not found.',
      mFormat: 'Format', mPaper: 'Paper', mLang: 'Language', mVer: 'Version', mUpd: 'Updated', bilingual: 'Bilingual (EL/EN)', theme: 'Toggle theme'
    }
  };
  var COLORS = { report: '#2f5496', thesis: '#7a3e9d', proposal: '#c2571a' };
  var LANGNAME = { el: { el: 'Ελληνικά', en: 'Αγγλικά' }, en: { el: 'Greek', en: 'English' } };

  var lang = localStorage.getItem('lang') || ((navigator.language || 'el').toLowerCase().indexOf('el') === 0 ? 'el' : 'en');
  var state = { cat: 'all', lng: 'all', q: '' };
  var data = [];
  var current = null;

  function t(k) { return I18N[lang][k]; }
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function applyStatic() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(function (n) { n.textContent = t(n.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (n) { n.placeholder = t(n.dataset.i18nPh); });
    $('#langBtn').textContent = lang === 'el' ? 'EN' : 'EL';
    var th = document.documentElement.dataset.theme;
    $('#themeBtn').textContent = th === 'dark' ? '☀' : '☾';
    $('#themeBtn').title = t('theme');
  }
  function render() {
    applyStatic();
    if (document.body.dataset.page === 'home') renderHome(); else renderDetail();
  }
  $('#langBtn').addEventListener('click', function () { lang = lang === 'el' ? 'en' : 'el'; localStorage.setItem('lang', lang); render(); });
  $('#themeBtn').addEventListener('click', function () {
    var n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = n; localStorage.setItem('theme', n); applyStatic();
  });

  function fetchJSON(u, fallback) {
    return fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function (e) { var f = fallback && fallback(); if (f) return f; throw e; });
  }
  var CT = window.CT_DATA || null;

  /* ---------- gallery ---------- */
  function chip(label, pressed, fn) {
    var b = el('button', 'chip', label); b.type = 'button'; b.setAttribute('aria-pressed', pressed); b.addEventListener('click', fn); return b;
  }
  function renderHome() {
    var cf = $('#catFilters'); cf.textContent = '';
    ['all', 'report', 'thesis', 'proposal'].forEach(function (c) {
      cf.appendChild(chip(t(c), state.cat === c, function () { state.cat = c; renderHome(); }));
    });
    var lf = $('#langFilters'); lf.textContent = '';
    ['all', 'el', 'en'].forEach(function (l) {
      lf.appendChild(chip(l === 'all' ? t('all') : LANGNAME[lang][l], state.lng === l, function () { state.lng = l; renderHome(); }));
    });
    var q = state.q.trim().toLowerCase();
    var list = data.filter(function (x) {
      if (state.cat !== 'all' && x.category !== state.cat) return false;
      if (state.lng !== 'all' && x.languages.indexOf(state.lng) < 0) return false;
      if (!q) return true;
      var hay = [x.title.el, x.title.en, x.description.el, x.description.en].concat(x.tags).join(' ').toLowerCase();
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
    });
    var g = $('#grid'); g.textContent = '';
    list.forEach(function (x) {
      var a = el('a', 'card'); a.href = 'template.html?id=' + encodeURIComponent(x.id);
      var th = el('div', 'thumb'), p = el('div', 'paper'); p.style.setProperty('--c', COLORS[x.category] || '#555');
      for (var i = 0; i < 9; i++) p.appendChild(document.createElement('i'));
      th.appendChild(p); a.appendChild(th);
      var b = el('div', 'body');
      b.appendChild(el('span', 'badge', t(x.category)));
      b.appendChild(el('h3', null, x.title[lang]));
      b.appendChild(el('p', null, x.description[lang]));
      a.appendChild(b); g.appendChild(a);
    });
    $('#count').textContent = t('count')(list.length);
    $('#empty').hidden = list.length > 0;
  }

  /* ---------- details ---------- */
  var rendered = false;
  function renderDetail() {
    if (!current) return;
    var x = current, base = 'templates/' + x.id + '/';
    document.title = x.title[lang] + ' – CTemplates';
    $('#cat').textContent = t(x.category);
    $('#title').textContent = x.title[lang];
    $('#desc').textContent = x.description[lang];
    var dl = $('#dl'); dl.href = base + x.file; dl.setAttribute('download', x.file);
    var m = $('#meta'); m.textContent = '';
    [[t('mFormat'), x.format.toUpperCase()], [t('mPaper'), x.paper], [t('mLang'), x.languages.length > 1 ? t('bilingual') : LANGNAME[lang][x.languages[0]]], [t('mVer'), x.version], [t('mUpd'), x.updated]].forEach(function (r) {
      m.appendChild(el('dt', null, r[0])); m.appendChild(el('dd', null, r[1]));
    });
    var s = $('#sections'); s.textContent = '';
    x.sections.forEach(function (sec) { s.appendChild(el('li', null, sec[lang])); });
    var tg = $('#tags'); tg.textContent = '';
    x.tags.forEach(function (k) { tg.appendChild(el('span', 'tag', k)); });
    if (!rendered) { rendered = true; loadPreview(base + x.file); }
  }
  function loadPreview(url) {
    var stage = $('#stage');
    fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (blob) {
      stage.textContent = '';
      return docx.renderAsync(blob, stage, null, { className: 'docx', inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false });
    }).then(function () { fit(); window.addEventListener('resize', fit); })
      .catch(function () { stage.textContent = ''; stage.appendChild(el('p', 'muted', t(location.protocol === 'file:' ? 'needServer' : 'failed'))); });
  }
  function fit() { // scale pages down on narrow screens
    var stage = $('#stage'), sec = stage.querySelector('section.docx');
    if (!sec) return;
    sec.parentNode.style.zoom = ''; 
    var w = sec.offsetWidth, avail = stage.clientWidth - 32;
    sec.parentNode.style.zoom = w > avail ? (avail / w).toFixed(3) : '';
  }

  /* ---------- boot ---------- */
  if (document.body.dataset.page === 'home') {
    $('#q').addEventListener('input', function (e) { state.q = e.target.value; renderHome(); });
    fetchJSON('data/templates.json', function () { return CT && { templates: CT.index }; }).then(function (j) { data = j.templates; render(); }).catch(function () { render(); $('#empty').hidden = false; });
  } else {
    var id = new URLSearchParams(location.search).get('id');
    fetchJSON('templates/' + encodeURIComponent(id || '') + '/template.json', function () { return CT && CT.details[id]; }).then(function (j) { current = j; render(); })
      .catch(function () { render(); $('#stage').textContent = ''; $('#stage').appendChild(el('p', 'muted', t('notFound'))); });
  }
})();
