-- ============================================================================
-- Gesso Lite — Close assignments to further submissions
-- ============================================================================
-- Adds a manual `closed` flag and an optional `cutoff_date` to assignments.
-- An assignment accepts submissions while it is not closed AND (it has no
-- cutoff_date OR today, in the course time zone, is on or before cutoff_date).
--
-- assignment_accepts_submissions() is the single source of truth: the upload
-- route and the student UI call it, and the storage policies below use it so
-- a student cannot bypass the route by writing to Storage directly.
--
-- The time zone is fixed here; change it if the deployment moves.
-- ============================================================================

ALTER TABLE public.assignments
  ADD COLUMN closed      boolean NOT NULL DEFAULT false,
  ADD COLUMN cutoff_date date;

CREATE OR REPLACE FUNCTION public.assignment_accepts_submissions(check_assignment_id bigint)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT NOT a.closed
         AND (
           a.cutoff_date IS NULL
           OR (now() AT TIME ZONE 'America/New_York')::date <= a.cutoff_date
         )
      FROM public.assignments a
      WHERE a.id = check_assignment_id
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.assignment_accepts_submissions(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assignment_accepts_submissions(bigint) TO authenticated;

-- Storage: students may only write submission files while the assignment is
-- open. Path segment [3] is the assignment_id (see 0004). Instructors return
-- files under returns/, which these policies don't touch.
DROP POLICY IF EXISTS "submissions insert own" ON storage.objects;
CREATE POLICY "submissions insert own"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'course-files'
  AND (storage.foldername(name))[1] = 'submissions'
  AND (storage.foldername(name))[5] = auth.uid()::text
  AND public.is_member_of_course(((storage.foldername(name))[2])::bigint)
  AND public.assignment_accepts_submissions(((storage.foldername(name))[3])::bigint)
);

DROP POLICY IF EXISTS "submissions update own" ON storage.objects;
CREATE POLICY "submissions update own"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'course-files'
  AND (storage.foldername(name))[1] = 'submissions'
  AND (storage.foldername(name))[5] = auth.uid()::text
  AND public.is_member_of_course(((storage.foldername(name))[2])::bigint)
  AND public.assignment_accepts_submissions(((storage.foldername(name))[3])::bigint)
)
WITH CHECK (
  bucket_id = 'course-files'
  AND (storage.foldername(name))[1] = 'submissions'
  AND (storage.foldername(name))[5] = auth.uid()::text
  AND public.is_member_of_course(((storage.foldername(name))[2])::bigint)
  AND public.assignment_accepts_submissions(((storage.foldername(name))[3])::bigint)
);

NOTIFY pgrst, 'reload schema';
