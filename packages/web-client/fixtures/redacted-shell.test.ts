import { describe, expect, it } from 'vitest';
import { shellState, shellView } from './redacted-shell.js';
import type { SessionPort } from '@ghostwake/sim-core/client';

describe('redacted shell fixture', () => {
  it('exposes only opening player assets, public options and no intel', () => {
    const port: SessionPort = {
      getState: () => shellState,
      subscribe: () => () => undefined,
      dispatch: () => ({ ok: true, state: shellState }),
    };
    const { view } = port.getState();
    expect(view).toBe(shellView);
    expect(view.initial.ownAssets.map(({ id, faction, site }) => [id, faction, site])).toEqual([
      ['earth-hub', 'player', 'earth'], ['earth-yard', 'player', 'earth'], ['recon', 'player', 'earth'], ['earth-destroyer','player','earth'],
    ]);
    expect(view.facts).toEqual([]);
    expect(view.settledFrames).toEqual([]);
    expect(view.echo).toBeNull();
    expect(view.rules.templates.find(({ id }) => id === 'short-recon')?.sites).toEqual(['barnard-b', 'ross-128-b']);
    expect(JSON.stringify(port.getState())).not.toMatch(/strike-yard|decoy-yard|barnard-b-patrol|"(seed|variant|locks|buffer|candidateCount)"/);
  });

  it('provides setup and all playable ticks with opening player options', () => {
    const { frames } = shellState.preview;
    expect(frames.map(({ tick }) => tick)).toEqual(Array.from({ length: 15 }, (_, tick) => tick));
    expect(frames[0]).toMatchObject({ units: [], builds: [] });
    expect(frames[1]?.units[0]?.actions.map(({ value }) => value.kind)).toEqual(['Wait', 'Scan', 'Move', 'Transmit']);
    expect(frames[1]?.builds.map(({ value }) => value.outputId)).toEqual(['defender', 'reserve']);
    expect(frames[5]?.builds).toEqual([]);
    expect(frames[5]?.economy.materials).toBe(10);
    expect(frames[6]?.economy.materials).toBe(13);
    expect(frames[6]?.builds.filter(({ value }) => value.assetClass === 'AnsibleHub').map(({ value }) => value.source))
      .toEqual([{ kind: 'independent', site: 'barnard-b' }, { kind: 'independent', site: 'ross-128-b' }]);
  });
});