/**
 * 1권 플레이 깊이 (R3-E): 2장 박자 판정 · 4장 눈을 떼면 빛이 짐 + 시간대 · 6장 섞인 카드 · 7장 열기에 밀림·기도 끊김 ·
 * 8장 봇짐 → 유품·왕의 신상 · 9장 돌무지 세 번 나르기 · 12장 섞인 동사 순서 고르기.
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

const times = vi.hoisted(() => ({ calls: [] as Array<[string, number]> }));
vi.mock('../src/game/atmosphere', async (orig) => {
  const m = await orig<typeof import('../src/game/atmosphere')>();
  return { ...m, setChapterTimeOfDay: (t: string, f = 0) => { times.calls.push([t, f]); } };
});

import { activeKits, kitKey, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { createKitInput, clearKitEdges } from '../src/systems/actions/kit/types';
import { WalkKit, BEAT_WINDOW } from '../src/systems/actions/book1/walkKits';
import { GazeHold, CH4_TIMES } from '../src/systems/actions/book1/ch04';
import { ROUND_ORDERS, roundCards } from '../src/systems/actions/book1/ch06';
import { BlastPrayer, HeatBlast, BLAST_WARN, HEAT_WARN, HEAT_WALL } from '../src/systems/actions/book1/ch07';
import { IDOL_FILL_RATE, PACK_FAMILY_PROMPT, PACK_IDOL_LINE, keepsakeFromPack, ALERT_FILL, ALERT_SPEED } from '../src/systems/actions/book1/ch08';
import { STONES } from '../src/systems/actions/book1/ch09';
import { StoneBalance } from '../src/systems/actions/kit/stoneBalance';
import { RitualKit } from '../src/systems/actions/kit/ritual';
import { OrderedPick, VERB_AIM_NOTICE, VERB_LAYOUT } from '../src/systems/actions/book1/ch12';
import { PatrolStealth } from '../src/systems/actions/kit/patrolStealth';
import { getChapterSpec } from '../src/data/chapterSpec/schema';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';
import { playChapter, setupChapter, solveKit, type Setup } from './book1Harness';
import { isGoal } from '../src/systems/interaction';

const DT = 1 / 30;
const allPicks = (mode: number): Map<string, string> => {
  const m = new Map<string, string>();
  for (const c of CHOICE_LEDGER) m.set(c.id, c.options[Math.min(mode, c.options.length - 1)].tag);
  return m;
};
function advanceUntil(s: Setup, done: () => boolean): void {
  for (let n = 0; n < 200 && !done(); n++) {
    const k = activeKits();
    if (k.focus) { solveKit(s, k.focus, false); continue; }
    const open = [...s.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin'));
    const next = open.find((it) => isGoal(it)) ?? open[0];
    if (next) { next.act(); continue; }
    if (k.mobile) { solveKit(s, k.mobile, true); continue; }
    break;
  }
}

beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); times.calls.length = 0; });
afterEach(() => { stopAllKits(); cancelTimers(); vi.useRealTimers(); });

describe('2장 행렬: 북에 발 맞추기', () => {
  /** 걷는 중(속도 정상)인 pace kit 와 입력 하나 */
  function walker() {
    const w = new WalkKit({ label: 'x', mode: 'pace', goalX: 100, goalZ: 0, goalR: 1, beat: 0.8 });
    const judged: string[] = [];
    w.onJudge = (j) => { judged.push(j); };
    w.start();
    const inp = createKitInput();
    let x = 0;
    const tick = (press = false): void => { clearKitEdges(inp); x += 2 * DT; inp.px = x; inp.press = press; w.update(DT, inp); };
    return { w, judged, tick };
  }
  it('북이 울린 직후(창 안)에 누르면 맞음 — 같은 프레임에 판정·번쩍임, 게이지가 내려간다', () => {
    const { w, judged, tick } = walker();
    for (let f = 0; f < 12; f++) tick();
    w.state.progress = 0.5;
    while (w.state.pulse < 0.99) tick(); // 북이 막 울림
    tick(true);
    expect(judged).toEqual(['hit']);
    expect(w.state.flash).toBe('success');
    expect(w.state.progress).toBeLessThan(0.5);
  });
  it('박자 밖 누름은 빗맞음(걸음이 처짐), 북을 흘려보내면 흘림 — 게이지가 오른다. 넘쳐도 2초 고쳐 들기일 뿐', () => {
    const { w, judged, tick } = walker();
    while (w.state.pulse < 0.99) tick();
    for (let t = 0; t < 0.4; t += DT) tick(); // 박자 사이 한가운데
    tick(true);
    expect(judged.at(-1)).toBe('off');
    expect(w.slowed).toBe(true);
    const before = w.state.progress;
    for (let t = 0; t < 0.8 + BEAT_WINDOW + 0.1; t += DT) tick();
    expect(judged).toContain('lapse');
    expect(w.state.progress).toBeGreaterThan(before);
    for (let f = 0; f < 30 * 20 && !w.pausing; f++) tick();
    expect(w.pausing).toBe(true);
    expect(w.done).toBe(false);
  });
});

describe('4장 바라보기: 눈을 떼면 빛이 진다 (지연), 시간대가 따라간다', () => {
  it('다 차기 전에 떼면 miss 이고 게이지는 0 이 아니라 천천히 내려가며, 다시 누르면 그 자리부터 이어 찬다', () => {
    const k = new GazeHold('x');
    const fb: string[] = []; k.onFeedback = (o) => { fb.push(o); };
    k.start();
    const inp = createKitInput();
    inp.held = true; for (let f = 0; f < 36; f++) k.update(DT, inp);
    const mid = k.state.progress;
    expect(mid).toBeGreaterThan(0.4);
    clearKitEdges(inp); inp.held = false; inp.release = true; k.update(DT, inp);
    expect(fb).toEqual(['miss']);
    expect(k.fading).toBe(true);
    clearKitEdges(inp); for (let f = 0; f < 15; f++) k.update(DT, inp);
    expect(k.state.progress).toBeGreaterThan(0);
    expect(k.state.progress).toBeLessThan(mid);
    inp.held = true; for (let f = 0; f < 90 && !k.done; f++) k.update(DT, inp);
    expect(k.done).toBe(true);
    expect(fb.at(-1)).toBe('success');
  });
  it('장을 끝까지: 해 질 녘에서 시작해 해가 지면 밤, 별 뒤 새벽빛', () => {
    const s = setupChapter(4, allPicks(0));
    expect(times.calls[0]).toEqual([CH4_TIMES[0], 0]);
    playChapter(s);
    expect(s.played.completed).toBe(1);
    expect(times.calls.map((c) => c[0])).toEqual(['dusk', 'night', 'night', 'dawn']);
  });
});

describe('6장 논증: 정답이 늘 다음 카드가 아니다', () => {
  it('라운드마다 카드가 섞이고 정답 자리가 라운드마다 다르다 (고정된 순서 — 이어하기가 같은 카드를 되살린다)', () => {
    const items = getChapterSpec(6)!.kit.find((k) => k.id === 'element_cards')!.items!;
    const pos: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = roundCards(items, i);
      expect(r.cards[r.correct]).toBe(items[i + 1]);
      expect([...r.cards].sort()).toEqual([...items].sort());
      expect(roundCards(items, i)).toEqual(r);
      pos.push(r.correct);
    }
    expect(new Set(pos).size).toBe(4);
    for (let i = 0; i < 4; i++) expect(pos[i]).not.toBe(i + 1);
    expect(ROUND_ORDERS.length).toBe(4);
    // 장 안: 카드 kit 의 첫 라운드 정답 자리
    const s = setupChapter(6, allPicks(0));
    advanceUntil(s, () => activeKits().focus !== null);
    const kit = activeKits().focus as unknown as { correctIndex: number; state: { items: string[] } };
    expect(kit.correctIndex).toBe(pos[0]);
    expect(kit.state.items[kit.correctIndex]).toBe(items[1]);
  });
});

describe('7장 풀무불: 열기에 밀리고, 열기에 기도가 끊긴다 (다시 할 뿐)', () => {
  it('열기가 덮칠 때 누르고 있으면 기도가 끊기고(40%), 경고 때 손을 떼면 끊기지 않는다', () => {
    const b = new HeatBlast();
    const k = new BlastPrayer('x', b, 0.75);
    const fb: string[] = []; k.onFeedback = (o) => { fb.push(o); };
    k.start();
    const inp = createKitInput();
    // 경고가 뜰 때까지 기다린다 (누르지 않음)
    for (let f = 0; f < 200 && !b.warn; f++) k.update(DT, inp);
    expect(b.warn).toBe(true);
    expect(k.state.notice).toBe(HEAT_WARN);
    // 덮침을 손을 뗀 채 넘긴다 → 끊김 없음
    for (let f = 0; f < 60; f++) k.update(DT, inp);
    expect(fb).toEqual([]);
    // 열기 사이: 누르다가 덮침까지 붙잡고 있으면 끊긴다
    inp.held = true;
    for (let f = 0; f < 200 && fb.length === 0 && !k.done; f++) {
      const p = k.state.progress; k.update(DT, inp);
      if (fb[0] === 'miss') expect(k.state.progress).toBeCloseTo(p * 0.4, 1);
    }
    // 계속 누르면 결국 다 찬다 (막히지 않음)
    for (let f = 0; f < 300 && !k.done; f++) k.update(DT, inp);
    expect(k.done).toBe(true);
    expect(BLAST_WARN).toBeGreaterThan(0.5); // 경고는 반응할 만큼 길다
  });
  it('걷는 중에 열기가 덮치면 가마 반대쪽으로 밀려나고, 멈춰 서 있으면 그대로', () => {
    const s = setupChapter(7, allPicks(0));
    const walk = activeKits().mobile!;
    expect(walk).toBeInstanceOf(WalkKit);
    const mouth = { x: 0, z: 0 };
    // 가마 쪽으로 걸어 들어가며 (z 12 → 4), 덮침이 오면 그때 위치에서 밀려난다
    let z = 12; const before = s.played.teleports.length;
    tickBook1Kits(DT, 0, z, false);
    for (let f = 0; f < 30 * 12 && s.played.teleports.length === before; f++) { z = Math.max(4, z - 1.26 * DT); tickBook1Kits(DT, 0, z, false); }
    const pushed = s.played.teleports.slice(before);
    expect(pushed.length).toBeGreaterThan(0);
    expect(Math.hypot(pushed.at(-1)!.x - mouth.x, pushed.at(-1)!.z - mouth.z)).toBeGreaterThan(z);
    expect(walk.state.flash).toBe('miss');
    // 멈춰 서서 다음 덮침을 맞는다 → 밀리지 않는다
    for (let f = 0; f < 30; f++) tickBook1Kits(DT, 0, z, false); // 밀려남이 끝나고
    const n = s.played.teleports.length;
    for (let f = 0; f < 30 * 4; f++) tickBook1Kits(DT, 0, z, false);
    expect(s.played.teleports.length).toBe(n);
    expect(walk.done).toBe(false);
  });
});

describe('7장 우회 차단: 기도 없이 걸어 들어가지 못한다', () => {
  it('기도하지 않고 앞으로만 걸으면 첫 기도 지점에서 열기의 벽에 떠밀리고, 가마 앞에 닿아도 걸음이 끝나지 않는다', () => {
    const s = setupChapter(7, allPicks(0));
    const walk = activeKits().mobile!;
    // 앞으로 계속 걷는다 (떠밀리면 그 자리에서 다시) — 20초
    let z = 17; let pushes = 0;
    for (let f = 0; f < 30 * 20; f++) {
      const n = s.played.teleports.length;
      z = Math.max(0, z - 1.26 * DT);
      tickBook1Kits(DT, 0, z, false);
      if (s.played.teleports.length > n) { pushes++; z = s.played.teleports.at(-1)!.z; }
    }
    expect(pushes).toBeGreaterThan(0);
    expect(walk.state.notice === HEAT_WALL || pushes > 0).toBe(true);
    expect(z).toBeGreaterThan(10); // 첫 기도 지점(z 11.6) 근처에 묶여 있다
    // 가마 바로 앞에 서 있어도(순간이동) 기도 셋 전에는 끝나지 않는다
    for (let f = 0; f < 30; f++) tickBook1Kits(DT, 0, 0.5, false);
    expect(walk.done).toBe(false);
  });
});

describe('8장 봇짐 → 유품 · 왕의 신상', () => {
  const tags = ['하란의 겉옷', '데라의 끌', '롯의 나무 낙타'];
  const items = getChapterSpec(8)!.kit.find((k) => k.id === 'pack_slots')!.items!;
  it('넣은 가족의 물건이 하나면 그것, 둘 이상이면 그중, 없으면 셋 중', () => {
    const p = (ks: number[]): Uint8Array => { const a = new Uint8Array(items.length); for (const k of ks) a[k] = 1; return a; };
    expect(keepsakeFromPack(items, p([0, 1, 2, 3, 4, 7]), tags)).toEqual({ auto: '데라의 끌', ask: [] });
    expect(keepsakeFromPack(items, p([0, 1, 2, 6, 8, 3]), tags)).toEqual({ auto: null, ask: ['하란의 겉옷', '롯의 나무 낙타'] });
    expect(keepsakeFromPack(items, p([0, 1, 2, 3, 4, 5]), tags)).toEqual({ auto: null, ask: tags });
  });
  function pack(s: Setup, digits: number[]): void {
    s.interactions.get('pack_slots')!.act();
    tickBook1Kits(DT, 0, 0, false);
    for (const d of digits) { kitKey(`Digit${d}`, true); tickBook1Kits(DT, 0, 0, false); }
    kitKey('Enter', true); tickBook1Kits(DT, 0, 0, false);
  }
  const keepsakePrompt = getChapterSpec(8)!.choices.find((c) => c.id === 'pack_keepsake')!.prompt;
  it('가족의 물건 하나(데라의 끌)를 넣으면 묻지 않고 그것이 유품으로 기록되고, 봇짐은 판정보다 먼저 기록된다', () => {
    const picks = allPicks(0); picks.delete('pack_keepsake');
    const s = setupChapter(8, picks);
    const order: string[] = [];
    s.interactions.onAct = (id) => { order.push(id); };
    pack(s, [1, 2, 3, 4, 5, 8]);
    expect(s.played.choices.some((c) => c.prompt === keepsakePrompt || c.prompt === PACK_FAMILY_PROMPT)).toBe(false);
    expect(s.picks.get('pack_keepsake')).toBe('데라의 끌');
    expect(s.played.lines.some((l) => l.includes('그 끌은 왜 챙기느냐'))).toBe(true);
    expect(activeKits().mobile).toBeInstanceOf(PatrolStealth);
    const has = order.indexOf('pack_has_7'), ok = order.indexOf('pack_slots#s'), done = order.indexOf('pack_slots_done');
    expect(has).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('pack_clear')).toBeLessThan(has);
    if (ok >= 0) expect(has).toBeLessThan(ok);
    expect(has).toBeLessThan(done);
  });
  it('이어하기: 기록된 상호작용만 다시 넣어도 같은 봇짐 → 같은 유품 (묻지 않음), 순찰이 이어진다', () => {
    const picks = allPicks(0); picks.delete('pack_keepsake');
    const live = setupChapter(8, picks);
    const log: string[] = [];
    live.interactions.onAct = (id) => { log.push(id); };
    pack(live, [1, 2, 3, 4, 5, 8]);
    stopAllKits();
    const picks2 = allPicks(0); picks2.delete('pack_keepsake');
    const re = setupChapter(8, picks2);
    for (const id of log) re.interactions.get(id)?.act();
    expect(re.picks.get('pack_keepsake')).toBe('데라의 끌');
    expect(re.played.choices.length).toBe(0);
    expect(activeKits().mobile).toBeInstanceOf(PatrolStealth);
  });
  it('가족의 물건 둘을 넣으면 그 둘 중에서만 묻는다', () => {
    const s = setupChapter(8, allPicks(0), (id) => (id === PACK_FAMILY_PROMPT ? 1 : 0));
    pack(s, [1, 2, 3, 4, 7, 9]);
    const c = s.played.choices.find((x) => x.prompt === PACK_FAMILY_PROMPT)!;
    expect(c.options).toEqual(['하란의 겉옷', '롯의 나무 낙타']);
    expect(s.picks.get('pack_keepsake')).toBe('롯의 나무 낙타');
  });
  it('왕의 신상을 넣으면 데라가 놀라고, 순찰 시야가 빨리 찬다', () => {
    const s = setupChapter(8, allPicks(0));
    pack(s, [1, 2, 3, 4, 5, 6]);
    expect(s.played.lines.some((l) => l.includes(PACK_IDOL_LINE.text))).toBe(true);
    expect(s.played.choices.some((c) => c.prompt === keepsakePrompt)).toBe(true); // 가족의 물건이 없으면 셋 중에서
    const st = activeKits().mobile as unknown as { c: { fillRate: number } };
    expect(st.c.fillRate).toBe(IDOL_FILL_RATE);
    // 신상 없이: 기본 속도
    const s2 = setupChapter(8, allPicks(0));
    pack(s2, [1, 2, 3, 4, 5, 7]);
    expect(s2.played.lines.some((l) => l.includes(PACK_IDOL_LINE.text))).toBe(false);
    expect((activeKits().mobile as unknown as { c: { fillRate: number } }).c.fillRate).toBe(0.9);
  });
});

describe('8장 들킨 결과가 장면을 바꾼다', () => {
  it('들킬 때마다 파수꾼 경계가 오른다 (훑기가 빨라지고 시야가 빨리 찬다, 최대 2단계)', () => {
    const s = setupChapter(8, allPicks(0));
    s.interactions.get('pack_slots')!.act();
    tickBook1Kits(DT, 0, 0, false);
    for (const d of [1, 2, 3, 4, 5, 7]) { kitKey(`Digit${d}`, true); tickBook1Kits(DT, 0, 0, false); }
    kitKey('Enter', true); tickBook1Kits(DT, 0, 0, false);
    const st = activeKits().mobile as unknown as PatrolStealth & { c: { fillRate: number } };
    expect(st).toBeInstanceOf(PatrolStealth);
    const base = st.cones.map((c) => c.speed ?? 1);
    st.replay(['miss'], true);
    expect(st.c.fillRate).toBeCloseTo(0.9 + ALERT_FILL);
    st.cones.forEach((c, i) => expect(c.speed).toBeCloseTo(base[i] * (1 + ALERT_SPEED)));
    st.replay(['miss', 'miss'], true);
    expect(st.c.fillRate).toBeCloseTo(0.9 + ALERT_FILL * 2);
    expect(s.played.sfx).toContain('horn_chase');
  });
});

describe('9장 돌무지: 일곱 돌을 하나씩 안아 나르고 얹는다', () => {
  it('나르기 일곱 번, 돌마다 들어 올려 금빛에 얹고, 빗맞으면 높은 돌무지는 맨 위 돌까지 떨어져 하나 더 얹는다', () => {
    const k = new StoneBalance({ label: 'x', liftLabel: 'y', heaveLabel: 'z', cairn: { placed: 3, total: 7 } });
    const fb: Array<[string, number]> = []; k.onFeedback = (o, i) => { fb.push([o, i]); };
    k.start();
    expect(k.state.kind).toBe('hold');
    k.replay(['success'], true); // 들어 올림 없이 결과만: 얹음
    expect(fb.at(-1)).toEqual(['success', 3]);
    expect(k.done).toBe(true);
    const cairn = { placed: 4, total: 7 };
    const k2 = new StoneBalance({ label: 'x', liftLabel: 'y', cairn });
    const fb2: Array<[string, number]> = []; k2.onFeedback = (o, i) => { fb2.push([o, i]); };
    k2.start();
    k2.replay(['miss'], true);
    expect(k2.knocked).toBe(true);
    expect(cairn.placed).toBe(3);
    expect(k2.remaining).toBe(2);
    expect(k2.state.kind).toBe('hold');
    k2.replay(['success', 'success'], true);
    expect(cairn.placed).toBe(5);
    expect(k2.done).toBe(true);
    const s = setupChapter(9, allPicks(0));
    const acts: string[] = [];
    s.interactions.onAct = (id) => { acts.push(id); };
    playChapter(s, { missFirst: true });
    expect(s.played.completed).toBe(1);
    expect(acts.filter((a) => a === 'cairn_take').length).toBe(STONES);
    expect(acts.filter((a) => a === 'cairn_stones').length).toBe(STONES);
    expect(s.played.sfx.filter((x) => x === 'stone_altar_stack').length).toBeGreaterThanOrEqual(STONES);
  });
});

describe('12장 네 동사: 뒤섞인 동사를 순서대로', () => {
  const words = ['먹고', '마시고', '일어나', '갔다'];
  it('뒤섞여 놓이고, 커서를 옮기지 않은 E 는 알림만, 틀린 동사는 그 동사만 다시, 순서대로 고르면 끝', () => {
    const k = new OrderedPick('x', words, VERB_LAYOUT);
    expect(k.state.items).toEqual(VERB_LAYOUT.map((i) => words[i]));
    expect(k.state.items[0]).not.toBe('먹고');
    const fb: Array<[string, number]> = []; k.onFeedback = (o, i) => { fb.push([o, i]); };
    k.start();
    const inp = createKitInput();
    clearKitEdges(inp); inp.press = true; k.update(DT, inp);
    expect(fb).toEqual([]);
    expect(k.state.notice).toBe(VERB_AIM_NOTICE);
    clearKitEdges(inp); inp.pick = k.state.items.indexOf('마시고'); k.update(DT, inp); // 틀림
    expect(fb).toEqual([['miss', 0]]);
    expect(k.state.step).toBe(0);
    for (const w of words) { clearKitEdges(inp); inp.pick = k.state.items.indexOf(w); k.update(DT, inp); }
    expect(k.done).toBe(true);
    expect(fb.slice(1)).toEqual([['success', 0], ['success', 1], ['success', 2], ['success', 3]]);
    // ←→ 로 옮긴 뒤 E 는 커서 동사를 고른다
    const k2 = new OrderedPick('x', words, VERB_LAYOUT); k2.start();
    const at = k2.state.items.indexOf('먹고');
    for (let i = 0; i < at; i++) { clearKitEdges(inp); inp.move = 1; k2.update(DT, inp); }
    if (at === 0) { clearKitEdges(inp); inp.move = 1; k2.update(DT, inp); clearKitEdges(inp); inp.move = -1; k2.update(DT, inp); }
    clearKitEdges(inp); inp.press = true; k2.update(DT, inp);
    expect(k2.state.step).toBe(1);
  });
  it('장 안: 맹세 → 죽 받기 → 먹고·마시고·일어나 → 걸어 나가기, 회수 줄이 「먹고」「마시고」 뒤에 나온다', () => {
    const s = setupChapter(12, allPicks(0));
    const acts: string[] = [];
    s.interactions.onAct = (id) => { acts.push(id); };
    playChapter(s);
    expect(s.played.completed).toBe(1);
    const kit = [...s.played.kitsSeen].find((k) => k instanceof RitualKit)!;
    expect(kit).toBeTruthy();
    expect(acts.indexOf('eat')).toBeGreaterThan(-1);
    expect(acts.indexOf('esau_goes')).toBeGreaterThan(acts.indexOf('eat'));
    for (const id of ['seal_contract', 'stew_eat', 'waterskin_empty']) expect(s.played.sfx).toContain(id);
  });

});
