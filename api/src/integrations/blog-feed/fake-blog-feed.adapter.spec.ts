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
});
