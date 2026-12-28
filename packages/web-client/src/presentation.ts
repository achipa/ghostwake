import type { Action, BuildOrder, Disclosure, EntityId, FactionView, Order, OrderSlot, SiteId } from '@ghostwake/sim-core/client';

export const classNameOf = (assetClass: string) => assetClass === 'AnsibleHub' ? 'Ansible Hub' : assetClass;
export const entityName = (id: EntityId) => id === 'defender' ? 'Interceptor 1' : id === 'reserve' ? 'Interceptor 2'
  : id.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');

export function slotOf(order: Order): OrderSlot {
  if (order.kind === 'Build') return { kind: 'build', outputId: order.outputId };
  return { kind: order.kind === 'Stance' ? 'stance' : 'action', tick: order.tick, unitId: order.unitId };
}

export function slotKey(slot: OrderSlot): string {
  return JSON.stringify(slot.kind === 'build' ? [slot.kind, slot.outputId] : [slot.kind, slot.tick, slot.unitId]);
}

export function actionName(action: Action): string {
  if (action.kind === 'Move') return `Move to ${action.site}`;
  if (action.kind === 'Transmit') return `Transmit to ${entityName(action.receiverId)}`;
  return action.kind;
}

export function buildName(order: BuildOrder): string {
  const source = order.source.kind === 'yard' ? entityName(order.source.yardId) : order.source.site;
  return `Build ${order.assetClass === 'Scanner' ? 'Recon' : classNameOf(order.assetClass)} at ${source}`;
}

export function orderName(order: Order): string {
  return order.kind === 'Build' ? buildName(order) : `${entityName(order.unitId)}: ${order.kind === 'Stance' ? order.stance : actionName(order)}`;
}

export const factTick = (fact: Disclosure) => fact.kind === 'delivery' ? fact.delivery.tick : fact.tick;
export const mapLabel = (tick: number) => `map ${tick+1}`;

export function factName(fact: Disclosure): string {
  switch (fact.kind) {
    case 'chart': return `Routes charted at ${fact.visit.site}, ${mapLabel(fact.tick)}`;
    case 'delivery': return `Upload at ${fact.delivery.endpoint}, ${mapLabel(fact.delivery.tick)}`;
    case 'wake': return `Wake at ${fact.endpoint}, ${mapLabel(fact.tick)}`;
    case 'kill': return `${classNameOf(fact.victim.assetClass)} destroyed at ${fact.site}, ${mapLabel(fact.tick)}`;
    case 'capture': return `${fact.site} captured, ${mapLabel(fact.tick)}`;
    case 'arrival': return `${classNameOf(fact.attacker.assetClass)} arrived at ${fact.site}, ${mapLabel(fact.tick)}`;
  }
}

export function factExplanation(fact: Disclosure): string {
  switch (fact.kind) {
    case 'chart': return `Locked: ${entityName(fact.carrier.id)} scanned ${fact.visit.site} on ${mapLabel(fact.visit.tick)} and returned to ${fact.site} on ${mapLabel(fact.tick)}. Its chart is available from the return map onward.`;
    case 'delivery': return `Locked: preserve the sampled sets, the carrier's path and survival through ${mapLabel(fact.delivery.tick)}, and a working receiver at upload. The wake does not block other traffic.`;
    case 'wake': return 'Locked: preserve the disclosed path and upload endpoint. The receiver location and sample contents are not disclosed by the wake.';
    case 'kill': return `Locked: ${classNameOf(fact.killer.assetClass)} must still be credited with destroying this ${classNameOf(fact.victim.assetClass)} here on ${mapLabel(fact.tick)}.`;
    case 'capture': return `Recorded outcome: ${classNameOf(fact.attacker.assetClass)} captured ${fact.site} on ${mapLabel(fact.tick)}.`;
    case 'arrival': return 'The Dreadnought reached Home, but your defense held. This report does not lock its arrival into future plans.';
  }
}

export function hintSite(view: FactionView): SiteId | undefined {
  return view.echo?.capture?.site ?? view.facts.find((fact) => fact.kind === 'capture')?.site;
}