import type { Asset, AssetIdentity, AssetStats, CombatPool, EngineEvent, EntityId, Faction, Sample, SiteId, Tick } from '../model.js';
import { isHull } from '../model.js';

export const factions = ['player', 'ai', 'monsters'] as const;
export const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
export const byId = (left: AssetIdentity, right: AssetIdentity): number => compare(left.id, right.id);
export const bySite = (left: Asset, right: Asset): number => compare(left.site, right.site) || byId(left, right);
export const identity = ({ id, assetClass, faction, name, mark, developmentFactors }: AssetIdentity): AssetIdentity => ({
  id, assetClass, faction,
  ...(name !== undefined && {name}),
  ...(mark !== undefined && {mark}),
  ...(developmentFactors !== undefined && {developmentFactors}),
});

interface SensorAction {
  readonly sample: Sample;
  readonly engage: boolean;
  readonly raid: boolean;
}

type CombatEvent = Extract<EngineEvent, { kind: 'combat' }>;
type KillEvent = Extract<EngineEvent, { kind: 'kill' }>;

export function resolveCombat(
  tick: Tick, assets: readonly Asset[], sensors: ReadonlyMap<EntityId, SensorAction>,
  stats: (asset: Asset) => AssetStats,
  knowsYard: (faction: Faction, yard: Asset) => boolean = () => false,
  minimumVolleyDamage = false,
  screening = false,
  wounds?: Map<EntityId, number>,
): { combat: CombatEvent[]; kills: KillEvent[] } {
  const systems = new Map<SiteId, Asset[]>();
  for (const asset of assets) {
    const local = systems.get(asset.site) ?? [];
    local.push(asset);
    systems.set(asset.site, local);
  }
  const combat: CombatEvent[] = [];
  const kills: KillEvent[] = [];
  for (const [site, local] of systems) {
    const attackFrom = (faction: Faction) => {
      const attackers = local.filter(asset => asset.faction === faction && sensors.get(asset.id)?.engage && stats(asset).attack > 0);
      const detects = (attacker: Asset, target: Asset) => sensors.get(attacker.id)?.sample.detected.some(contact => contact.id === target.id);
      const hostile = local.filter(asset => asset.faction !== faction);
      let targets = faction === 'monsters'
        ? hostile.filter(isHull)
        : hostile.filter(target => isHull(target) && attackers.some(attacker => detects(attacker, target)));
      if (faction === 'monsters' && targets.length === 0) {
        targets = hostile.filter(target => !isHull(target));
      }
      let eligible = attackers;
      let canTarget = faction === 'monsters' ? () => true : detects;
      if (targets.length === 0) {
        eligible = attackers.filter(attacker => sensors.get(attacker.id)?.raid);
        canTarget = (attacker, target) => detects(attacker, target) || knowsYard(faction,target);
        const building = hostile.find(target => !isHull(target) && eligible.some(attacker => canTarget(attacker, target)));
        if (building) targets = [building];
      }
      const screen = (asset: Asset) => Number(screening && asset.assetClass === 'Destroyer');
      targets.sort((left, right) => screen(right) - screen(left) || stats(left).defense - stats(right).defense || byId(left, right));
      const planetary = targets.some((target) => target.domain === 'ON_WORLD');
      const attackOf = (asset: Asset) => planetary
        ? stats(asset).planetaryAttack ?? 0
        : stats(asset).spaceAttack ?? stats(asset).attack;
      const contributors = eligible.filter(attacker => targets.some(target => canTarget(attacker, target)))
        .sort((left, right) => attackOf(right) - attackOf(left) || byId(left, right));
      const attack = contributors.reduce((total, asset) => total + attackOf(asset), 0);
      const armor = targets.reduce((total, asset) => total + stats(asset).armor, 0);
      const damage = contributors.length ? Math.max(Number(minimumVolleyDamage), attack - armor) : 0;
      const pool: CombatPool = { faction, contributors: contributors.map(asset => asset.id), targets: targets.map(asset => asset.id), attack, armor, damage };
      let remaining = damage;
      const victims = new Set<Asset>();
      for (const target of targets) {
        const defense = stats(target).defense;
        const prior = wounds?.get(target.id) ?? 0;
        const needed = defense - prior;
        if (remaining < needed) {
          if (wounds && remaining > 0) wounds.set(target.id, prior + remaining);
          break;
        }
        remaining -= needed;
        wounds?.delete(target.id);
        victims.add(target);
      }
      return { pool, victims, killer: contributors[0], surplus: remaining };
    };
    const player = attackFrom('player');
    const ai = attackFrom('ai');
    const monsters = attackFrom('monsters');
    if (!player.killer && !ai.killer && !monsters.killer) continue;
    for (const [leftName, left, rightName, right] of [
      ['player', player, 'ai', ai], ['player', player, 'monsters', monsters],
    ] as const) {
      const leftFleet = local.filter(asset => asset.faction === leftName && isHull(asset));
      const rightFleet = local.filter(asset => asset.faction === rightName && isHull(asset));
      if (leftFleet.length && rightFleet.length && leftFleet.every(asset => right.victims.has(asset))
        && rightFleet.every(asset => left.victims.has(asset)) && left.surplus !== right.surplus) {
        const leftWins = left.surplus > right.surplus;
        const fleet = leftWins ? leftFleet : rightFleet;
        const survivor = fleet.sort((first, second) => stats(second).defense - stats(first).defense || byId(first, second))[0];
        if (survivor) (leftWins ? right : left).victims.delete(survivor);
      }
    }
    combat.push({
      kind: 'combat', tick, site,
      pools: [player.pool, ai.pool, ...(local.some((asset) => asset.faction === 'monsters') ? [monsters.pool] : [])],
    });
    for (const { killer, victims } of [player, ai, monsters]) {
      if (!killer) continue;
      for (const victim of victims) kills.push({ kind: 'kill', tick, site, killer: identity(killer), victim: identity(victim) });
    }
  }
  combat.sort((left, right) => compare(left.site, right.site));
  kills.sort((left, right) => compare(left.site, right.site) || byId(left.victim, right.victim));
  return { combat, kills };
}