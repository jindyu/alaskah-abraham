import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { StageManager, type StageId } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { setupBook4Actions } from '../src/systems/actions/book4Actions';
import { createThreeVisitorsSteps, createSodomRiotSteps, createSodomEscapeSteps } from '../src/systems/scenes/book4/book4Scenes';
import { getChapterContext } from '../src/systems/story';
import { cancelTimers } from '../src/game/timers';
import type { Step } from '../src/systems/cutscene/cutscene';

/** 어떤 속성·호출도 받아 주는 만능 목 */
function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : noop()), apply: () => noop(), set: () => true });
}
/** 지정한 속성만 실제 값, 나머지는 만능 목 */
function withProps(props: Record<string, unknown>): any {
  return new Proxy(props, { get: (t, p) => (p in t ? t[p as string] : noop()), set: (t, p, v) => { t[p as string] = v; return true; } });
}

interface Harness {
  interactions: Interactions;
  hud: any;
  toasts: Array<[string, string]>;
  completes: number;
  switches: number;
  lastActed: string | null;
  completedBy: string | null;
  run(choiceIdx?: number): void;
}

/** 4권 ch 장을 세운다. 컷신 목은 `do` 단계를 실행하고 곧바로 끝낸다 */
function harness(ch: number, picks: Record<string, string> = {}, sceneProps: Record<string, unknown> = {}): Harness {
  const stageId = getChapterContext(4, ch).stageId;
  const interactions = new Interactions();
  const toasts: Array<[string, string]> = [];
  const h: Harness = {
    interactions, toasts, completes: 0, switches: 0, lastActed: null, completedBy: null,
    hud: null,
    run: () => undefined,
  };
  let choiceIdx = 0;
  const hud = withProps({
    goal: '이전 장의 목표', goalCategory: null, goalProgress: null, hint: null, choice: null,
    toast: (key: string, _i: unknown, text: string) => { toasts.push([key, text]); },
    showChoice: (_p: string, opts: unknown[], cb: (i: number) => void) => { cb(opts.length - 1); },
    unlockCodex: () => undefined,
  });
  h.hud = hud;
  const sceneCtx = withProps({ hud, ...sceneProps });
  const cutscene = {
    running: false,
    // 장 진입 연출(staging_*)은 무대·배우가 필요해 건너뛴다 — 여기서는 행동이 트는 장면의 `do` 만 실행한다
    play(steps: Step[], onDone?: () => void, tag?: string) {
      if (!tag) for (const s of steps) if ('do' in s) s.do();
      onDone?.();
    },
  };
  setupBook4Actions({
    interactions, hud, audio: noop(), particles: noop(), cutscene: cutscene as any, sceneCtx, stageId, chapterIndex: ch,
    getPick: (id: string) => picks[id], setPick: () => undefined,
    onBook4Complete: () => { h.completes++; if (h.completedBy === null) h.completedBy = h.lastActed; },
  });
  h.run = (idx = 0) => {
    choiceIdx = idx;
    // 게임처럼: 라벨이 보이는 상호작용만 누른다. 선택지는 고른 번호로, 지연 실행(after)은 흘려보낸다
    for (let step = 0; step < 60; step++) {
      const open = [...interactions.values()].find((it) => it.label() !== null);
      if (!open) break;
      h.lastActed = open.id;
      open.act();
      for (let k = 0; k < 6 && hud.choice; k++) {
        const c = hud.choice;
        c.onSelect(Math.min(choiceIdx, c.options.length - 1));
        vi.advanceTimersByTime(2000);
      }
      vi.advanceTimersByTime(2000);
    }
  };
  return h;
}

const ids = (i: Interactions): string[] => [...i.values()].map((v) => v.id).sort();

const EXPECTED: string[][] = [
  ['dining_table', 'intercession_spot', 'visitors_bake_bread', 'visitors_wash_feet'],
  ['sodom_gate_judgment'],
  ['lot_courtyard_warn', 'lot_door', 'salt_pillar_escape', 'sodom_city_gate'],
  ['mamre_dawn_overlook'],
  ['heal_dream', 'heal_ishmael', 'heal_lot', 'heal_pray', 'heal_pray_end', 'heal_return', 'heal_silver'],
];
const FINAL = ['intercession_spot', 'sodom_gate_judgment', 'salt_pillar_escape', 'mamre_dawn_overlook', 'heal_pray_end'];
const ALL_PICKS = { archery_target: '활을 가르침', war_envoy: '롯을 염려함' };

describe('4권: 장마다 자기 장의 행동만 등록한다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  for (let ch = 0; ch < 5; ch++) {
    it(`${ch + 1}장 (${getChapterContext(4, ch).stageId}): 등록된 id 가 정확히 그 장의 것이다`, () => {
      expect(ids(harness(ch, ALL_PICKS).interactions)).toEqual(EXPECTED[ch]);
    });

    it(`${ch + 1}장: 마지막 행동(${FINAL[ch]})에서 권 완료 콜백이 한 번만 불린다`, () => {
      const h = harness(ch, ALL_PICKS);
      h.run();
      expect(h.completes).toBe(1);
      expect(h.completedBy).toBe(FINAL[ch]);
      // 끝난 뒤 다시 눌러도 두 번 불리지 않는다
      for (const it of h.interactions.values()) it.act();
      vi.advanceTimersByTime(10000);
      expect(h.completes).toBe(1);
    });

    it(`${ch + 1}장: 상호작용이 막힌 곳에 있지 않다`, () => {
      const stageId = getChapterContext(4, ch).stageId as StageId;
      const stage = new StageManager(new THREE.Scene()).loadStage(stageId);
      for (const it of harness(ch, ALL_PICKS).interactions.values()) {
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

  it('장끼리 행동 id 가 겹치지 않는다', () => {
    const seen = new Map<string, number>();
    for (let ch = 0; ch < 5; ch++) for (const id of ids(harness(ch, ALL_PICKS).interactions)) {
      expect(seen.has(id), `${id}: ${seen.get(id)}장과 ${ch + 1}장`).toBe(false);
      seen.set(id, ch + 1);
    }
  });

  it('장 번호와 무대가 맞지 않으면 아무것도 등록하지 않는다 (1장 번호로 소돔 무대 등)', () => {
    const interactions = new Interactions();
    setupBook4Actions({ interactions, hud: withProps({}), audio: noop(), particles: noop(), cutscene: noop(), sceneCtx: noop(), stageId: 'sodom', chapterIndex: 0, onBook4Complete: () => undefined });
    expect(interactions.size).toBe(0);
  });
});

describe('4권 연출 세부', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('1장 중보 기도: 단계마다 두 선택지의 즉시 대답이 서로 다르다', () => {
    const a = harness(0); a.run(0);
    const b = harness(0); b.run(1);
    for (const key of ['intercede-50', 'intercede-30', 'intercede-10']) {
      const ta = a.toasts.find(([k]) => k === key)?.[1];
      const tb = b.toasts.find(([k]) => k === key)?.[1];
      expect(ta, key).toBeTruthy();
      expect(tb, key).toBeTruthy();
      expect(ta).not.toBe(tb);
    }
    expect(a.completes).toBe(1);
    expect(b.completes).toBe(1);
  });

  it('1장: 세 나그네 장면은 진입 때만 재생된다 (오찬 탁자는 장면을 다시 틀지 않는다)', () => {
    const played: Step[][] = [];
    const interactions = new Interactions();
    const hud = withProps({ toast: () => undefined, unlockCodex: () => undefined, choice: null });
    setupBook4Actions({
      interactions, hud, audio: noop(), particles: noop(), sceneCtx: withProps({ hud }), stageId: 'mamre', chapterIndex: 0,
      cutscene: { play: (s: Step[]) => { played.push(s); } } as any, onBook4Complete: () => undefined,
    });
    for (const id of ['visitors_wash_feet', 'visitors_bake_bread', 'dining_table']) interactions.get(id)!.act();
    const visitorsCaption = (createThreeVisitorsSteps(withProps({ hud })).find((s) => 'caption' in s) as { caption: string }).caption;
    expect(played.some((s) => s.some((x) => 'caption' in x && x.caption === visitorsCaption))).toBe(false);
  });

  it('진입 장면(세 나그네·소돔 폭도)이 끝날 때 목표 패널을 덮어쓰지 않는다', () => {
    for (const make of [createThreeVisitorsSteps, createSodomRiotSteps]) {
      const hud = withProps({ goal: '이 장의 목표', goalCategory: '분류', hint: '힌트', goalProgress: null, unlockCodex: () => undefined });
      for (const s of make(withProps({ hud }))) if ('do' in s) s.do();
      expect(hud.goal).toBe('이 장의 목표');
      expect(hud.goalCategory).toBe('분류');
      expect(hud.hint).toBe('힌트');
    }
  });

  it('소돔의 소금 기둥은 2·3장 진입 때 숨겨지고, 멸망 장면에서야 나타난다', () => {
    for (const ch of [1, 2]) {
      const saltPillar = { visible: true };
      const sceneProps = { stageManager: { stage: { sodomDetails: { saltPillar } } } };
      const h = harness(ch, {}, sceneProps);
      expect(saltPillar.visible, `${ch + 1}장 진입`).toBe(false);
      if (ch === 2) {
        h.run();
        expect(saltPillar.visible).toBe(true);
      } else {
        h.run();
        expect(saltPillar.visible, '2장(소돔의 법)에서는 끝까지 보이지 않는다').toBe(false);
      }
    }
    // 장면 자체: 소금 기둥이 드러나는 단계가 롯의 아내 자막 바로 앞에 있다
    const saltPillar = { visible: false };
    const steps = createSodomEscapeSteps(withProps({ hud: withProps({ unlockCodex: () => undefined }), stageManager: { stage: { sodomDetails: { saltPillar } } } }));
    const iCap = steps.findIndex((s) => 'caption' in s && s.caption.includes('소금 기둥'));
    expect(iCap).toBeGreaterThan(0);
    for (let i = 0; i < iCap; i++) { const s = steps[i]; if ('do' in s) s.do(); }
    expect(saltPillar.visible).toBe(true);
  });

  it('3장(소돔의 멸망)은 아브라함의 새벽 장면까지 이어 붙이지 않는다 (새벽은 4장의 행동)', () => {
    const h = harness(2);
    h.run();
    expect(h.completes).toBe(1);
    expect(h.interactions.get('mamre_dawn_overlook')).toBeUndefined();
  });
});
