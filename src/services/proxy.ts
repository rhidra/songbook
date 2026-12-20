/** Adapters that always go through the Cloudflare Worker proxy. */
import { guarded, type Result, type ServiceConfig } from './types';

export interface BpmInfo {
  tempo?: number;
  key?: string;
  time?: string;
  sourceUrl?: string;
}
export interface SongsterrHit {
  id: number;
  title: string;
  artist: string;
  url: string;
  tuning?: string;
}
export interface UgHit {
  id: number;
  title: string;
  artist: string;
  url: string;
  rating: number;
  votes: number;
  type: string;
}

async function viaProxy(cfg: ServiceConfig, path: string, signal: AbortSignal) {
  if (!cfg.proxyUrl) throw new Error('No proxy configured');
  const res = await (cfg.fetch ?? fetch)(cfg.proxyUrl.replace(/\/$/, '') + path, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`proxy ${res.status}`);
  return res.json();
}

const q = encodeURIComponent;

export function lookupBpm(title: string, artist: string, cfg: ServiceConfig): Promise<Result<BpmInfo>> {
  return guarded(async (s) => {
    const j = await viaProxy(cfg, `/gsb/song?title=${q(title)}&artist=${q(artist)}`, s);
    return j ? (j as BpmInfo) : null;
  });
}

export function searchSongsterr(query: string, cfg: ServiceConfig): Promise<Result<SongsterrHit[]>> {
  return guarded(async (s) => (await viaProxy(cfg, `/songsterr/search?q=${q(query)}`, s)) as SongsterrHit[] | null);
}

export function searchUg(query: string, cfg: ServiceConfig): Promise<Result<UgHit[]>> {
  return guarded(async (s) => (await viaProxy(cfg, `/ug/search?q=${q(query)}`, s)) as UgHit[] | null);
}

/** Fetches a Ultimate Guitar chord page and returns the sheet as plain chords-over-lyrics text. */
export function fetchUgTab(
  url: string,
  cfg: ServiceConfig,
): Promise<Result<{ text: string; capo?: number; tuning?: string; key?: string }>> {
  return guarded(async (s) => {
    const j = await viaProxy(cfg, `/ug/tab?url=${q(url)}`, s);
    if (!j?.content) return null;
    return { text: ugToPlain(j.content as string), capo: j.capo || undefined, tuning: j.tuning || undefined, key: j.key || undefined };
  }, 12000);
}

/** UG markup: [ch]Am[/ch] chords, [tab]..[/tab] blocks. Stripping tags keeps column alignment. */
export function ugToPlain(content: string): string {
  return content
    .replace(/\r\n?/g, '\n')
    .replace(/\[\/?ch\]/g, '')
    .replace(/\[\/?tab\]/g, '')
    .replace(/\[\/?(?:b|i)\]/g, '')
    .replace(/&nbsp;/g, ' ');
}
