import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { resolveVoicePath } from '../src/audio/audioManager';

/** 녹음이 아직 없는 대사 수의 상한. 녹음을 추가하면 이 수를 줄인다 (늘리지 말 것) */
const MAX_UNVOICED = 19;

interface VoiceLine { file: string; chapter: string; role: string; text: string; path?: string }

function sceneVoices(): VoiceLine[] {
  const dir = join(__dirname, '..', 'src/systems/scenes');
  const out: VoiceLine[] = [];
  for (const b of readdirSync(dir, { withFileTypes: true })) {
    if (!b.isDirectory()) continue;
    for (const f of readdirSync(join(dir, b.name)).filter((n) => n.endsWith('.ts'))) {
      const src = readFileSync(join(dir, b.name, f), 'utf8');
      const re = /voice: \{ chapter: '([^']*)', role: '([^']*)', text: '((?:\\'|[^'])*)'(?:, path: '([^']*)')? \}/g;
      for (const m of src.matchAll(re)) {
        out.push({ file: `${b.name}/${f}`, chapter: m[1], role: m[2], text: m[3].replace(/\\'/g, "'"), path: m[4] });
      }
    }
  }
  return out;
}

describe('컷신 음성 연결', () => {
  const lines = sceneVoices();

  it('직접 지정한 음성 파일은 모두 실제 녹음 목록에 있다', () => {
    const bad = lines.filter((l) => l.path && resolveVoicePath('', l.role, l.chapter, l.path) !== l.path.replace(/^res:\/\/assets\//, ''));
    expect(bad.map((l) => `${l.file}: ${l.path}`)).toEqual([]);
  });

  it(`녹음을 찾지 못하는 대사가 ${MAX_UNVOICED}줄을 넘지 않는다`, () => {
    const silent = lines.filter((l) => !resolveVoicePath(l.text, l.role, l.chapter, l.path));
    expect(lines.length).toBeGreaterThan(100);
    expect(silent.length, silent.map((l) => `${l.file} ${l.chapter}: ${l.text}`).join('\n')).toBeLessThanOrEqual(MAX_UNVOICED);
  });
});
