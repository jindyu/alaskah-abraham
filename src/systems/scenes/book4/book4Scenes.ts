import * as THREE from 'three';
import type { Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../book1/book1Scenes';
import { Actor } from '../../../entities/actor';
import { setSodomDestructionVisible } from '../../../world/stages/sodom';

/** 소돔 무대의 소금 기둥(롯의 아내)을 보이거나 숨긴다 — 멸망 장면 전까지는 숨겨 둔다. 소돔 무대가 아니면 아무 일도 없다 */
export function setSodomSaltPillarVisible(c: SceneContext, visible: boolean): void {
  const details = c.stageManager?.stage?.sodomDetails;
  if (details) details.saltPillar.visible = visible;
}

/** 1. 마므레 세 나그네 영접과 오찬 */
export function createThreeVisitorsSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.unlockCodex('three_visitors');
      c.hud.cinematicTitle = '제4권 · 소돔의 불\n마므레 세 나그네 영접';
      c.renderer.setTilt(24);
      c.setCameraFocus(1.5, 1.2, 0);
      c.player.root.position.set(1.5, 0, 2);
      c.player.face(Math.PI);
      c.audio.playBgm('bgm_divine_call');
      if (c.beam) {
        c.beam.at(1.5, 0);
        c.beam.strength = 1.6;
      }
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '날이 뜨거울 때에 아브라함이 장막 문에 앉았다가 눈을 들어보니 세 사람이 맞은편에 섰다.', hold: 4.8, voice: { chapter: '01_three_visitors', role: 'narrator', text: '대낮에 그가 장막 문에 앉았다가, 눈을 들어 본즉 사람 셋이 서 있었다.' } },
    { caption: '즉시 달려나가 몸을 땅에 굽히며 청하되, "내 주여 내가 주께 은혜를 입었사오면 종을 떠나 지나가지 마옵소서!"', hold: 5.2, voice: { chapter: '01_three_visitors', role: 'abraham', text: '내 주여, 내가 주께 은혜를 입었사오면,' } },
    { caption: '아브라함: "발을 씻으시고 나무 아래서 쉬소서. 내가 떡을 조금 가져오리니 마음을 상쾌하게 하신 후에 지나가소서."', style: 'voice', speaker: '아브라함', hold: 5.0, voice: { chapter: '01_three_visitors', role: 'abraham', text: '원하건대 종을 떠나 지나가지 마시옵고 잠시 쉬어 가소서.' } },
    { caption: '발 씻을 물을 드리고, 사라가 구운 고운 떡과 기름진 송아지 고기, 엉긴 젖을 나무 아래 정성껏 차려 올렸다.', hold: 5.0, voice: { chapter: '01_three_visitors', role: 'narrator', text: '아브라함이 엉긴 젖과 우유와 하인이 요리한 송아지를 가져다가 그들 앞에 차려 놓고 나무 아래에 모셔 서매 그들이 먹으니라.' } },
    { caption: '"내년 이맘때 내가 반드시 네게로 돌아오리니 네 아내 사라에게 아들이 있으리라!"', style: 'voice', speaker: '여호와', hold: 5.0, voice: { chapter: '01_three_visitors', role: 'narrator', text: '내년 이맘때 내가 반드시 네게로 돌아오리니 네 아내 사라에게 아들이 있으리라', path: 'audio/voice/ko/abraham_4/01_three_visitors/visitor_0790330e82dc6367.ogg' } },
    { do: () => {
      if (c.beam) c.beam.strength = 0;
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
      // 목표 패널은 이 장의 액션 루프(book4Actions)가 정한 그대로 둔다 (진입 장면이 덮어쓰지 않는다)
    } },
  ];
}

/** 2. 의인 열 명을 위한 중보 기도 */
export function createIntercessionSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.unlockCodex('ten_righteous');
      c.hud.cinematicTitle = '의인 열 명의 중보\n소돔을 내려다보는 언덕';
      c.audio.playBgm('bgm_tension');
    } },
    { wait: 0.8 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '아브라함이 주 앞에 서서 간구하되, "주께서 의인을 악인과 함께 멸하려 하시나이까?"', hold: 5.0, voice: { chapter: '02_the_laws_of_sodom', role: 'abraham', text: '주께서 의인을 악인과 함께 멸하려 하시나이까', path: 'audio/voice/ko/abraham_4/01_three_visitors/abraham_977d83328f9bab9e.ogg' } },
    { caption: '"그 성중에 의인 오십 명이 있을지라도 그곳을 용서하지 아니하시리이까?"', hold: 4.5, voice: { chapter: '02_the_laws_of_sodom', role: 'abraham', text: '그 중에 의인 오십 명이 있을지라도 주께서 그 곳을 멸하시고', path: 'audio/voice/ko/abraham_4/01_three_visitors/abraham_079e8299c8b3790a.ogg' } },
    { caption: '오십 명에서 시작하여 마흔다섯, 마흔, 서른, 스물... 마침내 열 명까지.', hold: 4.5, voice: { chapter: '02_the_laws_of_sodom', role: 'narrator', text: '내가 오십 명으로 말미암아 멸하지 아니하리라', path: 'audio/voice/ko/abraham_4/01_three_visitors/narrator_a9a897e73ba8fc02.ogg' } },
    { caption: '아브라함: "티끌이나 재와 같은 저이나 감히 주께 아뢰나이다. 거기서 십 명을 찾으시면 어찌하시려 하나이까?"', style: 'voice', speaker: '아브라함', hold: 5.2, voice: { chapter: '02_the_laws_of_sodom', role: 'abraham', text: '나는 티끌이나 재와 같사오나 감히 주께 아뢰나이다' } },
    { caption: '"내가 의인 열 명으로 말미암아도 멸하지 아니하리라!" 하나님의 긍휼 어린 응답.', style: 'voice', speaker: '여호와', hold: 5.0, voice: { chapter: '02_the_laws_of_sodom', role: 'narrator', text: '내가 십 명으로 말미암아도 멸하지 아니하리라', path: 'audio/voice/ko/abraham_4/01_three_visitors/visitor_0253127c516886c7.ogg' } },
    { do: () => {
      c.hud.cinematicTitle = null;
    } },
  ];
}

/** 3. 소돔의 죄악과 롯 가옥의 폭도들 (롯 시점) */
export function createSodomRiotSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.cinematicTitle = '소돔의 죄악\n성문과 롯의 가옥';
      c.renderer.setTilt(30);
      c.setCameraFocus(-3.4, 1.5, 2);
      c.player.root.position.set(-2.5, 0, 2);
      c.audio.playBgm('bgm_danger_pursuit');
    } },
    { wait: 0.8 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '저녁때에 두 천사가 소돔에 이르니, 성문에 앉아 있던 롯이 보고 일어나 영접하여 집으로 들였다.', hold: 5.0, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '두 천사가 저녁 때 소돔에 이르니, 롯이 성문에 앉았다가 그들을 보고 일어나 영접하며' } },
    { caption: '밤이 깊자 소돔 백성들이 노소를 막론하고 몰려와 롯의 집을 에워싸고 문을 부수려 했다!', hold: 4.8, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '그 성 백성이 롯의 집을 에워싸고 나그네를 내놓으라 협박하였다.' } },
    { caption: '천사: "이 성에 네게 속한 자가 또 있느냐? 성 밖으로 이끌어 내라! 우리가 이곳을 멸하려 하노라!"', style: 'voice', speaker: '천사', hold: 5.2, voice: { chapter: '03_fall_of_sodom', role: 'visitor1', text: '이 성에 네게 속한 자가 또 있느냐? 성 밖으로 이끌어 내라.' } },
    { caption: '두 천사가 손을 내밀어 롯을 집으로 끌어들이고, 문밖의 무리를 쳐서 눈을 어둡게 하니 문을 찾지 못했다.', hold: 5.2, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '문 밖의 무리를 대소를 막론하고 그 눈을 어둡게 하니 그들이 문을 찾느라고 헤매었더라' } },
    { do: () => {
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
      // 목표 패널은 이 장의 액션 루프(book4Actions)가 정한 그대로 둔다
    } },
  ];
}

/** 4. 소돔의 멸망과 소금 기둥 */
export function createSodomEscapeSteps(c: SceneContext): Step[] {
  const cutsceneActors: Actor[] = [];
  let cutsceneGroup: THREE.Group | null = null;
  let angelActor: Actor | null = null;
  let lotActor: Actor | null = null;
  let wifeActor: Actor | null = null;
  let daughter1: Actor | null = null;
  let daughter2: Actor | null = null;
  let lastWalkP = 0;
  let lastDustP = -1;
  let lastRainP = -1;
  let midExplosionDone = false;

  const cleanupActors = () => {
    if (cutsceneGroup) {
      cutsceneGroup.parent?.remove(cutsceneGroup);
      cutsceneGroup = null;
    }
    for (let i = 0; i < cutsceneActors.length; i++) {
      cutsceneActors[i].dispose();
    }
    cutsceneActors.length = 0;
    angelActor = null;
    lotActor = null;
    wifeActor = null;
    daughter1 = null;
    daughter2 = null;
    c.player.root.visible = true;
  };

  return [
    { do: () => {
      cleanupActors();
      c.hud.unlockCodex('sodom_escape');
      c.hud.unlockCodex('pillar_of_salt');
      c.hud.cinematicTitle = '소돔의 멸망\n하늘의 유황불과 소금기둥';
      c.renderer.setTilt(24);
      c.setCameraFocus(-0.2, 1.4, -2.5);
      c.audio.playBgm('bgm_judgment_fire');
      c.audio.playSfx('fx_angel_warning');
      c.player.root.visible = false;

      cutsceneGroup = new THREE.Group();
      angelActor = new Actor('sodom_escape_angel', 'angel');
      lotActor = new Actor('sodom_escape_lot', 'lot');
      wifeActor = new Actor('sodom_escape_wife', 'lots_wife');
      daughter1 = new Actor('sodom_escape_d1', 'citizen');
      daughter2 = new Actor('sodom_escape_d2', 'citizen');

      angelActor.root.position.set(0.2, 0, -2.6);
      lotActor.root.position.set(-0.3, 0, -1.2);
      wifeActor.root.position.set(0.7, 0, -0.4);
      daughter1.root.position.set(-0.9, 0, -0.2);
      daughter2.root.position.set(0.2, 0, 0.4);

      cutsceneActors.push(angelActor, lotActor, wifeActor, daughter1, daughter2);
      for (let i = 0; i < cutsceneActors.length; i++) {
        cutsceneActors[i].face(Math.PI);
        cutsceneGroup.add(cutsceneActors[i].root);
      }

      const host = c.stageManager?.stage?.root ?? c.scene;
      host?.add(cutsceneGroup);
      lastWalkP = 0;
      lastDustP = -1;
      lastRainP = -1;
      midExplosionDone = false;
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { animate: 2.6, frame: (p: number) => {
      const dt = Math.max(0, (p - lastWalkP) * 2.6);
      lastWalkP = p;
      const moving = p < 1;

      if (angelActor) {
        angelActor.root.position.set(0.2 - 0.1 * p, 0, -2.6 - 7.6 * p);
        angelActor.updateAnimation(dt, moving);
      }
      if (lotActor) {
        lotActor.root.position.set(-0.3 + 0.1 * p, 0, -1.2 - 7.6 * p);
        lotActor.updateAnimation(dt, moving);
      }
      if (daughter1) {
        daughter1.root.position.set(-0.9 + 0.3 * p, 0, -0.2 - 7.6 * p);
        daughter1.updateAnimation(dt, moving);
      }
      if (daughter2) {
        daughter2.root.position.set(0.2 + 0.1 * p, 0, 0.4 - 7.6 * p);
        daughter2.updateAnimation(dt, moving);
      }
      if (wifeActor) {
        wifeActor.root.position.set(0.7, 0, -0.4 - 6.0 * p);
        if (p > 0.85) wifeActor.face(Math.PI - (p - 0.85) * 3.0);
        wifeActor.updateAnimation(dt, moving);
      }

      c.setCameraFocus(-0.1, 1.4, -2.5 - 6.0 * p);
      if (p - lastDustP >= 0.15) {
        lastDustP = p;
        c.particles?.emit('trail_dust', -0.2, 0.2, -1.0 - 7.4 * p, 5);
      }
    } },
    { caption: '천사들이 롯과 그 아내와 두 딸의 손을 잡아 성 밖으로 이끌며 외쳤다. "도망하여 생명을 보존하라! 결코 뒤를 돌아보지 말라!"', hold: 5.2, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '일어나 네 아내와 두 딸을 이끌어 내라. 이 성의 죄악으로 함께 멸망할까 염려되었기 때문이다.', path: 'audio/voice/ko/abraham_4/03_fall_of_sodom/narrator_13baa4400a88479e.ogg' } },
    { caption: '롯: "…이 성이 그래도, 온 가족과 함께 살던 내 집이었는데!"', style: 'voice', speaker: '롯', hold: 4.8, voice: { chapter: '03_fall_of_sodom', role: 'lot', text: '…이 성이 그래도, 내 집이었는데.' } },
    { do: () => {
      setSodomDestructionVisible(c, true); // 유황불이 내리는 순간부터 연기 기둥·불타는 잔해·유황 불빛
      c.renderer.toVista();
      c.setCameraFocus(1.5, 2.4, -4.0);
      c.renderer.shake(0.65, 1.4);
      c.hud.flash({ r: 1, g: 0.65, b: 0.15, a: 0.55 }, 0.45);
      c.audio.playSfx('brimstone_fall');
      c.audio.playSfx('city_collapse');
      c.particles?.emit('inferno_flame', 3.0, 1.0, 2.0, 26);
      c.particles?.emit('furnace_smoke', -2.0, 2.0, -4.0, 22);
      c.particles?.emit('collapse_dust', 0.0, 1.2, -6.0, 26);
      lastRainP = -1;
      midExplosionDone = false;
    } },
    { animate: 1.4, frame: (p: number) => {
      if (p - lastRainP >= 0.16) {
        lastRainP = p;
        const rx = -3.0 + ((p * 17) % 1) * 7.5;
        const rz = -7.0 + ((p * 11) % 1) * 8.5;
        c.particles?.emit('embers', rx, 5.5, rz, 10);
        c.particles?.emit('inferno_flame', rx, 0.8, rz, 6);
      }
      if (!midExplosionDone && p >= 0.5) {
        midExplosionDone = true;
        c.audio.playSfx('explosion_01');
        c.renderer.shake(0.55, 0.85);
        c.particles?.emit('collapse_dust', 2.5, 1.4, -2.0, 24);
      }
    } },
    { caption: '해가 돋아 롯이 소알에 들어갔을 때, 여호와께서 하늘로부터 유황과 불을 비같이 소돔에 내리셨다!', hold: 5.5, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '여호와께서 하늘 곧 여호와께로부터 유황과 불을 소돔과 고모라에 비같이 내리사', path: 'audio/voice/ko/abraham_4/03_fall_of_sodom/narrator_7fa04ba08e8e4ff3.ogg' } },
    { do: () => {
      setSodomSaltPillarVisible(c, true);
      if (wifeActor) wifeActor.root.visible = false;
      c.renderer.setTilt(24);
      c.setCameraFocus(8, 2.2, 7);
      c.renderer.shake(0.28, 0.45);
      c.audio.playSfx('sodom_distant_boom');
      c.audio.playSfx('sting_grief');
      c.particles?.emit('collapse_dust', 8, 1.4, 7, 18);
      c.particles?.emit('embers', 8, 2.6, 7, 12);
    } },
    { caption: '그러나 롯의 아내는 뒤를 돌아보았으므로 소금 기둥이 되었더라.', hold: 5.0, voice: { chapter: '03_fall_of_sodom', role: 'narrator', text: '롯의 아내는 뒤를 돌아보았으므로 소금 기둥이 되었더라', path: 'audio/voice/ko/abraham_4/03_fall_of_sodom/narrator_48dbe0b3fe989ef6.ogg' } },
    { do: () => {
      cleanupActors();
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
    } },
  ];
}

/** 5. 아브라함의 새벽과 피어오르는 연기 */
export function createAbrahamsDawnSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.cinematicTitle = '아브라함의 새벽\n피어오르는 연기';
      c.renderer.toVista();
      c.setCameraFocus(0, 2.0, -8);
      c.audio.playBgm('bgm_lament');
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '아브라함이 그 아침에 일찍이 일어나 여호와 앞에 서 있던 곳에 이르러,', hold: 4.5, voice: { chapter: '04_abrahams_dawn', role: 'narrator', text: '아브라함이 그 아침에 일찍이 일어나 여호와 앞에 서 있던 곳에 이르러', path: 'audio/voice/ko/abraham_4/04_abrahams_dawn/narrator_a390cf15c8dbe045.ogg' } },
    { caption: '소돔과 고모라와 온 들을 향하여 눈을 들어보니 그 땅의 연기가 옹기 가마의 연기같이 치솟아 올랐다.', hold: 5.2, voice: { chapter: '04_abrahams_dawn', role: 'narrator', text: '소돔과 고모라와 그 온 들을 향하여 눈을 들어 본즉 그 땅의 연기가 옹기 가마의 연기같이 치솟았더라', path: 'audio/voice/ko/abraham_4/04_abrahams_dawn/narrator_9a6ff01125bbbe68.ogg' } },
    { caption: '아브라함: "주여, 의인을 생각하사 베푸신 긍휼을 찬양하나이다…"', style: 'voice', speaker: '아브라함', hold: 4.8, voice: { chapter: '04_abrahams_dawn', role: 'abraham', text: '하나님이 그 지역의 성을 멸하실 때 곧 롯이 거주하는 성을 엎으실 때에 아브라함을 생각하사' } },
    { caption: '하나님이 그 지역의 성을 멸하실 때, 아브라함을 생각하사 롯을 그 엎으시는 중에서 내보내셨더라.', hold: 5.0, voice: { chapter: '04_abrahams_dawn', role: 'narrator', text: '롯을 그 엎으시는 중에서 내보내셨더라', path: 'audio/voice/ko/abraham_4/04_abrahams_dawn/narrator_278f0e5bfc354061.ogg' } },
    { do: () => {
      c.hud.cinematicTitle = null;
      // (권 완료 알림은 여기서 띄우지 않는다: 이 장면은 4권의 마지막 장이 아닌 4장 '아브라함의 새벽'에서 재생된다)
    } },
  ];
}
