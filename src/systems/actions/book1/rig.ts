import type { Interactable, Interactions } from '../../interaction';
import type { GetPick, SetPick } from '../pickTypes';
import type { Hud } from '../../../ui/hud';
import type { AudioManager } from '../../../audio/audioManager';
import type { ParticleManager } from '../../../renderer/particles';
import type { Cutscene } from '../../cutscene/cutscene';
import type { SceneContext } from '../../scenes/book1/book1Scenes';
import type { UrStage } from '../../../world/stages/ur';
import type { FrameNarrative } from '../../scenes/frame';
import type { Beat, ChapterSpec, ChoiceOption } from '../../../data/chapterSpec/schema';
import type { Kit, KitFeedback, KitOutcome } from '../kit/types';
import { getChapterSpec } from '../../../data/chapterSpec/schema';
import { availableOptions, choiceById, payoffLines, recordChoice } from '../../../game/choiceLedger';
import { beatStep, beatSteps } from '../../scenes/frame';
import { Player } from '../../../entities/player';
import type { Step } from '../../cutscene/cutscene';
import { activeKits, focusBusy, runKit, stopAllKits, stopKit, type KitRunOpts } from './kitDriver';
import { shotMark } from '../../scenes/shotMark';
import * as THREE from 'three';
import { resultSteps } from './scenes';
import { zoomTo } from '../../scenes/book1/sceneKit';
import { noteError } from '../../../core/diagnostics';

/** 1권 액션 모듈이 받는 것 (actionWiring 이 넘겨 줌) */
export interface Book1ActionContext {
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  /** 우르 공방 무대의 세부(우상·배우). 다른 무대면 없다 */
  urStage?: UrStage;
  /** 지금 무대 id */
  stageId?: string;
  /** 현재 장 번호(0부터) */
  chapterIndex?: number;
  getPick?: GetPick;
  setPick?: SetPick;
  /** 액자 시간층 — 명세의 layerShift 자리에서 shift 를 부른다 */
  frame?: FrameNarrative;
  /** 이 장을 마쳤을 때 (장마다 한 번) */
  onBook1Complete: () => void;
}

export interface Pt { x: number; z: number }

const SHOT_NAMES: readonly string[] = ['player', 'target'], SHOT_HERO: readonly string[] = ['player'];

// ── 손맛 소품 조각 (장 논리가 세계 안에 짓는 작은 물체 — 공용 지오메트리·재질이라 치울 때 따로 해제하지 않는다) ──
let unitBox: THREE.BoxGeometry | null = null;
const propMats = new Map<string, THREE.Material>();
/** 공용 재질: lit=false 면 빛을 받지 않는 단색(밤에도 보이는 빛·하늘), overlay 면 늘 맨 위에 그린다(하늘의 해·달) */
export function propMat(color: number, opts: { lit?: boolean; opacity?: number; overlay?: boolean } = {}): THREE.Material {
  const lit = opts.lit ?? true, op = opts.opacity ?? 1, ov = opts.overlay ?? false;
  const k = `${color}:${lit ? 1 : 0}:${op}:${ov ? 1 : 0}`;
  let m = propMats.get(k);
  if (!m) {
    const o = { color, transparent: op < 1 || ov, opacity: op, depthWrite: op >= 1 && !ov, depthTest: !ov, fog: !ov };
    m = lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o);
    propMats.set(k, m);
  }
  return m;
}
/** 상자 하나 (중심 x, 바닥 y, 중심 z, 크기) 를 parent 에 붙인다 */
export function propBox(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh {
  if (!unitBox) unitBox = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Mesh(unitBox, mat);
  m.position.set(x, y + h / 2, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}

/** 무대 세부가 없을 때(테스트 대역 등)의 앵커 — 각 무대 파일의 앵커 값과 같다 */
const FALLBACK: Record<string, Record<string, Pt>> = {
  abraham_tent: {
    spawn: { x: 0.6, z: 4.3 }, entrance: { x: 0, z: 5.5 }, hearth: { x: -2.4, z: -1.0 }, abraham_seat: { x: -2.6, z: -2.6 },
    sand_table: { x: 2.6, z: 0.2 }, sand_tower: { x: 2.6, z: 0.2 },
    sand_slot_shem: { x: 1.9, z: 0.55 }, sand_slot_ham: { x: 2.6, z: -0.35 }, sand_slot_japheth: { x: 3.3, z: 0.55 },
    hanging_pole: { x: 4.7, z: 3.5 }, bow_rack: { x: -5.4, z: 0.95 },
  },
  ur_palace: {
    spawn: { x: 0, z: 1.5 }, plaza: { x: 0, z: 10.5 }, palace_throne: { x: 0, z: -4.2 }, throne_steps: { x: 0, z: -3.6 },
  },
  ur_workshop: {
    spawn: { x: 0, z: 3.2 },
    workbench: { x: -2.4, z: -8.3 }, idol_shelf: { x: -4.4, z: -8.3 }, shop_counter: { x: 0, z: -1.8 },
    roof_west: { x: -2.4, z: -0.8 }, roof_east: { x: 2.4, z: -0.8 }, roof_center: { x: 0, z: -0.8 }, rooftop: { x: 0, z: -0.8 },
    offering_table: { x: 3.2, z: -7.5 }, workshop_corner: { x: 2.0, z: -7.0 }, idol_row: { x: -3.5, z: -8.3 },
    big_idol: { x: 0, z: -8.0 }, big_idol_pedestal: { x: 0, z: -9.2 }, workshop_door: { x: 0, z: -3.0 },
    street_start: { x: 0, z: -2.2 }, alley_mid: { x: 12, z: 3.4 }, patrol: { x: 14, z: 3.6 }, well_square: { x: 20.5, z: 1.6 }, patrol_end: { x: 26, z: 3.8 },
    east_gate: { x: 31.5, z: 3.0 },
  },
  ur_furnace: {
    // 결박된 걸음: 군중 사이 길(|x| < 2.9) 끝에서 가마까지 17 u — 기도 지점 사이가 열기 한 주기보다 길어 걷는 동안 열기가 몰아친다
    spawn: { x: 0, z: 2.0 }, walk_start: { x: 0, z: 17.0 },
    furnace_path_1: { x: 0.8, z: 11.6 }, furnace_path_2: { x: -0.6, z: 7.6 }, furnace_path_3: { x: 0.4, z: 3.8 }, furnace_mouth: { x: 0, z: 0.0 },
    crowd: { x: -4.0, z: 5.0 },
  },
  haran: {
    spawn: { x: 0, z: 3 }, haran_gate: { x: 0, z: -10.2 }, terah_tent: { x: -3, z: 5 }, well: { x: -7.6, z: -3.8 },
    stakes: { x: -0.5, z: 6.9 }, cairn_site: { x: 13.0, z: -0.2 }, stone_pile: { x: 8.6, z: 1.6 },
  },
  esau_field: {
    spawn: { x: -22, z: 24 }, trail_start: { x: -22, z: 24 }, ridge: { x: 8, z: -4 }, thicket: { x: 8.0, z: -5.5 },
    wadi: { x: -4, z: 3 }, hiding_bush: { x: 1.0, z: 3.0 }, exit: { x: 26.5, z: 26 }, encounter: { x: 11.5, z: -10.5 },
  },
  esau_camp: {
    spawn: { x: 0, z: 4.8 }, walk_start: { x: 0, z: 18 }, stew_pot: { x: 0, z: 0.5 },
  },
};

const isPt = (p: unknown): p is Pt => !!p && typeof (p as Pt).x === 'number' && typeof (p as Pt).z === 'number' && Number.isFinite((p as Pt).x) && Number.isFinite((p as Pt).z);

type Details = Record<string, unknown> & { anchors?: Record<string, unknown> };

/** 무대 세부에서 앵커를 찾는다 (없으면 null) */
function fromStage(stageId: string, st: Record<string, unknown> | null, name: string): Pt | null {
  if (!st) return null;
  const pick = (d: unknown, key: string, idx?: number): Pt | null => {
    const a = (d as Details | undefined)?.anchors;
    if (!a) return null;
    let v: unknown = a[key];
    if (idx !== undefined) v = Array.isArray(v) ? v[idx < 0 ? v.length + idx : idx] : undefined;
    return isPt(v) ? { x: v.x, z: v.z } : null;
  };
  if (stageId === 'abraham_tent') {
    const d = st.tentDetails;
    switch (name) {
      case 'abraham_seat': { const s = pick(d, 'abrahamSeat'); return s ? { x: s.x, z: s.z + 1.0 } : null; }
      case 'hearth': return pick(d, 'hearth');
      case 'sand_table': case 'sand_tower': return pick(d, 'sandTable');
      case 'sand_slot_shem': return pick(d, 'figurineSlots', 0);
      case 'sand_slot_ham': return pick(d, 'figurineSlots', 1);
      case 'sand_slot_japheth': return pick(d, 'figurineSlots', 2);
      case 'hanging_pole': return pick(d, 'hangingPole');
      case 'bow_rack': return pick(d, 'bowRack');
      case 'entrance': return pick(d, 'entrance');
    }
  } else if (stageId === 'ur_palace') {
    const d = st.palaceDetails;
    switch (name) {
      case 'plaza': return pick(d, 'plazaCenter');
      case 'palace_throne': return pick(d, 'offeringSpot');
      case 'throne_steps': return pick(d, 'debateSpot');
    }
  } else if (stageId === 'ur_workshop') {
    const d = st.urDetails;
    switch (name) {
      case 'workbench': return pick(d, 'workbench');
      case 'idol_shelf': return pick(d, 'idolShelf');
      case 'idol_row': return pick(d, 'idolRow');
      case 'big_idol': return pick(d, 'bigIdolFront');
      case 'big_idol_pedestal': return pick(d, 'bigIdolPedestal');
      case 'offering_table': return pick(d, 'flourBowl');
      case 'workshop_corner': return pick(d, 'axeRack');
      case 'workshop_door': return pick(d, 'workshopDoor');
      case 'shop_counter': return pick(d, 'customerSpot');
      case 'rooftop': return pick(d, 'rooftop');
      case 'roof_west': return pick(d, 'rooftopSun');
      case 'roof_east': return pick(d, 'rooftopMoon');
      case 'roof_center': return pick(d, 'rooftopStar');
      case 'street_start': return pick(d, 'streetStart');
      case 'east_gate': return pick(d, 'eastGate');
      case 'alley_mid': return pick(d, 'streetRoute', 2);
      case 'patrol': return pick(d, 'patrolA', 1);
      case 'patrol_end': return pick(d, 'patrolA', -1);
      case 'well_square': return pick(d, 'patrolB', 2);
    }
  } else if (stageId === 'haran') {
    const d = st.haranDetails;
    switch (name) {
      case 'haran_gate': return pick(d, 'entrance');
      case 'terah_tent': return pick(d, 'terahFront');
      case 'well': return pick(d, 'wellFront');
      case 'stakes': return pick(d, 'tentStakes', 1);
      case 'cairn_site': return pick(d, 'grave');
      case 'stone_pile': return pick(d, 'stonePile');
    }
  } else if (stageId === 'esau_field') {
    const d = st.esauFieldDetails;
    switch (name) {
      case 'trail_start': return pick(d, 'trail', 0);
      case 'ridge': return pick(d, 'trail', -1);
      case 'thicket': return pick(d, 'ambushBush');
      case 'wadi': return pick(d, 'chasePath', 3);
      case 'hiding_bush': return pick(d, 'hideSpots', 1);
      case 'exit': return pick(d, 'exitToJacob');
      case 'encounter': return pick(d, 'encounter');
    }
  } else if (stageId === 'esau_camp') {
    const d = st.esauCampDetails;
    if (name === 'stew_pot') return pick(d, 'pot');
  }
  return null;
}

/** 대사 패널에서 거둔 줄의 자막 단계 (requeued: 테스트 대역이 같은 줄을 두 번 세지 않게) */
function requeued(speaker: string | null, text: string, src?: Beat['src'], cite?: string): Step {
  const st = beatStep({ speaker: speaker ?? undefined, text, en: '', src: src ?? 'story', cite } as Beat) as Step & { requeued?: boolean };
  st.requeued = true;
  return st;
}

/** 완료된 kit 의 결과열 (이어하기·건너뛰기 재생용 — 입력 시각 없이 결과만) */
const SUCCESS: readonly KitOutcome[] = new Array<KitOutcome>(96).fill('success');

/**
 * kit 판정 하나를 장 진행 기록에 남기는 숨은 상호작용 id (`brick_timing#s` = 성공, `#m` = 빗맞음).
 * 시각 없이 결과만 남기고, 이어하기가 같은 순서로 다시 넣으면 kit 이 그 진행(예: 7/10)으로 돌아온다 (BOOK1_PLAN §6)
 */
export function kitOutcomeId(kitId: string, o: 'success' | 'miss'): string { return `${kitId}#${o === 'success' ? 's' : 'm'}`; }
/** 이어하기 재생에서 판정 하나를 넣을 때 쓰는 한 칸짜리 결과열 (재사용) */
const ONE: KitOutcome[] = ['success'];

/** 줄 끝 "(0/3)" 같은 진행 표시를 뗀다 (진행은 목표 패널의 막대가 보인다) */
function bare(goalText: string): string {
  return goalText.replace(/\s*\(\d+\/\d+\)\s*$/, '');
}

export interface KitHandle {
  readonly id: string;
  /** kit 를 건다. 멈춰 둔(pause) kit 는 그 진행 그대로 다시 건다 */
  start(): void;
  /** 진행은 그대로 두고 자리에서 내린다 (5장: 신상 하나를 부순 뒤 다음 신상까지 걸어간다) */
  pause(): void;
  readonly kit: Kit;
  done(): boolean;
  running(): boolean;
}

export interface AddOpts {
  label: () => string | null;
  act: () => void;
  goal?: () => boolean;
  r?: number;
  height?: number;
}

/**
 * 한 장의 공용 도구: 앵커 위치(고정 객체), 대사, 선택(레지스트리 기록), 회수 대사, kit(구동기·이어하기 기록), 결과 장면·완료(한 번).
 */
export class Rig {
  readonly spec: ChapterSpec;
  readonly stageId: string;
  private readonly pts = new Map<string, Pt>();
  private finishedFlag = false;
  private resultFlag = false;
  private readonly kitsDone = new Set<string>();
  private readonly chosen = new Set<string>();
  /** 숨은 상호작용(kit 완료 기록용)이 서는 자리 — 무대 시작점 (늘 닿을 수 있는 곳) */
  readonly home: Pt;
  /** 이 장이 세운 손맛 소품 (장을 마칠 때 치운다) */
  private readonly props: THREE.Object3D[] = [];

  constructor(readonly ctx: Book1ActionContext, readonly n: number) {
    const spec = getChapterSpec(n);
    if (!spec) throw new Error(`1권 ${n}장 명세 없음`);
    this.spec = spec;
    this.stageId = ctx.stageId ?? spec.stage;
    this.home = this.at('spawn');
    // 앞 장이 끝나지 않고 끊겼으면(장 선택·이어하기) 그 장의 소품·자세가 남아 있을 수 있다 — 같은 무대를 다시 쓰는 장(3·4·5장)에 새지 않게
    const host = this.propHost();
    if (host) for (let i = host.children.length - 1; i >= 0; i--) if (host.children[i].userData?.b1Prop) host.remove(host.children[i]);
    this.player()?.resetAct();
  }

  /** 손맛 소품을 걸 곳 — 지금 무대의 root (없으면 장면) */
  private propHost(): THREE.Object3D | null {
    try {
      const c = this.c as { stageManager?: { stage?: { root?: unknown } }; scene?: unknown } | undefined;
      const root = c?.stageManager?.stage?.root;
      if (root instanceof THREE.Object3D) return root;
      return c?.scene instanceof THREE.Object3D ? c.scene : null;
    } catch (e) { noteError('book1:propHost', e); return null; }
  }

  /**
   * 세계 안의 손맛 소품 (불 위의 고기·떠오르는 해·부서진 신상 조각 등)을 무대에 세운다. 장을 마칠 때 치운다 (keep 이면 무대와 함께 남는다).
   * 판정이 난 순간·장 시작 때만 부를 것 (프레임마다 부르지 말 것)
   */
  prop<T extends THREE.Object3D>(obj: T, keep = false): T {
    const host = this.propHost();
    if (!keep) { obj.userData.b1Prop = true; this.props.push(obj); }
    host?.add(obj);
    return obj;
  }

  /** 샷 표식: 이 장의 대표 조작이 시작되는 순간 (대상 이름은 tools/qa/book1Shots.json 의 player·target) (`chNN_kit`, 주인공 + 대상) — QA 봇이 찍어 구도를 잰다 */
  shot(target: THREE.Object3D | null | undefined, name: string, cut = 'kit'): void {
    const pl = this.player();
    if (!pl) return;
    const id = `ch${String(this.n).padStart(2, '0')}_${cut}`;
    void name;
    shotMark(id, target ? [pl.root, target] : [pl.root], target ? SHOT_NAMES : SHOT_HERO);
  }

  get hud(): Hud { return this.ctx.hud; }
  get c(): SceneContext { return this.ctx.sceneCtx; }
  get finished(): boolean { return this.finishedFlag; }
  get resultStarted(): boolean { return this.resultFlag; }

  pick(id: string): string | undefined { return this.ctx.getPick?.(id); }

  /** 무대 위 위치 이름 → 고정 객체 (프레임마다 새로 만들지 않는다) */
  at(name: string): Pt {
    const hit = this.pts.get(name);
    if (hit) return hit;
    let st: Record<string, unknown> | null = null;
    try {
      const s = (this.c as { stageManager?: { stage?: unknown } } | undefined)?.stageManager?.stage as Record<string, unknown> | undefined;
      if (s && typeof s === 'object' && (s.id === this.stageId || typeof s.id !== 'string')) st = s;
    } catch (e) { noteError('book1:anchor', e); st = null; }
    if (st === null && this.ctx.urStage && this.stageId === 'ur_workshop') st = { urDetails: this.ctx.urStage };
    let p = fromStage(this.stageId, st, name);
    if (!p && name === 'spawn' && st && isPt(st.spawn)) p = { x: (st.spawn as Pt).x, z: (st.spawn as Pt).z };
    if (!p) { const f = FALLBACK[this.stageId]?.[name] ?? FALLBACK[this.stageId]?.spawn ?? { x: 0, z: 0 }; p = { x: f.x, z: f.z }; }
    this.pts.set(name, p);
    return p;
  }

  /** 상호작용 하나 (장이 끝났거나 멈춰 서서 하는 kit 가 도는 동안은 문구를 숨긴다) */
  add(id: string, at: Pt, o: AddOpts): Interactable {
    const it: Interactable = {
      id,
      pos: () => at,
      height: o.height ?? 1.2,
      r: o.r ?? 1.6,
      label: () => (this.finishedFlag || focusBusy() ? null : o.label()),
      goal: () => (o.goal ? o.goal() : true),
      act: () => { if (!this.finishedFlag) o.act(); },
    };
    this.ctx.interactions.add(it);
    return this.ctx.interactions.get(id) ?? it;
  }

  /** 명세의 상호작용 (문구는 명세 label) */
  interaction(id: string): { id: string; label: string; goalText: string; anchor: string; lines: readonly Beat[] } {
    const i = this.spec.interactions.find((x) => x.id === id);
    if (!i) throw new Error(`1권 ${this.n}장 상호작용 ${id} 없음`);
    return i;
  }

  kitSpec(id: string): { id: string; verb: string; items?: string[]; count?: number } {
    const k = this.spec.kit.find((x) => x.id === id);
    if (!k) throw new Error(`1권 ${this.n}장 kit ${id} 없음`);
    return k;
  }

  /** 목표 패널: 장 목표 + 지금 할 일 (+ 진행). 지금 할 일이 장 목표와 같으면 둘째 줄을 두지 않는다 (같은 문장 두 번 금지) */
  goal(text: string, cur?: number, total?: number): void {
    const h = this.hud;
    const task = bare(text);
    h.goal = task === this.spec.goal.ko ? this.spec.goal.ko : `${this.spec.goal.ko}\n▪ ${task}`;
    h.goalProgress = total ? { current: cur ?? 0, total, label: `${cur ?? 0}/${total}` } : null;
    h.goalFlash = 1.0;
  }

  /** 대사 (대사 패널, 앞 대사가 끝난 뒤 차례로). 출처는 데이터로만 */
  say(beats: readonly Beat[] | undefined): void {
    if (!beats) return;
    for (const b of beats) {
      this.hud.toast('b1_line', null, b.speaker ? `${b.speaker}: ${b.text}` : b.text, 0, undefined, true, { src: b.src, cite: b.cite });
    }
  }

  /**
   * 대사 패널에 떠 있거나 차례를 기다리는 대사(say 로 쌓인 것)를 거둬 자막 단계로 바꾼다 — 자막·결과 장면과 겹치지 않게,
   * 빠지지도 않게 (kit 를 빨리 끝내면 쌓인 줄이 결과 자막 위에 겹쳐 떴다). 이미 60% 넘게 읽힌 떠 있는 대사는 그대로 내린다.
   */
  drainLines(): Step[] {
    const out: Step[] = [];
    const h = this.hud as unknown as { activeDialogue?: unknown; dialogueQueue?: unknown };
    if (!h) return out;
    const a = h.activeDialogue as { speaker?: string | null; text?: unknown; age?: number; life?: number; src?: Beat['src']; cite?: string } | null | undefined;
    const q = h.dialogueQueue as Array<{ speaker: string | null; text: string; src?: Beat['src']; cite?: string }> | undefined;
    const isObj = (v: unknown): boolean => !!v && typeof v === 'object' && typeof (v as { text?: unknown }).text === 'string';
    if (isObj(a)) {
      const d = a as { speaker?: string | null; text: string; age?: number; life?: number; src?: Beat['src']; cite?: string };
      const read = (d.age ?? 0) >= (d.life ?? 1) * 0.6;
      if (!read) out.push(requeued(d.speaker ?? null, d.text, d.src, d.cite));
      h.activeDialogue = null;
    }
    if (Array.isArray(q)) {
      for (const e of q) if (e && typeof e.text === 'string') out.push(requeued(e.speaker ?? null, e.text, e.src, e.cite));
      q.length = 0;
    }
    return out;
  }

  /** 컷신 단계를 재생한다 — 그 앞에 쌓인 대사를 먼저 자막으로 (drainLines) */
  play(steps: Step[], then: () => void, tag: string): void {
    const pre = this.drainLines();
    const all = pre.length ? [...pre, ...steps] : steps;
    if (all.length === 0) { then(); return; }
    this.ctx.cutscene.play(all, then, tag);
  }

  /** 대사를 자막(컷신)으로 읽힌 뒤 then (없으면 곧바로) */
  playLines(beats: readonly Beat[] | undefined, then: () => void, tag = `book1_lines_${this.n}`): void {
    this.play(beatSteps(beats), then, tag);
  }

  /**
   * 걸어가는 동안의 목표 핀 (걷기·순찰 kit 가 도는 동안만 — 그 kit 의 도착점에 이름표만 있는 필수 단계).
   * 누르면 아무 일도 없다 (도착하면 kit 가 스스로 끝난다).
   */
  pin(id: string, at: Pt, label: string, active: () => boolean, r = 2.0): Interactable {
    return this.add(`${id}_pin`, at, { label: () => (active() ? label : null), goal: active, act: () => undefined, r });
  }

  /** 앞 장 선택의 회수 대사 (기록된 갈래에 맞는 줄) */
  payoff(choiceId: string): readonly Beat[] { return payoffLines(choiceId, this.n, this.ctx.getPick); }

  /** 명세의 선택을 띄운다 (조건이 맞는 갈래 모두). 고르면 기록하고 then(갈래). 같은 선택은 한 번만 */
  choose(choiceId: string, then: (o: ChoiceOption) => void): void {
    if (this.chosen.has(choiceId)) return;
    const c = choiceById(choiceId);
    const opts = availableOptions(choiceId, this.ctx.getPick);
    if (!c || opts.length === 0) return;
    let picked = false;
    this.hud.showChoice(c.spec.prompt, opts.map((o) => ({ text: o.label })), (i: number) => {
      if (picked || this.chosen.has(choiceId)) return;
      picked = true;
      this.chosen.add(choiceId);
      const o = opts[i] ?? opts[0];
      recordChoice(this.ctx.setPick, choiceId, o.tag);
      then(o);
    });
  }

  /** 선택의 n 번째 갈래 이름 (명세 순서) — 회수 동작을 갈래마다 다르게 할 때 문자열을 코드에 두지 않으려고 */
  optionTag(choiceId: string, index: number): string | undefined { return choiceById(choiceId)?.options[index]?.tag; }

  /** 이 장에서 이미 고른 선택인가 */
  hasChosen(choiceId: string): boolean { return this.chosen.has(choiceId); }

  /**
   * kit 하나를 준비한다. 완료는 숨은 상호작용 `${id}_done` 으로, 도중의 판정(성공·빗맞음)은 `${id}#s`·`${id}#m` 으로 기록되어(장 진행 기록)
   * 이어하기가 결과만 다시 넣는다 — 장 중간에 저장한 kit 진행(7/10 등)도 되살아난다.
   * feedback: 판정 직후 같은 프레임에 효과음·입자 (≤150ms) — 이어하기 재생 때도 불린다(소리·입자는 감싼 쪽이 끈다). done: 끝났을 때 (한 번).
   */
  kit(id: string, kit: Kit, h: { at: Pt; opts?: KitRunOpts; feedback?: KitFeedback; done: () => void }): KitHandle {
    const doneId = `${id}_done`;
    const okId = kitOutcomeId(id, 'success'), missId = kitOutcomeId(id, 'miss');
    let started = false;
    /** 지금 판정을 기록하는 중 (기록용 상호작용이 실제 판정을 다시 넣지 않게) */
    let recording = false;
    // 판정 기록: 실제 플레이에서는 기록만, 이어하기 재생에서는 그 판정을 kit 진행 위에 이어서 넣는다 (피드백 포함 — 장의 단 수 등이 따라온다)
    const replayOne = (o: KitOutcome): void => {
      if (recording || this.kitsDone.has(id) || kit.done) return;
      ONE[0] = o;
      kit.replay(ONE, true);
    };
    this.add(okId, h.at, { label: () => null, goal: () => false, act: () => replayOne('success') });
    this.add(missId, h.at, { label: () => null, goal: () => false, act: () => replayOne('miss') });
    const feedback: KitFeedback = (o, i, st) => {
      if (o === 'success' || o === 'miss') {
        recording = true;
        try { this.ctx.interactions.get(o === 'success' ? okId : missId)?.act(); } finally { recording = false; }
      }
      h.feedback?.(o, i, st);
    };
    const sentinel = this.add(doneId, h.at, {
      label: () => null,
      goal: () => false,
      act: () => {
        if (this.kitsDone.has(id)) return;
        this.kitsDone.add(id);
        stopKit(kit);
        if (!kit.done) { kit.onComplete = null; kit.onFeedback = null; kit.replay(SUCCESS); }
        h.done();
      },
    });
    kit.onFeedback = feedback;
    const onComplete = (): void => { this.ctx.interactions.get(doneId)?.act(); };
    kit.onComplete = onComplete;
    const player = this.player();
    return {
      id,
      kit,
      start: () => {
        if (this.kitsDone.has(id) || this.finishedFlag) return;
        const a = activeKits();
        if (started && kit.running && (a.focus === kit || a.mobile === kit)) return;
        started = true;
        kit.onComplete = onComplete;
        kit.onFeedback = feedback;
        runKit(kit, h.opts ?? {}, { hud: this.hud, player, owner: this.ctx.interactions, sentinel });
      },
      pause: () => { stopKit(kit); },
      done: () => this.kitsDone.has(id),
      running: () => started && !this.kitsDone.has(id) && kit.running,
    };
  }

  /** 장면 컨텍스트의 플레이어 (Player 일 때만 — 테스트 대역이면 null) */
  player(): Player | null {
    const p = this.c?.player as unknown;
    return p instanceof Player ? p : null;
  }

  /** 플레이어를 옮긴다 (Player 가 아니어도 root.position.set 이 있으면 — 테스트 대역이 옮긴 자리를 본다) */
  teleport(p: Pt): void {
    const pl = this.player() ?? (this.c?.player as unknown as { root?: { position?: { set?: (x: number, y: number, z: number) => void } } } | undefined);
    const pos = pl?.root?.position;
    if (pos && typeof pos.set === 'function') pos.set(p.x, 0, p.z);
  }

  /** 효과음 (이어하기 재생 중에는 감싼 audio 가 조용히 넘긴다) */
  sfx(id: string): void { this.ctx.audio.playSfx(id); }

  /** 입자 */
  burst(kind: string, p: Pt, y = 0.8, n = 14): void { this.ctx.particles.emit(kind as never, p.x, y, p.z, n); }

  /** 화면 흔들림 */
  shake(k = 0.25, sec = 0.25): void {
    const r = this.c?.renderer as { shake?: (i: number, d: number) => void } | undefined;
    if (r && typeof r.shake === 'function') r.shake(k, sec);
  }

  /** 결과 장면(WP6)을 재생한 뒤 then (없으면 장을 마친다). 한 번만. lead: 결과 장면 첫 자막으로 먼저 읽힐 대사 */
  playResult(then?: () => void, lead?: readonly Beat[]): void {
    if (this.resultFlag || this.finishedFlag) return;
    this.resultFlag = true;
    const steps = resultSteps(this.n, this.c, this.ctx.getPick);
    // 결과 장면의 첫 단계(무대·인물 배치·첫 카메라)를 먼저 돌리고, 그 구도 안에서 쌓인 대사·lead 를 읽힌다 —
    // 쌓인 대사가 결과 장면 앞에 붙으면 직전 놀이 화면(넓은 고정 구도)에 자막만 여러 장 흘렀다
    const pre = this.drainLines();
    const head = steps.length > 0 && 'do' in steps[0] ? 1 : 0;
    const all = [...steps.slice(0, head), ...this.reframed(pre), ...(lead && lead.length ? beatSteps(lead) : []), ...steps.slice(head)];
    this.ctx.cutscene.play(all, () => { if (then) then(); else this.complete(); }, `book1_result_${this.n}`);
  }

  /**
   * 쌓인 대사가 여러 줄이면 줄마다 같은 초점에서 넓게/가깝게(정수 확대 2) 번갈아 잡아, 고정된 한 구도에 자막만 흐르지 않게 한다.
   * 끝나면 결과 장면이 정한 화각·확대로 되돌린다. 렌더러가 확대를 지원하지 않으면(테스트 대역) 그대로 둔다
   */
  private reframed(lines: Step[]): Step[] {
    if (lines.length < 2) return lines;
    const r = this.c?.renderer as { setZoom?: (z: number) => void; setFraming?: (f: number) => void; viewFraming?: number; camera?: { zoom?: number } } | undefined;
    if (!r || typeof r.setZoom !== 'function' || typeof r.setFraming !== 'function') return lines;
    // [결과 장면 첫 구도의 화각, 확대] — 첫 줄에서 읽어 두고 끝에 그대로 되돌린다
    const base = new Float64Array(2);
    const out: Step[] = [];
    for (let i = 0; i < lines.length; i++) {
      const k = i;
      out.push({ do: () => {
        if (k === 0) { base[0] = typeof r.viewFraming === 'number' ? r.viewFraming : 1; base[1] = r.camera?.zoom ?? 1; }
        const close = k % 2 === 1;
        if (!close) { zoomTo(this.c, base[1]); r.setFraming?.(base[0]); return; }
        // 가깝게: 이미 확대 중이면 화각만 좁히고, 아니면 확대 2 + 화각 1.5배 (보이는 폭 0.75배)
        if (base[1] >= 2) r.setFraming?.(Math.max(1, base[0] * 0.75));
        else { zoomTo(this.c, 2); r.setFraming?.(Math.max(1, base[0] * 1.5)); }
      } });
      out.push(lines[i]);
    }
    out.push({ do: () => { zoomTo(this.c, base[1]); r.setFraming?.(base[0]); } });
    return out;
  }

  /** 장을 마친다 (한 번만): kit 를 모두 내리고, 결과 자리의 층 전환을 하고, 장 흐름에 알린다 */
  complete(): void {
    if (this.finishedFlag) return;
    this.finishedFlag = true;
    stopAllKits();
    const pl = this.player();
    if (pl) { pl.speedMul = 1; pl.resetAct(); }
    for (const o of this.props) o.parent?.remove(o);
    this.props.length = 0;
    const ls = this.spec.layerShift;
    if (ls && ls.at === 'result') this.ctx.frame?.shift(ls.to);
    this.ctx.onBook1Complete();
  }
}
