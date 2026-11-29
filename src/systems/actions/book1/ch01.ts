import { TimingBar } from '../kit/timingBar';
import type { Rig } from './rig';
import { tower } from './scenes';

/**
 * 1장 · 바벨탑 (장막 모래판, 전설 → 결과 뒤 현재). 박자 맞춰 벽돌 10단 (타이밍 바):
 * 단이 오를수록 금빛 구간이 좁아진다. 3·5·7·10단에서 군중·니므롯의 말 (명세의 tier_* — 숨은 상호작용으로 기록),
 * 10단에서 탑에 금이 가며 무너진다 → 결과 장면 → 현재층으로 (layerShift.at = result).
 */
const TIERS = [3, 5, 7, 10];
const LEVELS = 10;

export function setupCh1(r: Rig): void {
  const c = r.c;
  const TOWER = r.at('sand_tower');
  const brick = r.kitSpec('brick_timing');
  const first = r.interaction('tier_3');
  let level = 0;
  let stage = 0; // 0 쌓기 · 1 결과
  const refresh = (): void => r.goal(level >= LEVELS - 1 ? r.interaction('tier_10').goalText : first.goalText, level, LEVELS);
  tower(c, 0);
  refresh();

  // 단마다의 말 (플레이어가 직접 누르지 않는 자리 — 탑이 그 단에 닿으면 불린다)
  for (const n of TIERS) {
    const spec = r.interaction(`tier_${n}`);
    r.add(spec.id, TOWER, { label: () => null, goal: () => false, act: () => r.say(spec.lines) });
  }
  const tierAct = (n: number): void => { r.ctx.interactions.get(`tier_${n}`)?.act(); };

  const bar = new TimingBar({ label: brick.verb, steps: LEVELS, zoneStart: 0.36, zoneEnd: 0.64, period: 1.3 });
  const kit = r.kit('brick_timing', bar, {
    at: TOWER,
    feedback: (o, _i, s) => {
      if (o === 'success') {
        level++;
        // 단이 오를수록 구간이 좁아진다 (가운데는 그대로)
        const mid = (s.zoneStart + s.zoneEnd) / 2, half = Math.max(0.06, (s.zoneEnd - s.zoneStart) / 2 - 0.012);
        s.zoneStart = mid - half; s.zoneEnd = mid + half;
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
      if (stage !== 0) return;
      stage = 1;
      level = LEVELS;
      tower(c, LEVELS, true);
      refresh();
      r.playResult();
    },
  });
  r.add('brick_timing', TOWER, {
    label: () => (stage === 0 ? brick.verb : null), goal: () => stage === 0, r: 1.9,
    act: () => { if (stage === 0) kit.start(); },
  });
}
