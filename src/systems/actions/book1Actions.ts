import { BOOK1_CHAPTER_STAGES } from '../story';
import { Rig, type Book1ActionContext } from './book1/rig';
import { stopAllKits } from './book1/kitDriver';
import { setPreludeSink } from './book1/ch08';
import { setupCh0 } from './book1/ch00';
import { setupCh1 } from './book1/ch01';
import { setupCh2 } from './book1/ch02';
import { setupCh3 } from './book1/ch03';
import { setupCh4 } from './book1/ch04';
import { setupCh5 } from './book1/ch05';
import { setupCh6 } from './book1/ch06';
import { setupCh7 } from './book1/ch07';
import { setupCh8 } from './book1/ch08';
import { setupCh9 } from './book1/ch09';
import { setupCh10 } from './book1/ch10';
import { setupCh11 } from './book1/ch11';
import { setupCh12 } from './book1/ch12';

export type { Book1ActionContext } from './book1/rig';

/** 장(0부터) → 무대. 원본은 장 명세 — story.ts 가 명세에서 만든 표를 그대로 다시 내보낸다 */
export { BOOK1_CHAPTER_STAGES };

/** 장별 장 논리 (docs/BOOK1_PLAN.md §3 — 명세 chapterSpec/book1.json 을 따른다) */
const CHAPTERS: ReadonlyArray<(r: Rig) => void> = [
  setupCh0, setupCh1, setupCh2, setupCh3, setupCh4, setupCh5, setupCh6,
  setupCh7, setupCh8, setupCh9, setupCh10, setupCh11, setupCh12,
];

/** 장 번호가 없으면(옛 호출) 그 무대를 쓰는 첫 장으로 본다 */
function resolveChapter(chapterIndex: number | undefined, stageId: string): number {
  if (chapterIndex !== undefined) return chapterIndex;
  return BOOK1_CHAPTER_STAGES.indexOf(stageId);
}

/**
 * 1권 장 논리를 건다. 장(chapterIndex)마다 그 장의 상호작용·kit·선택·회수만 건다.
 * 장을 마치면(결과 장면 뒤) onBook1Complete 를 한 번 부른다 (장 흐름이 다음 장으로 넘긴다. 마지막 장이면 2권으로).
 * 장의 무대가 아니면 아무것도 걸지 않는다 (장 흐름의 '다음 이야기로' 안전망이 대신한다).
 */
export function setupBook1Actions(ctx: Book1ActionContext): void {
  ctx.interactions.clear();
  stopAllKits();
  setPreludeSink(ctx.setPick);
  const stageId = ctx.stageId ?? 'ur_workshop';
  const chapter = resolveChapter(ctx.chapterIndex, stageId);
  if (chapter < 0 || chapter >= CHAPTERS.length || BOOK1_CHAPTER_STAGES[chapter] !== stageId) return;
  const r = new Rig({ ...ctx, stageId }, chapter);
  const pl = r.player();
  if (pl) pl.speedMul = 1;
  CHAPTERS[chapter](r);
}
