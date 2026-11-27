import type { Hud } from './hud';
import { INK, INK_SOFT, PAPER_SHADOW, WOOD } from './theme';
import { tr } from '../i18n/tr';

/** 대사 기록 화면 (L 키·터치 단추). 본 대사·자막·안내를 최근 60줄 고리 버퍼에 쌓고 캔버스에 그린다. 프레임당 할당 없음. */

export type LineSrc = 'bible' | 'tradition' | 'story';
/** 줄이 가질 수 있는 문헌 표기 — 화면 곳곳에는 그리지 않고 기록 화면에서만 흐리게 보인다 */
export interface CiteFields { src?: LineSrc; cite?: string }

export const BACKLOG_CAP = 60;

export interface BacklogEntry { header: boolean; speaker: string | null; text: string; src: LineSrc | undefined; cite: string | undefined }
interface Rect { x: number; y: number; w: number; h: number }

export interface Backlog {
  open: boolean;
  /** 맨 아래(최신)에서 위로 몇 줄 올라갔나 */
  scroll: number;
  readonly entries: BacklogEntry[];
  /** 다음에 쓸 칸 */
  head: number;
  count: number;
  readonly panelRect: Rect;
  readonly closeRect: Rect;
}

export function createBacklog(): Backlog {
  const entries: BacklogEntry[] = [];
  for (let i = 0; i < BACKLOG_CAP; i++) entries.push({ header: false, speaker: null, text: '', src: undefined, cite: undefined });
  return { open: false, scroll: 0, entries, head: 0, count: 0, panelRect: { x: 0, y: 0, w: 0, h: 0 }, closeRect: { x: 0, y: 0, w: 0, h: 0 } };
}

/** 오래된 순 i번째 (0 = 가장 오래된 것) */
export function backlogAt(b: Backlog, i: number): BacklogEntry {
  return b.entries[(b.head - b.count + i + BACKLOG_CAP * 2) % BACKLOG_CAP];
}

function slot(b: Backlog): BacklogEntry {
  const e = b.entries[b.head];
  b.head = (b.head + 1) % BACKLOG_CAP;
  if (b.count < BACKLOG_CAP) b.count++;
  if (b.scroll > 0) b.scroll = Math.min(b.scroll + 1, b.count - 1); // 읽던 자리는 그대로
  return e;
}

/** 본 줄을 기록. 바로 앞 줄과 화자·글이 같으면(같은 줄을 다시 띄운 것) 쌓지 않는다 */
export function backlogPush(b: Backlog, speaker: string | null, text: string, src?: LineSrc, cite?: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (b.count > 0) {
    const last = backlogAt(b, b.count - 1);
    if (!last.header && last.text === t && last.speaker === speaker) return false;
  }
  const e = slot(b);
  e.header = false; e.speaker = speaker; e.text = t; e.src = src; e.cite = cite;
  return true;
}

/** 장 머리글 한 줄 (같은 머리글이 연달아 오면 무시) */
export function backlogHeader(b: Backlog, title: string): void {
  if (b.count > 0) { const last = backlogAt(b, b.count - 1); if (last.header && last.text === title) return; }
  const e = slot(b);
  e.header = true; e.speaker = null; e.text = title; e.src = undefined; e.cite = undefined;
}

export function backlogClear(b: Backlog): void { b.count = 0; b.head = 0; b.scroll = 0; }

export function backlogScroll(b: Backlog, dy: number): void {
  b.scroll = Math.max(0, Math.min(Math.max(0, b.count - 1), b.scroll + (dy < 0 ? 1 : dy > 0 ? -1 : 0)));
}

// ── 문헌 표기 글 (조합한 글을 한 번만 만들어 재사용) ──
const CITE_CACHE = new Map<string, Map<string, string>>([['bible', new Map()], ['tradition', new Map()], ['story', new Map()]]);
export function citeLabel(src: LineSrc, cite?: string): string {
  const m = CITE_CACHE.get(src)!, k = cite ?? '';
  let s = m.get(k);
  if (s === undefined) {
    const head = src === 'bible' ? tr('성경') : src === 'tradition' ? tr('전승') : tr('각색');
    s = src !== 'story' && k ? `${head} · ${k}` : head;
    m.set(k, s);
  }
  return s;
}

/** 기록 화면 그리기 (hud.backlog.open 일 때만 hudFrame 이 부름) */
export function drawBacklog(h: Hud): void {
  const g = h.ctx, b = h.backlog;
  g.fillStyle = 'rgba(0, 0, 0, 0.65)';
  g.fillRect(0, 0, h.w, h.h);
  const e = h.edge;
  const mw = Math.min(560, h.w - 24 - e.left - e.right);
  const mh = Math.min(460, h.h - 24 - e.top - e.bottom);
  const mx = Math.round((h.w - mw) / 2), my = Math.round((h.h - mh) / 2);
  h.panel(mx, my, mw, mh);
  { const r = b.panelRect; r.x = mx; r.y = my; r.w = mw; r.h = mh; }

  const cr = b.closeRect;
  cr.w = 26; cr.h = 22; cr.x = mx + mw - cr.w - 10; cr.y = my + 10;
  g.fillStyle = PAPER_SHADOW; g.fillRect(cr.x, cr.y, cr.w, cr.h);
  g.strokeStyle = WOOD; g.lineWidth = 1; g.strokeRect(cr.x + 0.5, cr.y + 0.5, cr.w - 1, cr.h - 1);
  const xs = h.txt('✕', 13, INK);
  h.put(xs, cr.x + Math.round((cr.w - h.tw(xs)) / 2), cr.y + 3);

  const title = h.txt('이야기 기록', 14, INK);
  h.put(title, mx + 22, my + 14);
  g.fillStyle = '#c8b496'; g.fillRect(mx + 18, my + 38, mw - 36, 1);

  const ix = mx + 22, iw = mw - 44, top = my + 46, bottom = my + mh - 16;
  if (b.count === 0) {
    const t = h.txt('아직 기록이 없다', 12, INK_SOFT);
    h.put(t, mx + Math.round((mw - h.tw(t)) / 2), my + Math.round(mh / 2));
    return;
  }
  g.save();
  g.beginPath(); g.rect(mx + 10, top, mw - 20, bottom - top); g.clip();
  let y = bottom;
  const lh = 17 + h.grow(12);
  for (let i = b.count - 1 - b.scroll; i >= 0; i--) {
    const en = backlogAt(b, i);
    if (en.header) {
      const t = h.fitTxt(en.text, 12, '#8a5a1e', iw);
      y -= 24 + h.grow(12);
      h.put(t, ix, y + 4);
      g.fillStyle = '#c8b496'; g.fillRect(ix, y + 22 + h.grow(12), iw, 1);
    } else {
      const lines = h.wrapMemo(en.text, iw, 12, 6);
      const tag = en.src ? citeLabel(en.src, en.cite) : '';
      const hasHead = !!en.speaker || tag !== '';
      const eh = lines.length * lh + (hasHead ? 14 + h.grow(10) : 0) + 8;
      y -= eh;
      let ty = y;
      if (hasHead) {
        let hx = ix;
        if (en.speaker) { const s = h.txt(en.speaker, 10, '#8a5a1e'); h.put(s, hx, ty); hx += h.tw(s) + 8; }
        if (tag) { const c = h.txt(tag, 9, '#9a8a72'); h.put(c, hx, ty + 1); } // 작고 흐리게 (출처)
        ty += 14 + h.grow(10);
      }
      for (let k = 0; k < lines.length; k++) h.put(h.txt(lines[k], 12, INK), ix, ty + k * lh);
    }
    if (y < top) break;
    y -= 2;
  }
  g.restore();
  if (b.scroll > 0) { const t = h.txt('▼ 최근 보기: 아래로', 9, INK_SOFT); h.put(t, mx + mw - h.tw(t) - 16, my + mh - 16); }
}

/** 클릭: ✕·바깥은 닫고, 안쪽은 그냥 삼킨다 */
export function handleBacklogClick(h: Hud, x: number, y: number): boolean {
  const b = h.backlog;
  if (!b.open) return false;
  const pr = b.panelRect, cr = b.closeRect;
  if (pr.w > 0 && (x < pr.x || x > pr.x + pr.w || y < pr.y || y > pr.y + pr.h)) { b.open = false; return true; }
  if (cr.w > 0 && x >= cr.x && x <= cr.x + cr.w && y >= cr.y && y <= cr.y + cr.h) { b.open = false; return true; }
  return true;
}
