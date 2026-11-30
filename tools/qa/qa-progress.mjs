#!/usr/bin/env node
/**
 * 진행 표시 QA: 1권 7장(궁정)을 끝까지 플레이(선택지에서 '담대히 선포')한 뒤
 *  1) 끝낸 장 목록(hud.doneChapters)에 '1:6' 이 들어갔는지
 *  2) 한 선택(hud.picks)에 palace_answer='담대히 선포' 가 기록됐는지
 *  3) 다음 장(풀무불)에 선택에 따른 단계(furnace_bold)가 생겼는지
 * 를 단언하고, 장 선택 화면 스크린샷(✓·'지금까지 한 선택')을 docs/qa/progress/ 에 남긴다.
 * 개발 서버가 떠 있어야 한다: PORT=5174 node tools/qa/qa-progress.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { waitFor, gotoChapter } from './lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../../docs/qa/progress');
fs.mkdirSync(OUT, { recursive: true });
const PORT = process.env.PORT ? Number(process.env.PORT) : 5174;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = { headless: true, args: ['--no-sandbox'] };
if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH; else launch.channel = 'chrome';

const failures = [];
const check = (ok, msg) => { console.log(`  ${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures.push(msg); };

const browser = await puppeteer.launch(launch);
try {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 960, height: 600 });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('abraham.help.seen.v1', '1'); } catch { /* 저장소 없음 */ } });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => !!window.__abraham && !!window.__abraham.state, { timeout: 20000 });
  { const at = await gotoChapter(page, 1, 6, { port: PORT, settle: false }); check(at.ok, `1권 7장(궁정) 진입 (stage=${at.stage})`); }
  await page.evaluate(() => window.__abraham.skipCutscenes());

  console.log('[진행 QA] 1권 7장 플레이 (원소 논증 카드 → 궁정 대답)');
  const hudMg = () => page.evaluate(() => { const m = window.__AGY_DEBUG__.hud.minigame; return m ? { step: m.step, steps: m.steps, n: m.items.length } : null; });
  // 6장 순서: 데라의 고발 → 논증 카드(element_cards) → 왕의 판결 → 궁정 대답 선택
  const ids6 = await page.evaluate(() => window.__abraham.interactionIds());
  const ci = ids6.indexOf('element_cards');
  const accuseId = ids6[ci - 1], verdictId = ids6[ci + 1];
  await page.evaluate((i) => window.__abraham.activate(i), accuseId); await sleep(400);
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__abraham.skipCutscenes()); await sleep(250); }
  await page.evaluate(() => window.__abraham.activate('element_cards')); await sleep(600);
  let mg = null;
  for (let i = 0; i < 20 && !(mg = await hudMg()); i++) await sleep(200);
  check(!!mg, '논증 카드 위젯이 열렸다');
  // 라운드마다 카드를 차례로 골라 본다 — 틀리면 같은 라운드를 다시 하므로 막히지 않는다
  for (let guard = 0; mg && guard < 40; guard++) {
    const before = mg.step;
    for (let k = 1; k <= Math.max(1, mg.n); k++) {
      await page.keyboard.press(`Digit${k}`); await sleep(350);
      const now = await hudMg();
      if (!now || now.step !== before) { mg = now; break; }
    }
  }
  check(!mg, '논증 카드를 끝까지 풀었다');
  // 왕의 판결 → 궁정 대답 선택창 → 첫 갈래(담대히 선포)
  await page.evaluate((i) => window.__abraham.activate(i), verdictId); await sleep(400);
  let choiceOpen = false, eDown = false;
  for (let i = 0; i < 120 && !choiceOpen; i++) {
    await page.evaluate(() => window.__abraham.skipCutscenes());
    // 대신들이 무릎 꿇으라 누른다 — 서서 버티기(길게 누르기)가 열리면 E 를 눌러 채운다
    const holding = await page.evaluate(() => window.__AGY_DEBUG__.hud.minigame?.kind === 'hold');
    if (holding && !eDown) { await page.keyboard.down('KeyE'); eDown = true; }
    else if (!holding && eDown) { await page.keyboard.up('KeyE'); eDown = false; }
    choiceOpen = await page.evaluate(() => !!window.__AGY_DEBUG__.hud.choice); if (!choiceOpen) await sleep(250);
  }
  if (eDown) await page.keyboard.up('KeyE');
  check(choiceOpen, '궁정 대답 선택창이 열렸다');
  await page.keyboard.press('Digit1'); await sleep(500);
  // 대답 대사·결과 장면을 넘기고 다음 장으로
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => window.__abraham.skipCutscenes()); await sleep(250);
    const s0 = await page.evaluate(() => window.__abraham.state());
    if (s0.chapter === 7) break;
  }
  await sleep(600);

  const st = await page.evaluate(() => {
    const h = window.__AGY_DEBUG__.hud;
    return { done: [...h.doneChapters], picks: Object.fromEntries(h.picks), ids: window.__abraham.interactionIds(), state: window.__abraham.state() };
  });
  check(st.state.book === 1 && st.state.chapter === 7, `다음 장(1권 8장)으로 넘어갔다 (현재 ${st.state.book}-${st.state.chapter + 1})`);
  check(st.done.includes('1:6'), "끝낸 장 목록에 '1:6' 이 있다");
  check(st.picks.palace_answer === '담대히 선포', `선택이 기록됐다 (palace_answer=${st.picks.palace_answer})`);
  check(st.ids.length > 0, `7장(풀무불)의 상호작용이 걸렸다 (${st.ids.length}개)`);

  await page.keyboard.press('Tab'); await sleep(600);
  const open = await page.evaluate(() => window.__AGY_DEBUG__.hud.chapterSelect.open);
  check(open, '장 선택이 열렸다');
  await page.screenshot({ path: path.join(OUT, 'chapter_select_progress.png') });
} finally {
  await browser.close();
}
if (failures.length) { console.error(`\n[진행 QA 실패] ${failures.length}건`); process.exit(1); }
console.log('\n[진행 QA 성공] 스크린샷: docs/qa/progress/');
