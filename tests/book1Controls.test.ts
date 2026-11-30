/**
 * 1권 손맛 kit 조작·안내 고침 검사 (B1~B7, 빈 kit, 글 겹침, 선택이 바꾸는 행동).
 * 터치 확정 · 빠진 봇짐 한 줄 · 들킨 자리 · kit 중 대사 넘기기 · 위젯 안내 · 걷는 동안의 목표 핀 · 새 kit 판정 · 결과 자막 전 대사 비움.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 180000 });

import * as THREE from 'three';
import { activeKits, focusBusy, kitKey, kitTap, runKit, setKitTapApi, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { createKitInput, clearKitEdges, createMinigameState, type Kit, type MinigameKind } from '../src/systems/actions/kit/types';
import { SlotPicker, SLOTS_FILL_NOTICE } from '../src/systems/actions/kit/slotPicker';
import { DebateCards, CARDS_AIM_NOTICE } from '../src/systems/actions/kit/debateCards';
import { RhythmInput } from '../src/systems/actions/kit/rhythmInput';
import { PatrolStealth, type VisionCone } from '../src/systems/actions/kit/patrolStealth';
import { WalkKit } from '../src/systems/actions/book1/walkKits';
import { buildConeDecals } from '../src/systems/actions/book1/coneDecal';
import { drawMinigame, minigameHint, minigameCells, minigameCellCount, minigameHit, minigameRect, HINT, CONFIRM_LABEL } from '../src/ui/hudMinigame';
import { PACK_MISSING_LINES, missingPackItem } from '../src/systems/actions/book1/ch08';
import { ch11Cones, chaseRoute } from '../src/systems/actions/book1/ch11';
import { REASONS, SINGLED_OUT } from '../src/systems/actions/book1/ch06';
import { CH2_SPEED } from '../src/systems/actions/book1/ch02';
import { bindInput } from '../src/game/input';
import { findGuidanceTarget, type GuidanceTarget } from '../src/game/guidance';
import { getChapterSpec } from '../src/data/chapterSpec/schema';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';
import { wrapLines } from '../src/ui/wrap';
import { advanceToInteraction, playChapter, setupChapter, solveKit, stageManager, type Setup } from './book1Harness';

const DT = 1 / 30;
const tag = (choice: string, i: number): string => CHOICE_LEDGER.find((c) => c.id === choice)!.options[i].tag;
const allPicks = (mode: number): Map<string, string> => {
  const m = new Map<string, string>();
  for (const c of CHOICE_LEDGER) m.set(c.id, c.options[Math.min(mode, c.options.length - 1)].tag);
  return m;
};

function fakeHud(w: number, h: number, touch: boolean) {
  const ctx = new Proxy({} as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : () => undefined), set: (t, p, v) => { t[p as string] = v; return true; } });
  const el = (s: string) => ({ s, width: s.length * 7 });
  const drawn: string[] = [];
  return {
    ctx, w, h, cssW: w, cssH: h, cssScale: 1, touch, time: 0, drawn,
    edge: { left: 0, right: 0, top: 0, bottom: 0 },
    grow: () => 0, panel: () => undefined, frame: () => ({ L: () => 0, T: () => 0, R: () => 0, B: () => 0 }), fillIn: () => undefined,
    put: (e: { s: string }) => { drawn.push(e.s); },
    txt: (s: string) => el(s), tw: (e: { width: number }) => e.width,
    fitTxt: (s: string) => el(s),
    wrapMemo: (s: string, maxW: number, _size: number, maxLines: number) => wrapLines(s, maxW, (x) => x.length * 7, maxLines),
  };
}

/** 장을 진행해 조건이 맞을 때까지 (목표 상호작용을 누르고 멈춰 서서 하는 kit 는 푼다) */
function advanceUntil(s: Setup, done: () => boolean): void {
  for (let n = 0; n < 200 && !done(); n++) {
    const k = activeKits();
    if (k.focus) { solveKit(s, k.focus, false); continue; }
    const open = [...s.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin'));
    const next = open.find((it) => (typeof it.goal === 'function' ? it.goal() : it.goal)) ?? open[0];
    if (next) { next.act(); continue; }
    if (k.mobile) { solveKit(s, k.mobile, true); continue; }
    break;
  }
}

beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
afterEach(() => { stopAllKits(); cancelTimers(); vi.useRealTimers(); setKitTapApi(null); });

describe('B1 봇짐: 터치만으로 확정', () => {
  it('칸이 다 차면 「확정」 칸이 생기고, 그 칸 탭으로 확정된다 (Enter 없이)', () => {
    const s = setupChapter(8, allPicks(0));
    const hud = fakeHud(360, 640, true);
    setKitTapApi({ minigameHit, minigameRect });
    s.interactions.get('pack_slots')!.act();
    const kit = activeKits().focus!;
    expect(kit.state.kind).toBe('slots');
    tickBook1Kits(DT, 0, 0, false); // 무장
    const tap = (i: number): void => {
      drawMinigame(hud as never, kit.state);
      const c = minigameCells[i];
      expect(kitTap(c.x + 2, c.y + 2, true)).toBe(true);
      kitTap(0, 0, false);
      tickBook1Kits(DT, 0, 0, false);
    };
    for (let i = 0; i < 6; i++) tap(i);
    drawMinigame(hud as never, kit.state);
    expect(minigameCellCount).toBe(kit.state.items.length + 1);
    expect(hud.drawn).toContain(CONFIRM_LABEL);
    tap(kit.state.items.length);
    expect(kit.done).toBe(true);
    expect(s.played.choices.some((c) => c.prompt === getChapterSpec(8)!.choices.find((x) => x.id === 'pack_keepsake')!.prompt)).toBe(true);
  });

  it('칸이 다 차면 E 로도 확정된다 (차기 전 E 는 ←→ 로 옮긴 뒤에만 고르기)', () => {
    const k = new SlotPicker({ label: 'x', items: ['a', 'b', 'c'], pick: 2, correct: [0, 1] });
    const inp = createKitInput(); k.start();
    clearKitEdges(inp); inp.move = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.move = -1; k.update(DT, inp);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp); // 옮긴 커서(0) 고르기
    expect(k.state.selected[0]).toBe(true);
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    expect(k.done).toBe(true);
  });

  it('칸이 덜 찼을 때 습관처럼 누른 E 는 마지막 물건을 빼지 않고 「칸을 먼저 다 채우자」만 띄운다', () => {
    const k = new SlotPicker({ label: 'x', items: ['a', 'b', 'c', 'd'], pick: 3, correct: [0, 1, 2] });
    const inp = createKitInput(); k.start();
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp);
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    expect(k.state.selected.slice()).toEqual([true, true, false, false]);
    expect(k.state.notice).toBe(SLOTS_FILL_NOTICE);
    expect(minigameHint(k.state, true)).toBe(SLOTS_FILL_NOTICE);
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(k.done).toBe(false);
    expect(k.state.step).toBe(2);
  });

  it('틀리게 확정해도 맞게 고른 칸은 남고 틀린 칸만 빠진다', () => {
    const k = new SlotPicker({ label: 'x', items: ['a', 'b', 'c', 'd'], pick: 3, correct: [0, 1, 2] });
    const inp = createKitInput(); k.start();
    for (const i of [0, 1, 3]) { clearKitEdges(inp); inp.pick = i; k.update(DT, inp); }
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(k.done).toBe(false);
    expect(k.state.flash).toBe('miss');
    expect(k.state.selected.slice()).toEqual([true, true, false, false]);
    expect(k.state.step).toBe(2);
    clearKitEdges(inp); inp.pick = 2; k.update(DT, inp);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    expect(k.done).toBe(true);
  });
});

describe('B2 빠진 봇짐', () => {
  it('물·보리·장막천 중 빠진 것을 데라가 짚는다 (30자 이하)', () => {
    for (const l of PACK_MISSING_LINES) expect(l.text.length).toBeLessThanOrEqual(30);
    expect(missingPackItem([false, true, true, true])).toBe(0);
    expect(missingPackItem([true, true, false])).toBe(2);
    expect(missingPackItem([true, true, true])).toBe(-1);
    const s = setupChapter(8, allPicks(0));
    s.interactions.get('pack_slots')!.act();
    const kit = activeKits().focus!;
    tickBook1Kits(DT, 0, 0, false);
    for (const d of [2, 3, 4, 5, 6, 7]) { kitKey(`Digit${d}`, true); tickBook1Kits(DT, 0, 0, false); } // 보리·장막천은 넣고 물가죽은 뺌
    kitKey('Enter', true); tickBook1Kits(DT, 0, 0, false);
    expect(kit.state.flash).toBe('miss');
    expect(s.played.lines.some((l) => l.includes(PACK_MISSING_LINES[0].text))).toBe(true);
  });
});

describe('B3 11장: 들키면 그 kit 의 자리로', () => {
  it('추격 1구간에서 들키면, 앞 구간에서 숨었던 덤불이 아니라 이 구간의 출발점(매복 덤불)으로', () => {
    const s = setupChapter(11, allPicks(1));
    const bushes = s.stage.esauFieldDetails!.anchors.hideSpots;
    const thicket = s.stage.esauFieldDetails!.anchors.ambushBush;
    // 발자국 추적 중 먼 덤불(hideSpots[2])에 숨었다 — 예전에는 장 전체가 이 자리를 기억했다
    expect(activeKits().mobile).toBeTruthy();
    tickBook1Kits(DT, bushes[2].x, bushes[2].z, false);
    tickBook1Kits(DT, bushes[2].x, bushes[2].z, false);
    advanceUntil(s, () => s.interactions.get('chase_escape_pin')!.label() !== null);
    const legA = activeKits().mobile as PatrolStealth;
    expect(legA).toBeInstanceOf(PatrolStealth);
    const before = s.played.teleports.length;
    tickBook1Kits(DT, thicket.x, thicket.z, false); // 무장
    for (let f = 0; f < 600 && s.played.teleports.length === before; f++) {
      const c = legA.cones[0], d = PatrolStealth.coneDir(c, legA.time);
      tickBook1Kits(DT, c.x + Math.cos(d) * 1.5, c.z + Math.sin(d) * 1.5, false);
    }
    expect(s.played.teleports.length).toBeGreaterThan(before);
    const p = s.played.teleports[s.played.teleports.length - 1];
    expect([p.x, p.z]).toEqual([thicket.x, thicket.z]);
  });

  it('PatrolStealth: 시작마다 돌아갈 자리는 resetX/Z, 지나간 그늘이 바꾸고 onReset 이 그 자리를 받는다', () => {
    const got: number[][] = [];
    const k = new PatrolStealth({ label: 'x', cones: [{ x: 0, z: 0, dir: 0, angle: 1, range: 5 }], goalX: 50, goalZ: 0, goalRadius: 1, resetX: -3, resetZ: 0, onReset: (x, z) => got.push([x, z]) });
    k.start(); k.setCheckpoint(-7, 2); k.start();
    expect([k.checkpointX, k.checkpointZ]).toEqual([-3, 0]);
    k.setCheckpoint(-7, 2);
    const inp = createKitInput(); inp.px = 2; inp.pz = 0;
    for (let f = 0; f < 120 && got.length === 0; f++) k.update(DT, inp);
    expect(got[0]).toEqual([-7, 2]);
  });
});

describe('B4 kit 중의 대사는 E 를 받지 않는 자막 — E 는 늘 kit 판정', () => {
  function wire(advanceOk = true) {
    const handlers = new Map<string, (e: unknown) => void>();
    const target = { addEventListener: (t: string, f: (e: unknown) => void) => { handlers.set(t, f); } } as unknown as Window;
    const advance = vi.fn(() => advanceOk);
    const hud: Record<string, unknown> = { advanceDialogue: advance, activeDialogue: null, dialogueRect: { x: 0, y: 0, w: 0, h: 0 }, canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 960 }) }, uiW: 960 };
    bindInput(target, {
      hud: hud as never, keys: new Set(), panels: { routeKey: () => false, routePointer: () => false } as never, panelOpen: () => false, transitioning: () => false,
      aim: () => null, onActError: () => undefined, openChapterSelect: () => undefined, openPause: () => undefined,
    });
    // input.ts 리스너 다음에 kit 리스너가 같은 키를 받는다 (창에 등록된 순서)
    const press = (code: string): void => {
      handlers.get('keydown')!({ code, repeat: false, preventDefault: () => undefined });
      kitKey(code, true);
    };
    const release = (code: string): void => { kitKey(code, false); };
    const down = (x: number, y: number): void => handlers.get('pointerdown')!({ isPrimary: true, target: null, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse' });
    return { press, release, advance, hud, down };
  }
  it('화자 대사가 떠 있어도 E 는 대사를 넘기지 않고 타이밍 kit 판정이 된다 (누름마다 판정 하나)', () => {
    const { press, release, hud, advance } = wire();
    const s = setupChapter(1, new Map());
    advanceToInteraction(s, 'brick_timing');
    s.interactions.get('brick_timing')!.act();
    expect(focusBusy()).toBe(true);
    const kit = activeKits().focus!;
    const fb: string[] = [];
    const prev = kit.onFeedback;
    kit.onFeedback = (o, i, st) => { fb.push(o); prev?.(o, i, st); };
    tickBook1Kits(DT, 0, 0, false); // 무장
    hud.activeDialogue = { speaker: '니므롯', text: '…', age: 1, life: 3 };
    for (let n = 0; n < 4; n++) {
      // 표식이 금빛 안에 들 때만 누른다 — 그 누름이 하나도 빠지지 않아야 한다
      for (let f = 0; f < 400; f++) { const m = kit.state; if (m.marker > 0.02 && m.marker >= m.zoneStart + 0.02 && m.marker <= m.zoneEnd - 0.02) break; tickBook1Kits(DT / 4, 0, 0, false); }
      press(n % 2 ? 'Space' : 'KeyE'); tickBook1Kits(DT / 4, 0, 0, false); release(n % 2 ? 'Space' : 'KeyE'); tickBook1Kits(DT / 4, 0, 0, false);
    }
    expect(advance).not.toHaveBeenCalled();
    expect(fb).toEqual(['success', 'success', 'success', 'success']);
  });
  it('막 뜬 대사 중에도 길게 누르기가 그대로 쌓이고, 대사 패널을 눌러도 넘기지 않는다 (탭은 kit 몫)', () => {
    const { press, release, hud, advance, down } = wire(false);
    const s = setupChapter(7, new Map());
    s.interactions.get('pray_1')!.act();
    const kit = activeKits().focus!;
    expect(kit.state.kind).toBe('hold');
    tickBook1Kits(DT, 0, 0, false);
    hud.activeDialogue = { speaker: '니므롯', text: '…', age: 0.1, life: 3 };
    hud.dialogueRect = { x: 0, y: 0, w: 500, h: 500 };
    press('KeyE');
    for (let f = 0; f < 10; f++) tickBook1Kits(DT, 0, 0, false);
    expect(kit.state.progress).toBeGreaterThan(0);
    release('KeyE');
    down(10, 10);
    expect(advance).not.toHaveBeenCalled();
  });
  it('kit 가 없으면 E 는 예전처럼 화자 대사를 넘긴다', () => {
    const { press, advance, hud } = wire();
    hud.activeDialogue = { speaker: '데라', text: '…', age: 1, life: 3 };
    press('KeyE');
    expect(advance).toHaveBeenCalledTimes(1);
  });
});

describe('E 습관: 카드는 커서를 옮긴 뒤에만 E 로 확정', () => {
  it('정답 뒤 커서가 0번으로 돌아와도, 옮기지 않고 누른 E 는 오답이 아니라 알림만', () => {
    const k = new DebateCards({ label: '논증', rounds: [{ cards: ['불', '물', '구름'], correct: 1 }, { cards: ['하나', '둘', '셋'], correct: 2 }] });
    const inp = createKitInput(); k.start();
    const fb: string[] = []; k.onFeedback = (o) => { fb.push(o); };
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    expect(fb).toEqual(['success']);
    expect(k.state.cursor).toBe(0);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(fb).toEqual(['success']);
    expect(k.state.notice).toBe(CARDS_AIM_NOTICE);
    clearKitEdges(inp); inp.move = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.move = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    expect(fb).toEqual(['success', 'success']);
    expect(k.done).toBe(true);
  });
});

describe('멈춰 서서 하는 kit 중 걸음은 0, 걸으며 하는 kit 의 배율은 지킨다', () => {
  it('7장: 결박 0.35 → 기도 중 0 → 기도가 끝나면 다시 0.35', () => {
    const s = setupChapter(7, new Map());
    const player = { speedMul: 1 };
    // 장 논리가 건 걷기 kit 에 플레이어를 이어 준다 (하네스 플레이어는 Player 가 아니다)
    const walk = activeKits().mobile!;
    runKit(walk, { mobile: true, speedMul: 0.35 }, { hud: s.hud, player, owner: s.interactions, sentinel: s.interactions.get('bound_walk_done')! });
    tickBook1Kits(DT, 0, 12, false);
    expect(player.speedMul).toBeCloseTo(0.35);
    s.interactions.get('pray_1')!.act();
    tickBook1Kits(DT, 0, 12, false);
    expect(player.speedMul).toBe(0);
    activeKits().focus!.replay(['success']);
    tickBook1Kits(DT, 0, 12, false);
    expect(activeKits().focus).toBeNull();
    expect(player.speedMul).toBeCloseTo(0.35);
  });
});

describe('위젯 탭은 월드로 새지 않는다', () => {
  it('kit 위젯 위 누름은 걷기·상호작용을 부르지 않고 kit 판정만, 위젯 밖은 (멈춰 서는 kit 중) 걷지 않는다', () => {
    const handlers = new Map<string, (e: unknown) => void>();
    const target = { addEventListener: (t: string, f: (e: unknown) => void) => { handlers.set(t, f); } } as unknown as Window;
    const walkTo = vi.fn(), walkToAct = vi.fn();
    const s = setupChapter(1, new Map());
    const hud = fakeHud(960, 600, true);
    const h: Record<string, unknown> = {
      advanceDialogue: () => false, activeDialogue: null, minigame: null,
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 960 }) }, uiW: 960,
    };
    setKitTapApi({ minigameHit, minigameRect });
    bindInput(target, {
      hud: h as never, keys: new Set(), panels: { routeKey: () => false, routePointer: () => false } as never, panelOpen: () => false, transitioning: () => false,
      aim: () => null, onActError: () => undefined, openChapterSelect: () => undefined, openPause: () => undefined,
      click: { ground: () => ({ x: 1, z: 1 }), pick: () => null, walkTo, walkToAct, cancel: () => undefined },
    });
    const down = (x: number, y: number): void => handlers.get('pointerdown')!({ isPrimary: true, target: null, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'touch' });
    // kit 없음: 월드 클릭은 걷기
    down(100, 100);
    expect(walkTo).toHaveBeenCalledTimes(1);
    advanceToInteraction(s, 'brick_timing');
    s.interactions.get('brick_timing')!.act();
    const kit = activeKits().focus!;
    runKit(kit, {}, { hud: h as never, player: null, owner: s.interactions, sentinel: s.interactions.get('brick_timing_done')! });
    drawMinigame(hud as never, kit.state);
    const r = minigameRect;
    down(r.x + r.w / 2, r.y + r.h / 2);
    down(r.x + 4, r.y + 4);
    down(100, 100);
    expect(walkTo).toHaveBeenCalledTimes(1);
    expect(walkToAct).not.toHaveBeenCalled();
    // 위젯 어디를 눌러도 타이밍 kit 의 E 와 같다
    expect(kitTap(r.x + 4, r.y + r.h - 4, true)).toBe(true);
    kitTap(0, 0, false);
  });
});

describe('위젯 조작 안내 (종류 × 입력 방식)', () => {
  const kinds: MinigameKind[] = ['timing', 'charge', 'hold', 'sequence', 'slots', 'cards', 'stealth', 'rhythm', 'keep'];
  it('종류마다 키보드·터치 안내가 있고 서로 다르다', () => {
    for (const k of kinds) {
      const m = createMinigameState(k, '지시', k === 'slots' || k === 'cards' ? ['a', 'b', 'c', 'd', 'e', 'f'] : []);
      m.steps = 3;
      const kb = minigameHint(m, false), tc = minigameHint(m, true);
      expect(kb, k).toBeTruthy(); expect(tc, k).toBeTruthy();
      expect(kb, k).not.toBe(tc);
    }
    const hold = createMinigameState('charge', 'x'); expect(minigameHint(hold, false)).toBe('E를 눌렀다가 금빛에서 떼기');
    const keep = createMinigameState('keep', 'x'); expect(minigameHint(keep, false)).toBe(HINT.keep[0]);
    keep.tap = true; expect(minigameHint(keep, false)).toBe(HINT.keepTap[0]); expect(minigameHint(keep, true)).toBe(HINT.keepTap[1]);
    const slots = createMinigameState('slots', 'x', ['a', 'b', 'c', 'd', 'e', 'f']); slots.steps = 3;
    expect(minigameHint(slots, false)).toBe('1~6 또는 ←→+E');
    slots.step = 3;
    expect(minigameHint(slots, false)).toBe(HINT.slotsFull[0]);
    expect(minigameHint(slots, true)).toBe(HINT.slotsFull[1]);
  });
  it('걷기 kit 는 걷기 안내, 숨이 차면 숨 고르기 안내', () => {
    for (const mode of ['pace', 'heat', 'breath'] as const) {
      const w = new WalkKit({ label: 'x', mode, goalX: 0, goalZ: 0, goalR: 1 });
      expect(minigameHint(w.state, false)).toBe(HINT[mode][0]);
      expect(minigameHint(w.state, true)).toBe(HINT[mode][1]);
    }
    const b = new WalkKit({ label: 'x', mode: 'breath', goalX: 100, goalZ: 0, goalR: 1 });
    b.start();
    const inp = createKitInput();
    for (let x = 0; x < 20 && !b.resting; x += 0.5) { inp.px = x; b.update(DT, inp); }
    expect(b.resting).toBe(true);
    expect(minigameHint(b.state, false)).toBe('E를 길게 눌러 숨 고르기');
  });
  it('위젯에 안내 줄이 그려지고, 열기 걸음은 빈 고리가 아니라 열기 막대다', () => {
    const hud = fakeHud(960, 600, false);
    const w = new WalkKit({ label: 'x', mode: 'heat', goalX: 0, goalZ: 0, goalR: 1 });
    drawMinigame(hud as never, w.state);
    expect(hud.drawn).toContain(HINT.heat[0]);
    expect(minigameRect.h).toBeLessThan(120); // 길게 누르기 고리 자리(120)를 쓰지 않는다
  });
});

describe('B7 걷는 동안의 목표 핀 · 목표 패널 둘째 줄', () => {
  const out = (): GuidanceTarget => ({ x: 0, z: 0, height: 0, label: '' });
  it('2·11·12장: 걷기·순찰 kit 가 도는 동안 도착점에 이름표 핀이 서고, 안내가 그것을 가리킨다', () => {
    const cases: Array<[number, string, () => void]> = [];
    // 2장: 상자를 받든 뒤
    const s2 = setupChapter(2, allPicks(0));
    s2.interactions.get('procession_carry')!.act();
    cases.push([2, 'procession_carry_pin', () => undefined]);
    const pin2 = s2.interactions.get('procession_carry_pin')!;
    expect(pin2.label()).toBe(getChapterSpec(2)!.interactions.find((i) => i.id === 'throne_arrive')!.label);
    const o = out();
    expect(findGuidanceTarget(s2.interactions, 0, 0, o)).toBe(true);
    expect([o.x, o.z]).toEqual([pin2.pos().x, pin2.pos().z]);
    stopAllKits();
    // 11장 추적 · 12장 지친 걸음 (장 시작부터)
    for (const [ch, id, label] of [[11, 'track_footprints_pin', '능선으로'], [12, 'weary_walk_pin', '솥으로']] as const) {
      const s = setupChapter(ch, allPicks(0));
      const pin = s.interactions.get(id)!;
      expect(pin.label(), `${ch}장`).toBe(label);
      expect(findGuidanceTarget(s.interactions, 0, 0, o)).toBe(true);
      expect(o.label).toBe(label);
      // 둘째 줄은 장 목표를 되풀이하지 않는다
      const lines = String(s.hud.goal).split('\n');
      expect(lines[0]).toBe(getChapterSpec(ch)!.goal.ko);
      expect(lines[1] ?? '').not.toContain(getChapterSpec(ch)!.goal.ko);
      expect(lines.length).toBe(2);
      // 끝나면 핀이 내려간다
      solveKit(s, activeKits().mobile!, true);
      expect(pin.label()).toBeNull();
      stopAllKits();
    }
  });
  it('8장: 아버지와 이야기한 뒤 동문 핀, 11장 추격 두 구간도 핀', () => {
    const s = setupChapter(8, allPicks(0));
    advanceUntil(s, () => activeKits().mobile !== null);
    expect(s.interactions.get('patrol_stealth_pin')!.label()).toBeNull(); // 아버지 곁 걷기가 먼저
    s.interactions.get('terah_road')!.act();
    expect(s.interactions.get('patrol_stealth_pin')!.label()).toBe('동문으로');
    expect(String(s.hud.goal).split('\n')[1]).toContain('동문');
    stopAllKits();
    const s11 = setupChapter(11, allPicks(1));
    advanceUntil(s11, () => s11.interactions.get('chase_escape_pin')!.label() !== null);
    expect(s11.interactions.get('chase_escape_pin')!.label()).toBe('덤불로');
    solveKit(s11, activeKits().mobile!, true);
    advanceUntil(s11, () => s11.interactions.get('chase_escape_run_pin')!.label() !== null);
    expect(s11.interactions.get('chase_escape_run_pin')!.label()).toBe('야곱의 장막으로');
  });
});

describe('빈 kit 이 판정된다', () => {
  it('9장 돌무지: 돌을 들어 올린 뒤 흔들리는 돌을 금빛에 얹는다 (구간 밖은 미끄러져 다시 들어 올림)', () => {
    const s = setupChapter(9, allPicks(0));
    advanceUntil(s, () => s.interactions.get('cairn_take')!.label() !== null);
    s.interactions.get('cairn_take')!.act();
    s.interactions.get('cairn_stones')!.act();
    const kit = activeKits().focus!;
    expect(kit.state.kind).toBe('hold'); // 먼저 돌무지 위로 들어 올린다
    tickBook1Kits(DT, 0, 0, false);
    kitKey('KeyE', true);
    for (let f = 0; f < 120 && kit.state.kind === 'hold'; f++) tickBook1Kits(DT, 0, 0, false);
    kitKey('KeyE', false);
    expect(kit.state.kind).toBe('timing');
    for (let f = 0; f < 60 && (kit as unknown as { settling: boolean }).settling; f++) tickBook1Kits(DT, 0, 0, false);
    for (let f = 0; f < 200 && kit.state.marker >= kit.state.zoneStart - 0.05; f++) tickBook1Kits(1 / 60, 0, 0, false);
    kitKey('KeyE', true); kitKey('KeyE', false); tickBook1Kits(1 / 60, 0, 0, false);
    expect(kit.state.flash).toBe('miss');
    expect(kit.state.kind).toBe('hold'); // 떨어진 돌을 다시 들어 올린다
    expect(kit.running).toBe(true);
  });
  it('10장 불씨: 짧게 3번·길게 1번, 박자가 어긋나면(너무 오래 쉬면·짧을 때 길게) 처음부터', () => {
    const k = new RhythmInput({ label: 'x', pattern: [false, false, false, true] });
    const inp = createKitInput(); k.start();
    const fb: string[] = []; k.onFeedback = (o) => { fb.push(o); };
    const tap = (): void => { clearKitEdges(inp); inp.press = true; inp.held = true; k.update(DT, inp); clearKitEdges(inp); inp.held = false; inp.release = true; k.update(DT, inp); clearKitEdges(inp); };
    tap(); tap();
    expect(k.state.cursor).toBe(2);
    for (let f = 0; f < 60; f++) k.update(DT, inp); // 2초 쉼 — 박자가 어긋남
    expect(k.state.cursor).toBe(0); expect(fb).toEqual(['success', 'success', 'miss']);
    tap(); tap(); tap();
    // 길게: 짧게 떼면 처음부터
    tap();
    expect(k.state.cursor).toBe(0);
    tap(); tap(); tap();
    clearKitEdges(inp); inp.press = true; inp.held = true; k.update(DT, inp);
    for (let f = 0; f < 40 && !k.done; f++) { clearKitEdges(inp); inp.held = true; k.update(DT, inp); }
    expect(k.done).toBe(true);
    // 장 안: 불씨 kit 가 rhythm 이다
    const s = setupChapter(10, allPicks(0));
    s.interactions.get('revive_fire')!.act();
    expect(activeKits().focus!.state.kind).toBe('rhythm');
    stopAllKits();
  });
  it('2장 행렬: 기울면 2초 동안 정말 멈춰 선다 (speedMul 0), 북 박자가 위젯에 보인다', async () => {
    const { Player } = await import('../src/entities/player');
    const pl = new Player();
    const s = setupChapter(2, allPicks(0), () => 0, { player: pl });
    s.interactions.get('procession_carry')!.act();
    const walk = activeKits().mobile as WalkKit;
    expect(walk.state.walk).toBe('pace');
    let sawPulse = false;
    // 달린다 (너무 빠름) → 기울기 게이지가 넘친다
    let x = 0;
    for (let f = 0; f < 300 && !walk.pausing; f++) { x += 0.4; tickBook1Kits(DT, x, 10, false); if (walk.state.pulse > 0.5) sawPulse = true; }
    expect(walk.pausing).toBe(true);
    tickBook1Kits(DT, x, 10, false);
    tickBook1Kits(DT, x, 10, false);
    expect(pl.speedMul).toBe(0);
    for (let f = 0; f < 75; f++) tickBook1Kits(DT, x, 10, false);
    expect(walk.pausing).toBe(false);
    tickBook1Kits(DT, x, 10, false); tickBook1Kits(DT, x, 10, false);
    expect(pl.speedMul).toBeCloseTo(CH2_SPEED); // 2장 행렬 걸음
    expect(sawPulse).toBe(true);
  });
});

describe('B6 시야 부채꼴', () => {
  it('kit 를 시작할 때 원뿔마다 바닥 부채꼴과 파수꾼을 짓고, 훑는 각도를 따라 돌며, 끝나면 장면에서 뺀다', () => {
    const s = setupChapter(8, allPicks(0));
    advanceUntil(s, () => activeKits().mobile !== null);
    const kit = activeKits().mobile as PatrolStealth;
    expect(kit).toBeInstanceOf(PatrolStealth);
    tickBook1Kits(DT, 0, 0, false);
    tickBook1Kits(0.5, 0, 0, false);
    const cones = kit.cones;
    const sceneObj = new THREE.Scene();
    const d = buildConeDecals(sceneObj, cones);
    expect(d.fans).toHaveLength(cones.length);
    expect(d.guards).toHaveLength(cones.length);
    expect(d.guards[0].position.x).toBe(cones[0].x);
    d.update(kit.time, false);
    expect(d.fans[0].rotation.y).toBeCloseTo(-PatrolStealth.coneDir(cones[0], kit.time));
    expect(sceneObj.children).toContain(d.group);
    d.dispose();
    expect(sceneObj.children).not.toContain(d.group);
  });
  it('장 안: 순찰 kit 가 돌면 장면에 시야 장식이 붙어 kit 시각을 따라 돌고, kit 가 끝나면 사라진다 (8·11장)', () => {
    for (const ch of [8, 11]) {
      const s = setupChapter(ch, allPicks(0));
      advanceUntil(s, () => activeKits().mobile instanceof PatrolStealth);
      const kit = activeKits().mobile as PatrolStealth;
      const group = (): THREE.Object3D | undefined => s.scene.children.find((c) => c.name === 'book1_vision_cones');
      expect(group(), `${ch}장`).toBeTruthy();
      expect(group()!.children.length).toBe(kit.cones.length * 2);
      tickBook1Kits(DT, kit.checkpointX, kit.checkpointZ, false);
      tickBook1Kits(0.4, kit.checkpointX, kit.checkpointZ, false);
      tickBook1Kits(DT, kit.checkpointX, kit.checkpointZ, false);
      const fan = group()!.children[0];
      expect(fan.rotation.y).toBeCloseTo(-PatrolStealth.coneDir(kit.cones[0], kit.time), 1);
      solveKit(s, kit, true);
      expect(group(), `${ch}장 끝`).toBeUndefined();
      stopAllKits();
    }
  });
});

describe('선택이 행동을 바꾼다 (결정적)', () => {
  it('2장에서 고개를 들었으면 6장 논증이 한 라운드 더 (뒤섞인 카드), 아니면 넷 (+ 라운드마다 「어째서냐」 까닭 카드)', () => {
    const base = 4; // 위젯 단계 = 물음 수 (원소 카드와 「어째서냐」 까닭 카드는 한 물음)
    for (const [i, rounds] of [[0, base], [1, base + 1], [2, base]] as const) {
      const picks = allPicks(0); picks.set('bow_nimrod', tag('bow_nimrod', i));
      const s = setupChapter(6, picks);
      advanceUntil(s, () => activeKits().focus !== null);
      const kit = activeKits().focus! as Kit;
      expect(kit.state.steps, `bow_nimrod ${i}`).toBe(rounds);
      expect((kit as unknown as { roundCount: number }).roundCount).toBe(rounds === base + 1 ? 4 + REASONS.length + 1 : 4 + REASONS.length);
      // 물음은 대사 창이 아니라 위젯의 물음 칸 (명세 prompts)
      expect(kit.state.label).toBe(getChapterSpec(6)!.kit.find((k) => k.id === 'element_cards')!.prompts![0].text);
      expect(kit.state.asker).toBe('니므롯');
      const kc = kit as unknown as { correctIndex: number; roundIndex: number };
      const asks: string[] = [];
      tickBook1Kits(DT, 0, 0, false);
      for (let f = 0; f < 50 && !kit.done; f++) { asks.push(kit.state.label); kitKey(`Digit${kc.correctIndex + 1}`, true); tickBook1Kits(DT, 0, 0, false); }
      expect(asks.includes(SINGLED_OUT.ask.text), `bow_nimrod ${i}`).toBe(rounds === base + 1);
      expect(asks.includes(REASONS[0].ask)).toBe(true);
      playChapter(s);
      expect(s.played.completed).toBe(1);
      expect(s.played.lines.some((l) => l.includes(SINGLED_OUT.ask.text))).toBe(false);
      expect(s.played.lines.some((l) => l.includes(SINGLED_OUT.answer.text)), `bow_nimrod ${i}`).toBe(rounds === base + 1);
    }
  });
  it('10장 복수 다짐이면 11장 추격이 먼 덤불까지 횃불 하나 더 (긴 길), 다른 갈래면 가까운 덤불 (짧은 길)', () => {
    const a = stageManager().loadStage('esau_field').esauFieldDetails!.anchors;
    const cones = ch11Cones(a);
    const long = chaseRoute(true, a.hideSpots, cones), short = chaseRoute(false, a.hideSpots, cones);
    expect(long.long).toBe(true); expect(short.long).toBe(false);
    expect([long.bush.x, long.bush.z]).toEqual([a.hideSpots[2].x, a.hideSpots[2].z]);
    expect([short.bush.x, short.bush.z]).toEqual([a.hideSpots[1].x, a.hideSpots[1].z]);
    expect(long.legA.length).toBe(short.legA.length + 1);
    const d = (p: { x: number; z: number }): number => Math.hypot(p.x - a.ambushBush.x, p.z - a.ambushBush.z);
    expect(d(long.bush)).toBeGreaterThan(d(short.bush));
    for (const [i, bush] of [[0, a.hideSpots[2]], [1, a.hideSpots[1]], [2, a.hideSpots[1]]] as const) {
      const picks = allPicks(0); picks.set('esau_heart_2', tag('esau_heart_2', i));
      const s = setupChapter(11, picks);
      const p = s.interactions.get('hide_bush')!.pos();
      expect([p.x, p.z], `esau_heart_2 ${i}`).toEqual([bush.x, bush.z]);
      playChapter(s);
      expect(s.played.completed).toBe(1);
    }
  });
  it('긴 길도 공정하다: 그늘은 늘 시야 밖이고, 쉬어 가며 지나는 길이 있다', () => {
    const st = stageManager().loadStage('esau_field');
    const a = st.esauFieldDetails!.anchors;
    const route = chaseRoute(true, a.hideSpots, ch11Cones(a));
    for (const h of a.hideSpots) for (let t = 0; t < 80; t += 0.2) for (const c of [...route.legA, ...route.legB]) expect(PatrolStealth.inCone(c, h.x, h.z, t)).toBe(false);
    expect(route.legA.some((c) => PatrolStealth.inCone(c, a.ambushBush.x, a.ambushBush.z, 0))).toBe(false);
    const t1 = earliestSafeArrival(st.col!, st.bounds, a.ambushBush, route.bush, 1.4, route.legA, a.hideSpots, 3.6);
    expect(t1).toBeGreaterThan(0); expect(t1).toBeLessThan(60);
    const t2 = earliestSafeArrival(st.col!, st.bounds, route.bush, a.exitToJacob, 2.6, route.legB, a.hideSpots, 3.6 * 0.9);
    expect(t2).toBeGreaterThan(0); expect(t2).toBeLessThan(90);
  });
});

describe('글 겹침: 결과·자막 전에 쌓인 대사를 비운다', () => {
  it('모든 장·세 갈래에서 컷신이 시작될 때 대사 패널에 남은 줄이 없고, 거둔 줄은 빠지지 않는다', () => {
    for (const mode of [0, 1, 2]) {
      for (let ch = 0; ch < 13; ch++) {
        const s = setupChapter(ch, allPicks(mode), (_id, n) => Math.min(mode, n - 1));
        playChapter(s);
        expect(s.played.completed, `${ch}장`).toBe(1);
        for (const p of s.played.pendingAtCut) expect(p.pending, `${ch}장 ${p.tag}`).toBe(0);
      }
    }
  });
  it('4장 별의 줄은 결과 장면의 첫 자막, 10장 star_answer 회수는 불을 살리는 동안 (곁에 앉기 대사는 니므롯 이야기로 끝)', () => {
    const s4 = setupChapter(4, allPicks(0));
    playChapter(s4);
    expect(s4.played.cutTags).toContain('book1_result_4');
    const s10 = setupChapter(10, allPicks(0));
    s10.interactions.get('revive_fire')!.act();
    const star = CHOICE_LEDGER.find((c) => c.id === 'star_answer')!;
    const recall = (star.payoffs.find((p) => p.chapter === 10)!.lines as Record<string, Array<{ text: string }>>)[tag('star_answer', 0)][0].text;
    expect(s10.played.lines.some((l) => l.includes(recall))).toBe(true);
    const talk = getChapterSpec(10)!.interactions.find((i) => i.id === 'fire_talk')!;
    playChapter(s10);
    const iTalkEnd = s10.played.lines.findIndex((l) => l.includes(talk.lines[talk.lines.length - 1].text));
    const iRecall = s10.played.lines.findIndex((l) => l.includes(recall));
    expect(iRecall).toBeLessThan(iTalkEnd);
  });
});

/** 시간 확장 탐색 (tests/book1Stages 와 같은 모델): 시야 밖·그늘 안으로만 걸어 목표에 닿는 가장 이른 시각, 못 가면 -1 */
type ColLike = { blocked(x: number, z: number, r: number): boolean };
function earliestSafeArrival(col: ColLike, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, start: { x: number; z: number }, goal: { x: number; z: number }, goalR: number, cones: VisionCone[], hide: Array<{ x: number; z: number; r: number }>, speed: number): number {
  const C = 0.5, dt = 0.25, x0 = bounds.minX, z0 = bounds.minZ;
  const W = Math.ceil((bounds.maxX - x0) / C) + 1, H = Math.ceil((bounds.maxZ - z0) / C) + 1;
  const free = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = col.blocked(x0 + i * C, z0 + j * C, 0.3) ? 0 : 1;
  const hidden = (x: number, z: number): boolean => hide.some((h) => (x - h.x) ** 2 + (z - h.z) ** 2 <= h.r * h.r);
  let cur = new Uint8Array(W * H);
  cur[Math.round((start.z - z0) / C) * W + Math.round((start.x - x0) / C)] = 1;
  const reach = Math.max(1, Math.floor(speed * dt / C));
  for (let k = 1; k * dt <= 120; k++) {
    const t = k * dt, nxt = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!cur[j * W + i]) continue;
      for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H || !free[nj * W + ni] || nxt[nj * W + ni]) continue;
        const x = x0 + ni * C, z = z0 + nj * C;
        if (!hidden(x, z) && cones.some((c) => PatrolStealth.inCone(c, x, z, t))) continue;
        nxt[nj * W + ni] = 1;
        if ((x - goal.x) ** 2 + (z - goal.z) ** 2 <= goalR * goalR) return t;
      }
    }
    cur = nxt;
  }
  return -1;
}
