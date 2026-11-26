import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { StageManager, type StageId } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { setupBook5Actions } from '../src/systems/actions/book5Actions';
import { createIsaacBirthFeastSteps, createRoadToMoriahSteps, createMountMoriahAkedahSteps, createJehovahJirehSteps } from '../src/systems/scenes/book5/book5Scenes';
import { getChapterContext } from '../src/systems/story';
import { cancelTimers } from '../src/game/timers';
import sfxManifest from '../src/data/sfxManifest.json';
import type { Step } from '../src/systems/cutscene/cutscene';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : noop()), apply: () => noop(), set: () => true });
}
function withProps(props: Record<string, unknown>): any {
  return new Proxy(props, { get: (t, p) => (p in t ? t[p as string] : noop()), set: (t, p, v) => { t[p as string] = v; return true; } });
}

interface Harness {
  interactions: Interactions;
  hud: any;
  completes: number;
  switches: number;
  lastActed: string | null;
  completedBy: string | null;
  run(): void;
}

/** 5권 ch 장을 세운다. picks 는 장 사이에 공유되는 선택 저장소 (읽기·쓰기 기록은 log 로) */
function harness(ch: number, picks: Map<string, string>, log: string[] = []): Harness {
  const stageId = getChapterContext(5, ch).stageId;
  const interactions = new Interactions();
  const hud = withProps({
    goal: '이전 장의 목표', goalCategory: null, goalProgress: null, hint: null, choice: null,
    toast: () => undefined, unlockCodex: () => undefined,
    // 사탄의 참소: 마지막 선택지(“돌려 드리겠소”)를 고른다
    showChoice: (_p: string, opts: unknown[], cb: (i: number) => void) => { cb(opts.length - 1); },
  });
  const h: Harness = { interactions, hud, completes: 0, switches: 0, lastActed: null, completedBy: null, run: () => undefined };
  const cutscene = { running: false, play(steps: Step[], onDone?: () => void, tag?: string) { if (!tag) for (const s of steps) if ('do' in s) s.do(); onDone?.(); } };
  setupBook5Actions({
    interactions, hud, audio: noop(), particles: noop(), cutscene: cutscene as any, sceneCtx: withProps({ hud }), stageId, chapterIndex: ch,
    getPick: (id: string) => { const v = picks.get(id); log.push(`get:${id}:${ch}:${v ?? ''}`); return v; },
    setPick: (id: string, tag: string) => { picks.set(id, tag); log.push(`set:${id}:${ch}:${tag}`); },
    onBook5Complete: () => { h.completes++; if (h.completedBy === null) h.completedBy = h.lastActed; },
    onSwitchStage: () => { h.switches++; },
  });
  h.run = () => {
    for (let step = 0; step < 60; step++) {
      const open = [...interactions.values()].find((it) => it.label() !== null);
      if (!open) break;
      h.lastActed = open.id;
      open.act();
      for (let k = 0; k < 6 && hud.choice; k++) { hud.choice.onSelect(0); vi.advanceTimersByTime(2000); }
      vi.advanceTimersByTime(2000);
    }
  };
  return h;
}

const ids = (i: Interactions): string[] => [...i.values()].map((v) => v.id).sort();
const TAUGHT = (): Map<string, string> => new Map([['archery_target', '활을 가르침']]);

const EXPECTED: string[][] = [
  ['feast_table', 'hagar_waterskin', 'ishmael_bow_gift'],
  ['wilderness_spring_find'],
  ['ishmael_tent_peg'],
  ['beersheba_well', 'ewe_lambs', 'tamarisk_tree'],
  ['satan_elder', 'satan_isaac', 'satan_river', 'satan_road_end'],
  ['donkey_basecamp', 'trail_climb', 'wood_pile'],
  ['akedah_altar', 'ram_in_thicket'],
  ['nahor_news_messenger'],
];
const FINAL = ['ishmael_bow_gift', 'wilderness_spring_find', 'ishmael_tent_peg', 'tamarisk_tree', 'satan_road_end', 'trail_climb', 'ram_in_thicket', 'nahor_news_messenger'];

describe('5권: 장마다 자기 장의 행동만 등록한다 (연대순)', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  for (let ch = 0; ch < 8; ch++) {
    it(`${ch + 1}장 (${getChapterContext(5, ch).stageId}): 등록된 id 가 정확히 그 장의 것이다`, () => {
      expect(ids(harness(ch, TAUGHT()).interactions)).toEqual(EXPECTED[ch]);
    });

    it(`${ch + 1}장: 마지막 행동(${FINAL[ch]})에서 권 완료 콜백이 한 번만 불리고, 무대를 옮기지 않는다`, () => {
      const h = harness(ch, TAUGHT());
      h.run();
      expect(h.completes).toBe(1);
      expect(h.completedBy).toBe(FINAL[ch]);
      expect(h.switches).toBe(0);
      for (const it of h.interactions.values()) it.act();
      vi.advanceTimersByTime(10000);
      expect(h.completes).toBe(1);
    });

    it(`${ch + 1}장: 상호작용이 막힌 곳에 있지 않다`, () => {
      const stage = new StageManager(new THREE.Scene()).loadStage(getChapterContext(5, ch).stageId as StageId);
      for (const it of harness(ch, TAUGHT()).interactions.values()) {
        const p = it.pos();
        let ok = !stage.col.blocked(p.x, p.z, 0.35);
        // 상호작용 반경 안쪽(여유 0.4)에 설 수 있는 자리가 있어야 한다
        for (let a = 0; a < 32 && !ok; a++) for (let rad = 0.5; rad <= it.r - 0.4 && !ok; rad += 0.25) {
          const ang = (a / 32) * Math.PI * 2;
          if (!stage.col.blocked(p.x + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, 0.35)) ok = true;
        }
        expect(ok, `${it.id} @ (${p.x},${p.z})`).toBe(true);
      }
    });
  }

  it('1장: 활을 가르치지 않았으면 하갈 전송(hagar_waterskin)이 마지막 행동이다', () => {
    const h = harness(0, new Map([['archery_target', '지켜봐 줌']]));
    expect(ids(h.interactions)).toEqual(['feast_table', 'hagar_waterskin']);
    h.run();
    expect(h.completes).toBe(1);
    expect(h.completedBy).toBe('hagar_waterskin');
  });

  it('4장: 암양은 한 번의 행동으로 일곱 마리를 구별한다 (일곱 번 오가지 않는다)', () => {
    const h = harness(3, new Map());
    expect([...h.interactions.values()].filter((it) => /lamb/.test(it.id))).toHaveLength(1);
  });

  it('장끼리 행동 id 가 겹치지 않는다', () => {
    const seen = new Map<string, number>();
    for (let ch = 0; ch < 8; ch++) for (const id of ids(harness(ch, TAUGHT()).interactions)) {
      expect(seen.has(id), `${id}: ${seen.get(id)}장과 ${ch + 1}장`).toBe(false);
      seen.set(id, ch + 1);
    }
  });

  it('satan_elder 는 5장(사탄의 참소)에서 기록된 뒤에야 읽힌다 — 1장부터 차례로 플레이', () => {
    const picks = TAUGHT();
    const log: string[] = [];
    for (let ch = 0; ch < 8; ch++) {
      const h = harness(ch, picks, log);
      h.run();
      expect(h.completes, `${ch + 1}장 완료`).toBe(1);
    }
    const setAt = log.findIndex((l) => l.startsWith('set:satan_elder:4:'));
    expect(setAt).toBeGreaterThanOrEqual(0);
    const reads = log.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith('get:satan_elder:'));
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) {
      expect(r.i, `${r.l} 가 기록보다 먼저 읽혔다`).toBeGreaterThan(setAt);
      expect(r.l.endsWith(':돌려 드림'), r.l).toBe(true);
    }
    // 산길 오르기(6장)가 실제로 그 대답을 읽는다
    expect(reads.some(({ l }) => l.startsWith('get:satan_elder:5:'))).toBe(true);
  });

  it('장 번호와 무대가 맞지 않으면 아무것도 등록하지 않는다 (1장 번호로 모리아 무대 등)', () => {
    const interactions = new Interactions();
    setupBook5Actions({ interactions, hud: withProps({}), audio: noop(), particles: noop(), cutscene: noop(), sceneCtx: noop(), stageId: 'moriah', chapterIndex: 0, onBook5Complete: () => undefined });
    expect(interactions.size).toBe(0);
  });
});

describe('5권 연출 세부', () => {
  it('진입 장면(이삭의 출생·모리아로 가는 길)이 끝날 때 목표 패널을 덮어쓰지 않는다', () => {
    for (const make of [createIsaacBirthFeastSteps, createRoadToMoriahSteps]) {
      const hud = withProps({ goal: '이 장의 목표', goalCategory: '분류', hint: '힌트', unlockCodex: () => undefined });
      for (const s of make(withProps({ hud }))) if ('do' in s) s.do();
      expect(hud.goal).toBe('이 장의 목표');
      expect(hud.goalCategory).toBe('분류');
      expect(hud.hint).toBe('힌트');
    }
  });

  it('아케다: 칼 앞에서 음악을 멈추고 → 천사의 부르심 → 풀림 효과음 순서 (효과음 키는 매니페스트에 있다)', () => {
    const events: string[] = [];
    const audio = withProps({
      playBgm: (k: string) => events.push(`bgm:${k}`),
      stopBgm: () => events.push('stopBgm'),
      playSfx: (k: string) => events.push(`sfx:${k}`),
    });
    const steps = createMountMoriahAkedahSteps(withProps({ hud: withProps({ unlockCodex: () => undefined }), audio }));
    for (const s of steps) {
      if ('do' in s) s.do();
      else if ('caption' in s) events.push(s.caption.includes('칼을 잡았다') ? 'cap:knife' : s.caption.includes('손을 대지 말라') ? 'cap:angel' : 'cap');
    }
    const at = (e: string): number => events.indexOf(e);
    expect(at('stopBgm')).toBeGreaterThan(-1);
    expect(at('stopBgm')).toBeLessThan(at('cap:knife'));
    expect(at('sfx:knife_raise_tension')).toBeLessThan(at('cap:knife'));
    expect(at('sfx:angel_stop')).toBeGreaterThan(at('cap:knife'));
    expect(at('sfx:angel_stop')).toBeLessThan(at('cap:angel'));
    expect(at('sfx:sting_release')).toBeGreaterThan(at('cap:angel'));
    const keys = new Set(Object.keys((sfxManifest as { sfx?: Record<string, unknown> }).sfx ?? sfxManifest));
    for (const k of ['knife_raise_tension', 'angel_stop', 'sting_release', 'ram_bush']) expect(keys.has(k), k).toBe(true);
    // 칼과 부르심 사이에 정적(wait)이 있다
    const iKnife = steps.findIndex((s) => 'caption' in s && s.caption.includes('칼을 잡았다'));
    const iAngel = steps.findIndex((s) => 'caption' in s && s.caption.includes('손을 대지 말라'));
    expect(steps.slice(iKnife, iAngel).some((s) => 'wait' in s)).toBe(true);
    // 이삭의 자청 결박은 전승 표지를 앞세운다
    const iBind = steps.findIndex((s) => 'caption' in s && s.caption.includes('묶어 주소서'));
    const prev = steps[iBind - 1];
    expect('caption' in prev && prev.caption.startsWith('전해오는 이야기')).toBe(true);
  });

  it('여호와 이레 장면은 5권 완료 알림을 띄우지 않는다 (5권은 8장까지 있다)', () => {
    const toasts: string[] = [];
    const hud = withProps({ toast: (k: string) => toasts.push(k), unlockCodex: () => undefined });
    for (const s of createJehovahJirehSteps(withProps({ hud }))) if ('do' in s) s.do();
    expect(toasts).not.toContain('book5-complete');
  });
});
