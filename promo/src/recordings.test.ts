import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUT_SEGMENTS, RECORDINGS } from './recordings';
import { BEATS, FPS } from './timeline';

const BANNED_ROUTES = ['/store-a-i', '/ai-order', '/escrow'];

describe('recordings', () => {
  it('never records a banned screen', () => {
    for (const r of Object.values(RECORDINGS)) expect(BANNED_ROUTES).not.toContain(r.route);
  });

  it('records each screen from the demo routes in the spec', () => {
    expect(RECORDINGS.naverSearch.route).toBe('/naver-search');
    expect(RECORDINGS.storePage.route).toBe('/store-page');
    expect(RECORDINGS.budget.route).toBe('/budget');
    expect(RECORDINGS.applicants.route).toBe('/applicants');
    expect(RECORDINGS.pay.route).toBe('/pay');
    expect(RECORDINGS.storeCollab.route).toBe('/store-collab');
    expect(RECORDINGS.reels.route).toBe('/reels');
    expect(RECORDINGS.result.route).toBe('/result');
    expect(RECORDINGS.metrics.route).toBe('/metrics');
  });

  it('gives every app cut in the timeline a segment', () => {
    BEATS.forEach((b) =>
      b.cuts.forEach((c, i) => {
        if (c.source.kind === 'app') {
          expect(CUT_SEGMENTS[`${b.index}-${i}`]?.recording).toBe(c.source.recording);
        }
      }),
    );
  });

  it('keeps every hidden band well-formed', () => {
    for (const r of Object.values(RECORDINGS)) {
      for (const band of r.hidden) {
        expect(band.yFrom, r.id).toBeGreaterThanOrEqual(0);
        expect(band.yTo, r.id).toBeLessThanOrEqual(1);
        expect(band.yFrom, r.id).toBeLessThan(band.yTo);
      }
    }
  });

  it('places every focus on a point of the recorded screen at a sensible scale', () => {
    // 금지 띠가 컷 안 모든 프레임에서 안 보이는지는 parts/parts.test.ts가 휴대폰 배치 계산으로 확인한다.
    const focuses = [
      ...Object.values(RECORDINGS).map((r) => ({ id: r.id, focus: r.focus })),
      ...Object.entries(CUT_SEGMENTS).flatMap(([key, s]) => (s.focus ? [{ id: key, focus: s.focus }] : [])),
    ];
    for (const r of focuses) {
      expect(r.focus.x, r.id).toBeGreaterThanOrEqual(0);
      expect(r.focus.x, r.id).toBeLessThanOrEqual(1);
      expect(r.focus.y, r.id).toBeGreaterThanOrEqual(0);
      expect(r.focus.y, r.id).toBeLessThanOrEqual(1);
      expect(r.focus.scale, r.id).toBeGreaterThanOrEqual(0.5);
      expect(r.focus.scale, r.id).toBeLessThanOrEqual(1.1);
    }
  });

  it('points every recording at its mp4 file', () => {
    for (const [id, r] of Object.entries(RECORDINGS)) {
      expect(r.id).toBe(id);
      expect(r.file).toBe(`recordings/${id}.mp4`);
    }
  });

  it('keeps every segment inside its recording and away from unusable spans', () => {
    BEATS.forEach((b) =>
      b.cuts.forEach((c, i) => {
        if (c.source.kind !== 'app') return;
        const key = `${b.index}-${i}`;
        const seg = CUT_SEGMENTS[key];
        const rec = RECORDINGS[seg.recording];
        const end = seg.startSec + c.duration / FPS;
        expect(seg.startSec, key).toBeGreaterThanOrEqual(0);
        expect(end, key).toBeLessThanOrEqual(rec.durationSec);
        for (const span of rec.unusable) {
          const overlaps = seg.startSec < span.toSec && end > span.fromSec;
          expect(overlaps, `${key} overlaps ${rec.id} ${span.fromSec}-${span.toSec}`).toBe(false);
        }
      }),
    );
  });

  it('uses every recording in at least one cut', () => {
    const used = new Set(Object.values(CUT_SEGMENTS).map((s) => s.recording));
    expect([...used].sort()).toEqual(Object.keys(RECORDINGS).sort());
  });

  it('lists the same recording files in the check script as in the list', () => {
    const script = readFileSync(new URL('../scripts/check-recordings.mjs', import.meta.url), 'utf8');
    for (const r of Object.values(RECORDINGS)) expect(script, r.id).toContain(`'${r.id}'`);
    expect(script.match(/^ {2}'\w+',$/gm)).toHaveLength(Object.keys(RECORDINGS).length);
  });
});
