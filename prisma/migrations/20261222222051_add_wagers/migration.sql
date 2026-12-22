-- CreateEnum
CREATE TYPE "WagerStatus" AS ENUM ('open', 'matched', 'live', 'settled', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "WagerVisibility" AS ENUM ('private', 'public');

-- CreateTable
CREATE TABLE "wagers" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "visibility" "WagerVisibility" NOT NULL,
    "group_id" UUID,
    "invited_user_id" UUID,
    "gameweek_id" INTEGER NOT NULL,
    "stake" INTEGER NOT NULL,
    "status" "WagerStatus" NOT NULL DEFAULT 'open',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wagers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wager_participants" (
    "wager_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "side" TEXT NOT NULL,
    "fpl_entry_id" INTEGER NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wager_participants_pkey" PRIMARY KEY ("wager_id","side")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "user_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "wager_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("user_id","key")
);

-- CreateIndex
CREATE INDEX "wagers_status_visibility_idx" ON "wagers"("status", "visibility");

-- CreateIndex
CREATE INDEX "wagers_creator_id_idx" ON "wagers"("creator_id");

-- CreateIndex
CREATE INDEX "wagers_group_id_idx" ON "wagers"("group_id");

-- CreateIndex
CREATE INDEX "wager_participants_user_id_idx" ON "wager_participants"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wager_participants_wager_id_user_id_key" ON "wager_participants"("wager_id", "user_id");

-- AddForeignKey
ALTER TABLE "wagers" ADD CONSTRAINT "wagers_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wagers" ADD CONSTRAINT "wagers_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wagers" ADD CONSTRAINT "wagers_invited_user_id_fkey" FOREIGN KEY ("invited_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wagers" ADD CONSTRAINT "wagers_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wager_participants" ADD CONSTRAINT "wager_participants_wager_id_fkey" FOREIGN KEY ("wager_id") REFERENCES "wagers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wager_participants" ADD CONSTRAINT "wager_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
