import type { FactionView, PlanIssue, SessionResult, SessionState } from '../client.js';
import { isPlayerBuildClass } from '../client.js';
import type { CreateSession, DecisionInput, HistoryLedger, VariantPlan } from '../contracts.js';
import type { AttemptSeed, Draft, Order, OrderSlot, VariantId } from '../model.js';
import { isHull, siteName } from '../model.js';
import { resolveEpoch } from '../engine/index.js';
import { createEcho, crystallizeHistory, previewKnown, projectForFaction, replaySatisfiesLocks } from '../history/index.js';
import { immutableCopy } from '../history/ledger.js';
import { checkKnownDraft } from '../history/preview.js';
import { evaluateWormholeResolve, lockedScannerEditMessage, newWormholeAttempt, scannerId } from '../levels/wormhole-mission.js';

const emptyLedger: HistoryLedger = { locks: [], facts: { player: [], ai: [] } };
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
      : fact.kind === 'chart' ? 'The replay must preserve this charted visit and the return to Earth.'
        : fact.kind === 'kill' ? `The ${fact.victim.assetClass}'s destruction at ${siteName(fact.site)} on tick ${fact.tick} is locked.` : 'The replay must preserve this disclosed wake.';
    return [{ code: 'locked-fact', message, tick: fact.kind === 'delivery' ? fact.delivery.tick : fact.tick, slot: null, factId: fact.id }];
  });
  return issues.length ? issues : [{ code: 'locked-fact', message: 'This replay could not preserve established history.', tick: null, slot: null, factId: null }];
}

export const createSession: CreateSession = ({ level, initialSeed, seedForReset }) => {
  const rules = level.publicRules;
  const listeners = new Set<() => void>();
  const resolvedDebugFrames = new WeakMap<FactionView, ReturnType<typeof replay>['snapshots']>();
  const select = (seed: AttemptSeed, compatibleIds: readonly VariantId[], ledger: HistoryLedger) => {
    const variant = level.selectVariant({ seed, compatibleIds, priorAiFacts: ledger.facts.ai ?? [] });
    if (!variant) throw new Error('Hidden Strike has no compatible authored variant.');
    return variant;
  };
  const project = (initial: Parameters<typeof projectForFaction>[0]['initial'],
    ledger: HistoryLedger, echo: SessionState['view']['echo'], epoch: ReturnType<typeof replay> | null = null) =>
    projectForFaction({ faction: 'player', rules: epoch && rules.openEnded
      ? { ...rules, lastTick: Math.max(rules.lastTick, epoch.outcome.tick) } : rules, initial, epoch, ledger, echo });
  const start = (attempt: number, seed: AttemptSeed, echo: SessionState['view']['echo'], previous?: SessionState['mission1']) => {
    const ids = [...level.variantIds];
    const variant = select(seed, ids, emptyLedger);
    const initial = resolveEpoch({ setup: { ...variant.setup, lastTick: variant.setup.setupTick },
      orders: { ai: [], player: [] } }).snapshots[0]!;
    const draft: Draft = immutableCopy(level.initialDraft ?? []);
    const view = project(initial, emptyLedger, echo);
    const state: SessionState = Object.freeze({ attempt, tick: initial.tick, view, draft, preview: previewKnown(view,draft),
      ...(level.missionId === 'dawn-of-wormhole-travel' && { mission1: immutableCopy(newWormholeAttempt(previous)) }) });
    return { seed, ids, ledger: emptyLedger, initial, variant, state };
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
    ? Math.max(variant.setup.lastTick, ...draft.map((order) => order.tick + (order.kind === 'Build' ? variant.setup.jobs[order.assetClass]?.duration ?? 0 : 0))) : variant.setup.lastTick;
  const plan = (replacement: Draft, requireLegal = false): SessionResult => {
    const draft = immutableCopy(replacement);
    const view = extend(cycle.state.view, Math.max(1, ...draft.map((order) => {
      if (order.kind !== 'Build' || !isPlayerBuildClass(order.assetClass)) return order.tick + 1;
      return order.tick + (cycle.state.view.rules.jobs[order.assetClass]?.duration ?? 1);
    })));
    const transmitTick = cycle.state.mission1?.transmitTick;
    if (transmitTick !== undefined) {
      const corridor = (orders: Draft) => orders.filter((order) => order.kind !== 'Build' && order.unitId === scannerId
        && order.tick <= transmitTick + 1);
      const before = corridor(cycle.state.draft);
      const after = corridor(draft);
      const changed = [...before, ...after].find((order) =>
        !before.some((entry) => JSON.stringify(entry) === JSON.stringify(order))
        || !after.some((entry) => JSON.stringify(entry) === JSON.stringify(order)));
      if (changed || before.length !== after.length) {
        return reject([{ code: 'locked-fact', diagnosticCode: 'LOCKED_SCANNER_EDIT', message: lockedScannerEditMessage(transmitTick),
          tick: changed?.tick ?? transmitTick + 1, slot: changed ? slotOf(changed) : null, factId: null }]);
      }
    }
    const preview = previewKnown(view, draft);
    const locked = preview.issues.filter((issue) => requireLegal || issue.code === 'locked-fact');
    if (locked.length) return reject(locked);
    if (requireLegal && cycle.ledger.locks.length) {
      // Planning may reject only conflicts that do not depend on the current hidden variant.
      const evidenceEnd = Math.max(cycle.initial.tick, ...view.facts.map((fact) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick));
      let commonConflicts: readonly string[] | undefined;
      for (const id of cycle.ids) {
        const variant = level.getVariant(id);
        if (!variant) throw new Error('Missing compatible Hidden Strike variant.');
        const trial = replay(variant, draft, Math.max(replayEnd(variant, draft), evidenceEnd), cycle.ledger);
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
    getDebugMap(tick, resolvedView) {
      let frames;
      if (resolvedView) {
        frames = resolvedDebugFrames.get(resolvedView);
        if (!frames) throw new Error('Debug playback requires a resolved view from this session.');
      } else if (tick === cycle.initial.tick) {
        frames = [cycle.initial];
      } else {
        frames = replay(cycle.variant, cycle.state.draft, tick, cycle.ledger).snapshots;
      }
      return immutableCopy({ sites: rules.sites, edges: rules.edges,
        assets: frames.find((frame) => frame.tick === tick)?.assets ?? [] });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispatch(command) {
      const { state, seed, ids, ledger, initial } = cycle;
      if (command.kind === 'reset') {
        const attempt = state.attempt + 1;
        return commit(start(attempt, seedForReset(attempt), state.mission1 ? null : createEcho(state.view.facts), state.mission1));
      }
      if (command.kind === 'scrub') {
        const requested = Number.isSafeInteger(command.tick) ? command.tick : state.tick;
        const view = state.view.outcome.kind === 'plan' ? extend(state.view, Math.min(requested, state.view.rules.lastTick + 4)) : state.view;
        const last = view.outcome.kind === 'plan' ? view.rules.lastTick : view.outcome.tick;
        const tick = Number.isFinite(command.tick) ? Math.max(initial.tick, Math.min(last, Math.trunc(command.tick))) : state.tick;
        return tick === state.tick ? { ok: true, state } : commit({ ...cycle, state: Object.freeze({ ...state, tick, view,
          preview: view === state.view ? state.preview : previewKnown(view, state.draft) }) });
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
          const raw = replay(variant, state.draft, last, ledger);
          const wormhole = state.mission1 && evaluateWormholeResolve(raw, state.mission1, seed);
          const epoch = wormhole?.epoch ?? raw;
          const locked = replaySatisfiesLocks(ledger, epoch);
          if (!locked.ok) return reject(replayConflictIssues(state.view, locked.missingLockIds));
          const partial = command.keepFacts;
          const nextLedger = crystallizeHistory(ledger, epoch, partial ? new Set(partial) : undefined);
          const nextIds = [...level.pruneVariants(ids, state.draft, nextLedger,
            (candidate, draft) => candidate.id === variant.id ? epoch : replay(candidate, draft, Math.max(last, replayEnd(candidate, draft)), ledger), replaySatisfiesLocks)];
          if (partial) {
            const view = extend(project(initial, nextLedger, state.view.echo), state.view.rules.lastTick);
            const pin = wormhole?.status;
            const shown = pin?.transmitTick !== undefined && view.facts.some((fact) => fact.kind === 'delivery'
              && fact.delivery.carrier.id === scannerId && fact.delivery.tick === pin.transmitTick + 1);
            return commit({ ...cycle, variant, ids: nextIds, ledger: nextLedger, state: Object.freeze({
              ...state, view, preview: previewKnown(view, state.draft),
              ...(shown && { mission1: immutableCopy({
                volatileSystem: pin.volatileSystem, safeSystem: pin.safeSystem, transmitTick: pin.transmitTick,
                lockedIntel: pin.lockedIntel, hadLockedScannerInPriorAttempt: pin.hadLockedScannerInPriorAttempt,
              }) }),
            }) });
          }
          const view = extend(project(initial, nextLedger, state.view.echo, epoch), Math.max(last, state.view.rules.lastTick));
          let nextView = view;
          if (epoch.outcome.kind === 'plan' && level.findAlternative) {
            const nextVariant = select(seed, nextIds, nextLedger);
            const isLegal: DecisionInput['isLegal'] = (candidate, locks) => {
              const horizon = Math.max(last,replayEnd(nextVariant,candidate));
              if (checkKnownDraft(extend(view,horizon), candidate).length) return false;
              return replaySatisfiesLocks(locks,replay(nextVariant,candidate,horizon,locks)).ok;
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
            ...state, tick: epoch.outcome.tick, view: nextView, preview: previewKnown(nextView, state.draft),
            ...(wormhole && { mission1: immutableCopy(wormhole.status) }),
          });
          resolvedDebugFrames.set(nextView, epoch.snapshots);
          return command.previewOnly ? { ok: true, state: nextState }
            : commit({ ...cycle, variant, ids: nextIds, ledger: nextLedger, state: nextState });
        }
      }
    },
  };
  return port;
};