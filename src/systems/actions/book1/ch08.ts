import { SlotPicker } from '../kit/slotPicker';
import { PatrolStealth, type VisionCone } from '../kit/patrolStealth';
import type { Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../../scenes/book1/book1Scenes';
import type { Beat, ChapterSpec } from '../../../data/chapterSpec/schema';
import type { SetPick } from '../pickTypes';
import { availableOptions, choiceById, recordChoice } from '../../../game/choiceLedger';
import { beatStep, beatSteps, registerPreludeHook } from '../../scenes/frame';
import type { Rig, Pt } from './rig';
import { withConeDecals } from './coneDecal';

/**
 * 8장 · 밤중의 탈출. 막간(장막·에서, 현재층): esau_heart_1 선택 — 막간 컷신 안에서 고른다 (registerPreludeHook).
 * 본 무대(우르 밤거리, 아브람): 봇짐 꾸리기(9개 중 6칸 — 물·보리·장막천을 빼면 데라가 다시 묻는다) → pack_keepsake 선택 →
 * 순찰 시야를 피해 그늘에서 그늘로 동문까지 (들키면 직전 그늘로). 아버지 곁에 걷기 — 5장 terah_answer 회수. 동문 → 결과 장면.
 */

// ── 막간 선택 (장 흐름이 막간 단계를 만들 때 부른다 — 이 장의 상호작용이 걸리기 전) ──
let preludeSink: SetPick | null = null;
/** 막간 선택을 기록할 곳 (setupBook1Actions 가 장마다 넘긴다). 없으면 HUD 의 picks(게임 상태와 같은 Map)에 직접 */
export function setPreludeSink(setPick: SetPick | undefined): void { preludeSink = setPick ?? null; }

const HEART = 'esau_heart_1';
/** 갈래의 대사가 들어갈 자막 칸 (가장 긴 갈래만큼). 고른 뒤 채우고, 남는 칸은 곧바로 지나간다 */
function slotStep(): Step & { caption: string } {
  return { caption: '', style: 'narration', hold: 0.01 } as Step & { caption: string };
}
function fill(step: Step & { caption: string }, b: Beat | undefined): void {
  if (!b) return;
  const s = beatStep(b) as Step & { caption: string; style?: string; speaker?: string; src?: string; cite?: string; hold?: number };
  Object.assign(step, s);
}

export function esauHeartPreludeSteps(c: SceneContext, spec: ChapterSpec): Step[] {
  const choice = choiceById(HEART);
  if (!choice) return beatSteps(spec.preludeAfterChoice);
  const hud = c?.hud as (SceneContext['hud'] & { picks?: Map<string, string> }) | undefined;
  const picks = hud?.picks;
  const opts = availableOptions(HEART, (id) => picks?.get(id));
  const most = opts.reduce((m, o) => Math.max(m, o.lines.length), 0);
  const slots: Array<Step & { caption: string }> = [];
  for (let i = 0; i < most; i++) slots.push(slotStep());
  let picked = false;
  const steps: Step[] = [
    {
      do: () => {
        picked = false;
        if (!hud || typeof hud.showChoice !== 'function') { picked = true; return; } // HUD 가 없는 대역: 막간 선택 없이 지나간다
        hud.showChoice(choice.spec.prompt, opts.map((o) => ({ text: o.label })), (i: number) => {
          if (picked) return;
          picked = true;
          const o = opts[i] ?? opts[0];
          const sink: SetPick = preludeSink ?? ((id, tag) => { if (picks && typeof picks.set === 'function') picks.set(id, tag); });
          recordChoice(sink, HEART, o.tag);
          for (let k = 0; k < slots.length; k++) fill(slots[k], o.lines[k]);
        });
      },
    },
    { until: () => picked, skippable: false },
    ...slots,
    ...beatSteps(spec.preludeAfterChoice),
  ];
  return steps;
}
registerPreludeHook(8, esauHeartPreludeSteps);

const PACK_CORRECT = [0, 1, 2]; // 물가죽 · 보리 자루 · 장막천

/**
 * 봇짐에 빠진 것을 데라가 짚는 한 줄 (PACK_CORRECT 순서 — 맨 처음 빠진 것 하나만). 새 문자열 (명세에 없음 — 번역 추가 필요), 30자 이하.
 */
export const PACK_MISSING_LINES: ReadonlyArray<{ speaker: string; text: string; en: string; src: 'story'; style: 'voice' }> = [
  { speaker: '데라', text: '물가죽은 어디 두었느냐? 광야에서 목이 탄다.', en: 'Where is the waterskin? The wilderness will parch us.', src: 'story', style: 'voice' },
  { speaker: '데라', text: '보리 자루가 없구나. 길에서 무얼 먹으려고.', en: 'No sack of barley? What will we eat on the road?', src: 'story', style: 'voice' },
  { speaker: '데라', text: '장막천을 두고 가면 어디서 자려느냐.', en: 'Leave the tent cloth, and where will we sleep?', src: 'story', style: 'voice' },
];

/** 목표 패널 둘째 줄·목표 핀 — 새 문자열 */
export const CH8_TASK_PACK = '봇짐을 꾸리자';
export const CH8_TASK_GATE = '그늘을 따라 동문까지 가자';
export const CH8_PIN_GATE = '동문으로';

/** 봇짐에서 처음 빠진 필수품의 번호 (PACK_CORRECT 안 순서), 다 있으면 -1 */
export function missingPackItem(selected: readonly boolean[]): number {
  for (let i = 0; i < PACK_CORRECT.length; i++) if (!selected[PACK_CORRECT[i]]) return i;
  return -1;
}

/**
 * 순찰 시야 (우르 밤거리). 세 병사의 자리는 무대 앵커(patrolA/patrolB 폴리라인 위의 점)이고, 시야는 길을 향한다:
 *  1) patrolA[1] 큰길 한가운데에서 시작점 쪽(서)을 본다 — 수레 그늘(hideSpots[0])은 시야 밖
 *  2) patrolB[2] 우물 모퉁이에서 큰길(남)을 훑는다 — 장작더미·가림막 그늘은 시야 밖
 *  3) patrolA 끝에서 동문(동)을 훑는다 — 항아리 그늘은 시야 밖
 * 그늘 네 곳은 어떤 시각에도 시야 밖이고, 세 시야가 번갈아 훑으므로 멈춰 서서 틈을 기다려야 지난다 (tests/book1Stages 가 검증).
 * 새 배열은 장 시작 때 한 번만 만든다 (프레임마다 아님).
 */
export function ch8Cones(patrolMid: Pt, wellCorner: Pt, patrolEnd: Pt): VisionCone[] {
  return [
    { x: patrolMid.x, z: patrolMid.z, dir: Math.PI, angle: 0.8, range: 5.0, sweep: 0.6, speed: 0.9 },
    { x: wellCorner.x, z: wellCorner.z, dir: Math.PI / 2, angle: 0.8, range: 4.2, sweep: 0.7, speed: 1.1 },
    { x: patrolEnd.x, z: patrolEnd.z, dir: 0, angle: 0.7, range: 4.6, sweep: 0.6, speed: 0.8 },
  ];
}

export function setupCh8(r: Rig): void {
  const ur = r.ctx.urStage;
  // 이미 부서진 우상과 큰 우상 손의 도끼 (무대는 장마다 새로 지어진다)
  for (const idol of ur?.idols?.smallIdols ?? []) idol.visible = false;
  if (ur?.idols?.axeMesh) ur.idols.axeMesh.visible = true;

  const START = r.at('street_start'), MID = r.at('alley_mid'), PATROL = r.at('patrol'), WELL = r.at('well_square'), GATE = r.at('east_gate'), PEND = r.at('patrol_end');
  const road = r.interaction('terah_road'), spotted = r.interaction('patrol_spotted'), pass = r.interaction('patrol_pass');
  const pack = r.kitSpec('pack_slots'), sneak = r.kitSpec('patrol_stealth');
  /** 0 봇짐 · 1 유품 선택 · 2 순찰 피하기 · 3 결과 */
  let stage = 0;
  let talked = false, passed = false;
  const refresh = (): void => {
    if (stage <= 1) r.goal(CH8_TASK_PACK, 0, 2);
    else r.goal(!talked ? road.goalText : CH8_TASK_GATE, 1, 2);
  };
  refresh();

  // 그늘 (숨는 자리) — 들키면 마지막으로 지난 그늘로 돌아간다
  const shade = ((): Array<{ x: number; z: number; r: number }> => {
    const hs = (ur?.anchors as { hideSpots?: Array<{ x: number; z: number; r: number }> } | undefined)?.hideSpots;
    return Array.isArray(hs) && hs.length ? hs : [{ x: 8.5, z: 5.0, r: 1.2 }, { x: 16.5, z: -0.9, r: 1.2 }, { x: 19.9, z: 6.4, r: 1.3 }, { x: 26.4, z: 5.8, r: 1.3 }];
  })();
  const cones = ch8Cones(PATROL, WELL, PEND);
  const tp = { x: 0, z: 0 };
  const stealth = new PatrolStealth({
    label: sneak.verb, cones, goalX: GATE.x, goalZ: GATE.z, goalRadius: 2.0,
    resetX: START.x, resetZ: START.z,
    onReset: (x, z) => { tp.x = x; tp.z = z; r.teleport(tp); },
  });
  // 들키면 이 kit 가 마지막으로 지난 그늘로 (kit 의 checkpoint — 시작은 출발점)
  const hidden = (px: number, pz: number): boolean => {
    for (let i = 0; i < shade.length; i++) {
      const s = shade[i], dx = px - s.x, dz = pz - s.z;
      if (dx * dx + dz * dz <= s.r * s.r) { stealth.setCheckpoint(s.x, s.z); return true; }
    }
    return false;
  };
  const sneakOpts = withConeDecals(stealth, {
    mobile: true, speedMul: 0.8, hidden,
    onTick: (_dt, px, pz) => {
      if (passed) return;
      const dx = px - WELL.x, dz = pz - WELL.z;
      if (dx * dx + dz * dz < 9) { passed = true; r.ctx.interactions.get(pass.id)?.act(); }
    },
  }, () => r.c?.scene);
  const sneaking = r.kit('patrol_stealth', stealth, {
    at: START,
    opts: sneakOpts,
    feedback: (o) => {
      if (o === 'miss') { r.ctx.interactions.get(spotted.id)?.act(); r.sfx('horn_chase'); r.shake(0.12, 0.2); }
      else r.sfx('wood_door_open');
    },
    done: () => {
      if (stage !== 2) return;
      stage = 3;
      // 아버지와 한 번도 걷지 않았다면, 성문 앞에서 그 말을 듣는다 (5장 terah_answer 회수가 빠지지 않게)
      const before = talked ? [] : [...road.lines, ...r.payoff('terah_answer')];
      talked = true;
      r.playLines(before, () => r.playResult());
    },
  });

  r.add(spotted.id, PATROL, { label: () => null, goal: () => false, act: () => r.say(spotted.lines) });
  r.add(pass.id, WELL, { label: () => null, goal: () => false, act: () => r.say(pass.lines) });

  const bundle = r.kit('pack_slots', new SlotPicker({ label: pack.verb, items: pack.items ?? [], pick: pack.count ?? 6, correct: PACK_CORRECT }), {
    at: START,
    feedback: (o, _i, st) => {
      if (o === 'success') { r.sfx('foley_cloth_rustle'); r.burst('impact_dust', START, 0.5, 8); }
      else {
        // 물·먹을거리·장막천이 빠졌다 — 데라가 빠진 것을 짚는다 (판정 직후, 칸을 비우기 전의 선택을 본다)
        r.sfx('ui_cancel'); r.shake(0.05, 0.12);
        const miss = missingPackItem(st.selected);
        if (miss >= 0) r.say([PACK_MISSING_LINES[miss] as unknown as Beat]);
      }
    },
    done: () => {
      if (stage !== 0) return;
      stage = 1;
      r.choose('pack_keepsake', (o) => {
        r.say(o.lines);
        stage = 2;
        refresh();
        sneaking.start();
      });
    },
  });
  r.add('pack_slots', START, {
    label: () => (stage === 0 ? pack.verb : null), goal: () => stage === 0, r: 1.8,
    act: () => { if (stage === 0) bundle.start(); },
  });

  // 아버지와 이야기한 뒤에는 동문까지 목표 핀 (순찰을 피하는 동안만)
  r.pin('patrol_stealth', GATE, CH8_PIN_GATE, () => stage === 2 && talked && sneaking.running());

  r.add(road.id, MID, {
    label: () => (stage === 2 && !talked ? road.label : null), goal: () => stage === 2 && !talked, r: 2.0,
    act: () => {
      if (stage !== 2 || talked) return;
      talked = true;
      r.say(road.lines);
      // 회수: 데라가 그날 아침(5장 terah_answer)을 돌아본다
      r.say(r.payoff('terah_answer'));
      refresh();
    },
  });
}
