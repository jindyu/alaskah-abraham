/**
 * 장 내부 진행 기록·복원.
 *
 * 액션 모듈의 진행 상태(몇 번째 단계인지 등)는 클로저 안에 있어 직접 저장할 수 없다.
 * 대신 이 장에서 플레이어가 실행한 상호작용 id 와 선택지 번호를 순서대로 기록해 저장하고,
 * 이어하기 때 **같은 입력을 같은 순서로 조용히 다시 넣어** 같은 상태로 되돌린다.
 * 재생 중에는 토스트·소리·입자·컷신을 끄고, 선택지는 기록된 값으로 자동 응답하고, 지연 실행은 즉시 실행한다.
 */
import { noteError } from '../core/diagnostics';
import { setReplayImmediate } from './timers';

export type LogEntry = { k: 'a'; id: string } | { k: 'c'; i: number };

export class ChapterLog {
  entries: LogEntry[] = [];
  replaying = false;
  private choices: number[] = [];
  /** 지금 재생 중인 저장 기록 (재생이 일찍 끝나도 이후 저장에 그대로 이어지게) */
  private source: LogEntry[] = [];
  /** 재생이 끝난 직후 한 번 부르는 훅 (장 흐름이 저장된 무대를 되살리는 데 쓴다) */
  onReplayEnd: (() => void) | null = null;

  /**
   * 새 장: 기록을 비운다. 재생 도중 장이 바뀌면(재생된 행동이 장을 끝냄) 재생도 여기서 끝낸다 —
   * 이전 장의 기록이 새 장의 기록으로 되살아나지 않게(endReplay 는 이후 아무것도 하지 않는다).
   */
  reset(): void {
    this.entries.length = 0;
    this.choices.length = 0;
    if (this.replaying) {
      this.replaying = false;
      this.source = [];
      setReplayImmediate(false);
    }
  }
  recordAct(id: string): void { if (!this.replaying) this.entries.push({ k: 'a', id }); }
  recordChoice(i: number): void { if (!this.replaying) this.entries.push({ k: 'c', i }); }
  /** 재생 중 기록된 선택이 아직 남아 있나 */
  hasChoice(): boolean { return this.choices.length > 0; }
  /** 재생 중 선택지가 뜨면 기록된 다음 선택지 번호 (없으면 0 — 부르기 전에 hasChoice 로 확인한다) */
  nextChoice(): number { const v = this.choices.shift(); return v === undefined ? 0 : v; }
  startReplay(entries: ReadonlyArray<LogEntry>): void {
    this.choices = [];
    for (const e of entries) if (e.k === 'c') this.choices.push(e.i);
    this.source = entries.slice();
    this.replaying = true;
    setReplayImmediate(true);
  }
  /**
   * 재생을 끝내고, 이후 저장에도 이어지도록 기록을 그대로 둔다. 이미 끝났으면(기록이 다 떨어져 일찍 끝났거나
   * 재생 중 장이 바뀌었으면) 아무것도 하지 않는다. entries 를 주지 않으면 startReplay 에 준 기록을 쓴다.
   */
  endReplay(entries?: ReadonlyArray<LogEntry>): void {
    if (!this.replaying) return;
    this.replaying = false;
    this.choices.length = 0;
    this.entries = (entries ?? this.source).slice();
    this.source = [];
    setReplayImmediate(false);
    if (this.onReplayEnd) { try { this.onReplayEnd(); } catch (e) { noteError('chapterLog:replayEnd', e); } }
  }
}

/**
 * 재생 중 선택지가 떴을 때: 기록된 선택이 남아 있으면 그 번호, 다 떨어졌으면 재생을 여기서 끝내고 null
 * (저장이 선택지에 답하기 전에 이뤄진 것 — 진짜 선택지를 띄워 플레이어가 고르게 한다. 0 으로 자동 응답하면 진행이 앞질러 간다)
 */
function replayChoice(log: ChapterLog): number | null {
  if (!log.replaying) return null;
  if (log.hasChoice()) return log.nextChoice();
  log.endReplay();
  return null;
}

// 앞쪽을 잘라 내면 복원 상태가 틀어지므로 넉넉히 잡는다 (항목당 ~12자, 최악 ~12KB). 넘치면 복원하지 않는 편이 낫다 — serializeLog 가 '' 를 돌려준다.
/**
 * 기록 형식·장 콘텐츠 판 번호. 단계 id·선택지 순서를 바꾸는 수정을 하면 올린다 — 옛 기록은 다시 재생하지 않고 버려(장 처음부터), 어긋난 상태로 복원되는 것을 막는다.
 */
export const CHAPTER_LOG_VERSION = 3; // 3: 1권 3차 — 8장 유품 선택이 봇짐에 따라 걸러짐, 9장 kit 바뀜, 12장 순서 고르기. 2: 2: 직접 연 선택지(hud.choice = …)도 기록. v1 기록은 그 선택이 빠져 있어 버린다
const MAX_ENTRIES = 1000;

/** "권:장|a:id|c:1|…" (순수) */
export function serializeLog(book: number, chapter: number, entries: ReadonlyArray<LogEntry>): string {
  if (entries.length > MAX_ENTRIES) return '';
  const parts = entries.map((e) => (e.k === 'a' ? `a:${e.id}` : `c:${e.i}`));
  return `v${CHAPTER_LOG_VERSION}@${book}:${chapter}|${parts.join('|')}`;
}

export function parseLog(s: unknown): { book: number; chapter: number; entries: LogEntry[] } | null {
  if (typeof s !== 'string') return null;
  const [head, ...parts] = s.split('|');
  const m = new RegExp(`^v${CHAPTER_LOG_VERSION}@(\\d+):(\\d+)$`).exec(head ?? '');
  if (!m) return null;
  const entries: LogEntry[] = [];
  for (const p of parts) {
    if (p.startsWith('a:') && p.length > 2) entries.push({ k: 'a', id: p.slice(2) });
    else if (p.startsWith('c:')) { const i = Number(p.slice(2)); if (Number.isInteger(i) && i >= 0) entries.push({ k: 'c', i }); else return null; }
    else return null;
  }
  return { book: Number(m[1]), chapter: Number(m[2]), entries };
}

type AnyObj = Record<string | symbol, unknown>;

/** 객체의 메서드를 원본에 묶어(this 보존) 돌려주는 프록시. 재생 중에는 quiet 에 든 메서드를 아무것도 안 하게 한다 */
function quietProxy<T extends object>(target: T, log: ChapterLog, quiet: ((prop: string) => boolean) | null): T {
  return new Proxy(target, {
    get(t, prop) {
      const v = (t as AnyObj)[prop];
      if (typeof v === 'function') {
        if (log.replaying && typeof prop === 'string' && (quiet === null || quiet(prop))) return () => undefined;
        return (v as (...a: unknown[]) => unknown).bind(t);
      }
      return v;
    },
    set(t, prop, value) { (t as AnyObj)[prop] = value; return true; },
  });
}

const HUD_QUIET = new Set(['toast', 'celebrate']);

interface ChoiceLike { onSelect: (i: number) => void }
function isChoice(v: unknown): v is ChoiceLike {
  return typeof v === 'object' && v !== null && typeof (v as { onSelect?: unknown }).onSelect === 'function';
}

/**
 * HUD: 재생 중 토스트·축하 연출을 끄고, 선택지는 재생 중이면 기록된 번호로 즉시 응답, 평소에는 onSelect 를 감싸 선택 번호를 기록한다.
 * 선택지는 `showChoice()` 로 열든 `hud.choice = { …, onSelect }` 로 직접 열든 똑같이 기록·재생된다.
 * 재생 중 도감 해금(unlockCodex)은 축하·토스트 없이 해금 표시만 한다. 그 밖의 속성(목표 문구 등)은 그대로 통과한다.
 */
export function wrapHud<T extends object>(hud: T, log: ChapterLog): T {
  return new Proxy(hud, {
    get(t, prop) {
      const v = (t as AnyObj)[prop];
      if (typeof v !== 'function') return v;
      const fn = v as (...a: unknown[]) => unknown;
      if (typeof prop === 'string') {
        if (log.replaying && HUD_QUIET.has(prop)) return () => undefined;
        if (prop === 'showChoice') {
          return (prompt: unknown, options: unknown, onSelect: (i: number) => void) => {
            const r = replayChoice(log);
            if (r !== null) { onSelect(r); return; }
            fn.call(t, prompt, options, (i: number) => { log.recordChoice(i); onSelect(i); });
          };
        }
        if (prop === 'unlockCodex' && log.replaying) {
          return (id: unknown) => {
            const entries = ((t as AnyObj).codex as { entries?: Array<{ id: string; unlocked: boolean }> } | undefined)?.entries;
            const e = entries?.find((x) => x.id === id);
            if (e && !e.unlocked) { e.unlocked = true; return true; }
            return false;
          };
        }
      }
      return fn.bind(t);
    },
    set(t, prop, value) {
      if (prop === 'choice' && isChoice(value)) {
        const orig = value.onSelect;
        // 재생 중: 선택지를 띄우지 않고 기록된 번호로 곧바로 응답한다
        const r = replayChoice(log);
        if (r !== null) { orig(r); return true; }
        (t as AnyObj)[prop] = { ...value, onSelect: (i: number) => { log.recordChoice(i); orig(i); } };
        return true;
      }
      (t as AnyObj)[prop] = value;
      return true;
    },
  });
}

/** 소리·입자처럼 재생 중에는 전부 꺼도 되는 객체 */
export function wrapQuiet<T extends object>(obj: T, log: ChapterLog): T {
  return quietProxy(obj, log, null);
}

/** 컷신: 재생 중에는 play 가 곧바로 끝난 것으로 보고 onDone 만 부른다 */
export function wrapCutscene<T extends object>(cutscene: T, log: ChapterLog): T {
  return new Proxy(cutscene, {
    get(t, prop) {
      const v = (t as AnyObj)[prop];
      if (typeof v === 'function') {
        if (log.replaying && prop === 'play') return (_steps: unknown, onDone?: () => void) => { if (onDone) onDone(); };
        return (v as (...a: unknown[]) => unknown).bind(t);
      }
      return v;
    },
    set(t, prop, value) { (t as AnyObj)[prop] = value; return true; },
  });
}
