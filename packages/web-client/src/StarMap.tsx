import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import type { Asset, AssetClass, AssetIdentity, Disclosure, FactionView, KnownFrame, Order, SiteId, Tick } from '@ghostwake/sim-core/client';
import { HULL_BASELINES, chartAt, hullIdOf, hullStats, isHull, makeShipBlueprint, siteName } from '@ghostwake/sim-core/client';
import { assetName, classNameOf, entityName, factName, mapLabel, orderAssetIds, sizeLabel } from './presentation';
import { pinned } from './Timeline';
import { Check, Crosshair, Navigation, Radar } from 'lucide-react';

const positions: Readonly<Record<string, readonly [number, number]>> = {
  'earth': [89, 210], 'proxima-b': [305, 210], 'barnard-b': [545, 101], 'ross-128-b': [545, 319],
};
const siteNameY = 48;
const scanBadge = { x: 2, y: 33, width: 39, height: 19 };

function planet(site: SiteId): ReactNode {
  switch (site) {
    case 'earth': return <><circle r="23" fill="#70cfad"/><path d="M-21-8Q-7-18 0-10T21-5L21 5Q7 1 4 10T-16 15L-22 6Z" fill="#347e8c"/><path d="M-10-19Q-15-5-9 8M3-21Q-1-11 1-4" stroke="#c2f2bb" fill="none" opacity=".65"/></>;
    case 'proxima-b': return <><ellipse rx="24" ry="8" transform="rotate(-24)" fill="none" stroke="#ebc98d" strokeWidth="2"/><circle r="14" fill="#d7a374"/><path d="M-20 11Q1 13 20-11M-13 2L12-4" stroke="#ffdfa1" fill="none" strokeWidth="2"/></>;
    case 'barnard-b': return <><path d="M-20-9-6-21 13-18 22-4 16 14-3 20-19 8Z" fill="#dc8879"/><path d="M-19 8-6 1 1-12 13-18M-6 1 4 9 16 14M4 9 16-4 22-4" stroke="#844f61" fill="none" strokeWidth="2"/><circle cx="-8" cy="-10" r="3" fill="#f3bd9b"/></>;
    case 'ross-128-b': return <><circle r="16" fill="#baa8d5"/><path d="M-25 3Q-17-8 6-7T25 0Q15 11-7 10T-25 3Z" fill="none" stroke="#d9c7ed" strokeWidth="2" transform="rotate(24)"/><path d="M-10-9Q1-14 10-5M-3 5Q4 3 11 7" stroke="#78678f" fill="none"/></>;
    default: return <circle r="17" fill="#80abba"/>;
  }
}

export function AssetGlyph({ assetClass }: { readonly assetClass: AssetClass }) {
  switch (assetClass) {
    case 'Shipyard': return <path d="M-8-6H-3V-2H3V-6H8V6H3V2H-3V6H-8Z"/>;
    case 'AnsibleHub': return <><path d="M0-8 7 0 0 8-7 0Z"/><circle r="2" fill="currentColor" stroke="none"/></>;
    case 'Habitat': return <path d="M-9 6V2a9 9 0 0 1 18 0v4ZM-3 6V1H3V6M0-7V-10"/>;
    case 'Scanner': return <><path d="M-8 5 0-7 8 5 0 2Z"/><path d="M-5-3Q0-9 5-3" fill="none"/></>;
    case 'SCANNER': return <><path d="M-8 5 0-7 8 5 0 2Z"/><path d="M-5-3Q0-9 5-3" fill="none"/></>;
    case 'Interceptor': return <path d="M0-9 9 7 3 4 0 7-3 4-9 7Z"/>;
    case 'INTERCEPTOR': return <path d="M0-9 9 7 3 4 0 7-3 4-9 7Z"/>;
    case 'Destroyer':
    case 'DESTROYER': return <path d="M0-9 4-5 4 0 9 3 9 7H-9V3L-4 0V-5Z"/>;
    case 'Dreadnought': return <path d="M-7-4-3-8H3L7-4 9 6H-9Z"/>;
    case 'DREADNOUGHT': return <path d="M-7-4-3-8H3L7-4 9 6H-9Z"/>;
    default: return <path d="M0-8 8 6 0 3-8 6Z"/>;
  }
}

function MapAssetGlyph({ assetClass, locked, onLockInEnd }: {
  assetClass: AssetClass; locked: boolean; onLockInEnd?: () => void;
}) {
  const border = (className?: string) => hullIdOf(assetClass)
    ? <circle r="15" className={className}/>
    : <rect x="-13" y="-13" width="26" height="26" className={className}/>;
  return locked ? <>
    {border('piece-base')}
    <g className={onLockInEnd ? 'enemy-lock-in' : undefined} onAnimationEnd={onLockInEnd}><AssetGlyph assetClass={assetClass}/></g>
  </> : <>
    <g className="ghost-echoes" aria-hidden="true" pointerEvents="none">
      {[0, 1].map((echo) => <g key={echo} className="ghost-echo">{border('ghost-border')}<AssetGlyph assetClass={assetClass}/></g>)}
    </g>
    <g className="ghost-glyph"><AssetGlyph assetClass={assetClass}/></g>
  </>;
}

function activate(event: KeyboardEvent<SVGGElement>, callback: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    callback();
  }
}

interface MapProps {
  readonly view: FactionView;
  readonly tick: Tick;
  readonly ownAssets: readonly Asset[];
  readonly scanCeilings: KnownFrame['scanCeilings'];
  readonly draft: readonly Order[];
  readonly selectedSite: SiteId | undefined;
  readonly selectedUnits: readonly string[];
  readonly selectedFact: string | undefined;
  readonly highlightedOrder?: Order | null;
  readonly onSite: (site: SiteId) => void;
  readonly onFact: (fact: Disclosure, tick?: Tick, site?: SiteId) => void;
  readonly onAsset?: (asset: Asset, additive: boolean) => void;
  readonly onAssetHover?: (id: string | null) => void;
  readonly onAssetFocus?: (id: string | null) => void;
  readonly onSelectShips?: (ids: readonly string[], additive: boolean) => void;
  readonly onMove?: (ships: readonly Asset[], target: SiteId) => void;
  readonly editable?: boolean;
  readonly engaged?: ReadonlySet<string>;
  readonly producing?: ReadonlySet<string>;
  readonly callout?: { site: string; label: string } | undefined;
  readonly tutorial?: { kind:'chart' } | { kind:'anatomy'; site:SiteId } | undefined;
  readonly anchorRef?: Ref<SVGGElement> | undefined;
  readonly suppressStats?: boolean;
}

type Point = { x: number; y: number };
type MapPoint = readonly [number, number];
function MapTutorialLabel({ name, target, bend, end, side = 'right' }: {
  name:string; target:MapPoint; bend:MapPoint; end:MapPoint; side?:'left' | 'right';
}) {
  return <g>
    <polyline points={[target,bend,end].map((point) => point.join(',')).join(' ')}/>
    <circle cx={target[0]} cy={target[1]} r="2.5"/>
    <text x={end[0]+(side === 'left' ? -8 : 8)} y={end[1]} dominantBaseline="middle" textAnchor={side === 'left' ? 'end' : 'start'}>{name}</text>
  </g>;
}

const bounds = (start: Point, end: Point) => ({
  x:Math.min(start.x,end.x), y:Math.min(start.y,end.y), width:Math.abs(end.x-start.x), height:Math.abs(end.y-start.y),
});

export function StarMap({ view, tick, ownAssets, scanCeilings, draft, selectedSite, selectedUnits, selectedFact, highlightedOrder, onSite, onFact, onAsset, onAssetHover, onAssetFocus, onSelectShips, onMove, editable, engaged, producing, callout, tutorial, anchorRef, suppressStats }: MapProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ asset: Asset; x: number; y: number } | null>(null);
  const boxStart = useRef<{ id: number; origin: Point; x: number; y: number; additive: boolean } | null>(null);
  const [box, setBox] = useState<ReturnType<typeof bounds> | null>(null);
  const ignoreClick = useRef(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const animated = useRef(new Set<string>());
  const [hover, setHover] = useState<{asset: AssetIdentity; label: string; x: number; y: number; tick: Tick} | null>(null);
  const { sites, edges, explored } = chartAt(view.rules, view.facts, tick);
  const previousChart = useRef({ sites, edges });
  const [leaving, setLeaving] = useState<typeof previousChart.current | null>(null);
  const edgeKey = (edge: readonly SiteId[]) => JSON.stringify(edge);
  useLayoutEffect(() => {
    const previous = previousChart.current;
    const currentEdges = new Set(edges.map(edgeKey));
    if (previous.sites.length === sites.length && previous.sites.every((site) => sites.includes(site)) &&
      previous.edges.length === edges.length && previous.edges.every((edge) => currentEdges.has(edgeKey(edge)))) return;
    previousChart.current = { sites, edges };
    const exits = { sites: previous.sites.filter((site) => !sites.includes(site)), edges: previous.edges.filter((edge) => !currentEdges.has(edgeKey(edge))) };
    if ((exits.sites.length || exits.edges.length) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setLeaving(exits);
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null),250);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  const point = (site: SiteId) => positions[site] ?? [90 + (sites.indexOf(site) % 4) * 155, 100 + Math.floor(sites.indexOf(site) / 4) * 150] as const;
  const polyline = (path: readonly { readonly site: SiteId }[]) => path.map(({ site }) => point(site).join(',')).join(' ');
  const isWake = (fact: Disclosure): fact is Extract<Disclosure, { kind: 'wake' | 'delivery' }> => fact.kind === 'wake' || fact.kind === 'delivery';
  const selected = ownAssets.filter(({id}) => selectedUnits.includes(id));
  const selectedShips = selected.filter(isHull);
  const dragFleet = (asset: Asset) => selectedUnits.includes(asset.id) ? selectedShips : [asset];
  const moving = editable ? (pointer && drag.current ? dragFleet(drag.current.asset) : selectedShips) : [];
  const neighbors = (origin: SiteId) => edges.flatMap(([left,right]) => left === origin ? [right] : right === origin ? [left] : []);
  const chartedPath = (path: readonly { readonly site: SiteId }[]) => path.every(({ site }, index) => sites.includes(site)
    && (index === 0 || path[index - 1]!.site === site || neighbors(path[index - 1]!.site).includes(site)));
  const destinations = new Set(moving[0] ? neighbors(moving[0].site).filter((site) =>
    moving.every((ship) => neighbors(ship.site).includes(site))) : []);
  const highlightAssets = highlightedOrder ? orderAssetIds(highlightedOrder) : [];
  const highlightSite = highlightedOrder?.kind === 'Build' && highlightedOrder.source.kind === 'independent' ? highlightedOrder.source.site : undefined;
  const routes = selectedShips.map(({id,site}) => ({id,path:[{site},...draft.flatMap((order) =>
    order.kind === 'Move' && order.unitId === id && order.tick > tick ? [order] : []).sort((first,second) => first.tick-second.tick)]}));
  const evidence = view.facts.flatMap<{ fact: Disclosure; site: SiteId; label: string; shape: 'lock' | 'wake' }>((fact) => {
    if (fact.kind === 'delivery') {
      const { delivery } = fact;
      return [
        ...(delivery.tick === tick ? [{ fact, site: delivery.endpoint, label: factName(fact), shape: 'lock' as const }] : []),
        ...delivery.samples.filter((sample) => sample.tick === tick).map((sample) => ({ fact, site: sample.site, label: `Sample at ${siteName(sample.site)}, ${mapLabel(sample.tick)}`, shape: 'lock' as const })),
      ];
    }
    if (fact.tick !== tick) return [];
    if (fact.kind === 'arrival') return [];
    return [{ fact, site: fact.kind === 'wake' ? fact.endpoint : fact.site, label: factName(fact), shape: fact.kind === 'wake' ? 'wake' : 'lock' }];
  });
  const contacts = new Map<string, { asset: AssetIdentity; site: SiteId; seenAt: Tick }>();
  const recordContact = (asset: AssetIdentity, site: SiteId, seenAt: Tick) => {
    if (!sites.includes(site) || asset.faction === view.faction || (contacts.get(asset.id)?.seenAt ?? -Infinity) > seenAt) return;
    contacts.set(asset.id,{asset,site,seenAt});
  };
  const destroyed = new Set<string>();
  for (const fact of view.facts) {
    if (fact.kind === 'delivery') {
      for (const sample of fact.delivery.samples) if (sample.tick <= tick) {
        for (const asset of sample.detected) recordContact(asset,sample.site,sample.tick);
      }
    } else if (fact.kind === 'wake') {
      for (const step of fact.path) if (step.tick === tick) recordContact(fact.carrier,step.site,tick);
    } else if (fact.kind === 'kill') {
      if (fact.tick < tick || (fact.tick === tick && fact.victim.assetClass === 'Shipyard')) destroyed.add(fact.victim.id);
      if (fact.tick === tick) {
        recordContact(fact.killer,fact.site,tick);
        recordContact(fact.victim,fact.site,tick);
      }
    } else if (fact.kind !== 'chart' && fact.tick === tick) recordContact(fact.attacker,fact.site,tick);
  }
  for (const victim of destroyed) contacts.delete(victim);

  const structure = (asset: Asset) => !isHull(asset);
  const statTarget = (asset: AssetIdentity, label: string, x: number, y: number) => {
    if (!isHull(asset)) return {};
    const stats = shipStats(asset);
    const baseline = HULL_BASELINES[hullIdOf(asset.assetClass)!];
    const show = () => setHover({asset,label,x,y,tick});
    const hide = () => setHover((previous) => previous?.asset.id === asset.id ? null : previous);
    return {'aria-description':`${baseline.role}, Mk ${asset.mark ?? 1}, ${sizeLabel[stats.size ?? baseline.size]} signature, ${stats.spaceAttack} space attack, ${stats.planetaryAttack} planetary attack, ${stats.defense} HP, ${stats.armor} armor, cooldown ${stats.cooldown}, initiative ${stats.initiative}, range ${stats.fuelRange}, scan bonus ${stats.scanEfficiencyBonus}, ${baseline.buildTicks} build ticks, ${baseline.rawMaterials} materials, ${baseline.people} crew`,onPointerEnter:show,onPointerLeave:hide,onFocus:show,onBlur:hide};
  };
  const shipStats = (asset: AssetIdentity) => {
    const hullId = hullIdOf(asset.assetClass);
    const blueprint = hullId && asset.developmentFactors?.length
      ? makeShipBlueprint(hullId,asset.developmentFactors).stats : hullStats(asset.assetClass)!;
    return {...blueprint,...view.rules.classes[asset.assetClass]} as NonNullable<typeof blueprint>;
  };
  const assetPosition = (asset: Asset) => {
    const siblings = ownAssets.filter((other) => other.site === asset.site && structure(asset) === structure(other));
    const [x,y] = point(asset.site);
    return [x + (siblings.findIndex((other) => other.id === asset.id) - (siblings.length - 1) / 2) * 32, y + (structure(asset) ? 70 : -44)] as const;
  };
  const tutorialSite = tutorial?.kind === 'anatomy' ? tutorial.site : undefined;
  const tutorialPoint = tutorialSite !== undefined && sites.includes(tutorialSite) ? point(tutorialSite) : undefined;
  const chartOverlay = tutorial?.kind === 'chart' && (() => {
    const example = sites[0];
    const connection = example && neighbors(example)[0];
    const [x,y] = example ? point(example) : [0,0];
    const [cx,cy] = connection ? point(connection) : [x,y];
    const center = [(x+cx)/2,(y+cy)/2] as const;
    return <g className="ge-map-tutorial ge-map-overview" aria-hidden="true" pointerEvents="none">
      <MapTutorialLabel name="Timeline moment" target={[139,36]} bend={[35,90]} end={[0,90]} side="left"/>
      {example && <MapTutorialLabel name="Planetary location" target={[x-22,y]} bend={[30,y-12]} end={[0,y-12]} side="left"/>}
      {connection && <MapTutorialLabel name="Wormhole connection" target={center} bend={[center[0]-38,y+100]} end={[0,y+100]} side="left"/>}
    </g>;
  })();
  const tutorialOverlay = tutorialPoint && (() => {
    const [x,y] = tutorialPoint;
    const localAssets = ownAssets.filter((asset) => asset.site === tutorialSite);
    const ships = localAssets.filter(isHull);
    const editableShip = ships.find((ship) => !pinned(ship.id,tick,view.facts));
    const ship = editableShip ?? ships[0];
    const building = localAssets.find(structure);
    const hasCeiling = tutorialSite !== undefined && scanCeilings[tutorialSite] !== undefined;
    const label = (name: string, targetX: number, targetY: number, labelY: number) =>
      <MapTutorialLabel name={name} target={[targetX,targetY]} bend={[targetX-28,labelY]} end={[-76,labelY]} side="left"/>;
    const [sx,sy] = ship ? assetPosition(ship) : [x,y];
    const [bx,by] = building ? assetPosition(building) : [x,y];
    return <g className="ge-map-tutorial ge-map-anatomy" transform={`translate(${x} ${y})`} aria-hidden="true" pointerEvents="none">
      <rect x="-58" y="-70" width="118" height="160" rx="14"/>
      {editableShip && label('Ghostwake',sx-x-9,sy-y-12,-91)}
      {ship && label('Ship',sx-x-5,sy-y+4,-39)}
      {label('Planet',-21,-7,-9)}
      {label('Planet name',hasCeiling ? -22 : -12,siteNameY-5,26)}
      {hasCeiling && label('Scanned wake ceiling',scanBadge.x+4,scanBadge.y+scanBadge.height,62)}
      {building && label('Building',bx-x-7,by-y,99)}
    </g>;
  })();
  const coordinates = (x: number, y: number) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(x,y).matrixTransform(matrix.inverse()) : null;
  };
  const lane = ([start,end]: readonly [SiteId,SiteId], exiting = false) => {
    const [startX,startY] = point(start), [endX,endY] = point(end);
    return <line key={edgeKey([start,end])} x1={startX} y1={startY} x2={endX} y2={endY} className={exiting ? 'ge-lane-exit' : 'ge-lane ge-chart-enter'}/>;
  };
  const viewBox = tutorialPoint ? `${tutorialPoint[0]-266} ${tutorialPoint[1]-109} 515 230`
    : tutorial?.kind === 'chart' ? '-285 0 955 428' : '0 0 670 428';
  return <svg ref={svg} className="ge-map" viewBox={viewBox} role="group" aria-label="Star map"
    onPointerDown={(event) => {
      if (!editable || event.button !== 0 || event.pointerType === 'touch' || !(event.target instanceof Element)
        || event.target.closest('[role="button"],[role="img"]')) return;
      const origin = coordinates(event.clientX,event.clientY);
      if (!origin) return;
      boxStart.current = {id:event.pointerId,origin,x:event.clientX,y:event.clientY,additive:event.ctrlKey || event.metaKey};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const start = boxStart.current;
      if (!start || start.id !== event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y) < 4) return;
      const end = coordinates(event.clientX,event.clientY);
      if (end) { setHover(null); setBox(bounds(start.origin,end)); }
    }}
    onPointerUp={(event) => {
      const start = boxStart.current;
      if (!start || start.id !== event.pointerId) return;
      const end = coordinates(event.clientX,event.clientY);
      if (end && Math.hypot(event.clientX-start.x,event.clientY-start.y) >= 4) {
        const {x,y,width,height} = bounds(start.origin,end);
        onSelectShips?.(ownAssets.filter((asset) => {
          if (!isHull(asset) || !sites.includes(asset.site)) return false;
          const [px,py] = assetPosition(asset);
          return px >= x && px <= x+width && py >= y && py <= y+height;
        }).map(({id}) => id),start.additive);
      } else if (!start.additive) onSelectShips?.([],false);
    }}
    onLostPointerCapture={(event) => {
      if (boxStart.current?.id === event.pointerId) { boxStart.current = null; setBox(null); }
    }}>
    <path d="M22 48V23H47M623 23H648V48M22 368V393H47M623 393H648V368" fill="none" stroke="#55727b"/>
    <text x="33" y="39" className="ge-map-code">Star chart / t {tick}</text>
    {leaving && <g aria-hidden="true" className="ge-chart-exit" pointerEvents="none">
      {leaving.edges.filter((edge) => !edges.some((current) => edgeKey(current) === edgeKey(edge))).map((edge) => lane(edge,true))}
      {leaving.sites.filter((site) => !sites.includes(site)).map((site) => {
        const [x,y] = point(site);
        return <g key={site} transform={`translate(${x} ${y})`}><circle r="30" className="ge-orbit"/>{planet(site)}
          <text textAnchor="middle" y="48" className="ge-site-name">{siteName(site)}</text></g>;
      })}
    </g>}
    <g aria-hidden="true">{edges.map((edge) => lane(edge))}
    {routes.map(({id,path}) => path.length > 1 && chartedPath(path) && <polyline key={id} points={polyline(path)} className="ge-route"/>)}
    {view.facts.filter(isWake).filter((fact) => fact.id === selectedFact || (fact.kind === 'delivery' ? fact.delivery.tick : fact.tick) === tick).map((fact) => {
      const path = fact.kind === 'delivery' ? fact.delivery.path : fact.path;
      return chartedPath(path) && <polyline key={fact.id} points={polyline(path)} className="ge-wake"/>;
    })}</g>
    {sites.map((site) => {
      const [x, y] = point(site);
      const ceiling = Object.hasOwn(scanCeilings, site) ? scanCeilings[site] : undefined;
      const scanSize = ceiling === undefined ? undefined : sizeLabel[ceiling];
      const scanComplete = scanSize === 'S';
      const scanDescription = scanComplete ? 'Scan complete, all ships and wakes detectable'
        : `The badge shows the smallest object size detectable at ${siteName(site)} on this map. Size ${scanSize} and larger can be detected.`;
      const echoes = view.echo?.yardSightings.filter((sighting) => sighting.asset.site === site) ?? [];
      const capture = view.echo?.capture?.site === site ? view.echo.capture : null;
      return <g key={site} transform={`translate(${x} ${y})`}>
        <g role="button" tabIndex={0} aria-label={`Select ${siteName(site)}`} aria-pressed={selectedSite === site} data-move-target={destinations.has(site)} onClick={() => onSite(site)} onKeyDown={(event) => activate(event, () => onSite(site))} className="ge-site ge-chart-enter">
          <circle r="35" className="ge-site-hit"/><g className="ge-planet-body" data-uncharted={!explored.has(site)}><g data-command-highlight={highlightSite === site}><circle r="30" className="ge-orbit"/>{planet(site)}</g></g>
          {!explored.has(site) && <text className="ge-uncharted" textAnchor="middle" y="6" aria-label="System uncharted"><title>System uncharted</title>?</text>}
          <text x={scanSize ? -4 : 0} y={siteNameY} className="ge-site-name" textAnchor={scanSize ? 'end' : 'middle'}>{siteName(site)}</text>
        </g>
        {scanSize && <g transform={`translate(${scanBadge.x} ${scanBadge.y})`} className="ge-scan-ceiling" role="img" aria-label={scanComplete ? `${siteName(site)} scan complete` : `${siteName(site)} detection ceiling: ${scanSize}`} data-scan-ceiling={ceiling} aria-description={scanDescription}>
          <title>{scanDescription}</title>
          <rect width={scanBadge.width} height={scanBadge.height} rx="4"/><Radar x={3} y={2} width={15} height={15} aria-hidden="true"/>
          {scanComplete ? <Check x={21} y={2} width={15} height={15} aria-hidden="true"/> : <text x="28" y="14" textAnchor="middle">{scanSize}</text>}
        </g>}
        {echoes.length > 0 && <g transform="translate(-36 -20)" role="img" aria-label={echoes.map((sighting) => `Last cycle: yard sighted here, map ${sighting.tick+1}.`).join(' ')} className="ge-echo-mark"><title>{echoes.map((sighting) => `Last cycle: yard sighted here, map ${sighting.tick+1}.`).join(' ')}</title><circle r="8"/><path d="M-3-2H3V3H-3Z"/></g>}
        {capture && <g transform="translate(-36 20)" role="img" aria-label={`Last cycle: ${siteName(site)} captured, map ${capture.tick+1}.`} className="ge-echo-mark"><title>Last cycle: {siteName(site)} captured, map {capture.tick+1}.</title><circle r="8"/><path d="M-3 4V-4H4L2-1H-3" fill="none"/></g>}
        {evidence.filter((marker) => marker.site === site).map(({ fact, label, shape }, index) => <g key={`${fact.id}-${index}`} transform={`translate(${37 + (index % 2) * 25} ${-22 + Math.floor(index / 2) * 25})`} role="button" tabIndex={0} aria-label={`${label} on map`} onClick={() => onFact(fact, tick, site)} onKeyDown={(event) => activate(event, () => onFact(fact, tick, site))} className="ge-map-fact"><title>{label}</title><circle r="12" fill="#142832"/><path d={shape === 'lock' ? 'M-5-1H5V6H-5ZM-3-1V-4Q0-8 3-4V-1' : 'M0-6 6 0 0 6-6 0Z'} fill="none"/></g>)}
      </g>;
    })}
    {ownAssets.filter((asset) => sites.includes(asset.site)).map((asset) => {
      const [x,y] = assetPosition(asset);
      const label = `${assetName(asset)} at ${siteName(asset.site)}`;
      const pressed = selectedUnits.includes(asset.id);
      const locked = pinned(asset.id,tick,view.facts);
      const stats = statTarget(asset,assetName(asset),x,y);
      return <g key={asset.id} ref={pressed ? anchorRef : undefined} className={`ge-piece ge-glyph${pressed ? ' ge-glyph-selected' : ''}`} style={{transform:`translate(${x}px, ${y}px)`}}
        data-asset={asset.id} data-site={asset.site} data-locked={locked} role="button" aria-label={label} aria-pressed={pressed} tabIndex={0} opacity={pointer && drag.current?.asset.id === asset.id ? 0 : 1} {...stats}
        onPointerEnter={(event) => { stats.onPointerEnter?.(); if (event.pointerType !== 'touch') onAssetHover?.(asset.id); }}
        onPointerLeave={() => { stats.onPointerLeave?.(); onAssetHover?.(null); }}
        onFocus={(event) => { stats.onFocus?.(); if (event.currentTarget.matches(':focus-visible')) onAssetFocus?.(asset.id); }}
        onBlur={() => { stats.onBlur?.(); onAssetFocus?.(null); }}
        onClick={(event) => { if (!ignoreClick.current) onAsset?.(asset,event.ctrlKey || event.metaKey); ignoreClick.current = false; }} onKeyDown={(event) => activate(event,() => onAsset?.(asset,event.ctrlKey || event.metaKey))}
        onPointerDown={(event) => { ignoreClick.current = false; if (!editable || structure(asset) || event.button !== 0 || event.ctrlKey || event.metaKey) return;
          drag.current = {asset,x:event.clientX,y:event.clientY}; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={(event) => { if (drag.current?.asset.id !== asset.id || Math.hypot(event.clientX-drag.current.x,event.clientY-drag.current.y) < 4) return;
          ignoreClick.current = true; setHover(null); setPointer(coordinates(event.clientX,event.clientY)); }}
        onPointerCancel={() => { drag.current = null; setPointer(null); }}
        onPointerUp={(event) => { if (!drag.current || drag.current.asset.id !== asset.id) return;
          if (Math.hypot(event.clientX-drag.current.x,event.clientY-drag.current.y) > 4) {
            ignoreClick.current = true; const drop = coordinates(event.clientX,event.clientY);
            const target = drop && sites.find((site) => { const [px,py] = point(site); return Math.hypot(px-drop.x,py-drop.y) <= 45; });
            if (target) onMove?.(dragFleet(asset),target);
          } drag.current = null; setPointer(null); }}>
        <title>{label}</title>
        {!locked && <circle r="20" fill="transparent" stroke="none"/>}
        <g className={locked ? undefined : 'ghost-piece'} data-command-highlight={highlightAssets.includes(asset.id)}>
          <MapAssetGlyph assetClass={asset.assetClass} locked={locked}/>
        </g>
        {engaged?.has(asset.id) && <Crosshair x={4} y={-16} width={13} height={13} className="piece-badge" aria-label="Engage mode"/>}
        {producing?.has(asset.id) && <Navigation x={5} y={-16} width={14} height={14} className="piece-badge" aria-label="Building a ship"/>}
      </g>;
    })}
    {[...contacts.values()].map(({asset,site,seenAt},index,entries) => {
        const inRow = entries.slice(0,index).filter((other) => other.site === site && isHull(other.asset) === isHull(asset)).length;
        const [siteX,siteY] = point(site), x = siteX+35+(inRow % 2)*29, y = siteY+(isHull(asset) ? -44 : 70)-Math.floor(inRow/2)*29;
        const name = classNameOf(asset.assetClass,asset.mark);
        const lastKnown = seenAt < tick;
        const locked = !lastKnown && pinned(asset.id,tick,view.facts);
        const arrivalOnly = !locked && view.facts.some((fact) => fact.kind === 'arrival' && fact.tick === tick && fact.attacker.id === asset.id);
        const label = lastKnown ? `Last known ${name} at ${siteName(site)}, ${mapLabel(seenAt)}` : `${arrivalOnly ? '' : 'Locked '}${name} at ${siteName(site)}`;
        return <g key={asset.id} role="img" aria-label={label} data-last-known={lastKnown} className="ge-glyph enemy-piece" transform={`translate(${x} ${y})`}
          data-locked={locked} tabIndex={isHull(asset) ? 0 : undefined} {...statTarget(asset,lastKnown ? `Last known ${name}` : name,x,y)}>
          <title>{label}</title>
          <circle r="13" fill="transparent" stroke="none"/>
          <MapAssetGlyph assetClass={asset.assetClass} locked={locked}
            {...(locked && isHull(asset) && !animated.current.has(asset.id) ? { onLockInEnd: () => animated.current.add(asset.id) } : {})}/>
        </g>;
      })}
    {pointer && drag.current && <g pointerEvents="none" aria-hidden="true" transform={`translate(${pointer.x} ${pointer.y}) scale(1.3)`} className="ge-glyph ge-glyph-selected ge-drag-ship"><MapAssetGlyph assetClass={drag.current.asset.assetClass} locked={pinned(drag.current.asset.id,tick,view.facts)}/></g>}
    {box && <rect {...box} className="ge-fleet-box" pointerEvents="none" aria-hidden="true"/>}
    {callout && sites.includes(callout.site) && <g className="map-callout" role="status" transform={`translate(${Math.max(90,Math.min(580,point(callout.site)[0]))} ${point(callout.site)[1]-68})`}><rect x="-80" y="-15" width="160" height="24" rx="3"/><text textAnchor="middle" y="2">{callout.label}</text></g>}
    {chartOverlay}
    {tutorialOverlay}
    {!suppressStats && hover && hover.tick === tick && !pointer && (() => {
      const stats = shipStats(hover.asset);
      const hullId = hullIdOf(hover.asset.assetClass)!;
      const baseline = HULL_BASELINES[hullId];
      const rawMaterials = 'rawMatCost' in stats ? stats.rawMatCost : baseline.rawMaterials;
      const x = hover.x > 390 ? hover.x-270 : hover.x+16;
      const y = Math.min(278,Math.max(4,hover.y-20));
      return <g className="ship-stats" aria-hidden="true" transform={`translate(${x} ${y})`}>
        <rect width="260" height="146" rx="4"/><text x="9" y="16">{hover.label}</text>
        <text x="9" y="33">{baseline.role} · Signature {sizeLabel[stats.size ?? baseline.size]} · Mk {hover.asset.mark ?? 1}</text>
        <text x="9" y="50">Space Atk {stats.spaceAttack} · Planet Atk {stats.planetaryAttack}</text>
        <text x="9" y="67">HP {stats.defense} · Armor {stats.armor} · Init {stats.initiative}</text>
        <text x="9" y="84">Cooldown {stats.cooldown} · Fuel range {stats.fuelRange}</text>
        <text x="9" y="101">Build {baseline.buildTicks} ticks · {rawMaterials} mat · {baseline.people} crew</text>
        <text x="9" y="118">Scan bonus {stats.scanEfficiencyBonus}{hover.asset.developmentFactors?.length ? ` · ${hover.asset.developmentFactors.join(', ')}` : ''}</text>
        <text x="9" y="136">{baseline.specialTrait}</text>
      </g>;
    })()}
  </svg>;
}