-- CreateEnum
CREATE TYPE "offer_kind" AS ENUM ('STANDARD', 'BID');

-- AlterTable
-- 기본값이 있는 열 추가라 이미 있는 오퍼는 모두 STANDARD, 입찰 금액 없음이 된다.
ALTER TABLE "offers" ADD COLUMN     "bid_amount" INTEGER,
ADD COLUMN     "kind" "offer_kind" NOT NULL DEFAULT 'STANDARD';

-- CreateTable
CREATE TABLE "bid_budgets" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bid_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bid_passes" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bid_passes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bid_budgets_store_id_week_start_key" ON "bid_budgets"("store_id", "week_start");

-- CreateIndex
CREATE UNIQUE INDEX "bid_passes_store_id_creator_id_week_start_key" ON "bid_passes"("store_id", "creator_id", "week_start");

-- CreateIndex
CREATE INDEX "offers_store_id_kind_created_at_idx" ON "offers"("store_id", "kind", "created_at");

-- AddForeignKey
ALTER TABLE "bid_budgets" ADD CONSTRAINT "bid_budgets_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_passes" ADD CONSTRAINT "bid_passes_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_passes" ADD CONSTRAINT "bid_passes_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 입찰 금액은 BID일 때만 있고 BID면 꼭 있다. Prisma 스키마로 적을 수 없어 CHECK로 DB에서 지킨다.
ALTER TABLE "offers" ADD CONSTRAINT "offers_bid_amount_check" CHECK (("kind" = 'BID') = ("bid_amount" IS NOT NULL));

-- 새 테이블은 RLS를 켜고 정책은 만들지 않는다. 앱은 데이터를 NestJS API로만 읽고 쓴다.
ALTER TABLE "bid_budgets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bid_passes" ENABLE ROW LEVEL SECURITY;
