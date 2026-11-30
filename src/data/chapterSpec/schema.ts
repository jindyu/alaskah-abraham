import book1 from './book1.json';

/**
 * 1권 장 명세(대본 + 9점 장 형식) 타입과 로더·검사기 — docs/BOOK1_PLAN.md §2(F1~F9)·§3.
 * book1.json 이 원본이고, 장 논리(WP5)·결과 장면(WP6)·무대(WP7)·번역(WP8)이 이것을 읽는다.
 * 같은 형식을 2~6권 명세에도 쓴다 (validateBookSpec 은 권 번호와 무관).
 */

export type FrameLayer = 'present' | 'legend' | 'memory';
export type BeatSrc = 'bible' | 'tradition' | 'story';
export type KitKind = 'timing' | 'charge' | 'hold' | 'sequence' | 'slots' | 'cards' | 'stealth' | 'carry' | 'place';
export type SpecTrait = 'courage' | 'trust' | 'care' | null;

export interface Beat {
  /** 화자 (src/ui/portraits.ts 의 이름). 없으면 서술 */
  speaker?: string;
  /** 한국어 본문 (번역 키) */
  text: string;
  /** 영어 번역 */
  en: string;
  /** bible=성경 본문, tradition=전승(미드라시·야살 등), story=이 게임의 각색 */
  src: BeatSrc;
  /** 출처 (데이터로만 둔다 — 자막 옆에 그리지 않고 기록 화면에서만 흐리게). tradition 이면 필수 */
  cite?: string;
  style?: 'voice' | 'narration';
  /** 음성은 최종 단계에서 일괄 적용한다. 생략 = 새로 생성, 'none' = 녹음하지 않음(하나님 말씀, D3) */
  voice?: 'new' | 'none' | `reuse:${string}`;
}

export interface Bilingual { ko: string; en: string }

export interface KitSpec {
  id: string;
  kind: KitKind;
  verb: string;
  description: string;
  feedback: string;
  /** slots/cards/sequence 의 항목 */
  items?: string[];
  /** 반복 횟수 (단·라운드·지점 수) */
  count?: number;
  /**
   * cards: 라운드마다 위젯의 물음 칸에 띄우는 상대의 말 (대화창에 따로 읽히지 않는다 — 읽기 부담을 줄인다).
   * prompts[i] = i 번째 라운드. speaker 가 있으면 「화자: 말」로 그린다.
   */
  prompts?: Beat[];
  /**
   * sequence: 단계(step, 0부터)를 마친 뒤 읽힐 대사. payoff=선택 id 면 그 선택이 이 장에서 회수되는 갈래 대사,
   * lines 면 그 대사. 대사를 조작 사이에 나누어 읽기를 끊는다 (12장 네 동사).
   */
  afterStep?: Array<{ step: number; payoff?: string; lines?: Beat[] }>;
}

/** 장 안의 한 순간에 바뀌는 음악·환경음 (at = 상호작용 id · kit id · 'result' · 'resultEnd') */
export interface AudioCue { at: string; bgm?: string | null; ambience?: string | null }

export interface PickCondition { pick: string; is: string | string[] }

export interface InteractionSpec {
  id: string;
  label: string;
  labelEn: string;
  goalText: string;
  goalEn: string;
  /** 무대 위 위치 이름 (WP7 무대가 같은 이름의 앵커를 둔다) */
  anchor: string;
  lines: Beat[];
  when?: PickCondition;
}

export interface ChoiceOption {
  /** 기록되는 갈래 이름 (storyFlags.TRAIT_OF / NEUTRAL_TAGS 의 키) */
  tag: string;
  label: string;
  labelEn: string;
  trait: SpecTrait;
  lines: Beat[];
  /** 앞선 선택이 맞을 때만 고를 수 있는 갈래 */
  requires?: PickCondition;
  /** 다음 권이 아직 이 갈래를 모를 때 대신 읽을 기존 갈래 이름 */
  book2Alias?: string;
}

export interface PayoffSpec {
  /** 회수하는 권 (기본 1). 2·6권 회수는 crossBookChoices 에 있는 선택만 */
  book: number;
  /** 회수하는 장 (0-기준). 다른 권의 고리처럼 장이 정해지지 않았으면 null */
  chapter: number | null;
  kind: 'line' | 'stage' | 'prop' | 'option' | 'hook';
  description: string;
  /** 갈래별 대사 (1권 안 회수는 모든 갈래에 있어야 한다) */
  lines: Record<string, Beat[]>;
  /** 이미 다른 파일에 구현된 회수의 위치 */
  implementedIn?: string;
}

export interface ChoiceSpec {
  id: string;
  /** 선택이 나오는 자리 (상호작용 id, kit id, 'prelude', 'result') */
  at: string;
  prompt: string;
  promptEn: string;
  options: ChoiceOption[];
  payoffs: PayoffSpec[];
}

export interface ChapterSpec {
  chapter: number;
  slug: string;
  title: string;
  titleEn: string;
  /** 목표 무대 (abraham_tent·esau_field 는 신규) */
  stage: string;
  stageVariant?: string;
  hero: string;
  frameLayer: FrameLayer;
  layerShift?: { to: FrameLayer; at: string };
  frameBadge: Bilingual;
  timeBudgetMin: number;
  signatureProp: string;
  /** 목표 핀·패널 문구 (명시적인 할 일). 도입은 이것을 되풀이하지 않는다 — 마지막 자막은 할 일을 암시하는 장면 안의 한 줄 */
  goal: Bilingual;
  /** 도입에 나오면 안 되는 그 장의 결과 낱말 */
  introForbidden: string[];
  /** 도입 = 상황 설정만 (≤4) */
  intro: Beat[];
  /** 도입 앞의 액자 막간 (8장) */
  prelude?: Beat[];
  preludeAfterChoice?: Beat[];
  preludeStage?: string;
  preludeHero?: string;
  preludeLayer?: FrameLayer;
  kit: KitSpec[];
  interactions: InteractionSpec[];
  choices: ChoiceSpec[];
  result: {
    lines: Beat[];
    endLines?: Beat[];
    direction: string;
    /** 그 장에서 한 선택의 갈래에 따라 결과 장면에 끼우는 한 줄 (권의 마지막 장처럼 뒤 장 회수가 없는 선택용). after = 이 번호의 결과 줄 바로 뒤 */
    byChoice?: { choice: string; after: number; description?: string; lines: Record<string, Beat[]> };
  };
  /**
   * 소리 (1권은 이것이 기준 — chapterFlow 가 깐다). bgm=null 은 침묵(환경음만).
   * cues = 장 안의 순간에 바뀌는 음악 (결과 장면·장면 함수가 그 순간에 튼다).
   */
  audio: { bgm: string | null; ambience: string; stingers: string[]; preludeBgm?: string | null; preludeAmbience?: string | null; lateAmbience?: string; cues?: AudioCue[] };
  /** 장 끝의 다리 대사 (현재층) */
  outroBridge?: Beat[];
}

export interface BookSpec {
  book: number;
  title: string;
  titleEn: string;
  version: string;
  crossBookChoices: string[];
  /** 초상화가 없어도 허용하는 화자 */
  extraSpeakers: string[];
  /** 권 안에서 두 번 나와도 되는 문장 (정규화 전 원문) */
  dupAllowlist: string[];
  chapters: ChapterSpec[];
  book6Hook?: { where: string; lines: Beat[]; perTagPick: string };
}

export function getBook1Spec(): BookSpec {
  return book1 as unknown as BookSpec;
}

export function getChapterSpec(chapter: number): ChapterSpec | undefined {
  return getBook1Spec().chapters.find((c) => c.chapter === chapter);
}

/** 문장 비교용 정규화: 공백·문장부호·따옴표를 지운다 */
export function normalizeLine(s: string): string {
  return s.replace(/[\s.,!?…—\-"'“”‘’·:;~()]/g, '');
}

/** 한 장의 모든 대사 (도입·막간·상호작용·선택·회수·결과·다리) */
export function chapterBeats(c: ChapterSpec): Array<{ where: string; beat: Beat }> {
  const out: Array<{ where: string; beat: Beat }> = [];
  const push = (where: string, list: Beat[] | undefined) => { for (const beat of list ?? []) out.push({ where: `${c.chapter}:${where}`, beat }); };
  push('intro', c.intro);
  push('prelude', c.prelude);
  push('preludeAfterChoice', c.preludeAfterChoice);
  for (const k of c.kit) {
    push(`kit:${k.id}:prompts`, k.prompts);
    for (const a of k.afterStep ?? []) push(`kit:${k.id}:after${a.step}`, a.lines);
  }
  for (const i of c.interactions) push(`int:${i.id}`, i.lines);
  for (const ch of c.choices) {
    for (const o of ch.options) push(`choice:${ch.id}:${o.tag}`, o.lines);
    for (const p of ch.payoffs) for (const [tag, l] of Object.entries(p.lines)) push(`payoff:${ch.id}:${p.book}:${p.chapter}:${tag}`, l);
  }
  push('result', c.result.lines);
  push('resultEnd', c.result.endLines);
  const bc = c.result.byChoice;
  if (bc) for (const [tag, l] of Object.entries(bc.lines)) push(`result:choice:${bc.choice}:${tag}`, l);
  push('outro', c.outroBridge);
  return out;
}

export function allBeats(spec: BookSpec): Array<{ where: string; beat: Beat }> {
  const out = spec.chapters.flatMap(chapterBeats);
  for (const beat of spec.book6Hook?.lines ?? []) out.push({ where: 'book6Hook', beat });
  return out;
}

export interface ValidateOptions {
  /** 화자 이름이 알려진 이름인지 (테스트가 portraits.resolvePortraitKey 를 넘긴다) */
  isKnownSpeaker?: (name: string) => boolean;
  chapterCount?: number;
}

/** 형식 검사 — 오류 문장 목록 (비면 통과) */
export function validateBookSpec(spec: BookSpec, opts: ValidateOptions = {}): string[] {
  const err: string[] = [];
  const n = opts.chapterCount ?? spec.chapters.length;
  if (spec.chapters.length !== n) err.push(`장 수 ${spec.chapters.length} ≠ ${n}`);
  spec.chapters.forEach((c, i) => { if (c.chapter !== i) err.push(`장 번호 순서: ${i} 자리에 ${c.chapter}`); });

  // 대사
  for (const { where, beat } of allBeats(spec)) {
    if (!beat.text?.trim()) err.push(`${where}: text 없음`);
    if (!beat.en?.trim()) err.push(`${where}: en 없음 (${beat.text})`);
    if (/[가-힣]/.test(beat.en ?? '')) err.push(`${where}: en 에 한글 (${beat.text})`);
    if (!['bible', 'tradition', 'story'].includes(beat.src)) err.push(`${where}: src 잘못 (${beat.text})`);
    if ((beat.src === 'tradition' || beat.src === 'bible') && !beat.cite) err.push(`${where}: ${beat.src} 인데 cite 없음 (${beat.text})`);
    if (beat.speaker && opts.isKnownSpeaker && !spec.extraSpeakers.includes(beat.speaker) && !opts.isKnownSpeaker(beat.speaker)) err.push(`${where}: 모르는 화자 ${beat.speaker}`);
    if (beat.voice && beat.voice !== 'new' && beat.voice !== 'none' && !beat.voice.startsWith('reuse:')) err.push(`${where}: voice 값 잘못`);
  }

  // 같은 문장 두 번 금지
  const allow = new Set(spec.dupAllowlist.map(normalizeLine));
  const seen = new Map<string, string>();
  for (const { where, beat } of allBeats(spec)) {
    const k = normalizeLine(beat.text);
    if (k.length < 2 || allow.has(k)) continue;
    const prev = seen.get(k);
    if (prev) err.push(`같은 문장: "${beat.text}" (${prev} / ${where})`);
    else seen.set(k, where);
  }

  // 장 형식
  const choiceAt = new Map<string, number>();
  for (const c of spec.chapters) for (const ch of c.choices) {
    if (choiceAt.has(ch.id)) err.push(`선택 id 중복 ${ch.id}`);
    choiceAt.set(ch.id, c.chapter);
  }
  const tags = new Map<string, string>();
  for (const c of spec.chapters) {
    const tag = `${c.chapter}장`;
    if (c.intro.length < 1 || c.intro.length > 4) err.push(`${tag}: 도입 자막 ${c.intro.length}개 (1~4)`);
    if (!c.goal?.ko?.trim() || !c.goal?.en?.trim()) err.push(`${tag}: 목표(goal) 없음`);
    const last = c.intro[c.intro.length - 1];
    // 목표는 패널에만 — 도입 마지막 줄은 할 일을 암시하는 장면 안의 한 줄이지 목표 문구의 되풀이가 아니다
    if (last && (last.text === c.goal.ko || (!last.speaker && /자\.?$/.test(last.text.trim())))) err.push(`${tag}: 도입 마지막 줄이 목표를 되풀이한다 (${last.text})`);
    if (!c.introForbidden.length) err.push(`${tag}: introForbidden 없음`);
    for (const b of c.intro) for (const w of c.introForbidden) if (b.text.includes(w)) err.push(`${tag}: 도입에 결과 낱말 「${w}」 (${b.text})`);
    if (c.kit.length < 1) err.push(`${tag}: kit 없음`);
    if (c.timeBudgetMin < 3 || c.timeBudgetMin > 7) err.push(`${tag}: 시간 예산 ${c.timeBudgetMin}분 (3~7)`);
    if (!c.signatureProp) err.push(`${tag}: 시그니처 소품 없음`);
    if (c.audio.bgm === undefined || c.audio.bgm === '' || !c.audio.ambience || c.audio.stingers.length < 1) err.push(`${tag}: 소리 선언 부족`);
    if (c.result.lines.length < 1 || !c.result.direction) err.push(`${tag}: 결과 장면 없음`);
    const intIds = new Set(c.interactions.map((i) => i.id));
    const kitIds = new Set(c.kit.map((k) => k.id));
    for (const q of c.audio.cues ?? []) {
      if (!(intIds.has(q.at) || kitIds.has(q.at) || q.at === 'result' || q.at === 'resultEnd')) err.push(`${tag}: 소리 cue at=${q.at} 가 장 안에 없다`);
      if (q.bgm === undefined && q.ambience === undefined) err.push(`${tag}: 소리 cue ${q.at} 에 바꿀 소리가 없다`);
    }
    for (const k of c.kit) {
      if (k.prompts && k.count && k.prompts.length !== k.count) err.push(`${tag}: ${k.id} prompts ${k.prompts.length}개 ≠ count ${k.count}`);
      for (const a of k.afterStep ?? []) {
        if (k.count !== undefined && (a.step < 0 || a.step >= k.count)) err.push(`${tag}: ${k.id} afterStep ${a.step} 가 단계 밖`);
        if (!a.payoff && !a.lines?.length) err.push(`${tag}: ${k.id} afterStep ${a.step} 에 대사가 없다`);
        if (a.payoff) {
          const q = spec.chapters.flatMap((x) => x.choices).find((x) => x.id === a.payoff);
          if (!q?.payoffs.some((p) => (p.book ?? 1) === 1 && p.chapter === c.chapter)) err.push(`${tag}: ${k.id} afterStep 의 회수 ${a.payoff} 가 이 장에 없다`);
        }
      }
    }
    for (const ch of c.choices) {
      if (!(intIds.has(ch.at) || kitIds.has(ch.at) || ch.at === 'prelude' || ch.at === 'result')) err.push(`${ch.id}: at=${ch.at} 가 장 안에 없다`);
      if (ch.options.length < 2) err.push(`${ch.id}: 1지선다`);
      const unconditional = ch.options.filter((o) => !o.requires).length;
      if (unconditional < 2) err.push(`${ch.id}: 조건 없이 고를 수 있는 갈래가 2개 미만`);
      for (const o of ch.options) {
        if (!o.tag || !o.label || !o.labelEn) err.push(`${ch.id}: 갈래 이름/표시 없음`);
        if (o.lines.length < 1) err.push(`${ch.id}/${o.tag}: 고른 뒤 대사 없음`);
        const other = tags.get(o.tag);
        if (other && other !== ch.id) err.push(`갈래 이름 ${o.tag} 이 ${other}·${ch.id} 에 겹친다`);
        tags.set(o.tag, ch.id);
        if (o.requires) {
          const at = choiceAt.get(o.requires.pick);
          if (at === undefined || at >= c.chapter) err.push(`${ch.id}/${o.tag}: 조건 선택 ${o.requires.pick} 이 앞 장에 없다`);
        }
      }
      if (ch.payoffs.length < 1) err.push(`${ch.id}: 회수 없음`);
      for (const p of ch.payoffs) {
        const book = p.book ?? 1;
        if (book === 1) {
          if (p.chapter === null || p.chapter <= c.chapter || p.chapter >= spec.chapters.length) err.push(`${ch.id}: 회수 장 ${p.chapter} 가 뒤 장이 아니다`);
          for (const o of ch.options) if (!p.lines[o.tag]?.length) err.push(`${ch.id}: ${p.chapter}장 회수에 ${o.tag} 갈래 대사 없음`);
        } else if (!spec.crossBookChoices.includes(ch.id)) {
          err.push(`${ch.id}: 다른 권 회수는 crossBookChoices 에 있어야 한다`);
        }
        for (const t of Object.keys(p.lines)) if (!ch.options.some((o) => o.tag === t)) err.push(`${ch.id}: 회수의 갈래 ${t} 가 선택지에 없다`);
      }
    }
  }
  return err;
}
