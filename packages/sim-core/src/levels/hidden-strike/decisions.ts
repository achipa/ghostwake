import type { DecisionInput, HiddenStrikeLevel, HistoryLedger } from '../../contracts.js';
import type { BuildOrder, Draft, JobTerms, Order, OrderSetName, ReplayFixtures, ScenarioFixture, SiteId, StrikeSite } from '../../model.js';

export function orderSlot(order: Order): string {
  return order.kind === 'Build' ? JSON.stringify(['build', order.outputId])
    : JSON.stringify([order.kind === 'Stance' ? 'stance' : 'action', order.unitId, order.tick]);
}

type Start = readonly [site: SiteId, tick: number];
type Starts = ReadonlyMap<string, Start>;

function effectiveOrders(draft: Draft, starts: Starts): Draft {
  const scanning = new Set(draft.flatMap((order) => order.kind === 'Scan' || order.kind === 'Raid' ? [orderSlot(order)] : []));
  return draft.filter((order) => {
    if (order.kind === 'Build') return true;
    if (order.kind === 'Wait' || order.tick < (starts.get(order.unitId)?.[1] ?? Infinity)) return false;
    return order.kind !== 'Stance' || (order.stance === 'Engage'
      && scanning.has(JSON.stringify(['action', order.unitId, order.tick])));
  });
}

function orderKeys(draft: Draft): string[] {
  return draft.map((order) => {
    const slot = orderSlot(order);
    switch (order.kind) {
      case 'Build': return [slot, order.kind, order.tick, order.assetClass,
        order.source.kind, order.source.kind === 'yard' ? order.source.yardId : order.source.site];
      case 'Move': return [slot, order.kind, order.site];
      case 'Stance': return [slot, order.kind, order.stance];
      case 'Transmit': return [slot, order.kind, order.receiverId];
      default: return [slot, order.kind];
    }
  }).map((entry) => JSON.stringify(entry));
}

function draftKey(draft: Draft): string {
  return JSON.stringify(orderKeys(draft).sort());
}

function productionSchedules(scenario: ScenarioFixture): readonly BuildOrder[][] {
  const { Destroyer, AnsibleHub } = scenario.jobs;
  const { destroyerIds, hubId, allowOmission, useJobStartTicks } = scenario.decisionWindows.production;
  const validStarts = (job: JobTerms) => useJobStartTicks ? job.startTicks : job.startTicks.slice(0, 1);
  const choices: BuildOrder[][] = [
    ...destroyerIds.map((outputId) => validStarts(Destroyer).map((tick): BuildOrder => ({
      kind: 'Build', tick, assetClass: 'Destroyer', outputId, source: { kind: 'yard', yardId: Destroyer.yard },
    }))),
    validStarts(AnsibleHub).flatMap((tick) => AnsibleHub.sites.map((site): BuildOrder => ({
      kind: 'Build', tick, assetClass: 'AnsibleHub', outputId: hubId, source: { kind: 'independent', site },
    }))),
  ];
  const { initialMaterials, incomeByTick, workforcePerTick } = scenario.resources.player;
  const results: BuildOrder[][] = [];
  function visit(index: number, builds: BuildOrder[]): void {
    const options = choices[index];
    if (!options) {
      results.push(builds);
      return;
    }
    if (allowOmission) visit(index + 1, builds);
    for (const order of options) {
      const job = scenario.jobs[order.assetClass];
      if (order.tick + job.duration > scenario.lastTick) continue;
      const trial = [...builds, order];
      let materials = initialMaterials;
      let feasible = true;
      for (let tick = 1; tick <= scenario.lastTick; tick++) {
        let workforce = 0;
        let yards = 0;
        materials += incomeByTick[tick] ?? 0;
        for (const build of trial) {
          const terms = scenario.jobs[build.assetClass];
          if (tick === build.tick) materials -= terms.materials;
          if (tick >= build.tick && tick < build.tick + terms.duration) {
            workforce += terms.workforce;
            if (build.source.kind === 'yard') yards++;
          }
        }
        if (materials < 0 || workforce > workforcePerTick || yards > 1) {
          feasible = false;
          break;
        }
      }
      if (feasible) visit(index + 1, trial);
    }
  }
  visit(0, []);
  return results;
}

export function createAlternativeSearch(
  scenario: ScenarioFixture, replays: ReplayFixtures, sites: readonly StrikeSite[], expand: HiddenStrikeLevel['expandReplayDraft'],
): NonNullable<HiddenStrikeLevel['findAlternative']> {
  const { recon, deployment } = scenario.decisionWindows;
  const bind = (choices: readonly (readonly OrderSetName[])[]) => choices.flatMap((names) => {
    const hasBinding = names.some((name) => replays.orders[name].some((tuple) => tuple[3] === '$site' || tuple[3] === '$middle'));
    return (hasBinding ? sites : sites.slice(0, 1)).map((site) => expand(names, site));
  });
  const initialSites = new Map(scenario.initial.player.map(([id, , site]) => [id, site]));
  const initialStarts: Starts = new Map([...initialSites].map(([id, site]) => [id, [site, 0]]));
  function startsFor(draft: Draft): Starts {
    const starts = new Map(initialStarts);
    for (const order of draft) {
      if (order.kind !== 'Build') continue;
      const site = order.source.kind === 'yard' ? initialSites.get(order.source.yardId) : order.source.site;
      if (site !== undefined) starts.set(order.outputId, [site, order.tick + scenario.jobs[order.assetClass].duration]);
    }
    return starts;
  }
  const adjacent = (from: SiteId, to: SiteId) => scenario.edges.some(([left, right]) =>
    (left === from && right === to) || (right === from && left === to));

  function prepare(draft: Draft, starts: Starts) {
    const orders = effectiveOrders(draft, starts);
    const moves = orders.filter((order) => order.kind === 'Move').sort((left, right) => left.tick - right.tick);
    const reached = new Map<string, SiteId>();
    for (const move of moves) {
      const from = reached.get(move.unitId) ?? starts.get(move.unitId)?.[0];
      if (from === undefined || !adjacent(from, move.site)) return null;
      reached.set(move.unitId, move.site);
    }
    return { orders, moves, keys: orderKeys(orders) };
  }

  type Prepared = NonNullable<ReturnType<typeof prepare>>;
  const initialRecon = bind(recon).flatMap((draft) => prepare(draft, initialStarts) ?? []);
  const deployments = bind(deployment);
  const schedules = productionSchedules(scenario).map((builds) => {
    const starts = startsFor(builds);
    const byOrders = new Map<string, Prepared>();
    for (const draft of deployments) {
      const prepared = prepare(draft, starts);
      if (prepared) byOrders.set(draftKey(prepared.orders), prepared);
    }
    const activeFirst = [...byOrders.values()].sort((left, right) => Number(right.orders.length > 0) - Number(left.orders.length > 0));
    return { builds, starts, keys: orderKeys(builds), deployments: activeFirst };
  });

  function necessaryChecks(ledger: HistoryLedger) {
    return ledger.locks.map((lock) => (starts: Starts, reconPlan: Prepared, deploymentPlan: Prepared) => {
      const siteAt = (id: string, tick: number) => {
        const start = starts.get(id);
        if (!start || start[1] > tick) return undefined;
        let site = start[0];
        for (const plan of [reconPlan, deploymentPlan]) {
          for (const move of plan.moves) if (move.unitId === id && move.tick <= tick) site = move.site;
        }
        return site;
      };
      switch (lock.kind) {
        case 'chart': return true;
        case 'existence-deadline': return lock.asset.faction !== 'player' || siteAt(lock.asset.id, lock.byTick) !== undefined;
        case 'kill': return [lock.kill.killer, lock.kill.victim].every((asset) => asset.faction !== 'player'
          || siteAt(asset.id, lock.kill.tick) === lock.kill.site);
        case 'delivery': {
          const { carrier, path, receiver, tick } = lock.delivery;
          return (receiver.faction !== 'player' || siteAt(receiver.id, tick) === receiver.site)
            && (carrier.faction !== 'player' || (starts.get(carrier.id)?.[1] === path[0]?.tick
              && path.every((step) => siteAt(carrier.id, step.tick) === step.site)
              && [reconPlan, deploymentPlan].some(({ orders }) => orders.some((order) => order.kind === 'Transmit'
                && order.unitId === carrier.id && order.tick === tick && order.receiverId === receiver.id))));
        }
      }
    });
  }

  return ({ acceptedDraft, ledger, isLegal }: DecisionInput) => {
    const acceptedStarts = startsFor(acceptedDraft);
    const acceptedOrders = effectiveOrders(acceptedDraft, acceptedStarts);
    const acceptedKeys = new Set(orderKeys(acceptedOrders));
    const checks = necessaryChecks(ledger);
    const matches = (keys: readonly string[]) => keys.every((key) => acceptedKeys.has(key));
    const buildCount = acceptedDraft.filter((order) => order.kind === 'Build').length;
    const sameBuilds = (keys: readonly string[]) => Number(keys.length === buildCount && matches(keys));
    const closeSchedules = [...schedules].sort((left, right) => sameBuilds(right.keys) - sameBuilds(left.keys));
    const closeRecon = [...initialRecon].sort((left, right) =>
      (matches(right.keys) ? right.keys.length : -1) - (matches(left.keys) ? left.keys.length : -1));
    for (const schedule of closeSchedules) {
      for (const reconPlan of closeRecon) {
        for (const deploymentPlan of schedule.deployments) {
          if (!checks.every((check) => check(schedule.starts, reconPlan, deploymentPlan))) continue;
          const parts = [schedule, reconPlan, deploymentPlan];
          if (parts.reduce((count, part) => count + part.keys.length, 0) === acceptedOrders.length
            && parts.every((part) => matches(part.keys))) continue;
          const candidate = [...schedule.builds, ...reconPlan.orders, ...deploymentPlan.orders];
          if (isLegal(candidate, ledger)) return candidate;
        }
      }
    }
    return null;
  };
}