-- 크리에이터의 자유 꼬리표와 작업 재개일. 새 테이블이 없어 RLS는 그대로다.
ALTER TABLE "creator_profiles" ADD COLUMN "custom_tags" TEXT[] NOT NULL DEFAULT '{}',
ADD COLUMN "available_from" DATE;
