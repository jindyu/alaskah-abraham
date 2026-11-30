import type * as THREE from 'three';

/**
 * 샷 표식 (docs/BOOK1_PLAN.md §10) — 컷신·장 논리가 "지금 이 화면이 샷 리스트의 컷 X 다"라고 알린다.
 * QA(tools/qa/qa-book1-shots.mjs)는 이 표식이 바뀔 때 찍고, 함께 넘긴 대상(subjects)의 화면 위치를
 * window.__abraham.shotInfo() 로 재서 합격 조건(가운데 60%, 높이 비율, 겹침)을 숫자로 검사한다.
 *
 * 게임 동작에는 아무 영향이 없다 (값 두 개를 바꿀 뿐 — 할당 없음, 컷신 단계 { do: () => shotMark(...) } 로 쓴다).
 */
export interface ShotMarkState {
  /** 샷 리스트의 컷 id (예: ch12_result_tent). 표식이 없으면 빈 문자열 */
  id: string;
  /** 표식이 바뀐 횟수 (QA 가 같은 id 의 재표식을 알아채게) */
  seq: number;
  /** 이 컷의 주된 대상 (인물·소품의 Object3D). 화면 위치 측정용 */
  subjects: readonly THREE.Object3D[];
  /** 대상 이름 (subjects 와 같은 순서, 보고용) */
  names: readonly string[];
}

const EMPTY: readonly THREE.Object3D[] = [];
const EMPTY_NAMES: readonly string[] = [];

export const shotState: ShotMarkState = { id: '', seq: 0, subjects: EMPTY, names: EMPTY_NAMES };

/** 컷 표식을 건다. subjects 는 장면이 이미 들고 있는 객체 배열을 넘길 것 (프레임마다 부르지 말 것 — 컷이 바뀔 때 한 번) */
export function shotMark(id: string, subjects: readonly THREE.Object3D[] = EMPTY, names: readonly string[] = EMPTY_NAMES): void {
  shotState.id = id;
  shotState.seq++;
  shotState.subjects = subjects;
  shotState.names = names;
}

/** 컷이 끝났음을 알린다 (장면 정리 때) */
export function clearShotMark(): void {
  shotState.id = '';
  shotState.seq++;
  shotState.subjects = EMPTY;
  shotState.names = EMPTY_NAMES;
}
