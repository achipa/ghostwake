import { describe, expect, it } from 'vitest';
import { EXOPLANET_MESH_10, EXOPLANET_SITES } from '@ghostwake/sim-core';
import {
  edgeCrossings, layoutGraph, MAP_CENTER, MAP_HEIGHT, MAP_PERSPECTIVE, MAP_WIDTH, PLANET_BODY_SIZE,
  PLANET_LANE_CLEARANCE, perspectiveForCamera, planetPerspectiveScale, projectMapPoint,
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

  it('adds configurable perspective around centered Earth while the view is panned vertically', () => {
    const flat = perspectiveForCamera({ x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT });
    expect(projectMapPoint(MAP_CENTER, flat)).toEqual(MAP_CENTER);
    expect(planetPerspectiveScale(MAP_CENTER, flat)).toBe(1);

    const tilted = perspectiveForCamera({ x: 0, y: MAP_HEIGHT / 2, width: MAP_WIDTH, height: MAP_HEIGHT });
    const foreground: [number, number] = [MAP_CENTER[0], MAP_HEIGHT];
    expect(tilted.strength).toBe(1);
    expect(projectMapPoint(MAP_CENTER, tilted)).toEqual(MAP_CENTER);
    expect(projectMapPoint(foreground, tilted)[1]).toBeLessThan(foreground[1]);
    expect(planetPerspectiveScale(foreground, tilted)).toBe(1 + MAP_PERSPECTIVE.maxPlanetScale);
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
