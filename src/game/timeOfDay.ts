/**
 * 책·무대별 시간대(하늘색·태양 색/세기/방향·반구광) 프리셋 (순수, three.js 없음).
 * 같은 무대(예: 마므레)도 3권은 별빛 밤, 4권은 한낮처럼 첫인상이 달라지고 그림자 방향도 바뀐다.
 * null 이면 지역 기본 대기(createGame.applyAtmosphere)를 그대로 쓴다.
 */
export interface TimeOfDay {
  /** 하늘(배경) 색. 없으면 지역 기본 */
  sky?: number;
  sunColor: number;
  sunIntensity: number;
  hemiColor: number;
  hemiGround: number;
  hemiIntensity: number;
  /** 태양 위치 (그림자 방향) */
  sunPos: readonly [number, number, number];
}

// 달빛 밤: 하늘은 깊은 남색이되 완전한 검정은 피하고, 달빛(차가운 키라이트)+보라빛 반구광으로 지면·윤곽이 읽히게
const NIGHT: TimeOfDay = { sky: 0x101e52, sunColor: 0xa8c0ff, sunIntensity: 2.1, hemiColor: 0x6a7cd8, hemiGround: 0x34407c, hemiIntensity: 1.5, sunPos: [-10, 14, -6] };
const NOON: TimeOfDay = { sunColor: 0xfffbe8, sunIntensity: 2.8, hemiColor: 0xfff8f0, hemiGround: 0x9a7448, hemiIntensity: 1.3, sunPos: [1, 20, 2] };
const GOLDEN: TimeOfDay = { sunColor: 0xffd890, sunIntensity: 2.5, hemiColor: 0xffe8c8, hemiGround: 0x9c7a50, hemiIntensity: 1.6, sunPos: [12, 9, -8] };
const DAWN: TimeOfDay = { sky: 0xe8a888, sunColor: 0xffc8a0, sunIntensity: 2.4, hemiColor: 0xf6d6c8, hemiGround: 0xa08068, hemiIntensity: 1.9, sunPos: [-14, 7, 8] };
const DUSK: TimeOfDay = { sky: 0x7a4c6e, sunColor: 0xff9a60, sunIntensity: 2.2, hemiColor: 0xe0a8a8, hemiGround: 0x7a5658, hemiIntensity: 1.55, sunPos: [-12, 5, 6] };
const AFTERNOON: TimeOfDay = { sunColor: 0xffe0a8, sunIntensity: 2.5, hemiColor: 0xe8e0d0, hemiGround: 0x8a7050, hemiIntensity: 1.4, sunPos: [12, 10, 6] };

/** 이 책·무대의 시간대 프리셋 (없으면 null) */
export function timeOfDayFor(book: number, stageId: string): TimeOfDay | null {
  switch (book) {
    case 3: return NIGHT;                              // 별과 언약: 별빛 밤
    case 4:
      if (stageId === 'sodom') return null;            // 소돔: 유황불 하늘은 지역 기본
      return NOON;                                     // 마므레 한낮 (세 나그네)
    case 5: return stageId === 'moriah' ? DAWN : AFTERNOON; // 모리아 새벽 / 브엘세바 오후
    case 6: return stageId === 'nahor_well' ? DUSK : GOLDEN; // 나홀 해질녘 / 헤브론 황금빛
    default: return null;
  }
}

/** 환경 입자(분위기용으로 플레이어 주변에 가볍게 뿌림). 없으면 null */
export type AmbientKind = 'glory_sparkles' | 'embers' | 'trail_dust';

export function ambientFor(book: number, stageId: string): AmbientKind | null {
  if (stageId === 'sodom') return 'embers';                  // 유황불 속 불씨
  if (book === 3) return 'glory_sparkles';                   // 별빛 밤의 반딧불
  if (book === 6 && stageId === 'nahor_well') return 'glory_sparkles'; // 해질녘 빛 알갱이
  if (stageId === 'beersheba' || stageId === 'hebron_machpelah' || stageId === 'siddim_hobah') return 'trail_dust'; // 마른 땅의 먼지
  return null;
}

// ── 1권: 장 명세의 stageVariant → 시간대 (docs/BOOK1_PLAN.md §3) ──

/** 장의 시간대. 'day' = 지역 기본(한낮) */
export type ChapterTime = 'day' | 'night' | 'morning' | 'dawn' | 'dusk';

/** 안개 (없으면 맑게) */
export interface TimeFog { color: number; density: number }

export interface ChapterTimeOfDay extends TimeOfDay {
  sky: number;
  fog: TimeFog | null;
}

/**
 * 1권 밤: 달빛 남색 하늘, 차가운 달빛 키라이트, 보랏빛 반구광 + 옅은 남색 안개.
 * 칠흑이 아니라 지면·인물 윤곽이 읽히는 밝기 (반구광 1.4 — 무대 횃불·화로가 따뜻한 대비를 만든다)
 */
const B1_NIGHT: ChapterTimeOfDay = {
  sky: 0x141f4a, sunColor: 0x9fb4f0, sunIntensity: 1.7, hemiColor: 0x6a78c8, hemiGround: 0x2e3462, hemiIntensity: 1.4,
  sunPos: [-10, 14, -6], fog: { color: 0x1a2450, density: 0.005 },
};
/** 1권 아침 (5장 새벽 디졸브 뒤): 낮게 깔린 따뜻한 햇빛, 맑은 살구빛 하늘 */
const B1_MORNING: ChapterTimeOfDay = {
  sky: 0xf2c79a, sunColor: 0xffd8a8, sunIntensity: 2.4, hemiColor: 0xfde6cc, hemiGround: 0x9a7a58, hemiIntensity: 1.5,
  sunPos: [-14, 8, 8], fog: null,
};
/** 1권 새벽 (해 뜨기 직전): 장밋빛 하늘, 약한 빛 */
const B1_DAWN: ChapterTimeOfDay = {
  sky: 0xc88a8c, sunColor: 0xffb89a, sunIntensity: 1.8, hemiColor: 0xd8b4c4, hemiGround: 0x5a4a5c, hemiIntensity: 1.4,
  sunPos: [-14, 6, 8], fog: { color: 0x9a7890, density: 0.004 },
};
/** 1권 저녁 (12장 야곱의 장막): 보랏빛 해 질 녘, 낮고 붉은 해 — 화로 불빛이 두드러질 만큼 어둑하게 */
const B1_DUSK: ChapterTimeOfDay = {
  sky: 0x5e3a5a, sunColor: 0xff8a50, sunIntensity: 1.5, hemiColor: 0xa88aa8, hemiGround: 0x3e2e3c, hemiIntensity: 1.2,
  sunPos: [-12, 5, 6], fog: { color: 0x4a3050, density: 0.004 },
};

/** 시간대 프리셋 ('day' 는 null = 지역 기본) */
export function chapterTimePreset(time: ChapterTime | null | undefined): ChapterTimeOfDay | null {
  switch (time) {
    case 'night': return B1_NIGHT;
    case 'morning': return B1_MORNING;
    case 'dawn': return B1_DAWN;
    case 'dusk': return B1_DUSK;
    default: return null;
  }
}

function timeWord(word: string): ChapterTime | null {
  if (word.includes('night') || word.includes('midnight')) return 'night';
  if (word.includes('dusk') || word.includes('evening') || word.includes('sunset')) return 'dusk';
  if (word.includes('dawn')) return 'dawn';
  if (word.includes('morning') || word.includes('sunrise')) return 'morning';
  if (word.includes('day') || word.includes('noon')) return 'day';
  return null;
}

/** stageVariant(예: night_roof · night_to_morning · night_streets_east_gate · evening) → 장이 시작하는 시간대 */
export function variantStartTime(variant: string | null | undefined): ChapterTime | null {
  if (!variant) return null;
  const v = variant.toLowerCase();
  const i = v.indexOf('_to_');
  return timeWord(i >= 0 ? v.slice(0, i) : v);
}

/** stageVariant 가 'A_to_B' 꼴이면 장 안에서 넘어갈 시간대 B (예: night_to_morning → morning), 아니면 null */
export function variantEndTime(variant: string | null | undefined): ChapterTime | null {
  if (!variant) return null;
  const v = variant.toLowerCase();
  const i = v.indexOf('_to_');
  return i >= 0 ? timeWord(v.slice(i + 4)) : null;
}

/**
 * 명세에 stageVariant 가 없을 때의 1권 장별 시간대 (plan §1.3·§3).
 * 0·1·10장 장막과 11장 들판은 무대 자체가 밤/해 질 녘 조명(atmosphere.ts)이라 여기 두지 않는다.
 */
const BOOK1_DEFAULT_TIME: Readonly<Record<number, ChapterTime>> = {
  4: 'night',  // 첫 부르심: 공방 밤 옥상
  5: 'night',  // 도끼: 밤 → (결과 장면 디졸브) 아침
  8: 'night',  // 밤중의 탈출: 우르 밤거리·동문
  12: 'dusk',  // 그날 저녁 · 야곱의 장막
};

/** 1권 장의 시작 시간대: 명세의 stageVariant 우선, 없으면 장별 기본. null 이면 무대 기본 조명 */
export function book1ChapterTime(chapter: number, stageVariant?: string | null): ChapterTime | null {
  return variantStartTime(stageVariant) ?? BOOK1_DEFAULT_TIME[chapter] ?? null;
}
