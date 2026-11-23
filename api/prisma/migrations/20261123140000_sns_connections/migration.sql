-- CreateEnum
CREATE TYPE "sns_platform" AS ENUM ('INSTAGRAM', 'NAVER_BLOG', 'TIKTOK', 'THREADS', 'YOUTUBE', 'TISTORY');

-- CreateEnum
CREATE TYPE "sns_connection_status" AS ENUM ('ACTIVE', 'NEEDS_RECONNECT', 'REVOKED');

-- AlterTable
-- 열 추가만 한다(DROP 없음). 모두 null 허용이라 옛 행은 그대로 읽힌다. content_format 타입은 건드리지 않는다.
ALTER TABLE "collaborations" ADD COLUMN "platform" "sns_platform",
ADD COLUMN "post_key" TEXT;

-- AlterTable
ALTER TABLE "view_snapshots" ADD COLUMN "metrics" JSONB;

-- CreateTable
CREATE TABLE "sns_connections" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "platform" "sns_platform" NOT NULL,
    "external_account_id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "access_token_enc" TEXT,
    "refresh_token_enc" TEXT,
    "access_expires_at" TIMESTAMPTZ(3),
    "refresh_expires_at" TIMESTAMPTZ(3),
    "status" "sns_connection_status" NOT NULL DEFAULT 'ACTIVE',
    "last_read_at" TIMESTAMPTZ(3),
    "last_error_code" TEXT,
    "consented_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sns_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sns_data_deletion_requests" (
    "id" UUID NOT NULL,
    "platform" "sns_platform" NOT NULL,
    "external_account_id" TEXT NOT NULL,
    "confirmation_code" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sns_data_deletion_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sns_connections_creator_id_platform_key" ON "sns_connections"("creator_id", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "sns_connections_platform_external_account_id_key" ON "sns_connections"("platform", "external_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "sns_data_deletion_requests_confirmation_code_key" ON "sns_data_deletion_requests"("confirmation_code");

-- CreateIndex
-- 유일 인덱스가 아니다: 같은 게시물을 다른 협업에 다시 쓰는 것을 막는 규칙은 2단계가 정한다.
CREATE INDEX "collaborations_platform_post_key_idx" ON "collaborations"("platform", "post_key");

-- AddForeignKey
ALTER TABLE "sns_connections" ADD CONSTRAINT "sns_connections_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "sns_connections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sns_data_deletion_requests" ENABLE ROW LEVEL SECURITY;
