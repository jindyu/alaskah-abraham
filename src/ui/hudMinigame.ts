import type { Hud } from './hud';
import { INK, INK_SOFT, OUTLINE, PAPER_SHADOW, WOOD } from './theme';
import { dockBottom } from './hudDialogue';
import type { MinigameState } from '../systems/actions/kit/types';
import { kitWidgetCount } from '../systems/actions/book1/kitDriver';
import { tr } from '../i18n/tr';

/** 손맛 kit 위젯 (hud.minigame 이 null 이 아닐 때). 화면 아래쪽 가운데에 작은 패널 하나만 그린다 — 폰 세로 화면에서도 폭 360 안. */

const GOLD = '#e0a33a', GOLD_LIGHT = '#ffd978', OK = '#5fae5a', BAD = '#c9553f';
const MAX_CELLS = 12;

/**
 * 위젯 아래 한 줄 조작 안내 (한국어 원문 — 그릴 때 tr()). 종류·입력 방식(키보드/터치)마다 다르다.
 * 터치 안내는 어디를 누르는지 늘 밝힌다: 「이 창」(위젯 어디든 — kitDriver.kitTap) 또는 「행동 단추」(오른쪽 아래), 칸이 있으면 그 칸.
 * 숫자 범위가 들어가는 안내는 항목 수마다 한 번만 만들어 둔다 (프레임당 문자열을 새로 만들지 않게).
 */
export const HINT = {
  timing: ['금빛에서 E', '금빛일 때 이 창이나 행동 단추를 탭'],
  charge: ['E를 눌렀다가 금빛에서 떼기', '이 창이나 행동 단추를 눌렀다가 금빛에서 떼기'],
  hold: ['E 길게', '이 창이나 행동 단추를 길게 누르기'],
  sequenceItems: ['숫자 키 또는 ←→+E로 차례로', '창의 단어를 차례로 탭'],
  sequence: ['E를 차례로', '이 창이나 행동 단추를 차례로 탭'],
  rhythm: ['E 짧게 3번, 길게 1번', '이 창이나 행동 단추: 짧게 3번, 길게 1번'],
  slotsFull: ['E 또는 Enter로 확정', '초록 「확정」 칸을 탭'],
  slotsTouch: '창의 물건을 탭해 고르기',
  cardsTouch: '창의 카드를 탭',
  stealth: ['방향키로 이동 · 시야를 피해 숨을 곳으로', '스틱으로 이동 · 시야를 피해 숨을 곳으로'],
  pace: ['북이 울릴 때 E · 방향키로 걷기', '북이 울릴 때 이 창을 탭 · 스틱으로 걷기'],
  heat: ['방향키로 걷기 · 「열기!」 때 멈추기', '스틱으로 걷기 · 「열기!」 때 멈추기'],
  breath: ['방향키로 걷기 · 숨차면 E 길게', '스틱으로 걷기 · 숨차면 이 창이나 행동 단추를 길게'],
  rest: ['E를 길게 눌러 숨 고르기', '이 창이나 행동 단추를 길게 눌러 숨 고르기'],
  keep: ['E를 눌렀다 떼며 금빛 안에 지키기', '이 창이나 행동 단추를 눌렀다 떼며 금빛 안에 지키기'],
  keepTap: ['E를 톡톡 눌러 금빛 안에 지키기', '이 창이나 행동 단추를 톡톡 눌러 금빛 안에 지키기'],
} as const;
/** 「확정」 칸의 글 */
export const CONFIRM_LABEL = '확정';
const pickHints = new Map<number, string>();
function pickHint(n: number): string {
  const k = Math.max(1, Math.min(9, n));
  let s = pickHints.get(k);
  if (!s) { s = `1~${k} 또는 ←→+E`; pickHints.set(k, s); }
  return s;
}

/** 지금 위젯의 조작 안내 한 줄 (한국어 원문). 잘못 누른 알림(notice)이 떠 있으면 그것, breath 에서 숨이 찼으면(marker 1) 숨 고르기 안내 */
export function minigameHint(m: MinigameState, touch: boolean): string {
  if (m.notice && m.noticeT > 0) return m.notice;
  const t = touch ? 1 : 0;
  if (m.walk === 'pace') return HINT.pace[t];
  if (m.walk === 'heat') return HINT.heat[t];
  if (m.walk === 'breath') return m.marker === 1 ? HINT.rest[t] : HINT.breath[t];
  switch (m.kind) {
    case 'timing': return HINT.timing[t];
    case 'charge': return HINT.charge[t];
    case 'hold': return HINT.hold[t];
    case 'sequence': return m.items.length ? HINT.sequenceItems[t] : HINT.sequence[t];
    case 'rhythm': return HINT.rhythm[t];
    case 'slots': return slotsFull(m) ? HINT.slotsFull[t] : touch ? HINT.slotsTouch : pickHint(m.items.length);
    case 'cards': return touch ? HINT.cardsTouch : pickHint(m.items.length);
    case 'stealth': return HINT.stealth[t];
    case 'keep': return m.tap ? HINT.keepTap[t] : HINT.keep[t];
  }
  return '';
}

const NO_LINES: readonly string[] = [];
const countBuf = { n: 0, of: 0 };
/** 「지금/전체」 글 (같은 수면 같은 문자열 — 프레임마다 만들지 않게) */
const countLabels = new Map<number, string>();
function countLabel(n: number, of: number): string {
  const k = n * 1000 + of;
  let s = countLabels.get(k);
  if (!s) { s = `${n}/${of}`; countLabels.set(k, s); }
  return s;
}

/** 봇짐 칸이 다 찼나 (「확정」 칸을 그린다) */
function slotsFull(m: MinigameState): boolean { return m.kind === 'slots' && m.steps > 0 && m.step >= m.steps; }

/** 항목을 눌렀는지 알아보는 칸 (slots/cards/sequence) — 그릴 때 채움 */
export const minigameCells: { x: number; y: number; w: number; h: number }[] = [];
for (let i = 0; i < MAX_CELLS; i++) minigameCells.push({ x: 0, y: 0, w: 0, h: 0 });
export let minigameCellCount = 0;
/** 마지막으로 그린 패널 */
export const minigameRect = { x: 0, y: 0, w: 0, h: 0 };

/** 화면 좌표(UI)가 가리키는 항목 번호, 없으면 -1 (터치 입력용: 호출하는 쪽이 KitInput.pick 으로 넘김) */
export function minigameHit(x: number, y: number): number {
  for (let i = 0; i < minigameCellCount; i++) {
    const c = minigameCells[i];
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return i;
  }
  return -1;
}

function bar(h: Hud, m: MinigameState, x: number, y: number, w: number, bh: number, showMarker: boolean, showFill: boolean): void {
  const g = h.ctx;
  g.fillStyle = OUTLINE; g.fillRect(x - 2, y - 2, w + 4, bh + 4);
  g.fillStyle = PAPER_SHADOW; g.fillRect(x, y, w, bh);
  if (showMarker || m.kind === 'charge') {
    g.fillStyle = GOLD; g.fillRect(x + Math.round(w * m.zoneStart), y, Math.max(2, Math.round(w * (m.zoneEnd - m.zoneStart))), bh);
  }
  if (showFill) { g.fillStyle = m.progress >= m.zoneStart && m.progress <= m.zoneEnd ? GOLD_LIGHT : '#8a6a3a'; g.fillRect(x, y, Math.round(w * m.progress), bh); }
  if (showMarker) { g.fillStyle = INK; g.fillRect(x + Math.round(w * m.marker) - 1, y - 4, 3, bh + 8); }
}

/** 칸 그리드: 항목마다 한 칸, 고른 것은 금색, 커서는 테두리 */
function cells(h: Hud, m: MinigameState, x: number, y: number, w: number, cols: number, ch: number, lines: number): number {
  const g = h.ctx, n = Math.min(m.items.length, MAX_CELLS), gap = 6;
  const cw = Math.floor((w - gap * (cols - 1)) / cols);
  minigameCellCount = n;
  for (let i = 0; i < n; i++) {
    const cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
    const c = minigameCells[i]; c.x = cx; c.y = cy; c.w = cw; c.h = ch;
    const done = m.selected[i];
    g.fillStyle = OUTLINE; g.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
    g.fillStyle = done ? GOLD_LIGHT : i === m.cursor && m.kind !== 'sequence' ? '#f6e4b8' : PAPER_SHADOW;
    g.fillRect(cx, cy, cw, ch);
    if (i === m.cursor && m.kind !== 'sequence') { g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2); }
    const ls = h.wrapMemo(m.items[i], cw - 8, 11, lines);
    const th = ls.length * 15;
    for (let k = 0; k < ls.length; k++) h.put(h.txt(ls[k], 11, INK), cx + 4, cy + Math.round((ch - th) / 2) + k * 15);
  }
  let total = n;
  // 봇짐 칸이 다 차면 「확정」 칸 (터치는 Enter 가 없다 — 이 칸을 누르면 확정, 번호는 items.length)
  if (slotsFull(m) && n < MAX_CELLS) {
    const i = n, cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
    const c = minigameCells[i]; c.x = cx; c.y = cy; c.w = cw; c.h = ch;
    minigameCellCount = n + 1;
    const pulse = 0.5 + 0.5 * Math.sin((h as { time?: number }).time ? (h as { time: number }).time * 6 : 0);
    g.fillStyle = OUTLINE; g.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
    g.fillStyle = OK; g.fillRect(cx, cy, cw, ch);
    g.strokeStyle = pulse > 0.5 ? GOLD_LIGHT : GOLD; g.lineWidth = 2; g.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2);
    const el = h.txt(CONFIRM_LABEL, 12, '#ffffff', OUTLINE);
    h.put(el, cx + Math.round((cw - h.tw(el)) / 2), cy + Math.round((ch - 15) / 2));
    total = n + 1;
  }
  return Math.ceil(total / cols) * (ch + gap) - gap;
}

export function drawMinigame(h: Hud, m: MinigameState): void {
  const g = h.ctx, e = h.edge;
  const pw = Math.min(360, h.w - 16 - e.left - e.right);
  const inner = pw - 32;
  let ph = 70;
  const slotsLike = m.kind === 'slots' || m.kind === 'cards' || m.kind === 'sequence';
  const cols = m.kind === 'cards' ? Math.max(1, Math.min(m.items.length, pw < 340 ? 2 : 3)) : m.kind === 'slots' ? (pw < 340 ? 3 : 4) : Math.max(1, Math.min(m.items.length, 4));
  const ch = m.kind === 'cards' ? 52 : m.kind === 'sequence' ? 30 : 40;
  const nCells = Math.min(MAX_CELLS, m.items.length + (slotsFull(m) ? 1 : 0));
  if (slotsLike) ph = 54 + Math.ceil(nCells / cols) * (ch + 6);
  if (m.kind === 'hold') ph = m.walk ? 70 : 120;
  if (m.kind === 'sequence' && m.items.length === 0) ph = 76;
  if (m.kind === 'rhythm') ph = 84;
  if (m.kind === 'keep') ph = 80;
  if (m.walk === 'pace') ph = 78;
  // 조작 안내는 자르지 않고 두 줄까지 접는다 (세로 화면에서 「…행동 단추를…」처럼 잘리지 않게). 두 줄이면 위젯이 그만큼 높아진다
  const hint = minigameHint(m, !!h.touch);
  const hintLines = hint ? h.wrapMemo(tr(hint), inner, 10, 2, INK_SOFT) : NO_LINES;
  const hintLH = 13 + h.grow(10);
  const HINT_H = 16 + Math.max(0, hintLines.length - 1) * hintLH;
  ph += HINT_H;
  // 카드: 위쪽에 물음 칸 (화자 한 줄 + 물음 두 줄까지)
  const ASK_H = m.kind === 'cards' && m.asker ? 34 : 0;
  ph += ASK_H;
  const px = Math.round((h.w - pw) / 2);
  const py = Math.max(8 + e.top, Math.round(h.h - ph - 70 - dockBottom(h)));
  h.panel(px, py, pw, ph);
  { const r = minigameRect; r.x = px; r.y = py; r.w = pw; r.h = ph; }
  minigameCellCount = 0;

  if (ASK_H) {
    const who = h.txt(m.asker, 11, INK_SOFT);
    h.put(who, px + 16, py + 10);
    const ls = h.wrapMemo(m.label, inner - 40, 12, 2);
    for (let k = 0; k < ls.length; k++) h.put(h.txt(ls[k], 12, INK), px + 16, py + 26 + k * 16);
  } else {
    const label = h.fitTxt(m.label, 12, INK, inner - 40);
    h.put(label, px + 16, py + 12);
  }
  // 계수: 장이 덮어쓴 수(KitRunOpts.count/countOf — 목표 패널과 같은 수)가 있으면 그것, 없으면 kit 의 단계
  const over = kitWidgetCount(countBuf);
  const cn = over ? countBuf.n : m.step, cof = over ? countBuf.of : m.steps;
  if (cof > 1 && m.kind !== 'stealth') {
    const st = h.txt(countLabel(Math.max(0, Math.min(cn, cof)), cof), 11, INK_SOFT);
    h.put(st, px + pw - 16 - h.tw(st), py + 13);
  }
  const bx = px + 16, by = py + 36 + ASK_H;
  // 조작 안내 한 줄 (아래). 숨이 차면 숨 고르기 안내가 깜박인다
  if (hintLines.length) {
    const urgent = (m.walk === 'breath' && m.marker === 1) || (m.noticeT > 0 && !!m.notice);
    const blink = urgent && Math.floor(((h as { time?: number }).time ?? 0) * 3) % 2 === 0;
    const col = urgent ? (blink ? BAD : INK) : INK_SOFT;
    const hy = py + ph - HINT_H - 4;
    for (let i = 0; i < hintLines.length; i++) {
      const el = h.txt(hintLines[i], 10, col);
      h.put(el, px + Math.round((pw - h.tw(el)) / 2), hy + i * hintLH);
    }
  }
  if (m.walk) { drawWalk(h, m, bx, by, inner); flashEdge(h, m, px, py, pw, ph); return; }
  switch (m.kind) {
    case 'timing': bar(h, m, bx, by, inner, 14, true, false); break;
    case 'charge': bar(h, m, bx, by, inner, 14, false, true); break;
    case 'stealth': {
      g.fillStyle = OUTLINE; g.fillRect(bx - 2, by - 2, inner + 4, 16);
      g.fillStyle = PAPER_SHADOW; g.fillRect(bx, by, inner, 12);
      g.fillStyle = m.progress > 0.66 ? BAD : m.progress > 0.33 ? GOLD : OK;
      g.fillRect(bx, by, Math.round(inner * m.progress), 12);
      break;
    }
    case 'hold': {
      const cx = px + pw / 2, cy = py + 78, r = 24;
      g.lineWidth = 6; g.strokeStyle = PAPER_SHADOW;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      if (m.progress > 0) {
        g.strokeStyle = GOLD;
        g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.progress); g.stroke();
      }
      g.lineWidth = 1;
      break;
    }
    case 'sequence':
      if (m.items.length) {
        // 이미 맞춘 단어는 금색
        cells(h, m, bx, by, inner, cols, ch, 2);
      } else {
        const n = Math.max(1, m.steps), gap = Math.min(24, Math.floor(inner / n));
        for (let i = 0; i < n; i++) { g.fillStyle = i < m.cursor ? GOLD : PAPER_SHADOW; g.fillRect(bx + i * gap, by, gap - 4, 12); }
      }
      break;
    case 'slots': cells(h, m, bx, by, inner, cols, ch, 2); break;
    case 'cards': cells(h, m, bx, by, inner, cols, ch, 3); break;
    case 'rhythm': drawRhythm(h, m, bx, by, inner); break;
    case 'keep': drawKeep(h, m, bx, by, inner); break;
  }
  flashEdge(h, m, px, py, pw, ph);
}

/** 짧게(·)·길게(━) 박자 칸 + 지금 누르는 길이 막대 */
function drawRhythm(h: Hud, m: MinigameState, x: number, y: number, w: number): void {
  const g = h.ctx, n = Math.max(1, m.steps), gap = 8;
  const cw = Math.min(56, Math.floor((w - gap * (n - 1)) / n)), total = n * cw + (n - 1) * gap;
  const x0 = x + Math.round((w - total) / 2);
  for (let i = 0; i < n; i++) {
    const cx = x0 + i * (cw + gap), done = m.selected[i], cur = i === m.cursor;
    g.fillStyle = OUTLINE; g.fillRect(cx - 1, y - 1, cw + 2, 22);
    g.fillStyle = done ? GOLD_LIGHT : cur ? '#f6e4b8' : PAPER_SHADOW; g.fillRect(cx, y, cw, 20);
    g.fillStyle = done ? GOLD : INK;
    if (m.longs[i]) g.fillRect(cx + 6, y + 8, cw - 12, 4);
    else g.fillRect(cx + Math.round(cw / 2) - 3, y + 7, 6, 6);
    if (cur) { g.strokeStyle = GOLD; g.lineWidth = 2; g.strokeRect(cx + 1, y + 1, cw - 2, 18); g.lineWidth = 1; }
  }
  // 누르는 길이 (긴 박자 기준) — 짧은 박자는 앞쪽 금빛 안에서 떼야 한다
  const by = y + 28;
  g.fillStyle = OUTLINE; g.fillRect(x - 2, by - 2, w + 4, 10);
  g.fillStyle = PAPER_SHADOW; g.fillRect(x, by, w, 6);
  g.fillStyle = m.longs[m.cursor] ? GOLD_LIGHT : '#8a6a3a';
  g.fillRect(x, by, Math.round(w * m.marker), 6);
}

/** 지키기: 금빛 구간이 있는 게이지(지금 높이 = marker, 구간 안이면 밝은 금빛) + 그 아래 모은 시간 막대(progress) */
function drawKeep(h: Hud, m: MinigameState, x: number, y: number, w: number): void {
  const g = h.ctx;
  g.fillStyle = OUTLINE; g.fillRect(x - 2, y - 2, w + 4, 18);
  g.fillStyle = PAPER_SHADOW; g.fillRect(x, y, w, 14);
  // 금빛 구간 (다른 kit 와 같은 금색) — 지금 높이는 그 위의 가는 막대와 눈금
  g.fillStyle = GOLD; g.fillRect(x + Math.round(w * m.zoneStart), y, Math.max(2, Math.round(w * (m.zoneEnd - m.zoneStart))), 14);
  const inBand = m.marker >= m.zoneStart && m.marker <= m.zoneEnd;
  g.fillStyle = inBand ? OK : m.marker > m.zoneEnd ? BAD : WOOD;
  g.fillRect(x, y + 5, Math.round(w * m.marker), 4);
  g.fillStyle = INK; g.fillRect(x + Math.round(w * m.marker) - 1, y - 4, 3, 22);
  // 모은 시간
  const py = y + 24;
  g.fillStyle = OUTLINE; g.fillRect(x - 2, py - 2, w + 4, 10);
  g.fillStyle = PAPER_SHADOW; g.fillRect(x, py, w, 6);
  g.fillStyle = GOLD_LIGHT; g.fillRect(x, py, Math.round(w * m.progress), 6);
}

/** 걷기 kit: pace(기울기 + 북 박자) · heat(열기 막대) · breath(숨 막대) */
function drawWalk(h: Hud, m: MinigameState, x: number, y: number, w: number): void {
  const g = h.ctx;
  if (m.walk === 'heat') {
    // 열기: 가마에 가까울수록 붉게 차오른다
    g.fillStyle = OUTLINE; g.fillRect(x - 2, y - 2, w + 4, 16);
    g.fillStyle = PAPER_SHADOW; g.fillRect(x, y, w, 12);
    const fw = Math.round(w * m.progress);
    const seg = Math.max(1, Math.floor(w / 3));
    for (let k = 0; k < 3; k++) {
      const sx = x + k * seg, sw = Math.min(seg, fw - k * seg);
      if (sw <= 0) break;
      g.fillStyle = k === 0 ? GOLD : k === 1 ? '#e0703a' : BAD;
      g.fillRect(sx, y, sw, 12);
    }
    return;
  }
  // pace·breath: 게이지 (넘치면 멈춤 / 숨 고르기)
  const gw = m.walk === 'pace' ? w - 40 : w;
  g.fillStyle = OUTLINE; g.fillRect(x - 2, y - 2, gw + 4, 16);
  g.fillStyle = PAPER_SHADOW; g.fillRect(x, y, gw, 12);
  g.fillStyle = m.progress > 0.66 ? BAD : m.progress > 0.33 ? GOLD : OK;
  g.fillRect(x, y, Math.round(gw * m.progress), 12);
  if (m.walk === 'pace') {
    // 북: 박자마다 커졌다 잦아드는 원
    const cx = x + w - 14, cy = y + 6, r = 8 + Math.round(m.pulse * 5);
    g.fillStyle = OUTLINE; g.beginPath(); g.arc(cx, cy, r + 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = m.pulse > 0.5 ? GOLD_LIGHT : WOOD; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  }
}

/** 판정 번쩍임: 테두리 한 겹 (성공 초록 · 빗나감 빨강 · 건너뜀 회색) */
function flashEdge(h: Hud, m: MinigameState, px: number, py: number, pw: number, ph: number): void {
  const g = h.ctx;
  if (m.flash && m.flashT > 0) {
    g.globalAlpha = Math.min(1, m.flashT / 0.2) * 0.8;
    g.strokeStyle = m.flash === 'success' ? OK : m.flash === 'miss' ? BAD : WOOD;
    g.lineWidth = 3; g.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    g.lineWidth = 1; g.globalAlpha = 1;
  }
}

/**
 * 이어하기 카드(「이어서 — 장 제목」 / 지금 할 일) 자리 (UI 좌표). 화면 위쪽 가운데, 목표 패널 아래 높이에 두고
 * kit 위젯 자리(widgetTop 위로 8 칸)를 덮지 않는다. widgetTop 이 없으면(위젯 없음) 화면 아래 30% 자리를 비워 둔다 (위젯이 곧 뜰 수 있다).
 * out 에 채워 돌려준다 (프레임마다 객체를 만들지 않게).
 */
export function resumeCardLayout(
  w: number, h: number, edgeTop: number, cardH: number, widgetTop: number | null,
  out: { x: number; y: number; w: number; h: number },
): { x: number; y: number; w: number; h: number } {
  const cw = Math.min(440, w - 24);
  out.w = cw; out.h = cardH; out.x = Math.round((w - cw) / 2);
  const reserve = widgetTop !== null ? widgetTop - 8 : Math.round(h * 0.7) - 8;
  let y = Math.max(8 + edgeTop, Math.round(h * 0.22));
  if (y + cardH > reserve) y = Math.max(8 + edgeTop, reserve - cardH);
  out.y = y;
  return out;
}
