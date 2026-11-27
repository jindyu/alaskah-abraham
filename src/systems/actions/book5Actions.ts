import type { GetPick, SetPick, GetTrait } from './pickTypes';
import { traitFromGetPick } from '../../game/storyFlags';
import { createMoriahAftermathSteps } from './consequenceScenes';
import type { Interactions } from '../interaction';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { ParticleManager } from '../../renderer/particles';
import type { Cutscene, Step } from '../cutscene/cutscene';
import type { SceneContext } from '../scenes/book1/book1Scenes';
import { playChapterStaging } from '../scenes/staging/chapterStaging';
import { getChapterContext } from '../story';
import {
  createBeershebaCovenantSteps,
  createTamariskSteps,
  createMountMoriahAkedahSteps,
  createJehovahJirehSteps,
} from '../scenes/book5/book5Scenes';

export interface Book5ActionContext {
  /** 지금 들어온 장 번호 (장마다 자기 행동만 등록한다 — 목표 문구로 추측하지 않는다) */
  chapterIndex?: number;
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  stageId: string;
  onBook5Complete: () => void;
  /** (쓰지 않음) 예전에는 1장이 모리아로 무대를 옮겨 뒷장까지 끝냈다. 이제 각 장은 onBook5Complete 로만 끝난다 */
  onSwitchStage?: (stageId: string) => void;
  /** 앞서 한 선택(갈래) 읽기/기록 (저장됨) */
  getPick?: GetPick;
  setPick?: SetPick;
  /** 지금까지의 지배 성향 (없으면 getPick 으로 다시 계산) — 모리아 뒤 장면이 달라진다 */
  getTrait?: GetTrait;
}

// Module-level position buffers (zero per-frame allocations)
const POS_FEAST_TABLE = { x: 6, z: -5 };
const POS_HAGAR_WATER = { x: -4, z: 3 };
const POS_ISHMAEL_BOW = { x: -6, z: 1 };
const POS_WILDERNESS_SPRING = { x: -3, z: 4 };
const POS_ISHMAEL_TENT = { x: -4.5, z: 1.5 };
const POS_EWE_LAMBS = { x: 4.5, z: 4.5 };
const POS_WELL_BEERSHEBA = { x: 0, z: 0 };
const POS_TAMARISK = { x: -6, z: -4 };
const POS_NAHOR_NEWS = { x: 4.5, z: -2.5 };

const POS_DONKEY_BASECAMP = { x: -3, z: 8 };
const POS_WOOD_PILE = { x: 0, z: 8 };
const POS_TRAIL_CLIMB = { x: 0, z: 1 };
const POS_AKEDAH_ALTAR = { x: 0, z: -7 };
const POS_RAM_THICKET = { x: 3.2, z: -7.5 };

const POS_SATAN_ELDER = { x: -4, z: -3 };
const POS_SATAN_RIVER = { x: 4, z: -4 };
const POS_SATAN_ISAAC = { x: -1, z: 5 };
const POS_SATAN_ROAD = { x: 2, z: -8 };

/** 3권 활쏘기 터에서 한 선택(archery_target)에 따라 하갈을 전송하는 대사가 달라진다 (''=선택 없음). 각 문장이 번역 키다 */
const HAGAR_TAIL = '가죽부대에 물을 채우고 떡을 취하여 하갈의 어깨에 메워주며 전송했습니다.';
const HAGAR_SENDOFF: Record<string, string> = {
  '': HAGAR_TAIL,
  '활을 가르침': `활쏘기를 가르쳐 주던 날의 이스마엘을 떠올리며, ${HAGAR_TAIL}`,
  '지켜봐 줌': `멀리서 지켜보며 칭찬해 주던 날의 이스마엘을 떠올리며, ${HAGAR_TAIL}`,
};

/**
 * 장마다 등록하는 행동 id (같은 권 안에서 장끼리 겹치지 않는다). ishmael_bow_gift 는 3권에서 활을 가르쳤을 때만 생긴다.
 * 연대순: 이삭 출생·하갈 전송 → 광야의 샘 → 이스마엘의 장막 → 브엘세바 언약 → 사탄의 참소(satan_elder 기록)
 * → 모리아로 가는 길(satan_elder 읽음) → 아케다·여호와 이레 → 돌아오는 길. 테스트가 이 표와 실제 등록을 대조한다.
 */
export const BOOK5_CHAPTER_IDS: ReadonlyArray<ReadonlyArray<string>> = [
  ['feast_table', 'hagar_waterskin', 'ishmael_bow_gift'],
  ['wilderness_spring_find'],
  ['ishmael_tent_peg'],
  ['ewe_lambs', 'beersheba_well', 'tamarisk_tree'],
  ['satan_elder', 'satan_river', 'satan_isaac', 'satan_road_end'],
  ['donkey_basecamp', 'wood_pile', 'trail_climb'],
  ['akedah_altar', 'ram_in_thicket'],
  ['nahor_news_messenger'],
];

/** 장 번호 없이 불린 경우(옛 호출·도구) 무대로 고르는 기본 장 */
const DEFAULT_CHAPTER_BY_STAGE: Readonly<Record<string, number>> = { beersheba: 0, shechem_bethel: 4, moriah: 6 };

/** 이 호출이 세울 장 번호 (무대가 그 장의 무대와 다르면 null → 아무것도 등록하지 않는다) */
export function book5ChapterFor(chapterIndex: number | undefined, stageId: string): number | null {
  const ch = chapterIndex ?? DEFAULT_CHAPTER_BY_STAGE[stageId];
  if (ch === undefined || ch < 0 || ch >= BOOK5_CHAPTER_IDS.length) return null;
  return getChapterContext(5, ch).stageId === stageId ? ch : null;
}

/** 자막 몇 줄을 보인 뒤 장을 마친다 (마지막 행동의 대사가 다음 장 로드에 지워지지 않게) */
function captionsThen(cutscene: Cutscene, lines: ReadonlyArray<string>, done: () => void): void {
  const steps: Step[] = [];
  for (let i = 0; i < lines.length; i++) steps.push({ caption: lines[i], hold: 5.4 });
  cutscene.play(steps, done);
}

/** 한 번의 직접 행동으로 끝나는 장: 장 목표 + 체크 한 줄, 행동하면 자막을 보이고 장을 마친다 */
function addSingleBeat(ctx: Book5ActionContext, ch: number, id: string, pos: { x: number; z: number }, label: string, sfx: string, lines: ReadonlyArray<string>): void {
  const { interactions, hud, audio, particles, cutscene, onBook5Complete } = ctx;
  let done = false;
  hud.goalCategory = '제5권 · 모리아';
  hud.goal = `${getChapterContext(5, ch).defaultGoal}\n☐ ${label}`;
  hud.goalProgress = { current: 0, total: 1, label: '0/1' };
  hud.hint = null;
  interactions.add({
    id,
    pos: () => pos,
    height: 1.3,
    r: 2.8,
    label: () => (done ? null : label),
    goal: () => !done,
    act: () => {
      if (done) return;
      done = true;
      audio.playSfx(sfx);
      particles.emit('glory_sparkles', pos.x, 1.2, pos.z, 20);
      hud.goal = `${getChapterContext(5, ch).defaultGoal}\n☑ ${label}`;
      hud.goalProgress = { current: 1, total: 1, label: '1/1' };
      captionsThen(cutscene, lines, () => onBook5Complete());
    },
  });
}

// ── 1장: 이삭의 출생 (창 21:1-14) — 잔치와 하갈·이스마엘 전송 ──
function setupIsaacBirth(ctx: Book5ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, getPick, onBook5Complete } = ctx;
  let feastCelebrated = false;
  let waterGiven = false;
  let bowGiven = false;
  const taught = !!getPick && getPick('archery_target') === '활을 가르침';

  const updateGoal = (): void => {
    hud.goalCategory = '제5권 · 브엘세바';
    const total = taught ? 3 : 2;
    if (!feastCelebrated) {
      hud.goal = '이삭 출생과 젖 뗀 날 큰 잔치 기념하기 (0/1)';
      hud.goalProgress = { current: 0, total, label: `0/${total}` };
      hud.hint = '북동쪽 연회 탁자로 다가가 잔치를 열자';
    } else if (!waterGiven) {
      hud.goal = '하갈과 이스마엘에게 물가죽부대와 떡 챙겨주기 (0/1)';
      hud.goalProgress = { current: 1, total, label: `1/${total}` };
      hud.hint = '장막 앞마당에서 하갈을 전송하자';
    } else {
      hud.goal = '이스마엘에게 가르쳐 준 활 건네기';
      hud.goalProgress = { current: bowGiven ? 3 : 2, total, label: `${bowGiven ? 3 : 2}/${total}` };
      hud.hint = null;
    }
  };
  updateGoal();

  // 잔치 장면은 장에 들어올 때(chapterRouter) 한 번 재생된다 — 탁자에서는 사라의 웃음만 다시 들려준다
  interactions.add({
    id: 'feast_table',
    pos: () => POS_FEAST_TABLE,
    height: 1.2,
    r: 2.8,
    label: () => (feastCelebrated ? null : '이삭 출생과 젖 뗀 날 큰 잔치 기념하기'),
    goal: () => !feastCelebrated,
    act: () => {
      if (feastCelebrated) return;
      feastCelebrated = true;
      audio.playSfx('birth_celebration');
      particles.emit('glory_sparkles', 6, 1.2, -5, 25);
      hud.unlockCodex('isaac_birth');
      hud.toast('feast-laugh', null, '사라: "하나님이 나로 크게 웃게 하시니, 듣는 자가 다 나와 함께 웃으리로다!"', 0, 6);
      updateGoal();
    },
  });

  interactions.add({
    id: 'hagar_waterskin',
    pos: () => POS_HAGAR_WATER,
    height: 1.2,
    r: 2.4,
    label: () => (waterGiven ? null : '하갈에게 물가죽부대와 떡 챙겨주기'),
    goal: () => feastCelebrated && !waterGiven,
    act: () => {
      if (!feastCelebrated) {
        hud.toast('feast-first', null, '먼저 이삭의 큰 잔치를 기념하십시오.');
        return;
      }
      if (waterGiven) return;
      waterGiven = true;
      audio.playSfx('waterskin_fill');
      particles.emit('glory_sparkles', -4, 1.2, 3, 20);
      hud.unlockCodex('hagar_lahairoi');
      updateGoal();
      const archery = getPick ? getPick('archery_target') : undefined;
      const line = HAGAR_SENDOFF[archery ?? ''] ?? HAGAR_SENDOFF[''];
      // 활을 가르친 아브라함은 활 한 자루를 더 건넨 뒤에 장이 끝난다
      cutscene.play([{ caption: line, hold: 5.6 }], taught ? undefined : () => onBook5Complete());
    },
  });

  // 선택 보상: 이스마엘에게 활을 가르쳐 준 아브라함만 하갈을 보낸 뒤 활 한 자루를 따로 건넬 수 있다 (선택 → 새 상호작용)
  if (taught) {
    interactions.add({
      id: 'ishmael_bow_gift',
      pos: () => POS_ISHMAEL_BOW,
      height: 1.1,
      r: 2.4,
      label: () => (waterGiven && !bowGiven ? '이스마엘에게 가르쳐 준 활 건네기' : null),
      goal: () => waterGiven && !bowGiven,
      act: () => {
        if (!waterGiven || bowGiven) return;
        bowGiven = true;
        audio.playSfx('ui_confirm');
        particles.emit('glory_sparkles', -6, 1.1, 1, 20);
        updateGoal();
        captionsThen(cutscene, ['아브라함은 활쏘기를 가르쳐 주던 날의 활을 이스마엘의 손에 쥐여 주었다. 성경: “하나님이 그 아이와 함께 계시매 그가 자라 광야에서 거주하며 활을 쏘는 자가 되었더라.”'], () => onBook5Complete());
      },
    });
  }
}

// ── 2장: 광야의 이스마엘 (창 21:15-21) ──
function setupWildernessSpring(ctx: Book5ActionContext): void {
  addSingleBeat(ctx, 1, 'wilderness_spring_find', POS_WILDERNESS_SPRING, '광야의 샘물 살펴보기', 'waterskin_fill', [
    '하나님이 그 아이의 소리를 들으시고, 하갈의 눈을 밝히사 샘물을 보게 하시니, 가서 가죽부대에 물을 채워 아이에게 마시게 하였다.',
  ]);
}

// ── 3장: 이스마엘의 두 아내 (전해 오는 이야기 · 피르케 드 랍비 엘리에젤 30) ──
function setupIshmaelTent(ctx: Book5ActionContext): void {
  addSingleBeat(ctx, 2, 'ishmael_tent_peg', POS_ISHMAEL_TENT, '이스마엘의 장막 문 앞 살피기', 'ui_confirm', [
    '전해오는 이야기에 따르면, 첫 아내는 그를 매몰차게 문전박대하였다. 노인은 “장막 문의 말뚝을 바꾸라고 전하시오” 하고 떠났다.',
  ]);
}

// ── 4장: 브엘세바의 우물 (창 21:22-34) — 암양 일곱 → 맹세 → 에셀나무 ──
function setupBeershebaWell(ctx: Book5ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, onBook5Complete } = ctx;
  let lambsSet = false;
  let covenantDone = false;
  let treePlanted = false;

  const updateGoal = (): void => {
    hud.goalCategory = '제5권 · 브엘세바 언약';
    if (!lambsSet) {
      hud.goal = '암양 새끼 일곱 마리를 따로 세우기';
      hud.goalProgress = { current: 0, total: 3, label: '0/3' };
      hud.hint = '동남쪽 울타리 주변의 암양들을 살펴보자';
    } else if (!covenantDone) {
      hud.goal = '브엘세바 우물에서 아비멜렉과 화친 언약 세우기 (0/1)';
      hud.goalProgress = { current: 1, total: 3, label: '1/3' };
      hud.hint = '중앙 맹세의 우물 앞으로 다가가자';
    } else {
      hud.goal = '브엘세바에 에셀나무 심고 여호와의 이름 부르기 (0/1)';
      hud.goalProgress = { current: treePlanted ? 3 : 2, total: 3, label: treePlanted ? '3/3' : '2/3' };
      hud.hint = treePlanted ? null : '서북쪽 빈터에 에셀나무를 심자';
    }
  };
  updateGoal();

  // 일곱 마리를 한 번에 구별한다 (일곱 번 오가는 반복 대신 한 번의 행동)
  interactions.add({
    id: 'ewe_lambs',
    pos: () => POS_EWE_LAMBS,
    height: 1.0,
    r: 2.6,
    label: () => (lambsSet ? null : '암양 새끼 일곱 마리를 따로 세우기'),
    goal: () => !lambsSet,
    act: () => {
      if (lambsSet) return;
      lambsSet = true;
      audio.playSfx('sheep_bleat');
      particles.emit('glory_sparkles', POS_EWE_LAMBS.x, 1.0, POS_EWE_LAMBS.z, 20);
      hud.toast('lamb-gather', null, '언약의 암양 새끼를 정성껏 구별했습니다 (7/7)');
      updateGoal();
    },
  });

  interactions.add({
    id: 'beersheba_well',
    pos: () => POS_WELL_BEERSHEBA,
    height: 1.2,
    r: 2.6,
    label: () => (covenantDone ? null : '암양 일곱으로 아비멜렉과 화친 언약 맺기'),
    goal: () => lambsSet && !covenantDone,
    act: () => {
      if (!lambsSet) {
        hud.toast('need-lambs', null, '아비멜렉과의 언약을 위해 암양 7마리를 먼저 구별해야 합니다 (0/7)');
        return;
      }
      if (covenantDone) return;
      covenantDone = true;
      audio.playSfx('ui_confirm');
      hud.unlockCodex('beersheba_covenant');
      cutscene.play(createBeershebaCovenantSteps(sceneCtx), () => {
        hud.toast('covenant-ewe-lambs', null, '일곱 암양을 증표로 브엘세바의 맹세를 확정하였습니다.');
        updateGoal();
      });
    },
  });

  interactions.add({
    id: 'tamarisk_tree',
    pos: () => POS_TAMARISK,
    height: 1.5,
    r: 2.8,
    label: () => (treePlanted ? null : '브엘세바에 에셀나무 심기'),
    goal: () => covenantDone && !treePlanted,
    act: () => {
      if (!covenantDone) {
        hud.toast('covenant-first', null, '먼저 우물가에서 아비멜렉과 화친 언약을 맺으십시오.');
        return;
      }
      if (treePlanted) return;
      treePlanted = true;
      audio.playSfx('fx_covenant_chime');
      particles.emit('glory_sparkles', -6, 2.0, -4, 30);
      updateGoal();
      cutscene.play(createTamariskSteps(sceneCtx), () => onBook5Complete());
    },
  });
}

// ── 5장: 사탄의 참소 (창 22:1-3 도입 · 노인·강물은 전해 오는 이야기) — satan_elder 를 여기서 기록한다 ──
function setupSatansAccusation(ctx: Book5ActionContext): void {
  const { interactions, hud, audio, particles, setPick, onBook5Complete } = ctx;
  let heardElder = false;
  let crossedRiver = false;
  let comfortedIsaac = false;
  const goal = (): void => {
    const n = (heardElder ? 1 : 0) + (crossedRiver ? 1 : 0) + (comfortedIsaac ? 1 : 0);
    hud.goal = `모리아 사흘 길에서 사탄의 시험을 물리치자\n${heardElder ? '☑' : '☐'} 길가의 노인의 속삭임에 답하기\n${crossedRiver ? '☑' : '☐'} 길을 막은 강물 건너기\n${comfortedIsaac ? '☑' : '☐'} 불안해하는 이삭 달래기`;
    hud.goalProgress = { current: n, total: 3, label: `${n}/3` };
  };
  goal();

  interactions.add({
    id: 'satan_elder',
    pos: () => POS_SATAN_ELDER,
    height: 1.3,
    r: 2.6,
    label: () => (heardElder ? null : '길가의 노인에게 귀 기울이기'),
    goal: () => !heardElder,
    act: () => {
      if (heardElder) return;
      hud.toast('satan-elder', null, '노인: “늙어서 얻은 아들을 정말 바치려 하오? 하나님이 그리 말씀하셨다는 증거가 어디 있소?”');
      hud.showChoice('노인의 속삭임에 아브라함은 어떻게 답할까?', [
        { text: '“듣고 보니 그 말이 옳을지도 모르겠소.”' },
        { text: '“내게 말씀하신 분이 길을 보이시리라.”' },
        { text: '“이 아이는 하나님의 선물이니 하나님께 돌려 드리겠소.”' },
      ], (idx: number) => {
        if (idx !== 1 && idx !== 2) {
          hud.toast('satan-elder-wrong', null, '마음이 흔들렸다. 그러나 이것은 시험이다. 노인의 말을 다시 곱씹어 보자.');
          return;
        }
        heardElder = true;
        if (setPick) setPick('satan_elder', idx === 2 ? '돌려 드림' : '믿음으로 답함');
        audio.playVoiceBlip('abraham');
        hud.toast('satan-elder-ok', null, '노인은 어느새 길가에서 사라지고 없었다. 아브라함의 걸음은 흔들림이 없었다.');
        goal();
      });
    },
  });

  interactions.add({
    id: 'satan_river',
    pos: () => POS_SATAN_RIVER,
    height: 1.2,
    r: 2.8,
    label: () => (crossedRiver ? null : heardElder ? '불어난 강물을 믿음으로 건너기' : null),
    goal: () => heardElder && !crossedRiver,
    act: () => {
      if (crossedRiver) return;
      crossedRiver = true;
      audio.playSfx('stone_altar_stack');
      particles.emit('impact_dust', 4, 0.4, -4, 18);
      hud.toast('satan-river', null, '전해 오는 이야기에 따르면, 사탄이 강물을 불려 길을 막았으나 아브라함은 “물이 목까지 차오릅니다, 주여!” 하고 외쳤고 물이 물러갔다고 한다.');
      goal();
    },
  });

  interactions.add({
    id: 'satan_isaac',
    pos: () => POS_SATAN_ISAAC,
    height: 1.2,
    r: 2.6,
    label: () => (comfortedIsaac ? null : crossedRiver ? '이삭의 손을 잡아 주기' : null),
    goal: () => crossedRiver && !comfortedIsaac,
    act: () => {
      if (comfortedIsaac) return;
      comfortedIsaac = true;
      audio.playVoiceBlip('isaac');
      hud.toast('satan-isaac', null, '이삭: “아버지, 어머니가 걱정하실 것 같아요.” 아브라함: “아들아, 하나님이 우리와 함께 계신다.”');
      goal();
    },
  });

  let walked = false;
  interactions.add({
    id: 'satan_road_end',
    pos: () => POS_SATAN_ROAD,
    height: 1.4,
    r: 3.0,
    label: () => (!walked && heardElder && crossedRiver && comfortedIsaac ? '모리아 산 쪽으로 계속 걷기' : null),
    goal: () => comfortedIsaac && !walked,
    act: () => {
      if (walked) return;
      walked = true;
      audio.playVoiceBlip('abraham');
      onBook5Complete();
    },
  });
}

// ── 6장: 모리아로 가는 길 (창 22:3-8) — 길가의 노인에게 한 대답(satan_elder)을 산길에서 되새긴다 ──
function setupRoadToMoriah(ctx: Book5ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, getPick, onBook5Complete } = ctx;
  let campSettled = false;
  let woodCarried = false;
  let trailClimbed = false;

  const updateGoal = (): void => {
    hud.goalCategory = '제5권 · 모리아 산 번제';
    if (!campSettled) {
      hud.goal = '산기슭 베이스캠프에서 종들과 나귀에게 대기 명하기 (0/1)';
      hud.goalProgress = { current: 0, total: 3, label: '0/3' };
      hud.hint = '남쪽 산기슭의 나귀와 종들에게 다가가자';
    } else if (!woodCarried) {
      hud.goal = '번제 나무를 쪼개어 이삭의 어깨에 지우기 (0/1)';
      hud.goalProgress = { current: 1, total: 3, label: '1/3' };
      hud.hint = '장작더미 앞으로 다가가 나무를 지우자';
    } else {
      hud.goal = '이삭과 함께 바위 등산로 오르기 (하나님이 준비하시리라) (0/1)';
      hud.goalProgress = { current: trailClimbed ? 3 : 2, total: 3, label: trailClimbed ? '3/3' : '2/3' };
      hud.hint = trailClimbed ? null : '중앙 바위 등산로를 따라 정상으로 올라가자';
    }
  };
  updateGoal();

  interactions.add({
    id: 'donkey_basecamp',
    pos: () => POS_DONKEY_BASECAMP,
    height: 1.2,
    r: 2.8,
    label: () => (campSettled ? null : '종들과 나귀에게 기다리라 명하기'),
    goal: () => !campSettled,
    act: () => {
      if (campSettled) return;
      campSettled = true;
      audio.playVoiceBlip('abraham');
      hud.unlockCodex('moriah_journey');
      hud.toast('moriah-camp', null, '“너희는 나귀와 함께 기다리라. 내가 아이와 함께 예배하고 돌아오리라.”');
      updateGoal();
    },
  });

  interactions.add({
    id: 'wood_pile',
    pos: () => POS_WOOD_PILE,
    height: 1.1,
    r: 2.4,
    label: () => (woodCarried ? null : '번제 나무를 이삭에게 지우기'),
    goal: () => campSettled && !woodCarried,
    act: () => {
      if (!campSettled) {
        hud.toast('camp-first', null, '먼저 종들과 나귀에게 산기슭에서 기다리라 명하십시오.');
        return;
      }
      if (woodCarried) return;
      woodCarried = true;
      audio.playSfx('wood_stack_logs');
      particles.emit('impact_dust', 0, 1.0, 8, 20);
      hud.toast('wood-carry', null, '번제 나무를 쪼개어 아들 이삭의 어깨에 지웠습니다.');
      updateGoal();
    },
  });

  interactions.add({
    id: 'trail_climb',
    pos: () => POS_TRAIL_CLIMB,
    height: 1.3,
    r: 2.6,
    label: () => (trailClimbed ? null : '이삭과 함께 모리아 산비탈 오르기'),
    goal: () => woodCarried && !trailClimbed,
    act: () => {
      if (!woodCarried) {
        hud.toast('wood-first', null, '먼저 번제 나무 장작을 챙겨야 합니다.');
        return;
      }
      if (trailClimbed) return;
      trailClimbed = true;
      audio.playVoiceBlip('isaac');
      updateGoal();
      // 앞 장(사탄의 참소)에서 기록한 대답을 읽는다
      const climbPick = getPick ? getPick('satan_elder') : undefined;
      const line = climbPick === '돌려 드림' ? "길가의 노인에게 “하나님께 돌려 드리겠소” 하고 답했던 아브라함은 아들의 손을 더 꼭 잡았다. 이삭: “불과 나무는 있거니와 번제할 어린 양은 어디 있나이까?” 아브라함: “하나님이 친히 준비하시리라.”" : climbPick === '믿음으로 답함' ? "길가에서 “길을 보이시리라” 하고 답했던 말을 되새기며, 이삭: “불과 나무는 있거니와 번제할 어린 양은 어디 있나이까?” 아브라함: “하나님이 친히 준비하시리라.”" : "이삭: “불과 나무는 있거니와 번제할 어린 양은 어디 있나이까?” 아브라함: “하나님이 친히 준비하시리라.”";
      captionsThen(cutscene, [line], () => onBook5Complete());
    },
  });
}

// ── 7장: 모리아산 (창 22:9-18) — 결박(아케다) → 수풀의 숫양(여호와 이레) ──
function setupAkedah(ctx: Book5ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, getPick, onBook5Complete } = ctx;
  let boundIsaac = false;
  let ramOffered = false;

  const updateGoal = (): void => {
    hud.goalCategory = '제5권 · 모리아 산 번제';
    if (!boundIsaac) {
      hud.goal = '번제단에 나무를 벌이고 이삭 결박하기 (아케다) (0/1)';
      hud.goalProgress = { current: 0, total: 2, label: '0/2' };
      hud.hint = '정상 돌 번제단 앞으로 다가가 순종의 결단을 내리자';
    } else {
      hud.goal = '수풀의 숫양을 대신 번제로 드리기 (여호와 이레)';
      hud.goalProgress = { current: ramOffered ? 2 : 1, total: 2, label: ramOffered ? '2/2' : '1/2' };
      hud.hint = ramOffered ? null : '제단 뒤편 가시덤불의 숫양에게 다가가자';
    }
  };
  updateGoal();

  interactions.add({
    id: 'akedah_altar',
    pos: () => POS_AKEDAH_ALTAR,
    height: 1.5,
    r: 2.8,
    label: () => (boundIsaac ? null : '나무를 벌이고 이삭을 번제단에 결박하기'),
    goal: () => !boundIsaac,
    act: () => {
      if (boundIsaac) return;
      hud.choice = {
        prompt: '모리아 산 번제단 (이삭의 결박 - 아케다)',
        options: [
          { text: '말씀대로 이삭을 결박하여 제단 나무 위에 얹는다.' },
          { text: '하나님께서 죽은 자 가운데서도 능히 살리실 것을 믿는다.' },
        ],
        selectedIndex: 0,
        onSelect: () => {
          hud.choice = null;
          if (boundIsaac) return;
          boundIsaac = true;
          particles.emit('glory_sparkles', 0, 1.6, -7, 40);
          hud.unlockCodex('akedah_sacrifice');
          // 칼 소리·음악 멈춤·천사의 부르심·풀림 효과음은 장면 안에서 순서대로 낸다 (createMountMoriahAkedahSteps)
          cutscene.play(createMountMoriahAkedahSteps(sceneCtx), () => updateGoal());
          updateGoal();
        },
      };
    },
  });

  interactions.add({
    id: 'ram_in_thicket',
    pos: () => POS_RAM_THICKET,
    height: 1.4,
    r: 2.8,
    label: () => (ramOffered ? null : boundIsaac ? '수풀의 숫양을 대신 번제로 드리기 (여호와 이레)' : '순종의 결단을 마친 후 숫양 확인하기'),
    goal: () => boundIsaac && !ramOffered,
    act: () => {
      if (!boundIsaac) {
        hud.toast('altar-first', null, '먼저 제단에서 온전한 순종의 결박을 마쳐야 합니다.');
        return;
      }
      if (ramOffered) return;
      ramOffered = true;
      audio.playSfx('ram_bush');
      particles.emit('glory_sparkles', 3.2, 1.4, -7.5, 45);
      updateGoal();
      // 여호와 이레 뒤, 지금까지의 성향에 따라 산을 내려오는 장면이 갈린다 (성향이 없으면 기존 그대로)
      const trait = ctx.getTrait ? ctx.getTrait() : traitFromGetPick(getPick);
      cutscene.play(createJehovahJirehSteps(sceneCtx), () => {
        const steps = createMoriahAftermathSteps(trait);
        if (steps.length > 0) cutscene.play(steps, () => onBook5Complete());
        else onBook5Complete();
      });
    },
  });
}

// ── 8장: 돌아오는 길 (창 22:19-24) ──
function setupRoadBack(ctx: Book5ActionContext): void {
  addSingleBeat(ctx, 7, 'nahor_news_messenger', POS_NAHOR_NEWS, '고향 나홀 가문의 소식 듣기', 'ui_confirm', [
    '형제 나홀의 아내 밀가가 여덟 아들을 낳았고, 그중 막내 브두엘에게서 딸이 태어났다 합니다.',
  ]);
}

const CHAPTER_SETUP: ReadonlyArray<(ctx: Book5ActionContext) => void> = [
  setupIsaacBirth,
  setupWildernessSpring,
  setupIshmaelTent,
  setupBeershebaWell,
  setupSatansAccusation,
  setupRoadToMoriah,
  setupAkedah,
  setupRoadBack,
];

function setupBook5ActionsCore(ctx: Book5ActionContext): void {
  ctx.interactions.clear();
  const ch = book5ChapterFor(ctx.chapterIndex, ctx.stageId);
  if (ch === null) return;
  CHAPTER_SETUP[ch](ctx);
}

/**
 * 5권 장별 액션을 건다 — 지금 장(chapterIndex)의 행동만 등록하고, 각 장은 onBook5Complete 로만 끝난다
 * (무대를 옮겨 뒷장의 일을 미리 끝내지 않는다). 직접 쓴 장면이 없는 장(src/data/staging.json)은 들어올 때 연출 장면을 먼저 재생한다.
 */
export function setupBook5Actions(ctx: Book5ActionContext): void {
  const chapter = ctx.chapterIndex;
  const stageId = ctx.stageId;
  setupBook5ActionsCore(ctx);
  playChapterStaging(ctx.sceneCtx, ctx.cutscene, 5, chapter, stageId, ctx.getPick);
}
