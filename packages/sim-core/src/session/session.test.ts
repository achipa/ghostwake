import { describe, expect, it, vi } from 'vitest';
import scenarioJson from '../../../../fixtures/hidden-strike/scenario.json';
import replayJson from '../../../../fixtures/hidden-strike/replays.json';
import type { Draft, ReplayDraft, ReplayFixtures, ScenarioFixture, StrikeSite } from '../model.js';
import { siteName } from '../model.js';
import type { SessionCommand, SessionPort } from '../client.js';
import { chartAt } from '../client.js';
import { createHiddenStrike, createSession, dawnOfWormholeTravel, firstContact, resolveEpoch, weAreNotAlone, welcomeToTheNeighborhood } from '../index.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const replays = replayJson as unknown as ReplayFixtures;
const level = firstContact(createHiddenStrike(scenario,replays));
const start = (seed = 0, retrySeed = seed) => createSession({level,initialSeed:seed,seedForReset:() => retrySeed});
const run = (session: SessionPort, command: SessionCommand) => {
  const result = session.dispatch(command);
  expect(result.ok, result.ok ? undefined : JSON.stringify(result.issues)).toBe(true);
  expect(result.state).toBe(session.getState());
  return result.state;
};
const resolve = (session: SessionPort, draft: Draft, rewindBeforeStrike = false) => {
  run(session, {kind:'plan',draft});
  if (rewindBeforeStrike) {
    const preview = session.dispatch({kind:'resolve',previewOnly:true});
    expect(preview.state.view.outcome).toEqual({kind:'earth-lost',tick:scenario.lastTick});
    return run(session,{kind:'resolve',keepFacts:preview.state.view.facts
      .filter((fact) => fact.kind === 'delivery' || (fact.kind === 'kill' && fact.site !== 'earth')).map(({id}) => id)});
  }
  return run(session, {kind:'resolve'});
};
const sampleTuples = (session: SessionPort) => session.getState().view.facts.flatMap((fact) =>
  fact.kind === 'delivery' ? fact.delivery.samples.map((sample) => [sample.tick, sample.observer.id,
    sample.site, sample.minimumSignature, sample.detected.map(({id}) => id)]) : []);
const expand = (draft: ReplayDraft, site: StrikeSite = 'barnard-b') => level.expandReplayDraft(draft,site);
const expectOutcome = (session: SessionPort, [kind,tick]: readonly [string,number]) =>
  expect(session.getState().view.outcome).toEqual({kind,tick});

describe('Mission chart setup', () => {
  it.each([
    [dawnOfWormholeTravel, ['earth']],
    [weAreNotAlone, ['earth', 'proxima-b', 'barnard-b', 'ross-128-b']],
    [welcomeToTheNeighborhood, ['earth', 'proxima-b', 'barnard-b', 'ross-128-b']],
  ] as const)('starts with the authored known planets', (makeLevel, expected) => {
    const level = makeLevel();
    const session = createSession({ level, initialSeed: level.baselineSeed, seedForReset: () => 1 });
    const { view } = session.getState();
    expect(chartAt(view.rules, view.facts, 0).explored).toEqual(new Set(expected));
  });

  it('reads authoritative enemy positions without publishing intel or changing the session', () => {
    const level = weAreNotAlone();
    const session = createSession({ level, initialSeed: 0, seedForReset: () => 1 });
    const listener = vi.fn();
    session.subscribe(listener);
    const initial = session.getState();
    const variant = level.getVariant(level.variantIds[0]!)!;
    const epoch = resolveEpoch({ setup: variant.setup, orders: { player: [], ai: variant.orders }, evaluateTerminal: variant.evaluateTerminal });
    const candidate = session.dispatch({ kind: 'resolve', previewOnly: true });
    expect(candidate.ok).toBe(true);
    expect(initial.view.rules.sites).not.toContain('tau-ceti-e');
    for (const tick of [0, 10, epoch.outcome.tick]) {
      expect(session.getDebugMap!(tick, candidate.state.view)).toEqual({
        sites: level.publicRules.sites, edges: variant.setup.edges, assets: epoch.snapshots.find((frame) => frame.tick === tick)?.assets,
      });
    }
    expect(session.getDebugMap!(0).assets.filter(({ faction }) => faction === 'monsters')).toHaveLength(3);
    const unchartedJump = session.dispatch({ kind: 'edit-draft', requireLegal: true,
      edits: ['proxima-b', 'luyten-b', 'tau-ceti-e'].map((site, index) => ({
        kind: 'upsert', order: { kind: 'Move', unitId: 'scout-1', site, tick: index + 1 },
      })),
    });
    expect(unchartedJump.ok).toBe(false);
    if (!unchartedJump.ok) expect(unchartedJump.issues).toContainEqual(expect.objectContaining({ code: 'invalid-order', tick: 3 }));
    expect(session.getState()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    expect(initial.view.facts).toEqual([]);
  });
});

describe('First Contact session', () => {
  it.each(replays.mainRuns)('replays opening, upload and same-attempt raid for $variant', ({seed,reconSite,recon}) => {
    const session = start(seed);
    const opening = resolve(session,expand(['opening','undefended']));
    expect(opening.view.facts).toContainEqual(expect.objectContaining({
      kind:'kill',site:'proxima-b',killer:expect.objectContaining({assetClass:'Dreadnought'}),
      victim:expect.objectContaining({id:'earth-destroyer'}),
    }));
    expectOutcome(session,replays.expected.opening);
    const retry = run(session,{kind:'reset'});
    expect(retry).toMatchObject({attempt:2,tick:0,draft:[],view:{facts:[],echo:{capture:{tick:scenario.lastTick,site:'earth'},yardSightings:[]}}});
    const surveyed = resolve(session,expand([recon,'escort','hold-earth'],reconSite),true);
    expect(sampleTuples(session)).toEqual([[3,'recon',reconSite,3,['strike-yard']]]);
    expect(surveyed.view.facts.map(({kind}) => kind)).toEqual(['kill','delivery']);
    run(session,{kind:'scrub',tick:6});
    const won = resolve(session,expand([recon,'escort','hold-earth','raid'],reconSite));
    expectOutcome(session,replays.expected.raid);
    expect(won.attempt).toBe(surveyed.attempt);
    expect(won.view.facts.slice(0,2)).toEqual(surveyed.view.facts);
    expect(won.view.facts.at(-1)).toMatchObject({kind:'kill',site:reconSite,victim:{id:'strike-yard'}});
  });

  it.each(['barnard-b','ross-128-b'] as const)('publishes the same ambush and rejection at %s without yard intel', (site) => {
    const sessions = [start(0),start(1)];
    const ambushes = sessions.map((session) => resolve(session,expand(['unescorted'],site),true));
    expect(ambushes[0]).toEqual(ambushes[1]);
    for (const [index,session] of sessions.entries()) {
      expect(sampleTuples(session)).toEqual([]);
      expect(ambushes[index]!.view.facts.map(({kind}) => kind)).toEqual(['kill']);
      expect(ambushes[index]!.view.facts[0]).toMatchObject({kind:'kill',site,tick:2,killer:{assetClass:'Interceptor'},victim:{id:'recon'}});
      expect(ambushes[index]!.view.facts[0]).not.toHaveProperty('victimPath');
      expect(ambushes[index]!.preview.frames.flatMap(({builds}) => builds.map(({value}) => value.assetClass)))
        .not.toContain('Scanner');
      const beforeEdit = run(session,{kind:'scrub',tick:0});
      const result = session.dispatch({kind:'edit-draft',requireLegal:true,edits:expand(['escort'],site)
        .map((order) => ({kind:'upsert',order}))});
      expect(result).toMatchObject({ok:false,issues:[{code:'locked-fact',message:`The Scanner's destruction at ${siteName(site)} on tick 2 is locked.`}]});
      expect(session.getState()).toBe(beforeEdit);
      expect(run(session,{kind:'reset'}).preview.frames[0]?.ownAssets).toContainEqual(expect.objectContaining({id:'recon'}));
    }
  });

  it('publishes identical retry states and options until the first new delivery', () => {
    const {prior,cases,freshDraft,freshReconSite,beforeFreshIntel} = replays.retryPair;
    const sessions = cases.map(({resetSeed}) => start(prior.seed,resetSeed));
    for (const session of sessions) {
      resolve(session,expand(prior.draft,prior.reconSite));
      expectOutcome(session,replays.expected.opening);
      const retry = run(session,{kind:'reset'});
      expect(retry.view.echo?.yardSightings.map(({tick,asset}) => [tick,asset.id,asset.assetClass,asset.site]))
        .toEqual(beforeFreshIntel.playerEcho.yardSightings);
      expect(retry.view.facts).toEqual([]);
    }
    expect(sessions[0]!.getState()).toEqual(sessions[1]!.getState());
    for (const session of sessions) {
      run(session,{kind:'plan',draft:expand(freshDraft,freshReconSite)});
      run(session,{kind:'scrub',tick:3});
    }
    expect(sessions[0]!.getState()).toEqual(sessions[1]!.getState());
    sessions.forEach((session,index) => {
      run(session,{kind:'resolve'});
      expectOutcome(session,replays.expected.opening);
      expect(sampleTuples(session)).toEqual([cases[index]!.expectedDeliveredSample]);
    });
  });

  it('rejects removing the upload or raiding before it without notifying listeners', () => {
    const session = start();
    const surveyed = resolve(session,expand(['short-recon','escort','hold-earth']),true);
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);
    const removed = session.dispatch({kind:'edit-draft',edits:[{kind:'remove',slot:{kind:'action',tick:6,unitId:'recon'}}]});
    expect(removed).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:'locked-fact',tick:6})])});
    expect(session.getState()).toBe(surveyed);
    expect(listener).not.toHaveBeenCalled();
    const early = run(session,{kind:'plan',draft:expand(['short-recon','escort','early-raid'])});
    expect(session.dispatch({kind:'resolve'})).toMatchObject({ok:false,issues:[expect.objectContaining({code:'locked-fact',tick:6})]});
    expect(session.getState()).toBe(early);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('leaves time to survey the other branch and raid after a first empty sample', () => {
    const session = start(1);
    const first = expand(['short-recon','escort','hold-earth'],'barnard-b');
    const second: Draft = [
      {kind:'Move',unitId:'earth-destroyer',tick:6,site:'proxima-b'},
      {kind:'Move',unitId:'earth-destroyer',tick:7,site:'ross-128-b'},
      {kind:'Move',unitId:'recon',tick:7,site:'proxima-b'},
      {kind:'Move',unitId:'recon',tick:8,site:'ross-128-b'},
      {kind:'Scan',unitId:'recon',tick:9},
      {kind:'Move',unitId:'recon',tick:10,site:'proxima-b'},
      {kind:'Move',unitId:'recon',tick:11,site:'earth'},
      {kind:'Transmit',unitId:'recon',tick:12,receiverId:'earth-hub'},
    ];
    resolve(session,[...first,...second,
      {kind:'Move',unitId:'earth-destroyer',tick:9,site:'proxima-b'},
      {kind:'Move',unitId:'earth-destroyer',tick:10,site:'earth'},
    ],true);
    expect(sampleTuples(session).filter(([, ,site]) => site === 'barnard-b' || site === 'ross-128-b'))
      .toEqual([[3,'recon','barnard-b',3,[]],[9,'recon','ross-128-b',3,['strike-yard']]]);
    resolve(session,[...first,...second,{kind:'Raid',unitId:'earth-destroyer',tick:12}]);
    expectOutcome(session,['strike-stopped',12]);
  });

  it('copies caller orders, exposes frozen snapshots, and keeps scrubbing separate from planning', () => {
    const session = start();
    const draft = [{kind:'Move',unitId:'recon',tick:2,site:'proxima-b'} as const];
    const planned = run(session,{kind:'plan',draft});
    draft.pop();
    expect(planned.draft).toHaveLength(1);
    expect(Object.isFrozen(planned.draft[0])).toBe(true);
    const scrubbed = run(session,{kind:'scrub',tick:2});
    expect(scrubbed.draft).toBe(planned.draft);
    expect(scrubbed.preview).toBe(planned.preview);
    expect(scrubbed.view).toBe(planned.view);
  });
});
