-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "city" TEXT NOT NULL DEFAULT 'Львів',
ADD COLUMN     "department" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "ministry" TEXT NOT NULL DEFAULT 'Міністерство освіти і науки України',
ADD COLUMN     "specialty" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "student" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "studentFemale" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "studentGroup" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "supervisorTitle" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "year" INTEGER;

