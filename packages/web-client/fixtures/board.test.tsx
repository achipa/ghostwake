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
  expect(html).toContain('No current evidence.');
  expect(html).toContain('Control of Home');
  expect(html).toContain('First Contact');
  expect(html).toContain('Detailed scan:');
  expect(html).not.toContain('aria-label="Tick 18"');
  expect(html).not.toMatch(/Dreadnought|Last cycle: yard|That ship took longer/);
});

const channel = process.env.W6_BROWSER_CHANNEL;

it('shows the active scan ceiling on each map and clears it when the scanner moves', () => {
  const view = { ...shellState.view, rules: { ...shellState.view.rules, passiveScanning: false } };
  const draft: Draft = [
    { kind: 'Scan', tick: 1, unitId: 'recon' },
    { kind: 'Scan', tick: 2, unitId: 'recon' },
    { kind: 'Move', tick: 3, unitId: 'recon', site: 'Fork' },
    { kind: 'Scan', tick: 4, unitId: 'recon' },
  ];
  const preview = previewKnown(view, draft);
  const renderMap = (tick: number) => renderToStaticMarkup(<App session={{
    getState: () => ({ ...shellState, view, draft, preview, tick }), subscribe: () => () => {}, dispatch: vi.fn(),
  }}/>);
  expect(renderMap(0)).toContain('aria-label="Home detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(1)).toContain('aria-label="Home detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(2)).toContain('aria-label="Home detection ceiling: S" data-scan-ceiling="1"');
  expect(renderMap(3)).not.toContain('aria-label="Fork detection ceiling:');
  expect(renderMap(4)).toContain('aria-label="Fork detection ceiling: L" data-scan-ceiling="3"');
});

it('counts detailed surveys, not merely packets received at Home', () => {
  const [receiver,,carrier] = shellState.view.initial.ownAssets;
  const packet: Disclosure = {kind:'delivery',id:'mixed-depths',delivery:{tick:10,carrier:carrier!,receiver:receiver!,endpoint:'Home',path:[],samples:[
    {tick:2,site:'Fork',observer:carrier!,minimumSignature:3,detected:[]},
    {tick:7,site:'Glass',observer:carrier!,minimumSignature:1,detected:[]},
  ]}};
  const state = {...shellState,view:{...shellState.view,facts:[packet]}};
  const html = renderToStaticMarkup(<App session={{getState:() => state,subscribe:() => () => {},dispatch:vi.fn()}}/>);
  expect(html).toContain('Detailed scan: Fork</span><small>Pending');
  expect(html).not.toContain('Detailed scan: Glass');
  expect(html).toContain('Return results to Home</span><small>Pending');
  const forkOnly = {...packet,delivery:{...packet.delivery,samples:[{...packet.delivery.samples[0]!,minimumSignature:1 as const}]}};
  const delivered = {...state,view:{...state.view,facts:[forkOnly]}};
  const deliveredHtml = renderToStaticMarkup(<App session={{getState:() => delivered,subscribe:() => () => {},dispatch:vi.fn()}}/>);
  expect(deliveredHtml).toContain('Detailed scan: Fork</span><small>Received');
  expect(deliveredHtml).toContain('Return results to Home</span><small>Delivered');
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

  it('dispatches slot edits from the selected ship and confirms before resolving', async () => {
    await checkPage(async (page) => {
      await page.goto(url);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button('Select Reed').press('Space');
      expect(await button('Select Reed').getAttribute('aria-pressed')).toBe('true');
      await page.locator('[data-asset="recon"]').press('Enter');
      expect(await page.getByRole('group',{name:'Ship mode'}).count()).toBe(0);
      await button('Scan').click();
      await button('Scan Star').click();
      await button('Scanner Mk 1: Scan, 1 → 2').click();
      await button('Delete command').click();
      expect(await button('Resolve').isDisabled()).toBe(true);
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
      await button('Upload at Fork, map 11').tap();
      await button('Sample at Anvil, map 9').tap();
      expect(await page.getByRole('slider',{name:'Timeline position'}).inputValue()).toBe('9');
      expect(await page.getByText(/Signature floor L/).isVisible()).toBe(true);
      await button('Reset attempt').tap();
      expect(await page.getByRole('img', { name: 'Last cycle: yard sighted here, map 9.' }).isVisible()).toBe(true);
      expect(await page.getByText('No current evidence.').isVisible()).toBe(true);
      expect(await page.getByRole('img',{name:'Locked Shipyard at Anvil'}).count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }, true);
  }, 20_000);
});