import { expect, it } from 'vitest';
import type { Order, ScenarioFixture, ReplayFixtures } from '../model.js';
import { createSession } from '../session/index.js';
import { resolveEpoch } from '../engine/index.js';
import { isHull } from '../model.js';
import { createHiddenStrike } from './hidden-strike/index.js';
import { firstContact } from './first-contact.js';
import { tutorialLevel } from './tutorial.js';
import { chartAt, type SessionPort } from '../client.js';
import scenario from '../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../fixtures/hidden-strike/replays.json';

const reconMove = (tick: number, site: string): Order => ({ kind:'Move', tick, unitId:'recon', site });
const reconScan = (tick: number): Order => ({kind:'Scan',tick,unitId:'recon'});
const forkTrip = [reconMove(1,'Fork'), reconMove(3,'Home')];

function chartTrip(session: SessionPort, draft: readonly Order[]) {
  expect(session.dispatch({kind:'edit-draft',requireLegal:true,edits:draft.map((order) => ({kind:'upsert',order}))}).ok).toBe(true);
  const playback = session.dispatch({kind:'resolve',previewOnly:true});
  expect(playback.ok).toBe(true);
  const charts = playback.state.view.facts.filter((fact) => fact.kind === 'chart');
  expect(session.dispatch({kind:'resolve',keepFacts:charts.map((fact) => fact.id)}).ok).toBe(true);
  return charts;
}

it('charts and uploads a tutorial survey with stationary dwell but no scan order', () => {
  const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);
  const tutorial = tutorialLevel(base,2);
  const variant = tutorial.getVariant(tutorial.variantIds[0]!)!;
  expect(variant.setup).toMatchObject({
    passiveScanning:true,
    movementCooldowns:false,
    minimumVolleyDamage:false,
    routeChartOnTransmit:true,
  });
  expect(tutorial.publicRules).toMatchObject({
    passiveScanning:true,
    movementCooldowns:false,
    minimumVolleyDamage:false,
    routeChartOnTransmit:true,
  });
  const result = resolveEpoch({setup:variant.setup,orders:{player:[
    {kind:'Move',tick:1,unitId:'recon',site:'Fork'},
    {kind:'Move',tick:3,unitId:'recon',site:'Home'},
    {kind:'Transmit',tick:4,unitId:'recon',receiverId:'home-hub'},
  ],ai:variant.orders}});
  expect(result.events.filter((event) => event.kind === 'chart')).toMatchObject([
    {tick:4,returnTick:3,visit:{site:'Fork',tick:2}},
  ]);
});

it('reveals only neighboring routes on the return map, locks the report, and resets the chart', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  expect(session.getState().view.rules.sites).toEqual(['Home','Fork']);
  expect(session.getState().view.rules.edges).toEqual([['Home','Fork']]);
  expect(session.dispatch({kind:'plan',draft:[reconMove(1,'Fork'),reconMove(2,'Glass')]}).state.preview.canResolve).toBe(false);
  expect(session.dispatch({kind:'plan',draft:[reconMove(1,'Fork')]}).state.view.rules.sites).not.toContain('Glass');
  expect(session.dispatch({kind:'resolve',previewOnly:true}).state.view.facts.some((fact) => fact.kind === 'chart')).toBe(false);
  expect(chartTrip(session,[reconMove(1,'Fork'),reconMove(2,'Home')])).toEqual([]);
  session.dispatch({kind:'plan',draft:[]});
  expect(chartTrip(session,forkTrip)).toMatchObject([{visit:{site:'Fork',tick:2},site:'Home',tick:3}]);
  const { view } = session.getState();
  expect(chartAt(view.rules,view.facts,1).sites).toEqual(['Home','Fork']);
  expect(chartAt(view.rules,view.facts,2).sites).toEqual(['Home','Fork']);
  expect(chartAt(view.rules,view.facts,3).sites).toEqual(['Home','Fork','Glass','Reed']);
  expect(chartAt(view.rules,view.facts,3).edges).toEqual([['Home','Fork'],['Fork','Glass'],['Fork','Reed']]);
  expect(session.dispatch({kind:'plan',draft:[reconMove(1,'Fork'),reconMove(2,'Home')]})).toMatchObject({
    ok:false, issues:expect.arrayContaining([expect.objectContaining({code:'locked-fact',tick:2})]),
  });
  expect(session.dispatch({kind:'plan',draft:[...forkTrip,reconMove(4,'Fork'),reconMove(5,'Glass')]}).state.preview.canResolve).toBe(true);
  expect(session.dispatch({kind:'reset'}).state.view.rules.sites).toEqual(['Home','Fork']);
});

it('fields only unarmed Recon and the Dreadnought, even on the former Interceptor patrol route', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  for (const id of level.variantIds) {
    const variant = level.getVariant(id)!;
    const result = resolveEpoch({setup:variant.setup,orders:{ai:variant.orders,player:level.expandReplayDraft(['short-recon'],'Anvil')}});
    const enemyShips = new Set(result.snapshots.flatMap(({assets}) => assets.filter((asset) => asset.faction === 'ai' && isHull(asset)).map((asset) => asset.assetClass)));
    expect(enemyShips).toEqual(new Set(['Scanner','Dreadnought']));
    expect(result.events.some((event) => event.kind === 'delivery' && event.carrier.id === 'recon')).toBe(true);
  }
});

it('adds one workforce each round only once the Home Habitat is complete', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  const build = session.getState().preview.frames[1]!.builds.find(({value}) => value.assetClass === 'Habitat')!.value;
  expect(session.getState().view.initial.economy.workforceTotal).toBe(4);
  const planned = session.dispatch({kind:'edit-draft',requireLegal:true,edits:[{kind:'upsert',order:build}]});
  expect(planned.ok).toBe(true);
  expect(planned.state.preview.frames.slice(1,5).map(({economy}) => economy.workforceTotal)).toEqual([4,4,5,5]);
  const resolved = session.dispatch({kind:'resolve'});
  expect(resolved.ok).toBe(true);
  expect(resolved.state.view.settledFrames.slice(0,4).map(({economy}) => economy.workforceTotal)).toEqual([4,4,5,5]);
});

it('delivers the tutorial scans without winning or interrupting the hidden strike', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({ level, initialSeed: 0, seedForReset: () => 0 });
  const unitId = 'recon';
  const opening = [reconMove(1,'Fork'), reconMove(5,'Home')];
  chartTrip(session,opening);
  session.dispatch({ kind: 'plan', draft: [...opening, reconMove(6,'Fork'), reconMove(7,'Glass'),
    reconMove(11,'Fork'), reconMove(12,'Home'), { kind:'Transmit', tick:13, unitId, receiverId:'home-hub' }] });
  const result = session.dispatch({ kind:'resolve' });
  expect(result.ok).toBe(true);
  const packet = result.state.view.facts.find((fact) => fact.kind === 'delivery')?.delivery;
  expect(packet?.endpoint).toBe('Home');
  expect(packet?.samples.filter((sample) => sample.minimumSignature === 1).map((sample) => sample.site)).toEqual(['Fork','Glass']);
  expect(result.state.view.completedSurveySites).toEqual(expect.arrayContaining(['Fork','Glass']));
  expect(result.state.view.outcome).toEqual({ kind:'home-lost', tick:18 });
});

it('destroys a lone defending Interceptor before capturing Home', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  session.dispatch({kind:'plan',draft:[...level.expandReplayDraft(['build-one'],'Anvil'),{kind:'Scan',unitId:'recon',tick:19},
    {kind:'Transmit',unitId:'recon',receiverId:'home-hub',tick:20}]});
  expect(session.getState().view.rules.lastTick).toBe(21);
  const resolved = session.dispatch({kind:'resolve'});
  expect(resolved.state.view.outcome).toEqual({kind:'home-lost',tick:18});
  expect(resolved.state.view.facts).toContainEqual(expect.objectContaining({kind:'kill',site:'Home',tick:18,
    killer:expect.objectContaining({assetClass:'Dreadnought'}), victim:expect.objectContaining({id:'defender'})}));
  expect(resolved.state.view.settledFrames.at(-1)?.ownAssets.some(({id}) => id === 'defender')).toBe(false);
});

it('builds a Recon at Home and can move it when production completes', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  const build = session.getState().preview.frames[1]!.builds.find(({value,issue}) => value.assetClass === 'Scanner' && !issue)!.value;
  expect(session.dispatch({kind:'edit-draft',requireLegal:true,edits:[{kind:'upsert',order:build},
    {kind:'upsert',order:{kind:'Move',unitId:build.outputId,tick:3,site:'Fork'}}]}).ok).toBe(true);
  const result = session.dispatch({kind:'resolve'});
  expect(result.ok).toBe(true);
  expect(result.state.view.settledFrames[0]?.economy).toMatchObject({materials:7,workforceUsed:1});
  expect(result.state.view.settledFrames[2]?.ownAssets).toContainEqual({id:build.outputId,assetClass:'Scanner',faction:'player',site:'Fork'});
});

it('auto-engages a lone raider and lets it destroy the strike yard before launch', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const unitId = 'defender';
  const draft: Order[] = [
    {kind:'Build', assetClass:'Interceptor', source:{kind:'yard',yardId:'home-yard'}, outputId:unitId, tick:1},
    {kind:'Move',unitId,site:'Fork',tick:3}, {kind:'Move',unitId,site:'Glass',tick:4}, {kind:'Move',unitId,site:'Anvil',tick:9},
    {kind:'Stance',unitId,stance:'Passive',tick:10},
    {kind:'Raid',unitId,tick:11}, {kind:'Raid',unitId,tick:12},
  ];
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  chartTrip(session,forkTrip);
  chartTrip(session,[reconMove(4,'Fork'),reconMove(5,'Glass'),reconScan(6),reconMove(7,'Fork'),reconMove(8,'Home')]);
  const planned = session.dispatch({kind:'edit-draft',requireLegal:true,edits:draft.map((order) => ({kind:'upsert',order}))});
  expect(planned.ok).toBe(true);
  const resolved = session.dispatch({kind:'resolve'});
  expect(resolved.state.view.outcome).toEqual({kind:'strike-stopped',tick:11});
  expect(resolved.state.view.facts).toContainEqual(expect.objectContaining({kind:'kill',
    killer:expect.objectContaining({id:unitId}), victim:expect.objectContaining({id:'strike-yard'})}));
});

it('uses a locked Recon survey to target a yard on the first raid round of a replay', () => {
  const level = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
  const session = createSession({level,initialSeed:0,seedForReset:() => 0});
  chartTrip(session,forkTrip);
  const scout: Order[] = [
    ...forkTrip, reconMove(4,'Fork'), reconMove(5,'Reed'),
    {kind:'Scan',unitId:'recon',tick:6}, {kind:'Transmit',unitId:'recon',receiverId:'home-hub',tick:11},
  ];
  const raid: Order[] = [
    {kind:'Build',assetClass:'Interceptor',source:{kind:'yard',yardId:'home-yard'},outputId:'defender',tick:1},
    {kind:'Move',unitId:'defender',site:'Fork',tick:3}, {kind:'Move',unitId:'defender',site:'Reed',tick:10},
    {kind:'Raid',unitId:'defender',tick:11},
  ];
  expect(session.dispatch({kind:'plan',draft:scout}).ok).toBe(true);
  const preview = session.dispatch({kind:'resolve',previewOnly:true});
  const upload = preview.state.view.facts.find((fact) => fact.kind === 'delivery')!;
  expect(session.dispatch({kind:'resolve',keepFacts:[upload.id]}).ok).toBe(true);
  const planned = session.dispatch({kind:'edit-draft',requireLegal:true,edits:raid.map((order) => ({kind:'upsert',order}))});
  expect(planned.ok, planned.ok ? '' : JSON.stringify(planned.issues)).toBe(true);
  const resolved = session.dispatch({kind:'resolve'});
  expect(resolved.ok).toBe(true);
  expect(resolved.state.view.facts).toContainEqual(expect.objectContaining({kind:'kill',tick:11,site:'Reed',
    killer:expect.objectContaining({id:'defender'}),victim:expect.objectContaining({id:'decoy-yard'})}));
  expect(resolved.state.view.facts).toContainEqual(upload);
});