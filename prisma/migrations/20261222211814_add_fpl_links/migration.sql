-- CreateEnum
CREATE TYPE "FplLinkStatus" AS ENUM ('pending', 'checking', 'verified', 'failed');

-- CreateTable
CREATE TABLE "fpl_links" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "fpl_entry_id" INTEGER NOT NULL,
    "verify_code" TEXT NOT NULL,
    "code_expires_at" TIMESTAMP(3) NOT NULL,
    "status" "FplLinkStatus" NOT NULL DEFAULT 'pending',
    "failure_reason" TEXT,
    "checked_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fpl_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fpl_links_user_id_key" ON "fpl_links"("user_id");

-- AddForeignKey
ALTER TABLE "fpl_links" ADD CONSTRAINT "fpl_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One verified owner per FPL team. Partial, so unfinished links never block the real owner.
CREATE UNIQUE INDEX "fpl_links_verified_entry_key" ON "fpl_links"("fpl_entry_id") WHERE "status" = 'verified';
