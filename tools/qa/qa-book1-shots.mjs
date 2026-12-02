#!/usr/bin/env node
/**
 * 1권 13장 증거 캡처 (R3-F). 개발 서버가 떠 있어야 한다:
 *   npx vite --port 5186 --strictPort &   PORT=5186 node tools/qa/qa-book1-shots.mjs [장 목록 e.g. 0,3,10] 
 * 장마다 (가로 960x600, 세로 390x844 + ?touch=1):
 *   chNN_intro.png · chNN_kit.png · chNN_result_KK.png(자막이 바뀔 때마다) / chNN_portrait_{intro,kit,result_01}.png
 * 8장 막간 선택 esau_heart_1 은 실행마다 돌려 가며(HEART=0|1|2 로 고정 가능) 고르고, 10·11장에는 같은 선택을 미리 심어 회수가 보이게 한다.
 * 결과: docs/qa/book1_shots/index.md (캡처 시점의 자막 포함) + shots_report.json. npm run qa:book1-shots (run-all 에는 넣지 않음).
 *
 * 샷 검사 (R4-C, docs/BOOK1_PLAN.md §10-1): 게임이 shotMark(id, subjects, names) 로 컷을 알리면(shotState.seq 가 바뀌면)
 * SHOT_SETTLE ms(기본 400) 뒤 시계를 잠깐 멈추고 window.__abraham.shotInfo()/shotPixels() 를 재고 shots/<id>.png(<id>_portrait.png)를 찍는다.
 * tools/qa/book1Shots.json 의 조건으로 판정(tools/qa/shotCheck.mjs) → docs/qa/book1_shots/shots_check.json + index.md 맨 위 표
 * (PASS / FAIL 조건·측정값 / NOT MARKED = 게임이 그 id 를 한 번도 내지 않음). 앞의 intro/kit/result 캡처는 그대로(대비용).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, waitFor, evalRetry, waitFrames, sleep } from './lib.mjs';
import { evaluateShot, worstOf } from './shotCheck.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'docs/qa/book1_shots');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 5186);
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
const CH_TIMEOUT = Number(process.env.CH_TIMEOUT ?? 100000);
const MAX_RESULT_SHOTS = 16;
const nn = (c) => String(c).padStart(2, '0');
const rows = []; // { file, ch, kind, caption }
const report = {};
const note = (ch, k, v) => { (report[ch] ??= {})[k] = v; console.log(`  ch${nn(ch)} ${k}: ${v}`); };
// 샷 검사
const SHOTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/qa/book1Shots.json'), 'utf8'));
const SHOT_DEF = new Map(SHOTS.shots.map((d) => [d.id, d]));
const SHOT_SETTLE = Number(process.env.SHOT_SETTLE ?? 400);
const shotRec = { landscape: {}, portrait: {} }; // mode → id → [{ ch, seq, file, status, fails, notes, measured, subjects, hudRects }]
const shotSkipped = []; // 다음 표식이 너무 빨리 와서 못 찍은 컷
// 표식 캡처는 하위 폴더에 (chNN_intro.png 같은 기존 대비용 캡처와 이름이 겹치므로)
const SHOT_OUT = path.join(OUT, 'shots');
fs.mkdirSync(SHOT_OUT, { recursive: true });

// 8장 막간 선택 회전
const ROT_FILE = path.join(OUT, '.heart_rot');
let rot = 0;
try { rot = Number(fs.readFileSync(ROT_FILE, 'utf8')) || 0; } catch { /* 처음 */ }
const HEART_IDX = process.env.HEART !== undefined ? Number(process.env.HEART) : rot;
try { fs.writeFileSync(ROT_FILE, String(rot + 1)); } catch { /* */ }
let heartTag = null; // 8장에서 실제로 고른 갈래 → 10·11장에 심는다
let heartTags = []; try {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/chapterSpec/book1.json'), 'utf8'));
  const find = (o) => { if (!o || typeof o !== 'object') return null; if (o.id === 'esau_heart_1' && Array.isArray(o.options)) return o; for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; };
  heartTags = (find(spec)?.options ?? []).map((o) => o.tag);
} catch { /* */ }

/** 페이지 안 자동 플레이어 (qa-book1-chapters 와 같은 틀 + 박자 해법 + 막간 선택 고르기) */
const INSTALL = (heartIdx) => {
  const dbg = window.__AGY_DEBUG__;
  const key = (code, type = 'keydown') => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const tap = (code) => { key(code); key(code, 'keyup'); };
  const S = (window.__qa = { mode: 'solve', held: false, n: 0, kitSeen: null, shot: false, pending: false, rh: null, rhLast: 0, picked: null, lastTap: 0, hp: 0, stall: 0, bad: { k: '', set: [] }, last: null, slotSnap: null, slotBad: [] });
  setInterval(() => {
    S.n++;
    const h = dbg.hud;
    if (h.choice && S.n % 6 === 0) {
      if (/에서의 마음/.test(h.choice.prompt || '')) { h.choice.selectedIndex = Math.min(heartIdx, h.choice.options.length - 1) % Math.max(1, h.choice.options.length); S.picked = h.choice.selectedIndex; }
      tap('Enter'); return;
    }
    const m = h.minigame;
    if (!m) { if (S.held) { key('KeyE', 'keyup'); S.held = false; } S.rh = null; S.last = null; S.slotSnap = null; S.slotBad = []; S.bad = { k: '', set: [] }; return; }
    S.kitSeen = m.kind;
    if (!S.shot) { S.shot = true; S.pending = true; S.mode = 'watch'; }
    if (S.mode !== 'solve') return;
    const now = performance.now();
    // 개발 서버의 kit 구동기에서 지금 도는 kit 를 얻어 정답 자리(correctIndex·correct)·판정 뒤 쉬는 중(settling)을 본다 (tests/book1Harness.ts solveKit 과 같은 정책)
    const fk = window.__kd ? window.__kd.activeKits().focus : null;
    switch (m.kind) {
      case 'timing': if (!(fk && fk.settling) && m.marker >= m.zoneStart && m.marker <= m.zoneEnd && now - S.lastTap > 220) { tap('KeyE'); S.lastTap = now; } break;
      case 'charge':
        if (m.progress >= (m.zoneStart + m.zoneEnd) / 2) { if (S.held) { key('KeyE', 'keyup'); S.held = false; } }
        else if (!S.held) { key('KeyE'); S.held = true; S.hp = m.progress; S.stall = 0; }
        else if (m.progress > S.hp + 0.001) { S.hp = m.progress; S.stall = 0; }
        else if (++S.stall > 10) { key('KeyE', 'keyup'); S.held = false; } // 대사가 첫 누름을 가져갔다 — 떼고 다시
        break;
      case 'hold': {
        // 끊지 않고 계속 누른다. 대사가 첫 누름을 가져가 게이지가 안 차면(≈0.4초 정체) 한 번 떼고 다시 누른다.
        if (!S.held) { key('KeyE'); S.held = true; S.hp = m.progress; S.stall = 0; }
        else if (m.progress > S.hp + 0.001) { S.hp = m.progress; S.stall = 0; }
        else if (++S.stall > 10) { key('KeyE', 'keyup'); S.held = false; }
        break;
      }
      case 'sequence': {
        if (m.items.length === 0) { if (S.n % 5 === 0) tap('KeyE'); break; }
        if (S.n % 8 !== 0) break;
        if (fk && typeof fk.correctIndex === 'number') { tap('Digit' + Math.min(9, fk.correctIndex + 1)); break; }
        const VERBS = ['먹고', '마시고', '일어나', '갔다'];
        const key2 = 'seq' + m.step; if (S.bad.k !== key2) S.bad = { k: key2, set: [] };
        if (S.last && S.last.k === key2) S.bad.set.push(S.last.i); // 같은 차례가 그대로면 앞 선택은 오답
        let i = m.items.findIndex((t, j) => m.items.length === 4 && typeof t === 'string' && t.includes(VERBS[Math.min(3, m.step)]) && !S.bad.set.includes(j));
        if (i < 0) i = m.items.findIndex((_t, j) => !m.selected[j] && !S.bad.set.includes(j));
        if (i < 0) i = m.items.findIndex((_t, j) => !S.bad.set.includes(j));
        if (i < 0) { S.bad.set = []; i = 0; }
        S.last = { k: key2, i }; tap('Digit' + Math.min(9, i + 1)); break;
      }
      case 'slots': {
        if (S.n % 6 !== 0) break;
        if (fk && Array.isArray(fk.correct) && fk.correct.length === m.steps) {
          if (m.step >= m.steps) { tap('Enter'); break; }
          const want = fk.correct.find((c) => !m.selected[c]);
          if (want !== undefined) tap('Digit' + Math.min(9, want + 1));
          break;
        }
        if (m.step >= m.steps) { S.slotSnap = m.selected.slice(); tap('Enter'); break; }
        if (S.slotSnap) { m.selected.forEach((v, j) => { if (S.slotSnap[j] && !v && !S.slotBad.includes(j)) S.slotBad.push(j); }); S.slotSnap = null; }
        const i = m.items.findIndex((_t, j) => !m.selected[j] && !S.slotBad.includes(j));
        if (i >= 0) tap('Digit' + Math.min(9, i + 1)); else S.slotBad = [];
        break;
      }
      case 'cards': {
        if (S.n % 12 !== 0) break;
        if (fk && typeof fk.correctIndex === 'number') { tap('Digit' + Math.min(9, fk.correctIndex + 1)); break; }
        const key2 = 'card' + m.step; if (S.bad.k !== key2) S.bad = { k: key2, set: [] };
        if (S.last && S.last.k === key2) S.bad.set.push(S.last.i);
        let i = m.items.findIndex((_t, j) => !S.bad.set.includes(j));
        if (i < 0) { S.bad.set = []; i = 0; }
        S.last = { k: key2, i }; tap('Digit' + Math.min(9, i + 1)); break;
      }
      case 'rhythm': {
        // 짧게 ≈150ms, 길게 = 판정이 날 때까지 누른 채 (tests/book1Harness.ts solveKit 과 같은 정책 — 긴 숨 문턱은 kit 마다 다르다:
        // 10장 불 살리기 FireRevive longMin 1.1초). 박자가 넘어가면(긴 박자는 누른 채 성공 판정) 바로 뗀다. 박자 사이 300ms 쉼.
        // 10장은 박자를 다 맞추면 kit 가 자리에서 내려가고(땔감 가지러 감) 아래 상호작용 돌기가 fuel_k → feed_fire 차례로 얹는다.
        if (S.rh) {
          const long = m.longs[S.rh.idx];
          const longMs = fk && typeof fk.longMin === 'number' ? fk.longMin * 1000 + 600 : 1400;
          const dur = long ? longMs : 150;
          if (m.step !== S.rh.idx || now - S.rh.t0 >= dur) { key('KeyE', 'keyup'); S.rh = null; S.rhLast = now; }
        } else if (m.step < m.longs.length && now - S.rhLast > 300) { key('KeyE'); S.rh = { idx: m.step, t0: now }; }
        break;
      }
      case 'keep': {
        // 구간 가운데를 기준으로 누르고 뗀다 (톡톡이면 가운데 아래로 내려올 때 한 번, 누름 사이 ≥0.2초)
        const mid = (m.zoneStart + m.zoneEnd) / 2;
        if (m.tap) {
          if (S.held) { key('KeyE', 'keyup'); S.held = false; }
          else if (m.marker < mid - 0.06 && now - S.lastTap > 200) { key('KeyE'); S.held = true; S.lastTap = now; }
        } else if (m.marker < mid - 0.04) { if (!S.held) { key('KeyE'); S.held = true; } }
        else if (m.marker > mid + 0.02) { if (S.held) { key('KeyE', 'keyup'); S.held = false; } }
        break;
      }
      default: break;
    }
  }, 40);
};

/** 자동 플레이어를 심는다 (개발 서버의 kit 구동기 모듈을 먼저 불러 window.__kd 로 건다) */
async function installBot(page, heartIdx) {
  await page.evaluate(async () => { try { window.__kd = await import('/src/systems/actions/book1/kitDriver.ts'); } catch { window.__kd = null; } });
  await page.evaluate(INSTALL, heartIdx);
  await page.evaluate(WATCH, SHOT_SETTLE);
}

/**
 * 페이지 안 샷 표식 감시 (rAF). 표식이 바뀌고 settle ms 가 지나면 시계를 멈추고(freeze) 측정해 W.hold 에 둔다 —
 * node 가 찍고 풀어 줄 때까지 화면이 그대로다. node 가 5초 안에 못 오면 측정만 W.done 으로 넘기고 게임을 놓아 준다.
 */
const WATCH = (settle) => {
  const A = window.__abraham; if (!A?.shotSeq) return;
  const W = (window.__shotw = { last: A.shotSeq(), pend: null, hold: null, done: [], skipped: [] });
  const grab = (p) => {
    let info = null, px = null, err = null;
    try { info = window.__abraham.shotInfo(); px = window.__abraham.shotPixels(); } catch (e) { err = String(e); }
    return { id: p.id, seq: p.seq, info, px, err, t: performance.now() };
  };
  const tick = () => {
    if (window.__shotw !== W) return;
    const seq = A.shotSeq(), now = performance.now();
    if (seq !== W.last) {
      W.last = seq;
      if (W.pend) W.skipped.push({ id: W.pend.id, seq: W.pend.seq, ms: Math.round(now - W.pend.t) });
      const id = A.shotId();
      W.pend = id ? { id, seq, t: now } : null;
    }
    if (W.pend && !W.hold && now - W.pend.t >= settle) {
      window.__abraham.freeze(true);
      W.hold = grab(W.pend); W.pend = null;
    }
    if (W.hold && now - W.hold.t > 5000) { W.hold.timedOut = true; W.done.push(W.hold); W.hold = null; window.__abraham.freeze(false); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

/**
 * 파이프라인 자체 점검용 (SHOT_PROBE=1): 게임 코드 대신 봇이 표식을 건다. 인물(char) 대상 = 주인공 root,
 * 나머지 = 주인공 북쪽 2.5 m 의 보이지 않는 1 m 상자(재질만 숨김 → 그려지지 않지만 경계 상자는 잰다). 실제 판정에는 쓰지 말 것.
 */
async function probeMark(page, id) {
  const def = SHOT_DEF.get(id);
  if (!process.env.SHOT_PROBE || !def) return;
  const subs = def.subjects.filter((x) => x.required !== false && !x.absent).map((x) => ({ name: x.name, kind: x.kind }));
  await evalRetry(page, async (id2, subs2) => {
    const d = window.__AGY_DEBUG__, pl = d.sceneCtx.player?.root;
    const sm = await import('/src/systems/scenes/shotMark.ts').catch(() => null); // 자체 점검 전용 (HMR 뒤엔 게임과 다른 인스턴스일 수 있음)
    if (!sm || !pl) return;
    let box = window.__shotProbeBox;
    if (!box || !box.parent) {
      const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\.vite\/deps\/three\.js/.test(n)) ?? '/node_modules/.vite/deps/three.js';
      const THREE = await import(url).catch(() => null);
      if (!THREE) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ visible: false }));
      d.sceneCtx.scene.add(m); window.__shotProbeBox = box = m;
    }
    box.position.set(pl.position.x, 0.5, pl.position.z - 2.5);
    sm.shotMark(id2, subs2.map((x) => (x.kind === 'char' || x.name === 'player' ? pl : box)), subs2.map((x) => x.name));
  }, id, subs);
}

/** 감시가 잡아 둔 컷을 찍고 판정한 뒤 게임을 풀어 준다 */
async function drainShots(page, ch, portrait) {
  const h = await evalRetry(page, () => {
    const W = window.__shotw; if (!W) return null;
    return { hold: W.hold, done: W.done.splice(0), skipped: W.skipped.splice(0) };
  });
  if (!h) return;
  const mode = portrait ? 'portrait' : 'landscape';
  for (const k of h.skipped) { shotSkipped.push({ ch, mode, ...k }); console.log(`  shot ${k.id} superseded after ${k.ms}ms (not captured)`); }
  const record = (m, file) => {
    const def = SHOT_DEF.get(m.id);
    const list = ((shotRec[mode][m.id] ??= []));
    let res;
    if (!def) res = { status: 'FAIL', fails: [{ cond: 'id', msg: `unknown shot id ${m.id} (not in tools/qa/book1Shots.json)` }], notes: [], measured: {} };
    else if (m.err) res = { status: 'FAIL', fails: [{ cond: 'probe', msg: m.err }], notes: [], measured: {} };
    else res = evaluateShot(def, SHOTS, m.info, m.px, { portrait });
    list.push({ ch, seq: m.seq, file, ...res, px: m.px, subjects: m.info?.subjects, hudRects: m.info?.hudRects, camera: m.info?.camera, cutscene: m.info?.cutscene });
    console.log(`  shot ${mode} ${m.id} #${m.seq}: ${res.status}${res.fails.length ? ' — ' + res.fails.map((f) => f.msg).join('; ') : ''}`);
  };
  if (h.hold) {
    const base = `${h.hold.id}${portrait ? '_portrait' : ''}`;
    const n = (shotRec[mode][h.hold.id]?.length ?? 0) + 1;
    const file = `${base}${n > 1 ? `__${n}` : ''}.png`;
    try { await page.screenshot({ path: path.join(SHOT_OUT, file) }); } catch (e) { console.log('  shot screenshot failed', String(e).slice(0, 80)); }
    await evalRetry(page, () => { if (window.__shotw) window.__shotw.hold = null; window.__abraham.freeze(false); });
    record(h.hold, file);
    rows.push({ file: `shots/${file}`, ch, kind: `${portrait ? 'portrait ' : ''}shot ${h.hold.id}`, caption: '' });
  }
  for (const m of h.done) record(m, null);
}
const st = (page) => evalRetry(page, () => window.__abraham.state());
const kitKind = (page) => evalRetry(page, () => window.__AGY_DEBUG__.hud.minigame?.kind ?? null);
const cutTag = (page) => evalRetry(page, () => { const c = window.__AGY_DEBUG__.cutscene; return c.running ? c.tag : null; });
/** 지금 화면의 자막: 컷신 자막 → 대사창 → 위젯 라벨 순 */
const captionNow = (page) => evalRetry(page, () => {
  const d = window.__AGY_DEBUG__; const c = d.cutscene?.caption?.text; if (c) return String(c);
  const a = d.hud.activeDialogue?.text; if (a) return String(a);
  const m = d.hud.minigame; return m ? `[kit:${m.kind}] ${m.label ?? ''}` : '';
});

async function shot(page, ch, name, kind, wait = 0) {
  if (wait) await sleep(wait);
  await drainShots(page, ch, kind.startsWith('portrait'));
  await waitFrames(page, 3);
  const caption = await captionNow(page);
  await page.screenshot({ path: path.join(OUT, name) });
  rows.push({ file: name, ch, kind, caption: caption.replace(/\s+/g, ' ') });
  return caption;
}

async function sweepAnchors(page) {
  const pts = await evalRetry(page, () => {
    const stg = window.__AGY_DEBUG__.stageManager.stage; const out = [];
    const isPt = (v) => v && typeof v.x === 'number' && typeof v.z === 'number';
    for (const k of Object.keys(stg)) {
      const a = stg[k]?.anchors; if (!a) continue;
      for (const v of Object.values(a)) { if (isPt(v)) out.push({ x: v.x, z: v.z }); else if (Array.isArray(v)) for (const e of v) if (isPt(e)) out.push({ x: e.x, z: e.z }); }
    }
    return out;
  });
  for (const p of pts) {
    for (let r = 0; r < 3; r++) { await evalRetry(page, (q) => { const pos = window.__AGY_DEBUG__.sceneCtx.player.root.position; pos.x = q.x; pos.z = q.z; }, p); await sleep(120); }
    if (!(await kitKind(page))) return true;
  }
  return false;
}

async function openPage(ctx, portrait) {
  const page = await ctx.newPage();
  await page.setViewport(portrait ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 960, height: 600, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('abraham.help.seen.v1', '1'); } catch { /* */ } });
  page.qaErrors = [];
  page.on('pageerror', (e) => page.qaErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') page.qaErrors.push(m.text()); });
  for (let a = 0; a < 2; a++) {
    try { await page.goto(`http://localhost:${PORT}/${portrait ? '?touch=1' : ''}`, { waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) { if (a) throw e; continue; }
    if (await waitFor(page, () => !!window.__abraham?.state && !!window.__AGY_DEBUG__?.hud, { timeout: 20000 })) { await waitFrames(page, 3); return page; }
  }
  throw new Error('개발 훅 없음');
}

async function captureChapter(browser, ch, portrait) {
  const pre = portrait ? `ch${nn(ch)}_portrait_` : `ch${nn(ch)}_`;
  const tagk = portrait ? 'portrait ' : '';
  const ctx = await browser.createBrowserContext();
  let page;
  const t0 = Date.now();
  let gotKit = false, resultShots = 0;
  try {
    page = await openPage(ctx, portrait);
    await evalRetry(page, () => { try { localStorage.clear(); } catch { /* */ } });
    await installBot(page, HEART_IDX);
    if ((ch === 10 || ch === 11) && heartTag) await evalRetry(page, (t) => { const p = window.__AGY_DEBUG__.hud.picks; if (p?.set) p.set('esau_heart_1', t); }, heartTag);
    await evalRetry(page, (c) => window.__abraham.goto(1, c, true), ch);
    await waitFor(page, (c) => { const s = window.__abraham.state(); return s.book === 1 && s.chapter === c && !!s.stage; }, { timeout: 15000, args: [ch] });
    if ((ch === 10 || ch === 11) && heartTag) await evalRetry(page, (t) => { const p = window.__AGY_DEBUG__.hud.picks; if (p?.set) p.set('esau_heart_1', t); }, heartTag);
    await shot(page, ch, `${pre}intro.png`, `${tagk}intro`);
    await probeMark(page, `ch${nn(ch)}_intro`);
    note(ch, `${tagk}intro`, 'ok');
    let stuck = 0, kitTicks = 0, forcePass = false, lastCap = '', resultTagSeen = false, capSince = Date.now(), idleSince = Date.now();
    let errs2 = 0;
    loop: while (Date.now() - t0 < CH_TIMEOUT) {
      try {
      for (let once = 0; once < 1; once++) {
        // 다른 작업자의 소스 변경으로 개발 서버가 페이지를 새로 읽으면 자동 플레이어가 사라진다 — 다시 심는다
        if (!(await evalRetry(page, () => !!window.__qa))) { await evalRetry(page, () => { window.__qa = null; }).catch(() => {}); await installBot(page, HEART_IDX); note(ch, `${tagk}reload`, 'page reloaded mid-run; bot reinstalled'); }
        await drainShots(page, ch, portrait);
        if (process.env.TRACE && Date.now() - (captureChapter.lt ?? 0) > 1500) {
          captureChapter.lt = Date.now();
          console.log('   trace', JSON.stringify(await evalRetry(page, () => { const d = window.__AGY_DEBUG__; const m = d.hud.minigame; return { tag: d.cutscene.running ? d.cutscene.tag : null, mg: m && { k: m.kind, p: +m.progress.toFixed(2), mk: +m.marker.toFixed(2), z: [m.zoneStart, m.zoneEnd], st: m.step + '/' + m.steps, cur: m.cursor, it: m.items, lb: m.label, nt: m.notice }, ch: d.hud.choice && { pr: d.hud.choice.prompt, o: d.hud.choice.options.map((x) => x.label ?? x.text ?? x) }, dlg: d.hud.activeDialogue?.text?.slice(0, 40), ids: window.__abraham.interactionIds() }; })));
        }
        const tag = await cutTag(page);
        if (tag && tag.startsWith('book1_result')) {
          resultTagSeen = true;
          const cap = await evalRetry(page, () => window.__AGY_DEBUG__.cutscene.caption?.text || '');
          if (cap && cap !== lastCap && resultShots < MAX_RESULT_SHOTS) {
            lastCap = cap; resultShots++; capSince = Date.now();
            if (!portrait || resultShots === 1) await shot(page, ch, `${pre}result_${nn(resultShots)}.png`, `${tagk}result`, 450);
          }
          // 자막은 저절로 넘어가게 두고, 한 자막이 6초 넘게 머물면 그때만 넘긴다
          if (Date.now() - capSince > 6000) { capSince = Date.now(); await evalRetry(page, () => window.__AGY_DEBUG__.advanceCutscene()); }
          await sleep(120);
          continue loop;
        }
        if (resultTagSeen) break loop; // 결과 장면이 끝났다
        if (tag) { if (++stuck > 25) { stuck = 0; await evalRetry(page, () => window.__abraham.skipCutscenes()); } await evalRetry(page, () => window.__AGY_DEBUG__.advanceCutscene()); await sleep(450); continue loop; }
        if (await evalRetry(page, () => window.__qa.pending)) {
          await sleep(700);
          const kd = await kitKind(page);
          await shot(page, ch, `${pre}kit.png`, `${tagk}kit`);
          await evalRetry(page, () => { window.__qa.pending = false; window.__qa.mode = 'solve'; });
          gotKit = true; note(ch, `${tagk}kit`, `kind=${kd}`);
          await probeMark(page, `ch${nn(ch)}_kit`);
          continue loop;
        }
        if (await kitKind(page)) {
          await sleep(300);
          if (++kitTicks <= 30) continue loop;
          kitTicks = 0;
          if (await sweepAnchors(page)) { note(ch, 'walk_kit', 'finished via anchor teleport'); continue loop; }
          forcePass = true;
        } else kitTicks = 0;
        const ids = await evalRetry(page, () => window.__abraham.interactionIds());
        const cur = (await st(page)).chapter;
        if (cur !== ch) { note(ch, `${tagk}left_chapter`, `now ch${cur} without result`); break loop; }
        for (const id of ids.filter((x) => !/_(done|end)$/.test(x) && !x.includes('#'))) {
          if ((!forcePass && await kitKind(page)) || await cutTag(page) || await evalRetry(page, () => window.__qa.pending)) break;
          await evalRetry(page, (i) => window.__abraham.activate(i), id);
          await sleep(180);
        }
        idleSince = Date.now();
      }
      errs2 = 0;
      } catch (e) {
        // 개발 서버가 페이지를 새로 읽은 순간의 일시 오류 — 잠시 뒤 다시 (연속 6번이면 포기)
        if (++errs2 > 6) throw e;
        await sleep(1200);
      }
    }
    void idleSince;
    // 마지막 표식이 settle 을 기다리는 중일 수 있다
    for (let k = 0; k < 3; k++) { await sleep(SHOT_SETTLE + 200); await drainShots(page, ch, portrait); }
    if (ch === 8 && !portrait) {
      const tag = await evalRetry(page, () => { const p = window.__AGY_DEBUG__.hud.picks; return p?.get ? p.get('esau_heart_1') ?? null : null; });
      const idx = await evalRetry(page, () => window.__qa.picked);
      heartTag = tag ?? heartTags[HEART_IDX % Math.max(1, heartTags.length)] ?? null;
      note(ch, 'esau_heart_1', `index=${idx} tag=${tag} (planting ${heartTag} for ch10/11)`);
    }
    if (!portrait && !gotKit) note(ch, 'kit', 'NOT REACHED (no minigame widget appeared)');
    if (portrait && !gotKit) note(ch, 'portrait_kit', 'NOT REACHED');
    if (resultShots === 0) note(ch, `${tagk}result`, 'NOT REACHED');
    else note(ch, `${tagk}result`, `${resultShots} captions captured`);
    const errs = page.qaErrors.filter((e) => !/favicon/.test(e));
    if (errs.length) note(ch, `${tagk}console_errors`, errs.slice(0, 3).join(' | '));
  } catch (e) {
    note(ch, `${tagk}ERROR`, String(e).slice(0, 200));
  } finally {
    try { await page?.close(); } catch { /* */ }
    try { await ctx.close(); } catch { /* */ }
  }
}

/**
 * shots_check.json 을 쓰고 index.md 맨 위에 붙일 표를 돌려준다. 이번에 다시 돌리지 않은 장의 결과는 앞선 파일에서 그대로 가져온다.
 */
function shotSection(redone) {
  const file = path.join(OUT, 'shots_check.json');
  let prev = null; try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* 처음 */ }
  const chOf = (id) => Number(/^ch(\d\d)/.exec(id)?.[1] ?? -1);
  const out = { generated: new Date().toISOString(), settleMs: SHOT_SETTLE, shotsJson: 'tools/qa/book1Shots.json', summary: {}, shots: {}, skipped: [] };
  const ids = new Set([...SHOT_DEF.keys(), ...Object.keys(shotRec.landscape), ...Object.keys(shotRec.portrait)]);
  for (const id of ids) {
    const ch = chOf(id);
    const keepPrev = ch >= 0 && !redone.has(ch) && prev?.shots?.[id];
    if (keepPrev) { out.shots[id] = prev.shots[id]; continue; }
    const L = shotRec.landscape[id] ?? [], P = shotRec.portrait[id] ?? [];
    out.shots[id] = { ch, phase: SHOT_DEF.get(id)?.phase ?? null, known: SHOT_DEF.has(id), md: SHOT_DEF.get(id)?.md ?? null, landscape: { status: worstOf(L), captures: L }, portrait: { status: worstOf(P), captures: P } };
  }
  out.skipped = (prev?.skipped ?? []).filter((k) => !redone.has(k.ch)).concat(shotSkipped);
  for (const mode of ['landscape', 'portrait']) {
    const c = { PASS: 0, FAIL: 0, 'NOT MARKED': 0 };
    for (const [id, v] of Object.entries(out.shots)) if (SHOT_DEF.has(id)) c[v[mode].status]++;
    out.summary[mode] = c;
  }
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  const why = (m) => {
    if (m.status === 'NOT MARKED') return '';
    const bad = m.captures.find((x) => x.status !== 'PASS') ?? m.captures[0];
    if (!bad) return '';
    const meas = `lum ${bad.measured?.meanLum ?? '-'} void ${bad.measured?.voidFrac ?? '-'}` + Object.entries(bad.measured?.subjects ?? {}).map(([k, v]) => v.absent ? ` ${k}:absent ${v.onScreen}` : ` ${k}:c(${v.cx},${v.cy}) h${v.h} in${v.inside}`).join('');
    return (bad.fails.length ? bad.fails.map((f) => `**${f.cond}** ${f.msg}`).join('; ') + ' · ' : '') + meas + (m.captures.length > 1 ? ` (${m.captures.length} captures)` : '') + (bad.file ? ` [shots/${bad.file}]` : '');
  };
  const esc = (t) => String(t).replace(/\|/g, '\\|');
  const L = ['# 1권 샷 검사 + 장별 캡처 색인', '', '## 샷 검사 (R4-C, tools/qa/book1Shots.json)', '',
    `- 가로 960×600: PASS ${out.summary.landscape.PASS} · FAIL ${out.summary.landscape.FAIL} · NOT MARKED ${out.summary.landscape['NOT MARKED']} / ${SHOT_DEF.size}`,
    `- 세로 390×844: PASS ${out.summary.portrait.PASS} · FAIL ${out.summary.portrait.FAIL} · NOT MARKED ${out.summary.portrait['NOT MARKED']} / ${SHOT_DEF.size}`,
    `- 판정 상세: shots_check.json · 표식 뒤 ${SHOT_SETTLE}ms 에 찍음`, '',
    '| 컷 | 가로 | 세로 | 가로 근거 | 세로 근거 |', '|---|---|---|---|---|'];
  for (const [id, v] of Object.entries(out.shots).sort((a, b) => a[0].localeCompare(b[0]))) {
    L.push(`| ${id}${v.known ? '' : ' (모르는 id)'} | ${v.landscape.status} | ${v.portrait.status} | ${esc(why(v.landscape))} | ${esc(why(v.portrait))} |`);
  }
  if (out.skipped.length) { L.push('', '못 찍은 표식 (다음 표식이 settle 전에 옴):', ''); for (const k of out.skipped) L.push(`- ch${nn(k.ch)} ${k.mode} ${k.id} #${k.seq} (${k.ms}ms)`); }
  L.push('', '---', '');
  return L;
}

const started = Date.now();
const browser = await launch({ protocolTimeout: 240000 });
try {
  for (let ch = 0; ch < 13; ch++) {
    if (only && !only.includes(ch)) continue;
    console.log(`[장 ${ch}]`);
    await captureChapter(browser, ch, false);
    await captureChapter(browser, ch, true);
  }
} finally {
  await browser.close();
  // 일부 장만 다시 돌렸을 때 앞선 결과를 보존: 이전 색인의 행 중 이번에 다시 찍지 않은 장의 것을 합친다
  const rowsFile = path.join(OUT, 'rows.json');
  let prevRows = []; try { prevRows = JSON.parse(fs.readFileSync(rowsFile, 'utf8')); } catch { /* */ }
  const redone = new Set(only ?? Array.from({ length: 13 }, (_, i) => i));
  const merged = prevRows.filter((r) => !redone.has(r.ch)).concat(rows).sort((a, b) => a.ch - b.ch || a.file.localeCompare(b.file));
  fs.writeFileSync(rowsFile, JSON.stringify(merged));
  const lines = [`## 장별 캡처 색인`, '', `- 8장 막간 선택(esau_heart_1): HEART 인덱스 ${HEART_IDX}, 고른 갈래 ${heartTag ?? '(기록 없음)'}`, `- 생성: ${new Date().toISOString()} · 소요 ${Math.round((Date.now() - started) / 1000)}초`, '', '| 파일 | 장 | 종류 | 캡처 시점 자막 |', '|---|---|---|---|'];
  for (const r of merged) lines.push(`| ${r.file} | ${r.ch} | ${r.kind} | ${r.caption.replace(/\|/g, '\\|') || '(없음)'} |`);
  lines.push('', '### 도달하지 못한 단계', '');
  let miss = 0;
  for (const [ch, o] of Object.entries(report)) for (const [k, v] of Object.entries(o)) if (/NOT REACHED|ERROR|left_chapter/.test(`${k} ${v}`)) { lines.push(`- ch${nn(ch)} ${k}: ${v}`); miss++; }
  if (!miss) lines.push('- 없음');
  fs.writeFileSync(path.join(OUT, 'index.md'), shotSection(redone).concat(lines).join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'shots_report.json'), JSON.stringify(report, null, 2));
  console.log(`색인: ${path.join(OUT, 'index.md')} (${rows.length}컷, ${Math.round((Date.now() - started) / 1000)}초)`);
}
