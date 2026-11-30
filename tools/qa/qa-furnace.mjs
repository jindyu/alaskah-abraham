#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { waitFor, gotoChapter, waitFrames } from './lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const QA_DIR = path.join(ROOT, 'docs/qa/furnace');
fs.mkdirSync(QA_DIR, { recursive: true });

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = process.env.PORT ? Number(process.env.PORT) : 5174;

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runQa() {
  console.log('[QA] 우르 풀무불 결과 장면(7장) 촬영 시작...');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,720'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });

  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[Browser Error]', msg.text());
  });

  // 첫 실행 도움말이 열려 있으면 메뉴로 취급되어 컷신 시간이 멈춘다 — 다른 QA 처럼 본 것으로 둔다
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('abraham.help.seen.v1', '1'); } catch { /* 저장소 없음 */ } });
  await page.goto(`http://localhost:${PORT}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await waitFor(page, () => !!window.__abraham && !!window.__AGY_DEBUG__, { timeout: 20000 });

  await sleep(1500); // 장 흐름이 첫 장을 다 세울 때까지
  // 1. 1권 7장(색인 7, 풀무불)으로 정식 이동: 인트로·컷신을 정리하고 무대가 자리 잡게 한다 (0장 장막 상태에서 찍지 않기 위해)
  const at = await gotoChapter(page, 1, 7, { port: PORT });
  if (!at.ok) throw new Error(`1권 7장(색인 7) 이동 실패: ${JSON.stringify(at)}`);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__abraham.skipCutscenes()); await sleep(300); }
  await waitFrames(page, 30);
  await sleep(600);

  // 2. 풀무불 결과 장면(7장, 장 명세 result) 트리거 — 장미 동산·넷째 사람 없음, 하란의 죽음은 데라의 얼굴로
  console.log('  -> 풀무불 결과 장면 트리거 실행');
  await sleep(1200);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.evaluate(() => {
      if (window.__AGY_DEBUG__) {
        window.__AGY_DEBUG__.triggerFurnace();
      }
    });
    await sleep(900);
    const tag = await page.evaluate(() => (window.__AGY_DEBUG__?.cutscene?.running ? window.__AGY_DEBUG__.cutscene.tag : ''));
    if (tag === 'furnace_miracle') break;
    console.warn(`  ! 풀무불 장면이 돌지 않음 (${tag || '없음'}) — 다시 트리거`);
  }

  // 자막이 바뀔 때마다 차례로 찍는다 (대본 문구가 바뀌어도 깨지지 않게 — 문구 검색 대신 순서)
  const fs2 = await import('node:fs');
  for (const f of fs2.readdirSync(QA_DIR)) if (f.endsWith('.png')) fs2.unlinkSync(path.join(QA_DIR, f));
  let last = '', n = 0;
  for (let w = 0; w < 40; w++) { if (await page.evaluate(() => !!window.__AGY_DEBUG__?.cutscene?.running)) break; await sleep(250); }
  for (let k = 0; k < 160 && n < 12; k++) {
    const st = await page.evaluate(() => ({ run: !!window.__AGY_DEBUG__?.cutscene?.running, cap: window.__AGY_DEBUG__?.cutscene?.caption?.text || '' }));
    if (!st.run) break;
    if (st.cap && st.cap !== last) {
      last = st.cap; n++;
      await sleep(900); // 타자 효과·카메라가 자리 잡게
      const name = `${String(n).padStart(2, '0')}_caption.png`;
      await page.screenshot({ path: path.join(QA_DIR, name) });
      console.log(`  ✓ 캡처: ${name} — ${st.cap.slice(0, 40)}`);
      await sleep(700);
      await page.keyboard.press('Space');
    }
    await sleep(300);
  }
  for (let k = 0; k < 6; k++) { await page.keyboard.press('Space'); await sleep(400); }
  await sleep(3600);
  const after = await page.evaluate(() => ({ running: !!window.__AGY_DEBUG__?.cutscene?.running, caption: window.__AGY_DEBUG__?.cutscene?.caption?.text ?? null }));
  if (after.running) console.warn('  ! 장면이 아직 끝나지 않음', after);
  await page.screenshot({ path: path.join(QA_DIR, '99_after_scene.png') });
  console.log('  ✓ 캡처: 99_after_scene.png (장면 뒤 정리된 화면)');

  await browser.close();
  console.log(`[QA] 풀무불 결과 장면 캡처 완료`);
}

runQa().catch((err) => {
  console.error('[QA Failed]', err);
  process.exit(1);
});
