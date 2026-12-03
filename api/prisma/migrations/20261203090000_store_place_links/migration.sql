-- 게시글의 장소와 가게를 맞추는 연결 표. 더하기만 한다.
CREATE TYPE "place_link_source" AS ENUM ('NAVER_PLACE', 'KAKAO_PLACE', 'GOOGLE_PLACE', 'INSTAGRAM_LOCATION', 'POST_URL');
CREATE TYPE "place_match_method" AS ENUM ('OWNER_LINK', 'SCORE_AUTO', 'CONFIRM_CARD', 'OPERATOR');
CREATE TYPE "place_link_status" AS ENUM ('LINKED', 'PENDING', 'REJECTED', 'REVOKED');

CREATE TABLE "store_place_links" (
  "id"           UUID NOT NULL DEFAULT gen_random_uuid(),
  "store_id"     UUID NOT NULL,
  "source"       "place_link_source" NOT NULL,
  "external_id"  TEXT NOT NULL,
  "method"       "place_match_method" NOT NULL,
  "status"       "place_link_status" NOT NULL,
  "score"        INTEGER,
  "signals"      JSONB,
  "evidence_url" TEXT,
  "confirmed_by" UUID,
  "confirmed_at" TIMESTAMPTZ(3),
  "created_at"   TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"   TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "store_place_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_place_links_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id"),
  CONSTRAINT "store_place_links_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id"),
  CONSTRAINT "store_place_links_score_check" CHECK ("score" IS NULL OR ("score" BETWEEN 0 AND 100)),
  CONSTRAINT "store_place_links_external_id_check" CHECK (char_length("external_id") BETWEEN 1 AND 500)
);

-- 한 가게와 한 외부 장소의 줄은 하나다. 상태가 바뀌면 그 줄을 고친다.
CREATE UNIQUE INDEX "store_place_links_store_source_external_key"
  ON "store_place_links" ("store_id", "source", "external_id");
-- 한 외부 장소는 동시에 한 가게에만 연결된다. 대기·거절은 여러 가게에 있을 수 있다.
CREATE UNIQUE INDEX "store_place_links_linked_external_key"
  ON "store_place_links" ("source", "external_id") WHERE "status" = 'LINKED';
CREATE INDEX "store_place_links_store_status_idx" ON "store_place_links" ("store_id", "status");

ALTER TABLE "store_place_links" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "stores" ADD COLUMN "place_phone" TEXT;
