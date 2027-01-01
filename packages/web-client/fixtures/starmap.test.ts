import { expect, it } from 'vitest';
import type { AssetIdentity, Disclosure } from '@ghostwake/sim-core/client';
import atlas from '../src/assets/starmap/starmap-atlas.json';
import { pieceFrame, planetFrame } from '../src/starmap/art';
import { buildMapScene } from '../src/starmap/scene';
import { assetName } from '../src/presentation';
import { shellView } from './redacted-shell';

it('shows locked ship names with class and mark but leaves aliens unnamed', () => {
  expect(assetName({ id:'scanner-1', name:'ESS Beagle', assetClass:'SCANNER', mark:1 })).toBe('ESS Beagle (Scanner Mk 1)');
  expect(assetName({ id:'monster-1', assetClass:'CRUISER' })).toBe('Cruiser Mk 1');
});

it('colors crescents from own pieces and current disclosed contacts, not last-known sightings', () => {
  const enemy: AssetIdentity = { id: 'enemy-scout', faction: 'ai', assetClass: 'SCOUT' };
  const [receiver, , scout] = shellView.initial.ownAssets;
  const sample: Disclosure = { kind: 'delivery', id: 'intel', delivery: {
    tick: 1, carrier: scout!, receiver: receiver!, endpoint: 'earth', path: [],
    samples: [{ tick: 0, site: 'proxima-b', observer: scout!, minimumSignature: 1, detected: [enemy] }],
  } };
  const arrival: Disclosure = { kind: 'arrival', id: 'arrival', tick: 1, site: 'earth', attacker: enemy };
  const own = shellView.initial.ownAssets;
  const remembered = buildMapScene({ ...shellView, facts: [sample] }, 1, own, [], [], undefined);
  expect(remembered.contacts[0]?.lastKnown).toBe(true);
  expect(remembered.presence('proxima-b')).toBe('neutral');
  expect(remembered.presence('earth')).toBe('own');
  const contested = buildMapScene({ ...shellView, facts: [sample, arrival] }, 1, own, [], [], undefined);
  expect(contested.presence('earth')).toBe('contested');
  expect(buildMapScene({ ...shellView, facts: [arrival] }, 1, [], [], [], undefined).presence('earth')).toBe('enemy');
});

it('resolves both legacy and modern classes to shipped artwork and unknown sites to a generic planet', () => {
  const planets = [
    'luyten-b', 'teegarden-b', 'wolf-1061-c', 'gliese-887-b', 'tau-ceti-e', 'kapteyn-b',
    'gj-357-d', 'l-98-59-d', 'toi-700-d', 'gj-486-b', 'lhs-1140-b', 'trappist-1-e',
    'k2-18-b', 'gj-1214-b', 'gj-1132-b',
  ] as const;
  for (const key of [pieceFrame('AnsibleHub'), pieceFrame('ANSIBLE_HUB'), pieceFrame('Scout'), pieceFrame('SCOUT'),
    pieceFrame('CRUISER'), pieceFrame('TENDER'), pieceFrame('CARRIER'), planetFrame('earth'), planetFrame('new-site'),
    ...planets.map(planetFrame)]) {
    expect(atlas.frames).toHaveProperty(key);
  }
  for (const planet of planets) expect(planetFrame(planet)).toBe(`planet/${planet}`);
  expect(pieceFrame('AnsibleHub')).toBe(pieceFrame('ANSIBLE_HUB'));
  expect(pieceFrame('Scout')).toBe(pieceFrame('SCOUT'));
  expect(planetFrame('new-site')).toBe('planet/default');
});
