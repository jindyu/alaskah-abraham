import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

/** 시야 원뿔 하나 (데이터). dir 은 라디안(0 = +x, 반시계 — atan2(dz,dx)), sweep·speed 로 좌우로 훑게 할 수 있다 */
export interface VisionCone {
  x: number; z: number;
  dir: number;
  /** 전체 부채꼴 각도(라디안) */
  angle: number;
  range: number;
  sweep?: number;
  speed?: number;
}

export interface PatrolStealthConfig {
  label: string;
  cones: VisionCone[];
  /** 도착 지점과 반경 */
  goalX: number; goalZ: number; goalRadius: number;
  /** 들키면 되돌아갈 자리 — 호출한 쪽이 실제로 플레이어를 옮긴다 */
  onReset: (x: number, z: number) => void;
  resetX: number; resetZ: number;
  /** 원뿔 안에서 초당 차는 양(0~1). 기본 0.9 */
  fillRate?: number;
  /** 원뿔 밖에서 초당 줄어드는 양. 기본 0.6 */
  drainRate?: number;
  /** 숨은 상태(덤불)에서의 배율. 기본 0.25 */
  hiddenFactor?: number;
  /** 이만큼 들키면 이후 차는 속도가 반으로 (막히지 않게) */
  assistAfter?: number;
}

/** 순찰 피하기: 원뿔 안에 있으면 발각 게이지가 차고, 가득 차면 miss + 되돌림. 목표 반경에 닿으면 success */
export class PatrolStealth extends KitBase {
  private readonly c: PatrolStealthConfig;
  private t = 0;
  /** 이번 프레임 원뿔 안인지 — HUD 가 경고색을 쓰도록 marker 에 0/1 을 넣는다 */
  constructor(cfg: PatrolStealthConfig) {
    super('stealth', cfg.label);
    this.c = cfg;
    this.state.steps = 1;
  }

  protected reset(): void { this.t = 0; }

  /** 점 (px,pz) 가 원뿔 안에 있는가 — 할당 없는 순수 계산 (테스트에서도 씀) */
  static inCone(cone: VisionCone, px: number, pz: number, t: number): boolean {
    const dx = px - cone.x, dz = pz - cone.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > cone.range * cone.range) return false;
    if (d2 < 1e-6) return true;
    const dir = cone.dir + (cone.sweep ? cone.sweep * Math.sin(t * (cone.speed ?? 1)) : 0);
    let da = Math.atan2(dz, dx) - dir;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    return Math.abs(da) <= cone.angle / 2;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state, c = this.c;
    this.t += dt;
    let seen = false;
    for (let i = 0; i < c.cones.length; i++) if (PatrolStealth.inCone(c.cones[i], input.px, input.pz, this.t)) { seen = true; break; }
    s.marker = seen ? 1 : 0;
    if (seen) {
      let rate = c.fillRate ?? 0.9;
      if (input.hidden) rate *= c.hiddenFactor ?? 0.25;
      if (this.misses >= (c.assistAfter ?? 3)) rate *= 0.5;
      s.progress = Math.min(1, s.progress + rate * dt);
    } else s.progress = Math.max(0, s.progress - (c.drainRate ?? 0.6) * dt);
    if (s.progress >= 1) { this.caught(); return; }
    const gx = input.px - c.goalX, gz = input.pz - c.goalZ;
    if (gx * gx + gz * gz <= c.goalRadius * c.goalRadius) { this.record('success', 0); this.finish(false); }
  }

  private caught(): void {
    this.record('miss', this.outN);
    this.state.progress = 0; this.state.step = this.misses;
    if (!this.replaying) this.c.onReset(this.c.resetX, this.c.resetZ);
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.record('success', 0); this.finish(false); } else this.caught();
  }
}
