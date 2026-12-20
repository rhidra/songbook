/** Line-based three-way merge (diff3 style) using LCS anchors. Pure. */

export type Region = { type: 'ok'; lines: string[] } | { type: 'conflict'; base: string[]; mine: string[]; theirs: string[] };

export interface MergeResult {
  clean: boolean;
  text: string;
  regions: Region[];
}

function lcsPairs(a: string[], b: string[]): Map<number, number> {
  const n = a.length;
  const m = b.length;
  // trim common prefix/suffix to keep the DP table small
  let s = 0;
  while (s < n && s < m && a[s] === b[s]) s++;
  let e = 0;
  while (e < n - s && e < m - s && a[n - 1 - e] === b[m - 1 - e]) e++;
  const out = new Map<number, number>();
  for (let i = 0; i < s; i++) out.set(i, i);
  const an = n - s - e;
  const bn = m - s - e;
  if (an > 0 && bn > 0) {
    const w = bn + 1;
    const t = new Uint32Array((an + 1) * w);
    for (let i = an - 1; i >= 0; i--)
      for (let j = bn - 1; j >= 0; j--)
        t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0;
    let j = 0;
    while (i < an && j < bn) {
      if (a[s + i] === b[s + j]) {
        out.set(s + i, s + j);
        i++;
        j++;
      } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
      else j++;
    }
  }
  for (let i = 0; i < e; i++) out.set(n - e + i, m - e + i);
  return out;
}

const eq = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);

export function merge3(baseText: string, mineText: string, theirsText: string): MergeResult {
  if (mineText === theirsText) return { clean: true, text: mineText, regions: [{ type: 'ok', lines: mineText.split('\n') }] };
  if (baseText === mineText) return { clean: true, text: theirsText, regions: [{ type: 'ok', lines: theirsText.split('\n') }] };
  if (baseText === theirsText) return { clean: true, text: mineText, regions: [{ type: 'ok', lines: mineText.split('\n') }] };
  const base = baseText.split('\n');
  const mine = mineText.split('\n');
  const theirs = theirsText.split('\n');
  const ma = lcsPairs(base, mine);
  const mb = lcsPairs(base, theirs);
  const regions: Region[] = [];
  let bi = 0;
  let ai = 0;
  let ti = 0;
  const flush = (bEnd: number, aEnd: number, tEnd: number) => {
    const B = base.slice(bi, bEnd);
    const A = mine.slice(ai, aEnd);
    const T = theirs.slice(ti, tEnd);
    if (!B.length && !A.length && !T.length) return;
    if (eq(A, B)) regions.push({ type: 'ok', lines: T });
    else if (eq(T, B) || eq(A, T)) regions.push({ type: 'ok', lines: A });
    else regions.push({ type: 'conflict', base: B, mine: A, theirs: T });
  };
  for (let i = 0; i < base.length; i++) {
    const a = ma.get(i);
    const t = mb.get(i);
    if (a === undefined || t === undefined) continue;
    flush(i, a, t);
    regions.push({ type: 'ok', lines: [base[i]] });
    bi = i + 1;
    ai = a + 1;
    ti = t + 1;
  }
  flush(base.length, mine.length, theirs.length);
  // coalesce adjacent ok regions
  const merged: Region[] = [];
  for (const r of regions) {
    const last = merged[merged.length - 1];
    if (r.type === 'ok' && last?.type === 'ok') last.lines = [...last.lines, ...r.lines];
    else merged.push(r.type === 'ok' ? { type: 'ok', lines: [...r.lines] } : r);
  }
  const clean = merged.every((r) => r.type === 'ok');
  const text = merged
    .map((r) => (r.type === 'ok' ? r.lines.join('\n') : ['<<<<<<< mine', ...r.mine, '=======', ...r.theirs, '>>>>>>> theirs'].join('\n')))
    .join('\n');
  return { clean, text, regions: merged };
}

/** Side-by-side rows for the conflict screen. */
export interface DiffRow {
  mine: string;
  theirs: string;
  differs: boolean;
}

export function sideBySide(mine: string, theirs: string): DiffRow[] {
  const a = mine.split('\n');
  const b = theirs.split('\n');
  const m = lcsPairs(a, b);
  const rows: DiffRow[] = [];
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    const k = m.get(i);
    if (k === undefined) {
      rows.push({ mine: a[i], theirs: '', differs: true });
      continue;
    }
    while (j < k) rows.push({ mine: '', theirs: b[j++], differs: true });
    rows.push({ mine: a[i], theirs: b[k], differs: false });
    j = k + 1;
  }
  while (j < b.length) rows.push({ mine: '', theirs: b[j++], differs: true });
  return rows;
}
