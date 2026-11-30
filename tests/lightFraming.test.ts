/**
 * R3-C 빛·색·화면 구조 (docs/BOOK1_PLAN.md §9.1-3): 시간층 프리셋이 서로 확실히 다르고, 위젯 예약 구역만큼 주인공을 위로 올리며,
 * 밤에는 가까운 등잔·횃불 자리에 등불 점광원 풀을 옮긴다.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createLights, collectNightGlow, updateGameLights, LAMP_POOL } from '../src/game/gameLights';
import { setWidgetRect, widgetReserve, WIDGET_RESERVE_DEFAULT } from '../src/game/frameLoop';

type PR = typeof import('../src/renderer/pixelRenderer');
let R: PR;
beforeAll(async () => {
  // pixelRenderer 는 모듈을 읽을 때 location.search(?h= ?view=)를 본다
  const g = globalThis as { location?: { search: string } };
  if (!g.location) g.location = { search: '' };
  R = await import('../src/renderer/pixelRenderer');
});

describe('시간층 프리셋 (정지 화면 한 장으로 구분)', () => {
  it('전설만 세피아·필름 결이 세고, 기억만 가장자리가 바래며, 현재는 둘 다 없다', () => {
    const { present, legend, memory } = R.PRESETS;
    expect(legend.sepia).toBeGreaterThanOrEqual(0.7);
    expect(legend.grain).toBeGreaterThan(memory.grain);
    expect(present.sepia).toBe(0);
    expect(memory.sepia).toBe(0);
    expect(memory.edgeFade).toBeGreaterThanOrEqual(0.5);
    expect(present.edgeFade).toBe(0);
    expect(legend.edgeFade).toBe(0);
    // 전설은 비네트가 가장 무겁고, 기억은 어두운 비네트 대신 바램
    expect(legend.vignette).toBeGreaterThan(present.vignette);
    expect(memory.vignette).toBeLessThan(present.vignette);
    // 현재는 화로빛으로 따뜻하고(빨강>파랑), 기억도 바랜 종이처럼 따뜻하다 (docs/BOOK1_SHOTS.md §0: 채도 0.85·따뜻함) — 기억은 들뜬 검정(lift)으로 가른다
    expect(present.tint[0]).toBeGreaterThan(present.tint[2]);
    expect(memory.tint[0]).toBeGreaterThan(memory.tint[2]);
    expect(memory.sat).toBeCloseTo(0.85, 2);
    expect(memory.lift[0]).toBeGreaterThan(present.lift[0]);
    // 채도: 현재 > 기억 > 전설
    expect(present.sat).toBeGreaterThan(memory.sat);
    expect(memory.sat).toBeGreaterThan(legend.sat);
  });
});

describe('위젯 예약 구역 · 세로 구도', () => {
  it('위젯이 없으면 기준 높이, 아래 30% 를 덮으면 주인공이 화면 위 65% 안에 온다', () => {
    expect(R.reservedFocusFromTop(0.5, 0)).toBe(0.5);
    const f = R.reservedFocusFromTop(0.5, 0.3);
    expect(f).toBeLessThan(0.45);
    expect(f).toBeGreaterThan(0.3);
    // 세로 화면 기준도 위로만 옮긴다 (이미 충분히 위면 그대로)
    expect(R.reservedFocusFromTop(R.PORTRAIT_FOCUS_FROM_TOP, 0.3)).toBeLessThanOrEqual(R.PORTRAIT_FOCUS_FROM_TOP);
    expect(R.reservedFocusFromTop(0.3, 0.1)).toBe(0.3);
    // 화면 대부분을 덮어도 주인공을 화면 밖으로 밀지 않는다
    expect(R.reservedFocusFromTop(0.5, 0.95)).toBeGreaterThan(0.2);
  });

  it('세로 화면 초점은 아래 절반이 빈 땅이 되지 않게 가운데 가까이 (0.45~0.5)', () => {
    expect(R.PORTRAIT_FOCUS_FROM_TOP).toBeGreaterThanOrEqual(0.45);
    expect(R.PORTRAIT_FOCUS_FROM_TOP).toBeLessThanOrEqual(0.5);
  });

  it('widgetReserve: 위젯이 그려질 때만, 마지막 패널 윗변에서 화면 아래까지', () => {
    const hud = { minigame: null as unknown, letterbox: 0, h: 540 };
    expect(widgetReserve(hud, false)).toBe(0);
    hud.minigame = {};
    const minigameRect = { y: 0, h: 0 };
    setWidgetRect(null);
    expect(widgetReserve(hud, false)).toBe(WIDGET_RESERVE_DEFAULT);
    setWidgetRect(minigameRect);
    expect(widgetReserve(hud, false)).toBe(WIDGET_RESERVE_DEFAULT);
    minigameRect.y = 378; minigameRect.h = 100;
    expect(widgetReserve(hud, false)).toBeCloseTo(0.3, 5);
    expect(widgetReserve(hud, true)).toBe(0); // 모달이 열리면 위젯을 그리지 않는다
    hud.letterbox = 1;
    expect(widgetReserve(hud, false)).toBe(0); // 컷신 레터박스 중에도
  });
});

describe('밤 등불 점광원 풀', () => {
  function glowPoints(pts: number[][]): THREE.Points {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial());
    p.userData.night = true;
    return p;
  }

  it('광원 수는 늘 같고, 밤에는 가까운 불빛 자리에 켜지고 낮에는 꺼진다', () => {
    const scene = new THREE.Scene();
    const L = createLights(scene);
    expect(L.lamps.length).toBe(LAMP_POOL);
    const root = new THREE.Group();
    root.add(glowPoints([[2, 2, 0], [-3, 2, 0], [40, 2, 0], [0, 2, 5], [0, 30, 0] /* 별: 제외 */]));
    expect(collectNightGlow(root)).toBe(4);
    const nLights = scene.children.filter((o) => (o as THREE.Light).isLight).length;

    updateGameLights('ur_workshop', root, 1000, 0, 0, 1);
    const on = L.lamps.filter((l) => l.intensity > 0);
    expect(on.length).toBe(3);
    // 멀리(40유닛) 있는 불빛은 고르지 않는다
    for (const l of on) expect(Math.abs(l.position.x)).toBeLessThan(10);
    // 주인공 보조광이 켜진다 (따뜻한 작은 빛)
    expect(L.torchLight.intensity).toBeGreaterThan(0);
    expect(L.torchLight.distance).toBeLessThan(6);

    updateGameLights('ur_workshop', root, 1000, 0, 0, 0);
    expect(L.lamps.every((l) => l.intensity === 0)).toBe(true);
    expect(L.torchLight.intensity).toBe(0);
    // 풀무불은 낮밤과 관계없이 횃불
    updateGameLights('ur_furnace', root, 1000, 0, 0, 0);
    expect(L.torchLight.intensity).toBeGreaterThan(1);
    expect(L.torchLight.distance).toBe(16);
    // 광원 수는 그대로 (셰이더 재컴파일 없음)
    expect(scene.children.filter((o) => (o as THREE.Light).isLight).length).toBe(nLights);
  });
});
