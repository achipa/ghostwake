import type { Edge, SiteId } from '../model.js';

export const EARTH_NEIGHBORHOOD_CHART = { explorationEarth: 'earth',
  chartedSites: { 'proxima-b': 0, 'barnard-b': 0, 'ross-128-b': 0 } } as const;

export const EXOPLANET_SITES = [
  'earth', 'proxima-b', 'barnard-b', 'ross-128-b', 'luyten-b', 'teegarden-b',
  'wolf-1061-c', 'gliese-887-b', 'tau-ceti-e', 'kapteyn-b',
] as const satisfies readonly SiteId[];

export const EXOPLANET_MESH_10: readonly Edge[] = [
  ['earth', 'proxima-b'], ['earth', 'barnard-b'], ['earth', 'ross-128-b'],
  ['proxima-b', 'luyten-b'], ['proxima-b', 'teegarden-b'],
  ['barnard-b', 'teegarden-b'], ['barnard-b', 'wolf-1061-c'],
  ['ross-128-b', 'luyten-b'], ['ross-128-b', 'wolf-1061-c'], ['ross-128-b', 'gliese-887-b'],
  ['luyten-b', 'tau-ceti-e'], ['luyten-b', 'kapteyn-b'],
  ['teegarden-b', 'wolf-1061-c'], ['teegarden-b', 'tau-ceti-e'],
  ['wolf-1061-c', 'gliese-887-b'],
  ['gliese-887-b', 'kapteyn-b'],
  ['tau-ceti-e', 'kapteyn-b'],
];

export const MONSTER_SPAWN_SITES = [
  'luyten-b', 'teegarden-b', 'wolf-1061-c', 'gliese-887-b', 'tau-ceti-e', 'kapteyn-b',
] as const satisfies readonly SiteId[];

export function monsterSpawns(seed: number): readonly SiteId[] {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const sites = [...MONSTER_SPAWN_SITES];
  for (let index = sites.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [sites[index], sites[swap]] = [sites[swap]!, sites[index]!];
  }
  return sites.slice(0, 3);
}
