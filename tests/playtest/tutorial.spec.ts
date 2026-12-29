import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, move, order, piece, resolve, ruler, sites, step, survey } from './board';

test('orientation introduces the board without revealing the branches', async ({page}) => {
  await page.goto('/');
  const tour = page.getByRole('dialog');
  await expect(tour).toHaveAccessibleName('Mission objectives');
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('System chart');
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Timeline');
  await tour.getByRole('button',{name:'Start mission',exact:true}).click();
  await expect(sites(page)).toHaveCount(2);
});

test('the return chart reveals both branches, then locks the survey into First Contact', async ({page}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await button(page,'Skip tutorial').click();
  await expect(page.getByRole('heading',{name:'Survey Run'})).toBeVisible();
  await expect(sites(page)).toHaveCount(2);
  await expect(page.locator('.ge-lane')).toHaveCount(1);
  await move(page,'recon',1,'Fork');
  await order(page,'recon',2,'Scan to object of size L or larger (Cruiser/Tender)');
  await move(page,'recon',3,'Home');
  await order(page,'recon',4,'Transmit to Home Hub');
  await expect(sites(page)).toHaveCount(2);
  await resolve(page);
  await expect(button(page,'Routes charted at Fork, map 5')).toBeVisible();
  await expect(sites(page)).toHaveCount(4);
  await expect(page.locator('.ge-lane')).toHaveCount(3);
  await continueFlight(page);
  await expect(button(page,'Next mission')).toBeVisible();
  await expect(button(page,'Upload at Home, map 5')).toBeVisible();

  await step(page,4);
  await expect(sites(page)).toHaveCount(2);
  await expect(page.locator('.ge-lane')).toHaveCount(1);
  await ruler(page).press('ArrowRight');
  await expect(sites(page)).toHaveCount(4);
  await button(page,'Next mission').click();
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(piece(page,'home-yard')).toHaveCount(0);
  await expect(ruler(page)).toHaveValue('5');
  await expect(evidence(page)).toContainText('Upload at Home, map 5');
  await expect(button(page,'Scanner Mk 1: Move to Fork, 1 → 2')).toHaveAttribute('data-locked','true');
  await step(page,4);
  await expect(sites(page)).toHaveCount(2);
  await expect(page.locator('.ge-lane')).toHaveCount(1);
  await step(page,5);
  await survey(page,'Anvil',true,4);
  await resolve(page);
  await expect(button(page,'Interceptor Mk 1 destroyed at Anvil, map 7')).toBeVisible();
  await continueFlight(page);
  await expect(button(page,'Upload at Home, map 11')).toBeVisible();
  await continueFlight(page);
  await expect(button(page,'Destroyer Mk 1 destroyed at Home, map 20')).toBeVisible({timeout:10_000});
  await expect(button(page,'Home lost')).toBeVisible();
});
