import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
import type { Asset, EconomyRules, EpochTrace, Snapshot } from '../model.js';
import { hullStats } from '../rules.js';
import { mission1ScannerName, mission1ScoutName } from '../levels/wormhole-mission.js';
import { EARTH_NEIGHBORHOOD_CHART, EXOPLANET_MESH_10, EXOPLANET_SITES, monsterSpawns } from './exoplanet-mesh-10.js';

const economy: EconomyRules = { initialMaterials: 0, incomeByTick: {}, workforcePerTick: 0 };
export const MISSION_02_ID = 'we-are-not-alone';
export const MONSTER_IDS = ['monster-1', 'monster-2', 'monster-3'] as const;

export const transmittedMonsters = (trace: EpochTrace): ReadonlySet<string> => new Set(trace.events.flatMap((event) =>
  event.kind === 'delivery' && event.endpoint === 'earth' && event.receiver.site === 'earth'
    && (event.receiver.assetClass === 'ANSIBLE_HUB' || event.receiver.assetClass === 'AnsibleHub')
    ? event.samples.flatMap((sample) => sample.detected.map((asset) => asset.id)
      .filter((id) => MONSTER_IDS.includes(id as typeof MONSTER_IDS[number])))
    : []));

export function mission02Variant(seed: number): VariantPlan {
  const spawns = monsterSpawns(seed);
  const classes = {
    SCOUT: hullStats('SCOUT')!, SCANNER: hullStats('SCANNER')!, CRUISER: hullStats('CRUISER')!,
    ANSIBLE_HUB: { signature: 3 as const, attack: 0, armor: 0, defense: 3, receptionRadius: 0, domain: 'ON_WORLD' as const },
  };
  const assets: Asset[] = [
    { id: 'earth-hub', assetClass: 'ANSIBLE_HUB', faction: 'player', site: 'earth', domain: 'ON_WORLD', mark: 1 },
    { id: 'scout-1', name: mission1ScoutName, assetClass: 'SCOUT', faction: 'player', site: 'earth' },
    { id: 'scanner-1', name: mission1ScannerName, assetClass: 'SCANNER', faction: 'player', site: 'earth' },
    ...spawns.map((site, index) => ({
      id: MONSTER_IDS[index]!, assetClass: 'CRUISER' as const, faction: 'monsters' as const, site,
    })),
  ];
  const setup = {
    setupTick: 0, lastTick: 25, edges: EXOPLANET_MESH_10, classes, explorationEarth: EARTH_NEIGHBORHOOD_CHART.explorationEarth,
    jobs: {}, resources: { player: economy, ai: economy, monsters: economy },
    hubRangeHops: 0, scanMinimumByDwell: { standard: [4, 3, 2, 1] as const, Scanner: [3, 2, 1] as const },
    passiveScanning: true, movementCooldowns: true, minimumVolleyDamage: true,
    arrivalCombat: true, automaticEngage: true, persistentCombatDamage: true, convergenceTick: 20,
    initialAssets: assets,
  } satisfies VariantPlan['setup'];
  const evaluateTerminal: VariantPlan['evaluateTerminal'] = (trace, settled) => {
    const earthIntact = settled.assets.some((asset) => asset.id === 'earth-hub' && asset.faction === 'player');
    if (!earthIntact) return { kind: 'mission-failed', cause: 'Earth was destroyed by the monsters.' };
    const transmitted = transmittedMonsters(trace);
    if (transmitted.size === 3) return { kind: 'mission-complete', cause: 'All 3 monsters were scanned and transmitted.' };
    if (settled.tick === setup.lastTick) {
      return { kind: 'mission-failed', cause: `Time expired with ${transmitted.size} / 3 distinct monsters transmitted.` };
    }
    return null;
  };
  return { id: MISSION_02_ID, setup, orders: [], evaluateTerminal };
}

export function weAreNotAlone(): HiddenStrikeLevel {
  let variant = mission02Variant(0);
  let selectedInputSeed = 0;
  const spawnKey = (candidate: VariantPlan) => candidate.setup.initialAssets
    .filter((asset) => asset.faction === 'monsters').map((asset) => `${asset.id}:${asset.site}`).join('|');
  const select = (seed: number) => {
    if (seed === selectedInputSeed) return variant;
    const previous = spawnKey(variant);
    let candidateSeed = seed;
    let candidate = mission02Variant(candidateSeed);
    while (spawnKey(candidate) === previous) candidate = mission02Variant(++candidateSeed);
    selectedInputSeed = seed;
    variant = candidate;
    return variant;
  };
  return {
    missionId: MISSION_02_ID, baselineSeed: 0, variantIds: [MISSION_02_ID],
    publicRules: {
      ...EARTH_NEIGHBORHOOD_CHART,
      setupTick: 0, lastTick: 25, sites: EXOPLANET_SITES, edges: EXOPLANET_MESH_10,
      classes: variant.setup.classes, jobs: {}, economy, hubRangeHops: 0,
      scanMinimumByDwell: variant.setup.scanMinimumByDwell, passiveScanning: true,
      movementCooldowns: true, minimumVolleyDamage: true, arrivalCombat: true, automaticEngage: true,
      persistentCombatDamage: true,
      convergenceTick: 20, templates: [],
      buildOutputIds: { Interceptor: [], Scanner: [], Destroyer: [], AnsibleHub: [], Habitat: [] },
    },
    selectVariant: ({ seed, compatibleIds }) => compatibleIds.includes(MISSION_02_ID) ? select(seed) : null,
    getVariant: (id) => id === MISSION_02_ID ? variant : null,
    expandReplayDraft: () => { throw new Error('We Are Not Alone has no authored templates.'); },
    applyTemplate: () => ({ ok: false, issue: {
      code: 'invalid-template', message: 'No templates in this mission.', tick: null, slot: null, factId: null,
    } }),
    pruneVariants: (ids, draft, ledger, replay, check) =>
      ids.includes(MISSION_02_ID) && check(ledger, replay(variant, draft)).ok ? [MISSION_02_ID] : [],
  };
}
