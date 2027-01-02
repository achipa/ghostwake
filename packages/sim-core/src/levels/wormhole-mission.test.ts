import { describe, expect, it } from 'vitest';
import type { Mission1DiagnosticCode, SessionPort } from '../client.js';
import { chartAt } from '../client.js';
import type { Draft } from '../model.js';
import { createSession } from '../session/index.js';
import { dawnOfWormholeTravel, scannerId, scoutId } from './wormhole-mission.js';

const start = (initialSeed = 0, retrySeed = initialSeed) => createSession({
  level: dawnOfWormholeTravel(), initialSeed, seedForReset: () => retrySeed,
});
// Order ticks identify the arrival frame (one more than the displayed action tick).
const move = (unitId: string, tick: number, site: string) => ({ kind: 'Move' as const, unitId, tick, site });
const launch = (site: string, tick = 1) => move(scoutId, tick, site);
const recall = (tick = 4) => move(scoutId, tick, 'earth');
const scoutUpload = { kind:'Transmit', unitId:scoutId, tick:5, receiverId:'earth-hub' } as const;
const scanner: Draft = [
  move(scannerId, 1, 'proxima-b'), move(scannerId, 3, 'earth'), { kind: 'Transmit', unitId: scannerId, tick: 4, receiverId: 'earth-hub' },
];
function resolve(session: SessionPort, draft: Draft) {
  const planned = session.dispatch({ kind: 'plan', draft });
  expect(planned.ok).toBe(true);
  expect(planned.state.preview.issues).toEqual([]);
  const result = session.dispatch({ kind: 'resolve' });
  expect(result.ok).toBe(true);
  return result.state;
}
const diagnostic = (session: SessionPort, draft: Draft, code: Mission1DiagnosticCode) =>
  expect(resolve(session, draft).mission1?.diagnostic?.code).toBe(code);

describe('Dawn of Wormhole Travel', () => {
  it('locks the starting ship names in setup', () => {
    const ships = dawnOfWormholeTravel().getVariant('dawn-of-wormhole-travel')!.setup.initialAssets
      .filter((asset) => asset.id !== 'earth-hub').map(({id,name}) => [id,name]);
    expect(ships).toEqual([['scanner-1','ESS Beagle'],['scout-1','ESS Acadia']]);
  });

  it.each([
    ['barnard-b','ross-128-b','BARNARD B','ROSS 128 B'],
    ['ross-128-b','barnard-b','ROSS 128 B','BARNARD B'],
  ])('pins Scout destination %s and lets only the Ghost reroute to %s', (volatile, safe, volatileName, safeName) => {
    const session = start();
    const first = resolve(session, [...scanner, launch(volatile)]);
    expect(first.mission1).toMatchObject({
      volatileSystem: volatile, safeSystem: safe, transmitTick: 3, diagnostic: { code: 'VOLATILE_SCAN_BREACH' },
      lockedIntel: `DO NOT SCAN ${volatileName} \u2014 SAFE CRYSTALS AT ${safeName}`,
    });
    expect(first.tick).toBe(4);
    expect(first.view.facts).toMatchObject([{ kind: 'delivery', delivery: {
      carrier: { id: scannerId }, tick: 4, endpoint: 'earth', samples: [{ tick: 2, site: 'proxima-b' }],
    } }]);
    expect(chartAt(first.view.rules, first.view.facts, 3).explored).toEqual(new Set(['earth']));
    expect(chartAt(first.view.rules, first.view.facts, 4).explored).toEqual(new Set(['earth', 'proxima-b']));
    expect(first.preview.frames.slice(2, 5).map((frame) => frame.scanDwell[scoutId])).toEqual([1, 2, 3]);
    const back = session.dispatch({ kind: 'scrub', tick: 0 }).state;
    expect(back.mission1).toEqual(first.mission1);
    expect(back.view.facts).toEqual(first.view.facts);
    diagnostic(session, [...scanner, launch(safe), recall()], 'MISSING_UPLOAD');
    const victory = resolve(session, [...scanner, launch(safe), recall(), scoutUpload]);
    expect(victory.view.outcome).toEqual({ kind: 'survey-complete', tick: 5 });
    expect(victory.view.facts).toEqual([
      ...first.view.facts,
      expect.objectContaining({ kind:'delivery', delivery:expect.objectContaining({
        carrier:expect.objectContaining({ id:scoutId }),
        receiver:expect.objectContaining({ id:'earth-hub' }), tick:5, endpoint:'earth',
        samples:expect.arrayContaining([expect.objectContaining({ site:safe, minimumSignature:3 })]),
      }) }),
    ]);
    expect(victory.mission1?.volatileSystem).toBe(volatile);
    expect(victory.mission1?.diagnostic).toBeUndefined();
  });

  it('keeps only the report already seen when rewinding unfinished playback', () => {
    const session = start();
    const planned = session.dispatch({ kind: 'plan', draft: [...scanner, launch('barnard-b')] });
    const projected = session.dispatch({ kind: 'resolve', previewOnly: true });
    expect(projected.state.mission1?.diagnostic?.code).toBe('VOLATILE_SCAN_BREACH');
    expect(session.getState()).toBe(planned.state);

    const beforeReport = session.dispatch({ kind: 'resolve', keepFacts: [] });
    expect(beforeReport.state.view.facts).toEqual([]);
    expect(beforeReport.state.mission1?.volatileSystem).toBe('uncollapsed');

    const afterReport = session.dispatch({ kind: 'resolve', keepFacts: projected.state.view.facts.map((fact) => fact.id) });
    expect(afterReport.state.view.facts).toEqual(projected.state.view.facts);
    expect(afterReport.state.mission1).toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'ross-128-b', transmitTick: 3 });
    expect(afterReport.state.mission1?.diagnostic).toBeUndefined();
    expect(afterReport.state.tick).toBe(planned.state.tick);
  });

  it('does not award crystals for scanning and returning from the Scanner’s neutral world', () => {
    const session = start();
    const scannerAtRoss: Draft = [move(scannerId, 1, 'ross-128-b'), ...scanner.slice(1)];
    const first = resolve(session, [...scannerAtRoss, launch('barnard-b')]);
    expect(first.mission1).toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'proxima-b' });
    diagnostic(session, [...scannerAtRoss, launch('ross-128-b'), recall()], 'NO_CRYSTALS');
    expect(session.getState().view.outcome.kind).not.toBe('survey-complete');
    expect(resolve(session, [...scannerAtRoss, launch('proxima-b'), recall(), scoutUpload]).view.outcome.kind).toBe('survey-complete');
  });

  it('does not win when the Scout uploads a neutral scan and cannot rewind that upload', () => {
    const session = start();
    resolve(session, [...scanner, launch('barnard-b')]);
    diagnostic(session, [...scanner, launch('proxima-b'), recall(), scoutUpload], 'WRONG_UPLOAD');
    expect(session.getState().view.outcome.kind).toBe('plan');
    expect(session.dispatch({ kind:'plan', draft:[...scanner, launch('ross-128-b'), recall(), scoutUpload] }).ok).toBe(false);
  });

  it('clears the pin on Reset and remembers it across empty attempts', () => {
    const session = start();
    resolve(session, [...scanner, launch('barnard-b')]);
    for (let count = 0; count < 2; count++) {
      const reset = session.dispatch({ kind: 'reset' }).state;
      expect(reset.mission1).toEqual({ volatileSystem: 'uncollapsed', hadLockedScannerInPriorAttempt: true });
      expect(reset.view.facts).toEqual([]);
      expect(reset.draft).toEqual([]);
    }
    diagnostic(session, [...scanner, launch('barnard-b')], 'RESET_TRAP');
    expect(session.getState().mission1?.volatileSystem).toBe('barnard-b');
  });

  it('coaches an early recall but keeps the original pin and clears interrupted dwell', () => {
    const session = start();
    resolve(session, [...scanner, launch('barnard-b')]);
    const state = resolve(session, [...scanner, launch('barnard-b'), recall(3), launch('ross-128-b',4)]);
    expect(state.mission1?.diagnostic?.code).toBe('LATE_RECALL');
    expect(state.preview.frames[3]?.scanDwell[scoutId]).toBeUndefined();
    expect(state.preview.frames[5]?.scanDwell[scoutId]).toBe(1);
  });

  it('coaches a sequential launch and a partial rewind separately', () => {
    const session = start();
    diagnostic(session, scanner, 'SEQUENTIAL_TIMEOUT');
    expect(session.getState().mission1).toMatchObject({ volatileSystem: 'ross-128-b', safeSystem: 'barnard-b' });
    diagnostic(session, [...scanner, launch('barnard-b',2)], 'PARTIAL_REWIND_TIMEOUT');
    diagnostic(session, [...scanner, launch('barnard-b',3)], 'PARTIAL_REWIND_TIMEOUT');
    diagnostic(session, [...scanner, launch('barnard-b')], 'MISSING_RETURN_TRIP');
  });

  it('keeps the seeded roles when the Scout arrives but has not scanned by the report', () => {
    expect(resolve(start(), [...scanner, launch('barnard-b',4)]).mission1)
      .toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'ross-128-b' });
  });

  it('uses Barnard b as the default resonance when the Scanner surveyed Ross 128 b', () => {
    const scannerAtRoss: Draft = [move(scannerId, 1, 'ross-128-b'), ...scanner.slice(1)];
    expect(resolve(start(), scannerAtRoss).mission1)
      .toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'proxima-b' });
  });

  it('uses the attempt seed to shift the crystal site when the Scout has no destination', () => {
    const session = start(0, 1);
    expect(resolve(session, scanner).mission1)
      .toMatchObject({ volatileSystem: 'ross-128-b', safeSystem: 'barnard-b' });

    session.dispatch({ kind: 'reset' });
    expect(resolve(session, scanner).mission1)
      .toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'ross-128-b' });
  });

  it('uses the attempt seed when the Scout targets the Scanner destination', () => {
    const session = start(0, 1);
    expect(resolve(session, [...scanner, launch('proxima-b')]).mission1)
      .toMatchObject({ volatileSystem: 'ross-128-b', safeSystem: 'barnard-b' });

    session.dispatch({ kind: 'reset' });
    expect(resolve(session, [...scanner, launch('proxima-b')]).mission1)
      .toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'ross-128-b' });
  });

  it('does not randomize a distinct Scout destination across seeds', () => {
    for (const seed of [0, 1, 2, 3]) {
      const first = resolve(start(seed), [...scanner, launch('barnard-b')]).mission1;
      const second = resolve(start(seed), [...scanner, launch('ross-128-b')]).mission1;
      expect(first).toMatchObject({ volatileSystem: 'barnard-b', safeSystem: 'ross-128-b' });
      expect(second).toMatchObject({ volatileSystem: 'ross-128-b', safeSystem: 'barnard-b' });
    }
  });

  it('fails blind at scan completion or the cutoff and does not pin a report sent after the breach', () => {
    const session = start();
    const lateReport: Draft = [...scanner.slice(0, 2), { kind: 'Transmit', unitId: scannerId, tick: 5, receiverId:'earth-hub' }];
    const blind = resolve(session, [...lateReport, launch('barnard-b')]);
    expect(blind.mission1).toMatchObject({ volatileSystem: 'uncollapsed', diagnostic: { code: 'UNSCANNED_BLIND_BREACH' } });
    expect(blind.tick).toBe(4);
    expect(blind.view.facts).toEqual([]);
    diagnostic(session, [], 'UNSCANNED_BLIND_BREACH');
    expect(session.getState().tick).toBe(5);
  });

  it('rejects locked Scanner edits, even in the implicit dwell slot', () => {
    const session = start();
    const pinned = resolve(session, [...scanner, launch('barnard-b')]);
    for (const tick of [1, 2, 3, 4]) {
      const result = session.dispatch({ kind: 'edit-draft', edits: [{ kind:'upsert', order: { kind:'Scan', unitId: scannerId, tick } }] });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.issues[0]).toMatchObject({
        diagnosticCode: 'LOCKED_SCANNER_EDIT', message: expect.stringContaining('locked through Tick 3'),
      });

      expect(result.state).toBe(pinned);
    }
  });

  it('rejects a Scanner upload from an exoplanet even after a successful sweep', () => {
    const session = start();
    const result = session.dispatch({ kind: 'plan', draft: [scanner[0]!,
      { kind: 'Transmit', unitId: scannerId, tick: 3, receiverId: 'earth-hub' },
    ] });
    expect(result.state.preview.issues).toContainEqual(expect.objectContaining({ message: 'Transmit requires a friendly hub within range.' }));
    expect(session.dispatch({ kind: 'resolve' }).ok).toBe(false);
    expect(session.getState().view.facts).toEqual([]);
  });

  it('disables a second ship’s upload to a busy hub for that tick only', () => {
    const session = start();
    const { state } = session.dispatch({ kind:'plan', draft:scanner });
    const upload = (tick: number) => state.preview.frames.find((frame) => frame.tick === tick)
      ?.units.find((unit) => unit.unitId === scoutId)?.actions.find(({value}) => value.kind === 'Transmit');
    expect(upload(4)?.issue?.message).toBe('This receiver already has an upload this tick.');
    expect(upload(5)?.issue).toBeNull();
  });

  it('does not pin a preview-only resolve', () => {
    const session = start();
    session.dispatch({ kind: 'plan', draft: [...scanner, launch('barnard-b')] });
    expect(session.dispatch({ kind: 'resolve', previewOnly: true }).state.mission1?.volatileSystem).toBe('barnard-b');
    expect(session.getState().mission1?.volatileSystem).toBe('uncollapsed');
    diagnostic(session, [...scanner, launch('barnard-b')], 'VOLATILE_SCAN_BREACH');
    expect(session.getState().mission1?.volatileSystem).toBe('barnard-b');
  });
});
