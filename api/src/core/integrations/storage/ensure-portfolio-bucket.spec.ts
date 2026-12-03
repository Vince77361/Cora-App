import { AppError } from '../../common/errors/app-error';
import { ensurePortfolioBucket } from './ensure-portfolio-bucket';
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

describe('ensurePortfolioBucket', () => {
  it('creates a public 100MB bucket for mp4 only when storage accepts it', async () => {
    const storage = fakeStorage([]);
    const result = await ensurePortfolioBucket(storage);
    expect(result).toEqual({ result: 'created', limitless: false });
    expect(storage.calls).toEqual([
      {
        name: 'portfolio',
        options: {
          public: true,
          fileSizeLimit: 104857600,
          allowedMimeTypes: ['video/mp4'],
        },
      },
    ]);
  });

  it('retries without a size limit, still public and mp4 only, when the global upload limit is smaller', async () => {
    const storage = fakeStorage([new BucketSizeLimitError()]);
    const result = await ensurePortfolioBucket(storage);
    expect(result).toEqual({ result: 'created', limitless: true });
    expect(storage.calls).toHaveLength(2);
    expect(storage.calls[1].name).toBe('portfolio');
    expect(storage.calls[1].options.public).toBe(true);
    expect(storage.calls[1].options.fileSizeLimit).toBeUndefined();
    expect(storage.calls[1].options.allowedMimeTypes).toEqual(['video/mp4']);
  });

  it('does not retry for any other error', async () => {
    const storage = fakeStorage([
      new AppError('INTERNAL', 'Storage 버킷을 설정하지 못했어요.'),
    ]);
    await expect(ensurePortfolioBucket(storage)).rejects.toThrow(
      'Storage 버킷을 설정하지 못했어요.',
    );
    expect(storage.calls).toHaveLength(1);
  });

  it('gives up when the retry without a limit also fails', async () => {
    const storage = fakeStorage([
      new BucketSizeLimitError(),
      new AppError('INTERNAL', '또 실패'),
    ]);
    await expect(ensurePortfolioBucket(storage)).rejects.toThrow('또 실패');
    expect(storage.calls).toHaveLength(2);
  });
});
