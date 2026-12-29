import { expect, it } from 'vitest';
import scenario from '../../../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../../../fixtures/hidden-strike/replays.json';
import type { HistoryLedger } from '../../contracts.js';
import { resolveEpoch } from '../../engine/index.js';
import { crystallizeHistory, replaySatisfiesLocks } from '../../history/index.js';
import type { Draft, ReplayFixtures, ScenarioFixture } from '../../model.js';
import { createHiddenStrike } from './index.js';

const golden = replays as unknown as ReplayFixtures;
const level = createHiddenStrike(scenario as unknown as ScenarioFixture,golden);
const empty: HistoryLedger = {locks:[],facts:{ai:[],player:[]}};
function replay(id: string, player: Draft, ledger = empty) {
  const {setup,orders,evaluateTerminal} = level.getVariant(id)!;
  return resolveEpoch({setup,orders:{player,ai:orders},evaluateTerminal,
    lockedDeliveries:ledger.locks.flatMap((lock) => lock.kind === 'delivery' ? [lock.delivery] : [])});
}

it.each(['Anvil','Loom'] as const)('locks the Scout route and picket collision at %s', (site) => {
  const draft: Draft = [...level.expandReplayDraft(['unescorted'],site).map((order) => ({...order,tick:order.tick+1})),
    {kind:'Scan',unitId:'recon',tick:4},{kind:'Move',unitId:'recon',site:'Fork',tick:5},
    {kind:'Move',unitId:'recon',site:'Home',tick:6},{kind:'Transmit',unitId:'recon',receiverId:'home-hub',tick:7}];
  const ambushed = replay('anvil',draft);
  const ledger = crystallizeHistory(empty,ambushed);
  const killer = `${site.toLowerCase()}-picket`;
  expect(ledger.locks).toEqual(expect.arrayContaining([
    expect.objectContaining({kind:'kill',kill:{tick:3,site,killer:{id:killer,assetClass:'Interceptor',faction:'ai'},
      victim:{id:'recon',assetClass:'Scanner',faction:'player'}},victimPath:[
      {tick:0,site:'Home'},{tick:1,site:'Home'},{tick:2,site:'Fork'},{tick:3,site},
    ]}),
    expect.objectContaining({kind:'existence-deadline',asset:expect.objectContaining({id:killer}),byTick:3}),
  ]));
  expect(ledger.facts.player.map(({kind}) => kind)).toEqual(['kill']);
  expect(replaySatisfiesLocks(ledger,replay('loom',draft)).ok).toBe(true);
  for (const arrival of [2,3]) {
    const rescued = replay('anvil',[...draft,
      {kind:'Move',unitId:'home-destroyer',tick:1,site:'Fork'},
      {kind:'Move',unitId:'home-destroyer',tick:arrival,site},
    ]);
    expect(rescued.events).toContainEqual(expect.objectContaining({kind:'kill',tick:arrival,victim:expect.objectContaining({id:killer})}));
    expect(rescued.events.some((event) => event.kind === 'delivery')).toBe(true);
    expect(replaySatisfiesLocks(ledger,rescued)).toMatchObject({ok:false,missingLockIds:[ledger.facts.player[0]!.id]});
  }
  const earlierApproach = draft.map((order) => order.kind === 'Move' && order.tick === 2 ? {...order,tick:1} : order);
  expect(replaySatisfiesLocks(ledger,replay('anvil',earlierApproach)).ok).toBe(false);
});

it.each(golden.retryPair.cases)('prunes incompatible variants only after fresh intel: $id', ({
  resetSeed,privateStartingSite,expectedDeliveredSample,privatePrunedBySample,
}) => {
  const variant = level.selectVariant({seed:resetSeed,compatibleIds:level.variantIds,priorAiFacts:[]})!;
  expect(variant.setup.initialAssets.find(({id}) => id === 'strike-yard')?.site).toBe(privateStartingSite);
  const draft = level.expandReplayDraft(['short-recon','escort','hold-home'],'Anvil');
  const epoch = replay(variant.id,draft);
  const delivery = epoch.events.find((event) => event.kind === 'delivery')!;
  expect(delivery.samples.map(({tick,observer,site,minimumSignature,detected}) =>
    [tick,observer.id,site,minimumSignature,detected.map(({id}) => id)])).toEqual([expectedDeliveredSample]);
  const ledger = crystallizeHistory(empty,epoch);
  expect(level.pruneVariants(level.variantIds,draft,ledger,(candidate,orders) => replay(candidate.id,orders),replaySatisfiesLocks))
    .toEqual(level.variantIds.filter((id) => !privatePrunedBySample.includes(id)));
});

it('finds an authored redirect that preserves the observed escort and upload', () => {
  const hold = level.expandReplayDraft(['short-recon','escort','hold-home'],'Anvil');
  const ledger = crystallizeHistory(empty,replay('anvil',hold));
  const legal = (draft: Draft) => {
    const epoch = replay('anvil',draft,ledger);
    return !epoch.orderIssues.length && replaySatisfiesLocks(ledger,epoch).ok;
  };
  const alternate = level.findAlternative?.({acceptedDraft:hold,ledger,isLegal:legal});
  expect(alternate).toBeTruthy();
  expect(legal(alternate!)).toBe(true);
});
