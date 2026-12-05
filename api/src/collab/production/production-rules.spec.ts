// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { AppError } from '../../core/common/errors/app-error';
import {
  baseDraftVersions,
  brandDecides,
  commentAnchorLabel,
  creatorDecides,
  FILE_CODE_LETTERS,
  guideEditAllowed,
  maxDraftVersions,
  newFileCode,
  PieceManifest,
  pieceKindFor,
  validateAnchor,
  validateManifest,
} from './production-rules';

const MB = 1024 * 1024;

function video(over: Partial<PieceManifest> = {}): PieceManifest {
  return {
    pieceIndex: 1,
    durationSec: 60,
    files: [{ contentType: 'video/mp4', sizeBytes: 100 * MB }],
    ...over,
  };
}

function images(count: number, pieceIndex = 1): PieceManifest {
  return {
    pieceIndex,
    files: Array.from({ length: count }, () => ({
      contentType: 'image/jpeg',
      sizeBytes: 1 * MB,
    })),
  };
}

function expectValidation(run: () => void, message?: string) {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('VALIDATION_FAILED');
    if (message) expect((e as AppError).message).toBe(message);
    return;
  }
  throw new Error('검사가 통과해 버렸어요');
}

describe('brandDecides', () => {
  it('puts must-include lines before the two fixed brand lines', () => {
    expect(
      brandDecides(['제품 소재와 관리 방법', '제품명·브랜드명 정확히']),
    ).toEqual([
      '제품 소재와 관리 방법',
      '제품명·브랜드명 정확히',
      '광고 관계 표시',
      '확인 안 된 효능 표현 빼기',
    ]);
  });
});

describe('creatorDecides', () => {
  it('builds the canvas creator column from principles', () => {
    expect(
      creatorDecides({ faceOk: false, scriptOk: true, honestReview: true }),
    ).toEqual([
      '도입부와 이야기 흐름',
      '촬영 장소·구도·음악',
      '평소 말투와 솔직한 후기',
      '얼굴 없이 손 중심 촬영',
    ]);
  });

  it('adds the script line when a script is not ok and uses the plain tone line without honest review', () => {
    expect(
      creatorDecides({ faceOk: true, scriptOk: false, honestReview: false }),
    ).toEqual([
      '도입부와 이야기 흐름',
      '촬영 장소·구도·음악',
      '평소 말투로 소개',
      '대본 없이 내 말로 소개',
    ]);
  });

  it('keeps only the fixed creator lines without principles', () => {
    expect(creatorDecides(null)).toEqual([
      '도입부와 이야기 흐름',
      '촬영 장소·구도·음악',
    ]);
  });
});

describe('draft version counts', () => {
  it('allows v1 for NONE and GUIDE_1, v2 for DRAFT_1 and v3 for DRAFT_2', () => {
    expect(baseDraftVersions('NONE')).toBe(1);
    expect(baseDraftVersions('GUIDE_1')).toBe(1);
    expect(baseDraftVersions('DRAFT_1')).toBe(2);
    expect(baseDraftVersions('DRAFT_2')).toBe(3);
  });

  it('adds one version per extra revision allowed', () => {
    expect(maxDraftVersions('DRAFT_1', 1)).toBe(3);
    expect(maxDraftVersions('NONE', 0)).toBe(1);
    expect(maxDraftVersions('DRAFT_2', 2)).toBe(5);
  });
});

describe('guideEditAllowed', () => {
  it('allows guide edits before the first review request and again only after a revision request', () => {
    // 첫 검토 요청 전.
    expect(
      guideEditAllowed(
        { shareCount: 0, revisionRequestedAt: null },
        'CONTRACTED',
      ),
    ).toBe(true);
    // 검토 요청 뒤에는 수정 요청이 없으면 고칠 수 없다.
    expect(
      guideEditAllowed({ shareCount: 1, revisionRequestedAt: null }, 'GUIDED'),
    ).toBe(false);
    // 방향 수정 요청이 오면 한 번 더.
    const asked = new Date('2026-12-01T00:00:00.000Z');
    expect(
      guideEditAllowed({ shareCount: 1, revisionRequestedAt: asked }, 'GUIDED'),
    ).toBe(true);
    // 두 번째 검토 요청을 보낸 뒤에는 다시 닫힌다.
    expect(
      guideEditAllowed({ shareCount: 2, revisionRequestedAt: asked }, 'GUIDED'),
    ).toBe(false);
    // 초안 검토 단계와 그 뒤에는 고칠 수 없다.
    expect(
      guideEditAllowed(
        { shareCount: 1, revisionRequestedAt: asked },
        'REVIEWING',
      ),
    ).toBe(false);
    expect(
      guideEditAllowed(
        { shareCount: 0, revisionRequestedAt: null },
        'APPROVED',
      ),
    ).toBe(false);
  });
});

describe('newFileCode', () => {
  it('builds a file code of one letter without I or O and two digits', () => {
    expect(FILE_CODE_LETTERS).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ');
    expect(FILE_CODE_LETTERS).not.toMatch(/[IO]/);
    for (const r of [0, 0.123, 0.5, 0.777, 0.99999]) {
      expect(newFileCode(() => r, new Set())).toMatch(/^[A-HJ-NP-Z][0-9]{2}$/);
    }
    expect(newFileCode(() => 0, new Set())).toBe('A00');
    expect(newFileCode(() => 0.99999, new Set())).toBe('Z99');
  });

  it('never builds an undefined letter even when random returns exactly 1', () => {
    // 계약은 0 이상 1 미만이지만 안전망으로 마지막 칸에 눌러 담는다.
    expect(newFileCode(() => 1, new Set())).toBe('Z99');
    const taken = new Set(['Z99']);
    // 직접 뽑기가 모두 Z99에 걸리면 남은 칸에서 고르는데, 거기서도 1이면 마지막 남은 칸이어야 한다.
    const code = newFileCode(() => 1, taken);
    expect(code).toMatch(/^[A-HJ-NP-Z][0-9]{2}$/);
    expect(taken.has(code)).toBe(false);
  });

  it('draws again when the file code is already taken in the collaboration', () => {
    const draws = [0, 0, 0.5];
    const code = newFileCode(() => draws.shift() ?? 0, new Set(['A00']));
    expect(code).toBe('N00');
  });

  it('still finds the last free code when almost every code is taken', () => {
    const taken = new Set<string>();
    for (const letter of FILE_CODE_LETTERS) {
      for (let n = 0; n < 100; n += 1) {
        taken.add(`${letter}${String(n).padStart(2, '0')}`);
      }
    }
    taken.delete('K07');
    // 무작위로는 못 찾아도 남은 칸에서 고르므로 끝난다.
    expect(newFileCode(() => 0, taken)).toBe('K07');
  });

  it('fails with CONFLICT when all 2400 codes are taken', () => {
    const taken = new Set<string>();
    for (const letter of FILE_CODE_LETTERS) {
      for (let n = 0; n < 100; n += 1) {
        taken.add(`${letter}${String(n).padStart(2, '0')}`);
      }
    }
    expect(taken.size).toBe(2400);
    try {
      newFileCode(() => 0.3, taken);
      throw new Error('통과해 버렸어요');
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).code).toBe('CONFLICT');
    }
  });
});

describe('pieceKindFor', () => {
  it('maps formats to piece kinds', () => {
    expect(pieceKindFor('SHORTS')).toBe('VIDEO');
    expect(pieceKindFor('REELS')).toBe('VIDEO');
    expect(pieceKindFor('CARD_NEWS')).toBe('IMAGES');
    expect(pieceKindFor('BLOG')).toBe('BLOG');
  });

  it('maps a TikTok video to a video piece and a Threads post to a text-and-photo piece', () => {
    expect(pieceKindFor('TIKTOK_VIDEO')).toBe('VIDEO');
    expect(pieceKindFor('THREADS_POST')).toBe('BLOG');
  });
});

describe('validateManifest', () => {
  it('accepts a valid video, card news and blog manifest', () => {
    expect(() => validateManifest('SHORTS', 1, [video()])).not.toThrow();
    expect(() =>
      validateManifest('REELS', 2, [video(), video({ pieceIndex: 2 })]),
    ).not.toThrow();
    expect(() => validateManifest('CARD_NEWS', 1, [images(10)])).not.toThrow();
    expect(() =>
      validateManifest('BLOG', 1, [
        { pieceIndex: 1, bodyText: '가'.repeat(5000), files: [] },
      ]),
    ).not.toThrow();
  });

  it('rejects a video over 180 seconds or 300MB or of another type', () => {
    expectValidation(
      () => validateManifest('SHORTS', 1, [video({ durationSec: 181 })]),
      '3분이 넘는 영상은 올릴 수 없어요.',
    );
    expectValidation(() =>
      validateManifest('SHORTS', 1, [video({ durationSec: 0 })]),
    );
    expectValidation(() =>
      validateManifest('SHORTS', 1, [video({ durationSec: undefined })]),
    );
    expectValidation(
      () =>
        validateManifest('SHORTS', 1, [
          video({
            files: [{ contentType: 'video/mp4', sizeBytes: 314572801 }],
          }),
        ]),
      '300MB가 넘는 영상은 올릴 수 없어요.',
    );
    expectValidation(
      () =>
        validateManifest('SHORTS', 1, [
          video({ files: [{ contentType: 'video/webm', sizeBytes: 1 * MB }] }),
        ]),
      'MP4나 MOV 영상만 올릴 수 있어요.',
    );
    expect(() =>
      validateManifest('SHORTS', 1, [
        video({
          durationSec: 180,
          files: [{ contentType: 'video/quicktime', sizeBytes: 314572800 }],
        }),
      ]),
    ).not.toThrow();
  });

  it('rejects a video piece that has no file or more than one file', () => {
    expectValidation(() =>
      validateManifest('SHORTS', 1, [video({ files: [] })]),
    );
    expectValidation(() =>
      validateManifest('SHORTS', 1, [
        video({
          files: [
            { contentType: 'video/mp4', sizeBytes: MB },
            { contentType: 'video/mp4', sizeBytes: MB },
          ],
        }),
      ]),
    );
  });

  it('rejects eleven images or a blog body over 5000 characters', () => {
    expectValidation(
      () => validateManifest('CARD_NEWS', 1, [images(11)]),
      '사진은 10장까지 올릴 수 있어요.',
    );
    expectValidation(() => validateManifest('CARD_NEWS', 1, [images(0)]));
    expectValidation(
      () =>
        validateManifest('BLOG', 1, [
          {
            pieceIndex: 1,
            bodyText: '가'.repeat(5001),
            files: [],
          },
        ]),
      '본문은 5,000자까지 쓸 수 있어요.',
    );
    expectValidation(() =>
      validateManifest('BLOG', 1, [
        { pieceIndex: 1, bodyText: '   ', files: [] },
      ]),
    );
    expectValidation(() =>
      validateManifest('BLOG', 1, [
        { pieceIndex: 1, bodyText: '본문', files: images(11).files },
      ]),
    );
  });

  it('rejects an image over 5MB or of another type', () => {
    expectValidation(() =>
      validateManifest('CARD_NEWS', 1, [
        {
          pieceIndex: 1,
          files: [{ contentType: 'image/jpeg', sizeBytes: 5 * MB + 1 }],
        },
      ]),
    );
    expectValidation(() =>
      validateManifest('CARD_NEWS', 1, [
        { pieceIndex: 1, files: [{ contentType: 'image/gif', sizeBytes: MB }] },
      ]),
    );
  });

  it('rejects a file size that is zero, negative, fractional or not a number', () => {
    for (const sizeBytes of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expectValidation(
        () =>
          validateManifest('SHORTS', 1, [
            video({ files: [{ contentType: 'video/mp4', sizeBytes }] }),
          ]),
        '파일 크기를 알 수 없어요.',
      );
      expectValidation(
        () =>
          validateManifest('CARD_NEWS', 1, [
            {
              pieceIndex: 1,
              files: [{ contentType: 'image/jpeg', sizeBytes }],
            },
          ]),
        '파일 크기를 알 수 없어요.',
      );
    }
  });

  it('accepts an image of exactly 5MB and ten photos on a blog piece', () => {
    expect(() =>
      validateManifest('CARD_NEWS', 1, [
        {
          pieceIndex: 1,
          files: [{ contentType: 'image/png', sizeBytes: 5 * MB }],
        },
      ]),
    ).not.toThrow();
    expect(() =>
      validateManifest('BLOG', 1, [
        { pieceIndex: 1, bodyText: '본문', files: images(10).files },
      ]),
    ).not.toThrow();
  });

  it('rejects a piece count different from the contract', () => {
    expectValidation(() => validateManifest('SHORTS', 2, [video()]));
    expectValidation(() =>
      validateManifest('SHORTS', 1, [video(), video({ pieceIndex: 2 })]),
    );
  });

  it('rejects piece numbers that do not run from 1 without gaps', () => {
    expectValidation(() =>
      validateManifest('SHORTS', 2, [video(), video({ pieceIndex: 3 })]),
    );
    expectValidation(() =>
      validateManifest('SHORTS', 1, [video({ pieceIndex: 0 })]),
    );
  });
});

describe('validateAnchor', () => {
  const clip = { kind: 'VIDEO' as const, durationSec: 12, imageCount: 0 };
  const cards = { kind: 'IMAGES' as const, durationSec: null, imageCount: 4 };
  const blog = { kind: 'BLOG' as const, durationSec: null, imageCount: 2 };

  it('accepts a comment at the last second and rejects one past the end', () => {
    expect(() =>
      validateAnchor(clip, { positionKind: 'SECOND', position: 0 }),
    ).not.toThrow();
    expect(() =>
      validateAnchor(clip, { positionKind: 'SECOND', position: 12 }),
    ).not.toThrow();
    expectValidation(() =>
      validateAnchor(clip, { positionKind: 'SECOND', position: 13 }),
    );
    expectValidation(() =>
      validateAnchor(clip, { positionKind: 'SECOND', position: -1 }),
    );
    expectValidation(() =>
      validateAnchor(clip, { positionKind: 'IMAGE', position: 1 }),
    );
  });

  it('accepts card news comments on an image number within the count', () => {
    expect(() =>
      validateAnchor(cards, { positionKind: 'IMAGE', position: 4 }),
    ).not.toThrow();
    expectValidation(() =>
      validateAnchor(cards, { positionKind: 'IMAGE', position: 5 }),
    );
    expectValidation(() =>
      validateAnchor(cards, { positionKind: 'IMAGE', position: 0 }),
    );
  });

  it('accepts a body comment only for a blog piece', () => {
    expect(() =>
      validateAnchor(blog, { positionKind: 'BODY', position: null }),
    ).not.toThrow();
    expect(() =>
      validateAnchor(blog, { positionKind: 'IMAGE', position: 2 }),
    ).not.toThrow();
    expectValidation(() =>
      validateAnchor(blog, { positionKind: 'IMAGE', position: 3 }),
    );
    expectValidation(() =>
      validateAnchor(blog, { positionKind: 'IMAGE', position: 0 }),
    );
    expectValidation(() =>
      validateAnchor(blog, { positionKind: 'BODY', position: 1 }),
    );
    expectValidation(() =>
      validateAnchor(clip, { positionKind: 'BODY', position: null }),
    );
    expectValidation(() =>
      validateAnchor(cards, { positionKind: 'BODY', position: null }),
    );
  });
});

describe('commentAnchorLabel', () => {
  it('writes a video second as m:ss and a card news image as its number', () => {
    expect(commentAnchorLabel('VIDEO', 'SECOND', 12)).toBe('0:12 구간');
    expect(commentAnchorLabel('VIDEO', 'SECOND', 0)).toBe('0:00 구간');
    expect(commentAnchorLabel('VIDEO', 'SECOND', 125)).toBe('2:05 구간');
    expect(commentAnchorLabel('IMAGES', 'IMAGE', 3)).toBe('3번째 장');
  });

  it('writes a blog comment as the body or as the nth photo', () => {
    expect(commentAnchorLabel('BLOG', 'BODY', null)).toBe('본문');
    expect(commentAnchorLabel('BLOG', 'IMAGE', 2)).toBe('2번째 사진');
  });
});
