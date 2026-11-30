/** 손맛 kit 로직: 성공·빗나감·재시도·완료·이어하기 재생 */
import { describe, expect, it, vi } from 'vitest';
import {
  ChargeSwing, DebateCards, HoldAction, KeepBand, OrderedPick, PatrolStealth, SequenceInput, SlotPicker, TimingBar,
  clearKitEdges, createKitInput, type Kit, type KitOutcome, type KitResult,
} from '../src/systems/actions/kit';

const DT = 1 / 60;
function tick(k: Kit, inp: ReturnType<typeof createKitInput>, n = 1): void { for (let i = 0; i < n; i++) k.update(DT, inp); }
function press(k: Kit, inp: ReturnType<typeof createKitInput>): void { clearKitEdges(inp); inp.press = true; k.update(DT, inp); clearKitEdges(inp); }

/** 표식이 구간 안(밖)에 올 때까지 시간을 보낸다 */
function waitMarker(k: Kit, inp: ReturnType<typeof createKitInput>, inside: boolean): void {
  for (let i = 0; i < 600; i++) {
    const s = k.state, ok = s.marker >= s.zoneStart && s.marker <= s.zoneEnd;
    if (ok === inside && (inside || s.marker < s.zoneStart - 0.1)) return;
    k.update(DT, inp);
  }
  throw new Error('marker never reached');
}

function track(k: Kit) {
  const fb: KitOutcome[] = [];
  let res: KitResult | null = null;
  k.onFeedback = (o) => { fb.push(o); };
  k.onComplete = (r) => { res = { ...r, outcomes: r.outcomes.slice(0, r.outcomeCount) }; };
  return { fb, get res() { return res; } };
}

describe('TimingBar', () => {
  it('구간 밖 press 는 miss (막히지 않고 바로 재시도), 안은 success, 횟수를 채우면 완료', () => {
    const k = new TimingBar({ label: '끌질', steps: 2, period: 1 });
    const t = track(k), inp = createKitInput();
    k.start();
    waitMarker(k, inp, false); press(k, inp);
    expect(t.fb).toEqual(['miss']);
    expect(k.done).toBe(false);
    waitMarker(k, inp, true); press(k, inp);
    waitMarker(k, inp, true); press(k, inp);
    expect(t.fb).toEqual(['miss', 'success', 'success']);
    expect(k.done).toBe(true);
    expect(t.res!.success).toBe(true);
    expect(t.res!.misses).toBe(1);
    expect(t.res!.outcomes).toEqual(['miss', 'success', 'success']);
  });
  it('피드백은 판정이 난 같은 update 안에서 불리고 번쩍임 상태가 켜진다', () => {
    const k = new TimingBar({ label: 'x', steps: 1, period: 1 });
    const inp = createKitInput(); let called = 0;
    k.onFeedback = () => { called++; };
    k.start(); waitMarker(k, inp, true);
    clearKitEdges(inp); inp.press = true;
    k.update(DT, inp);
    expect(called).toBe(1);
    expect(k.state.flash).toBe('success');
    expect(k.state.flashT).toBeGreaterThan(0);
  });
  it('여러 번 빗나가면 구간이 넓어진다', () => {
    const k = new TimingBar({ label: 'x', steps: 1, period: 1, assistAfter: 2 });
    const inp = createKitInput(); k.start();
    const w0 = k.state.zoneEnd - k.state.zoneStart;
    for (let i = 0; i < 2; i++) { waitMarker(k, inp, false); press(k, inp); }
    expect(k.state.zoneEnd - k.state.zoneStart).toBeGreaterThan(w0);
  });
  it('건너뛰기도 완료로 처리되고 replay 는 결과열만으로 같은 상태를 만든다', () => {
    const k = new TimingBar({ label: 'x', steps: 2 });
    const t = track(k), inp = createKitInput();
    k.start(); clearKitEdges(inp); inp.skip = true; k.update(DT, inp);
    expect(k.done).toBe(true); expect(t.res!.skipped).toBe(true);
    const k2 = new TimingBar({ label: 'x', steps: 2 });
    const t2 = track(k2);
    k2.replay(['miss', 'success', 'success']);
    expect(k2.done).toBe(true);
    expect(t2.fb).toEqual([]);           // 재생은 효과음·입자를 내지 않는다
    expect(t2.res!.misses).toBe(1);
    const k3 = new TimingBar({ label: 'x', steps: 3 });
    k3.replay(['success']);              // 일부만 재생하면 이어서 진행
    expect(k3.done).toBe(false); expect(k3.state.step).toBe(1);
  });
});

describe('ChargeSwing', () => {
  it('눌러 채우고 구간에서 놓으면 success, 이르게 놓으면 miss 후 게이지가 비워진다', () => {
    const k = new ChargeSwing({ label: '도끼', steps: 1, zoneStart: 0.7, zoneEnd: 0.9, fillTime: 1 });
    const t = track(k), inp = createKitInput();
    k.start();
    clearKitEdges(inp); inp.held = true; tick(k, inp, 30);
    inp.held = false; inp.release = true; tick(k, inp);   // 0.5 근처
    expect(t.fb).toEqual(['miss']);
    expect(k.state.progress).toBe(0);
    clearKitEdges(inp); inp.held = true; tick(k, inp, 48); // ≈0.8
    inp.held = false; inp.release = true; tick(k, inp);
    expect(t.fb).toEqual(['miss', 'success']);
    expect(k.done).toBe(true);
    const r = new ChargeSwing({ label: '도끼', steps: 1 }); const t2 = track(r);
    r.replay(['miss', 'success']);
    expect(r.done).toBe(true); expect(t2.fb).toEqual([]);
  });
});

describe('HoldAction', () => {
  it('누르는 동안 차고 놓으면 줄며, 가득 차면 완료', () => {
    const k = new HoldAction({ label: '기도', duration: 1, decay: 1 });
    const t = track(k), inp = createKitInput();
    k.start();
    inp.held = true; tick(k, inp, 30);
    expect(k.state.progress).toBeCloseTo(0.5, 1);
    inp.held = false; tick(k, inp, 15);
    expect(k.state.progress).toBeLessThan(0.3);
    inp.held = true; tick(k, inp, 90);
    expect(k.done).toBe(true); expect(t.res!.outcomes).toEqual(['success']);
  });
  it('resetOnRelease: 도중에 놓으면 miss 후 처음부터', () => {
    const k = new HoldAction({ label: 'x', duration: 1, resetOnRelease: true });
    const t = track(k), inp = createKitInput();
    k.start(); inp.held = true; tick(k, inp, 30);
    inp.held = false; inp.release = true; tick(k, inp);
    expect(t.fb).toEqual(['miss']); expect(k.state.progress).toBe(0);
    const r = new HoldAction({ label: 'x', duration: 1 }); r.replay(['miss', 'success']);
    expect(r.done).toBe(true);
  });
});

describe('SequenceInput', () => {
  it('순서대로 누르면 진행, 틀리면 miss 이고 그 자리에서 다시, 끝까지 가면 완료', () => {
    const k = new SequenceInput({ label: '네 동사', order: [2, 0, 1], items: ['일어나', '걸어', '가', '보라'] });
    const t = track(k), inp = createKitInput();
    k.start();
    clearKitEdges(inp); inp.pick = 2; k.update(DT, inp);
    clearKitEdges(inp); inp.pick = 3; k.update(DT, inp);   // 틀림
    expect(k.state.cursor).toBe(1);
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp);
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    expect(k.done).toBe(true);
    expect(t.res!.outcomes).toEqual(['success', 'miss', 'success', 'success']);
  });
  it('restartOnMiss 면 처음부터, 항목 없는 연타(press)도 된다, replay 가능', () => {
    const k = new SequenceInput({ label: '말뚝', order: [1, 0], items: ['a', 'b'], restartOnMiss: true });
    const inp = createKitInput(); k.start();
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    expect(k.state.cursor).toBe(0);
    const p = new SequenceInput({ label: '말뚝', order: [0, 0, 0] });
    p.start(); press(p, inp); press(p, inp); press(p, inp);
    expect(p.done).toBe(true);
    const r = new SequenceInput({ label: 'x', order: [0, 0] }); r.replay(['success', 'miss', 'success']);
    expect(r.done).toBe(true);
  });
});

describe('SlotPicker', () => {
  it('칸 수만 고를 수 있고, 틀린 조합은 miss 후 비워 다시, 맞으면 완료', () => {
    const k = new SlotPicker({ label: '봇짐', items: ['물', '빵', '활', '돌', '기름'], pick: 2, correct: [0, 1] });
    const t = track(k), inp = createKitInput();
    k.start();
    for (const i of [2, 3, 4]) { clearKitEdges(inp); inp.pick = i; k.update(DT, inp); }
    expect(k.state.selected.filter(Boolean).length).toBe(2); // 세 번째는 무시
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(t.fb).toEqual(['miss']);
    expect(k.state.selected.some(Boolean)).toBe(false);
    for (const i of [0, 1]) { clearKitEdges(inp); inp.pick = i; k.update(DT, inp); }
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(k.done).toBe(true); expect(t.fb).toEqual(['miss', 'success']);
  });
  it('개수가 모자라면 확정되지 않고, replay 로 복원된다', () => {
    const k = new SlotPicker({ label: 'x', items: ['a', 'b', 'c'], pick: 2 });
    const inp = createKitInput(); k.start();
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp);
    clearKitEdges(inp); inp.confirm = true; k.update(DT, inp);
    expect(k.done).toBe(false);
    const r = new SlotPicker({ label: 'x', items: ['a', 'b', 'c'], pick: 2 }); r.replay(['miss', 'success']);
    expect(r.done).toBe(true);
  });
});

describe('DebateCards', () => {
  const rounds = [{ cards: ['불', '물', '구름'], correct: 1 }, { cards: ['하나', '둘'], correct: 0 }];
  it('틀리면 같은 라운드 재시도, 맞으면 다음 라운드(카드가 제자리로 바뀜), 끝까지 가면 완료', () => {
    const k = new DebateCards({ label: '논증', rounds });
    const t = track(k), inp = createKitInput();
    const items = k.state.items;
    k.start();
    expect(items.slice()).toEqual(['불', '물', '구름']);
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp);
    expect(k.state.step).toBe(0);
    clearKitEdges(inp); inp.pick = 1; k.update(DT, inp);
    expect(k.state.items).toBe(items);
    expect(items.slice()).toEqual(['하나', '둘']);
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp);
    expect(k.done).toBe(true); expect(t.res!.outcomes).toEqual(['miss', 'success', 'success']);
  });
  it('replay: miss 는 라운드를 못 넘기고 success 만 넘긴다', () => {
    const k = new DebateCards({ label: '논증', rounds });
    k.replay(['miss', 'success']);
    expect(k.done).toBe(false); expect(k.state.step).toBe(1);
    k.replay(['success', 'success']);
    expect(k.done).toBe(true);
  });
});

describe('PatrolStealth', () => {
  const mk = (onReset: (x: number, z: number) => void) => new PatrolStealth({
    label: '순찰', cones: [{ x: 0, z: 0, dir: 0, angle: Math.PI / 2, range: 10 }],
    goalX: 0, goalZ: 20, goalRadius: 1, onReset, resetX: -5, resetZ: 20, fillRate: 1, drainRate: 1,
  });
  it('원뿔 판정: 각도·거리 안만 true', () => {
    const c = { x: 0, z: 0, dir: 0, angle: Math.PI / 2, range: 10 };
    expect(PatrolStealth.inCone(c, 5, 0, 0)).toBe(true);
    expect(PatrolStealth.inCone(c, 5, 4, 0)).toBe(true);
    expect(PatrolStealth.inCone(c, 5, 6, 0)).toBe(false);
    expect(PatrolStealth.inCone(c, -5, 0, 0)).toBe(false);
    expect(PatrolStealth.inCone(c, 11, 0, 0)).toBe(false);
  });
  it('들키면 게이지가 차서 miss + 호출한 쪽 되돌림, 숨으면 느리게 차고, 목표에 닿으면 완료', () => {
    const inp = createKitInput();
    const reset = vi.fn((x: number, z: number) => { inp.px = x; inp.pz = z; }); // 호출한 쪽이 플레이어를 옮긴다
    const k = mk(reset); const t = track(k);
    k.start();
    inp.px = 5; inp.pz = 0;
    tick(k, inp, 30); expect(k.state.progress).toBeGreaterThan(0.4);
    tick(k, inp, 40);
    expect(t.fb).toEqual(['miss']);
    expect(reset).toHaveBeenCalledWith(-5, 20);
    expect(k.state.progress).toBe(0);
    inp.px = -5; tick(k, inp, 5); expect(k.state.progress).toBe(0); // 원뿔 밖
    inp.hidden = true; inp.px = 5; tick(k, inp, 30);
    expect(k.state.progress).toBeLessThan(0.2);
    inp.hidden = false; inp.px = 0; inp.pz = 20; tick(k, inp);
    expect(k.done).toBe(true); expect(t.res!.outcomes).toEqual(['miss', 'success']);
  });
  it('replay 는 되돌림을 다시 부르지 않는다', () => {
    const reset = vi.fn(); const k = mk(reset);
    k.replay(['miss', 'miss', 'success']);
    expect(reset).not.toHaveBeenCalled(); expect(k.done).toBe(true);
  });
});

describe('TimingBar settle · oneWay (9.4 — 한 번의 왕복에 한 번)', () => {
  it('settle: 판정 뒤 표식이 처음에서 쉬고, 그동안의 누름은 판정하지 않는다', () => {
    const k = new TimingBar({ label: 'x', steps: 3, period: 1.2, settle: 0.5 }); const t = track(k); k.start();
    const inp = createKitInput();
    waitMarker(k, inp, true); press(k, inp);
    expect(t.fb).toEqual(['success']);
    expect(k.settling).toBe(true);
    expect(k.state.marker).toBe(0);
    press(k, inp); press(k, inp); // 쉬는 동안 — 판정 없음
    expect(t.fb).toEqual(['success']);
    tick(k, inp, 40); // 0.5초가 지나면 다시 움직인다
    expect(k.settling).toBe(false);
    expect(k.state.marker).toBeGreaterThan(0);
  });
  it('oneWay: 차오르는 표식을 금빛에서 멈추면 success, 1 까지 두면 지나쳐 miss 후 처음부터', () => {
    const k = new TimingBar({ label: 'x', steps: 1, zoneStart: 0.6, zoneEnd: 0.8, period: 1, oneWay: true }); const t = track(k); k.start();
    const inp = createKitInput();
    tick(k, inp, 70); // 1초 넘게 두었다 — 탔다
    expect(t.fb).toEqual(['miss']);
    tick(k, inp, 30); // settle 기본 0.3초
    waitMarker(k, inp, true); press(k, inp);
    expect(t.fb).toEqual(['miss', 'success']);
    expect(k.done).toBe(true);
    expect(t.res!.outcomes).toEqual(['miss', 'success']);
    const k2 = new TimingBar({ label: 'x', steps: 1, oneWay: true }); k2.replay(['miss', 'success']);
    expect(k2.done).toBe(true);
  });
});

describe('ChargeSwing settle · setZone', () => {
  it('판정 뒤 settle 동안은 눌러도 차지 않고, setZone 으로 다음 구간을 바꾼다', () => {
    const k = new ChargeSwing({ label: 'x', steps: 2, zoneStart: 0.5, zoneEnd: 0.7, fillTime: 1, settle: 0.5 }); const t = track(k); k.start();
    const inp = createKitInput(); inp.held = true;
    for (let i = 0; i < 600 && k.state.progress < 0.6; i++) k.update(DT, inp);
    inp.held = false; inp.release = true; k.update(DT, inp); inp.release = false;
    expect(t.fb).toEqual(['success']);
    k.setZone(0.2, 0.4);
    expect(k.state.zoneStart).toBe(0.2);
    expect(k.settling).toBe(true);
    inp.held = true; tick(k, inp, 20);
    expect(k.state.progress).toBe(0); // 들어 올리는 중
    tick(k, inp, 25);
    expect(k.state.progress).toBeGreaterThan(0);
  });
});

describe('KeepBand (지키기)', () => {
  it('누르면 오르고 떼면 내려가며, 금빛 안에 머문 시간이 need 만큼 모이면 success', () => {
    const k = new KeepBand({ label: 'x', need: 1, rise: 0.6, fall: 0.4, zoneStart: 0.4, zoneEnd: 0.7 }); const t = track(k); k.start();
    expect(k.state.kind).toBe('keep');
    const inp = createKitInput();
    for (let i = 0; i < 1200 && !k.done; i++) {
      const mid = (k.state.zoneStart + k.state.zoneEnd) / 2;
      inp.held = k.state.marker < mid;
      k.update(DT, inp);
    }
    expect(k.done).toBe(true);
    expect(t.fb).toEqual(['success']);
    expect(k.state.progress).toBe(1);
  });
  it('끝까지 넘치면 miss — 게이지가 떨어지고 모은 시간을 조금 잃지만 막히지 않는다 (3초 안에 다시 구간)', () => {
    const k = new KeepBand({ label: 'x', need: 2, rise: 0.8, fall: 0.4, zoneStart: 0.4, zoneEnd: 0.7 }); const t = track(k); k.start();
    const inp = createKitInput(); inp.held = true;
    for (let i = 0; i < 600 && t.fb.length === 0; i++) k.update(DT, inp);
    expect(t.fb).toEqual(['miss']);
    expect(k.state.marker).toBeLessThan(0.5);
    const p = k.state.progress;
    inp.held = false;
    let back = -1;
    for (let i = 0; i < 180; i++) { inp.held = k.state.marker < 0.5; k.update(DT, inp); if (k.inBand) { back = i; break; } }
    expect(back).toBeGreaterThanOrEqual(0);
    expect(back * DT).toBeLessThan(3);
    expect(k.state.progress).toBeGreaterThanOrEqual(p);
  });
  it('톡톡(tap): 길게 눌러도 오르지 않고, 누를 때마다 tap 만큼 오른다', () => {
    const k = new KeepBand({ label: 'x', need: 1, tap: 0.2, fall: 0.2 }); k.start();
    expect(k.state.tap).toBe(true);
    const inp = createKitInput(); inp.held = true;
    tick(k, inp, 30);
    expect(k.state.marker).toBe(0);
    press(k, inp);
    expect(k.state.marker).toBeCloseTo(0.2, 1);
  });
  it('바람(gust)은 정해진 곡선이라 같은 입력이면 같은 결과 · replay 는 결과열만으로 되살린다', () => {
    const run = (): number[] => {
      const k = new KeepBand({ label: 'x', need: 3, gust: 0.4 }); k.start();
      const inp = createKitInput(); const out: number[] = [];
      for (let i = 0; i < 120; i++) { inp.held = i % 40 < 20; k.update(DT, inp); out.push(k.state.marker); }
      return out;
    };
    expect(run()).toEqual(run());
    const k = new KeepBand({ label: 'x', need: 3 }); const t = track(k);
    k.replay(['miss', 'success']);
    expect(k.done).toBe(true);
    expect(t.res!.outcomes).toEqual(['miss', 'success']);
  });
});

describe('OrderedPick (뒤섞인 낱말 순서 고르기)', () => {
  it('알림 문구를 바꿀 수 있고, 지금 차례만 다시 한다', () => {
    const k = new OrderedPick('x', ['a', 'b', 'c'], [2, 0, 1], '먼저 물감을 고르자'); const t = track(k); k.start();
    const inp = createKitInput();
    press(k, inp);
    expect(k.state.notice).toBe('먼저 물감을 고르자');
    clearKitEdges(inp); inp.pick = 0; k.update(DT, inp); // 자리 0 = 'c' — 틀림
    clearKitEdges(inp); inp.pick = k.correctIndex; k.update(DT, inp);
    expect(t.fb).toEqual(['miss', 'success']);
  });
});

describe('프레임 할당', () => {
  it('update 는 state·items 배열을 바꾸지 않는다', () => {
    const k = new SlotPicker({ label: 'x', items: ['a', 'b'], pick: 1 });
    const items = k.state.items, sel = k.state.selected, inp = createKitInput();
    k.start(); tick(k, inp, 120);
    expect(k.state.items).toBe(items); expect(k.state.selected).toBe(sel);
  });
  it('KeepBand·TimingBar(settle) 의 update 는 상태 객체를 바꾸지 않는다', () => {
    for (const k of [new KeepBand({ label: 'x', need: 9, gust: 0.3 }), new TimingBar({ label: 'x', steps: 9, settle: 0.3 })]) {
      const st = k.state, inp = createKitInput();
      k.start(); for (let i = 0; i < 240; i++) { inp.held = i % 30 < 15; inp.press = i % 30 === 0; k.update(DT, inp); }
      expect(k.state).toBe(st);
    }
  });
});
