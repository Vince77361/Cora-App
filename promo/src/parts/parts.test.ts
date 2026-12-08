import { describe, expect, it } from 'vitest';
import { CUT_SEGMENTS, RECORDINGS, cutFocus } from '../recordings';
import { BEATS, HEIGHT, WIDTH, cutOrdinal } from '../timeline';
import { countUpValue, formatViews } from './countUpValue';
import { resolveClip } from './clips';
import { COLORS, LOGO, SAFE, subtitleBox, subtitlePosition, type SubtitlePosition } from './layout';
import { SCREEN_ASPECT, WHIP_IN_FRAMES, WHIP_OUT_FRAMES, WHIP_PX, outlineOverlaps, placementAt, visibleRegion, whipExitTravel } from './phoneGeometry';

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
// 회전 방향 x 옆으로 빠지는 방향(없음 포함). 모든 프레임 검사는 이 조합을 전부 돈다.
const motionVariants: Array<[1 | -1, 1 | -1 | undefined]> = [1, -1].flatMap((d) =>
  ([undefined, 1, -1] as const).map((w): [1 | -1, 1 | -1 | undefined] => [d as 1 | -1, w]),
);

describe('phone placement', () => {
  it('never lets a hidden band into view in any frame of any app cut', () => {
    expect(appCuts.length).toBeGreaterThan(0);
    for (const { key, cut, recording, focus } of appCuts) {
      for (const [direction, whip] of motionVariants) {
        for (const f of frames(cut.duration)) {
          const region = visibleRegion(placementAt(focus, f, cut.duration, direction, whip));
          if (!region) continue;
          for (const band of recording.hidden) {
            const hit = region.vFrom < band.yTo && region.vTo > band.yFrom;
            expect(hit, `${key} frame ${f} dir ${direction} whip ${whip} shows ${recording.id} band ${band.yFrom}-${band.yTo} (visible ${region.vFrom.toFixed(3)}-${region.vTo.toFixed(3)})`).toBe(false);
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
      for (const [direction, whip] of motionVariants) {
        for (const f of frames(cut.duration)) {
          const overlaps = outlineOverlaps(placementAt(focus, f, cut.duration, direction, whip), box, 16);
          expect(overlaps, `${key} frame ${f} dir ${direction} whip ${whip}: phone reaches the ${subtitlePosition(beat.index)} subtitle`).toBe(false);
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

  it('shows at least nine tenths of the screen width in every frame that is not whipping', () => {
    for (const { key, cut, focus } of appCuts) {
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          // 휙 빠지거나 들어오는 프레임은 일부러 화면 밖에 있으므로 정지 구간만 본다.
          if (f < WHIP_IN_FRAMES || f >= cut.duration - WHIP_OUT_FRAMES) continue;
          const region = visibleRegion(placementAt(focus, f, cut.duration, direction, 1));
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

// 컷 경계마다 휴대폰이 옆으로 휙 빠지고 다음 컷의 휴대폰이 반대쪽에서 들어온다.
// 가로 이동량은 pivot.x가 캔버스 가운데에서 얼마나 벗어났는지로 읽는다(회전·확대·흔들림과 섞이지 않는 값).
describe('phone whip', () => {
  const dx = (focus: Parameters<typeof placementAt>[0], f: number, duration: number, whip: 1 | -1) =>
    placementAt(focus, f, duration, 1, whip).pivot.x - WIDTH / 2;
  const focus = appCuts[0].focus;

  it('starts one thousand pixels out on the side it will later leave towards', () => {
    // 앞 컷은 반대 방향으로 빠졌으므로(경계마다 번갈아 간다) 이 컷은 자기가 빠질 쪽에서 들어와 앞 컷과 같은 방향으로 움직인다.
    expect(dx(focus, 0, 30, 1)).toBeCloseTo(WHIP_PX, 6);
    expect(dx(focus, 0, 30, -1)).toBeCloseTo(-WHIP_PX, 6);
  });

  it('settles after six frames and stays centered until the exit starts', () => {
    expect(WHIP_IN_FRAMES).toBe(6);
    expect(WHIP_OUT_FRAMES).toBe(5);
    for (const [duration, whip] of [[30, 1], [30, -1], [45, 1], [60, -1]] as const) {
      expect(dx(focus, WHIP_IN_FRAMES, duration, whip)).toBe(0);
      for (let f = WHIP_IN_FRAMES; f < duration - WHIP_OUT_FRAMES; f++) expect(dx(focus, f, duration, whip), `duration ${duration} frame ${f}`).toBe(0);
    }
    // 30프레임 컷: 들어오기 6 · 멈춤 19 · 빠지기 5.
    expect(Array.from({ length: 30 }, (_, f) => dx(focus, f, 30, 1) === 0).filter(Boolean)).toHaveLength(19);
  });

  it('ends one thousand pixels towards the exit side', () => {
    expect(dx(focus, 29, 30, 1)).toBeCloseTo(WHIP_PX, 6);
    expect(dx(focus, 29, 30, -1)).toBeCloseTo(-WHIP_PX, 6);
    expect(dx(focus, 59, 60, 1)).toBeCloseTo(WHIP_PX, 6);
  });

  it('eases in fast and settles, and accelerates out', () => {
    // 들어올 때는 처음 한 프레임에 절반 넘게 움직이고(ease-out), 나갈 때는 마지막 프레임에 가장 많이 움직인다(ease-in).
    const enter = Array.from({ length: WHIP_IN_FRAMES + 1 }, (_, f) => Math.abs(dx(focus, f, 30, 1)));
    const steps = enter.slice(1).map((v, i) => enter[i] - v);
    expect(steps[0]).toBeGreaterThan(WHIP_PX / 2);
    steps.slice(1).forEach((s, i) => expect(s).toBeLessThanOrEqual(steps[i] + 1e-9));
    const exit = Array.from({ length: WHIP_OUT_FRAMES + 1 }, (_, i) => Math.abs(dx(focus, 30 - WHIP_OUT_FRAMES - 1 + i, 30, 1)));
    const exitSteps = exit.slice(1).map((v, i) => v - exit[i]);
    exitSteps.slice(1).forEach((s, i) => expect(s).toBeGreaterThanOrEqual(exitSteps[i] - 1e-9));
  });

  it('moves the phone sideways only, so vertical placement and size are unchanged', () => {
    for (const { cut, focus: f0 } of appCuts) {
      for (const f of frames(cut.duration)) {
        const plain = placementAt(f0, f, cut.duration, 1);
        const whipped = placementAt(f0, f, cut.duration, 1, 1);
        expect(whipped.screen.y).toBe(plain.screen.y);
        expect(whipped.screen.width).toBe(plain.screen.width);
        expect(whipped.screen.height).toBe(plain.screen.height);
        expect(whipped.pivot.y).toBe(plain.pivot.y);
        expect(whipped.rotationDeg).toBe(plain.rotationDeg);
      }
    }
  });

  it('leaves at most a tenth of the screen in view at the first and last frame of every app cut', () => {
    for (const { key, cut, focus: f0 } of appCuts) {
      for (const f of [0, cut.duration - 1]) {
        for (const whip of [1, -1] as const) {
          // 1000px는 가장 넓은 휴대폰(가로 약 1000px)의 가장자리를 조금 남긴다. 그 정도는 "빠져나가는 중"으로 읽힌다.
          const region = visibleRegion(placementAt(f0, f, cut.duration, 1, whip));
          const shown = region ? region.uTo - region.uFrom : 0;
          expect(shown, `${key} frame ${f} whip ${whip}`).toBeLessThanOrEqual(0.1);
        }
      }
    }
  });

  it('keeps the whole placement identical to the old motion when no whip is given or the phone is holding', () => {
    for (const { cut, focus: f0 } of appCuts) {
      for (const direction of [1, -1] as const) {
        for (const f of frames(cut.duration)) {
          const plain = placementAt(f0, f, cut.duration, direction);
          expect(plain.pivot.x, `${f}`).toBe(WIDTH / 2);
          // 정지 구간에서는 휙 방향이 어느 쪽이든 화면 사각형·pivot·회전이 휙 없는 경로와 완전히 같다.
          if (f >= WHIP_IN_FRAMES && f < cut.duration - WHIP_OUT_FRAMES) {
            for (const whip of [1, -1] as const) expect(placementAt(f0, f, cut.duration, direction, whip), `${f} whip ${whip}`).toEqual(plain);
          }
        }
      }
    }
  });

  // 경계 방향 규칙: 컷 번호(타임라인 전체에서 몇 번째 컷인지)가 짝수면 왼쪽, 홀수면 오른쪽으로 빠진다.
  const ordered = BEATS.flatMap((beat) => beat.cuts.map((cut, i) => ({ beat, cut, i, ordinal: cutOrdinal(beat.index, i) })));

  it('numbers cuts in timeline order without gaps', () => {
    expect(ordered.map((c) => c.ordinal)).toEqual(ordered.map((_, n) => n));
  });

  it('travels the same way across every boundary and alternates from boundary to boundary', () => {
    const travels: number[] = [];
    ordered.slice(0, -1).forEach((a, n) => {
      const b = ordered[n + 1];
      const exitSide = Math.sign(dx(focus, a.cut.duration - 1, a.cut.duration, whipExitTravel(a.ordinal)));
      const entrySide = Math.sign(dx(focus, 0, b.cut.duration, whipExitTravel(b.ordinal)));
      // 앞 컷이 나가는 방향(나간 쪽) = 뒤 컷이 움직여 들어오는 방향. 들어오는 휴대폰은 반대편 -exitSide에서 온다.
      expect(entrySide, `boundary ${a.ordinal}|${b.ordinal}`).toBe(-exitSide);
      travels.push(exitSide);
    });
    travels.slice(1).forEach((t, n) => expect(t, `boundary ${n + 1}`).toBe(-travels[n]));
  });

  it('alternates across every boundary between two consecutive phone cuts', () => {
    let checked = 0;
    ordered.slice(0, -1).forEach((a, n) => {
      const b = ordered[n + 1];
      if (a.cut.source.kind !== 'app' || b.cut.source.kind !== 'app') return;
      const exit = whipExitTravel(a.ordinal);
      expect(exit).toBe(-whipExitTravel(b.ordinal));
      checked++;
    });
    expect(checked).toBeGreaterThan(8);
  });
});
