import type {
  Action, Asset, AssetClass, AssetIdentity, AssetStats, BuildOrder, Capture, ChartReport, Delivery, Draft, EconomyFrame, EconomyRules,
  Edge, EntityId, Faction, HullClass, JobRules, JobState, Kill, Order, OrderSlot, Outcome, PathStep, SensorRules, Signature, SiteId, Stance, Tick,
} from './model.js';

export type {
  Action, Asset, AssetClass, AssetIdentity, BuildOrder, Draft, Edge, EntityId, Order, OrderSlot, Outcome, Signature, SiteId, Stance, Tick,
} from './model.js';

export type FactId = string;
export { isAnsible, isHull, scanReading, scanThresholds, siteName } from './model.js';
export type { Mission1DiagnosticCode, Mission1Status } from './levels/wormhole-mission.js';
export { crystalSignature, scannerId, scoutId, wormholeDeadline } from './levels/wormhole-mission.js';
export { MONSTER_IDS } from './scenarios/mission-02-we-are-not-alone.js';
export { BUILDING_TYPES, HULL_BASELINES, hullIdOf, hullStats, makeShipBlueprint, markMaterialSurcharge, passiveScanThresholds, validateLineage, yardBuildTicks } from './rules.js';
export type TemplateId = string;
export type PlayerBuildClass = 'Interceptor' | 'Scanner' | 'Destroyer' | 'AnsibleHub' | 'Habitat' | 'EXTRACTOR';
export const isPlayerBuildClass = (value: string): value is PlayerBuildClass =>
  value === 'Interceptor' || value === 'Scanner' || value === 'Destroyer' || value === 'AnsibleHub'
    || value === 'Habitat' || value === 'EXTRACTOR';
export interface PlanTemplate {
  readonly id: TemplateId;
  readonly label: string;
  readonly requiresSite: boolean;
  readonly sites: readonly SiteId[];
}
export interface PlanningRules extends SensorRules {
  readonly explorationEarth?: SiteId;
  readonly arrivalCombat?: boolean;
  readonly refuelNodes?: Readonly<Partial<Record<Faction, readonly SiteId[]>>>;
  readonly chartedSites?: Readonly<Record<SiteId, Tick>>;
  readonly persistentStances?: boolean;
  readonly automaticEngage?: boolean;
  readonly persistentCombatDamage?: boolean;
  readonly openEnded?: boolean;
  readonly reportEarthArrival?: boolean;
  readonly setupTick: 0;
  readonly lastTick: Tick;
  readonly sites: readonly SiteId[];
  readonly edges: readonly Edge[];
  readonly classes: Readonly<Partial<Record<AssetClass, AssetStats>>>;
  readonly economy: EconomyRules;
  readonly jobs: Readonly<Pick<JobRules, Exclude<PlayerBuildClass, 'EXTRACTOR'>> & Partial<Pick<JobRules, 'EXTRACTOR'>>>;
  readonly buildOutputIds: Readonly<Record<Exclude<PlayerBuildClass, 'EXTRACTOR'>, readonly EntityId[]>
    & Partial<Record<'EXTRACTOR', readonly EntityId[]>>>;
  readonly templates: readonly PlanTemplate[];
}
export type Disclosure =
  | ({ readonly kind: 'chart'; readonly id: FactId } & ChartReport)
  | { readonly kind: 'delivery'; readonly id: FactId; readonly delivery: Delivery }
  | { readonly kind: 'wake'; readonly id: FactId; readonly tick: Tick; readonly carrier: AssetIdentity; readonly endpoint: SiteId; readonly path: readonly PathStep[] }
  | ({ readonly kind: 'kill'; readonly id: FactId } & Kill)
  | ({ readonly kind: 'arrival'; readonly id: FactId } & Capture)
  | ({ readonly kind: 'capture'; readonly id: FactId } & Capture);

export function chartAt(rules: PlanningRules, facts: readonly Disclosure[], tick: Tick) {
  if (!rules.explorationEarth && !rules.chartedSites) return { sites: rules.sites, edges: rules.edges, explored: new Set(rules.sites) };
  const explored = new Set<SiteId>(rules.explorationEarth ? [rules.explorationEarth] : []);
  for (const [site, since] of Object.entries(rules.chartedSites ?? {})) if (since <= tick) explored.add(site);
  for (const fact of facts) {
    if (fact.kind === 'chart' && fact.tick <= tick) explored.add(fact.visit.site);
    if (fact.kind === 'delivery' && fact.delivery.tick <= tick) {
      for (const { site } of fact.delivery.samples) explored.add(site);
    }
  }
  const edges = rules.edges.filter(([left, right]) => explored.has(left) || explored.has(right));
  const visible = new Set([...explored, ...edges.flat()]);
  return { sites: rules.sites.filter((site) => visible.has(site)), edges, explored };
}
export interface EchoSighting {
  readonly tick: Tick;
  readonly asset: Asset;
}
export interface MemoryEcho {
  readonly capture: Capture | null;
  readonly yardSightings: readonly EchoSighting[];
}
export interface KnownFrame {
  readonly tick: Tick;
  readonly ownAssets: readonly Asset[];
  readonly scanCeilings: Readonly<Partial<Record<SiteId, Signature>>>;
  readonly jobs: readonly JobState[];
  readonly economy: EconomyFrame;
}
export interface FactionView {
  readonly faction: Faction;
  readonly rules: PlanningRules;
  readonly initial: KnownFrame;
  readonly settledFrames: readonly KnownFrame[];
  readonly completedSurveySites?: readonly SiteId[];
  readonly facts: readonly Disclosure[];
  readonly echo: MemoryEcho | null;
  readonly outcome: Outcome;
}
export interface PlanIssue {
  readonly code: 'invalid-order' | 'affordability' | 'locked-fact' | 'invalid-template' | 'terminal';
  readonly message: string;
  readonly tick: Tick | null;
  readonly slot: OrderSlot | null;
  readonly factId: FactId | null;
  readonly diagnosticCode?: 'LOCKED_SCANNER_EDIT';
}
export interface OrderOption<Value> {
  readonly value: Value;
  readonly issue: PlanIssue | null;
}
export interface UnitOptions {
  readonly unitId: EntityId;
  readonly assetClass: HullClass;
  readonly actions: readonly OrderOption<Action>[];
  readonly stances: readonly OrderOption<Stance>[];
}
export interface PreviewFrame extends KnownFrame {
  readonly scanDwell: Readonly<Record<EntityId, number>>;
  readonly scanMinimums: Readonly<Partial<Record<EntityId, Signature>>>;
  readonly units: readonly UnitOptions[];
  readonly builds: readonly OrderOption<BuildOrder>[];
}
export interface KnownPreview {
  readonly frames: readonly PreviewFrame[];
  readonly issues: readonly PlanIssue[];
  readonly canResolve: boolean;
}
export type DraftEdit = { readonly kind: 'upsert'; readonly order: Order }
  | { readonly kind: 'remove'; readonly slot: OrderSlot };
export interface TemplateSelection {
  readonly id: TemplateId;
  readonly site: SiteId | null;
}
export type SessionCommand =
  | { readonly kind: 'scrub'; readonly tick: Tick }
  | { readonly kind: 'plan'; readonly draft: Draft }
  | { readonly kind: 'edit-draft'; readonly edits: readonly DraftEdit[]; readonly requireLegal?: boolean }
  | { readonly kind: 'apply-template'; readonly template: TemplateSelection }
  | { readonly kind: 'resolve'; readonly previewOnly?: boolean; readonly keepFacts?: readonly FactId[] }
  | { readonly kind: 'reset' };
export interface SessionState {
  readonly attempt: number;
  readonly tick: Tick;
  readonly mission1?: import('./levels/wormhole-mission.js').Mission1Status;
  readonly view: FactionView;
  readonly draft: Draft;
  readonly preview: KnownPreview;
}
export type SessionResult = { readonly ok: true; readonly state: SessionState }
  | { readonly ok: false; readonly state: SessionState; readonly issues: readonly PlanIssue[] };
export interface DebugMap extends Pick<PlanningRules, 'sites' | 'edges'> {
  readonly assets: readonly Asset[];
}
export interface SessionPort {
  readonly getState: () => SessionState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispatch: (command: SessionCommand) => SessionResult;
  readonly getDebugMap?: (tick: Tick, resolvedView?: FactionView) => DebugMap;
}