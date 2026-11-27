/**
 * 컷신 키 회귀: JSON 대사는 길게 누른 키의 반복으로 넘어가지 않고, 넘길 구간이 없는 연출에서 Esc 는 일시정지로 간다.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
import { PanelStack } from '../src/game/panels';
import { installMenus } from '../src/game/menus';
import { Cutscene, SKIP_BEGIN, SKIP_END } from '../src/systems/cutscene/cutscene';
import type { AudioManager } from '../src/audio/audioManager';
import type { CutsceneEngine } from '../src/systems/cutscene/cutsceneEngine';

const key = (code: string, repeat = false): KeyboardEvent => ({ code, repeat }) as unknown as KeyboardEvent;

function setup(cutscene: Cutscene, engineRunning: boolean) {
  const hud = {
    choice: null, chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 }, chapterPressIndex: -1,
    pauseMenu: { open: false, selectedItem: 0 }, help: { open: false }, codex: { open: false, selectedIndex: 0, entries: [] },
    toast: () => undefined,
  };
  const panels = new PanelStack();
  const cutsceneEngine = { running: engineRunning, advance: vi.fn() };
  installMenus({
    audio: { playSfx: vi.fn() } as unknown as AudioManager, hud: hud as never, panels, cutscene, cutsceneEngine: cutsceneEngine as unknown as CutsceneEngine,
    loadChapter: () => undefined, getBook: () => 0, getChapter: () => 0, lifecycle: () => ({}) as never, advance: () => undefined,
  });
  return { panels, cutsceneEngine };
}

describe('JSON 대사 넘기기는 키 반복을 받지 않는다', () => {
  it('E 를 누르고 있으면 첫 입력만 넘긴다', () => {
    const { panels, cutsceneEngine } = setup(new Cutscene({}), true);
    expect(panels.routeKey(key('KeyE'))).toBe(true);
    expect(panels.routeKey(key('KeyE', true))).toBe(true); // 삼키되
    expect(panels.routeKey(key('Space', true))).toBe(true);
    expect(cutsceneEngine.advance).toHaveBeenCalledOnce(); // 넘기지 않는다
  });
});

describe('Esc: 넘길 구간이 없는 연출에서는 일시정지로', () => {
  it('구간이 없으면 컷신이 Esc 를 삼키지 않는다 (bindInput 이 일시정지를 연다)', () => {
    const cs = new Cutscene({});
    cs.play([{ wait: 10 }], undefined, 'plain');
    expect(cs.canSkipRegion()).toBe(false);
    const { panels } = setup(cs, false);
    expect(panels.routeKey(key('Escape'))).toBe(false);
    expect(cs.running).toBe(true);
  });
  it('넘기기 구간 안이면 Esc 는 구간 건너뛰기', () => {
    const cs = new Cutscene({});
    let after = false;
    cs.play([{ mark: SKIP_BEGIN }, { wait: 10 }, { mark: SKIP_END }, { do: () => { after = true; } }, { wait: 10 }], undefined, 'region');
    expect(cs.canSkipRegion()).toBe(true);
    const { panels } = setup(cs, false);
    expect(panels.routeKey(key('Escape'))).toBe(true);
    expect(after).toBe(true);
  });
});
