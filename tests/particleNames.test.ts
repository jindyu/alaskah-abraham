import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PARTICLE_EFFECTS, resolveEffect } from '../src/renderer/particles';

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('파티클 효과 이름', () => {
  it('fire_ember 별칭은 불씨(embers)로 나간다', () => {
    expect(resolveEffect('fire_ember')).toBe('embers');
    expect(resolveEffect('')).toBe('impact_dust');
  });

  it('소스에서 emit 하는 모든 효과 이름이 등록된 효과로 풀린다 (회색 기본 큐브 방지)', () => {
    const known = new Set<string>(PARTICLE_EFFECTS);
    const unknown: string[] = [];
    for (const file of walk(join(__dirname, '..', 'src'), [])) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/\.emit\(\s*'([a-z_]+)'/g)) {
        if (!known.has(resolveEffect(m[1]))) unknown.push(`${file}: ${m[1]}`);
      }
    }
    expect(unknown).toEqual([]);
  });
});
