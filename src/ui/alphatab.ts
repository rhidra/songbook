/** Lazy alphaTab loader. Imported only when a score is opened or attached. */
import * as alphaTab from '@coderline/alphatab';

export const BASE = import.meta.env.BASE_URL;

export function createApi(el: HTMLElement, opts: { player: boolean } = { player: true }) {
  const settings = {
    core: { fontDirectory: BASE + 'alphatab/font/', useWorkers: true },
    player: { enablePlayer: opts.player, soundFont: BASE + 'alphatab/soundfont/sonivox.sf2', scrollMode: alphaTab.ScrollMode.Continuous },
    display: { layoutMode: alphaTab.LayoutMode.Page, staveProfile: alphaTab.StaveProfile.ScoreTab, scale: 0.9 },
  };
  return new alphaTab.AlphaTabApi(el, settings as any);
}

/** Parse the file with alphaTab's importer; throws on unsupported or corrupt files. */
export async function validateScore(bytes: Uint8Array): Promise<{ title: string; tracks: number }> {
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, new alphaTab.Settings());
  if (!score.tracks.length) throw new Error('no tracks');
  return { title: score.title, tracks: score.tracks.length };
}

export { alphaTab };
