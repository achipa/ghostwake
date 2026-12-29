import type { Disclosure, Outcome } from '@ghostwake/sim-core/client';

export const missionBriefs = {
  1: { title: 'Beyond Home', report: 'Home Command has opened a route to Fork. Send the Scanner Mk 1 to survey the system and deliver its chart to the Home Hub. Leave the Destroyer Mk 1 on guard at Home.' },
  2: { title: 'Signals at the frontier', report: 'The Fork report opened two routes: Anvil and Loom. On your first flight, send the Scanner to survey one branch. Keep the Destroyer at Home to defend it.' },
};

export const firstContactRetryBrief = {
  title: missionBriefs[2].title,
  report: 'Home Command still needs a survey of Anvil or Loom. After scanning, return the Scanner to Home to transmit the report.',
};

const surveyReport = { title: 'First light from Fork', report: 'The Home Hub has received our first survey of another star system. The return chart opens routes from Fork to Anvil and Loom. The Fork report will stay on the timeline in the next mission.' };

const resetDiscovery = 'The wormhole team announced one last world-changing discovery. A tachyon burst at the site of our first crossing can reset the universe to the moment that wormhole opened. The alien Dreadnought is about to annihilate Home. Our only chance is to trigger the tachyon beam to start another cycle and stop it from ever entering orbit. What we remember may guide us, but it is not proof of what will happen in the next cycle.';
const ageClue = 'Scans of the Dreadnought show it is newer than our ships! How is that possible?';

const debriefs = {
  undefended: {
    title: 'Home was undefended',
    report: `An alien Dreadnought just entered our home system. We had nothing in position to stop it. ${ageClue}`,
    next: 'On the next cycle, keep the Destroyer at Home and send the Scanner ahead to survey a branch.',
  },
  unknownOrigin: {
    title: 'Our defense was overwhelmed',
    report: `Our Destroyers put up a fight, but they were no match for the alien Dreadnought. ${ageClue}`,
    next: 'Find where it came from. Send Scanner Mk 1 to scan for shipyards and transmit the results before the Dreadnought Mk 1 arrives.',
  },
  lostScanner: {
    title: 'Home fell after the ambush',
    report: `The Scanner was lost before it could report, and the Dreadnought overwhelmed Home. ${ageClue}`,
    next: 'Reset and send the Destroyer with the Scanner. Upload the survey, then rewind to plan a raid if the yard was sighted.',
  },
  knownYard: {
    title: 'Stop the launch',
    report: `Home fell, but we have a sighting of the enemy shipyard. ${ageClue}`,
    next: 'On the next cycle, verify the yard’s location, then raid it with a Destroyer before construction finishes.',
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

export function missionDebrief(facts: readonly Disclosure[], settledOutcome?: Outcome['kind'], stage: 1 | 2 = 2): MissionReport | null {
  if (stage === 1) return settledOutcome === 'survey-complete' ? surveyReport : null;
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
    fact.victim.faction === 'player' && fact.victim.assetClass === 'Destroyer');
  const sightedYard = facts.some((fact) => fact.kind === 'delivery' && fact.delivery.tick <= capture.tick &&
    fact.delivery.samples.some((sample) => sample.detected.some((asset) =>
      asset.faction !== 'player' && asset.assetClass === 'Shipyard' && asset.id === 'strike-yard')));
  const lostScanner = facts.some((fact) => fact.kind === 'kill' && fact.victim.id === 'recon' && fact.tick < capture.tick);
  const debrief = sightedYard ? debriefs.knownYard : lostScanner ? debriefs.lostScanner : fought ? debriefs.unknownOrigin : debriefs.undefended;
  return { ...debrief, discovery:resetDiscovery };
}