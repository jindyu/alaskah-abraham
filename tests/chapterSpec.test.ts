import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import sfxManifest from '../src/data/sfxManifest.json';
import { getBook1Spec, validateBookSpec, allBeats, chapterBeats, normalizeLine } from '../src/data/chapterSpec/schema';
import { resolvePortraitKey } from '../src/ui/portraits';
import { STAGING } from '../src/systems/scenes/staging/chapterStaging';

/** 1권 장 명세 (docs/BOOK1_PLAN.md §2 「9점 장 형식」, §3) */
const spec = getBook1Spec();
const known = (name: string) => resolvePortraitKey(name) !== null;

describe('1권 장 명세 (chapterSpec/book1.json)', () => {
  it('형식 검사기를 오류 없이 통과한다 (13장, 대사·도입·kit·선택·회수·중복·화자)', () => {
    const errors = validateBookSpec(spec, { isKnownSpeaker: known, chapterCount: 13 });
    expect(errors, errors.join('\n')).toEqual([]);
  });

  it('13장, 장 번호 0..12, 저장 키(slug)가 그대로다', () => {
    expect(spec.chapters.map((c) => c.chapter)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(spec.chapters[0].slug).toBe('000_noahs_curse');
    expect(spec.chapters[12].slug).toBe('100_lentil_stew');
  });

  it('모든 대사에 text·en·src 가 있고, 전승·성경 줄은 cite 를 데이터로 갖는다 (본문에 표지 문구를 붙이지 않는다)', () => {
    const beats = allBeats(spec);
    expect(beats.length).toBeGreaterThan(200);
    for (const { where, beat } of beats) {
      expect(beat.text.length, where).toBeGreaterThan(0);
      expect(beat.en.length, where).toBeGreaterThan(0);
      expect(['bible', 'tradition', 'story']).toContain(beat.src);
      if (beat.src !== 'story') expect(beat.cite, `${where} ${beat.text}`).toBeTruthy();
      expect(beat.text.startsWith('전해오는 이야기에 따르면'), `${where}: 습관적 표지 문구`).toBe(false);
      expect(beat.text.length, `${where}: 너무 긴 줄 ${beat.text}`).toBeLessThanOrEqual(70);
    }
  });

  it('도입은 4줄 이하, 그 장의 결과 낱말이 없고, 목표는 패널(goal)에만 — 마지막 줄은 할 일을 암시하는 장면 안의 한 줄', () => {
    for (const c of spec.chapters) {
      expect(c.intro.length, `${c.chapter}장`).toBeLessThanOrEqual(4);
      expect(c.introForbidden.length, `${c.chapter}장 금지어`).toBeGreaterThan(0);
      for (const b of c.intro) for (const w of c.introForbidden) expect(b.text.includes(w), `${c.chapter}장 도입에 「${w}」`).toBe(false);
      expect(c.goal.ko.trim().length, `${c.chapter}장 목표`).toBeGreaterThan(0);
      expect(c.goal.en.trim().length, `${c.chapter}장 목표 영어`).toBeGreaterThan(0);
      const last = c.intro[c.intro.length - 1];
      expect(last.text, `${c.chapter}장 도입 마지막 줄이 목표 문구를 되풀이`).not.toBe(c.goal.ko);
      // 서술(화자 없음)이 「~하자.」로 끝나면 목표를 한 번 더 말하는 것이다 — 인물의 말이나 그림이어야 한다
      if (!last.speaker) expect(last.text.trim(), `${c.chapter}장 도입 마지막 줄이 지시문`).not.toMatch(/자\.?$/);
    }
  });

  it('읽기 부담: 6장 니므롯의 물음은 카드 위젯(prompts)에, 12장 회수 대사는 네 동사 사이(afterStep)에 있다', () => {
    const cards = spec.chapters[6].kit.find((k) => k.id === 'element_cards')!;
    expect(cards.prompts?.length).toBe(cards.count);
    for (const p of cards.prompts!) expect(p.speaker).toBe('니므롯');
    for (const id of ['round_fire', 'round_water', 'round_cloud', 'round_wind']) expect(spec.chapters[6].interactions.find((i) => i.id === id)!.lines).toEqual([]);
    const verbs = spec.chapters[12].kit.find((k) => k.id === 'four_verbs')!;
    expect(verbs.afterStep?.map((a) => a.payoff)).toEqual(['nimrod_strike', 'esau_heart_2']);
    // 결과·상호작용 대사 수 상한 (1차 채점에서 읽기가 많았던 장)
    const spoken = (n: number) => chapterBeats(spec.chapters[n]).filter((b) => !/:(intro|payoff|choice|kit)/.test(b.where)).length;
    expect(spoken(6), '6장').toBeLessThanOrEqual(4);
    expect(spoken(12), '12장').toBeLessThanOrEqual(5);
  });

  it('소리: 모든 배경음·환경음·스팅어 키가 실제 파일이고, 순간별 음악(cues)이 장 안의 자리를 가리킨다', () => {
    const root = path.resolve(__dirname, '../public/audio');
    const sfx = new Set(Object.keys(sfxManifest as Record<string, unknown>));
    for (const c of spec.chapters) {
      const a = c.audio;
      const bgms = [a.bgm, a.preludeBgm, ...(a.cues ?? []).map((q) => q.bgm)].filter((k): k is string => !!k);
      const ambs = [a.ambience, a.preludeAmbience, a.lateAmbience, ...(a.cues ?? []).map((q) => q.ambience)].filter((k): k is string => !!k);
      for (const k of bgms) expect(fs.existsSync(path.join(root, 'bgm', `${k}.ogg`)), `${c.chapter}장 ${k}`).toBe(true);
      for (const k of ambs) expect(fs.existsSync(path.join(root, 'ambience', `${k}.ogg`)), `${c.chapter}장 ${k}`).toBe(true);
      for (const k of a.stingers) expect(sfx.has(k), `${c.chapter}장 스팅어 ${k}`).toBe(true);
    }
    // 장면마다 다른 스팅어 (같은 소리가 다른 뜻으로 쓰이지 않게) — 0·11장의 니므롯 수미상관, 7·10장의 애도(하란의 죽음 · 아브라함을 보는 마지막 화면)만 같다
    const st = spec.chapters.map((c) => c.audio.stingers[0]);
    const dup = st.filter((k, i) => st.indexOf(k) !== i);
    expect([...dup].sort()).toEqual(['sting_grief', 'sting_ominous']);
    expect(spec.chapters[7].audio.stingers[0]).toBe('sting_grief');
    expect(spec.chapters[10].audio.stingers[0]).toBe('sting_grief');
    // 1장 바벨은 계시의 스팅어 (명세 direction). 다른 권의 신호음(약혼·이삭과 리브가)을 1권 스팅어로 쓰지 않는다
    expect(spec.chapters[1].audio.stingers[0]).toBe('sting_revelation');
    for (const c of spec.chapters) for (const k of c.audio.stingers) expect(['betrothal_chime', 'isaac_rebekah_meet']).not.toContain(k);
    // 순간별 음악 (2차 계획): 4장은 빛기둥에서만 부르심의 곡, 12장 본편은 침묵
    expect(spec.chapters[4].audio.bgm).toBeNull();
    expect(spec.chapters[4].audio.cues).toEqual([{ at: 'result', bgm: 'bgm_divine_call' }]);
    expect(spec.chapters[12].audio.bgm).toBeNull();
    expect(spec.chapters[9].audio.cues?.[0]).toEqual({ at: 'terah_death', bgm: 'bgm_lament' });
  });

  it('첫 화면이 이것이 아브라함이 손자에게 들려주는 이야기임을 밝힌다', () => {
    const first = spec.chapters[0].intro[0].text;
    expect(first).toContain('아브라함');
    expect(first).toContain('에서');
    expect(first).toContain('이야기');
  });

  it('장마다 손으로 하는 행동(kit)이 1개 이상', () => {
    for (const c of spec.chapters) expect(c.kit.length, `${c.chapter}장`).toBeGreaterThanOrEqual(1);
  });

  it('선택은 4개 이상, 모두 2갈래 이상이고, 각 선택은 뒤 장(또는 2·6권)에서 갈래마다 다르게 회수된다', () => {
    const choices = spec.chapters.flatMap((c) => c.choices.map((ch) => ({ c, ch })));
    expect(choices.length).toBeGreaterThanOrEqual(4);
    for (const { c, ch } of choices) {
      expect(ch.options.length, ch.id).toBeGreaterThanOrEqual(2);
      expect(ch.payoffs.length, ch.id).toBeGreaterThanOrEqual(1);
      const inBook = ch.payoffs.filter((p) => (p.book ?? 1) === 1);
      if (!spec.crossBookChoices.includes(ch.id)) expect(inBook.length, `${ch.id} 1권 안 회수`).toBeGreaterThanOrEqual(1);
      for (const p of inBook) {
        expect(p.chapter!, ch.id).toBeGreaterThan(c.chapter);
        const texts = ch.options.map((o) => p.lines[o.tag].map((b) => b.text).join('|'));
        expect(new Set(texts).size, `${ch.id} 회수가 갈래마다 다르다`).toBe(ch.options.length);
      }
    }
  });

  it('2권이 읽는 1권 선택의 갈래 이름이 유지된다 (palace_answer, haran_depart)', () => {
    const tagsOf = (id: string) => spec.chapters.flatMap((c) => c.choices).find((ch) => ch.id === id)!.options.map((o) => o.tag);
    expect(tagsOf('palace_answer')).toEqual(expect.arrayContaining(['담대히 선포', '침묵으로 맞섬']));
    expect(tagsOf('haran_depart')).toEqual(expect.arrayContaining(['아버지를 기리며', '새벽에 서둘러']));
    // 새 갈래는 2권이 아직 모르면 기존 갈래로 읽힌다
    const palace = spec.chapters[6].choices.find((ch) => ch.id === 'palace_answer')!;
    for (const o of palace.options) if (!['담대히 선포', '침묵으로 맞섬'].includes(o.tag)) expect(o.book2Alias).toBeTruthy();
  });

  it('권 전체에서 같은 문장이 두 번 나오지 않는다 (허용 목록 제외)', () => {
    const allow = new Set(spec.dupAllowlist.map(normalizeLine));
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const { where, beat } of allBeats(spec)) {
      const k = normalizeLine(beat.text);
      if (k.length < 2 || allow.has(k)) continue;
      if (seen.has(k)) dupes.push(`${beat.text} (${seen.get(k)} / ${where})`);
      else seen.set(k, where);
    }
    expect(dupes).toEqual([]);
  });

  it('모든 화자는 초상화가 있는 이름이거나 허용 목록에 있다', () => {
    for (const { where, beat } of allBeats(spec)) {
      if (!beat.speaker) continue;
      expect(known(beat.speaker) || spec.extraSpeakers.includes(beat.speaker), `${where} ${beat.speaker}`).toBe(true);
    }
  });

  it('풀무불(7장): 장미 동산·넷째 사람이 없고, 결박만 타고, 하란의 죽음이 있다', () => {
    const txt = chapterBeats(spec.chapters[7]).map((b) => b.beat.text).join('\n');
    expect(txt).not.toMatch(/장미|동산|또 하나|넷째/);
    expect(txt).toContain('줄만 타서');
    expect(txt).toMatch(/하란은 불 속에 던져졌고/);
  });

  it('들판(11장): 죽이는 장면은 연출 메모에서 실루엣과 컷으로 처리하고, 경외 갈래 전용 선택지가 있다', () => {
    const c = spec.chapters[11];
    expect(c.result.direction).toContain('실루엣');
    const strike = c.choices.find((ch) => ch.id === 'nimrod_strike')!;
    expect(strike.options.some((o) => o.requires?.pick === 'esau_heart_1')).toBe(true);
  });

  it('액자를 6권 끝으로 미룬다 (D1=B): 12장은 불 꺼진 장막과 약속으로 닫고, 6권 고리는 3~5줄이다', () => {
    const last = spec.chapters[12];
    const txt = chapterBeats(last).filter((b) => !b.where.includes('payoff')).map((b) => b.beat.text).join('\n');
    expect(txt).not.toContain('애곡');
    expect(last.result.direction).toContain('불 꺼진');
    const hook = spec.book6Hook!;
    expect(hook.lines.length).toBeGreaterThanOrEqual(3);
    expect(hook.lines.length).toBeLessThanOrEqual(5);
    expect(hook.lines.map((b) => b.text).join('')).toContain('애곡');
  });

  it('1권 staging 연출은 명세의 도입과 같은 문장이다 (role:setup, frameLayer, cite 데이터)', () => {
    for (const c of spec.chapters) {
      const s = STAGING.find((x) => x.book === 1 && x.chapter === c.chapter)!;
      expect(s, `${c.chapter}장 staging`).toBeTruthy();
      const ko = s.beats.filter((b) => b.ko).map((b) => b.ko);
      expect(ko, `${c.chapter}장`).toEqual(c.intro.map((b) => b.text));
      for (const b of s.beats as Array<Record<string, unknown>>) {
        expect(b.role, `${c.chapter}장 role`).toBe('setup');
        expect(b.frameLayer, `${c.chapter}장 frameLayer`).toBe(c.frameLayer);
        if (b.src !== 'story') expect(b.cite, `${c.chapter}장 cite`).toBeTruthy();
      }
    }
  });
});
