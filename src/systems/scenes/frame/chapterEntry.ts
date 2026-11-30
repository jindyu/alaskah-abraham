import type { Step, CaptionStyle } from '../../cutscene/cutscene';
import type { SceneContext } from '../book1/book1Scenes';
import type { Beat, ChapterSpec } from '../../../data/chapterSpec/schema';
import * as THREE from 'three';
import { Actor } from '../../../entities/actor';
import { measureBox, zoomTo } from '../book1/sceneKit';
import { shotMark } from '../shotMark';

/**
 * 장 명세의 막간(prelude)·다리 대사(outroBridge)를 Cutscene 단계로 바꾼다.
 * 막간은 preludeStage(장막)에서 preludeHero(에서)로 재생되고, 그 뒤 장 흐름이 장의 본 무대로 옮긴다 (8장).
 */

/** 명세 대사 한 줄 → 자막 단계 (출처는 데이터로만 실린다) */
export function beatStep(b: Beat): Step {
  const style: CaptionStyle = b.style ?? (b.speaker ? 'voice' : 'narration');
  const cap: Step = { caption: b.text, style, src: b.src, hold: Math.max(3.2, Math.min(7, b.text.length * 0.11 + 1.6)) };
  if (b.speaker) (cap as { speaker?: string }).speaker = b.speaker;
  if (b.cite) (cap as { cite?: string }).cite = b.cite;
  return cap;
}

export function beatSteps(beats: ReadonlyArray<Beat> | undefined): Step[] {
  const out: Step[] = [];
  for (const b of beats ?? []) out.push(beatStep(b));
  return out;
}

/**
 * 막간 뒤(본 무대로 옮기기 전)에 끼울 단계 — 장 논리(WP5)가 막간 선택(예: 8장 esau_heart_1)과
 * 선택 뒤 대사(preludeAfterChoice)를 여기에 등록한다. 등록이 없으면 preludeAfterChoice 를 그대로 읽는다.
 */
export type PreludeHook = (c: SceneContext, spec: ChapterSpec) => Step[];
const preludeHooks = new Map<number, PreludeHook>();
export function registerPreludeHook(chapter: number, hook: PreludeHook | null): void {
  if (hook) preludeHooks.set(chapter, hook);
  else preludeHooks.delete(chapter);
}
export function preludeHookFor(chapter: number): PreludeHook | undefined { return preludeHooks.get(chapter); }

/** 막간 단계: 장막의 늙은 아브라함을 자리에 앉히고 막간 대사 → (등록된) 막간 선택 */
const SHOT_NAMES: readonly string[] = ['brazier', 'esau'];
export function createPreludeSteps(c: SceneContext, spec: ChapterSpec): Step[] {
  const steps: Step[] = [];
  const shotObjs: THREE.Object3D[] = [];
  steps.push({ do: () => {
    const st = c.stageManager?.stage;
    const tent = st?.tentDetails;
    if (tent && st) {
      const seat = tent.anchors.abrahamSeat;
      const hearth = tent.anchors.hearth;
      const a = new Actor('abraham');
      a.root.position.set(seat.x, 0, seat.z + 1.0); // 자리 바로 앞 (자리 자체는 충돌체)
      a.face({ x: hearth.x, z: hearth.z });
      st.root.add(a.root); // 무대를 바꾸면 무대와 함께 치워진다
      // 0장 구성의 장막 (docs/BOOK1_SHOTS.md 8장 도입①): 기울기 24 — 화로와 에서가 한 화면
      const p = c.player.root.position;
      c.renderer.setTilt(24);
      if ((c.renderer as { isPortrait?: boolean }).isPortrait) zoomTo(c, 2); // 세로: 장막 밖 빈 땅이 화면을 채우지 않게
      c.setCameraFocus((p.x + hearth.x) * 0.5, 1.0, (p.z + hearth.z) * 0.5);
      shotObjs.length = 0;
      shotObjs.push(measureBox(c, 'brazier', hearth.x, 0, hearth.z, 1.3, 1.3, 1.3), c.player.root);
    }
  } });
  steps.push({ wait: 0.6 });
  steps.push({ do: () => { if (shotObjs.length) shotMark(`ch${String(spec.chapter).padStart(2, '0')}_intro_interlude`, shotObjs, SHOT_NAMES); } });
  steps.push({ wait: 0.5 });
  for (const s of beatSteps(spec.prelude)) steps.push(s);
  const hook = preludeHookFor(spec.chapter);
  if (hook) for (const s of hook(c, spec)) steps.push(s);
  else for (const s of beatSteps(spec.preludeAfterChoice)) steps.push(s);
  return steps;
}

/** 장 끝 다리 대사 단계 (없으면 빈 배열) */
export function createOutroBridgeSteps(spec: ChapterSpec | undefined | null): Step[] {
  if (!spec?.outroBridge?.length) return [];
  return [{ wait: 0.4 }, ...beatSteps(spec.outroBridge)];
}
