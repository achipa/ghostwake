import { hullIdOf } from '@ghostwake/sim-core/client';
import type { AssetClass, SiteId } from '@ghostwake/sim-core/client';
import atlas from '../assets/starmap/starmap-atlas.json';
import luytenUrl from '../assets/starmap/luyten-b.svg';
import teegardenUrl from '../assets/starmap/teegarden-b.svg';
import wolfUrl from '../assets/starmap/wolf-1061-c.svg';
import glieseUrl from '../assets/starmap/gliese-887-b.svg';
import tauCetiUrl from '../assets/starmap/tau-ceti-e.svg';
import kapteynUrl from '../assets/starmap/kapteyn-b.svg';

export const additionalPlanetAssets: Readonly<Record<string, string>> = {
  'luyten-b': luytenUrl,
  'teegarden-b': teegardenUrl,
  'wolf-1061-c': wolfUrl,
  'gliese-887-b': glieseUrl,
  'tau-ceti-e': tauCetiUrl,
  'kapteyn-b': kapteynUrl,
};

export function planetFrame(site: SiteId) {
  const key = `planet/${site}`;
  return Object.hasOwn(atlas.frames, key) ? key : 'planet/default';
}

export function pieceFrame(assetClass: AssetClass) {
  const hull = hullIdOf(assetClass);
  return hull ? `hull/${hull}` : `structure/${assetClass === 'AnsibleHub' ? 'ANSIBLE_HUB' : assetClass.toUpperCase()}`;
}
