-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "targetPages" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "planned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sectionId" TEXT,
ADD COLUMN     "weight" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "dueDate" SET DATA TYPE DATE;

-- CreateTable
CREATE TABLE "progress_log" (
    "projectId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "progress" DOUBLE PRECISION NOT NULL,
    "chars" INTEGER NOT NULL,

    CONSTRAINT "progress_log_pkey" PRIMARY KEY ("projectId","day")
);

-- CreateIndex
CREATE INDEX "tasks_projectId_position_idx" ON "tasks"("projectId", "position");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progress_log" ADD CONSTRAINT "progress_log_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

