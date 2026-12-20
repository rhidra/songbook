/** Instant, typo-tolerant client-side search. */

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
const tokens = (s: string) => fold(s).split(/\s+/).filter(Boolean);

export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let prev2: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function tokenScore(q: string, words: string[]): number {
  let best = 0;
  const allow = q.length <= 3 ? 0 : q.length <= 6 ? 1 : 2;
  for (const w of words) {
    if (w === q) best = Math.max(best, 3);
    else if (w.startsWith(q)) best = Math.max(best, 2.5);
    else if (q.length > 2 && w.includes(q)) best = Math.max(best, 1.5);
    else if (allow && editDistance(q, w.slice(0, Math.max(q.length, 1) + allow), allow) <= allow) best = Math.max(best, 1.2);
    else if (allow && editDistance(q, w, allow) <= allow) best = Math.max(best, 1);
  }
  return best;
}

export interface Searchable {
  title: string;
  artist: string;
  lyrics?: string;
}

/** Returns a score > 0 when every query token matches somewhere. Higher is better. */
export function searchScore(query: string, item: Searchable): number {
  const qs = tokens(query);
  if (!qs.length) return 1;
  const title = tokens(item.title);
  const artist = tokens(item.artist);
  const lyrics = item.lyrics ? [...new Set(tokens(item.lyrics))] : [];
  let total = 0;
  for (const q of qs) {
    const s = Math.max(tokenScore(q, title) * 3, tokenScore(q, artist) * 2, tokenScore(q, lyrics));
    if (s === 0) return 0;
    total += s;
  }
  return total;
}

export function search<T extends Searchable>(query: string, items: T[]): T[] {
  if (!tokens(query).length) return items;
  return items
    .map((it) => ({ it, s: searchScore(query, it) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it);
}
