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

// kit 구동기를 감싸 틱 수(= kit 시간)와 입력(누름) 수를 센다
const meter = vi.hoisted(() => ({ ticks: 0, presses: 0, down: new Set<string>() }));
vi.mock('../src/systems/actions/book1/kitDriver', async (orig) => {
  const m = await orig<typeof import('../src/systems/actions/book1/kitDriver')>();
  return {
    ...m,
    tickBook1Kits: (...a: Parameters<typeof m.tickBook1Kits>) => { meter.ticks++; return m.tickBook1Kits(...a); },
    kitKey: (code: string, down: boolean) => { if (down) { if (!meter.down.has(code)) meter.presses++; meter.down.add(code); } else meter.down.delete(code); return m.kitKey(code, down); },
  };
});

import { setupChapter, type Setup } from './book1Harness';
import { solveKit } from './book1Harness';
import { activeKits, stopAllKits } from '../src/systems/actions/book1/kitDriver';
import { isGoal } from '../src/systems/interaction';
import { CHOICE_LEDGER } from '../src/game/choiceLedger';
import { cancelTimers, setReplayImmediate } from '../src/game/timers';

const DT = 1 / 30;
const WALK = 3.6;
const REACH = 0.85;
const readSec = (l: string) => Math.max(2.0, l.length * 0.1);
/** 사람 입력 하한: kit 키를 새로 누를 때마다 적어도 이만큼 (봇은 카드·순서 kit 를 한 틱에 푼다) */
const PRESS_FLOOR = 0.5;

const dupText: string[] = [];
interface Row {
  ch: number; time: number; read: number; kit: number; kitFloor: number; walk: number; inputs: number;
  kits: string[]; choices: string[]; payoffs: string[]; dupes: number; lines: number; cut: number;
}

function playOne(ch: number, picks: Map<string, string>, mode: number): Row {
  const s: Setup = setupChapter(ch, picks, (_id, n) => Math.min(mode, n - 1));
  meter.ticks = 0; meter.presses = 0; meter.down.clear(); // 앞 장에서 떼지 않은 숫자 키가 새 누름을 가리지 않게
  let acts = 0, walk = 0;
  let at: { x: number; z: number } | null = null;
  const sp = s.stage.spawn as { x: number; z: number } | undefined;
  if (sp) at = { x: sp.x, z: sp.z };
  const go = (p: { x: number; z: number }) => {
    if (at) walk += Math.max(0, Math.hypot(p.x - at.x, p.z - at.z) - REACH);
    at = p;
  };
  for (let n = 0; n < 200 && s.played.completed === 0; n++) {
    const k = activeKits();
    if (k.focus) { solveKit(s, k.focus, false, mode === 1); continue; }
    const open = [...s.interactions.values()].filter((it) => it.label() !== null && !it.id.endsWith('_pin')); // 목표 핀은 이름표뿐
    const next = open.find((it) => isGoal(it)) ?? open[0];
    if (next) { go(next.pos()); acts++; next.act(); continue; }
    if (k.mobile) {
      const cfg = (k.mobile as unknown as { c?: { goalX: number; goalZ: number } }).c;
      if (cfg) go({ x: cfg.goalX, z: cfg.goalZ });
      solveKit(s, k.mobile, true, mode === 1); continue;
    }
    break;
  }
  stopAllKits();
  const p = s.played;
  const kitSec = meter.ticks * DT;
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
    ch, time: read + kitSec + walk / WALK, read, kit: kitSec, kitFloor: Math.max(kitSec, meter.presses * PRESS_FLOOR), walk: walk / WALK,
    inputs: acts + meter.presses, kits: [...p.kitsSeen].map((k) => k.state.kind).filter((v, i, a) => a.indexOf(v) === i),
    choices: p.choices.map((c) => `${c.picked + 1}/${c.options.length}`), payoffs, dupes, lines: p.lines.length, cut: p.cutTags.length,
  };
}

const f = (n: number) => n.toFixed(0);
describe('1권 완주 보고서', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); setReplayImmediate(false); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  it('A/B/C 갈래 표를 docs/qa/book1/playthrough.md 에 쓴다', () => {
    let md = '# 1권 메모리 완주 표 (자동 생성: tests/book1Playthrough.report.test.ts)\n\n';
    md += '가정: 읽기 = 줄마다 max(2.0s, 글자수×0.1s) (자막·대화 구분 없이 보수적으로), kit = 구동기 틱×1/30s (입력으로 푼 실제 시간), 걷기 = 상호작용 사이 직선거리(−닿는 거리 0.85)/3.6 u/s (장애물 우회 미반영 → 하한).\n';
    md += `읽기:하기(입력 하한) = kit 시간을 max(구동기 시간, kit 키 새로 누름×${PRESS_FLOOR}s)로 본 값 — 봇이 카드·순서 kit 를 한 틱에 푸는 것을 사람 입력 속도로 보정한 참고치.\n`;
    md += '입력 = 상호작용 누름 + kit 키 새로 누름(누른 채 유지는 1회). 읽기:하기 = 읽는 시간 : (kit+걷기). 중복 = 한 장에서 같은 줄이 두 번 이상 나온 횟수. 갈래 B 는 kit 를 한 번씩 일부러 빗맞힌다. 음성은 채점 제외.\n\n';
    let totalDupes = 0;
    for (const [mode, name] of [[0, 'A'], [1, 'B'], [2, 'C']] as const) {
      const picks = new Map<string, string>();
      const rows: Row[] = [];
      for (let ch = 0; ch < 13; ch++) rows.push(playOne(ch, picks, mode));
      md += `## 갈래 ${name}\n\n| 장 | 추정 시간(분) | 읽기/kit/걷기(초) | 읽기:하기 | 읽기:하기(입력 하한) | 입력 | 줄 | kit 종류 | 선택(고른/갈래수) | 회수(태그, 나온 줄/전체) | 중복 |\n|---|---|---|---|---|---|---|---|---|---|---|\n`;
      for (const r of rows) {
        const doing = r.kit + r.walk, doingF = r.kitFloor + r.walk;
        md += `| ${r.ch} | ${(r.time / 60).toFixed(1)} | ${f(r.read)}/${f(r.kit)}/${f(r.walk)} | ${doing > 0 ? (r.read / doing).toFixed(1) : '∞'}:1 | ${doingF > 0 ? (r.read / doingF).toFixed(1) : '∞'}:1 | ${r.inputs} | ${r.lines} | ${r.kits.join(', ')} | ${r.choices.join(' ') || '-'} | ${r.payoffs.join('<br>') || '-'} | ${r.dupes} |\n`;
        totalDupes += r.dupes;
      }
      const T = rows.reduce((a, r) => a + r.time, 0), R = rows.reduce((a, r) => a + r.read, 0), D = rows.reduce((a, r) => a + r.kit + r.walk, 0), DF = rows.reduce((a, r) => a + r.kitFloor + r.walk, 0), L = rows.reduce((a, r) => a + r.lines, 0);
      md += `\n합계: ${(T / 60).toFixed(0)}분, 입력 ${rows.reduce((a, r) => a + r.inputs, 0)}회, 읽기 ${f(R)}초 · 줄 ${L}개, 읽기:하기 ${(R / Math.max(1, D)).toFixed(1)}:1 (입력 하한 ${(R / Math.max(1, DF)).toFixed(1)}:1), 선택 기록 ${[...picks.keys()].length}개(${[...picks.entries()].map(([k, v]) => `${k}=${v}`).join(', ')})\n\n`;
    }
    md += `전체 중복 줄 합계: ${totalDupes}\n\n중복 줄 목록:\n${[...new Set(dupText)].map((d) => `- ${d}`).join('\n') || '- 없음'}\n`;
    const out = path.resolve(__dirname, '../docs/qa/book1/playthrough.md');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, md);
    expect(md.length).toBeGreaterThan(500);
  });
});
