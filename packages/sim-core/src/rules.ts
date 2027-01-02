import type { AssetClass, AssetStats, Signature } from './model.js';

export type HullId =
  | 'INTERCEPTOR' | 'SCOUT'
  | 'DESTROYER' | 'SCANNER'
  | 'CRUISER' | 'TENDER'
  | 'DREADNOUGHT' | 'CARRIER';
export type HullRole = 'COMBAT' | 'UTILITY';
export type BuildingDomain = 'IN_SPACE' | 'ON_WORLD';
export type BuildingType =
  | 'EXTRACTOR' | 'HABITAT' | 'SHIPYARD'
  | 'LAB' | 'ANSIBLE_HUB' | 'BASTION';
export type DevelopmentFactor =
  | 'SPACE_ATTACK' | 'PLANETARY_ATTACK' | 'DEFENSE_HP' | 'ARMOR'
  | 'SPEED' | 'RANGE' | 'SENSORS' | 'DECOHERENCE_ANCHOR';

export interface HullBaseline {
  readonly id: HullId;
  readonly size: Signature;
  readonly role: HullRole;
  readonly buildTicks: number;
  readonly rawMaterials: number;
  readonly people: number;
  readonly spaceAttack: number;
  readonly planetaryAttack: number;
  readonly hp: number;
  readonly armor: number;
  readonly cooldown: number;
  readonly initiative: number;
  readonly fuelRange: number;
  readonly scanEfficiencyBonus: 0 | 1;
  readonly specialTrait: string;
}

export interface ShipBlueprint {
  readonly id: string;
  readonly hullId: HullId;
  readonly mark: number;
  readonly factors: readonly DevelopmentFactor[];
  readonly stats: HullBaseline & {
    readonly buildTicksSpace: number;
    readonly peopleCost: number;
    readonly rawMatCost: number;
    readonly attack: number;
    readonly spaceAttack: number;
    readonly planetaryAttack: number;
    readonly defense: number;
    readonly signature: Signature;
  };
}

export const HULL_BASELINES: Readonly<Record<HullId, HullBaseline>> = {
  INTERCEPTOR: { id:'INTERCEPTOR', size:1, role:'COMBAT', buildTicks:1, rawMaterials:2, people:1,
    spaceAttack:2, planetaryAttack:0, hp:2, armor:0, cooldown:0, initiative:4, fuelRange:3, scanEfficiencyBonus:0,
    specialTrait:'Fast scout-killer; slips under Size 2+ ceilings' },
  SCOUT: { id:'SCOUT', size:1, role:'UTILITY', buildTicks:1, rawMaterials:1, people:1,
    spaceAttack:0, planetaryAttack:0, hp:1, armor:0, cooldown:0, initiative:4, fuelRange:4, scanEfficiencyBonus:0,
    specialTrait:'Cheapest wake-layer and deep recon hull' },
  DESTROYER: { id:'DESTROYER', size:2, role:'COMBAT', buildTicks:2, rawMaterials:5, people:2,
    spaceAttack:5, planetaryAttack:1, hp:6, armor:1, cooldown:0, initiative:3, fuelRange:2, scanEfficiencyBonus:0,
    specialTrait:'Border picket and hunter-killer' },
  SCANNER: { id:'SCANNER', size:2, role:'UTILITY', buildTicks:2, rawMaterials:4, people:2,
    spaceAttack:1, planetaryAttack:0, hp:4, armor:0, cooldown:0, initiative:3, fuelRange:3, scanEfficiencyBonus:1,
    specialTrait:'One dwell tick faster passive scan' },
  CRUISER: { id:'CRUISER', size:3, role:'COMBAT', buildTicks:3, rawMaterials:9, people:3,
    spaceAttack:10, planetaryAttack:4, hp:14, armor:2, cooldown:1, initiative:2, fuelRange:3, scanEfficiencyBonus:0,
    specialTrait:'Frontline brawler and planetary raider' },
  TENDER: { id:'TENDER', size:3, role:'UTILITY', buildTicks:3, rawMaterials:8, people:3,
    spaceAttack:3, planetaryAttack:0, hp:10, armor:1, cooldown:1, initiative:2, fuelRange:4, scanEfficiencyBonus:0,
    specialTrait:'Mobile refuel node for a fleet in the same system; consumed to found a colony or restore its Habitat' },
  DREADNOUGHT: { id:'DREADNOUGHT', size:4, role:'COMBAT', buildTicks:4, rawMaterials:15, people:4,
    spaceAttack:18, planetaryAttack:10, hp:28, armor:4, cooldown:2, initiative:1, fuelRange:3, scanEfficiencyBonus:0,
    specialTrait:'Heavy siege hull; cracks On-World bastions' },
  CARRIER: { id:'CARRIER', size:4, role:'UTILITY', buildTicks:4, rawMaterials:14, people:4,
    spaceAttack:6, planetaryAttack:0, hp:20, armor:2, cooldown:2, initiative:1, fuelRange:4, scanEfficiencyBonus:0,
    specialTrait:'Bays 3 Size 1-2 hulls; one-hop Ansible receiver' },
};

const legacyHullIds: Readonly<Record<string, HullId | undefined>> = {
  Interceptor:'INTERCEPTOR', Scout:'SCOUT', Scanner:'SCANNER', Destroyer:'DESTROYER', Dreadnought:'DREADNOUGHT',
};

export const hullIdOf = (assetClass: AssetClass | string): HullId | undefined =>
  legacyHullIds[assetClass] ?? (assetClass in HULL_BASELINES ? assetClass as HullId : undefined);

export const hullStats = (assetClass: AssetClass | string): AssetStats | undefined => {
  const hull = hullIdOf(assetClass);
  if (!hull) return undefined;
  const baseline = HULL_BASELINES[hull];
  return {
    signature:baseline.size, attack:baseline.spaceAttack, spaceAttack:baseline.spaceAttack,
    planetaryAttack:baseline.planetaryAttack, armor:baseline.armor, defense:baseline.hp,
    size:baseline.size, cooldown:baseline.cooldown, initiative:baseline.initiative,
    fuelRange:baseline.fuelRange, scanEfficiencyBonus:baseline.scanEfficiencyBonus,
    peopleCost:baseline.people, rawMaterialsCost:baseline.rawMaterials,
  };
};

export const passiveScanThresholds = (size: Signature, bonus = 0, onWorld = false): readonly Signature[] => {
  const base = (5 - size) as Signature;
  const required = Math.max(1, base + Number(onWorld) - bonus);
  return Array.from({ length:required }, (_, round) => Math.max(1, 5 - (round + 1) - bonus) as Signature);
};

export const speedPickCap = (size: Signature) => size === 4 ? 2 : 1;
export const markMaterialSurcharge = (size: Signature, mark: number) =>
  Math.max(0, mark - 1) * (size <= 2 ? 1 : 2);

export function validateLineage(factors: readonly DevelopmentFactor[], size: Signature): boolean {
  const counts = new Map<DevelopmentFactor, number>();
  for (let index = 0; index < factors.length; index++) {
    const factor = factors[index]!;
    if (index > 0 && factor === factors[index - 1]) return false;
    counts.set(factor, (counts.get(factor) ?? 0) + 1);
  }
  const anchor = factors.indexOf('DECOHERENCE_ANCHOR');
  if (anchor >= 0 && (anchor !== factors.length - 1
    || size !== 4
    || factors.length < 3
    || !factors.includes('PLANETARY_ATTACK')
    || !factors.includes('SENSORS'))) return false;
  return (counts.get('SPEED') ?? 0) <= speedPickCap(size)
    && (counts.get('SENSORS') ?? 0) <= 1;
}

export function makeShipBlueprint(hullId: HullId, factors: readonly DevelopmentFactor[], id = `${hullId}-mk${factors.length + 1}`): ShipBlueprint {
  const base = HULL_BASELINES[hullId];
  if (!validateLineage(factors, base.size)) throw new Error(`Invalid ${hullId} development lineage`);
  let cooldown = base.cooldown;
  let initiative = base.initiative;
  let speedPicks = 0;
  let sensors = base.scanEfficiencyBonus;
  for (const factor of factors) {
    if (factor === 'SPEED') {
      speedPicks++;
      initiative++;
      cooldown = cooldown === 0 ? -1 : cooldown - 1;
    } else if (factor === 'SENSORS') sensors = 1;
  }
  const mark = factors.length + 1;
  const rawMatCost = base.rawMaterials + markMaterialSurcharge(base.size, mark);
  const stats = {
    ...base,
    attack:base.spaceAttack + factors.filter(factor => factor === 'SPACE_ATTACK').length,
    signature:base.size,
    buildTicksSpace:base.buildTicks,
    rawMatCost,
    peopleCost:base.people,
    defense:base.hp + factors.filter(factor => factor === 'DEFENSE_HP').length,
    hp:base.hp + factors.filter(factor => factor === 'DEFENSE_HP').length,
    armor:base.armor + factors.filter(factor => factor === 'ARMOR').length,
    spaceAttack:base.spaceAttack + factors.filter(factor => factor === 'SPACE_ATTACK').length,
    planetaryAttack:base.planetaryAttack + factors.filter(factor => factor === 'PLANETARY_ATTACK').length,
    cooldown,
    initiative,
    fuelRange:base.fuelRange + factors.filter(factor => factor === 'RANGE').length,
    scanEfficiencyBonus:sensors as 0 | 1,
  };
  if (speedPicks > speedPickCap(base.size)) throw new Error(`Too many SPEED factors for ${hullId}`);
  return { id, hullId, mark, factors, stats };
}

export const BUILDING_TYPES = ['EXTRACTOR','HABITAT','SHIPYARD','LAB','ANSIBLE_HUB','BASTION'] as const;
export const isRefuelBuilding = (assetClass: AssetClass | string) =>
  assetClass === 'EXTRACTOR' || assetClass === 'Extractor';
export const yardBuildTicks = (size: Signature, domain: BuildingDomain) => size + Number(domain === 'ON_WORLD');
export const labResearchTicks = (size: Signature, domain: BuildingDomain) =>
  Math.max(1, size - Number(domain === 'IN_SPACE'));
