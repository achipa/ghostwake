import { describe, expect, it } from 'vitest';
import type { Asset, AssetStats, EpochInput, Signature } from '../index.js';
import { HULL_BASELINES, labResearchTicks, makeShipBlueprint, markMaterialSurcharge, validateLineage, yardBuildTicks } from '../rules.js';
import { resolveEpoch } from './index.js';

const legacyStats = (signature: Signature = 1): AssetStats => ({ signature, attack:0, armor:0, defense:1 });
const classes = {
  Scout:legacyStats(1), Scanner:legacyStats(2), Interceptor:legacyStats(2), Dreadnought:legacyStats(4),
  Shipyard:legacyStats(3), AnsibleHub:legacyStats(3), Habitat:legacyStats(3),
} as EpochInput['setup']['classes'];
const board = (assets: Asset[], overrides: Partial<EpochInput['setup']> = {}): EpochInput => ({
  setup: {
    setupTick:0, lastTick:5, edges:[['A','B'],['B','C'],['C','D']],
    classes, jobs:{},
    resources:{ player:{initialMaterials:0,incomeByTick:{},workforcePerTick:0},
      ai:{initialMaterials:0,incomeByTick:{},workforcePerTick:0} },
    initialAssets:assets, hubRangeHops:0, scanMinimumByDwell:{standard:[4,3,2,1],Scanner:[3,2,1]},
    ...overrides,
  },
  orders:{player:[],ai:[]},
});
const ship = (id: string, assetClass: Asset['assetClass'], site = 'A'): Asset =>
  ({id,assetClass,site,faction:'player'});

describe('authoritative ship and building rules', () => {
  it('publishes the complete Mk1 2x4 roster with deterministic build, crew and movement stats', () => {
    expect(Object.keys(HULL_BASELINES)).toEqual([
      'INTERCEPTOR','SCOUT','DESTROYER','SCANNER','CRUISER','TENDER','DREADNOUGHT','CARRIER',
    ]);
    expect(HULL_BASELINES.INTERCEPTOR).toMatchObject({
      size:1,buildTicks:1,rawMaterials:2,people:1,spaceAttack:2,hp:2,cooldown:0,initiative:4,fuelRange:3,
    });
    expect(HULL_BASELINES.DREADNOUGHT).toMatchObject({
      size:4,buildTicks:4,rawMaterials:15,people:4,spaceAttack:18,planetaryAttack:10,hp:28,armor:4,cooldown:2,
    });
    expect(markMaterialSurcharge(1,3)).toBe(2);
    expect(markMaterialSurcharge(4,3)).toBe(4);
    expect(yardBuildTicks(4,'IN_SPACE')).toBe(4);
    expect(yardBuildTicks(4,'ON_WORLD')).toBe(5);
    expect(labResearchTicks(4,'ON_WORLD')).toBe(4);
    expect(labResearchTicks(4,'IN_SPACE')).toBe(3);
  });

  it('applies factor effects and rejects consecutive, capped or unqualified lineages', () => {
    const blueprint = makeShipBlueprint('SCOUT',['SPEED','SPACE_ATTACK']);
    expect(blueprint).toMatchObject({mark:3,stats:{
      cooldown:-1,initiative:5,spaceAttack:1,fuelRange:4,peopleCost:1,rawMatCost:3,
    }});
    expect(validateLineage(['SPACE_ATTACK','SPACE_ATTACK'],1)).toBe(false);
    expect(validateLineage(['SPEED','SPACE_ATTACK','SPEED'],1)).toBe(false);
    expect(validateLineage(['SENSORS','ARMOR','SENSORS'],1)).toBe(false);
    expect(validateLineage(['PLANETARY_ATTACK','SENSORS','DECOHERENCE_ANCHOR'],4)).toBe(true);
    expect(validateLineage(['PLANETARY_ATTACK','SENSORS','DECOHERENCE_ANCHOR'],3)).toBe(false);
  });
});

describe('ruleset movement and scanning', () => {
  it('waits the hull cooldown and permits double-hop only after Speed unlocks overdrive', () => {
    const input = board([ship('heavy','CRUISER')],{lastTick:4});
    const result = resolveEpoch({...input,orders:{player:[
      {kind:'Move',tick:1,unitId:'heavy',site:'B'},
      {kind:'Move',tick:2,unitId:'heavy',site:'C'},
      {kind:'Move',tick:3,unitId:'heavy',site:'C'},
    ],ai:[]}});
    expect(result.orderIssues.map(({tick}) => tick)).toEqual([2]);
    expect(result.events.filter(event => event.kind === 'move').map(event => [event.tick,event.to]))
      .toEqual([[1,'B'],[3,'C']]);

    const overdrive = makeShipBlueprint('SCOUT',['SPEED']);
    const doubleHop = resolveEpoch({...board([{...ship('fast','SCOUT'),developmentFactors:['SPEED']}]),orders:{player:[
      {kind:'Move',tick:1,unitId:'fast',site:'C',route:['B','C']},
    ],ai:[]}});
    expect(overdrive.stats.cooldown).toBe(-1);
    expect(doubleHop.orderIssues).toEqual([]);
    expect(doubleHop.snapshots[1]?.assets[0]?.site).toBe('C');
  });

  it('does not spend a move dwell tick and only reports a buffered sighting at the required dwell', () => {
    const observer = ship('observer','SCANNER','A');
    const contact: Asset = {...ship('contact','SCOUT','A'),faction:'ai'};
    const input = board([observer,contact],{lastTick:4});
    const result = resolveEpoch(input);
    expect(result.events.filter(event => event.kind === 'sample' && event.observer.id === 'observer'))
      .toHaveLength(4);
    expect(result.events.filter(event => event.kind === 'sample'
      && event.detected.some(asset => asset.id === 'contact')).map(event => event.tick)).toEqual([3,4]);
  });

  it('enforces operational range from explicit and mobile refuel nodes', () => {
    const range = board([ship('scout','SCOUT')],{
      lastTick:6,edges:[['A','B'],['B','C'],['C','D'],['D','E'],['E','F']],refuelNodes:{player:['A']},
    });
    const result = resolveEpoch({...range,orders:{player:[
      {kind:'Move',tick:1,unitId:'scout',site:'B'},
      {kind:'Move',tick:2,unitId:'scout',site:'C'},
      {kind:'Move',tick:3,unitId:'scout',site:'D'},
      {kind:'Move',tick:4,unitId:'scout',site:'E'},
      {kind:'Move',tick:5,unitId:'scout',site:'F'},
    ],ai:[]}});
    expect(result.orderIssues).toMatchObject([{tick:5,code:'invalid-move'}]);
    expect(result.snapshots.at(-1)?.assets[0]?.site).toBe('E');
  });

  it('uses On-World as one extra passive-scan dwell without exposing the target earlier', () => {
    const observer = ship('observer','SCOUT','A');
    const target: Asset = {...ship('target','SCOUT','A'),faction:'ai',domain:'ON_WORLD'};
    const result = resolveEpoch(board([observer,target],{lastTick:5}));
    expect(result.events.filter(event => event.kind === 'sample'
      && event.detected.some(asset => asset.id === 'target')).map(event => event.tick)).toEqual([5]);
  });

  it('consumes permanent crew from People without changing legacy workforce-only scenarios', () => {
    const job = { materials:0, workforce:0, duration:1, yard:'yard', startTicks:[1,2] };
    const input = board([ship('yard','SHIPYARD')],{
      lastTick:2,jobs:{SCOUT:job},
      resources:{
        player:{initialMaterials:0,incomeByTick:{},workforcePerTick:0,initialPeople:1},
        ai:{initialMaterials:0,incomeByTick:{},workforcePerTick:0,initialPeople:0},
      },
    });
    const result = resolveEpoch({...input,orders:{player:[
      {kind:'Build',tick:1,assetClass:'SCOUT',outputId:'first',source:{kind:'yard',yardId:'yard'}},
      {kind:'Build',tick:2,assetClass:'SCOUT',outputId:'second',source:{kind:'yard',yardId:'yard'}},
    ],ai:[]}});
    expect(result.orderIssues).toMatchObject([{tick:2,code:'people'}]);
    expect(result.snapshots.map(snapshot => snapshot.economy.player.people)).toEqual([1,0,0]);
  });

  it('never deals zero damage from a detected armed volley', () => {
    const attacker = ship('attacker','INTERCEPTOR');
    const target: Asset = {...ship('target','INTERCEPTOR'),faction:'ai'};
    const input = board([attacker,target],{lastTick:1});
    const result = resolveEpoch({...input,orders:{player:[
      {kind:'Scan',tick:1,unitId:'attacker'},
      {kind:'Stance',tick:1,unitId:'attacker',stance:'Engage'},
    ],ai:[]},setup:{
      ...input.setup,
      scanMinimumByDwell:{standard:[1],Scanner:[1]},
      classes:{...classes,
        INTERCEPTOR:{signature:1,attack:1,armor:2,defense:1},
      },
    }});
    expect(result.events.find(event => event.kind === 'combat')).toMatchObject({
      pools:[{faction:'player',damage:1},{faction:'ai'}],
    });
  });

  it('allows a stationary Carrier as a one-hop receiver', () => {
    const input = board([ship('scout','SCOUT'),ship('carrier','CARRIER','B')],{lastTick:3});
    const result = resolveEpoch({...input,orders:{player:[
      {kind:'Transmit',tick:2,unitId:'scout',receiverId:'carrier'},
    ],ai:[]}});
    expect(result.orderIssues).toEqual([]);
    expect(result.events.filter(event => event.kind === 'delivery')).toMatchObject([
      {tick:2,receiver:{id:'carrier',assetClass:'CARRIER',site:'B'}},
    ]);

    const moving = resolveEpoch({...input,orders:{player:[
      {kind:'Transmit',tick:2,unitId:'scout',receiverId:'carrier'},
      {kind:'Move',tick:2,unitId:'carrier',site:'A'},
    ],ai:[]}});
    expect(moving.orderIssues).toMatchObject([{tick:2,code:'invalid-receiver'}]);
  });
});
