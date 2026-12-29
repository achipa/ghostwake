import { expect, test, type Page, type Locator } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button',{name,exact:true});
const ship = (page: Page) => page.locator('[data-asset="recon"]');
const objective = (page: Page, name: string) => page.locator('.objectives li').filter({has:page.getByText(name,{exact:true})});

async function drag(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const start = await source.boundingBox(), finish = await target.boundingBox();
  if (!start || !finish) throw new Error('Missing drag target');
  await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(finish.x+finish.width/2,finish.y+finish.height/2,{steps:12});
  await page.mouse.up();
}

async function move(page: Page, site: string) {
  await drag(page,ship(page),button(page,`Select ${site}`).locator('circle.ge-orbit'));
  await expect(ship(page)).toHaveAttribute('data-site',site);
}

async function beginResolve(page: Page) {
  await button(page,'Resolve').click();
  await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
}

async function acceptChart(page: Page) {
  await expect(page.locator('.map-callout')).toHaveText('Route chart received',{timeout:10000});
  await button(page,'Return to Plan').click();
}

test('survey flight pauses at its upload; Home is lost only when the hidden strike arrives',async ({page,isMobile},info) => {
  test.setTimeout(65000);
  await page.goto('/?mission=3');
  await expect(page.getByRole('heading',{name:'First Contact'})).toBeVisible();
  await expect(button(page,'Resolve')).toBeDisabled();
  await expect(objective(page,'Control of Home')).toContainText('Held');
  await expect(page.getByText(/dreadnought/i)).toHaveCount(0);
  const debrief = page.getByRole('region',{name:'Mission debrief'});
  await expect(debrief).toHaveCount(0);
  const ruler = page.getByRole('slider',{name:'Timeline position'});
  await expect(ruler).toHaveValue('1'); await expect(ruler).toHaveAttribute('max','3');
  if (!isMobile) { await ship(page).hover(); await expect(page.locator('.ship-stats')).toContainText('Space Atk 1 · Planet Atk 0'); }
  await expect(ship(page)).toHaveAccessibleDescription('UTILITY, Mk 1, 2 signature, 1 space attack, 0 planetary attack, 2 HP, 0 armor, cooldown 0, initiative 3, range 3, scan bonus 1, 2 build ticks, 4 materials, 2 crew');
  await page.screenshot({path:info.outputPath('first-contact.png'),fullPage:true});
  if (isMobile) {
    await ship(page).tap();
    await expect(button(page,'Select Fork')).toHaveAttribute('data-move-target','true');
    await expect(button(page,'Select Glass')).toHaveCount(0);
    await button(page,'Select Fork').tap();
  } else {
    const start = (await ship(page).boundingBox())!;
    await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
    await page.mouse.down(); await page.mouse.move(start.x+start.width/2+10,start.y+start.height/2);
    await expect(button(page,'Select Fork')).toHaveAttribute('data-move-target','true');
    await expect(button(page,'Select Glass')).toHaveCount(0);
    await page.mouse.up();
    await expect(ruler).toHaveValue('1'); await move(page,'Fork');
  }
  await expect(ship(page)).toHaveAttribute('data-site','Fork');
  await expect(button(page,'Resolve')).toBeEnabled();
  const first = page.locator('.grooves span').first();
  const moveOrder = button(page,'Scanner Mk 1: Move to Fork, 1 → 2');
  const cell = (await first.boundingBox())!, chip = (await moveOrder.boundingBox())!;
  expect(Math.abs(chip.x+chip.width/2-cell.x-cell.width)).toBeLessThan(2);
  if (!isMobile) {
    await moveOrder.hover(); await expect(ship(page).locator('[data-command-highlight=true]')).toHaveCSS('animation-name','command-pulse');
    await expect(ruler).toHaveValue('2');
    await first.hover(); await expect(ship(page).locator('[data-command-highlight=true]')).toHaveCount(0);
  }
  await first.click({position:{x:cell.width-2,y:10}}); await expect(ship(page)).toHaveAttribute('data-site','Home');
  await page.locator('.grooves span').nth(1).click({position:{x:2,y:10}}); await expect(ship(page)).toHaveAttribute('data-site','Fork');
  await ship(page).click(); await expect(button(page,'Transmit to Home Hub')).toHaveCount(0); await button(page,'Scan').click();
  await expect(button(page,'Scan Planets')).toHaveAccessibleDescription('Detects medium-sized structures and ships.');
  await button(page,'Scan Star').click(); await expect(objective(page,'Detailed scan: Fork')).toContainText('Pending');
  await ship(page).click(); await button(page,'Scan').click(); await expect(button(page,'Scan System')).toContainText('2 rounds');
  await button(page,'Scan System').click(); await expect(objective(page,'Detailed scan: Fork')).toContainText('Planned');
  await expect(button(page,'Select Reed')).toHaveCount(0);
  await move(page,'Home');
  await expect(page.locator('.ge-lane')).toHaveCount(1);
  await beginResolve(page); await acceptChart(page);
  await expect(button(page,'Select Glass')).toBeVisible(); await expect(button(page,'Select Reed')).toBeVisible();
  await expect(button(page,'Select Anvil')).toHaveCount(0);
  await expect(page.locator('.ge-lane')).toHaveCount(3);
  await button(page,'Previous map').click();
  await expect(button(page,'Select Glass')).toHaveCount(0);
  await expect(page.locator('.ge-lane')).toHaveCount(1);
  await button(page,'Next map').click();
  await move(page,'Fork');
  await move(page,'Glass'); await ship(page).click(); await button(page,'Scan').click(); await button(page,'Scan System').click();
  await move(page,'Fork'); await move(page,'Home');
  await ship(page).click(); await button(page,'Transmit to Home Hub').click();
  await expect(ruler).toHaveAttribute('max','15');
  await button(page,'Resolve').click();
  await expect(page.getByRole('dialog')).toContainText('Disclosed evidence locks the events that produced it.');
  await button(page,'Cancel').click(); await expect(objective(page,'Detailed scan: Glass')).toHaveCount(0);
  await button(page,'Resolve').click(); await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
  await button(page,'Pause').click(); await expect(ruler).toBeEnabled(); await expect(button(page,'Reset attempt')).toBeDisabled();
  await button(page,'Continue').click();
  await acceptChart(page); await beginResolve(page);
  await expect(page.locator('.map-callout')).toHaveText('Scan results received',{timeout:8000});
  await expect(objective(page,'Return results to Home')).toContainText('Delivered');
  await expect(objective(page,'Control of Home')).toContainText('Held');
  await expect(page.getByText(/dreadnought/i)).toHaveCount(0);
  await expect(ship(page)).toHaveAttribute('data-locked','true');
  await button(page,'Continue').click();
  await expect(page.locator('.map-callout')).toHaveText('Dreadnought Mk 1 attacks Home',{timeout:10000});
  const dreadnought = page.getByRole('img',{name:'Locked Dreadnought Mk 1 at Home'});
  await expect(dreadnought.locator('.enemy-lock-in')).toHaveCSS('animation-name','enemy-lock-in');
  await button(page,'Continue').click();
  await expect(page.locator('.map-callout')).toHaveText('Home captured',{timeout:10000});
  await expect(debrief.getByRole('heading')).toHaveText('Our defense was overwhelmed');
  await expect(debrief).toContainText('Find where it came from.');
  await expect(ruler).toHaveAttribute('max','19');
  await expect(objective(page,'Control of Home')).toContainText('Lost');
  await expect(dreadnought).toHaveAccessibleDescription('COMBAT, Mk 1, 4 signature, 18 space attack, 10 planetary attack, 10 HP, 10 armor, cooldown 2, initiative 1, range 3, scan bonus 0, 4 build ticks, 15 materials, 4 crew');
  await expect(button(page,'Home lost')).toBeVisible();
  await expect(button(page,'Lost')).toHaveCSS('animation-name','failure-pulse');
  await button(page,'Lost').click(); await expect(page.getByRole('dialog')).toHaveAccessibleName('Retry this mission?');
  await expect(page.getByRole('dialog')).toContainText('tachyon burst');
  await button(page,'Cancel').click(); await expect(dreadnought).toBeVisible();
  await button(page,'Retry').click(); await button(page,'Retry mission').click();
  await expect(ruler).toHaveValue('1'); await expect(page.getByText(/Last cycle: Dreadnought Mk 1 took Home/)).toBeVisible();
  await expect(button(page,'Select Glass')).toHaveCount(0);
  await expect(debrief).toHaveCount(0);
  expect(await page.locator('html').evaluate((root) => root.scrollWidth<=innerWidth)).toBe(true);
});

test('command markers can be retimed and removed, and modes and yard work are visible on the map',async ({page}) => {
  await page.goto('/?mission=3');
  await expect(page.locator('.ge-resources')).toContainText('0/4');
  await button(page,'Select Home').click();
  await button(page,'Build Habitat at Home').click();
  await expect(page.locator('.ge-resources')).toContainText('0/5');
  await page.getByRole('slider').press('Home');
  await page.locator('[data-asset="home-yard"]').click(); await button(page,'Build Interceptor Mk 1 at Home Yard').click();
  await button(page,'Previous map').click();
  await expect(page.getByLabel('Building a ship',{exact:true})).toBeVisible();
  await ship(page).click(); await expect(page.getByRole('group',{name:'Ship mode'})).toHaveCount(0);
  await button(page,'Next map').click();
  await expect(page.locator('.ge-resources')).toContainText('0/5');
  await expect(page.locator('[data-asset="home-habitat"]')).toBeVisible();
  const defender = page.locator('[data-asset="defender"]');
  await expect(defender).toHaveAccessibleDescription('COMBAT, Mk 1, 1 signature, 2 space attack, 0 planetary attack, 1 HP, 1 armor, cooldown 0, initiative 4, range 3, scan bonus 0, 1 build ticks, 2 materials, 1 crew');
  await expect(defender.getByLabel('Engage mode',{exact:true})).toBeVisible();
  await button(page,'Next map').click(); await expect(defender.getByLabel('Engage mode',{exact:true})).toBeVisible();
  await button(page,'Next map').click();
  await ship(page).click(); await button(page,'Scan').click(); await button(page,'Scan Planets').click();
  await drag(page,button(page,'Scanner Mk 1: Scan, 6 → 8'),page.locator('.command-slot[data-step="7"]'));
  await expect(button(page,'Scanner Mk 1: Scan, 7 → 9')).toBeVisible(); await button(page,'Scanner Mk 1: Scan, 7 → 9').click();
  await expect(page.getByRole('slider')).toHaveValue('8');
  await button(page,'Delete command').click(); await expect(button(page,'Scanner Mk 1: Scan, 7 → 9')).toHaveCount(0);
  await defender.click(); await button(page,'Observe').click();
  await expect(page.getByRole('slider')).toHaveValue('8');
  await expect(button(page,'Observe')).toHaveAttribute('aria-pressed','true');
  await button(page,'Next map').click(); await expect(defender.getByLabel('Engage mode',{exact:true})).toHaveCount(0);
  await defender.click(); await button(page,'Raid system').click();
  await expect(button(page,'Interceptor Mk 1: Raid, 9 → 10')).toBeVisible();
  await expect(defender.getByLabel('Engage mode',{exact:true})).toBeVisible();
});

test('building advances the map, offers the next affordable ship, and shows Habitat completion',async ({page}) => {
  await page.goto('/?mission=3');
  const ruler = page.getByRole('slider',{name:'Timeline position'});
  const habitat = button(page,'Build Habitat at Home');
  await expect(habitat).toHaveCount(0);
  await button(page,'Select Home').click();
  const construction = page.getByRole('region',{name:'Home construction'});
  await expect(construction).toContainText('Adds 1 workforce slot per round once complete.');
  await expect(habitat).toHaveAccessibleDescription(/2 materials.*1 workforce.*2 rounds.*Adds 1 workforce slot per round once complete\./);
  await habitat.click();
  await expect(construction).toHaveCount(0);
  await expect(ruler).toHaveValue('4');
  await button(page,'Previous map').click();
  await expect(page.locator('.ge-resources')).toContainText('1/4');
  await button(page,'Habitat: +1 workforce on map 4').click();
  await expect(ruler).toHaveValue('4');
  await expect(page.locator('.ge-resources')).toContainText('0/5');
  await ruler.press('Home');
  await page.locator('[data-asset="home-yard"]').click();
  await expect(button(page,'Build Interceptor Mk 1 at Home Yard')).toHaveCount(1);
  await button(page,'Build Interceptor Mk 1 at Home Yard').click();
  await expect(ruler).toHaveValue('4');
  await ruler.press('Home');
  const defenderOrder = button(page,'Build Interceptor Mk 1 at Home Yard, 1 → 2');
  await defenderOrder.focus();
  await expect(page.locator('[data-asset="home-yard"] [data-command-highlight=true]')).toHaveCSS('animation-name','command-pulse');
  await expect(ruler).toHaveValue('1');
  await button(page,'Next map').click();
  await page.locator('[data-asset="home-yard"]').click();
  await page.getByRole('button',{name:/^Build Interceptor Mk 1 at Home Yard.*Starts on Map 6/}).click();
  await expect(ruler).toHaveValue('9');
  await expect(page.locator('[data-asset="reserve"]')).toBeVisible();
  await expect(defenderOrder).toBeVisible();
  await expect(button(page,'Build Interceptor Mk 1 at Home Yard, 6 → 7')).toBeVisible();
});

test('the Home Yard builds a new Scanner Mk 1 with the advertised cost and duration',async ({page}) => {
  await page.goto('/?mission=3');
  await page.locator('[data-asset="home-yard"]').click();
  const build = button(page,'Build Scanner Mk 1 at Home Yard');
  await expect(build).toHaveAccessibleDescription(/3 materials.*1 workforce.*2 rounds/);
  await build.click();
  await expect(page.getByRole('slider')).toHaveValue('4');
  const newRecon = page.locator('[data-asset="recon-2"]');
  await expect(newRecon).toBeVisible();
  await newRecon.click(); await expect(button(page,'Scan')).toBeVisible();
});

test('the Dreadnought defeats the defenders and the survey still reports actual results',async ({page}) => {
  await page.goto('/?mission=3');
  await page.locator('[data-asset="home-yard"]').click();
  await button(page,'Build Interceptor Mk 1 at Home Yard').click();
  await ship(page).click(); await button(page,'Select Fork').click();
  await ship(page).click(); await button(page,'Scan').click(); await button(page,'Scan System').click();
  await expect(objective(page,'Detailed scan: Fork')).toContainText('Planned');
  await expect(page.getByRole('img',{name:'Dreadnought at Home'})).toHaveCount(0);
  await button(page,'Resolve').click(); await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
  await expect(page.locator('.map-callout')).toHaveText('Dreadnought Mk 1 attacks Home',{timeout:12000});
  await expect(page.getByRole('img',{name:'Locked Dreadnought Mk 1 at Home'})).toBeVisible();
  await expect(objective(page,'Control of Home')).toContainText('Under attack');
  await expect(page.locator('[data-asset="defender"]')).toHaveCount(0);
  await button(page,'Continue').click();
  await expect(button(page,'Interceptor Mk 1 destroyed at Home, map 19')).toHaveCount(2);
  await button(page,'Continue').click();
  await expect(page.locator('.map-callout')).toHaveText('Home captured');
  await expect(objective(page,'Control of Home')).toContainText('Lost');
  await expect(objective(page,'Detailed scan: Fork')).toContainText('Scanned');
  await expect(objective(page,'Detailed scan: Glass')).toHaveCount(0);
  await expect(objective(page,'Return results to Home')).toContainText('Failed');
  await expect(button(page,'Retry')).toBeEnabled();
  await expect(page.getByRole('region',{name:'Mission debrief'})).toContainText('Our defense was overwhelmed');
  await expect(page.getByRole('region',{name:'Evidence'})).not.toContainText('Upload at');
});

test('rewinding an upload preserves its sightings and lets a later raid destroy the surveyed yard',async ({page}) => {
  test.setTimeout(50000);
  await page.goto('/?mission=3');
  const ruler = page.getByRole('slider',{name:'Timeline position'});
  const yard = page.getByRole('img',{name:'Locked Shipyard at Reed'});
  const contact = page.getByRole('img',{name:'Locked Scanner Mk 1 at Reed'});
  const lastKnownYard = page.getByRole('img',{name:'Last known Shipyard at Reed, map 8'});
  const lastKnownShip = page.getByRole('img',{name:'Last known Scanner Mk 1 at Reed, map 8'});
  await move(page,'Fork'); await ship(page).click(); await button(page,'Scan').click(); await button(page,'Scan Star').click();
  await move(page,'Home'); await beginResolve(page); await acceptChart(page);
  await move(page,'Fork'); await move(page,'Reed');
  await ship(page).click(); await button(page,'Scan').click(); await button(page,'Scan Planets').click();
  await expect(yard).toHaveCount(0);
  await expect(contact).toHaveCount(0);
  await expect(lastKnownYard).toHaveCount(0);
  await move(page,'Fork'); await move(page,'Home');
  await ship(page).click(); await button(page,'Transmit to Home Hub').click();
  await beginResolve(page); await acceptChart(page); await beginResolve(page);
  await expect(page.locator('.map-callout')).toHaveText('Scan results received',{timeout:8000});
  await expect(lastKnownYard).toHaveCSS('opacity','0.45');
  await expect(lastKnownShip).toHaveCSS('opacity','0.45');
  await expect(button(page,'Previous map')).toBeEnabled();
  await button(page,'Upload at Home, map 11').click();
  await button(page,'Sample at Reed, map 8').click();
  await expect(ruler).toHaveValue('8');
  await expect(button(page,'Resolve')).toBeEnabled();
  await expect(yard).toBeVisible();
  await expect(contact).toBeVisible();
  await expect(lastKnownYard).toHaveCount(0);
  await button(page,'Next map').click();
  await expect(lastKnownYard).toBeVisible();
  await expect(lastKnownShip).toBeVisible();
  await button(page,'Previous map').click();
  await button(page,'Previous map').click();
  await expect(yard).toBeVisible();
  await expect(contact).toHaveCount(0);
  await button(page,'Scanner Mk 1: Scan, 6 → 8').click(); await button(page,'Delete command').click();
  await expect(page.getByRole('alert')).toHaveText('This plan erases the scan that charted the system.');
  await expect(button(page,'Scanner Mk 1: Scan, 6 → 8')).toBeVisible();
  await ruler.press('Home');
  await expect(lastKnownYard).toHaveCount(0);
  await expect(lastKnownShip).toHaveCount(0);
  await button(page,'Select Home').click(); await button(page,'Build Habitat at Home').click();
  await expect(button(page,'Build Habitat at Home, 1 → 2')).toBeVisible();
  await ruler.press('Home');
  await page.locator('[data-asset="home-yard"]').click(); await button(page,'Build Interceptor Mk 1 at Home Yard').click();
  const defender = page.locator('[data-asset="defender"]');
  await defender.click(); await button(page,'Select Fork').click();
  await defender.click(); await button(page,'Select Reed').click();
  await button(page,'Next map').click(); await button(page,'Next map').click();
  await defender.click(); await button(page,'Raid system').click();
  await button(page,'Resolve').click(); await page.getByRole('dialog').getByRole('button',{name:'Continue'}).click();
  await expect(ruler).toHaveValue('1');
  await expect(page.locator('[data-asset="home-habitat"]')).toBeVisible();
  await expect(button(page,'Shipyard destroyed at Reed, map 9')).toBeVisible({timeout:8000});
  await expect(yard).toHaveCount(0);
  await expect(lastKnownYard).toHaveCount(0);
  await button(page,'Continue').click();
  await expect(page.locator('.map-callout')).toHaveText('Dreadnought Mk 1 attacks Home',{timeout:12000});
  await button(page,'Continue').click();
  await expect(page.locator('.map-callout')).toHaveText('Home captured',{timeout:12000});
  await expect(lastKnownYard).toHaveCount(0);
  await expect(lastKnownShip).toBeVisible();
  await button(page,'Upload at Home, map 11').click();
  await button(page,'Sample at Reed, map 8').click();
  await expect(yard).toBeVisible();
  await expect(contact).toBeVisible();
});