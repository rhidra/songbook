/** Setlists are plain text: one song file name per line (comments with #). */
export function parseSetlist(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}
export function serializeSetlist(files: string[]): string {
  return files.join('\n') + (files.length ? '\n' : '');
}
export const setlistPath = (name: string) =>
  `setlists/${
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'setlist'
  }.txt`;
export function move<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const a = [...arr];
  a.splice(to, 0, a.splice(from, 1)[0]);
  return a;
}
