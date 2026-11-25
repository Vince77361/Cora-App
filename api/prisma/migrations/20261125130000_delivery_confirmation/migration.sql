-- AlterEnum
-- 값 추가만 한다(DROP 없음). 같은 마이그레이션 안에서는 이 값을 쓰지 않는다.
ALTER TYPE "notification_kind" ADD VALUE 'DELIVERY_CONFIRM_REQUESTED';
ALTER TYPE "notification_kind" ADD VALUE 'DELIVERY_CONFIRMED';

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('PENDING', 'CONFIRMED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "delivery_dispute_reason" AS ENUM ('LINK_BROKEN', 'NOT_AS_AGREED', 'POST_REMOVED', 'OTHER');

-- AlterTable
-- null 허용 열 추가만 한다. null인 판본(옛 판본)은 결제 후 14일 규칙을 쓴다.
ALTER TABLE "offer_versions" ADD COLUMN "delivery_due_date" DATE;

-- CreateTable
CREATE TABLE "delivery_confirmations" (
    "id" UUID NOT NULL,
    "collaboration_id" UUID NOT NULL,
    "status" "delivery_status" NOT NULL DEFAULT 'PENDING',
    "confirm_due_at" TIMESTAMPTZ(3) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "confirmed_by" "settlement_confirmer",
    "dispute_reason" "delivery_dispute_reason",
    "dispute_note" TEXT,
    "disputed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "delivery_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_confirmations_collaboration_id_key" ON "delivery_confirmations"("collaboration_id");

-- AddForeignKey
ALTER TABLE "delivery_confirmations" ADD CONSTRAINT "delivery_confirmations_collaboration_id_fkey" FOREIGN KEY ("collaboration_id") REFERENCES "collaborations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 이의 메모는 200자 이하(설계 4.2). Prisma 스키마로 표현할 수 없어 CHECK로 DB에서 지킨다.
ALTER TABLE "delivery_confirmations" ADD CONSTRAINT "delivery_confirmations_dispute_note_length_check" CHECK (char_length("dispute_note") <= 200);

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "delivery_confirmations" ENABLE ROW LEVEL SECURITY;
