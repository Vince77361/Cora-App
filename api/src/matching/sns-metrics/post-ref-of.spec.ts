import { viaSnsMetrics } from '../../core/integrations/platform-metrics';
import { postRefOf } from './post-ref-of';

describe('postRefOf', () => {
  it('returns the stored platform and postKey with the normalized url', () => {
    expect(
      postRefOf({
        platform: 'INSTAGRAM',
        postKey: 'Abc123',
        submittedUrl: 'https://instagram.com/reel/Abc123/?utm_source=x',
      }),
    ).toEqual({
      platform: 'INSTAGRAM',
      postKey: 'Abc123',
      url: 'https://www.instagram.com/reel/Abc123/',
    });
  });

  it('falls back to the submitted url as it is when it cannot be parsed', () => {
    expect(
      postRefOf({
        platform: 'TIKTOK',
        postKey: '123',
        submittedUrl: 'https://vm.tiktok.com/abc/',
      }),
    ).toEqual({
      platform: 'TIKTOK',
      postKey: '123',
      url: 'https://vm.tiktok.com/abc/',
    });
  });

  it('uses an empty url when the stored ref has no submitted url', () => {
    expect(
      postRefOf({ platform: 'THREADS', postKey: 'XyZ', submittedUrl: null }),
    ).toEqual({ platform: 'THREADS', postKey: 'XyZ', url: '' });
  });

  it('parses the submitted url when platform and postKey are not stored', () => {
    expect(
      postRefOf({
        platform: null,
        postKey: null,
        submittedUrl: 'https://www.tiktok.com/@Shop/video/00123',
      }),
    ).toEqual({
      platform: 'TIKTOK',
      postKey: '123',
      url: 'https://www.tiktok.com/@shop/video/123',
    });
  });

  it('parses the submitted url when only one of platform and postKey is stored', () => {
    const url = 'https://www.instagram.com/p/Abc123/';
    expect(
      postRefOf({ platform: 'INSTAGRAM', postKey: null, submittedUrl: url }),
    ).toEqual({ platform: 'INSTAGRAM', postKey: 'Abc123', url });
    expect(
      postRefOf({ platform: null, postKey: 'Abc123', submittedUrl: url }),
    ).toEqual({ platform: 'INSTAGRAM', postKey: 'Abc123', url });
  });

  it('returns null when nothing can be resolved', () => {
    expect(
      postRefOf({ platform: null, postKey: null, submittedUrl: null }),
    ).toBeNull();
    expect(
      postRefOf({
        platform: null,
        postKey: null,
        submittedUrl: 'https://example.com/post/1',
      }),
    ).toBeNull();
    expect(
      postRefOf({ platform: null, postKey: 'k', submittedUrl: null }),
    ).toBeNull();
  });

  it('resolves a Naver blog post from its url', () => {
    expect(
      postRefOf({
        platform: null,
        postKey: null,
        submittedUrl: 'https://blog.naver.com/MyBlog/0223',
      }),
    ).toEqual({
      platform: 'NAVER_BLOG',
      postKey: 'myblog/223',
      url: 'https://blog.naver.com/myblog/223',
    });
  });

  it('treats an empty postKey as missing', () => {
    expect(
      postRefOf({
        platform: 'INSTAGRAM',
        postKey: '',
        submittedUrl: 'https://www.instagram.com/p/Abc123/',
      }),
    ).toEqual({
      platform: 'INSTAGRAM',
      postKey: 'Abc123',
      url: 'https://www.instagram.com/p/Abc123/',
    });
  });

  it('prefers the stored platform and postKey over a submitted url of another platform', () => {
    expect(
      postRefOf({
        platform: 'TIKTOK',
        postKey: '999',
        submittedUrl: 'https://www.instagram.com/p/Abc123/',
      }),
    ).toEqual({
      platform: 'TIKTOK',
      postKey: '999',
      url: 'https://www.instagram.com/p/Abc123/',
    });
  });

  it('handles an empty submitted url', () => {
    expect(
      postRefOf({ platform: 'TIKTOK', postKey: '999', submittedUrl: '' }),
    ).toEqual({ platform: 'TIKTOK', postKey: '999', url: '' });
    expect(
      postRefOf({ platform: null, postKey: null, submittedUrl: '' }),
    ).toBeNull();
  });

  it('returns a stored YOUTUBE post as it is and keeps it off the API read path', () => {
    const ref = postRefOf({
      platform: 'YOUTUBE',
      postKey: 'aB3_-xY9zQw',
      submittedUrl: 'https://youtu.be/aB3_-xY9zQw',
    });
    expect(ref).toEqual({
      platform: 'YOUTUBE',
      postKey: 'aB3_-xY9zQw',
      url: 'https://www.youtube.com/shorts/aB3_-xY9zQw',
    });
    expect(viaSnsMetrics(ref!.platform)).toBe(false);
  });

  it('parses an old shorts row without a stored platform into YOUTUBE without changing the read path', () => {
    const ref = postRefOf({
      platform: null,
      postKey: null,
      submittedUrl: 'https://www.youtube.com/shorts/aB3_-xY9zQw',
    });
    expect(ref?.platform).toBe('YOUTUBE');
    expect(viaSnsMetrics(ref!.platform)).toBe(false);
  });

  // 티스토리를 해석하게 된 뒤에도 블로그는 새 길(API 연결)로 가지 않는다: 읽기 길을 가르는 값이 그대로여야 한다.
  it('resolves a tistory submission to TISTORY and keeps it off the sns api path', () => {
    const ref = postRefOf({
      platform: null,
      postKey: null,
      submittedUrl: 'https://myblog.tistory.com/123',
    });
    expect(ref).toEqual({
      platform: 'TISTORY',
      postKey: 'myblog/123',
      url: 'https://myblog.tistory.com/123',
    });
    expect(viaSnsMetrics(ref?.platform ?? null)).toBe(false);
    expect(viaSnsMetrics('TISTORY')).toBe(false);
    expect(viaSnsMetrics('NAVER_BLOG')).toBe(false);
  });
});
