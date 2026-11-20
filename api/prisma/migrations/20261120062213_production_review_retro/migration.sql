-- CreateEnum
CREATE TYPE "draft_status" AS ENUM ('UPLOADING', 'SUBMITTED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "draft_piece_kind" AS ENUM ('VIDEO', 'IMAGES', 'BLOG');

-- CreateEnum
CREATE TYPE "comment_position_kind" AS ENUM ('SECOND', 'IMAGE', 'BODY');

-- CreateEnum
CREATE TYPE "keep_kind" AS ENUM ('COMPLETED', 'DROPPED');

-- CreateEnum
CREATE TYPE "keep_drop_reason" AS ENUM ('SCHEDULE', 'BUDGET', 'DIRECTION', 'OTHER', 'ENDED_BY_OTHER', 'CANCELLED_IN_PROGRESS', 'MISSED_DEADLINE', 'HALTED_REFUND');

-- CreateEnum
CREATE TYPE "retro_chip" AS ENUM ('FREEDOM', 'FAST_FEEDBACK', 'ACCURATE_INFO', 'PAYMENT_PROMISE', 'DELIVERY', 'TRIAL_PERIOD', 'REVISION_COUNT', 'CREATOR_RESPONSE_SPEED', 'QUALITY', 'ON_SCHEDULE', 'COMMUNICATION', 'UNDERSTANDING', 'SCHEDULE', 'REVISION_PROCESS', 'COMMISSIONER_RESPONSE_SPEED', 'TERMS');

-- CreateTable
CREATE TABLE "production_guides" (
    "id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "terms_version" INTEGER NOT NULL,
    "brand_decides" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "creator_decides" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scenes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "shared_scenes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "draft_saved_at" TIMESTAMPTZ(3),
    "shared_at" TIMESTAMPTZ(3),
    "share_count" INTEGER NOT NULL DEFAULT 0,
    "revision_requested_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "production_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_versions" (
    "id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "draft_status" NOT NULL,
    "submitted_at" TIMESTAMPTZ(3),
    "files_purged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "draft_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_pieces" (
    "id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "piece_index" INTEGER NOT NULL,
    "kind" "draft_piece_kind" NOT NULL,
    "body_text" TEXT,
    "duration_sec" INTEGER,
    "file_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "draft_pieces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_files" (
    "id" UUID NOT NULL,
    "draft_piece_id" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "path" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "draft_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_comments" (
    "id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "piece_index" INTEGER NOT NULL,
    "author_id" UUID NOT NULL,
    "position_kind" "comment_position_kind" NOT NULL,
    "position" INTEGER,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "draft_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_approvals" (
    "id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "creator_ad_confirmed_at" TIMESTAMPTZ(3),
    "brand_ad_confirmed_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_file_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_brand_activity_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "draft_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retrospectives" (
    "id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "good_points" "retro_chip"[] DEFAULT ARRAY[]::"retro_chip"[],
    "change_points" "retro_chip"[] DEFAULT ARRAY[]::"retro_chip"[],
    "next_available_from" DATE,
    "next_hope_fee" INTEGER,
    "want_again" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "retrospectives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keep_entries" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "counterpart_id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "kind" "keep_kind" NOT NULL,
    "drop_reason" "keep_drop_reason",
    "available_from" DATE,
    "hope_fee" INTEGER,
    "want_again" BOOLEAN,
    "ended_at" TIMESTAMPTZ(3) NOT NULL,
    "greeting_day" DATE,
    "greetings_on_day" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "keep_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "production_guides_collaboration_id_key" ON "production_guides"("collaboration_id");

-- CreateIndex
CREATE INDEX "draft_versions_collaboration_id_idx" ON "draft_versions"("collaboration_id");

-- CreateIndex
CREATE INDEX "draft_pieces_collaboration_id_idx" ON "draft_pieces"("collaboration_id");

-- CreateIndex
CREATE UNIQUE INDEX "draft_pieces_draft_version_id_piece_index_key" ON "draft_pieces"("draft_version_id", "piece_index");

-- CreateIndex
CREATE UNIQUE INDEX "draft_files_path_key" ON "draft_files"("path");

-- CreateIndex
CREATE INDEX "draft_files_draft_piece_id_idx" ON "draft_files"("draft_piece_id");

-- CreateIndex
CREATE INDEX "draft_comments_draft_version_id_idx" ON "draft_comments"("draft_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "draft_approvals_draft_version_id_key" ON "draft_approvals"("draft_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "retrospectives_collaboration_id_author_id_key" ON "retrospectives"("collaboration_id", "author_id");

-- CreateIndex
CREATE INDEX "keep_entries_counterpart_id_idx" ON "keep_entries"("counterpart_id");

-- CreateIndex
CREATE INDEX "keep_entries_collaboration_id_idx" ON "keep_entries"("collaboration_id");

-- CreateIndex
CREATE UNIQUE INDEX "keep_entries_owner_id_collaboration_id_key" ON "keep_entries"("owner_id", "collaboration_id");

-- AddForeignKey
ALTER TABLE "production_guides" ADD CONSTRAINT "production_guides_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_versions" ADD CONSTRAINT "draft_versions_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_pieces" ADD CONSTRAINT "draft_pieces_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "draft_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_pieces" ADD CONSTRAINT "draft_pieces_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_files" ADD CONSTRAINT "draft_files_draft_piece_id_fkey" FOREIGN KEY ("draft_piece_id") REFERENCES "draft_pieces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_comments" ADD CONSTRAINT "draft_comments_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "draft_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_comments" ADD CONSTRAINT "draft_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_approvals" ADD CONSTRAINT "draft_approvals_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "draft_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retrospectives" ADD CONSTRAINT "retrospectives_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retrospectives" ADD CONSTRAINT "retrospectives_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keep_entries" ADD CONSTRAINT "keep_entries_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keep_entries" ADD CONSTRAINT "keep_entries_counterpart_id_fkey" FOREIGN KEY ("counterpart_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keep_entries" ADD CONSTRAINT "keep_entries_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "production_guides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "draft_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "draft_pieces" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "draft_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "draft_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "draft_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "retrospectives" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "keep_entries" ENABLE ROW LEVEL SECURITY;

-- 아래는 Prisma 스키마로 적을 수 없는 제약이라 직접 SQL로 둔다.

-- 판본 번호는 올리다 그만둔(ABANDONED) 판본을 빼고 협업마다 유일하다. 그만둔 번호는 다시 쓸 수 있다.
CREATE UNIQUE INDEX "draft_versions_live_version_key"
  ON "draft_versions" ("collaboration_id", "version")
  WHERE "status" <> 'ABANDONED';

-- 올리는 중인 판본은 협업마다 하나뿐이다. 완료 요청이나 새 판본 시작이 동시에 와도 하나만 남는다.
CREATE UNIQUE INDEX "draft_versions_one_uploading_key"
  ON "draft_versions" ("collaboration_id")
  WHERE "status" = 'UPLOADING';

-- 파일 번호는 한 협업 안에서 유일하다. 제출을 마치기 전에는 비어 있어 여럿이 비어 있어도 된다.
CREATE UNIQUE INDEX "draft_pieces_file_code_key"
  ON "draft_pieces" ("collaboration_id", "file_code")
  WHERE "file_code" IS NOT NULL;

-- 파일 번호는 영문 대문자 하나(헷갈리는 I, O 제외)와 숫자 두 자리다.
ALTER TABLE "draft_pieces" ADD CONSTRAINT "draft_pieces_file_code_format"
  CHECK ("file_code" IS NULL OR "file_code" ~ '^[A-HJ-NP-Z][0-9]{2}$');

ALTER TABLE "draft_pieces" ADD CONSTRAINT "draft_pieces_piece_index_range"
  CHECK ("piece_index" BETWEEN 1 AND 3);

ALTER TABLE "draft_versions" ADD CONSTRAINT "draft_versions_version_positive"
  CHECK ("version" >= 1);

-- 영상은 1개, 사진은 1~10번이라 번호는 1~10이다.
ALTER TABLE "draft_files" ADD CONSTRAINT "draft_files_ordinal_range"
  CHECK ("ordinal" BETWEEN 1 AND 10);

ALTER TABLE "production_guides" ADD CONSTRAINT "production_guides_share_count_nonnegative"
  CHECK ("share_count" >= 0);
