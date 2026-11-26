import type { GetPick, SetPick } from './pickTypes';
import type { Interactions } from '../interaction';
import type { Hud } from '../../ui/hud';
import type { AudioManager } from '../../audio/audioManager';
import type { Cutscene, Step } from '../cutscene/cutscene';
import { addBeatLoop, type Beat } from './beatLoop';
import { after } from '../../game/timers';
import {
  createNimrodTrialSteps,
  createFurnaceMiracleSteps,
  createUrDepartureSteps,
  type SceneContext,
} from '../scenes/book1/book1Scenes';

interface Plan {
  stage: string;
  goalTitle: string;
  beats: Beat[];
  finishLabel: string;
  fx: number;
  fz: number;
  /** 마무리 지점을 누르면 재생할 그 장의 절정 장면 (없으면 곧바로 장을 끝낸다) */
  finale?: (c: SceneContext) => Step[];
  /** 절정 장면이 끝난 뒤 띄울 대사 (읽을 틈을 두고 장을 끝낸다) */
  afterFinale?: string;
}

/** 절정 장면 뒤 대사를 읽을 틈 */
const AFTER_FINALE_MS = 2600;

const furnaceLead = (pick: (id: string) => string | undefined): string => {
  const t = pick('palace_answer');
  if (t === '담대히 선포') return '궁정에서 담대히 선포했던 아브람의 입술은 불 앞에서도 떨리지 않았다. ';
  if (t === '침묵으로 맞섬') return '궁정에서 침묵으로 맞섰던 아브람은 이번에도 말없이 불길을 마주했다. ';
  return '';
};

// 좌표는 각 무대 시작 위치(우르 공방 0,3.2 · 우르 궁정 0,7.5 · 풀무불 0,2 · 하란 0,3 · 에서 진영 0,10) 가까이에 둔다 — 길이 막힌 곳에 두지 않기 위해
// 장(0부터) → 단계형 루프. 공방 세 장(3 우상 공방 · 4 첫 부르심 · 5 도끼)은 book1Actions 가 직접 건다
export const BOOK1_BEAT_PLANS: Readonly<Record<number, Plan>> = {
  0: {
    stage: 'ur_workshop',
    goalTitle: '아라랏 산 노아의 방주와 태고의 언약을 묵상하자',
    beats: [
      { id: 'prologue_ark', x: 0, z: 6, label: '방주 이야기 떠올리기', goalItem: '방주 이야기 떠올리기', toast: '물이 땅에서 걷히고, 방주가 아라랏 산 위에 머물렀다.' },
      { id: 'prologue_shem', x: 3, z: 4, label: '셈의 축복 되새기기', goalItem: '셈의 축복 되새기기', voice: 'abraham', toast: '아브라함은 바로 그 거룩한 축복을 받은 맏아들 셈의 계보를 잇는 믿음의 자손이었다.' },
    ],
    finishLabel: '기도를 마치고 다음 이야기로 가기', fx: 0, fz: 3,
  },
  1: {
    stage: 'ur_workshop',
    goalTitle: '시날 평지 바벨탑과 니므롯 제국의 오만을 바라보자',
    beats: [
      { id: 'babel_ziggurat', x: -3, z: 5, label: '멀리 솟은 지구라트 바라보기', goalItem: '멀리 솟은 지구라트 바라보기', toast: '전해오는 이야기에 따르면, 니므롯은 짐승에게 쫓기던 사람들을 구해 낸 뒤로 그들의 우두머리가 되었고, 모인 무리를 이끌고 시날 평지에 탑을 올리기 시작했다.' },
      { id: 'babel_name', x: 3, z: 5, label: '바벨탑과 니므롯의 제국', goalItem: '바벨탑과 니므롯의 제국', toast: '그러므로 그 이름을 바벨이라 하였으니, 여호와께서 거기서 온 땅의 언어를 혼잡하게 하셨기 때문이다.' },
    ],
    finishLabel: '다음 이야기로', fx: 0, fz: 3,
  },
  2: {
    stage: 'ur_workshop',
    goalTitle: '제1장 · 바벨 이후 — 우르의 왕궁',
    beats: [
      { id: 'nimrod_statue', x: 0, z: 6, label: '골목에 선 왕의 형상 살펴보기', goalItem: '골목에 선 왕의 형상 살펴보기', toast: '이 권의 우르 왕궁과 우상 파괴, 풀무불 이야기는 성경 바깥의 오랜 유대 전승을 바탕으로 각색하였다.' },
      { id: 'terah_charge', x: -2.5, z: 1.8, label: '아버지 데라와 대화', goalItem: '아버지 데라와 대화', voice: 'terah', toast: '데라는 니므롯의 군대 장관이었다.' },
    ],
    finishLabel: '다음 이야기로', fx: 0, fz: 3,
  },
  6: {
    stage: 'ur_palace',
    goalTitle: '니므롯 왕의 궁정에서 우상의 허망함을 변증하자',
    beats: [
      { id: 'palace_throne', x: 0, z: 4, label: '왕좌 앞에 서기', goalItem: '왕좌 앞에 서기', voice: 'abraham', toast: '니므롯: “내가 곧 하늘이다. 네가 섬긴다는 그분을 내 앞에 데려와 보아라.”' },
      { id: 'palace_idols', x: -4, z: 6, label: '부서진 우상을 가리키기', goalItem: '우상의 허망함 지적하기', voice: 'abraham', toast: '전해 오는 이야기에 따르면, 아브람은 “불은 물이 끄고 물은 구름이 지고 구름은 바람이 흩으니 바람이야말로 더 큰 것 아닙니까?” 하고 물었다고 한다.' },
      { id: 'palace_courtiers', x: -2, z: 2, label: '대신들의 수군거림 엿듣기', goalItem: '대신들의 수군거림 엿듣기', toast: '전해 오는 이야기에 따르면, 대신들은 “왕께서 하늘이라 하시니 누가 그 말씀을 거스르겠는가” 하고 수군거렸다고 한다.', voice: 'abraham' },
      { id: 'palace_answer', x: 4, z: 6, label: '왕의 노여움에 답하기', goalItem: '왕의 노여움에 답하기', voice: 'abraham', toast: '아브람: “내가 섬기는 분은 이 모든 것을 지으신 분입니다. 나는 우상에게 절하지 않겠습니다.”', choice: { prompt: '왕의 노여움 앞에서 아브람은 어떻게 답할까?', options: [{ text: '“왕이시여, 왕께서 옳으십니다.”', reply: '아브람은 입술을 떼려다 멈췄다. 거짓된 말로 목숨을 건진들 무엇하랴. 다시 생각해 보자.', ok: false }, { text: '“내가 섬기는 분은 이 모든 것을 지으신 분입니다.”', reply: '왕의 얼굴이 굳었다. 그러나 아브람은 물러서지 않았다.', ok: true, tag: '담대히 선포' }, { text: '아무 말 없이 왕의 눈을 똑바로 바라본다', reply: '침묵이 궁정을 짓눌렀다. 왕이 먼저 시선을 피했고, 대신들은 서로 눈치를 보았다.', ok: true, tag: '침묵으로 맞섬' }] } },
    ],
    finishLabel: '왕의 판결을 기다리며 다음 이야기로 가기', fx: 0, fz: 1,
    // 왕의 판결: 풀무불형 선고까지가 이 장 (풀무불 자체는 다음 장)
    finale: (c) => createNimrodTrialSteps(c),
  },
  7: {
    stage: 'ur_furnace',
    goalTitle: '칠 배나 뜨거운 풀무불 속에서 하나님의 영광을 바라보자',
    beats: [
      { id: 'furnace_heat', x: 0, z: 4, label: '풀무불의 열기 마주하기', goalItem: '풀무불의 열기 마주하기', voice: 'abraham', toast: '전해 오는 이야기에 따르면, 니므롯은 가마를 평소보다 일곱 배나 달구라 명했고 불길은 성벽 위까지 치솟았다고 한다.' },
      { id: 'furnace_pray', x: -3, z: 2, label: '불 앞에서 기도하기', goalItem: '불 앞에서 기도하기', voice: 'abraham', toast: '아브람은 눈을 감고 기도했다. 두려움 속에서도 입술은 한 분만 부르고 있었다.' },
      { id: 'furnace_crowd', x: -4, z: 5, label: '구경하는 무리를 바라보기', goalItem: '구경하는 무리 바라보기', toast: '전해 오는 이야기에 따르면, 구경하던 무리는 아브람이 타 죽기를 기다리며 숨을 죽였다고 한다.' },
      { id: 'furnace_bold', x: 2, z: 4, label: '불 앞에서 담대히 선포하기', goalItem: '불 앞에서 담대히 선포하기', voice: 'abraham', when: (pick) => pick('palace_answer') === '담대히 선포', toast: '아브람은 궁정에서처럼 불 앞에서도 큰 소리로 말했다. “내가 섬기는 분은 불보다 크십니다!” 구경꾼들 사이에서 웅성거림이 일었다.' },
      { id: 'furnace_calm', x: -2, z: 4, label: '말없이 불길을 응시하기', goalItem: '말없이 불길 응시하기', voice: 'abraham', when: (pick) => pick('palace_answer') === '침묵으로 맞섬', toast: '아브람은 궁정에서처럼 말없이 불길을 응시했다. 그 고요함이 오히려 구경꾼들의 입을 다물게 했다.' },
      // 결박된 채 가마 앞에 서는 데까지가 행동이고, 불 속의 일은 마무리 지점의 절정 장면(천사와 함께 거니는 아브람)이 보인다
      { id: 'furnace_walk', x: 3, z: 1, label: '결박된 채 가마 앞에 서기', goalItem: '결박된 채 가마 앞에 서기', voice: 'abraham', toast: (pick) => furnaceLead(pick) + '전해오는 이야기에 따르면, 니므롯은 가마를 평소보다 일곱 배나 달구라 명하고 아브람을 그 불 속에 던지려 했다.' },
    ],
    finishLabel: '불길 속으로 걸어 들어가기', fx: 0, fz: 0,
    finale: (c) => createFurnaceMiracleSteps(c),
    afterFinale: '전해 오는 이야기에 따르면, 불은 아브람을 묶은 줄만 태웠고 그는 상하지 않은 채 불 속에서 걸어 나왔다고 한다.',
  },
  8: {
    stage: 'ur_workshop',
    goalTitle: '제7장 · 밤중의 탈출',
    beats: [
      { id: 'escape_pack', x: 0, z: 6, label: '여행 봇짐 꾸리기', goalItem: '여행 봇짐 꾸리기', voice: 'abraham', toast: '우르를 떠난 넷은 데라, 아브람, 사래, 그리고 하란의 아들 롯이었다.' },
      { id: 'escape_terah', x: -2.5, z: 1.8, label: '아버지 데라와 대화', goalItem: '아버지 데라와 대화', voice: 'terah', toast: '그는 도망친 것이 아니라, 등을 돌린 것이었다.' },
    ],
    // 동쪽 성문 회랑 — 성문을 나서는 행렬 장면(창 11:31)으로 장을 맺는다
    finishLabel: '데라, 사래, 롯과 함께 하란으로 출발하기', fx: 22, fz: 3.5,
    finale: (c) => createUrDepartureSteps(c),
  },
  9: {
    stage: 'haran',
    goalTitle: '하란 오아시스에서 아버지 데라를 애도하고 새 소명을 품자',
    beats: [
      { id: 'haran_terah', x: -3, z: 5, label: '데라의 장막 앞에 서기', goalItem: '데라의 장막 앞에 서기', voice: 'abraham', toast: '데라는 하란에서 이백오 세에 세상을 떠났다. 아브람은 오래도록 아버지의 장막 앞에 서 있었다.' },
      { id: 'haran_oasis', x: 3, z: 4, label: '오아시스 물가에서 생각에 잠기기', goalItem: '물가에서 지난 날 돌아보기', voice: 'abraham', toast: '전해 오는 이야기에 따르면, 아브람은 우르에서 하란까지 걸어온 길과 아버지의 우상 가게에서 보낸 날들을 떠올렸다고 한다.' },
      { id: 'haran_call', x: 0, z: 0, label: '“너는 떠나라” 하시는 음성 듣기', goalItem: '새 소명의 음성 듣기', voice: 'abraham', toast: '여호와의 말씀: “너는 너의 본토 친척 아비의 집을 떠나 내가 네게 보여 줄 땅으로 가라.”' },
      { id: 'haran_depart', x: 3, z: 1, label: '가나안으로 떠날 채비 하기', goalItem: '가나안으로 떠날 채비 하기', toast: '아브람은 아내 사래와 조카 롯과 하란에서 모은 모든 소유와 사람들을 데리고 가나안 땅으로 떠날 채비를 하였다.', voice: 'abraham', choice: { prompt: '하란을 떠나기 전, 아브람은 무엇을 할까?', options: [{ text: '데라의 무덤 곁에 흙을 한 줌 올리고 떠난다', reply: '아브람은 아버지의 무덤에 흙 한 줌을 더 올리고 오래도록 서 있다가 길을 나섰다.', ok: true, tag: '아버지를 기리며' }, { text: '동이 트기 전에 서둘러 떠난다', reply: '아브람은 마음이 흔들리기 전에 일행을 일으켜 새벽길로 나섰다.', ok: true, tag: '새벽에 서둘러' }] } },
    ],
    finishLabel: '소명을 품고 다음 이야기로 가기', fx: 0, fz: 3,
  },
  10: {
    stage: 'ur_workshop',
    goalTitle: '제9장 · 아브라함의 장막',
    beats: [
      { id: 'tent_years', x: 0, z: 6, label: '아브라함의 지난 세월 헤아리기', goalItem: '아브라함의 지난 세월 헤아리기', toast: '하나님과 언약을 맺고, 이름을 아브라함으로 바꾸고, 마침내 늙어서 약속의 아들 이삭을 얻었다.' },
      { id: 'tent_story', x: 3, z: 4, label: '에서에게 우르의 옛이야기 들려주기', goalItem: '에서에게 우르의 옛이야기 들려주기', voice: 'abraham', toast: '그 이름이, 에서의 마음 깊이 새겨졌다.' },
    ],
    finishLabel: '다음 이야기로', fx: 0, fz: 3,
  },
  11: {
    stage: 'esau_camp',
    goalTitle: '제10장 · 들판',
    beats: [
      { id: 'esau_hide', x: -3, z: 8, label: '덤불 속에 몸을 숨기기', goalItem: '덤불 속에 몸을 숨기기', voice: 'esau', toast: '그는 덤불 속에 몸을 숨기고 숨을 죽였다.' },
      { id: 'esau_return', x: 0, z: 7, label: '사냥에서 지쳐 돌아오기', goalItem: '지친 몸으로 장막에 돌아오기', voice: 'esau', toast: '에서는 들에서 사냥하다 몹시 피곤하여 돌아왔다.' },
    ],
    finishLabel: '장막으로 돌아가 다음 이야기로 가기', fx: 0, fz: 4,
  },
  12: {
    stage: 'esau_camp',
    goalTitle: '지친 몸으로 장막에 돌아와 붉은 팥죽과 장자권의 결단을 마주하자',
    beats: [
      { id: 'esau_smell', x: 3, z: 5, label: '붉은 팥죽 냄새 맡기', goalItem: '붉은 팥죽 마주하기', voice: 'esau', toast: '에서: “내가 곤하니 그 붉은 것을 내게 먹이라.” 그래서 그의 이름을 에돔이라 하였다.' },
      { id: 'esau_oath', x: -3, z: 5, label: '야곱과 마주 앉기', goalItem: '장자권의 값을 마주하기', voice: 'esau', toast: '야곱: “오늘 내게 맹세하라.” 에서는 맹세하고 장자의 명분을 야곱에게 팔았다.' },
      { id: 'esau_eat', x: 0, z: 3, label: '팥죽을 먹고 일어나 떠나기', goalItem: '팥죽을 먹고 일어나 떠나기', toast: '성경: “에서가 먹고 마시고 일어나 갔으니 이같이 에서가 장자의 명분을 경홀히 여겼더라.”', voice: 'esau', choice: { prompt: '에서는 팥죽을 먹고 어떻게 할까?', options: [{ text: '말없이 일어나 장막을 나선다', reply: '에서는 곧 잊어버릴 일이라는 듯 장막을 나섰다. 장자의 명분이 얼마나 무거운지 그는 알지 못했다.', ok: true, tag: '아무렇지 않게 떠남' }, { text: '팥죽 한 그릇을 더 청한다', reply: '야곱은 말없이 한 그릇을 더 덜어 주었다. 에서는 먹고 마시고 일어나 갔다.', ok: true, tag: '한 그릇 더' }] } },
    ],
    finishLabel: '장막을 나서며 다음 이야기로 가기', fx: 0, fz: 10,
  },
};

/** 장의 단계형 루프가 거는 행동 id (마무리 지점 포함, 선택에 따라 생기는 단계도 포함) — 테스트·점검용 */
export function book1BeatIds(chapter: number): string[] {
  const plan = BOOK1_BEAT_PLANS[chapter];
  if (!plan) return [];
  const ids = plan.beats.map((b) => b.id);
  ids.push(`${plan.beats[plan.beats.length - 1].id}_end`);
  return ids;
}

/**
 * 1권 중 단계형 루프로 진행하는 장(프롤로그·니므롯·궁정·풀무불·탈출·하란·장막·들판·팥죽)에 루프를 건다. 걸었으면 true.
 * 장 번호와 무대가 표와 맞아야 건다. 마무리는 한 번만: 절정 장면이 있으면 그것을 재생한 뒤 장을 끝낸다.
 */
export function setupBook1Beats(d: {
  interactions: Interactions; hud: Hud; audio: AudioManager;
  stageId: string; chapterIndex: number; onComplete: () => void;
  getPick?: GetPick; setPick?: SetPick;
  /** 절정 장면 재생용 (없으면 장면 없이 곧바로 끝낸다) */
  cutscene?: Pick<Cutscene, 'play'>; sceneCtx?: SceneContext;
}): boolean {
  const plan = BOOK1_BEAT_PLANS[d.chapterIndex];
  if (!plan || plan.stage !== d.stageId) return false;
  d.interactions.clear();
  let finished = false;
  const complete = (): void => {
    if (finished) return;
    finished = true;
    const { finale, afterFinale } = plan;
    if (!finale || !d.cutscene || !d.sceneCtx) { d.onComplete(); return; }
    d.cutscene.play(finale(d.sceneCtx), () => {
      if (!afterFinale) { d.onComplete(); return; }
      d.hud.toast('book1_finale', null, afterFinale);
      after(() => d.onComplete(), AFTER_FINALE_MS);
    });
  };
  addBeatLoop({
    interactions: d.interactions, hud: d.hud, audio: d.audio,
    goalTitle: plan.goalTitle, beats: plan.beats,
    finishLabel: plan.finishLabel, finishX: plan.fx, finishZ: plan.fz, onComplete: complete,
    getPick: d.getPick, setPick: d.setPick,
  });
  return true;
}
