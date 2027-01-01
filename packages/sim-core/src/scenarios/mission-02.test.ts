import { describe, expect, it } from 'vitest';
import { createSession } from '../session/index.js';
import { resolveEpoch } from '../engine/index.js';
import type { EpochTrace } from '../model.js';
import { EXOPLANET_MESH_10, MONSTER_SPAWN_SITES, monsterSpawns } from './exoplanet-mesh-10.js';
import { mission02Variant, MONSTER_IDS, transmittedMonsters, weAreNotAlone } from './mission-02-we-are-not-alone.js';

describe('Mission 2: We Are Not Alone', () => {
  it('names human starting ships and leaves monsters unnamed', () => {
    const assets = mission02Variant(0).setup.initialAssets;
    expect(assets.find((asset) => asset.id === 'scanner-1')?.name).toBe('ESS Beagle');
    expect(assets.find((asset) => asset.id === 'scout-1')?.name).toBe('ESS Acadia');
    expect(assets.filter((asset) => asset.faction === 'monsters').every((asset) => asset.name === undefined)).toBe(true);
  });

  it('uses the 10-system degree-4 mesh and unique spawn-eligible sites across 100 seeds', () => {
    const degrees = new Map<string, number>();
    for (const [left, right] of EXOPLANET_MESH_10) {
      degrees.set(left, (degrees.get(left) ?? 0) + 1);
      degrees.set(right, (degrees.get(right) ?? 0) + 1);
    }
    expect([...degrees.values()].every((degree) => degree === 3 || degree === 4)).toBe(true);
    expect(degrees.get('earth')).toBe(3);
    for (let seed = 0; seed < 100; seed++) {
      const spawns = monsterSpawns(seed);
      expect(new Set(spawns).size).toBe(3);
      expect(spawns.every((site) => MONSTER_SPAWN_SITES.includes(site as typeof MONSTER_SPAWN_SITES[number]))).toBe(true);
    }
  });

  it('preserves monster spawns through scrub and rerolls on full Reset', () => {
    const level = weAreNotAlone();
    const session = createSession({ level, initialSeed: 0, seedForReset: () => 1 });
    const initial = level.getVariant('we-are-not-alone')!.setup.initialAssets
      .filter((asset) => asset.faction === 'monsters').map((asset) => [asset.id, asset.site]);
    session.dispatch({ kind: 'scrub', tick: 5 });
    session.dispatch({ kind: 'scrub', tick: 0 });
    const scrubbed = level.getVariant('we-are-not-alone')!.setup.initialAssets
      .filter((asset) => asset.faction === 'monsters').map((asset) => [asset.id, asset.site]);
    expect(scrubbed).toEqual(initial);
    session.dispatch({ kind: 'reset' });
    const reset = level.getVariant('we-are-not-alone')!.setup.initialAssets
      .filter((asset) => asset.faction === 'monsters').map((asset) => [asset.id, asset.site]);
    expect(reset).not.toEqual(initial);
  });

  it('counts one transmitted ID only once and wins at 3 distinct IDs', () => {
    const variant = mission02Variant(7);
    const receiver = variant.setup.initialAssets.find((asset) => asset.id === 'earth-hub')!;
    const carrier = variant.setup.initialAssets.find((asset) => asset.id === 'scanner-1')!;
    const detected = MONSTER_IDS.map((id) => ({ id, faction: 'monsters' as const, assetClass: 'CRUISER' as const }));
    const trace: EpochTrace = {
      snapshots: [{ tick: 10, assets: variant.setup.initialAssets, economy: {
        player: { materials: 0, workforceUsed: 0, workforceTotal: 0 },
        ai: { materials: 0, workforceUsed: 0, workforceTotal: 0 },
        monsters: { materials: 0, workforceUsed: 0, workforceTotal: 0 },
      }, jobs: { player: [], ai: [], monsters: [] } }],
      events: [{
        kind: 'delivery', tick: 10, carrier, endpoint: 'earth', receiver, path: [{ tick: 10, site: 'earth' }],
        samples: [
          { tick: 8, observer: carrier, site: 'earth', minimumSignature: 3, detected: [detected[0]!, detected[0]!] },
          { tick: 9, observer: carrier, site: 'earth', minimumSignature: 3, detected: [detected[1]!, detected[2]!] },
        ],
      }],
    };
    expect(transmittedMonsters(trace).size).toBe(3);
    expect(variant.evaluateTerminal(trace, trace.snapshots[0]!)).toEqual({
      kind: 'mission-complete', cause: 'All 3 monsters were scanned and transmitted.',
    });
  });

  it('defeats on convergence before the deadline when no scans are transmitted', () => {
    const variant = mission02Variant(11);
    const result = resolveEpoch({ setup: variant.setup, orders: { player: [], ai: [] }, evaluateTerminal: variant.evaluateTerminal });
    expect(result.outcome.kind).toBe('mission-failed');
    expect(result.outcome.tick).toBeLessThanOrEqual(25);
    expect(result.outcome.cause).toBe('Earth was destroyed by the monsters.');
  });
});
