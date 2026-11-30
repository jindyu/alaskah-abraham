import { TimingBar } from '../kit/timingBar';
import { ChargeSwing } from '../kit/chargeSwing';
import { KeepBand } from '../kit/keepBand';
import type { Rig } from './rig';
import { tower } from './scenes';

/**
 * 1장 · 바벨탑 (장막 모래판, 전설 → 결과 뒤 현재). 「자, 벽돌을 만들어 견고히 굽자」(창 11:3) — 세 단계를 손으로:
 *  1) 빚기(충전 ×3): 진흙을 틀에 눌러 담고 금빛에서 뗀다 — 덜 누르면 부서지고, 너무 누르면 틀 밖으로 비어져 나온다.
 *  2) 굽기(지키기, 풀무질): 톡톡 눌러 풀무로 바람을 넣어 가마 불을 금빛 안에 지킨다 — 치솟으면 벽돌이 갈라져 굽던 시간을 조금 잃는다.
 *  3) 쌓기(타이밍 ×10): 단이 오를수록 금빛 구간이 좁아지고, 벽돌을 꼭대기까지 올리는 데 더 오래 걸린다
 *     (전해오는 이야기 — 탑이 너무 높아 벽돌 하나를 올리는 데 오래 걸렸다). 3·5·7·10단에서 군중·니므롯의 말
 *     (명세의 tier_* — 숨은 상호작용으로 기록), 10단에서 탑에 금이 가며 무너진다 → 결과 장면 → 현재층으로 (layerShift.at = result).
 */
const TIERS = [3, 5, 7, 10];
const LEVELS = 10;
const MOULDS = 3;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH1_TASK_MOULD = '진흙을 틀에 눌러 벽돌을 빚자';
export const CH1_TASK_BAKE = '가마 불을 지켜 벽돌을 굽자';
/** 벽돌을 꼭대기까지 올리는 시간(초): 첫 단 · 단마다 더해지는 시간 */
export const LIFT_BASE = 0.45, LIFT_PER_TIER = 0.1;

export function setupCh1(r: Rig): void {
  const c = r.c;
  const TOWER = r.at('sand_tower');
  const brick = r.kitSpec('brick_timing'), mould = r.kitSpec('mould_bricks'), bake = r.kitSpec('bake_bricks');
  const first = r.interaction('tier_3');
  let level = 0, moulded = 0;
  let stage = 0; // 0 빚기 · 1 굽기 · 2 쌓기 · 3 결과
  const refresh = (): void => {
    if (stage === 0) r.goal(CH1_TASK_MOULD, moulded, MOULDS);
    else if (stage === 1) r.goal(CH1_TASK_BAKE);
    else r.goal(level >= LEVELS - 1 ? r.interaction('tier_10').goalText : first.goalText, level, LEVELS);
  };
  tower(c, 0);
  refresh();

  // 단마다의 말 (플레이어가 직접 누르지 않는 자리 — 탑이 그 단에 닿으면 불린다)
  for (const n of TIERS) {
    const spec = r.interaction(`tier_${n}`);
    r.add(spec.id, TOWER, { label: () => null, goal: () => false, act: () => r.say(spec.lines) });
  }
  const tierAct = (n: number): void => { r.ctx.interactions.get(`tier_${n}`)?.act(); };

  // 1) 빚기: 눌러 진흙을 다져 넣고 금빛에서 뗀다
  const press = r.kit('mould_bricks', new ChargeSwing({ label: mould.verb, steps: MOULDS, zoneStart: 0.62, zoneEnd: 0.84, fillTime: 1.4 }), {
    at: TOWER,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_cloth_rustle'); r.burst('impact_dust', TOWER, 0.3, 8); return; }
      moulded++;
      r.sfx('foley_jar_place');
      r.burst('impact_dust', TOWER, 0.25, 6);
      refresh();
    },
    done: () => { if (stage === 0) { stage = 1; moulded = MOULDS; refresh(); } },
  });
  r.add('mould_bricks', TOWER, {
    label: () => (stage === 0 ? mould.verb : null), goal: () => stage === 0, r: 1.9,
    act: () => { if (stage === 0) press.start(); },
  });

  // 2) 굽기: 풀무질(톡톡)로 가마 불을 금빛 안에 (치솟으면 벽돌이 갈라진다)
  const tk = new Float64Array(1);
  const kiln = r.kit('bake_bricks', new KeepBand({ label: bake.verb, need: 5, tap: 0.13, fall: 0.28, zoneStart: 0.5, zoneEnd: 0.78, gust: 0.22, gustRate: 2.4 }), {
    at: TOWER,
    opts: {
      onTick: (dt, _x, _z, s) => {
        tk[0] += dt;
        if (tk[0] < 0.25 || s.marker <= 0.1) return;
        tk[0] = 0;
        r.burst('embers', TOWER, 0.4, 1 + Math.floor(s.marker * 4));
      },
    },
    feedback: (o) => {
      if (o !== 'success') { r.sfx('tower_crack'); r.burst('collapse_dust', TOWER, 0.4, 8); r.shake(0.08, 0.15); return; }
      r.sfx('kindling_fire');
      r.burst('embers', TOWER, 0.6, 20);
    },
    done: () => { if (stage === 1) { stage = 2; refresh(); } },
  });
  r.add('bake_bricks', TOWER, {
    label: () => (stage === 1 ? bake.verb : null), goal: () => stage === 1, r: 1.9,
    act: () => { if (stage === 1) kiln.start(); },
  });

  // 3) 쌓기
  const bar = new TimingBar({ label: brick.verb, steps: LEVELS, zoneStart: 0.36, zoneEnd: 0.64, period: 1.3, settle: LIFT_BASE });
  const kit = r.kit('brick_timing', bar, {
    at: TOWER,
    feedback: (o, _i, s) => {
      if (o === 'success') {
        level++;
        // 단이 오를수록 구간이 좁아지고 (가운데는 그대로), 다음 벽돌을 올리는 데 더 오래 걸린다
        const mid = (s.zoneStart + s.zoneEnd) / 2, half = Math.max(0.06, (s.zoneEnd - s.zoneStart) / 2 - 0.012);
        s.zoneStart = mid - half; s.zoneEnd = mid + half;
        bar.setSettle(LIFT_BASE + level * LIFT_PER_TIER);
        if (level >= LEVELS) {
          tower(c, LEVELS, true);
          r.sfx('tower_crack');
          r.sfx('crowd_language_confusion');
          r.burst('collapse_dust', TOWER, 0.8, 30);
          r.shake(0.35, 0.45);
        } else {
          tower(c, level);
          r.sfx('stone_altar_stack');
          r.burst('impact_dust', TOWER, 0.3 + level * 0.08, 6);
          if (level === 3 || level === 5 || level === 7) r.sfx('crowd_cheer');
        }
        if (TIERS.includes(level)) tierAct(level);
        refresh();
      } else {
        // 빗맞음: 벽돌이 비뚤어져 모래가 흘러내린다 — 같은 단을 바로 다시
        r.sfx('foley_cloth_rustle');
        r.burst('impact_dust', TOWER, 0.3, 10);
        r.shake(0.06, 0.12);
      }
    },
    done: () => {
      if (stage !== 2) return;
      stage = 3;
      level = LEVELS;
      tower(c, LEVELS, true);
      refresh();
      r.playResult();
    },
  });
  r.add('brick_timing', TOWER, {
    label: () => (stage === 2 ? brick.verb : null), goal: () => stage === 2, r: 1.9,
    act: () => { if (stage === 2) kit.start(); },
  });
}
