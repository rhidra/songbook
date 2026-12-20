import { describe, it, expect } from 'vitest';
import { parseSetlist, serializeSetlist, setlistPath, move } from '../src/core/setlist';

describe('setlist', () => {
  it('round-trips and ignores blanks and comments', () => {
    expect(parseSetlist('a.cho\n\n# note\r\n b.cho \n')).toEqual(['a.cho', 'b.cho']);
    expect(serializeSetlist(['a.cho', 'b.cho'])).toBe('a.cho\nb.cho\n');
    expect(serializeSetlist([])).toBe('');
  });
  it('names and reorders', () => {
    expect(setlistPath('Open Mic!')).toBe('setlists/open-mic.txt');
    expect(setlistPath('???')).toBe('setlists/setlist.txt');
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    const a = [1, 2];
    expect(move(a, 0, -1)).toBe(a);
  });
});
