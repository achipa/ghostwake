import { describe, expect, it } from 'vitest';
import scenarioJson from '../../../../fixtures/hidden-strike/scenario.json';
import type { EpochInput } from '../contracts.js';
import type { Asset, EpochResult, Faction, Order, ScenarioFixture } from '../model.js';
import { resolveEpoch } from './index.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const classes = {...scenario.classes, Interceptor:{...scenario.classes.Interceptor,attack:4,defense:3},
  Dreadnought:{...scenario.classes.Dreadnought,armor:4,defense:4}};

const kills = ({ events }: EpochResult) => events.flatMap(event => event.kind === 'kill' ? [[event.tick, event.killer.id, event.victim.id, event.site]] : []);
const uploads = ({ events }: EpochResult) => events.filter(event => event.kind === 'delivery');
const uploadTuples = (result: EpochResult) => uploads(result).map(event => [event.tick, event.carrier.id, event.endpoint, event.receiver.id, event.samples.map(sample => sample.tick)]);
const samples = ({ events }: EpochResult, observer: string) => events.flatMap(event => event.kind === 'sample' && event.observer.id === observer
  ? [[event.tick, observer, event.site, event.minimumSignature, event.detected.map(asset => asset.id)]] : []);

const fleetInput = (initialAssets: Asset[], player: Order[], ai: Order[], lastTick = 1): EpochInput => ({
  setup: { ...scenario, ...scenario.conventions, classes, jobs:{...scenario.jobs,Interceptor:scenario.jobs.Destroyer},
    arrivalCombat:false, automaticEngage:false, persistentStances:false, passiveScanning:false,
    initialAssets, lastTick, scanMinimumByDwell: { standard: [1], Scanner: [1] } },
  orders: { player, ai },
});
const unit = (id: string, faction: Faction, assetClass: Asset['assetClass'] = 'Interceptor', site = 'earth'): Asset => ({ id, faction, assetClass, site });
const engage = (unitId: string, tick = 1, kind: 'Scan' | 'Raid' = 'Scan'): Order[] => [
  { tick, unitId, kind }, { tick, unitId, kind: 'Stance', stance: 'Engage' },
];

it('allows one upload per receiver per tick without losing the rejected ship’s samples', () => {
  const ships = ['scout-a', 'scout-b', 'scout-c'];
  const result = resolveEpoch(fleetInput([
    ...ships.map((id) => unit(id, 'player', 'Scout')),
    unit('hub-a', 'player', 'AnsibleHub'), unit('hub-b', 'player', 'AnsibleHub'),
  ], [
    ...ships.map((unitId): Order => ({ kind:'Scan', unitId, tick:1 })),
    { kind:'Transmit', unitId:'scout-a', tick:2, receiverId:'hub-a' },
    { kind:'Transmit', unitId:'scout-b', tick:2, receiverId:'hub-a' },
    { kind:'Transmit', unitId:'scout-c', tick:2, receiverId:'hub-b' },
    { kind:'Transmit', unitId:'scout-b', tick:3, receiverId:'hub-a' },
  ], [], 3));
  expect(uploadTuples(result)).toEqual([
    [2, 'scout-a', 'earth', 'hub-a', [1]],
    [2, 'scout-c', 'earth', 'hub-b', [1]],
    [3, 'scout-b', 'earth', 'hub-a', [1]],
  ]);
  expect(result.orderIssues).toContainEqual(expect.objectContaining({ code:'receiver-busy' }));
});

describe('combat boundaries', () => {
  it('credits both dead killers when surplus is equal', () => {
    const result = resolveEpoch(fleetInput([unit('z-player', 'player'), unit('a-ai', 'ai')], engage('z-player'), engage('a-ai')));
    expect(kills(result)).toEqual([[1, 'z-player', 'a-ai', 'earth'], [1, 'a-ai', 'z-player', 'earth']]);
    expect(result.snapshots[1]?.assets).toEqual([]);
  });

  it('restores the winning side’s highest-Defense hull, breaking ties by ordinal ID', () => {
    const input = fleetInput([unit('z', 'player'), unit('A', 'player'), unit('light', 'player', 'Scout'), unit('foe', 'ai', 'Dreadnought')],
      [...engage('z'), ...engage('A'), ...engage('light')], engage('foe'));
    const result = resolveEpoch({ ...input, setup: { ...input.setup, classes: { ...classes,
      Interceptor: { ...classes.Interceptor, attack: 6 }, Dreadnought: { ...classes.Dreadnought, attack: 9 },
    } } });
    expect(kills(result)).toEqual([[1, 'A', 'foe', 'earth'], [1, 'foe', 'light', 'earth'], [1, 'foe', 'z', 'earth']]);
    expect(result.snapshots[1]?.assets.map(asset => asset.id)).toEqual(['A']);
  });

  it('does not accumulate partial damage and does not arm a passive defender', () => {
    const input = fleetInput([unit('attack', 'player'), unit('passive', 'ai')], [...engage('attack'), ...engage('attack', 2)], [], 2);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, classes: { ...classes,
      Interceptor: { ...classes.Interceptor, defense: 4 },
    } } });
    expect(kills(result)).toEqual([]);
    expect(result.events.filter(event => event.kind === 'combat').map(event => event.pools.map(pool => pool.damage))).toEqual([[3, 0], [3, 0]]);
  });

  it('spends damage on lower Defense first, then ascending ordinal ID', () => {
    const result = resolveEpoch(fleetInput([unit('attacker', 'player'), unit('a-heavy', 'ai'),
      unit('c-light', 'ai', 'Scout'), unit('b-light', 'ai', 'Scout')], engage('attacker'), []));
    expect(kills(result)).toEqual([[1, 'attacker', 'b-light', 'earth'], [1, 'attacker', 'c-light', 'earth']]);
    expect(result.events.find(event => event.kind === 'combat')).toMatchObject({ pools: [
      { targets: ['b-light', 'c-light', 'a-heavy'], armor: 1, damage: 3 }, { attack: 0 },
    ] });
  });

  it('excludes undetected hull armor and spends a Raid pool on hulls before yards', () => {
    const input = fleetInput([unit('attack', 'player'), unit('hidden', 'ai', 'Scout'), unit('yard', 'ai', 'Shipyard'), unit('visible', 'ai', 'Scanner')], engage('attack', 1, 'Raid'), []);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, scanMinimumByDwell: { standard: [2], Scanner: [1] }, classes: { ...classes,
      Scout: { ...classes.Scout, armor: 100 },
    } } });
    expect(kills(result)).toEqual([[1, 'attack', 'visible', 'earth']]);
    expect(result.events.find(event => event.kind === 'combat')).toMatchObject({ pools: [{ targets: ['visible'], armor: 0 }, { contributors: [] }] });
  });

  it('raids only the lowest-ID detected yard and does not carry Engage into the next tick', () => {
    const result = resolveEpoch(fleetInput([unit('attack', 'player'), unit('yardB', 'ai', 'Shipyard'), unit('yardA', 'ai', 'Shipyard')],
      [...engage('attack', 1, 'Raid'), { tick: 2, unitId: 'attack', kind: 'Raid' }], [], 2));
    expect(kills(result)).toEqual([[1, 'attack', 'yardA', 'earth']]);
    expect(result.orderIssues).toMatchObject([{ tick: 2, code: 'invalid-action' }]);
  });
});

describe('production and phase boundaries', () => {
  it.each([[1,false,false],[2,false,false],[3,false,true],[4,false,true],[4,true,false]] as const)(
    'samples a passing Scout on round %i (break: %s, seen: %s)', (arrival, interrupted, seen) => {
      const observer = unit('observer','player','Scout','proxima-b');
      const visitor = unit('visitor','ai','Scout','earth');
      const orders: Order[] = [1,2,3,4,5,6].filter((tick) => !interrupted || tick !== 2)
        .map((tick) => ({kind:'Scan',unitId:observer.id,tick}));
      const input = fleetInput([observer,visitor],orders,[{kind:'Move',unitId:visitor.id,tick:arrival,site:'proxima-b'},
        {kind:'Move',unitId:visitor.id,tick:arrival+1,site:'barnard-b'}],6);
      const result = resolveEpoch({...input,setup:{...input.setup,scanMinimumByDwell:scenario.conventions.scanMinimumByDwell}});
      expect(result.orderIssues).toEqual([]);
      expect(result.events.flatMap((event) => event.kind === 'sample' && event.observer.id === observer.id &&
        event.detected.some((asset) => asset.id === visitor.id) ? [event.tick] : [])).toEqual(seen ? [arrival] : []);
    });
  const build = (outputId: string, tick: number): Order => ({ kind: 'Build', tick, assetClass: 'Interceptor', outputId,
    source: { kind: 'yard', yardId: 'earth-yard' } });
  const hub = (tick: number): Order => ({ kind: 'Build', tick, assetClass: 'AnsibleHub', outputId: 'forward', source: { kind: 'independent', site: 'barnard-b' } });

  it('enforces yard, materials and workforce, applying income before reserving new work', () => {
    const board = [unit('earth-yard', 'player', 'Shipyard')];
    const result = resolveEpoch(fleetInput(board, [build('first', 1), build('second', 1), build('third', 3), hub(6), build('poor', 6)], [], 8));
    expect(result.orderIssues.map(issue => issue.code)).toEqual(['yard-occupied', 'materials']);
    expect(result.snapshots[6]?.economy.player).toEqual({ materials: 0, workforceUsed: 1, workforceTotal: 2 });
    expect(result.snapshots[8]?.assets).toContainEqual(unit('forward', 'player', 'AnsibleHub', 'barnard-b'));
    const concurrent = resolveEpoch(fleetInput(board, [build('ship', 6), hub(6)], [], 8));
    expect(concurrent.orderIssues.map(issue => issue.code)).toEqual(['workforce']);
    expect(concurrent.snapshots[6]?.economy.player).toEqual({ materials: 10, workforceUsed: 1, workforceTotal: 2 });
  });

  it('cancels an unfinished job without a refund and releases workforce only on the following tick', () => {
    const result = resolveEpoch(fleetInput([unit('earth-yard', 'player', 'Shipyard'), unit('raider', 'ai')], [build('never', 1)], engage('raider', 2, 'Raid'), 3));
    expect(result.snapshots.map(snapshot => snapshot.economy.player.workforceUsed)).toEqual([0, 2, 2, 0]);
    expect(result.snapshots.map(snapshot => snapshot.economy.player.materials)).toEqual([10, 5, 5, 5]);
    expect(result.events.filter(event => event.tick === 2).map(event => event.kind)).toEqual(['sample', 'combat', 'kill', 'job-cancelled']);
    expect(result.snapshots[3]?.jobs.player).toMatchObject([{ completionTick: 3, status: 'cancelled' }]);
  });

  it('completes a job before movement and does not cancel it if the yard dies on completion tick', () => {
    const result = resolveEpoch(fleetInput([unit('earth-yard', 'player', 'Shipyard'), unit('raider', 'ai')],
      [build('new', 1), { kind: 'Move', tick: 3, unitId: 'new', site: 'proxima-b' }], engage('raider', 3, 'Raid'), 3));
    expect(result.events.filter(event => event.tick === 3).map(event => event.kind)).toEqual(['job-completed', 'move', 'sample', 'combat', 'kill']);
    expect(result.snapshots[3]?.assets).toContainEqual(unit('new', 'player', 'Interceptor', 'proxima-b'));
    expect(result.snapshots[3]?.jobs.player).toMatchObject([{ status: 'completed' }]);
  });

  it('calls the objective with the settled trace after delivery and stops before later work', () => {
    const input = fleetInput([unit('earth-yard', 'player', 'Shipyard'), unit('relay', 'player', 'AnsibleHub'), unit('carrier', 'player', 'Scanner')],
      [{ kind: 'Scan', tick: 1, unitId: 'carrier' }, { kind: 'Transmit', tick: 2, unitId: 'carrier', receiverId: 'relay' }, build('future', 3)], [], 4);
    const observed: { tick: number; snapshotCount: number; lastEvent: string | undefined }[] = [];
    const result = resolveEpoch({ ...input, evaluateTerminal: (trace, settled) => {
      expect(trace.snapshots.at(-1)).toBe(settled);
      observed.push({ tick: settled.tick, snapshotCount: trace.snapshots.length, lastEvent: trace.events.at(-1)?.kind });
      return settled.tick === 2 ? { kind: 'earth-lost', capture: { attacker: unit('foe', 'ai', 'Dreadnought'), tick: 2, site: 'earth' } } : null;
    } });
    expect(observed).toEqual([{ tick: 1, snapshotCount: 2, lastEvent: 'sample' }, { tick: 2, snapshotCount: 3, lastEvent: 'delivery' }]);
    expect(result.outcome).toEqual({ kind: 'earth-lost', tick: 2 });
    expect(result.events.map(event => event.kind)).toEqual(['sample', 'delivery', 'capture']);
    expect(result.snapshots.at(-1)?.jobs.player).toEqual([]);
  });

  it('resets dwell on Wait, Move and Transmit; never falls back to another Hub and never recalls delivery', () => {
    const board = [unit('carrier', 'player', 'Scanner'), unit('relay', 'player', 'AnsibleHub', 'earth'),
      unit('other', 'player', 'AnsibleHub', 'earth'), unit('out-of-range', 'player', 'AnsibleHub', 'proxima-b'), unit('foe', 'ai', 'Interceptor', 'ross-128-b')];
    const scan = (tick: number): Order => ({ kind: 'Scan', tick, unitId: 'carrier' });
    const send = (tick: number, receiverId: string): Order => ({ kind: 'Transmit', tick, unitId: 'carrier', receiverId });
    const input = fleetInput(board, [scan(1), scan(2), scan(4), send(5, 'out-of-range'), scan(6),
      send(7, 'relay'), { kind: 'Move', tick: 8, unitId: 'carrier', site: 'proxima-b' }, scan(9)],
    [{ kind: 'Move', tick: 11, unitId: 'foe', site: 'proxima-b' }, ...engage('foe', 12)], 12);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, scanMinimumByDwell: { standard: [2], Scanner: [3, 2, 1] } } });
    expect(samples(result, 'carrier').map(tuple => tuple.slice(0, 4))).toEqual([
      [1, 'carrier', 'earth', 3], [2, 'carrier', 'earth', 2], [4, 'carrier', 'earth', 3], [6, 'carrier', 'earth', 3], [9, 'carrier', 'proxima-b', 3],
    ]);
    expect(uploadTuples(result)).toEqual([[7, 'carrier', 'earth', 'relay', [1, 2, 4, 6]]]);
    expect(kills(result)).toEqual([[12, 'foe', 'carrier', 'proxima-b']]);
    expect(result.orderIssues.map(issue => issue.code)).toEqual(['invalid-receiver']);
  });
});