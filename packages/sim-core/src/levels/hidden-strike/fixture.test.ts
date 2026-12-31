import { expect, it } from 'vitest';
import scenario from '../../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../../fixtures/hidden-strike/replays.json';
import { resolveEpoch } from '../../engine/index.js';
import type { OrderSetName, ReplayFixtures, ScenarioFixture } from '../../model.js';
import { createVariants, expandReplay } from './fixture.js';

const fixture = scenario as unknown as ScenarioFixture;
const golden = replays as unknown as ReplayFixtures;
const variants = createVariants(fixture);

it.each(golden.mainRuns)('matches the opening, hold and raid trace for $variant', ({variant,reconSite,recon}) => {
  const {setup,orders,evaluateTerminal} = variants.get(variant)!;
  const run = (...names: OrderSetName[]) => {
    const epoch = resolveEpoch({setup,orders:{player:expandReplay(fixture,golden,names,reconSite),ai:orders},evaluateTerminal});
    expect(epoch.orderIssues).toEqual([]);
    return epoch;
  };
  const {expected} = golden;
  const opening = run('opening','undefended').outcome;
  expect([opening.kind,opening.tick]).toEqual(expected.opening);
  const held = run(recon,'escort','hold-earth');
  expect([held.outcome.kind,held.outcome.tick]).toEqual(expected.hold);
  const delivery = held.events.find((event) => event.kind === 'delivery')!;
  expect([delivery.tick,delivery.carrier.id,delivery.endpoint,delivery.receiver.id,delivery.samples.map(({tick}) => tick)])
    .toEqual(expected.upload);
  expect(delivery.samples[0]?.detected.map(({id}) => id)).toEqual(['strike-yard']);
  expect(held.events).toContainEqual(expect.objectContaining({kind:'job-completed',tick:expected.launchTick,job:expect.objectContaining({
    order:expect.objectContaining({outputId:'strike'}),
  })}));
  expect(held.snapshots.at(-1)?.assets).toEqual(expect.arrayContaining([
    expect.objectContaining({id:'earth-destroyer',site:'earth'}), expect.objectContaining({id:'recon',site:'earth'}),
    expect.objectContaining({id:'strike',site:'earth'}), expect.objectContaining({id:'strike-yard',site:reconSite}),
  ]));
  const raid = resolveEpoch({setup,orders:{player:expandReplay(fixture,golden,[recon,'escort','hold-earth','raid'],reconSite),ai:orders},
    evaluateTerminal,lockedDeliveries:[delivery]});
  expect([raid.outcome.kind,raid.outcome.tick]).toEqual(expected.raid);
  expect(raid.events).toContainEqual(expect.objectContaining({kind:'kill',site:reconSite,victim:expect.objectContaining({id:'strike-yard'})}));
  expect(raid.snapshots.at(-1)?.jobs.ai).toMatchObject([{status:'cancelled',completionTick:expected.launchTick}]);
  expect(raid.snapshots.at(-1)?.economy.ai.materials).toBe(0);
});
