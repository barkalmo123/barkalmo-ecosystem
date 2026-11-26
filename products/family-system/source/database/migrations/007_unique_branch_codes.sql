-- BFHMS migration 007: stable, human-readable branch identifiers.
-- Empty/null codes remain optional; every populated code is unique case-insensitively.
CREATE UNIQUE INDEX IF NOT EXISTS family_branches_branch_code_unique
  ON family_branches (lower(trim(branch_code)))
  WHERE branch_code IS NOT NULL AND trim(branch_code) <> '';
