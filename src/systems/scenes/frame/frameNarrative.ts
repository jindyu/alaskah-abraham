import type { Beat, Bilingual, ChapterSpec, FrameLayer } from '../../../data/chapterSpec/schema';
import { getBook1Spec, getChapterSpec } from '../../../data/chapterSpec/schema';
import stagingData from '../../../data/staging.json';
import type { GradePreset } from '../../../renderer/pixelRenderer';
import { tr } from '../../../i18n/tr';

/**
 * 액자 구조(1권)의 시간층 — 현재(장막) · 전설(전해 들은 옛일) · 기억(아브라함의 회상). docs/BOOK1_PLAN.md §1.2.
 *
 * 장을 불러올 때 장 흐름(chapterFlow)이 enterChapter 를 불러 그 장의 색 보정 프리셋을 입히고,
 * 시간층이 앞 장과 달라졌거나 같은 층이라도 자리(장의 frameBadge — 예: 장막 → 들판 → 야곱의 장막)가 바뀌었을 때만
 * 작은 액자 배지를 잠깐 띄운다 (늘 떠 있는 배지는 없다).
 * 장 안에서 층이 바뀌는 자리(명세의 layerShift — 0장 모래판, 1장 결과)는 장 논리(WP5)가 shift 를 부른다.
 */

/** 장을 불러올 때 색 보정이 넘어가는 시간 (초) */
export const FRAME_FADE_SEC = 0.6;

/** 색 보정·배지를 받을 곳 (테스트 대역처럼 없으면 조용히 건너뛴다) */
export interface FrameSinks {
  renderer?: { setGradePreset?(name: GradePreset, fadeSec?: number): void; gradePresetName?: GradePreset } | null;
  hud?: {
    showFrameBadge?(text: string): void;
    /** 층이 바뀌는 순간의 눈에 띄는 표지: 위쪽 레터박스 막대 안 짧은 층 카드 (hud.showLayerCard) */
    showLayerCard?(text: string): void;
    /** 층이 바뀌는 순간의 짧은 빛 (과거로 = 따뜻한 빛, 현재로 = 어두운 깜빡임) */
    flash?(color: { r: number; g: number; b: number; a: number }, sec: number): void;
    /** 지금 화면에 떠 있는 줄 (컷신 자막·대사창) — 층을 바꾸는 순간 그 줄의 층과 어긋나면 미룬다 */
    caption?: { text?: unknown } | null;
    activeDialogue?: { text?: unknown } | null;
  } | null;
}

/** 줄 단위 층 전환의 색 보정 넘김 (초) — 눈에 보이되 대사를 읽는 데 방해되지 않게 */
export const LINE_FADE_SEC = 0.5;
const CUE_WARM = { r: 1, g: 0.6, b: 0.25, a: 0.35 };
const CUE_DARK = { r: 0.06, g: 0.04, b: 0.03, a: 0.55 };

interface StagingBeatLite { ko?: string; en?: string; frameLayer?: string }
interface StagingChapterLite { book: number; chapter: number; beats: StagingBeatLite[] }
const STAGING_LITE = (stagingData as { chapters: StagingChapterLite[] }).chapters;

const isLayer = (v: unknown): v is FrameLayer => v === 'present' || v === 'legend' || v === 'memory';

/**
 * 장 하나의 「줄 → 층」 표 (docs/BOOK1_SHOTS.md §0 시간층 색감: 색은 무대가 아니라 지금 말하는 줄의 층).
 * 장 명세의 모든 대사(도입·막간·상호작용·선택·회수·결과·다리)와 연출 대본(staging.json)의 박자에서 만든다.
 * - 줄에 layer(명세)·frameLayer(연출 대본)가 적혀 있으면 그것.
 * - 막간·막간 선택 = preludeLayer(기본 현재), 다리 대사 = 현재.
 * - 상호작용: 층 바꿈 자리(layerShift.at)가 상호작용이면 그 앞은 장의 층, 그 자리부터는 바뀐 층 (0장 모래판).
 * - 나머지(도입·kit·결과·회수)는 장의 층. 한국어 원문과 영어 본문을 모두 키로 둔다 (자막은 tr() 를 거친다)
 */
export function buildLineLayers(spec: ChapterSpec, out: Map<string, FrameLayer>, book = 1): Map<string, FrameLayer> {
  out.clear();
  const put = (b: Beat | undefined, layer: FrameLayer): void => {
    if (!b || typeof b.text !== 'string') return;
    const own = (b as { layer?: unknown }).layer;
    const l = isLayer(own) ? own : layer;
    out.set(b.text, l);
    if (b.en) out.set(b.en, l);
  };
  const putAll = (bs: ReadonlyArray<Beat> | undefined, layer: FrameLayer): void => { if (bs) for (const b of bs) put(b, layer); };
  const base = spec.frameLayer;
  const ls = spec.layerShift;
  const pre = spec.preludeLayer ?? 'present';
  putAll(spec.intro, base);
  putAll(spec.prelude, pre);
  putAll(spec.preludeAfterChoice, pre);
  const interLayer = new Map<string, FrameLayer>();
  let shifted = false;
  for (const it of spec.interactions ?? []) {
    if (ls && ls.at === it.id) shifted = true;
    const l = shifted && ls ? ls.to : base;
    interLayer.set(it.id, l);
    putAll(it.lines, l);
  }
  for (const k of spec.kit ?? []) {
    putAll(k.prompts, base);
    for (const a of k.afterStep ?? []) putAll(a.lines, base);
  }
  for (const ch of spec.choices ?? []) {
    const l = ch.at === 'prelude' ? pre : interLayer.get(ch.at) ?? base;
    for (const o of ch.options) putAll(o.lines, l);
  }
  // 앞 장의 선택이 이 장에서 회수되는 갈래 대사
  for (const other of getBook1Spec().chapters) {
    for (const ch of other.choices ?? []) for (const p of ch.payoffs ?? []) {
      if ((p.book ?? 1) !== 1 || p.chapter !== spec.chapter) continue;
      for (const tag of Object.keys(p.lines)) putAll(p.lines[tag], base);
    }
  }
  putAll(spec.result?.lines, base);
  putAll(spec.result?.endLines, base);
  if (spec.result?.byChoice) for (const tag of Object.keys(spec.result.byChoice.lines)) putAll(spec.result.byChoice.lines[tag], base);
  putAll(spec.outroBridge, 'present');
  for (const st of STAGING_LITE) {
    if (st.book !== book || st.chapter !== spec.chapter) continue;
    for (const b of st.beats) {
      const l = isLayer(b.frameLayer) ? b.frameLayer : base;
      if (b.ko) out.set(b.ko, l);
      if (b.en) out.set(b.en, l);
    }
  }
  return out;
}

/** 액자 구조를 쓰는 권의 장 명세 (지금은 1권만) */
export function frameSpecFor(book: number, chapter: number): ChapterSpec | undefined {
  return book === 1 ? getChapterSpec(chapter) : undefined;
}

/** 장에 들어설 때의 층: 막간(prelude)이 있으면 막간의 층(기본 현재), 아니면 장의 층 */
export function entryLayer(spec: ChapterSpec): FrameLayer {
  if (spec.prelude && spec.prelude.length > 0 && spec.preludeStage) return spec.preludeLayer ?? 'present';
  return spec.frameLayer;
}

/** 장을 마칠 때의 층: 장 안에서 층이 바뀌면(layerShift) 바뀐 층 */
export function exitLayer(spec: ChapterSpec): FrameLayer {
  return spec.layerShift ? spec.layerShift.to : spec.frameLayer;
}

/** 층의 배지 문구: 장 자신의 층이면 장의 배지, 아니면 그 층을 쓰는 첫 장의 배지 (예: 0장 모래판 → 전설 배지) */
export function layerBadge(layer: FrameLayer, spec?: ChapterSpec): Bilingual {
  if (spec && spec.frameLayer === layer) return spec.frameBadge;
  for (const c of getBook1Spec().chapters) if (c.frameLayer === layer) return c.frameBadge;
  return { ko: '', en: '' };
}

export interface FrameEnter {
  from: FrameLayer | null;
  to: FrameLayer | null;
  /** 층이 앞 장과 달라졌나 (전환 연출을 붙이나) */
  changed: boolean;
  /** 배지를 띄웠나 (층이 바뀌었거나, 같은 층에서 자리가 바뀜) */
  badge: boolean;
}

export class FrameNarrative {
  /** 지금 시간층 (액자 구조가 없는 권이면 null) */
  layer: FrameLayer | null = null;
  /** 지금 장의 명세 (액자 구조가 없는 권이면 null) */
  spec: ChapterSpec | null = null;
  /** 마지막으로 띄운 배지 문구 (한국어 키) — 같은 층에서 자리가 바뀌었는지 가린다 */
  private lastBadge: string | null = null;
  /** 지금 색 보정이 입힌 층 (말하는 줄의 층 — 다리 대사·막간처럼 장의 층과 다를 수 있다) */
  graded: FrameLayer | null = null;
  /** 이 장의 줄 → 층 (enterChapter 가 채운다) */
  private readonly lineLayers = new Map<string, FrameLayer>();

  constructor(private readonly sinks: FrameSinks) {}

  /**
   * 장을 불러올 때 (무대를 세운 직후). instant=판을 연 첫 불러오기(바로 입힘).
   * layer 를 주면 그 층으로 들어선다 (기본: entryLayer — 막간이 있는 장은 막간의 층)
   */
  enterChapter(book: number, chapter: number, opts: { instant?: boolean; layer?: FrameLayer } = {}): FrameEnter {
    const from = this.layer;
    const spec = frameSpecFor(book, chapter) ?? null;
    this.spec = spec;
    const fade = opts.instant ? 0 : FRAME_FADE_SEC;
    if (!spec) {
      this.layer = null;
      this.lastBadge = null;
      this.lineLayers.clear();
      this.grade('none', fade);
      return { from, to: null, changed: from !== null, badge: false };
    }
    const to = opts.layer ?? entryLayer(spec);
    this.layer = to;
    buildLineLayers(spec, this.lineLayers, book);
    this.grade(to, fade);
    const changed = from !== to;
    // 같은 층이어도 장의 자리 배지가 앞에서 띄운 것과 다르면 (예: 10장 장막 → 11장 들판) 그 장의 배지를 띄운다
    const placeMoved = !changed && layerBadge(to, spec).ko !== (this.lastBadge ?? '');
    const badge = changed || placeMoved ? this.badge(to) : false;
    return { from, to, changed, badge };
  }

  /**
   * 장 안에서 층을 바꾼다 (layerShift·막간 끝). 바뀌었으면 배지를 띄우고 true.
   * 색 보정은 지금 떠 있는 줄이 다른 층의 줄이면 미룬다 — 그 줄이 지나고 새 층의 줄이 뜰 때 onLine 이 입힌다
   * (0장: 「이야기 청하기」의 현재 대사가 아직 떠 있는데 모래판을 눌러도 그 대사는 현재 색으로 끝까지 읽힌다)
   */
  shift(to: FrameLayer, fadeSec = FRAME_FADE_SEC): boolean {
    if (this.layer === to) return false;
    this.layer = to;
    const showing = this.showingLayer();
    if (!showing || showing === to) this.grade(to, fadeSec);
    this.badge(to);
    return true;
  }

  /**
   * 새 줄이 화면에 떴다 (hud.onLineShown). 그 줄의 층이 지금 색과 다르면 그 층으로 — 짧은 빛과 층 카드를 함께 (눈에 보이는 표지).
   * 표에 없는 줄(위젯 안내 등)은 색을 바꾸지 않는다
   */
  onLine(text: string): void {
    if (!this.spec) return;
    const l = this.lineLayers.get(text);
    // 전환 연출(createFrameTransition)·결과 장면이 렌더러에 직접 입힌 색도 있으니 렌더러의 지금 층을 기준으로 본다
    const rn = this.sinks.renderer?.gradePresetName;
    const cur: FrameLayer | null = isLayer(rn) ? rn : this.graded;
    if (!l || l === cur) return;
    const from = cur;
    this.grade(l, LINE_FADE_SEC);
    if (!from) return;
    this.sinks.hud?.flash?.(l === 'present' ? CUE_DARK : CUE_WARM, 0.35);
    const b = layerBadge(l, this.spec);
    if (b.ko) this.sinks.hud?.showLayerCard?.(tr(b.ko));
  }

  /** 이 줄의 층 (표에 없으면 undefined) — 결과 장면이 첫 구도에서 미리 색을 맞출 때 */
  layerOfLine(text: string): FrameLayer | undefined { return this.lineLayers.get(text); }

  /** 지금 떠 있는 줄의 층 (없거나 표에 없으면 null) */
  private showingLayer(): FrameLayer | null {
    const h = this.sinks.hud;
    if (!h) return null;
    const c = h.caption?.text, d = h.activeDialogue?.text;
    const t = typeof c === 'string' ? c : typeof d === 'string' ? d : null;
    return t ? this.lineLayers.get(t) ?? null : null;
  }

  /** 액자 구조 밖으로 (장 선택으로 다른 권 등) */
  reset(): void {
    this.layer = null;
    this.spec = null;
    this.lastBadge = null;
    this.lineLayers.clear();
    this.grade('none', 0);
  }

  private grade(name: GradePreset, fadeSec: number): void {
    this.graded = name === 'none' ? null : name;
    this.sinks.renderer?.setGradePreset?.(name, fadeSec);
  }

  private badge(layer: FrameLayer): boolean {
    const b = layerBadge(layer, this.spec ?? undefined);
    this.lastBadge = b.ko || null;
    if (!b.ko) return false;
    this.sinks.hud?.showFrameBadge?.(tr(b.ko));
    return true;
  }
}
