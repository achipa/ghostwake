import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Values in these containers are replaced, not mutated. Only the nested containers need copying.
function copyMutableState(state) {
  const copyArrays = (map) => new Map([...map].map(([key, value]) => [key, value.slice()]));
  const copyFactionMaps = (record) => Object.fromEntries(
    Object.entries(record).map(([faction, map]) => [faction, new Map(map)]),
  );
  return {
    assets: new Map(state.assets), materials: { ...state.materials }, people: { ...state.people },
    jobs: copyFactionMaps(state.jobs), buildSites: new Map(state.buildSites), reservedIds: new Set(state.reservedIds),
    paths: copyArrays(state.paths), buffers: copyArrays(state.buffers), pendingCharts: copyArrays(state.pendingCharts),
    yardSightings: copyFactionMaps(state.yardSightings), dwell: new Map(state.dwell), lastJumpTick: new Map(state.lastJumpTick),
    engaged: new Set(state.engaged), combatWounds: state.combatWounds && new Map(state.combatWounds),
  };
}

// Patch only the in-memory build used by these experiments; never ship a second rules implementation.
export async function loadExperiment(engineUrl) {
  let source = await readFile(engineUrl, 'utf8');
  const replace = (pattern, replacement) => {
    const next = source.replace(pattern, replacement);
    assert.notEqual(next, source, `Experiment anchor missing: ${pattern}`);
    source = next;
  };
  const state = [
    'assets', 'materials', 'people', 'jobs', 'buildSites', 'reservedIds', 'paths', 'buffers',
    'pendingCharts', 'yardSightings', 'dwell', 'lastJumpTick', 'engaged', 'combatWounds',
  ];
  replace(/from '([^']+)'/g, (_, relative) => `from '${new URL(relative, engineUrl).href}'`);
  replace('lockedDeliveries = [] }) => {', `lockedDeliveries = [] }, { cut, resume, lean, deepCopy, borrowTrace } = {}, copyState) => {
    if (lean && (evaluateTerminal || cut !== undefined || resume)) throw new Error('Lean mode needs a callback-free full replay');`);
  for (const key of [...state, 'snapshots', 'events', 'orderIssues']) {
    replace(`const ${key} =`, `let ${key} =`);
  }
  replace('for (const asset of assets.values())\n        engageOnSpawn(asset);', `if (resume) {
        ({ ${state.join(', ')} } = copyState(resume.state));
        if (orderIssues.length) throw new Error('Resume requires valid order scheduling');
        snapshots = resume.snapshots.slice();
        events = resume.events.slice();
        orderIssues = resume.orderIssues.slice();
    } else {
        for (const asset of assets.values()) engageOnSpawn(asset);
    }`);
  replace('let tick = setup.setupTick + 1;', 'let tick = (resume?.tick ?? setup.setupTick) + 1;');
  replace('const settled = snapshot(tick, workforce);\n        snapshots.push(settled);', `const settled = !lean || tick === setup.lastTick ? snapshot(tick, workforce) : undefined;
        if (settled) snapshots.push(settled);`);
  replace('{ snapshots: snapshots.slice(), events: events.slice() }, settled',
    '{ snapshots: borrowTrace ? snapshots : snapshots.slice(), events: borrowTrace ? events : events.slice() }, settled');
  replace('    }\n    return { snapshots, events, orderIssues, outcome: { kind:', `        if (tick === cut) return {
            tick, state: copyState({ ${state.join(', ')} }), snapshots, events, orderIssues,
        };
    }
    if (cut !== undefined) throw new Error('Checkpoint tick was outside the replay');
    return { snapshots, events, orderIssues, outcome: { kind:`);
  const { resolveEpoch } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  return (input, options) => resolveEpoch(input, options, options?.deepCopy ? structuredClone : copyMutableState);
}

export function scoringOutput(epoch) {
  return {
    settled: epoch.snapshots.at(-1), events: epoch.events, orderIssues: epoch.orderIssues, outcome: epoch.outcome,
  };
}
