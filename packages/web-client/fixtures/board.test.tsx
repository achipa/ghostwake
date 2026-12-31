import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { Disclosure, Draft } from '@ghostwake/sim-core/client';
import { previewKnown } from '@ghostwake/sim-core';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { shellState } from './redacted-shell';

it('renders the redacted opening without draft orders, yard echoes, or enemy intel', () => {
  const html = renderToStaticMarkup(<App session={{ getState: () => shellState, subscribe: () => () => {}, dispatch: vi.fn() }}/>);
  expect(html).toContain('aria-label="Star map"');
  expect(html).toContain('aria-label="Timeline position"');
  expect(html).toContain('No events finalized in this run.');
  expect(html).toContain('Control of Earth');
  expect(html).toContain('First Contact');
  expect(html).toContain('Survey: Barnard b or Ross 128 b');
  expect(html).not.toContain('aria-label="Tick 18"');
  expect(html).not.toMatch(/Dreadnought|Last cycle: yard|That ship took longer/);
});

const channel = process.env.W6_BROWSER_CHANNEL;

it('shows the active scan ceiling on each map and clears it when the scanner moves', () => {
  const view = { ...shellState.view, rules: { ...shellState.view.rules, passiveScanning: false } };
  const draft: Draft = [
    { kind: 'Scan', tick: 1, unitId: 'recon' },
    { kind: 'Scan', tick: 2, unitId: 'recon' },
    { kind: 'Move', tick: 3, unitId: 'recon', site: 'proxima-b' },
    { kind: 'Scan', tick: 4, unitId: 'recon' },
  ];
  const preview = previewKnown(view, draft);
  const renderMap = (tick: number) => renderToStaticMarkup(<App session={{
    getState: () => ({ ...shellState, view, draft, preview, tick }), subscribe: () => () => {}, dispatch: vi.fn(),
  }}/>);
  expect(renderMap(0)).toContain('aria-label="Earth detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(1)).toContain('aria-label="Earth detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(2)).toContain('aria-label="Earth detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(3)).not.toContain('aria-label="Proxima b detection ceiling:');
  expect(renderMap(4)).toContain('aria-label="Proxima b detection ceiling: L" data-scan-ceiling="3"');
});

it('counts an uploaded branch survey but not a sample of Proxima b itself', () => {
  const [receiver,,carrier] = shellState.view.initial.ownAssets;
  const packet: Disclosure = {kind:'delivery',id:'branch-upload',delivery:{tick:5,carrier:carrier!,receiver:receiver!,endpoint:'earth',path:[],samples:[
    {tick:2,site:'proxima-b',observer:carrier!,minimumSignature:3,detected:[]},
  ]}};
  const state = {...shellState,view:{...shellState.view,facts:[packet]}};
  const html = renderToStaticMarkup(<App session={{getState:() => state,subscribe:() => () => {},dispatch:vi.fn()}}/>);
  expect(html).toContain('Survey: Barnard b or Ross 128 b</span><small>Pending');
  expect(html).toContain('Upload the branch survey</span><small>Pending');
  const branch = {...packet,delivery:{...packet.delivery,samples:[{...packet.delivery.samples[0]!,site:'barnard-b'}]}};
  const delivered = {...state,view:{...state.view,facts:[branch]}};
  const deliveredHtml = renderToStaticMarkup(<App session={{getState:() => delivered,subscribe:() => () => {},dispatch:vi.fn()}}/>);
  expect(deliveredHtml).toContain('Survey: Barnard b or Ross 128 b</span><small>Received');
  expect(deliveredHtml).toContain('Upload the branch survey</span><small>Delivered');
});

describe.skipIf(!channel)('W6 interactive component checks', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let url: string;

  beforeAll(async () => {
    server = await createServer({ configFile: false, root: fileURLToPath(new URL('..', import.meta.url)), server: { host: '127.0.0.1', port: 0 } });
    await server.listen();
    url = new URL('fixtures/board-check.html', server.resolvedUrls!.local[0]!).href;
    browser = await chromium.launch({ ...(channel === 'chromium' ? {} : { channel: channel! }) });
  }, 30_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  async function checkPage(run: (page: Page) => Promise<void>, mobile = false) {
    const page = await browser.newPage(mobile ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await run(page);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }

  it('switches ship rings and echoes as the timeline enters and leaves locked maps', async () => {
    await checkPage(async (page) => {
      await page.goto(`${url}?mode=evidence`);
      const recon = page.locator('[data-asset="recon"]');
      const enemy = page.getByRole('img', { name: /Interceptor.* at Barnard b/ });
      for (const ship of [recon,enemy]) {
        await ship.locator('.piece-base').waitFor({timeout:3000});
        expect(await ship.locator('.ghost-echo').count()).toBe(0);
      }

      const scrub = (key: string) => page.getByRole('slider',{name:'Timeline position'}).press(key);
      await scrub('ArrowDown');
      await enemy.locator('.ghost-glyph').waitFor({timeout:3000});
      expect(await enemy.locator('.piece-base').count()).toBe(0);
      expect(await enemy.locator('.ghost-echo').count()).toBe(2);
      await recon.locator('.piece-base').waitFor({timeout:3000});

      await scrub('ArrowUp');
      await scrub('ArrowUp');
      await recon.locator('.ghost-glyph').waitFor({timeout:3000});
      expect(await recon.locator('.piece-base').count()).toBe(0);
      const echoes = recon.locator('.ghost-echo');
      expect(await echoes.count()).toBe(2);
      expect(await echoes.evaluateAll((elements) => elements.map((echo) => {
        const {animationName,filter,opacity,pointerEvents} = getComputedStyle(echo);
        return {animationName,filter,opacity,pointerEvents};
      }))).toEqual(Array(2).fill({animationName:'ghost-orbit',filter:'blur(1.5px)',opacity:'0.38',pointerEvents:'none'}));
      expect(await echoes.evaluateAll((elements) => elements.map((echo) => {
        const [orbit] = echo.getAnimations();
        orbit!.pause();
        return [0,600].map((time) => {
          orbit!.currentTime = time;
          const {e,f} = new DOMMatrixReadOnly(getComputedStyle(echo).transform);
          return [Math.round(e) || 0,Math.round(f) || 0];
        });
      }))).toEqual([[[4,0],[0,4]],[[-4,0],[0,-4]]]);
      expect(await recon.locator('.ghost-glyph').evaluate((glyph) => getComputedStyle(glyph).animationName)).toBe('none');

      await page.emulateMedia({reducedMotion:'reduce'});
      expect(await echoes.evaluateAll((elements) => elements.map((echo) => getComputedStyle(echo).animationName))).toEqual(['none','none']);
      await scrub('ArrowDown');
      await recon.locator('.piece-base').waitFor({timeout:3000});
      expect(await recon.locator('.ghost-echo').count()).toBe(0);
    });
  }, 20_000);

  it('uses solid squares for locked buildings and square echoes for unlocked buildings', async () => {
    await checkPage(async (page) => {
      await page.goto(`${url}?mode=evidence`);
      const yard = page.getByRole('img', {name:/Shipyard at Barnard b/});
      const hub = page.locator('[data-asset="earth-hub"]');
      const expectLocked = async (building: typeof yard) => {
        await building.locator('rect.piece-base').waitFor({timeout:3000});
        expect(await building.locator('.ghost-border').count()).toBe(0);
      };
      const expectGhost = async (building: typeof yard) => {
        await building.locator('.ghost-glyph').waitFor({timeout:3000});
        expect(await building.locator('.piece-base').count()).toBe(0);
        expect(await building.locator('rect.ghost-border').count()).toBe(2);
      };

      await expectLocked(yard);
      await expectGhost(hub);
      await page.getByRole('button',{name:'Next map',exact:true}).click();
      await expectGhost(yard);
      for (let index = 0; index < 2; index++) await page.getByRole('button',{name:'Next map',exact:true}).click();
      await expectLocked(hub);
    });
  }, 20_000);

  it('dispatches slot edits from the selected ship and confirms before resolving', async () => {
    await checkPage(async (page) => {
      await page.goto(url);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button('Select Ross 128 b').press('Space');
      expect(await button('Select Ross 128 b').getAttribute('aria-pressed')).toBe('true');
      await page.locator('[data-asset="recon"]').press('Enter');
      expect(await page.getByRole('group',{name:'Ship mode'}).count()).toBe(0);
      await button('Scan').click();
      await button('Scan Star').click();
      await button('Scanner Mk 1: Scan, 1 → 2').click();
      await button('Delete command').click();
      expect(await button('Resolve').isEnabled()).toBe(true);
      await page.locator('[data-asset="recon"]').press('Enter');
      await button('Scan').click();
      await button('Scan Star').click();
      await button('Resolve').click();
      expect(await page.getByRole('dialog').isVisible()).toBe(true);
      await button('Cancel').click();
      const commands = await page.evaluate(() => Reflect.get(window, 'boardCommands'));
      expect(commands).toEqual(expect.arrayContaining([
        { kind: 'edit-draft', requireLegal:true, edits: [{ kind: 'upsert', order: { kind: 'Scan', tick: 1, unitId: 'recon' } }] },
        { kind: 'edit-draft', requireLegal:true, edits: [{ kind: 'remove', slot: { kind: 'action', tick: 1, unitId: 'recon' } }] },
      ]));
      expect(commands).not.toContainEqual({kind:'resolve'});
    });
  }, 20_000);

  it('explains a current sample lock, then renders the same sighting as a nonbinding echo on mobile', async () => {
    await checkPage(async (page) => {
      await page.goto(`${url}?mode=evidence`);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button('Sample at Barnard b, map 9 on map').tap();
      expect(await page.getByRole('slider',{name:'Timeline position'}).inputValue()).toBe('9');
      expect(await page.getByText(/Signature floor L/).isVisible()).toBe(true);
      await button('Reset attempt').tap();
      expect(await page.getByRole('img', { name: 'Last cycle: yard sighted here, map 9.' }).isVisible()).toBe(true);
      expect(await page.getByText('No events finalized in this run.').isVisible()).toBe(true);
      expect(await page.getByRole('img',{name:'Locked Shipyard at Barnard b'}).count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }, true);
  }, 20_000);

  it('emphasizes related commands from map hover, keyboard focus and selection', async () => {
    await checkPage(async (page) => {
      await page.goto(`${url}?mode=command-focus`);
      const asset = (id: string) => page.locator(`[data-asset="${id}"]`);
      const command = (name: RegExp) => page.getByRole('region',{name:'Timeline'}).getByRole('button',{name});
      const scan = command(/Scanner Mk 1: Scan/);
      const upload = command(/Scanner Mk 1: Transmit/);
      const move = command(/Destroyer Mk 1: Move/);
      const build = command(/Build Destroyer Mk 1/);
      expect(await scan.locator('.ghost-echo').count()).toBe(0);
      expect(await move.locator('.ghost-echo').count()).toBe(2);
      expect(await move.locator('.ghost-echo').first().evaluate((echo) => getComputedStyle(echo).animationName)).toBe('ghost-orbit');

      await asset('recon').click();
      await page.getByRole('heading',{name:'Timeline',exact:true}).hover();
      expect(await scan.getAttribute('data-emphasis')).toBe('related');
      expect(await upload.getAttribute('data-emphasis')).toBe('related');
      expect(await move.evaluate((chip) => getComputedStyle(chip).opacity)).toBe('0.45');

      await asset('earth-yard').hover();
      expect(await build.getAttribute('data-emphasis')).toBe('related');
      expect(await scan.getAttribute('data-emphasis')).toBe('muted');
      await page.getByRole('heading',{name:'Timeline',exact:true}).hover();
      expect(await scan.getAttribute('data-emphasis')).toBe('related');

      await asset('earth-yard').press('Enter');
      expect(await build.getAttribute('data-emphasis')).toBe('related');
      expect(await upload.getAttribute('data-emphasis')).toBe('muted');
      await asset('earth-hub').press('Enter');
      expect(await upload.getAttribute('data-emphasis')).toBe('related');
      expect(await scan.getAttribute('data-emphasis')).toBe('muted');
    });
  }, 20_000);
});