import { test, expect } from '@playwright/test';
import { MockGitHub } from './mockGithub';

const SHEET = `Capo 2nd fret
Key: Am
[Verse 1]
Am          C         D
Alas my love you do me wrong
Em          G     Am
To cast me off discourteously
`;

async function addFromPaste(page: import('@playwright/test').Page, name: string) {
  await page.getByRole('button', { name: /Add/ }).last().click();
  await page.getByLabel('Song name').fill(name);
  await page.getByRole('button', { name: /Create/ }).click();
  await page.getByLabel('Pasted chord sheet').fill(SHEET);
  await page.getByRole('button', { name: 'Save to songbook' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('first run: setup guide, demo songs, library', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Songbook' })).toBeVisible();
  await expect(page.getByText('Create a private repo')).toBeVisible();
  await page.getByText('Try it with demo songs').click();
  await expect(page.getByText('Amazing Grace')).toBeVisible();
  await expect(page.getByText('Swing Low, Sweet Chariot')).toBeVisible();
  // search is typo tolerant
  await page.getByLabel('Search songs').fill('scarborogh');
  await expect(page.getByText('Scarborough Fair')).toBeVisible();
  await expect(page.getByText('Amazing Grace')).toHaveCount(0);
});

test('beat view: bars, pickups and beat numbers under the lyrics', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Try it with demo songs').click();
  await page.getByText('Amazing Grace').click();
  const first = page.locator('.bl').first();
  await expect(first).toBeVisible();
  // pickup "A-" on beat 3, then a bar of G counted 1 2 3
  await expect(first.getByRole('group', { name: /^Pickup: 3 A-/ })).toBeVisible();
  await expect(first.getByRole('group', { name: 'Bar: 1 G ma-, 2 hold, 3 zing' })).toBeVisible();
  // a bar with no chord written shows the chord still sounding
  await expect(page.locator('.bl .carry').first()).toHaveText('D');
  // switch to the lyrics view: plain chords over lyrics, and the choice sticks across reload
  await page.getByRole('tab', { name: 'Lyrics' }).click();
  await expect(page.locator('.bl')).toHaveCount(0);
  await expect(page.locator('.line').first()).toContainText('mazing');
  await expect(page.locator('.line').first()).not.toContainText('|');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Lyrics' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Beats' }).click();
  await expect(page.locator('.bl').first()).toBeVisible();
  // chord editing still works on the raw line
  await page.getByRole('button', { name: 'Edit chords' }).click();
  await expect(page.locator('.bl')).toHaveCount(0);
  await expect(page.locator('.line').first()).toContainText('|');
});

test('import: bar lines guessed from synced lyrics and tempo', async ({ page }) => {
  const p = 60 / 80; // 80 BPM, 4/4, a line every 2 bars
  const lines = ['Row row row your boat', 'Gently down the stream', 'Merrily merrily merrily merrily', 'Life is but a dream'];
  const stamp = (t: number) => `[00:${t.toFixed(2).padStart(5, '0')}]`;
  await page.route('https://lrclib.net/api/search**', (route) =>
    route.fulfill({
      json: [
        {
          id: 7,
          trackName: 'Row Your Boat',
          artistName: 'Traditional',
          albumName: '',
          duration: 30,
          plainLyrics: lines.join('\n'),
          syncedLyrics: lines.map((l, i) => stamp(2 + i * 8 * p) + l).join('\n'),
          instrumental: false,
        },
      ],
    }),
  );
  await page.goto('/');
  await page.getByText('Skip for now').click();
  await page.getByRole('button', { name: /Add/ }).last().click();
  await page.getByLabel('Song name').fill('row your boat');
  await page.locator('.cand', { hasText: 'Row Your Boat' }).click();
  await expect(page.getByText('Set the tempo to place the bar lines.')).toBeVisible();
  await page.getByPlaceholder('BPM').fill('80');
  await expect(page.getByText(/Bar lines added to 4 of 4 lyric lines/)).toBeVisible();
  // the sticky save bar covers the bottom of the draft until it is scrolled all the way
  const toBottom = () => page.locator('.scroll').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await toBottom();
  await page.getByText('ChordPro preview', { exact: true }).click();
  await expect(page.locator('pre.src')).toContainText('|Row row row your |boat _ _ _');
  await toBottom();
  await page.getByText('Sheet preview', { exact: true }).click();
  await expect(page.locator('.prev .bl')).toHaveCount(4);
  // turning it off restores the plain lyrics
  await page.getByLabel('Guess bar lines from the synced lyrics').uncheck();
  await expect(page.locator('pre.src')).toContainText('\nRow row row your boat\n');
});

test('add a song from a pasted chord sheet; transpose persists across reload', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Skip for now').click();
  await addFromPaste(page, 'Greensleeves');
  // capo 2 sheet: file stores sounding chords, display shows the pasted shapes
  await expect(page.locator('.summary')).toContainText('capo 2');
  await expect(page.locator('.line').first()).toContainText('Am');
  await page.getByLabel('Transpose up').click();
  await page.getByLabel('Transpose up').click();
  await expect(page.locator('.grp').first()).toContainText('+2');
  await page.waitForTimeout(1000); // debounce
  await page.reload();
  await expect(page.locator('.grp').first()).toContainText('+2');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('ChordPro source')).toHaveValue(/\{meta: transpose 2\}/);
});

test('sync: connect repo, offline edit queues, reconnect pushes one commit', async ({ page, context }) => {
  const gh = new MockGitHub();
  gh.seed(
    'songs/traditional--amazing-grace.cho',
    '{title: Amazing Grace}\n{artist: Traditional}\n{key: G}\n{meta: transpose 0}\n\n[G]Amazing [C]grace\n',
  );
  await gh.install(context);
  await page.goto('/');
  await page.getByLabel('Repository (owner/name)').fill('me/songbook-data');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Token', { exact: true }).fill('github_pat_test');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await expect(page.getByRole('heading', { name: 'Add to Home Screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Open my library' }).click();
  await expect(page.getByText('Amazing Grace')).toBeVisible(); // pulled from the repo
  expect(gh.text('README.md')).toContain('Songbook data');

  await page.getByText('Amazing Grace').click();
  await context.setOffline(true);
  await page.getByLabel('Transpose up').click();
  await page.getByLabel('Transpose up').click();
  await page.getByLabel('Transpose up').click();
  await page.waitForTimeout(900);
  await page.getByLabel('Back').click();
  await expect(page.locator('.warnbar')).toContainText('not yet saved');
  expect(gh.text('songs/traditional--amazing-grace.cho')).toContain('transpose 0');

  await context.setOffline(false);
  await page.waitForTimeout(300);
  await page.locator('.syncpill').click();
  await expect.poll(() => gh.text('songs/traditional--amazing-grace.cho'), { timeout: 15_000 }).toContain('transpose 3');
  expect(gh.puts.at(-1)!.message).toBe('Update: Traditional - Amazing Grace');
  await expect(page.locator('.warnbar')).toHaveCount(0);
});

test('hand edit on the laptop shows up after sync and survives a later app save', async ({ page, context }) => {
  const gh = new MockGitHub();
  const file = 'songs/traditional--amazing-grace.cho';
  gh.seed(file, '{title: Amazing Grace}\n{artist: Traditional}\n{key: G}\n{meta: transpose 0}\n\n[G]Amazing [C]grace\n');
  await gh.install(context);
  await page.goto('/');
  await page.getByLabel('Repository (owner/name)').fill('me/songbook-data');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Token', { exact: true }).fill('t');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await page.getByRole('button', { name: 'Open my library' }).click();
  await expect(page.getByText('Amazing Grace')).toBeVisible();
  // laptop commit: adds a comment + custom directive
  gh.seed(file, gh.text(file)! + '# laptop note\n{x_custom: keep}\n');
  await page.locator('.syncpill').click();
  await page.getByText('Amazing Grace').click();
  await page.getByRole('button', { name: 'Practiced today' }).click();
  await page.getByLabel('Back').click();
  await expect.poll(() => gh.text(file), { timeout: 15_000 }).toContain('last_practiced');
  expect(gh.text(file)).toContain('# laptop note');
  expect(gh.text(file)).toContain('{x_custom: keep}');
});
