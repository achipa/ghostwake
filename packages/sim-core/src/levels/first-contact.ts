import type { HiddenStrikeLevel, VariantPlan } from '../contracts.js';

export function firstContact(base: HiddenStrikeLevel): HiddenStrikeLevel {
  const { findAlternative: _authoredSearch, ...level } = base;
  const dreadnought = base.publicRules.classes.Dreadnought;
  if (!dreadnought) throw new Error('First Contact requires Dreadnought combat stats');
  const classes = { ...base.publicRules.classes,
    Dreadnought: { ...dreadnought, attack: 9 },
  };
  const tutorialVariant = (variant: VariantPlan): VariantPlan => {
    const strikeJob = variant.setup.jobs.Dreadnought;
    if (!strikeJob) throw new Error('First Contact requires a Dreadnought launch job');
    return {
      ...variant,
      setup: {
        ...variant.setup, classes, jobs: { Dreadnought: strikeJob },
        initialAssets: variant.setup.initialAssets
          .filter((asset) => asset.faction !== 'player' || asset.assetClass !== 'Shipyard')
          .map((asset) => asset.id === 'recon' ? { ...asset, name: 'ESS Arctowski' }
            : asset.id === 'earth-destroyer' ? { ...asset, name: 'ESS Formidable' } : asset),
      },
    };
  };
  // Authored templates cannot establish lockout for freeform flight plans.
  return {
    ...level,
    missionId: 'first-contact',
    publicRules: {
      ...base.publicRules, classes, jobs: {},
      buildOutputIds: { Interceptor: [], Destroyer: [], Scanner: [], AnsibleHub: [], Habitat: [] },
      explorationEarth: 'earth', chartedSites: { 'proxima-b': 0 }, reportEarthArrival: true,
    },
    getVariant(id) {
      const variant = base.getVariant(id);
      return variant && tutorialVariant(variant);
    },
    selectVariant(input) {
      const variant = base.selectVariant(input);
      return variant && tutorialVariant(variant);
    },
    pruneVariants(ids, draft, ledger, replay, check) {
      return base.pruneVariants(ids, draft, ledger, (variant, orders) => replay(tutorialVariant(variant), orders), check);
    },
  };
}
