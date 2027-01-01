import type { EpochSetup } from './model.js';

const degree = (setup: EpochSetup) => {
  const counts = new Map<string, number>();
  for (const [left, right] of setup.edges) {
    counts.set(left, (counts.get(left) ?? 0) + 1);
    counts.set(right, (counts.get(right) ?? 0) + 1);
  }
  return counts;
};

export function validateSetup(setup: EpochSetup): void {
  for (const [site, count] of degree(setup)) {
    if (count > 4) throw new Error(`Map degree exceeds 4 at ${site} (${count}).`);
  }
}
