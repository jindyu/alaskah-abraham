// 단계 1-1 콘티를 처음부터 다시 만든다: 빌드 → 구도 촬영(가로·세로) → 메모 붙인 판 2장.
//   npm run qa:storyboard   →  docs/reboot/shots/stage1/storyboard_A.png, storyboard_B.png (로컬 전용, R18)
// 필요: Chrome(또는 CHROME_PATH), Python 3 + Pillow(PYTHON 으로 실행 파일 지정 가능). Blender 는 필요 없다(무대 데이터는 git 에 있음).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const win = process.platform === 'win32';
const RAW = 'docs/reboot/shots/stage1/storyboard_raw';
const SHOTS = [
  ['a1', 'a1_tent_close', 'beersheba', 'tent_close'],
  ['a2', 'a2_tent_mid', 'beersheba', 'tent_mid'],
  ['a3', 'a3_camp_wide', 'beersheba', 'camp_wide'],
  ['b1', 'b1_base_wide', 'babel_plain', 'base_wide'],
  ['b2', 'b2_base_mid', 'babel_plain', 'base_mid'],
  ['b3', 'b3_river_far', 'babel_plain', 'river_far'],
];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: win });
  if (r.status !== 0) {
    console.error(`[storyboard] failed: ${cmd} ${args.slice(0, 3).join(' ')} …`);
    process.exit(1);
  }
}

run('npx', ['vite', 'build', '--logLevel', 'warn']);
run('node', ['tools/qa/shots.mjs', '--out', RAW,
  ...SHOTS.map(([, land, stage, shot]) => `${land}=stage=${stage}&shot=${shot}&clean=1`)]);
run('node', ['tools/qa/shots.mjs', '--size', '390x844', '--out', `${RAW}/portrait`,
  ...SHOTS.map(([por, , stage, shot]) => `${por}=stage=${stage}&shot=${shot}&clean=1`)]);
run(process.env.PYTHON ?? (win ? 'python' : 'python3'), ['tools/qa/storyboard.py', root]);
