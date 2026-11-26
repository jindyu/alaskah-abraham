/** 1권 공방 세 장: 옥상 부르심(5장)은 한 번만, 끝난 뒤 목표는 '밀가루 사발'(다음 장의 첫 목표) 유지, 목표 핀은 필수 단계를 가리킨다 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});

import { Interactions } from '../src/systems/interaction';
import { setupBook1Actions } from '../src/systems/actions/book1Actions';
import { findGuidanceTarget, type GuidanceTarget } from '../src/game/guidance';

function setup(chapterIndex: number) {
  const interactions = new Interactions();
  const hud = {
    goal: '' as string | null, goalCategory: null, goalProgress: null, hint: null, goalFlash: 0,
    toast: () => undefined, celebrate: () => undefined, showChoice: () => undefined, unlockCodex: () => true,
  };
  let onDone: (() => void) | undefined;
  let completed = 0;
  const cutscene = { play: vi.fn((_s: unknown, d?: () => void) => { onDone = d; }) };
  const player = { root: { position: { x: 0, y: 0, z: 0, set: () => undefined }, visible: true }, faceTo: () => undefined };
  setupBook1Actions({
    interactions, hud: hud as never,
    audio: { playSfx: () => undefined, playVoiceBlip: () => undefined } as never,
    particles: { emit: () => undefined } as never,
    cutscene: cutscene as never,
    sceneCtx: { player, hud, audio: {}, renderer: { shake: () => undefined } } as never,
    urStage: { actors: [], idols: { smallIdols: [] } } as never,
    stageId: 'ur_workshop', chapterIndex,
    onBook1Complete: () => { completed++; },
  });
  return { interactions, hud, cutscene, done: () => onDone?.(), completed: () => completed };
}

describe('1권 공방 진행', () => {
  it('옥상 부르심 뒤에는 다시 볼 수 없고, 완료 콜백이 밀가루 사발 목표를 덮지 않으며 장은 한 번만 끝난다', () => {
    const { interactions, hud, cutscene, done, completed } = setup(4);
    const roof = interactions.get('rooftop_stars')!;
    expect(roof.label()).not.toBeNull();
    roof.act();
    expect(cutscene.play).toHaveBeenCalledOnce();
    // 장면 끝에서 hud.goal 을 사발 목표로 바꾼 뒤 완료 콜백이 불린다
    done();
    expect(hud.goal).toContain('밀가루 제물 그릇');
    expect(roof.label()).toBeNull();
    roof.act();
    expect(cutscene.play).toHaveBeenCalledOnce();
    expect(completed()).toBe(1);
  });

  it('목표 핀: 이미 대화한 식구(가까움)보다 아직 남은 필수 단계를 가리킨다', () => {
    const { interactions } = setup(3);
    interactions.get('npc_lot')!.act();
    interactions.get('npc_sarai')!.act();
    const out: GuidanceTarget = { x: 0, z: 0, height: 0, label: '' };
    // 롯 바로 옆에 서 있어도 핀은 우상 살펴보기(필수)를 가리킨다
    expect(findGuidanceTarget(interactions, -8.5, 3.5, out)).toBe(true);
    expect(out.label).toContain('작은 우상들 살펴보기');
  });

  it('위치는 고정 객체를 돌려준다 (프레임마다 새 객체를 만들지 않음)', () => {
    for (const ch of [3, 4, 5]) for (const it of setup(ch).interactions.values()) expect(it.pos()).toBe(it.pos());
  });
  it('도끼 장은 부르심 장면이 남긴 밀가루 사발 목표로 시작하고, 핀도 사발을 가리킨다', () => {
    const { interactions, hud } = setup(5);
    expect(hud.goal).toContain('밀가루 제물 그릇');
    const out: GuidanceTarget = { x: 0, z: 0, height: 0, label: '' };
    expect(findGuidanceTarget(interactions, -2.5, 0.8, out)).toBe(true);
    expect(out.label).toContain('밀가루 사발');
  });
});
