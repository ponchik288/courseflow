-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('ARTICLE', 'BOOK', 'WEBSITE', 'OTHER');

-- CreateEnum
CREATE TYPE "SourceOrder" AS ENUM ('CITATION', 'ALPHABET');

-- DropForeignKey
ALTER TABLE "citations" DROP CONSTRAINT "citations_sectionId_fkey";

-- DropForeignKey
ALTER TABLE "citations" DROP CONSTRAINT "citations_sourceId_fkey";

-- DropForeignKey
ALTER TABLE "notes" DROP CONSTRAINT "notes_projectId_fkey";

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "sourceOrder" "SourceOrder" NOT NULL DEFAULT 'CITATION';

-- AlterTable
ALTER TABLE "sections" ADD COLUMN     "citedSources" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "sources" ADD COLUMN     "accessedAt" TIMESTAMP(3),
ADD COLUMN     "city" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "container" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "issue" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pages" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "type" "SourceType" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "volume" TEXT NOT NULL DEFAULT '',
DROP COLUMN "authors",
ADD COLUMN     "authors" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- DropTable
DROP TABLE "citations";

-- DropTable
DROP TABLE "notes";

-- CreateIndex
CREATE INDEX "sources_projectId_idx" ON "sources"("projectId");

