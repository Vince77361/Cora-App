import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { UploadRateLimiter } from '../../core/uploads/upload-rate-limiter';
import { UploadsService } from '../../core/uploads/uploads.service';
import { UsersService } from '../users/users.service';
import { FakeClock } from '../../../test/support/fake-clock';
import { FakeWindowCounterStore } from '../../../test/support/fake-window-counter-store';
import { FakeFeaturedPostsRepository } from '../../../test/support/fake-featured-posts.repository';
import { FakeStoragePort } from '../../../test/support/fake-storage.port';
import type { ReplaceFeaturedPostsDto } from './dto/replace-featured-posts.dto';
import {
  FeaturedPostModel,
  MyFeaturedPostModel,
} from './dto/featured-post.model';
import { FeaturedPostDraftModel } from './dto/featured-post-draft.model';
import { FeaturedPostsService } from './featured-posts.service';

const USER = '11111111-1111-4111-8111-111111111111';
// @ApiProperty가 모델 칸 이름을 적어 두는 메타데이터 키(@nestjs/swagger 내부 상수 DECORATORS.API_MODEL_PROPERTIES_ARRAY).
const SWAGGER_PROPERTIES = 'swagger/apiModelPropertiesArray';
const OTHER = '22222222-2222-4222-8222-222222222222';

class FakeUsersService extends UsersService {
  role: UserRole | null = 'CREATOR';

  constructor() {
    super(null as never);
  }

  getRole(): Promise<UserRole | null> {
    return Promise.resolve(this.role);
  }
}

async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (e) {
    return e as AppError;
  }
  throw new Error('expected a failure');
}

describe('FeaturedPostsService', () => {
  let repo: FakeFeaturedPostsRepository;
  let users: FakeUsersService;
  let storage: FakeStoragePort;
  let clock: FakeClock;
  let service: FeaturedPostsService;

  // 앱이 하는 대로: 올릴 주소를 받고(서버가 경로를 정함) 그 경로를 저장 요청에 담는다.
  async function uploaded(userId = USER, ext = 'jpg'): Promise<string> {
    const path = `featured-posts/${userId}/${randomUUID()}.${ext}`;
    await storage.createUploadUrl(path);
    return path;
  }

  async function gallery(
    caption = '오늘의 한 줄',
  ): Promise<ReplaceFeaturedPostsDto['items'][number]> {
    return {
      source: 'GALLERY',
      kind: 'PHOTO',
      mediaPath: await uploaded(),
      caption,
    };
  }

  beforeEach(() => {
    repo = new FakeFeaturedPostsRepository();
    users = new FakeUsersService();
    storage = new FakeStoragePort();
    clock = new FakeClock(new Date('2026-11-19T00:00:00Z'));
    service = new FeaturedPostsService(
      repo,
      users,
      new UploadsService(
        users,
        storage,
        new UploadRateLimiter(new FakeWindowCounterStore(), clock),
      ),
      storage,
      clock,
    );
  });

  it('replaces the whole list and keeps positions 1..n', async () => {
    const first = await service.replaceMine(USER, [
      await gallery('하나'),
      await gallery('둘'),
      await gallery('셋'),
    ]);
    expect(first.map((p) => [p.position, p.caption])).toEqual([
      [1, '하나'],
      [2, '둘'],
      [3, '셋'],
    ]);

    // 둘째를 빼고 새 게시물을 맨 앞에 놓는다: 남은 것은 다시 1..n이다.
    const second = await service.replaceMine(USER, [
      await gallery('새것'),
      { id: first[0].id },
      { id: first[2].id },
    ]);
    expect(second.map((p) => [p.position, p.caption])).toEqual([
      [1, '새것'],
      [2, '하나'],
      [3, '셋'],
    ]);
    expect(second[1].id).toBe(first[0].id);
    expect(repo.rows.find((r) => r.id === first[1].id)?.deletedAt).toEqual(
      clock.now(),
    );
    expect(await service.listMine(USER)).toEqual(second);

    expect(await service.replaceMine(USER, [])).toEqual([]);
  });

  it("keeps an existing post given only its id and rejects someone else's id", async () => {
    const [mine] = await service.replaceMine(USER, [await gallery()]);
    users.role = 'CREATOR';
    const [theirs] = await service.replaceMine(OTHER, [
      {
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: await uploaded(OTHER),
        caption: '남의 것',
      },
    ]);

    const kept = await service.replaceMine(USER, [{ id: mine.id }]);
    expect(kept[0].id).toBe(mine.id);

    const error = await failureOf(
      service.replaceMine(USER, [{ id: theirs.id }]),
    );
    expect(error.code).toBe('NOT_FOUND');
    // 거절된 저장은 아무것도 바꾸지 않는다.
    expect((await service.listMine(USER)).map((p) => p.id)).toEqual([mine.id]);
  });

  it('asserts the uploaded path belongs to the creator (FEATURED_POST)', async () => {
    const foreign = await failureOf(
      service.replaceMine(USER, [
        {
          source: 'GALLERY',
          kind: 'PHOTO',
          mediaPath: await uploaded(OTHER),
          caption: '남의 사진',
        },
      ]),
    );
    expect(foreign.code).toBe('VALIDATION_FAILED');

    const wrongFolder = await failureOf(
      service.replaceMine(USER, [
        {
          source: 'GALLERY',
          kind: 'PHOTO',
          mediaPath: `creator-cards/${USER}/${randomUUID()}.jpg`,
          caption: '다른 폴더',
        },
      ]),
    );
    expect(wrongFolder.code).toBe('VALIDATION_FAILED');

    const neverUploaded = await failureOf(
      service.replaceMine(USER, [
        {
          source: 'GALLERY',
          kind: 'PHOTO',
          mediaPath: `featured-posts/${USER}/${randomUUID()}.jpg`,
          caption: '올리지 않음',
        },
      ]),
    );
    expect(neverUploaded.code).toBe('VALIDATION_FAILED');
    expect(repo.rows).toHaveLength(0);
  });

  it('accepts an instagram video copied as its first frame and refuses one without it', async () => {
    const frame = await uploaded();
    const saved = await service.replaceMine(USER, [
      {
        source: 'INSTAGRAM',
        kind: 'VIDEO',
        mediaPath: frame,
        thumbnailPath: frame,
        caption: null,
        instagramMediaId: 'fake-post-2',
      },
    ]);
    expect(saved[0].photoUrl).toContain('.jpg');
    expect(saved[0].kind).toBe('VIDEO');
    expect(saved[0].instagramMediaId).toBe('fake-post-2');

    const noFrame = await failureOf(
      service.replaceMine(USER, [
        {
          source: 'INSTAGRAM',
          kind: 'VIDEO',
          mediaPath: await uploaded(),
          caption: null,
          instagramMediaId: 'fake-post-4',
        },
      ]),
    );
    expect(noFrame.code).toBe('VALIDATION_FAILED');
  });

  it('refuses a video file path since only pictures are stored', async () => {
    const error = await failureOf(
      service.replaceMine(USER, [
        {
          source: 'INSTAGRAM',
          kind: 'VIDEO',
          mediaPath: await uploaded(USER, 'mp4'),
          thumbnailPath: await uploaded(),
          caption: null,
          instagramMediaId: 'fake-post-2',
        },
      ]),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects the same existing post twice and four posts', async () => {
    const [mine] = await service.replaceMine(USER, [await gallery()]);
    expect(
      (
        await failureOf(
          service.replaceMine(USER, [{ id: mine.id }, { id: mine.id }]),
        )
      ).code,
    ).toBe('VALIDATION_FAILED');
    const four = [
      await gallery(),
      await gallery(),
      await gallery(),
      await gallery(),
    ];
    expect((await failureOf(service.replaceMine(USER, four))).code).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('rejects saving four featured posts', async () => {
    const four = [
      await gallery('1'),
      await gallery('2'),
      await gallery('3'),
      await gallery('4'),
    ];
    const error = await failureOf(service.replaceMine(USER, four));
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.message).toBe('대표 게시물은 3개까지예요.');
    expect(repo.rows).toHaveLength(0);
  });

  // 한도가 4에서 3으로 줄기 전에 네 개를 저장한 사람: 행은 지우지 않고 4번째만 남에게 숨긴다.
  function seedLegacyFour(userId = USER): void {
    for (let position = 1; position <= 4; position += 1) {
      repo.rows.push({
        id: randomUUID(),
        creatorId: userId,
        position,
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${userId}/${position}.jpg`,
        thumbnailPath: null,
        videoPath: null,
        durationSec: null,
        hiddenAt: null,
        caption: `게시물 ${position}`,
        instagramMediaId: null,
        sourceUrl: null,
        createdAt: clock.now(),
        deletedAt: null,
      });
    }
  }

  it('shows only the first three posts on cards for a creator who still has four', async () => {
    seedLegacyFour();
    const map = await service.listForCreators([USER]);
    expect(map.get(USER)?.map((p) => p.position)).toEqual([1, 2, 3]);
    expect(map.get(USER)?.every((p) => !p.hidden)).toBe(true);
    // 행 자체는 남아 있다.
    expect(repo.rows).toHaveLength(4);
  });

  it('returns the fourth post to its owner marked hidden', async () => {
    seedLegacyFour();
    const mine = await service.listMine(USER);
    expect(mine.map((p) => [p.position, p.hidden])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
  });

  it('documents the draft instagram media id as nullable for blog drafts', () => {
    const meta = Reflect.getMetadata(
      'swagger/apiModelProperties',
      FeaturedPostDraftModel.prototype,
      'instagramMediaId',
    ) as { nullable?: boolean; type?: unknown };
    expect(meta.nullable).toBe(true);
    expect(meta.type).toBe(String);
  });

  it('keeps the first post copy unchanged', async () => {
    seedLegacyFour();
    const copy = await service.getFirstPostCopy(USER);
    expect(copy?.headline).toBe('게시물 1');
    expect(copy?.photoPath).toBe(`featured-posts/${USER}/1.jpg`);
  });

  it('skips hidden posts and posts past the limit when choosing the first post copy', async () => {
    seedLegacyFour();
    for (const row of repo.rows.filter((r) => r.position <= 3)) {
      row.hiddenAt = clock.now();
    }
    // 1~3번이 모두 숨겨졌어도 남에게 보이지 않는 4번을 사본으로 쓰지 않는다.
    expect(await service.getFirstPostCopy(USER)).toBeNull();
  });

  it('lists the instagram ids of hidden posts including deleted rows', async () => {
    seedLegacyFour();
    const [first, second, third] = repo.rows;
    first.instagramMediaId = 'ig-live-hidden';
    first.hiddenAt = clock.now();
    second.instagramMediaId = 'ig-deleted-hidden';
    second.hiddenAt = clock.now();
    second.deletedAt = clock.now();
    third.instagramMediaId = 'ig-visible';
    expect(await service.listHeldInstagramMediaIds(USER)).toEqual(
      new Set(['ig-live-hidden', 'ig-deleted-hidden']),
    );
    expect(await service.listHeldInstagramMediaIds(OTHER)).toEqual(new Set());
  });

  describe('removeFiles', () => {
    const files = { photos: ['a.jpg'], videos: ['v.mp4'] };

    it('still removes the public video when removing the photos fails', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const calls: string[] = [];
      storage.remove = (bucket) => {
        calls.push(bucket);
        return bucket === 'photos'
          ? Promise.reject(new Error('storage down'))
          : Promise.resolve();
      };

      expect(await service.removeFiles('post-1', files)).toBe(false);
      expect(calls).toEqual(['photos', 'portfolio']);
      warn.mockRestore();
    });

    it('returns false when only the video removal fails and true when both succeed', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const original = storage.remove.bind(storage);
      storage.remove = (bucket, paths) =>
        bucket === 'portfolio'
          ? Promise.reject(new Error('storage down'))
          : original(bucket, paths);
      expect(await service.removeFiles('post-1', files)).toBe(false);

      storage.remove = original;
      expect(await service.removeFiles('post-1', files)).toBe(true);
      warn.mockRestore();
    });
  });

  it('refuses a store or a brand', async () => {
    users.role = 'STORE';
    expect((await failureOf(service.listMine(USER))).code).toBe('FORBIDDEN');
    expect((await failureOf(service.replaceMine(USER, []))).code).toBe(
      'FORBIDDEN',
    );
  });

  it('lists posts for several creators in one read and gives the first post copy', async () => {
    await service.replaceMine(USER, [
      await gallery('첫째'),
      await gallery('둘째'),
    ]);
    const map = await service.listForCreators([USER, OTHER]);
    expect(map.get(USER)?.map((p) => p.caption)).toEqual(['첫째', '둘째']);
    expect(map.get(OTHER)).toEqual([]);

    const copy = await service.getFirstPostCopy(USER);
    expect(copy?.headline).toBe('첫째');
    expect(copy?.photoPath).toMatch(new RegExp(`^featured-posts/${USER}/`));
    expect(await service.getFirstPostCopy(OTHER)).toBeNull();
  });
  it('saves a verified naver blog post, shows its url only to the owner and keeps it after verification is cleared', async () => {
    const postUrl = 'https://blog.naver.com/min_closet/224000000002';
    const blogItem = async (): Promise<
      ReplaceFeaturedPostsDto['items'][number]
    > => ({
      source: 'NAVER_BLOG',
      kind: 'PHOTO',
      mediaPath: await uploaded(USER, 'png'),
      caption: '성수 카페 후기',
      sourceUrl: postUrl,
    });

    // 확인 전에는 새 블로그 게시물을 받지 않는다.
    expect(
      (await failureOf(service.replaceMine(USER, [await blogItem()]))).message,
    ).toBe('블로그 본인 확인을 먼저 해 주세요.');

    repo.verifiedBlogIds.set(USER, 'min_closet');
    const saved = await service.replaceMine(USER, [await blogItem()]);
    expect(saved[0]).toMatchObject({
      source: 'NAVER_BLOG',
      sourceUrl: postUrl,
    });
    expect((await service.listMine(USER))[0].sourceUrl).toBe(postUrl);
    // 남에게 가는 카드 모델에는 글 주소가 없다.
    const card = (await service.listForCreators([USER])).get(USER)?.[0];
    expect(card).toBeDefined();
    expect(card).not.toHaveProperty('sourceUrl');

    // 확인이 풀린 뒤에도 순서만 바꿔 다시 보내는 것은 된다.
    repo.verifiedBlogIds.delete(USER);
    const reordered = await service.replaceMine(USER, [
      await gallery('사진첩'),
      { id: saved[0].id },
    ]);
    expect(reordered.map((p) => [p.position, p.source])).toEqual([
      [1, 'GALLERY'],
      [2, 'NAVER_BLOG'],
    ]);
    // 사진첩 게시물의 글 주소는 null이다.
    expect(reordered[0].sourceUrl).toBeNull();
  });
  it('documents the source url only on my featured post model', () => {
    // 생성 클라이언트가 읽는 문서 정보. 카드·프로필이 쓰는 모델에는 글 주소 칸이 없어야 한다.
    const fieldsOf = (model: object): string[] =>
      (Reflect.getMetadata(SWAGGER_PROPERTIES, model) as string[]) ?? [];
    expect(fieldsOf(FeaturedPostModel.prototype)).not.toContain(':sourceUrl');
    expect(fieldsOf(MyFeaturedPostModel.prototype)).toContain(':sourceUrl');
  });
  describe('gallery videos', () => {
    const MB100 = 100 * 1024 * 1024;

    // 앱이 하는 대로: 영상은 이어 올리기로, 첫 화면 그림은 사진 주소로 올린다(가짜 저장소는 올린 파일의 크기·형식을 심어 둔다).
    function uploadedVideo(
      userId = USER,
      sizeBytes = 5_000_000,
      contentType = 'video/mp4',
    ): string {
      const path = `featured-videos/${userId}/${randomUUID()}.mp4`;
      storage.markUploaded(path, sizeBytes, contentType);
      return path;
    }

    async function video(
      over: Partial<ReplaceFeaturedPostsDto['items'][number]> = {},
    ): Promise<ReplaceFeaturedPostsDto['items'][number]> {
      const poster = await uploaded();
      return {
        source: 'GALLERY',
        kind: 'VIDEO',
        mediaPath: poster,
        thumbnailPath: poster,
        videoPath: uploadedVideo(),
        durationSec: 12,
        caption: '영상 한 줄',
        ...over,
      };
    }

    it('saves a gallery video post with its poster and duration', async () => {
      const item = await video();
      const [saved] = await service.replaceMine(USER, [item]);
      expect(saved).toMatchObject({
        kind: 'VIDEO',
        source: 'GALLERY',
        durationSec: 12,
        underReview: false,
        hidden: false,
      });
      expect(saved.videoUrl).toBe(
        `https://fake-storage.test/public/portfolio/${item.videoPath}`,
      );
      expect(saved.photoUrl).toBe(storage.publicUrl(item.thumbnailPath ?? ''));
      expect(repo.rows[0]).toMatchObject({
        videoPath: item.videoPath,
        durationSec: 12,
      });
    });

    it('gives photo posts a null videoUrl and durationSec', async () => {
      const [saved] = await service.replaceMine(USER, [await gallery()]);
      expect(saved.videoUrl).toBeNull();
      expect(saved.durationSec).toBeNull();
      expect(saved.underReview).toBe(false);
    });

    it('rejects a gallery video without a poster or with 61 seconds', async () => {
      const noPoster = await video({ thumbnailPath: null });
      expect(
        (await failureOf(service.replaceMine(USER, [noPoster]))).code,
      ).toBe('VALIDATION_FAILED');
      const tooLong = await failureOf(
        service.replaceMine(USER, [await video({ durationSec: 61 })]),
      );
      expect(tooLong.code).toBe('VALIDATION_FAILED');
      expect(tooLong.message).toBe('60초가 넘는 영상은 올릴 수 없어요.');
      expect(repo.rows).toHaveLength(0);
    });

    it('rejects a video path under another creator id', async () => {
      const error = await failureOf(
        service.replaceMine(USER, [
          await video({ videoPath: uploadedVideo(OTHER) }),
        ]),
      );
      expect(error.code).toBe('FORBIDDEN');
      expect(repo.rows).toHaveLength(0);
    });

    it('returns 400 when the uploaded video file is missing', async () => {
      const error = await failureOf(
        service.replaceMine(USER, [
          await video({
            videoPath: `featured-videos/${USER}/${randomUUID()}.mp4`,
          }),
        ]),
      );
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.message).toBe('파일을 찾을 수 없어요.');
    });

    it('rejects a stored video over 100MB and one that is not video/mp4', async () => {
      const big = await failureOf(
        service.replaceMine(USER, [
          await video({ videoPath: uploadedVideo(USER, MB100 + 1) }),
        ]),
      );
      expect(big.code).toBe('VALIDATION_FAILED');
      expect(big.message).toBe('영상이 너무 커요. 100MB 이하로 골라 주세요.');
      expect(
        (
          await service.replaceMine(USER, [
            await video({ videoPath: uploadedVideo(USER, MB100) }),
          ])
        )[0].videoUrl,
      ).not.toBeNull();
      const wrongType = await failureOf(
        service.replaceMine(OTHER, [
          await video({
            videoPath: uploadedVideo(OTHER, 1000, 'video/quicktime'),
            mediaPath: await uploaded(OTHER),
            thumbnailPath: await uploaded(OTHER),
          }),
        ]),
      );
      expect(wrongType.code).toBe('VALIDATION_FAILED');
    });

    it('rejects a video file on a photo post', async () => {
      const error = await failureOf(
        service.replaceMine(USER, [
          { ...(await gallery()), videoPath: uploadedVideo() },
        ]),
      );
      expect(error.code).toBe('VALIDATION_FAILED');
    });

    it('defaults mediaPath to the poster for a video post', async () => {
      const poster = await uploaded();
      const [saved] = await service.replaceMine(USER, [
        {
          source: 'GALLERY',
          kind: 'VIDEO',
          thumbnailPath: poster,
          videoPath: uploadedVideo(),
          durationSec: 5,
          caption: '영상',
        },
      ]);
      expect(repo.rows[0].mediaPath).toBe(poster);
      expect(saved.mediaUrl).toBe(storage.publicUrl(poster));
    });

    it('removes the video file of a dropped gallery video post after saving', async () => {
      const keepItem = await video();
      const dropItem = await video();
      const [kept, dropped] = await service.replaceMine(USER, [
        keepItem,
        dropItem,
      ]);
      await service.replaceMine(USER, [{ id: kept.id }]);
      expect(storage.removed).toEqual([
        { bucket: 'portfolio', paths: [dropItem.videoPath] },
      ]);
      expect(dropped.id).not.toBe(kept.id);
      // 남은 게시물의 영상은 지우지 않는다.
      expect(storage.removed.flatMap((r) => r.paths)).not.toContain(
        keepItem.videoPath,
      );
    });

    it('does not remove anything when a photo post is dropped or the save is rejected', async () => {
      const [photo] = await service.replaceMine(USER, [await gallery()]);
      await service.replaceMine(USER, []);
      expect(photo.id).toBeDefined();
      const [vid] = await service.replaceMine(USER, [await video()]);
      await failureOf(
        service.replaceMine(USER, [
          { id: vid.id },
          await video({ durationSec: 99 }),
        ]),
      );
      await failureOf(service.replaceMine(USER, [{ id: randomUUID() }]));
      expect(storage.removed).toEqual([]);
    });

    it('keeps the file when a dropped post video path is saved again as a new post', async () => {
      const item = await video();
      await service.replaceMine(USER, [item]);
      await service.replaceMine(USER, [item]);
      expect(storage.removed).toEqual([]);
    });

    it('still saves and only warns with the post id when removing the video file fails', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const [first] = await service.replaceMine(USER, [await video()]);
      storage.remove = () => Promise.reject(new Error('storage down'));
      const saved = await service.replaceMine(USER, []);
      expect(saved).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0][0]);
      expect(line).toContain(first.id);
      expect(line).not.toContain('featured-videos');
      warn.mockRestore();
    });

    it('marks a post with hidden_at under review for its owner and drops it from cards and the first post copy', async () => {
      const [first, second] = await service.replaceMine(USER, [
        await video(),
        await gallery('둘째'),
      ]);
      const row = repo.rows.find((r) => r.id === first.id);
      if (!row) throw new Error('row');
      row.hiddenAt = clock.now();

      const mine = await service.listMine(USER);
      expect(mine.map((p) => [p.id, p.underReview])).toEqual([
        [first.id, true],
        [second.id, false],
      ]);
      const cards = (await service.listForCreators([USER])).get(USER) ?? [];
      expect(cards.map((p) => p.id)).toEqual([second.id]);
      expect(cards.every((p) => !p.underReview)).toBe(true);
      const copy = await service.getFirstPostCopy(USER);
      expect(copy?.headline).toBe('둘째');
    });
  });
});
