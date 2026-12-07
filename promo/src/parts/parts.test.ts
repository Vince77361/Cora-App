import { describe, expect, it } from 'vitest';
import { CUT_SEGMENTS, RECORDINGS, cutFocus } from '../recordings';
import { BEATS, HEIGHT, WIDTH } from '../timeline';
import { countUpValue, formatViews } from './countUpValue';
import { resolveClip } from './clips';
import { COLORS, LOGO, SAFE, subtitleBox, subtitlePosition, type SubtitlePosition } from './layout';
import { SCREEN_ASPECT, outlineOverlaps, placementAt, visibleRegion } from './phoneGeometry';

describe('layout', () => {
  it('keeps the subtitle inside the reels safe area', () => {
    for (const position of ['top', 'bottom'] as SubtitlePosition[]) {
      const b = position === 'top' ? subtitleBox() : subtitleBox(position);
      expect(b.x).toBeGreaterThanOrEqual(SAFE.side);
      expect(b.x + b.width).toBeLessThanOrEqual(WIDTH - SAFE.side);
      expect(b.y).toBeGreaterThanOrEqual(SAFE.top);
      expect(b.y + b.height).toBeLessThanOrEqual(HEIGHT - SAFE.bottom);
    }
  });

  it('defaults the subtitle to the top and puts the bottom one below it', () => {
    expect(subtitleBox()).toEqual(subtitleBox('top'));
    expect(subtitleBox('bottom').y).toBeGreaterThan(subtitleBox('top').y + subtitleBox('top').height);
  });

  it('chooses one subtitle position per beat', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(subtitlePosition)).toEqual(['top', 'top', 'top', 'bottom', 'top', 'bottom', 'top', 'top', 'top', 'top']);
  });

  it('uses only the four brand colors', () => {
    expect(Object.values(COLORS).sort()).toEqual(['#17181C', '#5C6068', '#C6FF3D', '#FFFFFF']);
  });

  it('draws the logo from the app mark geometry', () => {
    expect(LOGO).toMatchObject({ viewBox: 26, radius: 6.5, centers: [9.5, 16.5], cy: 13, stroke: 3 });
    expect(LOGO.leftColor).toBe('#17181C');
    expect(LOGO.rightColor).toBe('#C6FF3D');
  });
});

describe('count up', () => {
  it('counts up from zero and stops exactly on the on-screen value', () => {
    const vals = Array.from({ length: 60 }, (_, f) => countUpValue(f, 60, 12500));
    expect(vals[0]).toBe(0);
    expect(vals.at(-1)).toBe(12500);
    vals.forEach((v, i) => {
      expect(Number.isInteger(v)).toBe(true);
      if (i) expect(v).toBeGreaterThanOrEqual(vals[i - 1]);
    });
    expect(countUpValue(200, 60, 12500)).toBe(12500);
    expect(formatViews(12500)).toBe('12,500회');
  });

  it('never overshoots the target before the last frame', () => {
    for (let f = 0; f < 60; f++) expect(countUpValue(f, 60, 12500)).toBeLessThanOrEqual(12500);
  });
});

describe('live clips', () => {
  it('falls back when a live clip file is missing', () => {
    expect(resolveClip('hook1', [])).toBeNull();
    expect(resolveClip('hook1', ['live/hook1.mp4'])).toBe('live/hook1.mp4');
    expect(resolveClip('shoot1', ['live/hook1.mp4'])).toBeNull();
  });
});

// 앱 컷마다 그 컷이 쓰는 focus와 길이, 자막이 있는 비트인지를 모은다.
const appCuts = BEATS.flatMap((beat) =>
  beat.cuts.flatMap((cut, i) => {
    if (cut.source.kind !== 'app') return [];
    const key = `${beat.index}-${i}`;
    const segment = CUT_SEGMENTS[key];
    return [{ key, beat, cut, recording: RECORDINGS[segment.recording], focus: cutFocus(key) }];
  }),
);
const frames = (duration: number) => Array.from({ length: duration }, (_, f) => f);

describe('phone placement', () => {
  it('never lets a hidden band into view in any frame of any app cut', () => {
    expect(appCuts.length).toBeGreaterThan(0);
    for (const { key, cut, recording, focus } of appCuts) {
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          const region = visibleRegion(placementAt(focus, f, cut.duration, direction));
          if (!region) continue;
          for (const band of recording.hidden) {
            const hit = region.vFrom < band.yTo && region.vTo > band.yFrom;
            expect(hit, `${key} frame ${f} dir ${direction} shows ${recording.id} band ${band.yFrom}-${band.yTo} (visible ${region.vFrom.toFixed(3)}-${region.vTo.toFixed(3)})`).toBe(false);
          }
        }
      }
    }
  });

  it('never lets the phone, bezel included, touch the subtitle in any frame of any cut', () => {
    // 앱 화면 위에는 글자를 얹지 않는다. 자막이 있는 모든 비트의 모든 앱 컷, 모든 프레임에서 자막 상자가
    // 휴대폰 테두리와 겹치지 않아야 한다. 16px 여유를 둔다.
    let checked = 0;
    for (const { key, beat, cut, focus } of appCuts) {
      if (!beat.subtitle) continue;
      const box = subtitleBox(subtitlePosition(beat.index));
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          const overlaps = outlineOverlaps(placementAt(focus, f, cut.duration, direction), box, 16);
          expect(overlaps, `${key} frame ${f} dir ${direction}: phone reaches the ${subtitlePosition(beat.index)} subtitle`).toBe(false);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('detects a phone that overlaps a subtitle box', () => {
    const box = subtitleBox();
    const base = { screen: { x: 100, y: box.y + 20, width: 800, height: 1700 }, pivot: { x: 540, y: 500 }, rotationDeg: 0 };
    expect(outlineOverlaps(base, box)).toBe(true);
    expect(outlineOverlaps({ ...base, screen: { ...base.screen, y: box.y + box.height + 60 } }, box)).toBe(false);
    // 상자 아래 24px 안에 베젤이 들어오면 겹침으로 본다.
    expect(outlineOverlaps({ ...base, screen: { ...base.screen, y: box.y + box.height + 24 + 10 } }, box, 16)).toBe(true);
  });

  it('keeps the rotation within three degrees', () => {
    for (const { cut, focus } of appCuts) {
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          expect(Math.abs(placementAt(focus, f, cut.duration, direction).rotationDeg)).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it('keeps the recording aspect ratio so the screen is never stretched', () => {
    for (const { cut, focus } of appCuts) {
      for (const f of frames(cut.duration)) {
        const { screen } = placementAt(focus, f, cut.duration, 1);
        expect(screen.height / screen.width).toBeCloseTo(SCREEN_ASPECT, 6);
      }
    }
    expect(SCREEN_ASPECT).toBeCloseTo(2556 / 1178, 6);
  });

  it('shows at least nine tenths of the screen width in every frame', () => {
    for (const { key, cut, focus } of appCuts) {
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          const region = visibleRegion(placementAt(focus, f, cut.duration, direction));
          expect(region, key).not.toBeNull();
          expect(region!.uTo - region!.uFrom, `${key} frame ${f}`).toBeGreaterThanOrEqual(0.9);
        }
      }
    }
  });

  it('measures the visible region of an unrotated, uncropped screen exactly', () => {
    const p = { screen: { x: 0, y: 0, width: WIDTH, height: HEIGHT * 2 }, pivot: { x: 0, y: 0 }, rotationDeg: 0 };
    expect(visibleRegion(p)).toEqual({ uFrom: 0, uTo: 1, vFrom: 0, vTo: 0.5 });
    expect(visibleRegion({ ...p, screen: { ...p.screen, y: HEIGHT } })).toEqual({ uFrom: 0, uTo: 1, vFrom: 0, vTo: 0 });
    expect(visibleRegion({ ...p, screen: { ...p.screen, y: HEIGHT + 1 } })).toBeNull();
  });
});
