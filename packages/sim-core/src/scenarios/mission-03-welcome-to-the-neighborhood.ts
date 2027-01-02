import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
import type { Asset, EconomyRules, SiteId } from '../model.js';
import { hullStats } from '../rules.js';
import { mission1ScannerName, mission1ScoutName } from '../levels/wormhole-mission.js';
import { EARTH_NEIGHBORHOOD_CHART, EXOPLANET_MESH_10, EXOPLANET_SITES, monsterSpawns } from './exoplanet-mesh-10.js';
import { MONSTER_IDS } from './mission-02-we-are-not-alone.js';

const economy: EconomyRules = { initialMaterials: 12, incomeByTick: {}, workforcePerTick: 0 };
const zeroEconomy: EconomyRules = { initialMaterials: 0, incomeByTick: {}, workforcePerTick: 0 };
export const EXTRACTOR_COST = 6;
export const MISSION_03_ID = 'welcome-to-the-neighborhood';
const extractorIds = ['extractor-1', 'extractor-2'] as const;

const isHabitat = (asset: Asset) => asset.assetClass === 'Habitat' || asset.assetClass === 'HABITAT';
const isExtractor = (asset: Asset) => asset.assetClass === 'EXTRACTOR';
const operationalSites = (assets: readonly Asset[]) => {
  const sites = new Set<SiteId>();
  for (const habitat of assets.filter((asset) => asset.faction === 'player' && isHabitat(asset))) {
    if (assets.some((asset) => asset.faction === 'player' && asset.site === habitat.site && isExtractor(asset))) {
      sites.add(habitat.site);
    }
  }
  return sites;
};

export function mission03Variant(seed: number): VariantPlan {
  const spawns = monsterSpawns(seed);
  const classes = {
    SCOUT: hullStats('SCOUT')!, SCANNER: hullStats('SCANNER')!, CRUISER: hullStats('CRUISER')!,
    DESTROYER: hullStats('DESTROYER')!, TENDER: hullStats('TENDER')!,
    ANSIBLE_HUB: { signature: 3 as const, attack: 0, armor: 0, defense: 3, receptionRadius: 0, domain: 'ON_WORLD' as const },
    HABITAT: { signature: 3 as const, attack: 0, armor: 0, defense: 5, domain: 'ON_WORLD' as const },
    EXTRACTOR: { signature: 3 as const, attack: 0, armor: 0, defense: 5, domain: 'ON_WORLD' as const },
  };
  const setup = {
    setupTick: 0, lastTick: 25, edges: EXOPLANET_MESH_10, classes, explorationEarth: EARTH_NEIGHBORHOOD_CHART.explorationEarth,
    jobs: {
      EXTRACTOR: {
        independent: true, sites: EXOPLANET_SITES.filter((site) => site !== 'earth'),
        requiresAsset: { assetClass: 'HABITAT', domain: 'ON_WORLD' },
        materials: EXTRACTOR_COST, workforce: 3, duration: 3,
        startTicks: Array.from({ length: 25 }, (_, index) => index + 1),
      },
    },
    resources: { player: economy, ai: zeroEconomy, monsters: zeroEconomy },
    hubRangeHops: 0, scanMinimumByDwell: { standard: [4, 3, 2, 1] as const, Scanner: [3, 2, 1] as const },
    passiveScanning: true, movementCooldowns: true, minimumVolleyDamage: true,
    arrivalCombat: true, automaticEngage: true, persistentCombatDamage: true, convergenceTick: 20,
    initialAssets: [
      { id: 'earth-hub', assetClass: 'ANSIBLE_HUB', faction: 'player', site: 'earth', domain: 'ON_WORLD', mark: 1 },
      { id: 'scout-1', name: mission1ScoutName, assetClass: 'SCOUT', faction: 'player', site: 'earth' },
      { id: 'scanner-1', name: mission1ScannerName, assetClass: 'SCANNER', faction: 'player', site: 'earth' },
      { id: 'tender-1', name: 'ESS Rhein', assetClass: 'TENDER', faction: 'player', site: 'earth', workforce: 3 },
      { id: 'tender-2', name: 'ESS Yellowstone', assetClass: 'TENDER', faction: 'player', site: 'earth', workforce: 3 },
      { id: 'cruiser-1', name: 'ESS Bahia', assetClass: 'CRUISER', faction: 'player', site: 'earth' },
      { id: 'destroyer-1', name: 'ESS Grom', assetClass: 'DESTROYER', faction: 'player', site: 'earth' },
      ...spawns.map((site, index) => ({
        id: MONSTER_IDS[index]!, assetClass: 'CRUISER' as const, faction: 'monsters' as const, site,
      })),
    ] as Asset[],
  } satisfies VariantPlan['setup'];
  const evaluateTerminal: VariantPlan['evaluateTerminal'] = (trace, settled) => {
    const kills = trace.events.filter((event) => event.kind === 'kill');
    if (!settled.assets.some((asset) => asset.id === 'earth-hub')) {
      return { kind: 'mission-failed', cause: 'Earth was destroyed.' };
    }
    const tender = kills.find((event) => event.victim.faction === 'player' && event.victim.assetClass === 'TENDER');
    if (tender) return { kind: 'mission-failed', cause: `${tender.victim.name ?? tender.victim.id} was destroyed before deployment.` };
    const colony = kills.find((event) => event.victim.faction === 'player'
      && (event.victim.assetClass === 'HABITAT' || event.victim.assetClass === 'EXTRACTOR'));
    if (colony) return { kind: 'mission-failed', cause: `A deployed colony ${colony.victim.assetClass} was destroyed.` };
    const colonies = operationalSites(settled.assets);
    const monsters = settled.assets.filter((asset) => asset.faction === 'monsters').length;
    if (colonies.size === 2 && (settled.tick === setup.lastTick || monsters === 0)) {
      return { kind: 'mission-complete', cause: 'Two colonies are operational and Earth is intact.' };
    }
    if (settled.tick === setup.lastTick) {
      return { kind: 'mission-failed', cause: `Time expired with ${colonies.size} / 2 operational colonies.` };
    }
    return null;
  };
  return { id: MISSION_03_ID, setup, orders: [], evaluateTerminal };
}

export function welcomeToTheNeighborhood(): HiddenStrikeLevel {
  let variant = mission03Variant(0);
  let selectedInputSeed = 0;
  const spawnKey = (candidate: VariantPlan) => candidate.setup.initialAssets
    .filter((asset) => asset.faction === 'monsters').map((asset) => `${asset.id}:${asset.site}`).join('|');
  const select = (seed: number) => {
    if (seed === selectedInputSeed) return variant;
    const previous = spawnKey(variant);
    let candidateSeed = seed;
    let candidate = mission03Variant(candidateSeed);
    while (spawnKey(candidate) === previous) candidate = mission03Variant(++candidateSeed);
    selectedInputSeed = seed;
    variant = candidate;
    return variant;
  };
  return {
    missionId: MISSION_03_ID, baselineSeed: 0, variantIds: [MISSION_03_ID],
    publicRules: {
      ...EARTH_NEIGHBORHOOD_CHART,
      setupTick: 0, lastTick: 25, sites: EXOPLANET_SITES, edges: EXOPLANET_MESH_10,
      classes: variant.setup.classes, jobs: variant.setup.jobs, economy, hubRangeHops: 0,
      scanMinimumByDwell: variant.setup.scanMinimumByDwell, passiveScanning: true,
      movementCooldowns: true, minimumVolleyDamage: true, arrivalCombat: true, automaticEngage: true,
      persistentCombatDamage: true,
      convergenceTick: 20, templates: [],
      buildOutputIds: {
        Interceptor: [], Scanner: [], Destroyer: [], AnsibleHub: [], Habitat: [], EXTRACTOR: extractorIds,
      },
    },
    selectVariant: ({ seed, compatibleIds }) => compatibleIds.includes(MISSION_03_ID) ? select(seed) : null,
    getVariant: (id) => id === MISSION_03_ID ? variant : null,
    expandReplayDraft: () => { throw new Error('Welcome to the Neighborhood has no authored templates.'); },
    applyTemplate: () => ({ ok: false, issue: {
      code: 'invalid-template', message: 'No templates in this mission.', tick: null, slot: null, factId: null,
    } }),
    pruneVariants: (ids, draft, ledger, replay, check) =>
      ids.includes(MISSION_03_ID) && check(ledger, replay(variant, draft)).ok ? [MISSION_03_ID] : [],
  };
}
