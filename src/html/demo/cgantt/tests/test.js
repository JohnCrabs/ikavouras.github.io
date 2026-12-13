/* Run with: node --test tests/test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../js/model.js');
require('../js/themes.js');
require('../js/chart.js');
require('../js/tables.js');
require('../js/example.js');
const CG = globalThis.CG;

test('parses and merges month ranges', () => {
  assert.deepStrictEqual(CG.parseMonths('M13-M18, 1-6, 7').segments, [[1, 7], [13, 18]]);
  assert.ok(CG.parseMonths('6-1').error);
  assert.ok(CG.parseMonths('abc').error);
  assert.deepStrictEqual(CG.parseMonths('').segments, []);
});

test('example project has no validation issues', () => {
  assert.deepStrictEqual(CG.validate(CG.exampleProject()), []);
});

test('flags out-of-range and missing values', () => {
  const d = CG.exampleProject();
  d.wps[0].tasks[0].months = '1-40';
  d.wps[1].deliverables[0].month = '';
  const text = CG.validate(d).filter(i => i.level === 'error').map(i => i.text).join(' ');
  assert.match(text, /T1\.1: runs past/);
  assert.match(text, /D2\.1: no valid due month/);
});

test('normalize round-trips and rejects other files', () => {
  const d = CG.exampleProject();
  assert.deepStrictEqual(CG.normalize(JSON.parse(JSON.stringify(d))), d);
  assert.throws(() => CG.normalize({ hello: 1 }));
});

test('chart renders for every page size and extreme durations, escaping user text', () => {
  for (const page of Object.keys(CG.PAGES)) {
    for (const duration of [1, 12, 36, 120]) {
      const d = CG.exampleProject();
      d.display.page = page;
      d.project.duration = duration;
      d.wps[0].title = '<script>&"';
      const { svg, height } = CG.buildChart(d);
      assert.ok(height > 0);
      assert.ok(!svg.includes('<script>'));
      assert.ok(!/NaN|undefined|Infinity/.test(svg), `${page}/${duration}`);
    }
  }
  assert.ok(CG.buildChart(CG.emptyProject()).svg.startsWith('<svg'));
});

test('ignores an incomplete start date', () => {
  const d = CG.exampleProject();
  d.project.start = '20';
  assert.ok(!/NaN|undefined/.test(CG.buildChart(d).svg));
});

test('every theme and option value renders', () => {
  const d = CG.exampleProject();
  const check = label => assert.ok(!/NaN|undefined|Infinity/.test(CG.buildChart(d).svg), label);
  for (const id of Object.keys(CG.THEMES)) {
    d.display.theme = id;
    d.display.custom = {};
    check(id);
    assert.deepStrictEqual(Object.keys(CG.cleanCustom(CG.THEMES[id])).sort(), [...Object.keys(CG.THEME_OPTIONS), 'palette'].sort(), id);
  }
  for (const [key, opt] of Object.entries(CG.THEME_OPTIONS)) {
    for (const value of opt.values ? Object.keys(opt.values) : opt.color ? ['#abcdef'] : opt.toggle ? [true, false] : [opt.min, opt.max]) {
      d.display.custom = { [key]: value };
      check(`${key}=${value}`);
    }
  }
});

test('adjustments override the theme and survive saving; bad values are dropped', () => {
  const d = CG.exampleProject();
  d.display.theme = 'europe';
  d.display.custom = { milestoneColor: '#12ab34', corners: 'pill' };
  const loaded = CG.normalize(JSON.parse(JSON.stringify(d)));
  assert.deepStrictEqual(loaded.display, d.display);
  assert.ok(CG.buildChart(loaded).svg.includes('#12ab34'));
  d.display.theme = 'nope';
  d.display.custom = { milestoneColor: '"><script>', font: 'toString', barSize: 'x', palette: ['red'] };
  const cleaned = CG.normalize(d).display;
  assert.strictEqual(cleaned.theme, 'classic');
  assert.deepStrictEqual(cleaned.custom, {});
});

test('a project saved before themes existed loads as Classic', () => {
  const d = CG.exampleProject();
  delete d.display.theme;
  delete d.display.custom;
  assert.strictEqual(CG.normalize(d).display.theme, 'classic');
});

test('one colour for all work packages overrides palette and own colours', () => {
  const d = CG.exampleProject();
  d.wps[1].color = '#ff0000';
  d.display.oneColor = true;
  const all = () => d.wps.map((wp, i) => CG.barColor(d.display, wp, i));
  assert.deepStrictEqual(new Set(all()), new Set([CG.THEMES.classic.palette[0]]));
  d.display.oneColorValue = '#123456';
  assert.deepStrictEqual(new Set(all()), new Set(['#123456']));
  assert.ok(!CG.buildChart(d).svg.includes('#ff0000'));
  assert.strictEqual(CG.normalize(JSON.parse(JSON.stringify(d))).display.oneColorValue, '#123456');
  d.display.oneColor = false;
  assert.strictEqual(all()[1], '#ff0000');
});

test('tables total person-months and guard CSV formulas', () => {
  const d = CG.exampleProject();
  const tables = CG.buildTables(d);
  const sum = d.wps.reduce((s, w) => s + CG.wpPM(w), 0);
  assert.strictEqual(tables[0].foot[4], sum);
  assert.strictEqual(tables[4].foot.at(-1), sum);
  d.wps[0].title = '=HYPERLINK("x")';
  assert.ok(CG.tableCSV(CG.buildTables(d)[0]).includes(`"'=HYPERLINK(""x"")"`));
});
