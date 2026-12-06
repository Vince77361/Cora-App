import { BucketSizeLimitError } from '../../src/core/integrations/storage/supabase-storage.adapter';
import {
  MAX_PHOTO_BYTES,
  PHOTO_CONTENT_TYPES,
} from '../../src/core/uploads/photo-rules';
import { ensureAllBuckets } from './ensure-buckets';

type Options = {
  public: boolean;
  fileSizeLimit?: number;
  allowedMimeTypes: string[];
};

// 어떤 버킷을 어떤 설정으로 맞추려 했는지만 기록하는 손으로 쓴 가짜 저장소.
// limitFailures에 든 버킷 이름은 한도 있는 첫 시도에서 전역 한도 오류를 던진다.
function fakeStorage(
  opts: { existing?: string[]; limitFailures?: string[] } = {},
) {
  const calls: { name: string; options: Options }[] = [];
  return {
    calls,
    ensureBucket: (name: string, options: Options) => {
      calls.push({ name, options });
      if (
        opts.limitFailures?.includes(name) &&
        options.fileSizeLimit !== undefined
      ) {
        return Promise.reject(new BucketSizeLimitError());
      }
      return Promise.resolve(
        opts.existing?.includes(name)
          ? ('updated' as const)
          : ('created' as const),
      );
    },
  };
}

function fakeLog() {
  const infos: string[] = [];
  const warns: string[] = [];
  return {
    infos,
    warns,
    log: {
      info: (m: string) => infos.push(m),
      warn: (m: string) => warns.push(m),
    },
  };
}

describe('ensureAllBuckets', () => {
  it('sets up the four buckets with the same settings every time', async () => {
    const storage = fakeStorage();
    const { log } = fakeLog();
    await ensureAllBuckets(storage, log);
    const photoLimits = {
      fileSizeLimit: MAX_PHOTO_BYTES,
      allowedMimeTypes: [...PHOTO_CONTENT_TYPES],
    };
    expect(storage.calls).toEqual([
      { name: 'photos', options: { public: true, ...photoLimits } },
      { name: 'evidence', options: { public: false, ...photoLimits } },
      {
        name: 'portfolio',
        options: {
          public: true,
          fileSizeLimit: 104857600,
          allowedMimeTypes: ['video/mp4'],
        },
      },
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

  it('reports created and already-existing buckets differently', async () => {
    const storage = fakeStorage({ existing: ['evidence'] });
    const { log, infos, warns } = fakeLog();
    await ensureAllBuckets(storage, log);
    expect(infos).toEqual([
      'Storage 버킷 "photos"를 공개로 만들었어요.',
      'Storage 버킷 "evidence"는 이미 있어서 설정만 맞췄어요.',
      'Storage 버킷 "portfolio"를 공개로 만들었어요.',
      'Storage 버킷 "drafts"를 비공개로 만들었어요.',
    ]);
    expect(warns).toEqual([]);
  });

  it('warns for portfolio and drafts when the global upload limit is smaller', async () => {
    const storage = fakeStorage({ limitFailures: ['portfolio', 'drafts'] });
    const { log, warns } = fakeLog();
    await ensureAllBuckets(storage, log);
    expect(warns).toHaveLength(2);
    expect(warns[0]).toContain('"portfolio"');
    expect(warns[0]).toContain('100MB');
    expect(warns[1]).toContain('"drafts"');
    expect(warns[1]).toContain('300MB');
  });

  it('stops on any other storage error', async () => {
    const storage = {
      ensureBucket: () => Promise.reject(new Error('boom')),
    };
    const { log } = fakeLog();
    await expect(ensureAllBuckets(storage, log)).rejects.toThrow('boom');
  });
});
