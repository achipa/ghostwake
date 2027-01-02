import type { Disclosure, EchoSighting, FactId } from '../client.js';
import { chartAt } from '../client.js';
import type { CreateEcho, CrystallizeHistory, HistoryLock, ProjectForFaction, ReplaySatisfiesLocks } from '../contracts.js';
import type { AssetIdentity, Capture, ChartReport, Delivery, Faction, Kill, Sample, Signature, SiteId, Snapshot, Tick } from '../model.js';
import { isAnsible } from '../model.js';

export const ordinal = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;

export function scanCeilings(ownAssets: Snapshot['assets'], readings: readonly Pick<Sample, 'site' | 'minimumSignature'>[]) {
  const ceilings = new Map<SiteId, Signature>(ownAssets.filter(isAnsible).map(({ site }) => [site, 1]));
  for (const { site, minimumSignature } of readings) {
    if (minimumSignature < (ceilings.get(site) ?? Infinity)) ceilings.set(site, minimumSignature);
  }
  return Object.fromEntries(ceilings);
}

export function immutableCopy<Value>(value: Value): Value {
  if (Array.isArray(value)) return Object.freeze(value.map(immutableCopy)) as Value;
  if (value !== null && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, immutableCopy(item)]))) as Value;
  }
  return value;
}

const identityKey = ({ id, assetClass, faction }: AssetIdentity) => [id, assetClass, faction] as const;
const factId = (kind: string, ...parts: readonly (string | number)[]): FactId => `${kind}:${JSON.stringify(parts)}`;
const deliveryId = (delivery: Delivery) => factId('delivery', delivery.tick, delivery.carrier.id);
const killId = (kill: Kill) => factId('kill', kill.tick, kill.victim.id);
const killKey = (kill: Kill) => JSON.stringify([kill.tick, kill.site, identityKey(kill.killer), identityKey(kill.victim)]);
const chartKey = ({ tick, site, carrier, visit, edges }: ChartReport) =>
  JSON.stringify([tick, site, identityKey(carrier), visit.tick, visit.site, edges]);

function deliveryPayload({ tick, carrier, endpoint, receiver, path, samples }: Delivery): Delivery {
  return {
    tick, carrier, endpoint, receiver,
    path: [...path].sort((left, right) => left.tick - right.tick),
    samples: [...samples].sort((left, right) => left.tick - right.tick).map((sample) => ({
      ...sample, detected: [...sample.detected].sort((left, right) => ordinal(left.id, right.id)),
    })),
  };
}

function deliveryKey(delivery: Delivery): string {
  const { tick, carrier, endpoint, receiver, path, samples } = deliveryPayload(delivery);
  return JSON.stringify([
    tick, identityKey(carrier), endpoint, identityKey(receiver), receiver.site,
    path.map((step) => [step.tick, step.site]),
    samples.map((sample) => [sample.tick, identityKey(sample.observer), sample.site, sample.minimumSignature,
      sample.detected.map(identityKey)]),
  ]);
}

const disclosureTick = (fact: Disclosure) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick;
const disclosureOrder = (left: Disclosure, right: Disclosure) =>
  disclosureTick(left) - disclosureTick(right) || ordinal(left.id, right.id);

export const crystallizeHistory: CrystallizeHistory = (previous, accepted, playerFacts) => {
  const locks = new Map(previous.locks.map((lock) => [lock.id, lock]));
  const facts = {
    player: new Map((previous.facts.player ?? []).map((fact) => [fact.id, fact])),
    ai: new Map((previous.facts.ai ?? []).map((fact) => [fact.id, fact])),
    monsters: new Map((previous.facts.monsters ?? []).map((fact) => [fact.id, fact])),
  };
  const addLock = (lock: HistoryLock) => { if (!locks.has(lock.id)) locks.set(lock.id, lock); };
  const addFact = (faction: Faction, fact: Disclosure) => {
    if (!facts[faction].has(fact.id)) facts[faction].set(fact.id, fact);
  };
  const deadline = (asset: AssetIdentity, byTick: Tick, evidenceId: FactId) => addLock({
    kind: 'existence-deadline', id: factId('existence', evidenceId, asset.id, byTick),
    asset: { id: asset.id, assetClass: asset.assetClass, faction: asset.faction, ...(asset.name !== undefined && {name: asset.name}) }, byTick, evidenceId,
  });

  for (const event of accepted.events) {
    if (event.kind === 'chart') {
      const id = factId('chart', event.visit.site);
      if (playerFacts && !playerFacts.has(id)) continue;
      addLock({ kind: 'chart', id, report: event });
      addFact('player', { ...event, id });
    } else if (event.kind === 'delivery') {
      const delivery = deliveryPayload(event);
      const id = deliveryId(delivery);
      const sender = delivery.carrier.faction;
      const wakeId = factId('wake', delivery.tick, delivery.carrier.id);
      if (playerFacts && !playerFacts.has(sender === 'player' ? id : wakeId)) continue;
      addLock({ kind: 'delivery', id, delivery });
      deadline(delivery.carrier, delivery.path[0]?.tick ?? delivery.tick, id);
      deadline(delivery.receiver, delivery.tick, id);
      for (const sample of delivery.samples) {
        for (const asset of sample.detected) deadline(asset, sample.tick, id);
      }
      addFact(sender, { kind: 'delivery', id, delivery });
      addFact(sender === 'player' ? 'ai' : 'player', {
        kind: 'wake', id: wakeId,
        tick: delivery.tick, carrier: delivery.carrier, endpoint: delivery.endpoint, path: delivery.path,
      });
    } else if (event.kind === 'kill') {
      const { tick, site, killer, victim, victimPath } = event;
      const id = killId(event);
      if (playerFacts && !playerFacts.has(id)) continue;
      addLock({ kind: 'kill', id, kill: { tick, site, killer, victim }, ...(victimPath && {victimPath}) });
      deadline(killer, tick, id);
      deadline(victim, tick, id);
      addFact('player', { kind:'kill', tick, site, killer, victim, id });
      addFact('ai', { kind:'kill', tick, site, killer, victim, id });
    } else if (event.kind === 'capture') {
      const fact = { ...event, id: factId('capture', event.tick, event.attacker.id, event.site) };
      if (playerFacts && !playerFacts.has(fact.id)) continue;
      addFact('player', fact);
      addFact('ai', fact);
    }
  }

  return immutableCopy({
    locks: [...locks.values()],
    facts: {
      player: [...facts.player.values()].sort(disclosureOrder), ai: [...facts.ai.values()].sort(disclosureOrder),
      monsters: [...facts.monsters.values()].sort(disclosureOrder),
    },
  });
};

export const replaySatisfiesLocks: ReplaySatisfiesLocks = (ledger, candidate) => {
  const deliveries = new Set<string>();
  const kills = new Map<string, string>();
  const charts = new Set<string>();
  const firstExistence = new Map<string, Tick>();
  const markExistence = (asset: AssetIdentity, tick: Tick) => {
    const key = JSON.stringify(identityKey(asset));
    firstExistence.set(key, Math.min(firstExistence.get(key) ?? Infinity, tick));
  };
  for (const snapshot of candidate.snapshots) {
    for (const asset of snapshot.assets) markExistence(asset, snapshot.tick);
  }
  for (const event of candidate.events) {
    switch (event.kind) {
      case 'chart': charts.add(chartKey(event)); break;
      case 'delivery':
        deliveries.add(deliveryKey(event));
        markExistence(event.carrier, event.path[0]?.tick ?? event.tick);
        markExistence(event.receiver, event.tick);
        for (const sample of event.samples) {
          markExistence(sample.observer, sample.tick);
          for (const asset of sample.detected) markExistence(asset, sample.tick);
        }
        break;
      case 'kill':
        kills.set(killKey(event), JSON.stringify(event.victimPath ?? null));
        markExistence(event.killer, event.tick);
        markExistence(event.victim, event.tick);
        break;
      case 'sample':
        markExistence(event.observer, event.tick);
        for (const asset of event.detected) markExistence(asset, event.tick);
        break;
      case 'capture': markExistence(event.attacker, event.tick); break;
      case 'move': markExistence(event.unit, event.tick); break;
    }
  }
  const missingLockIds = ledger.locks.filter((lock) => {
    switch (lock.kind) {
      case 'chart': return !charts.has(chartKey(lock.report));
      case 'delivery': return !deliveries.has(deliveryKey(lock.delivery));
      case 'kill': return lock.victimPath ? kills.get(killKey(lock.kill)) !== JSON.stringify(lock.victimPath) : !kills.has(killKey(lock.kill));
      case 'existence-deadline': return (firstExistence.get(JSON.stringify(identityKey(lock.asset))) ?? Infinity) > lock.byTick;
    }
  }).map((lock) => lock.id);
  return missingLockIds.length ? { ok: false, missingLockIds } : { ok: true };
};

export const projectForFaction: ProjectForFaction = ({ faction, rules, initial, epoch, ledger, echo }) => {
  const arrival = rules.reportEarthArrival && faction === 'player' && epoch?.outcome.kind !== 'earth-lost' &&
    epoch?.events.find((event) => event.kind === 'move' && event.unit.faction === 'ai' && event.unit.assetClass === 'Dreadnought' && event.to === 'earth');
  const report: Disclosure | null = arrival && arrival.kind === 'move' ? {
    kind: 'arrival', id: factId('arrival',arrival.tick,arrival.unit.id), tick: arrival.tick, site: arrival.to, attacker: arrival.unit,
  } : null;
  const factionFacts = ledger.facts[faction] ?? [];
  const facts = report ? [...factionFacts,report].sort(disclosureOrder) : factionFacts;
  const chart = chartAt(rules, facts, Infinity);
  const visibleSites = new Set(chart.sites);
  const filterSites = (sites: readonly string[]) => sites.filter((site) => visibleSites.has(site));
  const visibleRules = rules.explorationEarth || rules.chartedSites ? { ...rules, sites: chart.sites, edges: chart.edges,
    templates: rules.templates.map((template) => ({ ...template, sites: filterSites(template.sites) })),
    jobs: { ...rules.jobs,
      ...(rules.jobs.AnsibleHub && 'sites' in rules.jobs.AnsibleHub
        ? { AnsibleHub: { ...rules.jobs.AnsibleHub, sites: filterSites(rules.jobs.AnsibleHub.sites) } } : {}),
      ...(rules.jobs.Habitat && 'sites' in rules.jobs.Habitat
        ? { Habitat: { ...rules.jobs.Habitat, sites: filterSites(rules.jobs.Habitat.sites) } } : {}),
      ...(rules.jobs.EXTRACTOR
        ? { EXTRACTOR: { ...rules.jobs.EXTRACTOR, sites: filterSites(rules.jobs.EXTRACTOR.sites) } } : {}),
    },
  } : rules;
  const scans = new Map<Tick, Sample[]>();
  for (const event of epoch?.events ?? []) {
    if (event.kind !== 'sample' || event.observer.faction !== faction) continue;
    const readings = scans.get(event.tick) ?? [];
    readings.push(event);
    scans.set(event.tick, readings);
  }
  const frame = (snapshot: Snapshot) => {
    const ownAssets = snapshot.assets.filter((asset) => asset.faction === faction);
    return {
      tick: snapshot.tick, ownAssets,
      scanCeilings: scanCeilings(ownAssets, scans.get(snapshot.tick) ?? []),
      jobs: snapshot.jobs[faction], economy: snapshot.economy[faction],
    };
  };
  return immutableCopy({
    faction, rules: visibleRules, initial: frame(initial),
    settledFrames: epoch?.snapshots.filter((snapshot) => snapshot.tick > initial.tick
      && snapshot.tick <= Math.min(epoch.outcome.tick, rules.lastTick)).map(frame) ?? [],
    facts, echo: faction === 'player' ? echo : null,
    ...(rules.reportEarthArrival && epoch ? { completedSurveySites: [...new Set(epoch.events.flatMap((event) =>
      event.kind === 'sample' && event.observer.faction === faction && event.minimumSignature === 1 ? [event.site] : []))] } : {}),
    outcome: epoch?.outcome ?? { kind: 'plan', tick: initial.tick },
  });
};

export const createEcho: CreateEcho = (facts) => {
  let capture: Capture | null = null;
  const yardSightings = new Map<string, EchoSighting>();
  const recordYard = (identity: AssetIdentity, site: string, tick: Tick) => {
    if (identity.faction === 'player' || identity.assetClass !== 'Shipyard') return;
    yardSightings.set(JSON.stringify([tick, site, identity.id]), { tick, asset: { ...identity, site } });
  };
  for (const fact of [...facts].sort(disclosureOrder)) {
    if (fact.kind === 'capture') {
      const { tick, attacker, site } = fact;
      capture = { tick, attacker, site };
    } else if (fact.kind === 'delivery') {
      for (const sample of fact.delivery.samples) {
        for (const asset of sample.detected) recordYard(asset, sample.site, sample.tick);
      }
    } else if (fact.kind === 'kill') {
      recordYard(fact.victim, fact.site, fact.tick);
      recordYard(fact.killer, fact.site, fact.tick);
    }
  }
  if (!capture && yardSightings.size === 0) return null;
  return immutableCopy({
    capture, yardSightings: [...yardSightings.values()].sort((left, right) =>
      left.tick - right.tick || ordinal(left.asset.id, right.asset.id) || ordinal(left.asset.site, right.asset.site)),
  });
};