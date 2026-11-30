/** 1권 장 논리(WP5): 장마다 명세의 상호작용·kit 를 걸고, 닿을 수 있는 자리에 두고, 선택은 모든 갈래를 고를 수 있으며, 이어하기는 결과를 되살린다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 180000 });

import { Interactions } from '../src/systems/interaction';
import { setupBook1Actions, BOOK1_CHAPTER_STAGES } from '../src/systems/actions/book1Actions';
import { activeKits, stopAllKits, tickBook1Kits, kitKey } from '../src/systems/actions/book1/kitDriver';
import { getBook1Spec, getChapterSpec } from '../src/data/chapterSpec/schema';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { getChapterContext } from '../src/systems/story';
import { BOOKS } from '../src/data/books';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';
import { ChapterLog, wrapCutscene, wrapHud, wrapQuiet } from '../src/game/chapterLog';
import { advanceToInteraction, playChapter, reachable, setupChapter, stageManager, universal } from './book1Harness';

const spec = getBook1Spec();
/** 배치 kit 중 명세의 상호작용이 그대로 그 동작인 것 (5장: 큰 신상에게 도끼 쥐여 주기) */
const IMPLEMENTED_BY: Record<string, string> = { give_axe: 'hand_axe' };
const ids = (i: Interactions): string[] => [...i.values()].map((v) => v.id);
const PICKS_BY_MODE = (mode: number): Map<string, string> => {
  const m = new Map<string, string>();
  for (const c of CHOICE_LEDGER) m.set(c.id, c.options[Math.min(mode, c.options.length - 1)].tag);
  return m;
};

describe('1권 장 논리: 장마다 명세대로 건다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
  afterEach(() => { cancelTimers(); stopAllKits(); vi.useRealTimers(); });

  it('장 → 무대 표가 story.ts·명세와 같고 1권 13장 모두를 덮는다', () => {
    expect(BOOK1_CHAPTER_STAGES).toHaveLength(BOOKS[1].chapters.length);
    BOOK1_CHAPTER_STAGES.forEach((st, ch) => {
      expect(getChapterContext(1, ch).stageId, `1권 ${ch}장`).toBe(st);
      expect(getChapterSpec(ch)!.stage).toBe(st);
    });
  });

  for (let ch = 0; ch < 13; ch++) {
    it(`${ch}장 (${BOOK1_CHAPTER_STAGES[ch]}): 명세의 상호작용·kit 가 모두 걸리고, 자리는 닿을 수 있으며 pos() 는 고정 객체다`, () => {
      // 갈래 셋 모두 (선택에 따라 달라지는 장도 같은 묶음을 건다)
      for (const mode of [0, 1, 2]) {
        const s = setupChapter(ch, PICKS_BY_MODE(mode));
        const got = ids(s.interactions);
        const c = getChapterSpec(ch)!;
        for (const i of c.interactions) expect(got, `${ch}장 상호작용 ${i.id}`).toContain(i.id);
        for (const k of c.kit) {
          const by = IMPLEMENTED_BY[k.id] ?? k.id;
          expect(got.some((id) => id === by || id.startsWith(`${k.id}_`)), `${ch}장 kit ${k.id}`).toBe(true);
        }
        for (const it of s.interactions.values()) {
          expect(it.pos(), it.id).toBe(it.pos());
          const p = it.pos();
          expect(Number.isFinite(p.x) && Number.isFinite(p.z), it.id).toBe(true);
          expect(reachable(s.stage, p, it.r), `${ch}장 ${it.id} @ (${p.x},${p.z}) 가 막힌 곳에 있다`).toBe(true);
        }
      }
    });
  }

  it('상호작용 id 는 장 안에서 겹치지 않는다', () => {
    for (let ch = 0; ch < 13; ch++) {
      const list = ids(setupChapter(ch, new Map()).interactions);
      expect(new Set(list).size, `${ch}장`).toBe(list.length);
    }
  });

  it('장의 무대가 아니면 아무것도 걸지 않는다', () => {
    const i = new Interactions();
    setupBook1Actions({ interactions: i, hud: universal(), audio: universal(), particles: universal(), cutscene: universal(), sceneCtx: universal(), stageId: 'ur_workshop', chapterIndex: 6, onBook1Complete: () => undefined });
    expect(i.size).toBe(0);
  });

  it('완료 뒤에는 무엇을 눌러도 다시 완료되지 않는다 (장마다 한 번)', () => {
    for (let ch = 0; ch < 13; ch++) {
      const s = setupChapter(ch, PICKS_BY_MODE(0));
      playChapter(s);
      expect(s.played.completed, `${ch}장`).toBe(1);
      for (const it of s.interactions.values()) it.act();
      vi.advanceTimersByTime(20000);
      expect(s.played.completed, `${ch}장 재완료`).toBe(1);
    }
  });

  it('장마다 kit 가 하나 이상 있고, 빗맞아도 막히지 않는다 (타이밍 바: 빗맞음 뒤 바로 다시)', () => {
    for (const c of spec.chapters) expect(c.kit.length, `${c.chapter}장`).toBeGreaterThan(0);
    const s = setupChapter(1, new Map());
    advanceToInteraction(s, 'brick_timing');
    s.interactions.get('brick_timing')!.act();
    const kit = activeKits().focus!;
    expect(kit.state.kind).toBe('timing');
    tickBook1Kits(1 / 30, 0, 0, false); // 무장 (건 E 누름은 버린다)
    // 구간 밖에서 누름 → miss, 효과음·입자가 같은 틱에
    for (let f = 0; f < 200 && kit.state.marker >= kit.state.zoneStart - 0.05; f++) tickBook1Kits(1 / 60, 0, 0, false);
    const sfx = s.played.sfx.length, parts = s.played.particles.length;
    kitKey('KeyE', true); kitKey('KeyE', false);
    tickBook1Kits(1 / 60, 0, 0, false);
    expect(kit.state.flash).toBe('miss');
    expect(s.played.sfx.length).toBeGreaterThan(sfx);
    expect(s.played.particles.length).toBeGreaterThan(parts);
    expect(kit.running).toBe(true); // 막히지 않고 같은 단을 바로 다시
    // 컷신·메뉴 중에는 kit 시간이 멈춘다
    const m = kit.state.marker;
    tickBook1Kits(0.3, 0, 0, true);
    expect(kit.state.marker).toBe(m);
  });

  it('모든 선택은 모든 갈래를 고를 수 있고(ok:false·1지선다 없음), 고른 갈래가 기록된다', () => {
    for (const c of CHOICE_LEDGER) {
      expect(c.options.length, c.id).toBeGreaterThanOrEqual(2);
      expect(c.payoffs.length, c.id).toBeGreaterThan(0);
    }
    // 장 안에서 띄우는 선택 (8장 막간 esau_heart_1 은 book1Play 가 따로 본다)
    for (const c of CHOICE_LEDGER.filter((x) => x.at !== 'prelude')) {
      for (let i = 0; i < c.options.length; i++) {
        const opt = c.options[i];
        const picks = PICKS_BY_MODE(0);
        if (opt.requires) picks.set(opt.requires.pick, Array.isArray(opt.requires.is) ? opt.requires.is[0] : opt.requires.is);
        picks.delete(c.id);
        const s = setupChapter(c.chapter, picks, (id, n) => (id === c.id ? Math.min(i, n - 1) : 0));
        playChapter(s);
        const shown = s.played.choices.find((x) => x.prompt === c.spec.prompt);
        expect(shown, `${c.id} 를 띄웠다`).toBeTruthy();
        expect(picks.get(c.id), `${c.id} 갈래 ${i}`).toBe(opt.tag);
      }
    }
  });
});

describe('1권 이어하기: 장 진행 기록을 다시 넣으면 결과(입력 시각 아님)로 같은 상태가 된다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
  afterEach(() => { cancelTimers(); stopAllKits(); setReplayImmediate(false); vi.useRealTimers(); });

  /** 장 흐름처럼 hud·컷신·소리를 기록 감싸개로 싸서 장을 세운다 */
  function wired(ch: number, log: ChapterLog, picks: Map<string, string>) {
    const s = setupChapter(ch, picks, () => 0);
    // setupChapter 가 이미 건 것을 같은 대역 + 감싸개로 다시 건다
    const interactions = new Interactions();
    interactions.onAct = (id) => log.recordAct(id);
    let completed = 0;
    setupBook1Actions({
      interactions, hud: wrapHud(s.hud, log), audio: wrapQuiet(universal(), log), particles: wrapQuiet(universal(), log),
      cutscene: wrapCutscene({ play: (_s: unknown, done?: () => void) => done?.() } as any, log), sceneCtx: { stageManager: stageManager(), player: {} } as any,
      urStage: s.stage.urDetails, stageId: s.stage.id, chapterIndex: ch,
      getPick: (id) => picks.get(id), setPick: (id, t) => { picks.set(id, t); },
      onBook1Complete: () => { completed++; },
    });
    return { s: { ...s, interactions }, done: () => completed };
  }

  for (const ch of [3, 7, 11]) {
    it(`${ch}장: 중간 저장 → 재생으로 같은 다음 목표, 끝까지 재생하면 완료 한 번`, () => {
      // 1) 처음 플레이: 절반쯤에서 멈춘다 (완료 전 기록)
      const log = new ChapterLog();
      const picks = PICKS_BY_MODE(1);
      for (const c of CHOICE_LEDGER) if (c.chapter >= ch) picks.delete(c.id);
      const a = wired(ch, log, picks);
      const p = { ...a.s, played: a.s.played };
      // 처음 몇 단계만 (장을 끝내기 전에 멈춘다)
      for (let n = 0; n < 3; n++) {
        const k = activeKits();
        if (k.focus) { k.focus.replay(new Array(96).fill('success')); continue; }
        const open = [...p.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin') && it.goal && (typeof it.goal === 'function' ? it.goal() : it.goal));
        if (!open.length) { const m = activeKits().mobile; if (m) m.replay(new Array(96).fill('success')); continue; }
        open[0].act();
      }
      expect(a.done()).toBe(0);
      const entries = log.entries.slice();
      const goalA = [...p.interactions.values()].filter((it) => it.label() !== null).map((it) => it.id).sort();
      expect(entries.length).toBeGreaterThan(0);
      // kit 는 결과로만 기록된다 (…_done)
      expect(entries.some((e) => e.k === 'a' && e.id.endsWith('_done'))).toBe(true);
      stopAllKits();

      // 2) 이어하기: 새 장에 기록을 재생
      const log2 = new ChapterLog();
      const b = wired(ch, log2, picks);
      log2.startReplay(entries);
      for (const e of entries) {
        if (!log2.replaying) break;
        if (e.k !== 'a') continue;
        b.s.interactions.get(e.id)?.act();
      }
      setReplayImmediate(false);
      log2.endReplay(entries);
      const goalB = [...b.s.interactions.values()].filter((it) => it.label() !== null).map((it) => it.id).sort();
      expect(goalB).toEqual(goalA);
      expect(b.done()).toBe(0);
    });
  }

  it('끝까지 한 기록을 재생하면 장은 정확히 한 번 끝난다 (kit 은 결과만, 선택은 기록된 번호로)', () => {
    for (const ch of [0, 6, 8, 12]) {
      const log = new ChapterLog();
      const picks = PICKS_BY_MODE(2);
      for (const c of CHOICE_LEDGER) if (c.chapter >= ch && c.at !== 'prelude') picks.delete(c.id);
      const a = wired(ch, log, picks);
      playChapter({ ...a.s, played: a.s.played });
      expect(a.done(), `${ch}장 첫 플레이`).toBe(1);
      const entries = log.entries.slice();
      const before = new Map(picks);
      for (const c of CHOICE_LEDGER) if (c.chapter === ch && c.at !== 'prelude') picks.delete(c.id);
      stopAllKits();
      const log2 = new ChapterLog();
      const b = wired(ch, log2, picks);
      log2.startReplay(entries);
      for (const e of entries) { if (!log2.replaying) break; if (e.k === 'a') b.s.interactions.get(e.id)?.act(); }
      setReplayImmediate(false);
      log2.endReplay(entries);
      expect(b.done(), `${ch}장 재생 완료`).toBe(1);
      for (const c of CHOICE_LEDGER) if (c.chapter === ch && c.at !== 'prelude') expect(picks.get(c.id), c.id).toBe(before.get(c.id));
    }
  });
});
