import type { Asset, AssetClass, AssetIdentity, DebugMap, Disclosure, Edge, FactionView, Order, SiteId, Tick } from '@ghostwake/sim-core/client';
import { chartAt, isHull } from '@ghostwake/sim-core/client';
import { pinned } from '../Timeline';
import { layoutGraph, routeWormholeLane } from './layout';

export type MapPoint = readonly [number, number];
type Contact = { asset: AssetIdentity; site: SiteId; seenAt: Tick };
export type Presence = 'neutral' | 'own' | 'enemy' | 'contested';

export function buildMapScene(view: FactionView, tick: Tick, ownAssets: readonly Asset[], draft: readonly Order[],
  selectedShips: readonly Asset[], selectedFact: string | undefined, debugMap?: DebugMap) {
  const chart = chartAt(view.rules, view.facts, tick);
  const { explored } = chart;
  const { sites, edges } = debugMap ?? chart;
  const graph = debugMap ?? view.rules;
  const layout = layoutGraph(graph.sites, graph.edges);
  const playableSites = new Set(chart.sites);
  const planets = new Set(debugMap ? sites : [...explored, ...ownAssets.map(({ site }) => site)]);
  const point = (site: SiteId, _chartSites?: readonly SiteId[]): MapPoint => layout.get(site) ?? [0, 0];
  const lanePath = ([start, end]: Edge, chartSites = sites) => routeWormholeLane(
    point(start, chartSites), point(end, chartSites),
    chartSites.map((id) => ({ id, point: point(id, chartSites) })), new Set([start, end]),
  );
  const neighbors = (origin: SiteId) => chart.edges.flatMap(([left,right]) => left === origin ? [right] : right === origin ? [left] : []);
  const chartedPath = (path: readonly { readonly site: SiteId }[]) => path.every(({ site }, index) => playableSites.has(site)
    && (index === 0 || path[index - 1]!.site === site || neighbors(path[index - 1]!.site).includes(site)));
  const routes = selectedShips.flatMap(({ id, site }) => {
    const path = [{ site }, ...draft.flatMap((order) => order.kind === 'Move' && order.unitId === id && order.tick > tick ? [order] : [])
      .sort((first, second) => first.tick - second.tick)];
    return path.length > 1 && chartedPath(path) ? [{ id, points: path.map(({ site }) => point(site)) }] : [];
  });
  const wakes = view.facts.flatMap((fact) => {
    if (fact.kind !== 'delivery' && fact.kind !== 'wake') return [];
    const { tick: factTick, path } = fact.kind === 'delivery' ? fact.delivery : fact;
    return (fact.id === selectedFact || factTick === tick) && chartedPath(path)
      ? [{ id: fact.id, points: path.map(({ site }) => point(site)) }] : [];
  });

  const known = new Map<string, Contact>();
  const record = (asset: AssetIdentity, site: SiteId, seenAt: Tick) => {
    if (!playableSites.has(site) || asset.faction === view.faction || (known.get(asset.id)?.seenAt ?? -Infinity) > seenAt) return;
    known.set(asset.id, { asset, site, seenAt });
  };
  const destroyed = new Set<string>();
  for (const fact of view.facts) {
    if (fact.kind === 'delivery') {
      for (const sample of fact.delivery.samples) if (sample.tick <= tick) {
        for (const asset of sample.detected) record(asset, sample.site, sample.tick);
      }
    } else if (fact.kind === 'wake') {
      for (const step of fact.path) if (step.tick === tick) record(fact.carrier, step.site, tick);
    } else if (fact.kind === 'kill') {
      if (fact.tick < tick || (fact.tick === tick && fact.victim.assetClass === 'Shipyard')) destroyed.add(fact.victim.id);
      if (fact.tick === tick) {
        record(fact.killer, fact.site, tick);
        record(fact.victim, fact.site, tick);
      }
    } else if (fact.kind !== 'chart' && fact.tick === tick) record(fact.attacker, fact.site, tick);
  }
  for (const victim of destroyed) known.delete(victim);
  const displayedContacts: Contact[] = debugMap
    ? debugMap.assets.filter(({ faction }) => faction !== view.faction).map((asset) => ({ asset, site: asset.site, seenAt: tick }))
    : [...known.values()];
  const contacts = displayedContacts.map(({ asset, site, seenAt }, index, entries) => {
    const inRow = entries.slice(0, index).filter((other) => other.site === site && isHull(other.asset) === isHull(asset)).length;
    const [x, y] = point(site);
    const lastKnown = seenAt < tick;
    const locked = !lastKnown && pinned(asset.id, tick, view.facts);
    const arrivalOnly = !locked && view.facts.some((fact) => fact.kind === 'arrival' && fact.tick === tick && fact.attacker.id === asset.id);
    const debugOnly = !!debugMap && (known.get(asset.id)?.site !== site || known.get(asset.id)?.seenAt !== tick);
    return { asset, site, seenAt, lastKnown, locked, arrivalOnly, debugOnly,
      x: x + 35 + (inRow % 2) * 29, y: y + (isHull(asset) ? -44 : 70) - Math.floor(inRow / 2) * 29 };
  });
  const assetPosition = (asset: Asset): MapPoint => {
    const hull = isHull(asset);
    const siblings = ownAssets.filter((other) => other.site === asset.site && hull === isHull(other));
    const [x, y] = point(asset.site);
    return [x + (siblings.findIndex((other) => other.id === asset.id) - (siblings.length - 1) / 2) * 32, y + (hull ? -44 : 70)];
  };
  const ownPieces = ownAssets.filter((asset) => playableSites.has(asset.site)).map((asset) => {
    const [x, y] = assetPosition(asset);
    return { asset, x, y, locked: pinned(asset.id, tick, view.facts) };
  });
  const presence = (site: SiteId): Presence => {
    const own = ownPieces.some(({ asset }) => asset.site === site);
    const enemy = contacts.some((contact) => contact.site === site && !contact.lastKnown);
    return own ? (enemy ? 'contested' : 'own') : (enemy ? 'enemy' : 'neutral');
  };
  return { sites, edges, explored, playableSites, planets, point, lanePath, neighbors, routes, wakes, contacts, ownPieces, assetPosition, presence };
}

export const edgeKey = (edge: readonly SiteId[]) => JSON.stringify(edge);

export interface MapArtScene {
  readonly viewBox: string;
  readonly backgroundOffset: MapPoint;
  readonly sites: readonly {
    id: SiteId; point: MapPoint; presence: Presence; explored: boolean;
    selected: boolean; target: boolean; dimmed: boolean; highlight: boolean; scale: number;
  }[];
  readonly lanes: readonly { id: string; path: import('./layout').WormholeLane }[];
  readonly routes: readonly { points: readonly MapPoint[] }[];
  readonly wakes: readonly { points: readonly MapPoint[] }[];
  readonly pieces: readonly MapArtPiece[];
}

export interface MapArtPiece {
  id: string;
  assetClass: AssetClass;
  x: number;
  y: number;
  locked: boolean;
  enemy?: boolean;
  lastKnown?: boolean;
  selected?: boolean;
  highlight?: boolean;
  drag?: boolean;
  hidden?: boolean;
  monster?: boolean;
}
