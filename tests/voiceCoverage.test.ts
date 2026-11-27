import { describe, expect, it } from 'vitest';
import { voiceCoverage } from '../src/audio/audioManager';

describe('voiceCoverage', () => {
  it('녹음이 있는 줄과 없는 줄을 센다', () => {
    const r = voiceCoverage([
      { text: '이 이야기는 창세기 9장부터 25장까지를 뼈대로 삼는다.' },
      { text: '존재하지 않는 대사입니다 zzz', role: '아브람', chapter: 'x' },
    ]);
    expect(r.total).toBe(2);
    expect(r.hit).toBe(1);
    expect(r.miss).toBe(1);
    expect(r.rate).toBe(0.5);
    expect(r.missing[0].role).toBe('아브람');
  });
  it('빈 목록은 적중률 1, 잘못된 path 는 miss', () => {
    expect(voiceCoverage([]).rate).toBe(1);
    expect(voiceCoverage([{ text: '', path: 'audio/voice/none.ogg' }]).miss).toBe(1);
  });
});
