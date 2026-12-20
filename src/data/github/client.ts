/** Thin GitHub REST client (no Octokit). Talks only to api.github.com. */

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
    /** epoch ms when the rate limit resets, if this was a rate-limit response */
    public resetAt?: number,
  ) {
    super(message);
  }
  get isAuth() {
    return (this.status === 401 || this.status === 403) && this.resetAt === undefined;
  }
  get isRateLimit() {
    return this.resetAt !== undefined;
  }
  get isConflict() {
    return this.status === 409 || this.status === 422;
  }
}

export interface TreeEntry {
  path: string;
  sha: string;
  type: 'blob' | 'tree' | 'commit';
  size?: number;
}

export interface FileChange {
  path: string;
  /** string for text, Uint8Array for binary, null to delete */
  content: string | Uint8Array | null;
}

export interface GitHubApi {
  getTree(): Promise<TreeEntry[]>;
  getBlob(sha: string): Promise<Uint8Array>;
  putFile(path: string, content: string | Uint8Array, message: string, sha: string | null): Promise<{ sha: string }>;
  deleteFile(path: string, sha: string, message: string): Promise<void>;
  /** one atomic commit; returns new blob shas by path */
  commitFiles(changes: FileChange[], message: string): Promise<Record<string, string>>;
  testConnection(): Promise<{ defaultBranch: string; private: boolean; canWrite: boolean }>;
}

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
}

const enc = new TextEncoder();
export const utf8 = (s: string) => enc.encode(s);
export const fromUtf8 = (b: Uint8Array) => new TextDecoder().decode(b);

export function toBase64(data: string | Uint8Array): string {
  const bytes = typeof data === 'string' ? utf8(data) : data;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export class GitHubClient implements GitHubApi {
  private branch: string | null = null;
  constructor(
    private cfg: GitHubConfig,
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
  ) {}

  private async req(method: string, path: string, body?: unknown, raw = false): Promise<any> {
    const res = await this.fetchImpl(`https://api.github.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.cfg.token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    if (!res.ok) {
      let msg = res.statusText;
      try {
        msg = (await res.json()).message ?? msg;
      } catch {
        /* ignore */
      }
      let resetAt: number | undefined;
      const remaining = res.headers.get('x-ratelimit-remaining');
      const reset = res.headers.get('x-ratelimit-reset');
      const retryAfter = res.headers.get('retry-after');
      if ((res.status === 403 || res.status === 429) && (remaining === '0' || retryAfter || /rate limit/i.test(msg))) {
        resetAt = reset ? Number(reset) * 1000 : Date.now() + (retryAfter ? Number(retryAfter) * 1000 : 60_000);
      }
      throw new GitHubError(res.status, msg, resetAt);
    }
    if (raw) return new Uint8Array(await res.arrayBuffer());
    if (res.status === 204) return null;
    return res.json();
  }

  private get base() {
    return `/repos/${this.cfg.owner}/${this.cfg.repo}`;
  }

  async testConnection() {
    const r = await this.req('GET', this.base);
    this.branch = r.default_branch;
    return { defaultBranch: r.default_branch as string, private: !!r.private, canWrite: !!(r.permissions?.push ?? true) };
  }

  private async getBranch(): Promise<string> {
    if (!this.branch) await this.testConnection();
    return this.branch!;
  }

  async getTree(): Promise<TreeEntry[]> {
    const branch = await this.getBranch();
    try {
      const t = await this.req('GET', `${this.base}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
      return (t.tree as TreeEntry[]).filter((e) => e.type === 'blob');
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 409 || e.status === 404)) return []; // empty repo
      throw e;
    }
  }

  getBlob(sha: string): Promise<Uint8Array> {
    return this.req('GET', `${this.base}/git/blobs/${sha}`, undefined, true);
  }

  async putFile(path: string, content: string | Uint8Array, message: string, sha: string | null) {
    const r = await this.req('PUT', `${this.base}/contents/${encPath(path)}`, {
      message,
      content: toBase64(content),
      ...(sha ? { sha } : {}),
      branch: await this.getBranch(),
    });
    return { sha: r.content.sha as string };
  }

  async deleteFile(path: string, sha: string, message: string) {
    await this.req('DELETE', `${this.base}/contents/${encPath(path)}`, { message, sha, branch: await this.getBranch() });
  }

  async commitFiles(changes: FileChange[], message: string): Promise<Record<string, string>> {
    const branch = await this.getBranch();
    let head: { object: { sha: string } };
    try {
      head = await this.req('GET', `${this.base}/git/ref/heads/${encodeURIComponent(branch)}`);
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 404 || e.status === 409)) {
        // empty repository: the Contents API can create the first commit
        const out: Record<string, string> = {};
        for (const c of changes) if (c.content !== null) out[c.path] = (await this.putFile(c.path, c.content, message, null)).sha;
        return out;
      }
      throw e;
    }
    const commit = await this.req('GET', `${this.base}/git/commits/${head.object.sha}`);
    const tree: unknown[] = [];
    for (const c of changes) {
      if (c.content === null) {
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null });
        continue;
      }
      const blob = await this.req('POST', `${this.base}/git/blobs`, { content: toBase64(c.content), encoding: 'base64' });
      tree.push({ path: c.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await this.req('POST', `${this.base}/git/trees`, { base_tree: commit.tree.sha, tree });
    const nc = await this.req('POST', `${this.base}/git/commits`, { message, tree: newTree.sha, parents: [head.object.sha] });
    await this.req('PATCH', `${this.base}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: nc.sha, force: false });
    const out: Record<string, string> = {};
    for (const c of changes) if (c.content !== null) out[c.path] = await gitBlobSha(c.content);
    return out;
  }
}

/** Git blob object id, computed locally (sha1 of "blob <len>\0<content>"). */
export async function gitBlobSha(content: string | Uint8Array): Promise<string> {
  const body = typeof content === 'string' ? utf8(content) : content;
  const head = utf8(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const digest = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseRepoSlug(input: string): { owner: string; repo: string } | null {
  const m = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(input.trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}
