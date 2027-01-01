import { describe, expect, it } from 'vitest';
import { resolveEpoch } from '../engine/index.js';
import type { EpochTrace, Order } from '../model.js';
import { mission03Variant } from './mission-03-welcome-to-the-neighborhood.js';

describe('Mission 3: Welcome to the Neighborhood', () => {
  it('starts with the exact fleet and blocks Shipyard construction', () => {
    const variant = mission03Variant(3);
    const fleet = variant.setup.initialAssets.filter((asset) => asset.faction === 'player' && asset.site === 'earth'
      && ['SCOUT', 'SCANNER', 'TENDER', 'CRUISER', 'DESTROYER'].includes(asset.assetClass));
    expect(fleet.map((asset) => asset.assetClass).sort()).toEqual([
      'CRUISER', 'DESTROYER', 'SCANNER', 'SCOUT', 'TENDER', 'TENDER',
    ]);
    expect(fleet.map(({id,name}) => [id,name])).toEqual(expect.arrayContaining([
      ['scout-1','ESS Acadia'], ['scanner-1','ESS Beagle'], ['tender-1','ESS Rhein'],
      ['tender-2','ESS Yellowstone'], ['cruiser-1','ESS Bahia'], ['destroyer-1','ESS Grom'],
    ]));
    const blocked = resolveEpoch({
      setup: { ...variant.setup, lastTick: 1 },
      orders: { player: [{ kind: 'Build', tick: 1, assetClass: 'DESTROYER', outputId: 'illegal-destroyer',
        source: { kind: 'yard', yardId: 'earth-yard' } }], ai: [] },
    });
    expect(blocked.orderIssues).toEqual([expect.objectContaining({ code: 'illegal-job' })]);
  });

  it('deploys two Tenders and builds two On-World Extractors for victory', () => {
    const variant = mission03Variant(4);
    const setup = { ...variant.setup, lastTick: 6,
      initialAssets: variant.setup.initialAssets.filter((asset) => asset.faction !== 'monsters') };
    const orders: Order[] = [
      { kind: 'Move', unitId: 'tender-1', tick: 1, site: 'proxima-b' },
      { kind: 'Move', unitId: 'tender-2', tick: 1, site: 'barnard-b' },
      { kind: 'DeployColony', unitId: 'tender-1', tick: 2 },
      { kind: 'DeployColony', unitId: 'tender-2', tick: 2 },
      { kind: 'Build', tick: 3, assetClass: 'EXTRACTOR', outputId: 'extractor-1',
        source: { kind: 'independent', site: 'proxima-b' }, domain: 'ON_WORLD', mark: 1 },
      { kind: 'Build', tick: 3, assetClass: 'EXTRACTOR', outputId: 'extractor-2',
        source: { kind: 'independent', site: 'barnard-b' }, domain: 'ON_WORLD', mark: 1 },
    ];
    const result = resolveEpoch({ setup, orders: { player: orders, ai: [] }, evaluateTerminal: variant.evaluateTerminal });
    expect(result.snapshots.at(-1)?.economy.player.materials).toBe(0);
    expect(result.snapshots.at(-1)?.assets.filter((asset) => asset.assetClass === 'EXTRACTOR')).toHaveLength(2);
    expect(result.outcome).toEqual(expect.objectContaining({ kind: 'mission-complete', cause: 'Two colonies are operational and Earth is intact.' }));
  });

  it.each([
    ['tender-1', 'TENDER', 'tender-1 was destroyed before deployment.'],
    ['habitat-tender-1', 'HABITAT', 'A deployed colony HABITAT was destroyed.'],
    ['extractor-1', 'EXTRACTOR', 'A deployed colony EXTRACTOR was destroyed.'],
  ] as const)('immediately defeats when %s is destroyed', (id, assetClass, cause) => {
    const variant = mission03Variant(8);
    const snapshot = resolveEpoch({
      setup: { ...variant.setup, lastTick: 0 }, orders: { player: [], ai: [] },
    }).snapshots[0]!;
    const trace: EpochTrace = {
      snapshots: [snapshot],
      events: [{ kind: 'kill', tick: 4, site: 'proxima-b',
        killer: { id: 'monster-1', faction: 'monsters', assetClass: 'CRUISER' },
        victim: { id, faction: 'player', assetClass } }],
    };
    expect(variant.evaluateTerminal(trace, snapshot)).toEqual({ kind: 'mission-failed', cause });
  });

  it('defeats immediately when Earth is destroyed', () => {
    const variant = mission03Variant(9);
    const snapshot = resolveEpoch({ setup: { ...variant.setup, lastTick: 0 }, orders: { player: [], ai: [] } }).snapshots[0]!;
    const withoutEarth = { ...snapshot, assets: snapshot.assets.filter((asset) => asset.id !== 'earth-hub') };
    expect(variant.evaluateTerminal({ snapshots: [withoutEarth], events: [] }, withoutEarth))
      .toEqual({ kind: 'mission-failed', cause: 'Earth was destroyed.' });
  });

  it('lets one Cruiser and Destroyer defeat a Cruiser-stat monster with persistent combat damage', () => {
    const variant = mission03Variant(10);
    const combatants = variant.setup.initialAssets.filter((asset) =>
      asset.id === 'cruiser-1' || asset.id === 'destroyer-1' || asset.id === 'monster-1');
    const setup = { ...variant.setup, lastTick: 2, initialAssets: combatants.map((asset) => ({ ...asset, site: 'earth' })) };
    const result = resolveEpoch({
      setup, orders: { player: [], ai: [] }, evaluateTerminal: () => null,
    });
    expect(result.events.filter((event) => event.kind === 'kill')).toContainEqual(expect.objectContaining({
      kind: 'kill', victim: expect.objectContaining({ id: 'monster-1' }),
    }));
    expect(result.snapshots.at(-1)?.assets.map((asset) => asset.id)).toEqual(['cruiser-1']);
  });
});
