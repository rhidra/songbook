/** LRCLIB: lyrics. Direct from the browser, proxy fallback. https://lrclib.net/docs */
import { guarded, type Result, type ServiceConfig } from './types';

export interface LrcTrack {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  plain: string;
  synced?: string;
  instrumental: boolean;
}

const BASE = 'https://lrclib.net';

/** LRCLIB titles are sometimes "Artist-Title" or "Artist - Title". */
export function cleanTitle(title: string, artist: string): string {
  const t = title.trim();
  const a = artist.trim();
  if (a && t.toLowerCase().startsWith(a.toLowerCase())) {
    const rest = t.slice(a.length).replace(/^\s*[-–—:]\s*/, '');
    if (rest && rest !== t.slice(a.length)) return rest;
  }
  return t;
}

function norm(r: any): LrcTrack {
  return {
    id: r.id,
    title: cleanTitle(r.trackName ?? r.name ?? '', r.artistName ?? ''),
    artist: r.artistName ?? '',
    album: r.albumName ?? '',
    duration: Math.round(r.duration ?? 0),
    plain: r.plainLyrics ?? '',
    synced: r.syncedLyrics ?? undefined,
    instrumental: !!r.instrumental,
  };
}

async function getJson(url: string, f: typeof fetch, signal: AbortSignal) {
  const res = await f(url, { signal, headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return res.json();
}

export function searchLrclib(q: string, cfg: ServiceConfig = {}): Promise<Result<LrcTrack[]>> {
  const f = cfg.fetch ?? fetch;
  return guarded(async (signal) => {
    const path = `/api/search?q=${encodeURIComponent(q)}`;
    let json: any[] | null;
    try {
      json = await getJson(BASE + path, f, signal);
    } catch (e) {
      // CORS or network failure: retry through the proxy when configured
      if (!cfg.proxyUrl || signal.aborted) throw e;
      json = await getJson(`${cfg.proxyUrl.replace(/\/$/, '')}/lrclib${path}`, f, signal);
    }
    return (json ?? [])
      .map(norm)
      .filter((t) => !t.instrumental)
      .slice(0, 15);
  });
}
