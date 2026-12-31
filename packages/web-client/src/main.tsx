import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { createHiddenStrike, createSession, dawnOfWormholeTravel, firstContact } from '@ghostwake/sim-core';
import type { ReplayFixtures, ScenarioFixture } from '@ghostwake/sim-core';
import scenario from '../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../fixtures/hidden-strike/replays.json';
import { App } from './App';

const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);
const retryEntropy = crypto.getRandomValues(new Uint32Array(1))[0]!;
function startMission(stage: 1 | 2) {
  const level = stage === 2 ? firstContact(base) : dawnOfWormholeTravel();
  const session = createSession({
    level,
    initialSeed: level.baselineSeed,
    seedForReset: (attempt) => {
      const mixed = Math.imul(retryEntropy ^ attempt, 0x45d9f3b);
      const seed = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b);
      return (seed ^ (seed >>> 16)) >>> 0;
    },
  });
  return {stage,session};
}

function Campaign() {
  const [restart, setRestart] = useState(0);
  const [mission,setMission] = useState(() => {
    const requested = new URLSearchParams(location.search).get('mission');
    return startMission(requested === '2' || requested === '3' || requested === 'first-contact' ? 2 : 1);
  });
  function choose(stage: 1 | 2) {
    const url = new URL(location.href);
    url.searchParams.set('mission', stage === 2 ? 'first-contact' : 'dawn-of-wormhole-travel');
    history.replaceState(null, '', url);
    setMission(startMission(stage));
    setRestart((previous) => previous + 1);
  }
  return <App key={`${mission.stage}:${restart}`} session={mission.session} stage={mission.stage}
    onResetCampaign={() => choose(1)} onChooseMission={choose}
    onNextMission={mission.stage === 2 ? undefined : () => choose(2)}/>;
}

createRoot(document.getElementById('root')!).render(<Campaign />);