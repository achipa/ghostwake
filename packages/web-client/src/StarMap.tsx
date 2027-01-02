import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import type { Asset, AssetClass, AssetIdentity, DebugMap, Disclosure, FactionView, KnownFrame, Order, SiteId, Tick } from '@ghostwake/sim-core/client';
import { HULL_BASELINES, hullIdOf, hullStats, isHull, makeShipBlueprint, siteName } from '@ghostwake/sim-core/client';
import { assetName, classNameOf, entityName, factName, mapLabel, orderAssetIds, sizeLabel } from './presentation';
import { pinned } from './Timeline';
import { Check, Crosshair, Navigation, Radar } from 'lucide-react';
import { buildMapScene, edgeKey } from './starmap/scene';
import type { MapArtScene, MapPoint } from './starmap/scene';
import { PixiMap } from './starmap/PixiMap';
import {
  MAP_CENTER, MAP_HEIGHT, MAP_WIDTH, perspectiveForCamera, planetPerspectiveScale, projectMapPoint, wormholePath,
} from './starmap/layout';

const siteNameY = 48;
const scanBadge = { x: 2, y: 33, width: 39, height: 19 };

function planet(site: SiteId): ReactNode {
  switch (site) {
    case 'earth': return <><circle r="23" fill="#70cfad"/><path d="M-21-8Q-7-18 0-10T21-5L21 5Q7 1 4 10T-16 15L-22 6Z" fill="#347e8c"/><path d="M-10-19Q-15-5-9 8M3-21Q-1-11 1-4" stroke="#c2f2bb" fill="none" opacity=".65"/></>;
    case 'proxima-b': return <><ellipse rx="24" ry="8" transform="rotate(-24)" fill="none" stroke="#ebc98d" strokeWidth="2"/><circle r="14" fill="#d7a374"/><path d="M-20 11Q1 13 20-11M-13 2L12-4" stroke="#ffdfa1" fill="none" strokeWidth="2"/></>;
    case 'barnard-b': return <><path d="M-20-9-6-21 13-18 22-4 16 14-3 20-19 8Z" fill="#dc8879"/><path d="M-19 8-6 1 1-12 13-18M-6 1 4 9 16 14M4 9 16-4 22-4" stroke="#844f61" fill="none" strokeWidth="2"/><circle cx="-8" cy="-10" r="3" fill="#f3bd9b"/></>;
    case 'ross-128-b': return <><circle r="16" fill="#baa8d5"/><path d="M-25 3Q-17-8 6-7T25 0Q15 11-7 10T-25 3Z" fill="none" stroke="#d9c7ed" strokeWidth="2" transform="rotate(24)"/><path d="M-10-9Q1-14 10-5M-3 5Q4 3 11 7" stroke="#78678f" fill="none"/></>;
    case 'luyten-b': return <><circle r="21" fill="#274f91"/><path d="M-17-8 1-16 14-7 8 2 17 8 1 14-13 8Z" fill="#b99b54"/><path d="M-17-2Q-7-10 5-5T18 0" stroke="#a8cbd8" fill="none"/></>;
    case 'teegarden-b': return <><circle r="21" fill="#53827c"/><path d="M-18-9Q-6-18 6-10L14 3 4 14-13 10-19 1Z" fill="#6c9160"/><path d="M-19 1Q-5-6 10-2T19 5" stroke="#b8d5c8" fill="none"/></>;
    case 'wolf-1061-c': return <><circle r="21" fill="#aa6d52"/><path d="M-19 5-4-15 5-5 19-11M-12 16 0 3 14 17" stroke="#5d4c50" strokeWidth="3" fill="none"/><circle cx="8" cy="-8" r="3" fill="#d6bb8f"/></>;
    case 'gliese-887-b': return <><circle r="21" fill="#d8c5ae"/><path d="M-19-2Q-8-14 7-13L18-4 10 13-8 15Z" fill="#d69a72"/><path d="M-14 6Q-2-1 15-8" stroke="#78afba" fill="none"/></>;
    case 'tau-ceti-e': return <><circle r="21" fill="#547a94"/><path d="M-16-11Q-3-4 13-12M-18 8Q0-2 17 7" stroke="#aa9dca" strokeWidth="3" fill="none"/><path d="M-4-14Q-8-4-4 14M8-14Q12 0 8 14" stroke="#c6d9df" fill="none"/></>;
    case 'kapteyn-b': return <><circle r="21" fill="#895c70"/><path d="M-15-14 16 12M-20 1 11-16M-11 17 18-3" stroke="#493e50" strokeWidth="2.5"/><path d="M-16-2Q-9-17 4-10T17 1" stroke="#b8accb" fill="none" strokeWidth="2"/></>;
    default: return <circle r="17" fill="#80abba"/>;
  }
}

export function AssetGlyph({ assetClass, monster = false }: { readonly assetClass: AssetClass; readonly monster?: boolean }) {
  if (monster) return <><path d="M0-10Q8-8 11 0Q8 8 0 10Q-8 8-11 0Q-8-8 0-10Z"/><path d="M-5-5Q0 0 5-5M-5 5Q0 0 5 5" fill="none"/><circle r="2.2" fill="currentColor" stroke="none"/></>;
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

function MapAssetGlyph({ assetClass, locked, monster = false, onLockInEnd }: {
  assetClass: AssetClass; locked: boolean; monster?: boolean; onLockInEnd?: () => void;
}) {
  const scale = hullIdOf(assetClass) ? 'scale(1.2)' : undefined;
  const border = (className?: string) => hullIdOf(assetClass)
    ? <circle r="18" className={className}/>
    : <rect x="-13" y="-13" width="26" height="26" className={className}/>;
  return locked ? <>
    {border('piece-base')}
    <g transform={scale} className={onLockInEnd ? 'enemy-lock-in' : undefined} onAnimationEnd={onLockInEnd}><AssetGlyph assetClass={assetClass} monster={monster}/></g>
  </> : <>
    <g className="ghost-echoes" aria-hidden="true" pointerEvents="none">
      {[0, 1].map((echo) => <g key={echo} className="ghost-echo">{border('ghost-border')}<g transform={scale}><AssetGlyph assetClass={assetClass} monster={monster}/></g></g>)}
    </g>
    <g className="ghost-glyph" transform={scale}><AssetGlyph assetClass={assetClass} monster={monster}/></g>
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
  readonly debugMap?: DebugMap | undefined;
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

export function StarMap({ view, debugMap, tick, ownAssets, scanCeilings, draft, selectedSite, selectedUnits, selectedFact, highlightedOrder, onSite, onFact, onAsset, onAssetHover, onAssetFocus, onSelectShips, onMove, editable, engaged, producing, callout, tutorial, anchorRef, suppressStats }: MapProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT });
  const pan = useRef<{ id: number; x: number; y: number; camera: typeof camera } | null>(null);
  const drag = useRef<{ asset: Asset; x: number; y: number } | null>(null);
  const boxStart = useRef<{ id: number; origin: Point; x: number; y: number; additive: boolean } | null>(null);
  const [box, setBox] = useState<ReturnType<typeof bounds> | null>(null);
  const ignoreClick = useRef(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const animated = useRef(new Set<string>());
  const [hover, setHover] = useState<{asset: AssetIdentity; label: string; x: number; y: number; tick: Tick} | null>(null);
  const [pixiReady, setPixiReady] = useState(false);
  const selectedShips = ownAssets.filter(({id}) => selectedUnits.includes(id)).filter(isHull);
  const {
    sites, edges, explored, playableSites, planets, point: rawPoint, lanePath: rawLanePath, neighbors,
    routes: rawRoutes, wakes: rawWakes, contacts: rawContacts, ownPieces: rawOwnPieces,
    assetPosition: rawAssetPosition, presence,
  } =
    buildMapScene(view, tick, ownAssets, draft, selectedShips, selectedFact, debugMap);
  const perspective = perspectiveForCamera(camera);
  const point = (site: SiteId, chartSites?: readonly SiteId[]) => projectMapPoint(rawPoint(site, chartSites), perspective);
  const lanePath = (edge: readonly [SiteId, SiteId], chartSites?: readonly SiteId[]) => {
    const path = rawLanePath(edge, chartSites);
    return {
      start: projectMapPoint(path.start, perspective),
      end: projectMapPoint(path.end, perspective),
      ...(path.control && { control: projectMapPoint(path.control, perspective) }),
    };
  };
  const routes = rawRoutes.map((route) => ({ ...route, points: route.points.map((entry) => projectMapPoint(entry, perspective)) }));
  const wakes = rawWakes.map((wake) => ({ ...wake, points: wake.points.map((entry) => projectMapPoint(entry, perspective)) }));
  const contacts = rawContacts.map((contact) => ({
    ...contact,
    x: projectMapPoint([contact.x, contact.y], perspective)[0],
    y: projectMapPoint([contact.x, contact.y], perspective)[1],
  }));
  const ownPieces = rawOwnPieces.map((piece) => ({
    ...piece,
    x: projectMapPoint([piece.x, piece.y], perspective)[0],
    y: projectMapPoint([piece.x, piece.y], perspective)[1],
  }));
  const assetPosition = (asset: Asset) => projectMapPoint(rawAssetPosition(asset), perspective);
  const debug = !!debugMap;
  const previousChart = useRef({ sites, edges, planets, debug });
  const [leaving, setLeaving] = useState<{ sites: readonly SiteId[]; edges: typeof edges; planets: typeof planets; chartSites: readonly SiteId[] } | null>(null);
  useLayoutEffect(() => {
    const previous = previousChart.current;
    previousChart.current = { sites, edges, planets, debug };
    if (previous.debug !== debug) { setLeaving(null); return; }
    const currentEdges = new Set(edges.map(edgeKey));
    if (previous.sites.length === sites.length && previous.sites.every((site) => sites.includes(site)) &&
      previous.edges.length === edges.length && previous.edges.every((edge) => currentEdges.has(edgeKey(edge)))) return;
    const exits = { sites: previous.sites.filter((site) => !sites.includes(site)), edges: previous.edges.filter((edge) => !currentEdges.has(edgeKey(edge))), planets: previous.planets, chartSites: previous.sites };
    if ((exits.sites.length || exits.edges.length) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setLeaving(exits);
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null),250);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  const polyline = (points: readonly MapPoint[]) => points.map((point) => point.join(',')).join(' ');
  const dragFleet = (asset: Asset) => selectedUnits.includes(asset.id) ? selectedShips : [asset];
  const moving = editable ? (pointer && drag.current ? dragFleet(drag.current.asset) : selectedShips) : [];
  const destinations = new Set(moving[0] ? neighbors(moving[0].site).filter((site) =>
    moving.every((ship) => neighbors(ship.site).includes(site))) : []);
  const highlightAssets = highlightedOrder ? orderAssetIds(highlightedOrder) : [];
  const highlightSite = highlightedOrder?.kind === 'Build' && highlightedOrder.source.kind === 'independent' ? highlightedOrder.source.site : undefined;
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
  const tutorialSite = tutorial?.kind === 'anatomy' ? tutorial.site : undefined;
  const tutorialPoint = tutorialSite !== undefined && sites.includes(tutorialSite) ? point(tutorialSite) : undefined;
  const chartOverlay = tutorial?.kind === 'chart' && (() => {
    const example = [...sites].sort((left, right) =>
      Math.hypot(point(left)[0] - 35, point(left)[1] - 410)
      - Math.hypot(point(right)[0] - 35, point(right)[1] - 410))[0];
    const connection = example && [...neighbors(example)].sort((left, right) =>
      Math.hypot(point(left)[0] - point(example)[0], point(left)[1] - point(example)[1])
      - Math.hypot(point(right)[0] - point(example)[0], point(right)[1] - point(example)[1]))[0];
    const [x,y] = example ? point(example) : [0,0];
    const [cx,cy] = connection ? point(connection) : [x,y];
    const center = [(x+cx)/2,(y+cy)/2] as const;
    return <g className="ge-map-tutorial ge-map-overview" aria-hidden="true" pointerEvents="none">
      <MapTutorialLabel name="Timeline moment" target={[275,45]} bend={[210,90]} end={[35,90]}/>
      {connection && <MapTutorialLabel name="Wormhole connection" target={center} bend={[210,240]} end={[35,240]}/>}
      {example && <MapTutorialLabel name="Planetary location" target={[x-22,y]} bend={[210,410]} end={[35,410]}/>}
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
    const chartSites = exiting ? leaving?.chartSites : sites;
    return <path key={edgeKey([start,end])} d={wormholePath(lanePath([start,end], chartSites))}
      className={exiting ? 'ge-lane-exit' : 'ge-lane ge-chart-enter'}/>;
  };
  const viewBox = tutorialPoint ? `${tutorialPoint[0]-350} ${tutorialPoint[1]-165} 700 330`
    : tutorial?.kind === 'chart' ? `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`
      : `${camera.x} ${camera.y} ${camera.width} ${camera.height}`;
  const dragged = pointer && drag.current ? drag.current.asset : null;
  const art: MapArtScene = {
    viewBox,
    backgroundOffset: [
      camera.x + camera.width / 2 - MAP_CENTER[0],
      camera.y + camera.height / 2 - MAP_CENTER[1],
    ],
    routes, wakes,
    sites: sites.filter((id) => planets.has(id)).map((id) => ({ id, point: point(id), presence: presence(id), explored: debug || explored.has(id),
      selected: selectedSite === id, target: destinations.has(id), dimmed: destinations.size > 0 && !destinations.has(id),
      highlight: highlightSite === id, scale: planetPerspectiveScale(rawPoint(id), perspective) })),
    lanes: edges.map((edge) => ({ id: edgeKey(edge), path: lanePath(edge) })),
    pieces: [
      ...ownPieces.map(({ asset, x, y, locked }) => ({
        id: asset.id, assetClass: asset.assetClass, x, y, locked, selected: selectedUnits.includes(asset.id),
        highlight: highlightAssets.includes(asset.id), hidden: asset.id === dragged?.id,
      })),
      ...contacts.map(({ asset, x, y, locked, lastKnown }) => ({ id: asset.id, assetClass: asset.assetClass, x, y, locked,
        enemy: true, lastKnown, monster: asset.faction === 'monsters' })),
      ...(pointer && dragged ? [{ id: `drag:${dragged.id}`, assetClass: dragged.assetClass, x: pointer.x, y: pointer.y,
        locked: pinned(dragged.id,tick,view.facts), selected: true, drag: true }] : []),
    ],
  };
  return <><PixiMap svg={svg} scene={art} onReady={setPixiReady}/>
  <svg ref={svg} className="ge-map" data-pixi={pixiReady || undefined} viewBox={viewBox} role="group" aria-label="Star map"
    onContextMenu={(event) => event.preventDefault()}
    onWheel={(event) => {
      if (tutorial || Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      const anchor = coordinates(event.clientX, event.clientY);
      if (!anchor) return;
      const nextWidth = Math.max(MAP_WIDTH / 3, Math.min(MAP_WIDTH * 2.5, camera.width * Math.exp(event.deltaY * .0015)));
      const ratio = nextWidth / camera.width;
      const nextHeight = camera.height * ratio;
      setCamera({
        x: anchor.x - (anchor.x - camera.x) * ratio,
        y: anchor.y - (anchor.y - camera.y) * ratio,
        width: nextWidth,
        height: nextHeight,
      });
    }}
    onPointerDown={(event) => {
      if (event.button === 2) {
        event.preventDefault();
        pan.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camera };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      if (!editable || event.button !== 0 || event.pointerType === 'touch' || !(event.target instanceof Element)
        || event.target.closest('[role="button"],[role="img"]')) return;
      const origin = coordinates(event.clientX,event.clientY);
      if (!origin) return;
      boxStart.current = {id:event.pointerId,origin,x:event.clientX,y:event.clientY,additive:event.ctrlKey || event.metaKey};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (pan.current?.id === event.pointerId) {
        const matrix = svg.current?.getScreenCTM();
        if (!matrix) return;
        const delta = new DOMPoint(event.clientX - pan.current.x, event.clientY - pan.current.y)
          .matrixTransform(matrix.inverse());
        const origin = new DOMPoint(0, 0).matrixTransform(matrix.inverse());
        setCamera({
          ...pan.current.camera,
          x: pan.current.camera.x - (delta.x - origin.x),
          y: pan.current.camera.y - (delta.y - origin.y),
        });
        return;
      }
      const start = boxStart.current;
      if (!start || start.id !== event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y) < 4) return;
      const end = coordinates(event.clientX,event.clientY);
      if (end) { setHover(null); setBox(bounds(start.origin,end)); }
    }}
    onPointerUp={(event) => {
      if (pan.current?.id === event.pointerId) {
        pan.current = null;
        return;
      }
      const start = boxStart.current;
      if (!start || start.id !== event.pointerId) return;
      const end = coordinates(event.clientX,event.clientY);
      if (end && Math.hypot(event.clientX-start.x,event.clientY-start.y) >= 4) {
        const {x,y,width,height} = bounds(start.origin,end);
        onSelectShips?.(ownAssets.filter((asset) => {
          if (!isHull(asset) || !playableSites.has(asset.site)) return false;
          const [px,py] = assetPosition(asset);
          return px >= x && px <= x+width && py >= y && py <= y+height;
        }).map(({id}) => id),start.additive);
      } else if (!start.additive) onSelectShips?.([],false);
    }}
    onLostPointerCapture={(event) => {
      if (pan.current?.id === event.pointerId) pan.current = null;
      if (boxStart.current?.id === event.pointerId) { boxStart.current = null; setBox(null); }
    }}>
    <text className="ge-map-accessible-label" x="33" y="39" opacity="0">Star chart / t {tick}</text>
    {leaving && <g aria-hidden="true" className="ge-chart-exit" pointerEvents="none">
      <g className="ge-svg-art">{leaving.edges.filter((edge) => !edges.some((current) => edgeKey(current) === edgeKey(edge))).map((edge) => lane(edge,true))}</g>
      {leaving.sites.filter((site) => !sites.includes(site)).map((site) => {
        const [x,y] = point(site, leaving.chartSites);
        return <g key={site} transform={`translate(${x} ${y})`}>{leaving.planets.has(site) && <g className="ge-svg-art" transform="scale(.7)"><circle r="30" className="ge-orbit"/>{planet(site)}</g>}
          <text textAnchor="middle" y="48" className="ge-site-name">{siteName(site)}</text></g>;
      })}
    </g>}
    <g aria-hidden="true" className="ge-svg-art">{edges.map((edge) => lane(edge))}
    {routes.map(({id,points}) => <polyline key={id} points={polyline(points)} className="ge-route"/>)}
    {wakes.map(({id,points}) => <polyline key={id} points={polyline(points)} className="ge-wake"/>)}</g>
    {sites.map((site) => {
      const [x, y] = point(site);
      const perspectiveScale = planetPerspectiveScale(rawPoint(site), perspective);
      const ceiling = Object.hasOwn(scanCeilings, site) ? scanCeilings[site] : undefined;
      const scanSize = ceiling === undefined ? undefined : sizeLabel[ceiling];
      const scanComplete = scanSize === 'S';
      const scanDescription = scanComplete ? 'Scan complete, all ships and wakes detectable'
        : `The badge shows the smallest object size detectable at ${siteName(site)} on this map. Size ${scanSize} and larger can be detected.`;
      const echoes = view.echo?.yardSightings.filter((sighting) => sighting.asset.site === site) ?? [];
      const capture = view.echo?.capture?.site === site ? view.echo.capture : null;
      const playable = playableSites.has(site);
      const uncharted = !debug && !explored.has(site);
      return <g key={site} transform={`translate(${x} ${y})`}>
        <g {...(playable ? {
          role: 'button', tabIndex: 0, 'aria-label': `Select ${siteName(site)}`, 'aria-pressed': selectedSite === site,
          'data-move-target': destinations.has(site), onClick: () => onSite(site),
          onKeyDown: (event: KeyboardEvent<SVGGElement>) => activate(event, () => onSite(site)),
        } : { role: 'img', 'aria-label': `${siteName(site)} (debug)`, pointerEvents: 'none' })}
          className={playable ? 'ge-site ge-chart-enter' : 'ge-chart-enter'}>
          {playable && <circle r="35" className="ge-site-hit"/>}
          {planets.has(site) ? <g className="ge-planet-body" data-uncharted={uncharted}><g className="ge-svg-art" data-command-highlight={highlightSite === site} transform={`scale(${.7 * perspectiveScale})`}><circle r="30" className="ge-orbit"/>{planet(site)}</g></g>
            : <circle r="13" className="ge-orbit"/>}
          {uncharted && <text className="ge-uncharted" textAnchor="middle" y="6" aria-label="System uncharted"><title>System uncharted</title>?</text>}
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
    {ownPieces.map(({asset,x,y,locked}) => {
      const label = `${assetName(asset)} at ${siteName(asset.site)}`;
      const pressed = selectedUnits.includes(asset.id);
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
        <circle r="19" className="ge-pixi-piece-focus" aria-hidden="true"/>
        {!locked && <circle r="20" fill="transparent" stroke="none"/>}
        <g className={locked ? undefined : 'ghost-piece'} data-command-highlight={highlightAssets.includes(asset.id)}>
          <g className="ge-svg-art"><MapAssetGlyph assetClass={asset.assetClass} locked={locked}/></g>
        </g>
        {engaged?.has(asset.id) && <Crosshair x={4} y={-16} width={13} height={13} className="piece-badge" aria-label="Engage mode"/>}
        {producing?.has(asset.id) && <Navigation x={5} y={-16} width={14} height={14} className="piece-badge" aria-label="Building a ship"/>}
      </g>;
    })}
    {contacts.map(({asset,site,seenAt,x,y,lastKnown,locked,arrivalOnly,debugOnly}) => {
        const name = classNameOf(asset.assetClass,asset.mark);
        const label = debugOnly ? `${locked ? 'Locked ' : ''}${name} at ${siteName(site)} (debug)`
          : lastKnown ? `Last known ${name} at ${siteName(site)}, ${mapLabel(seenAt)}` : `${arrivalOnly ? '' : 'Locked '}${name} at ${siteName(site)}`;
        return <g key={asset.id} role="img" aria-label={label} data-last-known={lastKnown} className="ge-glyph enemy-piece" transform={`translate(${x} ${y})`}
          data-locked={locked} tabIndex={!debugOnly && isHull(asset) ? 0 : undefined} {...(!debugOnly && statTarget(asset,lastKnown ? `Last known ${name}` : name,x,y))}>
          <title>{label}</title>
          <circle r="13" fill="transparent" stroke="none"/>
          <g className="ge-svg-art"><MapAssetGlyph assetClass={asset.assetClass} locked={locked} monster={asset.faction === 'monsters'}
            {...(locked && isHull(asset) && !animated.current.has(asset.id) ? { onLockInEnd: () => animated.current.add(asset.id) } : {})}/></g>
        </g>;
      })}
    {pointer && dragged && <g pointerEvents="none" aria-hidden="true" transform={`translate(${pointer.x} ${pointer.y}) scale(1.3)`} className="ge-glyph ge-glyph-selected ge-drag-ship ge-svg-art"><MapAssetGlyph assetClass={dragged.assetClass} locked={pinned(dragged.id,tick,view.facts)}/></g>}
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
  </svg>
  <div className="ge-map-chrome" aria-hidden="true">
    <span className="ge-map-code">Star chart / t {tick}</span>
    <i className="map-corner top-left"/><i className="map-corner top-right"/>
    <i className="map-corner bottom-left"/><i className="map-corner bottom-right"/>
  </div></>;
}