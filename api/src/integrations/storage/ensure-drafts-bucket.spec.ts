import { AppError } from '../../common/errors/app-error';
import { ensureDraftsBucket } from './ensure-drafts-bucket';
import {
  BucketOptions,
  BucketSizeLimitError,
} from './supabase-storage.adapter';

type Call = { name: string; options: BucketOptions & { public: boolean } };

// 버킷을 어떻게 만들려 했는지만 기록하는 가짜 저장소. 앞의 시도들이 던질 오류를 차례로 정한다.
function fakeStorage(failures: Error[]) {
  const calls: Call[] = [];
  return {
    calls,
    ensureBucket: (name: string, options: Call['options']) => {
      calls.push({ name, options });
      const failure = failures.shift();
      return failure
        ? Promise.reject(failure)
        : Promise.resolve('created' as const);
    },
  };
}

describe('ensureDraftsBucket', () => {
  it('creates a private 300MB bucket with the five allowed types when storage accepts it', async () => {
    const storage = fakeStorage([]);
    const result = await ensureDraftsBucket(storage);
    expect(result).toEqual({ result: 'created', limitless: false });
    expect(storage.calls).toEqual([
      {
        name: 'drafts',
        options: {
          public: false,
          fileSizeLimit: 314572800,
          allowedMimeTypes: [
            'video/mp4',
            'video/quicktime',
            'image/jpeg',
            'image/png',
            'image/heic',
          ],
        },
      },
    ]);
  });

  it('retries without a size limit, still private with the same types, when the global upload limit is smaller', async () => {
    const storage = fakeStorage([new BucketSizeLimitError()]);
    const result = await ensureDraftsBucket(storage);
    expect(result).toEqual({ result: 'created', limitless: true });
    expect(storage.calls).toHaveLength(2);
    expect(storage.calls[1].options.public).toBe(false);
    expect(storage.calls[1].options.fileSizeLimit).toBeUndefined();
    expect(storage.calls[1].options.allowedMimeTypes).toEqual(
      storage.calls[0].options.allowedMimeTypes,
    );
  });

  it('does not retry for any other error', async () => {
    const storage = fakeStorage([
      new AppError('INTERNAL', 'Storage 버킷을 설정하지 못했어요.'),
    ]);
    await expect(ensureDraftsBucket(storage)).rejects.toThrow(
      'Storage 버킷을 설정하지 못했어요.',
    );
    expect(storage.calls).toHaveLength(1);
  });

  it('gives up when the retry without a limit also fails', async () => {
    const storage = fakeStorage([
      new BucketSizeLimitError(),
      new AppError('INTERNAL', '또 실패'),
    ]);
    await expect(ensureDraftsBucket(storage)).rejects.toThrow('또 실패');
    expect(storage.calls).toHaveLength(2);
  });
});
