import type { ProtagonistId } from '../entities/cast';
import { replayFlagKey, restoreFlags } from './storyFlags';
import { parseLog } from './chapterLog';
import type { SaveData } from '../systems/save';

/**
 * 한 판의 진행 상태 (권·장·선택·끝낸 장·플레이 시간). createGame 의 지역 변수였던 것을 한 객체로 모아
 * 장 흐름(chapterFlow)·저장(saveSession)·프레임 루프가 같은 값을 읽고 쓰게 한다. DOM·Three 없이 만들 수 있다.
 */
export interface GameState {
  book: number;
  chapter: number;
  hero: ProtagonistId;
  playSeconds: number;
  /** 같은 장의 상호작용 묶음(루프)은 한 번 끝내면 다음 방문부터 컷신 + '다음 이야기로'만 보여 준다 (저장: story.flags 'loop:…', 서명은 loopSignature — (권, 장)별) */
  loopsDone: Set<string>;
  /** 지금 장에 등록된 루프 식별자 */
  chapterSigs: Set<string>;
  /** 지금까지 한 선택(갈래) — 이후 장의 대사가 읽는다 (저장: story.flags 'pick:…') */
  picks: Map<string, string>;
  /** 끝낸 장 ("권:장") — 장 선택에 ✓ 로 보이고 저장된다 */
  doneChapters: Set<string>;
  /** 장 선택으로 직접 들어와 끝낸 루프도 다시 하게 할지 */
  forceLoop: boolean;
  /** 해금한 도감 항목 id (저장: story.flags 'codex:…') — 이어하기 때 HUD 도감에 되살린다 */
  codex: Set<string>;
  /** 저장 당시의 무대 — 이어하기에서 장 진행을 재생한 뒤 이 무대로 되돌린다 (첫 장 불러오기 뒤에는 null) */
  resumeStageId: string | null;
}

export function createGameState(loaded: SaveData | null): GameState {
  const state: GameState = {
    book: loaded?.story?.book ?? 1,
    chapter: loaded?.story?.chapter ?? 0,
    hero: 'abram_young',
    playSeconds: loaded?.playSeconds ?? 0,
    loopsDone: new Set<string>(),
    chapterSigs: new Set<string>(),
    picks: new Map<string, string>(),
    doneChapters: new Set<string>(),
    forceLoop: false,
    codex: new Set<string>(),
    resumeStageId: typeof loaded?.stageId === 'string' ? loaded.stageId : typeof loaded?.story?.stageId === 'string' ? loaded.story.stageId : null,
  };
  restoreFlags(loaded?.story?.flags, loaded?.story?.done, state);
  state.forceLoop = resumesReplay(loaded?.story?.flags, state.book, state.chapter);
  return state;
}

/**
 * 저장이 그 장을 다시 하는 중(장 선택으로 끝낸 장에 들어옴)이었나: 'replay:권:장' 플래그가 있거나,
 * 그 장의 진행 기록(chlog)이 남아 있으면 참 — 진행 중이던 장의 루프를 이어하기에서 비우지 않게 (chapterFlow 의 첫 불러오기가 이 값을 이어 쓴다)
 */
export function resumesReplay(flags: Record<string, unknown> | undefined, book: number, chapter: number): boolean {
  if (!flags) return false;
  if (flags[replayFlagKey(book, chapter)] === true) return true;
  for (const k of Object.keys(flags)) {
    if (!k.startsWith('chlog:')) continue;
    const lg = parseLog(k.slice(6));
    if (lg && lg.book === book && lg.chapter === chapter && lg.entries.length > 0) return true;
  }
  return false;
}

/**
 * 현재 등록된 상호작용 묶음의 식별자.
 * 장 번호를 주면 "권.장:id,id,…" — 장마다 따로 기록되므로 한 장을 끝내도 같은 행동 id 를 쓰는 다른 장이 비지 않는다.
 * 장 번호가 없으면 예전 형식 "권:id,id,…" (옛 저장의 'loop:…' 키는 이 형식이며 그대로 읽히되 새 서명과는 겹치지 않는다).
 */
export function loopSignature(book: number, ids: Iterable<string>, chapter?: number): string {
  let s = chapter === undefined ? book + ':' : book + '.' + chapter + ':';
  let first = true;
  for (const id of ids) { s += first ? id : ',' + id; first = false; }
  return s;
}
