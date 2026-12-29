import type { PlanTemplate, PlanningRules } from '../../client.js';
import type { CreateHiddenStrike } from '../../contracts.js';
import type { Draft, Order, OrderSetName, StrikeSite } from '../../model.js';
import { createAlternativeSearch, orderSlot } from './decisions.js';
import { createVariants, expandReplay } from './fixture.js';

const labels: Record<OrderSetName, string> = {
  opening: 'No recon', 'short-recon': 'Short recon', 'detour-recon': 'Detour recon', 'late-recon': 'Late recon',
  undefended: 'Clear deployment', 'hold-home': 'Hold Home', 'paired-home': 'Paired Home defense',
  'raid-12': 'Raid at tick 12', 'early-raid': 'Raid at tick 7', 'raid-decoy': 'Raid Reed with reserve',
  'raid-14': 'Raid at tick 14', 'build-one': 'Build defender', 'build-two': 'Build reserve',
};

export const createHiddenStrike: CreateHiddenStrike = (scenario, replays) => {
  const variants = createVariants(scenario);
  const variantIds = [...scenario.selector.orderedSeeds];
  const middleByVariant = new Map(scenario.variants.map(({ id, site }) => [id, scenario.branches[site][0]]));
  const strikeSites = Object.keys(scenario.branches) as StrikeSite[];
  const expand: ReturnType<CreateHiddenStrike>['expandReplayDraft'] = (names, site, recon) =>
    expandReplay(scenario, replays, names, site, recon);
  const reconChoices = scenario.decisionWindows.recon;
  const deploymentChoices = scenario.decisionWindows.deployment;
  const templateChoices = new Map<string, readonly OrderSetName[]>();
  for (const names of [...reconChoices, ...deploymentChoices]) {
    const id = names.at(-1);
    if (id) templateChoices.set(id, names);
  }
  const needsSite = (names: readonly OrderSetName[]) => names.some((name) => replays.orders[name].some(
    (tuple) => tuple[3] === '$site' || tuple[3] === '$middle',
  ));
  const templates: PlanTemplate[] = [];
  for (const [id, names] of templateChoices) {
    const requiresSite = needsSite(names);
    templates.push({ id, label: labels[names.at(-1)!], requiresSite, sites: requiresSite ? strikeSites : [] });
  }
  const sites = [...new Set(scenario.edges.flat())];
  const publicRules: PlanningRules = {
    setupTick: scenario.setupTick, lastTick: scenario.lastTick, sites, edges: scenario.edges,
    scanMinimumByDwell: scenario.conventions.scanMinimumByDwell,
    ...(scenario.conventions.passiveScanning !== undefined && {passiveScanning:scenario.conventions.passiveScanning}),
    ...(scenario.conventions.movementCooldowns !== undefined && {movementCooldowns:scenario.conventions.movementCooldowns}),
    ...(scenario.conventions.minimumVolleyDamage !== undefined && {minimumVolleyDamage:scenario.conventions.minimumVolleyDamage}),
    hubRangeHops: scenario.conventions.hubRangeHops, classes: scenario.classes, economy: scenario.resources.player,
    jobs: { Interceptor: scenario.jobs.Interceptor, AnsibleHub: scenario.jobs.AnsibleHub },
    buildOutputIds: {
      Interceptor: scenario.decisionWindows.production.interceptorIds,
      AnsibleHub: [scenario.decisionWindows.production.hubId],
      Habitat: [],
      Scanner: [],
    },
    templates,
  };
  const slotsFor = (choices: readonly (readonly OrderSetName[])[]) =>
    new Set(choices.flatMap((names) => expand(names, strikeSites[0]!).map(orderSlot)));
  const reconSlots = slotsFor(reconChoices);
  const deploymentSlots = slotsFor(deploymentChoices);
  const defaultBuilds = expand(['build-one', 'build-two'], strikeSites[0]!).filter((order) => order.kind === 'Build');

  return {
    publicRules, baselineSeed: scenario.selector.baselineAttemptInput, variantIds,
    getVariant: (id) => variants.get(id) ?? null,
    expandReplayDraft: expand,
    selectVariant({ seed, compatibleIds, priorAiFacts }) {
      if (variantIds.length === 0) return null;
      const threatened = new Set(priorAiFacts.flatMap((fact) => fact.kind === 'kill' &&
        [fact.killer, fact.victim].some((asset) => asset.faction === 'player' && asset.assetClass === 'Interceptor')
        ? [fact.site] : []));
      const first = ((seed % variantIds.length) + variantIds.length) % variantIds.length;
      let fallback = null;
      for (let offset = 0; offset < variantIds.length; offset++) {
        const id = variantIds[(first + offset) % variantIds.length]!;
        const variant = variants.get(id);
        if (!variant || !compatibleIds.includes(id)) continue;
        if (!threatened.has(middleByVariant.get(id)!)) return variant;
        fallback ??= variant;
      }
      return fallback;
    },
    applyTemplate(_view, draft, selection) {
      const template = templates.find(({ id }) => id === selection.id);
      const names = templateChoices.get(selection.id);
      const site = strikeSites.find((candidate) => candidate === selection.site);
      if (!template || !names || (template.requiresSite ? !site : selection.site !== null)) {
        return { ok: false, issue: {
          code: 'invalid-template', message: 'Choose an authored plan and a valid site for it.',
          tick: null, slot: null, factId: null,
        } };
      }
      const orders = expand(names, site ?? strikeSites[0]!);
      const replaces = reconChoices.some((choice) => choice === names) ? reconSlots : deploymentSlots;
      const result: Order[] = draft.filter((order) => !replaces.has(orderSlot(order)));
      for (const build of defaultBuilds) {
        if (orders.some((order) => order.kind !== 'Build' && order.unitId === build.outputId)
          && !result.some((order) => orderSlot(order) === orderSlot(build))) result.push(build);
      }
      return { ok: true, draft: [...result, ...orders] };
    },
    pruneVariants: (ids, acceptedDraft, ledger, replay, check) => ids.filter((id) => {
      const variant = variants.get(id);
      return variant !== undefined && check(ledger, replay(variant, acceptedDraft)).ok;
    }),
    findAlternative: createAlternativeSearch(scenario, replays, strikeSites, expand),
  };
};