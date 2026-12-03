import { AppError } from '../../common/errors/app-error';
import {
  BucketSizeLimitError,
  SupabaseStorageAdapter,
} from './supabase-storage.adapter';

type ExistsResult = { data: boolean | null; error: unknown };

// 네트워크 없이 storage-js의 exists 응답만 흉내 낸다(가짜 storage 클라이언트를 끼운다).
function adapterAnswering(
  answer: () => Promise<ExistsResult>,
): SupabaseStorageAdapter {
  const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
  const fake = {
    storage: { from: () => ({ exists: answer }) },
  };
  (adapter as unknown as { client: unknown }).client = fake;
  return adapter;
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    return (e as AppError).code;
  }
  return undefined;
}

describe('SupabaseStorageAdapter.exists', () => {
  it('answers true when the file is there', async () => {
    const adapter = adapterAnswering(() =>
      Promise.resolve({ data: true, error: null }),
    );
    await expect(adapter.exists('evidence/u/a.jpg', 'evidence')).resolves.toBe(
      true,
    );
  });

  it('answers false, not an error, when storage says the file is missing', async () => {
    const adapter = adapterAnswering(() =>
      Promise.resolve({ data: false, error: { status: 404 } }),
    );
    await expect(adapter.exists('evidence/u/a.jpg', 'evidence')).resolves.toBe(
      false,
    );
  });

  it('turns any other error into INTERNAL', async () => {
    const failing = adapterAnswering(() =>
      Promise.resolve({ data: null, error: { status: 500 } }),
    );
    expect(await codeOf(failing.exists('evidence/u/a.jpg', 'evidence'))).toBe(
      'INTERNAL',
    );
    const thrown = adapterAnswering(() => Promise.reject(new Error('network')));
    expect(await codeOf(thrown.exists('evidence/u/a.jpg', 'evidence'))).toBe(
      'INTERNAL',
    );
  });

  it('does not leak the original error message', async () => {
    const adapter = adapterAnswering(() =>
      Promise.reject(new Error('secret-host.internal refused')),
    );
    await expect(adapter.exists('p', 'evidence')).rejects.toThrow(
      '파일이 있는지 확인하지 못했어요.',
    );
  });
});

describe('SupabaseStorageAdapter.ensureBucket', () => {
  function adapterWithBucketError(error: unknown): SupabaseStorageAdapter {
    const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
    const fake = {
      storage: {
        listBuckets: () => Promise.resolve({ data: [], error: null }),
        createBucket: () => Promise.resolve({ data: null, error }),
      },
    };
    (adapter as unknown as { client: unknown }).client = fake;
    return adapter;
  }
  const options = { public: false, allowedMimeTypes: [] as string[] };

  it('throws the size limit error when the global upload limit rejects the bucket limit', async () => {
    const adapter = adapterWithBucketError({
      message: 'The object exceeded the maximum allowed size',
      status: 400,
      statusCode: '413',
    });
    await expect(
      adapter.ensureBucket('drafts', options),
    ).rejects.toBeInstanceOf(BucketSizeLimitError);
  });

  it('throws a plain internal error for a 413 without the size limit message', async () => {
    // 프록시 등이 내는 다른 413은 한도 없이 다시 시도할 일이 아니다.
    const adapter = adapterWithBucketError({
      message: 'Payload Too Large',
      status: 413,
      statusCode: '413',
    });
    const thrown = await adapter
      .ensureBucket('drafts', options)
      .catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(AppError);
    expect(thrown).not.toBeInstanceOf(BucketSizeLimitError);
  });

  it('throws a plain internal error for any other storage failure', async () => {
    const adapter = adapterWithBucketError({
      message: 'boom',
      status: 500,
      statusCode: '500',
    });
    const thrown = await adapter
      .ensureBucket('drafts', options)
      .catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(AppError);
    expect(thrown).not.toBeInstanceOf(BucketSizeLimitError);
  });
});

describe('SupabaseStorageAdapter.stat and remove', () => {
  function adapterWithInfo(
    answer: () => Promise<unknown>,
    remove: () => Promise<unknown> = () =>
      Promise.resolve({ data: [], error: null }),
  ): SupabaseStorageAdapter {
    const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
    const fake = { storage: { from: () => ({ info: answer, remove }) } };
    (adapter as unknown as { client: unknown }).client = fake;
    return adapter;
  }

  it('answers null when the object is missing', async () => {
    const adapter = adapterWithInfo(() =>
      Promise.resolve({
        data: null,
        error: { message: 'Object not found', status: 400, statusCode: '404' },
      }),
    );
    await expect(adapter.stat('drafts', 'c1/p1/a.mp4')).resolves.toBeNull();
  });

  it('raises INTERNAL, not null, when the bucket itself is missing', async () => {
    const adapter = adapterWithInfo(() =>
      Promise.resolve({
        data: null,
        error: { message: 'Bucket not found', status: 404, statusCode: '404' },
      }),
    );
    expect(await codeOf(adapter.stat('drafts', 'c1/p1/a.mp4'))).toBe(
      'INTERNAL',
    );
  });

  it('raises INTERNAL when remove reports the bucket is missing', async () => {
    const adapter = adapterWithInfo(
      () => Promise.resolve({ data: null, error: null }),
      () =>
        Promise.resolve({
          data: null,
          error: {
            message: 'Bucket not found',
            status: 404,
            statusCode: '404',
          },
        }),
    );
    expect(await codeOf(adapter.remove('drafts', ['c1/p1/a.mp4']))).toBe(
      'INTERNAL',
    );
  });
});

describe('SupabaseStorageAdapter.createResumableUpload', () => {
  // exp만 있는 서명 업로드 토큰 모양의 JWT(서명은 검사하지 않는다).
  const token = `h.${Buffer.from(JSON.stringify({ exp: 1893456000 })).toString('base64url')}.s`;

  function adapterFor(url: string): SupabaseStorageAdapter {
    const adapter = new SupabaseStorageAdapter(url, 'key');
    const fake = {
      storage: {
        from: () => ({
          createSignedUploadUrl: () =>
            Promise.resolve({
              data: { signedUrl: 'u', token, path: 'p' },
              error: null,
            }),
        }),
      },
    };
    (adapter as unknown as { client: unknown }).client = fake;
    return adapter;
  }

  it('builds the signed tus creation url without a double slash when the url ends with a slash', async () => {
    const upload = await adapterFor('https://x.test/').createResumableUpload(
      'drafts',
      'c1/p1/a.mp4',
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      'https://x.test/storage/v1/upload/resumable/sign/drafts/c1/p1/a.mp4',
    );
  });

  it('builds the same signed tus creation url when the url has no trailing slash', async () => {
    const upload = await adapterFor('https://x.test').createResumableUpload(
      'drafts',
      'c1/p1/a.mp4',
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      'https://x.test/storage/v1/upload/resumable/sign/drafts/c1/p1/a.mp4',
    );
  });

  it('percent-encodes each path segment but keeps the slashes', async () => {
    const upload = await adapterFor('https://x.test').createResumableUpload(
      'drafts',
      'c1/내 파일/a b.mp4',
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      `https://x.test/storage/v1/upload/resumable/sign/drafts/c1/${encodeURIComponent('내 파일')}/a%20b.mp4`,
    );
  });

  it('maps the already-exists failure of the signed upload url to CONFLICT, not INTERNAL', async () => {
    const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
    (adapter as unknown as { client: unknown }).client = {
      storage: {
        from: () => ({
          createSignedUploadUrl: () =>
            Promise.resolve({
              data: null,
              error: {
                statusCode: '409',
                error: 'Duplicate',
                message: 'The resource already exists',
              },
            }),
        }),
      },
    };
    expect(
      await codeOf(
        adapter.createResumableUpload('drafts', 'c1/p1/a.mp4', 'video/mp4'),
      ),
    ).toBe('CONFLICT');
  });

  it('keeps INTERNAL for other failures of the signed upload url', async () => {
    const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
    (adapter as unknown as { client: unknown }).client = {
      storage: {
        from: () => ({
          createSignedUploadUrl: () =>
            Promise.resolve({
              data: null,
              error: { statusCode: '500', message: 'boom' },
            }),
        }),
      },
    };
    expect(
      await codeOf(
        adapter.createResumableUpload('drafts', 'c1/p1/a.mp4', 'video/mp4'),
      ),
    ).toBe('INTERNAL');
  });
});

describe('SupabaseStorageAdapter portfolio bucket', () => {
  const token = `h.${Buffer.from(JSON.stringify({ exp: 1893456000 })).toString('base64url')}.s`;

  function capture() {
    const calls: { bucket: string; op: string; args: unknown[] }[] = [];
    const adapter = new SupabaseStorageAdapter('https://x.test', 'key');
    (adapter as unknown as { client: unknown }).client = {
      storage: {
        from: (bucket: string) => ({
          createSignedUploadUrl: (...args: unknown[]) => {
            calls.push({ bucket, op: 'signed', args });
            return Promise.resolve({
              data: { signedUrl: 'u', token, path: 'p' },
              error: null,
            });
          },
          upload: (...args: unknown[]) => {
            calls.push({ bucket, op: 'upload', args });
            return Promise.resolve({ error: null });
          },
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://x.test/public/${bucket}/${path}` },
          }),
          remove: (...args: unknown[]) => {
            calls.push({ bucket, op: 'remove', args });
            return Promise.resolve({ error: null });
          },
        }),
      },
    };
    return { adapter, calls };
  }

  it('signs a portfolio resumable upload only for video/mp4', async () => {
    const { adapter, calls } = capture();
    const upload = await adapter.createResumableUpload(
      'portfolio',
      'featured-videos/u/a.mp4',
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      'https://x.test/storage/v1/upload/resumable/sign/portfolio/featured-videos/u/a.mp4',
    );
    expect(calls[0].bucket).toBe('portfolio');
    expect(
      await codeOf(
        adapter.createResumableUpload(
          'portfolio',
          'featured-videos/u/a.mov',
          'video/quicktime',
        ),
      ),
    ).toBe('VALIDATION_FAILED');
  });

  it('keeps the photos bucket as the default for upload and publicUrl and honours an explicit bucket', async () => {
    const { adapter, calls } = capture();
    await adapter.upload('a.jpg', Buffer.from('x'), 'image/jpeg');
    await adapter.upload('v.mp4', Buffer.from('x'), 'video/mp4', 'portfolio');
    expect(calls.map((c) => c.bucket)).toEqual(['photos', 'portfolio']);
    expect(adapter.publicUrl('a.jpg')).toBe(
      'https://x.test/public/photos/a.jpg',
    );
    expect(adapter.publicUrl('v.mp4', 'portfolio')).toBe(
      'https://x.test/public/portfolio/v.mp4',
    );
    await adapter.remove('portfolio', ['v.mp4']);
    expect(calls.at(-1)).toMatchObject({ bucket: 'portfolio', op: 'remove' });
  });
});
