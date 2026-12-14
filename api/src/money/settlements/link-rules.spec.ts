import { isAcceptedLink } from './link-rules';

describe('isAcceptedLink', () => {
  it('accepts instagram reel links for reels and rejects a youtube link', () => {
    expect(
      isAcceptedLink('REELS', 'https://www.instagram.com/reel/C8abc123/'),
    ).toBe(true);
    expect(isAcceptedLink('REELS', 'https://instagram.com/reel/C8abc123')).toBe(
      true,
    );
    expect(
      isAcceptedLink('REELS', 'https://www.youtube.com/shorts/abc123'),
    ).toBe(false);
  });

  it('accepts instagram reel and post links for card news', () => {
    expect(
      isAcceptedLink('CARD_NEWS', 'https://instagram.com/p/Cabc123/'),
    ).toBe(true);
    expect(
      isAcceptedLink('CARD_NEWS', 'https://www.instagram.com/reel/Cabc123/'),
    ).toBe(true);
  });

  it('accepts youtube shorts and youtu.be links for shorts only', () => {
    expect(
      isAcceptedLink('SHORTS', 'https://www.youtube.com/shorts/abc123'),
    ).toBe(true);
    expect(isAcceptedLink('SHORTS', 'https://youtube.com/shorts/abc123')).toBe(
      true,
    );
    expect(isAcceptedLink('SHORTS', 'https://youtu.be/abc123')).toBe(true);
    expect(isAcceptedLink('SHORTS', 'https://instagram.com/reel/abc')).toBe(
      false,
    );
    // 쇼츠가 아닌 일반 영상 주소는 받지 않는다.
    expect(
      isAcceptedLink('SHORTS', 'https://www.youtube.com/watch?v=abc123'),
    ).toBe(false);
  });

  it('accepts naver and tistory blog links for blog posts', () => {
    expect(isAcceptedLink('BLOG', 'https://blog.naver.com/cora/2234')).toBe(
      true,
    );
    expect(isAcceptedLink('BLOG', 'https://cora.tistory.com/12')).toBe(true);
    expect(isAcceptedLink('BLOG', 'https://tistory.com/12')).toBe(false);
    expect(isAcceptedLink('BLOG', 'https://instagram.com/p/abc')).toBe(false);
  });

  // parseSnsPostUrl이 티스토리를 해석하게 되어도 다른 형식의 판정은 그대로여야 한다(영상·SNS 형식이 블로그 주소를 받으면 안 된다).
  it('keeps rejecting a tistory address for every non blog format', () => {
    const url = 'https://myblog.tistory.com/123';
    for (const format of [
      'REELS',
      'CARD_NEWS',
      'SHORTS',
      'TIKTOK_VIDEO',
      'THREADS_POST',
    ] as const) {
      expect(isAcceptedLink(format, url)).toBe(false);
    }
    expect(isAcceptedLink('BLOG', url)).toBe(true);
  });

  it('rejects http links', () => {
    expect(isAcceptedLink('REELS', 'http://instagram.com/reel/abc')).toBe(
      false,
    );
    expect(isAcceptedLink('SHORTS', 'http://youtu.be/abc')).toBe(false);
  });

  it('rejects links that only look like an accepted host', () => {
    expect(
      isAcceptedLink('REELS', 'https://instagram.com.evil.com/reel/abc'),
    ).toBe(false);
    expect(
      isAcceptedLink('REELS', 'https://instagram.com@evil.com/reel/abc'),
    ).toBe(false);
    expect(isAcceptedLink('REELS', 'https://evilinstagram.com/reel/abc')).toBe(
      false,
    );
  });

  // 형식 검사와 게시물 해석이 다르면 해석되지 않는 주소가 소유 확인·같은 게시물 금지를 건너뛴다.
  it.each([
    'https://www.instagram.com/reel/CODE/x',
    'https://www.instagram.com/p/AB.C/',
    'https://www.instagram.com/reel/abc//',
    'https://www.instagram.com/stories/abc/',
  ])(
    'rejects %s for reels and card news because it is not a post address',
    (url) => {
      expect(isAcceptedLink('REELS', url)).toBe(false);
      expect(isAcceptedLink('CARD_NEWS', url)).toBe(false);
    },
  );

  it('accepts a reel link with a share query string', () => {
    expect(
      isAcceptedLink(
        'REELS',
        'https://www.instagram.com/reel/C8abc_-1/?igsh=x',
      ),
    ).toBe(true);
  });

  it('rejects links with no content id, with a port, or that are not urls', () => {
    expect(isAcceptedLink('REELS', 'https://instagram.com/reel/')).toBe(false);
    expect(isAcceptedLink('REELS', 'https://instagram.com/')).toBe(false);
    expect(isAcceptedLink('SHORTS', 'https://youtu.be/')).toBe(false);
    expect(isAcceptedLink('REELS', 'https://instagram.com:8443/reel/abc')).toBe(
      false,
    );
    expect(isAcceptedLink('REELS', 'not a url')).toBe(false);
    expect(isAcceptedLink('REELS', '')).toBe(false);
  });

  it('accepts a canonical TikTok video link for TIKTOK_VIDEO', () => {
    expect(
      isAcceptedLink(
        'TIKTOK_VIDEO',
        'https://www.tiktok.com/@cora/video/7300000000000000001',
      ),
    ).toBe(true);
  });

  it('rejects a TikTok short link', () => {
    expect(isAcceptedLink('TIKTOK_VIDEO', 'https://vm.tiktok.com/ZM123/')).toBe(
      false,
    );
    expect(isAcceptedLink('TIKTOK_VIDEO', 'https://vt.tiktok.com/ZS123/')).toBe(
      false,
    );
  });

  it('rejects an Instagram link for TIKTOK_VIDEO', () => {
    expect(
      isAcceptedLink(
        'TIKTOK_VIDEO',
        'https://www.instagram.com/reel/C8abc123/',
      ),
    ).toBe(false);
  });

  it('accepts threads.net and threads.com post links for THREADS_POST', () => {
    expect(
      isAcceptedLink(
        'THREADS_POST',
        'https://www.threads.net/@cora/post/C8abc123',
      ),
    ).toBe(true);
    expect(
      isAcceptedLink(
        'THREADS_POST',
        'https://www.threads.com/@cora/post/C8abc123',
      ),
    ).toBe(true);
  });

  it('rejects a TikTok link for THREADS_POST', () => {
    expect(
      isAcceptedLink(
        'THREADS_POST',
        'https://www.tiktok.com/@cora/video/7300000000000000001',
      ),
    ).toBe(false);
  });

  it('rejects a Threads link for TIKTOK_VIDEO', () => {
    expect(
      isAcceptedLink(
        'TIKTOK_VIDEO',
        'https://www.threads.net/@cora/post/C8abc123',
      ),
    ).toBe(false);
  });
});
