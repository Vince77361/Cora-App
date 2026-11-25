-- AlterTable
-- 열 추가와 NOT NULL 해제뿐이다(DROP 없음). 기존 행은 nationwide = false이고 시·도가 있어 아래 제약을 만족한다.
ALTER TABLE "creator_profiles" ADD COLUMN "nationwide" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "creator_profiles" ADD COLUMN "bio" TEXT;
ALTER TABLE "creator_profiles" ADD COLUMN "naver_blog_id" TEXT;
ALTER TABLE "creator_profiles" ALTER COLUMN "region_sido" DROP NOT NULL;

-- 전국이면 시·도·구·군이 모두 비고, 아니면 시·도가 있어야 한다(Prisma 스키마로 적을 수 없는 제약).
-- 되돌릴 때는 전국 행이 없을 때만 region_sido에 NOT NULL을 다시 걸 수 있다.
ALTER TABLE "creator_profiles" ADD CONSTRAINT "creator_profiles_region_check" CHECK (
    (nationwide AND region_sido IS NULL AND region_sigungu IS NULL)
    OR (NOT nationwide AND region_sido IS NOT NULL)
);
