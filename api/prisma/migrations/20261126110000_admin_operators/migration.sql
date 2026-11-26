-- 관리자 웹 운영자 계정·세션과 감사 기록의 운영자 칸(설계 2026-11-25 관리자 웹 3.2~3.4, 5.1).
-- 새 enum·새 테이블·null 허용 열 추가뿐이다(additive). 기존 감사 기록은 operator_id가 null(CLI 실행)로 남는다.

-- CreateEnum
CREATE TYPE "operator_role" AS ENUM ('VIEWER', 'OPERATOR', 'ADMIN');

-- AlterTable
ALTER TABLE "ops_audit_logs" ADD COLUMN "operator_id" UUID;

-- CreateTable
CREATE TABLE "operators" (
    "id" UUID NOT NULL,
    "login" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "role" "operator_role" NOT NULL,
    "password_hash" TEXT,
    "totp_secret_sealed" TEXT,
    "totp_last_step" BIGINT,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "setup_token_hash" TEXT,
    "setup_expires_at" TIMESTAMPTZ(3),
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operator_sessions" (
    "id" UUID NOT NULL,
    "operator_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "ip" TEXT NOT NULL,

    CONSTRAINT "operator_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "operators_login_key" ON "operators"("login");

-- CreateIndex
CREATE UNIQUE INDEX "operator_sessions_token_hash_key" ON "operator_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "operator_sessions_operator_id_idx" ON "operator_sessions"("operator_id");

-- CreateIndex
CREATE INDEX "ops_audit_logs_operator_id_idx" ON "ops_audit_logs"("operator_id");

-- AddForeignKey
-- 감사 기록이 가리키는 운영자는 지울 수 없다(운영자는 지우지 않고 disabled_at으로 끈다).
ALTER TABLE "ops_audit_logs" ADD CONSTRAINT "ops_audit_logs_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_sessions" ADD CONSTRAINT "operator_sessions_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 아이디는 소문자로만 저장한다. 대소문자만 다른 두 계정이 UNIQUE를 지나 생기지 않게 DB가 막는다.
-- Prisma 스키마로 표현할 수 없어 CHECK로 둔다.
ALTER TABLE "operators" ADD CONSTRAINT "operators_login_lowercase" CHECK ("login" = lower("login"));

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 운영자 데이터는 NestJS API로만 읽고 쓴다.
ALTER TABLE "operators" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operator_sessions" ENABLE ROW LEVEL SECURITY;
