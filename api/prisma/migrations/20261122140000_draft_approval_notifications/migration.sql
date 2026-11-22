-- AlterEnum
-- 값 추가만 한다(DROP 없음).
ALTER TYPE "notification_kind" ADD VALUE 'DRAFT_APPROVED';
ALTER TYPE "notification_kind" ADD VALUE 'DRAFT_EXTRA_ALLOWED';
