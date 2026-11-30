#!/usr/bin/env node
/**
 * 1권 13장 증거 캡처 (R3-F). 개발 서버가 떠 있어야 한다:
 *   npx vite --port 5186 --strictPort &   PORT=5186 node tools/qa/qa-book1-shots.mjs [장 목록 e.g. 0,3,10] 
 * 장마다 (가로 960x600, 세로 390x844 + ?touch=1):
 *   chNN_intro.png · chNN_kit.png · chNN_result_KK.png(자막이 바뀔 때마다) / chNN_portrait_{intro,kit,result_01}.png
 * 8장 막간 선택 esau_heart_1 은 실행마다 돌려 가며(HEART=0|1|2 로 고정 가능) 고르고, 10·11장에는 같은 선택을 미리 심어 회수가 보이게 한다.
 * 결과: docs/qa/book1_shots/index.md (캡처 시점의 자막 포함) + shots_report.json. npm run qa:book1-shots (run-all 에는 넣지 않음).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, waitFor, evalRetry, waitFrames, sleep } from './lib.mjs';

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
        // 짧게 ≈150ms, 길게 ≈950ms. 박자가 넘어가면(긴 박자는 누른 채 성공 판정) 바로 뗀다. 박자 사이 300ms 쉼.
        if (S.rh) {
          const long = m.longs[S.rh.idx];
          const dur = long ? 950 : 150;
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
    note(ch, `${tagk}intro`, 'ok');
    let stuck = 0, kitTicks = 0, forcePass = false, lastCap = '', resultTagSeen = false, capSince = Date.now(), idleSince = Date.now();
    let errs2 = 0;
    loop: while (Date.now() - t0 < CH_TIMEOUT) {
      try {
      for (let once = 0; once < 1; once++) {
        // 다른 작업자의 소스 변경으로 개발 서버가 페이지를 새로 읽으면 자동 플레이어가 사라진다 — 다시 심는다
        if (!(await evalRetry(page, () => !!window.__qa))) { await evalRetry(page, () => { window.__qa = null; }).catch(() => {}); await installBot(page, HEART_IDX); note(ch, `${tagk}reload`, 'page reloaded mid-run; bot reinstalled'); }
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
            if (portrait) break loop;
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
  const redone = new Set(rows.map((r) => r.ch).concat(only ?? []));
  const merged = prevRows.filter((r) => !redone.has(r.ch)).concat(rows).sort((a, b) => a.ch - b.ch || a.file.localeCompare(b.file));
  fs.writeFileSync(rowsFile, JSON.stringify(merged));
  const lines = [`# 1권 장별 캡처 색인`, '', `- 8장 막간 선택(esau_heart_1): HEART 인덱스 ${HEART_IDX}, 고른 갈래 ${heartTag ?? '(기록 없음)'}`, `- 생성: ${new Date().toISOString()} · 소요 ${Math.round((Date.now() - started) / 1000)}초`, '', '| 파일 | 장 | 종류 | 캡처 시점 자막 |', '|---|---|---|---|'];
  for (const r of merged) lines.push(`| ${r.file} | ${r.ch} | ${r.kind} | ${r.caption.replace(/\|/g, '\\|') || '(없음)'} |`);
  lines.push('', '## 도달하지 못한 단계', '');
  let miss = 0;
  for (const [ch, o] of Object.entries(report)) for (const [k, v] of Object.entries(o)) if (/NOT REACHED|ERROR|left_chapter/.test(`${k} ${v}`)) { lines.push(`- ch${nn(ch)} ${k}: ${v}`); miss++; }
  if (!miss) lines.push('- 없음');
  fs.writeFileSync(path.join(OUT, 'index.md'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'shots_report.json'), JSON.stringify(report, null, 2));
  console.log(`색인: ${path.join(OUT, 'index.md')} (${rows.length}컷, ${Math.round((Date.now() - started) / 1000)}초)`);
}
