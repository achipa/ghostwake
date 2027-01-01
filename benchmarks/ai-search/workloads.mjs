import { readFileSync } from 'node:fs';
import { dawnOfWormholeTravel } from '../../packages/sim-core/dist/levels/wormhole-mission.js';
import { createHiddenStrike } from '../../packages/sim-core/dist/levels/hidden-strike/index.js';
import { mission03Variant, welcomeToTheNeighborhood } from '../../packages/sim-core/dist/scenarios/mission-03-welcome-to-the-neighborhood.js';
import { EXOPLANET_MESH_10, EXOPLANET_SITES } from '../../packages/sim-core/dist/scenarios/exoplanet-mesh-10.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../fixtures/hidden-strike/${name}.json`, import.meta.url)));

export function shippedWorkloads() {
  const dawn = dawnOfWormholeTravel();
  const neighborhood = welcomeToTheNeighborhood();
  const opening = createHiddenStrike(fixture('scenario'), fixture('replays'));
  const golden = fixture('replays').mainRuns[0];
  return [
    authored('dawn', dawn.getVariant(dawn.variantIds[0]), dawn.publicRules, [
      { kind: 'Move', tick: 1, unitId: 'scanner-1', site: dawn.publicRules.edges[0][1] },
      { kind: 'Move', tick: 4, unitId: 'scanner-1', site: 'earth' },
      { kind: 'Transmit', tick: 5, unitId: 'scanner-1', receiverId: 'earth-hub' },
    ]),
    authored('hidden-strike', opening.getVariant(golden.variant), opening.publicRules,
      opening.expandReplayDraft([golden.recon, 'escort', 'hold-earth'], golden.reconSite)),
    authored('neighborhood', mission03Variant(0), neighborhood.publicRules, []),
  ];
}

function authored(name, { setup, orders, evaluateTerminal }, rules, player) {
  return { name, input: { setup, orders: { player, ai: orders }, evaluateTerminal }, rules };
}

const economy = { initialMaterials: 100, incomeByTick: {}, workforcePerTick: 20 };
const baseRules = {
  setupTick: 0, hubRangeHops: 0, movementCooldowns: false, passiveScanning: true,
  scanMinimumByDwell: { standard: [4, 3, 2, 1], Scanner: [3, 2, 1] },
  classes: {}, jobs: {}, templates: [], economy, buildOutputIds: {},
};

export function synthetic(name, systems, ticks, count, orderCount, { graphWork = false } = {}) {
  const sites = Array.from({ length: systems }, (_, i) => EXOPLANET_SITES[i] ?? `bench-site-${i}`);
  const edges = [...EXOPLANET_MESH_10];
  for (let i = 10; i < systems; i++) edges.push([sites[i === 10 ? 9 : i - 1], sites[i]]);
  const hulls = Array.from({ length: count - 2 }, (_, i) => ({
    id: `hull-${String(i).padStart(3, '0')}`, assetClass: 'SCANNER', faction: i % 2 ? 'ai' : 'player',
    site: sites[(i >> 1) % (graphWork ? Math.min(10, systems) : systems)],
  }));
  const hubs = ['player', 'ai'].map((faction) => ({
    id: `${faction}-hub`, assetClass: 'ANSIBLE_HUB', faction, site: 'earth', mark: 1,
  }));
  const rules = { ...baseRules, sites, edges, lastTick: ticks, ...(graphWork && { convergenceTick: ticks }) };
  const setup = { ...rules, resources: { player: economy, ai: economy }, initialAssets: [...hubs, ...hulls] };
  const orders = { player: [], ai: [] };
  // Tick 4 always delivers two buffers with colocated opposing contacts. Any remaining orders
  // alternate between moving out and moving back, with legal distinct slots.
  for (const hull of hulls.slice(0, 2)) {
    orders[hull.faction].push({ kind: 'Transmit', unitId: hull.id, receiverId: `${hull.faction}-hub`, tick: 4 });
  }
  let remaining = orderCount - 2;
  const positions = new Map(hulls.map(({ id, site }) => [id, site]));
  for (let tick = 5; tick <= ticks && remaining > 0; tick++) {
    for (const { id, faction, site: home } of hulls) {
      if (remaining <= 0) break;
      const current = positions.get(id);
      const neighbor = edges.find((edge) => edge.includes(current)).find((site) => site !== current);
      const site = current === home ? neighbor : home;
      orders[faction].push({ kind: 'Move', unitId: id, site, tick });
      positions.set(id, site);
      remaining--;
    }
  }
  if (remaining !== 0) throw new Error(`Cannot schedule ${orderCount} orders in ${name}`);
  return { name, rules, input: { setup, orders } };
}

export function matrix() {
  return [
    synthetic('base', 10, 25, 16, 32, { graphWork: true }),
    ...[30, 100].map((n) => synthetic(`systems-${n}`, n, 25, 16, 32, { graphWork: true })),
    ...[75, 150].map((n) => synthetic(`ticks-${n}`, 10, n, 16, 32, { graphWork: true })),
    ...[48, 128].map((n) => synthetic(`assets-${n}`, 10, 25, n, 32, { graphWork: true })),
    ...[2, 128, 250].map((n) => synthetic(`orders-${n}`, 10, 25, 16, n, { graphWork: true })),
    synthetic('planning-target', 30, 75, 48, 256),
    synthetic('stress', 100, 150, 128, 1024),
  ];
}

export function alternatives(input) {
  const tick = input.setup.lastTick;
  const unitId = 'hull-000';
  return Array.from({ length: 16 }, (_, index) => {
    // Four binary choices late in the epoch. Wait versus Scan has distinct visibility
    // semantics even with passive scanning enabled, and does not change movement legality.
    const tail = Array.from({ length: 4 }, (_, bit) => ({
      kind: index & (1 << bit) ? 'Scan' : 'Wait', tick: tick - bit, unitId,
    }));
    return { ...input, orders: { ...input.orders, player: [...input.orders.player, ...tail] } };
  });
}
