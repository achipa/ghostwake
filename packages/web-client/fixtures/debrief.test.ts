import { describe, expect, it } from 'vitest';
import type { Disclosure } from '@ghostwake/sim-core/client';
import { missionDebrief } from '../src/debrief';

const attacker = {id:'strike',faction:'ai',assetClass:'Dreadnought'} as const;
const capture = {kind:'capture',id:'capture',attacker,site:'earth',tick:18} as const;
const defense = {kind:'kill',id:'defense',killer:attacker,site:'earth',tick:18,
  victim:{id:'defender',faction:'player',assetClass:'Destroyer'}} as const;

function sighting(id: string, deliveryTick = 12): Disclosure {
  const carrier = {id:'recon',site:'earth',faction:'player',assetClass:'Scanner'} as const;
  return {kind:'delivery',id:`sighting-${id}`,delivery:{tick:deliveryTick,carrier,endpoint:'earth',path:[],
    receiver:{id:'earth-hub',site:'earth',faction:'player',assetClass:'AnsibleHub'},samples:[{
      tick:8,observer:carrier,site:'barnard-b',minimumSignature:3,detected:[{id,faction:'ai',assetClass:'Shipyard'}],
    }],
  }};
}

describe('First Contact debrief', () => {
  it('does not reveal a loss before the capture, even with a delivered yard sighting', () => {
    expect(missionDebrief([sighting('strike-yard')],'plan')).toBeNull();
  });

  it('reports each survey only after it completes', () => {
    expect(missionDebrief([],'plan',1)).toBeNull();
    expect(missionDebrief([],'plan',2)).toBeNull();
    expect(missionDebrief([],'survey-complete',1)?.report).toContain('stabilizing crystals');
    expect(missionDebrief([],'survey-complete',2)).toBeNull();
  });

  it('reveals the tachyon discovery on capture and the alien message on victory', () => {
    expect(missionDebrief([defense],'plan')).toBeNull();
    expect(missionDebrief([defense,capture])?.discovery).toContain('tachyon burst');
    const yard = {...defense,victim:{id:'strike-yard',assetClass:'Shipyard',faction:'ai'}} as const;
    expect(missionDebrief([yard],'strike-stopped')?.report).toContain('shipyard');
    expect(missionDebrief([],'strike-stopped')?.quote).toContain('Surrender Earth');
  });

  it('describes missing defenses without claiming that defenders elsewhere fought at Earth', () => {
    expect(missionDebrief([{...defense,site:'proxima-b'},capture])?.title).toBe('Earth was undefended');
  });

  it('asks players to find the origin if they fought but saw only a decoy or learned too late', () => {
    expect(missionDebrief([sighting('decoy-yard'),defense,capture,sighting('strike-yard',19)])?.title).toBe('Our defense was overwhelmed');
  });

  it('recommends a pre-launch raid when the actual yard sighting was delivered', () => {
    const debrief = missionDebrief([sighting('strike-yard'),defense,capture]);
    expect(debrief?.report).toContain('sighting of the enemy shipyard');
    expect(missionDebrief([defense,capture])?.report).not.toContain('outfight');
    expect(missionDebrief([sighting('strike-yard'),defense,capture])?.next).toContain('before construction finishes');
  });

  it('explains lockout separately from losing Earth', () => {
    expect(missionDebrief([],'lockout')?.title).toBe('No viable timeline remains');
  });
});