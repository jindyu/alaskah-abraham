/**
 * 손맛 장치(kit)와 HUD 미니게임 위젯이 함께 쓰는 상태 타입 (docs/BOOK1_PLAN.md §4 S7).
 *
 * - 로직(src/systems/actions/kit/*)은 매 프레임 이 객체의 숫자 필드만 고친다 (새 객체·배열을 만들지 않는다).
 * - HUD(src/ui/hudMinigame.ts)는 hud.minigame 이 null 이 아니면 kind 에 맞는 위젯을 그린다.
 * - 이어하기 재생(chapterLog)은 입력 시각이 아니라 결과(KitOutcome)만 기록·재생한다.
 */

export type MinigameKind =
  | 'timing'   // 왕복하는 표식을 금빛 구간에서 멈추기 (끌질 등)
  | 'charge'   // 길게 눌렀다 놓아 게이지를 구간에 맞추기 (도끼)
  | 'hold'     // 길게 누르기로 채우기 (기도, 화로, 바라보기)
  | 'sequence' // 정해진 순서로 연속 입력 (네 동사, 말뚝)
  | 'slots'    // 여러 물건 중 칸 수만큼 고르기 (봇짐)
  | 'cards'    // 라운드마다 카드 하나 고르기 (원소 논증)
  | 'stealth'  // 시야·숨참 게이지 (순찰 피하기, 덤불 숨기)
  | 'rhythm'   // 짧게·길게 누르는 박자 (불씨 살리기: 짧게 3번, 길게 1번)
  | 'keep';    // 누르고 떼며 게이지를 금빛 구간 안에 지키기 (불 지피기·떨리는 손 버티기)

/** 걸으면서 하는 kit 의 종류 (위젯이 게이지 모양·조작 안내를 고른다). 걷기 kit 가 아니면 null */
export type WalkVariant = 'pace' | 'heat' | 'breath';

export type KitOutcome = 'success' | 'miss' | 'skip';

/** 위젯이 그리는 데 필요한 공용 상태. 필요 없는 필드는 kind 별로 무시한다 */
export interface MinigameState {
  kind: MinigameKind;
  /** 위젯 위에 쓰는 짧은 지시 (한국어 원문 — HUD 가 tr() 로 옮김) */
  label: string;
  /** 0~1: 채움·게이지·진행 */
  progress: number;
  /** 0~1: 왕복 표식 위치 (timing/charge) */
  marker: number;
  /** 성공 구간 [zoneStart, zoneEnd] (0~1) */
  zoneStart: number;
  zoneEnd: number;
  /** 몇 번째 시도/라운드인지와 전체 수 (예: 2/3) */
  step: number;
  steps: number;
  /** slots/cards/sequence 의 항목 (한국어 원문). 배열은 시작할 때 한 번 만들고 재사용 */
  items: string[];
  /** 고른 항목 표시 (slots: 여러 개, cards/sequence: 현재 위치) */
  selected: boolean[];
  cursor: number;
  /** 직전 입력의 판정 (위젯이 잠깐 번쩍임) — 없으면 null */
  flash: KitOutcome | null;
  /** flash 가 남은 시간(초) */
  flashT: number;
  /** 걷기 kit 의 종류 (pace 행렬·heat 열기·breath 숨) — 아니면 null */
  walk: WalkVariant | null;
  /** 박자 표시 (1 = 막 북이 울림, 0 으로 잦아듦) — 행렬 북·말뚝 망치 */
  pulse: number;
  /** rhythm: 항목마다 길게(true)/짧게(false) — 위젯이 · 과 ━ 로 그린다 */
  longs: boolean[];
  /** cards: 이 라운드의 물음을 하는 사람 (label 이 물음일 때 「화자: 물음」으로 그린다). 없으면 '' */
  asker: string;
  /** 잘못 누른 입력에 대한 짧은 알림 (한국어 원문 — 안내 줄 자리에 잠깐 빨갛게). 없으면 '' */
  notice: string;
  /** notice 가 남은 시간(초) */
  noticeT: number;
  /** keep: 톡톡 누르기(풀무질·줄 당기기)인가 — 위젯 안내가 「톡톡」으로 바뀐다 */
  tap: boolean;
}

/** 빈 상태 하나를 만든다 (장 시작 때 한 번) */
export function createMinigameState(kind: MinigameKind, label: string, items: string[] = []): MinigameState {
  return {
    kind, label, progress: 0, marker: 0, zoneStart: 0.4, zoneEnd: 0.6,
    step: 0, steps: 1, items, selected: items.map(() => false), cursor: 0, flash: null, flashT: 0,
    walk: null, pulse: 0, longs: [], asker: '', notice: '', noticeT: 0, tap: false,
  };
}

// ── 손맛 kit 공용 입력·결과 (WP4) ──────────────────────────────────────────────

/**
 * 한 프레임 분량의 입력. 호출하는 쪽이 객체 하나(createKitInput)를 만들어 두고 프레임마다 필드만 고친다.
 * press/release/confirm/skip/pick/move 는 그 프레임에 일어난 일(에지), held 는 지금 눌려 있는지.
 */
export interface KitInput {
  press: boolean;
  held: boolean;
  release: boolean;
  confirm: boolean;
  skip: boolean;
  /** 이번 프레임에 고른 항목 번호 (-1 = 없음). 숫자 키·화면 탭(hud minigameHit) 결과 */
  pick: number;
  /** 커서 이동 (-1, 0, +1) */
  move: number;
  /** 순찰 은신용: 플레이어 위치와 숨은 상태(덤불) */
  px: number;
  pz: number;
  hidden: boolean;
}

export function createKitInput(): KitInput {
  return { press: false, held: false, release: false, confirm: false, skip: false, pick: -1, move: 0, px: 0, pz: 0, hidden: false };
}

/** 에지·선택 필드를 비운다 (held·위치는 유지) */
export function clearKitEdges(i: KitInput): void {
  i.press = false; i.release = false; i.confirm = false; i.skip = false; i.pick = -1; i.move = 0;
}

/** 끝났을 때 onComplete 에 넘기는 결과. kit 안의 한 객체를 재사용한다 (읽기만 할 것) */
export interface KitResult {
  /** 건너뛰기가 아니라 스스로 해냈나 (skip 도 장을 막지 않으므로 done 은 true) */
  success: boolean;
  skipped: boolean;
  misses: number;
  /** 기록용 결과열 — 이어하기 재생은 이것만 있으면 된다 (입력 시각은 저장하지 않음) */
  outcomes: readonly KitOutcome[];
  outcomeCount: number;
}

/**
 * onFeedback: 판정이 난 같은 update() 안에서 동기로 불린다 → 호출한 쪽이 같은 프레임에 효과음·입자를 낸다 (입력 뒤 ≤150ms 보장).
 * index: 판정이 난 항목/라운드/시도 번호.
 */
export type KitFeedback = (outcome: KitOutcome, index: number, state: MinigameState) => void;
export type KitComplete = (result: KitResult) => void;

/** 모든 kit 가 공유하는 겉모양 */
export interface Kit {
  readonly state: MinigameState;
  readonly done: boolean;
  readonly running: boolean;
  onFeedback: KitFeedback | null;
  onComplete: KitComplete | null;
  start(): void;
  update(dt: number, input: KitInput): void;
  /**
   * 저장된 결과열로 상태를 되돌린다. 끝까지 가면 onComplete 도 불린다.
   * cont=false(기본): 처음부터 다시 시작해 피드백 없이 적용.
   * cont=true: 이어하기 — 지금 진행 위에 이어서 적용하고 onFeedback 도 부른다 (장 논리의 단 수·부순 우상 수 등이 따라오게).
   */
  replay(outcomes: readonly KitOutcome[], cont?: boolean): void;
}
