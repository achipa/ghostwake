import { expect, test } from '@playwright/test';
import { button, move, order, piece, sites, step } from './board';

test('Mission 2 starts with four charted planets and a distinct scan tracker', async ({ page }) => {
  await page.goto('/?mission=we-are-not-alone');
  await expect(page.getByRole('heading', { name: 'We Are Not Alone', level: 1 })).toBeVisible();
  await expect(sites(page)).toHaveCount(8);
  await expect(sites(page).filter({ has: page.locator('.ge-planet-body') })).toHaveText([
    'Earth', 'Proxima b', 'Barnard b', 'Ross 128 b',
  ]);
  await expect(page.getByText('Scanned & Transmitted: 0 / 3', { exact: true })).toBeVisible();
  await expect(page.locator('.creature-badge')).toHaveText(['#1', '#2', '#3']);
  await expect(page.getByText('Earth currently has no combat vessels capable of engaging the creatures.', { exact: false })).toBeVisible();
});

test('Mission 3 exposes colony deployment and Habitat Extractor construction', async ({ page }) => {
  await page.goto('/?mission=welcome-to-the-neighborhood');
  await expect(page.getByRole('heading', { name: 'Welcome to the Neighborhood', level: 1 })).toBeVisible();
  await expect(sites(page).filter({ has: page.locator('.ge-planet-body') })).toHaveCount(4);
  await expect(page.getByText('Colonies Operational: 0 / 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Materials', { exact: true }).locator('..')).toContainText('12');
  await move(page, 'tender-1', 1, 'proxima-b');
  await order(page, 'tender-1', 2, 'Deploy Colony');
  await expect(piece(page, 'habitat-tender-1')).toHaveAttribute('data-site', 'proxima-b');
  await step(page, 3);
  await piece(page, 'habitat-tender-1').press('Enter');
  await expect(button(page, 'Build Extractor (On-World)')).toBeVisible();
});
