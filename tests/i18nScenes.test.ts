import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import en from '../src/i18n/en.json';
import enExtra from '../src/i18n/en_extra.json';

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

/** 장면·행동·장 기본 목표에 쓰인 한국어 문자열이 모두 영어 번역을 가진다 (줄바꿈으로 이은 목표는 줄마다) */
describe('장면·행동 문자열 번역', () => {
  it('번역 없는 한국어 문자열이 없다', () => {
    const known = new Set<string>([...Object.keys(en), ...Object.keys(enExtra)]);
    const root = join(__dirname, '..', 'src');
    const files = [...walk(join(root, 'systems/actions')), ...walk(join(root, 'systems/scenes')), join(root, 'systems/story.ts')];
    const missing: string[] = [];
    const re = /'((?:\\'|[^'\n])*[가-힣](?:\\'|[^'\n])*)'/g;
    for (const f of files) {
      for (const m of readFileSync(f, 'utf8').matchAll(re)) {
        const s = m[1].replace(/\\'/g, "'");
        if (s.includes('${')) continue;
        const whole = s.replace(/\\n/g, '\n').trim();
        if (known.has(whole) || known.has(whole.replace(/\n/g, ''))) continue;
        for (const part of whole.split('\n')) {
          const p = part.trim();
          if (p && /[가-힣]/.test(p) && !known.has(p)) missing.push(`${f.slice(root.length + 1)}: ${p}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
