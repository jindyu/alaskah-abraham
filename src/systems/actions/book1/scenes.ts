import type { Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../../scenes/book1/book1Scenes';
import type { GetPick } from '../pickTypes';
import { getChapterSpec } from '../../../data/chapterSpec/schema';
import { beatSteps } from '../../scenes/frame';
import { noteError } from '../../../core/diagnostics';
import * as visuals from '../../scenes/book1/visuals';
import { createBook1ResultEndSteps, createBook1ResultSteps, createTerahDeathSteps, createTheCallSteps } from '../../scenes/book1';

/**
 * 1권 장 논리(WP5)가 결과 장면·무대 소품(WP6)을 부르는 입구. WP6 계약:
 * createBook1ResultSteps(chapter, c, getPick) · spawnFigurine · clearFigurines · setBabelTower · markIdol · setWallShadow · fireFlare.
 * 소품 함수는 무대 세부가 없으면(테스트 대역) 조용히 넘어가야 하므로 여기서 한 번 더 감싼다 (오류는 진단 기록).
 */

export type FigurineKind = visuals.FigurineKind;

function safe(where: string, fn: () => void): void {
  try { fn(); } catch (e) { noteError(`book1:${where}`, e); }
}

export const CARVED_IDOL_INDEX = visuals.CARVED_IDOL_INDEX;

export function figurine(c: SceneContext, kind: FigurineKind, slot: number | { x: number; z: number }): void { safe('figurine', () => visuals.spawnFigurine(c, kind, slot)); }
export function clearFigs(c: SceneContext): void { safe('clearFigurines', () => visuals.clearFigurines(c)); }
export function tower(c: SceneContext, level: number, collapsed = false): void { safe('tower', () => visuals.setBabelTower(c, level, collapsed)); }
export function idolMark(c: SceneContext, index: number, depth: 'deep' | 'shallow' | null): void { safe('markIdol', () => visuals.markIdol(c, index, depth)); }
export function wallShadow(c: SceneContext, on: boolean): void { safe('wallShadow', () => visuals.setWallShadow(c, on)); }
export function flare(c: SceneContext, k: number): void { safe('flare', () => visuals.fireFlare(c, k)); }
export function keepsake(c: SceneContext, tag: string | undefined, x: number, z: number): void { safe('keepsake', () => { visuals.placeKeepsake(c, tag, x, z); }); }
export function eyeDepth(tag: string | undefined): 'deep' | 'shallow' | null { return visuals.eyeDepthOf(tag); }

/** 그 장의 결과 장면 단계 (WP6). 만들지 못하면(오류) 명세의 결과 대사만 자막으로 */
export function resultSteps(chapter: number, c: SceneContext, getPick: GetPick | undefined): Step[] {
  const pick: GetPick = getPick ?? (() => undefined);
  try {
    const steps = createBook1ResultSteps(chapter, c, pick);
    if (steps.length > 0) return steps;
  } catch (e) { noteError('book1:resultSteps', e); }
  return beatSteps(getChapterSpec(chapter)?.result.lines);
}

/** 결과 뒤 놀이(11장 추격)가 끝난 다음의 맺음 대사 단계 */
export function resultEndSteps(chapter: number, c: SceneContext): Step[] {
  try { return createBook1ResultEndSteps(chapter, c); } catch (e) { noteError('book1:resultEndSteps', e); }
  return beatSteps(getChapterSpec(chapter)?.result.endLines);
}

/**
 * 9장 데라의 죽음 장면 (WP6 의 createTerahDeathSteps — 실패하면 null: 부른 쪽이 명세 대사로 대신한다).
 */
export function terahDeathSteps(c: SceneContext, getPick: GetPick | undefined): Step[] | null {
  try {
    const steps = createTerahDeathSteps(c, getPick ?? (() => undefined));
    return Array.isArray(steps) && steps.length > 0 ? steps : null;
  } catch (e) { noteError('book1:terahDeathSteps', e); return null; }
}

/** 9장 부르심 장면 (조용한 한 박자와 붙든 화면 — 실패하면 null: 부른 쪽이 명세 대사로 대신한다) */
export function theCallSteps(c: SceneContext): Step[] | null {
  try {
    const steps = createTheCallSteps(c);
    return Array.isArray(steps) && steps.length > 0 ? steps : null;
  } catch (e) { noteError('book1:theCallSteps', e); return null; }
}
