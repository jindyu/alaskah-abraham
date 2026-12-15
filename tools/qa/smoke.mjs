// 스모크 검사: 빌드 → 미리보기 서버 → 헤드리스 크롬으로 무대가 뜨는지 확인하고 스크린샷을 남긴다.
//   node tools/qa/smoke.mjs [--stage test_dunes[,beersheba,...]] [--budget] [--out docs/reboot/shots/stage0] [--report docs/reboot/reports/stage0_smoke.json] [--no-build]
//   --stage 는 여러 번 또는 쉼표로 여러 무대를 줄 수 있다. --budget: 모바일 드로우콜 ≤ 120, 삼각형 ≤ 250000 을 넘으면 실패 (stage1 §6).
// 크롬 위치: 환경 변수 CHROME_PATH, 없으면 설치된 Chrome 채널.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { buildApp, startPreview } from './vite.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (name, dflt) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : dflt);
const STAGES = argv.flatMap((a, i) => (argv[i - 1] === '--stage' ? a.split(',') : [])).filter(Boolean);
if (STAGES.length === 0) STAGES.push('test_dunes');
const STAGE = STAGES.join(',');
const BUDGET = argv.includes('--budget');
const BUDGET_MOBILE = { calls: 120, triangles: 250000 };
const OUT = path.resolve(root, opt('--out', 'docs/reboot/shots/stage0'));
const REPORT = path.resolve(root, opt('--report', 'docs/reboot/reports/stage0_smoke.json'));
const PORT = 5175;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEVICES = {
  desktop: { width: 1280, height: 720, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const TIMES = ['afternoon', 'dusk'];

if (!argv.includes('--no-build')) {
  console.log('[smoke] vite build');
  try {
    await buildApp(root);
  } catch (e) {
    console.error('[smoke] build failed', e);
    process.exit(1);
  }
}

console.log('[smoke] preview server');
const server = await startPreview(root, PORT);
const BASE = server.url;

async function waitState(page, timeout = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await page.evaluate(() => window.__reboot?.state() ?? null).catch(() => null);
    if (s && (s.ready || s.error)) return s;
    await sleep(100);
  }
  return null;
}

const results = [];
let browser;
let failed = false;
try {
  const launch = { headless: true, args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist'] };
  if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
  else launch.channel = 'chrome';
  browser = await puppeteer.launch(launch);
  mkdirSync(OUT, { recursive: true });

  const cases = [];
  for (const [device, viewport] of Object.entries(DEVICES)) {
    for (const stage of STAGES) for (const time of TIMES) cases.push({ device, viewport, time, stage, expectError: false });
  }
  cases.push({ device: 'desktop', viewport: DEVICES.desktop, time: 'afternoon', stage: 'no_such_stage', expectError: true });

  for (const c of cases) {
    const page = await browser.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(String(e)));
    await page.setViewport(c.viewport);
    const url = `${BASE}?stage=${c.stage}&time=${c.time}&qa=1&freeze=1`;
    await page.goto(url, { waitUntil: 'load' });
    let s = await waitState(page);
    const gpu = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    if (s?.ready) {
      await sleep(3000); // fps 를 재려면 몇 초 돌린다
      s = await page.evaluate(() => window.__reboot.state());
    }
    const name = c.expectError ? 'error_missing_stage' : STAGES.length > 1 ? `${c.stage}_${c.device}_${c.time}` : `${c.device}_${c.time}`;
    const shot = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: shot });
    const problems = [];
    if (!s) problems.push('state never became ready or error');
    else if (c.expectError) {
      if (!s.error) problems.push('expected an error for a missing stage');
    } else {
      if (s.error) problems.push(`error: ${s.error}`);
      if (s.markers.length < 1) problems.push('no markers');
      if (Math.abs(s.probeGap) > 0.01) problems.push(`probe gap ${s.probeGap}`);
      if (BUDGET && c.device === 'mobile') {
        if (s.drawCalls > BUDGET_MOBILE.calls) problems.push(`mobile draw calls ${s.drawCalls} > ${BUDGET_MOBILE.calls}`);
        if (s.triangles > BUDGET_MOBILE.triangles) problems.push(`mobile triangles ${s.triangles} > ${BUDGET_MOBILE.triangles}`);
      }
      if (s.diagnostics > 0) problems.push(`${s.diagnostics} diagnostics`);
      const unexpected = consoleErrors.filter((e) => !/favicon/.test(e));
      if (unexpected.length) problems.push(`console errors: ${unexpected.join(' | ')}`);
    }
    if (problems.length) failed = true;
    results.push({ case: name, url, gpu, ok: problems.length === 0, problems, state: s, screenshot: path.relative(root, shot).split(path.sep).join('/') });
    console.log(`[smoke] ${name}: ${problems.length ? 'FAIL ' + problems.join('; ') : 'ok'}`
      + (s?.ready ? ` — fps ${s.fps}, tris ${s.triangles}, calls ${s.drawCalls}, terrain ${s.terrainMs.toFixed(0)}ms, load ${s.loadMs.toFixed(0)}ms` : ''));
    await page.close();
  }
} catch (e) {
  failed = true;
  console.error('[smoke]', e);
} finally {
  await browser?.close();
  await server.close();
}

mkdirSync(path.dirname(REPORT), { recursive: true });
writeFileSync(REPORT, JSON.stringify({ at: new Date().toISOString(), stage: STAGE, budget: BUDGET ? BUDGET_MOBILE : null, ok: !failed, results }, null, 2) + '\n');
console.log(`[smoke] ${failed ? 'FAILED' : 'OK'} — report ${path.relative(root, REPORT).split(path.sep).join('/')}`);
process.exit(failed ? 1 : 0);
