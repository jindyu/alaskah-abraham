/** 1권 13장을 메모리에서 끝까지 플레이한다 — 갈래 A/B/C 로 선택을 바꿔 가며 기록·성향·회수·완료를 확인한다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 240000 });

import { playChapter, setupChapter, type Played } from './book1Harness';
import { getBook1Spec, getChapterSpec, type Beat } from '../src/data/chapterSpec/schema';
import { CHOICE_LEDGER, choiceById } from '../src/game/choiceLedger';
import { esauHeartPreludeSteps } from '../src/systems/actions/book1/ch08';
import { TRAIT_OF, NEUTRAL_TAGS, dominantTrait } from '../src/game/storyFlags';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';

const spec = getBook1Spec();
const has = (p: Played, b: Beat): boolean => p.lines.some((l) => l.includes(b.text));

/** 8장 막간: 장 흐름이 만드는 막간 단계에서 esau_heart_1 을 고른다 */
function playPrelude(picks: Map<string, string>, pick: number): string[] {
  const captions: string[] = [];
  const hud = {
    picks,
    showChoice(_p: string, opts: unknown[], cb: (i: number) => void) { cb(Math.min(pick, opts.length - 1)); },
  };
  const steps = esauHeartPreludeSteps({ hud } as any, getChapterSpec(8)!);
  for (const s of steps as Array<Record<string, any>>) {
    if (typeof s.do === 'function') s.do();
    else if (typeof s.until === 'function') expect(s.until()).toBe(true);
    else if (typeof s.caption === 'string' && s.caption) captions.push(s.caption);
  }
  return captions;
}

interface Run { picks: Map<string, string>; played: Played[] }

/** 선택마다 mode 번째 갈래 (갈래 수보다 크면 마지막) */
function playBook(mode: number, missFirst = false): Run {
  const picks = new Map<string, string>();
  const played: Played[] = [];
  for (let ch = 0; ch < 13; ch++) {
    if (ch === 8) playPrelude(picks, mode);
    const s = setupChapter(ch, picks, (_id, n) => Math.min(mode, n - 1));
    playChapter(s, { missFirst });
    played.push(s.played);
  }
  return { picks, played };
}

describe('1권 메모리 완주 (갈래 A/B/C)', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  const runs: Run[] = [];
  it('세 갈래 모두 13장을 끝까지 플레이하고, 장마다 완료는 정확히 한 번이다', () => {
    for (const mode of [0, 1, 2]) {
      const run = playBook(mode, mode === 1);
      run.played.forEach((p, ch) => expect(p.completed, `갈래 ${mode} · ${ch}장 완료`).toBe(1));
      runs.push(run);
    }
  });

  it('모든 선택이 기록되고, 갈래 이름은 레지스트리·성향표에 있다', () => {
    for (const [mode, run] of runs.entries()) {
      for (const c of CHOICE_LEDGER) {
        const tag = run.picks.get(c.id);
        expect(tag, `갈래 ${mode}: ${c.id}`).toBeDefined();
        expect(c.options.some((o) => o.tag === tag)).toBe(true);
        expect(tag! in TRAIT_OF || NEUTRAL_TAGS.has(tag!), tag).toBe(true);
      }
    }
    // A/B/C 는 서로 다른 갈래를 남긴다
    const sig = runs.map((r) => CHOICE_LEDGER.map((c) => r.picks.get(c.id)).join('|'));
    expect(new Set(sig).size).toBe(3);
    // 성향이 계산된다 (1권 선택도 대단원 성향에 들어간다)
    for (const r of runs) expect(dominantTrait(r.picks)).not.toBeNull();
  });

  it('11장 nimrod_strike: 경외(8장 막간 둘째 갈래)일 때만 「물러서려 함」이 열린다', () => {
    const opts = runs.map((r) => r.played[11].choices.find((c) => c.prompt === choiceById('nimrod_strike')!.spec.prompt)!.options.length);
    expect(runs[1].picks.get('esau_heart_1')).toBe(choiceById('esau_heart_1')!.options[1].tag);
    expect(opts).toEqual([2, 3, 2]);
    expect(runs[1].picks.get('nimrod_strike')).toBe(choiceById('nimrod_strike')!.options[1].tag);
  });

  it('1권 안의 모든 회수가 그 장에서 실제로 나오고, 고른 갈래의 줄만 나온다', () => {
    for (const run of runs) {
      for (const c of CHOICE_LEDGER) {
        const tag = run.picks.get(c.id)!;
        for (const p of c.payoffs) {
          if ((p.book ?? 1) !== 1 || p.chapter === null) continue;
          const played = run.played[p.chapter];
          for (const b of p.lines[tag]) expect(has(played, b), `${c.id}/${tag} → ${p.chapter}장: ${b.text}`).toBe(true);
          for (const [other, lines] of Object.entries(p.lines)) {
            if (other === tag) continue;
            for (const b of lines) if (!p.lines[tag].some((x) => x.text === b.text)) expect(has(played, b), `${c.id}: 고르지 않은 ${other} 줄이 나왔다`).toBe(false);
          }
        }
      }
    }
  });

  it('회수 장의 기록(대사)은 갈래마다 다르다', () => {
    for (const c of CHOICE_LEDGER) {
      for (const p of c.payoffs) {
        if ((p.book ?? 1) !== 1 || p.chapter === null) continue;
        const ch = p.chapter;
        const transcripts = runs.map((r) => p.lines[r.picks.get(c.id)!].map((b) => b.text).filter((t) => r.played[ch].lines.some((l) => l.includes(t))).join('|'));
        const tags = new Set(runs.map((r) => r.picks.get(c.id)));
        expect(new Set(transcripts).size, `${c.id} → ${ch}장`).toBe(tags.size);
      }
    }
  });

  it('장마다 kit 를 하나 이상 실제로 돌렸고, 판정이 난 틱에 효과음이 같이 난다 (빗맞음 뒤에도 끝까지 간다)', () => {
    for (const run of runs) run.played.forEach((p, ch) => expect(p.kitsSeen.size, `${ch}장 kit`).toBeGreaterThan(0));
    const missRun = runs[1];
    let judged = 0, withSfx = 0;
    for (const p of missRun.played) { judged += p.judged; withSfx += p.judgedWithSfx; }
    expect(judged).toBeGreaterThan(20);
    // 판정마다 소리 (드물게 소리 없는 판정 — 순찰 완료 등 — 은 입자·흔들림만)
    expect(withSfx / judged).toBeGreaterThan(0.9);
  });

  it('장의 대사는 명세의 상호작용 대사를 모두 보인다 (조건 없는 줄)', () => {
    const run = runs[0];
    for (const c of spec.chapters) {
      for (const i of c.interactions) {
        if (i.when) continue;
        if (i.id === 'patrol_spotted' || i.id === 'wrong_card' || i.id === 'patrol_pass') continue; // 들켰을 때·틀렸을 때·우물가를 지날 때만 (하네스는 목표로 곧장 옮긴다)
        for (const b of i.lines) expect(has(run.played[c.chapter], b), `${c.chapter}장 ${i.id}: ${b.text}`).toBe(true);
      }
    }
    // 빗맞음 갈래(missFirst)에서는 틀린 카드 줄도 나온다
    for (const b of getChapterSpec(6)!.interactions.find((i) => i.id === 'wrong_card')!.lines) expect(has(runs[1].played[6], b)).toBe(true);
  });

  it('액자: 0장 모래판에서 전설층으로, 1장 결과 뒤 현재층으로', () => {
    expect(runs[0].played[0].frameShifts).toEqual(['legend']);
    expect(runs[0].played[1].frameShifts).toEqual(['present']);
    for (let ch = 2; ch < 13; ch++) expect(runs[0].played[ch].frameShifts, `${ch}장`).toEqual([]);
  });

  it('결과 장면은 장마다 한 번 재생된다', () => {
    for (const run of runs) run.played.forEach((p, ch) => expect(p.cutTags.filter((t) => t === `book1_result_${ch}`), `${ch}장`).toHaveLength(1));
  });
});
