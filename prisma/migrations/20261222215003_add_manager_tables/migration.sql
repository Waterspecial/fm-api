-- CreateTable
CREATE TABLE "fpl_managers" (
    "id" SERIAL NOT NULL,
    "fpl_entry_id" INTEGER NOT NULL,
    "team_name" TEXT NOT NULL,
    "total_points" INTEGER NOT NULL,
    "overall_rank" INTEGER,
    "bank" INTEGER,
    "value" INTEGER,
    "last_synced_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fpl_managers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manager_gameweeks" (
    "id" SERIAL NOT NULL,
    "manager_id" INTEGER NOT NULL,
    "gameweek_id" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "transfers_cost" INTEGER NOT NULL,
    "active_chip" TEXT,
    "bank" INTEGER NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "manager_gameweeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manager_picks" (
    "id" SERIAL NOT NULL,
    "manager_id" INTEGER NOT NULL,
    "gameweek_id" INTEGER NOT NULL,
    "player_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "multiplier" INTEGER NOT NULL,
    "is_captain" BOOLEAN NOT NULL,
    "is_vice_captain" BOOLEAN NOT NULL,

    CONSTRAINT "manager_picks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fpl_managers_fpl_entry_id_key" ON "fpl_managers"("fpl_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "manager_gameweeks_manager_id_gameweek_id_key" ON "manager_gameweeks"("manager_id", "gameweek_id");

-- CreateIndex
CREATE UNIQUE INDEX "manager_picks_manager_id_gameweek_id_position_key" ON "manager_picks"("manager_id", "gameweek_id", "position");

-- AddForeignKey
ALTER TABLE "manager_gameweeks" ADD CONSTRAINT "manager_gameweeks_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "fpl_managers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manager_gameweeks" ADD CONSTRAINT "manager_gameweeks_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manager_picks" ADD CONSTRAINT "manager_picks_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "fpl_managers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manager_picks" ADD CONSTRAINT "manager_picks_gameweek_id_fkey" FOREIGN KEY ("gameweek_id") REFERENCES "gameweeks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manager_picks" ADD CONSTRAINT "manager_picks_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
