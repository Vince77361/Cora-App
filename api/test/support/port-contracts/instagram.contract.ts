import {
  InstagramPersonalAccountError,
  type InstagramPort,
} from '../../../src/core/integrations/instagram/instagram.port';

export interface InstagramHarness {
  port: InstagramPort;
  // 프로페셔널 계정의 연결을 끝낼 수 있는 코드와, 그 계정이 알려야 하는 값. 게시물이 하나 이상 있는 계정이다.
  professionalAccount: () => Promise<{
    code: string;
    handle: string;
    followers: number;
  }>;
  // 개인 계정이라 연결할 수 없다고 서비스가 답하는 코드.
  personalAccountCode: () => Promise<string>;
}

export function instagramContract(make: () => Promise<InstagramHarness>): void {
  it('begins a connect with a url', async () => {
    const { port } = await make();
    const { connectUrl } = await port.beginConnect('creator-1');
    expect(connectUrl).not.toBe('');
  });

  it('completes a connect with the handle, followers and a token', async () => {
    const h = await make();
    const account = await h.professionalAccount();

    const connected = await h.port.completeConnect('creator-1', account.code);

    expect(connected.handle).toBe(account.handle);
    expect(connected.followers).toBe(account.followers);
    expect(connected.token).not.toBe('');
    await expect(h.port.fetchFollowers(connected.token)).resolves.toBe(
      account.followers,
    );
  });

  it('throws InstagramPersonalAccountError for a personal account', async () => {
    const h = await make();
    await expect(
      h.port.completeConnect('creator-1', await h.personalAccountCode()),
    ).rejects.toBeInstanceOf(InstagramPersonalAccountError);
  });

  it('lists posts and fetches the media of the first one', async () => {
    const h = await make();
    const account = await h.professionalAccount();
    const { token } = await h.port.completeConnect('creator-1', account.code);

    const posts = await h.port.listPosts(token);

    expect(posts.length).toBeGreaterThan(0);
    expect(new Set(posts.map((p) => p.id)).size).toBe(posts.length);
    for (const post of posts) {
      expect(['PHOTO', 'VIDEO']).toContain(post.kind);
      expect(post.thumbnailUrl).not.toBe('');
    }
    const first = posts[0];
    const media = await h.port.fetchMedia(
      token,
      first.id,
      first.kind === 'VIDEO' ? 'THUMBNAIL' : 'MEDIA',
    );
    expect(media.bytes.length).toBeGreaterThan(0);
    expect(media.contentType).not.toBe('');
  });
}
