import type { Disclosure, Outcome } from '@ghostwake/sim-core/client';

export const missionBriefs = {
  1: { title: 'Stabilize the wormhole', report: "Our first experimental wormhole does not seem to seal safely. It will go critical at t5. Our long range scans indicate three nearby exoplanets might contain crystals that could close the wormhole." },
  2: { title: 'Signals at the frontier', report: 'Two routes lead out from Proxima b: Barnard b and Ross 128 b. Send the Scanner to survey one branch. Keep the Destroyer at Earth to defend it.' },
};

export const firstContactRetryBrief = {
  title: missionBriefs[2].title,
  report: 'Earth Command still needs a survey of Barnard b or Ross 128 b. After scanning, return the Scanner to Earth to transmit the report.',
};

const surveyReport = {
  title: 'Wormhole stabilized',
  report: 'Scanner-1 locked the polarity report, and Scout-1 brought the stabilizing crystals back to Earth in time.',
  completionReport: 'Congratulations! The unstable wormhole has been closed, and now we know enough to safely travel across the wormholes.',
};

const resetDiscovery = 'The wormhole team announced one last world-changing discovery. A tachyon burst at the site of our first crossing can reset the universe to the moment that wormhole opened. The alien Dreadnought is about to annihilate Earth. Our only chance is to trigger the tachyon beam to start another cycle and stop it from ever entering orbit. What we remember may guide us, but it is not proof of what will happen in the next cycle.';
const ageClue = 'Scans of the Dreadnought show it is newer than our ships! How is that possible?';

const debriefs = {
  undefended: {
    title: 'Earth was undefended',
    report: `An alien Dreadnought just entered the Earth system. We had nothing in position to stop it. ${ageClue}`,
    next: 'On the next cycle, keep the Destroyer at Earth and send the Scanner ahead to survey a branch.',
  },
  unknownOrigin: {
    title: 'Our defense was overwhelmed',
    report: `Our Destroyers put up a fight, but they were no match for the alien Dreadnought. ${ageClue}`,
    next: 'Find where it came from. Send Scanner Mk 1 to scan for shipyards and transmit the results before the Dreadnought Mk 1 arrives.',
  },
  lostScanner: {
    title: 'Earth fell after the ambush',
    report: `The Scanner was lost before it could report, and the Dreadnought overwhelmed Earth. ${ageClue}`,
    next: 'Reset and send the Destroyer with the Scanner. Upload the survey, then rewind to plan a raid if the yard was sighted.',
  },
  knownYard: {
    title: 'Stop the launch',
    report: `Earth fell, but we have a sighting of the enemy shipyard. ${ageClue}`,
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
  completionReport?: string;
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
      quote: 'Greetings. We see you have discovered Ghostwakes and learned to loop time. Congratulations, and enjoy your temporary victory. The pun is intended. You can see the tachyon emissions for yourselves. You are not the only ones who can play this game. Spare yourselves the pain of repeated failures. Surrender Earth.',
    };
  }
  const capture = facts.find((fact): fact is Extract<Disclosure, { kind: 'capture' }> =>
    fact.kind === 'capture' && fact.site === 'earth');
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