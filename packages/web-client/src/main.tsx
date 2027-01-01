import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { createHiddenStrike, createSession, dawnOfWormholeTravel, firstContact, weAreNotAlone, welcomeToTheNeighborhood } from '@ghostwake/sim-core';
import type { ReplayFixtures, ScenarioFixture } from '@ghostwake/sim-core';
import scenario from '../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../fixtures/hidden-strike/replays.json';
import { App } from './App';

const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);
const retryEntropy = crypto.getRandomValues(new Uint32Array(1))[0]!;
function startMission(stage: 1 | 2 | 3 | 4) {
  const level = stage === 1 ? dawnOfWormholeTravel()
    : stage === 2 ? weAreNotAlone()
      : stage === 3 ? welcomeToTheNeighborhood() : firstContact(base);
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
    return startMission(requested === 'we-are-not-alone' ? 2
      : requested === 'welcome-to-the-neighborhood' || requested === '3' ? 3
        : requested === 'first-contact' || requested === '4' ? 4
          : requested === '2' ? 2 : 1);
  });
  function choose(stage: 1 | 2 | 3 | 4) {
    const url = new URL(location.href);
    url.searchParams.set('mission', {
      1: 'dawn-of-wormhole-travel', 2: 'we-are-not-alone',
      3: 'welcome-to-the-neighborhood', 4: 'first-contact',
    }[stage]);
    history.replaceState(null, '', url);
    setMission(startMission(stage));
    setRestart((previous) => previous + 1);
  }
  return <App key={`${mission.stage}:${restart}`} session={mission.session} stage={mission.stage}
    onResetCampaign={() => choose(1)} onChooseMission={choose}
    onNextMission={mission.stage === 4 ? undefined : () => choose((mission.stage + 1) as 2 | 3 | 4)}/>;
}

createRoot(document.getElementById('root')!).render(<Campaign />);