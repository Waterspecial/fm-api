-- AlterTable
ALTER TABLE "players" ADD COLUMN     "expected_assists" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "expected_goals" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "form" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "minutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "points_per_game" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "total_points" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "projections" (
    "id" SERIAL NOT NULL,
    "player_id" INTEGER NOT NULL,
    "gameweek_id" INTEGER NOT NULL,
    "expected_points" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "model_version" TEXT NOT NULL,

    CONSTRAINT "projections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projections_gameweek_id_idx" ON "projections"("gameweek_id");

-- CreateIndex
CREATE UNIQUE INDEX "projections_player_id_gameweek_id_model_version_key" ON "projections"("player_id", "gameweek_id", "model_version");

-- AddForeignKey
ALTER TABLE "projections" ADD CONSTRAINT "projections_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projections" ADD CONSTRAINT "projections_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
