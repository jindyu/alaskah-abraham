/** 1권 메모리 완주 증거표 → docs/qa/book1/playthrough.md (WP10). 채점 증거용 보고서이며 단언은 최소만 한다. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 240000 });

import { setupChapter, playChapterHuman, createSimPlayer, resetSimMeter, simMeter, type Setup } from './book1Harness';
import { readingSeconds } from '../src/ui/dialogueLayout';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';

/** 대사 한 줄 읽는 시간 — 게임의 머무름 공식 readingSeconds (화자 접두 「이름: 」은 글자 수에서 뺀다, 음성 길이는 0) */
const readSec = (l: string) => { const i = l.indexOf(': '); return readingSeconds(i > 0 && i <= 10 ? l.length - i - 2 : l.length); };
/** 카드·순서·고르기 한 번에 사람이 생각하는 시간(초) */
const PICK_SEC = 1.2;

const dupText: string[] = [];
interface Row {
  ch: number; time: number; read: number; kit: number; walk: number; wait: number; inputs: number;
  kits: string[]; choices: string[]; payoffs: string[]; dupes: number; lines: number; cut: number;
}

function playOne(ch: number, picks: Map<string, string>, mode: number): Row {
  const pl = createSimPlayer();
  const s: Setup = setupChapter(ch, picks, (_id, n) => Math.min(mode, n - 1), { player: pl });
  resetSimMeter();
  const acts = playChapterHuman(s, pl, { missFirst: mode === 1, pickSec: PICK_SEC });
  const p = s.played;
  const read = p.lines.reduce((a, l) => a + readSec(l), 0);
  const seen = new Set<string>(); let dupes = 0;
  for (const l of p.lines) { if (seen.has(l)) { dupes++; dupText.push(`${ch}장: ${l}`); } seen.add(l); }
  const payoffs: string[] = [];
  for (const c of CHOICE_LEDGER) {
    const tag = picks.get(c.id);
    for (const po of c.payoffs) {
      if ((po.book ?? 1) !== 1 || po.chapter !== ch || !tag) continue;
      const hit = (po.lines[tag] ?? []).filter((b) => p.lines.some((l) => l.includes(b.text))).length;
      payoffs.push(`${c.id}=${tag}(${hit}/${(po.lines[tag] ?? []).length})`);
    }
  }
  return {
    ch, time: read + simMeter.kit + simMeter.walk + simMeter.wait, read, kit: simMeter.kit, walk: simMeter.walk, wait: simMeter.wait,
    inputs: acts + simMeter.presses, kits: [...p.kitsSeen].map((k) => k.state.kind).filter((v, i, a) => a.indexOf(v) === i),
    choices: p.choices.map((c) => `${c.picked + 1}/${c.options.length}`), payoffs, dupes, lines: p.lines.length, cut: p.cutTags.length,
  };
}

const f = (n: number) => n.toFixed(0);
describe('1권 완주 보고서', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  it('A/B/C 갈래 표를 docs/qa/book1/playthrough.md 에 쓴다', () => {
    let md = '# 1권 메모리 완주 표 (자동 생성: tests/book1Playthrough.report.test.ts)\n\n';
    md += '목표(docs/BOOK1_PLAN.md §9.2): 1권 35~45분, 장당 2~5분, 읽기:하기 ≤ 1.5:1.\n\n';
    md += '## 모의 가정 (사람 속도)\n\n';
    md += '- 읽기 = 대사·자막 줄마다 게임의 머무름 공식 readingSeconds(글자 수) = min(12, max(음성+0.8, 2.5+0.07×글자)) — 음성 길이는 0 으로 둔다 (src/ui/dialogueLayout.ts). 줄 앞 「이름: 」은 글자 수에서 뺀다. 읽는 동안 걷는다고 겹치지 않고 모두 더한다 (보수적).\n';
    md += `- 걷기 = 플레이어를 실제 속도 3.6 u/s × (kit 의 speedMul · 구동기가 주는 Player.speedMul) 로 직선(8장 은신은 무대 앵커 streetRoute 의 길)을 따라 옮기며, 걷기 kit 는 프레임(1/30s)마다 실제 구동기를 돌린다. 상호작용까지는 −0.85 u 닿는 거리에서 멈춘다. 장애물(충돌) 우회는 반영하지 않는다 → 걷기는 하한.\n`;
    md += '- 2장 행렬: 북이 울린 다음 프레임에 E (박자 완벽 모의, 누름 수 셈). 기울어 멈춤·처짐 속도 배율은 장 논리 그대로.\n';
    md += '- 7장 열기: 경고(notice 「열기! 멈춰라」)가 보이는 동안 서서 기다리고(결박 걸음 0.35 배), 기도(hold)는 경고 동안 손을 뗀다 → 밀려남·끊김 0 회 (최선의 플레이).\n';
    md += '- 8·11장 은신·추적 (시야 원뿔 = 실제 kit 의 cones·훑기 각도·시계): 걷기 전에 "서 있다가 지금부터 w 초 뒤에 다음 길목(그늘/목표)까지 곧장 걸으면 원뿔에 한 번도 안 걸리는" 가장 작은 w 를 찾아(0.1초 간격, 상한 20초) 그만큼 서서 기다린 뒤 걷는다. 그늘 안은 늘 시야 밖으로 본다. 한 번에 못 건너면 1.5초 길이씩 조금씩 건너고, 그래도 틈이 없으면 질러 간다(들키면 되돌아감 시간이 그대로 쌓임). 이미 원뿔 안이면 빠져나가려 계속 걷는다. 8장 길 = 무대 앵커 streetRoute, 11장 길 = 목표에 가까워지는 덤불(hideSpots)을 징검다리로 (장애물 우회·숨어 가는 최단 탐색은 하지 않음 → 사람이 더 영리하면 대기는 줄고, 헤매면 늘 수 있음).\n';
    md += '- 12장 지친 걸음: 숨이 차면 서서 E 길게 눌러 숨 고르기(실제 구동기 시간).\n';
    md += `- 카드·순서·봇짐 고르기: 입력마다 ${PICK_SEC}초 생각한 뒤 누름 (갈래 B 는 카드 한 번 일부러 틀림). 타이밍은 표식이 구간에 들 때까지 기다려 누르고, 길게 누르기·충전·리듬은 실제 시간.\n`;
    md += '- 지키기(keep — 화로·가마·상자 내려놓기·줄·활·그릇): 게이지가 금빛 구간 가운데보다 낮으면 누르고 높으면 뗀다(톡톡 방식은 누름 사이 0.2초 이상). 타이밍·충전의 settle(판정 뒤 쉼) 동안은 누르지 않는다. 정답이 정해진 칸 고르기(화살·진열)는 정답을 고른다. 갈래 B 는 kit 마다 한 번 일부러 실패(넘침·틀린 칸).\n';
    md += '- 열: kit = 서서 하는 kit 시간(생각 시간 포함) · 걷기 = 움직인 시간 · 대기 = 서서 기다린 시간(열기 경고·시야·숨 고르기·기울어 고쳐 들기). 하기 = kit+걷기+대기. 입력 = 상호작용 누름 + kit 키 새로 누름(누른 채 유지는 1회). 중복 = 한 장에서 같은 줄이 두 번 이상 나온 횟수. 음성은 채점 제외.\n\n';
    let totalDupes = 0;
    for (const [mode, name] of [[0, 'A'], [1, 'B'], [2, 'C']] as const) {
      const picks = new Map<string, string>();
      const rows: Row[] = [];
      for (let ch = 0; ch < 13; ch++) rows.push(playOne(ch, picks, mode));
      md += `## 갈래 ${name}\n\n| 장 | 추정 시간(분) | 읽기/kit/걷기/대기(초) | 읽기:하기 | 입력 | 줄 | kit 종류 | 선택(고른/갈래수) | 회수(태그, 나온 줄/전체) | 중복 |\n|---|---|---|---|---|---|---|---|---|---|\n`;
      for (const r of rows) {
        const doing = r.kit + r.walk + r.wait;
        md += `| ${r.ch} | ${(r.time / 60).toFixed(1)} | ${f(r.read)}/${f(r.kit)}/${f(r.walk)}/${f(r.wait)} | ${doing > 0 ? (r.read / doing).toFixed(1) : '∞'}:1 | ${r.inputs} | ${r.lines} | ${r.kits.join(', ')} | ${r.choices.join(' ') || '-'} | ${r.payoffs.join('<br>') || '-'} | ${r.dupes} |\n`;
        totalDupes += r.dupes;
      }
      const sum = (g: (r: Row) => number) => rows.reduce((a, r) => a + g(r), 0);
      const T = sum((r) => r.time), R = sum((r) => r.read), K = sum((r) => r.kit), W = sum((r) => r.walk), Q = sum((r) => r.wait), L = sum((r) => r.lines);
      md += `\n합계: ${(T / 60).toFixed(1)}분 (읽기 ${f(R)}초 · kit ${f(K)}초 · 걷기 ${f(W)}초 · 대기 ${f(Q)}초), 입력 ${sum((r) => r.inputs)}회, 줄 ${L}개, 읽기:하기 ${(R / Math.max(1, K + W + Q)).toFixed(1)}:1, 선택 기록 ${[...picks.keys()].length}개(${[...picks.entries()].map(([k, v]) => `${k}=${v}`).join(', ')})\n\n`;
    }
    md += `전체 중복 줄 합계: ${totalDupes}\n\n중복 줄 목록:\n${[...new Set(dupText)].map((d) => `- ${d}`).join('\n') || '- 없음'}\n`;
    const out = path.resolve(__dirname, '../docs/qa/book1/playthrough.md');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, md);
    expect(md.length).toBeGreaterThan(500);
  });
});
