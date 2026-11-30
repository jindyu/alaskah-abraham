#!/usr/bin/env node
/**
 * 1권 장별 캡처 + 이어하기 증거 (docs/BOOK1_PLAN.md §5). 개발 서버가 떠 있어야 한다:
 *   npx vite --port 5198 --strictPort &   PORT=5198 node tools/qa/qa-book1-chapters.mjs [chapters e.g. 0,3,7]
 * 장마다 chNN_{intro,kit,result,after}.png, 세로(390x844) 0·3·7·8·12장은 chNN_portrait_*.png,
 * 이어하기는 resume_chNN.png (3·7·11장). 도달하지 못한 단계는 docs/qa/book1/chapters_report.json 에 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openGame, waitFor, evalRetry, waitFrames, sleep } from './lib.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/qa/book1');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 5198);
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
const PORTRAIT = new Set([0, 3, 7, 8, 12]);
const nn = (c) => String(c).padStart(2, '0');
const report = {};
const note = (ch, k, v) => { (report[ch] ??= {})[k] = v; console.log(`  ch${nn(ch)} ${k}: ${v}`); };

/** 페이지 안에서 도는 자동 플레이어: 선택지·kit·컷신을 사람처럼 눌러 준다 */
const INSTALL = () => {
  const dbg = window.__AGY_DEBUG__;
  const key = (code, type = 'keydown') => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const tap = (code) => { key(code); key(code, 'keyup'); };
  const S = (window.__qa = { mode: 'solve', held: false, n: 0, resultSeen: false, kitSeen: null, shot: false, pending: false });
  setInterval(() => {
    S.n++;
    const h = dbg.hud;
    if (h.choice && S.n % 6 === 0) { tap('Enter'); return; }
    const m = h.minigame;
    if (!m) { if (S.held) { key('KeyE', 'keyup'); S.held = false; } return; }
    S.kitSeen = m.kind;
    if (!S.shot) { S.shot = true; S.pending = true; S.mode = 'watch'; }
    if (S.mode !== 'solve') return;
    switch (m.kind) {
      case 'timing': if (m.marker >= m.zoneStart && m.marker <= m.zoneEnd && S.n % 4 === 0) tap('KeyE'); break;
      case 'charge':
        if (m.progress >= (m.zoneStart + m.zoneEnd) / 2) { if (S.held) { key('KeyE', 'keyup'); S.held = false; } }
        else if (!S.held) { key('KeyE'); S.held = true; }
        break;
      case 'hold': if (!S.held) { key('KeyE'); S.held = true; } break;
      case 'sequence': if (m.items.length > 0) { if (S.n % 5 === 0) tap('Digit' + Math.min(9, m.cursor + 1)); } else if (S.n % 5 === 0) tap('KeyE'); break;
      case 'slots': if (S.n % 5 === 0) { if (m.step < m.steps) tap('Digit' + (m.step + 1)); else tap('Enter'); } break;
      case 'cards': if (S.n % 12 === 0) tap('Digit' + (1 + ((S.n / 12) % Math.max(1, m.items.length)))); break;
      default: break;
    }
  }, 40);
};

async function frame(page, name) {
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT, name) });
}

const st = (page) => evalRetry(page, () => window.__abraham.state());
const kitKind = (page) => evalRetry(page, () => window.__AGY_DEBUG__.hud.minigame?.kind ?? null);
const cutTag = (page) => evalRetry(page, () => { const c = window.__AGY_DEBUG__.cutscene; return c.running ? c.tag : null; });


/** 걷는 kit 가 오래 안 끝나면 무대의 앵커 지점으로 플레이어를 옮겨 가며 끝낸다 (QA 용 순간이동 — 걸어서 닿는지는 별도 사안) */
async function sweepAnchors(page) {
  const pts = await evalRetry(page, () => {
    const st = window.__AGY_DEBUG__.stageManager.stage; const out = [];
    const isPt = (v) => v && typeof v.x === 'number' && typeof v.z === 'number';
    for (const k of Object.keys(st)) {
      const a = st[k]?.anchors; if (!a) continue;
      for (const v of Object.values(a)) { if (isPt(v)) out.push({ x: v.x, z: v.z }); else if (Array.isArray(v)) for (const e of v) if (isPt(e)) out.push({ x: e.x, z: e.z }); }
    }
    return out;
  });
  for (const p of pts) {
    for (let r = 0; r < 3; r++) {
      await evalRetry(page, (q) => { const pos = window.__AGY_DEBUG__.sceneCtx.player.root.position; pos.x = q.x; pos.z = q.z; }, p);
      await sleep(120);
    }
    if (!(await kitKind(page))) return true;
  }
  return false;
}

/** 장 하나: intro → after → kit → result */
async function captureChapter(browser, ch, portrait) {
  const prefix = portrait ? `ch${nn(ch)}_portrait_` : `ch${nn(ch)}_`;
  // 장마다 새 시크릿 컨텍스트: 앞 장의 자동 저장이 이어하기로 되살아나거나 다른 탭 충돌 안내가 뜨지 않게
  const ctx = await browser.createBrowserContext();
  const page = await openGame({ newPage: () => ctx.newPage() }, PORT, portrait ? { width: 390, height: 844, dpr: 2 } : { width: 960, height: 600 });
  await evalRetry(page, () => { try { localStorage.clear(); } catch { /* */ } });
  await page.evaluate(INSTALL);
  await evalRetry(page, (c) => window.__abraham.goto(1, c, true), ch);
  await waitFor(page, (c) => { const s = window.__abraham.state(); return s.book === 1 && s.chapter === c && !!s.stage; }, { timeout: 15000, args: [ch] });
  await frame(page, `${prefix}intro.png`);
  note(ch, portrait ? 'portrait_intro' : 'intro', `cutscene=${await cutTag(page)}`);
  // 도입 연출을 넘기고 조작이 돌아온 첫 화면
  for (let i = 0; i < 12 && (await cutTag(page)); i++) { await evalRetry(page, () => window.__abraham.skipCutscenes()); await waitFrames(page, 8); }
  await waitFrames(page, 10);
  await frame(page, `${prefix}after.png`);
  note(ch, portrait ? 'portrait_after' : 'after', JSON.stringify(await st(page)));
  // 목표 상호작용을 차례로 누르며 kit 와 결과 장면을 찾는다
  let gotKit = false, gotResult = false;
  const t0 = Date.now();
  let acts = 0, stuck = 0, kitTicks = 0, forcePass = false;
  while (Date.now() - t0 < 70000 && !(gotKit && gotResult)) {
    const tag = await cutTag(page);
    if (process.env.DBG) console.log('loop', tag, await kitKind(page), await evalRetry(page, () => JSON.stringify(window.__qa)));
    if (tag && tag.startsWith('book1_result')) {
      await sleep(2500); // 결과 장면 중간
      await frame(page, `${prefix}result.png`);
      gotResult = true; note(ch, portrait ? 'portrait_result' : 'result', `tag=${tag}`);
      break;
    }
    if (tag) { if (++stuck > 25) { stuck = 0; await evalRetry(page, () => window.__abraham.skipCutscenes()); } await evalRetry(page, () => window.__AGY_DEBUG__.advanceCutscene()); await sleep(450); continue; }
    if (await evalRetry(page, () => window.__qa.pending)) {
      await sleep(600);
      const kd = await kitKind(page);
      await frame(page, `${prefix}kit.png`);
      await evalRetry(page, () => { window.__qa.pending = false; window.__qa.mode = 'solve'; });
      gotKit = true; note(ch, portrait ? 'portrait_kit' : 'kit', `kind=${kd}`);
      continue;
    }
    if (await kitKind(page)) {
      await sleep(300);
      if (++kitTicks <= 25) continue;
      kitTicks = 0;
      if (await sweepAnchors(page)) { note(ch, 'walk_kit', 'finished via anchor teleport'); continue; }
      // 걷기 kit 가 계속 도는 장(7장 등): kit 를 둔 채로 다른 상호작용(기도 자리 등)을 눌러 본다
      if (!report[ch]?.walk_kit) note(ch, 'walk_kit', 'walk kit stays up after anchor sweep; pressing other interactions with it running');
      forcePass = true;
    } else kitTicks = 0;
    const ids = await evalRetry(page, () => window.__abraham.interactionIds());
    const cur = (await st(page)).chapter;
    if (cur !== ch) { note(ch, 'left_chapter_without_result', `now ch${cur}`); break; }
    for (const id of ids.filter((x) => !/_(done|end)$/.test(x) && !x.includes('#'))) {
      if ((!forcePass && await kitKind(page)) || await cutTag(page) || await evalRetry(page, () => window.__qa.pending)) break;
      await evalRetry(page, (i) => window.__abraham.activate(i), id); acts++;
      await sleep(180);
      if (process.env.DBG) console.log('act', id, await cutTag(page), await kitKind(page), await evalRetry(page, () => JSON.stringify(window.__qa)));
    }
  }
  if (!gotKit) note(ch, 'kit', 'NOT REACHED (no minigame widget appeared)');
  if (!gotResult) note(ch, 'result', 'NOT REACHED');
  const errs = page.qaErrors.filter((e) => !/favicon/.test(e));
  if (errs.length) note(ch, 'console_errors', errs.slice(0, 3).join(' | '));
  await page.close();
  await ctx.close();
}

/** 이어하기: 장 중간에 저장(탭 숨김 → saveOnExit) → 다시 읽기 → 첫 화면 */
async function captureResume(browser, ch) {
  const ctx = await browser.createBrowserContext();
  const wrap = { newPage: () => ctx.newPage() };
  let page = await openGame(wrap, PORT);
  await evalRetry(page, () => { try { localStorage.clear(); } catch { /* */ } });
  await page.evaluate(INSTALL);
  await evalRetry(page, (c) => window.__abraham.goto(1, c, true), ch);
  await waitFor(page, (c) => { const s = window.__abraham.state(); return s.book === 1 && s.chapter === c && !!s.stage; }, { timeout: 15000, args: [ch] });
  for (let i = 0; i < 12 && (await cutTag(page)); i++) { await evalRetry(page, () => window.__abraham.skipCutscenes()); await waitFrames(page, 8); }
  await waitFrames(page, 10);
  // 상호작용 2~3개만 진행(장 끝내지 않게), kit 가 걸리면 풀게 둔다
  const ids = await evalRetry(page, () => window.__abraham.interactionIds());
  let done = 0;
  for (const id of ids.filter((x) => !/_(done|end)$/.test(x) && !x.includes('#'))) {
    if (done >= 3) break;
    await evalRetry(page, (i) => window.__abraham.activate(i), id);
    await sleep(250);
    for (let w = 0; w < 80 && (await kitKind(page)); w++) await sleep(250);
    if ((await st(page)).chapter !== ch || await cutTag(page)) break;
    done++;
  }
  await waitFrames(page, 20);
  const before = await st(page);
  await evalRetry(page, () => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
  await sleep(500);
  const saved = await evalRetry(page, () => Object.keys(localStorage).filter((k) => k.startsWith('abraham.save')).map((k) => `${k}:${localStorage.getItem(k).length}`));
  note(ch, 'resume_saved', `${JSON.stringify(before)} keys=${saved.join(',')}`);
  await page.close();
  // 다시 읽기 — 첫 프레임들을 빠르게 연달아 캡처 (카드는 2초만 뜬다)
  page = await ctx.newPage();
  await page.setViewport({ width: 960, height: 600 });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('abraham.help.seen.v1', '1'); } catch { /* */ } });
  // 카드는 2초만 뜬다 — 문서가 열리자마자 토스트 문구를 기록해 둔다
  await page.evaluateOnNewDocument(() => {
    window.__toastLog = [];
    setInterval(() => { const h = window.__AGY_DEBUG__?.hud; const rc = h?.resumeCard; const t = rc ? [rc.title, rc.task, rc.age].filter(Boolean).join(' / ') : h?.activeDialogue?.text; if (t && !window.__toastLog.includes(t)) window.__toastLog.push(t); }, 30);
  });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => !!window.__abraham?.state, { timeout: 20000 });
  await waitFor(page, () => !!(window.__AGY_DEBUG__?.hud?.resumeCard || window.__AGY_DEBUG__?.hud?.activeDialogue), { timeout: 3000, interval: 30 });
  await page.screenshot({ path: path.join(OUT, `resume_ch${nn(ch)}_card.png`) }); // 카드가 뜨자마자
  await waitFrames(page, 8);
  const stAfter = await st(page);
  await page.screenshot({ path: path.join(OUT, `resume_ch${nn(ch)}.png`) });
  note(ch, 'resume_toast_log', JSON.stringify(await evalRetry(page, () => window.__toastLog)));
  const toasts = await evalRetry(page, () => window.__AGY_DEBUG__.hud.toasts?.map((t) => t.text)?.join(' || ') ?? '');
  const goal = await evalRetry(page, () => window.__AGY_DEBUG__.hud.goal);
  note(ch, 'resume_after', `${JSON.stringify(stAfter)} toasts="${toasts}" goal="${String(goal).replace(/\n/g, ' / ')}"`);
  await page.close();
  await ctx.close();
}

const browser = await launch();
try {
  for (let ch = 0; ch < 13; ch++) {
    if (process.env.RESUME_ONLY) break;
    if (only && !only.includes(ch)) continue;
    console.log(`[장 ${ch}]`);
    try { await captureChapter(browser, ch, false); } catch (e) { note(ch, 'ERROR', String(e).slice(0, 200)); }
    if (PORTRAIT.has(ch)) { try { await captureChapter(browser, ch, true); } catch (e) { note(ch, 'portrait_ERROR', String(e).slice(0, 200)); } }
  }
  for (const ch of [3, 7, 11]) {
    if (only && !only.includes(ch)) continue;
    console.log(`[이어하기 ${ch}]`);
    try { await captureResume(browser, ch); } catch (e) { note(ch, 'resume_ERROR', String(e).slice(0, 200)); }
  }
} finally {
  await browser.close();
  const f = path.join(OUT, 'chapters_report.json');
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* */ }
  fs.writeFileSync(f, JSON.stringify({ ...prev, ...report }, null, 2));
}
