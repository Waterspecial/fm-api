-- CreateTable
CREATE TABLE "settlement_snapshots" (
    "id" SERIAL NOT NULL,
    "fpl_entry_id" INTEGER NOT NULL,
    "gameweek_id" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "points" INTEGER,
    "transfers_cost" INTEGER,
    "taken_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlements" (
    "wager_id" UUID NOT NULL,
    "winner_id" UUID,
    "creator_score" INTEGER NOT NULL,
    "opponent_score" INTEGER NOT NULL,
    "creator_snapshot_id" INTEGER NOT NULL,
    "opponent_snapshot_id" INTEGER NOT NULL,
    "settled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlements_pkey" PRIMARY KEY ("wager_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "settlement_snapshots_fpl_entry_id_gameweek_id_key" ON "settlement_snapshots"("fpl_entry_id", "gameweek_id");

-- AddForeignKey
ALTER TABLE "settlement_snapshots" ADD CONSTRAINT "settlement_snapshots_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_wager_id_fkey" FOREIGN KEY ("wager_id") REFERENCES "wagers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
