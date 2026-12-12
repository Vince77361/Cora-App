import type { InstagramPort } from '../../../src/core/integrations/instagram/instagram.port';

export interface InstagramHarness {
  port: InstagramPort;
  // 연결된 계정의 토큰. 키가 없는 개발 환경(가짜)에서는 null이다.
  token: string | null;
  // 그 계정이 알려야 하는 팔로워 수. 게시물이 하나 이상 있는 계정이다.
  followers: number;
}

// 연결은 SnsConnectPort가 맡으므로 이 포트는 연결된 계정의 팔로워·게시물·파일 읽기만 본다.
export function instagramContract(make: () => Promise<InstagramHarness>): void {
  it('reads the followers of the connected account', async () => {
    const { port, token, followers } = await make();
    await expect(port.fetchFollowers(token ?? 'fake-token')).resolves.toBe(
      followers,
    );
  });

  it('lists posts and fetches the media of the first one', async () => {
    const { port, token } = await make();

    const posts = await port.listPosts(token);

    expect(posts.length).toBeGreaterThan(0);
    expect(new Set(posts.map((p) => p.id)).size).toBe(posts.length);
    for (const post of posts) {
      expect(['PHOTO', 'VIDEO']).toContain(post.kind);
      expect(post.thumbnailUrl).not.toBe('');
    }
    const first = posts[0];
    const media = await port.fetchMedia(
      token,
      first.id,
      first.kind === 'VIDEO' ? 'THUMBNAIL' : 'MEDIA',
    );
    expect(media.bytes.length).toBeGreaterThan(0);
    expect(media.contentType).not.toBe('');
  });
}
