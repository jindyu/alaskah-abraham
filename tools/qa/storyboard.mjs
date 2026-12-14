// 단계 1-1 콘티를 처음부터 다시 만든다: 빌드 → 구도 촬영(가로·세로) → 메모 붙인 판 2장.
//   npm run qa:storyboard   →  docs/reboot/shots/stage1/storyboard_A.png, storyboard_B.png (로컬 전용, R18)
// 필요: Chrome(또는 CHROME_PATH), Python 3 + Pillow(실행 파일은 PYTHON 으로 지정 가능). Blender 는 필요 없다(무대 데이터는 git 에 있음).
// 셸을 거치지 않는다: 쿼리의 & 가 Windows 명령 창에서 명령 구분자로 읽히지 않게.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './vite.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = 'docs/reboot/shots/stage1/storyboard_raw';
// [세로 이름, 가로 이름, 무대, 구도(+ 추가 인자)] — 장면 A 는 장막 색 등급
const SHOTS = [
  ['a1', 'a1_tent_close', 'beersheba', 'tent_close&grade=tent'],
  ['a2', 'a2_tent_mid', 'beersheba', 'tent_mid&grade=tent'],
  ['a3', 'a3_camp_wide', 'beersheba', 'camp_wide&grade=tent'],
  ['b1', 'b1_base_wide', 'babel_plain', 'base_wide'],
  ['b2', 'b2_base_mid', 'babel_plain', 'base_mid'],
  ['b3', 'b3_river_far', 'babel_plain', 'river_far'],
];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`[storyboard] failed: ${path.basename(cmd)} ${args.slice(0, 3).join(' ')} …${r.error ? ` (${r.error.message})` : ''}`);
    process.exit(1);
  }
}

/** Pillow 가 깔린 Python 을 찾는다: PYTHON → (Windows) py -3, python → (그 밖) python3, python */
function findPython() {
  const cands = process.env.PYTHON ? [[process.env.PYTHON]]
    : process.platform === 'win32' ? [['py', '-3'], ['python']] : [['python3'], ['python']];
  for (const [cmd, ...pre] of cands) {
    const r = spawnSync(cmd, [...pre, '-c', 'import PIL'], { stdio: 'ignore' });
    if (r.status === 0) return [cmd, pre];
  }
  console.error('[storyboard] Python 3 + Pillow 를 찾지 못했다: `pip install pillow` 하거나 PYTHON 에 python 실행 파일 경로를 준다');
  process.exit(1);
}

const [py, pyPre] = findPython();
await buildApp(root);
const node = process.execPath;
run(node, ['tools/qa/shots.mjs', '--out', RAW,
  ...SHOTS.map(([, land, stage, shot]) => `${land}=stage=${stage}&shot=${shot}&clean=1`)]);
run(node, ['tools/qa/shots.mjs', '--size', '390x844', '--out', `${RAW}/portrait`,
  ...SHOTS.map(([por, , stage, shot]) => `${por}=stage=${stage}&shot=${shot}&clean=1`)]);
// -X utf8: Windows 콘솔 코드 페이지와 상관없이 한글 메시지가 깨지지 않게
run(py, [...pyPre, '-X', 'utf8', 'tools/qa/storyboard.py', root]);
