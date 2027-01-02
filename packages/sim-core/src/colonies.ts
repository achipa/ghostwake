import type { Asset, AssetStats, EntityId, Faction, Signature, SiteId } from './model.js';
import {
  BUILDING_TYPES, hullIdOf, labResearchTicks, makeShipBlueprint, validateLineage, yardBuildTicks, HULL_BASELINES,
  type BuildingDomain, type BuildingType, type DevelopmentFactor, type ShipBlueprint,
} from './rules.js';

type Mark = 1 | 2 | 3 | 4;
type BuildCost = readonly [workforce: number, materials: number, ticks: number];

const costs: Readonly<Record<BuildingType, readonly [BuildCost | null, BuildCost, BuildCost, BuildCost]>> = {
  HABITAT: [null, [2, 4, 2], [3, 8, 2], [4, 14, 3]],
  EXTRACTOR: [[1, 0, 1], [1, 4, 2], [2, 8, 2], [2, 14, 3]],
  SHIPYARD: [[2, 6, 2], [2, 10, 2], [3, 16, 3], [4, 24, 3]],
  LAB: [[2, 6, 2], [2, 10, 2], [3, 16, 3], [3, 22, 3]],
  ANSIBLE_HUB: [[1, 8, 2], [2, 18, 3], [2, 32, 3], [3, 50, 4]],
  BASTION: [[1, 10, 2], [2, 18, 2], [2, 28, 3], [3, 40, 3]],
};
const habitats = [[1, 5], [2, 10], [3, 16], [4, 24]] as const;
const extractors = [[2, 10], [4, 20], [6, 35], [9, 50], [12, 70]] as const;
const bastions = [[4, 12, 1], [8, 20, 2], [13, 30, 3], [19, 42, 4], [26, 56, 5]] as const;

export function colonyBuildingCost(type: BuildingType, domain: BuildingDomain, mk: Mark): BuildCost | null {
  const cost = costs[type][mk - 1];
  if (!cost || (type === 'SHIPYARD' && domain === 'ON_WORLD' && mk === 4)) return null;
  const [workforce, materials, ticks] = cost;
  return [workforce, materials, ticks + Number(domain === 'ON_WORLD' && !(type === 'EXTRACTOR' && mk === 1))];
}

export function colonyBuildingStats(type: BuildingType, domain: BuildingDomain, mk: Mark) {
  const onWorld = Number(domain === 'ON_WORLD');
  const [attack, hp, armor] = type === 'BASTION'
    ? bastions[mk - 1 + onWorld]!
    : [0, 6 + mk * 4, Math.floor(mk / 2)];
  return {
    attack, defense: Math.ceil(hp * (onWorld ? 1.5 : 1)), armor: armor + onWorld,
    signature: mk === 1 ? 2 : mk === 2 ? 3 : 4,
    scanDwellPenalty: onWorld, receptionRadius: 0, domain,
  } as const;
}

export const maxColonyBlueprintMark = (labMk: Mark, domain: BuildingDomain, hullSize: Signature) =>
  labMk + Number(domain === 'IN_SPACE') - hullSize + 2;

type BuildingTask = { readonly ticksRemaining: number } & (
  | { readonly kind: 'UPGRADE'; readonly targetMk: Mark }
  | { readonly kind: 'BUILD_STRUCTURE'; readonly targetType: BuildingType }
  | { readonly kind: 'BUILD_SHIP'; readonly blueprint: ShipBlueprint }
  | { readonly kind: 'RESEARCH'; readonly blueprint: ShipBlueprint; readonly lockedWorkforce: number }
);

export interface ColonyBuilding {
  readonly type: BuildingType;
  readonly mk: Mark;
  readonly hp: number;
  readonly maxHp: number;
  readonly activeTask: BuildingTask | null;
}

export const isColonyBuildingOperational = (building: ColonyBuilding) => building.activeTask?.kind !== 'UPGRADE';

export interface Colony {
  readonly systemId: SiteId;
  readonly faction: Faction;
  readonly domain: BuildingDomain;
  readonly materials: number;
  readonly workforce: number;
  readonly buildings: Readonly<Partial<Record<BuildingType, ColonyBuilding>>>;
}

export interface ColonySystem {
  readonly id: SiteId;
  readonly spaceOnly?: boolean;
  readonly colony: Colony | null;
}

export interface ColonyState {
  readonly systems: readonly ColonySystem[];
  readonly blueprints: Readonly<Partial<Record<Faction, readonly ShipBlueprint[]>>>;
}

export type ColonyOrder = { readonly systemId: SiteId; readonly faction: Faction } & (
  | { readonly kind: 'FOUND_COLONY_SPACE' | 'FOUND_COLONY_WORLD' | 'RESTORE_HABITAT'; readonly tenderId: EntityId }
  | { readonly kind: 'BUILD_STRUCTURE' | 'UPGRADE_STRUCTURE'; readonly buildingType: BuildingType }
  | { readonly kind: 'BUILD_SHIP'; readonly blueprintId: string }
  | { readonly kind: 'RESEARCH'; readonly blueprintId: string; readonly factor: DevelopmentFactor }
);

interface Occupant {
  readonly asset: Asset;
  readonly stats: Pick<AssetStats, 'attack' | 'spaceAttack' | 'planetaryAttack'>;
}

function newBuilding(type: BuildingType, domain: BuildingDomain, mk: Mark): ColonyBuilding {
  const hp = colonyBuildingStats(type, domain, mk).defense;
  return { type, mk, hp, maxHp: hp, activeTask: null };
}

export function damageColonyBuilding(system: ColonySystem, type: BuildingType, damage: number): ColonySystem {
  if (!Number.isSafeInteger(damage) || damage < 0) throw new RangeError('Invalid colony building damage');
  const colony = system.colony;
  const building = colony?.buildings[type];
  if (!colony || !building || damage === 0) return system;
  const buildings = { ...colony.buildings };
  if (damage < building.hp) buildings[type] = { ...building, hp: building.hp - damage };
  else delete buildings[type];
  return { ...system, colony: Object.keys(buildings).length ? { ...colony, buildings } : null };
}

function grow(stock: number, [rate, cap]: readonly [number, number]) {
  return stock + Math.max(0, Math.min(rate, cap - stock));
}

export function advanceColonyTick(
  state: ColonyState,
  orders: readonly ColonyOrder[],
  occupants: readonly Occupant[],
  researchMaterials: Readonly<Record<Signature, number>>,
) {
  const systems = new Map(state.systems.map(system => [system.id, system]));
  const blueprints = { ...state.blueprints };
  const consumedTenders = new Set<EntityId>();
  const deployments = new Map<SiteId, Extract<ColonyOrder, { tenderId: EntityId }>>();
  const builtShips: { systemId: SiteId; faction: Faction; blueprint: ShipBlueprint }[] = [];
  const issues: { order: ColonyOrder; reason: string }[] = [];
  if (systems.size !== state.systems.length) throw new RangeError('Duplicate colony system');
  for (const { colony } of systems.values()) {
    if (colony && [colony.materials, colony.workforce].some(stock => !Number.isSafeInteger(stock) || stock < 0)) {
      throw new RangeError(`Invalid colony stockpile at ${colony.systemId}`);
    }
  }

  function start(order: ColonyOrder): string | undefined {
    const system = systems.get(order.systemId);
    if (!system) return 'Unknown system';
    const { colony } = system;
    if ('tenderId' in order) {
      const { faction, tenderId } = order;
      if (consumedTenders.has(tenderId) || deployments.has(system.id)
        || !occupants.some(({ asset }) => asset.id === tenderId && asset.faction === faction
          && asset.site === system.id && hullIdOf(asset.assetClass) === 'TENDER')) return 'No available Tender';
      if (order.kind === 'RESTORE_HABITAT') {
        if (!colony || colony.faction !== faction || colony.buildings.HABITAT) return 'No friendly Habitat to restore';
      } else if (colony || (system.spaceOnly && order.kind === 'FOUND_COLONY_WORLD')) return 'Invalid founding site';
      if (occupants.some(({ asset, stats }) => asset.site === system.id && asset.faction !== faction
        && ((stats.spaceAttack ?? stats.attack) > 0 || (stats.planetaryAttack ?? 0) > 0))) return 'System is enemy-contested';
      deployments.set(system.id, order);
      consumedTenders.add(tenderId);
      return;
    }

    if (!colony || colony.faction !== order.faction) return 'No friendly colony';
    const { domain, faction } = colony;
    let producer: BuildingType;
    let task: BuildingTask;
    let cost: BuildCost;
    if ('buildingType' in order) {
      const type = order.buildingType;
      const existing = colony.buildings[type];
      const upgrade = order.kind === 'UPGRADE_STRUCTURE';
      if (upgrade ? !existing || existing.mk === 4 : !!existing) return 'Invalid structure or mark';
      const mk = upgrade && existing ? ([2, 3, 4] as const)[existing.mk - 1]! : 1;
      const terms = colonyBuildingCost(type, domain, mk);
      if (!terms) return 'Structure or mark unavailable in this domain';
      cost = terms;
      producer = upgrade ? type : 'HABITAT';
      task = upgrade ? { kind: 'UPGRADE', targetMk: mk, ticksRemaining: cost[2] }
        : { kind: 'BUILD_STRUCTURE', targetType: type, ticksRemaining: cost[2] };
    } else if (order.kind === 'BUILD_SHIP') {
      const blueprint = blueprints[faction]?.find(known => known.id === order.blueprintId);
      const yard = colony.buildings.SHIPYARD;
      if (!blueprint || !yard || blueprint.stats.size > yard.mk
        || (domain === 'ON_WORLD' && blueprint.stats.size === 4)) return 'Blueprint or hull class unavailable at Shipyard';
      producer = 'SHIPYARD';
      cost = [blueprint.stats.peopleCost, blueprint.stats.rawMatCost, yardBuildTicks(blueprint.stats.size, domain)];
      task = { kind: 'BUILD_SHIP', blueprint, ticksRemaining: cost[2] };
    } else {
      const known = blueprints[faction] ?? [];
      const previous = known.find(blueprint => blueprint.id === order.blueprintId);
      const lab = colony.buildings.LAB;
      if (!previous || !lab || previous.mark + 1 > maxColonyBlueprintMark(lab.mk, domain, previous.stats.size)) {
        return 'Blueprint exceeds Lab capacity or prerequisite is missing';
      }
      const factors = [...previous.factors, order.factor];
      if (!validateLineage(factors, previous.stats.size)) return 'Invalid development lineage';
      const blueprint = makeShipBlueprint(previous.hullId, factors);
      if (known.some(item => item.hullId === blueprint.hullId && item.mark >= blueprint.mark)
        || [...systems.values()].some(({ colony: other }) => {
          const active = other?.buildings.LAB?.activeTask;
          return other?.faction === faction && active?.kind === 'RESEARCH' && active.blueprint.hullId === blueprint.hullId;
        })) return 'Lineage already researched or in progress';
      const materials = researchMaterials[previous.stats.size];
      if (!Number.isSafeInteger(materials) || materials < 0) throw new RangeError('Invalid blueprint material cost');
      producer = 'LAB';
      cost = [previous.stats.peopleCost, materials, labResearchTicks(previous.stats.size, domain)];
      task = { kind: 'RESEARCH', blueprint, lockedWorkforce: cost[0], ticksRemaining: cost[2] };
    }
    const building = colony.buildings[producer];
    if (!building || building.activeTask) return 'Producer missing or busy';
    const [workforce, materials] = cost;
    if (colony.workforce < workforce || colony.materials < materials) return 'Insufficient local resources';
    systems.set(system.id, { ...system, colony: {
      ...colony, workforce: colony.workforce - workforce, materials: colony.materials - materials,
      buildings: { ...colony.buildings, [producer]: { ...building, activeTask: task } },
    } });
  }

  for (const order of orders) {
    const reason = start(order);
    if (reason) issues.push({ order, reason });
  }

  for (const [id, system] of systems) {
    const { colony } = system;
    const deployment = deployments.get(id);
    let workforce = colony?.workforce ?? 0;
    let materials = colony?.materials ?? 0;
    const buildings = { ...colony?.buildings };
    if (colony) {
      const habitat = buildings.HABITAT;
      if (habitat && isColonyBuildingOperational(habitat)) workforce = grow(workforce, habitats[habitat.mk - 1]!);
      const extractor = buildings.EXTRACTOR;
      if (extractor && isColonyBuildingOperational(extractor)) {
        materials = grow(materials, extractors[extractor.mk - 1 + Number(colony.domain === 'ON_WORLD')]!);
      }
      for (const type of BUILDING_TYPES) {
        const building = colony.buildings[type];
        const task = building?.activeTask;
        if (!building || !task) continue;
        if (task.ticksRemaining > 1) {
          buildings[type] = { ...building, activeTask: { ...task, ticksRemaining: task.ticksRemaining - 1 } };
          continue;
        }
        buildings[type] = { ...building, activeTask: null };
        switch (task.kind) {
          case 'UPGRADE': {
            const upgraded = newBuilding(type, colony.domain, task.targetMk);
            buildings[type] = { ...upgraded, hp: upgraded.maxHp - (building.maxHp - building.hp) };
            break;
          }
          case 'BUILD_STRUCTURE':
            buildings[task.targetType] = newBuilding(task.targetType, colony.domain, 1);
            break;
          case 'BUILD_SHIP':
            builtShips.push({ systemId: id, faction: colony.faction, blueprint: task.blueprint });
            break;
          case 'RESEARCH':
            workforce += task.lockedWorkforce;
            blueprints[colony.faction] = [...(blueprints[colony.faction] ?? []), task.blueprint];
            break;
        }
      }
    }
    if (deployment) {
      const domain = colony?.domain ?? (deployment.kind === 'FOUND_COLONY_WORLD' ? 'ON_WORLD' : 'IN_SPACE');
      workforce += HULL_BASELINES.TENDER.people;
      buildings.HABITAT = newBuilding('HABITAT', domain, 1);
      systems.set(id, { ...system, colony: { systemId: id, faction: deployment.faction, domain, workforce, materials, buildings } });
    } else if (colony) {
      systems.set(id, { ...system, colony: { ...colony, workforce, materials, buildings } });
    }
  }
  return { state: { systems: [...systems.values()], blueprints }, consumedTenders: [...consumedTenders], builtShips, issues };
}
