import { describe, expect, it } from 'vitest';
import scenarioJson from '../../../../fixtures/hidden-strike/scenario.json';
import replaysJson from '../../../../fixtures/hidden-strike/replays.json';
import type { EpochInput } from '../contracts.js';
import type { Asset, BuildClass, EpochResult, Faction, Order, OrderSetName, OrderTuple, ScenarioFixture, StrikeSite, UnitTuple } from '../model.js';
import { resolveEpoch } from './index.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const toAsset = ([id, assetClass, site]: UnitTuple, faction: Faction): Asset => ({ id, assetClass, site, faction });

function fixtureInput(variantId: string, site: StrikeSite, names: readonly OrderSetName[]): EpochInput {
  const variant = scenario.variants.find(candidate => candidate.id === variantId)!;
  const bind = (value: string) => value === '$site' ? site : value === '$middle' ? scenario.branches[site][0] : value;
  const toOrder = ([tick, actor, payload, value]: OrderTuple): Order => {
    switch (payload) {
      case 'Move': return { kind: payload, tick, unitId: actor, site: bind(value!) };
      case 'Transmit': return { kind: payload, tick, unitId: actor, receiverId: value! };
      case 'Stance': return { kind: payload, tick, unitId: actor, stance: value as 'Engage' | 'Passive' };
      case 'Scan': case 'Raid': case 'Wait': return { kind: payload, tick, unitId: actor };
      default: return { kind: 'Build', tick, assetClass: actor as BuildClass, outputId: payload,
        source: actor === 'AnsibleHub' ? { kind: 'independent', site: bind(value!) } : { kind: 'yard', yardId: value! } };
    }
  };
  return {
    setup: { ...scenario, ...scenario.conventions, initialAssets: [
      ...scenario.initial.player.map(unit => toAsset(unit, 'player')),
      ...[...scenario.initial.aiCommon, ...variant.initial].map(unit => toAsset(unit, 'ai')),
    ] },
    orders: {
      player: names.flatMap(name => (replaysJson.orders[name] as OrderTuple[]).map(toOrder)),
      ai: [...scenario.aiCommonBuilds, ...variant.actions].map(toOrder),
    },
    evaluateTerminal: ({ events }, { tick, assets }) => {
      const strike = assets.find(asset => asset.id === 'strike' && asset.site === 'Home');
      if (strike && !assets.some(asset => asset.faction === 'player' && asset.assetClass === 'Interceptor' && asset.site === 'Home')) {
        return { kind: 'home-lost', capture: { tick, site: 'Home', attacker: { id: strike.id, faction: strike.faction, assetClass: strike.assetClass } } };
      }
      if (events.some(event => event.kind === 'kill' && event.tick === tick && event.victim.id === 'strike')
        || events.some(event => event.kind === 'job-cancelled' && event.tick === tick && event.job.order.outputId === 'strike')) {
        return { kind: 'strike-stopped' };
      }
      return null;
    },
  };
}

const kills = ({ events }: EpochResult) => events.flatMap(event => event.kind === 'kill' ? [[event.tick, event.killer.id, event.victim.id, event.site]] : []);
const uploads = ({ events }: EpochResult) => events.filter(event => event.kind === 'delivery');
const uploadTuples = (result: EpochResult) => uploads(result).map(event => [event.tick, event.carrier.id, event.endpoint, event.receiver.id, event.samples.map(sample => sample.tick)]);
const samples = ({ events }: EpochResult, observer: string) => events.flatMap(event => event.kind === 'sample' && event.observer.id === observer
  ? [[event.tick, observer, event.site, event.minimumSignature, event.detected.map(asset => asset.id)]] : []);
const branchValues = (tuple: readonly unknown[], site: StrikeSite) => tuple.map(value => value === '$site' ? site : value === '$middle' ? scenario.branches[site][0] : value);

describe('W1 physical epoch', () => {
  it('settles the patrol interception before the scheduled upload', () => {
    const result = resolveEpoch(fixtureInput('anvil-patrol', 'Anvil', ['short-recon', 'build-one', 'hold-home']));
    expect(result.orderIssues).toEqual([]);
    expect(result.events.flatMap(event => event.kind === 'kill' ? [[event.tick, event.killer.id, event.victim.id, event.site]] : []))
      .toEqual(replaysJson.expected.failedUpload.public.bothKills);
    expect(result.events.filter(event => event.kind === 'delivery')).toEqual([]);
    expect(result.events.find(event => event.kind === 'sample' && event.observer.id === 'recon')).toMatchObject({ tick: 8, minimumSignature: 3 });
    expect(result.events.find(event => event.kind === 'sample' && event.observer.id === 'patrol' && event.tick === 10))
      .toMatchObject({ minimumSignature: 2, detected: [{ id: 'recon' }] });
  });

  it.each(replaysJson.mainRuns)('matches opening, hold, raid, decoy and direct kill for $variant', ({ variant, reconSite, recon }) => {
    const site = reconSite as StrikeSite;
    const run = (...names: OrderSetName[]) => {
      const result = resolveEpoch(fixtureInput(variant, site, names));
      expect(result.orderIssues).toEqual([]);
      return result;
    };
    const opening = run('opening');
    const { expected } = replaysJson;
    expect([opening.outcome.kind, opening.outcome.tick]).toEqual(expected.opening.result);
    expect(opening.events.at(-1)).toMatchObject({ kind: 'capture', tick: 18, attacker: { id: 'strike', assetClass: 'Dreadnought' }, site: 'Home' });
    expect(kills(opening)).toEqual([]);
    expect(uploads(opening)).toEqual([]);
    expect(opening.snapshots.at(-1)?.assets.filter(asset => asset.faction === 'player').map(asset => asset.id)).toEqual(expected.opening.private.playerSurvivors);
    expect(opening.snapshots.flatMap(snapshot => snapshot.assets.filter(asset => asset.id === 'strike').map(asset => [snapshot.tick, asset.site])))
      .toEqual(expected.routeAndEconomy.strikeIfUnstopped.map(step => branchValues(step, site)));

    const hold = run(recon as OrderSetName, 'build-one', 'hold-home');
    expect([hold.outcome.kind, hold.outcome.tick]).toEqual(expected.hold.result);
    expect(hold.snapshots.at(-1)?.assets.filter(asset => asset.site === 'Home' && asset.assetClass !== 'Shipyard' && asset.assetClass !== 'AnsibleHub' && asset.id !== 'recon').map(asset => asset.id))
      .toEqual(expected.hold.private.homeSurvivors);
    expect(kills(hold)).toEqual([]);
    expect(samples(hold, 'recon')).toEqual([branchValues(expected.intel.private.sample, site)]);
    expect(samples(hold, 'defender')).toEqual([expected.hold.private.defenderSample]);
    const expectedUpload = recon === 'detour-recon' ? expected.intel.private.detourUpload : expected.intel.private.shortUpload;
    expect(uploadTuples(hold)).toEqual([branchValues(expectedUpload, site)]);
    const delivery = uploads(hold)[0]!;
    const middle = scenario.branches[site][0];
    expect(delivery.path).toEqual(['Home', 'Home', 'Fork', 'Fork', middle, middle, middle, site, site, middle,
      ...(recon === 'detour-recon' ? ['Fork', 'Fork'] : [middle])].map((location, tick) => ({ tick, site: location })));
    expect(hold.events.find(event => event.kind === 'combat' && event.tick === 18)).toMatchObject({ pools: [
      { faction: 'player', attack: expected.hold.private.playerAttack, armor: expected.hold.private.aiArmor, damage: expected.hold.private.playerDamage },
      { faction: 'ai', attack: expected.hold.private.aiAttack },
    ] });

    const raid = run(recon as OrderSetName, 'build-one', 'raid-12');
    expect([raid.outcome.kind, raid.outcome.tick]).toEqual(expected.raid.result);
    expect(raid.snapshots.map(snapshot => snapshot.tick)).toEqual(Array.from({ length: 13 }, (_, tick) => tick));
    expect(uploads(raid)).toEqual(uploads(hold));
    expect(kills(raid)).toEqual(expected.raid.publicBeyondIntel.bothKills.map(tuple => branchValues(tuple, site)));
    expect(raid.snapshots.at(-1)?.jobs.ai).toMatchObject([{ status: 'cancelled', completionTick: 15 }]);
    expect(raid.snapshots.at(-1)?.economy.ai).toMatchObject({ workforceUsed: 2, materials: 0 });
    expect(raid.events.filter(event => event.tick === 12).map(event => event.kind)).toEqual(['sample', 'combat', 'kill', 'job-cancelled']);

    const decoy = run(recon as OrderSetName, 'build-one', 'hold-home', 'build-two', 'raid-decoy');
    expect([decoy.outcome.kind, decoy.outcome.tick]).toEqual(expected.decoy.result);
    expect(kills(decoy)).toEqual(expected.decoy.publicBeyondIntel.bothKills);
    expect(decoy.snapshots.map(snapshot => snapshot.economy.player.materials)).toEqual([10, 5, 5, 0, 0, 0, ...Array<number>(13).fill(3)]);
    expect(decoy.snapshots.map(snapshot => snapshot.economy.player.workforceUsed)).toEqual([0, 2, 2, 2, 2, ...Array<number>(14).fill(0)]);
    expect(decoy.snapshots.map(snapshot => snapshot.economy.ai.workforceUsed)).toEqual([0, ...Array<number>(14).fill(2), 0, 0, 0, 0]);

    const direct = run(recon as OrderSetName, 'build-one', 'hold-home', 'build-two', 'paired-home');
    expect([direct.outcome.kind, direct.outcome.tick]).toEqual(expected.direct.result);
    expect(kills(direct)).toEqual(expected.direct.publicBeyondIntel.bothKills);
    expect(direct.events.find(event => event.kind === 'combat' && event.tick === 18)).toMatchObject({ pools: [
      { contributors: ['defender', 'reserve'], attack: 8, armor: 4, damage: 4 }, { contributors: [], attack: 0 },
    ] });
    expect(direct).toEqual(run(recon as OrderSetName, 'build-one', 'hold-home', 'build-two', 'paired-home'));
  });

  it('distinguishes a premature raid from the late delivered observation', () => {
    const early = resolveEpoch(fixtureInput('anvil', 'Anvil', ['short-recon', 'build-one', 'early-raid']));
    expect(kills(early)).toEqual([branchValues(replaysJson.expected.earlyRaid.candidateKill, 'Anvil')]);
    expect(early.outcome).toEqual({ kind: 'strike-stopped', tick: 7 });
    expect(samples(early, 'recon')).toEqual([]);
    const late = resolveEpoch(fixtureInput('anvil', 'Anvil', ['short-recon', 'late-recon', 'build-one', 'hold-home']));
    expect(samples(late, 'recon').slice(1)).toEqual(replaysJson.expected.lateIntel.privateSamples.map(tuple => branchValues(tuple, 'Anvil')));
    expect(uploadTuples(late)[1]).toEqual(branchValues(replaysJson.expected.lateIntel.upload, 'Anvil'));
    const lastOccupancy = resolveEpoch(fixtureInput('anvil', 'Anvil', ['short-recon', 'late-recon', 'build-one', 'raid-14']));
    expect(lastOccupancy.outcome).toEqual({ kind: 'strike-stopped', tick: 14 });
    expect(lastOccupancy.snapshots.at(-1)?.economy.ai).toMatchObject({ workforceUsed: 2, materials: 0 });
    expect(lastOccupancy.events.some(event => event.kind === 'job-completed' && event.job.order.outputId === 'strike')).toBe(false);
  });

  it.each(replaysJson.retryPair.cases)('delivers the exact fresh sample for $id, including an empty set', ({ privateStartingSite, expectedDeliveredSample }) => {
    const result = resolveEpoch(fixtureInput(privateStartingSite === 'Loom' ? 'loom' : 'anvil', 'Anvil', ['short-recon', 'build-one', 'hold-home']));
    expect(samples(result, 'recon')).toEqual([expectedDeliveredSample]);
    expect(uploadTuples(result)).toEqual([replaysJson.retryPair.freshCommon.privateUpload]);
    expect(uploads(result)[0]?.samples).toHaveLength(1);
  });
});

const fleetInput = (initialAssets: Asset[], player: Order[], ai: Order[], lastTick = 1): EpochInput => ({
  setup: { ...scenario, ...scenario.conventions, initialAssets, lastTick, scanMinimumByDwell: { standard: [1], Scanner: [1] } },
  orders: { player, ai },
});
const unit = (id: string, faction: Faction, assetClass: Asset['assetClass'] = 'Interceptor', site = 'Home'): Asset => ({ id, faction, assetClass, site });
const engage = (unitId: string, tick = 1, kind: 'Scan' | 'Raid' = 'Scan'): Order[] => [
  { tick, unitId, kind }, { tick, unitId, kind: 'Stance', stance: 'Engage' },
];

describe('combat boundaries', () => {
  it('credits both dead killers when surplus is equal', () => {
    const result = resolveEpoch(fleetInput([unit('z-player', 'player'), unit('a-ai', 'ai')], engage('z-player'), engage('a-ai')));
    expect(kills(result)).toEqual([[1, 'z-player', 'a-ai', 'Home'], [1, 'a-ai', 'z-player', 'Home']]);
    expect(result.snapshots[1]?.assets).toEqual([]);
  });

  it('restores the winning side’s highest-Defense hull, breaking ties by ordinal ID', () => {
    const input = fleetInput([unit('z', 'player'), unit('A', 'player'), unit('light', 'player', 'Scout'), unit('foe', 'ai', 'Dreadnought')],
      [...engage('z'), ...engage('A'), ...engage('light')], engage('foe'));
    const result = resolveEpoch({ ...input, setup: { ...input.setup, classes: { ...scenario.classes,
      Interceptor: { ...scenario.classes.Interceptor, attack: 6 }, Dreadnought: { ...scenario.classes.Dreadnought, attack: 9 },
    } } });
    expect(kills(result)).toEqual([[1, 'A', 'foe', 'Home'], [1, 'foe', 'light', 'Home'], [1, 'foe', 'z', 'Home']]);
    expect(result.snapshots[1]?.assets.map(asset => asset.id)).toEqual(['A']);
  });

  it('does not accumulate partial damage and does not arm a passive defender', () => {
    const input = fleetInput([unit('attack', 'player'), unit('passive', 'ai')], [...engage('attack'), ...engage('attack', 2)], [], 2);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, classes: { ...scenario.classes,
      Interceptor: { ...scenario.classes.Interceptor, defense: 4 },
    } } });
    expect(kills(result)).toEqual([]);
    expect(result.events.filter(event => event.kind === 'combat').map(event => event.pools.map(pool => pool.damage))).toEqual([[3, 0], [3, 0]]);
  });

  it('spends damage on lower Defense first, then ascending ordinal ID', () => {
    const result = resolveEpoch(fleetInput([unit('attacker', 'player'), unit('a-heavy', 'ai'),
      unit('c-light', 'ai', 'Scout'), unit('b-light', 'ai', 'Scout')], engage('attacker'), []));
    expect(kills(result)).toEqual([[1, 'attacker', 'b-light', 'Home'], [1, 'attacker', 'c-light', 'Home']]);
    expect(result.events.find(event => event.kind === 'combat')).toMatchObject({ pools: [
      { targets: ['b-light', 'c-light', 'a-heavy'], armor: 1, damage: 3 }, { attack: 0 },
    ] });
  });

  it('excludes undetected hull armor and spends a Raid pool on hulls before yards', () => {
    const input = fleetInput([unit('attack', 'player'), unit('hidden', 'ai', 'Scout'), unit('yard', 'ai', 'Shipyard'), unit('visible', 'ai', 'Scanner')], engage('attack', 1, 'Raid'), []);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, scanMinimumByDwell: { standard: [2], Scanner: [1] }, classes: { ...scenario.classes,
      Scout: { ...scenario.classes.Scout, armor: 100 },
    } } });
    expect(kills(result)).toEqual([[1, 'attack', 'visible', 'Home']]);
    expect(result.events.find(event => event.kind === 'combat')).toMatchObject({ pools: [{ targets: ['visible'], armor: 0 }, { contributors: [] }] });
  });

  it('raids only the lowest-ID detected yard and does not carry Engage into the next tick', () => {
    const result = resolveEpoch(fleetInput([unit('attack', 'player'), unit('yardB', 'ai', 'Shipyard'), unit('yardA', 'ai', 'Shipyard')],
      [...engage('attack', 1, 'Raid'), { tick: 2, unitId: 'attack', kind: 'Raid' }], [], 2));
    expect(kills(result)).toEqual([[1, 'attack', 'yardA', 'Home']]);
    expect(result.orderIssues).toMatchObject([{ tick: 2, code: 'invalid-action' }]);
  });
});

describe('production and phase boundaries', () => {
  it.each([[1,false,false],[2,false,false],[3,false,true],[4,false,true],[4,true,false]] as const)(
    'samples a passing Scout on round %i (break: %s, seen: %s)', (arrival, interrupted, seen) => {
      const observer = unit('observer','player','Scout','Fork');
      const visitor = unit('visitor','ai','Scout','Home');
      const orders: Order[] = [1,2,3,4,5,6].filter((tick) => !interrupted || tick !== 2)
        .map((tick) => ({kind:'Scan',unitId:observer.id,tick}));
      const input = fleetInput([observer,visitor],orders,[{kind:'Move',unitId:visitor.id,tick:arrival,site:'Fork'},
        {kind:'Move',unitId:visitor.id,tick:arrival+1,site:'Glass'}],6);
      const result = resolveEpoch({...input,setup:{...input.setup,scanMinimumByDwell:scenario.conventions.scanMinimumByDwell}});
      expect(result.orderIssues).toEqual([]);
      expect(result.events.flatMap((event) => event.kind === 'sample' && event.observer.id === observer.id &&
        event.detected.some((asset) => asset.id === visitor.id) ? [event.tick] : [])).toEqual(seen ? [arrival] : []);
    });
  const build = (outputId: string, tick: number): Order => ({ kind: 'Build', tick, assetClass: 'Interceptor', outputId,
    source: { kind: 'yard', yardId: 'home-yard' } });
  const hub = (tick: number): Order => ({ kind: 'Build', tick, assetClass: 'AnsibleHub', outputId: 'forward', source: { kind: 'independent', site: 'Glass' } });

  it('enforces yard, materials and workforce, applying income before reserving new work', () => {
    const board = [unit('home-yard', 'player', 'Shipyard')];
    const result = resolveEpoch(fleetInput(board, [build('first', 1), build('second', 1), build('third', 3), hub(6), build('poor', 6)], [], 8));
    expect(result.orderIssues.map(issue => issue.code)).toEqual(['yard-occupied', 'materials']);
    expect(result.snapshots[6]?.economy.player).toEqual({ materials: 0, workforceUsed: 1, workforceTotal: 2 });
    expect(result.snapshots[8]?.assets).toContainEqual(unit('forward', 'player', 'AnsibleHub', 'Glass'));
    const concurrent = resolveEpoch(fleetInput(board, [build('ship', 6), hub(6)], [], 8));
    expect(concurrent.orderIssues.map(issue => issue.code)).toEqual(['workforce']);
    expect(concurrent.snapshots[6]?.economy.player).toEqual({ materials: 10, workforceUsed: 1, workforceTotal: 2 });
  });

  it('cancels an unfinished job without a refund and releases workforce only on the following tick', () => {
    const result = resolveEpoch(fleetInput([unit('home-yard', 'player', 'Shipyard'), unit('raider', 'ai')], [build('never', 1)], engage('raider', 2, 'Raid'), 3));
    expect(result.snapshots.map(snapshot => snapshot.economy.player.workforceUsed)).toEqual([0, 2, 2, 0]);
    expect(result.snapshots.map(snapshot => snapshot.economy.player.materials)).toEqual([10, 5, 5, 5]);
    expect(result.events.filter(event => event.tick === 2).map(event => event.kind)).toEqual(['sample', 'combat', 'kill', 'job-cancelled']);
    expect(result.snapshots[3]?.jobs.player).toMatchObject([{ completionTick: 3, status: 'cancelled' }]);
  });

  it('completes a job before movement and does not cancel it if the yard dies on completion tick', () => {
    const result = resolveEpoch(fleetInput([unit('home-yard', 'player', 'Shipyard'), unit('raider', 'ai')],
      [build('new', 1), { kind: 'Move', tick: 3, unitId: 'new', site: 'Fork' }], engage('raider', 3, 'Raid'), 3));
    expect(result.events.filter(event => event.tick === 3).map(event => event.kind)).toEqual(['job-completed', 'move', 'sample', 'combat', 'kill']);
    expect(result.snapshots[3]?.assets).toContainEqual(unit('new', 'player', 'Interceptor', 'Fork'));
    expect(result.snapshots[3]?.jobs.player).toMatchObject([{ status: 'completed' }]);
  });

  it('calls the objective with the settled trace after delivery and stops before later work', () => {
    const input = fleetInput([unit('home-yard', 'player', 'Shipyard'), unit('relay', 'player', 'AnsibleHub'), unit('carrier', 'player', 'Scanner')],
      [{ kind: 'Scan', tick: 1, unitId: 'carrier' }, { kind: 'Transmit', tick: 2, unitId: 'carrier', receiverId: 'relay' }, build('future', 3)], [], 4);
    const observed: { tick: number; snapshotCount: number; lastEvent: string | undefined }[] = [];
    const result = resolveEpoch({ ...input, evaluateTerminal: (trace, settled) => {
      expect(trace.snapshots.at(-1)).toBe(settled);
      observed.push({ tick: settled.tick, snapshotCount: trace.snapshots.length, lastEvent: trace.events.at(-1)?.kind });
      return settled.tick === 2 ? { kind: 'home-lost', capture: { attacker: unit('foe', 'ai', 'Dreadnought'), tick: 2, site: 'Home' } } : null;
    } });
    expect(observed).toEqual([{ tick: 1, snapshotCount: 2, lastEvent: 'sample' }, { tick: 2, snapshotCount: 3, lastEvent: 'delivery' }]);
    expect(result.outcome).toEqual({ kind: 'home-lost', tick: 2 });
    expect(result.events.map(event => event.kind)).toEqual(['sample', 'delivery', 'capture']);
    expect(result.snapshots.at(-1)?.jobs.player).toEqual([]);
  });

  it('resets dwell on Wait, Move and Transmit; never falls back to another Hub and never recalls delivery', () => {
    const board = [unit('carrier', 'player', 'Scanner'), unit('relay', 'player', 'AnsibleHub', 'Fork'),
      unit('other', 'player', 'AnsibleHub', 'Home'), unit('out-of-range', 'player', 'AnsibleHub', 'Anvil'), unit('foe', 'ai', 'Interceptor', 'Glass')];
    const scan = (tick: number): Order => ({ kind: 'Scan', tick, unitId: 'carrier' });
    const send = (tick: number, receiverId: string): Order => ({ kind: 'Transmit', tick, unitId: 'carrier', receiverId });
    const input = fleetInput(board, [scan(1), scan(2), scan(4), send(5, 'out-of-range'), scan(6),
      send(7, 'relay'), { kind: 'Move', tick: 8, unitId: 'carrier', site: 'Fork' }, scan(9)],
    [{ kind: 'Move', tick: 11, unitId: 'foe', site: 'Fork' }, ...engage('foe', 12)], 12);
    const result = resolveEpoch({ ...input, setup: { ...input.setup, scanMinimumByDwell: { standard: [2], Scanner: [3, 2, 1] } } });
    expect(samples(result, 'carrier').map(tuple => tuple.slice(0, 4))).toEqual([
      [1, 'carrier', 'Home', 3], [2, 'carrier', 'Home', 2], [4, 'carrier', 'Home', 3], [6, 'carrier', 'Home', 3], [9, 'carrier', 'Fork', 3],
    ]);
    expect(uploadTuples(result)).toEqual([[7, 'carrier', 'Home', 'relay', [1, 2, 4, 6]]]);
    expect(kills(result)).toEqual([[12, 'foe', 'carrier', 'Fork']]);
    expect(result.orderIssues.map(issue => issue.code)).toEqual(['invalid-receiver']);
  });
});