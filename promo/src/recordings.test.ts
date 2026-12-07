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

  it('keeps every banned band outside the widest visible window of its focus', () => {
    // 휴대폰 틀은 녹화를 원래 비율로 보여 주고, 컷 안의 움직임은 focus.scale에서 더 확대만 한다.
    // 그래서 focus 기준 창이 가장 넓게 보이는 영역이다. 금지 띠가 이 창과 겹치면 안 된다.
    for (const r of Object.values(RECORDINGS)) {
      const half = 0.5 / r.focus.scale;
      const top = r.focus.y - half;
      const bottom = r.focus.y + half;
      for (const band of r.hidden) {
        expect(band.yFrom).toBeLessThan(band.yTo);
        const intersects = band.yFrom < bottom && band.yTo > top;
        expect(intersects, `${r.id} shows hidden band ${band.yFrom}-${band.yTo}`).toBe(false);
      }
    }
  });

  it('never shows area outside the recorded screen', () => {
    for (const r of Object.values(RECORDINGS)) {
      const half = 0.5 / r.focus.scale;
      expect(r.focus.scale, r.id).toBeGreaterThanOrEqual(1);
      expect(r.focus.x - half, r.id).toBeGreaterThanOrEqual(0);
      expect(r.focus.x + half, r.id).toBeLessThanOrEqual(1);
      expect(r.focus.y - half, r.id).toBeGreaterThanOrEqual(0);
      expect(r.focus.y + half, r.id).toBeLessThanOrEqual(1);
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
