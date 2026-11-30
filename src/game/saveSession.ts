import { noteError } from '../core/diagnostics';
import type { Hud } from '../ui/hud';
import type { Player } from '../entities/player';
import type { Interactions } from '../systems/interaction';
import type { StageManager } from '../world/stageManager';
import { SaveLifecycle, saveFailText, SAVE_CONFLICT_TEXT, type WriteOutcome } from './saveLifecycle';
import { isSlotLocked, writeSaveDetail, type SaveData, type WriteDetail } from '../systems/save';
import { ChapterLog, parseLog } from './chapterLog';
import { setReplayImmediate } from './timers';
import { afterCutsceneEnds } from '../systems/cutscene/cutscene';
import { buildFlags } from './storyFlags';
import { anyModalOpen } from './panelToggles';
import { sessionGet, sessionSet } from './safeStorage';
import { tr } from '../i18n/tr';
import type { GameState } from './gameState';
import { BOOKS } from '../data/books';

/** 저장에 (권, 장)의 진행 기록(chlog, 항목 1개 이상)이 있나 — 있으면 이어하기가 장 도입을 건너뛴다 (S8) */
export function hasChapterProgress(loaded: SaveData | null | undefined, book: number, chapter: number): boolean {
  const flags = loaded?.story.flags;
  if (!flags) return false;
  for (const k of Object.keys(flags)) {
    if (!k.startsWith('chlog:')) continue;
    const lg = parseLog(k.slice(6));
    if (lg && lg.book === book && lg.chapter === chapter && lg.entries.length > 0) return true;
  }
  return false;
}

/** 목표 문구에서 '지금 할 일' 한 줄: 아직 하지 않은 첫 항목(☐·▪), 없으면 마지막 줄 */
export function currentTask(goal: string | null | undefined): string {
  if (!goal) return '';
  const lines = goal.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  for (const l of lines) if (l.startsWith('☐') || l.startsWith('▪')) return l.slice(1).trim();
  return lines.length > 0 ? lines[lines.length - 1] : '';
}

/** 이어하기 카드 첫 줄 「이어서 — 장 제목」 (옮긴 글) */
export function resumeCardTitle(title: string): string {
  return `${tr('이어서')} — ${tr(title)}`;
}

/** 「이어서 — 장 제목 / 지금 할 일」 카드 문구 (두 줄을 \n 으로 — 기록·테스트용. 화면은 hud.showResumeCard 가 두 줄로 따로 그린다) */
export function resumeCardText(title: string, task: string): string {
  const head = resumeCardTitle(title);
  return task ? `${head}\n${tr(task)}` : head;
}

/** 이어하기 카드가 머무는 시간 (초) — 두 줄을 읽을 만큼 */
export const RESUME_CARD_SEC = 4.5;

/** 저장 데이터로 만든 스냅샷 (버전·시각은 save.ts 가 붙인다) */
export function buildSnapshot(
  state: GameState,
  chapterLog: ChapterLog,
  px: number,
  pz: number,
  stageId: string | undefined,
  codex: Iterable<string> = state.codex,
): Omit<SaveData, 'version' | 'savedAt'> {
  return {
    story: {
      book: state.book,
      chapter: state.chapter,
      hero: state.hero,
      flags: buildFlags({ loopsDone: state.loopsDone, picks: state.picks, doneChapters: state.doneChapters, chapterLog: { book: state.book, chapter: state.chapter, entries: chapterLog.entries }, codex, forceLoop: state.forceLoop }),
      done: [...state.doneChapters],
    },
    player: { x: px, z: pz },
    playSeconds: Math.floor(state.playSeconds),
    stageId,
  };
}

/** 쓰기 결과(save.ts 의 상세 결과)를 SaveLifecycle 이 아는 WriteOutcome 으로 */
export function toOutcome(d: WriteDetail): WriteOutcome {
  if (d.result === 'ok') return true;
  if (d.result === 'conflict') return 'conflict';
  return d.reason === 'quota' || d.reason === 'unavailable' ? d.reason : false;
}

type CodexHost = { codex: { entries: ReadonlyArray<{ id: string; unlocked: boolean }> } };

/** HUD 도감에서 해금된 항목을 state.codex 에 모은다 (저장 직전) */
export function collectCodex(hud: CodexHost, into: Set<string>): Set<string> {
  for (const e of hud.codex.entries) if (e.unlocked) into.add(e.id);
  return into;
}

/** 저장된 도감 해금을 HUD 도감에 되살린다 (축하·토스트 없이). 되살린 개수 */
export function restoreCodex(hud: CodexHost, ids: ReadonlySet<string>): number {
  let n = 0;
  for (const e of hud.codex.entries) if (!e.unlocked && ids.has(e.id)) { (e as { unlocked: boolean }).unlocked = true; n++; }
  return n;
}

/** 더 새 버전의 저장이 있는 칸을 열었을 때의 안내 */
export const SAVE_LOCKED_NEWER_TEXT = '이 저장 칸에는 더 새 버전에서 만든 저장이 있어, 덮어쓰지 않도록 이 판은 저장하지 않는다';

/** 체크포인트를 잡고 미룬 자동 저장을 다시 시도하는 주기 (ms) */
export const CHECKPOINT_MS = 2000;

export interface SaveSessionDeps {
  state: GameState;
  slot: number;
  hud: Hud;
  player: Player;
  stageManager: StageManager;
  chapterLog: ChapterLog;
  busyCutscene(): boolean;
  panelsOpen(): boolean;
}

/** 저장 수명주기 + 장 경계 저장 */
export type SaveSession = SaveLifecycle & {
  /**
   * 장을 끝내고 새 장을 불러온 직후(그 장의 들어가는 연출이 시작되기 전) 부른다: 새 장의 출발 상태(끝낸 장 표시 포함)를
   * 체크포인트로 잡고 곧바로 저장한다 — 들어가는 연출 중 탭을 닫아도 이전 장의 완료를 잃지 않게.
   */
  chapterBoundary(): void;
};

/** 저장 수명주기(자동 저장·탭 이탈 저장·다른 탭 충돌 안내)를 만들고 window/document 에 연결한다 */
export function createSaveSession(d: SaveSessionDeps): SaveSession {
  const { state, hud, player, stageManager, chapterLog } = d;
  const snapshot = (): Omit<SaveData, 'version' | 'savedAt'> => {
    const p = player.root.position;
    return buildSnapshot(state, chapterLog, p.x, p.z, stageManager.stage?.id, collectCodex(hud, state.codex));
  };
  // 메뉴·선택지·컷신이 닫혀 있던 마지막 순간의 스냅샷 (마지막 저장보다 새로울 때만 남아 있다)
  let checkpoint: Omit<SaveData, 'version' | 'savedAt'> | null = null;
  const write = (): WriteOutcome => {
    const out = toOutcome(writeSaveDetail(snapshot(), d.slot));
    if (out === true) checkpoint = null; // 저장소가 더 새롭다
    return out;
  };
  const exitWrite = (): WriteOutcome => {
    if (!checkpoint) return true; // 마지막 저장 뒤로 일관된 새 상태가 없음 — 쓸 것이 없다
    const out = toOutcome(writeSaveDetail(checkpoint, d.slot));
    if (out === true) checkpoint = null;
    return out;
  };
  const busy = (): boolean => d.busyCutscene() || d.panelsOpen() || anyModalOpen(hud);
  const lifecycle = new SaveLifecycle(
    () => ({
      disabled: false,
      leaving: false,
      started: true,
      locked: isSlotLocked(d.slot),
      cutscene: d.busyCutscene(),
      menu: d.panelsOpen() || anyModalOpen(hud), // 대사 기록 [L] 포함
    }),
    write,
    (reason) => hud.toast('save-fail', null, saveFailText(reason), 0, 6),
    () => hud.toast('save-conflict', null, tr(SAVE_CONFLICT_TEXT), 0, 12),
    exitWrite,
  );
  lifecycle.bind(window, document);
  if (isSlotLocked(d.slot)) hud.toast('save-locked', null, tr(SAVE_LOCKED_NEWER_TEXT), 0, 10);
  // 짧은 주기: 미룬 자동 저장을 곧바로 다시 시도하고, 아니면 일관된 순간의 체크포인트를 잡는다 (프레임 루프 밖 — 프레임마다 만들지 않는다)
  window.setInterval(() => {
    try {
      if (lifecycle.retrySave()) return;
      if (!busy() && !lifecycle.isReadOnly && !isSlotLocked(d.slot)) checkpoint = snapshot();
    } catch (e) { noteError('saveSession:checkpoint', e); }
  }, CHECKPOINT_MS);
  const chapterBoundary = (): void => {
    try {
      if (chapterLog.replaying || lifecycle.isReadOnly || isSlotLocked(d.slot)) return;
      checkpoint = snapshot();
      lifecycle.save(true); // 컷신이 막 시작됐어도 장 경계의 상태는 일관되다 (성공하면 체크포인트는 비워진다)
    } catch (e) { noteError('saveSession:chapterBoundary', e); }
  };
  return Object.assign(lifecycle, { chapterBoundary });
}

/**
 * 이어하기: 저장된 위치를 되살리고, 이 장의 행동 기록(chlog)을 즉시 재생해 진행을 복원한다.
 * 같은 권·장일 때만 위치를 되살린다. 끝에 사용자에게 알림 토스트를 띄운다.
 */
export function resumeFromSave(
  loaded: SaveData, state: GameState, player: Player, interactions: Interactions, chapterLog: ChapterLog, hud: Hud,
  cutscene?: { readonly running: boolean },
): void {
  // 도감 해금을 먼저 되살린다 (재생 중 다시 해금될 때 축하·토스트가 나지 않게)
  restoreCodex(hud, state.codex);
  let replayed = 0;
  if (loaded.story.flags) {
    for (const k of Object.keys(loaded.story.flags)) {
      if (!k.startsWith('chlog:')) continue;
      const lg = parseLog(k.slice(6));
      if (!lg || lg.book !== state.book || lg.chapter !== state.chapter) continue;
      chapterLog.startReplay(lg.entries);
      try {
        for (const e of lg.entries) {
          // 기록된 선택이 다 떨어져 진짜 선택지를 띄웠거나(재생이 일찍 끝남) 재생된 행동이 장을 끝냈으면 더 넣지 않는다
          if (!chapterLog.replaying) break;
          if (e.k !== 'a') continue;
          const it = interactions.get(e.id);
          if (it) { it.act(); replayed++; }
        }
      } catch (err) {
        console.error('장 진행 복원 중 오류', err);
      } finally {
        setReplayImmediate(false);
        chapterLog.endReplay(lg.entries); // 끝나면 장 흐름이 저장 당시의 무대로 되돌린다 (onReplayEnd). 이미 끝났으면 아무것도 안 함
      }
    }
  }
  // 위치는 재생(무대 전환 포함)이 끝난 뒤에 되살린다 — 재생 중 무대 전환이 플레이어를 출발점으로 옮기므로
  let restoredPos = false;
  if (
    loaded.story.book === state.book &&
    loaded.story.chapter === state.chapter &&
    loaded.player &&
    Number.isFinite(loaded.player.x) &&
    Number.isFinite(loaded.player.z)
  ) {
    player.root.position.x = loaded.player.x;
    player.root.position.z = loaded.player.z;
    restoredPos = true;
    // 장에 들어올 때 시작한 연출(무대 연출의 걷기 등)이 아직 돌고 있으면 그것이 플레이어를 옮긴다 —
    // 진행을 되살린 이어하기라면 연출이 끝난 뒤 저장 위치를 다시 놓는다 (그 사이 장이 바뀌었으면 하지 않는다)
    if (replayed > 0 && cutscene?.running) {
      const bk = state.book, ch = state.chapter, x = loaded.player.x, z = loaded.player.z;
      afterCutsceneEnds(() => {
        if (state.book !== bk || state.chapter !== ch) return;
        player.root.position.x = x;
        player.root.position.z = z;
      });
    }
  }
  const pos = `(${state.book}-${state.chapter + 1})`;
  // 장 중간 이어하기(S8): 도입은 건너뛰었으니 짧은 카드로 어느 장의 무엇을 하던 중인지 알린다 (목표 핀은 프레임 루프가 곧바로 잡는다)
  if (hasChapterProgress(loaded, state.book, state.chapter)) {
    const title = BOOKS[state.book]?.chapters[state.chapter]?.title ?? '';
    // 대사 패널(아래 띠)이 아니라 화면 위쪽 가운데의 두 줄 카드 — kit 위젯 자리를 덮지 않으므로 되살린 kit 은 그대로 둔다
    const task = currentTask(hud.goal);
    hud.showResumeCard(resumeCardTitle(title), task ? tr(task) : '', RESUME_CARD_SEC);
    return;
  }
  if (replayed > 0) hud.toast('load', null, `${tr('이어서 시작한다')} ${pos} · ${tr('이 장의 진행을 되살렸다')}`, 0, 6);
  else if (restoredPos) hud.toast('load', null, `${tr('이어서 시작한다')} ${pos} · ${tr('이 장의 행동은 처음부터 다시 한다')}`, 0, 6);
  else hud.toast('load', null, tr('챕터 처음부터 이어서 시작합니다'));
}

const HELP_SEEN_KEY = 'abraham.help.seen.v1';

export function hasSeenHelp(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(HELP_SEEN_KEY) === '1') return true;
  } catch (e) { noteError('game:helpSeenRead', e); }
  return sessionGet(HELP_SEEN_KEY) === '1';
}

export function markHelpSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HELP_SEEN_KEY, '1');
  } catch (e) { noteError('game:helpSeenWrite', e); }
  sessionSet(HELP_SEEN_KEY, '1');
}
