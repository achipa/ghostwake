import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
import type { Edge } from '../model.js';

export const homeInterceptor = {id:'home-interceptor',assetClass:'Interceptor',faction:'player',site:'Home'} as const;

export function tutorialLevel(base: HiddenStrikeLevel, stage: 1 | 2, standalone = false): HiddenStrikeLevel {
  const second = stage === 2;
  const id = 'training';
  const edges: readonly Edge[] = [['Home','Fork'], ['Fork','Glass'], ['Fork','Reed']];
  const source = base.getVariant(base.variantIds[0]!)!.setup;
  const geography = {explorationHome:'Home',routeChartOnTransmit:true,passiveScanning:true};
  const stances = {persistentStances:true,automaticEngage:true};
  const lastTick = 6;
  const variant: VariantPlan = {
    id, orders: [],
    setup: { ...source, ...geography, ...stances, lastTick, edges, jobs:{}, hubRangeHops:0,
      initialAssets: [
        {id:'recon',assetClass:'Scanner',faction:'player',site:'Home'},
        {id:'home-hub',assetClass:'AnsibleHub',faction:'player',site:'Home'},
        homeInterceptor,
        ...(second ? [{id:'courier',assetClass:'Scout',faction:'ai',site:'Glass'} as const] : []),
      ] },
    evaluateTerminal({events}) {
      for (const event of events) {
        if (event.kind !== 'delivery' || event.carrier.faction !== 'player' || event.endpoint !== 'Home') continue;
        if (event.samples.some((sample) => sample.site === (second ? 'Glass' : 'Fork'))) return {kind:'survey-complete'};
      }
      return null;
    },
  };
  return {
    ...base, baselineSeed:0, variantIds:[id],
    publicRules: { ...base.publicRules, ...geography, ...stances, edges, sites:[...new Set(edges.flat())], lastTick, openEnded:true,
      ...(second && standalone && {chartedSites:{Fork:0}}), hubRangeHops:0, jobs:{}, templates:[], buildOutputIds:{Interceptor:[],Scanner:[],AnsibleHub:[],Habitat:[]} },
    selectVariant: ({compatibleIds}) => compatibleIds.includes(id) ? variant : null,
    getVariant: (key) => key === id ? variant : null,
    applyTemplate: () => ({ok:false,issue:{code:'invalid-template',message:'No templates in this mission.',tick:null,slot:null,factId:null}}),
    pruneVariants: (ids,draft,ledger,replay,check) => ids.filter((key) => key === id && check(ledger,replay(variant,draft)).ok),
    findAlternative: () => null,
  };
}