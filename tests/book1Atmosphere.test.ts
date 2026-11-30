/**
 * 1권 분위기(2차 계획): 장 시간대(stageVariant → 하늘·빛·안개), 장 명세의 소리(배경음·환경음, 이어하기·8장 막간 포함),
 * 효과음 믹스 위계(스팅어 > 환경 일회성 > 폴리·UI).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { chapterBed, createChapterFlow } from '../src/game/chapterFlow';
import { createGameState } from '../src/game/gameState';
import { ChapterLog } from '../src/game/chapterLog';
import { cancelTimers } from '../src/game/timers';
import { createAtmosphere, setChapterTime, setChapterTimeOfDay, chapterTimeFor } from '../src/game/atmosphere';
import { book1ChapterTime, ch4GazeTime, chapterNight, chapterTimePreset, variantEndTime, variantStartTime } from '../src/game/timeOfDay';
import { getBook1Spec, getChapterSpec } from '../src/data/chapterSpec/schema';
import { STAGING } from '../src/systems/scenes/staging/chapterStaging';
import { AudioManager } from '../src/audio/audioManager';
import sfx from '../src/data/sfxManifest.json';
import type { Step } from '../src/systems/cutscene/cutscene';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    badges: [] as string[], showFrameBadge(t: string) { (store.badges as string[]).push(t); },
    codex: { open: false, entries: [] }, chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 },
    pauseMenu: { open: false }, help: { open: false }, choice: null, cinematicTitle: null,
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}
/** 배경음·환경음 호출 기록 (나머지는 아무것도 안 함) */
function makeAudio() {
  const calls: string[] = [];
  const rec: Record<string, unknown> = {
    calls,
    playBgm: (k: string) => { calls.push(`bgm:${k}`); },
    stopBgm: () => { calls.push('bgm:-'); },
    playAmbience: (k: string) => { calls.push(`amb:${k}`); },
    stopAmbience: () => { calls.push('amb:-'); },
  };
  return new Proxy(rec, { get: (t, p) => (p in t ? t[p as string] : noop()) }) as any;
}
function lights() {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  const hemi = new THREE.HemisphereLight();
  return { scene, sun, hemi };
}
const bgHex = (s: THREE.Scene) => (s.background as THREE.Color).getHex();
/** sRGB 밝기(HSL lightness) */
const lum = (hex: number) => { const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255; return (Math.max(r, g, b) + Math.min(r, g, b)) / 510; };

/** 단계를 끝까지 돈다 (do 실행, animate 는 0·0.5·1) */
function run(steps: Step[]): void {
  for (const s of steps as Array<Record<string, any>>) {
    if (typeof s.do === 'function') s.do();
    else if (typeof s.animate === 'number' && typeof s.frame === 'function') { s.frame(0); s.frame(0.5); s.frame(1); }
  }
}

function harness(opts: { resume?: boolean } = {}) {
  const sm = new StageManager(new THREE.Scene());
  const played: Array<{ steps: Step[]; onDone?: () => void; tag?: string }> = [];
  const state = createGameState(null);
  state.playSeconds = 30;
  const hud = makeHud();
  const audio = makeAudio();
  const L = lights();
  const apply = createAtmosphere({ ...L, setMinimapLabel: () => undefined, currentBook: () => state.book });
  const sceneCtx: any = {
    renderer: { setGradePreset: () => undefined, setTilt: () => undefined, resetTilt: () => undefined },
    hud, audio, particles: noop(), player: { root: new THREE.Object3D(), face: () => undefined }, stageManager: sm, setCameraFocus: () => undefined,
  };
  const flow = createChapterFlow({
    state, hasSave: true, hud, audio, crowd: noop(), particles: noop(), interactions: new Interactions(),
    cutscene: { running: false, tag: '', abort: () => undefined, play(steps: Step[], onDone?: () => void, tag?: string) { played.push({ steps, onDone, tag }); } } as any,
    cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => undefined } as any,
    stageManager: sm, player: sceneCtx.player, chapterLog: new ChapterLog(), sceneCtx,
    applyAtmosphere: apply, setHero: (h) => { state.hero = h; },
    resumeWithProgress: opts.resume,
  });
  return { sm, played, state, audio, flow, ...L };
}

afterEach(() => { cancelTimers(); setChapterTime(null, ''); vi.useRealTimers(); });

describe('장 시간대: stageVariant → 시간대', () => {
  it('변형 이름을 읽는다 (A_to_B 는 A 로 시작해 B 로 넘어간다)', () => {
    expect(variantStartTime('night_roof')).toBe('night');
    expect(variantStartTime('night_to_morning')).toBe('night');
    expect(variantEndTime('night_to_morning')).toBe('morning');
    expect(variantStartTime('night_streets_east_gate')).toBe('night');
    expect(variantEndTime('night_streets_east_gate')).toBeNull();
    expect(variantStartTime('evening')).toBe('dusk');
    expect(variantStartTime(undefined)).toBeNull();
  });

  it('1권 장마다 의도한 시간: 4 저녁(→ 밤 → 새벽), 5·8 밤, 10 새벽, 12 저녁, 나머지는 무대 기본(낮·장막 밤·들판 해 질 녘)', () => {
    const want: Record<number, string | null> = { 0: null, 1: null, 2: null, 3: null, 4: 'dusk', 5: 'night', 6: null, 7: null, 8: 'night', 9: null, 10: 'dawn', 11: null, 12: 'dusk' };
    for (const c of getBook1Spec().chapters) expect(book1ChapterTime(c.chapter, c.stageVariant), `${c.chapter}장`).toBe(want[c.chapter]);
  });

  it('1권 밤은 어둡되 칠흑은 아니다: 하늘은 보이고, 반구광·달빛은 낮보다 확실히 낮으며, 밤 보정이 가장 세다', () => {
    const n = chapterTimePreset('night')!;
    expect(lum(n.sky)).toBeGreaterThan(0.12);
    expect(lum(n.sky)).toBeLessThan(0.2);
    // 흐린 낮처럼 보이지 않게: 반구광·달빛을 낮(1.3·2.4)의 절반 아래로
    expect(n.hemiIntensity).toBeGreaterThan(0.3);
    expect(n.hemiIntensity).toBeLessThanOrEqual(0.65);
    expect(n.sunIntensity).toBeGreaterThan(0.5);
    expect(n.sunIntensity).toBeLessThanOrEqual(1.2);
    expect(n.night).toBe(1);
    // 저녁(12장)도 예전처럼 밝지 않게
    const d = chapterTimePreset('dusk')!;
    expect(d.hemiIntensity).toBeLessThan(1);
    expect(d.sunIntensity).toBeLessThan(2);
  });

  it('4장 응시 단계마다 시간대: 저녁 → 밤 → 새벽, 셋은 하늘·빛·밤 보정이 서로 다르다', () => {
    expect([0, 1, 2].map(ch4GazeTime)).toEqual(['dusk', 'night', 'dawn']);
    const ps = (['dusk', 'night', 'dawn'] as const).map((t) => chapterTimePreset(t)!);
    expect(new Set(ps.map((p) => p.sky)).size).toBe(3);
    expect(new Set(ps.map((p) => p.night)).size).toBe(3);
    // 밤이 가장 어둡고, 새벽은 밤보다 밝다
    expect(ps[1].hemiIntensity).toBeLessThan(ps[0].hemiIntensity);
    expect(ps[2].hemiIntensity).toBeGreaterThan(ps[1].hemiIntensity);
    expect(chapterNight('night')).toBeGreaterThan(chapterNight('dusk'));
    expect(chapterNight('dusk')).toBeGreaterThan(chapterNight('dawn'));
    expect(chapterNight('day')).toBe(0);
  });

  it('밤 보정 세기가 scene.userData.night 로 전해지고 setChapterTimeOfDay 로 함께 옮겨 간다', () => {
    const L = lights();
    setChapterTime('night', 'ur_workshop');
    const apply = createAtmosphere({ ...L, setMinimapLabel: () => undefined, currentBook: () => 1 });
    apply('MESOPOTAMIA', 'ur_workshop');
    expect(L.scene.userData.night).toBe(1);
    setChapterTimeOfDay('dawn', 0);
    expect(L.scene.userData.night).toBeCloseTo(chapterNight('dawn'), 5);
    setChapterTime(null, 'ur_workshop');
    apply('MESOPOTAMIA', 'ur_workshop');
    expect(L.scene.userData.night).toBe(0);
  });

  it('같은 무대(우르 공방)도 낮과 밤의 하늘·빛·안개가 다르고, 시간대는 지정한 무대에만 입힌다', () => {
    const L = lights();
    const apply = createAtmosphere({ ...L, setMinimapLabel: () => undefined, currentBook: () => 1 });
    setChapterTime(null, 'ur_workshop');
    apply('MESOPOTAMIA', 'ur_workshop');
    const day = { sky: bgHex(L.scene), sun: L.sun.intensity, hemi: L.hemi.color.getHex(), fog: L.scene.fog };
    setChapterTime('night', 'ur_workshop');
    apply('MESOPOTAMIA', 'ur_workshop');
    const night = chapterTimePreset('night')!;
    expect(bgHex(L.scene)).toBe(night.sky);
    expect(bgHex(L.scene)).not.toBe(day.sky);
    expect(L.sun.intensity).toBeLessThan(day.sun);
    expect(L.hemi.color.getHex()).not.toBe(day.hemi);
    expect(day.fog).toBeNull();
    expect(L.scene.fog).toBeInstanceOf(THREE.FogExp2);
    // 다른 무대(장막)는 그 무대 고유 조명 그대로
    apply('MESOPOTAMIA', 'abraham_tent');
    expect(bgHex(L.scene)).toBe(0x0e1230);
    expect(L.scene.fog).toBeNull();
  });

  it('setChapterTimeOfDay: 지금 무대의 하늘·빛을 fadeSec 동안 아침으로 옮긴다 (5장 새벽 디졸브)', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
    const L = lights();
    const apply = createAtmosphere({ ...L, setMinimapLabel: () => undefined, currentBook: () => 1 });
    setChapterTime('night', 'ur_workshop');
    apply('MESOPOTAMIA', 'ur_workshop');
    const nightSky = bgHex(L.scene);
    setChapterTimeOfDay('morning', 1);
    vi.advanceTimersByTime(500);
    const mid = bgHex(L.scene);
    expect(mid).not.toBe(nightSky);
    expect(mid).not.toBe(chapterTimePreset('morning')!.sky);
    vi.advanceTimersByTime(700);
    expect(bgHex(L.scene)).toBe(chapterTimePreset('morning')!.sky);
    expect(L.scene.fog, '아침은 안개가 걷힌다').toBeNull();
    expect(chapterTimeFor('ur_workshop')).toBe('morning');
  });
});

describe('장 흐름이 장 시간대를 입힌다', () => {
  it('4장 옥상(해 질 녘에서 시작)·12장 저녁은 저녁 하늘, 3장 공방은 낮 하늘', () => {
    const h = harness();
    h.flow.loadChapter(1, 3);
    const day = bgHex(h.scene);
    h.flow.loadChapter(1, 4);
    expect(bgHex(h.scene)).toBe(chapterTimePreset('dusk')!.sky);
    expect(bgHex(h.scene)).not.toBe(day);
    h.flow.loadChapter(1, 12);
    expect(bgHex(h.scene)).toBe(chapterTimePreset('dusk')!.sky);
    h.flow.loadChapter(2, 0);
    expect(chapterTimeFor(h.sm.stage!.id), '다른 권은 장 시간대가 없다').toBeNull();
  });

  it('8장: 장막 막간은 장막 조명, 본 무대(우르 밤거리)로 옮기면 밤', () => {
    const h = harness();
    h.flow.loadChapter(1, 8);
    expect(h.sm.stage?.id).toBe('abraham_tent');
    expect(bgHex(h.scene)).toBe(0x0e1230);
    run(h.played.find((p) => p.tag === 'staging_1_8')!.steps);
    expect(h.sm.stage?.id).toBe('ur_workshop');
    expect(bgHex(h.scene)).toBe(chapterTimePreset('night')!.sky);
  });

  it('이어하기(도입 생략)에서도 장 시간대가 입혀진다', () => {
    const h = harness({ resume: true });
    h.flow.loadChapter(1, 5);
    expect(bgHex(h.scene)).toBe(chapterTimePreset('night')!.sky);
  });
});

describe('장 명세의 소리가 기준이다 (1권)', () => {
  // playBgm('') 는 아무것도 하지 않는다 (staging 의 bgm 을 비운 자리) — 기록에서 뺀다
  const bgmCalls = (calls: string[]) => calls.filter((c) => c.startsWith('bgm:') && c !== 'bgm:');

  it('장마다 명세의 배경음·환경음을 깔고, 1권 연출(staging)의 bgm 은 쓰지 않는다', () => {
    for (const c of getBook1Spec().chapters) {
      if (c.prelude?.length) continue; // 8장은 따로
      const h = harness();
      h.flow.loadChapter(1, c.chapter);
      for (const p of h.played) run(p.steps);
      const bed = chapterBed(c)!;
      const bgms = bgmCalls(h.audio.calls);
      expect(bgms[0], `${c.chapter}장 배경음`).toBe(bed.bgm ? `bgm:${bed.bgm}` : 'bgm:-');
      expect(h.audio.calls.find((x: string) => x.startsWith('amb:')), `${c.chapter}장 환경음`).toBe(bed.ambience ? `amb:${bed.ambience}` : 'amb:-');
      const staged = STAGING.find((s) => s.book === 1 && s.chapter === c.chapter);
      if (staged && staged.bgm !== bed.bgm) expect(bgms, `${c.chapter}장: staging bgm(${staged.bgm})이 울리지 않는다`).not.toContain(`bgm:${staged.bgm}`);
    }
  });

  it('이어하기에서도 명세의 배경음 (4장이 니므롯 곡으로 시작하지 않는다)', () => {
    const h = harness({ resume: true });
    h.flow.loadChapter(1, 4);
    const bed = chapterBed(getChapterSpec(4))!;
    expect(bgmCalls(h.audio.calls)).toEqual([bed.bgm ? `bgm:${bed.bgm}` : 'bgm:-']);
    expect(h.audio.calls).not.toContain('bgm:bgm_nimrod_empire');
  });

  it('8장 막간 → 본 무대: 막간 소리(preludeBgm/preludeAmbience) 뒤 본 장 소리로만, 무대 기본·staging 곡이 끼지 않는다', () => {
    const spec = getChapterSpec(8)!;
    const pre = chapterBed(spec, 'prelude')!;
    const main = chapterBed(spec, 'main')!;
    const h = harness();
    h.flow.loadChapter(1, 8);
    expect(h.audio.calls.slice(0, 2)).toEqual([pre.bgm ? `bgm:${pre.bgm}` : 'bgm:-', pre.ambience ? `amb:${pre.ambience}` : 'amb:-']);
    run(h.played.find((p) => p.tag === 'staging_1_8')!.steps);
    const allowed = new Set([pre.bgm, main.bgm].map((k) => (k ? `bgm:${k}` : 'bgm:-')));
    for (const c of bgmCalls(h.audio.calls)) expect(allowed.has(c), `뜻밖의 배경음 ${c}`).toBe(true);
    expect(bgmCalls(h.audio.calls).pop()).toBe(main.bgm ? `bgm:${main.bgm}` : 'bgm:-');
    expect(h.audio.calls.filter((c: string) => c.startsWith('amb:')).pop()).toBe(main.ambience ? `amb:${main.ambience}` : 'amb:-');
  });

  it('chapterBed: null·빈 값은 침묵, prelude 값이 없으면 본 장 값', () => {
    const spec = { audio: { bgm: '', ambience: 'amb_tent', stingers: [], preludeAmbience: null } } as any;
    expect(chapterBed(spec)).toEqual({ bgm: null, ambience: 'amb_tent' });
    expect(chapterBed(spec, 'prelude')).toEqual({ bgm: null, ambience: null });
    expect(chapterBed(null)).toBeNull();
  });
});

describe('효과음 믹스 위계', () => {
  const M = sfx as Record<string, { volumeDb: number; category: string; loop: boolean }>;
  it('스팅어 ≈ 0dB > 환경 일회성 ≈ −4dB > 폴리·UI ≈ −6dB', () => {
    for (const k of ['sting_ominous', 'sting_divine', 'sting_revelation', 'sting_grief', 'sting_release', 'war_drum_stinger', 'fx_divine_presence', 'fx_ominous_sting']) expect(M[k].volumeDb, k).toBe(0);
    for (const k of Object.keys(M)) {
      const v = M[k];
      if (v.loop) continue;
      if (['ui', 'footstep', 'foley', 'object'].includes(v.category)) expect(v.volumeDb, k).toBe(-6);
      if (['animal', 'crowd'].includes(v.category)) expect(v.volumeDb, k).toBe(-4);
    }
  });

  it('audioManager 는 효과음마다 volumeDb 를 음량에 반영한다', () => {
    class FakeAudio { volume = 1; paused = true; ended = false; currentTime = 0; src: string; constructor(s = '') { this.src = s; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } addEventListener() {} }
    vi.stubGlobal('Audio', FakeAudio);
    try {
      const a = new AudioManager();
      a.muted = false; a.masterVol = 1; a.sfxVol = 1;
      a.playSfx('sting_grief');
      a.playSfx('ui_confirm');
      const pool = (a as any).sfxPool as Map<string, FakeAudio[]>;
      const sting = pool.get('sting_grief')![0].volume;
      const ui = pool.get('ui_confirm')![0].volume;
      expect(sting).toBeCloseTo(1, 3);
      expect(ui).toBeCloseTo(Math.pow(10, -6 / 20), 3);
    } finally { vi.unstubAllGlobals(); }
  });
});
