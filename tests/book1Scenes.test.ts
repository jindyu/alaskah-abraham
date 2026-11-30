import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import sfxManifest from '../src/data/sfxManifest.json';
import { getChapterSpec, getBook1Spec, type Beat } from '../src/data/chapterSpec/schema';
import { Actor } from '../src/entities/actor';
import {
  createBook1ResultSteps, createBook1ResultEndSteps, spawnFigurine, clearFigurines, figurineOf, setBabelTower, setWallShadow, fireFlare, markIdol,
  placeKeepsake, eyeDepthOf, keepsakeOf, CARVED_IDOL_INDEX, FIGURINE_SCALE,
  createTerahDeathSteps, wearHideCloak,
  createFurnaceMiracleSteps, createHaranSteps, createNimrodTrialSteps, createEsauLentilStewSteps, createUrDepartureSteps, createNightCallingSteps, createBook1IntroSteps,
} from '../src/systems/scenes/book1';

/**
 * 1권 결과 장면 (WP6): 9점 장 형식 F4(인물 동작 ≥2·카메라 이동 ≥1·효과음 ≥2·끝의 스팅어),
 * 자막 = 명세 대사(없는 서술 금지), 갈래별 회수, 무대 세부가 없어도 깨지지 않는 소품 함수.
 */

const SFX = new Set(Object.keys(sfxManifest as Record<string, unknown>));
const N = getBook1Spec().chapters.length;

type Ev = { step: number; kind: string; key?: string; anim?: boolean; x?: number; y?: number; z?: number };

/** 무대 세부를 흉내 낸 가짜 무대 (bare=세부 없이 id·root 만) */
function fakeStage(id: string, bare: boolean): Record<string, unknown> {
  const root = new THREE.Group();
  const st: Record<string, unknown> = { id, root };
  if (bare) return st;
  const pt = (x: number, z: number) => ({ x, z });
  if (id === 'abraham_tent') {
    st.tentDetails = {
      root, hearthLight: new THREE.PointLight(), embers: { points: new THREE.Points() }, smoke: { points: new THREE.Points() },
      anchors: { entrance: pt(0, 5.5), hearth: pt(-2.4, -1), abrahamSeat: pt(-2.6, -3.6), sandTable: pt(2.6, 0.2), sandTableRadius: 1.3,
        figurineSlots: [pt(1.9, 0.55), pt(2.6, -0.35), pt(3.3, 0.55)], sandTableY: 0.16, hangingPole: pt(4, 3), bowRack: pt(5, 2) },
    };
  } else if (id === 'ur_palace') {
    st.palaceDetails = { thronePos: new THREE.Vector3(0, 1.9, -10.8), anchors: { plazaCenter: pt(0, 10.5), processionRoute: [pt(0, 13)], offeringSpot: pt(0, -4.2), debateSpot: pt(0, -3.6), throne: pt(0, -10.8) } };
  } else if (id === 'ur_workshop') {
    const small = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    small.forEach((g, i) => { g.position.set(-4.5 + i, 0.9, -9.5); root.add(g); });
    const large = new THREE.Group();
    large.position.set(0, 0, -9.2);
    root.add(large);
    st.urDetails = { idols: { smallIdols: small, largeIdol: large }, rooftopSpot: { x: 0, y: 3.7, z: -7 }, anchors: { eastGate: pt(31.5, 3), streetStart: pt(0, -2.2), streetRoute: [], patrolA: [], patrolB: [], hideSpots: [] }, actors: [], animals: [] };
  } else if (id === 'ur_furnace') {
    st.furnaceDetails = {
      furnace: { pitPos: new THREE.Vector3(0, 0.6, -3.5), rampPos: new THREE.Vector3(3.4, 2.4, -3.5) },
      throne: { seatPos: new THREE.Vector3(0, 4.4, -11.4) }, spectatorSpot: new THREE.Vector3(-9.2, 1.2, 0.5),
      garden: { hide: () => {}, show: () => { throw new Error('장미 동산을 쓰면 안 된다'); } },
    };
  } else if (id === 'haran') {
    st.haranDetails = { anchors: { entrance: pt(0, -10.2), terahTent: pt(-3.2, 7.8), terahFront: pt(-3, 5), well: pt(-10, -4.5), wellFront: pt(-7.6, -3.8), tentStakes: [], burialHill: pt(12, 0.5), grave: pt(13, -0.2), cairnSlots: [], stonePile: pt(8.6, 1.6) } };
  } else if (id === 'esau_field') {
    st.esauFieldDetails = { anchors: { trail: [], ambushBush: pt(8, -5.5), encounter: pt(11.5, -10.5), chasePath: [pt(11.5, -10.5), pt(6, -7)], exitToJacob: pt(26.5, 26), nimrodCamp: pt(17, -19), hideSpots: [], wadi: [], guards: [pt(13.9, -11.7)] } };
  } else if (id === 'esau_camp') {
    st.esauCampDetails = { anchors: { pot: pt(0, -0.2), jacobTent: pt(-5.5, -3.5), jacobSeat: pt(-1.4, 0.5), esauSeat: pt(1, 0.5), distantTent: pt(12, -21), distantTentY: 4 } };
  }
  return st;
}

const STAGE_OF = ['abraham_tent', 'abraham_tent', 'ur_palace', 'ur_workshop', 'ur_workshop', 'ur_workshop', 'ur_palace', 'ur_furnace', 'ur_workshop', 'haran', 'abraham_tent', 'esau_field', 'esau_camp'];

function makeCtx(opts: { stage?: string; bare?: boolean; noStageManager?: boolean } = {}) {
  const ev: Ev[] = [];
  const cur = { step: 0, anim: false };
  const push = (e: Omit<Ev, 'step' | 'anim'>) => ev.push({ ...e, step: cur.step, anim: cur.anim });
  const scene = new THREE.Scene();
  const sm = {
    stage: opts.stage ? fakeStage(opts.stage, !!opts.bare) : null as Record<string, unknown> | null,
    loadStage(id: string) { this.stage = fakeStage(id, !!opts.bare); push({ kind: 'load', key: id }); return this.stage; },
  };
  const hud = {
    cinematicTitle: null as string | null, fade: 0,
    flash: () => push({ kind: 'flash' }), fadeTo: (inn: boolean) => push({ kind: inn ? 'fadeIn' : 'fadeOut' }),
    toast: () => {}, celebrate: () => {}, unlockCodex: () => {},
  };
  const audio = {
    playSfx: (k: string) => push({ kind: 'sfx', key: k }),
    playBgm: (k: string) => push({ kind: 'bgm', key: k }),
    stopBgm: () => push({ kind: 'stopBgm' }),
    playAmbience: (k: string) => push({ kind: 'amb', key: k }),
  };
  const renderer = {
    setTilt: () => {}, setFraming: () => {}, toVista: () => {}, shake: () => {},
    resetTilt: () => push({ kind: 'resetTilt' }), setGradePreset: (n: string) => push({ kind: 'grade', key: n }),
  };
  const player = { root: new THREE.Group(), face: () => {} };
  const c = {
    renderer, hud, audio, player, scene,
    particles: { emit: () => {} },
    beam: { strength: 0, at: () => {} },
    stageManager: opts.noStageManager ? undefined : sm,
    setCameraFocus: (x: number, y: number, z: number) => push({ kind: 'cam', x, y, z }),
  };
  return { c: c as any, ev, cur, sm, hud, player, scene };
}

/** 단계를 끝까지 돌리며 사건을 모은다 (animate 는 0 · 0.5 · 1 로) */
function run(steps: any[], ctx: ReturnType<typeof makeCtx>): string[] {
  const caps: string[] = [];
  // 인물 동작을 기록하되 원래 동작은 그대로 (순서를 단계 번호와 함께 남긴다)
  const proto = Actor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const names: Array<[string, string]> = [['setPose', 'pose'], ['showBubble', 'emote'], ['face', 'face'], ['updateAnimation', 'walk']];
  const originals = names.map(([m]) => proto[m]);
  names.forEach(([m, kind], i) => {
    proto[m] = function (this: Actor, ...args: unknown[]) {
      ctx.ev.push({ step: ctx.cur.step, anim: ctx.cur.anim, kind: `actor:${kind}` });
      return originals[i].apply(this, args);
    };
  });
  try {
    steps.forEach((s, i) => {
      ctx.cur.step = i;
      ctx.cur.anim = false;
      if (typeof s.do === 'function') s.do();
      else if (typeof s.animate === 'number') { ctx.cur.anim = true; s.frame(0); s.frame(0.5); s.frame(1); }
      else if (typeof s.caption === 'string') { caps.push(s.caption); ctx.ev.push({ step: i, anim: false, kind: 'caption', key: s.caption }); }
    });
  } finally {
    names.forEach(([m], i) => { proto[m] = originals[i]; });
  }
  return caps;
}

function payoffLines(chapter: number, choiceId: string, tag: string): Beat[] {
  for (const ch of getBook1Spec().chapters) for (const q of ch.choices) if (q.id === choiceId) return q.payoffs.find((p) => p.chapter === chapter)?.lines[tag] ?? [];
  return [];
}

describe('1권 결과 장면: 9점 장 형식 F4', () => {
  for (let ch = 0; ch < N; ch++) {
    it(`${ch}장: 동작 ≥2 · 카메라 이동 ≥1 · 효과음 ≥2(모두 있는 키) · 끝의 스팅어 · 깨끗한 정리`, () => {
      const spec = getChapterSpec(ch)!;
      const ctx = makeCtx({ stage: STAGE_OF[ch] });
      const caps = run(createBook1ResultSteps(ch, ctx.c, () => undefined), ctx);
      const ev = ctx.ev;

      // 인물 동작: 첫 준비 단계 뒤의 자세·감정·걷기
      const acts = ev.filter((e) => e.step > 0 && (e.kind === 'actor:pose' || e.kind === 'actor:emote' || e.kind === 'actor:walk'));
      expect(acts.length, `${ch}장 인물 동작`).toBeGreaterThanOrEqual(2);

      // 카메라 이동: animate 안에서 초점이 실제로 움직인다
      const animCams = ev.filter((e) => e.kind === 'cam' && e.anim);
      const moved = new Set(animCams.map((e) => e.step)).size > 0 && animCams.some((a) => animCams.some((b) => a.step === b.step && (a.x !== b.x || a.y !== b.y || a.z !== b.z)));
      expect(moved, `${ch}장 카메라 이동`).toBe(true);

      // 효과음
      const keys = ev.filter((e) => e.kind === 'sfx').map((e) => e.key!);
      for (const k of keys) expect(SFX.has(k), `${ch}장 효과음 키 ${k}`).toBe(true);
      expect(new Set(keys).size, `${ch}장 효과음 종류`).toBeGreaterThanOrEqual(2);

      // 스팅어: 명세의 스팅어가 대사 절반 이상이 지난 뒤에 울린다
      const sting = spec.audio.stingers[0];
      const at = ev.findIndex((e) => e.kind === 'sfx' && e.key === sting);
      expect(at, `${ch}장 스팅어 ${sting}`).toBeGreaterThanOrEqual(0);
      const shownBefore = ev.slice(0, at).filter((e) => e.kind === 'caption').length;
      expect(shownBefore, `${ch}장 스팅어 위치`).toBeGreaterThanOrEqual(Math.ceil(spec.result.lines.length / 2));

      // 정리: 주인공이 보이고, 제목 띠·연출 인물·실루엣이 남지 않는다
      expect(ctx.player.root.visible).toBe(true);
      expect(ctx.hud.cinematicTitle).toBeNull();
      expect(ev.some((e) => e.kind === 'resetTilt')).toBe(true);
      const leftovers: string[] = [];
      for (const host of [ctx.sm.stage!.root as THREE.Object3D, ctx.scene]) host.traverse((o) => { if (o.userData.b1Temp) leftovers.push(o.name || o.type); });
      expect(leftovers, `${ch}장 남은 연출 물체`).toEqual([]);
      expect(caps.length).toBe(spec.result.lines.length);
    });
  }

  it('모든 장의 자막은 명세 결과 대사 그대로, 순서대로다 (덧붙인 서술 없음)', () => {
    for (let ch = 0; ch < N; ch++) {
      const ctx = makeCtx({ stage: STAGE_OF[ch] });
      const caps = run(createBook1ResultSteps(ch, ctx.c, () => undefined), ctx);
      expect(caps, `${ch}장`).toEqual(getChapterSpec(ch)!.result.lines.map((b) => b.text));
    }
  });

  it('자막 단계는 명세의 화자·출처를 싣는다 (여호와는 초상 없는 금빛 voice)', () => {
    for (const ch of [1, 4]) {
      const ctx = makeCtx({ stage: STAGE_OF[ch] });
      const steps = createBook1ResultSteps(ch, ctx.c, () => undefined) as any[];
      const god = steps.filter((s) => s.speaker === '여호와');
      expect(god.length, `${ch}장`).toBeGreaterThan(0);
      for (const s of god) { expect(s.style).toBe('voice'); expect(s.src).toBe('bible'); expect(s.cite).toBeTruthy(); }
    }
  });

  it('장면 음악: 1장 현재층·4장 부르심·7장 정적·12장 무음 뒤 희망의 주제', () => {
    const music = (ch: number) => {
      const ctx = makeCtx({ stage: STAGE_OF[ch] });
      run(createBook1ResultSteps(ch, ctx.c, () => undefined), ctx);
      return ctx.ev.filter((e) => e.kind === 'bgm' || e.kind === 'stopBgm').map((e) => e.key ?? e.kind);
    };
    expect(music(1)).toContain('bgm_ancient_memory');
    expect(music(4)).toContain('bgm_divine_call');
    expect(music(7)).toContain('stopBgm');
    const m12 = music(12);
    expect(m12.indexOf('stopBgm')).toBeGreaterThanOrEqual(0);
    expect(m12.indexOf('bgm_hope_legacy')).toBeGreaterThan(m12.indexOf('stopBgm'));
  });

  it('1장 결과는 전설 → 현재 전환을 거쳐 마지막 두 줄을 현재층으로', () => {
    const ctx = makeCtx({ stage: 'abraham_tent' });
    run(createBook1ResultSteps(1, ctx.c, () => undefined), ctx);
    const ev = ctx.ev;
    const present = ev.findIndex((e) => e.kind === 'grade' && e.key === 'present');
    const caps = ev.filter((e) => e.kind === 'caption');
    expect(present).toBeGreaterThan(ev.indexOf(caps[caps.length - 3]));
    expect(present).toBeLessThan(ev.indexOf(caps[caps.length - 2]));
  });

  it('12장 마지막 줄은 검은 화면 위, 끝나면 화면을 되돌린다', () => {
    const ctx = makeCtx({ stage: 'esau_camp' });
    run(createBook1ResultSteps(12, ctx.c, () => undefined), ctx);
    const ev = ctx.ev;
    const caps = ev.filter((e) => e.kind === 'caption');
    const out = ev.findIndex((e) => e.kind === 'fadeOut');
    expect(out).toBeGreaterThan(ev.indexOf(caps[caps.length - 2]));
    expect(out).toBeLessThan(ev.indexOf(caps[caps.length - 1]));
    expect(ev.findIndex((e) => e.kind === 'fadeIn')).toBeGreaterThan(ev.indexOf(caps[caps.length - 1]));
  });

  it('7장 풀무불: 장미 동산·넷째 사람·천사 없이, 하란의 죽음이 있다', () => {
    const ctx = makeCtx({ stage: 'ur_furnace' });
    const all = run(createBook1ResultSteps(7, ctx.c, () => undefined), ctx).join('|');
    for (const w of ['장미', '넷째', '또 하나', '천사', '네 사람']) expect(all).not.toContain(w);
    expect(all).toContain('하란은 불 속에 던져졌고');
    expect(all).toContain('우연이다');
  });

  it('없는 장은 빈 배열, 11장만 맺음 대사(endLines)가 따로 있다', () => {
    const ctx = makeCtx({ stage: 'esau_field' });
    expect(createBook1ResultSteps(99, ctx.c, () => undefined)).toEqual([]);
    expect(createBook1ResultSteps(-1, ctx.c, () => undefined)).toEqual([]);
    const end = run(createBook1ResultEndSteps(11, ctx.c), ctx);
    expect(end).toEqual(getChapterSpec(11)!.result.endLines!.map((b) => b.text));
    expect(createBook1ResultEndSteps(7, ctx.c)).toEqual([]);
  });

  it('11장 결과 뒤 주인공(에서)은 추격이 이어질 자리에 선다', () => {
    const ctx = makeCtx({ stage: 'esau_field' });
    run(createBook1ResultSteps(11, ctx.c, () => undefined), ctx);
    const p = ctx.player.root.position;
    expect(Math.hypot(p.x - 6, p.z + 7)).toBeLessThan(0.5);
  });
});

describe('1권 2차 연출 (읽기·소리·시간대)', () => {
  it('9장 데라의 죽음: 명세 대사 그대로, 슬픔의 곡·sting_grief, 다가갔다가 물러나는 카메라, 깨끗한 정리', () => {
    const ctx = makeCtx({ stage: 'haran' });
    const caps = run(createTerahDeathSteps(ctx.c, () => undefined), ctx);
    expect(caps).toEqual(getChapterSpec(9)!.interactions.find((i) => i.id === 'terah_death')!.lines.map((b) => b.text));
    const ev = ctx.ev;
    expect(ev.some((e) => e.kind === 'bgm' && e.key === 'bgm_lament')).toBe(true);
    const grief = ev.findIndex((e) => e.kind === 'sfx' && e.key === 'sting_grief');
    expect(grief).toBeGreaterThan(ev.findIndex((e) => e.kind === 'caption'));
    expect(ev.filter((e) => e.kind === 'cam' && e.anim).length).toBeGreaterThan(2);
    expect(ev.filter((e) => e.step > 0 && (e.kind === 'actor:pose' || e.kind === 'actor:emote')).length).toBeGreaterThanOrEqual(2);
    expect(ctx.player.root.visible).toBe(true);
    const left: string[] = [];
    (ctx.sm.stage!.root as THREE.Object3D).traverse((o) => { if (o.userData.b1Temp) left.push(o.name); });
    expect(left).toEqual([]);
    // 무대 세부가 없어도 돈다
    const bare = makeCtx({ stage: 'haran', bare: true });
    expect(() => run(createTerahDeathSteps(bare.c, () => undefined), bare)).not.toThrow();
  });

  it('2장 니므롯은 짐승 가죽 겉옷을 두른다 (11·12장 가죽옷 회수의 씨앗), 두 번 입히지 않는다', () => {
    const a = new Actor('n', 'nimrod');
    wearHideCloak(a);
    wearHideCloak(a);
    let n = 0;
    a.root.traverse((o) => { if (o.name === 'b1_hide_cloak') n++; });
    expect(n).toBe(1);
    const ctx = makeCtx({ stage: 'ur_palace' });
    const steps = createBook1ResultSteps(2, ctx.c, () => undefined) as any[];
    steps[0].do();
    let worn = 0;
    (ctx.sm.stage!.root as THREE.Object3D).traverse((o) => { if (o.name === 'b1_hide_cloak') worn++; });
    expect(worn).toBe(1);
  });

  it('4장은 빛기둥에서 부르심의 곡이 시작되고(바라보는 동안은 침묵), 7장 하란 때는 아브람 때와 다른 불 소리, 사흘에는 바람과 잦아든 불', () => {
    const c4 = makeCtx({ stage: 'ur_workshop' });
    run(createBook1ResultSteps(4, c4.c, () => undefined), c4);
    const firstBgm = c4.ev.findIndex((e) => e.kind === 'bgm');
    expect(c4.ev[firstBgm].key).toBe('bgm_divine_call');
    expect(c4.ev[firstBgm].step).toBeGreaterThan(0);
    const c7 = makeCtx({ stage: 'ur_furnace' });
    run(createBook1ResultSteps(7, c7.c, () => undefined), c7);
    const k = c7.ev.filter((e) => e.kind === 'sfx').map((e) => e.key);
    expect(k.filter((x) => x === 'fire_burst').length).toBe(1);
    expect(k).toContain('fire_ignite');
    expect(c7.ev.some((e) => e.kind === 'amb' && e.key === 'amb_fire_aftermath')).toBe(true);
  });

  it('12장 마지막 정지: 원경 장막 곁의 불빛은 꺼지고 솥 곁에만 불빛, 끝나면 되돌린다', () => {
    const ctx = makeCtx({ stage: 'esau_camp' });
    const root = ctx.sm.stage!.root as THREE.Group;
    const far = new THREE.PointLight(0xffaa66, 2);
    far.position.set(12, 4, -21);
    root.add(far);
    const steps = createBook1ResultSteps(12, ctx.c, () => undefined) as any[];
    let sawDark = false;
    const fade = steps.findIndex((s) => typeof s.do === 'function' && String(s.do).includes('fadeTo(false'));
    steps.forEach((s, i) => {
      if (typeof s.do === 'function') s.do(); else if (typeof s.animate === 'number') { s.frame(0); s.frame(1); }
      if (i === fade) { sawDark = far.intensity === 0 && !!root.getObjectByName('b1_pot_glow'); }
    });
    expect(sawDark).toBe(true);
    expect(far.intensity).toBe(2);
    expect(root.getObjectByName('b1_pot_glow')).toBeUndefined();
  });
});

describe('1권 결과 장면: 선택 회수', () => {
  it('7장: 3장 노인 손님(customer_answer)의 갈래마다 군중 속 노인의 반응이 다르다', () => {
    const spec = getChapterSpec(7)!;
    const tags = getChapterSpec(3)!.choices.find((q) => q.id === 'customer_answer')!.options.map((o) => o.tag);
    const seen = new Set<string>();
    for (const tag of tags) {
      const ctx = makeCtx({ stage: 'ur_furnace' });
      const caps = run(createBook1ResultSteps(7, ctx.c, (id) => (id === 'customer_answer' ? tag : undefined)), ctx);
      const extra = payoffLines(7, 'customer_answer', tag).map((b) => b.text);
      expect(extra.length).toBeGreaterThan(0);
      // 명세 대사 + 그 갈래의 회수 대사만, 회수 대사는 던지기 전 군중 속에서 (니므롯 → 하란으로 치닫는 흐름을 끊지 않는다)
      expect(caps.filter((x) => !extra.includes(x))).toEqual(spec.result.lines.map((b) => b.text));
      for (const x of extra) expect(caps).toContain(x);
      expect(caps.indexOf(extra[extra.length - 1])).toBeLessThan(caps.indexOf(spec.result.lines[0].text));
      const uh = caps.indexOf('우연이다! 우연이야!');
      expect(caps.slice(uh, uh + 6).some((x) => extra.includes(x)), '우연이다 → 하란 사이에 노인이 끼지 않는다').toBe(false);
      seen.add(caps.join('|'));
    }
    expect(seen.size).toBe(tags.length);
    // 선택이 없으면 노인도 없다
    const ctx = makeCtx({ stage: 'ur_furnace' });
    run(createBook1ResultSteps(7, ctx.c, () => undefined), ctx);
  });

  it('3·5장: 깎은 신상의 눈 표식이 craft_eyes 갈래를 따른다', () => {
    for (const ch of [3, 5]) {
      const marks: string[] = [];
      for (const tag of [undefined, ...getChapterSpec(3)!.choices.find((q) => q.id === 'craft_eyes')!.options.map((o) => o.tag)]) {
        const ctx = makeCtx({ stage: 'ur_workshop' });
        run(createBook1ResultSteps(ch, ctx.c, (id) => (id === 'craft_eyes' ? tag : undefined)), ctx);
        const idol = (ctx.sm.stage as any).urDetails.idols.smallIdols[CARVED_IDOL_INDEX] as THREE.Group;
        const m = idol.getObjectByName('b1_eye_mark');
        marks.push(m ? String(m.children.length) : 'none');
      }
      expect(marks[0], `${ch}장 선택 없음`).toBe('none');
      expect(new Set(marks).size, `${ch}장`).toBe(3);
    }
  });

  it('9장: 8장에서 꾸린 유품(pack_keepsake)이 돌무지 곁에 남는다 — 갈래마다 다른 물건', () => {
    const tags = getChapterSpec(8)!.choices.find((q) => q.id === 'pack_keepsake')!.options.map((o) => o.tag);
    const shapes = new Set<string>();
    for (const tag of tags) {
      const ctx = makeCtx({ stage: 'haran' });
      run(createBook1ResultSteps(9, ctx.c, (id) => (id === 'pack_keepsake' ? tag : undefined)), ctx);
      const k = (ctx.sm.stage!.root as THREE.Group).getObjectByName('b1_keepsake');
      expect(k, tag).toBeTruthy();
      let verts = 0;
      k!.traverse((o) => { if (o instanceof THREE.Mesh) verts += o.geometry.getAttribute('position').count; });
      shapes.add(String(verts));
    }
    expect(shapes.size).toBe(tags.length);
    const none = makeCtx({ stage: 'haran' });
    run(createBook1ResultSteps(9, none.c, () => undefined), none);
    expect((none.sm.stage!.root as THREE.Group).getObjectByName('b1_keepsake')).toBeUndefined();
  });

  it('갈래 이름 → 소품 종류는 명세의 선택지 순서를 따른다', () => {
    const eyes = getChapterSpec(3)!.choices.find((q) => q.id === 'craft_eyes')!.options.map((o) => o.tag);
    expect(eyes.map(eyeDepthOf)).toEqual(['deep', 'shallow']);
    const keep = getChapterSpec(8)!.choices.find((q) => q.id === 'pack_keepsake')!.options.map((o) => o.tag);
    expect(keep.map(keepsakeOf)).toEqual(['robe', 'chisel', 'camel']);
    expect(eyeDepthOf(undefined)).toBeNull();
    expect(keepsakeOf('없는 갈래')).toBeNull();
  });
});

describe('1권 무대 소품 함수', () => {
  it('무대 세부가 없거나 무대 관리자가 없어도 던지지 않는다', () => {
    for (const ctx of [makeCtx({ stage: 'abraham_tent', bare: true }), makeCtx({ noStageManager: true }), makeCtx({ stage: 'haran' })]) {
      expect(() => {
        spawnFigurine(ctx.c, 'noah', 0);
        spawnFigurine(ctx.c, 'builder', { x: 1, z: 1 });
        clearFigurines(ctx.c);
        setBabelTower(ctx.c, 7);
        setBabelTower(ctx.c, 10, true);
        markIdol(ctx.c, 1, 'deep');
        markIdol(ctx.c, 1, null);
        setWallShadow(ctx.c, true);
        setWallShadow(ctx.c, false);
        fireFlare(ctx.c, 1);
        placeKeepsake(ctx.c, undefined, 0, 0);
      }).not.toThrow();
    }
  });

  it('결과 장면도 무대 세부 없이 끝까지 돈다', () => {
    for (let ch = 0; ch < N; ch++) {
      const ctx = makeCtx({ stage: STAGE_OF[ch], bare: true });
      expect(() => run(createBook1ResultSteps(ch, ctx.c, () => undefined), ctx), `${ch}장`).not.toThrow();
      expect(ctx.player.root.visible).toBe(true);
    }
  });

  it('모래판 인형: 자리(figurineSlots)·모래판 높이에 작게, 같은 종류는 옮기고, 지우면 사라진다', () => {
    const ctx = makeCtx({ stage: 'abraham_tent' });
    const tent = (ctx.sm.stage as any).tentDetails;
    spawnFigurine(ctx.c, 'shem', 0);
    spawnFigurine(ctx.c, 'ham', 1);
    spawnFigurine(ctx.c, 'ham', 2);
    spawnFigurine(ctx.c, 'builder', 0);
    spawnFigurine(ctx.c, 'builder', 1);
    const ham = figurineOf(ctx.c, 'ham')!;
    expect(ham.root.position.x).toBeCloseTo(tent.anchors.figurineSlots[2].x);
    expect(ham.root.position.y).toBeCloseTo(tent.anchors.sandTableY);
    expect(ham.root.scale.x).toBeLessThan(FIGURINE_SCALE * 1.5);
    const figs = () => (tent.root as THREE.Group).children.filter((o) => o.name.startsWith('figurine_')).length;
    expect(figs()).toBe(4);
    clearFigurines(ctx.c);
    expect(figs()).toBe(0);
    expect(figurineOf(ctx.c, 'ham')).toBeUndefined();
  });

  it('바벨탑: 단 수만큼 보이고, 무너지면 금과 흩어진 모래가 보인다', () => {
    const ctx = makeCtx({ stage: 'abraham_tent' });
    const root = (ctx.sm.stage as any).root as THREE.Group;
    setBabelTower(ctx.c, 6);
    const tower = root.getObjectByName('sand_tower')!;
    const layers = tower.children.slice(0, 10);
    expect(layers.filter((l) => l.visible).length).toBe(6);
    setBabelTower(ctx.c, 10);
    expect(layers.filter((l) => l.visible).length).toBe(10);
    expect(tower.children.slice(10).some((o) => o.visible)).toBe(false);
    setBabelTower(ctx.c, 10, true);
    expect(tower.children.slice(10).every((o) => o.visible)).toBe(true);
    expect(layers[9].rotation.z).not.toBe(0);
    setBabelTower(ctx.c, 0);
    expect(layers.filter((l) => l.visible).length).toBe(0);
  });

  it('벽 그림자와 화로 불꽃', () => {
    const ctx = makeCtx({ stage: 'abraham_tent' });
    const root = (ctx.sm.stage as any).root as THREE.Group;
    setWallShadow(ctx.c, true);
    const s = root.getObjectByName('wall_shadow_nimrod')!;
    expect(s.visible).toBe(true);
    expect(s.position.z).toBeLessThan(-5);
    setWallShadow(ctx.c, false);
    expect(s.visible).toBe(false);
    fireFlare(ctx.c, 1);
    const lights = root.children.filter((o) => o instanceof THREE.PointLight) as THREE.PointLight[];
    expect(lights.some((l) => l.intensity > 0)).toBe(true);
  });
});

describe('예전 이름(개발 훅·장 논리)', () => {
  it('별칭은 결과 장면을 돌려주고, 끝에 콜백을 부른다', () => {
    const ctx = makeCtx({ stage: 'ur_furnace' });
    expect(run(createFurnaceMiracleSteps(ctx.c), ctx)).toEqual(getChapterSpec(7)!.result.lines.map((b) => b.text));
    for (const [make, ch] of [[createUrDepartureSteps, 8], [createHaranSteps, 9], [createNightCallingSteps, 4]] as const) {
      const x = makeCtx({ stage: STAGE_OF[ch] });
      expect(run((make as any)(x.c), x), make.name).toEqual(getChapterSpec(ch)!.result.lines.map((b) => b.text));
    }
    let done = 0;
    const t = makeCtx({ stage: 'ur_palace' });
    run(createNimrodTrialSteps(t.c, () => done++), t);
    const e = makeCtx({ stage: 'esau_camp' });
    run(createEsauLentilStewSteps(e.c, () => done++), e);
    expect(done).toBe(2);
    const i = makeCtx({ stage: 'abraham_tent' });
    expect(run(createBook1IntroSteps(i.c), i)).toEqual([]);
    expect(i.hud.cinematicTitle).toBeNull();
  });
});
