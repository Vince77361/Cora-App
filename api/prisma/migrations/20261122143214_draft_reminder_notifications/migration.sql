-- AlterEnum
-- 값 추가만 한다(DROP 없음).
ALTER TYPE "notification_kind" ADD VALUE 'DRAFT_DUE_REMINDER';
ALTER TYPE "notification_kind" ADD VALUE 'DRAFT_BRAND_REMINDER';
