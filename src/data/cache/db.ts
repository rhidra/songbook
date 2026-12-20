/** IndexedDB stores: file mirror, outbox, conflicts, settings, lookup cache. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface FileRecord {
  path: string;
  /** remote blob sha at last sync; null for never-synced files */
  sha: string | null;
  /** content at that sha, used as merge base */
  base: string | null;
  /** current local content (text files) */
  text?: string;
  /** binary content (attachments) */
  bytes?: ArrayBuffer;
  dirty: boolean;
  deleted?: boolean;
  updatedAt: number;
}

export interface OutboxEntry {
  id?: number;
  message: string;
  paths: string[];
  createdAt: number;
}

export interface ConflictRecord {
  path: string;
  base: string;
  mine: string;
  theirs: string;
  theirsSha: string;
  createdAt: number;
}

interface Schema extends DBSchema {
  files: { key: string; value: FileRecord };
  outbox: { key: number; value: OutboxEntry };
  conflicts: { key: string; value: ConflictRecord };
  kv: { key: string; value: unknown };
  lookups: { key: string; value: { value: unknown; ts: number } };
}

export type Db = IDBPDatabase<Schema>;

export function openDb(name = 'songbook'): Promise<Db> {
  return openDB<Schema>(name, 1, {
    upgrade(db) {
      db.createObjectStore('files', { keyPath: 'path' });
      db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('conflicts', { keyPath: 'path' });
      db.createObjectStore('kv');
      db.createObjectStore('lookups');
    },
  });
}

export async function kvGet<T>(db: Db, key: string, fallback: T): Promise<T> {
  const v = await db.get('kv', key);
  return (v === undefined ? fallback : v) as T;
}
export const kvSet = (db: Db, key: string, value: unknown) => db.put('kv', value, key);

const THIRTY_DAYS = 30 * 24 * 3600 * 1000;

/** Lookup cache so re-searching the same song makes no repeat calls. */
export async function cachedLookup<T>(db: Db, key: string, fn: () => Promise<T>, shouldCache: (v: T) => boolean = () => true): Promise<T> {
  const hit = await db.get('lookups', key);
  if (hit && Date.now() - hit.ts < THIRTY_DAYS) return hit.value as T;
  const value = await fn();
  if (shouldCache(value)) await db.put('lookups', { value, ts: Date.now() }, key);
  return value;
}
