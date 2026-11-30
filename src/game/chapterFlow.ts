import type { Hud } from '../ui/hud';
import type { AudioManager } from '../audio/audioManager';
import type { CrowdManager } from '../entities/crowd';
import type { ParticleManager } from '../renderer/particles';
import type { Interactions } from '../systems/interaction';
import type { Cutscene } from '../systems/cutscene/cutscene';
import type { CutsceneEngine } from '../systems/cutscene/cutsceneEngine';
import type { StageManager, StageId } from '../world/stageManager';
import type { Player } from '../entities/player';
import type { ProtagonistId } from '../entities/cast';
import type { SceneContext } from '../systems/scenes/book1/book1Scenes';
import { createBook1IntroSteps } from '../systems/scenes/book1/book1Scenes';
import { onBook1Line } from '../systems/scenes/book1/results';
import { applyStagingCamera, createStagingSteps, stagingFor } from '../systems/scenes/staging/chapterStaging';
import { FrameNarrative, createFrameTransition, createOutroBridgeSteps, createPreludeSteps, entryLayer, frameSpecFor, layerBadge } from '../systems/scenes/frame';
import type { ChapterSpec } from '../data/chapterSpec/schema';
import type { Step } from '../systems/cutscene/cutscene';
import { createShechemAltarSteps, createEgyptBorderSteps, createHobahRescueSteps } from '../systems/scenes/book2/book2Scenes';
import { createStarsCovenantSteps } from '../systems/scenes/book3/book3Scenes';
import { createThreeVisitorsSteps, createSodomRiotSteps } from '../systems/scenes/book4/book4Scenes';
import { createIsaacBirthFeastSteps, createRoadToMoriahSteps } from '../systems/scenes/book5/book5Scenes';
import { createSarahMourningSteps } from '../systems/scenes/book6/book6Scenes';
import { BOOKS } from '../data/books';
import { getChapterContext } from '../systems/story';
import { SAFETY_NET_ID } from './guidance';
import { MINIMAP_LABELS, setChapterTime, type Region } from './atmosphere';
import { book1ChapterTime } from './timeOfDay';
import { sceneKeyFor, type SceneKey } from './chapterRouter';
import { cancelTimers } from './timers';
import { toggleChapterSelect } from './panelToggles';
import { nextChapterTarget, clampTarget, entersFinale } from './progression';
import { wrapCutscene, wrapHud, wrapQuiet, type ChapterLog } from './chapterLog';
import { wireChapterActions } from './actionWiring';
import { createChapterPlayback } from './chapterPlayback';
import { dominantTrait, epilogueFor, epilogueLines } from './storyFlags';
import { loopSignature, type GameState } from './gameState';

/** 문자열 → StageId (알 수 없는 무대면 즉시 오류: 잘못된 전환이 조용히 넘어가지 않게) */
export function toStageId(id: string): StageId {
  if (Object.prototype.hasOwnProperty.call(MINIMAP_LABELS, id)) return id as StageId;
  throw new Error(`알 수 없는 무대 id: ${id}`);
}

/** 컷신 엔진의 맵 ID → 무대 id */
export function stageForMapId(mapId: string): StageId {
  switch (mapId) {
    case 'PALACE_UR': return 'ur_palace';
    case 'FURNACE': return 'ur_furnace';
    case 'FIELD': return 'shechem_bethel';
    case 'EGYPT': return 'egypt';
    case 'SODOM': return 'sodom';
    case 'BEERSHEBA': return 'beersheba';
    case 'MORIAH': return 'moriah';
    default: return 'ur_workshop';
  }
}

/** 장 끝 다리 대사 컷신 태그 */
export const OUTRO_TAG = 'frame_outro';

export interface ChapterFlowDeps {
  state: GameState;
  /** 저장에서 이어 시작했나 (1권 인트로는 새 판·플레이 2초 미만에서만 재생) */
  hasSave: boolean;
  hud: Hud;
  audio: AudioManager;
  crowd: CrowdManager;
  particles: ParticleManager;
  interactions: Interactions;
  cutscene: Cutscene;
  cutsceneEngine: CutsceneEngine;
  stageManager: StageManager;
  player: Player;
  chapterLog: ChapterLog;
  sceneCtx: SceneContext;
  applyAtmosphere(region: Region, stageId: StageId): void;
  setHero(hero: ProtagonistId): void;
  /**
   * 장을 불러올 때마다(상태·무대가 새 장으로 바뀐 직후, 들어가는 연출이 시작되기 전) 부른다.
   * boot = 판을 연 첫 불러오기(이어하기 재생 전). 이전 장의 클릭 이동 취소·장 경계 저장에 쓴다.
   */
  onChapterLoaded?(boot: boolean): void;
  /** 이야기를 모두 마쳤을 때(아우트로를 끝냄) 끝난 상태로 둔다 — 기본은 장 선택을 연다 */
  onStoryFinished?(): void;
  /**
   * 이어하기(S8): 저장에 이 장의 진행 기록(chapterLog)이 있나. 그렇다면 첫 불러오기에서 장 도입(인트로·연출·막간·대본)을
   * 건너뛰고 곧바로 장의 본 무대에 선다 — 「이어서」 카드는 resumeFromSave 가 진행을 되살린 뒤 띄운다
   */
  resumeWithProgress?: boolean;
}

export interface ChapterFlow {
  loadChapter(book: number, chapter: number, forceLoop?: boolean): void;
  advanceChapter(): void;
  setupInteractiveLoop(): void;
  markChapterDone(): void;
  /** 연출 뒤에 이어 붙기로 한 장 대본을 취소한다 (QA 의 컷신 건너뛰기용) */
  cancelScript(): void;
  /** 액자 시간층 (1권). 장 논리가 layerShift 자리에서 frame.shift(to) 를 부른다 */
  readonly frame: FrameNarrative;
}

/** 장 명세의 소리 선언 (1권). null·'' = 침묵. prelude* 가 없으면 본 장의 값을 쓴다 */
type SpecAudio = { bgm?: string | null; ambience?: string | null; preludeBgm?: string | null; preludeAmbience?: string | null };
/** 무대에 깔 소리 (배경음·환경음 — null 이면 끈다) */
export interface ChapterBed { bgm: string | null; ambience: string | null }

/**
 * 1권 장의 소리: 장 명세(audio)가 기준이다 — 무대 기본 소리·staging 의 bgm 은 쓰지 않는다.
 * phase='prelude' 는 막간(8장 장막) — preludeBgm/preludeAmbience 가 있으면(null 포함) 그것, 없으면 본 장의 값.
 * 1권이 아니거나 명세가 없으면 null (무대 기본 소리).
 */
export function chapterBed(spec: ChapterSpec | undefined | null, phase: 'prelude' | 'main' = 'main'): ChapterBed | null {
  const a = spec?.audio as SpecAudio | undefined;
  if (!a) return null;
  const has = (k: keyof SpecAudio): boolean => Object.prototype.hasOwnProperty.call(a, k);
  const bgm = phase === 'prelude' && has('preludeBgm') ? a.preludeBgm : a.bgm;
  const ambience = phase === 'prelude' && has('preludeAmbience') ? a.preludeAmbience : a.ambience;
  return { bgm: bgm || null, ambience: ambience || null };
}

/** 이 컷신 태그는 장의 도입 연출인가 (이어하기에서 건너뛴다) */
function isIntroTag(tag: string | undefined): boolean {
  return !!tag && tag.startsWith('staging_');
}

/**
 * 장 불러오기·상호작용 루프 세우기·다음 장 이동·대단원(에필로그) 흐름.
 * createGame 의 클로저였던 것을 상태 객체(GameState) + 의존성 묶음으로 분리했다.
 */
export function createChapterFlow(d: ChapterFlowDeps): ChapterFlow {
  const { state, hud, audio, crowd, particles, interactions, cutscene, cutsceneEngine, stageManager, player, chapterLog, sceneCtx } = d;

  // 직접 쓴 장면 팩토리 (키는 chapterRouter.ts 의 SceneKey)
  const sceneFactories: Record<SceneKey, () => Parameters<Cutscene['play']>[0]> = {
    book2_shechem: () => createShechemAltarSteps(sceneCtx),
    book2_egypt: () => createEgyptBorderSteps(sceneCtx),
    book2_hobah: () => createHobahRescueSteps(sceneCtx),
    book3_stars: () => createStarsCovenantSteps(sceneCtx),
    book4_visitors: () => createThreeVisitorsSteps(sceneCtx),
    book4_sodom: () => createSodomRiotSteps(sceneCtx),
    book5_isaac_birth: () => createIsaacBirthFeastSteps(sceneCtx),
    book5_moriah_road: () => createRoadToMoriahSteps(sceneCtx),
    book6_sarah: () => createSarahMourningSteps(sceneCtx),
  };

  // ── 챕터 대본(JSON) 대사 재생·전승 안내: chapterPlayback.ts (직접 쓴 장면이 없는 챕터에서만, 해당 권만 동적으로 불러온다) ──
  const playback = createChapterPlayback({
    getBook: () => state.book,
    getChapter: () => state.chapter,
    meta: (b, c) => BOOKS[b]?.chapters[c],
    busy: () => cutscene.running || cutsceneEngine.running,
    stagingRunning: () => cutscene.running && cutscene.tag.startsWith('staging_'),
    playSteps: (steps) => cutsceneEngine.playSequence(steps as never),
    toast: (key, icon, text, count, life) => hud.toast(key, icon, text, count, life),
  });

  // 액자 시간층: 장을 불러올 때 색 보정·배지 (1권만, 다른 권은 보정을 끈다)
  const frame = new FrameNarrative({ renderer: sceneCtx.renderer, hud });
  // 시간층 색 = 지금 말하는 줄의 층 (자막·대사창이 바뀔 때마다 HUD 가 알린다)
  hud.onLineShown = (t: string) => { frame.onLine(t); if (state.book === 1) onBook1Line(sceneCtx, state.chapter, t); };
  /** 이번 불러오기가 이어하기라 장 도입을 건너뛰는가 (액션이 거는 도입 연출도 막는다) */
  let skipIntro = false;
  /** 도입 연출만 곧바로 끝난 것으로 치는 컷신 (이어하기의 첫 불러오기에서 액션 모듈이 거는 staging_* 재생) */
  const introlessCutscene = new Proxy(cutscene, {
    get(t, prop) {
      if (prop === 'play') {
        return (steps: Step[], onDone?: () => void, tag?: string) => {
          if (skipIntro && isIntroTag(tag)) { if (onDone) onDone(); return; }
          t.play(steps, onDone, tag);
        };
      }
      const v = (t as unknown as Record<string | symbol, unknown>)[prop];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
    set(t, prop, value) { (t as unknown as Record<string | symbol, unknown>)[prop] = value; return true; },
  });

  function markChapterDone(): void { state.doneChapters.add(`${state.book}:${state.chapter}`); }

  /** 이번 장 불러오기에서 상호작용 루프를 이미 걸었나 (장 대본 재생이 끝날 때 다시 걸어 진행을 지우지 않게) */
  let loopWired = false;
  /** 같은 장 안에서 무대를 오가도 남는 액션 상태 (장이 바뀌면 비운다) */
  const chapterMemo = new Map<string, unknown>();
  /** 장 불러오기 횟수 — 첫 불러오기(이어하기) 뒤에는 저장 당시 무대를 되살리지 않는다 */
  let loads = 0;
  /** 이번 판에서 맺음말(선택 요약)을 이미 보였나 */
  let summaryShown = false;

  /** 이어하기: 장 진행 재생이 끝나면 저장 당시의 무대로 되돌린다 (컷신이 바꾼 무대 — 예: 1권 풀무불 뒤의 풀무불 무대) */
  function restoreSavedStage(): void {
    const id = state.resumeStageId;
    state.resumeStageId = null;
    if (!id || stageManager.stage?.id === id) return;
    if (!Object.prototype.hasOwnProperty.call(MINIMAP_LABELS, id)) return; // 알 수 없는 무대: 장 기본 무대 그대로
    const st = stageManager.loadStage(id as StageId);
    d.applyAtmosphere(st.region, st.id);
    player.root.position.set(st.spawn.x, 0, st.spawn.z);
    playBed(st, 'main');
  }

  /** 무대의 소리를 깐다: 1권은 장 명세의 소리(침묵 포함), 다른 권은 무대 기본 소리 */
  function playBed(st: { bgm: string; ambience: string }, phase: 'prelude' | 'main'): void {
    const bed = state.book === 1 ? chapterBed(frameSpecFor(1, state.chapter), phase) : null;
    const bgm = bed ? bed.bgm : st.bgm;
    const amb = bed ? bed.ambience : st.ambience;
    if (bgm) audio.playBgm(bgm); else audio.stopBgm();
    if (amb) audio.playAmbience(amb); else audio.stopAmbience();
  }
  chapterLog.onReplayEnd = restoreSavedStage;

  /** 장면별 액션을 등록하고, 아무 상호작용도 없는 장(소프트락)에는 '다음 이야기로' 안전망을 둔다 */
  function setupInteractiveLoop(): void {
    loopWired = true;
    wireActions();
    // 1~6권 모두 장마다 그 장의 행동만 건다 (1권도 장별 루프)
    if (state.book >= 1 && state.book <= 6 && interactions.size > 0) {
      // 서명은 (권, 장)별: 끝낸 장의 기록이 같은 행동 id 를 등록하는 다른 장을 비우지 않는다
      const sig = loopSignature(state.book, idsOf(), state.chapter);
      // 이미 끝낸 루프는 반복하지 않는다 (장 선택으로 직접 들어오면 다시 플레이 가능)
      if (!state.forceLoop && state.loopsDone.has(sig)) interactions.clear();
      else state.chapterSigs.add(sig);
    }
    // 프롤로그(0)·아우트로(7)도 대본이 끝나면 '다음 이야기로'(아우트로는 '마무리하기')로 이어 갈 수 있다
    if (state.book >= 0 && state.book < BOOKS.length && interactions.size === 0) addContinueInteraction();
  }

  function* idsOf(): Generator<string> { for (const it of interactions.values()) yield it.id; }

  function addContinueInteraction(): void {
    // 이 장에는 다른 목표가 없으므로 목표 패널도 '이야기 이어가기'로 맞춘다 (이전 장/기본 목표가 남지 않게)
    hud.goalCategory = BOOKS[state.book]?.title ?? null;
    hud.goal = `${BOOKS[state.book]?.chapters[state.chapter]?.title ?? ''}\n▪ 이야기를 읽고 E키로 다음 장으로 이어 가기`;
    hud.goalProgress = null;
    hud.hint = '대사를 모두 읽은 뒤 E키를 누르면 다음 이야기로 넘어간다';
    const st = stageManager.stage;
    const spot = { x: (st ? st.spawn.x : 0) + 2.5, z: st ? st.spawn.z : 0 };
    // 마지막 장이면 '다음 이야기'가 아니라 맺음임을 알린다 (문구는 추가 시점에 한 번 정해 프레임마다 문자열을 만들지 않는다)
    const isLast = nextChapterTarget(BOOKS, state.book, state.chapter).ending === true;
    const netLabel = isLast ? '이야기를 마무리하기' : '다음 이야기로 나아가기';
    interactions.add({
      id: SAFETY_NET_ID,
      pos: () => spot,
      height: 1.4,
      r: 60, // 무대 어디서든 E 로 이어 갈 수 있게 (표식까지 걸어가지 않아도 됨)
      label: () => (cutsceneEngine.running || cutscene.running ? null : netLabel),
      act: () => advanceChapter(),
    });
  }

  function wireActions(): void {
    wireChapterActions({
      book: state.book,
      chapter: state.chapter,
      stage: stageManager.stage,
      interactions,
      hud: wrapHud(hud, chapterLog),
      audio: wrapQuiet(audio, chapterLog),
      particles: wrapQuiet(particles, chapterLog),
      cutscene: wrapCutscene(introlessCutscene, chapterLog),
      sceneCtx,
      chapterMemo,
      frame,
      advanceChapter: () => advanceChapter(),
      loadChapter: (bk, ch) => { markChapterDone(); loadChapter(bk, ch); },
      getPick: (id) => state.picks.get(id),
      setPick: (id, tag) => { state.picks.set(id, tag); },
      getTrait: () => dominantTrait(state.picks),
      switchStage: (sId) => {
        const newStage = stageManager.loadStage(toStageId(sId));
        d.applyAtmosphere(newStage.region, newStage.id);
        player.root.position.set(newStage.spawn.x, 0, newStage.spawn.z);
        audio.playBgm(newStage.bgm);
        audio.playAmbience(newStage.ambience);
        setupInteractiveLoop();
      },
    });
  }

  /** 지금까지 한 선택의 맺음말 자막을 보인 뒤 대단원 배너를 띄우고 then 을 부른다 (자막이 없으면 배너만) */
  function showSummary(then: () => void): void {
    summaryShown = true;
    const ep = epilogueFor(state.picks);
    const lines = epilogueLines(state.picks);
    if (lines.length > 0) {
      cutscene.play(lines.map((caption) => ({ caption, hold: 4.6 })), () => {
        hud.celebrate(ep.title, ep.sub);
        then();
      }, 'epilogue');
      return;
    }
    hud.celebrate(ep.title, ep.sub);
    then();
  }

  function advanceChapter(): void {
    markChapterDone();
    for (const sig of state.chapterSigs) state.loopsDone.add(sig);
    const target = nextChapterTarget(BOOKS, state.book, state.chapter);
    // 6권 마지막 장 → 아우트로: 선택의 성향에 따른 맺음말과 여정의 기록을 아우트로 앞에 보인다
    if (entersFinale(BOOKS, state.book, target)) {
      showSummary(() => loadChapter(target.book, target.chapter));
      return;
    }
    if (target.ending) {
      // 아우트로를 마칠 때: 맺음말을 아직 보지 않았으면(장 선택으로 바로 들어온 경우) 여기서 보이고, 봤으면 배너만.
      // 그 뒤에는 아우트로를 다시 불러오지 않고 끝난 상태로 둔다 (예전에는 아우트로(7,0)를 되풀이해 불러왔다)
      if (!summaryShown) { showSummary(finishStory); return; }
      const ep = epilogueFor(state.picks);
      hud.celebrate(ep.title, ep.sub);
      finishStory();
      return;
    }
    // 1권: 장 끝 다리 대사(outroBridge)를 읽힌 뒤 다음 장으로 (재생 중 진행 복원이면 건너뜀)
    const bridge = chapterLog.replaying ? [] : createOutroBridgeSteps(frameSpecFor(state.book, state.chapter));
    if (bridge.length > 0) {
      if (cutscene.running && cutscene.tag === OUTRO_TAG) return; // 이미 다리 대사 중 (두 번 눌림)
      const from = { book: state.book, chapter: state.chapter };
      cutscene.play(bridge, () => {
        if (state.book !== from.book || state.chapter !== from.chapter) return; // 그 사이 장 선택으로 다른 장
        loadChapter(target.book, target.chapter);
      }, OUTRO_TAG);
      return;
    }
    loadChapter(target.book, target.chapter);
  }

  /** 이야기를 모두 마침: 진행 중이던 지연 실행을 끊고 장 선택을 연다(이미 열려 있으면 그대로) */
  function finishStory(): void {
    cancelTimers();
    if (d.onStoryFinished) { d.onStoryFinished(); return; }
    if (!hud.chapterSelect.open) toggleChapterSelect(hud, state.book, state.chapter);
  }

  function loadChapter(bookIdx: number, chapterIdx: number, forceLoop = false): void {
    playback.cancel(); // 이전 장의 대본 로드 결과는 버린다
    skipIntro = loads === 0 && !!d.resumeWithProgress;
    try {
      loadChapterCore(bookIdx, chapterIdx, forceLoop);
      if (!skipIntro) playback.play(); // 이어하기: 장 대본(도입)도 다시 읽히지 않는다
    } finally {
      skipIntro = false;
    }
  }

  /** 장의 본 무대를 세운다 (무대·대기·출발점·소리) */
  function enterStage(id: StageId, phase: 'prelude' | 'main' = 'main'): ReturnType<StageManager['loadStage']> {
    const st = stageManager.loadStage(id);
    d.applyAtmosphere(st.region, st.id);
    // 1권 왕궁: 2장(광장 행렬)과 6장(밤의 왕좌홀)은 같은 무대의 다른 꾸밈 (docs/BOOK1_SHOTS.md §0 「장마다 다른 장소」)
    if (state.book === 1) st.palaceDetails?.applyChapter?.(state.book, state.chapter);
    player.root.position.set(st.spawn.x, 0, st.spawn.z);
    playBed(st, phase);
    return st;
  }

  /** 1권 연출(staging)의 bgm 은 쓰지 않는다 — 소리는 장 명세가 깐다 (빈 키 = playBgm 이 아무것도 안 함) */
  function specBgm<T extends { bgm: string }>(s: T): T { return s.bgm ? { ...s, bgm: '' } : s; }

  function loadChapterCore(bookIdx: number, chapterIdx: number, forceLoop: boolean): void {
    cancelTimers(); // 이전 장에서 걸어 둔 대사·선택지 지연 실행을 무효화
    const boot = loads++ === 0;
    if (!boot) state.resumeStageId = null; // 이어하기의 첫 장이 아니면 저장 당시 무대는 무관
    loopWired = false;
    chapterMemo.clear();
    hud.clearToasts(); // 이전 장의 도감·획득 알림이 새 장 화면에 남지 않게
    state.chapterSigs.clear();
    chapterLog.reset();
    // 첫 불러오기(이어하기)는 저장에서 되살린 '다시 하는 중' 상태를 이어 쓴다 (장 선택으로 끝낸 장을 다시 하던 저장)
    state.forceLoop = forceLoop || (boot && state.forceLoop);
    const target = clampTarget(BOOKS, bookIdx, chapterIdx);
    state.book = target.book;
    state.chapter = target.chapter;
    const bData = BOOKS[state.book];

    interactions.clear();
    // 이전 장의 목표 패널이 남지 않도록 권·장 제목으로 초기화 (각 권 액션이 필요하면 덮어씀)
    hud.goalCategory = bData.title;
    hud.goal = bData.chapters[state.chapter]?.title ?? null;
    hud.goalProgress = null;
    hud.hint = null;
    crowd.clear();
    particles.clear();
    cutsceneEngine.stop();
    cutscene.abort();

    const ctx = getChapterContext(state.book, state.chapter);
    // 1권 액자: 막간(prelude)이 있는 장은 막간 무대·주인공으로 먼저 선다 (이어하기면 막간을 건너뛰고 본 무대로)
    const spec = frameSpecFor(state.book, state.chapter);
    const prelude = !!spec && !skipIntro && !!spec.prelude?.length && !!spec.preludeStage;
    d.setHero(prelude && spec?.preludeHero ? spec.preludeHero as ProtagonistId : ctx.hero);
    // 장 시간대 (1권 stageVariant: 밤·저녁 …) — 장의 본 무대에만 덧입힌다 (막간 장막은 장막 고유 조명)
    setChapterTime(state.book === 1 && spec ? book1ChapterTime(state.chapter, spec.stageVariant) : null, ctx.stageId);

    const stage = enterStage(prelude && spec?.preludeStage ? toStageId(spec.preludeStage) : ctx.stageId, prelude ? 'prelude' : 'main');
    hud.goal = ctx.defaultGoal;

    // 시간층: 색 보정은 늘, 배지는 층이 앞 장과 달라졌을 때만. 전환 연출은 판을 연 첫 불러오기가 아닐 때만
    // 1권은 첫 프레임부터 그 장(막간이면 막간)의 층 색 — 앞 장의 색이 남은 채 도입이 시작되지 않게 (전환 표지는 불꽃·연기·빛으로)
    const fr = frame.enterChapter(state.book, state.chapter, { instant: boot || state.book === 1, layer: spec && !prelude ? spec.frameLayer : undefined });
    // 층이 바뀌면 배지(왼쪽 위)가 층을 알리고, 장 도입 연출(staging)이 장 제목 카드를 띄운다 — 그럴 때 전환에는 카드를 따로 두지 않는다
    const introStaging = state.book === 1 ? stagingFor(1, state.chapter) : null;
    const introCard = !!introStaging && introStaging.stage === stage.id;
    const transition: Step[] = !boot && fr.changed && fr.to
      ? createFrameTransition(sceneCtx, fr.from, fr.to, { title: introCard ? '' : layerBadge(fr.to, spec).ko, entry: state.book === 1 }) : [];

    // 대사 기록 화면의 장 머리글
    hud.backlogHeader(bData.chapters[state.chapter]?.title ?? spec?.title ?? '');

    // 들어가는 연출이 시작되기 전: 이전 장의 클릭 이동을 끊고, 장 경계(끝낸 장 포함)를 저장한다
    if (d.onChapterLoaded) d.onChapterLoaded(boot);

    // 1권: 장마다 그 장의 행동(우르 공방 세 장 + 단계형 루프)을 걸고, 들어올 때 연출을 먼저 보인다
    if (state.book === 1) {
      const getPick = (id: string): string | undefined => state.picks.get(id);
      if (prelude && spec) {
        // 막간(장막·에서) → 현재→기억 전환 → 본 무대·본 주인공으로 옮겨 행동을 걸고 → 본 무대의 도입 연출
        const main = stagingFor(1, state.chapter);
        const bk = state.book, ch = state.chapter;
        let switched = false;
        const toMain = (): void => {
          if (switched || state.book !== bk || state.chapter !== ch) return;
          switched = true;
          d.setHero(ctx.hero);
          enterStage(ctx.stageId, 'main');
          frame.shift(spec.frameLayer, 0);
          setupInteractiveLoop();
        };
        const steps: Step[] = [
          ...transition,
          ...createPreludeSteps(sceneCtx, spec),
          // 본 무대 도입이 장 제목 카드를 띄우면 전환은 디졸브만 (층은 toMain 의 배지가 알린다)
          ...createFrameTransition(sceneCtx, entryLayer(spec), spec.frameLayer, { title: main && main.stage === ctx.stageId ? '' : spec.frameBadge.ko }),
          { do: toMain },
        ];
        if (main && main.stage === ctx.stageId) for (const st of createStagingSteps(sceneCtx, specBgm(main), getPick)) steps.push(st);
        // 장면을 통째로 건너뛰어도(skipToEnd) 본 무대로는 옮긴다
        cutscene.play(steps, toMain, `staging_1_${state.chapter}`);
        return;
      }
      setupInteractiveLoop();
      if (skipIntro) return; // 이어하기: 도입 연출 없이 곧바로 (「이어서」 카드는 resumeFromSave)
      // 새 판 인트로는 프롤로그(1권 1장)에서만 — 저장 없이 시작한 판에서 다른 장으로 이동할 때마다 인트로가 되풀이되지 않게 한다
      // 새 판의 0장: 권 제목 카드 → 0장 도입(액자를 여는 첫 화면). 제목 카드만 보이고 도입이 빠지지 않게 이어 붙인다
      const newGameTitle = (!d.hasSave || state.playSeconds < 2) && state.chapter === 0;
      // 1권의 각 장도 들어올 때 직접 쓴 연출(staging.json)을 먼저 보인다 — 시간층이 바뀌었으면 전환 연출을 앞에 붙인다
      const s = stagingFor(1, state.chapter);
      // 도입 첫 화면 구도: 전환 연출·제목 카드보다 먼저 (docs/BOOK1_SHOTS.md 장별 도입 — 이어하기는 놀이 카메라 그대로)
      if (s && s.stage === stage.id) applyStagingCamera(sceneCtx, s);
      if (newGameTitle) {
        const intro = s && s.stage === stage.id ? createStagingSteps(sceneCtx, specBgm(s), getPick) : [];
        cutscene.play([...createBook1IntroSteps(sceneCtx), ...intro], undefined, 'book1_intro');
        return;
      }
      if (s && s.stage === stage.id) cutscene.play([...transition, ...createStagingSteps(sceneCtx, specBgm(s), getPick)], undefined, `staging_1_${state.chapter}`);
      else if (transition.length > 0) cutscene.play(transition, undefined, 'frame_transition');
      return;
    }

    // 2~6권: 무대별 상호작용 루프를 세우고, 직접 쓴 장면이 있는 장은 그 컷신을 재생한다 (표: chapterRouter.ts).
    // 직접 쓴 장면이 없는 장은 loadChapter 가 챕터 대본(JSON)의 대사를 재생한다 (playChapterScript).
    if (state.book >= 2 && state.book <= 6) {
      setupInteractiveLoop();
      const key = sceneKeyFor(state.book, state.chapter);
      if (key && !skipIntro) cutscene.play(sceneFactories[key](), undefined, key);
      return;
    }

    const chData = bData.chapters[state.chapter];
    if (chData && chData.steps && chData.steps.length > 0) {
      cutsceneEngine.playSequence(chData.steps);
    } else {
      setupInteractiveLoop();
    }
  }

  return {
    loadChapter,
    advanceChapter,
    // 컷신 엔진이 장 대본(대사) 재생을 마칠 때 부른다: 이번 장에서 이미 루프를 걸었으면 다시 걸지 않는다
    // (다시 걸면 이어하기로 되살린 진행이나 대사 중에 한 행동이 지워진다). 프롤로그·아우트로는 여기서 처음 건다
    setupInteractiveLoop: () => { if (!loopWired) setupInteractiveLoop(); },
    markChapterDone,
    /** 연출 뒤에 이어 붙기로 한 장 대본을 취소한다 (QA 의 컷신 건너뛰기용) */
    cancelScript: () => playback.cancel(),
    frame,
  };
}
