/** Fetches everything for a picked song in parallel with per-source status. */
import type { LrcTrack } from './lrclib';
import { lookupBpm, searchSongsterr, searchUg, fetchUgTab, type BpmInfo, type SongsterrHit } from './proxy';
import type { Result, ServiceConfig } from './types';

export type SourceId = 'lyrics' | 'bpm' | 'songsterr' | 'chords';

export interface Gathered {
  lyrics?: Result<string>;
  bpm?: Result<BpmInfo>;
  songsterr?: Result<SongsterrHit>;
  chords?: Result<{ text: string; capo?: number; tuning?: string; key?: string; url: string }>;
}

export async function gather(
  track: { title: string; artist: string; lrc?: LrcTrack },
  cfg: ServiceConfig,
  onStatus: (id: SourceId, r: Result<unknown>) => void,
): Promise<Gathered> {
  const out: Gathered = {};
  const q = `${track.artist} ${track.title}`;
  const lc = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const tasks: Promise<void>[] = [];
  const run = <T>(id: SourceId, p: Promise<Result<T>>, assign: (r: Result<T>) => void) =>
    tasks.push(
      p.then((r) => {
        assign(r);
        onStatus(id, r);
      }),
    );

  run<string>(
    'lyrics',
    Promise.resolve(
      track.lrc
        ? track.lrc.plain
          ? { status: 'found' as const, data: track.lrc.plain }
          : { status: 'not_found' as const }
        : { status: 'not_found' as const },
    ),
    (r) => (out.lyrics = r),
  );
  run('bpm', lookupBpm(track.title, track.artist, cfg), (r) => (out.bpm = r));
  run<SongsterrHit>(
    'songsterr',
    searchSongsterr(q, cfg).then((r) => {
      if (r.status !== 'found') return { status: r.status, error: r.error } as Result<SongsterrHit>;
      const best =
        r.data!.find((h) => lc(h.title) === lc(track.title) && lc(h.artist).includes(lc(track.artist))) ??
        r.data!.find((h) => lc(h.title) === lc(track.title));
      return best ? { status: 'found', data: best } : { status: 'not_found' };
    }),
    (r) => (out.songsterr = r),
  );
  run(
    'chords',
    searchUg(q, cfg).then(async (r): Promise<Result<NonNullable<Gathered['chords']>['data']>> => {
      if (r.status !== 'found') return { status: r.status, error: r.error };
      const hits = r
        .data!.filter((h) => h.type === 'Chords' && lc(h.title) === lc(track.title))
        .sort((a, b) => b.rating * Math.log(b.votes + 2) - a.rating * Math.log(a.votes + 2));
      if (!hits.length) return { status: 'not_found' };
      const t = await fetchUgTab(hits[0].url, cfg);
      return t.status === 'found' ? { status: 'found', data: { ...t.data!, url: hits[0].url } } : { status: t.status, error: t.error };
    }),
    (r) => (out.chords = r as Gathered['chords']),
  );
  await Promise.all(tasks);
  return out;
}

/** GetSongBPM requires a visible credit link. */
export const GETSONGBPM_CREDIT = { text: 'BPM data by GetSongBPM', url: 'https://getsongbpm.com' };
