import type { PhysicalTerminal, VariantPlan } from '../../contracts.js';
import type {
  Asset, BuildTuple, Draft, EpochSetup, EpochTrace, Faction, Order, OrderTuple, ReplayDraft, ReplayFixtures,
  ScenarioFixture, Snapshot, StrikeSite, UnitTuple,
} from '../../model.js';

const isBuild = (tuple: OrderTuple): tuple is BuildTuple =>
  tuple[1] === 'Destroyer' || tuple[1] === 'AnsibleHub' || tuple[1] === 'Dreadnought';

function decodeOrder(tuple: OrderTuple, branch?: readonly [string, string]): Order {
  if (isBuild(tuple)) {
    const [tick, assetClass, outputId, source] = tuple;
    return {
      kind: 'Build', tick, assetClass, outputId,
      source: assetClass === 'AnsibleHub' ? { kind: 'independent', site: source } : { kind: 'yard', yardId: source },
    };
  }
  const [tick, unitId, kind, argument] = tuple;
  switch (kind) {
    case 'Move': {
      const site = argument === '$middle' ? branch?.[0] : argument === '$site' ? branch?.[1] : argument;
      if (site === undefined) throw new Error('Hidden Strike move requires a branch binding');
      return { kind, tick, unitId, site };
    }
    case 'Transmit': return { kind, tick, unitId, receiverId: argument };
    case 'Stance': return { kind, tick, unitId, stance: argument };
    case 'Wait': case 'Scan': case 'Raid': return { kind, tick, unitId };
    default: throw new Error(`Invalid Hidden Strike order: ${kind}`);
  }
}

export function expandReplay(
  scenario: ScenarioFixture, replays: ReplayFixtures, names: ReplayDraft, site: StrikeSite,
  recon?: 'short-recon' | 'unescorted',
): Draft {
  return names.flatMap((name) => {
    const orderSet = name === '$recon' ? recon : name;
    if (!orderSet) throw new Error('Hidden Strike replay requires a $recon binding');
    return replays.orders[orderSet].map((tuple) => decodeOrder(tuple, scenario.branches[site]));
  });
}

function assets(tuples: readonly UnitTuple[], faction: Faction): Asset[] {
  return tuples.map(([id, assetClass, site]) => ({ id, assetClass, site, faction }));
}

export function createVariants(scenario: ScenarioFixture): ReadonlyMap<string, VariantPlan> {
  const { setupTick, lastTick, edges, classes, jobs, resources } = scenario;
  const { hubRangeHops, scanMinimumByDwell, passiveScanning, movementCooldowns, minimumVolleyDamage,
    arrivalCombat, automaticEngage, persistentStances, raidUsesSurveyIntel } = scenario.conventions;
  const strikeBuilds = scenario.aiCommonBuilds.map((tuple) => decodeOrder(tuple));
  const strikeBuild = scenario.aiCommonBuilds.find((tuple) => tuple[1] === 'Dreadnought');
  if (!strikeBuild) throw new Error('Hidden Strike requires an authored Dreadnought build');
  const [strikeTick, strikeClass, strikeId, yardId] = strikeBuild;
  const launchTick = strikeTick + jobs[strikeClass].duration;

  function evaluateTerminal(trace: EpochTrace, settled: Snapshot): PhysicalTerminal | null {
    const strike = settled.assets.find((asset) => asset.id === strikeId && asset.faction === 'ai');
    if (strike?.site === 'earth' && !settled.assets.some((asset) =>
      asset.faction === 'player' && asset.assetClass === 'Destroyer' && asset.site === 'earth')) {
      const { id, faction, assetClass, name, site } = strike;
      return { kind: 'earth-lost', capture: { tick: settled.tick, attacker: {
        id, faction, assetClass, ...(name !== undefined && {name}),
      }, site } };
    }
    if (trace.events.some((event) => event.kind === 'kill' && event.tick === settled.tick && event.victim.faction === 'ai'
      && (event.victim.id === strikeId || (event.victim.id === yardId && settled.tick < launchTick)))) {
      return { kind: 'strike-stopped' };
    }
    return null;
  }

  return new Map(scenario.variants.map((variant) => {
    const setup: EpochSetup = {
      setupTick, lastTick, edges, classes, jobs, resources, hubRangeHops, scanMinimumByDwell,
      ...(passiveScanning !== undefined && {passiveScanning}),
      ...(movementCooldowns !== undefined && {movementCooldowns}),
      ...(minimumVolleyDamage !== undefined && {minimumVolleyDamage}),
      ...(arrivalCombat !== undefined && {arrivalCombat}),
      ...(automaticEngage !== undefined && {automaticEngage}),
      ...(persistentStances !== undefined && {persistentStances}),
      ...(raidUsesSurveyIntel !== undefined && {raidUsesSurveyIntel}),
      initialAssets: [
        ...assets(scenario.initial.player, 'player'), ...assets(scenario.initial.aiCommon, 'ai'),
        ...assets(variant.initial, 'ai'),
      ].sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    };
    const orders = [...strikeBuilds, ...variant.actions.map((tuple) => decodeOrder(tuple, scenario.branches[variant.site]))];
    return [variant.id, { id: variant.id, setup, orders, evaluateTerminal }];
  }));
}