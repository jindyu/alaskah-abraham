import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/audio/audioManager';

class FakeAudio {
  static all: FakeAudio[] = [];
  volume = 1;
  loop = false;
  paused = false;
  src: string;
  constructor(src = '') { this.src = src; FakeAudio.all.push(this); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  addEventListener() {}
}

describe('배경음·환경음 믹싱', () => {
  beforeEach(() => {
    FakeAudio.all = [];
    vi.useFakeTimers();
    vi.stubGlobal('Audio', FakeAudio);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('환경음은 서서히 바뀌고, 이전 루프는 줄어든 뒤 멈춘다', () => {
    const a = new AudioManager();
    a.muted = false;
    a.playAmbience('amb_wind');
    const first = FakeAudio.all[0];
    expect(first.volume).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(first.volume).toBeGreaterThan(0);

    a.playAmbience('amb_fire');
    const second = FakeAudio.all[1];
    expect(first.paused).toBe(false); // 바로 끊지 않는다
    vi.advanceTimersByTime(2000);
    expect(first.paused).toBe(true);
    expect(second.volume).toBeGreaterThan(0);
  });

  it('배경음(BGM)을 꺼도 환경음은 남는다', () => {
    const a = new AudioManager();
    a.muted = false;
    a.bgmVol = 0;
    a.playAmbience('amb_wind');
    vi.advanceTimersByTime(2000);
    expect(FakeAudio.all[0].volume).toBeGreaterThan(0);
  });

  it('applyVolumes 는 지금 울리는 배경음에 바로 반영한다', () => {
    const a = new AudioManager();
    a.muted = false;
    a.playBgm('bgm_ur');
    vi.advanceTimersByTime(2000);
    const bgm = FakeAudio.all[0];
    expect(bgm.volume).toBeGreaterThan(0);
    a.bgmVol = 0;
    a.applyVolumes();
    vi.advanceTimersByTime(500);
    expect(bgm.volume).toBe(0);
  });
});
