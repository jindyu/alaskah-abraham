/**
 * 액자 구조(WP1): 시간층 색 보정·배지(층이 바뀔 때만), 전환 연출, 8장 막간 → 본 무대, 장 끝 다리 대사, 1권 연출 무대 = 명세 무대.
 */
import { describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { createChapterFlow, OUTRO_TAG } from '../src/game/chapterFlow';
import { createGameState } from '../src/game/gameState';
import { ChapterLog } from '../src/game/chapterLog';
import { getChapterContext, BOOK1_CHAPTER_STAGES } from '../src/systems/story';
import { getBook1Spec, getChapterSpec } from '../src/data/chapterSpec/schema';
import { STAGING } from '../src/systems/scenes/staging/chapterStaging';
import {
  FrameNarrative, createFrameTransition, createOutroBridgeSteps, createPreludeSteps, entryLayer, exitLayer, layerBadge, registerPreludeHook,
} from '../src/systems/scenes/frame';
import type { Step } from '../src/systems/cutscene/cutscene';
import type { ProtagonistId } from '../src/entities/cast';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    badges: [] as string[], headers: [] as string[],
    showFrameBadge(t: string) { (store.badges as string[]).push(t); },
    backlogHeader(t: string) { (store.headers as string[]).push(t); },
    codex: { open: false, entries: [] }, chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 },
    pauseMenu: { open: false }, help: { open: false }, choice: null, cinematicTitle: null,
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}
function makeRenderer() {
  const grades: Array<[string, number]> = [];
  return { grades, setGradePreset: (n: string, f = 0) => { grades.push([n, f]); }, setTilt: () => undefined, resetTilt: () => undefined };
}

/** 단계를 끝까지 돈다: do 실행, animate 는 0·0.5·1 */
function run(steps: Step[]): string[] {
  const caps: string[] = [];
  for (const s of steps as Array<Record<string, any>>) {
    if (typeof s.do === 'function') s.do();
    else if (typeof s.animate === 'number') { s.frame(0); s.frame(0.5); s.frame(1); }
    else if (typeof s.caption === 'string') caps.push(s.caption);
  }
  return caps;
}

describe('시간층 색 보정과 배지', () => {
  it('장을 차례로 지나면 배지는 층이 바뀌거나 같은 층에서 자리가 바뀔 때만 뜨고(그 장의 frameBadge), 색 보정은 장마다 입힌다', () => {
    const hud = makeHud();
    const r = makeRenderer();
    const f = new FrameNarrative({ renderer: r, hud });
    const changedAt: number[] = [];
    const badgeAt: number[] = [];
    for (let ch = 0; ch < 13; ch++) {
      const res = f.enterChapter(1, ch, { instant: ch === 0 });
      if (res.changed) changedAt.push(ch);
      if (res.badge) badgeAt.push(ch);
      if (ch === 8) { expect(f.layer, '8장은 장막 막간(현재)으로 들어선다').toBe('present'); f.shift('memory'); }
    }
    // 0 현재 · 1 전설 · 2 기억 · 8 막간(현재) · 10 현재 — 3~7, 9, 11, 12 는 같은 층
    expect(changedAt).toEqual([0, 1, 2, 8, 10]);
    // 같은 층이라도 자리가 바뀌면(9 하란 · 11 들판 · 12 야곱의 장막) 그 장의 배지 — 장막 배지가 남지 않는다
    expect(badgeAt).toEqual([0, 1, 2, 8, 9, 10, 11, 12]);
    const b = (ch: number) => getChapterSpec(ch)!.frameBadge.ko;
    expect(hud.badges).toEqual([
      b(0), b(1), b(2),
      b(0), b(8), // 8장 막간(장막, 현재) → 본 무대(기억)
      b(9), b(10), b(11), b(12),
    ]);
    expect(b(11)).not.toBe(b(0));
    expect(b(12)).not.toBe(b(0));
    expect(r.grades.length).toBe(13 + 1);
    expect(r.grades[0]).toEqual(['present', 0]); // 판을 연 첫 불러오기는 바로
    expect(r.grades[1][1]).toBeGreaterThan(0); // 이후는 짧게 넘어간다
  });

  it('같은 층으로 shift 하면 아무것도 하지 않고, 다른 권은 보정을 끈다', () => {
    const hud = makeHud();
    const r = makeRenderer();
    const f = new FrameNarrative({ renderer: r, hud });
    f.enterChapter(1, 3);
    expect(f.shift('memory')).toBe(false);
    expect(f.shift('present')).toBe(true);
    f.enterChapter(2, 0);
    expect(f.layer).toBeNull();
    expect(r.grades[r.grades.length - 1][0]).toBe('none');
  });

  it('0장 모래판(전설)·1장 결과(현재)의 층 바꿈과 배지 문구는 명세에서 읽는다', () => {
    const c0 = getChapterSpec(0)!, c1 = getChapterSpec(1)!, c8 = getChapterSpec(8)!;
    expect(exitLayer(c0)).toBe('legend');
    expect(exitLayer(c1)).toBe('present');
    expect(entryLayer(c8)).toBe('present');
    expect(layerBadge('legend', c0).ko).toBe(c1.frameBadge.ko);
  });

  it('테스트 대역처럼 renderer·hud 가 없어도 터지지 않는다', () => {
    const f = new FrameNarrative({});
    expect(() => { f.enterChapter(1, 0); f.shift('legend'); f.reset(); }).not.toThrow();
  });
});

describe('전환 연출 createFrameTransition', () => {
  const ctx = () => {
    const emits: string[] = [];
    const sfx: string[] = [];
    const r = makeRenderer();
    const hud = makeHud();
    const c: any = {
      renderer: r, hud, audio: { playSfx: (k: string) => sfx.push(k) },
      particles: { emit: (k: string) => { emits.push(k); } },
      player: { root: new THREE.Object3D() }, setCameraFocus: () => undefined,
    };
    return { c, emits, sfx, r, hud };
  };

  it('같은 층이거나 처음(from 없음)이면 단계가 없다', () => {
    const { c } = ctx();
    expect(createFrameTransition(c, null, 'memory')).toEqual([]);
    expect(createFrameTransition(c, 'memory', 'memory')).toEqual([]);
  });

  it('현재 → 기억: 불꽃이 피어오르고 ~0.8초 디졸브로 기억 보정, 회상 제목 카드가 떴다 걷힌다', () => {
    const { c, emits, sfx, r, hud } = ctx();
    const steps = createFrameTransition(c, 'present', 'memory');
    const titles: Array<string | null> = [];
    for (const s of steps as Array<Record<string, any>>) {
      if (typeof s.do === 'function') { s.do(); titles.push(hud.cinematicTitle); }
      else if (typeof s.animate === 'number') { expect(s.animate).toBeCloseTo(0.8); s.frame(0); s.frame(0.5); s.frame(1); }
    }
    expect(emits.every((k) => k === 'embers') && emits.length > 2).toBe(true);
    expect(sfx).toContain('fire_burst');
    expect(r.grades.map((g) => g[0])).toEqual(['present', 'memory']);
    expect(titles).toContain('아브라함의 기억 · 갈대아 우르');
    expect(hud.cinematicTitle).toBeNull();
  });

  it('기억 → 현재: 채도가 빠지고 연기, 화로 탁 소리와 함께 현재로 컷', () => {
    const { c, emits, sfx, r } = ctx();
    run(createFrameTransition(c, 'memory', 'present'));
    expect(emits).toContain('altar_smoke');
    expect(sfx).toEqual(['kindling_fire']);
    expect(r.grades[r.grades.length - 1]).toEqual(['present', 0]);
  });
});

/** 실제 무대 위의 장 흐름 (컷신은 단계를 모아 두기만) */
function flowHarness(opts: { resume?: boolean } = {}) {
  const sm = new StageManager(new THREE.Scene());
  const played: Array<{ steps: Step[]; onDone?: () => void; tag?: string }> = [];
  const heroes: ProtagonistId[] = [];
  const state = createGameState(null);
  state.playSeconds = 30;
  const hud = makeHud();
  const interactions = new Interactions();
  const r = makeRenderer();
  const sceneCtx: any = { renderer: r, hud, audio: noop(), particles: noop(), player: { root: new THREE.Object3D(), face: () => undefined }, stageManager: sm, setCameraFocus: () => undefined };
  const flow = createChapterFlow({
    state, hasSave: true, hud, audio: noop(), crowd: noop(), particles: noop(), interactions,
    cutscene: { running: false, tag: '', abort: () => undefined, play(steps: Step[], onDone?: () => void, tag?: string) { played.push({ steps, onDone, tag }); } } as any,
    cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => undefined } as any,
    stageManager: sm, player: sceneCtx.player, chapterLog: new ChapterLog(), sceneCtx,
    applyAtmosphere: () => undefined, setHero: (h) => { heroes.push(h); state.hero = h; },
    resumeWithProgress: opts.resume,
  });
  return { sm, played, heroes, state, hud, interactions, flow, r };
}

describe('8장 막간 → 본 무대', () => {
  it('장막에서 에서로 막간을 읽은 뒤, 우르 밤거리로 옮겨 아브람으로 행동을 걸고 본 무대 연출을 잇는다', () => {
    const h = flowHarness();
    h.flow.loadChapter(1, 8);
    expect(h.sm.stage?.id).toBe('abraham_tent');
    expect(h.state.hero).toBe('esau');
    expect(h.interactions.size, '막간 동안은 본 무대 행동이 걸리지 않는다').toBe(0);
    const p = h.played.find((x) => x.tag === 'staging_1_8')!;
    expect(p).toBeTruthy();
    const caps = run(p.steps);
    const spec = getChapterSpec(8)!;
    expect(caps.slice(0, spec.prelude!.length)).toEqual(spec.prelude!.map((b) => b.text));
    expect(h.sm.stage?.id).toBe('ur_workshop');
    expect(h.state.hero).toBe('abram_young');
    expect(h.interactions.size).toBeGreaterThan(0);
    expect(caps.length).toBeGreaterThan(spec.prelude!.length); // 본 무대 연출
    expect(h.hud.badges[h.hud.badges.length - 1]).toBe('아브라함의 기억 · 갈대아 우르');
  });

  it('막간 단계는 출처를 자막에 싣고, 등록된 막간 훅(WP5 선택)을 끼운다', () => {
    const sm = new StageManager(new THREE.Scene());
    sm.loadStage('abraham_tent');
    const c: any = { stageManager: sm, setCameraFocus: () => undefined, player: { root: new THREE.Object3D() } };
    const spec = getChapterSpec(8)!;
    registerPreludeHook(8, () => [{ caption: '훅' }]);
    try {
      const steps = createPreludeSteps(c, spec) as Array<Record<string, any>>;
      expect(steps.filter((s) => s.caption && s.caption !== '훅').every((s) => s.src)).toBe(true);
      expect(steps[steps.length - 1].caption).toBe('훅');
    } finally { registerPreludeHook(8, null); }
  });
});

describe('장 끝 다리 대사 (outroBridge)', () => {
  it('2장(바벨탑)을 마치면 다리 대사를 읽힌 뒤 다음 장으로, 다리 대사가 없는 장은 곧바로', () => {
    const h = flowHarness();
    h.flow.loadChapter(1, 1);
    h.flow.advanceChapter();
    const bridge = h.played.find((p) => p.tag === OUTRO_TAG)!;
    expect(bridge).toBeTruthy();
    expect(run(bridge.steps)).toEqual(getChapterSpec(1)!.outroBridge!.map((b) => b.text));
    expect(h.state.chapter, '다리 대사 중에는 아직 그 장').toBe(1);
    bridge.onDone!();
    expect(h.state.chapter).toBe(2);
    h.played.length = 0;
    h.flow.advanceChapter(); // 2 → 3 (다리 대사 없음)
    expect(h.played.some((p) => p.tag === OUTRO_TAG)).toBe(false);
    expect(h.state.chapter).toBe(3);
    expect(createOutroBridgeSteps(getChapterSpec(2))).toEqual([]);
  });

  it('층이 바뀌는 장 진입은 전환 연출을 도입 연출 앞에 붙이고, 장마다 대사 기록 머리글을 넣는다', () => {
    const h = flowHarness();
    h.flow.loadChapter(1, 9);
    h.flow.loadChapter(1, 10); // 기억 → 현재
    const p = h.played.find((x) => x.tag === 'staging_1_10')!;
    h.r.grades.length = 0;
    run(p.steps.slice(0, 4));
    expect(h.r.grades.map((g) => g[0])).toContain('present');
    expect(h.hud.headers.length).toBe(2);
  });
});

describe('1권 무대 표는 장 명세 한 곳에서', () => {
  it('story.ts 의 무대·주인공·목표가 명세와 같고, 1권 연출(staging)의 무대도 명세 무대다', () => {
    for (const c of getBook1Spec().chapters) {
      const ctx = getChapterContext(1, c.chapter);
      expect(ctx.stageId, `${c.chapter}장`).toBe(c.stage);
      expect(ctx.hero).toBe(c.hero);
      expect(ctx.defaultGoal).toBe(c.goal.ko);
      expect(BOOK1_CHAPTER_STAGES[c.chapter]).toBe(c.stage);
    }
    for (const s of STAGING.filter((x) => x.book === 1)) expect(s.stage, `staging 1:${s.chapter}`).toBe(getChapterSpec(s.chapter)!.stage);
  });
});

