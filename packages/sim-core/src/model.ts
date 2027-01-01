import type { DevelopmentFactor } from './rules.js';

export type Tick = number;
export type EntityId = string;
export type SiteId = string;
const siteNames: Readonly<Record<string, string>> = {
  earth: 'Earth', 'proxima-b': 'Proxima b', 'barnard-b': 'Barnard b', 'ross-128-b': 'Ross 128 b',
  'luyten-b': 'Luyten b', 'teegarden-b': 'Teegarden b', 'wolf-1061-c': 'Wolf 1061 c',
  'gliese-887-b': 'Gliese 887 b', 'tau-ceti-e': 'Tau Ceti e', 'kapteyn-b': 'Kapteyn b',
  'gj-357-d': 'GJ 357 d', 'l-98-59-d': 'L 98-59 d', 'toi-700-d': 'TOI-700 d',
  'gj-486-b': 'GJ 486 b', 'lhs-1140-b': 'LHS 1140 b', 'trappist-1-e': 'TRAPPIST-1 e',
  'k2-18-b': 'K2-18 b', 'gj-1214-b': 'GJ 1214 b', 'gj-1132-b': 'GJ 1132 b',
};
export const siteName = (site: SiteId) => Object.hasOwn(siteNames, site) ? siteNames[site]! : site;
export type VariantId = string;
export type AttemptSeed = number;
export type Faction = 'player' | 'ai' | 'monsters';
export type Signature = 1 | 2 | 3 | 4;
export type HullClass =
  | 'Scout' | 'Scanner' | 'Interceptor' | 'Destroyer' | 'Dreadnought'
  | 'SCOUT' | 'SCANNER' | 'INTERCEPTOR' | 'DESTROYER' | 'CRUISER' | 'TENDER' | 'CARRIER' | 'DREADNOUGHT';
export type StructureClass =
  | 'Shipyard' | 'AnsibleHub' | 'Habitat'
  | 'EXTRACTOR' | 'HABITAT' | 'SHIPYARD' | 'LAB' | 'ANSIBLE_HUB' | 'BASTION';
export type AssetClass = HullClass | StructureClass;
export type FixtureAssetClass = 'Scout' | 'Scanner' | 'Interceptor' | 'Destroyer' | 'Shipyard' | 'AnsibleHub' | 'Habitat' | 'Dreadnought';
export type BuildClass = HullClass | StructureClass;
export const isHull = (asset: { assetClass: AssetClass }): asset is { assetClass: HullClass } =>
  !['Shipyard','AnsibleHub','Habitat','EXTRACTOR','HABITAT','SHIPYARD','LAB','ANSIBLE_HUB','BASTION'].includes(asset.assetClass);
export type Stance = 'Passive' | 'Engage';
export type TerminalReason = 'earth-lost' | 'strike-stopped' | 'survey-complete' | 'lockout'
  | 'mission-complete' | 'mission-failed';
export type Outcome = { readonly kind: 'plan'; readonly tick: Tick; readonly cause?: string }
  | { readonly kind: TerminalReason; readonly tick: Tick; readonly cause?: string };

export type Move = { readonly kind: 'Move'; readonly site: SiteId; readonly route?: readonly SiteId[] };
export type Transmit = { readonly kind: 'Transmit'; readonly receiverId: EntityId };
export type StationaryAction = { readonly kind: 'Wait' | 'Scan' | 'Raid' };
export type DeployColony = { readonly kind: 'DeployColony' };
export type Action = Move | Transmit | DeployColony | StationaryAction;
export type ActionOrder = Action & { readonly tick: Tick; readonly unitId: EntityId };
export interface StanceOrder {
  readonly kind: 'Stance';
  readonly tick: Tick;
  readonly unitId: EntityId;
  readonly stance: Stance;
}
export type BuildSource = { readonly kind: 'yard'; readonly yardId: EntityId }
  | { readonly kind: 'independent'; readonly site: SiteId };
export interface BuildOrder {
  readonly kind: 'Build';
  readonly tick: Tick;
  readonly assetClass: BuildClass;
  readonly outputId: EntityId;
  readonly source: BuildSource;
  readonly mark?: number;
  readonly developmentFactors?: readonly DevelopmentFactor[];
  readonly domain?: 'IN_SPACE' | 'ON_WORLD';
}
export type Order = ActionOrder | StanceOrder | BuildOrder;
export type Draft = readonly Order[];
export type OrderSlot = { readonly kind: 'action' | 'stance'; readonly tick: Tick; readonly unitId: EntityId }
  | { readonly kind: 'build'; readonly outputId: EntityId };

export interface AssetStats {
  readonly signature: Signature;
  readonly attack: number;
  readonly armor: number;
  readonly defense: number;
  readonly spaceAttack?: number;
  readonly planetaryAttack?: number;
  readonly size?: Signature;
  readonly cooldown?: number;
  readonly initiative?: number;
  readonly fuelRange?: number;
  readonly scanEfficiencyBonus?: 0 | 1;
  readonly peopleCost?: number;
  readonly rawMaterialsCost?: number;
  readonly domain?: 'IN_SPACE' | 'ON_WORLD';
  readonly receptionRadius?: number;
}
export interface AssetIdentity {
  readonly id: EntityId;
  readonly assetClass: AssetClass;
  readonly faction: Faction;
  readonly name?: string;
  readonly mark?: number;
  readonly developmentFactors?: readonly DevelopmentFactor[];
}
export interface Asset extends AssetIdentity {
  readonly site: SiteId;
  readonly domain?: 'IN_SPACE' | 'ON_WORLD';
  readonly workforce?: number;
}
export type Edge = readonly [SiteId, SiteId];
export interface EconomyRules {
  readonly initialMaterials: number;
  readonly incomeByTick: Readonly<Partial<Record<Tick, number>>>;
  readonly workforcePerTick: number;
  readonly initialPeople?: number;
  readonly peopleIncomeByTick?: Readonly<Partial<Record<Tick, number>>>;
}
export interface JobTerms {
  readonly materials: number;
  readonly workforce: number;
  readonly people?: number;
  readonly duration: number;
  readonly startTicks: readonly Tick[];
}
export type YardJobRule = JobTerms & { readonly yard: EntityId };
export type IndependentJobRule = JobTerms & {
  readonly independent: true;
  readonly sites: readonly SiteId[];
  readonly requiresAsset?: { readonly assetClass: AssetClass; readonly domain?: 'IN_SPACE' | 'ON_WORLD' };
};
export type JobRules = Readonly<Partial<Record<HullClass, YardJobRule> & Record<StructureClass, IndependentJobRule>>>;
export interface EconomyFrame {
  readonly materials: number;
  readonly workforceUsed: number;
  readonly workforceTotal: number;
  readonly people?: number;
}
export interface JobState {
  readonly order: BuildOrder;
  readonly completionTick: Tick;
  readonly status: 'active' | 'completed' | 'cancelled';
}
export interface SensorRules {
  readonly hubRangeHops: number;
  readonly scanMinimumByDwell: Readonly<Record<'standard' | 'Scanner', readonly Signature[]>>;
  readonly passiveScanning?: boolean;
  readonly movementCooldowns?: boolean;
  readonly minimumVolleyDamage?: boolean;
  readonly routeChartOnTransmit?: boolean;
  readonly scanSites?: readonly SiteId[];
  readonly transmitDisabledFor?: readonly EntityId[];
  readonly convergenceTick?: Tick;
  readonly persistentCombatDamage?: boolean;
}
export const scanThresholds = (rules: SensorRules, assetClass: AssetClass) =>
  rules.scanMinimumByDwell[assetClass === 'Scout' || assetClass === 'SCOUT'
    || assetClass === 'Scanner' || assetClass === 'SCANNER' ? 'Scanner' : 'standard'];

export const isAnsible = ({ assetClass }: AssetIdentity) => assetClass === 'AnsibleHub' || assetClass === 'ANSIBLE_HUB';

export function scanReading(rules: SensorRules, assetClass: AssetClass, previousDepth: number, automatic: boolean, bonus: number) {
  const thresholds = scanThresholds(rules, assetClass);
  const depth = Math.min(previousDepth + 1, automatic ? 5 : thresholds.length);
  const minimumSignature = automatic ? Math.max(1, 5 - depth - bonus) as Signature : thresholds[depth - 1];
  return { depth, minimumSignature };
}

export interface EpochSetup extends SensorRules {
  readonly refuelNodes?: Readonly<Partial<Record<Faction, readonly SiteId[]>>>;
  readonly explorationEarth?: SiteId;
  readonly arrivalCombat?: boolean;
  readonly persistentStances?: boolean;
  readonly automaticEngage?: boolean;
  readonly raidUsesSurveyIntel?: boolean;
  readonly setupTick: Tick;
  readonly lastTick: Tick;
  readonly edges: readonly Edge[];
  readonly classes: Readonly<Partial<Record<AssetClass, AssetStats>>>;
  readonly jobs: JobRules;
  readonly resources: Readonly<Record<'player' | 'ai', EconomyRules> & Partial<Record<'monsters', EconomyRules>>>;
  readonly initialAssets: readonly Asset[];
}
export interface PathStep {
  readonly tick: Tick;
  readonly site: SiteId;
}
export interface ChartReport {
  readonly tick: Tick;
  readonly returnTick?: Tick;
  readonly site: SiteId;
  readonly carrier: AssetIdentity;
  readonly visit: PathStep;
  readonly edges: readonly Edge[];
}
export interface Sample {
  readonly tick: Tick;
  readonly observer: AssetIdentity;
  readonly site: SiteId;
  readonly minimumSignature: Signature;
  readonly detected: readonly AssetIdentity[];
}
export interface Delivery {
  readonly tick: Tick;
  readonly carrier: AssetIdentity;
  readonly endpoint: SiteId;
  readonly receiver: Asset;
  readonly path: readonly PathStep[];
  readonly samples: readonly Sample[];
}
export interface Kill {
  readonly tick: Tick;
  readonly killer: AssetIdentity;
  readonly victim: AssetIdentity;
  readonly site: SiteId;
}
export interface Capture {
  readonly tick: Tick;
  readonly attacker: AssetIdentity;
  readonly site: SiteId;
}
export interface CombatPool {
  readonly faction: Faction;
  readonly contributors: readonly EntityId[];
  readonly targets: readonly EntityId[];
  readonly attack: number;
  readonly armor: number;
  readonly damage: number;
}
export type EngineEvent =
  | ({ readonly kind: 'chart' } & ChartReport)
  | ({ readonly kind: 'sample' } & Sample)
  | ({ readonly kind: 'delivery' } & Delivery)
  | ({ readonly kind: 'kill'; readonly victimPath?: readonly PathStep[] } & Kill)
  | ({ readonly kind: 'capture' } & Capture)
  | { readonly kind: 'combat'; readonly tick: Tick; readonly site: SiteId; readonly pools: readonly CombatPool[] }
  | { readonly kind: 'move'; readonly tick: Tick; readonly unit: AssetIdentity; readonly from: SiteId; readonly to: SiteId }
  | { readonly kind: 'deploy'; readonly tick: Tick; readonly tender: AssetIdentity; readonly habitat: Asset }
  | { readonly kind: 'job-started' | 'job-completed' | 'job-cancelled'; readonly tick: Tick; readonly faction: Faction; readonly job: JobState };
export interface Snapshot {
  readonly tick: Tick;
  readonly assets: readonly Asset[];
  readonly economy: Readonly<Record<Faction, EconomyFrame>>;
  readonly jobs: Readonly<Record<Faction, readonly JobState[]>>;
}
export interface EpochTrace {
  readonly snapshots: readonly Snapshot[];
  readonly events: readonly EngineEvent[];
}
export interface EpochResult extends EpochTrace {
  readonly outcome: Outcome;
  readonly orderIssues: readonly OrderIssue[];
}
export interface OrderIssue {
  readonly faction: Faction;
  readonly slot: OrderSlot;
  readonly tick: Tick;
  readonly code: 'duplicate-slot' | 'invalid-tick' | 'illegal-job' | 'yard-occupied' | 'materials' | 'workforce'
    | 'people' | 'invalid-move' | 'invalid-receiver' | 'receiver-busy' | 'invalid-action';
}

export type UnitTuple = readonly [EntityId, AssetClass, SiteId];
export type BuildTuple = readonly [Tick, BuildClass, EntityId, EntityId | SiteId];
export type ActionTuple = readonly [Tick, EntityId, 'Move' | 'Transmit', string]
  | readonly [Tick, EntityId, 'Stance', Stance]
  | readonly [Tick, EntityId, 'Wait' | 'Scan' | 'Raid' | 'DeployColony'];
export type OrderTuple = ActionTuple | BuildTuple;
export type StrikeSite = 'barnard-b' | 'ross-128-b';
export type ReconOrderSet = 'opening' | 'short-recon' | 'unescorted';
export type DeploymentOrderSet = 'undefended' | 'escort' | 'hold-earth' | 'raid' | 'early-raid';
export type OrderSetName = ReconOrderSet | DeploymentOrderSet | 'build-one';
export interface VariantFixture {
  readonly id: VariantId;
  readonly site: StrikeSite;
  readonly initial: readonly UnitTuple[];
  readonly actions: readonly ActionTuple[];
}
export interface ScenarioFixture {
  readonly id: 'hidden-strike';
  readonly audience: 'authoritative-test-only';
  readonly setupTick: 0;
  readonly lastTick: Tick;
  readonly edges: readonly Edge[];
  readonly classes: Readonly<Record<FixtureAssetClass, AssetStats> & Partial<Record<AssetClass, AssetStats>>>;
  readonly resources: EpochSetup['resources'];
  readonly jobs: Required<JobRules>;
  readonly initial: { readonly player: readonly UnitTuple[]; readonly aiCommon: readonly UnitTuple[] };
  readonly conventions: SensorRules & Readonly<Record<'unitTuple' | 'buildTuple' | 'actionTuple', readonly string[]>>
    & Readonly<Record<'default' | 'hubOverlap' | 'dwell' | 'raid' | 'earthLost' | 'strikeStopped' | 'disclosure', string>>
    & Pick<EpochSetup, 'arrivalCombat' | 'automaticEngage' | 'persistentStances' | 'raidUsesSurveyIntel'>
    & { readonly terminalOrder: readonly TerminalReason[] };
  readonly branches: Readonly<Record<StrikeSite, Edge>>;
  readonly aiCommonBuilds: readonly BuildTuple[];
  readonly variants: readonly VariantFixture[];
  readonly selector: {
    readonly baselineAttemptInput: AttemptSeed;
    readonly orderedSeeds: readonly VariantId[];
    readonly reset: string;
    readonly resolve: string;
  };
  readonly decisionWindows: {
    readonly recon: readonly (readonly ReconOrderSet[])[];
    readonly deployment: readonly (readonly DeploymentOrderSet[])[];
    readonly production: {
      readonly destroyerIds: readonly EntityId[];
      readonly hubId: EntityId;
      readonly allowOmission: boolean;
      readonly useJobStartTicks: boolean;
    };
    readonly lockout: string;
  };
}

export type SampleTuple = readonly [Tick, EntityId, SiteId, Signature, readonly EntityId[]];
export type UploadTuple = readonly [Tick, EntityId, SiteId, EntityId, readonly Tick[]];
export type WakeTuple = readonly [Tick, EntityId, SiteId, string];
export type KillTuple = readonly [Tick, EntityId, EntityId, SiteId];
export type CaptureTuple = readonly [Tick, EntityId, AssetClass, SiteId];
export type SightingTuple = readonly [Tick, EntityId, AssetClass, SiteId];
export type ResultTuple = readonly [Outcome['kind'], Tick];
export type ReplayDraft = readonly (OrderSetName | '$recon')[];
export interface ReplayRun {
  readonly seed: AttemptSeed;
  readonly variant: VariantId;
  readonly reconSite: StrikeSite;
  readonly recon: ReconOrderSet;
}
export interface ReplayFixtures {
  readonly audience: 'authoritative-test-only';
  readonly expansion: string;
  readonly orders: Readonly<Record<OrderSetName, readonly OrderTuple[]>>;
  readonly eventTuples: Readonly<Record<'sample' | 'upload' | 'wake' | 'kill' | 'capture', readonly string[]>>;
  readonly expected: {
    readonly opening: ResultTuple;
    readonly hold: ResultTuple;
    readonly raid: ResultTuple;
    readonly ambushTick: Tick;
    readonly launchTick: Tick;
    readonly upload: UploadTuple;
  };
  readonly mainRuns: readonly ReplayRun[];
  readonly mainSequence: readonly (
    | { readonly command: 'Plan+Resolve'; readonly initialSeed?: AttemptSeed; readonly draft: ReplayDraft; readonly expect: readonly string[] }
    | { readonly command: 'Reset'; readonly seed: AttemptSeed | '$seed'; readonly expect: string }
  )[];
  readonly counterexamples: readonly ({ readonly from: 'main hold' | 'fresh'; readonly draft: ReplayDraft; readonly expect: readonly string[]; readonly next?: { readonly draft: ReplayDraft; readonly expect: readonly string[] } }
    & ({ readonly runs: 'mainRuns' } | { readonly seed: AttemptSeed; readonly reconSite: StrikeSite }))[];
  readonly retryPair: {
    readonly prior: { readonly seed: AttemptSeed; readonly reconSite: StrikeSite; readonly draft: ReplayDraft; readonly expect: readonly string[] };
    readonly sequence: readonly string[];
    readonly beforeFreshIntel: {
      readonly playerEcho: { readonly capture: CaptureTuple; readonly yardSightings: readonly SightingTuple[] };
      readonly yardEchoLabel: string;
      readonly locks: readonly [];
      readonly draft: readonly [];
      readonly candidateCount: number;
      readonly compare: readonly string[];
      readonly neverExpose: readonly string[];
    };
    readonly freshDraft: ReplayDraft;
    readonly freshReconSite: StrikeSite;
    readonly cases: readonly {
      readonly id: 'same-site' | 'changed-site';
      readonly resetSeed: AttemptSeed;
      readonly privateStartingSite: StrikeSite;
      readonly expectedDeliveredSample: SampleTuple;
      readonly privatePrunedBySample: readonly VariantId[];
      readonly result: ResultTuple;
    }[];
    readonly freshCommon: {
      readonly privateUpload: UploadTuple;
      readonly aiWake: WakeTuple;
      readonly publicKills: readonly KillTuple[];
      readonly extraPlayerEnemySightings: readonly SightingTuple[];
    };
  };
}
export const workforceCapacity = (base: number, assets: Iterable<Asset>, faction: Faction) => {
  let total = base;
  for (const asset of assets) if (asset.faction === faction
    && (asset.assetClass === 'Habitat' || asset.assetClass === 'HABITAT')) total += asset.workforce ?? 1;
  return total;
};