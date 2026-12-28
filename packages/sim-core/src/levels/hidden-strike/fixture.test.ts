import { describe, expect, it } from 'vitest';
import scenarioJson from '../../../../../fixtures/hidden-strike/scenario.json';
import replayJson from '../../../../../fixtures/hidden-strike/replays.json';
import type { Asset, EpochTrace, ReplayFixtures, ScenarioFixture, Snapshot } from '../../model.js';
import { createVariants, expandReplay } from './fixture.js';

const scenario = scenarioJson as unknown as ScenarioFixture;
const replays = replayJson as unknown as ReplayFixtures;

describe('Hidden Strike fixture', () => {
  it('binds player replays to the requested site independently of the AI', () => {
    expect(expandReplay(scenario, replays, ['$recon', 'build-one'], 'Loom', 'detour-recon')).toEqual([
      { kind: 'Move', tick: 2, unitId: 'recon', site: 'Fork' },
      { kind: 'Move', tick: 4, unitId: 'recon', site: 'Reed' },
      { kind: 'Move', tick: 7, unitId: 'recon', site: 'Loom' },
      { kind: 'Scan', tick: 8, unitId: 'recon' },
      { kind: 'Move', tick: 9, unitId: 'recon', site: 'Reed' },
      { kind: 'Move', tick: 10, unitId: 'recon', site: 'Fork' },
      { kind: 'Transmit', tick: 11, unitId: 'recon', receiverId: 'home-hub' },
      { kind: 'Build', tick: 1, assetClass: 'Interceptor', outputId: 'defender', source: { kind: 'yard', yardId: 'home-yard' } },
    ]);
  });

  it('conditions victory and capture on the actual settled assets and credited kills', () => {
    const { evaluateTerminal } = createVariants(scenario).get('anvil')!;
    const defender: Asset = { id: 'defender', assetClass: 'Interceptor', faction: 'player', site: 'Home' };
    const strike: Asset = { id: 'strike', assetClass: 'Dreadnought', faction: 'ai', site: 'Home' };
    const evaluate = (tick: number, assets: readonly Asset[], victim?: Asset) => {
      const frame = { materials: 0, workforceUsed: 0, workforceTotal: 2 };
      const settled: Snapshot = { tick, assets, jobs: { ai: [], player: [] }, economy: { ai: frame, player: frame } };
      const trace: EpochTrace = {
        snapshots: [settled], events: victim ? [{ kind: 'kill', tick, killer: defender, victim, site: victim.site }] : [],
      };
      return evaluateTerminal(trace, settled);
    };
    const yard: Asset = { id: 'strike-yard', assetClass: 'Shipyard', faction: 'ai', site: 'Anvil' };
    expect(evaluate(12, [], { ...yard, id: 'decoy-yard' })).toBeNull();
    expect(evaluate(14, [], yard)).toEqual({ kind: 'strike-stopped' });
    expect(evaluate(15, [strike], yard)).toMatchObject({ kind: 'home-lost' });
    expect(evaluate(15, [], yard)).toBeNull();
    expect(evaluate(18, [strike, defender])).toBeNull();
    expect(evaluate(18, [defender], strike)).toEqual({ kind: 'strike-stopped' });
    expect(evaluate(18, [strike])).toEqual({ kind: 'home-lost', capture: {
      tick: 18, attacker: { id: 'strike', assetClass: 'Dreadnought', faction: 'ai' }, site: 'Home',
    } });
  });
});