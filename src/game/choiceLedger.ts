import { getBook1Spec, type Beat, type ChoiceSpec, type PayoffSpec, type PickCondition, type SpecTrait } from '../data/chapterSpec/schema';
import type { GetPick, SetPick } from '../systems/actions/pickTypes';

/**
 * 선택 레지스트리 (docs/BOOK1_PLAN.md §4 S6). 1권 장 명세(chapterSpec/book1.json)의 선택을 한 곳에 모은다:
 * id · 권 · 장 · 갈래(tag·trait) · 회수(payoffs). 장 논리(WP5)가 이것으로 선택을 띄우고 기록하고 회수 대사를 찾는다.
 * 다음 권이 아직 모르는 새 갈래는 book2Alias 로 옛 갈래 이름을 대신 읽힌다 (예: 아버지를 감쌈 → 침묵으로 맞섬).
 */

export interface LedgerOption { tag: string; trait: SpecTrait; requires?: PickCondition; book2Alias?: string }

export interface LedgerChoice {
  id: string;
  book: number;
  chapter: number;
  /** 선택이 나오는 자리 (상호작용 id, kit id, 'prelude', 'result') */
  at: string;
  options: readonly LedgerOption[];
  payoffs: readonly PayoffSpec[];
  spec: ChoiceSpec;
}

function build(): LedgerChoice[] {
  const out: LedgerChoice[] = [];
  for (const c of getBook1Spec().chapters) {
    for (const ch of c.choices) {
      out.push({
        id: ch.id, book: 1, chapter: c.chapter, at: ch.at,
        options: ch.options.map((o) => ({ tag: o.tag, trait: o.trait, requires: o.requires, book2Alias: o.book2Alias })),
        payoffs: ch.payoffs,
        spec: ch,
      });
    }
  }
  return out;
}

/** 모든 1권 선택 (이야기 순서) */
export const CHOICE_LEDGER: ReadonlyArray<LedgerChoice> = build();
const BY_ID = new Map<string, LedgerChoice>(CHOICE_LEDGER.map((c) => [c.id, c]));

export function choiceById(id: string): LedgerChoice | undefined { return BY_ID.get(id); }

/** 갈래가 그 선택에 있는가 */
export function isKnownTag(id: string, tag: string): boolean {
  return !!BY_ID.get(id)?.options.some((o) => o.tag === tag);
}

/** 조건(앞 선택)이 맞는가 */
export function meets(cond: PickCondition | undefined, getPick: GetPick | undefined): boolean {
  if (!cond) return true;
  const v = getPick?.(cond.pick);
  if (v === undefined) return false;
  return Array.isArray(cond.is) ? cond.is.includes(v) : cond.is === v;
}

/** 지금 고를 수 있는 갈래 (requires 가 맞지 않는 갈래는 뺀다) */
export function availableOptions(id: string, getPick: GetPick | undefined): ChoiceSpec['options'] {
  const c = BY_ID.get(id);
  if (!c) return [];
  return c.spec.options.filter((o) => meets(o.requires, getPick));
}

/** 선택을 기록한다 (모르는 갈래면 기록하지 않고 false) */
export function recordChoice(setPick: SetPick | undefined, id: string, tag: string): boolean {
  if (!isKnownTag(id, tag)) return false;
  setPick?.(id, tag);
  return true;
}

/** 이 선택이 그 장(1권)에서 회수될 때의 대사 — 기록된 갈래가 없거나 회수가 없으면 [] */
export function payoffLines(id: string, chapter: number, getPick: GetPick | undefined, book = 1): readonly Beat[] {
  const c = BY_ID.get(id);
  const tag = getPick?.(id);
  if (!c || !tag) return [];
  for (const p of c.payoffs) if ((p.book ?? 1) === book && p.chapter === chapter) return p.lines[tag] ?? [];
  return [];
}

/** 그 장에서 회수되는 선택 id 들 (테스트·점검용) */
export function payoffsAt(chapter: number, book = 1): string[] {
  const out: string[] = [];
  for (const c of CHOICE_LEDGER) if (c.payoffs.some((p) => (p.book ?? 1) === book && p.chapter === chapter)) out.push(c.id);
  return out;
}

/** 다음 권이 읽을 갈래 이름: 새 갈래면 옛 갈래(book2Alias), 아니면 그대로 */
export function aliasForLaterBooks(id: string, tag: string | undefined): string | undefined {
  if (tag === undefined) return undefined;
  const o = BY_ID.get(id)?.options.find((x) => x.tag === tag);
  return o?.book2Alias ?? tag;
}

/** 다음 권(2권 이후) 액션 모듈에 넘길 getPick — 1권의 새 갈래를 옛 이름으로 읽힌다 */
export function laterBookGetPick(getPick: GetPick): GetPick {
  return (id) => aliasForLaterBooks(id, getPick(id));
}

/** 명세가 정한 갈래 → 성향 (null 이면 성향 없음). storyFlags 가 성향표를 채우는 데 쓴다 */
export function specTraits(): Array<{ tag: string; trait: SpecTrait }> {
  const out: Array<{ tag: string; trait: SpecTrait }> = [];
  for (const c of CHOICE_LEDGER) for (const o of c.options) out.push({ tag: o.tag, trait: o.trait });
  return out;
}
