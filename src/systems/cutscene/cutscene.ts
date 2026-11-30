/**
 * 노아 스타일 씬 진행기: Step 배열을 차례로 실행하며, 게임 시간(dt)으로만 흐르고 setTimeout을 쓰지 않는다.
 */
import { noteError } from '../../core/diagnostics';
import { tr } from '../../i18n/tr';
import { getAudioManager } from '../../audio/audioManager';

export interface VoiceSink {
  stop?(): void;
  stopVoice?(): void;
  playVoice?(
    text: string,
    role?: string,
    chapter?: string,
    onEnded?: () => void,
    directPath?: string,
  ): HTMLAudioElement | null;
}

export const SKIP_BEGIN = 'skip-begin';
export const SKIP_END = 'skip-end';
/** 단계(자막)가 시작된 뒤 이 시간(초)이 지나야 넘기기 입력을 받는다 — 장면을 연 E 키가 첫 자막을 건너뛰지 않게 (노아: age > 0.6) */
export const SKIP_GUARD = 0.6;
/** 음성이 자막보다 길 때 붙잡아 두는 상한 (초) */
export const VOICE_HOLD_MAX = 30;
/** 음성이 끝난 뒤 자막을 조금 더 남겨 두는 여유 (초) */
export const VOICE_HOLD_TAIL = 0.5;
/** 음성 길이에 맞춘 자막 유지 시간 (노아 holdForVoice 와 같은 식) */
export const holdForVoice = (hold: number, duration: number): number => Math.max(hold, Math.min(VOICE_HOLD_MAX, duration + VOICE_HOLD_TAIL));

/** 어떤 Cutscene 이든 끝나면(정상 종료·중단) 한 번 부를 콜백들 — 연출 뒤에 장 대본을 곧바로 잇는 데 쓴다 (폴링 틈 없음) */
let endWaiters: Array<() => void> = [];
export function afterCutsceneEnds(cb: () => void): void { endWaiters.push(cb); }
/** 지금까지 걸린 콜백을 떼어 낸다 (끝난 장면 몫). 그 뒤에 걸리는 것은 다음 장면이 끝날 때 */
function takeEndWaiters(): Array<() => void> {
  if (endWaiters.length === 0) return EMPTY_WAITERS;
  const list = endWaiters;
  endWaiters = [];
  return list;
}
const EMPTY_WAITERS: Array<() => void> = [];
function flushEndWaiters(list: Array<() => void> = takeEndWaiters()): void {
  for (let i = 0; i < list.length; i++) {
    try { list[i](); } catch (e) { noteError('cutscene:waiter', e); }
  }
}

export type Step =
  | { wait: number }
  | { do: () => void }
  | { mark: typeof SKIP_BEGIN | typeof SKIP_END }
  | { until: () => boolean; max?: number; skippable?: boolean }
  | { animate: number; frame: (progress: number) => void }
  | {
      caption: string;
      style?: CaptionStyle;
      speaker?: string;
      hold?: number;
      voice?: string | { text?: string; role?: string; chapter?: string; path?: string };
      /** 출처 (데이터로만 — 자막 옆에 그리지 않고 대사 기록 화면에서만 흐리게) */
      src?: CaptionSrc;
      cite?: string;
    };

export type CaptionStyle = 'voice' | 'narration' | 'title';
/** bible=성경 본문, tradition=전승, story=이 게임의 각색 */
export type CaptionSrc = 'bible' | 'tradition' | 'story';

export interface CaptionState {
  text: string;
  style: CaptionStyle;
  speaker?: string;
  age: number;
  hold: number;
  /** 출처 (대사 기록 화면이 읽는다) */
  src?: CaptionSrc;
  cite?: string;
}

export class Cutscene {
  running = false;
  private steps: Step[] = [];
  private i = 0;
  private t = 0;
  private onDone: (() => void) | null = null;
  caption: CaptionState | null = null;
  private skip = false;
  tag = '';
  audio?: VoiceSink | null = null;
  private currentVoice: HTMLAudioElement | null = null;
  /** 지금 자막의 유지 시간을 음성 길이로 이미 늘렸나 (메타데이터가 늦게 오므로 프레임마다 한 번 확인) */
  private voiceHoldDone = false;
  /**
   * 장면이 끝나거나(건너뛰기 포함) 중단될 때 항상 부르는 공통 정리 (기울기·제목 띠·카메라 초점 되돌리기).
   * 개별 장면이 정리 단계를 빠뜨려도 새지 않게 한곳에서 보장한다 (frameLoop 가 연결)
   */
  onEnd: ((tag: string) => void) | null = null;

  constructor(audio?: VoiceSink | null) {
    if (audio !== undefined) this.audio = audio;
  }

  private getAudio(): VoiceSink | null {
    if (this.audio) return this.audio;
    return getAudioManager();
  }

  private stopVoice(): void {
    if (this.currentVoice) {
      try {
        this.currentVoice.pause();
        this.currentVoice.currentTime = 0;
        this.currentVoice.src = '';
      } catch (e) { noteError('cutscene:1', e); }
      this.currentVoice = null;
    }
    const a = this.getAudio();
    if (a) {
      if (typeof a.stopVoice === 'function') a.stopVoice();
      else if (typeof a.stop === 'function') a.stop();
    }
  }

  play(steps: Step[], onDone?: () => void, tag = '') {
    this.stopVoice();
    // 돌던 장면을 새 장면이 대신하면 이전 장면의 기울기·제목이 새지 않게 먼저 정리한다 (새 장면의 첫 단계가 다시 정함)
    if (this.running) this.runEnd();
    this.steps = steps;
    this.i = 0;
    this.t = 0;
    this.running = true;
    this.onDone = onDone ?? null;
    this.caption = null;
    this.tag = tag;
    this.enter();
  }

  /** 지금 단계가 시작된 뒤 흐른 시간 (초) */
  get stepAge(): number { return this.t; }

  key(e: KeyboardEvent) {
    const c = e.code;
    if ((c === 'KeyE' || c === 'Enter' || c === 'Space') && !e.repeat) {
      // 단계가 막 시작했을 때의 입력은 버린다 (장면을 연 키·연타가 첫 자막을 건너뛰지 않게)
      if (this.running && this.t > SKIP_GUARD) {
        this.skip = true;
        if (this.caption) this.stopVoice();
      }
    }
    if (e.code === 'Escape' && !e.repeat && this.running) {
      this.stopVoice();
      this.skipRegion();
    }
  }

  /** 지금 단계가 넘기기 구간(SKIP_BEGIN … SKIP_END) 안에 있어 Esc 가 구간 건너뛰기로 쓰이는가 (아니면 Esc 는 일시정지로) */
  canSkipRegion(): boolean {
    return this.running && this.regionEnd() >= 0;
  }

  private regionEnd(): number {
    let begin = -1;
    for (let k = Math.min(this.i, this.steps.length - 1); k >= 0; k--) {
      const s = this.steps[k];
      if ('mark' in s) {
        if (s.mark === SKIP_BEGIN) { begin = k; break; }
        if (k < this.i) return -1;
      }
    }
    if (begin < 0) return -1;
    for (let k = Math.max(this.i, begin + 1); k < this.steps.length; k++) {
      const s = this.steps[k];
      if ('mark' in s && s.mark === SKIP_END) return k;
    }
    return -1;
  }

  private skipRegion() {
    this.stopVoice();
    const end = this.regionEnd();
    if (end < 0) return;
    this.caption = null;
    this.i = end;
    this.skip = false;
    this.t = 0;
    this.enter(); // SKIP_END 표시를 지나 다음 단계로 (표시 단계에서 멈춰 있지 않게)
  }

  private enter() {
    while (this.i < this.steps.length) {
      const s = this.steps[this.i];
      if ('do' in s) {
        s.do();
        this.i++;
      } else if ('mark' in s) {
        this.i++;
      } else if ('caption' in s) {
        this.stopVoice();
        let text = tr(s.caption);
        // 화자 이름표가 따로 그려지므로 본문 앞의 '아브람: ' 접두어는 한 번만 잘라낸다 (프레임당 할당 없음)
        if (s.speaker) {
          const pref = tr(s.speaker) + ': ';
          const pref2 = s.speaker + ': ';
          if (text.startsWith(pref)) text = text.slice(pref.length);
          else if (text.startsWith(pref2)) text = text.slice(pref2.length);
        }
        const hold = s.hold ?? Math.max(2.5, text.length * 0.12);
        this.caption = { text, style: s.style ?? 'narration', speaker: s.speaker, age: 0, hold, src: s.src, cite: s.cite };
        this.voiceHoldDone = false;

        const a = this.getAudio();
        if (a && typeof a.playVoice === 'function') {
          if (s.voice) {
            if (typeof s.voice === 'string') {
              this.currentVoice = a.playVoice(s.voice, s.style === 'voice' ? 'voice' : 'narrator');
            } else {
              this.currentVoice = a.playVoice(
                s.voice.text || s.caption,
                s.voice.role || (s.style === 'voice' ? 'voice' : 'narrator'),
                s.voice.chapter || '',
                undefined,
                s.voice.path,
              );
            }
          } else {
            // Safe auto-lookup by caption text
            this.currentVoice = a.playVoice(s.caption, s.style === 'voice' ? 'voice' : 'narrator');
          }
        }
        break;
      } else if ('wait' in s || 'until' in s || 'animate' in s) {
        break;
      } else {
        this.i++;
      }
    }
    if (this.i >= this.steps.length) this.finish();
  }

  update(dt: number) {
    if (!this.running || this.i >= this.steps.length) return;
    this.t += dt;
    const s = this.steps[this.i];

    if ('caption' in s && this.caption) {
      const cap = this.caption;
      cap.age += dt;
      // 음성 길이가 알려지면(메타데이터) 그 자막을 음성이 끝날 때까지 붙잡아 둔다 (모르면 쓴 hold 그대로)
      if (!this.voiceHoldDone && this.currentVoice) {
        const d = this.currentVoice.duration;
        if (d > 0 && d < Infinity) {
          cap.hold = holdForVoice(cap.hold, d);
          this.voiceHoldDone = true;
        }
      }
      if ((this.skip && cap.age > SKIP_GUARD) || cap.age >= cap.hold) {
        this.stopVoice();
        this.caption = null;
        this.skip = false;
        this.t = 0;
        this.i++;
        this.enter();
      }
      return;
    }

    if ('wait' in s) {
      if (this.skip || this.t >= s.wait) {
        this.skip = false;
        this.t = 0;
        this.i++;
        this.enter();
      }
      return;
    }

    if ('animate' in s) {
      const dur = Math.max(1e-4, s.animate);
      const progress = Math.min(1, this.t / dur);
      s.frame(progress);
      if (progress >= 1 || this.skip) {
        s.frame(1);
        this.skip = false;
        this.t = 0;
        this.i++;
        this.enter();
      }
      return;
    }

    if ('until' in s) {
      const ok = s.until();
      const timeout = s.max !== undefined && this.t >= s.max;
      if (ok || timeout || (this.skip && s.skippable)) {
        this.skip = false;
        this.t = 0;
        this.i++;
        this.enter();
      } else this.skip = false; // 넘길 수 없는 대기 중 누른 입력이 다음 자막까지 남지 않게
      return;
    }
  }

  /** 공통 정리 (onEnd) */
  private runEnd() {
    const f = this.onEnd;
    if (!f) return;
    try { f(this.tag); } catch (e) { noteError('cutscene:onEnd', e); }
  }

  finish() {
    this.stopVoice();
    const was = this.running;
    this.running = false;
    this.caption = null;
    this.skip = false;
    if (was) this.runEnd();
    // 끝난 장면 몫의 콜백만 부른다: 완료 콜백(done)이 곧바로 다음 장면을 시작하면 그 첫 단계가 건 콜백
    // (예: 확대·성문 걷기 되돌리기)은 다음 장면이 끝날 때까지 남아야 한다 — 함께 부르면 새 장면의 연출이 첫 프레임에 풀렸다
    const ended = was ? takeEndWaiters() : EMPTY_WAITERS;
    const done = this.onDone;
    this.onDone = null;
    if (done) done();
    if (was) flushEndWaiters(ended);
  }

  /** 남은 단계를 건너뛰고 끝난 것으로 친다 (QA·개발 훅용): abort 와 같되 완료 콜백(onDone)을 부른다 */
  skipToEnd() {
    const cb = this.running ? this.onDone : null;
    this.abort();
    if (cb) cb();
  }

  abort() {
    this.stopVoice();
    const was = this.running;
    this.running = false;
    this.caption = null;
    this.skip = false;
    this.steps = [];
    this.onDone = null;
    if (was) {
      this.runEnd();
      flushEndWaiters();
    }
  }
}
