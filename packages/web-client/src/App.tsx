import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Box, Check, Crosshair, Eye, Factory, Flag, History, Home, LockKeyhole, Navigation, Orbit, Radar, Radio, RotateCcw, Satellite, Shield, Users, X } from 'lucide-react';
import type { Action, Asset, Disclosure, DraftEdit, Order, SessionPort, SessionState } from '@ghostwake/sim-core/client';
import { HULL_BASELINES, MONSTER_IDS, chartAt, crystalSignature, hullIdOf, hullStats, isAnsible, isHull, isPlayerBuildClass, makeShipBlueprint, passiveScanThresholds, scanReading, scanThresholds, scannerId, scoutId, siteName, wormholeDeadline } from '@ghostwake/sim-core/client';
import { StarMap } from './StarMap';
import { Timeline } from './Timeline';
import { ClassReference, type ClassReferenceKind } from './ClassReference';
import { firstContactRetryBrief, missionBriefs, missionDebrief } from './debrief';
import { actionTickLabel, assetName, buildName, classNameOf, entityName, factDescription, factExplanation, factName, factTick, mapLabel, sizeLabel, slotKey, slotOf } from './presentation';
import './board.css';

const siteOf = (fact: Disclosure) => fact.kind === 'delivery' ? fact.delivery.endpoint : fact.kind === 'wake' ? fact.endpoint : fact.site;
const isLockDisclosure = (fact: Disclosure) => fact.kind !== 'arrival' && fact.kind !== 'capture';
const signal = (fact: Disclosure) => fact.kind === 'kill' && fact.killer.assetClass === 'Dreadnought' && fact.site === 'earth'
  ? 'Dreadnought Mk 1 attacks Earth' : ({ chart:'Route chart received', wake:'Wake spotted', delivery:'Scan results received', kill:'Ship engaged', capture:'Earth captured', arrival:'Dreadnought Mk 1 at Earth' })[fact.kind];
const building = (asset: Asset) => !isHull(asset);
const outcomeText = {
  plan:'Planning', 'earth-lost':'Earth lost', 'strike-stopped':'Strike stopped',
  'survey-complete':'Survey complete', lockout:'Timeline locked out',
  'mission-complete':'Mission complete', 'mission-failed':'Mission failed',
};
const missionNames = {
  1:'Dawn of Wormhole Travel', 2:'We Are Not Alone',
  3:'Welcome to the Neighborhood', 4:'First Contact',
};
const walkthrough = [
  { id: 'chart', area: '.map-wrap', title: 'Star chart', text: <>
    <span><strong>Timeline moment:</strong> The moment the star map is displaying, can be moved BOTH forwards and backwards.</span>
    <span><strong>Wormhole connection:</strong> Every jump takes one tick, regardless of distance.</span>
    <span><strong>Planetary location:</strong> A world you can visit on the chart.</span>
  </> },
  { id: 'anatomy', area: '.map-wrap', title: 'Earth at a glance', text: <>
    <span><strong>Ghostwake:</strong> This animation means the ship's commands can still be altered.</span>
    <span><strong>Ship:</strong> A unit that can jump between systems.</span>
    <span><strong>Planet:</strong> A world you can visit.</span>
    <span><strong>Planet name:</strong> Identifies the world on the chart.</span>
    <span><strong>Scanned wake ceiling:</strong> The smallest detectable wake.</span>
    <span><strong>Building:</strong> A structure at the planet.</span>
  </> },
  { id: 'timeline', area: '.time-deck', title: 'Timeline', text: <>Press <strong>Resolve</strong> to execute your planned commands tick by tick. Playback pauses when new evidence locks. Press Continue to resume, or rewind to change unlocked commands.</> },
  { id: 'mission', area: '.mission-log', title: 'Mission', text: <>Open <strong>Mission &amp; log</strong> to find the mission briefing, objectives, and mission picker. The finalized events log records new locks as they appear.</> },
] as const;
const scanModes = [
  {name:'Scan Star', floor:3, description:'Detects large structures.'},
  {name:'Scan Planets', floor:2, description:'Detects medium-sized structures and ships.'},
  {name:'Scan System', floor:1, description:'Detailed scan of everything in the system.'},
] as const;
const scanSizes = [
  { size: 4, examples: 'Dreadnought/Carrier' }, { size: 3, examples: 'Cruiser/Tender' },
  { size: 2, examples: 'Scanner/Destroyer' }, { size: 1, examples: 'Scout/Interceptor' },
] as const;

function passiveScanTargets(asset: Asset, tick: number, { draft, preview, view }: SessionState) {
  if (view.rules.scanSites && !view.rules.scanSites.includes(asset.site)) return new Map<number, number>();
  const hull = hullIdOf(asset.assetClass);
  const bonus = (hull && asset.developmentFactors ? makeShipBlueprint(hull, asset.developmentFactors).stats.scanEfficiencyBonus
    : view.rules.classes[asset.assetClass]?.scanEfficiencyBonus ?? hullStats(asset.assetClass)?.scanEfficiencyBonus) ?? 0;
  const thresholds = new Map<number, number>();
  const frames = preview.frames.filter((frame) => frame.tick >= tick && frame.tick <= tick + 4);
  for (const frame of frames) {
    if (!frame.ownAssets.some((ship) => ship.id === asset.id && ship.site === asset.site) ||
      (frame.tick > tick && draft.some((order) => order.kind === 'Move' && order.unitId === asset.id && order.tick === frame.tick))) return thresholds;
    const minimum = frame.scanMinimums[asset.id];
    if (minimum !== undefined && !thresholds.has(minimum)) thresholds.set(minimum, frame.tick);
  }
  const last = frames.at(-1);
  if (view.rules.openEnded && last?.tick === view.rules.lastTick) {
    let depth = last.scanDwell[asset.id] ?? 0;
    for (let next = last.tick + 1; next <= tick + 4; next++) {
      const reading = scanReading(view.rules, asset.assetClass, depth, true, bonus);
      depth = reading.depth;
      const minimum = reading.minimumSignature;
      if (minimum !== undefined && !thresholds.has(minimum)) thresholds.set(minimum, next);
    }
  }
  return thresholds;
}

interface Playback {
  step: number; end: number; plannedEnd: number; running: boolean; previous: readonly Disclosure[];
  incoming: readonly Disclosure[]; received: number; stop: Disclosure | null; view: SessionState['view'];
  mission1: SessionState['mission1'];
  discoveryAcknowledged: boolean;
}

function advance(play: Playback): Playback | null {
  if (play.step >= play.end) return null;
  const step = play.step + 1;
  let received = play.received;
  while (received < play.incoming.length && factTick(play.incoming[received]!) <= step) received++;
  const disclosed = play.incoming.slice(play.received,received);
  const lock = disclosed.find(isLockDisclosure);
  const capture = disclosed.find((fact) => fact.kind === 'capture');
  const stop = lock ? capture ?? disclosed.find((fact) => fact.kind === 'chart') ?? lock : null;
  return { ...play, step, received, running:!stop, stop };
}

interface AppProps { readonly session: SessionPort; readonly stage?: 1 | 2 | 3 | 4; readonly onNextMission?: (() => void) | undefined; readonly onResetCampaign?: (() => void) | undefined; readonly onChooseMission?: (stage: 1 | 2 | 3 | 4) => void }

export function App({ session, stage = 4, onNextMission, onResetCampaign, onChooseMission }: AppProps) {
  const state = useSyncExternalStore(session.subscribe,session.getState,session.getState);
  const [tour, setTour] = useState<number | null>(stage === 1 ? 0 : null);
  return <Board key={state.attempt} session={session} state={state} stage={stage} onNextMission={onNextMission} onResetCampaign={onResetCampaign} {...(onChooseMission && {onChooseMission})} tour={tour} setTour={setTour}/>;
}

function Board({ session, state, stage = 4, onNextMission, onResetCampaign, onChooseMission, tour, setTour }: AppProps & { state: SessionState; tour: number | null; setTour: (step: number | null) => void }) {
  const { view, preview, draft, attempt, mission1 } = state;
  const tourStep = tour === null ? undefined : walkthrough[tour];
  const board = useRef<HTMLElement>(null);
  const tourNext = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!tourStep) return;
    board.current?.querySelector(tourStep.area)?.scrollIntoView({block:'center'});
    tourNext.current?.focus({preventScroll:true});
  }, [tourStep]);
  const [play, setPlay] = useState<Playback | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [missionOpen, setMissionOpen] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [reference, setReference] = useState<ClassReferenceKind | null>(null);
  const [confirm, setConfirm] = useState<'resolve' | 'retry' | 'campaign' | null>(null);
  const [selection, setSelection] = useState<readonly string[]>([]);
  const [mapHover, setMapHover] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  const mapWrap = useRef<HTMLDivElement>(null);
  const shipAnchor = useRef<SVGGElement>(null);
  const shipMenu = useRef<HTMLElement>(null);
  const setTool = (id: string | null) => setSelection(id ? [id] : []);
  const [site, setSite] = useState('earth');
  const [siteMenu, setSiteMenu] = useState(false);
  const [highlighted, setHighlighted] = useState<Order | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [note, setNote] = useState('');
  const [selectedFact, setFact] = useState<string>();
  const [visited, setVisited] = useState(1);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (confirm) dialog.current?.showModal(); }, [confirm]);
  useEffect(() => {
    if (!play?.running) return;
    const timer = window.setTimeout(() => {
      const next = advance(play);
      if (!next || next.stop?.kind === 'capture') session.dispatch({kind:'resolve'});
      setPlay(next);
    }, 460);
    return () => window.clearTimeout(timer);
  }, [play,session]);

  const tick = play?.step ?? state.tick;
  const position = tick+1;
  const facts = play ? [...play.previous,...play.incoming.slice(0,play.received)] : view.facts;
  const finalizedEvents = facts.filter(isLockDisclosure).sort((a,b) => factTick(a)-factTick(b));
  const pin = play?.mission1;
  const reportTick = pin?.transmitTick;
  const scannerReport = reportTick === undefined ? undefined : facts.find((fact) =>
    fact.kind === 'delivery' && fact.delivery.carrier.id === scannerId && fact.delivery.tick === reportTick + 1);
  const visibleIntel = mission1?.lockedIntel ?? (scannerReport ? pin?.lockedIntel : undefined);
  const scannedSystem = scannerReport?.kind === 'delivery' ? scannerReport.delivery.samples.find(({site}) =>
    play?.view.rules.scanSites?.includes(site))?.site : undefined;
  const discovery = play?.stop && !play.discoveryAcknowledged && !mission1?.lockedIntel && pin && pin.volatileSystem !== 'uncollapsed' && scannedSystem
    ? `Crystals in ${siteName(scannedSystem)} are sadly not resonating with the wormhole...${scannedSystem === pin.volatileSystem ? '' : ` But with the crystals in ${siteName(pin.volatileSystem)}!`} This means ${siteName(pin.safeSystem)} is our only hope!`
    : undefined;
  const acknowledgeDiscovery = () => setPlay((current) => current && { ...current, discoveryAcknowledged:true });
  const discoveryDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (discovery) discoveryDialog.current?.showModal(); }, [discovery]);
  const playbackView = play?.view ?? view;
  const chart = chartAt(playbackView.rules, facts, tick);
  const terminal = !play && view.outcome.kind !== 'plan';
  const resolvedDebugView = play || terminal ? playbackView : undefined;
  const debugMap = useMemo(() => showAll ? session.getDebugMap?.(tick, resolvedDebugView) : undefined,
    [showAll, session, tick, resolvedDebugView, draft, view]);
  const complete = terminal && (view.outcome.kind === 'survey-complete' || view.outcome.kind === 'strike-stopped'
    || view.outcome.kind === 'mission-complete');
  const missionPicker = onChooseMission && <select aria-label="Mission picker" value={stage} onChange={(event) => onChooseMission(Number(event.target.value) as 1 | 2 | 3 | 4)}>
    {[1,2,3,4].map((number) => <option key={number} value={number}>{missionNames[number as 1 | 2 | 3 | 4]}</option>)}
  </select>;
  const checkpoint = play?.stop?.kind === 'chart';
  const editable = !play && !terminal && !confirm;
  const mapEditable = editable && (!mission1 || tick < wormholeDeadline);
  const projected = preview.frames.find((frame) => frame.tick === tick);
  const known = ((play || terminal) ? playbackView.settledFrames.find((frame) => frame.tick === tick) : projected) ?? view.initial;
  const selectedAssets = known.ownAssets.filter((entry) => selection.includes(entry.id));
  const transientAsset = mapHover ?? mapFocus;
  const focusedAssets = transientAsset && known.ownAssets.some(({id}) => id === transientAsset) ? [transientAsset] : selectedAssets.map(({id}) => id);
  const asset = selectedAssets.length === 1 ? selectedAssets[0] : undefined;
  const anchoredShip = mapEditable && asset && isHull(asset) ? asset.id : undefined;
  useLayoutEffect(() => {
    if (!anchoredShip) return;
    let frame: number;
    const positionMenu = () => {
      const { current: anchor } = shipAnchor;
      const { current: menu } = shipMenu;
      const { current: wrap } = mapWrap;
      if (anchor?.ownerSVGElement && menu && wrap) {
        const chart = anchor.ownerSVGElement.getBoundingClientRect();
        const origin = wrap.getBoundingClientRect();
        const ship = anchor.getBoundingClientRect();
        const gap = 8;
        const timeline = board.current?.querySelector<HTMLElement>('.timeline-overlay:not([hidden])')?.getBoundingClientRect();
        const left = Math.max(0,chart.left,timeline?.right ?? 0)+gap;
        const right = Math.min(document.documentElement.clientWidth,chart.right)-gap;
        const top = Math.max(0,chart.top)+gap;
        const bottom = Math.min(window.innerHeight,chart.bottom)-gap;
        const before = ship.left-gap-left;
        const after = right-ship.right-gap;
        const idealWidth = Math.min(290,right-left);
        const side = after >= idealWidth || after >= before ? 'right' : 'left';
        const sideRoom = side === 'right' ? after : before;
        const beside = sideRoom >= Math.min(160,idealWidth);
        const width = beside ? Math.min(idealWidth,sideRoom) : idealWidth;
        const below = bottom-ship.bottom-gap;
        const above = ship.top-gap-top;
        const maxHeight = beside ? bottom-top : Math.max(below,above);
        menu.style.width = `${width}px`;
        menu.style.maxHeight = `${maxHeight}px`;
        const height = menu.offsetHeight;
        const x = beside ? (side === 'right' ? ship.right+gap : ship.left-gap-width)
          : Math.min(Math.max(ship.left,left),right-width);
        const y = beside ? Math.min(Math.max(ship.top+(ship.height-height)/2,top),bottom-height)
          : below >= above ? ship.bottom+gap : ship.top-gap-height;
        menu.style.left = `${x-origin.left}px`;
        menu.style.top = `${y-origin.top}px`;
      }
      // The SVG ship can be in flight between rendered ticks.
      frame = requestAnimationFrame(positionMenu);
    };
    positionMenu();
    return () => cancelAnimationFrame(frame);
  }, [anchoredShip]);
  const assetSize = asset && hullStats(asset.assetClass)?.size;
  const passive = view.rules.passiveScanning !== false;
  const scanTargets = passive && mapEditable && asset && !building(asset) ? passiveScanTargets(asset,tick,state) : null;
  const scanChoices = new Map<number, (typeof scanSizes)[number]>();
  if (scanTargets) for (const option of scanSizes) {
    const target = Math.min(...Array.from(scanTargets, ([minimum, step]) => minimum <= option.size ? step : Infinity));
    if (Number.isFinite(target)) scanChoices.set(target, option);
  }
  const focus = facts.find((fact) => fact.id === selectedFact);
  const latestDraft = Math.max(0,...draft.map((order) => order.tick));
  const plannedCompletion = Math.max(0,...preview.frames.flatMap((frame) => frame.jobs.map((job) => job.completionTick+1)));
  const plannedEnd = Math.max(3,latestDraft+2,plannedCompletion,visited+1,position+1,...view.settledFrames.map((frame) => frame.tick+1));
  const modes = new Set(known.ownAssets.filter((entry) => view.rules.automaticEngage && !building(entry)
    && (view.rules.classes[entry.assetClass] ?? hullStats(entry.assetClass))!.attack > 0).map((entry) => entry.id));
  for (const order of [...draft].sort((first,second) => first.tick-second.tick || Number(first.kind === 'Raid')-Number(second.kind === 'Raid'))) {
    if (order.tick > tick || (!view.rules.persistentStances && order.tick !== tick)) continue;
    if (order.kind === 'Stance') {
      if (order.stance === 'Engage') modes.add(order.unitId); else modes.delete(order.unitId);
    } else if (order.kind === 'Raid' && view.rules.automaticEngage) modes.add(order.unitId);
  }
  const producing = new Set(known.jobs.flatMap((job) => job.status === 'active' && job.order.source.kind === 'yard' ? [job.order.source.yardId] : []));
  const habitat = known.jobs.find((job) => job.order.assetClass === 'Habitat' && job.status === 'active');
  const lostHome = facts.some((fact) => fact.kind === 'capture' && fact.site === 'earth');
  const failed = lostHome || (terminal && (view.outcome.kind === 'earth-lost' || view.outcome.kind === 'lockout'
    || view.outcome.kind === 'mission-failed'));
  const debrief = missionDebrief(facts,terminal ? view.outcome.kind : undefined,stage);
  const completion = terminal && (complete || view.outcome.kind === 'strike-stopped') ? debrief : null;
  const [completionAcknowledged, setCompletionAcknowledged] = useState(false);
  const completionDialog = useRef<HTMLDialogElement>(null);
  const showCompletion = !!completion && !completionAcknowledged;
  useEffect(() => { if (showCompletion) completionDialog.current?.showModal(); }, [showCompletion]);
  const dispatch = debrief ?? (stage === 4 && attempt > 1 ? firstContactRetryBrief : missionBriefs[stage]);
  const end = mission1 ? wormholeDeadline + 1 : terminal || failed ? playbackView.outcome.tick+1 : play ? Math.max(play.plannedEnd,position) : view.rules.openEnded ? plannedEnd : Math.min(view.rules.lastTick+1,plannedEnd);
  const diagnostic = play ? undefined : mission1?.diagnostic;
  const scoutAway = mission1 && known.ownAssets.some(({id,site}) => id === scoutId && site !== 'earth');
  const retrievalTicks = passiveScanThresholds(crystalSignature,HULL_BASELINES.SCOUT.scanEfficiencyBonus).length;
  const retrievalProgress = scoutAway ? Math.min(projected?.scanDwell[scoutId] ?? 0, retrievalTicks) : 0;
  const guideRewind = !!diagnostic && ['VOLATILE_SCAN_BREACH', 'LATE_RECALL', 'SEQUENTIAL_TIMEOUT', 'PARTIAL_REWIND_TIMEOUT', 'NO_CRYSTALS'].includes(diagnostic.code);
  const requestRetry = () => setConfirm('retry');
  const delivered = new Set(facts.flatMap((fact) => fact.kind === 'delivery' && fact.delivery.carrier.id === 'recon'
    ? fact.delivery.samples.map((sample) => sample.site) : []));
  const plannedScans = new Set(preview.frames.flatMap((frame) => frame.ownAssets.flatMap((ship) => {
    const minimum = frame.scanMinimums[ship.id];
    return ship.id === 'recon' && minimum !== undefined && (!passive || frame.tick <= tick) ? [ship.site] : [];
  })));
  const homeUploadPlanned = draft.some((order) => order.kind === 'Transmit' && order.receiverId === 'earth-hub'
    && preview.frames.find((frame) => frame.tick === order.tick)?.ownAssets.some((entry) => entry.id === order.unitId && entry.site === 'earth'));
  const surveySites = ['barnard-b', 'ross-128-b'];
  const surveyed = surveySites.some((next) => delivered.has(next));
  const scoutLost = stage === 4 && facts.some((fact) => fact.kind === 'kill' && fact.victim.id === 'recon');
  const sightedYard = facts.some((fact) => fact.kind === 'delivery' && fact.delivery.samples.some((sample) =>
    sample.detected.some((contact) => contact.assetClass === 'Shipyard')));
  const held = facts.some((fact) => fact.kind === 'arrival');
  const hint = mission1 || stage !== 4 ? undefined
    : sightedYard && held ? 'Earth held. Rewind without changing the upload. Order ESS Formidable (Destroyer Mk 1) to raid the sighted yard after the upload but before launch.'
    : sightedYard ? 'Yard sighted. Rewind now to keep the upload locked, then send ESS Formidable (Destroyer Mk 1) to raid the yard before launch.'
    : surveyed ? 'Survey received. If it found no yard, escort ESS Arctowski (Scanner Mk 1) to the other branch.'
    : attempt === 1 ? 'Send ESS Arctowski (Scanner Mk 1) through Proxima b to Barnard b or Ross 128 b. Plan one round to scan for size L, then return to Earth to transmit. Leave ESS Formidable (Destroyer Mk 1) at Earth.'
    : 'If ESS Arctowski (Scanner Mk 1) was ambushed last cycle, escort it with ESS Formidable (Destroyer Mk 1). After uploading a yard sighting, rewind and plan a raid before launch.';
  const transmittedMonsters = new Set(facts.flatMap((fact) => fact.kind === 'delivery'
    && fact.delivery.endpoint === 'earth' && fact.delivery.receiver.id === 'earth-hub'
    ? fact.delivery.samples.flatMap((sample) => sample.detected.flatMap((asset) =>
      MONSTER_IDS.includes(asset.id as typeof MONSTER_IDS[number]) ? [asset.id] : [])) : []));
  const operationalColonies = new Set(known.ownAssets.filter((asset) =>
    asset.faction === 'player' && (asset.assetClass === 'Habitat' || asset.assetClass === 'HABITAT')).flatMap((habitat) =>
    known.ownAssets.some((asset) => asset.faction === 'player' && asset.site === habitat.site
      && asset.assetClass === 'EXTRACTOR') ? [habitat.site] : []));
  const surveyShipsLost = stage === 2 && transmittedMonsters.size < 3
    && !known.ownAssets.some((asset) => isHull(asset) && asset.assetClass === 'SCOUT')
    && !known.ownAssets.some((asset) => isHull(asset) && asset.assetClass === 'SCANNER');

  function scrub(step: number) {
    if (play && !failed) {
      if (play.running || step > play.step || (step === play.step && !checkpoint)) return;
      const result = session.dispatch({kind:'resolve',keepFacts:facts.map((fact) => fact.id)});
      if (!result.ok) { setNote(result.issues[0]?.message ?? 'Unable to go back in this timeline.'); return; }
    }
    setPlay(null);
    const result = session.dispatch({kind:'scrub',tick:step});
    setVisited((previous) => result.state.tick < state.tick
      ? result.state.tick + 1
      : Math.max(previous,result.state.tick+1));
    setNote(''); setTool(null); setSiteMenu(false);
  }
  function edit(edits: readonly DraftEdit[], step?: number) {
    if (!editable) return false;
    const result = session.dispatch({kind:'edit-draft',edits,requireLegal:true});
    if (!result.ok) { setNote(result.issues[0]?.message ?? 'This change conflicts with the timeline.'); return false; }
    setNote(''); setTool(null); setSiteMenu(false);
    if (step !== undefined) session.dispatch({kind:'scrub',tick:step});
    return true;
  }
  function place(unit: Asset, action: Action, count=1) {
    const step = position;
    const orders = Array.from({length:count},(_,index) => ({...action,tick:step+index,unitId:unit.id}));
    if (!mission1 && orders.some((next) => draft.some((old) => slotKey(slotOf(old)) === slotKey(slotOf(next))))) { setNote('That transition already has an order. Move or delete it first.'); return; }
    edit(orders.map((order) => ({kind:'upsert',order})),step+count-1);
  }
  function moveShips(ships: readonly Asset[], destination: string, advance: 'arrival' | 'ready') {
    if (ships.some(({site: origin}) => !chart.edges.some(([left,right]) =>
      (left === origin && right === destination) || (right === origin && left === destination)))) {
      setNote('Every selected ship must be one jump from the destination. Choose a highlighted system.');
      return;
    }
    const orders = ships.map(({id}): Order => ({kind:'Move',unitId:id,site:destination,tick:position}));
    if (!mission1 && orders.some((next) => draft.some((old) => slotKey(slotOf(old)) === slotKey(slotOf(next))))) {
      setNote('That transition already has an order. Move or delete it first.');
      return;
    }
    const cooldown = advance === 'ready' && view.rules.movementCooldowns !== false
      ? Math.max(0,...ships.map(({assetClass,developmentFactors}) => {
        const hull = hullIdOf(assetClass);
        return (hull && developmentFactors ? makeShipBlueprint(hull,developmentFactors).stats.cooldown
          : view.rules.classes[assetClass]?.cooldown ?? hullStats(assetClass)?.cooldown) ?? 0;
      }))
      : 0;
    if (edit(orders.map((order) => ({kind:'upsert',order})),position+cooldown) && ships.length > 1) {
      setSelection(ships.map(({id}) => id));
    }
  }
  function selectSite(next: string) {
    const ships = selectedAssets.filter(isHull);
    if (mapEditable && ships.length && ships.some((ship) => ship.site !== next)) {
      moveShips(ships,next,'arrival');
      return;
    }
    setSite(next); setTool(null); setSiteMenu(true); setNote('');
  }
  function begin() {
    setConfirm(null); setTool(null); setSiteMenu(false); setFact(undefined); setNote('');
    const result = session.dispatch({kind:'resolve',previewOnly:true});
    if (!result.ok) { setNote(result.issues[0]?.message ?? 'Unable to resolve this plan.'); return; }
    const previous = view.facts.filter((fact) => fact.kind !== 'arrival');
    const seen = new Set(previous.map((fact) => fact.id));
    const incoming = result.state.view.facts.filter((fact) => !seen.has(fact.id)).sort((a,b) => factTick(a)-factTick(b));
    setPlay({step:0,end:result.state.view.outcome.tick,plannedEnd:end,running:true,previous,view:result.state.view,mission1:result.state.mission1,
      incoming,received:0,stop:null,discoveryAcknowledged:false});
  }
  function transport() {
    if (!play) { if (failed) requestRetry(); else setConfirm('resolve'); return; }
    if (failed && play.stop?.kind === 'capture') { setPlay(null); return; }
    if (!play.running && play.step === play.end && play.received === play.incoming.length) { session.dispatch({kind:'resolve'}); setPlay(null); return; }
    setPlay({...play,running:!play.running,stop:null});
  }
  const actionStep = position;
  const actionFrame = preview.frames.find((frame) => frame.tick === actionStep);
  const options = actionFrame?.units.find((entry) => entry.unitId === asset?.id);
  const uploads = options?.actions.filter(({value}) => value.kind === 'Transmit') ?? [];
  const deploy = options?.actions.find(({value}) => value.kind === 'DeployColony');
  const hull = asset && hullIdOf(asset.assetClass);
  const utilityShip = !!hull && HULL_BASELINES[hull].role === 'UTILITY';
  const nextStance = draft.find((order) => order.kind === 'Stance' && order.unitId === asset?.id && order.tick === actionStep);
  const nextRaid = draft.some((order) => order.kind === 'Raid' && order.unitId === asset?.id && order.tick === actionStep);
  const nextEngaged = (view.rules.automaticEngage && nextRaid) || (nextStance?.kind === 'Stance' ? nextStance.stance === 'Engage'
    : !!(asset && (view.rules.persistentStances || view.rules.automaticEngage) && modes.has(asset.id)));
  const canRaid = view.rules.automaticEngage || nextEngaged;
  const canEngage = !!asset && (view.rules.classes[asset.assetClass] ?? hullStats(asset.assetClass))!.attack > 0;
  const builds = actionFrame?.builds.filter(({value}) => value.source.kind === 'yard'
    ? value.source.yardId === asset?.id
    : value.source.site === site && (!selectedAssets.length || selectedAssets.some((entry) => !isHull(entry)))) ?? [];
  const siteBuildOptions = new Map<string, (typeof builds)[number]>();
  for (const option of builds.filter(({value}) => value.source.kind === 'independent'
    && !draft.some((order) => order.kind === 'Build' && order.outputId === value.outputId))) {
    const current = siteBuildOptions.get(option.value.assetClass);
    if (!current || (!option.issue && current.issue)) siteBuildOptions.set(option.value.assetClass, option);
  }
  const siteBuilds = [...siteBuildOptions.values()];
  const highlight = highlighted && draft.includes(highlighted) ? highlighted : null;
  const yardBuilds = new Map(builds.filter(({value}) => !draft.some((order) => order.kind === 'Build' && order.outputId === value.outputId))
    .map((option) => [option.value.outputId,option]));
  if (asset?.assetClass === 'Shipyard') for (const frame of preview.frames) {
    if (frame.tick <= actionStep) continue;
    for (const option of frame.builds) {
      const {value,issue} = option;
      if (issue || value.source.kind !== 'yard' || value.source.yardId !== asset.id || draft.some((order) => order.kind === 'Build' && order.outputId === value.outputId)) continue;
      const current = yardBuilds.get(value.outputId);
      if (!current || current.issue) yardBuilds.set(value.outputId,option);
    }
  }
  const hullBuilds = new Map<string, (typeof builds)[number]>();
  for (const option of yardBuilds.values()) {
    const current = hullBuilds.get(option.value.assetClass);
    if (!current || (!option.issue && (current.issue || option.value.tick < current.value.tick))) hullBuilds.set(option.value.assetClass,option);
  }
  const buildTerms = (build: Extract<Order, {kind:'Build'}>) => {
    if (!isPlayerBuildClass(build.assetClass)) return '';
    const rule = view.rules.jobs[build.assetClass];
    return rule ? `${rule.materials} materials · ${rule.workforce} workforce · ${rule.duration} rounds` : '';
  };
  const scheduleBuild = (build: Extract<Order, {kind:'Build'}>) => {
    const rule = isPlayerBuildClass(build.assetClass) ? view.rules.jobs[build.assetClass] : undefined;
    return !!rule && edit([{kind:'upsert',order:build}],build.tick+rule.duration);
  };
  const inspect = (fact: Disclosure, step=factTick(fact), location=siteOf(fact)) => {
    if (play?.running) return;
    scrub(step); setSite(location); setFact(fact.id);
  };

  return <main ref={board} className="ge-board" data-tour={tourStep?.id} aria-label="Ghostwake command board">
    <header className="ge-header" inert={!!tourStep}><div className="ge-brand"><span className="ge-brand-icon"><Orbit size={23}/></span><div><p className="ge-kicker">Ghostwake / Mission 0{stage}</p><h1>{missionNames[stage]}</h1></div></div>
      <div className="ge-command"><span className="ge-attempt">Cycle {String(attempt).padStart(2,'0')}</span>{failed
        ? <button className="ge-outcome failure-action" onClick={requestRetry}>{lostHome ? 'Earth lost' : outcomeText[view.outcome.kind]}</button>
        : <span role="status" className="ge-outcome">{mission1 && complete ? 'Victory' : play ? (play.running ? 'Resolving' : 'Playback paused') : outcomeText[view.outcome.kind]}</span>}
      {session.getDebugMap && <button aria-pressed={showAll} title="Show all planets and ships (debug view)" onClick={() => setShowAll(!showAll)}>Show all</button>}
      <button className={failed ? 'failure-action' : undefined} disabled={(!!play && !failed) || !!confirm} aria-label="Reset attempt" title="Reset current mission attempt" onClick={failed ? requestRetry : () => session.dispatch({kind:'reset'})}><RotateCcw size={16}/></button>
      {onResetCampaign && <button aria-label="Reset campaign" title="Reset campaign" onClick={() => setConfirm('campaign')}><History size={16}/></button>}</div></header>
    <div className="operations" inert={!!tourStep}><section className="flight-board" aria-label="Flight desk">
      <div className="map-controls">
        <button aria-expanded={timelineOpen} aria-controls="timeline-overlay" onClick={() => { setTimelineOpen(!timelineOpen); setHighlighted(null); }}>Timeline</button>
        <button aria-expanded={missionOpen} aria-controls="mission-log" onClick={() => setMissionOpen(!missionOpen)}><Flag size={15}/>Mission &amp; log</button>
      {note && <p className="flight-notice" role="alert">{note}</p>}
      </div>
      <div id="timeline-overlay" className="timeline-overlay" hidden={!timelineOpen}>
      <Timeline tick={position} end={end} facts={facts} draft={draft} focusedAssets={focusedAssets} assets={view.initial.ownAssets} onHighlight={setHighlighted} readOnly={!timelineOpen || !!play?.running || !!confirm || !!tourStep || !!reference} ordersClosed={!editable} canNext={(terminal || failed) ? tick < playbackView.outcome.tick : !play && (!!view.rules.openEnded || tick < view.rules.lastTick)}
        zeroBased={!!mission1} guideRewind={guideRewind} control={play ? play.running ? 'Pause' : 'Continue' : failed ? 'Retry' : 'Resolve'} canResolve={failed || !!play || (!terminal && preview.canResolve)} onControl={transport} onScrub={(next) => scrub(next-1)}
        onRemove={(orders) => edit(orders.map((order) => ({kind:'remove',slot:slotOf(order)})))} onRetime={(orders,next) => {
          const replacements = orders.map((order): Order => ({...order,tick:next+order.tick-orders[0]!.tick}));
          const occupied = new Set(draft.filter((other) => !orders.includes(other)).map((entry) => slotKey(slotOf(entry))));
          if (replacements.some((order) => occupied.has(slotKey(slotOf(order))))) { setNote('Another command already occupies that slot.'); return false; }
          return edit([...orders.map((order) => ({kind:'remove' as const,slot:slotOf(order)})),...replacements.map((order) => ({kind:'upsert' as const,order}))]);
        }}/>
      </div>
      <div className="ge-legend" aria-label="Map legend">
        <button aria-haspopup="dialog" onClick={() => setReference('ship')}><Navigation size={14}/>Ships</button>
        <button aria-haspopup="dialog" onClick={() => setReference('building')}><Factory size={14}/>Buildings</button>
        <span><LockKeyhole size={14} color="#ff937e"/>Locked history</span>
      </div>
      <div className="map-wrap" ref={mapWrap}><StarMap view={{...playbackView,facts}} tick={tick} ownAssets={known.ownAssets} scanCeilings={known.scanCeilings} draft={draft} selectedSite={site} selectedUnits={selection} selectedFact={selectedFact}
        debugMap={debugMap}
        anchorRef={anchoredShip ? shipAnchor : undefined} suppressStats={(mapEditable && selectedAssets.length > 0) || (siteMenu && editable && siteBuilds.length > 0)}
        tutorial={tourStep?.id === 'chart' ? { kind:'chart' } : tourStep?.id === 'anatomy' ? { kind:'anatomy', site:'earth' } : undefined}
        highlightedOrder={highlight} editable={mapEditable} engaged={modes} producing={producing} onSite={selectSite} onFact={inspect} onAssetHover={setMapHover} onAssetFocus={setMapFocus}
        onAsset={(next,add) => {
          const ships = selectedAssets.filter(isHull).map(({id}) => id);
          setSelection(add && isHull(next) ? ships.includes(next.id) ? ships.filter((id) => id !== next.id) : [...ships,next.id]
            : selection.length === 1 && selection[0] === next.id ? [] : [next.id]);
          setSite(next.site); setSiteMenu(false); setScanOpen(false); setNote('');
        }}
        onSelectShips={(ships,add) => {
          setSelection(add ? [...new Set([...selectedAssets.filter(isHull).map(({id}) => id),...ships])] : ships);
          setSiteMenu(false); setScanOpen(false); setNote('');
        }}
        onMove={(ships,destination) => moveShips(ships,destination,'ready')} callout={play?.stop ? {site:siteOf(play.stop), label:signal(play.stop)} : undefined}/>
      {mapEditable && selectedAssets.length > 1 && <section className="piece-menu" aria-label="Fleet orders"><div className="ge-panel-title"><h2>{selectedAssets.length} ships selected</h2><button aria-label="Clear selection" onClick={() => setTool(null)}><X size={15}/></button></div><small>Choose a shared destination for the next jump.</small></section>}
      {asset && mapEditable && <section ref={anchoredShip ? shipMenu : undefined} className={`piece-menu${anchoredShip ? ' anchored-ship-menu' : ''}${scanTargets ? ' ship-context-menu' : ''}`} aria-label={`${assetName(asset)} orders`}><div className="ge-panel-title"><div><p className="ge-kicker">{siteName(asset.site)} / {assetSize ? `Signature ${sizeLabel[assetSize]}` : 'Structure'}</p><h2>{assetName(asset)}</h2></div><button title="Close orders" aria-label="Close orders" onClick={() => setTool(null)}><X size={15}/></button></div>
        {!building(asset) && <>{canEngage && <div className="mode-switch" role="group" aria-label="Ship mode">{(['Passive','Engage'] as const).map((stance) => <button key={stance} aria-pressed={nextEngaged === (stance === 'Engage')} onClick={() => {
          if (edit([{kind:'upsert',order:{kind:'Stance',unitId:asset.id,tick:actionStep,stance}}])) setTool(asset.id);
        }}>{stance === 'Engage' ? <Crosshair size={15}/> : <Eye size={15}/>} {stance === 'Passive' ? 'Observe' : 'Engage'}</button>)}</div>}
          {!passive && <button aria-expanded={scanOpen} aria-controls="scan-modes" onClick={() => setScanOpen(!scanOpen)}><Radar size={16}/>Scan</button>}
          {!passive && scanOpen && <div id="scan-modes" className="scan-modes" role="group" aria-label="Scan depth">{scanModes.map(({name,floor,description}) => {
            const required = scanThresholds(view.rules,asset.assetClass).findIndex((threshold) => threshold <= floor) + 1;
            const rounds = Math.max(1,required-(projected?.scanDwell[asset.id] ?? 0));
            return <button key={name} aria-labelledby={`mode-${floor}`} aria-describedby={`effect-${floor}`} disabled={!required} onClick={() => place(asset,{kind:'Scan'},rounds)}>
              <strong id={`mode-${floor}`}>{name}</strong><small>{rounds} {rounds === 1 ? 'round' : 'rounds'}</small><span id={`effect-${floor}`}>{description}</span></button>;
          })}</div>}
          {mission1 && view.rules.hubRangeHops === 0 && <small>The Ansible Hub only receives locally.</small>}
          <small>{mission1 ? `Tick ${tick} → ${tick + 1}` : `Next map: ${position} → ${position + 1}`}</small>
          {utilityShip && !uploads.length && <button className="ge-primary utility-upload" disabled
            title={view.rules.transmitDisabledFor?.includes(asset.id) ? 'This ship has no Ansible uplink.' : 'Transmit requires a friendly hub within range.'}><Radio size={15}/>Transmit</button>}
          {uploads.map(({value,issue}) => value.kind === 'Transmit' && <button key={value.receiverId} className={utilityShip ? 'ge-primary utility-upload' : undefined} disabled={!!issue} title={issue?.message} onClick={() => place(asset,value)}><Radio size={15}/>Transmit to {entityName(value.receiverId,known.ownAssets)}</button>)}
          {deploy?.value.kind === 'DeployColony' && <button className="ge-primary" disabled={!!deploy.issue}
            title={deploy.issue?.message} onClick={() => place(asset,deploy.value)}><Users size={15}/>Deploy Colony</button>}
          {canEngage && canRaid && <button title="Targets detected hostile ships first, then a shipyard located by sensors or uploaded intel." onClick={() => place(asset,{kind:'Raid'})}><Crosshair size={15}/>Raid system</button>}
          {scanTargets && <div className="scan-modes" role="group" aria-label="Passive scan shortcuts">
            <div className="scan-shortcut-label"><Radar size={15}/><strong>Passive scan</strong></div>
            {[...scanChoices].map(([target,{size,examples}]) => {
              const rounds = target - tick;
              return <button key={size} aria-labelledby={`scan-size-${size}`} aria-describedby={`scan-time-${size}`}
                disabled={rounds === 0} onClick={() => scrub(target)}>
                <strong id={`scan-size-${size}`}>Scan to object of size {sizeLabel[size]}{size < 4 ? ' or larger' : ''} ({examples})</strong>
                <small id={`scan-time-${size}`}>{rounds === 0 ? 'Already covered' : `${rounds} ${rounds === 1 ? 'round' : 'rounds'}`}</small>
              </button>;
            })}
            {scanChoices.size === 0 && <small>No stationary scan on this route.</small>}
          </div>}
        </>}
        {building(asset) && siteBuilds.map(({value,issue}) => <div className="site-build-option" key={value.outputId}><button disabled={!!issue}
          title={issue?.message} onClick={() => scheduleBuild(value)}><Factory size={15}/>Build Extractor (On-World)</button><small>{buildTerms(value)}</small></div>)}
        {building(asset) && !siteBuilds.length && (hullBuilds.size ? [...hullBuilds.values()].map(({value,issue}) => <div className="site-build-option" key={value.assetClass}><button disabled={!!issue} title={issue?.message} aria-describedby={`build-terms-${value.assetClass}`} onClick={() => {
          if (scheduleBuild(value)) setTool(asset.id);
        }}><Navigation size={15}/>{buildName(value)}{value.tick > actionStep && <small> · Starts on Map {value.tick}</small>}</button><small id={`build-terms-${value.assetClass}`}>{buildTerms(value)}</small></div>) : <p>{asset.assetClass === 'Habitat' || asset.assetClass === 'HABITAT' ? 'Select this planet to build an On-World Extractor when available.' : isAnsible(asset) ? 'Scans all sizes locally and receives survey transmissions.' : 'No production available.'}</p>)}
      </section>}
      {siteMenu && editable && siteBuilds.length > 0 && <section className="piece-menu" aria-label={`${siteName(site)} construction`}>
        <div className="ge-panel-title"><h2>{siteName(site)}</h2><button aria-label="Close construction" title="Close construction" onClick={() => setSiteMenu(false)}><X size={15}/></button></div>
        {siteBuilds.map(({value,issue}) => <div className="site-build-option" key={value.outputId}>
          <button disabled={!!issue} title={issue?.message} aria-describedby={`build-terms-${value.assetClass}${value.assetClass === 'Habitat' ? ' habitat-benefit' : ''}`} onClick={() => scheduleBuild(value)}><Factory size={15}/>{value.assetClass === 'EXTRACTOR' ? 'Build Extractor (On-World)' : `Build ${value.assetClass === 'Habitat' ? 'Habitat' : 'Hub'}`} at {siteName(site)}</button>
          <small id={`build-terms-${value.assetClass}`}>{buildTerms(value)}</small>
          {value.assetClass === 'Habitat' && <small id="habitat-benefit">Adds 1 workforce slot per round once complete.</small>}
        </div>)}
      </section>}
      </div>
    <aside id="mission-log" className="mission-log" aria-label="Mission and log" hidden={!missionOpen}><section className="briefing" data-debrief={failed} aria-label={debrief ? 'Mission debrief' : 'Mission briefing'}><p className="ge-kicker">{debrief ? 'Mission debrief' : 'Mission briefing'}</p><h2><Flag size={18}/>{dispatch.title}</h2>
      {missionPicker}
      {mission1 && <section className="wormhole-hud" aria-label="Mission progress"><strong>Wormhole Critical: Tick {tick} / {wormholeDeadline}</strong>
        {retrievalProgress > 0 && <p>Scan &amp; Retrieval: {retrievalProgress}/{retrievalTicks}</p>}
        {visibleIntel && <p className="wormhole-intel"><LockKeyhole size={15}/> LOCKED INTEL: {visibleIntel}</p>}
        {diagnostic && <p className="wormhole-diagnostic" role="alert" data-diagnostic={diagnostic.code}>
          <strong>{['VOLATILE_SCAN_BREACH', 'RESET_TRAP'].includes(diagnostic.code) ? 'Volatile Resonance Breach' : 'Mission failed'}: </strong>{diagnostic.message}
        </p>}
      </section>}
      {stage === 2 && <section className="wormhole-hud" aria-label="Monster scan progress">
        <strong>Scanned &amp; Transmitted: {transmittedMonsters.size} / 3</strong>
        <p>{MONSTER_IDS.map((id, index) => <span key={id} className={transmittedMonsters.has(id) ? 'creature-badge complete' : 'creature-badge'}>#{index + 1}</span>)}</p>
        {tick >= 20 && <p className="wormhole-diagnostic" role="alert">Convergence active: monsters are moving toward Earth.</p>}
        {surveyShipsLost && <p className="field-tip" role="status">No Scout or Scanner remains with fewer than 3 transmissions. This state is unwinnable: scrub back while Ghost, or Reset if destruction is locked.</p>}
      </section>}
      {stage === 3 && <section className="wormhole-hud" aria-label="Colony progress">
        <strong>Colonies Operational: {operationalColonies.size} / 2</strong>
        {tick >= 20 && <p className="wormhole-diagnostic" role="alert">Convergence active: monsters are moving toward Earth.</p>}
      </section>}
      <p>{dispatch.report}</p>
      {view.outcome.cause && <p className="field-tip">{view.outcome.cause}</p>}
      {debrief?.discovery && <p>{debrief.discovery}</p>}
      {debrief?.quote && <blockquote className="mission-transmission">{debrief.quote}</blockquote>}
      {mission1 ? <ul className="objectives">
        <li>{visibleIntel ? <Check size={17}/> : <Radar size={17}/>}<span>Find crystals (size L) resonating with unstable wormhole</span></li>
        <li>{complete ? <Check size={17}/> : <Home size={17}/>}<span>Scan crystals (size L) that resonate with the wormhole and return scan to Earth</span></li>
      </ul> : stage === 2 ? <ul className="objectives">
        <li>{complete ? <Check size={17}/> : <Radar size={17}/>}<span>Scan and transmit all 3 distinct monsters</span><small>{transmittedMonsters.size} / 3</small></li>
        <li><Home size={17}/><span>Keep Earth intact through Tick 25</span></li>
      </ul> : stage === 3 ? <ul className="objectives">
        <li>{operationalColonies.size === 2 ? <Check size={17}/> : <Users size={17}/>}<span>Establish 2 colonies with Habitat + Extractor</span><small>{operationalColonies.size} / 2</small></li>
        <li><Shield size={17}/><span>Keep both colonies and Earth operational through Tick 25</span></li>
      </ul> : <ul className="objectives"><li><Shield size={17}/><span>Control of Earth</span>{lostHome ? <button className="failure-action" onClick={requestRetry}>Lost</button> : <strong>Held</strong>}</li>
        <li>{surveyed ? <Check size={17}/> : <Radar size={17}/>}<span>Survey: {surveySites.map(siteName).join(' or ')}</span><small>{surveyed ? 'Received' : surveySites.some((next) => plannedScans.has(next)) ? 'Planned' : 'Pending'}</small></li>
        <li>{surveyed ? <Check size={17}/> : <Home size={17}/>}<span>Upload the branch survey</span><small>{surveyed ? 'Delivered' : homeUploadPlanned ? 'Planned' : 'Pending'}</small></li></ul>}
      {scoutLost && !failed ? <><p className="field-tip">{play && !held
        ? 'The Scanner was destroyed. Rewind to see why it cannot be rescued, or continue playback to see what happens at Earth.'
        : 'The Scanner was destroyed. Rewinding cannot undo its locked loss, and no replacement can be built. Reset to escort it from the start of this mission.'}</p>
        {(!play || held) && <button className="failure-action" onClick={requestRetry}><RotateCcw size={15}/>Reset mission</button>}</>
        : (debrief ? debrief.next : hint) && <p className="field-tip">{debrief?.next ?? hint}</p>}
      {complete && onNextMission && <button className="ge-primary" onClick={onNextMission}><Flag size={15}/>Next mission</button>}{failed && debrief && <button className="failure-action" onClick={requestRetry}><RotateCcw size={15}/>Prepare next cycle</button>}</section>
      {stage === 3 && <div className="ge-resources"><div><Box size={16}/><span>Materials</span><strong>{known.economy.materials}</strong></div><div><Users size={16}/><span>Workforce</span><strong>{known.economy.workforceUsed}/{known.economy.workforceTotal}</strong></div></div>}
      {habitat && <button className="habitat-completion" disabled={!editable} onClick={() => scrub(habitat.completionTick)}><Users size={15}/>Habitat completes on map {habitat.completionTick+1}</button>}
      <section className="ge-panel" aria-labelledby="finalized-events-title"><div className="ge-panel-title"><h2 id="finalized-events-title"><Satellite size={17}/>Finalized events log</h2><small>{finalizedEvents.length} recorded</small></div>
        {!finalizedEvents.length && <p className="ge-muted">No events finalized in this run.</p>}
        {!!finalizedEvents.length && <ul className="ge-rows finalized-events">{finalizedEvents.map((fact) => <li key={fact.id}>
          <button onClick={() => inspect(fact)} disabled={!!play?.running}><LockKeyhole size={13}/>Tick {factTick(fact)}: {factDescription(fact)}</button>
        </li>)}</ul>}
      </section>
        {focus && <div className="ge-fact-detail"><strong>{factName(focus, !!mission1)}</strong><p>{factExplanation(focus, !!mission1)}</p>{focus.kind === 'delivery' && focus.delivery.samples.map((sample) => <p key={`${sample.site}-${sample.tick}`}><button disabled={!!play?.running} onClick={() => inspect(focus,sample.tick,sample.site)}>Sample at {siteName(sample.site)}, {(mission1 ? actionTickLabel : mapLabel)(sample.tick)}</button><small> {sample.detected.map((detected) => classNameOf(detected.assetClass)).join(', ') || 'No contacts'} · Signature floor {sizeLabel[sample.minimumSignature]}</small></p>)}</div>}
        {view.echo?.capture && <p className="ge-echo-list">Last cycle: {classNameOf(view.echo.capture.attacker.assetClass)} took Earth, {mapLabel(view.echo.capture.tick)}.</p>}
        {view.echo?.yardSightings.map(({asset:sighting,tick:when}) => <p key={`${sighting.id}-${when}`} className="ge-echo-list">Last cycle: yard sighted at {siteName(sighting.site)}, {mapLabel(when)}</p>)}
    </aside></section></div>
    {tourStep && tour !== null && <section className="ge-walkthrough" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-copy" onKeyDown={(event) => {
      if (event.key === 'Escape') setTour(null);
      if (event.key !== 'Tab') return;
      const inputs = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      const first = inputs[0];
      const last = inputs[inputs.length - 1];
      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }}><p className="ge-kicker">Flight orientation · {tour + 1} / {walkthrough.length}</p><h2 id="tour-title">{tourStep.title}</h2>
      <p id="tour-copy">{tourStep.text}</p>
      <div className="ge-tour-actions"><button onClick={() => setTour(null)}>Skip tutorial</button>
        <button disabled={tour === 0} onClick={() => setTour(tour - 1)}>Back</button>
        <button ref={tourNext} className="ge-primary" onClick={() => setTour(tour + 1 < walkthrough.length ? tour + 1 : null)}>{tour + 1 < walkthrough.length ? 'Next' : 'Start mission'}</button></div>
    </section>}
    {reference && <ClassReference kind={reference} onClose={() => setReference(null)}/>}
    {showCompletion && completion && <dialog ref={completionDialog} className="resolve-dialog" aria-labelledby="completion-title" aria-describedby="completion-copy"
      onClose={() => setCompletionAcknowledged(true)}>
      <h2 id="completion-title">{completion.title}</h2>
      <p id="completion-copy">{completion.completionReport ?? completion.report}</p>
      {completion.quote && <blockquote className="mission-transmission">{completion.quote}</blockquote>}
      <div><button autoFocus className="ge-primary" onClick={() => completionDialog.current?.close()}>OK</button></div>
    </dialog>}
    {discovery && <dialog ref={discoveryDialog} className="resolve-dialog" aria-labelledby="discovery-title" aria-describedby="discovery-copy"
      onCancel={(event) => { event.preventDefault(); acknowledgeDiscovery(); }}>
      <h2 id="discovery-title">Scanner report</h2>
      <p id="discovery-copy">{discovery}</p>
      <div><button autoFocus className="ge-primary" onClick={acknowledgeDiscovery}>OK</button></div>
    </dialog>}
    {confirm && <dialog ref={dialog} className="resolve-dialog" aria-labelledby="flight-dialog-title" onCancel={() => setConfirm(null)}><p className="ge-kicker">Flight plan</p>
      <h2 id="flight-dialog-title">{confirm === 'campaign' ? 'Reset the campaign?' : confirm === 'retry' ? 'Retry this mission?' : 'Resolve this timeline?'}</h2>
      {confirm === 'retry' && failed && debrief && <><p>{debrief.discovery ?? debrief.report}</p><p>{debrief.next}</p></>}
      <p>{confirm === 'campaign' ? 'Return to Dawn of Wormhole Travel. All mission progress, orders, charts, and evidence will be cleared.' : confirm === 'retry' ? 'Start a new cycle. Orders, charts, and locks reset; last-cycle evidence remains as an echo.'
        : 'Watch your orders play out tick by tick. Playback pauses when new evidence locks. Press Continue to resume. You can rewind and change orders that preserve the evidence.'}</p>
      <div><button autoFocus onClick={() => setConfirm(null)}>Cancel</button>{confirm === 'retry'
        ? <button className="ge-primary" onClick={() => session.dispatch({kind:'reset'})}>Retry mission</button> : confirm === 'campaign'
          ? <button className="ge-primary" onClick={onResetCampaign}>Reset campaign</button> : <button className="ge-primary" onClick={begin}>Continue</button>}</div></dialog>}
  </main>;
}