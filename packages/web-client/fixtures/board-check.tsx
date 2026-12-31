import { createRoot } from 'react-dom/client';
import type { Asset, Disclosure, Draft, PlanIssue, SessionCommand, SessionPort } from '@ghostwake/sim-core/client';
import { App } from '../src/App';
import { slotKey, slotOf } from '../src/presentation';
import { shellState } from './redacted-shell';

const recon = shellState.view.initial.ownAssets.find((asset) => asset.id === 'recon')!;
const receiver = shellState.view.initial.ownAssets.find((asset) => asset.id === 'earth-hub')!;
const yard: Asset = { id: 'disclosed-yard', faction: 'ai', assetClass: 'Shipyard', site: 'barnard-b' };
const interceptor: Asset = { id: 'disclosed-interceptor', faction: 'ai', assetClass: 'Interceptor', site: 'barnard-b' };
const capture = { tick: 18, site: 'earth', attacker: { id: 'disclosed-attacker', faction: 'ai', assetClass: 'Dreadnought' } } as const;
const upload: Disclosure = { kind: 'delivery', id: 'upload', delivery: { tick: 11, carrier: recon, endpoint: 'earth', receiver,
  path: [{ site: 'earth', tick: 0 }, { site: 'barnard-b', tick: 8 }, { site: 'proxima-b', tick: 9 }, { site: 'earth', tick: 10 }, { site: 'earth', tick: 11 }],
  samples: [{ site: 'barnard-b', tick: 8, minimumSignature: 3, detected: [yard,interceptor], observer: recon }],
} };
const blocked: PlanIssue = { code: 'locked-fact', tick: 8, slot: { kind: 'action', tick: 8, unitId: recon.id }, factId: upload.id, message: 'This edit would erase the delivered sample.' };
const mode = new URLSearchParams(location.search).get('mode');
const focusDraft: Draft = [
  {kind:'Scan',tick:8,unitId:'recon'},
  {kind:'Transmit',tick:11,unitId:'recon',receiverId:'earth-hub'},
  {kind:'Move',tick:8,unitId:'earth-destroyer',site:'proxima-b'},
  {kind:'Build',tick:8,outputId:'reserve',assetClass:'Destroyer',source:{kind:'yard',yardId:'earth-yard'}},
];
let state = mode === 'evidence' || mode === 'command-focus' ? { ...shellState, tick: 8, draft: mode === 'command-focus' ? focusDraft : shellState.draft, view: { ...shellState.view, facts: [upload] }, preview: {
  ...shellState.preview, frames: shellState.preview.frames.map((frame) => frame.tick !== 8 ? frame : { ...frame, units: frame.units.map((unit) => ({ ...unit, actions: unit.actions.map((option) => option.value.kind === 'Move' ? { ...option, issue: blocked } : option) })) }),
} } : shellState;
const commands: SessionCommand[] = [];
Object.assign(window, { boardCommands: commands });
const listeners = new Set<() => void>();
const session: SessionPort = {
  getState: () => state,
  subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  dispatch(command) {
    commands.push(command);
    switch (command.kind) {
      case 'scrub': state = { ...state, tick: command.tick }; break;
      case 'edit-draft': {
        const slots = new Map(state.draft.map((order) => [slotKey(slotOf(order)), order]));
        for (const edit of command.edits) {
          if (edit.kind === 'upsert') slots.set(slotKey(slotOf(edit.order)), edit.order);
          else slots.delete(slotKey(edit.slot));
        }
        state = { ...state, draft: [...slots.values()] };
        break;
      }
      case 'resolve': state = { ...state, tick: 18, view: { ...state.view, outcome: { kind: 'earth-lost', tick: 18 }, facts: [{ ...capture, kind: 'capture', id: 'capture' }] } }; break;
      case 'reset': state = { ...shellState, attempt: state.attempt + 1, view: { ...shellState.view, echo: { capture, yardSightings: mode === 'evidence' ? [{ tick: 8, asset: yard }] : [] } } }; break;
      case 'apply-template': return { ok: false, state, issues: [{ code: 'invalid-template', message: 'Template rejected by the component fixture.', tick: null, slot: null, factId: null }] };
      case 'plan': state = { ...state, draft: command.draft }; break;
    }
    listeners.forEach((listener) => listener());
    return { ok: true, state };
  },
};

createRoot(document.getElementById('root')!).render(<App session={session}/>);