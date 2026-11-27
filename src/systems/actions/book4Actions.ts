import type { GetPick, SetPick } from './pickTypes';
import { addBeatLoop } from './beatLoop';
import type { Interactions } from '../interaction';
import { after } from '../../game/timers';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { ParticleManager } from '../../renderer/particles';
import type { Cutscene, Step } from '../cutscene/cutscene';
import type { SceneContext } from '../scenes/book1/book1Scenes';
import { playChapterStaging } from '../scenes/staging/chapterStaging';
import { getChapterContext } from '../story';
import {
  createIntercessionSteps,
  createSodomEscapeSteps,
  createAbrahamsDawnSteps,
  setSodomSaltPillarVisible,
} from '../scenes/book4/book4Scenes';

export interface Book4ActionContext {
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
  onBook4Complete: () => void;
}

// Module-level position buffers (zero per-frame allocations)
const POS_WELL_WASH = { x: 7, z: -5 };
const POS_HEARTH_BREAD = { x: -3, z: 3 };
const POS_DINING_TABLE = { x: 1.5, z: 0 };
// 여호와 앞에 섰던 곳 — 4장 새벽에 아브라함이 다시 서는 자리와 같다 (창 19:27)
const POS_INTERCESSION = { x: 4, z: -1 };
const POS_DAWN_OVERLOOK = { x: 4, z: -1 };

const POS_LOT_DOOR = { x: -3.4, z: 2 };
const POS_LOT_COURTYARD = { x: -5, z: 4 };
const POS_SODOM_GATE = { x: 0, z: -10 };
const POS_SALT_PILLAR_ESCAPE = { x: 6, z: 5 }; // 소금 기둥(8,7) 아래 탈출로 디딤 바위 앞

/**
 * 장마다 등록하는 행동 id (같은 권 안에서 장끼리 겹치지 않는다 — 장 진행 서명(loopSignature)이 장을 구분하도록).
 * 4장(그랄)의 갈래 단계(heal_ishmael·heal_lot)는 앞선 선택이 있을 때만 생긴다. 테스트가 이 표와 실제 등록을 대조한다.
 */
export const BOOK4_CHAPTER_IDS: ReadonlyArray<ReadonlyArray<string>> = [
  ['visitors_wash_feet', 'visitors_bake_bread', 'dining_table', 'intercession_spot'],
  ['sodom_gate_judgment'],
  ['lot_door', 'lot_courtyard_warn', 'sodom_city_gate', 'salt_pillar_escape'],
  ['mamre_dawn_overlook'],
  ['heal_dream', 'heal_return', 'heal_silver', 'heal_ishmael', 'heal_lot', 'heal_pray', 'heal_pray_end'],
];

/** 장 번호 없이 불린 경우(옛 호출·도구) 무대로 고르는 기본 장 */
const DEFAULT_CHAPTER_BY_STAGE: Readonly<Record<string, number>> = { mamre: 0, sodom: 2, beersheba: 4 };

/** 이 호출이 세울 장 번호 (무대가 그 장의 무대와 다르면 null → 아무것도 등록하지 않는다) */
export function book4ChapterFor(chapterIndex: number | undefined, stageId: string): number | null {
  const ch = chapterIndex ?? DEFAULT_CHAPTER_BY_STAGE[stageId];
  if (ch === undefined || ch < 0 || ch >= BOOK4_CHAPTER_IDS.length) return null;
  return getChapterContext(4, ch).stageId === stageId ? ch : null;
}

/** 자막 몇 줄을 보인 뒤 장을 마친다 (마지막 행동의 대사가 다음 장 로드에 지워지지 않게) */
function captionsThen(cutscene: Cutscene, lines: ReadonlyArray<string>, done: () => void): void {
  const steps: Step[] = [];
  for (let i = 0; i < lines.length; i++) steps.push({ caption: lines[i], hold: 5.2 });
  cutscene.play(steps, done);
}

// ── 1장: 마므레 세 나그네 (창 18:1-33) ──
function setupThreeVisitors(ctx: Book4ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, onBook4Complete } = ctx;
  let feetWashed = false;
  let breadBaked = false;
  let feastServed = false;
  let interceding = false;

  const updateMamreGoal = (): void => {
    hud.goalCategory = '제4권 · 마므레 세 나그네';
    if (!feetWashed) {
      hud.goal = '우물에서 시원한 물 길어 세 나그네 발 씻기기 (0/1)';
      hud.goalProgress = { current: 0, total: 4, label: '0/4' };
      hud.hint = '동북쪽 돌 우물가로 다가가 물을 긷자';
    } else if (!breadBaked) {
      hud.goal = '장막 화덕에서 고운 가루 세 스아로 떡 굽기 (0/1)';
      hud.goalProgress = { current: 1, total: 4, label: '1/4' };
      hud.hint = '서쪽 장막 앞 야외 화덕으로 다가가자';
    } else if (!feastServed) {
      hud.goal = '야외 평상에서 살진 송아지와 엉긴 젖 대접하기 (0/1)';
      hud.goalProgress = { current: 2, total: 4, label: '2/4' };
      hud.hint = '중앙 나무 그늘 오찬 탁자로 다가가자';
    } else {
      hud.goal = '소돔을 향한 중보 기도 드리기 (의인 열 명) (3/4)';
      hud.goalProgress = { current: 3, total: 4, label: '3/4' };
      hud.hint = '소돔이 내려다보이는 동남쪽 언덕 끝으로 가자';
    }
  };
  updateMamreGoal();

  interactions.add({
    id: 'visitors_wash_feet',
    pos: () => POS_WELL_WASH,
    height: 1.2,
    r: 2.4,
    label: () => (feetWashed ? null : '우물에서 세 나그네 발 씻길 물 긷기'),
    goal: () => !feetWashed,
    act: () => {
      if (feetWashed) return;
      feetWashed = true;
      audio.playSfx('water_draw');
      particles.emit('glory_sparkles', 7, 1.0, -5, 20);
      hud.toast('wash-feet', null, '우물에서 맑은 물을 길어 세 나그네의 발을 정성껏 씻겼습니다.');
      updateMamreGoal();
    },
  });

  interactions.add({
    id: 'visitors_bake_bread',
    pos: () => POS_HEARTH_BREAD,
    height: 1.2,
    r: 2.4,
    label: () => (breadBaked ? null : '장막 화덕에서 고운 가루 세 스아로 떡 굽기'),
    goal: () => feetWashed && !breadBaked,
    act: () => {
      if (!feetWashed) {
        hud.toast('wash-first', null, '먼저 우물에서 물을 길어 손님들의 발을 씻기십시오.');
        return;
      }
      if (breadBaked) return;
      breadBaked = true;
      audio.playSfx('meal_prepare');
      particles.emit('fire_ember', -3, 1.2, 3, 20);
      const cov = ctx.getPick ? ctx.getPick('sarah_tent') : undefined;
      hud.toast('bake-bread', null, cov === '할례 언약' ? "할례 언약으로 새 이름을 얻은 지 얼마 되지 않은 아브라함은 사라와 함께 고운 가루 세 스아로 갓 구운 따뜻한 떡을 준비했습니다." : cov === '이삭의 웃음' ? "이삭의 웃음 약속이 아직 귓가에 맴도는 가운데, 아브라함은 사라와 함께 고운 가루 세 스아로 갓 구운 따뜻한 떡을 준비했습니다." : cov === '이스마엘을 위한 간구' ? '이스마엘을 위해 간구하던 마음을 안고, 아브라함은 사라와 함께 고운 가루 세 스아로 갓 구운 따뜻한 떡을 준비했습니다.' : '사라와 함께 고운 가루 세 스아로 갓 구운 따뜻한 떡을 준비했습니다.');
      updateMamreGoal();
    },
  });

  // 세 나그네 장면은 장에 들어올 때(chapterRouter) 한 번만 재생한다 — 여기서는 약속의 말씀만 다시 들려준다
  interactions.add({
    id: 'dining_table',
    pos: () => POS_DINING_TABLE,
    height: 1.2,
    r: 2.5,
    label: () => (feastServed ? null : '세 나그네에게 살진 송아지 오찬 대접하기'),
    goal: () => breadBaked && !feastServed,
    act: () => {
      if (!breadBaked) {
        hud.toast('bread-first', null, '먼저 화덕에서 따뜻한 떡을 구워와야 합니다.');
        return;
      }
      if (feastServed) return;
      feastServed = true;
      audio.playSfx('feast_gathering');
      particles.emit('glory_sparkles', 1.5, 1.2, 0, 30);
      hud.unlockCodex('three_visitors');
      hud.toast('visitors-promise', null, '"내년 이맘때 내가 반드시 네게로 돌아오리니 네 아내 사라에게 아들이 있으리라!"', 0, 6);
      updateMamreGoal();
    },
  });

  // 의인 50 → 40·30 → 20·10 차례 중보. 고른 말마다 여호와의 대답이 다르다 (창 18:23-33)
  const ask = (prompt: string, a: string, b: string, replyA: string, replyB: string, key: string, next: () => void): void => {
    hud.choice = {
      prompt,
      options: [{ text: a }, { text: b }],
      selectedIndex: 0,
      onSelect: (idx: number) => {
        hud.choice = null;
        audio.playSfx('fx_divine_presence');
        hud.toast(key, null, idx === 1 ? replyB : replyA, 0, 6);
        next();
      },
    };
  };

  interactions.add({
    id: 'intercession_spot',
    pos: () => POS_INTERCESSION,
    height: 1.4,
    r: 2.8,
    label: () => (interceding ? null : feastServed ? '소돔을 향한 중보 기도 드리기 (의인 10명)' : '오찬 대접 후 중보 기도로 나아가기'),
    goal: () => feastServed && !interceding,
    act: () => {
      if (!feastServed) {
        hud.toast('serve-first', null, '먼저 세 나그네에게 오찬을 극진히 대접하십시오.');
        return;
      }
      if (interceding) return;
      interceding = true;
      audio.playVoiceBlip('abraham');
      ask('소돔을 향한 중보 기도 (1단계: 의인 50명)',
        '의인 50명이 있으면 그 성을 용서하시겠습니까?',
        '의인을 악인과 함께 멸하심은 부당하나이다.',
        '여호와: “소돔에서 의인 50명을 찾으면 온 지역을 용서하리라.”',
        '아브라함: “세상을 심판하시는 이가 정의를 행하실 것이 아니니이까?” 여호와: “의인 50명을 찾으면 그들을 위하여 온 지역을 용서하리라.”',
        'intercede-50',
        () => after(() => ask('소돔을 향한 중보 기도 (2단계: 의인 40명~30명)',
          '티끌 같은 내가 감히 주께 아뢰나이다. 40명이면 어찌하시겠습니까?',
          '거기서 30명을 찾으시면 어찌하시겠습니까?',
          '여호와: “40명으로 말미암아도 멸하지 아니하리라.”',
          '여호와: “거기서 30명을 찾으면 그리하지 아니하리라.”',
          'intercede-30',
          () => after(() => ask('소돔을 향한 중보 기도 (3단계: 의인 20명~10명)',
            '주여 노하지 마옵소서. 이번 한 번만 더... 10명이면 어찌하시겠습니까?',
            '의인 10명으로 말미암아 소돔을 구원하소서.',
            '여호와: “내가 10명으로 말미암아도 멸하지 아니하리라.”',
            '여호와: “내가 10명으로 말미암아도 멸하지 아니하리라.” 여호와께서 말씀을 마치시고 가시니, 아브라함도 자기 곳으로 돌아갔다.',
            'intercede-10',
            () => {
              audio.playSfx('fx_test_release');
              hud.unlockCodex('ten_righteous');
              cutscene.play(createIntercessionSteps(sceneCtx), () => onBook4Complete());
            }), 1200)), 1200));
    },
  });
}

// ── 2장: 소돔의 법 (창 19:1 배경 · 겔 16:49, 재판관·침상은 전해 오는 이야기) ──
function setupSodomLaws(ctx: Book4ActionContext): void {
  const { interactions, hud, audio, cutscene, onBook4Complete } = ctx;
  let seen = false;
  hud.goalCategory = '제4권 · 소돔의 불';
  hud.goal = '소돔 성문 앞에서 악한 법의 현실을 마주하자\n☐ 소돔 성문 재판석 살피기';
  hud.goalProgress = { current: 0, total: 1, label: '0/1' };
  hud.hint = null;
  interactions.add({
    id: 'sodom_gate_judgment',
    pos: () => POS_SODOM_GATE,
    height: 1.4,
    r: 3.0,
    label: () => (seen ? null : '소돔 성문 재판석 살피기'),
    goal: () => !seen,
    act: () => {
      if (seen) return;
      seen = true;
      audio.playVoiceBlip('lot');
      hud.goalProgress = { current: 1, total: 1, label: '1/1' };
      captionsThen(cutscene, [
        '소돔에는 법이 있었다 — 그러나 그 법은 지키기 위한 것이 아니라, 나그네를 쫓기 위한 것이었다.',
        '전해오는 이야기는 이 성의 재판관들 이름까지 전한다 —',
        '"거짓 재판관", "악한 자", "거짓 증인", "굽게 하는 자" — 이름부터가 그들의 하는 일이었다.',
      ], () => onBook4Complete());
    },
  });
}

// ── 3장: 소돔의 멸망 (창 19:1-26, 롯 시점) ──
function setupSodomFall(ctx: Book4ActionContext): void {
  const { interactions, hud, audio, particles, cutscene, sceneCtx, onBook4Complete } = ctx;
  let defendedDoor = false;
  let familyWarned = false;
  let escapedGate = false;
  let fled = false;

  const updateSodomGoal = (): void => {
    hud.goalCategory = '제4권 · 소돔 탈출';
    if (!defendedDoor) {
      hud.goal = '가옥 문 앞 폭도들 막아서기 (0/1)';
      hud.goalProgress = { current: 0, total: 4, label: '0/4' };
      hud.hint = '남서쪽 롯의 가옥 문 앞으로 다가가자';
    } else if (!familyWarned) {
      hud.goal = '안뜰에서 가족과 사위들에게 대피 경고하기 (0/1)';
      hud.goalProgress = { current: 1, total: 4, label: '1/4' };
      hud.hint = '가옥 안뜰로 들어가 가족들에게 위험을 알리자';
    } else if (!escapedGate) {
      hud.goal = '천사의 손에 이끌려 성문 밖으로 급히 대피하기 (0/1)';
      hud.goalProgress = { current: 2, total: 4, label: '2/4' };
      hud.hint = '북쪽 소돔 거대 성문 아치 통로로 달려가자';
    } else {
      hud.goal = '소알을 향해 언덕길 탈출하기 (돌아보지 말라!) (3/4)';
      hud.goalProgress = { current: 3, total: 4, label: '3/4' };
      hud.hint = '성문 밖 남동쪽 탈출로를 향해 전력 질주(Shift)하자';
    }
  };
  updateSodomGoal();

  // 폭도·천사 장면은 장에 들어올 때(chapterRouter) 한 번 재생된다 — 문 앞에서는 결과만 알린다
  interactions.add({
    id: 'lot_door',
    pos: () => POS_LOT_DOOR,
    height: 1.2,
    r: 2.5,
    label: () => (defendedDoor ? null : '가옥 문 앞 폭도들 막아서기'),
    goal: () => !defendedDoor,
    act: () => {
      if (defendedDoor) return;
      defendedDoor = true;
      audio.playSfx('door_pounding');
      particles.emit('glory_sparkles', -3.4, 1.5, 2, 25);
      hud.toast('blind-mob', null, '천사들이 손을 내밀어 롯을 들이고 문밖의 폭도들을 눈멀게 하였습니다!');
      updateSodomGoal();
    },
  });

  interactions.add({
    id: 'lot_courtyard_warn',
    pos: () => POS_LOT_COURTYARD,
    height: 1.2,
    r: 2.4,
    label: () => (familyWarned ? null : '가족과 사위들에게 속히 떠나라 경고하기'),
    goal: () => defendedDoor && !familyWarned,
    act: () => {
      if (!defendedDoor) {
        hud.toast('door-first', null, '먼저 문밖의 폭도들을 막아야 합니다.');
        return;
      }
      if (familyWarned) return;
      familyWarned = true;
      audio.playVoiceBlip('lot');
      hud.toast('lot-warn', null, '“일어나 이곳을 떠나라! 여호와께서 이 성을 멸하실 것이다!” 사위들은 농담으로 여겼습니다.');
      updateSodomGoal();
    },
  });

  interactions.add({
    id: 'sodom_city_gate',
    pos: () => POS_SODOM_GATE,
    height: 1.4,
    r: 3.0,
    label: () => (escapedGate ? null : '천사의 손을 잡고 성문 밖으로 대피하기'),
    goal: () => familyWarned && !escapedGate,
    act: () => {
      if (!familyWarned) {
        hud.toast('warn-first', null, '먼저 가족들에게 성의 멸망을 경고해야 합니다.');
        return;
      }
      if (escapedGate) return;
      escapedGate = true;
      audio.playSfx('fx_angel_warning');
      particles.emit('glory_sparkles', 0, 2.0, -10, 30);
      hud.toast('angels-lead', null, '천사들이 롯과 가족의 손을 잡고 성 밖으로 이끌어 내었습니다!');
      updateSodomGoal();
    },
  });

  // 유황불과 소금 기둥은 이 장면에서야 나타난다 (createSodomEscapeSteps 가 소금 기둥을 드러낸다)
  interactions.add({
    id: 'salt_pillar_escape',
    pos: () => POS_SALT_PILLAR_ESCAPE,
    height: 1.6,
    r: 3.0,
    label: () => (fled ? null : escapedGate ? '소알을 향해 언덕길 탈출하기' : '성문 밖으로 나온 뒤 탈출하기'),
    goal: () => escapedGate && !fled,
    act: () => {
      if (!escapedGate) {
        hud.toast('gate-first', null, '먼저 천사의 인도로 성문 밖으로 피해야 합니다.');
        return;
      }
      if (fled) return;
      fled = true;
      audio.playSfx('brimstone_fall');
      particles.emit('fire_ember', 6, 2.5, 5, 30);
      hud.unlockCodex('sodom_escape');
      hud.unlockCodex('pillar_of_salt');
      cutscene.play(createSodomEscapeSteps(sceneCtx), () => onBook4Complete());
    },
  });
}

// ── 4장: 아브라함의 새벽 (창 19:27-29) ──
function setupAbrahamsDawn(ctx: Book4ActionContext): void {
  const { interactions, hud, audio, cutscene, sceneCtx, onBook4Complete } = ctx;
  let looked = false;
  hud.goalCategory = '제4권 · 소돔의 불';
  hud.goal = `${getChapterContext(4, 3).defaultGoal}\n☐ 새벽 언덕에서 소돔 쪽 바라보기`;
  hud.goalProgress = { current: 0, total: 1, label: '0/1' };
  hud.hint = null;
  interactions.add({
    id: 'mamre_dawn_overlook',
    pos: () => POS_DAWN_OVERLOOK,
    height: 1.4,
    r: 2.8,
    label: () => (looked ? null : '새벽 언덕에서 소돔 쪽 바라보기'),
    goal: () => !looked,
    act: () => {
      if (looked) return;
      looked = true;
      audio.playVoiceBlip('abraham');
      hud.goalProgress = { current: 1, total: 1, label: '1/1' };
      cutscene.play(createAbrahamsDawnSteps(sceneCtx), () => onBook4Complete());
    },
  });
}

// ── 5장: 아비멜렉과 사라 (창 20:1-18) — 단계형 짧은 루프 ──
function setupGerarHealing(ctx: Book4ActionContext): void {
  const { interactions, hud, audio } = ctx;
  let finished = false;
  addBeatLoop({
    interactions, hud, audio, goalTitle: "그랄 왕 아비멜렉을 위해 치유의 기도를 드리자",
    beats: [
    { id: "heal_dream", x: -6, z: -4, label: "아비멜렉의 꿈 이야기를 듣기", toast: "하나님이 꿈에 아비멜렉에게 이르셨다: “네가 데려온 여인은 남의 아내이니 너는 죽으리라.”", goalItem: "아비멜렉의 꿈 이야기 듣기" },
    { id: "heal_return", x: 0, z: 0, label: "사라를 돌려보내는 행렬 맞이하기", toast: "아비멜렉이 양과 소와 종들을 아브라함에게 주고 사라를 돌려보내며 “내 땅이 네 앞에 있으니 네 소견에 좋은 대로 거하라” 했다.", goalItem: "사라를 돌려받기", voice: "abraham" },
    { id: "heal_silver", x: 0, z: -4, label: "은 천 개의 변명을 듣기", toast: "아비멜렉이 사라에게 말했다. “내가 네 오라비에게 은 천 개를 주었으니 이는 네 모든 일에 대한 변명이 되리라.”", goalItem: "은 천 개의 변명 듣기" },
    { id: "heal_ishmael", x: -4, z: 3, label: "활을 가르쳐 준 이스마엘의 안부 묻기", toast: "활쏘기를 가르쳐 준 소년 이스마엘의 소식이 그랄 사람들 입에서 전해진다. 광야에서 활 쏘는 사람으로 자라고 있다고 한다. 아브라함의 기도에 그 이름이 하나 더 실렸다.", goalItem: "이스마엘의 안부 묻기", voice: "abraham", when: (pick) => pick("archery_target") === "활을 가르침" },
    { id: "heal_lot", x: 6, z: 0, label: "소돔에서 온 나그네에게 롯의 소식 묻기", toast: "롯을 염려하던 아브라함은 소돔을 오가는 나그네에게 그의 소식을 물었다. 이 기도는 아비멜렉의 집만이 아니라 롯의 집을 위한 기도도 되었다.", goalItem: "롯의 소식 묻기", when: (pick) => pick("war_envoy") === "롯을 염려함" },
    { id: "heal_pray", x: -2, z: -8, label: "아비멜렉의 집을 위해 기도하기", toast: "아브라함이 하나님께 기도하니 하나님이 아비멜렉과 그 아내와 여종들을 고치사 그들이 다시 출산하게 하셨다.", goalItem: "아비멜렉의 집을 위해 기도하기", voice: "abraham", choice: { prompt: "아비멜렉의 집 앞에서 아브라함은 무엇을 구할까?", options: [{ text: "그가 사라를 데려간 일을 따져 묻는다", reply: "아브라함은 분한 마음을 누르고 고개를 저었다. 하나님은 그에게 다른 일을 하라 하셨다.", ok: false }, { text: "하나님께 아비멜렉의 집을 고쳐 달라 기도한다", reply: "아브라함이 기도하자 하나님이 아비멜렉의 집을 고치셨다.", ok: true }] } },
    ],
    finishLabel: "기도를 마치고 다음 이야기로 가기", finishX: 10, finishZ: -10,
    // 마무리 지점은 라벨이 남으므로, 장 완료는 한 번만 부른다
    onComplete: () => { if (finished) return; finished = true; ctx.onBook4Complete(); },
    getPick: ctx.getPick, setPick: ctx.setPick,
  });
}

const CHAPTER_SETUP: ReadonlyArray<(ctx: Book4ActionContext) => void> = [
  setupThreeVisitors,
  setupSodomLaws,
  setupSodomFall,
  setupAbrahamsDawn,
  setupGerarHealing,
];

function setupBook4ActionsCore(ctx: Book4ActionContext): void {
  ctx.interactions.clear();
  const ch = book4ChapterFor(ctx.chapterIndex, ctx.stageId);
  if (ch === null) return;
  // 소돔의 소금 기둥은 멸망 장면 전까지 숨긴다 (2·3장 모두 소돔 무대)
  if (ctx.stageId === 'sodom') setSodomSaltPillarVisible(ctx.sceneCtx, false);
  CHAPTER_SETUP[ch](ctx);
}

/**
 * 4권 장별 액션을 건다 — 지금 장(chapterIndex)의 행동만 등록한다. 직접 쓴 장면이 없는 장(src/data/staging.json)은
 * 들어올 때 연출 장면을 먼저 재생한다. (장 번호는 wireChapterActions 가 chapterIndex 로 명시해서 넘긴다)
 */
export function setupBook4Actions(ctx: Book4ActionContext): void {
  const chapter = ctx.chapterIndex;
  const stageId = ctx.stageId;
  setupBook4ActionsCore(ctx);
  playChapterStaging(ctx.sceneCtx, ctx.cutscene, 4, chapter, stageId, ctx.getPick);
}
