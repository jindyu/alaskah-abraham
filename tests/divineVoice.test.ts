import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as unknown as { document?: unknown };
  const noop = new Proxy({}, { get: () => () => undefined });
  if (!g.document) {
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});

import { isDivineVoice } from '../src/ui/hudDialogue';

describe('하늘의 음성 자막', () => {
  it('여호와·하나님의 voice 자막은 초상 없이 그린다', () => {
    expect(isDivineVoice({ speaker: '여호와', style: 'voice' })).toBe(true);
    expect(isDivineVoice({ speaker: '하나님', style: 'voice' })).toBe(true);
  });
  it('사람·천사 화자나 일반 자막은 초상 대화창을 유지한다', () => {
    expect(isDivineVoice({ speaker: '아브라함', style: 'voice' })).toBe(false);
    expect(isDivineVoice({ speaker: '천사', style: 'voice' })).toBe(false);
    expect(isDivineVoice({ speaker: '여호와', style: 'narration' })).toBe(false);
    expect(isDivineVoice({ speaker: null, style: 'voice' })).toBe(false);
  });
});
