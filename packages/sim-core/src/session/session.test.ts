import { describe, expect, it, vi } from 'vitest';
import scenarioJson from '../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../fixtures/hidden-strike/replays.json';
import type { Draft, ReplayDraft, ReplayFixtures, ScenarioFixture, StrikeSite } from '../model.js';
import type { SessionCommand, SessionPort } from '../client.js';
import { createHiddenStrike, createSession } from '../index.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const level = createHiddenStrike(scenario, replays as unknown as ReplayFixtures);
const start = (seed = 0, retrySeed = seed) => createSession({ level, initialSeed: seed, seedForReset: () => retrySeed });
const run = (session: SessionPort, command: SessionCommand) => {
  const result = session.dispatch(command);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  expect(result.state).toBe(session.getState());
  return result.state;
};
const resolve = (session: SessionPort, draft: Draft) => {
  run(session, { kind: 'plan', draft });
  return run(session, { kind: 'resolve' });
};
const sampleTuples = (session: SessionPort) => session.getState().view.facts.flatMap((fact) =>
  fact.kind === 'delivery' ? fact.delivery.samples.map((sample) => [sample.tick, sample.observer.id,
    sample.site, sample.minimumSignature, sample.detected.map(({ id }) => id)]) : []);
const killTuples = (session: SessionPort) => session.getState().view.facts.flatMap((fact) =>
  fact.kind === 'kill' ? [[fact.tick, fact.killer.id, fact.victim.id, fact.site]] : []);
const expand = (draft: ReplayDraft, site: StrikeSite = 'Anvil') => level.expandReplayDraft(draft, site);
const expectOutcome = (session: SessionPort, [kind, tick]: readonly [string, number] | readonly (string | number)[]) =>
  expect(session.getState().view.outcome).toEqual({ kind, tick });

describe('Hidden Strike session', () => {
  it.each(replays.mainRuns)('replays opening, hold and same-attempt raid for $variant', ({ seed, reconSite, recon }) => {
    const session = start(0, seed);
    resolve(session, expand(['opening']));
    expectOutcome(session, replays.expected.opening.result);
    expect(session.getState().view.facts).toEqual([expect.objectContaining({ kind: 'capture', tick: 18, site: 'Home',
      attacker: { id: 'strike', assetClass: 'Dreadnought', faction: 'ai' } })]);
    const retry = run(session, { kind: 'reset' });
    expect(retry).toMatchObject({ attempt: 2, tick: 0, draft: [], view: { facts: [], settledFrames: [], echo: {
      capture: { tick: 18, site: 'Home' }, yardSightings: [],
    } } });
    const site = reconSite as StrikeSite;
    const route = recon as 'short-recon' | 'detour-recon';
    const hold = resolve(session, expand([route, 'build-one', 'hold-home'], site));
    expectOutcome(session, replays.expected.hold.result);
    expect(hold.view.facts).toHaveLength(1);
    expect(hold.view.facts[0]).toMatchObject({ kind: 'delivery', delivery: { tick: route === 'short-recon' ? 10 : 11,
      receiver: { id: 'home-hub' } } });
    expect(sampleTuples(session)).toEqual([[8, 'recon', site, 3, ['strike-yard']]]);
    expect(run(session, { kind: 'resolve' })).toEqual(hold);
    const raid = resolve(session, expand([route, 'build-one', 'raid-12'], site));
    expectOutcome(session, replays.expected.raid.result);
    expect(raid.attempt).toBe(hold.attempt);
    expect(raid.view.facts[0]).toEqual(hold.view.facts[0]);
    expect(killTuples(session)).toEqual([[12, 'defender', 'strike-yard', site]]);
    expect(raid.view.settledFrames).toHaveLength(12);
  });

  it.each(replays.mainRuns)('holds through a decoy raid and can kill the strike directly for $variant', ({ seed, reconSite, recon }) => {
    const session = start(seed);
    const site = reconSite as StrikeSite;
    const route = recon as 'short-recon' | 'detour-recon';
    const hold = [route, 'build-one', 'hold-home'] as const;
    resolve(session, expand(hold, site));
    resolve(session, expand([...hold, 'build-two', 'raid-decoy'], site));
    expectOutcome(session, replays.expected.decoy.result);
    expect(killTuples(session)).toEqual(replays.expected.decoy.publicBeyondIntel.bothKills);
    run(session, { kind: 'reset' });
    resolve(session, expand(hold, site));
    resolve(session, expand([...hold, 'build-two', 'paired-home'], site));
    expectOutcome(session, replays.expected.direct.result);
    expect(killTuples(session)).toEqual(replays.expected.direct.publicBeyondIntel.bothKills);
  });

  it('discloses only the interception when a buffered upload fails', () => {
    const session = start(2);
    resolve(session, expand(['short-recon', 'build-one', 'hold-home']));
    expectOutcome(session, replays.expected.failedUpload.result);
    expect(killTuples(session)).toEqual(replays.expected.failedUpload.public.bothKills);
    expect(session.getState().view.facts.map(({ kind }) => kind)).toEqual(['kill']);
    expect(run(session, { kind: 'reset' }).view.echo).toBeNull();
  });

  it('publishes identical retry states and options until the first new delivery', () => {
    const sessions = replays.retryPair.cases.map(({ resetSeed }) => start(0, resetSeed));
    const compare = () => expect(sessions[0]!.getState()).toEqual(sessions[1]!.getState());
    for (const session of sessions) {
      resolve(session, expand(['short-recon']));
      const retry = run(session, { kind: 'reset' });
      expect(retry.view.echo?.yardSightings).toEqual([{ tick: 8, asset: {
        id: 'strike-yard', assetClass: 'Shipyard', faction: 'ai', site: 'Anvil',
      } }]);
      expect(retry.view.facts).toEqual([]);
    }
    compare();
    for (const session of sessions) {
      run(session, { kind: 'apply-template', template: { id: 'short-recon', site: 'Anvil' } });
      run(session, { kind: 'apply-template', template: { id: 'hold-home', site: null } });
      run(session, { kind: 'scrub', tick: 8 });
    }
    compare();
    sessions.forEach((session, index) => {
      run(session, { kind: 'resolve' });
      expectOutcome(session, replays.expected.hold.result);
      expect(sampleTuples(session)).toEqual([replays.retryPair.cases[index]!.expectedDeliveredSample]);
      expect(session.getState().view.facts).toHaveLength(1);
    });
  });

  it('rejects a removed upload or an earlier raid without committing or notifying listeners', () => {
    const session = start();
    resolve(session, expand(['short-recon', 'build-one', 'hold-home']));
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    const hold = session.getState();
    const removal = session.dispatch({ kind: 'edit-draft', edits: [{ kind: 'remove', slot: { kind: 'action', unitId: 'recon', tick: 10 } }] });
    expect(removal).toMatchObject({ ok: false, issues: [expect.objectContaining({ code: 'locked-fact', factId: hold.view.facts[0]!.id })] });
    expect(session.getState()).toBe(hold);
    expect(listener).not.toHaveBeenCalled();
    const edited = run(session, { kind: 'apply-template', template: { id: 'early-raid', site: 'Anvil' } });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(session.dispatch({ kind: 'resolve' })).toMatchObject({ ok: false, issues: [
      expect.objectContaining({ code: 'locked-fact', factId: null }),
      expect.objectContaining({ code: 'locked-fact', factId: hold.view.facts[0]!.id }),
    ] });
    expect(session.getState()).toBe(edited);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    run(session, { kind: 'scrub', tick: 8 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the late delivered strike and yard binding when a tick-14 raid is attempted', () => {
    const session = start();
    resolve(session, expand(['short-recon', 'build-one', 'hold-home']));
    resolve(session, expand(['short-recon', 'late-recon', 'build-one', 'hold-home']));
    expect(sampleTuples(session).at(-1)).toEqual([15, 'recon', 'Anvil', 1, ['strike', 'strike-yard']]);
    const prior = run(session, { kind: 'plan', draft: expand(['short-recon', 'late-recon', 'build-one', 'raid-14']) });
    expect(session.dispatch({ kind: 'resolve' }).ok).toBe(false);
    expect(session.getState()).toBe(prior);
  });

  it('ends a held epoch when real locks pin the only authored alternative', () => {
    const restricted = createHiddenStrike({
      ...scenario,
      initial: { ...scenario.initial, player: [...scenario.initial.player, ['defender', 'Interceptor', 'Home']] },
      jobs: { ...scenario.jobs, AnsibleHub: { ...scenario.jobs.AnsibleHub, startTicks: [] } },
      decisionWindows: {
        ...scenario.decisionWindows,
        deployment: [['hold-home']],
        production: { ...scenario.decisionWindows.production, interceptorIds: [] },
      },
    }, replays as unknown as ReplayFixtures);
    const session = createSession({ level: restricted, initialSeed: 0, seedForReset: () => 0 });
    resolve(session, restricted.expandReplayDraft(['short-recon', 'late-recon', 'hold-home'], 'Anvil'));
    expectOutcome(session, ['lockout', 18]);
    expect(sampleTuples(session)).toHaveLength(5);
    expect(session.getState().preview.canResolve).toBe(false);
    expect(run(session, { kind: 'reset' }).view.outcome).toEqual({ kind: 'plan', tick: 0 });
  });

  it('copies caller orders, exposes frozen snapshots, and keeps scrubbing separate from planning', () => {
    const session = start();
    const draft = [{ kind: 'Move', unitId: 'recon', tick: 2, site: 'Fork' } as const];
    const planned = run(session, { kind: 'plan', draft });
    draft.pop();
    expect(planned.draft).toHaveLength(1);
    expect(Object.isFrozen(planned.draft[0])).toBe(true);
    const scrubbed = run(session, { kind: 'scrub', tick: 2 });
    expect(scrubbed.draft).toBe(planned.draft);
    expect(scrubbed.preview).toBe(planned.preview);
    expect(scrubbed.view).toBe(planned.view);
  });
});