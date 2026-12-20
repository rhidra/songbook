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
