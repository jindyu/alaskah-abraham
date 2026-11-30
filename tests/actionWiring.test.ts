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
  // 1권 무대는 장 명세가 원본이다 (0·1·10장 장막, 2·6장 궁정, 11장 들판 …). 장마다 그 장의 장 논리만 건다
  it('1권은 장마다 그 장의 장 논리만 건다 (하란 9장 · 야곱의 장막 12장 · 공방 3장 · 장막 0장 · 들판 11장)', () => {
    const a = mk(1, 9, 'haran');
    wireChapterActions(a);
    expect(a.interactions.get('the_call')).toBeTruthy();
    expect(a.interactions.get('jacob_looks')).toBeFalsy();
    const b = mk(1, 12, 'esau_camp');
    wireChapterActions(b);
    expect(b.interactions.get('jacob_looks')).toBeTruthy();
    expect(b.interactions.get('the_call')).toBeFalsy();
    const c = mk(1, 3, 'ur_workshop');
    wireChapterActions(c);
    expect(c.interactions.get('carve_eyes')).toBeTruthy();
    expect(c.interactions.get('gaze_sun')).toBeFalsy();
    const t = mk(1, 0, 'abraham_tent');
    wireChapterActions(t);
    expect(t.interactions.get('sand_table')).toBeTruthy();
    const f = mk(1, 11, 'esau_field');
    wireChapterActions(f);
    expect(f.interactions.get('old_king')).toBeTruthy();
  });
  it('1권은 액자(frame)를 받아 0장 모래판에서 전설층으로 옮긴다', () => {
    const d = mk(1, 0, 'abraham_tent');
    const shifts: string[] = [];
    d.frame = { shift: (to: string) => { shifts.push(to); return true; } } as any;
    d.getPick = () => undefined;
    wireChapterActions(d);
    const order = ['hang_game_take', 'hang_game_hoist_done', 'dress_game_done', 'stoke_brazier_done', 'roast_game_done', 'ask_story', 'sand_table'];
    for (const id of order) d.interactions.get(id)!.act();
    expect(shifts).toEqual(['legend']);
  });
  it('2권 이후는 1권의 새 갈래를 옛 갈래 이름으로 읽는다 (아버지를 감쌈 → 침묵으로 맞섬)', () => {
    const d = mk(2, 4, 'ur_palace');
    d.getPick = (id) => (id === 'palace_answer' ? '아버지를 감쌈' : undefined);
    wireChapterActions(d);
    expect(d.interactions.get('war_hush')).toBeTruthy();
    expect(d.interactions.get('war_boast')).toBeFalsy();
  });
  it('액션 모듈이 없는 장(인트로)은 아무것도 걸지 않는다', () => {
    const d = mk(0, 0, 'ur_workshop');
    wireChapterActions(d);
    expect(d.interactions.size).toBe(0);
  });
});
