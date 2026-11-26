import { describe, expect, it } from 'vitest';
import { Interactions } from '../src/systems/interaction';
import { wireChapterActions, type WireDeps } from '../src/game/actionWiring';

function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}
const mk = (book: number, chapter: number, stage: string | null): WireDeps => ({
  book, chapter,
  stage: stage ? ({ id: stage } as any) : null,
  interactions: new Interactions(),
  hud: universal(), audio: universal(), particles: universal(), cutscene: universal(), sceneCtx: universal(),
  advanceChapter: () => undefined, loadChapter: () => undefined, switchStage: () => undefined,
  getPick: () => undefined, setPick: () => undefined, getTrait: () => null,
});

describe('wireChapterActions', () => {
  it('3권은 무대와 상관없이 3권 액션을 건다', () => {
    const d = mk(3, 0, 'mamre');
    wireChapterActions(d);
    expect(d.interactions.size).toBeGreaterThan(0);
  });
  it('5권 5장(shechem_bethel)은 단계형 루프를 건다', () => {
    const d = mk(5, 4, 'shechem_bethel');
    wireChapterActions(d);
    expect(d.interactions.get('satan_elder')).toBeTruthy();
  });
  it('1권은 장마다 그 장의 행동만 건다 (들판 11장 · 장막 12장 · 공방 4장)', () => {
    const a = mk(1, 11, 'esau_camp');
    wireChapterActions(a);
    expect(a.interactions.get('esau_return')).toBeTruthy();
    expect(a.interactions.get('esau_eat')).toBeFalsy();
    const b = mk(1, 12, 'esau_camp');
    wireChapterActions(b);
    expect(b.interactions.get('esau_eat')).toBeTruthy();
    expect(b.interactions.get('esau_return')).toBeFalsy();
    const c = mk(1, 3, 'ur_workshop');
    wireChapterActions(c);
    expect(c.interactions.get('inspect_small_idols')).toBeTruthy();
    expect(c.interactions.get('rooftop_stars')).toBeFalsy();
  });
  it('액션 모듈이 없는 장(인트로)은 아무것도 걸지 않는다', () => {
    const d = mk(0, 0, 'ur_workshop');
    wireChapterActions(d);
    expect(d.interactions.size).toBe(0);
  });
});
