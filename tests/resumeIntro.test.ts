/**
 * 이어하기(S8, WP1): 장 진행 기록이 있으면 장 도입(연출·막간·인트로)을 건너뛰고
 * 「이어서 — 장 제목 / 지금 할 일」 카드(2초, 기존 대사 토스트)를 띄운다. 기록이 없으면 예전처럼.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { createChapterFlow } from '../src/game/chapterFlow';
import { createGameState } from '../src/game/gameState';
import { ChapterLog, serializeLog, type LogEntry } from '../src/game/chapterLog';
import { currentTask, hasChapterProgress, resumeCardText, resumeFromSave, RESUME_CARD_SEC } from '../src/game/saveSession';
import { runKit, activeKits, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { cancelTimers } from '../src/game/timers';
import { BOOKS } from '../src/data/books';
import type { Step } from '../src/systems/cutscene/cutscene';
import type { SaveData } from '../src/systems/save';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
function makeHud(): any {
  const toasts: Array<{ key: string; text: string; life?: number }> = [];
  const store: Record<string | symbol, unknown> = {
    toasts,
    toast: (key: string, _i: unknown, text: string, _c?: number, life?: number) => { toasts.push({ key, text, life }); },
    codex: { open: false, entries: [] }, chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 },
    pauseMenu: { open: false }, help: { open: false }, choice: null,
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}

function saveWith(book: number, chapter: number, entries: LogEntry[]): SaveData {
  return { version: 1, savedAt: 1, playSeconds: 300, story: { book, chapter, flags: { ['chlog:' + serializeLog(book, chapter, entries)]: true } }, player: { x: 1, z: 2 } } as SaveData;
}

function boot(saved: SaveData, resume: boolean) {
  const sm = new StageManager(new THREE.Scene());
  const played: Array<string | undefined> = [];
  const state = createGameState(saved);
  const hud = makeHud();
  const interactions = new Interactions();
  const log = new ChapterLog();
  interactions.onAct = (id) => log.recordAct(id);
  const player = { root: new THREE.Object3D(), face: () => undefined };
  const flow = createChapterFlow({
    state, hasSave: true, hud, audio: noop(), crowd: noop(), particles: noop(), interactions,
    cutscene: { running: false, tag: '', abort: () => undefined, play(_s: Step[], onDone?: () => void, tag?: string) { played.push(tag); if (!tag?.startsWith('staging_')) onDone?.(); } } as any,
    cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => undefined } as any,
    stageManager: sm, player: player as any, chapterLog: log, sceneCtx: { ...noop(), stageManager: sm, player, hud, audio: noop(), particles: noop(), renderer: noop(), setCameraFocus: () => undefined },
    applyAtmosphere: () => undefined, setHero: () => undefined,
    resumeWithProgress: resume,
  });
  flow.loadChapter(state.book, state.chapter);
  return { sm, played, state, hud, interactions, log, player, flow };
}

afterEach(() => { cancelTimers(); });

describe('이어하기: 진행 기록 판별과 카드 문구', () => {
  it('hasChapterProgress: 같은 권·장의 기록이 1개 이상일 때만', () => {
    expect(hasChapterProgress(saveWith(1, 3, [{ k: 'a', id: 'npc_terah' }]), 1, 3)).toBe(true);
    expect(hasChapterProgress(saveWith(1, 3, []), 1, 3)).toBe(false);
    expect(hasChapterProgress(saveWith(1, 3, [{ k: 'a', id: 'npc_terah' }]), 1, 4)).toBe(false);
    expect(hasChapterProgress(null, 1, 3)).toBe(false);
  });

  it('currentTask: 아직 안 한 첫 항목, 없으면 마지막 줄', () => {
    expect(currentTask('우상 공방\n☑ 데라와 이야기\n☐ 손님 맞기\n☐ 끌 들기')).toBe('손님 맞기');
    expect(currentTask('한 줄 목표')).toBe('한 줄 목표');
    expect(currentTask(null)).toBe('');
    expect(resumeCardText('제2장 · 우상 공방', '손님 맞기')).toBe('이어서 — 제2장 · 우상 공방\n손님 맞기');
  });
});

describe('이어하기: 장 도입을 건너뛴다', () => {
  it('1권 4장(우상 공방) 진행 기록이 있으면 연출 없이 곧바로 행동이 걸리고, 「이어서」 카드가 2초 뜬다', () => {
    const saved = saveWith(1, 3, [{ k: 'a', id: 'npc_terah' }]);
    const b = boot(saved, true);
    expect(b.played, '도입 연출이 재생되지 않는다').toEqual([]);
    expect(b.interactions.size).toBeGreaterThan(0);
    resumeFromSave(saved, b.state, b.player as any, b.interactions, b.log, b.hud);
    const card = b.hud.toasts.find((t: { key: string }) => t.key === 'resume-card');
    expect(card).toBeTruthy();
    expect(card.life).toBe(RESUME_CARD_SEC);
    expect(card.text.startsWith(`이어서 — ${BOOKS[1].chapters[3].title}`)).toBe(true);
    expect(b.hud.toasts.some((t: { key: string }) => t.key === 'load'), '예전 이어하기 토스트와 겹치지 않는다').toBe(false);
    expect([b.player.root.position.x, b.player.root.position.z]).toEqual([1, 2]);
  });

  it('진행 기록이 없으면 예전처럼 도입 연출을 재생하고 카드 없이 처음부터', () => {
    const saved = saveWith(1, 3, []);
    const b = boot(saved, false);
    expect(b.played).toContain('staging_1_3');
    resumeFromSave(saved, b.state, b.player as any, b.interactions, b.log, b.hud);
    expect(b.hud.toasts.some((t: { key: string }) => t.key === 'resume-card')).toBe(false);
    expect(b.hud.toasts.some((t: { key: string }) => t.key === 'load')).toBe(true);
  });

  it('8장(막간이 있는 장)을 이어하면 장막 막간 없이 우르 본 무대에 선다', () => {
    const saved = saveWith(1, 8, [{ k: 'a', id: 'x' }]);
    const b = boot(saved, true);
    expect(b.sm.stage?.id).toBe('ur_workshop');
    expect(b.played).toEqual([]);
  });

  it('2권: 액션 모듈이 거는 도입 연출(staging_*)도 첫 불러오기에서만 건너뛴다', () => {
    const saved = saveWith(2, 2, [{ k: 'a', id: 'x' }]);
    const b = boot(saved, true);
    expect(b.played.filter((t) => t?.startsWith('staging_'))).toEqual([]);
    b.flow.loadChapter(2, 3); // 다음 장은 평소대로
    expect(b.played).toContain('staging_2_3');
  });
});

describe('이어하기: 카드가 kit 위젯에 가리지 않는다', () => {
  it('카드가 떠 있는 동안 hud.minigame 은 null, 카드가 끝나면 위젯이 나타난다', () => {
    stopAllKits();
    const saved = saveWith(1, 3, [{ k: 'a', id: 'npc_terah' }]);
    const b = boot(saved, true);
    const hud: any = { minigame: null, activeDialogue: null };
    const owner = new Interactions();
    const sentinel: any = { id: 'kit_sentinel', act() {} };
    owner.add(sentinel);
    const kit: any = { running: false, done: false, state: { kind: 'hold' }, start() { this.running = true; }, update() {} };
    runKit(kit, {}, { hud, player: null, owner, sentinel });
    expect(hud.minigame).toBe(kit.state);
    hud.activeDialogue = { text: 'card' }; // resumeFromSave 의 카드
    const rh: any = b.hud; // 카드 토스트는 makeHud 가 기록
    resumeFromSave(saved, b.state, b.player as any, b.interactions, b.log, rh);
    expect(rh.toasts.some((t: { key: string }) => t.key === 'resume-card')).toBe(true);
    expect(hud.minigame, '카드 직후 위젯은 내려간다').toBeNull();
    tickBook1Kits(0.016, 0, 0, false);
    tickBook1Kits(0.016, 0, 0, false);
    expect(hud.minigame, '카드가 떠 있는 동안 계속 숨김').toBeNull();
    hud.activeDialogue = null; // 카드 끝
    tickBook1Kits(0.016, 0, 0, false);
    expect(hud.minigame).toBe(kit.state);
    expect(activeKits().focus).toBe(kit);
    stopAllKits();
  });
});
