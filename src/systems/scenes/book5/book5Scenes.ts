import * as THREE from 'three';
import type { Step } from '../../cutscene/cutscene';
import type { SceneContext } from '../book1/book1Scenes';
import { Actor } from '../../../entities/actor';

/** 1. 이삭의 출생과 큰 잔치 */
export function createIsaacBirthFeastSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.unlockCodex('isaac_birth');
      c.hud.cinematicTitle = '제5권 · 모리아\n이삭의 출생과 큰 잔치';
      c.renderer.setTilt(24);
      c.setCameraFocus(6, 1.2, -5);
      c.player.root.position.set(4, 0, -3);
      c.audio.playBgm('bgm_feast_celebration');
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '여호와께서 말씀하신 대로 사라를 돌보셨고, 아브라함이 백 세에 아들 이삭을 낳았다.', hold: 4.8, voice: { chapter: '01_birth_of_isaac', role: 'narrator', text: '여호와께서 말씀하신 대로 사라를 돌보셨으니, 노년의 아브라함에게 아들을 낳았다.' } },
    { caption: '아브라함: "…그의 이름을 하나님이 명하신 대로 이삭이라 부르리라."', style: 'voice', speaker: '아브라함', hold: 4.8, voice: { chapter: '01_birth_of_isaac', role: 'abraham', text: '…그의 이름을 이삭이라 하리라.' } },
    { caption: '사라: "하나님이 나로 크게 웃게 하시니, 듣는 자가 다 나와 함께 웃으리로다!"', style: 'voice', speaker: '사라', hold: 5.0, voice: { chapter: '01_birth_of_isaac', role: 'sarah', text: '하나님이 나를 웃게 하시니, 듣는 자가 다 나와 함께 웃으리로다.' } },
    { caption: '아이가 자라 젖을 떼는 날, 아브라함은 온 이웃을 불러 큰 잔치를 베풀었다.', hold: 4.5, voice: { chapter: '01_birth_of_isaac', role: 'narrator', text: '아이가 자라매 젖을 떼고 이삭이 젖을 떼는 날에 아브라함이 큰 잔치를 베풀었더라', path: 'audio/voice/ko/abraham_5/01_birth_of_isaac/narrator_58f56c7d3392e5ed.ogg' } },
    { do: () => {
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
      // 목표 패널은 이 장(이삭의 출생)의 액션 루프가 정한 그대로 둔다 — 브엘세바 언약은 4장의 일이다
    } },
  ];
}

/** 2. 브엘세바 우물과 에셀나무 */
export function createBeershebaCovenantSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.unlockCodex('beersheba_covenant');
      c.hud.cinematicTitle = '브엘세바 우물\n일곱 암양의 언약과 에셀나무';
      c.renderer.setTilt(26);
      c.setCameraFocus(0, 1.2, 0);
      c.audio.playBgm('bgm_peaceful');
    } },
    { wait: 0.8 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '아비멜렉 왕이 찾아와 화친을 청하자, 아브라함은 암양 새끼 일곱을 따로 떼어 우물의 증거로 삼았다.', hold: 5.2, voice: { chapter: '04_well_of_beersheba', role: 'narrator', text: '아브라함이 일곱 암양 새끼를 따로 놓으니', path: 'audio/voice/ko/abraham_5/04_well_of_beersheba/narrator_69f44d095e2cf4b4.ogg' } },
    { caption: '아브라함: "내가 맹세하노니, 이 암양 새끼 일곱을 받아 내가 이 우물 판 증거를 삼으라."', style: 'voice', speaker: '아브라함', hold: 5.0, voice: { chapter: '04_well_of_beersheba', role: 'abraham', text: '너는 내 손에서 이 암양 새끼 일곱을 받아 내가 이 우물 판 증거를 삼으라', path: 'audio/voice/ko/abraham_5/04_well_of_beersheba/abraham_0a6b546a86caa9e1.ogg' } },
    { caption: '두 사람이 거기서 맹세하였으므로 그곳을 "브엘세바(일곱의 우물 / 맹세의 우물)"라 불렀다.', hold: 4.8, voice: { chapter: '04_well_of_beersheba', role: 'narrator', text: '두 사람이 거기서 서로 맹세하였으므로 그 곳을 브엘세바라 이름하였더라', path: 'audio/voice/ko/abraham_5/04_well_of_beersheba/narrator_24383e7a146a65bb.ogg' } },
    { do: () => {
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
    } },
  ];
}

/** 2-1. 에셀나무 심기 (언약 장면에서 떼어 내 플레이어가 나무를 심을 때 재생한다) */
export function createTamariskSteps(c: SceneContext): Step[] {
  return [
    { do: () => { c.setCameraFocus(-6, 1.6, -4); } },
    { caption: '아브라함은 브엘세바에 에셀나무를 심고, 거기서 영원하신 여호와의 이름을 불렀다.', hold: 4.5, voice: { chapter: '04_well_of_beersheba', role: 'narrator', text: '아브라함은 브엘세바에 에셀 나무를 심고 거기서 영원하신 여호와의 이름을 불렀으며', path: 'audio/voice/ko/abraham_5/04_well_of_beersheba/narrator_0acba2742503c6c4.ogg' } },
  ];
}

/** 3. 모리아 산 사흘 길의 침묵 */
export function createRoadToMoriahSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.unlockCodex('moriah_journey');
      c.hud.cinematicTitle = '모리아 산 사흘 길\n침묵과 절대 순종';
      c.renderer.setTilt(28);
      c.setCameraFocus(-3, 1.2, 8);
      c.player.root.position.set(0, 0, 8);
      c.audio.playBgm('bgm_sacred_trial');
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '"네 아들 네 사랑하는 독자 이삭을 데리고 모리아 땅으로 가서 그를 번제로 드리라!"', style: 'voice', speaker: '여호와', hold: 5.2, voice: { chapter: '06_road_to_moriah', role: 'narrator', text: '네 아들 네 사랑하는 독자 이삭을 데리고 모리아 땅으로 가서 내가 네게 일러 준 한 산 거기서 그를 번제로 드리라', path: 'audio/voice/ko/abraham_5/05_satans_accusation/narrator_6f206432ca566b79.ogg' } },
    { caption: '아브라함은 아침 일찍 일어나 나귀에 안장을 얹고, 번제에 쓸 나무를 쪼개어 사흘 길을 걸어갔다.', hold: 5.0, voice: { chapter: '06_road_to_moriah', role: 'narrator', text: '아브라함이 아침 일찍이 일어나 나귀에 안장을 지우고, 이삭과 두 종을 데리고 번제에 쓸 나무를 쪼개어 모리아로 향하였다.', path: 'audio/voice/ko/abraham_5/06_road_to_moriah/narrator_31145027fede97c9.ogg' } },
    { caption: '제삼일에 아브라함이 눈을 들어 그곳을 멀리 바라보았다.', hold: 4.8, voice: { chapter: '06_road_to_moriah', role: 'narrator', text: '제삼일에 아브라함이 눈을 들어 그곳을 멀리 바라보았다.' } },
    { caption: '아브라함: "너희는 나귀와 함께 여기서 기다리라. 나와 아이는 저기 가서 예배하고 너희에게로 돌아오리라."', style: 'voice', speaker: '아브라함', hold: 5.5, voice: { chapter: '06_road_to_moriah', role: 'abraham', text: '…너희는 나귀와 함께 여기서 기다리라. 나와 아이는 저기 가서 경배하고 우리가 너희에게로 돌아오리라.' } },
    { do: () => {
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
      // 목표 패널은 이 장(모리아로 가는 길)의 액션 루프가 정한 그대로 둔다
    } },
  ];
}

/** 4. 모리아 산 정상 이삭의 결박 (아케다) */
export function createMountMoriahAkedahSteps(c: SceneContext): Step[] {
  const cutsceneActors: Actor[] = [];
  let cutsceneGroup: THREE.Group | null = null;
  let abrahamActor: Actor | null = null;
  let isaacActor: Actor | null = null;

  const cleanupActors = () => {
    if (cutsceneGroup) {
      cutsceneGroup.parent?.remove(cutsceneGroup);
      cutsceneGroup = null;
    }
    for (let i = 0; i < cutsceneActors.length; i++) {
      cutsceneActors[i].dispose();
    }
    cutsceneActors.length = 0;
    abrahamActor = null;
    isaacActor = null;
    c.player.root.visible = true;
  };

  return [
    { do: () => {
      cleanupActors();
      c.hud.unlockCodex('akedah_sacrifice');
      c.hud.cinematicTitle = '모리아 산의 번제단\n이삭의 결박 (아케다)';
      c.renderer.setTilt(22);
      c.setCameraFocus(0, 1.4, -6.2); // 정상 제단(y≈0.6)과 아브라함·이삭이 함께 들어오게
      c.player.root.position.set(0, 0, -5);
      c.player.face(Math.PI);
      c.player.root.visible = false;

      cutsceneGroup = new THREE.Group();
      abrahamActor = new Actor('akedah_abraham', 'abraham');
      isaacActor = new Actor('akedah_isaac', 'isaac');
      abrahamActor.root.position.set(-0.7, 0, -5.2);
      isaacActor.root.position.set(0.8, 0, -5.3);
      abrahamActor.face({ x: 0.8, z: -5.3 });
      isaacActor.face({ x: -0.7, z: -5.2 });
      cutsceneActors.push(abrahamActor, isaacActor);
      cutsceneGroup.add(abrahamActor.root);
      cutsceneGroup.add(isaacActor.root);

      const host = c.stageManager?.stage?.root ?? c.scene;
      host?.add(cutsceneGroup);
      c.audio.playBgm('bgm_sacred_trial');
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '이삭: "내 아버지여, 불과 나무는 있거니와 번제할 어린 양은 어디 있나이까?"', hold: 4.8, voice: { chapter: '07_mount_moriah', role: 'isaac', text: '내 아버지여 불과 나무는 있거니와 번제할 어린 양은 어디 있나이까', path: 'audio/voice/ko/abraham_5/06_road_to_moriah/isaac_5f4fc0652693ef3b.ogg' } },
    { caption: '아브라함: "내 아들아, 번제할 어린 양은 하나님이 자기를 위하여 친히 준비하시리라."', hold: 5.2, voice: { chapter: '07_mount_moriah', role: 'abraham', text: '내 아들아 번제할 어린 양은 하나님이 자기를 위하여 친히 준비하시리라', path: 'audio/voice/ko/abraham_5/06_road_to_moriah/abraham_ea3f9e355986d2a8.ogg' } },
    { do: () => { isaacActor?.setPose('kneel'); } },
    { caption: '전해오는 이야기는, 이삭이 그때 이미 서른일곱 살이었고 스스로 결박당하기를 청하였다고 전한다 —', hold: 4.6, voice: { chapter: '07_mount_moriah', role: 'narrator', text: '전해오는 이야기는, 이삭이 그때 이미 서른일곱 살이었고 스스로 결박당하기를 청하였다고 전한다 —', path: 'audio/voice/ko/abraham_5/07_mount_moriah/narrator_d11be1f4b0ab75d1.ogg' } },
    { caption: '이삭: "…아버지, 제 손발을 단단히 묶어 주소서. 두려움에 몸부림쳐 흠 있는 제물이 되지 않도록."', style: 'voice', speaker: '이삭', hold: 5.5, voice: { chapter: '07_mount_moriah', role: 'isaac', text: '…아버지, 제 손발을 단단히 묶어 주소서. 두려움에 몸부림쳐 흠 있는 제물이 되지 않도록.' } },
    // 칼을 드는 순간: 음악을 거두고 결박 → 칼을 든 정적 → 천사의 부르심 → 숫양으로 카메라 이동
    { do: () => {
      c.audio.stopBgm(0.9);
      c.audio.playSfx('foley_rope_tie');
      if (isaacActor) {
        isaacActor.setPose('bound');
        isaacActor.root.position.set(0, 2.2, -6.3);
        isaacActor.root.rotation.set(-Math.PI / 2, 0, 0);
      }
      if (abrahamActor) {
        abrahamActor.root.position.set(-0.9, 0, -6.2);
        abrahamActor.face({ x: 0, z: -7.0 });
        abrahamActor.attachProp('knife');
        abrahamActor.setPose('swing_axe');
      }
      c.renderer.setTilt(26);
      c.setCameraFocus(0, 1.8, -6.9);
    } },
    { wait: 0.7 },
    { do: () => {
      c.audio.playSfx('knife_raise_tension');
    } },
    { caption: '제단을 쌓고 나무를 벌여놓은 후, 아들 이삭을 결박하여 나무 위에 얹고 손을 내밀어 칼을 잡았다!', hold: 5.2, voice: { chapter: '07_mount_moriah', role: 'narrator', text: '아브라함이 손을 내밀어 칼을 잡고 그 아들을 잡으려 하니…' } },
    { wait: 1.6 },
    { do: () => {
      c.audio.playSfx('angel_stop');
      c.hud.flash({ r: 1, g: 0.95, b: 0.75, a: 0.45 }, 0.4);
      if (c.beam) {
        c.beam.at(0, -7);
        c.beam.strength = 2.0;
      }
      c.particles?.emit('divine_beam_motes', 0, 4.2, -7, 22);
      if (abrahamActor) {
        abrahamActor.detachProp();
        abrahamActor.setPose('stand');
      }
    } },
    { caption: '"아브라함아, 아브라함아! 그 아이에게 네 손을 대지 말라! 이제야 네가 하나님을 경외하는 줄을 아노라!"', style: 'voice', speaker: '천사', hold: 6.0, voice: { chapter: '07_mount_moriah', role: 'narrator', text: '사자가 이르시되 그 아이에게 네 손을 대지 말라 그에게 아무 일도 하지 말라 네가 네 아들 네 독자까지도 내게 아끼지 아니하였으니 내가 이제야 네가 하나님을 경외하는 줄을 아노라', path: 'audio/voice/ko/abraham_5/07_mount_moriah/narrator_a19cc663d4412971.ogg' } },
    { do: () => {
      c.audio.playSfx('sting_release');
      c.audio.playSfx('ram_bush');
      if (isaacActor) {
        isaacActor.root.rotation.set(0, 0, 0);
        isaacActor.setPose('stand');
        isaacActor.root.position.set(0.9, 0, -5.8);
        isaacActor.face({ x: 3.2, z: -7.5 });
      }
      if (abrahamActor) {
        abrahamActor.face({ x: 3.2, z: -7.5 });
      }
      c.particles?.emit('glory_sparkles', 3.2, 1.3, -7.5, 18);
    } },
    { animate: 1.5, frame: (p: number) => {
      const e = p * p * (3 - 2 * p);
      c.setCameraFocus(3.2 * e, 1.8 - 0.6 * e, -6.9 - 0.6 * e);
    } },
    { wait: 0.8 },
    { do: () => {
      cleanupActors();
      c.renderer.resetTilt();
      c.hud.cinematicTitle = null;
    } },
  ];
}

/** 5. 수풀의 숫양과 여호와 이레 */
export function createJehovahJirehSteps(c: SceneContext): Step[] {
  return [
    { do: () => {
      c.hud.cinematicTitle = '여호와 이레\n수풀에 뿔이 걸린 숫양';
      c.renderer.setTilt(24);
      c.setCameraFocus(3.2, 1.2, -7.5);
      c.audio.playBgm('bgm_hope_legacy');
    } },
    { wait: 1.0 },
    { do: () => { c.hud.cinematicTitle = null; } },
    { caption: '아브라함이 눈을 들어 살펴본즉, 한 숫양이 뒤에 있는데 뿔이 수풀에 걸려 있었다.', hold: 5.0, voice: { chapter: '08_the_road_back', role: 'narrator', text: '아브라함이 눈을 들어 살펴본즉 한 숫양이 뒤에 있는데 뿔이 수풀에 걸려 있는지라', path: 'audio/voice/ko/abraham_5/07_mount_moriah/narrator_969a37a621380354.ogg' } },
    { caption: '아들을 대신하여 그 숫양을 가져다가 번제로 드리니, 그 땅 이름을 "여호와 이레"라 불렀다.', hold: 5.2, voice: { chapter: '08_the_road_back', role: 'narrator', text: '아브라함이 가서 그 숫양을 가져다가 아들을 대신하여 번제로 드렸더라', path: 'audio/voice/ko/abraham_5/07_mount_moriah/narrator_c7047828c401d99e.ogg' } },
    { caption: '아브라함: "여호와의 산에서 모든 것이 친히 준비되었도다!"', style: 'voice', speaker: '아브라함', hold: 4.8, voice: { chapter: '08_the_road_back', role: 'abraham', text: '아브라함이 그 땅 이름을 여호와 이레라 하였으므로 오늘날까지 사람들이 이르기를 여호와의 산에서 준비되리라 하더라' } },
    { caption: '"네가 네 아들 네 독자도 아끼지 아니하였은즉, 내가 네게 큰 복을 주고 네 씨가 크게 번성하여 대적의 성문을 차지하리라!"', style: 'voice', speaker: '여호와', hold: 6.2, voice: { chapter: '08_the_road_back', role: 'narrator', text: '내가 네게 큰 복을 주고 네 씨가 크게 번성하여 하늘의 별과 같고 바닷가의 모래와 같게 하리니', path: 'audio/voice/ko/abraham_5/07_mount_moriah/narrator_83cc13c995cdae0c.ogg' } },
    { do: () => {
      if (c.beam) c.beam.strength = 0;
      c.hud.cinematicTitle = null;
      // (권 완료 알림은 띄우지 않는다: 이 장면은 5권 7장에서 재생되고, 5권은 8장 '돌아오는 길'까지 있다)
    } },
  ];
}
