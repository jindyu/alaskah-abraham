import { FLASH_SECONDS, KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome, MinigameKind } from '../kit/types';

/**
 * 걸으면서 하는 kit (1권): 목표 지점까지 걸어가는 동안 게이지 하나를 다룬다. 프레임당 할당 없음.
 *  - pace   : 행렬 걸음(2장). 북이 울릴 때(±BEAT_WINDOW 초) E 를 눌러 발을 맞춘다 — 맞으면 기울기 게이지가 내려가고,
 *             박자 밖에서 누르거나 북을 흘려보내면 게이지가 오르고 잠깐 걸음이 처진다(slowed). 너무 빠르거나(달리기) 오래 멈춰도 오른다.
 *             넘치면 miss → 2초 고쳐 들기 (pausing 이 참인 동안 장 논리가 걸음 속도를 0 으로 — 정말 멈춰 선다). 막히지 않는다:
 *             두 번 넘친 뒤에는 게이지가 반만 오른다. 박자 판정 하나하나는 기록하지 않는다 (이어하기는 넘침·도착만 — 결과만 남긴다)
 *  - heat   : 결박된 걸음(7장). 목표에 가까울수록 열기(progress)가 오른다 — 열기에 밀려나는 것·기도 지점을 넘지 못하게 막는 것은 장 논리(ch07)가 한다.
 *             gate 가 거짓이면(기도를 다 하지 않았으면) 목표에 닿아도 끝나지 않는다
 *  - breath : 지친 걸음(12장). 걸으면 숨이 차오르고 가득 차면 쉬어야 한다(E 길게 누르기로 숨 고르기) — 실패 없음
 * 목표 반경에 닿으면 success 로 끝난다.
 */
export type WalkMode = 'pace' | 'heat' | 'breath';

export interface WalkKitConfig {
  label: string;
  mode: WalkMode;
  goalX: number; goalZ: number; goalR: number;
  /** 북 박자(초) — onBeat 가 이 간격으로 불린다 (발소리 등) */
  beat?: number;
  /**
   * 도착을 받아들이는가 (없으면 늘). 거짓이면 목표 반경에 들어도 끝나지 않는다 —
   * 7장: 세 번 기도하기 전에는 가마 앞에 닿아도 결박된 걸음이 끝나지 않는다 (기도 없이 걸어 들어가 우회하지 못하게)
   */
  gate?: () => boolean;
  /** breath: 1 u 걸을 때 차는 숨 (기본 0.13) · 숨을 다 고르는 초 (기본 1.2) */
  breathFill?: number; restSeconds?: number;
}

const PACE_MIN = 0.6, PACE_MAX = 4.4;
/** 북과 E 사이 허용 오차(초) — 앞뒤로 */
export const BEAT_WINDOW = 0.17;
/** 박자 판정마다 기울기 게이지 변화 (맞음 −, 박자 밖 누름 +, 북을 흘려보냄 +) */
const TILT_HIT = 0.2, TILT_OFF = 0.2, TILT_LAPSE = 0.15;
/** 박자를 놓치면 이만큼(초) 걸음이 처진다 */
const SLOW_SECONDS = 0.8;

/** 박자 판정: 맞음 · 박자 밖 누름 · 북을 흘려보냄 */
export type BeatJudge = 'hit' | 'off' | 'lapse';

export class WalkKit extends KitBase {
  private readonly c: WalkKitConfig;
  private lx = 0; private lz = 0; private seeded = false;
  private speed = 0;
  private beatT = 0;
  private pause = 0;
  private startD = 1;
  /** pace: 이번(직전) 북에 발을 맞췄나 · 다음 북을 미리 맞췄나 · 직전 북의 판정이 끝났나 */
  private lastHit = false; private preHit = false; private judged = true;
  private slowT = 0;
  /** pace: 연속으로 맞힌 박자 수 (장 논리가 반짝임 크기에 쓴다) */
  streak = 0;
  /** breath: 숨을 고르는 중 (걷기를 멈추고 E 를 길게 눌러야 함) */
  resting = false;
  /** 박자마다 (ok=지금 걸음이 맞는가). 호출한 쪽이 효과음·입자를 낸다 */
  onBeat: ((ok: boolean, progress: number) => void) | null = null;
  /** pace: 박자 판정마다 — 누름에는 같은 프레임에 불린다 (효과음·반짝임 ≤150ms) */
  onJudge: ((j: BeatJudge, streak: number) => void) | null = null;

  constructor(cfg: WalkKitConfig) {
    super(walkKind(cfg.mode), cfg.label);
    this.c = cfg;
    this.state.steps = 1;
    this.state.walk = cfg.mode;
  }

  /** pace: 기울어 상자를 고쳐 드는 중 (남은 초 > 0) — 이동을 막는다 */
  get pausing(): boolean { return this.pause > 0; }
  /** pace: 박자를 놓쳐 걸음이 처진 중 */
  get slowed(): boolean { return this.slowT > 0; }

  protected reset(): void {
    this.seeded = false; this.speed = 0; this.beatT = 0; this.pause = 0; this.resting = false;
    this.lastHit = false; this.preHit = false; this.judged = true; this.slowT = 0; this.streak = 0;
    this.state.progress = 0; this.state.marker = 0; this.state.pulse = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state, c = this.c;
    const dx = input.px - c.goalX, dz = input.pz - c.goalZ;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (!this.seeded) { this.seeded = true; this.lx = input.px; this.lz = input.pz; this.startD = Math.max(1, d); }
    const mx = input.px - this.lx, mz = input.pz - this.lz;
    const moved = Math.sqrt(mx * mx + mz * mz);
    this.lx = input.px; this.lz = input.pz;
    if (dt > 0) this.speed += ((moved / dt) - this.speed) * Math.min(1, dt * 6);
    if (s.pulse > 0) s.pulse = Math.max(0, s.pulse - dt * 2.5);
    if (d <= c.goalR && (!c.gate || c.gate())) { this.record('success', 0); this.finish(false); return; }

    if (c.mode === 'pace') this.stepPace(dt, input);
    else if (c.mode === 'heat') {
      s.progress = Math.max(0, Math.min(1, 1 - d / this.startD));
      this.tickBeat(dt, true, s.progress);
    } else {
      if (this.resting) {
        if (input.held) s.progress = Math.max(0, s.progress - dt / (c.restSeconds ?? 1.2));
        if (s.progress <= 0) { this.resting = false; s.marker = 0; this.tickBeat(1e9, true, 0); }
        return;
      }
      s.progress = Math.min(1, s.progress + moved * (c.breathFill ?? 0.13));
      if (s.progress >= 1) { this.resting = true; s.marker = 1; }
      if (moved > 0) this.tickBeat(dt, true, s.progress);
    }
  }

  private stepPace(dt: number, input: KitInput): void {
    const s = this.state;
    if (this.pause > 0) {
      this.pause -= dt; s.marker = 1; this.speed = 0;
      if (this.pause <= 0) { this.pause = 0; s.marker = 0; this.beatT = 0; this.judged = true; this.preHit = false; }
      return;
    }
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    const beat = this.c.beat ?? 0.8;
    const assist = this.misses >= 2 ? 0.5 : 1;
    const fast = this.speed > PACE_MAX, still = this.speed < PACE_MIN;
    if (fast) s.progress = Math.min(1, s.progress + 0.7 * assist * dt);
    else if (still) s.progress = Math.min(1, s.progress + 0.16 * assist * dt);
    s.marker = fast || still ? 1 : 0;

    // 북: 박자가 넘어가면 울리고(pulse), 직전 북을 미리 맞췄는지 넘긴다
    this.beatT += dt;
    if (this.beatT >= beat) {
      this.beatT -= beat;
      s.pulse = 1;
      this.lastHit = this.preHit; this.preHit = false; this.judged = this.lastHit;
      if (!this.replaying) this.onBeat?.(this.lastHit && !fast, s.progress);
    }
    // E: 가장 가까운 북에 맞췄나 (지난 북 뒤 창 안 · 다음 북 앞 창 안)
    if (input.press) {
      if (!this.judged && this.beatT <= BEAT_WINDOW) { this.lastHit = true; this.judged = true; this.judge('hit', -TILT_HIT * (fast ? 0 : 1)); }
      else if (!this.preHit && beat - this.beatT <= BEAT_WINDOW) { this.preHit = true; this.judge('hit', -TILT_HIT * (fast ? 0 : 1)); }
      else this.judge('off', TILT_OFF * assist);
    }
    // 북을 흘려보냈다 (창이 닫힐 때까지 누르지 않음)
    if (!this.judged && this.beatT > BEAT_WINDOW) { this.judged = true; this.judge('lapse', TILT_LAPSE * assist); }
    if (s.progress >= 1) { this.record('miss', this.outN); s.progress = 0; this.pause = 2; this.streak = 0; this.slowT = 0; }
  }

  /** 박자 판정 하나: 게이지를 옮기고 같은 프레임에 번쩍임·onJudge (기록은 하지 않는다 — 넘침만 miss 로 남는다) */
  private judge(j: BeatJudge, tilt: number): void {
    const s = this.state;
    s.progress = Math.max(0, Math.min(1, s.progress + tilt));
    if (j === 'hit') this.streak++;
    else { this.streak = 0; this.slowT = SLOW_SECONDS; }
    if (this.replaying) return;
    s.flash = j === 'hit' ? 'success' : 'miss'; s.flashT = FLASH_SECONDS;
    this.onJudge?.(j, this.streak);
  }

  private tickBeat(dt: number, ok: boolean, p: number): void {
    const beat = this.c.beat ?? 0.8;
    this.beatT += dt;
    if (this.beatT < beat) return;
    this.beatT = 0;
    this.state.pulse = 1;
    if (!this.replaying) this.onBeat?.(ok, p);
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.record('success', 0); this.finish(false); } else this.record('miss', this.outN);
  }
}

function walkKind(m: WalkMode): MinigameKind {
  return m === 'pace' ? 'stealth' : 'hold';
}
