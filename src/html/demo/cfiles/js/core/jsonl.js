/* CFiles — JSON Lines (JSONL / NDJSON): one JSON value per line */
(function () {
  'use strict';
  const J = (CF.jsonl = {});

  /** Parse JSONL into an array. Blank lines are ignored. Throws with the 1-based line number. */
  J.parse = function (text) {
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      if (i === 0 && line.charCodeAt(0) === 0xfeff) line = line.slice(1);
      if (line.trim() === '') continue;
      try {
        out.push(JSON.parse(line));
      } catch (e) {
        const err = new Error(`line ${i + 1}: ${e.message}`);
        err.line = i + 1;
        throw err;
      }
    }
    return out;
  };

  /** Array -> JSONL (one compact JSON value per line). A non-array becomes a single line. */
  J.stringify = function (value, eol = '\n') {
    const arr = Array.isArray(value) ? value : [value];
    return arr.length ? arr.map((v) => JSON.stringify(v === undefined ? null : v)).join(eol) + eol : '';
  };

  /**
   * Content sniffing: at least 2 non-blank lines, each a JSON object or array.
   * (A single line is ordinary JSON.) Checks up to 500 lines for speed.
   */
  J.looks = function (text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length < 2) return false;
    const sample = lines.slice(0, 500);
    for (const l of sample) {
      const t = l.trim();
      if (!((t[0] === '{' && t.endsWith('}')) || (t[0] === '[' && t.endsWith(']')))) return false;
      try { JSON.parse(t); } catch (e) { return false; }
    }
    return true;
  };
})();
