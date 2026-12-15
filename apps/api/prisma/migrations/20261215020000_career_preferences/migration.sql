-- AlterTable
ALTER TABLE "career_profiles" ADD COLUMN     "preferred_employment_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "preferred_locations" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "preferred_work_modes" TEXT[] DEFAULT ARRAY[]::TEXT[];
