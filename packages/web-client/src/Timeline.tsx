import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Crosshair, Eye, Factory, LockKeyhole, Navigation, Pause, Play, Radar, Radio, RotateCcw, Timer, Trash2, X } from 'lucide-react';
import type { Disclosure, Draft, Order } from '@ghostwake/sim-core/client';
import { factTick, orderName, slotKey, slotOf } from './presentation';

export function pinned(id: string, tick: number, facts: readonly Disclosure[]) {
  return facts.some((fact) => {
    if (fact.kind === 'delivery') {
      const { carrier, path, receiver, samples } = fact.delivery;
      return (carrier.id === id && path.some((step) => step.tick === tick)) || (receiver.id === id && fact.delivery.tick === tick)
        || samples.some((sample) => sample.tick === tick && sample.detected.some((asset) => asset.id === id));
    }
    if (fact.kind === 'wake') return fact.carrier.id === id && fact.path.some((step) => step.tick === tick);
    if (fact.kind === 'chart') return fact.carrier.id === id
      && (fact.tick === tick || (fact.returnTick ?? fact.tick) === tick || fact.visit.tick === tick);
    if (fact.kind === 'arrival') return false;
    return fact.tick === tick && (fact.kind === 'kill' ? fact.killer.id === id || fact.victim.id === id : fact.attacker.id === id);
  });
}

function OrderIcon({ order }: { order: Order }) {
  if (order.kind === 'Move') return <span className="flight-icon"><Navigation size={17}/><ArrowRight size={11}/></span>;
  const Icon = order.kind === 'Stance' ? (order.stance === 'Engage' ? Crosshair : Eye) : order.kind === 'Build' ? Factory
    : order.kind === 'Transmit' ? Radio : order.kind === 'Scan' ? Radar : order.kind === 'Raid' ? Crosshair : Timer;
  return <Icon size={17}/>;
}

interface TimelineProps {
  tick: number; end: number; draft: Draft; facts: readonly Disclosure[]; readOnly: boolean; ordersClosed: boolean; canNext: boolean;
  control: 'Resolve' | 'Pause' | 'Continue' | 'Return to Plan' | 'Retry'; canResolve: boolean;
  onControl: () => void; onScrub: (tick: number) => void;
  onHighlight: (order: Order | null) => void;
  onRemove: (orders: Draft) => boolean; onRetime: (orders: Draft, target: number) => boolean;
  zeroBased?: boolean; guideRewind?: boolean;
}

const cell = 48;
export function Timeline({ tick, end, draft, facts, readOnly, ordersClosed, canNext, control, canResolve, onControl, onScrub, onHighlight, onRemove, onRetime, zeroBased, guideRewind }: TimelineProps) {
  const offsetLabel = zeroBased ? 1 : 0;
  const scroll = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const previousButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const controlButton = useRef<HTMLButtonElement>(null);
  const gesture = useRef<{ order: Order; start: number } | null>(null);
  const suppressClick = useRef(false);
  const [inspected, setInspected] = useState<Order | null>(null);
  const [target, setTarget] = useState(1);
  const [over, setOver] = useState<number | null>(null);
  const ticks = Array.from({ length: end }, (_, index) => index + 1);
  const groups = new Map<string, Order[]>();
  const scans = new Map<string, Order[]>();
  for (const order of [...draft].sort((a,b) => a.tick-b.tick)) {
    const previous = order.kind === 'Scan' ? scans.get(order.unitId) : undefined;
    if (previous && previous.at(-1)!.tick + 1 === order.tick) previous.push(order);
    else {
      const group = [order]; groups.set(slotKey(slotOf(order)),group);
      if (order.kind === 'Scan') scans.set(order.unitId,group);
    }
  }
  const groupOf = (order: Order) => groups.get(slotKey(slotOf(order))) ?? [order];
  const active = !ordersClosed && inspected && draft.includes(inspected) ? inspected : null;
  const inspect = (order: Order) => { if (!ordersClosed) { setInspected(order); setTarget(order.tick); } };
  const offset = (clientX: number) => (clientX - (rail.current?.getBoundingClientRect().left ?? 0)) / cell;
  const tickAt = (clientX: number) => Math.max(1, Math.min(end, 1 + Math.floor(offset(clientX))));
  const boundaryAt = (clientX: number) => Math.max(1, Math.min(end - 1, Math.round(offset(clientX))));
  useEffect(() => {
    const track = scroll.current;
    if (!track) return;
    const left = (tick - 1) * cell;
    if (left < track.scrollLeft) track.scrollLeft = left;
    else if (left + cell > track.scrollLeft + track.clientWidth) track.scrollLeft = left + cell - track.clientWidth;
  }, [tick]);
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (readOnly || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('dialog, input, textarea, select, [contenteditable]') && target !== slider.current) return;
      const isSpace = event.key === ' ';
      if (isSpace && (event.repeat || (target !== controlButton.current && target?.closest('button, a, [role="button"]')))) return;
      const button = event.key === 'ArrowLeft' ? previousButton.current : event.key === 'ArrowRight' ? nextButton.current
        : isSpace && (control === 'Resolve' || control === 'Continue' || control === 'Return to Plan') ? controlButton.current : null;
      if (!button) return;
      event.preventDefault();
      if (!button.disabled) button.click();
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [control, readOnly]);
  return <section className="time-deck" aria-label="Timeline">
    <div className="time-head"><h2>Timeline</h2>
      <div className="transport"><button ref={previousButton} aria-label="Previous map" title="Previous map" disabled={readOnly || tick <= 1} onClick={() => onScrub(tick - 1)}><ArrowLeft size={16}/></button>
      <button ref={nextButton} aria-label="Next map" title="Next map" disabled={readOnly || !canNext} onClick={() => onScrub(tick + 1)}><ArrowRight size={16}/></button>
      <button ref={controlButton} className={`ge-primary${control === 'Retry' ? ' failure-action' : ''}`} disabled={!canResolve} onClick={onControl}>{control === 'Retry' ? <RotateCcw size={15}/> : control === 'Pause' ? <Pause size={15}/> : <Play size={15}/>} {control}</button></div></div>
    <div className="time-scroll" ref={scroll}><div className="time-rail" ref={rail} style={{width: end * cell}}>
      <div className="grooves" aria-hidden="true" onPointerDown={(event) => {
        if (readOnly || event.button !== 0) return;
        event.preventDefault(); slider.current?.focus({ preventScroll:true }); event.currentTarget.setPointerCapture(event.pointerId); onScrub(tickAt(event.clientX));
      }} onPointerMove={(event) => { if (!readOnly && event.currentTarget.hasPointerCapture(event.pointerId)) onScrub(tickAt(event.clientX)); }}>
        {ticks.map((frame) => <span key={frame} data-active={frame === tick} data-drop={over === frame} data-rewind={guideRewind && frame === 1 && tick !== 1}>{frame-offsetLabel}</span>)}</div>
      <input ref={slider} className="ruler-input" type="range" min={1-offsetLabel} max={end-offsetLabel} value={tick-offsetLabel} disabled={readOnly} aria-label="Timeline position" aria-valuetext={`${zeroBased ? 'Tick' : 'Map'} ${tick-offsetLabel}`} onChange={(event) => onScrub(Number(event.target.value)+offsetLabel)}/>
      <div className="command-track" aria-label="Command queue">{ticks.slice(0,-1).map((step) => <div className="command-slot" key={step} data-drop={over === step} data-step={step}>
        {[...groups.values()].filter((group) => group[0]!.tick === step).map((group) => {
          const order = group[0]!;
          const locked = pinned(order.kind === 'Build' ? order.outputId : order.unitId, step, facts);
          const label = `${orderName(order)}, ${step-offsetLabel} → ${step + group.length-offsetLabel}`;
          return <span className="command-hover" key={slotKey(slotOf(order))} onPointerEnter={() => onHighlight(order)} onPointerLeave={() => onHighlight(null)}>
          <button className="command-chip" title={label} aria-label={label} data-locked={locked} disabled={ordersClosed}
            onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) onHighlight(order); }} onBlur={() => onHighlight(null)}
            onPointerDown={(event) => { if (event.button !== 0) return; gesture.current = { order, start: event.clientX }; suppressClick.current = false; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={(event) => { if (gesture.current && Math.abs(event.clientX - gesture.current.start) > 5) {
              suppressClick.current = true;
              const box = scroll.current?.getBoundingClientRect();
              if (scroll.current && box && (event.clientX < box.left + 20 || event.clientX > box.right - 20)) scroll.current.scrollLeft += event.clientX < box.left + 20 ? -cell / 2 : cell / 2;
              setOver(boundaryAt(event.clientX));
            } }}
            onPointerCancel={() => { gesture.current = null; setOver(null); }}
            onPointerUp={(event) => { if (gesture.current && suppressClick.current) { const next = boundaryAt(event.clientX); if (next !== step) onRetime(group,next); } gesture.current = null; setOver(null); }}
            onClick={() => { if (!suppressClick.current) inspect(order); suppressClick.current = false; }}><OrderIcon order={order}/>{group.length > 1 && <sup>{group.length}</sup>}</button></span>;
        })}
        {facts.some((fact) => fact.kind !== 'arrival' && factTick(fact) === step) && <LockKeyhole size={13} className="rail-lock" aria-label={`History locked ${zeroBased ? 'at Tick' : 'in round'} ${step-offsetLabel}`}/>}
      </div>)}</div></div></div>
    {active && <div className="chip-inspect" role="group" aria-label="Edit command"><strong>{orderName(active)}</strong><label>From <input type="number" min={1-offsetLabel} max={end-1-offsetLabel} value={target-offsetLabel} onChange={(event) => setTarget(event.target.valueAsNumber+offsetLabel)}/></label><span>→ {target+groupOf(active).length-offsetLabel}</span>
      <button disabled={!Number.isSafeInteger(target) || target < 1 || target >= end || target === active.tick} onClick={() => { if(onRetime(groupOf(active),target)) setInspected(null); }}>Reschedule</button>
      <button onClick={() => { if(onRemove(groupOf(active))) setInspected(null); }}><Trash2 size={14}/>Delete command</button><button aria-label="Close command" onClick={() => setInspected(null)}><X size={14}/></button></div>}
  </section>;
}