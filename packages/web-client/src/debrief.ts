import type { Disclosure, Outcome } from '@ghostwake/sim-core/client';

export const missionBriefs = {
  1: { title: 'Beyond Home', report: 'We have opened a stable quantum wormhole large enough for a ship. For the first time in our history, another star is within reach. Home Command commissioned a Scanner Mk 1 and refitted an Interceptor Mk 1 for the crossing. The Interceptor Mk 1 will guard Home while the Scanner Mk 1 surveys Fork and brings its findings back to the Home Hub. Good luck, crew. Tell us what you find.' },
  2: { title: 'The Second Signal', report: 'The Fork report is on record. Its charts show a route to Glass. Home Command has cleared the Scanner Mk 1 to follow it and bring back an initial survey. Our scientists will study the strange readings around the wormhole drives during the crossing.' },
  3: { title: 'Signals at the frontier', report: 'Home Command is concerned that the Ghostwakes could be stealth ships, or something our sensors cannot detect at all. Run a detailed survey of Fork and send your findings through the Home Hub. Keep Home under our control. Any revised flight plan must still account for reports already on record.' },
};

const surveyReports = {
  1: { title: 'First light from Fork', report: 'The Home Hub has received our first survey of another star system. The crew returned with charts showing routes from Fork to Glass and Reed. The survey records what the instruments could detect at the time, not what might be there on another crossing. Home Command is preparing a second crossing.' },
  2: { title: 'Ghostwakes', report: 'The Glass survey is on record. Our scientists confirmed a temporal side effect of the wormhole drive: some wake traces at Fork have no matching crossing in the flight logs. Nobody can explain them. The crew calls them Ghostwakes. Whatever the next flight plan changes, it must still account for the survey we sent home.' },
};

const resetDiscovery = 'The wormhole team announced one last world-changing discovery. A tachyon burst at the site of our first crossing can reset the universe to the moment that wormhole opened. The alien Dreadnought is about to annihilate Home. Our only chance is to trigger the tachyon beam to start another cycle and stop it from ever entering orbit. What we remember may guide us, but it is not proof of what will happen in the next cycle.';
const ageClue = 'Scans of the Dreadnought show it is newer than our ships! How is that possible?';

const debriefs = {
  undefended: {
    title: 'Home was undefended',
    report: `An alien Dreadnought just entered our home system. We had nothing in position to stop it. ${ageClue}`,
    next: 'On the next cycle, keep Interceptors at Home and look for the launch yard before the Dreadnought arrives.',
  },
  unknownOrigin: {
    title: 'Our defense was overwhelmed',
    report: `Our Interceptor Mk 1 ships put up a fight, but they were no match for the alien Dreadnought Mk 1. ${ageClue}`,
    next: 'Find where it came from. Send Scanner Mk 1 to scan for shipyards and transmit the results before the Dreadnought Mk 1 arrives.',
  },
  knownYard: {
    title: 'Stop the launch',
    report: `Our Interceptor Mk 1 ships still couldn’t stop the Dreadnought Mk 1. ${ageClue} But we have a sighting of its shipyard. We can stop it from ever coming into existence.`,
    next: 'On the next cycle, verify the yard’s location, then raid it with an Interceptor Mk 1 before construction finishes.',
  },
  lockout: {
    title: 'No viable timeline remains',
    report: 'The events we’ve locked into history leave us no viable way to complete the mission in this cycle.',
    next: 'Reset the timeline and change the plan before committing the same observations. Last-cycle sightings are leads, not guarantees.',
  },
};

interface MissionReport {
  title: string;
  report: string;
  discovery?: string;
  quote?: string;
  next?: string;
}

export function missionDebrief(facts: readonly Disclosure[], settledOutcome?: Outcome['kind'], stage: 1 | 2 | 3 = 3): MissionReport | null {
  if (stage !== 3) return settledOutcome === 'survey-complete' ? surveyReports[stage] : null;
  if (settledOutcome === 'strike-stopped') {
    const yardDestroyed = facts.some((fact) => fact.kind === 'kill' && fact.victim.id === 'strike-yard');
    return {
      title: 'Incoming transmission',
      report: yardDestroyed ? 'A transmission came through as the enemy shipyard broke apart.' : 'A transmission came through as the Dreadnought fell silent.',
      quote: 'Greetings. We see you have discovered Ghostwakes and learned to loop time. Congratulations, and enjoy your temporary victory. The pun is intended. You can see the tachyon emissions for yourselves. You are not the only ones who can play this game. Spare yourselves the pain of repeated failures. Surrender Home.',
    };
  }
  const capture = facts.find((fact): fact is Extract<Disclosure, { kind: 'capture' }> =>
    fact.kind === 'capture' && fact.site === 'Home');
  if (!capture) return settledOutcome === 'lockout' ? debriefs.lockout : null;
  const fought = facts.some((fact) => fact.kind === 'kill' && fact.site === capture.site &&
    fact.tick <= capture.tick && fact.killer.id === capture.attacker.id &&
    fact.victim.faction === 'player' && fact.victim.assetClass === 'Interceptor');
  const sightedYard = facts.some((fact) => fact.kind === 'delivery' && fact.delivery.tick <= capture.tick &&
    fact.delivery.samples.some((sample) => sample.detected.some((asset) =>
      asset.faction !== 'player' && asset.assetClass === 'Shipyard' && asset.id === 'strike-yard')));
  const debrief = !fought ? debriefs.undefended : sightedYard ? debriefs.knownYard : debriefs.unknownOrigin;
  return { ...debrief, discovery:resetDiscovery };
}