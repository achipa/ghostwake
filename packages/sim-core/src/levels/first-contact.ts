import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
import type { IndependentJobRule, YardJobRule } from '../model.js';
import { hullStats } from '../rules.js';
import { homeInterceptor } from './tutorial.js';

export function firstContact(base: HiddenStrikeLevel, startingInterceptor = true, intro = false): HiddenStrikeLevel {
  const classes = { ...base.publicRules.classes,
    Interceptor: { ...(base.publicRules.classes.Interceptor ?? hullStats('Interceptor'))!, attack: 2, defense: 1, armor: 1 },
    Shipyard: { ...(base.publicRules.classes.Shipyard ?? { signature:3,attack:0,armor:0,defense:4 }), defense: 2 },
    Dreadnought: { ...(base.publicRules.classes.Dreadnought ?? hullStats('Dreadnought'))!, attack: 10, defense: 10, armor: 10 },
  };
  const economy = { ...base.publicRules.economy, workforcePerTick: 4 };
  const Habitat: IndependentJobRule = { materials: 2, workforce: 1, duration: 2, independent: true, sites: ['Home'], startTicks: [1,3,6,8] };
  const Scanner: YardJobRule = { materials: 3, workforce: 1, duration: 2, yard: 'home-yard', startTicks: [1,3,6,8] };
  const configure = (variant: VariantPlan): VariantPlan => {
    const patrol = variant.setup.initialAssets.find((asset) => asset.faction === 'ai' && asset.assetClass === 'Interceptor');
    const initialAssets = variant.setup.initialAssets.filter((asset) =>
      (asset.faction !== 'ai' || asset.assetClass !== 'Interceptor') && !(intro && asset.faction === 'player' && asset.assetClass === 'Shipyard'));
    if (startingInterceptor) initialAssets.push(homeInterceptor);
    initialAssets.push({ id: patrol?.id ?? 'enemy-recon', faction: 'ai', assetClass: 'Scanner', site: patrol?.site ?? 'Reed' });
    return { ...variant, orders: variant.orders.filter((order) => order.kind === 'Build' ? order.assetClass !== 'Interceptor'
      : !(order.unitId === patrol?.id && order.kind === 'Stance')),
      setup: { ...variant.setup, initialAssets, explorationHome: 'Home', passiveScanning: true, persistentStances: true, automaticEngage: true, raidUsesSurveyIntel: true, dreadnoughtAssaultSite: 'Home', classes,
        jobs: intro ? { Dreadnought: variant.setup.jobs.Dreadnought! } : { ...variant.setup.jobs, Habitat, Scanner }, resources: { ...variant.setup.resources, player: economy } } };
  };
  return { ...base, publicRules: { ...base.publicRules, explorationHome: 'Home', passiveScanning: true, openEnded: true, persistentStances: true, automaticEngage: true, reportHomeArrival: true, classes, economy,
    jobs: intro ? {} : { ...base.publicRules.jobs, Habitat, Scanner }, buildOutputIds: { ...base.publicRules.buildOutputIds, Habitat: ['home-habitat'], Scanner: ['recon-2','recon-3'] } },
    selectVariant: (input) => { const variant = base.selectVariant(input); return variant && configure(variant); },
    getVariant: (id) => { const variant = base.getVariant(id); return variant && configure(variant); },
    pruneVariants: (ids, draft, ledger, replay, check) => base.pruneVariants(ids, draft, ledger,
      (variant, orders) => replay(configure(variant), orders), check),
  };
}