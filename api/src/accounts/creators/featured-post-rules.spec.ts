import { AppError } from '../../core/common/errors/app-error';
import {
  FeaturedPostDraft,
  MAX_CAPTION,
  MAX_FEATURED_POSTS,
  firstLine,
  validateReplacement,
} from './featured-post-rules';

function draft(over: Partial<FeaturedPostDraft> = {}): FeaturedPostDraft {
  return {
    source: 'GALLERY',
    kind: 'PHOTO',
    mediaPath: 'featured-posts/u/a.jpg',
    thumbnailPath: null,
    caption: '오늘의 한 줄',
    instagramMediaId: null,
    sourceUrl: null,
    videoPath: null,
    durationSec: null,
    ...over,
  };
}

function galleryVideo(
  over: Partial<FeaturedPostDraft> = {},
): FeaturedPostDraft {
  return draft({
    kind: 'VIDEO',
    mediaPath: 'featured-posts/u/poster.jpg',
    thumbnailPath: 'featured-posts/u/poster.jpg',
    videoPath: 'featured-videos/u/a.mp4',
    durationSec: 12,
    ...over,
  });
}

const BLOG = 'min_closet';
const POST_URL = `https://blog.naver.com/${BLOG}/224000000002`;

function blogPost(over: Partial<FeaturedPostDraft> = {}): FeaturedPostDraft {
  return draft({
    source: 'NAVER_BLOG',
    mediaPath: 'featured-posts/u/blog.png',
    caption: '성수 카페 후기',
    sourceUrl: POST_URL,
    ...over,
  });
}

function failure(
  items: FeaturedPostDraft[],
  verifiedBlogId: string | null = null,
  saved: ReadonlyMap<string, string | null> = new Map(),
): AppError | undefined {
  try {
    validateReplacement(items, verifiedBlogId, saved);
  } catch (e) {
    return e as AppError;
  }
  return undefined;
}

describe('featured post rules', () => {
  it('accepts an empty list', () => {
    expect(() => validateReplacement([])).not.toThrow();
  });

  it('accepts three valid posts', () => {
    const items = Array.from({ length: MAX_FEATURED_POSTS }, () => draft());
    expect(() => validateReplacement(items)).not.toThrow();
  });

  it('rejects saving four featured posts', () => {
    // 한도가 4에서 3으로 줄었으므로 숫자를 상수에 기대지 않고 고정해 둔다.
    expect(MAX_FEATURED_POSTS).toBe(3);
    const error = failure(Array.from({ length: 4 }, () => draft()));
    expect(error?.code).toBe('VALIDATION_FAILED');
    expect(error?.message).toBe('대표 게시물은 3개까지예요.');
  });

  it('rejects a caption longer than 40 characters', () => {
    const error = failure([draft({ caption: 'ㄱ'.repeat(MAX_CAPTION + 1) })]);
    expect(error?.code).toBe('VALIDATION_FAILED');
    expect(() =>
      validateReplacement([draft({ caption: 'ㄱ'.repeat(MAX_CAPTION) })]),
    ).not.toThrow();
  });

  it('rejects a gallery video without its file, poster and duration', () => {
    expect(failure([draft({ kind: 'VIDEO' })])?.code).toBe('VALIDATION_FAILED');
  });

  it('accepts a gallery video with its file, poster and a duration of 1 to 60 seconds', () => {
    expect(failure([galleryVideo()])).toBeUndefined();
    expect(failure([galleryVideo({ durationSec: 1 })])).toBeUndefined();
    expect(failure([galleryVideo({ durationSec: 60 })])).toBeUndefined();
  });

  it('rejects a gallery video missing any one of videoPath, thumbnailPath or durationSec', () => {
    for (const over of [
      { videoPath: null },
      { thumbnailPath: null },
      { durationSec: null },
    ]) {
      expect(failure([galleryVideo(over)])?.code).toBe('VALIDATION_FAILED');
    }
  });

  it('rejects 61 seconds with the 60 second message and a non-positive or fractional duration', () => {
    expect(failure([galleryVideo({ durationSec: 61 })])?.message).toBe(
      '60초가 넘는 영상은 올릴 수 없어요.',
    );
    expect(failure([galleryVideo({ durationSec: 0 })])?.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(failure([galleryVideo({ durationSec: 1.5 })])?.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('rejects a video file on a photo post and on a blog post', () => {
    expect(
      failure([draft({ videoPath: 'featured-videos/u/a.mp4' })])?.code,
    ).toBe('VALIDATION_FAILED');
    expect(failure([draft({ durationSec: 10 })])?.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      failure([blogPost({ videoPath: 'featured-videos/u/a.mp4' })], BLOG)?.code,
    ).toBe('VALIDATION_FAILED');
  });

  it('rejects the same video file twice', () => {
    expect(failure([galleryVideo(), galleryVideo()])?.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('keeps an instagram video without a stored file valid and checks the duration when a file is given', () => {
    const instagram = (over: Partial<FeaturedPostDraft> = {}) =>
      draft({
        source: 'INSTAGRAM',
        kind: 'VIDEO',
        thumbnailPath: 'featured-posts/u/t.jpg',
        instagramMediaId: 'v1',
        caption: null,
        ...over,
      });
    expect(failure([instagram()])).toBeUndefined();
    expect(
      failure([
        instagram({ videoPath: 'featured-videos/u/a.mp4', durationSec: 30 }),
      ]),
    ).toBeUndefined();
    expect(
      failure([
        instagram({ videoPath: 'featured-videos/u/a.mp4', durationSec: 61 }),
      ])?.code,
    ).toBe('VALIDATION_FAILED');
  });

  it('rejects a gallery post without a caption', () => {
    expect(failure([draft({ caption: null })])?.code).toBe('VALIDATION_FAILED');
  });

  it('rejects the same instagram media id twice', () => {
    const insta = (id: string) =>
      draft({ source: 'INSTAGRAM', caption: null, instagramMediaId: id });
    expect(failure([insta('p1'), insta('p1')])?.code).toBe('VALIDATION_FAILED');
    expect(() => validateReplacement([insta('p1'), insta('p2')])).not.toThrow();
  });

  it('rejects an instagram post without its media id and a gallery post with one', () => {
    expect(
      failure([draft({ source: 'INSTAGRAM', instagramMediaId: null })])?.code,
    ).toBe('VALIDATION_FAILED');
    expect(failure([draft({ instagramMediaId: 'p1' })])?.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('allows an instagram video without a caption when it has a thumbnail', () => {
    expect(() =>
      validateReplacement([
        draft({
          source: 'INSTAGRAM',
          kind: 'VIDEO',
          caption: null,
          thumbnailPath: 'featured-posts/u/t.jpg',
          instagramMediaId: 'p1',
        }),
      ]),
    ).not.toThrow();
  });

  it('rejects an instagram video without a thumbnail', () => {
    expect(
      failure([
        draft({
          source: 'INSTAGRAM',
          kind: 'VIDEO',
          caption: null,
          thumbnailPath: null,
          instagramMediaId: 'p1',
        }),
      ])?.code,
    ).toBe('VALIDATION_FAILED');
  });

  it('accepts a naver blog post with a verified blog url', () => {
    expect(failure([blogPost()], BLOG)).toBeUndefined();
    // 모바일 주소도 같은 글이다.
    expect(
      failure(
        [
          blogPost({
            sourceUrl: `https://m.blog.naver.com/${BLOG}/224000000003`,
          }),
        ],
        BLOG,
      ),
    ).toBeUndefined();
  });

  it('rejects a naver blog post from another blog', () => {
    const wrong = [
      'https://blog.naver.com/other_blog/224000000002',
      `http://blog.naver.com/${BLOG}/224000000002`,
      `https://blog.naver.com/${BLOG}/abc`,
      `https://blog.naver.com/${BLOG}/224000000002?x=1`,
      `https://blog.naver.com.evil.example/${BLOG}/224000000002`,
      `https://blog.naver.com/${BLOG}x/224000000002`,
    ];
    for (const sourceUrl of wrong) {
      const error = failure([blogPost({ sourceUrl })], BLOG);
      expect([sourceUrl, error?.code]).toEqual([
        sourceUrl,
        'VALIDATION_FAILED',
      ]);
    }
    expect(failure([blogPost({ sourceUrl: null })], BLOG)?.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('rejects a new naver blog post when the blog is not verified', () => {
    const error = failure([blogPost()], null);
    expect(error?.code).toBe('VALIDATION_FAILED');
    expect(error?.message).toBe('블로그 본인 확인을 먼저 해 주세요.');
  });

  it('keeps an already saved naver blog post when reordering after verification is cleared', () => {
    const saved = new Map([['featured-posts/u/blog.png', POST_URL]]);
    // 확인이 풀렸어도(null) 이미 저장된 같은 파일·같은 글 주소의 행은 그대로 다시 보낼 수 있다.
    expect(failure([draft(), blogPost()], null, saved)).toBeUndefined();
    // 다른 아이디로 다시 확인한 뒤에도 옛 블로그 글은 남는다.
    expect(failure([blogPost()], 'new_blog', saved)).toBeUndefined();
    // 같은 파일이라도 글 주소를 바꿔 보내면 새 항목처럼 검사한다.
    expect(
      failure(
        [blogPost({ sourceUrl: 'https://blog.naver.com/other_blog/1' })],
        null,
        saved,
      )?.code,
    ).toBe('VALIDATION_FAILED');
  });

  it('rejects a naver blog video', () => {
    expect(failure([blogPost({ kind: 'VIDEO' })], BLOG)?.code).toBe(
      'VALIDATION_FAILED',
    );
    // 한 줄 필수, 인스타 게시물 ID 없음.
    expect(failure([blogPost({ caption: ' ' })], BLOG)?.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(failure([blogPost({ instagramMediaId: 'p1' })], BLOG)?.code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('rejects a source url on gallery and instagram posts', () => {
    expect(failure([draft({ sourceUrl: POST_URL })], BLOG)?.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      failure(
        [
          draft({
            source: 'INSTAGRAM',
            instagramMediaId: 'p1',
            sourceUrl: POST_URL,
          }),
        ],
        BLOG,
      )?.code,
    ).toBe('VALIDATION_FAILED');
  });
});

describe('firstLine', () => {
  it('takes the first line of an instagram caption up to 40 characters', () => {
    expect(firstLine('첫 줄이에요\n둘째 줄')).toBe('첫 줄이에요');
    expect(firstLine('가'.repeat(60))).toBe('가'.repeat(MAX_CAPTION));
    expect(firstLine('\n\n  앞의 빈 줄은 건너뛰어요  \n뒤')).toBe(
      '앞의 빈 줄은 건너뛰어요',
    );
  });

  it('returns null for no text', () => {
    expect(firstLine(null)).toBeNull();
    expect(firstLine('   \n ')).toBeNull();
  });

  it('does not cut an emoji in half', () => {
    const text = `${'가'.repeat(MAX_CAPTION - 1)}😀뒤`;
    const line = firstLine(text) ?? '';
    expect(line.length).toBeLessThanOrEqual(MAX_CAPTION);
    expect(line).toBe('가'.repeat(MAX_CAPTION - 1));
  });
});
