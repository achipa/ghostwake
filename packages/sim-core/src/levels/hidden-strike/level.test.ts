import { describe, expect, it, vi } from 'vitest';
import scenarioJson from '../../../../../fixtures/hidden-strike/scenario.json';
import replayJson from '../../../../../fixtures/hidden-strike/replays.json';
import type { Disclosure, FactionView } from '../../client.js';
import type { HistoryLedger, ReplaySatisfiesLocks, VariantPlan } from '../../contracts.js';
import { resolveEpoch } from '../../engine/index.js';
import type { Draft, EpochResult, ReplayFixtures, ScenarioFixture } from '../../model.js';
import { createHiddenStrike } from './index.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const replays = replayJson as unknown as ReplayFixtures;
const level = createHiddenStrike(scenario, replays);
const empty: HistoryLedger = { locks: [], facts: { ai: [], player: [] } };

function replay(variant: VariantPlan, player: Draft): EpochResult {
  return resolveEpoch({ setup: variant.setup, orders: { player, ai: variant.orders }, evaluateTerminal: variant.evaluateTerminal });
}

function deliveredLedger(result: EpochResult): HistoryLedger {
  return { ...empty, locks: result.events.flatMap((event, index) => {
    if (event.kind !== 'delivery') return [];
    const { kind, ...delivery } = event;
    return [{ kind, id: `delivery-${index}`, delivery }];
  }) };
}

const deliveredLocksMatch: ReplaySatisfiesLocks = (ledger, result) => {
  const missingLockIds = ledger.locks.flatMap((lock) => {
    if (lock.kind !== 'delivery') throw new Error('This fixture adapter only checks deliveries');
    return result.events.some((event) => event.kind === 'delivery'
      && JSON.stringify(event) === JSON.stringify({ kind: 'delivery', ...lock.delivery })) ? [] : [lock.id];
  });
  return missingLockIds.length ? { ok: false, missingLockIds } : { ok: true };
};

describe('Hidden Strike level', () => {
  it.each(replays.mainRuns)('resolves hold, decoy, direct combat and a legal redirect on $variant', ({ seed, variant, reconSite, recon }) => {
    const ai = level.selectVariant({ seed, compatibleIds: level.variantIds, priorAiFacts: [] })!;
    expect(ai.id).toBe(variant);
    expect(replay(ai, []).outcome).toEqual({ kind: 'home-lost', tick: 18 });
    const hold = level.expandReplayDraft([recon, 'build-one', 'hold-home'], reconSite);
    const held = replay(ai, hold);
    expect(held.orderIssues).toEqual([]);
    expect(held.outcome).toEqual({ kind: 'plan', tick: 18 });
    const ledger = deliveredLedger(held);
    expect(ledger.locks).toHaveLength(1);

    const survivors = level.pruneVariants(level.variantIds, hold, ledger, replay, deliveredLocksMatch);
    expect(survivors).toEqual(variant === 'anvil-patrol' ? ['anvil', 'anvil-patrol'] : [variant]);
    const check = (candidate: Draft) => {
      const result = replay(ai, candidate);
      return result.orderIssues.length === 0 && deliveredLocksMatch(ledger, result).ok;
    };
    const alternate = level.findAlternative({ acceptedDraft: hold, ledger, isLegal: check });
    expect(alternate).not.toBeNull();
    expect(check(alternate!)).toBe(true);
    const raid = level.expandReplayDraft([recon, 'build-one', 'raid-12'], reconSite);
    expect(check(raid)).toBe(true);
    expect(replay(ai, raid).outcome).toEqual({ kind: 'strike-stopped', tick: 12 });

    const decoy = level.expandReplayDraft([recon, 'build-one', 'hold-home', 'build-two', 'raid-decoy'], reconSite);
    const decoyResult = replay(ai, decoy);
    expect(decoyResult.events).toContainEqual(expect.objectContaining({ kind: 'kill', victim: expect.objectContaining({ id: 'decoy-yard' }) }));
    expect(decoyResult.outcome).toEqual({ kind: 'plan', tick: 18 });
    const direct = level.expandReplayDraft([recon, 'build-one', 'hold-home', 'build-two', 'paired-home'], reconSite);
    expect(replay(ai, direct).outcome).toEqual({ kind: 'strike-stopped', tick: 18 });
  });

  it('uses independent attempt seeds after the same prior sighting and prunes only against fresh facts', () => {
    const { prior, freshDraft, freshReconSite, cases } = replays.retryPair;
    const priorResult = replay(level.getVariant('anvil')!, level.expandReplayDraft(prior.draft, prior.reconSite));
    expect(priorResult.outcome.kind).toBe('home-lost');
    expect(deliveredLedger(priorResult).locks).toHaveLength(1);
    const draft = level.expandReplayDraft(freshDraft, freshReconSite);
    for (const { resetSeed, privateStartingSite, expectedDeliveredSample, privatePrunedBySample } of cases) {
      const ai = level.selectVariant({ seed: resetSeed, compatibleIds: level.variantIds, priorAiFacts: [] })!;
      expect(ai.setup.initialAssets.find(({ id }) => id === 'strike-yard')?.site).toBe(privateStartingSite);
      const actual = replay(ai, draft);
      const delivery = actual.events.find((event) => event.kind === 'delivery');
      expect(delivery?.samples.map(({ tick, observer, site, minimumSignature, detected }) =>
        [tick, observer.id, site, minimumSignature, detected.map(({ id }) => id)])).toEqual([expectedDeliveredSample]);
      const prunedBySample = level.variantIds.filter((id) => {
        const branchReplay = replay(level.getVariant(id)!, draft);
        const sample = branchReplay.events.find((event) => event.kind === 'sample' && event.observer.id === 'recon');
        return sample?.kind === 'sample'
          && JSON.stringify(sample.detected.map(({ id: detectedId }) => detectedId)) !== JSON.stringify(expectedDeliveredSample[4]);
      });
      expect(prunedBySample).toEqual(privatePrunedBySample);
      expect(level.pruneVariants(level.variantIds, draft, deliveredLedger(actual), replay, deliveredLocksMatch)).toEqual([ai.id]);
    }
  });

  it('does not crystallize a buffered scan when the patrol intercepts the upload', () => {
    const ai = level.getVariant('anvil-patrol')!;
    const draft = level.expandReplayDraft(['short-recon', 'build-one', 'hold-home'], 'Anvil');
    const result = replay(ai, draft);
    expect(result.outcome).toEqual({ kind: 'plan', tick: 18 });
    expect(result.events).toContainEqual(expect.objectContaining({ kind: 'sample', tick: 8, observer: expect.objectContaining({ id: 'recon' }) }));
    expect(result.events).toContainEqual(expect.objectContaining({ kind: 'kill', tick: 10, victim: expect.objectContaining({ id: 'recon' }) }));
    expect(deliveredLedger(result).locks).toEqual([]);
  });

  it('does not prune an unfavorable battle without incompatible facts and scores only prior AI kill evidence', () => {
    const plan = level.expandReplayDraft(['build-one', 'raid-12'], 'Anvil');
    expect(level.pruneVariants(level.variantIds, plan, empty, replay, deliveredLocksMatch)).toEqual(level.variantIds);
    const fact: Disclosure = {
      kind: 'kill', id: 'kill', tick: 10, site: 'Glass',
      killer: { id: 'defender', faction: 'player', assetClass: 'Interceptor' },
      victim: { id: 'patrol', faction: 'ai', assetClass: 'Interceptor' },
    };
    const select = (compatibleIds: readonly string[]) => level.selectVariant({ seed: 0, compatibleIds, priorAiFacts: [fact] })?.id;
    expect(select(level.variantIds)).toBe('loom');
    expect(select(['anvil-patrol', 'anvil'])).toBe('anvil');
    expect(select([])).toBeUndefined();
    expect(level.selectVariant({ seed: 3, compatibleIds: level.variantIds, priorAiFacts: [] })?.id).toBe('anvil');
  });

  it('finds a later deployment after every hostile ship has been seen, without erasing delivered facts', () => {
    const ai = level.getVariant('anvil')!;
    const hold = level.expandReplayDraft(['short-recon', 'late-recon', 'build-one', 'hold-home'], 'Anvil');
    const held = replay(ai, hold);
    expect(held.outcome).toEqual({ kind: 'plan', tick: 18 });
    const ledger = deliveredLedger(held);
    expect(ledger.locks).toHaveLength(2);
    const seen = new Set(held.events.flatMap((event) => event.kind === 'delivery' && event.carrier.faction === 'player'
      ? event.samples.flatMap((sample) => sample.detected.map(({ id }) => id)) : []));
    const hostileShips = new Set(held.snapshots.flatMap(({ assets }) => assets.filter(({ faction, assetClass }) =>
      faction === 'ai' && assetClass !== 'Shipyard' && assetClass !== 'AnsibleHub').map(({ id }) => id)));
    expect(hostileShips).toEqual(new Set(['strike']));
    expect([...hostileShips].every((id) => seen.has(id))).toBe(true);
    const legal = (candidate: Draft) => {
      const result = replay(ai, candidate);
      return result.orderIssues.length === 0 && deliveredLocksMatch(ledger, result).ok;
    };
    for (const raid of ['early-raid', 'raid-14'] as const) {
      expect(legal(level.expandReplayDraft(['short-recon', 'late-recon', 'build-one', raid], 'Anvil'))).toBe(false);
    }
    const direct = level.expandReplayDraft(['short-recon', 'late-recon', 'build-one', 'hold-home', 'build-two', 'paired-home'], 'Anvil');
    const witness = level.findAlternative({ acceptedDraft: hold, ledger, isLegal: (candidate) => legal(candidate)
      && candidate.length === direct.length && direct.every((order) => candidate.some((other) =>
        JSON.stringify(order) === JSON.stringify(other))) });
    expect(witness).not.toBeNull();
    expect(replay(ai, witness!).outcome).toEqual({ kind: 'strike-stopped', tick: 18 });
  });

  it('finds a jointly affordable production change across independent recon and deployment sites', () => {
    const acceptedDraft = level.expandReplayDraft(['short-recon', 'build-one', 'build-two', 'hold-home'], 'Anvil');
    const ai = level.getVariant('anvil')!;
    const ledger = deliveredLedger(replay(ai, acceptedDraft));
    const witness = level.findAlternative({ acceptedDraft, ledger, isLegal: (candidate) => {
      const build = (id: string, tick: number) => candidate.some((order) =>
        order.kind === 'Build' && order.outputId === id && order.tick === tick);
      return build('defender', 1) && build('reserve', 8) && build('forward-hub', 6)
        && candidate.some((order) => order.kind === 'Move' && order.unitId === 'defender' && order.site === 'Loom')
        && candidate.some((order) => order.kind === 'Move' && order.unitId === 'recon' && order.site === 'Anvil')
        && replay(ai, candidate).orderIssues.length === 0;
    } });
    expect(witness).not.toBeNull();
    const incompatible = vi.fn((candidate: Draft) => candidate.some((order) => order.kind === 'Build'
      && order.outputId === 'reserve' && order.tick === 6) && candidate.some((order) => order.kind === 'Build'
      && order.outputId === 'forward-hub' && order.tick === 6));
    expect(level.findAlternative({ acceptedDraft, ledger, isLegal: incompatible })).toBeNull();
    expect(incompatible).toHaveBeenCalled();
  });

  it('reports exact lockout after exhausting unique meaningful candidates, ignoring ineffective orders', () => {
    const acceptedDraft: Draft = [
      { kind: 'Wait', tick: 1, unitId: 'recon' },
      { kind: 'Stance', tick: 2, unitId: 'recon', stance: 'Passive' },
      { kind: 'Stance', tick: 3, unitId: 'recon', stance: 'Engage' },
      { kind: 'Scan', tick: 18, unitId: 'defender' },
    ];
    const tested = new Set<string>();
    const isLegal = (candidate: Draft) => {
      const key = JSON.stringify(candidate.map((order) => JSON.stringify(order)).sort());
      expect(tested.has(key)).toBe(false);
      tested.add(key);
      return candidate.length === 0;
    };
    expect(level.findAlternative({ acceptedDraft, ledger: empty, isLegal })).toBeNull();
    expect(tested.size).toBeGreaterThan(500);
    expect(tested.size).toBeLessThan(5_000);
  });

  it('reports lockout when a real delivery pins the only feasible authored plan', () => {
    const restricted = createHiddenStrike({
      ...scenario,
      jobs: { ...scenario.jobs, AnsibleHub: { ...scenario.jobs.AnsibleHub, startTicks: [] } },
      decisionWindows: {
        ...scenario.decisionWindows,
        deployment: [['undefended']],
        production: { ...scenario.decisionWindows.production, interceptorIds: [] },
      },
    }, replays);
    const ai = restricted.getVariant('anvil')!;
    const acceptedDraft: Draft = [...restricted.expandReplayDraft(['short-recon', 'late-recon'], 'Anvil'),
      { kind: 'Wait', tick: 1, unitId: 'recon' }];
    const ledger = deliveredLedger(replay(ai, acceptedDraft));
    expect(ledger.locks).toHaveLength(2);
    expect(restricted.findAlternative({ acceptedDraft, ledger, isLegal: (candidate) =>
      deliveredLocksMatch(ledger, replay(ai, candidate)).ok })).toBeNull();
  });

  it('applies authored templates without exposing or consulting a variant', () => {
    const view = { rules: level.publicRules } as FactionView;
    const held = level.applyTemplate(view, [], { id: 'hold-home', site: null });
    expect(held).toMatchObject({ ok: true });
    if (!held.ok) throw new Error('Missing hold template');
    const recon = level.applyTemplate(view, held.draft, { id: 'short-recon', site: 'Anvil' });
    if (!recon.ok) throw new Error('Missing recon template');
    const raid = level.applyTemplate(view, recon.draft, { id: 'raid-12', site: 'Loom' });
    expect(raid).toMatchObject({ ok: true });
    if (!raid.ok) throw new Error('Missing raid template');
    expect(raid.draft).toContainEqual({ kind: 'Move', tick: 7, unitId: 'recon', site: 'Anvil' });
    expect(raid.draft).toContainEqual({ kind: 'Move', tick: 10, unitId: 'defender', site: 'Loom' });
    expect(raid.draft).not.toContainEqual({ kind: 'Scan', tick: 18, unitId: 'defender' });
    expect(raid.draft.filter(({ kind }) => kind === 'Build')).toHaveLength(1);
    expect(level.publicRules.jobs).not.toHaveProperty('Dreadnought');
    expect(level.applyTemplate(view, [], { id: 'raid-12', site: 'Reed' })).toMatchObject({ ok: false });
  });
});