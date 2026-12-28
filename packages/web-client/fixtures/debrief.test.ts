import { describe, expect, it } from 'vitest';
import type { Disclosure } from '@ghostwake/sim-core/client';
import { missionDebrief } from '../src/debrief';

const attacker = {id:'strike',faction:'ai',assetClass:'Dreadnought'} as const;
const capture = {kind:'capture',id:'capture',attacker,site:'Home',tick:18} as const;
const defense = {kind:'kill',id:'defense',killer:attacker,site:'Home',tick:18,
  victim:{id:'defender',faction:'player',assetClass:'Interceptor'}} as const;

function sighting(id: string, deliveryTick = 12): Disclosure {
  const carrier = {id:'recon',site:'Home',faction:'player',assetClass:'Scanner'} as const;
  return {kind:'delivery',id:`sighting-${id}`,delivery:{tick:deliveryTick,carrier,endpoint:'Home',path:[],
    receiver:{id:'home-hub',site:'Home',faction:'player',assetClass:'AnsibleHub'},samples:[{
      tick:8,observer:carrier,site:'Anvil',minimumSignature:3,detected:[{id,faction:'ai',assetClass:'Shipyard'}],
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
    expect(missionDebrief([],'survey-complete',1)?.report).toContain('first survey');
    expect(missionDebrief([],'survey-complete',2)?.title).toBe('Ghostwakes');
  });

  it('reveals the tachyon discovery on capture and the alien message on victory', () => {
    expect(missionDebrief([defense],'plan')).toBeNull();
    expect(missionDebrief([defense,capture])?.discovery).toContain('tachyon burst');
    const yard = {...defense,victim:{id:'strike-yard',assetClass:'Shipyard',faction:'ai'}} as const;
    expect(missionDebrief([yard],'strike-stopped')?.report).toContain('shipyard');
    expect(missionDebrief([],'strike-stopped')?.quote).toContain('Surrender Home');
  });

  it('describes missing defenses without claiming that defenders elsewhere fought at Home', () => {
    expect(missionDebrief([sighting('strike-yard'),{...defense,site:'Fork'},capture])?.title).toBe('Home was undefended');
  });

  it('asks players to find the origin if they fought but saw only a decoy or learned too late', () => {
    expect(missionDebrief([sighting('decoy-yard'),defense,capture,sighting('strike-yard',19)])?.title).toBe('Our defense was overwhelmed');
  });

  it('recommends a pre-launch raid when the actual yard sighting was delivered', () => {
    const debrief = missionDebrief([sighting('strike-yard'),defense,capture]);
    expect(debrief?.report).toMatch(/newer than our ships! How is that possible\?.*shipyard/);
    expect(missionDebrief([defense,capture])?.report).not.toContain('outfight');
    expect(missionDebrief([sighting('strike-yard'),defense,capture])?.next).toContain('before construction finishes');
  });

  it('explains lockout separately from losing Home', () => {
    expect(missionDebrief([],'lockout')?.title).toBe('No viable timeline remains');
  });
});