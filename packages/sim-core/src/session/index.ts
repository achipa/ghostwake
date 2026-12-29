import type { PlanIssue, SessionResult, SessionState } from '../client.js';
import { isPlayerBuildClass } from '../client.js';
import type { CreateSession, DecisionInput, HistoryLedger, VariantPlan } from '../contracts.js';
import type { AttemptSeed, Draft, EpochResult, Order, OrderSlot, VariantId } from '../model.js';
import { isHull } from '../model.js';
import { resolveEpoch } from '../engine/index.js';
import { createEcho, crystallizeHistory, previewKnown, projectForFaction, replaySatisfiesLocks } from '../history/index.js';
import { immutableCopy } from '../history/ledger.js';
import { checkKnownDraft } from '../history/preview.js';

const emptyLedger: HistoryLedger = { locks: [], facts: { player: [], ai: [] } };
const completed = new WeakMap<ReturnType<CreateSession>, {epoch: EpochResult; ledger: HistoryLedger; state: SessionState}>();
const sameSlot = (order: Order, slot: OrderSlot) => slot.kind === 'build'
  ? order.kind === 'Build' && order.outputId === slot.outputId
  : order.kind !== 'Build' && order.unitId === slot.unitId && order.tick === slot.tick
    && (order.kind === 'Stance' ? slot.kind === 'stance' : slot.kind === 'action');
const slotOf = (order: Order): OrderSlot => order.kind === 'Build' ? { kind: 'build', outputId: order.outputId }
  : { kind: order.kind === 'Stance' ? 'stance' : 'action', unitId: order.unitId, tick: order.tick };
const replay = (variant: VariantPlan, player: Draft, lastTick: number, ledger: HistoryLedger) => resolveEpoch({
  setup: { ...variant.setup, lastTick }, orders: { player, ai: variant.orders }, evaluateTerminal: variant.evaluateTerminal,
  lockedDeliveries: ledger.locks.flatMap((lock) => lock.kind === 'delivery' ? [lock.delivery] : []),
});

function replayConflictIssues(view: SessionState['view'], missingLockIds: readonly string[]): readonly PlanIssue[] {
  const issues = view.facts.flatMap((fact): PlanIssue[] => {
    if (!missingLockIds.includes(fact.id) || fact.kind === 'capture' || fact.kind === 'arrival') return [];
    const message = fact.kind === 'delivery' ? 'The replay must preserve this upload, its route, and all delivered sightings.'
      : fact.kind === 'chart' ? 'The replay must preserve this charted visit and the return to Home.'
        : fact.kind === 'kill' ? `The ${fact.victim.assetClass}'s destruction at ${fact.site} on tick ${fact.tick} is locked.` : 'The replay must preserve this disclosed wake.';
    return [{ code: 'locked-fact', message, tick: fact.kind === 'delivery' ? fact.delivery.tick : fact.tick, slot: null, factId: fact.id }];
  });
  return issues.length ? issues : [{ code: 'locked-fact', message: 'This replay could not preserve established history.', tick: null, slot: null, factId: null }];
}

export const createSession: CreateSession = ({ level, initialSeed, seedForReset, continueFrom }) => {
  const history = continueFrom && completed.get(continueFrom);
  const checkpoint = history?.epoch.outcome.tick ?? 0;
  const pastDraft = history?.state.draft.filter((order) => order.tick <= checkpoint) ?? [];
  const pastLedger = history?.ledger ?? emptyLedger;
  const shift = <Entry extends { readonly tick: number }>(entry: Entry): Entry => ({...entry,tick:entry.tick+checkpoint});
  const shiftRules = <Rules extends { readonly jobs: VariantPlan['setup']['jobs'] }>(rules: Rules): Rules => ({...rules,
    jobs:Object.fromEntries(Object.entries(rules.jobs).map(([name,rule]) => [name,{...rule,startTicks:rule.startTicks.map((tick) => tick+checkpoint)}])),
  });
  const shiftIncome = (economy: VariantPlan['setup']['resources']['player']) => ({...economy,
    incomeByTick:Object.fromEntries(Object.entries(economy.incomeByTick).map(([tick,amount]) => [Number(tick)+checkpoint,amount])),
  });
  const rules = history ? { ...shiftRules(level.publicRules), lastTick:level.publicRules.lastTick+checkpoint,
    economy:shiftIncome(level.publicRules.economy),
    chartedSites:{...history.state.view.rules.chartedSites,
      ...Object.fromEntries(Object.entries(level.publicRules.chartedSites ?? {}).map(([site,tick]) => [site,tick+checkpoint]))},
    chartExpansion:{tick:checkpoint,previousEdges:history.state.view.rules.edges} } : level.publicRules;
  const replayFromCheckpoint = (variant: VariantPlan, draft: Draft, lastTick: number, ledger: HistoryLedger) => {
    if (!history) return replay(variant,draft,lastTick,ledger);
    const previous = history.epoch.snapshots.at(-1)!;
    const carried = previous.assets.filter((asset) => asset.faction === 'player');
    const setup = shiftRules({ ...variant.setup, setupTick:checkpoint, lastTick,
      initialAssets:[...carried,...variant.setup.initialAssets.filter((asset) => asset.faction !== 'player' || !carried.some(({id}) => id === asset.id))],
      resources:{...variant.setup.resources,player:shiftIncome(variant.setup.resources.player)},
    });
    const result = resolveEpoch({setup,orders:{player:draft.filter((order) => order.tick > checkpoint),ai:variant.orders.map(shift)},
      lockedDeliveries:ledger.locks.flatMap((lock) => lock.kind === 'delivery' ? [lock.delivery] : []),
      evaluateTerminal:(trace,settled) => variant.evaluateTerminal({ ...trace,
        events:trace.events.map((event) => ({...event,tick:event.tick-checkpoint})),
      },{...settled,tick:settled.tick-checkpoint}),
    });
    return {...result,events:[...history.epoch.events,...result.events.map((event) => event.kind === 'capture' ? {...event,tick:result.outcome.tick} : event)],
      snapshots:[...history.epoch.snapshots.slice(0,-1),...result.snapshots]};
  };
  const listeners = new Set<() => void>();
  const select = (seed: AttemptSeed, compatibleIds: readonly VariantId[], ledger: HistoryLedger) => {
    const variant = level.selectVariant({ seed, compatibleIds, priorAiFacts: ledger.facts.ai });
    if (!variant) throw new Error('Hidden Strike has no compatible authored variant.');
    return variant;
  };
  const project = (initial: Parameters<typeof projectForFaction>[0]['initial'],
    ledger: HistoryLedger, echo: SessionState['view']['echo'], epoch: ReturnType<typeof replay> | null = null) =>
    projectForFaction({ faction: 'player', rules: epoch && rules.openEnded
      ? { ...rules, lastTick: Math.max(rules.lastTick, epoch.outcome.tick) } : rules, initial, epoch, ledger, echo });
  const liveView = (view: SessionState['view']) => !history ? view : {...view,
    initial:view.settledFrames.find(({tick}) => tick === checkpoint)!,
    facts:view.facts.filter((fact) => fact.kind === 'chart' || (fact.kind === 'delivery' ? fact.delivery.tick : fact.tick) > checkpoint),
  };
  const withPrefix = (view: SessionState['view'], draft: Draft) => {
    if (!history) return previewKnown(view,draft);
    const suffix = previewKnown(liveView(view),draft.filter(({tick}) => tick > checkpoint));
    return {...suffix,frames:[...history.state.preview.frames.filter(({tick}) => tick < checkpoint).map((frame) =>
      ({...frame,...view.settledFrames.find(({tick}) => tick === frame.tick)})),...suffix.frames]};
  };
  const projectPlan = (initial: Parameters<typeof projectForFaction>[0]['initial'], ledger: HistoryLedger, echo: SessionState['view']['echo'], draft: Draft) => {
    if (!history) return project(initial,ledger,echo);
    const epoch = replayFromCheckpoint(select(initialSeed,level.variantIds,ledger),draft,checkpoint,ledger);
    return project(initial,ledger,echo,epoch);
  };
  const start = (attempt: number, seed: AttemptSeed, echo: SessionState['view']['echo']) => {
    const ids = [...level.variantIds];
    const variant = select(seed, ids, pastLedger);
    const initial = history?.epoch.snapshots[0] ?? resolveEpoch({ setup: { ...variant.setup, lastTick: variant.setup.setupTick },
      orders: { ai: [], player: [] } }).snapshots[0]!;
    const draft: Draft = immutableCopy([...pastDraft,...(level.initialDraft ?? []).map(shift)]);
    const view = projectPlan(initial, pastLedger, echo, draft);
    const state = Object.freeze({ attempt, tick: checkpoint, ...(history && {checkpoint}), view, draft, preview: withPrefix(view,draft) });
    return { seed, ids, ledger: pastLedger, initial, state };
  };
  let cycle = start(1, initialSeed, null);
  const commit = (next: typeof cycle): SessionResult => {
    cycle = next;
    for (const listener of [...listeners]) listener();
    return { ok: true, state: cycle.state };
  };
  const reject = (issues: readonly PlanIssue[]): SessionResult => ({ ok: false, state: cycle.state, issues: immutableCopy(issues) });
  const extend = (view: SessionState['view'], tick: number) => view.rules.openEnded && tick > view.rules.lastTick
    ? { ...view, rules: { ...view.rules, lastTick: tick } } : view;
  const replayEnd = (variant: VariantPlan, draft: Draft) => level.publicRules.openEnded
    ? Math.max(variant.setup.lastTick+checkpoint, ...draft.map((order) => order.tick + (order.kind === 'Build' ? variant.setup.jobs[order.assetClass]?.duration ?? 0 : 0))) : variant.setup.lastTick+checkpoint;
  const plan = (replacement: Draft, requireLegal = false): SessionResult => {
    const draft = immutableCopy(replacement);
    const view = extend(cycle.state.view, Math.max(1, ...draft.map((order) => {
      if (order.kind !== 'Build' || !isPlayerBuildClass(order.assetClass)) return order.tick + 1;
      return order.tick + (cycle.state.view.rules.jobs[order.assetClass]?.duration ?? 1);
    })));
    if (history && (pastDraft.some((order) => !draft.some((entry) => JSON.stringify(entry) === JSON.stringify(order)))
      || draft.filter(({tick}) => tick <= checkpoint).length !== pastDraft.length)) {
      return reject([{code:'locked-fact',message:'Completed mission orders are locked.',tick:checkpoint,slot:null,factId:null}]);
    }
    const preview = withPrefix(view, draft);
    const locked = preview.issues.filter((issue) => requireLegal || issue.code === 'locked-fact');
    if (locked.length) return reject(locked);
    if (requireLegal && cycle.ledger.locks.length) {
      // Planning may reject only conflicts that do not depend on the current hidden variant.
      const evidenceEnd = Math.max(checkpoint, ...view.facts.map((fact) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick));
      let commonConflicts: readonly string[] | undefined;
      for (const id of cycle.ids) {
        const variant = level.getVariant(id);
        if (!variant) throw new Error('Missing compatible Hidden Strike variant.');
        const trial = replayFromCheckpoint(variant, draft, Math.max(replayEnd(variant, draft), evidenceEnd), cycle.ledger);
        const result = replaySatisfiesLocks(cycle.ledger, trial);
        if (result.ok) { commonConflicts = undefined; break; }
        commonConflicts = commonConflicts?.filter((factId) => result.missingLockIds.includes(factId)) ?? result.missingLockIds;
      }
      if (commonConflicts) return reject(replayConflictIssues(view, commonConflicts));
    }
    return commit({ ...cycle, state: Object.freeze({ ...cycle.state, view, draft, preview }) });
  };

  const port: ReturnType<CreateSession> = {
    getState: () => cycle.state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispatch(command) {
      const { state, seed, ids, ledger, initial } = cycle;
      if (command.kind === 'reset') {
        const attempt = state.attempt + 1;
        return commit(start(attempt, seedForReset(attempt), createEcho(state.view.facts)));
      }
      if (command.kind === 'scrub') {
        const requested = Number.isSafeInteger(command.tick) ? command.tick : state.tick;
        const view = state.view.outcome.kind === 'plan' ? extend(state.view, Math.min(requested, state.view.rules.lastTick + 4)) : state.view;
        const last = view.outcome.kind === 'plan' ? view.rules.lastTick : view.outcome.tick;
        const tick = Number.isFinite(command.tick) ? Math.max(initial.tick, Math.min(last, Math.trunc(command.tick))) : state.tick;
        return tick === state.tick ? { ok: true, state } : commit({ ...cycle, state: Object.freeze({ ...state, tick, view,
          preview: view === state.view ? state.preview : withPrefix(view, state.draft) }) });
      }
      if (state.view.outcome.kind !== 'plan') return reject(state.preview.issues.filter((issue) => issue.code === 'terminal'));
      switch (command.kind) {
        case 'plan': return plan(command.draft);
        case 'edit-draft': {
          let draft = state.draft;
          for (const edit of command.edits) {
            const slot = edit.kind === 'upsert' ? slotOf(edit.order) : edit.slot;
            draft = draft.filter((order) => !sameSlot(order, slot));
            if (edit.kind === 'upsert') draft = [...draft, edit.order];
          }
          return plan(draft, command.requireLegal);
        }
        case 'apply-template': {
          const expanded = level.applyTemplate(state.view, state.draft, command.template);
          return expanded.ok ? plan(expanded.draft) : reject([expanded.issue]);
        }
        case 'resolve': {
          if (!state.preview.canResolve) return reject(state.preview.issues);
          const variant = select(seed, ids, ledger);
          const last = Math.max(replayEnd(variant, state.draft), ...state.view.facts.map((fact) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick));
          const epoch = replayFromCheckpoint(variant, state.draft, last, ledger);
          const locked = replaySatisfiesLocks(ledger, epoch);
          if (!locked.ok) return reject(replayConflictIssues(state.view, locked.missingLockIds));
          const nextLedger = crystallizeHistory(ledger, epoch, command.keepFacts && new Set(command.keepFacts));
          const nextIds = [...level.pruneVariants(ids, state.draft, nextLedger,
            (candidate, draft) => candidate.id === variant.id ? epoch : replayFromCheckpoint(candidate, draft, Math.max(last, replayEnd(candidate, draft)), ledger), replaySatisfiesLocks)];
          if (command.keepFacts) {
            const view = extend(projectPlan(initial, nextLedger, state.view.echo, state.draft), state.view.rules.lastTick);
            return commit({ ...cycle, ids: nextIds, ledger: nextLedger, state: Object.freeze({
              ...state, view, preview: withPrefix(view, state.draft),
            }) });
          }
          const view = extend(project(initial, nextLedger, state.view.echo, epoch), Math.max(last, state.view.rules.lastTick));
          let nextView = view;
          if (epoch.outcome.kind === 'plan' && level.findAlternative) {
            const nextVariant = select(seed, nextIds, nextLedger);
            const isLegal: DecisionInput['isLegal'] = (candidate, locks) => {
              const horizon = Math.max(last,replayEnd(nextVariant,candidate));
              if (checkKnownDraft(liveView(extend(view,horizon)), candidate.filter(({tick}) => tick > checkpoint)).length) return false;
              return replaySatisfiesLocks(locks,replayFromCheckpoint(nextVariant,candidate,horizon,locks)).ok;
            };
            const nextMoves = view.rules.openEnded ? (view.settledFrames.at(-1)?.ownAssets ?? []).flatMap((asset) =>
                !isHull(asset) ? [] : view.rules.edges.flatMap(([left,right]) => {
                const site = left === asset.site ? right : right === asset.site ? left : undefined;
                return site ? [[...state.draft,{kind:'Move' as const,unitId:asset.id,site,tick:last+1}]] : [];
              })) : [];
            const alternative = nextMoves.find((candidate) => isLegal(candidate,nextLedger))
              ?? level.findAlternative({ acceptedDraft: state.draft, ledger: nextLedger, isLegal });
            if (!alternative) nextView = Object.freeze({ ...view, outcome: Object.freeze({ kind: 'lockout', tick: epoch.outcome.tick }) });
          }
          const nextState = Object.freeze({
            ...state, tick: epoch.outcome.tick, view: nextView, preview: withPrefix(nextView, state.draft),
          });
          if (!command.previewOnly && epoch.outcome.kind === 'survey-complete') completed.set(port,{epoch,ledger:nextLedger,state:nextState});
          return command.previewOnly ? { ok: true, state: nextState }
            : commit({ ...cycle, ids: nextIds, ledger: nextLedger, state: nextState });
        }
      }
    },
  };
  return port;
};