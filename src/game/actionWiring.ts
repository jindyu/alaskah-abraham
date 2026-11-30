import type { GetPick, SetPick, GetTrait } from '../systems/actions/pickTypes';
import type { Interactions } from '../systems/interaction';
import type { Hud } from '../ui/hud';
import type { AudioManager } from '../audio/audioManager';
import type { ParticleManager } from '../renderer/particles';
import type { Cutscene } from '../systems/cutscene/cutscene';
import type { SceneContext } from '../systems/scenes/book1/book1Scenes';
import type { StageInfo } from '../world/stageManager';
import type { FrameNarrative } from '../systems/scenes/frame';
import { setupBook1Actions } from '../systems/actions/book1Actions';
import { setupBook2Actions } from '../systems/actions/book2Actions';
import { setupBook3Actions } from '../systems/actions/book3Actions';
import { setupBook4Actions } from '../systems/actions/book4Actions';
import { setupBook5Actions } from '../systems/actions/book5Actions';
import { setupBook6Actions } from '../systems/actions/book6Actions';
import { laterBookGetPick } from './choiceLedger';

/** 장 상호작용 루프를 거는 데 필요한 것 (createGame 이 넘겨 줌 — 클로저 상태에 직접 닿지 않는다) */
export interface WireDeps {
  book: number;
  chapter: number;
  stage: StageInfo | null;
  interactions: Interactions;
  hud: Hud;
  audio: AudioManager;
  particles: ParticleManager;
  cutscene: Cutscene;
  sceneCtx: SceneContext;
  /** 같은 장 안에서 무대를 오가도 남아야 하는 액션 상태 (장이 바뀌면 장 흐름이 비운다). 없으면 무대 전환 때 초기화된다 */
  chapterMemo?: Map<string, unknown>;
  advanceChapter: () => void;
  loadChapter: (book: number, chapter: number) => void;
  /** 5·6권이 같은 장 안에서 무대를 바꿀 때 (새 무대를 세우고 루프를 다시 건다) */
  switchStage: (stageId: string) => void;
  /**
   * 액자 시간층 (1권). 장 논리(WP5)는 명세의 layerShift 자리(0장 모래판·1장 결과)에서 frame.shift(to) 를,
   * 전환 연출이 필요하면 createFrameTransition(sceneCtx, frame.layer, to) 단계를 컷신에 붙인다. 지금 장의 명세는 frame.spec
   */
  frame?: FrameNarrative;
  /** 앞서 한 선택(갈래)의 읽기/기록 — 저장되어 이후 장의 대사에 반영된다 */
  getPick: GetPick;
  setPick: SetPick;
  /** 지금까지 한 선택에서 가장 많은 성향 (아브라함의 마지막 장면이 읽는다) */
  getTrait: GetTrait;
}

/** (권, 장, 무대) 에 맞는 액션 모듈을 골라 상호작용을 등록한다. 어디에도 해당하지 않으면 아무것도 걸지 않는다 */
export function wireChapterActions(d: WireDeps): void {
  /**
   * 선택(갈래) 읽기/기록 — 액션 모듈마다 같은 두 함수를 넘기므로 한 곳에 모은다 (3권은 기록만 쓰지만 같이 받아도 무해).
   * 2권 이후는 1권의 새 갈래를 옛 이름으로 읽는다 (선택 레지스트리의 book2Alias — 예: 아버지를 감쌈 → 침묵으로 맞섬)
   */
  const picks = { getPick: d.book >= 2 ? laterBookGetPick(d.getPick) : d.getPick, setPick: d.setPick };
  if (d.book === 1) {
    const st = d.stage;
    if (st) {
      // 1권: 같은 무대라도 장마다 전용 구역(우르: 공방 안·옥상·밤 골목 / 장막: 밤·모래판·새벽) — 장 논리보다 먼저 배치해 앵커가 맞게
      const det = st.urDetails ?? st.tentDetails;
      const sp = det?.applyChapter(d.book, d.chapter);
      if (sp) d.sceneCtx.player?.root.position.set(sp.x, 0, sp.z);
      // 1권: 장마다 그 장의 장 논리(명세 — 상호작용·kit·선택·회수)만 건다. 장을 마치면 다음 장, 마지막 장이면 2권으로
      setupBook1Actions({
        interactions: d.interactions,
        hud: d.hud,
        audio: d.audio,
        particles: d.particles,
        cutscene: d.cutscene,
        sceneCtx: d.sceneCtx,
        urStage: st.urDetails,
        stageId: st.id,
        chapterIndex: d.chapter,
        ...picks,
        frame: d.frame,
        onBook1Complete: () => {
          d.advanceChapter();
        },
      });
      return;
    }
  }

  if (d.book === 2) {
    const st = d.stage;
    if (st) {
      setupBook2Actions({
        interactions: d.interactions,
        hud: d.hud,
        audio: d.audio,
        particles: d.particles,
        cutscene: d.cutscene,
        sceneCtx: d.sceneCtx,
        stageId: st.id,
        chapterIndex: d.chapter,
        ...picks,
        onBook2Complete: () => {
          d.advanceChapter();
        },
      });
      return;
    }
  }

  if (d.book === 3) {
    setupBook3Actions({
      interactions: d.interactions,
      hud: d.hud,
      audio: d.audio,
      particles: d.particles,
      cutscene: d.cutscene,
      sceneCtx: d.sceneCtx,
      stageId: d.stage?.id,
      chapterIndex: d.chapter,
      ...picks,
      onBook3Complete: () => {
        d.advanceChapter();
      },
    });
    return;
  }

  if (d.book === 4) {
    const st = d.stage;
    if (st) {
      setupBook4Actions({
        interactions: d.interactions,
        hud: d.hud,
        audio: d.audio,
        particles: d.particles,
        cutscene: d.cutscene,
        sceneCtx: d.sceneCtx,
        stageId: st.id,
        chapterIndex: d.chapter,
        ...picks,
        onBook4Complete: () => {
          d.advanceChapter();
        },
      });
      return;
    }
  }

  if (d.book === 5) {
    const st = d.stage;
    if (st) {
      setupBook5Actions({
        interactions: d.interactions,
        hud: d.hud,
        audio: d.audio,
        particles: d.particles,
        cutscene: d.cutscene,
        sceneCtx: d.sceneCtx,
        stageId: st.id,
        chapterIndex: d.chapter,
        ...picks,
        onBook5Complete: () => {
          d.advanceChapter();
        },
        onSwitchStage: (sId: string) => { d.switchStage(sId); },
      });
      return;
    }
  }

  if (d.book === 6) {
    const st = d.stage;
    if (st) {
      setupBook6Actions({
        interactions: d.interactions,
        hud: d.hud,
        audio: d.audio,
        particles: d.particles,
        cutscene: d.cutscene,
        sceneCtx: d.sceneCtx,
        stageId: st.id,
        chapterIndex: d.chapter,
        ...picks,
        getTrait: d.getTrait,
        chapterMemo: d.chapterMemo,
        onBook6Complete: () => {
          d.advanceChapter();
        },
        onSwitchStage: (sId: string) => { d.switchStage(sId); },
      });
      return;
    }
  }

  // 프롤로그·아우트로 등 액션 모듈이 없는 장: 아무것도 걸지 않는다 (장 흐름의 '다음 이야기로' 안전망이 대신한다)
  d.interactions.clear();
}
