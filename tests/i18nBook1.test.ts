import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import enExtra from '../src/i18n/en_extra.json';
import book1Spec from '../src/data/chapterSpec/book1.json';

/** 플레이어에게 보이는 1권 명세 필드 (대사·상호작용 라벨·목표·행동 동사·선택지 프롬프트·장 제목·인용·화자) */
const SHOWN_FIELDS = new Set(['text', 'ko', 'label', 'goalText', 'prompt', 'title', 'verb', 'cite', 'speaker']);
const HANGUL = /[가-힣]/;

function collectShownKorean(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) collectShownKorean(item, out);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string' && SHOWN_FIELDS.has(key) && HANGUL.test(value)) out.add(value);
      else collectShownKorean(value, out);
    }
  }
}

describe('1권 명세 한국어 문자열 영어 번역', () => {
  const known = new Set<string>([...Object.keys(en), ...Object.keys(enExtra)]);
  const shown = new Set<string>();
  collectShownKorean(book1Spec, shown);

  it('명세에서 플레이어에게 보이는 한국어 문자열을 찾는다', () => {
    expect(shown.size).toBeGreaterThan(300);
  });

  it('명세의 모든 표시용 한국어 문자열이 en.json 또는 en_extra.json에 번역되어 있다', () => {
    const missing = [...shown].filter((ko) => !known.has(ko));
    expect(missing).toEqual([]);
  });

  it('명세의 영어 짝(en, labelEn, goalEn, promptEn, titleEn)이 있는 문자열은 번역 키로 등록되어 있다', () => {
    const missingPaired: string[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      const o = node as Record<string, unknown>;
      const pairs: [string, string][] = [
        ['text', 'en'], ['ko', 'en'], ['label', 'labelEn'], ['goalText', 'goalEn'],
        ['prompt', 'promptEn'], ['title', 'titleEn'],
      ];
      for (const [ko, enKey] of pairs) {
        const v = o[ko];
        if (typeof v === 'string' && HANGUL.test(v) && typeof o[enKey] === 'string' && !known.has(v)) missingPaired.push(v);
      }
      Object.values(o).forEach(walk);
    };
    walk(book1Spec);
    expect(missingPaired).toEqual([]);
  });
});
