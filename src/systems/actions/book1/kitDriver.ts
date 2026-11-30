import { clearKitEdges, createKitInput, type Kit, type MinigameState } from '../kit/types';
import type { Interactable, Interactions } from '../../interaction';
import { toUiCoords } from '../../../game/pointer';
import { noteError } from '../../../core/diagnostics';

/**
 * 손맛 kit 구동기 (1권 장 논리 WP5). 프레임 루프가 tickBook1Kits 를 매 프레임 한 번 부른다.
 *
 * - 자리 둘: focus(멈춰 서서 하는 kit — 타이밍·충전·길게 누르기·순서·고르기·카드)와 mobile(걸으면서 하는 kit — 순찰 은신·걸음).
 *   focus 가 돌면 mobile 은 멈추고 플레이어 걸음은 0 이다 (예: 7장 결박된 걸음 중 기도). focus 가 끝나면 mobile 의 속도 배율(결박 0.35)로 돌아간다.
 * - 화자 있는 대사가 떠 있을 때 누른 E·Space 는 대사 몫이다 (input.ts 가 swallowKitPress 로 알린다) — kit 판정으로 들어가지 않는다.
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
}

interface Slot {
  kit: Kit | null;
  opts: KitRunOpts | null;
  owner: Interactions | null;
  sentinel: Interactable | null;
  armed: boolean;
}

const focus: Slot = { kit: null, opts: null, owner: null, sentinel: null, armed: false };
const mobile: Slot = { kit: null, opts: null, owner: null, sentinel: null, armed: false };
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

/** 화자 있는 대사가 E·Space 를 가져갔을 때 부른다 — 그 누름은 kit 판정이 아니다 */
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
  s.kit = null; s.opts = null; s.owner = null; s.sentinel = null; s.armed = false;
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
  s.kit = kit; s.opts = opts; s.owner = env.owner; s.sentinel = env.sentinel; s.armed = false;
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
  if (o?.onTick) o.onTick(dt, px, pz, kit.state);
  if (s.kit === kit) kit.update(dt, input);
  clearKitEdges(input);
  syncHud();
}
