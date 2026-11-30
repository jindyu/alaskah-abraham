import { KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome, MinigameKind } from '../kit/types';

/**
 * 걸으면서 하는 kit (1권): 목표 지점까지 걸어가는 동안 게이지 하나를 다룬다. 프레임당 할당 없음.
 *  - pace   : 행렬 걸음(2장). 너무 빠르거나(달리기) 오래 멈추면 기울기 게이지가 오르고, 넘치면 miss → 2초 고쳐 들기
 *             (pausing 이 참인 동안 장 논리가 걸음 속도를 0 으로 — 정말 멈춰 선다). 북 박자는 state.pulse 로 위젯에 보인다
 *  - heat   : 결박된 걸음(7장). 목표에 가까울수록 열기(progress)가 오른다 — 실패 없음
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
}

const PACE_MIN = 0.6, PACE_MAX = 4.4;

export class WalkKit extends KitBase {
  private readonly c: WalkKitConfig;
  private lx = 0; private lz = 0; private seeded = false;
  private speed = 0;
  private beatT = 0;
  private pause = 0;
  private startD = 1;
  /** breath: 숨을 고르는 중 (걷기를 멈추고 E 를 길게 눌러야 함) */
  resting = false;
  /** 박자마다 (ok=지금 걸음이 맞는가). 호출한 쪽이 효과음·입자를 낸다 */
  onBeat: ((ok: boolean, progress: number) => void) | null = null;

  constructor(cfg: WalkKitConfig) {
    super(walkKind(cfg.mode), cfg.label);
    this.c = cfg;
    this.state.steps = 1;
    this.state.walk = cfg.mode;
  }

  /** pace: 기울어 상자를 고쳐 드는 중 (남은 초 > 0) — 이동을 막는다 */
  get pausing(): boolean { return this.pause > 0; }

  protected reset(): void {
    this.seeded = false; this.speed = 0; this.beatT = 0; this.pause = 0; this.resting = false;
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
    if (d <= c.goalR) { this.record('success', 0); this.finish(false); return; }

    if (c.mode === 'pace') {
      if (this.pause > 0) { this.pause -= dt; s.marker = 1; this.speed = 0; if (this.pause <= 0) { this.pause = 0; s.marker = 0; } return; }
      const fast = this.speed > PACE_MAX, still = this.speed < PACE_MIN;
      const assist = this.misses >= 2 ? 0.5 : 1;
      if (fast) s.progress = Math.min(1, s.progress + 0.7 * assist * dt);
      else if (still) s.progress = Math.min(1, s.progress + 0.16 * assist * dt);
      else s.progress = Math.max(0, s.progress - 0.3 * dt);
      s.marker = fast || still ? 1 : 0;
      if (s.progress >= 1) { this.record('miss', this.outN); s.progress = 0; this.pause = 2; return; }
      this.tickBeat(dt, !fast && !still, s.progress);
    } else if (c.mode === 'heat') {
      s.progress = Math.max(0, Math.min(1, 1 - d / this.startD));
      this.tickBeat(dt, true, s.progress);
    } else {
      if (this.resting) {
        if (input.held) s.progress = Math.max(0, s.progress - dt / 1.2);
        if (s.progress <= 0) { this.resting = false; s.marker = 0; this.tickBeat(1e9, true, 0); }
        return;
      }
      s.progress = Math.min(1, s.progress + moved * 0.13);
      if (s.progress >= 1) { this.resting = true; s.marker = 1; }
      if (moved > 0) this.tickBeat(dt, true, s.progress);
    }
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
