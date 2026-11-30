/**
 * 1권 장 논리 테스트 공용 하네스 (메모리에서 장을 끝까지 플레이한다).
 * HUD·컷신·오디오·입자는 기록만 하는 대역, 무대는 진짜 StageManager 무대(앵커·충돌), kit 는 진짜 구동기(tickBook1Kits)에 입력을 넣어 푼다.
 */
import * as THREE from 'three';
import { StageManager, type StageId, type StageInfo } from '../src/world/stageManager';
import { Interactions, isGoal } from '../src/systems/interaction';
import { setupBook1Actions, BOOK1_CHAPTER_STAGES } from '../src/systems/actions/book1Actions';
import { activeKits, kitKey, stopAllKits, tickBook1Kits } from '../src/systems/actions/book1/kitDriver';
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

/** 지금 도는 kit 하나를 입력으로 푼다. missFirst 면 일부러 한 번 빗맞힌 뒤 푼다. 판정마다 같은 틱의 효과음을 센다 */
export function solveKit(s: Setup, kit: Kit, mobile: boolean, missFirst = false): void {
  const st = kit.state;
  s.played.kitsSeen.add(kit);
  const cfg = (kit as unknown as { c?: { goalX: number; goalZ: number } }).c;
  let px = 0, pz = 0;
  if (mobile && cfg) { px = cfg.goalX; pz = cfg.goalZ; }
  let missed = !missFirst;
  const wasFeedback = kit.onFeedback;
  kit.onFeedback = (o, i, state) => {
    s.played.judged++;
    const n = s.played.sfx.length;
    wasFeedback?.(o, i, state);
    if (s.played.sfx.length > n) s.played.judgedWithSfx++;
  };
  tickBook1Kits(DT, px, pz, false); // 무장 틱 (kit 를 건 E 누름은 버려진다)
  for (let f = 0; f < 4000 && !kit.done && kit.running; f++) {
    switch (st.kind) {
      case 'timing': {
        const inZone = st.marker >= st.zoneStart && st.marker <= st.zoneEnd;
        if (!missed && !inZone && st.marker < st.zoneStart - 0.1) { kitKey('KeyE', true); kitKey('KeyE', false); missed = true; }
        else if (missed && inZone) { kitKey('KeyE', true); kitKey('KeyE', false); }
        break;
      }
      case 'charge': {
        if (st.progress >= (st.zoneStart + st.zoneEnd) / 2 || (!missed && st.progress >= 0.3)) { kitKey('KeyE', false); if (!missed) missed = true; }
        else kitKey('KeyE', true);
        break;
      }
      case 'hold': kitKey('KeyE', true); break;
      case 'sequence':
        // 뒤섞인 낱말 kit(12장 네 동사)는 지금 차례의 자리(correctIndex)를, 아니면 커서 자리를 누른다
        if (st.items.length > 0) {
          const ci = (kit as unknown as { correctIndex?: number }).correctIndex;
          kitKey(`Digit${Math.min(9, (typeof ci === 'number' ? ci : st.cursor) + 1)}`, true);
        }
        else { kitKey('KeyE', true); kitKey('KeyE', false); }
        break;
      case 'slots':
        if (st.step < st.steps) kitKey(`Digit${st.step + 1}`, true);
        else kitKey('Enter', true);
        break;
      case 'cards': {
        const right = (kit as unknown as { correctIndex: number }).correctIndex;
        if (!missed) { kitKey(`Digit${right === 0 ? 2 : 1}`, true); missed = true; } // 일부러 틀린 카드 한 번
        else kitKey(`Digit${right + 1}`, true);
        break;
      }
      case 'rhythm': {
        // 짧게: 누르고 다음 틱에 뗌 · 길게: 다 찰 때까지 누름 (박자 사이 쉼은 짧게)
        const long = st.longs[st.cursor];
        if (!missed) { kitKey('KeyE', true); if (f % 30 === 29) { kitKey('KeyE', false); } if (st.flash === 'miss') missed = true; break; }
        if (long) kitKey('KeyE', true);
        else if (f % 2 === 0) kitKey('KeyE', true); else kitKey('KeyE', false);
        break;
      }
      case 'stealth': break;
    }
    tickBook1Kits(DT, px, pz, false);
  }
  kitKey('KeyE', false);
  tickBook1Kits(DT, px, pz, false);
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
