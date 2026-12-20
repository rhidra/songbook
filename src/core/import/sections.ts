/** Splits plain lyrics into ChordPro sections (Chorus for repeated blocks). */

export interface DraftSection {
  kind: 'verse' | 'chorus' | 'bridge';
  label: string;
  lines: string[];
}

const norm = (lines: string[]) =>
  lines
    .map((l) =>
      l
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    )
    .join('\n');

export function splitLyrics(plain: string): DraftSection[] {
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const l of plain.replace(/\r\n?/g, '\n').split('\n')) {
    if (l.trim() === '') {
      if (cur.length) blocks.push(cur);
      cur = [];
    } else cur.push(l.trimEnd());
  }
  if (cur.length) blocks.push(cur);
  const counts = new Map<string, number>();
  for (const b of blocks) counts.set(norm(b), (counts.get(norm(b)) ?? 0) + 1);
  const out: DraftSection[] = [];
  let v = 0;
  let chorusSeen = false;
  for (const b of blocks) {
    const repeated = (counts.get(norm(b)) ?? 0) > 1;
    if (repeated) {
      // later repeats of a chorus are kept in full so the file reads top to bottom
      out.push({ kind: 'chorus', label: 'Chorus', lines: b });
      chorusSeen = true;
    } else out.push({ kind: 'verse', label: `Verse ${++v}`, lines: b });
  }
  void chorusSeen;
  return out;
}

export function sectionsToChordPro(sections: DraftSection[]): string {
  return sections.map((s) => [`{start_of_${s.kind}: ${s.label}}`, ...s.lines, `{end_of_${s.kind}}`].join('\n')).join('\n\n') + '\n';
}

export function mergeSections(sections: DraftSection[], index: number): DraftSection[] {
  if (index < 0 || index >= sections.length - 1) return sections;
  const a = sections[index];
  const b = sections[index + 1];
  return [...sections.slice(0, index), { ...a, lines: [...a.lines, ...b.lines] }, ...sections.slice(index + 2)];
}

export function splitSection(sections: DraftSection[], index: number, atLine: number): DraftSection[] {
  const s = sections[index];
  if (!s || atLine <= 0 || atLine >= s.lines.length) return sections;
  const first = { ...s, lines: s.lines.slice(0, atLine) };
  const second: DraftSection = { kind: 'verse', label: 'Verse', lines: s.lines.slice(atLine) };
  return [...sections.slice(0, index), first, second, ...sections.slice(index + 1)];
}
