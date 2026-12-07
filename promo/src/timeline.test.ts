import { describe, expect, it } from 'vitest';
import { BEATS, BEAT_FRAMES, TOTAL_FRAMES, beatStart } from './timeline';

describe('timeline', () => {
  it('has ten beats of ninety frames that fill thirty seconds', () => {
    expect(BEATS).toHaveLength(10);
    expect(BEATS.map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(beatStart(9) + BEAT_FRAMES).toBe(TOTAL_FRAMES);
  });

  it('fills every beat with two or three cuts that tile it without gaps', () => {
    for (const b of BEATS) {
      expect(b.cuts.length).toBeGreaterThanOrEqual(b.index === 9 ? 1 : 2);
      expect(b.cuts.length).toBeLessThanOrEqual(3);
      let at = 0;
      for (const c of b.cuts) {
        expect(c.from).toBe(at);
        at += c.duration;
      }
      expect(at).toBe(BEAT_FRAMES);
    }
  });

  it('uses the exact subtitle copy from the spec', () => {
    expect(BEATS.map((b) => b.subtitle)).toEqual([
      '광고비, 효과 있었나요?', '가게 이름만 검색하면', null, '얼마까지 쓸지 먼저 정하고',
      '크리에이터가 먼저 찾아와요', '돈은 Cora가 보관', null, '광고비는 본 만큼만',
      '남은 예산은 환불', '지금 사전 등록하세요',
    ]);
    expect(BEATS[8].footnote).toBe('수수료 별도');
  });

  it('maps beats to the screens in the spec', () => {
    const apps = (i: number) =>
      BEATS[i].cuts.flatMap((c) => (c.source.kind === 'app' ? [c.source.recording] : []));
    expect(apps(1)).toContain('naverSearch');
    expect(apps(2)).toContain('storePage');
    expect(apps(3)).toContain('budget');
    expect(apps(4)).toContain('applicants');
    expect(apps(5)).toEqual(expect.arrayContaining(['pay', 'storeCollab']));
    expect(apps(6)).toContain('reels');
    expect(apps(7)).toContain('result');
    expect(apps(8)).toContain('metrics');
    expect(BEATS[0].cuts.every((c) => c.source.kind === 'live')).toBe(true);
    expect(BEATS[6].cuts[0].source).toEqual({ kind: 'live', slot: 'shoot1' });
  });
});
