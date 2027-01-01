import { describe, expect, it } from 'vitest';
import type { EpochInput } from './contracts.js';
import type { Asset, Edge, EpochSetup, Order } from './model.js';
import { resolveEpoch } from './engine/index.js';
import { validateSetup } from './validate.js';
import { hullStats } from './rules.js';
import { transmittedMonsters } from './scenarios/mission-02-we-are-not-alone.js';

const economy = { initialMaterials: 0, incomeByTick: {}, workforcePerTick: 0 };
const setup = (overrides: Partial<EpochSetup> = {}): EpochSetup => ({
  setupTick: 0, lastTick: 3, edges: [['earth', 'proxima-b']],
  classes: {
    SCOUT: hullStats('SCOUT')!, SCANNER: hullStats('SCANNER')!, CRUISER: hullStats('CRUISER')!,
    TENDER: hullStats('TENDER')!,
    ANSIBLE_HUB: { signature: 3, attack: 0, armor: 0, defense: 3, receptionRadius: 0 },
    HABITAT: { signature: 3, attack: 0, armor: 0, defense: 5, domain: 'ON_WORLD' },
  },
  jobs: {}, resources: { player: economy, ai: economy, monsters: economy },
  initialAssets: [], hubRangeHops: 0, passiveScanning: true,
  movementCooldowns: true, minimumVolleyDamage: true,
  scanMinimumByDwell: { standard: [4, 3, 2, 1], Scanner: [3, 2, 1] },
  ...overrides,
});
const ship = (id: string, assetClass: Asset['assetClass'], site: string, faction: Asset['faction'] = 'player'): Asset =>
  ({ id, assetClass, site, faction });
const run = (board: EpochSetup, player: Order[], monsters: Order[] = [], lastTick = board.lastTick) =>
  resolveEpoch({ setup: { ...board, lastTick }, orders: { player, ai: [], monsters } });

describe('global rules', () => {
  it('rejects a graph node with degree greater than 4', () => {
    const edges: Edge[] = [['hub', 'a'], ['hub', 'b'], ['hub', 'c'], ['hub', 'd'], ['hub', 'e']];
    expect(() => validateSetup(setup({ edges }))).toThrow('Map degree exceeds 4 at hub (5).');
    expect(() => run(setup({ edges }), [])).toThrow();
  });

  it('rejects a one-hop Mk1 Hub transmission but accepts and deduplicates a local upload', () => {
    const carrier = ship('scanner', 'SCANNER', 'earth');
    const hub = ship('hub', 'ANSIBLE_HUB', 'earth');
    const remote = ship('remote-hub', 'ANSIBLE_HUB', 'proxima-b');
    const distant = run(setup({ initialAssets: [carrier, remote], lastTick: 2 }),
      [{ kind: 'Scan', unitId: carrier.id, tick: 1 }, { kind: 'Transmit', unitId: carrier.id, tick: 2, receiverId: remote.id }]);
    expect(distant.orderIssues.map((issue) => issue.code)).toEqual(['invalid-receiver']);

    const monster = ship('monster-1', 'CRUISER', 'earth', 'monsters');
    const uploaded = run(setup({ initialAssets: [carrier, hub, monster], lastTick: 3, automaticEngage: false }), [
      { kind: 'Scan', unitId: carrier.id, tick: 1 },
      { kind: 'Scan', unitId: carrier.id, tick: 2 },
      { kind: 'Transmit', unitId: carrier.id, tick: 3, receiverId: hub.id },
    ]);
    const delivery = uploaded.events.find((event) => event.kind === 'delivery');
    expect(delivery && delivery.samples.flatMap((sample) => sample.detected.map((asset) => asset.id)))
      .toEqual(['monster-1', 'monster-1']);
    expect([...transmittedMonsters(uploaded)]).toEqual(['monster-1']);
  });

  it('deploys a Tender into a Workforce-preserving Habitat and cleanly unwinds on a scrub', () => {
    const tender: Asset = { ...ship('tender', 'TENDER', 'proxima-b'), workforce: 3 };
    const board = setup({ initialAssets: [tender], lastTick: 1 });
    const deployed = run(board, [{ kind: 'DeployColony', unitId: tender.id, tick: 1 }]);
    expect(deployed.snapshots[1]?.assets).toEqual([{
      id: 'habitat-tender', assetClass: 'HABITAT', faction: 'player', site: 'proxima-b', domain: 'ON_WORLD', workforce: 3,
    }]);
    expect(deployed.snapshots[1]?.assets.some((asset) => asset.id === tender.id)).toBe(false);
    const scrubbed = run({ ...board, lastTick: 0 }, []);
    expect(scrubbed.snapshots[0]?.assets).toEqual([tender]);
  });
});

describe('monster predator AI', () => {
  it('reacts only to prior-tick non-monster jumps and resolves monsters in stable ID order with occupancy', () => {
    const edges: Edge[] = [['origin', 'target'], ['target', 'one'], ['target', 'two'], ['target', 'three']];
    const board = setup({
      edges, automaticEngage: false, convergenceTick: 20, lastTick: 2,
      initialAssets: [
        ship('player', 'SCOUT', 'origin'),
        ship('monster-3', 'CRUISER', 'three', 'monsters'),
        ship('monster-1', 'CRUISER', 'one', 'monsters'),
        ship('monster-2', 'CRUISER', 'two', 'monsters'),
      ],
    });
    const result = run(board, [{ kind: 'Move', unitId: 'player', tick: 1, site: 'target' }]);
    expect(result.events.filter((event) => event.kind === 'move').map((event) => [
      event.tick, event.unit.id, event.to,
    ])).toEqual([[1, 'player', 'target'], [2, 'monster-1', 'target']]);
  });

  it('ignores monster-on-monster movement and breaks active-neighbor ties alphabetically', () => {
    const edges: Edge[] = [['mover', 'alpha'], ['mover', 'zeta'], ['left', 'alpha'], ['right', 'zeta'], ['watcher', 'alpha']];
    const board = setup({ edges, automaticEngage: false, convergenceTick: 20, lastTick: 3, initialAssets: [
      ship('left-player', 'SCOUT', 'left'), ship('right-player', 'SCOUT', 'right'),
      ship('watcher', 'SCOUT', 'watcher'),
      ship('monster-1', 'CRUISER', 'mover', 'monsters'),
      ship('monster-2', 'CRUISER', 'left', 'monsters'),
    ] });
    const result = run(board, [
      { kind: 'Move', unitId: 'left-player', tick: 1, site: 'alpha' },
      { kind: 'Move', unitId: 'right-player', tick: 1, site: 'zeta' },
    ], [{ kind: 'Move', unitId: 'monster-2', tick: 1, site: 'zeta' }]);
    const atTick2 = result.events.filter((event) => event.kind === 'move' && event.tick === 2 && event.unit.id.startsWith('monster'));
    expect(atTick2).toEqual([expect.objectContaining({ unit: expect.objectContaining({ id: 'monster-1' }), to: 'alpha' })]);

    const ignored = setup({ edges: [['a', 'b'], ['b', 'c']], automaticEngage: false, convergenceTick: 20, lastTick: 2,
      initialAssets: [ship('monster-1', 'CRUISER', 'a', 'monsters'), ship('monster-2', 'CRUISER', 'c', 'monsters')] });
    const noReaction = run(ignored, [], [{ kind: 'Move', unitId: 'monster-1', tick: 1, site: 'b' }]);
    expect(noReaction.events.filter((event) => event.kind === 'move' && event.tick === 2)).toEqual([]);
  });

  it('converges by shortest path, ties alphabetically, and permits stacking only at Earth', () => {
    const edges: Edge[] = [['start', 'alpha'], ['alpha', 'earth'], ['start', 'zeta'], ['zeta', 'earth']];
    const board = setup({ edges, automaticEngage: false, convergenceTick: 1, lastTick: 1, initialAssets: [
      ship('monster-1', 'CRUISER', 'start', 'monsters'),
      ship('monster-2', 'CRUISER', 'zeta', 'monsters'),
      ship('monster-3', 'CRUISER', 'earth', 'monsters'),
    ] });
    const result = run(board, []);
    expect(result.events.filter((event) => event.kind === 'move').map((event) => [event.unit.id, event.to]))
      .toEqual([['monster-1', 'alpha'], ['monster-2', 'earth']]);
  });
});

describe('arrival combat timing', () => {
  it('scans an arriving monster, escapes on the following initiative tick, and kills a Scanner that waits', () => {
    const board = setup({
      edges: [['origin', 'target'], ['predator', 'target'], ['target', 'escape']], convergenceTick: 20,
      arrivalCombat: true, automaticEngage: true, lastTick: 3,
      classes: {
        SCOUT: hullStats('SCOUT')!, SCANNER: hullStats('SCANNER')!,
        CRUISER: { ...hullStats('CRUISER')!, cooldown: 0 },
        ANSIBLE_HUB: { signature: 3, attack: 0, armor: 0, defense: 3 },
      },
      initialAssets: [
        ship('bait', 'SCOUT', 'origin'), ship('scanner', 'SCANNER', 'target'),
        ship('monster-1', 'CRUISER', 'predator', 'monsters'),
      ],
    });
    const trigger = { kind: 'Move' as const, unitId: 'bait', tick: 1, site: 'target' };
    const arrival = run(board, [trigger, { kind: 'Move', unitId: 'scanner', tick: 3, site: 'escape' }]);
    expect(arrival.events.find((event) => event.kind === 'sample' && event.tick === 2 && event.observer.id === 'scanner'
      && event.detected.some((asset) => asset.id === 'monster-1'))).toBeDefined();
    expect(arrival.events.filter((event) => event.kind === 'kill' && event.victim.id === 'scanner')).toEqual([]);

    const stays = run(board, [trigger]);
    expect(stays.events).toContainEqual(expect.objectContaining({ kind: 'kill', tick: 3,
      killer: expect.objectContaining({ id: 'monster-1' }), victim: expect.objectContaining({ id: 'scanner' }) }));
  });
});
