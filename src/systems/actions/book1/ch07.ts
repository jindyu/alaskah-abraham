import { KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome } from '../kit/types';
import type { Rig, Pt } from './rig';
import { WalkKit } from './walkKits';

/**
 * 7장 · 풀무불 (아브람). 결박된 걸음(속도 35%, 군중 사이 17 u) 내내, 길 위 세 지점에서 멈춰 기도(길게 누르기 ×3, 각 1.8초).
 * 가마 열기가 숨처럼 몰아친다 (HeatBlast): 붉은 경고(「열기! 멈춰라」) 뒤 열기가 덮치는 순간 —
 *  · 걷는 중이면 밀려난다 (가마 반대쪽으로 약 1.3m, miss) — 멈춰 서서 버티면 그대로.
 *  · 기도 중(누르고 있음)이면 기도가 끊긴다 (게이지가 40%로, miss) — 열기 사이에 기도한다. 실패가 아니라 다시 (3초 안).
 * 가까울수록 열기가 잦다. 두 번 밀리거나 끊긴 뒤에는 약해진다 (막히지 않게).
 * 회수: 첫째 기도 — 6장 palace_answer. 3장 customer_answer(군중 속 노인)는 결과 장면에서 한 번만 나온다.
 * 가마 앞 → 니므롯 → 결과 장면.
 */
const PRAYERS = [
  { id: 'pray_1', anchor: 'furnace_path_1' },
  { id: 'pray_2', anchor: 'furnace_path_2' },
  { id: 'pray_3', anchor: 'furnace_path_3' },
];
/** 열기 경고 알림 (위젯 안내 줄 자리 — 새 문자열) */
export const HEAT_WARN = '열기! 멈춰라';
/** 결박된 걸음 배율 */
const BOUND_SPEED = 0.35;
/** 열기 경고(초) · 덮치는 순간의 길이(초) · 밀려나는 거리 */
export const BLAST_WARN = 0.8, BLAST_PEAK = 0.35, BLAST_PUSH = 1.3;
/**
 * 기도가 다 차는 초 · 기도를 시작할 때 첫 열기까지(주기의 배) · 기도를 마치고 일어선 뒤 첫 열기까지(주기의 배).
 * 기도 한 번이 열기 한 주기보다 길어 기도 중에 한 번은 열기가 덮치고(경고 때 손을 떼야 한다),
 * 다음 기도 지점까지 걷는 동안에도 한 번은 덮친다(경고 때 멈춰 서야 한다) — 열기 장치가 실제로 일어난다
 */
export const PRAYER_SECONDS = 1.8, PRAYER_LEAD = 0.55, RISE_LEAD = 0.6;
/** 이 열기(가까움 0~1) 아래에서는 열기가 몰아치지 않는다 */
const BLAST_MIN_HEAT = 0.1;
/** 이보다 빠르게 움직이고 있으면 「걷는 중」 (u/s) */
const MOVING = 0.3;

/**
 * 가마 열기의 박동: 주기마다 경고(warn) → 덮침(peak). 걸음 kit 와 기도 kit 가 같은 박동을 쓴다 (도는 쪽이 tick).
 * 주기는 가까울수록 짧다. 프레임당 할당 없음.
 */
export class HeatBlast {
  /** 다음 덮침까지 남은 초 (음수 = 덮치는 중) — 열기 구역에 처음 들어서자마자 덮치지 않게 한 주기 남겨 둔다 */
  t = 2.4;
  /** 지금 경고 중 · 덮치는 중 */
  warn = false; peak = false;
  /** 이번 덮침에서 이미 판정했나 */
  hit = false;
  /** 덮침 횟수 (판정으로 밀리거나 끊긴 횟수 — 약해지는 기준) */
  strikes = 0;

  /** 주기(초): 가까움 0 → 3.4, 1 → 2.4. 두 번 맞은 뒤에는 0.6초 길게 */
  period(heat: number): number { return 3.4 - heat + (this.strikes >= 2 ? 0.6 : 0); }

  /** 다음 덮침까지 처음부터 (기도를 시작할 때 — 곧바로 덮치지 않게 한 주기의 lead 배) */
  arm(heat: number, lead = 1): void { this.t = this.period(heat) * lead; this.warn = false; this.peak = false; this.hit = false; }

  tick(dt: number, heat: number): void {
    if (heat < BLAST_MIN_HEAT) { this.warn = false; this.peak = false; return; }
    this.t -= dt;
    if (this.t <= -BLAST_PEAK) { this.t += this.period(heat) + BLAST_PEAK; this.hit = false; }
    this.peak = this.t <= 0;
    this.warn = !this.peak && this.t <= BLAST_WARN;
  }
}

/** 기도: 누르는 동안 차고(decay 0.2/s), 열기가 덮치는 순간 누르고 있으면 끊긴다 (40%로, miss) */
export class BlastPrayer extends KitBase {
  constructor(label: string, private readonly blast: HeatBlast, private readonly heat: number, private readonly dur = PRAYER_SECONDS) {
    super('hold', label);
  }

  protected reset(): void { this.blast.arm(this.heat, PRAYER_LEAD); this.state.pulse = 0; }

  protected step(dt: number, input: KitInput): void {
    const s = this.state, b = this.blast;
    b.tick(dt, this.heat);
    warnState(s, b, dt);
    if (b.peak && !b.hit && input.held && s.progress > 0) {
      b.hit = true; b.strikes++;
      s.progress *= 0.4;
      this.record('miss', this.outN);
      return;
    }
    if (input.held) {
      const d = this.misses >= 2 ? this.dur * 0.7 : this.dur;
      s.progress = Math.min(1, s.progress + dt / d);
      if (s.progress >= 1) { this.record('success', 0); this.finish(false); }
    } else if (s.progress > 0) s.progress = Math.max(0, s.progress - 0.2 * dt);
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.state.progress = 1; this.record('success', 0); this.finish(false); }
    else { this.state.progress *= 0.4; this.record('miss', this.outN); }
  }
}

/** 위젯: 경고 중 북 고리(pulse)가 커지고 안내 줄에 「열기! 멈춰라」 (notice) */
function warnState(s: { pulse: number; notice: string; noticeT: number }, b: HeatBlast, dt: number): void {
  if (b.warn || b.peak) { s.pulse = b.peak ? 1 : Math.max(s.pulse, 1 - b.t / BLAST_WARN); s.notice = HEAT_WARN; s.noticeT = Math.max(s.noticeT, BLAST_PEAK); }
  else if (s.pulse > 0) s.pulse = Math.max(0, s.pulse - dt * 3);
}

export function setupCh7(r: Rig): void {
  const START = r.at('walk_start'), MOUTH = r.at('furnace_mouth');
  const bound = r.kitSpec('bound_walk'), pray = r.kitSpec('pray_hold');
  const dare = r.interaction('nimrod_dare');
  let prayed = 0;
  let stage = 0; // 0 걸으며 기도 · 1 가마 앞 · 2 결과
  const refresh = (): void => {
    if (prayed < 3) r.goal(r.interaction(PRAYERS[prayed].id).goalText, prayed, 3);
    else r.goal(dare.goalText, 3, 3);
  };
  refresh();
  r.teleport(START);

  const blast = new HeatBlast();
  const startD = Math.max(1, Math.hypot(START.x - MOUTH.x, START.z - MOUTH.z));
  const heatAt = (x: number, z: number): number => Math.max(0, Math.min(1, 1 - Math.hypot(x - MOUTH.x, z - MOUTH.z) / startD));

  // 결박된 걸음: 가까울수록 열기(흔들림·불똥). 열기가 덮칠 때 걷고 있으면 밀려난다
  const walk = new WalkKit({ label: bound.verb, mode: 'heat', goalX: MOUTH.x, goalZ: MOUTH.z, goalR: 1.6, beat: 0.6 });
  walk.onBeat = (_ok, heat) => {
    r.shake(0.03 + heat * 0.18, 0.4);
    if (heat > 0.3) r.burst('embers', MOUTH, 1.2, 2 + Math.floor(heat * 6));
  };
  /** 밀려나는 중: 남은 초 · 방향 (가마 반대쪽, 단위 벡터) · 직전 위치(속도) */
  const push = new Float64Array(6); // [남은초, dirX, dirZ, lastX, lastZ, seeded]
  const to: Pt = { x: 0, z: 0 }, here: Pt = { x: 0, z: 0 };
  let warned = false;
  const walking = r.kit('bound_walk', walk, {
    at: START,
    opts: {
      mobile: true, speedMul: BOUND_SPEED,
      onTick: (dt, px, pz, st) => {
        const heat = heatAt(px, pz);
        const sp = push[5] && dt > 0 ? Math.hypot(px - push[3], pz - push[4]) / dt : 0;
        push[3] = px; push[4] = pz; push[5] = 1;
        if (push[0] > 0) {
          // 밀려나는 중 (가마 반대쪽, 시작점보다 멀리는 아니게)
          const step = Math.min(push[0], dt) * (BLAST_PUSH / 0.3);
          push[0] -= dt;
          to.x = px + push[1] * step; to.z = pz + push[2] * step;
          if (Math.hypot(to.x - MOUTH.x, to.z - MOUTH.z) <= startD) { r.teleport(to); push[3] = to.x; push[4] = to.z; }
          return;
        }
        blast.tick(dt, heat);
        warnState(st, blast, dt);
        if (blast.warn && !warned) { warned = true; r.sfx('fire_ignite'); }
        if (!blast.warn) warned = false;
        if (blast.peak && !blast.hit) {
          blast.hit = true;
          if (sp > MOVING) {
            // 걷다가 열기를 정면으로 맞았다 — 밀려난다 (실패가 아니라 몇 걸음 물러남)
            blast.strikes++;
            const dx = px - MOUTH.x, dz = pz - MOUTH.z, d = Math.max(0.01, Math.hypot(dx, dz));
            push[0] = 0.3; push[1] = dx / d; push[2] = dz / d;
            st.flash = 'miss'; st.flashT = 0.35;
            r.sfx('fire_burst'); r.sfx('battle_pain_grunt_02'); r.shake(0.3, 0.3);
            here.x = px; here.z = pz; r.burst('embers', here, 1.0, 10);
          } else {
            // 멈춰 서서 버텼다
            st.flash = 'success'; st.flashT = 0.35;
            r.sfx('fire_protection'); r.shake(0.08, 0.2);
          }
        }
      },
    },
    feedback: (o) => { if (o === 'success') r.sfx('fire_burst'); },
    done: () => { /* 가마 앞에 닿음 — 니므롯과의 대면은 상호작용이 연다 */ },
  });
  walking.start();

  PRAYERS.forEach((p, i) => {
    const spec = r.interaction(p.id);
    const at = r.at(p.anchor);
    const kit = r.kit(`pray_hold_${i + 1}`, new BlastPrayer(pray.verb, blast, heatAt(at.x, at.z)), {
      at,
      feedback: (o) => {
        if (o === 'success') { r.sfx('fx_divine_presence'); r.burst('divine_beam_motes', at, 1.8, 14); }
        else { r.sfx('fire_burst'); r.shake(0.2, 0.25); r.burst('embers', at, 1.2, 8); }
      },
      done: () => {
        if (prayed !== i) return;
        prayed = i + 1;
        refresh();
        // 첫 기도 뒤에는 6장의 대답(palace_answer)을 걷는 동안의 대사가 아니라 멈춰 선 자막으로 (걸음은 그동안 멈춘다)
        if (i === 0) r.playLines([...spec.lines, ...r.payoff('palace_answer')], refresh, 'book1_lines_7_palace');
        else r.say(spec.lines);
        // 기도가 끝나면 다음 열기까지 한 주기 (일어서자마자 덮치지 않게)
        blast.arm(heatAt(at.x, at.z), RISE_LEAD);
      },
    });
    r.add(spec.id, at, {
      label: () => (prayed === i ? spec.label : null), goal: () => prayed === i, r: 1.8,
      act: () => { if (prayed === i) kit.start(); },
    });
  });

  r.add(dare.id, MOUTH, {
    label: () => (prayed >= 3 && stage === 0 ? dare.label : null), goal: () => prayed >= 3 && stage === 0, r: 2.2,
    act: () => {
      if (prayed < 3 || stage !== 0) return;
      stage = 1;
      // 걸음은 여기서 끝 (닿기 전에 눌렀어도)
      r.ctx.interactions.get('bound_walk_done')?.act();
      r.playLines(dare.lines, () => { stage = 2; r.playResult(); });
    },
  });
}
