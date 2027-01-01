import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { siteName } from '../../packages/sim-core/src/model';

const compose = fileURLToPath(new URL('./compose.tsx',import.meta.url)).replaceAll('\\','/');
export const button = (page: Page,name: string) => page.getByRole('button',{name,exact:true});
export const ruler = (page: Page) => page.getByRole('slider',{name:'Timeline position'});
export const evidence = (page: Page) => page.getByRole('region',{name:'Finalized events log'});
export const piece = (page: Page,id: string) => page.locator(`[data-asset="${id}"]`);
export const sites = (page: Page) => page.getByRole('group',{name:'Star map'}).getByRole('button',{name:/^Select /});

export async function start(page: Page,initial = 0,retry = initial,destroyerCooldown?: number) {
  const options = new URLSearchParams({initial:String(initial),retry:String(retry)});
  if (destroyerCooldown !== undefined) options.set('destroyerCooldown',String(destroyerCooldown));
  await page.route(/\/src\/main\.tsx(?:\?|$)/,(route) => route.fulfill({
    contentType:'text/javascript',body:`import ${JSON.stringify(`/@fs/${compose}?${options}`)};`,
  }));
  await page.goto('/?mission=first-contact');
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
}

export async function step(page: Page,target: number) {
  let current = Number(await ruler(page).inputValue());
  while (current !== target) {
    const next = current + Math.sign(target-current);
    await button(page,target > current ? 'Next map' : 'Previous map').click();
    await expect(ruler(page)).toHaveValue(String(next));
    current = next;
  }
}

export async function move(page: Page,id: string,tick: number,site: string) {
  await step(page,tick);
  await piece(page,id).press('Enter');
  await button(page,`Select ${siteName(site)}`).press('Enter');
  await expect(piece(page,id)).toHaveAttribute('data-site',site);
}

export async function order(page: Page,id: string,tick: number,label: string) {
  await step(page,tick);
  await piece(page,id).press('Enter');
  await button(page,label).click();
}

export async function survey(page: Page,site: 'barnard-b' | 'ross-128-b',hold = true,offset = 0) {
  for (const id of ['recon','earth-destroyer']) {
    await move(page,id,offset+1,'proxima-b');
    await move(page,id,offset+2,site);
  }
  await order(page,'recon',offset+3,'Scan to object of size L or larger (Cruiser/Tender)');
  await move(page,'recon',offset+4,'proxima-b');
  await piece(page,'recon').press('Enter');
  await expect(button(page,'Transmit to Earth Hub')).toHaveCount(0);
  await piece(page,'recon').press('Enter');
  await move(page,'recon',offset+5,'earth');
  await order(page,'recon',offset+6,'Transmit to Earth Hub');
  if (hold) {
    await move(page,'earth-destroyer',offset+3,'proxima-b');
    await move(page,'earth-destroyer',offset+4,'earth');
  }
}

export async function resolve(page: Page) {
  await button(page,'Resolve').click();
  await page.getByRole('dialog').getByRole('button',{name:'Continue',exact:true}).click();
}

export async function continueFlight(page: Page) {
  await page.getByRole('region',{name:'Timeline',exact:true}).getByRole('button',{name:'Continue',exact:true}).click({timeout:10_000});
}

export async function resetAfterLoss(page: Page) {
  await button(page,'Earth lost').click();
  await button(page,'Retry mission').click();
}
