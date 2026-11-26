/**
 * 입력·터치·HUD 사용성 회귀 테스트:
 * 컷신 클릭 넘기기 · C 키 도감 열기/닫기 · 선택지 반복 키 · 긴 선택지 줄바꿈 · 차례 대사 · 목표 핀 우선순위 ·
 * 1권 옥상 부르심 · 우르 밖 미니맵 · 터치 표시 동기화
 */
import { describe, expect, it, vi } from 'vitest';

// HUD 그리기 모듈은 불러올 때 글자판용 캔버스를 만든다 — 노드 환경이라 아무 일도 하지 않는 캔버스로 대신한다
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
import { PanelStack } from '../src/game/panels';
import { installMenus, isChoiceConfirmKey } from '../src/game/menus';
import { bindInput } from '../src/game/input';
import { toggleCodex } from '../src/game/panelToggles';
import { Interactions, type Interactable } from '../src/systems/interaction';
import { findGuidanceTarget, type GuidanceTarget } from '../src/game/guidance';
import { addBeatLoop } from '../src/systems/actions/beatLoop';
import { drawChoicePanel } from '../src/ui/hudDialogue';
import { drawMinimap } from '../src/ui/hudPanels';
import { wrapLines } from '../src/ui/wrap';
import { Hud } from '../src/ui/hud';
import type { AudioManager } from '../src/audio/audioManager';
import type { Cutscene } from '../src/systems/cutscene/cutscene';
import type { CutsceneEngine } from '../src/systems/cutscene/cutsceneEngine';

/** 키 이벤트 흉내 (노드 환경에는 KeyboardEvent 가 없다) */
const key = (code: string, repeat = false): KeyboardEvent => Object.assign(new Event('keydown'), { code, repeat }) as unknown as KeyboardEvent;

function menuHud() {
  return {
    choice: null as null | { prompt: string; options: { text: string }[]; selectedIndex: number; onSelect: (i: number) => void },
    chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 },
    chapterPressIndex: -1,
    pauseMenu: { open: false, selectedItem: 0 },
    help: { open: false },
    codex: { open: false, selectedIndex: 0, entries: [{}, {}] },
    handleChoiceClick: () => true,
    handleChapterSelectClick: () => true,
    handleCodexClick: () => true,
    handleHelpClick: () => true,
    handlePauseMenuClick: () => true,
    handleChapterSelectRelease: () => false,
    toast: () => undefined,
  };
}

function setup(over: { cutsceneRunning?: boolean; engineRunning?: boolean } = {}) {
  const hud = menuHud();
  const panels = new PanelStack();
  const cutscene = { running: !!over.cutsceneRunning, key: vi.fn() };
  const cutsceneEngine = { running: !!over.engineRunning, advance: vi.fn() };
  const audio = { playSfx: vi.fn() } as unknown as AudioManager;
  installMenus({
    audio, hud: hud as never, panels, cutscene: cutscene as unknown as Cutscene, cutsceneEngine: cutsceneEngine as unknown as CutsceneEngine,
    loadChapter: () => undefined, getBook: () => 0, getChapter: () => 0, lifecycle: () => ({}) as never, advance: () => undefined,
  });
  return { hud, panels, cutscene, cutsceneEngine };
}

describe('컷신 대사: 클릭·탭으로 넘긴다', () => {
  it('JSON 컷신(엔진)이 돌면 왼쪽 클릭이 advance 를 부른다', () => {
    const { panels, cutsceneEngine } = setup({ engineRunning: true });
    expect(panels.routePointer({ x: 10, y: 10, kind: 'down', button: 0, dy: 0 })).toBe(true);
    expect(cutsceneEngine.advance).toHaveBeenCalledOnce();
    // 움직임·오른쪽 클릭은 넘기지 않음 (삼키기만)
    panels.routePointer({ x: 10, y: 10, kind: 'move', button: 0, dy: 0 });
    panels.routePointer({ x: 10, y: 10, kind: 'down', button: 2, dy: 0 });
    expect(cutsceneEngine.advance).toHaveBeenCalledOnce();
  });
  it('스크립트 컷신(Cutscene)이 돌면 Space 넘기기로 전달한다', () => {
    const { panels, cutscene, cutsceneEngine } = setup({ cutsceneRunning: true });
    panels.routePointer({ x: 10, y: 10, kind: 'down', button: 0, dy: 0 });
    expect(cutscene.key).toHaveBeenCalledOnce();
    expect(cutscene.key.mock.calls[0][0].code).toBe('Space');
    expect(cutsceneEngine.advance).not.toHaveBeenCalled();
  });
});

describe('선택지: 꾹 누른 결정 키의 반복 입력은 받지 않는다', () => {
  it('반복 E/Enter/숫자는 무시, 새로 누른 E 는 결정', () => {
    const { hud, panels } = setup();
    const got: number[] = [];
    hud.choice = { prompt: 'q', options: [{ text: 'a' }, { text: 'b' }], selectedIndex: 0, onSelect: (i) => got.push(i) };
    expect(panels.routeKey(key('KeyE', true))).toBe(true);
    expect(panels.routeKey(key('Enter', true))).toBe(true);
    expect(panels.routeKey(key('Digit2', true))).toBe(true);
    expect(got).toEqual([]);
    expect(hud.choice).not.toBeNull();
    panels.routeKey(key('ArrowDown', true)); // 이동은 반복 허용
    panels.routeKey(key('KeyE'));
    expect(got).toEqual([1]);
    expect(hud.choice).toBeNull();
  });
  it('결정 키 판정', () => {
    expect(isChoiceConfirmKey('KeyE')).toBe(true);
    expect(isChoiceConfirmKey('Digit1')).toBe(true);
    expect(isChoiceConfirmKey('ArrowDown')).toBe(false);
  });
});

describe('C 키 도감: 한 번 누르면 열리고 다시 누르면 닫힌다 (열자마자 닫히지 않음)', () => {
  it('bindInput 이 열고, 열린 도감 창이 다음 C 로 닫는다', () => {
    const { hud, panels } = setup();
    const target = new EventTarget();
    const fakeHud = { canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }, uiW: 0 };
    bindInput(target as unknown as Window, {
      hud: fakeHud as never, keys: new Set(), panels,
      panelOpen: () => panels.anyOpen(), transitioning: () => false, aim: () => null,
      onActError: () => undefined, openChapterSelect: () => undefined, openPause: () => undefined,
      openCodex: () => { toggleCodex(hud as never, false); },
    });
    target.dispatchEvent(key('KeyC'));
    expect(hud.codex.open).toBe(true);
    target.dispatchEvent(key('KeyC', true)); // 꾹 누름 반복은 닫지도 다시 열지도 않는다
    expect(hud.codex.open).toBe(true);
    target.dispatchEvent(key('KeyC'));
    expect(hud.codex.open).toBe(false);
    target.dispatchEvent(key('KeyC'));
    expect(hud.codex.open).toBe(true);
  });
});

describe('목표 핀: 필수 단계(goal) 표시를 먼저 가리킨다', () => {
  const mk = (id: string, x: number, goal?: Interactable['goal'], label: string | null = id): Interactable => ({
    id, pos: () => ({ x, z: 0 }), height: 1, r: 1, label: () => label, act: () => undefined, goal,
  });
  const out = (): GuidanceTarget => ({ x: 0, z: 0, height: 0, label: '' });
  it('가까운 일반 대상(이미 끝낸 우물 등)보다 먼 goal 대상', () => {
    const i = new Interactions();
    i.add(mk('well_done', 1), mk('next_step', 9, () => true), mk('later', 20, () => false));
    const o = out();
    expect(findGuidanceTarget(i, 0, 0, o)).toBe(true);
    expect(o.label).toBe('next_step');
  });
  it('goal 이어도 지금 할 수 없으면(label null) 건너뛰고, goal 이 없으면 가장 가까운 대상', () => {
    const i = new Interactions();
    i.add(mk('near', 2), mk('locked_goal', 1, true, null), mk('far', 8));
    const o = out();
    findGuidanceTarget(i, 0, 0, o);
    expect(o.label).toBe('near');
  });
});

describe('beatLoop: 선택지 답 대사 뒤에 마무리 대사가 차례로 뜬다', () => {
  it('맞는 답을 고르면 답(reply)은 바로, 마무리 대사는 queue 로', () => {
    const calls: Array<{ k: string; queue: boolean }> = [];
    let cb: ((i: number) => void) | null = null;
    const hud = {
      goal: '', goalProgress: null,
      toast: (k: string, _i: unknown, _m: string, _c?: number, _l?: number, queue = false) => calls.push({ k, queue }),
      showChoice: (_p: string, _o: unknown, f: (i: number) => void) => { cb = f; },
    };
    const interactions = new Interactions();
    addBeatLoop({
      interactions, hud: hud as never, audio: { playVoiceBlip: () => undefined } as never, goalTitle: 't',
      beats: [{ id: 'q', x: 0, z: 0, label: 'Q', toast: 'done', goalItem: 'g', choice: { prompt: 'p', options: [{ text: 'a', reply: 'r', ok: true }] } }],
      finishLabel: 'F', finishX: 0, finishZ: 0, onComplete: () => undefined,
    });
    interactions.get('q')!.act();
    cb!(0);
    expect(calls).toEqual([{ k: 'q_reply', queue: false }, { k: 'q', queue: true }]);
  });
  it('Hud.toast(queue) 는 떠 있는 대사를 덮지 않고, 대사가 끝나면 다음 것을 띄운다', () => {
    const fake = {
      touch: false, activeDialogue: null as null | { text: string }, dialogueQueue: [] as unknown[], toasts: [],
      showDialogue(speaker: string | null, text: string) { fake.activeDialogue = { text }; void speaker; },
    };
    const toast = Hud.prototype.toast;
    toast.call(fake as never, 'a_reply', null, '첫 대사');
    toast.call(fake as never, 'a', null, '둘째 대사', 0, undefined, true);
    expect(fake.activeDialogue!.text).toBe('첫 대사');
    expect(fake.dialogueQueue.length).toBe(1);
    Hud.prototype.nextQueuedDialogue.call(fake as never);
    expect(fake.activeDialogue!.text).toBe('둘째 대사');
    expect(fake.dialogueQueue.length).toBe(0);
    // 떠 있는 대사가 없으면 queue 여도 바로 띄움
    fake.activeDialogue = null;
    toast.call(fake as never, 'b', null, '셋째', 0, undefined, true);
    expect(fake.activeDialogue!.text).toBe('셋째');
  });
});

/** 그리기 함수를 DOM 없이 돌리는 가짜 Hud (글자 폭 = 글자 수 × 7) */
function drawHud(w: number, h: number) {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, p) => (p in t ? t[p as string] : (...a: unknown[]) => { calls.push(`${String(p)}:${a.join(',')}`); }),
    set: (t, p, v) => { t[p as string] = v; if (p === 'fillStyle') calls.push(`fillStyle=${v}`); return true; },
  });
  const el = (s: string) => ({ s, width: s.length * 7, height: 0, getContext: () => ({ getImageData: () => ({ data: [] }) }) });
  const fr = { L: () => 0, T: () => 0, R: () => 0, B: () => 0 };
  return {
    calls,
    hud: {
      ctx, w, h, cssW: w, cssH: h, cssScale: 1, touch: true, dialogue: null, time: 0,
      edge: { left: 0, right: 0, top: 0, bottom: 0 },
      choiceOptionRects: [] as { x: number; y: number; w: number; h: number }[],
      grow: () => 0, panel: () => undefined, frame: () => fr, fillIn: () => undefined, put: () => undefined,
      txt: (s: string) => el(s), tw: (e: { width: number }) => e.width,
      wrapMemo: (s: string, maxW: number, _size: number, maxLines: number) => wrapLines(s, maxW, (x) => x.length * 7, maxLines),
      minimap: { label: '하란', visible: true, showLandmarks: false, playerX: 0, playerZ: 0, playerFacing: 0, targetPin: { x: 100, z: 0 },
        landmarks: [{ x: 1, z: 1, color: '#123456' }] },
    },
  };
}

describe('긴 선택지 답은 폭에 맞춰 줄바꿈하고 카드 높이를 맞춘다', () => {
  it('세로 360px 폭: 긴 답 카드가 더 높고, 클릭 영역은 겹치지 않으며 패널 폭 안', () => {
    const { hud } = drawHud(360, 640);
    const long = '2. "보지도 듣지도 못하는 우상은 헛된 거짓이며, 살아계신 하나님만이 참신이십니다!"';
    drawChoicePanel(hud as never, { prompt: '아버지 데라에게 건넬 대답 (아브람의 선택)', options: [{ text: '짧은 답', badge: '미드라시' }, { text: long, badge: '성경적 직언 선포' }], selectedIndex: 0, onSelect: () => undefined });
    const r = hud.choiceOptionRects;
    expect(r.length).toBe(2);
    expect(r[1].h).toBeGreaterThan(r[0].h);
    expect(r[1].y).toBeGreaterThanOrEqual(r[0].y + r[0].h);
    for (const q of r) { expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x + q.w).toBeLessThanOrEqual(360); }
    // 다시 그려도 같은 사각형 객체를 재사용 (프레임마다 새로 만들지 않음)
    const first = r[0];
    drawChoicePanel(hud as never, { prompt: 'p', options: [{ text: '짧은 답' }, { text: long }], selectedIndex: 1, onSelect: () => undefined });
    expect(hud.choiceOptionRects[0]).toBe(first);
  });
});

describe('미니맵: 우르 밖 무대에서는 우르 랜드마크를 그리지 않는다', () => {
  it('showLandmarks=false 면 랜드마크 색을 쓰지 않는다 / true 면 쓴다', () => {
    const a = drawHud(640, 360);
    drawMinimap(a.hud as never, 10, 10);
    expect(a.calls).not.toContain('fillStyle=#123456');
    expect(a.calls).toContain('fillStyle=#e03030'); // 목표 방향 핀은 그림 (먼 목표는 가장자리에)
    const b = drawHud(640, 360);
    b.hud.minimap.showLandmarks = true;
    drawMinimap(b.hud as never, 10, 10);
    expect(b.calls).toContain('fillStyle=#123456');
  });
});
