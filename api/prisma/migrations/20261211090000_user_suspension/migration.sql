-- 운영자가 사용자를 이용 정지하는 표시(P2-7, 공통 모델 19장). null이면 정지되지 않았다.
-- 사유는 users에 두지 않고 ops_audit_logs(--reason)에만 남긴다. 새 테이블이 아니라 열 하나라 RLS 변경은 없다.
ALTER TABLE "users" ADD COLUMN "suspended_at" TIMESTAMPTZ(3);
