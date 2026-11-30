import { SlotPicker } from '../kit/slotPicker';
import type { KitInput } from '../kit/types';
import { PatrolStealth, type VisionCone } from '../kit/patrolStealth';
import type { Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../../scenes/book1/book1Scenes';
import type { Beat, ChapterSpec } from '../../../data/chapterSpec/schema';
import type { SetPick } from '../pickTypes';
import { availableOptions, choiceById, recordChoice } from '../../../game/choiceLedger';
import { beatStep, beatSteps, registerPreludeHook } from '../../scenes/frame';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { withConeDecals } from './coneDecal';

/**
 * 8장 · 밤중의 탈출. 막간(장막·에서, 현재층): esau_heart_1 선택 — 막간 컷신 안에서 고른다 (registerPreludeHook).
 * 본 무대(우르 밤거리, 아브람): 봇짐 꾸리기(9개 중 6칸 — 물·보리·장막천을 빼면 데라가 다시 묻는다) → 유품(pack_keepsake)은 봇짐에 넣은
 * 가족의 물건에서 (하나면 그것, 둘 이상이면 그중 고르기, 없으면 셋 중 고르기) · 왕의 신상을 넣으면 데라가 놀라고 시야가 빨리 찬다 →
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
 * 순찰 시야 (우르 밤거리) — 무대 앵커(동문까지의 길 streetRoute·그늘 hideSpots)에서 만든다 (무대 배치가 바뀌어도 따라간다):
 *  파수꾼은 길 위의 꺾인 점에 서서, 들어오는 길(앞 구간)을 거꾸로 내려다본다 — 들어오는 구간이 긴 꺾인 점 셋 (동률이면 뒤쪽).
 *  훑기(sweep)가 반각보다 작아 길 한가운데는 늘 시야 안 → 길만 따라 걸으면 반드시 들킨다.
 *  사거리는 앞 구간 길이(+0.5, 최대 CONE_MAX_RANGE)이되, 어떤 훑기 각도에서도 그늘이 시야에 들지 않게 줄인다 → 그늘에서는 늘 쉴 수 있다.
 *  길 가장자리는 훑기에 따라 열렸다 닫혔다 하므로, 그늘에서 틈을 보고 옆으로 돌아 지나간다 (tests/book1Stages 가 검증).
 * 새 배열은 장 시작 때 한 번만 만든다 (프레임마다 아님).
 */
export const CONE_ANGLE = 0.7, CONE_SWEEP = 0.3, CONE_SPEED = 0.8, CONE_MAX_RANGE = 6;
export function ch8Cones(route: readonly Pt[], hides: ReadonlyArray<{ x: number; z: number; r: number }>, guards = 3): VisionCone[] {
  // 들어오는 구간이 긴 꺾인 점 (첫 점·끝 점 제외 — 출발점과 동문 바로 앞에는 서지 않는다)
  const idx: number[] = [];
  for (let j = 2; j < route.length - 1; j++) idx.push(j);
  const seg = (j: number): number => Math.hypot(route[j].x - route[j - 1].x, route[j].z - route[j - 1].z);
  idx.sort((a, b) => (seg(b) - seg(a)) || (b - a));
  const pick = idx.slice(0, guards).sort((a, b) => a - b);
  const half = CONE_ANGLE / 2;
  return pick.map((j) => {
    const p = route[j], q = route[j - 1];
    const dir = Math.atan2(q.z - p.z, q.x - p.x);
    let range = Math.min(CONE_MAX_RANGE, seg(j) + 0.5);
    for (const h of hides) {
      const d = Math.hypot(h.x - p.x, h.z - p.z);
      let da = Math.atan2(h.z - p.z, h.x - p.x) - dir;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const pad = Math.asin(Math.min(1, (h.r * 0.6) / Math.max(d, 0.01)));
      if (Math.abs(da) - pad <= half + CONE_SWEEP) range = Math.min(range, d - h.r * 0.6 - 0.1);
    }
    return { x: p.x, z: p.z, dir, angle: CONE_ANGLE, range: Math.max(1.5, range), sweep: CONE_SWEEP, speed: CONE_SPEED };
  });
}

/** 데라와 이야기하는 그늘: 길 가운데쯤(alley_mid)에서 가장 가까운 그늘 — 서서 두 줄을 읽는 동안 들키지 않는다 */
export function terahShade<T extends { x: number; z: number; r: number }>(mid: Pt, hides: readonly T[]): T {
  let best = hides[0], bd = Infinity;
  for (const h of hides) { const d = Math.hypot(h.x - mid.x, h.z - mid.z); if (d < bd) { bd = d; best = h; } }
  return best;
}

/** 봇짐 확정 직전에 넣은 물건을 알린다 (장 진행 기록에 판정보다 먼저 남게 — 이어하기가 같은 봇짐을 되살린다) */
class PackPicker extends SlotPicker {
  beforeConfirm: ((selected: readonly boolean[]) => void) | null = null;
  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (this.full && (input.confirm || input.press || input.pick === s.items.length)) this.beforeConfirm?.(s.selected);
    super.step(dt, input);
  }
}

/** 왕의 신상을 넣었을 때 데라의 한 줄 — 새 문자열 (30자 이하). 이 갈래에서는 순찰 시야가 빨리 찬다 (금빛이 횃불에 번쩍인다) */
export const PACK_IDOL_LINE = { speaker: '데라', text: '왕의 신상이라니! 금빛이 횃불에 번쩍일 게다.', en: "The king's idol? Its gold will flash in the torchlight!", src: 'story', style: 'voice' } as const;
/** 가족의 물건을 둘 이상 넣었을 때의 물음 — 새 문자열 */
export const PACK_FAMILY_PROMPT = '봇짐이 무겁다. 가족의 물건은 하나만.';
export const PACK_IDOL = '왕의 신상';
/** 신상을 넣었을 때 순찰 시야가 차는 속도 (기본 0.9) */
export const IDOL_FILL_RATE = 1.2;
/**
 * 들킨 결과가 장면을 바꾼다: 들킬 때마다 파수꾼의 경계가 한 단계 오른다 (최대 2) — 훑는 속도가 빨라지고(단계마다 +30%),
 * 시야가 빨리 차며(단계마다 +0.2/s), 부채꼴이 붉어지고 횃불이 커진다. 다른 그늘에 무사히 닿을 때마다 한 단계 누그러진다.
 * 그늘은 어떤 훑기 각도에서도 시야 밖이라(ch8Cones) 공정성은 그대로다.
 */
export const ALERT_MAX = 2, ALERT_SPEED = 0.3, ALERT_FILL = 0.2;
/** 들켰을 때 위젯 안내 줄 — 새 문자열 */
export const CH8_ALERT_NOTICE = '파수꾼의 경계가 높아졌다';

/**
 * 봇짐에 넣은 가족의 물건 → 유품 선택(pack_keepsake): 하나면 그것이 유품 (묻지 않는다 — 1지선다 금지), 둘 이상이면 넣은 것 중에서 묻고,
 * 하나도 없으면 셋 중에서 묻는다. 돌려주는 값: 묻지 않고 정해진 갈래의 tag, 또는 물을 갈래 tag 목록.
 */
export function keepsakeFromPack(items: readonly string[], packed: ArrayLike<number>, tags: readonly string[]): { auto: string | null; ask: string[] } {
  const inPack = tags.filter((t) => { const k = items.indexOf(t); return k >= 0 && !!packed[k]; });
  if (inPack.length === 1) return { auto: inPack[0], ask: [] };
  return { auto: null, ask: inPack.length >= 2 ? inPack : tags.slice() };
}

export function setupCh8(r: Rig): void {
  const ur = r.ctx.urStage;
  // 이미 부서진 우상과 큰 우상 손의 도끼 (무대는 장마다 새로 지어진다)
  for (const idol of ur?.idols?.smallIdols ?? []) idol.visible = false;
  if (ur?.idols?.axeMesh) ur.idols.axeMesh.visible = true;

  const START = r.at('street_start'), MID = r.at('alley_mid'), PATROL = r.at('patrol'), WELL = r.at('well_square'), GATE = r.at('east_gate');
  const road = r.interaction('terah_road'), spotted = r.interaction('patrol_spotted'), pass = r.interaction('patrol_pass');
  const pack = r.kitSpec('pack_slots'), sneak = r.kitSpec('patrol_stealth');
  const items = pack.items ?? [];
  /** 0 봇짐 · 1 유품 선택 · 2 순찰 피하기 · 3 결과 */
  let stage = 0;
  let talked = false, passed = false;
  const refresh = (): void => {
    if (stage <= 1) r.goal(CH8_TASK_PACK, 0, 2);
    else r.goal(!talked ? road.goalText : CH8_TASK_GATE, 1, 2);
  };
  refresh();

  // 그늘 (숨는 자리) — 들키면 마지막으로 지난 그늘로 돌아간다
  const anchors = ur?.anchors as { hideSpots?: Array<{ x: number; z: number; r: number }>; streetRoute?: Pt[] } | undefined;
  const shade = Array.isArray(anchors?.hideSpots) && anchors!.hideSpots.length ? anchors!.hideSpots : FALLBACK_SHADE;
  const route = Array.isArray(anchors?.streetRoute) && anchors!.streetRoute.length >= 4 ? anchors!.streetRoute : [START, MID, WELL, GATE];
  const cones = ch8Cones(route, shade);
  // 데라와 이야기하는 자리: 길 가운데쯤의 그늘 (서서 읽는 동안 시야 밖)
  const TALK = terahShade(MID, shade);
  const talkAt: Pt = { x: TALK.x, z: TALK.z };
  const tp = { x: 0, z: 0 };
  const stealthCfg = {
    label: sneak.verb, cones, goalX: GATE.x, goalZ: GATE.z, goalRadius: 2.0,
    resetX: START.x, resetZ: START.z, fillRate: 0.9,
    onReset: (x: number, z: number): void => { tp.x = x; tp.z = z; r.teleport(tp); },
  };
  const stealth = new PatrolStealth(stealthCfg);
  const pl = r.player();
  // 파수꾼 경계 (들킨 결과): 원뿔마다 처음 훑기 속도, 지금 단계, 경계가 오르기 전의 시야 차는 속도(신상이면 IDOL_FILL_RATE)
  const baseSpeed = cones.map((c) => c.speed ?? 1);
  let alert = 0, fillBase = stealthCfg.fillRate;
  const applyAlert = (n: number): void => {
    alert = Math.max(0, Math.min(ALERT_MAX, n));
    for (let i = 0; i < cones.length; i++) cones[i].speed = baseSpeed[i] * (1 + ALERT_SPEED * alert);
    stealthCfg.fillRate = fillBase + ALERT_FILL * alert;
    sneakOpts.decals()?.setLevel(alert);
  };
  /** 마지막으로 머문 그늘 번호 (다른 그늘에 닿으면 경계가 한 단계 누그러진다) · 지금 웅크렸나 */
  let lastShade = -1, crouched = false;
  // 들키면 이 kit 가 마지막으로 지난 그늘로 (kit 의 checkpoint — 시작은 출발점). 그늘 안에서는 웅크린다
  const hidden = (px: number, pz: number): boolean => {
    let inShade = -1;
    for (let i = 0; i < shade.length && inShade < 0; i++) {
      const s = shade[i], dx = px - s.x, dz = pz - s.z;
      if (dx * dx + dz * dz <= s.r * s.r) { stealth.setCheckpoint(s.x, s.z); inShade = i; }
    }
    if (inShade >= 0 && inShade !== lastShade) {
      if (lastShade >= 0 && alert > 0) { applyAlert(alert - 1); r.sfx('bush_rustle'); }
      lastShade = inShade;
    }
    const want = inShade >= 0;
    if (want !== crouched) { crouched = want; pl?.setPose(want ? 'crouch' : null); }
    return want;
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
    feedback: (o, _i, st) => {
      if (o === 'miss') {
        // 들켰다 — 횃불이 이쪽을 향하고 경계가 오른다 (훑기가 빨라지고 시야가 빨리 찬다). 직전 그늘로 물러선다
        r.ctx.interactions.get(spotted.id)?.act(); r.sfx('horn_chase'); r.sfx('battle_shout'); r.shake(0.12, 0.2);
        pl?.playAction('recoil');
        applyAlert(alert + 1);
        st.notice = CH8_ALERT_NOTICE; st.noticeT = 2.0;
      } else { r.sfx('wood_door_open'); pl?.setPose(null); }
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

  // ── 봇짐 → 유품 ──
  // 확정하려는 순간의 봇짐 (장 진행 기록: pack_clear 뒤 넣은 물건마다 pack_has_k — 판정보다 먼저 남아 이어하기가 같은 봇짐을 되살린다)
  const packed = new Uint8Array(items.length);
  r.add('pack_clear', START, { label: () => null, goal: () => false, act: () => { packed.fill(0); } });
  for (let k = 0; k < items.length; k++) r.add(`pack_has_${k}`, START, { label: () => null, goal: () => false, act: () => { packed[k] = 1; } });
  const picker = new PackPicker({ label: pack.verb, items, pick: pack.count ?? 6, correct: PACK_CORRECT });
  picker.beforeConfirm = (sel) => {
    r.ctx.interactions.get('pack_clear')?.act();
    for (let k = 0; k < sel.length; k++) if (sel[k]) r.ctx.interactions.get(`pack_has_${k}`)?.act();
  };
  const beginSneak = (lines: readonly Beat[]): void => {
    r.say(lines);
    stage = 2;
    refresh();
    // 꾸린 봇짐을 지고 나선다
    pl?.setPose(null); pl?.setCarry('bundle');
    sneaking.start();
    // 행동 샷: 주인공과 앞의 파수꾼 (시야 장식은 kit 가 걸릴 때 지어진다)
    kitShot(8, r.player(), sneakOpts.decals()?.guards[0], 'patrol');
  };
  /** 유품을 정한다: 넣은 가족의 물건이 하나면 그것 (묻지 않음), 둘 이상이면 그중에서, 없으면 셋 중에서 */
  const chooseKeepsake = (): void => {
    const choice = choiceById('pack_keepsake');
    const all = availableOptions('pack_keepsake', r.ctx.getPick);
    if (!choice || all.length === 0) { beginSneak([]); return; }
    const plan = keepsakeFromPack(items, packed, all.map((o) => o.tag));
    if (plan.auto) {
      const o = all.find((x) => x.tag === plan.auto)!;
      recordChoice(r.ctx.setPick, 'pack_keepsake', o.tag);
      beginSneak(o.lines);
      return;
    }
    const opts = all.filter((o) => plan.ask.includes(o.tag));
    if (opts.length === all.length) { r.choose('pack_keepsake', (o) => beginSneak(o.lines)); return; }
    let picked = false;
    r.hud.showChoice(PACK_FAMILY_PROMPT, opts.map((o) => ({ text: o.label })), (i: number) => {
      if (picked) return;
      picked = true;
      const o = opts[i] ?? opts[0];
      recordChoice(r.ctx.setPick, 'pack_keepsake', o.tag);
      beginSneak(o.lines);
    });
  };
  const idolAt = items.indexOf(PACK_IDOL);
  const bundle = r.kit('pack_slots', picker, {
    at: START,
    feedback: (o, _i, st) => {
      if (o === 'success') { r.sfx('foley_cloth_rustle'); r.sfx('foley_rope_tie'); r.burst('impact_dust', START, 0.5, 8); pl?.playAction('pull'); }
      else {
        // 물·먹을거리·장막천이 빠졌다 — 데라가 봇짐을 다시 푼다 (판정 직후, 칸을 비우기 전의 선택을 본다)
        r.sfx('wood_chest_open'); r.shake(0.05, 0.12); pl?.playAction('recoil');
        const miss = missingPackItem(st.selected);
        if (miss >= 0) r.say([PACK_MISSING_LINES[miss] as unknown as Beat]);
      }
    },
    done: () => {
      if (stage !== 0) return;
      stage = 1;
      // 왕의 신상을 넣었다 — 데라가 놀라고, 순찰 시야가 빨리 찬다 (금빛이 횃불에 번쩍인다)
      if (idolAt >= 0 && packed[idolAt]) {
        stealthCfg.fillRate = fillBase = IDOL_FILL_RATE;
        r.say([PACK_IDOL_LINE as unknown as Beat]);
        r.sfx('foley_bracelet_gold');
      }
      chooseKeepsake();
    },
  });
  r.add('pack_slots', START, {
    label: () => (stage === 0 ? pack.verb : null), goal: () => stage === 0, r: 1.8,
    act: () => { if (stage === 0) { pl?.setPose('crouch'); bundle.start(); } },
  });

  // 아버지와 이야기한 뒤에는 동문까지 목표 핀 (순찰을 피하는 동안만)
  r.pin('patrol_stealth', GATE, CH8_PIN_GATE, () => stage === 2 && talked && sneaking.running());

  // 아버지 곁: 길 가운데쯤의 그늘에서 (서서 두 줄을 읽는 동안 시야 밖). 그늘 안에 들어서야 닿는다
  r.add(road.id, talkAt, {
    label: () => (stage === 2 && !talked ? road.label : null), goal: () => stage === 2 && !talked, r: Math.max(1.0, TALK.r + 0.2),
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

/** 무대 세부가 없을 때(테스트 대역)의 그늘 — ur.ts hideSpots 와 같은 값 */
const FALLBACK_SHADE: Array<{ x: number; z: number; r: number }> = [{ x: 8.5, z: 5.0, r: 1.2 }, { x: 16.5, z: -0.9, r: 1.2 }, { x: 19.9, z: 6.4, r: 1.3 }, { x: 26.4, z: 5.8, r: 1.3 }];
