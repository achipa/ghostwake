import type { ResolveEpoch } from '../contracts.js';
import { isHull, scanReading, workforceCapacity } from '../model.js';
import type {
  Action, Asset, AssetStats, BuildOrder, ChartReport, EngineEvent, EntityId, Faction, JobState, Order, OrderIssue, OrderSlot, PathStep,
  Sample, SiteId, Snapshot, Tick,
} from '../model.js';
import { hullIdOf, hullStats, makeShipBlueprint } from '../rules.js';
import { monsterOrders } from '../ai/monsters.js';
import { validateSetup } from '../validate.js';
import { byId, bySite, compare, factions, identity, resolveCombat } from './combat.js';

const slotsFor = (order: Order): OrderSlot => order.kind === 'Build' ? { kind: 'build', outputId: order.outputId }
  : { kind: order.kind === 'Stance' ? 'stance' : 'action', tick: order.tick, unitId: order.unitId };

export const resolveEpoch: ResolveEpoch = ({ setup, orders, evaluateTerminal, lockedDeliveries = [] }) => {
  validateSetup(setup);
  const assets = new Map(setup.initialAssets.map(asset => [asset.id, { ...asset }]));
  const zeroEconomy: import('../model.js').EconomyRules = { initialMaterials: 0, incomeByTick: {}, workforcePerTick: 0 };
  const economy = (faction: Faction) => setup.resources[faction] ?? zeroEconomy;
  const materials = {
    player: economy('player').initialMaterials, ai: economy('ai').initialMaterials,
    monsters: economy('monsters').initialMaterials,
  };
  const people = {
    player:economy('player').initialPeople,
    ai:economy('ai').initialPeople,
    monsters:economy('monsters').initialPeople,
  };
  const jobs = { player: new Map<EntityId, JobState>(), ai: new Map<EntityId, JobState>(), monsters: new Map<EntityId, JobState>() };
  const buildSites = new Map<EntityId, SiteId>();
  const reservedIds = new Set(assets.keys());
  const paths = new Map<EntityId, PathStep[]>();
  const buffers = new Map<EntityId, Sample[]>();
  const pendingCharts = new Map<EntityId, ChartReport[]>();
  const yardSightings = {
    player: new Map<string, Tick>(), ai: new Map<string, Tick>(), monsters: new Map<string, Tick>(),
  };
  const yardKey = (id: EntityId, site: SiteId) => JSON.stringify([id,site]);
  const rememberYards = (faction: Faction, samples: readonly Sample[]) => {
    if (!setup.raidUsesSurveyIntel) return;
    for (const sample of samples) for (const contact of sample.detected) {
      if (contact.assetClass !== 'Shipyard' && contact.assetClass !== 'SHIPYARD') continue;
      const key = yardKey(contact.id,sample.site);
      yardSightings[faction].set(key,Math.min(sample.tick,yardSightings[faction].get(key) ?? Infinity));
    }
  };
  for (const delivery of lockedDeliveries) rememberYards(delivery.carrier.faction,delivery.samples);
  const dwell = new Map<EntityId, number>();
  const lastJumpTick = new Map<EntityId, Tick>();
  const edges = new Map<SiteId, Set<SiteId>>();
  for (const [first, second] of setup.edges) {
    for (const [from, to] of [[first, second], [second, first]] as const) {
      const adjacent = edges.get(from) ?? new Set<SiteId>();
      adjacent.add(to);
      edges.set(from, adjacent);
    }
  }
  const inRange = (start: SiteId, end: SiteId, maximumHops = setup.hubRangeHops): boolean => {
    const visited = new Set([start]);
    let frontier = [start];
    for (let hops = 0; hops <= maximumHops && frontier.length; hops++) {
      if (frontier.includes(end)) return true;
      const next: SiteId[] = [];
      for (const site of frontier) for (const neighbor of edges.get(site) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        next.push(neighbor);
      }
      frontier = next;
    }
    return false;
  };
  const distance = (start: SiteId, end: SiteId): number => {
    const visited = new Set([start]);
    let frontier = [start];
    for (let hops = 0; frontier.length; hops++) {
      if (frontier.includes(end)) return hops;
      const next: SiteId[] = [];
      for (const site of frontier) for (const neighbor of edges.get(site) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        next.push(neighbor);
      }
      frontier = next;
    }
    return Infinity;
  };
  const refuelSites = (faction: Faction) => [
    ...(setup.refuelNodes?.[faction] ?? []),
    ...sortedAssets().filter((asset) => asset.faction === faction
      && (asset.assetClass === 'TENDER' || asset.assetClass === 'EXTRACTOR')).map((asset) => asset.site),
  ];
  const snapshots: Snapshot[] = [];
  const events: EngineEvent[] = [];
  const orderIssues: OrderIssue[] = [];
  const issue = (faction: Faction, order: Order, code: OrderIssue['code']) => {
    orderIssues.push({ faction, slot: slotsFor(order), tick: order.tick, code });
  };
  const scheduled = {
    player: new Map<Tick, Order[]>(), ai: new Map<Tick, Order[]>(), monsters: new Map<Tick, Order[]>(),
  };
  for (const faction of factions) {
    const seen = new Set<string>();
    for (const order of orders[faction] ?? []) {
      if (!Number.isInteger(order.tick) || order.tick <= setup.setupTick || order.tick > setup.lastTick) {
        issue(faction, order, 'invalid-tick');
        continue;
      }
      const slot = JSON.stringify(slotsFor(order));
      if (seen.has(slot)) {
        issue(faction, order, 'duplicate-slot');
        continue;
      }
      seen.add(slot);
      const atTick = scheduled[faction].get(order.tick) ?? [];
      atTick.push(order);
      scheduled[faction].set(order.tick, atTick);
    }
  }
  const sortedAssets = () => [...assets.values()].sort(byId);
  const sortedJobs = (faction: Faction) => [...jobs[faction].values()].sort((left, right) => compare(left.order.outputId, right.order.outputId));
  const capacity = (faction: Faction) => workforceCapacity(economy(faction).workforcePerTick, assets.values(), faction);
  const frame = (faction: Faction, workforceUsed: number) => ({
    materials: materials[faction], workforceUsed, workforceTotal: capacity(faction),
    ...(people[faction] !== undefined && {people:people[faction]}),
  });
  const snapshot = (tick: Tick, workforce: Readonly<Record<Faction, number>>): Snapshot => ({
    tick, assets: sortedAssets(),
    economy: {
      player: frame('player', workforce.player), ai: frame('ai', workforce.ai),
      monsters: frame('monsters', workforce.monsters),
    },
    jobs: { player: sortedJobs('player'), ai: sortedJobs('ai'), monsters: sortedJobs('monsters') },
  });
  const buildSite = (order: BuildOrder) => order.source.kind === 'independent' ? order.source.site : assets.get(order.source.yardId)?.site;
  const compareJobs = (left: BuildOrder, right: BuildOrder) => compare(
    buildSites.get(left.outputId) ?? buildSite(left) ?? '', buildSites.get(right.outputId) ?? buildSite(right) ?? '',
  ) || compare(left.outputId, right.outputId);
  const activeJobs = () => factions.flatMap(faction => sortedJobs(faction).filter(job => job.status === 'active').map(job => ({ faction, job })));
  const recordJob = (kind: 'job-started' | 'job-completed' | 'job-cancelled', tick: Tick, faction: Faction, job: JobState) => {
    jobs[faction].set(job.order.outputId, job);
    events.push({ kind, tick, faction, job });
  };
  const recordPositions = (tick: Tick) => {
    for (const asset of assets.values()) if (isHull(asset)) {
      const path = paths.get(asset.id) ?? [];
      path.push({ tick, site: asset.site });
      paths.set(asset.id, path);
    }
  };
  const stats = (asset: Asset): AssetStats => {
    const hullId = hullIdOf(asset.assetClass);
    if (hullId && asset.developmentFactors) return makeShipBlueprint(hullId, asset.developmentFactors).stats;
    const baseline = hullStats(asset.assetClass);
    const configured = setup.classes[asset.assetClass];
    return baseline || configured ? {
      ...baseline, ...configured,
      ...(configured && {spaceAttack:configured.spaceAttack ?? configured.attack}),
    } as AssetStats : {
      signature:3 as const, attack:0, armor:0, defense:3, domain:asset.domain ?? 'IN_SPACE',
    };
  };
  recordPositions(setup.setupTick);
  snapshots.push(snapshot(setup.setupTick, { player: 0, ai: 0, monsters: 0 }));

  const engaged = new Set<EntityId>();
  const combatWounds = setup.persistentCombatDamage ? new Map<EntityId, number>() : undefined;
  const engageOnSpawn = (asset: Asset) => {
    if (setup.automaticEngage && isHull(asset) && stats(asset).attack > 0) engaged.add(asset.id);
  };
  for (const asset of assets.values()) engageOnSpawn(asset);
  for (let tick = setup.setupTick + 1; tick <= setup.lastTick; tick++) {
    const workforce = { player: 0, ai: 0, monsters: 0 };
    const active = activeJobs().sort((left, right) => compareJobs(left.job.order, right.job.order));
    for (const { faction, job } of active) {
      const { order } = job;
      if (job.completionTick === tick) {
        const site = buildSites.get(order.outputId)!;
        const asset = {
          id:order.outputId, assetClass:order.assetClass, faction, site,
          ...(order.mark !== undefined && {mark:order.mark}),
          ...(order.developmentFactors !== undefined && {developmentFactors:order.developmentFactors}),
          ...(order.domain !== undefined && {domain:order.domain}),
        };
        assets.set(asset.id, asset);
        engageOnSpawn(asset);
        recordJob('job-completed', tick, faction, { ...job, status: 'completed' });
      } else {
        workforce[faction] += setup.jobs[order.assetClass]!.workforce;
      }
    }
    const current = factions.flatMap(faction => (scheduled[faction].get(tick) ?? []).map(order => ({ faction, order })));
    if (setup.convergenceTick !== undefined) {
      const previousMoves = events.filter((event): event is Extract<EngineEvent, { kind: 'move' }> =>
        event.kind === 'move' && event.tick === tick - 1);
      for (const order of monsterOrders(tick, assets, edges, previousMoves, (asset) => {
        const lastJump = lastJumpTick.get(asset.id);
        return lastJump === undefined || tick > lastJump + (stats(asset).cooldown ?? 0);
      }, setup.convergenceTick)) current.push({ faction: 'monsters', order });
    }
    const starts = current.flatMap(({ faction, order }) => order.kind === 'Build' ? [{ faction, order }] : []);
    const occupied = new Set(active.flatMap(({ job }) => job.completionTick > tick && job.order.source.kind === 'yard' ? [job.order.source.yardId] : []));
    for (const faction of factions) {
      materials[faction] += economy(faction).incomeByTick[tick] ?? 0;
      if (people[faction] !== undefined) people[faction]! += economy(faction).peopleIncomeByTick?.[tick] ?? 0;
    }
    for (const { faction, order } of starts.sort((left, right) => compareJobs(left.order, right.order))) {
      const rule = setup.jobs[order.assetClass];
      const source = order.source;
      const yard = source.kind === 'yard' ? assets.get(source.yardId) : undefined;
      const site = buildSite(order);
      const validSource = rule && (source.kind === 'yard'
        ? 'yard' in rule && rule.yard === source.yardId
          && (yard?.assetClass === 'Shipyard' || yard?.assetClass === 'SHIPYARD') && yard.faction === faction
        : 'independent' in rule && rule.sites.includes(source.site)
          && (!rule.requiresAsset || [...assets.values()].some((asset) =>
            asset.faction === faction && asset.site === source.site && asset.assetClass === rule.requiresAsset!.assetClass
            && (rule.requiresAsset!.domain === undefined || asset.domain === rule.requiresAsset!.domain))));
      if (!rule || !validSource || site === undefined || !rule.startTicks.includes(tick) || reservedIds.has(order.outputId)) {
        issue(faction, order, 'illegal-job');
      } else if (source.kind === 'yard' && occupied.has(source.yardId)) {
        issue(faction, order, 'yard-occupied');
      } else if (materials[faction] < rule.materials) {
        issue(faction, order, 'materials');
      } else if (workforce[faction] + rule.workforce > capacity(faction)) {
        issue(faction, order, 'workforce');
      } else if (people[faction] !== undefined
        && people[faction]! < (rule.people ?? hullStats(order.assetClass)?.peopleCost ?? 0)) {
        issue(faction, order, 'people');
      } else {
        materials[faction] -= rule.materials;
        if (people[faction] !== undefined) people[faction]! -= rule.people ?? hullStats(order.assetClass)?.peopleCost ?? 0;
        workforce[faction] += rule.workforce;
        buildSites.set(order.outputId, site);
        reservedIds.add(order.outputId);
        if (source.kind === 'yard') occupied.add(source.yardId);
        recordJob('job-started', tick, faction, { order, completionTick: tick + rule.duration, status: 'active' });
      }
    }

    if (!setup.persistentStances) {
      engaged.clear();
      if (setup.automaticEngage) for (const asset of assets.values()) engageOnSpawn(asset);
    }
    const actions = new Map<EntityId, Action>();
    for (const { faction, order } of current) {
      if (order.kind === 'Build') continue;
      const asset = assets.get(order.unitId);
      if (!asset || asset.faction !== faction) continue;
      if (!isHull(asset)) {
        if (order.kind !== 'Wait') issue(faction, order, 'invalid-action');
      } else if (order.kind === 'Stance') {
        if (order.stance === 'Engage' && stats(asset).attack > 0) engaged.add(asset.id);
        else engaged.delete(asset.id);
      } else {
        actions.set(asset.id, order);
      }
    }
    for (const { faction, order } of current) {
      if (order.kind !== 'DeployColony') continue;
      const asset = assets.get(order.unitId);
      const valid = asset?.faction === faction && hullIdOf(asset.assetClass) === 'TENDER' && asset.site !== 'earth'
        && ![...assets.values()].some((candidate) => candidate.site === asset.site
          && candidate.faction === 'player' && (candidate.assetClass === 'Habitat' || candidate.assetClass === 'HABITAT'));
      if (!valid) {
        issue(faction, order, 'invalid-action');
        continue;
      }
      const habitat: Asset = {
        id: `habitat-${asset.id}`, assetClass: 'HABITAT', faction: 'player', site: asset.site,
        domain: 'ON_WORLD', workforce: asset.workforce ?? 3,
      };
      assets.delete(asset.id);
      assets.set(habitat.id, habitat);
      reservedIds.add(habitat.id);
      actions.delete(asset.id);
      events.push({ kind: 'deploy', tick, tender: identity(asset), habitat });
    }
    const moves: Extract<EngineEvent, { kind: 'move' }>[] = [];
    const moving = sortedAssets().filter((asset) => actions.get(asset.id)?.kind === 'Move');
    moving.sort((left, right) => (stats(right).initiative ?? 0) - (stats(left).initiative ?? 0) || byId(left, right));
    for (const asset of moving) {
      const action = actions.get(asset.id);
      if (action?.kind !== 'Move') continue;
      const route = action.route ?? [action.site];
      const cooldown = stats(asset).cooldown ?? 0;
      const lastJump = lastJumpTick.get(asset.id);
      if (setup.movementCooldowns !== false && lastJump !== undefined && tick <= lastJump + cooldown) {
        issue(asset.faction, { ...action, tick, unitId: asset.id }, 'invalid-move');
        continue;
      }
      if (route.length === 0 || (route.length > 1 && cooldown !== -1)
        || route.some((site, index) => !edges.get(index === 0 ? asset.site : route[index - 1]!)?.has(site))) {
        issue(asset.faction, { ...action, tick, unitId: asset.id }, 'invalid-move');
        continue;
      }
      const destination = route.at(-1)!;
      const fuelRange = stats(asset).fuelRange;
      if (setup.refuelNodes !== undefined && fuelRange !== undefined
        && !refuelSites(asset.faction).some((site) => distance(destination, site) <= fuelRange)) {
        issue(asset.faction, { ...action, tick, unitId: asset.id }, 'invalid-move');
        continue;
      }
      assets.set(asset.id, { ...asset, site: destination });
      lastJumpTick.set(asset.id, tick);
      moves.push({ kind: 'move', tick, unit: identity(asset), from: asset.site, to: destination });
    }
    events.push(...moves.sort((left, right) => compare(left.to, right.to) || byId(left.unit, right.unit)));
    recordPositions(tick);

    const localAssets = sortedAssets().sort(bySite);
    const sensors = new Map<EntityId, { sample: Sample; engage: boolean; raid: boolean }>();
    for (const asset of localAssets) {
      if (!isHull(asset)) continue;
      const action = actions.get(asset.id);
      const raid = action?.kind === 'Raid';
      const moved = moves.some((move) => move.unit.id === asset.id);
      const transmitting = action?.kind === 'Transmit';
      if (raid && setup.automaticEngage && stats(asset).attack > 0) engaged.add(asset.id);
      const engage = engaged.has(asset.id);
      if (raid && !engage) issue(asset.faction, { kind: 'Raid', tick, unitId: asset.id }, 'invalid-action');
      if ((action?.kind !== 'Scan' && !(raid && engage) && !(setup.passiveScanning !== false && !moved && !transmitting))
        || moved || transmitting || (setup.scanSites && !setup.scanSites.includes(asset.site))) {
        dwell.delete(asset.id);
        continue;
      }
      const automatic = setup.passiveScanning !== false && action?.kind !== 'Scan' && !raid;
      const scanBonus = stats(asset).scanEfficiencyBonus ?? 0;
      const { depth, minimumSignature } = scanReading(setup, asset.assetClass, dwell.get(asset.id) ?? 0, automatic, scanBonus);
      if (minimumSignature === undefined) continue;
      dwell.set(asset.id, depth);
      const effectiveSignature = (target: Asset) => Math.min(4, stats(target).signature
        + Number(actions.get(target.id)?.kind === 'Transmit'
          || (target.assetClass === 'CARRIER'
            && [...actions.values()].some((action) => action.kind === 'Transmit' && action.receiverId === target.id)))) as 1 | 2 | 3 | 4;
      const detected = localAssets.filter(target => target.site === asset.site && target.faction !== asset.faction
        && (automatic
          ? depth >= Math.max(1, 5 - effectiveSignature(target) + Number(target.domain === 'ON_WORLD') - scanBonus)
          : effectiveSignature(target) >= minimumSignature)).map(identity);
      const sample: Sample = { tick, observer: identity(asset), site: asset.site, minimumSignature, detected };
      const buffer = buffers.get(asset.id) ?? [];
      buffer.push(sample);
      buffers.set(asset.id, buffer);
      sensors.set(asset.id, { sample, engage, raid });
      events.push({ kind: 'sample', ...sample });
    }

    // Arrival contacts are for weapons only; they never enter a ship's survey buffer.
    if (setup.arrivalCombat) for (const asset of localAssets) {
      if (!isHull(asset) || asset.faction === 'monsters' || !engaged.has(asset.id)
        || !moves.some(({to}) => to === asset.site)) continue;
      const detected = localAssets.filter((target) => target.site === asset.site && target.faction !== asset.faction && isHull(target)).map(identity);
      if (detected.length) sensors.set(asset.id, {
        sample: { tick, observer: identity(asset), site: asset.site, minimumSignature: 1, detected }, engage: true, raid: false,
      });
    }
    if (setup.automaticEngage) for (const asset of localAssets) {
      if (!isHull(asset) || !engaged.has(asset.id)) continue;
      if (asset.faction === 'monsters' && moves.some((move) => move.unit.id === asset.id)) continue;
      const detected = localAssets.filter((target) => target.site === asset.site
        && target.faction !== asset.faction && isHull(target)).map(identity);
      if (!detected.length) continue;
      sensors.set(asset.id, {
        sample: { tick, observer: identity(asset), site: asset.site, minimumSignature: 1, detected },
        engage: true, raid: sensors.get(asset.id)?.raid ?? false,
      });
    }
    const { combat, kills } = resolveCombat(tick, localAssets, sensors, stats,
      (faction,yard) => (yardSightings[faction].get(yardKey(yard.id,yard.site)) ?? Infinity) < tick,
      setup.minimumVolleyDamage !== false, setup.arrivalCombat, combatWounds);
    events.push(...combat, ...kills.map((kill) => {
      const path = paths.get(kill.victim.id);
      return setup.arrivalCombat && path && kill.victim.faction === 'player' && kill.victim.assetClass === 'Scanner'
        ? { ...kill, victimPath: path.slice() } : kill;
    }));
    for (const { victim } of kills) {
      assets.delete(victim.id);
      combatWounds?.delete(victim.id);
      buffers.delete(victim.id);
      paths.delete(victim.id);
      dwell.delete(victim.id);
    }
    for (const { faction, job } of activeJobs().sort((left, right) => compareJobs(left.job.order, right.job.order))) {
      const { source } = job.order;
      if (source.kind === 'yard' && !assets.has(source.yardId)) recordJob('job-cancelled', tick, faction, { ...job, status: 'cancelled' });
    }

    const receiversInUse = new Set<EntityId>();
    for (const carrier of localAssets) {
      const action = actions.get(carrier.id);
      if (action?.kind !== 'Transmit' || !assets.has(carrier.id)) continue;
      if (setup.transmitDisabledFor?.includes(carrier.id)) {
        issue(carrier.faction, { ...action, tick, unitId: carrier.id }, 'invalid-action');
        continue;
      }
      const receiver = assets.get(action.receiverId);
      const carrierReceiver = receiver?.assetClass === 'CARRIER';
      const ansibleRange = receiver?.mark !== undefined && receiver.mark > 1
        ? stats(receiver).receptionRadius ?? setup.hubRangeHops
        : 0;
      if (!receiver || receiver.faction !== carrier.faction
        || (receiver.assetClass !== 'AnsibleHub' && receiver.assetClass !== 'ANSIBLE_HUB' && !carrierReceiver)
        || (carrierReceiver && moves.some((move) => move.unit.id === receiver.id))
        || !inRange(carrier.site, receiver.site, carrierReceiver ? 1 : ansibleRange)) {
        issue(carrier.faction, { ...action, tick, unitId: carrier.id }, 'invalid-receiver');
        continue;
      }
      if (receiversInUse.has(receiver.id)) {
        issue(carrier.faction, { ...action, tick, unitId: carrier.id }, 'receiver-busy');
        continue;
      }
      receiversInUse.add(receiver.id);
      const samples = buffers.get(carrier.id);
      if (!samples?.length) continue;
      if (setup.routeChartOnTransmit) {
        for (const report of pendingCharts.get(carrier.id) ?? []) events.push({ kind:'chart', ...report, tick });
        pendingCharts.delete(carrier.id);
      }
      events.push({ kind: 'delivery', tick, carrier: identity(carrier), endpoint: carrier.site, receiver, path: paths.get(carrier.id)!.slice(), samples });
      rememberYards(carrier.faction,samples);
      buffers.delete(carrier.id);
    }

    const earth = setup.explorationEarth;
    if (earth) for (const move of moves) {
      if (move.unit.faction !== 'player' || move.to !== earth || !assets.has(move.unit.id)) continue;
      const path = paths.get(move.unit.id)!.slice(0, -1);
      let departure = path.length;
      while (departure > 0 && path[departure - 1]!.site !== earth) departure--;
      const visits = new Map<SiteId, PathStep>();
      const firstAwayTick = path[departure]?.tick ?? tick;
      for (const event of events) {
        if (event.kind === 'sample' && event.observer.id === move.unit.id && event.tick >= firstAwayTick && !visits.has(event.site)) {
          visits.set(event.site, {site:event.site,tick:event.tick});
        }
      }
      for (const visit of visits.values()) {
        const chartEdges = setup.edges.filter((edge) => edge.includes(visit.site));
        const report = { tick, returnTick:tick, site:earth, carrier:move.unit, visit, edges:chartEdges };
        if (setup.routeChartOnTransmit) {
          const pending = pendingCharts.get(move.unit.id) ?? [];
          pending.push(report);
          pendingCharts.set(move.unit.id,pending);
        } else events.push({ kind:'chart', ...report });
      }
    }

    const settled = snapshot(tick, workforce);
    snapshots.push(settled);
    const terminal = evaluateTerminal?.({ snapshots: snapshots.slice(), events: events.slice() }, settled);
    if (terminal) {
      if (terminal.kind === 'earth-lost') events.push({ kind: 'capture', ...terminal.capture });
      return { snapshots, events, orderIssues, outcome: {
        kind: terminal.kind, tick, ...('cause' in terminal && { cause: terminal.cause }),
      } };
    }
  }
  return { snapshots, events, orderIssues, outcome: { kind: 'plan', tick: setup.lastTick } };
};