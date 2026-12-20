export type Status = 'found' | 'not_found' | 'error';
export interface Result<T> {
  status: Status;
  data?: T;
  error?: string;
}

export const TIMEOUT_MS = 6000;

export async function guarded<T>(fn: (signal: AbortSignal) => Promise<T | null>, ms = TIMEOUT_MS): Promise<Result<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const data = await fn(ctl.signal);
    return data === null || data === undefined || (Array.isArray(data) && !data.length)
      ? { status: 'not_found' }
      : { status: 'found', data };
  } catch (e) {
    return { status: 'error', error: ctl.signal.aborted ? 'timed out' : String((e as Error).message ?? e) };
  } finally {
    clearTimeout(timer);
  }
}

export interface ServiceConfig {
  /** Cloudflare Worker proxy base URL, optional */
  proxyUrl?: string;
  fetch?: typeof fetch;
}
