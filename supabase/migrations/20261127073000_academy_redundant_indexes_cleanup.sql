-- Remove non-unique indexes that duplicate existing unique constraints.
-- The unique indexes continue to enforce the same ordering-key uniqueness.
DROP INDEX IF EXISTS academy_private.academy_modules_course_order_idx;
DROP INDEX IF EXISTS academy_private.academy_lessons_module_order_idx;
