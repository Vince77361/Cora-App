-- 회원 탈퇴 진행 기록(Task 25)과 대화방 닫힘 사유 USER_DELETED.
-- CreateEnum
CREATE TYPE "account_deletion_status" AS ENUM ('REQUESTED', 'CLEANED', 'DONE', 'BLOCKED');

-- CreateTable
CREATE TABLE "account_deletions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "account_deletion_status" NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "done_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "account_deletions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_deletions_user_id_key" ON "account_deletions"("user_id");

-- AddForeignKey
ALTER TABLE "account_deletions" ADD CONSTRAINT "account_deletions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 탈퇴한 사용자와의 대화방은 읽기만 되는 닫힌 방이 된다. 닫힌 사유에 USER_DELETED를 더한다.
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_closed_reason";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_closed_reason" CHECK ("closed_reason" IS NULL OR "closed_reason" IN ('BLOCKED', 'OFFER_ENDED', 'USER_DELETED'));

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "account_deletions" ENABLE ROW LEVEL SECURITY;
