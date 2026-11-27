import type { GetPick, SetPick } from './pickTypes';
import { createIshmaelPleaSteps } from './consequenceScenes';
import { after } from '../../game/timers';
import type { Interactions } from '../interaction';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { ParticleManager } from '../../renderer/particles';
import type { Cutscene } from '../cutscene/cutscene';
import type { SceneContext } from '../scenes/book1/book1Scenes';
import { playChapterStaging } from '../scenes/staging/chapterStaging';
import {
  createHagarLahairoiSteps,
  createIshmaelArcherSteps,
  createCircumcisionNewNameSteps,
  createAbrahamsLaughterSteps,
} from '../scenes/book3/book3Scenes';

export interface Book3ActionContext {
  /** 지금 들어온 장 번호 (연출 재생에 쓴다 — 목표 문구로 추측하지 않는다) */
  chapterIndex?: number;
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  /** 지금 무대 id (없으면 sceneCtx.stageManager 의 무대) */
  stageId?: string;
  onBook3Complete: () => void;
  /** 앞서 한 선택(갈래) 기록 (저장됨) */
  setPick?: SetPick;
  /** 앞서 한 선택 읽기 — 활을 가르쳐 준 아브라함은 장막에서 셋째 대답을 얻는다 */
  getPick?: GetPick;
}

// Module-level position buffers (zero per-frame allocations)
const POS_STARS_VISTA = { x: 7, z: -5 };
const POS_COVENANT_ALTAR = { x: 6, z: 2 };
const POS_LAHAIROI_WELL = { x: 0, z: 0 };
const POS_ARCHERY_TARGET = { x: 9, z: 6 };
const POS_NEW_NAME_SPOT = { x: 0, z: -2 };
const POS_SARAH_TENT = { x: -8, z: 4 };
const POS_TENT_DOOR = { x: 1.5, z: -1.5 };

/** 장(0부터) → 무대. story.ts getChapterContext 와 같은 표 (장마다 그 장의 행동만 건다) */
export const BOOK3_CHAPTER_STAGES: readonly string[] = [
  'mamre',     // 0 별과 언약 (창 15)
  'beersheba', // 1 하갈과 이스마엘 (창 16)
  'mamre',     // 2 이스마엘, 들의 사람 (창 16:12, 21:20)
  'mamre',     // 3 할례와 새 이름 (창 17:1-14)
  'mamre',     // 4 아브라함의 웃음 (창 17:15-22)
  'mamre',     // 5 회복과 기다림 (창 18:1 도입)
];

/** 장마다 거는 행동 id (같은 권 안에서 겹치지 않는다 — 끝낸 루프 서명이 다른 장을 지우지 않게). 테스트·점검용 */
export const BOOK3_CHAPTER_ACTIONS: ReadonlyArray<readonly string[]> = [
  ['stars_vista', 'altar_covenant'],
  ['hagar_lahairoi_well'],
  ['archery_target'],
  ['new_name_ceremony'],
  ['sarah_tent'],
  ['mamre_tent_door_wait'],
];

/** 대사(토스트)를 읽을 틈을 주고 장을 넘긴다 (장이 바뀌면 after 는 무효화된다) */
const FINISH_DELAY_MS = 2600;

/** 장 번호가 없으면(옛 호출) 그 무대를 쓰는 첫 장으로 본다 */
function resolveChapter(chapterIndex: number | undefined, stageId: string): number {
  if (chapterIndex !== undefined) return chapterIndex;
  return BOOK3_CHAPTER_STAGES.indexOf(stageId || 'mamre');
}

/** 지금 무대 id (넘겨받은 것 우선, 없으면 무대 관리자에서) */
function stageOf(ctx: Book3ActionContext): string {
  if (typeof ctx.stageId === 'string') return ctx.stageId;
  const id = ctx.sceneCtx.stageManager?.stage?.id;
  return typeof id === 'string' ? id : '';
}

function setupBook3ActionsCore(ctx: Book3ActionContext, stageId: string): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, onBook3Complete, setPick } = ctx;
  interactions.clear();
  const chapter = resolveChapter(ctx.chapterIndex, stageId);
  // 장의 무대가 아니면 아무것도 걸지 않는다 (무대를 모를 때는 장 번호만 따른다)
  if (chapter < 0 || chapter >= BOOK3_CHAPTER_STAGES.length) return;
  if (stageId && BOOK3_CHAPTER_STAGES[chapter] !== stageId) return;

  /** 한 번만 장을 끝낸다 */
  let finished = false;
  const finishAfterToast = (): void => {
    if (finished) return;
    finished = true;
    after(() => onBook3Complete(), FINISH_DELAY_MS);
  };
  const finishAfterScene = (steps: Parameters<typeof cutscene.play>[0]): void => {
    if (finished) return;
    finished = true;
    cutscene.play(steps, () => onBook3Complete());
  };
  const setGoal = (goal: string, hint: string | null, done: number, total: number): void => {
    hud.goalCategory = '제3권 · 별과 언약';
    hud.goal = goal;
    hud.goalProgress = { current: done, total, label: `${done}/${total}` };
    hud.hint = hint;
  };

  // ── 1장 · 별과 언약: 뭇별을 세고 쪼갠 제물 사이로 지나는 횃불을 본다 (창 15) ──
  if (chapter === 0) {
    let starsCounted = false;
    const updateGoal = () => {
      if (!starsCounted) setGoal('밤하늘의 뭇별을 바라보며 자손의 언약 묵상하기 (0/1)', '동북쪽 언덕에서 밤하늘의 뭇별을 올려다보자', 0, 2);
      else setGoal('쪼갠 제물과 활활 타는 횃불 언약 조사하기 (0/1)', '동쪽 제단으로 다가가 횃불 언약을 확인하자', finished ? 2 : 1, 2);
    };
    updateGoal();

    interactions.add({
      id: 'stars_vista',
      pos: () => POS_STARS_VISTA,
      height: 1.4,
      r: 2.5,
      label: () => (starsCounted ? null : '하늘의 뭇별을 우러러 세어보기'),
      goal: () => !starsCounted,
      act: () => {
        if (starsCounted) return;
        starsCounted = true;
        audio.playSfx('ui_confirm');
        particles.emit('glory_sparkles', 7, 2.0, -5, 30);
        hud.toast('stars-promise', null, '“하늘을 우러러 뭇별을 셀 수 있나 보라. 네 자손이 이와 같으리라!”');
        updateGoal();
      },
    });

    interactions.add({
      id: 'altar_covenant',
      pos: () => POS_COVENANT_ALTAR,
      height: 1.2,
      r: 2.5,
      label: () => (finished ? null : '쪼갠 제물과 타는 횃불 조사하기'),
      goal: () => starsCounted && !finished,
      act: () => {
        if (finished) return;
        if (!starsCounted) {
          hud.toast('stars-first', null, '먼저 밤하늘의 뭇별을 우러러 하나님의 언약을 마음에 품으십시오.');
          return;
        }
        audio.playSfx('fire_burst');
        hud.unlockCodex('covenant_flaming_torch');
        hud.toast('covenant-torch', null, '연기 나는 화로와 활활 타는 횃불이 제물 사이로 지나갔습니다!');
        particles.emit('fire_ember', 6, 1.5, 2, 30);
        finishAfterToast();
        updateGoal();
      },
    });
    return;
  }

  // ── 2장 · 하갈과 이스마엘: 광야의 샘 브엘라해로이 (창 16) ──
  if (chapter === 1) {
    setGoal('광야의 샘물에서 하갈을 만나시는 하나님을 바라보자', null, 0, 1);
    interactions.add({
      id: 'hagar_lahairoi_well',
      pos: () => POS_LAHAIROI_WELL,
      height: 1.2,
      r: 2.8,
      label: () => (finished ? null : '브엘라해로이 샘물 살펴보기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        audio.playSfx('water_draw');
        particles.emit('glory_sparkles', 0, 1.2, 0, 20);
        finishAfterScene(createHagarLahairoiSteps(sceneCtx));
      },
    });
    return;
  }

  // ── 3장 · 이스마엘, 들의 사람: 활쏘기 과녁 앞의 선택 (기록: archery_target → 5장 장막, 4~6권이 읽는다) ──
  if (chapter === 2) {
    setGoal('소년 이스마엘과 활쏘기 과녁 살펴보기 (0/1)', '남동쪽 짚단 과녁 앞으로 다가가자', 0, 1);
    interactions.add({
      id: 'archery_target',
      pos: () => POS_ARCHERY_TARGET,
      height: 1.4,
      r: 2.2,
      label: () => (finished ? null : '이스마엘의 활 과녁 조사하기'),
      goal: () => !finished,
      act: () => {
        if (finished) return; // 한 번만 고른다
        hud.showChoice('활을 겨누는 이스마엘에게 아브라함은 무엇을 건넬까?', [
          { text: '곁에서 활 쏘는 법을 직접 가르쳐 준다' },
          { text: '먼저 멀리서 지켜보고 칭찬해 준다' },
        ], (idx: number) => {
          if (finished) return;
          if (setPick) setPick('archery_target', idx === 0 ? '활을 가르침' : '지켜봐 줌');
          audio.playSfx('arrow_release');
          particles.emit('impact_dust', 9, 1.2, 6, 15);
          hud.unlockCodex('ishmael_archer');
          finishAfterScene(createIshmaelArcherSteps(sceneCtx));
        });
      },
    });
    return;
  }

  // ── 4장 · 할례와 새 이름: 상수리나무 아래 새 이름 언약 (창 17:1-14) ──
  if (chapter === 3) {
    setGoal('상수리나무 아래서 아브라함의 새 이름 언약 받기 (0/1)', '중앙 상수리나무 앞마당으로 다가가자', 0, 1);
    interactions.add({
      id: 'new_name_ceremony',
      pos: () => POS_NEW_NAME_SPOT,
      height: 1.2,
      r: 2.5,
      label: () => (finished ? null : '상수리나무 아래서 새 이름 언약 받기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        audio.playSfx('fx_name_proclamation');
        particles.emit('glory_sparkles', 0, 1.5, -2, 30);
        hud.unlockCodex('abraham_new_name');
        hud.toast('new-name', null, '“이제 네 이름은 아브라함이라! 너를 여러 민족의 아버지가 되게 하리라.”');
        finishAfterToast();
      },
    });
    return;
  }

  // ── 5장 · 아브라함의 웃음: 장막에서 언약의 말씀 나누기 (창 17:15-22, 기록: sarah_tent / 읽기: archery_target) ──
  if (chapter === 4) {
    setGoal('장막 안 사라와 대화하고 이삭의 약속 나누기 (0/1)', '서남쪽 사라의 장막 문 앞으로 다가가자', 0, 1);
    interactions.add({
      id: 'sarah_tent',
      pos: () => POS_SARAH_TENT,
      height: 1.5,
      r: 3.0,
      label: () => (finished ? null : '장막에서 언약의 말씀 나누기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        audio.playVoiceBlip('sarah');
        // 이스마엘에게 활을 가르쳐 준 아브라함에게만 열리는 셋째 선택 (선택 → 선택지 자체가 바뀐다)
        const taughtIshmael = ctx.getPick ? ctx.getPick('archery_target') === '활을 가르침' : false;
        const options = [
          { text: '하나님께서 내 이름을 "아브라함", 당신을 "사라"라 부르셨소 (할례 언약).' },
          { text: '내년 이맘때에 우리에게 아들이 있으리라 약속하셨소 (이삭의 웃음).' },
        ];
        if (taughtIshmael) options.push({ text: '이스마엘도 하나님 앞에 살게 해 달라고 아뢰었소 (이스마엘을 위한 간구).' });
        hud.choice = {
          prompt: '하나님의 언약과 새 이름 (창세기 17장)',
          options,
          selectedIndex: 0,
          onSelect: (idx: number) => {
            hud.choice = null;
            if (finished) return;
            if (setPick) setPick('sarah_tent', idx === 0 ? '할례 언약' : idx === 2 ? '이스마엘을 위한 간구' : '이삭의 웃음');
            if (idx === 2) {
              finishAfterScene(createIshmaelPleaSteps());
            } else if (idx === 0) {
              finishAfterScene(createCircumcisionNewNameSteps(sceneCtx));
            } else {
              hud.unlockCodex('abraham_laughter');
              finishAfterScene(createAbrahamsLaughterSteps(sceneCtx));
            }
          },
        };
      },
    });
    return;
  }

  // ── 6장 · 회복과 기다림: 뜨거운 정오, 장막 문에 앉아 나그네를 기다린다 (창 18:1 도입) ──
  setGoal('뜨거운 정오, 상수리나무 그늘 아래서 기다리자', null, 0, 1);
  interactions.add({
    id: 'mamre_tent_door_wait',
    pos: () => POS_TENT_DOOR,
    height: 1.3,
    r: 2.8,
    label: () => (finished ? null : '장막 문 앞에서 나그네 기다리기'),
    goal: () => !finished,
    act: () => {
      if (finished) return;
      audio.playVoiceBlip('abraham');
      hud.toast('tent-door-wait', null, '…평생 낯선 이를 대접하며 살았는데, 오늘은 그 문 앞이 이토록 비어 있구나.');
      hud.toast('book3-complete', null, '제3권 <별과 언약> 완료! 제4권 <소돔의 불>로 나아갈 수 있습니다.');
      finishAfterToast();
    },
  });
}

/**
 * 3권 장면별 액션을 건다. 장(chapterIndex)마다 그 장의 행동만 건다 — 1장이 같은 마므레 무대를 쓰는 뒷장의 사건을 미리 끝내지 않게.
 * 직접 쓴 장면이 없는 장(src/data/staging.json)은 들어올 때 연출 장면을 먼저 재생한다.
 * (장 번호는 wireChapterActions 가 chapterIndex 로 명시해서 넘긴다. 없으면 그 무대를 쓰는 첫 장)
 */
export function setupBook3Actions(ctx: Book3ActionContext): void {
  const chapter = ctx.chapterIndex;
  const stageId = stageOf(ctx);
  setupBook3ActionsCore(ctx, stageId);
  playChapterStaging(ctx.sceneCtx, ctx.cutscene, 3, chapter, stageId, ctx.getPick);
}
