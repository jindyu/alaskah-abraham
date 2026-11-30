import { afterCutsceneEnds, type Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../book1/book1Scenes';
import type { FrameLayer } from '../../../data/chapterSpec/schema';
import { layerBadge } from './frameNarrative';

/**
 * 시간층 전환 연출 (docs/BOOK1_PLAN.md §1.2 전환 항목).
 * - 현재 → 기억/전설: 화로에서 불꽃이 피어올라 화면을 채우는 ~0.8초 따뜻한 디졸브 + 회상 제목 카드.
 * - 기억/전설 → 현재: 채도가 빠지며 연기가 감기고, 화로가 탁 튀는 소리와 함께 장막으로 컷.
 * 단계는 만들 때만 할당한다 — 프레임마다 도는 animate 콜백은 숫자·고정 버퍼만 만진다.
 */

/** 현재 → 과거 디졸브 길이 (초) */
export const DISSOLVE_SEC = 0.8;
/** 회상 제목 카드가 머무는 시간 (초) */
export const TITLE_CARD_SEC = 1.6;
/** 과거 → 현재: 채도가 빠지며 연기가 감기는 시간 (초) */
export const RETURN_SEC = 0.6;

const EMBER_SFX = 'fire_burst';
const CRACK_SFX = 'kindling_fire';
const WARM = { r: 1, g: 0.55, b: 0.2, a: 0.55 };
const DARK = { r: 0.08, g: 0.05, b: 0.03, a: 0.85 };

/** 불꽃·연기가 피어오르는 자리 (장막이면 화로, 아니면 주인공 곁) — 결과는 out 에 (할당 없음) */
function sourcePoint(c: SceneContext, out: Float64Array): void {
  const hearth = c.stageManager?.stage?.tentDetails?.anchors.hearth;
  if (hearth) { out[0] = hearth.x; out[1] = hearth.z; return; }
  const p = c.player.root.position;
  out[0] = p.x; out[1] = p.z;
}

/**
 * from → to 전환 단계. 같은 층이거나 from 이 없으면(판을 처음 연 때) 빈 배열.
 * title: 회상 제목 카드 문구 (기본: 도착하는 층의 배지 문구). '' 이면 카드 없이 디졸브만 —
 * 바로 뒤에 장 제목 카드가 오는 장 도입에서는 층 이름을 배지(왼쪽 위, 잠깐)에만 두어 같은 정보가 세 번 겹치지 않게 한다.
 */
export function createFrameTransition(c: SceneContext, from: FrameLayer | null, to: FrameLayer, opts: { title?: string; entry?: boolean } = {}): Step[] {
  if (!from || from === to) return [];
  // 장 들머리: 색은 장 흐름이 이미 도착 층으로 바로 입혔다 (첫 프레임부터 그 층의 색 — docs/BOOK1_SHOTS.md §0).
  // 앞 층의 색으로 되돌리지 않고 불꽃·연기·빛만으로 넘어감을 보인다
  if (opts.entry) return entrySteps(c, to, opts.title ?? '');
  // [x, z] 와 [디졸브 반환점 지났나] — 클로저 let 대신 고정 버퍼
  const at = new Float64Array(2);
  const flags = new Uint8Array(1);

  /** 건너뛰기·중단으로 전환 단계가 끝까지 돌지 않아도 도착 층의 색 보정은 입힌다 (flags[0]=1 이면 이미 입힘) */
  const land = (): void => {
    afterCutsceneEnds(() => { if (!flags[0]) { flags[0] = 1; c.renderer.setGradePreset(to, 0); } });
  };

  if (to === 'present') {
    return [
      { do: () => {
        flags[0] = 0;
        land();
        sourcePoint(c, at);
        c.renderer.setGradePreset(from, 0);
        c.renderer.setGradePreset('legend', RETURN_SEC * 0.8); // 채도가 빠진다
        c.particles?.emit('altar_smoke', at[0], 0.6, at[1], 28);
      } },
      { animate: RETURN_SEC, frame: (p: number) => {
        if (c.particles && p < 1) c.particles.emit('altar_smoke', at[0] + (p - 0.5) * 2, 0.4 + p * 1.6, at[1], 1);
      } },
      { do: () => {
        c.audio.playSfx(CRACK_SFX);
        c.hud.flash(DARK, 0.22);
        flags[0] = 1;
        c.renderer.setGradePreset('present', 0); // 컷
      } },
      { wait: 0.25 },
    ];
  }

  const title = opts.title ?? layerBadge(to).ko;
  return [
    { do: () => {
      sourcePoint(c, at);
      flags[0] = 0;
      land();
      c.renderer.setGradePreset(from, 0);
      c.audio.playSfx(EMBER_SFX);
      c.particles?.emit('embers', at[0], 0.5, at[1], 36);
    } },
    { animate: DISSOLVE_SEC, frame: (p: number) => {
      // 불꽃이 피어올라 화면을 채운다 (프레임당 두 알)
      if (c.particles && p < 1) c.particles.emit('embers', at[0] + (p - 0.5) * 1.5, 0.3 + p * 2.5, at[1], 2);
      if (!flags[0] && p >= 0.35) {
        flags[0] = 1;
        c.hud.flash(WARM, DISSOLVE_SEC);
        c.renderer.setGradePreset(to, DISSOLVE_SEC * 0.6);
      }
    } },
    ...(title ? [
      { do: () => { c.hud.cinematicTitle = title; } },
      { wait: TITLE_CARD_SEC },
      { do: () => { c.hud.cinematicTitle = null; } },
    ] as Step[] : []),
  ];
}

/** 장 들머리의 층 넘김 표지 (색은 이미 도착 층) — 과거로는 불꽃과 따뜻한 빛, 현재로는 연기와 화로 탁 소리 */
function entrySteps(c: SceneContext, to: FrameLayer, title: string): Step[] {
  const at = new Float64Array(2);
  const toPresent = to === 'present';
  const steps: Step[] = [
    { do: () => {
      sourcePoint(c, at);
      c.renderer.setGradePreset(to, 0);
      if (toPresent) {
        c.audio.playSfx(CRACK_SFX);
        c.hud.flash(DARK, 0.3);
        c.particles?.emit('altar_smoke', at[0], 0.6, at[1], 24);
      } else {
        c.audio.playSfx(EMBER_SFX);
        c.hud.flash(WARM, DISSOLVE_SEC);
        c.particles?.emit('embers', at[0], 0.5, at[1], 36);
      }
    } },
    { wait: toPresent ? RETURN_SEC * 0.5 : DISSOLVE_SEC * 0.5 },
  ];
  if (title) steps.push({ do: () => { c.hud.cinematicTitle = title; } }, { wait: TITLE_CARD_SEC }, { do: () => { c.hud.cinematicTitle = null; } });
  return steps;
}
