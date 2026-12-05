import {
  StoreLinkAnalysisError,
  type SourceLinkInput,
  type StoreLinkPort,
} from '../../../src/core/integrations/store-link/store-link.port';

export interface StoreLinkHarness {
  port: StoreLinkPort;
  // 어댑터가 읽을 수 있는 링크. 종류가 서로 다른 둘 이상이어야 한다.
  readableLinks: () => Promise<SourceLinkInput[]>;
  // 어댑터가 읽지 못하는 상황을 만들고, 그때 넘길 링크를 돌려준다.
  unreadableLinks: () => Promise<SourceLinkInput[]>;
}

export function storeLinkContract(make: () => Promise<StoreLinkHarness>): void {
  it('returns a store, an optional cover photo and one summary per link in order', async () => {
    const { port, readableLinks } = await make();
    const links = await readableLinks();

    const result = await port.analyze(links);

    expect(result.store).toBeDefined();
    expect(Array.isArray(result.store.tags)).toBe(true);
    expect(Array.isArray(result.store.customerPhrases)).toBe(true);
    if (result.coverPhoto !== null) {
      expect(result.coverPhoto.bytes.length).toBeGreaterThan(0);
      expect(result.coverPhoto.contentType).toMatch(/^image\//);
    }
    expect(result.linkSummaries.map((s) => s.kind)).toEqual(
      links.map((l) => l.kind),
    );
    for (const { summary } of result.linkSummaries) {
      expect(summary).not.toBe('');
    }
  });

  it('throws StoreLinkAnalysisError when a link cannot be read', async () => {
    const { port, unreadableLinks } = await make();
    await expect(port.analyze(await unreadableLinks())).rejects.toBeInstanceOf(
      StoreLinkAnalysisError,
    );
  });
}
