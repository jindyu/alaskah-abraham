import type { Interactions } from '../interaction';
import type { GetPick, SetPick } from './pickTypes';
import { Player } from '../../entities/player';
import { after } from '../../game/timers';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { ParticleManager } from '../../renderer/particles';
import type { Cutscene } from '../cutscene/cutscene';
import { createNightCallingSteps, type SceneContext } from '../scenes/book1/book1Scenes';
import type { UrStage } from '../../world/stages/ur';
import { setupBook1Beats, book1BeatIds } from './book1Beats';

export interface Book1ActionContext {
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  /** 우르 공방 무대의 세부(우상·배우). 공방 세 장(3·4·5)에서 쓴다. 다른 무대면 없다 */
  urStage?: UrStage;
  /** 지금 무대 id (없으면 우르 공방으로 본다) */
  stageId?: string;
  /** 현재 장 번호(0부터). 같은 무대를 쓰는 장을 가르는 데 쓴다 */
  chapterIndex?: number;
  /** 앞서 한 선택(갈래) 읽기/기록 (저장됨) */
  getPick?: GetPick;
  setPick?: SetPick;
  /** 이 장을 마쳤을 때 (장마다 한 번) */
  onBook1Complete: () => void;
}

/** 장(0부터) → 무대. story.ts getChapterContext 와 같은 표 (장마다 그 장의 행동만 건다) */
export const BOOK1_CHAPTER_STAGES: readonly string[] = [
  'ur_workshop', // 0 프롤로그 I · 노아의 저주 (창 9)
  'ur_workshop', // 1 프롤로그 II · 바벨탑 (창 10–11)
  'ur_workshop', // 2 제1장 · 니므롯, 스스로 신이 되다 (전승)
  'ur_workshop', // 3 제2장 · 우상 공방 (창세기 라바 38:13)
  'ur_workshop', // 4 제3장 · 하나님의 첫 부르심 (행 7:2-3)
  'ur_workshop', // 5 제4장 · 도끼 (전승)
  'ur_palace',   // 6 제5장 · 고발 — 니므롯의 궁정 (전승)
  'ur_furnace',  // 7 제6장 · 풀무불 (전승)
  'ur_workshop', // 8 제7장 · 밤중의 탈출 (창 11:31)
  'haran',       // 9 제8장 · 하란 (창 11:32–12:4)
  'ur_workshop', // 10 제9장 · 아브라함의 장막 (먼 훗날)
  'esau_camp',   // 11 제10장 · 들판 (전승)
  'esau_camp',   // 12 제11장 · 장막 — 붉은 팥죽 (창 25:29-34)
];

/** 공방 세 장의 행동 id */
const WORKSHOP_ACTIONS: Readonly<Record<number, readonly string[]>> = {
  3: ['npc_terah', 'npc_old_customer', 'npc_lot', 'npc_sarai', 'npc_merchant', 'animal_camel', 'animal_goat', 'inspect_small_idols'],
  4: ['rooftop_stars'],
  5: ['offering_bowl', 'axe_rack', 'smash_small_idols', 'big_idol_pedestal', 'terah_confront'],
};

/** 장마다 거는 행동 id (1권 안에서 겹치지 않는다 — 끝낸 루프 서명이 다른 장을 지우지 않게). 선택에 따라 생기는 단계 포함. 테스트·점검용 */
export const BOOK1_CHAPTER_ACTIONS: ReadonlyArray<readonly string[]> = BOOK1_CHAPTER_STAGES.map(
  (_s, ch) => WORKSHOP_ACTIONS[ch] ?? book1BeatIds(ch),
);

/** 대사(토스트)를 읽을 틈을 주고 장을 넘긴다 (장이 바뀌면 after 는 무효화된다) */
const FINISH_DELAY_MS = 2600;

/** 장면 컨텍스트의 player 는 Player 또는 Actor — 도구 동작은 Player 에만 있다 */
function asPlayer(p: unknown): Player | null {
  return p instanceof Player ? p : null;
}

/** 장 번호가 없으면(옛 호출) 그 무대를 쓰는 첫 장으로 본다 */
function resolveChapter(chapterIndex: number | undefined, stageId: string): number {
  if (chapterIndex !== undefined) return chapterIndex;
  return BOOK1_CHAPTER_STAGES.indexOf(stageId);
}

// 위치는 매 프레임 물어보므로(interaction.nearest) 고정 객체를 돌려준다 — 프레임마다 {x,z} 를 새로 만들지 않게
const WX = 0, WZ = -7;
const P_TERAH = { x: -2.5, z: 0.8 }, P_CUSTOMER = { x: -5.5, z: 1.2 }, P_LOT = { x: -8.5, z: 3.5 };
const P_SARAI = { x: 12.0, z: -1.5 }, P_MERCHANT = { x: 4.0, z: 7.8 }, P_CAMEL = { x: 5.5, z: 12.0 }, P_GOAT = { x: 9.8, z: -4.8 };
const P_BOWL = { x: WX + 3.8, z: WZ - 1.5 }, P_IDOLS = { x: WX - 3.5, z: WZ - 2.5 }, P_ROOF = { x: WX, z: WZ };
const P_AXE = { x: WX + 2.2, z: WZ - 1.2 }, P_BIG_IDOL = { x: WX, z: WZ - 2.2 };

const IDOL_COMMENTS = [
  '말도 못 하고 숨도 쉬지 못하는 나무 조각상이다.',
  '눈이 있어도 보지 못하고 귀가 있어도 듣지 못하는 청동 형상이다.',
  '스스로 서지도 못하는 흙과 돌덩이일 뿐이다.',
];
const SMASH_SOUNDS = ['idol_break_01', 'idol_break_02', 'idol_break_03'];

/** urStage 가 없을 때(테스트·다른 무대) 쓰는 빈 공방 */
const EMPTY_UR = { actors: [], idols: { smallIdols: [] } } as unknown as UrStage;

type Emote = '!' | '?' | '...' | 'heart' | 'anger' | 'sweat';

interface WorkshopDeps {
  ctx: Book1ActionContext;
  ur: UrStage;
  /** 장을 한 번만 끝낸다 (대사를 읽을 틈을 둔 뒤) */
  finishAfterToast: () => void;
  /** 장을 한 번만 곧바로 끝낸다 */
  finishOnce: () => void;
  faceEachOther: (actorId: string, emote?: Emote) => void;
}

// ─────────────────────────────────────────────────────────────
// 4장(인덱스 3) · 우상 공방: 식구들과 대화하고 공방의 작은 우상을 살펴본다
// ─────────────────────────────────────────────────────────────
function setupIdolWorkshop(w: WorkshopDeps): void {
  const { interactions, hud, audio } = w.ctx;
  const { faceEachOther } = w;
  let examinedIdols = 0;
  const talkedPeople = new Set<string>();
  let metOldCustomer = false;
  /** 식구와의 대화가 아직 필요한가 (둘과 나누면 됨) */
  const needsFamily = (): boolean => talkedPeople.size < 2;

  const updateGoal = (): void => {
    hud.goalCategory = '제1권 · 갈대아 우르';
    const familyCount = talkedPeople.size;
    const subFamily = familyCount >= 2
      ? `✓ 식구들과 대화 완료 (${familyCount}/2)`
      : `▪ 식구들과 대화하기 (${familyCount}/2)`;
    const subIdol = examinedIdols >= 3
      ? `✓ 공방 작은 우상 관찰 (${examinedIdols}/3)`
      : `▪ 공방 작은 우상 살펴보기 (${examinedIdols}/3)`;
    const totalSteps = 2 + 3;
    const currentSteps = Math.min(2, familyCount) + examinedIdols;
    hud.goal = `우르 거리와 공방 둘러보기\n${subFamily}\n${subIdol}`;
    hud.goalProgress = { current: currentSteps, total: totalSteps, label: `${currentSteps}/${totalSteps}` };
    hud.hint = '거리의 식구들과 대화하고 공방 안 우상을 조사하자';
  };
  updateGoal();

  /** 식구 둘과 대화하고 우상 셋을 살펴보면 장을 끝낸다 */
  const checkIntroProgress = (): void => {
    updateGoal();
    if (examinedIdols >= 3 && talkedPeople.size >= 2) {
      hud.celebrate('탐색 완료', '식구들과 대화하고 우상을 모두 살펴보았다!', true);
      w.finishAfterToast();
    }
  };

  // 아버지 데라 (공방 앞마당)
  interactions.add({
    id: 'npc_terah',
    pos: () => P_TERAH,
    goal: () => needsFamily() && !talkedPeople.has('terah'),
    height: 1.2,
    r: 1.8,
    label: () => '아버지 데라와 대화',
    act: () => {
      talkedPeople.add('terah');
      faceEachOther('terah', '...');
      audio.playSfx('ui_confirm');
      hud.toast('terah', null, '데라: "아들아, 오늘은 저 큰 우상 곁에 세울 작은 신상들을 손질하거라."');
      hud.goalFlash = 1.0;
      checkIntroProgress();
    },
  });

  // 미드라시 50세 노인 손님 (창세기 라바 38:13 명장면)
  interactions.add({
    id: 'npc_old_customer',
    pos: () => P_CUSTOMER,
    goal: () => needsFamily() && !metOldCustomer,
    height: 1.1,
    r: 1.8,
    label: () => (metOldCustomer ? '돌아서는 노인 손님' : '우상 사러 온 노인 손님과 대화'),
    act: () => {
      audio.playSfx('ui_confirm');
      if (metOldCustomer) {
        hud.toast('customer', null, '노인 손님: "참으로 부끄럽도다... 어찌 하루살이 우상을 신이라 섬기려 했던가..."');
        return;
      }
      hud.toast('customer', null, '노인 손님: "젊은이, 내 집안을 지켜줄 크고 영험한 신상을 하나 골라주시게."');
      hud.showChoice(
        '우상을 사러 온 50세 노인 손님에게 건넬 말 (창세기 라바 38:13)',
        [{ badge: '미드라시 일침', badgeColor: '#b85422', text: '1. "어르신, 연세가 어떻게 되십니까?"' }],
        () => {
          after(() => {
            hud.toast('customer', null, '노인 손님: "내 올해로 꼭 쉰 살이 되었소만, 그건 왜 묻는가?"');
            after(() => {
              hud.showChoice(
                '노인 손님에게 건넬 아브람의 일침',
                [{ badge: '창조주 신앙', badgeColor: '#28629e', text: '1. "쉰 살이나 되신 어르신께서 어제 아버지가 빚은 하루살이 신상에 절하려 하십니까?"' }],
                () => {
                  if (metOldCustomer) return;
                  metOldCustomer = true;
                  hud.unlockCodex('old_customer');
                  after(() => {
                    hud.toast('customer', null, '노인 손님: "내 쉰 평생 살면서 이토록 부끄러운 일은 처음이로다... 스스로 서지도 못하는 것을 복의 근원이라 섬기려 했다니!"');
                    hud.celebrate('미드라시 전승 완수', '우상의 헛됨을 깨달은 손님이 빈손으로 돌아갔다!', true);
                    talkedPeople.add('old_customer');
                    checkIntroProgress();
                  }, 800);
                },
              );
            }, 800);
          }, 600);
        },
      );
    },
  });

  // 조카 어린 롯 (우물가 쉼터)
  interactions.add({
    id: 'npc_lot',
    pos: () => P_LOT,
    goal: () => needsFamily() && !talkedPeople.has('lot'),
    height: 1.0,
    r: 1.8,
    label: () => '조카 롯과 대화',
    act: () => {
      talkedPeople.add('lot');
      faceEachOther('lot', '!');
      audio.playSfx('ui_confirm');
      hud.toast('lot', null, '롯: "삼촌! 성문 밖 낙타 대상들이 싣고 온 신기한 물건들을 보셨어요? 세상 너머엔 무엇이 있을까요?"');
      hud.goalFlash = 1.0;
      checkIntroProgress();
    },
  });

  // 아내 사래 (동쪽 안채 앞마당)
  interactions.add({
    id: 'npc_sarai',
    pos: () => P_SARAI,
    goal: () => needsFamily() && !talkedPeople.has('sarai'),
    height: 1.1,
    r: 1.8,
    label: () => '사래와 대화',
    act: () => {
      talkedPeople.add('sarai');
      faceEachOther('sarai', '...');
      audio.playSfx('ui_confirm');
      hud.toast('sarai', null, '사래: "아브람, 마을 사람들은 보지도 듣지도 못하는 우상이 복을 준다고 믿는 걸까요... 우리에겐 아직 자식도 없는데..."');
      hud.goalFlash = 1.0;
      checkIntroProgress();
    },
  });

  // 수메르 장터 상인
  interactions.add({
    id: 'npc_merchant',
    pos: () => P_MERCHANT,
    height: 1.1,
    r: 1.8,
    label: () => '장터 상인과 대화',
    act: () => {
      faceEachOther('merchant', '!');
      audio.playSfx('ui_confirm');
      hud.toast('merchant', null, '상인: "티그리스와 유프라테스의 단 대추야자와 석류가 방금 들어왔소!"');
    },
  });

  // 장터 낙타
  interactions.add({
    id: 'animal_camel',
    pos: () => P_CAMEL,
    height: 1.5,
    r: 2.2,
    label: () => '짐실은 낙타 쓰다듬기',
    act: () => {
      audio.playSfx('camel_bells');
      hud.toast('camel', null, '낙타가 방울을 짤랑이며 느긋하게 눈을 껌벅인다.');
    },
  });

  // 안채 아기 염소
  interactions.add({
    id: 'animal_goat',
    pos: () => P_GOAT,
    height: 0.8,
    r: 1.8,
    label: () => '아기 염소 쓰다듬기',
    act: () => {
      audio.playSfx('goat_bleat');
      hud.toast('goat', null, '아기 염소가 반가운 듯 메에에 울며 꼬리를 살랑거린다.');
    },
  });

  // 공방 작업대 위 작은 우상들 조사
  interactions.add({
    id: 'inspect_small_idols',
    pos: () => P_IDOLS,
    goal: true, // 문구가 있을 때(살펴보기 3번)는 언제나 필수 단계
    height: 1.0,
    r: 1.8,
    label: () => (examinedIdols < 3 ? `작은 우상들 살펴보기 (${examinedIdols}/3)` : null),
    act: () => {
      if (examinedIdols >= 3) return;
      examinedIdols++;
      audio.playSfx('ui_confirm');
      hud.toast('idol', null, `우상을 살펴보았다 (${examinedIdols}/3) — ${IDOL_COMMENTS[examinedIdols - 1]}`);
      hud.goalFlash = 1.0;
      checkIntroProgress();
    },
  });
}

// ─────────────────────────────────────────────────────────────
// 5장(인덱스 4) · 하나님의 첫 부르심: 옥상에서 밤하늘을 보면 부르심 장면 (한 번만)
// ─────────────────────────────────────────────────────────────
function setupNightCalling(w: WorkshopDeps): void {
  const { interactions, hud, audio, cutscene, sceneCtx } = w.ctx;
  let nightCalled = false;

  const updateGoal = (): void => {
    hud.goalCategory = '제1권 · 갈대아 우르';
    // 부르심을 마친 뒤에는 장면 끝에서 정한 '밀가루 사발 챙기기'(다음 장의 첫 목표)를 그대로 둔다
    if (nightCalled) {
      hud.goal = '공방 우측 선반에서 밀가루 제물 그릇 챙기기\n▪ 여인의 밀가루 제물 그릇 들기 (0/1)';
      hud.goalProgress = { current: 0, total: 1, label: '0/1' };
      hud.hint = '공방 우측 선반의 밀가루 사발 (! 표시)';
      return;
    }
    hud.goal = '공방 옥상 테라스로 올라가기\n▪ 서쪽 돌계단으로 옥상 이동 (0/1)\n▪ 테라스 돗자리에서 밤하늘 관측';
    hud.goalProgress = { current: 0, total: 1, label: '0/1' };
    hud.hint = '공방 서쪽 외벽 돌계단을 오르자';
  };
  updateGoal();

  interactions.add({
    id: 'rooftop_stars',
    pos: () => P_ROOF,
    goal: () => !nightCalled,
    height: 3.8,
    r: 2.2,
    // 부르심은 한 번만 (끝난 뒤 다시 보지 않게)
    label: () => (nightCalled ? null : '옥상에서 밤하늘 별 올려다보기'),
    act: () => {
      if (nightCalled) return;
      nightCalled = true;
      audio.playSfx('ui_confirm');
      cutscene.play(createNightCallingSteps(sceneCtx), () => {
        updateGoal();
        w.finishOnce();
      }, 'night_calling');
    },
  });
}

// ─────────────────────────────────────────────────────────────
// 6장(인덱스 5) · 도끼: 밀가루 사발 → 도끼 → 작은 우상 셋 부수기 → 큰 우상 손에 도끼 → 이튿날 데라와 담판
// ─────────────────────────────────────────────────────────────
function setupAxe(w: WorkshopDeps): void {
  const { interactions, hud, audio, particles, sceneCtx } = w.ctx;
  const { ur, faceEachOther } = w;
  let hasFlourBowl = false;
  let placedFlourBowl = false;
  let hasAxe = false;
  let smashedIdols = 0;
  let placedAxeOnBigIdol = false;
  let confrontedTerah = false;

  const updateGoal = (): void => {
    hud.goalCategory = '제1권 · 갈대아 우르';
    if (placedAxeOnBigIdol) {
      hud.goal = '공방 앞마당 데라와 담판 짓기\n▪ 아버지 데라에게 우상의 헛됨 증명 (0/1)';
      hud.goalProgress = { current: confrontedTerah ? 1 : 0, total: 1, label: confrontedTerah ? '1/1' : '0/1' };
      hud.hint = '공방 앞마당으로 나가 데라와 대화하자';
      return;
    }
    if (hasAxe || smashedIdols > 0) {
      if (smashedIdols >= 3) {
        hud.goal = '큰 우상의 손에 도끼 쥐여주기\n▪ 가장 큰 중앙 신상에 도끼 걸기 (0/1)';
        hud.goalProgress = { current: 1, total: 2, label: '1/2' };
        hud.hint = '미드라시: 우상들이 다툰 것처럼 꾸미자';
      } else {
        hud.goal = `우상의 헛됨 증명하기\n▪ 작은 우상들 내리쳐 부수기 (${smashedIdols}/3)`;
        hud.goalProgress = { current: smashedIdols, total: 3, label: `${smashedIdols}/3` };
        hud.hint = 'E키로 작은 우상들을 내리쳐 부수자';
      }
      return;
    }
    if (placedFlourBowl) {
      hud.goal = '공방 작업대에서 도끼 챙기기\n▪ 청동 도끼 집어 들기 (0/1)';
      hud.goalProgress = { current: 0, total: 1, label: '0/1' };
      hud.hint = '작업대 앞 도끼 거치대 (! 표시)';
      return;
    }
    if (hasFlourBowl) {
      hud.goal = '큰 우상 앞에 밀가루 사발 놓기\n▪ 중앙 거대 우상 발치에 제물 바치기 (0/1)';
      hud.goalProgress = { current: 0, total: 1, label: '0/1' };
      hud.hint = '중앙의 큰 우상 제단으로 다가가 E키를 누르자';
      return;
    }
    hud.goal = '공방 우측 선반에서 밀가루 제물 그릇 챙기기\n▪ 여인의 밀가루 제물 그릇 들기 (0/1)';
    hud.goalProgress = { current: 0, total: 1, label: '0/1' };
    hud.hint = '공방 우측 선반의 밀가루 사발 (! 표시)';
  };
  updateGoal();

  // 미드라시 제물 그릇 (공방 우측 선반)
  interactions.add({
    id: 'offering_bowl',
    pos: () => P_BOWL,
    goal: () => !hasFlourBowl && !placedFlourBowl,
    height: 1.0,
    r: 1.8,
    label: () => (!hasFlourBowl && !placedFlourBowl ? '미드라시 제물: 여인이 바친 고운 밀가루 사발 들기' : null),
    act: () => {
      if (hasFlourBowl || placedFlourBowl) return;
      hasFlourBowl = true;
      audio.playSfx('ui_confirm');
      if (ur.idols.offeringBowl) ur.idols.offeringBowl.visible = false;
      particles.emit('glory_sparkles', WX + 3.8, 1.0, WZ - 1.5, 16);
      hud.toast('bowl', null, '여인이 우상들에게 바치라며 가져온 고운 밀가루 사발을 집어 들었다!');
      hud.goalFlash = 1.0;
      updateGoal();
    },
  });

  // 도끼 거치대
  interactions.add({
    id: 'axe_rack',
    pos: () => P_AXE,
    goal: true,
    height: 1.0,
    r: 1.6,
    label: () => (!hasAxe && placedFlourBowl ? '작업대에서 청동 도끼 집어 들기' : null),
    act: () => {
      if (hasAxe || !placedFlourBowl) return;
      hasAxe = true;
      audio.playSfx('axe_pickup');
      asPlayer(sceneCtx.player)?.setHeld('axe');
      particles.emit('glory_sparkles', WX + 2.2, 1.0, WZ - 1.2, 16);
      hud.toast('axe', null, '작업대에서 묵직한 청동 도끼를 쥐었다!');
      hud.goalFlash = 1.0;
      updateGoal();
    },
  });

  // 작업대 위 작은 우상들 부수기 (도끼 휘두르기 + 파편 + 화면 흔들림)
  interactions.add({
    id: 'smash_small_idols',
    pos: () => P_IDOLS,
    goal: true,
    height: 1.0,
    r: 1.8,
    label: () => (hasAxe && smashedIdols < 3 ? `도끼로 우상 내리치기 (${smashedIdols}/3)` : null),
    act: () => {
      if (!hasAxe || smashedIdols >= 3) return;
      smashedIdols++;
      const n = smashedIdols;
      asPlayer(sceneCtx.player)?.playAction();
      audio.playSfx('axe_swing');
      after(() => {
        audio.playSfx(SMASH_SOUNDS[(n - 1) % SMASH_SOUNDS.length]);
        sceneCtx.renderer.shake(0.35, 0.28);
        const ix = WX - 4.5 + (n - 1) * 1.0;
        particles.emit('stone_debris', ix, 1.0, WZ - 2.5, 24);
        particles.emit('impact_dust', ix, 0.8, WZ - 2.5, 20);
        const idol = ur.idols.smallIdols[n - 1];
        if (idol) idol.visible = false;
        hud.toast('smash', null, `도끼로 우상을 강타하여 산산조각 내었다! (${n}/3)`);
        hud.goalFlash = 1.0;
        if (n >= 3) hud.celebrate('우상 분쇄 완료', '모든 작은 우상들을 부수어 파편이 사방에 흩어졌다!', true);
        updateGoal();
      }, 120);
    },
  });

  // 큰 우상 (중앙 거대 신상) - 제물 그릇 놓기 & 도끼 쥐여주기
  interactions.add({
    id: 'big_idol_pedestal',
    pos: () => P_BIG_IDOL,
    goal: true,
    height: 2.2,
    r: 2.2,
    label: () => {
      if (hasFlourBowl && !placedFlourBowl) return '큰 우상 발치에 밀가루 사발 바치기';
      if (smashedIdols >= 3 && !placedAxeOnBigIdol) return '큰 우상 손에 도끼 쥐여주기';
      return null;
    },
    act: () => {
      if (hasFlourBowl && !placedFlourBowl) {
        hasFlourBowl = false;
        placedFlourBowl = true;
        audio.playSfx('ui_confirm');
        if (ur.idols.offeringBowl) {
          ur.idols.offeringBowl.position.set(WX, 0.42, WZ - 1.5);
          ur.idols.offeringBowl.visible = true;
        }
        particles.emit('glory_sparkles', WX, 0.6, WZ - 1.5, 16);
        hud.toast('abram', null, '아브람: "여인이 바친 음식을 가장 큰 우상의 발치 앞에 차려놓았다. 이제 도끼를 집어 들자!"');
        hud.goalFlash = 1.0;
        updateGoal();
        return;
      }
      if (smashedIdols >= 3 && !placedAxeOnBigIdol) {
        placedAxeOnBigIdol = true;
        audio.playSfx('ui_confirm');
        hud.unlockCodex('the_axe');
        asPlayer(sceneCtx.player)?.setHeld(null);
        particles.emit('glory_sparkles', WX, 1.8, WZ - 2.2, 24);
        if (ur.idols.axeMesh) ur.idols.axeMesh.visible = true;
        hud.celebrate('미드라시 완성', '가장 큰 우상의 손에 도끼를 쥐여주었다!', true);
        hud.toast('abram', null, '아브람: "저 큰 우상이 음식을 두고 다투다 작은 것들을 다 부순 것처럼 보이겠군!"');
        hud.goalFlash = 1.0;
        updateGoal();
      }
    },
  });

  // 이튿날 아침, 아버지 데라와 담판 (창세기 라바 38:13)
  interactions.add({
    id: 'terah_confront',
    pos: () => P_TERAH,
    goal: () => placedAxeOnBigIdol && !confrontedTerah,
    height: 1.2,
    r: 1.8,
    label: () => (placedAxeOnBigIdol && !confrontedTerah ? '데라와 담판 짓기' : null),
    act: () => {
      if (!placedAxeOnBigIdol || confrontedTerah) return;
      faceEachOther('terah', 'anger');
      audio.playSfx('ui_confirm');
      hud.toast('terah', null, '데라: "아들아, 이게 대체 무슨 해괴한 짓이냐! 우상들이 다 깨져 나뒹굴고, 가장 큰 신상의 손에 도끼가 들려있지 않느냐!"');
      hud.showChoice(
        '아버지 데라에게 건넬 대답 (아브람의 선택)',
        [
          { badge: '미드라시 전승 풍자', badgeColor: '#b85422', text: '1. "제물을 두고 서로 다투더니, 큰 우상이 도끼로 작은 것들을 부쉈습니다!"' },
          { badge: '성경적 직언 선포', badgeColor: '#25588e', text: '2. "보지도 듣지도 못하는 우상은 헛된 거짓이며, 살아계신 하나님만이 참신이십니다!"' },
        ],
        (index: number) => {
          if (confrontedTerah) return;
          confrontedTerah = true;
          const satire = index === 0;
          hud.toast('abram', null, satire
            ? '아브람: "어떤 여인이 고운 밀가루 한 그릇을 바쳤는데, 저들이 서로 먼저 먹겠다고 다투더니 가장 큰 우상이 도끼를 들어 작은 것들을 쳐부수었습니다!"'
            : '아브람: "아버지, 사람이 손으로 빚은 돌과 나무는 결코 신이 아닙니다. 눈이 있어도 보지 못하고 귀가 있어도 듣지 못하는 헛된 우상을 버리십시오!"');
          after(() => {
            faceEachOther('terah', 'anger');
            hud.toast('terah', null, satire
              ? '데라: "네 놈이 아비를 조롱하느냐! 저것들이 어찌 스스로 움직이며 먹고 싸운단 말이냐!"'
              : '데라: "닥쳐라, 아브람! 온 나라가 숭배하는 신들을 거역하다니, 니므롯 왕이 알면 우리 집안 전체가 살아남지 못한다!"');
            after(() => {
              hud.toast('abram', null, satire
                ? '아브람: "아버지께서 스스로 말씀하셨습니다. 보지도, 걷지도, 먹지도 못하는 것을 어찌 신이라 부르며 절하십니까?"'
                : '아브람: "하늘과 땅을 지으신 살아계신 하나님 한 분만이 참신이십니다. 사람을 두려워하지 마십시오!"');
              after(() => {
                faceEachOther('terah', 'sweat');
                hud.toast('terah', null, satire
                  ? '데라: "고약한 놈! 바벨의 군주 니므롯 왕과 온 도성이 섬기는 주신을 능멸하다니, 어서 성문 밖으로 피해 왕의 재판에 서거라!"'
                  : '데라: "더는 감싸줄 수 없다. 네 발칙한 행동은 니므롯 왕의 불같은 심판을 면치 못할 것이다!"');
                updateGoal();
                if (satire) hud.celebrate('미드라시 논쟁 완성', '데라의 우상 숭배를 논파하였다!', true);
                else hud.celebrate('믿음의 직언 선포', '우상의 허망함과 하나님의 살아계심을 증언하였다!', true);
                // 데라의 고발과 니므롯의 궁정은 다음 장(제5장 · 고발)
                w.finishAfterToast();
              }, 2400);
            }, 2400);
          }, 2200);
        },
      );
    },
  });
}

/** 9장(인덱스 8) 밤중의 탈출의 우르 공방: 이미 부서진 우상과 큰 우상 손의 도끼를 그대로 보인다 (무대는 장마다 새로 지어진다) */
function showAftermathOfAxe(ur: UrStage): void {
  for (const idol of ur.idols.smallIdols) idol.visible = false;
  if (ur.idols.axeMesh) ur.idols.axeMesh.visible = true;
}

/**
 * 1권 장면별 액션을 건다. 장(chapterIndex)마다 그 장의 행동만 건다 — 한 장이 같은 무대를 쓰는 뒷장의 사건을 미리 끝내지 않게.
 * 공방 세 장(우상 공방·첫 부르심·도끼)은 여기서, 나머지 장은 단계형 루프(book1Beats)로 건다.
 * 장을 마치면 onBook1Complete 를 한 번 부른다 (장 흐름이 다음 장으로 넘긴다. 마지막 장이면 2권으로).
 * (장 번호는 wireChapterActions 가 chapterIndex 로 명시해서 넘긴다. 없으면 그 무대를 쓰는 첫 장)
 */
export function setupBook1Actions(ctx: Book1ActionContext): void {
  const { interactions, sceneCtx } = ctx;
  interactions.clear();
  const stageId = ctx.stageId ?? 'ur_workshop';
  const chapter = resolveChapter(ctx.chapterIndex, stageId);
  // 장의 무대가 아니면 아무것도 걸지 않는다 (장 흐름의 '다음 이야기로' 안전망이 대신한다)
  if (chapter < 0 || BOOK1_CHAPTER_STAGES[chapter] !== stageId) return;

  let finished = false;
  const finishOnce = (): void => {
    if (finished) return;
    finished = true;
    ctx.onBook1Complete();
  };
  const finishAfterToast = (): void => {
    if (finished) return;
    finished = true;
    after(() => ctx.onBook1Complete(), FINISH_DELAY_MS);
  };

  const ur = ctx.urStage ?? EMPTY_UR;
  if (chapter === 3 || chapter === 4 || chapter === 5) {
    // 대화 시 NPC와 아브람이 서로를 정면으로 바라봄
    const faceEachOther = (actorId: string, emote?: Emote): void => {
      const actor = ur.actors.find((a) => a.id === actorId);
      const p = sceneCtx.player;
      if (actor) {
        actor.face({ x: p.root.position.x, z: p.root.position.z });
        if (emote) actor.showBubble(emote, 2.5);
      }
      if (actor && 'faceTo' in p) p.faceTo(actor.root.position.x, actor.root.position.z);
    };
    const w: WorkshopDeps = { ctx, ur, finishAfterToast, finishOnce, faceEachOther };
    if (chapter === 3) setupIdolWorkshop(w);
    else if (chapter === 4) setupNightCalling(w);
    else setupAxe(w);
    return;
  }

  if (chapter === 8 && ctx.urStage) showAftermathOfAxe(ctx.urStage);

  setupBook1Beats({
    interactions, hud: ctx.hud, audio: ctx.audio, stageId, chapterIndex: chapter,
    onComplete: finishOnce, getPick: ctx.getPick, setPick: ctx.setPick,
    cutscene: ctx.cutscene, sceneCtx,
  });
}
