import type {
  Disclosure, FactId, FactionView, KnownPreview, MemoryEcho, PlanIssue, PlanningRules, SessionPort, TemplateSelection,
} from './client.js';
import type {
  AssetIdentity, AttemptSeed, Capture, ChartReport, Delivery, Draft, EpochResult, EpochSetup, EpochTrace, Faction, Kill,
  PathStep, ReplayDraft, ReplayFixtures, ScenarioFixture, Snapshot, StrikeSite, Tick, VariantId,
} from './model.js';

export type PhysicalTerminal = { readonly kind: 'earth-lost'; readonly capture: Capture }
  | { readonly kind: 'strike-stopped' | 'survey-complete' }
  | { readonly kind: 'mission-complete' | 'mission-failed'; readonly cause: string };
export interface EpochInput {
  readonly setup: EpochSetup;
  readonly orders: Readonly<Record<'player' | 'ai', Draft> & Partial<Record<'monsters', Draft>>>;
  readonly lockedDeliveries?: readonly Delivery[];
  readonly evaluateTerminal?: (trace: EpochTrace, settled: Snapshot) => PhysicalTerminal | null;
}
export type ResolveEpoch = (input: EpochInput) => EpochResult;

export type HistoryLock =
  | { readonly kind: 'chart'; readonly id: FactId; readonly report: ChartReport }
  | { readonly kind: 'delivery'; readonly id: FactId; readonly delivery: Delivery }
  | { readonly kind: 'kill'; readonly id: FactId; readonly kill: Kill; readonly victimPath?: readonly PathStep[] }
  | { readonly kind: 'existence-deadline'; readonly id: FactId; readonly asset: AssetIdentity; readonly byTick: Tick; readonly evidenceId: FactId };
export interface HistoryLedger {
  readonly locks: readonly HistoryLock[];
  readonly facts: Readonly<Record<'player' | 'ai', readonly Disclosure[]> & Partial<Record<'monsters', readonly Disclosure[]>>>;
}
export type LockCheck = { readonly ok: true }
  | { readonly ok: false; readonly missingLockIds: readonly FactId[] };
export interface ProjectionInput {
  readonly faction: Faction;
  readonly rules: PlanningRules;
  readonly initial: Snapshot;
  readonly epoch: EpochResult | null;
  readonly ledger: HistoryLedger;
  readonly echo: MemoryEcho | null;
}
export type CrystallizeHistory = (previous: HistoryLedger, accepted: EpochResult, playerFacts?: ReadonlySet<FactId>) => HistoryLedger;
export type ReplaySatisfiesLocks = (ledger: HistoryLedger, candidate: EpochResult) => LockCheck;
export type ProjectForFaction = (input: ProjectionInput) => FactionView;
export type PreviewKnown = (view: FactionView, draft: Draft) => KnownPreview;
export type CreateEcho = (facts: readonly Disclosure[]) => MemoryEcho | null;

export interface VariantPlan {
  readonly id: VariantId;
  readonly setup: EpochSetup;
  readonly orders: Draft;
  readonly evaluateTerminal: NonNullable<EpochInput['evaluateTerminal']>;
}
export interface VariantSelectionInput {
  readonly seed: AttemptSeed;
  readonly compatibleIds: readonly VariantId[];
  readonly priorAiFacts: readonly Disclosure[];
}
export type TemplateExpansion = { readonly ok: true; readonly draft: Draft }
  | { readonly ok: false; readonly issue: PlanIssue };
export interface DecisionInput {
  readonly acceptedDraft: Draft;
  readonly ledger: HistoryLedger;
  readonly isLegal: (candidate: Draft, ledger: HistoryLedger) => boolean;
}
export interface HiddenStrikeLevel {
  readonly missionId?: 'dawn-of-wormhole-travel' | 'first-contact' | 'we-are-not-alone'
    | 'welcome-to-the-neighborhood';
  readonly initialDraft?: Draft;
  readonly publicRules: PlanningRules;
  readonly baselineSeed: AttemptSeed;
  readonly variantIds: readonly VariantId[];
  readonly selectVariant: (input: VariantSelectionInput) => VariantPlan | null;
  readonly getVariant: (id: VariantId) => VariantPlan | null;
  readonly expandReplayDraft: (names: ReplayDraft, site: StrikeSite, recon?: 'short-recon' | 'unescorted') => Draft;
  readonly applyTemplate: (view: FactionView, draft: Draft, selection: TemplateSelection) => TemplateExpansion;
  readonly pruneVariants: (ids: readonly VariantId[], acceptedDraft: Draft, ledger: HistoryLedger,
    replay: (variant: VariantPlan, draft: Draft) => EpochResult, check: ReplaySatisfiesLocks) => readonly VariantId[];
  readonly findAlternative?: (input: DecisionInput) => Draft | null;
}
export type CreateHiddenStrike = (scenario: ScenarioFixture, replays: ReplayFixtures) => HiddenStrikeLevel;

export interface SessionOptions {
  readonly level: HiddenStrikeLevel;
  readonly initialSeed: AttemptSeed;
  readonly seedForReset: (nextAttempt: number) => AttemptSeed;
}
export type CreateSession = (options: SessionOptions) => SessionPort;