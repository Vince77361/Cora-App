import { BlogImportRepository } from '../../src/matching/blog-import/blog-import.repository';
import { FeaturedPostsRepository } from '../../src/accounts/creators/featured-posts.repository';
import { OpsRepository } from '../../src/admin/ops/ops.repository';
import type { PrismaService } from '../../src/core/prisma/prisma.service';
import { prisma } from './setup-db';

const CREATOR = '99999999-9999-4999-8999-999999999991';
const BLOG = 'min_closet';
const POST_URL = `https://blog.naver.com/${BLOG}/224000000002`;
const AT = new Date('2026-11-26T03:00:00.000Z');

const asService = prisma as unknown as PrismaService;

beforeEach(async () => {
  await prisma.user.create({ data: { id: CREATOR, role: 'CREATOR' } });
  await prisma.creatorProfile.create({
    data: {
      userId: CREATOR,
      displayName: '민지',
      regionSido: '서울특별시',
      naverBlogId: BLOG,
    },
  });
});

describe('blog rss import schema', () => {
  it('stores NAVER_BLOG source and source_url', async () => {
    const posts = new FeaturedPostsRepository(asService);
    const saved = await posts.replace(
      CREATOR,
      [
        {
          draft: {
            source: 'NAVER_BLOG',
            kind: 'PHOTO',
            mediaPath: `featured-posts/${CREATOR}/a.png`,
            thumbnailPath: null,
            caption: '성수 카페 후기',
            instagramMediaId: null,
            sourceUrl: POST_URL,
            videoPath: null,
            durationSec: null,
          },
        },
      ],
      AT,
    );
    expect(saved).toHaveLength(1);
    expect(saved?.[0]).toMatchObject({
      source: 'NAVER_BLOG',
      sourceUrl: POST_URL,
    });

    // 확인 코드는 처음 한 번만 쓰이고, 아이디·코드가 맞을 때만 확인 시각이 들어간다.
    const blog = new BlogImportRepository(asService);
    await blog.saveCodeIfMissing(CREATOR, BLOG, 'CORA-AB23CD');
    await blog.saveCodeIfMissing(CREATOR, BLOG, 'CORA-ZZZZZZ');
    expect(await posts.findVerifiedBlogId(CREATOR)).toBeNull();
    expect(
      await blog.markVerified(CREATOR, 'other_blog', 'CORA-AB23CD', AT),
    ).toBe(false);
    expect(await blog.markVerified(CREATOR, BLOG, 'CORA-ZZZZZZ', AT)).toBe(
      false,
    );
    expect(await blog.markVerified(CREATOR, BLOG, 'CORA-AB23CD', AT)).toBe(
      true,
    );
    expect(await blog.findState(CREATOR)).toEqual({
      naverBlogId: BLOG,
      naverBlogVerifyCode: 'CORA-AB23CD',
      naverBlogVerifiedAt: AT,
    });
    expect(await posts.findVerifiedBlogId(CREATOR)).toBe(BLOG);

    // 운영 명령이 블로그 아이디를 지우면 확인 열도 함께 지운다.
    const ops = new OpsRepository(asService);
    await ops.transaction((tx) => ops.clearCreatorText(CREATOR, 'blog', tx));
    expect(await blog.findState(CREATOR)).toEqual({
      naverBlogId: null,
      naverBlogVerifyCode: null,
      naverBlogVerifiedAt: null,
    });
    expect(await posts.findVerifiedBlogId(CREATOR)).toBeNull();
  });

  it('keeps existing rows valid after the migration', async () => {
    // 마이그레이션 전 모양의 행(새 열을 채우지 않음)은 새 열이 모두 null이다.
    const post = await prisma.featuredPost.create({
      data: {
        creatorId: CREATOR,
        position: 1,
        source: 'GALLERY',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${CREATOR}/b.jpg`,
        caption: '한 줄',
      },
    });
    expect(post.sourceUrl).toBeNull();
    const profile = await prisma.creatorProfile.findUnique({
      where: { userId: CREATOR },
    });
    expect(profile).toMatchObject({
      naverBlogId: BLOG,
      naverBlogVerifyCode: null,
      naverBlogVerifiedAt: null,
    });
    // 옛 출처 값도 그대로 저장된다.
    await prisma.featuredPost.create({
      data: {
        creatorId: CREATOR,
        position: 2,
        source: 'INSTAGRAM',
        kind: 'PHOTO',
        mediaPath: `featured-posts/${CREATOR}/c.jpg`,
        instagramMediaId: 'p1',
      },
    });
    expect(
      await prisma.featuredPost.count({ where: { creatorId: CREATOR } }),
    ).toBe(2);
  });
});
