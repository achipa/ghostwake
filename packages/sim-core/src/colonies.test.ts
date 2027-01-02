import { describe, expect, it } from 'vitest';
import type { Asset } from './model.js';
import { advanceColonyTick, colonyBuildingStats, damageColonyBuilding, type ColonyOrder, type ColonyState } from './colonies.js';
import { hullStats, makeShipBlueprint } from './rules.js';

const orderAt = { systemId: 'alpha', faction: 'player' } as const;
const found = { ...orderAt, tenderId: 'tender', kind: 'FOUND_COLONY_WORLD' } as const;
const occupant = (asset: Asset) => ({ asset, stats: hullStats(asset.assetClass)! });
const tender = occupant({ id: 'tender', faction: 'player', site: 'alpha', assetClass: 'TENDER' });
const deploy = [tender];
const empty: ColonyState = { systems: [{ id: 'alpha', colony: null }], blueprints: {} };
const extractor = { ...orderAt, kind: 'BUILD_STRUCTURE', buildingType: 'EXTRACTOR' } as const;
const advance = (state: ColonyState, orders: readonly ColonyOrder[] = [], occupants = deploy) =>
  advanceColonyTick(state, orders, occupants, { 1: 2, 2: 4, 3: 6, 4: 8 });
const colonyOf = (state: ColonyState) => state.systems[0]!.colony!;

describe('shared colony tick rules', () => {
  it('consumes one in-system Tender, blocks armed hostiles, and lets only orbital colonies use space-only sites', () => {
    const scout = occupant({ id: 'scout', faction: 'ai', site: 'alpha', assetClass: 'SCOUT' });
    const scanner = occupant({ ...scout.asset, assetClass: 'SCANNER' });
    expect(advance(empty, [found], [tender, scanner]).issues[0]?.reason).toBe('System is enemy-contested');
    const founded = advance(empty, [found, found], [tender, scout]);
    expect(founded.issues).toHaveLength(1);
    expect(founded.consumedTenders).toEqual(['tender']);
    expect(colonyOf(founded.state)).toMatchObject({ materials: 0, workforce: 3, domain: 'ON_WORLD', buildings: { HABITAT: { mk: 1, hp: 15 } } });
    expect(advance(founded.state, [found]).issues[0]?.reason).toBe('Invalid founding site');
    const spaceOnly = { ...empty, systems: [{ id: 'alpha', colony: null, spaceOnly: true }] };
    expect(advance(spaceOnly, [found]).issues[0]?.reason).toBe('Invalid founding site');
    expect(colonyOf(advance(spaceOnly, [{ ...found, kind: 'FOUND_COLONY_SPACE' }]).state).domain).toBe('IN_SPACE');
    expect(empty.systems[0]!.colony).toBeNull();
  });

  it('builds the free-material Extractor in one tick, spends locally before income, and upgrades buildings in parallel', () => {
    const founded = advance(empty, [found]).state;
    const construction = advance(founded, [extractor, { ...extractor, buildingType: 'LAB' }]);
    expect(construction.issues[0]?.reason).toBe('Producer missing or busy');
    expect(colonyOf(construction.state)).toMatchObject({ materials: 0, workforce: 3, buildings: { EXTRACTOR: { mk: 1 } } });

    const habitatUpgrade = { ...orderAt, kind: 'UPGRADE_STRUCTURE', buildingType: 'HABITAT' } as const;
    const extractorUpgrade = { ...habitatUpgrade, buildingType: 'EXTRACTOR' } as const;
    const mining = advance(construction.state, [habitatUpgrade]);
    expect(mining.issues[0]?.reason).toBe('Insufficient local resources');
    expect(colonyOf(mining.state).materials).toBe(4);
    const overcommitted = advance(mining.state, [habitatUpgrade, extractorUpgrade]);
    expect(overcommitted.issues[0]?.reason).toBe('Insufficient local resources');

    const stocked = advance(mining.state).state;
    const started = advance(stocked, [habitatUpgrade, extractorUpgrade]);
    expect(started.issues).toEqual([]);
    expect(colonyOf(started.state)).toMatchObject({
      materials: 0, workforce: 2, buildings: {
        HABITAT: { mk: 1, activeTask: { ticksRemaining: 2 } },
        EXTRACTOR: { mk: 1, activeTask: { ticksRemaining: 2 } },
      },
    });
    const finished = advance(advance(started.state).state).state;
    expect(colonyOf(finished)).toMatchObject({
      materials: 0, workforce: 2, buildings: {
        HABITAT: { mk: 2, activeTask: null }, EXTRACTOR: { mk: 2, activeTask: null },
      },
    });
    expect(colonyOf(advance(finished).state)).toMatchObject({ materials: 6, workforce: 4 });
  });

  it('keeps surviving buildings operating and restores a Habitat without changing the original colony domain', () => {
    const built = advance(advance(empty, [found]).state, [extractor]).state;
    const system = damageColonyBuilding(built.systems[0]!, 'HABITAT', 15);
    const survivor = advance({ ...built, systems: [system] }, [{ ...extractor, buildingType: 'LAB' }]);
    expect(survivor.issues[0]?.reason).toBe('Producer missing or busy');
    expect(colonyOf(survivor.state)).toMatchObject({ materials: 4, workforce: 3, buildings: { EXTRACTOR: { mk: 1 } } });
    expect(colonyOf(survivor.state).buildings.HABITAT).toBeUndefined();
    const restored = advance(survivor.state, [{ ...found, kind: 'RESTORE_HABITAT' }]);
    expect(restored.consumedTenders).toEqual(['tender']);
    expect(colonyOf(restored.state)).toMatchObject({
      domain: 'ON_WORLD', materials: 8, workforce: 6, buildings: { HABITAT: { mk: 1 }, EXTRACTOR: { mk: 1 } },
    });
    expect(colonyOf(advance(restored.state).state).workforce).toBe(6);
    const lost = damageColonyBuilding(system, 'EXTRACTOR', 15);
    expect(lost.colony).toBeNull();
    expect(colonyOf(advance({ ...built, systems: [lost] }, [{ ...found, kind: 'FOUND_COLONY_SPACE' }]).state).domain).toBe('IN_SPACE');
  });

  it('enforces the domain-specific Lab and Shipyard caps and only shares completed blueprints', () => {
    const cruiser = makeShipBlueprint('CRUISER', []);
    const dreadnought = makeShipBlueprint('DREADNOUGHT', []);
    const initial = advance(empty, [found]).state;
    const colony = colonyOf(initial);
    const laboratory = { type: 'LAB', mk: 2, hp: 14, maxHp: 14, activeTask: null } as const;
    const yard = { type: 'SHIPYARD', mk: 3, hp: 27, maxHp: 27, activeTask: null } as const;
    const state: ColonyState = {
      blueprints: { player: [cruiser, dreadnought] },
      systems: [
        { id: 'alpha', colony: { ...colony, materials: 20, workforce: 6, buildings: { LAB: laboratory, SHIPYARD: yard } } },
        { id: 'beta', colony: { ...colony, systemId: 'beta', materials: 30, workforce: 4, buildings: { SHIPYARD: yard } } },
      ],
    };
    const research = { ...orderAt, kind: 'RESEARCH', blueprintId: cruiser.id, factor: 'ARMOR' } as const;
    const build = { ...orderAt, systemId: 'beta', kind: 'BUILD_SHIP', blueprintId: 'CRUISER-mk2' } as const;
    const forbidden = advance(state, [research, { ...build, blueprintId: dreadnought.id },
      { ...orderAt, systemId: 'beta', kind: 'UPGRADE_STRUCTURE', buildingType: 'SHIPYARD' }]);
    expect(forbidden.issues).toHaveLength(3);

    const orbital = { ...state, systems: [{ ...state.systems[0]!, colony: { ...colonyOf(state), domain: 'IN_SPACE' as const } }, state.systems[1]!] };
    const started = advance(orbital, [research, build]);
    expect(started.issues).toHaveLength(1);
    expect(colonyOf(started.state)).toMatchObject({ materials: 14, workforce: 3 });
    const completed = advance(started.state, [build]);
    expect(completed.issues).toHaveLength(1);
    expect(colonyOf(completed.state).workforce).toBe(6);
    const beta = completed.state.systems[1]!;
    const broke = { ...completed.state, systems: [completed.state.systems[0]!, { ...beta, colony: { ...beta.colony!, materials: 0 } }] };
    expect(advance(broke, [build]).issues[0]?.reason).toBe('Insufficient local resources');
    let shipbuilding = advance(completed.state, [build]);
    expect(shipbuilding.issues).toEqual([]);
    expect(shipbuilding.state.systems[1]!.colony).toMatchObject({ materials: 19, workforce: 1 });
    for (let i = 0; i < 3; i++) shipbuilding = advance(shipbuilding.state);
    expect(shipbuilding.builtShips).toMatchObject([{ systemId: 'beta', blueprint: { id: 'CRUISER-mk2' } }]);

    const researchLost = damageColonyBuilding(started.state.systems[0]!, 'LAB', 14);
    const afterLoss = advance({ ...started.state, systems: [researchLost, started.state.systems[1]!] }).state;
    expect(colonyOf(afterLoss).workforce).toBe(3);
    expect(afterLoss.blueprints.player).toEqual([cruiser, dreadnought]);
  });

  it('applies On-World Bastion durability without granting Ansible reception range', () => {
    expect(colonyBuildingStats('BASTION', 'ON_WORLD', 4)).toMatchObject({ attack: 26, defense: 84, armor: 6, scanDwellPenalty: 1 });
    expect(colonyBuildingStats('ANSIBLE_HUB', 'ON_WORLD', 1)).toMatchObject({ receptionRadius: 0, signature: 2 });
  });
});
