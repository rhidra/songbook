import type { BrowserContext, Route } from '@playwright/test';
import { createHash } from 'node:crypto';

const sha = (s: Buffer) =>
  createHash('sha1')
    .update(Buffer.concat([Buffer.from(`blob ${s.length}\0`), s]))
    .digest('hex');

/** Minimal in-memory GitHub REST API for api.github.com. */
export class MockGitHub {
  files = new Map<string, Buffer>();
  puts: { path: string; message: string }[] = [];
  requests = 0;
  constructor(
    private owner = 'me',
    private repo = 'songbook-data',
  ) {}

  seed(path: string, text: string) {
    this.files.set(path, Buffer.from(text));
  }
  text(path: string) {
    return this.files.get(path)?.toString();
  }

  async install(ctx: BrowserContext) {
    await ctx.route('https://api.github.com/**', (r) => this.handle(r));
  }

  private json(r: Route, body: unknown, status = 200) {
    return r.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      body: JSON.stringify(body),
    });
  }

  private async handle(r: Route) {
    const req = r.request();
    if (req.method() === 'OPTIONS')
      return r.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    this.requests++;
    const u = new URL(req.url());
    const base = `/repos/${this.owner}/${this.repo}`;
    const p = u.pathname;
    if (p === base) return this.json(r, { default_branch: 'main', private: true, permissions: { push: true } });
    if (p.startsWith(base + '/git/trees/')) {
      if (!this.files.size) return this.json(r, { message: 'Git Repository is empty.' }, 409);
      return this.json(r, { tree: [...this.files].map(([path, b]) => ({ path, sha: sha(b), type: 'blob' })) });
    }
    if (p.startsWith(base + '/git/blobs/')) {
      const want = p.split('/').pop();
      for (const b of this.files.values())
        if (sha(b) === want) return r.fulfill({ status: 200, body: b, headers: { 'access-control-allow-origin': '*' } });
      return this.json(r, { message: 'Not Found' }, 404);
    }
    if (p.startsWith(base + '/contents/') && req.method() === 'PUT') {
      const path = decodeURIComponent(p.slice((base + '/contents/').length));
      const body = JSON.parse(req.postData()!);
      const cur = this.files.get(path);
      if ((cur && body.sha !== sha(cur)) || (!cur && body.sha)) return this.json(r, { message: 'sha mismatch' }, 409);
      const data = Buffer.from(body.content, 'base64');
      this.files.set(path, data);
      this.puts.push({ path, message: body.message });
      return this.json(r, { content: { sha: sha(data) } });
    }
    return this.json(r, { message: 'unhandled ' + p }, 404);
  }
}
