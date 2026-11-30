/**
 * 장 중간 이어하기가 kit 진행을 되살린다 (BOOK1_PLAN §6·§9.1-4): kit 판정은 시각이 아니라 결과(성공·빗맞음)로
 * 장 진행 기록(`${kit}#s` / `${kit}#m`)에 남고, 이어하기는 그 결과를 같은 순서로 다시 넣어 같은 진행(1장 7/10, 5장 3/5)으로 돌아온다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 180000 });

import { Interactions } from '../src/systems/interaction';
import { setupBook1Actions } from '../src/systems/actions/book1Actions';
import { activeKits, kitKey, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { kitOutcomeId } from '../src/systems/actions/book1/rig';
import { ChapterLog, wrapCutscene, wrapHud, wrapQuiet } from '../src/game/chapterLog';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import type { Kit } from '../src/systems/actions/kit/types';
import { setupChapter, stageManager, universal } from './book1Harness';

const DT = 1 / 30;

function picksFor(ch: number): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of CHOICE_LEDGER) if (c.chapter < ch) m.set(c.id, c.options[0].tag);
  return m;
}

/** 장 흐름처럼 hud·컷신·소리를 기록 감싸개로 싸서 장을 세운다 (book1Chapters.test 와 같은 방식) */
function wired(ch: number, log: ChapterLog, picks: Map<string, string>) {
  const s = setupChapter(ch, picks, () => 0);
  const interactions = new Interactions();
  interactions.onAct = (id) => log.recordAct(id);
  setupBook1Actions({
    interactions, hud: wrapHud(s.hud, log), audio: wrapQuiet(universal(), log), particles: wrapQuiet(universal(), log),
    cutscene: wrapCutscene({ play: (_s: unknown, done?: () => void) => done?.() } as any, log), sceneCtx: { stageManager: stageManager(), player: {} } as any,
    urStage: s.stage.urDetails, stageId: s.stage.id, chapterIndex: ch,
    getPick: (id) => picks.get(id), setPick: (id, t) => { picks.set(id, t); },
    onBook1Complete: () => undefined,
  });
  return { hud: s.hud, interactions };
}

/** 목표 상호작용을 누르고, 앞선 멈춰 서는 kit 는 결과로 끝내며 원하는 kit 가 돌 때까지 */
function advanceTo(interactions: Interactions, want: (k: Kit) => boolean): Kit {
  for (let n = 0; n < 60; n++) {
    const f = activeKits().focus;
    if (f && want(f)) return f;
    if (f) { f.replay(new Array(96).fill('success')); continue; }
    const open = [...interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin') && (typeof it.goal === 'function' ? it.goal() : it.goal));
    if (!open.length) break;
    open[0].act();
  }
  throw new Error('kit 에 닿지 못함');
}

/** 실제 입력으로 판정 하나 (hit=true 면 금빛 안에서, false 면 일부러 밖에서) */
function judgeOnce(kit: Kit, hit: boolean): void {
  const st = kit.state;
  const before = st.step, misses = () => (kit as unknown as { misses: number }).misses;
  const m0 = misses();
  tickBook1Kits(DT, 0, 0, false);
  for (let f = 0; f < 600; f++) {
    if (st.kind === 'timing') {
      const inZone = st.marker >= st.zoneStart && st.marker <= st.zoneEnd;
      if (hit ? inZone : st.marker < st.zoneStart - 0.08) { kitKey('KeyE', true); tickBook1Kits(DT, 0, 0, false); kitKey('KeyE', false); tickBook1Kits(DT, 0, 0, false); break; }
    } else if (st.kind === 'charge') {
      const mid = (st.zoneStart + st.zoneEnd) / 2;
      if (st.progress >= (hit ? mid : 0.3)) { kitKey('KeyE', false); tickBook1Kits(DT, 0, 0, false); break; }
      kitKey('KeyE', true);
    }
    tickBook1Kits(DT, 0, 0, false);
  }
  if (!hit) expect(misses()).toBe(m0 + 1);
  else if (st.step !== before + 1) judgeOnce(kit, true); // 구간이 좁아 한 틱 차로 빗나갔으면 다시 (빗맞음도 결과로 기록된다)
}
const missesOf = (k: Kit): number => (k as unknown as { misses: number }).misses;

/** 저장된 기록을 새 장에 재생 (saveSession.resumeFromSave 와 같은 순서) */
function resume(ch: number, entries: ReturnType<ChapterLog['entries']['slice']>, picks: Map<string, string>) {
  stopAllKits();
  const log2 = new ChapterLog();
  const b = wired(ch, log2, picks);
  log2.startReplay(entries);
  for (const e of entries) {
    if (!log2.replaying) break;
    if (e.k === 'a') b.interactions.get(e.id)?.act();
  }
  setReplayImmediate(false);
  log2.endReplay(entries);
  return { ...b, log: log2 };
}

beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
afterEach(() => { stopAllKits(); cancelTimers(); vi.useRealTimers(); });

describe('장 중간 이어하기: kit 진행 복원', () => {
  it('1장 벽돌 타이밍 7/10 (빗맞음 포함) → 이어하면 7/10, 구간 좁아짐·탑 단수도 같다', () => {
    const picks = picksFor(1);
    const log = new ChapterLog();
    const a = wired(1, log, picks);
    const kit = advanceTo(a.interactions, (k) => k.state.kind === 'timing');
    judgeOnce(kit, false);
    for (let i = 0; i < 7; i++) judgeOnce(kit, true);
    expect(kit.state.step).toBe(7);
    const zone = [kit.state.zoneStart, kit.state.zoneEnd];
    const entries = log.entries.slice();
    // 결과만 기록된다 (성공 7, 빗맞음은 친 만큼)
    expect(entries.filter((e) => e.k === 'a' && e.id === kitOutcomeId('brick_timing', 'success')).length).toBe(7);
    expect(entries.filter((e) => e.k === 'a' && e.id === kitOutcomeId('brick_timing', 'miss')).length).toBe(missesOf(kit));
    expect(missesOf(kit)).toBeGreaterThanOrEqual(1);
    const goalA = a.hud.goalProgress;
    expect(goalA.current).toBe(7);

    const b = resume(1, entries, picks);
    const k2 = activeKits().focus!;
    expect(k2).toBeTruthy();
    expect(k2).not.toBe(kit);
    expect(k2.state.kind).toBe('timing');
    expect(k2.state.step).toBe(7);
    expect(k2.done).toBe(false);
    expect(missesOf(k2)).toBe(missesOf(kit));
    expect(k2.state.zoneStart).toBeCloseTo(zone[0]);
    expect(k2.state.zoneEnd).toBeCloseTo(zone[1]);
    expect(b.hud.goalProgress.current).toBe(7);
    // 재생 뒤 기록은 저장 당시 그대로 이어지고, 이어서 한 판정도 기록된다
    expect(b.log.entries.length).toBe(entries.length);
    const m2 = missesOf(k2);
    judgeOnce(k2, true);
    expect(k2.state.step).toBe(8);
    expect(b.log.entries.length).toBe(entries.length + 1 + (missesOf(k2) - m2));
  });

  it('5장 도끼: 신상 하나를 부수면 다음 신상 앞으로 (kit 가 내려간다), 3번 맞힌 뒤 이어하면 3, 끝까지 치면 장이 이어진다', () => {
    const picks = picksFor(5); // craft_eyes = 깊이 → 깎은 신상(1번)은 두 번
    const log = new ChapterLog();
    const a = wired(5, log, picks);
    const kit = advanceTo(a.interactions, (k) => k.state.kind === 'charge');
    const again = (ints: Interactions): Kit => { if (!activeKits().focus) ints.get('smash_first')!.act(); return activeKits().focus!; };
    judgeOnce(kit, true); // 0번 신상 부서짐 → 다음 신상으로 걸어간다
    expect(activeKits().focus).toBeNull();
    judgeOnce(again(a.interactions), false);
    judgeOnce(again(a.interactions), true); // 1번(깊이 판 신상): 금이 간다
    expect(activeKits().focus).toBe(kit);
    judgeOnce(kit, true); // 1번 부서짐
    expect(kit.state.step).toBe(3);
    const entries = log.entries.slice();

    const b = resume(5, entries, picks);
    const k2 = again(b.interactions);
    expect(k2.state.kind).toBe('charge');
    expect(k2.state.step).toBe(3);
    expect(k2.done).toBe(false);
    for (let n = 0; n < 5; n++) judgeOnce(again(b.interactions), true); // 2번(두 번)·3번·4번(두 번)
    expect(k2.done).toBe(true);
    expect(activeKits().focus).toBeNull();
  });

  it('판정 기록이 없는 옛 저장(…_done 만)도 그대로 재생된다', () => {
    const picks = picksFor(1);
    const log = new ChapterLog();
    const a = wired(1, log, picks);
    advanceTo(a.interactions, (k) => k.state.kind === 'timing');
    const entries = log.entries.filter((e) => !(e.k === 'a' && e.id.includes('#')));
    resume(1, entries, picks);
    const k2 = activeKits().focus!;
    expect(k2.state.kind).toBe('timing');
    expect(k2.state.step).toBe(0);
  });
});
