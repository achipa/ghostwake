import { describe, expect, it } from 'vitest';
import { EXOPLANET_MESH_10, EXOPLANET_SITES } from '@ghostwake/sim-core';
import {
  edgeCrossings, layoutGraph, MAP_CENTER, PLANET_BODY_SIZE, PLANET_LANE_CLEARANCE,
  routeWormholeLane, SHIP_BODY_SIZE, wormholePoint,
} from '../src/starmap/layout';

describe('shared starmap layout', () => {
  it('keeps Earth centered and limits the exoplanet mesh to one crossing', () => {
    const first = layoutGraph(EXOPLANET_SITES, EXOPLANET_MESH_10);
    const second = layoutGraph([...EXOPLANET_SITES], [...EXOPLANET_MESH_10].reverse()
      .map(([left, right]) => [right, left] as const));
    expect(first.get('earth')).toEqual(MAP_CENTER);
    expect(edgeCrossings(first, EXOPLANET_MESH_10)).toBeLessThanOrEqual(1);
    expect([...first]).toEqual([...second]);
  });

  it('uses the global 30% planet reduction and 20% ship increase', () => {
    expect(PLANET_BODY_SIZE).toBe(42);
    expect(SHIP_BODY_SIZE).toBe(38.4);
  });

  it('curves a lane around planets close to the straight path', () => {
    const path = routeWormholeLane([0, 0], [300, 0], [
      { id: 'nearby', point: [150, 0] },
    ], new Set());
    expect(path.control).toBeDefined();
    const closest = Math.min(...Array.from({ length: 40 }, (_, index) => {
      const [x, y] = wormholePoint(path, (index + 1) / 40);
      return Math.hypot(x - 150, y);
    }));
    expect(closest).toBeGreaterThanOrEqual(PLANET_LANE_CLEARANCE);
  });
});
