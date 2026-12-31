import type { PlanTemplate, PlanningRules } from '../../client.js';
import type { CreateHiddenStrike } from '../../contracts.js';
import type { Draft, Order, OrderSetName, StrikeSite } from '../../model.js';
import { createAlternativeSearch, orderSlot } from './decisions.js';
import { createVariants, expandReplay } from './fixture.js';

const labels: Record<OrderSetName, string> = {
  opening: 'No recon', 'short-recon': 'Survey and upload', unescorted: 'Unescorted survey',
  undefended: 'Leave Earth undefended', escort: 'Escort the survey', 'hold-earth': 'Escort and hold Earth',
  raid: 'Escort, then raid', 'early-raid': 'Raid before upload', 'build-one': 'Build Destroyer',
};

export const createHiddenStrike: CreateHiddenStrike = (scenario, replays) => {
  const variants = createVariants(scenario);
  const variantIds = [...scenario.selector.orderedSeeds];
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
    arrivalCombat: scenario.conventions.arrivalCombat ?? false,
    automaticEngage: scenario.conventions.automaticEngage ?? false,
    persistentStances: scenario.conventions.persistentStances ?? false,
    jobs: { Destroyer: scenario.jobs.Destroyer, AnsibleHub: scenario.jobs.AnsibleHub },
    buildOutputIds: {
      Destroyer: scenario.decisionWindows.production.destroyerIds,
      Interceptor: [],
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

  return {
    publicRules, baselineSeed: scenario.selector.baselineAttemptInput, variantIds,
    getVariant: (id) => variants.get(id) ?? null,
    expandReplayDraft: expand,
    selectVariant({ seed, compatibleIds }) {
      if (variantIds.length === 0) return null;
      const first = ((seed % variantIds.length) + variantIds.length) % variantIds.length;
      for (let offset = 0; offset < variantIds.length; offset++) {
        const id = variantIds[(first + offset) % variantIds.length]!;
        const variant = variants.get(id);
        if (!variant || !compatibleIds.includes(id)) continue;
        return variant;
      }
      return null;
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
      return { ok: true, draft: [...result, ...orders] };
    },
    pruneVariants: (ids, acceptedDraft, ledger, replay, check) => ids.filter((id) => {
      const variant = variants.get(id);
      return variant !== undefined && check(ledger, replay(variant, acceptedDraft)).ok;
    }),
    findAlternative: createAlternativeSearch(scenario, replays, strikeSites, expand),
  };
};