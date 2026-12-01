-- AlterEnum
ALTER TYPE "SectionKind" ADD VALUE 'ABSTRACT_EN';

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "charCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "figureCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "hint" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "listingCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "tableCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "wordCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "images" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "images_projectId_idx" ON "images"("projectId");

-- AddForeignKey
ALTER TABLE "images" ADD CONSTRAINT "images_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
