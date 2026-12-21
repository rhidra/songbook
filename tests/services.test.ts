import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { searchLrclib, cleanTitle } from '../src/services/lrclib';
import { lookupBpm, searchSongsterr, searchUg, fetchUgTab, ugToPlain } from '../src/services/proxy';
import { gather } from '../src/services/gather';
import { guarded } from '../src/services/types';
import { openDb, cachedLookup } from '../src/data/cache/db';

const json = (b: unknown, status = 200) => Response.json(b, { status });

describe('adapters', () => {
  it('LRCLIB: normalises results, drops instrumentals', async () => {
    const f = (async () =>
      json([
        {
          id: 1,
          trackName: 'Wonderwall',
          artistName: 'Oasis',
          albumName: 'Morning Glory',
          duration: 258.4,
          plainLyrics: 'x',
          syncedLyrics: '[00:01.00] x',
        },
        { id: 2, trackName: 'Inst', instrumental: true },
      ])) as any;
    const r = await searchLrclib('wonderwall', { fetch: f });
    expect(r.status).toBe('found');
    expect(r.data).toHaveLength(1);
    expect(r.data![0]).toMatchObject({ id: 1, title: 'Wonderwall', duration: 258, synced: '[00:01.00] x' });
  });
  it('LRCLIB: falls back to the proxy when the direct call fails (CORS)', async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      if (u.startsWith('https://lrclib.net')) throw new TypeError('CORS');
      return json([{ id: 3, trackName: 'T', artistName: 'A' }]);
    }) as any;
    const r = await searchLrclib('t', { fetch: f, proxyUrl: 'https://p.example/' });
    expect(r.status).toBe('found');
    expect(urls[1]).toBe('https://p.example/lrclib/api/search?q=t');
  });
  it('LRCLIB: not found and error statuses', async () => {
    expect((await searchLrclib('x', { fetch: (async () => json([])) as any })).status).toBe('not_found');
    expect((await searchLrclib('x', { fetch: (async () => json({}, 500)) as any })).status).toBe('error');
  });
  it('times out slow sources after the budget', async () => {
    const r = await guarded((signal) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))), 20);
    expect(r).toMatchObject({ status: 'error', error: 'timed out' });
  });
  it('proxy adapters need a proxy and degrade to error', async () => {
    expect((await lookupBpm('a', 'b', {})).status).toBe('error');
    expect(
      (
        await searchSongsterr('q', {
          proxyUrl: 'https://p',
          fetch: (async () => json([{ id: 1, title: 'T', artist: 'A', url: 'u' }])) as any,
        })
      ).status,
    ).toBe('found');
    expect((await searchUg('q', { proxyUrl: 'https://p', fetch: (async () => json({}, 404)) as any })).status).toBe('not_found');
  });
  it('UG markup is flattened keeping column alignment', () => {
    expect(ugToPlain('[Verse 1]\r\n[ch]Am[/ch]   [ch]C[/ch]\nhello world')).toBe('[Verse 1]\nAm   C\nhello world');
    expect(ugToPlain('[tab]e|--0--|[/tab]')).toBe('e|--0--|');
  });
  it('fetches UG tab content via the proxy', async () => {
    const f = (async () => json({ content: '[ch]G[/ch]  [ch]D[/ch]\nhi', capo: 2, tuning: 'E A D G B E' })) as any;
    const r = await fetchUgTab('https://tabs.ultimate-guitar.com/tab/x', { proxyUrl: 'https://p', fetch: f });
    expect(r.data).toMatchObject({ text: 'G  D\nhi', capo: 2 });
  });
  it('gather reports per-source status and picks the best chord sheet', async () => {
    const f = (async (u: string) => {
      if (u.includes('/gsb/')) return json({ tempo: 87, key: 'F#m', time: '4/4' });
      if (u.includes('/songsterr/')) return json([{ id: 1, title: 'Wonderwall', artist: 'Oasis', url: 'https://songsterr/x' }]);
      if (u.includes('/ug/search'))
        return json([
          { id: 1, title: 'Wonderwall', artist: 'Oasis', url: 'https://tabs.ultimate-guitar.com/a', rating: 4, votes: 10, type: 'Chords' },
          { id: 2, title: 'Wonderwall', artist: 'Oasis', url: 'https://tabs.ultimate-guitar.com/b', rating: 5, votes: 900, type: 'Chords' },
          { id: 3, title: 'Wonderwall', artist: 'Oasis', url: 'https://tabs.ultimate-guitar.com/t', rating: 5, votes: 999, type: 'Tab' },
        ]);
      if (u.includes('/ug/tab')) return json({ content: '[ch]C[/ch]\nhi' });
      throw new Error('unexpected ' + u);
    }) as any;
    const seen: string[] = [];
    const g = await gather(
      {
        title: 'Wonderwall',
        artist: 'Oasis',
        lrc: { id: 1, title: 'Wonderwall', artist: 'Oasis', album: '', duration: 1, plain: 'lyrics', instrumental: false },
      },
      { proxyUrl: 'https://p', fetch: f },
      (id, r) => seen.push(id + ':' + r.status),
    );
    expect(g.bpm?.data?.tempo).toBe(87);
    expect(g.songsterr?.data?.url).toBe('https://songsterr/x');
    expect(g.chords?.data?.url).toBe('https://tabs.ultimate-guitar.com/b');
    expect(seen.sort()).toEqual(['bpm:found', 'chords:found', 'lyrics:found', 'songsterr:found']);
  });
});

describe('lookup cache', () => {
  it('serves repeat lookups from IndexedDB without calling again', async () => {
    const db = await openDb('cache-test');
    let calls = 0;
    const fn = async () => {
      calls++;
      return { v: 1 };
    };
    await cachedLookup(db, 'k', fn);
    await cachedLookup(db, 'k', fn);
    expect(calls).toBe(1);
    await cachedLookup(
      db,
      'k2',
      async () => {
        calls++;
        return { v: 0 };
      },
      () => false,
    );
    await cachedLookup(
      db,
      'k2',
      async () => {
        calls++;
        return { v: 0 };
      },
      () => false,
    );
    expect(calls).toBe(3); // negative results are not cached
  });
});

describe('cleanTitle', () => {
  it('strips an "Artist-" prefix from LRCLIB titles', () => {
    expect(cleanTitle('Oasis-Wonderwall', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Oasis - Wonderwall', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Wonderwall', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Oasis', 'Oasis')).toBe('Oasis');
    expect(cleanTitle('Oasisis', 'Oasis')).toBe('Oasisis');
    expect(cleanTitle('Oasis  Wonderwall', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Oasis - Wonderwall (Official Video)', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Wonderwall (Remastered 2014)', 'Oasis')).toBe('Wonderwall');
    expect(cleanTitle('Wonderwall (Acoustic)', 'Oasis')).toBe('Wonderwall (Acoustic)');
  });
});
