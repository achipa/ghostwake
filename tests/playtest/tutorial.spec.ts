import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, move, order, piece, resolve, ruler, sites, step } from './board';

test('orientation introduces the Star chart, Earth, Timeline and Mission, in order', async ({page,isMobile}) => {
  await page.goto('/');
  const tour = page.getByRole('dialog');
  await expect(tour).toHaveAccessibleName('Star chart');
  const overview = page.locator('.ge-map-overview');
  const overviewLabels = ['Timeline moment','Wormhole connection','Planetary location'];
  await expect(overview.locator('text')).toHaveText(overviewLabels);
  await expect(overview.locator('polyline')).toHaveCount(3);
  const nearestTarget = await overview.locator('polyline').nth(2).evaluate((line, mapSelector) => {
    const target = line.getAttribute('points')!.split(' ')[0]!.split(',').map(Number);
    const planetDistances = [...document.querySelectorAll(`${mapSelector} .ge-site`)].map((site) => {
      const parent = site.parentElement;
      if (!(parent instanceof SVGGElement)) throw new Error('Expected the planet wrapper to be an SVG group');
      const transform = parent.transform.baseVal.consolidate()!.matrix;
      return Math.hypot(transform.e - 35, transform.f - 410);
    });
    const targetDistance = Math.hypot(target[0]! + 22 - 35, target[1]! - 410);
    return { targetDistance, nearestDistance: Math.min(...planetDistances) };
  }, '.ge-map');
  expect(nearestTarget.targetDistance).toBeCloseTo(nearestTarget.nearestDistance, 4);
  await expect(tour.locator('#tour-copy > span > strong')).toHaveText(overviewLabels.map((label) => `${label}:`));
  await expect(tour).toContainText('Every jump takes one tick, regardless of distance.');
  await expect(tour.locator('#tour-copy')).not.toContainText(/ship|commands/i);
  const overviewDialog = (await tour.boundingBox())!;
  const chartBounds = (await page.locator('.ge-map').boundingBox())!;
  const chartHeading = (await page.locator('.ge-map-code').boundingBox())!;
  for (const label of await overview.locator('text').all()) {
    const bounds = (await label.boundingBox())!;
    expect(bounds.x).toBeGreaterThan(chartBounds.x);
    expect(bounds.x + bounds.width).toBeLessThan(chartHeading.x);
    expect(bounds.y + bounds.height).toBeLessThan(overviewDialog.y);
  }
  await expect(tour.locator('select')).toHaveCount(0);
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Earth at a glance');
  await expect(overview).toHaveCount(0);
  await expect(tour).toContainText('2 / 4');
  await expect(tour.getByText("Ghostwake: This animation means the ship's commands can still be altered.",{exact:true})).toBeVisible();
  const annotations = page.locator('.ge-map-anatomy');
  const labels = ['Ghostwake','Ship','Planet','Planet name','Scanned wake ceiling','Building'];
  await expect(annotations.locator('text')).toHaveText(labels);
  const rows = tour.locator('#tour-copy > span');
  await expect(rows.locator('strong')).toHaveText(labels.map((label) => `${label}:`));
  if (!isMobile) {
    const lineCounts = await rows.evaluateAll((items) => items.map((item) =>
      Math.round(item.getBoundingClientRect().height / parseFloat(getComputedStyle(item).lineHeight))));
    expect(lineCounts).toEqual(labels.map(() => 1));
  }
  const dialogBounds = (await tour.boundingBox())!;
  const earthBounds = (await annotations.locator(':scope > rect').boundingBox())!;
  const mapBounds = (await page.locator('.ge-map').boundingBox())!;
  for (const name of labels) {
    const label = annotations.getByText(name,{exact:true});
    await expect(label).toBeVisible();
    const bounds = (await label.boundingBox())!;
    expect(bounds.y + bounds.height,`${name} is above the tutorial dialog`).toBeLessThan(dialogBounds.y);
    expect(bounds.x,`${name} is within the map viewport`).toBeGreaterThan(mapBounds.x);
    expect(bounds.x + bounds.width,`${name} is left of Earth's highlight`).toBeLessThan(earthBounds.x);
  }
  await expect(annotations.locator('polyline')).toHaveCount(6);
  await tour.getByRole('button',{name:'Back',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Star chart');
  await expect(overview.locator('text')).toHaveText(overviewLabels);
  await expect(annotations).toHaveCount(0);
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Timeline');
  await expect(annotations).toHaveCount(0);
  await expect(tour.locator('strong')).toHaveText('Resolve');
  await expect(tour).toContainText('Resolve to execute your planned commands');
  await expect(tour.locator('select')).toHaveCount(0);
  await tour.getByRole('button',{name:'Next',exact:true}).click();
  await expect(tour).toHaveAccessibleName('Mission');
  await expect(tour).toContainText('Open Mission & log to find the mission briefing');
  await expect(tour).not.toContainText(/Dawn|Wormhole|Scanner|Scout/);
  await expect(tour.locator('select')).toHaveCount(0);
  await tour.getByRole('button',{name:'Start mission',exact:true}).click();
  await expect(tour).toBeHidden();
  const briefing = page.getByRole('region',{name:'Mission briefing'});
  await expect(briefing.getByRole('combobox',{name:'Mission picker'})).toBeVisible();
  await expect(page.locator('.ge-header select')).toHaveCount(0);
  const resolveButton = page.getByRole('region',{name:'Timeline'}).getByRole('button',{name:'Resolve',exact:true});
  await expect(resolveButton.locator('strong')).toHaveCSS('font-weight','700');
  await resolveButton.click();
  await expect(page.getByRole('dialog',{name:'Resolve this timeline?'})).toBeVisible();
  await button(page,'Cancel').click();
  await expect(sites(page)).toHaveCount(4);
  await expect(button(page,'Timeline')).toBeVisible();
  await expect(page.locator('.ge-map-code')).toHaveText('Star chart / t 0');
});

test('rewind the Ghost Scout without losing the Scanner report, then start the next mission fresh', async ({page}) => {
  await page.goto('/?mission=dawn-of-wormhole-travel');
  await button(page,'Skip tutorial').click();
  const map = page.getByRole('group',{name:'Star map'});
  const missionProgress = page.getByRole('region',{name:'Mission progress'});
  const briefing = page.getByRole('region',{name:'Mission briefing'});
  await expect(briefing.locator('.objectives > li')).toHaveText([
    'Find crystals (size L) resonating with unstable wormhole',
    'Scan crystals (size L) that resonate with the wormhole and return scan to Earth',
  ]);
  await expect(briefing).not.toContainText(/Scanner-1|Scout-1|two ships/);
  const earthPosition = () => map.getByRole('button',{name:'Select Earth',exact:true})
    .evaluate((planet) => planet.parentElement?.getAttribute('transform'));
  const dawnEarth = await earthPosition();
  const badge = (name: string) => map.getByRole('img',{name,exact:true});
  const uncharted = (name: string) => map.getByRole('button', { name: `Select ${name}`, exact: true })
    .getByLabel('System uncharted', { exact: true });
  await expect(page.getByRole('heading',{name:'Dawn of Wormhole Travel'})).toBeVisible();
  await expect(missionProgress.getByText('Wormhole Critical: Tick 0 / 5')).toBeVisible();
  await expect(page.locator('.time-number')).toHaveText(['0','1','2','3','4','5']);
  await expect(page.locator('.map-controls')).not.toContainText('Wormhole Critical');
  const completedScan = badge('Earth scan complete');
  await expect(completedScan.locator('.lucide-check')).toBeVisible();
  await expect(completedScan.locator('text')).toHaveCount(0);
  await expect(completedScan.locator('title')).toHaveText('Scan complete, all ships and wakes detectable');
  await expect(completedScan).toHaveAccessibleDescription('Scan complete, all ships and wakes detectable');
  await expect(badge('Barnard b detection ceiling: XL')).toHaveCount(0);
  await expect(sites(page)).toHaveCount(4);
  await expect(page.locator('.ge-lane')).toHaveCount(3);
  await expect(page.getByText('Workforce',{exact:true})).toHaveCount(0);

  await move(page,'scanner-1',0,'proxima-b');
  await move(page,'scout-1',0,'barnard-b');
  await step(page,2);
  await expect(map.getByText('Star chart / t 2',{exact:true})).toBeVisible();
  await expect(missionProgress.getByText('Scan & Retrieval: 1/2')).toBeVisible();
  await expect(map.getByText(/Scan & Retrieval/)).toHaveCount(0);
  await expect(badge('Barnard b detection ceiling: XL')).toBeVisible();
  await expect(badge('Proxima b detection ceiling: L')).toHaveAccessibleDescription('The badge shows the smallest object size detectable at Proxima b on this map. Size L and larger can be detected.');
  await piece(page,'scout-1').press('Enter');
  await expect(button(page,'Transmit')).toBeDisabled();
  await expect(button(page,'Transmit to Earth Hub')).toHaveCount(0);
  await piece(page,'scanner-1').press('Enter');
  await expect(button(page,'Transmit to Earth Hub')).toHaveCount(0);
  await expect(page.getByText('The Ansible Hub only receives locally.',{exact:false})).toBeVisible();
  await button(page,'Select Earth').press('Enter');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','earth');
  await expect(missionProgress.getByText('Scan & Retrieval: 2/2')).toBeVisible();
  await expect(map.getByRole('img',{name:/Proxima b detection ceiling/})).toHaveCount(0);
  await order(page,'scanner-1',3,'Transmit to Earth Hub');
  await resolve(page);

  const report = missionProgress.getByText('LOCKED INTEL: DO NOT SCAN BARNARD B \u2014 SAFE CRYSTALS AT ROSS 128 B');
  await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible();
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','proxima-b');
  await expect(piece(page,'scout-1')).toHaveAttribute('data-site','barnard-b');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','false');
  await expect(piece(page,'scanner-1').locator('.ghost-glyph')).toHaveCSS('color','rgb(165, 228, 218)');
  await expect(uncharted('Proxima b')).toBeVisible();
  await expect(report).toHaveCount(0);
  const discovery = page.getByRole('dialog',{name:'Scanner report'});
  await expect(discovery).toHaveAccessibleDescription('Crystals in Proxima b are sadly not resonating with the wormhole... But with the crystals in Barnard b! This means Ross 128 b is our only hope!');
  await discovery.getByRole('button',{name:'OK'}).click();
  await expect(discovery).toBeHidden();
  await expect(page.getByRole('status').filter({hasText:'Playback paused'})).toBeVisible();
  await expect(report).toBeVisible();
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-site','earth');
  await expect(ruler(page)).toHaveValue('4');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','true');
  await expect(piece(page,'scanner-1').locator('circle.piece-base')).toHaveCSS('stroke','rgb(165, 228, 218)');
  await expect(piece(page,'scanner-1').locator('.ghost-echo')).toHaveCount(0);
  await expect(piece(page,'earth-hub').locator('rect.piece-base')).toHaveCSS('stroke','rgb(165, 228, 218)');
  await expect(uncharted('Proxima b')).toHaveCount(0);
  await expect(uncharted('Barnard b')).toBeVisible();
  await continueFlight(page);
  await expect(page.locator('[data-diagnostic="VOLATILE_SCAN_BREACH"]')).toContainText("Don't Reset! Scrub the timeline back to Tick 0");
  const rewindHint = page.locator('.time-number[data-rewind="true"]');
  await expect(rewindHint).toHaveText('0');
  await expect(rewindHint).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(page.locator('.time-number[data-active="true"]')).toHaveText(['4']);
  await expect(piece(page,'scout-1')).toHaveAttribute('data-locked','false');
  await expect(piece(page,'scout-1').locator('.ghost-echo')).toHaveCount(2);

  await ruler(page).press('Home');
  await expect(ruler(page)).toHaveValue('0');
  await expect(report).toBeVisible();
  await piece(page,'scanner-1').press('Enter');
  await button(page,'Select Barnard b').press('Enter');
  await expect(page.getByRole('alert').filter({hasText:"ESS Beagle (Scanner Mk 1)'s path is locked through Tick 3"})).toBeVisible();
  await move(page,'scout-1',0,'ross-128-b');
  await move(page,'scout-1',3,'earth');
  await expect(ruler(page)).toHaveValue('4');
  await expect(missionProgress.getByText('Wormhole Critical: Tick 4 / 5')).toBeVisible();
  await piece(page,'scout-1').press('Enter');
  const finalUpload = button(page,'Transmit to Earth Hub');
  await expect(finalUpload).toHaveClass(/ge-primary/);
  await finalUpload.click();
  await resolve(page);
  await expect(piece(page,'scout-1')).toHaveAttribute('data-site','ross-128-b');
  await expect(piece(page,'scanner-1')).toHaveAttribute('data-locked','true');
  await expect(page.getByRole('status')).toHaveText('Resolving');
  await continueFlight(page);
  const completion = page.getByRole('dialog',{name:'Wormhole stabilized'});
  await expect(completion).toHaveAccessibleDescription('Congratulations! The unstable wormhole has been closed, and now we know enough to safely travel across the wormholes.');
  await completion.getByRole('button',{name:'OK'}).click();
  await expect(page.getByRole('status')).toHaveText('Victory');
  await expect(evidence(page).getByRole('button',{name:/Upload at Earth/})).toHaveText([
    'Tick 4: Upload at Earth', 'Tick 5: Upload at Earth',
  ]);
  await expect(page.locator('.time-number[data-active="true"]')).toHaveText(['5']);
  await expect(piece(page,'scout-1')).toHaveAttribute('data-locked','true');
  await expect(piece(page,'earth-hub')).toHaveAttribute('data-locked','true');
  await expect(rewindHint).toHaveCount(0);
  await expect(discovery).toHaveCount(0);
  await expect(report).toBeVisible();

  await button(page,'Next mission').click();
  await expect(page.getByRole('heading',{name:'We Are Not Alone',level:1})).toBeVisible();
  await expect(ruler(page)).toHaveValue('1');
  await expect(sites(page)).toHaveCount(8);
  await expect(map.locator('.ge-planet-body')).toHaveCount(4);
  await expect(button(page,'Show all')).toHaveAttribute('aria-pressed','false');
  await expect(piece(page,'scout-1')).toBeVisible();
  await expect(piece(page,'scanner-1')).toBeVisible();
  await expect(piece(page,'earth-destroyer')).toHaveCount(0);
  await expect(completedScan).toBeVisible();
  expect(await earthPosition()).toBe(dawnEarth);
  await expect(missionProgress).toHaveCount(0);
  await expect(evidence(page)).toContainText('No events finalized in this run.');
  await expect(page.locator('.command-chip')).toHaveCount(0);
});

test('the Scanner explains its discovery even when both ships scan the same system', async ({page}) => {
  await page.goto('/?mission=dawn-of-wormhole-travel');
  await button(page,'Skip tutorial').click();
  await move(page,'scanner-1',0,'proxima-b');
  await move(page,'scout-1',0,'proxima-b');
  await move(page,'scanner-1',2,'earth');
  await order(page,'scanner-1',3,'Transmit to Earth Hub');
  await resolve(page);

  const discovery = page.getByRole('dialog',{name:'Scanner report'});
  await expect(discovery).toHaveAccessibleDescription('Crystals in Proxima b are sadly not resonating with the wormhole... This means Barnard b is our only hope!');
  await discovery.getByRole('button',{name:'OK'}).click();
  await expect(discovery).toBeHidden();
  await expect(page.getByRole('region',{name:'Timeline'}).getByRole('button',{name:'Continue'})).toBeVisible();
  await expect(ruler(page)).toHaveValue('4');
});

test('the Scanner reports resonance at Ross 128 b when the Scout stays at Earth', async ({page}) => {
  await page.goto('/?mission=dawn-of-wormhole-travel');
  await button(page,'Skip tutorial').click();
  await move(page,'scanner-1',0,'proxima-b');
  await move(page,'scanner-1',2,'earth');
  await order(page,'scanner-1',3,'Transmit to Earth Hub');
  await resolve(page);

  const discovery = page.getByRole('dialog',{name:'Scanner report'});
  await expect(discovery).toHaveAccessibleDescription('Crystals in Proxima b are sadly not resonating with the wormhole... But with the crystals in Ross 128 b! This means Barnard b is our only hope!');
  await discovery.getByRole('button',{name:'OK'}).click();
  await expect(piece(page,'scout-1')).toHaveAttribute('data-site','earth');
  await expect(page.getByRole('region',{name:'Timeline'}).getByRole('button',{name:'Continue'})).toBeVisible();
});
