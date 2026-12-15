// 머리 비율 세트 비교 촬영: 세트 × {tent_close, tent_mid} × {calm, worry}
//   node tools/qa/actor_compare.mjs [--stage beersheba] [--no-build] r1 r55 r40 r25
//   결과: docs/reboot/shots/stage1/actors_scene/<세트>/<구도>_<calm|worry>.png  (먼저 `npx vite build` 가 되어 있어야 한다. --no-build 는 호환용)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const stage = argv.includes('--stage') ? argv[argv.indexOf('--stage') + 1] : 'beersheba';
const sets = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--stage');
if (sets.length === 0) sets.push('r1');
let failed = false;
for (const set of sets) {
  if (!existsSync(path.join(root, 'public', 'actors', '_test', set, 'esau.glb'))) {
    console.log(`[actor_compare] ${set}: public/actors/_test/${set}/esau.glb 없음 — 건너뜀`);
    failed = true;
    continue;
  }
  const out = path.join(root, 'docs', 'reboot', 'shots', 'stage1', 'actors_scene', set);
  const shots = [];
  for (const shot of ['tent_close', 'tent_mid']) {
    for (const expr of ['calm', 'worry']) {
      shots.push(`${shot}_${expr}=stage=${stage}&shot=${shot}&clean=1&actors=${set}${expr === 'worry' ? '&expr=worry' : ''}`);
    }
  }
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'qa', 'shots.mjs'), '--out', out, ...shots], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
