import type { Action, Asset, AssetIdentity, BuildOrder, Disclosure, EntityId, FactionView, Order, OrderSlot, SiteId } from '@ghostwake/sim-core/client';
import { hullIdOf, scannerId, scoutId, siteName } from '@ghostwake/sim-core/client';

export const sizeLabel = { 1: 'S', 2: 'M', 3: 'L', 4: 'XL' } as const;

const displayClass = (assetClass: string) => hullIdOf(assetClass)
  ? hullIdOf(assetClass)!.split('_').map((part) => part.charAt(0) + part.slice(1).toLowerCase()).join(' ')
  : assetClass === 'AnsibleHub' || assetClass === 'ANSIBLE_HUB' ? 'Ansible Hub'
    : assetClass === 'HABITAT' ? 'Habitat' : assetClass === 'EXTRACTOR' ? 'Extractor' : assetClass;
export const classNameOf = (assetClass: string, mark?: number) =>
  `${displayClass(assetClass)}${hullIdOf(assetClass) ? ` Mk ${mark ?? 1}` : ''}`;
export const assetName = (asset: Pick<AssetIdentity,'assetClass' | 'mark' | 'name'> & Partial<Pick<AssetIdentity,'id'>>) => {
  const className = classNameOf(asset.assetClass,asset.mark);
  if (asset.name) return `${asset.name} (${className})`;
  return asset.id === scannerId ? 'Scanner Mk 1' : asset.id === scoutId ? 'Scout Mk 1' : className;
};
export const entityName = (id: EntityId, assets: readonly Asset[] = []) => {
  const named = assets.find((asset) => asset.id === id);
  if (named?.name) return assetName(named);
  if (id === scannerId) return 'Scanner Mk 1';
  if (id === scoutId) return 'Scout Mk 1';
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

export function actionName(action: Action, assets: readonly Asset[] = []): string {
  if (action.kind === 'Move') return `Move to ${siteName(action.site)}`;
  if (action.kind === 'Transmit') return `Transmit to ${entityName(action.receiverId,assets)}`;
  if (action.kind === 'DeployColony') return 'Deploy Colony';
  return action.kind;
}

export function buildName(order: BuildOrder, assets: readonly Asset[] = []): string {
  const source = order.source.kind === 'yard' ? entityName(order.source.yardId,assets) : siteName(order.source.site);
  return `Build ${classNameOf(order.assetClass,order.mark)} at ${source}`;
}

export function orderName(order: Order, assets: readonly Asset[] = []): string {
  return order.kind === 'Build' ? buildName(order,assets) : `${entityName(order.unitId,assets)}: ${order.kind === 'Stance' ? order.stance : actionName(order,assets)}`;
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
    case 'kill': return `${assetName(fact.victim)} destroyed at ${siteName(fact.site)}`;
    case 'capture': return `${siteName(fact.site)} captured`;
    case 'arrival': return `${assetName(fact.attacker)} arrived at ${siteName(fact.site)}`;
  }
}

export function factName(fact: Disclosure, zeroBased = false): string {
  return `${factDescription(fact)}, ${(zeroBased ? actionTickLabel : mapLabel)(factTick(fact))}`;
}

export function factExplanation(fact: Disclosure, zeroBased = false): string {
  switch (fact.kind) {
    case 'chart': return `Locked: ${assetName(fact.carrier)} scanned ${siteName(fact.visit.site)} on ${mapLabel(fact.visit.tick)} and returned to ${siteName(fact.site)} on ${mapLabel(fact.tick)}. Its chart is available from the return map onward.`;
    case 'delivery': return `Locked: preserve the sampled sets, the carrier's path and survival through ${(zeroBased ? actionTickLabel : mapLabel)(fact.delivery.tick)}, and a working receiver at upload. The wake does not block other traffic.`;
    case 'wake': return 'Locked: preserve the disclosed path and upload endpoint. The receiver location and sample contents are not disclosed by the wake.';
    case 'kill': return `Locked: ${assetName(fact.killer)} must still be credited with destroying this ${assetName(fact.victim)} here on ${mapLabel(fact.tick)}.`;
    case 'capture': return `Recorded outcome: ${assetName(fact.attacker)} captured ${siteName(fact.site)} on ${mapLabel(fact.tick)}.`;
    case 'arrival': return `The ${assetName(fact.attacker)} reached Earth, but your defense held. This report does not lock its arrival into future plans.`;
  }
}

export function hintSite(view: FactionView): SiteId | undefined {
  return view.echo?.capture?.site ?? view.facts.find((fact) => fact.kind === 'capture')?.site;
}