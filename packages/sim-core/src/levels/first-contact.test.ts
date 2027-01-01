import { expect, it } from 'vitest';
import scenario from '../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../fixtures/hidden-strike/replays.json';
import { chartAt } from '../client.js';
import type { ScenarioFixture, ReplayFixtures } from '../model.js';
import { createSession } from '../session/index.js';
import { createHiddenStrike } from './hidden-strike/index.js';
import { firstContact } from './first-contact.js';

const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);

it('starts First Contact independently and keeps the survey, combat and raid sequence intact', () => {
  const level = firstContact(base);
  const contact = createSession({level, initialSeed:0, seedForReset:() => 1});
  const state = contact.getState();
  expect(level.missionId).toBe('first-contact');
  expect(state).toMatchObject({attempt:1,tick:0,draft:[]});
  expect(state.mission1).toBeUndefined();
  expect(state.view.facts).toEqual([]);
  expect(state.view.rules.lastTick).toBe(15);
  expect(state.view.rules.jobs).toEqual({});
  expect(state.view.initial.ownAssets.map(({id}) => id).sort()).toEqual(['earth-destroyer','earth-hub','recon']);
  expect(state.view.initial.ownAssets.map(({id,name}) => [id,name])).toContainEqual(['recon','ESS Arctowski']);
  expect(state.view.initial.ownAssets.map(({id,name}) => [id,name])).toContainEqual(['earth-destroyer','ESS Formidable']);
  const chart = chartAt(state.view.rules, state.view.facts, 0);
  expect(chart.sites).toEqual(['earth','proxima-b','barnard-b','ross-128-b']);
  expect(chart.edges).toEqual(scenario.edges);

  const local = base.expandReplayDraft(['short-recon','escort','hold-earth'],'barnard-b');
  const raid = base.expandReplayDraft(['raid'],'barnard-b');
  expect(contact.dispatch({kind:'plan',draft:local}).ok).toBe(true);
  const preview = contact.dispatch({kind:'resolve',previewOnly:true});
  expect(preview.state.view.outcome).toEqual({kind:'earth-lost',tick:15});
  expect(preview.state.view.facts).toContainEqual(expect.objectContaining({
    kind:'kill',tick:15,site:'earth',killer:expect.objectContaining({assetClass:'Dreadnought'}),
    victim:expect.objectContaining({id:'earth-destroyer'}),
  }));
  expect(contact.dispatch({kind:'resolve',keepFacts:preview.state.view.facts
    .filter((fact) => fact.kind === 'delivery' || (fact.kind === 'kill' && fact.site !== 'earth')).map(({id}) => id)}).ok).toBe(true);
  expect(contact.dispatch({kind:'scrub',tick:5}).ok).toBe(true);
  expect(contact.dispatch({kind:'plan',draft:[...local,...raid]}).ok).toBe(true);
  expect(contact.dispatch({kind:'resolve'}).state.view.outcome).toEqual({kind:'strike-stopped',tick:8});
  const reset = contact.dispatch({kind:'reset'});
  expect(reset.state).toMatchObject({attempt:2,tick:0,draft:[]});
  expect(reset.state.view.facts).toEqual([]);
});
