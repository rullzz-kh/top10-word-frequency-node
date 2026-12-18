// Top-10 word frequency, least CPU: one pass over the raw bytes, no string
// allocated per word. A word of up to 11 lowercase letters is encoded exactly
// as a base-27 integer (digits 1-26, value < 27^11 < 2^53), which is the key
// in a small open-addressing table held in typed arrays. Longer words use the
// same table, with a byte comparison whenever their (rounded) key matches.
// Only the ten winning words are ever decoded to strings.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

function solve(buf) {
  const n = buf.length;
  let cap = 1024;
  while (cap < n / 32) cap <<= 1;
  let mask = cap - 1;
  let counts = new Int32Array(cap);
  let starts = new Int32Array(cap);
  let keys = new Float64Array(cap);
  let slots = new Int32Array(cap); // slot of each distinct word, in insert order
  let slotsLen = 0;

  const grow = () => {
    const oldCounts = counts, oldStarts = starts, oldKeys = keys, oldSlots = slots, oldLen = slotsLen;
    cap <<= 1; mask = cap - 1;
    counts = new Int32Array(cap); starts = new Int32Array(cap);
    keys = new Float64Array(cap); slots = new Int32Array(cap); slotsLen = 0;
    for (let k = 0; k < oldLen; k++) {
      const o = oldSlots[k], f = oldKeys[o];
      let idx = (f | 0) & mask;
      while (counts[idx]) idx = (idx + 1) & mask;
      counts[idx] = oldCounts[o]; starts[idx] = oldStarts[o]; keys[idx] = f;
      slots[slotsLen++] = idx;
    }
  };

  let i = 0;
  while (i < n) {
    while (i < n && buf[i] <= 32) i++;       // skip whitespace
    if (i >= n) break;
    const s = i;
    let f = 0;
    while (i < n && buf[i] > 32) { f = f * 27 + (buf[i] - 96); i++; }
    const len = i - s;
    // The key's low bits are set by the word's last letters: a good spread
    // for generated vocabularies, and no multiply on the hot path.
    let idx = (f | 0) & mask;
    for (;;) {
      if (!counts[idx]) {
        if (slotsLen * 10 > cap * 7) { grow(); idx = (f | 0) & mask; continue; }
        counts[idx] = 1; starts[idx] = s; keys[idx] = f; slots[slotsLen++] = idx;
        break;
      }
      if (keys[idx] === f) {
        if (len <= 11) { counts[idx]++; break; }
        // Long word: the float key may have rounded, so confirm the bytes.
        const st = starts[idx];
        let same = st + len >= n || buf[st + len] <= 32;
        if (same) for (let j = 0; j < len; j++) if (buf[st + j] !== buf[s + j]) { same = false; break; }
        if (same) { counts[idx]++; break; }
      }
      idx = (idx + 1) & mask;
    }
    if (i < n && buf[i] <= 32) i++; // most separators are a single space
  }

  // Select the top 10: count descending, then word lexicographically ascending.
  const lenAt = (s) => { let e = s; while (e < n && buf[e] > 32) e++; return e - s; };
  const tc = new Int32Array(10), ts = new Int32Array(10), tl = new Int32Array(10);
  let tn = 0;
  for (let k = 0; k < slotsLen; k++) {
    const idx = slots[k], c = counts[idx];
    if (tn === 10 && c < tc[9]) continue;
    const a = starts[idx];
    let al = -1; // candidate length, measured only if a tie or insertion needs it
    let pos = tn;
    for (let t = 0; t < tn; t++) {
      if (c > tc[t]) { pos = t; break; }
      if (c === tc[t]) {
        if (al < 0) al = lenAt(a);
        const b = ts[t], bl = tl[t];
        let cmp = 0; const m = al < bl ? al : bl;
        for (let j = 0; j < m; j++) if (buf[a + j] !== buf[b + j]) { cmp = buf[a + j] - buf[b + j]; break; }
        if (!cmp) cmp = al - bl;
        if (cmp < 0) { pos = t; break; }
      }
    }
    if (pos < 10) {
      const lim = tn < 9 ? tn : 9;
      for (let t = lim; t > pos; t--) { tc[t] = tc[t - 1]; ts[t] = ts[t - 1]; tl[t] = tl[t - 1]; }
      tc[pos] = c; ts[pos] = a; tl[pos] = al < 0 ? lenAt(a) : al;
      if (tn < 10) tn++;
    }
  }
  let out = '';
  for (let t = 0; t < tn; t++) {
    const s = ts[t];
    out += buf.toString('ascii', s, s + tl[t]) + ' ' + tc[t] + '\n';
  }
  return out;
}

let files = null;
try { files = readdirSync('/input').filter((name) => name.endsWith('.in')); } catch { files = null; }
if (files && files.length) {
  for (const name of files) {
    writeFileSync('/output/' + name.slice(0, -3) + '.out', solve(readFileSync('/input/' + name)));
  }
} else {
  process.stdout.write(solve(readFileSync(0)));
}
