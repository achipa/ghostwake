import type { FactionView, PreviewFrame, SessionState, SiteId, Tick } from '@ghostwake/sim-core/client';

const sites: readonly SiteId[] = ['Home', 'Fork', 'Glass', 'Reed', 'Anvil', 'Loom'];

export const shellView: FactionView = {
  faction: 'player',
  rules: {
    setupTick: 0,
    lastTick: 18,
    sites,
    edges: [['Home', 'Fork'], ['Fork', 'Glass'], ['Fork', 'Reed'], ['Glass', 'Anvil'], ['Reed', 'Loom']],
    hubRangeHops: 2,
    passiveScanning: false,
    scanMinimumByDwell: {standard:[4,3,2,1],Scanner:[3,2,1]},
    classes: {
      Scout: { signature: 1, attack: 0, armor: 0, defense: 1 },
      Scanner: { signature: 2, attack: 0, armor: 0, defense: 2 },
      Interceptor: { signature: 2, attack: 4, armor: 1, defense: 3 },
      Shipyard: { signature: 3, attack: 0, armor: 0, defense: 4 },
      AnsibleHub: { signature: 3, attack: 0, armor: 0, defense: 3 },
      Habitat: { signature: 3, attack: 0, armor: 0, defense: 3 },
      Dreadnought: { signature: 4, attack: 6, armor: 4, defense: 4 },
    },
    economy: { initialMaterials: 10, incomeByTick: { 6: 3 }, workforcePerTick: 2 },
    jobs: {
      Interceptor: { materials: 5, workforce: 2, duration: 2, yard: 'home-yard', startTicks: [1, 3, 6, 8] },
      AnsibleHub: { materials: 3, workforce: 1, duration: 2, independent: true, sites: ['Glass', 'Reed'], startTicks: [6, 8] },
    },
    buildOutputIds: { Interceptor: ['defender', 'reserve'], Scanner: [], AnsibleHub: ['forward-hub'], Habitat: [] },
    templates: [
      { id: 'short-recon', label: 'Short recon', requiresSite: true, sites: ['Anvil', 'Loom'] },
      { id: 'hold-home', label: 'Hold Home', requiresSite: false, sites: [] },
      { id: 'raid-12', label: 'Raid at tick 12', requiresSite: true, sites: ['Anvil', 'Loom'] },
    ],
  },
  initial: {
    tick: 0,
    scanCeilings: { Home: 1 },
    ownAssets: [
      { id: 'home-hub', assetClass: 'AnsibleHub', faction: 'player', site: 'Home' },
      { id: 'home-yard', assetClass: 'Shipyard', faction: 'player', site: 'Home' },
      { id: 'recon', assetClass: 'Scanner', faction: 'player', site: 'Home' },
    ],
    jobs: [],
    economy: { materials: 10, workforceUsed: 0, workforceTotal: 2 },
  },
  settledFrames: [],
  facts: [],
  echo: null,
  outcome: { kind: 'plan', tick: 0 },
};

function openingFrame(tick: Tick): PreviewFrame {
  const { initial, rules } = shellView;
  const interceptor = rules.jobs.Interceptor;
  return {
    ...initial,
    tick,
    scanDwell: {},
    scanMinimums: {},
    economy: {
      ...initial.economy,
      materials: initial.economy.materials + (tick >= 6 ? (rules.economy.incomeByTick[6] ?? 0) : 0),
    },
    units: tick === 0 ? [] : [{
      unitId: 'recon',
      assetClass: 'Scanner',
      actions: [
        { value: { kind: 'Wait' }, issue: null },
        { value: { kind: 'Scan' }, issue: null },
        { value: { kind: 'Move', site: 'Fork' }, issue: null },
        { value: { kind: 'Transmit', receiverId: 'home-hub' }, issue: null },
      ],
      stances: [
        { value: 'Passive', issue: null },
        { value: 'Engage', issue: null },
      ],
    }],
    builds: [
      ...(interceptor?.startTicks.includes(tick) ? rules.buildOutputIds.Interceptor.map((outputId) => ({
        value: { kind: 'Build' as const, tick, assetClass: 'Interceptor' as const, outputId,
          source: { kind: 'yard' as const, yardId: 'home-yard' } },
        issue: null,
      })) : []),
      ...(rules.jobs.AnsibleHub?.startTicks.includes(tick) ? rules.jobs.AnsibleHub.sites.map((site) => ({
        value: { kind: 'Build' as const, tick, assetClass: 'AnsibleHub' as const, outputId: 'forward-hub',
          source: { kind: 'independent' as const, site } },
        issue: null,
      })) : []),
    ],
  };
}

export const shellState: SessionState = {
  attempt: 1,
  tick: 0,
  view: shellView,
  draft: [],
  preview: {
    frames: Array.from({ length: shellView.rules.lastTick + 1 }, (_, tick) => openingFrame(tick)),
    issues: [],
    canResolve: true,
  },
};