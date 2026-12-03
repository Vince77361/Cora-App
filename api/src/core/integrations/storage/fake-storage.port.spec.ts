import { FakeClock } from '../../../../test/support/fake-clock';
import { FakeStoragePort } from '../../../../test/support/fake-storage.port';

const NOW = new Date('2026-11-20T03:00:00.000Z');

describe('FakeStoragePort private drafts', () => {
  function build() {
    const clock = new FakeClock(NOW);
    return { clock, storage: new FakeStoragePort(clock) };
  }

  it('issues a resumable token that lives two hours', async () => {
    const { storage } = build();
    const upload = await storage.createResumableUpload(
      'drafts',
      'c1/p1/a.mp4',
      'video/mp4',
    );
    const expiresAt = new Date(NOW.getTime() + 2 * 60 * 60 * 1000);
    expect(upload.expiresAt).toEqual(expiresAt);
    expect(upload.token).toBe(
      `fake://drafts/c1/p1/a.mp4?exp=${Math.floor(expiresAt.getTime() / 1000)}`,
    );
    expect(upload.endpoint).toBe(
      'https://fake-storage.test/storage/v1/upload/resumable/sign/drafts/c1/p1/a.mp4',
    );
  });

  it('records issued read urls with their expiry in the fake storage', async () => {
    const { storage } = build();
    const url = await storage.signedReadUrl('drafts', 'c1/p1/a.mp4', 3600);
    const exp = Math.floor(NOW.getTime() / 1000) + 3600;
    expect(url).toBe(`fake://drafts/c1/p1/a.mp4?exp=${exp}`);
    expect(storage.issuedReadUrls).toEqual([
      {
        bucket: 'drafts',
        path: 'c1/p1/a.mp4',
        ttlSec: 3600,
        url,
        expiresAt: new Date(NOW.getTime() + 3600 * 1000),
      },
    ]);
  });

  it('keeps the existing evidence read url form untouched', async () => {
    const { storage } = build();
    await storage.signedReadUrl('evidence/u/a.jpg', 600);
    expect(storage.signedReads).toEqual([
      { path: 'evidence/u/a.jpg', ttlSeconds: 600 },
    ]);
    expect(storage.issuedReadUrls).toEqual([]);
  });

  it('returns null stat for a path that was never uploaded', async () => {
    const { storage } = build();
    await expect(storage.stat('drafts', 'c1/p1/none.mp4')).resolves.toBeNull();
  });

  it('returns the planted stat after markUploaded', async () => {
    const { storage } = build();
    storage.markUploaded('c1/p1/a.mp4', 1234, 'video/mp4');
    await expect(storage.stat('drafts', 'c1/p1/a.mp4')).resolves.toEqual({
      sizeBytes: 1234,
      contentType: 'video/mp4',
    });
  });

  it('removes uploaded paths and ignores unknown ones', async () => {
    const { storage } = build();
    storage.markUploaded('c1/p1/a.mp4', 1, 'video/mp4');
    await storage.remove('drafts', ['c1/p1/a.mp4', 'c1/p1/ghost.mp4']);
    await expect(storage.stat('drafts', 'c1/p1/a.mp4')).resolves.toBeNull();
    expect(storage.removed).toEqual([
      { bucket: 'drafts', paths: ['c1/p1/a.mp4', 'c1/p1/ghost.mp4'] },
    ]);
  });

  it('fails signing when asked to', async () => {
    const { storage } = build();
    storage.failSigning = true;
    await expect(
      storage.signedReadUrl('drafts', 'c1/p1/a.mp4', 3600),
    ).rejects.toThrow();
  });
});

describe('FakeStoragePort portfolio bucket', () => {
  it('issues a resumable token for the portfolio bucket and rejects non-mp4', async () => {
    const storage = new FakeStoragePort(new FakeClock(NOW));
    const upload = await storage.createResumableUpload(
      'portfolio',
      'featured-videos/u/a.mp4',
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      'https://fake-storage.test/storage/v1/upload/resumable/sign/portfolio/featured-videos/u/a.mp4',
    );
    await expect(
      storage.createResumableUpload(
        'portfolio',
        'featured-videos/u/b.mov',
        'video/quicktime',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('builds public urls per bucket and records the bucket of a server upload', async () => {
    const storage = new FakeStoragePort(new FakeClock(NOW));
    expect(storage.publicUrl('a.jpg')).toBe(
      'https://fake-storage.test/public/a.jpg',
    );
    expect(storage.publicUrl('featured-videos/u/a.mp4', 'portfolio')).toBe(
      'https://fake-storage.test/public/portfolio/featured-videos/u/a.mp4',
    );
    await storage.upload(
      'featured-videos/u/a.mp4',
      Buffer.from('x'),
      'video/mp4',
      'portfolio',
    );
    expect(storage.uploaded.at(-1)).toMatchObject({ bucket: 'portfolio' });
    expect(await storage.stat('portfolio', 'featured-videos/u/a.mp4')).toEqual({
      sizeBytes: 1,
      contentType: 'video/mp4',
    });
  });
});
