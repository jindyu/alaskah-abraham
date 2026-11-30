import * as THREE from 'three';
import { KitBase } from '../kit/kitBase';
import { TrackBand, type TrackPath } from '../kit/trackBand';
import type { KitInput, KitOutcome } from '../kit/types';
import { propBox, propMat, type Rig } from './rig';
import { setChapterTimeOfDay } from '../../../game/atmosphere';
import type { ChapterTime } from '../../../game/timeOfDay';
import { noteError } from '../../../core/diagnostics';

/**
 * 4장 · 첫 부르심 (지붕 동네 옥상 밤하늘, 아브람). 【대표 조작】 해 → 달 → 별을 차례로 지켜보기 (시선 따라가기 ×3, 야살 9):
 * 바라보기를 시작하면 카메라가 하늘로 들리고(하늘이 화면에), 아브람이 고개를 들어 하늘을 본다. 하늘의 빛(해·달·별)은 정해진 길을 따라
 * 움직인다 — 해는 지평선으로 기울며 미끄러지고, 달은 구름 사이로 흔들리고, 별무리는 하늘을 돈다. 눌렀다 떼며 시선(금빛 테)을
 * 그 빛 위에 지켜야 한다 (누르면 시선이 오른쪽으로, 떼면 왼쪽으로 — 위젯의 금빛 구간이 그 빛이다). 빛 위에 머문 시간이 차면 그 빛이 지고
 * 시간대가 넘어간다 (해 질 녘 → 밤 → 밤 → 새벽빛). 1.2초 넘게 빛을 놓치면 구름이 덮여 빛이 흐려지고(빗맞음) 아브람이 고개를 떨군다 —
 * 지켜본 시간을 조금 잃고 곧바로 다시 찾는다. 빛마다 빠르기와 흔들림이 달라 갈수록 어렵다.
 * 셋째 뒤 「띄우고 거두는 분」께 엎드리기(E — 아브람이 무릎 꿇어 엎드린다) → 결과 장면(빛기둥·말씀) → star_answer 선택 → 장을 마친다.
 */
const GAZES: ReadonlyArray<{ id: string; anchor: string }> = [
  { id: 'gaze_sun', anchor: 'roof_west' },
  { id: 'gaze_moon', anchor: 'roof_east' },
  { id: 'gaze_stars', anchor: 'roof_center' },
];
/** 바라보는 하늘마다의 시간대 (첫째는 장 시작, 그다음은 앞 빛이 진 뒤) · 셋째 뒤(결과) */
export const CH4_TIMES: readonly ChapterTime[] = ['dusk', 'night', 'night', 'dawn'];
/** 다 차는 데 걸리는 초 · 손을 뗐을 때 빛이 흐려지는 속도(초당) */
export const GAZE_SECONDS = 3.0, GAZE_FADE = 0.45;
/** 엎드리기가 다 차는 초 */
export const KNEEL_SECONDS = 2.6;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH4_TASK_KNEEL = '해와 달과 별을 지으신 분께 엎드리자';
/** 이만큼 차기 전에 뗀 것은 빗맞음으로 치지 않는다 (톡 누름·손 고쳐 잡기) */
const GAZE_MISS_MIN = 0.12;

/**
 * 오래 바라보기: 누르는 동안 차고, 다 차기 전에 떼면 miss(빛이 흐려짐) + 천천히 내려간다 — 다시 누르면 그 자리부터 이어 찬다.
 * 두 번 놓친 뒤에는 조금 빨리 찬다 (막히지 않게). 프레임당 할당 없음.
 */
export class GazeHold extends KitBase {
  private readonly dur: number;
  private readonly fade: number;
  /** 지금 빛이 흐려지는 중 (손을 뗀 뒤 다시 누르기 전까지) — 위젯 marker 1 */
  fading = false;

  constructor(label: string, dur = GAZE_SECONDS, fade = GAZE_FADE) {
    super('hold', label);
    this.dur = dur; this.fade = fade;
  }

  protected reset(): void { this.fading = false; }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (input.held) {
      this.fading = false; s.marker = 0;
      const d = this.misses >= 2 ? this.dur * 0.7 : this.dur;
      s.progress = Math.min(1, s.progress + dt / d);
      if (s.progress >= 1) { this.record('success', 0); this.finish(false); }
      return;
    }
    if (input.release && s.progress >= GAZE_MISS_MIN) { this.fading = true; s.marker = 1; this.record('miss', this.outN); }
    if (s.progress > 0) s.progress = Math.max(0, s.progress - this.fade * dt);
    if (s.progress <= 0 && this.fading) { this.fading = false; s.marker = 0; }
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.state.progress = 1; this.record('success', 0); this.finish(false); }
    else this.record('miss', this.outN);
  }
}

function setTime(t: ChapterTime, fade: number): void {
  try { setChapterTimeOfDay(t, fade); } catch (e) { noteError('book1:ch4 time', e); }
}

/** 평소 카메라 기울기 (pixelRenderer.BASE_TILT — 렌더러 모듈을 끌어오지 않으려고 값만) */
const BASE_TILT = 50;
/** 바라보는 동안 카메라 기울기(도) · 화각 — 하늘이 화면 위쪽을 채운다 */
export const GAZE_TILT = 12, GAZE_FRAMING = 1.3;
/** 빛마다: 지켜볼 초 · 대상 폭 · 하늘의 길 (TrackBand 경로) */
export const SKY_TRACKS: ReadonlyArray<{ need: number; width: number; path: TrackPath }> = [
  // 해: 지평선 쪽으로 미끄러지며 천천히 흔들림
  { need: 4.5, width: 0.24, path: { c0: 0.28, drift: 0.05, a1: 0.1, r1: 0.9, p1: 0 } },
  // 달: 구름 사이로 두 박자로 흔들림
  { need: 5, width: 0.21, path: { c0: 0.5, a1: 0.2, r1: 0.75, p1: 1.2, a2: 0.07, r2: 2.2, p2: 0 } },
  // 별무리: 하늘을 돌며 빠르게
  { need: 5.5, width: 0.19, path: { c0: 0.5, a1: 0.26, r1: 1.05, p1: 2.4, a2: 0.09, r2: 2.9, p2: 0.6 } },
];
/** 하늘의 빛을 놓는 자리: 가로 폭 · 주인공에서 북쪽으로의 거리 · 화면 위 높이(초점 위, 유닛) 처음 → 끝 */
const SKY_W = 8, SKY_D = 8;
const SKY_Y: ReadonlyArray<readonly [number, number]> = [[3.6, 2.4], [2.6, 3.4], [3.3, 3.3]];

/** 하늘의 빛 모형 (해·달·별무리) — 늘 맨 위에 그린다 */
function skyBody(kind: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 0) {
    // 둥근 해: 가로·세로 막대를 겹쳐 모서리를 깎은 원판 + 번진 빛
    propBox(g, propMat(0xffb060, { lit: false, opacity: 0.3, overlay: true }), 0, -0.6, 0, 1.6, 1.2, 0.02);
    propBox(g, propMat(0xffb060, { lit: false, opacity: 0.3, overlay: true }), 0, -0.8, 0, 1.2, 1.6, 0.02);
    propBox(g, propMat(0xff8a3a, { lit: false, overlay: true }), 0, -0.36, 0.01, 0.96, 0.72, 0.02);
    propBox(g, propMat(0xff8a3a, { lit: false, overlay: true }), 0, -0.48, 0.01, 0.72, 0.96, 0.02);
    propBox(g, propMat(0xffd080, { lit: false, overlay: true }), -0.14, -0.2, 0.02, 0.3, 0.3, 0.02);
  } else if (kind === 1) {
    propBox(g, propMat(0xd8e4ff, { lit: false, opacity: 0.3, overlay: true }), 0, -0.5, 0, 1.3, 1.0, 0.02);
    propBox(g, propMat(0xd8e4ff, { lit: false, opacity: 0.3, overlay: true }), 0, -0.65, 0, 1.0, 1.3, 0.02);
    propBox(g, propMat(0xf0f2e8, { lit: false, overlay: true }), 0, -0.3, 0.01, 0.8, 0.6, 0.02);
    propBox(g, propMat(0xf0f2e8, { lit: false, overlay: true }), 0, -0.4, 0.01, 0.6, 0.8, 0.02);
    propBox(g, propMat(0x9aa4b8, { lit: false, overlay: true }), 0.14, -0.2, 0.02, 0.22, 0.18, 0.02);
  } else {
    const pts: ReadonlyArray<readonly [number, number]> = [[-0.6, 0.1], [-0.2, 0.35], [0.15, 0.05], [0.5, 0.3], [0.2, -0.35], [-0.35, -0.3]];
    for (const [x, y] of pts) propBox(g, propMat(0xfff2c0, { lit: false, overlay: true }), x, y - 0.07, 0.01, 0.14, 0.14, 0.02);
    propBox(g, propMat(0xfff8e0, { lit: false, opacity: 0.25, overlay: true }), 0, -0.6, 0, 1.6, 1.2, 0.02);
  }
  g.renderOrder = 60;
  g.traverse((o) => { o.renderOrder = 60; o.frustumCulled = false; });
  return g;
}

/** 시선의 테 (빛 위면 금빛, 아니면 잿빛) */
function reticle(color: number): THREE.Group {
  const g = new THREE.Group();
  const m = propMat(color, { lit: false, overlay: true });
  propBox(g, m, 0, 0.38, 0.03, 0.8, 0.05, 0.02);
  propBox(g, m, 0, -0.43, 0.03, 0.8, 0.05, 0.02);
  propBox(g, m, -0.4, -0.43, 0.03, 0.05, 0.86, 0.02);
  propBox(g, m, 0.4, -0.43, 0.03, 0.05, 0.86, 0.02);
  g.traverse((o) => { o.renderOrder = 61; o.frustumCulled = false; });
  return g;
}

/** 구름 (빛을 놓쳤을 때 덮는다) */
function cloud(): THREE.Group {
  const g = new THREE.Group();
  const m = propMat(0x4a5068, { lit: false, opacity: 0.85, overlay: true });
  propBox(g, m, 0, -0.35, 0.04, 1.8, 0.5, 0.02);
  propBox(g, m, 0.3, -0.05, 0.04, 0.9, 0.4, 0.02);
  g.traverse((o) => { o.renderOrder = 62; o.frustumCulled = false; });
  return g;
}

export function setupCh4(r: Rig): void {
  const gaze = r.kitSpec('gaze_heavens'), kneelK = r.kitSpec('kneel_maker');
  let next = 0; // 다음에 바라볼 하늘 (3 = 엎드리기, 4 = 결과)
  const refresh = (): void => r.goal(next < 3 ? r.interaction(GAZES[next].id).goalText : next === 3 ? CH4_TASK_KNEEL : r.spec.goal.ko, Math.min(next, 3), 3);
  refresh();
  // 해 질 녘에서 시작 (해를 바라본다)
  setTime(CH4_TIMES[0], 0);
  const rend = r.c?.renderer as { setTilt?: (d: number) => void; setFraming?: (f: number) => void } | undefined;
  const sky = (on: boolean): void => {
    try { rend?.setTilt?.(on ? GAZE_TILT : BASE_TILT); rend?.setFraming?.(on ? GAZE_FRAMING : 1); } catch (e) { noteError('book1:ch4 sky', e); }
  };
  const hit = r.prop(reticle(0xf0c040)), off = r.prop(reticle(0x9a9a9a)), haze = r.prop(cloud());
  hit.visible = off.visible = haze.visible = false;
  /** [구름이 덮은 남은 초] */
  const st = new Float64Array(1);

  GAZES.forEach((g, i) => {
    const spec = r.interaction(g.id);
    const at = r.at(g.anchor);
    const head = spec.lines.length > 1 ? spec.lines.slice(0, 1) : [];
    const tail = spec.lines.length > 1 ? spec.lines.slice(1) : spec.lines;
    const tr = SKY_TRACKS[i];
    const band = new TrackBand({ label: gaze.verb, need: tr.need, width: tr.width, path: tr.path, rise: 0.62, fall: 0.48, loseAfter: 1.2, loss: 0.3 });
    const body = r.prop(skyBody(i));
    body.visible = false;
    /** 하늘의 빛 · 시선 테를 화면 위쪽 하늘에 둔다 (주인공 기준 — 주인공은 서서 본다) */
    const place = (o: THREE.Object3D, u: number, sy: number): void => {
      const pl = r.player();
      const px = pl ? pl.root.position.x : at.x, pz = pl ? pl.root.position.z : at.z;
      const t = (GAZE_TILT * Math.PI) / 180;
      o.position.set(px + (u - 0.5) * SKY_W, 0.7 + (sy - SKY_D * Math.sin(t)) / Math.cos(t), pz - SKY_D);
    };
    const kit = r.kit(`gaze_heavens_${i + 1}`, band, {
      at,
      opts: {
        onStart: () => {
          sky(true);
          body.visible = true;
          const pl = r.player();
          if (pl) { pl.setPose('gaze'); pl.faceTo(pl.root.position.x, pl.root.position.z - 5); }
          r.shot(body, i === 0 ? 'sun' : i === 1 ? 'moon' : 'stars');
        },
        onStop: () => {
          sky(false);
          hit.visible = off.visible = haze.visible = false;
          const pl = r.player();
          if (pl) { pl.setPose(null); pl.setLook(0, 0); }
        },
        onTick: (dt, _x, _z, s) => {
          // 빛은 길을 따라 움직이고(해는 지며 내려간다), 시선 테는 게이지를 따른다. 아브람의 고개가 시선을 따라간다
          const k = Math.min(1, band.time / (tr.need * 1.6));
          const sy = SKY_Y[i][0] + (SKY_Y[i][1] - SKY_Y[i][0]) * k;
          place(body, band.center, sy);
          place(hit, s.marker, sy); place(off, s.marker, sy);
          hit.visible = band.onTarget; off.visible = !band.onTarget;
          if (st[0] > 0) { st[0] -= dt; place(haze, band.center + 0.04, sy); haze.visible = st[0] > 0; }
          r.player()?.setLook(0.6, (0.5 - s.marker) * 1.1);
        },
      },
      feedback: (o) => {
        const pl = r.player();
        if (o === 'success') {
          r.sfx('fx_covenant_chime');
          r.burst('divine_beam_motes', at, 2.4, 12);
          pl?.playAction('nod');
          return;
        }
        // 빛을 놓쳤다 — 구름이 덮어 흐려지고 고개를 떨군다 (곧바로 다시 찾는다)
        st[0] = 0.9;
        pl?.playAction('nod');
        r.sfx('bush_rustle');
        r.burst('glory_sparkles', at, 2.0, 3);
      },
      done: () => {
        body.visible = false;
        if (next !== i) return;
        next = i + 1;
        refresh();
        // 그 빛이 진다 → 다음 시간대 (해가 지면 밤). 별 뒤에는 엎드리기 — 새벽빛은 엎드린 뒤
        if (next < 3) setTime(CH4_TIMES[next], 2);
        r.say(tail);
      },
    });
    let begun = false;
    r.add(spec.id, at, {
      label: () => (next === i ? spec.label : null), goal: () => next === i, height: 2.0,
      act: () => {
        if (next !== i) return;
        if (!begun) { begun = true; r.say(head); }
        kit.start();
      },
    });
  });

  // 엎드리기: 지는 것들을 띄우고 거두는 분께 (E — 무릎 꿇어 엎드린다 → 새벽빛 → 결과 장면)
  const ROOF = r.at('roof_center');
  r.add('kneel_maker', ROOF, {
    label: () => (next === 3 ? kneelK.verb : null), goal: () => next === 3, height: 1.2,
    act: () => {
      if (next !== 3) return;
      next = 4;
      const pl = r.player();
      if (pl) { pl.setLook(0, 0); pl.setPose('pray'); }
      r.sfx('fx_divine_presence');
      r.burst('divine_beam_motes', ROOF, 1.0, 16);
      refresh();
      setTime(CH4_TIMES[3], 3);
      r.playResult(() => r.choose('star_answer', (o) => r.playLines(o.lines, () => r.complete())));
    },
  });
}
