import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';
import { siteName, type EpochResult } from '../model.js';

const outerSites = ['proxima-b', 'barnard-b', 'ross-128-b'] as const;
type OuterSite = typeof outerSites[number];
const isOuter = (site: string): site is OuterSite => outerSites.some((outer) => outer === site);
export const scannerId = 'scanner-1';
export const scoutId = 'scout-1';
export const wormholeDeadline = 5;

export type Mission1DiagnosticCode = 'RESET_TRAP' | 'VOLATILE_SCAN_BREACH' | 'LATE_RECALL'
  | 'SEQUENTIAL_TIMEOUT' | 'PARTIAL_REWIND_TIMEOUT' | 'MISSING_RETURN_TRIP' | 'NO_CRYSTALS'
  | 'UNSCANNED_BLIND_BREACH' | 'LOCKED_SCANNER_EDIT';
export type Mission1Status = {
  readonly hadLockedScannerInPriorAttempt: boolean;
  readonly diagnostic?: { readonly code: Exclude<Mission1DiagnosticCode, 'LOCKED_SCANNER_EDIT'>; readonly message: string };
} & (
  | { readonly volatileSystem: 'uncollapsed'; readonly safeSystem?: never; readonly transmitTick?: never; readonly lockedIntel?: never }
  | { readonly volatileSystem: OuterSite; readonly safeSystem: OuterSite; readonly transmitTick: number; readonly lockedIntel: string }
);

export const scoutUplinkNotice = 'Equipped with deep-scan sample collector; no Ansible uplink\u2014must return samples to Earth';
export const lockedScannerEditMessage = (tick: number) =>
  `Scanner-1's path is locked through Tick ${tick} because it transmitted its report. Leave Scanner-1 alone and edit your dashed Ghost Scout-1 at Tick 0 instead.`;

export function newWormholeAttempt(previous?: Mission1Status): Mission1Status {
  return { volatileSystem: 'uncollapsed', hadLockedScannerInPriorAttempt: !!previous
    && (previous.hadLockedScannerInPriorAttempt || previous.volatileSystem !== 'uncollapsed') };
}

const blindMessage = "Without a Scanner Transmit, Scout-1 scanned blind and hit the volatile vein. Send Scanner-1 to sweep an exoplanet, then return to Earth and Transmit before the Scout's scan finishes.";

function coaching(code: Exclude<Mission1DiagnosticCode, 'LOCKED_SCANNER_EDIT' | 'UNSCANNED_BLIND_BREACH'>, volatile: OuterSite, safe: OuterSite) {
  const volatileName = siteName(volatile);
  const safeName = siteName(safe);
  switch (code) {
    case 'RESET_TRAP': return `Reset erased your Scanner's lock, so the unstable vein wasn't pinned anymore and shifted to ${volatileName}. Keep the locked report\u2014scrub the timeline slider back to Tick 0 instead of resetting.`;
    case 'VOLATILE_SCAN_BREACH': return `Your Scanner's warning (DO NOT SCAN ${volatileName.toUpperCase()}) is now locked in history\u2014but Scout-1 never transmitted, so it's still a Ghost. Don't Reset! Scrub the timeline back to Tick 0 and redirect Scout-1 to ${safeName}.`;
    case 'LATE_RECALL': return `Good instinct pulling Scout-1 off ${volatileName}, but there aren't enough ticks left to cross to ${safeName} and return before Tick 5. Don't react in the present\u2014scrub back to Tick 0 and change where Scout-1 launched.`;
    case 'SEQUENTIAL_TIMEOUT': return `The wormhole goes critical at Tick 5\u2014too fast to wait for Scanner-1 before launching. Your Scanner's report is already locked; scrub back to Tick 0 and launch Scout-1 to ${safeName} in parallel.`;
    case 'PARTIAL_REWIND_TIMEOUT': return `So close\u2014Scout-1 needs all 5 ticks to fly out, complete its 3-tick scan & retrieval, and return to Earth. Scrub all the way back to Tick 0 so it leaves Earth immediately for ${safeName}.`;
    case 'MISSING_RETURN_TRIP': return `Scout-1 finished scanning and retrieving the stabilizing crystals at ${safeName}\u2014now bring them home! Queue a move back to Earth at Tick 4 before the wormhole collapses.`;
    case 'NO_CRYSTALS': return `Scout-1 finished scanning, but this world has no stabilizing crystals. Keep the locked report and scrub back to Tick 0 to launch Scout-1 to ${safeName}.`;
  }
}

export function evaluateWormholeResolve(epoch: EpochResult, previous: Mission1Status): { epoch: EpochResult; status: Mission1Status } {
  const moves = epoch.events.flatMap((event) => event.kind === 'move' && event.unit.id === scoutId ? [event] : []);
  const launch = moves.find((move) => isOuter(move.to));
  const report = epoch.events.find((event) => event.kind === 'delivery' && event.carrier.id === scannerId
    && event.samples.some((sample) => isOuter(sample.site)));
  const { diagnostic: _previousDiagnostic, ...pinned } = previous;
  let status: Mission1Status = pinned;
  let collapsedNow = false;
  let lastScan: { site: OuterSite; tick: number; count: number } | undefined;
  let retrievedAt: number | undefined;
  let scannedNeutral = false;

  const finish = (tick: number, diagnostic: Mission1Status['diagnostic'] = undefined, won = false) => ({
    status: diagnostic ? { ...status, diagnostic } : status,
    epoch: { ...epoch, outcome: { kind: won ? 'survey-complete' as const : 'plan' as const, tick },
      // Preserve the locked delivery even if a replayed Ghost fails before it.
      events: epoch.events.filter((event) => event.tick <= Math.max(tick, report && status.transmitTick !== undefined ? report.tick : 0)),
      snapshots: epoch.snapshots.filter((frame) => frame.tick <= tick) },
  });
  const fail = (tick: number, code: Parameters<typeof coaching>[0], volatile: OuterSite, safe: OuterSite) =>
    finish(tick, { code, message: coaching(code, volatile, safe) });

  // Engine events use arrival ticks; the mission UI labels the preceding action tick.
  for (let tick = 1; tick <= wormholeDeadline; tick++) {
    // A report transmitted from Earth takes effect before the Scout's scan completes on the same tick.
    if (report?.kind === 'delivery' && report.tick === tick && status.volatileSystem === 'uncollapsed') {
      const current = moves.filter((move) => move.tick <= tick).at(-1)?.to;
      const targeted = current && isOuter(current) ? current : launch?.to;
      const scannerTarget = report.samples.filter((sample) => isOuter(sample.site)).at(-1)?.site;
      const volatile = targeted && isOuter(targeted) ? targeted : scannerTarget && isOuter(scannerTarget) ? scannerTarget : 'proxima-b';
      // When both ships chose the same world (or Scout stayed at Earth), break the tie in map order.
      const safe = outerSites.find((site) => site !== volatile && site !== scannerTarget)!;
      status = { ...status, volatileSystem: volatile, safeSystem: safe, transmitTick: tick - 1,
        lockedIntel: `DO NOT SCAN ${siteName(volatile).toUpperCase()} \u2014 SAFE CRYSTALS AT ${siteName(safe).toUpperCase()}` };
      collapsedNow = true;
    }

    const scan = epoch.events.find((event) => event.kind === 'sample' && event.tick === tick && event.observer.id === scoutId);
    if (scan?.kind === 'sample' && isOuter(scan.site)) {
      const count = lastScan?.site === scan.site && lastScan.tick === tick - 1 ? lastScan.count + 1 : 1;
      lastScan = { site: scan.site, tick, count };
      if (count === 3) {
        const volatile = status.volatileSystem;
        if (volatile === 'uncollapsed') return finish(tick, { code: 'UNSCANNED_BLIND_BREACH', message: blindMessage });
        if (volatile === scan.site) {
          return fail(tick, collapsedNow && previous.hadLockedScannerInPriorAttempt ? 'RESET_TRAP' : 'VOLATILE_SCAN_BREACH', volatile, status.safeSystem);
        }
        if (scan.site === status.safeSystem) retrievedAt = tick;
        else scannedNeutral = true;
      }
    }
    if (retrievedAt !== undefined && tick > retrievedAt && moves.some((move) => move.tick === tick && move.to === 'earth')) {
      return finish(tick, undefined, true);
    }
  }
  const { volatileSystem: volatile, safeSystem: safe } = status;
  if (volatile === 'uncollapsed') return finish(wormholeDeadline, { code: 'UNSCANNED_BLIND_BREACH', message: blindMessage });
  if (retrievedAt !== undefined && retrievedAt < wormholeDeadline) return fail(wormholeDeadline, 'MISSING_RETURN_TRIP', volatile, safe);
  if (scannedNeutral) return fail(wormholeDeadline, 'NO_CRYSTALS', volatile, safe);
  if (launch?.to === volatile && launch.tick <= 2 && moves.some((move) => move.from === volatile && move.tick >= 3)) {
    return fail(wormholeDeadline, 'LATE_RECALL', volatile, safe);
  }
  if (!launch || launch.tick >= 4 || (launch.tick === 3 && launch.to !== safe)) {
    return fail(wormholeDeadline, 'SEQUENTIAL_TIMEOUT', volatile, safe);
  }
  return fail(wormholeDeadline, 'PARTIAL_REWIND_TIMEOUT', volatile, safe);
}

export function dawnOfWormholeTravel(): HiddenStrikeLevel {
  const economy = { initialMaterials: 0, incomeByTick: {}, workforcePerTick: 0 };
  const rules = {
    setupTick: 0, lastTick: wormholeDeadline, edges: outerSites.map((site) => ['earth', site] as const),
    classes: {
      Scanner: { signature: 2, attack: 0, armor: 0, defense: 2 },
      Scout: { signature: 1, attack: 0, armor: 0, defense: 1 },
      AnsibleHub: { signature: 3, attack: 0, armor: 0, defense: 3 },
    },
    jobs: {}, hubRangeHops: 0, movementCooldowns: false, passiveScanning: true,
    scanSites: outerSites, transmitDisabledFor: [scoutId],
    scanMinimumByDwell: { standard: [4, 3, 2, 1], Scanner: [3, 2, 1] },
  } as const;
  const id = 'dawn-of-wormhole-travel';
  const variant: VariantPlan = {
    id, orders: [], evaluateTerminal: () => null,
    setup: { ...rules, resources: { player: economy, ai: economy }, initialAssets: [
      { id: 'earth-hub', assetClass: 'AnsibleHub', faction: 'player', site: 'earth' },
      { id: scannerId, assetClass: 'Scanner', faction: 'player', site: 'earth' },
      { id: scoutId, assetClass: 'Scout', faction: 'player', site: 'earth' },
    ] },
  };
  return {
    missionId: id, baselineSeed: 0, variantIds: [id],
    publicRules: { ...rules, sites: ['earth', ...outerSites], economy, templates: [],
      buildOutputIds: { Interceptor: [], Destroyer: [], Scanner: [], AnsibleHub: [], Habitat: [] } },
    getVariant: (key) => key === id ? variant : null,
    selectVariant: ({ compatibleIds }) => compatibleIds.includes(id) ? variant : null,
    expandReplayDraft: () => { throw new Error('Dawn of Wormhole Travel has no authored replay templates.'); },
    applyTemplate: () => ({ ok: false, issue: { code: 'invalid-template', message: 'No templates in this mission.', tick: null, slot: null, factId: null } }),
    pruneVariants: (ids, draft, ledger, replay, check) => ids.filter((key) => key === id && check(ledger, replay(variant, draft)).ok),
  };
}
