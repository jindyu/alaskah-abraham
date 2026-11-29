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
}

/** 장 하나를 세운다 (무대를 새로 불러오고 장 논리를 건다) */
export function setupChapter(ch: number, picks: Map<string, string>, policy: Policy = () => 0): Setup {
  stopAllKits();
  const stage = stageManager().loadStage(BOOK1_CHAPTER_STAGES[ch] as StageId);
  const played: Played = { lines: [], sfx: [], particles: [], shakes: 0, choices: [], cutTags: [], completed: 0, frameShifts: [], kitsSeen: new Set(), judged: 0, judgedWithSfx: 0 };
  const store: Record<string | symbol, unknown> = {
    picks,
    minigame: null,
    toast(_k: string, _i: unknown, text: string) { played.lines.push(text); },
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
      for (const s of steps) {
        if (typeof s.caption === 'string' && s.caption) played.lines.push(s.speaker ? `${s.speaker}: ${s.caption}` : s.caption);
      }
      onDone?.();
    },
  };
  const sceneCtx = new Proxy({
    stageManager: stageManager(), hud, audio, particles, scene: new THREE.Scene(),
    renderer: { shake: () => { played.shakes++; } },
    player: { root: { position: { x: 0, y: 0, z: 0, set() {} }, visible: true } },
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
  return { interactions, played, stage, hud, picks };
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
        if (st.items.length > 0) kitKey(`Digit${Math.min(9, st.cursor + 1)}`, true);
        else { kitKey('KeyE', true); kitKey('KeyE', false); }
        break;
      case 'slots':
        if (st.step < st.steps) kitKey(`Digit${st.step + 1}`, true);
        else kitKey('Enter', true);
        break;
      case 'cards':
        if (!missed) { kitKey('Digit1', true); missed = true; } // 불 — 늘 틀린 카드
        else kitKey(`Digit${Math.min(9, st.step + 2)}`, true);
        break;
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
    const open = [...s.interactions.values()].filter((it) => it.label() !== null);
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
