import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button',{name,exact:true});
const recon = (page: Page) => page.locator('[data-asset="recon"]');
async function move(page: Page, site: string) {
  await recon(page).click();
  await button(page,`Select ${site}`).click();
  await expect(recon(page)).toHaveAttribute('data-site',site);
}
async function resolve(page: Page) {
  await button(page,'Resolve').click();
  await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
}
async function survey(page: Page, destination: string) {
  await recon(page).click();
  await button(page,'Scan to object of size L or larger (Cruiser/Tender)').click();
  if (destination === 'Glass') await move(page,'Fork');
  await move(page,'Home');
  await recon(page).click();
  await button(page,'Transmit to Home Hub').click();
}

test('timeline shortcuts navigate and advance available playback',async ({page}) => {
  await page.goto('/?mission=2');
  const ruler = page.getByRole('slider');
  await page.keyboard.press('ArrowLeft');
  await expect(ruler).toHaveValue('1');
  await page.keyboard.press('ArrowRight');
  await expect(ruler).toHaveValue('2');
  await ruler.press('ArrowRight');
  await expect(ruler).toHaveValue('3');
  await page.keyboard.press('ArrowLeft');
  await expect(ruler).toHaveValue('2');
  await ruler.press('Home');
  await move(page,'Fork');
  await move(page,'Glass');
  await survey(page,'Glass');
  await ruler.focus();
  await page.keyboard.press('Space');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'Continue'}).click();
  await expect(page.locator('.map-callout')).toHaveText('Route chart received');
  await page.keyboard.press('Space');
  await expect(button(page,'Next mission')).toBeVisible();
});

test('flight orientation spotlights objectives, ships, and Resolve before planning',async ({page}) => {
  await page.goto('/');
  const board = page.getByRole('main');
  const tour = page.getByRole('dialog');
  await expect(tour).toHaveAccessibleName('Mission objectives');
  await expect(board).toHaveAttribute('data-tour','0');
  await page.keyboard.press('ArrowRight');
  await tour.getByRole('button',{name:'Next'}).click();
  await expect(tour).toHaveAccessibleName('System chart');
  await expect(board).toHaveAttribute('data-tour','1');
  await tour.getByRole('button',{name:'Next'}).click();
  await expect(tour).toHaveAccessibleName('Timeline');
  await expect(board).toHaveAttribute('data-tour','2');
  await tour.getByRole('button',{name:'Start mission'}).click();
  await expect(tour).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveValue('1');
  await expect(button(page,'Resolve')).toBeDisabled();
});

test('full reset clears a plotted flight and exits a direct mission URL',async ({page}) => {
  await page.goto('/?mission=2');
  await move(page,'Fork');
  await button(page,'Reset campaign').click();
  const reset = page.getByRole('dialog',{name:'Reset the campaign?'});
  await reset.getByRole('button',{name:'Cancel'}).click();
  await expect(recon(page)).toHaveAttribute('data-site','Fork');
  await button(page,'Reset campaign').click();
  await reset.getByRole('button',{name:'Reset campaign'}).click();
  await expect(page.getByRole('dialog',{name:'Mission objectives'})).toBeVisible();
  await button(page,'Skip tutorial').click();
  await expect(page.getByRole('heading',{name:'Survey Run',level:1})).toBeVisible();
  await expect(recon(page)).toHaveAttribute('data-site','Home');
  await expect(page.getByRole('slider')).toHaveValue('1');
  await expect(button(page,'Scanner Mk 1: Move to Fork, 1 → 2')).toHaveCount(0);
  await expect(button(page,'Select Glass')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('mission')).toBe(false);
});

test('learns to survey, preserves a delivered sighting, and carries the timeline into First Contact',async ({page,isMobile}) => {
  test.setTimeout(60000);
  await page.goto('/');
  await button(page,'Skip tutorial').click();
  await expect(page.getByRole('heading',{name:'Survey Run'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Mission briefing'})).toContainText('quantum wormhole');
  await expect(button(page,'Select Glass')).toHaveCount(0);
  const forkMarker = button(page,'Select Fork').getByLabel('System uncharted');
  await expect(forkMarker).toBeVisible();
  await expect(forkMarker.locator('title')).toHaveText('System uncharted');
  await expect(button(page,'Select Fork').locator('.ge-planet-body')).toHaveCSS('opacity','0.38');
  await expect(page.getByText('Workforce',{exact:true})).toHaveCount(0);
  const ruler = page.getByRole('slider');
  const interceptor = page.locator('[data-asset="home-interceptor"]');
  const log = page.getByRole('region',{name:'Evidence'});
  await expect(interceptor).toHaveAttribute('data-site','Home');
  await expect(interceptor.getByLabel('Engage mode',{exact:true})).toBeVisible();
  if (!isMobile) {
    const box = (await recon(page).boundingBox())!;
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+12,box.y+box.height/2);
    await expect(page.locator('.ge-drag-ship')).toHaveAttribute('transform',/ scale\(1\.3\)$/);
    await expect(recon(page)).toHaveAttribute('opacity','0');
    await page.mouse.up();
    await expect(page.locator('.ge-drag-ship')).toHaveCount(0);
    await expect(recon(page)).toHaveAttribute('opacity','1');
  }
  await move(page,'Fork');
  await survey(page,'Fork');
  await expect(button(page,'Select Reed')).toHaveCount(0);
  await resolve(page);
  await expect(page.locator('.map-callout')).toHaveText('Route chart received');
  await expect(ruler).toHaveValue('5');
  await expect(button(page,'Select Reed')).toBeVisible();
  await expect(button(page,'Select Glass')).toBeVisible();
  await expect(forkMarker).toHaveCount(0);
  await expect(button(page,'Select Reed').getByLabel('System uncharted')).toBeVisible();
  await button(page,'Continue').click();
  await expect(page.getByRole('region',{name:'Mission debrief'})).toContainText('First light from Fork');
  await button(page,'Next mission').click();

  await expect(page.getByRole('heading',{name:'The Second Signal',level:1})).toBeVisible();
  await expect(ruler).toHaveValue('5');
  await expect(interceptor).toHaveAttribute('data-site','Home');
  await expect(interceptor.getByLabel('Engage mode',{exact:true})).toBeVisible();
  await expect(log).toContainText('Upload at Home, map 5');
  await expect(button(page,'Scanner Mk 1: Move to Fork, 1 → 2')).toBeVisible();
  await expect(button(page,'Select Glass')).toBeVisible();
  await expect(button(page,'Select Reed')).toBeVisible();
  await expect(page.getByText('Survey: Glass',{exact:true})).toBeVisible();
  await expect(button(page,'Resolve')).toBeDisabled();
  await expect(button(page,'Select Glass')).toHaveCSS('animation-name','chart-fade-in');
  await expect(page.locator('.ge-lane').last()).toHaveCSS('animation-name','chart-fade-in');
  await button(page,'Scanner Mk 1: Move to Fork, 1 → 2').click();
  await button(page,'Delete command').click();
  await expect(page.getByRole('alert')).toHaveText('Completed mission orders are locked.');

  const fade = page.evaluate(() => new Promise<string>((done) => {
    document.addEventListener('animationstart',(event) => done(event.animationName),{once:true});
  }));
  await page.getByRole('slider').press('Home');
  await expect(button(page,'Select Glass')).toHaveCount(0);
  await expect(button(page,'Select Reed')).toHaveCount(0);
  expect(await fade).toBe('chart-fade-out');
  await expect(page.locator('.ge-chart-exit')).toHaveCount(0);
  for (let step = 1; step < 5; step++) await page.keyboard.press('ArrowRight');
  await expect(ruler).toHaveValue('5');
  await move(page,'Fork');
  await move(page,'Glass');
  await survey(page,'Glass');
  await resolve(page);
  await expect(page.locator('.map-callout')).toHaveText('Route chart received',{timeout:10000});
  await button(page,'Continue').click();
  await expect(button(page,'Next mission')).toBeVisible();
  await expect(page.getByRole('region',{name:'Mission debrief'})).toContainText('Ghostwakes');
  await expect(page.getByRole('region',{name:'Mission debrief'})).not.toContainText(/courier|ship/i);
  await expect(page.getByRole('img',{name:/Last known Scout at Glass/})).toHaveCount(0);
  const finishedMap = await ruler.inputValue();
  await button(page,'Next mission').click();
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(page.locator('[data-asset="home-yard"], [data-asset="home-habitat"]')).toHaveCount(0);
  await expect(page.getByText('Workforce',{exact:true})).toHaveCount(0);
  await expect(ruler).toHaveValue(finishedMap);
  await expect(interceptor).toHaveAttribute('data-site','Home');
  await expect(interceptor.getByLabel('Engage mode',{exact:true})).toBeVisible();
  await expect(button(page,'Select Glass')).toBeVisible();
  await expect(log).toContainText(`Upload at Home, map ${finishedMap}`);
  await expect(button(page,'Scanner Mk 1: Move to Fork, 1 → 2')).toBeVisible();
  await ruler.press('Home');
  await expect(button(page,'Select Glass')).toHaveCount(0);
  await expect(page.getByText('Control of Home',{exact:true})).toBeVisible();
  await button(page,'Reset campaign').click();
  await page.getByRole('dialog',{name:'Reset the campaign?'}).getByRole('button',{name:'Reset campaign'}).click();
  await button(page,'Skip tutorial').click();
  await expect(ruler).toHaveValue('1');
  await expect(log).toContainText('No current evidence.');
  await expect(log).not.toContainText('Last cycle');
});