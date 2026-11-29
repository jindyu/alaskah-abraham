/** 1권 안내: 목표 핀은 지금 할 일(필수 단계)을 가리키고, 멈춰 서서 하는 kit 가 도는 동안은 다른 행동 문구를 숨기며, 목표 패널은 명세의 목표 문구다 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});

import { findGuidanceTarget, type GuidanceTarget } from '../src/game/guidance';
import { activeKits, stopAllKits } from '../src/systems/actions/book1/kitDriver';
import { getChapterSpec } from '../src/data/chapterSpec/schema';
import { playChapter, setupChapter } from './book1Harness';

const out = (): GuidanceTarget => ({ x: 0, z: 0, height: 0, label: '' });

describe('1권 안내', () => {
  afterEach(() => stopAllKits());

  it('0장: 처음 핀은 사냥감(입구)이고, 목표 패널은 장 목표로 시작한다', () => {
    const s = setupChapter(0, new Map());
    const o = out();
    const seat = s.interactions.get('ask_story')!.pos();
    expect(findGuidanceTarget(s.interactions, seat.x, seat.z, o)).toBe(true);
    const take = s.interactions.get('hang_game_take')!.pos();
    expect([o.x, o.z]).toEqual([take.x, take.z]);
    expect(String(s.hud.goal)).toContain(getChapterSpec(0)!.goal.ko);
  });

  it('3장: 손님(가까움)보다 지금 할 일(아버지 → 신상 눈 깎기)을 가리킨다', () => {
    const s = setupChapter(3, new Map());
    const counter = s.interactions.get('old_customer')!.pos();
    const o = out();
    expect(findGuidanceTarget(s.interactions, counter.x, counter.z, o)).toBe(true);
    expect(o.label).toBe(getChapterSpec(3)!.interactions.find((i) => i.id === 'terah_greet')!.label);
    s.interactions.get('terah_greet')!.act();
    expect(findGuidanceTarget(s.interactions, counter.x, counter.z, o)).toBe(true);
    expect(o.label).toBe(getChapterSpec(3)!.kit.find((k) => k.id === 'carve_eyes')!.verb);
  });

  it('멈춰 서서 하는 kit 가 도는 동안은 행동 문구가 모두 숨는다 (E 는 kit 로만)', () => {
    const s = setupChapter(3, new Map());
    s.interactions.get('terah_greet')!.act();
    s.interactions.get('carve_eyes')!.act();
    expect(activeKits().focus).toBeTruthy();
    for (const it of s.interactions.values()) expect(it.label(), it.id).toBeNull();
    expect(s.hud.minigame).toBe(activeKits().focus!.state);
  });

  it('4장: 해·달·별은 차례로만 열리고, 부르심 뒤 다시 볼 수 없으며, 대답은 한 번 고른다', () => {
    const s = setupChapter(4, new Map(), () => 1);
    expect(s.interactions.get('gaze_moon')!.label()).toBeNull();
    expect(s.interactions.get('gaze_sun')!.label()).not.toBeNull();
    playChapter(s);
    expect(s.played.completed).toBe(1);
    for (const id of ['gaze_sun', 'gaze_moon', 'gaze_stars']) expect(s.interactions.get(id)!.label()).toBeNull();
    expect(s.played.choices.filter((c) => c.prompt === getChapterSpec(4)!.choices[0].prompt)).toHaveLength(1);
    expect(s.picks.get('star_answer')).toBe(getChapterSpec(4)!.choices[0].options[1].tag);
  });
});
