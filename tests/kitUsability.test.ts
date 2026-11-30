/**
 * R4-A 입력·사용성: kit 중 대사 자막 배치 · 위젯 안내 줄바꿈 · 계수 덮어쓰기 · 조작 돕기(돕기·자동 넘김) · 동사 효과음 · 일시정지 메뉴 항목.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
  const store = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } };
});

import {
  ASSIST_SKIP_DELAY, kitAssist, kitWidgetCount, nextKitAssist, runKit, setKitAssist, setKitAudio, stopAllKits, tickBook1Kits, kitKey,
} from '../src/systems/actions/book1/kitDriver';
import { TimingBar } from '../src/systems/actions/kit/timingBar';
import { DebateCards } from '../src/systems/actions/kit/debateCards';
import type { Kit, KitOutcome, MinigameState } from '../src/systems/actions/kit/types';
import { drawMinigame, minigameRect, HINT } from '../src/ui/hudMinigame';
import { drawDialogue, CAPTION_GAP } from '../src/ui/hudDialogue';
import { wrapLines } from '../src/ui/wrap';
import { PanelStack } from '../src/game/panels';
import { installMenus } from '../src/game/menus';
import type { AudioManager } from '../src/audio/audioManager';
import type { Cutscene } from '../src/systems/cutscene/cutscene';
import type { CutsceneEngine } from '../src/systems/cutscene/cutsceneEngine';

const DT = 1 / 60;

function fakeHud(w: number, h: number, touch: boolean) {
  const ctx = new Proxy({} as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : () => undefined), set: (t, p, v) => { t[p as string] = v; return true; } });
  const el = (s: string) => ({ s, width: s.length * 7 });
  const drawn: string[] = [];
  const fr = { L: () => 0, T: () => 0, R: () => 0, B: () => 0 };
  return {
    ctx, w, h, cssW: w, cssH: h, cssScale: 1, touch, time: 0, drawn, d: 1, letterbox: 0,
    edge: { left: 0, right: 0, top: 0, bottom: 0 },
    minigame: null as MinigameState | null,
    activeDialogue: null as null | { speaker: string | null; text: string; age: number; life: number },
    dialogueRect: { x: 0, y: 0, w: 0, h: 0 }, promptRect: null, markerFrom: { x: 0, z: 0 },
    project: () => ({ x: w / 2, y: h / 2 }),
    grow: () => 0, panel: () => undefined, frame: () => fr, fillIn: () => undefined,
    put: (e: { s: string }) => { drawn.push(e.s); },
    txt: (s: string) => el(s), tw: (e: { width: number }) => e.width,
    fitTxt: (s: string) => el(s),
    wrapMemo: (s: string, maxW: number, _size: number, maxLines: number) => wrapLines(s, maxW, (x) => x.length * 7, maxLines),
  };
}

/** 장 없이 kit 를 거는 데 쓰는 가짜 상호작용 묶음 */
function env(hud: unknown = null) {
  const sentinel = { id: 'k_done' };
  const owner = { get: (id: string) => (id === sentinel.id ? sentinel : undefined) };
  return { hud: hud as never, player: null, owner: owner as never, sentinel: sentinel as never };
}

function track(k: Kit) {
  const fb: KitOutcome[] = [];
  let skipped: boolean | null = null;
  k.onFeedback = (o) => { fb.push(o); };
  k.onComplete = (r) => { skipped = r.skipped; };
  return { fb, get skipped() { return skipped; } };
}

beforeEach(() => { setKitAssist('off'); setKitAudio(null); });
afterEach(() => { stopAllKits(); setKitAssist('off'); setKitAudio(null); });

describe('kit 중 대사는 위젯 위의 자막', () => {
  for (const [w, h, touch] of [[960, 600, false], [560, 1212, true], [360, 640, true]] as const) {
    it(`${w}x${h}: 대사 패널은 위젯 위에 있고 위젯(안내 줄 포함)을 덮지 않는다`, () => {
      const hud = fakeHud(w, h, touch);
      const k = new TimingBar({ label: '쌓다', steps: 10 });
      k.start();
      hud.minigame = k.state;
      drawMinigame(hud as never, k.state);
      hud.activeDialogue = { speaker: null, text: '더 높이! 하늘 끝까지 쌓아라, 내 이름이 별에 닿도록. 누구도 이 탑을 넘지 못하리라.', age: 1, life: 6 };
      drawDialogue(hud as never, 0);
      const d = hud.dialogueRect, m = minigameRect;
      expect(d.h).toBeGreaterThan(0);
      expect(d.y + d.h).toBeLessThanOrEqual(m.y - CAPTION_GAP + 0.001);
      expect(d.y).toBeGreaterThanOrEqual(0);
    });
  }
  it('위젯이 없으면 예전 자리 (자막 규칙을 쓰지 않는다)', () => {
    const hud = fakeHud(960, 600, false);
    hud.activeDialogue = { speaker: null, text: '아브람아.', age: 1, life: 3 };
    drawDialogue(hud as never, 0);
    expect(hud.dialogueRect.y).toBeGreaterThan(300);
  });
});

describe('위젯 조작 안내는 자르지 않고 두 줄까지 접는다', () => {
  it('좁은 세로 화면의 긴 터치 안내가 말줄임 없이 다 그려진다', () => {
    const hud = fakeHud(300, 640, true);
    const k = new TimingBar({ label: '쌓다', steps: 3 });
    k.start();
    drawMinigame(hud as never, k.state);
    const want = HINT.timing[1].replace(/\s+/g, '');
    const got = hud.drawn.filter((s) => want.includes(s.replace(/\s+/g, '')) && s.trim().length > 0).join('').replace(/\s+/g, '');
    expect(got).toBe(want);
    expect(hud.drawn.some((s) => s.includes('…'))).toBe(false);
  });
});

describe('위젯 계수를 목표 패널과 맞춘다 (KitRunOpts.count/countOf)', () => {
  it('까닭 라운드를 더한 8단계 카드도 위젯은 목표와 같은 0/4 를 그린다', () => {
    const rounds = Array.from({ length: 8 }, () => ({ cards: ['a', 'b'], correct: 0 }));
    const k = new DebateCards({ label: '논증', rounds });
    let goal = 0;
    runKit(k, { count: () => goal, countOf: () => 4 }, env());
    const out = { n: -1, of: -1 };
    expect(kitWidgetCount(out)).toBe(true);
    expect(out).toEqual({ n: 0, of: 4 });
    const hud = fakeHud(960, 600, false);
    drawMinigame(hud as never, k.state);
    expect(hud.drawn).toContain('0/4');
    expect(hud.drawn).not.toContain('0/8');
    goal = 2;
    hud.drawn.length = 0;
    drawMinigame(hud as never, k.state);
    expect(hud.drawn).toContain('2/4');
    stopAllKits();
    expect(kitWidgetCount(out)).toBe(false);
  });
});

describe('조작 돕기', () => {
  it('끔 → 돕기 → 자동 넘김 → 끔, 브라우저 저장소에 기억한다', () => {
    expect(kitAssist()).toBe('off');
    expect(nextKitAssist('off')).toBe('assist');
    expect(nextKitAssist('assist')).toBe('skip');
    expect(nextKitAssist('skip')).toBe('off');
    setKitAssist('assist');
    expect(localStorage.getItem('abraham.kitassist.v1')).toBe('assist');
  });
  it('돕기: 금빛 구간이 넓어지고 표식이 느려진다 (kit 가 구간을 다시 정해도 다시 넓힌다)', () => {
    const plain = new TimingBar({ label: 'x', steps: 3, zoneStart: 0.4, zoneEnd: 0.6, period: 2 });
    runKit(plain, {}, env());
    tickBook1Kits(DT, 0, 0, false); // 무장
    for (let i = 0; i < 10; i++) tickBook1Kits(DT, 0, 0, false);
    const plainMarker = plain.state.marker;
    stopAllKits();
    setKitAssist('assist');
    const k = new TimingBar({ label: 'x', steps: 3, zoneStart: 0.4, zoneEnd: 0.6, period: 2 });
    runKit(k, {}, env());
    tickBook1Kits(DT, 0, 0, false);
    for (let i = 0; i < 10; i++) tickBook1Kits(DT, 0, 0, false);
    expect(k.state.zoneEnd - k.state.zoneStart).toBeCloseTo(0.3, 5);
    expect((k.state.zoneStart + k.state.zoneEnd) / 2).toBeCloseTo(0.5, 5);
    expect(k.state.marker).toBeLessThan(plainMarker);
    // 장 논리가 구간을 좁히면 (1장 단이 오를수록) 그 구간을 다시 넓힌다
    k.state.zoneStart = 0.45; k.state.zoneEnd = 0.55;
    tickBook1Kits(DT, 0, 0, false);
    expect(k.state.zoneEnd - k.state.zoneStart).toBeCloseTo(0.18, 5);
  });
  it('자동 넘김: 잠깐 보인 뒤 skipped 로 끝나고, 장 feedback 에는 skip 이 가지 않는다', () => {
    setKitAssist('skip');
    const k = new TimingBar({ label: 'x', steps: 3 });
    const t = track(k);
    runKit(k, {}, env());
    tickBook1Kits(DT, 0, 0, false);
    expect(k.done).toBe(false);
    for (let i = 0; i < Math.ceil(ASSIST_SKIP_DELAY / DT) + 2 && !k.done; i++) tickBook1Kits(DT, 0, 0, false);
    expect(k.done).toBe(true);
    expect(t.skipped).toBe(true);
    expect(t.fb).toEqual([]);
  });
});

describe('동사 효과음 (KitRunOpts.hitSfx/missSfx)', () => {
  it('실제 판정에서만 소리를 내고, 장 feedback 도 그대로 불린다 (이어하기 재생은 조용히)', () => {
    const played: string[] = [];
    setKitAudio({ playSfx: (id) => { played.push(id) } });
    const k = new TimingBar({ label: 'x', steps: 5, zoneStart: 0.98, zoneEnd: 1, period: 4 });
    const t = track(k);
    const orig = k.onFeedback;
    runKit(k, { hitSfx: 'stone_altar_stack', missSfx: 'tower_crack' }, env());
    tickBook1Kits(DT, 0, 0, false); // 무장
    for (let i = 0; i < 5; i++) tickBook1Kits(DT, 0, 0, false);
    kitKey('KeyE', true); tickBook1Kits(DT, 0, 0, false); kitKey('KeyE', false);
    expect(t.fb).toEqual(['miss']);
    expect(played).toEqual(['tower_crack']);
    k.replay(['success'], true);
    expect(t.fb).toEqual(['miss', 'success']);
    expect(played).toEqual(['tower_crack']);
    // 자리에서 내리면 원래 feedback 으로 돌아간다
    stopAllKits();
    expect(k.onFeedback).toBe(orig);
  });
});

describe('일시정지 메뉴 「조작 돕기」', () => {
  it('일곱째 항목을 고를 때마다 끔 → 돕기 → 자동 넘김 → 끔, 뒤 항목 번호는 하나씩 밀린다', () => {
    const toast = vi.fn();
    const hud: Record<string, unknown> = {
      choice: null, chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 }, pauseMenu: { open: true, selectedItem: 0 },
      help: { open: false }, codex: { open: false, selectedIndex: 0, entries: [] }, backlog: { open: false }, toast,
    };
    installMenus({
      audio: { playSfx: vi.fn() } as unknown as AudioManager, hud: hud as never, panels: new PanelStack(),
      cutscene: { running: false } as unknown as Cutscene, cutsceneEngine: { running: false } as unknown as CutsceneEngine,
      loadChapter: () => undefined, getBook: () => 0, getChapter: () => 0, lifecycle: () => ({}) as never, advance: () => undefined,
    });
    const select = hud.onPauseMenuSelect as (i: number) => void;
    select(7); expect(kitAssist()).toBe('assist');
    select(7); expect(kitAssist()).toBe('skip');
    select(7); expect(kitAssist()).toBe('off');
    expect(toast).toHaveBeenCalledTimes(3);
    select(8); // 이 장 건너뛰기 → 확인 선택지
    expect((hud.choice as { options: unknown[] } | null)?.options.length).toBe(2);
    hud.choice = null; (hud.pauseMenu as { open: boolean }).open = true;
    select(10); // 닫기
    expect((hud.pauseMenu as { open: boolean }).open).toBe(false);
  });
});
