import { createRoot } from 'react-dom/client';
import { createHiddenStrike, createSession, firstContact } from '@ghostwake/sim-core';
import type { ReplayFixtures, ScenarioFixture } from '@ghostwake/sim-core';
import scenario from '../../fixtures/hidden-strike/scenario.json';
import replays from '../../fixtures/hidden-strike/replays.json';
import { App } from '../../packages/web-client/src/App';

const seeds = new URL(import.meta.url).searchParams;
const cooldown = seeds.get('destroyerCooldown');
const fixture = cooldown === null ? scenario : {
  ...scenario,
  classes:{...scenario.classes,Destroyer:{...scenario.classes.Destroyer,cooldown:Number(cooldown)}},
  conventions:{...scenario.conventions,movementCooldowns:true},
};
const level = firstContact(createHiddenStrike(fixture as unknown as ScenarioFixture, replays as unknown as ReplayFixtures));
const session = createSession({
  level,
  initialSeed: Number(seeds.get('initial') ?? level.baselineSeed),
  seedForReset: () => Number(seeds.get('retry') ?? level.baselineSeed),
});

createRoot(document.getElementById('root')!).render(<App session={session} />);