import { expect, it } from 'vitest';
import scenario from '../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../fixtures/hidden-strike/replays.json';
import { chartAt, type SessionPort } from '../client.js';
import type { Draft, ScenarioFixture, ReplayFixtures } from '../model.js';
import { createSession } from '../session/index.js';
import { createHiddenStrike } from './hidden-strike/index.js';
import { firstContact } from './first-contact.js';
import { tutorialLevel } from './tutorial.js';

const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);
const start = (level: ReturnType<typeof firstContact>, continueFrom?: SessionPort) =>
  createSession({level, continueFrom, initialSeed:0, seedForReset:() => 1});
const forkTrip: Draft = [
  {kind:'Move',unitId:'recon',tick:1,site:'Fork'},
  {kind:'Scan',unitId:'recon',tick:2},
  {kind:'Move',unitId:'recon',tick:3,site:'Home'},
  {kind:'Transmit',unitId:'recon',tick:4,receiverId:'home-hub'},
];

it('reveals both branches only on delivery and preserves that checkpoint in First Contact', () => {
  const survey = start(tutorialLevel(base));
  const chart = (session: SessionPort, tick: number) => {
    const {view} = session.getState();
    return chartAt(view.rules, view.facts, tick);
  };
  expect(chart(survey, 0).edges).toEqual([['Home','Fork']]);
  expect(survey.dispatch({kind:'plan',draft:forkTrip}).ok).toBe(true);
  const report = survey.dispatch({kind:'resolve'});
  expect(report.ok).toBe(true);
  expect(report.state.view.outcome).toEqual({kind:'survey-complete',tick:4});
  expect(chart(survey, 3).sites).toEqual(['Home','Fork']);
  expect(chart(survey, 4).edges).toEqual(scenario.edges);

  const contact = start(firstContact(base),survey);
  const state = contact.getState();
  expect(state).toMatchObject({checkpoint:4,tick:4,draft:forkTrip});
  expect(state.view.facts).toEqual(report.state.view.facts);
  expect(state.view.rules.lastTick).toBe(19);
  expect(state.view.rules.jobs).toEqual({});
  expect(state.view.initial.ownAssets.map(({assetClass}) => assetClass)).not.toContain('Shipyard');
  expect(chart(contact, 3).edges).toEqual([['Home','Fork']]);
  expect(chart(contact, 4).sites).toEqual(['Home','Fork','Anvil','Loom']);
  expect(contact.dispatch({kind:'plan',draft:[]}).ok).toBe(false);

  const local = base.expandReplayDraft(['short-recon','escort','hold-home'],'Anvil');
  const raid = base.expandReplayDraft(['raid'],'Anvil');
  const absolute = (draft: Draft): Draft => [...forkTrip,...draft.map((order) => ({...order,tick:order.tick+4}))];
  expect(contact.dispatch({kind:'plan',draft:absolute(local)}).ok).toBe(true);
  const preview = contact.dispatch({kind:'resolve',previewOnly:true});
  expect(preview.state.view.outcome).toEqual({kind:'home-lost',tick:19});
  expect(preview.state.view.facts).toContainEqual(expect.objectContaining({
    kind:'kill',tick:19,site:'Home',killer:expect.objectContaining({assetClass:'Dreadnought'}),
    victim:expect.objectContaining({id:'home-destroyer'}),
  }));
  expect(contact.dispatch({kind:'resolve',keepFacts:preview.state.view.facts
    .filter((fact) => fact.kind === 'delivery' || (fact.kind === 'kill' && fact.site !== 'Home')).map(({id}) => id)}).ok).toBe(true);
  expect(contact.dispatch({kind:'scrub',tick:9}).ok).toBe(true);
  expect(contact.dispatch({kind:'plan',draft:absolute([...local,...raid])}).ok).toBe(true);
  const won = contact.dispatch({kind:'resolve'});
  expect(won.state.view.outcome).toEqual({kind:'strike-stopped',tick:12});
  const reset = contact.dispatch({kind:'reset'});
  expect(reset.state).toMatchObject({checkpoint:4,tick:4,draft:forkTrip});
  expect(reset.state.view.facts).toEqual(report.state.view.facts);
});
