import { LegacyViewCountAdapter } from './legacy-view-count.adapter';
import { ViewCountPort, ViewCountUnavailableError } from './view-count.port';

describe('LegacyViewCountAdapter', () => {
  const adapter: ViewCountPort = new LegacyViewCountAdapter();

  it('read and readAccountAverage throw ViewCountUnavailableError', async () => {
    await expect(
      adapter.read({
        url: 'https://www.instagram.com/reel/abc/',
        submittedAt: new Date('2026-12-01T00:00:00.000Z'),
      }),
    ).rejects.toBeInstanceOf(ViewCountUnavailableError);
    await expect(
      adapter.readAccountAverage('cora_store'),
    ).rejects.toBeInstanceOf(ViewCountUnavailableError);
  });

  it('isOwnedBy is true', async () => {
    await expect(
      adapter.isOwnedBy('https://blog.naver.com/x/1', {
        instagramHandle: null,
      }),
    ).resolves.toBe(true);
    await expect(
      adapter.isOwnedBy('https://www.instagram.com/reel/notmine/', {
        instagramHandle: 'someone',
      }),
    ).resolves.toBe(true);
  });
});
