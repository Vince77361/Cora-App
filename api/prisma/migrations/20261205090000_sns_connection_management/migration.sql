-- SNS 성과 트래킹 2단계: 연결 관리.
-- 1) 형식 두 개. 값 추가만이라 옛 행은 그대로다. 같은 마이그레이션 안에서 새 값을 쓰지 않는다.
ALTER TYPE "content_format" ADD VALUE IF NOT EXISTS 'TIKTOK_VIDEO';
ALTER TYPE "content_format" ADD VALUE IF NOT EXISTS 'THREADS_POST';

-- 2) 계정 유일을 해제·삭제되지 않은 행으로 좁힌다. 해제된 계정을 다른 크리에이터가 다시 연결할 수 있어야 한다.
-- Prisma 스키마의 @@unique는 지우고, 부분 인덱스는 Prisma 밖에 둔다.
DROP INDEX IF EXISTS "sns_connections_platform_external_account_id_key";
CREATE UNIQUE INDEX "sns_connections_live_account_key"
  ON "sns_connections" ("platform", "external_account_id")
  WHERE "status" <> 'REVOKED' AND "deleted_at" IS NULL;

-- 3) 같은 게시물 재사용 금지. 틱톡·스레드에는 기존 행이 없어 위반 없이 만들어진다.
CREATE UNIQUE INDEX "collaborations_sns_post_key"
  ON "collaborations" ("platform", "post_key")
  WHERE "platform" IN ('TIKTOK', 'THREADS') AND "post_key" IS NOT NULL AND "deleted_at" IS NULL;
