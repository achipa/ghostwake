import type { Edge, SiteId } from '@ghostwake/sim-core/client';
import type { MapPoint } from './scene';

export const MAP_WIDTH = 900;
export const MAP_HEIGHT = 560;
export const MAP_CENTER: MapPoint = [MAP_WIDTH / 2, MAP_HEIGHT / 2];
export const MAX_LAYOUT_CROSSINGS = 1;
export const PLANET_BODY_SIZE = 42;
export const SHIP_BODY_SIZE = 38.4;
export const PLANET_LANE_CLEARANCE = 52;
export const MAP_PERSPECTIVE = {
  maxTilt: .24,
  maxPlanetScale: .3,
} as const;

export interface MapCamera {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface MapPerspective {
  readonly strength: number;
  readonly verticalScale: number;
}

export function perspectiveForCamera(camera: MapCamera): MapPerspective {
  const centerOffset = camera.y + camera.height / 2 - MAP_CENTER[1];
  const strength = Math.max(-1, Math.min(1, centerOffset / (MAP_HEIGHT / 2)));
  return {
    strength,
    verticalScale: 1 - Math.abs(strength) * MAP_PERSPECTIVE.maxTilt,
  };
}

export function projectMapPoint(point: MapPoint, perspective: MapPerspective): MapPoint {
  return [
    point[0],
    MAP_CENTER[1] + (point[1] - MAP_CENTER[1]) * perspective.verticalScale,
  ];
}

export function planetPerspectiveScale(point: MapPoint, perspective: MapPerspective): number {
  const depth = Math.max(-1, Math.min(1, (point[1] - MAP_CENTER[1]) / (MAP_HEIGHT / 2)));
  return 1 + depth * perspective.strength * MAP_PERSPECTIVE.maxPlanetScale;
}

export interface WormholeLane {
  readonly start: MapPoint;
  readonly end: MapPoint;
  readonly control?: MapPoint;
}

type Point = { x: number; y: number };
type Layout = ReadonlyMap<SiteId, MapPoint>;

const quadraticPoint = (path: WormholeLane, t: number): MapPoint => {
  if (!path.control) return [
    path.start[0] + (path.end[0] - path.start[0]) * t,
    path.start[1] + (path.end[1] - path.start[1]) * t,
  ];
  const inverse = 1 - t;
  return [
    inverse * inverse * path.start[0] + 2 * inverse * t * path.control[0] + t * t * path.end[0],
    inverse * inverse * path.start[1] + 2 * inverse * t * path.control[1] + t * t * path.end[1],
  ];
};

const clearance = (path: WormholeLane, point: MapPoint) => {
  let minimum = Infinity;
  for (let index = 1; index < 40; index++) {
    const [x, y] = quadraticPoint(path, index / 40);
    minimum = Math.min(minimum, Math.hypot(point[0] - x, point[1] - y));
  }
  return minimum;
};

export function routeWormholeLane(
  start: MapPoint,
  end: MapPoint,
  planets: readonly { readonly id: SiteId; readonly point: MapPoint }[],
  excludedIds: ReadonlySet<SiteId>,
): WormholeLane {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (!length) return { start, end };
  const trim = Math.min(29, length * .35);
  const a: MapPoint = [start[0] + (end[0] - start[0]) * trim / length, start[1] + (end[1] - start[1]) * trim / length];
  const b: MapPoint = [end[0] - (end[0] - start[0]) * trim / length, end[1] - (end[1] - start[1]) * trim / length];
  const obstacles = planets.filter(({ id }) => !excludedIds.has(id));
  const straight: WormholeLane = { start: a, end: b };
  if (obstacles.every(({ point }) => clearance(straight, point) >= PLANET_LANE_CLEARANCE)) return straight;
  const middle: MapPoint = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const normal: MapPoint = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const candidates: WormholeLane[] = [];
  for (const side of [-1, 1]) for (let bend = 45; bend <= 220; bend += 10) {
    const candidate: WormholeLane = {
      start: a, end: b,
      control: [middle[0] + normal[0] * bend * side, middle[1] + normal[1] * bend * side],
    };
    if (obstacles.every(({ point }) => clearance(candidate, point) >= PLANET_LANE_CLEARANCE)) {
      candidates.push(candidate);
      break;
    }
  }
  return candidates.sort((left, right) => {
    const leftBend = Math.hypot((left.control?.[0] ?? middle[0]) - middle[0], (left.control?.[1] ?? middle[1]) - middle[1]);
    const rightBend = Math.hypot((right.control?.[0] ?? middle[0]) - middle[0], (right.control?.[1] ?? middle[1]) - middle[1]);
    return leftBend - rightBend;
  })[0] ?? { ...straight, control: [middle[0] + normal[0] * 110, middle[1] + normal[1] * 110] };
}

export function wormholePoint(path: WormholeLane, t: number): MapPoint {
  return quadraticPoint(path, t);
}

export function wormholePath(path: WormholeLane): string {
  return path.control
    ? `M${path.start.join(' ')} Q${path.control.join(' ')} ${path.end.join(' ')}`
    : `M${path.start.join(' ')} L${path.end.join(' ')}`;
}

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const edgesCross = (a: Point, b: Point, c: Point, d: Point) => {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return ((abC > 0 && abD < 0) || (abC < 0 && abD > 0))
    && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0));
};

export function edgeCrossings(layout: Layout, edges: readonly Edge[]): number {
  let crossings = 0;
  for (let index = 0; index < edges.length; index++) {
    const [a, b] = edges[index]!;
    for (let other = index + 1; other < edges.length; other++) {
      const [c, d] = edges[other]!;
      if (a === c || a === d || b === c || b === d) continue;
      const [ax, ay] = layout.get(a)!, [bx, by] = layout.get(b)!;
      const [cx, cy] = layout.get(c)!, [dx, dy] = layout.get(d)!;
      if (edgesCross({ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }, { x: dx, y: dy })) crossings++;
    }
  }
  return crossings;
}

function hash(value: string) {
  let state = 2166136261;
  for (const character of value) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  return state >>> 0;
}

function randomFor(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const score = (sites: readonly SiteId[], edges: readonly Edge[], points: ReadonlyMap<SiteId, Point>) => {
  let total = edgeCrossings(new Map([...points].map(([id, value]) => [id, [value.x, value.y]] as const)), edges) * 1000000;
  const targetEdge = 165;
  for (const [left, right] of edges) {
    const a = points.get(left)!, b = points.get(right)!;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    total += (distance - targetEdge) ** 2 * .035;
  }
  for (let index = 0; index < sites.length; index++) for (let other = index + 1; other < sites.length; other++) {
    const a = points.get(sites[index]!)!, b = points.get(sites[other]!)!;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (distance < 110) total += (110 - distance) ** 2 * 25;
  }
  return total;
};

function initialPoints(sites: readonly SiteId[], edges: readonly Edge[], home: SiteId, random: () => number) {
  const adjacency = new Map(sites.map((site) => [site, new Set<SiteId>()]));
  for (const [left, right] of edges) {
    adjacency.get(left)?.add(right);
    adjacency.get(right)?.add(left);
  }
  const distance = new Map<SiteId, number>([[home, 0]]);
  const queue = [home];
  for (let index = 0; index < queue.length; index++) {
    const site = queue[index]!;
    for (const neighbor of adjacency.get(site) ?? []) if (!distance.has(neighbor)) {
      distance.set(neighbor, distance.get(site)! + 1);
      queue.push(neighbor);
    }
  }
  const ordered = [...sites].filter((site) => site !== home).sort((left, right) =>
    (distance.get(left) ?? 99) - (distance.get(right) ?? 99) || left.localeCompare(right));
  const points = new Map<SiteId, Point>([[home, { x: 0, y: 0 }]]);
  ordered.forEach((site, index) => {
    const layer = distance.get(site) ?? 4;
    const angle = (index / ordered.length) * Math.PI * 2 - Math.PI / 2 + (random() - .5) * .3;
    const radius = 135 * layer + (random() - .5) * 35;
    points.set(site, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * .72 });
  });
  return points;
}

function optimize(sites: readonly SiteId[], edges: readonly Edge[], home: SiteId, random: () => number) {
  const points = initialPoints(sites, edges, home, random);
  let current = score(sites, edges, points);
  let best = current;
  let bestPoints = new Map([...points].map(([id, point]) => [id, { ...point }]));
  const movable = sites.filter((site) => site !== home);
  for (let iteration = 0; iteration < 9000; iteration++) {
    const site = movable[Math.floor(random() * movable.length)]!;
    const old = points.get(site)!;
    const temperature = Math.max(.015, 1 - iteration / 9000);
    const reach = 80 * temperature + 4;
    const candidate = {
      x: old.x + (random() - .5) * reach * 2,
      y: old.y + (random() - .5) * reach * 2,
    };
    if (Math.hypot(candidate.x, candidate.y) < 110 || Math.abs(candidate.x) > 390 || Math.abs(candidate.y) > 240) continue;
    points.set(site, candidate);
    const next = score(sites, edges, points);
    if (next < current || random() < Math.exp((current - next) / (250000 * temperature + 1))) {
      current = next;
      if (next < best) {
        best = next;
        bestPoints = new Map([...points].map(([id, point]) => [id, { ...point }]));
      }
    } else points.set(site, old);
  }
  return bestPoints;
}

const cache = new Map<string, Layout>();

export function layoutGraph(sitesInput: readonly SiteId[], edgesInput: readonly Edge[]): Layout {
  const sites = [...new Set(sitesInput)].sort();
  const canonicalEdges = new Map<string, Edge>();
  for (const [left, right] of edgesInput) {
    const edge: Edge = left < right ? [left, right] : [right, left];
    canonicalEdges.set(`${edge[0]}\0${edge[1]}`, edge);
  }
  const edges = [...canonicalEdges.values()].sort(([a, b], [c, d]) => `${a}\0${b}`.localeCompare(`${c}\0${d}`));
  const key = JSON.stringify([sites, edges]);
  const cached = cache.get(key);
  if (cached) return cached;
  if (!sites.length) return new Map();
  const home = sites.includes('earth') ? 'earth' : sites[0]!;
  let best = optimize(sites, edges, home, randomFor(hash(key)));
  let bestCrossings = edgeCrossings(new Map([...best].map(([id, point]) => [id, [point.x, point.y]] as const)), edges);
  for (let retry = 1; retry < 6 && bestCrossings > 1; retry++) {
    const candidate = optimize(sites, edges, home, randomFor(hash(`${key}:${retry}`)));
    const crossings = edgeCrossings(new Map([...candidate].map(([id, point]) => [id, [point.x, point.y]] as const)), edges);
    if (crossings < bestCrossings) {
      best = candidate;
      bestCrossings = crossings;
    }
  }
  if (bestCrossings > MAX_LAYOUT_CROSSINGS) {
    throw new Error(`Starmap layout has ${bestCrossings} edge crossings; the shared maximum is ${MAX_LAYOUT_CROSSINGS}.`);
  }
  const origin = best.get(home)!;
  const scale = Math.min(
    (MAP_WIDTH / 2 - 65) / Math.max(1, ...[...best.values()].map((point) => Math.abs(point.x - origin.x))),
    (MAP_HEIGHT / 2 - 65) / Math.max(1, ...[...best.values()].map((point) => Math.abs(point.y - origin.y))),
  );
  const layout = new Map([...best].map(([id, point]) => [id, [
    MAP_CENTER[0] + (point.x - origin.x) * scale,
    MAP_CENTER[1] + (point.y - origin.y) * scale,
  ] as MapPoint]));
  cache.set(key, layout);
  return layout;
}
