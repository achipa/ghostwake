import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { createHiddenStrike, createSession, firstContact, tutorialLevel } from '@ghostwake/sim-core';
import type { ReplayFixtures, ScenarioFixture, SessionPort } from '@ghostwake/sim-core';
import scenario from '../../../fixtures/hidden-strike/scenario.json';
import replays from '../../../fixtures/hidden-strike/replays.json';
import { App } from './App';

const base = createHiddenStrike(scenario as unknown as ScenarioFixture, replays as unknown as ReplayFixtures);
const retryEntropy = crypto.getRandomValues(new Uint32Array(1))[0]!;
function startMission(stage: 1 | 2 | 3, continueFrom?: SessionPort) {
  const level = stage === 3 ? firstContact(base,true,!!continueFrom) : tutorialLevel(base,stage,!continueFrom);
  const session = createSession({
    level,
    continueFrom,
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
    return startMission(requested === '3' ? 3 : requested === '2' ? 2 : 1);
  });
  return <App key={`${mission.stage}:${restart}`} session={mission.session} stage={mission.stage}
    onResetCampaign={() => {
      const url = new URL(location.href);
      url.searchParams.delete('mission');
      history.replaceState(null,'',url);
      setMission(startMission(1));
      setRestart((previous) => previous + 1);
    }}
    onNextMission={mission.stage === 3 ? undefined : () => setMission(startMission(mission.stage === 1 ? 2 : 3,mission.session))}/>;
}

createRoot(document.getElementById('root')!).render(<Campaign />);