import type { GetPick, SetPick } from './pickTypes';
import { addBeatLoop } from './beatLoop';
import { after } from '../../game/timers';
import type { Interactions } from '../interaction';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { ParticleManager } from '../../renderer/particles';
import type { Cutscene } from '../cutscene/cutscene';
import type { SceneContext } from '../scenes/book1/book1Scenes';
import { playChapterStaging } from '../scenes/staging/chapterStaging';
import {
  createPharaohPalaceSteps,
  createLotPartingSteps,
  createSiddimWarSteps,
  createMelchizedekSteps,
  createShieldRewardSteps,
} from '../scenes/book2/book2Scenes';

export interface Book2ActionContext {
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  stageId: string;
  /** 현재 장 번호(0부터). 같은 무대를 쓰는 장을 가르는 데 쓴다 */
  chapterIndex?: number;
  /** 앞서 한 선택(갈래) 읽기/기록 (저장됨) */
  getPick?: GetPick;
  setPick?: SetPick;
  onBook2Complete: () => void;
}

// Module-level position buffers (zero per-frame allocations)
const POS_SHECHEM_ALTAR = { x: -2, z: -2 };
const POS_STONE_1 = { x: -3, z: -7 };
const POS_STONE_2 = { x: 4, z: -4 };
const POS_STONE_3 = { x: -7, z: 6 };
// 벧엘 바위 테라스(충돌 상자 10,-10 · 11×11)는 올라설 수 없으므로 사다리 계단이 시작되는 남서쪽 모서리에서 조망한다 (옛 10,-10 은 닿을 수 없었다)
const POS_BETHEL_VISTA = { x: 5.5, z: -5.5 };
const POS_NPC_LOT = { x: 2, z: 2 };

const POS_EGYPT_CUSTOMS = { x: 0, z: -2 };
const POS_EGYPT_CHEST = { x: 1.5, z: -2 };
// 바로가 선 자리(staging.json 2권 3장 [6.5, -5]) 곁 — 옛 (10, -6) 은 궁정 벽에 막혀 닿을 수 없었다
const POS_EGYPT_PALACE = { x: 7, z: -5 };

const POS_SIDDIM_FIELD = { x: 0, z: -3 };
const POS_TORCH_1 = { x: -5, z: 0 };
const POS_TORCH_2 = { x: 5, z: 0 };
const POS_RESCUE_LOT = { x: 0, z: -9 };
const POS_MELCHIZEDEK = { x: 0, z: 6 };

/** 장(0부터) → 무대. story.ts getChapterContext 와 같은 표 (장마다 그 장의 행동만 건다) */
export const BOOK2_CHAPTER_STAGES: readonly string[] = [
  'shechem_bethel', // 0 부르심과 세겜 (창 12:1-9)
  'egypt',          // 1 애굽 국경 — 상자 속의 사래 (창 12:10-14)
  'egypt',          // 2 애굽의 사래 (창 12:15-20)
  'shechem_bethel', // 3 롯과의 결별 (창 13)
  'ur_palace',      // 4 니므롯의 그림자 (창 14:1-4)
  'siddim_hobah',   // 5 싯딤 골짜기의 전쟁 (창 14:5-12)
  'siddim_hobah',   // 6 롯 구출 전쟁 (창 14:13-16)
  'shechem_bethel', // 7 멜기세덱의 축복 (창 14:17-24)
  'mamre',          // 8 언약의 방패 (창 15:1-3)
];

/** 장마다 거는 행동 id (같은 권 안에서 겹치지 않는다 — 끝낸 루프 서명이 다른 장을 지우지 않게). 테스트·점검용 */
export const BOOK2_CHAPTER_ACTIONS: ReadonlyArray<readonly string[]> = [
  ['stone_pickup_1', 'stone_pickup_2', 'stone_pickup_3', 'altar_shechem'],
  ['border_customs_desk', 'border_chest'],
  ['pharaoh_palace_dais'],
  ['npc_lot', 'bethel_vista'],
  ['war_council', 'war_banner', 'war_boast', 'war_hush', 'war_envoy', 'war_gate', 'war_gate_end'],
  ['siddim_battle_watch'],
  ['torch_1', 'torch_2', 'rescue_lot'],
  ['melchizedek_altar'],
  ['shield_vision', 'shield_fear', 'shield_word', 'shield_lot', 'shield_trust', 'shield_heir', 'shield_heir_end'],
];

/** 대사(토스트)를 읽을 틈을 주고 장을 넘긴다 (장이 바뀌면 after 는 무효화된다) */
const FINISH_DELAY_MS = 2600;

/** 장 번호가 없으면(옛 호출) 그 무대를 쓰는 첫 장으로 본다 */
function resolveChapter(chapterIndex: number | undefined, stageId: string): number {
  if (chapterIndex !== undefined) return chapterIndex;
  return BOOK2_CHAPTER_STAGES.indexOf(stageId);
}

function setupBook2ActionsCore(ctx: Book2ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, stageId, onBook2Complete } = ctx;
  interactions.clear();
  const chapter = resolveChapter(ctx.chapterIndex, stageId);
  // 장의 무대가 아니면 아무것도 걸지 않는다 (장 흐름의 '다음 이야기로' 안전망이 대신한다)
  if (chapter < 0 || BOOK2_CHAPTER_STAGES[chapter] !== stageId) return;

  /** 한 번만 장을 끝낸다 (대사를 읽을 틈을 둔 뒤) */
  let finished = false;
  const finishAfterToast = (): void => {
    if (finished) return;
    finished = true;
    after(() => onBook2Complete(), FINISH_DELAY_MS);
  };
  const finishOnce = (): void => {
    if (finished) return;
    finished = true;
    onBook2Complete();
  };
  const finishAfterScene = (steps: Parameters<typeof cutscene.play>[0]): void => {
    if (finished) return;
    finished = true;
    cutscene.play(steps, () => onBook2Complete());
  };

  // ── 5장 · 니므롯의 그림자 (시날 궁정): 단계형 짧은 루프 ──
  if (chapter === 4) {
    addBeatLoop({
      interactions, hud, audio, goalTitle: "시날 연합군의 출정을 지켜보자",
      beats: [
      { id: "war_council", x: 0, z: 2, label: "전략 회의 탁자 살피기", toast: "니므롯의 장수들이 지도를 펴 놓고 서쪽 왕들을 칠 길을 짚는다.", goalItem: "장수들의 전략 회의 살피기" },
      { id: "war_banner", x: -4, z: -1, label: "출정 깃발 바라보기", toast: "전해 오는 이야기에 따르면, 시날 연합군은 아브람을 얕잡아 보며 “그 사람 하나쯤이야” 하고 비웃었다고 한다.", goalItem: "출정 깃발 바라보기" },
      { id: "war_boast", x: -2, z: 5, label: "궁정에 남은 담대한 선포의 메아리 듣기", toast: "아브람이 왕 앞에서 담대히 선포하던 소리가 궁정 벽에 아직 맴돈다. 대신들은 이제 시날의 군대가 그 ‘한 사람’을 어떻게 칠지 입을 모은다.", goalItem: "궁정에 남은 담대한 선포 듣기", when: (pick) => pick("palace_answer") === "담대히 선포" },
      { id: "war_hush", x: -2, z: 5, label: "침묵 속에 남은 궁정의 불안 살피기", toast: "아브람이 말없이 왕을 마주하던 날의 침묵이 궁정에 아직 무겁다. 대신들은 그 침묵이 무슨 뜻이었는지 서로 묻는다.", goalItem: "궁정에 남은 침묵의 불안 살피기", when: (pick) => pick("palace_answer") === "침묵으로 맞섬" },
      { id: "war_envoy", x: 3, z: 2, label: "서쪽으로 가는 전령 지켜보기", toast: "전령이 말을 달려 서쪽 왕들에게 연합의 소식을 전한다. 그 길 끝에 롯이 사는 소돔이 있다.", goalItem: "서쪽으로 가는 전령 지켜보기", choice: { prompt: "전령을 바라보며 아브람은 마음속으로 무엇을 정할까?", options: [{ text: "롯에게 경고를 전하러 사람을 보내야겠다", reply: "아브람은 마음속으로 롯의 얼굴을 떠올리며 사람을 보낼 방도를 헤아렸다.", ok: true, tag: "롯을 염려함" }, { text: "전쟁도 하나님께 맡기고 기다린다", reply: "아브람은 손을 모으고 이 모든 일을 하나님께 맡겼다.", ok: true, tag: "하나님께 맡김" }] } },
      { id: "war_gate", x: 4, z: -1, label: "궁정 문으로 나서는 군대 지켜보기", toast: "북소리와 함께 군대가 문을 나선다. 서쪽에서 불어올 전쟁의 바람이 이 궁정까지 닿는다.", goalItem: "문을 나서는 군대 지켜보기" },
      ],
      finishLabel: "궁정을 나와 다음 이야기로 가기", finishX: 0, finishZ: -5,
      onComplete: finishOnce,
      getPick: ctx.getPick, setPick: ctx.setPick,
    });
    return;
  }

  // ── 9장 · 언약의 방패 (마므레): 단계형 짧은 루프 ──
  if (chapter === 8) {
    addBeatLoop({
      interactions, hud, audio, goalTitle: "언약의 방패이신 하나님의 위로를 듣자",
      beats: [
      { id: "shield_vision", x: 0, z: -3, label: "환상 중에 임하는 말씀을 기다리기", toast: "성경: “이 일 후에 여호와의 말씀이 환상 중에 아브람에게 임하여 이르시되…”", goalItem: "환상 중에 임하는 말씀 기다리기", voice: "abraham" },
      { id: "shield_fear", x: -6, z: 2, label: "두려움으로 뒤척이는 장막 앞에 서기", toast: (pick) => { const t = pick("war_envoy"); if (t === "롯을 염려함") return "롯을 위해 마음 졸이던 아브람은 전쟁에서 돌아온 뒤에도 보복이 두려워 쉬이 잠들지 못한다."; if (t === "하나님께 맡김") return "모든 일을 하나님께 맡겼다고 되뇌면서도 아브람은 전쟁에서 돌아온 뒤에도 보복이 두려워 쉬이 잠들지 못한다."; return "아브람은 전쟁에서 돌아온 뒤에도 보복이 두려워 쉬이 잠들지 못한다."; }, goalItem: "두려움을 안은 장막 앞에 서기", voice: "abraham" },
      { id: "shield_word", x: 3, z: -2, label: "“두려워 말라” 하시는 음성에 귀 기울이기", toast: "여호와의 말씀: “아브람아, 두려워하지 말라. 나는 네 방패요 너의 지극히 큰 상급이니라.”", goalItem: "“두려워 말라”는 음성 듣기", voice: "abraham" },
      { id: "shield_lot", x: -3, z: -4, label: "롯을 위한 기도를 올리기", toast: "아브람은 소돔에 있는 롯과 그 가족을 위해 오래도록 기도했다. 경고를 전하려던 마음이 기도로 이어졌다.", goalItem: "롯을 위해 기도하기", voice: "abraham", when: (pick) => pick("war_envoy") === "롯을 염려함" },
      { id: "shield_trust", x: -3, z: -4, label: "맡긴 마음으로 하늘을 올려다보기", toast: "아브람은 모든 것을 하나님께 맡기겠다던 다짐을 되새기며 별이 돋는 하늘을 올려다보았다.", goalItem: "맡긴 마음으로 하늘 올려다보기", voice: "abraham", when: (pick) => pick("war_envoy") === "하나님께 맡김" },
      { id: "shield_heir", x: 8, z: -6, label: "상속자를 걱정하는 마음 털어놓기", toast: "아브람: “주여, 나는 자식이 없으니 다메섹 엘리에셀이 내 상속자가 되겠나이다.”", goalItem: "상속자에 대한 걱정 아뢰기", voice: "abraham", choice: { prompt: "상속자 걱정을 어떻게 아뢸까?", options: [{ text: "“저는 두려움에 아무 말도 못 하겠습니다.”", reply: "아브람은 입을 다물었으나 하나님은 마음속 걱정을 아신다. 다시 아뢰어 보자.", ok: false }, { text: "“주여, 나는 자식이 없으니 다메섹 엘리에셀이 내 상속자가 되겠나이다.”", reply: "여호와께서 대답하셨다. “그가 네 상속자가 아니요 네 몸에서 날 자가 네 상속자가 되리라.”", ok: true }] } },
      ],
      finishLabel: "장막으로 돌아가 다음 이야기로 가기", finishX: 0, finishZ: 0,
      onComplete: finishOnce,
      getPick: ctx.getPick, setPick: ctx.setPick,
    });
    return;
  }

  // ── 1장 · 부르심과 세겜: 돌 세 개를 모아 첫 제단을 쌓고 감사 기도 (창 12:6-8) ──
  if (chapter === 0) {
    let collectedStones = 0;
    let gatheredStone1 = false;
    let gatheredStone2 = false;
    let gatheredStone3 = false;
    let altarBuilt = false;
    let prayedAtAltar = false;

    const updateShechemGoal = () => {
      hud.goalCategory = '제2권 · 약속의 땅';
      if (collectedStones < 3) {
        hud.goal = `세겜 들판에서 제단 돌 3개 수집하기 (${collectedStones}/3)`;
        hud.goalProgress = { current: collectedStones, total: 5, label: `${collectedStones}/5` };
        hud.hint = '주변 바위터에서 제단에 쌓을 거친 돌을 주우러 가자';
      } else if (!altarBuilt) {
        hud.goal = '모은 돌로 상수리나무 아래 첫 제단 쌓기 (0/1)';
        hud.goalProgress = { current: 3, total: 5, label: '3/5' };
        hud.hint = '상수리나무 앞 제단 터로 다가가 돌을 쌓자';
      } else {
        hud.goal = '세겜 상수리나무 첫 제단에 감사 기도 드리기 (0/1)';
        hud.goalProgress = { current: prayedAtAltar ? 5 : 4, total: 5, label: prayedAtAltar ? '5/5' : '4/5' };
        hud.hint = '돌 제단 앞으로 다가가 E키를 누르자';
      }
    };

    updateShechemGoal();

    // 돌 1 수집
    interactions.add({
      id: 'stone_pickup_1',
      pos: () => POS_STONE_1,
      height: 1.0,
      r: 2.2,
      label: () => (gatheredStone1 ? null : '제단용 돌 줍기 (1)'),
      goal: () => !gatheredStone1,
      act: () => {
        if (gatheredStone1) return;
        gatheredStone1 = true;
        collectedStones++;
        audio.playSfx('stone_altar_stack');
        particles.emit('impact_dust', -3, 0.5, -7, 15);
        hud.toast('stone-1', null, `거친 바위돌을 주웠습니다 (${collectedStones}/3)`);
        // 1권 하란을 떠나던 때의 선택이 이 땅의 첫 돌 앞에서 이어진다
        const leave = ctx.getPick ? ctx.getPick('haran_depart') : undefined;
        if (leave === '아버지를 기리며') hud.toast('stone-1-memory', null, '아버지의 무덤에 올렸던 흙 한 줌이 손끝에 떠올랐다. 이 땅에서도 첫 제단을 쌓으리라.');
        else if (leave === '새벽에 서둘러') hud.toast('stone-1-memory', null, '새벽길을 서둘러 떠나온 그날의 숨결이 아직 남아 있다. 이 땅에서 첫 제단을 쌓으리라.');
        updateShechemGoal();
      },
    });

    // 돌 2 수집
    interactions.add({
      id: 'stone_pickup_2',
      pos: () => POS_STONE_2,
      height: 1.0,
      r: 2.2,
      label: () => (gatheredStone2 ? null : '제단용 돌 줍기 (2)'),
      goal: () => !gatheredStone2,
      act: () => {
        if (gatheredStone2) return;
        gatheredStone2 = true;
        collectedStones++;
        audio.playSfx('stone_altar_stack');
        particles.emit('impact_dust', 4, 0.5, -4, 15);
        hud.toast('stone-2', null, `단단한 석회석을 주웠습니다 (${collectedStones}/3)`);
        updateShechemGoal();
      },
    });

    // 돌 3 수집
    interactions.add({
      id: 'stone_pickup_3',
      pos: () => POS_STONE_3,
      height: 1.0,
      r: 2.2,
      label: () => (gatheredStone3 ? null : '제단용 돌 줍기 (3)'),
      goal: () => !gatheredStone3,
      act: () => {
        if (gatheredStone3) return;
        gatheredStone3 = true;
        collectedStones++;
        audio.playSfx('stone_altar_stack');
        particles.emit('impact_dust', -7, 0.5, 6, 15);
        hud.toast('stone-3', null, `평평한 제단용 판석을 주웠습니다 (${collectedStones}/3)`);
        updateShechemGoal();
      },
    });

    // 제단 쌓기 및 감사 기도 → 장 완료
    interactions.add({
      id: 'altar_shechem',
      pos: () => POS_SHECHEM_ALTAR,
      height: 1.2,
      r: 2.5,
      goal: () => collectedStones >= 3 && !prayedAtAltar,
      label: () => {
        if (prayedAtAltar) return null;
        if (!altarBuilt) return collectedStones >= 3 ? '모은 돌 3개로 제단 쌓기' : '제단 터 살펴보기 (돌 3개 필요)';
        return '돌 제단에서 감사 기도 드리기';
      },
      act: () => {
        if (prayedAtAltar) return;
        if (!altarBuilt) {
          if (collectedStones < 3) {
            hud.toast('need-stones', null, `제단을 쌓으려면 돌이 더 필요합니다 (${collectedStones}/3)`);
            return;
          }
          altarBuilt = true;
          audio.playSfx('stone_altar_stack');
          particles.emit('glory_sparkles', -2, 1.2, -2, 25);
          hud.toast('altar-built', null, '주워 모은 세 개의 돌로 거룩한 첫 제단을 정성껏 쌓았습니다.');
          updateShechemGoal();
          return;
        }

        prayedAtAltar = true;
        audio.playSfx('ui_confirm');
        hud.unlockCodex('shechem_altar');
        hud.toast('altar-pray', null, '하나님께 첫 제단을 쌓고 감사의 번제를 올렸습니다.');
        particles.emit('glory_sparkles', -2, 1.2, -2, 25);
        updateShechemGoal();
        finishAfterToast();
      },
    });
    return;
  }

  // ── 2장 · 애굽 국경: 세관 심문 → 보석 상자의 결단 [전해오는 이야기 · 창세기 라바 40:5] ──
  if (chapter === 1) {
    let customsInspected = false;
    let chestInspected = false;

    const updateEgyptGoal = () => {
      hud.goalCategory = '제2권 · 애굽 국경';
      if (!customsInspected) {
        hud.goal = '애굽 국경 세관 관리와 입국 심문 나누기 (0/1)';
        hud.goalProgress = { current: 0, total: 2, label: '0/2' };
        hud.hint = '세관 초소 탁자 앞 관리에게 다가가자';
      } else {
        hud.goal = '세관 보석 상자 조사 및 결단하기 (0/1)';
        hud.goalProgress = { current: chestInspected ? 2 : 1, total: 2, label: chestInspected ? '2/2' : '1/2' };
        hud.hint = '탁자 옆 보석 상자를 조사하자';
      }
    };

    updateEgyptGoal();

    // 1단계: 세관 관리 심문
    interactions.add({
      id: 'border_customs_desk',
      pos: () => POS_EGYPT_CUSTOMS,
      height: 1.1,
      r: 2.2,
      label: () => (customsInspected ? null : '애굽 세관 관리와 입국 심문 나누기'),
      goal: () => !customsInspected,
      act: () => {
        if (customsInspected) return;
        audio.playSfx('ui_confirm');
        hud.choice = {
          prompt: '애굽 국경 세관원의 입국 심문',
          options: [
            { text: '가나안 땅에 기근이 심하여 잠시 우거하러 왔소.' },
            { text: '우리는 평화로운 유목민이며 통행세를 낼 준비가 되었소.' },
          ],
          selectedIndex: 0,
          onSelect: () => {
            hud.choice = null;
            customsInspected = true;
            hud.toast('customs-permit', null, '세관원: "짐승과 가솔들은 통과할 수 있으나, 저 큰 궤짝은 반드시 조사해야겠소!"');
            updateEgyptGoal();
          },
        };
      },
    });

    // 2단계: 세관 보석 상자의 결단 → 장 완료 (사래가 바로의 궁으로 불려 가는 일은 다음 장)
    interactions.add({
      id: 'border_chest',
      pos: () => POS_EGYPT_CHEST,
      height: 1.0,
      r: 2.2,
      label: () => (customsInspected && !chestInspected ? '세관 보석 상자 조사하기' : null),
      goal: () => customsInspected && !chestInspected,
      act: () => {
        if (!customsInspected || chestInspected) return;
        audio.playSfx('wood_chest_open');
        hud.unlockCodex('sarai_chest');
        hud.choice = {
          prompt: '애굽 세관 관헌과의 심문 (보석 상자의 결단)',
          options: [
            { text: '정직하게 뚜껑을 열어보시오. 숨긴 재물은 없소.' },
            { text: '세금을 넉넉히 낼 터이니 상자를 열지 않고 통과하게 해주시오.' },
          ],
          selectedIndex: 0,
          onSelect: (idx: number) => {
            hud.choice = null;
            if (chestInspected) return;
            chestInspected = true;
            if (idx === 0) {
              particles.emit('glory_sparkles', 1.5, 1.0, -2, 30);
              hud.toast('chest-reveal', null, '상자가 열리자 사래의 찬란한 빛과 아름다움이 온 국경을 비추었습니다!');
            } else {
              audio.playVoiceBlip('narrator');
              hud.toast('chest-tax', null, '관리들이 더욱 의심하여 결국 상자를 열어보았습니다.');
            }
            updateEgyptGoal();
            finishAfterToast();
          },
        };
      },
    });
    return;
  }

  // ── 3장 · 애굽의 사래: 바로의 궁정 옥좌 앞으로 (창 12:15-20) ──
  if (chapter === 2) {
    hud.goalCategory = '제2권 · 애굽 국경';
    hud.goal = '바로의 궁정 옥좌 단상으로 나아가기 (0/1)';
    hud.goalProgress = { current: 0, total: 1, label: '0/1' };
    hud.hint = '동북쪽 황금 옥좌 단상으로 나아가자';

    interactions.add({
      id: 'pharaoh_palace_dais',
      pos: () => POS_EGYPT_PALACE,
      height: 1.4,
      r: 2.8,
      label: () => (finished ? null : '바로 궁정 보좌 앞으로 나아가기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        audio.playVoiceBlip('narrator');
        finishAfterScene(createPharaohPalaceSteps(sceneCtx));
      },
    });
    return;
  }

  // ── 4장 · 롯과의 결별: 목자들의 다툼 중재 → 벧엘 언덕에서 동서남북 조망 (창 13) ──
  if (chapter === 3) {
    let lotTalked = false;

    const updateLotGoal = () => {
      hud.goalCategory = '제2권 · 약속의 땅';
      if (!lotTalked) {
        hud.goal = '목자들의 다툼을 중재하고 롯과 땅을 나누자';
        hud.goalProgress = { current: 0, total: 2, label: '0/2' };
        hud.hint = '조카 롯과 대화를 나누어 땅을 나누고 평화를 맺자';
      } else {
        hud.goal = '벧엘 바위 언덕 아래에서 동서남북 조망하기 (0/1)';
        hud.goalProgress = { current: 1, total: 2, label: '1/2' };
        hud.hint = '북동쪽 바위 언덕 아래 전망 자리로 가자'; // 바위 테라스에는 오를 수 없다 — 남서쪽 발치에서 조망한다
      }
    };

    updateLotGoal();

    // 조카 롯과의 대화 (갈등의 중재)
    interactions.add({
      id: 'npc_lot',
      pos: () => POS_NPC_LOT,
      height: 1.2,
      r: 2.2,
      label: () => (lotTalked ? null : '조카 롯과 대화하기'),
      goal: () => !lotTalked,
      act: () => {
        if (lotTalked) return;
        audio.playVoiceBlip('lot');
        hud.choice = {
          prompt: '조카 롯과의 대화 (갈등의 중재)',
          options: [
            { text: '우리는 한 친족이니 다투지 말자. 네가 원하는 땅을 먼저 택하거라.' },
            { text: '하나님이 우리에게 주실 땅은 넉넉하니 넓은 가나안 들판을 둘러보자.' },
          ],
          selectedIndex: 0,
          onSelect: (idx: number) => {
            hud.choice = null;
            if (idx === 0) {
              hud.toast('lot-peace', null, '롯에게 먼저 선택권을 양보했습니다. 롯은 기름진 소돔을 택했습니다.');
            } else {
              hud.toast('lot-canaan', null, '롯과 함께 언덕 위를 둘러보며 평화를 약속했습니다.');
            }
            lotTalked = true;
            updateLotGoal();
          },
        };
      },
    });

    // 벧엘 바위 언덕 발치의 전망 자리 → 결별과 땅의 약속 장면 후 장 완료
    interactions.add({
      id: 'bethel_vista',
      pos: () => POS_BETHEL_VISTA,
      height: 1.8,
      r: 3.0,
      label: () => (lotTalked && !finished ? '벧엘 전망대에서 요단 들판 바라보기' : null),
      goal: () => lotTalked && !finished,
      act: () => {
        if (!lotTalked || finished) return;
        finishAfterScene(createLotPartingSteps(sceneCtx));
      },
    });
    return;
  }

  // ── 6장 · 싯딤 골짜기의 전쟁: 전장을 살펴 네 왕과 다섯 왕의 싸움을 목격 (창 14:5-12) ──
  if (chapter === 5) {
    hud.goalCategory = '제2권 · 약속의 땅';
    hud.goal = '싯딤 골짜기 왕들의 전쟁을 목격하자';
    hud.goalProgress = { current: 0, total: 1, label: '0/1' };
    hud.hint = null;

    interactions.add({
      id: 'siddim_battle_watch',
      pos: () => POS_SIDDIM_FIELD,
      height: 1.2,
      r: 2.8,
      label: () => (finished ? null : '싯딤 골짜기 전장 살펴보기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        particles.emit('impact_dust', 0, 0.5, -3, 15);
        finishAfterScene(createSiddimWarSteps(sceneCtx));
      },
    });
    return;
  }

  // ── 7장 · 롯 구출 전쟁: 호바 야간 기습 (창 14:13-16) ──
  if (chapter === 6) {
    let litTorch1 = false;
    let litTorch2 = false;
    let rescuedLot = false;

    const updateWarGoal = () => {
      hud.goalCategory = '제2권 · 롯 구출 작전';
      const litTorches = (litTorch1 ? 1 : 0) + (litTorch2 ? 1 : 0);
      if (litTorches < 2) {
        hud.goal = `적진 야영지 횃불 밝히기 (${litTorches}/2)`;
        hud.goalProgress = { current: litTorches, total: 3, label: `${litTorches}/3` };
        hud.hint = '어두운 적진 곳곳의 횃불을 밝혀 군사들을 지휘하자';
      } else {
        hud.goal = '사로잡힌 조카 롯 구출하기 (0/1)';
        hud.goalProgress = { current: rescuedLot ? 3 : 2, total: 3, label: rescuedLot ? '3/3' : '2/3' };
        hud.hint = '북쪽 적진 야영지 텐트 앞 롯을 만나자';
      }
    };

    updateWarGoal();

    // 횃불 인터랙션 1
    interactions.add({
      id: 'torch_1',
      pos: () => POS_TORCH_1,
      height: 1.5,
      r: 2.0,
      label: () => (litTorch1 ? null : '서쪽 횃불 피워올리기'),
      goal: () => !litTorch1,
      act: () => {
        if (litTorch1) return;
        litTorch1 = true;
        audio.playSfx('fire_ignite');
        particles.emit('fire_ember', -5, 1.8, 0, 20);
        hud.toast('torch-1', null, '서쪽 봉화에 불을 밝혀 아브람의 사병들에게 신호를 보냈습니다.');
        updateWarGoal();
      },
    });

    // 횃불 인터랙션 2
    interactions.add({
      id: 'torch_2',
      pos: () => POS_TORCH_2,
      height: 1.5,
      r: 2.0,
      label: () => (litTorch2 ? null : '동쪽 횃불 피워올리기'),
      goal: () => !litTorch2,
      act: () => {
        if (litTorch2) return;
        litTorch2 = true;
        audio.playSfx('fire_ignite');
        particles.emit('fire_ember', 5, 1.8, 0, 20);
        hud.toast('torch-2', null, '동쪽 봉화에 불을 놓아 적진을 포위했습니다.');
        updateWarGoal();
      },
    });

    // 롯 구출 → 장 완료
    interactions.add({
      id: 'rescue_lot',
      pos: () => POS_RESCUE_LOT,
      height: 1.2,
      r: 2.8,
      label: () => (rescuedLot ? null : '조카 롯 구출하기'),
      goal: () => litTorch1 && litTorch2 && !rescuedLot,
      act: () => {
        if (rescuedLot) return;
        const litTorches = (litTorch1 ? 1 : 0) + (litTorch2 ? 1 : 0);
        if (litTorches < 2) {
          hud.toast('need-torches', null, '먼저 야영지 좌우의 횃불을 모두 밝혀야 기습에 성공할 수 있습니다.');
          return;
        }
        rescuedLot = true;
        audio.playVoiceBlip('lot');
        hud.unlockCodex('hobah_night_raid');
        hud.toast('lot-rescued', null, '조카 롯과 포로들을 무사히 구출했습니다!');
        particles.emit('glory_sparkles', 0, 1.2, -9, 30);
        updateWarGoal();
        finishAfterToast();
      },
    });
    return;
  }

  // ── 8장 · 멜기세덱의 축복: 떡과 포도주, 십일조, 소돔 왕의 제안 거절 (창 14:17-24) ──
  if (chapter === 7) {
    hud.goalCategory = '제2권 · 약속의 땅';
    hud.goal = '살렘 왕 멜기세덱의 축복을 받고 십일조를 드리자';
    hud.goalProgress = { current: 0, total: 1, label: '0/1' };
    hud.hint = '남쪽 석조 단상 위의 멜기세덱에게 다가가자';

    interactions.add({
      id: 'melchizedek_altar',
      pos: () => POS_MELCHIZEDEK,
      height: 1.2,
      r: 2.5,
      label: () => (finished ? null : '멜기세덱의 떡과 포도주 축복 받기'),
      goal: () => !finished,
      act: () => {
        if (finished) return;
        finished = true;
        audio.playVoiceBlip('melchizedek');
        cutscene.play(createMelchizedekSteps(sceneCtx), () => {
          // 소돔 왕의 제안을 거절하는 일(창 14:21-24)까지가 이 장이다
          cutscene.play(createShieldRewardSteps(sceneCtx), () => onBook2Complete());
        });
      },
    });
  }
}

/**
 * 2권 장면별 액션을 건다. 장(chapterIndex)마다 그 장의 행동만 건다 — 한 장이 같은 무대를 쓰는 뒷장의 사건을 미리 끝내지 않게.
 * 직접 쓴 장면이 없는 장(src/data/staging.json)은 들어올 때 연출 장면을 먼저 재생한다.
 * (장 번호는 wireChapterActions 가 chapterIndex 로 명시해서 넘긴다. 없으면 그 무대를 쓰는 첫 장)
 */
export function setupBook2Actions(ctx: Book2ActionContext): void {
  const chapter = ctx.chapterIndex;
  const stageId = ctx.stageId;
  setupBook2ActionsCore(ctx);
  playChapterStaging(ctx.sceneCtx, ctx.cutscene, 2, chapter, stageId, ctx.getPick);
}
