import { ChargeSwing } from '../kit/chargeSwing';
import { TimingBar } from '../kit/timingBar';
import { KeepBand } from '../kit/keepBand';
import type { Rig } from './rig';
import { keepsake, terahDeathSteps } from './scenes';
import { beatSteps } from '../../scenes/frame';

/**
 * 9장 · 하란 (아브람). 아버지 곁에 서기 → 물 긷기(두레박 끌어올리기 — 충전 ×2) → 장막 치기: 말뚝(망치 박자 4번 — 금빛에 맞춰 내리치는 타이밍 판정,
 * 한 번 칠 때마다 망치를 다시 든다) → 줄 당겨 기둥 세우기(지키기 — 줄의 팽팽함을 금빛 안에, 너무 당기면 말뚝이 뽑힌다) → 세월 →
 * 아버지의 장막(데라의 죽음 — 장면 쪽 createTerahDeathSteps, 없으면 명세 대사) →
 * 돌무지 장례(돌 일곱 개를 세 번에 나눠 날라 — 3·2·2 — 무덤 터에서 금빛에 맞춰 하나씩 맞물려 쌓기) — 다 쌓으면 8장 pack_keepsake 회수(고른 물건이 무덤 곁에 놓이고 갈래마다 다른 한 줄·소리) →
 * 언덕 위 부르심 → haran_depart 선택(2권이 읽는 두 갈래) → 결과 장면.
 */
const STONES = 7;
/** 한 번에 나르는 돌 수 (세 번 날라 일곱 돌) */
export const CAIRN_LOADS: readonly number[] = [3, 2, 2];
/** t 번째 나르기까지 쌓인 돌 수 */
function loadedBefore(t: number): number { let n = 0; for (let i = 0; i < t && i < CAIRN_LOADS.length; i++) n += CAIRN_LOADS[i]; return n; }
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH9_TASK_WATER = '우물에서 물을 긷자';
export const CH9_TASK_STAKES = '망치 박자에 맞춰 말뚝을 박자';
export const CH9_TASK_ROPES = '줄을 당겨 장막 기둥을 세우자';

export function setupCh9(r: Rig): void {
  const c = r.c;
  const GATE = r.at('haran_gate'), WELL = r.at('well'), STAKES = r.at('stakes'), TENT = r.at('terah_tent');
  const GRAVE = r.at('cairn_site'), PILE = r.at('stone_pile');
  const name = r.interaction('terah_name'), years = r.interaction('years_pass'), death = r.interaction('terah_death'), call = r.interaction('the_call');
  const water = r.kitSpec('draw_water'), stakes = r.kitSpec('drive_stakes'), cairn = r.kitSpec('cairn_stones'), ropes = r.kitSpec('tent_ropes');
  /** 0 아버지 곁 · 1 물 · 2 말뚝 · 3 줄 · 4 세월 · 5 죽음 · 6 돌무지 · 7 부르심 · 8 결과 */
  let stage = 0;
  /** 쌓은 돌 · 지금 든 돌 · 몇 번째 나르기 */
  let stones = 0, carrying = 0, trip = 0;
  const goals = [name.goalText, CH9_TASK_WATER, CH9_TASK_STAKES, CH9_TASK_ROPES, years.goalText, death.goalText, cairn.verb, call.goalText, call.goalText];
  const refresh = (): void => { if (stage === 6) r.goal(goals[6], stones, STONES); else r.goal(goals[stage], Math.min(stage, 7), 7); };
  refresh();

  r.add(name.id, GATE, {
    label: () => (stage === 0 ? name.label : null), goal: () => stage === 0, r: 2.0,
    act: () => { if (stage !== 0) return; stage = 1; r.say(name.lines); refresh(); },
  });

  const draw = r.kit('draw_water', new ChargeSwing({ label: water.verb, steps: 2, zoneStart: 0.6, zoneEnd: 0.84, fillTime: 1.4, settle: 0.5 }), {
    at: WELL,
    // 두레박 끌어올리기 (충전 ×2): 길게 눌러 줄을 감고 금빛에서 손을 바꿔 쥔다 — 늦으면 줄이 미끄러져 물이 쏟아진다
    feedback: (o) => {
      if (o !== 'success') { r.sfx('water_pour'); r.burst('miracle_dew', WELL, 0.5, 4); return; }
      r.sfx('water_draw'); r.burst('miracle_dew', WELL, 0.8, 12);
    },
    done: () => { if (stage === 1) { stage = 2; refresh(); } },
  });
  r.add('draw_water', WELL, {
    label: () => (stage === 1 ? water.verb : null), goal: () => stage === 1, r: 1.8,
    act: () => { if (stage === 1) draw.start(); },
  });

  // 망치 박자: 왕복하는 표식이 금빛일 때 내리친다 (말뚝 4개). 빗맞으면 망치가 튕기고 같은 말뚝을 다시
  let driven = 0;
  const hammer = r.kit('drive_stakes', new TimingBar({ label: stakes.verb, steps: 4, zoneStart: 0.38, zoneEnd: 0.62, period: 1.1, settle: 0.5 }), {
    at: STAKES,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('wood_chest_close'); r.burst('impact_dust', STAKES, 0.4, 3); return; }
      driven++;
      r.sfx(driven >= 4 ? 'wood_stack_logs' : 'stone_altar_stack');
      r.burst('impact_dust', STAKES, 0.2, 6);
      r.shake(0.06, 0.1);
    },
    done: () => { if (stage === 2) { stage = 3; refresh(); } },
  });
  r.add('drive_stakes', STAKES, {
    label: () => (stage === 2 ? stakes.verb : null), goal: () => stage === 2, r: 1.8,
    act: () => { if (stage === 2) hammer.start(); },
  });

  // 줄 당겨 기둥 세우기: 톡톡 누를 때마다 손을 번갈아 줄을 당겨 팽팽해지고, 가만두면 늦춰진다. 바람이 장막천을 흔든다 — 팽팽함을 금빛 안에 지켜 기둥이 선다.
  // 끝까지 당기면 말뚝이 뽑혀(miss) 세운 만큼을 조금 잃는다
  const tk = new Float64Array(1);
  const pull = r.kit('tent_ropes', new KeepBand({ label: ropes.verb, need: 3.2, tap: 0.12, fall: 0.3, zoneStart: 0.48, zoneEnd: 0.76, gust: 0.22, gustRate: 1.9 }), {
    at: STAKES,
    opts: {
      onTick: (dt, _x, _z, st) => {
        tk[0] += dt;
        if (tk[0] < 0.6 || st.marker < 0.48) return;
        tk[0] = 0;
        r.sfx('foley_rope_tie');
      },
    },
    feedback: (o) => {
      if (o !== 'success') { r.sfx('wood_chest_close'); r.burst('impact_dust', STAKES, 0.3, 8); r.shake(0.08, 0.15); return; }
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', STAKES, 1.2, 12);
    },
    done: () => { if (stage === 3) { stage = 4; refresh(); } },
  });
  r.add('tent_ropes', STAKES, {
    label: () => (stage === 3 ? ropes.verb : null), goal: () => stage === 3, r: 1.8,
    act: () => { if (stage === 3) pull.start(); },
  });

  r.add(years.id, TENT, {
    label: () => (stage === 4 ? years.label : null), goal: () => stage === 4, r: 1.8,
    act: () => { if (stage !== 4) return; stage = 5; r.playLines(years.lines, refresh); refresh(); },
  });
  r.add(death.id, TENT, {
    label: () => (stage === 5 ? death.label : null), goal: () => stage === 5, r: 1.8,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      // 데라의 죽음: 장면 쪽 연출(createTerahDeathSteps — 매장 소리도 장면이 낸다). 실패하면 명세 대사를 자막으로
      r.play(terahDeathSteps(c, r.ctx.getPick) ?? beatSteps(death.lines), refresh, 'book1_terah_death_9');
      refresh();
    },
  });

  // 돌무지: 돌 더미에서 한 아름(3·2·2) 들고 → 무덤 터에서 하나씩 맞물려 쌓기 (금빛에서 E — 빗맞으면 돌이 미끄러져 그 돌을 다시). 일곱 돌
  const keepsakeDone = (): void => {
    stage = 7;
    // 회수: 8장에서 고른 가족의 물건이 무덤 곁에 놓인다 — 갈래마다 다른 소품·소리·한 줄
    const tag = r.pick('pack_keepsake');
    keepsake(c, tag, GRAVE.x - 1.1, GRAVE.z + 1.0);
    if (tag === r.optionTag('pack_keepsake', 0)) r.sfx('foley_cloth_rustle');
    else if (tag === r.optionTag('pack_keepsake', 1)) r.sfx('stone_tomb_roll');
    else if (tag) r.sfx('camel_bells');
    if (tag) r.burst('glory_sparkles', GRAVE, 0.5, 14);
    refresh();
    // 회수 한 줄은 무덤 앞에 멈춰 선 자막으로
    r.playLines(r.payoff('pack_keepsake'), refresh, 'book1_lines_9_keepsake');
  };
  const stack = CAIRN_LOADS.map((load, t) => r.kit(`cairn_stones_${t + 1}`, new TimingBar({ label: cairn.verb, steps: load, zoneStart: 0.36, zoneEnd: 0.64, period: 1.2, settle: 0.45 }), {
    at: GRAVE,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('stone_tomb_roll'); r.burst('impact_dust', GRAVE, 0.3, 4); r.shake(0.04, 0.1); return; }
      stones = Math.min(STONES, stones + 1);
      r.sfx('stone_altar_stack');
      r.burst('impact_dust', GRAVE, 0.4 + stones * 0.05, 10);
      r.shake(0.05, 0.1);
      refresh();
    },
    done: () => {
      if (stage !== 6 || trip !== t) return;
      stones = loadedBefore(t + 1); // 이어하기(결과만 재생)에서도 같은 단 수
      carrying = 0;
      trip = t + 1;
      if (stones >= STONES) { keepsakeDone(); return; }
      refresh();
    },
  }));
  r.add('cairn_take', PILE, {
    label: () => (stage === 6 && carrying === 0 ? cairn.verb : null), goal: () => stage === 6 && carrying === 0, r: 1.9,
    act: () => {
      if (stage !== 6 || carrying > 0 || trip >= CAIRN_LOADS.length) return;
      carrying = CAIRN_LOADS[trip];
      r.sfx('foley_cloth_rustle');
      r.sfx('stone_altar_stack');
      r.burst('impact_dust', PILE, 0.3, 4 + carrying * 2);
      refresh();
    },
  });
  r.add('cairn_stones', GRAVE, {
    label: () => (stage === 6 && carrying > 0 ? cairn.verb : null), goal: () => stage === 6 && carrying > 0, r: 2.0,
    act: () => {
      if (stage !== 6 || carrying === 0) return;
      stack[trip].start();
    },
  });

  r.add(call.id, GRAVE, {
    label: () => (stage === 7 ? call.label : null), goal: () => stage === 7, r: 2.0,
    act: () => {
      if (stage !== 7) return;
      stage = 8;
      r.playLines(call.lines, () => r.choose('haran_depart', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
