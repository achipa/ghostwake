import { hullIdOf } from '@ghostwake/sim-core/client';
import type { AssetClass, SiteId } from '@ghostwake/sim-core/client';
import atlas from '../assets/starmap/starmap-atlas.json';

export function planetFrame(site: SiteId) {
  const key = `planet/${site}`;
  return Object.hasOwn(atlas.frames, key) ? key : 'planet/default';
}

export function pieceFrame(assetClass: AssetClass) {
  const hull = hullIdOf(assetClass);
  return hull ? `hull/${hull}` : `structure/${assetClass === 'AnsibleHub' ? 'ANSIBLE_HUB' : assetClass.toUpperCase()}`;
}
