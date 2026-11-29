/** 액자 구조(시간층·전환·막간·다리 대사) — 장 흐름과 1권 장 논리(WP5)·결과 장면(WP6)이 쓰는 입구 */
export { FrameNarrative, FRAME_FADE_SEC, frameSpecFor, entryLayer, exitLayer, layerBadge, type FrameSinks, type FrameEnter } from './frameNarrative';
export { createFrameTransition, DISSOLVE_SEC, TITLE_CARD_SEC, RETURN_SEC } from './frameTransition';
export { beatStep, beatSteps, createPreludeSteps, createOutroBridgeSteps, registerPreludeHook, preludeHookFor, type PreludeHook } from './chapterEntry';
