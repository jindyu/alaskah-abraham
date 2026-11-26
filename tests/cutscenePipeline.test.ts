import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Cutscene, SKIP_BEGIN, SKIP_END, SKIP_GUARD, afterCutsceneEnds, holdForVoice, type VoiceSink } from '../src/systems/cutscene/cutscene';
import { CutsceneEngine, type CutsceneHost } from '../src/systems/cutscene/cutsceneEngine';
import { easeLetterbox, lerpFactor } from '../src/game/frameLoop';
import { createChapterPlayback } from '../src/game/chapterPlayback';
import { cancelTimers } from '../src/game/timers';

const SPACE = { code: 'Space', repeat: false } as KeyboardEvent;
const ESC = { code: 'Escape', repeat: false } as KeyboardEvent;

function sink(voice: { duration: number } | null = null): VoiceSink {
  return { stopVoice: () => undefined, playVoice: () => voice as unknown as HTMLAudioElement | null };
}

describe('Cutscene: 넘기기 보호 (SKIP_GUARD)', () => {
  it('자막이 막 뜬 직후의 넘기기 입력은 버리고, 0.6초 뒤에는 받는다', () => {
    const c = new Cutscene(sink());
    c.play([{ caption: '첫 자막', hold: 10 }, { caption: '둘째 자막', hold: 10 }]);
    c.key(SPACE); // 장면을 연 E/Space 와 같은 입력
    c.update(0.016);
    expect(c.caption?.text).toBe('첫 자막');
    c.update(SKIP_GUARD); // 보호 시간 지남
    c.key(SPACE);
    c.update(0.016);
    expect(c.caption?.text).toBe('둘째 자막');
  });
  it('넘길 수 없는 대기 중 누른 입력이 다음 자막까지 남지 않는다', () => {
    const c = new Cutscene(sink());
    let ok = false;
    c.play([{ until: () => ok, max: 5 }, { caption: '자막', hold: 10 }]);
    c.update(1);
    c.key(SPACE);
    c.update(0.016);
    ok = true;
    c.update(0.016);
    expect(c.caption?.text).toBe('자막');
    c.update(1);
    expect(c.caption?.text).toBe('자막');
  });
  it('Esc 구간 건너뛰기는 SKIP_END 를 지나 다음 단계로 이어진다 (표시 단계에서 멈추지 않음)', () => {
    const c = new Cutscene(sink());
    c.play([{ mark: SKIP_BEGIN }, { caption: '긴 이야기', hold: 30 }, { mark: SKIP_END }, { caption: '끝', hold: 10 }]);
    c.key(ESC);
    expect(c.caption?.text).toBe('끝');
  });
});

describe('Cutscene: 음성 길이만큼 자막 유지', () => {
  it('음성 길이를 알게 되면 자막 hold 를 늘린다 (모르면 쓴 hold 그대로)', () => {
    const voice = { duration: NaN };
    const c = new Cutscene(sink(voice));
    c.play([{ caption: '말씀', hold: 3 }]);
    c.update(0.1);
    expect(c.caption?.hold).toBe(3);
    voice.duration = 7;
    c.update(0.1);
    expect(c.caption?.hold).toBe(holdForVoice(3, 7));
    c.update(3.5); // 쓴 hold(3)는 지났지만 음성이 아직 나오는 중
    expect(c.caption).not.toBeNull();
    c.update(4.5);
    expect(c.running).toBe(false);
  });
  it('음성이 자막보다 짧으면 쓴 hold 를 줄이지 않는다', () => {
    const c = new Cutscene(sink({ duration: 1 }));
    c.play([{ caption: '말씀', hold: 5 }]);
    c.update(0.1);
    expect(c.caption?.hold).toBe(5);
  });
});

describe('Cutscene: 공통 정리 (onEnd) 와 종료 알림', () => {
  it('끝나거나·중단되거나·다른 장면이 대신하면 onEnd 를 한 번씩 부른다', () => {
    const c = new Cutscene(sink());
    const ends: string[] = [];
    c.onEnd = (tag) => ends.push(tag);
    c.play([{ wait: 0.1 }], undefined, 'a');
    c.update(0.2);
    expect(ends).toEqual(['a']);
    c.play([{ wait: 1 }], undefined, 'b');
    c.abort();
    c.abort(); // 이미 멈춘 뒤에는 다시 부르지 않음
    expect(ends).toEqual(['a', 'b']);
    c.play([{ wait: 1 }], undefined, 'c');
    c.play([{ wait: 1 }], undefined, 'd'); // c 를 대신함
    expect(ends).toEqual(['a', 'b', 'c']);
  });
  it('onEnd 는 onDone 보다 먼저 불려, 이어지는 장면이 정한 상태를 지우지 않는다', () => {
    const c = new Cutscene(sink());
    const order: string[] = [];
    c.onEnd = () => order.push('end');
    c.play([{ wait: 0.1 }], () => order.push('done'));
    c.update(0.2);
    expect(order).toEqual(['end', 'done']);
  });
  it('afterCutsceneEnds 콜백은 장면이 끝날 때 한 번만 불린다', () => {
    const c = new Cutscene(sink());
    const cb = vi.fn();
    c.play([{ wait: 0.1 }]);
    afterCutsceneEnds(cb);
    c.update(0.2);
    expect(cb).toHaveBeenCalledOnce();
    c.play([{ wait: 0.1 }]);
    c.update(0.2);
    expect(cb).toHaveBeenCalledOnce();
  });
});

describe('CutsceneEngine: 대사 넘기기 보호', () => {
  it('대사가 뜬 직후의 advance 는 버리고, 0.6초 뒤에는 다음 대사로 넘긴다', () => {
    const hud = { dialogue: null as null | { text: string }, cinematicTitle: null };
    const audio = { playVoice: () => null, stopVoice: () => undefined, playVoiceBlip: () => undefined };
    const host = { scene: new THREE.Scene(), renderer: {}, hud, audio, crowd: {} } as unknown as CutsceneHost;
    const e = new CutsceneEngine(host);
    e.playSequence([{ step_type: 'dialogue', speaker: '', text: '하나' }, { step_type: 'dialogue', speaker: '', text: '둘' }]);
    e.advance();
    expect(hud.dialogue?.text).toBe('하나');
    e.update(SKIP_GUARD + 0.05);
    e.advance();
    expect(hud.dialogue?.text).toBe('둘');
  });
});

describe('frameLoop 보간 도우미', () => {
  it('레터박스는 dt 에 비례해 들어오고, 거의 닿으면 딱 맞추며, dt=0(고정 시계)이면 바로 목표', () => {
    let lb = 0;
    lb = easeLetterbox(lb, 1, 0.05);
    expect(lb).toBeGreaterThan(0);
    expect(lb).toBeLessThan(1);
    for (let i = 0; i < 120; i++) lb = easeLetterbox(lb, 1, 0.016);
    expect(lb).toBe(1);
    expect(easeLetterbox(0.4, 0, 0)).toBe(0);
  });
  it('카메라 보간 계수는 프레임률과 무관하다 (30fps 한 번 = 60fps 두 번)', () => {
    const one = lerpFactor(1 / 30, 4.5);
    const half = lerpFactor(1 / 60, 4.5);
    expect(1 - one).toBeCloseTo((1 - half) * (1 - half), 10);
    expect(lerpFactor(0, 4.5)).toBe(1);
  });
});

describe('chapterPlayback: 연출 → 대본 즉시 잇기', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });
  it('연출이 끝났다는 알림을 받으면 폴링을 기다리지 않고 바로 대본을 재생한다', async () => {
    const st = { busy: true };
    let resume: (() => void) | null = null;
    const played: unknown[] = [];
    const pb = createChapterPlayback({
      getBook: () => 2, getChapter: () => 0, meta: () => undefined,
      busy: () => st.busy, stagingRunning: () => st.busy,
      afterStaging: (cb) => { resume = cb; },
      playSteps: (s) => played.push(s), toast: () => undefined,
      loadScript: async () => ({ default: { chapters: [{ steps: [{ step_type: 'dialogue', speaker: '아브람', text: '안녕' }] }] } }),
    });
    pb.play();
    expect(resume).not.toBeNull();
    st.busy = false;
    resume!();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(played.length).toBe(1); // 타이머(400ms)를 돌리지 않았는데도 재생됨
    await vi.advanceTimersByTimeAsync(500); // 안전망 폴링은 중복 재생하지 않음
    expect(played.length).toBe(1);
  });
});
