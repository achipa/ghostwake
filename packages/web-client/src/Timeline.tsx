import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Crosshair, Eye, Factory, LockKeyhole, Navigation, Pause, Play, Radar, Radio, RotateCcw, Timer, Trash2, X } from 'lucide-react';
import type { Asset, Disclosure, Draft, Order } from '@ghostwake/sim-core/client';
import { factTick, orderAssetIds, orderName, slotKey, slotOf } from './presentation';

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
  focusedAssets: readonly string[];
  assets: readonly Asset[];
  onRemove: (orders: Draft) => boolean; onRetime: (orders: Draft, target: number) => boolean;
  zeroBased?: boolean; guideRewind?: boolean;
}

export function Timeline({ tick, end, draft, facts, readOnly, ordersClosed, canNext, control, canResolve, onControl, focusedAssets, assets, onScrub, onHighlight, onRemove, onRetime, zeroBased, guideRewind }: TimelineProps) {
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
  const groups = new Map<number, Order[][]>();
  const scans = new Map<string, Order[]>();
  for (const order of [...draft].sort((a,b) => a.tick-b.tick)) {
    const previous = order.kind === 'Scan' ? scans.get(order.unitId) : undefined;
    if (previous && previous.at(-1)!.tick + 1 === order.tick) previous.push(order);
    else {
      const group = [order];
      const atTick = groups.get(order.tick);
      if (atTick) atTick.push(group);
      else groups.set(order.tick,[group]);
      if (order.kind === 'Scan') scans.set(order.unitId,group);
    }
  }
  const groupOf = (order: Order) => groups.get(order.tick)?.find((group) => group[0] === order) ?? [order];
  const active = !ordersClosed && inspected && draft.includes(inspected) ? inspected : null;
  const inspect = (order: Order) => { if (!ordersClosed) { setInspected(order); setTarget(order.tick); } };
  const tickAt = (clientY: number) => {
    const rows = rail.current?.getElementsByClassName('time-row');
    if (!rows?.length) return 1;
    let first = 0, last = rows.length - 1;
    while (first < last) {
      const middle = Math.floor((first + last) / 2);
      if (clientY < rows[middle]!.getBoundingClientRect().bottom) last = middle;
      else first = middle + 1;
    }
    return first + 1;
  };
  const nudgeScroll = (clientY: number) => {
    const track = scroll.current;
    if (!track) return;
    const box = track.getBoundingClientRect();
    if (clientY < box.top + 16) track.scrollTop -= 16;
    else if (clientY > box.bottom - 16) track.scrollTop += 16;
  };
  useEffect(() => {
    const track = scroll.current;
    const row = rail.current?.getElementsByClassName('time-row')[tick - 1];
    if (!track || !row) return;
    const bounds = track.getBoundingClientRect();
    const current = row.getBoundingClientRect();
    if (current.top < bounds.top || current.height > track.clientHeight) track.scrollTop += current.top - bounds.top;
    else if (current.bottom > bounds.bottom) track.scrollTop += current.bottom - bounds.bottom;
  }, [tick]);
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (readOnly || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('dialog, input, textarea, select, [contenteditable]') && target !== slider.current) return;
      const isSpace = event.key === ' ';
      if (isSpace && (event.repeat || (target !== controlButton.current && target?.closest('button, a, [role="button"]')))) return;
      const focusedRuler = target === slider.current;
      if (focusedRuler && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); return; }
      const button = event.key === 'ArrowUp' ? previousButton.current
        : event.key === 'ArrowDown' ? nextButton.current
        : isSpace && (control === 'Resolve' || control === 'Continue' || control === 'Return to Plan') ? controlButton.current : null;
      if (!button) return;
      event.preventDefault();
      if (!button.disabled) button.click();
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [control, readOnly]);
  return <section className="time-deck" aria-label="Timeline">
    <div className="time-head">
      <div className="transport"><button ref={previousButton} aria-label="Previous map" title="Previous map" disabled={readOnly || tick <= 1} onClick={() => onScrub(tick - 1)}><ArrowUp size={16}/></button>
      <button ref={nextButton} aria-label="Next map" title="Next map" disabled={readOnly || !canNext} onClick={() => onScrub(tick + 1)}><ArrowDown size={16}/></button>
      <button ref={controlButton} className={`ge-primary${control === 'Retry' ? ' failure-action' : ''}`} disabled={!canResolve} onClick={onControl}>{control === 'Retry' ? <RotateCcw size={15}/> : control === 'Pause' ? <Pause size={15}/> : <Play size={15}/>} {control === 'Resolve' ? <strong>Resolve</strong> : control}</button></div></div>
    <div className="time-scroll" ref={scroll} onWheel={(event) => {
      if (readOnly || Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      const next = Math.max(1, Math.min(end, tick + Math.sign(event.deltaY)));
      if (next !== tick) onScrub(next);
    }}><div className="time-rail" ref={rail} onPointerDown={(event) => {
      if (readOnly || event.button !== 0 || event.pointerType === 'touch' || !(event.target instanceof Element) || !event.target.closest('.time-number')) return;
      event.preventDefault();
      slider.current?.focus({preventScroll:true});
      event.currentTarget.setPointerCapture(event.pointerId);
      onScrub(tickAt(event.clientY));
    }} onPointerMove={(event) => {
      if (readOnly || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      nudgeScroll(event.clientY);
      const next = tickAt(event.clientY);
      if (next !== tick) onScrub(next);
    }}>
      <input ref={slider} className="ruler-input" type="range" min={1-offsetLabel} max={end-offsetLabel} value={tick-offsetLabel} disabled={readOnly} aria-label="Timeline position" aria-orientation="vertical" aria-valuetext={`${zeroBased ? 'Tick' : 'Map'} ${tick-offsetLabel}`} onChange={(event) => onScrub(Number(event.target.value)+offsetLabel)}/>
      {ticks.map((step) => <div className="time-row" key={step} data-drop={over === step} data-step={step}>
        <span className="time-number" aria-hidden="true" data-active={step === tick} data-rewind={guideRewind && step === 1 && tick !== 1}
          onClick={(event) => { if (!readOnly && event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch') onScrub(step); }}>{step-offsetLabel}</span>
        <div className="command-slot">
        {groups.get(step)?.map((group) => {
          const order = group[0]!;
          const locked = pinned(order.kind === 'Build' ? order.outputId : order.unitId, step, facts);
          const emphasis = focusedAssets.length ? (group.some((entry) => orderAssetIds(entry).some((id) => focusedAssets.includes(id))) ? 'related' : 'muted') : undefined;
          const label = `${orderName(order,assets)}, ${step-offsetLabel} → ${step + group.length-offsetLabel}`;
          return <span className="command-hover" key={slotKey(slotOf(order))} onPointerEnter={() => onHighlight(order)} onPointerLeave={() => onHighlight(null)}>
          <button className="command-chip" title={label} aria-label={label} data-locked={locked} data-emphasis={emphasis} disabled={ordersClosed}
            onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) onHighlight(order); }} onBlur={() => onHighlight(null)}
            onPointerDown={(event) => { if (event.button !== 0) return; gesture.current = { order, start: event.clientY }; suppressClick.current = false; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={(event) => { if (gesture.current?.order === order && Math.abs(event.clientY - gesture.current.start) > 5) {
              suppressClick.current = true;
              nudgeScroll(event.clientY);
              setOver(Math.min(end - 1, tickAt(event.clientY)));
            } }}
            onPointerCancel={() => { gesture.current = null; setOver(null); }}
            onPointerUp={(event) => { if (gesture.current?.order === order && suppressClick.current) { const next = Math.min(end - 1, tickAt(event.clientY)); if (next !== step) onRetime(group,next); } gesture.current = null; setOver(null); }}
            onClick={() => { if (!suppressClick.current) inspect(order); suppressClick.current = false; }}>
            <span className="command-icon" aria-hidden="true">
              {!locked && <span className="command-echoes"><span className="ghost-echo"><OrderIcon order={order}/></span><span className="ghost-echo"><OrderIcon order={order}/></span></span>}
              <OrderIcon order={order}/>
            </span>
            {group.length > 1 && <sup>{group.length}</sup>}
          </button></span>;
        })}
        {facts.some((fact) => fact.kind !== 'arrival' && factTick(fact) === step) && <LockKeyhole role="img" size={13} className="rail-lock" aria-label={`History locked ${zeroBased ? 'at Tick' : 'in round'} ${step-offsetLabel}`}/>}
      </div></div>)}</div></div>
    {active && <div className="chip-inspect" role="group" aria-label="Edit command"><strong>{orderName(active,assets)}</strong><label>From <input type="number" min={1-offsetLabel} max={end-1-offsetLabel} value={target-offsetLabel} onChange={(event) => setTarget(event.target.valueAsNumber+offsetLabel)}/></label><span>→ {target+groupOf(active).length-offsetLabel}</span>
      <button disabled={!Number.isSafeInteger(target) || target < 1 || target >= end || target === active.tick} onClick={() => { if(onRetime(groupOf(active),target)) setInspected(null); }}>Reschedule</button>
      <button onClick={() => { if(onRemove(groupOf(active))) setInspected(null); }}><Trash2 size={14}/>Delete command</button><button aria-label="Close command" onClick={() => setInspected(null)}><X size={14}/></button></div>}
  </section>;
}