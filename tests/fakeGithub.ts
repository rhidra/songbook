import { GitHubError, gitBlobSha, utf8, fromUtf8, type GitHubApi, type FileChange, type TreeEntry } from '../src/data/github/client';

/** In-memory GitHub: files by path with git blob shas, optional failure injection. */
export class FakeGitHub implements GitHubApi {
  files = new Map<string, { sha: string; data: Uint8Array }>();
  commits: { message: string; paths: string[] }[] = [];
  fail: (() => Error | null) | null = null;
  calls: string[] = [];
  /** simulate someone else committing between our read and write */
  beforePut: (() => Promise<void>) | null = null;

  async seed(path: string, content: string) {
    const data = utf8(content);
    this.files.set(path, { sha: await gitBlobSha(data), data });
  }
  text(path: string) {
    const f = this.files.get(path);
    return f ? fromUtf8(f.data) : undefined;
  }
  private check() {
    const e = this.fail?.();
    if (e) throw e;
  }

  async testConnection() {
    this.check();
    return { defaultBranch: 'main', private: true, canWrite: true };
  }
  async getTree(): Promise<TreeEntry[]> {
    this.check();
    this.calls.push('tree');
    return [...this.files].map(([path, f]) => ({ path, sha: f.sha, type: 'blob' as const }));
  }
  async getBlob(sha: string) {
    this.check();
    this.calls.push('blob:' + sha.slice(0, 6));
    for (const f of this.files.values()) if (f.sha === sha) return f.data;
    throw new GitHubError(404, 'Not Found');
  }
  async putFile(path: string, content: string | Uint8Array, message: string, sha: string | null) {
    this.check();
    this.calls.push('put:' + path);
    if (this.beforePut) {
      const f = this.beforePut;
      this.beforePut = null;
      await f();
    }
    const cur = this.files.get(path);
    if ((cur && cur.sha !== sha) || (!cur && sha)) throw new GitHubError(409, `${path} does not match`);
    const data = typeof content === 'string' ? utf8(content) : content;
    const nsha = await gitBlobSha(data);
    this.files.set(path, { sha: nsha, data });
    this.commits.push({ message, paths: [path] });
    return { sha: nsha };
  }
  async deleteFile(path: string, sha: string, message: string) {
    this.check();
    const cur = this.files.get(path);
    if (!cur || cur.sha !== sha) throw new GitHubError(409, 'sha mismatch');
    this.files.delete(path);
    this.commits.push({ message, paths: [path] });
  }
  async commitFiles(changes: FileChange[], message: string) {
    this.check();
    this.calls.push('commit');
    const out: Record<string, string> = {};
    for (const c of changes) {
      if (c.content === null) {
        this.files.delete(c.path);
        continue;
      }
      const data = typeof c.content === 'string' ? utf8(c.content) : c.content;
      const sha = await gitBlobSha(data);
      this.files.set(c.path, { sha, data });
      out[c.path] = sha;
    }
    this.commits.push({ message, paths: changes.map((c) => c.path) });
    return out;
  }
}
