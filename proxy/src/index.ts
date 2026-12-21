/**
 * Songbook proxy (Cloudflare Worker). Stateless: no storage, no logging of
 * request bodies. Allowlisted upstream hosts only; Origin must match.
 *
 * Routes
 *   GET /lrclib/api/...            → https://lrclib.net/api/...
 *   GET /gsb/song?title=&artist=   → GetSongBPM search + song (key kept as secret)
 *   GET /songsterr/search?q=       → Songsterr song search (+ page URL)
 *   GET /ug/search?q=              → Ultimate Guitar search results (JSON)
 *   GET /ug/tab?url=               → Ultimate Guitar tab content (JSON)
 */
interface Env {
  ALLOWED_ORIGINS: string;
  GETSONGBPM_KEY?: string;
}

const UPSTREAM_HOSTS = new Set([
  'lrclib.net',
  'api.getsong.co',
  'www.songsterr.com',
  'www.ultimate-guitar.com',
  'tabs.ultimate-guitar.com',
]);
const UA = 'SongbookPWA/0.1 (personal songbook)';

function cors(origin: string | null, env: Env): Record<string, string> | null {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  };
}

const json = (data: unknown, headers: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  });

async function upstream(url: string, accept = 'application/json'): Promise<Response> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !UPSTREAM_HOSTS.has(u.hostname)) throw new Error('host not allowed');
  return fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow' });
}

const decodeEntities = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Ultimate Guitar embeds page state as JSON in <div class="js-store" data-content="...">. */
async function ugStore(url: string): Promise<any | null> {
  const res = await upstream(url, 'text/html');
  if (!res.ok) return null;
  const html = await res.text();
  const m = /class="js-store"[^>]*data-content="([^"]*)"/.exec(html) ?? /data-content="([^"]*)"[^>]*class="js-store"/.exec(html);
  if (!m) return null;
  try {
    return JSON.parse(decodeEntities(m[1]));
  } catch {
    return null;
  }
}

function normaliseKey(k?: string): string | undefined {
  if (!k) return undefined;
  return k
    .replace('♯', '#')
    .replace('♭', 'b')
    .replace(/\s*(minor|min)/i, 'm')
    .replace(/\s*major/i, '')
    .trim();
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const headers = cors(origin, env);
    if (!headers) return new Response('Forbidden origin', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers });
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p.startsWith('/lrclib/api/')) {
        const r = await upstream('https://lrclib.net' + p.slice('/lrclib'.length) + url.search);
        return new Response(r.body, { status: r.status, headers: { ...headers, 'Content-Type': 'application/json' } });
      }

      if (p === '/gsb/song') {
        if (!env.GETSONGBPM_KEY) return json({ error: 'GETSONGBPM_KEY is not set on the Worker' }, headers, 501);
        const title = url.searchParams.get('title') ?? '';
        const artist = url.searchParams.get('artist') ?? '';
        const search = await (
          await upstream(
            `https://api.getsong.co/search/?api_key=${env.GETSONGBPM_KEY}&type=both&lookup=${encodeURIComponent(`song:${title} artist:${artist}`)}`,
          )
        ).json<any>();
        const hit = Array.isArray(search?.search) ? search.search[0] : null;
        if (!hit?.id) return json(null, headers, 404);
        const song = (await (await upstream(`https://api.getsong.co/song/?api_key=${env.GETSONGBPM_KEY}&id=${hit.id}`)).json<any>())?.song;
        if (!song) return json(null, headers, 404);
        return json(
          {
            tempo: song.tempo ? Number(song.tempo) : undefined,
            key: normaliseKey(song.key_of),
            time: song.time_sig,
            sourceUrl: song.song_uri,
          },
          headers,
        );
      }

      if (p === '/songsterr/search') {
        const r = await upstream(`https://www.songsterr.com/api/songs?pattern=${encodeURIComponent(url.searchParams.get('q') ?? '')}`);
        if (!r.ok) return json(null, headers, 404);
        const list = (await r.json<any[]>()).slice(0, 10).map((s) => ({
          id: s.songId ?? s.id,
          title: s.title,
          artist: typeof s.artist === 'string' ? s.artist : s.artist?.name,
          url: `https://www.songsterr.com/a/wsa/${(s.artist?.name ?? s.artist ?? '')
            .toString()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}-${String(s.title)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}-tab-s${s.songId ?? s.id}`,
        }));
        return json(list, headers);
      }

      if (p === '/ug/search') {
        const store = await ugStore(
          `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(url.searchParams.get('q') ?? '')}`,
        );
        const results = store?.store?.page?.data?.results;
        if (!Array.isArray(results)) return json(null, headers, 404);
        return json(
          results
            .filter((r: any) => r.tab_url)
            .map((r: any) => ({
              id: r.id,
              title: r.song_name,
              artist: r.artist_name,
              url: r.tab_url,
              rating: r.rating ?? 0,
              votes: r.votes ?? 0,
              type: r.type,
            })),
          headers,
        );
      }

      if (p === '/ug/tab') {
        const target = url.searchParams.get('url') ?? '';
        if (new URL(target).hostname !== 'tabs.ultimate-guitar.com') return new Response('Bad url', { status: 400, headers });
        const store = await ugStore(target);
        const tv = store?.store?.page?.data?.tab_view;
        const content = tv?.wiki_tab?.content;
        if (!content) return json(null, headers, 404);
        return json({ content, capo: tv?.meta?.capo ?? 0, tuning: tv?.meta?.tuning?.value, key: tv?.meta?.tonality }, headers);
      }
      return new Response('Not found', { status: 404, headers });
    } catch (e) {
      return json({ error: (e as Error).message }, headers, 502);
    }
  },
};
