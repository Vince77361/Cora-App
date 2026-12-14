import { SNS_PLATFORMS } from './sns-platform';
import { primaryViewsOf, VIEW_DEFINITIONS } from './view-definitions';

describe('VIEW_DEFINITIONS', () => {
  it('has a definition for every platform', () => {
    expect(Object.keys(VIEW_DEFINITIONS).sort()).toEqual(
      [...SNS_PLATFORMS].sort(),
    );
  });

  it('defines Instagram as organic plays read by the views metric', () => {
    expect(VIEW_DEFINITIONS.INSTAGRAM).toEqual({
      metricName: 'views',
      autoReadable: true,
      includesPaid: false,
      summary: '인스타그램에서 미디어가 재생된 총 횟수(유기적). 개발 중 지표.',
    });
  });

  it('defines Threads views as impressions-like with unknown paid mix', () => {
    expect(VIEW_DEFINITIONS.THREADS).toEqual({
      metricName: 'views',
      autoReadable: true,
      includesPaid: null,
      summary:
        '게시물이 재생되거나 표시된 횟수. 글은 노출에 가깝다. 개발 중 지표.',
    });
  });

  it('defines TikTok by view_count with unknown paid mix', () => {
    expect(VIEW_DEFINITIONS.TIKTOK).toEqual({
      metricName: 'view_count',
      autoReadable: true,
      includesPaid: null,
      summary: '영상의 조회수. 몇 초 이상인지·중복 제거 여부는 문서에 없다.',
    });
  });

  it('defines Naver blog as capture-only with no metric name', () => {
    expect(VIEW_DEFINITIONS.NAVER_BLOG).toEqual({
      metricName: null,
      autoReadable: false,
      includesPaid: null,
      summary:
        '글별 누적 조회수(페이지 열람 횟수). 공식 API가 없어 캡처 증빙으로만 받는다.',
    });
  });

  it('defines YouTube Shorts by viewCount, read daily by the public stats API', () => {
    expect(VIEW_DEFINITIONS.YOUTUBE).toEqual({
      metricName: 'viewCount',
      autoReadable: true,
      includesPaid: null,
      summary:
        '유튜브 영상의 공개 조회수(statistics.viewCount). 쇼츠는 연결 없이 영상 id로 매일 읽는다.',
    });
  });

  it('keeps TISTORY out of scope and not auto-readable', () => {
    expect(VIEW_DEFINITIONS.TISTORY).toEqual({
      metricName: null,
      autoReadable: false,
      includesPaid: null,
      summary: '이 계획 밖(지금 그대로).',
    });
  });
});

describe('primaryViewsOf', () => {
  it.each(['INSTAGRAM', 'THREADS', 'TIKTOK', 'YOUTUBE'] as const)(
    'returns the integer views for auto-readable platform %s',
    (platform) => {
      expect(primaryViewsOf(platform, { views: 1234 })).toBe(1234);
    },
  );

  it('keeps zero as zero', () => {
    expect(primaryViewsOf('INSTAGRAM', { views: 0 })).toBe(0);
  });

  it('accepts the int4 maximum and rejects anything above it', () => {
    expect(primaryViewsOf('TIKTOK', { views: 2_147_483_647 })).toBe(
      2_147_483_647,
    );
    expect(primaryViewsOf('TIKTOK', { views: 2_147_483_648 })).toBeNull();
    expect(primaryViewsOf('TIKTOK', { views: 3e9 })).toBeNull();
  });

  it('rejects integers that are not safe', () => {
    expect(primaryViewsOf('TIKTOK', { views: 2 ** 53 + 2 })).toBeNull();
  });

  it.each([
    ['negative', -1],
    ['fractional', 10.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['null', null],
  ])('returns null for %s views', (_name, views) => {
    expect(primaryViewsOf('INSTAGRAM', { views })).toBeNull();
  });

  it.each(['NAVER_BLOG', 'TISTORY'] as const)(
    'always returns null for non-auto-readable platform %s',
    (platform) => {
      expect(primaryViewsOf(platform, { views: 5000 })).toBeNull();
    },
  );
});
