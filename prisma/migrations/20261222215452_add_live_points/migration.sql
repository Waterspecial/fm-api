-- AlterEnum
ALTER TYPE "SnapshotSource" ADD VALUE 'LIVE';

-- AlterTable
ALTER TABLE "gameweeks" ADD COLUMN     "live_final_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "player_gameweek_stats" (
    "id" SERIAL NOT NULL,
    "player_id" INTEGER NOT NULL,
    "gameweek_id" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "bonus" INTEGER NOT NULL,
    "goals" INTEGER NOT NULL,
    "assists" INTEGER NOT NULL,
    "clean_sheets" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_gameweek_stats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_gameweek_stats_gameweek_id_idx" ON "player_gameweek_stats"("gameweek_id");

-- CreateIndex
CREATE UNIQUE INDEX "player_gameweek_stats_player_id_gameweek_id_key" ON "player_gameweek_stats"("player_id", "gameweek_id");

-- AddForeignKey
ALTER TABLE "player_gameweek_stats" ADD CONSTRAINT "player_gameweek_stats_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_gameweek_stats" ADD CONSTRAINT "player_gameweek_stats_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
