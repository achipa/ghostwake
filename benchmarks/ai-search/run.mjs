import assert from 'node:assert/strict';
import { Session } from 'node:inspector/promises';
import { availableParallelism, cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { resolveEpoch } from '../../packages/sim-core/dist/engine/index.js';
import { crystallizeHistory, projectForFaction, replaySatisfiesLocks } from '../../packages/sim-core/dist/history/index.js';
import { isHull } from '../../packages/sim-core/dist/model.js';
import { loadExperiment, scoringOutput } from './experiment.mjs';
import { alternatives, matrix, shippedWorkloads } from './workloads.mjs';

const engineUrl = new URL('../../packages/sim-core/dist/engine/index.js', import.meta.url);
const empty = { locks: [], facts: { player: [], ai: [] } };
const project = (rules, epoch, ledger) => projectForFaction({
  rules, epoch, ledger, initial: epoch.snapshots[0], faction: 'ai', echo: null,
});
const emit = (record) => console.log(JSON.stringify(record));
const sorted = (values) => [...values].sort((a, b) => a - b);
const round = (n) => +n.toPrecision(4);
const orderCount = (input) => Object.values(input.orders).reduce((n, orders) => n + orders.length, 0);
let observed;

function timed(fn, budget) {
  let n = 0;
  const start = performance.now();
  do {
    observed = fn();
    n++;
  } while (performance.now() - start < budget);
  return { n, elapsed: performance.now() - start };
}

function rates(name, fn) {
  timed(fn, 160);
  const trials = Array.from({ length: 5 }, () => {
    const { n, elapsed } = timed(fn, 120);
    return 1000 * n / elapsed;
  });
  const [min, , median, , max] = sorted(trials);
  emit({ name, perSecond: round(median), min: round(min), max: round(max), trialRates: trials.map(round) });
  return 1000 / median;
}

function rotating(candidates, fn) {
  let index = 0;
  return () => fn(candidates[index++ % candidates.length]);
}

function branchProxy(view) {
  const choices = view.initial.ownAssets.filter(isHull).map(({ site }) =>
    2 + view.rules.edges.filter((edge) => edge.includes(site)).length);
  return { movableHullProxy: choices.length, oneHullChangesPlusNone: 1 + choices.reduce((n, c) => n + c - 1, 0),
    jointLog10: round(choices.reduce((n, c) => n + Math.log10(c), 0)) };
}

async function experiments(cases) {
  const experiment = await loadExperiment(engineUrl);
  for (const { name, input } of cases.slice(0, 3)) {
    const full = resolveEpoch(input);
    const checkpoint = experiment(input, { cut: Math.floor(full.outcome.tick / 2) });
    assert.deepEqual(experiment(input, { resume: checkpoint }), full, name);
    assert.deepEqual(experiment(input), full, name);
    assert.deepEqual(experiment(input, { borrowTrace: true }), full, name);
    if (name !== 'dawn') {
      rates(`${name}:experiment-full`, () => experiment(input));
      rates(`${name}:borrow-callback-trace`, () => experiment(input, { borrowTrace: true }));
    }
  }
  for (const { name, input } of cases.filter(({ name }) => ['base', 'planning-target', 'stress'].includes(name))) {
    const canonical = resolveEpoch(input);
    const ledger = crystallizeHistory(empty, canonical);
    const lockedDeliveries = ledger.locks.filter(({ kind }) => kind === 'delivery').map(({ delivery }) => delivery);
    const accepted = { ...input, lockedDeliveries };
    const candidates = alternatives(accepted);
    const rejected = { ...accepted, orders: { ...input.orders, player: input.orders.player.filter(({ kind }) => kind !== 'Transmit') } };
    const fractions = [0.5, 0.75, 0.9];
    const cuts = fractions.map((fraction) => Math.min(input.setup.lastTick - 4, Math.floor(input.setup.lastTick * fraction)));
    const checkpoints = cuts.map((cut) => experiment(accepted, { cut }));
    const deepCheckpoint = experiment(accepted, { cut: cuts[1], deepCopy: true });
    assert.ok(ledger.locks.length > 0);
    assert.equal(replaySatisfiesLocks(ledger, resolveEpoch(rejected)).ok, false);
    for (const candidate of [...candidates, rejected]) {
      const expected = resolveEpoch(candidate);
      assert.deepEqual(experiment(candidate), expected, name);
      if (candidate !== rejected) {
        assert.equal(replaySatisfiesLocks(ledger, expected).ok, true);
        for (const checkpoint of checkpoints) assert.deepEqual(experiment(candidate, { resume: checkpoint }), expected, name);
        assert.deepEqual(experiment(candidate, { resume: deepCheckpoint, deepCopy: true }), expected, name);
      }
      const lean = experiment(candidate, { lean: true });
      assert.deepEqual(scoringOutput(lean), scoringOutput(expected), name);
    }
    rates(`${name}:rotating-full`, rotating(candidates, resolveEpoch));
    rates(`${name}:experiment-full`, rotating(candidates, (candidate) => experiment(candidate)));
    rates(`${name}:lean`, rotating(candidates, (candidate) => experiment(candidate, { lean: true })));
    for (const [index, checkpoint] of checkpoints.entries()) {
      const cut = cuts[index];
      rates(`${name}:make-checkpoint@${cut}`, () => experiment(accepted, { cut }));
      rates(`${name}:resume@${cut}`, rotating(candidates, (candidate) => experiment(candidate, { resume: checkpoint })));
    }
    rates(`${name}:resume-deep-copy@${cuts[1]}`, rotating(candidates, (candidate) =>
      experiment(candidate, { resume: deepCheckpoint, deepCopy: true })));
    rates(`${name}:resume+lock@${cuts[1]}`, rotating(candidates, (candidate) =>
      replaySatisfiesLocks(ledger, experiment(candidate, { resume: checkpoints[1] }))));
    if (name === 'planning-target') await workerBenchmark(candidates, ledger, cases.slice(0, 3));
  }
}

function workerRequest(worker, payload) {
  return new Promise((resolve, reject) => {
    const failed = (error) => { worker.off('message', answered); reject(error); };
    const answered = (value) => { worker.off('error', failed); resolve(value); };
    worker.once('message', answered);
    worker.once('error', failed);
    try {
      worker.postMessage(payload);
    } catch (error) {
      worker.off('message', answered);
      failed(error);
    }
  });
}

const batchResult = (candidate, ledger) => {
  const epoch = resolveEpoch(candidate);
  return { outcome: epoch.outcome, ok: replaySatisfiesLocks(ledger, epoch).ok, eventCount: epoch.events.length };
};

async function workerBenchmark(candidates, ledger, authored) {
  const serial = Array.from({ length: 128 }, (_, index) => candidates[index % candidates.length]);
  const expected = serial.map((candidate) => batchResult(candidate, ledger));
  rates('workers:serial-full+lock', rotating(serial, (candidate) => batchResult(candidate, ledger)));
  for (const count of [1, 2, 4]) {
    const workers = Array.from({ length: count }, () => new Worker(new URL(import.meta.url)));
    try {
      if (count === 1) {
        for (const { name, input } of authored) {
          assert.throws(() => workers[0].postMessage({ input }), { name: 'DataCloneError' });
          assert.deepEqual(await workerRequest(workers[0], { authored: name }), resolveEpoch(input));
        }
        const actual = await workerRequest(workers[0], { full: candidates });
        assert.deepEqual(actual, candidates.map(resolveEpoch));
      }
      const shards = workers.map((_, i) => serial.slice(i * serial.length / count, (i + 1) * serial.length / count));
      const run = async () => (await Promise.all(workers.map((worker, i) =>
        workerRequest(worker, { batch: shards[i], ledger })))).flat();
      for (let i = 0; i < 3; i++) assert.deepEqual(await run(), expected);
      const trials = [];
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        const actual = await run();
        trials.push(1000 * serial.length / (performance.now() - start));
        assert.deepEqual(actual, expected);
      }
      const [min, , median, , max] = sorted(trials);
      emit({ name: `workers:${count}x128-batch-total`, perSecond: round(median), min: round(min), max: round(max),
        trialRates: trials.map(round) });
    } finally {
      await Promise.all(workers.map((worker) => worker.terminate()));
    }
  }
}

async function profile(name, input) {
  const session = new Session();
  session.connect();
  try {
    await session.post('Profiler.enable');
    await session.post('Profiler.setSamplingInterval', { interval: 100 });
    timed(() => resolveEpoch(input), 600);
    await session.post('Profiler.start');
    timed(() => resolveEpoch(input), 2600);
    const { profile: result } = await session.post('Profiler.stop');
    const nodes = new Map(result.nodes.map((node) => [node.id, node]));
    const parents = new Map(result.nodes.flatMap(({ id, children }) => (children ?? []).map((child) => [child, id])));
    const rows = new Map();
    const buckets = new Map();
    const add = (map, key, us) => map.set(key, (map.get(key) ?? 0) + us);
    let total = 0;
    for (const [i, id] of result.samples.entries()) {
      const us = result.timeDeltas[i];
      total += us;
      const stack = [];
      for (let cursor = id; cursor !== undefined; cursor = parents.get(cursor)) stack.push(nodes.get(cursor).callFrame);
      const { functionName: fn, url, lineNumber } = stack[0];
      const at = (frame, file) => frame.url.endsWith(`/dist/${file}.js`);
      const has = (names) => stack.some(({ functionName }) => names.includes(functionName));
      const engine = stack.some((frame) => at(frame, 'engine/index'));
      const key = `${url.split('/').slice(-2).join('/') || '<v8>'}:${lineNumber + 1}:${fn || '<anonymous>'}`;
      const bucket = fn === '(garbage collector)' ? 'GC' : fn === '(idle)' ? 'idle' :
        has(['snapshot', 'recordPositions', 'frame', 'capacity']) ? 'frames/paths (capacity includes rule work)' :
        has(['sortedAssets', 'sortedJobs', 'byId', 'bySite', 'compare', 'compareJobs']) ? 'explicit sorting' :
        stack.some((frame) => at(frame, 'engine/combat')) ? 'combat (excluding explicit sorting)' :
        stack.some((frame) => at(frame, 'ai/monsters')) ? 'monster policy' :
        has(['evaluateTerminal']) ? 'terminal callback (not caller slices)' :
        has(['validateSetup']) ? 'setup validation' : engine ? 'other engine (rules and trace mixed)' : 'other runtime';
      add(rows, key, us);
      add(buckets, bucket, us);
    }
    const percentages = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([key, us]) => [key, round(100 * us / total)]);
    emit({ name: `profile:${name}`, samples: result.samples.length, buckets: percentages(buckets), topSelf: percentages(rows).slice(0, 14) });
  } finally {
    session.disconnect();
  }
}

async function main() {
  const cases = [...shippedWorkloads(), ...matrix()];
  const mode = process.argv[2] ?? 'all';
  assert.ok(['all', 'profile', 'experiments'].includes(mode));
  emit({ node: process.version, v8: process.versions.v8, platform: `${platform()} ${release()}`,
    arch: process.arch, cpu: cpus()[0]?.model, logical: cpus().length,
    availableParallelism: availableParallelism(), ramGiB: round(totalmem() / 2 ** 30) });
  if (mode === 'profile' || mode === 'all') {
    for (const { name, input } of cases.filter(({ name }) => ['neighborhood', 'planning-target'].includes(name))) await profile(name, input);
  }
  if (mode === 'profile') return;
  if (mode === 'all') for (const { name, input, rules } of cases) {
    const full = resolveEpoch(input);
    assert.deepEqual(resolveEpoch(input), full);
    assert.deepEqual(full.orderIssues, [], name);
    const ledger = crystallizeHistory(empty, full);
    assert.equal(replaySatisfiesLocks(ledger, full).ok, true, name);
    const view = project(rules, full, ledger);
    for (const frame of [view.initial, ...view.settledFrames]) assert.ok(frame.ownAssets.every(({ faction }) => faction === 'ai'));
    assert.deepEqual(view.facts, ledger.facts.ai);
    emit({ case: name, systems: rules.sites.length, ticks: full.outcome.tick, initialAssets: input.setup.initialAssets.length,
      orders: orderCount(input), events: full.events.length, locks: ledger.locks.length, branch: branchProxy(view) });
    rates(`${name}:resolve`, () => resolveEpoch(input));
    if (['hidden-strike', 'base', 'planning-target', 'stress'].includes(name)) {
      rates(`${name}:empty-lock`, () => replaySatisfiesLocks(empty, full));
      rates(`${name}:lock`, () => replaySatisfiesLocks(ledger, full));
      rates(`${name}:projection`, () => project(rules, full, ledger));
      rates(`${name}:resolve+lock`, () => replaySatisfiesLocks(ledger, resolveEpoch(input)));
      rates(`${name}:resolve+lock+projection`, () => {
        const epoch = resolveEpoch(input);
        assert.ok(replaySatisfiesLocks(ledger, epoch).ok);
        return project(rules, epoch, ledger);
      });
    }
  }
  await experiments(cases);
  assert.notEqual(observed, undefined);
}

if (isMainThread) {
  await main();
} else {
  parentPort.on('message', ({ authored, full, batch, ledger }) => {
    if (authored) parentPort.postMessage(resolveEpoch(shippedWorkloads().find(({ name }) => name === authored).input));
    else if (full) parentPort.postMessage(full.map(resolveEpoch));
    else parentPort.postMessage(batch.map((candidate) => batchResult(candidate, ledger)));
  });
}
