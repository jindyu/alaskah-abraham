/**
 * (권, 장) → 직접 쓴 컷신 장면 라우팅 표 (순수, three.js/DOM 없음).
 *
 * 장에 직접 쓴 장면이 있으면 들어올 때 그것을 재생하고(챕터 대본 대사는 건너뜀), 없으면 staging.json 의 짧은 연출 뒤에
 * 챕터 대본(JSON)의 대사를 재생한다 (chapterScript.ts). 상호작용 루프(액션)는 권·장·무대 단위로 따로 정해진다
 * (systems/actions/book*Actions.ts). 1권은 13장 모두 staging.json 연출로 들어오고, 새 판의 1권 첫 장만 인트로 장면을 대신 재생한다 (chapterFlow.ts).
 * 1권의 절정 장면(첫 부르심·니므롯의 재판·풀무불·우르 탈출)은 플레이어 행동의 결과라 1권 장 논리(book1Actions → actions/book1/*)가 결과 장면(createBook1ResultSteps)으로 재생한다.
 *
 * 표에는 "그 장의 도입" 장면만 둔다. 플레이어 행동의 결과로 재생되는 장면(아케다 결박·에브론 계량·리브가의 우물·
 * 아브라함의 안식)은 액션이 한 번만 재생하므로 여기 두지 않는다 — 들어올 때 미리 보여 주면 결말을 먼저 알리고 두 번 재생된다.
 * 장면이 그 장의 사건과 맞아야 한다: 4권 2장(소돔의 법)·5권 5장(사탄의 참소)은 다음 장의 장면이 아니라 자기 대본을 재생한다.
 */
export type SceneKey =
  | 'book2_shechem' | 'book2_egypt' | 'book2_hobah'
  | 'book3_stars'
  | 'book4_visitors' | 'book4_sodom'
  | 'book5_isaac_birth' | 'book5_moriah_road'
  | 'book6_sarah';

const SCENES: Readonly<Record<number, Readonly<Record<number, SceneKey>>>> = {
  2: { 0: 'book2_shechem', 1: 'book2_egypt', 6: 'book2_hobah' },
  3: { 0: 'book3_stars' },
  4: { 0: 'book4_visitors', 2: 'book4_sodom' },
  5: { 0: 'book5_isaac_birth', 5: 'book5_moriah_road' },
  6: { 0: 'book6_sarah' },
};

/** 이 장에서 재생할 직접 쓴 장면 키 (없으면 null → 챕터 대본 대사로 대체) */
export function sceneKeyFor(book: number, chapter: number): SceneKey | null {
  return SCENES[book]?.[chapter] ?? null;
}

/** 표에 등록된 모든 (권, 장, 키) — 테스트와 점검용 */
export function allScenePlans(): Array<{ book: number; chapter: number; key: SceneKey }> {
  const out: Array<{ book: number; chapter: number; key: SceneKey }> = [];
  for (const [b, chapters] of Object.entries(SCENES)) {
    for (const [c, key] of Object.entries(chapters)) out.push({ book: Number(b), chapter: Number(c), key });
  }
  return out;
}
