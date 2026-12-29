import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
export function tutorialLevel(base: HiddenStrikeLevel): HiddenStrikeLevel {
  const id = 'training';
  const { edges } = base.publicRules;
  const source = base.getVariant(base.variantIds[0]!)!.setup;
  const geography = {explorationHome:'Home',routeChartOnTransmit:true,passiveScanning:true};
  const stances = {persistentStances:true,automaticEngage:true};
  const lastTick = 6;
  const variant: VariantPlan = {
    id, orders: [],
    setup: { ...source, ...geography, ...stances, lastTick, edges, jobs:{}, hubRangeHops:0,
      initialAssets: source.initialAssets.filter((asset) => asset.faction === 'player' && asset.assetClass !== 'Shipyard'),
    },
    evaluateTerminal({events}) {
      for (const event of events) {
        if (event.kind !== 'delivery' || event.carrier.faction !== 'player' || event.endpoint !== 'Home') continue;
        if (event.samples.some((sample) => sample.site === 'Fork')) return {kind:'survey-complete'};
      }
      return null;
    },
  };
  return {
    ...base, baselineSeed:0, variantIds:[id],
    publicRules: { ...base.publicRules, ...geography, ...stances, edges, sites:[...new Set(edges.flat())], lastTick, openEnded:true,
      hubRangeHops:0, jobs:{}, templates:[], buildOutputIds:{Interceptor:[],Destroyer:[],Scanner:[],AnsibleHub:[],Habitat:[]} },
    selectVariant: ({compatibleIds}) => compatibleIds.includes(id) ? variant : null,
    getVariant: (key) => key === id ? variant : null,
    applyTemplate: () => ({ok:false,issue:{code:'invalid-template',message:'No templates in this mission.',tick:null,slot:null,factId:null}}),
    pruneVariants: (ids,draft,ledger,replay,check) => ids.filter((key) => key === id && check(ledger,replay(variant,draft)).ok),
    findAlternative: () => null,
  };
}