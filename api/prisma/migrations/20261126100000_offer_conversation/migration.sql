-- 제안 단계 대화방·제안 읽음·예약 안내(설계 2026-11-25 5.6, 6장, 7.2).
-- 열·제약·enum 값을 더하거나 푸는 것뿐이다. 기존 행은 모두 협업 방이라 새 CHECK를 그대로 만족한다.
-- 되돌리기: 오퍼 방(collaboration_id가 null인 행)이 생긴 뒤에는 collaboration_id를 다시 NOT NULL로 만들 수 없다.
-- 그때는 스키마가 아니라 기능을 끈다(설계 5.6).

-- 방의 주인을 "협업 또는 오퍼"로 넓힌다. 협업 쪽 UNIQUE는 그대로 둔다(협업 하나에 방 하나).
ALTER TABLE "conversations" ALTER COLUMN "collaboration_id" DROP NOT NULL;
ALTER TABLE "conversations" ADD COLUMN "offer_id" UUID;

-- 오퍼 하나에 방 하나. "대화하기"(옛 오퍼의 방 만들기)가 이 유일성에 기대 멱등이 된다.
CREATE UNIQUE INDEX "conversations_offer_id_key" ON "conversations"("offer_id");

-- 삭제 동작은 협업 쪽 외래 키와 같게 둔다(Prisma 스키마와 맞춘다).
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 주인 없는 방은 권한을 판단할 근거가 없으므로 DB가 막는다. Prisma 스키마로 표현할 수 없어 CHECK로 둔다.
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_owner" CHECK ("collaboration_id" IS NOT NULL OR "offer_id" IS NOT NULL);

-- 협업 없이 끝난 제안의 방을 닫는 이유(OFFER_ENDED)를 더한다.
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_closed_reason";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_closed_reason" CHECK ("closed_reason" IS NULL OR "closed_reason" IN ('BLOCKED', 'OFFER_ENDED'));

-- 오퍼 방에서 차단하면 열린 제안도 끝낸다. 값 추가만 하고 이 마이그레이션 안에서는 쓰지 않는다(같은 트랜잭션에서 쓸 수 없음).
ALTER TYPE "offer_end_reason" ADD VALUE 'BLOCKED';

-- 받는 쪽이 본 최신 판본과 그 시각. 판본 행은 고칠 수 없어 오퍼에 둔다(공통 7장). 기존 오퍼는 null(본 기록 없음)이다.
ALTER TABLE "offers" ADD COLUMN "seen_version" INTEGER, ADD COLUMN "seen_at" TIMESTAMPTZ(3);

-- 예약이 필요한 가게인지. 기존 가게는 false(안내 없음)로 시작한다.
ALTER TABLE "stores" ADD COLUMN "reservation_required" BOOLEAN NOT NULL DEFAULT false;
