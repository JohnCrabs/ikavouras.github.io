#!/usr/bin/env node
// Scans templates/*/template.json, validates them and writes data/templates.json.
// Usage: node scripts/build-index.js
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'templates');
const CATS = ['report', 'thesis', 'proposal'];
const errors = [];
const items = [];
const details = {};
for (const id of fs.readdirSync(dir)) {
  const jf = path.join(dir, id, 'template.json');
  if (!fs.existsSync(jf)) continue;
  let t;
  try { t = JSON.parse(fs.readFileSync(jf, 'utf8')); } catch (e) { errors.push(`${id}: invalid JSON (${e.message})`); continue; }
  if (t.id !== id) errors.push(`${id}: "id" must equal the folder name`);
  for (const k of ['title', 'description']) if (!t[k] || !t[k].el || !t[k].en) errors.push(`${id}: "${k}" needs el and en`);
  if (!CATS.includes(t.category)) errors.push(`${id}: category must be one of ${CATS.join(', ')}`);
  if (!t.file || !fs.existsSync(path.join(dir, id, t.file))) errors.push(`${id}: file "${t.file}" not found`);
  details[id] = t;
  items.push({ id, category: t.category, languages: t.languages, title: t.title, description: t.description, tags: t.tags || [], updated: t.updated || '' });
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
items.sort((a, b) => a.id.localeCompare(b.id));
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'templates.json'), JSON.stringify({ generated: new Date().toISOString(), templates: items }, null, 2));
// JS copy so the site also works when opened from disk (file://), where fetch() is blocked
fs.writeFileSync(path.join(root, 'data', 'templates.js'), 'window.CT_DATA = ' + JSON.stringify({ index: items, details }) + ';\n');
console.log(`Indexed ${items.length} templates -> data/templates.json, data/templates.js`);
