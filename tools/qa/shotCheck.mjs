/**
 * 샷 합격 판정 (R4-C, docs/BOOK1_PLAN.md §10-1). 순수 함수 — 브라우저 없이 테스트한다 (tests/shotCheck.test.ts).
 *
 *   evaluateShot(def, doc, info, px, { portrait }) → { status: 'PASS'|'FAIL', fails: [...], measured: {...} }
 *
 * def  = tools/qa/book1Shots.json 의 shots[i]
 * doc  = book1Shots.json 전체 (regions·defaults·portrait)
 * info = window.__abraham.shotInfo()   (대상 bbox 는 3D 화면 비율 f:[x0,y0,x1,y1], 위가 0)
 * px   = window.__abraham.shotPixels() (meanLum·voidFrac — 레터박스 줄은 뺀 값)
 */

const r4 = (x) => Math.round(x * 1000) / 1000;
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const inter = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
/** a 의 넓이 중 b 안에 든 비율 */
export const insideFrac = (a, b) => { const A = area(a); return A > 0 ? area(inter(a, b)) / A : 0; };
export const iou = (a, b) => { const I = area(inter(a, b)); const U = area(a) + area(b) - I; return U > 0 ? I / U : 0; };
const FRAME = [0, 0, 1, 1];

/** 세로 화면이면 portrait 덮어쓰기(regions·heightScale·widthScale·shots[id]) 를 합친 설정 */
export function resolveShot(def, doc, portrait = false) {
  const D = doc.defaults ?? {};
  const P = portrait ? (doc.portrait ?? {}) : {};
  const over = portrait ? (P.shots?.[def.id] ?? {}) : {};
  const regions = { ...(doc.regions ?? {}), ...(P.regions ?? {}) };
  const hs = portrait ? (P.heightScale ?? 1) : 1, ws = portrait ? (P.widthScale ?? 1) : 1;
  const subjects = (over.subjects ?? def.subjects ?? []).map((s) => ({
    ...s,
    box: Array.isArray(s.region) ? s.region : regions[s.region ?? 'central'] ?? regions.central ?? [0.2, 0.2, 0.8, 0.8],
    height: s.height && !over.subjects ? [s.height[0] * hs, s.height[1] * hs] : s.height,
    width: s.width && !over.subjects ? [s.width[0] * ws, Math.min(1.5, s.width[1] * ws)] : s.width,
  }));
  return {
    id: def.id,
    phase: def.phase,
    subjects,
    minInside: over.minInside ?? def.minInside ?? D.minInside ?? 0.85,
    minLum: over.minLum ?? def.minLum ?? D.minLum ?? 0.06,
    // 세로 화면은 세로로 ~3배 넓게 보여 지도 끝이 더 들어온다 → portrait.maxVoidFloor 아래로는 조이지 않는다
    maxVoid: over.maxVoid ?? Math.max(def.maxVoid ?? D.maxVoid ?? 0.25, portrait ? (P.maxVoidFloor ?? 0) : 0),
    maxCharOverlap: over.maxCharOverlap ?? def.maxCharOverlap ?? D.maxCharOverlap ?? 0.15,
    maxHudOverlap: over.maxHudOverlap ?? def.maxHudOverlap ?? D.maxHudOverlap ?? 0.1,
    avoidHud: over.avoidHud ?? def.avoidHud ?? D.avoidHud?.[def.phase] ?? [],
  };
}

export function evaluateShot(def, doc, info, px, { portrait = false } = {}) {
  const R = resolveShot(def, doc, portrait);
  const fails = [];
  const notes = [];
  const measured = { subjects: {}, meanLum: px?.meanLum ?? null, voidFrac: px?.voidFrac ?? null, tilt: info?.camera?.tilt ?? null, framing: info?.camera?.framing ?? null };
  const fail = (cond, msg) => fails.push({ cond, msg });
  // 이름 별칭 (doc.aliases, 예: hero → player). 행동 컷에서 이름으로 못 찾은 필수 소품은, 정의에 없는 이름으로 넘어온 대상이 하나뿐이면 그것으로 친다
  const alias = doc.aliases ?? {};
  const passed = (info?.subjects ?? []).map((s) => ({ ...s, name: alias[s.name] ?? s.name, passedAs: s.name }));
  const byName = new Map(passed.map((s) => [s.name, s]));
  if (R.phase === 'kit') {
    const defNames = new Set(R.subjects.map((s) => s.name));
    const extra = passed.filter((s) => !defNames.has(s.name));
    const missing = R.subjects.filter((s) => s.required !== false && !s.absent && s.kind !== 'char' && !byName.has(s.name));
    if (extra.length === 1 && missing.length === 1) { byName.set(missing[0].name, extra[0]); notes.push(`${missing[0].name} matched to passed '${extra[0].passedAs}'`); }
  }
  const boxOf = (s) => s?.bbox?.f ?? null;

  // HUD 사각형 (3D 화면 비율)
  const hudBoxes = [];
  for (const k of R.avoidHud) {
    const v = info?.hudRects?.[k];
    if (!v) continue;
    for (const r of Array.isArray(v) ? v : [v]) if (r?.f) hudBoxes.push({ k, f: r.f });
  }

  const chars = [];
  for (const s of R.subjects) {
    const got = byName.get(s.name);
    const required = s.required !== false;
    const b = boxOf(got);
    if (s.absent) {
      const seen = got && got.visible && b ? insideFrac(b, FRAME) : 0;
      measured.subjects[s.name] = { absent: true, onScreen: r4(seen) };
      if (seen > 0.02) fail('absent', `${s.name} must not be on screen (on-screen ${r4(seen)})`);
      continue;
    }
    if (!got) { if (required) fail('subject', `${s.name} not passed to shotMark`); else notes.push(`${s.name} (optional) not passed`); continue; }
    if (!got.visible || !b) { if (required) fail('visible', `${s.name} not visible / not in scene`); else notes.push(`${s.name} (optional) not visible`); continue; }
    const m = {
      cx: r4((b[0] + b[2]) / 2), cy: r4((b[1] + b[3]) / 2), w: r4(b[2] - b[0]), h: r4(b[3] - b[1]),
      inside: r4(insideFrac(b, s.box)), onFrame: r4(insideFrac(b, FRAME)),
    };
    measured.subjects[s.name] = m;
    const minIn = s.minInside ?? R.minInside;
    if (m.inside < minIn) fail('region', `${s.name} ${m.inside} inside ${s.region ?? 'central'}[${s.box.join(',')}] < ${minIn} (bbox ${b.map(r4).join(',')})`);
    if (s.frameInside !== undefined && m.onFrame < s.frameInside) fail('frame', `${s.name} only ${m.onFrame} on screen < ${s.frameInside}`);
    if (s.height) {
      if (m.h < s.height[0]) fail('height', `${s.name} height ${m.h} < ${r4(s.height[0])}`);
      else if (m.h > s.height[1]) fail('height', `${s.name} height ${m.h} > ${r4(s.height[1])}`);
    }
    if (s.width) {
      if (m.w < s.width[0]) fail('width', `${s.name} width ${m.w} < ${r4(s.width[0])}`);
      else if (m.w > s.width[1]) fail('width', `${s.name} width ${m.w} > ${r4(s.width[1])}`);
    }
    if (required && (s.kind === 'char' || s.kind === 'prop')) {
      const vis = inter(b, FRAME);
      for (const h of hudBoxes) {
        const ov = insideFrac(vis, h.f);
        if (ov > R.maxHudOverlap) fail('hud', `${s.name} ${r4(ov)} under ${h.k} (> ${R.maxHudOverlap})`);
      }
    }
    if (s.kind === 'char') chars.push({ name: s.name, b });
  }
  // 위·아래 관계 (대상이 주인공보다 화면 위)
  for (const s of R.subjects) {
    if (!s.above) continue;
    const a = measured.subjects[s.name], o = measured.subjects[s.above];
    if (!a || a.absent || !o || o.absent) continue;
    if (!(a.cy < o.cy)) fail('above', `${s.name} (cy ${a.cy}) not above ${s.above} (cy ${o.cy})`);
  }
  // 인물끼리 겹침
  for (let i = 0; i < chars.length; i++) for (let j = i + 1; j < chars.length; j++) {
    const v = iou(chars[i].b, chars[j].b);
    if (v > R.maxCharOverlap) fail('overlap', `${chars[i].name}/${chars[j].name} IoU ${r4(v)} > ${R.maxCharOverlap}`);
  }
  // 화소
  if (!px) fail('pixels', 'no pixel stats');
  else {
    if (px.meanLum < R.minLum) fail('lum', `mean luminance ${px.meanLum} < ${R.minLum}`);
    if (px.voidFrac > R.maxVoid) fail('void', `void ${px.voidFrac} > ${R.maxVoid}`);
  }
  return { status: fails.length ? 'FAIL' : 'PASS', fails, notes, measured };
}

/** 여러 번 찍힌 같은 컷: 하나라도 실패면 FAIL (모든 컷이 숫자로 통과해야 채점) */
export function worstOf(results) {
  if (!results.length) return 'NOT MARKED';
  return results.some((r) => r.status !== 'PASS') ? 'FAIL' : 'PASS';
}
