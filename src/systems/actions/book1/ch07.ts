import * as THREE from 'three';
import { KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome } from '../kit/types';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { propBox } from './rig';
import { WalkKit } from './walkKits';

/**
 * 7장 · 풀무불 (아브람). 대표 조작 하나 — **열기를 견디며 기도하는 결박된 걸음**.
 * 결박된 걸음(속도 35%, 군중 사이 17 u) 내내, 길 위 세 지점에서 무릎 꿇고 기도(길게 누르기 ×3, 각 3초).
 *  · 기도하지 않고는 다음 기도 지점을 넘지 못한다 — 넘어서려 하면 열기의 벽에 떠밀려 비틀거리며 물러난다 (우회 차단).
 *    세 번 기도하기 전에는 가마 앞에 닿아도 걸음이 끝나지 않는다 (WalkKit gate).
 * 가마 열기가 숨처럼 몰아친다 (HeatBlast): 붉은 경고(「열기! 멈춰라」)와 날아드는 불똥 뒤 열기가 덮치는 순간 —
 *  · 걷는 중이면 가마 반대쪽으로 2.4m 떠밀리고 비틀거리며 잠깐 걸음을 못 뗀다 (miss) — 멈춰 서서 버티면 그대로.
 *  · 기도 중(누르고 있음)이면 무릎 꿇은 몸이 열기에 꺾이고 기도가 끊긴다 (게이지가 40%로, miss) — 열기 사이에 기도한다. 다시 (3초 안).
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
export const BLAST_WARN = 0.8, BLAST_PEAK = 0.35, BLAST_PUSH = 2.4;
/** 떠밀리는 데 걸리는 초 · 떠밀린 뒤 비틀거리며 걸음을 못 떼는 초 */
export const PUSH_SECONDS = 0.4, STUN_SECONDS = 0.7;
/** 기도하지 않고 기도 지점을 넘어서려 할 때의 알림 (위젯 안내 줄 — 새 문자열) */
export const HEAT_WALL = '기도 없이는 더 나아갈 수 없다';
/** 기도 지점을 이만큼(u) 넘어서면 열기의 벽이 떠민다 · 떠밀려 서는 자리(기도 지점 바깥 u) */
const WALL_SLACK = 0.6, WALL_BACK = 0.9;
/**
 * 기도가 다 차는 초 · 기도를 시작할 때 첫 열기까지(주기의 배) · 기도를 마치고 일어선 뒤 첫 열기까지(주기의 배).
 * 기도 한 번이 열기 한 주기보다 길어 기도 중에 한 번은 열기가 덮치고(경고 때 손을 떼야 한다),
 * 다음 기도 지점까지 걷는 동안에도 한 번은 덮친다(경고 때 멈춰 서야 한다) — 열기 장치가 실제로 일어난다
 */
export const PRAYER_SECONDS = 3.0, PRAYER_LEAD = 0.55, RISE_LEAD = 0.6;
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
  /** 기도 지점마다 가마까지의 거리 (열기의 벽 — 기도하지 않고는 넘지 못한다) */
  const stationD = PRAYERS.map((p) => { const a = r.at(p.anchor); return Math.hypot(a.x - MOUTH.x, a.z - MOUTH.z); });
  const pl = r.player();

  // 결박된 걸음: 가까울수록 열기(흔들림·불똥). 열기가 덮칠 때 걷고 있으면 떠밀린다. 세 번 기도하기 전에는 끝나지 않는다
  const walk = new WalkKit({ label: bound.verb, mode: 'heat', goalX: MOUTH.x, goalZ: MOUTH.z, goalR: 1.6, beat: 0.6, gate: () => prayed >= 3 });
  walk.onBeat = (_ok, heat) => {
    r.shake(0.03 + heat * 0.18, 0.4);
    if (heat > 0.3) r.burst('embers', MOUTH, 1.2, 2 + Math.floor(heat * 6));
  };
  /** [떠밀리는 남은 초, dirX, dirZ, 직전 x, 직전 z, 직전 자리 있음, 비틀거리는 남은 초, 떠밀릴 거리] */
  const push = new Float64Array(8);
  const to: Pt = { x: 0, z: 0 }, here: Pt = { x: 0, z: 0 };
  let warned = false;
  const walkOpts = {
    mobile: true, speedMul: BOUND_SPEED,
    onTick: (dt: number, px: number, pz: number, st: Parameters<NonNullable<import('./kitDriver').KitRunOpts['onTick']>>[3]): void => {
      const heat = heatAt(px, pz);
      const sp = push[5] && dt > 0 ? Math.hypot(px - push[3], pz - push[4]) / dt : 0;
      push[3] = px; push[4] = pz; push[5] = 1;
      if (push[0] > 0) {
        // 떠밀리는 중 (가마 반대쪽, 시작점보다 멀리는 아니게)
        const step = Math.min(push[0], dt) * (push[7] / PUSH_SECONDS);
        push[0] -= dt;
        to.x = px + push[1] * step; to.z = pz + push[2] * step;
        if (Math.hypot(to.x - MOUTH.x, to.z - MOUTH.z) <= startD) { r.teleport(to); push[3] = to.x; push[4] = to.z; }
        if (push[0] <= 0) push[5] = 0; // 옮긴 자리에서 속도를 새로 잰다 (옮김이 걸음으로 읽히지 않게)
        return;
      }
      if (push[6] > 0) {
        // 비틀거리며 걸음을 못 뗀다
        push[6] -= dt;
        walkOpts.speedMul = push[6] > 0 ? 0 : BOUND_SPEED;
      }
      const dx = px - MOUTH.x, dz = pz - MOUTH.z, d = Math.max(0.01, Math.hypot(dx, dz));
      const shove = (dist: number): void => {
        push[0] = PUSH_SECONDS; push[1] = dx / d; push[2] = dz / d; push[7] = dist; push[6] = STUN_SECONDS;
        walkOpts.speedMul = 0;
        st.flash = 'miss'; st.flashT = 0.35;
        pl?.playAction('stumble');
        r.sfx('fire_burst'); r.sfx('battle_pain_grunt_02'); r.shake(0.32, 0.35);
        here.x = px; here.z = pz; r.burst('embers', here, 1.0, 14); r.burst('furnace_smoke', here, 0.6, 6);
      };
      // 열기의 벽: 기도하지 않고 다음 기도 지점을 넘어서려 한다 — 떠밀려 기도 지점 바깥으로
      if (prayed < 3 && sp > MOVING && d < stationD[prayed] - WALL_SLACK) {
        st.notice = HEAT_WALL; st.noticeT = 1.6;
        shove(stationD[prayed] + WALL_BACK - d);
        return;
      }
      blast.tick(dt, heat);
      warnState(st, blast, dt);
      if (blast.warn && !warned) {
        warned = true; r.sfx('fire_ignite');
        // 열기가 몰려온다: 가마에서 주인공 쪽으로 불똥이 날아든다
        here.x = px - (dx / d) * 0.8; here.z = pz - (dz / d) * 0.8; r.burst('embers', here, 1.1, 8);
      }
      if (!blast.warn) warned = false;
      if (blast.peak && !blast.hit) {
        blast.hit = true;
        if (sp > MOVING) {
          // 걷다가 열기를 정면으로 맞았다 — 떠밀리고 비틀거린다 (실패가 아니라 몇 걸음 물러남)
          blast.strikes++;
          shove(BLAST_PUSH);
        } else {
          // 멈춰 서서 버텼다 — 몸을 웅크려 열기를 받는다
          st.flash = 'success'; st.flashT = 0.35;
          pl?.playAction('recoil');
          r.sfx('fire_protection'); r.shake(0.08, 0.2);
        }
      }
    },
  };
  const walking = r.kit('bound_walk', walk, {
    at: START,
    opts: walkOpts,
    feedback: (o) => { if (o === 'success') r.sfx('fire_burst'); },
    done: () => { /* 가마 앞에 닿음 — 니므롯과의 대면은 상호작용이 연다 */ },
  });
  walking.start();
  // 행동 샷: 결박된 주인공과 가마·군중 (걷는 내내 같은 컷)
  const fd = (r.c as { stageManager?: { stage?: { furnaceDetails?: { furnace?: { group?: THREE.Object3D } } } } } | undefined)?.stageManager?.stage?.furnaceDetails;

  // 샷 검사용 가마 입구 상자 (가마 묶음은 굴뚝·연기까지 커서 화면을 넘는다 — 불이 보이는 입구만, 그리지 않는다)
  const mouthProbe = r.prop(propBox(new THREE.Group(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), MOUTH.x, 0, MOUTH.z - 0.6, 3.2, 2.6, 1.2));
  mouthProbe.name = 'b1_furnace_mouth_probe';

  PRAYERS.forEach((p, i) => {
    const spec = r.interaction(p.id);
    const at = r.at(p.anchor);
    const kit = r.kit(`pray_hold_${i + 1}`, new BlastPrayer(pray.verb, blast, heatAt(at.x, at.z)), {
      at,
      opts: {
        onStart: () => { pl?.faceTo(MOUTH.x, MOUTH.z); pl?.setPose('pray'); if (i === 0) kitShot(7, pl, fd?.furnace?.group ? mouthProbe : null, 'furnace'); },
        onStop: () => { pl?.setPose(null); },
        onTick: (_dt, _x, _z, st) => { if (st.noticeT > 0 && st.notice === HEAT_WARN && !warned) { warned = true; r.burst('embers', at, 1.0, 6); } else if (st.noticeT <= 0) warned = false; },
      },
      feedback: (o) => {
        if (o === 'success') { r.sfx('fx_covenant_chime'); r.burst('divine_beam_motes', at, 1.8, 14); }
        else {
          // 열기가 무릎 꿇은 몸을 꺾는다 — 기도가 끊긴다
          pl?.playAction('recoil');
          r.sfx('fire_burst'); r.sfx('battle_pain_grunt_01'); r.shake(0.22, 0.28); r.burst('embers', at, 1.2, 12);
        }
      },
      done: () => {
        pl?.setPose(null);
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
