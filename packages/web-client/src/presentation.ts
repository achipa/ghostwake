import type { Action, AssetIdentity, BuildOrder, Disclosure, EntityId, FactionView, Order, OrderSlot, SiteId } from '@ghostwake/sim-core/client';
import { hullIdOf, scannerId, scoutId, siteName } from '@ghostwake/sim-core/client';

export const sizeLabel = { 1: 'S', 2: 'M', 3: 'L', 4: 'XL' } as const;

const displayClass = (assetClass: string) => hullIdOf(assetClass)
  ? hullIdOf(assetClass)!.split('_').map((part) => part.charAt(0) + part.slice(1).toLowerCase()).join(' ')
  : assetClass === 'AnsibleHub' || assetClass === 'ANSIBLE_HUB' ? 'Ansible Hub'
    : assetClass === 'HABITAT' ? 'Habitat' : assetClass === 'EXTRACTOR' ? 'Extractor' : assetClass;
export const classNameOf = (assetClass: string, mark?: number) =>
  `${displayClass(assetClass)}${hullIdOf(assetClass) ? ` Mk ${mark ?? 1}` : ''}`;
export const assetName = (asset: Pick<AssetIdentity,'assetClass' | 'mark'> & Partial<Pick<AssetIdentity,'id'>>) =>
  asset.id === scannerId ? 'Scanner-1' : asset.id === scoutId ? 'Scout-1' : classNameOf(asset.assetClass,asset.mark);
export const entityName = (id: EntityId) => {
  if (id === scannerId) return 'Scanner-1';
  if (id === scoutId) return 'Scout-1';
  const hull = id === 'recon' || id.startsWith('recon-') ? ['Scanner',1] as const
    : id === 'defender' || id === 'earth-destroyer' || id === 'reserve' ? ['Destroyer',1] as const
        : id === 'strike' ? ['Dreadnought',1] as const
          : id === 'patrol' ? ['Interceptor',1] as const : null;
  return hull ? classNameOf(hull[0],hull[1])
    : id.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
};

export function slotOf(order: Order): OrderSlot {
  if (order.kind === 'Build') return { kind: 'build', outputId: order.outputId };
  return { kind: order.kind === 'Stance' ? 'stance' : 'action', tick: order.tick, unitId: order.unitId };
}

export function slotKey(slot: OrderSlot): string {
  return JSON.stringify(slot.kind === 'build' ? [slot.kind, slot.outputId] : [slot.kind, slot.tick, slot.unitId]);
}

export function actionName(action: Action): string {
  if (action.kind === 'Move') return `Move to ${siteName(action.site)}`;
  if (action.kind === 'Transmit') return `Transmit to ${entityName(action.receiverId)}`;
  if (action.kind === 'DeployColony') return 'Deploy Colony';
  return action.kind;
}

export function buildName(order: BuildOrder): string {
  const source = order.source.kind === 'yard' ? entityName(order.source.yardId) : siteName(order.source.site);
  return `Build ${classNameOf(order.assetClass,order.mark)} at ${source}`;
}

export function orderName(order: Order): string {
  return order.kind === 'Build' ? buildName(order) : `${entityName(order.unitId)}: ${order.kind === 'Stance' ? order.stance : actionName(order)}`;
}

export function orderAssetIds(order: Order): readonly EntityId[] {
  if (order.kind === 'Build') return order.source.kind === 'yard' ? [order.outputId,order.source.yardId] : [order.outputId];
  return order.kind === 'Transmit' ? [order.unitId,order.receiverId] : [order.unitId];
}

export const factTick = (fact: Disclosure) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick;
export const mapLabel = (tick: number) => `map ${tick+1}`;
export const actionTickLabel = (tick: number) => `Tick ${Math.max(0, tick-1)}`;

export function factDescription(fact: Disclosure): string {
  switch (fact.kind) {
    case 'chart': return `Routes charted at ${siteName(fact.visit.site)}`;
    case 'delivery': return `Upload at ${siteName(fact.delivery.endpoint)}`;
    case 'wake': return `Wake at ${siteName(fact.endpoint)}`;
    case 'kill': return `${classNameOf(fact.victim.assetClass,fact.victim.mark)} destroyed at ${siteName(fact.site)}`;
    case 'capture': return `${siteName(fact.site)} captured`;
    case 'arrival': return `${classNameOf(fact.attacker.assetClass,fact.attacker.mark)} arrived at ${siteName(fact.site)}`;
  }
}

export function factName(fact: Disclosure, zeroBased = false): string {
  return `${factDescription(fact)}, ${(zeroBased ? actionTickLabel : mapLabel)(factTick(fact))}`;
}

export function factExplanation(fact: Disclosure, zeroBased = false): string {
  switch (fact.kind) {
    case 'chart': return `Locked: ${entityName(fact.carrier.id)} scanned ${siteName(fact.visit.site)} on ${mapLabel(fact.visit.tick)} and returned to ${siteName(fact.site)} on ${mapLabel(fact.tick)}. Its chart is available from the return map onward.`;
    case 'delivery': return `Locked: preserve the sampled sets, the carrier's path and survival through ${(zeroBased ? actionTickLabel : mapLabel)(fact.delivery.tick)}, and a working receiver at upload. The wake does not block other traffic.`;
    case 'wake': return 'Locked: preserve the disclosed path and upload endpoint. The receiver location and sample contents are not disclosed by the wake.';
    case 'kill': return `Locked: ${classNameOf(fact.killer.assetClass)} must still be credited with destroying this ${classNameOf(fact.victim.assetClass)} here on ${mapLabel(fact.tick)}.`;
    case 'capture': return `Recorded outcome: ${classNameOf(fact.attacker.assetClass,fact.attacker.mark)} captured ${siteName(fact.site)} on ${mapLabel(fact.tick)}.`;
    case 'arrival': return `The ${classNameOf(fact.attacker.assetClass,fact.attacker.mark)} reached Earth, but your defense held. This report does not lock its arrival into future plans.`;
  }
}

export function hintSite(view: FactionView): SiteId | undefined {
  return view.echo?.capture?.site ?? view.facts.find((fact) => fact.kind === 'capture')?.site;
}