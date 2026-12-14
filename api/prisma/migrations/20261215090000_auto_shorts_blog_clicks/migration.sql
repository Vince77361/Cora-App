-- 쇼츠 조회수 자동 읽기·블로그 추적 링크 클릭 수당: 채널 묶기·추적 링크·클릭 표, 게시 확인 칸, 게시물 중복 인덱스 확장(설계 2026-12-14).
-- 직접 SQL에 스키마 이름을 붙이지 않는다(시험은 cora_test, 앱은 public에서 같은 파일을 쓴다).

-- AlterTable
ALTER TABLE "collaborations" ADD COLUMN     "tracking_link_found" BOOLEAN;

-- CreateTable
CREATE TABLE "creator_channel_bindings" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "platform" "sns_platform" NOT NULL,
    "external_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "creator_channel_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracking_links" (
    "id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "destination_url" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tracking_clicks" (
    "id" UUID NOT NULL,
    "tracking_link_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tracking_links_collaboration_id_key" ON "tracking_links"("collaboration_id");

-- CreateIndex
CREATE UNIQUE INDEX "tracking_links_code_key" ON "tracking_links"("code");

-- CreateIndex
CREATE UNIQUE INDEX "tracking_clicks_tracking_link_id_day_fingerprint_key" ON "tracking_clicks"("tracking_link_id", "day", "fingerprint");

-- AddForeignKey
ALTER TABLE "creator_channel_bindings" ADD CONSTRAINT "creator_channel_bindings_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_links" ADD CONSTRAINT "tracking_links_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tracking_clicks" ADD CONSTRAINT "tracking_clicks_tracking_link_id_fkey" FOREIGN KEY ("tracking_link_id") REFERENCES "tracking_links"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 채널 묶기의 부분 유일 인덱스. 삭제한(deleted_at) 묶음은 다시 묶을 수 있어야 하므로 살아 있는 행에만 건다.
-- Prisma 밖의 인덱스다. 다음 migrate dev가 이 인덱스를 DROP하는 줄을 만들면 지운다.
-- 같은 채널(platform, external_id)을 두 크리에이터가 묶지 못하게 한다.
CREATE UNIQUE INDEX "creator_channel_bindings_platform_external_id_key"
  ON "creator_channel_bindings" ("platform", "external_id")
  WHERE "deleted_at" IS NULL;
-- 한 크리에이터는 플랫폼마다 채널 하나만 묶는다.
CREATE UNIQUE INDEX "creator_channel_bindings_creator_id_platform_key"
  ON "creator_channel_bindings" ("creator_id", "platform")
  WHERE "deleted_at" IS NULL;

-- 같은 게시물 재사용 금지를 여섯 플랫폼 전부로 넓힌다(유튜브·네이버 블로그·티스토리 추가).
--    개발 DB에 YOUTUBE·NAVER_BLOG·TISTORY의 (platform, post_key) 중복이 있으면 이 줄이 실패하므로
--    개발 DB에 적용하기 전에 읽기 쿼리로 먼저 센다(0건이 예상). 이름은 그대로 두고 정의만 바꾼다.
--    Prisma 밖의 부분 인덱스다. 다음 migrate dev가 이 인덱스를 DROP하는 줄을 만들면 지운다.
DROP INDEX IF EXISTS "collaborations_sns_post_key";
CREATE UNIQUE INDEX "collaborations_sns_post_key"
  ON "collaborations" ("platform", "post_key")
  WHERE "platform" IN ('INSTAGRAM', 'TIKTOK', 'THREADS', 'YOUTUBE', 'NAVER_BLOG', 'TISTORY') AND "post_key" IS NOT NULL AND "deleted_at" IS NULL;

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "creator_channel_bindings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tracking_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tracking_clicks" ENABLE ROW LEVEL SECURITY;
