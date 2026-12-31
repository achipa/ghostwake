import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, move, order, piece, resolve, ruler, sites, step } from './board';

test('orientation introduces passive scanning and the three destinations from Earth', async ({page}) => {
  await page.goto('/');
  const tour = page.getByRole('dialog');
  await expect(tour).toHaveAccessibleName('Mission objectives');
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('System chart');
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Timeline');
  await tour.getByRole('button',{name:'Start mission',exact:true}).click();
  await expect(sites(page)).toHaveCount(4);
});

test('rewind the Ghost Scout without losing the Scanner report, then start First Contact fresh', async ({page}) => {
  await page.goto('/?mission=dawn-of-wormhole-travel');
  await button(page,'Skip tutorial').click();
  await expect(page.getByRole('heading',{name:'Dawn of Wormhole Travel'})).toBeVisible();
  await expect(page.getByText('Wormhole Critical: Tick 0 / 5')).toBeVisible();
  await expect(sites(page)).toHaveCount(4);
  await expect(page.locator('.ge-lane')).toHaveCount(3);
  await expect(page.getByText('Workforce',{exact:true})).toHaveCount(0);

  await move(page,'scanner-1',0,'proxima-b');
  await move(page,'scout-1',0,'barnard-b');
  await step(page,2);
  await expect(page.getByText('Scan & Retrieval: 1/3')).toBeVisible();
  await piece(page,'scout-1').press('Enter');
  await expect(page.getByText(/no Ansible uplink/)).toBeVisible();
  await expect(button(page,'Transmit to Earth Hub')).toHaveCount(0);
  await piece(page,'scanner-1').press('Enter');
  await expect(button(page,'Transmit to Earth Hub')).toHaveCount(0);
  await expect(page.getByText('The Ansible Hub only receives locally.',{exact:false})).toBeVisible();
  await button(page,'Select Earth').press('Enter');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','earth');
  await expect(page.getByText('Scan & Retrieval: 2/3')).toBeVisible();
  await order(page,'scanner-1',3,'Transmit to Earth Hub');
  await resolve(page);

  const report = page.getByText('LOCKED INTEL: DO NOT SCAN BARNARD B \u2014 SAFE CRYSTALS AT ROSS 128 B');
  await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible();
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','proxima-b');
  await expect(piece(page,'scout-1')).toHaveAttribute('data-site','barnard-b');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','false');
  await expect(report).toHaveCount(0);
  await expect(report).toBeVisible();
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','earth');
  await expect(page.getByRole('status').filter({hasText:'Playback paused'})).toBeVisible();
  await expect(ruler(page)).toHaveValue('4');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','true');
  await continueFlight(page);
  await expect(page.locator('[data-diagnostic="VOLATILE_SCAN_BREACH"]')).toContainText("Don't Reset! Scrub the timeline back to Tick 0");
  await expect(page.getByText('Scan & Retrieval: 3/3')).toBeVisible();
  await expect(page.locator('.time-number[data-rewind="true"]')).toHaveText('0');
  await expect(piece(page,'scout-1')).toHaveAttribute('data-locked','false');
  await expect(piece(page,'scout-1')).toHaveAttribute('data-wormhole-ghost','true');

  await ruler(page).press('Home');
  await expect(ruler(page)).toHaveValue('0');
  await expect(report).toBeVisible();
  await piece(page,'scanner-1').press('Enter');
  await button(page,'Select Barnard b').press('Enter');
  await expect(page.getByRole('alert').filter({hasText:"Scanner-1's path is locked through Tick 3"})).toBeVisible();
  await move(page,'scout-1',0,'ross-128-b');
  await move(page,'scout-1',4,'earth');
  await resolve(page);
  await expect(piece(page,'scout-1')).toHaveAttribute('data-site','ross-128-b');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','true');
  await expect(page.getByRole('status')).toHaveText('Resolving');
  await expect(page.getByRole('status')).toHaveText('Victory');
  await expect(report).toBeVisible();

  await button(page,'Next mission').click();
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(ruler(page)).toHaveValue('1');
  await expect(sites(page)).toHaveCount(4);
  for (const name of ['Earth','Proxima b','Barnard b','Ross 128 b']) await expect(button(page,`Select ${name}`)).toBeVisible();
  await expect(piece(page,'scout-1')).toHaveCount(0);
  await expect(piece(page,'earth-destroyer')).toBeVisible();
  await expect(evidence(page)).toContainText('No events finalized in this run.');
  await expect(page.locator('.command-chip')).toHaveCount(0);
});
