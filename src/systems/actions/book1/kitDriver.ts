import { clearKitEdges, createKitInput, type Kit, type KitFeedback, type MinigameState } from '../kit/types';
import type { Interactable, Interactions } from '../../interaction';
import { toUiCoords } from '../../../game/pointer';
import { noteError } from '../../../core/diagnostics';
import { getAudioManager } from '../../../audio/audioManager';

/**
 * 손맛 kit 구동기 (1권 장 논리 WP5). 프레임 루프가 tickBook1Kits 를 매 프레임 한 번 부른다.
 *
 * - 자리 둘: focus(멈춰 서서 하는 kit — 타이밍·충전·길게 누르기·순서·고르기·카드)와 mobile(걸으면서 하는 kit — 순찰 은신·걸음).
 *   focus 가 돌면 mobile 은 멈추고 플레이어 걸음은 0 이다 (예: 7장 결박된 걸음 중 기도). focus 가 끝나면 mobile 의 속도 배율(결박 0.35)로 돌아간다.
 * - kit 가 도는 동안 E·Space·탭은 늘 kit 몫이다. 그동안 뜨는 대사는 위젯 위의 자막으로 그려지고 읽기 시간이 지나면 저절로 사라진다
 *   (hudDialogue — 넘기기로 E 를 받지 않는다. input.ts 도 kit 중에는 대사를 넘기지 않는다).
 * - 조작 돕기(일시정지 메뉴 「조작 돕기」, setKitAssist): assist 는 금빛 구간 넓게·표식 느리게, skip 은 kit 가 뜨면 곧 건너뜀(skipped).
 * - 입력은 창 키 이벤트를 직접 듣는다 (E·Space 길게 누르기, 숫자 1~9, Enter, ←/→) — 화자 대사 넘기기와 겹쳐도 kit 입력이 빠지지 않게.
 *   화면 탭은 hud 미니게임 칸(minigameHit) → 항목 고르기, 패널 위 누름 → E 와 같음.
 * - kit 를 건 상호작용(sentinel)이 장 전환으로 사라지면 kit 도 멈춘다 (다음 장으로 새지 않게).
 * - 프레임당 할당 없음: 입력 객체 하나를 재사용하고 키 상태는 숫자 배열에 둔다.
 */

export interface KitRunOpts {
  /** true 면 걸으면서 하는 kit (mobile 자리) */
  mobile?: boolean;
  /** 이 kit 가 도는 동안의 플레이어 속도 배율 (mobile 만) */
  speedMul?: number;
  /** 숨은 상태(덤불·그늘) 판정 */
  hidden?: (px: number, pz: number) => boolean;
  /** 매 프레임 (kit 가 실제로 돌 때만) — 연속 효과(불꽃이 늘어남 등)용. 할당하지 말 것 */
  onTick?: (dt: number, px: number, pz: number, state: MinigameState) => void;
  /** kit 가 자리에 걸릴 때 한 번 (시야 원뿔 장식을 짓는 등) */
  onStart?: () => void;
  /** kit 가 자리에서 내려갈 때 한 번 (끝남·장 전환·stopAllKits) — onStart 에서 지은 것을 치운다 */
  onStop?: () => void;
  /** 판정 성공 때 낼 동사 효과음 id (실제 플레이에서만 — 이어하기 재생 때는 내지 않는다). 없으면 장 feedback 이 내는 소리만 */
  hitSfx?: string;
  /** 빗맞음 때 낼 동사 효과음 id (예: 'foley_cloth_rustle' 대신 그 동작의 소리). 없으면 장 feedback 이 내는 소리만 */
  missSfx?: string;
  /**
   * 위젯 오른쪽 위 계수(지금/전체)를 목표 패널과 같게 맞추려고 덮어쓴다 (예: 6장 — 까닭 라운드를 더해 kit 는 8단계지만 목표는 4).
   * 둘 다 있어야 쓴다. 프레임마다 불리므로 할당하지 말 것
   */
  count?: () => number;
  countOf?: () => number;
}

/** 조작 돕기: off = 그대로 · assist = 금빛 구간 넓게, 표식·게이지 느리게 · skip = kit 를 곧 건너뜀 */
export type KitAssist = 'off' | 'assist' | 'skip';
export const KIT_ASSISTS: readonly KitAssist[] = ['off', 'assist', 'skip'];
/** 메뉴에 쓰는 이름 (한국어 원문 — 그릴 때 tr) */
export const KIT_ASSIST_LABEL: Record<KitAssist, string> = { off: '끔', assist: '돕기', skip: '자동 넘김' };
const ASSIST_KEY = 'abraham.kitassist.v1';
/** 돕기: 시간이 이만큼 느리게 (타이밍·충전·지키기·은신·걷기 게이지) */
export const ASSIST_SLOW = 0.7;
/** 돕기: 금빛 구간 폭 배율 (최소 +0.08) */
export const ASSIST_WIDEN = 1.5;
/** 자동 넘김: kit 가 뜬 뒤 이만큼(초) 보여 주고 건너뛴다 (무엇을 넘겼는지 보이게) */
export const ASSIST_SKIP_DELAY = 0.5;

function loadAssist(): KitAssist {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(ASSIST_KEY);
    if (v === 'assist' || v === 'skip') return v;
  } catch (e) { noteError('kit:assistLoad', e); }
  return 'off';
}
let assist: KitAssist = loadAssist();
/** 지금 조작 돕기 */
export function kitAssist(): KitAssist { return assist; }
/** 조작 돕기를 바꾸고 기억한다 (브라우저 저장소) */
export function setKitAssist(v: KitAssist): void {
  assist = v === 'assist' || v === 'skip' ? v : 'off';
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(ASSIST_KEY, assist); } catch (e) { noteError('kit:assistSave', e); }
}
/** 다음 조작 돕기 (메뉴에서 누를 때마다 끔 → 돕기 → 자동 넘김 → 끔) */
export function nextKitAssist(v: KitAssist = assist): KitAssist { return v === 'off' ? 'assist' : v === 'assist' ? 'skip' : 'off'; }

interface Slot {
  kit: Kit | null;
  opts: KitRunOpts | null;
  owner: Interactions | null;
  sentinel: Interactable | null;
  armed: boolean;
  /** kit 가 원래 걸어 둔 onFeedback (구동기가 효과음을 끼워 넣으려고 감싼 동안 — 내릴 때 되돌린다) */
  fb: KitFeedback | null;
  /** 감싼 피드백 (자리마다 한 번 만든다) */
  wrap: KitFeedback;
  /** 돕기로 넓힌 금빛 구간 (kit 가 구간을 다시 정하면 값이 달라져 다시 넓힌다) */
  azs: number; aze: number;
  /** 이 자리에서 kit 가 돈 시간 (자동 넘김) */
  age: number;
}

function makeSlot(): Slot {
  const s: Slot = { kit: null, opts: null, owner: null, sentinel: null, armed: false, fb: null, wrap: () => undefined, azs: -1, aze: -1, age: 0 };
  s.wrap = (o, i, st) => {
    // 자동 넘김의 skip 은 장 논리에 알리지 않는다 (장 feedback 은 success 가 아니면 빗맞음으로 다룬다) — 끝남(onComplete)만 간다
    if (o === 'skip' && autoSkipping) return;
    if (ticking && s.opts) {
      const id = o === 'success' ? s.opts.hitSfx : o === 'miss' ? s.opts.missSfx : undefined;
      if (id) { try { (audioSink ?? getAudioManager())?.playSfx(id); } catch (e) { noteError('kit:sfx', e); } }
    }
    s.fb?.(o, i, st);
  };
  return s;
}

const focus: Slot = makeSlot();
const mobile: Slot = makeSlot();
/** 실제 플레이의 update 안인가 (이어하기 재생·테스트의 replay 에서는 효과음을 내지 않는다) */
let ticking = false;
/** 자동 넘김으로 skip 을 넣는 중 */
let autoSkipping = false;
/** 효과음을 낼 곳 (없으면 전역 AudioManager) */
let audioSink: { playSfx(id: string): void } | null = null;
/** 효과음을 낼 곳을 건다 (테스트·장 문맥의 감싼 audio). null 이면 전역 AudioManager */
export function setKitAudio(a: { playSfx(id: string): void } | null): void { audioSink = a; }
const input = createKitInput();

/** 키 상태: [held, press, release, confirm, pick(+1), move, touchHeld] */
const K_HELD = 0, K_PRESS = 1, K_RELEASE = 2, K_CONFIRM = 3, K_PICK = 4, K_MOVE = 5, K_TOUCH = 6;
const keys = new Int8Array(7);

let hudRef: { minigame: MinigameState | null; canvas?: { getBoundingClientRect(): { left: number; top: number; width: number } }; uiW?: number } | null = null;
let playerRef: { speedMul: number } | null = null;
let listening = false;
/** 미니게임 위젯의 칸·패널 (HUD 모듈 — 브라우저에서 리스너를 걸 때 늦게 불러온다: 테스트·순수 모듈이 DOM 을 끌어오지 않게) */
let tapApi: { minigameHit(x: number, y: number): number; minigameRect: { x: number; y: number; w: number; h: number } } | null = null;

/** 미니게임 칸 API 를 직접 건다 (테스트 — 브라우저에서는 listen() 이 늦게 불러온다) */
export function setKitTapApi(api: typeof tapApi): void { tapApi = api; }

/**
 * 이번 E·Space 누름은 대사가 가져갔다 (input.ts 가 같은 keydown 안에서 kit 리스너보다 먼저 부른다).
 * 다음 E 눌림 하나를 버리고, 그 키를 뗄 때까지 길게 누르기도 세지 않는다. 다음 프레임까지 kit 리스너가 받지 않으면 저절로 풀린다
 */
let swallowNext = false;
/** 대사가 가져간 누름을 아직 떼지 않았다 (그동안 held 아님, 뗄 때 release 도 없음) */
let swallowHeld = false;

/**
 * 그 누름은 kit 판정이 아니다 (다음 E 하나를 버린다). input.ts 는 이제 부르지 않는다 — kit 중의 대사는 E 를 받지 않는 자막이다.
 * 옛 호출부와의 호환으로 남긴다
 */
export function swallowKitPress(): void { if (active()) swallowNext = true; }

/** 키 입력 하나를 kit 입력에 반영한다 (창 리스너와 테스트가 같이 쓴다) */
export function kitKey(code: string, down: boolean, repeat = false): void {
  if (code === 'KeyE' || code === 'Space') {
    if (down) {
      if (swallowNext && !repeat) { swallowNext = false; swallowHeld = true; return; }
      if (swallowHeld) return;
      if (!repeat && !keys[K_HELD]) keys[K_PRESS] = 1;
      keys[K_HELD] = 1;
    } else {
      if (swallowHeld) { swallowHeld = false; return; }
      if (keys[K_HELD]) keys[K_RELEASE] = 1;
      keys[K_HELD] = 0;
    }
    return;
  }
  if (!down || repeat) return;
  if (code === 'Enter' || code === 'NumpadEnter') keys[K_CONFIRM] = 1;
  else if (code === 'ArrowLeft') keys[K_MOVE] = -1;
  else if (code === 'ArrowRight') keys[K_MOVE] = 1;
  else if (code.length === 6 && code.startsWith('Digit')) {
    const d = code.charCodeAt(5) - 48;
    if (d >= 1 && d <= 9) keys[K_PICK] = d;
  }
}

/** UI 좌표가 지금 떠 있는 kit 위젯 위인가 — 그 누름은 kit 몫이라 월드(걷기·상호작용)로 보내지 않는다 (input.ts) */
export function kitWidgetAt(x: number, y: number): boolean {
  if (!active() || !hudRef || !hudRef.minigame || !tapApi) return false;
  const r = tapApi.minigameRect;
  return r.w > 0 && r.h > 0 && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** 화면 탭 (UI 좌표). 칸을 누르면 그 항목, 패널(위젯 어디든)을 누르면 E(행동 단추)와 같음. 처리했으면 true */
export function kitTap(x: number, y: number, down: boolean): boolean {
  if (!active()) return false;
  if (!down) {
    if (keys[K_TOUCH]) { keys[K_TOUCH] = 0; kitKey('KeyE', false); return true; }
    return false;
  }
  if (!tapApi) return false;
  const i = tapApi.minigameHit(x, y);
  if (i >= 0) { keys[K_PICK] = i + 1; return true; }
  const r = tapApi.minigameRect;
  if (r.w > 0 && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { keys[K_TOUCH] = 1; kitKey('KeyE', true); return true; }
  return false;
}

function listen(): void {
  if (listening) return;
  const w = (globalThis as { window?: Window }).window;
  if (!w || typeof w.addEventListener !== 'function') return;
  listening = true;
  import('../../../ui/hudMinigame').then((m) => { tapApi = m; }, (e) => noteError('kit:tapApi', e));
  w.addEventListener('keydown', (e) => kitKey(e.code, true, e.repeat));
  w.addEventListener('keyup', (e) => kitKey(e.code, false));
  w.addEventListener('blur', () => { keys[K_HELD] = 0; keys[K_TOUCH] = 0; swallowNext = false; swallowHeld = false; });
  const ui = (e: PointerEvent): { x: number; y: number } | null => {
    const h = hudRef;
    if (!h?.canvas || !(h.uiW && h.uiW > 0)) return null;
    const rect = h.canvas.getBoundingClientRect();
    if (!(rect.width > 0)) return null;
    return toUiCoords(e.clientX, e.clientY, rect, h.uiW);
  };
  w.addEventListener('pointerdown', (e) => {
    if (!active()) return;
    try { const p = ui(e); if (p) kitTap(p.x, p.y, true); } catch (err) { noteError('kit:pointer', err); }
  }, { passive: true });
  w.addEventListener('pointerup', () => { if (keys[K_TOUCH]) kitTap(0, 0, false); }, { passive: true });
}

function active(): boolean { return focus.kit !== null || mobile.kit !== null; }

/** kit 가 하나라도 도는 중인가 (input.ts — 위젯 탭·대사 넘기기 판단) */
export function kitActive(): boolean { return active(); }

function clearSlot(s: Slot): void {
  const stop = s.kit ? s.opts?.onStop : undefined;
  if (s.kit && s.kit.onFeedback === s.wrap) s.kit.onFeedback = s.fb;
  s.kit = null; s.opts = null; s.owner = null; s.sentinel = null; s.armed = false; s.fb = null; s.azs = -1; s.aze = -1; s.age = 0;
  if (stop) { try { stop(); } catch (e) { noteError('kit:onStop', e); } }
}

function syncHud(): void {
  if (!hudRef) return;
  const k = focus.kit ?? mobile.kit;
  const next = k ? k.state : null;
  if (hudRef.minigame !== next) hudRef.minigame = next;
}

/**
 * 플레이어 걸음 배율: 멈춰 서서 하는 kit 중에는 0 (위젯을 다루는 동안 걷지 않는다), 걸으며 하는 kit 만 돌면 그 kit 의 배율
 * (7장 결박 0.35 — 기도가 끝나면 다시 묶인 걸음), 아무 kit 도 없으면 1
 */
function syncSpeed(): void {
  if (!playerRef) return;
  const m = focus.kit ? 0 : mobile.kit ? mobile.opts?.speedMul ?? 1 : 1;
  if (playerRef.speedMul !== m) playerRef.speedMul = m;
}

/**
 * kit 를 건다. owner/sentinel: 이 kit 를 건 장의 상호작용 묶음과 그중 하나 — 장이 바뀌어 sentinel 이 빠지면 kit 를 멈춘다.
 * hud: 미니게임 위젯을 그릴 곳. player: 속도 배율을 줄 플레이어 (없으면 그대로).
 */
export function runKit(
  kit: Kit, opts: KitRunOpts,
  env: { hud: { minigame: MinigameState | null } | null; player: { speedMul: number } | null; owner: Interactions; sentinel: Interactable },
): void {
  listen();
  const s = opts.mobile ? mobile : focus;
  hudRef = (env.hud as typeof hudRef) ?? hudRef;
  if (env.player) playerRef = env.player;
  if (s.kit && s.kit !== kit) clearSlot(s); // 그 자리의 앞 kit 를 치운다 (onStop)
  const fresh = s.kit !== kit;
  if (!fresh && kit.onFeedback === s.wrap) kit.onFeedback = s.fb; // 같은 kit 를 다시 걸 때 감싼 것을 겹쳐 감싸지 않게
  s.kit = kit; s.opts = opts; s.owner = env.owner; s.sentinel = env.sentinel; s.armed = false; s.azs = -1; s.aze = -1; s.age = 0;
  s.fb = kit.onFeedback; kit.onFeedback = s.wrap;
  if (fresh && opts.onStart) { try { opts.onStart(); } catch (e) { noteError('kit:onStart', e); } }
  if (!kit.running && !kit.done) kit.start();
  syncHud();
  syncSpeed();
}

/** 그 kit 를 내린다 (돌던 자리에서). 다른 kit 이면 아무것도 안 함 */
export function stopKit(kit: Kit | null): void {
  if (!kit) return;
  if (focus.kit === kit) clearSlot(focus);
  if (mobile.kit === kit) clearSlot(mobile);
  syncHud();
  syncSpeed();
}

/** 모든 kit 를 내린다 (장 시작·끝) */
export function stopAllKits(): void {
  clearSlot(focus);
  clearSlot(mobile);
  syncHud();
  syncSpeed();
  keys.fill(0);
  swallowNext = false; swallowHeld = false;
}

/** 지금 도는 kit (테스트·점검용) */
export function activeKits(): { focus: Kit | null; mobile: Kit | null } {
  return { focus: focus.kit, mobile: mobile.kit };
}

/** 멈춰 서서 하는 kit 가 도는 중인가 — 장 상호작용이 이때는 문구를 숨긴다 (E 가 kit 로만 가게) */
export function focusBusy(): boolean { return focus.kit !== null; }

function stale(s: Slot): boolean {
  return !!s.kit && (!s.owner || !s.sentinel || s.owner.get(s.sentinel.id) !== s.sentinel);
}

/**
 * 매 프레임 (frameLoop). paused = 컷신·메뉴·선택지 중 (kit 시간을 멈추고 그동안의 눌림은 버린다).
 * px/pz = 플레이어 위치 (순찰 은신·걸음 kit).
 */
export function tickBook1Kits(dt: number, px: number, pz: number, paused: boolean): void {
  if (stale(focus)) { clearSlot(focus); syncHud(); syncSpeed(); }
  if (stale(mobile)) { clearSlot(mobile); syncHud(); syncSpeed(); }
  swallowNext = false; // 같은 keydown 안에서만 유효 (kit 리스너가 받지 않았으면 버린다)
  const s = focus.kit ? focus : mobile.kit ? mobile : null;
  if (!s || !s.kit) { keys[K_PRESS] = 0; keys[K_RELEASE] = 0; keys[K_CONFIRM] = 0; keys[K_PICK] = 0; keys[K_MOVE] = 0; return; }
  if (paused) {
    keys[K_PRESS] = 0; keys[K_RELEASE] = 0; keys[K_CONFIRM] = 0; keys[K_PICK] = 0; keys[K_MOVE] = 0;
    return;
  }
  syncSpeed();
  input.held = keys[K_HELD] === 1;
  input.press = keys[K_PRESS] === 1;
  input.release = keys[K_RELEASE] === 1;
  input.confirm = keys[K_CONFIRM] === 1;
  input.pick = keys[K_PICK] - 1;
  input.move = keys[K_MOVE];
  input.px = px; input.pz = pz;
  const o = s.opts;
  input.hidden = o?.hidden ? o.hidden(px, pz) : false;
  if (!s.armed) {
    // kit 를 건 그 E 누름이 첫 판정으로 들어가지 않게 첫 프레임의 눌림은 버린다 (길게 누르기는 그대로 이어짐)
    s.armed = true;
    input.press = false; input.release = false; input.confirm = false; input.pick = -1;
  }
  keys[K_PRESS] = 0; keys[K_RELEASE] = 0; keys[K_CONFIRM] = 0; keys[K_PICK] = 0; keys[K_MOVE] = 0;
  const kit = s.kit;
  s.age += dt;
  let kdt = dt;
  if (assist === 'assist') { kdt = dt * assistSlow(kit.state); widenZone(s, kit.state); }
  else if (assist === 'skip' && s.age >= ASSIST_SKIP_DELAY) input.skip = true;
  if (o?.onTick) o.onTick(dt, px, pz, kit.state);
  if (s.kit === kit) {
    ticking = true; autoSkipping = input.skip;
    try { kit.update(kdt, input); } finally { ticking = false; autoSkipping = false; }
  }
  clearKitEdges(input);
  syncHud();
}

/** 돕기에서 시간을 늦추는 kit 인가 (표식·게이지가 시간으로 움직이는 것만 — 길게 누르기·순서·고르기·박자는 그대로) */
function assistSlow(m: MinigameState): number {
  if (m.walk) return ASSIST_SLOW;
  return m.kind === 'timing' || m.kind === 'charge' || m.kind === 'keep' || m.kind === 'stealth' ? ASSIST_SLOW : 1;
}

/** 돕기: 금빛 구간을 가운데를 두고 넓힌다. kit 가 구간을 다시 정하면(다시 시작·장 논리의 setZone) 그 값을 다시 넓힌다 */
function widenZone(s: Slot, m: MinigameState): void {
  if (m.kind !== 'timing' && m.kind !== 'charge' && m.kind !== 'keep') return;
  if (m.zoneStart === s.azs && m.zoneEnd === s.aze) return;
  const w = m.zoneEnd - m.zoneStart;
  if (w <= 0 || w >= 1) { s.azs = m.zoneStart; s.aze = m.zoneEnd; return; }
  const nw = Math.min(1, Math.max(w * ASSIST_WIDEN, w + 0.08));
  const lo = m.kind === 'keep' ? 0.05 : 0, hi = m.kind === 'keep' ? 0.95 : 1;
  let a = (m.zoneStart + m.zoneEnd) / 2 - nw / 2, b = a + nw;
  if (a < lo) { b += lo - a; a = lo; }
  if (b > hi) { a -= b - hi; b = hi; }
  m.zoneStart = Math.max(lo, a); m.zoneEnd = Math.min(hi, b);
  s.azs = m.zoneStart; s.aze = m.zoneEnd;
}

/**
 * 위젯 계수(지금/전체)를 덮어쓰는 값 (KitRunOpts.count/countOf). 있으면 out 에 채우고 true — hudMinigame 이 목표 패널과 같은 수를 그린다
 */
export function kitWidgetCount(out: { n: number; of: number }): boolean {
  const s = focus.kit ? focus : mobile.kit ? mobile : null;
  const o = s?.opts;
  if (!o || !o.count || !o.countOf) return false;
  try { out.n = o.count(); out.of = o.countOf(); } catch (e) { noteError('kit:count', e); return false; }
  return out.of > 0;
}
