import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, move, order, piece, resetAfterLoss, resolve, ruler, sites, start, step, survey } from './board';

test('deep links show the four systems with no player production', async ({page}) => {
  await page.goto('/?mission=first-contact');
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(sites(page)).toHaveCount(4);
  await expect(page.locator('.ge-lane')).toHaveCount(3);
  await expect(piece(page,'earth-destroyer')).toBeVisible();
  await expect(piece(page,'earth-yard')).toHaveCount(0);
  await button(page,'Select Barnard b').click();
  await expect(page.getByRole('button',{name:/^Build /})).toHaveCount(0);
  await expect(page.getByText('Workforce',{exact:true})).toHaveCount(0);
  await page.goto('/?mission=4');
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await button(page,'Reset campaign').click();
  await page.getByRole('dialog').getByRole('button',{name:'Reset campaign',exact:true}).click();
  await button(page,'Skip tutorial').click();
  await expect(page.getByRole('heading',{name:'Dawn of Wormhole Travel'})).toBeVisible();
  await expect(sites(page)).toHaveCount(4);
  await page.getByRole('region',{name:'Mission briefing'}).getByRole('combobox',{name:'Mission picker'}).selectOption('4');
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(evidence(page)).toContainText('No events finalized in this run.');
});

test('timeline and mission overlays toggle independently without resizing the map', async ({page}) => {
  await start(page);
  const toggle = button(page,'Mission & log');
  const map = page.locator('.map-wrap');
  const timeline = page.getByRole('region',{name:'Timeline'});
  const timelineToggle = button(page,'Timeline');
  const header = await page.locator('.ge-header').boundingBox();
  const initial = (await map.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(initial.y).toBeCloseTo(header!.y + header!.height);
  expect(initial.width).toBe(viewport.width);
  expect(initial.y + initial.height).toBeCloseTo(viewport.height);
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(evidence(page)).toBeVisible();
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded','false');
  await expect(evidence(page)).toBeHidden();
  expect(await map.boundingBox()).toEqual(initial);
  await expect(timeline).toBeInViewport();
  await button(page,'Select Barnard b').click();
  await toggle.click();
  await expect(evidence(page)).toBeVisible();
  await expect(timelineToggle).toHaveAttribute('aria-expanded','true');
  await expect(timeline.getByRole('heading',{name:'Timeline'})).toHaveCount(0);
  await button(page,'Next map').click();
  await timelineToggle.click();
  await expect(timelineToggle).toHaveAttribute('aria-expanded','false');
  await expect(timeline).toBeHidden();
  await expect(evidence(page)).toBeVisible();
  expect(await map.boundingBox()).toEqual(initial);
  await timelineToggle.press('Enter');
  await expect(timelineToggle).toHaveAttribute('aria-expanded','true');
  await expect(ruler(page)).toHaveValue('2');
});

test('ship orders open next to the ship and replace its hover card', async ({page}) => {
  await start(page);
  const scanner = piece(page,'recon');
  const orders = page.getByRole('region',{name:'ESS Arctowski (Scanner Mk 1) orders'});
  const stats = page.locator('.ship-stats');
  const expectAdjacent = async () => {
    await expect(orders).toBeVisible();
    await expect.poll(async () => {
      const ship = (await scanner.boundingBox())!;
      const menu = (await orders.boundingBox())!;
      const dx = Math.max(ship.x-menu.x-menu.width,menu.x-ship.x-ship.width,0);
      const dy = Math.max(ship.y-menu.y-menu.height,menu.y-ship.y-ship.height,0);
      return Math.hypot(dx,dy);
    }).toBeLessThan(14);
  };
  await scanner.hover();
  await expect(stats).toBeVisible();
  await scanner.click();
  await expectAdjacent();
  await expect(stats).toHaveCount(0);
  await button(page,'Close orders').click();
  await move(page,'recon',1,'proxima-b');
  await scanner.press('Enter');
  await expectAdjacent();
});

test('the translucent timeline sits on the left and the bottom legend opens base class tables', async ({page}) => {
  await start(page);
  const timeline = page.getByRole('region',{name:'Timeline'});
  const chart = page.getByRole('group',{name:'Star map'});
  const ships = button(page,'Ships');
  const buildings = button(page,'Buildings');
  const timelineBounds = (await timeline.boundingBox())!;
  const missionBounds = (await page.getByRole('complementary',{name:'Mission and log'}).boundingBox())!;
  expect(timelineBounds.y).toBeCloseTo(missionBounds.y);
  expect(timelineBounds.x + timelineBounds.width).toBeLessThan(missionBounds.x);
  expect((await ships.boundingBox())!.y).toBeGreaterThan((await chart.boundingBox())!.y);
  await expect(timeline).toHaveCSS('background-color','rgba(23, 46, 60, 0.4)');

  await ships.click();
  const shipDialog = page.getByRole('dialog',{name:'Ship classes'});
  await expect(shipDialog.getByRole('table')).toBeVisible();
  await expect(shipDialog.getByRole('rowheader')).toHaveText([
    'Interceptor','Scout','Destroyer','Scanner','Cruiser','Tender','Dreadnought','Carrier',
  ]);
  await expect(shipDialog.getByRole('row').filter({has: page.getByRole('rowheader',{name:'Dreadnought'})}).getByRole('cell'))
    .toHaveText(['XL','Combat','4','15','4','18','10','28','4','2','1','3','0','Heavy siege hull; cracks On-World bastions']);
  await expect(shipDialog.getByRole('row').filter({has: page.getByRole('rowheader',{name:'Tender'})}))
    .toContainText('consumed to found a colony or restore its Habitat');
  await expect(shipDialog).not.toContainText('Mk ');
  await page.keyboard.press('Escape');
  await expect(shipDialog).toBeHidden();
  await expect(ships).toBeFocused();

  await buildings.click();
  const buildingDialog = page.getByRole('dialog',{name:'Building classes'});
  await expect(buildingDialog.getByRole('rowheader')).toHaveText(['Extractor','Habitat','Shipyard','Lab','Ansible Hub','Bastion']);
  await expect(buildingDialog.getByRole('cell',{name:'Capped at Mk3. Adds one tick to hull construction.'})).toBeVisible();
  await buildingDialog.getByRole('button',{name:'Close'}).click();
  await expect(buildingDialog).toBeHidden();
  await expect(buildings).toBeFocused();
});

test('timeline rows scrub vertically and accept a drag to a later numbered row', async ({page}, testInfo) => {
  await start(page);
  await move(page,'recon',1,'proxima-b');
  const timeline = page.getByRole('region',{name:'Timeline'});
  const row = (step: number) => timeline.locator(`[data-step="${step}"]`);
  const number = (step: number) => row(step).locator('.time-number');
  const command = row(1).getByRole('button',{name:'ESS Arctowski (Scanner Mk 1): Move to Proxima b, 1 → 2'});
  const first = (await number(1).boundingBox())!;
  const third = (await number(3).boundingBox())!;
  const chip = (await command.boundingBox())!;
  expect(first.y).toBeLessThan(third.y);
  expect(first.x + first.width).toBeLessThan(chip.x);
  if (testInfo.project.use.hasTouch) await number(1).tap();
  else await number(1).click();
  await expect(ruler(page)).toHaveValue('1');
  await ruler(page).press('ArrowDown');
  await expect(ruler(page)).toHaveValue('2');
  await ruler(page).press('ArrowUp');
  await expect(ruler(page)).toHaveValue('1');
  await ruler(page).press('ArrowRight');
  await page.getByRole('heading',{name:'First Contact'}).press('ArrowRight');
  await expect(ruler(page)).toHaveValue('1');
  await page.getByRole('heading',{name:'First Contact'}).press('ArrowDown');
  await expect(ruler(page)).toHaveValue('2');

  await command.dragTo(number(2));
  await expect(row(2).getByRole('button',{name:'ESS Arctowski (Scanner Mk 1): Move to Proxima b, 2 → 3'})).toBeVisible();
  await expect(row(1).getByRole('button')).toHaveCount(0);
});

test('Ctrl-click queues simultaneous jumps for both ships', async ({page}) => {
  await start(page);
  await piece(page,'recon').click();
  await piece(page,'earth-destroyer').click({modifiers:['Control']});
  await expect(piece(page,'recon')).toHaveAttribute('aria-pressed','true');
  await expect(piece(page,'earth-destroyer')).toHaveAttribute('aria-pressed','true');
  await button(page,'Select Proxima b').click();
  await expect(ruler(page)).toHaveValue('2');
  await expect(button(page,'ESS Arctowski (Scanner Mk 1): Move to Proxima b, 1 → 2')).toBeVisible();
  await expect(button(page,'ESS Formidable (Destroyer Mk 1): Move to Proxima b, 1 → 2')).toBeVisible();
  await expect(piece(page,'recon')).toHaveAttribute('data-site','proxima-b');
  await expect(piece(page,'earth-destroyer')).toHaveAttribute('data-site','proxima-b');
  await button(page,'Select Barnard b').click();
  await expect(button(page,'ESS Arctowski (Scanner Mk 1): Move to Barnard b, 2 → 3')).toBeVisible();
  await expect(button(page,'ESS Formidable (Destroyer Mk 1): Move to Barnard b, 2 → 3')).toBeVisible();
});

for (const cooldown of [undefined,2]) test(`fleet drop advances through the jump and cooldown (${cooldown ?? 0})`, async ({page}) => {
  await start(page,0,0,cooldown);
  const scanner = (await piece(page,'recon').boundingBox())!;
  const destroyer = (await piece(page,'earth-destroyer').boundingBox())!;
  const x = Math.min(scanner.x,destroyer.x);
  const y = Math.min(scanner.y,destroyer.y);
  const target = (await button(page,'Select Proxima b').locator('.ge-site-hit').boundingBox())!;
  await page.mouse.move(x-8,y-8);
  await page.mouse.down();
  await page.mouse.move(Math.max(scanner.x+scanner.width,destroyer.x+destroyer.width)+8,Math.max(scanner.y+scanner.height,destroyer.y+destroyer.height)+3,{steps:5});
  await page.mouse.up();
  await expect(piece(page,'recon')).toHaveAttribute('aria-pressed','true');
  await expect(piece(page,'earth-destroyer')).toHaveAttribute('aria-pressed','true');
  await expect(piece(page,'earth-hub')).toHaveAttribute('aria-pressed','false');
  await expect(ruler(page)).toHaveValue('1');
  await page.mouse.move(scanner.x+scanner.width/2,scanner.y+scanner.height/2);
  await page.mouse.down();
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:5});
  await expect(ruler(page)).toHaveValue('1');
  await page.mouse.up();
  const nextMap = 2+(cooldown ?? 0);
  await expect(ruler(page)).toHaveValue(String(nextMap));
  await expect(button(page,'ESS Arctowski (Scanner Mk 1): Move to Proxima b, 1 → 2')).toBeVisible();
  await expect(button(page,'ESS Formidable (Destroyer Mk 1): Move to Proxima b, 1 → 2')).toBeVisible();
  await expect(piece(page,'recon')).toHaveAttribute('data-site','proxima-b');
  await expect(piece(page,'earth-destroyer')).toHaveAttribute('data-site','proxima-b');
  await button(page,'Select Barnard b').click();
  await expect(button(page,`ESS Arctowski (Scanner Mk 1): Move to Barnard b, ${nextMap} → ${nextMap+1}`)).toBeVisible();
  await expect(button(page,`ESS Formidable (Destroyer Mk 1): Move to Barnard b, ${nextMap} → ${nextMap+1}`)).toBeVisible();
});

for (const cooldown of [undefined,2]) test(`single-ship drop advances through the jump and cooldown (${cooldown ?? 0})`, async ({page}) => {
  await start(page,0,0,cooldown);
  const destroyer = piece(page,'earth-destroyer');
  await destroyer.dragTo(button(page,'Select Proxima b').locator('.ge-site-hit'));
  await expect(ruler(page)).toHaveValue(String(2+(cooldown ?? 0)));
  await expect(button(page,'ESS Formidable (Destroyer Mk 1): Move to Proxima b, 1 → 2')).toBeVisible();
  await expect(destroyer).toHaveAttribute('data-site','proxima-b');
  await expect(piece(page,'recon')).toHaveAttribute('data-site','earth');
});

test('lose undefended, then keep the upload and win on a same-cycle rewind', async ({page}) => {
  test.setTimeout(65_000);
  await start(page,0,1);
  await move(page,'earth-destroyer',1,'proxima-b');
  await resolve(page);
  await expect(button(page,'Tick 14: ESS Formidable (Destroyer Mk 1) destroyed at Proxima b')).toBeVisible({timeout:10_000});
  await continueFlight(page);
  await expect(evidence(page).getByRole('button',{name:'Tick 15: ESS Arctowski (Scanner Mk 1) destroyed at Earth'})).toBeVisible({timeout:10_000});
  await expect(button(page,'Earth lost')).toBeVisible();
  await resetAfterLoss(page);
  await expect(page.locator('.ge-attempt')).toHaveText('Cycle 02');
  await expect(page.getByRole('img',{name:/Last cycle: yard sighted/})).toHaveCount(0);

  await survey(page,'ross-128-b');
  await resolve(page);
  await expect(button(page,'Tick 2: Interceptor Mk 1 destroyed at Ross 128 b')).toBeVisible();
  const lockedRow = page.locator('.time-row').filter({has: page.getByRole('img',{name:'History locked in round 2',exact:true})});
  const lock = (await lockedRow.getByRole('img',{name:'History locked in round 2'}).boundingBox())!;
  const lockedNumber = (await lockedRow.locator('.time-number').boundingBox())!;
  expect(lock.x).toBeGreaterThanOrEqual(lockedNumber.x + lockedNumber.width);
  await expect(evidence(page)).not.toContainText('Upload at Earth');
  await continueFlight(page);
  await expect(button(page,'Tick 6: Upload at Earth')).toBeVisible();
  await step(page,6);
  await expect(page.getByRole('status')).toHaveText('Planning');
  await expect(button(page,'Tick 6: Upload at Earth')).toBeVisible();
  await move(page,'earth-destroyer',6,'proxima-b');
  await move(page,'earth-destroyer',7,'ross-128-b');
  await order(page,'earth-destroyer',8,'Raid system');
  await resolve(page);
  await expect(button(page,'Tick 8: Shipyard destroyed at Ross 128 b')).toBeVisible({timeout:10_000});
  await continueFlight(page);
  const completion = page.getByRole('dialog',{name:'Incoming transmission'});
  await expect(completion).toBeVisible();
  await completion.getByRole('button',{name:'OK'}).click();
  await expect(page.getByRole('status')).toHaveText('Strike stopped');
  await expect(evidence(page).getByRole('button',{name:'Tick 6: Upload at Earth'})).toHaveCount(1);
  await expect(button(page,'Tick 8: Shipyard destroyed at Ross 128 b')).toBeVisible();
  await expect(page.locator('.ge-attempt')).toHaveText('Cycle 02');
});

test('the opening solo survey locks the ambush, then the strike destroys the defender and takes Earth', async ({page}) => {
  await start(page);
  await expect(page.getByRole('region',{name:'Mission briefing'})).toContainText('Keep ESS Formidable (Destroyer Mk 1) at Earth to defend it.');
  await move(page,'recon',1,'proxima-b');
  await move(page,'recon',2,'barnard-b');
  await resolve(page);
  await expect(button(page,'Tick 2: ESS Arctowski (Scanner Mk 1) destroyed at Barnard b')).toBeVisible();
  await expect(page.getByText(/continue playback to see what happens at Earth/)).toBeVisible();
  await expect(page.getByRole('img',{name:/Shipyard at (Barnard b|Ross 128 b)/})).toHaveCount(0);
  await step(page,1);
  await expect(page.getByText(/no replacement can be built/)).toBeVisible();
  await move(page,'earth-destroyer',1,'proxima-b');
  await piece(page,'earth-destroyer').press('Enter');
  await button(page,'Select Barnard b').press('Enter');
  await expect(page.getByRole('alert')).toHaveText("The Scanner's destruction at Barnard b on tick 2 is locked.");
  await expect(ruler(page)).toHaveValue('2');
  await button(page,'ESS Formidable (Destroyer Mk 1): Move to Proxima b, 1 → 2').click();
  await button(page,'Delete command').click();
  await resolve(page);
  await expect(button(page,'Tick 15: ESS Formidable (Destroyer Mk 1) destroyed at Earth')).toBeVisible({timeout:10_000});
  await expect(button(page,'Earth lost')).toHaveCSS('animation-name','failure-pulse');
  await continueFlight(page);
  await expect(button(page,'Retry')).toBeVisible();
  await expect(button(page,'Reset attempt')).toHaveCSS('animation-name','failure-pulse');
  await expect(button(page,'Prepare next cycle')).toHaveCSS('animation-name','failure-pulse');
  await resetAfterLoss(page);
  await expect(page.getByRole('region',{name:'Mission briefing'})).not.toContainText('Keep ESS Formidable (Destroyer Mk 1) at Earth to defend it.');
  await expect(page.getByText(/escort it with ESS Formidable \(Destroyer Mk 1\)/)).toBeVisible();
  await expect(piece(page,'recon')).toHaveAttribute('data-site','earth');
  await expect(evidence(page)).toContainText('No events finalized in this run.');
});
