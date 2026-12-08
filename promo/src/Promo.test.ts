import { describe, expect, it } from 'vitest';
import { FALLBACKS } from './fallbacks';
import { musicFile } from './Promo';
import { CUT_SEGMENTS, RECORDINGS, cutFocus } from './recordings';
import { BEATS, BEAT_FRAMES, FPS, TOTAL_FRAMES, beatStart } from './timeline';
import { countUpValue, formatViews } from './parts/countUpValue';
import { COUNT_UP, subtitleBox, subtitlePosition } from './parts/layout';
import { outlineOverlaps, placementAt, visibleRegion } from './parts/phoneGeometry';

describe('promo assembly', () => {
  it('has a fallback for every live slot used in the timeline', () => {
    const slots = BEATS.flatMap((b) => b.cuts.flatMap((c) => (c.source.kind === 'live' ? [c.source.slot] : [])));
    for (const s of new Set(slots)) expect(FALLBACKS[s]).toBeDefined();
  });

  it('plays music only when a music file is present', () => {
    expect(musicFile([])).toBeNull();
    expect(musicFile(['music.mp3'])).toBe('music.mp3');
    expect(musicFile(['live/hook1.mp4', 'fonts/NotoSansKR-Bold.otf'])).toBeNull();
  });

  it('fills thirty seconds at thirty frames per second', () => {
    expect(TOTAL_FRAMES).toBe(30 * FPS);
    expect(beatStart(9) + BEAT_FRAMES).toBe(TOTAL_FRAMES);
  });
});

describe('beat 7 count', () => {
  const beat = BEATS[7];
  const countCutIndex = COUNT_UP.cut;
  const cut = beat.cuts[countCutIndex];
  const key = `7-${countCutIndex}`;
  // 회전 방향 x 휙 빠지는 방향. 옆으로 움직여도 세로 배치가 같아 숫자 자리·앱 숫자 가림이 그대로여야 한다.
  const motions = ([1, -1] as const).flatMap((d) => ([undefined, 1, -1] as const).map((w): [1 | -1, 1 | -1 | undefined] => [d, w]));

  it('runs in the result cut and stops exactly on the on-screen value at the cut end', () => {
    expect(cut.source).toEqual({ kind: 'app', recording: 'result' });
    expect(COUNT_UP.target).toBe(12500);
    expect(formatViews(countUpValue(cut.duration - 1, cut.duration, COUNT_UP.target))).toBe('12,500회');
    expect(countUpValue(0, cut.duration, COUNT_UP.target)).toBe(0);
  });

  it('keeps the app own number out of frame while the count runs, so two numbers never show together', () => {
    const counted = RECORDINGS.result.hidden.find((b) => b.yFrom < 0.38 && b.yTo > 0.4);
    expect(counted).toBeDefined();
    for (const [direction, whip] of motions) {
      for (let f = 0; f < cut.duration; f++) {
        const region = visibleRegion(placementAt(cutFocus(key), f, cut.duration, direction, whip));
        if (region) expect(region.vTo, `frame ${f}`).toBeLessThanOrEqual(counted!.yFrom);
      }
    }
  });

  it('draws the count in the white area between the subtitle and the phone', () => {
    const sub = subtitleBox(subtitlePosition(beat.index));
    expect(COUNT_UP.y).toBeGreaterThanOrEqual(sub.y + sub.height);
    const box = { x: 0, y: COUNT_UP.y, width: 1080, height: COUNT_UP.height };
    for (const [direction, whip] of motions) {
      for (let f = 0; f < cut.duration; f++) {
        expect(outlineOverlaps(placementAt(cutFocus(key), f, cut.duration, direction, whip), box, 16), `frame ${f}`).toBe(false);
      }
    }
  });

  it('is followed by a cut that shows the app own 12,500 unchanged', () => {
    expect(beat.cuts[countCutIndex + 1].source).toEqual({ kind: 'app', recording: 'metrics' });
    expect(CUT_SEGMENTS[`7-${countCutIndex + 1}`].recording).toBe('metrics');
  });
});
