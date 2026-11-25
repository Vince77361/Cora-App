import { prisma } from './setup-db';

const CREATOR = '88888888-8888-4888-8888-888888888881';

// CHECK 위반은 Prisma가 코드 있는 오류로 바꾸지 않아, Postgres의 문장에 든 제약 이름으로 가린다.
// 아무 오류나 통과하면 외래 키 오류로도 시험이 통과해 버린다. 따옴표가 \"로 이스케이프되어 있어도 맞게 한다.
const REGION_CHECK =
  /violates check constraint \\?"creator_profiles_region_check\\?"/;

beforeEach(async () => {
  await prisma.user.create({ data: { id: CREATOR, role: 'CREATOR' } });
});

describe('creator_profiles region check', () => {
  it('rejects a nationwide row that has a sido', async () => {
    await expect(
      prisma.creatorProfile.create({
        data: {
          userId: CREATOR,
          displayName: '민지',
          nationwide: true,
          regionSido: '서울특별시',
        },
      }),
    ).rejects.toThrow(REGION_CHECK);
    // 구·군만 남은 전국 행도 거절한다.
    await expect(
      prisma.creatorProfile.create({
        data: {
          userId: CREATOR,
          displayName: '민지',
          nationwide: true,
          regionSigungu: '성동구',
        },
      }),
    ).rejects.toThrow(REGION_CHECK);
  });

  it('rejects a non-nationwide row without a sido', async () => {
    await expect(
      prisma.creatorProfile.create({
        data: { userId: CREATOR, displayName: '민지' },
      }),
    ).rejects.toThrow(REGION_CHECK);
  });

  it('keeps existing rows valid after the migration', async () => {
    // 마이그레이션 전의 행은 시·도만 있고 새 열을 채우지 않는다: 기본값 nationwide = false로 제약을 만족한다.
    const row = await prisma.creatorProfile.create({
      data: {
        userId: CREATOR,
        displayName: '민지',
        regionSido: '서울특별시',
        regionSigungu: '성동구',
      },
    });
    expect(row).toMatchObject({
      nationwide: false,
      regionSido: '서울특별시',
      bio: null,
      naverBlogId: null,
    });
    // 전국 행은 시·도·구·군이 모두 비어 있으면 저장된다.
    await prisma.creatorProfile.update({
      where: { id: row.id },
      data: { nationwide: true, regionSido: null, regionSigungu: null },
    });
    expect(
      await prisma.creatorProfile.findUnique({ where: { id: row.id } }),
    ).toMatchObject({ nationwide: true, regionSido: null });
  });
});
