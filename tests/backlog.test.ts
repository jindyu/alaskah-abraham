/** 대사 기록(고리 버퍼)·읽기 시간 공식·기록/미니게임 패널 배치 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
import { backlogAt, backlogClear, backlogHeader, backlogPush, backlogScroll, BACKLOG_CAP, citeLabel, createBacklog, drawBacklog, handleBacklogClick } from '../src/ui/hudBacklog';
import { drawMinigame, minigameCells, minigameCellCount, minigameHit, minigameRect } from '../src/ui/hudMinigame';
import { readingSeconds } from '../src/ui/dialogueLayout';
import { createMinigameState } from '../src/systems/actions/kit/types';
import { anyMenuOpen, toggleBacklog, toggleCodex, toggleHelp, type PanelHud } from '../src/game/panelToggles';
import { wrapLines } from '../src/ui/wrap';
import { Hud } from '../src/ui/hud';

describe('읽기 시간 공식', () => {
  it('max(음성+0.8, 2.5+0.07×글자) 이고 12초를 넘지 않는다', () => {
    expect(readingSeconds(10)).toBeCloseTo(3.2);
    expect(readingSeconds(40)).toBeCloseTo(5.3);
    expect(readingSeconds(10, 6)).toBeCloseTo(6.8);
    expect(readingSeconds(10, 1)).toBeCloseTo(3.2); // 짧은 음성이면 글자 수 기준
    expect(readingSeconds(500)).toBe(12);
    expect(readingSeconds(5, 30)).toBe(12);
  });
  it('Hud.showDialogue 는 공식대로 머문다 (부른 쪽이 더 길게 달라면 그만큼)', () => {
    const fake = { activeDialogue: null as null | { life: number }, backlog: createBacklog(), onBlip: undefined } as never;
    Hud.prototype.showDialogue.call(fake, '아브람', '가'.repeat(40));
    expect((fake as { activeDialogue: { life: number } }).activeDialogue.life).toBeCloseTo(5.3);
    Hud.prototype.showDialogue.call(fake, null, '짧다', 8);
    expect((fake as { activeDialogue: { life: number } }).activeDialogue.life).toBe(8);
    Hud.prototype.showDialogue.call(fake, null, '짧다', 0, { voiceSec: 9 });
    expect((fake as { activeDialogue: { life: number } }).activeDialogue.life).toBeCloseTo(9.8);
  });
  it('화자 대사는 막 뜬 직후엔 넘어가지 않고 이후 E·클릭으로 넘어간다', () => {
    const fake = { activeDialogue: { speaker: '데라', text: 'x', age: 0.1, life: 6 } } as never;
    expect(Hud.prototype.advanceDialogue.call(fake)).toBe(false);
    (fake as { activeDialogue: { age: number } }).activeDialogue.age = 1;
    expect(Hud.prototype.advanceDialogue.call(fake)).toBe(true);
    expect((fake as { activeDialogue: { age: number; life: number } }).activeDialogue.age).toBeCloseTo(5.65);
    const narr = { activeDialogue: { speaker: null, text: 'x', age: 1, life: 6 } } as never;
    expect(Hud.prototype.advanceDialogue.call(narr)).toBe(false);
  });
});

describe('기록 고리 버퍼', () => {
  it('최근 60줄만 남기고 오래된 것부터 밀려난다 (칸 객체를 새로 만들지 않는다)', () => {
    const b = createBacklog();
    const slots = b.entries.slice();
    for (let i = 0; i < 75; i++) backlogPush(b, '롯', `줄 ${i}`);
    expect(b.count).toBe(BACKLOG_CAP);
    expect(backlogAt(b, 0).text).toBe('줄 15');
    expect(backlogAt(b, 59).text).toBe('줄 74');
    expect(b.entries.length).toBe(BACKLOG_CAP);
    for (let i = 0; i < BACKLOG_CAP; i++) expect(b.entries[i]).toBe(slots[i]);
  });
  it('같은 줄 연속은 쌓지 않고, 머리글·문헌 표기를 담는다', () => {
    const b = createBacklog();
    backlogHeader(b, '제1권 · 우르');
    backlogHeader(b, '제1권 · 우르');
    expect(backlogPush(b, '데라', '우상을 팔아라', 'tradition', '야살 12')).toBe(true);
    expect(backlogPush(b, '데라', '우상을 팔아라')).toBe(false);
    expect(backlogPush(b, null, '   ')).toBe(false);
    expect(b.count).toBe(2);
    expect(backlogAt(b, 0).header).toBe(true);
    expect(backlogAt(b, 1)).toMatchObject({ src: 'tradition', cite: '야살 12', speaker: '데라' });
    backlogClear(b);
    expect(b.count).toBe(0);
  });
  it('스크롤은 범위 안이고, 읽는 중에 새 줄이 와도 읽던 자리가 유지된다', () => {
    const b = createBacklog();
    for (let i = 0; i < 5; i++) backlogPush(b, null, `줄 ${i}`);
    backlogScroll(b, -1); backlogScroll(b, -1);
    expect(b.scroll).toBe(2);
    backlogPush(b, null, '새 줄');
    expect(b.scroll).toBe(3);
    for (let i = 0; i < 20; i++) backlogScroll(b, -1);
    expect(b.scroll).toBe(b.count - 1);
    for (let i = 0; i < 20; i++) backlogScroll(b, 1);
    expect(b.scroll).toBe(0);
  });
  it('출처 글은 같은 문자열 객체를 재사용한다', () => {
    expect(citeLabel('bible', '창 11:31')).toBe('성경 · 창 11:31');
    expect(citeLabel('tradition', '야살 12')).toBe('전승 · 야살 12');
    expect(citeLabel('story')).toBe('각색');
  });
});

describe('패널 열기·닫기 규칙', () => {
  const mk = (): PanelHud => ({ chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 }, pauseMenu: { open: false }, help: { open: false }, codex: { open: false }, backlog: { open: false }, choice: null });
  it('L 은 열고 닫으며, 다른 메뉴나 선택지가 있으면 열지 않고, 열린 동안은 도움말·도감이 막힌다', () => {
    const h = mk();
    expect(toggleBacklog(h)).toBe(true);
    expect(anyMenuOpen(h)).toBe(true);
    expect(toggleCodex(h, false)).toBe(false);
    toggleHelp(h, false);
    expect(h.backlog!.open).toBe(false); // 도움말이 열리며 기록을 닫음
    expect(h.help.open).toBe(true);
    expect(toggleBacklog(h)).toBe(false);
    h.help.open = false; h.choice = {};
    expect(toggleBacklog(h)).toBe(false);
  });
});

/** 그리기 함수를 DOM 없이 돌리는 가짜 Hud (글자 폭 = 글자 수 × 7) */
function fakeHud(w: number, h: number, touch: boolean) {
  const ctx = new Proxy({} as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : () => undefined), set: (t, p, v) => { t[p as string] = v; return true; } });
  const el = (s: string) => ({ s, width: s.length * 7 });
  const fr = { L: () => 0, T: () => 0, R: () => 0, B: () => 0 };
  return {
    ctx, w, h, cssW: w, cssH: h, cssScale: 1, touch, time: 0, backlog: createBacklog(),
    edge: { left: 0, right: 0, top: 0, bottom: 0 },
    grow: () => 0, panel: () => undefined, frame: () => fr, fillIn: () => undefined, put: () => undefined,
    txt: (s: string) => el(s), tw: (e: { width: number }) => e.width,
    fitTxt: (s: string) => el(s),
    wrapMemo: (s: string, maxW: number, _size: number, maxLines: number) => wrapLines(s, maxW, (x) => x.length * 7, maxLines),
  };
}

describe.each([[360, 640, true], [960, 600, false]])('기록·미니게임 패널 배치 %ix%i', (w, h, touch) => {
  it('기록 패널과 ✕ 는 화면 안이고 ✕ 와 바깥 탭으로 닫힌다', () => {
    const hud = fakeHud(w, h, touch);
    for (let i = 0; i < 30; i++) backlogPush(hud.backlog, '아브람', `아주 긴 대사 ${i} `.repeat(6));
    hud.backlog.open = true;
    drawBacklog(hud as never);
    const p = hud.backlog.panelRect, c = hud.backlog.closeRect;
    expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.x + p.w).toBeLessThanOrEqual(w); expect(p.y + p.h).toBeLessThanOrEqual(h);
    expect(c.x).toBeGreaterThanOrEqual(p.x); expect(c.x + c.w).toBeLessThanOrEqual(p.x + p.w);
    expect(handleBacklogClick(hud as never, p.x + 20, p.y + 100)).toBe(true);
    expect(hud.backlog.open).toBe(true);
    expect(handleBacklogClick(hud as never, c.x + 2, c.y + 2)).toBe(true);
    expect(hud.backlog.open).toBe(false);
    hud.backlog.open = true;
    handleBacklogClick(hud as never, 1, 1);
    expect(hud.backlog.open).toBe(false);
  });
  it('미니게임 위젯은 모든 종류에서 화면 안에 들어가고 칸이 겹치지 않는다', () => {
    const hud = fakeHud(w, h, touch);
    const items = ['양', '물', '빵', '천막', '기름', '무화과', '활', '돌'];
    for (const kind of ['timing', 'charge', 'hold', 'sequence', 'slots', 'cards', 'stealth'] as const) {
      const m = createMinigameState(kind, '짧은 지시', kind === 'sequence' ? items.slice(0, 4) : items);
      m.steps = 3; m.flash = 'success'; m.flashT = 0.2;
      drawMinigame(hud as never, m);
      const r = minigameRect;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(w); expect(r.y + r.h).toBeLessThanOrEqual(h);
      if (kind === 'slots' || kind === 'cards' || kind === 'sequence') {
        expect(minigameCellCount).toBeGreaterThan(0);
        for (let i = 0; i < minigameCellCount; i++) {
          const a = minigameCells[i];
          expect(a.x).toBeGreaterThanOrEqual(r.x); expect(a.x + a.w).toBeLessThanOrEqual(r.x + r.w);
          expect(a.y + a.h).toBeLessThanOrEqual(r.y + r.h);
          expect(minigameHit(a.x + 1, a.y + 1)).toBe(i);
        }
      }
    }
  });
});
