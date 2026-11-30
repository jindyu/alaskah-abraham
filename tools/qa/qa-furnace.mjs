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

  // 다음 자막까지 넘기기 (단계 시작 0.6초 동안은 입력을 받지 않으므로 넉넉히 누른다)
  const advanceTo = async (searchStr, maxPress = 40) => {
    for (let k = 0; k < maxPress; k++) {
      const cur = await page.evaluate(() => window.__AGY_DEBUG__?.cutscene?.caption?.text || '');
      if (cur.includes(searchStr)) return true;
      await page.keyboard.press('Space');
      await sleep(350);
    }
    console.warn(`  ! 자막을 찾지 못함: ${searchStr}`);
    return false;
  };
  const shot = async (name, desc) => {
    await page.screenshot({ path: path.join(QA_DIR, name) });
    console.log(`  ✓ 캡처: ${name} (${desc})`);
  };

  // 샷 1: 던져짐 — 하얗게 타는 화면 뒤 쓰러진 병사들
  await advanceTo('병사들이 아브람을 들어');
  await sleep(700);
  await shot('01_thrown_into_fire.png', '던져짐, 던진 자들이 쓰러짐');

  // 샷 2: 사흘째 불 속을 걷는 그림자
  await advanceTo('사람 그림자 하나가');
  await sleep(900);
  await shot('02_walking_in_fire.png', '불 속을 걷는 그림자');

  // 샷 3: 걸어 나옴, 타서 끊어진 결박 줄 클로즈업 (시그니처 소품)
  await advanceTo('줄만 타서 끊어져');
  await sleep(700);
  await shot('03_burned_cords.png', '결박만 탄 줄');

  // 샷 4: 니므롯 — "우연이다"
  await advanceTo('우연이다');
  await sleep(600);
  await shot('04_nimrod_chance.png', '뒷걸음질 뒤 우연이라 우기는 니므롯');

  // 샷 5: 하란 — 불길을 보지 않고 데라의 얼굴에 머무는 카메라
  await advanceTo('다시 나오지 못했다');
  await sleep(600);
  await shot('05_terah_face.png', '하란의 죽음, 데라의 얼굴');

  // 샷 6: 데라의 마지막 줄과 정적, 장면이 끝난 뒤 주인공이 돌아왔는지
  await advanceTo('아무도 그를 일으키지 못했다');
  await sleep(800);
  await shot('06_terah_kneels.png', '무릎 꿇은 데라');
  for (let k = 0; k < 6; k++) { await page.keyboard.press('Space'); await sleep(400); }
  await sleep(3600);
  const after = await page.evaluate(() => ({ running: !!window.__AGY_DEBUG__?.cutscene?.running, caption: window.__AGY_DEBUG__?.cutscene?.caption?.text ?? null }));
  if (after.running) console.warn('  ! 장면이 아직 끝나지 않음', after);
  await shot('07_after_scene.png', '장면 뒤 정리된 화면');

  await browser.close();
  console.log('[QA] 풀무불 결과 장면 7컷 캡처 완료');
}

runQa().catch((err) => {
  console.error('[QA Failed]', err);
  process.exit(1);
});
