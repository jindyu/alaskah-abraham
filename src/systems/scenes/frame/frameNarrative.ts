import type { Bilingual, ChapterSpec, FrameLayer } from '../../../data/chapterSpec/schema';
import { getBook1Spec, getChapterSpec } from '../../../data/chapterSpec/schema';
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
  renderer?: { setGradePreset?(name: GradePreset, fadeSec?: number): void } | null;
  hud?: { showFrameBadge?(text: string): void } | null;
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
      this.grade('none', fade);
      return { from, to: null, changed: from !== null, badge: false };
    }
    const to = opts.layer ?? entryLayer(spec);
    this.layer = to;
    this.grade(to, fade);
    const changed = from !== to;
    // 같은 층이어도 장의 자리 배지가 앞에서 띄운 것과 다르면 (예: 10장 장막 → 11장 들판) 그 장의 배지를 띄운다
    const placeMoved = !changed && layerBadge(to, spec).ko !== (this.lastBadge ?? '');
    const badge = changed || placeMoved ? this.badge(to) : false;
    return { from, to, changed, badge };
  }

  /** 장 안에서 층을 바꾼다 (layerShift·막간 끝). 바뀌었으면 배지를 띄우고 true */
  shift(to: FrameLayer, fadeSec = FRAME_FADE_SEC): boolean {
    if (this.layer === to) return false;
    this.layer = to;
    this.grade(to, fadeSec);
    this.badge(to);
    return true;
  }

  /** 액자 구조 밖으로 (장 선택으로 다른 권 등) */
  reset(): void {
    this.layer = null;
    this.spec = null;
    this.lastBadge = null;
    this.grade('none', 0);
  }

  private grade(name: GradePreset, fadeSec: number): void {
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
