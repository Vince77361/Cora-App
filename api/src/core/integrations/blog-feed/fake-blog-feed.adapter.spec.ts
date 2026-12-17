import { FakeClock } from '../../../../test/support/fake-clock';
import { BlogFeedError } from './blog-feed.port';
import { FakeBlogFeedAdapter } from './fake-blog-feed.adapter';
import { sniffImage } from './image-sniff';
import { NAVER_BLOG_IMAGE_HOSTS } from './naver-hosts';

describe('FakeBlogFeedAdapter', () => {
  it('returns three fixed posts per blog id with zero, two and four images on allowed hosts', async () => {
    const adapter = new FakeBlogFeedAdapter();
    const feed = await adapter.readFeed('cora_sample');

    expect(feed.posts).toHaveLength(3);
    expect(feed.posts.map((p) => p.imageUrls.length)).toEqual([0, 2, 4]);
    for (const post of feed.posts) {
      expect(post.link).toMatch(
        /^https:\/\/blog\.naver\.com\/cora_sample\/\d+$/,
      );
      expect(post.publishedAt).toBeInstanceOf(Date);
      for (const url of post.imageUrls) {
        const parsed = new URL(url);
        expect(parsed.protocol).toBe('https:');
        expect(NAVER_BLOG_IMAGE_HOSTS.has(parsed.hostname)).toBe(true);
      }
    }
    // 같은 아이디는 늘 같은 목록이다.
    expect(await adapter.readFeed('cora_sample')).toEqual(feed);
    // 다른 아이디는 그 아이디의 글 주소를 갖는다.
    const other = await adapter.readFeed('another_id');
    expect(other.posts[0].link).toContain('/another_id/');
  });

  it('lets a test set the channel description per blog id', async () => {
    const adapter = new FakeBlogFeedAdapter();
    adapter.setChannelDescription('cora_verified', '소개 CORA-7K2P');
    expect((await adapter.readFeed('cora_verified')).channelDescription).toBe(
      '소개 CORA-7K2P',
    );
    expect(
      (await adapter.readFeed('cora_sample')).channelDescription,
    ).not.toContain('CORA-7K2P');
  });

  it('rejects an invalid blog id like the real adapter', async () => {
    const err = await new FakeBlogFeedAdapter()
      .readFeed('../x')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BlogFeedError);
    expect((err as BlogFeedError).kind).toBe('invalid');
  });

  it('returns a small png for allowed image urls without calling out', async () => {
    const adapter = new FakeBlogFeedAdapter();
    const feed = await adapter.readFeed('cora_sample');
    const image = await adapter.fetchImage(feed.posts[1].imageUrls[0]);
    expect(image.contentType).toBe('image/png');
    expect(sniffImage(image.bytes)).toBe('image/png');

    const err = await adapter
      .fetchImage('https://evil.example/a.png')
      .catch((e: unknown) => e);
    expect((err as BlogFeedError).kind).toBe('image_rejected');
  });

  describe('findPost', () => {
    const NAVER = { platform: 'NAVER_BLOG', blogId: 'cora_sample' } as const;
    const TISTORY = { platform: 'TISTORY', blogId: 'cora-sample' } as const;
    const NOW = new Date('2026-12-01T03:00:00.000Z');

    it('finds an unregistered post as published now so a development flow can pass', async () => {
      const adapter = new FakeBlogFeedAdapter(new FakeClock(NOW));
      expect(await adapter.findPost(TISTORY, 'cora-sample/1', null)).toEqual({
        found: true,
        publishedAt: NOW,
        containsNeedle: false,
      });
      expect(
        (await adapter.findPost(TISTORY, 'cora-sample/1', 'AbC123xYz9'))
          .containsNeedle,
      ).toBe(true);
    });

    it('leaves the tracking link result unknown for a naver post like the real adapter', async () => {
      const adapter = new FakeBlogFeedAdapter(new FakeClock(NOW));
      expect(
        await adapter.findPost(NAVER, 'cora_sample/1', 'AbC123xYz9'),
      ).toEqual({ found: true, publishedAt: NOW, containsNeedle: null });
      adapter.setPost(NAVER, 'cora_sample/2', {
        publishedAt: NOW,
        body: 'AbC123xYz9',
      });
      expect(
        (await adapter.findPost(NAVER, 'cora_sample/2', 'AbC123xYz9'))
          .containsNeedle,
      ).toBeNull();
    });

    it('lets a test register a post with a date and a body, and remove it', async () => {
      const adapter = new FakeBlogFeedAdapter(new FakeClock(NOW));
      const at = new Date('2026-11-01T00:00:00.000Z');
      adapter.setPost(TISTORY, 'cora-sample/2', {
        publishedAt: at,
        body: '<p>링크 AbC123xYz9</p>',
      });

      expect(
        await adapter.findPost(TISTORY, 'cora-sample/2', 'AbC123xYz9'),
      ).toEqual({ found: true, publishedAt: at, containsNeedle: true });
      expect(
        (await adapter.findPost(TISTORY, 'cora-sample/2', 'Zzzzzzzzzz'))
          .containsNeedle,
      ).toBe(false);

      adapter.removePost(TISTORY, 'cora-sample/2');
      expect(await adapter.findPost(TISTORY, 'cora-sample/2', null)).toEqual({
        found: false,
        publishedAt: null,
        containsNeedle: false,
      });
    });

    it('lets a test make the next reads fail with a kind, and validates names like the real adapter', async () => {
      const adapter = new FakeBlogFeedAdapter(new FakeClock(NOW));
      adapter.failNextWith('not_found');
      const err = await adapter
        .findPost(NAVER, 'cora_sample/1', null)
        .catch((e: unknown) => e);
      expect((err as BlogFeedError).kind).toBe('not_found');
      // 한 번만 실패한다.
      await expect(
        adapter.findPost(NAVER, 'cora_sample/1', null),
      ).resolves.toMatchObject({ found: true });

      for (const [blog, key] of [
        [{ platform: 'NAVER_BLOG', blogId: '../x' }, '../x/1'],
        [{ platform: 'TISTORY', blogId: 'A.b' }, 'A.b/1'],
        [{ platform: 'TISTORY', blogId: 'myblog' }, 'other/1'],
      ] as const) {
        const e = await adapter
          .findPost(blog, key, null)
          .catch((x: unknown) => x);
        expect((e as BlogFeedError).kind).toBe('invalid');
      }
    });
  });
});
