import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const compose = fileURLToPath(new URL('./compose.tsx',import.meta.url)).replaceAll('\\','/');
const button = (page: Page,name: string) => page.getByRole('button',{name,exact:true});
const ruler = (page: Page) => page.getByRole('slider',{name:'Timeline position'});
const evidence = (page: Page) => page.getByRole('region',{name:'Evidence'});
const piece = (page: Page,id: string) => page.locator(`[data-asset="${id}"]`);

async function start(page: Page,initial: number,retry=0) {
  await page.route(/\/src\/main\.tsx(?:\?|$)/,(route) => route.fulfill({contentType:'text/javascript',body:`import ${JSON.stringify(`/@fs/${compose}?initial=${initial}&retry=${retry}`)};`}));
  await page.goto('/'); await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
}
async function step(page: Page,target: number) {
  let current = Number(await ruler(page).inputValue());
  while (current !== target) { await button(page,target > current ? 'Next map' : 'Previous map').click(); current += Math.sign(target-current); }
}
async function move(page: Page,id: string,tick: number,site: string) {
  await step(page,tick); await piece(page,id).press('Enter'); await button(page,`Select ${site}`).press('Enter');
  await expect(piece(page,id)).toHaveAttribute('data-site',site);
}
async function order(page: Page,id: string,tick: number,label: string) {
  await step(page,tick); await piece(page,id).press('Enter'); await button(page,label).click();
}
async function recon(page: Page,detour=false) {
  await move(page,'recon',2,'Fork'); await move(page,'recon',4,'Glass');
  if (!detour) {
    await step(page,6); await button(page,'Select Glass').press('Enter'); await button(page,'Build Hub at Glass').click();
    await step(page,7);
    await piece(page,'recon').press('Enter'); await expect(button(page,'Transmit to Forward Hub')).toHaveCount(0);
    await expect(button(page,'Transmit to Home Hub')).toHaveCount(0); await button(page,'Close orders').click();
  }
  await move(page,'recon',7,'Anvil'); await order(page,'recon',8,'Scan'); await button(page,'Scan Star').click(); await move(page,'recon',9,'Glass');
  if(detour) { await move(page,'recon',10,'Fork'); await move(page,'recon',11,'Home'); await order(page,'recon',12,'Transmit to Home Hub'); }
  else await order(page,'recon',10,'Transmit to Forward Hub');
}
async function defend(page: Page) { await order(page,'home-yard',1,'Build Interceptor Mk 1 at Home Yard'); }
async function reset(page: Page) {
  await button(page,'Reset attempt').click();
  const confirm = button(page,'Retry mission');
  if (await confirm.isVisible()) await confirm.click();
}
async function resolve(page: Page) {
  await button(page,'Resolve').click(); await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
  for (let stop=0;stop<10;stop++) {
    await expect(page.locator('.ge-outcome')).not.toHaveText('Resolving',{timeout:18000});
    if(await page.locator('.ge-outcome').textContent() !== 'Playback paused') return;
    await button(page,'Continue').click();
  }
  throw new Error('Playback did not finish');
}

test('use a delivered yard sighting to retry and win before launch',async ({page}) => {
  test.setTimeout(100000);
  await start(page,2); await defend(page); await recon(page,true); await resolve(page);
  await expect(page.locator('.ge-outcome')).toHaveText('Home lost');
  await expect(evidence(page)).toContainText('Upload at Home, map 13');
  await button(page,'Upload at Home, map 13').click(); await button(page,'Sample at Anvil, map 9').click();
  await expect(page.getByRole('img',{name:'Locked Shipyard at Anvil'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Mission debrief'})).toContainText('Stop the launch');
  await reset(page);
  await expect(evidence(page)).toContainText('Last cycle: yard sighted at Anvil');
  await defend(page); await recon(page,true);
  await order(page,'home-yard',3,'Build Interceptor Mk 1 at Home Yard');
  for (const ship of ['defender','reserve']) {
    await move(page,ship,6,'Fork'); await move(page,ship,8,'Glass'); await move(page,ship,9,'Anvil');
    await order(page,ship,10,'Scan'); await button(page,'Scan Star').click(); await order(page,ship,12,'Raid system');
  }
  await resolve(page); await expect(page.locator('.ge-outcome')).toHaveText('Strike stopped');
  await expect(page.getByRole('region',{name:'Mission debrief'})).toContainText('Surrender Home.');
  await expect(page.locator('.objectives li').first()).toContainText('Held');
  await expect(button(page,'Next map')).toBeDisabled();
});

test('enemy Scanner Mk 1 cannot intercept the upload even on the former patrol route',async ({page}) => {
  test.setTimeout(65000);
  await start(page,2); await defend(page); await recon(page); await resolve(page);
  await expect(evidence(page).locator('.ge-facts button')).toHaveText(['Upload at Glass, map 11','Interceptor Mk 1 destroyed at Home, map 19','Home captured, map 19']);
  await expect(piece(page,'recon')).toBeVisible();
  await reset(page); await expect(evidence(page)).toContainText('No current evidence.');
  await expect(evidence(page)).toContainText('yard sighted at Anvil');
});

test('same-site and changed-site retries preserve the same nonbinding echo',async ({page,context}) => {
  test.setTimeout(110000);
  const moved = await context.newPage();
  const run = async (board: Page,seed: number) => {
    await start(board,0,seed); await recon(board); await resolve(board);
    await expect(button(board,'Survey delivery failed. Retry mission')).toHaveCSS('animation-name','failure-pulse');
    await reset(board);
    await expect(evidence(board)).toContainText('Last cycle: yard sighted at Anvil, map 9');
    await defend(board); await recon(board);
    return (await board.getByRole('main').ariaSnapshot()).replace(/\s+\[active\]/g,'');
  };
  const before = await Promise.all([run(page,0),run(moved,1)]);
  expect(before[0]).toBe(before[1]);
  for (const [index,board] of [page,moved].entries()) {
    await resolve(board); await button(board,'Upload at Glass, map 11').click();
    await expect(evidence(board).locator('.ge-fact-detail')).toContainText(index === 0 ? 'Shipyard' : 'No contacts');
    await expect(evidence(board)).not.toContainText('Loom');
  }
});