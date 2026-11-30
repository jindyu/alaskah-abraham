/**
 * 1권 4차 (R4-B1, docs/BOOK1_PLAN.md §10.2): 동작은 세계 안에서 — 0~6장 대표 조작의 판정마다 주인공 자세·소품이 바뀌고,
 * 실패가 장면을 바꾸며(탑 기욺·무너짐, 신상의 깨진 자국, 근위병), 선택·솜씨가 뒤 장의 조작을 바꾼다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 120000 });

import { Player, WORK_POSES, ACT_KINDS, CARRY_IDS, HELD_IDS } from '../src/entities/player';
import { Collision } from '../src/world/collision';
import { activeKits, kitKey, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { createKitInput, clearKitEdges } from '../src/systems/actions/kit/types';
import { TrackBand } from '../src/systems/actions/kit/trackBand';
import { DebateCards } from '../src/systems/actions/kit/debateCards';
import { CH0_SON_ORDER } from '../src/systems/actions/book1/ch00';
import { brickZone } from '../src/systems/actions/book1/ch01';
import { PROCESSION_PICK, PROCESSION_SLOPPY, PROCESSION_STEADY } from '../src/systems/actions/book1/ch02';
import { CARVE_DEEP, CARVE_SHALLOW, CARVE_FLAWS_PICK } from '../src/systems/actions/book1/ch03';
import { CARVED_DEEP, CARVED_SHALLOW, idolPlan, IDOL_ZONES } from '../src/systems/actions/book1/ch05';
import { SLOPPY_REMARK } from '../src/systems/actions/book1/ch06';
import { CARVED_IDOL_INDEX } from '../src/systems/actions/book1/scenes';
import { getChapterSpec } from '../src/data/chapterSpec/schema';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';
import { advanceToInteraction, playChapter, setupChapter, solveKit } from './book1Harness';

const DT = 1 / 30;
const allPicks = (mode: number): Map<string, string> => {
  const m = new Map<string, string>();
  for (const c of CHOICE_LEDGER) m.set(c.id, c.options[Math.min(mode, c.options.length - 1)].tag);
  return m;
};
const optTag = (id: string, i: number): string => CHOICE_LEDGER.find((c) => c.id === id)!.options[i].tag;

beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
afterEach(() => { stopAllKits(); cancelTimers(); vi.useRealTimers(); });

/** 판정 하나를 입력으로 (timing: 구간 안/밖) */
function timingPress(hit: boolean): void {
  const k = activeKits().focus!;
  const st = k.state;
  for (let f = 0; f < 600; f++) {
    const settling = (k as unknown as { settling?: boolean }).settling;
    const inZone = st.marker >= st.zoneStart && st.marker <= st.zoneEnd;
    if (!settling && (hit ? inZone : st.marker > 0.02 && st.marker < st.zoneStart - 0.08)) { kitKey('KeyE', true); tickBook1Kits(DT, 0, 0, false); kitKey('KeyE', false); tickBook1Kits(DT, 0, 0, false); return; }
    tickBook1Kits(DT, 0, 0, false);
  }
  throw new Error('판정하지 못함');
}

describe('주인공 자세·짐·동작 API (Player — 2부 장 논리도 쓴다)', () => {
  it('자세·짐·연장·판정 동작·고개 방향을 모두 바꿀 수 있고, 매 프레임 갱신이 깨지지 않는다', () => {
    const pl = new Player();
    const col = new Collision();
    const idle = { x: 0, z: 0, run: false };
    for (const p of WORK_POSES) { pl.setPose(p); for (let f = 0; f < 4; f++) pl.update(DT, idle, col, []); expect(pl.currentPose).toBe(p); }
    pl.setPose(null);
    for (const id of CARRY_IDS) { pl.setCarry(id); pl.carryTilt = 0.3; pl.update(DT, idle, col, []); expect(pl.carrying).toBe(id); expect(pl.carryObject).not.toBeNull(); }
    for (const id of HELD_IDS) { pl.setHeld(id); expect(pl.held).toBe(id); }
    for (const k of ACT_KINDS) { pl.playAction(k); pl.update(DT, idle, col, []); expect(pl.action).toBe(k); }
    pl.setLook(0.6, 0.3);
    for (let f = 0; f < 30; f++) pl.update(DT, idle, col, []);
    pl.resetAct();
    expect([pl.currentPose, pl.carrying, pl.held, pl.lookPitch]).toEqual([null, null, null, 0]);
    // 걸으면서도 짐을 진다
    pl.setCarry('chest');
    pl.update(DT, { x: 1, z: 0, run: false }, col, []);
    expect(pl.carrying).toBe('chest');
  });
});

describe('시선 따라가기 (TrackBand — 4장)', () => {
  it('대상(금빛 구간)이 길을 따라 움직이고, 위에 머문 시간이 차면 끝, 찾은 뒤 오래 놓치면 빗맞음과 잃음', () => {
    const k = new TrackBand({ label: 'x', need: 2, width: 0.3, path: { c0: 0.5, a1: 0.2, r1: 1 }, loseAfter: 0.5, loss: 0.5 });
    const fb: string[] = []; k.onFeedback = (o) => { fb.push(o); };
    k.start();
    const inp = createKitInput();
    const z0 = k.state.zoneStart;
    // 대상을 따라가며 1초 모은다
    for (let f = 0; f < 30; f++) { inp.held = k.state.marker < (k.state.zoneStart + k.state.zoneEnd) / 2; k.update(DT, inp); }
    expect(k.state.zoneStart).not.toBeCloseTo(z0, 3);
    expect(k.state.progress).toBeGreaterThan(0.2);
    const before = k.state.progress;
    // 손을 떼 시선이 떨어지면 놓친다
    inp.held = false;
    for (let f = 0; f < 60 && !fb.includes('miss'); f++) k.update(DT, inp);
    expect(fb).toContain('miss');
    expect(k.state.progress).toBeLessThan(before);
    for (let f = 0; f < 600 && !k.done; f++) { inp.held = k.state.marker < (k.state.zoneStart + k.state.zoneEnd) / 2; k.update(DT, inp); clearKitEdges(inp); }
    expect(k.done).toBe(true);
    expect(fb.at(-1)).toBe('success');
  });
  it('4장: 바라보는 동안 하늘의 빛이 장면에 서고, 장을 끝까지 하면 완료', () => {
    const s = setupChapter(4, allPicks(0));
    s.interactions.get('gaze_sun')!.act();
    const k = activeKits().focus!;
    expect(k).toBeInstanceOf(TrackBand);
    playChapter(s);
    expect(s.played.completed).toBe(1);
  });
});

describe('0장: 노아의 말 순서', () => {
  it('셈 → 야벳 → 함 순서로만 열리고 저주는 마지막에 나온다', () => {
    expect(CH0_SON_ORDER).toEqual(['place_shem', 'place_japheth', 'place_ham']);
    const s = setupChapter(0, new Map());
    advanceToInteraction(s, 'place_shem');
    expect(s.interactions.get('place_ham')!.label()).toBeNull();
    expect(s.interactions.get('place_japheth')!.label()).toBeNull();
    s.interactions.get('place_shem')!.act();
    expect(s.interactions.get('place_ham')!.label()).toBeNull();
    s.interactions.get('take_figure')!.act(); // 할아버지가 다음 인형을 건넨다
    expect(s.interactions.get('place_ham')!.label()).toBeNull();
    s.interactions.get('place_japheth')!.act();
    s.interactions.get('take_figure')!.act();
    s.interactions.get('place_ham')!.act();
    const curse = getChapterSpec(0)!.interactions.find((i) => i.id === 'place_ham')!.lines[0].text;
    const shem = getChapterSpec(0)!.interactions.find((i) => i.id === 'place_shem')!.lines[0].text;
    const idx = (t: string): number => s.played.lines.findIndex((l) => l.includes(t));
    expect(idx(shem)).toBeLessThan(idx(curse));
  });
  it('굽기: 불길이 치솟으면 그 면이 그을고(빗맞음) 다시 구워 끝난다', () => {
    const s = setupChapter(0, new Map());
    advanceToInteraction(s, 'stoke_brazier');
    s.interactions.get('stoke_brazier')!.act();
    solveKit(s, activeKits().focus!, false, true);
    expect(s.played.sfx).toContain('fire_burst');
    expect(s.played.sfx).toContain('stew_bowl');
    expect(s.interactions.get('ask_story')!.label()).not.toBeNull();
  });
});

describe('1장: 기우는 탑', () => {
  it('빗맞으면 기울고, 기운 채 또 빗맞으면 윗단이 무너져 그 단을 다시 쌓는다 (구간은 단 수로 정해진다)', () => {
    const s = setupChapter(1, new Map());
    s.interactions.get('brick_timing')!.act();
    const k = activeKits().focus!;
    tickBook1Kits(DT, 0, 0, false);
    timingPress(true); timingPress(true); timingPress(true);
    expect(k.state.step).toBe(3);
    timingPress(false);
    expect(k.state.step).toBe(3); // 기울기만
    expect(s.played.sfx.at(-1)).not.toBe('tower_collapse');
    timingPress(false);
    expect(k.state.step).toBe(2); // 윗단이 무너졌다
    expect(s.played.sfx).toContain('tower_collapse');
    const z = brickZone(2);
    expect(k.state.zoneStart).toBeCloseTo(z[0]);
    expect(k.state.zoneEnd).toBeCloseTo(z[1]);
  });
});

describe('2장 → 6장: 행렬이 기록되고 니므롯이 기억한다', () => {
  it('박자를 맞춰 걸으면 바로 선 행렬로 기록', () => {
    const picks = allPicks(0);
    const s = setupChapter(2, picks);
    playChapter(s);
    expect(picks.get(PROCESSION_PICK)).toBe(PROCESSION_STEADY);
  });
  it('흐트러진 행렬이면 6장 고발에서 니므롯이 짚고, 근위병이 다가선 채 시작한다', () => {
    const picks = allPicks(0);
    picks.set(PROCESSION_PICK, PROCESSION_SLOPPY);
    const s = setupChapter(6, picks);
    playChapter(s);
    expect(s.played.lines.some((l) => l.includes(SLOPPY_REMARK.text))).toBe(true);
    const steady = setupChapter(6, allPicks(0));
    playChapter(steady);
    expect(steady.played.lines.some((l) => l.includes(SLOPPY_REMARK.text))).toBe(false);
  });
});

describe('3장 → 5장: 고른 깊이·깨진 자국이 조작을 바꾼다', () => {
  it('얕게 고르면 끌질 넷·넓은 금빛, 깊이 고르면 여섯·좁은 금빛. 빗맞으면 깨진 자국이 기록된다', () => {
    for (const [i, cfg] of [[0, CARVE_DEEP], [1, CARVE_SHALLOW]] as const) {
      const picks = new Map<string, string>();
      const s = setupChapter(3, picks, (id) => (id === 'craft_eyes' ? i : 0));
      advanceToInteraction(s, 'carve_eyes');
      s.interactions.get('carve_eyes')!.act();
      const k = activeKits().focus!;
      expect(k.state.steps).toBe(cfg.steps);
      expect(k.state.zoneStart).toBeCloseTo(cfg.zone[0]);
      tickBook1Kits(DT, 0, 0, false);
      timingPress(false);
      expect(picks.get(CARVE_FLAWS_PICK)).toBe('1');
      stopAllKits();
    }
  });
  it('5장 계획: 깊이 판 신상은 두 번에 세게, 얕게 판 것은 한 번에 가볍게, 깨진 자국은 더 쉽게', () => {
    const deep = idolPlan(optTag('craft_eyes', 0), 0)[CARVED_IDOL_INDEX];
    const shallow = idolPlan(optTag('craft_eyes', 1), 0)[CARVED_IDOL_INDEX];
    const flawed = idolPlan(optTag('craft_eyes', 0), 2)[CARVED_IDOL_INDEX];
    expect(deep).toEqual([CARVED_DEEP.zone[0], CARVED_DEEP.zone[1], 2]);
    expect(shallow).toEqual([CARVED_SHALLOW.zone[0], CARVED_SHALLOW.zone[1], 1]);
    expect(flawed[2]).toBe(1);
    expect(flawed[1] - flawed[0]).toBeGreaterThan(deep[1] - deep[0]);
    expect(idolPlan(undefined, 0)[CARVED_IDOL_INDEX].slice(0, 2)).toEqual([...IDOL_ZONES[CARVED_IDOL_INDEX]]);
  });
  it('5장: 너무 세게 치면 도끼가 박혀 뽑는다 (빗맞음 — 바닥 자국), 신상을 부수면 다음 신상 앞으로 걸어간다', () => {
    const s = setupChapter(5, allPicks(1));
    advanceToInteraction(s, 'smash_first');
    const at0 = { ...s.interactions.get('smash_first')!.pos() };
    s.interactions.get('smash_first')!.act();
    const k = activeKits().focus!;
    tickBook1Kits(DT, 0, 0, false);
    kitKey('KeyE', true);
    for (let f = 0; f < 120 && k.state.progress < 0.999; f++) tickBook1Kits(DT, 0, 0, false);
    kitKey('KeyE', false); tickBook1Kits(DT, 0, 0, false);
    expect(k.state.flash).toBe('miss');
    expect(s.played.sfx).toContain('wood_stack_logs');
    solveKit(s, k, false);
    const p1 = s.interactions.get('smash_first')!.pos();
    expect(activeKits().focus).toBeNull();
    expect(Math.hypot(p1.x - at0.x, p1.z - at0.z)).toBeGreaterThan(0.3);
  });
});

describe('6장: 위젯의 수 = 목표 패널의 수', () => {
  it('원소 카드와 「어째서냐」 까닭 카드가 한 단계 — 위젯 단계 수가 물음 수와 같다', () => {
    const s = setupChapter(6, allPicks(0));
    advanceToInteraction(s, 'element_cards');
    s.interactions.get('element_cards')!.act();
    const k = activeKits().focus as DebateCards;
    expect(k.state.steps).toBe(4);
    expect(k.roundCount).toBe(8);
    tickBook1Kits(DT, 0, 0, false);
    kitKey(`Digit${k.correctIndex + 1}`, true); tickBook1Kits(DT, 0, 0, false);
    expect(k.state.step).toBe(0); // 까닭이 남았다 — 같은 물음
    kitKey(`Digit${k.correctIndex + 1}`, true); tickBook1Kits(DT, 0, 0, false);
    expect(k.state.step).toBe(1);
    expect(s.hud.goalProgress.current).toBe(1);
    expect(s.hud.goalProgress.total).toBe(4);
  });
});
