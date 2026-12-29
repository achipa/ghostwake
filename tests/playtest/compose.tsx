import { createRoot } from 'react-dom/client';
import { createHiddenStrike, createSession, firstContact } from '@ghostwake/sim-core';
import type { HiddenStrikeLevel, ReplayFixtures, ScenarioFixture, VariantPlan } from '@ghostwake/sim-core';
import scenario from '../../fixtures/hidden-strike/scenario.json';
import replays from '../../fixtures/hidden-strike/replays.json';
import { App } from '../../packages/web-client/src/App';

const seeds = new URL(import.meta.url).searchParams;
const firstContactLevel = firstContact(createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures),false);
const { explorationHome: _chartHome, ...rules } = firstContactLevel.publicRules;
const publicRules = { ...rules, passiveScanning: false };
function precharted(variant: VariantPlan | null): VariantPlan | null {
  if (!variant) return null;
  const { explorationHome: _returnHome, ...setup } = variant.setup;
  return { ...variant, setup: { ...setup, passiveScanning: false } };
}
const level: HiddenStrikeLevel = {
  ...firstContactLevel, publicRules,
  selectVariant: (input) => precharted(firstContactLevel.selectVariant(input)),
  getVariant: (id) => precharted(firstContactLevel.getVariant(id)),
  pruneVariants: (ids,draft,ledger,replay,check) => ids.filter((id) => {
    const variant = level.getVariant(id);
    return variant !== null && check(ledger,replay(variant,draft)).ok;
  }),
};
const session = createSession({
  level,
  initialSeed: Number(seeds.get('initial') ?? level.baselineSeed),
  seedForReset: () => Number(seeds.get('retry') ?? level.baselineSeed),
});

createRoot(document.getElementById('root')!).render(<App session={session} />);