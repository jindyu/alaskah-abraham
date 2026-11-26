import { noteError } from '../core/diagnostics';
import type { Hud } from '../ui/hud';
import type { Player } from '../entities/player';
import type { Interactions } from '../systems/interaction';
import type { StageManager } from '../world/stageManager';
import { SaveLifecycle, saveFailText, SAVE_CONFLICT_TEXT, type WriteOutcome } from './saveLifecycle';
import { isSlotLocked, writeSaveDetail, type SaveData, type WriteDetail } from '../systems/save';
import { ChapterLog, parseLog } from './chapterLog';
import { setReplayImmediate } from './timers';
import { buildFlags } from './storyFlags';
import { anyMenuOpen } from './panelToggles';
import { sessionGet, sessionSet } from './safeStorage';
import { tr } from '../i18n/tr';
import type { GameState } from './gameState';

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
      flags: buildFlags({ loopsDone: state.loopsDone, picks: state.picks, doneChapters: state.doneChapters, chapterLog: { book: state.book, chapter: state.chapter, entries: chapterLog.entries }, codex }),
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

/** 저장 수명주기(자동 저장·탭 이탈 저장·다른 탭 충돌 안내)를 만들고 window/document 에 연결한다 */
export function createSaveSession(d: SaveSessionDeps): SaveLifecycle {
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
  const busy = (): boolean => d.busyCutscene() || d.panelsOpen() || hud.chapterSelect.open || hud.pauseMenu.open || hud.codex.open || hud.help.open || !!hud.choice;
  const lifecycle = new SaveLifecycle(
    () => ({
      disabled: false,
      leaving: false,
      started: true,
      locked: isSlotLocked(d.slot),
      cutscene: d.busyCutscene(),
      menu: d.panelsOpen() || hud.chapterSelect.open || hud.pauseMenu.open || hud.codex.open || hud.help.open || !!hud.choice,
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
  return lifecycle;
}

/**
 * 이어하기: 저장된 위치를 되살리고, 이 장의 행동 기록(chlog)을 즉시 재생해 진행을 복원한다.
 * 같은 권·장일 때만 위치를 되살린다. 끝에 사용자에게 알림 토스트를 띄운다.
 */
export function resumeFromSave(loaded: SaveData, state: GameState, player: Player, interactions: Interactions, chapterLog: ChapterLog, hud: Hud): void {
  // 도감 해금을 먼저 되살린다 (재생 중 다시 해금될 때 축하·토스트가 나지 않게)
  restoreCodex(hud, state.codex);
  let replayed = 0;
  if (loaded.story.flags) {
    for (const k of Object.keys(loaded.story.flags)) {
      if (!k.startsWith('chlog:')) continue;
      const lg = parseLog(k.slice(6));
      if (!lg || lg.book !== state.book || lg.chapter !== state.chapter) continue;
      chapterLog.startReplay(lg.entries);
      setReplayImmediate(true);
      try {
        for (const e of lg.entries) {
          if (e.k !== 'a') continue;
          const it = interactions.get(e.id);
          if (it) { it.act(); replayed++; }
        }
      } catch (err) {
        console.error('장 진행 복원 중 오류', err);
      } finally {
        setReplayImmediate(false);
        chapterLog.endReplay(lg.entries); // 끝나면 장 흐름이 저장 당시의 무대로 되돌린다 (onReplayEnd)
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
  }
  const pos = `(${state.book}-${state.chapter + 1})`;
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
