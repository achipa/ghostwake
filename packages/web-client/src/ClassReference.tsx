import { useEffect, useRef } from 'react';
import { BUILDING_TYPES, HULL_BASELINES } from '@ghostwake/sim-core/client';
import { sizeLabel } from './presentation';

export type ClassReferenceKind = 'ship' | 'building';

const classLabel = (id: string) => id.toLowerCase().split('_').map((part) => part[0]!.toUpperCase() + part.slice(1)).join(' ');

const buildings: Record<(typeof BUILDING_TYPES)[number], readonly [string, string, string, string]> = {
  EXTRACTOR: ['None', 'Produces raw materials and refuels ships.', 'Forward fuel and mining station.', 'Higher material yield and durability.'],
  HABITAT: ['None', 'Grows population and expands local stockpile capacity.', 'Forward crew buffer.', 'Bulk workforce and higher durability.'],
  SHIPYARD: ['Raw materials and people (consumed)', 'Builds one hull at a time.', 'Builds S/M/L/XL hulls in 1/2/3/4 ticks.', 'Adds one tick to hull construction.'],
  LAB: ['Raw materials and people (borrowed)', 'Researches one ship blueprint at a time.', 'One fewer research tick (minimum one); destruction during research kills borrowed people.', 'Lower material cost and harder to detect.'],
  ANSIBLE_HUB: ['No upkeep; use spikes signature', 'Receives transmissions within its reception radius.', 'Forward relay.', 'Durable local relay.'],
  BASTION: ['None specified', 'Defends its system.', 'Orbital picket against scouts and raiders.', 'Protects surface buildings from bombardment.'],
};

export function ClassReference({ kind, onClose }: { kind: ClassReferenceKind; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const ships = kind === 'ship';
  return <dialog ref={dialog} className="class-reference" aria-labelledby="class-reference-title" onClose={onClose}>
    <header>
      <div><p className="ge-kicker">Base specifications</p><h2 id="class-reference-title">{ships ? 'Ship classes' : 'Building classes'}</h2></div>
      <form method="dialog"><button autoFocus>Close</button></form>
    </header>
    {!ships && <p className="reference-note">The ruleset does not specify numeric base costs, signatures, HP, or armor for every building. The table lists the defined functions and domain effects.</p>}
    <p className="reference-scroll-hint">Scroll sideways to see more columns.</p>
    <div className="reference-scroll" role="region" aria-label={`${ships ? 'Ship' : 'Building'} specifications`} tabIndex={0}>
      {ships ? <table>
        <thead><tr>{['Class', 'Size', 'Role', 'Build ticks', 'Materials', 'Crew', 'Space attack', 'Planetary attack', 'HP', 'Armor', 'Cooldown', 'Initiative', 'Fuel range', 'Scan bonus', 'Trait'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{Object.values(HULL_BASELINES).map((hull) => <tr key={hull.id}>
          <th scope="row">{classLabel(hull.id)}</th>
          <td>{sizeLabel[hull.size]}</td><td>{classLabel(hull.role)}</td><td>{hull.buildTicks}</td><td>{hull.rawMaterials}</td><td>{hull.people}</td>
          <td>{hull.spaceAttack}</td><td>{hull.planetaryAttack}</td><td>{hull.hp}</td><td>{hull.armor}</td><td>{hull.cooldown}</td><td>{hull.initiative}</td>
          <td>{hull.fuelRange}</td><td>{hull.scanEfficiencyBonus}</td><td>{hull.specialTrait}</td>
        </tr>)}</tbody>
      </table> : <table>
        <thead><tr>{['Class', 'Inputs / upkeep', 'Function', 'In space', 'On world'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{BUILDING_TYPES.map((id) => <tr key={id}><th scope="row">{classLabel(id)}</th>
          {buildings[id].map((detail, index) => <td key={index}>{detail}</td>)}
        </tr>)}</tbody>
      </table>}
    </div>
  </dialog>;
}
