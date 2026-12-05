-- 약관·개인정보 동의 기록(Task 23). 더하기만 하는 기록이라 고치거나 지우는 길을 만들지 않는다.
-- CreateEnum
CREATE TYPE "consent_kind" AS ENUM ('TERMS', 'PRIVACY', 'AGE_14');

-- CreateEnum
CREATE TYPE "consent_via" AS ENUM ('SIGN_IN_NOTICE', 'CONSENT_SCREEN');

-- CreateTable
CREATE TABLE "user_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "consent_kind" NOT NULL,
    "version" TEXT NOT NULL,
    "via" "consent_via" NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_consents_user_id_kind_version_key" ON "user_consents"("user_id", "kind", "version");

-- AddForeignKey
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "user_consents" ENABLE ROW LEVEL SECURITY;
