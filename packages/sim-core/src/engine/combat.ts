import type { Asset, AssetIdentity, AssetStats, CombatPool, EngineEvent, EntityId, Faction, Sample, SiteId, Tick } from '../model.js';
import { isHull } from '../model.js';

export const factions = ['player', 'ai'] as const;
export const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
export const byId = (left: AssetIdentity, right: AssetIdentity): number => compare(left.id, right.id);
export const bySite = (left: Asset, right: Asset): number => compare(left.site, right.site) || byId(left, right);
export const identity = ({ id, assetClass, faction, mark, developmentFactors }: AssetIdentity): AssetIdentity => ({
  id, assetClass, faction,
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
      let targets = hostile.filter(target => isHull(target) && attackers.some(attacker => detects(attacker, target)));
      let eligible = attackers;
      let canTarget = detects;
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
        if (remaining < stats(target).defense) break;
        remaining -= stats(target).defense;
        victims.add(target);
      }
      return { pool, victims, killer: contributors[0], surplus: remaining };
    };
    const player = attackFrom('player');
    const ai = attackFrom('ai');
    if (!player.killer && !ai.killer) continue;
    const playerFleet = local.filter(asset => asset.faction === 'player' && isHull(asset));
    const aiFleet = local.filter(asset => asset.faction === 'ai' && isHull(asset));
    if (playerFleet.length && aiFleet.length && playerFleet.every(asset => ai.victims.has(asset))
      && aiFleet.every(asset => player.victims.has(asset)) && player.surplus !== ai.surplus) {
      const playerWins = player.surplus > ai.surplus;
      const fleet = playerWins ? playerFleet : aiFleet;
      const survivor = fleet.sort((left, right) => stats(right).defense - stats(left).defense || byId(left, right))[0];
      if (survivor) (playerWins ? ai : player).victims.delete(survivor);
    }
    combat.push({ kind: 'combat', tick, site, pools: [player.pool, ai.pool] });
    for (const { killer, victims } of [player, ai]) {
      if (!killer) continue;
      for (const victim of victims) kills.push({ kind: 'kill', tick, site, killer: identity(killer), victim: identity(victim) });
    }
  }
  combat.sort((left, right) => compare(left.site, right.site));
  kills.sort((left, right) => compare(left.site, right.site) || byId(left.victim, right.victim));
  return { combat, kills };
}