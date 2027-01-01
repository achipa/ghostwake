import type { ActionOrder, Asset, EngineEvent, SiteId, Tick } from '../model.js';

type MoveEvent = Extract<EngineEvent, { kind: 'move' }>;

const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;

const distancesTo = (edges: ReadonlyMap<SiteId, ReadonlySet<SiteId>>, target: SiteId) => {
  const distances = new Map<SiteId, number>([[target, 0]]);
  const queue = [target];
  for (let index = 0; index < queue.length; index++) {
    const site = queue[index]!;
    for (const neighbor of edges.get(site) ?? []) {
      if (distances.has(neighbor)) continue;
      distances.set(neighbor, distances.get(site)! + 1);
      queue.push(neighbor);
    }
  }
  return distances;
};

export function monsterOrders(
  tick: Tick,
  assets: ReadonlyMap<string, Asset>,
  edges: ReadonlyMap<SiteId, ReadonlySet<SiteId>>,
  previousMoves: readonly MoveEvent[],
  canMove: (asset: Asset) => boolean,
  convergenceTick: Tick,
): readonly ActionOrder[] {
  const monsters = [...assets.values()].filter((asset) => asset.faction === 'monsters')
    .sort((left, right) => compare(left.id, right.id));
  const occupied = new Set<SiteId>();
  for (const monster of monsters) if (monster.site !== 'earth') occupied.add(monster.site);
  const distances = distancesTo(edges, 'earth');
  const result: ActionOrder[] = [];
  for (const monster of monsters) {
    if (!canMove(monster)) continue;
    const adjacent = [...(edges.get(monster.site) ?? [])].sort(compare);
    let destination: SiteId | undefined;
    if (tick >= convergenceTick) {
      const distance = distances.get(monster.site) ?? Infinity;
      destination = adjacent.find((site) =>
        (distances.get(site) ?? Infinity) < distance && (site === 'earth' || !occupied.has(site)));
    } else {
      destination = adjacent.find((site) => !occupied.has(site)
        && previousMoves.some((move) => move.unit.faction !== 'monsters' && (move.from === site || move.to === site)));
    }
    if (!destination) continue;
    occupied.delete(monster.site);
    if (destination !== 'earth') occupied.add(destination);
    result.push({ kind: 'Move', tick, unitId: monster.id, site: destination });
  }
  return result;
}
