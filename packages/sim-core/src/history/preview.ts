import type { FactionView, KnownFrame, PlanIssue, PlayerBuildClass, PreviewFrame } from '../client.js';
import { chartAt, isPlayerBuildClass } from '../client.js';
import { isHull as hullClass, scanReading, siteName, workforceCapacity } from '../model.js';
import { hullIdOf, hullStats, makeShipBlueprint } from '../rules.js';
import type { PreviewKnown } from '../contracts.js';
import type { Action, Asset, AssetIdentity, AssetStats, BuildOrder, Draft, EntityId, HullClass, Order, OrderSlot, Sample, Signature, SiteId, Tick } from '../model.js';
import { immutableCopy, ordinal, scanCeilings } from './ledger.js';

const slotOf = (order: Order): OrderSlot => order.kind === 'Build' ? { kind: 'build', outputId: order.outputId }
  : { kind: order.kind === 'Stance' ? 'stance' : 'action', tick: order.tick, unitId: order.unitId };
const slotKey = (order: Order) => JSON.stringify(slotOf(order));
const byId = (left: AssetIdentity, right: AssetIdentity) => ordinal(left.id, right.id);
type Hull = Asset & { assetClass: HullClass };
const isHull = (asset: Asset): asset is Hull =>
  hullClass(asset);
const sameAsset = (asset: Asset | undefined, identity: AssetIdentity, site: SiteId) =>
  asset?.id === identity.id && asset.faction === identity.faction && asset.assetClass === identity.assetClass && asset.site === site;
const actionSlot = (tick: Tick, unitId: string): OrderSlot => ({ kind: 'action', tick, unitId });

function simulate(view: FactionView, draft: Draft, charts: ReadonlyMap<Tick, ReturnType<typeof neighborsOf>>, collectOptions = false) {
  const { faction, rules, initial, facts } = view;
  const issues: PlanIssue[] = [];
  const scheduled = new Map<Tick, Order[]>();
  const seen = new Set<string>();
  const issue = (order: Order, message: string, code: PlanIssue['code'] = 'invalid-order') =>
    issues.push({ code, message, tick: order.tick, slot: slotOf(order), factId: null });
  for (const order of draft) {
    const key = slotKey(order);
    if (!Number.isInteger(order.tick) || order.tick <= initial.tick || order.tick > rules.lastTick) {
      issue(order, 'Orders must be on playable ticks.');
    } else if (seen.has(key)) {
      issue(order, 'Only one order is allowed in this slot.');
    } else {
      seen.add(key);
      const current = scheduled.get(order.tick) ?? [];
      current.push(order);
      scheduled.set(order.tick, current);
    }
  }

  const assets = new Map(initial.ownAssets.map((asset) => [asset.id, asset]));
  const firstSeen = new Map(initial.ownAssets.map((asset) => [asset.id, initial.tick]));
  const jobs = new Map(initial.jobs.map((job) => [job.order.outputId, job]));
  const reserved = new Set([...assets.keys(), ...jobs.keys()]);
  const buffers = new Map<string, Tick[]>();
  const deliveries = facts.flatMap((fact) => fact.kind === 'delivery' ? [{ id: fact.id, ...fact.delivery }] : []);
  const kills = facts.filter((fact) => fact.kind === 'kill');
  const reports = facts.filter((fact) => fact.kind === 'chart');
  const frames: { known: KnownFrame; scanDwell: Record<string, number>; scanMinimums: Readonly<Partial<Record<EntityId, Signature>>>;
    units: { asset: Hull; actions: Action[] }[]; builds: BuildOrder[] }[] =
    [{ known: initial, scanDwell: {}, scanMinimums: {}, units: [], builds: [] }];
  const buildSite = (order: BuildOrder) => order.source.kind === 'independent' ? order.source.site : assets.get(order.source.yardId)?.site;
  const inRange = (neighbors: ReturnType<typeof neighborsOf>, start: SiteId, end: SiteId, remaining: number, visited = new Set<SiteId>()): boolean => {
    if (start === end) return true;
    if (remaining <= 0) return false;
    const nextVisited = new Set(visited).add(start);
    return (neighbors.get(start) ?? []).some((next) => !nextVisited.has(next) && inRange(neighbors, next, end, remaining - 1, nextVisited));
  };
  const locked = (factId: string, tick: Tick, slot: OrderSlot, message: string) =>
    issues.push({ code: 'locked-fact', tick, slot, factId, message });
  const jobRule = (assetClass: BuildOrder['assetClass']) =>
    isPlayerBuildClass(assetClass) ? rules.jobs[assetClass] : undefined;
  let materials = initial.economy.materials;
  let availablePeople = initial.economy.people;
  const engaged = new Set<string>();
  const lastJumpTick = new Map<EntityId, Tick>();
  const stats = (asset: Asset): AssetStats => {
    const hullId = hullIdOf(asset.assetClass);
    if (hullId && asset.developmentFactors) return makeShipBlueprint(hullId, asset.developmentFactors).stats;
    return { ...(hullStats(asset.assetClass) ?? {}), ...rules.classes[asset.assetClass] } as NonNullable<ReturnType<typeof hullStats>>;
  };
  const engageOnSpawn = (asset: Asset) => {
    if (rules.automaticEngage && isHull(asset)
      && (rules.classes[asset.assetClass] ?? hullStats(asset.assetClass))!.attack > 0) engaged.add(asset.id);
  };
  for (const asset of assets.values()) engageOnSpawn(asset);

  for (let tick = initial.tick + 1; tick <= rules.lastTick; tick++) {
    const neighbors = charts.get(tick)!;
    const current = scheduled.get(tick) ?? [];
    const occupied = new Set<string>();
    let workforceUsed = 0;
    for (const job of jobs.values()) {
      if (job.status !== 'active') continue;
      const { order } = job;
      if (job.completionTick === tick) {
        const site = buildSite(order);
        if (site !== undefined) {
          const asset = {
            id:order.outputId, assetClass:order.assetClass, faction, site,
            ...(order.mark !== undefined && {mark:order.mark}),
            ...(order.developmentFactors !== undefined && {developmentFactors:order.developmentFactors}),
            ...(order.domain !== undefined && {domain:order.domain}),
          };
          assets.set(asset.id, asset);
          engageOnSpawn(asset);
          firstSeen.set(order.outputId, tick);
        }
        jobs.set(order.outputId, { ...job, status: site === undefined ? 'cancelled' : 'completed' });
      } else {
        workforceUsed += jobRule(order.assetClass)?.workforce ?? 0;
        if (order.source.kind === 'yard') occupied.add(order.source.yardId);
      }
    }
    materials += rules.economy.incomeByTick[tick] ?? 0;
    if (availablePeople !== undefined) availablePeople += rules.economy.peopleIncomeByTick?.[tick] ?? 0;
    const starts = current.filter((order) => order.kind === 'Build').sort((left, right) =>
      ordinal(buildSite(left) ?? '', buildSite(right) ?? '') || ordinal(left.outputId, right.outputId));
    for (const order of starts) {
      const rule = jobRule(order.assetClass);
      const { source } = order;
      const validSource = rule && (source.kind === 'yard'
        ? 'yard' in rule && source.yardId === rule.yard
          && (assets.get(source.yardId)?.assetClass === 'Shipyard' || assets.get(source.yardId)?.assetClass === 'SHIPYARD')
        : 'independent' in rule && rule.sites.includes(source.site) && neighbors.has(source.site)
          && (!rule.requiresAsset || [...assets.values()].some((asset) =>
            asset.faction === faction && asset.site === source.site && asset.assetClass === rule.requiresAsset!.assetClass
            && (rule.requiresAsset!.domain === undefined || asset.domain === rule.requiresAsset!.domain))));
      if (!isPlayerBuildClass(order.assetClass) || !rule || !validSource || !rule.startTicks.includes(tick)
        || !(rules.buildOutputIds[order.assetClass] ?? []).includes(order.outputId) || reserved.has(order.outputId)) {
        issue(order, 'This build is not available at this tick and source.');
      } else if (source.kind === 'yard' && occupied.has(source.yardId)) {
        issue(order, 'This shipyard already has an active job.');
      } else if (materials < rule.materials || workforceUsed + rule.workforce > workforceCapacity(rules.economy.workforcePerTick, assets.values(), faction)) {
        issue(order, 'Not enough materials or workforce for this build.', 'affordability');
      } else if (availablePeople !== undefined
        && availablePeople < (rule.people ?? hullStats(order.assetClass)?.peopleCost ?? 0)) {
        issue(order, 'Not enough people for this build.', 'affordability');
      } else {
        materials -= rule.materials;
        if (availablePeople !== undefined) availablePeople -= rule.people ?? hullStats(order.assetClass)?.peopleCost ?? 0;
        workforceUsed += rule.workforce;
        if (source.kind === 'yard') occupied.add(source.yardId);
        reserved.add(order.outputId);
        jobs.set(order.outputId, { order, completionTick: tick + rule.duration, status: 'active' });
      }
    }

    const beforeActions = [...assets.values()].sort(byId);
    const hubs = beforeActions.filter((asset) =>
      asset.assetClass === 'AnsibleHub' || asset.assetClass === 'ANSIBLE_HUB' || asset.assetClass === 'CARRIER');
    if (!rules.persistentStances) engaged.clear();
    for (const order of current) if (order.kind === 'Stance') {
      const asset = assets.get(order.unitId);
      if (asset && order.stance === 'Engage'
        && (rules.classes[asset.assetClass] ?? hullStats(asset.assetClass))!.attack > 0) engaged.add(order.unitId);
      else engaged.delete(order.unitId);
    }
    const scans = new Map<string, 'Scan' | 'Raid'>();
    const transmissions = new Map<string, string>();
    const receiversInUse = new Set<string>();
    for (const order of current) {
      if (order.kind === 'Build') continue;
      const asset = assets.get(order.unitId);
      if (!asset || !isHull(asset)) {
        issue(order, 'This unit cannot take orders at this tick.');
      } else if (order.kind === 'Move') {
        const route = order.route ?? [order.site];
        const cooldown = stats(asset).cooldown ?? 0;
        const lastJump = lastJumpTick.get(asset.id);
        const doubleHop = cooldown === -1;
        const validRoute = route.length > 0 && (route.length === 1 || doubleHop)
          && route.every((site, index) => (neighbors.get(index === 0 ? asset.site : route[index - 1]!) ?? []).includes(site))
          && (rules.movementCooldowns === false || lastJump === undefined || tick > lastJump + cooldown);
        if (!validRoute) issue(order, 'Moves must follow one adjacent link at the hull drive cadence.');
        else {
          assets.set(asset.id, { ...asset, site: route.at(-1)! });
          lastJumpTick.set(asset.id, tick);
        }
      } else if (order.kind === 'Scan' || order.kind === 'Raid') {
        if (rules.scanSites && !rules.scanSites.includes(asset.site)) {
          issue(order, 'Scan is available only at an exoplanet.');
          continue;
        }
        if (order.kind === 'Raid') {
          if (rules.automaticEngage
            && (rules.classes[asset.assetClass] ?? hullStats(asset.assetClass))!.attack > 0) engaged.add(asset.id);
          if (!engaged.has(asset.id)) { issue(order, rules.automaticEngage ? 'Only armed ships can raid.' : 'Raid requires Engage at the same tick.'); continue; }
        }
        scans.set(asset.id, order.kind);
        const buffer = buffers.get(asset.id) ?? [];
        buffer.push(tick);
        buffers.set(asset.id, buffer);
      } else if (order.kind === 'DeployColony') {
        const canDeploy = hullIdOf(asset.assetClass) === 'TENDER' && asset.site !== 'earth'
          && ![...assets.values()].some((candidate) => candidate.site === asset.site
            && candidate.faction === faction && (candidate.assetClass === 'Habitat' || candidate.assetClass === 'HABITAT'));
        if (!canDeploy) issue(order, 'Deploy Colony requires a Tender at an uncolonized non-Home system.');
        else {
          assets.delete(asset.id);
          assets.set(`habitat-${asset.id}`, {
            id: `habitat-${asset.id}`, assetClass: 'HABITAT', faction, site: asset.site,
            domain: 'ON_WORLD', workforce: asset.workforce ?? 3,
          });
        }
      } else if (order.kind === 'Wait' || !current.some((entry) => entry.kind !== 'Build' && entry.unitId === asset.id)) {
        if (rules.passiveScanning !== false && (!rules.scanSites || rules.scanSites.includes(asset.site))) {
          scans.set(asset.id,'Scan');
          const buffer = buffers.get(asset.id) ?? [];
          buffer.push(tick);
          buffers.set(asset.id, buffer);
        }
      } else if (order.kind === 'Transmit') {
        if (rules.transmitDisabledFor?.includes(asset.id)) {
          issue(order, 'This ship has no Ansible uplink.');
        } else if (!hubs.some((hub) => hub.id === order.receiverId
          && inRange(neighbors, asset.site, hub.site, hub.assetClass === 'CARRIER' ? 1
            : hub.mark !== undefined && hub.mark > 1 ? stats(hub).receptionRadius ?? rules.hubRangeHops : 0))) {
          issue(order, 'Transmit requires a friendly hub within range.');
        } else if (receiversInUse.has(order.receiverId)) {
          issue(order, 'This receiver already has an upload this tick.');
        } else {
          transmissions.set(asset.id, order.receiverId);
          receiversInUse.add(order.receiverId);
        }
      }
    }
    if (rules.passiveScanning !== false) for (const asset of assets.values()) {
      if (!isHull(asset) || scans.has(asset.id) || transmissions.has(asset.id)
        || (rules.scanSites && !rules.scanSites.includes(asset.site))) continue;
      const action = current.find((order) => order.kind !== 'Build' && order.kind !== 'Stance' && order.unitId === asset.id);
      if (action?.kind === 'Move' || action?.kind === 'Transmit' || action?.kind === 'Raid') continue;
      scans.set(asset.id,'Scan');
      const buffer = buffers.get(asset.id) ?? [];
      buffer.push(tick);
      buffers.set(asset.id,buffer);
    }

    const scanDwell: Record<string, number> = Object.create(null);
    const scanMinimums = new Map<EntityId, Signature>();
    const readings: Pick<Sample, 'site' | 'minimumSignature'>[] = [];
    if (collectOptions) for (const asset of assets.values()) {
      if (!scans.has(asset.id)) continue;
      const explicit = current.some((order) => (order.kind === 'Scan' || order.kind === 'Raid') && order.unitId === asset.id);
      const { depth, minimumSignature } = scanReading(rules, asset.assetClass, frames.at(-1)!.scanDwell[asset.id] ?? 0,
        rules.passiveScanning !== false && !explicit, stats(asset).scanEfficiencyBonus ?? 0);
      if (minimumSignature === undefined) continue;
      scanDwell[asset.id] = depth;
      scanMinimums.set(asset.id, minimumSignature);
      readings.push({ site: asset.site, minimumSignature });
    }

    for (const report of reports) {
      const { carrier, visit, site } = report;
      if (tick === visit.tick && (!sameAsset(assets.get(carrier.id), carrier, visit.site)
        || !scans.has(carrier.id))) {
        locked(report.id, tick, actionSlot(tick, carrier.id), 'This plan erases the scan that charted the system.');
      }
      if (tick === (report.returnTick ?? report.tick) && (!sameAsset(assets.get(carrier.id), carrier, site)
        || beforeActions.find((asset) => asset.id === carrier.id)?.site === site)) {
        locked(report.id, tick, actionSlot(tick, carrier.id), 'This plan erases the return that delivered a route chart.');
      }
    }
    for (const delivery of deliveries) {
      const step = delivery.path.find((entry) => entry.tick === tick);
      const carrierSlot = actionSlot(tick, delivery.carrier.id);
      if (step && !sameAsset(assets.get(delivery.carrier.id), delivery.carrier, step.site)) {
        locked(delivery.id, tick, carrierSlot, 'This plan changes the delivered wake path.');
      }
      if (delivery.path[0]?.tick === tick && firstSeen.get(delivery.carrier.id) !== tick) {
        locked(delivery.id, tick, carrierSlot, 'This plan changes when the delivered wake began.');
      }
      const sample = delivery.samples.find((entry) => entry.tick === tick);
      if (sample && (!scans.has(sample.observer.id) || !sameAsset(assets.get(sample.observer.id), sample.observer, sample.site))) {
        locked(delivery.id, tick, actionSlot(tick, sample.observer.id), 'This plan erases a delivered sample.');
      }
    }
    for (const kill of kills) {
      if (kill.tick !== tick) continue;
      for (const asset of [kill.killer, kill.victim]) {
        if (asset.faction === faction && !sameAsset(assets.get(asset.id), asset, kill.site)) {
          locked(kill.id, tick, actionSlot(tick, asset.id), kill.victim.faction === faction
            ? `The ${kill.victim.assetClass}'s destruction at ${siteName(kill.site)} on tick ${tick} is locked.`
            : 'This plan changes where a disclosed kill happened.');
        }
      }
      if (kill.killer.faction === faction) {
        if (!engaged.has(kill.killer.id)) locked(kill.id, tick, { kind: 'stance', tick, unitId: kill.killer.id }, 'The credited killer must Engage.');
        if (hullClass(kill.victim) ? !rules.arrivalCombat && !scans.has(kill.killer.id) : scans.get(kill.killer.id) !== 'Raid') {
          locked(kill.id, tick, actionSlot(tick, kill.killer.id), 'The credited killer must detect its target and raid a building.');
        }
      }
    }
    for (const kill of kills) {
      if (kill.tick !== tick || kill.victim.faction !== faction) continue;
      assets.delete(kill.victim.id);
      buffers.delete(kill.victim.id);
      for (const job of jobs.values()) {
        const { source } = job.order;
        if (job.status === 'active' && source.kind === 'yard' && source.yardId === kill.victim.id) {
          jobs.set(job.order.outputId, { ...job, status: 'cancelled' });
        }
      }
    }
    for (const delivery of deliveries) {
      if (delivery.tick !== tick) continue;
      const { carrier, receiver, samples } = delivery;
      const buffer = buffers.get(carrier.id) ?? [];
      if (!assets.has(carrier.id) || transmissions.get(carrier.id) !== receiver.id || !sameAsset(assets.get(receiver.id), receiver, receiver.site)) {
        locked(delivery.id, tick, actionSlot(tick, carrier.id), 'This plan changes the delivered transmission or its receiver.');
      }
      if (buffer.length !== samples.length || samples.some((sample, index) => sample.tick !== buffer[index])) {
        locked(delivery.id, tick, actionSlot(tick, carrier.id), 'This plan changes which samples are delivered.');
      }
    }
    for (const [carrier, receiver] of transmissions) {
      if (assets.has(carrier) && assets.has(receiver)) buffers.delete(carrier);
    }

    if (!collectOptions) continue;
    const builds: BuildOrder[] = [];
    for (const assetClass of ['Interceptor', 'Scanner', 'Destroyer', 'AnsibleHub', 'Habitat', 'EXTRACTOR'] as const satisfies readonly PlayerBuildClass[]) {
      const rule = rules.jobs[assetClass];
      if (!rule?.startTicks.includes(tick)) continue;
      const sources = 'yard' in rule ? [{ kind: 'yard', yardId: rule.yard } as const]
        : rule.sites.filter((site) => neighbors.has(site) && (!rule.requiresAsset
          || [...assets.values()].some((asset) => asset.faction === faction && asset.site === site
            && asset.assetClass === rule.requiresAsset!.assetClass
            && (rule.requiresAsset!.domain === undefined || asset.domain === rule.requiresAsset!.domain))))
          .sort(ordinal).map((site) => ({ kind: 'independent', site } as const));
      for (const outputId of [...(rules.buildOutputIds[assetClass] ?? [])].sort(ordinal)) {
        for (const source of sources) builds.push({ kind: 'Build', tick, assetClass, outputId, source });
      }
    }
    const ownAssets = [...assets.values()].sort(byId);
    frames.push({
      scanDwell, scanMinimums: Object.fromEntries(scanMinimums),
      known: { tick, ownAssets, scanCeilings: scanCeilings(ownAssets, readings),
        jobs: [...jobs.values()].sort((left, right) => ordinal(left.order.outputId, right.order.outputId)),
        economy: { materials, workforceUsed, workforceTotal: workforceCapacity(rules.economy.workforcePerTick, assets.values(), faction),
          ...(availablePeople !== undefined && {people:availablePeople}) } },
      units: beforeActions.filter(isHull).map((asset) => ({ asset, actions: [
        { kind: 'Wait' }, { kind: 'Scan' }, { kind: 'Raid' },
        ...(neighbors.get(asset.site) ?? []).map((site) => ({ kind: 'Move', site } as const)),
        ...hubs.filter((hub) => inRange(neighbors, asset.site, hub.site, hub.assetClass === 'CARRIER' ? 1
          : hub.mark !== undefined && hub.mark > 1 ? stats(hub).receptionRadius ?? rules.hubRangeHops : 0))
          .filter(() => !rules.transmitDisabledFor?.includes(asset.id))
          .map((hub) => ({ kind: 'Transmit', receiverId: hub.id } as const)),
        ...(hullIdOf(asset.assetClass) === 'TENDER' && asset.site !== 'earth'
          && ![...assets.values()].some((candidate) => candidate.site === asset.site && candidate.faction === faction
            && (candidate.assetClass === 'Habitat' || candidate.assetClass === 'HABITAT'))
          ? [{ kind: 'DeployColony' } as const] : []),
      ] })),
      builds,
    });
  }
  return { frames, issues };
}

const neighborsOf = ({ sites, edges }: ReturnType<typeof chartAt>) => new Map(sites.map((site) => [site, [...new Set(edges.flatMap(([left, right]) =>
  left === site ? [right] : right === site ? [left] : []))].sort(ordinal)]));
const chartsFor = (view: FactionView) => {
  const charts = new Map<Tick, ReturnType<typeof neighborsOf>>();
  const changedAt = new Set(view.facts.flatMap((fact) =>
    fact.kind === 'chart' ? [fact.tick] : fact.kind === 'delivery' ? [fact.delivery.tick] : []));
  let neighbors = neighborsOf(chartAt(view.rules, view.facts, view.initial.tick));
  for (let tick = view.initial.tick + 1; tick <= view.rules.lastTick; tick++) {
    if (changedAt.has(tick - 1) && tick - 1 !== view.initial.tick) neighbors = neighborsOf(chartAt(view.rules, view.facts, tick - 1));
    charts.set(tick, neighbors);
  }
  return charts;
};

export const checkKnownDraft = (view: FactionView, draft: Draft) => simulate(view, draft, chartsFor(view)).issues;

export const previewKnown: PreviewKnown = (view, draft) => {
  const neighbors = chartsFor(view);
  const baseline = simulate(view, draft, neighbors, true);
  const terminal: PlanIssue | null = view.outcome.kind === 'plan' ? null : {
    code: 'terminal', message: 'This cycle has ended.', tick: view.outcome.tick, slot: null, factId: null,
  };
  const existing = new Set(baseline.issues.map((entry) => JSON.stringify(entry)));
  const replacementIssue = (order: Order): PlanIssue | null => {
    if (terminal) return terminal;
    const key = slotKey(order);
    const candidate = [...draft.filter((entry) => slotKey(entry) !== key), order];
    const { issues } = simulate(view, candidate, neighbors);
    return issues.find((entry) => entry.code === 'locked-fact' && !existing.has(JSON.stringify(entry)))
      ?? issues.find((entry) => entry.code !== 'locked-fact' && (JSON.stringify(entry.slot) === key
        || (order.kind === 'Build' && entry.slot?.kind === 'build' && !existing.has(JSON.stringify(entry))))) ?? null;
  };
  const frames: PreviewFrame[] = baseline.frames.map(({ known, scanDwell, scanMinimums, units, builds }) => ({
    ...known, scanDwell, scanMinimums,
    units: units.map(({ asset, actions }) => ({
      unitId: asset.id, assetClass: asset.assetClass,
      actions: actions.map((value) => ({ value, issue: replacementIssue({ ...value, tick: known.tick, unitId: asset.id }) })),
      stances: ((view.rules.classes[asset.assetClass] ?? hullStats(asset.assetClass))!.attack > 0
        ? ['Passive', 'Engage'] as const : []).map((value) => ({ value,
        issue: replacementIssue({ kind: 'Stance', stance: value, tick: known.tick, unitId: asset.id }),
      })),
    })),
    builds: builds.map((value) => ({ value, issue: replacementIssue(value) })),
  }));
  const issues = terminal ? [...baseline.issues, terminal] : baseline.issues;
  return immutableCopy({ frames, issues, canResolve: issues.length === 0 });
};