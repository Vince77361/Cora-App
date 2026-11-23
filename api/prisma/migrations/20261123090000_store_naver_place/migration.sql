-- AlterTable
-- 열 추가만 한다(DROP 없음). 새 테이블이 아니라 RLS 변경도 없다.
ALTER TABLE "stores" ADD COLUMN "address" TEXT,
ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION,
ADD COLUMN "naver_place_key" TEXT,
ADD COLUMN "naver_filled_fields" TEXT[] NOT NULL DEFAULT ARRAY[]::text[];

-- CreateIndex
-- 공개된 가게끼리만 유일하다. 등록 중 가게는 같은 키를 여럿 가질 수 있어, 버려진 등록 중 가게가 진짜 사장님을 막지 않는다.
-- Prisma 모델로는 부분 인덱스를 적을 수 없어 스키마 밖에서 관리한다(migrate dev가 DROP을 제안하면 지운다).
CREATE UNIQUE INDEX "stores_naver_place_key_published_key" ON "stores" ("naver_place_key")
  WHERE "naver_place_key" IS NOT NULL AND "status" = 'PUBLISHED' AND "deleted_at" IS NULL;
