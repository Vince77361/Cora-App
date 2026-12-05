import {
  ViewCountUnavailableError,
  type ViewCountPort,
} from '../../../src/core/integrations/view-count/view-count.port';

type Creator = { instagramHandle: string | null };

export interface ViewCountHarness {
  port: ViewCountPort;
  // 이 크리에이터의 릴스라고 서비스가 답하는 주소.
  ownedReel: () => Promise<{ url: string; creator: Creator }>;
  // 다른 사람의 릴스라고 서비스가 답하는 주소.
  notOwnedReel: () => Promise<{ url: string; creator: Creator }>;
  // 읽으면 views회로 답하는 주소.
  readableReel: () => Promise<{ url: string; views: number }>;
  // 읽기 실패로 답하는 주소.
  unreadableReel: () => Promise<string>;
  // 최근 게시물 평균이 average인 계정.
  readableAccount: () => Promise<{ handle: string; average: number }>;
  // 읽기 실패로 답하는 계정.
  unreadableAccount: () => Promise<string>;
}

const SUBMITTED_AT = new Date('2026-11-01T00:00:00.000Z');

export function viewCountContract(make: () => Promise<ViewCountHarness>): void {
  it('confirms a reel owned by the creator', async () => {
    const h = await make();
    const { url, creator } = await h.ownedReel();
    await expect(h.port.isOwnedBy(url, creator)).resolves.toBe(true);
  });

  it('returns false for a reel that is not owned by the creator', async () => {
    const h = await make();
    const { url, creator } = await h.notOwnedReel();
    await expect(h.port.isOwnedBy(url, creator)).resolves.toBe(false);
  });

  it('reads the view count of a reel', async () => {
    const h = await make();
    const { url, views } = await h.readableReel();
    await expect(h.port.read({ url, submittedAt: SUBMITTED_AT })).resolves.toBe(
      views,
    );
  });

  it('throws ViewCountUnavailableError when the views cannot be read', async () => {
    const h = await make();
    const url = await h.unreadableReel();
    await expect(
      h.port.read({ url, submittedAt: SUBMITTED_AT }),
    ).rejects.toBeInstanceOf(ViewCountUnavailableError);
  });

  it('reads the average views of an account', async () => {
    const h = await make();
    const { handle, average } = await h.readableAccount();
    await expect(h.port.readAccountAverage(handle)).resolves.toBe(average);
  });

  it('throws ViewCountUnavailableError when the account average cannot be read', async () => {
    const h = await make();
    const handle = await h.unreadableAccount();
    await expect(h.port.readAccountAverage(handle)).rejects.toBeInstanceOf(
      ViewCountUnavailableError,
    );
  });
}
