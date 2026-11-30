/**
 * 1권 장 논리 테스트 공용 하네스 (메모리에서 장을 끝까지 플레이한다).
 * HUD·컷신·오디오·입자는 기록만 하는 대역, 무대는 진짜 StageManager 무대(앵커·충돌), kit 는 진짜 구동기(tickBook1Kits)에 입력을 넣어 푼다.
 */
import * as THREE from 'three';
import { StageManager, type StageId, type StageInfo } from '../src/world/stageManager';
import { Interactions, isGoal } from '../src/systems/interaction';
import { setupBook1Actions, BOOK1_CHAPTER_STAGES } from '../src/systems/actions/book1Actions';
import { activeKits, kitKey, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
import { Player } from '../src/entities/player';
import { PatrolStealth } from '../src/systems/actions/kit/patrolStealth';
import { TrackBand } from '../src/systems/actions/kit/trackBand';
import { WalkKit } from '../src/systems/actions/book1/walkKits';
import { HEAT_WARN } from '../src/systems/actions/book1/ch07';
import type { Kit } from '../src/systems/actions/kit/types';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';

export function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}

export interface Played {
  /** 대사 패널(토스트)·자막(컷신)으로 나온 모든 줄 (화자: 본문 또는 본문) */
  lines: string[];
  sfx: string[];
  particles: string[];
  shakes: number;
  choices: Array<{ prompt: string; options: string[]; picked: number }>;
  cutTags: string[];
  completed: number;
  frameShifts: string[];
  kitsSeen: Set<Kit>;
  /** kit 판정 바로 그 틱에 효과음이 났나 (판정 수, 그중 같은 틱 효과음 수) */
  judged: number; judgedWithSfx: number;
  /** 컷신이 시작될 때 대사 패널에 남아 있던 줄 수 (떠 있는 것 + 차례 기다림) — 결과 자막과 겹침 검사 */
  pendingAtCut: Array<{ tag: string; pending: number }>;
  /** 장 논리가 플레이어를 옮긴 자리 (들켜서 되돌아감 등) */
  teleports: Array<{ x: number; z: number }>;
}

let sm: StageManager | null = null;
export function stageManager(): StageManager {
  if (!sm) sm = new StageManager(new THREE.Scene());
  return sm;
}

export type Policy = (choiceId: string, n: number) => number;
const PROMPT_IDS = new Map<string, string>(CHOICE_LEDGER.map((c) => [c.spec.prompt, c.id]));

export interface Setup {
  interactions: Interactions;
  played: Played;
  stage: StageInfo;
  hud: any;
  picks: Map<string, string>;
  /** 장면 컨텍스트의 scene (시야 장식 등이 붙는 곳) */
  scene: THREE.Scene;
}

/** 장 하나를 세운다 (무대를 새로 불러오고 장 논리를 건다) */
export function setupChapter(ch: number, picks: Map<string, string>, policy: Policy = () => 0, opt: { player?: unknown } = {}): Setup {
  stopAllKits();
  const stage = stageManager().loadStage(BOOK1_CHAPTER_STAGES[ch] as StageId);
  const played: Played = { lines: [], sfx: [], particles: [], shakes: 0, choices: [], cutTags: [], completed: 0, frameShifts: [], kitsSeen: new Set(), judged: 0, judgedWithSfx: 0, pendingAtCut: [], teleports: [] };
  const dialogueQueue: Array<{ speaker: string | null; text: string }> = [];
  const store: Record<string | symbol, unknown> = {
    picks,
    minigame: null,
    // 대사 패널: 떠 있는 대사는 시간이 흐르지 않는 대역이라 사라지지 않는다 — 다음 줄은 차례를 기다린다 (Hud.toast queue 와 같은 규칙)
    activeDialogue: null,
    dialogueQueue,
    toast(_k: string, _i: unknown, text: string, _c?: number, _l?: number, queue?: boolean) {
      played.lines.push(text);
      if (!queue) return;
      if (store.activeDialogue || dialogueQueue.length) dialogueQueue.push({ speaker: null, text });
      else store.activeDialogue = { speaker: null, text, age: 0, life: 3 };
    },
    showDialogue(sp: string | null, text: string) { played.lines.push(sp ? `${sp}: ${text}` : text); },
    celebrate() {}, unlockCodex() { return true; },
    showChoice(prompt: string, opts: Array<{ text: string }>, cb: (i: number) => void) {
      const id = PROMPT_IDS.get(prompt) ?? prompt;
      const i = Math.max(0, Math.min(opts.length - 1, policy(id, opts.length)));
      played.choices.push({ prompt, options: opts.map((o) => o.text), picked: i });
      cb(i);
    },
  };
  const hud = new Proxy(store, { get: (t, p) => (p in t ? t[p] : universal()), set: (t, p, v) => { t[p] = v; return true; } });
  const audio = new Proxy({ playSfx: (id: string) => { played.sfx.push(id); } } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
  const particles = { emit: (k: string) => { played.particles.push(k); } };
  const cutscene = {
    running: false,
    play(steps: Array<Record<string, any>>, onDone?: () => void, tag?: string) {
      played.cutTags.push(tag ?? '');
      played.pendingAtCut.push({ tag: tag ?? '', pending: dialogueQueue.length + (store.activeDialogue ? 1 : 0) });
      for (const s of steps) {
        if (s.requeued) continue; // 대사 패널에서 거둔 줄 — 이미 셌다
        if (typeof s.caption === 'string' && s.caption) played.lines.push(s.speaker ? `${s.speaker}: ${s.caption}` : s.caption);
      }
      onDone?.();
    },
  };
  const scene = new THREE.Scene();
  const sceneCtx = new Proxy({
    stageManager: stageManager(), hud, audio, particles, scene,
    renderer: { shake: () => { played.shakes++; } },
    player: opt.player ?? { root: { position: { x: 0, y: 0, z: 0, set(x: number, _y: number, z: number) { played.teleports.push({ x, z }); } }, visible: true } },
    setCameraFocus: () => undefined,
  } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
  const frame = { shift: (to: string) => { played.frameShifts.push(to); return true; } };
  const interactions = new Interactions();
  setupBook1Actions({
    interactions, hud, audio: audio as any, particles: particles as any, cutscene: cutscene as any, sceneCtx: sceneCtx as any,
    urStage: stage.urDetails, stageId: stage.id, chapterIndex: ch, frame: frame as any,
    getPick: (id) => picks.get(id), setPick: (id, t) => { picks.set(id, t); },
    onBook1Complete: () => { played.completed++; },
  });
  return { interactions, played, stage, hud, picks, scene };
}

const DT = 1 / 30;

/** 모의 플레이 시간 계기 (보고서가 장마다 0 으로 되돌린다): kit = 서서 하는 kit 틱 · walk = 움직인 시간 · wait = 서서 기다린 시간(경고·은신·숨 고르기·고쳐 들기) · presses = kit 키 새로 누름 */
export const simMeter = { kit: 0, walk: 0, wait: 0, presses: 0 };
const heldKeys = new Set<string>();
function key(code: string, down: boolean): void {
  const hold = code === 'KeyE' || code === 'Space'; // 숫자·Enter 는 누를 때마다 한 번
  if (down) { if (!hold || !heldKeys.has(code)) simMeter.presses++; if (hold) heldKeys.add(code); } else heldKeys.delete(code);
  kitKey(code, down);
}
export function resetSimMeter(): void { simMeter.kit = 0; simMeter.walk = 0; simMeter.wait = 0; simMeter.presses = 0; heldKeys.clear(); }

/**
 * 지금 도는 kit 하나를 입력으로 푼다. missFirst 면 일부러 한 번 빗맞힌 뒤 푼다. 판정마다 같은 틱의 효과음을 센다.
 * pickSec 이 있으면 사람 속도 모의: 카드·순서·고르기 입력마다 그만큼 생각한 뒤 누르고, 기도(hold)는 열기 경고 동안 손을 뗀다
 */
export function solveKit(s: Setup, kit: Kit, mobile: boolean, missFirst = false, pickSec = 0, at?: { x: number; z: number }): void {
  const st = kit.state;
  s.played.kitsSeen.add(kit);
  const cfg = (kit as unknown as { c?: { goalX: number; goalZ: number } }).c;
  // 서서 하는 kit 의 틱에도 플레이어 자리를 넘긴다 (뒤에 걸린 걷기 kit 가 (0,0) 을 도착으로 잘못 보지 않게 — 7장 가마 입구가 (0,0))
  let px = at ? at.x : 0, pz = at ? at.z : 0;
  if (mobile && cfg) { px = cfg.goalX; pz = cfg.goalZ; }
  let missed = !missFirst;
  const wasFeedback = kit.onFeedback;
  kit.onFeedback = (o, i, state) => {
    s.played.judged++;
    const n = s.played.sfx.length;
    wasFeedback?.(o, i, state);
    if (s.played.sfx.length > n) s.played.judgedWithSfx++;
  };
  const tk = (): void => { simMeter.kit += DT; tickBook1Kits(DT, px, pz, false); };
  const think = (): void => { for (let i = 0, n = Math.round(pickSec / DT); i < n && kit.running; i++) tk(); };
  tickBook1Kits(DT, px, pz, false); // 무장 틱 (kit 를 건 E 누름은 버려진다)
  let lastTap = -99;
  const slotted = (): boolean => { const a = activeKits(); return a.focus === kit || a.mobile === kit; };
  for (let f = 0; f < 4000 && !kit.done && kit.running && slotted(); f++) {
    switch (st.kind) {
      case 'timing': {
        const inZone = st.marker >= st.zoneStart && st.marker <= st.zoneEnd;
        // 판정 뒤 쉬는 중(settle)에는 누르지 않는다 — 누름이 판정되지 않는다
        if ((kit as unknown as { settling?: boolean }).settling) break;
        if (!missed && !inZone && st.marker > 0.02 && st.marker < st.zoneStart - 0.1) { key('KeyE', true); key('KeyE', false); missed = true; }
        else if (missed && inZone) { key('KeyE', true); key('KeyE', false); }
        break;
      }
      case 'charge': {
        if (st.progress >= (st.zoneStart + st.zoneEnd) / 2 || (!missed && st.progress >= 0.3)) { key('KeyE', false); if (!missed) missed = true; }
        else key('KeyE', true);
        break;
      }
      case 'hold':
        // 열기 경고(7장) 동안은 손을 뗀다 (경고 중 누르고 있으면 끊긴다) — 사람 모의에서만
        if (pickSec > 0 && st.noticeT > 0 && st.notice === HEAT_WARN) key('KeyE', false); else key('KeyE', true);
        break;
      case 'sequence':
        // 뒤섞인 낱말 kit(12장 네 동사)는 지금 차례의 자리(correctIndex)를, 아니면 커서 자리를 누른다
        if (st.items.length > 0) {
          const ci = (kit as unknown as { correctIndex?: number }).correctIndex;
          think(); key(`Digit${Math.min(9, (typeof ci === 'number' ? ci : st.cursor) + 1)}`, true);
        }
        else { think(); key('KeyE', true); key('KeyE', false); }
        break;
      case 'slots': {
        think();
        // 정답이 있는 칸 고르기(10장 화살)는 정답을 (갈래 B 는 처음 한 번 틀린 것 하나를 섞어) 고른다
        const correct = (kit as unknown as { correct?: number[] | null }).correct;
        if (correct && correct.length === st.steps) {
          if (st.step >= st.steps) { key('Enter', true); missed = true; break; }
          let want = -1;
          if (!missed && st.step === st.steps - 1) { for (let i = 0; i < st.items.length && want < 0; i++) if (!correct.includes(i) && !st.selected[i]) want = i; }
          for (let i = 0; i < correct.length && want < 0; i++) if (!st.selected[correct[i]]) want = correct[i];
          key(`Digit${want + 1}`, true);
        } else if (st.step < st.steps) key(`Digit${st.step + 1}`, true);
        else key('Enter', true);
        break;
      }
      case 'cards': {
        const right = (kit as unknown as { correctIndex: number }).correctIndex;
        think();
        if (!missed) { key(`Digit${right === 0 ? 2 : 1}`, true); missed = true; } // 일부러 틀린 카드 한 번
        else key(`Digit${right + 1}`, true);
        break;
      }
      case 'rhythm': {
        // 짧게: 누르고 다음 틱에 뗌 · 길게: 다 찰 때까지 누름 (박자 사이 쉼은 짧게)
        const long = st.longs[st.cursor];
        if (!missed) { key('KeyE', true); if (f % 30 === 29) { key('KeyE', false); } if (st.flash === 'miss') missed = true; break; }
        if (long) key('KeyE', true);
        else if (f % 2 === 0) key('KeyE', true); else key('KeyE', false);
        break;
      }
      case 'keep': {
        // 지키기: 일부러 한 번 넘친 뒤(갈래 B), 구간 가운데를 기준으로 눌렀다 뗀다 (사람이 게이지를 보며 손을 조절)
        // 시선 따라가기(TrackBand)는 대상을 한 번 찾아 조금 지켜본 뒤에야 놓칠 수 있다 — 그때까지는 따라간다
        const tracking = kit instanceof TrackBand && st.progress < 0.2;
        if (!missed && tracking && st.flash === 'miss') missed = true;
        if (!missed && !tracking) {
          if (st.tap) { if (heldKeys.has('KeyE')) key('KeyE', false); else key('KeyE', true); } else key('KeyE', true);
          if (st.flash === 'miss') { missed = true; key('KeyE', false); }
          break;
        }
        const mid = (st.zoneStart + st.zoneEnd) / 2;
        if (st.tap) {
          // 톡톡: 게이지가 가운데 아래로 내려오면 한 번 (사람 손 빠르기 — 누름 사이 0.2초 이상)
          if (heldKeys.has('KeyE')) key('KeyE', false);
          else if (st.marker < mid - 0.06 && f - lastTap >= 6) { key('KeyE', true); lastTap = f; }
          break;
        }
        if (st.marker < mid - 0.04) key('KeyE', true); else if (st.marker > mid + 0.02) key('KeyE', false);
        break;
      }
      case 'stealth': break;
    }
    tk();
  }
  key('KeyE', false);
  tickBook1Kits(DT, px, pz, false);
}

// ───────────────────────── 걷기 모의 (사람 속도) ─────────────────────────

type Pt = { x: number; z: number };
const WALK_SPEED = 3.6;
/** 상호작용에 닿았다고 보는 거리 (반경보다 보수적으로 가까이) */
const REACH = 0.85;
/** 서서 기다리기 상한(초) — 넘으면 그냥 질러 간다 */
const WAIT_CAP = 20;
const DASH_SEC = 3;
/** 틈을 보고 한 번에 걷는 길이 상한(초) */
const HORIZON = 12;
/** 그것도 안 열리면 조금씩 (초) */
const CREEP = 1.5;
type Hide = Pt & { r: number };

/**
 * 모의 플레이어: Player 인 척하는 대역 (rig 가 속도 배율을 주고 teleport 로 옮긴 자리를 본다). 위치·옮김 횟수만 가진다.
 */
export interface SimPlayer { root: { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void } }; speedMul: number; tp: number }
export function createSimPlayer(): SimPlayer {
  const base = Object.create(Player.prototype) as SimPlayer;
  // Player 의 메서드(들기·표정 등)는 모두 빈 함수 — instanceof Player 만 통과한다
  const pl = new Proxy(base, { get: (t, k, r) => (k in t ? Reflect.get(t, k, r) : undefined) }) as SimPlayer;
  for (const k of Object.getOwnPropertyNames(Player.prototype)) if (k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(Player.prototype, k)?.value === 'function') (base as unknown as Record<string, unknown>)[k] = () => undefined;
  pl.tp = 0; pl.speedMul = 1;
  pl.root = { position: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; pl.tp++; } } };
  (pl.root as unknown as { visible: boolean }).visible = true;
  return pl;
}

/** 지금부터 w 초 서 있다가 앞으로 HORIZON 초(또는 목표 앞까지) 곧장 걸으면 원뿔에 한 번도 안 걸리는 가장 작은 w (틈을 지켜보는 사람). 없으면 Infinity */
function planGap(k: PatrolStealth, p: Pt, dx: number, dz: number, d: number, speed: number, hides: Hide[], horizon: number): number {
  const t0 = k.time, reach = Math.min(horizon, d / speed);
  for (let w = 0; w <= WAIT_CAP; w += 0.1) {
    let ok = true;
    for (let tau = 0.1; ok && tau <= reach + 1e-6; tau += 0.1) {
      const x = p.x + dx * speed * tau, z = p.z + dz * speed * tau;
      if (hides.some((h) => (x - h.x) ** 2 + (z - h.z) ** 2 <= h.r * h.r)) continue; // 그늘 안은 늘 시야 밖
      for (let i = 0; i < k.cones.length; i++) if (PatrolStealth.inCone(k.cones[i], x, z, t0 + w + tau)) { ok = false; break; }
    }
    if (ok) return w;
  }
  return Infinity;
}
function seenNow(k: PatrolStealth, p: Pt): boolean {
  for (let i = 0; i < k.cones.length; i++) if (PatrolStealth.inCone(k.cones[i], p.x, p.z, k.time)) return true;
  return false;
}

/** route 를 따라 걷다 끝에서 멈춘다. kitGoal 이면 걷기 kit 가 끝날 때까지 (kit 가 도착을 판정). 도는 걷기 kit 는 매 프레임 틱을 받는다 */
function walkRoute(s: Setup, pl: SimPlayer, route: Pt[], kitGoal: boolean, hides: Hide[] = []): void {
  const p = pl.root.position;
  let ri = 0, tpSeen = pl.tp, goAt = 0, moveUntil = 0, press = false, release = false;
  let total = 0;
  while (total < 900) {
    const mk = activeKits().mobile;
    if (activeKits().focus) break;
    if (kitGoal && !mk) break;
    if (pl.tp !== tpSeen) { tpSeen = pl.tp; ri = 0; goAt = 0; moveUntil = 0; } // 들켜서·밀려서 옮겨졌다 — 길을 처음부터
    const last = ri === route.length - 1;
    const tg = route[ri];
    let dx = tg.x - p.x, dz = tg.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d <= (last ? (kitGoal ? 0.3 : REACH) : 0.6)) { if (last) break; ri++; continue; }
    dx /= d; dz /= d;
    const speed = WALK_SPEED * pl.speedMul;
    // 틱을 돌릴 kit 가 없으면 곧장 도착 시간으로
    if (!mk) {
      if (speed <= 0) break;
      const dist = Math.max(0, d - (last ? REACH : 0)), sec = dist / speed;
      simMeter.walk += sec; total += sec;
      p.x += dx * dist; p.z += dz * dist;
      if (last) break;
      ri++;
      continue;
    }
    // 이번 프레임의 정책: 갈까 설까
    let go = speed > 0;
    const st = mk.state;
    s.played.kitsSeen.add(mk);
    if (mk instanceof PatrolStealth) {
      if (go && !seenNow(mk, p)) { // 이미 원뿔 안이면 빠져나가려 계속 걷는다
        if (mk.time < goAt) go = false;
        else if (mk.time >= moveUntil) {
          let h = HORIZON, w = planGap(mk, p, dx, dz, d, speed, hides, h);
          if (w === Infinity) { h = CREEP; w = planGap(mk, p, dx, dz, d, speed, hides, h); } // 한 번에 못 건너면 조금씩
          if (w === 0) { goAt = 0; moveUntil = mk.time + Math.min(h, d / speed); }
          else if (w === Infinity) { goAt = 0; moveUntil = mk.time + DASH_SEC; } // 틈이 없다 — 질러 간다
          else { goAt = mk.time + w; moveUntil = goAt; go = false; }
        }
      }
    } else if (mk instanceof WalkKit) {
      if (st.walk === 'heat') { if (st.noticeT > 0 && st.notice === HEAT_WARN) go = false; } // 열기 경고 동안 멈춰 선다
      else if (st.walk === 'breath') { if (mk.resting) { go = false; if (!heldKeys.has('KeyE')) key('KeyE', true); } else if (heldKeys.has('KeyE')) key('KeyE', false); }
      else if (st.walk === 'pace') {
        // 북이 울린 바로 다음 프레임에 E (사람이 박자를 맞춘다)
        if (release) { key('KeyE', false); release = false; }
        else if (press) { key('KeyE', true); press = false; release = true; }
      }
    }
    if (go) { p.x += dx * speed * DT; p.z += dz * speed * DT; simMeter.walk += DT; } else simMeter.wait += DT;
    total += DT;
    tickBook1Kits(DT, p.x, p.z, false);
    if (mk instanceof WalkKit && st.walk === 'pace' && st.pulse >= 0.999 && !release) press = true;
  }
  if (heldKeys.has('KeyE')) key('KeyE', false);
}

/** 길 앵커(순서 있는 점들) 중 지금 자리에서 가장 가까운 점 다음부터 + 목표 */
/** 그늘을 징검다리 삼아 목표로: 목표에 더 가까워지는 그늘 중 (지금→그늘→목표) 가 가장 짧은 곳을 차례로 (한 번에 26 u 이내) */
function hopRoute(p: Pt, goal: Pt, hides: Hide[]): Pt[] {
  const out: Pt[] = [];
  let cur = p;
  for (let n = 0; n < 8 && Math.hypot(cur.x - goal.x, cur.z - goal.z) > 8; n++) {
    let best: Hide | null = null, bd = Infinity;
    for (const h of hides) {
      const a = Math.hypot(cur.x - h.x, cur.z - h.z), b = Math.hypot(h.x - goal.x, h.z - goal.z);
      if (a < 1 || a > 26 || b > Math.hypot(cur.x - goal.x, cur.z - goal.z) - 2 || out.includes(h)) continue;
      if (a + b < bd) { bd = a + b; best = h; }
    }
    if (!best) break;
    out.push(best); cur = best;
  }
  out.push(goal);
  return out;
}
function routeFrom(p: Pt, pts: Pt[] | undefined, goal: Pt): Pt[] {
  if (!pts || pts.length < 2) return [goal];
  let bi = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i].x - p.x, pts[i].z - p.z); if (d < bd) { bd = d; bi = i; } }
  const out = pts.slice(bi + 1).filter((q) => Math.hypot(q.x - goal.x, q.z - goal.z) > 1);
  out.push(goal);
  return out;
}

/** 사람 속도로 장을 끝까지 플레이한다 (simMeter 에 시간·누름이 쌓인다). 돌려주는 값 = 상호작용 누름 수 */
export function playChapterHuman(s: Setup, pl: SimPlayer, opts: { missFirst?: boolean; pickSec?: number } = {}): number {
  const pickSec = opts.pickSec ?? 1.2;
  const p = pl.root.position;
  if (!pl.tp) { const sp = s.stage.spawn as Pt | undefined; if (sp) { p.x = sp.x; p.z = sp.z; } }
  let acts = 0;
  for (let n = 0; n < 300 && s.played.completed === 0; n++) {
    const k = activeKits();
    if (k.focus) { solveKit(s, k.focus, false, opts.missFirst, pickSec, p); continue; }
    const open = [...s.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin'));
    const next = open.find((it) => isGoal(it)) ?? open[0];
    if (next) { walkRoute(s, pl, [next.pos()], false); acts++; next.act(); continue; }
    if (k.mobile) {
      const cfg = (k.mobile as unknown as { c?: { goalX: number; goalZ: number } }).c;
      if (!cfg) { solveKit(s, k.mobile, true, opts.missFirst, pickSec); continue; }
      const goal = { x: cfg.goalX, z: cfg.goalZ };
      const sd = s.stage as unknown as { urDetails?: { anchors?: { streetRoute?: Pt[]; hideSpots?: Hide[] } }; esauFieldDetails?: { anchors?: { hideSpots?: Hide[] } } };
      const hides = (sd.urDetails?.anchors?.hideSpots ?? sd.esauFieldDetails?.anchors?.hideSpots ?? []) as Hide[];
      const stealth = k.mobile instanceof PatrolStealth;
      // 8장: 무대 앵커의 길 · 11장: 덤불을 징검다리로 (그늘 안은 늘 시야 밖)
      const route = stealth && sd.urDetails?.anchors?.streetRoute ? routeFrom(p, sd.urDetails.anchors.streetRoute, goal) : stealth ? hopRoute(p, goal, hides) : [goal];
      const before = simMeter.walk + simMeter.wait;
      walkRoute(s, pl, route, true, stealth ? hides : []);
      if (simMeter.walk + simMeter.wait === before && activeKits().mobile === k.mobile) solveKit(s, k.mobile, true, opts.missFirst, pickSec); // 이미 도착해 있다
      continue;
    }
    break;
  }
  stopAllKits();
  return acts;
}

/**
 * 상호작용 id 의 문구가 보일 때까지 장을 진행한다 (앞선 목표를 누르고, 멈춰 서서 하는 kit 는 결과(성공)로 끝낸다).
 * 앞에 단계가 더해져도 테스트가 그 kit 자리로 곧장 가게 (1장: 빚기 → 굽기 → 쌓기)
 */
export function advanceToInteraction(s: Setup, id: string): void {
  for (let n = 0; n < 80; n++) {
    const it = s.interactions.get(id);
    if (it && it.label() !== null) return;
    const f = activeKits().focus;
    if (f) { f.replay(new Array(96).fill('success')); continue; }
    const open = [...s.interactions.values()].filter((v) => v.label() !== null && !v.id.endsWith('_pin') && isGoal(v));
    if (!open.length) break;
    open[0].act();
  }
  throw new Error(`${id} 에 닿지 못함`);
}

/** 장을 끝까지 플레이한다: 목표 상호작용을 차례로 누르고, kit 가 돌면 입력으로 푼다 */
export function playChapter(s: Setup, opts: { missFirst?: boolean } = {}): void {
  for (let n = 0; n < 200 && s.played.completed === 0; n++) {
    const k = activeKits();
    if (k.focus) { solveKit(s, k.focus, false, opts.missFirst); continue; }
    // 목표 핀(…_pin)은 이름표만 있다 — 누를 것이 아니다 (걷기 kit 는 아래에서 푼다)
    const open = [...s.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin'));
    const next = open.find((it) => isGoal(it)) ?? open[0];
    if (next) { next.act(); continue; }
    if (k.mobile) { solveKit(s, k.mobile, true, opts.missFirst); continue; }
    break;
  }
  stopAllKits();
}

/** 상호작용 자리가 막힌 곳에 갇혀 있지 않은가 (자기 반경 안 어딘가가 비어 있으면 닿을 수 있다) */
export function reachable(stage: StageInfo, p: { x: number; z: number }, r: number): boolean {
  const col = stage.col!;
  if (!col.blocked(p.x, p.z, 0.35)) return true;
  for (let a = 0; a < 16; a++) for (const rad of [1, 2, r - 0.1]) {
    const ang = (a / 16) * Math.PI * 2;
    if (rad <= r && !col.blocked(p.x + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, 0.35)) return true;
  }
  return false;
}
