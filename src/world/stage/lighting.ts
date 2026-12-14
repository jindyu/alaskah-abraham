import { Color, DirectionalLight, Fog, HemisphereLight, PointLight, Vector3, type Scene } from 'three';
import type { Marker } from './markers.ts';
import type { StageManifest } from './stageManifest.ts';

/**
 * 빛: 해 1개(그림자) + 반구광 + 안개 + 마커의 등불. 시간대 프리셋이 하늘(돔)·림 색도 함께 정한다 (단계 1-2).
 * 안개 색 = 하늘의 지평선 색 → 지형 끝이 하늘에 녹는다.
 */
export interface TimePreset {
  sunColor: string;
  sunIntensity: number;
  /** 무대의 sun.time 과 다른 시간대로 볼 때 쓸 해 방향. null 이면 늘 무대의 sun.dir */
  sunDir: [number, number, number] | null;
  sky: string;
  ground: string;
  hemiIntensity: number;
  /** 안개 색 = 하늘 지평선 색 */
  fog: string;
  fogNear: number;
  fogFar: number;
  /** 하늘 꼭대기 색 */
  zenith: string;
  /** 해(밤에는 달) 둘레 빛: 색·세기·또렷함 */
  glowColor: string;
  glow: number;
  glowTightness: number;
  /** 툰 재질 가장자리 빛 */
  rimColor: string;
  rimStrength: number;
}

export const TIME_PRESETS: Record<string, TimePreset> = {
  afternoon: {
    sunColor: '#fff4e0', sunIntensity: 2.4, sunDir: null,
    sky: '#bcd3ea', ground: '#b89870', hemiIntensity: 1.1,
    fog: '#cdd9e3', fogNear: 140, fogFar: 460,
    zenith: '#7ea6d4', glowColor: '#fff1d6', glow: 0.25, glowTightness: 6,
    rimColor: '#fff4e0', rimStrength: 0.15,
  },
  dusk: {
    sunColor: '#ffb070', sunIntensity: 2.0, sunDir: [-0.85, -0.28, -0.35],
    sky: '#8f86b2', ground: '#6e4c3a', hemiIntensity: 0.75,
    fog: '#d8a184', fogNear: 110, fogFar: 420,
    zenith: '#6a679e', glowColor: '#ffb070', glow: 0.9, glowTightness: 5,
    rimColor: '#ffb070', rimStrength: 0.55,
  },
  // 밤: '해'는 달빛. 장막 안은 마커의 등불이 밝힌다
  night: {
    sunColor: '#9db2dd', sunIntensity: 0.75, sunDir: [0.4, -0.6, 0.5],
    sky: '#1d2540', ground: '#231d1a', hemiIntensity: 0.5,
    fog: '#121829', fogNear: 50, fogFar: 260,
    zenith: '#070b19', glowColor: '#9db2dd', glow: 0.3, glowTightness: 40,
    rimColor: '#9db2dd', rimStrength: 0.12,
  },
};

/** 등불: 마커 사용자 속성 light = "lamp" 인 곳에 점광원. 그림자는 첫 등불 하나만 (D1-3·모바일 예산). */
export const LAMP = { color: '#ffae5a', intensity: 3.2, distance: 14, decay: 2, shadowMap: 512 };

export interface StageLights {
  sun: DirectionalLight;
  hemi: HemisphereLight;
  lamps: PointLight[];
  time: string;
  /** 쓰인 프리셋 (하늘·림을 맞출 때) */
  preset: TimePreset;
  /** 해(달) 빛이 나아가는 방향, 단위 벡터 */
  sunDir: Vector3;
  dispose(): void;
}

export function applyLighting(
  scene: Scene, manifest: StageManifest, time = manifest.sun.time, markers: readonly Marker[] = [],
): StageLights {
  const p = TIME_PRESETS[time] ?? TIME_PRESETS.afternoon;
  const resolved = TIME_PRESETS[time] ? time : 'afternoon';
  // 무대가 정한 시간대면 무대의 해 방향(구도에 맞춘 것), 다른 시간대를 볼 때만 프리셋 방향
  const own = resolved === manifest.sun.time;
  const dir = new Vector3(...(own || !p.sunDir ? manifest.sun.dir : p.sunDir)).normalize();
  const half = Math.max(manifest.terrain.size[0], manifest.terrain.size[1]) * 0.6;

  const sun = new DirectionalLight(p.sunColor, p.sunIntensity);
  sun.position.copy(dir).multiplyScalar(-half * 2);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
  cam.near = 1; cam.far = half * 5;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.6;

  const hemi = new HemisphereLight(p.sky, p.ground, p.hemiIntensity);
  scene.add(sun, sun.target, hemi);
  const lamps: PointLight[] = [];
  for (const m of markers) {
    if (m.props.light !== 'lamp') continue;
    const l = new PointLight(LAMP.color, LAMP.intensity, LAMP.distance, LAMP.decay);
    l.position.copy(m.position);
    l.name = `lamp:${m.name}`;
    if (lamps.length === 0) {
      l.castShadow = true;
      l.shadow.mapSize.set(LAMP.shadowMap, LAMP.shadowMap);
      l.shadow.bias = -0.001;
      l.shadow.normalBias = 0.04;
    }
    lamps.push(l);
    scene.add(l);
  }
  scene.background = new Color(p.fog);
  scene.fog = new Fog(p.fog, p.fogNear, p.fogFar);

  return {
    sun, hemi, lamps, time: resolved, preset: p, sunDir: dir,
    dispose() {
      sun.shadow.map?.dispose();
      sun.dispose();
      hemi.dispose();
      for (const l of lamps) {
        l.shadow.map?.dispose();
        l.dispose();
        scene.remove(l);
      }
      scene.remove(sun, sun.target, hemi);
      scene.fog = null;
      scene.background = null;
    },
  };
}
