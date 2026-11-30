import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-ignore — 순수 JS 모듈 (tools/qa), 타입 없음
import { evaluateShot, resolveShot, iou, insideFrac, worstOf } from '../tools/qa/shotCheck.mjs';

const ROOT = path.resolve(__dirname, '..');
const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/qa/book1Shots.json'), 'utf8'));
const md = fs.readFileSync(path.join(ROOT, 'docs/BOOK1_SHOTS.md'), 'utf8');
type Sub = { name: string; kind: string; region?: string | number[]; required?: boolean; absent?: boolean; above?: string };
type Def = { id: string; phase: string; subjects: Sub[] };
const shots: Def[] = doc.shots;

describe('book1Shots.json (R4-C 샷 조건)', () => {
  it('id 형식·중복 없음·모든 장에 도입/행동/결과', () => {
    const ids = shots.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of shots) {
      expect(s.id).toMatch(/^ch(0\d|1[0-2])_(intro|kit|result)(_[a-z0-9]+)*$/);
      expect(s.id.split('_')[1]).toBe(s.phase);
    }
    for (let ch = 0; ch < 13; ch++) {
      const p = `ch${String(ch).padStart(2, '0')}_`;
      for (const ph of ['intro', 'kit', 'result']) expect(ids.some((id) => id.startsWith(p + ph)), p + ph).toBe(true);
    }
  });

  it('대상 이름이 컷 안에서 겹치지 않고, 영역·위 관계가 실제로 있다', () => {
    for (const s of shots) {
      const names = s.subjects.map((x) => x.name);
      expect(new Set(names).size, s.id).toBe(names.length);
      for (const x of s.subjects) {
        if (typeof x.region === 'string') expect(doc.regions[x.region], `${s.id}.${x.name}`).toBeDefined();
        if (x.above) expect(names, `${s.id}.${x.name}.above`).toContain(x.above);
        expect(['char', 'prop', 'group', 'fx']).toContain(x.kind);
      }
      if (s.phase === 'kit') expect(names, s.id).toContain('player');
    }
  });

  it('BOOK1_SHOTS.md (사람이 읽는 원본) 에 모든 id 가 적혀 있다', () => {
    for (const s of shots) expect(md.includes('`' + s.id + '`'), s.id).toBe(true);
  });

  it('게임 코드의 shotMark 문자열 id 는 모두 JSON 에 있다 (오타 방지)', () => {
    const known = new Set(shots.map((s) => s.id));
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.ts$/.test(e.name)) {
          const src = fs.readFileSync(p, 'utf8');
          for (const m of src.matchAll(/shotMark\(\s*(['"])([^'"]+)\1/g)) if (!known.has(m[2])) bad.push(`${path.relative(ROOT, p)}: ${m[2]}`);
        }
      }
    };
    walk(path.join(ROOT, 'src'));
    expect(bad).toEqual([]);
  });
});

/** shotInfo() 모양의 가짜 측정 */
const info = (subs: Record<string, number[] | null>, hud: Record<string, unknown> = {}) => ({
  id: 'x', seq: 1, camera: { tilt: 30, framing: 1 },
  subjects: Object.entries(subs).map(([name, f]) => ({ name, visible: !!f, inScene: true, bbox: f ? { px: f, f } : null })),
  hudRects: { widget: null, dialogue: null, letterbox: null, ...hud },
});
const px = (meanLum = 0.2, voidFrac = 0) => ({ meanLum, voidFrac });
const def = (id: string) => shots.find((s) => s.id === id)!;

describe('evaluateShot (R4-C 판정)', () => {
  it('겹침·안쪽 비율 기본 계산', () => {
    expect(iou([0, 0, 1, 1], [0, 0, 1, 1])).toBe(1);
    expect(iou([0, 0, 1, 1], [2, 2, 3, 3])).toBe(0);
    expect(insideFrac([0, 0, 1, 1], [0, 0, 0.5, 1])).toBeCloseTo(0.5);
  });

  it('가운데 60% 안 두 대상 → PASS, 밖으로 나가면 region FAIL', () => {
    const d = def('ch12_intro');
    expect(evaluateShot(d, doc, info({ cauldron: [0.4, 0.4, 0.6, 0.6] }), px()).status).toBe('PASS');
    const r = evaluateShot(d, doc, info({ cauldron: [0.05, 0.4, 0.25, 0.6] }), px());
    expect(r.status).toBe('FAIL');
    expect(r.fails[0].cond).toBe('region');
  });

  it('필수 대상이 없거나 안 보이면 FAIL, 선택 대상은 메모만', () => {
    const d = def('ch12_intro');
    expect(evaluateShot(d, doc, info({}), px()).fails[0].cond).toBe('subject');
    expect(evaluateShot(d, doc, info({ cauldron: null }), px()).fails[0].cond).toBe('visible');
    const ok = evaluateShot(d, doc, info({ cauldron: [0.4, 0.4, 0.6, 0.6], jacob: null }), px());
    expect(ok.status).toBe('PASS');
    expect(ok.notes.length).toBeGreaterThan(0);
  });

  it('높이 비율 (7장 인물 1/3 이상) — 세로 화면은 heightScale 로 줄인다', () => {
    const d = def('ch07_result_terah');
    expect(evaluateShot(d, doc, info({ terah: [0.45, 0.4, 0.55, 0.6] }), px()).fails.map((f: { cond: string }) => f.cond)).toContain('height');
    expect(evaluateShot(d, doc, info({ terah: [0.45, 0.3, 0.55, 0.7] }), px()).status).toBe('PASS');
    // 세로: 0.2 높이면 0.333*0.34 ≈ 0.113 을 넘는다
    expect(evaluateShot(d, doc, info({ terah: [0.45, 0.4, 0.55, 0.6] }), px(), { portrait: true }).status).toBe('PASS');
    expect(resolveShot(d, doc, true).subjects[0].height[0]).toBeCloseTo(0.333 * doc.portrait.heightScale);
  });

  it('인물끼리 겹치면 overlap FAIL', () => {
    const r = evaluateShot(def('ch03_result_twoshot'), doc, info({ abram: [0.4, 0.3, 0.5, 0.6], terah: [0.41, 0.3, 0.51, 0.6], carved_idol: [0.6, 0.4, 0.65, 0.5], roof: null }), px());
    expect(r.fails.map((f: { cond: string }) => f.cond)).toEqual(['overlap']);
  });

  it('없어야 할 대상(지붕)이 화면에 있으면 absent FAIL', () => {
    const r = evaluateShot(def('ch03_result_twoshot'), doc, info({ abram: [0.3, 0.3, 0.4, 0.6], terah: [0.6, 0.3, 0.7, 0.6], carved_idol: [0.45, 0.4, 0.55, 0.5], roof: [0, 0, 1, 0.3] }), px());
    expect(r.fails.map((f: { cond: string }) => f.cond)).toEqual(['absent']);
  });

  it('행동 컷: 대상이 주인공 위·위젯 띠 밖이어야 한다', () => {
    const d = def('ch09_kit');
    const widget = { f: [0.3, 0.72, 0.7, 0.9] };
    expect(evaluateShot(d, doc, info({ player: [0.47, 0.4, 0.53, 0.58], grave_stone: [0.45, 0.2, 0.55, 0.35] }, { widget }), px()).status).toBe('PASS');
    const r = evaluateShot(d, doc, info({ player: [0.47, 0.3, 0.53, 0.48], grave_stone: [0.45, 0.5, 0.55, 0.78] }, { widget }), px());
    const conds = r.fails.map((f: { cond: string }) => f.cond);
    expect(conds).toContain('above');
    expect(conds).toContain('region');
    expect(conds).toContain('hud');
  });

  it('별칭(hero→player)과 행동 컷 대상 이름 대체', () => {
    const r = evaluateShot(def('ch09_kit'), doc, info({ hero: [0.47, 0.4, 0.53, 0.58], headstone: [0.45, 0.2, 0.55, 0.35] }), px());
    expect(r.status).toBe('PASS');
    expect(r.notes.join(' ')).toContain('headstone');
  });

  it('검은 화면·빈 공간 비율', () => {
    const d = def('ch12_result_tent');
    const subs = { dark_tent: [0.4, 0.05, 0.6, 0.25] };
    expect(evaluateShot(d, doc, info(subs), px(0.2, 0)).status).toBe('PASS');
    expect(evaluateShot(d, doc, info(subs), px(0.01, 0)).fails[0].cond).toBe('lum');
    expect(evaluateShot(d, doc, info(subs), px(0.2, 0.6)).fails[0].cond).toBe('void');
    expect(evaluateShot(d, doc, info(subs), null).fails[0].cond).toBe('pixels');
  });

  it('여러 번 찍힌 컷은 하나라도 실패면 FAIL, 없으면 NOT MARKED', () => {
    expect(worstOf([])).toBe('NOT MARKED');
    expect(worstOf([{ status: 'PASS' }, { status: 'FAIL' }])).toBe('FAIL');
    expect(worstOf([{ status: 'PASS' }])).toBe('PASS');
  });
});
