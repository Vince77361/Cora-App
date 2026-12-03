-- 대표 게시물 영상·신고 숨김 칸과 릴스 본 기록 표. 더하기만 한다.

-- 신고 대상과 사유 값을 더한다(IF NOT EXISTS라 다시 돌려도 안전하다). 같은 마이그레이션에서 새 값을 쓰지 않는다(트랜잭션 안에서는 새 enum 값을 쓸 수 없다).
ALTER TYPE "report_target_kind" ADD VALUE IF NOT EXISTS 'FEATURED_POST';
ALTER TYPE "report_reason" ADD VALUE IF NOT EXISTS 'COPYRIGHT';
ALTER TYPE "report_reason" ADD VALUE IF NOT EXISTS 'INAPPROPRIATE_CONTENT';

-- video_path는 영상 파일(버킷 portfolio), hidden_at은 신고 세 명으로 숨긴 시각이다.
ALTER TABLE "featured_posts"
  ADD COLUMN "video_path"   TEXT,
  ADD COLUMN "duration_sec" INTEGER,
  ADD COLUMN "hidden_at"    TIMESTAMPTZ(3);

-- 영상 파일은 영상 게시물만, 길이는 1~60초만 갖는다.
ALTER TABLE "featured_posts"
  ADD CONSTRAINT "featured_posts_video_path_kind_check"
    CHECK ("video_path" IS NULL OR "kind" = 'VIDEO'),
  ADD CONSTRAINT "featured_posts_duration_sec_check"
    CHECK ("duration_sec" IS NULL OR "duration_sec" BETWEEN 1 AND 60);

-- 광고주가 릴스에서 본 글. 한 바퀴(cycle)에 같은 글은 한 번만 쌓는다.
CREATE TABLE "feed_views" (
  "id"        UUID NOT NULL,
  "viewer_id" UUID NOT NULL,
  "post_id"   UUID NOT NULL,
  "cycle"     INTEGER NOT NULL,
  "viewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "feed_views_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feed_views_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "feed_views_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "featured_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "feed_views_viewer_id_post_id_cycle_key"
  ON "feed_views" ("viewer_id", "post_id", "cycle");

-- 광고주별 릴스의 현재 바퀴 번호.
CREATE TABLE "feed_states" (
  "id"         UUID NOT NULL,
  "viewer_id"  UUID NOT NULL,
  "cycle"      INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "feed_states_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feed_states_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "feed_states_viewer_id_key" ON "feed_states" ("viewer_id");

ALTER TABLE "feed_views" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feed_states" ENABLE ROW LEVEL SECURITY;
