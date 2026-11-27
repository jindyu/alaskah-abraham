import type { Hud } from './hud';
import { INK, INK_SOFT, OUTLINE, PAPER_SHADOW, WOOD } from './theme';
import { dockBottom } from './hudDialogue';
import type { MinigameState } from '../systems/actions/kit/types';

/** 손맛 kit 위젯 (hud.minigame 이 null 이 아닐 때). 화면 아래쪽 가운데에 작은 패널 하나만 그린다 — 폰 세로 화면에서도 폭 360 안. */

const GOLD = '#e0a33a', GOLD_LIGHT = '#ffd978', OK = '#5fae5a', BAD = '#c9553f';
const MAX_CELLS = 12;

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
  return Math.ceil(n / cols) * (ch + gap) - gap;
}

export function drawMinigame(h: Hud, m: MinigameState): void {
  const g = h.ctx, e = h.edge;
  const pw = Math.min(360, h.w - 16 - e.left - e.right);
  const inner = pw - 32;
  let ph = 70;
  const slotsLike = m.kind === 'slots' || m.kind === 'cards' || m.kind === 'sequence';
  const cols = m.kind === 'cards' ? Math.max(1, Math.min(m.items.length, pw < 340 ? 2 : 3)) : m.kind === 'slots' ? (pw < 340 ? 3 : 4) : Math.max(1, Math.min(m.items.length, 4));
  const ch = m.kind === 'cards' ? 52 : m.kind === 'sequence' ? 30 : 40;
  if (slotsLike) ph = 54 + Math.ceil(Math.min(m.items.length, MAX_CELLS) / cols) * (ch + 6);
  if (m.kind === 'hold') ph = 120;
  if (m.kind === 'sequence' && m.items.length === 0) ph = 76;
  const px = Math.round((h.w - pw) / 2);
  const py = Math.max(8 + e.top, Math.round(h.h - ph - 70 - dockBottom(h)));
  h.panel(px, py, pw, ph);
  { const r = minigameRect; r.x = px; r.y = py; r.w = pw; r.h = ph; }
  minigameCellCount = 0;

  const label = h.fitTxt(m.label, 12, INK, inner - 40);
  h.put(label, px + 16, py + 12);
  if (m.steps > 1 && m.kind !== 'stealth') {
    const st = h.txt(`${Math.min(m.step, m.steps)}/${m.steps}`, 11, INK_SOFT);
    h.put(st, px + pw - 16 - h.tw(st), py + 13);
  }
  const bx = px + 16, by = py + 36;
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
  }
  // 판정 번쩍임: 테두리 한 겹 (성공 초록 · 빗나감 빨강 · 건너뜀 회색)
  if (m.flash && m.flashT > 0) {
    g.globalAlpha = Math.min(1, m.flashT / 0.2) * 0.8;
    g.strokeStyle = m.flash === 'success' ? OK : m.flash === 'miss' ? BAD : WOOD;
    g.lineWidth = 3; g.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    g.lineWidth = 1; g.globalAlpha = 1;
  }
}
