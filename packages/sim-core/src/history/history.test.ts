import { describe, expect, it } from 'vitest';
import replays from '../../../../fixtures/hidden-strike/replays.json';
import scenario from '../../../../fixtures/hidden-strike/scenario.json';
import type { HistoryLedger, VariantPlan } from '../contracts.js';
import { resolveEpoch } from '../engine/index.js';
import { createHiddenStrike } from '../levels/hidden-strike/index.js';
import type { AssetIdentity, Delivery, Draft, EngineEvent, EpochResult, ReplayFixtures, ScenarioFixture } from '../model.js';
import { createEcho, crystallizeHistory, previewKnown, projectForFaction, replaySatisfiesLocks } from './index.js';

const empty: HistoryLedger = { locks: [], facts: { player: [], ai: [] } };
const replay = (...events: EngineEvent[]): EpochResult => ({
  events, snapshots: [], outcome: { kind: 'plan', tick: 18 }, orderIssues: [],
});
const intel = replays.expected.intel.private;
const recon = { id: String(intel.sample[1]), assetClass: 'Scanner', faction: 'player' } as const;
const yard = { id: 'strike-yard', assetClass: 'Shipyard', faction: 'ai' } as const;
const hiddenHull = { id: 'strike', assetClass: 'Dreadnought', faction: 'ai' } as const;
const upload: Delivery = {
  tick: Number(intel.shortUpload[0]), carrier: recon, endpoint: 'Glass',
  receiver: { id: String(intel.shortUpload[3]), assetClass: 'AnsibleHub', faction: 'player', site: 'Home' },
  path: ['Home', 'Home', 'Fork', 'Fork', 'Glass', 'Glass', 'Glass', 'Anvil', 'Anvil', 'Glass', 'Glass']
    .map((site, tick) => ({ tick, site })),
  samples: [{ tick: Number(intel.sample[0]), observer: recon, site: 'Anvil', minimumSignature: 3, detected: [yard] }],
};
const delivered = (delivery: Delivery = upload): EngineEvent => ({ kind: 'delivery', ...delivery });
const detections = (detected: readonly AssetIdentity[]): Delivery => ({
  ...upload, samples: upload.samples.map((sample) => ({ ...sample, detected })),
});
const replayFixtures = replays as unknown as ReplayFixtures;
const level = createHiddenStrike(scenario as unknown as ScenarioFixture, replayFixtures);
const resolve = (variant: VariantPlan, draft: Draft) => resolveEpoch({
  setup: variant.setup, orders: { player: draft, ai: variant.orders }, evaluateTerminal: variant.evaluateTerminal,
});
const project = (epoch: EpochResult, ledger: HistoryLedger = empty) => projectForFaction({
  faction: 'player', rules: level.publicRules, initial: epoch.snapshots[0]!, epoch, ledger, echo: null,
});

describe('W4 ledger', () => {
  it('preserves the W1 upload, deduplicates it and exposes only a wake to the opponent', () => {
    const ledger = crystallizeHistory(empty, replay(delivered()));
    expect(crystallizeHistory(ledger, replay(delivered()))).toEqual(ledger);
    expect(ledger.facts.player).toEqual([{ kind: 'delivery', id: expect.any(String), delivery: upload }]);
    expect(ledger.facts.ai).toEqual([{
      kind: 'wake', id: expect.any(String), tick: upload.tick, carrier: recon, endpoint: 'Glass', path: upload.path,
    }]);
    expect(createEcho(ledger.facts.player)?.yardSightings).toEqual([{ tick: 8, asset: { ...yard, site: 'Anvil' } }]);
    expect(createEcho(ledger.facts.ai)).toBeNull();
    expect(replaySatisfiesLocks(ledger, replay(delivered()))).toEqual({ ok: true });
    expect(replaySatisfiesLocks(ledger, replay(delivered(detections([yard, hiddenHull])))).ok).toBe(false);
    expect(replaySatisfiesLocks(ledger, replay(delivered(detections([])))).ok).toBe(false);
  });

  it('pins the exact credited kill without locking a private scan or an unrelated move', () => {
    const kill = { kind: 'kill', tick: 10, killer: hiddenHull, victim: recon, site: 'Glass' } as const;
    const privateSample = { kind: 'sample', ...upload.samples[0]! } as const;
    const ledger = crystallizeHistory(empty, replay(privateSample, kill));
    expect(ledger.facts.player).toEqual(ledger.facts.ai);
    expect(ledger.facts.player.map((fact) => fact.kind)).toEqual(['kill']);
    expect(replaySatisfiesLocks(ledger, replay(kill, { kind: 'move', tick: 15, unit: yard, from: 'Reed', to: 'Fork' }))).toEqual({ ok: true });
    const check = replaySatisfiesLocks(ledger, replay({ ...kill, killer: { ...hiddenHull, id: 'replacement' } }));
    expect(check).toEqual({ ok: false, missingLockIds: ledger.locks.filter((lock) => lock.kind === 'kill'
      || (lock.kind === 'existence-deadline' && lock.asset.id === hiddenHull.id)).map((lock) => lock.id) });
  });
});

describe('W4 faction projection and preview', () => {
  it('shows the strongest friendly passive scan per site and breaks coverage on a move', () => {
    const variant = level.getVariant('anvil')!;
    const setup = { ...variant.setup, lastTick: 6, passiveScanning: true, initialAssets: [
      ...variant.setup.initialAssets,
      { id: 'escort', faction: 'player', assetClass: 'Interceptor', site: 'Home' } as const,
      { id: 'enemy-scanner', faction: 'ai', assetClass: 'Scanner', site: 'Reed' } as const,
    ] };
    const draft: Draft = [
      { kind: 'Move', tick: 2, unitId: 'recon', site: 'Fork' },
      { kind: 'Move', tick: 2, unitId: 'escort', site: 'Fork' },
    ];
    const epoch = resolveEpoch({ setup, orders: { player: draft, ai: [] } });
    const rules = { ...level.publicRules, lastTick: setup.lastTick, passiveScanning: true };
    const view = projectForFaction({ faction: 'player', rules, initial: epoch.snapshots[0]!, epoch, ledger: empty, echo: null });
    const ceilings = [{ Home: 1 }, { Home: 1 }, { Home: 1 }, ...[3,2,1,1].map((Fork) => ({ Home: 1, Fork }))];
    expect([view.initial, ...view.settledFrames].map((frame) => frame.scanCeilings)).toEqual(ceilings);
    expect(previewKnown(view, draft).frames.map((frame) => frame.scanCeilings)).toEqual(ceilings);
  });

  it.each(replayFixtures.mainRuns)('replays visible own actions and preserves deliveries on $variant', ({ variant, reconSite, recon: route }) => {
    const ai = level.getVariant(variant)!;
    const draft = level.expandReplayDraft([route, 'build-one', 'hold-home'], reconSite);
    const epoch = resolve(ai, draft);
    const ledger = crystallizeHistory(empty, epoch);
    const view = project(epoch, ledger);
    const preview = previewKnown(view, draft);
    expect(preview.canResolve, JSON.stringify(preview.issues)).toBe(true);
    expect(preview.frames.map(({ units, builds, scanDwell, scanMinimums, ...frame }) => frame)).toEqual([view.initial, ...view.settledFrames]);
    for (const frame of preview.frames) {
      const sampled = epoch.events.flatMap((event) => event.kind === 'sample' && event.tick === frame.tick &&
        event.observer.faction === view.faction ? [event] : []);
      expect(Object.keys(frame.scanDwell).sort()).toEqual(sampled.map((event) => event.observer.id).sort());
      for (const sample of sampled) {
        const floors = view.rules.scanMinimumByDwell[sample.observer.assetClass === 'Scanner' ? 'Scanner' : 'standard'];
        expect(floors[Math.min(frame.scanDwell[sample.observer.id]!,floors.length)-1]).toBe(sample.minimumSignature);
      }
    }
    const delivery = view.facts.find((fact) => fact.kind === 'delivery')!;
    const sampleTick = delivery.delivery.samples[0]!.tick;
    const wait = preview.frames[sampleTick]?.units.find((unit) => unit.unitId === recon.id)?.actions.find(({ value }) => value.kind === 'Wait');
    expect(wait?.issue).toMatchObject({ code: 'locked-fact', tick: sampleTick, factId: delivery.id });
    const edited = draft.filter((order) => !(order.kind === 'Scan' && order.unitId === recon.id && order.tick === sampleTick));
    expect(previewKnown(view, edited)).toMatchObject({ canResolve: false, issues: expect.arrayContaining([
      expect.objectContaining({ code: 'locked-fact', tick: sampleTick, factId: delivery.id }),
    ]) });
    const echo = createEcho(view.facts);
    const opponent = projectForFaction({ faction: 'ai', rules: view.rules, initial: epoch.snapshots[0]!, epoch, ledger, echo });
    expect(opponent.echo).toBeNull();
    expect(opponent.facts.map((fact) => fact.kind)).toEqual(['wake']);
    expect(opponent.facts[0]).not.toHaveProperty('delivery');
    expect(previewKnown({ ...view, echo, settledFrames: [] }, draft)).toEqual(preview);
  });

  it('does not distinguish hidden launch sites before disclosure', () => {
    const draft = level.expandReplayDraft(['short-recon', 'build-one', 'hold-home'], 'Anvil');
    const anvil = resolve(level.getVariant('anvil')!, draft);
    const loom = resolve(level.getVariant('loom')!, draft);
    expect(anvil.events).not.toEqual(loom.events);
    const anvilView = project(anvil);
    const loomView = project(loom);
    expect(anvilView).toEqual(loomView);
    expect(previewKnown(anvilView, draft)).toEqual(previewKnown(loomView, draft));
  });

  it('keeps terminal settled frames distinct from the full preview horizon', () => {
    const ai = level.getVariant('anvil')!;
    const draft = level.expandReplayDraft(['short-recon', 'build-one', 'raid-12'], 'Anvil');
    const epoch = resolve(ai, draft);
    const view = project(epoch, crystallizeHistory(empty, epoch));
    expect(view.outcome).toEqual({ kind: 'strike-stopped', tick: 12 });
    expect(view.settledFrames.map(({ tick }) => tick)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    const preview = previewKnown(view, draft);
    expect(preview.frames.at(-1)?.tick).toBe(level.publicRules.lastTick);
    expect(preview.issues.map(({ code }) => code)).toEqual(['terminal']);
    expect(preview.canResolve).toBe(false);
  });

  it('checks build slots, affordability and completion before orders', () => {
    const ai = level.getVariant('anvil')!;
    const build = level.expandReplayDraft(['build-one'], 'Anvil').find((order) => order.kind === 'Build')!;
    const view = project(resolve(ai, []));
    const beforeCompletion = build.tick + view.rules.jobs.Interceptor!.duration - 1;
    const order = { kind: 'Wait', tick: beforeCompletion, unitId: build.outputId } as const;
    const plan = previewKnown({ ...view, outcome: { kind: 'plan', tick: 0 } }, [build, order, order]);
    expect(plan.issues.map(({ code }) => code)).toEqual(['invalid-order', 'invalid-order']);
    expect(plan.frames[beforeCompletion]?.economy.workforceUsed).toBe(view.rules.jobs.Interceptor!.workforce);
    expect(plan.frames[beforeCompletion + 1]?.economy.workforceUsed).toBe(0);
    expect(plan.frames[beforeCompletion + 1]?.units.some(({ unitId }) => unitId === build.outputId)).toBe(true);
    const noMaterials = previewKnown({ ...view, outcome: { kind: 'plan', tick: 0 },
      initial: { ...view.initial, economy: { ...view.initial.economy, materials: 0 } },
      rules: { ...view.rules, economy: { ...view.rules.economy, incomeByTick: {} } },
    }, [build]);
    expect(noMaterials.issues).toEqual([expect.objectContaining({ code: 'affordability', factId: null })]);
    expect(noMaterials.frames[build.tick]?.builds.find(({ value }) => value.outputId === build.outputId)?.issue?.code).toBe('affordability');
  });
});