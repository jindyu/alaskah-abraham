import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import sfxManifest from '../src/data/sfxManifest.json';
import { STAGING, STAGING_FX_SFX, STAGING_PROP_SFX, createStagingSteps, type StagingChapter } from '../src/systems/scenes/staging/chapterStaging';

/**
 * 장 도입 연출의 호흡: 연출 한 번이 장의 도입이다 (대본 전체를 이어 붙이지 않는다 — chapterPlayback.test.ts).
 * 그러니 연출은 짧고(박자 ≤ 7), 같은 소리만 되풀이하지 않으며, 효과음 키는 실제 목록에 있어야 한다.
 */
const SFX = new Set(Object.keys(sfxManifest as Record<string, unknown>));

function silent(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : silent()), apply: () => silent(), set: () => true });
}

/** 단계를 끝까지 돌리며 낸 효과음을 모은다 (무대 없이: stageManager 가 없으면 등장인물은 무대에 붙지 않는다) */
function sfxOf(s: StagingChapter, picks: Record<string, string> = {}): string[] {
  const played: string[] = [];
  const c: any = {
    renderer: silent(), hud: {}, particles: silent(), stageManager: undefined,
    audio: { playSfx: (k: string) => played.push(k), playBgm: () => undefined, playAmbience: () => undefined },
    player: { root: new THREE.Object3D(), face: () => undefined },
    setCameraFocus: () => undefined,
  };
  for (const st of createStagingSteps(c, s, (id) => picks[id]) as Array<Record<string, any>>) {
    if (typeof st.do === 'function') st.do();
    else if (typeof st.animate === 'number') st.frame(1);
  }
  return played;
}

describe('장 도입 연출의 호흡과 소리', () => {
  it('모든 효과음 키(박자 sfx·기본값)는 sfxManifest.json 에 있다', () => {
    expect(SFX.has(STAGING_FX_SFX)).toBe(true);
    expect(SFX.has(STAGING_PROP_SFX)).toBe(true);
    const bad: string[] = [];
    for (const s of STAGING) for (const b of s.beats) if (b.sfx !== undefined && !SFX.has(b.sfx)) bad.push(`${s.book}:${s.chapter} ${b.sfx}`);
    expect(bad, bad.join(', ')).toEqual([]);
  });

  it('언약 종소리 하나를 모든 연출에서 되풀이하지 않는다: 박자 효과음이 여러 가지이고, 장마다 같은 소리 하나로 끝나지 않는다', () => {
    const kinds = new Set<string>();
    for (const s of STAGING) for (const b of s.beats) if (b.sfx) kinds.add(b.sfx);
    expect(kinds.size).toBeGreaterThanOrEqual(12);
    const chime = STAGING.filter((s) => sfxOf(s).includes('fx_covenant_chime')).length;
    expect(chime, '언약 종소리가 나는 연출 수').toBeLessThanOrEqual(6);
  });

  it('박자 효과음은 그 박자에서 실제로 재생되고, 빛 효과만 있는 박자는 기본 효과음을 낸다', () => {
    for (const s of STAGING) {
      const got = sfxOf(s);
      for (const b of s.beats) if (b.sfx && !b.when) expect(got, `${s.book}:${s.chapter}`).toContain(b.sfx);
      if (s.beats.some((b) => b.fx && !b.sfx && !b.when)) expect(got).toContain(STAGING_FX_SFX);
    }
  });

  it('연출은 장의 도입이라 짧다: 선택 없이 보이는 자막 박자는 3~7개', () => {
    for (const s of STAGING) {
      const n = s.beats.filter((b) => b.ko && (!b.when || b.when.is === 'none')).length;
      expect(n, `${s.book}권 ${s.chapter + 1}장`).toBeGreaterThanOrEqual(3);
      expect(n, `${s.book}권 ${s.chapter + 1}장`).toBeLessThanOrEqual(7);
    }
  });
});
