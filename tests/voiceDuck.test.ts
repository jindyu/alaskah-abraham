import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/audio/audioManager';

class FakeAudio {
  static all: FakeAudio[] = [];
  volume = 1;
  loop = false;
  paused = false;
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src: string;
  constructor(src = '') { this.src = src; FakeAudio.all.push(this); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  addEventListener() {}
}

const LINE = '이 이야기는 창세기 9장부터 25장까지를 뼈대로 삼는다.';
const LINE2 = '다만 첫 권은 성경이 자세히 말하지 않는 세월을 후대 유대 전승으로 극화하며, 성경 본문과 전승을 구분해 밝힌다.';

function setup() {
  const a = new AudioManager();
  a.muted = false;
  a.masterVol = 1; a.bgmVol = 1; a.sfxVol = 1; a.voiceVol = 1;
  a.playBgm('bgm_ur');
  a.playAmbience('amb_wind');
  vi.advanceTimersByTime(3000);
  const bgm = FakeAudio.all[0];
  const amb = FakeAudio.all[1];
  return { a, bgm, amb };
}

describe('음성 중 배경음 줄이기', () => {
  beforeEach(() => {
    FakeAudio.all = [];
    vi.useFakeTimers();
    vi.stubGlobal('Audio', FakeAudio);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('0.25초에 BGM ×0.4, 환경음 ×0.7 로 내리고 끝나면 0.6초에 되돌린다', () => {
    const { a, bgm, amb } = setup();
    const b0 = bgm.volume, m0 = amb.volume;
    expect(b0).toBeGreaterThan(0);
    const v = a.playVoice(LINE) as unknown as FakeAudio;
    expect(v).toBeTruthy();
    vi.advanceTimersByTime(100);
    expect(bgm.volume).toBeLessThan(b0);
    expect(bgm.volume).toBeGreaterThan(b0 * 0.4);
    vi.advanceTimersByTime(300);
    expect(bgm.volume).toBeCloseTo(b0 * 0.4, 3);
    expect(amb.volume).toBeCloseTo(m0 * 0.7, 3);
    v.onended!();
    vi.advanceTimersByTime(300);
    expect(bgm.volume).toBeLessThan(b0);
    vi.advanceTimersByTime(400);
    expect(bgm.volume).toBeCloseTo(b0, 3);
    expect(amb.volume).toBeCloseTo(m0, 3);
  });

  it('음성이 이어지면 마지막 음성이 끝날 때까지 줄인 채로 둔다', () => {
    const { a, bgm } = setup();
    const b0 = bgm.volume;
    a.playVoice(LINE);
    vi.advanceTimersByTime(500);
    const second = a.playVoice(LINE2) as unknown as FakeAudio;
    expect(second).toBeTruthy();
    vi.advanceTimersByTime(1500);
    expect(bgm.volume).toBeCloseTo(b0 * 0.4, 3);
    second.onended!();
    vi.advanceTimersByTime(700);
    expect(bgm.volume).toBeCloseTo(b0, 3);
  });

  it('stopVoice 도 되돌린다', () => {
    const { a, bgm } = setup();
    const b0 = bgm.volume;
    a.playVoice(LINE);
    vi.advanceTimersByTime(500);
    a.stopVoice();
    vi.advanceTimersByTime(700);
    expect(bgm.volume).toBeCloseTo(b0, 3);
  });

  it('음소거면 음성도 줄이기도 없다', () => {
    const { a, bgm } = setup();
    a.muted = true;
    a.applyVolumes();
    vi.advanceTimersByTime(500);
    expect(a.playVoice(LINE)).toBeNull();
    vi.advanceTimersByTime(700);
    expect(bgm.volume).toBe(0);
  });

  it('줄이는 중 applyVolumes 도 줄인 목표를 따른다', () => {
    const { a, bgm } = setup();
    a.playVoice(LINE);
    vi.advanceTimersByTime(500);
    a.bgmVol = 0.5;
    a.applyVolumes();
    vi.advanceTimersByTime(500);
    expect(bgm.volume).toBeCloseTo(a.masterVol * 0.5 * 0.4, 3);
  });
});
